import { KICAD_ATTRIBUTION, kicadTag } from '@boardui/models';
import type { ModelBoard, ModelComponent, ModelSource } from '@boardui/viewer';
import {
  wrapModelRef,
  type ComponentModelOutcome,
} from './modelDiagnostics';
import type { PackageFamily, PackageMaterial, PackageSpec } from './packageSpec';

export interface KicadAliasCandidate {
  path: string;
  family: PackageFamily;
  subtype?: string;
  material: PackageMaterial;
  pinCount: number;
  bodyXmm: number;
  bodyYmm: number;
  bodyZmm?: number;
  pitchMm?: number;
  leadSpanXmm?: number;
  leadSpanYmm?: number;
  exposedPadXmm?: number;
  exposedPadYmm?: number;
  rows?: number;
  cols?: number;
  chipKind?: 'capacitor' | 'resistor' | 'inductor' | 'diode';
}

export interface KicadAliasMatch {
  candidate: KicadAliasCandidate | null;
  score: number;
  proxy: boolean;
  rotated: boolean;
  reason: string;
  nearest?: KicadAliasCandidate;
}

const CHIP_CANDIDATES: Array<[string, string, number, number, number]> = [
  ['01005', '0402', 0.4, 0.2, 0.2],
  ['0201', '0603', 0.6, 0.3, 0.3],
  ['0402', '1005', 1.0, 0.5, 0.45],
  ['0603', '1608', 1.6, 0.8, 0.8],
  ['0805', '2012', 2.0, 1.25, 0.9],
  ['1206', '3216', 3.2, 1.6, 1.0],
  ['1210', '3225', 3.2, 2.5, 1.1],
  ['1806', '4516', 4.5, 1.6, 1.1],
  ['1812', '4532', 4.5, 3.2, 1.2],
  ['1825', '4564', 4.5, 6.4, 1.2],
  ['2010', '5025', 5.0, 2.5, 1.1],
  ['2220', '5650', 5.6, 5.0, 1.2],
  ['2512', '6332', 6.3, 3.2, 1.2],
  ['2816', '7142', 7.1, 4.2, 1.2],
  ['3640', '9110', 9.1, 10.0, 1.2],
];

const QFP_MODELS = [
  'HTQFP-64-1EP_10x10mm_P0.5mm_EP8x8mm',
  'LQFP-32_5x5mm_P0.5mm',
  'LQFP-32_7x7mm_P0.8mm',
  'LQFP-36_7x7mm_P0.65mm',
  'LQFP-44_10x10mm_P0.8mm',
  'LQFP-48_7x7mm_P0.5mm',
  'LQFP-48-1EP_7x7mm_P0.5mm_EP3.6x3.6mm',
  'LQFP-52_10x10mm_P0.65mm',
  'LQFP-52_14x14mm_P1mm',
  'LQFP-64_7x7mm_P0.4mm',
  'LQFP-64_10x10mm_P0.5mm',
  'LQFP-64_14x14mm_P0.8mm',
  'LQFP-64-1EP_10x10mm_P0.5mm_EP6.5x6.5mm',
  'LQFP-80_10x10mm_P0.4mm',
  'LQFP-80_12x12mm_P0.5mm',
  'LQFP-80_14x14mm_P0.65mm',
  'LQFP-100_14x14mm_P0.5mm',
  'LQFP-128_14x14mm_P0.4mm',
  'LQFP-128_14x20mm_P0.5mm',
  'LQFP-144_20x20mm_P0.5mm',
  'LQFP-160_24x24mm_P0.5mm',
  'LQFP-176_20x20mm_P0.4mm',
  'LQFP-176_24x24mm_P0.5mm',
  'LQFP-208_28x28mm_P0.5mm',
  'LQFP-216_24x24mm_P0.4mm',
  'PQFP-44_10x10mm_P0.8mm',
  'PQFP-80_14x20mm_P0.8mm',
  'PQFP-100_14x20mm_P0.65mm',
  'PQFP-112_20x20mm_P0.65mm',
  'PQFP-132_24x24mm_P0.635mm',
  'PQFP-144_28x28mm_P0.65mm',
  'PQFP-160_28x28mm_P0.65mm',
  'PQFP-208_28x28mm_P0.5mm',
  'PQFP-240_32.1x32.1mm_P0.5mm',
  'PQFP-256_28x28mm_P0.4mm',
  'TQFP-32_7x7mm_P0.8mm',
  'TQFP-44_10x10mm_P0.8mm',
  'TQFP-44-1EP_10x10mm_P0.8mm_EP4.5x4.5mm',
  'TQFP-48_7x7mm_P0.5mm',
  'TQFP-48-1EP_7x7mm_P0.5mm_EP3.5x3.5mm',
  'TQFP-52_10x10mm_P0.65mm',
  'TQFP-52-1EP_10x10mm_P0.65mm_EP6.5x6.5mm',
  'TQFP-64_7x7mm_P0.4mm',
  'TQFP-64_10x10mm_P0.5mm',
  'TQFP-64_14x14mm_P0.8mm',
  'TQFP-64-1EP_10x10mm_P0.5mm_EP8x8mm',
  'TQFP-80_12x12mm_P0.5mm',
  'TQFP-80_14x14mm_P0.65mm',
  'TQFP-80-1EP_14x14mm_P0.65mm_EP9.5x9.5mm',
  'TQFP-100_12x12mm_P0.4mm',
  'TQFP-100_14x14mm_P0.5mm',
  'TQFP-100-1EP_14x14mm_P0.5mm_EP5x5mm',
  'TQFP-120_14x14mm_P0.4mm',
  'TQFP-128_14x14mm_P0.4mm',
  'TQFP-144_16x16mm_P0.4mm',
  'TQFP-144_20x20mm_P0.5mm',
  'TQFP-176_24x24mm_P0.5mm',
  'VQFP-80_14x14mm_P0.65mm',
  'VQFP-100_14x14mm_P0.5mm',
  'VQFP-128_14x14mm_P0.4mm',
  'VQFP-176_20x20mm_P0.4mm',
];

function candidate(
  path: string,
  family: PackageFamily,
  pinCount: number,
  bodyXmm: number,
  bodyYmm: number,
  pitchMm?: number,
  extra: Partial<KicadAliasCandidate> = {},
): KicadAliasCandidate {
  return {
    path,
    family,
    pinCount,
    bodyXmm,
    bodyYmm,
    pitchMm,
    material: 'plastic',
    leadSpanXmm: pitchMm && (family === 'qfp' || family === 'soic')
      ? bodyXmm + (family === 'qfp' ? 2.0 : 2.2)
      : undefined,
    leadSpanYmm: family === 'qfp' ? bodyYmm + 2.0 : undefined,
    ...extra,
  };
}

function buildIndex(): KicadAliasCandidate[] {
  const index: KicadAliasCandidate[] = [];

  for (const [eia, metric, x, y, z] of CHIP_CANDIDATES) {
    const kinds = [
      ['capacitor', 'Capacitor_SMD', 'C'],
      ['resistor', 'Resistor_SMD', 'R'],
      ['inductor', 'Inductor_SMD', 'L'],
      ['diode', 'Diode_SMD', 'D'],
    ] as const;
    for (const [chipKind, library, prefix] of kinds) {
      index.push(candidate(
        `${library}.3dshapes/${prefix}_${eia}_${metric}Metric.step`,
        'chip',
        2,
        x,
        y,
        x * 0.72,
        { bodyZmm: z, chipKind, material: 'ceramic' },
      ));
    }
  }

  for (const [diameter, height] of [
    [3, 5.4], [4, 5.4], [5, 5.4], [6.3, 5.4], [6.3, 7.7],
    [8, 6.2], [8, 10.2], [10, 10.2],
  ] as const) {
    index.push(candidate(
      `Capacitor_SMD.3dshapes/CP_Elec_${diameter}x${height}.step`,
      'electrolytic',
      2,
      diameter,
      diameter,
      diameter * 0.45,
      { bodyZmm: height, material: 'electrolytic' },
    ));
  }

  for (const model of QFP_MODELS) {
    const match = /^([A-Z]+)-(\d+)(?:-1EP)?_(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)mm_P(\d+(?:\.\d+)?)mm(?:_EP(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)mm)?$/.exec(model);
    if (!match) continue;
    index.push(candidate(
      `Package_QFP.3dshapes/${model}.step`,
      'qfp',
      Number(match[2]),
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      {
        subtype: match[1],
        bodyZmm: match[1] === 'PQFP' ? 2.0 : 1.4,
        exposedPadXmm: match[6] ? Number(match[6]) : undefined,
        exposedPadYmm: match[7] ? Number(match[7]) : undefined,
      },
    ));
  }

  const soic: Array<[string, number, number, number]> = [
    ['SOIC-8_3.9x4.9mm_P1.27mm', 8, 3.9, 4.9],
    ['SOIC-14_3.9x8.7mm_P1.27mm', 14, 3.9, 8.7],
    ['SOIC-16_3.9x9.9mm_P1.27mm', 16, 3.9, 9.9],
    ['SOIC-16W_7.5x10.3mm_P1.27mm', 16, 7.5, 10.3],
    ['SOIC-18W_7.5x11.6mm_P1.27mm', 18, 7.5, 11.6],
    ['SOIC-20W_7.5x12.8mm_P1.27mm', 20, 7.5, 12.8],
    ['SOIC-24W_7.5x15.4mm_P1.27mm', 24, 7.5, 15.4],
    ['SOIC-28W_7.5x17.9mm_P1.27mm', 28, 7.5, 17.9],
  ];
  for (const [model, pins, x, y] of soic) {
    index.push(candidate(
      `Package_SO.3dshapes/${model}.step`,
      'soic',
      pins,
      x,
      y,
      1.27,
      { subtype: 'SOIC', bodyZmm: 1.75 },
    ));
  }

  const qfn: Array<[number, number, number]> = [
    [12, 2, 0.5], [16, 3, 0.5], [20, 3, 0.4], [20, 4, 0.65],
    [24, 4, 0.5], [28, 5, 0.5], [32, 5, 0.5], [40, 6, 0.5],
    [48, 7, 0.5], [56, 8, 0.5], [64, 9, 0.5], [68, 10, 0.5],
    [88, 10, 0.4],
  ];
  for (const [pins, body, pitch] of qfn) {
    index.push(candidate(
      `Package_DFN_QFN.3dshapes/QFN-${pins}-1EP_${body}x${body}mm_P${pitch}mm.step`,
      'qfn',
      pins,
      body,
      body,
      pitch,
      {
        subtype: 'QFN',
        bodyZmm: 0.85,
        exposedPadXmm: body * 0.62,
        exposedPadYmm: body * 0.62,
      },
    ));
  }

  const sot: Array<[string, number, number, number, number, number]> = [
    ['SOT-23', 3, 2.9, 1.4, 0.95, 1.1],
    ['SOT-23-5', 5, 2.9, 1.4, 0.95, 1.1],
    ['SOT-23-6', 6, 2.9, 1.4, 0.95, 1.1],
    ['SOT-23-8', 8, 2.9, 1.4, 0.65, 1.1],
    ['SOT-223', 4, 6.5, 3.5, 2.3, 1.6],
    ['SOT-323', 3, 2.0, 1.25, 0.65, 0.95],
    ['SOT-363', 6, 2.0, 1.25, 0.65, 0.95],
  ];
  for (const [model, pins, x, y, pitch, z] of sot) {
    index.push(candidate(
      `Package_TO_SOT_SMD.3dshapes/${model}.step`,
      'sot',
      pins,
      x,
      y,
      pitch,
      { subtype: model, bodyZmm: z },
    ));
  }

  for (const pins of [8, 14, 16, 18, 20, 24, 28, 40]) {
    for (const width of [7.62, 10.16, 15.24]) {
      if (pins <= 20 && width === 15.24) continue;
      if (pins >= 24 && width === 7.62) continue;
      const length = (pins / 2 - 1) * 2.54 + 2.54;
      index.push(candidate(
        `Package_DIP.3dshapes/DIP-${pins}_W${width}mm.step`,
        'dip',
        pins,
        width,
        length,
        2.54,
        { subtype: 'DIP', bodyZmm: 3.8, leadSpanXmm: width },
      ));
    }
  }

  const bga: Array<[string, number, number, number, number, number]> = [
    ['BGA-64_5.0x5.0mm_Layout8x8_P0.5mm_Ball0.3mm_Pad0.25mm_NSMD', 64, 5, 5, 0.5, 8],
    ['BGA-100_7.0x7.0mm_Layout10x10_P0.5mm_Ball0.3mm_Pad0.25mm_NSMD', 100, 7, 7, 0.5, 10],
    ['BGA-144_10.0x10.0mm_Layout12x12_P0.8mm_Ball0.45mm_Pad0.32mm_NSMD', 144, 10, 10, 0.8, 12],
    ['BGA-256_11.0x11.0mm_Layout20x20_P0.5mm_Ball0.3mm_Pad0.25mm_NSMD', 256, 11, 11, 0.5, 20],
    ['BGA-256_14.0x14.0mm_Layout16x16_P0.8mm_Ball0.45mm_Pad0.32mm_NSMD', 256, 14, 14, 0.8, 16],
    ['BGA-256_17.0x17.0mm_Layout16x16_P1.0mm_Ball0.5mm_Pad0.4mm_NSMD', 256, 17, 17, 1.0, 16],
  ];
  for (const [model, pins, x, y, pitch, grid] of bga) {
    index.push(candidate(
      `Package_BGA.3dshapes/${model}.step`,
      'bga',
      pins,
      x,
      y,
      pitch,
      { subtype: 'BGA', bodyZmm: 1.1, rows: grid, cols: grid },
    ));
  }

  return index;
}

export const KICAD_ALIAS_INDEX: readonly KicadAliasCandidate[] = buildIndex();

function chipKindFor(component: Pick<ModelComponent, 'refDes' | 'package' | 'part'>, spec: PackageSpec) {
  const text = `${component.package} ${component.part} ${spec.subtype ?? ''}`.toUpperCase();
  if (/RESC|RESISTOR/.test(text) || /^R\d/i.test(component.refDes)) return 'resistor';
  if (/INDC|INDUCTOR/.test(text) || /^L\d/i.test(component.refDes)) return 'inductor';
  if (/DIODE/.test(text) || /^D\d/i.test(component.refDes)) return 'diode';
  return 'capacitor';
}

function familyCompatible(spec: PackageSpec, candidate: KicadAliasCandidate, proxy: boolean): boolean {
  if (spec.family === candidate.family) return true;
  if (proxy && spec.family === 'ceramic-qfp' && candidate.family === 'qfp') return true;
  if (proxy && spec.family === 'ceramic-dip' && candidate.family === 'dip') return true;
  if (proxy && spec.family === 'polarized-chip' && candidate.family === 'chip') return true;
  return false;
}

function scoreCandidate(
  spec: PackageSpec,
  candidate: KicadAliasCandidate,
  rotated: boolean,
): { score: number; failures: string[] } {
  const candidateX = rotated ? candidate.bodyYmm : candidate.bodyXmm;
  const candidateY = rotated ? candidate.bodyXmm : candidate.bodyYmm;
  const failures: string[] = [];
  let score = 0;
  const bodyTolerance = spec.family === 'chip' || spec.family === 'polarized-chip' ? 0.12 : 0.35;
  const dx = Math.abs(spec.bodyXmm - candidateX);
  const dy = Math.abs(spec.bodyYmm - candidateY);
  score += dx + dy;
  if (dx > bodyTolerance || dy > bodyTolerance) {
    failures.push(`body ${candidateX}×${candidateY} mm differs from ${spec.bodyXmm.toFixed(2)}×${spec.bodyYmm.toFixed(2)} mm`);
  }
  if (candidate.pitchMm) {
    const dp = Math.abs(spec.pitchMm - candidate.pitchMm);
    score += dp * 8;
    if (dp > Math.max(0.025, spec.pitchMm * 0.04)) {
      failures.push(`pitch ${candidate.pitchMm} mm differs from ${spec.pitchMm.toFixed(3)} mm`);
    }
  }
  if (candidate.bodyZmm && spec.confidence >= 0.75) {
    const dz = Math.abs(spec.bodyZmm - candidate.bodyZmm);
    score += dz * 0.35;
    const tolerance = spec.family === 'chip' ? 0.32 : Math.max(0.55, spec.bodyZmm * 0.38);
    if (dz > tolerance) failures.push(`height ${candidate.bodyZmm} mm differs from ${spec.bodyZmm.toFixed(2)} mm`);
  }
  if (
    !spec.exposedPadXmm &&
    candidate.exposedPadXmm &&
    (candidate.family === 'qfp' || candidate.family === 'soic')
  ) {
    score += 0.75;
    failures.push('candidate is an exposed-pad variant not indicated by the package');
  }
  if (spec.exposedPadXmm && spec.exposedPadYmm) {
    if (!candidate.exposedPadXmm || !candidate.exposedPadYmm) {
      failures.push('candidate has no exposed pad');
    } else {
      const dep = Math.abs(spec.exposedPadXmm - candidate.exposedPadXmm) +
        Math.abs(spec.exposedPadYmm - candidate.exposedPadYmm);
      score += dep * 0.5;
      if (dep > 0.9) failures.push('exposed-pad size differs');
    }
  }
  if (spec.rows && spec.cols && candidate.rows && candidate.cols) {
    if (spec.rows !== candidate.rows || spec.cols !== candidate.cols) {
      failures.push(`grid ${candidate.cols}×${candidate.rows} differs from ${spec.cols}×${spec.rows}`);
    }
  }
  return { score, failures };
}

export function matchKicadAlias(
  spec: PackageSpec,
  component: Pick<ModelComponent, 'refDes' | 'package' | 'part'>,
  options: { allowProxy?: boolean; index?: readonly KicadAliasCandidate[] } = {},
): KicadAliasMatch {
  const index = options.index ?? KICAD_ALIAS_INDEX;
  const chipKind = chipKindFor(component, spec);
  const relevant = index.filter((entry) => {
    if (entry.pinCount !== spec.pinCount) return false;
    if (entry.chipKind && entry.chipKind !== chipKind) return false;
    return familyCompatible(spec, entry, false) ||
      (options.allowProxy ? familyCompatible(spec, entry, true) : false);
  });
  if (!relevant.length) {
    return {
      candidate: null,
      score: Infinity,
      proxy: false,
      rotated: false,
      reason: `KiCad alias rejected: no indexed ${spec.family} candidate with ${spec.pinCount} pins`,
    };
  }

  const evaluated = relevant.flatMap((entry) => {
    const proxy = !familyCompatible(spec, entry, false);
    const orientations = [false];
    const symmetric = ['chip', 'polarized-chip', 'qfp', 'ceramic-qfp', 'qfn', 'bga'].includes(spec.family);
    if (symmetric && Math.abs(entry.bodyXmm - entry.bodyYmm) > 0.01) orientations.push(true);
    return orientations.map((rotated) => ({
      candidate: entry,
      proxy,
      rotated,
      ...scoreCandidate(spec, entry, rotated),
    }));
  }).sort((a, b) => Number(a.proxy) - Number(b.proxy) || a.score - b.score);

  const strict = evaluated.find((entry) => !entry.proxy && entry.failures.length === 0);
  if (strict) {
    return {
      candidate: strict.candidate,
      score: strict.score,
      proxy: false,
      rotated: strict.rotated,
      reason: `KiCad strict alias matched ${strict.candidate.path}`,
    };
  }
  if (options.allowProxy) {
    const proxy = evaluated.find((entry) =>
      entry.score <= (spec.family === 'chip' ? 0.85 : 2.4) &&
      !entry.failures.some((failure) => failure.startsWith('pitch') || failure.startsWith('grid')));
    if (proxy) {
      return {
        candidate: proxy.candidate,
        score: proxy.score,
        proxy: true,
        rotated: proxy.rotated,
        reason: `KiCad visual proxy matched ${proxy.candidate.path}` +
          (proxy.failures.length ? ` (${proxy.failures.join('; ')})` : ''),
      };
    }
  }
  const nearest = evaluated[0];
  return {
    candidate: null,
    score: nearest.score,
    proxy: false,
    rotated: nearest.rotated,
    nearest: nearest.candidate,
    reason: `KiCad alias rejected: nearest ${nearest.candidate.path} — ${nearest.failures.join('; ') || 'outside strict tolerance'}`,
  };
}

export interface KicadAliasStats {
  exactResolved: number;
  aliasResolved: number;
  proxyResolved: number;
  rejected: number;
  requests: number;
  cached: number;
  notFound: number;
  rateLimited: number;
}

interface CacheStorageLike {
  open(name: string): Promise<{
    match(request: string): Promise<Response | undefined>;
    put(request: string, response: Response): Promise<void>;
  }>;
}

export interface KicadAliasSourceOptions {
  specById: ReadonlyMap<string, PackageSpec>;
  allowProxy?: boolean;
  exactSource?: ModelSource | null;
  onOutcome?: (outcome: ComponentModelOutcome) => void;
  fetchFn?: typeof fetch;
  cache?: CacheStorageLike | null;
  baseUrl?: string;
  modelsProject?: string;
  ref?: string;
  concurrency?: number;
}

export interface KicadAliasSource extends ModelSource {
  readonly stats: KicadAliasStats;
}

class FetchLimiter {
  private active = 0;
  private queue: Array<() => void> = [];
  constructor(private readonly concurrency: number) {}

  async run<T>(signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    if (this.active >= this.concurrency) {
      await new Promise<void>((resolve, reject) => {
        const wake = () => {
          signal.removeEventListener('abort', abort);
          resolve();
        };
        const abort = () => {
          this.queue = this.queue.filter((entry) => entry !== wake);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        signal.addEventListener('abort', abort, { once: true });
        this.queue.push(wake);
      });
    }
    this.active++;
    try {
      return await task();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}

export function createKicadAliasSource(options: KicadAliasSourceOptions): KicadAliasSource {
  const stats: KicadAliasStats = {
    exactResolved: 0,
    aliasResolved: 0,
    proxyResolved: 0,
    rejected: 0,
    requests: 0,
    cached: 0,
    notFound: 0,
    rateLimited: 0,
  };
  const fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
  const cacheStorage = options.cache === undefined
    ? (globalThis as unknown as { caches?: CacheStorageLike }).caches ?? null
    : options.cache;
  const base = (options.baseUrl ?? 'https://gitlab.com/api/v4').replace(/\/$/, '');
  const project = options.modelsProject ?? 'kicad/libraries/kicad-packages3D';
  const limiter = new FetchLimiter(Math.max(1, options.concurrency ?? 4));
  const memoryCache = new Map<string, Promise<ArrayBuffer | null>>();
  let blockedUntil = 0;

  const fileUrl = (path: string, tag: string) =>
    `${base}/projects/${encodeURIComponent(project)}/repository/files/${encodeURIComponent(path)}/raw?ref=${encodeURIComponent(tag)}`;

  const fetchBytes = (url: string, signal: AbortSignal): Promise<ArrayBuffer | null> => {
    const existing = memoryCache.get(url);
    if (existing) {
      stats.cached++;
      return existing;
    }
    const promise = limiter.run(signal, async () => {
      if (Date.now() < blockedUntil) {
        stats.rateLimited++;
        return null;
      }
      if (cacheStorage) {
        try {
          const cache = await cacheStorage.open('pcb3d-kicad-alias-v1');
          const cached = await cache.match(url);
          if (cached) {
            stats.cached++;
            return cached.arrayBuffer();
          }
        } catch {
          // Cache Storage is an optimization; network fetch remains available.
        }
      }
      stats.requests++;
      const response = await fetchFn(url, { signal });
      if (response.status === 404) {
        stats.notFound++;
        return null;
      }
      if (response.status === 429) {
        stats.rateLimited++;
        const retryAfter = Number(response.headers.get('retry-after'));
        blockedUntil = Date.now() + (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 60_000);
        return null;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status} fetching KiCad model`);
      const data = await response.arrayBuffer();
      if (cacheStorage) {
        try {
          const cache = await cacheStorage.open('pcb3d-kicad-alias-v1');
          await cache.put(url, new Response(data.slice(0)));
        } catch {
          // Ignore quota/private-mode cache failures.
        }
      }
      return data;
    });
    memoryCache.set(url, promise);
    promise.catch(() => memoryCache.delete(url));
    return promise;
  };

  const report = (outcome: ComponentModelOutcome) => options.onOutcome?.(outcome);

  return {
    name: 'KiCad Online (exact + strict alias)',
    attribution: KICAD_ATTRIBUTION,
    stats,
    async resolve(component: ModelComponent, board: ModelBoard, signal: AbortSignal) {
      if (options.exactSource) {
        try {
          const exact = await options.exactSource.resolve(component, board, signal);
          if (exact) {
            stats.exactResolved++;
            report({
              componentId: component.id,
              refDes: component.refDes,
              packageName: component.package,
              kind: 'kicad-exact',
              detail: 'KiCad exact footprint model',
              candidatePath: exact.key,
            });
            return wrapModelRef(exact, component, {
              kind: 'kicad-exact',
              detail: 'KiCad exact',
              onOutcome: report,
            });
          }
        } catch (error) {
          if (signal.aborted) throw error;
          report({
            componentId: component.id,
            refDes: component.refDes,
            packageName: component.package,
            kind: 'failed',
            detail: `KiCad exact lookup failed: ${error instanceof Error ? error.message : String(error)}`,
          });
          if (/429|rate/i.test(error instanceof Error ? error.message : String(error))) {
            blockedUntil = Date.now() + 60_000;
            return null;
          }
        }
      }

      const spec = options.specById.get(component.id);
      if (!spec) return null;
      const match = matchKicadAlias(spec, component, { allowProxy: options.allowProxy });
      if (!match.candidate) {
        stats.rejected++;
        report({
          componentId: component.id,
          refDes: component.refDes,
          packageName: component.package,
          kind: 'placeholder',
          detail: match.reason,
          candidatePath: match.nearest?.path,
          score: Number.isFinite(match.score) ? match.score : undefined,
        });
        return null;
      }
      if (Date.now() < blockedUntil) {
        stats.rateLimited++;
        report({
          componentId: component.id,
          refDes: component.refDes,
          packageName: component.package,
          kind: 'placeholder',
          detail: 'KiCad alias paused after HTTP 429',
          candidatePath: match.candidate.path,
          score: match.score,
        });
        return null;
      }

      const tag = options.ref ?? kicadTag(board.source.software);
      const kind = match.proxy ? 'kicad-proxy' : 'kicad-alias';
      if (match.proxy) stats.proxyResolved++;
      else stats.aliasResolved++;
      report({
        componentId: component.id,
        refDes: component.refDes,
        packageName: component.package,
        kind,
        detail: match.reason,
        candidatePath: match.candidate.path,
        score: match.score,
      });
      const ref = {
        key: `kicad-alias/${tag}/${match.candidate.path}`,
        format: 'step',
        load: (loadSignal: AbortSignal) => fetchBytes(fileUrl(match.candidate!.path, tag), loadSignal),
        transform: match.rotated ? { rotationDeg: [0, 90, 0] as const } : undefined,
        immutable: true,
        attribution: KICAD_ATTRIBUTION,
      };
      return wrapModelRef(ref, component, {
        kind,
        detail: match.proxy ? 'KiCad proxy' : 'KiCad alias',
        onOutcome: report,
      });
    },
  };
}
