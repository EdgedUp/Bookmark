import type { PowerTreeResult } from './powerTree';

/**
 * PowerTreeModal quick-action routing: which 3D route a selected rail
 * maps to, and the stale-safety gate for exporting its snapshot.
 *
 * A root/depth-0 rail (or one with no incoming hop in the tree) maps
 * to the whole power-tree route; any other rail maps to the first
 * incoming power-edge hop that feeds it. Exporting a rail snapshot
 * must never export whatever unrelated route happens to be active:
 * the target rail's route is activated first, readiness is awaited,
 * and identity (board, selection key, leg ids, session) is captured
 * and re-verified before any await inside the exporter.
 */

export function railRouteSelectionKey(
  tree: PowerTreeResult | null | undefined,
  netId: string,
): string | null {
  if (!tree?.found) return null;
  const node = tree.nodes.find((n) => n.netId === netId);
  if (!node) return null;
  if (node.depth <= 0 || tree.rootNetId === netId) return 'power-tree';
  const edgeIndex = tree.edges.findIndex((e) => e.toNetId === netId);
  return edgeIndex >= 0 ? `power-edge:${edgeIndex}` : 'power-tree';
}

export type RailSnapshotPlan =
  | { action: 'export-active'; selectionKey: string }
  | { action: 'activate-then-export'; selectionKey: string }
  | { action: 'refuse'; reason: string };

/**
 * Decide how a rail snapshot export may proceed. 'export-active' only
 * when the active route already is the target rail's route and its
 * outcome is ready; otherwise the target route must be activated and
 * awaited. There is deliberately no plan that exports a mismatched
 * active route.
 */
export function planRailSnapshotExport(args: {
  tree: PowerTreeResult | null | undefined;
  netId: string;
  activeSelectionKey: string | null;
  activeOutcomeReady: boolean;
}): RailSnapshotPlan {
  const selectionKey = railRouteSelectionKey(args.tree, args.netId);
  if (!selectionKey) {
    return {
      action: 'refuse',
      reason: 'Route snapshot canceled — selected rail is not in the power tree.',
    };
  }
  if (args.activeSelectionKey === selectionKey && args.activeOutcomeReady) {
    return { action: 'export-active', selectionKey };
  }
  return { action: 'activate-then-export', selectionKey };
}

export interface RailRouteSnapshotState {
  selectionKey: string | null;
  boardKey: string | null;
  /** Opaque identity of the tree/session the route was planned from;
   *  a re-root or tree swap during the wait is a mismatch. */
  identityToken?: unknown;
  outcomeReady: boolean;
  error: string | null;
}

export type RailRouteWaitResult =
  | { status: 'ready' }
  | { status: 'mismatch'; reason: string }
  | { status: 'error'; reason: string }
  | { status: 'timeout'; reason: string };

/**
 * Poll until the activated target route's outcome is ready. A board
 * or selection change while waiting is a mismatch refusal, never a
 * fall-through to exporting the new (unrelated) route.
 */
export async function waitForRailRouteReady(args: {
  targetSelectionKey: string;
  boardKey: string | null;
  identityToken?: unknown;
  getState: () => RailRouteSnapshotState;
  timeoutMs?: number;
  intervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}): Promise<RailRouteWaitResult> {
  const timeoutMs = args.timeoutMs ?? 30_000;
  const intervalMs = args.intervalMs ?? 100;
  const sleep = args.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = args.now ?? Date.now;
  const deadline = now() + timeoutMs;
  for (;;) {
    const state = args.getState();
    if (state.boardKey !== args.boardKey || state.selectionKey !== args.targetSelectionKey
      || state.identityToken !== args.identityToken) {
      return {
        status: 'mismatch',
        reason: 'Route snapshot canceled — board or active route changed.',
      };
    }
    if (state.outcomeReady) return { status: 'ready' };
    if (state.error) {
      return {
        status: 'error',
        reason: `Route snapshot canceled — rail route failed to build: ${state.error}`,
      };
    }
    if (now() >= deadline) {
      return {
        status: 'timeout',
        reason: 'Route snapshot canceled — rail route did not finish building. '
          + 'The route is active; export again when it is ready.',
      };
    }
    await sleep(intervalMs);
  }
}
