import { useEffect, useRef, useState } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import type { WorldBounds } from '@boardui/viewer';
import {
  buildReworkRoute,
  evaluateReworkCompliance,
  isModPlaced,
  type ReworkMod,
  type ReworkPoint2D,
  type ReworkTerminationMode,
} from './reworkData';

export interface Rework3DOverlayProps {
  visible: boolean;
  xrayActive?: boolean;
  mods: readonly ReworkMod[];
  activeModId: string | null;
  boardBounds: WorldBounds | null;
  /** Exact PCB substrate thickness in mm (anchors wires to the real PCB surface, not tall components). */
  boardThicknessMm?: number | null;
  getCameraPose: () => { position: [number, number, number]; target: [number, number, number] } | null;
}

interface ProjectedOverlaySize {
  width: number;
  height: number;
  pose: { position: [number, number, number]; target: [number, number, number] };
}

/**
 * Computes a smooth, 3D-space-locked filleted polyline in board mm BEFORE
 * camera projection so bend radii stay fixed in physical 3D space during orbit/zoom.
 */
function buildFilletedBoardPoints(points: readonly ReworkPoint2D[], radiusMm: number, arcSegs = 6): ReworkPoint2D[] {
  if (points.length < 3 || radiusMm <= 0.05) return [...points];
  const out: ReworkPoint2D[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const v1x = prev.xMm - curr.xMm;
    const v1y = prev.yMm - curr.yMm;
    const v2x = next.xMm - curr.xMm;
    const v2y = next.yMm - curr.yMm;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < 0.05 || len2 < 0.05) {
      out.push(curr);
      continue;
    }
    const r = Math.min(radiusMm, len1 * 0.42, len2 * 0.42);
    const pStart: ReworkPoint2D = { xMm: curr.xMm + (v1x / len1) * r, yMm: curr.yMm + (v1y / len1) * r };
    const pEnd: ReworkPoint2D = { xMm: curr.xMm + (v2x / len2) * r, yMm: curr.yMm + (v2y / len2) * r };
    for (let s = 0; s <= arcSegs; s++) {
      const t = s / arcSegs;
      const omt = 1 - t;
      // Quadratic Bézier corner fillet locked in board mm coordinates
      out.push({
        xMm: omt * omt * pStart.xMm + 2 * omt * t * curr.xMm + t * t * pEnd.xMm,
        yMm: omt * omt * pStart.yMm + 2 * omt * t * curr.yMm + t * t * pEnd.yMm,
      });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function pointsToSvgPolyline(pts: ReadonlyArray<{ x: number; y: number }>): string {
  if (pts.length < 2) return '';
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

/**
 * Projects routed rework white-wires, exact PCB-surface pad solder dots,
 * vertical risers, lifted-lead stubs with heat-shrink sleeves, adhesive staking
 * dots, deadbug 3D package outlines, and removed-component badges in 3D space
 * over `<BoardViewer>`.
 *
 * Anchors to the real PCB substrate plane (`±boardThicknessMm/2000`) rather than
 * `boardBounds.max[1]` (which includes tall components and previously made wires
 * float in mid-air).
 */
export function Rework3DOverlay({
  visible,
  xrayActive = false,
  mods,
  activeModId,
  boardBounds,
  boardThicknessMm,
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
        const rect = el.getBoundingClientRect();
        const w = rect.width;
        const h = rect.height;
        const key = `${w.toFixed(1)}x${h.toFixed(1)}|${pose.position.map((v) => v.toFixed(5)).join(',')}|${pose.target.map((v) => v.toFixed(5)).join(',')}`;
        if (key !== lastKeyRef.current && w > 0 && h > 0) {
          lastKeyRef.current = key;
          setSnap({ width: w, height: h, pose });
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible, mods.length, boardBounds, getCameraPose]);

  if (!visible || mods.length === 0 || !boardBounds) return null;

  const shown = mods.filter((m) => m.visible && isModPlaced(m));
  if (shown.length === 0) return null;

  const width = snap?.width ?? 0;
  const height = snap?.height ?? 0;
  const viewingTop = snap ? snap.pose.position[1] >= snap.pose.target[1] : true;
  const halfThicknessM = Math.max(0.2, boardThicknessMm ?? 1.6) / 2000;

  let cam: PerspectiveCamera | null = null;
  if (snap && width > 0 && height > 0) {
    cam = new PerspectiveCamera(35, width / height, 1e-4, 10);
    cam.up.set(0, 1, 0);
    cam.position.set(snap.pose.position[0], snap.pose.position[1], snap.pose.position[2]);
    cam.lookAt(snap.pose.target[0], snap.pose.target[1], snap.pose.target[2]);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
  }

  const projectMm = (xMm: number, yMm: number, side: 'TOP' | 'BOT', liftMm = 0): { x: number; y: number } | null => {
    if (!cam) return null;
    // Anchor strictly to the real PCB substrate face (centered at Y = 0 in @boardui/viewer)
    const wy = side === 'BOT'
      ? -halfThicknessM - liftMm / 1000
      : halfThicknessM + liftMm / 1000;
    const v = new Vector3(xMm / 1000, wy, -yMm / 1000).project(cam);
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || v.z < -1 || v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
    };
  };

  const renderEndpoint = (
    key: string,
    pt: ReworkPoint2D,
    side: 'TOP' | 'BOT',
    lift: number,
    color: string,
    mode: ReworkTerminationMode = 'pad-with-lead',
    heatshrink = false,
    dirSign: 1 | -1 = 1,
    isActive = false,
    badgeLabel?: string,
  ) => {
    const padCenter = projectMm(pt.xMm, pt.yMm, side, 0.05);
    const wireAnchor = projectMm(pt.xMm, pt.yMm, side, lift);
    const stubOffsetMm = 1.4;
    const stubLiftMm = Math.max(1.2, lift * 0.88);
    const leadTip = projectMm(pt.xMm + dirSign * stubOffsetMm, pt.yMm + dirSign * 0.45, side, stubLiftMm);
    const leadMid = projectMm(pt.xMm + dirSign * (stubOffsetMm * 0.55), pt.yMm + dirSign * 0.25, side, stubLiftMm * 0.58);
    const rDot = isActive ? 4.2 : 3.2;
    const labelPt = (mode === 'lifted-lead' || mode === 'lifted-lead-and-pad') && leadTip ? leadTip : wireAnchor ?? padCenter;
    const suffix = heatshrink && (mode === 'lifted-lead' || mode === 'lifted-lead-and-pad') ? ' · HS' : '';

    const badge = badgeLabel && isActive && labelPt ? (
      <g pointerEvents="none">
        <rect
          x={labelPt.x + 6}
          y={labelPt.y - 12}
          width={Math.max(26, (badgeLabel.length + suffix.length) * 5.6 + 8)}
          height={13}
          rx={2.5}
          fill="#020617"
          fillOpacity={0.86}
          stroke={color}
          strokeWidth={0.9}
        />
        <text
          x={labelPt.x + 10}
          y={labelPt.y - 2.5}
          fill={color}
          fontSize="8.5"
          fontFamily="monospace"
          fontWeight="700"
        >
          {badgeLabel}{suffix}
        </text>
      </g>
    ) : null;

    if (mode === 'pad-lead-lifted') {
      // Wire solders to the vacated pad; component lead is lifted off & isolated
      return (
        <g key={key}>
          {padCenter && (
            <circle cx={padCenter.x} cy={padCenter.y} r={rDot + 2.4} fill="none" stroke="#020617" strokeOpacity={0.55} strokeWidth={1.6} />
          )}
          {padCenter && wireAnchor && (
            <line x1={padCenter.x} y1={padCenter.y} x2={wireAnchor.x} y2={wireAnchor.y} stroke={color} strokeWidth={1.8} strokeDasharray="2 2" />
          )}
          {padCenter && (
            <circle cx={padCenter.x} cy={padCenter.y} r={rDot} fill={color} stroke="#020617" strokeWidth={1.1} />
          )}
          {padCenter && leadTip && (
            <line x1={padCenter.x} y1={padCenter.y} x2={leadTip.x} y2={leadTip.y} stroke="#fbbf24" strokeWidth={2.2} strokeLinecap="round" />
          )}
          {leadTip && (
            <circle cx={leadTip.x} cy={leadTip.y} r={2.5} fill="#0f172a" stroke="#fbbf24" strokeWidth={1.2} />
          )}
          {badge}
        </g>
      );
    }

    if (mode === 'lifted-lead' || mode === 'lifted-lead-and-pad') {
      // Lead is lifted off the pad, wire solders to the lifted lead tip (+ heat-shrink sleeve)
      return (
        <g key={key}>
          {padCenter && (
            <circle cx={padCenter.x} cy={padCenter.y} r={rDot + 1.4} fill="none" stroke={color} strokeWidth={1.2} strokeDasharray="2 1.5" />
          )}
          {mode === 'lifted-lead-and-pad' && padCenter && leadTip && (
            <line x1={padCenter.x} y1={padCenter.y} x2={leadTip.x} y2={leadTip.y} stroke="#38bdf8" strokeWidth={1.5} strokeDasharray="2 2" />
          )}
          {padCenter && leadTip && (
            <line x1={padCenter.x} y1={padCenter.y} x2={leadTip.x} y2={leadTip.y} stroke="#cbd5e1" strokeWidth={2.3} strokeLinecap="round" />
          )}
          {heatshrink && leadMid && leadTip && (
            <line
              x1={leadMid.x}
              y1={leadMid.y}
              x2={leadTip.x}
              y2={leadTip.y}
              stroke="#f59e0b"
              strokeOpacity={0.82}
              strokeWidth={isActive ? 7.5 : 6}
              strokeLinecap="round"
            />
          )}
          {leadTip && wireAnchor && (
            <line x1={leadTip.x} y1={leadTip.y} x2={wireAnchor.x} y2={wireAnchor.y} stroke={color} strokeWidth={1.8} />
          )}
          {leadTip && (
            <circle cx={leadTip.x} cy={leadTip.y} r={isActive ? 3.5 : 2.8} fill="#f8fafc" stroke="#020617" strokeWidth={1} />
          )}
          {badge}
        </g>
      );
    }

    // Default: 1. Solder directly to termination on pad
    return (
      <g key={key}>
        {padCenter && (
          <circle cx={padCenter.x} cy={padCenter.y} r={rDot + 2.4} fill="none" stroke="#020617" strokeOpacity={0.55} strokeWidth={1.6} />
        )}
        {padCenter && wireAnchor && (
          <line x1={padCenter.x} y1={padCenter.y} x2={wireAnchor.x} y2={wireAnchor.y} stroke={color} strokeWidth={1.9} strokeDasharray="2 2" />
        )}
        {padCenter && (
          <circle cx={padCenter.x} cy={padCenter.y} r={rDot} fill={color} stroke="#020617" strokeWidth={1.1} />
        )}
        {badge}
      </g>
    );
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
            const onOppositeSide = (mod.side === 'TOP' && !viewingTop) || (mod.side === 'BOT' && viewingTop);
            const sideOpacity = onOppositeSide && !xrayActive ? 0.22 : 1;
            const lift = Math.max(0.3, Math.min(8, mod.liftHeightMm ?? 1.8));

            if (mod.kind === 'remove-component') {
              const p = projectMm(mod.fromPt.xMm, mod.fromPt.yMm, mod.side, 0.45);
              if (!p) return null;
              return (
                <g key={mod.id} opacity={(isActive ? 1 : 0.78) * sideOpacity}>
                  <circle cx={p.x} cy={p.y} r={isActive ? 12 : 9} fill="#881337" fillOpacity={0.65} stroke="#fb7185" strokeWidth={1.6} />
                  <line x1={p.x - 5} y1={p.y - 5} x2={p.x + 5} y2={p.y + 5} stroke="#ffe4e6" strokeWidth={2} />
                  <line x1={p.x + 5} y1={p.y - 5} x2={p.x - 5} y2={p.y + 5} stroke="#ffe4e6" strokeWidth={2} />
                  {(!onOppositeSide || xrayActive) && (
                    <text x={p.x} y={p.y - 15} textAnchor="middle" fill="#fecdd3" fontSize="9" fontFamily="monospace" fontWeight="700">
                      {mod.label} DNP
                    </text>
                  )}
                </g>
              );
            }

            const route = buildReworkRoute(mod);
            const compliance = evaluateReworkCompliance(mod);
            // Fillet corners in 3D board mm BEFORE projection so curves stay fixed in 3D space
            const filletedMm = buildFilletedBoardPoints(route.points, Math.max(1.2, compliance.wire.minBendRadiusMm));
            const pts = filletedMm
              .map((p) => projectMm(p.xMm, p.yMm, mod.side, lift))
              .filter((p): p is { x: number; y: number } => p !== null);
            const mid = projectMm(route.midpoint.xMm, route.midpoint.yMm, mod.side, lift + 0.4);
            const pathD = pointsToSvgPolyline(pts);

            // Scaled 3D footprint polygon for deadbug/added component body
            const pkgHalf = mod.components[0]?.pkg?.includes('SOIC') ? 2.6 : mod.components[0]?.pkg?.includes('SOT') ? 1.5 : 1.1;
            const dbCorners = mod.components.length > 0
              ? [
                  projectMm(route.midpoint.xMm - pkgHalf, route.midpoint.yMm - pkgHalf * 0.75, mod.side, lift),
                  projectMm(route.midpoint.xMm + pkgHalf, route.midpoint.yMm - pkgHalf * 0.75, mod.side, lift),
                  projectMm(route.midpoint.xMm + pkgHalf, route.midpoint.yMm + pkgHalf * 0.75, mod.side, lift),
                  projectMm(route.midpoint.xMm - pkgHalf, route.midpoint.yMm + pkgHalf * 0.75, mod.side, lift),
                ].filter((p): p is { x: number; y: number } => p !== null)
              : [];

            return (
              <g key={mod.id} opacity={(isActive ? 0.96 : 0.65) * sideOpacity}>
                {mod.kind !== 'deadbug' && pts.length >= 2 && (
                  <>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={compliance.status === 'fail' ? '#f43f5e' : '#020617'}
                      strokeWidth={isActive ? 6.2 : 4.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke={mod.wireColorHex || '#f8fafc'}
                      strokeWidth={isActive ? 3.0 : 2.0}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {renderEndpoint(`${mod.id}-ep-a`, mod.fromPt, mod.side, lift, '#f59e0b', mod.fromTerminationMode, mod.fromHeatshrink, -1, isActive, `${mod.label}·A`)}
                    {renderEndpoint(`${mod.id}-ep-b`, mod.toPt, mod.side, lift, '#22d3ee', mod.toTerminationMode, mod.toHeatshrink, 1, isActive, `${mod.label}·B`)}
                    {route.bondPoints.map((bp, i) => {
                      const sp = projectMm(bp.xMm, bp.yMm, mod.side, Math.max(0.15, lift * 0.35));
                      if (!sp) return null;
                      return (
                        <circle
                          key={`${mod.id}-b3d-${i}`}
                          cx={sp.x}
                          cy={sp.y}
                          r={isActive ? 3.8 : 2.8}
                          fill="#10b981"
                          stroke="#020617"
                          strokeWidth={1.1}
                        />
                      );
                    })}
                  </>
                )}
                {dbCorners.length === 4 && (
                  <polygon
                    points={dbCorners.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')}
                    fill="#451a03"
                    fillOpacity={0.72}
                    stroke="#f59e0b"
                    strokeWidth={1.4}
                  />
                )}
                {mod.components.length > 0 && mid && (!onOppositeSide || xrayActive) && (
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
