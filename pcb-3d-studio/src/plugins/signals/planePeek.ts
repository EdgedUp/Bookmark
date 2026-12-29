/**
 * Opt-in plane Peek (pure controller, DOM-free): reuse the native
 * viewer's own net highlight to show a plane hop's pour instead of
 * triangulating a custom fill in the overlay.
 *
 * Contract:
 * - Separate highlight disposer owned here — never the
 *   useHighlightControls net map, so Peek neither clobbers nor is
 *   clobbered by ordinary net highlights' bookkeeping (the vendor
 *   stacks tints; a later highlight of the same net covers Peek's).
 * - On start, snapshot every viewer layer's visibility, then isolate
 *   the plane layer + drill layers + top/bottom outer copper (pad)
 *   layers: every other layer is hidden until Peek ends.
 * - On toggle off / clear, dispose the highlight and restore the
 *   snapshot exactly (layers added since are left alone).
 * - Stale clear (board swap: snapshot taken under a different board
 *   key) drops the snapshot WITHOUT restoring — old layer ids must
 *   never be applied to a new board — and still tries the disposer.
 * - Honest scope: the native highlight tints the whole net on every
 *   visible layer, not just this pour/layer. The chip label says so.
 */
import {
  planeHopKey, type PlaneHopMetadata,
} from './planeFill';

/** Peek tint: fuchsia, distinct from route cyan→orange progress and
 *  the amber warning tint, so native-highlighted copper never reads
 *  as overlay geometry. */
export const PLANE_PEEK_COLOR = '#e879f9';

/** Chip/note text: native highlight scope, stated honestly. */
export const PLANE_PEEK_LABEL =
  'Peek plane — isolates plane + drill + outer layers; native highlight tints the net on all visible layers';

/** Bottom-dock Clear accounting: Peek's disposer lives outside
 *  highlightedNets, so it contributes its own visual-state count. */
export function planePeekVisualCount(activeKey: string | null): number {
  return activeKey ? 1 : 0;
}

/** Clear plan: Peek clears independently of highlighted nets. */
export function planePeekClearPlan(
  highlightedNetCount: number,
  activeKey: string | null,
): { clearPeek: boolean; clearHighlights: boolean } {
  return {
    clearPeek: activeKey !== null,
    clearHighlights: highlightedNetCount > 0,
  };
}

export interface PlanePeekLayerState {
  id: string;
  name: string;
  kind: 'layer' | 'drill';
  role?: string;
  side?: string;
  visible: boolean;
}

/** Structural subset of BoardViewerElement the controller needs. */
export interface PlanePeekViewer {
  loaded: boolean;
  layers: PlanePeekLayerState[];
  setLayerVisible(id: string, visible: boolean): void;
  highlight(
    target: { net: string },
    options: { color: string },
  ): () => void;
}

/** Controls handed to panels (App owns the one controller). */
export interface PlanePeekControls {
  /** planeHopKey of the active Peek, or null. */
  activeKey: string | null;
  onToggle: (meta: PlaneHopMetadata) => void;
  /** Clear + restore (stale-board guarded in the App hook). */
  onClear: () => void;
}

function layerMatchesName(layer: PlanePeekLayerState, name: string): boolean {
  const needle = name.trim().toLowerCase();
  if (!needle) return false;
  if (layer.name.trim().toLowerCase() === needle) return true;
  if (layer.id.trim().toLowerCase() === needle) return true;
  const tail = layer.id.split('/').pop()?.trim().toLowerCase();
  return tail === needle;
}

/**
 * Layer ids Peek forces visible: the plane layer, every drill layer,
 * and the top/bottom outer copper layers (first TOP-side and last
 * BOTTOM-side COPPER layer in viewer order, top→bottom; when role/
 * side metadata is absent, first/last non-drill layer). Pure.
 */
export function planePeekShowLayerIds(
  layers: readonly PlanePeekLayerState[],
  planeLayerName: string,
): string[] {
  const show = new Set<string>();
  for (const layer of layers) {
    if (layer.kind === 'drill') show.add(layer.id);
    else if (layerMatchesName(layer, planeLayerName)) show.add(layer.id);
  }
  const copper = layers.filter(
    (l) => l.kind === 'layer' && (l.role ?? '').toUpperCase() === 'COPPER',
  );
  const top = copper.find((l) => (l.side ?? '').toUpperCase() === 'TOP')
    ?? copper[0];
  const bottom = [...copper].reverse()
    .find((l) => (l.side ?? '').toUpperCase() === 'BOTTOM')
    ?? copper[copper.length - 1];
  if (top) show.add(top.id);
  if (bottom) show.add(bottom.id);
  if (copper.length === 0) {
    const plain = layers.filter((l) => l.kind === 'layer');
    if (plain[0]) show.add(plain[0].id);
    if (plain[plain.length - 1]) show.add(plain[plain.length - 1].id);
  }
  return [...show];
}

/** Viewer net id for a plane hop (`net/<name>`; names already
 *  carrying the prefix pass through). */
export function planePeekNetId(netName: string): string {
  return netName.startsWith('net/') ? netName : `net/${netName}`;
}

export interface PlanePeekController {
  readonly activeKey: string | null;
  readonly activeMeta: PlaneHopMetadata | null;
  /** Toggle one plane hop. Returns the new active key (or null).
   *  `boardKey` stamps the snapshot for stale-clear guarding. */
  toggle(
    meta: PlaneHopMetadata,
    boardKey?: string | null,
  ): string | null;
  /** Dispose + restore snapshot exactly. When `boardKey` is given
   *  and differs from the snapshot's stamp, drop without restoring
   *  (board swap). No-op when inactive. */
  clear(boardKey?: string | null): void;
  /** Board swap: drop snapshot without restoring, try disposer. */
  clearStale(): void;
}

export function createPlanePeekController(args: {
  getViewer: () => PlanePeekViewer | null | undefined;
  /** Called after any visibility mutation (store sync). */
  onLayersChanged?: () => void;
  color?: string;
}): PlanePeekController {
  let activeKey: string | null = null;
  let activeMeta: PlaneHopMetadata | null = null;
  let snapshot: Map<string, boolean> | null = null;
  let snapshotBoardKey: string | null = null;
  let disposeHighlight: (() => void) | null = null;

  const teardown = (restore: boolean): void => {
    if (disposeHighlight) {
      try { disposeHighlight(); } catch { /* board may be gone */ }
      disposeHighlight = null;
    }
    if (restore && snapshot) {
      const viewer = args.getViewer();
      if (viewer?.loaded) {
        for (const layer of viewer.layers) {
          const was = snapshot.get(layer.id);
          if (was !== undefined && was !== layer.visible) {
            try { viewer.setLayerVisible(layer.id, was); } catch { /* stale id */ }
          }
        }
        args.onLayersChanged?.();
      }
    }
    snapshot = null;
    snapshotBoardKey = null;
    activeKey = null;
    activeMeta = null;
  };

  return {
    get activeKey() { return activeKey; },
    get activeMeta() { return activeMeta; },
    toggle(meta, boardKey = null) {
      const key = planeHopKey(meta);
      if (activeKey === key) {
        teardown(true);
        return null;
      }
      // Switching planes: restore the previous snapshot first so the
      // new snapshot is the user's own visibility, not Peek-forced.
      if (activeKey !== null) teardown(true);
      const viewer = args.getViewer();
      if (!viewer?.loaded) return null;
      snapshot = new Map(viewer.layers.map((l) => [l.id, l.visible]));
      snapshotBoardKey = boardKey;
      const show = new Set(planePeekShowLayerIds(viewer.layers, meta.layerName));
      for (const layer of viewer.layers) {
        const desired = show.has(layer.id);
        if (layer.visible !== desired) {
          try { viewer.setLayerVisible(layer.id, desired); } catch { /* stale id */ }
        }
      }
      args.onLayersChanged?.();
      try {
        disposeHighlight = viewer.highlight(
          { net: planePeekNetId(meta.netName) },
          { color: args.color ?? PLANE_PEEK_COLOR },
        );
      } catch {
        // Highlight failed (unknown net): undo the visibility forcing
        // rather than leaving layers changed with nothing shown.
        teardown(true);
        return null;
      }
      activeKey = key;
      activeMeta = meta;
      return key;
    },
    clear(boardKey) {
      if (activeKey === null) return;
      const stale = boardKey !== undefined
        && snapshotBoardKey !== null
        && boardKey !== snapshotBoardKey;
      teardown(!stale);
    },
    clearStale() {
      if (activeKey === null) return;
      teardown(false);
    },
  };
}
