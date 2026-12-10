import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { StemSampleRecord, SampleOrigin } from '../types/stem';
import {
  compressPhotoForCentralDb,
  compressThumbnailForCentralDb
} from './localPhotoDrive';

const ID_SANITIZE_REGEX = /[^a-zA-Z0-9_-]/g;

function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(ID_SANITIZE_REGEX, '-').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `sample-${Date.now()}`;
}

function clampString(val: string | undefined, fallback: string, maxLen: number): string {
  const s = (val ?? '').trim();
  if (!s) return fallback.slice(0, maxLen);
  return s.slice(0, maxLen);
}

function clampNumber(val: number | undefined, min: number, max: number, fallback = min): number {
  if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function getUploaderLabel(user: User): string {
  const raw = user.displayName?.trim() || user.email?.split('@')[0] || 'Field Scout';
  return raw.slice(0, 80);
}

/**
 * Ensures the authenticated scout has an isolated profile doc in /users/{uid}.
 */
export async function syncUserProfileDoc(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = clampString(user.displayName || user.email?.split('@')[0], 'Field Scout', 80);
    const photoUrl = user.photoURL ? user.photoURL.slice(0, 500) : '';

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email: clampString(user.email || '', 'scout@example.com', 254),
        displayName,
        role: 'scout',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      if (photoUrl) {
        payload.photoUrl = photoUrl;
      }
      await setDoc(ref, payload);
    } else {
      const existing = snap.data();
      if (existing.displayName !== displayName || (photoUrl && existing.photoUrl !== photoUrl)) {
        const updatePayload: Record<string, unknown> = {
          displayName,
          updatedAt: serverTimestamp()
        };
        if (photoUrl) {
          updatePayload.photoUrl = photoUrl;
        }
        await updateDoc(ref, updatePayload);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Atomically uploads a stem cut record + its compressed photo to the Central Cloud Repository:
 *  - /stemSamples/{sampleId} (compact metrics + thumbnail)
 *  - /stemSamples/{sampleId}/media/photo (compressed full photo, write-once)
 */
export async function uploadSampleToCentralDb(
  sample: StemSampleRecord,
  user: User
): Promise<StemSampleRecord> {
  const sampleId = sanitizeDocId(sample.id);
  const samplePath = `stemSamples/${sampleId}`;
  const sourceImage = sample.sourceImageUrl || sample.thumbnailUrl;

  let thumbnailDataUrl = '';
  let compressedFullPhoto: Awaited<ReturnType<typeof compressPhotoForCentralDb>> | null = null;

  if (sourceImage) {
    try {
      thumbnailDataUrl = await compressThumbnailForCentralDb(sample.thumbnailUrl || sourceImage);
      compressedFullPhoto = await compressPhotoForCentralDb(sourceImage, 1024, 700000);
    } catch (err) {
      console.warn('Image compression fallback during central upload:', err);
    }
  }

  const hasFullPhoto = Boolean(compressedFullPhoto);
  const validOrigins: SampleOrigin[] = ['field_survey', 'real_reference', 'synthetic_demo'];
  const sampleOrigin: SampleOrigin = validOrigins.includes(sample.sampleOrigin)
    ? sample.sampleOrigin
    : 'field_survey';

  const sampleDocPayload: Record<string, unknown> = {
    id: sampleId,
    ownerId: user.uid,
    uploaderName: getUploaderLabel(user),
    visibility: 'central',
    filename: clampString(sample.filename, `cut_${sampleId}.jpg`, 180),
    sampleOrigin,
    fieldId: clampString(sample.fieldId, 'Unspecified Field', 120),
    cultivar: clampString(sample.cultivar, 'Unspecified Cultivar', 120),
    cutHeight: clampString(sample.cutHeight, 'Cotyledonary node (2.5 cm)', 120),
    growthStage: clampString(sample.growthStage, 'Peak Boll Fill', 120),
    notes: (sample.notes || '').trim().slice(0, 1000),
    severityGrade: Math.round(clampNumber(sample.cvMetrics.severityGrade, 0, 5, 0)),
    browningPercentage: Number(clampNumber(sample.cvMetrics.browningPercentage, 0, 100, 0).toFixed(2)),
    pithInvasionRatio: Number(clampNumber(sample.cvMetrics.pithInvasionRatio, 0, 1, 0).toFixed(3)),
    concentricityScore: Number(clampNumber(sample.cvMetrics.concentricityScore, 0, 1, 0).toFixed(3)),
    occludedAreaMm2: Number(clampNumber(sample.cvMetrics.occludedAreaMm2, 0, 10000, 0).toFixed(2)),
    estimatedDiameterMm: Number(clampNumber(sample.cvMetrics.estimatedDiameterMm, 1, 200, 14).toFixed(2)),
    scaleIsAssumed: Boolean(sample.cvMetrics.scaleIsAssumed),
    calibrationApplied: Boolean(sample.cvMetrics.calibrationApplied),
    stemDetected: Boolean(sample.cvMetrics.stemDetected),
    presumptiveDiagnosis: clampString(
      sample.aiReport?.primaryDiagnosis || sample.cvMetrics.presumptiveDiagnosis,
      'Pending Classification',
      200
    ),
    confidence: Number(
      clampNumber(sample.aiReport?.confidenceScore ?? sample.cvMetrics.confidence, 0, 1, 0.5).toFixed(3)
    ),
    thumbnailDataUrl: thumbnailDataUrl.slice(0, 90000),
    hasFullPhoto,
    localDeviceSaved: Boolean(sample.localDeviceSaved),
    capturedAt: clampString(sample.timestamp, new Date().toISOString(), 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  if (
    sample.gpsCoordinates &&
    typeof sample.gpsCoordinates.latitude === 'number' &&
    typeof sample.gpsCoordinates.longitude === 'number'
  ) {
    sampleDocPayload.gpsLatitude = clampNumber(sample.gpsCoordinates.latitude, -90, 90, 0);
    sampleDocPayload.gpsLongitude = clampNumber(sample.gpsCoordinates.longitude, -180, 180, 0);
  }

  try {
    const sampleRef = doc(db, 'stemSamples', sampleId);
    const existingSnap = await getDoc(sampleRef);

    if (existingSnap.exists()) {
      await updateDoc(sampleRef, {
        fieldId: sampleDocPayload.fieldId,
        cultivar: sampleDocPayload.cultivar,
        cutHeight: sampleDocPayload.cutHeight,
        growthStage: sampleDocPayload.growthStage,
        notes: sampleDocPayload.notes,
        visibility: 'central',
        localDeviceSaved: sampleDocPayload.localDeviceSaved,
        updatedAt: serverTimestamp()
      });

      return {
        ...sample,
        id: sampleId,
        ownerId: String(existingSnap.data().ownerId || user.uid),
        uploaderName: String(existingSnap.data().uploaderName || getUploaderLabel(user)),
        cloudSynced: true,
        hasFullPhoto: Boolean(existingSnap.data().hasFullPhoto || hasFullPhoto)
      };
    }

    const batch = writeBatch(db);
    batch.set(sampleRef, sampleDocPayload);

    if (compressedFullPhoto) {
      const mediaRef = doc(db, 'stemSamples', sampleId, 'media', 'photo');
      batch.set(mediaRef, {
        sampleId,
        ownerId: user.uid,
        mimeType: compressedFullPhoto.mimeType,
        imageDataUrl: compressedFullPhoto.dataUrl,
        width: Math.round(clampNumber(compressedFullPhoto.width, 1, 4096, 512)),
        height: Math.round(clampNumber(compressedFullPhoto.height, 1, 4096, 512)),
        byteSize: Math.round(clampNumber(compressedFullPhoto.byteSize, 1, 750000, compressedFullPhoto.dataUrl.length)),
        createdAt: serverTimestamp()
      });
    }

    await batch.commit();

    return {
      ...sample,
      id: sampleId,
      ownerId: user.uid,
      uploaderName: getUploaderLabel(user),
      cloudSynced: true,
      hasFullPhoto
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, samplePath);
  }
}

/**
 * Fetches the full-resolution uploaded photo from /stemSamples/{sampleId}/media/photo on demand.
 */
export async function fetchFullPhotoFromCentralDb(sampleId: string): Promise<string | null> {
  const safeId = sanitizeDocId(sampleId);
  const path = `stemSamples/${safeId}/media/photo`;
  try {
    const snap = await getDoc(doc(db, 'stemSamples', safeId, 'media', 'photo'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return typeof data.imageDataUrl === 'string' ? data.imageDataUrl : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Deletes a central database sample and its linked photo atomically (owner or admin).
 */
export async function deleteSampleFromCentralDb(sampleId: string, hasFullPhoto?: boolean): Promise<void> {
  const safeId = sanitizeDocId(sampleId);
  const path = `stemSamples/${safeId}`;
  try {
    const batch = writeBatch(db);
    if (hasFullPhoto) {
      batch.delete(doc(db, 'stemSamples', safeId, 'media', 'photo'));
    }
    batch.delete(doc(db, 'stemSamples', safeId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function docToStemSampleRecord(data: Record<string, unknown>): StemSampleRecord {
  const createdAt = data.createdAt instanceof Timestamp
    ? data.createdAt.toDate().toISOString()
    : typeof data.capturedAt === 'string'
    ? data.capturedAt
    : new Date().toISOString();

  const gpsCoordinates =
    typeof data.gpsLatitude === 'number' && typeof data.gpsLongitude === 'number'
      ? { latitude: data.gpsLatitude, longitude: data.gpsLongitude }
      : undefined;

  return {
    id: String(data.id || ''),
    filename: String(data.filename || 'stem_cut.jpg'),
    thumbnailUrl: String(data.thumbnailDataUrl || ''),
    sampleOrigin: (data.sampleOrigin as SampleOrigin) || 'field_survey',
    timestamp: typeof data.capturedAt === 'string' ? data.capturedAt : createdAt,
    fieldId: String(data.fieldId || 'Unspecified'),
    cultivar: String(data.cultivar || 'Unspecified'),
    cutHeight: String(data.cutHeight || 'Cotyledonary node (2.5 cm)'),
    growthStage: String(data.growthStage || 'Peak Boll Fill'),
    gpsCoordinates,
    notes: typeof data.notes === 'string' && data.notes.length > 0 ? data.notes : undefined,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    uploaderName: typeof data.uploaderName === 'string' ? data.uploaderName : undefined,
    cloudSynced: true,
    hasFullPhoto: Boolean(data.hasFullPhoto),
    localDeviceSaved: Boolean(data.localDeviceSaved),
    cvMetrics: {
      stemDetected: Boolean(data.stemDetected ?? true),
      center: { x: 256, y: 256, radius: 160 },
      totalStemAreaPx: 0,
      xylemAreaPx: 0,
      discoloredXylemAreaPx: 0,
      discoloredPithAreaPx: 0,
      pithAreaPx: 0,
      browningPercentage: Number(data.browningPercentage ?? 0),
      severityGrade: Number(data.severityGrade ?? 0),
      pithInvasionRatio: Number(data.pithInvasionRatio ?? 0),
      concentricityScore: Number(data.concentricityScore ?? 0),
      fleckClusterCount: 0,
      presumptiveDiagnosis: String(data.presumptiveDiagnosis || 'Pending Classification'),
      confidence: Number(data.confidence ?? 0.5),
      estimatedDiameterMm: Number(data.estimatedDiameterMm ?? 14),
      scaleIsAssumed: Boolean(data.scaleIsAssumed ?? true),
      calibrationApplied: Boolean(data.calibrationApplied ?? false),
      occludedAreaMm2: Number(data.occludedAreaMm2 ?? 0),
      executionTimeMs: 0
    }
  };
}

/**
 * Live bounded subscription to the central stem photo repository.
 * Must only be called when authReady && user is authenticated.
 */
export function subscribeToCentralSamples(
  onUpdate: (samples: StemSampleRecord[]) => void,
  onError: (error: Error) => void,
  maxItems = 60
): () => void {
  const path = 'stemSamples';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'central'),
    limit(maxItems)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => docToStemSampleRecord(docSnap.data() as Record<string, unknown>))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      onUpdate(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}
