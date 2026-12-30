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
}) {
  const selection = useViewerStore((s) => s.selection);
  const hovered = useViewerStore((s) => s.hovered);
  const geometryIndex = useViewerStore((s) => s.geometryIndex);
  const nets = useViewerStore((s) => s.nets);
  const highlightedNets = useViewerStore((s) => s.highlightedNets);

  const cardInfo = selection ?? hovered;
  const cardCoords = useMemo<FormattedElementCoords | null>(() => {
    if (!cardInfo || !geometryIndex) return null;
    const compId =
      typeof cardInfo.properties?.component === 'string' ? cardInfo.properties.component : null;
    const box = geometryIndex.getBox(cardInfo.id) ?? (compId ? geometryIndex.getBox(compId) : null);
    return box ? formatElementCoordsMm(box) : null;
  }, [cardInfo, geometryIndex]);

  if (!cardInfo || !hasBoard) return null;
  return (
    <div className="pointer-events-none absolute bottom-16 left-3 z-10">
      <ElementDetailsCard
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
        tracePowerLabel={selection ? tracePowerLabel : null}
        onTracePower={selection ? onTracePower : undefined}
        onRouteSnapshot={selection && hasRouteSnapshot ? onRouteSnapshot : undefined}
      />
    </div>
  );
}

/** MeasurePanel with `hoveredId` subscribed here so App never reads hover. */
export function MeasurePanelWithHover(props: Omit<ComponentProps<typeof MeasurePanelType>, 'hoveredId'>) {
  const hoveredId = useViewerStore((s) => s.hovered?.id ?? null);
  return <MeasurePanel {...props} hoveredId={hoveredId} />;
}
