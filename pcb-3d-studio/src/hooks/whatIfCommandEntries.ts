/**
 * Ctrl+K What-If / mode actions (UI/UX Batch 1A) — pure builder so
 * the entry set is unit-testable without React. App supplies live
 * state + handlers; entries are always present (disabled states are
 * explained by toast on execute, never silently missing), and Load
 * works on a fresh board with zero removals. Save goes through the
 * App handler, whose ExportGateway redaction gate is fail-closed.
 */
import type { CommandEntry } from '../core/pluginTypes';

export interface WhatIfCommandState {
  canUndoRemoval: boolean;
  manualRemovedCount: number;
  /** DNP parts not yet virtually removed (Hide all DNP candidates). */
  dnpCandidateCount: number;
  dnpSyncOn: boolean;
  jumperSyncOn: boolean;
  peekActive: boolean;
  hasRoute: boolean;
}

export interface WhatIfCommandActions {
  undoRemoval: () => void;
  restoreAllRemoved: () => void;
  hideAllDnp: () => void;
  saveScenario: () => void;
  loadScenario: () => void;
  toggleDnpSync: () => void;
  toggleJumperSync: () => void;
  clearPlanePeek: () => void;
  exportRouteSnapshot: () => void;
  toast: (msg: string) => void;
}

export function buildWhatIfCommandEntries(
  state: WhatIfCommandState,
  actions: WhatIfCommandActions,
): CommandEntry[] {
  const entry = (
    id: string,
    title: string,
    subtitle: string,
    searchText: string,
    execute: () => void,
  ): CommandEntry => ({
    id: `act:${id}`,
    kind: 'action',
    title,
    subtitle,
    badge: 'WHAT-IF',
    searchText,
    execute,
  });
  return [
    entry(
      'undo-virtual-removal',
      'Undo Virtual Removal',
      state.canUndoRemoval
        ? 'Shortcut: Ctrl+Z · restores the last what-if change'
        : 'Nothing to undo',
      'undo virtual removal depopulate what if ctrl z restore',
      () => {
        if (state.canUndoRemoval) actions.undoRemoval();
        else actions.toast('Nothing to undo — no virtual removal change yet.');
      },
    ),
    entry(
      'restore-all-removed',
      'Restore All Removed Parts',
      state.manualRemovedCount > 0
        ? `${state.manualRemovedCount} manual removal(s); Rework DNP sync removals stay`
        : 'No manual removals to restore',
      'restore all removed parts virtual depopulate what if',
      () => {
        if (state.manualRemovedCount > 0) actions.restoreAllRemoved();
        else actions.toast('No manual virtual removals to restore.');
      },
    ),
    entry(
      'hide-all-dnp',
      'Hide All DNP Parts',
      state.dnpCandidateCount > 0
        ? `Virtually remove ${state.dnpCandidateCount} DNP/unpopulated part(s)`
        : 'No unremoved DNP parts on this board',
      'hide all dnp unpopulated depopulate what if remove',
      () => {
        if (state.dnpCandidateCount > 0) actions.hideAllDnp();
        else actions.toast('No DNP parts left to hide on this board.');
      },
    ),
    entry(
      'save-whatif-scenario',
      'Save What-If Scenario',
      'Manual removals + Rework sync toggles as JSON (blocked while redacted)',
      'save what if scenario json export depopulate',
      actions.saveScenario,
    ),
    entry(
      'load-whatif-scenario',
      'Load What-If Scenario',
      'Apply a scenario JSON (works with zero removals)',
      'load open what if scenario json import depopulate',
      actions.loadScenario,
    ),
    entry(
      'toggle-rework-dnp-sync',
      'Toggle Rework DNP Sync',
      state.dnpSyncOn
        ? 'Currently ON — turn off (manual removals kept)'
        : 'Currently OFF — apply remove-component mods to view + connectivity',
      'toggle rework dnp sync remove component what if',
      actions.toggleDnpSync,
    ),
    entry(
      'toggle-jumper-sync',
      'Toggle Jumper Sync',
      state.jumperSyncOn
        ? 'Currently ON — turn off white-wire jumpers'
        : 'Currently OFF — apply white-wire jumpers to connectivity',
      'toggle jumper white wire sync rework what if',
      actions.toggleJumperSync,
    ),
    entry(
      'clear-plane-peek',
      'Clear Plane Peek',
      state.peekActive
        ? 'Restore layer visibility from plane Peek'
        : 'Plane Peek is not active',
      'clear plane peek layer isolate restore',
      () => {
        if (state.peekActive) actions.clearPlanePeek();
        else actions.toast('Plane Peek is not active.');
      },
    ),
    entry(
      'export-route-snapshot',
      'Export Route Snapshot',
      state.hasRoute
        ? 'Snapshot the active route (image + report bundle)'
        : 'No active route — run a path/power-tree route first',
      'export route snapshot image report connectivity path',
      () => {
        if (state.hasRoute) actions.exportRouteSnapshot();
        else {
          actions.toast(
            'No active route to snapshot — run a path or power-tree route in Connectivity first.',
          );
        }
      },
    ),
  ];
}
