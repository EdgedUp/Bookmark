import { parseIpcNumber, parseIpcUnit, unitToMm, type IpcUnit } from './ipcUnits';
import {
  createXmlTokenStream,
  isXmlTokenStream,
  parseXmlAttrs as parseAttrs,
  tokenStreamTagBlocks,
  type XmlTokenStream,
} from './ipcXmlScanner';

export type { IpcUnit, XmlTokenStream };

export interface IpcSpecInfo {
  name: string;
  material?: string;
  copperWeightOz?: number;
  dielectricEr?: number;
  lossTangent?: number;
  color?: string;
}

export interface IpcStackupLayerEntry {
  layerName: string;
  thicknessMm: number | null;
  tolPlusMm: number | null;
  tolMinusMm: number | null;
  sequence: number | null;
  materialType: string | null;
  specRefs: string[];
  material: string | null;
  copperWeightOz: number | null;
  dielectricEr: number | null;
  color: string | null;
}

export interface IpcStackupData {
  unit: IpcUnit;
  overallThicknessMm: number | null;
  whereMeasured: string | null;
  layersByName: Record<string, IpcStackupLayerEntry>;
  orderedLayers: IpcStackupLayerEntry[];
  specsByName: Record<string, IpcSpecInfo>;
}

const parseNum = parseIpcNumber;
const parseUnit = (raw: string | undefined): IpcUnit => parseIpcUnit(raw, 'MILLIMETER');

const NON_MATERIAL_TYPES = new Set(['CONDUCTIVITY', 'DIELECTRIC_CONSTANT', 'LOSS_TANGENT', 'MATERIAL']);

function parseSpecs(headerXml: string): Record<string, IpcSpecInfo> {
  const specs: Record<string, IpcSpecInfo> = {};
  // Block extraction via the shared token stream; the leaf regexes below
  // still run over each small Spec block unchanged (step 7a residual).
  for (const block of tokenStreamTagBlocks(createXmlTokenStream(headerXml), 'Spec')) {
    const openMatch = /^<(?:[\w.-]+:)?Spec\b([^>]*)>/i.exec(block);
    if (!openMatch) continue;
    const specAttrs = parseAttrs(openMatch[1]);
    const name = specAttrs.name;
    if (!name) continue;
    const info: IpcSpecInfo = { name };

    // Structured KiCad-style <General type="MATERIAL"> and <Dielectric type="DIELECTRIC_CONSTANT|LOSS_TANGENT">
    const genMatMatch = /<(?:[\w.-]+:)?General\b[^>]*type\s*=\s*"MATERIAL"[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?General\s*>/i.exec(block);
    if (genMatMatch && !info.material) {
      const pm2 = /<(?:[\w.-]+:)?Property\b[^>]*text\s*=\s*"([^"]+)"/i.exec(genMatMatch[1]);
      if (pm2) info.material = pm2[1].trim();
    }
    const dielDkMatch = /<(?:[\w.-]+:)?Dielectric\b[^>]*type\s*=\s*"DIELECTRIC_CONSTANT"[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?Dielectric\s*>/i.exec(block);
    if (dielDkMatch && info.dielectricEr === undefined) {
      const pv = /<(?:[\w.-]+:)?Property\b[^>]*value\s*=\s*"([^"]+)"/i.exec(dielDkMatch[1]);
      const n = parseNum(pv?.[1]);
      if (n !== null) info.dielectricEr = n;
    }
    const dielLtMatch = /<(?:[\w.-]+:)?Dielectric\b[^>]*type\s*=\s*"LOSS_TANGENT"[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?Dielectric\s*>/i.exec(block);
    if (dielLtMatch && info.lossTangent === undefined) {
      const pv = /<(?:[\w.-]+:)?Property\b[^>]*value\s*=\s*"([^"]+)"/i.exec(dielLtMatch[1]);
      const n = parseNum(pv?.[1]);
      if (n !== null) info.lossTangent = n;
    }

    // Extract material, copper weight (oz), dielectric constant, color
    const propRe = /<(?:[\w.-]+:)?Property\b([^>]*)\/?>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = propRe.exec(block)) !== null) {
      const p = parseAttrs(pm[1]);
      const text = (p.text || '').trim();
      const val = p.value ? p.value.trim() : '';
      const unit = (p.unit || '').trim().toUpperCase();
      if (/^color\s*:/i.test(text) && !info.color) {
        info.color = text.replace(/^color\s*:\s*/i, '').trim();
      } else if (/\b(?:dk|er|permittivity|dielectric\s*constant)\b/i.test(text)) {
        const n = parseNum(val) ?? parseNum((text.match(/([\d.]+)/) || [])[1]);
        if (n !== null && info.dielectricEr === undefined) info.dielectricEr = n;
      } else if (/loss\s*tangent|\bdf\b/i.test(text)) {
        const n = parseNum(val);
        if (n !== null && info.lossTangent === undefined) info.lossTangent = n;
      } else if (unit === 'OZ' || /copper\s*weight|weight/i.test(text)) {
        const n = parseNum(val) ?? parseNum((text.match(/([\d.]+)\s*oz/i) || [])[1]);
        if (n !== null && info.copperWeightOz === undefined) info.copperWeightOz = n;
      } else if (/material|dielectric|fr-?4|rogers|polyimide|prepreg|core/i.test(text) && !info.material) {
        info.material = text;
      }
      if (/^\s*([\d.]+)\s*oz\b/i.test(text) && info.copperWeightOz === undefined) {
        info.copperWeightOz = parseNum((text.match(/([\d.]+)\s*oz/i) || [])[1]) ?? undefined;
      }
    }

    const condMatch = /<(?:[\w.-]+:)?Conductor\b[^>]*type\s*=\s*"([^"]+)"/i.exec(block);
    if (condMatch && !info.material && !NON_MATERIAL_TYPES.has(condMatch[1].toUpperCase())) {
      info.material = condMatch[1];
    }

    const dielRe = /<(?:[\w.-]+:)?Dielectric\b([^>]*)>/gi;
    let dielMatch: RegExpExecArray | null;
    while ((dielMatch = dielRe.exec(block)) !== null) {
      const d = parseAttrs(dielMatch[1]);
      if (d.type && !info.material && !NON_MATERIAL_TYPES.has(d.type.toUpperCase())) {
        info.material = d.type;
      }
    }

    const wtMatch = /<(?:[\w.-]+:)?Weight\b([^>]*)\/?>/i.exec(block);
    if (wtMatch && info.copperWeightOz === undefined) {
      const w = parseAttrs(wtMatch[1]);
      const n = parseNum(w.value);
      if (n !== null && (!w.unit || /oz/i.test(w.unit))) info.copperWeightOz = n;
    }

    const erMatch = /<(?:[\w.-]+:)?DielectricConstant\b[^>]*value\s*=\s*"([\d.]+)"/i.exec(block);
    if (erMatch && info.dielectricEr === undefined) {
      info.dielectricEr = parseNum(erMatch[1]) ?? undefined;
    }

    specs[name] = info;
  }
  return specs;
}

/**
 * Pure-TS lightweight extractor for IPC-2581 `<CadHeader>` (`units`, `<Spec>`) and `<Stackup>`
 * metadata without building a full XML DOM tree (fast even on 10 MB+ boards).
 *
 * Accepts either the raw XML string (tokenized here, once) or a shared
 * {@link XmlTokenStream} the caller already built for other parsers, in
 * which case this parser performs no full-document scan at all. Both
 * forms return identical results.
 */
export function parseIpc2581Stackup(input: string | XmlTokenStream): IpcStackupData {
  const stream = isXmlTokenStream(input) ? input : createXmlTokenStream(input);
  // Slice header and stackup sections from the token stream to stay fast
  // on large files (previously two full-document extractTagBlocks scans).
  const cadHeaderBlocks = tokenStreamTagBlocks(stream, 'CadHeader');
  const headerXml = cadHeaderBlocks.join('\n');

  // Units come from the token stream, never a raw-text regex: a
  // commented-out or CDATA-embedded `<CadHeader units="INCH">` must not
  // win over the real header (or invent one when none exists), and
  // quoted `>` inside attribute values must not truncate the tag. The
  // first CadHeader opening tag carrying a units attribute wins; an
  // unclosed CadHeader (no block) is still honoured. No header at all
  // keeps the MILLIMETER default.
  let unit: IpcUnit = 'MILLIMETER';
  for (const token of stream.tokens) {
    if (token.isClose || token.localName.toLowerCase() !== 'cadheader') continue;
    const attrs = parseAttrs(token.rawAttrs);
    // Attribute-name case/prefix tolerance the old regex had (`Units=`,
    // `ipc:units=`), without its comment/CDATA blindness.
    const unitsKey = Object.keys(attrs).find((k) => k.split(':').pop()?.toLowerCase() === 'units');
    const units = unitsKey ? attrs[unitsKey] : undefined;
    if (units?.trim()) {
      unit = parseUnit(units);
      break;
    }
  }

  const specsByName = parseSpecs(headerXml);
  const stackupBlocks = tokenStreamTagBlocks(stream, 'Stackup');
  const layersByName: Record<string, IpcStackupLayerEntry> = {};
  const orderedLayers: IpcStackupLayerEntry[] = [];
  let overallThicknessMm: number | null = null;
  let whereMeasured: string | null = null;

  if (stackupBlocks.length > 0) {
    const stackupXml = stackupBlocks[0];
    const openMatch = /^<(?:[\w.-]+:)?Stackup\b([^>]*)>/i.exec(stackupXml);
    if (openMatch) {
      const attrs = parseAttrs(openMatch[1]);
      const ov = parseNum(attrs.overallThickness);
      if (ov !== null) overallThicknessMm = unitToMm(ov, unit);
      if (attrs.whereMeasured) whereMeasured = attrs.whereMeasured;
    }

    const layerOpenRe = /<(?:[\w.-]+:)?StackupLayer\b([^>]*?)(\/>|>)/gi;
    let lm: RegExpExecArray | null;
    while ((lm = layerOpenRe.exec(stackupXml)) !== null) {
      const attrs = parseAttrs(lm[1]);
      const selfClosing = lm[2] === '/>';
      const layerName = attrs.layerOrGroupRef || attrs.name;
      if (!layerName) continue;

      let innerXml = '';
      if (!selfClosing) {
        // Namespace-prefixed close (</ipc:StackupLayer>) included.
        const closeRe = /<\/(?:[\w.-]+:)?StackupLayer\s*>/gi;
        closeRe.lastIndex = layerOpenRe.lastIndex;
        const closeMatch = closeRe.exec(stackupXml);
        if (closeMatch) {
          innerXml = stackupXml.slice(layerOpenRe.lastIndex, closeMatch.index);
          layerOpenRe.lastIndex = closeMatch.index + closeMatch[0].length;
        } else {
          innerXml = stackupXml.slice(layerOpenRe.lastIndex);
          layerOpenRe.lastIndex = stackupXml.length;
        }
      }

      const specRefs: string[] = [];
      const specRefRe = /<(?:[\w.-]+:)?SpecRef\b[^>]*\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
      let srm: RegExpExecArray | null;
      while ((srm = specRefRe.exec(innerXml)) !== null) {
        const refId = srm[1] ?? srm[2];
        if (refId) specRefs.push(refId);
      }

      let material: string | null = attrs.materialType || null;
      let copperWeightOz: number | null = null;
      let dielectricEr: number | null = null;
      let color: string | null = null;

      for (const ref of specRefs) {
        const sp = specsByName[ref];
        if (!sp) continue;
        if (sp.material && !material) material = sp.material;
        if (sp.copperWeightOz !== undefined && copperWeightOz === null) copperWeightOz = sp.copperWeightOz;
        if (sp.dielectricEr !== undefined && dielectricEr === null) dielectricEr = sp.dielectricEr;
        if (sp.color && !color) color = sp.color;
      }

      const rawThick = parseNum(attrs.thickness);
      const rawTolP = parseNum(attrs.tolPlus);
      const rawTolM = parseNum(attrs.tolMinus);
      const entry: IpcStackupLayerEntry = {
        layerName,
        thicknessMm: rawThick !== null ? unitToMm(rawThick, unit) : null,
        tolPlusMm: rawTolP !== null ? unitToMm(rawTolP, unit) : null,
        tolMinusMm: rawTolM !== null ? unitToMm(rawTolM, unit) : null,
        sequence: parseNum(attrs.sequence),
        materialType: attrs.materialType || null,
        specRefs,
        material,
        copperWeightOz,
        dielectricEr,
        color,
      };
      layersByName[layerName] = entry;
      orderedLayers.push(entry);
    }

    const indexed = orderedLayers.map((entry, idx) => ({ entry, idx }));
    indexed.sort((a, b) => {
      const sa = a.entry.sequence ?? Infinity;
      const sb = b.entry.sequence ?? Infinity;
      if (sa !== sb) return sa - sb;
      return a.idx - b.idx;
    });
    orderedLayers.splice(0, orderedLayers.length, ...indexed.map((item) => item.entry));
  }

  return {
    unit,
    overallThicknessMm,
    whereMeasured,
    layersByName,
    orderedLayers,
    specsByName,
  };
}
