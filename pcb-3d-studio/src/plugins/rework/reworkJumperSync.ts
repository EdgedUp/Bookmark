/**
 * Stage 3B — Rework white-wire what-if jumpers (pure logic).
 *
 * Bridges Rework white-wire mods (durable traveler instructions) and
 * connectivity queries: while the session-only toggle is ON, each
 * eligible visible `white-wire` / `wire-and-deadbug` mod (wire leg
 * only) resolves to a {@link VirtualJumper} — a pin-to-pin estimated
 * edge that pathfinding / power tree may traverse at a penalty.
 * Nothing here mutates the ConnectivityGraph, IPC geometry,
 * `row.populate`, or manual depopulate/undo state; jumpers are a
 * query-time overlay only, exactly like virtual depopulate.
 *
 * Target formats verified against App.tsx / ReworkPanel.tsx:
 *  - exact pin id (e.g. `pin/Q8.3`) when a pin was picked/typed and
 *    matched (`state.pins` ids == graph record pin ids), with
 *    `fromDisplayLabel` = `RefDes.Pin`;
 *  - raw pad feature id (`feat/top_pads_1/4392`) when an exact pad
 *    mesh was picked; the display label then carries the spatially
 *    nearest `RefDes.Pin` and `targetResolved === true`;
 *  - bare component id (viewer/BOM id) with a bare `RefDes` label
 *    when no exact pad was picked — never a pin, always skipped;
 *  - typed/unmatched text with `targetResolved === false`;
 *  - legacy/imported mods may leave `targetResolved` undefined.
 *
 * Resolution is fail-closed: an end resolves only to an exact
 * unambiguous pin (pin id present in the index, or — for a resolved
 * `feat/...` pad target only — an exact unambiguous `RefDes.Pin`
 * key from the display label). Everything else is skipped with a
 * diagnostic; no pin is ever guessed from a component, a via/hole,
 * or a nearest-neighbour label on a non-pad target.
 */
import type { ReworkMod } from './reworkData';

/** One resolved white-wire what-if jumper: pin-to-pin, estimated. */
export interface VirtualJumper {
  /** Rework mod id (stable identity for diagnostics/overlay). */
  id: string;
  /** Operator label of the mod, e.g. `W1`. */
  label: string;
  fromPinId: string;
  toPinId: string;
  /**
   * The mod also requires a trace cut. The jumper bridges the two
   * pads, but the existing copper is NOT severed in the what-if
   * model — queries may still route over the uncut trace.
   */
  cutTraceRequired?: boolean;
  /** Always true: a planned wire is not proven copper. */
  estimated: true;
}

/** Minimal pin shape the resolver needs (graph ConnPin and App
 *  PinSummary both satisfy it; `key` defaults to `refDes.number`). */
export interface JumperPinRef {
  id: string;
  refDes: string;
  number: string;
  componentId?: string;
  key?: string;
}

export interface JumperPinIndex {
  pins: readonly JumperPinRef[];
  /** Authoritative id map when the caller has the graph. */
  pinById?: ReadonlyMap<string, JumperPinRef>;
}

export interface JumperDiagnostic {
  modId: string;
  label: string;
  status: 'resolved' | 'skipped';
  message: string;
}

export interface JumperResolution {
  jumpers: VirtualJumper[];
  /** One entry per eligible visible wire mod, in mod order. */
  diagnostics: JumperDiagnostic[];
}

/** Visible mods with a wire leg. Hidden mods are excluded from the
 *  traveler, so they must not jumper either; `deadbug` alone has no
 *  wire leg and `remove-component` is Stage 3A's toggle. */
export function isEligibleJumperMod(mod: ReworkMod): boolean {
  return mod.visible
    && (mod.kind === 'white-wire' || mod.kind === 'wire-and-deadbug');
}

type EndResult =
  | { pin: JumperPinRef }
  | { error: string };

function resolveEnd(
  mod: ReworkMod,
  which: 'from' | 'to',
  pinById: ReadonlyMap<string, JumperPinRef>,
  pinsByKey: ReadonlyMap<string, JumperPinRef[]>,
  componentIds: ReadonlySet<string>,
  refDesSet: ReadonlySet<string>,
): EndResult {
  const endName = which === 'from' ? 'Start (A)' : 'End (B)';
  const target = (which === 'from' ? mod.fromTarget : mod.toTarget).trim();
  const label = (which === 'from'
    ? mod.fromDisplayLabel : mod.toDisplayLabel)?.trim() ?? '';
  const resolvedFlag = which === 'from'
    ? mod.fromTargetResolved : mod.toTargetResolved;
  const termination = which === 'from'
    ? mod.fromTerminationMode : mod.toTerminationMode;

  // A lifted lead is electrically detached from its pad net: the
  // wire lands on the lead, so bridging pad-to-pad would invent a
  // connection. Rejected even when the part is virtually removed
  // (the bare pad is then not where the wire goes either).
  // `pad-lead-lifted` (wire on the vacated pad) and
  // `lifted-lead-and-pad` (wire bridged down to the pad) do land on
  // the pad net, as does legacy undefined (estimated).
  if (termination === 'lifted-lead') {
    return {
      error: `${endName} lifted-lead end skipped — wire lands on the `
        + 'lifted lead, not the pad net',
    };
  }
  if (resolvedFlag === false) {
    return {
      error: `${endName} target "${target || label || '(empty)'}" is `
        + 'unresolved (not matched to board geometry) — skipped',
    };
  }
  if (!target) {
    return { error: `${endName} has no target — skipped` };
  }
  // Exact pin id wins, whatever the label says.
  const byId = pinById.get(target);
  if (byId) return { pin: byId };

  const componentOnly = (): EndResult => ({
    error: mod.kind === 'wire-and-deadbug'
      ? `${endName} deadbug/component-only target skipped — pick an exact pad`
      : `${endName} component-only target skipped — pick an exact pad`,
  });

  if (target.startsWith('feat/')) {
    // Exact pad mesh: the display label carries RefDes.Pin. Only an
    // exact, unambiguous key resolves; a bare RefDes label means the
    // nearest-pin lookup found nothing within range.
    if (!label.includes('.')) return componentOnly();
    const matches = pinsByKey.get(label) ?? [];
    if (matches.length === 1) return { pin: matches[0] };
    if (matches.length > 1) {
      return {
        error: `${endName} pad label "${label}" is ambiguous `
          + `(${matches.length} pins share that key) — skipped`,
      };
    }
    return {
      error: `${endName} pad label "${label}" not found among board pins — skipped`,
    };
  }
  if (/^(via|hole)\//.test(target)) {
    return {
      error: `${endName} via/hole target skipped — pick an exact pad`,
    };
  }
  // Bare component id / bare RefDes: no exact pad was picked.
  if (componentIds.has(target) || refDesSet.has(target)
    || (label && !label.includes('.'))) {
    return componentOnly();
  }
  return {
    error: `${endName} target "${target}" is not an exact pin id — `
      + 'pick an exact pad',
  };
}

/**
 * Resolve eligible visible wire mods to virtual jumpers.
 * Removed-component bare pads are allowed (the pad copper remains);
 * only the lifted-lead termination rejects an end. Duplicate mods
 * bridging the same pin pair each resolve (parallel wires are real);
 * query layers price each hop once per traversal.
 */
export function resolveVirtualJumpers(
  mods: readonly ReworkMod[],
  index: JumperPinIndex,
): JumperResolution {
  const pinById = index.pinById
    ?? new Map(index.pins.map((p) => [p.id, p]));
  const pinsByKey = new Map<string, JumperPinRef[]>();
  const componentIds = new Set<string>();
  const refDesSet = new Set<string>();
  for (const pin of index.pins) {
    const key = pin.key ?? `${pin.refDes}.${pin.number}`;
    const list = pinsByKey.get(key) ?? [];
    // Same pin listed twice (record + derived) is not ambiguity.
    if (!list.some((p) => p.id === pin.id)) list.push(pin);
    pinsByKey.set(key, list);
    if (pin.componentId) componentIds.add(pin.componentId);
    refDesSet.add(pin.refDes);
  }

  const jumpers: VirtualJumper[] = [];
  const diagnostics: JumperDiagnostic[] = [];
  for (const mod of mods) {
    if (!isEligibleJumperMod(mod)) continue;
    const from = resolveEnd(mod, 'from', pinById, pinsByKey, componentIds, refDesSet);
    const to = 'pin' in from
      ? resolveEnd(mod, 'to', pinById, pinsByKey, componentIds, refDesSet)
      : from;
    if (!('pin' in from) || !('pin' in to)) {
      const error = !('pin' in from) ? from.error : (to as { error: string }).error;
      diagnostics.push({
        modId: mod.id, label: mod.label, status: 'skipped',
        message: `${mod.label}: ${error}`,
      });
      continue;
    }
    if (from.pin.id === to.pin.id) {
      diagnostics.push({
        modId: mod.id, label: mod.label, status: 'skipped',
        message: `${mod.label}: both ends resolve to the same pin `
          + `(${from.pin.key ?? `${from.pin.refDes}.${from.pin.number}`}) — skipped`,
      });
      continue;
    }
    const jumper: VirtualJumper = {
      id: mod.id,
      label: mod.label,
      fromPinId: from.pin.id,
      toPinId: to.pin.id,
      ...(mod.cutTraceRequired ? { cutTraceRequired: true } : {}),
      estimated: true,
    };
    jumpers.push(jumper);
    const notes: string[] = [];
    if (mod.kind === 'wire-and-deadbug') {
      notes.push('wire leg only — deadbug component not modeled');
    }
    if (mod.cutTraceRequired) {
      notes.push('trace cut required but NOT severed in what-if model');
    }
    diagnostics.push({
      modId: mod.id, label: mod.label, status: 'resolved',
      message: `${mod.label}: ${from.pin.key ?? `${from.pin.refDes}.${from.pin.number}`}`
        + ` → ${to.pin.key ?? `${to.pin.refDes}.${to.pin.number}`} (estimated)`
        + (notes.length ? ` — ${notes.join('; ')}` : ''),
    });
  }
  return { jumpers, diagnostics };
}

/** Session-only jumper toggle, scoped to one board identity. */
export interface ReworkJumperSyncState {
  boardKey: string;
  on: boolean;
}

export function emptyReworkJumperSync(boardKey: string): ReworkJumperSyncState {
  return { boardKey, on: false };
}

/** Board swap resets the toggle OFF so no stale jumpers can apply. */
export function reworkJumperSyncForBoard(
  state: ReworkJumperSyncState,
  boardKey: string,
): ReworkJumperSyncState {
  return state.boardKey === boardKey ? state : emptyReworkJumperSync(boardKey);
}

export function isReworkJumperSyncOn(
  state: ReworkJumperSyncState,
  boardKey: string,
): boolean {
  return state.on && state.boardKey === boardKey;
}
