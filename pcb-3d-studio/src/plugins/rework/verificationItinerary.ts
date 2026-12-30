/**
 * Rework Verification Itinerary — durable definition (pure, Stage 1/3).
 *
 * An itinerary is an ordered list of probe stops (pin / component /
 * net). Consecutive stops form a leg with an expected outcome
 * (connected / severed in the what-if model). Duplicate and revisited
 * stops are explicitly allowed (cycles are a feature: probe A -> B ->
 * A proves the return leg too); `breakBefore` starts a new segment so
 * imported pairs (Changes rows, mod endpoints) never invent a leg
 * between unrelated pairs. Checklist state rides on the destination
 * stop of each leg; sign-off is optional and never affects the
 * solver verdict.
 *
 * This module is definition/validation only: no graph, no DOM, no
 * mutation of connectivity/IPC state. Evaluation lives in
 * connectivity/verificationItineraryEngine.ts (query-time only).
 * The versioned shape embeds in What-If scenario JSON (Stage 3);
 * older scenarios without it parse unchanged.
 */
import type { ReworkMod } from './reworkData';

export const VERIFICATION_ITINERARY_VERSION = 1;
export const ITINERARY_MAX_STOPS = 65;
export const ITINERARY_MAX_LEGS = 64;
export const ITINERARY_MAX_CHAIN_TOKENS = 24;
export const ITINERARY_MAX_COVERAGE_MODS = 128;
export const ITINERARY_MAX_DIAGNOSTICS = 64;
export const ITINERARY_MAX_SEARCH_RESULTS = 12;
export const ITINERARY_NAME_MAX = 80;
export const ITINERARY_SPEC_MAX = 160;
export const ITINERARY_LABEL_MAX = 160;
export const ITINERARY_NOTE_MAX = 500;
export const ITINERARY_SIGNOFF_MAX = 80;

export type ItineraryStopKind = 'pin' | 'component' | 'net';
export type ItineraryExpectation = 'connected' | 'severed';

export interface ItineraryCheck {
  done: boolean;
  note: string;
  /** Optional per-leg sign-off initials/name. */
  signoff: string;
}

export interface ItineraryStop {
  id: string;
  kind: ItineraryStopKind;
  /** Pin key/id, refDes/component id, or net name/id. */
  spec: string;
  label?: string;
  /** Start a new segment: no leg from the previous stop. */
  breakBefore?: boolean;
  /** Expected what-if outcome of the leg arriving at this stop. */
  expectedFromPrev: ItineraryExpectation;
  check: ItineraryCheck;
}

export interface ItinerarySignoff {
  by: string;
  /** ISO timestamp, '' when unsigned. */
  at: string;
  note: string;
}

export interface VerificationItinerary {
  version: typeof VERIFICATION_ITINERARY_VERSION;
  name: string;
  stops: ItineraryStop[];
  signoff: ItinerarySignoff;
}

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;

export function sanitizeItineraryText(raw: string, max: number): string {
  return raw.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ')
    .trim().slice(0, max).trim();
}

export function emptyItineraryCheck(): ItineraryCheck {
  return { done: false, note: '', signoff: '' };
}

export function emptyVerificationItinerary(
  name = 'Rework verification',
): VerificationItinerary {
  return {
    version: VERIFICATION_ITINERARY_VERSION,
    name: sanitizeItineraryText(name, ITINERARY_NAME_MAX)
      || 'Rework verification',
    stops: [],
    signoff: { by: '', at: '', note: '' },
  };
}

/** Deterministic unique stop id: one past the largest numeric suffix. */
export function nextItineraryStopId(
  itinerary: Pick<VerificationItinerary, 'stops'>,
): string {
  let max = 0;
  for (const stop of itinerary.stops) {
    const m = /^stop-(\d+)$/.exec(stop.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  let n = max + 1;
  const taken = new Set(itinerary.stops.map((s) => s.id));
  while (taken.has(`stop-${n}`)) n += 1;
  return `stop-${n}`;
}

export function createItineraryStop(args: {
  id: string;
  kind: ItineraryStopKind;
  spec: string;
  label?: string;
  breakBefore?: boolean;
  expectedFromPrev?: ItineraryExpectation;
}): ItineraryStop {
  const spec = sanitizeItineraryText(args.spec, ITINERARY_SPEC_MAX);
  const label = args.label
    ? sanitizeItineraryText(args.label, ITINERARY_LABEL_MAX) : '';
  return {
    id: args.id,
    kind: args.kind,
    spec,
    ...(label && label !== spec ? { label } : {}),
    ...(args.breakBefore ? { breakBefore: true } : {}),
    expectedFromPrev: args.expectedFromPrev ?? 'connected',
    check: emptyItineraryCheck(),
  };
}

/**
 * Append stops (cap-enforced, ids re-minted on collision so imported
 * segments can be appended repeatedly). When `segment` is true and
 * the itinerary already has stops, the first appended stop breaks
 * before itself — no invented leg joins the two segments.
 */
export function appendItineraryStops(
  itinerary: VerificationItinerary,
  stops: readonly ItineraryStop[],
  opts: { segment?: boolean } = {},
): { itinerary: VerificationItinerary; added: number; truncated: boolean } {
  const room = Math.max(0, ITINERARY_MAX_STOPS - itinerary.stops.length);
  const accepted = stops.slice(0, room);
  const out: VerificationItinerary = {
    ...itinerary,
    stops: [...itinerary.stops],
    signoff: { ...itinerary.signoff },
  };
  accepted.forEach((stop, i) => {
    const copy: ItineraryStop = {
      ...stop,
      check: { ...stop.check },
      id: out.stops.some((s) => s.id === stop.id)
        ? nextItineraryStopId(out) : stop.id,
    };
    if (i === 0 && opts.segment && itinerary.stops.length > 0) {
      copy.breakBefore = true;
    }
    out.stops.push(copy);
  });
  return {
    itinerary: out,
    added: accepted.length,
    truncated: accepted.length < stops.length,
  };
}

export function moveItineraryStop(
  itinerary: VerificationItinerary, index: number, delta: -1 | 1,
): VerificationItinerary {
  const target = index + delta;
  if (index < 0 || index >= itinerary.stops.length
    || target < 0 || target >= itinerary.stops.length) {
    return itinerary;
  }
  const stops = [...itinerary.stops];
  const [moved] = stops.splice(index, 1);
  stops.splice(target, 0, moved);
  return { ...itinerary, stops };
}

export function duplicateItineraryStop(
  itinerary: VerificationItinerary, index: number,
): VerificationItinerary {
  const source = itinerary.stops[index];
  if (!source || itinerary.stops.length >= ITINERARY_MAX_STOPS) {
    return itinerary;
  }
  const copy: ItineraryStop = {
    ...source,
    id: nextItineraryStopId(itinerary),
    // A duplicate is a revisit leg, never a segment break.
    breakBefore: undefined,
    check: emptyItineraryCheck(),
  };
  const stops = [...itinerary.stops];
  stops.splice(index + 1, 0, copy);
  return { ...itinerary, stops };
}

export function removeItineraryStop(
  itinerary: VerificationItinerary, index: number,
): VerificationItinerary {
  if (index < 0 || index >= itinerary.stops.length) return itinerary;
  return {
    ...itinerary,
    stops: itinerary.stops.filter((_, i) => i !== index),
  };
}

export function updateItineraryStop(
  itinerary: VerificationItinerary,
  index: number,
  patch: Partial<ItineraryStop>,
): VerificationItinerary {
  if (index < 0 || index >= itinerary.stops.length) return itinerary;
  const stops = itinerary.stops.map((stop, i) => (i === index
    ? {
      ...stop,
      ...patch,
      check: { ...stop.check, ...(patch.check ?? {}) },
    }
    : stop));
  return { ...itinerary, stops };
}

/** Endpoint stops for one rework mod (builder "add mod endpoints"). */
export function itineraryStopsFromMod(mod: ReworkMod): ItineraryStop[] {
  const end = (
    target: string, label: string | undefined, breakBefore: boolean,
  ): ItineraryStop | null => {
    const cleanLabel = (label ?? '').trim();
    const cleanTarget = (target ?? '').trim();
    // Exact pad/via feature ids are not probe specs; the display
    // label (RefDes.Pin) is. Bare ids without a label still resolve
    // through resolveEndpoint when they are pin/component ids.
    const spec = cleanLabel
      || (/^(feat|via|hole)\//.test(cleanTarget) ? '' : cleanTarget);
    if (!spec) return null;
    const kind: ItineraryStopKind = spec.includes('.')
      && !spec.startsWith('net/') ? 'pin' : 'component';
    return createItineraryStop({
      id: `stop-mod-${mod.id}-${breakBefore ? 'a' : 'b'}`,
      kind,
      spec,
      label: cleanLabel || undefined,
      breakBefore,
      expectedFromPrev: 'connected',
    });
  };
  if (mod.kind === 'remove-component') {
    const only = end(mod.fromTarget, mod.fromDisplayLabel, true);
    return only ? [{ ...only, kind: 'component' as const }] : [];
  }
  const from = end(mod.fromTarget, mod.fromDisplayLabel, true);
  const to = end(mod.toTarget, mod.toDisplayLabel, false);
  return [from, to].filter((s): s is ItineraryStop => Boolean(s));
}

/* ------------------------------------------------ scenario embed */

const STOP_KEYS = new Set([
  'id', 'kind', 'spec', 'label', 'breakBefore', 'expectedFromPrev',
  'check',
]);
const CHECK_KEYS = new Set(['done', 'note', 'signoff']);
const SIGNOFF_KEYS = new Set(['by', 'at', 'note']);
const ITINERARY_KEYS = new Set(['version', 'name', 'stops', 'signoff']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function keysOk(
  obj: Record<string, unknown>, allowed: ReadonlySet<string>,
): boolean {
  return Object.keys(obj).every(
    (k) => allowed.has(k) && !FORBIDDEN_KEYS.has(k),
  );
}

export type ParseItineraryResult =
  | { ok: true; itinerary: VerificationItinerary }
  | { ok: false; error: string };

/**
 * Strict, zero-throw validation of an embedded itinerary. Any defect
 * rejects the whole value — scenario import must not partially apply.
 */
export function parseVerificationItinerary(
  raw: unknown,
): ParseItineraryResult {
  const fail = (error: string): ParseItineraryResult => ({ ok: false, error });
  try {
    if (!isPlainObject(raw)) return fail('Itinerary must be an object.');
    if (!keysOk(raw, ITINERARY_KEYS)) {
      return fail('Itinerary contains an unknown or forbidden key.');
    }
    if (raw.version !== VERIFICATION_ITINERARY_VERSION) {
      return fail(
        `Unsupported itinerary version (expected ${VERIFICATION_ITINERARY_VERSION}).`,
      );
    }
    if (typeof raw.name !== 'string'
      || raw.name.length > ITINERARY_NAME_MAX) {
      return fail('Itinerary name is invalid.');
    }
    if (!Array.isArray(raw.stops)) return fail('Itinerary stops must be an array.');
    if (raw.stops.length > ITINERARY_MAX_STOPS) {
      return fail(`Itinerary exceeds ${ITINERARY_MAX_STOPS} stops.`);
    }
    const stops: ItineraryStop[] = [];
    const seenIds = new Set<string>();
    for (const item of raw.stops) {
      if (!isPlainObject(item) || !keysOk(item, STOP_KEYS)) {
        return fail('Itinerary stop is invalid.');
      }
      if (typeof item.id !== 'string' || !item.id.trim()
        || item.id.length > 64 || seenIds.has(item.id)) {
        return fail('Itinerary stop id is invalid or duplicated.');
      }
      seenIds.add(item.id);
      if (item.kind !== 'pin' && item.kind !== 'component'
        && item.kind !== 'net') {
        return fail('Itinerary stop kind is invalid.');
      }
      if (typeof item.spec !== 'string'
        || item.spec.length > ITINERARY_SPEC_MAX
        || !sanitizeItineraryText(item.spec, ITINERARY_SPEC_MAX)) {
        return fail('Itinerary stop spec is invalid.');
      }
      if (item.label !== undefined
        && (typeof item.label !== 'string'
          || item.label.length > ITINERARY_LABEL_MAX)) {
        return fail('Itinerary stop label is invalid.');
      }
      if (item.breakBefore !== undefined
        && typeof item.breakBefore !== 'boolean') {
        return fail('Itinerary stop breakBefore must be a boolean.');
      }
      if (item.expectedFromPrev !== undefined
        && item.expectedFromPrev !== 'connected'
        && item.expectedFromPrev !== 'severed') {
        return fail('Itinerary stop expectation is invalid.');
      }
      let check = emptyItineraryCheck();
      if (item.check !== undefined) {
        if (!isPlainObject(item.check) || !keysOk(item.check, CHECK_KEYS)) {
          return fail('Itinerary checklist entry is invalid.');
        }
        const c = item.check;
        if (c.done !== undefined && typeof c.done !== 'boolean') {
          return fail('Itinerary checklist done must be a boolean.');
        }
        if ((c.note !== undefined
          && (typeof c.note !== 'string' || c.note.length > ITINERARY_NOTE_MAX))
          || (c.signoff !== undefined
            && (typeof c.signoff !== 'string'
              || c.signoff.length > ITINERARY_SIGNOFF_MAX))) {
          return fail('Itinerary checklist text is invalid.');
        }
        check = {
          done: Boolean(c.done),
          note: sanitizeItineraryText(
            typeof c.note === 'string' ? c.note : '', ITINERARY_NOTE_MAX,
          ),
          signoff: sanitizeItineraryText(
            typeof c.signoff === 'string' ? c.signoff : '',
            ITINERARY_SIGNOFF_MAX,
          ),
        };
      }
      stops.push({
        id: item.id,
        kind: item.kind,
        spec: sanitizeItineraryText(item.spec, ITINERARY_SPEC_MAX),
        ...(typeof item.label === 'string'
          && sanitizeItineraryText(item.label, ITINERARY_LABEL_MAX)
          ? {
            label: sanitizeItineraryText(item.label, ITINERARY_LABEL_MAX),
          }
          : {}),
        ...(item.breakBefore ? { breakBefore: true } : {}),
        expectedFromPrev: item.expectedFromPrev === 'severed'
          ? 'severed' : 'connected',
        check,
      });
    }
    let signoff: ItinerarySignoff = { by: '', at: '', note: '' };
    if (raw.signoff !== undefined) {
      if (!isPlainObject(raw.signoff)
        || !keysOk(raw.signoff, SIGNOFF_KEYS)) {
        return fail('Itinerary sign-off is invalid.');
      }
      const s = raw.signoff;
      if ((s.by !== undefined
        && (typeof s.by !== 'string' || s.by.length > ITINERARY_SIGNOFF_MAX))
        || (s.note !== undefined
          && (typeof s.note !== 'string' || s.note.length > ITINERARY_NOTE_MAX))
        || (s.at !== undefined
          && (typeof s.at !== 'string'
            || (s.at !== '' && Number.isNaN(Date.parse(s.at)))))) {
        return fail('Itinerary sign-off fields are invalid.');
      }
      signoff = {
        by: sanitizeItineraryText(
          typeof s.by === 'string' ? s.by : '', ITINERARY_SIGNOFF_MAX,
        ),
        at: typeof s.at === 'string' ? s.at : '',
        note: sanitizeItineraryText(
          typeof s.note === 'string' ? s.note : '', ITINERARY_NOTE_MAX,
        ),
      };
    }
    return {
      ok: true,
      itinerary: {
        version: VERIFICATION_ITINERARY_VERSION,
        name: sanitizeItineraryText(raw.name, ITINERARY_NAME_MAX)
          || 'Rework verification',
        stops,
        signoff,
      },
    };
  } catch {
    return fail('Itinerary could not be parsed.');
  }
}

/**
 * Compact scenario form: default checklist/sign-off fields omitted so
 * a plain itinerary embeds small; parse restores the defaults.
 */
export function itineraryForScenario(
  itinerary: VerificationItinerary,
): Record<string, unknown> {
  const stops = itinerary.stops.slice(0, ITINERARY_MAX_STOPS).map((stop) => ({
    id: stop.id,
    kind: stop.kind,
    spec: sanitizeItineraryText(stop.spec, ITINERARY_SPEC_MAX),
    ...(stop.label ? { label: stop.label } : {}),
    ...(stop.breakBefore ? { breakBefore: true } : {}),
    expectedFromPrev: stop.expectedFromPrev,
    ...(stop.check.done || stop.check.note || stop.check.signoff
      ? { check: { ...stop.check } } : {}),
  }));
  const { signoff } = itinerary;
  return {
    version: VERIFICATION_ITINERARY_VERSION,
    name: sanitizeItineraryText(itinerary.name, ITINERARY_NAME_MAX)
      || 'Rework verification',
    stops,
    ...(signoff.by || signoff.at || signoff.note
      ? { signoff: { ...signoff } } : {}),
  };
}
