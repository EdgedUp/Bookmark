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
