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
  Scene,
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

/**
 * Camera-synced 3D overlay for pin-to-pin copper paths (Milestone 4).
 * Hops come straight from PinToPinMetrics (worker query results), so
 * what is drawn is exactly the solver's shortest path — trace ribbons
 * at hop width, via barrels between span layers, dashed pour hops.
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

export interface CopperPathOverlayProps {
  visible: boolean;
  data: CopperPathOverlayData | null;
  boardBounds: WorldBounds | null;
  boardThicknessMm?: number | null;
  conductorLayers: readonly string[];
  layerSides?: Record<string, string>;
  viewerLayers?: readonly CopperIslandOverlayLayerState[];
  getCameraPose: () => { position: [number, number, number]; target: [number, number, number] } | null;
}

export function CopperPathOverlay({
  visible,
  data,
  boardBounds,
  boardThicknessMm,
  conductorLayers,
  layerSides,
  viewerLayers,
  getCameraPose,
}: CopperPathOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rootRef = useRef<Group | null>(null);
  const meshRef = useRef<Mesh | null>(null);
  const occluderRef = useRef<Mesh | null>(null);
  const geometryVersionRef = useRef(0);
  const dataRef = useRef(data);
  dataRef.current = data;
  const getCameraPoseRef = useRef(getCameraPose);
  getCameraPoseRef.current = getCameraPose;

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

  useEffect(() => {
    if (!show) return;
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
      occluderRef.current = null;
    };
  }, [show]);

  // Geometry: rebuilt only when the path legs or layer state change.
  // Hover and depth-mode changes are handled by the color/material
  // effects below and must never reach this effect — the panel keeps
  // `legs` referentially stable across hover/depth updates.
  useEffect(() => {
    const root = rootRef.current;
    const current = dataRef.current;
    if (!show || !root || !current || (!legs && !routeLegs)) return;
    const mesh = buildCopperPathOverlayMesh(current, {
      boardThicknessMm: boardThicknessMm ?? 1.6,
      conductorLayers,
      layerSides: layerSides ?? {},
      viewerLayers: viewerLayers ?? [],
    });
    meshRef.current = mesh;
    if (mesh) root.add(mesh);
    geometryVersionRef.current += 1;
    return () => {
      if (mesh) {
        root.remove(mesh);
        disposeMesh(mesh);
      }
      if (meshRef.current === mesh) meshRef.current = null;
      geometryVersionRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, legs, routeLegs, boardThicknessMm, conductorKey, viewerLayersKey]);

  // Hover: vertex-color rewrite only, no geometry rebuild.
  useEffect(() => {
    if (!show || !meshRef.current) return;
    if (applyCopperPathOverlayHover(meshRef.current, hovered)) {
      geometryVersionRef.current += 1;
    }
  }, [show, legs, routeLegs, hovered]);

  // Depth mode: material flag + board-slab occluder, no path rebuild.
  useEffect(() => {
    const root = rootRef.current;
    if (!show || !root) return;
    if (meshRef.current) applyCopperPathOverlayDepthMode(meshRef.current, depthMode);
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
  }, [show, legs, routeLegs, depthMode, boardBoundsKey, boardThicknessMm]);

  if (!show || !data) return null;
  return (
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
      data-route-legs={(data.routeLegs ?? []).length}
      data-overlay-kind={data.route ? 'route' : 'copper-path'}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} data-testid="copper-path-canvas" className="block h-full w-full" />
    </div>
  );
}

function disposeMesh(mesh: Mesh): void {
  mesh.geometry.dispose();
  const mat = mesh.material;
  if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
  else mat.dispose();
}

function disposeGroup(group: Group): void {
  group.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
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
  for (const range of ranges) {
    const legHovered = hovered?.legId === range.legId;
    const isHovered = legHovered && (hovered!.hopIndex === null
      || hovered!.hopIndex === range.hopIndex);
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

/** Switch X-ray/Occluded on a built mesh (material only). */
export function applyCopperPathOverlayDepthMode(
  mesh: Mesh,
  depthMode: CopperPathOverlayDepthMode,
): void {
  const mat = mesh.material as MeshBasicMaterial;
  mat.depthTest = depthMode === 'occluded';
  mat.depthWrite = false;
  mat.needsUpdate = true;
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
  const colorRanges: CopperPathOverlayColorRange[] = [];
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
    let dashMm = pattern === 'pour' ? Math.max(0.4, halfWidthMm * 3) : 0.9;
    let gapMm = pattern === 'pour' ? dashMm * 0.7 : 1.15;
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
    const size = Math.max(0.32, halfWidthMm * 2.2);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      chevron(ax + dx * t, ay + dy * t, ux, uy, size, heightMm, c);
    }
  };
  /**
   * Component-internal hop: dashed arch from entry pin to exit pin,
   * lifted toward the component body side (+Y TOP, -Y BOTTOM) by body
   * height when known (modest fixed lift otherwise), with a marker
   * ring at the apex and a direction chevron. Logical assumption,
   * never drawn as flat copper.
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
    const pt = (t: number) => ({
      x: ax + (bx - ax) * t,
      y: ay + (by - ay) * t,
      h: baseHeightMm + sideSign * (0.12 + Math.sin(Math.PI * t) * liftMm),
    });
    for (let i = 0; i < steps; i += 2) {
      const a = pt(i / steps);
      const b = pt(Math.min(1, (i + 1) / steps));
      // Ribbon in XY at mean height; short dashes approximate the arc.
      ribbon(a.x, a.y, b.x, b.y, halfWidthMm, (a.h + b.h) / 2, c);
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

  data.legs.forEach((leg, legIdx) => {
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
      const halfWidth = Math.max((hop.widthMm || 0) * 1.7, 0.16) / 2;
      const lift = 0.06 + legIdx * 0.012;
      const heightMm = layerYMm(hop.layerName)
        + (layerYMm(hop.layerName) >= 0 ? lift : -lift);

      if (hop.kind === 'via') {
        if (layerVisible(hop.layerName) || layerVisible(hop.toLayerName)) {
          const yA = layerYMm(hop.layerName);
          const yB = layerYMm(hop.toLayerName ?? hop.layerName);
          barrel(
            hop.from.x, hop.from.y,
            Math.max(yA, yB) + lift, Math.min(yA, yB) - lift,
            Math.max(halfWidth, 0.14), color,
          );
        }
      } else if (!layerVisible(hop.layerName)) {
        // Hidden layer: no geometry for this hop.
      } else if (hop.kind === 'pour' || hop.viaPour) {
        dashedRibbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
      } else if (hop.kind === 'pad' || hop.kind === 'contact') {
        disc(hop.from.x, hop.from.y, Math.max(halfWidth, 0.2), heightMm, color);
        if (Math.hypot(hop.to.x - hop.from.x, hop.to.y - hop.from.y) > 1e-6) {
          ribbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
        }
      } else {
        ribbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
      }
      recordRange(leg.id, hopIdx, rangeStart, color);
    });
    // Endpoint rings in leg/layer color of first/last hop.
    const first = leg.hops[0];
    const last = leg.hops[leg.hops.length - 1];
    if (first && layerVisible(first.layerName)) {
      const rangeStart = positions.length / 3;
      const c = new Color(leg.colorMode === 'leg'
        ? leg.color : copperPathLayerColor(first.layerName, opts.conductorLayers));
      const h = layerYMm(first.layerName);
      ring(first.from.x, first.from.y, 0.42, h + (h >= 0 ? 0.09 : -0.09), c);
      recordRange(leg.id, -1, rangeStart, c);
    }
    if (last && layerVisible(last.toLayerName ?? last.layerName)) {
      const rangeStart = positions.length / 3;
      const c = new Color(leg.colorMode === 'leg'
        ? leg.color : copperPathLayerColor(last.toLayerName ?? last.layerName, opts.conductorLayers));
      const h = layerYMm(last.toLayerName ?? last.layerName);
      ring(last.to.x, last.to.y, 0.42, h + (h >= 0 ? 0.09 : -0.09), c);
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
  routeLegs.forEach((leg, legIdx) => {
    leg.segments.forEach((seg) => {
      const rangeStart = positions.length / 3;
      const color = routeSegmentColor(leg, seg, legIdx);
      const from = seg.from ?? seg.points[0] ?? null;
      const to = seg.to ?? seg.points[seg.points.length - 1] ?? null;
      if (from && to) {
        const halfWidth = Math.max((seg.widthMm || 0) * 1.7, 0.16) / 2;
        const baseH = layerYMm(seg.layerName ?? undefined);
        const sign = baseH >= 0 ? 1 : -1;
        // Z-only parallel separation + small lift off the copper.
        const heightMm = baseH + sign * (0.06 + Math.abs(seg.zOffsetMm));
        if (seg.kind === 'via') {
          if (layerVisible(seg.layerName ?? undefined)
            || layerVisible(seg.toLayerName ?? undefined)) {
            const yA = layerYMm(seg.layerName ?? undefined);
            const yB = layerYMm(seg.toLayerName ?? seg.layerName ?? undefined);
            barrel(from.x, from.y,
              Math.max(yA, yB) + 0.06 + Math.abs(seg.zOffsetMm),
              Math.min(yA, yB) - 0.06 - Math.abs(seg.zOffsetMm),
              Math.max(halfWidth, 0.14), color);
          }
        } else if (seg.kind === 'component-hop') {
          const side = (leg.side ?? '').toUpperCase();
          const sideSign: 1 | -1 = side === 'BOTTOM' || side === 'BOT' ? -1 : 1;
          const archBase = sideSign > 0 ? halfMm : -halfMm;
          componentArch(from.x, from.y, to.x, to.y, archBase, sideSign,
            leg.bodyHeightMm, Math.max(halfWidth, 0.09), color);
        } else if (!layerVisible(seg.layerName ?? undefined)) {
          // Hidden layer: no geometry for this segment.
        } else if (seg.kind === 'pour') {
          dashedRibbon(from.x, from.y, to.x, to.y, halfWidth, heightMm, color, 'pour');
          segmentChevrons(from.x, from.y, to.x, to.y, halfWidth, heightMm, color);
        } else if (seg.kind === 'fallback-chord') {
          dashedRibbon(from.x, from.y, to.x, to.y,
            Math.max(halfWidth, 0.08), heightMm, color, 'fallback');
          segmentChevrons(from.x, from.y, to.x, to.y, halfWidth, heightMm, color);
        } else {
          ribbon(from.x, from.y, to.x, to.y, halfWidth, heightMm, color);
          segmentChevrons(from.x, from.y, to.x, to.y, halfWidth, heightMm, color);
        }
      }
      recordRange(leg.legId, seg.segmentIndex, rangeStart, color);
    });
  });
  // Route endpoint rings (first segment start, last segment end).
  if (routeLegs.length > 0) {
    const firstLeg = routeLegs[0];
    const lastLeg = routeLegs[routeLegs.length - 1];
    const firstSeg = firstLeg.segments[0];
    const lastSeg = lastLeg.segments[lastLeg.segments.length - 1];
    if (firstSeg?.from) {
      const rangeStart = positions.length / 3;
      const c = routeSegmentColor(firstLeg, firstSeg, 0);
      const h = layerYMm(firstSeg.layerName ?? undefined);
      ring(firstSeg.from.x, firstSeg.from.y, 0.42, h + (h >= 0 ? 1 : -1) * (0.09 + Math.abs(firstSeg.zOffsetMm)), c);
      recordRange(firstLeg.legId, -1, rangeStart, c);
    }
    if (lastSeg?.to) {
      const rangeStart = positions.length / 3;
      const c = routeSegmentColor(lastLeg, lastSeg, routeLegs.length - 1);
      const h = layerYMm(lastSeg.toLayerName ?? lastSeg.layerName ?? undefined);
      ring(lastSeg.to.x, lastSeg.to.y, 0.42, h + (h >= 0 ? 1 : -1) * (0.09 + Math.abs(lastSeg.zOffsetMm)), c);
      recordRange(lastLeg.legId, -1, rangeStart, c);
    }
  }

  if (indices.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    side: DoubleSide,
    depthWrite: false,
    depthTest: (opts.depthMode ?? data.depthMode) === 'occluded',
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  mesh.userData[COLOR_RANGES_KEY] = colorRanges;
  applyCopperPathOverlayHover(mesh, data.hovered);
  return mesh;
}
