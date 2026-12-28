import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import type { IpcStackupData } from '../../core/ipcStackupParser';
import { escapeCsvCell } from '../../utils/activeBomHandoff';
import { isCopperLayerFunction } from '../../core/layerFunction';
import { computeProcrustesRobust2D, type PointPair2D } from './procrustes';

export interface BomDiffItem {
  status: 'added' | 'removed' | 'modified';
  refDes: string;
  revAPart?: string;
  revBPart?: string;
  revAPackage?: string;
  revBPackage?: string;
  deltaXMm?: number;
  deltaYMm?: number;
  detail: string;
}

export interface NetDiffItem {
  status: 'added' | 'removed' | 'modified';
  netName: string;
  addedPins: string[];
  removedPins: string[];
}

export interface StackupDiffItem {
  status: 'added' | 'removed' | 'modified';
  layerName: string;
  detail: string;
}

export interface LayerRasterDiff {
  layerName: string;
  width: number;
  height: number;
  addedPixels: number;
  removedPixels: number;
  unchangedPixels: number;
  rgba: Uint8ClampedArray;
}

export interface BoardDiffReport {
  revAName: string;
  revBName: string;
  originShiftMm: { dx: number; dy: number };
  bomDeltas: BomDiffItem[];
  netDeltas: NetDiffItem[];
  stackupDeltas: StackupDiffItem[];
  layerRasters: LayerRasterDiff[];
  summary: {
    bomAdded: number;
    bomRemoved: number;
    bomModified: number;
    netsAdded: number;
    netsRemoved: number;
    netsModified: number;
    stackupChanged: number;
    totalAddedPixels: number;
    totalRemovedPixels: number;
  };
  highlightAddedRefDes: string[];
  highlightRemovedRefDes: string[];
  highlightModifiedRefDes: string[];
  elapsedMs: number;
  alignment?: {
    mode: 'procrustes' | 'bbox-centroid';
    rmsResidualMm: number;
    outliersRejected: number;
    pointCount: number;
    thetaDeg: number;
  };
}

function outlineCentroid(g: IpcBoardGeometry): { x: number; y: number } {
  const b = g.boardBoundsMm;
  if (!b) return { x: 0, y: 0 };
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

function drawDisk(
  mask: Uint8Array,
  size: number,
  px: number,
  py: number,
  radiusPx: number,
): void {
  const r = Math.max(1, Math.ceil(radiusPx));
  const rSq = radiusPx * radiusPx;
  const x0 = Math.max(0, Math.floor(px - r));
  const x1 = Math.min(size - 1, Math.ceil(px + r));
  const y0 = Math.max(0, Math.floor(py - r));
  const y1 = Math.min(size - 1, Math.ceil(py + r));
  for (let y = y0; y <= y1; y++) {
    const dy = y - py;
    for (let x = x0; x <= x1; x++) {
      const dx = x - px;
      if (dx * dx + dy * dy <= rSq) {
        mask[y * size + x] = 1;
      }
    }
  }
}

function drawThickSegment(
  mask: Uint8Array,
  size: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radiusPx: number,
): void {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.ceil(dist / Math.max(0.75, radiusPx * 0.6)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    drawDisk(mask, size, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, radiusPx);
  }
}

function drawPolygon(
  mask: Uint8Array,
  size: number,
  pts: ReadonlyArray<[number, number]>,
  value: 0 | 1 = 1,
): void {
  if (pts.length < 3) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of pts) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const yStart = Math.max(0, Math.floor(minY));
  const yEnd = Math.min(size - 1, Math.ceil(maxY));
  for (let y = yStart; y <= yEnd; y++) {
    const scanY = y + 0.5;
    const xs: number[] = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[j];
      if ((y1 > scanY) !== (y2 > scanY)) {
        xs.push(x1 + ((scanY - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    xs.sort((a, b) => a - b);
    const rowOff = y * size;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xStart = Math.max(0, Math.floor(xs[k]));
      const xEnd = Math.min(size - 1, Math.ceil(xs[k + 1]));
      for (let x = xStart; x <= xEnd; x++) mask[rowOff + x] = value;
    }
  }
}

function rasterizeLayerCopper(
  geom: IpcBoardGeometry,
  layerName: string,
  origin: { x: number; y: number },
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  size: number,
): Uint8Array {
  const mask = new Uint8Array(size * size);
  const spanX = Math.max(bounds.maxX - bounds.minX, 1);
  const spanY = Math.max(bounds.maxY - bounds.minY, 1);
  const scale = ((size - 16) / Math.max(spanX, spanY));
  const offX = (size - spanX * scale) / 2;
  const offY = (size - spanY * scale) / 2;

  const toPx = (xMm: number, yMm: number): [number, number] => [
    offX + (xMm - origin.x - bounds.minX) * scale,
    size - 1 - (offY + (yMm - origin.y - bounds.minY) * scale),
  ];

  const target = layerName.toLowerCase();
  if (geom.polygons?.length) {
    for (const poly of geom.polygons) {
      if (poly.layerName.toLowerCase() !== target || poly.points.length < 3) continue;
      const pts = poly.points.map((pt) => toPx(pt.x, pt.y));
      drawPolygon(mask, size, pts, poly.isHole ? 0 : 1);
    }
  }
  for (const t of geom.traces) {
    if (t.layerName.toLowerCase() !== target) continue;
    const [x1, y1] = toPx(t.x1, t.y1);
    const [x2, y2] = toPx(t.x2, t.y2);
    const rad = Math.max(1, (t.widthMm * scale) / 2);
    drawThickSegment(mask, size, x1, y1, x2, y2, rad);
  }
  for (const p of geom.pads) {
    if (p.layerName && p.layerName.toLowerCase() !== target) continue;
    const [px, py] = toPx(p.x, p.y);
    const rad = Math.max(1.5, (p.diameterMm * scale) / 2);
    drawDisk(mask, size, px, py, rad);
  }
  return mask;
}

export function computeBoardDiff(
  revAName: string,
  revAGeom: IpcBoardGeometry,
  revAStackup: IpcStackupData | null,
  revBName: string,
  revBGeom: IpcBoardGeometry,
  revBStackup: IpcStackupData | null,
  rasterSize = 512,
): BoardDiffReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const cA = outlineCentroid(revAGeom);
  const cB = outlineCentroid(revBGeom);
  const originShiftMm = { dx: cB.x - cA.x, dy: cB.y - cA.y };

  // 1. Structural BOM Delta + robust Procrustes alignment
  const compA = new Map(revAGeom.components.map((c) => [c.refDes.toUpperCase(), c]));
  const compB = new Map(revBGeom.components.map((c) => [c.refDes.toUpperCase(), c]));
  const allRefs = [...new Set([...compA.keys(), ...compB.keys()])].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
  const matchedPairs: PointPair2D[] = [];
  for (const ref of allRefs) {
    const a = compA.get(ref);
    const b = compB.get(ref);
    if (a && b && Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(b.x) && Number.isFinite(b.y)) {
      matchedPairs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
    }
  }
  const useProcrustes = matchedPairs.length >= 3;
  const procFit = useProcrustes ? computeProcrustesRobust2D(matchedPairs, 0.5) : null;
  const alignmentMeta = procFit
    ? {
        mode: 'procrustes' as const,
        rmsResidualMm: Number(procFit.rmsResidualMm.toFixed(4)),
        outliersRejected: procFit.outliersRejected,
        pointCount: procFit.pointCount,
        thetaDeg: Number(((procFit.thetaRad * 180) / Math.PI).toFixed(3)),
      }
    : {
        mode: 'bbox-centroid' as const,
        rmsResidualMm: 0,
        outliersRejected: 0,
        pointCount: matchedPairs.length,
        thetaDeg: 0,
      };
  const bomDeltas: BomDiffItem[] = [];
  const highlightAddedRefDes: string[] = [];
  const highlightRemovedRefDes: string[] = [];
  const highlightModifiedRefDes: string[] = [];

  for (const ref of allRefs) {
    const a = compA.get(ref);
    const b = compB.get(ref);
    if (!a && b) {
      bomDeltas.push({
        status: 'added',
        refDes: b.refDes,
        revBPart: b.part,
        revBPackage: b.packageRef,
        detail: `Added ${b.part || b.packageRef}`,
      });
      highlightAddedRefDes.push(b.refDes);
    } else if (a && !b) {
      bomDeltas.push({
        status: 'removed',
        refDes: a.refDes,
        revAPart: a.part,
        revAPackage: a.packageRef,
        detail: `Removed ${a.part || a.packageRef}`,
      });
      highlightRemovedRefDes.push(a.refDes);
    } else if (a && b) {
      let dx: number;
      let dy: number;
      if (procFit) {
        const mappedA = procFit.applyToA(a.x, a.y);
        dx = b.x - mappedA.x;
        dy = b.y - mappedA.y;
      } else {
        dx = (b.x - cB.x) - (a.x - cA.x);
        dy = (b.y - cB.y) - (a.y - cA.y);
      }
      const moved = Math.hypot(dx, dy) > 0.05;
      const signedRot = ((((b.rotationDeg - a.rotationDeg) % 360) + 540) % 360) - 180;
      const rotChanged = Math.abs(signedRot) > 0.5;
      const partChanged = a.part !== b.part;
      const pkgChanged = a.packageRef !== b.packageRef;
      const sideChanged = a.side !== b.side;
      if (moved || rotChanged || partChanged || pkgChanged || sideChanged) {
        const notes: string[] = [];
        if (partChanged) notes.push(`part: ${a.part || '—'} → ${b.part || '—'}`);
        if (pkgChanged) notes.push(`pkg: ${a.packageRef || '—'} → ${b.packageRef || '—'}`);
        if (sideChanged) notes.push(`side: ${a.side} → ${b.side}`);
        if (moved) notes.push(`moved (${dx.toFixed(2)}, ${dy.toFixed(2)}) mm`);
        if (rotChanged) notes.push(`rot: ${a.rotationDeg.toFixed(1)}° → ${b.rotationDeg.toFixed(1)}°`);
        bomDeltas.push({
          status: 'modified',
          refDes: b.refDes,
          revAPart: a.part,
          revBPart: b.part,
          revAPackage: a.packageRef,
          revBPackage: b.packageRef,
          deltaXMm: dx,
          deltaYMm: dy,
          detail: notes.join('; '),
        });
        highlightModifiedRefDes.push(b.refDes);
      }
    }
  }

  // 2. Netlist Delta
  const allNets = [
    ...new Set([...Object.keys(revAGeom.netPins), ...Object.keys(revBGeom.netPins)]),
  ].sort();
  const netDeltas: NetDiffItem[] = [];
  for (const netName of allNets) {
    const setA = new Set(revAGeom.netPins[netName] ?? []);
    const setB = new Set(revBGeom.netPins[netName] ?? []);
    const addedPins = [...setB].filter((p) => !setA.has(p));
    const removedPins = [...setA].filter((p) => !setB.has(p));
    if (setA.size === 0 && setB.size > 0) {
      netDeltas.push({ status: 'added', netName, addedPins, removedPins: [] });
    } else if (setB.size === 0 && setA.size > 0) {
      netDeltas.push({ status: 'removed', netName, addedPins: [], removedPins });
    } else if (addedPins.length > 0 || removedPins.length > 0) {
      netDeltas.push({ status: 'modified', netName, addedPins, removedPins });
    }
  }

  // 3. Stackup Delta
  const stackupDeltas: StackupDiffItem[] = [];
  const sA = revAStackup?.layersByName ?? {};
  const sB = revBStackup?.layersByName ?? {};
  const stackNames = [...new Set([...Object.keys(sA), ...Object.keys(sB)])].sort();
  for (const name of stackNames) {
    const a = sA[name];
    const b = sB[name];
    if (!a && b) {
      stackupDeltas.push({ status: 'added', layerName: name, detail: `Added (${b.thicknessMm ?? '?'} mm)` });
    } else if (a && !b) {
      stackupDeltas.push({ status: 'removed', layerName: name, detail: 'Removed layer' });
    } else if (a && b) {
      const thDiff = Math.abs((a.thicknessMm ?? 0) - (b.thicknessMm ?? 0));
      if (thDiff > 0.002 || a.copperWeightOz !== b.copperWeightOz) {
        stackupDeltas.push({
          status: 'modified',
          layerName: name,
          detail: `Thickness ${a.thicknessMm ?? '?'} → ${b.thicknessMm ?? '?'} mm`,
        });
      }
    }
  }

  // 4. Visual Copper Raster Diff (Rev B green, Rev A removed red, overlap slate)
  const sharedBounds = { minX: -10, minY: -10, maxX: 10, maxY: 10 };
  const expandRel = (b: IpcBoardGeometry['boardBoundsMm'], c: { x: number; y: number }) => {
    if (!b) return;
    sharedBounds.minX = Math.min(sharedBounds.minX, b.minX - c.x);
    sharedBounds.minY = Math.min(sharedBounds.minY, b.minY - c.y);
    sharedBounds.maxX = Math.max(sharedBounds.maxX, b.maxX - c.x);
    sharedBounds.maxY = Math.max(sharedBounds.maxY, b.maxY - c.y);
  };
  sharedBounds.minX = Infinity;
  sharedBounds.minY = Infinity;
  sharedBounds.maxX = -Infinity;
  sharedBounds.maxY = -Infinity;
  expandRel(revAGeom.boardBoundsMm, cA);
  expandRel(revBGeom.boardBoundsMm, cB);
  if (!Number.isFinite(sharedBounds.minX)) {
    sharedBounds.minX = -5;
    sharedBounds.minY = -5;
    sharedBounds.maxX = 5;
    sharedBounds.maxY = 5;
  }

  const layersByLower = new Map<string, string>();
  for (const name of [...revAGeom.conductorLayers, ...revBGeom.conductorLayers]) {
    const key = name.toLowerCase();
    if (!layersByLower.has(key)) layersByLower.set(key, name);
  }
  const layersToDiff = [...layersByLower.values()];
  const size = Math.max(64, Math.min(512, rasterSize));
  const layerRasters: LayerRasterDiff[] = [];
  let totalAddedPixels = 0;
  let totalRemovedPixels = 0;

  for (const layerName of layersToDiff) {
    const mA = rasterizeLayerCopper(revAGeom, layerName, cA, sharedBounds, size);
    const mB = rasterizeLayerCopper(revBGeom, layerName, cB, sharedBounds, size);
    const rgba = new Uint8ClampedArray(size * size * 4);
    let addedPixels = 0;
    let removedPixels = 0;
    let unchangedPixels = 0;

    for (let i = 0; i < size * size; i++) {
      const a = mA[i];
      const b = mB[i];
      const o = i * 4;
      if (a && b) {
        // Slate unchanged copper
        rgba[o] = 100;
        rgba[o + 1] = 116;
        rgba[o + 2] = 139;
        rgba[o + 3] = 220;
        unchangedPixels++;
      } else if (b && !a) {
        // Green added copper (Rev B)
        rgba[o] = 34;
        rgba[o + 1] = 197;
        rgba[o + 2] = 94;
        rgba[o + 3] = 255;
        addedPixels++;
      } else if (a && !b) {
        // Red removed copper (Rev A only)
        rgba[o] = 239;
        rgba[o + 1] = 68;
        rgba[o + 2] = 68;
        rgba[o + 3] = 255;
        removedPixels++;
      } else {
        // Subtle dark PCB substrate background
        rgba[o] = 15;
        rgba[o + 1] = 23;
        rgba[o + 2] = 42;
        rgba[o + 3] = 255;
      }
    }

    totalAddedPixels += addedPixels;
    totalRemovedPixels += removedPixels;
    layerRasters.push({
      layerName,
      width: size,
      height: size,
      addedPixels,
      removedPixels,
      unchangedPixels,
      rgba,
    });
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    revAName,
    revBName,
    originShiftMm,
    bomDeltas,
    netDeltas,
    stackupDeltas,
    layerRasters,
    summary: {
      bomAdded: bomDeltas.filter((d) => d.status === 'added').length,
      bomRemoved: bomDeltas.filter((d) => d.status === 'removed').length,
      bomModified: bomDeltas.filter((d) => d.status === 'modified').length,
      netsAdded: netDeltas.filter((d) => d.status === 'added').length,
      netsRemoved: netDeltas.filter((d) => d.status === 'removed').length,
      netsModified: netDeltas.filter((d) => d.status === 'modified').length,
      stackupChanged: stackupDeltas.length,
      totalAddedPixels,
      totalRemovedPixels,
    },
    highlightAddedRefDes,
    highlightRemovedRefDes,
    highlightModifiedRefDes,
    elapsedMs: Number((t1 - t0).toFixed(2)),
    alignment: alignmentMeta,
  };
}

/**
 * Generates a realistic synthetic Rev B IPC-2581 revision from Rev A XML so users can
 * immediately preview visual copper XOR diffing and BOM/netlist deltas without a second file.
 */
export function createSyntheticRevBXml(revAXml: string): string {
  let out = revAXml;
  const isInch = /<CadHeader\b[^>]*\bunits\s*=\s*["']INCH["']/i.test(out);
  const shiftVal = isInch ? 0.06 : 1.6;
  const traceDx = isInch ? 0.12 : 3.2;
  const traceDy = isInch ? 0.04 : 1.1;
  const traceWidth = isInch ? 0.015 : 0.4;
  const compDx = isInch ? 0.1 : 2.5;
  const compDy = isInch ? 0.07 : 1.8;

  // 1. Modify the first Component's part attribute to "-REVB"
  out = out.replace(/(<Component\b[^>]*\bpart=")([^"]+)(")/i, '$1$2-REVB$3');

  // 2. Collect conductor layer names from <Layer ... layerFunction="...">
  const conductorNames: string[] = [];
  const layerRe = /<Layer\b([^>]*?)>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = layerRe.exec(out)) !== null) {
    const attrs = lm[1];
    const fnMatch = /\blayerFunction\s*=\s*["']([^"']+)["']/i.exec(attrs);
    const nameMatch = /\bname\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (nameMatch && fnMatch && isCopperLayerFunction(fnMatch[1])) {
      conductorNames.push(nameMatch[1]);
    }
  }

  // Locate the first non-self-closing <LayerFeature layerRef="<conductor>">...</LayerFeature>
  const findLayerFeatureBlock = (xml: string, layerName: string): [number, number] | null => {
    const esc = layerName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const openRe = new RegExp(`<LayerFeature\\b[^>]*\\blayerRef\\s*=\\s*["']${esc}["'][^>]*>`, 'i');
    const m = openRe.exec(xml);
    if (!m || m[0].trimEnd().endsWith('/>')) return null;
    const closeIdx = xml.indexOf('</LayerFeature>', m.index + m[0].length);
    if (closeIdx < 0) return null;
    return [m.index, closeIdx];
  };

  let targetBlock: [number, number] | null = null;
  for (const name of conductorNames) {
    targetBlock = findLayerFeatureBlock(out, name);
    if (targetBlock) break;
  }
  if (!targetBlock) {
    // Fallback to first non-self-closing <LayerFeature>
    const anyRe = /<LayerFeature\b[^>]*>/gi;
    let am: RegExpExecArray | null;
    while ((am = anyRe.exec(out)) !== null) {
      if (am[0].trimEnd().endsWith('/>')) continue;
      const closeIdx = out.indexOf('</LayerFeature>', am.index + am[0].length);
      if (closeIdx >= 0) {
        targetBlock = [am.index, closeIdx];
        break;
      }
    }
  }

  // 3. Inject an added component TP_REVB near the first component
  let addX = isInch ? 0.4 : 10;
  let addY = isInch ? 0.4 : 10;
  const compMatch = /<Component\b([^>]*)>([\s\S]*?)<\/Component>/i.exec(out);
  if (compMatch) {
    const locMatch = /<Location\b[^>]*x="(-?\d+(?:\.\d+)?)"[^>]*y="(-?\d+(?:\.\d+)?)"/i.exec(compMatch[2]);
    const pkgMatch = /packageRef="([^"]+)"/i.exec(compMatch[1]);
    const layerMatch = /layerRef="([^"]+)"/i.exec(compMatch[1]);
    addX = locMatch ? Number(locMatch[1]) + compDx : addX;
    addY = locMatch ? Number(locMatch[2]) + compDy : addY;
    const pkg = pkgMatch?.[1] ?? 'R0603';
    const layer = layerMatch?.[1] ?? 'TOP';
    const addedComp = `\n        <Component refDes="TP_REVB" packageRef="${pkg}" layerRef="${layer}" part="TESTPOINT-REV-B" mountType="SMT" standoff="0" height="${isInch ? '0.016' : '0.4'}"><Location x="${addX.toFixed(3)}" y="${addY.toFixed(3)}"/></Component>`;
    out = out.replace(compMatch[0], `${compMatch[0]}${addedComp}`);
    // Re-locate targetBlock since string length changed above
    if (targetBlock) {
      targetBlock = [targetBlock[0] + addedComp.length, targetBlock[1] + addedComp.length];
      // Verify indices still match </LayerFeature>; fall back safely if component followed LayerFeature
      if (out.slice(targetBlock[1], targetBlock[1] + 15) !== '</LayerFeature>') {
        targetBlock = null;
        for (const name of conductorNames) {
          targetBlock = findLayerFeatureBlock(out, name);
          if (targetBlock) break;
        }
      }
    }
  }

  // 4. Inside the conductor <LayerFeature>, shift first <Line> (or <PolyStepSegment>) and append REVB_TEST copper
  if (targetBlock) {
    const [start, end] = targetBlock;
    let body = out.slice(start, end);
    const lineMatch = /<Line\b[^>]*\bendY="(-?\d+(?:\.\d+)?)"[^>]*>/i.exec(body);
    if (lineMatch) {
      const shifted = lineMatch[0].replace(/endY="(-?\d+(?:\.\d+)?)"/i, (_, v) => {
        return `endY="${(Number(v) + shiftVal).toFixed(4)}"`;
      });
      body = body.replace(lineMatch[0], shifted);
    } else {
      const polyMatch = /<PolyStepSegment\b[^>]*\by="(-?\d+(?:\.\d+)?)"[^>]*>/i.exec(body);
      if (polyMatch) {
        const shifted = polyMatch[0].replace(/y="(-?\d+(?:\.\d+)?)"/i, (_, v) => {
          return `y="${(Number(v) + shiftVal).toFixed(4)}"`;
        });
        body = body.replace(polyMatch[0], shifted);
      }
    }
    const addedCopper = `<Set net="REVB_TEST"><Features><Location x="0" y="0"/><Polyline><PolyBegin x="${addX.toFixed(3)}" y="${addY.toFixed(3)}"/><PolyStepSegment x="${(addX + traceDx).toFixed(3)}" y="${(addY + traceDy).toFixed(3)}"/><LineDesc lineEnd="ROUND" lineWidth="${traceWidth}"/></Polyline></Features></Set>`;
    out = out.slice(0, start) + body + addedCopper + out.slice(end);
  }

  return out;
}

export function serializeDiffReportCsv(report: BoardDiffReport): string {
  const headers = ['Category', 'Status', 'Identifier', 'Detail'];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const b of report.bomDeltas) {
    lines.push(['BOM', b.status.toUpperCase(), b.refDes, b.detail].map(escapeCsvCell).join(','));
  }
  for (const n of report.netDeltas) {
    const detail = [
      n.addedPins.length ? `+${n.addedPins.join(' ')}` : '',
      n.removedPins.length ? `-${n.removedPins.join(' ')}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    lines.push(['NET', n.status.toUpperCase(), n.netName, detail].map(escapeCsvCell).join(','));
  }
  for (const s of report.stackupDeltas) {
    lines.push(['STACKUP', s.status.toUpperCase(), s.layerName, s.detail].map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}
