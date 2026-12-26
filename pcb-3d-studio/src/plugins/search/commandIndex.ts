import type { LayerState } from '@boardui/viewer';
import type { BomRow, CommandEntry, NetSummary, PinSummary } from '../../core/pluginTypes';
import { fuzzyScore } from './commandParser';

export const MULTI_NET_PALETTE = [
  '#00e5ff',
  '#ffd400',
  '#ff6d00',
  '#76ff03',
  '#ff4081',
  '#b388ff',
  '#18ffff',
  '#ffab40',
] as const;

export function nextHighlightColor(usedColors: readonly string[]): string {
  return (
    MULTI_NET_PALETTE.find((c) => !usedColors.includes(c)) ??
    MULTI_NET_PALETTE[usedColors.length % MULTI_NET_PALETTE.length]
  );
}

export interface DiffPairCandidate {
  label: string;
  posNet: NetSummary;
  negNet: NetSummary;
}

/** Auto-detect differential pair candidates (`_P`/`_N`, `+/-`, `DP`/`DN`). */
export const DIFF_PAIR_PATTERNS: ReadonlyArray<{
  re: RegExp;
  negRepl: string;
  baseRepl: string;
  posSfx: string;
  negSfx: string;
  minStem?: number;
}> = [
  { re: /^(.+)_P$/i, negRepl: '$1_N', baseRepl: '$1', posSfx: '_P', negSfx: '_N' },
  { re: /^(.+)\+$/i, negRepl: '$1-', baseRepl: '$1', posSfx: '+', negSfx: '-' },
  { re: /^(.+)_POS$/i, negRepl: '$1_NEG', baseRepl: '$1', posSfx: '_POS', negSfx: '_NEG' },
  { re: /^(.+)DP$/i, negRepl: '$1DN', baseRepl: '$1', posSfx: 'DP', negSfx: 'DN' },
  { re: /^(.+)TXP$/i, negRepl: '$1TXN', baseRepl: '$1', posSfx: 'TXP', negSfx: 'TXN' },
  { re: /^(.+)RXP$/i, negRepl: '$1RXN', baseRepl: '$1', posSfx: 'RXP', negSfx: 'RXN' },
  { re: /^(.+)P$/i, negRepl: '$1N', baseRepl: '$1', posSfx: 'P', negSfx: 'N', minStem: 2 },
];

export function detectDifferentialPairs(nets: readonly NetSummary[]): DiffPairCandidate[] {
  const byName = new Map<string, NetSummary>();
  for (const n of nets) byName.set(n.name.toUpperCase(), n);
  const pairs: DiffPairCandidate[] = [];
  const used = new Set<string>();

  for (const net of nets) {
    const up = net.name.toUpperCase();
    if (used.has(up)) continue;
    for (const { re, negRepl, baseRepl, minStem } of DIFF_PAIR_PATTERNS) {
      const m = re.exec(up);
      if (!m || !m[1] || (minStem && m[1].length < minStem)) continue;
      const negKey = up.replace(re, negRepl);
      const neg = byName.get(negKey);
      if (neg && neg.id !== net.id && !used.has(negKey)) {
        used.add(up);
        used.add(negKey);
        pairs.push({
          label: net.name.replace(re, baseRepl) || net.name,
          posNet: net,
          negNet: neg,
        });
        break;
      }
    }
  }
  return pairs;
}

export interface SearchIndexInput {
  bomRows: readonly BomRow[];
  nets: readonly NetSummary[];
  pins: readonly PinSummary[];
  layers: readonly LayerState[];
  extraActions?: CommandEntry[];
  onSelectComponent: (id: string) => void;
  onJumpNet: (netId: string) => void;
  onJumpPin: (pinId: string) => void;
  onToggleLayer: (layerId: string) => void;
}

export function buildUnifiedCommandIndex(input: SearchIndexInput): CommandEntry[] {
  const items: CommandEntry[] = [];

  for (const a of input.extraActions ?? []) {
    items.push(a);
  }

  for (const row of input.bomRows) {
    items.push({
      id: `cmd:${row.id}`,
      kind: 'component',
      title: row.refDes,
      subtitle: [row.partNumber, row.packageName, row.side].filter(Boolean).join(' · '),
      badge: 'COMP',
      searchText: `${row.refDes} ${row.partNumber} ${row.packageName} ${row.side} ${Object.values(row.attributes).join(' ')} ${Object.values(row.extras).join(' ')}`.toLowerCase(),
      execute: () => input.onSelectComponent(row.id),
    });
  }

  for (const net of input.nets) {
    items.push({
      id: `cmd:${net.id}`,
      kind: 'net',
      title: net.name,
      subtitle: `${net.pinCount} pin${net.pinCount === 1 ? '' : 's'} · Highlight & Focus`,
      badge: 'NET',
      searchText: `${net.name} ${net.id}`.toLowerCase(),
      execute: () => input.onJumpNet(net.id),
    });
  }

  for (const pin of input.pins) {
    const label = `${pin.refDes}.${pin.number}`;
    items.push({
      id: `cmd:${pin.id}`,
      kind: 'pin',
      title: label,
      subtitle: [pin.name, pin.netName ? `Net: ${pin.netName}` : 'Unconnected'].filter(Boolean).join(' · '),
      badge: 'PIN',
      searchText: `${label} ${pin.refDes} ${pin.number} ${pin.name} ${pin.netName ?? ''}`.toLowerCase(),
      execute: () => input.onJumpPin(pin.id),
    });
  }

  for (const layer of input.layers) {
    items.push({
      id: `cmd:${layer.id}`,
      kind: 'layer',
      title: layer.name,
      subtitle: `${layer.visible ? 'Hide' : 'Show'} ${layer.kind === 'drill' ? 'drill' : (layer.role || '').toLowerCase()} layer`,
      badge: 'LAYER',
      searchText: `${layer.name} ${layer.role ?? layer.kind}`.toLowerCase(),
      execute: () => input.onToggleLayer(layer.id),
    });
  }

  return items;
}

export function scoreCommandEntry(entry: CommandEntry, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) {
    if (entry.kind === 'action') return 50;
    if (entry.kind === 'component') return 30;
    if (entry.kind === 'net') return 25;
    if (entry.kind === 'layer') return 20;
    return 10;
  }
  const titleScore = fuzzyScore(entry.title, q);
  if (titleScore >= 500) return titleScore;
  const terms = q.split(/\s+/).filter(Boolean);
  if (terms.every((t) => entry.searchText.includes(t))) {
    return Math.max(titleScore, 220 + (entry.kind === 'component' ? 20 : entry.kind === 'net' ? 15 : 0));
  }
  const fuzzySub = fuzzyScore(entry.searchText, q);
  return Math.max(titleScore, fuzzySub > 0 ? Math.min(200, fuzzySub) : 0);
}

export function filterAndRankCommands(
  entries: readonly CommandEntry[],
  query: string,
  kindFilter: CommandEntry['kind'] | 'all' = 'all',
  limit = 60,
): CommandEntry[] {
  const scored: Array<{ entry: CommandEntry; score: number }> = [];
  for (const entry of entries) {
    if (kindFilter !== 'all' && entry.kind !== kindFilter) continue;
    const score = scoreCommandEntry(entry, query);
    if (score > 0) scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title, 'en', { numeric: true }));
  return scored.slice(0, limit).map((s) => s.entry);
}
