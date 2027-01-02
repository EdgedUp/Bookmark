import {
  isValidBoardKey,
  readBoardStorageJson,
  writeBoardStorageJson,
} from '../../utils/boardStorage';

export type AuditWaiverKind = 'emc' | 'pdn' | 'testcov';

export interface AuditFindingWaiverTarget {
  category: string;
  netName: string;
  layerName?: string | null;
  xMm: number;
  yMm: number;
  refDes?: string;
}

export interface AuditWaiverEntry {
  key: string;
  kind: AuditWaiverKind;
  category: string;
  reason: string;
  waivedAt: number;
}

const NAMESPACE_BY_KIND: Record<AuditWaiverKind, string> = {
  emc: 'emc-waivers',
  pdn: 'pdn-waivers',
  testcov: 'testcov-waivers',
};

/**
 * Stable per-finding fingerprint so waivers survive re-runs even when
 * sequential finding IDs shift after threshold adjustments.
 */
export function auditFindingKey(
  kind: AuditWaiverKind,
  f: AuditFindingWaiverTarget,
): string {
  const x = Number.isFinite(f.xMm) ? f.xMm.toFixed(2) : '';
  const y = Number.isFinite(f.yMm) ? f.yMm.toFixed(2) : '';
  const layer = f.layerName ?? '';
  const ref = f.refDes ?? '';
  return `${kind}::${f.category}::${layer}::${f.netName}::${x},${y}::${ref}`;
}

export function loadAuditWaivers(
  kind: AuditWaiverKind,
  boardKey: string | null | undefined,
): Record<string, AuditWaiverEntry> {
  if (!isValidBoardKey(boardKey)) return {};
  const parsed = readBoardStorageJson<unknown>(NAMESPACE_BY_KIND[kind], boardKey);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: Record<string, AuditWaiverEntry> = {};
  for (const [k, raw] of Object.entries(parsed as Record<string, unknown>)) {
    if (!k || k === '__proto__' || k === 'constructor') continue;
    if (raw && typeof raw === 'object' && 'key' in raw && 'category' in raw) {
      const e = raw as Partial<AuditWaiverEntry>;
      out[k] = {
        key: String(e.key),
        kind,
        category: String(e.category),
        reason: typeof e.reason === 'string' ? e.reason.slice(0, 500) : '',
        waivedAt: typeof e.waivedAt === 'number' && Number.isFinite(e.waivedAt)
          ? e.waivedAt
          : Date.now(),
      };
    }
  }
  return out;
}

export function saveAuditWaivers(
  kind: AuditWaiverKind,
  boardKey: string | null | undefined,
  waivers: Record<string, AuditWaiverEntry>,
): boolean {
  if (!isValidBoardKey(boardKey)) return false;
  return writeBoardStorageJson(NAMESPACE_BY_KIND[kind], boardKey, waivers).ok;
}

export function partitionWaivedFindings<T extends AuditFindingWaiverTarget>(
  kind: AuditWaiverKind,
  findings: readonly T[],
  waivers: Readonly<Record<string, AuditWaiverEntry>>,
): { active: T[]; waived: T[]; waivedCount: number } {
  const active: T[] = [];
  const waived: T[] = [];
  for (const f of findings) {
    if (waivers[auditFindingKey(kind, f)]) waived.push(f);
    else active.push(f);
  }
  return { active, waived, waivedCount: waived.length };
}
