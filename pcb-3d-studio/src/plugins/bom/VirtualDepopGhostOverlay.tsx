import { useEffect, useRef } from 'react';
import {
  BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial,
  LineSegments, PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { VIEWER_CAMERA_FOV_DEG } from '../../core/cameraNavigation';
import type { GeometryBox } from '../../core/geometryIndex';
import { getDevicePixelRatio } from '../../utils/devicePixelRatio';
import {
  ghostHitTest, isGhostPickDrag, type GhostRect,
} from './virtualDepop';

export interface DepopGhost {
  componentId: string;
  refDes: string;
  side: 'TOP' | 'BOTTOM';
  box: GeometryBox;
}

export interface VirtualDepopGhostOverlayProps {
  visible: boolean;
  ghosts: readonly DepopGhost[];
  xrayActive?: boolean;
  getCameraPose: () => {
    position: [number, number, number];
    target: [number, number, number];
  } | null;
  /** Right-click (stationary, <=4px) on a ghost outline. */
  onGhostContextMenu: (componentId: string, x: number, y: number) => void;
}

/** Dashed rectangle corners (world metres) on the part's board face. */
export function ghostRectCorners(g: DepopGhost): Array<[number, number, number]> {
  const { min, max } = g.box;
  const y = g.side === 'BOTTOM' ? min[1] : max[1];
  return [
    [min[0], y, min[2]], [max[0], y, min[2]],
    [max[0], y, max[2]], [min[0], y, max[2]],
  ];
}

export function buildGhostLinePositions(
  ghosts: readonly DepopGhost[],
): Float32Array {
  const pts: number[] = [];
  for (const g of ghosts) {
    const c = ghostRectCorners(g);
    for (let i = 0; i < 4; i++) {
      pts.push(...c[i], ...c[(i + 1) % 4]);
    }
    // Diagonal cross so the ghost reads as "removed" at a glance.
    pts.push(...c[0], ...c[2], ...c[1], ...c[3]);
  }
  return new Float32Array(pts);
}

/**
 * Rose dashed footprint outlines for virtually removed parts.
 * pointer-events-none canvas (camera-locked, CopperIsland pattern);
 * right-click restore is a window capture pointer pair with the
 * same 4px slop as cameraNavigation, nearest-depth-wins, and
 * stopPropagation on hit so the pad context menu never double-fires.
 * Left-clicks are untouched and pass through to bare pads.
 */
export function VirtualDepopGhostOverlay({
  visible, ghosts, xrayActive, getCameraPose, onGhostContextMenu,
}: VirtualDepopGhostOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rectsRef = useRef<GhostRect[]>([]);
  const ghostsRef = useRef(ghosts);
  ghostsRef.current = ghosts;
  const poseRef = useRef(getCameraPose);
  poseRef.current = getCameraPose;
  const menuRef = useRef(onGhostContextMenu);
  menuRef.current = onGhostContextMenu;
  const show = visible && ghosts.length > 0;
  const ghostKey = ghosts.map((g) => [
    g.componentId, g.side, ...g.box.min, ...g.box.max,
  ].join(':')).join('|');

  useEffect(() => {
    if (!show) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        canvas, alpha: true, antialias: true, preserveDrawingBuffer: true,
      });
    } catch {
      return;
    }
    renderer.setClearColor(0x000000, 0);
    const scene = new Scene();
    const root = new Group();
    scene.add(root);
    const camera = new PerspectiveCamera(VIEWER_CAMERA_FOV_DEG, 1, 1e-4, 10);
    camera.up.set(0, 1, 0);
    // Geometry/material built ONCE per effect run (ghost set or
    // xray change re-runs the effect). Camera orbit must never
    // allocate/dispose GPU resources per frame.
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(
      buildGhostLinePositions(ghostsRef.current), 3,
    ));
    const material = new LineBasicMaterial({
      color: 0xfb7185, transparent: true,
      opacity: xrayActive ? 0.95 : 0.85, depthTest: !xrayActive,
    });
    root.add(new LineSegments(geo, material));
    const proj = new Vector3();
    let lastKey = '';
    let rafId = 0;
    const tick = () => {
      const pose = poseRef.current();
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (pose && w > 1 && h > 1) {
        const key = [w, h, ...pose.position, ...pose.target].join('|');
        if (key !== lastKey) {
          lastKey = key;
          const pr = Math.min(getDevicePixelRatio(), 2);
          renderer.setPixelRatio(pr);
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          camera.position.set(...pose.position);
          camera.lookAt(...pose.target);
          camera.updateMatrixWorld(true);
          renderer.render(scene, camera);
          // Project ghost rects for right-click hit-testing.
          // Skip behind-camera (clip z outside [-1,1]) and, outside
          // X-ray, ghosts on the far board face; record depth so
          // nearest wins over smallest-area.
          const rects: GhostRect[] = [];
          for (const g of ghostsRef.current) {
            const c = g.box.center;
            if (!xrayActive) {
              const normalY = g.side === 'BOTTOM' ? -1 : 1;
              if ((pose.position[1] - c[1]) * normalY <= 0) continue;
            }
            let left = Infinity; let right = -Infinity;
            let top = Infinity; let bottom = -Infinity;
            let clipped = false;
            for (const [x, y, z] of ghostRectCorners(g)) {
              proj.set(x, y, z).project(camera);
              if (proj.z < -1 || proj.z > 1) { clipped = true; break; }
              const sx = rect.left + ((proj.x + 1) / 2) * rect.width;
              const sy = rect.top + ((1 - proj.y) / 2) * rect.height;
              if (sx < left) left = sx;
              if (sx > right) right = sx;
              if (sy < top) top = sy;
              if (sy > bottom) bottom = sy;
            }
            if (clipped) continue;
            rects.push({
              componentId: g.componentId, refDes: g.refDes, side: g.side,
              left, right, top, bottom,
              depth: Math.hypot(
                pose.position[0] - c[0],
                pose.position[1] - c[1],
                pose.position[2] - c[2],
              ),
            });
          }
          rectsRef.current = rects;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      geo.dispose();
      material.dispose();
      renderer.dispose();
      rectsRef.current = [];
    };
  }, [show, ghostKey, xrayActive]);

  // Right-click ghost pick: window capture runs before the viewport
  // camera handler; a hit consumes the gesture (no pad menu, no pan).
  useEffect(() => {
    if (!show) return;
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 2) return;
      if ((e.target as HTMLElement)?.closest?.(
        '[data-camera-nav-ignore], aside, [role="dialog"], [role="menu"]',
      )) return;
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (e.button !== 2 || !down) return;
      const start = down;
      down = null;
      if (isGhostPickDrag(start.x, start.y, e.clientX, e.clientY)) return;
      const hit = ghostHitTest(rectsRef.current, e.clientX, e.clientY);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      menuRef.current(hit.componentId, e.clientX, e.clientY);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
    };
  }, [show]);

  if (!show) return null;
  return (
    <div
      ref={containerRef}
      data-testid="virtual-depop-ghost-overlay"
      data-ghost-count={ghosts.length}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
