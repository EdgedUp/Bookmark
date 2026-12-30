import type { IpcBoardGeometry, IpcHoleFeature } from '../../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../../core/pluginTypes';
import { SpatialIndex, type SpatialEntry } from '../../../core/spatialIndex';
import { expandArcSegment } from '../../../core/geometry/arcSegment';
import {
  bboxOfPoints,
  DrcCancelledError,
  isDummyNetName,
  nowMs,
  pointInPolygon,
  pointToPolygonEdgeDist,
  pointToRectDist,
  pointToSegmentDist,
  rectCorners,
  rectToRectDist,
  segmentToRectDist,
  segmentToSegmentDist,
  type ClearancePair,
  type ComponentIndexEntry,
  type CopperItem,
  type CopperLayerData,
  type DrcCheckOptions,
  type DrcContext,
  type DrcRuleConfig,
  type DrcSharedComputationId,
  type DrcSpatialIndexId,
  type DrcViolationInput,
  type HoleIndexEntry,
  type LocalBox,
  type OrientedRect,
  type PlaneSolidEntry,
  type ProfileData,
} from './types';

function rotateLocalBox(b: LocalBox, cx: number, cy: number, cosRaw: number, sinRaw: number): LocalBox {
  const lcx = (b.minX + b.maxX) / 2;
  const lcy = (b.minY + b.maxY) / 2;
  const rx = Math.max(0.05, (b.maxX - b.minX) / 2);
  const ry = Math.max(0.05, (b.maxY - b.minY) / 2);
  const wcx = cx + lcx * cosRaw - lcy * sinRaw;
  const wcy = cy + lcx * sinRaw + lcy * cosRaw;
  const absCos = Math.abs(cosRaw);
  const absSin = Math.abs(sinRaw);
  const hx = rx * absCos + ry * absSin;
  const hy = rx * absSin + ry * absCos;
  return { minX: wcx - hx, minY: wcy - hy, maxX: wcx + hx, maxY: wcy + hy };
}

function decomposePinCross(
  pinPts: ReadonlyArray<{ x: number; y: number; widthMm?: number; heightMm?: number }>,
): LocalBox[] | null {
  if (pinPts.length < 8) return null;
  let minPx = Infinity;
  let maxPx = -Infinity;
  let minPy = Infinity;
  let maxPy = -Infinity;
  for (const p of pinPts) {
    if (p.x < minPx) minPx = p.x;
    if (p.x > maxPx) maxPx = p.x;
    if (p.y < minPy) minPy = p.y;
    if (p.y > maxPy) maxPy = p.y;
  }
  const spanX = maxPx - minPx;
  const spanY = maxPy - minPy;
  if (spanX < 1.5 || spanY < 1.5) return null;

  const tolX = spanX * 0.22;
  const tolY = spanY * 0.22;
  const north: Array<{ x: number; y: number; widthMm?: number; heightMm?: number }> = [];
  const south: Array<{ x: number; y: number; widthMm?: number; heightMm?: number }> = [];
  const west: Array<{ x: number; y: number; widthMm?: number; heightMm?: number }> = [];
  const east: Array<{ x: number; y: number; widthMm?: number; heightMm?: number }> = [];
  let interiorCount = 0;
  for (const p of pinPts) {
    const isN = p.y >= maxPy - tolY;
    const isS = p.y <= minPy + tolY;
    const isW = p.x <= minPx + tolX;
    const isE = p.x >= maxPx - tolX;
    if (!isN && !isS && !isW && !isE) {
      interiorCount++;
      continue;
    }
    if (isN) north.push(p);
    if (isS) south.push(p);
    if (isW) west.push(p);
    if (isE) east.push(p);
  }

  if (
    interiorCount > Math.max(4, pinPts.length * 0.2) ||
    north.length < 2 ||
    south.length < 2 ||
    west.length < 2 ||
    east.length < 2
  ) {
    return null;
  }

  const bankBox = (
    group: ReadonlyArray<{ x: number; y: number; widthMm?: number; heightMm?: number }>,
  ): LocalBox => {
    let bx0 = Infinity;
    let by0 = Infinity;
    let bx1 = -Infinity;
    let by1 = -Infinity;
    for (const p of group) {
      const hw = Math.max(0.1, (p.widthMm ?? 0.35) / 2);
      const hh = Math.max(0.1, (p.heightMm ?? 0.35) / 2);
      if (p.x - hw < bx0) bx0 = p.x - hw;
      if (p.y - hh < by0) by0 = p.y - hh;
      if (p.x + hw > bx1) bx1 = p.x + hw;
      if (p.y + hh > by1) by1 = p.y + hh;
    }
    return { minX: bx0, minY: by0, maxX: bx1, maxY: by1 };
  };

  const nBox = bankBox(north);
  const sBox = bankBox(south);
  const wBox = bankBox(west);
  const eBox = bankBox(east);
  const boxes: LocalBox[] = [nBox, sBox, wBox, eBox];
  const bodyMinX = Math.min(wBox.maxX, eBox.minX);
  const bodyMaxX = Math.max(wBox.maxX, eBox.minX);
  const bodyMinY = Math.min(sBox.maxY, nBox.minY);
  const bodyMaxY = Math.max(sBox.maxY, nBox.minY);
  if (bodyMaxX > bodyMinX + 0.1 && bodyMaxY > bodyMinY + 0.1) {
    boxes.push({ minX: bodyMinX, minY: bodyMinY, maxX: bodyMaxX, maxY: bodyMaxY });
  }
  return boxes;
}

export function createDrcContext(
  geometry: IpcBoardGeometry,
  bomRows: readonly BomRow[],
  nets: readonly NetSummary[],
  pins: readonly PinSummary[],
  config: DrcRuleConfig,
  options: DrcCheckOptions = {},
): DrcContext {
  const cancelCheckInterval = Math.max(1, options.cancelCheckInterval ?? 1024);
  const checkCancelled = (iteration: number) => {
    if (!options.isCancelled) return;
    if (iteration === 0 || iteration % cancelCheckInterval === 0) {
      if (options.isCancelled()) throw new DrcCancelledError();
    }
  };

  const builtIndexes: DrcSpatialIndexId[] = [];
  const indexTimingsMs: Partial<Record<DrcSpatialIndexId, number>> = {};
  const recordBuild = <T>(id: DrcSpatialIndexId, fn: () => T): T => {
    const t0 = nowMs();
    const result = fn();
    builtIndexes.push(id);
    indexTimingsMs[id] = Number((nowMs() - t0).toFixed(2));
    return result;
  };

  // Shared net summary maps (single lightweight pass each, shared by ERC & width rules).
  const netTraceCounts = new Map<string, number>();
  for (const seg of geometry.traces) {
    if (seg.net) netTraceCounts.set(seg.net, (netTraceCounts.get(seg.net) ?? 0) + 1);
  }
  const netPolygonCounts = new Map<string, number>();
  for (const poly of geometry.polygons ?? []) {
    if (!poly.net || poly.isHole) continue;
    netPolygonCounts.set(poly.net, (netPolygonCounts.get(poly.net) ?? 0) + 1);
  }
  const netPadCounts = new Map<string, number>();
  for (const pad of geometry.pads) {
    if (!pad.net) continue;
    netPadCounts.set(pad.net, (netPadCounts.get(pad.net) ?? 0) + 1);
  }
  const pinsByNet = new Map<string, number>();
  for (const p of pins) {
    if (!p.netName) continue;
    pinsByNet.set(p.netName, (pinsByNet.get(p.netName) ?? 0) + 1);
  }

  // Canonical conductor layer ordering (shared by clearance, hole-clearance, thermal-relief).
  const conductorOrder = new Map<string, number>();
  geometry.conductorLayers.forEach((name, idx) => conductorOrder.set(name.toLowerCase(), idx));
  const lastConductorIdx = Math.max(0, geometry.conductorLayers.length - 1);

  const spanOf = (h: IpcHoleFeature): [number, number] => {
    if (!h.fromLayer && !h.toLayer) return [0, lastConductorIdx];
    const i1 = h.fromLayer ? conductorOrder.get(h.fromLayer.toLowerCase()) : undefined;
    const i2 = h.toLayer ? conductorOrder.get(h.toLayer.toLowerCase()) : undefined;
    if (i1 === undefined && i2 === undefined) return [0, lastConductorIdx];
    if (i1 !== undefined && i2 === undefined) return [i1, i1];
    if (i1 === undefined && i2 !== undefined) return [i2, i2];
    return [Math.min(i1!, i2!), Math.max(i1!, i2!)];
  };

  const spansOverlap = (a: IpcHoleFeature, b: IpcHoleFeature): boolean => {
    const [loA, hiA] = spanOf(a);
    const [loB, hiB] = spanOf(b);
    return loA <= hiB && loB <= hiA;
  };

  const holeIntersectsLayer = (h: IpcHoleFeature, targetLayer: string): boolean => {
    if (!h.fromLayer && !h.toLayer) return true;
    const idx = conductorOrder.get(targetLayer.toLowerCase());
    if (idx === undefined) return true;
    const [lo, hi] = spanOf(h);
    return idx >= lo && idx <= hi;
  };

  // Lazy cached indexes
  let profileCache: ProfileData | null = null;
  let copperCache: CopperLayerData | null = null;
  // Deduped worst pair per location/net-pair; violation objects are streamed
  // from this cache per rule and never materialized as a full list.
  let clearanceCache: ClearancePair[] | null = null;
  const sharedTimingsMs: Partial<Record<DrcSharedComputationId, number>> = {};
  let holeIndexCache: { entries: SpatialEntry<HoleIndexEntry>[]; tree: SpatialIndex<HoleIndexEntry> | null } | null = null;
  let planeSolidsCache: Map<string, PlaneSolidEntry[]> | null = null;
  let componentIndexCache: { entries: SpatialEntry<ComponentIndexEntry>[]; tree: SpatialIndex<ComponentIndexEntry> | null } | null = null;

  const getProfile = (): ProfileData => {
    if (profileCache) return profileCache;
    profileCache = recordBuild('profile', () => {
      const profileOutlines = (geometry.profileOutlines && geometry.profileOutlines.length > 0
        ? geometry.profileOutlines
        : [geometry.profileOutline]
      ).filter((ring) => ring.length >= 3);
      const profileCutouts = (geometry.profileCutouts ?? []).filter((ring) => ring.length >= 3);
      const hasProfile = profileOutlines.length > 0;
      let profileMinX = Infinity;
      let profileMaxX = -Infinity;
      let profileMinY = Infinity;
      let profileMaxY = -Infinity;
      if (hasProfile) {
        for (const ring of profileOutlines) {
          for (const p of ring) {
            if (p.x < profileMinX) profileMinX = p.x;
            if (p.x > profileMaxX) profileMaxX = p.x;
            if (p.y < profileMinY) profileMinY = p.y;
            if (p.y > profileMaxY) profileMaxY = p.y;
          }
        }
      }
      const isPointInsideBoard = (x: number, y: number): boolean => {
        if (!hasProfile) return true;
        if (x < profileMinX || x > profileMaxX || y < profileMinY || y > profileMaxY) return false;
        if (!profileOutlines.some((ring) => pointInPolygon(x, y, ring))) return false;
        return !profileCutouts.some((ring) => pointInPolygon(x, y, ring));
      };
      return {
        profileOutlines,
        profileCutouts,
        hasProfile,
        edgeRings: hasProfile ? [...profileOutlines, ...profileCutouts] : [],
        isPointInsideBoard,
      };
    });
    return profileCache;
  };

  const getCopperLayerData = (): CopperLayerData => {
    if (copperCache) return copperCache;
    copperCache = recordBuild('copperByLayer', () => {
      const resolveLayerIdx = (layerName: string | undefined): number | null => {
        if (!layerName) return null;
        const s = layerName.trim().toLowerCase();
        if (/(?:mask|silk|paste|solder|legend|fab|assembly|courtyard)/.test(s)) return null;
        const n = geometry.conductorLayers.length;
        if (n === 0) return null;
        const aliasM = /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via)_?(\d+)(?:[^0-9]|$)/.exec(s);
        if (aliasM) {
          const idx = Number(aliasM[1]);
          if (idx >= 1 && idx <= n) return idx - 1;
        }
        const exact = conductorOrder.get(s);
        if (exact !== undefined) return exact;
        if (s === 'f.cu' || s === 'top' || s === 'gtl') return 0;
        if (s === 'b.cu' || s === 'bot' || s === 'bottom' || s === 'gbl') return n - 1;
        const inM = /(?:^|[^a-z])(?:in|inner)_?(\d+)(?:\.cu|[^0-9]|$)/.exec(s);
        if (inM) {
          const num = Number(inM[1]);
          return num >= 1 && num < n ? num : null;
        }
        for (const re of [
          /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via|layer|cu|sig|signal|plane)_?(\d+)(?:[^0-9]|$)/,
          /(?:^|[^a-z])l(\d+)(?:\.cu|[^0-9]|$)/,
        ]) {
          const m = re.exec(s);
          if (m) {
            const idx = Number(m[1]);
            return idx >= 1 && idx <= n ? idx - 1 : null;
          }
        }
        if (/^top(?:_|$)/.test(s)) return 0;
        if (/^(?:bot|bottom)(?:_|$)/.test(s)) return n - 1;
        return null;
      };
      const layerKeyOf = (layerName: string | undefined): string => {
        const idx = resolveLayerIdx(layerName);
        if (idx !== null) return `L${idx}`;
        return `N:${(layerName ?? '').trim().toLowerCase()}`;
      };
      const layerDisplayOf = (key: string, fallback: string): string =>
        key.startsWith('L') ? geometry.conductorLayers[Number(key.slice(1))] ?? fallback : fallback;
      const spanLayerKeys = (fromLayer?: string, toLayer?: string): string[] | null => {
        if (!fromLayer && !toLayer) return null;
        const i1 = resolveLayerIdx(fromLayer);
        const i2 = resolveLayerIdx(toLayer);
        if (fromLayer && toLayer && (i1 === null || i2 === null)) return null;
        if (i1 === null && i2 === null) return null;
        const lo = Math.min(i1 ?? i2!, i2 ?? i1!);
        const hi = Math.max(i1 ?? i2!, i2 ?? i1!);
        const keys: string[] = [];
        for (let i = lo; i <= hi; i++) keys.push(`L${i}`);
        return keys;
      };
      const allConductorKeys = geometry.conductorLayers.map((_, i) => `L${i}`);

      const itemsByLayer = new Map<string, CopperItem[]>();
      const addItem = (item: CopperItem) => {
        const list = itemsByLayer.get(item.layerKey) ?? [];
        list.push(item);
        itemsByLayer.set(item.layerKey, list);
      };

      for (let ti = 0; ti < geometry.traces.length; ti++) {
        checkCancelled(ti);
        const seg = geometry.traces[ti];
        if (!seg.net) continue;
        for (const part of expandArcSegment(seg)) {
          const hw = Math.max(0, part.widthMm) / 2;
          const key = layerKeyOf(part.layerName);
          addItem({
            kind: 'trace',
            net: part.net,
            label: `Trace (${part.net})`,
            layerKey: key,
            layerName: layerDisplayOf(key, part.layerName),
            minX: Math.min(part.x1, part.x2) - hw,
            minY: Math.min(part.y1, part.y2) - hw,
            maxX: Math.max(part.x1, part.x2) + hw,
            maxY: Math.max(part.y1, part.y2) + hw,
            cx: (part.x1 + part.x2) / 2,
            cy: (part.y1 + part.y2) / 2,
            seg: part,
            checkAllNets: isDummyNetName(part.net),
          });
        }
      }

      const padShape = (pad: (typeof geometry.pads)[number]): { circleR?: number; rect?: OrientedRect; extent: number } | null => {
        const w = pad.widthMm ?? 0;
        const h = pad.heightMm ?? 0;
        const d = pad.diameterMm ?? 0;
        const tol = Math.max(0.01, 0.02 * Math.max(w, h, d));
        if (d > 0 && (!(w > 0 && h > 0) || (Math.abs(w - d) <= tol && Math.abs(h - d) <= tol))) {
          return { circleR: d / 2, extent: d / 2 };
        }
        if (w > 0 && h > 0) {
          const theta = ((pad.rotationDeg ?? 0) * Math.PI) / 180;
          return {
            rect: { cx: pad.x, cy: pad.y, halfW: w / 2, halfH: h / 2, cos: Math.cos(theta), sin: Math.sin(theta) },
            extent: Math.hypot(w, h) / 2,
          };
        }
        const only = Math.max(w, h, d);
        return only > 0 ? { circleR: only / 2, extent: only / 2 } : null;
      };

      const knownLayerKeys = new Set<string>([
        ...allConductorKeys,
        ...geometry.traces.map((t) => layerKeyOf(t.layerName)),
        ...(geometry.polygons ?? []).map((p) => layerKeyOf(p.layerName)),
      ]);
      const solidsByLayerKey = new Map<string, Array<{ net: string; points: ReadonlyArray<{ x: number; y: number }>; bb: LocalBox }>>();
      const cutoutsByLayerKey = new Map<string, Array<{ points: ReadonlyArray<{ x: number; y: number }>; bb: LocalBox }>>();
      for (const poly of geometry.polygons ?? []) {
        if (poly.points.length < 3) continue;
        const k = layerKeyOf(poly.layerName);
        const entry = { net: poly.net, points: poly.points, bb: bboxOfPoints(poly.points) };
        const map = poly.isHole ? cutoutsByLayerKey : solidsByLayerKey;
        const list = map.get(k) ?? [];
        list.push(entry);
        map.set(k, list);
      }

      const foreignPourState = (layerKey: string, net: string, x: number, y: number): 'cutout' | 'solid' | null => {
        let covered = false;
        for (const poly of solidsByLayerKey.get(layerKey) ?? []) {
          if (poly.net && poly.net === net) continue;
          const bb = poly.bb;
          if (x < bb.minX || x > bb.maxX || y < bb.minY || y > bb.maxY) continue;
          if (!pointInPolygon(x, y, poly.points)) continue;
          covered = true;
          for (const cut of cutoutsByLayerKey.get(layerKey) ?? []) {
            const cb = cut.bb;
            if (x < cb.minX || x > cb.maxX || y < cb.minY || y > cb.maxY) continue;
            if (pointInPolygon(x, y, cut.points)) return 'cutout';
          }
        }
        return covered ? 'solid' : null;
      };

      const padItemXY = new Set<string>();
      for (let pi = 0; pi < geometry.pads.length; pi++) {
        checkCancelled(pi);
        const pad = geometry.pads[pi];
        if (!pad.net) continue;
        const shape = padShape(pad);
        if (!shape) continue;
        let keys: string[];
        const span = spanLayerKeys(pad.fromLayer, pad.toLayer);
        if (pad.layerName && resolveLayerIdx(pad.layerName) !== null) keys = [layerKeyOf(pad.layerName)];
        else if (span) keys = span;
        else if (pad.layerName) {
          if (!knownLayerKeys.has(layerKeyOf(pad.layerName))) continue;
          keys = [layerKeyOf(pad.layerName)];
        } else {
          keys = allConductorKeys.length
            ? [...new Set([allConductorKeys[0], allConductorKeys[allConductorKeys.length - 1]])]
            : ['N:'];
        }
        keys = keys.filter((key) => {
          if (foreignPourState(key, pad.net, pad.x, pad.y) !== 'solid') return true;
          const idx = key.startsWith('L') ? Number(key.slice(1)) : -1;
          const isInternal = idx > 0 && idx < geometry.conductorLayers.length - 1;
          return !((pad.padUsage ?? '').toUpperCase() === 'VIA' || isInternal);
        });
        if (!keys.length) continue;
        for (const key of keys) {
          padItemXY.add(`${key}|${Math.round(pad.x * 1000)}|${Math.round(pad.y * 1000)}`);
          addItem({
            kind: 'pad',
            net: pad.net,
            label: `Pad (${pad.net})${pad.componentRef ? ` ${pad.componentRef}` : ''}`,
            layerKey: key,
            layerName: layerDisplayOf(key, pad.layerName || 'all layers'),
            minX: pad.x - shape.extent,
            minY: pad.y - shape.extent,
            maxX: pad.x + shape.extent,
            maxY: pad.y + shape.extent,
            cx: pad.x,
            cy: pad.y,
            circleR: shape.circleR,
            rect: shape.rect,
            checkAllNets: isDummyNetName(pad.net),
          });
        }
      }

      // Precompute solid bboxes and layer keys once (avoids O(cutouts * solids) bbox recomputation).
      const solidPolys = (geometry.polygons ?? [])
        .filter((p) => !p.isHole && p.net && p.points.length >= 3)
        .map((poly) => ({
          poly,
          layerKey: layerKeyOf(poly.layerName),
          bb: bboxOfPoints(poly.points),
        }));
      const cutoutPolys = (geometry.polygons ?? []).filter((p) => p.isHole && p.points.length >= 3);
      const cutoutsBySolid = new Map<number, Array<ReadonlyArray<{ x: number; y: number }>>>();
      const layerWideCutouts = new Map<string, Array<ReadonlyArray<{ x: number; y: number }>>>();
      for (let ci = 0; ci < cutoutPolys.length; ci++) {
        checkCancelled(ci);
        const cut = cutoutPolys[ci];
        const cutKey = layerKeyOf(cut.layerName);
        const bb = bboxOfPoints(cut.points);
        const ccx = (bb.minX + bb.maxX) / 2;
        const ccy = (bb.minY + bb.maxY) / 2;
        let assigned = false;
        for (let si = 0; si < solidPolys.length; si++) {
          const solidEntry = solidPolys[si];
          if (solidEntry.layerKey !== cutKey) continue;
          if (cut.net && solidEntry.poly.net !== cut.net) continue;
          const sb = solidEntry.bb;
          if (ccx < sb.minX || ccx > sb.maxX || ccy < sb.minY || ccy > sb.maxY) continue;
          if (!pointInPolygon(ccx, ccy, solidEntry.poly.points)) continue;
          const list = cutoutsBySolid.get(si) ?? [];
          list.push(cut.points);
          cutoutsBySolid.set(si, list);
          assigned = true;
        }
        if (!assigned) {
          const list = layerWideCutouts.get(cutKey) ?? [];
          list.push(cut.points);
          layerWideCutouts.set(cutKey, list);
        }
      }
      for (let si = 0; si < solidPolys.length; si++) {
        const { poly, layerKey: key, bb } = solidPolys[si];
        addItem({
          kind: 'polygon',
          net: poly.net,
          label: `polygon (${poly.net})`,
          layerKey: key,
          layerName: layerDisplayOf(key, poly.layerName),
          ...bb,
          cx: (bb.minX + bb.maxX) / 2,
          cy: (bb.minY + bb.maxY) / 2,
          points: poly.points,
          cutouts: [...(cutoutsBySolid.get(si) ?? []), ...(layerWideCutouts.get(key) ?? [])],
          checkAllNets: isDummyNetName(poly.net),
        });
      }

      const padDiamByLayerXY = new Map<string, number>();
      for (const pad of geometry.pads) {
        if (!pad.layerName) continue;
        const d = Math.max(pad.diameterMm ?? 0, pad.widthMm ?? 0, pad.heightMm ?? 0);
        if (!(d > 0)) continue;
        const k = `${layerKeyOf(pad.layerName)}|${Math.round(pad.x * 1000)}|${Math.round(pad.y * 1000)}`;
        padDiamByLayerXY.set(k, Math.max(padDiamByLayerXY.get(k) ?? 0, d));
      }
      for (let hi = 0; hi < geometry.holes.length; hi++) {
        checkCancelled(hi);
        const hole = geometry.holes[hi];
        const isNonPlated = !hole.net || hole.platingStatus === 'NONPLATED';
        if (!(hole.diameterMm > 0)) continue;
        const span = spanLayerKeys(hole.fromLayer, hole.toLayer);
        const keys = span ?? [...new Set([...allConductorKeys, ...itemsByLayer.keys()])];
        const spanTag = !hole.fromLayer && !hole.toLayer ? '[TH]' : `[${hole.fromLayer ?? '?'}–${hole.toLayer ?? '?'}]`;
        for (const key of keys) {
          let effD = hole.diameterMm;
          if (!isNonPlated) {
            const xyKey = `${key}|${Math.round(hole.x * 1000)}|${Math.round(hole.y * 1000)}`;
            const matchD = padDiamByLayerXY.get(xyKey);
            const idx = key.startsWith('L') ? Number(key.slice(1)) : -1;
            const isOuter = idx === 0 || idx === geometry.conductorLayers.length - 1;
            const spanLo = span?.[0];
            const spanHi = span?.[span.length - 1];
            const isSpanEndpoint = !!span && (key === spanLo || key === spanHi);
            const pourState = foreignPourState(key, hole.net, hole.x, hole.y);
            if (padItemXY.has(xyKey)) effD = hole.diameterMm;
            else if (pourState === 'solid') effD = hole.diameterMm;
            else if (matchD && pourState !== 'cutout') effD = Math.max(hole.diameterMm, matchD);
            else if (isOuter || isSpanEndpoint || geometry.pads.length === 0 || pourState === 'cutout') {
              effD = Math.max(hole.diameterMm, hole.padDiameterMm ?? 0, matchD ?? 0);
            }
          }
          addItem({
            kind: 'hole',
            net: hole.net,
            label: hole.net ? `Via/Hole (${hole.net}) ${spanTag}` : `NPTH drill ${spanTag}`,
            layerKey: key,
            layerName: layerDisplayOf(key, key),
            minX: hole.x - effD / 2,
            minY: hole.y - effD / 2,
            maxX: hole.x + effD / 2,
            maxY: hole.y + effD / 2,
            cx: hole.x,
            cy: hole.y,
            circleR: effD / 2,
            holeSpanTag: spanTag,
            checkAllNets: isNonPlated || isDummyNetName(hole.net),
          });
        }
      }

      const treesByLayer = new Map<string, SpatialIndex<{ idx: number; item: CopperItem }>>();
      for (const [key, items] of itemsByLayer.entries()) {
        if (items.length < 2) continue;
        const entries: SpatialEntry<{ idx: number; item: CopperItem }>[] = items.map((item, idx) => ({
          minX: item.minX,
          minY: item.minY,
          maxX: item.maxX,
          maxY: item.maxY,
          item: { idx, item },
        }));
        treesByLayer.set(key, SpatialIndex.bulkLoad(entries));
      }

      return { itemsByLayer, treesByLayer };
    });
    return copperCache;
  };

  const computeClearancePairs = (): ClearancePair[] => {
    if (clearanceCache) return clearanceCache;
    const sharedT0 = nowMs();
    const { itemsByLayer, treesByLayer } = getCopperLayerData();
    const minClear = config.minTraceClearanceMm;
    const cutoutBboxCache = new WeakMap<object, LocalBox>();
    const cachedBbox = (pts: ReadonlyArray<{ x: number; y: number }>) => {
      let bb = cutoutBboxCache.get(pts);
      if (!bb) {
        bb = bboxOfPoints(pts);
        cutoutBboxCache.set(pts, bb);
      }
      return bb;
    };
    const inCutout = (item: CopperItem, x: number, y: number): ReadonlyArray<{ x: number; y: number }> | null => {
      for (const cut of item.cutouts ?? []) {
        const bb = cachedBbox(cut);
        if (x < bb.minX || x > bb.maxX || y < bb.minY || y > bb.maxY) continue;
        if (pointInPolygon(x, y, cut)) return cut;
      }
      return null;
    };
    const inRegion = (item: CopperItem, x: number, y: number): boolean =>
      !!item.points && pointInPolygon(x, y, item.points) && !inCutout(item, x, y);
    const edgeDistCapped = (
      pts: ReadonlyArray<{ x: number; y: number }>,
      distToEdge: (a: { x: number; y: number }, b: { x: number; y: number }) => number,
    ): number => {
      let min = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const d = distToEdge(pts[i], pts[(i + 1) % pts.length]);
        if (d < min) min = d;
        if (min === 0) return 0;
      }
      return min;
    };
    const shapeToPolygonGap = (shape: CopperItem, poly: CopperItem): number => {
      const pts = poly.points!;
      if (shape.kind === 'trace' && shape.seg) {
        const s = shape.seg;
        const hw = Math.max(0, s.widthMm) / 2;
        const crosses = edgeDistCapped(pts, (a, b) => segmentToSegmentDist(s.x1, s.y1, s.x2, s.y2, a.x, a.y, b.x, b.y)) === 0;
        if (inRegion(poly, s.x1, s.y1) || inRegion(poly, s.x2, s.y2) || (crosses && !inCutout(poly, shape.cx, shape.cy))) {
          if (inRegion(poly, s.x1, s.y1) || inRegion(poly, s.x2, s.y2)) return -hw;
          let contact = false;
          for (let i = 0; i < pts.length && !contact; i++) {
            const a = pts[i];
            const b = pts[(i + 1) % pts.length];
            if (segmentToSegmentDist(s.x1, s.y1, s.x2, s.y2, a.x, a.y, b.x, b.y) > 0) continue;
            for (const t of [0.25, 0.5, 0.75]) {
              const x = s.x1 + (s.x2 - s.x1) * t;
              const y = s.y1 + (s.y2 - s.y1) * t;
              if (inRegion(poly, x, y)) { contact = true; break; }
            }
            if (!inCutout(poly, a.x, a.y) && !inCutout(poly, b.x, b.y)) contact = true;
          }
          if (contact) return -hw;
        }
        let min = edgeDistCapped(pts, (a, b) => segmentToSegmentDist(s.x1, s.y1, s.x2, s.y2, a.x, a.y, b.x, b.y));
        for (const cut of (poly.cutouts ?? []).filter((c) => {
          const cb = cachedBbox(c);
          return cb.maxX >= shape.minX - 1 && cb.minX <= shape.maxX + 1 && cb.maxY >= shape.minY - 1 && cb.minY <= shape.maxY + 1;
        })) {
          min = Math.min(min, edgeDistCapped(cut, (a, b) => segmentToSegmentDist(s.x1, s.y1, s.x2, s.y2, a.x, a.y, b.x, b.y)));
        }
        return min - hw;
      }
      if (shape.rect) {
        const r = shape.rect;
        const corners = rectCorners(r);
        const overlaps =
          corners.some((p) => inRegion(poly, p.x, p.y)) ||
          pts.some((p) => pointToRectDist(p.x, p.y, r) === 0 && !inCutout(poly, p.x, p.y)) ||
          edgeDistCapped(pts, (a, b) => segmentToRectDist(a.x, a.y, b.x, b.y, r)) === 0;
        if (overlaps) {
          const cut = inCutout(poly, r.cx, r.cy);
          if (cut && corners.every((p) => pointInPolygon(p.x, p.y, cut))) {
            return edgeDistCapped(cut, (a, b) => segmentToRectDist(a.x, a.y, b.x, b.y, r));
          }
          if (!cut || corners.some((p) => inRegion(poly, p.x, p.y))) return -Math.min(r.halfW, r.halfH);
        }
        let min = edgeDistCapped(pts, (a, b) => segmentToRectDist(a.x, a.y, b.x, b.y, r));
        for (const cut of (poly.cutouts ?? []).filter((c) => {
          const cb = cachedBbox(c);
          return cb.maxX >= shape.minX - 1 && cb.minX <= shape.maxX + 1 && cb.maxY >= shape.minY - 1 && cb.minY <= shape.maxY + 1;
        })) {
          min = Math.min(min, edgeDistCapped(cut, (a, b) => segmentToRectDist(a.x, a.y, b.x, b.y, r)));
        }
        return min;
      }
      const r = shape.circleR ?? 0;
      const cut = inCutout(poly, shape.cx, shape.cy);
      if (cut) return pointToPolygonEdgeDist(shape.cx, shape.cy, cut) - r;
      if (pointInPolygon(shape.cx, shape.cy, pts)) return -(pointToPolygonEdgeDist(shape.cx, shape.cy, pts) + r);
      let min = pointToPolygonEdgeDist(shape.cx, shape.cy, pts);
      for (const c of poly.cutouts ?? []) min = Math.min(min, pointToPolygonEdgeDist(shape.cx, shape.cy, c));
      return min - r;
    };
    const segSegCapped = (p: { x: number; y: number }, q: { x: number; y: number }, u: { x: number; y: number }, v: { x: number; y: number }): number => {
      const gx = Math.max(0, Math.max(Math.min(p.x, q.x) - Math.max(u.x, v.x), Math.min(u.x, v.x) - Math.max(p.x, q.x)));
      const gy = Math.max(0, Math.max(Math.min(p.y, q.y) - Math.max(u.y, v.y), Math.min(u.y, v.y) - Math.max(p.y, q.y)));
      if (Math.hypot(gx, gy) >= Math.max(minClear, 0.001)) return Math.hypot(gx, gy);
      return segmentToSegmentDist(p.x, p.y, q.x, q.y, u.x, u.y, v.x, v.y);
    };
    const polygonToPolygonGap = (a: CopperItem, b: CopperItem): number => {
      const aPts = a.points!;
      const bPts = b.points!;
      const overlaps =
        aPts.some((p) => inRegion(b, p.x, p.y)) ||
        bPts.some((p) => inRegion(a, p.x, p.y)) ||
        edgeDistCapped(aPts, (p, q) => edgeDistCapped(bPts, (u, v) => segSegCapped(p, q, u, v))) === 0;
      if (overlaps) {
        const sampleIn = (from: CopperItem, to: CopperItem): boolean => {
          const fp = from.points!;
          for (let i = 0; i < fp.length; i++) {
            const p = fp[i];
            const q = fp[(i + 1) % fp.length];
            for (const t of [0, 0.25, 0.5, 0.75]) {
              if (inRegion(to, p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t)) return true;
            }
          }
          return false;
        };
        if (sampleIn(a, b) || sampleIn(b, a)) return -0.001;
      }
      let min = edgeDistCapped(aPts, (p, q) => edgeDistCapped(bPts, (u, v) => segSegCapped(p, q, u, v)));
      for (const cut of a.cutouts ?? []) {
        min = Math.min(min, edgeDistCapped(cut, (p, q) => edgeDistCapped(bPts, (u, v) => segSegCapped(p, q, u, v))));
      }
      for (const cut of b.cutouts ?? []) {
        min = Math.min(min, edgeDistCapped(aPts, (p, q) => edgeDistCapped(cut, (u, v) => segSegCapped(p, q, u, v))));
      }
      return min;
    };
    const copperGap = (a: CopperItem, b: CopperItem): number => {
      if (a.kind === 'polygon' && b.kind === 'polygon') return polygonToPolygonGap(a, b);
      if (a.kind === 'polygon') return shapeToPolygonGap(b, a);
      if (b.kind === 'polygon') return shapeToPolygonGap(a, b);
      if (a.kind === 'trace' && b.kind === 'trace') {
        const sa = a.seg!;
        const sb = b.seg!;
        return segmentToSegmentDist(sa.x1, sa.y1, sa.x2, sa.y2, sb.x1, sb.y1, sb.x2, sb.y2) - (sa.widthMm + sb.widthMm) / 2;
      }
      if (a.kind === 'trace' || b.kind === 'trace') {
        const trace = a.kind === 'trace' ? a : b;
        const other = a.kind === 'trace' ? b : a;
        const s = trace.seg!;
        const hw = Math.max(0, s.widthMm) / 2;
        if (other.rect) return segmentToRectDist(s.x1, s.y1, s.x2, s.y2, other.rect) - hw;
        return pointToSegmentDist(other.cx, other.cy, s.x1, s.y1, s.x2, s.y2) - (other.circleR ?? 0) - hw;
      }
      if (a.rect && b.rect) return rectToRectDist(a.rect, b.rect);
      if (a.rect) return pointToRectDist(b.cx, b.cy, a.rect) - (b.circleR ?? 0);
      if (b.rect) return pointToRectDist(a.cx, a.cy, b.rect) - (a.circleR ?? 0);
      return Math.hypot(a.cx - b.cx, a.cy - b.cy) - (a.circleR ?? 0) - (b.circleR ?? 0);
    };

    const worst = new Map<string, { a: CopperItem; b: CopperItem; gap: number; x: number; y: number }>();
    let iter = 0;
    for (const [key, items] of itemsByLayer.entries()) {
      if (items.length < 2) continue;
      const tree = treesByLayer.get(key);
      if (!tree) continue;
      for (let i = 0; i < items.length; i++) {
        checkCancelled(iter++);
        const a = items[i];
        const candidates = tree.search({
          minX: a.minX - minClear,
          minY: a.minY - minClear,
          maxX: a.maxX + minClear,
          maxY: a.maxY + minClear,
        });
        for (const cand of candidates) {
          if (cand.item.idx <= i) continue;
          const b = cand.item.item;
          if (a.net && b.net && a.net === b.net && !a.checkAllNets && !b.checkAllNets) continue;
          if (!a.net && !a.checkAllNets) continue;
          if (!b.net && !b.checkAllNets) continue;
          const bboxGap = Math.hypot(
            Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX)),
            Math.max(0, Math.max(a.minY - b.maxY, b.minY - a.maxY)),
          );
          if (bboxGap >= minClear && minClear > 0) continue;
          const gap = copperGap(a, b);
          if (!(gap < minClear - 1e-5)) continue;
          const anchor = a.kind === 'pad' || a.kind === 'hole' ? a : b.kind === 'pad' || b.kind === 'hole' ? b : null;
          const x = anchor ? anchor.cx : (a.cx + b.cx) / 2;
          const y = anchor ? anchor.cy : (a.cy + b.cy) / 2;
          const netsPair = [a.net || '__NPTH__', b.net || '__NPTH__'].sort();
          const mapKey = `${a.layerKey}|${netsPair[0]}|${netsPair[1]}|${Math.round(x * 10)}|${Math.round(y * 10)}`;
          const prev = worst.get(mapKey);
          if (!prev || gap < prev.gap) worst.set(mapKey, { a, b, gap, x, y });
        }
      }
    }

    clearanceCache = [...worst.values()];
    sharedTimingsMs.clearance = Number((nowMs() - sharedT0).toFixed(2));
    return clearanceCache;
  };

  function* iterateClearanceViolations(
    rule: 'trace-clearance' | 'drill-clearance',
  ): Iterable<DrcViolationInput> {
    const minClear = config.minTraceClearanceMm;
    let i = 0;
    for (const { a, b, gap, x, y } of computeClearancePairs()) {
      checkCancelled(i++);
      const isDrill = a.kind === 'hole' || b.kind === 'hole';
      if ((isDrill ? 'drill-clearance' : 'trace-clearance') !== rule) continue;
      const detail = gap < 0 ? `overlap ${Math.abs(gap).toFixed(3)} mm` : `clearance ${gap.toFixed(3)} mm`;
      yield {
        rule,
        severity: gap < minClear * (isDrill ? 0.5 : 0.6) ? 'error' : 'warning',
        message: `${a.label} ${detail} to ${b.label} on ${a.layerName} < ${minClear.toFixed(3)} mm`,
        measuredMm: Math.max(0, gap),
        limitMm: minClear,
        layerName: a.layerName,
        netName: a.net || b.net || undefined,
        xMm: x,
        yMm: y,
        targetIds: [a.net ? `net/${a.net}` : '', b.net ? `net/${b.net}` : ''].filter(Boolean),
      };
    }
  }

  // Shared single hole R-tree reused by both hole-clearance and thermal-relief!
  const getHoleIndex = () => {
    if (holeIndexCache) return holeIndexCache;
    holeIndexCache = recordBuild('holes', () => {
      const entries: SpatialEntry<HoleIndexEntry>[] = geometry.holes
        .map((h, idx) => ({ h, idx, r: Math.max(0, h.diameterMm / 2) }))
        .filter((e) => e.r > 0)
        .map(({ h, idx, r }) => ({
          minX: h.x - r,
          minY: h.y - r,
          maxX: h.x + r,
          maxY: h.y + r,
          item: { h, idx, r },
        }));
      return {
        entries,
        tree: entries.length > 0 ? SpatialIndex.bulkLoad(entries) : null,
      };
    });
    return holeIndexCache;
  };

  const getPlaneSolidsByLayer = (): Map<string, PlaneSolidEntry[]> => {
    if (planeSolidsCache) return planeSolidsCache;
    planeSolidsCache = recordBuild('planeSolids', () => {
      const map = new Map<string, PlaneSolidEntry[]>();
      for (const p of geometry.polygons ?? []) {
        if (p.isHole || !p.net || p.points.length < 3) continue;
        const bb = bboxOfPoints(p.points);
        if ((bb.maxX - bb.minX) * (bb.maxY - bb.minY) < 25) continue;
        const arr = map.get(p.layerName) ?? [];
        arr.push({ net: p.net, points: p.points, ...bb });
        map.set(p.layerName, arr);
      }
      return map;
    });
    return planeSolidsCache;
  };

  const getComponentIndex = () => {
    if (componentIndexCache) return componentIndexCache;
    componentIndexCache = recordBuild('components', () => {
      const padsByCompRef = new Map<string, Array<{ x: number; y: number; widthMm?: number; heightMm?: number }>>();
      for (const pad of geometry.pads) {
        if (!pad.componentRef) continue;
        const key = pad.componentRef.toUpperCase();
        const list = padsByCompRef.get(key) ?? [];
        list.push({
          x: pad.x,
          y: pad.y,
          widthMm: pad.diameterMm > 0 ? pad.diameterMm : undefined,
          heightMm: pad.diameterMm > 0 ? pad.diameterMm : undefined,
        });
        padsByCompRef.set(key, list);
      }

      const subBoxCache = new Map<string, { boxes: LocalBox[]; isCross: boolean }>();
      const getLocalSubBoxes = (
        pkg: typeof geometry.packages extends Array<infer T> | undefined ? T | undefined : never,
      ): { boxes: LocalBox[]; isCross: boolean } => {
        const key = pkg?.name.toUpperCase() ?? '__DEFAULT__';
        const cached = subBoxCache.get(key);
        if (cached) return cached;
        const bounds = pkg?.outlineBoundsMm ?? pkg?.assemblyBoundsMm;
        const fallback: LocalBox = bounds
          ? { minX: bounds.minX, minY: bounds.minY, maxX: bounds.maxX, maxY: bounds.maxY }
          : { minX: -0.6, minY: -0.6, maxX: 0.6, maxY: 0.6 };
        const cross = decomposePinCross(pkg?.pins ?? []);
        const result = cross ? { boxes: cross, isCross: true } : { boxes: [fallback], isCross: false };
        subBoxCache.set(key, result);
        return result;
      };

      const entries: SpatialEntry<ComponentIndexEntry>[] = [];
      const bomByRef = new Map(bomRows.map((b) => [b.refDes.toUpperCase(), b]));
      const pkgByName = new Map((geometry.packages ?? []).map((p) => [p.name.toUpperCase(), p]));
      for (let ci = 0; ci < geometry.components.length; ci++) {
        checkCancelled(ci);
        const c = geometry.components[ci];
        const pkg = pkgByName.get((c.packageRef || '').toUpperCase());
        const localResult = getLocalSubBoxes(pkg);
        const rad = (c.rotationDeg * Math.PI) / 180;
        const cosRaw = Math.cos(rad);
        const sinRaw = Math.sin(rad);
        let worldBoxes: LocalBox[];
        let isCross = localResult.isCross;
        if (isCross) {
          worldBoxes = localResult.boxes.map((b) => rotateLocalBox(b, c.x, c.y, cosRaw, sinRaw));
        } else {
          const padCross = decomposePinCross(padsByCompRef.get(c.refDes.toUpperCase()) ?? []);
          if (padCross) {
            worldBoxes = padCross;
            isCross = true;
          } else {
            worldBoxes = localResult.boxes.map((b) => rotateLocalBox(b, c.x, c.y, cosRaw, sinRaw));
          }
        }
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const wb of worldBoxes) {
          if (wb.minX < minX) minX = wb.minX;
          if (wb.minY < minY) minY = wb.minY;
          if (wb.maxX > maxX) maxX = wb.maxX;
          if (wb.maxY > maxY) maxY = wb.maxY;
        }
        const bom = bomByRef.get(c.refDes.toUpperCase());
        entries.push({
          minX,
          minY,
          maxX,
          maxY,
          item: { refDes: c.refDes, side: c.side, id: bom?.id ?? `cmp/${c.refDes}`, boxes: worldBoxes, isCross },
        });
      }
      return {
        entries,
        tree: entries.length > 0 ? SpatialIndex.bulkLoad(entries) : null,
      };
    });
    return componentIndexCache;
  };

  const ensureIndexes = (ids: readonly DrcSpatialIndexId[]): void => {
    for (const id of ids) {
      if (id === 'profile') getProfile();
      else if (id === 'copperByLayer') getCopperLayerData();
      else if (id === 'holes') getHoleIndex();
      else if (id === 'planeSolids') getPlaneSolidsByLayer();
      else if (id === 'components') getComponentIndex();
    }
  };

  return {
    geometry,
    bomRows,
    nets,
    pins,
    config,
    netTraceCounts,
    netPolygonCounts,
    netPadCounts,
    pinsByNet,
    getProfile,
    getCopperLayerData,
    iterateClearanceViolations,
    ensureIndexes,
    getSharedComputationTimingsMs: () => ({ ...sharedTimingsMs }),
    getHoleIndex,
    getPlaneSolidsByLayer,
    getComponentIndex,
    holeIntersectsLayer,
    spansOverlap,
    checkCancelled,
    getIndexBuildStats: () => ({
      builtIndexes: [...builtIndexes],
      indexTimingsMs: { ...indexTimingsMs },
    }),
  };
}
