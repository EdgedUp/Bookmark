import { useEffect, useRef } from 'react';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  ShapeUtils,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { WorldBounds } from '@boardui/viewer';
import type { CopperPathHop, PinToPinMetrics } from './copperPathGraph';
import type {
  RouteOverlayLeg, RouteOverlayResult,
} from '../connectivity/routeOverlayBuilder';
import { getDevicePixelRatio } from '../../utils/devicePixelRatio';
import { VIEWER_CAMERA_FOV_DEG } from '../../core/cameraNavigation';
import {
  copperIslandOverlayRenderKey,
  type CopperIslandOverlayLayerState,
} from '../connectivity/CopperIslandOverlay';
import {
  isPlaneSizedPour, PLANE_FILL_MAX_VERTICES, PLANE_FILL_OPACITY,
  pourPolygonVertexCount, sampleRing,
  type CopperPourPolygon,
} from './planeFill';

export {
  PLANE_FILL_MAX_VERTICES, PLANE_FILL_MIN_AREA_MM2,
  PLANE_FILL_MIN_BBOX_DIM_MM, PLANE_FILL_OPACITY, PLANE_HOP_LEGEND_LABEL,
} from './planeFill';

/**
 * Camera-synced 3D overlay for pin-to-pin copper paths (Milestone 4).
 * Hops come straight from PinToPinMetrics (worker query results), so
 * what is drawn is exactly the solver's shortest path — trace ribbons
 * at hop width, via barrels between span layers, dashed pour hops.
 * Exception: a pour hop in a plane-sized pour (area + min bbox
 * dimension over the named thresholds, polygon plumbed on the
 * hop/segment) is distributed copper with no single path, so the
 * connected pour polygon fills translucently (~0.25 opacity, own
 * material group, depthWrite off) at its actual layer Z with
 * entry/exit rings at the real attachment points — no chord, no
 * chevrons, BFS polyline omitted. Narrow pours keep the capped
 * dashed ribbon. Repeated hops in the same pour fill once; hover
 * any member hop highlights the fill, picking the fill reports the
 * representative (first) hop.
 * Single-net paths color by conductor layer; diff-pair legs color by
 * leg (P/N) with a slight per-layer shade. Hovering a hop row / leg
 * in the panel brightens that hop/leg and dims the rest by rewriting
 * vertex colors only — geometry is built once per path/layer state
 * and never rebuilt for hover or for the X-ray/Occluded depth toggle.
 * X-ray (default) draws through the board (depthTest off); Occluded
 * depth-tests against a depth-only board-slab proxy (the overlay is a
 * separate canvas, so the main viewer's depth buffer is unavailable;
 * components above the slab are not occluders).
 * Same idle-skip render loop and disposal contract as
 * CopperIslandOverlay: no GPU redraw while pose/size/geometry are
 * unchanged, renderer+mesh disposed on toggle-off / board change /
 * unmount.
 * Reverse picking: the canvas stays pointer-events-none; viewport
 * navigation forwards stationary primary clicks to the registered
 * pick attempt (exact triangle raycast via the color ranges, plus a
 * 6 CSS-px projected-centreline fallback). A hit wins over the
 * viewer's own pick; a miss, an orbit drag, and measure/pin modes
 * leave viewer behaviour untouched.
 */

export const COPPER_PATH_OVERLAY_HOP_CAP = 6000;

export type CopperPathOverlayColorMode = 'layer' | 'leg';

/** X-ray draws through the board; Occluded hides path behind the board slab. */
export type CopperPathOverlayDepthMode = 'xray' | 'occluded';
export const COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE: CopperPathOverlayDepthMode = 'xray';

export interface CopperPathOverlayLegInput {
  id: string;
  label: string;
  colorMode: CopperPathOverlayColorMode;
  /** Leg color for 'leg' mode (diff P/N); ignored in 'layer' mode. */
  color: string;
  path: PinToPinMetrics | null | undefined;
}

export interface CopperPathOverlayLeg {
  id: string;
  label: string;
  colorMode: CopperPathOverlayColorMode;
  color: string;
  netName: string;
  hops: CopperPathHop[];
}

export interface CopperPathOverlayHover {
  legId: string;
  /** Hop index within the leg, or null to highlight the whole leg. */
  hopIndex: number | null;
}

/** Reverse-pick result: which leg/hop a stationary viewport click hit.
 *  Endpoint rings report hopIndex null (whole leg). */
export interface CopperPathOverlayPick {
  legId: string;
  hopIndex: number | null;
}

/** App-level pick request handed to the owning panel. The token makes
 *  repeat picks of the same leg/hop re-fire the panel effect. */
export interface CopperPathOverlayPickRequest extends CopperPathOverlayPick {
  kind: 'route' | 'copper-path';
  token: number;
}

/** Screen-space fallback radius in CSS pixels (DPR independent): a
 *  click this close to a projected hop centreline still picks it, so
 *  hairline ribbons stay clickable when zoomed out. */
export const COPPER_PATH_PICK_FALLBACK_CSS_PX = 6;

export interface CopperPathOverlayData {
  legs: CopperPathOverlayLeg[];
  /** Sequential route legs (logical path / power tree), Milestone 2. */
  routeLegs?: RouteOverlayLeg[];
  /** True for route-overlay data (incl. empty loading placeholder that
   *  claims App's single overlay slot before legs resolve). */
  route?: boolean;
  hovered: CopperPathOverlayHover | null;
  depthMode: CopperPathOverlayDepthMode;
  totalHops: number;
  renderedHops: number;
  truncated: boolean;
}

/** Warning tint wins over progress/layer tint (shortcut / capacitor). */
export const ROUTE_OVERLAY_WARNING_COLOR = '#facc15';
/** Estimated fallback chord tint: muted slate, sparse long-gap dashes. */
export const ROUTE_OVERLAY_FALLBACK_COLOR = '#94a3b8';
/** Open-rail marker tint: neutral slate (never the amber warning /
 *  progress-end tint) — an open-ended rail is expected, not a defect. */
export const ROUTE_OVERLAY_OPEN_RAIL_COLOR = ROUTE_OVERLAY_FALLBACK_COLOR;

/** Pour hops carry an electrical equivalent width (often tens of mm);
 *  the drawn ribbon is capped slender regardless — visual only, the
 *  hop's electrical widthMm/resistance are never touched. */
export const POUR_VISUAL_MAX_HALF_WIDTH_MM = 0.4; // 0.8mm full width
export const POUR_VISUAL_MIN_HALF_WIDTH_MM = 0.08;
export const TRACE_VISUAL_MAX_HALF_WIDTH_MM = 0.6;
export const POUR_DASH_MAX_MM = 1.2;
export const POUR_DASH_GAP_MAX_MM = 0.85;
export const CHEVRON_MAX_SIZE_MM = 0.55;

export type CopperPathVisualKind =
  | 'trace' | 'via' | 'pour' | 'viaPour' | 'pad' | 'contact'
  | 'component-hop' | 'fallback-chord';

/**
 * Shared visual half-width for signal hops and route segments.
 * Pour/via-pour: full width capped at 0.8mm (half <= 0.4), floor
 * 0.08 half. Trace/via/pad/contact keep the existing 1.7x emphasis
 * with the same 0.08 floor, bounded above so a wide power trace
 * cannot swamp the route. Purely visual: callers must not write
 * this back into any electrical width/resistance field.
 */
export function visualHalfWidthMm(
  widthMm: number | null | undefined,
  kind: CopperPathVisualKind,
): number {
  const emphasized = Math.max((widthMm || 0) * 1.7, 0.16) / 2;
  if (kind === 'pour' || kind === 'viaPour') {
    return Math.min(
      POUR_VISUAL_MAX_HALF_WIDTH_MM,
      Math.max(POUR_VISUAL_MIN_HALF_WIDTH_MM, emphasized),
    );
  }
  return Math.min(TRACE_VISUAL_MAX_HALF_WIDTH_MM, Math.max(0.08, emphasized));
}

/** Pour dash/gap before the MAX_DASHES period scaling for very long
 *  hops: dash <= 1.2mm, gap <= 0.85mm however wide the pour is. */
export function pourDashPatternMm(
  halfWidthMm: number,
): { dashMm: number; gapMm: number } {
  const dashMm = Math.min(POUR_DASH_MAX_MM, Math.max(0.4, halfWidthMm * 3));
  const gapMm = Math.min(POUR_DASH_GAP_MAX_MM, dashMm * 0.7);
  return { dashMm, gapMm };
}

/** Direction chevron size: slender cap however wide the ribbon is. */
export function chevronSizeMm(halfWidthMm: number): number {
  return Math.min(CHEVRON_MAX_SIZE_MM, Math.max(0.32, halfWidthMm * 2.2));
}

/** Ghost tint for route segments on hidden layers: the segment color
 *  muted toward slate. Stored as the range baseColor so hover
 *  recoloring (brighten/dim from base) preserves the muting. */
export function ghostedRouteColor(base: Color): Color {
  return base.clone().lerp(new Color('#64748b'), 0.65).multiplyScalar(0.6);
}

/** Shared empty legs for route data: a fresh [] literal per publish
 *  would change the geometry effect's dependency identity on every
 *  hover/step update and rebuild the full mesh. Route geometry is
 *  keyed by routeLegs alone; legs must stay this one reference. */
export const EMPTY_LEGS: CopperPathOverlayLeg[] = [];
/** Shared empty route legs for the loading placeholder (same reason). */
export const EMPTY_ROUTE_LEGS: RouteOverlayLeg[] = [];

/**
 * The `legs` identity the geometry effect keys on. In route mode the
 * copper-path legs are irrelevant (routeLegs drives geometry), so
 * they are normalized to EMPTY_LEGS even if a caller published a
 * fresh [] literal — hover/step/depth updates then cannot rebuild
 * geometry; they only rewrite vertex colors / material flags.
 */
export function copperPathOverlayGeometryLegs(
  data: CopperPathOverlayData | null | undefined,
): CopperPathOverlayLeg[] | null {
  if (!data) return null;
  return data.route ? EMPTY_LEGS : data.legs;
}

/**
 * Empty route data that claims App's single overlay slot while copper
 * resolves (disposes island/copper-path overlays, renders nothing).
 * Both leg arrays are the shared empty references.
 */
export function buildRouteOverlayPlaceholderData(
  depthMode: CopperPathOverlayDepthMode = COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE,
): CopperPathOverlayData {
  return {
    legs: EMPTY_LEGS,
    route: true,
    routeLegs: EMPTY_ROUTE_LEGS,
    hovered: null,
    depthMode,
    totalHops: 0,
    renderedHops: 0,
    truncated: false,
  };
}

/**
 * Build overlay data from a sequential route result. Legs keep their
 * builder identity/order; hover keys are (legId, segmentIndex) so the
 * existing color-range hover machinery applies unchanged. The result
 * object itself is retained by reference — callers must keep it
 * referentially stable across hover updates to avoid geometry rebuild.
 */
export function buildRouteOverlayData(
  result: RouteOverlayResult | null | undefined,
  hovered: CopperPathOverlayHover | null = null,
  depthMode: CopperPathOverlayDepthMode = COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE,
): CopperPathOverlayData | null {
  if (!result || result.legs.length === 0) return null;
  const hoverValid = hovered && result.legs.some(
    (l) => l.legId === hovered.legId
      && (hovered.hopIndex === null || hovered.hopIndex < l.segments.length),
  ) ? hovered : null;
  return {
    legs: EMPTY_LEGS,
    route: true,
    routeLegs: result.legs,
    hovered: hoverValid,
    depthMode,
    totalHops: result.totalHops,
    renderedHops: result.renderedHops,
    truncated: result.truncated,
  };
}

/**
 * Build overlay data from query results. Only found paths with hops
 * render; disconnected / missing legs are dropped. Hops are capped
 * (largest legs first is wrong for a path — order is traversal, so
 * the cap truncates the tail and flags it).
 */
export function buildCopperPathOverlayData(
  inputs: readonly CopperPathOverlayLegInput[],
  hovered: CopperPathOverlayHover | null = null,
  hopCap: number = COPPER_PATH_OVERLAY_HOP_CAP,
  depthMode: CopperPathOverlayDepthMode = COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE,
): CopperPathOverlayData | null {
  const legs: CopperPathOverlayLeg[] = [];
  let totalHops = 0;
  let renderedHops = 0;
  for (const input of inputs) {
    const path = input.path;
    if (!path || !path.found || path.hops.length === 0) continue;
    totalHops += path.hops.length;
    const room = Math.max(0, hopCap - renderedHops);
    const hops = path.hops.slice(0, room);
    if (hops.length === 0) continue;
    renderedHops += hops.length;
    legs.push({
      id: input.id,
      label: input.label,
      colorMode: input.colorMode,
      color: input.color,
      netName: path.netName,
      hops,
    });
  }
  if (legs.length === 0) return null;
  const hoverValid = hovered && legs.some(
    (l) => l.id === hovered.legId
      && (hovered.hopIndex === null || hovered.hopIndex < l.hops.length),
  ) ? hovered : null;
  return {
    legs,
    hovered: hoverValid,
    depthMode,
    totalHops,
    renderedHops,
    truncated: renderedHops < totalHops,
  };
}

/** Layer palette: top cyan, bottom orange, inners cycle distinct hues. */
const LAYER_COLORS: readonly string[] = [
  '#22d3ee', '#f59e0b', '#34d399', '#a78bfa',
  '#f472b6', '#60a5fa', '#facc15', '#2dd4bf',
];

export function copperPathLayerColor(
  layerName: string,
  conductorLayers: readonly string[],
): string {
  const idx = conductorLayers.indexOf(layerName);
  if (idx < 0) return '#e2e8f0';
  if (idx === 0) return LAYER_COLORS[0];
  if (idx === conductorLayers.length - 1 && conductorLayers.length > 1) {
    return LAYER_COLORS[1];
  }
  return LAYER_COLORS[2 + ((idx - 1) % (LAYER_COLORS.length - 2))];
}

export interface CopperPathViewerHost {
  setOverlay(id: string, object: Mesh | null): void;
  clearOverlay(id: string, expectedObject?: Mesh): void;
  requestRender(): void;
  getOverlayCamera(): PerspectiveCamera | null;
  getOcclusionDistanceAtPoint(x: number, y: number, z: number, maxDistance?: number): number | null;
  getOcclusionDistance(clientX: number, clientY: number, maxDistance?: number): number | null;
}

export interface CopperPathOverlayProps {
  visible: boolean;
  data: CopperPathOverlayData | null;
  boardBounds: WorldBounds | null;
  boardThicknessMm?: number | null;
  conductorLayers: readonly string[];
  layerSides?: Record<string, string>;
  viewerLayers?: readonly CopperIslandOverlayLayerState[];
  getCameraPose: () => { position: [number, number, number]; target: [number, number, number] } | null;
  /** Main viewer host for direct scene injection (true component occlusion,
   *  zero extra WebGL context). When omitted, falls back cleanly. */
  getViewerHost?: () => CopperPathViewerHost | null;
  /** Reverse picking: called with the hit leg/hop on a stationary
   *  primary click. Read through a ref, so changing it never rebuilds
   *  geometry. */
  onPick?: (pick: CopperPathOverlayPick) => void;
  /** Suppress picking (measure / pin modes own the click instead). */
  pickDisabled?: boolean;
  /** True when board explode > 0: disables picking (overlay stays in unexploded
   *  board coords) and shows a small status badge. */
  explodeActive?: boolean;
  /** Registers the stationary-click pick attempt with App's viewport
   *  navigation, which owns pointer capture + drag/orbit state: a hit
   *  suppresses the viewer's own pick, a miss lets it proceed, and an
   *  orbit drag never reaches the attempt. Called with null on
   *  unmount / hide. */
  onRegisterPickAttempt?: (
    attempt: ((clientX: number, clientY: number) => boolean) | null,
  ) => void;
}

export const COPPER_PATH_OVERLAY_ID = 'copper-path';

/** Picking is suppressed while measure/pin modes own the click or while
 *  layers are exploded (overlay geometry stays in unexploded coords). */
export function isCopperPathPickDisabled(
  pickDisabled: boolean | undefined,
  explodeActive: boolean | undefined,
): boolean {
  return Boolean(pickDisabled || explodeActive);
}

/**
 * Stabilize viewer-host identity across renders. `getViewerHost` may return
 * a fresh wrapper object per render; using it directly as an effect
 * dependency would rebuild overlay geometry every render. The live overlay
 * camera is unique per viewer instance, so wrappers reporting the same
 * camera are the same host and the previous wrapper is retained. A wrapper
 * reporting a different camera (viewer swap) is adopted immediately.
 */
export function resolveStableViewerHost(
  prev: CopperPathViewerHost | null,
  next: CopperPathViewerHost | null,
): CopperPathViewerHost | null {
  if (!next) return null;
  if (!prev || prev === next) return next;
  try {
    const prevCamera = prev.getOverlayCamera();
    const nextCamera = next.getOverlayCamera();
    if (prevCamera && nextCamera && prevCamera === nextCamera) return prev;
  } catch {
    // Host not ready / disposed: adopt the fresh wrapper.
  }
  return next;
}

/**
 * Detach exactly this mesh from exactly the host it was mounted on.
 * Host-swap safe: cleanup of a superseded mount never clears a newer
 * mesh/host pairing (clearOverlay also identity-checks the mesh).
 */
export function detachCopperPathOverlayMesh(
  mountedHost: CopperPathViewerHost | null,
  mesh: Mesh,
): void {
  mountedHost?.clearOverlay(COPPER_PATH_OVERLAY_ID, mesh);
}

/**
 * Renders the copper-path / sequential route overlay.
 *
 * When `getViewerHost` returns a live viewer, the mesh is mounted directly
 * into the main `BoardRenderer.scene` `#overlays` group (true component-aware
 * depth occlusion, zero extra WebGL context, zero camera-sync lag).
 * Overlays are intentionally unclipped by the section clipping plane and
 * remain in unexploded board coordinates. Ownership stays strictly here:
 * cleanup detaches via `clearOverlay(id, mesh)` on the captured host before
 * disposing our own mesh.
 */
export function CopperPathOverlay({
  visible,
  data,
  boardBounds,
  boardThicknessMm,
  conductorLayers,
  layerSides,
  viewerLayers,
  getCameraPose,
  getViewerHost,
  onPick,
  pickDisabled,
  explodeActive = false,
  onRegisterPickAttempt,
}: CopperPathOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rootRef = useRef<Group | null>(null);
  const meshRef = useRef<Mesh | null>(null);
  const mountedHostRef = useRef<CopperPathViewerHost | null>(null);
  const occluderRef = useRef<Mesh | null>(null);
  const geometryVersionRef = useRef(0);
  const dataRef = useRef(data);
  dataRef.current = data;
  const getCameraPoseRef = useRef(getCameraPose);
  getCameraPoseRef.current = getCameraPose;
  const getViewerHostRef = useRef(getViewerHost);
  getViewerHostRef.current = getViewerHost;
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const pickDisabledRef = useRef(isCopperPathPickDisabled(pickDisabled, explodeActive));
  pickDisabledRef.current = isCopperPathPickDisabled(pickDisabled, explodeActive);
  const boardBoundsRef = useRef(boardBounds);
  boardBoundsRef.current = boardBounds;
  const boardThicknessRef = useRef(boardThicknessMm ?? null);
  boardThicknessRef.current = boardThicknessMm ?? null;
  const registerPickAttemptRef = useRef(onRegisterPickAttempt);
  registerPickAttemptRef.current = onRegisterPickAttempt;

  const stableHostRef = useRef<CopperPathViewerHost | null>(null);
  const activeHost = resolveStableViewerHost(
    stableHostRef.current, getViewerHost?.() ?? null,
  );
  stableHostRef.current = activeHost;
  const hasHost = Boolean(activeHost);
  const show = visible && Boolean(data) && Boolean(boardBounds);
  const conductorKey = conductorLayers.join('|');
  const viewerLayersKey = (viewerLayers ?? [])
    .map((l) => `${l.id}:${l.visible ? 1 : 0}`)
    .join('|');
  const boardBoundsKey = boardBounds
    ? [...boardBounds.min, ...boardBounds.max].join(',')
    : '';
  const legs = copperPathOverlayGeometryLegs(data);
  const routeLegs = data?.routeLegs ?? null;
  const hovered = data?.hovered ?? null;
  const depthMode = data?.depthMode ?? COPPER_PATH_OVERLAY_DEFAULT_DEPTH_MODE;
  const depthModeRef = useRef(depthMode);
  depthModeRef.current = depthMode;

  // Reverse picking: register one attempt closure for the overlay's
  // lifetime. Every input is read from the mounted mesh/host refs (paired
  // in the geometry effect so a viewer swap never mixes old mesh + new host).
  useEffect(() => {
    if (!show) return;
    const attempt = createCopperPathOverlayPickAttempt({
      getMesh: () => meshRef.current,
      getOccluder: () => occluderRef.current,
      getDepthMode: () => depthModeRef.current,
      isPickDisabled: () => pickDisabledRef.current || !onPickRef.current,
      getCameraPose: () => getCameraPoseRef.current(),
      getOverlayCamera: () => mountedHostRef.current?.getOverlayCamera() ?? null,
      getOcclusionDistanceAtPoint: (x, y, z, maxDistance) =>
        mountedHostRef.current?.getOcclusionDistanceAtPoint(x, y, z, maxDistance) ?? null,
      getOcclusionDistance: (clientX, clientY, maxDistance) =>
        mountedHostRef.current?.getOcclusionDistance(clientX, clientY, maxDistance) ?? null,
      hasSceneOcclusion: () => Boolean(mountedHostRef.current),
      getContainerRect: () => containerRef.current?.getBoundingClientRect() ?? null,
      getBoardBounds: () => boardBoundsRef.current,
      getBoardThicknessMm: () => boardThicknessRef.current,
      onPick: (pick) => onPickRef.current?.(pick),
    });
    registerPickAttemptRef.current?.(attempt);
    return () => registerPickAttemptRef.current?.(null);
  }, [show]);

  // Legacy separate-canvas fallback (only when no main viewer host is supplied).
  useEffect(() => {
    if (!show || hasHost) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(getDevicePixelRatio(), 2));
    renderer.setClearColor(0x000000, 0);
    const scene = new Scene();
    const root = new Group();
    scene.add(root);
    rootRef.current = root;
    const camera = new PerspectiveCamera(VIEWER_CAMERA_FOV_DEG, 1, 1e-4, 10);
    camera.up.set(0, 1, 0);
    let lastSizeKey = '';
    let lastRenderKey = '';
    let rafId = 0;
    const tick = () => {
      const pose = getCameraPoseRef.current();
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (pose && w > 1 && h > 1) {
        const pixelRatio = Math.min(getDevicePixelRatio(), 2);
        const renderKey = copperIslandOverlayRenderKey(
          pose, w, h, pixelRatio, geometryVersionRef.current,
        );
        if (renderKey !== lastRenderKey) {
          lastRenderKey = renderKey;
          const sizeKey = `${w}x${h}@${pixelRatio}`;
          if (sizeKey !== lastSizeKey) {
            lastSizeKey = sizeKey;
            renderer.setPixelRatio(pixelRatio);
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
          }
          camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
          camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
          camera.updateMatrixWorld(true);
          renderer.render(scene, camera);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      disposeGroup(root);
      renderer.dispose();
      rootRef.current = null;
      meshRef.current = null;
      mountedHostRef.current = null;
      occluderRef.current = null;
    };
  }, [show, hasHost]);

  // Geometry: rebuilt only when the path legs, layer state, or host identity
  // change. Hover and depth-mode changes are handled by the color/material
  // effects below and must never reach this effect.
  useEffect(() => {
    const current = dataRef.current;
    const mountedHost = activeHost;
    const root = rootRef.current;
    if (!show || (!mountedHost && !root) || !current || (!legs && !routeLegs)) return;
    const mesh = buildCopperPathOverlayMesh(current, {
      boardThicknessMm: boardThicknessMm ?? 1.6,
      conductorLayers,
      layerSides: layerSides ?? {},
      viewerLayers: viewerLayers ?? [],
    });
    meshRef.current = mesh;
    mountedHostRef.current = mountedHost;
    if (mountedHost) {
      mountedHost.setOverlay(COPPER_PATH_OVERLAY_ID, mesh);
    } else if (root && mesh) {
      root.add(mesh);
    }
    const container = containerRef.current;
    if (container) {
      if (mesh) {
        container.setAttribute(
          'data-pick-targets', JSON.stringify(copperPathOverlayPickTargets(mesh)),
        );
      } else {
        container.removeAttribute('data-pick-targets');
      }
    }
    geometryVersionRef.current += 1;
    return () => {
      if (mesh) {
        if (mountedHost) {
          // Only detach if this exact mesh is still mounted on this host.
          detachCopperPathOverlayMesh(mountedHost, mesh);
        } else if (root) {
          root.remove(mesh);
        }
        disposeMesh(mesh);
      }
      if (meshRef.current === mesh) {
        meshRef.current = null;
        mountedHostRef.current = null;
      }
      geometryVersionRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, activeHost, legs, routeLegs, boardThicknessMm, conductorKey, viewerLayersKey]);

  // Hover: vertex-color rewrite only, no geometry rebuild.
  useEffect(() => {
    if (!show || !meshRef.current) return;
    if (applyCopperPathOverlayHover(meshRef.current, hovered)) {
      mountedHostRef.current?.requestRender();
      geometryVersionRef.current += 1;
    }
  }, [show, legs, routeLegs, hovered]);

  // Depth mode: material flag (and slab occluder only in legacy canvas mode).
  useEffect(() => {
    if (!show) return;
    if (meshRef.current) {
      applyCopperPathOverlayDepthMode(meshRef.current, depthMode);
    }
    const host = mountedHostRef.current ?? getViewerHostRef.current?.() ?? null;
    if (host) {
      host.requestRender();
      geometryVersionRef.current += 1;
      return;
    }
    const root = rootRef.current;
    if (!root) return;
    if (occluderRef.current) {
      root.remove(occluderRef.current);
      disposeMesh(occluderRef.current);
      occluderRef.current = null;
    }
    if (depthMode === 'occluded' && boardBounds) {
      const occluder = buildCopperPathBoardOccluder(
        boardBounds, boardThicknessMm ?? 1.6,
      );
      if (occluder) {
        occluderRef.current = occluder;
        root.add(occluder);
      }
    }
    geometryVersionRef.current += 1;
    // boardBounds identity changes per App render; boardBoundsKey is
    // the value-stable dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, hasHost, legs, routeLegs, depthMode, boardBoundsKey, boardThicknessMm]);

  if (!show || !data) return null;
  return (
    <>
    <div
      ref={containerRef}
      data-testid="copper-path-overlay"
      data-legs={[...data.legs.map((l) => l.id), ...(data.routeLegs ?? []).map((l) => l.legId)].join(',')}
      data-net-names={[...data.legs.map((l) => l.netName), ...(data.routeLegs ?? []).map((l) => l.netName ?? l.refDes ?? '')].join(',')}
      data-total-hops={data.totalHops}
      data-rendered-hops={data.renderedHops}
      data-truncated={data.truncated ? 'true' : 'false'}
      data-hovered={data.hovered
        ? `${data.hovered.legId}:${data.hovered.hopIndex ?? 'leg'}`
        : ''}
      data-depth-mode={depthMode}
      data-render-mode={hasHost ? 'scene' : 'canvas'}
      data-explode-disabled={explodeActive ? 'true' : undefined}
      data-route-legs={(data.routeLegs ?? []).length}
      data-overlay-kind={data.route ? 'route' : 'copper-path'}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-hidden="true"
    >
      {!hasHost && (
        <canvas ref={canvasRef} data-testid="copper-path-canvas" className="block h-full w-full" />
      )}
    </div>
    {explodeActive && (
      <div
        data-testid="copper-path-explode-note"
        role="status"
        aria-live="polite"
        className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-amber-500/50 bg-slate-950/90 px-3 py-1 text-[11px] font-medium text-amber-200 shadow-lg"
      >
        Overlay picking paused while layers are exploded (unexploded board coordinates).
      </div>
    )}
    </>
  );
}

const DISPOSED_KEY = 'copperPathDisposed';

/** Dispose an overlay/occluder mesh and flag it so a stale reference
 *  can never be picked (three keeps CPU attributes after dispose, so
 *  raycasting a disposed mesh would otherwise still hit). */
export function disposeCopperPathOverlayMesh(mesh: Mesh): void {
  mesh.userData[DISPOSED_KEY] = true;
  mesh.geometry.dispose();
  const mat = mesh.material;
  if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
  else mat.dispose();
}

function disposeMesh(mesh: Mesh): void {
  disposeCopperPathOverlayMesh(mesh);
}

function disposeGroup(group: Group): void {
  group.traverse((obj) => {
    if (obj instanceof Mesh) disposeCopperPathOverlayMesh(obj);
  });
  group.clear();
}

export interface CopperPathOverlayBuildOptions {
  boardThicknessMm: number;
  conductorLayers: readonly string[];
  layerSides: Record<string, string>;
  viewerLayers: readonly CopperIslandOverlayLayerState[];
  /** Defaults to data.depthMode, then X-ray. */
  depthMode?: CopperPathOverlayDepthMode;
}

/** Contiguous vertex range sharing one base color (one hop, or an
 *  endpoint ring with hopIndex -1). Hover recolors ranges in place. */
export interface CopperPathOverlayColorRange {
  legId: string;
  hopIndex: number;
  start: number;
  count: number;
  baseColor: [number, number, number];
}

const COLOR_RANGES_KEY = 'copperPathColorRanges';
const PICK_SEGMENTS_KEY = 'copperPathPickSegments';
const PLANE_HOP_GROUPS_KEY = 'copperPathPlaneHopGroups';
const PLANE_FILL_DIAGNOSTICS_KEY = 'copperPathPlaneFillDiagnostics';
const PLANE_FILL_FACE_START_KEY = 'copperPathPlaneFillFaceStart';

/** Hops sharing one plane fill: the fill's color range carries the
 *  representative (first) hopIndex; hovering any member highlights it. */
export interface CopperPathPlaneHopGroup {
  legId: string;
  hopIndex: number;
  members: number[];
}

export function copperPathOverlayPlaneHopGroups(
  mesh: Mesh,
): CopperPathPlaneHopGroup[] {
  return (mesh.userData[PLANE_HOP_GROUPS_KEY] as
    CopperPathPlaneHopGroup[] | undefined) ?? [];
}

/** First face index of plane-fill material group 1, or null when the
 *  mesh has no fill. Fill triangles are NOT raycast-pickable (a board-
 *  spanning plane would hijack every click); entry/exit rings in
 *  group 0 stay pickable and hover uses planeHopGroups. */
export function copperPathOverlayPlaneFillFaceStart(
  mesh: Mesh,
): number | null {
  const v = mesh.userData[PLANE_FILL_FACE_START_KEY] as number | undefined;
  return typeof v === 'number' ? v : null;
}

export function isCopperPathPlaneFillFace(
  mesh: Mesh,
  faceIndex: number | null | undefined,
): boolean {
  const start = copperPathOverlayPlaneFillFaceStart(mesh);
  return start !== null && faceIndex !== null && faceIndex !== undefined
    && faceIndex >= start;
}

/** Plane-fill vertex-cap / truncation diagnostics for a built mesh. */
export function copperPathOverlayPlaneFillDiagnostics(
  mesh: Mesh,
): string[] {
  return (mesh.userData[PLANE_FILL_DIAGNOSTICS_KEY] as
    string[] | undefined) ?? [];
}

/**
 * One hop centreline segment in world metres, recorded by the mesh
 * builder alongside the geometry it emitted (single-net hops on
 * hidden layers emit neither; route segments on hidden layers emit
 * ghosted geometry plus a pick segment). The screen-space pick
 * fallback measures click distance
 * to these projected segments; endpoint rings are point segments
 * with hopIndex -1. Derived from the same legs/routeLegs the mesh
 * was built from — no second copy of the path data is retained
 * beyond these endpoints (≤ hop cap + arch samples).
 */
export interface CopperPathOverlayPickSegment {
  legId: string;
  hopIndex: number;
  from: [number, number, number];
  to: [number, number, number];
}

export function copperPathOverlayColorRanges(
  mesh: Mesh,
): CopperPathOverlayColorRange[] {
  return (mesh.userData[COLOR_RANGES_KEY] as
    CopperPathOverlayColorRange[] | undefined) ?? [];
}

export function copperPathOverlayPickSegments(
  mesh: Mesh,
): CopperPathOverlayPickSegment[] {
  return (mesh.userData[PICK_SEGMENTS_KEY] as
    CopperPathOverlayPickSegment[] | undefined) ?? [];
}

/** Per-leg pick centre: midpoint of the leg's longest pick segment. */
export function copperPathOverlayPickTargets(
  mesh: Mesh,
): Array<{ legId: string; hopIndex: number | null; point: [number, number, number] }> {
  const best = new Map<string, { seg: CopperPathOverlayPickSegment; len: number }>();
  for (const seg of copperPathOverlayPickSegments(mesh)) {
    const len = Math.hypot(
      seg.to[0] - seg.from[0], seg.to[1] - seg.from[1], seg.to[2] - seg.from[2],
    );
    const prev = best.get(seg.legId);
    if (!prev || len > prev.len) best.set(seg.legId, { seg, len });
  }
  return [...best.values()].map(({ seg }) => ({
    legId: seg.legId,
    hopIndex: seg.hopIndex < 0 ? null : seg.hopIndex,
    point: [
      (seg.from[0] + seg.to[0]) / 2,
      (seg.from[1] + seg.to[1]) / 2,
      (seg.from[2] + seg.to[2]) / 2,
    ] as [number, number, number],
  }));
}

/**
 * Map a raycast face index back to its leg/hop. Ranges are monotonic
 * and partition the vertex buffer (builder invariant), so the first
 * vertex of the triangle identifies its range by binary search.
 * Endpoint rings (hopIndex -1) normalize to null. Returns null for
 * a missing/out-of-range face or a mesh without ranges.
 */
export function lookupCopperPathRangeForFace(
  mesh: Mesh,
  faceIndex: number | null | undefined,
): CopperPathOverlayPick | null {
  if (faceIndex === null || faceIndex === undefined
    || !Number.isInteger(faceIndex) || faceIndex < 0) return null;
  if (isCopperPathPlaneFillFace(mesh, faceIndex)) return null;
  const index = mesh.geometry.getIndex();
  const ranges = copperPathOverlayColorRanges(mesh);
  if (!index || ranges.length === 0) return null;
  const vertexPos = faceIndex * 3;
  if (vertexPos >= index.count) return null;
  const vertex = index.getX(vertexPos);
  let lo = 0;
  let hi = ranges.length - 1;
  let found: CopperPathOverlayColorRange | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const range = ranges[mid];
    if (vertex < range.start) hi = mid - 1;
    else if (vertex >= range.start + range.count) lo = mid + 1;
    else { found = range; break; }
  }
  if (!found) return null;
  return {
    legId: found.legId,
    hopIndex: found.hopIndex < 0 ? null : found.hopIndex,
  };
}

export const COPPER_PATH_PICK_MAX_FALLBACK_CANDIDATES = 8;

export interface CopperPathPickOptions {
  /** Viewport size in CSS pixels; enables the screen-space fallback. */
  cssWidth?: number;
  cssHeight?: number;
  /** Fallback radius in CSS pixels. Default 6. */
  fallbackCssPx?: number;
  /** Maximum sorted fallback candidates tested for occlusion. Default 8. */
  maxFallbackCandidates?: number;
  /** Closest opaque board/component hit distance from the main viewer scene
   *  (legacy fixed-ray option; prefer `isPointOccluded` for candidate-ray accuracy). */
  occlusionDistance?: number | null;
  /** Candidate-ray occlusion predicate (called ONLY after an overlay hit or
   *  fallback candidate is found — zero scene raycasts on empty misses). */
  isPointOccluded?: (point: [number, number, number], depth: number) => boolean;
}

const OCCLUSION_LIFT_BIAS_M = 2e-5;

// Reused across picks (click rate): no per-pick raycaster churn.
const pickRaycaster = new Raycaster();
const pickNdc = new Vector2();
const pickVecA = new Vector3();
const pickVecB = new Vector3();
const pickVecC = new Vector3();
const pickDir = new Vector3();

/**
 * Convert a screen-space interpolation parameter between two
 * projected segment endpoints to the world-space parameter along
 * the segment. Perspective projection is rational, not linear:
 * with view depths wA/wB (positive in front of the camera), the
 * screen parameter s and world parameter u satisfy
 * s = (u / wB) / ((1 - u) / wA + u / wB). On steep oblique views
 * of foreshortened segments the two differ materially, and using
 * s directly skews the closest point (and its slab-depth test).
 */
export function perspectiveCorrectPickSegmentT(
  screenT: number,
  viewDepthA: number,
  viewDepthB: number,
): number {
  const s = Math.max(0, Math.min(1, screenT));
  if (!(viewDepthA > 0) || !(viewDepthB > 0)) return s;
  return (s * viewDepthB) / ((1 - s) * viewDepthA + s * viewDepthB);
}

/**
 * Pick the overlay at NDC (x, y). Overlay-first: tests the overlay mesh
 * and `6 px` screen-space fallback before invoking `options.isPointOccluded`
 * (zero scene raycasts on misses). In Occluded mode, tests the exact ray
 * toward the hit/candidate point so off-axis fallback picks on tilted
 * boards or component edges stay accurate. In X-ray mode no occlusion
 * predicate is passed and picking goes through intentionally.
 */
export function pickCopperPathOverlay(
  mesh: Mesh | null | undefined,
  camera: PerspectiveCamera,
  ndcX: number,
  ndcY: number,
  occluder?: Mesh | null,
  options: CopperPathPickOptions = {},
): CopperPathOverlayPick | null {
  if (!mesh || mesh.userData[DISPOSED_KEY]) return null;
  if (copperPathOverlayColorRanges(mesh).length === 0) return null;
  camera.updateMatrixWorld(true);
  mesh.updateMatrixWorld(true);
  pickNdc.set(ndcX, ndcY);
  pickRaycaster.setFromCamera(pickNdc, camera);
  const liveOccluder = occluder && !occluder.userData[DISPOSED_KEY]
    ? occluder : null;
  if (liveOccluder) liveOccluder.updateMatrixWorld(true);
  const hits = pickRaycaster.intersectObjects(
    liveOccluder ? [mesh, liveOccluder] : [mesh], false,
  );
  const meshHit = hits.find((h) => h.object === mesh
    && !isCopperPathPlaneFillFace(mesh, h.faceIndex));
  const occluderHit = liveOccluder
    ? hits.find((h) => h.object === liveOccluder) : undefined;
  const maxOpaqueDist = options.occlusionDistance !== undefined && options.occlusionDistance !== null
    ? options.occlusionDistance
    : occluderHit
      ? occluderHit.distance
      : null;
  if (meshHit) {
    const pick = lookupCopperPathRangeForFace(mesh, meshHit.faceIndex);
    if (pick) {
      const blockedByDist = maxOpaqueDist !== null
        && meshHit.distance > maxOpaqueDist + OCCLUSION_LIFT_BIAS_M;
      const blockedByPoint = !blockedByDist && options.isPointOccluded
        ? options.isPointOccluded(
          [meshHit.point.x, meshHit.point.y, meshHit.point.z],
          meshHit.distance,
        )
        : false;
      if (!blockedByDist && !blockedByPoint) return pick;
    }
  }
  // Screen-space fallback (also reached when the exact hit sits
  // behind an opaque body: behind-body candidates are rejected below,
  // while a near-face hop within the radius may still legitimately win).
  const cssWidth = options.cssWidth ?? 0;
  const cssHeight = options.cssHeight ?? 0;
  if (!(cssWidth > 0) || !(cssHeight > 0)) return null;
  const radius = options.fallbackCssPx ?? COPPER_PATH_PICK_FALLBACK_CSS_PX;
  const clickX = ((ndcX + 1) / 2) * cssWidth;
  const clickY = ((1 - ndcY) / 2) * cssHeight;
  const candidates: Array<{
    pick: CopperPathOverlayPick;
    distPx: number;
    depth: number;
    point: [number, number, number];
  }> = [];
  for (const seg of copperPathOverlayPickSegments(mesh)) {
    const projected = projectPickSegment(
      seg, camera, cssWidth, cssHeight,
    );
    if (!projected) continue;
    const { dist: distPx, t: screenT } = pointSegmentDistancePx(
      clickX, clickY, projected.ax, projected.ay, projected.bx, projected.by,
    );
    if (distPx > radius) continue;
    // Closest centreline point: the screen-space parameter must be
    // perspective-corrected before it interpolates world space.
    const worldT = projected.t0 + perspectiveCorrectPickSegmentT(
      screenT, projected.viewDepthA, projected.viewDepthB,
    ) * (projected.t1 - projected.t0);
    pickVecA.set(seg.from[0], seg.from[1], seg.from[2]);
    pickVecB.set(seg.to[0], seg.to[1], seg.to[2]);
    const closest = pickVecA.lerp(pickVecB, worldT);
    candidates.push({
      pick: {
        legId: seg.legId,
        hopIndex: seg.hopIndex < 0 ? null : seg.hopIndex,
      },
      distPx,
      depth: closest.distanceTo(camera.position),
      point: [closest.x, closest.y, closest.z],
    });
  }
  candidates.sort((a, b) => a.distPx - b.distPx || a.depth - b.depth);
  const maxCandidates = Math.max(
    1, options.maxFallbackCandidates ?? COPPER_PATH_PICK_MAX_FALLBACK_CANDIDATES,
  );
  const limit = Math.min(candidates.length, maxCandidates);
  for (let i = 0; i < limit; i++) {
    const candidate = candidates[i];
    if (options.isPointOccluded) {
      if (options.isPointOccluded(candidate.point, candidate.depth)) continue;
    } else if (options.occlusionDistance !== undefined && options.occlusionDistance !== null) {
      if (candidate.depth > options.occlusionDistance + OCCLUSION_LIFT_BIAS_M) continue;
    } else if (liveOccluder && pickCandidateBehindOccluder(
      camera, candidate.point, candidate.depth, liveOccluder,
    )) {
      continue;
    }
    return candidate.pick;
  }
  return null;
}

/**
 * True when the board slab intersects the camera→candidate segment
 * before the candidate point. A hit at (or within a hair of) the
 * candidate distance is the candidate resting on the slab face,
 * not occlusion.
 */
function pickCandidateBehindOccluder(
  camera: PerspectiveCamera,
  point: [number, number, number],
  depth: number,
  occluder: Mesh,
): boolean {
  pickVecC.set(point[0], point[1], point[2]);
  pickDir.copy(pickVecC).sub(camera.position);
  if (pickDir.lengthSq() === 0) return false;
  pickDir.normalize();
  pickRaycaster.set(camera.position, pickDir);
  const hit = pickRaycaster.intersectObject(occluder, false)[0];
  if (!hit) return false;
  return hit.distance < depth - Math.max(1e-6, depth * 1e-6);
}

function pointSegmentDistancePx(
  px: number, py: number,
  ax: number, ay: number, bx: number, by: number,
): { dist: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 0
    ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
    : 0;
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return { dist: Math.hypot(px - cx, py - cy), t };
}

/**
 * Project a pick segment to CSS pixels, clipping against the camera
 * near plane in view space first so segments crossing behind the
 * camera never mirror-project. Returns the clipped endpoints plus
 * the parameter range [t0, t1] they span on the original segment.
 */
function projectPickSegment(
  seg: CopperPathOverlayPickSegment,
  camera: PerspectiveCamera,
  cssWidth: number,
  cssHeight: number,
): {
  ax: number; ay: number; bx: number; by: number;
  t0: number; t1: number; viewDepthA: number; viewDepthB: number;
} | null {
  pickVecA.set(seg.from[0], seg.from[1], seg.from[2])
    .applyMatrix4(camera.matrixWorldInverse);
  pickVecB.set(seg.to[0], seg.to[1], seg.to[2])
    .applyMatrix4(camera.matrixWorldInverse);
  // View space: camera looks down -Z; in-front points have z < -near.
  const nearZ = -Math.max(camera.near, 1e-6);
  let t0 = 0;
  let t1 = 1;
  const az = pickVecA.z;
  const bz = pickVecB.z;
  if (az > nearZ && bz > nearZ) return null;
  if (az > nearZ || bz > nearZ) {
    const t = (nearZ - az) / (bz - az);
    if (az > nearZ) t0 = t; else t1 = t;
  }
  const projectAt = (t: number): [number, number] => {
    const v = new Vector3(
      seg.from[0] + (seg.to[0] - seg.from[0]) * t,
      seg.from[1] + (seg.to[1] - seg.from[1]) * t,
      seg.from[2] + (seg.to[2] - seg.from[2]) * t,
    ).project(camera);
    return [((v.x + 1) / 2) * cssWidth, ((1 - v.y) / 2) * cssHeight];
  };
  const [ax, ay] = projectAt(t0);
  const [bx, by] = projectAt(t1);
  if (!Number.isFinite(ax + ay + bx + by)) return null;
  // Positive view depths of the clipped endpoints, for
  // perspective-correct interpolation of the screen parameter.
  return {
    ax, ay, bx, by, t0, t1,
    viewDepthA: -(az + (bz - az) * t0),
    viewDepthB: -(az + (bz - az) * t1),
  };
}

export interface CopperPathPickAttemptDeps {
  getMesh: () => Mesh | null;
  getOccluder: () => Mesh | null;
  getDepthMode: () => CopperPathOverlayDepthMode;
  /** Measure/pin modes (or no onPick) own the click: never pick. */
  isPickDisabled: () => boolean;
  getCameraPose: () => {
    position: [number, number, number];
    target: [number, number, number];
  } | null;
  /** Live viewer PerspectiveCamera when scene-injected (avoids drift). */
  getOverlayCamera?: () => PerspectiveCamera | null;
  /** Candidate-ray opaque board/component hit distance from camera to (x, y, z). */
  getOcclusionDistanceAtPoint?: (
    x: number, y: number, z: number, maxDistance?: number,
  ) => number | null;
  /** Legacy fixed-ray opaque hit distance (used only if AtPoint is absent). */
  getOcclusionDistance?: (clientX: number, clientY: number, maxDistance?: number) => number | null;
  /** True when mounted in the main viewer scene (skip flat slab proxy). */
  hasSceneOcclusion?: () => boolean;
  getContainerRect: () => {
    left: number; top: number; width: number; height: number;
  } | null;
  getBoardBounds: () => WorldBounds | null;
  getBoardThicknessMm: () => number | null;
  onPick: (pick: CopperPathOverlayPick) => void;
}

/**
 * Stationary-click pick attempt registered with viewport navigation.
 * Overlay-first: in Occluded mode with a live viewer host, tests the
 * candidate-ray opaque depth ONLY after an overlay hit/candidate is
 * found (zero scene raycasts on misses). In X-ray mode skips occlusion
 * and picks through intentionally.
 */
/** Legacy fixed-ray occlusion predicate with a depth-aware cache: a null
 *  (miss) result is only valid up to the queried limit, so a deeper
 *  candidate re-queries with its larger limit; a found hit is final. */
export function createLegacyOcclusionPredicate(
  query: (clientX: number, clientY: number, maxDistance?: number) => number | null,
  clientX: number,
  clientY: number,
): (point: [number, number, number], depth: number) => boolean {
  let cachedDist: number | null = null;
  let cachedLimit = -1;
  return (_point, depth) => {
    if (cachedDist === null && depth > cachedLimit) {
      cachedLimit = depth;
      cachedDist = query(clientX, clientY, depth);
    }
    return cachedDist !== null && cachedDist < depth - OCCLUSION_LIFT_BIAS_M;
  };
}

export function createCopperPathOverlayPickAttempt(
  deps: CopperPathPickAttemptDeps,
): (clientX: number, clientY: number) => boolean {
  const fallbackCamera = new PerspectiveCamera(VIEWER_CAMERA_FOV_DEG, 1, 1e-4, 10);
  fallbackCamera.up.set(0, 1, 0);
  return (clientX, clientY) => {
    if (deps.isPickDisabled()) return false;
    const mesh = deps.getMesh();
    const rect = deps.getContainerRect();
    const pose = deps.getCameraPose();
    if (!mesh || !rect || !pose || rect.width <= 0 || rect.height <= 0) {
      return false;
    }
    if (clientX < rect.left || clientX > rect.left + rect.width
      || clientY < rect.top || clientY > rect.top + rect.height) return false;
    const liveCamera = deps.getOverlayCamera?.() ?? null;
    const camera = liveCamera ?? fallbackCamera;
    if (!liveCamera) {
      fallbackCamera.aspect = rect.width / rect.height;
      fallbackCamera.position.set(pose.position[0], pose.position[1], pose.position[2]);
      fallbackCamera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
      fallbackCamera.updateProjectionMatrix();
      fallbackCamera.updateMatrixWorld(true);
    }
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const isOccluded = deps.getDepthMode() === 'occluded';
    const useSceneOcclusion = isOccluded && Boolean(deps.hasSceneOcclusion?.());
    let isPointOccluded: ((point: [number, number, number], depth: number) => boolean) | undefined;
    let occluder: Mesh | null = null;
    let tempOccluder: Mesh | null = null;
    if (useSceneOcclusion && deps.getOcclusionDistanceAtPoint) {
      const queryAt = deps.getOcclusionDistanceAtPoint;
      isPointOccluded = (point, depth) => {
        const limit = Math.max(0, depth - OCCLUSION_LIFT_BIAS_M);
        return queryAt(point[0], point[1], point[2], limit) !== null;
      };
    } else if (useSceneOcclusion && deps.getOcclusionDistance) {
      isPointOccluded = createLegacyOcclusionPredicate(
        deps.getOcclusionDistance, clientX, clientY,
      );
    } else if (isOccluded) {
      occluder = deps.getOccluder();
      if (!occluder) {
        const bounds = deps.getBoardBounds();
        if (bounds) {
          tempOccluder = buildCopperPathBoardOccluder(
            bounds, deps.getBoardThicknessMm() ?? 1.6,
          );
          occluder = tempOccluder;
        }
      }
    }
    try {
      const pick = pickCopperPathOverlay(mesh, camera, ndcX, ndcY, occluder, {
        cssWidth: rect.width,
        cssHeight: rect.height,
        isPointOccluded,
      });
      if (!pick) return false;
      deps.onPick(pick);
      return true;
    } finally {
      if (tempOccluder) disposeCopperPathOverlayMesh(tempOccluder);
    }
  };
}

/**
 * Recolor a built overlay mesh for hover state. Color attribute only:
 * positions, indices and geometry identity are untouched, so callers
 * can hover at pointer rate without rebuilding geometry. Returns
 * false when the mesh carries no color ranges.
 */
export function applyCopperPathOverlayHover(
  mesh: Mesh,
  hovered: CopperPathOverlayHover | null,
): boolean {
  const ranges = mesh.userData[COLOR_RANGES_KEY] as
    CopperPathOverlayColorRange[] | undefined;
  const colorAttr = mesh.geometry.getAttribute('color');
  if (!ranges || !colorAttr) return false;
  const white = new Color('#ffffff');
  const planeGroups = copperPathOverlayPlaneHopGroups(mesh);
  for (const range of ranges) {
    const legHovered = hovered?.legId === range.legId;
    // Plane fill: hovering any member hop of the shared fill
    // highlights it (baseColor is the fill's own, incl. ghost muting).
    const planeMemberHovered = legHovered && hovered!.hopIndex !== null
      && planeGroups.some((g) => g.legId === range.legId
        && g.hopIndex === range.hopIndex
        && g.members.includes(hovered!.hopIndex!));
    const isHovered = legHovered && (hovered!.hopIndex === null
      || hovered!.hopIndex === range.hopIndex || planeMemberHovered);
    // Endpoint rings (hopIndex -1) follow whole-leg hover, stay at
    // base color during a single-hop hover on their own leg, and dim
    // when another leg is hovered.
    const dimmed = Boolean(hovered) && !isHovered
      && !(range.hopIndex === -1 && legHovered);
    const color = new Color(
      range.baseColor[0], range.baseColor[1], range.baseColor[2],
    );
    if (isHovered) color.lerp(white, 0.45);
    else if (dimmed) color.multiplyScalar(0.32);
    for (let i = range.start; i < range.start + range.count; i++) {
      colorAttr.setXYZ(i, color.r, color.g, color.b);
    }
  }
  colorAttr.needsUpdate = true;
  return true;
}

/** Switch X-ray/Occluded on a built mesh (material only; plane fill
 *  is a second material group with the same depth behaviour). */
export function applyCopperPathOverlayDepthMode(
  mesh: Mesh,
  depthMode: CopperPathOverlayDepthMode,
): void {
  const mats = Array.isArray(mesh.material)
    ? mesh.material : [mesh.material];
  for (const mat of mats) {
    const basic = mat as MeshBasicMaterial;
    basic.depthTest = depthMode === 'occluded';
    basic.depthWrite = false;
    basic.needsUpdate = true;
  }
}

/**
 * Depth-only board-slab proxy for Occluded mode: writes depth, no
 * color, so path geometry behind the board is hidden while geometry
 * on the near face (lifted just off the slab) stays visible. X/Z
 * extent comes from board bounds; Y is the stackup thickness centred
 * on the board mid-plane, matching hop layer heights.
 */
export function buildCopperPathBoardOccluder(
  boardBounds: WorldBounds,
  boardThicknessMm: number,
): Mesh | null {
  const widthM = boardBounds.max[0] - boardBounds.min[0];
  const depthM = boardBounds.max[2] - boardBounds.min[2];
  if (!(widthM > 0) || !(depthM > 0)) return null;
  const thicknessM = Math.max(0.2, boardThicknessMm || 1.6) / 1000;
  const geometry = new BoxGeometry(widthM, thicknessM, depthM);
  const material = new MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.position.set(
    (boardBounds.min[0] + boardBounds.max[0]) / 2,
    0,
    (boardBounds.min[2] + boardBounds.max[2]) / 2,
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return mesh;
}

export function buildCopperPathOverlayMesh(
  data: CopperPathOverlayData,
  opts: CopperPathOverlayBuildOptions,
): Mesh | null {
  const thicknessMm = Math.max(0.2, opts.boardThicknessMm || 1.6);
  const halfMm = thicknessMm / 2;
  const layerIndex = new Map(opts.conductorLayers.map((l, i) => [l, i]));
  const layerYMm = (layer: string | undefined): number => {
    if (!layer) return halfMm;
    const idx = layerIndex.get(layer);
    if (idx !== undefined) {
      const n = opts.conductorLayers.length;
      return n <= 1 ? halfMm : halfMm - (idx / (n - 1)) * thicknessMm;
    }
    const side = (opts.layerSides[layer] ?? '').toUpperCase();
    if (side === 'BOTTOM' || side === 'BOT') return -halfMm;
    if (side === 'TOP') return halfMm;
    return 0;
  };

  const viewerByKey = new Map<string, boolean>();
  for (const l of opts.viewerLayers) {
    viewerByKey.set(l.name.trim().toLowerCase(), l.visible);
    viewerByKey.set(l.id.trim().toLowerCase(), l.visible);
    const tail = l.id.split('/').pop()?.trim().toLowerCase();
    if (tail && !viewerByKey.has(tail)) viewerByKey.set(tail, l.visible);
  }
  const layerVisible = (layer: string | undefined): boolean => {
    if (!layer || opts.viewerLayers.length === 0) return true;
    return viewerByKey.get(layer.trim().toLowerCase()) ?? true;
  };

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  /** Plane-fill triangle indices, appended after the main indices as
   *  their own geometry group / translucent material. Vertex ranges
   *  still partition the vertex buffer (fill vertices are emitted
   *  inside the hop's recordRange scope). */
  const fillIndices: number[] = [];
  const colorRanges: CopperPathOverlayColorRange[] = [];
  const pickSegments: CopperPathOverlayPickSegment[] = [];
  const planeHopGroups: CopperPathPlaneHopGroup[] = [];
  const planeFillDiagnostics: string[] = [];
  const recordRange = (
    legId: string, hopIndex: number, start: number, base: Color,
  ) => {
    const count = positions.length / 3 - start;
    if (count > 0) {
      colorRanges.push({
        legId, hopIndex, start, count,
        baseColor: [base.r, base.g, base.b],
      });
    }
  };
  /** Centreline for the screen-space pick fallback, in the same
   *  board-mm -> world-metre mapping as `vertex`. Callers record a
   *  segment exactly when they emit the hop's geometry: single-net
   *  hops on hidden layers are neither drawn nor pickable, while
   *  ghosted route segments on hidden layers are both. */
  const recordPickSegment = (
    legId: string, hopIndex: number,
    axMm: number, ayMm: number, aHeightMm: number,
    bxMm: number, byMm: number, bHeightMm: number,
  ) => {
    pickSegments.push({
      legId, hopIndex,
      from: [axMm / 1000, aHeightMm / 1000, -ayMm / 1000],
      to: [bxMm / 1000, bHeightMm / 1000, -byMm / 1000],
    });
  };
  const vertex = (xMm: number, yMm: number, heightMm: number, c: Color): number => {
    positions.push(xMm / 1000, heightMm / 1000, -yMm / 1000);
    colors.push(c.r, c.g, c.b);
    return positions.length / 3 - 1;
  };
  const tri = (a: number, b: number, c: number) => { indices.push(a, b, c); };
  const quad = (a: number, b: number, c: number, d: number) => { tri(a, b, c); tri(a, c, d); };
  const disc = (cx: number, cy: number, r: number, heightMm: number, c: Color, segments = 14) => {
    const center = vertex(cx, cy, heightMm, c);
    const ring: number[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      ring.push(vertex(cx + Math.cos(a) * r, cy + Math.sin(a) * r, heightMm, c));
    }
    for (let i = 0; i < segments; i++) tri(center, ring[i], ring[(i + 1) % segments]);
  };
  const ring = (cx: number, cy: number, rOuter: number, heightMm: number, c: Color) => {
    const segments = 20;
    const rInner = rOuter * 0.55;
    const outer: number[] = [];
    const inner: number[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      outer.push(vertex(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter, heightMm, c));
      inner.push(vertex(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner, heightMm, c));
    }
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      quad(outer[i], outer[j], inner[j], inner[i]);
    }
  };
  const ribbon = (
    ax: number, ay: number, bx: number, by: number,
    halfWidthMm: number, heightMm: number, c: Color,
  ) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) {
      disc(ax, ay, halfWidthMm, heightMm, c, 10);
      return;
    }
    const nx = (-dy / len) * halfWidthMm;
    const ny = (dx / len) * halfWidthMm;
    quad(
      vertex(ax + nx, ay + ny, heightMm, c),
      vertex(ax - nx, ay - ny, heightMm, c),
      vertex(bx - nx, by - ny, heightMm, c),
      vertex(bx + nx, by + ny, heightMm, c),
    );
    disc(ax, ay, halfWidthMm, heightMm, c, 10);
    disc(bx, by, halfWidthMm, heightMm, c, 10);
  };
  /**
   * Dashed ribbon. Pour hops: short regular dashes in leg/layer color.
   * Fallback chords: sparse long-gap dashes (muted slate by caller) so
   * estimated straight lines never read as pour traversal.
   */
  const dashedRibbon = (
    ax: number, ay: number, bx: number, by: number,
    halfWidthMm: number, heightMm: number, c: Color,
    pattern: 'pour' | 'fallback' = 'pour',
  ) => {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-9) { disc(ax, ay, halfWidthMm, heightMm, c, 10); return; }
    const pourPattern = pourDashPatternMm(halfWidthMm);
    let dashMm = pattern === 'pour' ? pourPattern.dashMm : 0.9;
    let gapMm = pattern === 'pour' ? pourPattern.gapMm : 1.15;
    // Bound triangles at 240 dashes without truncating the hop: a
    // long narrow pour/fallback hop scales dash+gap period up so the
    // same 240 dashes span the full length (dash:gap ratio kept).
    const MAX_DASHES = 240;
    if (len / (dashMm + gapMm) > MAX_DASHES) {
      const scale = len / (dashMm + gapMm) / MAX_DASHES;
      dashMm *= scale;
      gapMm *= scale;
    }
    const period = dashMm + gapMm;
    const count = Math.min(MAX_DASHES, Math.ceil(len / period));
    for (let i = 0; i < count; i++) {
      const d0 = i * period;
      const d1 = Math.min(len, d0 + dashMm);
      if (d1 <= d0) break;
      ribbon(
        ax + ((bx - ax) * d0) / len, ay + ((by - ay) * d0) / len,
        ax + ((bx - ax) * d1) / len, ay + ((by - ay) * d1) / len,
        halfWidthMm, heightMm, c,
      );
    }
  };
  /** Directional chevron (filled triangle) at (cx,cy) pointing along
   *  unit (ux,uy) in board XY, at a fixed height. */
  const chevron = (
    cx: number, cy: number, ux: number, uy: number,
    sizeMm: number, heightMm: number, c: Color,
  ) => {
    const px = -uy; const py = ux;
    tri(
      vertex(cx + ux * sizeMm, cy + uy * sizeMm, heightMm, c),
      vertex(cx - ux * sizeMm * 0.7 + px * sizeMm * 0.75,
        cy - uy * sizeMm * 0.7 + py * sizeMm * 0.75, heightMm, c),
      vertex(cx - ux * sizeMm * 0.7 - px * sizeMm * 0.75,
        cy - uy * sizeMm * 0.7 - py * sizeMm * 0.75, heightMm, c),
    );
  };
  /** Chevrons along a straight segment: one at midpoint for >2.5mm,
   *  then roughly every 9mm, so direction reads without hovering. */
  const segmentChevrons = (
    ax: number, ay: number, bx: number, by: number,
    halfWidthMm: number, heightMm: number, c: Color,
  ) => {
    const dx = bx - ax; const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 2.5) return;
    const ux = dx / len; const uy = dy / len;
    const count = Math.max(1, Math.floor(len / 9));
    const size = chevronSizeMm(halfWidthMm);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      chevron(ax + dx * t, ay + dy * t, ux, uy, size, heightMm, c);
    }
  };
  /**
   * True pitched 3D tube dash between two board-space points (mm) using a
   * minimal orthonormal frame (no gimbal twist). Emits every vertex inside
   * the caller's `recordRange` scope so color-only hover and binary-search
   * reverse picking remain exact.
   */
  const tubeSegment3D = (
    ax: number, ay: number, ah: number,
    bx: number, by: number, bh: number,
    radiusMm: number, c: Color, sides = 6,
  ) => {
    const tx = bx - ax;
    const ty = by - ay;
    const th = bh - ah;
    const len = Math.hypot(tx, ty, th);
    if (len < 1e-6) return;
    const ux = tx / len;
    const uy = ty / len;
    const uh = th / len;
    // Reference axis least aligned with tangent (x, y, h).
    let rx = 0; let ry = 0; let rh = 1;
    if (Math.abs(uh) > 0.9) { rx = 1; ry = 0; rh = 0; }
    // n = normalize(t x ref)
    let nx = uy * rh - uh * ry;
    let ny = uh * rx - ux * rh;
    let nh = ux * ry - uy * rx;
    const nLen = Math.hypot(nx, ny, nh) || 1;
    nx /= nLen; ny /= nLen; nh /= nLen;
    // b = t x n
    const bxAxis = uy * nh - uh * ny;
    const byAxis = uh * nx - ux * nh;
    const bhAxis = ux * ny - uy * nx;

    const ringA: number[] = [];
    const ringB: number[] = [];
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const ca = Math.cos(ang) * radiusMm;
      const sa = Math.sin(ang) * radiusMm;
      const ox = nx * ca + bxAxis * sa;
      const oy = ny * ca + byAxis * sa;
      const oh = nh * ca + bhAxis * sa;
      ringA.push(vertex(ax + ox, ay + oy, ah + oh, c));
      ringB.push(vertex(bx + ox, by + oy, bh + oh, c));
    }
    for (let s = 0; s < sides; s++) {
      const n = (s + 1) % sides;
      quad(ringA[s], ringA[n], ringB[n], ringB[s]);
    }
  };
  /**
   * Component-internal hop: dashed 3D pitched arch tube from entry pin to
   * exit pin, lifted toward the component body side (+Y TOP, -Y BOTTOM) by
   * body height when known (modest fixed lift otherwise), with a marker
   * ring at the apex and a direction chevron. Logical assumption, never
   * drawn as flat copper.
   */
  const componentArch = (
    ax: number, ay: number, bx: number, by: number,
    baseHeightMm: number, sideSign: 1 | -1, bodyHeightMm: number | null,
    halfWidthMm: number, c: Color,
  ) => {
    const liftMm = bodyHeightMm !== null && bodyHeightMm > 0
      ? Math.min(6, Math.max(0.5, bodyHeightMm))
      : 0.9;
    const steps = 18;
    const tubeRadiusMm = Math.max(0.06, halfWidthMm * 0.9);
    const pt = (t: number) => ({
      x: ax + (bx - ax) * t,
      y: ay + (by - ay) * t,
      h: baseHeightMm + sideSign * (0.12 + Math.sin(Math.PI * t) * liftMm),
    });
    for (let i = 0; i < steps; i += 2) {
      const a = pt(i / steps);
      const b = pt(Math.min(1, (i + 1) / steps));
      tubeSegment3D(a.x, a.y, a.h, b.x, b.y, b.h, tubeRadiusMm, c, 6);
    }
    const apex = pt(0.5);
    ring(apex.x, apex.y, Math.max(0.3, halfWidthMm * 2.4), apex.h, c);
    const dx = bx - ax; const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len > 1e-9) {
      chevron(apex.x, apex.y, dx / len, dy / len,
        Math.max(0.3, halfWidthMm * 2), apex.h, c);
    }
  };
  /** Via barrel: cross planes + discs at both span layers. */
  const barrel = (
    x: number, y: number, yTopMm: number, yBotMm: number,
    radiusMm: number, c: Color,
  ) => {
    // Vertical quads in board-X and board-Y planes (world x / -z).
    quad(
      vertex(x - radiusMm, y, yTopMm, c), vertex(x + radiusMm, y, yTopMm, c),
      vertex(x + radiusMm, y, yBotMm, c), vertex(x - radiusMm, y, yBotMm, c),
    );
    quad(
      vertex(x, y - radiusMm, yTopMm, c), vertex(x, y + radiusMm, yTopMm, c),
      vertex(x, y + radiusMm, yBotMm, c), vertex(x, y - radiusMm, yBotMm, c),
    );
    disc(x, y, radiusMm * 1.5, yTopMm, c);
    disc(x, y, radiusMm * 1.5, yBotMm, c);
  };
  /** Plane-sized check on the plumbed polygon (both thresholds). */
  const planePolygonOf = (
    poly: CopperPourPolygon | null | undefined,
  ): CopperPourPolygon | null => (poly
    && poly.outer.length >= 3
    && isPlaneSizedPour(poly.areaMm2, poly.bboxMm) ? poly : null);
  /**
   * Translucent fill of the connected pour polygon at its layer Z,
   * triangulated exactly like CopperIslandOverlay pours (earcut via
   * ShapeUtils, interior cutouts as holes). Vertex cap enforced here
   * too (defense in depth over the producer cap) with a diagnostic.
   * Returns false when triangulation fails — caller falls back to
   * the dashed ribbon rather than drawing nothing.
   */
  const planeFill = (
    poly: CopperPourPolygon, heightMm: number, c: Color,
  ): boolean => {
    let outer = poly.outer;
    let cutouts = poly.cutouts.filter((ring) => ring.length >= 3);
    const totalVertices = pourPolygonVertexCount(poly);
    if (totalVertices > PLANE_FILL_MAX_VERTICES) {
      const scale = PLANE_FILL_MAX_VERTICES / totalVertices;
      outer = sampleRing(
        outer, Math.max(3, Math.floor(outer.length * scale)),
      ).points;
      cutouts = cutouts.map((ring) => sampleRing(
        ring, Math.max(3, Math.floor(ring.length * scale)),
      ).points);
      planeFillDiagnostics.push(
        `plane fill on ${poly.layerName}: polygon truncated from `
        + `${totalVertices} to <= ${PLANE_FILL_MAX_VERTICES} vertices `
        + 'at overlay build',
      );
    } else if (poly.truncated) {
      planeFillDiagnostics.push(
        `plane fill on ${poly.layerName}: polygon truncated to `
        + `${totalVertices} vertices (cap ${PLANE_FILL_MAX_VERTICES})`,
      );
    }
    try {
      const contour = outer.map((pt) => new Vector2(pt.x, pt.y));
      const holes = cutouts.map(
        (ring) => ring.map((pt) => new Vector2(pt.x, pt.y)),
      );
      const faces = ShapeUtils.triangulateShape(contour, holes);
      if (faces.length === 0) return false;
      const verts = outer.map((pt) => vertex(pt.x, pt.y, heightMm, c));
      for (const ring of cutouts) {
        for (const pt of ring) verts.push(vertex(pt.x, pt.y, heightMm, c));
      }
      for (const face of faces) {
        if (face.length >= 3) {
          fillIndices.push(verts[face[0]], verts[face[1]], verts[face[2]]);
        }
      }
      return true;
    } catch {
      return false;
    }
  };
  /** Entry/exit marker: ring + centre disc at the real attachment. */
  const planeEndpointRing = (
    x: number, y: number, heightMm: number, c: Color,
  ) => {
    ring(x, y, 0.42, heightMm, c);
    disc(x, y, 0.18, heightMm, c);
  };

  data.legs.forEach((leg, legIdx) => {
    // Plane fills already rendered for this leg, by polygon identity
    // (null = triangulation failed, ribbon fallback for every member).
    const renderedPlaneFills = new Map<
      CopperPourPolygon, CopperPathPlaneHopGroup | null
    >();
    leg.hops.forEach((hop, hopIdx) => {
      const rangeStart = positions.length / 3;
      const baseHex = leg.colorMode === 'leg'
        ? leg.color
        : copperPathLayerColor(hop.layerName, opts.conductorLayers);
      const color = new Color(baseHex);
      if (leg.colorMode === 'leg') {
        // Slight per-layer shade so layer transitions stay visible
        // within a P/N leg without losing leg identity.
        const idx = layerIndex.get(hop.layerName) ?? 0;
        const shade = 1 - Math.min(0.35, idx * 0.08);
        color.multiplyScalar(shade);
      }
      // Fixed width regardless of hover: hover is color-only.
      // Visual only: hop.widthMm (electrical) is never mutated.
      const halfWidth = visualHalfWidthMm(
        hop.widthMm, hop.viaPour ? 'viaPour' : hop.kind,
      );
      const lift = 0.06 + legIdx * 0.012;
      const heightMm = layerYMm(hop.layerName)
        + (layerYMm(hop.layerName) >= 0 ? lift : -lift);
      let rangeColor = color;
      const planePoly = (hop.kind === 'pour' || hop.viaPour)
        ? planePolygonOf(hop.pourPolygon) : null;

      if (planePoly) {
        // Plane hop: translucent connected-pour fill at actual Z,
        // entry/exit rings at real attachments, NO chord/chevrons.
        // Hidden layer ghosts (muted baseColor) instead of skipping,
        // so an inner plane hop never silently breaks the route.
        const drawColor = layerVisible(hop.layerName)
          ? color : ghostedRouteColor(color);
        rangeColor = drawColor;
        const prevSame = planePolygonOf(leg.hops[hopIdx - 1]?.pourPolygon)
          === planePoly;
        const nextSame = planePolygonOf(leg.hops[hopIdx + 1]?.pourPolygon)
          === planePoly;
        let group = renderedPlaneFills.get(planePoly);
        if (group === undefined) {
          if (planeFill(planePoly, heightMm, drawColor)) {
            group = { legId: leg.id, hopIndex: hopIdx, members: [] };
            planeHopGroups.push(group);
          } else {
            group = null;
            planeFillDiagnostics.push(
              `plane fill on ${planePoly.layerName}: triangulation `
              + 'failed; pour hop keeps dashed ribbon',
            );
          }
          renderedPlaneFills.set(planePoly, group);
        }
        if (group) {
          group.members.push(hopIdx);
          if (!prevSame) {
            planeEndpointRing(hop.from.x, hop.from.y, heightMm, drawColor);
            recordPickSegment(leg.id, hopIdx,
              hop.from.x, hop.from.y, heightMm,
              hop.from.x, hop.from.y, heightMm);
          }
          if (!nextSame) {
            planeEndpointRing(hop.to.x, hop.to.y, heightMm, drawColor);
            recordPickSegment(leg.id, hopIdx,
              hop.to.x, hop.to.y, heightMm,
              hop.to.x, hop.to.y, heightMm);
          }
        } else {
          // Triangulation failed: ghosted dashed ribbon even on a
          // hidden layer (drawColor already muted), matching route.
          dashedRibbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y,
            halfWidth, heightMm, drawColor);
          recordPickSegment(leg.id, hopIdx,
            hop.from.x, hop.from.y, heightMm,
            hop.to.x, hop.to.y, heightMm);
        }
      } else if (hop.kind === 'via') {
        if (layerVisible(hop.layerName) || layerVisible(hop.toLayerName)) {
          const yA = layerYMm(hop.layerName);
          const yB = layerYMm(hop.toLayerName ?? hop.layerName);
          barrel(
            hop.from.x, hop.from.y,
            Math.max(yA, yB) + lift, Math.min(yA, yB) - lift,
            Math.max(halfWidth, 0.14), color,
          );
          recordPickSegment(
            leg.id, hopIdx,
            hop.from.x, hop.from.y, Math.max(yA, yB) + lift,
            hop.from.x, hop.from.y, Math.min(yA, yB) - lift,
          );
        }
      } else if (!layerVisible(hop.layerName)) {
        // Hidden layer: no geometry (and no pick segment) for this hop.
      } else if (hop.kind === 'pour' || hop.viaPour) {
        dashedRibbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
        recordPickSegment(leg.id, hopIdx, hop.from.x, hop.from.y, heightMm, hop.to.x, hop.to.y, heightMm);
      } else if (hop.kind === 'pad' || hop.kind === 'contact') {
        disc(hop.from.x, hop.from.y, Math.max(halfWidth, 0.2), heightMm, color);
        if (Math.hypot(hop.to.x - hop.from.x, hop.to.y - hop.from.y) > 1e-6) {
          ribbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
        }
        recordPickSegment(leg.id, hopIdx, hop.from.x, hop.from.y, heightMm, hop.to.x, hop.to.y, heightMm);
      } else {
        ribbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
        recordPickSegment(leg.id, hopIdx, hop.from.x, hop.from.y, heightMm, hop.to.x, hop.to.y, heightMm);
      }
      recordRange(leg.id, hopIdx, rangeStart, rangeColor);
    });
    // Endpoint rings in leg/layer color of first/last hop.
    const first = leg.hops[0];
    const last = leg.hops[leg.hops.length - 1];
    // Plane first/last hops already carry entry/exit rings.
    if (first && layerVisible(first.layerName)
      && !planePolygonOf(first.pourPolygon)) {
      const rangeStart = positions.length / 3;
      const c = new Color(leg.colorMode === 'leg'
        ? leg.color : copperPathLayerColor(first.layerName, opts.conductorLayers));
      const h = layerYMm(first.layerName);
      const ringH = h + (h >= 0 ? 0.09 : -0.09);
      ring(first.from.x, first.from.y, 0.42, ringH, c);
      recordPickSegment(leg.id, -1, first.from.x, first.from.y, ringH, first.from.x, first.from.y, ringH);
      recordRange(leg.id, -1, rangeStart, c);
    }
    if (last && layerVisible(last.toLayerName ?? last.layerName)
      && !planePolygonOf(last.pourPolygon)) {
      const rangeStart = positions.length / 3;
      const c = new Color(leg.colorMode === 'leg'
        ? leg.color : copperPathLayerColor(last.toLayerName ?? last.layerName, opts.conductorLayers));
      const h = layerYMm(last.toLayerName ?? last.layerName);
      const ringH = h + (h >= 0 ? 0.09 : -0.09);
      ring(last.to.x, last.to.y, 0.42, ringH, c);
      recordPickSegment(leg.id, -1, last.to.x, last.to.y, ringH, last.to.x, last.to.y, ringH);
      recordRange(leg.id, -1, rangeStart, c);
    }
  });

  // Sequential route legs (logical path / power tree): progress tint
  // cyan -> amber by leg order, warning tint overrides it, parallel
  // legs separate in Z only (exact XY registration preserved).
  const routeLegs = data.routeLegs ?? [];
  const progressColor = (legIdx: number): Color => {
    const t = routeLegs.length <= 1 ? 0 : legIdx / (routeLegs.length - 1);
    return new Color('#22d3ee').lerp(new Color('#fb923c'), t);
  };
  /** Segment tint: warning overrides fallback overrides progress.
   *  Endpoint rings reuse this for the first/last segment so a
   *  warning/fallback route never starts/ends in progress tint. */
  const routeSegmentColor = (
    leg: RouteOverlayLeg, seg: RouteOverlayLeg['segments'][number], legIdx: number,
  ): Color => (seg.tintOverride === 'warning' || leg.tintOverride === 'warning'
    ? new Color(ROUTE_OVERLAY_WARNING_COLOR)
    : seg.kind === 'fallback-chord'
      ? new Color(ROUTE_OVERLAY_FALLBACK_COLOR)
      : progressColor(legIdx));
  /** Open-rail fallback chord with exactly one known pin endpoint
   *  (seg.from xor seg.to): no chord can be drawn, so a marker ring
   *  at the known pin stands in for the step. */
  const isOpenRailSingle = (
    seg: RouteOverlayLeg['segments'][number],
  ): boolean => seg.kind === 'fallback-chord'
    && Boolean(seg.from) !== Boolean(seg.to);
  routeLegs.forEach((leg, legIdx) => {
    const renderedPlaneFills = new Map<
      CopperPourPolygon, CopperPathPlaneHopGroup | null
    >();
    leg.segments.forEach((seg, segPos) => {
      const rangeStart = positions.length / 3;
      const openRailSingle = isOpenRailSingle(seg);
      // Hidden-layer route segments render ghosted at their actual Z
      // (muted color stored as the range baseColor, so hover
      // brighten/dim preserves the muting) and stay pickable, so a
      // route through a hidden inner layer never silently breaks.
      // Component-hop arches are exempt: always visible (X-ray).
      // Single-net signal hops on hidden layers still skip (above).
      const hiddenLayer = seg.kind === 'component-hop' ? false
        : seg.kind === 'via'
          ? !layerVisible(seg.layerName ?? undefined)
            && !layerVisible(seg.toLayerName ?? seg.layerName ?? undefined)
          : !layerVisible(seg.layerName ?? undefined);
      const baseColor = openRailSingle
        ? new Color(ROUTE_OVERLAY_OPEN_RAIL_COLOR)
        : routeSegmentColor(leg, seg, legIdx);
      const color = hiddenLayer ? ghostedRouteColor(baseColor) : baseColor;
      const from = seg.from ?? seg.points[0] ?? null;
      const to = seg.to ?? seg.points[seg.points.length - 1] ?? null;
      // Visual only: seg.widthMm (electrical) is never mutated.
      const halfWidth = visualHalfWidthMm(
        seg.widthMm, seg.viaPour ? 'viaPour' : seg.kind,
      );
      const baseH = layerYMm(seg.layerName ?? undefined);
      const sign = baseH >= 0 ? 1 : -1;
      // Z-only parallel separation + small lift off the copper.
      const heightMm = baseH + sign * (0.06 + Math.abs(seg.zOffsetMm));
      if (openRailSingle) {
        const known = (seg.from ?? seg.to)!;
        ring(known.x, known.y, 0.42, heightMm, color);
        disc(known.x, known.y, 0.18, heightMm, color);
        // Endpoint-ring convention: pick segment + color range use
        // hopIndex -1, so picking selects the whole leg/step and
        // whole-leg (step) hover brightens the marker.
        recordPickSegment(
          leg.legId, -1, known.x, known.y, heightMm, known.x, known.y, heightMm,
        );
        recordRange(leg.legId, -1, rangeStart, color);
        return;
      }
      if (from && to) {
        if (seg.kind === 'via') {
          const yA = layerYMm(seg.layerName ?? undefined);
          const yB = layerYMm(seg.toLayerName ?? seg.layerName ?? undefined);
          barrel(from.x, from.y,
            Math.max(yA, yB) + 0.06 + Math.abs(seg.zOffsetMm),
            Math.min(yA, yB) - 0.06 - Math.abs(seg.zOffsetMm),
            Math.max(halfWidth, 0.14), color);
          recordPickSegment(
            leg.legId, seg.segmentIndex,
            from.x, from.y, Math.max(yA, yB) + 0.06 + Math.abs(seg.zOffsetMm),
            from.x, from.y, Math.min(yA, yB) - 0.06 - Math.abs(seg.zOffsetMm),
          );
        } else if (seg.kind === 'component-hop') {
          const side = (leg.side ?? '').toUpperCase();
          const sideSign: 1 | -1 = side === 'BOTTOM' || side === 'BOT' ? -1 : 1;
          const archBase = sideSign > 0 ? halfMm : -halfMm;
          componentArch(from.x, from.y, to.x, to.y, archBase, sideSign,
            leg.bodyHeightMm, Math.max(halfWidth, 0.09), color);
          // Sample the arch centreline (same lift curve as
          // componentArch) so the fallback follows the drawn arc,
          // not the pin-to-pin chord under the component body.
          const liftMm = leg.bodyHeightMm !== null && leg.bodyHeightMm > 0
            ? Math.min(6, Math.max(0.5, leg.bodyHeightMm)) : 0.9;
          const archPt = (t: number) => ({
            x: from.x + (to.x - from.x) * t,
            y: from.y + (to.y - from.y) * t,
            h: archBase + sideSign * (0.12 + Math.sin(Math.PI * t) * liftMm),
          });
          const ARCH_PICK_STEPS = 6;
          for (let i = 0; i < ARCH_PICK_STEPS; i++) {
            const a = archPt(i / ARCH_PICK_STEPS);
            const b = archPt((i + 1) / ARCH_PICK_STEPS);
            recordPickSegment(leg.legId, seg.segmentIndex, a.x, a.y, a.h, b.x, b.y, b.h);
          }
        } else if (seg.kind === 'pour' && planePolygonOf(seg.pourPolygon)) {
          // Plane hop: fill connected pour once per leg, entry/exit
          // rings at real attachments, no chord/chevrons. Hidden
          // layer already ghosted via `color` baseColor above.
          const planePoly = planePolygonOf(seg.pourPolygon)!;
          const prevSame = planePolygonOf(
            leg.segments[segPos - 1]?.pourPolygon,
          ) === planePoly;
          const nextSame = planePolygonOf(
            leg.segments[segPos + 1]?.pourPolygon,
          ) === planePoly;
          let group = renderedPlaneFills.get(planePoly);
          if (group === undefined) {
            if (planeFill(planePoly, heightMm, color)) {
              group = {
                legId: leg.legId, hopIndex: seg.segmentIndex, members: [],
              };
              planeHopGroups.push(group);
            } else {
              group = null;
              planeFillDiagnostics.push(
                `plane fill on ${planePoly.layerName}: triangulation `
                + 'failed; pour segment keeps dashed ribbon',
              );
            }
            renderedPlaneFills.set(planePoly, group);
          }
          if (group) {
            group.members.push(seg.segmentIndex);
            if (!prevSame) {
              planeEndpointRing(from.x, from.y, heightMm, color);
              recordPickSegment(leg.legId, seg.segmentIndex,
                from.x, from.y, heightMm, from.x, from.y, heightMm);
            }
            if (!nextSame) {
              planeEndpointRing(to.x, to.y, heightMm, color);
              recordPickSegment(leg.legId, seg.segmentIndex,
                to.x, to.y, heightMm, to.x, to.y, heightMm);
            }
          } else {
            dashedRibbon(from.x, from.y, to.x, to.y,
              halfWidth, heightMm, color, 'pour');
            recordPickSegment(leg.legId, seg.segmentIndex,
              from.x, from.y, heightMm, to.x, to.y, heightMm);
          }
        } else if (seg.kind === 'pour') {
          dashedRibbon(from.x, from.y, to.x, to.y, halfWidth, heightMm, color, 'pour');
          segmentChevrons(from.x, from.y, to.x, to.y, halfWidth, heightMm, color);
          recordPickSegment(leg.legId, seg.segmentIndex, from.x, from.y, heightMm, to.x, to.y, heightMm);
        } else if (seg.kind === 'fallback-chord') {
          dashedRibbon(from.x, from.y, to.x, to.y,
            Math.max(halfWidth, 0.08), heightMm, color, 'fallback');
          segmentChevrons(from.x, from.y, to.x, to.y, halfWidth, heightMm, color);
          recordPickSegment(leg.legId, seg.segmentIndex, from.x, from.y, heightMm, to.x, to.y, heightMm);
        } else {
          ribbon(from.x, from.y, to.x, to.y, halfWidth, heightMm, color);
          segmentChevrons(from.x, from.y, to.x, to.y, halfWidth, heightMm, color);
          recordPickSegment(leg.legId, seg.segmentIndex, from.x, from.y, heightMm, to.x, to.y, heightMm);
        }
      }
      recordRange(leg.legId, seg.segmentIndex, rangeStart, color);
    });
  });
  // Route endpoint rings (first segment start, last segment end).
  // Open-rail single-endpoint segments already carry their marker
  // ring, so no duplicate endpoint ring is emitted for them.
  if (routeLegs.length > 0) {
    const firstLeg = routeLegs[0];
    const lastLeg = routeLegs[routeLegs.length - 1];
    const firstSeg = firstLeg.segments[0];
    const lastSeg = lastLeg.segments[lastLeg.segments.length - 1];
    if (firstSeg?.from && !isOpenRailSingle(firstSeg)
      && !planePolygonOf(firstSeg.pourPolygon)) {
      const rangeStart = positions.length / 3;
      const base = routeSegmentColor(firstLeg, firstSeg, 0);
      const c = layerVisible(firstSeg.layerName ?? undefined)
        || firstSeg.kind === 'component-hop' ? base : ghostedRouteColor(base);
      const h = layerYMm(firstSeg.layerName ?? undefined);
      const ringH = h + (h >= 0 ? 1 : -1) * (0.09 + Math.abs(firstSeg.zOffsetMm));
      ring(firstSeg.from.x, firstSeg.from.y, 0.42, ringH, c);
      recordPickSegment(firstLeg.legId, -1, firstSeg.from.x, firstSeg.from.y, ringH, firstSeg.from.x, firstSeg.from.y, ringH);
      recordRange(firstLeg.legId, -1, rangeStart, c);
    }
    if (lastSeg?.to && !isOpenRailSingle(lastSeg)
      && !planePolygonOf(lastSeg.pourPolygon)) {
      const rangeStart = positions.length / 3;
      const base = routeSegmentColor(lastLeg, lastSeg, routeLegs.length - 1);
      const endLayer = lastSeg.toLayerName ?? lastSeg.layerName ?? undefined;
      const c = layerVisible(endLayer)
        || lastSeg.kind === 'component-hop' ? base : ghostedRouteColor(base);
      const h = layerYMm(endLayer);
      const ringH = h + (h >= 0 ? 1 : -1) * (0.09 + Math.abs(lastSeg.zOffsetMm));
      ring(lastSeg.to.x, lastSeg.to.y, 0.42, ringH, c);
      recordPickSegment(lastLeg.legId, -1, lastSeg.to.x, lastSeg.to.y, ringH, lastSeg.to.x, lastSeg.to.y, ringH);
      recordRange(lastLeg.legId, -1, rangeStart, c);
    }
  }

  if (indices.length === 0 && fillIndices.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex([...indices, ...fillIndices]);
  const depthTest = (opts.depthMode ?? data.depthMode) === 'occluded';
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    side: DoubleSide,
    depthWrite: false,
    depthTest,
    toneMapped: false,
  });
  // Plane fill: separate translucent material group (~0.25 opacity,
  // depthWrite off) so the plane reads as distributed copper under
  // the opaque entry/exit rings and barrels. No fill = single
  // material, exactly as before.
  let meshMaterial: MeshBasicMaterial | MeshBasicMaterial[] = material;
  if (fillIndices.length > 0) {
    geometry.addGroup(0, indices.length, 0);
    geometry.addGroup(indices.length, fillIndices.length, 1);
    meshMaterial = [material, new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: PLANE_FILL_OPACITY,
      side: DoubleSide,
      depthWrite: false,
      depthTest,
      toneMapped: false,
    })];
  }
  // Picking invariant: ranges are monotonic and partition the vertex
  // buffer with no gaps/overlaps, and every triangle's vertices lie
  // in one range (geometry is emitted strictly inside recordRange
  // scopes). O(ranges) dev check; the unit suite asserts it fully.
  if (import.meta.env?.DEV) {
    let expected = 0;
    let ok = true;
    for (const range of colorRanges) {
      if (range.start !== expected || range.count <= 0) { ok = false; break; }
      expected += range.count;
    }
    if (expected !== positions.length / 3) ok = false;
    if (!ok) {
      console.error(
        'CopperPathOverlay: color ranges do not partition the vertex buffer',
        { ranges: colorRanges.length, vertices: positions.length / 3 },
      );
    }
  }
  const mesh = new Mesh(geometry, meshMaterial);
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  mesh.userData[COLOR_RANGES_KEY] = colorRanges;
  mesh.userData[PICK_SEGMENTS_KEY] = pickSegments;
  mesh.userData[PLANE_HOP_GROUPS_KEY] = planeHopGroups;
  mesh.userData[PLANE_FILL_DIAGNOSTICS_KEY] = planeFillDiagnostics;
  if (fillIndices.length > 0) {
    mesh.userData[PLANE_FILL_FACE_START_KEY] = indices.length / 3;
  }
  applyCopperPathOverlayHover(mesh, data.hovered);
  return mesh;
}
