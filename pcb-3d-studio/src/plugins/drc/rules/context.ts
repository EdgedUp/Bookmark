import type { IpcBoardGeometry, IpcHoleFeature } from '../../../core/ipcGeometryParser';
import type { BomRow, NetSummary, PinSummary } from '../../../core/pluginTypes';
import { SpatialIndex, type SpatialEntry } from '../../../core/spatialIndex';
import { expandArcSegment } from '../../../core/geometry/arcSegment';
import { drcIndexCacheRegistry } from './indexCacheRegistry';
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

interface CachedDrcIndexes {
  signature: string;
  firstRefs: unknown[];
  lastRefs: unknown[];
  profile?: ProfileData;
  copperByLayer?: CopperLayerData;
  holes?: { entries: SpatialEntry<HoleIndexEntry>[]; tree: SpatialIndex<HoleIndexEntry> | null };
  planeSolids?: Map<string, PlaneSolidEntry[]>;
  components?: { entries: SpatialEntry<ComponentIndexEntry>[]; tree: SpatialIndex<ComponentIndexEntry> | null };
}

// Cache contract: keyed by geometry object identity. Parsed geometry is
// treated as immutable after load (a new board is a new object); in-place
// interior mutation is unsupported — call clearDrcIndexCache(geometry).
// The signature below is a sanity net for length / first / last element /
// packages / BOM-identity changes, not a deep content hash.
const drcIndexCache = drcIndexCacheRegistry as unknown as WeakMap<IpcBoardGeometry, CachedDrcIndexes>;

function arraySig<T>(arr: readonly T[] | undefined): string {
  if (!arr || arr.length === 0) return '0';
  return `${arr.length}`;
}

function bomIdentitySignature(bomRows: readonly BomRow[]): string {
  // Component index reads only bom id + refDes; hash exactly those so a
  // re-cloned-but-identical BOM (worker boundary) still hits the cache,
  // while changed ids invalidate.
  let h = 0x811c9dc5;
  for (const b of bomRows) {
    const str = `${b.refDes}\0${b.id}\0`;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  }
  return `${bomRows.length}:${(h >>> 0).toString(36)}`;
}

function geometryIndexSignature(
  g: IpcBoardGeometry,
  bomRows: readonly BomRow[],
): {
  lenKey: string;
  firstRefs: Array<unknown>;
  lastRefs: Array<unknown>;
} {
  const polys = g.polygons;
  const arrays: Array<readonly unknown[] | undefined> = [
    g.conductorLayers,
    g.traces,
    g.pads,
    g.holes,
    g.components,
    g.packages,
    g.slots,
    polys,
    g.profileOutline,
    g.profileOutlines,
    g.profileCutouts,
  ];
  return {
    lenKey: [
      g.conductorLayers.length,
      g.conductorLayers[0] ?? '',
      g.conductorLayers[g.conductorLayers.length - 1] ?? '',
      arraySig(g.traces),
      arraySig(g.pads),
      arraySig(g.holes),
      arraySig(g.components),
      arraySig(g.packages),
      arraySig(g.slots),
      arraySig(polys),
      arraySig(g.profileOutline),
      arraySig(g.profileOutlines),
      arraySig(g.profileCutouts),
      bomIdentitySignature(bomRows),
    ].join('|'),
    firstRefs: arrays.map((a) => (a && a.length > 0 ? a[0] : undefined)),
    lastRefs: arrays.map((a) => (a && a.length > 0 ? a[a.length - 1] : undefined)),
  };
}

function refsMatch(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function getGeometryCacheSlot(g: IpcBoardGeometry, bomRows: readonly BomRow[]): CachedDrcIndexes {
  const sig = geometryIndexSignature(g, bomRows);
  let slot = drcIndexCache.get(g);
  if (
    !slot ||
    slot.signature !== sig.lenKey ||
    !refsMatch(slot.firstRefs, sig.firstRefs) ||
    !refsMatch(slot.lastRefs, sig.lastRefs)
  ) {
    slot = { signature: sig.lenKey, firstRefs: sig.firstRefs, lastRefs: sig.lastRefs };
    drcIndexCache.set(g, slot);
  }
  return slot;
}

/** Evict cached geometry-derived DRC spatial indexes (single board or all). */
export function clearDrcIndexCache(geometry?: IpcBoardGeometry): void {
  drcIndexCacheRegistry.clear(geometry);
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

  const cacheSlot = getGeometryCacheSlot(geometry, bomRows);
  const builtIndexes: DrcSpatialIndexId[] = [];
  const indexTimingsMs: Partial<Record<DrcSpatialIndexId, number>> = {};
  const recordBuild = <T>(id: DrcSpatialIndexId, fn: () => T): T => {
    const cached = cacheSlot[id] as T | undefined;
    if (cached !== undefined) {
      builtIndexes.push(id);
      indexTimingsMs[id] = 0;
      return cached;
    }
    const t0 = nowMs();
    const result = fn();
    (cacheSlot as unknown as Record<string, unknown>)[id] = result;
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
      const layerIdxCache = new Map<string, number | null>();
      const resolveLayerIdx = (layerName: string | undefined): number | null => {
        if (!layerName) return null;
        const cached = layerIdxCache.get(layerName);
        if (cached !== undefined) return cached;
        const s = layerName.trim().toLowerCase();
        const n = geometry.conductorLayers.length;
        let result: number | null = null;
        if (n > 0 && !/(?:mask|silk|paste|solder|legend|fab|assembly|courtyard)/.test(s)) {
          const aliasM = /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via)_?(\d+)(?:[^0-9]|$)/.exec(s);
          if (aliasM) {
            // Numeric alias present: out-of-range stays unmapped (consistent
            // with layer_99 / in_99); never fall through to top/bot prefix.
            const num = Number(aliasM[1]);
            result = num >= 1 && num <= n ? num - 1 : null;
          } else {
            const exact = conductorOrder.get(s);
            if (exact !== undefined) result = exact;
            else if (s === 'f.cu' || s === 'top' || s === 'gtl') result = 0;
            else if (s === 'b.cu' || s === 'bot' || s === 'bottom' || s === 'gbl') result = n - 1;
            else {
              const inM = /(?:^|[^a-z])(?:in|inner)_?(\d+)(?:\.cu|[^0-9]|$)/.exec(s);
              if (inM) {
                const num = Number(inM[1]);
                result = num >= 1 && num < n ? num : null;
              } else {
                let numericTokenMatched = false;
                for (const re of [
                  /(?:^|[^a-z])(?:top_pads|bot_pads|pads|drill|via|layer|cu|sig|signal|plane)_?(\d+)(?:[^0-9]|$)/,
                  /(?:^|[^a-z])l(\d+)(?:\.cu|[^0-9]|$)/,
                ]) {
                  const m = re.exec(s);
                  if (m) {
                    numericTokenMatched = true;
                    const idx = Number(m[1]);
                    result = idx >= 1 && idx <= n ? idx - 1 : null;
                    break;
                  }
                }
                // Prefix fallback only when no numeric layer token was
                // present: top_layer_99 on a 2-layer board is unmapped,
                // not silently L0.
                if (result === null && !numericTokenMatched) {
                  if (/^top(?:_|$)/.test(s)) result = 0;
                  else if (/^(?:bot|bottom)(?:_|$)/.test(s)) result = n - 1;
                }
              }
            }
          }
        }
        layerIdxCache.set(layerName, result);
        return result;
      };
      const layerKeyCache = new Map<string, string>();
      const layerKeyOf = (layerName: string | undefined): string => {
        const raw = layerName ?? '';
        const cached = layerKeyCache.get(raw);
        if (cached !== undefined) return cached;
        const idx = resolveLayerIdx(layerName);
        const key = idx !== null ? `L${idx}` : `N:${raw.trim().toLowerCase()}`;
        layerKeyCache.set(raw, key);
        return key;
      };
      const layerDisplayOf = (key: string, fallback: string): string =>
        key.startsWith('L') ? geometry.conductorLayers[Number(key.slice(1))] ?? fallback : fallback;
      const spanCache = new Map<string, string[] | null>();
      const spanLayerKeys = (fromLayer?: string, toLayer?: string): string[] | null => {
        if (!fromLayer && !toLayer) return null;
        const sk = `${fromLayer ?? ''}\0${toLayer ?? ''}`;
        const cached = spanCache.get(sk);
        if (cached !== undefined) return cached;
        const i1 = resolveLayerIdx(fromLayer);
        const i2 = resolveLayerIdx(toLayer);
        let keys: string[] | null = null;
        if (!(fromLayer && toLayer && (i1 === null || i2 === null)) && !(i1 === null && i2 === null)) {
          const lo = Math.min(i1 ?? i2!, i2 ?? i1!);
          const hi = Math.max(i1 ?? i2!, i2 ?? i1!);
          keys = [];
          for (let i = lo; i <= hi; i++) keys.push(`L${i}`);
        }
        spanCache.set(sk, keys);
        return keys;
      };
      const coordKeyUm = (xMm: number, yMm: number): number | string => {
        const xi = Math.round(xMm * 1000) + 0x1000000;
        const yi = Math.round(yMm * 1000) + 0x1000000;
        if (xi >= 0 && xi < 0x2000000 && yi >= 0 && yi < 0x2000000) {
          return xi * 0x2000000 + yi;
        }
        return `${Math.round(xMm * 1000)}|${Math.round(yMm * 1000)}`;
      };
      const allConductorKeys = geometry.conductorLayers.map((_, i) => `L${i}`);

      const itemsByLayer = new Map<string, CopperItem[]>();
      const addItem = (item: CopperItem) => {
        const list = itemsByLayer.get(item.layerKey);
        if (list) list.push(item);
        else itemsByLayer.set(item.layerKey, [item]);
      };

      const addTracePart = (part: (typeof geometry.traces)[number]) => {
        const hw = Math.max(0, part.widthMm) / 2;
        const key = layerKeyOf(part.layerName);
        const x1 = part.x1, y1 = part.y1, x2 = part.x2, y2 = part.y2;
        addItem({
          kind: 'trace',
          net: part.net,
          label: `Trace (${part.net})`,
          layerKey: key,
          layerName: layerDisplayOf(key, part.layerName),
          minX: (x1 < x2 ? x1 : x2) - hw,
          minY: (y1 < y2 ? y1 : y2) - hw,
          maxX: (x1 > x2 ? x1 : x2) + hw,
          maxY: (y1 > y2 ? y1 : y2) + hw,
          cx: (x1 + x2) / 2,
          cy: (y1 + y2) / 2,
          seg: part,
          checkAllNets: isDummyNetName(part.net),
        });
      };

      for (let ti = 0; ti < geometry.traces.length; ti++) {
        checkCancelled(ti);
        const seg = geometry.traces[ti];
        if (!seg.net) continue;
        if (!seg.isArc) {
          addTracePart(seg);
        } else {
          for (const part of expandArcSegment(seg)) addTracePart(part);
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

      const cutoutTreesByLayerKey = new Map<string, SpatialIndex<{ points: ReadonlyArray<{ x: number; y: number }>; bb: LocalBox }>>();
      for (const [k, list] of cutoutsByLayerKey.entries()) {
        if (list.length >= 16) {
          cutoutTreesByLayerKey.set(
            k,
            SpatialIndex.bulkLoad(
              list.map((c) => ({ minX: c.bb.minX, minY: c.bb.minY, maxX: c.bb.maxX, maxY: c.bb.maxY, item: c })),
            ),
          );
        }
      }

      const foreignPourState = (layerKey: string, net: string, x: number, y: number): 'cutout' | 'solid' | null => {
        const solids = solidsByLayerKey.get(layerKey);
        if (!solids) return null;
        let covered = false;
        for (let si = 0; si < solids.length; si++) {
          const poly = solids[si];
          if (poly.net && poly.net === net) continue;
          const bb = poly.bb;
          if (x < bb.minX || x > bb.maxX || y < bb.minY || y > bb.maxY) continue;
          if (!pointInPolygon(x, y, poly.points)) continue;
          covered = true;
          const cutTree = cutoutTreesByLayerKey.get(layerKey);
          if (cutTree) {
            let hitCutout = false;
            cutTree.forEachInBox(x, y, x, y, (entry) => {
              if (hitCutout) return;
              if (pointInPolygon(x, y, entry.item.points)) hitCutout = true;
            });
            if (hitCutout) return 'cutout';
          } else {
            const cuts = cutoutsByLayerKey.get(layerKey);
            if (cuts) {
              for (let ci = 0; ci < cuts.length; ci++) {
                const cut = cuts[ci];
                const cb = cut.bb;
                if (x < cb.minX || x > cb.maxX || y < cb.minY || y > cb.maxY) continue;
                if (pointInPolygon(x, y, cut.points)) return 'cutout';
              }
            }
          }
        }
        return covered ? 'solid' : null;
      };

      const padItemXY = new Map<string, Set<number | string>>();
      const padDiamByLayerXY = new Map<string, Map<number | string, number>>();
      const outerConductorKeys = allConductorKeys.length
        ? [...new Set([allConductorKeys[0], allConductorKeys[allConductorKeys.length - 1]])]
        : ['N:'];
      for (let pi = 0; pi < geometry.pads.length; pi++) {
        checkCancelled(pi);
        const pad = geometry.pads[pi];
        const padCk = coordKeyUm(pad.x, pad.y);
        const padLayerKey = pad.layerName ? layerKeyOf(pad.layerName) : undefined;
        if (pad.layerName && padLayerKey) {
          const d = Math.max(pad.diameterMm ?? 0, pad.widthMm ?? 0, pad.heightMm ?? 0);
          if (d > 0) {
            let dMap = padDiamByLayerXY.get(padLayerKey);
            if (!dMap) {
              dMap = new Map();
              padDiamByLayerXY.set(padLayerKey, dMap);
            }
            const prevD = dMap.get(padCk);
            if (prevD === undefined || d > prevD) dMap.set(padCk, d);
          }
        }
        if (!pad.net) continue;
        const shape = padShape(pad);
        if (!shape) continue;
        let keys: string[];
        const span = spanLayerKeys(pad.fromLayer, pad.toLayer);
        if (pad.layerName && resolveLayerIdx(pad.layerName) !== null) keys = [padLayerKey!];
        else if (span) keys = span;
        else if (pad.layerName) {
          if (!knownLayerKeys.has(padLayerKey!)) continue;
          keys = [padLayerKey!];
        } else {
          keys = outerConductorKeys;
        }
        if (solidsByLayerKey.size > 0) {
          keys = keys.filter((key) => {
            if (!solidsByLayerKey.has(key)) return true;
            if (foreignPourState(key, pad.net, pad.x, pad.y) !== 'solid') return true;
            const idx = key.startsWith('L') ? Number(key.slice(1)) : -1;
            const isInternal = idx > 0 && idx < geometry.conductorLayers.length - 1;
            return !((pad.padUsage ?? '').toUpperCase() === 'VIA' || isInternal);
          });
        }
        if (!keys.length) continue;
        for (const key of keys) {
          let pSet = padItemXY.get(key);
          if (!pSet) {
            pSet = new Set();
            padItemXY.set(key, pSet);
          }
          pSet.add(padCk);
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

      const fallbackHoleKeys = [...new Set([...allConductorKeys, ...itemsByLayer.keys()])];
      const hasAnyPads = geometry.pads.length > 0;
      const holeLayerMetaCache = new Map<
        string,
        {
          layerName: string;
          isOuter: boolean;
          hasSolids: boolean;
          padDiams: Map<number | string, number> | undefined;
          padXY: Set<number | string> | undefined;
        }
      >();
      const getHoleLayerMeta = (key: string) => {
        let meta = holeLayerMetaCache.get(key);
        if (!meta) {
          const idx = key.startsWith('L') ? Number(key.slice(1)) : -1;
          meta = {
            layerName: layerDisplayOf(key, key),
            isOuter: idx === 0 || idx === geometry.conductorLayers.length - 1,
            hasSolids: solidsByLayerKey.has(key),
            padDiams: padDiamByLayerXY.get(key),
            padXY: padItemXY.get(key),
          };
          holeLayerMetaCache.set(key, meta);
        }
        return meta;
      };
      for (let hi = 0; hi < geometry.holes.length; hi++) {
        checkCancelled(hi);
        const hole = geometry.holes[hi];
        const isNonPlated = !hole.net || hole.platingStatus === 'NONPLATED';
        if (!(hole.diameterMm > 0)) continue;
        const span = spanLayerKeys(hole.fromLayer, hole.toLayer);
        const keys = span ?? fallbackHoleKeys;
        const spanTag = !hole.fromLayer && !hole.toLayer ? '[TH]' : `[${hole.fromLayer ?? '?'}–${hole.toLayer ?? '?'}]`;
        const holeLabel = hole.net ? `Via/Hole (${hole.net}) ${spanTag}` : `NPTH drill ${spanTag}`;
        const holeCheckAll = isNonPlated || isDummyNetName(hole.net);
        const holeCk = isNonPlated ? 0 : coordKeyUm(hole.x, hole.y);
        const spanLo = span?.[0];
        const spanHi = span?.[span.length - 1];
        const holeHalfD = hole.diameterMm / 2;
        const holePadD = hole.padDiameterMm ?? 0;
        for (let ki = 0; ki < keys.length; ki++) {
          const key = keys[ki];
          const meta = getHoleLayerMeta(key);
          let effD = hole.diameterMm;
          if (!isNonPlated) {
            const matchD = meta.padDiams?.get(holeCk);
            const isSpanEndpoint = !!span && (key === spanLo || key === spanHi);
            const pourState = meta.hasSolids ? foreignPourState(key, hole.net, hole.x, hole.y) : null;
            if (meta.padXY?.has(holeCk)) effD = hole.diameterMm;
            else if (pourState === 'solid') effD = hole.diameterMm;
            else if (matchD && pourState !== 'cutout') effD = Math.max(hole.diameterMm, matchD);
            else if (meta.isOuter || isSpanEndpoint || !hasAnyPads || pourState === 'cutout') {
              effD = Math.max(hole.diameterMm, holePadD, matchD ?? 0);
            }
          }
          const r = effD === hole.diameterMm ? holeHalfD : effD / 2;
          addItem({
            kind: 'hole',
            net: hole.net,
            label: holeLabel,
            layerKey: key,
            layerName: meta.layerName,
            minX: hole.x - r,
            minY: hole.y - r,
            maxX: hole.x + r,
            maxY: hole.y + r,
            cx: hole.x,
            cy: hole.y,
            circleR: r,
            holeSpanTag: spanTag,
            checkAllNets: holeCheckAll,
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
        if (!a.net && !a.checkAllNets) continue;
        tree.forEachInBox(
          a.minX - minClear,
          a.minY - minClear,
          a.maxX + minClear,
          a.maxY + minClear,
          (cand) => {
            if (cand.item.idx <= i) return;
            const b = cand.item.item;
            if (!b.net && !b.checkAllNets) return;
            if (a.net && b.net && a.net === b.net && !a.checkAllNets && !b.checkAllNets) return;
            const dx = a.minX > b.maxX ? a.minX - b.maxX : b.minX > a.maxX ? b.minX - a.maxX : 0;
            const dy = a.minY > b.maxY ? a.minY - b.maxY : b.minY > a.maxY ? b.minY - a.maxY : 0;
            if (minClear > 0 && dx * dx + dy * dy >= minClear * minClear) return;
            const gap = copperGap(a, b);
            if (!(gap < minClear - 1e-5)) return;
            const anchor = a.kind === 'pad' || a.kind === 'hole' ? a : b.kind === 'pad' || b.kind === 'hole' ? b : null;
            const x = anchor ? anchor.cx : (a.cx + b.cx) / 2;
            const y = anchor ? anchor.cy : (a.cy + b.cy) / 2;
            const nA = a.net || '__NPTH__';
            const nB = b.net || '__NPTH__';
            const p0 = nA < nB ? nA : nB;
            const p1 = nA < nB ? nB : nA;
            const mapKey = `${a.layerKey}|${p0}|${p1}|${Math.round(x * 10)}|${Math.round(y * 10)}`;
            const prev = worst.get(mapKey);
            if (!prev || gap < prev.gap) worst.set(mapKey, { a, b, gap, x, y });
          },
        );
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
