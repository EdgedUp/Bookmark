import { Widget } from '@boardui/react';
import { Radar } from 'lucide-react';
import type { EmcFinding } from './emcStitching';

export interface EmcWidgetsProps {
  findings: readonly EmcFinding[];
  visible: boolean;
  activeFindingId: string | null;
  redactionEnabled?: boolean;
  onSelectFinding: (f: EmcFinding) => void;
}

/** 3D hotspot pins for EMC findings, anchored to their net (capped 30). */
export function EmcWidgets({
  findings, visible, activeFindingId, redactionEnabled, onSelectFinding,
}: EmcWidgetsProps) {
  if (!visible || !findings.length) return null;
  // Pins anchor to the net, so multiple findings on one net would
  // stack invisibly: keep the worst (list is severity-sorted), but
  // always keep the active finding.
  const seen = new Set<string>();
  const pins = findings.filter((f) => {
    if (f.id === activeFindingId) { seen.add(f.netName); return true; }
    if (seen.has(f.netName)) return false;
    seen.add(f.netName);
    return true;
  }).slice(0, 30);
  return (
    <>
      {pins.map((f) => {
        const isActive = f.id === activeFindingId;
        const cls = f.severity === 'severe'
          ? 'border-rose-400/90 bg-rose-950/95 text-rose-100'
          : 'border-amber-400/80 bg-amber-950/95 text-amber-100';
        return (
          <Widget key={f.id} target={`net/${f.netName}`} anchor="top"
            offset={[0, -10]} occlusion="fade" className="pcb-widget-pin">
            <button type="button" data-emc-widget={f.id}
              onClick={(e) => { e.stopPropagation(); onSelectFinding(f); }}
              className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shadow-lg backdrop-blur ${cls} ${isActive ? 'ring-2 ring-cyan-400 scale-110' : 'hover:scale-105'}`}
              title={redactionEnabled ? f.category : `${f.category}: ${f.evidence}`}>
              <Radar className="h-2.5 w-2.5 shrink-0" />
              <span className="max-w-[90px] truncate">{f.category}</span>
              {isActive && !redactionEnabled && f.measuredMm !== null && (
                <span className="font-mono text-[9px]">{f.measuredMm.toFixed(1)}mm</span>
              )}
            </button>
          </Widget>
        );
      })}
    </>
  );
}
