/**
 * Pure (DOM- and Three.js-free) STEP tessellation presets and zero-realloc
 * mesh extraction for occt-import-js.
 */

import {
  APP_STORAGE_KEYS,
  readAppStorage,
  writeAppStorage,
} from '../../utils/appStorage';

export type StepDetailPreset = 'fast' | 'balanced' | 'high' | 'ultra';

export const STEP_DETAIL_STORAGE_KEY = 'dla-pcb3d-step-detail-v1';

export const STEP_DETAIL_PRESETS: ReadonlyArray<{
  id: StepDetailPreset;
  label: string;
  description: string;
}> = [
  { id: 'fast', label: 'Fast', description: 'Coarsest curves for huge mechanical STEP files' },
  { id: 'balanced', label: 'Balanced (Default)', description: 'Adaptive bounding-box ratio for fast load & clean look' },
  { id: 'high', label: 'High', description: 'Tighter adaptive tessellation for close-up inspection' },
  { id: 'ultra', label: 'Ultra (0.02 mm)', description: 'Original absolute 0.02 mm deflection (slowest)' },
];

export interface StepTessellationParams {
  linearUnit: 'millimeter';
  linearDeflectionType: 'absolute_value' | 'bounding_box_ratio';
  linearDeflection: number;
  angularDeflection: number;
}

export interface StepMeshData {
  color: [number, number, number] | null;
  positions: Float32Array;
  normals: Float32Array;
  index: Uint32Array;
  /** Axis-aligned bounds in Y-up metres: [minX, minY, minZ, maxX, maxY, maxZ]. */
  bounds: [number, number, number, number, number, number];
}

export interface OcctMeshLike {
  color?: ArrayLike<number> | null;
  attributes: {
    position: { array: ArrayLike<number> };
    normal?: { array: ArrayLike<number> } | null;
  };
  index: { array: ArrayLike<number> };
  brep_faces?: Array<{ first: number; last: number; color?: ArrayLike<number> | null }>;
}

export interface OcctReadResultLike {
  success: boolean;
  meshes: OcctMeshLike[];
}

export interface OcctLike {
  ReadStepFile(content: Uint8Array, params: StepTessellationParams): OcctReadResultLike;
}

function isStepDetailPreset(value: unknown): value is StepDetailPreset {
  return value === 'fast' || value === 'balanced' || value === 'high' || value === 'ultra';
}

const STEP_DETAIL_SPEC = {
  version: 1,
  defaultValue: 'balanced' as StepDetailPreset,
  validate: isStepDetailPreset,
  parseLegacy: (raw: string): StepDetailPreset | null => (isStepDetailPreset(raw) ? raw : null),
};

export function loadStepDetailPreset(): StepDetailPreset {
  return readAppStorage(APP_STORAGE_KEYS.stepDetail, STEP_DETAIL_SPEC);
}

export function saveStepDetailPreset(preset: StepDetailPreset): boolean {
  return writeAppStorage(APP_STORAGE_KEYS.stepDetail, preset, 1).ok;
}

export function stepCacheVersionForPreset(preset: StepDetailPreset): string {
  return `fast-step-v2/${preset}`;
}

export function resolveStepTessellation(
  byteLength: number,
  preset: StepDetailPreset = 'balanced',
): StepTessellationParams {
  const bytes = Number.isFinite(byteLength) && byteLength > 0 ? byteLength : 0;
  if (preset === 'ultra') {
    return {
      linearUnit: 'millimeter',
      linearDeflectionType: 'absolute_value',
      linearDeflection: 0.02,
      angularDeflection: 0.5,
    };
  }
  if (preset === 'high') {
    if (bytes < 512 * 1024) {
      return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.0025, angularDeflection: 0.45 };
    }
    if (bytes < 3 * 1024 * 1024) {
      return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.005, angularDeflection: 0.55 };
    }
    return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.009, angularDeflection: 0.65 };
  }
  if (preset === 'fast') {
    if (bytes < 512 * 1024) {
      return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.01, angularDeflection: 0.7 };
    }
    if (bytes < 4 * 1024 * 1024) {
      return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.018, angularDeflection: 0.8 };
    }
    return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.03, angularDeflection: 0.9 };
  }
  // balanced (default)
  if (bytes < 250 * 1024) {
    return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.004, angularDeflection: 0.55 };
  }
  if (bytes < 2 * 1024 * 1024) {
    return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.008, angularDeflection: 0.65 };
  }
  if (bytes < 8 * 1024 * 1024) {
    return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.015, angularDeflection: 0.75 };
  }
  return { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.025, angularDeflection: 0.85 };
}

/**
 * Reads a STEP file via occt-import-js, groups triangles by face color, converts
 * ECAD Z-up mm -> Three.js Y-up m: (x, y, z) mm -> (x, z, -y) m, and allocates
 * typed arrays once at exact final size (no JS Array.push or Float32Array.from).
 */
export function readStepOptimized(
  occt: OcctLike,
  data: Uint8Array,
  params: StepTessellationParams,
): StepMeshData[] {
  const result = occt.ReadStepFile(data, params);
  if (!result || !result.success) {
    throw new Error('Not a readable STEP file');
  }

  interface GroupPart {
    mesh: OcctMeshLike;
    first: number;
    last: number;
  }
  interface ColorGroup {
    color: [number, number, number] | null;
    parts: GroupPart[];
  }

  const groups = new Map<string, ColorGroup>();
  const add = (
    color: ArrayLike<number> | null | undefined,
    mesh: OcctMeshLike,
    first: number,
    last: number,
  ) => {
    if (last < first) return;
    const rgb: [number, number, number] | null =
      color && color.length >= 3 ? [Number(color[0]), Number(color[1]), Number(color[2])] : null;
    const key = rgb ? `${rgb[0].toFixed(4)},${rgb[1].toFixed(4)},${rgb[2].toFixed(4)}` : 'none';
    let group = groups.get(key);
    if (!group) {
      group = { color: rgb, parts: [] };
      groups.set(key, group);
    }
    group.parts.push({ mesh, first, last });
  };

  for (const mesh of result.meshes) {
    const triCount = Math.floor(mesh.index.array.length / 3);
    if (triCount <= 0) continue;
    const faces = mesh.brep_faces ?? [];
    if (!faces.length) {
      add(mesh.color, mesh, 0, triCount - 1);
      continue;
    }
    for (const face of faces) {
      const first = Math.max(0, face.first);
      const last = Math.min(triCount - 1, face.last);
      add(face.color ?? mesh.color, mesh, first, last);
    }
  }

  const output: StepMeshData[] = [];
  for (const { color, parts } of groups.values()) {
    let totalTriangles = 0;
    for (const { first, last } of parts) {
      totalTriangles += last - first + 1;
    }
    if (totalTriangles <= 0) continue;

    const index = new Uint32Array(totalTriangles * 3);
    const remaps = new Map<OcctMeshLike, Int32Array>();
    let vertexCount = 0;
    let hasAllNormals = true;
    let at = 0;

    // Pass 1: assign compacted vertex indices once and populate final index buffer.
    for (const { mesh, first, last } of parts) {
      const srcPos = mesh.attributes.position.array;
      const srcIdx = mesh.index.array;
      if (!mesh.attributes.normal?.array) {
        hasAllNormals = false;
      }
      let remap = remaps.get(mesh);
      if (!remap) {
        remap = new Int32Array(Math.floor(srcPos.length / 3)).fill(-1);
        remaps.set(mesh, remap);
      }
      for (let t = first; t <= last; t++) {
        const base = t * 3;
        for (let k = 0; k < 3; k++) {
          const v = srcIdx[base + k] as number;
          let mapped = remap[v] as number;
          if (mapped < 0) {
            mapped = vertexCount++;
            remap[v] = mapped;
          }
          index[at++] = mapped;
        }
      }
    }

    if (vertexCount <= 0) continue;

    // Pass 2: allocate typed arrays once at exact final size and write positions/normals/bounds.
    const positions = new Float32Array(vertexCount * 3);
    const normals = hasAllNormals ? new Float32Array(vertexCount * 3) : new Float32Array(0);
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    for (const [mesh, remap] of remaps) {
      const srcPos = mesh.attributes.position.array;
      const srcNorm = hasAllNormals ? mesh.attributes.normal!.array : null;
      const srcVertCount = remap.length;
      for (let v = 0; v < srcVertCount; v++) {
        const mapped = remap[v] as number;
        if (mapped < 0) continue;
        const s = v * 3;
        const d = mapped * 3;
        const x = (srcPos[s] as number) * 1e-3;
        const y = (srcPos[s + 2] as number) * 1e-3;
        const z = -(srcPos[s + 1] as number) * 1e-3;
        positions[d] = x;
        positions[d + 1] = y;
        positions[d + 2] = z;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
        if (srcNorm) {
          normals[d] = srcNorm[s] as number;
          normals[d + 1] = srcNorm[s + 2] as number;
          normals[d + 2] = -(srcNorm[s + 1] as number);
        }
      }
    }

    output.push({
      color,
      positions,
      normals,
      index,
      bounds: [minX, minY, minZ, maxX, maxY, maxZ],
    });
  }

  return output;
}
