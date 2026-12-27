import { useMemo, useRef, useState } from 'react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import {
  TERMINATION_MODES,
  buildReworkFilletedCenterline,
  buildReworkRoute,
  evaluateReworkCompliance,
  isModPlaced,
  resolveWireSpec,
  type ReworkMod,
  type ReworkPoint2D,
  type ReworkTerminationMode,
} from './reworkData';
import {
  checkRouteObstacles,
  computeRouteCorners,
  type ReworkObstacle,
} from './reworkRouting';

export interface ReworkRoutePreviewProps {
  mods: readonly ReworkMod[];
  activeModId: string | null;
  ipcGeometry: IpcBoardGeometry | null;
  obstacles?: readonly ReworkObstacle[];
  onAddWaypoint?: (pt: ReworkPoint2D) => void;
  onMoveWaypoint?: (index: number, pt: ReworkPoint2D) => void;
  onDeleteWaypoint?: (index: number) => void;
  onMoveCutPt?: (pt: ReworkPoint2D) => void;
  onMoveBondPoint?: (index: number, pt: ReworkPoint2D) => void;
  onMoveViaPt?: (pt: ReworkPoint2D) => void;
  onSelectMod?: (id: string) => void;
}

type DragTarget =
  | { kind: 'wp'; index: number }
  | { kind: 'bond'; index: number }
  | { kind: 'cut' }
  | { kind: 'via' }
  | null;

const W = 340;
const H = 200;
const PAD = 14;

/**
 * Interactive top-down SVG visualizer for white-wire routes, rounded IPC bend
 * fillets, angle badges, component/hole obstacles, adhesive bond points,
 * cut-trace markers, through-board vias, and deadbug/series components.
 * Click to add waypoints, drag handles to move, right-click a waypoint to delete.
 */
export function ReworkRoutePreview({
  mods,
  activeModId,
  ipcGeometry,
  obstacles = [],
  onAddWaypoint,
  onMoveWaypoint,
  onDeleteWaypoint,
  onMoveCutPt,
  onMoveBondPoint,
  onMoveViaPt,
  onSelectMod,
}: ReworkRoutePreviewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<DragTarget>(null);
  const [dragPreviewPt, setDragPreviewPt] = useState<ReworkPoint2D | null>(null);
  const [zoomMode, setZoomMode] = useState<'wire' | 'board'>('wire');
  const [showGrid, setShowGrid] = useState(true);
  const [snapStepMm, setSnapStepMm] = useState<0 | 0.5 | 1>(0);

  const rawActiveMod = mods.find((m) => m.id === activeModId) ?? null;
  const activeMod = useMemo(() => {
    if (!rawActiveMod || !drag || !dragPreviewPt) return rawActiveMod;
    if (drag.kind === 'wp') {
      const next = [...rawActiveMod.waypoints];
      next[drag.index] = dragPreviewPt;
      return { ...rawActiveMod, waypoints: next };
    }
    if (drag.kind === 'bond') {
      const next = [...(rawActiveMod.customBondPoints ?? [])];
      if (next[drag.index]) next[drag.index] = { ...next[drag.index], ...dragPreviewPt };
      return { ...rawActiveMod, customBondPoints: next };
    }
    if (drag.kind === 'cut') return { ...rawActiveMod, cutPt: dragPreviewPt };
    if (drag.kind === 'via') return { ...rawActiveMod, transitionViaPt: dragPreviewPt };
    return rawActiveMod;
  }, [rawActiveMod, drag, dragPreviewPt]);

  const bounds = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const expand = (x: number, y: number) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    };
    if (zoomMode === 'wire' && activeMod && isModPlaced(activeMod)) {
      expand(activeMod.fromPt.xMm, activeMod.fromPt.yMm);
      if (activeMod.kind !== 'remove-component') expand(activeMod.toPt.xMm, activeMod.toPt.yMm);
      for (const wp of activeMod.waypoints) expand(wp.xMm, wp.yMm);
      const span = Math.max(8, maxX - minX, maxY - minY);
      const pad = Math.max(6, span * 0.45);
      return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
    }
    const outline = ipcGeometry?.profileOutline ?? [];
    for (const p of outline) expand(p.x, p.y);
    for (const m of mods) {
      if (!isModPlaced(m)) continue;
      expand(m.fromPt.xMm, m.fromPt.yMm);
      expand(m.toPt.xMm, m.toPt.yMm);
      for (const wp of m.waypoints) expand(wp.xMm, wp.yMm);
    }
    if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 60, maxY: 40 };
    const padX = Math.max(4, (maxX - minX) * 0.08);
    const padY = Math.max(4, (maxY - minY) * 0.08);
    return { minX: minX - padX, minY: minY - padY, maxX: maxX + padX, maxY: maxY + padY };
  }, [ipcGeometry, mods, zoomMode, activeMod]);

  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;

  const toSvg = (xMm: number, yMm: number) => ({
    x: offX + (xMm - bounds.minX) * scale,
    y: H - (offY + (yMm - bounds.minY) * scale),
  });

  const clientToMm = (clientX: number, clientY: number): ReworkPoint2D | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const uni = Math.min(rect.width / W, rect.height / H) || 1;
    const drawW = W * uni;
    const drawH = H * uni;
    const padL = (rect.width - drawW) / 2;
    const padT = (rect.height - drawH) / 2;
    const sx = (clientX - rect.left - padL) / uni;
    const sy = (clientY - rect.top - padT) / uni;
    let xMm = bounds.minX + (sx - offX) / scale;
    let yMm = bounds.minY + (H - sy - offY) / scale;
    if (snapStepMm > 0) {
      xMm = Math.round(xMm / snapStepMm) * snapStepMm;
      yMm = Math.round(yMm / snapStepMm) * snapStepMm;
    }
    return { xMm: Number(xMm.toFixed(2)), yMm: Number(yMm.toFixed(2)) };
  };

  const gridLines = useMemo(() => {
    if (!showGrid) return null;
    const maxSpan = Math.max(spanX, spanY);
    const step = maxSpan <= 18 ? 1 : maxSpan <= 40 ? 2 : maxSpan <= 90 ? 5 : 10;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = Math.floor(bounds.minX / step) * step; x <= bounds.maxX; x += step) xs.push(x);
    for (let y = Math.floor(bounds.minY / step) * step; y <= bounds.maxY; y += step) ys.push(y);
    return { step, xs, ys };
  }, [showGrid, spanX, spanY, bounds.minX, bounds.maxX, bounds.minY, bounds.maxY]);

  const outlinePoints = useMemo(() => {
    const pts = ipcGeometry?.profileOutline;
    if (!pts || pts.length < 3) return null;
    return pts.map((p) => {
      const s = toSvg(p.x, p.y);
      return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
    }).join(' ');
  }, [ipcGeometry, bounds.minX, bounds.minY, scale, offX, offY]);

  const visibleObstacles = useMemo(() => {
    const filtered = obstacles.filter((o) => {
      if (activeMod && o.kind === 'component' && o.side && o.side !== activeMod.side) return false;
      return (
        o.maxXMm >= bounds.minX &&
        o.minXMm <= bounds.maxX &&
        o.maxYMm >= bounds.minY &&
        o.minYMm <= bounds.maxY
      );
    });
    return filtered.slice(0, 160);
  }, [obstacles, activeMod, bounds.minX, bounds.minY, bounds.maxX, bounds.maxY]);

  const activeHitIds = useMemo(() => {
    if (!activeMod || activeMod.kind === 'deadbug' || activeMod.kind === 'remove-component' || obstacles.length === 0) {
      return new Set<string>();
    }
    const route = buildReworkRoute(activeMod);
    if (route.viaIndex !== null && activeMod.toSide && activeMod.toSide !== activeMod.side) {
      const leg1 = route.points.slice(0, route.viaIndex + 1);
      const leg2 = route.points.slice(route.viaIndex);
      const hits1 = checkRouteObstacles(leg1, obstacles, activeMod.side);
      const hits2 = checkRouteObstacles(leg2, obstacles, activeMod.toSide);
      return new Set([...hits1, ...hits2].map((h) => h.obstacle.id));
    }
    return new Set(checkRouteObstacles(route.points, obstacles, activeMod.side).map((h) => h.obstacle.id));
  }, [activeMod, obstacles]);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400">
        <span className="font-medium text-slate-300">Manual 2D Router (mm)</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            className={`rounded border px-1.5 py-0.5 text-[9px] ${showGrid ? 'border-cyan-600/70 bg-cyan-950/60 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-400'}`}
            title="Toggle mm grid overlay"
          >
            Grid
          </button>
          <select
            className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[9px] text-slate-300"
            value={snapStepMm}
            onChange={(e) => setSnapStepMm(Number(e.target.value) as 0 | 0.5 | 1)}
            aria-label="2D snap grid step"
          >
            <option value={0}>Snap: Off</option>
            <option value={0.5}>0.5mm</option>
            <option value={1}>1.0mm</option>
          </select>
          <button
            type="button"
            onClick={() => setZoomMode((z) => (z === 'wire' ? 'board' : 'wire'))}
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9px] text-cyan-300 hover:bg-slate-800"
            title="Toggle zoomed-in view around the active wire vs full board"
          >
            {zoomMode === 'wire' ? 'Fit Board' : 'Zoom Wire'}
          </button>
        </div>
      </div>
      <div className="overflow-hidden rounded border border-slate-700 bg-slate-950">
        <svg
          ref={svgRef}
          width="100%"
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className={`block select-none ${
            drag !== null ? 'cursor-grabbing' : onAddWaypoint && activeModId ? 'cursor-crosshair' : 'cursor-default'
          }`}
          role="img"
          aria-label="Board modification route preview showing rounded wire paths, obstacles, adhesive bond points, cut-trace markers, vias, and deadbug components"
          onPointerMove={(e) => {
            if (!drag) return;
            const pt = clientToMm(e.clientX, e.clientY);
            if (!pt) return;
            setDragPreviewPt(pt);
          }}
          onPointerUp={() => {
            if (drag && dragPreviewPt) {
              if (drag.kind === 'wp') onMoveWaypoint?.(drag.index, dragPreviewPt);
              else if (drag.kind === 'bond') onMoveBondPoint?.(drag.index, dragPreviewPt);
              else if (drag.kind === 'cut') onMoveCutPt?.(dragPreviewPt);
              else if (drag.kind === 'via') onMoveViaPt?.(dragPreviewPt);
            }
            setDrag(null);
            setDragPreviewPt(null);
          }}
          onPointerCancel={() => {
            setDrag(null);
            setDragPreviewPt(null);
          }}
          onClick={(e) => {
            if (drag !== null || !onAddWaypoint || !activeModId) return;
            const pt = clientToMm(e.clientX, e.clientY);
            if (pt) onAddWaypoint(pt);
          }}
        >
          <rect width={W} height={H} fill="#020617" />
          {gridLines && (
            <g opacity={0.45} pointerEvents="none">
              {gridLines.xs.map((x) => {
                const s = toSvg(x, bounds.minY);
                return <line key={`gx-${x}`} x1={s.x} y1={0} x2={s.x} y2={H} stroke="#1e293b" strokeWidth={0.7} />;
              })}
              {gridLines.ys.map((y) => {
                const s = toSvg(bounds.minX, y);
                return <line key={`gy-${y}`} x1={0} y1={s.y} x2={W} y2={s.y} stroke="#1e293b" strokeWidth={0.7} />;
              })}
            </g>
          )}
          {outlinePoints ? (
            <polygon points={outlinePoints} fill="#0f172a" stroke="#334155" strokeWidth={1.2} />
          ) : (
            <rect
              x={PAD}
              y={PAD}
              width={W - PAD * 2}
              height={H - PAD * 2}
              rx={4}
              fill="#0f172a"
              stroke="#334155"
              strokeDasharray="4 3"
              strokeWidth={1.1}
            />
          )}

          {/* Component & mounting-hole obstacles within the active view window */}
          {visibleObstacles.map((obs) => {
            const p1 = toSvg(obs.minXMm, obs.maxYMm);
            const p2 = toSvg(obs.maxXMm, obs.minYMm);
            const rw = Math.max(2, p2.x - p1.x);
            const rh = Math.max(2, p2.y - p1.y);
            const isHit = activeHitIds.has(obs.id);
            return (
              <rect
                key={obs.id}
                x={p1.x}
                y={p1.y}
                width={rw}
                height={rh}
                rx={obs.kind === 'hole' ? rw / 2 : 0.8}
                fill={isHit ? '#881337' : obs.kind === 'hole' ? '#020617' : '#1e293b'}
                fillOpacity={isHit ? 0.55 : 0.65}
                stroke={isHit ? '#fb7185' : obs.kind === 'hole' ? '#64748b' : '#334155'}
                strokeWidth={isHit ? 1.2 : 0.6}
              >
                <title>{`${obs.label}${obs.heightMm ? ` (H=${obs.heightMm.toFixed(1)}mm)` : ''}${isHit ? ' — ROUTE CROSSING' : ''}`}</title>
              </rect>
            );
          })}

          {mods.filter((m) => m.visible && isModPlaced(m)).map((rawMod) => {
            const isActive = rawMod.id === activeModId;
            const mod = isActive && activeMod ? activeMod : rawMod;
            if (mod.kind === 'remove-component') {
              const p = toSvg(mod.fromPt.xMm, mod.fromPt.yMm);
              return (
                <g key={mod.id} opacity={isActive ? 1 : 0.7} onClick={(e) => { if (onSelectMod && !isActive) { e.stopPropagation(); onSelectMod(mod.id); } }}>
                  <circle cx={p.x} cy={p.y} r={isActive ? 7 : 5} fill="#881337" fillOpacity={0.75} stroke="#fb7185" strokeWidth={1.3} />
                  <line x1={p.x - 3.5} y1={p.y - 3.5} x2={p.x + 3.5} y2={p.y + 3.5} stroke="#ffe4e6" strokeWidth={1.5} />
                  <line x1={p.x + 3.5} y1={p.y - 3.5} x2={p.x - 3.5} y2={p.y + 3.5} stroke="#ffe4e6" strokeWidth={1.5} />
                  <text x={p.x + 8} y={p.y + 3} fill="#fecdd3" fontSize="8" fontFamily="monospace" fontWeight="700">{mod.label} (DNP)</text>
                </g>
              );
            }
            const route = buildReworkRoute(mod);
            const compliance = evaluateReworkCompliance(mod);
            const wire = resolveWireSpec(mod.wire);
            const filletedMm = buildReworkFilletedCenterline(route.points, Math.max(0.8, wire.minBendRadiusMm), 8);
            const pathD = filletedMm
              .map((p, i) => {
                const s = toSvg(p.xMm, p.yMm);
                return `${i === 0 ? 'M' : 'L'}${s.x.toFixed(1)},${s.y.toFixed(1)}`;
              })
              .join(' ');
            const corners = isActive ? computeRouteCorners(route.points) : [];
            const start = toSvg(mod.fromPt.xMm, mod.fromPt.yMm);
            const end = toSvg(mod.toPt.xMm, mod.toPt.yMm);
            const mid = toSvg(route.midpoint.xMm, route.midpoint.yMm);

            return (
              <g
                key={mod.id}
                opacity={isActive ? 1 : 0.42}
                onClick={(e) => {
                  if (onSelectMod && !isActive) {
                    e.stopPropagation();
                    onSelectMod(mod.id);
                  }
                }}
              >
                {mod.kind !== 'deadbug' && (
                  <>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={compliance.status === 'fail' ? '#f43f5e' : '#020617'}
                      strokeWidth={isActive ? 5.5 : 3.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke={mod.wireColorHex || '#f8fafc'}
                      strokeWidth={isActive ? 2.6 : 1.7}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {(mod.customBondPoints && mod.customBondPoints.length > 0
                      ? mod.customBondPoints
                      : route.bondPoints.map((bp) => ({ ...bp, kind: 'staking' as const }))
                    ).map((bp, i) => {
                      const s = toSvg(bp.xMm, bp.yMm);
                      const fill = bp.kind === 'strain-relief' ? '#14b8a6' : bp.kind === 'tie-down' ? '#38bdf8' : '#10b981';
                      const canDragBond = isActive && Boolean(onMoveBondPoint) && Boolean(mod.customBondPoints?.length);
                      return (
                        <circle
                          key={`${mod.id}-bond-${i}`}
                          cx={s.x}
                          cy={s.y}
                          r={isActive ? 3.4 : 2}
                          fill={fill}
                          stroke="#020617"
                          strokeWidth={0.8}
                          className={canDragBond ? 'cursor-grab' : undefined}
                          onPointerDown={(e) => {
                            if (!canDragBond) return;
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setDrag({ kind: 'bond', index: i });
                          }}
                          onClick={(e) => { if (canDragBond) e.stopPropagation(); }}
                        >
                          <title>{`${bp.kind} bond ${i + 1} (${bp.xMm.toFixed(1)}, ${bp.yMm.toFixed(1)} mm)${canDragBond ? ' — drag to move' : ''}`}</title>
                        </circle>
                      );
                    })}
                    {/* Draggable red cut-trace X marker */}
                    {mod.cutTraceRequired && mod.cutPt && (() => {
                      const sc = toSvg(mod.cutPt.xMm, mod.cutPt.yMm);
                      const canDragCut = isActive && Boolean(onMoveCutPt);
                      return (
                        <g
                          key={`${mod.id}-cut`}
                          className={canDragCut ? 'cursor-grab' : undefined}
                          onPointerDown={(e) => {
                            if (!canDragCut) return;
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setDrag({ kind: 'cut' });
                          }}
                          onClick={(e) => { if (canDragCut) e.stopPropagation(); }}
                        >
                          <circle cx={sc.x} cy={sc.y} r={5.2} fill="#450a0a" stroke="#f43f5e" strokeWidth={1.3} />
                          <line x1={sc.x - 2.8} y1={sc.y - 2.8} x2={sc.x + 2.8} y2={sc.y + 2.8} stroke="#fecdd3" strokeWidth={1.5} />
                          <line x1={sc.x + 2.8} y1={sc.y - 2.8} x2={sc.x - 2.8} y2={sc.y + 2.8} stroke="#fecdd3" strokeWidth={1.5} />
                          <title>{`Cut trace (${mod.cutPt.xMm.toFixed(1)}, ${mod.cutPt.yMm.toFixed(1)} mm)${canDragCut ? ' — drag to move' : ''}`}</title>
                        </g>
                      );
                    })()}
                    {/* Draggable through-board TOP↔BOT feedthrough via marker */}
                    {mod.toSide && mod.toSide !== mod.side && mod.transitionViaPt && (() => {
                      const sv = toSvg(mod.transitionViaPt.xMm, mod.transitionViaPt.yMm);
                      const canDragVia = isActive && Boolean(onMoveViaPt);
                      return (
                        <circle
                          key={`${mod.id}-via`}
                          cx={sv.x}
                          cy={sv.y}
                          r={5}
                          fill="#0f172a"
                          stroke="#e879f9"
                          strokeWidth={1.5}
                          strokeDasharray="2 1.5"
                          className={canDragVia ? 'cursor-grab' : undefined}
                          onPointerDown={(e) => {
                            if (!canDragVia) return;
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setDrag({ kind: 'via' });
                          }}
                          onClick={(e) => { if (canDragVia) e.stopPropagation(); }}
                        >
                          <title>{`Via ${mod.side}→${mod.toSide} (${mod.transitionViaPt.xMm.toFixed(1)}, ${mod.transitionViaPt.yMm.toFixed(1)} mm)${canDragVia ? ' — drag to move' : ''}`}</title>
                        </circle>
                      );
                    })()}
                    {/* Corner angle badges on active mod */}
                    {corners.map((c, ci) => {
                      if (!c.sharp && c.angleDeg > 135) return null;
                      const sc = toSvg(c.point.xMm, c.point.yMm);
                      return (
                        <g key={`${mod.id}-corner-${ci}`} pointerEvents="none">
                          <rect
                            x={sc.x - 11}
                            y={sc.y - 16}
                            width={22}
                            height={10}
                            rx={2}
                            fill={c.sharp ? '#881337' : '#0f172a'}
                            stroke={c.sharp ? '#fb7185' : '#64748b'}
                            strokeWidth={0.7}
                          />
                          <text
                            x={sc.x}
                            y={sc.y - 8.5}
                            textAnchor="middle"
                            fill={c.sharp ? '#fecdd3' : '#cbd5e1'}
                            fontSize="7"
                            fontFamily="monospace"
                            fontWeight="700"
                          >
                            {Math.round(c.angleDeg)}°
                          </text>
                        </g>
                      );
                    })}
                    {/* Draggable custom waypoint handles */}
                    {isActive && mod.waypoints.map((wp, wi) => {
                      const sw = toSvg(wp.xMm, wp.yMm);
                      return (
                        <circle
                          key={`${mod.id}-wp-${wi}`}
                          cx={sw.x}
                          cy={sw.y}
                          r={4.2}
                          fill="#020617"
                          stroke="#e879f9"
                          strokeWidth={1.6}
                          className="cursor-grab"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setDrag({ kind: 'wp', index: wi });
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onDeleteWaypoint?.(wi);
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <title>{`Waypoint ${wi + 1} (${wp.xMm.toFixed(1)}, ${wp.yMm.toFixed(1)} mm) — drag to move, right-click to delete`}</title>
                        </circle>
                      );
                    })}
                  </>
                )}
                {mod.components.length > 0 && (
                  <g>
                    <rect
                      x={mid.x - 15}
                      y={mid.y - 7}
                      width={30}
                      height={14}
                      rx={2}
                      fill="#451a03"
                      stroke="#f59e0b"
                      strokeWidth={1.2}
                    />
                    <text
                      x={mid.x}
                      y={mid.y + 3}
                      textAnchor="middle"
                      fill="#fde68a"
                      fontSize="7.5"
                      fontFamily="monospace"
                      fontWeight="700"
                    >
                      {mod.components[0].refDes || mod.components[0].category.toUpperCase().slice(0, 3)}
                    </text>
                  </g>
                )}
                {(['a', 'b'] as const).map((ep) => {
                  const pt = ep === 'a' ? start : end;
                  const color = ep === 'a' ? '#f59e0b' : '#22d3ee';
                  const termMode: ReworkTerminationMode = (ep === 'a' ? mod.fromTerminationMode : mod.toTerminationMode) ?? 'pad-with-lead';
                  const hs = Boolean(ep === 'a' ? mod.fromHeatshrink : mod.toHeatshrink);
                  const termMeta = TERMINATION_MODES.find((t) => t.id === termMode) ?? TERMINATION_MODES[0];
                  const dir = ep === 'a' ? -1 : 1;
                  const r = isActive ? 4.5 : 3;
                  const isLifted = termMode !== 'pad-with-lead';
                  const showHs = hs && (termMode === 'lifted-lead' || termMode === 'lifted-lead-and-pad');
                  return (
                    <g key={`${mod.id}-ep-${ep}`}>
                      {isLifted && (
                        <line
                          x1={pt.x}
                          y1={pt.y}
                          x2={pt.x + dir * 7}
                          y2={pt.y - 5}
                          stroke={showHs ? '#f59e0b' : '#cbd5e1'}
                          strokeWidth={showHs ? 3.2 : 1.6}
                          strokeLinecap="round"
                        />
                      )}
                      {termMode === 'lifted-lead-and-pad' && (
                        <circle cx={pt.x} cy={pt.y} r={r + 2.2} fill="none" stroke="#38bdf8" strokeWidth={1} strokeDasharray="1.8 1.5" />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={r}
                        fill={termMode === 'lifted-lead' ? '#020617' : color}
                        stroke={color}
                        strokeWidth={termMode === 'lifted-lead' ? 1.8 : 1}
                      >
                        <title>{`${mod.label}·${ep.toUpperCase()} — ${termMeta.shortLabel}${showHs ? ' + heat-shrink' : ''}`}</title>
                      </circle>
                      <text x={pt.x + 6} y={pt.y - 5} fill={ep === 'a' ? '#fde68a' : '#67e8f9'} fontSize="8" fontFamily="monospace" fontWeight="700">
                        {mod.label}·{ep.toUpperCase()}{showHs ? ' HS' : ''}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9px] text-slate-400">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> A</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-cyan-400" /> B</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-amber-400 bg-slate-950" /> Lifted</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Stake</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-teal-400" /> Strain</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sky-400" /> Tie</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-fuchsia-400 bg-slate-950" /> Waypoint</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-rose-400 bg-rose-950" /> Cut</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-fuchsia-300 bg-slate-950" /> Via</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm border border-rose-400 bg-rose-950" /> Obstacle</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm border border-amber-400 bg-amber-950" /> Deadbug</span>
      </div>
    </div>
  );
}
