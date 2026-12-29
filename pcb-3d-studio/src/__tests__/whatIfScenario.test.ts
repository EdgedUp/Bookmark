import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { BomRow } from '../core/pluginTypes';
import {
  attemptScenarioExport, buildWhatIfScenario, classifyScenarioBoard,
  formatScenarioRefDesList, parseWhatIfScenario,
  resolveScenarioComponents, resolveScenarioImportGate,
  sanitizeScenarioText, scenarioLoadedSummary, serializeWhatIfScenario,
  SCENARIO_EXPORT_REDACTED_MESSAGE, SCENARIO_IMPORT_REDACTED_MESSAGE,
  WHATIF_SCENARIO_MAX_BYTES, type WhatIfScenario,
} from '../plugins/bom/whatIfScenario';
import {
  emptyVirtualDepop, virtualDepopForBoard, virtualDepopReplace,
  virtualDepopToggle, virtualDepopUndo, whatIfBanner,
} from '../plugins/bom/virtualDepop';
import { serializeBomCsv } from '../plugins/bom/bomExport';
import { prepareTextExport } from '../utils/exportGateway';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

function bom(refDes: string, id = `comp/${refDes}`): BomRow {
  return {
    id, refDes, partNumber: `PN-${refDes}`, packageName: '0805',
    side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 0, nets: [],
    attributes: {}, extras: {}, matchedExternal: false,
  };
}

function validScenario(overrides: Partial<WhatIfScenario> = {}): WhatIfScenario {
  return {
    schemaVersion: 1,
    kind: 'pcb3d-whatif-scenario',
    boardSha256: SHA_A,
    name: 'Rail test',
    exportedAt: '2026-12-29T12:00:00.000Z',
    removedRefDes: ['Q8', 'C1'],
    applyReworkDnp: true,
    applyReworkJumpers: false,
    ...overrides,
  };
}

describe('what-if scenario build/serialize/parse round-trip', () => {
  it('round-trips manual-only removals; rework-sync-only parts never embedded', () => {
    // Manual set is Q8 only; L1 is removed only via Rework DNP sync
    // (effective set) and must not appear in the scenario.
    const scenario = buildWhatIfScenario({
      boardSha256: SHA_A.toUpperCase(),
      removedRefDes: ['Q8'],
      applyReworkDnp: true,
      applyReworkJumpers: true,
      name: '  Rail\u0007 test ',
      note: 'check\u0000 rail',
      exportedAt: '2026-12-29T12:00:00.000Z',
    });
    expect(scenario.boardSha256).toBe(SHA_A);
    expect(scenario.name).toBe('Rail test');
    expect(scenario.note).toBe('check rail');
    const text = serializeWhatIfScenario(scenario);
    expect(text).not.toContain('L1');
    const parsed = parseWhatIfScenario(text);
    expect(parsed).toEqual({ ok: true, scenario });
  });

  it('dedupes removedRefDes case-insensitively, preserving order', () => {
    const scenario = buildWhatIfScenario({
      boardSha256: '',
      removedRefDes: [' q8 ', 'C1', 'Q8', 'c1', 'R2'],
      applyReworkDnp: false,
      applyReworkJumpers: false,
    });
    expect(scenario.removedRefDes).toEqual(['q8', 'C1', 'R2']);
    const parsed = parseWhatIfScenario(JSON.stringify(validScenario({
      removedRefDes: ['Q8', 'q8', ' C1 ', 'c1'],
    })));
    expect(parsed.ok && parsed.scenario.removedRefDes).toEqual(['Q8', 'C1']);
  });

  it('caps/sanitizes name and note on build; strips control chars', () => {
    const scenario = buildWhatIfScenario({
      boardSha256: SHA_A,
      removedRefDes: [],
      applyReworkDnp: false,
      applyReworkJumpers: false,
      name: `x`.repeat(200),
      note: `y`.repeat(400),
    });
    expect(scenario.name).toHaveLength(80);
    expect(scenario.note).toHaveLength(240);
    expect(sanitizeScenarioText('a\u0001b\u007fc  d')).toBe('a b c d');
    // Empty name/note are omitted, not serialized as blanks.
    const bare = buildWhatIfScenario({
      boardSha256: SHA_A, removedRefDes: [],
      applyReworkDnp: false, applyReworkJumpers: false, name: ' \u0002 ',
    });
    expect('name' in bare).toBe(false);
  });
});

describe('strict parse rejections (zero throws, no partial apply)', () => {
  const cases: Array<[string, string]> = [
    ['oversized file', ' '.repeat(WHATIF_SCENARIO_MAX_BYTES + 1)],
    ['invalid JSON', '{nope'],
    ['non-object JSON', '[1,2]'],
    ['wrong kind', JSON.stringify({ ...validScenario(), kind: 'other' })],
    ['wrong schemaVersion', JSON.stringify({ ...validScenario(), schemaVersion: 2 })],
    ['missing schemaVersion', JSON.stringify({ ...validScenario(), schemaVersion: undefined })],
    ['non-array removedRefDes', JSON.stringify({ ...validScenario(), removedRefDes: 'Q8' })],
    ['>5000 removedRefDes', JSON.stringify(validScenario({
      removedRefDes: Array.from({ length: 5001 }, (_, i) => `R${i}`),
    }))],
    ['non-string refDes item', JSON.stringify({ ...validScenario(), removedRefDes: ['Q8', 7] })],
    ['blank refDes item', JSON.stringify({ ...validScenario(), removedRefDes: ['  '] })],
    ['non-boolean DNP toggle', JSON.stringify({ ...validScenario(), applyReworkDnp: 'yes' })],
    ['non-boolean jumper toggle', JSON.stringify({ ...validScenario(), applyReworkJumpers: 1 })],
    ['oversized name', JSON.stringify(validScenario({ name: 'x'.repeat(81) }))],
    ['oversized note', JSON.stringify(validScenario({ note: 'x'.repeat(241) }))],
    ['non-string name', JSON.stringify({ ...validScenario(), name: 3 })],
    ['bad boardSha256', JSON.stringify(validScenario({ boardSha256: 'not-a-hash!' }))],
    ['non-string boardSha256', JSON.stringify({ ...validScenario(), boardSha256: 42 })],
    ['bad exportedAt', JSON.stringify(validScenario({ exportedAt: 'yesterday-ish' }))],
    ['unknown key', JSON.stringify({ ...validScenario(), mods: [] })],
    ['__proto__ key', JSON.stringify(validScenario()).replace('{', '{"__proto__":{"polluted":true},')],
    ['constructor key', JSON.stringify(validScenario()).replace('{', '{"constructor":{},')],
    ['prototype key', JSON.stringify(validScenario()).replace('{', '{"prototype":{},')],
  ];
  it.each(cases)('rejects %s without throwing', (_label, text) => {
    let result: ReturnType<typeof parseWhatIfScenario> | undefined;
    expect(() => { result = parseWhatIfScenario(text); }).not.toThrow();
    expect(result?.ok).toBe(false);
    if (result && !result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  it('does not pollute Object.prototype', () => {
    parseWhatIfScenario(
      JSON.stringify(validScenario()).replace('{', '{"__proto__":{"polluted":true},'),
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('resolveScenarioComponents', () => {
  const rows = [bom('Q8'), bom('C1'), bom('R2')];
  it('matches case-insensitively in scenario order', () => {
    const res = resolveScenarioComponents(
      { removedRefDes: ['c1', 'Q8'] }, rows,
    );
    expect(res.matchedIds).toEqual(['comp/C1', 'comp/Q8']);
    expect(res.matchedRefDes).toEqual(['C1', 'Q8']);
    expect(res.missingRefDes).toEqual([]);
    expect(res.ambiguousRefDes).toEqual([]);
  });

  it('reports missing refDes and caps the UI list at 5 +N more', () => {
    const res = resolveScenarioComponents(
      { removedRefDes: ['Q8', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7'] },
      rows,
    );
    expect(res.matchedIds).toEqual(['comp/Q8']);
    expect(res.missingRefDes).toHaveLength(7);
    expect(formatScenarioRefDesList(res.missingRefDes))
      .toBe('X1, X2, X3, X4, X5 +2 more');
  });

  it('duplicate refDes in BOM is ambiguous: matches NONE, reported', () => {
    const dupRows = [bom('Q8', 'comp/Q8-a'), bom('q8', 'comp/Q8-b'), bom('C1')];
    const res = resolveScenarioComponents(
      { removedRefDes: ['Q8', 'C1'] }, dupRows,
    );
    expect(res.matchedIds).toEqual(['comp/C1']);
    expect(res.ambiguousRefDes).toEqual(['Q8']);
    expect(res.missingRefDes).toEqual([]);
  });

  it('empty BOM: everything missing, nothing matched', () => {
    const res = resolveScenarioComponents({ removedRefDes: ['Q8'] }, []);
    expect(res.matchedIds).toEqual([]);
    expect(res.missingRefDes).toEqual(['Q8']);
  });
});

describe('virtualDepopReplace (atomic, single undo)', () => {
  it('one undo restores the prior manual set', () => {
    let s = emptyVirtualDepop(SHA_A);
    s = virtualDepopToggle(s, 'comp/R2');
    const undoDepth = s.undoStack.length;
    s = virtualDepopReplace(s, ['comp/Q8', 'comp/C1', 'comp/Q8']);
    expect(s.removedIds).toEqual(['comp/Q8', 'comp/C1']);
    expect(s.undoStack.length).toBe(undoDepth + 1);
    s = virtualDepopUndo(s);
    expect(s.removedIds).toEqual(['comp/R2']);
  });

  it('board guard: replace after board swap cannot resurrect old ids', () => {
    let s = virtualDepopToggle(emptyVirtualDepop(SHA_A), 'comp/Q8');
    s = virtualDepopForBoard(s, SHA_B);
    s = virtualDepopReplace(s, ['comp/C1']);
    expect(s.boardKey).toBe(SHA_B);
    expect(s.removedIds).toEqual(['comp/C1']);
    s = virtualDepopUndo(s);
    expect(s.removedIds).toEqual([]);
  });

  it('manual-only: rework-sync-only ids are not in the replaced set', () => {
    const resolution = resolveScenarioComponents(
      validScenario(), [bom('Q8'), bom('C1'), bom('L1')],
    );
    const s = virtualDepopReplace(emptyVirtualDepop(SHA_A), resolution.matchedIds);
    expect(s.removedIds).toEqual(['comp/Q8', 'comp/C1']);
    expect(s.removedIds).not.toContain('comp/L1');
  });
});

describe('redaction fail-closed gates', () => {
  it('export blocked under redaction: nothing built, no file emitted', () => {
    const build = vi.fn(() => ({ content: '{}', filename: 'x.json' }));
    const download = vi.fn();
    const result = attemptScenarioExport({ redacted: true, build, download });
    expect(result).toEqual({ ok: false, error: SCENARIO_EXPORT_REDACTED_MESSAGE });
    expect(build).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it('export proceeds when not redacted', () => {
    const download = vi.fn();
    const result = attemptScenarioExport({
      redacted: false,
      build: () => ({ content: '{}', filename: 'board-whatif-scenario.json' }),
      download,
    });
    expect(result.ok).toBe(true);
    expect(download).toHaveBeenCalledWith('{}', 'board-whatif-scenario.json');
  });

  it('import refused under redaction without asking to confirm', () => {
    const confirm = vi.fn(() => true);
    const result = resolveScenarioImportGate({
      redacted: true, scenario: validScenario(),
      currentBoardSha256: SHA_A, confirm,
    });
    expect(result).toEqual({ ok: false, error: SCENARIO_IMPORT_REDACTED_MESSAGE });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('scenario name in BOM CSV banner is scrubbed under redaction', () => {
    const csv = serializeBomCsv(
      [bom('Q8')], [], new Set(['comp/Q8']), 0, 'SECRETBOARD rail test',
    );
    expect(csv).toContain('WHAT-IF scenario "SECRETBOARD rail test"');
    const prepared = prepareTextExport({
      format: 'csv',
      label: 'bom',
      policy: {
        redacted: true, classification: 'Internal',
        forbiddenTokens: ['SECRETBOARD', 'Q8'],
      },
      boardIdentity: { boardName: 'SECRETBOARD', sourceSha256: SHA_A },
    }, csv);
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).not.toContain('SECRETBOARD');
      expect(prepared.content).not.toContain('Q8');
    }
    expect(whatIfBanner(['Q8'], 0, 'Rail test'))
      .toContain('WHAT-IF scenario "Rail test": 1 component(s)');
    expect(whatIfBanner([], 0, 'Rail test')).toBeNull();
  });
});

describe('board SHA mismatch / unverified import gate', () => {
  it('classifies match, mismatch, unverified', () => {
    expect(classifyScenarioBoard(SHA_A, SHA_A.toUpperCase())).toBe('match');
    expect(classifyScenarioBoard(SHA_A, SHA_B)).toBe('mismatch');
    expect(classifyScenarioBoard('', SHA_A)).toBe('unverified');
    expect(classifyScenarioBoard(SHA_A, '')).toBe('unverified');
    expect(classifyScenarioBoard('', '')).toBe('unverified');
  });

  it('matching SHA applies with no confirm', () => {
    const confirm = vi.fn(() => false);
    expect(resolveScenarioImportGate({
      redacted: false, scenario: validScenario(),
      currentBoardSha256: SHA_A, confirm,
    })).toEqual({ ok: true });
    expect(confirm).not.toHaveBeenCalled();
  });

  it('mismatch: explicit confirm, default reject applies nothing', () => {
    const messages: string[] = [];
    const rejected = resolveScenarioImportGate({
      redacted: false, scenario: validScenario(),
      currentBoardSha256: SHA_B,
      confirm: (m) => { messages.push(m); return false; },
    });
    expect(rejected.ok).toBe(false);
    expect(messages[0]).toContain('DIFFERENT board');
    expect(resolveScenarioImportGate({
      redacted: false, scenario: validScenario(),
      currentBoardSha256: SHA_B, confirm: () => true,
    })).toEqual({ ok: true });
  });

  it('missing SHA either side: unverified warning + confirm', () => {
    const messages: string[] = [];
    const rejected = resolveScenarioImportGate({
      redacted: false, scenario: validScenario({ boardSha256: '' }),
      currentBoardSha256: SHA_A,
      confirm: (m) => { messages.push(m); return false; },
    });
    expect(rejected.ok).toBe(false);
    expect(messages[0]).toContain('unverified');
    expect(resolveScenarioImportGate({
      redacted: false, scenario: validScenario(),
      currentBoardSha256: '', confirm: () => true,
    })).toEqual({ ok: true });
  });
});

describe('loaded summary toast', () => {
  it('names scenario, counts, missing/ambiguous, toggles, undo scope', () => {
    const scenario = validScenario({ applyReworkJumpers: true });
    const resolution = resolveScenarioComponents(
      { removedRefDes: ['Q8', 'X9', 'DUP'] },
      [bom('Q8'), bom('DUP', 'comp/DUP-a'), bom('DUP', 'comp/DUP-b')],
    );
    const summary = scenarioLoadedSummary({ scenario, resolution });
    expect(summary).toContain('"Rail test"');
    expect(summary).toContain('1 removed');
    expect(summary).toContain('1 missing (X9)');
    expect(summary).toContain('1 ambiguous, not removed (DUP)');
    expect(summary).toContain('Rework DNP sync on');
    expect(summary).toContain('jumpers on');
    expect(summary).toContain('Undo (Ctrl+Z) restores removals only');
  });
});

describe('guardrails in new scenario code', () => {
  it('no localStorage/fetch/innerHTML/eval in scenario module or controls', () => {
    for (const rel of [
      '../plugins/bom/whatIfScenario.ts',
      '../plugins/bom/WhatIfScenarioControls.tsx',
    ]) {
      const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
      expect(src).not.toMatch(/localStorage|sessionStorage/);
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/innerHTML\s*=/);
      expect(src).not.toMatch(/\beval\s*\(/);
    }
  });
});

describe('stage 4 P2 wiring', () => {
  const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

  it('BOM panel export threads jumperCount, never hardcoded 0', () => {
    const panel = src('../plugins/bom/BomCrossProbePanel.tsx');
    expect(panel).toContain('depop?.jumperCount ?? 0, depop?.scenarioName');
    expect(panel).not.toContain('removedIds, 0, depop?.scenarioName');
    expect(src('../App.tsx')).toContain('jumperCount: virtualJumpers.length');
  });

  it('active scenario clears when either sync toggle flips', () => {
    const app = src('../App.tsx');
    expect(app).toContain('activeScenario.applyReworkDnp !== reworkDnpSyncOn');
    expect(app).toContain('activeScenario.applyReworkJumpers !== reworkJumperSyncOn');
  });

  it('scenario controls sync note (incl. empty) on load', () => {
    const controls = src('../plugins/bom/WhatIfScenarioControls.tsx');
    expect(controls).toContain("setNote((activeNote ?? '')");
    expect(controls).toContain('[activeName, activeNote]');
  });
});
