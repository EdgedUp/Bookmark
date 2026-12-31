export interface BundledSample {
  id: string;
  name: string;
  group: 'KiCad' | 'Altium' | 'Hand-written' | 'Reference';
  format: '.xml' | '.cvg';
  description: string;
  xmlUrl: string;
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
