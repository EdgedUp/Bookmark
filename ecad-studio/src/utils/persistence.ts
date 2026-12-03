import type { BomColumnMapping, WorkspacePackageJson } from '../types/ecad';

const DB_NAME = 'ecad-cross-probe-db';
const STORE_NAME = 'workspace';
const SESSION_KEY = 'active-session';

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

export async function saveSessionToIndexedDb(payload: SavedSessionPayload): Promise<void> {
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(payload, SESSION_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore in restricted/private contexts
  }
}

export async function loadSessionFromIndexedDb(): Promise<SavedSessionPayload | null> {
  try {
    const db = await openWorkspaceDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SESSION_KEY);
      req.onsuccess = () => resolve((req.result as SavedSessionPayload) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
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
