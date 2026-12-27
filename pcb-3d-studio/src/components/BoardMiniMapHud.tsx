import { useEffect, useState } from 'react';
import { Compass, Minimize2 } from 'lucide-react';
import type { WorldBounds } from '@boardui/viewer';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';

export interface MiniMapCameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

export interface BoardMiniMapHudProps {
  visible: boolean;
  boardBounds: WorldBounds | null;
  ipcGeometry: IpcBoardGeometry | null;
  getCameraPose: () => MiniMapCameraPose | null;
  onPanToWorldXZ: (x: number, z: number) => void;
  activeMarkerMm?: { xMm: number; yMm: number; label: string; color?: string } | null;
  selectedMarkerMm?: { xMm: number; yMm: number; label: string } | null;
}

const SVG_W = 138;
const SVG_H = 92;
const PAD = 8;

/**
 * Compact corner board-outline mini-map & orientation indicator (Y-up meters).
 * Click or drag anywhere on the map to recenter the 3D camera target at that X/Z point.
 */
export function BoardMiniMapHud({
  visible,
  boardBounds,
  ipcGeometry,
  getCameraPose,
  onPanToWorldXZ,
  activeMarkerMm,
  selectedMarkerMm,
}: BoardMiniMapHudProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [pose, setPose] = useState<MiniMapCameraPose | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!visible || collapsed) return;
    const sample = () => {
      try {
        setPose(getCameraPose());
      } catch {
        setPose(null);
      }
    };
    sample();
    const id = window.setInterval(sample, 220);
    return () => window.clearInterval(id);
  }, [visible, collapsed, getCameraPose]);

  if (!visible || !boardBounds) return null;

  const minX = boardBounds.min[0];
  const maxX = boardBounds.max[0];
  const minZ = boardBounds.min[2];
  const maxZ = boardBounds.max[2];
  const spanX = Math.max(1e-4, maxX - minX);
  const spanZ = Math.max(1e-4, maxZ - minZ);
  const scale = Math.min((SVG_W - PAD * 2) / spanX, (SVG_H - PAD * 2) / spanZ);
  const drawW = spanX * scale;
  const drawH = spanZ * scale;
  const offX = (SVG_W - drawW) / 2;
  const offY = (SVG_H - drawH) / 2;

  const toSvg = (wx: number, wz: number) => ({
    x: offX + (wx - minX) * scale,
    y: offY + (wz - minZ) * scale,
  });

  const panFromClient = (svgEl: SVGSVGElement, clientX: number, clientY: number) => {
    const rect = svgEl.getBoundingClientRect();
    const sx = Math.max(0, Math.min(SVG_W, clientX - rect.left));
    const sy = Math.max(0, Math.min(SVG_H, clientY - rect.top));
    const wx = minX + (sx - offX) / scale;
    const wz = minZ + (sy - offY) / scale;
    onPanToWorldXZ(wx, wz);
  };

  const outlinePoly = (() => {
    const pts = ipcGeometry?.profileOutline;
    if (!pts || pts.length < 3) return null;
    return pts
      .map((p) => {
        const pt = toSvg(p.x / 1000, -p.y / 1000);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');
  })();

  const isTop = pose ? pose.position[1] >= pose.target[1] : true;
  const targetPt = pose ? toSvg(pose.target[0], pose.target[2]) : null;
  const clampedTarget = targetPt
    ? {
        x: Math.max(4, Math.min(SVG_W - 4, targetPt.x)),
        y: Math.max(4, Math.min(SVG_H - 4, targetPt.y)),
      }
    : null;
  const cameraDistM = pose
    ? Math.hypot(
        pose.position[0] - pose.target[0],
        pose.position[1] - pose.target[1],
        pose.position[2] - pose.target[2],
      )
    : 0;
  // Approximate visible footprint box (~0.85x distance in X, ~0.6x in Z for typical FOV)
  const fovBoxW = cameraDistM > 0 ? Math.max(6, Math.min(SVG_W - 6, cameraDistM * 0.85 * scale)) : 0;
  const fovBoxH = cameraDistM > 0 ? Math.max(4, Math.min(SVG_H - 6, cameraDistM * 0.6 * scale)) : 0;
  const markerPt = activeMarkerMm ? toSvg(activeMarkerMm.xMm / 1000, -activeMarkerMm.yMm / 1000) : null;
  const selectedPt = selectedMarkerMm ? toSvg(selectedMarkerMm.xMm / 1000, -selectedMarkerMm.yMm / 1000) : null;

  if (collapsed) {
    return (
      <button
        type="button"
        data-testid="board-minimap-toggle"
        data-camera-nav-ignore
        onClick={() => setCollapsed(false)}
        className="absolute bottom-3 left-3 z-20 inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900/90 px-2 py-1 text-[10px] font-medium text-slate-200 shadow-lg backdrop-blur hover:border-cyan-500/60"
        title="Show board orientation mini-map"
      >
        <Compass className="h-3 w-3 text-cyan-400" />
        <span>Map ({isTop ? 'TOP' : 'BOT'})</span>
      </button>
    );
  }

  return (
    <div
      data-testid="board-minimap-hud"
      data-camera-nav-ignore
      className="absolute bottom-3 left-3 z-20 overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950/90 shadow-xl backdrop-blur"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-2 py-1 text-[9px] font-semibold uppercase tracking-wide text-slate-300">
        <span className="inline-flex items-center gap-1">
          <Compass className="h-2.5 w-2.5 text-cyan-400" />
          <span className={isTop ? 'text-cyan-300' : 'text-amber-300'}>{isTop ? 'TOP' : 'BOT'}</span>
        </span>
        <span className="font-mono text-[9px] font-normal text-slate-500">
          {Math.round(spanX * 1000)}×{Math.round(spanZ * 1000)} mm
        </span>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="Collapse mini-map"
          className="text-slate-400 hover:text-slate-200"
        >
          <Minimize2 className="h-2.5 w-2.5" />
        </button>
      </div>
      <svg
        width={SVG_W}
        height={SVG_H}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className={`block select-none bg-slate-950 ${dragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
        role="img"
        aria-label="Board orientation mini-map. Click or drag to pan camera target."
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          panFromClient(e.currentTarget, e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!dragging) return;
          panFromClient(e.currentTarget, e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setDragging(false);
        }}
        onPointerCancel={() => setDragging(false)}
      >
        {outlinePoly ? (
          <polygon
            points={outlinePoly}
            fill="#0f172a"
            stroke="#38bdf8"
            strokeOpacity={0.75}
            strokeWidth={1.2}
          />
        ) : (
          <rect
            x={offX}
            y={offY}
            width={drawW}
            height={drawH}
            rx={2}
            fill="#0f172a"
            stroke="#38bdf8"
            strokeOpacity={0.75}
            strokeWidth={1.2}
          />
        )}
        {clampedTarget && fovBoxW > 0 && fovBoxW < drawW * 1.15 && (
          <rect
            data-testid="minimap-fov-box"
            x={Math.max(2, Math.min(SVG_W - fovBoxW - 2, clampedTarget.x - fovBoxW / 2))}
            y={Math.max(2, Math.min(SVG_H - fovBoxH - 2, clampedTarget.y - fovBoxH / 2))}
            width={fovBoxW}
            height={fovBoxH}
            rx={1.5}
            fill="#22d3ee"
            fillOpacity={0.07}
            stroke="#22d3ee"
            strokeOpacity={0.55}
            strokeWidth={0.9}
            strokeDasharray="2 2"
          />
        )}
        {selectedPt && (
          <g data-testid="minimap-selected-pin">
            <title>{`Selected: ${selectedMarkerMm?.label ?? ''}`}</title>
            <rect
              x={selectedPt.x - 3}
              y={selectedPt.y - 3}
              width={6}
              height={6}
              transform={`rotate(45 ${selectedPt.x} ${selectedPt.y})`}
              fill="#34d399"
              fillOpacity={0.35}
              stroke="#34d399"
              strokeWidth={1.1}
            />
          </g>
        )}
        {markerPt && (
          <g data-testid="minimap-drc-pin">
            <title>{`DRC: ${activeMarkerMm?.label ?? ''}`}</title>
            <circle
              cx={markerPt.x}
              cy={markerPt.y}
              r={5}
              fill={activeMarkerMm?.color ?? '#f43f5e'}
              fillOpacity={0.28}
              stroke={activeMarkerMm?.color ?? '#f43f5e'}
              strokeWidth={1.2}
            />
            <circle cx={markerPt.x} cy={markerPt.y} r={1.8} fill={activeMarkerMm?.color ?? '#f43f5e'} />
          </g>
        )}
        {clampedTarget && (
          <g stroke="#22d3ee" strokeWidth={1.2}>
            <line x1={clampedTarget.x - 6} y1={clampedTarget.y} x2={clampedTarget.x + 6} y2={clampedTarget.y} />
            <line x1={clampedTarget.x} y1={clampedTarget.y - 6} x2={clampedTarget.x} y2={clampedTarget.y + 6} />
            <circle cx={clampedTarget.x} cy={clampedTarget.y} r={2.2} fill="#020617" />
          </g>
        )}
        <text x={4} y={SVG_H - 3} fill="#475569" fontSize="7" fontFamily="monospace">
          +X→
        </text>
        <text x={SVG_W - 14} y={9} fill="#475569" fontSize="7" fontFamily="monospace">
          +Y↑
        </text>
      </svg>
    </div>
  );
}
