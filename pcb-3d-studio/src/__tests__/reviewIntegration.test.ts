import { describe, expect, it } from 'vitest';
import { buildAutoFindings, buildEcoChanges } from '../plugins/review/reviewIntegration';
import type { BoardDiffReport } from '../plugins/diff/boardDiffEngine';

describe('reviewIntegration', () => {
  it('maps analyser outputs to stable auto-findings', () => {
    const findings = buildAutoFindings({
      drc: {
        checkedTraces: 1, checkedHoles: 0, checkedComponents: 1, checkedNets: 1,
        errorCount: 1, warningCount: 0, truncated: false, elapsedMs: 1,
        violations: [{ id: 'v1', rule: 'trace-clearance', severity: 'error', message: 'Clearance 0.05mm', measuredMm: 0.05, limitMm: 0.1, netName: 'GND', targetIds: ['cmp/U1'] }],
      } as never,
      connectivityChecks: [{
        id: 'check/1', code: 'single-pin-net', severity: 'warning', title: 'Net X has one pin',
        detail: 'Stub', confidence: 'proven', netId: 'net/X', netName: 'X', evidence: [],
      } as never],
      bomRows: [
        { id: 'cmp/R1', refDes: 'R1', partNumber: '', packageName: 'R0603' },
        { id: 'cmp/R1b', refDes: 'R1', partNumber: 'RC0603', packageName: 'R0603' },
      ] as never,
    });
    expect(findings.map((f) => f.source)).toEqual(['drc', 'connectivity', 'bom', 'bom']);
    expect(findings[0].evidence?.[0]).toEqual({ kind: 'net', id: 'net/GND', label: 'GND' });
    expect(findings[3].severity).toBe('critical');
    // stable ids -> dedupe-safe re-feed
    expect(buildAutoFindings({ bomRows: [] })).toEqual([]);
  });

  it('maps diff report to ECO changes with impact inputs', () => {
    const report = {
      revAName: 'A', revBName: 'B', originShiftMm: { dx: 0, dy: 0 },
      bomDeltas: [{ status: 'modified', refDes: 'U1', revAPart: 'OLD', revBPart: 'NEW', detail: 'part changed' }],
      netDeltas: [{ status: 'removed', netName: 'OLDNET', addedPins: [], removedPins: ['U1.1'] }],
      stackupDeltas: [{ status: 'modified', layerName: 'L2', detail: 'thickness 0.1->0.2' }],
      layerRasters: [], summary: {}, highlightAddedRefDes: [], highlightRemovedRefDes: [], highlightModifiedRefDes: [], elapsedMs: 1,
    } as unknown as BoardDiffReport;
    const changes = buildEcoChanges(report);
    expect(changes).toHaveLength(3);
    expect(changes[0]).toMatchObject({ type: 'component-modified', refDes: 'U1', before: 'OLD', after: 'NEW' });
    expect(changes[1]).toMatchObject({ type: 'net-removed', netName: 'OLDNET', severity: 'major' });
    expect(buildEcoChanges(null)).toEqual([]);
  });
});
