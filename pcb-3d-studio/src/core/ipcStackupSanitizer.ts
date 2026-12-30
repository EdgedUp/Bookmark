import {
  mmToUnit,
  parseIpcNumber as parseNumber,
  parseIpcUnit as parseUnit,
  unitToMm,
  type IpcUnit,
} from './ipcUnits';
import {
  computeIgnoredRanges as ignoredRanges,
  isOffsetIgnored as isIgnored,
  scanXmlAttrs,
} from './ipcXmlScanner';
import {
  canonicalCopperFunction,
  canonicalDielectricFunction,
  isCopperLayerFunction,
  isDielectricLayerFunction,
  isKnownNonDielectricLayerFunction,
  isVendorCopperLayerFunction,
  isVendorDielectricLayerFunction,
} from './layerFunction';
import type {
  StackupDiagnosticLayer,
  StackupSanitizationIssue,
  StackupSanitizationIssueCode,
  StackupSanitizationResult,
  StackupSanitizationSummary,
  StackupScaleCandidate,
} from './ipcStackupSanitizerTypes';

export { summarizeStackupSanitization } from './ipcStackupSanitizerTypes';
export type {
  StackupDiagnosticLayer,
  StackupSanitizationIssue,
  StackupSanitizationIssueCode,
  StackupSanitizationResult,
  StackupSanitizationSummary,
  StackupScaleCandidate,
};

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

// Layer-function classification lives in ./layerFunction so the
// sanitizer and geometry parser always agree (POWER/GROUND copper,
// rigid-flex DIEL* dielectric).
const DIELECTRIC_HINT =
  /fr-?4|prepreg|bond\s*ply|bondply|\bcore\b|dielectric|laminate|substrate|polyimide|rogers|megtron|isola|nelco|taconic|ptfe|cyanate|bismaleimide|\bbt\b/i;
const PREPREG_HINT = /prepreg|bond\s*ply|bondply|dielpreg/i;
const COPPER_FEATURE_TAG =
  /<(?:Pad|Line|Arc|Polyline|Polygon|Rect|Circle|Oval|Contour|Fill|Trace|Via|Hole|Slot|Text)\b/i;

function parseAttrs(tagText: string, tagStart: number): Attr[] {
  return scanXmlAttrs(tagText, tagStart).map((attr) => ({
    name: attr.name,
    value: attr.value,
    valueStart: attr.valueStart,
    valueEnd: attr.valueEnd,
  }));
}

function attrByName(attrs: readonly Attr[], name: string): Attr | null {
  return attrs.find((attr) => attr.name === name) ?? null;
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

function findBlockEnd(xml: string, tagName: string, openStart: number, openEnd: number): number {
  const openTag = xml.slice(openStart, openEnd);
  if (openTag.endsWith('/>')) return openEnd;
  const pattern = new RegExp(`</?(?:[\\w.-]+:)?${tagName}\\b[^>]*>`, 'gi');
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

interface TagSpan {
  index: number;
  text: string;
}

interface SanitizerScanIndex {
  cadHeader: TagSpan | null;
  stackup: TagSpan | null;
  firstStepIndex: number;
  specs: Map<string, string>;
  layers: Map<string, LayerInfo>;
  featureCounts: Map<string, number>;
}

const SPEC_PROPERTY_RE = /<(?:[\w.-]+:)?Property\b[^>]*>/gi;
const SPEC_TYPE_RE = /<(?:[\w.-]+:)?(?:Dielectric|Conductor|General)\b[^>]*\btype\s*=\s*(["'])(.*?)\1/gi;

function scanSanitizerIndex(xml: string): SanitizerScanIndex {
  const specs = new Map<string, string>();
  const layers = new Map<string, LayerInfo>();
  const featureCounts = new Map<string, number>();
  let cadHeader: TagSpan | null = null;
  let stackup: TagSpan | null = null;
  let firstStepIndex = -1;

  const len = xml.length;
  let i = 0;
  while (i < len) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) break;
    const c1 = xml.charCodeAt(lt + 1);
    if (c1 === 33 /* '!' */) {
      if (xml.startsWith('<!--', lt)) {
        const end = xml.indexOf('-->', lt + 4);
        i = end < 0 ? len : end + 3;
        continue;
      }
      if (xml.startsWith('<![CDATA[', lt)) {
        const end = xml.indexOf(']]>', lt + 9);
        i = end < 0 ? len : end + 3;
        continue;
      }
      i = lt + 2;
      continue;
    }
    if (c1 === 63 /* '?' */) {
      const end = xml.indexOf('?>', lt + 2);
      i = end < 0 ? len : end + 2;
      continue;
    }
    if (c1 === 47 /* '/' */) {
      i = lt + 2;
      continue;
    }
    const nameStart = lt + 1;
    let nameEnd = nameStart;
    while (nameEnd < len) {
      const ch = xml.charCodeAt(nameEnd);
      if (ch <= 32 || ch === 47 || ch === 62) break;
      nameEnd++;
    }
    if (nameEnd === nameStart) {
      i = lt + 2;
      continue;
    }
    // Strip optional namespace prefix before checking the first character.
    let localStart = nameStart;
    for (let k = nameStart; k < nameEnd; k++) {
      if (xml.charCodeAt(k) === 58 /* ':' */) {
        localStart = k + 1;
        break;
      }
    }
    const first = xml.charCodeAt(localStart) | 32; // ASCII lowercase
    if (first !== 99 /* 'c' */ && first !== 108 /* 'l' */ && first !== 115 /* 's' */) {
      i = nameEnd;
      continue;
    }
    const localLen = nameEnd - localStart;
    let tagKind: 'cadheader' | 'stackup' | 'spec' | 'step' | 'layer' | 'layerfeature' | null = null;
    if (first === 99 && localLen === 9) {
      if (xml.slice(localStart, nameEnd).toLowerCase() === 'cadheader') tagKind = 'cadheader';
    } else if (first === 108 && localLen === 5) {
      if (xml.slice(localStart, nameEnd).toLowerCase() === 'layer') tagKind = 'layer';
    } else if (first === 108 && localLen === 12) {
      if (xml.slice(localStart, nameEnd).toLowerCase() === 'layerfeature') tagKind = 'layerfeature';
    } else if (first === 115 && localLen === 4) {
      const low = xml.slice(localStart, nameEnd).toLowerCase();
      if (low === 'spec') tagKind = 'spec';
      else if (low === 'step' && localStart === nameStart) tagKind = 'step';
    } else if (first === 115 && localLen === 7) {
      if (xml.slice(localStart, nameEnd).toLowerCase() === 'stackup') tagKind = 'stackup';
    }
    if (tagKind === null) {
      i = nameEnd;
      continue;
    }
    const gt = xml.indexOf('>', nameEnd);
    if (gt < 0) break;
    const tagEnd = gt + 1;
    if (tagKind === 'step') {
      if (firstStepIndex < 0) firstStepIndex = lt;
      i = tagEnd;
      continue;
    }
    const tagText = xml.slice(lt, tagEnd);

    if (tagKind === 'cadheader') {
      if (!cadHeader) cadHeader = { index: lt, text: tagText };
      i = tagEnd;
    } else if (tagKind === 'stackup') {
      if (!stackup) stackup = { index: lt, text: tagText };
      i = tagEnd;
    } else if (tagKind === 'layer') {
      const attrs = parseAttrs(tagText, lt);
      const name = attrByName(attrs, 'name')?.value;
      if (name && !layers.has(name)) {
        const functionAttr = attrByName(attrs, 'layerFunction');
        const layerFunction = (functionAttr?.value ?? '').toUpperCase();
        layers.set(name, {
          name,
          layerFunction,
          finalFunction: layerFunction,
          side: (attrByName(attrs, 'side')?.value ?? '').toUpperCase(),
          functionAttr,
          tagStart: lt,
          tagText,
        });
      }
      i = tagEnd;
    } else if (tagKind === 'spec') {
      const attrs = parseAttrs(tagText, lt);
      const name = attrByName(attrs, 'name')?.value;
      const end = findBlockEnd(xml, 'Spec', lt, tagEnd);
      if (name) {
        const block = xml.slice(lt, end);
        const pieces = [name];
        SPEC_PROPERTY_RE.lastIndex = 0;
        let property: RegExpExecArray | null;
        while ((property = SPEC_PROPERTY_RE.exec(block)) !== null) {
          const propertyAttrs = parseAttrs(property[0], 0);
          for (const key of ['text', 'value']) {
            const value = attrByName(propertyAttrs, key)?.value;
            if (value) pieces.push(value);
          }
        }
        SPEC_TYPE_RE.lastIndex = 0;
        let typeMatch: RegExpExecArray | null;
        while ((typeMatch = SPEC_TYPE_RE.exec(block)) !== null) pieces.push(typeMatch[2]);
        specs.set(name, pieces.join(' '));
      }
      i = Math.max(tagEnd, end);
    } else {
      // layerfeature
      const attrs = parseAttrs(tagText, lt);
      const layerRef = attrByName(attrs, 'layerRef')?.value;
      const end = findBlockEnd(xml, 'LayerFeature', lt, tagEnd);
      if (layerRef) {
        const block = xml.slice(tagEnd, end);
        if (COPPER_FEATURE_TAG.test(block)) {
          featureCounts.set(layerRef, (featureCounts.get(layerRef) ?? 0) + 1);
        }
      }
      i = Math.max(tagEnd, end);
    }
  }
  return { cadHeader, stackup, firstStepIndex, specs, layers, featureCounts };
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
  const match = /<(?:[\w.-]+:)?CadHeader\b[^>]*>/.exec(xml);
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
  return valueMm !== null && valueMm >= 0.1 && valueMm <= 25;
}

function scaleLabel(unit: IpcUnit, scale: number, copperOnly: boolean): string {
  const near = (target: number) => Math.abs(scale / target - 1) < 0.02;
  if (copperOnly) return 'copper thickness unit mismatch';
  if (near(0.001) && unit === 'MILLIMETER') return 'micrometre values in a millimetre stackup';
  if (near(0.001) && unit === 'INCH') return 'mil values in an inch stackup';
  if (near(0.0254) && unit === 'MILLIMETER') return 'mil values in a millimetre stackup';
  if (near(1 / 25.4) && unit === 'INCH') return 'millimetre values in an inch stackup';
  if (near(25.4) && unit === 'MILLIMETER') return 'inch values in a millimetre stackup';
  if (near(1000)) return 'millimetre values in a micrometre stackup';
  if (near(1 / 39.37)) return 'mil/millimetre thickness mismatch';
  return 'thickness unit mismatch';
}

/**
 * Non-invasive IPC-2581 stackup repair pass. Pure string scanning and
 * rewriting: no DOMParser and no innerHTML. Healthy boards are returned
 * byte-for-byte unchanged.
 */
/** Unit repair is always on (no opt-out flag): mixed-unit thicknesses are rescaled when detected. */
export function sanitizeIpc2581Stackup(xml: string): StackupSanitizationResult {
  const scan = scanSanitizerIndex(xml);
  const unit = parseUnit(
    scan.cadHeader
      ? attrByName(parseAttrs(scan.cadHeader.text, scan.cadHeader.index), 'units')?.value
      : undefined,
  );
  const specs = scan.specs;
  const layers = scan.layers;
  const allFeatureCounts = scan.featureCounts;

  let overallRaw: number | null = null;
  let overallAttr: Attr | null = null;
  let stackupStart = -1;
  let stackupEnd = -1;
  if (scan.stackup) {
    const attrs = parseAttrs(scan.stackup.text, scan.stackup.index);
    overallAttr = attrByName(attrs, 'overallThickness');
    overallRaw = parseNumber(overallAttr?.value);
    stackupStart = scan.stackup.index;
    stackupEnd = findBlockEnd(xml, 'Stackup', stackupStart, stackupStart + scan.stackup.text.length);
  }
  const ignored = stackupStart >= 0
    ? ignoredRanges(xml.slice(stackupStart, stackupEnd)).map(([s, e]): [number, number] => [stackupStart + s, stackupStart + e])
    : [];
  const overallThicknessMm = overallRaw !== null ? unitToMm(overallRaw, unit) : null;

  const entries: StackupEntry[] = [];
  if (stackupStart >= 0) {
    const stackupXml = xml.slice(stackupStart, stackupEnd);
    const entryPattern = /<(?:[\w.-]+:)?StackupLayer\b[^>]*>/gi;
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
      const specRefPattern = /<(?:[\w.-]+:)?SpecRef\b[^>]*>/gi;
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
    const groupPattern = /<(?:[\w.-]+:)?StackupGroup\b[^>]*>/gi;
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

  // Pass 1: vendor dielectric layer functions boardui does not recognize
  // (rigid-flex DIELCOVERLAY/DIELBASE/DIELADHESIVE, DIELECTRIC, ...).
  // Recognizing them here is what stops Pass 2.5 from synthesizing fake
  // FR-4 layers over real flex dielectric.
  for (const layer of layers.values()) {
    if (!isVendorDielectricLayerFunction(layer.layerFunction)) continue;
    const nextFunction = canonicalDielectricFunction(layer.layerFunction, hintForLayer(layer));
    setLayerFunction(
      layer,
      nextFunction,
      'dielectric-function-normalized',
      `Normalized ${layer.layerFunction} layer "${layer.name}" to ${nextFunction}.`,
    );
  }

  // Pass 1b: vendor copper layer functions (POWER/GROUND planes) boardui
  // does not recognize; geometry already treats them as conductors, so
  // normalize to PLANE for a consistent conductor set everywhere.
  for (const layer of layers.values()) {
    if (!isVendorCopperLayerFunction(layer.layerFunction)) continue;
    const nextFunction = canonicalCopperFunction(layer.layerFunction);
    setLayerFunction(
      layer,
      nextFunction,
      'copper-function-normalized',
      `Normalized ${layer.layerFunction} layer "${layer.name}" to ${nextFunction}.`,
    );
  }

  // Pass 2: empty internal conductor layers that are clearly dielectric.
  const misclassifiedCandidates = [...layers.values()].filter((layer) => {
    if (!isCopperLayerFunction(layer.finalFunction)) return false;
    if (layer.side !== 'INTERNAL') return false;
    if (!entryByLayer.has(layer.name)) return false;
    return DIELECTRIC_HINT.test(hintForLayer(layer));
  });
  const featureCounts = new Map<string, number>();
  for (const layer of misclassifiedCandidates) {
    featureCounts.set(layer.name, allFeatureCounts.get(layer.name) ?? 0);
  }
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
    if (layer && isCopperLayerFunction(layer.finalFunction)) return true;
    return /copper/i.test(entry.materialType);
  };
  const isDielectricEntry = (entry: StackupEntry): boolean => {
    const layer = layers.get(entry.layerName);
    return Boolean(layer && isDielectricLayerFunction(layer.finalFunction));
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
    (rawTotalThicknessMm === null || rawTotalThicknessMm <= 25) &&
    (medianCopperMm === null || medianCopperMm <= 0.45) &&
    consistentWithOverall;

  // Fail-safe guards (P0-1): a self-consistent stackup must never be
  // rescaled just because it is heavy, thick, duplicated, partial, or
  // thin. Rescaling is reserved for clear unit mismatches.
  const HEAVY_COPPER_MAX_MM = 2;
  const DIELECTRIC_PLAUSIBLE_MAX_MM = 6.35;
  const COPPER_PLAUSIBLE_MIN_MM = 0.012;
  // Per-layer plausibility is wider than the thin-suspect threshold:
  // 5-9 um flex copper is a real layer, so a shortfall beside it reads
  // as partial entries, not as a unit error to upscale away.
  const COPPER_LAYER_PLAUSIBLE_MIN_MM = 0.005;
  // Below ~3 um copper cannot be a real foil; rescaling a
  // self-consistent thin stackup needs at least this much evidence.
  const COPPER_IMPOSSIBLY_THIN_MM = 0.003;
  const entryLayerNames = new Set(entries.map((entry) => entry.layerName));
  const uniqueEntries: StackupEntry[] = [];
  {
    const seen = new Set<string>();
    for (const entry of entries) {
      if (seen.has(entry.layerName)) continue;
      seen.add(entry.layerName);
      uniqueEntries.push(entry);
    }
  }
  const hasDuplicateEntries = uniqueEntries.length < entries.length;
  const uniqueTotalThicknessMm =
    entries.length > 0
      ? uniqueEntries.reduce((sum, entry) => sum + (thicknessMm(entry) ?? 0), 0)
      : null;
  const ratioConsistentWithOverall = (totalMm: number | null): boolean =>
    totalMm !== null &&
    totalMm > 0 &&
    overallThicknessMm !== null &&
    overallThicknessMm > 0 &&
    totalMm / overallThicknessMm >= 0.5 &&
    totalMm / overallThicknessMm <= 1.5;
  const rawConsistentWithOverall = ratioConsistentWithOverall(rawTotalThicknessMm);
  const uniqueConsistentWithOverall = ratioConsistentWithOverall(uniqueTotalThicknessMm);
  // Every entry duplicated (raw total ~2x overall) while the deduped
  // unique-layer total matches overallThickness: the entries, not the
  // units, are wrong. Never halve the thicknesses to compensate.
  const duplicateExplainsMismatch =
    hasDuplicateEntries && uniqueConsistentWithOverall && !rawConsistentWithOverall;
  const entryThicknessPlausible = (entry: StackupEntry): boolean => {
    const valueMm = thicknessMm(entry);
    if (valueMm === null) return true;
    if (isCopperEntry(entry)) {
      return valueMm >= COPPER_LAYER_PLAUSIBLE_MIN_MM && valueMm <= HEAVY_COPPER_MAX_MM;
    }
    return valueMm <= DIELECTRIC_PLAUSIBLE_MAX_MM;
  };
  const perLayerPlausible = entries.every(entryThicknessPlausible);
  const dielectricPlausible =
    dielectricEntries.length === 0 ||
    dielectricEntries.every((entry) => {
      const valueMm = thicknessMm(entry);
      return valueMm === null || valueMm <= DIELECTRIC_PLAUSIBLE_MAX_MM;
    });
  // Heavy copper (up to ~2 mm / 40+ oz) whose total already agrees with
  // overallThickness is a real board, not mil values in a mm stackup.
  const heavyCopperConsistent =
    medianCopperMm !== null &&
    medianCopperMm > 0.45 &&
    medianCopperMm <= HEAVY_COPPER_MAX_MM &&
    dielectricPlausible &&
    (rawConsistentWithOverall || uniqueConsistentWithOverall);
  const declaredMissingLayers = [...layers.values()].filter(
    (layer) =>
      (isCopperLayerFunction(layer.finalFunction) ||
        isDielectricLayerFunction(layer.finalFunction)) &&
      !entryLayerNames.has(layer.name),
  );
  const shortfallVsOverall =
    overallPlausible &&
    rawTotalThicknessMm !== null &&
    rawTotalThicknessMm > 0 &&
    rawTotalThicknessMm < 0.5 * overallThicknessMm;
  // Too-thin stackups: inch values under a MILLIMETER header land at
  // medianCu ~0.0014 mm / total ~0.05 mm. Copper below ~0.012 mm is a
  // unit suspect, but thin copper alone does not make a thin board:
  // 9 um copper beside 15.7 mm (mil) dielectric is a huge stackup whose
  // dielectric unit mismatch must still be repaired. The thin veto
  // therefore applies only when the total or the dielectric is also
  // thin; a known raw>>overall unit ratio wins over it regardless.
  const thinCopperSuspect =
    (medianCopperMm !== null && medianCopperMm < COPPER_PLAUSIBLE_MIN_MM) ||
    (medianCopperMm === null &&
      rawTotalThicknessMm !== null &&
      rawTotalThicknessMm < 0.05 &&
      medianDielectricMm !== null &&
      medianDielectricMm < 0.006);
  const thinStackupSuspect =
    thinCopperSuspect &&
    ((rawTotalThicknessMm !== null && rawTotalThicknessMm < 0.1) ||
      (medianDielectricMm !== null && medianDielectricMm < 0.03));
  const extremelyThin =
    (medianCopperMm !== null && medianCopperMm < 0.006) ||
    (medianCopperMm === null && thinCopperSuspect);
  const knownRatioVsOverall =
    overallPlausible && rawTotalThicknessMm !== null && rawTotalThicknessMm > 0
      ? ([1000, 39.37, 25.4].find(
          (target) =>
            Math.abs(rawTotalThicknessMm / overallThicknessMm / target - 1) <= 0.15,
        ) ?? null)
      : null;
  const thickTotal = rawTotalThicknessMm !== null && rawTotalThicknessMm > 25;
  const selfConsistentThickBoard = thickTotal && rawConsistentWithOverall;
  // A >25 mm board built from individually plausible layers is thick,
  // not mis-scaled, unless overallThickness proves a known unit ratio.
  const thickGuard =
    thickTotal && (perLayerPlausible || selfConsistentThickBoard) && knownRatioVsOverall === null;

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
  // Unknown-function stackup entries with real thickness may be
  // dielectric under a name we do not recognize; synthesizing FR-4
  // gaps over them would fabricate layers. Known mask/silk/paste/
  // mechanical entries do not block synthesis.
  const hasUnknownStackupEntries = entries.some((entry) => {
    if (isCopperEntry(entry) || isDielectricEntry(entry)) return false;
    const layer = layers.get(entry.layerName);
    if (layer && isKnownNonDielectricLayerFunction(layer.finalFunction)) return false;
    return (thicknessMm(entry) ?? 0) > 0;
  });
  if (
    copperEntries.length >= 4 &&
    dielectricEntries.length === 0 &&
    !hasUnknownStackupEntries &&
    overallPlausible &&
    medianCopperMm !== null &&
    // A heavy-copper or duplicate-entry stackup already consistent with
    // overallThickness must not be rescaled/synthesized over.
    !heavyCopperConsistent &&
    !duplicateExplainsMismatch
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
      // As-declared heavy copper (up to ~2 mm) with plausible gaps is
      // synthesized at scale 1, never mil-crushed just because the
      // copper sum falls below the heavy-consistent ratio cliff
      // (e.g. 4 x 0.7 mm copper, 6 mm overall, 1.07 mm gaps). A
      // rescaled median must still land in the normal copper range.
      const maxMedianMm = scale === 1 ? HEAVY_COPPER_MAX_MM : 0.45;
      return (
        scaledMedian >= 0.005 &&
        scaledMedian <= maxMedianMm &&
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
      const declInsertAt = scan.firstStepIndex >= 0 ? scan.firstStepIndex : stackupStart;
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

  // Pass 3: thickness unit mismatch detection and rescaling. The
  // fail-safe guards above veto rescaling for heavy-copper, thick,
  // duplicate-entry, partial-entry, and ambiguous thin stackups; only
  // clear unit mismatches are repaired.
  if (
    synthesizedDielectricCount === 0 &&
    (!healthyThickness || extremelyThin) &&
    rawTotalThicknessMm !== null &&
    rawTotalThicknessMm > 0
  ) {
    let globalScale: number | null = null;
    let copperOnlyScale: number | null = null;
    let proportional = false;

    const missingDielectricExplainsShortfall =
      overallPlausible &&
      rawTotalThicknessMm < overallThicknessMm &&
      (dielectricEntries.some((entry) => thicknessMm(entry) === null) ||
        // No dielectric entries at all (and too few copper layers to
        // synthesize gaps): the shortfall is missing dielectric, not a
        // unit error. Scaling copper up to overallThickness would make
        // copper the whole board and oscillate on re-import.
        (dielectricEntries.length === 0 && copperEntries.length >= 2));
    // Partial entries: declared copper/dielectric layers have no stackup
    // entry, or every present layer is individually plausible yet the
    // total falls far short of overallThickness. Either way the entries
    // are incomplete; exact/proportional upscale would inflate the
    // layers that are present. Missing-dielectric fill (Pass 4) and
    // synthesize (Pass 2.5) paths are preserved.
    const partialExplainsShortfall =
      shortfallVsOverall &&
      !thinStackupSuspect &&
      (declaredMissingLayers.length > 0 || perLayerPlausible);
    const diagnosePartial =
      shortfallVsOverall &&
      !thinStackupSuspect &&
      (declaredMissingLayers.length > 0 ||
        (perLayerPlausible && !missingDielectricExplainsShortfall));
    const blockAllScaling = duplicateExplainsMismatch || heavyCopperConsistent;
    // A total already consistent with a plausible overallThickness is
    // decisive evidence against a unit mismatch, whatever the median
    // copper: mixed-unit repair requires an inconsistent total.
    const consistentWithPlausibleOverall =
      overallPlausible && (rawConsistentWithOverall || uniqueConsistentWithOverall);

    if (duplicateExplainsMismatch) {
      issues.push({
        code: 'duplicate-stackup-entries',
        message: `Stackup entries are duplicated: raw total ${rawTotalThicknessMm.toFixed(4)} mm is inconsistent with overall thickness (${overallThicknessMm?.toFixed(4)} mm) but the deduped unique-layer total (${uniqueTotalThicknessMm?.toFixed(4)} mm) is consistent; left unscaled.`,
      });
    }
    if (diagnosePartial) {
      issues.push({
        code: 'partial-stackup-entries',
        message:
          declaredMissingLayers.length > 0
            ? `${declaredMissingLayers.length} declared copper/dielectric layer(s) have no stackup entry and the entry total ${rawTotalThicknessMm.toFixed(4)} mm falls far short of overall thickness (${overallThicknessMm?.toFixed(4)} mm); left unscaled rather than inflating the present layers.`
            : `Stackup entry total ${rawTotalThicknessMm.toFixed(4)} mm falls far short of overall thickness (${overallThicknessMm?.toFixed(4)} mm) although every present layer is individually plausible; entries appear partial, left unscaled.`,
      });
    }

    if (!blockAllScaling && thinStackupSuspect) {
      // Repair only a clear unit factor that lands on a plausible total,
      // median copper, and overall thickness. Anything else is diagnosed
      // and left unscaled. A self-consistent stackup whose copper is
      // thin but real (>= ~3 um, e.g. 5 um flex at total = overall =
      // 0.035 mm) is neither rescaled nor warned about: x25.4 needs
      // stronger evidence than thinness alone.
      const selfConsistentThinFlex =
        rawConsistentWithOverall &&
        medianCopperMm !== null &&
        medianCopperMm >= COPPER_IMPOSSIBLY_THIN_MM;
      const thinScale = [25.4, 1000].find((scale) => {
        const scaledTotal = rawTotalThicknessMm * scale;
        const scaledMedian = medianCopperMm === null ? null : medianCopperMm * scale;
        if (scaledTotal < 0.1 || scaledTotal > 25) return false;
        if (
          scaledMedian !== null &&
          (scaledMedian < COPPER_PLAUSIBLE_MIN_MM || scaledMedian > HEAVY_COPPER_MAX_MM)
        ) {
          return false;
        }
        if (overallThicknessMm === null || overallThicknessMm <= 0) return true;
        if (ratioConsistentWithOverall(scaledTotal)) return true;
        // Overall written in the same wrong unit: it must itself become
        // plausible under the same factor, with the raw ratio already
        // consistent. Only for copper too thin to be a real foil
        // (< ~3 um, e.g. 0.00138 mm inch values), so legit thin flex
        // with a consistent overall is untouched.
        return (
          extremelyThin &&
          (medianCopperMm === null || medianCopperMm < COPPER_IMPOSSIBLY_THIN_MM) &&
          rawConsistentWithOverall &&
          plausibleOverall(overallThicknessMm * scale)
        );
      });
      if (thinScale !== undefined) {
        globalScale = thinScale;
      } else if (!selfConsistentThinFlex) {
        issues.push({
          code: 'thin-stackup-warning',
          message: `Stackup total ${rawTotalThicknessMm.toFixed(4)} mm with median copper ${medianCopperMm === null ? 'unknown' : `${medianCopperMm.toFixed(4)} mm`} is implausibly thin and no clear unit factor (x25.4 / x1000) yields a plausible board; left unscaled for manual review.`,
        });
      }
    }

    const dielectricLooksPlausible =
      dielectricEntries.length > 0 &&
      (medianDielectricMm === null || medianDielectricMm <= 3) &&
      dielectricEntries.reduce((sum, entry) => sum + (thicknessMm(entry) ?? 0), 0) <= 10;
    if (
      !blockAllScaling &&
      !consistentWithPlausibleOverall &&
      !partialExplainsShortfall &&
      !thinStackupSuspect &&
      medianCopperMm !== null &&
      medianCopperMm > 0.45 &&
      dielectricLooksPlausible
    ) {
      // Mixed-unit copper (e.g. ~1.4 mil values beside plausible mm
      // dielectric) with a total inconsistent with overallThickness.
      // Heavy copper consistent with overall is vetoed above, partial
      // entries falling short of overall are vetoed by the gate, and
      // when a plausible overall is present the scaled total must land
      // near it: 4 x 2.8 mm copper at 12.4 mm vs 6 mm overall must not
      // be crushed to ~1.48 mm by a unit guess that misses overall.
      const copperSumMm = copperEntries.reduce(
        (sum, entry) => sum + (thicknessMm(entry) ?? 0),
        0,
      );
      const nonCopperSumMm = rawTotalThicknessMm - copperSumMm;
      const candidates = [0.0254, 0.001, 1 / 25.4, 0.1];
      copperOnlyScale =
        candidates.find((scale) => {
          const scaledMedian = medianCopperMm * scale;
          if (scaledMedian < 0.005 || scaledMedian > 0.45) return false;
          if (!overallPlausible) return true;
          return ratioConsistentWithOverall(nonCopperSumMm + copperSumMm * scale);
        }) ?? null;
    }

    if (
      copperOnlyScale === null &&
      globalScale === null &&
      !blockAllScaling &&
      // Thin-stackup veto, unless a known raw>>overall unit ratio
      // proves the mismatch (9 um copper beside mil/um dielectric).
      (!thinStackupSuspect || knownRatioVsOverall !== null) &&
      overallPlausible &&
      !missingDielectricExplainsShortfall &&
      !partialExplainsShortfall
    ) {
      const ratio = rawTotalThicknessMm / overallThicknessMm;
      if (knownRatioVsOverall !== null) {
        globalScale = 1 / knownRatioVsOverall;
      } else if (!thickGuard && (ratio > 1.5 || ratio < 0.5)) {
        const exactScale = overallThicknessMm / rawTotalThicknessMm;
        const scaledMedian = medianCopperMm === null ? null : medianCopperMm * exactScale;
        if (scaledMedian === null || scaledMedian <= 0.45) globalScale = exactScale;
      }
    }

    if (
      copperOnlyScale === null &&
      globalScale === null &&
      !blockAllScaling &&
      !consistentWithPlausibleOverall &&
      !thinStackupSuspect &&
      !thickGuard &&
      !partialExplainsShortfall &&
      !missingDielectricExplainsShortfall
    ) {
      const candidates = [0.001, 0.0254, 1 / 25.4, 0.1, 25.4, 1000];
      let best: { scale: number; score: number } | null = null;
      for (const scale of candidates) {
        const scaledTotal = rawTotalThicknessMm * scale;
        const scaledMedian = medianCopperMm === null ? null : medianCopperMm * scale;
        if (scaledTotal < 0.1 || scaledTotal > 25) continue;
        if (scaledMedian !== null && (scaledMedian < 0.005 || scaledMedian > 0.45)) continue;
        // When overallThickness is present, a candidate global scale
        // must land the total near it, not merely closer than the
        // other guesses. The one exception is an implausible overall
        // written in the same wrong unit (raw ratio consistent, scaled
        // overall plausible) backed by strong evidence: an absurd
        // total/dielectric/heavy median, or copper too thin to be real.
        // A self-consistent thin flex (5 um copper, total = overall)
        // has no such evidence and is never x25.4'd from here.
        if (overallThicknessMm !== null && overallThicknessMm > 0) {
          const nearOverall = ratioConsistentWithOverall(scaledTotal);
          const sameWrongUnitOverall =
            !overallPlausible &&
            rawConsistentWithOverall &&
            plausibleOverall(overallThicknessMm * scale) &&
            (rawTotalThicknessMm > 25 ||
              (medianDielectricMm !== null &&
                medianDielectricMm > DIELECTRIC_PLAUSIBLE_MAX_MM) ||
              (medianCopperMm !== null &&
                (medianCopperMm > HEAVY_COPPER_MAX_MM ||
                  medianCopperMm < COPPER_IMPOSSIBLY_THIN_MM)));
          if (!nearOverall && !sameWrongUnitOverall) continue;
        }
        const target = overallPlausible ? overallThicknessMm : 1.6;
        const score = Math.abs(Math.log(scaledTotal / target));
        if (!best || score < best.score) best = { scale, score };
      }
      globalScale = best?.scale ?? null;
    }

    if (
      copperOnlyScale === null &&
      globalScale === null &&
      !blockAllScaling &&
      !thinStackupSuspect &&
      !thickGuard &&
      rawTotalThicknessMm > 25 &&
      // Proportional crushing is a last resort for absurd per-layer
      // values only (e.g. 500 mm dielectric), never for a merely thick
      // board built from plausible layers.
      (rawTotalThicknessMm > 100 ||
        entries.some((entry) => (thicknessMm(entry) ?? 0) > 25))
    ) {
      globalScale = (overallPlausible ? overallThicknessMm : 1.6) / rawTotalThicknessMm;
      proportional = true;
    }

    if (thickTotal && copperOnlyScale === null && globalScale === null) {
      issues.push({
        code: 'thick-stackup-warning',
        message: selfConsistentThickBoard
          ? `Stackup total ${rawTotalThicknessMm.toFixed(2)} mm exceeds 25 mm but is self-consistent with declared overall thickness (${overallThicknessMm?.toFixed(2)} mm); left unscaled for manual review.`
          : `Stackup total ${rawTotalThicknessMm.toFixed(2)} mm exceeds 25 mm with individually plausible layer thicknesses and no clear unit ratio against overall thickness; left unscaled for manual review.`,
      });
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
        const groupPattern = /<(?:[\w.-]+:)?StackupGroup\b[^>]*>/gi;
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
    copperEntries.length >= 2 &&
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
    isCopperLayerFunction(layer.finalFunction),
  ).length;
  const dielectricLayerCount = [...layers.values()].filter((layer) =>
    isDielectricLayerFunction(layer.finalFunction),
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
  // Complete diagnostic counts cover every stackup entry, so an entry
  // absent from the scan map genuinely has zero copper features. The
  // healthy path only counts misclassified candidates; other layers
  // stay null (not counted) rather than claiming zero.
  const diagnosticCountsComplete =
    !healthyThickness || dielectricLayerCount === 0 || issues.length > 0;
  const diagnosticFeatureCounts = diagnosticCountsComplete
    ? allFeatureCounts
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
        featureCount:
          diagnosticFeatureCounts.get(entry.layerName)
          ?? (diagnosticCountsComplete ? 0 : null),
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
        totalThicknessMm <= 25 &&
        (candidateMedianCopperMm === null ||
          (candidateMedianCopperMm >= 0.005 &&
            candidateMedianCopperMm <= HEAVY_COPPER_MAX_MM)),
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
