import type { BomColumnMapping, WorkspacePackageJson } from '../types/ecad';

const DB_NAME = 'ecad-cross-probe-db';
const STORE_NAME = 'workspace';
const SESSION_KEY = 'active-session';
const SESSION_INDEX_KEY = 'session-index';

export interface SavedSessionPayload {
  bom: {
    fileName: string;
    rawMatrix: unknown[][];
    headerRowIndex: number;
    mapping: BomColumnMapping;
  } | null;
  schematic: {
    fileName: string;
    pdfBytes: Uint8Array;
  } | null;
  pba: {
    fileName: string;
    pdfBytes: Uint8Array;
  } | null;
}

export interface PersistResult {
  ok: boolean;
  quotaExceeded?: boolean;
  error?: string;
}

export interface NamedSessionMeta {
  id: string;
  name: string;
  updatedAt: string;
  bomFileName: string | null;
  schematicFileName: string | null;
  pbaFileName: string | null;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: unknown; code?: unknown; message?: unknown };
  const name = typeof e.name === 'string' ? e.name : '';
  const code = typeof e.code === 'number' ? e.code : -1;
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014 ||
    msg.includes('quota')
  );
}

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putRecord(key: string, value: unknown): Promise<PersistResult> {
  try {
    const db = await openWorkspaceDb();
    return await new Promise<PersistResult>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => resolve({ ok: true });
      tx.onabort = () => {
        const err = tx.error || req.error;
        resolve({
          ok: false,
          quotaExceeded: isQuotaExceededError(err),
          error: err ? String(err.message || err.name || err) : 'IndexedDB transaction aborted',
        });
      };
      tx.onerror = () => {
        const err = tx.error || req.error;
        resolve({
          ok: false,
          quotaExceeded: isQuotaExceededError(err),
          error: err ? String(err.message || err.name || err) : 'IndexedDB write failed',
        });
      };
    });
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: isQuotaExceededError(err),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function getRecord<T>(key: string): Promise<T | null> {
  try {
    const db = await openWorkspaceDb();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function deleteRecord(key: string): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore in restricted contexts
  }
}

export async function saveSessionToIndexedDb(
  payload: SavedSessionPayload,
  sessionKey: string = SESSION_KEY
): Promise<PersistResult> {
  return putRecord(sessionKey, payload);
}

export async function loadSessionFromIndexedDb(
  sessionKey: string = SESSION_KEY
): Promise<SavedSessionPayload | null> {
  return getRecord<SavedSessionPayload>(sessionKey);
}

export async function listNamedSessions(): Promise<NamedSessionMeta[]> {
  const idx = await getRecord<NamedSessionMeta[]>(SESSION_INDEX_KEY);
  return Array.isArray(idx) ? idx : [];
}

export async function saveNamedSession(
  name: string,
  payload: SavedSessionPayload,
  existingId?: string
): Promise<PersistResult & { meta?: NamedSessionMeta }> {
  const cleanName = name.trim() || 'Untitled Project';
  const id = existingId || `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const saveRes = await saveSessionToIndexedDb(payload, `session:${id}`);
  if (!saveRes.ok) return saveRes;

  const meta: NamedSessionMeta = {
    id,
    name: cleanName,
    updatedAt: new Date().toISOString(),
    bomFileName: payload.bom?.fileName ?? null,
    schematicFileName: payload.schematic?.fileName ?? null,
    pbaFileName: payload.pba?.fileName ?? null,
  };
  const current = await listNamedSessions();
  const next = [meta, ...current.filter((item) => item.id !== id)].slice(0, 25);
  const idxRes = await putRecord(SESSION_INDEX_KEY, next);
  if (!idxRes.ok) return idxRes;
  return { ok: true, meta };
}

export async function loadNamedSession(id: string): Promise<SavedSessionPayload | null> {
  return loadSessionFromIndexedDb(`session:${id}`);
}

export async function deleteNamedSession(id: string): Promise<void> {
  await deleteRecord(`session:${id}`);
  const current = await listNamedSessions();
  await putRecord(
    SESSION_INDEX_KEY,
    current.filter((item) => item.id !== id)
  );
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function buildWorkspaceJson(payload: SavedSessionPayload): string {
  const pkg: WorkspacePackageJson = {
    version: 1,
    exportedAt: new Date().toISOString(),
    bom: payload.bom,
    schematic: payload.schematic
      ? { fileName: payload.schematic.fileName, pdfBase64: uint8ToBase64(payload.schematic.pdfBytes) }
      : null,
    pba: payload.pba
      ? { fileName: payload.pba.fileName, pdfBase64: uint8ToBase64(payload.pba.pdfBytes) }
      : null,
  };
  return JSON.stringify(pkg);
}

export function parseWorkspaceJson(raw: string): SavedSessionPayload {
  const pkg = JSON.parse(raw) as WorkspacePackageJson;
  if (!pkg || pkg.version !== 1) {
    throw new Error('Invalid ECAD Cross-Probe workspace package.');
  }
  return {
    bom: pkg.bom ?? null,
    schematic: pkg.schematic
      ? { fileName: pkg.schematic.fileName, pdfBytes: base64ToUint8(pkg.schematic.pdfBase64) }
      : null,
    pba: pkg.pba
      ? { fileName: pkg.pba.fileName, pdfBytes: base64ToUint8(pkg.pba.pdfBase64) }
      : null,
  };
}
