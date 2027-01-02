import type {
  BoardAppearanceOptions,
  ClippingPlaneConfig,
  LightingPreset,
  PadFinishPreset,
  SilkscreenPreset,
  SolderMaskFinish,
  SolderMaskPreset,
} from '@boardui/viewer';
import type { PluginTabId } from '../core/pluginTypes';
import type { ActiveNetHighlight } from '../state/viewerStore';
import { sanitizeSubTab } from '../components/ui/navKeys';
import type { CameraPose } from '../core/cameraNavigation';

export interface ShareableViewState {
  /** When true, identifying fields (sample, nets, layer ids/names,
   * selection, polarity keys) are omitted regardless of other fields. */
  redacted?: boolean;
  sampleId?: string | null;
  camera?: CameraPose | null;
  highlightedNets?: Array<{ netId: string; color: string }>;
  hiddenLayerIds?: string[];
  visibleLayerIds?: string[];
  xray?: boolean;
  bareBoard?: boolean;
  lighting?: LightingPreset;
  polarityOverrides?: string[];
  explodeFactor?: number;
  clippingPlane?: ClippingPlaneConfig | null;
  silkscreenLabelsVisible?: boolean;
  appearance?: BoardAppearanceOptions;
  selectionId?: string | null;
  activeTab?: PluginTabId;
  activeSubTab?: string | null;
}

const VALID_TABS = new Set<PluginTabId>([
  'bom',
  'stackup',
  'nets',
  'layers',
  'signals',
  'assembly',
  'annotations',
  'measure',
  'models',
  'drc',
  'diff',
  'conformance',
  'performance',
  'connectivity',
  'review',
  'rework',
  'present',
  'stats',
]);

const VALID_MASK_PRESETS = new Set<SolderMaskPreset>([
  'original',
  'green',
  'matte-black',
  'blue',
  'red',
  'white',
  'purple',
  'yellow',
]);
const VALID_MASK_FINISHES = new Set<SolderMaskFinish>(['glossy', 'satin', 'matte']);
const VALID_PAD_FINISHES = new Set<PadFinishPreset>(['original', 'enig', 'hasl', 'silver', 'osp']);
const VALID_SILK_PRESETS = new Set<SilkscreenPreset>(['original', 'white', 'black', 'yellow']);
const VALID_LIGHTING_PRESETS = new Set<LightingPreset>(['studio-soft', 'matte-inspection', 'classic', 'dramatic']);

function fmtNum(n: number): string {
  return Number.isFinite(n) ? n.toFixed(5).replace(/\.?0+$/, '') || '0' : '0';
}

export function encodeViewStateHash(state: ShareableViewState): string {
  const params = new URLSearchParams();
  const redacted = Boolean(state.redacted);
  if (state.sampleId && !redacted) params.set('sample', state.sampleId);
  if (state.camera) {
    const { position: p, target: t, up: u } = state.camera;
    const nums = [p[0], p[1], p[2], t[0], t[1], t[2]];
    // Append screen-up only when rolled away from canonical +Y, so
    // ordinary share links stay byte-compatible with the 6-number form.
    if (u && Math.hypot(u[0], u[1] - 1, u[2]) > 1e-4) nums.push(u[0], u[1], u[2]);
    params.set('cam', nums.map(fmtNum).join(','));
  }
  if (!redacted && state.highlightedNets && state.highlightedNets.length > 0) {
    params.set(
      'nets',
      state.highlightedNets
        .map((n) => `${n.netId}:${n.color.replace(/^#/, '')}`)
        .join(','),
    );
  }
  if (!redacted && state.hiddenLayerIds && state.hiddenLayerIds.length > 0) {
    params.set('hid', state.hiddenLayerIds.join(','));
  }
  if (!redacted && state.visibleLayerIds && state.visibleLayerIds.length > 0) {
    params.set('vis', state.visibleLayerIds.join(','));
  }
  if (state.xray) params.set('xray', '1');
  if (state.bareBoard) params.set('bare', '1');
  if (state.lighting && state.lighting !== 'studio-soft') params.set('light', state.lighting);
  if (!redacted && state.polarityOverrides && state.polarityOverrides.length > 0) {
    params.set('pol', state.polarityOverrides.slice(0, 20).join(','));
  }
  if (typeof state.explodeFactor === 'number' && state.explodeFactor > 0.001) {
    params.set('exp', String(Math.round(Math.max(0, Math.min(1, state.explodeFactor)) * 100)));
  }
  if (state.clippingPlane) {
    const c = state.clippingPlane;
    params.set('clip', `${c.axis}:${fmtNum(c.position)}:${c.flip ? '1' : '0'}`);
  }
  if (state.silkscreenLabelsVisible) params.set('labels', '1');
  if (state.appearance) {
    const a = state.appearance;
    const preset = a.solderMaskPreset ?? 'original';
    const finish = a.solderMaskFinish ?? 'glossy';
    const opacity = a.solderMaskOpacity ?? 0.82;
    if (preset !== 'original' || finish !== 'glossy' || Math.abs(opacity - 0.82) > 0.01) {
      params.set('mask', `${preset}:${finish}:${Math.round(opacity * 100)}`);
    }
    if (a.solderMaskColor) {
      params.set('maskHex', a.solderMaskColor.replace(/^#/, ''));
    }
    if (a.padFinish && a.padFinish !== 'original') params.set('fin', a.padFinish);
    if (a.silkscreenColor && a.silkscreenColor !== 'original') params.set('silk', a.silkscreenColor);
    if (a.fiberglassWeave === false) params.set('weave', '0');
  }
  if (state.selectionId && !redacted) params.set('sel', state.selectionId);
  if (state.activeTab && state.activeTab !== 'bom') params.set('tab', state.activeTab);
  const validSub = sanitizeSubTab(state.activeTab, state.activeSubTab);
  if (validSub) params.set('sub', validSub);
  const str = params.toString();
  return str ? `#${str}` : '';
}

export function decodeViewStateHash(hash: string): ShareableViewState | null {
  const clean = String(hash || '').replace(/^#/, '').trim();
  if (!clean) return null;
  const params = new URLSearchParams(clean);
  if ([...params.keys()].length === 0) return null;

  const out: ShareableViewState = {};
  const sample = params.get('sample');
  if (sample) out.sampleId = sample;

  const camRaw = params.get('cam');
  if (camRaw) {
    const nums = camRaw.split(',').map(Number);
    if ((nums.length === 6 || nums.length === 9) && nums.every(Number.isFinite)) {
      out.camera = {
        position: [nums[0], nums[1], nums[2]],
        target: [nums[3], nums[4], nums[5]],
        ...(nums.length === 9 && Math.hypot(nums[6], nums[7], nums[8]) > 1e-9
          ? { up: [nums[6], nums[7], nums[8]] as [number, number, number] }
          : {}),
      };
    }
  }

  const netsRaw = params.get('nets');
  if (netsRaw) {
    const list: Array<{ netId: string; color: string }> = [];
    for (const part of netsRaw.split(',')) {
      const idx = part.lastIndexOf(':');
      if (idx <= 0) continue;
      const netId = part.slice(0, idx);
      const hex = part.slice(idx + 1);
      if (netId && /^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) {
        list.push({ netId, color: `#${hex}` });
      }
    }
    if (list.length) out.highlightedNets = list;
  }

  const hid = params.get('hid');
  if (hid) out.hiddenLayerIds = hid.split(',').filter(Boolean);

  const vis = params.get('vis');
  if (vis) out.visibleLayerIds = vis.split(',').filter(Boolean);

  if (params.get('xray') === '1') out.xray = true;
  if (params.get('bare') === '1') out.bareBoard = true;
  const light = params.get('light');
  if (light && VALID_LIGHTING_PRESETS.has(light as LightingPreset)) {
    out.lighting = light as LightingPreset;
  }
  const pol = params.get('pol');
  if (pol) {
    const keys = pol
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^(?:cmp|pkg):.+/.test(s))
      .slice(0, 20);
    if (keys.length > 0) out.polarityOverrides = keys;
  }

  const exp = Number(params.get('exp'));
  if (params.has('exp') && Number.isFinite(exp)) {
    out.explodeFactor = Math.max(0, Math.min(1, exp / 100));
  }

  const clipRaw = params.get('clip');
  if (clipRaw) {
    const [axis, posRaw, flipRaw] = clipRaw.split(':');
    const position = Number(posRaw);
    if ((axis === 'x' || axis === 'y' || axis === 'z') && Number.isFinite(position)) {
      out.clippingPlane = { axis, position, flip: flipRaw === '1' };
    }
  }

  if (params.get('labels') === '1') out.silkscreenLabelsVisible = true;

  const appearance: BoardAppearanceOptions = {};
  const maskRaw = params.get('mask');
  if (maskRaw) {
    const [p, f, o] = maskRaw.split(':');
    if (VALID_MASK_PRESETS.has(p as SolderMaskPreset)) {
      appearance.solderMaskPreset = p as SolderMaskPreset;
    }
    if (VALID_MASK_FINISHES.has(f as SolderMaskFinish)) {
      appearance.solderMaskFinish = f as SolderMaskFinish;
    }
    const opNum = Number(o);
    if (Number.isFinite(opNum) && opNum >= 40 && opNum <= 100) {
      appearance.solderMaskOpacity = opNum / 100;
    }
  }
  const maskHex = params.get('maskHex');
  if (maskHex && /^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(maskHex)) {
    appearance.solderMaskColor = `#${maskHex}`;
  }
  const fin = params.get('fin');
  if (fin && VALID_PAD_FINISHES.has(fin as PadFinishPreset)) {
    appearance.padFinish = fin as PadFinishPreset;
  }
  const silk = params.get('silk');
  if (silk && VALID_SILK_PRESETS.has(silk as SilkscreenPreset)) {
    appearance.silkscreenColor = silk as SilkscreenPreset;
  }
  if (params.get('weave') === '0') {
    appearance.fiberglassWeave = false;
  }
  if (Object.keys(appearance).length > 0) {
    out.appearance = appearance;
  }

  const sel = params.get('sel');
  if (sel) out.selectionId = sel;

  const tab = params.get('tab') as PluginTabId | null;
  if (tab && VALID_TABS.has(tab)) out.activeTab = tab;

  const validSub = sanitizeSubTab(out.activeTab, params.get('sub'));
  if (validSub) out.activeSubTab = validSub;

  return out;
}

/**
 * Update `#tab=...&sub=...` in place via history.replaceState without wiping
 * unrelated hash params (e.g., pending share camera/nets). Safe on file://.
 */
export function replaceNavHash(
  currentHash: string,
  tab: PluginTabId,
  subTab?: string | null,
): string {
  const params = new URLSearchParams(String(currentHash || '').replace(/^#/, ''));
  if (tab && tab !== 'bom') params.set('tab', tab);
  else params.delete('tab');
  const validSub = sanitizeSubTab(tab, subTab);
  if (validSub) params.set('sub', validSub);
  else params.delete('sub');
  const str = params.toString();
  return str ? `#${str}` : '';
}

export function buildShareableUrl(
  baseHref: string,
  state: ShareableViewState & { highlightedNets?: ActiveNetHighlight[] },
): string {
  // Redacted shares also drop any query string (sample/board params may
  // ride there) so nothing identifying reaches clipboard or history.
  const cleanBase = state.redacted
    ? baseHref.split('#')[0].split('?')[0]
    : baseHref.split('#')[0];
  const hash = encodeViewStateHash({
    ...state,
    highlightedNets: state.highlightedNets?.map((h) => ({ netId: h.netId, color: h.color })),
  });
  return `${cleanBase}${hash}`;
}
