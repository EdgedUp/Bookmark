/**
 * All Tools preferences (UI Batch 3A): recent + pinned tools.
 * Pure validation/update helpers; storage is injected so file:// /
 * private-browsing failures never break navigation.
 */
import type { PluginTabId } from '../core/pluginTypes';
import { getDefaultLocalStorage, safeStorageSet } from './safeStorage';
import {
  ALL_WORKSPACE_TOOLS,
  type WorkspaceTool,
} from '../config/workspaces';

export const TOOL_PREFS_KEY = 'dla-pcb3d-tool-prefs-v1';
export const RECENT_TOOLS_CAP = 5;

export interface ToolPrefs {
  recent: PluginTabId[];
  pinned: PluginTabId[];
}

export interface ToolPrefsStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const VALID_IDS = new Set<string>(ALL_WORKSPACE_TOOLS.map((t) => t.id));

function sanitizeIds(raw: unknown, cap: number): PluginTabId[] {
  if (!Array.isArray(raw)) return [];
  const out: PluginTabId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !VALID_IDS.has(item)) continue;
    const id = item as PluginTabId;
    if (out.includes(id)) continue;
    out.push(id);
    if (out.length >= cap) break;
  }
  return out;
}

export function parseToolPrefs(raw: string | null | undefined): ToolPrefs {
  if (!raw) return { recent: [], pinned: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<ToolPrefs> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { recent: [], pinned: [] };
    }
    return {
      recent: sanitizeIds(parsed.recent, RECENT_TOOLS_CAP),
      pinned: sanitizeIds(parsed.pinned, ALL_WORKSPACE_TOOLS.length),
    };
  } catch {
    return { recent: [], pinned: [] };
  }
}

export function loadToolPrefs(
  storage?: ToolPrefsStorage | null,
): ToolPrefs {
  try {
    const store = storage ?? getDefaultLocalStorage();
    return parseToolPrefs(store?.getItem(TOOL_PREFS_KEY));
  } catch {
    return { recent: [], pinned: [] };
  }
}

export function saveToolPrefs(
  prefs: ToolPrefs,
  storage?: ToolPrefsStorage | null,
): void {
  try {
    const store = storage ?? getDefaultLocalStorage();
    if (store) safeStorageSet(TOOL_PREFS_KEY, JSON.stringify(prefs), store);
  } catch {
    /* file:// or private browsing: prefs are best-effort */
  }
}

/** Most-recent-first, deduped, capped. Invalid ids are ignored. */
export function recordRecentTool(
  prefs: ToolPrefs,
  tab: PluginTabId,
): ToolPrefs {
  if (!VALID_IDS.has(tab)) return prefs;
  const recent = [tab, ...prefs.recent.filter((id) => id !== tab)]
    .slice(0, RECENT_TOOLS_CAP);
  if (
    recent.length === prefs.recent.length
    && recent.every((id, i) => id === prefs.recent[i])
  ) {
    return prefs;
  }
  return { ...prefs, recent };
}

export function togglePinnedTool(
  prefs: ToolPrefs,
  tab: PluginTabId,
): ToolPrefs {
  if (!VALID_IDS.has(tab)) return prefs;
  const pinned = prefs.pinned.includes(tab)
    ? prefs.pinned.filter((id) => id !== tab)
    : [...prefs.pinned, tab];
  return { ...prefs, pinned };
}

/** Case-insensitive filter over label/short label/description/keywords. */
export function filterWorkspaceTools(
  tools: readonly WorkspaceTool[],
  query: string,
): WorkspaceTool[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...tools];
  const terms = q.split(/\s+/).filter(Boolean);
  return tools.filter((tool) => {
    const haystack = [
      tool.label,
      tool.shortLabel,
      tool.description,
      tool.keywords,
      tool.id,
    ].join(' ').toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}
