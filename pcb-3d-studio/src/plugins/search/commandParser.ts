import type {
  PadFinishPreset,
  SilkscreenPreset,
  SolderMaskFinish,
  SolderMaskPreset,
} from '@boardui/viewer';
import type { CommandEntry } from '../../core/pluginTypes';

export type ExportKind =
  | 'png'
  | 'png-transparent'
  | 'png-pair'
  | 'glb'
  | 'bom-csv'
  | 'bom-xls'
  | 'netlist-json'
  | 'netlist-csv'
  | 'coords-csv';

export type ParsedSuperCommand =
  | { type: 'focus'; target: string }
  | { type: 'net'; name: string; color?: string }
  | { type: 'clear-nets' }
  | { type: 'explode'; percent: number }
  | { type: 'slice'; axis: 'x' | 'y' | 'z' | 'off'; percent?: number; flip?: boolean }
  | { type: 'labels'; mode: 'on' | 'off' | 'toggle' }
  | { type: 'procedural'; mode: 'on' | 'off' | 'toggle' }
  | { type: 'drc' }
  | { type: 'assembly' }
  | { type: 'view'; preset: 'top' | 'bottom' | 'iso' | 'fit' }
  | { type: 'xray'; mode: 'on' | 'off' | 'toggle' }
  | { type: 'hide-layer'; query: string }
  | { type: 'show-layer'; query: string }
  | { type: 'isolate-layer'; query: string }
  | { type: 'layers-reset' }
  | { type: 'finish'; preset: PadFinishPreset }
  | { type: 'mask'; preset: SolderMaskPreset; finish?: SolderMaskFinish }
  | { type: 'silk'; preset: SilkscreenPreset }
  | { type: 'export'; kind: ExportKind }
  | { type: 'copy-link' }
  | { type: 'copy-xy'; target?: string };

const PAD_FINISHES = new Set<PadFinishPreset>(['original', 'enig', 'hasl', 'silver', 'osp']);
const MASK_PRESETS = new Set<SolderMaskPreset>([
  'original',
  'green',
  'matte-black',
  'blue',
  'red',
  'white',
  'purple',
  'yellow',
]);
const MASK_FINISHES = new Set<SolderMaskFinish>(['glossy', 'satin', 'matte']);
const SILK_PRESETS = new Set<SilkscreenPreset>(['original', 'white', 'black', 'yellow']);

const EXPORT_ALIASES: Record<string, ExportKind> = {
  png: 'png',
  'png-opaque': 'png',
  screenshot: 'png',
  'png-transparent': 'png-transparent',
  'png-alpha': 'png-transparent',
  transparent: 'png-transparent',
  glb: 'glb',
  'bom-csv': 'bom-csv',
  bom: 'bom-csv',
  'bom-xls': 'bom-xls',
  excel: 'bom-xls',
  'netlist-json': 'netlist-json',
  netlist: 'netlist-json',
  'netlist-csv': 'netlist-csv',
  'coords-csv': 'coords-csv',
  coords: 'coords-csv',
  pnp: 'coords-csv',
  centroids: 'coords-csv',
};

export interface SuperQuerySuggestion {
  syntax: string;
  description: string;
  badge: string;
}

export const SUPER_QUERY_TEMPLATES: readonly SuperQuerySuggestion[] = [
  { syntax: '>focus ', description: 'Jump & select RefDes, Net, or Pin (e.g., >focus U1)', badge: 'CMD' },
  { syntax: '>net ', description: 'Highlight a net with optional hex color (e.g., >net GND #ffd400)', badge: 'NET' },
  { syntax: '>clear nets', description: 'Clear all active multi-net highlights', badge: 'NET' },
  { syntax: '>explode 50%', description: 'Explode physical PCB layers vertically (0–100%)', badge: 'VIEW' },
  { syntax: '>slice x 50%', description: 'Cross-section clipping plane: >slice x|y|z 0-100% [flip] or off', badge: 'VIEW' },
  { syntax: '>labels on', description: '3D silkscreen RefDes projection: on | off | toggle', badge: '3D' },
  { syntax: '>procedural on', description: 'Procedural 3D IC/passive packages: on | off | toggle', badge: '3D' },
  { syntax: '>drc', description: 'Open Design Checks tab and run DFM/ERC worker checks', badge: 'CHECK' },
  { syntax: '>assembly', description: 'Open Assembly & Soldering Guide mode', badge: 'ASM' },
  { syntax: '>view iso', description: 'Set camera preset: top | bottom | iso | fit', badge: 'VIEW' },
  { syntax: '>xray toggle', description: 'Set X-Ray mode: on | off | toggle', badge: 'MODE' },
  { syntax: '>isolate ', description: 'Isolate a single layer (e.g., >isolate TOP)', badge: 'LAYER' },
  { syntax: '>hide ', description: 'Hide a layer by name (e.g., >hide SILKSCREEN)', badge: 'LAYER' },
  { syntax: '>show ', description: 'Show a layer by name (e.g., >show TOP)', badge: 'LAYER' },
  { syntax: '>layers reset', description: 'Restore default board layer visibility', badge: 'LAYER' },
  { syntax: '>finish enig', description: 'Pad finish: original | enig | hasl | silver | osp', badge: 'PBR' },
  { syntax: '>mask matte-black matte', description: 'Solder mask preset & finish (green/blue/red/white/purple/yellow)', badge: 'PBR' },
  { syntax: '>silk yellow', description: 'Silkscreen ink: original | white | black | yellow', badge: 'PBR' },
  { syntax: '>export png-transparent', description: 'Export: png | png-transparent | glb | bom-csv | bom-xls | netlist-json | netlist-csv | coords-csv', badge: 'EXPORT' },
  { syntax: '>copy link', description: 'Copy shareable URL with camera, layers, nets & finish', badge: 'SHARE' },
  { syntax: '>copy xy ', description: 'Copy X, Y mm coordinates of selected or named element', badge: 'COORDS' },
];

/**
 * Parse a Ctrl+K `>` super-query into a strongly-typed action.
 * Returns null when the input does not start with `>` or isn't recognized yet.
 */
export function parseSuperCommand(raw: string): ParsedSuperCommand | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('>')) return null;
  const body = trimmed.slice(1).trim();
  if (!body) return null;

  const parts = body.split(/\s+/);
  const verb = parts[0].toLowerCase();
  const rest = parts.slice(1).join(' ').trim();
  const arg1 = (parts[1] ?? '').toLowerCase();
  const arg2 = (parts[2] ?? '').toLowerCase();
  const arg3 = (parts[3] ?? '').toLowerCase();

  if (verb === 'focus' && rest) {
    return { type: 'focus', target: rest };
  }
  if (verb === 'clear' && (!arg1 || arg1 === 'nets' || arg1 === 'highlights')) {
    return { type: 'clear-nets' };
  }
  if (verb === 'net' && parts[1]) {
    const rawColor = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(parts[parts.length - 1] ?? '')
      ? parts[parts.length - 1]
      : undefined;
    const color = rawColor && rawColor.length === 4
      ? `#${rawColor[1]}${rawColor[1]}${rawColor[2]}${rawColor[2]}${rawColor[3]}${rawColor[3]}`.toLowerCase()
      : rawColor?.toLowerCase();
    const netName = rawColor ? parts.slice(1, -1).join(' ') : rest;
    if (netName) return { type: 'net', name: netName, color };
  }
  if (verb === 'explode') {
    const m = /^(\d+(?:\.\d+)?)\s*%?$/.exec(rest);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val)) {
        const pct = Math.max(0, Math.min(100, val <= 1 && !rest.includes('%') ? val * 100 : val));
        return { type: 'explode', percent: pct };
      }
    }
  }
  if (verb === 'slice') {
    if (!arg1 || arg1 === 'off' || arg1 === 'clear' || arg1 === 'reset') {
      return { type: 'slice', axis: 'off' };
    }
    if (arg1 === 'x' || arg1 === 'y' || arg1 === 'z') {
      const pctMatch = /^(\d+(?:\.\d+)?)\s*%?$/.exec(arg2 || '50');
      const pct = pctMatch ? Math.max(0, Math.min(100, Number(pctMatch[1]))) : 50;
      const flip = arg3 === 'flip' || arg3 === 'inv' || arg2 === 'flip';
      return { type: 'slice', axis: arg1, percent: pct, flip };
    }
  }
  if (verb === 'labels' || verb === 'silklabels') {
    if (!arg1 || arg1 === 'toggle') return { type: 'labels', mode: 'toggle' };
    if (arg1 === 'on' || arg1 === '1' || arg1 === 'true') return { type: 'labels', mode: 'on' };
    if (arg1 === 'off' || arg1 === '0' || arg1 === 'false') return { type: 'labels', mode: 'off' };
  }
  if (verb === 'procedural' || verb === 'packages') {
    if (!arg1 || arg1 === 'toggle') return { type: 'procedural', mode: 'toggle' };
    if (arg1 === 'on' || arg1 === '1' || arg1 === 'true') return { type: 'procedural', mode: 'on' };
    if (arg1 === 'off' || arg1 === '0' || arg1 === 'false') return { type: 'procedural', mode: 'off' };
  }
  if (verb === 'drc' || verb === 'dfm') return { type: 'drc' };
  if (verb === 'assembly' || verb === 'solder') return { type: 'assembly' };
  if (verb === 'view' && (arg1 === 'top' || arg1 === 'bottom' || arg1 === 'iso' || arg1 === 'fit')) {
    return { type: 'view', preset: arg1 };
  }
  if (verb === 'xray') {
    if (!arg1 || arg1 === 'toggle') return { type: 'xray', mode: 'toggle' };
    if (arg1 === 'on' || arg1 === '1' || arg1 === 'true') return { type: 'xray', mode: 'on' };
    if (arg1 === 'off' || arg1 === '0' || arg1 === 'false') return { type: 'xray', mode: 'off' };
  }
  if (verb === 'hide' && rest) return { type: 'hide-layer', query: rest };
  if (verb === 'show' && rest) return { type: 'show-layer', query: rest };
  if (verb === 'isolate' && rest) return { type: 'isolate-layer', query: rest };
  if (verb === 'layers' && (arg1 === 'reset' || arg1 === 'default' || arg1 === 'all')) {
    return { type: 'layers-reset' };
  }
  if (verb === 'finish' && PAD_FINISHES.has(arg1 as PadFinishPreset)) {
    return { type: 'finish', preset: arg1 as PadFinishPreset };
  }
  if (verb === 'mask') {
    const normPreset = arg1 === 'black' ? 'matte-black' : arg1;
    if (MASK_PRESETS.has(normPreset as SolderMaskPreset)) {
      const finish = MASK_FINISHES.has(arg2 as SolderMaskFinish)
        ? (arg2 as SolderMaskFinish)
        : undefined;
      return { type: 'mask', preset: normPreset as SolderMaskPreset, finish };
    }
  }
  if (verb === 'silk' && SILK_PRESETS.has(arg1 as SilkscreenPreset)) {
    return { type: 'silk', preset: arg1 as SilkscreenPreset };
  }
  if (verb === 'export' && EXPORT_ALIASES[arg1]) {
    return { type: 'export', kind: EXPORT_ALIASES[arg1] };
  }
  if (verb === 'copy') {
    if (arg1 === 'link' || arg1 === 'url') return { type: 'copy-link' };
    if (arg1 === 'xy' || arg1 === 'coords' || arg1 === 'pos') {
      const target = parts.slice(2).join(' ').trim() || undefined;
      return { type: 'copy-xy', target };
    }
  }
  return null;
}

/**
 * Lightweight zero-dependency fuzzy scorer favoring exact, prefix, word-boundary,
 * and contiguous subsequence matches.
 */
export function fuzzyScore(text: string, query: string): number {
  const t = text.toLowerCase();
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 700 - Math.min(200, t.length);
  const idx = t.indexOf(q);
  if (idx >= 0) {
    const atBoundary = idx === 0 || /[\s._/\-]/.test(t[idx - 1]);
    return Math.max(10, (atBoundary ? 520 : 380) - idx);
  }
  // Subsequence fuzzy match
  let qi = 0;
  let streak = 0;
  let score = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      streak++;
      const atBoundary = ti === 0 || /[\s._/\-]/.test(t[ti - 1]);
      score += 10 + streak * 6 + (atBoundary ? 12 : 0);
      qi++;
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? Math.min(340, score) : 0;
}

export function buildSuperCommandPreview(
  query: string,
  dispatch: (cmd: ParsedSuperCommand) => boolean,
): CommandEntry[] {
  const trimmed = query.trim();
  if (!trimmed.startsWith('>')) return [];
  const parsed = parseSuperCommand(trimmed);
  const out: CommandEntry[] = [];
  if (parsed) {
    out.push({
      id: `super:exec`,
      kind: 'action',
      title: trimmed,
      subtitle: 'Press Enter to execute command',
      badge: 'RUN',
      searchText: trimmed.toLowerCase(),
      execute: () => {
        dispatch(parsed);
      },
    });
  }
  const needle = trimmed.slice(1).trim().toLowerCase();
  for (const tpl of SUPER_QUERY_TEMPLATES) {
    if (!needle || tpl.syntax.toLowerCase().includes(needle) || tpl.description.toLowerCase().includes(needle)) {
      const tplParsed = parseSuperCommand(tpl.syntax);
      out.push({
        id: `super:tpl:${tpl.syntax}`,
        kind: 'action',
        title: tpl.syntax.trim(),
        subtitle: tpl.description,
        badge: tpl.badge,
        searchText: `${tpl.syntax} ${tpl.description}`.toLowerCase(),
        execute: () => {
          if (tplParsed) dispatch(tplParsed);
        },
      });
    }
  }
  return out;
}
