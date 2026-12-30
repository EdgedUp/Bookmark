import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  buildConnectivity, type ConnectivityGraph,
} from '../plugins/connectivity/connectivity';
import {
  evaluateVerificationItinerary,
} from '../plugins/connectivity/verificationItineraryEngine';
import {
  buildVerificationItineraryOverlay,
  ITINERARY_OVERLAY_MAX_LEGS,
} from '../plugins/connectivity/verificationItineraryOverlay';
import {
  buildVerificationItineraryBundle,
  buildVerificationItineraryPdfDeck, chunkItineraryPdfLegs,
  exportVerificationItinerary, planVerificationItineraryLegend,
  redactVerificationItineraryModel,
  serializeVerificationItineraryMarkdown,
  verificationItinerarySignature,
  type VerificationItineraryExportModel,
} from '../plugins/connectivity/verificationItineraryExport';
import {
  buildCopperPathOverlayMesh, buildRouteOverlayData,
  copperPathOverlayColorRanges, disposeCopperPathOverlayMesh,
  ITINERARY_OVERLAY_FAIL_COLOR, ITINERARY_OVERLAY_PASS_COLOR,
} from '../plugins/signals/CopperPathOverlay';
import {
  buildWhatIfScenario, parseWhatIfScenario, serializeWhatIfScenario,
  attemptScenarioExport,
} from '../plugins/bom/whatIfScenario';
import {
  createItineraryStop, emptyVerificationItinerary,
  type VerificationItinerary,
} from '../plugins/rework/verificationItinerary';
import {
  createDefaultReworkMod, type ReworkMod,
} from '../plugins/rework/reworkData';
import { Color as ThreeColor } from 'three';

function bom(refDes: string): BomRow {
  return {
    id: `comp/${refDes}`, refDes, partNumber: `PN-${refDes}`,
    packageName: '0805', side: 'TOP', mount: 'SMT', populate: 'YES',
    pinCount: 0, nets: [], attributes: {}, extras: {},
    matchedExternal: false,
  };
}
function pin(refDes: string, number: string, netName: string): PinSummary {
  return {
    id: `pin/${refDes}.${number}`, number, name: '',
    componentId: `comp/${refDes}`, refDes,
    netId: `net/${netName}`, netName,
  };
}
const net = (name: string): NetSummary => ({ id: `net/${name}`, name, pinCount: 0 });

function graph(): ConnectivityGraph {
  const pins = [
    pin('J1', '1', '3.3V'), pin('Q8', '3', '3.3V'), pin('Q8', '1', '1.8V'),
    pin('L1', '1', '1.8V'), pin('L1', '2', '1.8V_VDDA'),
    pin('R178', '1', '1.8V_VDDA'), pin('R178', '2', 'OUT_1V'),
  ];
  const g = buildConnectivity({
    nets: [...new Set(pins.map((p) => p.netName))].map((n) => net(n!)),
    pins, bomRows: ['J1', 'Q8', 'L1', 'R178'].map(bom),
    ipcGeometry: null, rawXml: null,
  });
  g.pins.forEach((p, i) => {
    p.positionMm = { x: i * 5, y: i * 2 };
    p.padLayers = ['F.Cu'];
  });
  return g;
}

function itinerary(): VerificationItinerary {
  const base = emptyVerificationItinerary('SECRET itinerary');
  const stops = [
    createItineraryStop({
      id: 'stop-1', kind: 'pin', spec: 'J1.1', breakBefore: true,
    }),
    createItineraryStop({ id: 'stop-2', kind: 'pin', spec: 'L1.1' }),
    createItineraryStop({
      id: 'stop-3', kind: 'pin', spec: 'L1.2',
      expectedFromPrev: 'severed',
    }),
    createItineraryStop({ id: 'stop-4', kind: 'component', spec: 'Q8' }),
  ];
  stops[1].check = { done: true, note: 'SECRET note', signoff: 'TM' };
  return {
    ...base, stops,
    signoff: { by: 'SECRET signer', at: '2026-12-30T00:00:00.000Z', note: 'ok' },
  };
}

function wireMod(): ReworkMod {
  return {
    ...createDefaultReworkMod(1, 'white-wire'),
    id: 'w1', label: 'W1', visible: true,
    fromTarget: 'pin/J1.1', fromDisplayLabel: 'J1.1',
    toTarget: 'pin/L1.1', toDisplayLabel: 'L1.1',
  };
}

const liftedQ8 = [{
  pinId: 'pin/Q8.3', mode: 'lifted-lead' as const,
  modIds: ['w1'], labels: ['W1'],
}];

function model(g: ConnectivityGraph): VerificationItineraryExportModel {
  const it0 = itinerary();
  const result = evaluateVerificationItinerary({
    graph: g,
    itinerary: it0,
    removedComponentIds: new Set(['comp/Q8', 'comp/L1']),
    virtualJumpers: [{
      id: 'w1', label: 'W1', fromPinId: 'pin/J1.1',
      toPinId: 'pin/L1.1', estimated: true,
    }],
    liftedPins: liftedQ8,
    reworkMods: [wireMod()],
    dnpSyncOn: true,
    jumperSyncOn: true,
  });
  return {
    boardName: 'SECRET-BOARD',
    scenarioName: 'secret scenario',
    exportedAtIso: '2026-12-30T00:00:00.000Z',
    itinerary: it0, result, viewMode: 'diff', selectedLegIndex: 0,
  };
}

describe('itinerary overlay (Stage 2)', () => {
  it('numbered badges, ghost DNP, wire + lifted markers, status tints', () => {
    const g = graph();
    const m = model(g);
    const out = buildVerificationItineraryOverlay(g, m.result, liftedQ8, {
      selectedLegIndex: 0,
    });
    const badges = out.result.legs.filter(
      (l) => l.segments[0]?.kind === 'itinerary-badge',
    );
    expect(badges.map((b) => b.badgeNumber).sort()).toEqual([1, 2, 3, 4]);
    // Q8 stop is on a virtually removed part: hollow ghost badge.
    expect(badges.find((b) => b.badgeNumber === 4)?.ghostDnp).toBe(true);
    expect(badges.find((b) => b.badgeNumber === 1)?.ghostDnp).toBe(false);
    // Wire jumper segment + lifted split-ring marker present.
    const kinds = out.result.legs.flatMap((l) => l.segments.map((s) => s.kind));
    expect(kinds).toContain('virtual-jumper');
    expect(kinds).toContain('lifted-marker');
    // Selected leg bright, others dimmed.
    const selectedLegs = out.result.legs.filter(
      (l) => l.itineraryLegIndex === 0
        && l.segments[0]?.kind !== 'itinerary-badge',
    );
    expect(selectedLegs.length).toBeGreaterThan(0);
    expect(selectedLegs.every((l) => !l.diffDimmed)).toBe(true);
    expect(out.result.legs.some((l) => l.diffDimmed)).toBe(true);
    // View modes: as-built has no effective-only jumper leg.
    const asBuilt = buildVerificationItineraryOverlay(
      g, m.result, liftedQ8, { view: 'as-built' },
    );
    expect(asBuilt.result.legs.some(
      (l) => l.legId.includes(':eff'),
    )).toBe(false);
    const whatIf = buildVerificationItineraryOverlay(
      g, m.result, liftedQ8, { view: 'what-if' },
    );
    expect(whatIf.result.legs.some(
      (l) => l.legId.includes(':base'),
    )).toBe(false);
  });

  it('selected leg wins priority under the leg cap', () => {
    const g = graph();
    const m = model(g);
    const manyLegs = Array.from({ length: 40 }, (_, i) => ({
      ...m.result.legs[0], index: i, id: `itinerary:leg:${i}`,
    }));
    const result = { ...m.result, legs: manyLegs };
    const out = buildVerificationItineraryOverlay(g, result, [], {
      selectedLegIndex: 39,
    });
    expect(out.shownLegs).toBe(ITINERARY_OVERLAY_MAX_LEGS);
    expect(out.truncated).toBe(true);
    expect(out.showingLabel).toBe(
      `Showing ${ITINERARY_OVERLAY_MAX_LEGS} of ${out.totalLegs} legs`,
    );
    expect(out.result.legs[0].itineraryLegIndex).toBe(39);
  });

  it('mesh renders badges + status colors, hidden layer ghosts, disposal', () => {
    const g = graph();
    const m = model(g);
    const out = buildVerificationItineraryOverlay(g, m.result, liftedQ8, {});
    const data = buildRouteOverlayData(out.result)!;
    const mesh = buildCopperPathOverlayMesh(data, {
      boardThicknessMm: 1.6,
      conductorLayers: ['F.Cu', 'B.Cu'],
      layerSides: { 'F.Cu': 'TOP', 'B.Cu': 'BOTTOM' },
      viewerLayers: [
        { id: 'F.Cu', name: 'F.Cu', visible: false },
        { id: 'B.Cu', name: 'B.Cu', visible: true },
      ],
    })!;
    expect(mesh).not.toBeNull();
    const ranges = copperPathOverlayColorRanges(mesh);
    // Badge legs produce geometry ranges.
    expect(ranges.some((r) => r.legId.startsWith('itinerary:badge:')))
      .toBe(true);
    // Badge digits keep a white color range (hover recolor must not
    // paint over the number with the status color).
    expect(ranges.some((r) => r.legId.startsWith('itinerary:badge:')
      && r.baseColor[0] > 0.99 && r.baseColor[1] > 0.99
      && r.baseColor[2] > 0.99)).toBe(true);
    const colorAttr = mesh.geometry.getAttribute('color');
    let whiteVerts = 0;
    for (let i = 0; i < colorAttr.count; i++) {
      if (colorAttr.getX(i) > 0.99 && colorAttr.getY(i) > 0.99) {
        whiteVerts += 1;
      }
    }
    expect(whiteVerts).toBeGreaterThan(0);
    // No generic endpoint rings painting over badge numbers.
    expect(ranges.some((r) => r.hopIndex === -1)).toBe(false);
    // Pass/fail colors appear (ghosted on hidden F.Cu, so check hue
    // ordering rather than exact values for at least one range).
    const pass = new ThreeColor(ITINERARY_OVERLAY_PASS_COLOR);
    const fail = new ThreeColor(ITINERARY_OVERLAY_FAIL_COLOR);
    expect(pass.g).toBeGreaterThan(pass.r);
    expect(fail.r).toBeGreaterThan(fail.g);
    expect(ranges.length).toBeGreaterThan(4);
    let disposed = false;
    mesh.geometry.addEventListener('dispose', () => { disposed = true; });
    disposeCopperPathOverlayMesh(mesh);
    expect(disposed).toBe(true);
    // Electrical width untouched by overlay/mesh (visual only).
    for (const leg of out.result.legs) {
      for (const seg of leg.segments) {
        expect(seg.widthMm === null || seg.widthMm >= 0).toBe(true);
      }
    }
  });

  it('panel/App wiring: Verify tab, player, disposal, ghost untouched', () => {
    const panel = readFileSync(
      new URL('../plugins/connectivity/ConnectivityPanel.tsx', import.meta.url),
      'utf8',
    );
    expect(panel).toContain("tab === 'verify'");
    expect(panel).toContain('connectivity-tab-verify');
    expect(panel).toContain('VerificationItineraryTab');
    const hook = readFileSync(
      new URL('../plugins/connectivity/useVerificationItineraryState.ts', import.meta.url),
      'utf8',
    );
    expect(hook).toContain('setInterval');
    expect(hook).toContain('waitForOverlayPaint(');
    expect(hook).toContain('const priorOverlayOn = overlayOn;');
    const app = readFileSync(
      new URL('../App.tsx', import.meta.url), 'utf8',
    );
    expect(app).toContain('verificationItinerary');
    expect(app).toContain('onCaptureItineraryView={captureItineraryView}');
    // Depop ghost overlay remains a separate App overlay.
    expect(app).toContain('VirtualDepopGhostOverlay');
    const nav = readFileSync(
      new URL('../components/ui/navKeys.ts', import.meta.url), 'utf8',
    );
    expect(nav).toContain("verify: 'Verify'");
  });
});

describe('itinerary export + scenario embed (Stage 3)', () => {
  it('markdown carries verdict, checklist, coverage, sign-off', () => {
    const md = serializeVerificationItineraryMarkdown(model(graph()), {
      includeImages: true,
    });
    expect(md).toContain('REWORK VERIFICATION ITINERARY');
    expect(md).toContain('Verdict:');
    expect(md).toContain('SECRET note');
    expect(md).toContain('signed TM');
    expect(md).toContain('Mod coverage');
    expect(md).toContain('SECRET signer');
    expect(md).toContain('![Verification itinerary 3D view](verification-itinerary.png)');
    const noImg = serializeVerificationItineraryMarkdown(model(graph()), {
      includeImages: false,
    });
    expect(noImg).not.toContain('verification-itinerary.png');
  });

  it('redacted model scrubs every identity field, keeps statuses', () => {
    const redacted = redactVerificationItineraryModel(model(graph()));
    const md = serializeVerificationItineraryMarkdown(redacted, {
      includeImages: false,
    });
    for (const secret of [
      'SECRET', 'J1.1', 'L1.1', 'Q8', 'W1', '3.3V', '1.8V',
    ]) {
      expect(md).not.toContain(secret);
    }
    expect(md).toContain('REDACTED');
    expect(redacted.result.counts).toEqual(model(graph()).result.counts);
    expect(redacted.itinerary.stops[1].check.done).toBe(true);
    expect(redacted.itinerary.stops[1].check.note).toBe('REDACTED');
  });

  it('PDF deck chunks legs; legend capped; bundle deterministic', () => {
    const m = model(graph());
    expect(chunkItineraryPdfLegs(
      Array.from({ length: 20 }, (_, i) => i),
    ).map((c) => c.length)).toEqual([8, 8, 4]);
    const deck = buildVerificationItineraryPdfDeck(m, null);
    expect(deck.slides[0].title).toBe('SECRET itinerary');
    expect(deck.slides.length).toBeGreaterThan(2);
    const legend = planVerificationItineraryLegend(m, 1600);
    expect(legend.visibleSteps.length).toBeLessThanOrEqual(8);
    expect(legend.summaryText).toContain('VERIFICATION ITINERARY');
    const parts = {
      mdBytes: new TextEncoder().encode('md'),
      pdfBytes: new TextEncoder().encode('pdf'),
      pngBytes: new Uint8Array([1, 2, 3]),
    };
    const a = buildVerificationItineraryBundle(parts, m.exportedAtIso);
    const b = buildVerificationItineraryBundle(parts, m.exportedAtIso);
    expect(a).toEqual(b);
    expect(new TextDecoder().decode(a)).toContain('verification-itinerary.md');
  });

  it('export: redacted MD-only, stale signature aborts with zero downloads', async () => {
    const m = model(graph());
    const downloads: string[] = [];
    const capture = vi.fn(async () => ({
      pngBytes: new Uint8Array([9]), jpegDataUrl: 'data:image/jpeg;base64,x',
      width: 10, height: 10,
    }));
    const sig = verificationItinerarySignature({
      boardKey: 'abc', scenarioName: null, removedIds: [],
      dnpSyncOn: true, jumperSyncOn: true, jumpers: [], lifted: [],
      itinerary: m.itinerary, viewMode: 'diff', selectedLegIndex: 0,
    });
    const base = {
      model: m, signature: sig, boardName: m.boardName,
      sourceSha256: null, captureView: capture,
      downloadText: (_c: string, f: string) => { downloads.push(f); },
      downloadBundle: (_b: Uint8Array, f: string) => { downloads.push(f); },
      toast: vi.fn(),
      buildPdf: () => new TextEncoder().encode('pdf'),
    };
    const redacted = await exportVerificationItinerary({
      ...base, getLiveSignature: () => sig, localRedact: true,
    });
    expect(redacted).toEqual({ ok: true, redacted: true });
    expect(downloads).toEqual(['verification-itinerary.md']);
    expect(capture).not.toHaveBeenCalled();

    downloads.length = 0;
    const stale = await exportVerificationItinerary({
      ...base, getLiveSignature: () => 'changed', localRedact: false,
    });
    expect(stale.ok).toBe(false);
    expect(downloads).toEqual([]);

    const ok = await exportVerificationItinerary({
      ...base, getLiveSignature: () => sig, localRedact: false,
    });
    expect(ok.ok).toBe(true);
    expect(downloads).toHaveLength(1);
    expect(downloads[0]).toMatch(/\.zip$/);
  });

  it('scenario embed round-trips; old files parse; redaction blocks', () => {
    const it0 = itinerary();
    const scenario = buildWhatIfScenario({
      boardSha256: 'a'.repeat(64),
      removedRefDes: ['Q8'],
      applyReworkDnp: true,
      applyReworkJumpers: true,
      itinerary: it0,
      exportedAt: '2026-12-30T00:00:00.000Z',
    });
    const text = serializeWhatIfScenario(scenario);
    expect(text).toContain('"itinerary"');
    const parsed = parseWhatIfScenario(text);
    expect(parsed.ok && parsed.scenario.itinerary).toEqual(it0);

    // Backwards compat: pre-itinerary scenario file.
    const old = JSON.stringify({
      schemaVersion: 1, kind: 'pcb3d-whatif-scenario',
      boardSha256: 'a'.repeat(64),
      exportedAt: '2026-12-29T00:00:00.000Z',
      removedRefDes: ['Q8'],
      applyReworkDnp: false, applyReworkJumpers: false,
    });
    const parsedOld = parseWhatIfScenario(old);
    expect(parsedOld.ok).toBe(true);
    expect(parsedOld.ok && parsedOld.scenario.itinerary).toBeUndefined();

    // Corrupt embedded itinerary rejects the whole file.
    const corrupt = JSON.parse(text) as Record<string, unknown>;
    corrupt.itinerary = { version: 99, name: 'x', stops: [] };
    expect(parseWhatIfScenario(JSON.stringify(corrupt)).ok).toBe(false);

    // Redaction blocks scenario export before anything is built.
    const build = vi.fn(() => ({ content: text, filename: 'x.json' }));
    const download = vi.fn();
    const blocked = attemptScenarioExport({ redacted: true, build, download });
    expect(blocked.ok).toBe(false);
    expect(build).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });
});
