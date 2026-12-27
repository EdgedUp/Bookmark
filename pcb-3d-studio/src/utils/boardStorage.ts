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

const GATEWAY_PREFIX = 'dla-pcb3d::v1::';
const SENTINEL_KEYS = new Set(['', 'default', 'unknown', 'null', 'undefined', 'none', 'untitled']);

export function isValidBoardKey(boardKey: string | null | undefined): boardKey is string {
  if (typeof boardKey !== 'string') return false;
  const trimmed = boardKey.trim();
  if (trimmed.length < 6) return false;
  return !SENTINEL_KEYS.has(trimmed.toLowerCase());
}

export function buildBoardStorageKey(namespace: string, boardKey: string): string {
  const ns = namespace.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  return `${GATEWAY_PREFIX}${ns}::${boardKey.trim()}`;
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
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeBoardStorageJson<T>(
  namespace: string,
  boardKey: string | null | undefined,
  value: T,
  storage: Pick<Storage, 'setItem'> | null = defaultStorage(),
): SafeStorageResult {
  if (!isValidBoardKey(boardKey)) {
    return { ok: false, quotaExceeded: false, error: 'Refused weak or sentinel boardKey' };
  }
  try {
    return safeStorageSet(buildBoardStorageKey(namespace, boardKey), JSON.stringify(value), storage);
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: false,
      error: err instanceof Error ? err.message : String(err),
    };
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
