import express, { NextFunction, Request, Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// -----------------------------------------------------------------------------
// Configuration (all limits can be tuned through environment variables)
// -----------------------------------------------------------------------------
function envInt(name: string, fallback: number): number {
  const parsed = parseInt(process.env[name] || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const port = envInt('PORT', 3000);
const ANALYZE_PER_MINUTE = envInt('ANALYZE_RATE_PER_MINUTE', 10);
const ANALYZE_PER_DAY = envInt('ANALYZE_RATE_PER_DAY', 200);
const API_PER_IP_PER_15_MIN = envInt('API_RATE_PER_IP_15_MIN', 300);
const MAX_IMAGE_BYTES = envInt('MAX_IMAGE_BYTES', 6 * 1024 * 1024);
const GEMINI_TIMEOUT_MS = envInt('GEMINI_TIMEOUT_MS', 60_000);
// Only approved members (or admins) may use the Gemini endpoint unless explicitly switched off.
const REQUIRE_APPROVED_MEMBER = process.env.REQUIRE_APPROVED_MEMBER !== 'false';
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const GEMINI_MODEL = 'gemini-3.8-flash';

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
) as { projectId: string; firestoreDatabaseId?: string };

// firebase-admin verifies ID tokens with Google's public certificates, so only the project ID
// is needed for auth. The membership lookup uses Application Default Credentials (the Cloud Run
// service account), which needs read access to Firestore in this project.
const adminApp = initializeAdminApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAdminAuth(adminApp);
const adminDb = firebaseConfig.firestoreDatabaseId
  ? getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
  : getAdminFirestore(adminApp);

const geminiApiKey = process.env.GEMINI_API_KEY;
const ai = geminiApiKey
  ? new GoogleGenAI({ apiKey: geminiApiKey, httpOptions: { timeout: GEMINI_TIMEOUT_MS } })
  : null;

type AuthedRequest = Request & { user?: DecodedIdToken };

// Membership lookups are cached briefly so each analysis does not cost two Firestore reads.
const membershipCache = new Map<string, { approved: boolean; expires: number }>();
const MEMBERSHIP_CACHE_MS = 5 * 60 * 1000;

async function isApprovedMember(token: DecodedIdToken): Promise<boolean> {
  if (token.email && ADMIN_EMAILS.includes(token.email.toLowerCase())) return true;

  const cached = membershipCache.get(token.uid);
  if (cached && cached.expires > Date.now()) return cached.approved;

  const [adminSnap, memberSnap] = await Promise.all([
    adminDb.doc(`admins/${token.uid}`).get(),
    adminDb.doc(`members/${token.uid}`).get()
  ]);
  const approved = adminSnap.exists || memberSnap.exists;
  membershipCache.set(token.uid, { approved, expires: Date.now() + MEMBERSHIP_CACHE_MS });
  return approved;
}

async function requireApprovedUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer (.+)$/);
  if (!match) {
    return res.status(401).json({ error: 'Sign in to run AI analysis.' });
  }

  let token: DecodedIdToken;
  try {
    token = await adminAuth.verifyIdToken(match[1]);
  } catch {
    return res.status(401).json({ error: 'Your sign-in has expired. Please sign in again.' });
  }

  if (!token.email_verified) {
    return res.status(403).json({ error: 'Verify your email address before running AI analysis.' });
  }

  if (REQUIRE_APPROVED_MEMBER) {
    try {
      if (!(await isApprovedMember(token))) {
        return res.status(403).json({
          error: 'Your account is waiting for approval. Ask the administrator to approve it.'
        });
      }
    } catch (err) {
      console.error('Membership lookup failed:', err);
      return res.status(503).json({ error: 'Unable to check account approval right now.' });
    }
  }

  req.user = token;
  next();
}

function clampText(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function clampMetric(value: unknown, min: number, max: number): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

// -----------------------------------------------------------------------------
// App and middleware
// -----------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
// Cloud Run sits behind one Google front-end proxy; this lets rate limits see the real client IP.
app.set('trust proxy', 1);

app.use(
  helmet({
    // The Vite SPA, Firebase Auth popups and Google sign-in need a tailored CSP; left off for now.
    contentSecurityPolicy: false,
    // Firebase signInWithPopup needs to talk to its popup window.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false
  })
);

// JSON bodies are parsed per route. The analysis route parses its (large) body only after
// the caller's sign-in has been checked, so strangers cannot make the server read big uploads.
// Base64 inflates images by about a third, so allow headroom over MAX_IMAGE_BYTES.
const analyzeJsonParser = express.json({ limit: Math.ceil(MAX_IMAGE_BYTES * 1.4) + 64 * 1024 });

// Broad per-IP limit on every API route.
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: API_PER_IP_PER_15_MIN,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a few minutes and try again.' }
  })
);

// Per-user limits for the Gemini endpoint (applied after the sign-in check).
// Note: counts are held in memory per server instance. If Cloud Run scales past one
// instance, the effective limit is multiplied by the instance count; cap max instances
// or move to a shared store if that matters.
const userKey = (req: Request) => (req as AuthedRequest).user?.uid || ipKeyGenerator(req.ip || '');
const analyzePerMinute = rateLimit({
  windowMs: 60 * 1000,
  limit: ANALYZE_PER_MINUTE,
  keyGenerator: userKey,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'You are running analyses too quickly. Please wait a minute.' }
});
const analyzePerDay = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: ANALYZE_PER_DAY,
  keyGenerator: userKey,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Daily AI analysis limit reached. It resets within 24 hours.' }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString()
  });
});

// Stem multimodal pathological AI analysis endpoint
app.post('/api/analyze-stem', requireApprovedUser, analyzePerMinute, analyzePerDay, analyzeJsonParser, async (req: AuthedRequest, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { imageBase64 } = body;
    const rawMetadata = body.metadata && typeof body.metadata === 'object' ? body.metadata : {};
    const rawMetrics = body.cvMetrics && typeof body.cvMetrics === 'object' ? body.cvMetrics : null;
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';

    if (typeof imageBase64 !== 'string' || imageBase64.length === 0) {
      return res.status(400).json({ error: 'Image base64 data is required.' });
    }
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return res.status(400).json({ error: 'Only JPEG, PNG or WebP images can be analysed.' });
    }

    // Clean base64 string if data URL prefix was included
    const cleanBase64 = imageBase64.replace(/^data:image\/[\w.+-]+;base64,/, '');
    if (!/^[A-Za-z0-9+/=\s]+$/.test(cleanBase64)) {
      return res.status(400).json({ error: 'Image data is not valid base64.' });
    }
    const approxBytes = Math.floor((cleanBase64.replace(/\s/g, '').length * 3) / 4);
    if (approxBytes > MAX_IMAGE_BYTES) {
      return res.status(413).json({ error: 'Image is too large. Please use a smaller photo.' });
    }

    if (!ai) {
      return res.status(503).json({
        error: 'AI analysis is not configured on the server.',
        offlineMode: true
      });
    }

    // User-supplied text is clamped before it reaches the prompt.
    const metadata = {
      fieldId: clampText(rawMetadata.fieldId, 120, 'Unspecified'),
      cultivar: clampText(rawMetadata.cultivar, 120, 'Unspecified'),
      cutHeight: clampText(rawMetadata.cutHeight, 120, 'Cotyledonary node (2-3 cm above soil)'),
      growthStage: clampText(rawMetadata.growthStage, 120, 'Peak Boll Fill')
    };
    const cvMetrics = rawMetrics
      ? {
          browningPercentage: clampMetric(rawMetrics.browningPercentage, 0, 100),
          severityGrade: clampMetric(rawMetrics.severityGrade, 0, 5),
          pithInvasionRatio: clampMetric(rawMetrics.pithInvasionRatio, 0, 1)
        }
      : null;

    const promptText = `
You are a senior cotton plant pathologist and agricultural diagnostic specialist specializing in cotton (Gossypium hirsutum) vascular wilt diseases.
Analyze this cross-section stem cut of a cotton plant.

Context provided by the field scout:
- Field ID: ${metadata.fieldId}
- Cultivar: ${metadata.cultivar}
- Sampling Cut Location: ${metadata.cutHeight}
- Growth Stage: ${metadata.growthStage}
- Client-Side Computer Vision preliminary estimate:
  ${cvMetrics ? `VBI: ${cvMetrics.browningPercentage}%, Grade: ${cvMetrics.severityGrade}, Pith Invasion Ratio: ${cvMetrics.pithInvasionRatio}` : 'None provided'}

Standard Reference Scale (CRDC / USDA Vascular Browning Index - VBI):
- Grade 0: Clean (0% browning, creamy white xylem)
- Grade 1: Trace (1 - 10% browning, isolated pale olive/tan flecks in xylem ring)
- Grade 2: Mild (11 - 25% browning, scattered vascular flecks)
- Grade 3: Moderate (26 - 50% browning, noticeable concentric rings or sector browning)
- Grade 4: Severe (51 - 75% browning, extensive necrotic occlusion of xylem ring)
- Grade 5: Extreme (> 75% browning, complete vascular collapse or pith discoloration)

Pathological Differential Rules:
1. Verticillium Wilt (Verticillium dahliae):
   - Pale olive-brown to tan flecks or concentric rings strictly restricted to the outer vascular xylem ring.
   - Central pith core remains clean, white to light greenish without fungal necrosis.
2. Fusarium Wilt (Fusarium oxysporum f. sp. vasinfectum / FOV):
   - Dark chocolate-brown to black continuous staining.
   - Staining frequently penetrates or crosses the cambium directly into the central pith core.
3. Charcoal Rot (Macrophomina phaseolina):
   - Ash-grey discoloration often accompanied by tiny black pepper-like microsclerotia visible in degraded pith.
4. Black Root Rot / Secondary Decay (Thielaviopsis basicola / Rhizoctonia):
   - External cortical blackening that may bleed inwards from the bark.
5. Healthy / Mechanical Artifact:
   - Clean creamy white xylem. Fresh blade crush marks vs true vascular enzymatic browning.

Provide a comprehensive, objective diagnostic report formatted strictly to the JSON schema.
`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          inlineData: {
            mimeType,
            data: cleanBase64
          }
        },
        promptText
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isCottonStemCut: {
              type: Type.BOOLEAN,
              description: 'Whether the image is identifiable as a plant/cotton stem cut'
            },
            severityGrade: {
              type: Type.INTEGER,
              description: 'Vascular Browning Index Grade from 0 (Healthy) to 5 (Extreme/Vascular Collapse)'
            },
            browningPercentage: {
              type: Type.NUMBER,
              description: 'Estimated percentage of vascular xylem ring showing discoloration (0.0 to 100.0)'
            },
            primaryDiagnosis: {
              type: Type.STRING,
              description: 'Primary presumptive diagnosis, e.g. "Verticillium Wilt (Verticillium dahliae)", "Fusarium Wilt (Fusarium oxysporum)", "Healthy", "Charcoal Rot", or "Mechanical Damage"'
            },
            pathogenScientificName: {
              type: Type.STRING,
              description: 'Scientific binomial name of causative organism or "None (Healthy Tissue)"'
            },
            confidenceScore: {
              type: Type.NUMBER,
              description: 'Confidence score between 0.00 and 1.00'
            },
            differentialDiagnosisSummary: {
              type: Type.STRING,
              description: 'Explanation of why Verticillium was selected over Fusarium or vice versa based on ring patterns vs pith invasion'
            },
            anatomicalObservations: {
              type: Type.OBJECT,
              properties: {
                xylemRingStatus: { type: Type.STRING, description: 'Condition of the xylem vascular ring' },
                pithCoreStatus: { type: Type.STRING, description: 'Condition of central pith: clear white, discolored, or disintegrating' },
                cortexBarkStatus: { type: Type.STRING, description: 'Condition of outer bark and epidermis' },
                discolorationColorTone: { type: Type.STRING, description: 'Observed hues: olive-brown, tan, dark brown, or black' },
                patternDistribution: { type: Type.STRING, description: 'Concentric ring, scattered flecking, wedge sector, or diffuse core' }
              },
              required: ['xylemRingStatus', 'pithCoreStatus', 'cortexBarkStatus', 'discolorationColorTone', 'patternDistribution']
            },
            agronomicRecommendations: {
              type: Type.OBJECT,
              properties: {
                immediateAction: { type: Type.STRING, description: 'Immediate field scout and crop management action' },
                cultivarStrategy: { type: Type.STRING, description: 'Cultivar resistance recommendation for next season' },
                rotationAdvice: { type: Type.STRING, description: 'Crop rotation and non-host crop strategy' },
                sanitationHarvestNote: { type: Type.STRING, description: 'Field hygiene, picker disinfection, and harvest sequence' }
              },
              required: ['immediateAction', 'cultivarStrategy', 'rotationAdvice', 'sanitationHarvestNote']
            },
            yieldRiskAssessment: {
              type: Type.STRING,
              description: 'Estimated impact on lint yield and quality based on observed vascular occlusion'
            }
          },
          required: [
            'isCottonStemCut',
            'severityGrade',
            'browningPercentage',
            'primaryDiagnosis',
            'pathogenScientificName',
            'confidenceScore',
            'differentialDiagnosisSummary',
            'anatomicalObservations',
            'agronomicRecommendations',
            'yieldRiskAssessment'
          ]
        }
      }
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json(parsed);
  } catch (error: any) {
    // Full detail stays in server logs; the browser gets a generic message.
    console.error('Stem AI Analysis error:', error);
    return res.status(502).json({
      error: 'AI analysis failed. Please try again shortly.'
    });
  }
});

// Mount Vite or serve static assets
async function startServer() {
  const isDev = process.env.NODE_ENV !== 'production';

  if (isDev) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CottonStem AI Server running at http://0.0.0.0:${port}`);
  });
}

startServer();
