import type { IpcUnit } from './ipcStackupParser';

export type StackupSanitizationIssueCode =
  | 'dielectric-function-normalized'
  | 'misclassified-dielectric'
  | 'thickness-unit-rescaled'
  | 'copper-thickness-rescaled'
  | 'thickness-proportionally-rescaled'
  | 'missing-dielectric-thickness-filled'
  | 'no-dielectric-layers'
  | 'dielectric-layers-synthesized';

export interface StackupSanitizationIssue {
  code: StackupSanitizationIssueCode;
  message: string;
  layerName?: string;
}

export interface StackupDiagnosticLayer {
  index: number;
  layerName: string;
  layerFunction: string;
  finalFunction: string;
  side: string;
  sequence: number | null;
  rawThickness: number | null;
  rawThicknessMm: number | null;
  repairedThicknessMm: number | null;
  materialType: string;
  materialCategory: string;
  specRefs: string[];
  featureCount: number | null;
  duplicateCount: number;
  groupDepth: number;
}

export interface StackupScaleCandidate {
  label: string;
  scale: number;
  totalThicknessMm: number | null;
  medianCopperMm: number | null;
  plausible: boolean;
}

export interface StackupSanitizationSummary {
  repaired: boolean;
  issues: StackupSanitizationIssue[];
  unit: IpcUnit;
  layerCount: number;
  copperLayerCount: number;
  dielectricLayerCount: number;
  stackupEntryCount: number;
  uniqueStackupLayerCount: number;
  duplicateStackupEntryCount: number;
  functionCounts: Record<string, number>;
  overallRawThickness: number | null;
  rawTotalThickness: number | null;
  rawTotalThicknessMm: number | null;
  repairedTotalThicknessMm: number | null;
  overallThicknessMm: number | null;
  rawToOverallRatio: number | null;
  medianCopperRawThickness: number | null;
  medianCopperThicknessMm: number | null;
  medianDielectricThicknessMm: number | null;
  appliedScale: number | null;
  appliedScaleReason: string | null;
  scaleCandidates: StackupScaleCandidate[];
  synthesizedDielectricCount: number;
  synthesizedDielectricThicknessMm: number | null;
  diagnosticLayers: StackupDiagnosticLayer[];
  diagnosticsText: string;
}

export interface StackupSanitizationResult extends StackupSanitizationSummary {
  xml: string;
}

interface Attr {
  name: string;
  value: string;
  valueStart: number;
  valueEnd: number;
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

interface LayerInfo {
  name: string;
  layerFunction: string;
  finalFunction: string;
  side: string;
  functionAttr: Attr | null;
  tagStart: number;
  tagText: string;
}

interface StackupEntry {
  layerName: string;
  thicknessRaw: number | null;
  thicknessAttr: Attr | null;
  tolPlusAttr: Attr | null;
  tolMinusAttr: Attr | null;
  materialType: string;
  specRefs: string[];
  tagStart: number;
  tagText: string;
  sequence: number | null;
  sequenceAttr: Attr | null;
  order: number;
  groupDepth: number;
  tagEnd: number;
}

const DIELECTRIC_FUNCTIONS = new Set(['DIELPREG', 'DIELCORE']);
const COPPER_FUNCTIONS = new Set(['CONDUCTOR', 'SIGNAL', 'PLANE', 'MIXED']);
const VENDOR_DIELECTRIC_FUNCTIONS = new Set([
  'DIELBONDPLY',
  'PREPREG',
  'CORE',
  'SUBSTRATE',
  'LAMINATE',
]);
const DIELECTRIC_HINT =
  /fr-?4|prepreg|bond\s*ply|bondply|\bcore\b|dielectric|laminate|substrate|polyimide|rogers|megtron|isola|nelco|taconic|ptfe|cyanate|bismaleimide|\bbt\b/i;
const PREPREG_HINT = /prepreg|bond\s*ply|bondply|dielpreg/i;
const COPPER_FEATURE_TAG =
  /<(?:Pad|Line|Arc|Polyline|Polygon|Rect|Circle|Oval|Contour|Fill|Trace|Via|Hole|Slot|Text)\b/i;

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseAttrs(tagText: string, tagStart: number): Attr[] {
  const attrs: Attr[] = [];
  const pattern = /([A-Za-z_:][\w:.-]*)\s*=\s*(["'])(.*?)\2/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(tagText)) !== null) {
    const value = match[3];
    const eqIdx = match[0].indexOf('=');
    const qIdx = match[0].indexOf(match[2], eqIdx + 1);
    const localValueStart = match.index + qIdx + 1;
    attrs.push({
      name: match[1],
      value: decodeXmlEntities(value),
      valueStart: tagStart + localValueStart,
      valueEnd: tagStart + localValueStart + value.length,
    });
  }
  return attrs;
}

function attrByName(attrs: readonly Attr[], name: string): Attr | null {
  return attrs.find((attr) => attr.name === name) ?? null;
}

function parseNumber(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function parseUnit(raw: string | undefined): IpcUnit {
  const unit = (raw ?? 'MILLIMETER').trim().toUpperCase();
  if (unit === 'INCH' || unit === 'MICRON' || unit === 'MIL') return unit;
  return 'MILLIMETER';
}

function unitToMm(value: number, unit: IpcUnit): number {
  switch (unit) {
    case 'INCH':
      return value * 25.4;
    case 'MIL':
      return value * 0.0254;
    case 'MICRON':
      return value / 1000;
    default:
      return value;
  }
}

function mmToUnit(valueMm: number, unit: IpcUnit): number {
  switch (unit) {
    case 'INCH':
      return valueMm / 25.4;
    case 'MIL':
      return valueMm / 0.0254;
    case 'MICRON':
      return valueMm * 1000;
    default:
      return valueMm;
  }
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Number(value.toPrecision(10));
  return String(rounded);
}

function median(values: readonly number[]): number | null {
  const sorted = values.filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function ignoredRanges(xml: string): Array<[number, number]> {
  if (!xml.includes('<!--') && !xml.includes('<![CDATA[') && !xml.includes('<?')) return [];
  const ranges: Array<[number, number]> = [];
  const pattern = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    ranges.push([match.index, match.index + match[0].length]);
  }
  return ranges;
}

function isIgnored(offset: number, ranges: readonly [number, number][]): boolean {
  for (const [start, end] of ranges) {
    if (offset < start) return false;
    if (offset < end) return true;
  }
  return false;
}

function findBlockEnd(xml: string, tagName: string, openStart: number, openEnd: number): number {
  const openTag = xml.slice(openStart, openEnd);
  if (openTag.endsWith('/>')) return openEnd;
  const pattern = new RegExp(`</?${tagName}\\b[^>]*>`, 'gi');
  pattern.lastIndex = openEnd;
  let depth = 1;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    if (match[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) return match.index + match[0].length;
    } else if (!match[0].endsWith('/>')) {
      depth += 1;
    }
  }
  return xml.length;
}

function specHints(xml: string, ignored: readonly [number, number][]): Map<string, string> {
  const hints = new Map<string, string>();
  const pattern = /<Spec\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    if (ignored.length > 0 && isIgnored(match.index, ignored)) continue;
    const attrs = parseAttrs(match[0], match.index);
    const name = attrByName(attrs, 'name')?.value;
    const end = findBlockEnd(xml, 'Spec', match.index, match.index + match[0].length);
    if (name) {
      const block = xml.slice(match.index, end);
      const pieces = [name];
      const propertyPattern = /<Property\b[^>]*>/gi;
      let property: RegExpExecArray | null;
      while ((property = propertyPattern.exec(block)) !== null) {
        const propertyAttrs = parseAttrs(property[0], 0);
        for (const key of ['text', 'value']) {
          const value = attrByName(propertyAttrs, key)?.value;
          if (value) pieces.push(value);
        }
      }
      const typePattern = /<(?:Dielectric|Conductor|General)\b[^>]*\btype\s*=\s*(["'])(.*?)\1/gi;
      let typeMatch: RegExpExecArray | null;
      while ((typeMatch = typePattern.exec(block)) !== null) pieces.push(typeMatch[2]);
      hints.set(name, pieces.join(' '));
    }
    pattern.lastIndex = Math.max(pattern.lastIndex, end);
  }
  return hints;
}

function layerFeatureCounts(
  xml: string,
  wanted: ReadonlySet<string>,
  ignored: readonly [number, number][],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const name of wanted) counts.set(name, 0);
  if (wanted.size === 0) return counts;
  const pattern = /<LayerFeature\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(xml)) !== null) {
    if (ignored.length > 0 && isIgnored(match.index, ignored)) continue;
    const attrs = parseAttrs(match[0], match.index);
    const layerRef = attrByName(attrs, 'layerRef')?.value;
    if (!layerRef || !wanted.has(layerRef)) continue;
    const end = findBlockEnd(xml, 'LayerFeature', match.index, match.index + match[0].length);
    const block = xml.slice(match.index + match[0].length, end);
    if (COPPER_FEATURE_TAG.test(block)) {
      counts.set(layerRef, (counts.get(layerRef) ?? 0) + 1);
    }
    pattern.lastIndex = Math.max(pattern.lastIndex, end);
  }
  return counts;
}

function applyEdits(xml: string, edits: readonly Edit[]): string {
  if (edits.length === 0) return xml;
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  const parts: string[] = [];
  let cursor = 0;
  for (const edit of sorted) {
    if (edit.start < cursor) continue;
    parts.push(xml.slice(cursor, edit.start), edit.text);
    cursor = edit.end;
  }
  parts.push(xml.slice(cursor));
  return parts.join('');
}

function cadHeaderSummary(xml: string): string {
  const match = /<CadHeader\b[^>]*>/.exec(xml);
  if (!match) return '<CadHeader> not present';
  const attrs = parseAttrs(match[0], 0);
  const allowed = ['units', 'vendor', 'software', 'revision', 'created', 'lastModified'];
  const pieces = allowed
    .map((name) => {
      const value = attrByName(attrs, name)?.value;
      return value ? `${name}="${value.replace(/"/g, "'")}"` : null;
    })
    .filter((piece): piece is string => piece !== null);
  return `<CadHeader${pieces.length ? ` ${pieces.join(' ')}` : ''}>`;
}

function buildDiagnosticsText(
  xml: string,
  summary: Omit<StackupSanitizationSummary, 'diagnosticsText'>,
): string {
  const issueCounts = new Map<StackupSanitizationIssueCode, number>();
  for (const issue of summary.issues) {
    issueCounts.set(issue.code, (issueCounts.get(issue.code) ?? 0) + 1);
  }
  const fmtMm = (value: number | null) =>
    value === null ? 'unknown' : `${value.toFixed(4)} mm`;
  const fmtRaw = (value: number | null) =>
    value === null ? 'unknown' : formatNumber(value);
  const functionCounts = Object.entries(summary.functionCounts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fn, count]) => `${fn || '(none)'}=${count}`)
    .join(', ');
  const lines = [
    'IPC-2581 stackup diagnostics (non-proprietary summary)',
    cadHeaderSummary(xml),
    `Units: ${summary.unit}`,
    `Layers: ${summary.layerCount} total, ${summary.copperLayerCount} copper, ${summary.dielectricLayerCount} dielectric`,
    `Layer functions: ${functionCounts || 'none'}`,
    `Stackup entries: ${summary.stackupEntryCount} (${summary.uniqueStackupLayerCount} unique layer refs, ${summary.duplicateStackupEntryCount} duplicate entries)`,
    `Overall thickness: raw ${fmtRaw(summary.overallRawThickness)} ${summary.unit} = ${fmtMm(summary.overallThicknessMm)}`,
    `Stackup thickness sum: raw ${fmtRaw(summary.rawTotalThickness)} ${summary.unit} = ${fmtMm(summary.rawTotalThicknessMm)}, repaired ${fmtMm(summary.repairedTotalThicknessMm)}`,
    `Raw/overall ratio: ${summary.rawToOverallRatio === null ? 'unknown' : summary.rawToOverallRatio.toFixed(4)}`,
    `Median copper thickness: raw ${fmtRaw(summary.medianCopperRawThickness)} ${summary.unit} = ${fmtMm(summary.medianCopperThicknessMm)}`,
    `Median dielectric thickness: ${fmtMm(summary.medianDielectricThicknessMm)}`,
    `Synthesized dielectric layers: ${summary.synthesizedDielectricCount}${summary.synthesizedDielectricThicknessMm === null ? '' : ` (${summary.synthesizedDielectricThicknessMm.toFixed(4)} mm each)`}`,
    `Applied scale: ${summary.appliedScale === null ? 'none' : `x${formatNumber(summary.appliedScale)}`}${summary.appliedScaleReason ? ` (${summary.appliedScaleReason})` : ''}`,
    `Auto-repair needed: ${summary.repaired ? 'yes' : 'no'}`,
    ...(issueCounts.size
      ? [...issueCounts.entries()].map(([code, count]) => `Issue: ${code} x${count}`)
      : ['Issues: none']),
    '',
    'Scale candidates (scale applied to raw thickness values):',
    ...summary.scaleCandidates.map(
      (candidate) =>
        `- ${candidate.label}: x${formatNumber(candidate.scale)} -> total ${fmtMm(candidate.totalThicknessMm)}, median Cu ${fmtMm(candidate.medianCopperMm)}, plausible=${candidate.plausible ? 'yes' : 'no'}`,
    ),
    '',
    'Stackup entries (layer names redacted):',
    'idx | function -> final | side | seq | raw thickness | raw mm | repaired mm | material category | copper features | duplicates | group depth',
    ...summary.diagnosticLayers.map(
      (layer) =>
        `${layer.index} | ${layer.layerFunction || '(none)'} -> ${layer.finalFunction || '(none)'} | ${layer.side || '(none)'} | ${layer.sequence ?? ''} | ${fmtRaw(layer.rawThickness)} | ${layer.rawThicknessMm === null ? '' : layer.rawThicknessMm.toFixed(4)} | ${layer.repairedThicknessMm === null ? '' : layer.repairedThicknessMm.toFixed(4)} | ${layer.materialCategory} | ${layer.featureCount ?? ''} | ${layer.duplicateCount} | ${layer.groupDepth}`,
    ),
  ];
  return lines.join('\n');
}

function materialCategory(hint: string): string {
  const categories: Array<[RegExp, string]> = [
    [/prepreg|bond\s*ply|bondply/i, 'prepreg'],
    [/fr-?4/i, 'FR-4'],
    [/\bcore\b/i, 'core'],
    [/dielectric/i, 'dielectric'],
    [/laminate/i, 'laminate'],
    [/substrate/i, 'substrate'],
    [/polyimide/i, 'polyimide'],
    [/rogers/i, 'Rogers'],
    [/megtron/i, 'Megtron'],
    [/ptfe|taconic/i, 'PTFE'],
    [/copper/i, 'copper'],
    [/solder\s*(?:mask|resist)/i, 'soldermask'],
    [/silk/i, 'silkscreen'],
    [/paste/i, 'paste'],
  ];
  const found = categories.filter(([pattern]) => pattern.test(hint)).map(([, label]) => label);
  return found.length ? [...new Set(found)].join('+') : 'unknown';
}
function plausibleOverall(valueMm: number | null): valueMm is number {
  return valueMm !== null && valueMm >= 0.1 && valueMm <= 12;
}

function scaleLabel(unit: IpcUnit, scale: number, copperOnly: boolean): string {
  const near = (target: number) => Math.abs(scale / target - 1) < 0.02;
  if (copperOnly) return 'copper thickness unit mismatch';
  if (near(0.001) && unit === 'MILLIMETER') return 'micrometre values in a millimetre stackup';
  if (near(0.001) && unit === 'INCH') return 'mil values in an inch stackup';
  if (near(0.0254) && unit === 'MILLIMETER') return 'mil values in a millimetre stackup';
  if (near(1 / 25.4) && unit === 'INCH') return 'millimetre values in an inch stackup';
  if (near(1 / 39.37)) return 'mil/millimetre thickness mismatch';
  return 'thickness unit mismatch';
}

/**
 * Non-invasive IPC-2581 stackup repair pass. Pure string scanning and
 * rewriting: no DOMParser and no innerHTML. Healthy boards are returned
 * byte-for-byte unchanged.
 */
export function sanitizeIpc2581Stackup(xml: string): StackupSanitizationResult {
  const ignored = ignoredRanges(xml);
  const findFirstActiveTag = (pattern: RegExp): RegExpExecArray | null => {
    const rx = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    let m: RegExpExecArray | null;
    while ((m = rx.exec(xml)) !== null) {
      if (ignored.length === 0 || !isIgnored(m.index, ignored)) return m;
    }
    return null;
  };
  const cadHeaderMatch = findFirstActiveTag(/<CadHeader\b[^>]*>/i);
  const unit = parseUnit(
    cadHeaderMatch
      ? attrByName(parseAttrs(cadHeaderMatch[0], cadHeaderMatch.index), 'units')?.value
      : undefined,
  );
  const specs = specHints(xml, ignored);

  const layers = new Map<string, LayerInfo>();
  const layerPattern = /<Layer\b[^>]*>/gi;
  let layerMatch: RegExpExecArray | null;
  while ((layerMatch = layerPattern.exec(xml)) !== null) {
    if (ignored.length > 0 && isIgnored(layerMatch.index, ignored)) continue;
    const attrs = parseAttrs(layerMatch[0], layerMatch.index);
    const name = attrByName(attrs, 'name')?.value;
    if (!name || layers.has(name)) continue;
    const layerFunction = (attrByName(attrs, 'layerFunction')?.value ?? '').toUpperCase();
    layers.set(name, {
      name,
      layerFunction,
      finalFunction: layerFunction,
      side: (attrByName(attrs, 'side')?.value ?? '').toUpperCase(),
      functionAttr: attrByName(attrs, 'layerFunction'),
      tagStart: layerMatch.index,
      tagText: layerMatch[0],
    });
  }

  const stackupMatch = findFirstActiveTag(/<Stackup\b[^>]*>/i);
  let overallRaw: number | null = null;
  let overallAttr: Attr | null = null;
  let stackupStart = -1;
  let stackupEnd = -1;
  if (stackupMatch) {
    const attrs = parseAttrs(stackupMatch[0], stackupMatch.index);
    overallAttr = attrByName(attrs, 'overallThickness');
    overallRaw = parseNumber(overallAttr?.value);
    stackupStart = stackupMatch.index;
    stackupEnd = findBlockEnd(xml, 'Stackup', stackupStart, stackupStart + stackupMatch[0].length);
  }
  const overallThicknessMm = overallRaw !== null ? unitToMm(overallRaw, unit) : null;

  const entries: StackupEntry[] = [];
  if (stackupStart >= 0) {
    const stackupXml = xml.slice(stackupStart, stackupEnd);
    const entryPattern = /<StackupLayer\b[^>]*>/gi;
    let entryMatch: RegExpExecArray | null;
    let order = 0;
    while ((entryMatch = entryPattern.exec(stackupXml)) !== null) {
      const tagStart = stackupStart + entryMatch.index;
      if (ignored.length > 0 && isIgnored(tagStart, ignored)) continue;
      const attrs = parseAttrs(entryMatch[0], tagStart);
      const layerName =
        attrByName(attrs, 'layerOrGroupRef')?.value ?? attrByName(attrs, 'name')?.value;
      if (!layerName) continue;
      const end = findBlockEnd(xml, 'StackupLayer', tagStart, tagStart + entryMatch[0].length);
      const block = xml.slice(tagStart, end);
      const specRefs: string[] = [];
      const specRefPattern = /<SpecRef\b[^>]*>/gi;
      let specRefMatch: RegExpExecArray | null;
      while ((specRefMatch = specRefPattern.exec(block)) !== null) {
        const ref = attrByName(parseAttrs(specRefMatch[0], 0), 'id')?.value;
        if (ref) specRefs.push(ref);
      }
      entries.push({
        layerName,
        thicknessRaw: parseNumber(attrByName(attrs, 'thickness')?.value),
        thicknessAttr: attrByName(attrs, 'thickness'),
        tolPlusAttr: attrByName(attrs, 'tolPlus'),
        tolMinusAttr: attrByName(attrs, 'tolMinus'),
        materialType: attrByName(attrs, 'materialType')?.value ?? '',
        specRefs,
        tagStart,
        tagText: entryMatch[0],
        sequence: parseNumber(attrByName(attrs, 'sequence')?.value),
        sequenceAttr: attrByName(attrs, 'sequence'),
        order: order++,
        groupDepth: 0,
        tagEnd: end,
      });
      entryPattern.lastIndex = Math.max(entryPattern.lastIndex, end - stackupStart);
    }
    entries.sort((a, b) => {
      if (a.sequence !== null && b.sequence !== null && a.sequence !== b.sequence) {
        return a.sequence - b.sequence;
      }
      return a.order - b.order;
    });
  }

  if (stackupStart >= 0 && entries.length > 0) {
    const groupRanges: Array<[number, number]> = [];
    const groupPattern = /<StackupGroup\b[^>]*>/gi;
    const stackupXml = xml.slice(stackupStart, stackupEnd);
    let groupMatch: RegExpExecArray | null;
    while ((groupMatch = groupPattern.exec(stackupXml)) !== null) {
      const groupStart = stackupStart + groupMatch.index;
      const groupEnd = findBlockEnd(
        xml,
        'StackupGroup',
        groupStart,
        groupStart + groupMatch[0].length,
      );
      groupRanges.push([groupStart, groupEnd]);
    }
    for (const entry of entries) {
      entry.groupDepth = groupRanges.filter(
        ([start, end]) => entry.tagStart > start && entry.tagStart < end,
      ).length;
    }
  }

  const entryByLayer = new Map(entries.map((entry) => [entry.layerName, entry]));
  const hintForLayer = (layer: LayerInfo): string => {
    const entry = entryByLayer.get(layer.name);
    return [
      layer.name,
      entry?.materialType ?? '',
      ...(entry?.specRefs.map((ref) => specs.get(ref) ?? ref) ?? []),
    ].join(' ');
  };

  const edits: Edit[] = [];
  const issues: StackupSanitizationIssue[] = [];
  const setLayerFunction = (
    layer: LayerInfo,
    nextFunction: string,
    code: StackupSanitizationIssueCode,
    message: string,
  ) => {
    if (!layer.functionAttr || layer.finalFunction === nextFunction) return;
    edits.push({
      start: layer.functionAttr.valueStart,
      end: layer.functionAttr.valueEnd,
      text: nextFunction,
    });
    layer.finalFunction = nextFunction;
    issues.push({ code, message, layerName: layer.name });
  };

  // Pass 1: vendor dielectric layer functions boardui does not recognize.
  for (const layer of layers.values()) {
    if (!VENDOR_DIELECTRIC_FUNCTIONS.has(layer.layerFunction)) continue;
    const hint = hintForLayer(layer);
    const nextFunction =
      layer.layerFunction === 'DIELBONDPLY' ||
      layer.layerFunction === 'PREPREG' ||
      PREPREG_HINT.test(hint)
        ? 'DIELPREG'
        : 'DIELCORE';
    setLayerFunction(
      layer,
      nextFunction,
      'dielectric-function-normalized',
      `Normalized ${layer.layerFunction} layer "${layer.name}" to ${nextFunction}.`,
    );
  }

  // Pass 2: empty internal conductor layers that are clearly dielectric.
  const misclassifiedCandidates = [...layers.values()].filter((layer) => {
    if (!COPPER_FUNCTIONS.has(layer.finalFunction)) return false;
    if (layer.side !== 'INTERNAL') return false;
    if (!entryByLayer.has(layer.name)) return false;
    return DIELECTRIC_HINT.test(hintForLayer(layer));
  });
  const featureCounts = layerFeatureCounts(
    xml,
    new Set(misclassifiedCandidates.map((layer) => layer.name)),
    ignored,
  );
  for (const layer of misclassifiedCandidates) {
    if ((featureCounts.get(layer.name) ?? 0) > 0) continue;
    const nextFunction = PREPREG_HINT.test(hintForLayer(layer)) ? 'DIELPREG' : 'DIELCORE';
    setLayerFunction(
      layer,
      nextFunction,
      'misclassified-dielectric',
      `Reclassified empty internal ${layer.layerFunction} layer "${layer.name}" as ${nextFunction}.`,
    );
  }

  const isCopperEntry = (entry: StackupEntry): boolean => {
    const layer = layers.get(entry.layerName);
    if (layer && COPPER_FUNCTIONS.has(layer.finalFunction)) return true;
    return /copper/i.test(entry.materialType);
  };
  const isDielectricEntry = (entry: StackupEntry): boolean => {
    const layer = layers.get(entry.layerName);
    return Boolean(layer && DIELECTRIC_FUNCTIONS.has(layer.finalFunction));
  };
  const thicknessMm = (entry: StackupEntry): number | null =>
    entry.thicknessRaw !== null && entry.thicknessRaw > 0
      ? unitToMm(entry.thicknessRaw, unit)
      : null;

  const rawTotalThicknessMm =
    entries.length > 0
      ? entries.reduce((sum, entry) => sum + (thicknessMm(entry) ?? 0), 0)
      : null;
  const copperEntries = entries.filter(isCopperEntry);
  const dielectricEntries = entries.filter(isDielectricEntry);
  const medianCopperMm = median(
    copperEntries.map((entry) => thicknessMm(entry)).filter((value): value is number => value !== null),
  );
  const medianDielectricMm = median(
    dielectricEntries
      .map((entry) => thicknessMm(entry))
      .filter((value): value is number => value !== null),
  );
  const overallPlausible = plausibleOverall(overallThicknessMm);
  const consistentWithOverall =
    !overallPlausible ||
    rawTotalThicknessMm === null ||
    rawTotalThicknessMm === 0 ||
    (rawTotalThicknessMm / overallThicknessMm >= 0.5 &&
      rawTotalThicknessMm / overallThicknessMm <= 1.5);
  const healthyThickness =
    (rawTotalThicknessMm === null || rawTotalThicknessMm <= 12) &&
    (medianCopperMm === null || medianCopperMm <= 0.45) &&
    consistentWithOverall;

  const repairedThicknessRaw = new Map<StackupEntry, number>();
  const setEntryThicknessMm = (entry: StackupEntry, valueMm: number) => {
    repairedThicknessRaw.set(entry, mmToUnit(valueMm, unit));
  };
  const scaleEntry = (entry: StackupEntry, scale: number) => {
    if (entry.thicknessRaw !== null) {
      repairedThicknessRaw.set(entry, entry.thicknessRaw * scale);
    }
    for (const attr of [entry.tolPlusAttr, entry.tolMinusAttr]) {
      const value = parseNumber(attr?.value);
      if (attr && value !== null && value !== 0) {
        edits.push({
          start: attr.valueStart,
          end: attr.valueEnd,
          text: formatNumber(value * scale),
        });
      }
    }
  };

  let appliedScale: number | null = null;
  let appliedScaleReason: string | null = null;
  let synthesizedDielectricCount = 0;
  let synthesizedDielectricThicknessMm: number | null = null;
  const synthesizedDielectricNames: string[] = [];

  // Pass 2.5: dielectric layers omitted entirely. Some exporters list only
  // copper (plus mask/silk/paste) in the stackup and write copper thickness
  // in mils despite CadHeader units="INCH" (e.g. SIGNAL 0.51892,
  // PLANE 1.03783, outer PLANE 2.07567). Scaling the copper sum to
  // overallThickness would turn copper into the whole board; instead scale
  // copper to a plausible physical thickness and synthesize the missing
  // dielectric gaps from the remaining overall thickness.
  if (
    copperEntries.length >= 4 &&
    dielectricEntries.length === 0 &&
    overallPlausible &&
    medianCopperMm !== null
  ) {
    const copperSumMm = copperEntries.reduce(
      (sum, entry) => sum + (thicknessMm(entry) ?? 0),
      0,
    );
    const nonCopperSumMm = entries
      .filter((entry) => !isCopperEntry(entry))
      .reduce((sum, entry) => sum + (thicknessMm(entry) ?? 0), 0);
    const scaleCandidates =
      unit === 'INCH'
        ? [0.001, 1, 1 / 25.4, 0.1, 0.0254]
        : [0.001, 1, 0.0254, 0.1, 1 / 25.4];
    const copperScale = scaleCandidates.find((scale) => {
      const scaledMedian = medianCopperMm * scale;
      const scaledCopperSum = copperSumMm * scale;
      const gap =
        (overallThicknessMm - scaledCopperSum - nonCopperSumMm) /
        (copperEntries.length - 1);
      return (
        scaledMedian >= 0.005 &&
        scaledMedian <= 0.45 &&
        scaledCopperSum < overallThicknessMm &&
        gap >= 0.01 &&
        gap <= 5
      );
    });
    if (copperScale !== undefined) {
      const scaledCopperSum = copperSumMm * copperScale;
      const gapMm =
        (overallThicknessMm - scaledCopperSum - nonCopperSumMm) /
        (copperEntries.length - 1);
      if (Math.abs(copperScale - 1) > 1e-9) {
        appliedScale = copperScale;
        appliedScaleReason =
          unit === 'INCH' && Math.abs(copperScale - 0.001) < 1e-12
            ? 'copper thickness values are mils in an inch stackup; dielectric layers omitted'
            : 'copper thickness unit mismatch; dielectric layers omitted';
        for (const entry of copperEntries) scaleEntry(entry, copperScale);
        issues.push({
          code: 'copper-thickness-rescaled',
          message: `Rescaled copper thicknesses for ${appliedScaleReason} (x${formatNumber(copperScale)}).`,
        });
      }
      synthesizedDielectricCount = copperEntries.length - 1;
      synthesizedDielectricThicknessMm = gapMm;
      const usedNames = new Set(layers.keys());
      for (let i = 1; i <= synthesizedDielectricCount; i += 1) {
        let name = `__MUSE_DIEL_${i}`;
        while (usedNames.has(name)) name = `_${name}`;
        usedNames.add(name);
        synthesizedDielectricNames.push(name);
      }
      const layerDecls = synthesizedDielectricNames
        .map(
          (name) =>
            `<Layer name="${name}" layerFunction="DIELPREG" side="INTERNAL"/>`,
        )
        .join('');
      const stepMatch = findFirstActiveTag(/<Step\b[^>]*>/i);
      const declInsertAt = stepMatch ? stepMatch.index : stackupStart;
      if (declInsertAt >= 0) {
        edits.push({ start: declInsertAt, end: declInsertAt, text: layerDecls });
      }
      let sequence = 0;
      let dielectricIndex = 0;
      const copperSet = new Set(copperEntries);
      for (const entry of entries) {
        if (entry.sequenceAttr && parseNumber(entry.sequenceAttr.value) !== sequence) {
          edits.push({
            start: entry.sequenceAttr.valueStart,
            end: entry.sequenceAttr.valueEnd,
            text: String(sequence),
          });
        }
        sequence += 1;
        if (copperSet.has(entry) && dielectricIndex < synthesizedDielectricCount) {
          const name = synthesizedDielectricNames[dielectricIndex];
          dielectricIndex += 1;
          edits.push({
            start: entry.tagEnd,
            end: entry.tagEnd,
            text: `<StackupLayer layerOrGroupRef="${name}" materialType="FR-4" thickness="${formatNumber(mmToUnit(gapMm, unit))}" sequence="${sequence}"/>`,
          });
          sequence += 1;
        }
      }
      issues.push({
        code: 'dielectric-layers-synthesized',
        message: `Synthesized ${synthesizedDielectricCount} missing dielectric layer(s) at ${gapMm.toFixed(4)} mm each from overallThickness minus copper.`,
      });
    }
  }

  // Pass 3: thickness unit mismatch detection and rescaling.
  if (
    synthesizedDielectricCount === 0 &&
    !healthyThickness &&
    rawTotalThicknessMm !== null &&
    rawTotalThicknessMm > 0
  ) {
    let globalScale: number | null = null;
    let copperOnlyScale: number | null = null;
    let proportional = false;

    const dielectricLooksPlausible =
      dielectricEntries.length > 0 &&
      (medianDielectricMm === null || medianDielectricMm <= 3) &&
      dielectricEntries.reduce((sum, entry) => sum + (thicknessMm(entry) ?? 0), 0) <= 10;
    if (medianCopperMm !== null && medianCopperMm > 0.45 && dielectricLooksPlausible) {
      const candidates = [0.0254, 0.001, 1 / 25.4, 0.1];
      copperOnlyScale =
        candidates.find((scale) => {
          const scaledMedian = medianCopperMm * scale;
          return scaledMedian >= 0.005 && scaledMedian <= 0.45;
        }) ?? null;
    }

    const missingDielectricExplainsShortfall =
      overallPlausible &&
      rawTotalThicknessMm < overallThicknessMm &&
      (dielectricEntries.some((entry) => thicknessMm(entry) === null) ||
        // No dielectric entries at all (and too few copper layers to
        // synthesize gaps): the shortfall is missing dielectric, not a
        // unit error. Scaling copper up to overallThickness would make
        // copper the whole board and oscillate on re-import.
        (dielectricEntries.length === 0 && copperEntries.length >= 2));
    if (copperOnlyScale === null && overallPlausible && !missingDielectricExplainsShortfall) {
      const ratio = rawTotalThicknessMm / overallThicknessMm;
      const knownRatios = [1000, 39.37, 25.4];
      const known = knownRatios.find((target) => Math.abs(ratio / target - 1) <= 0.15);
      if (known) {
        globalScale = 1 / known;
      } else if (ratio > 1.5 || ratio < 0.5) {
        const exactScale = overallThicknessMm / rawTotalThicknessMm;
        const scaledMedian = medianCopperMm === null ? null : medianCopperMm * exactScale;
        if (scaledMedian === null || scaledMedian <= 0.45) globalScale = exactScale;
      }
    }

    if (copperOnlyScale === null && globalScale === null && !missingDielectricExplainsShortfall) {
      const candidates = [0.001, 0.0254, 1 / 25.4, 0.1, 25.4, 1000];
      let best: { scale: number; score: number } | null = null;
      for (const scale of candidates) {
        const scaledTotal = rawTotalThicknessMm * scale;
        const scaledMedian = medianCopperMm === null ? null : medianCopperMm * scale;
        if (scaledTotal < 0.1 || scaledTotal > 12) continue;
        if (scaledMedian !== null && (scaledMedian < 0.005 || scaledMedian > 0.45)) continue;
        const target = overallPlausible ? overallThicknessMm : 1.6;
        const score = Math.abs(Math.log(scaledTotal / target));
        if (!best || score < best.score) best = { scale, score };
      }
      globalScale = best?.scale ?? null;
    }

    if (copperOnlyScale === null && globalScale === null && rawTotalThicknessMm > 12) {
      globalScale = (overallPlausible ? overallThicknessMm : 1.6) / rawTotalThicknessMm;
      proportional = true;
    }

    if (copperOnlyScale !== null) {
      appliedScale = copperOnlyScale;
      appliedScaleReason = 'copper-only unit mismatch';
      for (const entry of copperEntries) scaleEntry(entry, copperOnlyScale);
      issues.push({
        code: 'copper-thickness-rescaled',
        message: `Rescaled copper thicknesses for a ${scaleLabel(unit, copperOnlyScale, true)} (x${formatNumber(copperOnlyScale)}).`,
      });
    } else if (globalScale !== null && Math.abs(globalScale - 1) > 1e-9) {
      appliedScale = globalScale;
      appliedScaleReason = proportional
        ? 'proportional fallback to a physically plausible total'
        : scaleLabel(unit, globalScale, false);
      for (const entry of entries) scaleEntry(entry, globalScale);
      // Rescale an implausible overall/group thickness with the layers;
      // a plausible overallThickness is the reference and stays put.
      if (!overallPlausible && overallAttr && overallRaw !== null && overallRaw !== 0) {
        edits.push({
          start: overallAttr.valueStart,
          end: overallAttr.valueEnd,
          text: formatNumber(overallRaw * globalScale),
        });
      }
      if (stackupStart >= 0) {
        const groupPattern = /<StackupGroup\b[^>]*>/gi;
        const stackupXml = xml.slice(stackupStart, stackupEnd);
        let groupMatch: RegExpExecArray | null;
        while ((groupMatch = groupPattern.exec(stackupXml)) !== null) {
          const attrs = parseAttrs(groupMatch[0], stackupStart + groupMatch.index);
          for (const name of ['thickness', 'tolPlus', 'tolMinus']) {
            const attr = attrByName(attrs, name);
            const value = parseNumber(attr?.value);
            if (!attr || value === null || value === 0) continue;
            if (name === 'thickness' && plausibleOverall(unitToMm(value, unit))) continue;
            edits.push({
              start: attr.valueStart,
              end: attr.valueEnd,
              text: formatNumber(value * globalScale),
            });
          }
        }
      }
      issues.push({
        code: proportional ? 'thickness-proportionally-rescaled' : 'thickness-unit-rescaled',
        message: proportional
          ? `Proportionally rescaled stackup thicknesses (x${formatNumber(globalScale)}) to a physically plausible total.`
          : `Rescaled stackup thicknesses for ${scaleLabel(unit, globalScale, false)} (x${formatNumber(globalScale)}).`,
      });
    }
  }

  const currentThicknessMm = (entry: StackupEntry): number | null => {
    const repairedRaw = repairedThicknessRaw.get(entry);
    if (repairedRaw !== undefined) return repairedRaw > 0 ? unitToMm(repairedRaw, unit) : null;
    return thicknessMm(entry);
  };

  // Pass 4: honor overallThickness when dielectric thicknesses are missing.
  const unknownDielectrics = dielectricEntries.filter(
    (entry) => currentThicknessMm(entry) === null,
  );
  if (
    copperEntries.length >= 4 &&
    overallPlausible &&
    unknownDielectrics.length > 0
  ) {
    const knownMm = entries.reduce(
      (sum, entry) => sum + (currentThicknessMm(entry) ?? 0),
      0,
    );
    const eachMm = (overallThicknessMm - knownMm) / unknownDielectrics.length;
    if (eachMm >= 0.01 && eachMm <= 5) {
      for (const entry of unknownDielectrics) setEntryThicknessMm(entry, eachMm);
      issues.push({
        code: 'missing-dielectric-thickness-filled',
        message: `Filled ${unknownDielectrics.length} missing dielectric thickness(es) at ${eachMm.toFixed(4)} mm each from overallThickness.`,
      });
    }
  }

  for (const [entry, rawValue] of repairedThicknessRaw) {
    if (entry.thicknessAttr) {
      if (parseNumber(entry.thicknessAttr.value) !== rawValue) {
        edits.push({
          start: entry.thicknessAttr.valueStart,
          end: entry.thicknessAttr.valueEnd,
          text: formatNumber(rawValue),
        });
      }
    } else {
      const insertAt = entry.tagText.endsWith('/>')
        ? entry.tagStart + entry.tagText.length - 2
        : entry.tagStart + entry.tagText.length - 1;
      edits.push({
        start: insertAt,
        end: insertAt,
        text: ` thickness="${formatNumber(rawValue)}"`,
      });
    }
  }

  const repairedTotalThicknessMm =
    entries.length > 0
      ? entries.reduce((sum, entry) => sum + (currentThicknessMm(entry) ?? 0), 0) +
        synthesizedDielectricCount * (synthesizedDielectricThicknessMm ?? 0)
      : null;
  const copperLayerCount = [...layers.values()].filter((layer) =>
    COPPER_FUNCTIONS.has(layer.finalFunction),
  ).length;
  const dielectricLayerCount = [...layers.values()].filter((layer) =>
    DIELECTRIC_FUNCTIONS.has(layer.finalFunction),
  ).length;
  if (
    synthesizedDielectricCount === 0 &&
    copperLayerCount >= 4 &&
    dielectricLayerCount === 0 &&
    entries.length > 0
  ) {
    issues.push({
      code: 'no-dielectric-layers',
      message:
        'No dielectric layers were recognized; dielectric layers may be omitted, misclassified, or use an unrecognized layerFunction.',
    });
  }

  const functionCounts: Record<string, number> = {};
  for (const layer of layers.values()) {
    const key = layer.layerFunction || '(none)';
    functionCounts[key] = (functionCounts[key] ?? 0) + 1;
  }
  const entryCounts = new Map<string, number>();
  for (const entry of entries) {
    entryCounts.set(entry.layerName, (entryCounts.get(entry.layerName) ?? 0) + 1);
  }
  const duplicateStackupEntryCount = entries.filter(
    (entry) => (entryCounts.get(entry.layerName) ?? 0) > 1,
  ).length;
  const rawTotalThickness =
    entries.length > 0
      ? entries.reduce(
          (sum, entry) => sum + (entry.thicknessRaw !== null && entry.thicknessRaw > 0 ? entry.thicknessRaw : 0),
          0,
        )
      : null;
  const medianCopperRawThickness = median(
    copperEntries
      .map((entry) => entry.thicknessRaw)
      .filter((value): value is number => value !== null),
  );
  const diagnosticFeatureCounts =
    !healthyThickness || dielectricLayerCount === 0 || issues.length > 0
      ? layerFeatureCounts(xml, new Set(entries.map((entry) => entry.layerName)), ignored)
      : featureCounts;
  const diagnosticLayers: StackupDiagnosticLayer[] = [];
  {
    let diagnosticIndex = 1;
    let synthesizedIndex = 0;
    const copperSet = new Set(copperEntries);
    for (const entry of entries) {
      const layer = layers.get(entry.layerName);
      const hint = layer ? hintForLayer(layer) : entry.materialType;
      diagnosticLayers.push({
        index: diagnosticIndex++,
        layerName: entry.layerName,
        layerFunction: layer?.layerFunction ?? '',
        finalFunction: layer?.finalFunction ?? '',
        side: layer?.side ?? '',
        sequence: entry.sequence,
        rawThickness: entry.thicknessRaw,
        rawThicknessMm: thicknessMm(entry),
        repairedThicknessMm: currentThicknessMm(entry),
        materialType: entry.materialType,
        materialCategory: materialCategory(hint),
        specRefs: entry.specRefs,
        featureCount: diagnosticFeatureCounts.get(entry.layerName) ?? null,
        duplicateCount: entryCounts.get(entry.layerName) ?? 1,
        groupDepth: entry.groupDepth,
      });
      if (copperSet.has(entry) && synthesizedIndex < synthesizedDielectricCount) {
        diagnosticLayers.push({
          index: diagnosticIndex++,
          layerName: synthesizedDielectricNames[synthesizedIndex],
          layerFunction: '(synthesized)',
          finalFunction: 'DIELPREG',
          side: 'INTERNAL',
          sequence: null,
          rawThickness: null,
          rawThicknessMm: null,
          repairedThicknessMm: synthesizedDielectricThicknessMm,
          materialType: 'FR-4',
          materialCategory: 'FR-4 (synthesized)',
          specRefs: [],
          featureCount: 0,
          duplicateCount: 1,
          groupDepth: entry.groupDepth,
        });
        synthesizedIndex += 1;
      }
    }
  }
  const candidateDefinitions: Array<[string, number]> = [
    ...(overallPlausible && rawTotalThicknessMm
      ? [['exact overallThickness ratio', overallThicknessMm / rawTotalThicknessMm] as [string, number]]
      : []),
    ['x0.001 (um->mm or mil->inch)', 0.001],
    ['x0.0254 (mil->mm)', 0.0254],
    ['x1/25.4 (mm->inch)', 1 / 25.4],
    ['x0.1', 0.1],
    ['x1 (as declared)', 1],
    ['x25.4 (inch->mm)', 25.4],
    ['x1000 (mm->um)', 1000],
  ];
  const scaleCandidates: StackupScaleCandidate[] = candidateDefinitions.map(([label, scale]) => {
    const totalThicknessMm = rawTotalThicknessMm === null ? null : rawTotalThicknessMm * scale;
    const candidateMedianCopperMm = medianCopperMm === null ? null : medianCopperMm * scale;
    return {
      label,
      scale,
      totalThicknessMm,
      medianCopperMm: candidateMedianCopperMm,
      plausible:
        totalThicknessMm !== null &&
        totalThicknessMm >= 0.1 &&
        totalThicknessMm <= 12 &&
        (candidateMedianCopperMm === null ||
          (candidateMedianCopperMm >= 0.005 && candidateMedianCopperMm <= 0.45)),
    };
  });
  const summaryWithoutDiagnostics: Omit<StackupSanitizationSummary, 'diagnosticsText'> = {
    repaired: edits.length > 0,
    issues,
    unit,
    layerCount: layers.size,
    copperLayerCount,
    dielectricLayerCount,
    stackupEntryCount: entries.length,
    uniqueStackupLayerCount: entryCounts.size,
    duplicateStackupEntryCount,
    functionCounts,
    overallRawThickness: overallRaw,
    rawTotalThickness,
    rawTotalThicknessMm,
    repairedTotalThicknessMm,
    overallThicknessMm,
    rawToOverallRatio:
      rawTotalThicknessMm !== null && overallThicknessMm
        ? rawTotalThicknessMm / overallThicknessMm
        : null,
    medianCopperRawThickness,
    medianCopperThicknessMm: medianCopperMm,
    medianDielectricThicknessMm: medianDielectricMm,
    appliedScale,
    appliedScaleReason,
    scaleCandidates,
    synthesizedDielectricCount,
    synthesizedDielectricThicknessMm,
    diagnosticLayers,
  };
  return {
    ...summaryWithoutDiagnostics,
    diagnosticsText: buildDiagnosticsText(xml, summaryWithoutDiagnostics),
    xml: applyEdits(xml, edits),
  };
}

export function summarizeStackupSanitization(
  result: StackupSanitizationResult,
): StackupSanitizationSummary {
  const { xml: _xml, ...summary } = result;
  return summary;
}
