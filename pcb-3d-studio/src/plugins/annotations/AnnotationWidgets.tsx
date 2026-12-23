import { useState } from 'react';
import { Widget } from '@boardui/react';
import { Check, MapPin, Trash2 } from 'lucide-react';
import type { ReviewAnnotation } from './annotationSchema';

export interface AnnotationWidgetsProps {
  annotations: ReviewAnnotation[];
  visible: boolean;
  onFocus: (targetId: string) => void;
  onToggleStatus: (id: string) => void;
  onDelete: (id: string) => void;
}

const SEVERITY_BADGE: Record<ReviewAnnotation['severity'], string> = {
  info: 'border-cyan-400/70 bg-slate-900/95 text-cyan-200',
  warning: 'border-amber-400/80 bg-amber-950/95 text-amber-200',
  critical: 'border-rose-400/80 bg-rose-950/95 text-rose-100',
};

export function AnnotationWidgets({
  annotations,
  visible,
  onFocus,
  onToggleStatus,
  onDelete,
}: AnnotationWidgetsProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  if (!visible || !annotations.length) return null;

  return (
    <>
      {annotations.map((ann) => {
        const expanded = expandedId === ann.id;
        return (
          <Widget
            key={ann.id}
            target={ann.targetId}
            anchor={ann.anchor}
            offset={[0, -10]}
            occlusion="fade"
            className="pcb-widget-pin"
          >
            <div className="relative" data-annotation-widget={ann.id}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedId(expanded ? null : ann.id);
                }}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold shadow-lg backdrop-blur ${SEVERITY_BADGE[ann.severity]} ${
                  ann.status === 'resolved' ? 'opacity-65 line-through' : ''
                }`}
                title={`${ann.category}: ${ann.title}`}
              >
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="max-w-[110px] truncate">{ann.title}</span>
              </button>

              {expanded && (
                <div
                  className="absolute bottom-full left-1/2 z-30 mb-1.5 w-60 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-900/95 p-2.5 text-[11px] text-slate-200 shadow-2xl whitespace-normal"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                      {ann.category} · {ann.severity}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 truncate">{ann.targetLabel}</span>
                  </div>
                  <div className="font-semibold text-slate-100">{ann.title}</div>
                  {ann.note && <p className="mt-1 text-[11px] text-slate-300 leading-snug">{ann.note}</p>}
                  <div className="mt-2 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => onFocus(ann.targetId)}
                      className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
                    >
                      Focus
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleStatus(ann.id)}
                      className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
                    >
                      <Check className="h-3 w-3" /> {ann.status === 'resolved' ? 'Reopen' : 'Resolve'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(ann.id)}
                      className="rounded border border-rose-500/40 bg-rose-950/40 p-0.5 text-rose-300 hover:bg-rose-900/60"
                      aria-label="Delete annotation"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Widget>
        );
      })}
    </>
  );
}
