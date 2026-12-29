import { Eye, EyeOff } from 'lucide-react';
import { planeHopKey, type PlaneHopMetadata } from './planeFill';
import { PLANE_PEEK_LABEL, type PlanePeekControls } from './planePeek';

/**
 * Opt-in Peek toggle for one plane hop. Honest label: the native
 * viewer highlight tints the whole net on all visible layers (not
 * just this pour); Peek also isolates plane + drill + outer pad layers
 * and restores exact layer visibility when turned off.
 */
export function PlanePeekChip({
  meta, controls, testId,
}: {
  meta: PlaneHopMetadata;
  controls: PlanePeekControls;
  testId: string;
}) {
  const active = controls.activeKey === planeHopKey(meta);
  return (
    <button
      type="button"
      data-testid={testId}
      data-plane-layer={meta.layerName}
      aria-pressed={active}
      title={`${PLANE_PEEK_LABEL}. Isolates ${meta.layerName} + drill + `
        + 'top/bottom outer pad layers; restores layer visibility '
        + 'exactly when turned off.'}
      onClick={() => controls.onToggle(meta)}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
        active
          ? 'border-fuchsia-400 bg-fuchsia-950/80 text-fuchsia-200'
          : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
      }`}
    >
      {active
        ? <EyeOff className="h-3 w-3" aria-hidden="true" />
        : <Eye className="h-3 w-3" aria-hidden="true" />}
      {active ? 'Peeking' : 'Peek'} plane {meta.layerName}
      <span className="text-slate-400">
        (native highlight tints net on all visible layers)
      </span>
    </button>
  );
}
