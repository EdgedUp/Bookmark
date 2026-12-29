/**
 * Tool navigation + mode-chip helpers (UI/UX Batch 1A) — pure logic.
 *
 * One shared last-tab memory per workspace (digit keys and rail
 * clicks restore the same tool), a deduped/capped Back history, the
 * editable-field guard shared by keyboard shortcuts, the redaction
 * pill label, and the viewport mode-chip model.
 */
import type { PluginTabId } from '../core/pluginTypes';
import {
  WORKSPACES,
  getWorkspaceForTab,
  type WorkspaceDef,
  type WorkspaceId,
} from '../config/workspaces';

export type LastTabByWorkspace = Partial<Record<WorkspaceId, PluginTabId>>;

export const TOOL_HISTORY_CAP = 20;

/** Minimal structural view of an event target for the editable guard. */
export interface EditableTargetLike {
  tagName?: string | null;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

const EDITABLE_SELECTOR =
  'input, select, textarea, [contenteditable="true"], [contenteditable=""]';

/**
 * True when keyboard shortcuts must not fire: focus is in a form
 * field or a contenteditable region (directly or nested inside one).
 */
export function isEditableTarget(
  target: EditableTargetLike | null | undefined,
): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
  if (typeof target.closest === 'function') {
    return Boolean(target.closest(EDITABLE_SELECTOR));
  }
  return false;
}

/** Record `tab` as its workspace's last-used tool (immutable update). */
export function rememberLastTab(
  memory: LastTabByWorkspace,
  tab: PluginTabId,
): LastTabByWorkspace {
  const wsId = getWorkspaceForTab(tab).id;
  if (memory[wsId] === tab) return memory;
  return { ...memory, [wsId]: tab };
}

/** Tool a workspace switch should land on: remembered, else default. */
export function resolveWorkspaceTab(
  memory: LastTabByWorkspace,
  workspace: WorkspaceDef,
): PluginTabId {
  const remembered = memory[workspace.id];
  return remembered && workspace.tools.some((t) => t.id === remembered)
    ? remembered
    : workspace.defaultTab;
}

/** Workspace for a 1-based shortcut digit, or null when out of range. */
export function workspaceForDigit(digit: number): WorkspaceDef | null {
  if (!Number.isInteger(digit) || digit < 1 || digit > WORKSPACES.length) {
    return null;
  }
  return WORKSPACES[digit - 1];
}

/**
 * Push the tool being left onto the Back stack. Consecutive
 * duplicates collapse; the stack is capped (oldest dropped).
 */
export function pushToolHistory(
  stack: readonly PluginTabId[],
  leaving: PluginTabId,
  cap: number = TOOL_HISTORY_CAP,
): PluginTabId[] {
  if (stack[stack.length - 1] === leaving) return [...stack];
  const next = [...stack, leaving];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

/** Pop the Back stack: the tool to return to + the remaining stack. */
export function popToolHistory(
  stack: readonly PluginTabId[],
): { target: PluginTabId | null; stack: PluginTabId[] } {
  if (stack.length === 0) return { target: null, stack: [] };
  return {
    target: stack[stack.length - 1],
    stack: stack.slice(0, -1),
  };
}

/**
 * Alt+← Back guard: only with a non-empty stack, focus inside the
 * inspector drawer, and not while typing. Callers preventDefault
 * only when this returns true.
 */
export function shouldHandleToolBack(args: {
  key: string;
  altKey: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  target: EditableTargetLike | null | undefined;
  stackLength: number;
  drawerFocus: boolean;
}): boolean {
  if (!args.altKey || args.ctrlKey || args.metaKey || args.shiftKey) {
    return false;
  }
  if (args.key !== 'ArrowLeft') return false;
  if (args.stackLength <= 0 || !args.drawerFocus) return false;
  return !isEditableTarget(args.target);
}

/**
 * Redaction pill label, or null when nothing to flag: shown when
 * redaction is enabled OR the classification is not Internal.
 */
export function redactionPillLabel(
  enabled: boolean,
  classification: string,
): string | null {
  const marking = (classification ?? '').trim();
  const parts: string[] = [];
  if (enabled) parts.push('REDACTED');
  if (marking && marking.toLowerCase() !== 'internal') {
    parts.push(marking.toUpperCase());
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/* ---------------------------------------------------------- mode chips */

export type ModeChipId =
  | 'xray'
  | 'bare'
  | 'measure'
  | 'peek'
  | 'whatif'
  | 'dnp-sync'
  | 'jumper-sync';

export interface ModeChip {
  id: ModeChipId;
  label: string;
  /** What-If has no ✕: dismissing must never restore removals. */
  dismissible: boolean;
  title: string;
}

export interface ModeChipState {
  xray: boolean;
  bareBoard: boolean;
  measureMode: boolean;
  /** Active plane-peek layer name, or null. */
  peekLayer: string | null;
  /** Effective virtually-removed count (manual ∪ synced DNP). */
  removedCount: number;
  dnpSyncOn: boolean;
  dnpCount: number;
  jumperSyncOn: boolean;
  jumperCount: number;
}

export function buildModeChips(s: ModeChipState): ModeChip[] {
  const chips: ModeChip[] = [];
  if (s.xray) {
    chips.push({
      id: 'xray', label: 'X-Ray', dismissible: true,
      title: 'X-Ray translucency is on — ✕ turns it off',
    });
  }
  if (s.bareBoard) {
    chips.push({
      id: 'bare', label: 'Bare', dismissible: true,
      title: 'Bare Board view (components hidden) — ✕ shows components',
    });
  }
  if (s.measureMode) {
    chips.push({
      id: 'measure', label: 'Measure', dismissible: true,
      title: 'Measure mode is on — ✕ turns it off',
    });
  }
  if (s.peekLayer) {
    chips.push({
      id: 'peek', label: `Peek: ${s.peekLayer}`, dismissible: true,
      title: `Plane Peek isolating ${s.peekLayer} — ✕ clears Peek and restores layers`,
    });
  }
  if (s.removedCount > 0) {
    chips.push({
      id: 'whatif',
      label: `What-If: ${s.removedCount} removed`,
      dismissible: false,
      title: 'Virtually removed parts — click to open the What-If popover (Clear never restores these)',
    });
  }
  if (s.dnpSyncOn) {
    chips.push({
      id: 'dnp-sync',
      label: `DNP sync${s.dnpCount > 0 ? ` (${s.dnpCount})` : ''}`,
      dismissible: true,
      title: 'Rework DNP sync is on — ✕ turns sync off (manual removals kept)',
    });
  }
  if (s.jumperSyncOn) {
    chips.push({
      id: 'jumper-sync',
      label: `${s.jumperCount} jumper${s.jumperCount === 1 ? '' : 's'}`,
      dismissible: true,
      title: 'White-wire jumper sync is on — ✕ turns sync off',
    });
  }
  return chips;
}

export const MODE_CHIP_VISIBLE_CAP = 5;

/** Cap visible chips; the rest collapse into a "+N more" overflow. */
export function capModeChips(
  chips: readonly ModeChip[],
  cap: number = MODE_CHIP_VISIBLE_CAP,
): { visible: ModeChip[]; overflow: ModeChip[] } {
  if (chips.length <= cap) return { visible: [...chips], overflow: [] };
  return {
    visible: chips.slice(0, Math.max(1, cap)),
    overflow: chips.slice(Math.max(1, cap)),
  };
}
