/**
 * Fail-closed export gateway.
 *
 * Owns export filenames, policy manifests (source SHA, content hash,
 * classification), board-derived forbidden tokens, and post-serialization leak
 * scanning so redacted exports cannot leave the app if any forbidden token or
 * raw SHA leaks through.
 */
import type { Deck } from '../plugins/presentation/types';

export type RedactedDeck = Deck & { readonly __brand: 'RedactedDeck' };

export type ExportFormat = 'json' | 'csv' | 'md' | 'html' | 'pptx' | 'pdf' | 'svg' | 'png' | 'glb' | 'xml' | 'txt';

export interface ExportPolicy {
  redacted: boolean;
  classification: string;
  forbiddenTokens?: readonly string[];
}

export interface ExportBoardIdentity {
  boardName: string;
  sourceSha256: string | null;
  rawXmlName?: string | null;
  author?: string | null;
  revision?: string | null;
}

export interface ExportRequest {
  format: ExportFormat;
  label: string;
  policy: ExportPolicy;
  boardIdentity: ExportBoardIdentity;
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
  boardIdentity: ExportBoardIdentity;
}

let activeContextProvider: (() => ActiveExportContext) | null = null;

/** Register the live store provider so download helpers always pull board identity and redaction state. */
export function registerActiveExportContextProvider(provider: (() => ActiveExportContext) | null): void {
  activeContextProvider = provider;
}

export function getActiveExportContext(): ActiveExportContext {
  if (activeContextProvider) return activeContextProvider();
  return {
    policy: { redacted: false, classification: 'Internal', forbiddenTokens: [] },
    boardIdentity: { boardName: '', sourceSha256: null },
  };
}

export function deriveBoardForbiddenTokens(input: {
  boardName?: string | null;
  rawXmlName?: string | null;
  sourceSha256?: string | null;
  author?: string | null;
  revision?: string | null;
  nets?: ReadonlyArray<{ name?: string | null }>;
  bomRows?: ReadonlyArray<{ refDes?: string | null; partNumber?: string | null; packageName?: string | null }>;
  layers?: ReadonlyArray<{ name?: string | null }>;
}): string[] {
  const out = new Set<string>();
  const add = (raw?: string | null) => {
    const t = (raw ?? '').trim();
    if (t) out.add(t);
  };
  add(input.boardName);
  if (input.rawXmlName) {
    add(input.rawXmlName);
    add(input.rawXmlName.replace(/\.[^.]+$/, ''));
  }
  add(input.sourceSha256);
  if (input.sourceSha256 && input.sourceSha256.length >= 16) {
    add(input.sourceSha256.slice(0, 16));
  }
  add(input.author);
  add(input.revision);
  for (const n of input.nets ?? []) add(n.name);
  for (const l of input.layers ?? []) add(l.name);
  for (const r of input.bomRows ?? []) {
    add(r.refDes);
    add(r.partNumber);
    add(r.packageName);
  }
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

export function scanExportForLeaks(
  payload: string,
  policy: ExportPolicy,
): LeakScanResult {
  if (!policy.redacted) return { clean: true, hits: [] };
  const hits: string[] = [];
  const lower = payload.toLowerCase();
  for (const tok of policy.forbiddenTokens ?? []) {
    const t = tok.trim();
    if (!t) continue;
    if (t.length < 3) {
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^a-z0-9_])${escaped}(?:$|[^a-z0-9_])`, 'i');
      if (re.test(payload)) hits.push(t);
    } else if (lower.includes(t.toLowerCase())) {
      hits.push(t);
    }
  }
  const rawSha = /\b[0-9a-f]{40,64}\b/i.exec(payload);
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

function embedManifest(format: ExportFormat, content: string, manifest: ExportManifest): string {
  const summary = {
    classification: manifest.classification,
    redacted: manifest.redacted,
    hash: manifest.contentHashFnv1a,
    sourceSha256: manifest.sourceSha256,
    exportedAt: manifest.exportedAtIso,
  };
  const tag = `export-manifest:${JSON.stringify(summary)}`;
  if (format === 'html' || format === 'xml' || format === 'svg') {
    return `${content}\n<!-- ${tag} -->\n`;
  }
  if (format === 'md' || format === 'txt') {
    return `${content}\n\n<!-- ${tag} -->\n`;
  }
  if (format === 'csv') {
    return `# ${tag}\n${content}`;
  }
  if (format === 'json') {
    try {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        return JSON.stringify({ _exportManifest: manifest, data: parsed }, null, 2);
      }
      if (parsed && typeof parsed === 'object') {
        return JSON.stringify({ ...parsed, _exportManifest: manifest }, null, 2);
      }
    } catch {
      /* leave invalid JSON untouched */
    }
  }
  return content;
}

export function prepareTextExport(
  req: ExportRequest,
  content: string,
): { ok: true; fileName: string; content: string; manifest: ExportManifest } | { ok: false; reason: string; hits: string[] } {
  const scan = scanExportForLeaks(content, req.policy);
  if (!scan.clean) {
    return {
      ok: false,
      reason: `Export blocked by fail-closed leak scanner (${scan.hits.length} forbidden token(s) detected: ${scan.hits.slice(0, 4).join(', ')}).`,
      hits: scan.hits,
    };
  }
  const contentHash = fnv1a32Hex(content);
  const fileName = req.policy.redacted
    ? buildRedactedFileName(req.format, contentHash)
    : `${sanitizeExportStem(`${req.boardIdentity.boardName || 'board'}-${req.label}`)}.${req.format}`;
  const manifest: ExportManifest = {
    format: req.format,
    fileName,
    classification: req.policy.classification,
    redacted: req.policy.redacted,
    sourceSha256: req.policy.redacted ? null : req.boardIdentity.sourceSha256,
    contentHashFnv1a: contentHash,
    exportedAtIso: new Date().toISOString(),
  };
  return {
    ok: true,
    fileName,
    content: embedManifest(req.format, content, manifest),
    manifest,
  };
}

/**
 * Fail-closed gate for binary exports (PPTX, PDF, PNG, GLB).
 * Scans raw bytes for embedded forbidden tokens and blocks redacted binary
 * exports because compressed/raster pixels cannot be proven free of markings.
 */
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
        reason: `Redacted binary export (${req.format.toUpperCase()}) blocked: embedded forbidden token(s) detected (${scan.hits.slice(0, 4).join(', ')}).`,
        hits: scan.hits,
      };
    }
    return {
      ok: false,
      reason: `Redacted binary export (${req.format.toUpperCase()}) is blocked in fail-closed mode because compressed/raster pixels cannot be proven free of board markings.`,
      hits: [`binary-format:${req.format}`],
    };
  }
  const stem = sanitizeExportStem(`${req.boardIdentity.boardName || 'board'}-${req.label}`);
  const fileName = `${stem}.${req.format}`;
  return {
    ok: true,
    fileName,
    manifest: {
      format: req.format,
      fileName,
      classification: req.policy.classification,
      redacted: false,
      sourceSha256: req.boardIdentity.sourceSha256,
      contentHashFnv1a: hash,
      exportedAtIso: new Date().toISOString(),
    },
  };
}
