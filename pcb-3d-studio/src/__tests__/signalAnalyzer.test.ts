import { describe, expect, it } from 'vitest';
import type { IpcBoardGeometry } from '../core/ipcGeometryParser';
import type { NetSummary } from '../core/pluginTypes';
import {
  analyzeSignals,
  copperResistanceOhm,
  propagationDelayPs,
} from '../plugins/signals/signalAnalyzer';

describe('signalAnalyzer', () => {
  it('computes copper DC resistance R = rho * L / (W * t) and FR-4 propagation delay', () => {
    // 100 mm long, 1 mm wide, 1 oz copper (~34.8 um) at 20C
    const r = copperResistanceOhm(100, 1, 1, 20);
    expect(r).toBeCloseTo(1.68e-8 * (0.1 / (1e-3 * 34.798e-6)), 4);

    // 10 mm on FR-4 (Er = 4.2) -> ~6.3–7.0 ps/mm
    const tpd = propagationDelayPs(10, 4.2);
    expect(tpd / 10).toBeGreaterThan(5.8);
    expect(tpd / 10).toBeLessThan(7.2);
  });

  it('aggregates per-layer lengths, counts vias, and detects differential pair skew', () => {
    const geom: IpcBoardGeometry = {
      unit: 'MILLIMETER',
      conductorLayers: ['TOP', 'BOTTOM'],
      layerSides: { TOP: 'TOP', BOTTOM: 'BOTTOM' },
      profileOutline: [],
      boardBoundsMm: null,
      traces: [
        { layerName: 'TOP', net: 'USB_P', x1: 0, y1: 0, x2: 10, y2: 0, widthMm: 0.2, lengthMm: 10, isArc: false },
        { layerName: 'BOTTOM', net: 'USB_P', x1: 10, y1: 0, x2: 15, y2: 0, widthMm: 0.2, lengthMm: 5, isArc: false },
        { layerName: 'TOP', net: 'USB_N', x1: 0, y1: 1, x2: 14, y2: 1, widthMm: 0.2, lengthMm: 14, isArc: false },
      ],
      pads: [],
      holes: [
        { name: 'V1', net: 'USB_P', x: 10, y: 0, diameterMm: 0.3, padDiameterMm: 0.6, platingStatus: 'VIA' },
      ],
      components: [],
      netPins: {},
    };
    const nets: NetSummary[] = [
      { id: 'net/USB_P', name: 'USB_P', pinCount: 2 },
      { id: 'net/USB_N', name: 'USB_N', pinCount: 2 },
    ];
    const res = analyzeSignals(geom, null, nets, [], null, {
      defaultCopperOz: 1,
      defaultEr: 4.2,
      temperatureC: 25,
    });
    expect(res.isEstimated).toBe(false);
    expect(res.totalVias).toBe(1);
    expect(res.totalTraceLengthMm).toBeCloseTo(29, 3);

    const usbP = res.nets.find((n) => n.netName === 'USB_P')!;
    expect(usbP.totalLengthMm).toBeCloseTo(15, 3);
    expect(usbP.perLayer).toHaveLength(2);
    expect(usbP.viaCount).toBe(1);

    expect(res.diffPairs).toHaveLength(1);
    expect(res.diffPairs[0].deltaLengthMm).toBeCloseTo(1, 3);
    expect(res.diffPairs[0].deltaDelayPs).toBeGreaterThan(5);
  });
});
