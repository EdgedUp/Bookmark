import { Widget } from '@boardui/react';
import { AlertTriangle } from 'lucide-react';
import type { DrcViolation } from './drcEngine';

export interface DrcWidgetsProps {
  violations: readonly DrcViolation[];
  visible: boolean;
  activeViolationId: string | null;
  onSelectViolation: (v: DrcViolation) => void;
}

/**
 * Renders interactive 3D hotspot pins on `<board-viewer>` for DRC/DFM
 * violations that have a resolved `targetIds[0]` (capped at 30 for speed).
 */
export function DrcWidgets({
  violations,
  visible,
  activeViolationId,
  onSelectViolation,
}: DrcWidgetsProps) {
  if (!visible || violations.length === 0) return null;
  const pinned = violations.filter((v) => v.targetIds.length > 0).slice(0, 30);
  if (pinned.length === 0) return null;

  return (
    <>
      {pinned.map((v) => {
        const isActive = v.id === activeViolationId;
        const badgeCls =
          v.severity === 'error'
            ? 'border-rose-400/90 bg-rose-950/95 text-rose-100'
            : 'border-amber-400/80 bg-amber-950/95 text-amber-100';
        return (
          <Widget
            key={v.id}
            target={v.targetIds[0]}
            anchor="top"
            offset={[0, -8]}
            occlusion="fade"
            className="pcb-widget-pin"
          >
            <button
              type="button"
              data-drc-widget={v.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelectViolation(v);
              }}
              className={`relative inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shadow-lg backdrop-blur transition-transform ${badgeCls} ${
                isActive ? 'ring-2 ring-cyan-400 scale-110' : 'hover:scale-105'
              }`}
              title={`${v.rule}: ${v.message}`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-1.5 rounded-full border-2 border-cyan-400/80 animate-ping"
                />
              )}
              <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
              <span className="max-w-[90px] truncate">{v.rule}</span>
              {isActive && v.measuredMm !== undefined && (
                <span className="font-mono text-[9px] text-amber-200">
                  {v.measuredMm.toFixed(3)}{v.limitMm !== undefined ? `/${v.limitMm.toFixed(3)}` : ''}mm
                </span>
              )}
              {isActive && v.xMm !== undefined && v.yMm !== undefined && (
                <span className="font-mono text-[9px] text-cyan-200">
                  ({v.xMm.toFixed(1)},{v.yMm.toFixed(1)})
                </span>
              )}
            </button>
          </Widget>
        );
      })}
      {(() => {
        const active = violations.find((v) => v.id === activeViolationId);
        if (!active || active.targetIds.length < 2) return null;
        return (
          <Widget
            key={`${active.id}-target-b`}
            target={active.targetIds[1]}
            anchor="top"
            offset={[0, -8]}
            occlusion="fade"
            className="pcb-widget-pin"
          >
            <span
              data-testid="drc-secondary-target-pin"
              className="inline-flex items-center gap-1 rounded-full border border-cyan-400/90 bg-cyan-950/95 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-cyan-100 shadow-lg ring-1 ring-rose-400/70"
              title={`Paired offending object for ${active.rule}: ${active.targetIds[1]}`}
            >
              ⇄ {active.targetIds[1].split('/').pop() ?? 'B'}
            </span>
          </Widget>
        );
      })()}
    </>
  );
}
