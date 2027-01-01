import { Widget } from '@boardui/react';
import { Crosshair } from 'lucide-react';
import type { TestcovFinding } from './testCoverage';

export interface TestcovWidgetsProps {
  findings: readonly TestcovFinding[];
  visible: boolean;
  activeFindingId: string | null;
  redactionEnabled?: boolean;
  onSelectFinding: (f: TestcovFinding) => void;
}

/**
 * 3D hotspot pins for test coverage findings (capped 30). Pins anchor to the
 * finding net; multiple findings on one net (different categories /
 * locations) are kept and fanned out with offsets instead of being
 * deduped away. Under redaction the pins are hidden entirely —
 * pin position itself is board geometry.
 */
export function TestcovWidgets({
  findings, visible, activeFindingId, redactionEnabled, onSelectFinding,
}: TestcovWidgetsProps) {
  if (!visible || !findings.length || redactionEnabled) return null;
  const seen = new Set<string>();
  const pins: TestcovFinding[] = [];
  for (const f of findings) {
    if (f.netName === '(board)') continue; // board-level: no net anchor
    const key = `${f.category}|${f.netName}|${Math.round(f.xMm)},${Math.round(f.yMm)}`;
    if (f.id !== activeFindingId && seen.has(key)) continue;
    seen.add(key);
    pins.push(f);
    if (pins.length >= 30 && pins.some((p) => p.id === activeFindingId)) break;
  }
  const shown = pins.slice(0, 30);
  if (activeFindingId && !shown.some((p) => p.id === activeFindingId)) {
    const active = findings.find(
      (f) => f.id === activeFindingId && f.netName !== '(board)');
    if (active) shown[shown.length - 1] = active;
  }
  const perNetCount = new Map<string, number>();
  return (
    <>
      {shown.map((f) => {
        const isActive = f.id === activeFindingId;
        const nth = perNetCount.get(f.netName) ?? 0;
        perNetCount.set(f.netName, nth + 1);
        const offset: [number, number] = [
          (nth % 3 - 1) * 34, -10 - Math.floor(nth / 3) * 20,
        ];
        const cls = f.severity === 'severe'
          ? 'border-rose-400/90 bg-rose-950/95 text-rose-100'
          : f.severity === 'info'
            ? 'border-sky-400/80 bg-sky-950/95 text-sky-100'
            : 'border-amber-400/80 bg-amber-950/95 text-amber-100';
        return (
          <Widget key={f.id} target={`net/${f.netName}`} anchor="top"
            offset={offset} occlusion="fade" className="pcb-widget-pin">
            <button type="button" data-testcov-widget={f.id}
              aria-label={`Test coverage ${f.severity} ${f.category} on ${f.netName}`}
              onClick={(e) => { e.stopPropagation(); onSelectFinding(f); }}
              className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shadow-lg backdrop-blur ${cls} ${isActive ? 'ring-2 ring-cyan-400 scale-110' : 'hover:scale-105'}`}
              title={`${f.category}: ${f.evidence}`}>
              <Crosshair className="h-2.5 w-2.5 shrink-0" />
              <span className="max-w-[90px] truncate">{f.category}</span>
              {isActive && f.measuredMm !== null && (
                <span className="font-mono text-[9px]">{f.measuredMm.toFixed(1)}{f.measuredUnit ?? 'mm'}</span>
              )}
            </button>
          </Widget>
        );
      })}
    </>
  );
}
