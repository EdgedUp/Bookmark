import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUNDLED_SAMPLES } from '../core/samples';

describe('bundled sample catalog', () => {
  it('lists testcase10-RevC-Full.xml for on-demand home-page loading', () => {
    const sample = BUNDLED_SAMPLES.find((s) => s.id === 'testcase10-revc-full');
    expect(sample).toMatchObject({
      name: 'testcase10-RevC-Full',
      group: 'Reference',
      format: '.xml',
      xmlUrl: './samples/testcase10-RevC-Full.xml',
      sizeLabel: '20 MB',
    });

    const publicPath = path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml');
    const viewerPath = path.resolve(__dirname, '../../../pcb-3d-viewer/samples/testcase10-RevC-Full.xml');
    expect(existsSync(publicPath)).toBe(true);
    expect(existsSync(viewerPath)).toBe(true);
    // Large reference board: present for explicit fetch, above the SW precache cap.
    expect(statSync(publicPath).size).toBeGreaterThan(5 * 1024 * 1024);
    expect(statSync(viewerPath).size).toBe(statSync(publicPath).size);
  });

  it('wires every catalog sample through the landing-page load action', () => {
    const landing = readFileSync(
      path.resolve(__dirname, '../components/BoardLandingOverlays.tsx'),
      'utf8',
    );
    expect(landing).toContain('BUNDLED_SAMPLES.map((sample)');
    expect(landing).toContain('data-sample-btn={sample.id}');
    expect(landing).toContain('onClick={() => onLoadSample(sample)}');
    expect(landing).toContain('sample.sizeLabel');

    const loader = readFileSync(
      path.resolve(__dirname, '../hooks/useBoardLoader.ts'),
      'utf8',
    );
    // Chrome fails resp.blob() on the 20 MB sample; arrayBuffer() succeeds.
    expect(loader).toContain('await resp.arrayBuffer()');
    expect(loader).not.toContain('await resp.blob()');
  });
});
