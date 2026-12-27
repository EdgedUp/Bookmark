/**
 * Canonical per-board storage gateway.
 *
 * - Rejects sentinel / weak keys (`''`, `'default'`, `'unknown'`, `'null'`,
 *   `'undefined'`, or strings < 6 chars) so unrelated boards can never collide.
 * - Namespaces all entries under `dla-pcb3d::v1::<namespace>::<boardKey>`.
 * - Uses `safeStorageSet` to report quota/privacy-mode errors cleanly.
 * - Supports one-release legacy read fallback without migrating weak keys.
 */
import { safeStorageSet, type SafeStorageResult } from './safeStorage';

export const BOARD_STORAGE_SCHEMA_VERSION = 1;
const GATEWAY_PREFIX = 'dla-pcb3d::v1::';
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

export interface VersionedBoardPayload<T> {
  v: number;
  data: T;
}

/**
 * Strictly accepts only 64-character hex SHA-256 digests.
 * Sentinel names (`default`, `unknown`, `no-board`, `board`), FNV hashes, and
 * arbitrary board filenames are rejected so unrelated boards can never collide.
 */
export function isValidBoardKey(boardKey: string | null | undefined): boardKey is string {
  if (typeof boardKey !== 'string') return false;
  return SHA256_HEX_RE.test(boardKey.trim());
}

export function buildBoardStorageKey(namespace: string, boardKey: string): string {
  const ns = namespace.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  return `${GATEWAY_PREFIX}${ns}::${boardKey.trim().toLowerCase()}`;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : (globalThis.localStorage ?? null);
  } catch {
    return null;
  }
}

export interface BoardStorageReadOptions {
  /** Optional legacy key for one-release read fallback. */
  legacyKey?: string;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}

function unwrapPayload<T>(parsed: unknown): T | null {
  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    'v' in parsed &&
    'data' in parsed &&
    (parsed as VersionedBoardPayload<T>).v === BOARD_STORAGE_SCHEMA_VERSION
  ) {
    return (parsed as VersionedBoardPayload<T>).data;
  }
  return parsed as T;
}

export function readBoardStorageJson<T>(
  namespace: string,
  boardKey: string | null | undefined,
  opts: BoardStorageReadOptions = {},
): T | null {
  if (!isValidBoardKey(boardKey)) return null;
  const storage = opts.storage ?? defaultStorage();
  if (!storage) return null;
  const key = buildBoardStorageKey(namespace, boardKey);
  try {
    const raw = storage.getItem(key) ?? (opts.legacyKey ? storage.getItem(opts.legacyKey) : null);
    if (!raw) return null;
    return unwrapPayload<T>(JSON.parse(raw));
  } catch {
    return null;
  }
}

type QuotaErrorListener = (result: SafeStorageResult, namespace: string) => void;
const quotaListeners = new Set<QuotaErrorListener>();

export function onBoardStorageError(listener: QuotaErrorListener): () => void {
  quotaListeners.add(listener);
  return () => { quotaListeners.delete(listener); };
}

export function writeBoardStorageJson<T>(
  namespace: string,
  boardKey: string | null | undefined,
  value: T,
  storage: Pick<Storage, 'setItem'> | null = defaultStorage(),
): SafeStorageResult {
  if (!isValidBoardKey(boardKey)) {
    return { ok: false, quotaExceeded: false, error: 'Refused non-SHA-256 boardKey' };
  }
  try {
    const envelope: VersionedBoardPayload<T> = { v: BOARD_STORAGE_SCHEMA_VERSION, data: value };
    const result = safeStorageSet(buildBoardStorageKey(namespace, boardKey), JSON.stringify(envelope), storage);
    if (!result.ok) {
      for (const listener of quotaListeners) listener(result, namespace);
    }
    return result;
  } catch (err) {
    const res: SafeStorageResult = {
      ok: false,
      quotaExceeded: false,
      error: err instanceof Error ? err.message : String(err),
    };
    for (const listener of quotaListeners) listener(res, namespace);
    return res;
  }
}

export function removeBoardStorageKey(
  namespace: string,
  boardKey: string | null | undefined,
  storage: Pick<Storage, 'removeItem'> | null = defaultStorage(),
): void {
  if (!isValidBoardKey(boardKey) || !storage) return;
  try {
    storage.removeItem(buildBoardStorageKey(namespace, boardKey));
  } catch {
    /* ignore storage errors */
  }
}
