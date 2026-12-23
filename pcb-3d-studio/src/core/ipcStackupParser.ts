export type IpcUnit = 'MILLIMETER' | 'INCH' | 'MICRON' | 'MIL';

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

function unitToMm(value: number, unit: IpcUnit): number {
  switch (unit) {
    case 'INCH':
      return value * 25.4;
    case 'MIL':
      return value * 0.0254;
    case 'MICRON':
      return value / 1000;
    case 'MILLIMETER':
    default:
      return value;
  }
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    attrs[m[1]] = m[2] ?? m[3] ?? '';
  }
  return attrs;
}

function parseNum(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseUnit(raw: string | undefined): IpcUnit {
  const u = (raw || 'MILLIMETER').trim().toUpperCase();
  if (u === 'INCH') return 'INCH';
  if (u === 'MICRON') return 'MICRON';
  if (u === 'MIL') return 'MIL';
  return 'MILLIMETER';
}

function extractTagBlocks(xml: string, tagName: string): string[] {
  const blocks: string[] = [];
  const openRe = new RegExp(`<${tagName}\\b[^>]*>`, 'gi');
  const closeToken = `</${tagName}>`;
  const lower = xml.toLowerCase();
  const closeLower = closeToken.toLowerCase();
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(xml)) !== null) {
    const start = match.index;
    const tagText = match[0];
    if (tagText.endsWith('/>')) {
      blocks.push(tagText);
      continue;
    }
    const endIdx = lower.indexOf(closeLower, openRe.lastIndex);
    if (endIdx < 0) break;
    blocks.push(xml.slice(start, endIdx + closeToken.length));
    openRe.lastIndex = endIdx + closeToken.length;
  }
  return blocks;
}

function parseSpecs(headerXml: string): Record<string, IpcSpecInfo> {
  const specs: Record<string, IpcSpecInfo> = {};
  for (const block of extractTagBlocks(headerXml, 'Spec')) {
    const openMatch = /^<Spec\b([^>]*)>/i.exec(block);
    if (!openMatch) continue;
    const specAttrs = parseAttrs(openMatch[1]);
    const name = specAttrs.name;
    if (!name) continue;
    const info: IpcSpecInfo = { name };

    // Extract material, copper weight (oz), dielectric constant, color
    const propRe = /<Property\b([^>]*)\/?>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = propRe.exec(block)) !== null) {
      const p = parseAttrs(pm[1]);
      const text = (p.text || '').trim();
      const val = p.value ? p.value.trim() : '';
      const unit = (p.unit || '').trim().toUpperCase();
      if (/^color\s*:/i.test(text) && !info.color) {
        info.color = text.replace(/^color\s*:\s*/i, '').trim();
      } else if (/material|dielectric|fr-?4|rogers|polyimide|prepreg|core/i.test(text) && !info.material) {
        info.material = text;
      } else if (unit === 'OZ' || /copper\s*weight|weight/i.test(text)) {
        const n = parseNum(val) ?? parseNum((text.match(/([\d.]+)\s*oz/i) || [])[1]);
        if (n !== null) info.copperWeightOz = n;
      } else if (/\b(?:dk|er|permittivity|dielectric\s*constant)\b/i.test(text)) {
        const n = parseNum(val) ?? parseNum((text.match(/([\d.]+)/) || [])[1]);
        if (n !== null) info.dielectricEr = n;
      } else if (/loss\s*tangent|\bdf\b/i.test(text)) {
        const n = parseNum(val);
        if (n !== null) info.lossTangent = n;
      }
      if (/^\s*([\d.]+)\s*oz\b/i.test(text) && info.copperWeightOz === undefined) {
        info.copperWeightOz = parseNum((text.match(/([\d.]+)\s*oz/i) || [])[1]) ?? undefined;
      }
    }

    const condMatch = /<Conductor\b[^>]*type\s*=\s*"([^"]+)"/i.exec(block);
    if (condMatch && !info.material) info.material = condMatch[1];

    const dielMatch = /<Dielectric\b([^>]*)>/i.exec(block);
    if (dielMatch) {
      const d = parseAttrs(dielMatch[1]);
      if (d.type && !info.material) info.material = d.type;
    }

    const wtMatch = /<Weight\b([^>]*)\/?>/i.exec(block);
    if (wtMatch && info.copperWeightOz === undefined) {
      const w = parseAttrs(wtMatch[1]);
      const n = parseNum(w.value);
      if (n !== null && (!w.unit || /oz/i.test(w.unit))) info.copperWeightOz = n;
    }

    const erMatch = /<DielectricConstant\b[^>]*value\s*=\s*"([\d.]+)"/i.exec(block);
    if (erMatch && info.dielectricEr === undefined) {
      info.dielectricEr = parseNum(erMatch[1]) ?? undefined;
    }

    const genMatMatch = /<General\b[^>]*type\s*=\s*"MATERIAL"[^>]*>([\s\S]*?)<\/General>/i.exec(block);
    if (genMatMatch && !info.material) {
      const pm2 = /<Property\b[^>]*text\s*=\s*"([^"]+)"/i.exec(genMatMatch[1]);
      if (pm2) info.material = pm2[1].trim();
    }

    specs[name] = info;
  }
  return specs;
}

/**
 * Pure-TS lightweight extractor for IPC-2581 `<CadHeader>` (`units`, `<Spec>`) and `<Stackup>`
 * metadata without building a full XML DOM tree (fast even on 10 MB+ boards).
 */
export function parseIpc2581Stackup(xml: string): IpcStackupData {
  // Slice header and stackup sections to stay fast on large files.
  const cadHeaderBlocks = extractTagBlocks(xml, 'CadHeader');
  const headerXml = cadHeaderBlocks.join('\n');

  let unit: IpcUnit = 'MILLIMETER';
  const unitsMatch = /<CadHeader\b[^>]*\bunits\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(headerXml || xml.slice(0, 8192));
  if (unitsMatch) {
    unit = parseUnit(unitsMatch[1] ?? unitsMatch[2]);
  }

  const specsByName = parseSpecs(headerXml);
  const stackupBlocks = extractTagBlocks(xml, 'Stackup');
  const layersByName: Record<string, IpcStackupLayerEntry> = {};
  const orderedLayers: IpcStackupLayerEntry[] = [];
  let overallThicknessMm: number | null = null;
  let whereMeasured: string | null = null;

  if (stackupBlocks.length > 0) {
    const stackupXml = stackupBlocks[0];
    const openMatch = /^<Stackup\b([^>]*)>/i.exec(stackupXml);
    if (openMatch) {
      const attrs = parseAttrs(openMatch[1]);
      const ov = parseNum(attrs.overallThickness);
      if (ov !== null) overallThicknessMm = unitToMm(ov, unit);
      if (attrs.whereMeasured) whereMeasured = attrs.whereMeasured;
    }

    const layerOpenRe = /<StackupLayer\b([^>]*?)(\/>|>)/gi;
    let lm: RegExpExecArray | null;
    while ((lm = layerOpenRe.exec(stackupXml)) !== null) {
      const attrs = parseAttrs(lm[1]);
      const selfClosing = lm[2] === '/>';
      const layerName = attrs.layerOrGroupRef || attrs.name;
      if (!layerName) continue;

      let innerXml = '';
      if (!selfClosing) {
        const closeIdx = stackupXml.toLowerCase().indexOf('</stackuplayer>', layerOpenRe.lastIndex);
        if (closeIdx >= 0) {
          innerXml = stackupXml.slice(layerOpenRe.lastIndex, closeIdx);
          layerOpenRe.lastIndex = closeIdx + '</StackupLayer>'.length;
        }
      }

      const specRefs: string[] = [];
      const specRefRe = /<SpecRef\b[^>]*\bid\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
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

    orderedLayers.sort((a, b) => {
      if (a.sequence !== null && b.sequence !== null) return a.sequence - b.sequence;
      return 0;
    });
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
