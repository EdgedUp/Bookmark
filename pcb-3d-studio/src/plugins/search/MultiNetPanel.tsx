import { useMemo, useState } from 'react';
import { Highlighter, Search, Trash2, X } from 'lucide-react';
import type { NetSummary } from '../../core/pluginTypes';
import type { ActiveNetHighlight } from '../../state/viewerStore';
import { detectDifferentialPairs, MULTI_NET_PALETTE } from './commandIndex';

export interface MultiNetPanelProps {
  nets: NetSummary[];
  highlightedNets: ActiveNetHighlight[];
  onHighlightNet: (netId: string, netName: string, color?: string) => void;
  onRemoveHighlight: (netId: string) => void;
  onClearAllHighlights: () => void;
  onFocusNet: (netId: string) => void;
}

export function MultiNetPanel({
  nets,
  highlightedNets,
  onHighlightNet,
  onRemoveHighlight,
  onClearAllHighlights,
  onFocusNet,
}: MultiNetPanelProps) {
  const [query, setQuery] = useState('');

  const activeById = useMemo(() => {
    const m = new Map<string, ActiveNetHighlight>();
    for (const h of highlightedNets) m.set(h.netId, h);
    return m;
  }, [highlightedNets]);

  const diffPairs = useMemo(() => detectDifferentialPairs(nets).slice(0, 6), [nets]);

  const quickRails = useMemo(() => {
    const out: NetSummary[] = [];
    for (const n of nets) {
      if (/^(GND|AGND|DGND|PGND|VSS|\+?3V3|3\.3V|\+?5V|VCC|VDD|VBAT|VBUS)$/i.test(n.name)) {
        out.push(n);
      }
      if (out.length >= 6) break;
    }
    return out;
  }, [nets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? nets.filter((n) => n.name.toLowerCase().includes(q)) : nets;
    return list.slice(0, 120);
  }, [nets, query]);

  const addWithNextColor = (net: NetSummary) => {
    onHighlightNet(net.id, net.name);
  };

  if (!nets.length) {
    return (
      <div className="p-4 text-xs text-slate-400">
        Load a board to search and highlight multiple nets simultaneously.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2.5 overflow-y-auto p-3 text-xs">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
        <input
          id="netSearchInput"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search nets (e.g., GND, 3V3, USB)..."
          className="w-full rounded border border-slate-700 bg-slate-800 py-1 pl-7 pr-2 text-xs text-slate-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none"
        />
      </div>

      {/* Active multi-net highlight tray */}
      <div className="rounded border border-slate-800 bg-slate-900/80 p-2">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <Highlighter className="h-3 w-3 text-cyan-400" /> Active Highlights ({highlightedNets.length})
          </span>
          {highlightedNets.length > 0 && (
            <button
              id="clearAllNetHighlightsBtn"
              type="button"
              onClick={onClearAllHighlights}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-950/60"
            >
              <Trash2 className="h-3 w-3" /> Clear All
            </button>
          )}
        </div>
        {highlightedNets.length > 0 ? (
          <div className="space-y-1">
            {highlightedNets.map((h) => (
              <div
                key={h.netId}
                data-highlighted-net={h.netId}
                className="flex items-center gap-2 rounded border border-slate-800 bg-slate-950/60 px-2 py-1"
              >
                <input
                  type="color"
                  aria-label={`Color for net ${h.netName}`}
                  value={h.color}
                  onChange={(e) => onHighlightNet(h.netId, h.netName, e.target.value)}
                  className="h-4 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <button
                  type="button"
                  onClick={() => onFocusNet(h.netId)}
                  className="min-w-0 flex-1 truncate text-left font-mono text-[11px] font-semibold text-slate-100 hover:text-cyan-300"
                  title={`Focus camera on ${h.netName}`}
                >
                  {h.netName}
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveHighlight(h.netId)}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                  aria-label={`Remove highlight for ${h.netName}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500">
            Click multiple nets below to color-code power rails, ground, and diff pairs simultaneously.
          </div>
        )}
      </div>

      {/* Quick power/ground & differential pair buttons */}
      {(quickRails.length > 0 || diffPairs.length > 0) && (
        <div className="space-y-1.5">
          {quickRails.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {quickRails.map((n, i) => {
                const active = activeById.has(n.id);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() =>
                      active
                        ? onRemoveHighlight(n.id)
                        : onHighlightNet(n.id, n.name, MULTI_NET_PALETTE[i % MULTI_NET_PALETTE.length])
                    }
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                      active
                        ? 'border-cyan-400 bg-cyan-950/60 text-cyan-200'
                        : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {n.name}
                  </button>
                );
              })}
            </div>
          )}
          {diffPairs.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {diffPairs.map((pair) => (
                <button
                  key={pair.label}
                  type="button"
                  onClick={() => {
                    onHighlightNet(pair.posNet.id, pair.posNet.name, '#00e5ff');
                    onHighlightNet(pair.negNet.id, pair.negNet.name, '#ff4081');
                  }}
                  className="rounded border border-fuchsia-500/40 bg-fuchsia-950/30 px-2 py-0.5 font-mono text-[10px] text-fuchsia-200 hover:bg-fuchsia-900/40"
                  title={`Highlight differential pair ${pair.posNet.name} / ${pair.negNet.name}`}
                >
                  ± {pair.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Searchable net list */}
      <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-slate-800/70 rounded border border-slate-800 bg-slate-900/80">
        {filtered.map((net) => {
          const active = activeById.get(net.id);
          return (
            <div
              key={net.id}
              data-net-row={net.id}
              className={`flex items-center justify-between gap-2 px-2 py-1.5 hover:bg-slate-800/60 ${
                active ? 'bg-slate-800/50' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => (active ? onRemoveHighlight(net.id) : addWithNextColor(net))}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-slate-600"
                  style={{ backgroundColor: active ? active.color : 'transparent' }}
                />
                <span className="truncate font-mono text-[11px] text-slate-100">{net.name}</span>
              </button>
              <span className="shrink-0 font-mono text-[10px] text-slate-500">{net.pinCount}p</span>
              <button
                type="button"
                onClick={() => {
                  if (!active) addWithNextColor(net);
                  onFocusNet(net.id);
                }}
                className="shrink-0 rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] hover:bg-slate-700"
              >
                Focus
              </button>
            </div>
          );
        })}
        {nets.length > 120 && !query.trim() && (
          <div className="p-2 text-center text-[10px] text-slate-500">
            Showing first 120 of {nets.length} nets. Type to filter.
          </div>
        )}
      </div>
    </div>
  );
}
