import { describe, expect, it } from 'vitest';
import {
  parseAnnotationBundleJson,
  serializeAnnotationBundle,
  type ReviewAnnotation,
} from '../plugins/annotations/annotationSchema';

describe('annotationSchema', () => {
  it('round-trips a valid annotation bundle JSON', () => {
    const sample: ReviewAnnotation[] = [
      {
        id: 'ann-1',
        targetId: 'cmp/R1',
        targetLabel: 'R1',
        title: 'Verify pad fillet',
        note: 'IPC-A-610 Class 3 toe fillet check',
        category: 'DFM',
        severity: 'warning',
        status: 'open',
        anchor: 'top',
        createdAt: '2026-12-23T00:00:00Z',
      },
    ];
    const json = serializeAnnotationBundle('abc123', 'test-board', sample);
    const parsed = parseAnnotationBundleJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.boardSha256).toBe('abc123');
      expect(parsed.rejected).toBe(0);
      expect(parsed.annotations).toHaveLength(1);
      expect(parsed.annotations[0].category).toBe('DFM');
    }
  });

  it('rejects malformed payloads and skips invalid entries', () => {
    expect(parseAnnotationBundleJson('{not-json').ok).toBe(false);
    expect(parseAnnotationBundleJson('{"version":2,"annotations":[]}').ok).toBe(false);
    const res = parseAnnotationBundleJson(JSON.stringify([{ id: 'ok', targetId: 'cmp/U1', title: 'Hi' }, { id: '' }]));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.annotations).toHaveLength(1);
      expect(res.rejected).toBe(1);
    }
  });
});
