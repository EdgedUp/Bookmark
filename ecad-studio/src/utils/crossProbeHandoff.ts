/**
 * Cross-probe deep-link handoff between the 3D PCB viewer and ECAD
 * Cross-Probe. Duplicated verbatim in both apps (activeBomHandoff
 * pattern): pcb-3d-studio/src/utils/crossProbeHandoff.ts and
 * ecad-studio/src/utils/crossProbeHandoff.ts MUST stay identical; the
 * tests/cross-probe-handoff-parity.test.mjs guards full-file identity.
 *
 * Two channels, written synchronously in the click handler:
 *  - localStorage `dla-milspec-cross-probe-v1`:
 *    {v:1, source, updatedAt, kind, refDes?, netName?, routeNetNames?,
 *     boardHash?} — routeNetNames capped at 64 unique nets.
 *  - URL hash `#xp=<base64url>` compact JSON
 *    {v:1, src, k, r?, n? (root net), b? (boardHash), t (unix ms)}.
 *    routeNetNames NEVER ride in the hash. Payloads over 512 chars,
 *    malformed base64url, v !== 1, and missing/expired t fail closed.
 *
 * boardHash is a hash of the normalized board stem only — the raw
 * board/project name is never stored or put in the URL. Stem rules
 * (normalizeBoardStem, identical in both apps): strip directory path
 * and one file extension, lowercase, collapse every non-alphanumeric
 * run to '-', then repeatedly strip trailing document-kind tokens
 * (schematic/sch/pba/assembly/assy/bom/full/drawing/ipc2581) and
 * trailing revision tokens (rev<alnum>, rev-<alnum>, r<digits>,
 * v<digits>, version-<digits>). Revision stripping is deliberate: a
 * RevC IPC-2581 export must match the same board's RevC (or unmarked)
 * schematic/BOM PDFs, while a different board stem still mismatches.
 *
 * TTL is 10 minutes from t/updatedAt. With no board/project loaded
 * the handoff stays pending (hash + storage untouched, so a reload
 * inside the TTL keeps it); once evaluated against a loaded board
 * (matched, mismatch, or not found) it is consumed exactly once:
 * storage removed and #xp stripped via history.replaceState.
 *
 * Redaction is fail-closed and synchronous on both sides: outbound
 * refuses to write refDes/net/route/boardHash and does not navigate;
 * inbound refuses to apply and clears/strips immediately.
 */

export const CROSS_PROBE_STORAGE_KEY = 'dla-milspec-cross-probe-v1';
export const CROSS_PROBE_TTL_MS = 10 * 60 * 1000;
export const CROSS_PROBE_MAX_HASH_PAYLOAD = 512;
export const CROSS_PROBE_MAX_ROUTE_NETS = 64;

export type CrossProbeSource = 'pcb-3d' | 'ecad';
export type CrossProbeKind = 'refdes' | 'net' | 'route-chain';

export interface CrossProbeRecord {
  v: 1;
  source: CrossProbeSource;
  /** ISO timestamp (storage form). */
  updatedAt: string;
  /** Same instant as unix ms (hash `t`). */
  updatedAtMs: number;
  kind: CrossProbeKind;
  refDes?: string;
  /** Root net for kind 'net' and 'route-chain'. */
  netName?: string;
  /** Storage only, capped at 64 unique; never in the hash. */
  routeNetNames?: string[];
  boardHash?: string;
  /** Storage write failed at source; hash carries root/refdes only. */
  degradedStorage?: boolean;
}

export interface CrossProbeOutboundInput {
  source: CrossProbeSource;
  kind: CrossProbeKind;
  refDes?: string | null;
  netName?: string | null;
  routeNetNames?: readonly string[] | null;
  /** Raw board/project/file name; only its stem hash leaves the app. */
  boardName?: string | null;
  /** Precomputed boardHash (validated); boardName wins when both set. */
  boardHash?: string | null;
}

export type CrossProbeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const DOC_TOKENS = new Set([
  'schematic', 'sch', 'pba', 'assembly', 'assy', 'bom', 'full', 'drawing', 'ipc2581',
]);
const REVISION_TOKEN_RE = /^(?:rev[a-z0-9]*|r\d+|v\d+)$/;
const BOARD_HASH_RE = /^[0-9a-f]{16}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const MAX_NAME_CHARS = 128;
const FUTURE_SKEW_MS = 60 * 1000;

export function normalizeBoardStem(rawName: string | null | undefined): string | null {
  if (!rawName) return null;
  let stem = String(rawName).trim();
  if (!stem) return null;
  // Strip directory path (both separators; Windows exports included).
  stem = stem.split(/[\\/]/).pop() ?? '';
  // Strip one file extension (a leading dot is not an extension).
  const dot = stem.lastIndexOf('.');
  if (dot > 0) stem = stem.slice(0, dot);
  stem = stem.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!stem) return null;
  // Repeatedly strip trailing document-kind and revision tokens, in
  // either order ("board-revc-schematic", "board-schematic-rev-c").
  for (;;) {
    const tokens = stem.split('-');
    const last = tokens[tokens.length - 1];
    if (tokens.length > 1 && DOC_TOKENS.has(last)) {
      stem = tokens.slice(0, -1).join('-');
      continue;
    }
    if (tokens.length > 1 && REVISION_TOKEN_RE.test(last)) {
      stem = tokens.slice(0, -1).join('-');
      continue;
    }
    // "rev-c" / "version-2" spellings: marker token + short suffix.
    if (
      tokens.length > 2
      && (tokens[tokens.length - 2] === 'rev' || tokens[tokens.length - 2] === 'version')
      && /^[a-z0-9]{1,4}$/.test(last)
    ) {
      stem = tokens.slice(0, -2).join('-');
      continue;
    }
    break;
  }
  return stem || null;
}

function fnv1a64Hex(text: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export function boardHashForName(rawName: string | null | undefined): string | null {
  const stem = normalizeBoardStem(rawName);
  return stem ? fnv1a64Hex(stem) : null;
}

/** Outbound identity precedence: real board name beats generic raw export filename. */
export function preferredCrossProbeBoardName(names: {
  boardName?: string | null;
  rawXmlName?: string | null;
  sampleId?: string | null;
}): string | null {
  return names.boardName || names.rawXmlName || names.sampleId || null;
}

const crossProbeIdentityIds = new WeakMap<object, number>();
let crossProbeIdentitySeq = 0;
/** Stable identity token for slice gating (arrays/index objects). */
export function crossProbeIdentityKey(value: object | null | undefined): string {
  if (!value) return 'null';
  let id = crossProbeIdentityIds.get(value);
  if (id === undefined) {
    id = ++crossProbeIdentitySeq;
    crossProbeIdentityIds.set(value, id);
  }
  return `#${id}`;
}

/**
 * Gate for store-subscribe attempt(): run only when the relevant
 * slice key changes (or forced by mount/hashchange/expiry timer),
 * so hover/selection/toast churn never re-reads the handoff or
 * resets the pending expiry timer.
 */
export function createCrossProbeAttemptGate(): {
  shouldRun: (sliceKey: string, force?: boolean) => boolean;
} {
  let lastKey: string | null = null;
  return {
    shouldRun(sliceKey: string, force = false): boolean {
      if (!force && sliceKey === lastKey) return false;
      lastKey = sliceKey;
      return true;
    },
  };
}

export function boardHashesForNames(
  names: readonly (string | null | undefined)[],
): string[] {
  const out = new Set<string>();
  for (const name of names) {
    const hash = boardHashForName(name);
    if (hash) out.add(hash);
  }
  return [...out];
}

function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_NAME_CHARS) return null;
  // Control characters never belong in a refdes/net name.
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  return trimmed;
}

/** Cap at 64 unique (case-insensitive), root first when supplied. */
export function capRouteNetNames(
  routeNetNames: readonly string[] | null | undefined,
  rootNetName?: string | null,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string | null | undefined) => {
    const name = cleanName(raw ?? null);
    if (!name) return;
    const key = name.toUpperCase();
    if (seen.has(key) || out.length >= CROSS_PROBE_MAX_ROUTE_NETS) return;
    seen.add(key);
    out.push(name);
  };
  push(rootNetName);
  for (const name of routeNetNames ?? []) push(name);
  return out;
}

function isSource(value: unknown): value is CrossProbeSource {
  return value === 'pcb-3d' || value === 'ecad';
}

function isKind(value: unknown): value is CrossProbeKind {
  return value === 'refdes' || value === 'net' || value === 'route-chain';
}

function buildRecord(input: CrossProbeOutboundInput, nowMs: number): CrossProbeRecord | null {
  if (!isSource(input.source) || !isKind(input.kind)) return null;
  const record: CrossProbeRecord = {
    v: 1,
    source: input.source,
    updatedAt: new Date(nowMs).toISOString(),
    updatedAtMs: nowMs,
    kind: input.kind,
  };
  if (input.kind === 'refdes') {
    const refDes = cleanName(input.refDes ?? null);
    if (!refDes) return null;
    record.refDes = refDes;
  } else {
    const route = input.kind === 'route-chain'
      ? capRouteNetNames(input.routeNetNames, input.netName)
      : [];
    const root = cleanName(input.netName ?? null) ?? route[0] ?? null;
    if (!root) return null;
    record.netName = root;
    if (input.kind === 'route-chain') {
      record.routeNetNames = route.length ? route : [root];
    }
  }
  const boardHash = input.boardName
    ? boardHashForName(input.boardName)
    : (input.boardHash && BOARD_HASH_RE.test(input.boardHash) ? input.boardHash : null);
  if (boardHash) record.boardHash = boardHash;
  return record;
}

function base64UrlEncodeUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecodeUtf8(payload: string): string | null {
  if (!BASE64URL_RE.test(payload) || payload.length % 4 === 1) return null;
  try {
    const padded = payload.replace(/-/g, '+').replace(/_/g, '/')
      + '='.repeat((4 - (payload.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Encode the compact hash payload. Returns '#xp=...' or null when the
 * payload would exceed 512 chars (fail closed, never truncated).
 * routeNetNames are never included.
 */
export function encodeCrossProbeHash(record: CrossProbeRecord): string | null {
  const payload: Record<string, unknown> = {
    v: 1,
    src: record.source,
    k: record.kind,
    t: record.updatedAtMs,
  };
  if (record.refDes) payload.r = record.refDes;
  if (record.netName) payload.n = record.netName;
  if (record.boardHash) payload.b = record.boardHash;
  if (record.degradedStorage) payload.d = 1;
  const encoded = base64UrlEncodeUtf8(JSON.stringify(payload));
  if (encoded.length > CROSS_PROBE_MAX_HASH_PAYLOAD) return null;
  return `#xp=${encoded}`;
}

export type CrossProbeHashDecode =
  | { status: 'none' }
  | { status: 'ok'; record: CrossProbeRecord }
  | { status: 'invalid' | 'expired' };

export function decodeCrossProbeHash(hash: string, nowMs: number): CrossProbeHashDecode {
  const clean = String(hash || '').replace(/^#/, '');
  if (!clean) return { status: 'none' };
  const payload = new URLSearchParams(clean).get('xp');
  if (payload === null) return { status: 'none' };
  if (!payload || payload.length > CROSS_PROBE_MAX_HASH_PAYLOAD) return { status: 'invalid' };
  const text = base64UrlDecodeUtf8(payload);
  if (text === null) return { status: 'invalid' };
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { status: 'invalid' };
  }
  if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return { status: 'invalid' };
  if (!isSource(parsed.src) || !isKind(parsed.k)) return { status: 'invalid' };
  const t = parsed.t;
  if (typeof t !== 'number' || !Number.isInteger(t) || t <= 0) return { status: 'invalid' };
  if (t - nowMs > FUTURE_SKEW_MS) return { status: 'invalid' };
  if (nowMs - t > CROSS_PROBE_TTL_MS) return { status: 'expired' };
  const record: CrossProbeRecord = {
    v: 1,
    source: parsed.src,
    updatedAt: new Date(t).toISOString(),
    updatedAtMs: t,
    kind: parsed.k,
  };
  if (parsed.k === 'refdes') {
    const refDes = cleanName(parsed.r);
    if (!refDes) return { status: 'invalid' };
    record.refDes = refDes;
  } else {
    const netName = cleanName(parsed.n);
    if (!netName) return { status: 'invalid' };
    record.netName = netName;
  }
  if (parsed.b !== undefined) {
    if (typeof parsed.b !== 'string' || !BOARD_HASH_RE.test(parsed.b)) {
      return { status: 'invalid' };
    }
    record.boardHash = parsed.b;
  }
  if (parsed.d !== undefined) {
    if (parsed.d !== 1) return { status: 'invalid' };
    record.degradedStorage = true;
  }
  return { status: 'ok', record };
}

/** Remove only the xp param, preserving any other hash state. */
export function stripCrossProbeFromHash(hash: string): string {
  const clean = String(hash || '').replace(/^#/, '');
  if (!clean) return '';
  const params = new URLSearchParams(clean);
  params.delete('xp');
  const rest = params.toString();
  return rest ? `#${rest}` : '';
}

function defaultStorage(): CrossProbeStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function serializeRecord(record: CrossProbeRecord): string {
  const stored: Record<string, unknown> = {
    v: 1,
    source: record.source,
    updatedAt: record.updatedAt,
    kind: record.kind,
  };
  if (record.refDes) stored.refDes = record.refDes;
  if (record.netName) stored.netName = record.netName;
  if (record.routeNetNames?.length) stored.routeNetNames = record.routeNetNames;
  if (record.boardHash) stored.boardHash = record.boardHash;
  return JSON.stringify(stored);
}

function parseStoredRecord(raw: string | null, nowMs: number): CrossProbeRecord | null {
  if (!raw) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return null;
  if (!isSource(parsed.source) || !isKind(parsed.kind)) return null;
  const updatedAtMs = typeof parsed.updatedAt === 'string'
    ? Date.parse(parsed.updatedAt)
    : NaN;
  if (!Number.isFinite(updatedAtMs) || updatedAtMs <= 0) return null;
  if (updatedAtMs - nowMs > FUTURE_SKEW_MS) return null;
  if (nowMs - updatedAtMs > CROSS_PROBE_TTL_MS) return null;
  const record: CrossProbeRecord = {
    v: 1,
    source: parsed.source,
    updatedAt: new Date(updatedAtMs).toISOString(),
    updatedAtMs,
    kind: parsed.kind,
  };
  if (parsed.kind === 'refdes') {
    const refDes = cleanName(parsed.refDes);
    if (!refDes) return null;
    record.refDes = refDes;
  } else {
    const netName = cleanName(parsed.netName);
    if (!netName) return null;
    record.netName = netName;
    if (parsed.kind === 'route-chain') {
      const list = Array.isArray(parsed.routeNetNames)
        ? parsed.routeNetNames.filter((n): n is string => typeof n === 'string')
        : [];
      record.routeNetNames = capRouteNetNames(list, netName);
    }
  }
  if (parsed.boardHash !== undefined) {
    if (typeof parsed.boardHash !== 'string' || !BOARD_HASH_RE.test(parsed.boardHash)) {
      return null;
    }
    record.boardHash = parsed.boardHash;
  }
  return record;
}

export function clearCrossProbeHandoff(
  storage: CrossProbeStorage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(CROSS_PROBE_STORAGE_KEY);
  } catch {
    // Storage unavailable; nothing else can be cleared.
  }
}

export type CrossProbeOutboundResult =
  | {
      ok: true;
      url: string;
      record: CrossProbeRecord;
      /** Storage unavailable: hash-only link (route-chain = root net only). */
      degradedStorage?: boolean;
      note?: string;
    }
  | { ok: false; reason: 'redacted' | 'invalid' | 'too-large'; toast: string };

/**
 * Synchronous outbound: policy check, storage write, and URL build in
 * one call so the click handler can navigate (same-tab location.href
 * or window.open) with no async gap. Redaction refuses the write,
 * clears any stale handoff, and returns a toast instead of a URL.
 */
export function buildCrossProbeNavigation(args: {
  baseHref: string;
  input: CrossProbeOutboundInput;
  redacted: boolean;
  storage?: CrossProbeStorage | null;
  nowMs?: number;
}): CrossProbeOutboundResult {
  const storage = args.storage === undefined ? defaultStorage() : args.storage;
  if (args.redacted) {
    clearCrossProbeHandoff(storage);
    return {
      ok: false,
      reason: 'redacted',
      toast: 'Cross-probe handoff blocked by redaction policy.',
    };
  }
  const nowMs = args.nowMs ?? Date.now();
  const record = buildRecord(args.input, nowMs);
  if (!record) {
    return { ok: false, reason: 'invalid', toast: 'Nothing selected to cross-probe.' };
  }
  const hash = encodeCrossProbeHash(record);
  if (!hash) {
    return {
      ok: false,
      reason: 'too-large',
      toast: 'Cross-probe handoff too large to encode safely.',
    };
  }
  // Blocked storage (restricted file://, sandboxed iframe, quota)
  // must not kill the hash fallback: navigate hash-only, flagging
  // route-chain degradation (root net only) in the hash (d:1) so
  // the receiving app can surface it, plus a note for the caller.
  let degradedStorage = false;
  if (!storage) {
    degradedStorage = true;
  } else {
    try {
      storage.setItem(CROSS_PROBE_STORAGE_KEY, serializeRecord(record));
    } catch {
      degradedStorage = true;
    }
  }
  if (!degradedStorage) {
    return { ok: true, url: `${args.baseHref.split('#')[0]}${hash}`, record };
  }
  record.degradedStorage = true;
  const degradedHash = encodeCrossProbeHash(record) ?? hash;
  return {
    ok: true,
    url: `${args.baseHref.split('#')[0]}${degradedHash}`,
    record,
    degradedStorage: true,
    note: record.kind === 'route-chain'
      ? 'Browser storage is blocked, so the cross-probe link carries the root net only.'
      : 'Browser storage is blocked, so the cross-probe link is hash-only.',
  };
}

export type CrossProbeInboundRead =
  | { status: 'none' }
  | { status: 'own'; record: CrossProbeRecord }
  | { status: 'pending'; record: CrossProbeRecord }
  | { status: 'blocked-redacted'; toast: string }
  | { status: 'invalid' | 'expired'; toast: string };

/**
 * Read the inbound handoff (hash first, storage for the route list /
 * reload case). Does not consume: the caller evaluates against the
 * loaded board and consumes exactly once, except blocked/invalid/
 * expired which the caller clears+strips immediately. A handoff
 * written by this same app ('own') is left untouched so returning to
 * the source app never eats the target's pending handoff.
 */
export function readCrossProbeInbound(args: {
  ownSource: CrossProbeSource;
  hash: string;
  redacted: boolean;
  storage?: CrossProbeStorage | null;
  nowMs?: number;
}): CrossProbeInboundRead {
  const storage = args.storage === undefined ? defaultStorage() : args.storage;
  const nowMs = args.nowMs ?? Date.now();
  const decoded = decodeCrossProbeHash(args.hash, nowMs);
  let storedRaw: string | null = null;
  try {
    storedRaw = storage?.getItem(CROSS_PROBE_STORAGE_KEY) ?? null;
  } catch {
    storedRaw = null;
  }
  const stored = parseStoredRecord(storedRaw, nowMs);
  if (storedRaw && !stored) {
    // Malformed/expired storage record: drop it silently. An xp hash,
    // when present, still gets its own invalid/expired verdict below.
    clearCrossProbeHandoff(storage);
  }

  if (args.redacted && (decoded.status !== 'none' || stored)) {
    return {
      status: 'blocked-redacted',
      toast: 'Cross-probe handoff blocked by redaction policy.',
    };
  }
  if (decoded.status === 'invalid') {
    return { status: 'invalid', toast: 'Cross-probe link was invalid and was not applied.' };
  }
  if (decoded.status === 'expired') {
    return { status: 'expired', toast: 'Cross-probe link expired and was not applied.' };
  }
  if (decoded.status === 'ok') {
    const record = decoded.record;
    if (record.source === args.ownSource) return { status: 'own', record };
    // Attach the storage route list only when it is the same handoff:
    // same source/kind/root/board and same instant. A stale record
    // from another selection must never supply route nets.
    if (
      record.kind === 'route-chain'
      && stored
      && stored.source === record.source
      && stored.kind === record.kind
      && stored.netName?.toUpperCase() === record.netName?.toUpperCase()
      && (stored.boardHash ?? null) === (record.boardHash ?? null)
      && stored.updatedAtMs === record.updatedAtMs
      && stored.routeNetNames?.length
    ) {
      record.routeNetNames = stored.routeNetNames;
    }
    return { status: 'pending', record };
  }
  if (stored) {
    if (stored.source === args.ownSource) return { status: 'own', record: stored };
    return { status: 'pending', record: stored };
  }
  return { status: 'none' };
}

/** Consume once: remove storage and strip #xp via history.replaceState. */
export function consumeCrossProbeHandoff(args: {
  storage?: CrossProbeStorage | null;
  location?: Pick<Location, 'pathname' | 'search' | 'hash'>;
  history?: Pick<History, 'replaceState'>;
} = {}): void {
  clearCrossProbeHandoff(args.storage === undefined ? defaultStorage() : args.storage);
  const loc = args.location ?? (typeof window !== 'undefined' ? window.location : null);
  const hist = args.history ?? (typeof window !== 'undefined' ? window.history : null);
  if (loc && hist) {
    try {
      hist.replaceState(
        null,
        '',
        `${loc.pathname}${loc.search}${stripCrossProbeFromHash(loc.hash)}`,
      );
    } catch {
      // file:// replaceState can throw in some browsers; storage is
      // already cleared and the TTL bounds any hash replay.
    }
  }
}

export type CrossProbeDecision =
  | { action: 'pending'; consume: false }
  | { action: 'blocked-redacted' | 'expired' | 'mismatch' | 'not-found'; consume: true; toast: string }
  | { action: 'select-refdes'; consume: true; refDes: string; toast: string }
  | { action: 'highlight-net'; consume: true; netName: string; toast: string };

/**
 * Pure inbound evaluation. Order is fail-closed: redaction, expiry,
 * board mismatch (as soon as identity is known, even before the
 * net/refdes indexes are ready), pending until ready, then existence.
 * A same-named net/refdes on a different board is never highlighted.
 * netExists/refDesExists receive the candidate as written; callers do
 * their uppercase index lookup inside.
 */
export function evaluateCrossProbeInbound(args: {
  record: CrossProbeRecord;
  ownSource: CrossProbeSource;
  redacted: boolean;
  /** Board/project data needed for this kind is loaded. */
  ready: boolean;
  /** Hashes of every loaded board/project/file name; empty = unknown. */
  loadedBoardHashes: readonly string[];
  refDesExists: (refDes: string) => boolean;
  netExists: (netName: string) => boolean;
  nowMs?: number;
}): CrossProbeDecision {
  const { record } = args;
  if (record.source === args.ownSource) return { action: 'pending', consume: false };
  if (args.redacted) {
    return {
      action: 'blocked-redacted',
      consume: true,
      toast: 'Cross-probe handoff blocked by redaction policy.',
    };
  }
  const nowMs = args.nowMs ?? Date.now();
  if (nowMs - record.updatedAtMs > CROSS_PROBE_TTL_MS) {
    return {
      action: 'expired',
      consume: true,
      toast: 'Cross-probe link expired and was not applied.',
    };
  }
  if (record.boardHash) {
    const identityKnown = args.loadedBoardHashes.length > 0;
    if (identityKnown && !args.loadedBoardHashes.includes(record.boardHash)) {
      return {
        action: 'mismatch',
        consume: true,
        toast: 'Cross-probe handoff is for a different board — not applied.',
      };
    }
    if (!identityKnown && args.ready) {
      // Loaded but identity cannot be proven: fail closed rather than
      // highlight a same-named net/refdes on an unknown board.
      return {
        action: 'mismatch',
        consume: true,
        toast: 'Cross-probe handoff is for a different board — not applied.',
      };
    }
  }
  if (!args.ready) return { action: 'pending', consume: false };

  if (record.kind === 'refdes') {
    const refDes = record.refDes ?? '';
    if (refDes && args.refDesExists(refDes)) {
      return {
        action: 'select-refdes',
        consume: true,
        refDes,
        toast: `Cross-probe: selected ${refDes}.`,
      };
    }
    return {
      action: 'not-found',
      consume: true,
      toast: `Cross-probe: refdes ${refDes} not found here.`,
    };
  }

  if (record.kind === 'net') {
    const netName = record.netName ?? '';
    if (netName && args.netExists(netName)) {
      return {
        action: 'highlight-net',
        consume: true,
        netName,
        toast: `Cross-probe: highlighted net ${netName}.`,
      };
    }
    return {
      action: 'not-found',
      consume: true,
      toast: `Cross-probe: net ${netName} not found here; current highlight unchanged.`,
    };
  }

  // route-chain: first matching net from the storage list, else root.
  const candidates = record.routeNetNames?.length
    ? record.routeNetNames
    : (record.netName ? [record.netName] : []);
  for (let i = 0; i < candidates.length; i++) {
    if (args.netExists(candidates[i])) {
      const notes: string[] = [];
      if (i > 0) notes.push('partial: earlier route nets not found here');
      if (record.degradedStorage && !record.routeNetNames?.length) {
        notes.push('storage blocked at source; root net only');
      }
      if (candidates.length >= CROSS_PROBE_MAX_ROUTE_NETS) {
        notes.push('route list capped at 64 nets; may be truncated');
      }
      return {
        action: 'highlight-net',
        consume: true,
        netName: candidates[i],
        toast: `Cross-probe route: first match highlighted (${candidates[i]})`
          + (notes.length ? ` — ${notes.join('; ')}.` : '.'),
      };
    }
  }
  return {
    action: 'not-found',
    consume: true,
    toast: 'Cross-probe route: no route nets found here; current highlight unchanged.',
  };
}
