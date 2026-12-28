export interface Ipc2581CompatibilityResult {
  xml: string;
  changed: boolean;
  pinRefCaseNormalizations: number;
  ordinalPinPackages: number;
  ordinalPinsNormalized: number;
  drillPadsRewritten: number;
  drillPlated: number;
  drillNonPlated: number;
  drillPrimitiveRefsUnresolved: number;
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
  if (!upper) return fallback;
  const parsed = parseIpcUnit(upper, 'MILLIMETER');
  if (parsed === 'MILLIMETER' && !['MM','MILLIMETER','MILLIMETRE'].includes(upper)) return fallback;
  return unitFactorMm(parsed);
}

/**
 * Some exporters (Cadence/Xpedition) write drill hits as <Pad> features on
 * DRILL layers instead of <Hole>. The converter only builds drill barrels
 * from Hole, so pads render as tiny dots. Rewrite those pads to Hole with
 * the primitive's diameter (converted to CadHeader units), preserving line
 * count for diagnostics.
 */
export function transformDrillPadsToHoles(xml: string): {
  xml: string;
  count: number;
  plated: number;
  nonPlated: number;
  unresolvedPrimitiveRefs: number;
} {
  const drillLayers = new Set<string>();
  type PrimitiveNamespace = 'std' | 'user';
  const rawPrims: Array<{
    id: string;
    dia: number;
    dictUnit: number | null;
    namespace: PrimitiveNamespace;
  }> = [];
  let headerUnit: number | null = null;
  // Dictionary and entry frames are stacks, not scalars: a nested or
  // mismatched dictionary/entry close must not wipe an outer frame's
  // unit or namespace. Standard and User primitives are separate
  // namespaces even when they reuse the same id.
  interface DictionaryFrame {
    kind: 'standard' | 'user';
    unit: number | null;
    /** This dictionary opened inside an entry, so closing it also
     *  closes that entry-child depth increment. */
    nestedInEntry: boolean;
  }
  interface EntryFrame {
    id: string | null;
    namespace: PrimitiveNamespace;
    dictUnit: number | null;
    childDepth: number;
    firstChildSeen: boolean;
    nestedInEntry: boolean;
  }
  const dictionaryStack: DictionaryFrame[] = [];
  const entryStack: EntryFrame[] = [];
  const layerFeatureStack: Array<{ ref: string; start: number }> = [];
  const layerFeatureRanges: Array<{ ref: string; start: number; end: number }> = [];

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
      case 4:
      case 5:
      case 6:
      case 7:
      case 8:
      case 9:
      case 10:
      case 12:
      case 13:
      case 14:
      case 18:
        low = localName.toLowerCase();
        break;
      default:
        break;
    }
    const topEntry = entryStack[entryStack.length - 1];
    const markEntryChild = (selfClosing: boolean): boolean => {
      if (!topEntry) return false;
      if (topEntry.childDepth === 0) topEntry.firstChildSeen = true;
      if (!selfClosing) topEntry.childDepth++;
      return !selfClosing;
    };
    if (!token.isClose) {
      if (low === 'cadheader') {
        if (headerUnit === null) {
          const a = parseXmlAttrs(token.rawAttrs);
          if (a.units) headerUnit = unitMm(a.units, 1);
        }
      } else if (low === 'dictionarystandard' || low === 'dictionaryuser') {
        const nestedInEntry = markEntryChild(token.selfClosing);
        if (!token.selfClosing) {
          const a = parseXmlAttrs(token.rawAttrs);
          const parsed = a.units ? unitMm(a.units, Number.NaN) : Number.NaN;
          dictionaryStack.push({
            kind: low === 'dictionarystandard' ? 'standard' : 'user',
            unit: Number.isFinite(parsed) ? parsed : null,
            nestedInEntry,
          });
        }
      } else if (low === 'layer') {
        const a = parseXmlAttrs(token.rawAttrs);
        if ((a.layerFunction || '').toUpperCase() === 'DRILL' && a.name) {
          drillLayers.add(a.name);
        }
      } else if (low === 'entrystandard' || low === 'entryuser') {
        const nestedInEntry = markEntryChild(token.selfClosing);
        if (!token.selfClosing) {
          const a = parseXmlAttrs(token.rawAttrs);
          entryStack.push({
            id: a.id || null,
            namespace: low === 'entrystandard' ? 'std' : 'user',
            dictUnit: dictionaryStack[dictionaryStack.length - 1]?.unit ?? null,
            childDepth: 0,
            firstChildSeen: false,
            nestedInEntry,
          });
        }
      } else if (topEntry) {
        // Only capture the immediate first direct shape child of an entry.
        // Nested shapes (e.g., inside <Thermal>, <Donut>, <Moire>, <Contour>)
        // or subsequent sibling shapes must not overwrite the primitive diameter.
        if (topEntry.id !== null && topEntry.childDepth === 0 && !topEntry.firstChildSeen &&
            ['circle','oval','rect','rectcenter','rectround','rectcham','donut'].includes(low)) {
          const a = parseXmlAttrs(token.rawAttrs);
          // Drill diameter: circle/donut-inner directly; oval/rect drill
          // hits are slots whose drilled width is the minor dimension.
          const dia = low === 'donut'
            ? parseFloat(a.innerDiameter || '')
            : a.diameter ? parseFloat(a.diameter)
            : Math.min(parseFloat(a.width || ''), parseFloat(a.height || ''));
          if (Number.isFinite(dia) && dia > 0) {
            rawPrims.push({
              id: topEntry.id,
              dia,
              dictUnit: topEntry.dictUnit,
              namespace: topEntry.namespace,
            });
          }
        }
        markEntryChild(token.selfClosing);
      } else if (low === 'layerfeature' && !token.selfClosing) {
        // Record every LayerFeature; drill layers may be declared after
        // the Step that uses them, so filtering happens after the pass.
        const a = parseXmlAttrs(token.rawAttrs);
        layerFeatureStack.push({ ref: a.layerRef ?? '', start: token.start });
      }
    } else if (low === 'entrystandard' || low === 'entryuser') {
      const namespace: PrimitiveNamespace = low === 'entrystandard' ? 'std' : 'user';
      // Close only the top frame, and only when its namespace matches.
      // A mismatched close (e.g. </EntryStandard> while an EntryUser is
      // innermost) is ignored outright: splicing down to the matching
      // outer frame would also discard the unrelated inner entry, whose
      // shape child may not have been seen yet.
      if (topEntry && topEntry.namespace === namespace) {
        entryStack.pop();
        const parent = entryStack[entryStack.length - 1];
        if (parent && topEntry.nestedInEntry && parent.childDepth > 0) {
          parent.childDepth--;
        }
      }
    } else if (low === 'dictionarystandard' || low === 'dictionaryuser') {
      const kind = low === 'dictionarystandard' ? 'standard' : 'user';
      // Same top-frame rule as entries: a mismatched dictionary close
      // (e.g. </DictionaryStandard> while DictionaryUser is innermost)
      // is ignored, never spliced, so the inner dictionary's unit stays
      // active for the entries that follow it.
      const topDictionary = dictionaryStack[dictionaryStack.length - 1];
      if (topDictionary && topDictionary.kind === kind) {
        dictionaryStack.pop();
        if (topEntry && topDictionary.nestedInEntry && topEntry.childDepth > 0) {
          topEntry.childDepth--;
        }
      }
    } else if (topEntry && topEntry.childDepth > 0) {
      topEntry.childDepth--;
    } else if (low === 'layerfeature') {
      const open = layerFeatureStack.pop();
      if (open) layerFeatureRanges.push({ ref: open.ref, start: open.start, end: token.start });
    }
  });

  const drillFeatureRanges = layerFeatureRanges
    .filter((r) => drillLayers.has(r.ref))
    .sort((a, b) => a.start - b.start)
    .map((r): [number, number] => [r.start, r.end]);
  if (drillLayers.size === 0 || drillFeatureRanges.length === 0) {
    return { xml, count: 0, plated: 0, nonPlated: 0, unresolvedPrimitiveRefs: 0 };
  }

  // Resolve headerUnit after the full pass so <DictionaryStandard> appearing
  // before <CadHeader> is converted against the actual header unit.
  const resolvedHeaderUnit = headerUnit ?? 1;
  const stdPrimDia = new Map<string, number>();
  const userPrimDia = new Map<string, number>();
  for (const p of rawPrims) {
    const resolvedDictUnit = p.dictUnit ?? resolvedHeaderUnit;
    const dia = (p.dia * resolvedDictUnit) / resolvedHeaderUnit;
    if (p.namespace === 'std') stdPrimDia.set(p.id, dia);
    else userPrimDia.set(p.id, dia);
  }

  let count = 0;
  let unresolvedPrimitiveRefs = 0;
  let plated = 0;
  let nonPlated = 0;
  let out = '';
  let cursor = 0;
  const validCoord = (v: string | undefined): v is string =>
    v !== undefined && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(v.trim()) &&
    Number.isFinite(Number(v));
  interface SetFrame { attrs: Record<string, string>; nonstd: Record<string, string> }
  for (const [sectionStart, sectionEnd] of drillFeatureRanges) {
    const section = xml.slice(sectionStart, sectionEnd);
    if (!/<(?:[\w.-]+:)?Pad\b/i.test(section)) continue;
    // Pass 1 (linear): collect Set frames in document order with their
    // NonstandardAttributes wherever they sit inside the Set (before or
    // after the pads they describe). Pads in comments/CDATA never tokenize.
    const rootFrame: SetFrame = { attrs: {}, nonstd: {} };
    const setFrames: SetFrame[] = [];
    {
      const stack: SetFrame[] = [rootFrame];
      let padDepth = 0;
      forEachXmlTag(section, (token) => {
        const low = token.localName.toLowerCase();
        if (low === 'pad') {
          if (token.isClose) padDepth = Math.max(0, padDepth - 1);
          else if (!token.selfClosing) padDepth++;
          return;
        }
        if (padDepth > 0) return;
        if (low === 'set') {
          if (token.isClose) { if (stack.length > 1) stack.pop(); }
          else if (!token.selfClosing) {
            const frame: SetFrame = { attrs: { ...parseXmlAttrs(token.rawAttrs) }, nonstd: {} };
            setFrames.push(frame);
            stack.push(frame);
          }
        } else if (low === 'nonstandardattribute' && !token.isClose) {
          const na = parseXmlAttrs(token.rawAttrs);
          if (na.name) stack[stack.length - 1].nonstd[na.name.toLowerCase()] = na.value ?? '';
        }
      });
    }
    // Pass 2 (linear): walk tokens once, maintaining the Set stack
    // incrementally instead of rescanning the section prefix per pad.
    let replaced = '';
    let sectionCursor = 0;
    let frameIdx = 0;
    const frameStack: SetFrame[] = [rootFrame];
    let padStart = -1;
    let padInnerStart = -1;
    let padAttrs: Record<string, string> = {};
    let padFrames: SetFrame[] = [];
    const finishPad = (padEnd: number, innerRaw: string) => {
      const whole = section.slice(padStart, padEnd);
      const pa = padAttrs;
      const attrCI = (attrs: Record<string, string>, name: string): string | undefined => {
        const lower = name.toLowerCase();
        for (const [key, value] of Object.entries(attrs)) {
          if (key.toLowerCase() === lower) return value;
        }
        return undefined;
      };
      // Scan the pad interior with the XML scanner, not regexes: a
      // quoted '>' inside an attribute cannot truncate a tag, and
      // comment/CDATA look-alikes never tokenize. Token offsets are
      // inner-relative and are not used; only names/attrs are read.
      let locationAttrs: Record<string, string> | null = null;
      let childRef: { namespace: PrimitiveNamespace; id: string | undefined } | null = null;
      let shapeAttrs: Record<string, string> | null = null;
      let shapeName = '';
      const innerNonstd: Array<Record<string, string>> = [];
      forEachXmlTag(innerRaw, (token) => {
        if (token.isClose) return;
        const low = token.localName.toLowerCase();
        if (low === 'location' && locationAttrs === null) {
          locationAttrs = parseXmlAttrs(token.rawAttrs);
        } else if ((low === 'standardprimitiveref' || low === 'userprimitiveref') && childRef === null) {
          childRef = {
            namespace: low === 'standardprimitiveref' ? 'std' : 'user',
            id: attrCI(parseXmlAttrs(token.rawAttrs), 'id'),
          };
        } else if (shapeAttrs === null &&
            ['circle','oval','rect','rectcenter','rectround','rectcham','donut'].includes(low)) {
          shapeName = low;
          shapeAttrs = parseXmlAttrs(token.rawAttrs);
        } else if (low === 'nonstandardattribute') {
          innerNonstd.push(parseXmlAttrs(token.rawAttrs));
        }
      });
      const la = locationAttrs ?? {};
      const x = attrCI(la, 'x') ?? pa.x;
      const y = attrCI(la, 'y') ?? pa.y;
      // Strict namespace separation: a Standard ref only ever resolves
      // in DictionaryStandard entries and a User ref only in
      // DictionaryUser entries. No cross-namespace fallback, and an
      // unresolved ref leaves the pad untouched rather than guessing
      // from an inline shape.
      const attrRef = pa.standardPrimitiveRef !== undefined
        ? { namespace: 'std' as const, id: pa.standardPrimitiveRef }
        : pa.userPrimitiveRef !== undefined
          ? { namespace: 'user' as const, id: pa.userPrimitiveRef }
          : null;
      const ref = childRef ?? attrRef;
      let dia: number | undefined;
      if (ref) {
        dia = ref.id
          ? (ref.namespace === 'std' ? stdPrimDia : userPrimDia).get(ref.id)
          : undefined;
        if (!dia) {
          if (validCoord(x) && validCoord(y)) unresolvedPrimitiveRefs += 1;
          return;
        }
      } else if (shapeAttrs) {
        const sa: Record<string, string> = shapeAttrs;
        const d = shapeName === 'donut'
          ? parseFloat(sa.innerDiameter || '')
          : sa.diameter ? parseFloat(sa.diameter)
          : Math.min(parseFloat(sa.width || ''), parseFloat(sa.height || ''));
        if (Number.isFinite(d) && d > 0) dia = d;
      }
      if (!validCoord(x) || !validCoord(y) || !dia) return;
      count += 1;
      const ctx: Record<string, string> = {};
      for (const frame of padFrames) {
        Object.assign(ctx, frame.attrs, frame.nonstd);
      }
      // NPTH markers may also ride on the Pad itself or as a child
      // NonstandardAttribute inside the Pad.
      for (const na of innerNonstd) {
        if (na.name) ctx[na.name.toLowerCase()] = na.value ?? '';
      }
      const norm = (v: string | undefined) => (v || '').toLowerCase().replace(/[-_\s]/g, '');
      const drillValue = norm(ctx['.drill'] ?? ctx.drill ?? pa['.drill'] ?? pa.drill ??
        pa.platingStatus ?? ctx.platingStatus);
      const tooling = ['true', '1', 'yes'].includes(
        norm(ctx['.tooling_hole'] ?? ctx['.toolinghole'] ?? pa['.tooling_hole'] ?? pa['.toolinghole']));
      const isNonPlated = tooling ||
        ['nonplated', 'npth', 'unplated', 'notplated', 'tooling', 'toolinghole'].includes(drillValue);
      if (isNonPlated) nonPlated += 1; else plated += 1;
      const hole = `<Hole name="drill${count}" diameter="${dia}" platingStatus="${isNonPlated ? 'NONPLATED' : 'VIA'}" plusTol="0" minusTol="0" x="${x.trim()}" y="${y.trim()}"/>`;
      const newlines = (whole.match(/\n/g) || []).length;
      replaced += section.slice(sectionCursor, padStart) + hole + '\n'.repeat(newlines);
      sectionCursor = padEnd;
    };
    forEachXmlTag(section, (token) => {
      const low = token.localName.toLowerCase();
      if (padStart >= 0) {
        if (low === 'pad' && token.isClose) {
          const innerRaw = section.slice(padInnerStart, token.start);
          finishPad(token.end, innerRaw);
          padStart = -1;
        }
        return;
      }
      if (low === 'set') {
        if (token.isClose) { if (frameStack.length > 1) frameStack.pop(); }
        else if (!token.selfClosing) frameStack.push(setFrames[frameIdx++]);
      } else if (low === 'pad' && !token.isClose) {
        padStart = token.start;
        padInnerStart = token.end;
        padAttrs = parseXmlAttrs(token.rawAttrs);
        padFrames = [...frameStack];
        if (token.selfClosing) {
          finishPad(token.end, '');
          padStart = -1;
        }
      }
    });
    replaced += section.slice(sectionCursor);
    out += xml.slice(cursor, sectionStart) + replaced;
    cursor = sectionEnd;
  }
  if (count === 0) return { xml, count: 0, plated: 0, nonPlated: 0, unresolvedPrimitiveRefs };
  out += xml.slice(cursor);
  return { xml: out, count, plated, nonPlated, unresolvedPrimitiveRefs };
}

export function normalizeIpc2581Compatibility(inputXml: string, options: Ipc2581CompatibilityOptions = {}): Ipc2581CompatibilityResult {
  const drill = options.drillPads === false
    ? { xml: inputXml, count: 0, plated: 0, nonPlated: 0, unresolvedPrimitiveRefs: 0 }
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
    drillPrimitiveRefsUnresolved: drill.unresolvedPrimitiveRefs,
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
    drillPrimitiveRefsUnresolved: drill.unresolvedPrimitiveRefs,
  };
}
