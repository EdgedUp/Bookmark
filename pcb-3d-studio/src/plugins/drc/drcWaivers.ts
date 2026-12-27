import type { DrcViolation } from './drcEngine';

export interface DrcWaiverEntry {
  key: string;
  rule: DrcViolation['rule'];
  reason: string;
  waivedAt: number;
}

const STORAGE_PREFIX = 'pcb-3d-drc-waivers-v1:';

/**
 * Stable fingerprint for a DRC violation so waivers survive re-runs even when
 * sequential `drc-<N>` IDs shift after rule/threshold tweaks.
 */
export function drcViolationKey(v: DrcViolation): string {
  const x = v.xMm !== undefined ? v.xMm.toFixed(2) : '';
  const y = v.yMm !== undefined ? v.yMm.toFixed(2) : '';
  const targets = [...v.targetIds].sort().join('|');
  return `${v.rule}::${v.layerName ?? ''}::${v.netName ?? ''}::${x},${y}::${targets || v.message}`;
}

function storageKeyForBoard(boardKey: string): string {
  return `${STORAGE_PREFIX}${boardKey || 'default'}`;
}

export function loadDrcWaivers(boardKey: string): Record<string, DrcWaiverEntry> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(storageKeyForBoard(boardKey));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, DrcWaiverEntry> = {};
    for (const [k, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (val && typeof val === 'object' && 'key' in val && 'rule' in val) {
        const entry = val as DrcWaiverEntry;
        out[k] = {
          key: String(entry.key),
          rule: entry.rule,
          reason: typeof entry.reason === 'string' ? entry.reason : '',
          waivedAt: typeof entry.waivedAt === 'number' ? entry.waivedAt : Date.now(),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveDrcWaivers(boardKey: string, waivers: Record<string, DrcWaiverEntry>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(storageKeyForBoard(boardKey), JSON.stringify(waivers));
  } catch {
    // Best-effort persistence (file:// or storage quota)
  }
}
