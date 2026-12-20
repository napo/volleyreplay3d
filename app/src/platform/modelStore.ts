// YOLOX-s model acquisition for the browser (WEB.md W3 / DETECTION.md
// D5). Same rules as desktop D3: weights are never bundled and never
// fetched silently — the UI shows source, size and licence first, the
// download starts only from the coach's click, and the bytes are
// verified against the pinned SHA-256 before they are cached.
//
// Honest constraint: GitHub release assets send no CORS headers
// (verified 2026-12-20: the official URL redirects to
// release-assets.githubusercontent.com with no
// Access-Control-Allow-Origin), so a browser fetch from GitHub Pages
// is expected to be blocked. The flow therefore tries the one-click
// download, and on failure guides the coach: open the official link,
// save the file, pick it here — then verify + cache in IndexedDB.
// Either way the model is fetched once and reused across matches.

export const MODEL_URL =
  'https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx';
export const MODEL_FILE = 'yolox_s.onnx';
export const MODEL_BYTES = 35_858_002;
export const MODEL_SHA256 =
  'c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063';
export const MODEL_LICENCE = 'Apache-2.0 (Megvii YOLOX, trained on COCO)';

const DB_NAME = 'volleyreplay3d';
const STORE = 'kv';
const MODEL_KEY = 'yolox-model';
export const PLAYERS_KEY = 'vr3d-players';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB unavailable'));
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const request = db.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve((request.result as T) ?? null);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function idbPut(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
  } finally {
    db.close();
  }
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Verify size + SHA-256; throws with a coach-readable reason. */
export async function verifyModel(bytes: ArrayBuffer): Promise<void> {
  if (bytes.byteLength !== MODEL_BYTES) {
    throw new Error(
      `That file is ${bytes.byteLength.toLocaleString()} bytes; the YOLOX-s model is ` +
        `${MODEL_BYTES.toLocaleString()} bytes. Nothing was saved.`,
    );
  }
  const digest = await sha256Hex(bytes);
  if (digest !== MODEL_SHA256) {
    throw new Error(
      'SHA-256 mismatch: this is not the official YOLOX-s file (or it is corrupted). ' +
        'Nothing was saved.',
    );
  }
}

/** Cached model bytes, or null. Cached bytes were verified on save. */
export async function cachedModel(): Promise<ArrayBuffer | null> {
  try {
    return await idbGet<ArrayBuffer>(MODEL_KEY);
  } catch {
    return null;
  }
}

export async function cacheModel(bytes: ArrayBuffer): Promise<void> {
  await verifyModel(bytes);
  await idbPut(MODEL_KEY, bytes);
}

/**
 * One-click download attempt. Expected to fail with a CORS/network
 * error from GitHub Pages (see header); the caller then shows the
 * guided fallback. Resolves only with verified, cached bytes.
 */
export async function downloadModel(
  onProgress?: (received: number, total: number) => void,
): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(MODEL_URL);
  } catch {
    throw new Error(
      'The browser blocked the direct download (GitHub sends no CORS headers for ' +
        'release files). Use the guided route below: download the file, then pick it here.',
    );
  }
  if (!response.ok || !response.body) {
    throw new Error(`Download failed (HTTP ${response.status}). Use the guided route below.`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(received, MODEL_BYTES);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  await cacheModel(bytes.buffer);
  return bytes.buffer;
}
