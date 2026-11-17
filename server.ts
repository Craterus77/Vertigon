import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

app.use(express.json({ limit: '25mb' }));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'healthy',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString()
  });
});

// Stem multimodal pathological AI analysis endpoint
app.post('/api/analyze-stem', async (req, res) => {
  try {
    const { imageBase64, mimeType = 'image/jpeg', metadata = {}, cvMetrics } = req.body;

    if (!imageBase64) {
      return res.status(400).json({ error: 'Image base64 data is required.' });
    }

    // Clean base64 string if data URL prefix was included
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Please add your API key in environment or secrets.',
        offlineMode: true
      });
    }

    const ai = new GoogleGenAI({});

    const promptText = `
You are a senior cotton plant pathologist and agricultural diagnostic specialist specializing in cotton (Gossypium hirsutum) vascular wilt diseases.
Analyze this cross-section stem cut of a cotton plant.

Context provided by the field scout:
- Field ID: ${metadata.fieldId || 'Unspecified'}
- Cultivar: ${metadata.cultivar || 'Unspecified'}
- Sampling Cut Location: ${metadata.cutHeight || 'Cotyledonary node (2-3 cm above soil)'}
- Growth Stage: ${metadata.growthStage || 'Peak Boll Fill'}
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
      model: 'gemini-3.8-flash',
      contents: [
        {
          inlineData: {
            mimeType: mimeType || 'image/jpeg',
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
    console.error('Stem AI Analysis error:', error);
    return res.status(500).json({
      error: error.message || 'Failed to analyze stem image',
      details: error.toString()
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
