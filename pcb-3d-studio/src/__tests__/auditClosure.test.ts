import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  auditFindingKey,
  loadAuditWaivers,
  partitionWaivedFindings,
  saveAuditWaivers,
  type AuditWaiverEntry,
} from '../plugins/drc/auditWaivers';
import { buildAutoFindings } from '../plugins/review/reviewIntegration';
import { buildPresentationData } from '../plugins/presentation/data';
import { buildDeck } from '../plugins/presentation/deck';
import type { PresentationOptions } from '../plugins/presentation/types';
import type { EmcAuditResult } from '../plugins/emc/emcStitching';
import type { PdnAuditResult } from '../plugins/pdn/pdnDecoupling';
import type { TestcovAuditResult } from '../plugins/testcov/testCoverage';

const VALID_SHA = 'a'.repeat(64);
const OTHER_SHA = 'b'.repeat(64);

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(k: string) { return this.map.get(k) ?? null; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(k: string) { this.map.delete(k); }
  setItem(k: string, v: string) { this.map.set(k, v); }
}

const DECK_OPTS: PresentationOptions = {
  title: 'Test Deck',
  subtitle: 'Sub',
  author: 'Eng',
  classification: 'Internal',
  revision: 'Rev C',
  audience: 'full-engineering',
  theme: 'dark-engineering',
  redaction: { boardName: false, netNames: false, partNumbers: false, refDes: false },
  includedSections: null,
  dateIso: '2027-01-02',
};

describe('auditWaivers', () => {
  const origLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let store: MemoryStorage;

  beforeEach(() => {
    store = new MemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
  });

  afterEach(() => {
    if (origLocalStorage) {
      Object.defineProperty(globalThis, 'localStorage', origLocalStorage);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });

  it('produces stable fingerprints across coordinate rounding and ignores weak board keys', () => {
    const k1 = auditFindingKey('emc', {
      category: 'stitch-gap', netName: 'CLK_100M', layerName: 'L1', xMm: 10.001, yMm: 20.004,
    });
    const k2 = auditFindingKey('emc', {
      category: 'stitch-gap', netName: 'CLK_100M', layerName: 'L1', xMm: 10.002, yMm: 20.001,
    });
    expect(k1).toBe(k2);
    expect(saveAuditWaivers('emc', 'not-a-sha', {
      [k1]: { key: k1, kind: 'emc', category: 'stitch-gap', reason: 'ok', waivedAt: 1 },
    })).toBe(false);
    expect(loadAuditWaivers('emc', 'not-a-sha')).toEqual({});
  });

  it('persists waivers per board SHA and partitions active vs waived findings', () => {
    const f1 = {
      id: 'emc-1', category: 'stitch-gap', netName: 'CLK_A', layerName: 'L1', xMm: 5, yMm: 6,
    };
    const f2 = {
      id: 'emc-2', category: 'edge-gap', netName: 'GND', layerName: 'L2', xMm: 1, yMm: 2,
    };
    const k1 = auditFindingKey('emc', f1);
    const waivers: Record<string, AuditWaiverEntry> = {
      [k1]: { key: k1, kind: 'emc', category: 'stitch-gap', reason: 'Shielded', waivedAt: 123 },
    };
    expect(saveAuditWaivers('emc', VALID_SHA, waivers)).toBe(true);
    expect(loadAuditWaivers('emc', OTHER_SHA)).toEqual({});
    const loaded = loadAuditWaivers('emc', VALID_SHA);
    expect(loaded[k1]?.reason).toBe('Shielded');
    const partitioned = partitionWaivedFindings('emc', [f1, f2], loaded);
    expect(partitioned.waivedCount).toBe(1);
    expect(partitioned.active).toEqual([f2]);
    expect(partitioned.waived).toEqual([f1]);
  });
});

describe('audit → Review and Slide Deck integration', () => {
  const emc: EmcAuditResult = {
    score: 72,
    counts: { severe: 1, warning: 1, info: 1 },
    byCategory: {} as EmcAuditResult['byCategory'],
    stats: {} as EmcAuditResult['stats'],
    caveats: [],
    thresholds: {} as EmcAuditResult['thresholds'],
    findings: [
      {
        id: 'e1', category: 'stitch-gap', severity: 'severe', netName: 'CLK_100M',
        netClass: 'high-speed', layerName: 'L1', xMm: 10, yMm: 20, measuredMm: 8, limitMm: 5,
        detourMm: 12, risk: 90, confidence: 'high', evidence: 'Far from GND via', suggestion: 'Add stitch',
      },
      {
        id: 'e2', category: 'edge-gap', severity: 'info', netName: 'GND',
        netClass: 'ground', layerName: 'L2', xMm: 1, yMm: 2, measuredMm: 3, limitMm: 2,
        detourMm: 0, risk: 10, confidence: 'low', evidence: 'Minor edge note', suggestion: 'Verify',
      },
    ],
  };

  const pdn: PdnAuditResult = {
    score: 64,
    counts: { severe: 1, warning: 0, info: 0 },
    byCategory: {} as PdnAuditResult['byCategory'],
    rails: [],
    stats: {} as PdnAuditResult['stats'],
    caveats: [],
    thresholds: {} as PdnAuditResult['thresholds'],
    findings: [
      {
        id: 'p1', category: 'decap-distance', severity: 'severe', netName: '+3V3',
        layerName: 'L1', xMm: 12, yMm: 15, measuredMm: 14, limitMm: 10, loopNh: 12,
        risk: 85, confidence: 'high', evidence: 'U1 far from decap', suggestion: 'Move C1 closer', refDes: 'U1',
      },
    ],
  };

  const testcov: TestcovAuditResult = {
    score: 80,
    counts: { severe: 1, warning: 0, info: 0 },
    byCategory: {} as TestcovAuditResult['byCategory'],
    classes: [],
    stats: { coveragePct: 88.4 } as TestcovAuditResult['stats'],
    caveats: [],
    thresholds: {} as TestcovAuditResult['thresholds'],
    findings: [
      {
        id: 't1', category: 'untestable-net', severity: 'severe', netName: 'SPI_MISO',
        layerName: 'L1', xMm: 4, yMm: 8, measuredMm: null, limitMm: null,
        risk: 75, confidence: 'medium', evidence: 'No accessible probe target', suggestion: 'Add TP',
      },
    ],
  };

  it('maps non-stale severe/warning audit findings into Review auto-findings and skips stale ones', () => {
    const fresh = buildAutoFindings({ emc, pdn, pdnStale: false, testcov, testcovStale: false });
    expect(fresh.map((f) => f.source)).toEqual(['emc', 'pdn', 'testcov']);
    expect(fresh[1].evidence).toEqual([
      { kind: 'net', id: 'net/+3V3', label: '+3V3' },
      { kind: 'component', id: 'cmp/U1', label: 'U1' },
    ]);

    const stale = buildAutoFindings({ emc, pdn, pdnStale: true, testcov, testcovStale: true });
    expect(stale.map((f) => f.source)).toEqual(['emc']);
  });

  it('adds aggregate verification summary table to readiness slide and skips stale risks', () => {
    const data = buildPresentationData({
      boardName: 'UnitTestBoard',
      verificationSummary: {
        drc: { run: true, errors: 2, warnings: 5, total: 7 },
        emc: { run: true, score: 72, severe: 1, warning: 1, info: 1, waived: 1 },
        pdn: { run: true, score: 64, severe: 1, warning: 0, info: 0, stale: true, waived: 0 },
        testcov: { run: true, score: 80, testablePct: 88.4, severe: 1, warning: 0, info: 0, stale: false, waived: 2 },
      },
    });
    expect(data.risks.some((r) => r.includes('EMC stitching audit'))).toBe(true);
    expect(data.risks.some((r) => r.includes('Test coverage audit'))).toBe(true);
    expect(data.risks.some((r) => r.includes('PDN decoupling audit'))).toBe(false);

    const deck = buildDeck(data, DECK_OPTS);
    const readiness = deck.slides.find((s) => s.title === 'Manufacturing readiness');
    expect(readiness).toBeTruthy();
    const summaryTable = readiness!.elements.find(
      (el) => el.kind === 'table' && el.columns[0] === 'Audit',
    );
    expect(summaryTable).toBeTruthy();
    if (summaryTable?.kind === 'table') {
      expect(summaryTable.rows).toHaveLength(4);
      expect(summaryTable.rows[1][2]).toBe('72/100');
      expect(summaryTable.rows[2][1]).toBe('stale');
      expect(summaryTable.rows[3][2]).toBe('80/100 (88%)');
      expect(summaryTable.rows[3][6]).toBe('2');
    }
  });
});
