import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera, Copy, Download, Eye, GitBranch, Highlighter, Image as ImageIcon,
  Loader2, Maximize2, RotateCcw, Route, Search, X, Zap, ZoomIn, ZoomOut,
} from 'lucide-react';
import { downloadDataUrl, downloadTextFile, safeFileStem } from '../../utils/exportPipeline';
import { getActiveExportContext } from '../../utils/exportGateway';
import {
  extractNominalVoltage,
  serializePowerTreeCsv,
  serializePowerTreeJson,
  serializePowerTreeReport,
  type ConnectivityGraph,
  type PowerTreeNode,
  type PowerTreeResult,
} from './connectivity';
import { PowerTreeChainButtons, powerTreePillSegments } from './PowerTreeChain';

export interface PowerTreeModalProps {
  tree: PowerTreeResult;
  graph: ConnectivityGraph;
  redact?: boolean;
  onClose: () => void;
  onReroot?: (netName: string) => void;
  onHighlightNets: (netIds: readonly string[], focusCompId?: string) => void;
  onStep: (kind: string, id: string, label: string) => void;
  onCopy: (text: string) => void;
  /** Activate the 3D route for the selected rail (power-edge hop
   *  feeding it, or the whole power tree for the root rail). */
  onRouteRail?: (netId: string, netName: string) => void;
  /** Export a route snapshot for the selected rail. The panel
   *  activates/builds that rail's route first and refuses to export
   *  an unrelated active route. */
  onExportRailSnapshot?: (netId: string, netName: string) => void;
  /** Snapshot export in flight: Export Snapshot is busy/disabled. */
  snapshotExporting?: boolean;
  /** Virtually removed refDes for the WHAT-IF banner on exports. */
  removedRefDes?: readonly string[];
  /** Resolved white-wire what-if jumpers assumed (toggle ON). */
  jumperCount?: number;
  scenarioName?: string | null;
}

function nodeColors(node: PowerTreeNode): { fill: string; stroke: string; badge: string } {
  if (node.depth === 0) return { fill: '#451a03', stroke: '#f59e0b', badge: '#fbbf24' };
  const v = extractNominalVoltage(node.netName);
  if (v !== null) {
    const absV = Math.abs(v);
    if (absV >= 10) return { fill: '#4c0519', stroke: '#fb7185', badge: '#fda4af' };
    if (absV >= 3.0) return { fill: '#083344', stroke: '#22d3ee', badge: '#67e8f9' };
    return { fill: '#052e16', stroke: '#34d399', badge: '#6ee7b7' };
  }
  return { fill: '#0f172a', stroke: '#64748b', badge: '#cbd5e1' };
}

function formatVoltageBadge(name: string): string | null {
  const v = extractNominalVoltage(name);
  if (v === null) return null;
  const rounded = Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, '');
  return `${rounded}V`;
}

export function PowerTreeModal({
  tree,
  graph,
  redact,
  onClose,
  onReroot,
  onHighlightNets,
  onStep,
  onCopy,
  onRouteRail,
  onExportRailSnapshot,
  snapshotExporting = false,
  removedRefDes = [],
  jumperCount = 0,
  scenarioName = null,
}: PowerTreeModalProps) {
  const [zoom, setZoom] = useState(1);
  const [search, setSearch] = useState('');
  const [selectedNetId, setSelectedNetId] = useState<string>(tree.rootNetId ?? tree.nodes[0]?.netId ?? '');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelectedNetId(tree.rootNetId ?? tree.nodes[0]?.netId ?? '');
  }, [tree.rootNetId, tree.nodes]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const q = search.trim().toLowerCase();
  const matchedIds = useMemo(() => {
    if (!q) return null;
    const set = new Set<string>();
    for (const n of tree.nodes) {
      const hit =
        n.netName.toLowerCase().includes(q) ||
        (n.viaComponentRef ?? '').toLowerCase().includes(q) ||
        (n.viaComponentPart ?? '').toLowerCase().includes(q) ||
        n.loadComponents.some((l) => l.refDes.toLowerCase().includes(q));
      if (hit) set.add(n.netId);
    }
    for (const e of tree.edges) {
      const hit =
        e.viaComponents.some((c) =>
          c.refDes.toLowerCase().includes(q) || c.partNumber.toLowerCase().includes(q)) ||
        e.collapsedNetNames.some((name) => name.toLowerCase().includes(q));
      if (hit) {
        set.add(e.fromNetId);
        set.add(e.toNetId);
      }
    }
    return set;
  }, [tree.nodes, tree.edges, q]);

  const summary = useMemo(() => {
    const layers = new Set<string>();
    let totalVias = 0;
    let totalDecaps = 0;
    let totalCopperMm = 0;
    let maxD = 0;
    let domainCount = 0;
    let missingDecapRails = 0;
    for (const n of tree.nodes) {
      if (n.depth === 0) domainCount += 1;
      if (n.depth > maxD) maxD = n.depth;
      totalVias += n.viaCount;
      const d = n.decapCount ?? 0;
      totalDecaps += d;
      if (n.pinCount >= 4 && d === 0) missingDecapRails += 1;
      totalCopperMm += n.copperLengthMm;
      for (const l of n.layers) layers.add(l);
    }
    return { maxD, domainCount, missingDecapRails, layerCount: layers.size, totalVias, totalDecaps, totalCopperMm };
  }, [tree.nodes]);

  const layout = useMemo(() => {
    const byDepth = new Map<number, PowerTreeNode[]>();
    for (const n of tree.nodes) {
      const arr = byDepth.get(n.depth) ?? [];
      arr.push(n);
      byDepth.set(n.depth, arr);
    }
    const maxRows = Math.max(1, ...Array.from(byDepth.values()).map((a) => a.length));
    const maxDepth = Math.max(0, ...Array.from(byDepth.keys()));
    const colW = 240;
    const rowH = 74;
    const nodeW = 168;
    const nodeH = 50;
    const svgW = Math.max(640, (maxDepth + 1) * colW + 48);
    const svgH = Math.max(320, maxRows * rowH + 40);
    const pos = new Map<string, { x: number; y: number }>();
    for (const [d, list] of byDepth.entries()) {
      const startY = (svgH - list.length * rowH) / 2 + (rowH - nodeH) / 2;
      list.forEach((n, idx) => {
        pos.set(n.netId, { x: 24 + d * colW, y: startY + idx * rowH });
      });
    }
    return { svgW, svgH, nodeW, nodeH, pos };
  }, [tree.nodes]);

  const selectedNode = useMemo(
    () => tree.nodes.find((n) => n.netId === selectedNetId) ?? tree.nodes[0] ?? null,
    [tree.nodes, selectedNetId],
  );

  const handleFit = () => {
    const box = scrollRef.current;
    if (!box) {
      setZoom(1);
      return;
    }
    const zx = (box.clientWidth - 32) / layout.svgW;
    const zy = (box.clientHeight - 32) / layout.svgH;
    setZoom(Math.max(0.35, Math.min(1.5, Math.min(zx, zy))));
  };

  // Live ExportGateway policy, monotonic: the local redact toggle can
  // only enable redaction, never disable the global policy, and the
  // live classification is carried through (never hardcoded).
  const livePolicy = getActiveExportContext().policy;
  const effectiveRedact = Boolean(redact) || livePolicy.redacted;
  const exportStem = effectiveRedact ? 'power-tree' : safeFileStem(tree.rootLabel || 'power-tree');
  const exportPolicy = {
    policy: {
      redacted: effectiveRedact,
      classification: livePolicy.classification,
      forbiddenTokens: livePolicy.forbiddenTokens,
    },
  };

  const handleExportSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serializer = new XMLSerializer();
    const raw = serializer.serializeToString(svg);
    downloadTextFile(raw, `${exportStem}-diagram.svg`, 'image/svg+xml;charset=utf-8', exportPolicy);
  };

  const handleExportPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', String(layout.svgW));
    clone.setAttribute('height', String(layout.svgH));
    const raw = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([raw], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = layout.svgW * scale;
        canvas.height = layout.svgH * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#020617';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0);
        const pngUrl = canvas.toDataURL('image/png');
        downloadDataUrl(pngUrl, `${exportStem}-diagram.png`, { format: 'png', ...exportPolicy });
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const handleExportCsv = () => {
    downloadTextFile(
      serializePowerTreeCsv(graph, tree, { redact: effectiveRedact, removedRefDes, jumperCount, scenarioName }),
      `${exportStem}-rails.csv`,
      'text/csv;charset=utf-8',
      exportPolicy,
    );
  };

  const handleExportJson = () => {
    downloadTextFile(
      serializePowerTreeJson(graph, tree, { redact: effectiveRedact, removedRefDes, jumperCount, scenarioName }),
      `${exportStem}-tree.json`,
      'application/json',
      exportPolicy,
    );
  };

  return (
    <div
      data-testid="power-tree-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full max-h-[92vh] w-full max-w-[96vw] flex-col overflow-hidden rounded-lg border border-amber-700/60 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/90 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
            <Zap className="h-4 w-4" /> Power Distribution Tree: {tree.rootLabel}
          </span>
          <span className="text-[11px] text-slate-400">
            {tree.nodes.length} rails · {tree.edges.length} hops · depth {summary.maxD} · {summary.totalDecaps} C · {summary.layerCount} layers · {summary.totalVias} vias · {summary.totalCopperMm.toFixed(1)} mm
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter rails / ICs…"
                aria-label="Filter power tree nodes"
                className="w-40 rounded border border-slate-700 bg-slate-900 py-0.5 pl-6 pr-1.5 text-[11px] text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-[10px]">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))} className="p-0.5 text-slate-200 hover:text-white" title="Zoom out">
                <ZoomOut className="h-3 w-3" />
              </button>
              <span className="min-w-[38px] text-center font-mono text-slate-300">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))} className="p-0.5 text-slate-200 hover:text-white" title="Zoom in">
                <ZoomIn className="h-3 w-3" />
              </button>
              <button type="button" onClick={handleFit} className="p-0.5 text-slate-200 hover:text-white" title="Fit diagram to view">
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => onHighlightNets(tree.nodes.map((n) => n.netId))}
              className="inline-flex items-center gap-1 rounded border border-amber-700/60 bg-amber-950/60 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-900/70"
            >
              <Highlighter className="h-3 w-3" /> Highlight Tree
            </button>
            <button
              type="button"
              onClick={() => onCopy(serializePowerTreeReport(graph, tree, { redact: effectiveRedact, removedRefDes, jumperCount, scenarioName }))}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
            >
              <Copy className="h-3 w-3" /> Copy
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
            >
              <Download className="h-3 w-3" /> CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700"
            >
              <Download className="h-3 w-3" /> JSON
            </button>
            <button
              type="button"
              onClick={handleExportSvg}
              className="inline-flex items-center gap-1 rounded border border-cyan-700/60 bg-cyan-950/60 px-2 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-900/70"
            >
              <Maximize2 className="h-3 w-3" /> SVG
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              className="inline-flex items-center gap-1 rounded border border-emerald-700/60 bg-emerald-950/60 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-900/70"
              title="Download high-resolution PNG diagram"
            >
              <ImageIcon className="h-3 w-3" /> PNG
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close power tree modal"
              className="inline-flex items-center rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Interactive Legend */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-800 bg-slate-900/90 px-3 py-1 text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> Root</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-400" /> ≥10V</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-cyan-400" /> 3.0–9.9V</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" /> &lt;3.0V</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-400" /> Named Supply</span>
          <span className="ml-auto text-slate-500">Scroll with Ctrl/Alt or use toolbar to zoom · Click any rail or bridge component to inspect</span>
        </div>

        {/* Domain & Health Summary Strip */}
        <div
          data-testid="power-tree-summary-strip"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-800/80 bg-slate-950/90 px-3 py-1.5 font-mono text-[10px] text-slate-300"
        >
          <span>Domains: <strong className="text-amber-300">{summary.domainCount}</strong></span>
          <span>Rails: <strong className="text-cyan-300">{tree.nodes.length}</strong></span>
          <span>Max depth: <strong className="text-slate-100">{summary.maxD}</strong></span>
          <span>Layers: <strong className="text-slate-100">{summary.layerCount}</strong></span>
          <span>Vias: <strong className="text-slate-100">{summary.totalVias}</strong></span>
          <span>Decaps: <strong className="text-emerald-300">{summary.totalDecaps}</strong></span>
          <span>Copper: <strong className="text-slate-100">{summary.totalCopperMm.toFixed(1)} mm</strong></span>
          {summary.missingDecapRails > 0 && (
            <span
              className="ml-auto rounded border border-amber-700/60 bg-amber-950/60 px-1.5 py-0.5 text-[10px] text-amber-200"
              title="Rails with 4+ pins and zero detected decoupling capacitors"
            >
              ⚠ {summary.missingDecapRails} rail(s) w/o decap
            </span>
          )}
        </div>

        {(tree.removedTerminators?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rose-800/60 bg-rose-950/40 px-3 py-1.5 text-[11px] text-rose-200">
            <span className="font-semibold">WHAT-IF removed:</span>
            {tree.removedTerminators!.map((t) => (
              <span key={`${t.fromNetId}-${t.componentId}`}>
                <span className="font-mono line-through decoration-rose-400">{t.refDes}</span>
                {' '}from {t.fromNetName} — downstream unpowered: {t.downstreamNetNames.join(', ') || 'none'}
              </span>
            ))}
          </div>
        )}

        {(removedRefDes.length > 0 || jumperCount > 0) && (
          <div data-testid="power-tree-whatif-banner"
            className="border-b border-fuchsia-800/60 bg-fuchsia-950/40 px-3 py-1.5 text-[11px] text-fuchsia-200">
            WHAT-IF: {[
              removedRefDes.length > 0
                ? `${removedRefDes.length} component(s) virtually removed (${removedRefDes.slice(0, 12).join(', ')})`
                : '',
              jumperCount > 0
                ? `${jumperCount} white-wire jumper(s) assumed (estimated)`
                : '',
            ].filter(Boolean).join(', ')} — not the as-built board
          </div>
        )}

        {/* Scrollable Diagram Canvas */}
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-auto bg-slate-950 p-4"
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              setZoom((z) => Math.max(0.35, Math.min(2.5, Number((z + (e.deltaY < 0 ? 0.12 : -0.12)).toFixed(2)))));
            }
          }}
        >
          <svg
            ref={svgRef}
            width={Math.round(layout.svgW * zoom)}
            height={Math.round(layout.svgH * zoom)}
            viewBox={`0 0 ${layout.svgW} ${layout.svgH}`}
            xmlns="http://www.w3.org/2000/svg"
            className="mx-auto block select-none"
          >
            <rect width={layout.svgW} height={layout.svgH} fill="#020617" />
            {tree.edges.map((e, idx) => {
              const a = layout.pos.get(e.fromNetId);
              const b = layout.pos.get(e.toNetId);
              if (!a || !b) return null;
              const x1 = a.x + layout.nodeW;
              const y1 = a.y + layout.nodeH / 2;
              const x2 = b.x;
              const y2 = b.y + layout.nodeH / 2;
              const mx = (x1 + x2) / 2;
              const dimmed = matchedIds !== null && !matchedIds.has(e.fromNetId) && !matchedIds.has(e.toNetId);
              return (
                <g key={`${e.fromNetId}-${e.toNetId}-${idx}`} opacity={dimmed ? 0.2 : 1}>
                  <path
                    d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke={e.viaJumperLabel ? '#e879f9' : '#f59e0b'}
                    strokeDasharray={e.viaJumperLabel ? '5 3' : undefined}
                    strokeOpacity={0.75}
                    strokeWidth={1.8}
                  />
                  <circle cx={x2} cy={y2} r={2.5} fill="#f59e0b" />
                  {(() => {
                    const pill = powerTreePillSegments(e, 26);
                    const pillW = Math.max(48, Math.min(150, pill.label.length * 5.8 + 12));
                    const truncated = pill.label !== [...e.viaComponents.map((c) => c.refDes), ...(e.viaJumperLabels?.length ? e.viaJumperLabels : e.viaJumperLabel ? [e.viaJumperLabel] : []).map((label) => `${label} (jumper)`)].join(' → ');
                    return (
                      <g>
                        <title>{pill.title}</title>
                        <rect
                          x={mx - pillW / 2}
                          y={(y1 + y2) / 2 - 11}
                          width={pillW}
                          height={15}
                          rx={3}
                          fill="#1e293b"
                          stroke="#b45309"
                          strokeWidth={0.9}
                        />
                        <text
                          x={mx}
                          y={(y1 + y2) / 2 - 0.5}
                          textAnchor="middle"
                          fill="#fde68a"
                          fontSize="9.5"
                          fontFamily="monospace"
                          fontWeight="600"
                        >
                          {truncated ? (
                            <tspan
                              className="cursor-pointer"
                              onClick={() => e.componentId && onStep('component', e.componentId, e.refDes)}
                            >
                              {pill.label}
                            </tspan>
                          ) : e.viaComponents.map((c, ci) => (
                            <tspan key={`${c.componentId}-${ci}`}>
                              {ci > 0 ? ' → ' : ''}
                              <tspan
                                className="cursor-pointer"
                                onClick={() => onStep('component', c.componentId, c.refDes)}
                              >
                                {c.refDes}
                              </tspan>
                            </tspan>
                                  ))}
                          {!truncated && e.viaJumperLabel && (
                            <tspan fill="#f0abfc">{e.viaComponents.length > 0 ? ' → ' : ''}{(e.viaJumperLabels?.length ? e.viaJumperLabels : [e.viaJumperLabel]).map((label) => `${label} (jumper)`).join(' → ')}</tspan>
                          )}
                          </text>
                      </g>
                    );
                  })()}
                </g>
              );
            })}
            {tree.nodes.map((n) => {
              const pt = layout.pos.get(n.netId);
              if (!pt) return null;
              const c = nodeColors(n);
              const badge = formatVoltageBadge(n.netName);
              const isSelected = selectedNetId === n.netId;
              const dimmed = matchedIds !== null && !matchedIds.has(n.netId);
              return (
                <g
                  key={n.netId}
                  opacity={dimmed ? 0.25 : 1}
                  className="cursor-pointer"
                  onClick={() => setSelectedNetId(n.netId)}
                  onDoubleClick={() => onStep('net', n.netId, n.netName)}
                >
                  <title>
                    {[
                      n.netName,
                      badge ? `Nominal: ${badge}` : '',
                      (() => {
                        const incoming = tree.edges.filter((e) => e.toNetId === n.netId);
                        if (incoming.length) {
                          return incoming.map((e) => `Via: ${powerTreePillSegments(e, Number.MAX_SAFE_INTEGER).title}`).join('\n');
                        }
                        return n.viaComponentRef ? `Via: ${n.viaComponentRef} (${n.viaComponentRole ?? 'power element'})` : 'Root rail';
                      })(),
                      `${n.pinCount} pins · ${n.viaCount} vias · ${n.copperLengthMm.toFixed(1)} mm`,
                      n.layers.length ? `Layers: ${n.layers.join(', ')}` : '',
                      n.loadComponents.length ? `Loads: ${n.loadComponents.slice(0, 8).map((l) => l.refDes).join(', ')}` : '',
                    ].filter(Boolean).join('\n')}
                  </title>
                  <rect
                    x={pt.x}
                    y={pt.y}
                    width={layout.nodeW}
                    height={layout.nodeH}
                    rx={6}
                    fill={c.fill}
                    stroke={isSelected ? '#ffffff' : n.estimated ? '#e879f9' : c.stroke}
                    strokeDasharray={n.estimated ? '5 3' : undefined}
                    strokeWidth={isSelected ? 2.2 : 1.3}
                  />
                  <text
                    x={pt.x + 8}
                    y={pt.y + 18}
                    fill="#f8fafc"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="monospace"
                  >
                    {n.netName.length > 18 ? `${n.netName.slice(0, 17)}…` : n.netName}
                  </text>
                  {badge && (
                    <text
                      x={pt.x + layout.nodeW - 8}
                      y={pt.y + 18}
                      textAnchor="end"
                      fill={c.badge}
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {badge}
                    </text>
                  )}
                  <text
                    x={pt.x + 8}
                    y={pt.y + 33}
                    fill="#cbd5e1"
                    fontSize="9"
                    fontFamily="monospace"
                  >
                    {n.pinCount}p · {n.viaCount}v{n.decapTotal ? ` · ${n.decapCount ?? 0}/${n.decapTotal}C` : ''} · {n.copperLengthMm.toFixed(1)}mm
                  </text>
                  <text
                    x={pt.x + 8}
                    y={pt.y + 44}
                    fill="#94a3b8"
                    fontSize="8.5"
                    fontFamily="monospace"
                  >
                    {n.loadComponents.length > 0
                      ? `Loads: ${n.loadComponents.slice(0, 4).map((l) => l.refDes).join(', ')}`
                      : n.layers.slice(0, 2).join('/')}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Selected Rail Inspector Footer */}
        {selectedNode && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 bg-slate-950 px-3 py-2 text-[11px] text-slate-300">
            <span className="font-mono font-semibold text-cyan-300">{selectedNode.netName}</span>
            {selectedNode.estimated && (
              <span data-testid="power-tree-estimated-badge"
                className="rounded border border-fuchsia-600/70 bg-fuchsia-950/60 px-1 py-px font-mono text-[9px] text-fuchsia-200"
                title={`Estimated energization${selectedNode.viaJumperLabel ? ` via white-wire jumper ${selectedNode.viaJumperLabel}` : ''}${selectedNode.islandUnknown ? '; copper-island membership unknown' : ''} — not as-built`}>
                estimated{selectedNode.viaJumperLabel ? ` via ${selectedNode.viaJumperLabel}` : ''}{selectedNode.islandUnknown ? ' · island unknown' : ''}
              </span>
            )}
            {(() => {
              const incoming = tree.edges.filter((e) => e.toNetId === selectedNode.netId);
              if (incoming.length) {
                return (
                  <span className="inline-flex flex-col gap-0.5">
                    {incoming.map((e, ei) => (
                      <span key={`${e.fromNetId}-${ei}`} className="inline-flex flex-wrap items-center gap-1 text-slate-400">
                        <span className="font-mono text-[10px]">
                          {tree.nodes.find((n) => n.netId === e.fromNetId)?.netName ?? ''} -[
                        </span>
                        <PowerTreeChainButtons edge={e} onStep={onStep} onClose={onClose} trailingArrow={false} />
                        <span className="font-mono text-[10px]">]-&gt; {selectedNode.netName}</span>
                      </span>
                    ))}
                  </span>
                );
              }
              return selectedNode.viaComponentRef ? (
                <span className="text-slate-400">
                  via{' '}
                  <button
                    type="button"
                    onClick={() => {
                      if (!selectedNode.viaComponentId) return;
                      onStep('component', selectedNode.viaComponentId, selectedNode.viaComponentRef!);
                      onClose();
                    }}
                    className="rounded border border-amber-700/60 bg-amber-950/60 px-1 py-0.5 font-mono text-[10px] text-amber-200 hover:bg-amber-900/70"
                    title="Focus bridge component in 3D"
                  >
                    {selectedNode.viaComponentRef}
                  </button>{' '}
                  ({selectedNode.viaComponentRole})
                </span>
              ) : null;
            })()}
            <span className="text-slate-400">
              {selectedNode.pinCount} pins · {selectedNode.viaCount} vias
              {' · '}
              {selectedNode.decapTotal ? (
                <span className="text-emerald-300">{selectedNode.decapCount ?? 0}/{selectedNode.decapTotal} decaps populated</span>
              ) : selectedNode.pinCount >= 4 ? (
                <span className="rounded border border-amber-700/60 bg-amber-950/60 px-1 py-0.5 text-[10px] text-amber-200">0 decaps</span>
              ) : (
                <span>0 decaps</span>
              )}
              {' · '}
              {selectedNode.copperLengthMm.toFixed(1)} mm
              {selectedNode.layers.length ? ` · ${selectedNode.layers.length} layer(s): ${selectedNode.layers.slice(0, 4).join('/')}` : ''}
            </span>
            {selectedNode.loadComponents.length > 0 && (
              <span className="inline-flex flex-wrap items-center gap-1">
                <span className="text-slate-500">Loads:</span>
                {selectedNode.loadComponents.slice(0, 8).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      onStep('component', l.id, l.refDes);
                      onClose();
                    }}
                    className="rounded border border-slate-700 bg-slate-800 px-1 font-mono text-[10px] text-slate-200 hover:border-cyan-500"
                    title={`${l.partNumber} (${l.pinCount} pins) — click to focus in 3D`}
                  >
                    {l.refDes}
                  </button>
                ))}
              </span>
            )}
            <div className="ml-auto flex items-center gap-1.5">
              {onReroot && selectedNode.depth > 0 && (
                <button
                  type="button"
                  onClick={() => onReroot(selectedNode.netName)}
                  className="inline-flex items-center gap-1 rounded border border-emerald-700/60 bg-emerald-950/60 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-900/70"
                  title={`Re-expand Power Tree rooted at ${selectedNode.netName}`}
                >
                  <GitBranch className="h-3 w-3" /> Re-root here
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onHighlightNets([selectedNode.netId]);
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded border border-amber-700/60 bg-amber-950/60 px-2 py-0.5 text-[10px] text-amber-200 hover:bg-amber-900/70"
                title="Highlight rail and return to 3D viewport"
              >
                <Eye className="h-3 w-3" /> Peek 3D
              </button>
              <button
                type="button"
                data-testid="power-tree-show-route"
                disabled={!onRouteRail}
                onClick={() => {
                  onRouteRail?.(selectedNode.netId, selectedNode.netName);
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded border border-violet-700/60 bg-violet-950/60 px-2 py-0.5 text-[10px] text-violet-200 hover:bg-violet-900/70 disabled:cursor-not-allowed disabled:opacity-40"
                title={onRouteRail
                  ? `Show the 3D route for ${selectedNode.netName}`
                  : 'Show Route in 3D is unavailable'}
              >
                <Route className="h-3 w-3" /> Show Route in 3D
              </button>
              <button
                type="button"
                data-testid="power-tree-export-snapshot"
                disabled={!onExportRailSnapshot || snapshotExporting}
                aria-busy={snapshotExporting}
                onClick={() => onExportRailSnapshot?.(selectedNode.netId, selectedNode.netName)}
                className="inline-flex items-center gap-1 rounded border border-emerald-700/60 bg-emerald-950/60 px-2 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-900/70 disabled:cursor-not-allowed disabled:opacity-40"
                title={!onExportRailSnapshot
                  ? 'Export Snapshot is unavailable'
                  : snapshotExporting
                    ? 'Exporting route snapshot…'
                    : `Build/activate the ${selectedNode.netName} route, then export its snapshot`}
              >
                {snapshotExporting
                  ? <Loader2 className="h-3 w-3 animate-spin" />
                  : <Camera className="h-3 w-3" />}
                {snapshotExporting ? 'Exporting…' : 'Export Snapshot'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onStep('net', selectedNode.netId, selectedNode.netName);
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded border border-cyan-700/60 bg-cyan-950/60 px-2 py-0.5 text-[10px] text-cyan-200 hover:bg-cyan-900/70"
              >
                Inspect Net
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
