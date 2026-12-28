import { useEffect, useMemo, useRef } from 'react';
import {
  Bookmark, Crosshair, Download, Focus, GitBranch, Highlighter, Layers, Route, Search,
  ShieldAlert, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { downloadBlobFile, downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import {
  copperIslandColor, layoutNeighborhood, neighborhood,
  type ConnNet, type ConnectivityGraph, type CopperIsland, type CopperIslandFeature,
  type CopperIslandOverlayData, type NetClass,
} from './connectivity';

export type SortKey = 'fanout' | 'name' | 'length' | 'vias' | 'warnings';

export const CLASS_COLORS: Record<NetClass, string> = {
  power: '#f87171', ground: '#94a3b8', clock: '#facc15', reset: '#fb923c',
  control: '#38bdf8', 'diff-pair': '#e879f9', bus: '#818cf8', test: '#4ade80',
  connector: '#2dd4bf', 'no-connect': '#64748b', signal: '#22d3ee', unknown: '#a3a3a3',
};
export const CLASS_BADGE: Record<NetClass, string> = {
  power: 'bg-red-950 text-red-300 border-red-800',
  ground: 'bg-slate-800 text-slate-300 border-slate-600',
  clock: 'bg-yellow-950 text-yellow-300 border-yellow-800',
  reset: 'bg-orange-950 text-orange-300 border-orange-800',
  control: 'bg-sky-950 text-sky-300 border-sky-800',
  'diff-pair': 'bg-fuchsia-950 text-fuchsia-300 border-fuchsia-800',
  bus: 'bg-indigo-950 text-indigo-300 border-indigo-800',
  test: 'bg-green-950 text-green-300 border-green-800',
  connector: 'bg-teal-950 text-teal-300 border-teal-800',
  'no-connect': 'bg-slate-900 text-slate-500 border-slate-700',
  signal: 'bg-cyan-950 text-cyan-300 border-cyan-800',
  unknown: 'bg-neutral-900 text-neutral-400 border-neutral-700',
};
const ROW_H = 38;
const LIST_H = 304;

type Graph = ConnectivityGraph;
const btnCls = 'inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700 disabled:opacity-40';
const inputCls = 'rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none';

function ClassBadge({ netClass }: { netClass: NetClass }) {
  return (
    <span className={`shrink-0 rounded border px-1 text-[9px] font-semibold uppercase ${CLASS_BADGE[netClass]}`}>
      {netClass}
    </span>
  );
}

export interface NetsTabProps {
  graph: Graph;
  filtered: ConnNet[];
  query: string; setQuery: (v: string) => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
  classFilter: NetClass | 'all'; setClassFilter: (v: NetClass | 'all') => void;
  layerFilter: string; setLayerFilter: (v: string) => void; layers: string[];
  sortKey: SortKey; setSortKey: (v: SortKey) => void;
  onlyWarnings: boolean; setOnlyWarnings: (v: boolean) => void;
  selectedNet: ConnNet | null;
  highlightedById: Map<string, string>;
  bookmarks: string[];
  scrollTop: number; setScrollTop: (v: number) => void;
  onSelect: (id: string) => void;
  onCrossProbe: (net: ConnNet) => void;
  onIsolate: (net: ConnNet) => void;
  onHighlight: (net: ConnNet) => void;
  onRemoveHighlight?: (netId: string) => void;
  onFocusElement: (id: string) => void;
  onSelectElement?: (id: string) => void;
  onIsolateLayerNames?: (layerNames: string[]) => void;
  onZoomToCopperIsland?: (net: ConnNet, island: CopperIsland) => void;
  /** Color-overlay toggle state for the selected multi-island net. */
  copperIslandOverlayOn?: boolean;
  onToggleCopperIslandOverlay?: (on: boolean) => void;
  /** Bounded overlay payload when on (legend counts / truncation). */
  copperIslandOverlayData?: CopperIslandOverlayData | null;
  onToggleBookmark: (netId: string) => void;
  onPathEndpoint: (spec: string, which: 'from' | 'to') => void;
}

function copperIslandFeatureLabel(f: CopperIslandFeature): string {
  if (f.type === 'pad' && f.refDes) return f.pin ? `${f.refDes}.${f.pin}` : f.refDes;
  if (f.type === 'hole' && f.name) return f.name;
  return `${f.type} #${f.index}`;
}

export function NetsTab(p: NetsTabProps) {
  const { graph, filtered, selectedNet } = p;
  const listRef = useRef<HTMLDivElement>(null);
  const start = Math.max(0, Math.floor(p.scrollTop / ROW_H) - 4);
  const visible = filtered.slice(start, start + Math.ceil(LIST_H / ROW_H) + 8);
  const classes = Object.keys(graph.analytics.classCounts) as NetClass[];

  useEffect(() => {
    p.setScrollTop(0);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [p.query, p.classFilter, p.layerFilter, p.sortKey, p.onlyWarnings]);

  const pinsByComponent = useMemo(() => {
    const map = new Map<string, Array<{ pinId: string; key: string; number: string; name: string; padLayers: string[] }>>();
    if (!selectedNet) return map;
    for (const pid of selectedNet.pinIds) {
      const pin = graph.pinById.get(pid);
      if (!pin) continue;
      const list = map.get(pin.componentId) ?? [];
      list.push({ pinId: pin.id, key: pin.key, number: pin.number, name: pin.name, padLayers: pin.padLayers });
      map.set(pin.componentId, list);
    }
    return map;
  }, [graph, selectedNet]);

  const diffPartner = selectedNet
    ? graph.analytics.diffPairs.find((d) => d.positiveNetId === selectedNet.id || d.negativeNetId === selectedNet.id)
    : undefined;
  const partnerNet = diffPartner
    ? graph.netById.get(diffPartner.positiveNetId === selectedNet?.id ? diffPartner.negativeNetId : diffPartner.positiveNetId)
    : undefined;
  const bus = selectedNet ? graph.analytics.buses.find((b) => b.netIds.includes(selectedNet.id)) : undefined;
  const hood = useMemo(
    () => (selectedNet ? neighborhood(graph, selectedNet.id, 2) : null),
    [graph, selectedNet],
  );

  return (
    <div className="p-2.5">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
        <input
          ref={p.searchRef}
          id="connectivity-net-search"
          data-testid="connectivity-net-search"
          type="text" value={p.query} onChange={(e) => { p.setQuery(e.target.value); p.setScrollTop(0); }}
          placeholder="Search nets…  ( / )"
          aria-label="Search nets"
          className={`${inputCls} w-full py-1.5 pl-7 pr-2`}
        />
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <select aria-label="Filter by net class" className={inputCls} value={p.classFilter}
          onChange={(e) => p.setClassFilter(e.target.value as NetClass | 'all')}>
          <option value="all">All classes</option>
          {classes.map((c) => <option key={c} value={c}>{c} ({graph.analytics.classCounts[c]})</option>)}
        </select>
        {p.layers.length > 0 && (
          <select aria-label="Filter by layer" className={inputCls} value={p.layerFilter}
            onChange={(e) => p.setLayerFilter(e.target.value)}>
            <option value="">All layers</option>
            {p.layers.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        )}
        <select aria-label="Sort nets" className={inputCls} value={p.sortKey}
          onChange={(e) => p.setSortKey(e.target.value as SortKey)}>
          <option value="fanout">Fanout</option>
          <option value="name">Name</option>
          <option value="length">Copper length</option>
          <option value="vias">Vias</option>
          <option value="warnings">Warnings</option>
        </select>
        <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
          <input type="checkbox" checked={p.onlyWarnings} onChange={(e) => p.setOnlyWarnings(e.target.checked)} />
          Warnings only
        </label>
        <span className="ml-auto text-[10px] text-slate-500">{filtered.length} nets</span>
      </div>

      {/* virtualized net list */}
      <div
        ref={listRef}
        className="mt-1.5 overflow-y-auto rounded border border-slate-800"
        style={{ height: LIST_H }}
        onScroll={(e) => p.setScrollTop((e.target as HTMLDivElement).scrollTop)}
        role="listbox" aria-label="Nets"
      >
        {filtered.length === 0 && <p className="p-3 text-slate-500">No nets match the current filters.</p>}
        <div style={{ height: filtered.length * ROW_H, position: 'relative' }}>
          {visible.map((net, i) => {
            const color = p.highlightedById.get(net.id);
            const selected = selectedNet?.id === net.id;
            return (
              <div
                key={net.id}
                data-testid="connectivity-net-row"
                data-net-id={net.id}
                role="option" aria-selected={selected}
                className={`absolute left-0 right-0 flex cursor-pointer items-center gap-1.5 px-2 ${selected ? 'bg-cyan-950/70' : 'hover:bg-slate-900'}`}
                style={{ top: (start + i) * ROW_H, height: ROW_H }}
                onClick={() => p.onSelect(net.id)}
                onDoubleClick={() => p.onCrossProbe(net)}
                title={`${net.name} — double-click to cross-probe`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-600"
                  style={{ background: color ?? CLASS_COLORS[net.netClass] }} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] font-semibold text-slate-100">{net.name}</span>
                <ClassBadge netClass={net.netClass} />
                <span className="shrink-0 font-mono text-[10px] text-slate-400" title="Pins / components">
                  {net.fanout}p·{net.degree}c
                </span>
                {net.layers.length > 0 && <span className="hidden shrink-0 text-[9px] text-slate-500 sm:inline">{net.layers.length}L</span>}
                {net.hasTestpoint && <span className="shrink-0 text-[9px] font-bold text-green-400" title={`Testpoint ${net.testpointRefDes.join(', ')}`}>TP</span>}
                {net.warnings.length > 0 && (
                  <span className="inline-flex shrink-0 items-center text-amber-400" title={net.warnings.join('; ')}>
                    <ShieldAlert className="h-3 w-3" />
                  </span>
                )}
                <button type="button" aria-label={`Highlight net ${net.name}`} className="shrink-0 rounded p-0.5 text-slate-400 hover:text-cyan-300"
                  onClick={(e) => { e.stopPropagation(); p.onHighlight(net); }}>
                  <Highlighter className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* net detail */}
      {selectedNet ? (
        <div className="mt-2 space-y-2 rounded border border-slate-800 bg-slate-900/80 p-2" data-testid="connectivity-net-detail">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-sm font-bold text-slate-50">{selectedNet.name}</span>
            <ClassBadge netClass={selectedNet.netClass} />
            <span className="text-[10px] text-slate-500">
              {selectedNet.confidence} · sources: {selectedNet.sources.join(', ')}
            </span>
            <span className="ml-auto inline-flex gap-1">
              <button type="button" className={btnCls} onClick={() => p.onCrossProbe(selectedNet)}><Crosshair className="h-3 w-3" /> Cross-probe</button>
              <button type="button" className={btnCls} onClick={() => p.onIsolate(selectedNet)}><Focus className="h-3 w-3" /> Isolate</button>
              <button type="button" className={btnCls} aria-label="Toggle bookmark" onClick={() => p.onToggleBookmark(selectedNet.id)}>
                <Bookmark className={`h-3 w-3 ${p.bookmarks.includes(selectedNet.id) ? 'fill-amber-300 text-amber-300' : ''}`} />
              </button>
              {p.highlightedById.has(selectedNet.id) && p.onRemoveHighlight && (
                <button type="button" className={btnCls} onClick={() => p.onRemoveHighlight!(selectedNet.id)}>
                  <X className="h-3 w-3" /> Unhighlight
                </button>
              )}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 text-center font-mono text-[10px]">
            {([
              ['Pins', String(selectedNet.fanout), undefined],
              ['Components', String(selectedNet.degree), undefined],
              ['Copper', `${selectedNet.traceLengthMm.toFixed(1)}mm`, undefined],
              ['Vias/Pads', `${selectedNet.viaCount}/${selectedNet.padCount}`, undefined],
              ['Layers', selectedNet.layers.join(', ') || '—', undefined],
              ['Sides', selectedNet.sides.join(', ') || '—', undefined],
              ['Copper islands',
                selectedNet.physicalIslands === null ? 'unknown' : String(selectedNet.physicalIslands),
                'Disconnected physical copper pieces within this selected net. Not logical netlist groups — see Net groups in the summary for connected component/net subgraphs.'],
              ['Testpoint', selectedNet.hasTestpoint ? selectedNet.testpointRefDes.join(', ') : 'none', undefined],
            ] as Array<[string, string, string | undefined]>).map(([label, value, title]) => (
              <div key={label} className="rounded bg-slate-950/70 px-1 py-1" title={title ?? value}>
                <div className="text-[9px] uppercase text-slate-500">{label}</div>
                <div className="truncate text-slate-100">{value}</div>
              </div>
            ))}
          </div>
          {selectedNet.warnings.length > 0 && (
            <p className="text-[11px] text-amber-300">⚠ {selectedNet.warnings.join(' · ')}</p>
          )}
          {selectedNet.physicalIslands !== null && selectedNet.physicalIslands > 1 && (
            selectedNet.copperIslands && selectedNet.copperIslands.length > 0 ? (
              <div data-testid="connectivity-copper-islands">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[10px] font-semibold uppercase text-slate-400">
                    Copper islands ({selectedNet.copperIslandsTotal ?? selectedNet.physicalIslands}) — disconnected physical copper, largest first
                  </span>
                  {p.onToggleCopperIslandOverlay && (
                    <label className="ml-auto inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-300">
                      <input
                        type="checkbox"
                        data-testid="connectivity-copper-island-overlay-toggle"
                        checked={Boolean(p.copperIslandOverlayOn)}
                        onChange={(e) => p.onToggleCopperIslandOverlay!(e.target.checked)}
                        aria-label={`Color copper islands of net ${selectedNet.name} in 3D view`}
                      />
                      Color islands in 3D
                    </label>
                  )}
                </div>
                {(selectedNet.copperIslandsTruncated ?? 0) > 0 && (
                  <p className="mt-0.5 text-[10px] text-amber-300" data-testid="connectivity-copper-islands-truncated">
                    Showing largest {selectedNet.copperIslands.length} of {selectedNet.copperIslandsTotal ?? selectedNet.physicalIslands} islands
                    {' '}({selectedNet.copperIslandsTruncated} smaller islands omitted from this list).
                  </p>
                )}
                {p.copperIslandOverlayOn && (
                  <div data-testid="connectivity-copper-island-legend" className="mt-1 rounded border border-slate-800 bg-slate-950/70 px-1.5 py-1">
                    <div className="flex max-h-24 flex-wrap gap-x-2 gap-y-0.5 overflow-y-auto">
                      {(p.copperIslandOverlayData?.islands
                        ?? selectedNet.copperIslands.map((island) => ({
                          index: island.index,
                          color: copperIslandColor(island.index),
                          featureCount: island.featureCount,
                          renderedFeatureCount: island.featureCount,
                          layers: island.layers,
                        }))).map((entry) => (
                        <span key={entry.index} className="inline-flex items-center gap-1 text-[10px] text-slate-300"
                          title={`Island ${entry.index}: ${entry.featureCount} features${entry.layers.length ? ` · ${entry.layers.join(', ')}` : ''}`}>
                          <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-slate-600"
                            style={{ background: entry.color }} aria-hidden />
                          Island {entry.index} ({entry.featureCount})
                        </span>
                      ))}
                    </div>
                    {p.copperIslandOverlayData
                      && (p.copperIslandOverlayData.truncatedIslands > 0
                        || p.copperIslandOverlayData.truncatedFeatures > 0) && (
                      <p className="mt-0.5 text-[10px] text-amber-300">
                        Overlay renders {p.copperIslandOverlayData.renderedIslands} of {p.copperIslandOverlayData.totalIslands} islands,
                        {' '}{p.copperIslandOverlayData.renderedFeatures} of {p.copperIslandOverlayData.totalFeatures} features (caps applied).
                      </p>
                    )}
                    {p.copperIslandOverlayOn && !p.copperIslandOverlayData && (
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Overlay geometry unavailable for this net (no parsed copper geometry).
                      </p>
                    )}
                  </div>
                )}
                {/* Scroll-bounded list (persisted islands cap at 64). */}
                <div className="mt-1 max-h-64 space-y-1 overflow-y-auto pr-0.5">
                {selectedNet.copperIslands.map((island) => {
                  const { bboxMm, featureCounts } = island;
                  const counts = [
                    `${featureCounts.trace} trace${featureCounts.trace === 1 ? '' : 's'}`,
                    `${featureCounts.pad} pad${featureCounts.pad === 1 ? '' : 's'}`,
                    `${featureCounts.hole} hole${featureCounts.hole === 1 ? '' : 's'}`,
                    ...(featureCounts.polygon > 0
                      ? [`${featureCounts.polygon} polygon${featureCounts.polygon === 1 ? '' : 's'}`]
                      : []),
                  ].join(' · ');
                  return (
                    <div
                      key={island.index}
                      data-testid="connectivity-copper-island"
                      data-island-index={island.index}
                      className="rounded border border-slate-800 bg-slate-950/70 px-1.5 py-1 text-[10px] text-slate-300"
                    >
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-slate-600"
                          style={{ background: copperIslandColor(island.index) }} aria-hidden />
                        <span className="font-semibold text-slate-100">
                          Island {island.index} of {selectedNet.copperIslandsTotal ?? selectedNet.physicalIslands}
                        </span>
                        <span>{island.layers.join(', ') || 'layer unknown'}</span>
                        <span className="text-slate-500">{counts}</span>
                        <span className="font-mono text-slate-500">
                          ({bboxMm.minX.toFixed(2)}, {bboxMm.minY.toFixed(2)})–({bboxMm.maxX.toFixed(2)}, {bboxMm.maxY.toFixed(2)}) mm
                          {' '}· {(bboxMm.maxX - bboxMm.minX).toFixed(2)}×{(bboxMm.maxY - bboxMm.minY).toFixed(2)} mm
                        </span>
                        {p.onZoomToCopperIsland && (
                          <button
                            type="button"
                            className={`${btnCls} ml-auto`}
                            data-testid="connectivity-copper-island-zoom"
                            aria-label={`Zoom to copper island ${island.index} of net ${selectedNet.name}`}
                            title="Zoom camera to this island's bounding box"
                            onClick={() => p.onZoomToCopperIsland!(selectedNet, island)}
                          >
                            <ZoomIn className="h-3 w-3" /> Zoom
                          </button>
                        )}
                      </div>
                      {island.features.length > 0 && (
                        <div className="mt-0.5 font-mono text-[9px] text-slate-500">
                          {island.features.map((f) => (
                            <span
                              key={`${f.type}:${f.index}`}
                              className="mr-1.5"
                              title={`${f.type} #${f.index}${f.layers.length ? ` · ${f.layers.join(', ')}` : ''} · (${f.x.toFixed(2)}, ${f.y.toFixed(2)}) mm`}
                            >
                              {copperIslandFeatureLabel(f)}
                            </span>
                          ))}
                          {island.featureCount > island.features.length && (
                            <span>+{island.featureCount - island.features.length} more</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            ) : (
              <p className="text-[10px] text-slate-500">
                Copper island membership unavailable for this analysis (recompute to populate).
              </p>
            )
          )}
          {selectedNet.evidence.length > 0 && (
            <p className="text-[10px] text-slate-500">
              Evidence: {selectedNet.evidence.map((e) => `${e.label} (${e.confidence})`).join('; ')}
            </p>
          )}
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btnCls} onClick={() => p.onPathEndpoint(selectedNet.name, 'from')}><Route className="h-3 w-3" /> Path from here</button>
            <button type="button" className={btnCls} onClick={() => p.onPathEndpoint(selectedNet.name, 'to')}><Route className="h-3 w-3" /> Path to here</button>
            {p.onIsolateLayerNames && selectedNet.layers.length > 0 && (
              <button
                type="button"
                className={btnCls}
                onClick={() => p.onIsolateLayerNames!(selectedNet.layers)}
                title={`Isolate layers: ${selectedNet.layers.join(', ')}`}
              >
                <Layers className="h-3 w-3" /> Isolate Layers
              </button>
            )}
            {partnerNet && (
              <button type="button" className={btnCls} onClick={() => p.onCrossProbe(partnerNet)}>
                <GitBranch className="h-3 w-3" /> Diff partner {partnerNet.name} (Δ{Math.abs(diffPartner!.deltaLengthMm).toFixed(2)}mm)
              </button>
            )}
            {hood && <span className="self-center text-[10px] text-slate-500">2-hop: {hood.componentIds.length} components, {hood.netIds.length} nets</span>}
          </div>
          {bus && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] text-slate-400">Bus {bus.name}:</span>
              {bus.netIds.map((id) => {
                const member = graph.netById.get(id);
                if (!member) return null;
                return (
                  <button key={id} type="button" onClick={() => p.onSelect(id)}
                    className={`rounded border px-1 font-mono text-[10px] ${id === selectedNet.id ? 'border-cyan-500 text-cyan-200' : 'border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                    {member.name}
                  </button>
                );
              })}
              {bus.missingIndices.length > 0 && <span className="text-[10px] text-amber-400">missing {bus.missingIndices.join(', ')}</span>}
            </div>
          )}
          <div className="space-y-1">
            {[...pinsByComponent.entries()].map(([compId, compPins]) => {
              const comp = graph.componentById.get(compId);
              return (
                <div key={compId} className="flex flex-wrap items-center gap-1">
                  <button type="button" className="font-mono text-[11px] font-semibold text-slate-100 hover:text-cyan-300"
                    title={`${comp?.partNumber ?? ''} ${comp?.packageName ?? ''} (${comp?.kind ?? ''})`}
                    onClick={() => { p.onFocusElement(compId); p.onSelectElement?.(compId); }}>
                    {comp?.refDes ?? compId}
                  </button>
                  <span className="text-[9px] uppercase text-slate-500">{comp?.kind}</span>
                  {compPins.map((pin) => (
                    <button key={pin.pinId} type="button"
                      className="rounded border border-slate-700 bg-slate-800 px-1 font-mono text-[10px] hover:border-cyan-500"
                      title={`${pin.key}${pin.name ? ` (${pin.name})` : ''}${pin.padLayers.length ? ` · pads ${pin.padLayers.join(', ')}` : ''}`}
                      onClick={() => { p.onFocusElement(pin.pinId); p.onSelectElement?.(pin.pinId); }}>
                      .{pin.number}{pin.name ? ` ${pin.name}` : ''}
                    </button>
                  ))}
                </div>
              );
            })}
            {pinsByComponent.size === 0 && <p className="text-slate-500">No pins recorded for this net (declared net only).</p>}
          </div>
        </div>
      ) : (
        <p className="mt-2 text-slate-500">Select a net to see its pins grouped by component, physical stats and evidence. Double-click cross-probes in 3D.</p>
      )}
    </div>
  );
}

export interface GraphTabProps {
  graph: Graph;
  centerNet: ConnNet | null;
  depth: number; setDepth: (v: number) => void;
  collapseRails: boolean; setCollapseRails: (v: boolean) => void;
  view: { x: number; y: number; k: number }; setView: (v: { x: number; y: number; k: number }) => void;
  svgRef: React.RefObject<SVGSVGElement | null>;
  dragRef: React.RefObject<{ x: number; y: number; vx: number; vy: number } | null>;
  onSelectNet: (id: string) => void;
  onCrossProbe: (net: ConnNet) => void;
  onFocusElement: (id: string) => void;
  boardName: string;
  onToast?: (msg: string) => void;
}

export function GraphTab(p: GraphTabProps) {
  const layout = useMemo(
    () => (p.centerNet
      ? layoutNeighborhood(p.graph, p.centerNet.id, p.depth, { collapsePowerGround: p.collapseRails })
      : { nodes: [], edges: [], truncated: false }),
    [p.graph, p.centerNet, p.depth, p.collapseRails],
  );
  const posByNode = useMemo(() => new Map(layout.nodes.map((n) => [n.nodeId, n])), [layout]);

  const exportSvg = () => {
    if (!p.svgRef.current) return;
    const text = new XMLSerializer().serializeToString(p.svgRef.current);
    downloadTextFile(text, `${safeFileStem(p.boardName)}-connectivity.svg`, 'image/svg+xml;charset=utf-8');
    p.onToast?.('Exported connectivity SVG');
  };
  const exportPng = () => {
    if (!p.svgRef.current) return;
    const text = new XMLSerializer().serializeToString(p.svgRef.current);
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1200; canvas.height = 900;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#020617';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) return;
          downloadBlobFile(blob, `${safeFileStem(p.boardName)}-connectivity.png`, { format: 'png' });
          p.onToast?.('Exported connectivity PNG');
        }, 'image/png');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  if (!p.centerNet) return <p className="p-3 text-slate-500">Select a net first to centre the graph.</p>;
  return (
    <div className="p-2.5" data-testid="connectivity-graph-tab">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-slate-400">Centre <span className="font-mono font-semibold text-slate-100">{p.centerNet.name}</span></span>
        <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
          Hops
          <input type="range" min={1} max={4} step={1} value={p.depth} aria-label="Graph hop depth"
            onChange={(e) => p.setDepth(Number(e.target.value))} />
          {p.depth}
        </label>
        <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
          <input type="checkbox" checked={p.collapseRails} onChange={(e) => p.setCollapseRails(e.target.checked)} />
          Collapse power/ground
        </label>
        <span className="ml-auto inline-flex gap-1">
          <button type="button" className={btnCls} aria-label="Zoom in" onClick={() => p.setView({ ...p.view, k: Math.min(4, p.view.k * 1.25) })}><ZoomIn className="h-3 w-3" /></button>
          <button type="button" className={btnCls} aria-label="Zoom out" onClick={() => p.setView({ ...p.view, k: Math.max(0.2, p.view.k / 1.25) })}><ZoomOut className="h-3 w-3" /></button>
          <button type="button" className={btnCls} onClick={() => p.setView({ x: 0, y: 0, k: 1 })}>Reset</button>
          <button type="button" className={btnCls} onClick={exportSvg}><Download className="h-3 w-3" /> SVG</button>
          <button type="button" className={btnCls} onClick={exportPng}><Download className="h-3 w-3" /> PNG</button>
        </span>
      </div>
      {layout.truncated && <p className="mt-1 text-[10px] text-amber-400">Graph sampled to {layout.nodes.length} nodes (nearest hops first) for responsiveness.</p>}
      <svg
        ref={p.svgRef}
        id="connectivity-graph"
        data-testid="connectivity-graph"
        viewBox="-340 -260 680 520"
        className="mt-1.5 h-[380px] w-full cursor-grab rounded border border-slate-800 bg-slate-950 active:cursor-grabbing"
        role="img"
        aria-label={`Connectivity graph centred on ${p.centerNet.name}, ${layout.nodes.length} nodes. Drag to pan, scroll to zoom, click a node to cross-probe.`}
        onPointerDown={(e) => { p.dragRef.current = { x: e.clientX, y: e.clientY, vx: p.view.x, vy: p.view.y }; }}
        onPointerMove={(e) => {
          const drag = p.dragRef.current;
          if (!drag) return;
          p.setView({ ...p.view, x: drag.vx + (e.clientX - drag.x), y: drag.vy + (e.clientY - drag.y) });
        }}
        onPointerUp={() => { p.dragRef.current = null; }}
        onPointerLeave={() => { p.dragRef.current = null; }}
        onWheel={(e) => {
          const factor = e.deltaY < 0 ? 1.1 : 0.9;
          p.setView({ ...p.view, k: Math.max(0.2, Math.min(4, p.view.k * factor)) });
        }}
      >
        <g transform={`translate(${p.view.x} ${p.view.y}) scale(${p.view.k})`}>
          {layout.edges.map((edge) => {
            const from = posByNode.get(edge.from);
            const to = posByNode.get(edge.to);
            if (!from || !to) return null;
            return <line key={`${edge.from}|${edge.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#334155" strokeWidth={1} />;
          })}
          {layout.nodes.map((node) => {
            const isCenter = node.ring === 0;
            const fill = node.kind === 'net'
              ? CLASS_COLORS[node.netClass ?? 'signal']
              : '#1e293b';
            const r = isCenter ? 16 : node.kind === 'net' ? 9 : 11;
            return (
              <g key={node.nodeId}
                transform={`translate(${node.x} ${node.y})`}
                className="cursor-pointer"
                onClick={() => {
                  if (node.kind === 'net') {
                    const net = p.graph.netById.get(node.id);
                    if (net) { p.onSelectNet(net.id); p.onCrossProbe(net); }
                  } else {
                    p.onFocusElement(node.id);
                  }
                }}
              >
                <title>{`${node.kind}: ${node.label} (degree ${node.degree})`}</title>
                {node.kind === 'net'
                  ? <circle r={r} fill={fill} fillOpacity={isCenter ? 1 : 0.75} stroke={isCenter ? '#fff' : '#0f172a'} strokeWidth={isCenter ? 2 : 1} />
                  : <rect x={-r} y={-r * 0.7} width={r * 2} height={r * 1.4} rx={3} fill={fill} stroke="#64748b" />}
                <text y={r + 11} textAnchor="middle" fontSize={10} fill="#cbd5e1" fontFamily="monospace">
                  {node.label.length > 18 ? `${node.label.slice(0, 17)}…` : node.label}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400" aria-label="Graph legend">
        <span>● net (colour = class)</span>
        <span>▭ component</span>
        {(Object.keys(CLASS_COLORS) as NetClass[]).slice(0, 8).map((c) => (
          <span key={c} className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: CLASS_COLORS[c] }} /> {c}
          </span>
        ))}
      </div>
    </div>
  );
}

