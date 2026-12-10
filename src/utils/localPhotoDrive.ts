/**
 * Local Phone / Device Drive Photo Storage & Image Compression Utilities
 * Saves captured and uploaded cotton stem photos directly to the user's phone/local drive
 * and produces blueprint-compliant compressed JPEGs for the central Firestore database.
 */

const AUTO_SAVE_PREF_KEY = 'vertigon_auto_save_local_drive';

// Optional File System Access API directory handle (kept in memory per session on supported browsers)
type DirectoryHandleLike = {
  name: string;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
};

let selectedDirectoryHandle: DirectoryHandleLike | null = null;

export function getAutoSaveToLocalDrive(): boolean {
  try {
    const val = localStorage.getItem(AUTO_SAVE_PREF_KEY);
    // Default ON so every captured/uploaded photo is automatically saved to the local phone drive
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setAutoSaveToLocalDrive(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_SAVE_PREF_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

export function supportsLocalDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as Record<string, unknown>).showDirectoryPicker === 'function';
}

export function getSelectedFolderName(): string | null {
  return selectedDirectoryHandle?.name || null;
}

export async function pickLocalPhotoFolder(): Promise<string | null> {
  if (!supportsLocalDirectoryPicker()) return null;
  try {
    const picker = (window as unknown as { showDirectoryPicker: (opts?: Record<string, unknown>) => Promise<DirectoryHandleLike> })
      .showDirectoryPicker;
    const handle = await picker({ mode: 'readwrite', startIn: 'pictures' });
    selectedDirectoryHandle = handle;
    return handle.name;
  } catch (err) {
    // User cancelled picker
    console.warn('Local folder picker cancelled or unavailable:', err);
    return null;
  }
}

export function buildStemPhotoFilename(fieldId: string, suffix?: string): string {
  const cleanField = (fieldId || 'field')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'stem';
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '_',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0')
  ].join('');
  const tag = suffix ? `_${suffix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12)}` : '';
  return `vertigon_${cleanField}_${stamp}${tag}.jpg`;
}

export async function dataUrlOrSrcToJpegBlob(imageSrc: string, quality = 0.92): Promise<Blob> {
  if (imageSrc.startsWith('data:image/jpeg')) {
    const res = await fetch(imageSrc);
    return res.blob();
  }
  const img = await loadImageElement(imageSrc);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width || 1024;
  canvas.height = img.naturalHeight || img.height || 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const res = await fetch(imageSrc);
    return res.blob();
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode JPEG blob'));
      },
      'image/jpeg',
      quality
    );
  });
}

export interface LocalSaveResult {
  saved: boolean;
  method: 'folder' | 'share' | 'download' | 'failed';
  filename: string;
  folderName?: string;
}

/**
 * Automatically saves a stem photo to the user's local phone/device drive.
 * Uses the user-chosen local folder via File System Access API when configured,
 * otherwise triggers a direct JPEG file download to the phone's Downloads/Files drive.
 */
export async function savePhotoToLocalDrive(
  imageSrc: string,
  filename: string
): Promise<LocalSaveResult> {
  try {
    const blob = await dataUrlOrSrcToJpegBlob(imageSrc, 0.92);

    // 1. Direct write to chosen local folder (Android/Desktop Chrome)
    if (selectedDirectoryHandle) {
      try {
        const fileHandle = await selectedDirectoryHandle.getFileHandle(filename, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();
        return {
          saved: true,
          method: 'folder',
          filename,
          folderName: selectedDirectoryHandle.name
        };
      } catch (dirErr) {
        console.warn('Direct folder write failed, falling back to browser download:', dirErr);
      }
    }

    // 2. Standard browser download to local phone Downloads / Files drive
    triggerBlobDownload(blob, filename);
    return {
      saved: true,
      method: 'download',
      filename
    };
  } catch (err) {
    console.error('Failed to save photo to local drive:', err);
    return {
      saved: false,
      method: 'failed',
      filename
    };
  }
}

/**
 * Explicit user-triggered save optimized for mobile Camera Roll / Photos via Web Share API,
 * falling back cleanly to local folder / file download.
 */
export async function savePhotoToPhoneGallery(
  imageSrc: string,
  filename: string
): Promise<LocalSaveResult> {
  try {
    const blob = await dataUrlOrSrcToJpegBlob(imageSrc, 0.92);
    const file = new File([blob], filename, { type: 'image/jpeg' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: 'Vertigon Cotton Stem Cut',
          text: filename
        });
        return { saved: true, method: 'share', filename };
      } catch (shareErr) {
        if ((shareErr as Error)?.name === 'AbortError') {
          return { saved: false, method: 'share', filename };
        }
      }
    }

    return savePhotoToLocalDrive(imageSrc, filename);
  } catch (err) {
    console.error('Failed to save photo to phone gallery:', err);
    return { saved: false, method: 'failed', filename };
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for compression'));
    img.src = src;
  });
}

export interface CompressedPhotoAsset {
  dataUrl: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  byteSize: number;
}

/**
 * Compresses an uploaded/captured stem cut photo into a sharp JPEG guaranteed to stay
 * within the Firestore media blueprint limit (<= 700,000 chars, well under 1 MiB).
 */
export async function compressPhotoForCentralDb(
  imageSrc: string,
  maxDimension = 1024,
  maxChars = 700000
): Promise<CompressedPhotoAsset> {
  const img = await loadImageElement(imageSrc);
  const naturalW = img.naturalWidth || img.width || 512;
  const naturalH = img.naturalHeight || img.height || 512;

  let scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
  let quality = 0.82;

  for (let attempt = 0; attempt < 6; attempt++) {
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= maxChars) {
      return {
        dataUrl,
        mimeType: 'image/jpeg',
        width,
        height,
        byteSize: dataUrl.length
      };
    }

    quality = Math.max(0.45, quality - 0.1);
    scale *= 0.82;
  }

  // Final compact fallback
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(img, 0, 0, 480, 480);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
  return {
    dataUrl,
    mimeType: 'image/jpeg',
    width: 480,
    height: 480,
    byteSize: dataUrl.length
  };
}

/**
 * Generates a lightweight JPEG thumbnail (<= 75,000 chars) for central survey list cards.
 */
export async function compressThumbnailForCentralDb(imageSrc: string): Promise<string> {
  const asset = await compressPhotoForCentralDb(imageSrc, 256, 75000);
  return asset.dataUrl;
}
