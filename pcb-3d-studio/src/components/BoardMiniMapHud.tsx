import { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Minimize2 } from 'lucide-react';
import type { WorldBounds } from '@boardui/viewer';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';

export interface MiniMapCameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

export interface MiniMapFootprint {
  refDes: string;
  /** Board-mm polygon corners (top view). */
  pointsMm: Array<{ x: number; y: number }>;
  areaMm2: number;
}

/**
 * Top-N largest component footprints for the mini-map (Batch 2C).
 * Footprint size from the package outline/assembly bounds, falling
 * back to the component's pad bounding box. Corners are transformed
 * by placement rotation/mirror into board mm.
 */
export function selectTopFootprints(
  ipcGeometry: IpcBoardGeometry | null,
  limit = 120,
): MiniMapFootprint[] {
  if (!ipcGeometry?.components?.length) return [];
  const pkgByName = new Map(
    (ipcGeometry.packages ?? []).map((pkg) => [pkg.name, pkg]),
  );
  let padBoxByRef: Map<string, { minX: number; minY: number; maxX: number; maxY: number }> | null = null;
  const padBox = (refDes: string) => {
    if (!padBoxByRef) {
      padBoxByRef = new Map();
      for (const pad of ipcGeometry.pads ?? []) {
        if (!pad.componentRef) continue;
        const hw = Math.max(pad.widthMm, pad.diameterMm) / 2;
        const hh = Math.max(pad.heightMm, pad.diameterMm) / 2;
        const cur = padBoxByRef.get(pad.componentRef);
        if (!cur) {
          padBoxByRef.set(pad.componentRef, {
            minX: pad.x - hw, minY: pad.y - hh, maxX: pad.x + hw, maxY: pad.y + hh,
          });
        } else {
          cur.minX = Math.min(cur.minX, pad.x - hw);
          cur.minY = Math.min(cur.minY, pad.y - hh);
          cur.maxX = Math.max(cur.maxX, pad.x + hw);
          cur.maxY = Math.max(cur.maxY, pad.y + hh);
        }
      }
    }
    return padBoxByRef.get(refDes) ?? null;
  };
  const out: MiniMapFootprint[] = [];
  for (const comp of ipcGeometry.components) {
    const pkg = pkgByName.get(comp.packageRef);
    const bounds = pkg?.outlineBoundsMm ?? pkg?.assemblyBoundsMm ?? null;
    let local: Array<{ x: number; y: number }> | null = null;
    let area = 0;
    if (bounds) {
      const w = bounds.maxX - bounds.minX;
      const h = bounds.maxY - bounds.minY;
      if (w > 0 && h > 0) {
        area = w * h;
        local = [
          { x: bounds.minX, y: bounds.minY }, { x: bounds.maxX, y: bounds.minY },
          { x: bounds.maxX, y: bounds.maxY }, { x: bounds.minX, y: bounds.maxY },
        ];
      }
    }
    if (!local) {
      const box = padBox(comp.refDes);
      if (!box) continue;
      const w = box.maxX - box.minX;
      const h = box.maxY - box.minY;
      if (w <= 0 || h <= 0) continue;
      area = w * h;
      // Pad boxes are already in board coordinates.
      out.push({
        refDes: comp.refDes,
        areaMm2: area,
        pointsMm: [
          { x: box.minX, y: box.minY }, { x: box.maxX, y: box.minY },
          { x: box.maxX, y: box.maxY }, { x: box.minX, y: box.maxY },
        ],
      });
      continue;
    }
    const rad = ((comp.rotationDeg ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const pointsMm = local.map((pt) => {
      const mx = comp.mirror ? -pt.x : pt.x;
      return {
        x: comp.x + cos * mx - sin * pt.y,
        y: comp.y + sin * mx + cos * pt.y,
      };
    });
    out.push({ refDes: comp.refDes, areaMm2: area, pointsMm });
  }
  out.sort((a, b) => b.areaMm2 - a.areaMm2);
  return out.slice(0, Math.max(0, limit));
}

export interface BoardMiniMapHudProps {
  visible: boolean;
  themeMode?: 'dark' | 'light';
  boardBounds: WorldBounds | null;
  ipcGeometry: IpcBoardGeometry | null;
  getCameraPose: () => MiniMapCameraPose | null;
  onPanToWorldXZ: (x: number, z: number) => void;
  activeMarkerMm?: { xMm: number; yMm: number; label: string; color?: string } | null;
  selectedMarkerMm?: { xMm: number; yMm: number; label: string } | null;
  /** Existing silkscreen RefDes label state (Appearance); the HUD
   *  link toggles the same state, never a duplicate. */
  silkscreenLabelsVisible?: boolean;
  onToggleSilkscreenLabels?: (on: boolean) => void;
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
  themeMode = 'dark',
  boardBounds,
  ipcGeometry,
  getCameraPose,
  onPanToWorldXZ,
  activeMarkerMm,
  selectedMarkerMm,
  silkscreenLabelsVisible = false,
  onToggleSilkscreenLabels,
}: BoardMiniMapHudProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [pose, setPose] = useState<MiniMapCameraPose | null>(null);
  const [dragging, setDragging] = useState(false);
  // App passes an inline getCameraPose closure (new identity every render).
  // Keep it in a ref so unrelated App state changes do not restart polling.
  const getCameraPoseRef = useRef(getCameraPose);
  getCameraPoseRef.current = getCameraPose;

  // Redraw throttle: sample at 5 Hz and only commit a new pose when
  // it actually moved, so orbiting does not re-render every frame.
  useEffect(() => {
    if (!visible || collapsed) return;
    const sample = () => {
      try {
        const next = getCameraPoseRef.current();
        setPose((prev) => {
          if (!prev || !next) return next;
          const moved = [...prev.position, ...prev.target].some(
            (v, i) => Math.abs(v - [...next.position, ...next.target][i]) > 1e-4,
          );
          return moved ? next : prev;
        });
      } catch {
        setPose(null);
      }
    };
    sample();
    const id = window.setInterval(sample, 200);
    return () => window.clearInterval(id);
  }, [visible, collapsed]);

  const footprints = useMemo(
    () => selectTopFootprints(ipcGeometry, 120),
    [ipcGeometry],
  );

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

  const palette = themeMode === 'light'
    ? {
        bg: '#f8fafc', board: '#e2e8f0', outline: '#0284c7',
        footprintFill: '#cbd5e1', footprintStroke: '#64748b',
        axis: '#475569', target: '#0369a1', targetCore: '#f8fafc',
      }
    : {
        bg: '#020617', board: '#0f172a', outline: '#38bdf8',
        footprintFill: '#1e293b', footprintStroke: '#475569',
        axis: '#64748b', target: '#22d3ee', targetCore: '#020617',
      };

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
        className="absolute bottom-3 left-3 z-20 hidden min-h-[28px] items-center gap-1 rounded-md border border-slate-700/80 bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-slate-200 shadow-lg backdrop-blur hover:border-cyan-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:inline-flex"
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
      className="absolute bottom-3 left-3 z-20 hidden overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950/90 shadow-xl backdrop-blur sm:block"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
        <span className="inline-flex items-center gap-1">
          <Compass className="h-3.5 w-3.5 text-cyan-400" />
          <span className={isTop ? 'text-cyan-300' : 'text-amber-300'}>{isTop ? 'TOP' : 'BOT'}</span>
        </span>
        <span className="font-mono text-[11px] font-normal text-slate-400">
          {Math.round(spanX * 1000)}×{Math.round(spanZ * 1000)} mm
        </span>
        {onToggleSilkscreenLabels && (
          <button
            type="button"
            data-testid="minimap-labels-toggle"
            aria-pressed={silkscreenLabelsVisible}
            title="Toggle 3D silkscreen RefDes labels (same setting as Appearance)"
            onClick={() => onToggleSilkscreenLabels(!silkscreenLabelsVisible)}
            className={`inline-flex min-h-[28px] items-center rounded px-1.5 text-[11px] font-medium normal-case focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              silkscreenLabelsVisible
                ? 'bg-cyan-950/70 text-cyan-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
            }`}
          >
            Labels
          </button>
        )}
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label="Collapse mini-map"
          className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded text-slate-400 hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <Minimize2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <svg
        width={SVG_W}
        height={SVG_H}
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        style={{ backgroundColor: palette.bg }}
        className={`block select-none ${dragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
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
            fill={palette.board}
            stroke={palette.outline}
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
            fill={palette.board}
            stroke={palette.outline}
            strokeOpacity={0.75}
            strokeWidth={1.2}
          />
        )}
        {footprints.map((fp) => (
          <polygon
            key={fp.refDes}
            data-testid="minimap-footprint"
            points={fp.pointsMm
              .map((pt) => {
                const svgPt = toSvg(pt.x / 1000, -pt.y / 1000);
                return `${svgPt.x.toFixed(1)},${svgPt.y.toFixed(1)}`;
              })
              .join(' ')}
            fill={palette.footprintFill}
            fillOpacity={0.85}
            stroke={palette.footprintStroke}
            strokeWidth={0.6}
          >
            <title>{fp.refDes}</title>
          </polygon>
        ))}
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
          <g stroke={palette.target} strokeWidth={1.2}>
            <line x1={clampedTarget.x - 6} y1={clampedTarget.y} x2={clampedTarget.x + 6} y2={clampedTarget.y} />
            <line x1={clampedTarget.x} y1={clampedTarget.y - 6} x2={clampedTarget.x} y2={clampedTarget.y + 6} />
            <circle cx={clampedTarget.x} cy={clampedTarget.y} r={2.2} fill={palette.targetCore} />
          </g>
        )}
        <text x={3} y={SVG_H - 3} fill={palette.axis} fontSize="11" fontFamily="monospace">
          +X→
        </text>
        <text x={SVG_W - 3} y={12} textAnchor="end" fill={palette.axis} fontSize="11" fontFamily="monospace">
          +Y↑
        </text>
      </svg>
    </div>
  );
}
