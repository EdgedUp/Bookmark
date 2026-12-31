import { useState } from 'react';
import type { ElementInfo } from '@boardui/viewer';
import {
  Camera, ChevronDown, ChevronUp, Copy, Crosshair, ExternalLink, EyeOff, Highlighter, MapPin,
  Network, RotateCcw, Ruler, Wrench, X,
} from 'lucide-react';
import type { FormattedElementCoords } from '../utils/exportPipeline';

export interface ElementDetailsCardProps {
  info: ElementInfo;
  isHovered: boolean;
  coords: FormattedElementCoords | null;
  onClose: () => void;
  onFocus: (id: string) => void;
  onHighlightNet: (netId: string) => void;
  onStartPin: (info: ElementInfo) => void;
  onMeasureFrom: (id: string) => void;
  onCopyCoords: (coords: FormattedElementCoords, id: string) => void;
  /** Selected component only (never hover): What-If remove/restore,
   *  Rework DNP promotion, and ECAD cross-probe. */
  componentRefDes?: string | null;
  isManuallyRemoved?: boolean;
  inRework?: boolean;
  onToggleRemove?: () => void;
  onPromoteToRework?: () => void;
  crossProbeLabel?: string | null;
  onOpenCrossProbe?: () => void;
  /** Batch 3A next actions (selected only): Trace Power label
   *  carries the chosen net/refDes; Route Snapshot only with a
   *  live route exporter. */
  tracePowerLabel?: string | null;
  onTracePower?: () => void;
  onRouteSnapshot?: () => void;
  /** Selection Inspector: identity summary, related elements, extra
   *  next actions, collapse, and redaction masking. */
  redacted?: boolean;
  summaryLines?: string[];
  related?: Array<{ id: string; label: string; kind: string; detail?: string }>;
  onSelectRelated?: (id: string, kind: string) => void;
  extraActions?: Array<{ id: string; label: string; title: string; onClick: () => void }>;
}

export function ElementDetailsCard({
  info,
  isHovered,
  coords,
  onClose,
  onFocus,
  onHighlightNet,
  onStartPin,
  onMeasureFrom,
  onCopyCoords,
  componentRefDes = null,
  isManuallyRemoved = false,
  inRework = false,
  onToggleRemove,
  onPromoteToRework,
  crossProbeLabel = null,
  onOpenCrossProbe,
  tracePowerLabel = null,
  onTracePower,
  onRouteSnapshot,
  redacted = false,
  summaryLines = [],
  related = [],
  onSelectRelated,
  extraActions = [],
}: ElementDetailsCardProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { attributes, ...props } = info.properties as Record<string, unknown> & {
    attributes?: Record<string, string>;
  };
  const netId =
    info.kind === 'net'
      ? info.id
      : typeof props.net === 'string' && props.net.startsWith('net/')
        ? props.net
        : null;

  const partCandidate =
    (attributes && (attributes.MPN || attributes.mpn || attributes.PartNumber)) ||
    (typeof props.part === 'string' && props.part ? props.part : '');

  const rows: Array<[string, string]> = [];
  if (coords && !redacted) {
    rows.push(['Center X, Y, Z', `${coords.xyzText} mm`]);
  }
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === '') continue;
    rows.push([k, typeof v === 'object' ? JSON.stringify(v) : String(v)]);
  }
  if (attributes && typeof attributes === 'object') {
    for (const [k, v] of Object.entries(attributes)) {
      if (Object.hasOwn(props, k)) continue;
      rows.push([k, String(v)]);
    }
  }

  return (
    <div
      id="elementDetailsCard"
      data-camera-nav-ignore
      data-testid="selection-inspector"
      aria-label={isHovered ? 'Hovered element' : 'Selection inspector'}
      className="pointer-events-auto w-full max-h-[52vh] overflow-y-auto rounded-lg border border-slate-700 bg-slate-900/95 p-2.5 text-[12px] shadow-xl backdrop-blur sm:w-80"
    >
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-cyan-950/60 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-cyan-300">
              {isHovered ? `Hover · ${info.kind}` : info.kind}
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-100" title={redacted ? undefined : info.id}>
            {redacted ? 'Redacted selection' : info.id}
          </div>
          {summaryLines.length > 0 && (
            <div className="mt-0.5 text-[11px] leading-snug text-slate-400" data-testid="selection-inspector-summary">
              {redacted ? `${info.kind} selected (details redacted)` : summaryLines.join(' · ')}
            </div>
          )}
        </div>
        {!isHovered && (
          <span className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            data-testid="selection-inspector-collapse"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand selection inspector' : 'Collapse selection inspector'}
            title={collapsed ? 'Expand' : 'Collapse'}
            onClick={() => setCollapsed((v) => !v)}
            className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            aria-label="Clear selection"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          </span>
        )}
      </div>

      {!isHovered && !collapsed && (
        <div className="mb-2 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => onFocus(info.id)}
            className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Crosshair className="h-3 w-3" /> Focus
          </button>
          {componentRefDes && onToggleRemove && (
            <button
              type="button"
              data-testid="element-action-remove-restore"
              aria-pressed={isManuallyRemoved}
              aria-label={isManuallyRemoved
                ? `Restore ${componentRefDes}`
                : `Virtually remove ${componentRefDes} (what-if)`}
              title={isManuallyRemoved
                ? `Restore ${componentRefDes} (manual what-if${inRework ? '; stays removed via Rework DNP sync' : ''})`
                : `Virtually remove ${componentRefDes} (what-if; pads/copper stay)`}
              onClick={onToggleRemove}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${isManuallyRemoved ? 'border-rose-500 bg-rose-950/70 text-rose-200' : 'border-slate-700 bg-slate-800 hover:bg-slate-700'}`}
            >
              {isManuallyRemoved
                ? <><RotateCcw className="h-3 w-3" /> Restore</>
                : <><EyeOff className="h-3 w-3" /> Remove</>}
            </button>
          )}
          {componentRefDes && isManuallyRemoved && onPromoteToRework && (
            <button
              type="button"
              data-testid="element-action-rework-dnp"
              title={`Promote ${componentRefDes} to a Rework DNP (remove-component) mod; manual removal is kept`}
              onClick={onPromoteToRework}
              className="inline-flex min-h-[28px] items-center gap-1 rounded border border-amber-700/60 bg-amber-950/50 px-1.5 py-0.5 text-[11px] text-amber-200 hover:bg-amber-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Wrench className="h-3 w-3" /> Rework DNP
            </button>
          )}
          {crossProbeLabel !== null && onOpenCrossProbe && (
            <button
              type="button"
              data-testid="element-action-cross-probe"
              aria-label={crossProbeLabel
                ? `Open in ECAD Cross-Probe: ${crossProbeLabel}`
                : 'Open in ECAD Cross-Probe'}
              title={crossProbeLabel
                ? `Cross-probe ${crossProbeLabel} in ECAD Studio (same board, schematic side)`
                : 'Cross-probe the selection in ECAD Studio (same board, schematic side)'}
              onClick={onOpenCrossProbe}
              className="inline-flex min-h-[28px] items-center gap-1 rounded border border-cyan-600/50 bg-cyan-950/50 px-1.5 py-0.5 text-[11px] text-cyan-300 hover:bg-cyan-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <ExternalLink className="h-3 w-3" /> Cross-Probe
            </button>
          )}
          {tracePowerLabel && onTracePower && (
            <button
              type="button"
              data-testid="element-action-trace-power"
              title={`Open Power & Graph rooted at ${tracePowerLabel}`}
              aria-label={`Trace power from ${tracePowerLabel}`}
              onClick={onTracePower}
              className="inline-flex min-h-[28px] items-center gap-1 rounded border border-amber-600/50 bg-amber-950/50 px-1.5 py-0.5 text-[11px] text-amber-200 hover:bg-amber-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Network className="h-3 w-3" /> Trace Power · {tracePowerLabel}
            </button>
          )}
          {onRouteSnapshot && (
            <button
              type="button"
              data-testid="element-action-route-snapshot"
              title="Export the active route snapshot (MD/PDF/PNG)"
              onClick={onRouteSnapshot}
              className="inline-flex min-h-[28px] items-center gap-1 rounded border border-cyan-600/50 bg-cyan-950/50 px-1.5 py-0.5 text-[11px] text-cyan-300 hover:bg-cyan-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Camera className="h-3 w-3" /> Route Snapshot
            </button>
          )}
          {extraActions.map((action) => (
            <button
              key={action.id}
              type="button"
              data-testid={`selection-action-${action.id}`}
              title={action.title}
              onClick={action.onClick}
              className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {action.label}
            </button>
          ))}
          {coords && !redacted && (
            <button
              id="copyElementCoordsBtn"
              type="button"
              onClick={() => onCopyCoords(coords, info.id)}
              className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Copy X, Y mm coordinates to clipboard"
            >
              <Copy className="h-3 w-3" /> Copy X,Y
            </button>
          )}
          {netId && (
            <button
              type="button"
              onClick={() => onHighlightNet(netId)}
              className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              <Highlighter className="h-3 w-3" /> Highlight Net
            </button>
          )}
          <button
            type="button"
            onClick={() => onStartPin(info)}
            className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <MapPin className="h-3 w-3" /> Pin Note
          </button>
          <button
            type="button"
            onClick={() => onMeasureFrom(info.id)}
            className="inline-flex min-h-[28px] items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <Ruler className="h-3 w-3" /> Measure
          </button>
          {partCandidate && !redacted && (
            <a
              id="pcbDecodePinLink"
              href={`../DLA%20MilSpec%20Finder.html#tab=tools&decode=${encodeURIComponent(partCandidate)}`}
              className="inline-flex min-h-[28px] items-center gap-1 rounded border border-cyan-600/50 bg-cyan-950/50 px-1.5 py-0.5 text-[11px] text-cyan-300 hover:bg-cyan-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Open part number in DLA Mil-Spec PIN Decoder"
            >
              <ExternalLink className="h-3 w-3" /> Decode PIN
            </a>
          )}
        </div>
      )}

      {!collapsed && related.length > 0 && (
        <div className="mb-2" data-testid="selection-inspector-related">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
            Related
          </div>
          <div className="flex flex-wrap gap-1">
            {related.slice(0, 12).map((item, i) => (
              <button
                key={`${item.kind}-${item.id}-${i}`}
                type="button"
                disabled={!onSelectRelated || redacted}
                onClick={() => onSelectRelated?.(item.id, item.kind)}
                title={redacted ? undefined : (item.detail ?? item.label)}
                className="min-h-[28px] max-w-full truncate rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:border-cyan-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-60"
              >
                {redacted ? item.kind : item.label}
              </button>
            ))}
            {related.length > 12 && (
              <span className="inline-flex min-h-[28px] items-center px-1 text-[11px] text-slate-400">
                +{related.length - 12} more
              </span>
            )}
          </div>
        </div>
      )}
      {!collapsed && !redacted && (
      <div className="divide-y divide-slate-800/80">
        {rows.slice(0, 15).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2 py-1 text-[11px]">
            <span className="shrink-0 text-slate-400">{k}</span>
            <span className="truncate font-mono text-slate-200" title={v}>
              {v}
            </span>
          </div>
        ))}
      </div>
      )}
    </div>
  );
}
