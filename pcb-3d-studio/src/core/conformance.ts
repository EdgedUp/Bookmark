import { createLineIndex, extractXmlSnippet } from './conversionDiagnostics';
import { isRecognizedIpcUnit, parseIpcUnit, unitFactorMm } from './ipcUnits';
import { normalizeIpc2581Compatibility } from './ipc2581Compatibility';
import {
  sanitizeIpc2581Stackup,
  summarizeStackupSanitization,
  type StackupSanitizationSummary,
} from './ipcStackupSanitizer';
import {
  computeIgnoredRanges,
  createXmlTokenStream,
  decodeXmlEntities as decode,
  findFirstTag,
  forEachXmlTag,
  forEachXmlToken,
  isOffsetIgnored,
  isXmlTokenStream,
  parseXmlAttrs,
  parseXmlAttrsMap as attrs,
  type XmlTokenStream,
} from './ipcXmlScanner';
import {
  REPAIR_TRANSFORMS,
  hashConformanceText,
  type ConformanceCategory,
  type ConformanceFilter,
  type ConformanceFinding,
  type ConformanceReport,
  type ConformanceSeverity,
  type RepairConflict,
  type RepairDiff,
  type RepairIdempotence,
  type RepairPlan,
  type RepairPreset,
  type RepairPreview,
  type RepairSafety,
  type RepairTransformId,
  type RepairTransformInfo,
  type VendorId,
  type VendorProfile,
  type XmlLineStats,
} from './conformanceTypes';
import {
  applyConformanceRepairsWithAnalyzer,
  conformanceExportFileNames,
  filterConformanceFindings,
  planRepairTransforms,
  presetFindingSelection,
  presetRepairSelection,
  serializeConformanceAudit,
} from './conformanceRepair';

export {
  REPAIR_TRANSFORMS,
  hashConformanceText,
  conformanceExportFileNames,
  filterConformanceFindings,
  planRepairTransforms,
  presetFindingSelection,
  presetRepairSelection,
  serializeConformanceAudit,
};
export type {
  ConformanceCategory,
  ConformanceFilter,
  ConformanceFinding,
  ConformanceReport,
  ConformanceSeverity,
  RepairConflict,
  RepairDiff,
  RepairIdempotence,
  RepairPlan,
  RepairPreset,
  RepairPreview,
  RepairSafety,
  RepairTransformId,
  RepairTransformInfo,
  VendorId,
  VendorProfile,
  XmlLineStats,
};

// Re-export unused-safe references for downstream diagnostics
void (computeIgnoredRanges as unknown);
void (isOffsetIgnored as unknown);
void (0 as unknown as StackupSanitizationSummary);

const TAG_RE = /<\/?([A-Za-z_][\w:.-]*)\b([^>]*)>/g;
const ATTR_RE = /([A-Za-z_:][\w:.-]*)\s*=\s*(["'])(.*?)\2/g;
/** Attributes that must hold a finite, non-negative dimension. */
const DIMENSION_ATTRS = new Set([
  'thickness', 'overallthickness', 'height', 'width', 'diameter', 'radius',
  'linewidth', 'tolplus', 'tolminus', 'pitch', 'depth', 'length',
]);

function examples(values: Iterable<string>, max = 3): string {
  const list = [...values].slice(0, max);
  return list.length ? ` Examples: ${list.join(', ')}` : '';
}

const VENDOR_PATTERNS: Array<{ vendor: VendorId; label: string; pattern: RegExp }> = [
  { vendor: 'kicad', label: 'KiCad', pattern: /kicad/i },
  { vendor: 'altium', label: 'Altium Designer', pattern: /altium/i },
  { vendor: 'cadence', label: 'Cadence (Allegro/OrCAD)', pattern: /cadence|allegro|orcad/i },
  { vendor: 'mentor', label: 'Mentor / Siemens EDA (Xpedition/PADS)', pattern: /mentor|xpedition|\bpads\b|siemens\s*eda/i },
];

const VENDOR_GUIDANCE: Record<VendorId, string[]> = {
  kicad: [
    'KiCad exports are usually ASSEMBLY mode: stackup/dielectric data and package heights may be thin — verify overall thickness against Board Setup > Physical Stackup.',
    'Package names are footprint names; unresolved packageRef usually means the footprint was renamed after placement — re-export after updating footprints from the library.',
    'If PinRef casing or ordinal-pin findings appear, the file was likely post-processed; a fresh KiCad IPC-2581 export should not need them.',
  ],
  altium: [
    'Altium FULL-mode exports carry internal part numbers as BomItem packageRef; those intentionally differ from Package names and are not flagged here.',
    'Check Layer Stack Manager for dielectric entries: Altium sometimes emits zero-thickness non-copper layers that the stackup repair must interpret.',
    'Re-export with IPC-2581 revision B/C and BOM + stackup enabled if sections are missing.',
  ],
  cadence: [
    'Cadence/Allegro exports may nest stackup groups; unresolved layerOrGroupRef entries can be group names — verify against the cross-section before repairing.',
    'Confirm the export included the BOM/assembly data (not fabrication-only) if components or BomItems are missing.',
    'Watch unit declarations: Allegro designs in mils sometimes export thickness values that need the stackup rescale repair.',
  ],
  mentor: [
    'Mentor/Xpedition exports can use vendor dielectric function names; the stackup repair normalizes them, but verify material assignments afterwards.',
    'Confirm assembly/BOM output was enabled in the IPC-2581 export options if placement or BomItems are missing.',
    'PinRef/net reference gaps often trace to unplaced or variant-suppressed parts — check variant configuration before repairing.',
  ],
  generic: [
    'Exporter not identified from CadHeader/HistoryRecord software strings; guidance is generic.',
    'Re-export in FULL function mode with BOM, stackup, and package geometry enabled where the tool allows.',
    'Verify CadHeader units match the design units before trusting any thickness or height value.',
  ],
};

/** Software-string source tags in legacy collect() order. The old code ran
 * one full-document regex per tag type, so evidence was grouped by tag type
 * (all HistoryRecord first, then History, CadHeader, CreatedBy) regardless
 * of document order; the token walk buckets per tag type and replays in
 * this order to preserve evidence strings/order/cap exactly. */
const VENDOR_SOURCE_TAGS: Array<{ localName: string; source: string }> = [
  { localName: 'historyrecord', source: 'HistoryRecord' },
  { localName: 'history', source: 'History' },
  { localName: 'cadheader', source: 'CadHeader' },
  { localName: 'createdby', source: 'CreatedBy' },
];
const VENDOR_SOURCE_INDEX: Record<string, number> = Object.fromEntries(
  VENDOR_SOURCE_TAGS.map((t, i) => [t.localName, i]),
);
const VENDOR_SOFTWARE_KEYS = ['software', 'vendor', 'name', 'createdBy', 'tool'] as const;

/**
 * Identify the exporting CAD tool from HistoryRecord/CadHeader software
 * strings, falling back to layer-naming heuristics (KiCad F.Cu/B.Cu,
 * Altium "Top Layer"/"Keep-Out Layer").
 *
 * Step 7c dispatch: a raw string keeps the legacy regex + forEachXmlTag
 * implementation exactly and is never tokenized — tokenizing a large
 * document standalone costs an order of magnitude more than the legacy
 * scans, so that path was a straight regression. Only a caller-supplied
 * prebuilt {@link XmlTokenStream} (tokenization already paid for and
 * shared with other parsers) takes the bucketed token walk. Evidence
 * strings, grouping order, the softwareStrings cap (checked per tag, so
 * one tag's keys may push past 8), confidence, and guidance are identical
 * on both paths for normal documents. Stream-only behavior deltas, all
 * improvements: fake source tags inside comments/CDATA/PIs do not match
 * (the header-comment check is unchanged on both paths),
 * namespace-prefixed source tags match via localName, and `>` inside a
 * quoted attribute value does not truncate the tag. The string path
 * retains the legacy behavior for those cases. Attribute keys stay
 * exact-case (`software`, not `SOFTWARE`) on both paths.
 *
 * A supplied stream must be bound to the raw document being profiled;
 * the board pipeline's stream is bound to the rewritten effective XML
 * and must never be passed here. Since step 7d,
 * analyzeIpc2581Conformance passes its raw-bound shared stream (when it
 * uses one — see its size cap) and the raw string otherwise.
 */
export function detectVendorProfile(input: string | XmlTokenStream): VendorProfile {
  return isXmlTokenStream(input)
    ? detectVendorProfileFromStream(input)
    : detectVendorProfileLegacy(input);
}

/**
 * Pre-7c implementation, verbatim: four full-document regex collect()
 * scans in tag-type order, then a forEachXmlTag layer-naming scan only
 * when no software string matched. This is the fast path for string
 * input; do not tokenize here without re-timing it standalone on a
 * large document.
 */
function detectVendorProfileLegacy(xml: string): VendorProfile {
  const evidence: string[] = [];
  const softwareStrings: string[] = [];
  const collect = (re: RegExp, source: string) => {
    let m: RegExpExecArray | null;
    const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`;
    const rx = new RegExp(re.source, flags);
    while ((m = rx.exec(xml)) !== null && softwareStrings.length < 8) {
      const a = attrs(m[1] ?? '');
      for (const key of ['software', 'vendor', 'name', 'createdBy', 'tool']) {
        const v = a.get(key);
        if (v && /[a-z]/i.test(v)) { softwareStrings.push(v); evidence.push(`${source} ${key}="${decode(v)}"`); }
      }
    }
  };
  collect(/<HistoryRecord\b([^>]*)>/i, 'HistoryRecord');
  collect(/<History\b([^>]*)>/i, 'History');
  collect(/<CadHeader\b([^>]*)>/i, 'CadHeader');
  collect(/<CreatedBy\b([^>]*)>/i, 'CreatedBy');
  const head = xml.slice(0, 16384);
  const comment = /<!--([\s\S]*?)-->/.exec(head)?.[1];
  if (comment && /kicad|altium|cadence|allegro|mentor|xpedition/i.test(comment)) {
    softwareStrings.push(comment.trim().slice(0, 120));
    evidence.push('XML header comment names the exporter');
  }
  for (const { vendor, label, pattern } of VENDOR_PATTERNS) {
    if (softwareStrings.some((s) => pattern.test(s))) {
      return { vendor, label, confidence: 0.95, evidence, guidance: VENDOR_GUIDANCE[vendor] };
    }
  }
  const layerNames: string[] = [];
  forEachXmlTag(xml, (tok) => {
    if (!tok.isClose && tok.localName.toLowerCase() === 'layer') {
      const a = parseXmlAttrs(tok.rawAttrs);
      if (a.name) layerNames.push(a.name);
    }
  });
  const has = (re: RegExp) => layerNames.some((n) => re.test(n));
  if (has(/^F\.Cu$/) && has(/^B\.Cu$/)) {
    return { vendor: 'kicad', label: 'KiCad', confidence: 0.75, evidence: [...evidence, 'Layer naming F.Cu/B.Cu'], guidance: VENDOR_GUIDANCE.kicad };
  }
  if (has(/^Top Layer$/i) && has(/^Bottom Layer$/i)) {
    return { vendor: 'altium', label: 'Altium Designer', confidence: 0.7, evidence: [...evidence, 'Layer naming "Top Layer"/"Bottom Layer"'], guidance: VENDOR_GUIDANCE.altium };
  }
  return { vendor: 'generic', label: 'Unknown / generic exporter', confidence: 0.4, evidence, guidance: VENDOR_GUIDANCE.generic };
}

/**
 * Bucketed token walk over a caller-supplied shared stream: one pass
 * collecting software strings per source-tag bucket (replayed in legacy
 * collect() order) plus layer names for the fallback heuristics.
 */
function detectVendorProfileFromStream(stream: XmlTokenStream): VendorProfile {
  const xml = stream.xml;
  // Per-source buckets of per-tag groups. A bucket stops growing once its
  // own cumulative count reaches the cap: replay consumes buckets in
  // order and stops at the cap, so later groups in that bucket could
  // never be reached whatever the other buckets contain.
  const buckets: Array<Array<Array<{ value: string; evidence: string }>>> =
    VENDOR_SOURCE_TAGS.map(() => []);
  const bucketCounts = VENDOR_SOURCE_TAGS.map(() => 0);
  const layerNames: string[] = [];
  forEachXmlToken(stream, (tok) => {
    if (tok.isClose) return;
    // Length pre-filter: layer=5, history=7, cadheader/createdby=9,
    // historyrecord=13; avoids a toLowerCase allocation per token.
    const len = tok.localName.length;
    if (len !== 5 && len !== 7 && len !== 9 && len !== 13) return;
    const lower = tok.localName.toLowerCase();
    if (lower === 'layer') {
      const a = parseXmlAttrs(tok.rawAttrs);
      if (a.name) layerNames.push(a.name);
      return;
    }
    const bucketIdx = VENDOR_SOURCE_INDEX[lower];
    if (bucketIdx === undefined || bucketCounts[bucketIdx] >= 8) return;
    const a = attrs(tok.rawAttrs);
    const group: Array<{ value: string; evidence: string }> = [];
    for (const key of VENDOR_SOFTWARE_KEYS) {
      const v = a.get(key);
      if (v && /[a-z]/i.test(v)) {
        group.push({ value: v, evidence: `${VENDOR_SOURCE_TAGS[bucketIdx].source} ${key}="${decode(v)}"` });
      }
    }
    if (group.length) {
      buckets[bucketIdx].push(group);
      bucketCounts[bucketIdx] += group.length;
    }
  });
  const evidence: string[] = [];
  const softwareStrings: string[] = [];
  replay: for (const bucket of buckets) {
    for (const group of bucket) {
      if (softwareStrings.length >= 8) break replay;
      for (const entry of group) {
        softwareStrings.push(entry.value);
        evidence.push(entry.evidence);
      }
    }
  }
  const head = xml.slice(0, 16384);
  const comment = /<!--([\s\S]*?)-->/.exec(head)?.[1];
  if (comment && /kicad|altium|cadence|allegro|mentor|xpedition/i.test(comment)) {
    softwareStrings.push(comment.trim().slice(0, 120));
    evidence.push('XML header comment names the exporter');
  }
  for (const { vendor, label, pattern } of VENDOR_PATTERNS) {
    if (softwareStrings.some((s) => pattern.test(s))) {
      return { vendor, label, confidence: 0.95, evidence, guidance: VENDOR_GUIDANCE[vendor] };
    }
  }
  const has = (re: RegExp) => layerNames.some((n) => re.test(n));
  if (has(/^F\.Cu$/) && has(/^B\.Cu$/)) {
    return { vendor: 'kicad', label: 'KiCad', confidence: 0.75, evidence: [...evidence, 'Layer naming F.Cu/B.Cu'], guidance: VENDOR_GUIDANCE.kicad };
  }
  if (has(/^Top Layer$/i) && has(/^Bottom Layer$/i)) {
    return { vendor: 'altium', label: 'Altium Designer', confidence: 0.7, evidence: [...evidence, 'Layer naming "Top Layer"/"Bottom Layer"'], guidance: VENDOR_GUIDANCE.altium };
  }
  return { vendor: 'generic', label: 'Unknown / generic exporter', confidence: 0.4, evidence, guidance: VENDOR_GUIDANCE.generic };
}

function xmlLineStats(xml: string): XmlLineStats {
  const bytes = new TextEncoder().encode(xml).length;
  if (!xml) return { bytes: 0, lines: 0, longestLineChars: 0, longLineCount: 0, minifiedLikely: false };
  let lines = 1;
  let longest = 0;
  let longLineCount = 0;
  let current = 0;
  for (let i = 0; i < xml.length; i++) {
    if (xml.charCodeAt(i) === 10) {
      lines++;
      if (current > longest) longest = current;
      if (current > 5000) longLineCount++;
      current = 0;
    } else current++;
  }
  if (current > longest) longest = current;
  if (current > 5000) longLineCount++;
  const minifiedLikely = bytes > 50000 && xml.length / lines > 1000;
  return { bytes, lines, longestLineChars: longest, longLineCount, minifiedLikely };
}

interface PackageScan {
  name: string;
  offset: number;
  hasOutline: boolean;
  pinNumbers: Map<string, number>;
  pinNames: Map<string, number>;
}

/** Results the board-load prepare stage already computed for this exact XML.
 * Passing them skips conformance's duplicate compatibility + stackup
 * sanitization scans; findings are identical either way. */
export interface PreparedConformanceInputs {
  compatibility: {
    pinRefCaseNormalizations: number;
    ordinalPinPackages: number;
    ordinalPinsNormalized: number;
    /** Optional for back-compat with prepared inputs stashed before this
     *  count was surfaced; absent is treated as 0 (unknown, not proven). */
    drillPrimitiveRefsUnresolved?: number;
  };
  stackup: StackupSanitizationSummary;
}

/**
 * Size cap for building a raw {@link XmlTokenStream} inside
 * {@link analyzeIpc2581Conformance} when the caller did not supply one
 * (step 7d). Measured on testcase10-RevC-Full.xml (21M chars, 405k
 * tokens): standalone tokenization costs ~240ms while the legacy
 * TAG_RE main-scan skeleton it replaces costs ~40ms; interleaved A/B
 * on the sample: legacy analyze median ~1100ms, tokenize+stream-walk
 * ~1219ms, prebuilt-stream walk ~1030ms. Tokenizing a large document
 * solely for conformance is a straight regression — the token walk
 * only pays when the stream is shared with other parsers. Below this
 * cap the absolute tokenization cost is bounded (~11ms at the sample's token
 * density, ~3.4ms for the 702k-char bundled KiCad sample) and one raw
 * stream is shared by the main scan and vendor-profile detection.
 * Above the cap, string-only callers keep the legacy scan exactly;
 * callers that already hold a raw-bound stream may pass it as
 * `rawTokenStream` at any size and get the token walk with no extra
 * tokenization.
 */
export const CONFORMANCE_RAW_STREAM_MAX_CHARS = 1_000_000;

export function analyzeIpc2581Conformance(
  xml: string,
  prepared?: PreparedConformanceInputs,
  rawTokenStream?: XmlTokenStream,
): ConformanceReport {
  // One raw-bound shared stream for the main scan + vendor profile.
  // A supplied stream is used only when bound to this exact raw string:
  // the board pipeline's stream is bound to the rewritten effective XML,
  // and using it here would silently diagnose the wrong document, so a
  // mismatched stream is ignored (never trusted) rather than used.
  const rawStream: XmlTokenStream | null =
    rawTokenStream && rawTokenStream.xml === xml
      ? rawTokenStream
      : xml.length <= CONFORMANCE_RAW_STREAM_MAX_CHARS
        ? createXmlTokenStream(xml)
        : null;
  const findings: ConformanceFinding[] = [];
  const lineIndex = xml ? createLineIndex(xml) : null;
  let seq = 0;
  const add = (f: Omit<ConformanceFinding, 'id' | 'line' | 'byteOffset' | 'snippet' | 'count' | 'repairSafety'> & { offset?: number | null; count?: number }) => {
    let line: number | null = null;
    let byteOffset: number | null = null;
    let snippet: string | null = null;
    if (lineIndex && f.offset != null && f.offset >= 0) {
      const snip = extractXmlSnippet(xml, lineIndex, { charOffset: f.offset, contextLines: 1 });
      if (snip) {
        line = snip.line;
        byteOffset = snip.offset;
        snippet = snip.lines.map((l) => `${l.line}: ${l.text}`).join('\n');
      }
    }
    const { offset: _offset, ...rest } = f;
    findings.push({
      ...rest, id: `conf-${++seq}`, line, byteOffset, snippet,
      count: f.count ?? 1,
      repairSafety: f.repairId ? REPAIR_TRANSFORMS[f.repairId].safety : null,
    });
  };

  const vendor = detectVendorProfile(rawStream ?? xml);
  const lineStats = xmlLineStats(xml);
  const hasXml = xml.trim().length > 0;

  // --- XML declaration / encoding / lexical health -------------------------
  let xmlVersion: string | null = null;
  let encoding: string | null = null;
  if (hasXml) {
    if (xml.charCodeAt(0) === 0xfeff) {
      add({ code: 'bom-present', severity: 'info', category: 'encoding', title: 'UTF-8 BOM present', detail: 'A byte-order mark precedes the XML declaration; most readers accept it, strict parsers may not.', confidence: 0.99, repairId: null, proposedRepair: null, offset: 0 });
    }
    const decl = /<\?xml\b([^?]*)\?>/.exec(xml);
    if (!decl) {
      add({ code: 'missing-xml-declaration', severity: 'info', category: 'encoding', title: 'No XML declaration', detail: xml.includes('<?xml') ? 'An <?xml …?> declaration appears malformed (no closing ?>).' : 'Document starts without <?xml …?>; version/encoding default to XML 1.0 / UTF-8.', confidence: 0.95, repairId: null, proposedRepair: null, offset: 0 });
    } else {
      if (xml.slice(0, decl.index).replace(/^\uFEFF/, '').trim().length > 0) {
        add({ code: 'misplaced-xml-declaration', severity: 'warning', category: 'encoding', title: 'XML declaration is not at document start', detail: 'Content precedes <?xml …?>; conforming XML parsers reject this.', confidence: 0.97, repairId: null, proposedRepair: null, offset: decl.index });
      }
      const da = attrs(decl[1]);
      xmlVersion = da.get('version') ?? null;
      encoding = da.get('encoding') ?? null;
      if (xmlVersion && !/^1\.[01]$/.test(xmlVersion)) {
        add({ code: 'unusual-xml-version', severity: 'warning', category: 'encoding', title: `Unusual XML version “${xmlVersion}”`, detail: 'Expected XML 1.0 (or 1.1); readers may reject other versions.', confidence: 0.9, repairId: null, proposedRepair: null, offset: decl.index });
      }
      if (!encoding) {
        add({ code: 'missing-encoding', severity: 'info', category: 'encoding', title: 'XML encoding not declared', detail: 'Encoding defaults to UTF-8; non-ASCII names (µ, °, ×) will corrupt if the exporter wrote another encoding.', confidence: 0.9, repairId: null, proposedRepair: null, offset: decl.index });
      } else if (!/^utf-?8$/i.test(encoding)) {
        add({ code: 'non-utf8-encoding', severity: 'warning', category: 'encoding', title: `Declared encoding “${encoding}” is not UTF-8`, detail: 'This text was decoded before analysis; verify the transcoding preserved non-ASCII names, and prefer UTF-8 on re-export.', confidence: 0.85, repairId: null, proposedRepair: null, offset: decl.index });
      }
    }
    if (/<!DOCTYPE/i.test(xml)) {
      add({ code: 'doctype-present', severity: 'info', category: 'encoding', title: 'DOCTYPE declaration present', detail: 'IPC-2581 files normally have no DOCTYPE; entity declarations can break strict readers.', confidence: 0.9, repairId: null, proposedRepair: null, offset: xml.search(/<!DOCTYPE/i) });
    }
    const control = xml.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g);
    if (control) {
      add({ code: 'invalid-control-chars', severity: 'error', category: 'encoding', title: 'Invalid XML control characters', detail: `${control.length} control character(s) that XML 1.0 forbids; conforming parsers reject the document.`, confidence: 0.99, repairId: null, proposedRepair: null, count: control.length });
    }
    const replacement = xml.match(/\uFFFD/g);
    if (replacement) {
      add({ code: 'replacement-chars', severity: 'warning', category: 'encoding', title: 'Unicode replacement characters present', detail: `${replacement.length} U+FFFD character(s) suggest the file was decoded with the wrong encoding; affected names may no longer match references.`, confidence: 0.9, repairId: null, proposedRepair: null, count: replacement.length });
    }
    const xmlForAmp = xml.includes('<!--') || xml.includes('<![CDATA[')
      ? xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, '')
      : xml;
    const bareAmp = xmlForAmp.match(/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g);
    if (bareAmp) {
      add({ code: 'bare-ampersand', severity: 'error', category: 'structure', title: 'Unescaped ampersands', detail: `${bareAmp.length} bare "&" character(s) are not valid XML entities (use &amp;); conforming parsers reject the document.`, confidence: 0.95, repairId: null, proposedRepair: null, count: bareAmp.length });
    }
    if (lineStats.minifiedLikely || lineStats.longestLineChars > 20000) {
      add({ code: 'minified-xml', severity: 'warning', category: 'structure', title: 'Minified / very long lines', detail: `${lineStats.lines} line(s), longest ${lineStats.longestLineChars} chars, ${lineStats.longLineCount} line(s) over 5000 chars. Line-based diagnostics and diffs will be coarse; pretty-print a copy for manual inspection.`, confidence: 0.9, repairId: null, proposedRepair: null, count: Math.max(1, lineStats.longLineCount) });
    } else if (lineStats.longLineCount > 0) {
      add({ code: 'long-lines', severity: 'info', category: 'structure', title: 'Very long XML lines', detail: `${lineStats.longLineCount} line(s) exceed 5000 chars (longest ${lineStats.longestLineChars}); snippets around findings may be truncated.`, confidence: 0.9, repairId: null, proposedRepair: null, count: lineStats.longLineCount });
    }
  }

  if (!hasXml) {
    add({ code: 'no-xml', severity: 'error', category: 'structure', title: 'No IPC-2581 XML loaded', detail: 'Load an IPC-2581 XML/CVG board to run conformance analysis.', confidence: 1, repairId: null, proposedRepair: null });
  }
  const root = /<IPC-?2581\b([^>]*)>/i.exec(xml);
  const rootAttrs = root ? attrs(root[1]) : new Map<string, string>();
  const revision = rootAttrs.get('revision') ?? null;
  if (hasXml && !root) {
    add({ code: 'missing-root', severity: 'error', category: 'structure', title: 'Missing IPC-2581 root element', detail: 'Document does not contain an <IPC-2581> root; reader compatibility is unlikely.', confidence: 0.98, repairId: null, proposedRepair: null, offset: 0 });
  } else if (root) {
    if (!revision) {
      add({ code: 'missing-revision', severity: 'info', category: 'structure', title: 'IPC-2581 revision not declared', detail: 'Root element has no revision attribute (expected A/B/C/D); feature expectations are guesswork.', confidence: 0.85, repairId: null, proposedRepair: null, offset: root.index });
    } else if (!/^[A-D]$/i.test(revision)) {
      add({ code: 'unusual-revision', severity: 'info', category: 'structure', title: `Unusual IPC-2581 revision “${revision}”`, detail: 'Expected a single-letter revision (A–D).', confidence: 0.8, repairId: null, proposedRepair: null, offset: root.index });
    }
    if (![...rootAttrs.keys()].some((k) => k === 'xmlns' || k.startsWith('xmlns:'))) {
      add({ code: 'missing-namespace', severity: 'info', category: 'structure', title: 'No XML namespace declared', detail: 'IPC-2581 documents normally declare xmlns="http://webstds.ipc.org/2581"; some readers require it.', confidence: 0.8, repairId: null, proposedRepair: null, offset: root.index });
    }
  }
  // CadHeader/FunctionMode via findFirstTag on the raw-bound token
  // stream when available (rawStream is already binding-checked above:
  // a supplied stream bound to a different string was discarded), or on
  // the raw string when there is no stream. The string path is the
  // forEachXmlTag scanner with early exit at the first match — never a
  // regex — so fake tags inside comments or CDATA and quoted `>` in
  // attribute values cannot hijack units or function mode at any size,
  // and a header near the top of a large document costs no full scan.
  const firstHeaderTag = (tagName: string): { attrs: Map<string, string>; index: number } | null => {
    const tok = findFirstTag(rawStream ?? xml, tagName);
    return tok ? { attrs: attrs(tok.rawAttrs), index: tok.start } : null;
  };
  const cadHeader = firstHeaderTag('CadHeader');
  const headerAttrs = cadHeader ? cadHeader.attrs : new Map<string, string>();
  const units = headerAttrs.get('units') ?? null;
  const functionModeEl = firstHeaderTag('FunctionMode');
  const functionAttrs = functionModeEl ? functionModeEl.attrs : new Map<string, string>();
  const functionMode = functionAttrs.get('mode') ?? headerAttrs.get('functionMode') ?? null;
  const functionLevel = functionAttrs.get('level') ?? null;
  if (hasXml && !cadHeader) {
    add({ code: 'missing-cadheader', severity: 'warning', category: 'structure', title: 'Missing CadHeader', detail: 'Units and function mode cannot be verified.', confidence: 0.95, repairId: null, proposedRepair: null });
  } else if (cadHeader && !units) {
    add({ code: 'missing-units', severity: 'warning', category: 'units', title: 'CadHeader units missing', detail: 'Thickness and geometry units are ambiguous.', confidence: 0.95, repairId: null, proposedRepair: null, offset: cadHeader.index });
  } else if (units && !isRecognizedIpcUnit(units)) {
    add({ code: 'unusual-units', severity: 'warning', category: 'units', title: `Unusual CadHeader units “${units}”`, detail: 'Verify exporter unit declaration before trusting dimensions.', confidence: 0.8, repairId: null, proposedRepair: null, offset: cadHeader?.index });
  }
  if (vendor.vendor !== 'generic') {
    add({ code: 'vendor-detected', severity: 'info', category: 'vendor', title: `Exporter profile: ${vendor.label}`, detail: `Detected with ${(vendor.confidence * 100).toFixed(0)}% confidence. ${vendor.guidance[0]}`, confidence: vendor.confidence, repairId: null, proposedRepair: null });
  }

  // --- Single tag scan ------------------------------------------------------
  // Step 7d: the scan body below consumes a normalized token shape from
  // either the raw-bound shared XmlTokenStream (caller-supplied, or built
  // above under CONFORMANCE_RAW_STREAM_MAX_CHARS) or, for large
  // string-only documents, the legacy TAG_RE loop with comment/CDATA/PI
  // ranges ignored — byte-for-byte the pre-7d scan. Stream-only deltas,
  // all improvements and pinned in tests: namespace-prefixed tags match
  // the switch via localName (tag balance still compares full names),
  // `>` inside a quoted attribute value does not truncate the tag, fake
  // tags inside DOCTYPE subsets / unterminated comments do not match,
  // and `<x / >` counts as self-closing. Normal documents produce
  // identical diagnostics on both paths (corpus + sample deep-equal).

  const layerNames = new Map<string, number>();
  const stackupGroupNames = new Set<string>();
  const packageScans: PackageScan[] = [];
  const packageByName = new Map<string, PackageScan>();
  const componentRefs = new Map<string, number>();
  const componentPackage = new Map<string, string>();
  const specNames = new Set<string>();
  const stepNames = new Set<string>();
  const bomNames = new Set<string>();
  const netNames = new Map<string, number>();
  const bomRefDes = new Map<string, number>();
  const sections = new Set<string>();
  const pendingRefs: Array<{ kind: string; value: string; offset: number }> = [];
  const pinRefs: Array<{ componentRef: string | null; pin: string | null; offset: number }> = [];
  let componentCount = 0;
  let bomItemCount = 0;
  let missingPackageRef: string[] = [];
  let missingRefDes = 0;
  let unnamedPackages = 0;
  let bomQuantityMismatch = 0;
  let bomQuantityTotal = 0;
  let overallThicknessRaw: string | null = null;
  let stackupOffset: number | null = null;
  const dimensionIssues = new Map<string, { count: number; offset: number; examples: string[] }>();
  const duplicateAttrTags: Array<{ tag: string; offset: number }> = [];
  let currentPackage: PackageScan | null = null;
  let currentBomItem: { quantity: number | null; refCount: number; offset: number } | null = null;
  const sequenceContexts: Array<{ seqs: number[]; offset: number }> = [{ seqs: [], offset: 0 }];
  const allSequenceContexts = [...sequenceContexts];
  const tagStack: Array<{ tag: string; offset: number }> = [];
  let balanceReported = false;

  const noteDimension = (attr: string, value: string, offset: number) => {
    const n = Number(value);
    const bad = value.trim() === '' || !Number.isFinite(n) || n < 0;
    if (!bad) return;
    const cur = dimensionIssues.get(attr) ?? { count: 0, offset, examples: [] };
    cur.count++;
    if (cur.examples.length < 3) cur.examples.push(`${attr}="${value}"`);
    dimensionIssues.set(attr, cur);
  };

  const unitToMmFactor = unitFactorMm(parseIpcUnit(units ?? undefined, 'MILLIMETER'));

  const processTag = (
    tag: string,
    balanceLower: string,
    lower: string,
    isClose: boolean,
    isSelfClosing: boolean,
    rawAttrs: string,
    offset: number,
  ): void => {
    // Tag balance (first mismatch only, then resync).
    if (isClose) {
      if (tagStack.length && tagStack[tagStack.length - 1].tag === balanceLower) tagStack.pop();
      else {
        const idx = tagStack.map((t) => t.tag).lastIndexOf(balanceLower);
        if (!balanceReported && hasXml) {
          balanceReported = true;
          add({
            code: 'unbalanced-tags', severity: 'error', category: 'structure',
            title: idx >= 0 ? 'Unclosed XML elements' : 'Stray closing tag',
            detail: idx >= 0
              ? `</${tag}> closes while <${tagStack[tagStack.length - 1].tag}> is still open; the document is not well-formed XML.`
              : `</${tag}> has no matching opening tag; the document is not well-formed XML.`,
            confidence: 0.9, repairId: null, proposedRepair: null, offset,
          });
        }
        if (idx >= 0) tagStack.length = idx;
      }
    } else if (!isSelfClosing) {
      tagStack.push({ tag: balanceLower, offset });
    }

    if (isClose) {
      if (lower === 'package') currentPackage = null;
      if (lower === 'stackupgroup' && sequenceContexts.length > 1) sequenceContexts.pop();
      if (lower === 'bomitem' && currentBomItem) {
        if (currentBomItem.quantity != null && currentBomItem.refCount > 0 && currentBomItem.quantity !== currentBomItem.refCount) bomQuantityMismatch++;
        currentBomItem = null;
      }
      return;
    }

    const a = attrs(rawAttrs);
    const get = (n: string) => { const v = a.get(n); return v == null ? null : decode(v); };
    const getCI = (n: string) => {
      for (const [k, v] of a) if (k.toLowerCase() === n) return decode(v);
      return null;
    };

    // Duplicate attributes are malformed XML.
    const attrNames: string[] = [];
    ATTR_RE.lastIndex = 0;
    let am: RegExpExecArray | null;
    while ((am = ATTR_RE.exec(rawAttrs)) !== null) attrNames.push(am[1]);
    if (new Set(attrNames).size !== attrNames.length) duplicateAttrTags.push({ tag, offset });
    for (const [k, v] of a) {
      if (DIMENSION_ATTRS.has(k.toLowerCase())) noteDimension(k, decode(v), offset);
    }
    if (['content', 'ecad', 'step', 'bom'].includes(lower)) sections.add(lower);

    if (lower === 'layer' && get('name')) layerNames.set(get('name')!, (layerNames.get(get('name')!) ?? 0) + 1);
    else if (lower === 'spec') { if (get('name')) specNames.add(get('name')!); if (get('id')) specNames.add(get('id')!); }
    else if (lower === 'step' && get('name')) stepNames.add(get('name')!);
    else if (lower === 'bom' && get('name')) bomNames.add(get('name')!);
    else if (lower === 'stackupgroup') {
      if (get('name')) stackupGroupNames.add(get('name')!);
      if (!isSelfClosing) {
        const ctx = { seqs: [] as number[], offset };
        sequenceContexts.push(ctx);
        allSequenceContexts.push(ctx);
      }
    } else if (lower === 'stackup') {
      stackupOffset = offset;
      overallThicknessRaw = get('overallThickness');
    } else if (lower === 'stackuplayer') {
      const ref = get('layerOrGroupRef') || get('layerRef');
      if (ref) pendingRefs.push({ kind: 'stackup-layer', value: ref, offset });
      const seqRaw = get('sequence');
      if (seqRaw != null) {
        const n = Number(seqRaw);
        if (!Number.isInteger(n) || n < 0) {
          add({ code: 'bad-stackup-sequence', severity: 'warning', category: 'stackup', title: 'Invalid stackup sequence value', detail: `StackupLayer sequence “${seqRaw}” is not a non-negative integer; layer ordering is ambiguous.`, confidence: 0.95, repairId: null, proposedRepair: null, offset });
        } else sequenceContexts[sequenceContexts.length - 1].seqs.push(n);
      }
    } else if (lower === 'package') {
      const name = get('name');
      if (!name) unnamedPackages++;
      const scan: PackageScan = { name: name ?? '', offset, hasOutline: false, pinNumbers: new Map(), pinNames: new Map() };
      packageScans.push(scan);
      if (name && !packageByName.has(name)) packageByName.set(name, scan);
      currentPackage = isSelfClosing ? null : scan;
      const hRaw = get('height');
      const h = hRaw != null && hRaw.trim() !== '' ? Number(hRaw) : Number.NaN;
      const hMm = h * unitToMmFactor;
      if (Number.isFinite(hMm) && (hMm <= 0 || hMm > 50)) {
        add({ code: 'implausible-package-height', severity: 'warning', category: 'dimensions', title: 'Implausible package height', detail: `Package height “${hRaw}” is outside the expected seated-height range.`, confidence: 0.85, repairId: null, proposedRepair: null, offset });
      }
    } else if (lower === 'outline' && currentPackage) currentPackage.hasOutline = true;
    else if (lower === 'pin' && currentPackage) {
      const num = get('number'); const nm = get('name');
      if (num != null) currentPackage.pinNumbers.set(num, (currentPackage.pinNumbers.get(num) ?? 0) + 1);
      if (nm != null) currentPackage.pinNames.set(nm, (currentPackage.pinNames.get(nm) ?? 0) + 1);
    } else if (lower === 'component') {
      componentCount++;
      const refDes = get('refDes');
      if (refDes) {
        componentRefs.set(refDes, (componentRefs.get(refDes) ?? 0) + 1);
        if (get('packageRef') && !componentPackage.has(refDes)) componentPackage.set(refDes, get('packageRef')!);
      } else missingRefDes++;
      if (get('packageRef')) pendingRefs.push({ kind: 'package', value: get('packageRef')!, offset });
      else missingPackageRef.push(refDes ?? '(no refDes)');
      if (get('layerRef')) pendingRefs.push({ kind: 'layer', value: get('layerRef')!, offset });
      const hRaw = get('height');
      const h = hRaw != null && hRaw.trim() !== '' ? Number(hRaw) : Number.NaN;
      const hMm = h * unitToMmFactor;
      if (Number.isFinite(hMm) && hMm > 100) {
        add({ code: 'implausible-component-height', severity: 'warning', category: 'dimensions', title: 'Implausible component height', detail: `Component height “${hRaw}” looks like a unit error.`, confidence: 0.8, repairId: null, proposedRepair: null, offset });
      }
    } else if (lower === 'pinref') {
      pinRefs.push({ componentRef: getCI('componentref'), pin: getCI('pin'), offset });
    } else if (lower === 'layerfeature' && get('layerRef')) {
      pendingRefs.push({ kind: 'layer', value: get('layerRef')!, offset });
    } else if (lower === 'layerref' && get('name')) {
      pendingRefs.push({ kind: 'layer', value: get('name')!, offset });
    } else if (lower === 'stepref' && get('name')) {
      pendingRefs.push({ kind: 'step', value: get('name')!, offset });
    } else if (lower === 'bomref' && get('name')) {
      pendingRefs.push({ kind: 'bom', value: get('name')!, offset });
    } else if (lower === 'specref') {
      const ref = get('id') || get('name');
      if (ref) pendingRefs.push({ kind: 'spec', value: ref, offset });
    } else if (lower === 'bomitem') {
      bomItemCount++;
      const qty = get('quantity') != null ? Number(get('quantity')) : null;
      if (qty != null && Number.isFinite(qty)) bomQuantityTotal += qty;
      currentBomItem = { quantity: qty != null && Number.isFinite(qty) ? qty : null, refCount: 0, offset };
      const oem = get('OEMDesignatorRef');
      if (oem) { bomRefDes.set(oem, (bomRefDes.get(oem) ?? 0) + 1); currentBomItem.refCount++; }
      if (isSelfClosing) currentBomItem = null;
    } else if (lower === 'refdes' && currentBomItem) {
      const name = get('name');
      if (name) { bomRefDes.set(name, (bomRefDes.get(name) ?? 0) + 1); currentBomItem.refCount++; }
    } else if ((lower === 'phynet' || lower === 'logicalnet' || lower === 'net') && get('name')) {
      netNames.set(get('name')!, (netNames.get(get('name')!) ?? 0) + 1);
    }
  };

  if (rawStream) {
    for (const tok of rawStream.tokens) {
      processTag(
        tok.name,
        tok.name.toLowerCase(),
        tok.localName.toLowerCase(),
        tok.isClose,
        tok.selfClosing,
        tok.rawAttrs,
        tok.start,
      );
    }
  } else {
    const ignored: Array<[number, number]> = [];
    if (xml.includes('<!--') || xml.includes('<![CDATA[') || xml.includes('<?')) {
      const rx = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>/g;
      let im: RegExpExecArray | null;
      while ((im = rx.exec(xml)) !== null) ignored.push([im.index, im.index + im[0].length]);
    }
    let ignoredIdx = 0;
    const isIgnored = (offset: number) => {
      while (ignoredIdx < ignored.length && ignored[ignoredIdx][1] <= offset) ignoredIdx++;
      return ignoredIdx < ignored.length && ignored[ignoredIdx][0] <= offset;
    };
    TAG_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TAG_RE.exec(xml)) !== null) {
      if (ignored.length && isIgnored(m.index)) continue;
      const lower = m[1].toLowerCase();
      processTag(
        m[1],
        lower,
        lower,
        m[0].startsWith('</'),
        m[0].endsWith('/>'),
        m[2],
        m.index,
      );
    }
  }
  if (hasXml && tagStack.length > 0 && !balanceReported) {
    add({
      code: 'unclosed-elements', severity: 'error', category: 'structure', title: 'Unclosed XML elements at end of document',
      detail: `${tagStack.length} element(s) never close (innermost <${tagStack[tagStack.length - 1].tag}>); the file may be truncated.`,
      confidence: 0.9, repairId: null, proposedRepair: null, offset: tagStack[tagStack.length - 1].offset, count: tagStack.length,
    });
  }
  if (duplicateAttrTags.length) {
    add({
      code: 'duplicate-attributes', severity: 'error', category: 'structure', title: 'Duplicate XML attributes',
      detail: `${duplicateAttrTags.length} element(s) repeat an attribute name, which XML forbids.${examples(duplicateAttrTags.map((t) => `<${t.tag}>`))}`,
      confidence: 0.97, repairId: null, proposedRepair: null, offset: duplicateAttrTags[0].offset, count: duplicateAttrTags.length,
    });
  }
  for (const [attr, info] of dimensionIssues) {
    add({
      code: 'bad-dimension', severity: 'warning', category: 'dimensions',
      title: `Non-finite or negative ${attr} values`,
      detail: `${info.count} ${attr} attribute(s) are negative, empty, or non-finite (NaN/Infinity/non-numeric).${examples(info.examples)}`,
      confidence: 0.97, repairId: null, proposedRepair: null, offset: info.offset, count: info.count,
    });
  }

  // --- Duplicates / missing identity ---------------------------------------
  const dupOf = (map: Map<string, number>) => [...map.entries()].filter(([, n]) => n > 1);
  const dupRefDes = dupOf(componentRefs);
  if (dupRefDes.length) {
    add({ code: 'duplicate-refdes', severity: 'error', category: 'references', title: 'Duplicate component RefDes', detail: `${dupRefDes.length} RefDes value(s) are placed more than once; PinRef/BOM resolution is ambiguous.${examples(dupRefDes.map(([k]) => k))}`, confidence: 0.98, repairId: null, proposedRepair: null, count: dupRefDes.reduce((s, [, n]) => s + n - 1, 0) });
  }
  const caseVariants = new Map<string, Set<string>>();
  for (const ref of componentRefs.keys()) {
    const key = ref.toLowerCase();
    if (!caseVariants.has(key)) caseVariants.set(key, new Set());
    caseVariants.get(key)!.add(ref);
  }
  const caseDupes = [...caseVariants.values()].filter((s) => s.size > 1);
  if (caseDupes.length) {
    add({ code: 'refdes-case-variants', severity: 'warning', category: 'references', title: 'RefDes differing only by case', detail: `${caseDupes.length} RefDes group(s) differ only by letter case; case-insensitive tools will conflate them.${examples(caseDupes.map((s) => [...s].join('/')))}`, confidence: 0.9, repairId: null, proposedRepair: null, count: caseDupes.length });
  }
  const packageNameCounts = new Map<string, number>();
  for (const p of packageScans) if (p.name) packageNameCounts.set(p.name, (packageNameCounts.get(p.name) ?? 0) + 1);
  const dupPackages = dupOf(packageNameCounts);
  if (dupPackages.length) {
    add({ code: 'duplicate-package-names', severity: 'warning', category: 'packages', title: 'Duplicate package definitions', detail: `${dupPackages.length} package name(s) are defined more than once; readers typically use the first definition.${examples(dupPackages.map(([k]) => k))}`, confidence: 0.95, repairId: null, proposedRepair: null, count: dupPackages.reduce((s, [, n]) => s + n - 1, 0) });
  }
  const dupLayers = dupOf(layerNames);
  if (dupLayers.length) {
    add({ code: 'duplicate-layer-names', severity: 'warning', category: 'references', title: 'Duplicate layer definitions', detail: `${dupLayers.length} layer name(s) are defined more than once.${examples(dupLayers.map(([k]) => k))}`, confidence: 0.95, repairId: null, proposedRepair: null, count: dupLayers.length });
  }
  const dupNets = dupOf(netNames);
  if (dupNets.length) {
    add({ code: 'duplicate-net-names', severity: 'warning', category: 'references', title: 'Duplicate net definitions', detail: `${dupNets.length} net name(s) are defined more than once.${examples(dupNets.map(([k]) => k))}`, confidence: 0.9, repairId: null, proposedRepair: null, count: dupNets.length });
  }
  const dupPins = packageScans.filter((p) => dupOf(p.pinNumbers).length > 0);
  if (dupPins.length) {
    add({ code: 'duplicate-package-pins', severity: 'warning', category: 'packages', title: 'Duplicate pin numbers within a package', detail: `${dupPins.length} package(s) repeat a Pin number; pin resolution is ambiguous.${examples(dupPins.map((p) => p.name || '(unnamed)'))}`, confidence: 0.95, repairId: null, proposedRepair: null, count: dupPins.length });
  }
  if (missingPackageRef.length) {
    add({ code: 'missing-packageref', severity: 'warning', category: 'packages', title: 'Components without packageRef', detail: `${missingPackageRef.length} component(s) have no packageRef; no body/pad geometry can be resolved.${examples(missingPackageRef)}`, confidence: 0.97, repairId: null, proposedRepair: null, count: missingPackageRef.length });
  }
  if (missingRefDes > 0) {
    add({ code: 'missing-refdes', severity: 'warning', category: 'references', title: 'Components without refDes', detail: `${missingRefDes} component(s) have no refDes and cannot be referenced by PinRefs or the BOM.`, confidence: 0.97, repairId: null, proposedRepair: null, count: missingRefDes });
  }
  if (unnamedPackages > 0) {
    add({ code: 'unnamed-packages', severity: 'warning', category: 'packages', title: 'Packages without a name', detail: `${unnamedPackages} Package element(s) have no name and can never be referenced.`, confidence: 0.97, repairId: null, proposedRepair: null, count: unnamedPackages });
  }

  // --- Reference resolution --------------------------------------------------
  const packageSet = new Set(packageByName.keys());
  const layerSet = new Set(layerNames.keys());
  const stackupLayerSet = new Set([...layerNames.keys(), ...stackupGroupNames]);
  const knownFor = (kind: string): Set<string> | null => {
    switch (kind) {
      case 'package': return packageSet;
      case 'layer': return layerSet;
      case 'stackup-layer': return stackupLayerSet;
      case 'spec': return specNames;
      case 'step': return stepNames;
      case 'bom': return bomNames;
      default: return null;
    }
  };
  const unresolved = new Map<string, { count: number; offset: number; examples: string[] }>();
  for (const ref of pendingRefs) {
    const known = knownFor(ref.kind);
    if (!known || known.size === 0 || known.has(ref.value)) continue;
    const cur = unresolved.get(ref.kind) ?? { count: 0, offset: ref.offset, examples: [] };
    cur.count++;
    if (cur.examples.length < 3 && !cur.examples.includes(ref.value)) cur.examples.push(ref.value);
    unresolved.set(ref.kind, cur);
  }
  for (const [kind, info] of unresolved) {
    // SpecRef ids in real KiCad exports do not match Spec names; treat as soft.
    const soft = kind === 'stackup-layer' || kind === 'step' || kind === 'bom' || kind === 'spec';
    add({
      code: `unresolved-${kind}-refs`, severity: soft ? 'info' : 'warning', category: 'references',
      title: `Unresolved ${kind} references`,
      detail: `${info.count} reference(s) do not resolve to a declared ${kind}${kind === 'stackup-layer' ? ' (may be stackup groups defined elsewhere)' : ''}.${examples(info.examples)}`,
      confidence: soft ? 0.6 : 0.9, repairId: null, proposedRepair: null, offset: info.offset, count: info.count,
    });
  }
  // PinRef -> component -> package -> pin resolution.
  let pinRefMissingAttrs = 0;
  let pinRefUnknownComponent = 0;
  const unknownPins: string[] = [];
  let unknownPinOffset: number | null = null;
  for (const pr of pinRefs) {
    if (!pr.componentRef || pr.pin == null) { pinRefMissingAttrs++; continue; }
    if (componentRefs.size > 0 && !componentRefs.has(pr.componentRef)) { pinRefUnknownComponent++; continue; }
    const pkgName = componentPackage.get(pr.componentRef);
    const pkg = pkgName ? packageByName.get(pkgName) : undefined;
    if (!pkg || (pkg.pinNumbers.size === 0 && pkg.pinNames.size === 0)) continue;
    if (!pkg.pinNumbers.has(pr.pin) && !pkg.pinNames.has(pr.pin)) {
      unknownPins.push(`${pr.componentRef}/${pr.pin}`);
      unknownPinOffset ??= pr.offset;
    }
  }
  if (pinRefMissingAttrs > 0) {
    add({ code: 'pinref-missing-attrs', severity: 'warning', category: 'references', title: 'PinRefs missing pin/componentRef', detail: `${pinRefMissingAttrs} PinRef element(s) lack a pin or componentRef attribute and connect nothing.`, confidence: 0.97, repairId: null, proposedRepair: null, count: pinRefMissingAttrs });
  }
  if (pinRefUnknownComponent > 0) {
    add({ code: 'pinref-unknown-component', severity: 'warning', category: 'references', title: 'PinRefs to unknown components', detail: `${pinRefUnknownComponent} PinRef(s) reference a componentRef with no matching Component.`, confidence: 0.92, repairId: null, proposedRepair: null, count: pinRefUnknownComponent });
  }
  if (unknownPins.length) {
    add({ code: 'unresolved-pin-refs', severity: 'warning', category: 'references', title: 'PinRefs to unknown package pins', detail: `${unknownPins.length} PinRef(s) name a pin that the component's package does not define (by number or name).${examples(unknownPins)}`, confidence: 0.9, repairId: null, proposedRepair: null, offset: unknownPinOffset, count: unknownPins.length });
  }

  // --- BOM vs placement --------------------------------------------------------
  const dupBom = dupOf(bomRefDes);
  if (dupBom.length) {
    add({ code: 'duplicate-bom-refdes', severity: 'warning', category: 'bom', title: 'RefDes listed in multiple BOM items', detail: `${dupBom.length} RefDes value(s) appear more than once across BomItems.${examples(dupBom.map(([k]) => k))}`, confidence: 0.95, repairId: null, proposedRepair: null, count: dupBom.length });
  }
  if (bomQuantityMismatch > 0) {
    add({ code: 'bom-quantity-mismatch', severity: 'warning', category: 'bom', title: 'BOM quantity disagrees with RefDes list', detail: `${bomQuantityMismatch} BomItem(s) declare a quantity different from their RefDes child count.`, confidence: 0.92, repairId: null, proposedRepair: null, count: bomQuantityMismatch });
  }
  if (bomRefDes.size > 0 && componentRefs.size > 0) {
    const notPlaced = [...bomRefDes.keys()].filter((r) => !componentRefs.has(r));
    const notInBom = [...componentRefs.keys()].filter((r) => !bomRefDes.has(r));
    if (notPlaced.length) {
      add({ code: 'bom-not-placed', severity: 'warning', category: 'bom', title: 'BOM RefDes with no placement', detail: `${notPlaced.length} BOM RefDes value(s) have no matching Component (unplaced, variant-suppressed, or stale BOM).${examples(notPlaced)}`, confidence: 0.9, repairId: null, proposedRepair: null, count: notPlaced.length });
    }
    if (notInBom.length) {
      add({ code: 'placed-not-in-bom', severity: 'info', category: 'bom', title: 'Placed components absent from BOM', detail: `${notInBom.length} placed component(s) are not in the BOM; fiducials, test points, and DNI parts legitimately appear here.${examples(notInBom)}`, confidence: 0.75, repairId: null, proposedRepair: null, count: notInBom.length });
    }
    if (bomQuantityTotal > 0 && bomQuantityTotal !== componentCount) {
      add({ code: 'bom-total-mismatch', severity: 'info', category: 'bom', title: 'BOM total quantity vs placed count', detail: `BomItem quantities sum to ${bomQuantityTotal} but ${componentCount} component(s) are placed.`, confidence: 0.8, repairId: null, proposedRepair: null });
    }
  }

  // --- Stackup sequence ---------------------------------------------------------
  for (const ctx of allSequenceContexts) {
    if (ctx.seqs.length < 2) continue;
    const seen = new Map<number, number>();
    for (const s of ctx.seqs) seen.set(s, (seen.get(s) ?? 0) + 1);
    const dupSeq = [...seen.entries()].filter(([, n]) => n > 1).map(([s]) => s);
    if (dupSeq.length) {
      add({ code: 'duplicate-stackup-sequence', severity: 'warning', category: 'stackup', title: 'Duplicate stackup sequence numbers', detail: `Sequence value(s) ${dupSeq.join(', ')} repeat within one stackup group; layer order is ambiguous.`, confidence: 0.95, repairId: null, proposedRepair: null, offset: ctx.offset, count: dupSeq.length });
    }
    const sorted = [...seen.keys()].sort((x, y) => x - y);
    const gaps: number[] = [];
    for (let i = sorted[0]; i <= sorted[sorted.length - 1] && gaps.length < 10; i++) {
      if (!seen.has(i)) gaps.push(i);
    }
    if (gaps.length) {
      add({ code: 'stackup-sequence-gaps', severity: 'info', category: 'stackup', title: 'Gaps in stackup sequence numbers', detail: `Sequence value(s) ${gaps.join(', ')} are missing within one stackup group; layers may have been omitted from the export.`, confidence: 0.85, repairId: null, proposedRepair: null, offset: ctx.offset, count: gaps.length });
    }
    const outOfOrder = ctx.seqs.some((s, i) => i > 0 && s < ctx.seqs[i - 1]);
    if (outOfOrder) {
      add({ code: 'stackup-sequence-order', severity: 'info', category: 'stackup', title: 'Stackup sequence not in document order', detail: 'StackupLayer sequence values decrease in document order; readers that ignore sequence will stack layers differently.', confidence: 0.85, repairId: null, proposedRepair: null, offset: ctx.offset });
    }
  }

  // --- Function-mode completeness ------------------------------------------------
  if (hasXml) {
    const knownModes = ['FULL', 'FABRICATION', 'ASSEMBLY', 'TEST'];
    if (!functionMode) {
      add({ code: 'missing-function-mode', severity: 'warning', category: 'structure', title: 'FunctionMode not declared', detail: 'No <FunctionMode mode="…"/> (or CadHeader functionMode); completeness expectations cannot be checked.', confidence: 0.9, repairId: null, proposedRepair: null });
    } else if (!knownModes.includes(functionMode.toUpperCase())) {
      add({ code: 'unknown-function-mode', severity: 'warning', category: 'structure', title: `Unknown function mode “${functionMode}”`, detail: `Expected one of ${knownModes.join(', ')}.`, confidence: 0.85, repairId: null, proposedRepair: null, offset: functionModeEl?.index });
    } else {
      const mode = functionMode.toUpperCase();
      const expectations: Array<[string, boolean]> = [
        ['Content', sections.has('content')],
        ['Ecad', sections.has('ecad')],
      ];
      if (mode === 'FULL' || mode === 'ASSEMBLY') expectations.push(['Bom', sections.has('bom')], ['Component placements', componentCount > 0], ['Package definitions', packageScans.length > 0]);
      if (mode === 'FULL') expectations.push(['Step', sections.has('step')], ['Stackup', stackupOffset != null]);
      if (mode === 'FABRICATION') expectations.push(['Layer definitions', layerNames.size > 0], ['Stackup', stackupOffset != null]);
      if (mode === 'TEST') expectations.push(['PinRef/net data', pinRefs.length > 0 || netNames.size > 0]);
      const missing = expectations.filter(([, present]) => !present).map(([label]) => label);
      if (missing.length) {
        add({
          code: 'function-mode-incomplete', severity: mode === 'FULL' || mode === 'ASSEMBLY' ? 'warning' : 'info',
          category: 'structure', title: `${mode} export is missing expected sections`,
          detail: `Missing: ${missing.join(', ')}. ${vendor.guidance[vendor.guidance.length - 1]}`,
          confidence: 0.8, repairId: null, proposedRepair: null, count: missing.length,
        });
      }
      if (functionLevel != null && !/^[1-9]\d*$/.test(functionLevel)) {
        add({ code: 'bad-function-level', severity: 'info', category: 'structure', title: `Unusual function level “${functionLevel}”`, detail: 'FunctionMode level is expected to be a positive integer.', confidence: 0.8, repairId: null, proposedRepair: null, offset: functionModeEl?.index });
      }
    }
    for (const section of ['Content', 'Ecad']) {
      if (!sections.has(section.toLowerCase()) && functionMode) {
        // Already covered by completeness when a mode is declared.
      } else if (!sections.has(section.toLowerCase())) {
        add({ code: 'missing-section', severity: 'info', category: 'structure', title: `No <${section}> section`, detail: 'Some viewers/profiles expect this section; absence may be valid for the function mode.', confidence: 0.7, repairId: null, proposedRepair: null });
      }
    }
  }

  const missingOutline = packageScans.filter((p) => !p.hasOutline);
  if (missingOutline.length) {
    add({
      code: 'packages-without-outline', severity: 'info', category: 'packages', title: 'Packages without outline geometry',
      detail: `${missingOutline.length} of ${packageScans.length} package definition(s) have no <Outline>; body size must be inferred from pads/name.${examples(missingOutline.map((p) => p.name || '(unnamed)'))}`,
      confidence: 0.9, repairId: null, proposedRepair: null, offset: missingOutline[0].offset, count: missingOutline.length,
    });
  }

  // --- Compatibility repairs ------------------------------------------------------
  const compatFull = prepared ? null : normalizeIpc2581Compatibility(xml);
  const compatibility = prepared?.compatibility ?? compatFull!;
  if (compatibility.pinRefCaseNormalizations > 0) {
    const first = /<(?!PinRef\b)[Pp][Ii][Nn][Rr][Ee][Ff]\b|<PinRef[^>]*\b(?:Pin|PIN|ComponentRef|COMPONENTREF)=/.exec(xml);
    add({
      code: 'pinref-casing', severity: 'warning', category: 'compatibility', title: 'PinRef casing variants',
      detail: `${compatibility.pinRefCaseNormalizations} PinRef element/attribute casing normalization(s) are needed for the reader.`,
      confidence: 0.99, repairId: 'pinref-case', proposedRepair: REPAIR_TRANSFORMS['pinref-case'].description,
      offset: first?.index, count: compatibility.pinRefCaseNormalizations,
    });
  }
  const drillPrimitiveRefsUnresolved = compatibility.drillPrimitiveRefsUnresolved ?? 0;
  if (drillPrimitiveRefsUnresolved > 0) {
    add({
      code: 'unresolved-drill-primitive-refs', severity: 'warning', category: 'compatibility',
      title: 'Unresolved drill primitive references',
      detail: `${drillPrimitiveRefsUnresolved} drill-layer Pad primitive reference(s) do not resolve in their own DictionaryStandard/DictionaryUser namespace; those pads are left unrewritten and will not render as drill holes.`,
      confidence: 0.97, repairId: null, proposedRepair: null,
      count: drillPrimitiveRefsUnresolved,
    });
  }
  if (compatibility.ordinalPinPackages > 0) {
    add({
      code: 'ordinal-pins', severity: 'warning', category: 'compatibility', title: 'Ordinal package pins addressed by name',
      detail: `${compatibility.ordinalPinPackages} package(s), ${compatibility.ordinalPinsNormalized} pin(s): PinRef values match Pin name while Pin number is a zero-based ordinal.`,
      confidence: 0.97, repairId: 'ordinal-pins', proposedRepair: REPAIR_TRANSFORMS['ordinal-pins'].description,
      count: compatibility.ordinalPinsNormalized,
    });
  }

  // --- Stackup ----------------------------------------------------------------------
  const stackup = prepared?.stackup
    ?? summarizeStackupSanitization(sanitizeIpc2581Stackup(compatFull!.xml));
  const sanitization = { repaired: stackup.repaired };
  for (const issue of stackup.issues) {
    add({
      code: `stackup-${issue.code}`,
      severity: issue.code === 'no-dielectric-layers' ? 'error' : 'warning',
      category: 'stackup', title: issue.code.replace(/-/g, ' '), detail: issue.message,
      confidence: 0.9, repairId: sanitization.repaired ? 'stackup-repair' : null,
      proposedRepair: sanitization.repaired ? REPAIR_TRANSFORMS['stackup-repair'].description : null,
    });
  }
  if (stackup.duplicateStackupEntryCount > 0) {
    add({
      code: 'duplicate-stackup-entries', severity: 'warning', category: 'stackup', title: 'Duplicate stackup entries',
      detail: `${stackup.stackupEntryCount} stackup entries reference ${stackup.uniqueStackupLayerCount} unique layers (${stackup.duplicateStackupEntryCount} duplicates).`,
      confidence: 0.95, repairId: null, proposedRepair: null, count: stackup.duplicateStackupEntryCount,
    });
  }
  if (stackupOffset != null && overallThicknessRaw == null) {
    add({ code: 'missing-overall-thickness', severity: 'warning', category: 'stackup', title: 'Stackup overallThickness missing', detail: 'Without overallThickness the stackup total cannot be cross-checked or rescaled reliably.', confidence: 0.9, repairId: null, proposedRepair: null, offset: stackupOffset });
  } else if (overallThicknessRaw != null && Number.isFinite(Number(overallThicknessRaw)) && Number(overallThicknessRaw) <= 0) {
    add({ code: 'nonpositive-overall-thickness', severity: 'error', category: 'stackup', title: 'Stackup overallThickness is not positive', detail: `overallThickness “${overallThicknessRaw}” cannot describe a physical board.`, confidence: 0.97, repairId: null, proposedRepair: null, offset: stackupOffset });
  }
  if (stackup.rawToOverallRatio != null && (stackup.rawToOverallRatio > 1.5 || stackup.rawToOverallRatio < 0.5)) {
    add({
      code: 'stackup-overall-mismatch', severity: 'warning', category: 'dimensions', title: 'Stackup total inconsistent with overall thickness',
      detail: `Raw stackup / overall ratio is ${stackup.rawToOverallRatio.toFixed(2)}× (raw ${stackup.rawTotalThicknessMm?.toFixed(3) ?? '?'} mm, overall ${stackup.overallThicknessMm?.toFixed(3) ?? '?'} mm).`,
      confidence: 0.92, repairId: sanitization.repaired ? 'stackup-repair' : null,
      proposedRepair: sanitization.repaired ? REPAIR_TRANSFORMS['stackup-repair'].description : null,
    });
  }
  if (sanitization.repaired && stackup.repairedTotalThicknessMm != null && stackup.overallThicknessMm) {
    const repairedRatio = stackup.repairedTotalThicknessMm / stackup.overallThicknessMm;
    if (repairedRatio > 1.33 || repairedRatio < 0.75) {
      add({
        code: 'repaired-stackup-still-off', severity: 'warning', category: 'stackup', title: 'Repaired stackup still inconsistent with overall thickness',
        detail: `After repair the stackup totals ${stackup.repairedTotalThicknessMm.toFixed(3)} mm vs overall ${stackup.overallThicknessMm.toFixed(3)} mm (${repairedRatio.toFixed(2)}×); review before trusting the repair.`,
        confidence: 0.88, repairId: null, proposedRepair: null,
      });
    }
  }
  if (hasXml && findings.length === 0) {
    add({ code: 'no-issues', severity: 'info', category: 'structure', title: 'No conformance issues detected', detail: 'Structure, units, references, compatibility, BOM, and stackup checks passed.', confidence: 0.9, repairId: null, proposedRepair: null });
  }
  const counts: Record<ConformanceSeverity, number> = { error: 0, warning: 0, info: 0 };
  const byCategory: Partial<Record<ConformanceCategory, number>> = {};
  for (const f of findings) { counts[f.severity]++; byCategory[f.category] = (byCategory[f.category] ?? 0) + 1; }
  const repairableTransforms = [...new Set(findings.map((f) => f.repairId).filter((r): r is RepairTransformId => r != null))]
    .sort((x, y) => REPAIR_TRANSFORMS[x].order - REPAIR_TRANSFORMS[y].order);
  return {
    findings, counts, byCategory, units, functionMode, functionLevel, revision,
    vendor, xmlVersion, encoding, lineStats,
    layerCount: layerNames.size, packageCount: packageByName.size, componentCount,
    bomItemCount, bomRefDesCount: bomRefDes.size, netCount: netNames.size, pinRefCount: pinRefs.length,
    repairableTransforms, stackup,
    compatibility: {
      pinRefCaseNormalizations: compatibility.pinRefCaseNormalizations,
      ordinalPinPackages: compatibility.ordinalPinPackages,
      ordinalPinsNormalized: compatibility.ordinalPinsNormalized,
      drillPrimitiveRefsUnresolved,
    },
    generatedAt: new Date().toISOString(),
  };
}

export function applyConformanceRepairs(
  xml: string,
  selected: ReadonlySet<RepairTransformId>,
  report?: ConformanceReport | null,
): RepairPreview {
  return applyConformanceRepairsWithAnalyzer(xml, selected, analyzeIpc2581Conformance, report);
}
