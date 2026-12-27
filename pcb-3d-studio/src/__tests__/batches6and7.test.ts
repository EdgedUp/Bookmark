import { describe, expect, it } from 'vitest';
import { analyzeIpc2581Conformance } from '../core/conformance';
import { buildCopperGraph, countCopperIslands, shortestCopperPath } from '../core/copperGraph';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { buildPowerDag } from '../plugins/connectivity/powerDag';
import { computeProcrustesRobust2D } from '../plugins/diff/procrustes';
import { evaluatePointPourClearance } from '../plugins/drc/pourDrc';
import { readBoardStorageJson, writeBoardStorageJson } from '../utils/boardStorage';

function buildSyntheticXpedition28LayerXml(): string {
  const layerNames: string[] = [];
  const layerDefs: string[] = [];
  const stackupLayers: string[] = [];
  const specs: string[] = [
    '<Spec name="Cu_1oz"><Conductor type="CONDUCTOR"/></Spec>',
    '<Spec name="FR4_Core"><Dielectric type="CORE"/></Spec>',
  ];

  // 28 layers: 14 copper + 14 alternating featureless dielectrics, INCH units with mil copper (1.4 mil = 0.0014 in)
  let seq = 1;
  for (let i = 1; i <= 14; i++) {
    const cuName = i === 1 ? 'TOP' : i === 14 ? 'BOT' : `L${i}_CU`;
    layerNames.push(cuName);
    const side = i === 1 ? 'TOP' : i === 14 ? 'BOTTOM' : 'INTERNAL';
    layerDefs.push(`<Layer name="${cuName}" layerFunction="CONDUCTOR" side="${side}"/>`);
    stackupLayers.push(`<StackupLayer layerOrGroupRef="${cuName}" specRef="Cu_1oz" thickness="0.0014" sequence="${seq++}"/>`);
    if (i < 14) {
      const dielName = `DIEL_${i}`;
      layerDefs.push(`<Layer name="${dielName}" layerFunction="DIELCORE" side="INTERNAL"/>`);
      stackupLayers.push(`<StackupLayer layerOrGroupRef="${dielName}" specRef="FR4_Core" thickness="0.006" sequence="${seq++}"/>`);
    }
  }
  // 28th layer: drill layer with Pad-only hits (32 NPTH + 8 plated VIA)
  layerDefs.push('<Layer name="DRILL_THRU" layerFunction="DRILL" side="ALL"><Span fromLayer="TOP" toLayer="BOT"/></Layer>');
  stackupLayers.push(`<StackupLayer layerOrGroupRef="MASK_TOP" materialType="SOLDERMASK" thickness="0.001" sequence="${seq++}"/>`);

  const padHits: string[] = [];
  for (let i = 0; i < 32; i++) {
    const x = (0.5 + (i % 8) * 0.25).toFixed(3);
    const y = (0.5 + Math.floor(i / 8) * 0.25).toFixed(3);
    padHits.push(
      `<Set name="npth_${i}"><NonstandardAttribute name=".drill" value="non_plated"/><Features><Pad><Location x="${x}" y="${y}"/><StandardPrimitiveRef id="P_NPTH"/></Pad></Features></Set>`,
    );
  }
  for (let i = 0; i < 8; i++) {
    const x = (3.0 + i * 0.1).toFixed(3);
    padHits.push(
      `<Set net="GND"><NonstandardAttribute name=".drill" value="via"/><Features><Pad><Location x="${x}" y="1.0"/><StandardPrimitiveRef id="P_VIA"/></Pad></Features></Set>`,
    );
  }

  return `<IPC-2581 revision="B">
  <Content roleRef="Owner">
    <FunctionMode mode="ASSEMBLY" level="3"/>
    <StepRef name="PCB"/>
    <LayerRef name="TOP"/>
    <DictionaryStandard units="INCH">
      <EntryStandard id="P_NPTH"><Circle diameter="0.125"/></EntryStandard>
      <EntryStandard id="P_VIA"><Circle diameter="0.020"/></EntryStandard>
    </DictionaryStandard>
  </Content>
  <Ecad name="Xpedition">
    <CadHeader units="INCH"/>
    <CadData>
      ${layerDefs.join('\n      ')}
      <Stackup overallThickness="0.100">
        ${stackupLayers.join('\n        ')}
      </Stackup>
      <Step name="PCB">
        <Profile>
          <Polygon>
            <PolyBegin x="0" y="0"/>
            <PolyStepSegment x="5" y="0"/>
            <PolyStepSegment x="5" y="3"/>
            <PolyStepSegment x="0" y="3"/>
            <PolyStepSegment x="0" y="0"/>
          </Polygon>
        </Profile>
        <LayerFeature layerRef="TOP">
          <Set net="3V3">
            <Features>
              <Line startX="0.5" startY="0.5" endX="2.5" endY="0.5"><LineDesc lineEnd="ROUND" lineWidth="0.01"/></Line>
            </Features>
          </Set>
        </LayerFeature>
        <LayerFeature layerRef="DRILL_THRU">
          ${padHits.join('\n          ')}
        </LayerFeature>
      </Step>
    </CadData>
  </Ecad>
</IPC-2581>`;
}

describe('Batch 6 — Engineering core upgrades', () => {
  it('copperGraph bridges multi-layer segments via span vias and stays fast at GND scale', () => {
    const g = buildCopperGraph(
      'GND',
      [
        { layerName: 'TOP', net: 'GND', x1: 0, y1: 0, x2: 5, y2: 0, widthMm: 0.2 },
        { layerName: 'BOT', net: 'GND', x1: 5, y1: 0, x2: 10, y2: 0, widthMm: 0.5 },
      ],
      0.035,
      [{ x: 5, y: 0, net: 'GND', layers: ['TOP', 'BOT'] }],
    );
    expect(countCopperIslands(g)).toBe(1);
    const n0 = g.nodeCoords.findIndex((p) => p.layerName === 'TOP' && Math.abs(p.x) < 0.01);
    const n1 = g.nodeCoords.findIndex((p) => p.layerName === 'BOT' && Math.abs(p.x - 10) < 0.01);
    const path = shortestCopperPath(g, n0, n1, 0.035, 'resistance');
    expect(path.connected).toBe(true);
    expect(path.lengthMm).toBeCloseTo(10.2, 3);

    // Spatial-hash GND-scale perf check (200 segments)
    const dense = Array.from({ length: 200 }, (_, i) => ({
      layerName: 'GND_2',
      net: 'GND',
      x1: (i % 20) * 1.5,
      y1: Math.floor(i / 20) * 1.5,
      x2: (i % 20) * 1.5 + 1.5,
      y2: Math.floor(i / 20) * 1.5,
      widthMm: 0.25,
    }));
    const t0 = performance.now();
    buildCopperGraph('GND', dense);
    expect(performance.now() - t0).toBeLessThan(150);
  });

  it('powerDag enforces strict acyclic depth ordering and directionEvidence', () => {
    const dag = buildPowerDag(
      {
        nets: [
          { id: 'r', name: '12V', netClass: 'power', componentIds: ['f1', 'f2'] },
          { id: 'a', name: '5VA', netClass: 'power', componentIds: ['f1', 'bridge'] },
          { id: 'b', name: '5VB', netClass: 'power', componentIds: ['f2', 'bridge'] },
        ],
        components: [
          { id: 'f1', refDes: 'F1', pinIds: ['1', '2'] },
          { id: 'f2', refDes: 'F2', pinIds: ['3', '4'] },
          { id: 'bridge', refDes: 'FB1', pinIds: ['5', '6'] },
        ],
        pins: [
          { id: '1', componentId: 'f1', netId: 'r' },
          { id: '2', componentId: 'f1', netId: 'a' },
          { id: '3', componentId: 'f2', netId: 'r' },
          { id: '4', componentId: 'f2', netId: 'b' },
          { id: '5', componentId: 'bridge', netId: 'a' },
          { id: '6', componentId: 'bridge', netId: 'b' },
        ],
      } as unknown as Parameters<typeof buildPowerDag>[0],
      ['r'],
    );
    // No same-depth edge between 5VA and 5VB (strict acyclic DAG)
    expect(dag.edges.some((e) => (e.fromNetId === 'a' && e.toNetId === 'b') || (e.fromNetId === 'b' && e.toNetId === 'a'))).toBe(false);
    expect(dag.edges.every((e) => e.directionEvidence === 'root-source')).toBe(true);
  });

  it('computeProcrustesRobust2D rejects shifted outlier points cleanly', () => {
    const fit = computeProcrustesRobust2D([
      { ax: 0, ay: 0, bx: 10, by: 20 },
      { ax: 10, ay: 0, bx: 10, by: 30 },
      { ax: 0, ay: 10, bx: 0, by: 20 },
      { ax: 5, ay: 5, bx: 99, by: 99 }, // gross outlier
    ], 0.5);
    expect(fit.outliersRejected).toBe(1);
    expect(fit.rmsResidualMm).toBeLessThan(1e-6);
    expect(fit.thetaRad).toBeCloseTo(Math.PI / 2, 6);
  });

  it('evaluatePointPourClearance reports explicit zone', () => {
    const pour = {
      outer: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }],
      holes: [[{ x: 4, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 6 }, { x: 4, y: 6 }]],
    };
    expect(evaluatePointPourClearance(1, 1, 0.2, pour).zone).toBe('inside-copper');
    expect(evaluatePointPourClearance(5, 5, 0.2, pour).zone).toBe('outside-or-hole');
  });
});

describe('Batch 7 — Synthetic Xpedition 28-layer corpus gate & same-name isolation', () => {
  it('runs synthetic INCH/mil/Pad-drill 28-layer Xpedition board through compat → sanitize → parse → conformance', () => {
    const raw = buildSyntheticXpedition28LayerXml();
    const compat = normalizeIpc2581Compatibility(raw);
    expect(compat.drillPadsRewritten).toBe(40);
    expect(compat.drillNonPlated).toBe(32);
    expect(compat.drillPlated).toBe(8);

    const sanitized = sanitizeIpc2581Stackup(compat.xml);
    const stackup = parseIpc2581Stackup(sanitized.xml);
    const geom = parseIpc2581Geometry(sanitized.xml);
    const conf = analyzeIpc2581Conformance(sanitized.xml);

    expect(stackup.orderedLayers.length).toBeGreaterThanOrEqual(27);
    expect(geom.holes).toHaveLength(40);
    const npthCount = geom.holes.filter((h) => /NONPLATED/i.test(h.platingStatus)).length;
    const platedCount = geom.holes.filter((h) => /VIA|PLATED/i.test(h.platingStatus) && !/NONPLATED/i.test(h.platingStatus)).length;
    expect(npthCount).toBe(32);
    expect(platedCount).toBe(8);
    expect(conf.counts).toBeDefined();
  });

  it('isolates same-name boards strictly by SHA-256 in boardStorage', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    };
    const shaA = '1'.repeat(64);
    const shaB = '2'.repeat(64);
    writeBoardStorageJson('rework', shaA, [{ id: 'mod-from-A' }], storage);
    writeBoardStorageJson('rework', shaB, [{ id: 'mod-from-B' }], storage);
    expect(readBoardStorageJson('rework', shaA, { storage })).toEqual([{ id: 'mod-from-A' }]);
    expect(readBoardStorageJson('rework', shaB, { storage })).toEqual([{ id: 'mod-from-B' }]);
  });
});
