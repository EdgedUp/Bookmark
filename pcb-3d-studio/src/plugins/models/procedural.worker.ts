import { MeshStandardMaterial } from 'three';
import {
  buildProceduralPackageGeometry,
  type PackageSpec,
  type ResolvedModelQuality,
} from './proceduralPackages';

export interface ProceduralWorkerRequest {
  id: number;
  spec: PackageSpec;
  quality: ResolvedModelQuality;
}

export interface SerializedProceduralPart {
  positions: Float32Array;
  normals: Float32Array;
  index?: Uint16Array | Uint32Array;
  material: {
    color: number;
    roughness: number;
    metalness: number;
    opacity: number;
    transparent: boolean;
  };
}

export interface ProceduralWorkerResponse {
  id: number;
  parts?: SerializedProceduralPart[];
  error?: string;
}

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<ProceduralWorkerRequest>) => void) | null;
  postMessage: (msg: ProceduralWorkerResponse, transfer?: Transferable[]) => void;
};

ctx.onmessage = (ev) => {
  const { id, spec, quality } = ev.data;
  try {
    const geom = buildProceduralPackageGeometry(spec, quality);
    const parts: SerializedProceduralPart[] = [];
    const transfer: Transferable[] = [];
    const seenBuffers = new Set<ArrayBufferLike>();

    for (const part of geom.parts) {
      const posAttr = part.geometry.getAttribute('position');
      const normAttr = part.geometry.getAttribute('normal');
      const idxAttr = part.geometry.getIndex();

      const positions = posAttr
        ? new Float32Array(posAttr.array as ArrayLike<number>)
        : new Float32Array(0);
      const normals = normAttr
        ? new Float32Array(normAttr.array as ArrayLike<number>)
        : new Float32Array(0);
      const index = idxAttr
        ? idxAttr.array instanceof Uint32Array
          ? new Uint32Array(idxAttr.array)
          : new Uint16Array(idxAttr.array as ArrayLike<number>)
        : undefined;

      if (!seenBuffers.has(positions.buffer)) {
        seenBuffers.add(positions.buffer);
        transfer.push(positions.buffer);
      }
      if (!seenBuffers.has(normals.buffer)) {
        seenBuffers.add(normals.buffer);
        transfer.push(normals.buffer);
      }
      if (index && !seenBuffers.has(index.buffer)) {
        seenBuffers.add(index.buffer);
        transfer.push(index.buffer);
      }

      const mat = part.material as MeshStandardMaterial;
      parts.push({
        positions,
        normals,
        ...(index ? { index } : {}),
        material: {
          color: mat.color ? mat.color.getHex() : 0x94a3b8,
          roughness: typeof mat.roughness === 'number' ? mat.roughness : 0.5,
          metalness: typeof mat.metalness === 'number' ? mat.metalness : 0.1,
          opacity: typeof mat.opacity === 'number' ? mat.opacity : 1,
          transparent: Boolean(mat.transparent),
        },
      });
      part.geometry.dispose();
      mat.dispose?.();
    }

    ctx.postMessage({ id, parts }, transfer);
  } catch (err) {
    ctx.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
