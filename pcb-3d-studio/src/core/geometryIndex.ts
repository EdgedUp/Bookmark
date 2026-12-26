export type Vec3 = readonly [number, number, number];

export interface GeometryBox {
  min: [number, number, number];
  max: [number, number, number];
  center: [number, number, number];
}

export interface GeometryIndex {
  getBox(id: string): GeometryBox | null;
  getBoardBounds(): GeometryBox | null;
  readonly count: number;
}

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const NONE_UINT32 = 0xffffffff;

interface GltfBufferView {
  buffer?: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
}

interface GltfPrimitive {
  attributes?: Record<string, number>;
}

interface GltfMesh {
  primitives?: GltfPrimitive[];
}

interface GltfNode {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

interface GltfBoardLayer {
  id: string;
  node: number;
  featureTable?: number;
}

interface GltfBoardExt {
  layers?: GltfBoardLayer[];
  drills?: GltfBoardLayer[];
  tables?: {
    components?: number;
    pins?: number;
    instances?: number;
  };
}

interface StructSchemaClassProp {
  type: string;
  componentType?: string;
  noData?: unknown;
}

interface StructPropertyTable {
  name?: string;
  class: string;
  count: number;
  properties?: Record<string, { values: number; stringOffsets?: number; stringOffsetType?: string }>;
}

interface StructMetadataExt {
  schema?: {
    classes?: Record<string, { properties?: Record<string, StructSchemaClassProp> }>;
  };
  propertyTables?: StructPropertyTable[];
}

interface GltfJson {
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: GltfNode[];
  meshes?: GltfMesh[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  extensions?: {
    BOARDUI_board?: GltfBoardExt;
    EXT_structural_metadata?: StructMetadataExt;
  };
}

type Mat4 = Float64Array;

/** Convert boardui glTF Y-up meters into IPC-2581 board axes in millimetres. */
export function gltfToBoardMm(pt: Vec3): [number, number, number] {
  return [pt[0] * 1000, -pt[2] * 1000, pt[1] * 1000];
}

export function mmToMils(mm: number): number {
  return mm / 0.0254;
}

function emptyBox(): GeometryBox {
  return {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
    center: [0, 0, 0],
  };
}

function isNonEmpty(box: GeometryBox): boolean {
  return box.min[0] <= box.max[0] && box.min[1] <= box.max[1] && box.min[2] <= box.max[2];
}

function expandPoint(box: GeometryBox, x: number, y: number, z: number): void {
  if (x < box.min[0]) box.min[0] = x;
  if (y < box.min[1]) box.min[1] = y;
  if (z < box.min[2]) box.min[2] = z;
  if (x > box.max[0]) box.max[0] = x;
  if (y > box.max[1]) box.max[1] = y;
  if (z > box.max[2]) box.max[2] = z;
}

function unionInto(target: GeometryBox, source: GeometryBox): void {
  if (!isNonEmpty(source)) return;
  expandPoint(target, source.min[0], source.min[1], source.min[2]);
  expandPoint(target, source.max[0], source.max[1], source.max[2]);
}

function finalizeBox(box: GeometryBox): GeometryBox | null {
  if (!isNonEmpty(box)) return null;
  return {
    min: [box.min[0], box.min[1], box.min[2]],
    max: [box.max[0], box.max[1], box.max[2]],
    center: [
      (box.min[0] + box.max[0]) / 2,
      (box.min[1] + box.max[1]) / 2,
      (box.min[2] + box.max[2]) / 2,
    ],
  };
}

function identityMat4(): Mat4 {
  const m = new Float64Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function multiplyMat4(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function nodeLocalMat4(node: GltfNode): Mat4 {
  if (node.matrix && node.matrix.length === 16) {
    return Float64Array.from(node.matrix);
  }
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];

  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;

  const m = new Float64Array(16);
  m[0] = (1 - (yy + zz)) * sx;
  m[1] = (xy + wz) * sx;
  m[2] = (xz - wy) * sx;
  m[3] = 0;

  m[4] = (xy - wz) * sy;
  m[5] = (1 - (xx + zz)) * sy;
  m[6] = (yz + wx) * sy;
  m[7] = 0;

  m[8] = (xz + wy) * sz;
  m[9] = (yz - wx) * sz;
  m[10] = (1 - (xx + yy)) * sz;
  m[11] = 0;

  m[12] = tx;
  m[13] = ty;
  m[14] = tz;
  m[15] = 1;
  return m;
}

function computeWorldMatrices(json: GltfJson): Mat4[] {
  const nodes = json.nodes ?? [];
  const worlds: Mat4[] = new Array(nodes.length);
  const visited = new Uint8Array(nodes.length);

  const visit = (index: number, parent: Mat4) => {
    const node = nodes[index];
    if (!node || visited[index]) return;
    visited[index] = 1;
    const world = multiplyMat4(parent, nodeLocalMat4(node));
    worlds[index] = world;
    for (const child of node.children ?? []) {
      visit(child, world);
    }
  };

  const sceneRoots = json.scenes?.[json.scene ?? 0]?.nodes;
  if (sceneRoots && sceneRoots.length > 0) {
    const id = identityMat4();
    for (const r of sceneRoots) visit(r, id);
  }
  const id = identityMat4();
  for (let i = 0; i < nodes.length; i++) {
    if (!visited[i]) visit(i, id);
  }
  return worlds;
}

function componentSize(componentType: number): number {
  switch (componentType) {
    case 5120:
    case 5121:
      return 1;
    case 5122:
    case 5123:
      return 2;
    case 5125:
    case 5126:
      return 4;
    default:
      return 4;
  }
}

function readScalarAt(view: DataView, byteOffset: number, componentType: number): number {
  switch (componentType) {
    case 5120:
      return view.getInt8(byteOffset);
    case 5121:
      return view.getUint8(byteOffset);
    case 5122:
      return view.getInt16(byteOffset, true);
    case 5123:
      return view.getUint16(byteOffset, true);
    case 5125:
      return view.getUint32(byteOffset, true);
    case 5126:
      return view.getFloat32(byteOffset, true);
    default:
      return 0;
  }
}

function readUintColumn(
  bin: ArrayBuffer,
  binOffset: number,
  bufferViews: GltfBufferView[],
  table: StructPropertyTable | undefined,
  propName: string,
): Uint32Array | null {
  const prop = table?.properties?.[propName];
  if (!prop || !table) return null;
  const bv = bufferViews[prop.values];
  if (!bv) return null;
  const offset = binOffset + (bv.byteOffset ?? 0);
  const view = new DataView(bin, offset, bv.byteLength);
  const out = new Uint32Array(table.count);
  for (let i = 0; i < table.count; i++) {
    out[i] = view.getUint32(i * 4, true);
  }
  return out;
}

function readStringColumn(
  bin: ArrayBuffer,
  binOffset: number,
  bufferViews: GltfBufferView[],
  table: StructPropertyTable | undefined,
  propName: string,
): string[] | null {
  const prop = table?.properties?.[propName];
  if (!prop || !table || prop.stringOffsets === undefined) return null;
  const dataBv = bufferViews[prop.values];
  const offBv = bufferViews[prop.stringOffsets];
  if (!dataBv || !offBv) return null;
  const bytes = new Uint8Array(bin, binOffset + (dataBv.byteOffset ?? 0), dataBv.byteLength);
  const offView = new DataView(bin, binOffset + (offBv.byteOffset ?? 0), offBv.byteLength);
  const offType = prop.stringOffsetType ?? 'UINT32';
  const readOff = (i: number): number => {
    if (offType === 'UINT16') return offView.getUint16(i * 2, true);
    if (offType === 'UINT8') return offView.getUint8(i);
    return offView.getUint32(i * 4, true);
  };
  const decoder = new TextDecoder();
  const out: string[] = new Array(table.count);
  for (let i = 0; i < table.count; i++) {
    out[i] = decoder.decode(bytes.subarray(readOff(i), readOff(i + 1)));
  }
  return out;
}

function featureIdString(layerId: string, source: number, instanceId: string | null): string {
  const scope = instanceId ? `${instanceId.slice('inst/'.length)}/` : '';
  return `feat/${scope}${layerId.slice('layer/'.length)}/${source}`;
}

function collectNodeIndices(
  nodes: GltfNode[],
  rootIndex: number,
  out: number[] = [],
  seen: Set<number> = new Set(),
): number[] {
  if (seen.has(rootIndex)) return out;
  const node = nodes[rootIndex];
  if (!node) return out;
  seen.add(rootIndex);
  out.push(rootIndex);
  for (const child of node.children ?? []) {
    collectNodeIndices(nodes, child, out, seen);
  }
  return out;
}

/**
 * Pure-TS GLB parser that indexes world-space bounding boxes (glTF meters) for
 * features, pins, components, and layers without requiring a WebGL context.
 */
export function buildGeometryIndexFromGlb(glb: ArrayBuffer): GeometryIndex {
  const emptyResult: GeometryIndex = {
    getBox: () => null,
    getBoardBounds: () => null,
    count: 0,
  };
  if (glb.byteLength < 20) return emptyResult;
  const header = new DataView(glb);
  if (header.getUint32(0, true) !== GLB_MAGIC) return emptyResult;

  let offset = 12;
  let jsonBytes: Uint8Array | null = null;
  let binOffset = -1;
  let binLength = 0;
  while (offset + 8 <= glb.byteLength) {
    const chunkLen = header.getUint32(offset, true);
    const chunkType = header.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = Math.min(start + chunkLen, glb.byteLength);
    if (chunkType === CHUNK_JSON) {
      jsonBytes = new Uint8Array(glb, start, end - start);
    } else if (chunkType === CHUNK_BIN) {
      binOffset = start;
      binLength = end - start;
    }
    offset = start + chunkLen;
  }
  if (!jsonBytes || binOffset < 0) return emptyResult;

  const json = JSON.parse(new TextDecoder().decode(jsonBytes)) as GltfJson;
  const board = json.extensions?.BOARDUI_board;
  const metadata = json.extensions?.EXT_structural_metadata;
  if (!board || !metadata) return emptyResult;

  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const accessors = json.accessors ?? [];
  const bufferViews = json.bufferViews ?? [];
  const tables = metadata.propertyTables ?? [];
  const worlds = computeWorldMatrices(json);
  const binView = new DataView(glb, binOffset, binLength);

  const compTable = board.tables?.components !== undefined ? tables[board.tables.components] : undefined;
  const pinTable = board.tables?.pins !== undefined ? tables[board.tables.pins] : undefined;
  const instTable = board.tables?.instances !== undefined ? tables[board.tables.instances] : undefined;

  const compIds = readStringColumn(glb, binOffset, bufferViews, compTable, 'id') ?? [];
  const compNodes = readUintColumn(glb, binOffset, bufferViews, compTable, 'node');
  const pinIds = readStringColumn(glb, binOffset, bufferViews, pinTable, 'id') ?? [];
  const instIds = readStringColumn(glb, binOffset, bufferViews, instTable, 'id') ?? [];

  const boxes = new Map<string, GeometryBox>();
  const ensureBox = (id: string): GeometryBox => {
    let b = boxes.get(id);
    if (!b) {
      b = emptyBox();
      boxes.set(id, b);
    }
    return b;
  };

  const boardBounds = emptyBox();
  const componentFallbackBoxes = new Map<number, GeometryBox>();

  const allLayers: GltfBoardLayer[] = [...(board.layers ?? []), ...(board.drills ?? [])];
  for (const layer of allLayers) {
    const fTable = layer.featureTable !== undefined ? tables[layer.featureTable] : undefined;
    const sources = readUintColumn(glb, binOffset, bufferViews, fTable, 'source');
    const fPins = readUintColumn(glb, binOffset, bufferViews, fTable, 'pin');
    const fComps = readUintColumn(glb, binOffset, bufferViews, fTable, 'component');
    const fInsts = readUintColumn(glb, binOffset, bufferViews, fTable, 'instance');

    const layerBox = emptyBox();
    const layerNodes = collectNodeIndices(nodes, layer.node);
    const localFeatureBoxes = new Map<number, GeometryBox>();

    for (const ni of layerNodes) {
      const node = nodes[ni];
      if (node.mesh === undefined) continue;
      const mesh = meshes[node.mesh];
      if (!mesh) continue;
      const m = worlds[ni];
      for (const prim of mesh.primitives ?? []) {
        const posIdx = prim.attributes?.POSITION;
        if (posIdx === undefined) continue;
        const posAcc = accessors[posIdx];
        if (!posAcc || posAcc.bufferView === undefined) continue;
        const posBv = bufferViews[posAcc.bufferView];
        if (!posBv) continue;
        const posStride = posBv.byteStride ?? 12;
        const posBase = (posBv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);

        const fidIdx = prim.attributes?._FEATURE_ID_0;
        const fidAcc = fidIdx !== undefined ? accessors[fidIdx] : undefined;
        const fidBv = fidAcc?.bufferView !== undefined ? bufferViews[fidAcc.bufferView] : undefined;
        const fidStride = fidBv?.byteStride ?? (fidAcc ? componentSize(fidAcc.componentType) : 0);
        const fidBase = fidBv ? (fidBv.byteOffset ?? 0) + (fidAcc?.byteOffset ?? 0) : 0;

        for (let k = 0; k < posAcc.count; k++) {
          const pOff = posBase + k * posStride;
          const lx = binView.getFloat32(pOff, true);
          const ly = binView.getFloat32(pOff + 4, true);
          const lz = binView.getFloat32(pOff + 8, true);

          const wx = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
          const wy = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
          const wz = m[2] * lx + m[6] * ly + m[10] * lz + m[14];

          expandPoint(layerBox, wx, wy, wz);
          expandPoint(boardBounds, wx, wy, wz);

          if (fidAcc && fidBv) {
            const row = Math.round(readScalarAt(binView, fidBase + k * fidStride, fidAcc.componentType));
            let fb = localFeatureBoxes.get(row);
            if (!fb) {
              fb = emptyBox();
              localFeatureBoxes.set(row, fb);
            }
            expandPoint(fb, wx, wy, wz);
          }
        }
      }
    }

    if (isNonEmpty(layerBox)) {
      boxes.set(layer.id, layerBox);
    }

    if (fTable) {
      for (const [row, fb] of localFeatureBoxes) {
        if (!isNonEmpty(fb) || row >= fTable.count) continue;
        const source = sources ? sources[row] : row;
        const instRow = fInsts ? fInsts[row] : NONE_UINT32;
        const instId = instRow !== NONE_UINT32 && instRow < instIds.length ? instIds[instRow] : null;
        unionInto(ensureBox(featureIdString(layer.id, source, instId)), fb);

        const pinRow = fPins ? fPins[row] : NONE_UINT32;
        if (pinRow !== NONE_UINT32 && pinRow < pinIds.length) {
          unionInto(ensureBox(pinIds[pinRow]), fb);
        }

        const compRow = fComps ? fComps[row] : NONE_UINT32;
        if (compRow !== NONE_UINT32) {
          let cb = componentFallbackBoxes.get(compRow);
          if (!cb) {
            cb = emptyBox();
            componentFallbackBoxes.set(compRow, cb);
          }
          unionInto(cb, fb);
        }
      }
    }
  }

  for (let c = 0; c < compIds.length; c++) {
    const cid = compIds[c];
    const rootNodeIdx = compNodes ? compNodes[c] : undefined;
    const compBox = emptyBox();
    if (rootNodeIdx !== undefined && rootNodeIdx < nodes.length) {
      const cNodes = collectNodeIndices(nodes, rootNodeIdx);
      for (const ni of cNodes) {
        const node = nodes[ni];
        if (node.mesh === undefined) continue;
        const mesh = meshes[node.mesh];
        if (!mesh) continue;
        const m = worlds[ni];
        for (const prim of mesh.primitives ?? []) {
          const posIdx = prim.attributes?.POSITION;
          if (posIdx === undefined) continue;
          const posAcc = accessors[posIdx];
          if (!posAcc || posAcc.bufferView === undefined) continue;
          const posBv = bufferViews[posAcc.bufferView];
          if (!posBv) continue;
          const posStride = posBv.byteStride ?? 12;
          const posBase = (posBv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
          for (let k = 0; k < posAcc.count; k++) {
            const pOff = posBase + k * posStride;
            const lx = binView.getFloat32(pOff, true);
            const ly = binView.getFloat32(pOff + 4, true);
            const lz = binView.getFloat32(pOff + 8, true);
            const wx = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
            const wy = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
            const wz = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
            expandPoint(compBox, wx, wy, wz);
            expandPoint(boardBounds, wx, wy, wz);
          }
        }
      }
    }
    if (isNonEmpty(compBox)) {
      boxes.set(cid, compBox);
    } else {
      const fallback = componentFallbackBoxes.get(c);
      if (fallback && isNonEmpty(fallback)) {
        boxes.set(cid, fallback);
      }
    }
  }

  const finalized = new Map<string, GeometryBox>();
  for (const [id, b] of boxes) {
    const f = finalizeBox(b);
    if (f) finalized.set(id, f);
  }
  const finalizedBoard = finalizeBox(boardBounds);

  return createGeometryIndexFromData(finalized, finalizedBoard);
}

export interface SerializedGeometryIndexData {
  boxes: Array<[string, GeometryBox]>;
  boardBounds: GeometryBox | null;
}

const geometryIndexRawData = new WeakMap<GeometryIndex, SerializedGeometryIndexData>();

export function createGeometryIndexFromData(
  boxes: Iterable<[string, GeometryBox]>,
  boardBounds: GeometryBox | null,
): GeometryIndex {
  const map = boxes instanceof Map ? boxes : new Map<string, GeometryBox>(boxes);
  const index: GeometryIndex = {
    getBox: (id: string) => map.get(id) ?? null,
    getBoardBounds: () => boardBounds,
    count: map.size,
  };
  geometryIndexRawData.set(index, {
    get boxes() {
      return [...map.entries()];
    },
    boardBounds,
  });
  return index;
}

export function exportGeometryIndexData(index: GeometryIndex): SerializedGeometryIndexData {
  const raw = geometryIndexRawData.get(index);
  if (raw) {
    return {
      boxes: raw.boxes,
      boardBounds: raw.boardBounds,
    };
  }
  return { boxes: [], boardBounds: index.getBoardBounds() };
}
