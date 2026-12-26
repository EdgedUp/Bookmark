import { Widget } from '@boardui/react';
import { AlertTriangle } from 'lucide-react';
import type { PlaneSplitCrossing } from './signalAnalyzer';

export interface SignalCrossingWidgetsProps {
  crossings: readonly PlaneSplitCrossing[];
  visible: boolean;
  activeKey: string | null;
  onSelectCrossing: (crossing: PlaneSplitCrossing, key: string) => void;
}

export function crossingWidgetKey(c: PlaneSplitCrossing, idx: number): string {
  return `${c.netId}|${c.signalLayer}|${c.refPlaneLayer}|${idx}`;
}

/**
 * Renders interactive 3D hotspot pins on `<board-viewer>` for reference-plane
 * split/void crossings detected by `signals.worker.ts` (capped at 30 for speed).
 */
export function SignalCrossingWidgets({
  crossings,
  visible,
  activeKey,
  onSelectCrossing,
}: SignalCrossingWidgetsProps) {
  if (!visible || crossings.length === 0) return null;
  const pinned = crossings.slice(0, 30);

  return (
    <>
      {pinned.map((c, idx) => {
        const key = crossingWidgetKey(c, idx);
        const isActive = key === activeKey;
        const badgeCls = c.isDiffPair
          ? 'border-fuchsia-400/90 bg-fuchsia-950/95 text-fuchsia-100'
          : 'border-amber-400/80 bg-amber-950/95 text-amber-100';
        return (
          <Widget
            key={key}
            target={c.netId}
            anchor="top"
            offset={[0, -10]}
            occlusion="fade"
            className="pcb-widget-pin"
          >
            <button
              type="button"
              data-crossing-widget={key}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCrossing(c, key);
              }}
              className={`relative inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shadow-lg backdrop-blur transition-transform ${badgeCls} ${
                isActive ? 'ring-2 ring-cyan-400 scale-110' : 'hover:scale-105'
              }`}
              title={`${c.netName}: ${c.signalLayer} over ${c.reason === 'cutout-void' ? 'cutout void' : 'plane split'} on ${c.refPlaneLayer} (${c.xMm.toFixed(1)}, ${c.yMm.toFixed(1)} mm)`}
            >
              <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
              <span className="max-w-[84px] truncate">{c.netName}</span>
              <span className="font-mono text-[9px] opacity-80">
                {c.reason === 'cutout-void' ? 'Void' : 'Split'}
              </span>
            </button>
          </Widget>
        );
      })}
    </>
  );
}
