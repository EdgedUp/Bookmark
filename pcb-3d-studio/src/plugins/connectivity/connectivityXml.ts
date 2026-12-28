/**
 * IPC-2581 XML connectivity extraction (pin refs, components, packages,
 * layers, via counts, and per-net layer membership).
 *
 * Extracted verbatim from connectivity.ts so the core graph builder and
 * physical analyzer stay smaller and easier to navigate.
 */
import {
  createXmlTokenStream, decodeXmlEntities, type XmlTokenStream,
} from '../../core/ipcXmlScanner';
import {
  reachableStepIndices,
  selectPrimaryStepIndex,
  type IpcStepInfo,
} from '../../core/ipcStepSelection';

/* --------------------------------------------------------- XML extraction */

export interface XmlPinRef { componentRef: string; pin: string; netName: string }
export interface XmlComponent { refDes: string; part: string; packageRef: string; layerRef: string }
export interface XmlPackage { name: string; pins: Array<{ number: string; name: string; type: string }> }
export interface XmlLayer { name: string; layerFunction: string; side: string }

export interface XmlConnectivity {
  /** net name -> pin refs declared under <Net>/<LogicalNet> */
  netPinRefs: Map<string, XmlPinRef[]>;
  allPinRefs: XmlPinRef[];
  components: XmlComponent[];
  packages: XmlPackage[];
  layers: XmlLayer[];
  /** net name -> padstack/hole (via-ish) count */
  viaCountByNet: Map<string, number>;
  /** net name -> set/layerfeature layers it appears on */
  layersByNet: Map<string, Set<string>>;
}

function parseAttrsLoose(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  // Decode entities so net/refdes names match the geometry parser's decoded
  // names (`BUS&lt;1&gt;` here vs `BUS<1>` there otherwise split one net
  // into two phantom nets).
  while ((m = re.exec(raw)) !== null) attrs[m[1].toLowerCase()] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  return attrs;
}

/**
 * Size cap for building a raw {@link XmlTokenStream} inside
 * {@link parseIpcConnectivityXml} when the caller did not supply one
 * (step 7e, mirroring conformance step 7d). Measured on
 * testcase10-RevC-Full.xml (21M chars, 405k tokens), interleaved A/B:
 * legacy regex scan median ~308ms, tokenize+walk ~399ms, prebuilt-stream
 * walk ~152ms. Tokenizing a large document solely for connectivity is
 * a regression; a shared stream walk halves the scan. Below this cap the
 * absolute tokenization cost is bounded and the quote/comment-safe
 * token walk is used. Above it, string-only callers keep the legacy
 * scan exactly; callers holding a raw-bound stream may pass it at any
 * size.
 */
export const CONNECTIVITY_RAW_STREAM_MAX_CHARS = 1_000_000;

const CONNECTIVITY_XML_TAGS = new Set([
  'net', 'logicalnet', 'pinref', 'component', 'package', 'pin', 'layer',
  'layerfeature', 'set', 'padstack', 'hole', 'layerhole',
  'content', 'stepref', 'step', 'steprepeat', 'profile',
]);

/**
 * Defensive scan of IPC-2581 XML for connectivity facts. Hybrid step 7e:
 * a supplied raw-bound {@link XmlTokenStream} (any size), or a stream
 * built here under {@link CONNECTIVITY_RAW_STREAM_MAX_CHARS}, feeds the
 * token walk; large string-only documents keep the legacy regex scan
 * (comments/CDATA/PIs stripped first) byte-for-byte. Stream-only
 * deltas, all improvements and pinned in tests: `>` inside a quoted
 * attribute value does not truncate the tag, fake tags inside DOCTYPE
 * subsets / unterminated comments do not match, and `<x / >` counts as
 * self-closing. Normal documents produce identical results on both
 * paths (corpus + sample deep-equal). A stream bound to a different
 * string (e.g. the pipeline's rewritten effective XML) is ignored,
 * never trusted.
 */
export function parseIpcConnectivityXml(
  xml: string,
  rawTokenStream?: XmlTokenStream | null,
): XmlConnectivity {
  const rawStream: XmlTokenStream | null =
    rawTokenStream && rawTokenStream.xml === xml
      ? rawTokenStream
      : xml.length <= CONNECTIVITY_RAW_STREAM_MAX_CHARS
        ? createXmlTokenStream(xml)
        : null;
  const out: XmlConnectivity = {
    netPinRefs: new Map(), allPinRefs: [], components: [], packages: [],
    layers: [], viaCountByNet: new Map(), layersByNet: new Map(),
  };
  // Step-scoped facts are bucketed per Step (plus an implicit bucket
  // outside any Step) and merged at the end for the selected Step and
  // the Steps it transitively StepRepeats — the same selection the
  // geometry parser uses (ipcStepSelection), so an unrelated Step's
  // nets/components never leak in. Packages/layers stay global.
  interface FactBucket {
    netPinRefs: Map<string, XmlPinRef[]>;
    allPinRefs: XmlPinRef[];
    components: XmlComponent[];
    viaCountByNet: Map<string, number>;
    layersByNet: Map<string, Set<string>>;
  }
  const newFactBucket = (): FactBucket => ({
    netPinRefs: new Map(), allPinRefs: [], components: [],
    viaCountByNet: new Map(), layersByNet: new Map(),
  });
  const implicitBucket = newFactBucket();
  const stepBuckets: FactBucket[] = [];
  const stepInfos: Array<IpcStepInfo & { stepRepeatRefs: string[] }> = [];
  const stepStack: number[] = [];
  const contentStepRefs: string[] = [];
  let contentDepth = 0;
  const bucket = (): FactBucket =>
    stepStack.length > 0 ? stepBuckets[stepStack[stepStack.length - 1]] : implicitBucket;
  const stack: string[] = [];
  let currentNet = '';
  let currentPackage: XmlPackage | null = null;
  let layerFeature = '';
  let setNet = '';
  let padStackNet: string | null = null;

  const noteLayer = (net: string, layer: string) => {
    if (!net || !layer) return;
    const layersByNet = bucket().layersByNet;
    let s = layersByNet.get(net);
    if (!s) { s = new Set(); layersByNet.set(net, s); }
    s.add(layer);
  };

  const processTag = (
    closing: boolean,
    name: string,
    selfClosing: boolean,
    rawAttrs: string,
  ): void => {
    if (closing) {
      if (name === 'content') contentDepth = Math.max(0, contentDepth - 1);
      else if (name === 'step') {
        stepStack.pop();
        currentNet = ''; layerFeature = ''; setNet = ''; padStackNet = null;
      }
      else if (name === 'net' || name === 'logicalnet') currentNet = '';
      else if (name === 'package' && currentPackage) { out.packages.push(currentPackage); currentPackage = null; }
      else if (name === 'layerfeature') { layerFeature = ''; setNet = ''; }
      else if (name === 'set') setNet = '';
      else if (name === 'padstack') padStackNet = null;
      const idx = stack.lastIndexOf(name);
      if (idx >= 0) stack.length = idx;
      return;
    }
    // Only relevant tags need attribute parsing; on via-heavy boards most
    // tokens are Pad/Polyline/etc. whose attrs this scan never reads.
    const a = CONNECTIVITY_XML_TAGS.has(name) ? parseAttrsLoose(rawAttrs) : {};
    switch (name) {
      case 'content':
        contentDepth++;
        break;
      case 'stepref': {
        const ref = a.name ?? a.stepref ?? a.ref ?? '';
        if (ref && contentDepth > 0) contentStepRefs.push(ref);
        if (ref && stack[stack.length - 1] === 'steprepeat' && stepStack.length > 0) {
          stepInfos[stepStack[stepStack.length - 1]].stepRepeatRefs.push(ref);
        }
        break;
      }
      case 'step': {
        const idx = stepBuckets.length;
        stepBuckets.push(newFactBucket());
        stepInfos.push({
          name: a.name ?? `step-${idx + 1}`,
          type: a.type || undefined,
          hasProfile: false,
          componentCount: 0,
          featureCount: 0,
          stepRepeatRefs: [],
        });
        stepStack.push(idx);
        currentNet = ''; layerFeature = ''; setNet = ''; padStackNet = null;
        break;
      }
      case 'steprepeat': {
        if (stepStack.length > 0) {
          const info = stepInfos[stepStack[stepStack.length - 1]];
          info.featureCount = (info.featureCount ?? 0) + 1;
          const ref = a.stepref ?? a.name ?? a.ref ?? a.stepname ?? '';
          if (ref) info.stepRepeatRefs.push(ref);
        }
        break;
      }
      case 'profile':
        if (stepStack.length > 0) {
          const info = stepInfos[stepStack[stepStack.length - 1]];
          info.hasProfile = true;
          info.featureCount = (info.featureCount ?? 0) + 1;
        }
        break;
      case 'net':
      case 'logicalnet': {
        currentNet = a.name ?? '';
        const netPinRefs = bucket().netPinRefs;
        if (currentNet && !netPinRefs.has(currentNet)) netPinRefs.set(currentNet, []);
        break;
      }
      case 'pinref': {
        const ref: XmlPinRef = {
          componentRef: a.componentref ?? a.component ?? '',
          pin: a.pin ?? a.pinname ?? '',
          netName: currentNet,
        };
        if (ref.componentRef) {
          const b = bucket();
          b.allPinRefs.push(ref);
          if (currentNet) {
            const list = b.netPinRefs.get(currentNet) ?? [];
            list.push(ref);
            b.netPinRefs.set(currentNet, list);
          }
        }
        break;
      }
      case 'component':
        if (a.refdes && stepStack.length > 0) {
          const info = stepInfos[stepStack[stepStack.length - 1]];
          info.componentCount = (info.componentCount ?? 0) + 1;
        }
        if (a.refdes) bucket().components.push({
          refDes: a.refdes, part: a.part ?? '', packageRef: a.packageref ?? '', layerRef: a.layerref ?? '',
        });
        break;
      case 'package':
        if (!currentPackage) currentPackage = { name: a.name ?? '', pins: [] };
        break;
      case 'pin':
        if (currentPackage && stack.includes('package')) {
          currentPackage.pins.push({ number: a.number ?? '', name: a.name ?? '', type: a.type ?? '' });
        }
        break;
      case 'layer':
        if (a.name) out.layers.push({ name: a.name, layerFunction: a.layerfunction ?? '', side: a.side ?? '' });
        break;
      case 'layerfeature':
        if (stepStack.length > 0) {
          const info = stepInfos[stepStack[stepStack.length - 1]];
          info.featureCount = (info.featureCount ?? 0) + 1;
        }
        layerFeature = a.layerref ?? '';
        break;
      case 'set':
        setNet = a.net ?? '';
        noteLayer(setNet, layerFeature);
        break;
      case 'padstack': {
        padStackNet = a.net ?? '';
        if (padStackNet) {
          const viaCountByNet = bucket().viaCountByNet;
          viaCountByNet.set(padStackNet, (viaCountByNet.get(padStackNet) ?? 0) + 1);
        }
        break;
      }
      case 'hole':
      case 'layerhole': {
        const net = padStackNet !== null ? padStackNet : setNet;
        const plating = (a.platingstatus ?? '').toUpperCase();
        if (net && padStackNet === null && plating.includes('VIA')) {
          const viaCountByNet = bucket().viaCountByNet;
          viaCountByNet.set(net, (viaCountByNet.get(net) ?? 0) + 1);
        }
        break;
      }
      default:
        break;
    }
    if (!selfClosing) {
      stack.push(name);
    } else if (name === 'package' && currentPackage) {
      out.packages.push(currentPackage);
      currentPackage = null;
    } else if (name === 'net' || name === 'logicalnet') {
      currentNet = '';
    } else if (name === 'layerfeature') {
      layerFeature = '';
      setNet = '';
    } else if (name === 'set') {
      setNet = '';
    } else if (name === 'padstack') {
      padStackNet = null;
    } else if (name === 'step') {
      stepStack.pop();
      currentNet = ''; layerFeature = ''; setNet = ''; padStackNet = null;
    } else if (name === 'content') {
      contentDepth = Math.max(0, contentDepth - 1);
    }
  };

  if (rawStream) {
    for (const token of rawStream.tokens) {
      processTag(
        token.isClose,
        token.localName.toLowerCase(),
        token.selfClosing,
        token.rawAttrs,
      );
    }
  } else {
    const clean = xml.includes('<!--') || xml.includes('<![CDATA[') || xml.includes('<?')
      ? xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>/g, '')
      : xml;
    const tagRe = /<(\/?)([A-Za-z_][A-Za-z0-9_.:-]*)([^>]*?)(\/?)>/g;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(clean)) !== null) {
      processTag(
        m[1] === '/',
        m[2].toLowerCase().split(':').pop() ?? '',
        m[4] === '/',
        m[3] || '',
      );
    }
  }
  if (currentPackage) out.packages.push(currentPackage);
  // Merge only the selected Step + transitively StepRepeat-referenced
  // Steps (document order). No Steps: the implicit bucket is the whole
  // document. Steps exist but the selection carries no facts at all:
  // fall back to implicit facts (minimal documents that declare their
  // nets/components outside the Step).
  const selectedIndex = selectPrimaryStepIndex(stepInfos, contentStepRefs);
  let mergeBuckets: FactBucket[];
  if (selectedIndex < 0) {
    mergeBuckets = [implicitBucket];
  } else {
    const allowed = reachableStepIndices(stepInfos, selectedIndex);
    mergeBuckets = stepBuckets.filter((_, i) => allowed.has(i));
    const hasFacts = mergeBuckets.some((b) =>
      b.netPinRefs.size > 0 || b.allPinRefs.length > 0 || b.components.length > 0 ||
      b.viaCountByNet.size > 0 || b.layersByNet.size > 0);
    if (!hasFacts) mergeBuckets = [implicitBucket];
  }
  for (const b of mergeBuckets) {
    for (const [net, refs] of b.netPinRefs) {
      const list = out.netPinRefs.get(net) ?? [];
      list.push(...refs);
      out.netPinRefs.set(net, list);
    }
    out.allPinRefs.push(...b.allPinRefs);
    out.components.push(...b.components);
    for (const [net, count] of b.viaCountByNet) {
      out.viaCountByNet.set(net, (out.viaCountByNet.get(net) ?? 0) + count);
    }
    for (const [net, layers] of b.layersByNet) {
      let set = out.layersByNet.get(net);
      if (!set) { set = new Set(); out.layersByNet.set(net, set); }
      for (const layer of layers) set.add(layer);
    }
  }
  return out;
}
