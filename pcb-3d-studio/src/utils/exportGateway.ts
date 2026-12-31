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

export type ExportFormat = 'json' | 'csv' | 'md' | 'html' | 'pptx' | 'pdf' | 'svg' | 'png' | 'glb' | 'xml' | 'txt' | 'zip' | 'step' | 'py';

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

/**
 * Separator spellings a forbidden token may hide behind: literal
 * `- _ space . / \`, percent-encoded (`%5F`/`%2D`/`%20`, either case via
 * the `i` flag on every pattern built from this), and HTML entities.
 * Runs are bounded to {0,4} separators — never `*` — so a long run of
 * separator characters cannot drive exponential backtracking; a token
 * separated by more than four separators is still caught fail-closed by
 * the leak scanner's squashed comparison for long tokens.
 */
// Double-encoded spellings (%255f = %5f) come first so the scrubber
// removes them too, matching the scanner's bounded second decode pass.
const SEP_PATTERN = String.raw`(?:[-_\s./\\]|%255f|%252d|%2520|%5f|%2d|%20|&#95;|&#x5f;|&#45;|&#x2d;|&nbsp;)`;
const SEP_RUN = `${SEP_PATTERN}{0,4}`;

function escapeRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Regex source matching a forbidden token across separator variants:
 * SECRET_BOARD / SECRET-BOARD / SECRET BOARD / SECRET.BOARD /
 * SECRET%5FBOARD, repeated separators (up to four) included. A
 * separator-free token of 4+ chars also matches separated spellings
 * (SECRETBOARD vs SECRET_BOARD).
 */
function tokenVariantPattern(tok: string): string {
  if (/[-_\s./\\]/.test(tok)) {
    // Split on separator runs BEFORE escaping: escaping first would let
    // the separator replacement match inside escape sequences (the `.`
    // in `+3\.3V`, the `[` in `DATA\[0\]-N`) and corrupt the pattern
    // into one that throws or matches the wrong text. Empty segments
    // from leading/trailing separators are dropped (the edge separator
    // is ignored) rather than joined to an optional SEP_RUN, which
    // would eat surrounding separator characters from the payload. A
    // token made only of separators has no literal segment: match it
    // literally, never as an empty-string pattern.
    const segments = tok.split(/[-_\s./\\]+/).filter((seg) => seg !== '');
    if (segments.length === 0) return escapeRegExpLiteral(tok);
    return segments.map(escapeRegExpLiteral).join(SEP_RUN);
  }
  if (tok.length >= 4) {
    // Per-character escaping: regex metachars in separator-free tokens
    // (e.g. `CLK(100M)`) stay literal between the optional separators.
    return [...tok].map(escapeRegExpLiteral).join(SEP_RUN);
  }
  return escapeRegExpLiteral(tok);
}

/**
 * Decodes a payload for leak scanning: percent-escapes and numeric HTML
 * entities, in at most two passes (so double-encoded `%255F` and
 * entity-encoded percents `&#37;5F` are caught, but decoding always
 * terminates; triple-encoded separators are still caught by the
 * variant pattern's `%255f` spelling). Percent decoding is per escape
 * run, never whole-payload: a literal `%` (e.g. `100% pass`) cannot
 * abort decoding of an encoded token elsewhere in the payload. Runs
 * decode as UTF-8 when valid (`%C3%A9` -> é); invalid UTF-8 runs fall
 * back to per-byte Latin-1 so no byte is dropped. Entity code points
 * outside U+0000..U+10FFFF are left as literal text, never thrown on.
 */
function decodeForLeakScan(payload: string): string {
  let out = payload;
  for (let pass = 0; pass < 2; pass++) {
    const next = out
      .replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
        try {
          return decodeURIComponent(run);
        } catch {
          return run.replace(/%([0-9a-f]{2})/gi, (_m, h: string) =>
            String.fromCharCode(parseInt(h, 16)));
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

/**
 * Short tokens (< 6 chars: refDes, layer/net names like U99/GND/TOP,
 * generic words like "hash") only count as whole words — not preceded
 * or followed by a word character — so they neither scrub nor block
 * inside JSON keys ("hashValue"), identifiers ("U100" for "U1"), or
 * base64 substrings. An exact word still scrubs and still scans as a
 * leak. Scrubber and scanner share this definition exactly.
 */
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
      // Same word-boundary variant the scrubber uses, tested against the
      // decoded payload so percent/entity spellings cannot slip past.
      if (shortTokenRegExp(t, 'i').test(decoded)) hits.push(t);
    } else if (
      lower.includes(t.toLowerCase()) ||
      squashed.includes(t.toLowerCase().replace(/[-_\s]+/g, '')) ||
      // Same separator-variant pattern the scrubber uses, so spellings
      // the squashed comparison misses (SECRET.BOARD, DATA[0]/N) and
      // metachar net names still scan as leaks.
      new RegExp(tokenVariantPattern(t), 'i').test(decoded)
    ) {
      hits.push(t);
    }
  }
  // Raw SHAs count in decoded form too: percent/entity encoding a hex
  // digit must not smuggle a SHA past the scanner.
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

/**
 * Embeds the manifest and returns the manifest *values* actually
 * embedded alongside it. The final leak scan runs over those values —
 * never over the serialized manifest text — so boilerplate keys
 * ("classification", "hash", "sourceSha256", ...) cannot false-positive
 * when a board token happens to equal a key name. The classification
 * value itself is scrubbed before embedding (see prepareTextExport).
 */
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
  if (format === 'csv' || format === 'py') {
    return { content: `# ${tag}\n${content}`, manifestValues: summaryValues };
  }
  if (format === 'step') {
    // Part 21 comment after END-ISO-10303-21 would be trailing garbage;
    // embed before the final ENDSEC instead.
    const marker = 'ENDSEC;\nEND-ISO-10303-21;';
    const embedded = content.includes(marker)
      ? content.replace(marker, `/* ${tag} */\n${marker}`)
      : `${content}\n/* ${tag} */\n`;
    return { content: embedded, manifestValues: summaryValues };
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

/**
 * Deterministically replaces forbidden tokens with stable per-export aliases
 * (`TOK-001`, `TOK-002`, ...) and raw 40-64 char hex SHAs with `[REDACTED-SHA]`.
 * Longest tokens are replaced first so shorter tokens cannot corrupt longer ones.
 * The alias map is local to this call and never exported.
 */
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
    // Short tokens scrub only as whole words (see isShortToken); longer
    // tokens scrub as substrings across separator variants. The `i`
    // flag makes the percent/entity separator spellings in SEP_PATTERN
    // case-insensitive (%5F, %5f, %2D, %2d, &#x5F;, ...).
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

const BINARY_EXPORT_FORMATS = new Set<ExportFormat>(['pptx', 'pdf', 'png', 'glb', 'zip']);
// Allow MIME parameters (data:text/plain;charset=utf-8;base64,...).
const EMBEDDED_BASE64_DATA_URL_RE = /data:[^,\s]{0,128};base64\s*,/i;
// Candidate opaque runs: one long token, or wrapped base64 lines
// (whitespace / literal \n separators between >=32-char segments).
const OPAQUE_CANDIDATE_RE = /[A-Za-z0-9+/=_-]{32,}(?:(?:\s|\\[nrt])+[A-Za-z0-9+/=_-]{32,})*/g;

function hasOpaqueBase64Blob(content: string): boolean {
  for (const match of content.matchAll(OPAQUE_CANDIDATE_RE)) {
    const segments = match[0].split(/(?:\s|\\[nrt])+/).filter(Boolean);
    const joined = segments.join('');
    if (joined.length < 512) continue;
    // Hash lists: every segment is a <=64-char hex digest.
    if (segments.every((s) => s.length <= 64 && /^[0-9a-f]+$/i.test(s))) continue;
    // Lowercase hyphen/underscore slugs (long URLs/identifiers).
    if (segments.length === 1 && /^[a-z0-9]+(?:[-_][a-z0-9]+)+$/.test(joined)) continue;
    return true;
  }
  return false;
}

/**
 * Returns a blocking reason when a redacted text export actually carries a
 * binary format, NUL bytes, an embedded base64 data URL, a large opaque
 * base64 blob, or unparseable JSON that cannot be audited/manifested.
 */
export function detectOpaqueOrBinaryPayload(format: ExportFormat, content: string): string | null {
  if (BINARY_EXPORT_FORMATS.has(format)) {
    return `opaque-binary-format:${format}`;
  }
  if (content.includes('\0')) {
    return 'opaque-nul-bytes';
  }
  if (EMBEDDED_BASE64_DATA_URL_RE.test(content)) {
    return 'opaque-data-url-base64';
  }
  if (hasOpaqueBase64Blob(content)) {
    return 'opaque-base64-blob';
  }
  if (format === 'json') {
    try {
      JSON.parse(content);
    } catch {
      return 'opaque-invalid-json';
    }
  }
  return null;
}

export function prepareTextExport(
  req: ExportRequest,
  content: string,
): { ok: true; fileName: string; content: string; manifest: ExportManifest; scrubbedCount?: number } | { ok: false; reason: string; hits: string[] } {
  const contentHash = fnv1a32Hex(content);
  if (!req.policy.redacted) {
    const fileName = `${sanitizeExportStem(`${req.boardIdentity.boardName || 'board'}-${req.label}`)}.${req.format}`;
    return {
      ok: true,
      fileName,
      content,
      manifest: {
        format: req.format,
        fileName,
        classification: req.policy.classification,
        redacted: false,
        sourceSha256: req.boardIdentity.sourceSha256,
        contentHashFnv1a: contentHash,
        exportedAtIso: new Date().toISOString(),
      },
    };
  }
  const opaqueReason = detectOpaqueOrBinaryPayload(req.format, content);
  if (opaqueReason) {
    return {
      ok: false,
      reason: `Export blocked by fail-closed opaque/binary payload guard (${opaqueReason}).`,
      hits: [opaqueReason],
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
  // The manifest is embedded AFTER the content scan, so its fields must
  // be scrubbed too: a classification that is itself (or contains) a
  // forbidden token must not leak through the manifest.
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
  const finalContent = embedded.content;
  // Final scan covers what embedding added: the manifest values (the
  // scrubbed content was already scanned above). Scanning the whole
  // final text would false-positive on boilerplate manifest keys when
  // a forbidden token equals e.g. "classification" or "hash". Values
  // are joined with newlines so each is scanned as its own word.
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
    content: finalContent,
    manifest,
    scrubbedCount: scrubbed.replacements,
  };
}

/**
 * Fail-closed gate for binary exports (PPTX, PDF, PNG, GLB, ZIP).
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
        reason: `Redacted binary export (${req.format.toUpperCase()}) blocked: embedded forbidden token(s) detected (${scan.hits.length}).`,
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
