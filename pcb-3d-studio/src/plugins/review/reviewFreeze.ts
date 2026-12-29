/**
 * Review session identity, audit helpers, canonical serialization, and
 * freeze/hash snapshot verification (extracted from review.ts).
 */
import type { AuditEntry, FrozenSnapshot, ReviewSession } from './review';

let uidCounter = 0;
export function reviewUid(prefix = 'rev'): string {
  uidCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${uidCounter.toString(36)}${rand}`;
}

export function nowIso(now?: string): string {
  return now && now.trim() ? now : new Date().toISOString();
}

export function audit(actor: string, action: string, detail: string, at: string): AuditEntry {
  return { id: reviewUid('aud'), at, actor: actor || 'reviewer', action, detail };
}

export function touch(session: ReviewSession, at: string, entry?: AuditEntry): ReviewSession {
  return {
    ...session,
    updatedAt: at,
    activity: entry ? [...session.activity.slice(-499), entry] : session.activity,
  };
}

/** Stable JSON with sorted object keys (for hashing / comparison). */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(',')}}`;
}

/** Content that defines the frozen snapshot (excludes the freeze record itself + activity). */
export function snapshotPayload(session: ReviewSession): string {
  const { frozen: _frozen, activity: _activity, updatedAt: _updatedAt, ...rest } = session;
  return canonicalStringify(rest);
}

/** FNV-1a 64-bit. Non-cryptographic integrity checksum — labelled as such. */
export function fnv1a64Hex(text: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i) & 0xff);
    hash = (hash * prime) & mask;
    hash ^= BigInt((text.charCodeAt(i) >> 8) & 0xff);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export function freezeSnapshotSync(
  session: ReviewSession, by = '', now?: string,
): ReviewSession {
  const at = nowIso(now);
  const actor = by || session.metadata.reviewer || 'reviewer';
  const frozen: FrozenSnapshot = {
    hash: fnv1a64Hex(snapshotPayload(session)),
    algorithm: 'FNV-1a-64 (non-cryptographic checksum)',
    at, by: actor,
  };
  return touch({ ...session, frozen }, at,
    audit(actor, 'snapshot-frozen', `${frozen.algorithm}: ${frozen.hash}`, at));
}

/** SHA-256 via WebCrypto when available; falls back to the FNV checksum. */
export async function freezeSnapshot(
  session: ReviewSession, by = '', now?: string,
): Promise<ReviewSession> {
  const at = nowIso(now);
  const actor = by || session.metadata.reviewer || 'reviewer';
  const payload = snapshotPayload(session);
  try {
    const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
    if (subtle && typeof TextEncoder !== 'undefined') {
      const digest = await subtle.digest('SHA-256', new TextEncoder().encode(payload));
      const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const frozen: FrozenSnapshot = { hash, algorithm: 'SHA-256', at, by: actor };
      return touch({ ...session, frozen }, at,
        audit(actor, 'snapshot-frozen', `SHA-256: ${hash}`, at));
    }
  } catch {
    // fall through to checksum
  }
  return freezeSnapshotSync(session, actor, at);
}

export function verifyFrozenSnapshot(session: ReviewSession): {
  frozen: boolean;
  matches: boolean | null;
  note: string;
} {
  if (!session.frozen) return { frozen: false, matches: null, note: 'No frozen snapshot.' };
  if (session.frozen.algorithm.startsWith('FNV')) {
    const matches = fnv1a64Hex(snapshotPayload(session)) === session.frozen.hash;
    return {
      frozen: true, matches,
      note: matches ? 'Content matches frozen checksum.' : 'Content has changed since freeze.',
    };
  }
  return {
    frozen: true, matches: null,
    note: `Frozen with ${session.frozen.algorithm}; checking SHA-256 asynchronously…`,
  };
}

/** Verify both FNV-1a-64 and WebCrypto SHA-256 frozen snapshots. */
export async function verifyFrozenSnapshotAsync(session: ReviewSession): Promise<{
  frozen: boolean;
  matches: boolean | null;
  note: string;
}> {
  if (!session.frozen) return { frozen: false, matches: null, note: 'No frozen snapshot.' };
  if (session.frozen.algorithm.startsWith('FNV')) return verifyFrozenSnapshot(session);
  if (session.frozen.algorithm === 'SHA-256') {
    try {
      const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
      if (subtle && typeof TextEncoder !== 'undefined') {
        const digest = await subtle.digest('SHA-256', new TextEncoder().encode(snapshotPayload(session)));
        const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
        const matches = hash === session.frozen.hash;
        return {
          frozen: true, matches,
          note: matches ? 'Content matches frozen SHA-256 digest.' : 'Content has changed since freeze (SHA-256 mismatch).',
        };
      }
    } catch {
      // fall through
    }
  }
  return {
    frozen: true, matches: null,
    note: `Frozen with ${session.frozen.algorithm}; WebCrypto unavailable to verify.`,
  };
}
