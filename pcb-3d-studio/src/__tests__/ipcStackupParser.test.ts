import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';

const samplesDir = path.resolve(__dirname, '../../public/samples');

describe('ipcStackupParser', () => {
  it('parses minimal-2layer.xml gracefully when <Stackup> is omitted', () => {
    const xml = fs.readFileSync(path.join(samplesDir, 'hand-written/minimal-2layer/minimal-2layer.xml'), 'utf8');
    const data = parseIpc2581Stackup(xml);
    expect(data.unit).toBe('MILLIMETER');
    expect(data.orderedLayers).toEqual([]);
    expect(data.overallThicknessMm).toBeNull();
  });

  it('parses Altium LDO-PCB.cvg without throwing', () => {
    const xml = fs.readFileSync(path.join(samplesDir, 'altium-ldo-pcb/LDO-PCB.cvg'), 'utf8');
    const data = parseIpc2581Stackup(xml);
    expect(['MILLIMETER', 'INCH', 'MICRON', 'MIL']).toContain(data.unit);
    expect(data.orderedLayers.length).toBeGreaterThan(0);
  });

  it('parses KiCad blind-buried-vias.xml multi-layer stackup', () => {
    const xml = fs.readFileSync(path.join(samplesDir, 'kicad-blind-buried-vias/blind-buried-vias.xml'), 'utf8');
    const data = parseIpc2581Stackup(xml);
    expect(data.orderedLayers.length).toBeGreaterThanOrEqual(4);
  });

  it('converts INCH stackup thickness and parses copper weight and dielectric Er', () => {
    const synthetic = `
      <IPC-2581>
        <CadHeader units="INCH">
          <Spec name="CU1OZ">
            <General type="MATERIAL"><Property text="1 oz Copper" value="1" unit="OZ"/></General>
          </Spec>
          <Spec name="FR4_SPEC">
            <General type="MATERIAL"><Property text="FR-4 High Tg"/><Property text="Dielectric Constant Er" value="4.2"/></General>
          </Spec>
        </CadHeader>
        <Ecad>
          <CadData>
            <Stackup overallThickness="0.062" whereMeasured="METAL">
              <StackupGroup name="G1">
                <StackupLayer layerOrGroupRef="TOP" thickness="0.0014" sequence="1"><SpecRef id="CU1OZ"/></StackupLayer>
                <StackupLayer layerOrGroupRef="CORE" thickness="0.0592" sequence="2"><SpecRef id="FR4_SPEC"/></StackupLayer>
                <StackupLayer layerOrGroupRef="BOTTOM" thickness="0.0014" sequence="3"><SpecRef id="CU1OZ"/></StackupLayer>
              </StackupGroup>
            </Stackup>
          </CadData>
        </Ecad>
      </IPC-2581>`;
    const data = parseIpc2581Stackup(synthetic);
    expect(data.unit).toBe('INCH');
    expect(data.overallThicknessMm).toBeCloseTo(0.062 * 25.4, 3);
    expect(data.whereMeasured).toBe('METAL');
    expect(data.layersByName.TOP.copperWeightOz).toBe(1);
    expect(data.layersByName.CORE.dielectricEr).toBe(4.2);
    expect(data.layersByName.CORE.material).toContain('FR-4');
  });
});

describe('namespace + unit plurals', () => {
  it('non-self-closing namespaced StackupLayer SpecRef/material resolve', () => {
    const xml = `<ipc:IPC-2581 xmlns:ipc="urn:x"><ipc:Ecad>
      <ipc:CadHeader units="CENTIMETERS">
        <ipc:Spec name="mat1"><ipc:General type="MATERIAL"><ipc:Property text="FR-4"/></ipc:General>
        <ipc:Dielectric type="DIELECTRIC_CONSTANT"><ipc:Property value="4.2"/></ipc:Dielectric></ipc:Spec>
        <ipc:Spec name="cu1"><ipc:Conductor type="COPPER"/><ipc:Weight value="1" unit="OZ"/></ipc:Spec>
      </ipc:CadHeader>
      <ipc:Stackup overallThickness="0.16">
        <ipc:StackupLayer layerOrGroupRef="TOP" thickness="0.0035" sequence="1"><ipc:SpecRef id="cu1"/></ipc:StackupLayer>
        <ipc:StackupLayer layerOrGroupRef="DIEL" thickness="0.15" sequence="2"><ipc:SpecRef id="mat1"/></ipc:StackupLayer>
      </ipc:Stackup></ipc:Ecad></ipc:IPC-2581>`;
    const data = parseIpc2581Stackup(xml);
    expect(data.unit).toBe('CENTIMETER');
    expect(data.overallThicknessMm).toBeCloseTo(1.6, 6);
    expect(data.layersByName.TOP.specRefs).toEqual(['cu1']);
    expect(data.layersByName.TOP.material).toBe('COPPER');
    expect(data.layersByName.TOP.copperWeightOz).toBe(1);
    expect(data.layersByName.TOP.thicknessMm).toBeCloseTo(0.035, 6);
    expect(data.layersByName.DIEL.specRefs).toEqual(['mat1']);
    expect(data.layersByName.DIEL.material).toBe('FR-4');
    expect(data.layersByName.DIEL.dielectricEr).toBeCloseTo(4.2, 6);
  });
  it('unit plurals parse', async () => {
    const { parseIpcUnit, isRecognizedIpcUnit } = await import('../core/ipcUnits');
    expect(parseIpcUnit('CENTIMETERS')).toBe('CENTIMETER');
    expect(parseIpcUnit('METERS')).toBe('METER');
    expect(parseIpcUnit('MILLIMETERS')).toBe('MILLIMETER');
    expect(parseIpcUnit('MILLIMETRES')).toBe('MILLIMETER');
    expect(parseIpcUnit('MICROMETERS')).toBe('MICRON');
    expect(isRecognizedIpcUnit('CENTIMETERS')).toBe(true);
    expect(isRecognizedIpcUnit('FURLONGS')).toBe(false);
  });
});

describe('CadHeader units via token stream (comment/CDATA safety)', () => {
  it('commented INCH header before real MM header does not win', () => {
    const xml = `<!-- <CadHeader units="INCH"> --><IPC-2581><CadHeader units="MILLIMETER"></CadHeader></IPC-2581>`;
    expect(parseIpc2581Stackup(xml).unit).toBe('MILLIMETER');
  });

  it('comment-only or CDATA-only fake header invents no units', () => {
    expect(parseIpc2581Stackup(`<!-- <CadHeader units="INCH"/> --><IPC-2581/>`).unit).toBe('MILLIMETER');
    expect(parseIpc2581Stackup(`<IPC-2581><![CDATA[<CadHeader units="INCH"/>]]></IPC-2581>`).unit).toBe('MILLIMETER');
  });

  it('no header at all keeps the MILLIMETER default', () => {
    const data = parseIpc2581Stackup('<IPC-2581><Ecad/></IPC-2581>');
    expect(data.unit).toBe('MILLIMETER');
    expect(data.orderedLayers).toEqual([]);
  });

  it('quoted > before units, single quotes, namespace, and unclosed header parse', () => {
    expect(parseIpc2581Stackup('<CadHeader name="a>b" units="INCH"></CadHeader>').unit).toBe('INCH');
    expect(parseIpc2581Stackup("<ipc:CadHeader units='INCH'>").unit).toBe('INCH');
    expect(parseIpc2581Stackup('<CadHeader units ="INCH">').unit).toBe('INCH');
    expect(parseIpc2581Stackup('<CadHeader Units="INCH"></CadHeader>').unit).toBe('INCH');
  });

  it('first CadHeader carrying units wins', () => {
    const xml = '<CadHeader/><CadHeader units="INCH"></CadHeader>';
    expect(parseIpc2581Stackup(xml).unit).toBe('INCH');
  });
});
