import type { PluginTabId } from '../core/pluginTypes';

export interface KeyboardShortcutEntry {
  keys: string;
  action: string;
  scope: string;
  /** Short label shown in the compact ViewportDock Controls & Shortcuts popover. */
  dockLabel?: string;
}

/**
 * Single source of truth for PCB viewer keyboard & mouse shortcuts, shared by
 * `ViewportDock` and the lazy `TutorialsModal` Reference & Commands tab.
 */
export const KEYBOARD_SHORTCUTS: readonly KeyboardShortcutEntry[] = [
  { keys: '?', action: 'Open / close Interactive Tutorials & Field Guide', scope: 'Global', dockLabel: 'Interactive Tutorials & Guide' },
  { keys: 'Ctrl/Cmd + K', action: 'Open unified Search & > super-command palette', scope: 'Board loaded', dockLabel: 'Search parts, nets, or tools' },
  { keys: '1 – 6', action: 'Switch workspace rail (Explore, Signals, Verify, Review, Rework, Info)', scope: 'Board loaded', dockLabel: 'Switch inspector workspace' },
  { keys: 'T / B / I', action: 'Snap camera to Top, Bottom, or Isometric view', scope: 'Board loaded', dockLabel: 'Top / Bottom / Iso view' },
  { keys: 'F', action: 'Focus & zoom camera onto the currently selected part, pin, or net', scope: 'Selection active', dockLabel: 'Focus selected element' },
  { keys: 'X', action: 'Toggle X-Ray translucent copper/stackup mode', scope: 'Board loaded', dockLabel: 'Toggle X-Ray mode' },
  { keys: 'Shift + B', action: 'Toggle Bare Board mode (hide components to inspect copper & pads)', scope: 'Board loaded', dockLabel: 'Toggle Bare Board view' },
  { keys: 'M', action: 'Toggle Measure mode and open the Verify → Measure tool', scope: 'Board loaded', dockLabel: 'Toggle Measure mode' },
  { keys: 'Ctrl + Z', action: 'Undo the last virtual component removal', scope: 'Board loaded', dockLabel: 'Undo virtual removal' },
  { keys: 'Alt + ←', action: 'Return to the previous inspector tool', scope: 'Drawer / 3D Canvas', dockLabel: 'Back to previous tool' },
  { keys: 'Esc', action: 'Dismiss active modal, popover, mode (Measure/Pin), or clear selection', scope: 'Global', dockLabel: 'Close popover, then clear selection' },
  { keys: 'Left Drag / Scroll', action: 'Orbit 3D board and zoom (Right Drag or two-finger drag pans)', scope: '3D Canvas' },
];

export const DOCK_SHORTCUT_ROWS: ReadonlyArray<[string, string]> = KEYBOARD_SHORTCUTS
  .filter((entry) => Boolean(entry.dockLabel))
  .map((entry) => [entry.keys, entry.dockLabel as string]);

/** Compact shortcut badge shown next to matching tools inside All Tools. */
export const TOOL_SHORTCUT_BADGES: Partial<Record<PluginTabId, string>> = {
  bom: '1',
  connectivity: '2',
  drc: '3',
  measure: 'M',
  review: '4',
  rework: '5',
  stats: '6',
};

/** Contextual tutorial target for every inspector tool (`?` button in drawer header). */
export const TUTORIAL_TARGET_BY_TAB: Record<PluginTabId, { trackId: string; stepIndex: number }> = {
  bom: { trackId: 'explore-workspace', stepIndex: 0 },
  layers: { trackId: 'explore-workspace', stepIndex: 2 },
  stackup: { trackId: 'explore-workspace', stepIndex: 2 },
  models: { trackId: 'explore-workspace', stepIndex: 3 },
  connectivity: { trackId: 'signals-workspace', stepIndex: 0 },
  nets: { trackId: 'signals-workspace', stepIndex: 1 },
  signals: { trackId: 'signals-workspace', stepIndex: 2 },
  drc: { trackId: 'verify-workspace', stepIndex: 0 },
  measure: { trackId: 'verify-workspace', stepIndex: 1 },
  diff: { trackId: 'verify-workspace', stepIndex: 2 },
  conformance: { trackId: 'verify-workspace', stepIndex: 3 },
  review: { trackId: 'review-workspace', stepIndex: 0 },
  annotations: { trackId: 'review-workspace', stepIndex: 1 },
  assembly: { trackId: 'review-workspace', stepIndex: 2 },
  present: { trackId: 'review-workspace', stepIndex: 2 },
  rework: { trackId: 'rework-info-privacy', stepIndex: 0 },
  stats: { trackId: 'rework-info-privacy', stepIndex: 2 },
  performance: { trackId: 'rework-info-privacy', stepIndex: 2 },
};
