/**
 * Stage 3A — Rework DNP sync (pure logic).
 *
 * Bridges virtual depopulate (session-only what-if) and Rework
 * `remove-component` mods (durable traveler instructions):
 *  - promote a manually removed part to a remove-component mod
 *    (manual removal + its undo stack are never touched), and
 *  - optionally (session-only toggle, default OFF) apply active
 *    remove-component mods to the what-if removed set, so hiding,
 *    ghosts, pathfinding, power tree and WHAT-IF banners all see
 *    the union of manual + rework removals.
 *
 * "Active" = kind `remove-component` and `visible` (hidden mods are
 * excluded from the traveler, so they must not depopulate either).
 * No IPC geometry, `row.populate`, or manual undo state is mutated.
 */
import {
  createDefaultReworkMod,
  type ReworkMod,
  type ReworkPoint2D,
  type ReworkSide,
} from './reworkData';

export interface ReworkDnpComponentRef {
  id: string;
  refDes: string;
  partNumber?: string;
  side?: string;
}

export function isActiveRemoveComponentMod(mod: ReworkMod): boolean {
  return mod.kind === 'remove-component' && mod.visible;
}

/** RefDes a remove-component mod points at, from labels or target id. */
export function removeComponentModRefDes(mod: ReworkMod): string | null {
  const candidates = [
    mod.fromDisplayLabel, mod.toDisplayLabel, mod.fromTarget, mod.toTarget,
  ];
  for (const raw of candidates) {
    const text = (raw ?? '').trim();
    if (!text) continue;
    const stripped = text.replace(/^(pin|comp|cmp|via|hole)\//i, '');
    // Pin labels ("R5.1") resolve to their owning component.
    const refDes = stripped.split('.')[0].trim();
    if (refDes) return refDes;
  }
  return null;
}

/**
 * Resolve one active remove-component mod to a BOM component id.
 * Exact id match wins; otherwise case-insensitive refDes match.
 * Unresolvable mods (typed target, other board) return null and
 * never depopulate anything.
 */
export function resolveRemoveComponentModId(
  mod: ReworkMod,
  bomRows: readonly ReworkDnpComponentRef[],
): string | null {
  if (!isActiveRemoveComponentMod(mod)) return null;
  for (const target of [mod.fromTarget, mod.toTarget]) {
    const id = (target ?? '').trim();
    if (id && bomRows.some((r) => r.id === id)) return id;
  }
  const refDes = removeComponentModRefDes(mod);
  if (!refDes) return null;
  const row = bomRows.find(
    (r) => r.refDes.toLowerCase() === refDes.toLowerCase(),
  );
  return row?.id ?? null;
}

/** Component ids covered by active remove-component mods ("also in Rework"). */
export function reworkDnpComponentIds(
  mods: readonly ReworkMod[],
  bomRows: readonly ReworkDnpComponentRef[],
): ReadonlySet<string> {
  const out = new Set<string>();
  for (const mod of mods) {
    const id = resolveRemoveComponentModId(mod, bomRows);
    if (id) out.add(id);
  }
  return out;
}

export function findActiveRemoveComponentMod(
  mods: readonly ReworkMod[],
  component: ReworkDnpComponentRef,
  bomRows: readonly ReworkDnpComponentRef[] = [],
): ReworkMod | null {
  for (const mod of mods) {
    if (!isActiveRemoveComponentMod(mod)) continue;
    if (mod.fromTarget === component.id || mod.toTarget === component.id) {
      return mod;
    }
    const resolved = bomRows.length
      ? resolveRemoveComponentModId(mod, bomRows)
      : null;
    if (resolved === component.id) return mod;
    const refDes = removeComponentModRefDes(mod);
    if (refDes && refDes.toLowerCase() === component.refDes.toLowerCase()) {
      return mod;
    }
  }
  return null;
}

export interface PromoteToReworkDnpArgs {
  component: ReworkDnpComponentRef;
  side: ReworkSide;
  ptMm: ReworkPoint2D;
  /** True when ptMm came from real board geometry. */
  resolved: boolean;
  bomRows?: readonly ReworkDnpComponentRef[];
}

export interface PromoteToReworkDnpResult {
  mods: ReworkMod[];
  mod: ReworkMod;
  /** False when an active mod already covers the part (dedupe). */
  created: boolean;
}

/**
 * Promote a virtually removed part to a remove-component ReworkMod,
 * field-for-field like App's context-menu `remove-part` handler.
 * Dedupes against active mods for the same component id/refDes:
 * the existing mod is returned and `mods` is unchanged (same ref).
 */
export function promoteToReworkDnp(
  mods: readonly ReworkMod[],
  args: PromoteToReworkDnpArgs,
): PromoteToReworkDnpResult {
  const existing = findActiveRemoveComponentMod(
    mods, args.component, args.bomRows ?? [],
  );
  if (existing) return { mods: [...mods], mod: existing, created: false };
  const { component } = args;
  const mod = createDefaultReworkMod(mods.length + 1, 'remove-component');
  mod.side = args.side;
  mod.fromTarget = component.id;
  mod.fromDisplayLabel = component.refDes;
  mod.fromPt = args.ptMm;
  mod.fromTargetResolved = args.resolved;
  mod.toTarget = component.id;
  mod.toDisplayLabel = component.refDes;
  mod.toPt = args.ptMm;
  mod.toTargetResolved = args.resolved;
  mod.notes = `Remove / depopulate ${component.refDes}`
    + `${component.partNumber ? ` (${component.partNumber})` : ''}. `
    + 'Dress pads flat per IPC-7711/7721 2.3.1.';
  return { mods: [...mods, mod], mod, created: true };
}

/**
 * Effective what-if removed set: manual removals always; active
 * rework DNP ids only while the sync toggle is ON. Turning sync OFF
 * restores rework-only parts; manual removals (and their undo
 * stack, owned elsewhere) are untouched either way. Overlap in both
 * directions therefore stays removed until both sources clear.
 */
export function effectiveRemovedIds(
  manualRemovedIds: ReadonlySet<string>,
  reworkDnpIds: ReadonlySet<string>,
  syncOn: boolean,
): ReadonlySet<string> {
  if (!syncOn || reworkDnpIds.size === 0) return manualRemovedIds;
  const out = new Set(manualRemovedIds);
  for (const id of reworkDnpIds) out.add(id);
  return out;
}

/**
 * True when a part is hidden solely by Rework DNP sync (in the
 * effective set but not manually removed). Context menus must not
 * offer a manual remove toggle for such parts — clicking it would
 * add a manual removal that survives turning sync OFF.
 */
export function isReworkSyncOnlyRemoved(
  id: string,
  manualRemovedIds: ReadonlySet<string>,
  effectiveIds: ReadonlySet<string>,
): boolean {
  return effectiveIds.has(id) && !manualRemovedIds.has(id);
}

/** Session-only sync toggle, scoped to one board identity. */
export interface ReworkDnpSyncState {
  boardKey: string;
  on: boolean;
}

export function emptyReworkDnpSync(boardKey: string): ReworkDnpSyncState {
  return { boardKey, on: false };
}

/** Board swap resets the toggle OFF so no stale ids can apply. */
export function reworkDnpSyncForBoard(
  state: ReworkDnpSyncState,
  boardKey: string,
): ReworkDnpSyncState {
  return state.boardKey === boardKey ? state : emptyReworkDnpSync(boardKey);
}

export function isReworkDnpSyncOn(
  state: ReworkDnpSyncState,
  boardKey: string,
): boolean {
  return state.on && state.boardKey === boardKey;
}
