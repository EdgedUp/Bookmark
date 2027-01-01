export interface BundledSample {
  id: string;
  name: string;
  group: 'KiCad' | 'Altium' | 'Hand-written' | 'Reference';
  format: '.xml' | '.cvg';
  description: string;
  xmlUrl: string;
  /**
   * Alternate location tried when xmlUrl 404s / fails to fetch. The
   * 20 MB testcase10 viewer copy (pcb-3d-viewer/samples/…) is
   * gitignored build output, so it does not exist on the deployed
   * GitHub Pages site; the tracked source copy under
   * pcb-3d-studio/public/samples/… does. Local builds copy public →
   * viewer, which masked the deployed 404.
   */
  fallbackXmlUrl?: string;
  /** Optional download-size warning for large samples fetched only on demand. */
  sizeLabel?: string;
  license?: string;
  models?: {
    mappingUrl: string;
    fileUrls: Array<{ path: string; url: string }>;
  };
}

export const BUNDLED_SAMPLES: readonly BundledSample[] = [
  {
    id: 'minimal-2layer',
    name: 'minimal-2layer',
    group: 'Hand-written',
    format: '.xml',
    description: '2-layer smoke test: resistor, pads, trace & via',
    xmlUrl: './samples/hand-written/minimal-2layer/minimal-2layer.xml',
  },
  {
    id: 'altium-ldo-pcb',
    name: 'Altium LDO-PCB',
    group: 'Altium',
    format: '.cvg',
    description: 'Real Altium Designer IPC-2581 (.cvg) LDO regulator board',
    xmlUrl: './samples/altium-ldo-pcb/LDO-PCB.cvg',
    license: './samples/altium-ldo-pcb/LICENSE',
  },
  {
    id: 'blind-buried-vias',
    name: 'Blind & Buried Vias',
    group: 'KiCad',
    format: '.xml',
    description: 'Multi-layer stackup demonstrating blind, buried & through vias',
    xmlUrl: './samples/kicad-blind-buried-vias/blind-buried-vias.xml',
    license: './samples/kicad-blind-buried-vias/LICENSE',
  },
  {
    id: 'miao',
    name: 'KiCad Miao PCB',
    group: 'KiCad',
    format: '.xml',
    description: 'Multi-component KiCad IPC-2581 assembly board',
    xmlUrl: './samples/kicad-miao/miao.xml',
    license: './samples/kicad-miao/LICENSE',
  },
  {
    id: 'testcase10-revc-full',
    name: 'testcase10-RevC-Full',
    group: 'Reference',
    format: '.xml',
    description: 'Large IPC-2581 Rev C reference board (18 copper layers, 56 components, 514 nets); fetched on demand, not precached',
    xmlUrl: './samples/testcase10-RevC-Full.xml',
    fallbackXmlUrl: '../pcb-3d-studio/public/samples/testcase10-RevC-Full.xml',
    sizeLabel: '20 MB',
  },
  {
    id: 'user-models',
    name: 'user-models (glTF)',
    group: 'Hand-written',
    format: '.xml',
    description: 'minimal-2layer paired with an offline glTF R0603 3D component body',
    xmlUrl: './samples/hand-written/user-models/user-models.xml',
    models: {
      mappingUrl: './samples/hand-written/user-models/models.json',
      fileUrls: [{ path: 'r0603.gltf', url: './samples/hand-written/user-models/r0603.gltf' }],
    },
  },
];

/**
 * Fetch a bundled sample, falling back to fallbackXmlUrl when the
 * primary URL is missing (HTTP error) or the fetch itself fails
 * (e.g. service-worker network-first handler with no cached copy).
 * Aborts are never retried. Throws with the last HTTP status / error
 * when every candidate fails.
 */
export async function fetchBundledSample(
  sample: BundledSample,
  signal?: AbortSignal,
): Promise<Response> {
  const urls = sample.fallbackXmlUrl
    ? [sample.xmlUrl, sample.fallbackXmlUrl]
    : [sample.xmlUrl];
  let lastError: Error | null = null;
  for (const url of urls) {
    try {
      const resp = await fetch(url, signal ? { signal } : undefined);
      if (resp.ok) return resp;
      lastError = new Error(`HTTP ${resp.status} fetching ${url}`);
    } catch (err) {
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastError ?? new Error(`Failed fetching ${sample.xmlUrl}`);
}
