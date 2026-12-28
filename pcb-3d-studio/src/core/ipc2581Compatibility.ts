export interface Ipc2581CompatibilityResult {
  xml: string;
  changed: boolean;
  pinRefCaseNormalizations: number;
  ordinalPinPackages: number;
  ordinalPinsNormalized: number;
  drillPadsRewritten: number;
  drillPlated: number;
  drillNonPlated: number;
}

interface Attr {
  name: string;
  value: string;
  /** Offset of the attribute name within the tag text. */
  nameStart: number;
  /** Offset of the first value character within the tag text. */
  valueStart: number;
  /** Offset just after the last value character within the tag text. */
  valueEnd: number;
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

interface PackagePin {
  name: string | null;
  number: string | null;
  tagStart: number;
  tagText: string;
  numberAttr: Attr | null;
}

interface PackageInfo {
  name: string;
  pins: PackagePin[];
}

import { parseIpcUnit, unitFactorMm } from './ipcUnits';
import {
  computeIgnoredRanges as ignoredRanges,
  escapeXmlAttribute,
  forEachXmlTag,
  isOffsetIgnored as isIgnored,
  parseXmlAttrs,
  scanXmlAttrs,
} from './ipcXmlScanner';

const TAG_PATTERN = /<\/?(Package|Pin|Component|PinRef)\b[^>]*>/gi;

function parseAttrs(tagText: string): Attr[] {
  return scanXmlAttrs(tagText).map((attr) => ({
    name: attr.name,
    value: attr.value,
    nameStart: attr.nameStart,
    valueStart: attr.valueStart,
    valueEnd: attr.valueEnd,
  }));
}

function attrByName(attrs: readonly Attr[], name: string): Attr | null {
  return attrs.find((attr) => attr.name === name) ?? null;
}

function attrByLowerName(attrs: readonly Attr[], lowerName: string): Attr | null {
  return attrs.find((attr) => attr.name.toLowerCase() === lowerName) ?? null;
}

/**
 * Rewrite one attribute value inside a tag, adjusting insignificant
 * whitespace so the tag keeps its original length whenever possible.
 * Preserving length keeps reader line/byte positions valid against the
 * original document that diagnostics display.
 */
function replaceAttrValuePreservingLength(tagText: string, attr: Attr, value: string): string {
  const quote = tagText[attr.valueStart - 1] || '"';
  const escaped = escapeXmlAttribute(value, quote);
  let next =
    tagText.slice(0, attr.valueStart) + escaped + tagText.slice(attr.valueEnd);
  const delta = next.length - tagText.length;
  if (delta > 0) {
    // Remove up to `delta` spaces that separate attributes or precede `>`.
    let remove = delta;
    next = next.replace(/ {2,}/g, (spaces) => {
      if (remove <= 0) return spaces;
      const cut = Math.min(remove, spaces.length - 1);
      remove -= cut;
      return spaces.slice(cut);
    });
    if (remove > 0) {
      next = next.replace(/(\s+)(\/?>)$/, (_all, spaces: string, close: string) => {
        const cut = Math.min(remove, spaces.length);
        remove -= cut;
        return spaces.slice(cut) + close;
      });
    }
  } else if (delta < 0) {
    const pad = ' '.repeat(-delta);
    next = next.replace(/(\/?>)$/, `${pad}$1`);
  }
  return next;
}

/**
 * Compatibility normalization for exporter variations the WASM reader
 * does not accept:
 *
 * 1. `PinRef` element/attribute casing (`<pinref Pin="1" ComponentRef="R1"/>`).
 *    XML names are case-sensitive and the reader requires the canonical
 *    `PinRef` / `pin` / `componentRef` spellings.
 * 2. Package pins whose `name` is the pin identity referenced by `PinRef`
 *    while `number` is only a zero-based ordinal, e.g.
 *    `<Pin number="0" name="1"/> <Pin number="1" name="2"/>` referenced as
 *    `pin="1"` / `pin="2"`. The reader indexes package pins by `number`
 *    only, so pin "2" is reported unknown and pin "1" resolves to the
 *    second physical pin. When the referenced pin values match `name`
 *    better than `number`, `number` is rewritten to `name`.
 *
 * The scan is a single linear pass collecting only Package/Pin/Component/
 * PinRef tags. Documents needing no change are returned as-is.
 */
export interface Ipc2581CompatibilityOptions { pinRefCase?: boolean; ordinalPins?: boolean; drillPads?: boolean }

function unitMm(u: string | undefined, fallback: number): number {
  const upper = (u || '').trim().toUpperCase();
  if (upper === 'CM') return 10;
  if (upper === 'M') return 1000;
  if (!upper) return fallback;
  const parsed = parseIpcUnit(upper, 'MILLIMETER');
  if (parsed === 'MILLIMETER' && upper !== 'MM' && upper !== 'MILLIMETER' && upper !== 'MILLIMETRE') {
    return fallback;
  }
  return unitFactorMm(parsed);
}

/**
 * Some exporters (Cadence/Xpedition) write drill hits as <Pad> features on
 * DRILL layers instead of <Hole>. The converter only builds drill barrels
 * from Hole, so pads render as tiny dots. Rewrite those pads to Hole with
 * the primitive's diameter (converted to CadHeader units), preserving line
 * count for diagnostics.
 */
export function transformDrillPadsToHoles(xml: string): { xml: string; count: number; plated: number; nonPlated: number } {
  const drillLayers = new Set<string>();
  const rawPrims: Array<{ id: string; dia: number; dictUnit: number | null }> = [];
  let headerUnit: number | null = null;
  let currentDictUnit: number | null = null;
  let inDictStandard = false;
  let currentEntryStdId: string | null = null;
  let entryStdChildDepth = 0;
  let entryStdFirstChildSeen = false;
  let inDrillFeature = false;
  let drillFeatureStart = -1;
  const drillFeatureRanges: Array<[number, number]> = [];

  forEachXmlTag(xml, (token) => {
    // Length gate before toLowerCase: this handler only branches on
    // cadheader(9)/dictionarystandard(18)/layer(5)/entrystandard(13)/
    // layerfeature(12)/circle(6), and lowercasing an ASCII target name
    // preserves length, so any other length can never match (same
    // pre-filter as tokenStreamTagBlocks). Irrelevant tags still fall
    // through to the EntryStandard child-depth tracking below via the
    // '' sentinel. Saves ~11 ms on the 21 MB sample (405k tags), where
    // this scan is the largest remaining prepare cost; a shared
    // XmlTokenStream was measured slower than the whole prepare pass
    // (~310 ms to tokenize vs ~205 ms prepare), so it is not used here.
    const localName = token.localName;
    let low = '';
    switch (localName.length) {
      case 5:
      case 6:
      case 9:
      case 12:
      case 13:
      case 18:
        low = localName.toLowerCase();
        break;
      default:
        break;
    }
    if (!token.isClose) {
      if (low === 'cadheader') {
        if (headerUnit === null) {
          const a = parseXmlAttrs(token.rawAttrs);
          if (a.units) headerUnit = unitMm(a.units, 1);
        }
      } else if (low === 'dictionarystandard') {
        const a = parseXmlAttrs(token.rawAttrs);
        inDictStandard = !token.selfClosing;
        const parsed = a.units ? unitMm(a.units, Number.NaN) : Number.NaN;
        currentDictUnit = Number.isFinite(parsed) ? parsed : null;
      } else if (low === 'layer') {
        const a = parseXmlAttrs(token.rawAttrs);
        if ((a.layerFunction || '').toUpperCase() === 'DRILL' && a.name) {
          drillLayers.add(a.name);
        }
      } else if (low === 'entrystandard') {
        const a = parseXmlAttrs(token.rawAttrs);
        if (a.id && !token.selfClosing) {
          currentEntryStdId = a.id;
          entryStdChildDepth = 0;
          entryStdFirstChildSeen = false;
        } else {
          currentEntryStdId = null;
          entryStdChildDepth = 0;
          entryStdFirstChildSeen = false;
        }
      } else if (currentEntryStdId !== null) {
        // Only capture the immediate first direct <Circle> child of <EntryStandard>.
        // Nested <Circle> elements (e.g., inside <Thermal>, <Donut>, <Moire>, <Contour>)
        // or subsequent sibling shapes must not overwrite the primitive diameter.
        if (entryStdChildDepth === 0 && !entryStdFirstChildSeen && low === 'circle') {
          const a = parseXmlAttrs(token.rawAttrs);
          const dia = parseFloat(a.diameter || '');
          if (Number.isFinite(dia) && dia > 0) {
            rawPrims.push({
              id: currentEntryStdId,
              dia,
              dictUnit: inDictStandard ? currentDictUnit : null,
            });
          }
        }
        if (entryStdChildDepth === 0) entryStdFirstChildSeen = true;
        if (!token.selfClosing) entryStdChildDepth++;
      } else if (low === 'layerfeature') {
        const a = parseXmlAttrs(token.rawAttrs);
        if (a.layerRef && drillLayers.has(a.layerRef) && !token.selfClosing) {
          inDrillFeature = true;
          drillFeatureStart = token.start;
        }
      }
    } else if (low === 'entrystandard') {
      currentEntryStdId = null;
      entryStdChildDepth = 0;
      entryStdFirstChildSeen = false;
    } else if (currentEntryStdId !== null) {
      if (entryStdChildDepth > 0) entryStdChildDepth--;
    } else if (low === 'dictionarystandard') {
      inDictStandard = false;
      currentDictUnit = null;
    } else if (low === 'layerfeature' && inDrillFeature && drillFeatureStart >= 0) {
      drillFeatureRanges.push([drillFeatureStart, token.start]);
      inDrillFeature = false;
      drillFeatureStart = -1;
    }
  });

  if (drillLayers.size === 0 || drillFeatureRanges.length === 0) {
    return { xml, count: 0, plated: 0, nonPlated: 0 };
  }

  // Resolve headerUnit after the full pass so <DictionaryStandard> appearing
  // before <CadHeader> is converted against the actual header unit.
  const resolvedHeaderUnit = headerUnit ?? 1;
  const primDia = new Map<string, number>();
  for (const p of rawPrims) {
    const resolvedDictUnit = p.dictUnit ?? resolvedHeaderUnit;
    primDia.set(p.id, (p.dia * resolvedDictUnit) / resolvedHeaderUnit);
  }

  let count = 0;
  let plated = 0;
  let nonPlated = 0;
  let out = '';
  let cursor = 0;
  for (const [sectionStart, sectionEnd] of drillFeatureRanges) {
    const section = xml.slice(sectionStart, sectionEnd);
    if (!section.includes('<Pad')) continue;
    const replaced = section.replace(/<Pad\b[^>]*>([\s\S]*?)<\/Pad>/gi, (whole, inner: string, offset: number, full: string) => {
      const locXY = /<Location\b[^>]*\bx\s*=\s*(["'])([\d.eE+-]+)\1[^>]*\by\s*=\s*(["'])([\d.eE+-]+)\3/i.exec(inner);
      const locYX = locXY ? null : /<Location\b[^>]*\by\s*=\s*(["'])([\d.eE+-]+)\1[^>]*\bx\s*=\s*(["'])([\d.eE+-]+)\3/i.exec(inner);
      const x = locXY ? locXY[2] : locYX?.[4];
      const y = locXY ? locXY[4] : locYX?.[2];
      const prim = /<StandardPrimitiveRef\b[^>]*\bid\s*=\s*(["'])([^"']+)\1/i.exec(inner)?.[2];
      const dia = prim ? primDia.get(prim) : undefined;
      if (!x || !y || !dia) return whole;
      count += 1;
      // Plating from enclosing Set: .drill="non_plated" / .tooling_hole
      // marks NPTH; .drill="via" (or unknown) stays plated.
      const setStart = full.lastIndexOf('<Set', offset);
      const setContext = setStart >= 0 ? full.slice(setStart, offset) : '';
      const drillValue = /name\s*=\s*(["'])\.drill\1[^>]*value\s*=\s*(["'])([^"']+)\2/i.exec(setContext)?.[3]?.toLowerCase();
      const tooling = /name\s*=\s*(["'])\.tooling_hole\1[^>]*value\s*=\s*(["'])true\2/i.test(setContext);
      const isNonPlated = drillValue === 'non_plated' || drillValue === 'nonplated' || tooling;
      if (isNonPlated) nonPlated += 1; else plated += 1;
      // plusTol/minusTol are required by the converter reader; omitting
      // them fails the whole conversion.
      const hole = `<Hole name="drill${count}" diameter="${dia}" platingStatus="${isNonPlated ? 'NONPLATED' : 'VIA'}" plusTol="0" minusTol="0" x="${x}" y="${y}"/>`;
      const newlines = (whole.match(/\n/g) || []).length;
      return hole + '\n'.repeat(newlines);
    });
    out += xml.slice(cursor, sectionStart) + replaced;
    cursor = sectionEnd;
  }
  if (count === 0) return { xml, count: 0, plated: 0, nonPlated: 0 };
  out += xml.slice(cursor);
  return { xml: out, count, plated, nonPlated };
}

export function normalizeIpc2581Compatibility(inputXml: string, options: Ipc2581CompatibilityOptions = {}): Ipc2581CompatibilityResult {
  const drill = options.drillPads === false
    ? { xml: inputXml, count: 0, plated: 0, nonPlated: 0 }
    : transformDrillPadsToHoles(inputXml);
  const xml = drill.xml;
  const unchanged: Ipc2581CompatibilityResult = {
    xml,
    changed: drill.count > 0,
    pinRefCaseNormalizations: 0,
    ordinalPinPackages: 0,
    ordinalPinsNormalized: 0,
    drillPadsRewritten: drill.count,
    drillPlated: drill.plated,
    drillNonPlated: drill.nonPlated,
  };
  if (!xml.includes('<')) return unchanged;

  const ignored = ignoredRanges(xml);
  const edits: Edit[] = [];
  let pinRefCaseNormalizations = 0;

  const packages = new Map<string, PackageInfo>();
  const componentPackage = new Map<string, string>();
  const referencedPinsByPackage = new Map<string, string[]>();
  const pinRefs: Array<{ componentRef: string | null; pin: string | null }> = [];
  let currentPackage: PackageInfo | null = null;

  TAG_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TAG_PATTERN.exec(xml)) !== null) {
    const tagText = match[0];
    const tagStart = match.index;
    if (ignored.length > 0 && isIgnored(tagStart, ignored)) continue;
    const rawName = match[1];
    const lowerName = rawName.toLowerCase();
    const isClose = tagText.startsWith('</');
    const isSelfClosing = tagText.endsWith('/>');

    if (lowerName === 'package') {
      if (isClose) {
        currentPackage = null;
      } else {
        const attrs = parseAttrs(tagText);
        const name = attrByName(attrs, 'name')?.value ?? '';
        currentPackage = { name, pins: [] };
        if (name && !packages.has(name)) packages.set(name, currentPackage);
        if (isSelfClosing) currentPackage = null;
      }
      continue;
    }
    if (isClose) {
      if (lowerName === 'pinref' && rawName !== 'PinRef' && options.pinRefCase !== false) {
        edits.push({
          start: tagStart,
          end: tagStart + tagText.length,
          text: `</PinRef${tagText.slice(2 + rawName.length)}`,
        });
      }
      continue;
    }

    if (lowerName === 'pin') {
      if (currentPackage && rawName === 'Pin') {
        const attrs = parseAttrs(tagText);
        currentPackage.pins.push({
          name: attrByName(attrs, 'name')?.value ?? null,
          number: attrByName(attrs, 'number')?.value ?? null,
          tagStart,
          tagText,
          numberAttr: attrByName(attrs, 'number'),
        });
      }
      continue;
    }

    if (lowerName === 'component') {
      if (rawName === 'Component') {
        const attrs = parseAttrs(tagText);
        const refDes = attrByName(attrs, 'refDes')?.value;
        const packageRef = attrByName(attrs, 'packageRef')?.value;
        if (refDes && packageRef) componentPackage.set(refDes, packageRef);
      }
      continue;
    }

    // PinRef, in any casing.
    const attrs = parseAttrs(tagText);
    const pinAttr = attrByLowerName(attrs, 'pin');
    const componentAttr = attrByLowerName(attrs, 'componentref');
    pinRefs.push({
      componentRef: componentAttr?.value ?? null,
      pin: pinAttr?.value ?? null,
    });

    let normalizedTag = tagText;
    let tagChanged = false;
    if (rawName !== 'PinRef') {
      normalizedTag = `<PinRef${normalizedTag.slice(1 + rawName.length)}`;
      tagChanged = true;
    }
    // Rename attributes right-to-left so earlier offsets stay valid.
    const renames: Array<{ attr: Attr; canonical: string }> = [];
    if (pinAttr && pinAttr.name !== 'pin') renames.push({ attr: pinAttr, canonical: 'pin' });
    if (componentAttr && componentAttr.name !== 'componentRef') {
      renames.push({ attr: componentAttr, canonical: 'componentRef' });
    }
    renames.sort((a, b) => b.attr.nameStart - a.attr.nameStart);
    for (const { attr, canonical } of renames) {
      normalizedTag =
        normalizedTag.slice(0, attr.nameStart) +
        canonical +
        normalizedTag.slice(attr.nameStart + attr.name.length);
      tagChanged = true;
    }
    if (tagChanged) {
      pinRefCaseNormalizations += 1;
      if (options.pinRefCase !== false) edits.push({ start: tagStart, end: tagStart + tagText.length, text: normalizedTag });
    }
  }

  for (const pinRef of pinRefs) {
    if (!pinRef.componentRef || pinRef.pin === null) continue;
    const packageName = componentPackage.get(pinRef.componentRef);
    if (!packageName) continue;
    const list = referencedPinsByPackage.get(packageName);
    if (list) list.push(pinRef.pin);
    else referencedPinsByPackage.set(packageName, [pinRef.pin]);
  }

  let ordinalPinPackages = 0;
  let ordinalPinsNormalized = 0;
  for (const pkg of options.ordinalPins === false ? [] : packages.values()) {
    if (pkg.pins.length === 0) continue;
    if (pkg.pins.some((pin) => !pin.name || pin.number === null || !pin.numberAttr)) continue;
    const names = pkg.pins.map((pin) => pin.name as string);
    if (new Set(names).size !== names.length) continue;
    if (pkg.pins.every((pin) => pin.name === pin.number)) continue;

    const referenced = referencedPinsByPackage.get(pkg.name);
    if (!referenced || referenced.length === 0) continue;
    const nameSet = new Set(names);
    const numberSet = new Set(pkg.pins.map((pin) => pin.number as string));
    let nameMatches = 0;
    let numberMatches = 0;
    for (const value of referenced) {
      if (nameSet.has(value)) nameMatches += 1;
      if (numberSet.has(value)) numberMatches += 1;
    }
    // Only rewrite when PinRefs clearly address pins by `name`. A package
    // genuinely numbered 0/1 and referenced that way keeps its numbers.
    if (nameMatches === 0 || nameMatches <= numberMatches) continue;

    ordinalPinPackages += 1;
    for (const pin of pkg.pins) {
      if (pin.name === pin.number || !pin.numberAttr) continue;
      const nextTag = replaceAttrValuePreservingLength(pin.tagText, pin.numberAttr, pin.name as string);
      edits.push({
        start: pin.tagStart,
        end: pin.tagStart + pin.tagText.length,
        text: nextTag,
      });
      ordinalPinsNormalized += 1;
    }
  }

  if (edits.length === 0) return unchanged;
  edits.sort((a, b) => a.start - b.start);
  const parts: string[] = [];
  let cursor = 0;
  for (const edit of edits) {
    parts.push(xml.slice(cursor, edit.start), edit.text);
    cursor = edit.end;
  }
  parts.push(xml.slice(cursor));
  return {
    xml: parts.join(''),
    changed: true,
    pinRefCaseNormalizations,
    ordinalPinPackages,
    ordinalPinsNormalized,
    drillPadsRewritten: drill.count,
    drillPlated: drill.plated,
    drillNonPlated: drill.nonPlated,
  };
}
