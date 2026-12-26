import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCachedConformanceReport, getCachedConnectivityMemo } from '../core/analysisCache';
import { createGeometryIndexFromData, exportGeometryIndexData, type GeometryBox } from '../core/geometryIndex';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { saveAnnotationsToStorage, type ReviewAnnotation } from '../plugins/annotations/annotationSchema';
import { saveAssemblyState } from '../plugins/assembly/assemblyStorage';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('storage quota error handling', () => {
  it('saveAnnotationsToStorage and saveAssemblyState return false on QuotaExceededError', () => {
    const quotaStorage = {
      getItem: () => null,
      setItem: () => {
        const err = new Error('Storage quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };
    vi.stubGlobal('window', { localStorage: quotaStorage });
    vi.stubGlobal('localStorage', quotaStorage);

    const ann: ReviewAnnotation = {
      id: 'a1',
      targetId: 'U1',
      targetLabel: 'U1',
      title: 'Check clearance',
      note: 'Too close',
      category: 'DFA',
      severity: 'warning',
      status: 'open',
      anchor: 'top',
      createdAt: '2026-12-26T00:00:00Z',
    };

    expect(saveAnnotationsToStorage('sha-1', [ann])).toBe(false);
    expect(saveAssemblyState('sha-1', { U1: true })).toBe(false);
  });
});

describe('geometryIndex serialization round-trip', () => {
  it('preserves count, boxes, and board bounds across export and rehydration', () => {
    const u1Box: GeometryBox = { min: [0, 0, 0], max: [0.005, 0.001, 0.005], center: [0.0025, 0.0005, 0.0025] };
    const boardBox: GeometryBox = { min: [-0.05, -0.0016, -0.05], max: [0.05, 0.001, 0.05], center: [0, -0.0003, 0] };

    const original = createGeometryIndexFromData([['U1', u1Box]], boardBox);
    const exported = exportGeometryIndexData(original);
    const rehydrated = createGeometryIndexFromData(exported.boxes, exported.boardBounds);

    expect(rehydrated.count).toBe(1);
    expect(rehydrated.getBox('U1')).toEqual(u1Box);
    expect(rehydrated.getBox('missing')).toBeNull();
    expect(rehydrated.getBoardBounds()).toEqual(boardBox);
  });
});

describe('analysisCache memoization', () => {
  it('returns identical cached connectivity and conformance objects for unchanged inputs and recomputes on change', () => {
    const nets: NetSummary[] = [{ id: 'n1', name: 'GND', pinCount: 1 }];
    const pins: PinSummary[] = [{ id: 'p1', componentId: 'c1', refDes: 'U1', number: '1', name: 'GND', netId: 'n1', netName: 'GND' }];
    const bomRows: BomRow[] = [
      {
        id: 'c1',
        refDes: 'U1',
        partNumber: 'IC1',
        packageName: 'QFN-24',
        description: '',
        manufacturer: '',
        side: 'TOP',
        mount: 'SMT',
        populate: 'YES',
        pinCount: 1,
        attributes: {},
      },
    ];

    const c1 = getCachedConnectivityMemo({ boardKey: 'b1', nets, pins, bomRows, ipcGeometry: null, rawXml: null });
    const c2 = getCachedConnectivityMemo({ boardKey: 'b1', nets, pins, bomRows, ipcGeometry: null, rawXml: null });
    const c3 = getCachedConnectivityMemo({ boardKey: 'b2', nets, pins, bomRows, ipcGeometry: null, rawXml: null });
    expect(c1).not.toBeNull();
    expect(c2).toBe(c1);
    expect(c3).not.toBe(c1);

    const xmlA = '<IPC-2581><CadHeader units="MILLIMETER"/></IPC-2581>';
    const xmlB = '<IPC-2581><CadHeader units="INCH"/></IPC-2581>';
    const r1 = getCachedConformanceReport('b1', xmlA);
    const r2 = getCachedConformanceReport('b1', xmlA);
    const r3 = getCachedConformanceReport('b1', xmlB);
    expect(r1).not.toBeNull();
    expect(r2).toBe(r1);
    expect(r3).not.toBe(r1);
  });
});

describe('ipcStackupSanitizer regression', () => {
  it('repairs missing thickness values cleanly without throwing', () => {
    const xml =
      '<IPC-2581><CadHeader units="MILLIMETER"/>' +
      '<Ecad><CadData>' +
      '<Layer name="TOP" layerFunction="CONDUCTOR" side="TOP"/>' +
      '<Layer name="D1" layerFunction="DIELPREG" side="INTERNAL"/>' +
      '<Layer name="IN1" layerFunction="CONDUCTOR" side="INTERNAL"/>' +
      '<Layer name="CORE" layerFunction="DIELCORE" side="INTERNAL"/>' +
      '<Layer name="IN2" layerFunction="CONDUCTOR" side="INTERNAL"/>' +
      '<Layer name="D2" layerFunction="DIELPREG" side="INTERNAL"/>' +
      '<Layer name="BOT" layerFunction="CONDUCTOR" side="BOTTOM"/>' +
      '<Stackup overallThickness="1.6"><StackupGroup name="G">' +
      '<StackupLayer layerOrGroupRef="TOP" thickness="0.035" sequence="1"/>' +
      '<StackupLayer layerOrGroupRef="D1" sequence="2"/>' +
      '<StackupLayer layerOrGroupRef="IN1" thickness="0.035" sequence="3"/>' +
      '<StackupLayer layerOrGroupRef="CORE" sequence="4"/>' +
      '<StackupLayer layerOrGroupRef="IN2" thickness="0.035" sequence="5"/>' +
      '<StackupLayer layerOrGroupRef="D2" sequence="6"/>' +
      '<StackupLayer layerOrGroupRef="BOT" thickness="0.035" sequence="7"/>' +
      '</StackupGroup></Stackup>' +
      '<Step name="board">' +
      '<LayerFeature layerRef="TOP"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>' +
      '<LayerFeature layerRef="IN1"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>' +
      '<LayerFeature layerRef="IN2"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>' +
      '<LayerFeature layerRef="BOT"><Set net="N1"><Pad><Location x="1" y="1"/></Pad></Set></LayerFeature>' +
      '</Step>' +
      '</CadData></Ecad></IPC-2581>';

    const result = sanitizeIpc2581Stackup(xml);
    expect(result.repaired).toBe(true);
    expect(result.xml).toMatch(/layerOrGroupRef="CORE"[^>]*thickness="/);
  });
});
