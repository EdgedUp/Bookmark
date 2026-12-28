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
  ShapeUtils,
  Vector2,
  WebGLRenderer,
} from 'three';
import type { WorldBounds } from '@boardui/viewer';
import type {
  CopperIslandOverlayData,
  CopperIslandOverlayPrimitive,
} from './connectivity';
import { getRealDevicePixelRatio } from '../../utils/pixelRatioCap';
import { VIEWER_CAMERA_FOV_DEG } from '../../core/cameraNavigation';

/**
 * Identity of everything that can change the overlay frame: camera
 * pose, canvas CSS size, pixel ratio, and geometry version. The rAF
 * loop still polls the pose each frame (cheap), but skips the GPU
 * render while this key is unchanged, so an idle overlay costs no
 * redraws. Exported for unit tests.
 */
export function copperIslandOverlayRenderKey(
  pose: { position: readonly number[]; target: readonly number[] },
  widthPx: number,
  heightPx: number,
  pixelRatio: number,
  geometryVersion: number,
): string {
  return [
    geometryVersion, widthPx, heightPx, pixelRatio,
    ...pose.position, ...pose.target,
  ].join('|');
}

export interface CopperIslandOverlayLayerState {
  id: string;
  name: string;
  visible: boolean;
}

export interface CopperIslandOverlayProps {
  visible: boolean;
  data: CopperIslandOverlayData | null;
  boardBounds: WorldBounds | null;
  boardThicknessMm?: number | null;
  /** Conductor layers in stackup order (top first) for Z placement. */
  conductorLayers: readonly string[];
  layerSides?: Record<string, string>;
  /** Viewer layer visibility; primitives on hidden layers are skipped. */
  viewerLayers?: readonly CopperIslandOverlayLayerState[];
  getCameraPose: () => { position: [number, number, number]; target: [number, number, number] } | null;
}

/**
 * Color overlay for a multi-island net: every rendered trace / pad /
 * polygon / hole marker is drawn from parsed geometry coordinates in
 * its island's color, on a transparent canvas locked to the board
 * viewer's camera (same pattern as Rework3DOverlay). No viewer element
 * ids are assumed. The mesh/renderer are disposed on toggle-off, net
 * or board change (data identity), and unmount.
 */
export function CopperIslandOverlay({
  visible,
  data,
  boardBounds,
  boardThicknessMm,
  conductorLayers,
  layerSides,
  viewerLayers,
  getCameraPose,
}: CopperIslandOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rootRef = useRef<Group | null>(null);
  // Bumped on every geometry rebuild so the render loop redraws even
  // when the camera pose and canvas size are unchanged.
  const geometryVersionRef = useRef(0);
  const getCameraPoseRef = useRef(getCameraPose);
  getCameraPoseRef.current = getCameraPose;

  const show = visible && Boolean(data) && Boolean(boardBounds);
  const conductorKey = conductorLayers.join('|');
  const viewerLayersKey = (viewerLayers ?? [])
    .map((l) => `${l.id}:${l.visible ? 1 : 0}`)
    .join('|');

  // Renderer + camera-sync loop. Recreated only when shown/hidden;
  // geometry rebuilds separately below so layer toggles do not churn
  // WebGL contexts.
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
        // Enables screenshot/pixel assertions and composited captures.
        preserveDrawingBuffer: true,
      });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(getRealDevicePixelRatio(), 2));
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
        const pixelRatio = Math.min(getRealDevicePixelRatio(), 2);
        const renderKey = copperIslandOverlayRenderKey(
          pose, w, h, pixelRatio, geometryVersionRef.current,
        );
        // Idle frame: pose, size, pixel ratio and geometry all
        // unchanged since the last render (preserveDrawingBuffer
        // keeps the frame), so skip the GPU redraw entirely.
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

  // Geometry rebuild on data / layer-visibility / stackup change.
  useEffect(() => {
    const root = rootRef.current;
    if (!show || !root || !data) return;
    disposeGroup(root);
    const mesh = buildOverlayMesh(data, {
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
      data-testid="copper-island-overlay"
      data-net-name={data.netName}
      data-total-islands={data.totalIslands}
      data-rendered-islands={data.renderedIslands}
      data-rendered-features={data.renderedFeatures}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} data-testid="copper-island-canvas" className="block h-full w-full" />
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

interface BuildOptions {
  boardThicknessMm: number;
  conductorLayers: readonly string[];
  layerSides: Record<string, string>;
  viewerLayers: readonly CopperIslandOverlayLayerState[];
}

export function buildOverlayMesh(data: CopperIslandOverlayData, opts: BuildOptions): Mesh | null {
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

  // Layer visibility: a primitive is hidden only when at least one of
  // its layers maps to a viewer layer and every mapped layer is hidden.
  // Unmapped/unknown layers stay visible (never guess a mapping).
  const viewerByKey = new Map<string, boolean>();
  for (const l of opts.viewerLayers) {
    viewerByKey.set(l.name.trim().toLowerCase(), l.visible);
    viewerByKey.set(l.id.trim().toLowerCase(), l.visible);
    const tail = l.id.split('/').pop()?.trim().toLowerCase();
    if (tail && !viewerByKey.has(tail)) viewerByKey.set(tail, l.visible);
  }
  const primitiveVisible = (p: CopperIslandOverlayPrimitive): boolean => {
    if (opts.viewerLayers.length === 0 || p.layers.length === 0) return true;
    let mapped = false;
    for (const layer of p.layers) {
      const vis = viewerByKey.get(layer.trim().toLowerCase());
      if (vis !== undefined) {
        mapped = true;
        if (vis) return true;
      }
    }
    return !mapped;
  };

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const colorCache = new Map<string, Color>();
  const colorOf = (hex: string): Color => {
    let c = colorCache.get(hex);
    if (!c) {
      c = new Color(hex);
      colorCache.set(hex, c);
    }
    return c;
  };
  // Board mm -> world m: x right, y up on board = -z, layer height = +y.
  const vertex = (xMm: number, yMm: number, heightMm: number, hex: string): number => {
    positions.push(xMm / 1000, heightMm / 1000, -yMm / 1000);
    const c = colorOf(hex);
    colors.push(c.r, c.g, c.b);
    return positions.length / 3 - 1;
  };
  const tri = (a: number, b: number, c: number) => {
    indices.push(a, b, c);
  };
  const quad = (a: number, b: number, c: number, d: number) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const disc = (
    cx: number, cy: number, rx: number, ry: number, heightMm: number,
    hex: string, rotationDeg = 0, segments = 16,
  ) => {
    const rot = (rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const center = vertex(cx, cy, heightMm, hex);
    const ring: number[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const dx = Math.cos(a) * rx;
      const dy = Math.sin(a) * ry;
      ring.push(vertex(cx + dx * cos - dy * sin, cy + dx * sin + dy * cos, heightMm, hex));
    }
    for (let i = 0; i < segments; i++) tri(center, ring[i], ring[(i + 1) % segments]);
  };
  const ringMarker = (
    cx: number, cy: number, rOuter: number, heightMm: number, hex: string,
  ) => {
    const segments = 20;
    const rInner = rOuter * 0.52;
    const outer: number[] = [];
    const inner: number[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      outer.push(vertex(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter, heightMm, hex));
      inner.push(vertex(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner, heightMm, hex));
    }
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      quad(outer[i], outer[j], inner[j], inner[i]);
    }
    disc(cx, cy, rInner * 0.45, rInner * 0.45, heightMm, hex, 0, 10);
  };
  const ribbon = (
    points: Array<{ x: number; y: number }>, halfWidthMm: number,
    heightMm: number, hex: string, closed = false,
  ) => {
    if (points.length < 2) return;
    const pts = closed ? [...points, points[0]] : points;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-9) continue;
      const nx = (-dy / len) * halfWidthMm;
      const ny = (dx / len) * halfWidthMm;
      quad(
        vertex(a.x + nx, a.y + ny, heightMm, hex),
        vertex(a.x - nx, a.y - ny, heightMm, hex),
        vertex(b.x - nx, b.y - ny, heightMm, hex),
        vertex(b.x + nx, b.y + ny, heightMm, hex),
      );
    }
    if (!closed) {
      disc(pts[0].x, pts[0].y, halfWidthMm, halfWidthMm, heightMm, hex, 0, 10);
      const last = pts[pts.length - 1];
      disc(last.x, last.y, halfWidthMm, halfWidthMm, heightMm, hex, 0, 10);
    }
  };

  // Deterministic transparency draw order: the merged geometry uses
  // depthWrite:false, so overlapping islands/layers blend in index
  // order. Emit bottom layers first, then island index, then feature
  // kind (pours under traces under pads under hole markers) so the
  // result is stable and top copper visually wins from above.
  const typeOrder: Record<CopperIslandOverlayPrimitive['type'], number> = {
    polygon: 0, trace: 1, pad: 2, hole: 3,
  };
  const jobs: Array<{ p: CopperIslandOverlayPrimitive; heightMm: number }> = [];
  for (const p of data.primitives) {
    if (!primitiveVisible(p)) continue;
    // Span features (via pads/holes) mark both span ends; single-layer
    // features draw once. Slight per-island lift avoids z-fighting
    // between islands sharing a layer.
    const heights = new Set<number>();
    if (p.layers.length === 0) heights.add(halfMm);
    else {
      heights.add(layerYMm(p.layers[0]));
      if (p.layers.length > 1) heights.add(layerYMm(p.layers[p.layers.length - 1]));
    }
    for (const baseHeight of heights) {
      const lift = (baseHeight >= 0 ? 1 : -1) * (0.035 + (p.islandIndex % 8) * 0.004);
      jobs.push({ p, heightMm: baseHeight + lift });
    }
  }
  jobs.sort((a, b) =>
    a.heightMm - b.heightMm
    || a.p.islandIndex - b.p.islandIndex
    || typeOrder[a.p.type] - typeOrder[b.p.type]
    || a.p.featureIndex - b.p.featureIndex);
  for (const { p, heightMm } of jobs) {
      if (p.type === 'trace' && p.points) {
        ribbon(p.points, Math.max((p.widthMm ?? 0) / 2, 0.07), heightMm, p.color);
      } else if (p.type === 'polygon' && p.points && p.points.length >= 3) {
        let drawn = false;
        try {
          const contour = p.points.map((pt) => new Vector2(pt.x, pt.y));
          // Anti-pad/cutout rings fully inside the pour stay unfilled:
          // earcut face indices address contour vertices first, then
          // each hole ring's vertices in order.
          const holeRings = (p.cutouts ?? []).filter((ring) => ring.length >= 3);
          const holes = holeRings.map((ring) => ring.map((pt) => new Vector2(pt.x, pt.y)));
          const faces = ShapeUtils.triangulateShape(contour, holes);
          if (faces.length > 0) {
            const verts = p.points.map((pt) => vertex(pt.x, pt.y, heightMm, p.color));
            for (const ring of holeRings) {
              for (const pt of ring) verts.push(vertex(pt.x, pt.y, heightMm, p.color));
            }
            for (const face of faces) {
              if (face.length >= 3) tri(verts[face[0]], verts[face[1]], verts[face[2]]);
            }
            drawn = true;
          }
        } catch {
          drawn = false;
        }
        if (!drawn) ribbon(p.points, 0.09, heightMm, p.color, true);
      } else if (p.type === 'pad' && p.x !== undefined && p.y !== undefined) {
        const w = Math.max(p.widthMm ?? 0, 0.12);
        const h = Math.max(p.heightMm ?? 0, 0.12);
        const d = Math.max(p.diameterMm ?? 0, 0.12);
        if (p.shapeKind === 'round' || p.shapeKind === 'annulus'
          || (Math.abs(w - h) < 1e-6 && Math.abs(w - d) < 1e-6)) {
          disc(p.x, p.y, d / 2, d / 2, heightMm, p.color);
        } else if (p.shapeKind === 'oval') {
          disc(p.x, p.y, w / 2, h / 2, heightMm, p.color, p.rotationDeg ?? 0);
        } else {
          const rot = ((p.rotationDeg ?? 0) * Math.PI) / 180;
          const cos = Math.cos(rot);
          const sin = Math.sin(rot);
          const corners = [
            [-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2],
          ].map(([dx, dy]) => vertex(
            p.x! + dx * cos - dy * sin, p.y! + dx * sin + dy * cos, heightMm, p.color,
          ));
          quad(corners[0], corners[1], corners[2], corners[3]);
        }
      } else if (p.type === 'hole' && p.x !== undefined && p.y !== undefined) {
        ringMarker(p.x, p.y, Math.max((p.diameterMm ?? 0) / 2, 0.16), heightMm, p.color);
      }
  }

  if (indices.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  // depthWrite:false keeps lower layers/islands faintly visible
  // through upper copper; overlap blending follows the sorted job
  // order above (bottom-to-top), not per-fragment depth.
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    side: DoubleSide,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return mesh;
}
