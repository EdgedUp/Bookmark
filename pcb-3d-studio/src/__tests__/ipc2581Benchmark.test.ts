import { describe, expect, it } from 'vitest';
import { analyzeIpc2581Conformance } from '../core/conformance';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';

function buildDenseBoardXml(copperLayers: number, tracesPerLayer: number): string {
  const layers: string[] = [];
  const stackup: string[] = [];
  const features: string[] = [];
  let seq = 1;

  for (let i = 0; i < copperLayers; i++) {
    const name = `L${i + 1}`;
    const side = i === 0 ? 'TOP' : i === copperLayers - 1 ? 'BOTTOM' : 'INTERNAL';
    layers.push(`<Layer name="${name}" layerFunction="CONDUCTOR" side="${side}"/>`);
    stackup.push(`<StackupLayer layerOrGroupRef="${name}" thickness="0.035" sequence="${seq++}"/>`);
    if (i < copperLayers - 1) {
      const diel = `D${i + 1}`;
      layers.push(`<Layer name="${diel}" layerFunction="DIELCORE" side="INTERNAL"/>`);
      stackup.push(`<StackupLayer layerOrGroupRef="${diel}" thickness="0.14" sequence="${seq++}"/>`);
    }

    const lines: string[] = [];
    for (let t = 0; t < tracesPerLayer; t++) {
      const x1 = (t % 200) * 0.5;
      const y1 = Math.floor(t / 200) * 0.5;
      lines.push(`<Line startX="${x1}" startY="${y1}" endX="${x1 + 0.4}" endY="${y1 + 0.2}"/>`);
    }
    features.push(
      `<LayerFeature layerRef="${name}"><Set net="NET_${i}"><Features>${lines.join('')}</Features></Set></LayerFeature>`,
    );
  }

  return (
    '<IPC-2581 revision="B"><CadHeader units="MILLIMETER"/>' +
    '<Ecad><CadData>' +
    layers.join('') +
    `<Stackup overallThickness="1.6"><StackupGroup name="G">${stackup.join('')}</StackupGroup></Stackup>` +
    `<Step name="dense">${features.join('')}</Step>` +
    '</CadData></Ecad></IPC-2581>'
  );
}

describe('IPC-2581 20k-trace / 10-layer benchmark regression', () => {
  it('parses, normalizes, sanitizes, and analyzes 20,000 traces across 10 layers within generous latency bounds', () => {
    const xml = buildDenseBoardXml(10, 2000);
    const t0 = performance.now();
    const compat = normalizeIpc2581Compatibility(xml);
    const sanitized = sanitizeIpc2581Stackup(compat.xml);
    const geometry = parseIpc2581Geometry(sanitized.xml);
    const report = analyzeIpc2581Conformance(sanitized.xml);
    const elapsedMs = performance.now() - t0;

    expect(geometry.conductorLayers).toHaveLength(10);
    expect(geometry.traces).toHaveLength(20_000);
    expect(report.layerCount).toBe(19);
    // Generous bound to catch accidental quadratic regex backtracking in CI.
    expect(elapsedMs).toBeLessThan(10_000);
  });
});
