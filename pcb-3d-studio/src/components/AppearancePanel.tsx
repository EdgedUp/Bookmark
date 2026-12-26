import type {
  BoardAppearanceOptions,
  PadFinishPreset,
  SilkscreenPreset,
  SolderMaskFinish,
  SolderMaskPreset,
} from '@boardui/viewer';
import { RotateCcw, X } from 'lucide-react';

export interface AppearancePanelProps {
  open: boolean;
  appearance: BoardAppearanceOptions;
  explodeFactor: number;
  silkscreenLabelsVisible: boolean;
  onChangeAppearance: (patch: Partial<BoardAppearanceOptions>) => void;
  onChangeExplode: (factor: number) => void;
  onToggleSilkscreenLabels: (on: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}

const MASK_SWATCHES: Array<{ id: SolderMaskPreset; label: string; color: string }> = [
  { id: 'original', label: 'Orig', color: '#475569' },
  { id: 'green', label: 'Green', color: '#186A3B' },
  { id: 'matte-black', label: 'Black', color: '#16191F' },
  { id: 'blue', label: 'Blue', color: '#144482' },
  { id: 'red', label: 'Red', color: '#8F1D24' },
  { id: 'white', label: 'White', color: '#E8ECEF' },
  { id: 'purple', label: 'Purple', color: '#4A236A' },
  { id: 'yellow', label: 'Yellow', color: '#B78C14' },
];

const PAD_FINISHES: Array<{ id: PadFinishPreset; label: string; swatch: string }> = [
  { id: 'original', label: 'Original', swatch: '#b88a44' },
  { id: 'enig', label: 'ENIG Gold', swatch: '#D4AF37' },
  { id: 'hasl', label: 'HASL Tin', swatch: '#C0C0C0' },
  { id: 'silver', label: 'Imm. Silver', swatch: '#E2E8F0' },
  { id: 'osp', label: 'OSP Copper', swatch: '#C87544' },
];

const SILK_OPTIONS: Array<{ id: SilkscreenPreset; label: string; swatch: string }> = [
  { id: 'original', label: 'Orig', swatch: '#94a3b8' },
  { id: 'white', label: 'White', swatch: '#F8FAFC' },
  { id: 'black', label: 'Black', swatch: '#111827' },
  { id: 'yellow', label: 'Yellow', swatch: '#FACC15' },
];

export function AppearancePanel({
  open,
  appearance,
  explodeFactor,
  silkscreenLabelsVisible,
  onChangeAppearance,
  onChangeExplode,
  onToggleSilkscreenLabels,
  onReset,
  onClose,
}: AppearancePanelProps) {
  if (!open) return null;

  const maskPreset = appearance.solderMaskPreset ?? 'original';
  const maskFinish = appearance.solderMaskFinish ?? 'glossy';
  const maskOpacity = appearance.solderMaskOpacity ?? 0.82;
  const padFinish = appearance.padFinish ?? 'original';
  const silk = appearance.silkscreenColor ?? 'original';
  const weave = appearance.fiberglassWeave !== false;

  return (
    <div
      id="appearancePanel"
      role="dialog"
      data-camera-nav-ignore
      aria-label="PCB surface finish and realism controls"
      className="absolute right-3 top-3 z-30 w-80 rounded-xl border border-slate-700 bg-slate-900/95 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
          Finish &amp; Realism
        </h2>
        <div className="flex items-center gap-1">
          <button
            id="appearanceResetBtn"
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
            title="Reset all material & explode overrides"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close finish panel"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {/* Solder mask color */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-300">
            <span>Solder Mask Color</span>
            <input
              type="color"
              aria-label="Custom solder mask color"
              value={appearance.solderMaskColor || MASK_SWATCHES.find((s) => s.id === maskPreset)?.color || '#186A3B'}
              onChange={(e) => onChangeAppearance({ solderMaskColor: e.target.value, solderMaskPreset: 'green' })}
              className="h-4 w-6 cursor-pointer rounded border border-slate-600 bg-transparent p-0"
            />
          </div>
          <div className="grid grid-cols-4 gap-1">
            {MASK_SWATCHES.map((s) => {
              const active = !appearance.solderMaskColor && maskPreset === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  data-mask-preset={s.id}
                  onClick={() => onChangeAppearance({ solderMaskPreset: s.id, solderMaskColor: undefined })}
                  className={`flex items-center gap-1 rounded border px-1.5 py-1 text-[10px] ${
                    active
                      ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-500"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="truncate">{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Mask finish (clearcoat) */}
        <div>
          <div className="mb-1 text-[11px] font-medium text-slate-300">Mask Finish (Clearcoat)</div>
          <div className="grid grid-cols-3 gap-1">
            {(['glossy', 'satin', 'matte'] as SolderMaskFinish[]).map((f) => (
              <button
                key={f}
                type="button"
                data-mask-finish={f}
                onClick={() => onChangeAppearance({ solderMaskFinish: f })}
                className={`rounded border px-2 py-1 text-[11px] capitalize ${
                  maskFinish === f
                    ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Mask opacity */}
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="text-slate-300">Mask Opacity (Copper Hint)</span>
            <span className="font-mono text-cyan-300">{Math.round(maskOpacity * 100)}%</span>
          </div>
          <input
            id="maskOpacitySlider"
            type="range"
            min={45}
            max={98}
            step={1}
            value={Math.round(maskOpacity * 100)}
            onChange={(e) => onChangeAppearance({ solderMaskOpacity: Number(e.target.value) / 100 })}
            className="w-full accent-cyan-500"
          />
        </div>

        {/* Pad / copper finish */}
        <div>
          <div className="mb-1 text-[11px] font-medium text-slate-300">Pad &amp; Copper Finish</div>
          <div className="grid grid-cols-2 gap-1">
            {PAD_FINISHES.map((p) => (
              <button
                key={p.id}
                type="button"
                data-pad-finish={p.id}
                onClick={() => onChangeAppearance({ padFinish: p.id })}
                className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] ${
                  padFinish === p.id
                    ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-500"
                  style={{ backgroundColor: p.swatch }}
                />
                <span className="truncate">{p.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Silkscreen ink */}
        <div>
          <div className="mb-1 text-[11px] font-medium text-slate-300">Silkscreen Ink</div>
          <div className="grid grid-cols-4 gap-1">
            {SILK_OPTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                data-silk-preset={s.id}
                onClick={() => onChangeAppearance({ silkscreenColor: s.id })}
                className={`flex items-center justify-center gap-1 rounded border px-1.5 py-1 text-[10px] ${
                  silk === s.id
                    ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full border border-slate-500"
                  style={{ backgroundColor: s.swatch }}
                />
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* FR-4 fiberglass weave */}
        <label className="flex cursor-pointer items-center justify-between rounded border border-slate-800 bg-slate-950/50 px-2.5 py-1.5 text-[11px]">
          <span>FR-4 Fiberglass Weave Bump</span>
          <input
            id="fiberglassWeaveToggle"
            type="checkbox"
            checked={weave}
            onChange={(e) => onChangeAppearance({ fiberglassWeave: e.target.checked })}
            className="h-3.5 w-3.5 accent-cyan-500"
          />
        </label>

        {/* 3D Silkscreen RefDes projection */}
        <label className="flex cursor-pointer items-center justify-between rounded border border-slate-800 bg-slate-950/50 px-2.5 py-1.5 text-[11px]">
          <span>3D Silkscreen RefDes Labels</span>
          <input
            type="checkbox"
            checked={silkscreenLabelsVisible}
            onChange={(e) => onToggleSilkscreenLabels(e.target.checked)}
            className="h-3.5 w-3.5 accent-cyan-500"
          />
        </label>

        {/* Layer Explode (preview hook for >explode %) */}
        <div className="border-t border-slate-800 pt-2.5">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="text-slate-300">Layer Explode (Z-Stack)</span>
            <span className="font-mono text-cyan-300">{Math.round(explodeFactor * 100)}%</span>
          </div>
          <input
            id="explodeFactorSlider"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(explodeFactor * 100)}
            onChange={(e) => onChangeExplode(Number(e.target.value) / 100)}
            className="w-full accent-cyan-500"
          />
        </div>
      </div>
    </div>
  );
}
