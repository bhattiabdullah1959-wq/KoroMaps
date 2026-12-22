/**
 * Photos of the driver's cars. They are shrunk in the browser and kept in this
 * device's IndexedDB, not in localStorage or the synced garage. Photos stay on
 * this device and do not go to the relay.
 */
export const MAX_CAR_PHOTOS = 4;
export const PHOTO_MAX_EDGE = 1024;
export const PHOTO_JPEG_QUALITY = 0.72;
export const PHOTO_MAX_FILE_BYTES = 25 * 1024 * 1024;
/** A 1024 px JPEG is well under this; it stops a broken or bloated entry from loading. */
export const PHOTO_MAX_DATA_URL = 2_000_000;

const DB_NAME = 'michi-photos';
const STORE = 'photos';

export type CarPhoto = { id: string; dataUrl: string };

/** Keeps only well-formed photos from a stored or supplied list. */
export function cleanPhotoList(value: unknown): CarPhoto[] {
  if (!Array.isArray(value)) return [];
  const out: CarPhoto[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const p = item as { id?: unknown; dataUrl?: unknown };
    if (typeof p.id !== 'string' || !p.id || typeof p.dataUrl !== 'string') continue;
    if (!p.dataUrl.startsWith('data:image/') || p.dataUrl.length > PHOTO_MAX_DATA_URL) continue;
    out.push({ id: p.id, dataUrl: p.dataUrl });
    if (out.length === MAX_CAR_PHOTOS) break;
  }
  return out;
}

function newPhotoId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Shrinks a chosen photo to at most 1024 px on its long edge and encodes it as a JPEG
 * data URL, ready to keep in IndexedDB.
 */
export async function shrinkPhoto(file: File): Promise<CarPhoto> {
  if (!file.type.startsWith('image/')) throw new Error('not an image');
  if (file.size > PHOTO_MAX_FILE_BYTES) throw new Error('photo too large');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('photo could not be read'));
      img.src = url;
    });
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error('photo could not be read');
    const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('photo could not be saved');
    // JPEG has no transparency; paint white first so transparent PNGs do not turn black.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', PHOTO_JPEG_QUALITY);
    if (!dataUrl.startsWith('data:image/') || dataUrl.length > PHOTO_MAX_DATA_URL) {
      throw new Error('photo too large');
    }
    return { id: newPhotoId(), dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('this browser has no IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('photo store could not open'));
    req.onblocked = () => reject(new Error('photo store is blocked'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('photo store write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('photo store write failed'));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('photo store read failed'));
  });
}

/** All stored photos, keyed by car id. Returns an empty map when none can be read. */
export async function loadCarPhotos(): Promise<Record<string, CarPhoto[]>> {
  const db = await openDb();
  try {
    const store = db.transaction(STORE, 'readonly').objectStore(STORE);
    const keysReq = store.getAllKeys();
    const valuesReq = store.getAll();
    const [keys, values] = await Promise.all([reqResult(keysReq), reqResult(valuesReq)]);
    const out: Record<string, CarPhoto[]> = {};
    keys.forEach((key, i) => {
      if (typeof key !== 'string') return;
      const list = cleanPhotoList(values[i]);
      if (list.length > 0) out[key] = list;
    });
    return out;
  } finally {
    db.close();
  }
}

/** Stores the full photo list for a car. An empty list deletes the stored entry. */
export async function saveCarPhotos(carId: string, photos: CarPhoto[]): Promise<void> {
  const list = cleanPhotoList(photos);
  if (list.length === 0) {
    await deleteCarPhotos(carId);
    return;
  }
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(list, carId);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function deleteCarPhotos(carId: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(carId);
    await txDone(tx);
  } finally {
    db.close();
  }
}

/** Deletes stored photos for cars that are no longer in the garage. */
export async function pruneCarPhotos(keepIds: Iterable<string>): Promise<void> {
  const keep = new Set(keepIds);
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const done = txDone(tx);
    const keysReq = store.getAllKeys();
    keysReq.onsuccess = () => {
      for (const key of keysReq.result) {
        if (typeof key === 'string' && !keep.has(key)) store.delete(key);
      }
    };
    await done;
  } finally {
    db.close();
  }
}
