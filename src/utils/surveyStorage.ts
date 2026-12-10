import { StemSampleRecord } from '../types/stem';

const DB_NAME = 'cottonstem_survey_db';
const DB_VERSION = 1;
const STORE_NAME = 'survey_state';
const RECORD_KEY = 'current_samples';
const FALLBACK_KEY = 'cottonstem_survey_fallback_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

export async function loadSurveySamples(): Promise<StemSampleRecord[]> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    return await new Promise<StemSampleRecord[]>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(Array.isArray(val) ? val : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  } finally {
    db?.close();
  }
}

export async function saveSurveySamples(samples: StemSampleRecord[]): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(samples, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    try {
      // Lightweight fallback stripping large mask data URLs if storage quota is tight
      const compact = samples.map((s) => ({
        ...s,
        masks: undefined
      }));
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(compact));
    } catch {
      // Ignore quota overflow silently
    }
  } finally {
    db?.close();
  }
}

export async function clearStoredSurveySamples(): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  } finally {
    db?.close();
  }
  try {
    localStorage.removeItem(FALLBACK_KEY);
  } catch {
    // ignore
  }
}
