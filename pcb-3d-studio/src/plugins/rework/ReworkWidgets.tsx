import { Widget } from '@boardui/react';
import { Cable } from 'lucide-react';
import type { ReworkMod } from './reworkData';

export interface ReworkWidgetsProps {
  mods: readonly ReworkMod[];
  visible: boolean;
  activeModId: string | null;
  onSelectMod?: (id: string) => void;
}

/**
 * Renders 3D `<Widget>` pins directly onto start/end pads for visible
 * board modification / rework (white-wire & deadbug) entries.
 */
export function ReworkWidgets({
  mods,
  visible,
  activeModId,
  onSelectMod,
}: ReworkWidgetsProps) {
  if (!visible || mods.length === 0) return null;
  const shown = mods.filter((m) => m.visible);
  if (shown.length === 0) return null;

  return (
    <>
      {shown.map((mod) => {
        const isActive = mod.id === activeModId;
        const compSummary = mod.components.length > 0
          ? ` + ${mod.components.map((c) => c.refDes || c.value).join(', ')}`
          : '';
        return (
          <div key={mod.id}>
            {mod.fromTarget && (
              <Widget
                target={mod.fromTarget}
                anchor="top"
                offset={[0, -8]}
                occlusion="fade"
                className="pcb-widget-pin"
              >
                <button
                  type="button"
                  data-rework-widget={`${mod.id}-from`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectMod?.(mod.id);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold shadow-lg backdrop-blur ${
                    isActive
                      ? 'border-white bg-amber-500 text-slate-950 ring-2 ring-cyan-400'
                      : 'border-slate-200/80 bg-slate-900/95 text-slate-100 hover:border-amber-400'
                  }`}
                  title={`${mod.label} START (${mod.fromTarget})${compSummary}`}
                >
                  <Cable className="h-2.5 w-2.5 shrink-0" />
                  <span>{mod.label}·A</span>
                </button>
              </Widget>
            )}
            {mod.toTarget && mod.toTarget !== mod.fromTarget && (
              <Widget
                target={mod.toTarget}
                anchor="top"
                offset={[0, -8]}
                occlusion="fade"
                className="pcb-widget-pin"
              >
                <button
                  type="button"
                  data-rework-widget={`${mod.id}-to`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectMod?.(mod.id);
                  }}
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-bold shadow-lg backdrop-blur ${
                    isActive
                      ? 'border-white bg-cyan-400 text-slate-950 ring-2 ring-amber-400'
                      : 'border-cyan-400/80 bg-slate-900/95 text-cyan-200 hover:border-white'
                  }`}
                  title={`${mod.label} END (${mod.toTarget})${compSummary}`}
                >
                  <span>{mod.label}·B{compSummary}</span>
                </button>
              </Widget>
            )}
          </div>
        );
      })}
    </>
  );
}
