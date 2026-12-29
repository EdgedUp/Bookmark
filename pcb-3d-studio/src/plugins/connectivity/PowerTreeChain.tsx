import {
  powerTreeChainLabel,
  powerTreeCollapsedLabel,
  powerTreeJumperLabels,
  type PowerTreeEdge,
} from './connectivity';

/**
 * Row-detail rendering of one power-tree hop: every series element of the
 * (possibly collapsed) chain is individually clickable/highlightable, e.g.
 * `F1 (fuse/protection) → D2 (diode/rectifier) →`, with collapsed
 * intermediate nets named in the tooltip and a trailing note. Long chains
 * wrap; the full chain stays in the tooltip.
 */
export function PowerTreeChainButtons({
  edge,
  onStep,
  onClose,
  trailingArrow = true,
}: {
  edge: PowerTreeEdge;
  onStep: (kind: string, id: string, label: string) => void;
  onClose?: () => void;
  trailingArrow?: boolean;
}) {
  const collapsed = powerTreeCollapsedLabel(edge);
  const title = [
    powerTreeChainLabel(edge.viaComponents, undefined, powerTreeJumperLabels(edge)),
    collapsed,
  ].filter(Boolean).join(' · ');
  return (
    <span className="inline-flex flex-wrap items-center gap-1" title={title || undefined}>
      {edge.viaComponents.map((c, i) => (
        <span key={`${c.componentId}-${c.fromPin ?? ''}-${c.toPin ?? ''}-${i}`} className="inline-flex items-center gap-1">
          {i > 0 && <span className="text-[10px] text-slate-500">→</span>}
          <button
            type="button"
            onClick={() => {
              onStep('component', c.componentId, c.refDes);
              onClose?.();
            }}
            className="rounded border border-amber-700/60 bg-amber-950/60 px-1 py-0.5 font-mono text-[10px] text-amber-200 hover:bg-amber-900/70"
            title={`${c.refDes} (${c.role})${c.partNumber ? ` · ${c.partNumber}` : ''}${c.fromPin || c.toPin ? ` · pins ${c.fromPin ?? '?'}→${c.toPin ?? '?'}` : ''}${collapsed ? ` · ${collapsed}` : ''} — click to focus in 3D`}
          >
            {c.refDes}
          </button>
          <span className="text-[10px] text-slate-500">({c.role})</span>
        </span>
      ))}
      {(edge.viaJumpers?.length
        ? edge.viaJumpers
        : edge.viaJumperLabel
          ? [{ label: edge.viaJumperLabel, fromPinKey: edge.viaJumperFromPinKey ?? null, toPinKey: edge.viaJumperToPinKey ?? null }]
          : []).map((jumper, ji) => (
        <span key={`${jumper.label}-${ji}`} className="inline-flex items-center gap-1">
          {(edge.viaComponents.length > 0 || ji > 0) && (
            <span className="text-[10px] text-slate-500">→</span>
          )}
          <span
            data-testid="power-tree-jumper-badge"
            className="rounded border border-fuchsia-600/70 bg-fuchsia-950/60 px-1 py-0.5 font-mono text-[10px] text-fuchsia-200"
            title={`White-wire what-if jumper ${jumper.label}`
              + `${jumper.fromPinKey && jumper.toPinKey
                ? ` (${jumper.fromPinKey} → ${jumper.toPinKey})` : ''}`
              + ' — estimated, not as-built copper'}
          >
            ⤳ {jumper.label}
          </span>
          <span className="text-[10px] text-fuchsia-300/80">(what-if jumper, estimated)</span>
        </span>
      ))}
      {edge.chainTruncated && (
        <span className="text-[10px] text-amber-400" title={collapsed}>… (chain truncated)</span>
      )}
      {edge.collapsedNetNames.length > 0 && (
        <span className="text-[10px] text-slate-500" title={collapsed}>
          (via {edge.collapsedNetNames.join(' → ')})
        </span>
      )}
      {trailingArrow && <span className="text-[10px] text-slate-500">→</span>}
    </span>
  );
}

/** SVG edge-pill label segments: each chain element clickable, long chains truncated visually. */
export function powerTreePillSegments(edge: PowerTreeEdge, maxChars: number): {
  label: string;
  title: string;
} {
  const collapsed = powerTreeCollapsedLabel(edge);
  const full = [
    ...edge.viaComponents
      .map((c) => `${c.refDes} (${c.role})${c.partNumber ? ` — ${c.partNumber}` : ''}`),
    ...powerTreeJumperLabels(edge)
      .map((label) => `${label} (white-wire what-if jumper, estimated)`),
  ].join(' → ');
  return {
    label: powerTreeChainLabel(edge.viaComponents, maxChars, powerTreeJumperLabels(edge)),
    title: [full, collapsed].filter(Boolean).join(' · '),
  };
}
