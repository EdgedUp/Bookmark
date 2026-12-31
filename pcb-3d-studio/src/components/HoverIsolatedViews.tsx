import { lazy, useMemo, type ComponentProps } from 'react';
import { ElementDetailsCard } from './ElementDetailsCard';
import type { GeometryBox } from '../core/geometryIndex';
import { computeMeasurement } from '../plugins/measure/measureMath';
import type { MeasurePanel as MeasurePanelType } from '../plugins/measure/MeasurePanel';
import { nextHighlightColor } from '../plugins/search/commandIndex';

const MeasurePanel = lazy(() =>
  import('../plugins/measure/MeasurePanel').then((m) => ({ default: m.MeasurePanel })),
);
import { useViewerStore } from '../state/viewerStore';
import {
  formatElementCoordsMm,
  type FormattedElementCoords,
} from '../utils/exportPipeline';

export function PanelFallback({ label = 'Loading panel…' }: { label?: string }) {
  return (
    <div className="flex h-full items-center justify-center p-4 text-xs text-slate-400">
      {label}
    </div>
  );
}

/** Non-blocking chip shown while a lazy 3D overlay chunk loads. */
export function OverlayLoadingFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="overlay-loading-fallback"
      className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2 rounded-full border border-slate-600/70 bg-slate-900/90 px-3 py-1 text-[11px] text-slate-200 shadow-lg"
    >
      {label}
    </div>
  );
}

/**
 * Hover isolation (step 5): the only App-tree consumers of `hovered` live in
 * these small components, each subscribing to `hovered` (and only the other
 * fields it needs) directly. App itself subscribes via useShallow excluding
 * `hovered`, so a hover commit re-renders just the card / banner / measure
 * panel instead of the whole App tree. Combined with the settle-coalesced
 * commits in viewerStore (hoverCoalesce.ts), sweeping the pointer across the
 * board no longer re-renders App per element crossed.
 */
export function MeasurePinBanner({ resolveLiveBox }: { resolveLiveBox: (id: string) => GeometryBox | null }) {
  const measureMode = useViewerStore((s) => s.measureMode);
  const pinMode = useViewerStore((s) => s.pinMode);
  const measureStartId = useViewerStore((s) => s.measureStartId);
  const measureEndId = useViewerStore((s) => s.measureEndId);
  const measureUnit = useViewerStore((s) => s.measureUnit);
  const hovered = useViewerStore((s) => s.hovered);

  const hoverSnapPreview = useMemo(() => {
    if (!measureMode || !measureStartId || measureEndId || !hovered) return null;
    if (hovered.id === measureStartId) return null;
    const hoveredComp =
      typeof hovered.properties?.component === 'string' ? hovered.properties.component : null;
    const startBox = resolveLiveBox(measureStartId);
    const endBox = resolveLiveBox(hovered.id) ?? (hoveredComp ? resolveLiveBox(hoveredComp) : null);
    if (!startBox || !endBox) return null;
    const m = computeMeasurement(measureStartId, hovered.id, startBox, endBox);
    const factor = measureUnit === 'mils' ? 1 / 0.0254 : 1;
    const u = measureUnit === 'mils' ? 'mil' : 'mm';
    const d = measureUnit === 'mils' ? 1 : 2;
    return `Preview → ${hovered.id}: XY ${(m.xyDistanceMm * factor).toFixed(d)} ${u} · 3D ${(m.euclideanMm * factor).toFixed(d)} ${u} · Clear ${(m.clearance3dMm * factor).toFixed(d)} ${u}`;
  }, [resolveLiveBox, hovered, measureEndId, measureMode, measureStartId, measureUnit]);

  if (!measureMode && !pinMode) return null;
  return (
    <div
      data-testid={measureMode && hoverSnapPreview ? 'measure-hover-preview' : undefined}
      className={`pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border bg-slate-950/90 px-3 py-1 text-[11px] font-medium shadow-lg ${
        measureMode && hoverSnapPreview
          ? 'border-cyan-400/80 text-cyan-200'
          : 'border-amber-400/70 text-amber-200'
      }`}
    >
      {measureMode
        ? hoverSnapPreview
          ? hoverSnapPreview
          : measureStartId && !measureEndId
            ? 'Measurement Mode: click second pin, pad, or component (Point B)'
            : 'Measurement Mode: click first pin, pad, or component (Point A)'
        : 'Click-to-Pin Mode: click any component, pin, or pad to target a review note'}
    </div>
  );
}

export function HoverSelectionCard({
  hasBoard,
  onClose,
  onFocus,
  highlightNet,
  onCopyCoords,
  selectedRefDes = null,
  selectedManuallyRemoved = false,
  selectedInRework = false,
  onToggleSelectedRemove,
  onPromoteSelectedToRework,
  crossProbeLabel = null,
  onOpenCrossProbe,
  tracePowerLabel = null,
  onTracePower,
  hasRouteSnapshot = false,
  onRouteSnapshot,
  accessory = null,
  onClearAccessory,
  onFocusAccessory,
  onAddItineraryStop,
  onAddAccessoryAnchored,
  onSelectRelated,
}: {
  hasBoard: boolean;
  onClose: () => void;
  onFocus: (id: string) => void;
  highlightNet: (netId: string, netName: string, color?: string) => void;
  onCopyCoords: (coords: FormattedElementCoords, id: string) => void;
  /** Selected-component actions (Batch 2A); hidden on hover. */
  selectedRefDes?: string | null;
  selectedManuallyRemoved?: boolean;
  selectedInRework?: boolean;
  onToggleSelectedRemove?: () => void;
  onPromoteSelectedToRework?: () => void;
  crossProbeLabel?: string | null;
  onOpenCrossProbe?: () => void;
  tracePowerLabel?: string | null;
  onTracePower?: () => void;
  hasRouteSnapshot?: boolean;
  onRouteSnapshot?: () => void;
  accessory?: { id: string; label: string; side: string; anchorLabel: string; locked?: boolean; visible: boolean } | null;
  onClearAccessory?: () => void;
  onFocusAccessory?: (id: string) => void;
  onAddItineraryStop?: (info: import('@boardui/viewer').ElementInfo) => void;
  onAddAccessoryAnchored?: (refDes: string) => void;
  onSelectRelated?: (id: string, kind: string) => void;
}) {
  const selection = useViewerStore((s) => s.selection);
  const hovered = useViewerStore((s) => s.hovered);
  const geometryIndex = useViewerStore((s) => s.geometryIndex);
  const nets = useViewerStore((s) => s.nets);
  const highlightedNets = useViewerStore((s) => s.highlightedNets);
  const bomRows = useViewerStore((s) => s.bomRows);
  const pins = useViewerStore((s) => s.pins);
  const layers = useViewerStore((s) => s.layers);
  const redacted = useViewerStore((s) => s.redactionEnabled);

  const cardInfo = selection ?? hovered;
  const cardCoords = useMemo<FormattedElementCoords | null>(() => {
    if (!cardInfo || !geometryIndex) return null;
    const compId =
      typeof cardInfo.properties?.component === 'string' ? cardInfo.properties.component : null;
    const box = geometryIndex.getBox(cardInfo.id) ?? (compId ? geometryIndex.getBox(compId) : null);
    return box ? formatElementCoordsMm(box) : null;
  }, [cardInfo, geometryIndex]);

  const related = useMemo(() => {
    if (!selection) return [];
    const out: Array<{ id: string; label: string; kind: string; detail?: string }> = [];
    const compId = typeof selection.properties?.component === 'string'
      ? selection.properties.component : null;
    if (selection.kind === 'component' || compId) {
      const row = bomRows.find((r) => r.id === (compId ?? selection.id));
      if (row) {
        for (const pin of pins.filter((pn) => pn.componentId === row.id || pn.refDes === row.refDes).slice(0, 8)) {
          out.push({ id: pin.id, label: `${row.refDes}.${pin.number}`, kind: 'pin', detail: pin.netName ?? undefined });
        }
        for (const netName of row.nets.slice(0, 6)) {
          const net = nets.find((n) => n.name === netName);
          if (net) out.push({ id: net.id, label: netName, kind: 'net' });
        }
      }
    } else if (selection.kind === 'net') {
      const net = nets.find((n) => n.id === selection.id);
      const seen = new Set<string>();
      for (const pin of pins.filter((pn) => pn.netId === selection.id || (net && pn.netName === net.name))) {
        if (seen.has(pin.componentId)) continue;
        seen.add(pin.componentId);
        out.push({ id: pin.componentId, label: pin.refDes, kind: 'component', detail: `${pin.refDes}.${pin.number}` });
        if (out.length >= 12) break;
      }
    } else if (selection.kind === 'layer') {
      for (const layer of layers.slice(0, 12)) {
        out.push({ id: layer.id, label: layer.name ?? layer.id, kind: 'layer' });
      }
    }
    return out;
  }, [selection, bomRows, pins, nets, layers]);
  const summaryLines = useMemo(() => {
    if (!selection) return [];
    const lines: string[] = [selection.kind];
    const compId = typeof selection.properties?.component === 'string'
      ? selection.properties.component : null;
    const row = bomRows.find((r) => r.id === (compId ?? selection.id));
    if (row) lines.push(row.side, row.packageName, row.populate, `${row.pinCount} pins`);
    const pin = pins.find((pn) => pn.id === selection.id);
    if (pin) lines.push(`${pin.refDes}.${pin.number}`, pin.netName ?? 'no net');
    const net = nets.find((n) => n.id === selection.id);
    if (net) lines.push(`${net.pinCount} pins`);
    const layerName = typeof selection.properties?.layer === 'string'
      ? selection.properties.layer : null;
    if (layerName) lines.push(layerName);
    if (selectedManuallyRemoved) lines.push('virtually removed');
    if (selectedInRework) lines.push('Rework DNP');
    return lines.filter(Boolean);
  }, [selection, bomRows, pins, nets, selectedManuallyRemoved, selectedInRework]);

  if (!hasBoard) return null;
  // Accessory inspector stacks with (never hides behind) the
  // selection/hover card: accessory selection is independent state.
  const accessoryCard = accessory ? (
        <div
          data-testid="accessory-inspector"
          aria-label="Accessory inspector"
          className="pointer-events-auto w-full rounded-lg border border-slate-700 bg-slate-900/95 p-2.5 text-[12px] shadow-xl backdrop-blur sm:w-80"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="rounded bg-emerald-950/60 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-emerald-300">
                Accessory
              </span>
              <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-100">
                {redacted ? 'Redacted accessory' : accessory.label}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {redacted ? 'details redacted' : `${accessory.side} · ${accessory.anchorLabel}${accessory.locked ? ' · locked' : ''}${accessory.visible ? '' : ' · hidden'}`}
              </div>
            </div>
            {onClearAccessory && (
              <button type="button" onClick={onClearAccessory} aria-label="Clear accessory selection"
                className="inline-flex min-h-[28px] min-w-[28px] items-center justify-center rounded text-slate-400 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
                ×
              </button>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {onFocusAccessory && (
              <button type="button" data-testid="accessory-action-focus" onClick={() => onFocusAccessory(accessory.id)}
                className="min-h-[28px] rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
                Focus
              </button>
            )}
            <button type="button" data-testid="accessory-action-models"
              onClick={() => useViewerStore.getState().setActiveTab('models')}
              className="min-h-[28px] rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
              Fit / Models
            </button>
          </div>
        </div>
  ) : null;
  if (!cardInfo) {
    return accessoryCard ? (
      <div className="pointer-events-none absolute bottom-16 left-3 right-3 z-10 sm:right-auto">
        {accessoryCard}
      </div>
    ) : null;
  }
  return (
    <div className="pointer-events-none absolute bottom-16 left-3 right-3 z-10 flex max-h-[70vh] flex-col gap-1.5 overflow-y-auto sm:right-auto">
      {accessoryCard}
      <ElementDetailsCard
        key={`${selection ? 'sel' : 'hov'}-${cardInfo.kind}-${cardInfo.id}`}
        info={cardInfo}
        isHovered={!selection && Boolean(hovered)}
        coords={cardCoords}
        onClose={onClose}
        onFocus={onFocus}
        onHighlightNet={(netId) => {
          const net = nets.find((n) => n.id === netId);
          const used = highlightedNets.map((h) => h.color);
          highlightNet(netId, net?.name ?? netId.replace(/^net\//, ''), nextHighlightColor(used));
          useViewerStore.getState().setActiveTab('nets');
        }}
        onStartPin={() => useViewerStore.getState().setActiveTab('annotations')}
        onMeasureFrom={(id) => {
          const store = useViewerStore.getState();
          store.setMeasureMode(true);
          store.setMeasurePoints(id, null, null);
          store.setActiveTab('measure');
        }}
        onCopyCoords={onCopyCoords}
        componentRefDes={selection ? selectedRefDes : null}
        isManuallyRemoved={selectedManuallyRemoved}
        inRework={selectedInRework}
        onToggleRemove={selection ? onToggleSelectedRemove : undefined}
        onPromoteToRework={selection ? onPromoteSelectedToRework : undefined}
        crossProbeLabel={selection ? crossProbeLabel : null}
        onOpenCrossProbe={selection ? onOpenCrossProbe : undefined}
        tracePowerLabel={selection && !redacted ? tracePowerLabel : null}
        onTracePower={selection ? onTracePower : undefined}
        onRouteSnapshot={selection && hasRouteSnapshot ? onRouteSnapshot : undefined}
        redacted={redacted}
        summaryLines={selection ? summaryLines : []}
        related={selection ? related : []}
        onSelectRelated={onSelectRelated}
        extraActions={selection ? [
          ...(onAddItineraryStop
            && (selection.kind === 'component' || selection.kind === 'pin' || selection.kind === 'net')
            ? [{
            id: 'itinerary-stop',
            label: 'Add itinerary stop',
            title: 'Append this selection to the Rework Verification Itinerary',
            onClick: () => onAddItineraryStop(selection),
          }] : []),
          ...(selectedRefDes && onAddAccessoryAnchored ? [{
            id: 'add-accessory',
            label: 'Add accessory',
            title: 'Anchor the next imported accessory to this component',
            onClick: () => onAddAccessoryAnchored(selectedRefDes),
          }] : []),
          {
            id: 'open-bom',
            label: 'Parts',
            title: 'Open Parts (BOM)',
            onClick: () => useViewerStore.getState().setActiveTab('bom'),
          },
          {
            id: 'open-layers',
            label: 'Layers',
            title: 'Open Layers',
            onClick: () => useViewerStore.getState().setActiveTab('layers'),
          },
        ] : []}
      />
    </div>
  );
}

/** MeasurePanel with `hoveredId` subscribed here so App never reads hover. */
export function MeasurePanelWithHover(props: Omit<ComponentProps<typeof MeasurePanelType>, 'hoveredId'>) {
  const hoveredId = useViewerStore((s) => s.hovered?.id ?? null);
  return <MeasurePanel {...props} hoveredId={hoveredId} />;
}
