import { describe, expect, it } from 'vitest';
import type { ModelBoard, ModelComponent } from '@boardui/viewer';
import { createLocalFileModelSource } from '../plugins/models/localModelSource';

const BOARD: ModelBoard = {
  profileVersion: '0.9',
  source: { format: 'IPC-2581', sha256: 'deadbeef' },
};

const COMP: ModelComponent = {
  id: 'cmp/R1',
  refDes: 'R1',
  part: 'RES_10K',
  package: 'R_0603_1608Metric',
  side: 'TOP',
  mount: 'SMT',
  attributes: {},
};

describe('localModelSource', () => {
  it('resolves explicit models.json rules before filename fallback', async () => {
    const source = createLocalFileModelSource({
      entries: [
        {
          path: 'models/custom_r.step',
          baseName: 'custom_r.step',
          stem: 'custom_r',
          format: 'step',
          loadBytes: async () => new ArrayBuffer(4),
        },
        {
          path: 'models/R_0603_1608Metric.obj',
          baseName: 'R_0603_1608Metric.obj',
          stem: 'R_0603_1608Metric',
          format: 'obj',
          loadBytes: async () => new ArrayBuffer(4),
        },
      ],
      mapping: {
        version: 1,
        models: [
          {
            match: { part: 'RES_*' },
            file: 'models/custom_r.step',
            offsetMm: [0, 0.1, 0],
            rotationDeg: [0, 90, 0],
          },
        ],
      },
    });
    const ref = await source.resolve(COMP, BOARD, new AbortController().signal);
    expect(ref).not.toBeNull();
    expect(ref!.format).toBe('step');
    expect(ref!.transform?.offsetMm).toEqual([0, 0.1, 0]);
  });

  it('falls back to matching component package filename when no mapping rule matches', async () => {
    const source = createLocalFileModelSource({
      entries: [
        {
          path: 'R_0603_1608Metric.stp',
          baseName: 'R_0603_1608Metric.stp',
          stem: 'R_0603_1608Metric',
          format: 'step',
          loadBytes: async () => new ArrayBuffer(8),
        },
      ],
    });
    const ref = await source.resolve(COMP, BOARD, new AbortController().signal);
    expect(ref).not.toBeNull();
    expect(ref!.format).toBe('step');
    expect(ref!.key).toContain('r_0603_1608metric.stp');
  });
});
