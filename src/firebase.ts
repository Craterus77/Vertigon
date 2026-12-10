import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDocFromServer,
  serverTimestamp
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Initialize the app instance using the provisioned project configuration
// (gen-lang-client-0852974266)
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

// Targets the custom-named database by passing its ID as the second argument
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// 1. Google Sign-In
export async function loginWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export const signInWithGoogle = loginWithGoogle;

export async function signOutUser() {
  return signOut(auth);
}

// 2. Email/Password Registration (sends verification email required by Firestore write rules)
export async function registerWithEmail(email: string, password: string) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  if (credential.user && !credential.user.emailVerified) {
    try {
      await sendEmailVerification(credential.user);
    } catch (err) {
      console.warn('Email verification send warning:', err);
    }
  }
  return credential;
}

// 3. Email/Password Login
export async function loginWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email, password);
}

// 4. Store a collected record (strictly validated against Firestore security rules schema)
export async function saveStemSample(notesText: string) {
  const user = auth.currentUser;
  if (!user) throw new Error('A logged-in user is required!');

  const sampleId = `sample_${Date.now()}`;
  const path = `stemSamples/${sampleId}`;
  const sampleRef = doc(db, 'stemSamples', sampleId);

  const samplePayload = {
    id: sampleId,
    ownerId: user.uid,
    uploaderName: (user.displayName || user.email?.split('@')[0] || 'Field Scout').slice(0, 80),
    visibility: 'private',
    filename: 'stem_analysis.jpg',
    sampleOrigin: 'field_survey',
    fieldId: 'Field_North_A',
    cultivar: 'Cotton_Standard',
    cutHeight: '15cm',
    growthStage: 'Mid-Season',
    notes: (notesText || '').slice(0, 1000),
    severityGrade: 1,
    browningPercentage: 12.5,
    pithInvasionRatio: 0.15,
    concentricityScore: 0.9,
    occludedAreaMm2: 4.2,
    estimatedDiameterMm: 24.5,
    scaleIsAssumed: true,
    calibrationApplied: false,
    stemDetected: true,
    presumptiveDiagnosis: 'Mild Vascular Discoloration',
    confidence: 0.88,
    thumbnailDataUrl: 'data:image/jpeg;base64,',
    hasFullPhoto: false,
    localDeviceSaved: true,
    capturedAt: new Date().toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(sampleRef, samplePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// Validate Firestore connectivity on startup
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();
