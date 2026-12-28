import { useEffect, useRef } from 'react';
import {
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
 * in the panel widens and brightens that hop/leg and dims the rest.
 * Same idle-skip render loop and disposal contract as
 * CopperIslandOverlay: no GPU redraw while pose/size/geometry are
 * unchanged, renderer+mesh disposed on toggle-off / board change /
 * unmount.
 */

export const COPPER_PATH_OVERLAY_HOP_CAP = 6000;

export type CopperPathOverlayColorMode = 'layer' | 'leg';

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
  hovered: CopperPathOverlayHover | null;
  totalHops: number;
  renderedHops: number;
  truncated: boolean;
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
  const geometryVersionRef = useRef(0);
  const getCameraPoseRef = useRef(getCameraPose);
  getCameraPoseRef.current = getCameraPose;

  const show = visible && Boolean(data) && Boolean(boardBounds);
  const conductorKey = conductorLayers.join('|');
  const viewerLayersKey = (viewerLayers ?? [])
    .map((l) => `${l.id}:${l.visible ? 1 : 0}`)
    .join('|');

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
    };
  }, [show]);

  useEffect(() => {
    const root = rootRef.current;
    if (!show || !root || !data) return;
    disposeGroup(root);
    const mesh = buildCopperPathOverlayMesh(data, {
      boardThicknessMm: boardThicknessMm ?? 1.6,
      conductorLayers,
      layerSides: layerSides ?? {},
      viewerLayers: viewerLayers ?? [],
    });
    if (mesh) root.add(mesh);
    geometryVersionRef.current += 1;
    return () => {
      disposeGroup(root);
      geometryVersionRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, data, boardThicknessMm, conductorKey, viewerLayersKey]);

  if (!show || !data) return null;
  return (
    <div
      ref={containerRef}
      data-testid="copper-path-overlay"
      data-legs={data.legs.map((l) => l.id).join(',')}
      data-net-names={data.legs.map((l) => l.netName).join(',')}
      data-total-hops={data.totalHops}
      data-rendered-hops={data.renderedHops}
      data-truncated={data.truncated ? 'true' : 'false'}
      data-hovered={data.hovered
        ? `${data.hovered.legId}:${data.hovered.hopIndex ?? 'leg'}`
        : ''}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} data-testid="copper-path-canvas" className="block h-full w-full" />
    </div>
  );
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
  /** Dashed ribbon for pour hops (estimated straight-line traversal). */
  const dashedRibbon = (
    ax: number, ay: number, bx: number, by: number,
    halfWidthMm: number, heightMm: number, c: Color,
  ) => {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-9) { disc(ax, ay, halfWidthMm, heightMm, c, 10); return; }
    const dash = Math.max(0.35, halfWidthMm * 3);
    const steps = Math.min(200, Math.ceil(len / dash));
    for (let i = 0; i < steps; i += 2) {
      const t0 = i / steps;
      const t1 = Math.min(1, (i + 1) / steps);
      ribbon(
        ax + (bx - ax) * t0, ay + (by - ay) * t0,
        ax + (bx - ax) * t1, ay + (by - ay) * t1,
        halfWidthMm, heightMm, c,
      );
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

  const hovered = data.hovered;
  data.legs.forEach((leg, legIdx) => {
    const legHovered = hovered?.legId === leg.id;
    leg.hops.forEach((hop, hopIdx) => {
      const isHovered = legHovered
        && (hovered!.hopIndex === null || hovered!.hopIndex === hopIdx);
      const dimmed = Boolean(hovered) && !isHovered;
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
      if (isHovered) color.lerp(new Color('#ffffff'), 0.45);
      else if (dimmed) color.multiplyScalar(0.32);
      const widthScale = isHovered ? 2.6 : 1.7;
      const halfWidth = Math.max((hop.widthMm || 0) * widthScale, isHovered ? 0.3 : 0.16) / 2;
      const lift = 0.06 + legIdx * 0.012;
      const heightMm = layerYMm(hop.layerName)
        + (layerYMm(hop.layerName) >= 0 ? lift : -lift);

      if (hop.kind === 'via') {
        if (!layerVisible(hop.layerName) && !layerVisible(hop.toLayerName)) return;
        const yA = layerYMm(hop.layerName);
        const yB = layerYMm(hop.toLayerName ?? hop.layerName);
        barrel(
          hop.from.x, hop.from.y,
          Math.max(yA, yB) + lift, Math.min(yA, yB) - lift,
          Math.max(halfWidth, 0.14), color,
        );
        return;
      }
      if (!layerVisible(hop.layerName)) return;
      if (hop.kind === 'pour' || hop.viaPour) {
        dashedRibbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
      } else if (hop.kind === 'pad' || hop.kind === 'contact') {
        disc(hop.from.x, hop.from.y, Math.max(halfWidth, 0.2), heightMm, color);
        if (Math.hypot(hop.to.x - hop.from.x, hop.to.y - hop.from.y) > 1e-6) {
          ribbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
        }
      } else {
        ribbon(hop.from.x, hop.from.y, hop.to.x, hop.to.y, halfWidth, heightMm, color);
      }
    });
    // Endpoint rings in leg/layer color of first/last hop.
    const first = leg.hops[0];
    const last = leg.hops[leg.hops.length - 1];
    if (first && layerVisible(first.layerName)) {
      const c = new Color(leg.colorMode === 'leg'
        ? leg.color : copperPathLayerColor(first.layerName, opts.conductorLayers));
      const h = layerYMm(first.layerName);
      ring(first.from.x, first.from.y, 0.42, h + (h >= 0 ? 0.09 : -0.09), c);
    }
    if (last && layerVisible(last.toLayerName ?? last.layerName)) {
      const c = new Color(leg.colorMode === 'leg'
        ? leg.color : copperPathLayerColor(last.toLayerName ?? last.layerName, opts.conductorLayers));
      const h = layerYMm(last.toLayerName ?? last.layerName);
      ring(last.to.x, last.to.y, 0.42, h + (h >= 0 ? 0.09 : -0.09), c);
    }
  });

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
    depthTest: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 11;
  return mesh;
}
