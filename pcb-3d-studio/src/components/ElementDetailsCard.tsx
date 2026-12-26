import type { ElementInfo } from '@boardui/viewer';
import { Copy, Crosshair, ExternalLink, Highlighter, MapPin, Ruler, X } from 'lucide-react';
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
}: ElementDetailsCardProps) {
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
  if (coords) {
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
      className="pointer-events-auto w-72 max-h-[45vh] overflow-y-auto rounded-lg border border-slate-700 bg-slate-900/95 p-2.5 text-xs shadow-xl backdrop-blur"
    >
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-cyan-950/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-cyan-300">
              {isHovered ? `Hover · ${info.kind}` : info.kind}
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-100" title={info.id}>
            {info.id}
          </div>
        </div>
        {!isHovered && (
          <button
            type="button"
            onClick={onClose}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Clear selection"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {!isHovered && (
        <div className="mb-2 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => onFocus(info.id)}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
          >
            <Crosshair className="h-3 w-3" /> Focus
          </button>
          {coords && (
            <button
              id="copyElementCoordsBtn"
              type="button"
              onClick={() => onCopyCoords(coords, info.id)}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
              title="Copy X, Y mm coordinates to clipboard"
            >
              <Copy className="h-3 w-3" /> Copy X,Y
            </button>
          )}
          {netId && (
            <button
              type="button"
              onClick={() => onHighlightNet(netId)}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
            >
              <Highlighter className="h-3 w-3" /> Highlight Net
            </button>
          )}
          <button
            type="button"
            onClick={() => onStartPin(info)}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
          >
            <MapPin className="h-3 w-3" /> Pin Note
          </button>
          <button
            type="button"
            onClick={() => onMeasureFrom(info.id)}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
          >
            <Ruler className="h-3 w-3" /> Measure
          </button>
          {partCandidate && (
            <a
              id="pcbDecodePinLink"
              href={`../DLA%20MilSpec%20Finder.html#tab=tools&decode=${encodeURIComponent(partCandidate)}`}
              className="inline-flex items-center gap-1 rounded border border-cyan-600/50 bg-cyan-950/50 px-1.5 py-0.5 text-[10px] text-cyan-300 hover:bg-cyan-900/60"
              title="Open part number in DLA Mil-Spec PIN Decoder"
            >
              <ExternalLink className="h-3 w-3" /> Decode PIN
            </a>
          )}
        </div>
      )}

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
    </div>
  );
}
