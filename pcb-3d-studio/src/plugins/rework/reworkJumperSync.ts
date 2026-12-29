/**
 * Stage 3B — Rework white-wire what-if jumpers (pure logic).
 *
 * Bridges Rework white-wire mods (durable traveler instructions) and
 * connectivity queries: while the session-only toggle is ON, each
 * eligible visible `white-wire` / `wire-and-deadbug` mod (wire leg
 * only) resolves to a {@link VirtualJumper} — a pin-to-pin estimated
 * edge that pathfinding / power tree may traverse at a penalty.
 * Lifted-lead terminations are modeled: `pad-lead-lifted` severs
 * pin<->component (wire on the vacated pad), `lifted-lead` severs
 * pad<->lead (wire on the lead node, bonded to the component only,
 * never the pad net), and `lifted-lead-and-pad` stays bonded to the
 * pad. Trace cuts (`cutTraceRequired`) are NOT severed.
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
export type JumperEndSide = 'pad' | 'lead';

export interface VirtualJumper {
  /** Rework mod id (stable identity for diagnostics/overlay). */
  id: string;
  /** Operator label of the mod, e.g. `W1`. */
  label: string;
  fromPinId: string;
  toPinId: string;
  /** Which side of the pin the wire lands on. Absent = legacy pad. */
  fromSide?: JumperEndSide;
  toSide?: JumperEndSide;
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

/** One pin whose lead is lifted in the what-if model (deduped by
 *  pin + mode; same-mode duplicate mods merge, parallel jumpers
 *  still each resolve). */
export interface LiftedLeadPin {
  pinId: string;
  mode: 'pad-lead-lifted' | 'lifted-lead';
  modIds: string[];
  labels: string[];
}

export interface JumperResolution {
  jumpers: VirtualJumper[];
  /** Deduped lifted pins from resolved mods, in first-seen order. */
  liftedLeads: LiftedLeadPin[];
  /** One entry per eligible visible wire mod, in mod order. */
  diagnostics: JumperDiagnostic[];
}

export interface ResolveJumpersOptions {
  /** Virtually removed components (id or refDes): a `lifted-lead`
   *  end on one is skipped with a diagnostic (no lead to bond);
   *  a `pad-lead-lifted` bare pad stays allowed. */
  removedComponentIds?: ReadonlySet<string>;
}

/** Visible mods with a wire leg. Hidden mods are excluded from the
 *  traveler, so they must not jumper either; `deadbug` alone has no
 *  wire leg and `remove-component` is Stage 3A's toggle. */
export function isEligibleJumperMod(mod: ReworkMod): boolean {
  return mod.visible
    && (mod.kind === 'white-wire' || mod.kind === 'wire-and-deadbug');
}

type EndResult =
  | {
    pin: JumperPinRef;
    side: JumperEndSide | undefined;
    termination: ReworkMod['fromTerminationMode'];
  }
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

  // Lifted-lead modeling: `lifted-lead` lands on the lead node
  // (component side only, severed from the pad net);
  // `pad-lead-lifted` / `lifted-lead-and-pad` / `pad-with-lead`
  // land on the pad. Legacy undefined keeps no side (pad, estimated).
  const side: JumperEndSide | undefined = termination === undefined
    ? undefined
    : termination === 'lifted-lead' ? 'lead' : 'pad';
  const ok = (pin: JumperPinRef): EndResult => ({ pin, side, termination });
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
  if (byId) return ok(byId);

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
    if (matches.length === 1) return ok(matches[0]);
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
 * Removed-component bare pads are allowed (the pad copper remains),
 * including `pad-lead-lifted` ends; a `lifted-lead` end on a
 * virtually removed component is skipped with a diagnostic (the
 * lead is gone with the part). Duplicate mods bridging the same
 * pin pair each resolve (parallel wires are real); query layers
 * price each hop once per traversal. Same-mode lifted claims on a
 * pin dedupe into one {@link LiftedLeadPin}; disagreeing claims
 * (sever vs bonded, or the two sever modes) on one pin fail
 * closed: every mod claiming that pin is skipped with a conflict
 * diagnostic and no lifted entry is emitted for it.
 */
export function resolveVirtualJumpers(
  mods: readonly ReworkMod[],
  index: JumperPinIndex,
  options: ResolveJumpersOptions = {},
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
  const removed = options.removedComponentIds ?? new Set<string>();
  const pinKey = (pin: JumperPinRef): string =>
    pin.key ?? `${pin.refDes}.${pin.number}`;
  const isRemovedPin = (pin: JumperPinRef): boolean =>
    removed.has(pin.refDes)
    || (pin.componentId !== undefined && removed.has(pin.componentId));

  interface Candidate {
    mod: ReworkMod;
    from: Extract<EndResult, { pin: JumperPinRef }>;
    to: Extract<EndResult, { pin: JumperPinRef }>;
  }
  const candidates: Candidate[] = [];
  const skipped = new Map<string, JumperDiagnostic>();
  for (const mod of mods) {
    if (!isEligibleJumperMod(mod)) continue;
    const from = resolveEnd(mod, 'from', pinById, pinsByKey, componentIds, refDesSet);
    const to = 'pin' in from
      ? resolveEnd(mod, 'to', pinById, pinsByKey, componentIds, refDesSet)
      : from;
    if (!('pin' in from) || !('pin' in to)) {
      const error = !('pin' in from) ? from.error : (to as { error: string }).error;
      skipped.set(mod.id, {
        modId: mod.id, label: mod.label, status: 'skipped',
        message: `${mod.label}: ${error}`,
      });
      continue;
    }
    if (from.pin.id === to.pin.id) {
      skipped.set(mod.id, {
        modId: mod.id, label: mod.label, status: 'skipped',
        message: `${mod.label}: both ends resolve to the same pin `
          + `(${pinKey(from.pin)}) — skipped`,
      });
      continue;
    }
    const liftedRemoved = [from, to].find(
      (e) => e.termination === 'lifted-lead' && isRemovedPin(e.pin),
    );
    if (liftedRemoved) {
      skipped.set(mod.id, {
        modId: mod.id, label: mod.label, status: 'skipped',
        message: `${mod.label}: lifted-lead end on ${pinKey(liftedRemoved.pin)} `
          + 'skipped — component is virtually removed, no lead to bond',
      });
      continue;
    }
    candidates.push({ mod, from, to });
  }

  // Termination claims per pin. Sever modes and bonded modes are
  // mutually exclusive physical states of one lead; undefined
  // (legacy) claims nothing and never conflicts.
  // Legacy undefined termination makes NO claim: a legacy wire
  // (lands on the pad) plus a 'lifted-lead' wire (lands on the
  // lead) on the same pin is a physically plausible pad+lead
  // intercept pair, NOT a conflict — both jumpers resolve.
  type Claim = 'pad-lead-lifted' | 'lifted-lead' | 'bonded';
  const claimOf = (
    t: ReworkMod['fromTerminationMode'],
  ): Claim | null => (t === 'pad-lead-lifted' || t === 'lifted-lead'
    ? t
    : t === 'pad-with-lead' || t === 'lifted-lead-and-pad' ? 'bonded' : null);
  const claimsByPin = new Map<string, Map<Claim, Candidate[]>>();
  for (const cand of candidates) {
    for (const end of [cand.from, cand.to]) {
      const claim = claimOf(end.termination);
      if (!claim) continue;
      const byClaim = claimsByPin.get(end.pin.id) ?? new Map();
      const list = byClaim.get(claim) ?? [];
      if (!list.includes(cand)) list.push(cand);
      byClaim.set(claim, list);
      claimsByPin.set(end.pin.id, byClaim);
    }
  }
  const conflicted = new Map<Candidate, string>();
  for (const [pinId, byClaim] of claimsByPin) {
    if (byClaim.size < 2) continue;
    const pin = pinById.get(pinId);
    const modes = [...byClaim.keys()].sort().join(' vs ');
    for (const list of byClaim.values()) {
      for (const cand of list) {
        if (!conflicted.has(cand)) {
          conflicted.set(cand,
            `conflicting termination modes on ${pin ? pinKey(pin) : pinId} `
            + `(${modes}) — skipped (fail closed)`);
        }
      }
    }
  }

  const jumpers: VirtualJumper[] = [];
  const liftedByPin = new Map<string, LiftedLeadPin>();
  const resolvedDiag = new Map<string, JumperDiagnostic>();
  for (const cand of candidates) {
    const { mod, from, to } = cand;
    const conflict = conflicted.get(cand);
    if (conflict) {
      skipped.set(mod.id, {
        modId: mod.id, label: mod.label, status: 'skipped',
        message: `${mod.label}: ${conflict}`,
      });
      continue;
    }
    jumpers.push({
      id: mod.id,
      label: mod.label,
      fromPinId: from.pin.id,
      toPinId: to.pin.id,
      ...(from.side ? { fromSide: from.side } : {}),
      ...(to.side ? { toSide: to.side } : {}),
      ...(mod.cutTraceRequired ? { cutTraceRequired: true } : {}),
      estimated: true,
    });
    const notes: string[] = [];
    for (const end of [from, to]) {
      if (end.termination === 'pad-lead-lifted'
        || end.termination === 'lifted-lead') {
        const existing = liftedByPin.get(end.pin.id);
        if (existing) {
          if (!existing.modIds.includes(mod.id)) existing.modIds.push(mod.id);
          if (!existing.labels.includes(mod.label)) {
            existing.labels.push(mod.label);
          }
        } else {
          liftedByPin.set(end.pin.id, {
            pinId: end.pin.id,
            mode: end.termination,
            modIds: [mod.id],
            labels: [mod.label],
          });
        }
        notes.push(end.termination === 'lifted-lead'
          ? `lifted lead modeled at ${pinKey(end.pin)} `
            + '(lead severed from pad net; wire bonds lead to component)'
          : `lifted lead modeled at ${pinKey(end.pin)} `
            + '(lead severed from pad; wire on vacated pad)');
      } else if (end.termination === 'lifted-lead-and-pad') {
        notes.push(`lifted-lead-and-pad at ${pinKey(end.pin)} `
          + 'bonded to pad (not severed)');
      }
    }
    if (mod.kind === 'wire-and-deadbug') {
      notes.push('wire leg only — deadbug component not modeled');
    }
    if (mod.cutTraceRequired) {
      notes.push('trace cut required but NOT severed in what-if model');
    }
    const endLabel = (e: Candidate['from']): string =>
      `${pinKey(e.pin)}${e.side === 'lead' ? ' (lead)' : ''}`;
    resolvedDiag.set(mod.id, {
      modId: mod.id, label: mod.label, status: 'resolved',
      message: `${mod.label}: ${endLabel(from)}`
        + ` → ${endLabel(to)} (estimated)`
        + (notes.length ? ` — ${notes.join('; ')}` : ''),
    });
  }
  const diagnostics: JumperDiagnostic[] = [];
  for (const mod of mods) {
    if (!isEligibleJumperMod(mod)) continue;
    const diag = resolvedDiag.get(mod.id) ?? skipped.get(mod.id);
    if (diag) diagnostics.push(diag);
  }
  return { jumpers, liftedLeads: [...liftedByPin.values()], diagnostics };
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
