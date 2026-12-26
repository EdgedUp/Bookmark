import { useState } from 'react';
import { Columns2, X } from 'lucide-react';

interface SplitCompareOverlayProps {
  leftLabel: string;
  rightLabel: string;
  overlayDataUrl: string;
  onClose: () => void;
}

/**
 * Interactive split-curtain overlay comparing a captured Bare Board snapshot
 * against the live interactive 3D Assembled board.
 */
export function SplitCompareOverlay({
  leftLabel,
  rightLabel,
  overlayDataUrl,
  onClose,
}: SplitCompareOverlayProps) {
  const [splitPct, setSplitPct] = useState(50);

  return (
    <div
      id="splitCompareOverlay"
      className="pointer-events-none absolute inset-0 z-10 select-none"
      aria-label="Split compare view"
    >
      <img
        src={overlayDataUrl}
        alt={leftLabel}
        className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 w-0.5 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
        style={{ left: `${splitPct}%` }}
      />
      <div className="pointer-events-auto absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/60 bg-slate-900/95 px-3 py-1 text-[11px] text-slate-200 shadow-2xl backdrop-blur">
        <Columns2 className="h-3.5 w-3.5 text-amber-300" />
        <span className="font-medium text-amber-200">{leftLabel}</span>
        <input
          type="range"
          min={5}
          max={95}
          value={splitPct}
          onChange={(e) => setSplitPct(Number(e.target.value))}
          aria-label="Split comparison divider"
          className="w-28 accent-amber-400"
        />
        <span className="font-medium text-cyan-200">{rightLabel}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close split compare"
          className="ml-1 rounded-full p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
