import { type GeometryBox, type GeometryIndex, gltfToBoardMm, mmToMils } from '../core/geometryIndex';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import { escapeCsvCell } from './activeBomHandoff';
import {
  getActiveExportContext,
  prepareBinaryExport,
  prepareTextExport,
  type ExportFormat,
  type ExportPolicy,
} from './exportGateway';

export interface FormattedElementCoords {
  xMm: number;
  yMm: number;
  zMm: number;
  sizeXMm: number;
  sizeYMm: number;
  xyText: string;
  xyzText: string;
}

export function formatElementCoordsMm(box: GeometryBox): FormattedElementCoords {
  const c = gltfToBoardMm(box.center);
  const a = gltfToBoardMm(box.min);
  const b = gltfToBoardMm(box.max);
  const xMm = c[0];
  const yMm = c[1];
  const zMm = c[2];
  const sizeXMm = Math.abs(b[0] - a[0]);
  const sizeYMm = Math.abs(b[1] - a[1]);
  return {
    xMm,
    yMm,
    zMm,
    sizeXMm,
    sizeYMm,
    xyText: `${xMm.toFixed(3)}, ${yMm.toFixed(3)}`,
    xyzText: `${xMm.toFixed(3)}, ${yMm.toFixed(3)}, ${zMm.toFixed(3)}`,
  };
}

export function buildEcadCoordsCsv(
  bomRows: readonly BomRow[],
  geometryIndex: GeometryIndex | null,
): string {
  const headers = [
    'RefDes',
    'Part Number',
    'Package',
    'Side',
    'Mount',
    'Center X (mm)',
    'Center Y (mm)',
    'Center Z (mm)',
    'Center X (mil)',
    'Center Y (mil)',
    'Size X (mm)',
    'Size Y (mm)',
    'Pins',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of bomRows) {
    const box = geometryIndex?.getBox(row.id) ?? null;
    const coords = box ? formatElementCoordsMm(box) : null;
    lines.push(
      [
        row.refDes,
        row.partNumber,
        row.packageName,
        row.side,
        row.mount,
        coords ? coords.xMm.toFixed(4) : '',
        coords ? coords.yMm.toFixed(4) : '',
        coords ? coords.zMm.toFixed(4) : '',
        coords ? mmToMils(coords.xMm).toFixed(2) : '',
        coords ? mmToMils(coords.yMm).toFixed(2) : '',
        coords ? coords.sizeXMm.toFixed(4) : '',
        coords ? coords.sizeYMm.toFixed(4) : '',
        row.pinCount,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function buildNetlistJson(
  boardName: string,
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
): string {
  const pinsByNet = new Map<string, Array<{ pin: string; refDes: string; number: string; name: string }>>();
  for (const pin of pins) {
    if (!pin.netId) continue;
    const list = pinsByNet.get(pin.netId) ?? [];
    list.push({
      pin: pin.id,
      refDes: pin.refDes,
      number: pin.number,
      name: pin.name,
    });
    pinsByNet.set(pin.netId, list);
  }
  const payload = {
    version: 1,
    board: boardName || 'pcb-board',
    exportedAt: new Date().toISOString(),
    netCount: nets.length,
    pinCount: pins.length,
    nets: nets.map((net) => ({
      id: net.id,
      name: net.name,
      pinCount: net.pinCount,
      nodes: pinsByNet.get(net.id) ?? [],
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function buildNetlistCsv(
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
): string {
  const nameById = new Map(nets.map((n) => [n.id, n.name]));
  const headers = ['Net Name', 'Net ID', 'RefDes', 'Pin Number', 'Pin Name'];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const pin of pins) {
    if (!pin.netId) continue;
    lines.push(
      [
        pin.netName ?? nameById.get(pin.netId) ?? pin.netId,
        pin.netId,
        pin.refDes,
        pin.number,
        pin.name,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function safeFileStem(boardName: string): string {
  return (boardName || 'pcb-board').replace(/[^A-Za-z0-9._-]+/g, '_');
}

export interface DownloadTextOptions {
  policy?: ExportPolicy;
  boardName?: string;
  sourceSha256?: string | null;
  format?: ExportFormat;
  /** Real binary bytes for embedded-text leak scanning and FNV-1a manifest hashing. */
  rawBytes?: Uint8Array;
  /** Content already passed ExportGateway (e.g. redacted JSON); copy
   *  verbatim instead of re-gating/wrapping in a second manifest. */
  preGated?: boolean;
}

export function inferExportFormat(filename: string, explicit?: ExportFormat): ExportFormat {
  if (explicit) return explicit;
  const ext = (filename.split('.').pop()?.toLowerCase() ?? 'txt');
  if (
    ext === 'json' || ext === 'csv' || ext === 'md' || ext === 'html' ||
    ext === 'pptx' || ext === 'pdf' || ext === 'svg' || ext === 'png' ||
    ext === 'glb' || ext === 'xml' || ext === 'txt' || ext === 'zip' || ext === 'py'
  ) {
    return ext;
  }
  if (ext === 'step' || ext === 'stp') return 'step';
  return 'txt';
}

const CLASSIFICATION_RANK: Record<string, number> = {
  PUBLIC: 0, INTERNAL: 1, 'INTERNAL USE': 1, CONFIDENTIAL: 2, CUI: 3, RESTRICTED: 4, ITAR: 5,
};
const UNKNOWN_CLASSIFICATION_RANK = 100; // fail closed: unmapped markings outrank ITAR
function classificationRank(label: string): number {
  return CLASSIFICATION_RANK[label.trim().toUpperCase()] ?? UNKNOWN_CLASSIFICATION_RANK;
}
export function stricterClassification(global: string, local?: string): string {
  // Whitespace-only markings carry no label: ignore them rather than
  // treating blank as an unknown marking that wins and erases the real one.
  // If both sides are blank, fail closed to the Internal floor.
  const g = (global ?? '').trim();
  const l = (local ?? '').trim();
  if (!l) return g || 'Internal';
  if (!g) return l;
  const gRank = classificationRank(g);
  const lRank = classificationRank(l);
  const unknownLabels = [
    ...(gRank === UNKNOWN_CLASSIFICATION_RANK ? [g] : []),
    ...(lRank === UNKNOWN_CLASSIFICATION_RANK && l.toUpperCase() !== g.toUpperCase() ? [l] : []),
  ];
  if (unknownLabels.length > 0) {
    console.warn(
      `[export] Unrecognized classification ${unknownLabels.map((label) => `"${label}"`).join(', ')}; treating as above ITAR (fail-closed).`,
    );
  }
  if (lRank > gRank) return l;
  if (gRank > lRank) return g;
  // Equal rank: two different unknown markings cannot be ordered, so
  // preserve both labels rather than silently downgrading either one.
  if (gRank === UNKNOWN_CLASSIFICATION_RANK && g.toUpperCase() !== l.toUpperCase()) {
    return `${g} / ${l}`;
  }
  return g;
}

/** Typed cross-board abort: the only mergePolicy failure copyToClipboard
 *  maps to a structured 'cross-board' result. Any other error (a broken
 *  context provider, a bug) rethrows instead of being mislabeled. */
export class CrossBoardExportError extends Error {
  constructor(message = 'Export aborted: board changed while export was in progress.') {
    super(message);
    this.name = 'CrossBoardExportError';
  }
}

export function mergePolicy(opts?: DownloadTextOptions): { policy: ExportPolicy; boardIdentity: { boardName: string; sourceSha256: string | null } } {
  const active = getActiveExportContext();
  // Async export started on another board must not download under the
  // current board's identity/policy (cross-board leak/mislabel).
  // Fail closed on any explicit identity that cannot be proven current:
  // mismatch, captured-but-board-gone, or captured-null while a board is
  // now loaded. Both-null (no board either time) is the only null pass.
  if (opts && 'sourceSha256' in opts) {
    const captured = opts.sourceSha256 || null;
    const current = active.boardIdentity.sourceSha256 || null;
    if (captured !== current) {
      throw new CrossBoardExportError();
    }
  }
  const mergedTokens = [
    ...(active.policy.forbiddenTokens ?? []),
    ...(opts?.policy?.forbiddenTokens ?? []),
  ];
  return {
    policy: {
      // Redaction is monotonic: a local toggle can enable it, never disable
      // a globally-enabled policy.
      redacted: active.policy.redacted || (opts?.policy?.redacted ?? false),
      // Classification is monotonic too: stricter of global/local wins,
      // a local label can raise but never lower the global marking.
      classification: stricterClassification(
        active.policy.classification,
        opts?.policy?.classification,
      ),
      forbiddenTokens: mergedTokens,
    },
    boardIdentity: {
      boardName: opts?.boardName ?? active.boardIdentity.boardName,
      sourceSha256: opts?.sourceSha256 ?? active.boardIdentity.sourceSha256,
    },
  };
}

function decodeDataUrlBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return new Uint8Array(0);
  const meta = dataUrl.slice(0, comma).toLowerCase();
  const body = dataUrl.slice(comma + 1);
  if (meta.includes(';base64')) {
    try {
      const bin = atob(body);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch {
      return new Uint8Array(0);
    }
  }
  try {
    return new TextEncoder().encode(decodeURIComponent(body));
  } catch {
    return new TextEncoder().encode(body);
  }
}

export function downloadDataUrl(dataUrl: string, filename: string, opts?: DownloadTextOptions): void {
  const ctx = mergePolicy(opts);
  if (ctx.policy.redacted) {
    const fmt = inferExportFormat(filename, opts?.format);
    const probeBytes = opts?.rawBytes ?? decodeDataUrlBytes(dataUrl);
    const gate = prepareBinaryExport(
      {
        format: fmt,
        label: filename.replace(/\.[^.]+$/, ''),
        policy: ctx.policy,
        boardIdentity: ctx.boardIdentity,
      },
      probeBytes,
    );
    if (!gate.ok) throw new Error(gate.reason);
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

export function downloadBlobFile(blob: Blob, filename: string, opts?: DownloadTextOptions): void {
  const ctx = mergePolicy(opts);
  let finalFilename = filename;
  if (ctx.policy.redacted) {
    const fmt = inferExportFormat(filename, opts?.format);
    const gate = prepareBinaryExport(
      {
        format: fmt,
        label: filename.replace(/\.[^.]+$/, ''),
        policy: ctx.policy,
        boardIdentity: ctx.boardIdentity,
      },
      opts?.rawBytes ?? new Uint8Array(0),
    );
    if (!gate.ok) throw new Error(gate.reason);
    finalFilename = gate.fileName;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalFilename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadTextFile(
  content: string,
  filename: string,
  mime = 'text/plain;charset=utf-8',
  opts?: DownloadTextOptions,
): void {
  const ctx = mergePolicy(opts);
  const format = inferExportFormat(filename, opts?.format);
  const prepared = prepareTextExport(
    {
      format,
      label: filename.replace(/\.[^.]+$/, ''),
      policy: ctx.policy,
      boardIdentity: ctx.boardIdentity,
    },
    content,
  );
  if (!prepared.ok) {
    throw new Error(prepared.reason); // reason is token-free; hits stay internal
  }
  const finalContent = prepared.content;
  const finalFilename = ctx.policy.redacted ? prepared.fileName : filename;
  const blob = new Blob([finalContent], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalFilename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface CopyResult {
  ok: boolean;
  reason?: 'policy' | 'clipboard' | 'cross-board';
  message?: string;
}
/** Toast text for a copy attempt: policy blocks surface their reason, never a download fallback hint. */
export function copyResultToast(result: CopyResult, success: string, clipboardFailure = 'Copy failed'): string {
  if (result.ok) return success;
  return result.reason === 'policy' || result.reason === 'cross-board'
    ? (result.message ?? 'Copy blocked by redaction policy.')
    : clipboardFailure;
}
export async function copyToClipboard(text: string, opts?: DownloadTextOptions): Promise<CopyResult> {
  let ctx: ReturnType<typeof mergePolicy>;
  try {
    ctx = mergePolicy(opts);
  } catch (err) {
    if (err instanceof CrossBoardExportError) {
      return { ok: false, reason: 'cross-board', message: err.message };
    }
    throw err;
  }
  let toCopy = text;
  if (ctx.policy.redacted && !opts?.preGated) {
    const prepared = prepareTextExport(
      {
        format: 'txt',
        label: 'clipboard',
        policy: ctx.policy,
        boardIdentity: ctx.boardIdentity,
      },
      text,
    );
    if (!prepared.ok) return { ok: false, reason: 'policy', message: prepared.reason };
    toCopy = prepared.content;
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(toCopy);
      return { ok: true };
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = toCopy;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok ? { ok: true } : { ok: false, reason: 'clipboard', message: 'Clipboard unavailable.' };
  } catch {
    return { ok: false, reason: 'clipboard', message: 'Clipboard unavailable.' };
  }
}
