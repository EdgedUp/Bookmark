/**
 * What-If Scenario JSON export/import (Stage 4) — pure logic.
 *
 * A scenario captures the MANUAL virtual-removal set (never the
 * effective set: Rework-sync-only removals are not embedded) plus the
 * two Rework sync toggle states. Rework mods themselves are NOT
 * embedded — they must already exist on the target board for the
 * toggles to do anything. Session-only: nothing here persists.
 *
 * Duplicate-refDes rule (fail-closed): a refDes that matches more
 * than one BOM row is AMBIGUOUS — it matches NONE of them and is
 * reported in `ambiguousRefDes`, never silently the first row.
 *
 * A versioned Rework Verification Itinerary may embed under
 * `itinerary` (its own `version: 1`); scenarios without it parse
 * exactly as before. Redaction blocks scenario export/import
 * wholesale, so an itinerary is never emitted scrubbed.
 */
import {
  itineraryForScenario, parseVerificationItinerary,
  type VerificationItinerary,
} from '../rework/verificationItinerary';

export type { VerificationItinerary };

export const WHATIF_SCENARIO_KIND = 'pcb3d-whatif-scenario';
export const WHATIF_SCENARIO_SCHEMA_VERSION = 1;
export const WHATIF_SCENARIO_MAX_BYTES = 256 * 1024;
export const WHATIF_SCENARIO_MAX_REMOVED = 5000;
export const WHATIF_SCENARIO_NAME_MAX = 80;
export const WHATIF_SCENARIO_NOTE_MAX = 240;
const REFDES_MAX = 128;

export const SCENARIO_EXPORT_REDACTED_MESSAGE =
  'Scenario export is disabled while redaction is active — '
  + 'scrubbed refDes cannot be re-imported.';
export const SCENARIO_IMPORT_REDACTED_MESSAGE =
  'Scenario import is disabled while redaction is active — '
  + 'turn redaction off to load a scenario.';

export interface WhatIfScenario {
  schemaVersion: 1;
  kind: typeof WHATIF_SCENARIO_KIND;
  /** Board SHA-256 hex; '' only when the board was unhashed. */
  boardSha256: string;
  name?: string;
  note?: string;
  exportedAt: string;
  /** MANUAL removals only, deduped case-insensitively, order kept. */
  removedRefDes: string[];
  applyReworkDnp: boolean;
  applyReworkJumpers: boolean;
  /** Embedded verification itinerary (versioned); absent in older files. */
  itinerary?: VerificationItinerary;
}

export type ParseWhatIfScenarioResult =
  | { ok: true; scenario: WhatIfScenario }
  | { ok: false; error: string };

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;

/** Strip control chars, collapse whitespace, trim. Display/export safe. */
export function sanitizeScenarioText(raw: string): string {
  return raw.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

function dedupeRefDes(items: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const refDes = sanitizeScenarioText(item);
    const key = refDes.toLowerCase();
    if (!refDes || seen.has(key)) continue;
    seen.add(key);
    out.push(refDes);
  }
  return out;
}

export function buildWhatIfScenario(args: {
  boardSha256: string;
  /** MANUAL removed refDes only — never effective/rework-sync ids. */
  removedRefDes: readonly string[];
  applyReworkDnp: boolean;
  applyReworkJumpers: boolean;
  itinerary?: VerificationItinerary | null;
  name?: string;
  note?: string;
  exportedAt?: string;
}): WhatIfScenario {
  const name = sanitizeScenarioText(args.name ?? '')
    .slice(0, WHATIF_SCENARIO_NAME_MAX).trim();
  const note = sanitizeScenarioText(args.note ?? '')
    .slice(0, WHATIF_SCENARIO_NOTE_MAX).trim();
  return {
    schemaVersion: WHATIF_SCENARIO_SCHEMA_VERSION,
    kind: WHATIF_SCENARIO_KIND,
    boardSha256: (args.boardSha256 ?? '').trim().toLowerCase(),
    ...(name ? { name } : {}),
    ...(note ? { note } : {}),
    exportedAt: args.exportedAt ?? new Date().toISOString(),
    removedRefDes: dedupeRefDes(args.removedRefDes),
    applyReworkDnp: Boolean(args.applyReworkDnp),
    applyReworkJumpers: Boolean(args.applyReworkJumpers),
    ...(args.itinerary && args.itinerary.stops.length > 0
      ? { itinerary: args.itinerary } : {}),
  };
}

export function serializeWhatIfScenario(scenario: WhatIfScenario): string {
  const { itinerary, ...rest } = scenario;
  const out = itinerary && itinerary.stops.length > 0
    ? { ...rest, itinerary: itineraryForScenario(itinerary) }
    : rest;
  return `${JSON.stringify(out, null, 2)}\n`;
}

const ALLOWED_KEYS = new Set([
  'schemaVersion', 'kind', 'boardSha256', 'name', 'note', 'exportedAt',
  'removedRefDes', 'applyReworkDnp', 'applyReworkJumpers', 'itinerary',
]);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function fail(error: string): ParseWhatIfScenarioResult {
  return { ok: false, error };
}

/**
 * Strict, zero-throw parse. Any defect rejects the whole file —
 * callers must not partially apply anything on `{ ok: false }`.
 */
export function parseWhatIfScenario(rawText: string): ParseWhatIfScenarioResult {
  try {
    if (typeof rawText !== 'string') return fail('Scenario file is not text.');
    const byteLength = new TextEncoder().encode(rawText).length;
    if (byteLength > WHATIF_SCENARIO_MAX_BYTES) {
      return fail(`Scenario file exceeds ${WHATIF_SCENARIO_MAX_BYTES / 1024} KiB limit.`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return fail('Scenario file is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fail('Scenario file must contain a JSON object.');
    }
    const obj = parsed as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      if (FORBIDDEN_KEYS.has(key)) {
        return fail(`Scenario file contains forbidden key "${key}".`);
      }
      if (!ALLOWED_KEYS.has(key)) {
        return fail(`Scenario file contains unknown key "${key}".`);
      }
    }
    if (obj.kind !== WHATIF_SCENARIO_KIND) {
      return fail('Not a What-If scenario file (kind mismatch).');
    }
    if (obj.schemaVersion !== WHATIF_SCENARIO_SCHEMA_VERSION) {
      return fail(
        `Unsupported scenario schemaVersion (expected ${WHATIF_SCENARIO_SCHEMA_VERSION}).`,
      );
    }
    if (typeof obj.boardSha256 !== 'string') {
      return fail('Scenario boardSha256 must be a string.');
    }
    const boardSha256 = obj.boardSha256.trim().toLowerCase();
    if (boardSha256 && !/^[0-9a-f]{16,128}$/.test(boardSha256)) {
      return fail('Scenario boardSha256 is not a valid hex hash.');
    }
    if (typeof obj.exportedAt !== 'string'
      || !obj.exportedAt.trim()
      || Number.isNaN(Date.parse(obj.exportedAt))) {
      return fail('Scenario exportedAt must be an ISO date string.');
    }
    let name: string | undefined;
    if (obj.name !== undefined) {
      if (typeof obj.name !== 'string') return fail('Scenario name must be a string.');
      if (obj.name.length > WHATIF_SCENARIO_NAME_MAX) {
        return fail(`Scenario name exceeds ${WHATIF_SCENARIO_NAME_MAX} characters.`);
      }
      name = sanitizeScenarioText(obj.name) || undefined;
    }
    let note: string | undefined;
    if (obj.note !== undefined) {
      if (typeof obj.note !== 'string') return fail('Scenario note must be a string.');
      if (obj.note.length > WHATIF_SCENARIO_NOTE_MAX) {
        return fail(`Scenario note exceeds ${WHATIF_SCENARIO_NOTE_MAX} characters.`);
      }
      note = sanitizeScenarioText(obj.note) || undefined;
    }
    if (!Array.isArray(obj.removedRefDes)) {
      return fail('Scenario removedRefDes must be an array.');
    }
    if (obj.removedRefDes.length > WHATIF_SCENARIO_MAX_REMOVED) {
      return fail(
        `Scenario removedRefDes exceeds ${WHATIF_SCENARIO_MAX_REMOVED} entries.`,
      );
    }
    for (const item of obj.removedRefDes) {
      if (typeof item !== 'string') {
        return fail('Scenario removedRefDes entries must be strings.');
      }
      if (item.length > REFDES_MAX || !sanitizeScenarioText(item)) {
        return fail('Scenario removedRefDes contains an invalid refDes.');
      }
    }
    if (typeof obj.applyReworkDnp !== 'boolean'
      || typeof obj.applyReworkJumpers !== 'boolean') {
      return fail('Scenario Rework sync toggles must be booleans.');
    }
    let itinerary: VerificationItinerary | undefined;
    if (obj.itinerary !== undefined) {
      const parsedItinerary = parseVerificationItinerary(obj.itinerary);
      if (!parsedItinerary.ok) {
        return fail(`Scenario itinerary rejected: ${parsedItinerary.error}`);
      }
      itinerary = parsedItinerary.itinerary;
    }
    return {
      ok: true,
      scenario: {
        schemaVersion: WHATIF_SCENARIO_SCHEMA_VERSION,
        kind: WHATIF_SCENARIO_KIND,
        boardSha256,
        ...(name ? { name } : {}),
        ...(note ? { note } : {}),
        exportedAt: obj.exportedAt,
        removedRefDes: dedupeRefDes(obj.removedRefDes),
        applyReworkDnp: obj.applyReworkDnp,
        applyReworkJumpers: obj.applyReworkJumpers,
        ...(itinerary ? { itinerary } : {}),
      },
    };
  } catch {
    return fail('Scenario file could not be parsed.');
  }
}

export interface ScenarioResolution {
  /** Component ids to manually remove, in scenario order. */
  matchedIds: string[];
  matchedRefDes: string[];
  /** Scenario refDes with no BOM row (scenario spelling kept). */
  missingRefDes: string[];
  /** RefDes matching >1 BOM row: matched NONE (fail-closed rule). */
  ambiguousRefDes: string[];
}

export function resolveScenarioComponents(
  scenario: Pick<WhatIfScenario, 'removedRefDes'>,
  bomRows: readonly { id: string; refDes: string }[],
): ScenarioResolution {
  const byRefDes = new Map<string, { id: string; refDes: string }[]>();
  for (const row of bomRows) {
    const key = row.refDes.trim().toLowerCase();
    if (!key) continue;
    const list = byRefDes.get(key);
    if (list) list.push(row);
    else byRefDes.set(key, [row]);
  }
  const matchedIds: string[] = [];
  const matchedRefDes: string[] = [];
  const missingRefDes: string[] = [];
  const ambiguousRefDes: string[] = [];
  for (const refDes of dedupeRefDes(scenario.removedRefDes)) {
    const rows = byRefDes.get(refDes.toLowerCase());
    if (!rows || rows.length === 0) missingRefDes.push(refDes);
    else if (rows.length > 1) ambiguousRefDes.push(refDes);
    else {
      matchedIds.push(rows[0].id);
      matchedRefDes.push(rows[0].refDes);
    }
  }
  return { matchedIds, matchedRefDes, missingRefDes, ambiguousRefDes };
}

/** "R1, R2, … +N more" — UI lists cap at first 5 by default. */
export function formatScenarioRefDesList(
  refDes: readonly string[], cap = 5,
): string {
  if (refDes.length === 0) return '';
  const shown = refDes.slice(0, cap).join(', ');
  return refDes.length > cap ? `${shown} +${refDes.length - cap} more` : shown;
}

export type ScenarioBoardMatch = 'match' | 'mismatch' | 'unverified';

export function classifyScenarioBoard(
  scenarioBoardSha256: string, currentBoardSha256: string,
): ScenarioBoardMatch {
  const a = (scenarioBoardSha256 ?? '').trim().toLowerCase();
  const b = (currentBoardSha256 ?? '').trim().toLowerCase();
  if (!a || !b) return 'unverified';
  return a === b ? 'match' : 'mismatch';
}

/**
 * Export gate: redaction blocks BEFORE anything is built or
 * downloaded, so no file (scrubbed or otherwise) is ever emitted.
 */
export function attemptScenarioExport(args: {
  redacted: boolean;
  build: () => { content: string; filename: string };
  download: (content: string, filename: string) => void;
}): { ok: true; filename: string } | { ok: false; error: string } {
  if (args.redacted) {
    return { ok: false, error: SCENARIO_EXPORT_REDACTED_MESSAGE };
  }
  const { content, filename } = args.build();
  args.download(content, filename);
  return { ok: true, filename };
}

/**
 * Import gate: redaction refuses outright; a board-SHA mismatch or
 * an unverified board (either SHA missing) requires explicit
 * confirmation — declining (the default) applies nothing.
 */
export function resolveScenarioImportGate(args: {
  redacted: boolean;
  scenario: Pick<WhatIfScenario, 'boardSha256' | 'name'>;
  currentBoardSha256: string;
  confirm: (message: string) => boolean;
}): { ok: true } | { ok: false; error: string } {
  if (args.redacted) {
    return { ok: false, error: SCENARIO_IMPORT_REDACTED_MESSAGE };
  }
  const match = classifyScenarioBoard(
    args.scenario.boardSha256, args.currentBoardSha256,
  );
  if (match === 'match') return { ok: true };
  const label = args.scenario.name ? ` "${args.scenario.name}"` : '';
  const message = match === 'mismatch'
    ? `Scenario${label} was exported for a DIFFERENT board `
      + '(SHA-256 mismatch). Load it onto this board anyway? '
      + 'Manual removals will be replaced.'
    : `Scenario${label} board identity is unverified `
      + '(missing board SHA-256). Load it onto this board anyway? '
      + 'Manual removals will be replaced.';
  return args.confirm(message)
    ? { ok: true }
    : { ok: false, error: 'Scenario load cancelled — nothing changed.' };
}

/** One-line loaded summary for the toast. */
export function scenarioLoadedSummary(args: {
  scenario: WhatIfScenario;
  resolution: ScenarioResolution;
}): string {
  const { scenario, resolution } = args;
  const name = scenario.name ? `"${scenario.name}"` : 'unnamed';
  const problems: string[] = [];
  if (resolution.missingRefDes.length > 0) {
    problems.push(
      `${resolution.missingRefDes.length} missing `
      + `(${formatScenarioRefDesList(resolution.missingRefDes)})`,
    );
  }
  if (resolution.ambiguousRefDes.length > 0) {
    problems.push(
      `${resolution.ambiguousRefDes.length} ambiguous, not removed `
      + `(${formatScenarioRefDesList(resolution.ambiguousRefDes)})`,
    );
  }
  const problemText = problems.length ? `; ${problems.join('; ')}` : '';
  const itineraryText = scenario.itinerary
    ? ` Verification itinerary \"${scenario.itinerary.name}\" loaded `
      + `(${scenario.itinerary.stops.length} stops).`
    : '';
  return `Loaded What-If scenario ${name}: `
    + `${resolution.matchedIds.length} removed${problemText}; `
    + `Rework DNP sync ${scenario.applyReworkDnp ? 'on' : 'off'}, `
    + `jumpers ${scenario.applyReworkJumpers ? 'on (incl. lifted-lead modeling; trace cuts not severed)' : 'off'}.`
    + itineraryText
    + ' Undo (Ctrl+Z) restores removals only, not the sync toggles.';
}
