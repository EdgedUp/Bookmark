import { useCallback, useEffect, useRef } from 'react';
import type {
  BoardAppearanceOptions,
  BoardLightingOptions,
  LightingPreset,
  PadFinishPreset,
  SilkscreenPreset,
  SolderMaskFinish,
  SolderMaskPreset,
} from '@boardui/viewer';
import { RotateCcw, Sun, X } from 'lucide-react';
import { DEFAULT_LIGHTING, presetLighting, type ResolvedLighting } from '../utils/lightingConfig';
import { useFocusTrap } from '../hooks/useFocusTrap';

export interface AppearancePanelProps {
  open: boolean;
  appearance: BoardAppearanceOptions;
  lighting?: ResolvedLighting;
  explodeFactor: number;
  silkscreenLabelsVisible: boolean;
  onChangeAppearance: (patch: Partial<BoardAppearanceOptions>) => void;
  onChangeLighting?: (patch: Partial<BoardLightingOptions>) => void;
  onChangeExplode: (factor: number) => void;
  onToggleSilkscreenLabels: (on: boolean) => void;
  onReset: () => void;
  onClose: () => void;
}

const LIGHTING_PRESET_BUTTONS: Array<{ id: LightingPreset; label: string }> = [
  { id: 'studio-soft', label: 'Studio Soft' },
  { id: 'matte-inspection', label: 'Matte Insp.' },
  { id: 'classic', label: 'Classic' },
  { id: 'dramatic', label: 'Dramatic' },
];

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
  lighting = DEFAULT_LIGHTING,
  explodeFactor,
  silkscreenLabelsVisible,
  onChangeAppearance,
  onChangeLighting,
  onChangeExplode,
  onToggleSilkscreenLabels,
  onReset,
  onClose,
}: AppearancePanelProps) {
  // Coalesce high-frequency slider drags to one update per animation frame.
  const pendingRafRef = useRef<number | null>(null);
  const pendingFnRef = useRef<(() => void) | null>(null);
  const scheduleRaf = useCallback((fn: () => void) => {
    pendingFnRef.current = fn;
    if (pendingRafRef.current !== null) return;
    const raf = globalThis.requestAnimationFrame;
    if (!raf) {
      pendingFnRef.current = null;
      fn();
      return;
    }
    pendingRafRef.current = raf(() => {
      pendingRafRef.current = null;
      const run = pendingFnRef.current;
      pendingFnRef.current = null;
      run?.();
    });
  }, []);
  useEffect(() => {
    return () => {
      if (pendingRafRef.current !== null && globalThis.cancelAnimationFrame) {
        globalThis.cancelAnimationFrame(pendingRafRef.current);
        pendingRafRef.current = null;
      }
    };
  }, []);

  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  if (!open) return null;

  const maskPreset = appearance.solderMaskPreset ?? 'original';
  const maskFinish = appearance.solderMaskFinish ?? 'satin';
  const maskOpacity = appearance.solderMaskOpacity ?? 0.82;
  const padFinish = appearance.padFinish ?? 'original';
  const silk = appearance.silkscreenColor ?? 'original';
  const weave = appearance.fiberglassWeave !== false;

  return (
    <div
      ref={dialogRef}
      id="appearancePanel"
      role="dialog"
      data-camera-nav-ignore
      aria-label="PCB surface finish and realism controls"
      className="absolute right-3 top-3 z-30 max-h-[calc(100vh-5rem)] w-80 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900/95 p-3.5 text-xs text-slate-200 shadow-2xl backdrop-blur"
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
        {/* Quick Inspection Presets */}
        <div>
          <div className="mb-1.5 text-[11px] font-medium text-slate-300">Quick Inspection Presets</div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={onReset}
              className="rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-700"
              title="Restore default finish, lighting, and layer stack"
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeAppearance({ solderMaskOpacity: 0.16, solderMaskFinish: 'matte', fiberglassWeave: false });
                onChangeLighting?.(presetLighting('matte-inspection'));
                onChangeExplode(0.3);
                onToggleSilkscreenLabels(false);
              }}
              className="rounded border border-cyan-700/60 bg-cyan-950/50 px-2 py-1 text-[10px] text-cyan-200 hover:bg-cyan-900/60"
              title="Translucent mask, zero glare, slight Z-explode for inner copper & via inspection"
            >
              X-Ray Inner Copper
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeAppearance({ solderMaskPreset: 'matte-black', solderMaskColor: undefined, solderMaskOpacity: 0.96, solderMaskFinish: 'matte', padFinish: 'enig' });
                onChangeLighting?.(presetLighting('matte-inspection'));
                onChangeExplode(0);
                onToggleSilkscreenLabels(false);
              }}
              className="rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-700"
              title="High-contrast matte black mask with ENIG pads and no silkscreen clutter"
            >
              Mask &amp; Pads Only
            </button>
            <button
              type="button"
              onClick={() => {
                onChangeAppearance({ solderMaskOpacity: 0.45, solderMaskFinish: 'satin' });
                onChangeLighting?.(presetLighting('studio-soft'));
                onChangeExplode(0.65);
              }}
              className="rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-[10px] text-slate-200 hover:bg-slate-700"
              title="Spread Z-layers apart for stackup and via-stub review"
            >
              Exploded Stackup
            </button>
          </div>
        </div>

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

        {/* Lighting & Glare Controls */}
        {onChangeLighting && (
          <div className="space-y-2 border-t border-slate-800 pt-2.5" id="lightingControls">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
              <Sun className="h-3.5 w-3.5 text-amber-300" />
              <span>Lighting &amp; Glare</span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {LIGHTING_PRESET_BUTTONS.map((p) => {
                const active = lighting.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-lighting-preset={p.id}
                    aria-pressed={active}
                    onClick={() => onChangeLighting(presetLighting(p.id))}
                    className={`rounded border px-2 py-1 text-[10px] ${
                      active
                        ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                        : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <div className="space-y-1.5">
              <div>
                <div className="mb-0.5 flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Ambient Fill</span>
                  <span className="font-mono text-cyan-300">{lighting.ambientIntensity.toFixed(2)}</span>
                </div>
                <input
                  id="ambientLightSlider"
                  aria-label="Ambient fill light intensity"
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={lighting.ambientIntensity}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    scheduleRaf(() => onChangeLighting({ ambientIntensity: value }));
                  }}
                  className="w-full accent-cyan-500"
                />
              </div>
              <div>
                <div className="mb-0.5 flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Key Light</span>
                  <span className="font-mono text-cyan-300">{lighting.keyIntensity.toFixed(2)}</span>
                </div>
                <input
                  id="keyLightSlider"
                  aria-label="Key light intensity"
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={lighting.keyIntensity}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    scheduleRaf(() => onChangeLighting({ keyIntensity: value }));
                  }}
                  className="w-full accent-cyan-500"
                />
              </div>
              <div>
                <div className="mb-0.5 flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Under Light (Bottom)</span>
                  <span className="font-mono text-cyan-300">{lighting.underIntensity.toFixed(2)}</span>
                </div>
                <input
                  id="underLightSlider"
                  aria-label="Bottom-side under light intensity"
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={lighting.underIntensity}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    scheduleRaf(() => onChangeLighting({ underIntensity: value }));
                  }}
                  className="w-full accent-cyan-500"
                />
              </div>
              <div>
                <div className="mb-0.5 flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Reflections (Glare)</span>
                  <span className="font-mono text-cyan-300">{Math.round(lighting.environmentIntensity * 100)}%</span>
                </div>
                <input
                  id="envIntensitySlider"
                  aria-label="Environment reflection glare intensity"
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.02}
                  value={lighting.environmentIntensity}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    scheduleRaf(() => onChangeLighting({ environmentIntensity: value }));
                  }}
                  className="w-full accent-cyan-500"
                />
              </div>
              <div>
                <div className="mb-0.5 flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Exposure</span>
                  <span className="font-mono text-cyan-300">{lighting.exposure.toFixed(2)}</span>
                </div>
                <input
                  id="exposureSlider"
                  aria-label="Tone mapping exposure"
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.02}
                  value={lighting.exposure}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    scheduleRaf(() => onChangeLighting({ exposure: value }));
                  }}
                  className="w-full accent-cyan-500"
                />
              </div>
            </div>
          </div>
        )}

        {/* Layer Explode (preview hook for >explode %) */}
        <div className="border-t border-slate-800 pt-2.5">
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="text-slate-300">Layer Explode (Z-Stack)</span>
            <span className="font-mono text-cyan-300">{Math.round(explodeFactor * 100)}%</span>
          </div>
          <input
            id="explodeFactorSlider"
            aria-label="Layer explode factor"
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(explodeFactor * 100)}
            onChange={(e) => {
              const value = Number(e.target.value) / 100;
              scheduleRaf(() => onChangeExplode(value));
            }}
            className="w-full accent-cyan-500"
          />
        </div>
      </div>
    </div>
  );
}
