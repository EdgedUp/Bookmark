import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUNDLED_SAMPLES, fetchBundledSample } from '../core/samples';

describe('bundled sample catalog', () => {
  it('lists testcase10-RevC-Full.xml for on-demand home-page loading', () => {
    const sample = BUNDLED_SAMPLES.find((s) => s.id === 'testcase10-revc-full');
    expect(sample).toMatchObject({
      name: 'testcase10-RevC-Full',
      group: 'Reference',
      format: '.xml',
      xmlUrl: './samples/testcase10-RevC-Full.xml',
      // The viewer copy is gitignored build output and 404s on the
      // deployed site; the tracked public copy is the fallback.
      fallbackXmlUrl: '../pcb-3d-studio/public/samples/testcase10-RevC-Full.xml',
      sizeLabel: '20 MB',
    });

    const publicPath = path.resolve(__dirname, '../../public/samples/testcase10-RevC-Full.xml');
    expect(existsSync(publicPath)).toBe(true);
    // Large reference board: present for explicit fetch, above the SW precache cap.
    expect(statSync(publicPath).size).toBeGreaterThan(5 * 1024 * 1024);
    // Fallback URL resolves (from pcb-3d-viewer/) to that tracked file.
    const fallbackPath = path.resolve(
      __dirname,
      '../../../pcb-3d-viewer',
      sample!.fallbackXmlUrl!,
    );
    expect(fallbackPath).toBe(publicPath);
  });

  describe('fetchBundledSample', () => {
    afterEach(() => vi.unstubAllGlobals());

    const sample = BUNDLED_SAMPLES.find((s) => s.id === 'testcase10-revc-full')!;

    it('falls back to the tracked copy when the viewer copy 404s (deployed site)', async () => {
      const fetchMock = vi.fn(async (url: string) =>
        url === sample.xmlUrl
          ? new Response('not found', { status: 404 })
          : new Response('<xml/>', { status: 200 }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const resp = await fetchBundledSample(sample);
      expect(resp.ok).toBe(true);
      expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
        sample.xmlUrl,
        sample.fallbackXmlUrl,
      ]);
    });

    it('falls back when the primary fetch rejects (SW with no cached copy)', async () => {
      const fetchMock = vi.fn(async (url: string) => {
        if (url === sample.xmlUrl) throw new TypeError('Failed to fetch');
        return new Response('<xml/>', { status: 200 });
      });
      vi.stubGlobal('fetch', fetchMock);
      await expect(fetchBundledSample(sample)).resolves.toMatchObject({ ok: true });
    });

    it('throws the last HTTP error when every candidate fails, and never retries aborts', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 404 })));
      await expect(fetchBundledSample(sample)).rejects.toThrow(/HTTP 404/);

      const abort = new Error('aborted');
      abort.name = 'AbortError';
      const fetchMock = vi.fn(async () => { throw abort; });
      vi.stubGlobal('fetch', fetchMock);
      await expect(fetchBundledSample(sample)).rejects.toBe(abort);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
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
