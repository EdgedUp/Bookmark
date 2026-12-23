import { describe, expect, it } from 'vitest';
import { buildGeometryIndexFromGlb, gltfToBoardMm, mmToMils } from '../core/geometryIndex';

function buildSyntheticBoardGlb(): ArrayBuffer {
  const enc = new TextEncoder();
  // Two vertices for feature 0 on layer/TOP, two vertices for component cmp/R1
  const layerPositions = new Float32Array([
    0.001, 0.0005, -0.002,
    0.003, 0.0006, -0.004,
  ]);
  const layerFids = new Uint32Array([0, 0]);
  const compPositions = new Float32Array([
    -0.0005, 0.0, -0.0005,
    0.0005, 0.0008, 0.0005,
  ]);

  const fSource = new Uint32Array([7]);
  const fPin = new Uint32Array([0]);
  const fComp = new Uint32Array([0]);

  const pinIdBytes = enc.encode('pin/R1.1');
  const pinIdOffsets = new Uint32Array([0, pinIdBytes.length]);
  const cmpIdBytes = enc.encode('cmp/R1');
  const cmpIdOffsets = new Uint32Array([0, cmpIdBytes.length]);
  const cmpNode = new Uint32Array([1]);

  const chunks: Uint8Array[] = [];
  const bufferViews: Array<{ buffer: number; byteOffset: number; byteLength: number }> = [];
  let offset = 0;
  const addView = (arr: ArrayBufferView): number => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) {
      chunks.push(new Uint8Array(pad));
      offset += pad;
    }
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const idx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength });
    chunks.push(bytes);
    offset += bytes.byteLength;
    return idx;
  };

  const bvLayerPos = addView(layerPositions);
  const bvLayerFid = addView(layerFids);
  const bvCompPos = addView(compPositions);
  const bvFSource = addView(fSource);
  const bvFPin = addView(fPin);
  const bvFComp = addView(fComp);
  const bvPinIds = addView(pinIdBytes);
  const bvPinOff = addView(pinIdOffsets);
  const bvCmpIds = addView(cmpIdBytes);
  const bvCmpOff = addView(cmpIdOffsets);
  const bvCmpNode = addView(cmpNode);

  const binBuf = new Uint8Array(offset);
  let writeCursor = 0;
  for (const c of chunks) {
    binBuf.set(c, writeCursor);
    writeCursor += c.byteLength;
  }

  const gltfJson = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { mesh: 0 },
      { mesh: 1, translation: [0.01, 0.001, -0.02] },
    ],
    meshes: [
      { primitives: [{ attributes: { POSITION: 0, _FEATURE_ID_0: 1 } }] },
      { primitives: [{ attributes: { POSITION: 2 } }] },
    ],
    buffers: [{ byteLength: binBuf.byteLength }],
    bufferViews,
    accessors: [
      { bufferView: bvLayerPos, componentType: 5126, count: 2, type: 'VEC3' },
      { bufferView: bvLayerFid, componentType: 5125, count: 2, type: 'SCALAR' },
      { bufferView: bvCompPos, componentType: 5126, count: 2, type: 'VEC3' },
    ],
    extensions: {
      BOARDUI_board: {
        profileVersion: '0.9',
        layers: [{ id: 'layer/TOP', node: 0, featureTable: 0 }],
        drills: [],
        tables: { pins: 1, components: 2 },
      },
      EXT_structural_metadata: {
        propertyTables: [
          {
            name: 'layer/TOP',
            class: 'feature',
            count: 1,
            properties: {
              source: { values: bvFSource },
              pin: { values: bvFPin },
              component: { values: bvFComp },
            },
          },
          {
            name: 'pins',
            class: 'pin',
            count: 1,
            properties: {
              id: { values: bvPinIds, stringOffsets: bvPinOff },
            },
          },
          {
            name: 'components',
            class: 'component',
            count: 1,
            properties: {
              id: { values: bvCmpIds, stringOffsets: bvCmpOff },
              node: { values: bvCmpNode },
            },
          },
        ],
      },
    },
  };

  const jsonRaw = enc.encode(JSON.stringify(gltfJson));
  const jsonPad = (4 - (jsonRaw.byteLength % 4)) % 4;
  const jsonChunkLen = jsonRaw.byteLength + jsonPad;
  const jsonChunk = new Uint8Array(jsonChunkLen);
  jsonChunk.set(jsonRaw);
  jsonChunk.fill(0x20, jsonRaw.byteLength);

  const binPad = (4 - (binBuf.byteLength % 4)) % 4;
  const binChunkLen = binBuf.byteLength + binPad;
  const binChunk = new Uint8Array(binChunkLen);
  binChunk.set(binBuf);

  const totalLen = 12 + 8 + jsonChunkLen + 8 + binChunkLen;
  const glb = new ArrayBuffer(totalLen);
  const view = new DataView(glb);
  view.setUint32(0, 0x46546c67, true); // glTF magic
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);
  view.setUint32(12, jsonChunkLen, true);
  view.setUint32(16, 0x4e4f534a, true); // JSON
  new Uint8Array(glb, 20, jsonChunkLen).set(jsonChunk);
  const binHeader = 20 + jsonChunkLen;
  view.setUint32(binHeader, binChunkLen, true);
  view.setUint32(binHeader + 4, 0x004e4942, true); // BIN
  new Uint8Array(glb, binHeader + 8, binChunkLen).set(binChunk);
  return glb;
}

describe('geometryIndex', () => {
  it('converts glTF Y-up meters to IPC-2581 board mm and mils', () => {
    const mm = gltfToBoardMm([0.012, 0.0016, -0.025]);
    expect(mm[0]).toBeCloseTo(12, 5);
    expect(mm[1]).toBeCloseTo(25, 5);
    expect(mm[2]).toBeCloseTo(1.6, 5);
    expect(mmToMils(25.4)).toBeCloseTo(1000, 4);
  });

  it('indexes feature, pin, layer, and translated component boxes from GLB', () => {
    const idx = buildGeometryIndexFromGlb(buildSyntheticBoardGlb());
    expect(idx.count).toBe(4);

    const feat = idx.getBox('feat/TOP/7');
    expect(feat).not.toBeNull();
    expect(feat!.center[0]).toBeCloseTo(0.002, 6);
    expect(feat!.center[2]).toBeCloseTo(-0.003, 6);

    const pin = idx.getBox('pin/R1.1');
    expect(pin).not.toBeNull();
    expect(pin!.min[0]).toBeCloseTo(0.001, 6);

    const cmp = idx.getBox('cmp/R1');
    expect(cmp).not.toBeNull();
    expect(cmp!.center[0]).toBeCloseTo(0.01, 6);
    expect(cmp!.center[1]).toBeCloseTo(0.0014, 6);
    expect(cmp!.center[2]).toBeCloseTo(-0.02, 6);

    const board = idx.getBoardBounds();
    expect(board).not.toBeNull();
    expect(board!.max[0]).toBeCloseTo(0.0105, 6);
  });
});
