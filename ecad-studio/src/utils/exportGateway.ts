/**
 * Fail-closed export gateway for ECAD Cross-Probe Studio.
 *
 * Parity with pcb-3d-studio's ExportGateway: owns export filenames, policy
 * manifests (source identity, FNV-1a content hash, classification), workspace-
 * derived forbidden tokens, deterministic TOK-001 aliasing, bounded-decode
 * leak scanning, monotonic classification merging, and fail-closed binary
 * blocking so redacted exports cannot leave the app if any forbidden token
 * or raw SHA leaks through.
 */
import type { BomDiffResult, BomRow } from '../types/ecad';

export type ExportFormat =
  | 'json'
  | 'csv'
  | 'md'
  | 'html'
  | 'pptx'
  | 'pdf'
  | 'svg'
  | 'png'
  | 'glb'
  | 'xml'
  | 'txt'
  | 'zip';

export interface ExportPolicy {
  redacted: boolean;
  classification: string;
  forbiddenTokens?: readonly string[];
}

export interface ExportProjectIdentity {
  projectName: string;
  /** Optional fingerprint / workspace hash captured before any async step. */
  sourceSha256: string | null;
}

export interface ExportRequest {
  format: ExportFormat;
  label: string;
  policy: ExportPolicy;
  projectIdentity: ExportProjectIdentity;
}

export interface ExportManifest {
  format: ExportFormat;
  fileName: string;
  classification: string;
  redacted: boolean;
  sourceSha256: string | null;
  contentHashFnv1a: string;
  exportedAtIso: string;
}

export interface LeakScanResult {
  clean: boolean;
  hits: string[];
}

export interface ActiveExportContext {
  policy: ExportPolicy;
  projectIdentity: ExportProjectIdentity;
}

export interface DownloadOptions {
  policy?: Partial<ExportPolicy>;
  projectName?: string;
  sourceSha256?: string | null;
  format?: ExportFormat;
  /** Real binary bytes for embedded-text leak scanning and FNV-1a hashing. */
  rawBytes?: Uint8Array;
  /**
   * Mark text payloads that embed opaque/binary data (e.g. workspace JSON
   * containing base64-encoded Schematic/PBA PDFs) so redacted exports fail
   * closed instead of attempting to scrub base64 PDF streams.
   */
  containsEmbeddedBinary?: boolean;
}

export type ExportActionResult =
  | { ok: true; fileName: string; redacted: boolean; scrubbedCount?: number; manifest: ExportManifest }
  | { ok: false; reason: string; kind: 'policy' | 'cross-project' | 'clipboard'; hits?: string[] };

export const CLASSIFICATION_OPTIONS = [
  'PUBLIC',
  'Internal',
  'CONFIDENTIAL',
  'CUI',
  'RESTRICTED',
  'ITAR',
] as const;

let activeContextProvider: (() => ActiveExportContext) | null = null;

/** Register the live store provider so download/copy helpers always read live policy & identity. */
export function registerActiveExportContextProvider(
  provider: (() => ActiveExportContext) | null,
): void {
  activeContextProvider = provider;
}

export function getActiveExportContext(): ActiveExportContext {
  if (activeContextProvider) return activeContextProvider();
  return {
    policy: { redacted: false, classification: 'Internal', forbiddenTokens: [] },
    projectIdentity: { projectName: '', sourceSha256: null },
  };
}

/**
 * Derive forbidden tokens from active ECAD workspace metadata, BOM rows,
 * compare BOM rows, ECO diff items, and drawing filenames.
 */
export function deriveEcadForbiddenTokens(input: {
  activeSessionName?: string | null;
  bomFileName?: string | null;
  schematicFileName?: string | null;
  pbaFileName?: string | null;
  baselineBomFileName?: string | null;
  compareRevisedBomFileName?: string | null;
  compareFileNames?: ReadonlyArray<string | null | undefined>;
  sourceSha256?: string | null;
  bomRows?: ReadonlyArray<Pick<BomRow, 'refDesList' | 'partNumber' | 'manufacturer'>>;
  baselineBomRows?: ReadonlyArray<Pick<BomRow, 'refDesList' | 'partNumber' | 'manufacturer'>>;
  compareRevisedBomRows?: ReadonlyArray<Pick<BomRow, 'refDesList' | 'partNumber' | 'manufacturer'>>;
  ecoDiff?: Pick<BomDiffResult, 'changes'> | null;
  extraTokens?: ReadonlyArray<string | null | undefined>;
}): string[] {
  const out = new Set<string>();
  const add = (raw?: string | null) => {
    const t = (raw ?? '').trim();
    if (t) out.add(t);
  };
  const addFileName = (raw?: string | null) => {
    const t = (raw ?? '').trim();
    if (!t) return;
    out.add(t);
    const stem = t.replace(/\.[^.]+$/, '');
    if (stem) out.add(stem);
  };

  add(input.activeSessionName);
  addFileName(input.bomFileName);
  addFileName(input.schematicFileName);
  addFileName(input.pbaFileName);
  addFileName(input.baselineBomFileName);
  addFileName(input.compareRevisedBomFileName);
  for (const name of input.compareFileNames ?? []) addFileName(name);

  if (input.sourceSha256) {
    add(input.sourceSha256);
    if (input.sourceSha256.length >= 16) add(input.sourceSha256.slice(0, 16));
  }

  for (const rows of [input.bomRows, input.baselineBomRows, input.compareRevisedBomRows]) {
    for (const r of rows ?? []) {
      add(r.partNumber);
      add(r.manufacturer);
      for (const rd of r.refDesList ?? []) add(rd);
    }
  }
  for (const change of input.ecoDiff?.changes ?? []) {
    add(change.refDes);
    add(change.oldPn);
    add(change.newPn);
    add(change.oldMfr);
    add(change.newMfr);
  }
  for (const extra of input.extraTokens ?? []) add(extra);

  return [...out];
}

export function fnv1a32Hex(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function fnv1a32BytesHex(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Bounded separator runs prevent exponential backtracking; double-encoded
// spellings come first to match the bounded 2-pass decoder below.
const SEP_PATTERN = String.raw`(?:[-_\s./\\]|%255f|%252d|%2520|%5f|%2d|%20|&#95;|&#x5f;|&#45;|&#x2d;|&nbsp;)`;
const SEP_RUN = `${SEP_PATTERN}{0,4}`;

function escapeRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tokenVariantPattern(tok: string): string {
  if (/[-_\s./\\]/.test(tok)) {
    const segments = tok.split(/[-_\s./\\]+/).filter((seg) => seg !== '');
    if (segments.length === 0) return escapeRegExpLiteral(tok);
    return segments.map(escapeRegExpLiteral).join(SEP_RUN);
  }
  if (tok.length >= 4) {
    return [...tok].map(escapeRegExpLiteral).join(SEP_RUN);
  }
  return escapeRegExpLiteral(tok);
}

function decodeForLeakScan(payload: string): string {
  let out = payload;
  for (let pass = 0; pass < 2; pass++) {
    const next = out
      .replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
        try {
          return decodeURIComponent(run);
        } catch {
          return run.replace(/%([0-9a-f]{2})/gi, (_m, h: string) =>
            String.fromCharCode(parseInt(h, 16)),
          );
        }
      })
      .replace(/&#x([0-9a-f]+);/gi, (m, h: string) => {
        const cp = parseInt(h, 16);
        return cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      })
      .replace(/&#(\d+);/g, (m, d: string) => {
        const cp = Number(d);
        return Number.isSafeInteger(cp) && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      });
    if (next === out) break;
    out = next;
  }
  return out;
}

function isShortToken(tok: string): boolean {
  return tok.length < 6;
}

function shortTokenRegExp(tok: string, flags: string): RegExp {
  return new RegExp(
    `(?<![A-Za-z0-9_])(?:${tokenVariantPattern(tok)})(?![A-Za-z0-9_])`,
    flags,
  );
}

export function scanExportForLeaks(
  payload: string,
  policy: ExportPolicy,
): LeakScanResult {
  if (!policy.redacted) return { clean: true, hits: [] };
  const hits: string[] = [];
  const decoded = decodeForLeakScan(payload);
  const lower = decoded.toLowerCase();
  const squashed = lower.replace(/[-_\s]+/g, '');
  for (const tok of policy.forbiddenTokens ?? []) {
    const t = tok.trim();
    if (!t) continue;
    if (isShortToken(t)) {
      if (shortTokenRegExp(t, 'i').test(decoded)) hits.push(t);
    } else if (
      lower.includes(t.toLowerCase()) ||
      squashed.includes(t.toLowerCase().replace(/[-_\s]+/g, '')) ||
      new RegExp(tokenVariantPattern(t), 'i').test(decoded)
    ) {
      hits.push(t);
    }
  }
  const rawSha = /\b[0-9a-f]{40,64}\b/i.exec(payload) ?? /\b[0-9a-f]{40,64}\b/i.exec(decoded);
  if (rawSha) hits.push(`raw-sha:${rawSha[0].slice(0, 8)}…`);
  return { clean: hits.length === 0, hits };
}

export function sanitizeExportStem(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'export';
}

function buildRedactedFileName(format: ExportFormat, contentHash: string): string {
  return `redacted-${format}-${contentHash}.${format}`;
}

export function scrubExportTokens(
  payload: string,
  policy: ExportPolicy,
): { text: string; replacements: number } {
  if (!policy.redacted) return { text: payload, replacements: 0 };
  const unique = [...new Set((policy.forbiddenTokens ?? []).map((t) => t.trim()).filter(Boolean))];
  unique.sort((a, b) => b.length - a.length);
  let out = payload;
  let replacements = 0;
  let aliasIdx = 1;
  for (const tok of unique) {
    const re = isShortToken(tok)
      ? shortTokenRegExp(tok, 'gi')
      : new RegExp(tokenVariantPattern(tok), 'gi');
    const alias = `TOK-${String(aliasIdx).padStart(3, '0')}`;
    let matched = false;
    out = out.replace(re, () => {
      matched = true;
      replacements += 1;
      return alias;
    });
    if (matched) aliasIdx += 1;
  }
  out = out.replace(/\b[0-9a-f]{40,64}\b/gi, () => {
    replacements += 1;
    return '[REDACTED-SHA]';
  });
  return { text: out, replacements };
}

function embedManifest(
  format: ExportFormat,
  content: string,
  manifest: ExportManifest,
): { content: string; manifestValues: string[] } {
  const summary = {
    classification: manifest.classification,
    redacted: manifest.redacted,
    hash: manifest.contentHashFnv1a,
    sourceSha256: manifest.sourceSha256,
    exportedAt: manifest.exportedAtIso,
  };
  const summaryValues = [
    summary.classification,
    summary.hash,
    summary.sourceSha256 ?? '',
    summary.exportedAt,
  ];
  const tag = `export-manifest:${JSON.stringify(summary)}`;
  if (format === 'html' || format === 'xml' || format === 'svg') {
    return { content: `${content}\n<!-- ${tag} -->\n`, manifestValues: summaryValues };
  }
  if (format === 'md' || format === 'txt') {
    return { content: `${content}\n\n<!-- ${tag} -->\n`, manifestValues: summaryValues };
  }
  if (format === 'csv') {
    return { content: `# ${tag}\n${content}`, manifestValues: summaryValues };
  }
  if (format === 'json') {
    try {
      const parsed = JSON.parse(content);
      const manifestValues = [
        manifest.format,
        manifest.fileName,
        manifest.classification,
        manifest.sourceSha256 ?? '',
        manifest.contentHashFnv1a,
        manifest.exportedAtIso,
      ];
      if (Array.isArray(parsed)) {
        return {
          content: JSON.stringify({ _exportManifest: manifest, data: parsed }, null, 2),
          manifestValues,
        };
      }
      if (parsed && typeof parsed === 'object') {
        return {
          content: JSON.stringify({ ...parsed, _exportManifest: manifest }, null, 2),
          manifestValues,
        };
      }
    } catch {
      /* leave invalid JSON untouched */
    }
  }
  return { content, manifestValues: [] };
}

export function prepareTextExport(
  req: ExportRequest,
  content: string,
):
  | { ok: true; fileName: string; content: string; manifest: ExportManifest; scrubbedCount?: number }
  | { ok: false; reason: string; hits: string[] } {
  const contentHash = fnv1a32Hex(content);
  if (!req.policy.redacted) {
    const fileName = `${sanitizeExportStem(`${req.projectIdentity.projectName || 'ecad'}-${req.label}`)}.${req.format}`;
    return {
      ok: true,
      fileName,
      content,
      manifest: {
        format: req.format,
        fileName,
        classification: req.policy.classification,
        redacted: false,
        sourceSha256: req.projectIdentity.sourceSha256,
        contentHashFnv1a: contentHash,
        exportedAtIso: new Date().toISOString(),
      },
    };
  }
  const scrubbed = scrubExportTokens(content, req.policy);
  const scan = scanExportForLeaks(scrubbed.text, req.policy);
  if (!scan.clean) {
    return {
      ok: false,
      reason: `Export blocked by fail-closed leak scanner (${scan.hits.length} forbidden token(s) remained after scrub).`,
      hits: scan.hits,
    };
  }
  const scrubbedHash = fnv1a32Hex(scrubbed.text);
  const fileName = buildRedactedFileName(req.format, scrubbedHash);
  const manifest: ExportManifest = {
    format: req.format,
    fileName,
    classification: scrubExportTokens(req.policy.classification, req.policy).text,
    redacted: true,
    sourceSha256: null,
    contentHashFnv1a: scrubbedHash,
    exportedAtIso: new Date().toISOString(),
  };
  const embedded = embedManifest(req.format, scrubbed.text, manifest);
  const finalScan = scanExportForLeaks(embedded.manifestValues.join('\n'), req.policy);
  if (!finalScan.clean) {
    return {
      ok: false,
      reason: `Export blocked by fail-closed leak scanner (${finalScan.hits.length} forbidden token(s) remained after scrub).`,
      hits: finalScan.hits,
    };
  }
  return {
    ok: true,
    fileName,
    content: embedded.content,
    manifest,
    scrubbedCount: scrubbed.replacements,
  };
}

export function prepareBinaryExport(
  req: ExportRequest,
  bytes: Uint8Array,
): { ok: true; fileName: string; manifest: ExportManifest } | { ok: false; reason: string; hits: string[] } {
  const hash = fnv1a32BytesHex(bytes);
  if (req.policy.redacted) {
    const probe = new TextDecoder('latin1').decode(bytes);
    const scan = scanExportForLeaks(probe, req.policy);
    if (!scan.clean) {
      return {
        ok: false,
        reason: `Redacted binary export (${req.format.toUpperCase()}) blocked: embedded forbidden token(s) detected (${scan.hits.length}).`,
        hits: scan.hits,
      };
    }
    return {
      ok: false,
      reason: `Redacted binary export (${req.format.toUpperCase()}) is blocked in fail-closed mode because compressed/embedded binary streams cannot be proven free of drawing markings.`,
      hits: [`binary-format:${req.format}`],
    };
  }
  const fileName = `${sanitizeExportStem(`${req.projectIdentity.projectName || 'ecad'}-${req.label}`)}.${req.format}`;
  return {
    ok: true,
    fileName,
    manifest: {
      format: req.format,
      fileName,
      classification: req.policy.classification,
      redacted: false,
      sourceSha256: req.projectIdentity.sourceSha256,
      contentHashFnv1a: hash,
      exportedAtIso: new Date().toISOString(),
    },
  };
}

const CLASSIFICATION_RANK: Record<string, number> = {
  PUBLIC: 0,
  INTERNAL: 1,
  'INTERNAL USE': 1,
  CONFIDENTIAL: 2,
  CUI: 3,
  RESTRICTED: 4,
  ITAR: 5,
};
const UNKNOWN_CLASSIFICATION_RANK = 100;

function classificationRank(label: string): number {
  return CLASSIFICATION_RANK[label.trim().toUpperCase()] ?? UNKNOWN_CLASSIFICATION_RANK;
}

export function stricterClassification(global: string, local?: string): string {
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
  if (gRank === UNKNOWN_CLASSIFICATION_RANK && g.toUpperCase() !== l.toUpperCase()) {
    return `${g} / ${l}`;
  }
  return g;
}

export class CrossProjectExportError extends Error {
  constructor(message = 'Export aborted: active ECAD workspace changed while export was in progress.') {
    super(message);
    this.name = 'CrossProjectExportError';
  }
}

export function inferExportFormat(filename: string, explicit?: ExportFormat): ExportFormat {
  if (explicit) return explicit;
  const ext = filename.split('.').pop()?.toLowerCase() ?? 'txt';
  if (
    ext === 'json' || ext === 'csv' || ext === 'md' || ext === 'html' ||
    ext === 'pptx' || ext === 'pdf' || ext === 'svg' || ext === 'png' ||
    ext === 'glb' || ext === 'xml' || ext === 'txt' || ext === 'zip'
  ) {
    return ext;
  }
  return 'txt';
}

export function mergePolicy(opts?: DownloadOptions): {
  policy: ExportPolicy;
  projectIdentity: ExportProjectIdentity;
} {
  const active = getActiveExportContext();
  if (opts && 'sourceSha256' in opts) {
    const captured = opts.sourceSha256 || null;
    const current = active.projectIdentity.sourceSha256 || null;
    if (captured !== current) {
      throw new CrossProjectExportError();
    }
  }
  const mergedTokens = [
    ...(active.policy.forbiddenTokens ?? []),
    ...(opts?.policy?.forbiddenTokens ?? []),
  ];
  return {
    policy: {
      redacted: active.policy.redacted || (opts?.policy?.redacted ?? false),
      classification: stricterClassification(
        active.policy.classification,
        opts?.policy?.classification,
      ),
      forbiddenTokens: mergedTokens,
    },
    projectIdentity: {
      projectName: opts?.projectName ?? active.projectIdentity.projectName,
      sourceSha256: opts?.sourceSha256 ?? active.projectIdentity.sourceSha256,
    },
  };
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadTextFile(
  content: string,
  filename: string,
  mime = 'text/plain;charset=utf-8',
  opts?: DownloadOptions,
): ExportActionResult {
  let ctx: ReturnType<typeof mergePolicy>;
  try {
    ctx = mergePolicy(opts);
  } catch (err) {
    if (err instanceof CrossProjectExportError) {
      return { ok: false, kind: 'cross-project', reason: err.message };
    }
    throw err;
  }
  const format = inferExportFormat(filename, opts?.format);
  if (ctx.policy.redacted && opts?.containsEmbeddedBinary) {
    return {
      ok: false,
      kind: 'policy',
      reason: `Redacted ${format.toUpperCase()} workspace export is blocked in fail-closed mode because embedded PDF binaries cannot be proven free of drawing markings.`,
      hits: [`embedded-binary:${format}`],
    };
  }
  const prepared = prepareTextExport(
    {
      format,
      label: filename.replace(/\.[^.]+$/, ''),
      policy: ctx.policy,
      projectIdentity: ctx.projectIdentity,
    },
    content,
  );
  if (!prepared.ok) {
    return { ok: false, kind: 'policy', reason: prepared.reason, hits: prepared.hits };
  }
  const finalFilename = ctx.policy.redacted ? prepared.fileName : filename;
  triggerBrowserDownload(new Blob([prepared.content], { type: mime }), finalFilename);
  return {
    ok: true,
    fileName: finalFilename,
    redacted: ctx.policy.redacted,
    scrubbedCount: prepared.scrubbedCount,
    manifest: prepared.manifest,
  };
}

export function downloadBlobFile(
  blob: Blob,
  filename: string,
  opts?: DownloadOptions,
): ExportActionResult {
  let ctx: ReturnType<typeof mergePolicy>;
  try {
    ctx = mergePolicy(opts);
  } catch (err) {
    if (err instanceof CrossProjectExportError) {
      return { ok: false, kind: 'cross-project', reason: err.message };
    }
    throw err;
  }
  const format = inferExportFormat(filename, opts?.format);
  const bytes = opts?.rawBytes ?? new Uint8Array(0);
  const gate = prepareBinaryExport(
    {
      format,
      label: filename.replace(/\.[^.]+$/, ''),
      policy: ctx.policy,
      projectIdentity: ctx.projectIdentity,
    },
    bytes,
  );
  if (!gate.ok) {
    return { ok: false, kind: 'policy', reason: gate.reason, hits: gate.hits };
  }
  const finalFilename = ctx.policy.redacted ? gate.fileName : filename;
  triggerBrowserDownload(blob, finalFilename);
  return {
    ok: true,
    fileName: finalFilename,
    redacted: ctx.policy.redacted,
    manifest: gate.manifest,
  };
}

export async function copyToClipboard(
  text: string,
  opts?: DownloadOptions,
): Promise<ExportActionResult> {
  let ctx: ReturnType<typeof mergePolicy>;
  try {
    ctx = mergePolicy(opts);
  } catch (err) {
    if (err instanceof CrossProjectExportError) {
      return { ok: false, kind: 'cross-project', reason: err.message };
    }
    throw err;
  }
  const prepared = prepareTextExport(
    {
      format: opts?.format ?? 'txt',
      label: 'clipboard',
      policy: ctx.policy,
      projectIdentity: ctx.projectIdentity,
    },
    text,
  );
  if (!prepared.ok) {
    return { ok: false, kind: 'policy', reason: prepared.reason, hits: prepared.hits };
  }
  const toCopy = ctx.policy.redacted ? prepared.content : text;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(toCopy);
      return {
        ok: true,
        fileName: prepared.fileName,
        redacted: ctx.policy.redacted,
        scrubbedCount: prepared.scrubbedCount,
        manifest: prepared.manifest,
      };
    }
  } catch {
    // Fall through to textarea copy fallback.
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = toCopy;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) {
      return {
        ok: true,
        fileName: prepared.fileName,
        redacted: ctx.policy.redacted,
        scrubbedCount: prepared.scrubbedCount,
        manifest: prepared.manifest,
      };
    }
  } catch {
    // Fall through to failure return.
  }
  return { ok: false, kind: 'clipboard', reason: 'Clipboard copy failed.' };
}

export function exportResultMessage(
  result: ExportActionResult,
  successMessage: string,
): string {
  if (result.ok) {
    if (result.redacted) {
      const count = result.scrubbedCount ?? 0;
      return `${successMessage} (redacted · ${count} token${count === 1 ? '' : 's'} scrubbed · ${result.manifest.classification})`;
    }
    return successMessage;
  }
  return result.reason;
}
