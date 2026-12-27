/**
 * Fail-closed export gateway.
 *
 * Owns export filenames, policy manifests (source SHA, content hash,
 * classification), and post-serialization leak scanning so redacted exports
 * cannot leave the app if any forbidden token or raw SHA leaks through.
 */
import type { Deck } from '../plugins/presentation/types';

export type RedactedDeck = Deck & { readonly __brand: 'RedactedDeck' };

export type ExportFormat = 'json' | 'csv' | 'md' | 'html' | 'pptx' | 'pdf' | 'svg';

export interface ExportPolicy {
  redacted: boolean;
  classification: string;
  forbiddenTokens?: readonly string[];
}

export interface ExportBoardIdentity {
  boardName: string;
  sourceSha256: string | null;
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

export function fnv1a32Hex(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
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

export function prepareTextExport(
  req: ExportRequest,
  content: string,
): { ok: true; fileName: string; content: string; manifest: ExportManifest } | { ok: false; reason: string; hits: string[] } {
  const scan = scanExportForLeaks(content, req.policy);
  if (!scan.clean) {
    return {
      ok: false,
      reason: `Export blocked by fail-closed leak scanner (${scan.hits.length} forbidden token(s) detected).`,
      hits: scan.hits,
    };
  }
  const stem = req.policy.redacted
    ? sanitizeExportStem(`redacted-${req.label}`)
    : sanitizeExportStem(`${req.boardIdentity.boardName || 'board'}-${req.label}`);
  const fileName = `${stem}.${req.format}`;
  return {
    ok: true,
    fileName,
    content,
    manifest: {
      format: req.format,
      fileName,
      classification: req.policy.classification,
      redacted: req.policy.redacted,
      sourceSha256: req.policy.redacted ? null : req.boardIdentity.sourceSha256,
      contentHashFnv1a: fnv1a32Hex(content),
      exportedAtIso: new Date().toISOString(),
    },
  };
}
