import { useRef } from 'react';
import type { ClippingPlaneConfig, ExplodeLayerOffset, WorldBounds } from '@boardui/viewer';
import { RotateCcw, Scissors, X } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';

export interface SectionSliceTarget {
  label: string;
  worldCenter: [number, number, number];
}

export interface SectionPanelProps {
  open: boolean;
  explodeFactor: number;
  explodeAnimated: boolean;
  explodeOffsets: ExplodeLayerOffset[];
  clippingPlane: ClippingPlaneConfig | null;
  boardBounds: WorldBounds | null;
  selectedTarget?: SectionSliceTarget | null;
  activeDrcTarget?: SectionSliceTarget | null;
  onChangeExplode: (factor: number, animate: boolean) => void;
  onToggleExplodeAnimated: (on: boolean) => void;
  onChangeClipping: (plane: ClippingPlaneConfig | null) => void;
  onReset: () => void;
  onClose: () => void;
}

const EXPLODE_PRESETS = [0, 0.25, 0.5, 1];
const AXES: Array<{ id: ClippingPlaneConfig['axis']; label: string }> = [
  { id: 'x', label: 'X (Width)' },
  { id: 'y', label: 'Y (Stack)' },
  { id: 'z', label: 'Z (Depth)' },
];

function axisRange(bounds: WorldBounds | null, axis: ClippingPlaneConfig['axis']): [number, number] {
  if (!bounds) return [-0.05, 0.05];
  const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const lo = bounds.min[idx];
  const hi = bounds.max[idx];
  const span = Math.max(hi - lo, 0.001);
  const pad = span * 0.02;
  return [lo - pad, hi + pad];
}

export function SectionPanel({
  open,
  explodeFactor,
  explodeAnimated,
  explodeOffsets,
  clippingPlane,
  boardBounds,
  selectedTarget = null,
  activeDrcTarget = null,
  onChangeExplode,
  onToggleExplodeAnimated,
  onChangeClipping,
  onReset,
  onClose,
}: SectionPanelProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);
  if (!open) return null;

  const activeAxis: ClippingPlaneConfig['axis'] = clippingPlane?.axis ?? 'x';
  const [minM, maxM] = axisRange(boardBounds, activeAxis);
  const clipPosM = clippingPlane?.position ?? (minM + maxM) / 2;
  const clipPct = Math.max(0, Math.min(100, Math.round(((clipPosM - minM) / (maxM - minM)) * 100)));
  const clipEnabled = Boolean(clippingPlane);
  const clipFlip = Boolean(clippingPlane?.flip);

  const setAxis = (axis: ClippingPlaneConfig['axis']) => {
    const [lo, hi] = axisRange(boardBounds, axis);
    onChangeClipping({
      axis,
      position: (lo + hi) / 2,
      flip: clipFlip,
    });
  };

  const setPercent = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    const position = minM + (clamped / 100) * (maxM - minM);
    onChangeClipping({
      axis: activeAxis,
      position,
      flip: clipFlip,
    });
  };

  return (
    <div
      ref={dialogRef}
      id="sectionPanel"
      role="dialog"
      data-camera-nav-ignore
      aria-label="Layer explode and cross-section clipping plane controls"
      className="absolute right-3 top-3 z-30 w-80 max-h-[82vh] overflow-y-auto rounded-xl border border-slate-700 bg-slate-900/95 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-300">
          <Scissors className="h-3.5 w-3.5" /> Section &amp; Explode
        </h2>
        <div className="flex items-center gap-1">
          <button
            id="sectionResetBtn"
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
            title="Reset explode & clipping plane"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close section panel"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Layer Explode */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-200">Layer Explode (Z-Stack)</span>
          <span className="font-mono text-cyan-300">{Math.round(explodeFactor * 100)}%</span>
        </div>
        <input
          id="sectionExplodeSlider"
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(explodeFactor * 100)}
          onChange={(e) => onChangeExplode(Number(e.target.value) / 100, false)}
          className="w-full accent-cyan-500"
        />
        <div className="grid grid-cols-4 gap-1">
          {EXPLODE_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              data-explode-preset={Math.round(p * 100)}
              onClick={() => onChangeExplode(p, explodeAnimated)}
              className={`rounded border px-1.5 py-1 font-mono text-[10px] ${
                Math.abs(explodeFactor - p) < 0.01
                  ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {Math.round(p * 100)}%
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center justify-between rounded border border-slate-800 bg-slate-950/50 px-2 py-1 text-[10px]">
          <span className="text-slate-300">Smooth preset animation</span>
          <input
            type="checkbox"
            checked={explodeAnimated}
            onChange={(e) => onToggleExplodeAnimated(e.target.checked)}
            className="h-3.5 w-3.5 accent-cyan-500"
          />
        </label>

        {explodeOffsets.length > 0 && (
          <div className="max-h-28 overflow-y-auto rounded border border-slate-800 bg-slate-950/60 p-1.5">
            <div className="mb-1 flex justify-between px-1 text-[9px] uppercase tracking-wider text-slate-500">
              <span>Layer</span>
              <span>ΔZ Offset</span>
            </div>
            {explodeOffsets.map((l) => (
              <div key={l.id} className="flex justify-between gap-2 px-1 py-0.5 font-mono text-[10px]">
                <span className="truncate text-slate-300">{l.name}</span>
                <span className="shrink-0 text-cyan-300">
                  {l.offsetMm >= 0 ? '+' : ''}
                  {l.offsetMm.toFixed(2)} mm
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cross-Section Clipping Plane */}
      <div className="mt-3 space-y-2 border-t border-slate-800 pt-3">
        <label className="flex cursor-pointer items-center justify-between">
          <span className="text-[11px] font-medium text-slate-200">Cross-Section Clipping Plane</span>
          <input
            id="clipPlaneToggle"
            type="checkbox"
            checked={clipEnabled}
            onChange={(e) => {
              if (e.target.checked) {
                setAxis(activeAxis);
              } else {
                onChangeClipping(null);
              }
            }}
            className="h-4 w-4 accent-cyan-500"
          />
        </label>

        <div className="grid grid-cols-3 gap-1">
          {AXES.map((a) => (
            <button
              key={a.id}
              type="button"
              data-clip-axis={a.id}
              onClick={() => setAxis(a.id)}
              className={`rounded border px-1.5 py-1 text-[10px] font-medium ${
                clipEnabled && activeAxis === a.id
                  ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-300">Slice Position</span>
            <span className="font-mono text-cyan-300">
              {clipPct}% ({(clipPosM * 1000).toFixed(2)} mm)
            </span>
          </div>
          <input
            id="clipPlaneSlider"
            type="range"
            min={0}
            max={100}
            step={1}
            disabled={!clipEnabled}
            value={clipPct}
            onChange={(e) => setPercent(Number(e.target.value))}
            className="w-full accent-cyan-500 disabled:opacity-40"
          />
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            id="sliceAtSelectedBtn"
            type="button"
            disabled={!selectedTarget}
            onClick={() => {
              if (!selectedTarget) return;
              const idx = activeAxis === 'x' ? 0 : activeAxis === 'y' ? 1 : 2;
              onChangeClipping({
                axis: activeAxis,
                position: selectedTarget.worldCenter[idx],
                flip: clipFlip,
              });
            }}
            className="rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-[10px] text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            title={selectedTarget ? `Align slice to ${selectedTarget.label}` : 'Select a component or pin first'}
          >
            Slice at Selected
          </button>
          <button
            id="sliceAtDrcBtn"
            type="button"
            disabled={!activeDrcTarget}
            onClick={() => {
              if (!activeDrcTarget) return;
              const idx = activeAxis === 'x' ? 0 : activeAxis === 'y' ? 1 : 2;
              onChangeClipping({
                axis: activeAxis,
                position: activeDrcTarget.worldCenter[idx],
                flip: clipFlip,
              });
            }}
            className="rounded border border-amber-700/60 bg-amber-950/40 px-1.5 py-1 text-[10px] text-amber-200 hover:bg-amber-900/60 disabled:opacity-40"
            title={activeDrcTarget ? `Align slice to ${activeDrcTarget.label}` : 'Click a DRC violation first'}
          >
            Slice at Active DRC
          </button>
        </div>

        <button
          id="clipPlaneFlipBtn"
          type="button"
          disabled={!clipEnabled}
          onClick={() =>
            onChangeClipping({
              axis: activeAxis,
              position: clipPosM,
              flip: !clipFlip,
            })
          }
          className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] hover:bg-slate-700 disabled:opacity-40"
        >
          {clipFlip ? 'Direction: Inverted (Keep +)' : 'Direction: Standard (Keep −)'}
        </button>
      </div>
    </div>
  );
}
