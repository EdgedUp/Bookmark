import { recordRender } from '../../utils/renderPerf';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { IpcBoardGeometry } from '../../core/ipcGeometryParser';
import {
  TERMINATION_MODES,
  buildReworkFilletedCenterline,
  buildReworkRoute,
  evaluateReworkCompliance,
  isModPlaced,
  resolveWireSpec,
  type ReworkBondKind,
  type ReworkBondPoint,
  type ReworkMod,
  type ReworkPoint2D,
  type ReworkTerminationMode,
} from './reworkData';
import {
  bondPointFromProjection,
  bondPointTMm,
  reprojectBondPoints,
  seedBondPointsFromAuto,
} from './reworkBondPoints';
import {
  checkRouteObstacles,
  computeRouteCorners,
  type ReworkObstacle,
} from './reworkRouting';
import {
  LONG_PRESS_MS,
  computeLiveRouteFeedback,
  evaluateStakePlacement,
  isLongPressCancelledByMove,
  layoutRouterLabels,
  shouldFireLongPress,
  type LabelBox,
  type RouterLabelInput,
} from './reworkRouterClarity';
import {
  bendStats,
  cameraBounds,
  clientToMmPoint,
  clientToSvgPoint,
  fitCameraToPoints,
  insertBendIntoWaypoints,
  isBeyondDragThreshold,
  mmToSvg,
  nearestRouteSegment,
  niceScaleBar,
  panCameraBySvgDelta,
  pinchCamera,
  resolveDragEnd,
  zoomCameraAt,
  type RouterCamera,
} from './reworkRouterCamera';

export interface ReworkRoutePreviewProps {
  mods: readonly ReworkMod[];
  activeModId: string | null;
  ipcGeometry: IpcBoardGeometry | null;
  obstacles?: readonly ReworkObstacle[];
  /** Board identity: per-mod cameras are keyed by it so boards never share views. */
  boardKey?: string;
  /** Append-only legacy callback; prefer onSetWaypoints (ordered insertion). */
  onAddWaypoint?: (pt: ReworkPoint2D) => void;
  /** Replace the active mod's waypoint list (one undo snapshot per call). */
  onSetWaypoints?: (pts: ReworkPoint2D[]) => void;
  onMoveWaypoint?: (index: number, pt: ReworkPoint2D) => void;
  onDeleteWaypoint?: (index: number) => void;
  onMoveCutPt?: (pt: ReworkPoint2D) => void;
  /** Stake drag commit: pt is projected onto the wire and carries tMm. */
  onMoveBondPoint?: (index: number, pt: ReworkPoint2D & { tMm?: number }) => void;
  /** Stake-mode click: projected bond point (panel seeds auto stakes first). */
  onAddBondPoint?: (bp: ReworkBondPoint) => void;
  onDeleteBondPoint?: (index: number) => void;
  /** Cut-mode click: place/move the cut-trace marker. */
  onPlaceCut?: (pt: ReworkPoint2D) => void;
  /** Via-mode click: place/move the through-board transition via. */
  onPlaceVia?: (pt: ReworkPoint2D) => void;
  onMoveViaPt?: (pt: ReworkPoint2D) => void;
  onSelectMod?: (id: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
}

type DragTarget =
  | { kind: 'wp'; index: number }
  | { kind: 'bond'; index: number }
  | { kind: 'cut' }
  | { kind: 'via' }
  | null;

type RouterMode = 'select' | 'add-bend' | 'stake' | 'cut' | 'via';
type LegendCategory = 'stake' | 'strain' | 'tie' | 'bend' | 'cut' | 'via' | 'obstacle' | 'deadbug';
type PtWithT = ReworkPoint2D & { tMm?: number };

interface Gesture {
  pointerId: number;
  button: number;
  startClient: { x: number; y: number };
  lastClient: { x: number; y: number };
  moved: boolean;
}

const DEFAULT_W = 340;
const H = 200;
const round2 = (n: number) => Number(n.toFixed(2));

const btnCls = (active = false, disabled = false) =>
  `rounded border px-1.5 py-0.5 text-[9px] ${
    disabled
      ? 'cursor-not-allowed border-slate-800 bg-slate-900 text-slate-600'
      : active
        ? 'border-cyan-500 bg-cyan-950/70 font-semibold text-cyan-100'
        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
  }`;

/**
 * Interactive top-down SVG router for white-wire routes.
 *
 * Camera is explicit per-mod state ({centerX, centerY, zoom}); it is never
 * derived from waypoints, so dragging a bend cannot rescale the canvas, and
 * switching mods and back restores each mod's view. Wheel zooms to the
 * cursor, empty-canvas / middle / right-drag pans, pinch zooms+pans, and
 * bend editing is explicit: Select vs Add Bend modes, hover-segment midpoint
 * handles, double-click insertion, right-click / Delete removal, Esc cancels
 * a drag. Commits happen once on pointer release (one undo snapshot each).
 */
export function ReworkRoutePreview({
  mods,
  activeModId,
  ipcGeometry,
  obstacles = [],
  boardKey = '',
  onAddWaypoint,
  onSetWaypoints,
  onMoveWaypoint,
  onDeleteWaypoint,
  onMoveCutPt,
  onMoveBondPoint,
  onAddBondPoint,
  onDeleteBondPoint,
  onPlaceCut,
  onPlaceVia,
  onMoveViaPt,
  onSelectMod,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
}: ReworkRoutePreviewProps) {
  recordRender('ReworkRoutePreview');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [sizeW, setSizeW] = useState(DEFAULT_W);
  const vp = useMemo(() => ({ width: Math.max(160, sizeW), height: H }), [sizeW]);

  const [mode, setMode] = useState<RouterMode>('select');
  const [showGrid, setShowGrid] = useState(true);
  const [snapStepMm, setSnapStepMm] = useState<0 | 0.5 | 1>(0);
  const [drag, setDrag] = useState<DragTarget>(null);
  const [dragPreviewPt, setDragPreviewPt] = useState<PtWithT | null>(null);
  const [stakeKind, setStakeKind] = useState<ReworkBondKind>('staking');
  const [hiddenLegend, setHiddenLegend] = useState<ReadonlySet<LegendCategory>>(new Set());
  const toggleLegend = (cat: LegendCategory) =>
    setHiddenLegend((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  const legendVisible = (cat: LegendCategory) => !hiddenLegend.has(cat);
  useEffect(() => { setStakeFeedback(null); setLongPressMenu(null); }, [mode]);
  const [selectedWp, setSelectedWp] = useState<{ modId: string; index: number } | null>(null);
  const [selectedStake, setSelectedStake] = useState<{ modId: string; index: number } | null>(null);
  const [stakeFeedback, setStakeFeedback] = useState<string | null>(null);
  const [longPressMenu, setLongPressMenu] = useState<{
    kind: 'wp' | 'bond';
    index: number;
    /** Position relative to the canvas box, CSS px. */
    x: number;
    y: number;
    label: string;
  } | null>(null);
  const [hoverSeg, setHoverSeg] = useState<{ segmentIndex: number; midpoint: ReworkPoint2D } | null>(null);
  const [cursorMm, setCursorMm] = useState<ReworkPoint2D | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const rawActiveMod = mods.find((m) => m.id === activeModId) ?? null;
  const activePlaced = Boolean(rawActiveMod && isModPlaced(rawActiveMod));
  const hasWireKind = Boolean(
    rawActiveMod && rawActiveMod.kind !== 'deadbug' && rawActiveMod.kind !== 'remove-component',
  );
  const canEditBends = hasWireKind && Boolean(onSetWaypoints || onAddWaypoint);
  const canStake = hasWireKind && Boolean(onAddBondPoint);
  const canPlaceCut = hasWireKind && Boolean(onPlaceCut);
  const canPlaceVia = hasWireKind && Boolean(onPlaceVia);

  const activeMod = useMemo(() => {
    if (!rawActiveMod || !drag || !dragPreviewPt) return rawActiveMod;
    if (drag.kind === 'wp') {
      const next = [...rawActiveMod.waypoints];
      next[drag.index] = dragPreviewPt;
      const preview = { ...rawActiveMod, waypoints: next };
      // Stakes ride the wire live during the bend drag, not just on commit.
      return preview.customBondPoints?.length
        ? { ...preview, customBondPoints: reprojectBondPoints(buildReworkRoute(preview).points, preview.customBondPoints) }
        : preview;
    }
    if (drag.kind === 'bond') {
      const base = rawActiveMod.customBondPoints?.length
        ? [...rawActiveMod.customBondPoints]
        : seedBondPointsFromAuto(
            buildReworkRoute(rawActiveMod).points,
            buildReworkRoute(rawActiveMod).bondPoints,
          );
      if (base[drag.index]) base[drag.index] = { ...base[drag.index], ...dragPreviewPt };
      return { ...rawActiveMod, customBondPoints: base };
    }
    if (drag.kind === 'cut') return { ...rawActiveMod, cutPt: dragPreviewPt };
    if (drag.kind === 'via') {
      const preview = { ...rawActiveMod, transitionViaPt: dragPreviewPt };
      return preview.customBondPoints?.length
        ? { ...preview, customBondPoints: reprojectBondPoints(buildReworkRoute(preview).points, preview.customBondPoints) }
        : preview;
    }
    return rawActiveMod;
  }, [rawActiveMod, drag, dragPreviewPt]);

  // ---- Point sets for explicit fit actions ---------------------------------
  const boardPoints = useMemo<ReworkPoint2D[]>(() => {
    const pts: ReworkPoint2D[] = (ipcGeometry?.profileOutline ?? []).map((p) => ({ xMm: p.x, yMm: p.y }));
    for (const m of mods) {
      if (!isModPlaced(m)) continue;
      pts.push(m.fromPt, m.toPt, ...m.waypoints);
    }
    return pts.length > 0 ? pts : [{ xMm: 0, yMm: 0 }, { xMm: 60, yMm: 40 }];
  }, [ipcGeometry, mods]);
  const hasBoardExtent = Boolean(ipcGeometry?.profileOutline?.length) || mods.some((m) => isModPlaced(m));

  const wirePoints = useMemo<ReworkPoint2D[]>(() => {
    if (!rawActiveMod) return boardPoints;
    const pts: ReworkPoint2D[] = [rawActiveMod.fromPt, ...rawActiveMod.waypoints];
    if (rawActiveMod.kind !== 'remove-component') pts.push(rawActiveMod.toPt);
    if (rawActiveMod.transitionViaPt) pts.push(rawActiveMod.transitionViaPt);
    if (rawActiveMod.cutPt) pts.push(rawActiveMod.cutPt);
    for (const bp of rawActiveMod.customBondPoints ?? []) pts.push(bp);
    return pts;
  }, [rawActiveMod, boardPoints]);

  // ---- Per-mod explicit camera ---------------------------------------------
  const cameraKey = `${boardKey}::${activeModId ?? '__board__'}`;
  const [cameras, setCameras] = useState<Record<string, RouterCamera>>({});
  const autoBoardFitRef = useRef<Set<string>>(new Set());
  const fallbackCamera = useMemo(
    () => fitCameraToPoints(activePlaced ? wirePoints : boardPoints, vp, activePlaced ? 26 : 14),
    // Fallback only paints until the stored camera is seeded by the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cameraKey, vp],
  );
  const camera: RouterCamera = cameras[cameraKey] ?? fallbackCamera;
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const vpRef = useRef(vp);
  vpRef.current = vp;

  const setCamera = (next: RouterCamera) => {
    // Any explicit camera action cancels the pending auto board->wire fit.
    autoBoardFitRef.current.delete(cameraKey);
    cameraRef.current = next;
    setCameras((prev) => ({ ...prev, [cameraKey]: next }));
  };

  // Seed a mod's camera once (fit wire when placed, else fit board). Stored
  // cameras are never recomputed from waypoints, so edits/drags/switching
  // back preserve the view exactly. A board-fit seeded before placement is
  // upgraded to a wire fit once, when the mod becomes placed.
  useEffect(() => {
    if (cameras[cameraKey]) {
      if (activePlaced && autoBoardFitRef.current.has(cameraKey)) {
        autoBoardFitRef.current.delete(cameraKey);
        setCameras((prev) => ({ ...prev, [cameraKey]: fitCameraToPoints(wirePoints, vp, 26) }));
      }
      return;
    }
    if (!activePlaced && !hasBoardExtent) return; // wait for real extent
    if (!activePlaced) autoBoardFitRef.current.add(cameraKey);
    setCameras((prev) =>
      prev[cameraKey]
        ? prev
        : { ...prev, [cameraKey]: fitCameraToPoints(activePlaced ? wirePoints : boardPoints, vp, activePlaced ? 26 : 14) },
    );
    // wirePoints/boardPoints identity changes on every edit by design; the
    // guards above make this seed-once, so they are read, not depended on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraKey, activePlaced, hasBoardExtent, cameras, vp]);

  const boardFitZoom = useMemo(() => fitCameraToPoints(boardPoints, vp, 14).zoom, [boardPoints, vp]);
  const zoomPct = Math.round((camera.zoom / boardFitZoom) * 100);
  const bounds = cameraBounds(camera, vp);
  const toSvg = (xMm: number, yMm: number) => mmToSvg(camera, vp, xMm, yMm);

  const fitBoard = () => setCamera(fitCameraToPoints(boardPoints, vp, 14));
  const zoomWire = () => setCamera(fitCameraToPoints(wirePoints, vp, 26));
  const selectedIndex =
    selectedWp && rawActiveMod && selectedWp.modId === rawActiveMod.id &&
    selectedWp.index < rawActiveMod.waypoints.length
      ? selectedWp.index
      : null;
  const fitSelection = () => {
    if (rawActiveMod && selectedIndex !== null) {
      const wps = rawActiveMod.waypoints;
      const prev = selectedIndex === 0 ? rawActiveMod.fromPt : wps[selectedIndex - 1];
      const next = selectedIndex === wps.length - 1 ? rawActiveMod.toPt : wps[selectedIndex + 1];
      setCamera(fitCameraToPoints([prev, wps[selectedIndex], next], vp, 34));
    } else {
      zoomWire();
    }
  };
  const zoomBy = (factor: number) =>
    setCamera(zoomCameraAt(cameraRef.current, { xMm: cameraRef.current.centerX, yMm: cameraRef.current.centerY }, factor));

  // ---- Coordinate helpers ----------------------------------------------------
  const snapPt = (pt: ReworkPoint2D): ReworkPoint2D => {
    if (snapStepMm <= 0) return { xMm: round2(pt.xMm), yMm: round2(pt.yMm) };
    return {
      xMm: round2(Math.round(pt.xMm / snapStepMm) * snapStepMm),
      yMm: round2(Math.round(pt.yMm / snapStepMm) * snapStepMm),
    };
  };
  const clientToMm = (clientX: number, clientY: number, snap = false): ReworkPoint2D | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = clientToMmPoint(cameraRef.current, vpRef.current, clientX, clientY, svg.getBoundingClientRect());
    return snap ? snapPt(pt) : pt;
  };

  // Measure canvas width so the viewBox aspect tracks the panel (letterbox
  // math still handles any residual mismatch).
  useEffect(() => {
    const el = canvasRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.clientWidth);
      if (w > 0) setSizeW((prev) => (Math.abs(prev - w) > 1 ? w : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel zoom-to-cursor: native non-passive listener so preventDefault
  // actually stops page scroll / browser pinch-zoom.
  const setCameraRef = useRef(setCamera);
  setCameraRef.current = setCamera;
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const anchor = clientToMmPoint(cameraRef.current, vpRef.current, e.clientX, e.clientY, rect);
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * rect.height : e.deltaY;
      const factor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0016));
      setCameraRef.current(zoomCameraAt(cameraRef.current, anchor, factor));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ---- Bend editing ----------------------------------------------------------
  const activeRoute = useMemo(
    () => (activeMod && hasWireKind ? buildReworkRoute(activeMod) : null),
    [activeMod, hasWireKind],
  );

  const insertBend = (segmentIndex: number, point: ReworkPoint2D) => {
    if (!rawActiveMod || !activeRoute || !canEditBends) return;
    const result = insertBendIntoWaypoints(activeRoute.points, activeRoute.viaIndex, segmentIndex, point);
    if (result.inserted) {
      if (onSetWaypoints) onSetWaypoints(result.waypoints);
      else onAddWaypoint?.(point);
    }
    setSelectedWp({ modId: rawActiveMod.id, index: result.insertedIndex });
    setHoverSeg(null);
  };

  const insertAtClient = (clientX: number, clientY: number, requireNearWire: boolean) => {
    if (!activeRoute) return;
    const raw = clientToMm(clientX, clientY);
    if (!raw) return;
    const near = nearestRouteSegment(activeRoute.points, raw);
    if (!near) return;
    const nearThresholdMm = 12 / cameraRef.current.zoom;
    if (requireNearWire && near.distanceMm > nearThresholdMm) return;
    // On the wire: insert at the projection. Off the wire (Add Bend click):
    // insert at the cursor, ordered by the nearest segment.
    const point = near.distanceMm <= nearThresholdMm ? snapPt(near.point) : snapPt(raw);
    insertBend(near.segmentIndex, point);
  };

  const deleteBend = (index: number) => {
    setHoverSeg(null);
    onDeleteWaypoint?.(index);
    setSelectedWp((prev) => (prev && prev.index === index ? null : prev));
  };

  // ---- Pointer gestures: pan / click / pinch / drag --------------------------
  const gestureRef = useRef<Gesture | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    startCamera: RouterCamera;
    anchorMm: ReworkPoint2D;
    startDist: number;
  } | null>(null);
  const pendingSelectRef = useRef<string | null>(null);
  const suppressContextMenuRef = useRef(false);
  const suppressContextMenuTimerRef = useRef<number | null>(null);
  // Clear suppression AND its expiry timer together: a stale timer from a
  // right-drag pan must never fire later and cancel suppression for a newer
  // gesture, and a fast follow-up right-click (next pointerdown) must not
  // have its contextmenu swallowed by the previous drag's suppression.
  const clearSuppressContextMenu = () => {
    suppressContextMenuRef.current = false;
    if (suppressContextMenuTimerRef.current !== null) {
      window.clearTimeout(suppressContextMenuTimerRef.current);
      suppressContextMenuTimerRef.current = null;
    }
  };
  useEffect(() => () => {
    if (suppressContextMenuTimerRef.current !== null) {
      window.clearTimeout(suppressContextMenuTimerRef.current);
      suppressContextMenuTimerRef.current = null;
    }
  }, []);
  const dragOriginalRef = useRef<PtWithT | null>(null);
  const hoveredRef = useRef(false);
  // Drag previews are coalesced to animation frames: pointermove can fire
  // far faster than paint, and live length/clearance recompute per preview.
  const pendingPreviewRef = useRef<PtWithT | null>(null);
  const previewRafRef = useRef<number | null>(null);
  const longPressRef = useRef<{
    timer: number;
    startMs: number;
    start: { x: number; y: number };
    current: { x: number; y: number };
  } | null>(null);

  const cancelLongPress = () => {
    if (longPressRef.current) {
      window.clearTimeout(longPressRef.current.timer);
      longPressRef.current = null;
    }
  };

  const setDragPreviewCoalesced = (pt: PtWithT) => {
    pendingPreviewRef.current = pt;
    if (previewRafRef.current !== null) return;
    previewRafRef.current = window.requestAnimationFrame(() => {
      previewRafRef.current = null;
      if (pendingPreviewRef.current) setDragPreviewPt(pendingPreviewRef.current);
    });
  };

  const flushDragPreview = (): PtWithT | null => {
    if (previewRafRef.current !== null) {
      window.cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    const pt = pendingPreviewRef.current ?? dragPreviewPt;
    pendingPreviewRef.current = null;
    return pt;
  };

  const cancelDrag = () => {
    // Esc / pinch takeover / long-press menu: discard the preview,
    // original point stands, nothing commits.
    cancelLongPress();
    if (previewRafRef.current !== null) {
      window.cancelAnimationFrame(previewRafRef.current);
      previewRafRef.current = null;
    }
    pendingPreviewRef.current = null;
    setDrag(null);
    setDragPreviewPt(null);
    dragOriginalRef.current = null;
  };

  const startHandleDrag = (e: ReactPointerEvent, target: Exclude<DragTarget, null>, original: PtWithT) => {
    if (e.button !== 0) return; // right/middle press pans (or clean right-click deletes)
    e.stopPropagation();
    pendingSelectRef.current = null;
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch { /* synthetic pointers in tests */ }
    dragOriginalRef.current = original;
    pendingPreviewRef.current = original;
    setDrag(target);
    setDragPreviewPt(original);
    if (target.kind === 'wp' && rawActiveMod) {
      setSelectedWp({ modId: rawActiveMod.id, index: target.index });
      setSelectedStake(null);
    }
    if (target.kind === 'bond' && rawActiveMod) {
      setSelectedStake({ modId: rawActiveMod.id, index: target.index });
      setSelectedWp(null);
    }
    // Touch/pen long-press (~500 ms, movement cancels) opens the delete
    // menu for bends/stakes; a normal drag that moves cancels it.
    cancelLongPress();
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') &&
        (target.kind === 'wp' || target.kind === 'bond')) {
      const start = { x: e.clientX, y: e.clientY };
      const startMs = performance.now();
      const timer = window.setTimeout(() => {
        const lp = longPressRef.current;
        if (!lp || !shouldFireLongPress({
          startMs: lp.startMs,
          nowMs: performance.now(),
          start: lp.start,
          current: lp.current,
          pointerCount: pointersRef.current.size,
        })) return;
        longPressRef.current = null;
        const rect = canvasRef.current?.getBoundingClientRect();
        cancelDrag();
        setLongPressMenu({
          kind: target.kind,
          index: target.index,
          x: rect ? start.x - rect.left : start.x,
          y: rect ? start.y - rect.top : start.y,
          label: target.kind === 'wp' ? `Bend ${target.index + 1}` : `Stake ${target.index + 1}`,
        });
      }, LONG_PRESS_MS);
      longPressRef.current = { timer, startMs, start, current: start };
    }
  };

  const onPointerDownCapture = (e: ReactPointerEvent) => {
    // A new press starts a new gesture: any suppression left over from a
    // previous right-drag pan no longer applies to this press's contextmenu.
    clearSuppressContextMenu();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2 && svgRef.current) {
      const [p1, p2] = [...pointersRef.current.values()];
      const rect = svgRef.current.getBoundingClientRect();
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      pinchRef.current = {
        startCamera: cameraRef.current,
        anchorMm: clientToMmPoint(cameraRef.current, vpRef.current, mid.x, mid.y, rect),
        startDist: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
      };
      cancelDrag();
      gestureRef.current = null;
      setIsPanning(true);
    }
  };

  const onSvgPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    containerRef.current?.focus({ preventScroll: true });
    setLongPressMenu(null);
    if (pinchRef.current) return;
    if (e.button === 1) e.preventDefault(); // no autoscroll
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    gestureRef.current = {
      pointerId: e.pointerId,
      button: e.button,
      startClient: { x: e.clientX, y: e.clientY },
      lastClient: { x: e.clientX, y: e.clientY },
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch { /* synthetic pointers in tests */ }
  };

  const onSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const raw = clientToMm(e.clientX, e.clientY);
    if (raw) setCursorMm(raw);

    if (pinchRef.current && pointersRef.current.size >= 2 && svgRef.current) {
      const [p1, p2] = [...pointersRef.current.values()];
      const rect = svgRef.current.getBoundingClientRect();
      const midClient = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const svgMid = clientToSvgPoint(midClient.x, midClient.y, rect, vpRef.current);
      const factor = Math.hypot(p2.x - p1.x, p2.y - p1.y) / pinchRef.current.startDist;
      setCamera(pinchCamera(pinchRef.current.startCamera, pinchRef.current.anchorMm, svgMid, vpRef.current, factor));
      return;
    }

    if (drag) {
      if (longPressRef.current) {
        longPressRef.current.current = { x: e.clientX, y: e.clientY };
        if (isLongPressCancelledByMove(longPressRef.current.start, longPressRef.current.current)) {
          cancelLongPress();
        }
      }
      const rawPt = clientToMm(e.clientX, e.clientY);
      if (!rawPt) return;
      if (drag.kind === 'bond' && activeRoute) {
        // Stakes ride the wire: preview is the projection, with arc length.
        const bp = bondPointFromProjection(activeRoute.points, rawPt);
        if (bp) setDragPreviewCoalesced({ xMm: bp.xMm, yMm: bp.yMm, tMm: bp.tMm });
      } else {
        setDragPreviewCoalesced(snapPt(rawPt));
      }
      return;
    }

    const gesture = gestureRef.current;
    if (gesture && gesture.pointerId === e.pointerId) {
      const dxClient = e.clientX - gesture.lastClient.x;
      const dyClient = e.clientY - gesture.lastClient.y;
      gesture.lastClient = { x: e.clientX, y: e.clientY };
      if (!gesture.moved && isBeyondDragThreshold(gesture.startClient, { x: e.clientX, y: e.clientY })) {
        gesture.moved = true;
        setIsPanning(true);
        if (gesture.button === 2) {
          suppressContextMenuRef.current = true;
          if (suppressContextMenuTimerRef.current !== null) {
            window.clearTimeout(suppressContextMenuTimerRef.current);
            suppressContextMenuTimerRef.current = null;
          }
        }
      }
      if (gesture.moved && svgRef.current) {
        const rect = svgRef.current.getBoundingClientRect();
        const uni = clientToSvgPoint(e.clientX, e.clientY, rect, vpRef.current).uni || 1;
        setCamera(panCameraBySvgDelta(cameraRef.current, dxClient / uni, dyClient / uni));
      }
      return;
    }

    // Hover: highlight nearest active-wire segment + midpoint handle.
    if (activeRoute && (canEditBends || canStake) && (mode === 'select' || mode === 'add-bend' || mode === 'stake') && raw) {
      const near = nearestRouteSegment(activeRoute.points, raw);
      if (near && near.distanceMm <= 10 / cameraRef.current.zoom) {
        setHoverSeg((prev) =>
          prev?.segmentIndex === near.segmentIndex &&
          Math.abs(prev.midpoint.xMm - near.midpoint.xMm) < 0.001 &&
          Math.abs(prev.midpoint.yMm - near.midpoint.yMm) < 0.001
            ? prev
            : { segmentIndex: near.segmentIndex, midpoint: near.midpoint },
        );
      } else {
        setHoverSeg(null);
      }
    }
  };

  const endPointer = (e: ReactPointerEvent<SVGSVGElement>, cancelled: boolean) => {
    cancelLongPress();
    pointersRef.current.delete(e.pointerId);
    if (pinchRef.current) {
      if (pointersRef.current.size < 2) {
        pinchRef.current = null;
        setIsPanning(false);
      }
      return;
    }
    if (drag) {
      // Commit exactly once, on release, with the latest coalesced preview.
      const preview = flushDragPreview();
      const original = dragOriginalRef.current ?? preview ?? { xMm: 0, yMm: 0 };
      const { commit } = resolveDragEnd(original, preview, cancelled);
      const commitT = preview?.tMm;
      if (commit && (commit.xMm !== original.xMm || commit.yMm !== original.yMm ||
          (commitT !== undefined && Math.abs(commitT - (original.tMm ?? -1)) > 0.001))) {
        if (drag.kind === 'wp') onMoveWaypoint?.(drag.index, commit);
        else if (drag.kind === 'bond') onMoveBondPoint?.(drag.index, { ...commit, tMm: commitT });
        else if (drag.kind === 'cut') onMoveCutPt?.(commit);
        else if (drag.kind === 'via') onMoveViaPt?.(commit);
      }
      cancelDrag();
      return;
    }
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== e.pointerId) return;
    gestureRef.current = null;
    setIsPanning(false);
    const pendingSelect = pendingSelectRef.current;
    pendingSelectRef.current = null;
    if (cancelled || gesture.moved || gesture.button !== 0) {
      // A right-drag's contextmenu may fire after pointerup; keep the
      // suppression until it arrives (cleared in onContextMenu / timeout).
      if (gesture.button === 2 && gesture.moved) {
        if (suppressContextMenuTimerRef.current !== null) {
          window.clearTimeout(suppressContextMenuTimerRef.current);
        }
        suppressContextMenuTimerRef.current = window.setTimeout(() => {
          suppressContextMenuRef.current = false;
          suppressContextMenuTimerRef.current = null;
        }, 600);
      }
      return;
    }
    // Clean left click.
    if (pendingSelect && pendingSelect !== activeModId) {
      onSelectMod?.(pendingSelect);
    } else if (mode === 'add-bend' && canEditBends) {
      insertAtClient(e.clientX, e.clientY, false);
    } else if (mode === 'stake' && canStake && activeRoute) {
      const rawPt = clientToMm(e.clientX, e.clientY);
      if (rawPt) {
        // Near-wire only: a far click must not drop a stake on the wire.
        const verdict = evaluateStakePlacement(activeRoute.points, rawPt, cameraRef.current.zoom);
        if (!verdict.accept) {
          setStakeFeedback(
            `Too far from the wire (${verdict.distanceMm.toFixed(1)} mm away, limit ${verdict.thresholdMm.toFixed(1)} mm) — click within ~16 px of the wire to place a stake. No stake placed.`,
          );
        } else {
          setStakeFeedback(null);
          const bp = bondPointFromProjection(activeRoute.points, rawPt, stakeKind);
          if (bp) onAddBondPoint?.(bp);
        }
      }
    } else if (mode === 'cut' && canPlaceCut) {
      const rawPt = clientToMm(e.clientX, e.clientY, true);
      if (rawPt) onPlaceCut?.(rawPt);
    } else if (mode === 'via' && canPlaceVia) {
      const rawPt = clientToMm(e.clientX, e.clientY, true);
      if (rawPt) onPlaceVia?.(rawPt);
    } else if (mode === 'select') {
      setSelectedWp(null);
    }
  };

  // ---- Keyboard (router focused or hovered; never hijack inputs) -------------
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && drag) {
      e.preventDefault();
      cancelDrag();
      return;
    }
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toUpperCase() ?? '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
    const focusedWithin = Boolean(containerRef.current?.contains(document.activeElement));
    if (!focusedWithin && !hoveredRef.current) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return; // Ctrl+Z/Y: panel-level undo
    const panStep = e.shiftKey ? 120 : 40;
    switch (e.key) {
      case 'Escape':
        if (longPressMenu) setLongPressMenu(null);
        else if (mode !== 'select') setMode('select');
        else { setSelectedWp(null); setSelectedStake(null); }
        break;
      case 'Delete':
      case 'Backspace':
        if (selectedIndex !== null) {
          e.preventDefault();
          deleteBend(selectedIndex);
        } else if (selectedStake && rawActiveMod && selectedStake.modId === rawActiveMod.id && onDeleteBondPoint) {
          e.preventDefault();
          onDeleteBondPoint(selectedStake.index);
          setSelectedStake(null);
        }
        break;
      case '+':
      case '=':
        e.preventDefault();
        zoomBy(1.25);
        break;
      case '-':
      case '_':
        e.preventDefault();
        zoomBy(0.8);
        break;
      case '0':
        e.preventDefault();
        fitBoard();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        setCamera(panCameraBySvgDelta(cameraRef.current, panStep, 0));
        break;
      case 'ArrowRight':
        e.preventDefault();
        setCamera(panCameraBySvgDelta(cameraRef.current, -panStep, 0));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setCamera(panCameraBySvgDelta(cameraRef.current, 0, panStep));
        break;
      case 'ArrowDown':
        e.preventDefault();
        setCamera(panCameraBySvgDelta(cameraRef.current, 0, -panStep));
        break;
      case 'v':
      case 'V':
        setMode('select');
        break;
      case 'b':
      case 'B':
        if (canEditBends) setMode('add-bend');
        break;
      case 's':
      case 'S':
        if (canStake) setMode('stake');
        break;
      default:
        break;
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- Derived render data -----------------------------------------------------
  const gridLines = useMemo(() => {
    if (!showGrid) return null;
    const steps = [0.5, 1, 2, 5, 10, 20, 50, 100];
    let step = steps.find((s) => s * camera.zoom >= 16) ?? 100;
    while ((bounds.maxX - bounds.minX) / step > 90) step *= 2;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = Math.ceil(bounds.minX / step) * step; x <= bounds.maxX; x += step) xs.push(round2(x));
    for (let y = Math.ceil(bounds.minY / step) * step; y <= bounds.maxY; y += step) ys.push(round2(y));
    return { step, xs, ys };
  }, [showGrid, camera.zoom, bounds.minX, bounds.maxX, bounds.minY, bounds.maxY]);

  const outlinePoints = useMemo(() => {
    const pts = ipcGeometry?.profileOutline;
    if (!pts || pts.length < 3) return null;
    return pts.map((p) => {
      const s = mmToSvg(camera, vp, p.x, p.y);
      return `${s.x.toFixed(1)},${s.y.toFixed(1)}`;
    }).join(' ');
  }, [ipcGeometry, camera, vp]);

  const visibleObstacles = useMemo(() => {
    const filtered = obstacles.filter((o) => {
      if (activeMod && o.kind === 'component' && o.side && o.side !== activeMod.side) return false;
      return o.maxXMm >= bounds.minX && o.minXMm <= bounds.maxX && o.maxYMm >= bounds.minY && o.minYMm <= bounds.maxY;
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

  // Live length/clearance for the route as previewed right now: activeMod
  // already carries the drag preview, so this updates while dragging, not
  // only on release. Obstacle crossings reuse activeHitIds above (the
  // existing checkRouteObstacles logic); other-wire clearance is new.
  const liveFeedback = useMemo(() => {
    if (!activeMod || !activeRoute) return null;
    const otherWires = mods
      .filter((m) => m.id !== activeMod.id && m.visible && isModPlaced(m) &&
        m.kind !== 'deadbug' && m.kind !== 'remove-component' &&
        (m.side === activeMod.side || m.toSide === activeMod.side))
      .map((m) => ({ label: m.label, points: buildReworkRoute(m).points }));
    const fb = computeLiveRouteFeedback({ points: activeRoute.points, otherWires });
    const hitLabels = obstacles.filter((o) => activeHitIds.has(o.id)).map((o) => o.label);
    const warnings = [...fb.warnings];
    if (hitLabels.length > 0) {
      warnings.unshift(
        `crosses ${hitLabels.slice(0, 3).join(', ')}${hitLabels.length > 3 ? ` +${hitLabels.length - 3} more` : ''}`,
      );
    }
    return { ...fb, obstacleHitLabels: hitLabels, warnings };
  }, [activeMod, activeRoute, mods, obstacles, activeHitIds]);

  const selectedStakeIndex =
    selectedStake && rawActiveMod && selectedStake.modId === rawActiveMod.id ? selectedStake.index : null;
  const selectedStakeT = (() => {
    if (!activeMod || !activeRoute || selectedStakeIndex === null) return null;
    const bps = activeMod.customBondPoints?.length
      ? activeMod.customBondPoints
      : seedBondPointsFromAuto(activeRoute.points, activeRoute.bondPoints);
    const bp = bps[selectedStakeIndex];
    return bp ? bondPointTMm(activeRoute.points, bp) : null;
  })();

  // Collision-avoided endpoint labels: active mod A+B at top priority,
  // other mods one quiet label; bend handles and pins are fixed boxes so
  // labels never cover them. Displaced labels get leader lines.
  const placedLabels = useMemo(() => {
    const inputs: RouterLabelInput[] = [];
    const fixed: LabelBox[] = [];
    for (const rawMod of mods) {
      if (!rawMod.visible || !isModPlaced(rawMod)) continue;
      const isActive = rawMod.id === activeModId;
      const mod = isActive && activeMod ? activeMod : rawMod;
      const a = mmToSvg(camera, vp, mod.fromPt.xMm, mod.fromPt.yMm);
      fixed.push({ x: a.x - 5, y: a.y - 5, width: 10, height: 10 });
      if (mod.kind === 'remove-component') {
        inputs.push({
          id: `${mod.id}:dnp`, text: `${mod.label} (DNP)`, anchor: a,
          priority: isActive ? 3 : 1, fontSize: 8,
        });
        continue;
      }
      const b = mmToSvg(camera, vp, mod.toPt.xMm, mod.toPt.yMm);
      fixed.push({ x: b.x - 5, y: b.y - 5, width: 10, height: 10 });
      if (isActive) {
        inputs.push({
          id: `${mod.id}:a`,
          text: `${mod.label}·A${mod.fromHeatshrink ? ' HS' : ''}`,
          anchor: a, priority: 3, fontSize: 8,
        });
        inputs.push({
          id: `${mod.id}:b`,
          text: `${mod.label}·B${mod.toHeatshrink ? ' HS' : ''}`,
          anchor: b, priority: 3, fontSize: 8,
        });
        for (const wp of mod.waypoints) {
          const w = mmToSvg(camera, vp, wp.xMm, wp.yMm);
          fixed.push({ x: w.x - 7, y: w.y - 7, width: 14, height: 14 });
        }
      } else {
        inputs.push({ id: `${mod.id}:a`, text: mod.label, anchor: a, priority: 1, fontSize: 7 });
      }
    }
    return layoutRouterLabels(inputs, vp, fixed);
  }, [mods, activeMod, activeModId, camera, vp]);

  const scaleBar = niceScaleBar(camera.zoom);
  const hint =
    mode === 'stake'
      ? 'Stake: click on or within ~16 px of the wire to place a stake there (far clicks place nothing). Drag a stake along the wire, right-click or long-press a stake to delete it, Esc for Select.'
      : mode === 'cut'
        ? 'Cut: click to place the cut-trace marker there (enables cut-trace isolation). Drag the marker to move it, Esc for Select.'
        : mode === 'via'
          ? 'Via: click to place the through-board transition via there (wire continues on the opposite side). Drag the via to move it, Esc for Select.'
          : mode === 'add-bend'
      ? 'Add Bend: click the wire to insert a bend at that point (or click anywhere to drop one, ordered by nearest segment). Drag empty space to pan, Esc for Select.'
      : selectedIndex !== null
        ? `Bend ${selectedIndex + 1} selected: drag to move, Delete or right-click to remove, edit XY below. Esc deselects.`
        : 'Select: drag bends/stakes to move, tap to select, long-press (touch) or right-click to delete, hover the wire for a + midpoint handle, double-click wire to insert a bend, drag empty space / wheel / pinch to pan & zoom.';

  const commitBendXY = (index: number, axis: 'xMm' | 'yMm', input: HTMLInputElement) => {
    if (!rawActiveMod) return;
    const current = rawActiveMod.waypoints[index];
    if (!current) return;
    const value = input.value.trim() === '' ? NaN : Number(input.value);
    if (!Number.isFinite(value) || round2(value) === current[axis]) {
      input.value = String(current[axis]); // reset invalid / unchanged edit
      return;
    }
    onMoveWaypoint?.(index, { ...current, [axis]: round2(value) });
  };
  const selectedBend = activeMod && selectedIndex !== null ? activeMod.waypoints[selectedIndex] : null;
  const selectedStats =
    activeMod && selectedBend && selectedIndex !== null
      ? bendStats(
          selectedIndex === 0 ? activeMod.fromPt : activeMod.waypoints[selectedIndex - 1],
          selectedBend,
          selectedIndex === activeMod.waypoints.length - 1 ? activeMod.toPt : activeMod.waypoints[selectedIndex + 1],
        )
      : null;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className="space-y-1 outline-none focus:ring-1 focus:ring-cyan-700/60 rounded"
      onMouseEnter={() => { hoveredRef.current = true; }}
      onMouseLeave={() => { hoveredRef.current = false; }}
      aria-label="Manual 2D router. Plus and minus zoom, 0 fits board, arrows pan, B adds bends, V selects."
    >
      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400">
        <span className="font-medium text-slate-300">Manual 2D Router (mm)</span>
        <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Router tools">
          <button type="button" data-testid="router-mode-select" aria-pressed={mode === 'select'}
            onClick={() => setMode('select')} className={btnCls(mode === 'select')}
            title="Select mode (V): drag bends, pan empty space, double-click wire to insert a bend">
            Select
          </button>
          <button type="button" data-testid="router-mode-add-bend" aria-pressed={mode === 'add-bend'}
            disabled={!canEditBends}
            onClick={() => setMode('add-bend')} className={btnCls(mode === 'add-bend', !canEditBends)}
            title={canEditBends ? 'Add Bend mode (B): click the wire to insert a bend there' : 'Add Bend needs an active wire mod'}>
            Add Bend
          </button>
          <button type="button" data-testid="router-mode-stake" aria-pressed={mode === 'stake'}
            disabled={!canStake}
            onClick={() => setMode('stake')} className={btnCls(mode === 'stake', !canStake)}
            title={canStake ? 'Stake mode (S): click the wire to place a staking / strain-relief / tie-down point' : 'Stake needs an active wire mod'}>
            Stake
          </button>
          <button type="button" data-testid="router-mode-cut" aria-pressed={mode === 'cut'}
            disabled={!canPlaceCut}
            onClick={() => setMode('cut')} className={btnCls(mode === 'cut', !canPlaceCut)}
            title={canPlaceCut ? 'Cut mode: click to place the cut-trace marker' : 'Cut needs an active wire mod'}>
            Cut
          </button>
          <button type="button" data-testid="router-mode-via" aria-pressed={mode === 'via'}
            disabled={!canPlaceVia}
            onClick={() => setMode('via')} className={btnCls(mode === 'via', !canPlaceVia)}
            title={canPlaceVia ? 'Via mode: click to place the through-board transition via' : 'Via needs an active wire mod'}>
            Via
          </button>
          {mode === 'stake' && (
            <select data-testid="router-stake-kind" aria-label="Stake kind"
              className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[9px] text-slate-300"
              value={stakeKind} onChange={(e) => setStakeKind(e.target.value as ReworkBondKind)}
              title="Kind for newly placed stakes">
              <option value="staking">Staking</option>
              <option value="strain-relief">Strain relief</option>
              <option value="tie-down">Tie-down</option>
            </select>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1 text-[10px] text-slate-400">
        <button type="button" data-testid="router-zoom-out" onClick={() => zoomBy(0.8)} className={btnCls()} title="Zoom out (-)">−</button>
        <span data-testid="router-zoom-pct" className="min-w-[38px] text-center font-mono text-[9px] text-slate-300"
          title="Zoom relative to Fit Board (100%)">{zoomPct}%</span>
        <button type="button" data-testid="router-zoom-in" onClick={() => zoomBy(1.25)} className={btnCls()} title="Zoom in (+)">+</button>
        <button type="button" data-testid="router-fit-board" onClick={fitBoard} className={btnCls()} title="Fit whole board (0)">Fit Board</button>
        <button type="button" data-testid="router-zoom-wire" onClick={zoomWire} disabled={!activePlaced}
          className={btnCls(false, !activePlaced)} title={activePlaced ? 'Fit the active wire' : 'Place both wire endpoints first'}>Zoom Wire</button>
        <button type="button" data-testid="router-fit-selection" onClick={fitSelection}
          disabled={selectedIndex === null && !activePlaced}
          className={btnCls(false, selectedIndex === null && !activePlaced)}
          title={selectedIndex !== null ? 'Fit the selected bend and its neighbours' : 'Fit the active wire (select a bend to fit around it)'}>
          Fit Selection
        </button>
        <button type="button" data-testid="router-undo" onClick={onUndo} disabled={!onUndo || !canUndo}
          className={btnCls(false, !onUndo || !canUndo)} title="Undo (Ctrl+Z)">Undo</button>
        <button type="button" data-testid="router-redo" onClick={onRedo} disabled={!onRedo || !canRedo}
          className={btnCls(false, !onRedo || !canRedo)} title="Redo (Ctrl+Shift+Z)">Redo</button>
        <span className="flex-1" />
        <button type="button" onClick={() => setShowGrid((g) => !g)} className={btnCls(showGrid)}
          title="Toggle mm grid overlay">Grid</button>
        <select className="rounded border border-slate-700 bg-slate-900 px-1 py-0.5 text-[9px] text-slate-300"
          value={snapStepMm} onChange={(e) => setSnapStepMm(Number(e.target.value) as 0 | 0.5 | 1)}
          aria-label="2D snap grid step">
          <option value={0}>Snap: Off</option>
          <option value={0.5}>0.5mm</option>
          <option value={1}>1.0mm</option>
        </select>
      </div>
      <div data-testid="router-hint" aria-live="polite"
        className={`rounded border px-1.5 py-1 text-[9px] leading-snug ${
          stakeFeedback
            ? 'border-rose-700/70 bg-rose-950/50 text-rose-200'
            : 'border-slate-800 bg-slate-950/70 text-slate-400'
        }`}>
        {stakeFeedback ?? hint}
      </div>
      {activeRoute && liveFeedback && (
        <div data-testid="router-live-feedback" aria-live="off"
          className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded border px-1.5 py-1 font-mono text-[9px] ${
            liveFeedback.warnings.length > 0
              ? 'border-amber-700/70 bg-amber-950/40 text-amber-200'
              : 'border-slate-800 bg-slate-950/70 text-slate-300'
          }`}>
          <span data-testid="router-live-length">
            Length {liveFeedback.lengthMm.toFixed(1)} mm · cut {activeRoute.totalWithSlackMm.toFixed(1)} mm
          </span>
          {selectedStakeT !== null && selectedStakeIndex !== null && (
            <span>Stake {selectedStakeIndex + 1} at {selectedStakeT.toFixed(1)} mm along wire</span>
          )}
          {drag !== null && <span className="text-cyan-300">live</span>}
          {liveFeedback.warnings.length > 0 ? (
            <span data-testid="router-live-warnings">⚠ {liveFeedback.warnings.join(' · ')}</span>
          ) : (
            <span className="text-emerald-300/80">clearance ok</span>
          )}
        </div>
      )}
      <div
        ref={canvasRef}
        data-testid="rework-router"
        data-mode={mode}
        data-camera-center-x={camera.centerX.toFixed(3)}
        data-camera-center-y={camera.centerY.toFixed(3)}
        data-camera-zoom={camera.zoom.toFixed(4)}
        className="relative overflow-hidden rounded border border-slate-700 bg-slate-950"
      >
        <svg
          ref={svgRef}
          width="100%"
          height={H}
          viewBox={`0 0 ${vp.width} ${vp.height}`}
          className={`block select-none ${
            isPanning || drag !== null ? 'cursor-grabbing' : mode !== 'select' ? 'cursor-crosshair' : 'cursor-grab'
          }`}
          style={{ touchAction: 'none' }}
          role="img"
          aria-label="Board modification route preview showing rounded wire paths, obstacles, adhesive bond points, cut-trace markers, vias, and deadbug components"
          onPointerDownCapture={onPointerDownCapture}
          onPointerDown={onSvgPointerDown}
          onPointerMove={onSvgPointerMove}
          onPointerUp={(e) => endPointer(e, false)}
          onPointerCancel={(e) => endPointer(e, true)}
          onPointerLeave={() => { setCursorMm(null); setHoverSeg(null); }}
          onContextMenu={(e) => {
            e.preventDefault();
            clearSuppressContextMenu();
          }}
          onDoubleClick={(e) => {
            if (mode !== 'select' || !canEditBends) return;
            e.preventDefault();
            insertAtClient(e.clientX, e.clientY, true);
          }}
        >
          <rect width={vp.width} height={vp.height} fill="#020617" />
          {gridLines && (
            <g opacity={0.45} pointerEvents="none">
              {gridLines.xs.map((x) => {
                const s = toSvg(x, bounds.minY);
                return <line key={`gx-${x}`} x1={s.x} y1={0} x2={s.x} y2={vp.height} stroke="#1e293b" strokeWidth={0.7} />;
              })}
              {gridLines.ys.map((y) => {
                const s = toSvg(bounds.minX, y);
                return <line key={`gy-${y}`} x1={0} y1={s.y} x2={vp.width} y2={s.y} stroke="#1e293b" strokeWidth={0.7} />;
              })}
            </g>
          )}
          {outlinePoints ? (
            <polygon points={outlinePoints} fill="#0f172a" stroke="#334155" strokeWidth={1.2} />
          ) : (() => {
            const tl = toSvg(Math.min(...boardPoints.map((p) => p.xMm)), Math.max(...boardPoints.map((p) => p.yMm)));
            const br = toSvg(Math.max(...boardPoints.map((p) => p.xMm)), Math.min(...boardPoints.map((p) => p.yMm)));
            return (
              <rect x={tl.x} y={tl.y} width={Math.max(2, br.x - tl.x)} height={Math.max(2, br.y - tl.y)}
                rx={4} fill="#0f172a" stroke="#334155" strokeDasharray="4 3" strokeWidth={1.1} />
            );
          })()}

          {legendVisible('obstacle') && visibleObstacles.map((obs) => {
            const p1 = toSvg(obs.minXMm, obs.maxYMm);
            const p2 = toSvg(obs.maxXMm, obs.minYMm);
            const rw = Math.max(2, p2.x - p1.x);
            const rh = Math.max(2, p2.y - p1.y);
            const isHit = activeHitIds.has(obs.id);
            return (
              <rect key={obs.id} x={p1.x} y={p1.y} width={rw} height={rh}
                rx={obs.kind === 'hole' ? rw / 2 : 0.8}
                fill={isHit ? '#881337' : obs.kind === 'hole' ? '#020617' : '#1e293b'}
                fillOpacity={isHit ? 0.55 : 0.65}
                stroke={isHit ? '#fb7185' : obs.kind === 'hole' ? '#64748b' : '#334155'}
                strokeWidth={isHit ? 1.2 : 0.6}>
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
                <g key={mod.id} opacity={isActive ? 1 : 0.35}
                  onPointerDown={() => { if (!isActive) pendingSelectRef.current = mod.id; }}>
                  <circle cx={p.x} cy={p.y} r={isActive ? 7 : 5} fill="#881337" fillOpacity={0.75} stroke="#fb7185" strokeWidth={1.3} />
                  <line x1={p.x - 3.5} y1={p.y - 3.5} x2={p.x + 3.5} y2={p.y + 3.5} stroke="#ffe4e6" strokeWidth={1.5} />
                  <line x1={p.x + 3.5} y1={p.y - 3.5} x2={p.x - 3.5} y2={p.y + 3.5} stroke="#ffe4e6" strokeWidth={1.5} />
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
            const hoverHere = isActive && hoverSeg && hoverSeg.segmentIndex < route.points.length - 1 ? hoverSeg : null;

            return (
              <g key={mod.id} opacity={isActive ? 1 : 0.22}
                onPointerDown={() => { if (!isActive) pendingSelectRef.current = mod.id; }}>
                {mod.kind !== 'deadbug' && (
                  <>
                    {isActive && (
                      <path d={pathD} fill="none" stroke="#22d3ee" strokeWidth={9}
                        strokeOpacity={0.16} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
                    )}
                    <path d={pathD} fill="none"
                      stroke={compliance.status === 'fail' ? '#f43f5e' : '#020617'}
                      strokeWidth={isActive ? 5.5 : 3.5} strokeLinecap="round" strokeLinejoin="round" />
                    <path d={pathD} fill="none"
                      stroke={mod.wireColorHex || '#f8fafc'}
                      strokeWidth={isActive ? 2.6 : 1.4} strokeLinecap="round" strokeLinejoin="round" />
                    {!isActive && (
                      <path d={pathD} fill="none" stroke="transparent" strokeWidth={16}
                        strokeLinecap="round" strokeLinejoin="round" pointerEvents="stroke">
                        <title>{`${mod.label} — tap to select`}</title>
                      </path>
                    )}
                    {/* Hovered segment highlight + midpoint insert handle */}
                    {hoverHere && canEditBends && (mode === 'select' || mode === 'add-bend') && (() => {
                      const a = toSvg(route.points[hoverHere.segmentIndex].xMm, route.points[hoverHere.segmentIndex].yMm);
                      const b = toSvg(route.points[hoverHere.segmentIndex + 1].xMm, route.points[hoverHere.segmentIndex + 1].yMm);
                      const m = toSvg(hoverHere.midpoint.xMm, hoverHere.midpoint.yMm);
                      return (
                        <g key={`${mod.id}-hover-seg`}>
                          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#22d3ee" strokeWidth={5}
                            strokeOpacity={0.35} strokeLinecap="round" pointerEvents="none" />
                          <g data-testid="router-midpoint-handle" className="cursor-pointer"
                            onPointerDown={(e) => { e.stopPropagation(); pendingSelectRef.current = null; }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              insertBend(hoverHere.segmentIndex, snapPt(hoverHere.midpoint));
                            }}>
                            <circle cx={m.x} cy={m.y} r={6} fill="#083344" stroke="#22d3ee" strokeWidth={1.4} />
                            <line x1={m.x - 3} y1={m.y} x2={m.x + 3} y2={m.y} stroke="#a5f3fc" strokeWidth={1.6} pointerEvents="none" />
                            <line x1={m.x} y1={m.y - 3} x2={m.x} y2={m.y + 3} stroke="#a5f3fc" strokeWidth={1.6} pointerEvents="none" />
                            <title>Insert bend at segment midpoint</title>
                          </g>
                        </g>
                      );
                    })()}
                    {(mod.customBondPoints && mod.customBondPoints.length > 0
                      ? mod.customBondPoints
                      : route.bondPoints.map((bp) => ({ ...bp, kind: 'staking' as const }))
                    ).map((bp, i) => {
                      const bpKind = bp.kind ?? 'staking'; // legacy points may omit kind
                      const cat: LegendCategory = bpKind === 'strain-relief' ? 'strain' : bpKind === 'tie-down' ? 'tie' : 'stake';
                      if (!legendVisible(cat)) return null;
                      const s = toSvg(bp.xMm, bp.yMm);
                      const fill = bpKind === 'strain-relief' ? '#14b8a6' : bpKind === 'tie-down' ? '#38bdf8' : '#10b981';
                      const isCustom = Boolean(mod.customBondPoints?.length);
                      const canDragBond = isActive && Boolean(onMoveBondPoint);
                      const canDeleteBond = isActive && Boolean(onDeleteBondPoint);
                      const tMm = bondPointTMm(route.points, bp as ReworkBondPoint);
                      const isSelectedStake = isActive && selectedStakeIndex === i;
                      return (
                        <g key={`${mod.id}-bond-${i}`}
                          className={canDragBond ? 'cursor-grab' : undefined}
                          onPointerDown={(e) => { if (canDragBond) startHandleDrag(e, { kind: 'bond', index: i }, { ...bp, tMm }); }}
                          onContextMenu={(e) => {
                            if (!canDeleteBond) return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (!suppressContextMenuRef.current) onDeleteBondPoint?.(i);
                            clearSuppressContextMenu();
                          }}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onClick={(e) => { if (canDragBond) e.stopPropagation(); }}>
                          {/* Generous invisible touch target around the dot */}
                          {isActive && <circle cx={s.x} cy={s.y} r={12} fill="transparent" />}
                          {isSelectedStake && (
                            <circle cx={s.x} cy={s.y} r={7.5} fill="none" stroke="#34d399"
                              strokeWidth={1.2} strokeDasharray="3 2" pointerEvents="none" />
                          )}
                          <circle cx={s.x} cy={s.y}
                            r={isActive ? 3.4 : 2} fill={fill} stroke="#020617" strokeWidth={0.8}
                            data-testid={isActive ? `router-stake-${i}` : undefined}
                            data-custom={isCustom ? 'true' : 'false'}
                            data-t-mm={tMm.toFixed(2)}>
                            <title>{`${bpKind} stake ${i + 1} — ${tMm.toFixed(1)} mm along wire (${bp.xMm.toFixed(1)}, ${bp.yMm.toFixed(1)} mm)${isCustom ? '' : ' · auto'}${canDragBond ? ' — drag along wire, tap to select' : ''}${canDeleteBond ? ', right-click or long-press to delete' : ''}`}</title>
                          </circle>
                        </g>
                      );
                    })}
                    {legendVisible('cut') && mod.cutTraceRequired && mod.cutPt && (() => {
                      const sc = toSvg(mod.cutPt.xMm, mod.cutPt.yMm);
                      const canDragCut = isActive && Boolean(onMoveCutPt);
                      return (
                        <g key={`${mod.id}-cut`} className={canDragCut ? 'cursor-grab' : undefined}
                          onPointerDown={(e) => { if (canDragCut && mod.cutPt) startHandleDrag(e, { kind: 'cut' }, mod.cutPt); }}
                          onClick={(e) => { if (canDragCut) e.stopPropagation(); }}>
                          <circle cx={sc.x} cy={sc.y} r={5.2} fill="#450a0a" stroke="#f43f5e" strokeWidth={1.3} />
                          <line x1={sc.x - 2.8} y1={sc.y - 2.8} x2={sc.x + 2.8} y2={sc.y + 2.8} stroke="#fecdd3" strokeWidth={1.5} />
                          <line x1={sc.x + 2.8} y1={sc.y - 2.8} x2={sc.x - 2.8} y2={sc.y + 2.8} stroke="#fecdd3" strokeWidth={1.5} />
                          <title>{`Cut trace (${mod.cutPt.xMm.toFixed(1)}, ${mod.cutPt.yMm.toFixed(1)} mm)${canDragCut ? ' — drag to move' : ''}`}</title>
                        </g>
                      );
                    })()}
                    {legendVisible('via') && mod.toSide && mod.toSide !== mod.side && mod.transitionViaPt && (() => {
                      const sv = toSvg(mod.transitionViaPt.xMm, mod.transitionViaPt.yMm);
                      const canDragVia = isActive && Boolean(onMoveViaPt);
                      return (
                        <circle key={`${mod.id}-via`} cx={sv.x} cy={sv.y} r={5}
                          fill="#0f172a" stroke="#e879f9" strokeWidth={1.5} strokeDasharray="2 1.5"
                          className={canDragVia ? 'cursor-grab' : undefined}
                          onPointerDown={(e) => { if (canDragVia && mod.transitionViaPt) startHandleDrag(e, { kind: 'via' }, mod.transitionViaPt); }}
                          onClick={(e) => { if (canDragVia) e.stopPropagation(); }}>
                          <title>{`Via ${mod.side}→${mod.toSide} (${mod.transitionViaPt.xMm.toFixed(1)}, ${mod.transitionViaPt.yMm.toFixed(1)} mm)${canDragVia ? ' — drag to move' : ''}`}</title>
                        </circle>
                      );
                    })()}
                    {corners.map((c, ci) => {
                      if (!c.sharp && c.angleDeg > 135) return null;
                      const sc = toSvg(c.point.xMm, c.point.yMm);
                      return (
                        <g key={`${mod.id}-corner-${ci}`} pointerEvents="none">
                          <rect x={sc.x - 11} y={sc.y - 16} width={22} height={10} rx={2}
                            fill={c.sharp ? '#881337' : '#0f172a'}
                            stroke={c.sharp ? '#fb7185' : '#64748b'} strokeWidth={0.7} />
                          <text x={sc.x} y={sc.y - 8.5} textAnchor="middle"
                            fill={c.sharp ? '#fecdd3' : '#cbd5e1'} fontSize="7" fontFamily="monospace" fontWeight="700">
                            {Math.round(c.angleDeg)}°
                          </text>
                        </g>
                      );
                    })}
                    {isActive && legendVisible('bend') && mod.waypoints.map((wp, wi) => {
                      const sw = toSvg(wp.xMm, wp.yMm);
                      const isSelected = selectedIndex === wi;
                      return (
                        <g key={`${mod.id}-wp-${wi}`}>
                          <circle cx={sw.x} cy={sw.y} r={13} fill="transparent"
                            onPointerDown={(e) => startHandleDrag(e, { kind: 'wp', index: wi }, rawMod.waypoints[wi] ?? wp)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (!suppressContextMenuRef.current) deleteBend(wi);
                              clearSuppressContextMenu();
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()} />
                          {isSelected && (
                            <circle cx={sw.x} cy={sw.y} r={8} fill="none" stroke="#22d3ee"
                              strokeWidth={1.2} strokeDasharray="3 2" pointerEvents="none" />
                          )}
                          <circle cx={sw.x} cy={sw.y} r={isSelected ? 5 : 4.2}
                            fill={isSelected ? '#164e63' : '#020617'} stroke="#e879f9"
                            strokeWidth={isSelected ? 2 : 1.6} className="cursor-grab"
                            data-testid={`router-bend-${wi}`}
                            onPointerDown={(e) => startHandleDrag(e, { kind: 'wp', index: wi }, rawMod.waypoints[wi] ?? wp)}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (!suppressContextMenuRef.current) deleteBend(wi);
                              clearSuppressContextMenu();
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}>
                            <title>{`Bend ${wi + 1} (${wp.xMm.toFixed(1)}, ${wp.yMm.toFixed(1)} mm) — drag to move, right-click or Delete to remove, Esc cancels a drag`}</title>
                          </circle>
                          <text x={sw.x + 6} y={sw.y + 3} fill="#f0abfc" fontSize="7.5"
                            fontFamily="monospace" fontWeight="700" pointerEvents="none">
                            {wi + 1}
                          </text>
                        </g>
                      );
                    })}
                  </>
                )}
                {legendVisible('deadbug') && mod.components.length > 0 && (
                  <g>
                    <rect x={mid.x - 15} y={mid.y - 7} width={30} height={14} rx={2}
                      fill="#451a03" stroke="#f59e0b" strokeWidth={1.2} />
                    <text x={mid.x} y={mid.y + 3} textAnchor="middle" fill="#fde68a"
                      fontSize="7.5" fontFamily="monospace" fontWeight="700">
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
                        <line x1={pt.x} y1={pt.y} x2={pt.x + dir * 7} y2={pt.y - 5}
                          stroke={showHs ? '#f59e0b' : '#cbd5e1'}
                          strokeWidth={showHs ? 3.2 : 1.6} strokeLinecap="round" />
                      )}
                      {termMode === 'lifted-lead-and-pad' && (
                        <circle cx={pt.x} cy={pt.y} r={r + 2.2} fill="none" stroke="#38bdf8" strokeWidth={1} strokeDasharray="1.8 1.5" />
                      )}
                      <circle cx={pt.x} cy={pt.y} r={r}
                        fill={termMode === 'lifted-lead' ? '#020617' : color}
                        stroke={color} strokeWidth={termMode === 'lifted-lead' ? 1.8 : 1}>
                        <title>{`${mod.label}·${ep.toUpperCase()} — ${termMeta.shortLabel}${showHs ? ' + heat-shrink' : ''}`}</title>
                      </circle>
                      {/* Endpoint labels render in the collision-avoided
                          label layer after all mods. */}
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Stake-mode ghost: where a click would land, green when the
              click is near enough to the wire, rose when too far. */}
          {mode === 'stake' && canStake && activeRoute && cursorMm && !drag && (() => {
            const verdict = evaluateStakePlacement(activeRoute.points, cursorMm, camera.zoom);
            if (!verdict.point) return null;
            const gp = toSvg(verdict.point.xMm, verdict.point.yMm);
            const cp = toSvg(cursorMm.xMm, cursorMm.yMm);
            return (
              <g data-testid="router-stake-ghost" data-accept={verdict.accept ? 'true' : 'false'} pointerEvents="none">
                <line x1={cp.x} y1={cp.y} x2={gp.x} y2={gp.y}
                  stroke={verdict.accept ? '#34d399' : '#fb7185'} strokeWidth={1} strokeDasharray="3 2" />
                <circle cx={gp.x} cy={gp.y} r={5} fill="none"
                  stroke={verdict.accept ? '#34d399' : '#fb7185'} strokeWidth={1.6} />
                <circle cx={gp.x} cy={gp.y} r={1.6} fill={verdict.accept ? '#34d399' : '#fb7185'} />
              </g>
            );
          })()}

          {/* Collision-avoided endpoint labels with leader lines */}
          <g pointerEvents="none">
            {placedLabels.map((label) => {
              const isActiveLabel = label.id.startsWith(`${activeModId}:`);
              const isB = label.id.endsWith(':b');
              const isDnp = label.id.endsWith(':dnp');
              const fill = isDnp ? '#fecdd3' : isActiveLabel ? (isB ? '#67e8f9' : '#fde68a') : '#94a3b8';
              const cx = Math.max(2, Math.min(vp.width - label.width - 2, label.x));
              const cy = Math.max(1, Math.min(vp.height - label.height - 1, label.y));
              return (
                <g key={label.id} data-testid="router-label" data-label-id={label.id}
                  data-leader={label.leader ? 'true' : 'false'} opacity={isActiveLabel ? 1 : 0.75}>
                  {label.leader && (
                    <line x1={label.anchor.x} y1={label.anchor.y}
                      x2={cx + label.width / 2} y2={cy + label.height / 2}
                      stroke={fill} strokeWidth={0.8} strokeOpacity={0.65} />
                  )}
                  <rect x={cx} y={cy} width={label.width} height={label.height} rx={2}
                    fill="#020617" fillOpacity={0.78} stroke={fill} strokeOpacity={0.35} strokeWidth={0.6} />
                  <text x={cx + label.width / 2} y={cy + label.height / 2 + 2.8} textAnchor="middle"
                    fill={fill} fontSize={isActiveLabel || isDnp ? 8 : 7}
                    fontFamily="monospace" fontWeight="700">
                    {label.text}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Scale bar */}
          <g data-testid="router-scale-bar" pointerEvents="none">
            <line x1={10} y1={vp.height - 10} x2={10 + scaleBar.px} y2={vp.height - 10} stroke="#94a3b8" strokeWidth={2} />
            <line x1={10} y1={vp.height - 14} x2={10} y2={vp.height - 6} stroke="#94a3b8" strokeWidth={1.4} />
            <line x1={10 + scaleBar.px} y1={vp.height - 14} x2={10 + scaleBar.px} y2={vp.height - 6} stroke="#94a3b8" strokeWidth={1.4} />
            <text x={10 + scaleBar.px / 2} y={vp.height - 16} textAnchor="middle" fill="#cbd5e1"
              fontSize="8" fontFamily="monospace">
              {scaleBar.mm} mm
            </text>
          </g>
        </svg>
        <div data-testid="router-cursor" className="pointer-events-none absolute bottom-1 right-1.5 rounded bg-slate-950/80 px-1 py-0.5 font-mono text-[9px] text-slate-300">
          {cursorMm ? `X ${cursorMm.xMm.toFixed(1)} · Y ${cursorMm.yMm.toFixed(1)} mm` : 'X — · Y — mm'}
        </div>
        {longPressMenu && (
          <div data-testid="router-longpress-menu" role="menu" aria-label={`${longPressMenu.label} actions`}
            className="absolute z-10 flex -translate-x-1/2 items-center gap-1 rounded border border-slate-600 bg-slate-900 px-1.5 py-1 shadow-lg"
            style={{
              left: Math.max(64, Math.min((canvasRef.current?.clientWidth ?? 340) - 64, longPressMenu.x)),
              top: Math.max(4, longPressMenu.y - 44),
            }}>
            <span className="text-[9px] font-semibold text-slate-300">{longPressMenu.label}</span>
            <button type="button" data-testid="router-longpress-delete" role="menuitem"
              className="rounded border border-rose-700/70 bg-rose-950/60 px-2 py-1 text-[10px] text-rose-200"
              onClick={() => {
                if (longPressMenu.kind === 'wp') deleteBend(longPressMenu.index);
                else {
                  onDeleteBondPoint?.(longPressMenu.index);
                  setSelectedStake(null);
                }
                setLongPressMenu(null);
              }}>
              Delete
            </button>
            <button type="button" data-testid="router-longpress-cancel" role="menuitem"
              className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] text-slate-300"
              onClick={() => setLongPressMenu(null)}>
              Cancel
            </button>
          </div>
        )}
      </div>

      {selectedBend && selectedIndex !== null && selectedStats && (
        <div data-testid="router-selected-bend"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded border border-cyan-800/70 bg-cyan-950/30 px-2 py-1.5 text-[10px] text-slate-300">
          <span className="font-semibold text-cyan-200">Bend {selectedIndex + 1}</span>
          <label className="inline-flex items-center gap-1">
            X
            <input type="number" step={0.1} aria-label="Bend X mm"
              key={`x-${selectedWp?.modId}-${selectedIndex}-${selectedBend.xMm}`}
              defaultValue={selectedBend.xMm}
              onBlur={(e) => commitBendXY(selectedIndex, 'xMm', e.target)}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              className="w-16 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-slate-100" />
          </label>
          <label className="inline-flex items-center gap-1">
            Y
            <input type="number" step={0.1} aria-label="Bend Y mm"
              key={`y-${selectedWp?.modId}-${selectedIndex}-${selectedBend.yMm}`}
              defaultValue={selectedBend.yMm}
              onBlur={(e) => commitBendXY(selectedIndex, 'yMm', e.target)}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              className="w-16 rounded border border-slate-700 bg-slate-900 px-1 py-0.5 font-mono text-[10px] text-slate-100" />
          </label>
          <span className="font-mono text-[9px] text-slate-400">
            in {selectedStats.prevLengthMm.toFixed(1)}mm @{Math.round(selectedStats.inHeadingDeg)}° ·
            out {selectedStats.nextLengthMm.toFixed(1)}mm @{Math.round(selectedStats.outHeadingDeg)}° ·
            angle {Math.round(selectedStats.angleDeg)}°
          </span>
          <button type="button" data-testid="router-delete-bend" onClick={() => deleteBend(selectedIndex)}
            className="rounded border border-rose-700/70 bg-rose-950/60 px-1.5 py-0.5 text-[9px] text-rose-200 hover:bg-rose-900/60">
            Delete bend
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[9px] text-slate-400" aria-label="Router legend (click to show/hide)">
        <span className="inline-flex items-center gap-1" title="Wire start termination (A)"><span className="h-2 w-2 rounded-full bg-amber-400" /> A</span>
        <span className="inline-flex items-center gap-1" title="Wire end termination (B)"><span className="h-2 w-2 rounded-full bg-cyan-400" /> B</span>
        <span className="inline-flex items-center gap-1" title="Lifted lead termination"><span className="h-2 w-2 rounded-full border border-amber-400 bg-slate-950" /> Lifted</span>
        {([
          ['stake', 'Stake', 'bg-emerald-400', 'Adhesive staking points — click to show/hide'],
          ['strain', 'Strain', 'bg-teal-400', 'Strain-relief bond points — click to show/hide'],
          ['tie', 'Tie', 'bg-sky-400', 'Tie-down points — click to show/hide'],
          ['bend', 'Bend/Waypoint', 'border border-fuchsia-400 bg-slate-950', 'Bend waypoints — click to show/hide'],
          ['cut', 'Cut', 'border border-rose-400 bg-rose-950', 'Cut-trace marker — click to show/hide'],
          ['via', 'Via', 'border border-fuchsia-300 bg-slate-950', 'Through-board transition via — click to show/hide'],
          ['obstacle', 'Obstacle', 'rounded-sm border border-rose-400 bg-rose-950', 'Component/hole obstacles — click to show/hide'],
          ['deadbug', 'Deadbug', 'rounded-sm border border-amber-400 bg-amber-950', 'Deadbug / series component — click to show/hide'],
        ] as const).map(([cat, label, swatch, title]) => (
          <button key={cat} type="button" data-testid={`router-legend-${cat}`}
            aria-pressed={legendVisible(cat)} title={title}
            onClick={() => toggleLegend(cat)}
            className={`inline-flex items-center gap-1 rounded px-0.5 hover:bg-slate-800 ${legendVisible(cat) ? '' : 'opacity-40 line-through'}`}>
            <span className={`h-2 w-2 rounded-full ${swatch}`} /> {label}
          </button>
        ))}
      </div>
    </div>
  );
}
