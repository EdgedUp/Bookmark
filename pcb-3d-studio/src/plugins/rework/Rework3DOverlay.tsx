import { useEffect, useRef, useState } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import type { WorldBounds } from '@boardui/viewer';
import {
  buildReworkRoute,
  evaluateReworkCompliance,
  type ReworkMod,
} from './reworkData';
import { buildFilletedSvgPath } from './reworkRouting';

export interface Rework3DOverlayProps {
  visible: boolean;
  mods: readonly ReworkMod[];
  activeModId: string | null;
  boardBounds: WorldBounds | null;
  getCameraPose: () => { position: [number, number, number]; target: [number, number, number] } | null;
}

interface ProjectedOverlaySize {
  width: number;
  height: number;
  poseKey: string;
  pose: { position: [number, number, number]; target: [number, number, number] };
}

/**
 * Projects routed rework white-wires, adhesive staking dots, and deadbug/series
 * component markers in 3D space over `<BoardViewer>` using the exact viewer
 * camera FOV (35°) and Y-up meter coordinate frame.
 */
export function Rework3DOverlay({
  visible,
  mods,
  activeModId,
  boardBounds,
  getCameraPose,
}: Rework3DOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [snap, setSnap] = useState<ProjectedOverlaySize | null>(null);
  const lastKeyRef = useRef('');

  useEffect(() => {
    if (!visible || mods.length === 0 || !boardBounds) {
      lastKeyRef.current = '';
      setSnap(null);
      return;
    }
    let rafId = 0;
    const tick = () => {
      const el = containerRef.current;
      const pose = getCameraPose();
      if (el && pose) {
        const w = el.clientWidth;
        const h = el.clientHeight;
        const key = `${w}x${h}|${pose.position.map((v) => v.toFixed(4)).join(',')}|${pose.target.map((v) => v.toFixed(4)).join(',')}`;
        if (key !== lastKeyRef.current && w > 0 && h > 0) {
          lastKeyRef.current = key;
          setSnap({ width: w, height: h, poseKey: key, pose });
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible, mods.length, boardBounds, getCameraPose]);

  if (!visible || mods.length === 0 || !boardBounds) return null;

  const shown = mods.filter((m) => m.visible);
  if (shown.length === 0) return null;

  const width = snap?.width ?? 0;
  const height = snap?.height ?? 0;
  let cam: PerspectiveCamera | null = null;
  if (snap && width > 0 && height > 0) {
    cam = new PerspectiveCamera(35, width / height, 1e-4, 10);
    cam.position.set(snap.pose.position[0], snap.pose.position[1], snap.pose.position[2]);
    cam.lookAt(snap.pose.target[0], snap.pose.target[1], snap.pose.target[2]);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
  }

  const projectMm = (xMm: number, yMm: number, side: 'TOP' | 'BOT', liftMm = 1.6): { x: number; y: number } | null => {
    if (!cam) return null;
    const wy = side === 'BOT'
      ? boardBounds.min[1] - liftMm / 1000
      : boardBounds.max[1] + liftMm / 1000;
    const v = new Vector3(xMm / 1000, wy, -yMm / 1000).project(cam);
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z < -1 || v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
    };
  };

  return (
    <div
      ref={containerRef}
      data-testid="rework-3d-overlay"
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
    >
      {cam && width > 0 && height > 0 && (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block">
          {shown.map((mod) => {
            const isActive = mod.id === activeModId;
            const route = buildReworkRoute(mod);
            const compliance = evaluateReworkCompliance(mod);
            const pts = route.points
              .map((p) => projectMm(p.xMm, p.yMm, mod.side))
              .filter((p): p is { x: number; y: number } => p !== null);
            const mid = projectMm(route.midpoint.xMm, route.midpoint.yMm, mod.side, 2.2);
            const pathD = buildFilletedSvgPath(pts, isActive ? 14 : 10);

            return (
              <g key={mod.id} opacity={isActive ? 0.96 : 0.6}>
                {mod.kind !== 'deadbug' && pts.length >= 2 && (
                  <>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={compliance.status === 'fail' ? '#f43f5e' : '#020617'}
                      strokeWidth={isActive ? 6.5 : 4.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke={mod.wireColorHex || '#f8fafc'}
                      strokeWidth={isActive ? 3.2 : 2.1}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {route.bondPoints.map((bp, i) => {
                      const sp = projectMm(bp.xMm, bp.yMm, mod.side, 1.3);
                      if (!sp) return null;
                      return (
                        <circle
                          key={`${mod.id}-b3d-${i}`}
                          cx={sp.x}
                          cy={sp.y}
                          r={isActive ? 4 : 3}
                          fill="#10b981"
                          stroke="#020617"
                          strokeWidth={1.1}
                        />
                      );
                    })}
                  </>
                )}
                {mod.components.length > 0 && mid && (
                  <g>
                    <rect
                      x={mid.x - 26}
                      y={mid.y - 10}
                      width={52}
                      height={20}
                      rx={3}
                      fill="#451a03"
                      stroke="#f59e0b"
                      strokeWidth={1.4}
                    />
                    <text
                      x={mid.x}
                      y={mid.y + 3.5}
                      textAnchor="middle"
                      fill="#fef3c7"
                      fontSize="9"
                      fontFamily="monospace"
                      fontWeight="700"
                    >
                      {mod.components[0].refDes || mod.components[0].value}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
