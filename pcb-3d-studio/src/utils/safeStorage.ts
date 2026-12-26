/**
 * Safe `localStorage.setItem` wrapper returning structured success/failure so UI
 * callers can warn users on quota or privacy-mode storage errors instead of
 * silently dropping data.
 */

export interface SafeStorageResult {
  ok: boolean;
  quotaExceeded: boolean;
  error?: string;
}

export function safeStorageSet(
  key: string,
  value: string,
  storage: Pick<Storage, 'setItem'> | undefined | null = typeof window !== 'undefined'
    ? window.localStorage
    : globalThis.localStorage,
): SafeStorageResult {
  if (!storage) {
    return { ok: false, quotaExceeded: false, error: 'Storage unavailable' };
  }
  try {
    storage.setItem(key, value);
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : String(err);
    const quotaExceeded =
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      /quota/i.test(msg);
    return { ok: false, quotaExceeded, error: msg };
  }
}
