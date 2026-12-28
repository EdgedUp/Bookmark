import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TOLERANCE_M,
  estimateFeatureCount,
  resolveConversionTolerance,
} from '../utils/conversionTolerance';

const MB = 1024 * 1024;

describe('resolveConversionTolerance', () => {
  it('small boards keep the converter default exactly', () => {
    expect(resolveConversionTolerance(0)).toBe(DEFAULT_TOLERANCE_M);
    expect(resolveConversionTolerance(500_000, 1_000)).toBe(5e-6);
    expect(resolveConversionTolerance(2 * MB, 5_000)).toBe(5e-6);
  });

  it('scales by byte size', () => {
    expect(resolveConversionTolerance(2 * MB + 1)).toBe(10e-6);
    expect(resolveConversionTolerance(8 * MB)).toBe(10e-6);
    expect(resolveConversionTolerance(8 * MB + 1)).toBe(15e-6);
    expect(resolveConversionTolerance(20 * MB)).toBe(15e-6);
    expect(resolveConversionTolerance(21 * MB)).toBe(25e-6);
  });

  it('scales by feature count even when the file is compact', () => {
    expect(resolveConversionTolerance(1 * MB, 5_001)).toBe(10e-6);
    expect(resolveConversionTolerance(1 * MB, 20_001)).toBe(15e-6);
    expect(resolveConversionTolerance(1 * MB, 41_900)).toBe(25e-6);
  });

  it('takes the max of the two signals and never tightens as boards grow', () => {
    expect(resolveConversionTolerance(9 * MB, 100)).toBe(15e-6);
    expect(resolveConversionTolerance(100, 30_000)).toBe(15e-6);
    let prev = 0;
    for (const mb of [0, 1, 2, 4, 8, 12, 20, 40]) {
      const tol = resolveConversionTolerance(mb * MB, mb * 3_000);
      expect(tol).toBeGreaterThanOrEqual(prev);
      prev = tol;
    }
  });

  it('tolerates missing/invalid signals', () => {
    expect(resolveConversionTolerance(Number.NaN)).toBe(5e-6);
    expect(resolveConversionTolerance(-5, -5)).toBe(5e-6);
  });
});

describe('estimateFeatureCount', () => {
  it('counts tessellating feature tags', () => {
    const xml = '<Pad/><Pad/><Hole/><Arc/><Polygon/><Polyline/><Component/>';
    expect(estimateFeatureCount(xml)).toBe(6);
    expect(estimateFeatureCount('')).toBe(0);
  });

  it('caps past the top tier instead of scanning forever', () => {
    const xml = '<Pad/>'.repeat(100_000);
    expect(estimateFeatureCount(xml)).toBe(40_001);
  });
});

describe('estimateFeatureCount tag-name boundaries', () => {
  it('definition lookalikes do not count as features', () => {
    const xml = '<PadStack/><PadstackDef/><PadUsage/><HoleDef/><ArcSegment/><PolygonDef/><PolylineDef/>';
    expect(estimateFeatureCount(xml)).toBe(0);
    expect(estimateFeatureCount('<PadStack name="x"><PadstackDef/></PadStack>')).toBe(0);
  });

  it('real feature tags count in every opening form', () => {
    const xml = '<Pad a="1"/><Pad></Pad><Hole/><Arc start="0"/><Polygon><Polyline/></Polygon><Pad\n/>';
    expect(estimateFeatureCount(xml)).toBe(7);
  });

  it('namespaced feature tags count; namespaced lookalikes do not', () => {
    const xml = '<ipc:Pad/><ipc:Hole a="1"/><ipc:PadStack/><x:Polygon/>';
    expect(estimateFeatureCount(xml)).toBe(3);
  });

  it('closing tags and text mentions do not count', () => {
    expect(estimateFeatureCount('</Pad></Hole> Pad Hole <Pad')).toBe(0);
  });
});
