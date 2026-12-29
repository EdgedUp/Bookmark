import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BomRow, NetSummary, PinSummary } from '../core/pluginTypes';
import {
  buildConnectivity, type ConnectivityGraph,
} from '../plugins/connectivity/connectivity';
import { findPath } from '../plugins/connectivity/connectivityPaths';
import {
  buildWhatIfChangeDiff, type WhatIfDiffRow,
} from '../plugins/connectivity/whatIfChangeDiff';
import {
  buildWhatIfDiffOverlay, diffRowFocusEndpoint, DIFF_OVERLAY_MAX_LEGS,
  waitForWhatIfDiffOverlayPaint,
} from '../plugins/connectivity/whatIfDiffOverlay';
import {
  buildWhatIfDiffBundle, buildWhatIfDiffPdfDeck,
  chunkWhatIfDiffPdfRows, exportWhatIfDiff, planWhatIfDiffLegend,
  redactWhatIfDiffModel, serializeWhatIfDiffMarkdown,
  whatIfDiffSignature, WHATIF_DIFF_PDF_ROWS_PER_SLIDE,
  type WhatIfDiffExportModel,
} from '../plugins/connectivity/whatIfDiffExport';
import {
  buildCopperPathOverlayMesh, buildRouteOverlayData,
  copperPathOverlayColorRanges, disposeCopperPathOverlayMesh,
  DIFF_OVERLAY_LIFTED_COLOR, DIFF_OVERLAY_SEVERED_COLOR,
} from '../plugins/signals/CopperPathOverlay';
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
const liftedQ8 = [{
  pinId: 'pin/Q8.3', mode: 'lifted-lead' as const,
  modIds: ['w1'], labels: ['W1'],
}];
function model(g: ConnectivityGraph): WhatIfDiffExportModel {
  const diff = buildWhatIfChangeDiff({
    graph: g,
    removedComponentIds: new Set(['comp/Q8']),
    manualRemovedIds: new Set(['comp/Q8']),
    virtualJumpers: [{
      id: 'w1', label: 'W1', fromPinId: 'pin/J1.1', toPinId: 'pin/L1.1',
      cutTraceRequired: true, estimated: true,
    }],
    liftedPins: liftedQ8,
    activeRoute: { fromSpec: 'J1.1', toSpec: 'R178.1' },
  });
  return {
    boardName: 'SECRET-BOARD',
    scenarioName: 'secret scenario',
    exportedAtIso: '2026-12-29T00:00:00.000Z',
    diff, viewMode: 'diff', selectedRowId: null,
  };
}

describe('diff overlay', () => {
  it('caps legs at 48, selected row first + others dimmed, showing M of N', () => {
    const g = graph();
    const path = findPath(g, 'J1.1', 'R178.1');
    const rows: WhatIfDiffRow[] = Array.from({ length: 30 }, (_, i) => ({
      id: `diff:path:r${i}`, kind: 'path', tier: 2,
      fromLabel: 'J1.1', toLabel: 'R178.1',
      fromSpec: 'J1.1', toSpec: 'R178.1', status: 'severed',
      baselineChain: [], effectiveChain: [],
      baselineLengthMm: 1, effectiveLengthMm: null, lengthDeltaMm: null,
      baselineHops: path.hops, effectiveHops: 0,
      usesJumper: [], usesLifted: [], causes: [],
      causesEstimated: false, estimatedNote: null, truncated: false,
      baselinePath: path, effectivePath: null,
    }));
    const diff = {
      rows, unchangedCount: 0, evaluatedPairs: 30, seedCount: 2,
      truncated: false, railRootLabel: '3.3V',
      ledger: {
        manualRemoved: [], reworkRemoved: [], jumpers: [], lifted: [],
        skipped: [], conflicting: [], cutTraceRequired: [], cutTraceNote: '',
      },
      counts: {
        severed: 30, bridged: 0, rerouted: 0,
        'rail-lost': 0, 'rail-gained': 0, reparented: 0,
      },
    };
    const out = buildWhatIfDiffOverlay(g, diff, liftedQ8, {
      selectedRowId: 'diff:path:r29',
    });
    expect(out.shownLegs).toBe(DIFF_OVERLAY_MAX_LEGS);
    expect(out.totalLegs).toBeGreaterThan(DIFF_OVERLAY_MAX_LEGS);
    expect(out.truncated).toBe(true);
    expect(out.showingLabel).toBe(
      `Showing ${DIFF_OVERLAY_MAX_LEGS} of ${out.totalLegs} legs`,
    );
    expect(out.result.legs[0].diffRowId).toBe('diff:path:r29');
    expect(out.result.legs[0].diffDimmed).toBe(false);
    expect(out.result.legs.some((l) => l.diffDimmed)).toBe(true);
    expect(out.result.legs[0].diffTint).toBe('severed');
    expect(out.result.legs[0].segments.every((s) => s.dashed)).toBe(true);
  });

  it('lifted marker leg + mesh split-ring geometry, severed color, disposal', () => {
    const g = graph();
    const m = model(g);
    const out = buildWhatIfDiffOverlay(g, m.diff, liftedQ8, {});
    const marker = out.result.legs.find(
      (l) => l.segments[0]?.kind === 'lifted-marker',
    );
    expect(marker).toBeTruthy();
    expect(marker?.diffTint).toBe('lifted');
    const data = buildRouteOverlayData(out.result)!;
    const mesh = buildCopperPathOverlayMesh(data, {
      boardThicknessMm: 1.6,
      conductorLayers: ['F.Cu', 'B.Cu'],
      layerSides: { 'F.Cu': 'TOP', 'B.Cu': 'BOTTOM' },
      viewerLayers: [
        { id: 'F.Cu', name: 'F.Cu', visible: true },
        { id: 'B.Cu', name: 'B.Cu', visible: true },
      ],
    })!;
    expect(mesh).not.toBeNull();
    const ranges = copperPathOverlayColorRanges(mesh);
    const markerRange = ranges.find((r) => r.legId === marker!.legId);
    expect(markerRange).toBeTruthy();
    const liftedColor = new ThreeColor(DIFF_OVERLAY_LIFTED_COLOR);
    expect(markerRange!.baseColor[0]).toBeCloseTo(liftedColor.r, 5);
    const severed = ranges.find((r) => {
      const c = new ThreeColor(DIFF_OVERLAY_SEVERED_COLOR);
      return Math.abs(r.baseColor[0] - c.r) < 0.01
        && Math.abs(r.baseColor[1] - c.g) < 0.01;
    });
    expect(severed).toBeTruthy();
    let disposed = false;
    mesh.geometry.addEventListener('dispose', () => { disposed = true; });
    disposeCopperPathOverlayMesh(mesh);
    expect(disposed).toBe(true);
  });

  it('panel refreshes on jumper/lifted/restore and disposes overlay', () => {
    const src = readFileSync(
      new URL('../plugins/connectivity/ConnectivityPanel.tsx', import.meta.url),
      'utf8',
    ) + '\n' + readFileSync(
      new URL('../plugins/connectivity/useWhatIfDiffState.ts', import.meta.url),
      'utf8',
    );
    expect(src).toContain('prevLiftedRef');
    expect(src).toContain('restoredRef');
    expect(src).toContain("tab === 'changes'");
    expect(src).toContain('Changes (${whatIfDiff.rows.length})');
    expect(src).toContain('liftedPins: nextLifted');
    // All-domains diff + overlay-on capture + pathMode signature.
    expect(src).toContain('powerTreeAllDomains: Boolean(');
    expect(src).toContain('setDiffOverlayOn(true);');
    // Capture restores the prior overlay toggle and waits for the
    // expected legs to mount/paint instead of a fixed delay.
    expect(src).toContain('const priorOverlayOn = diffOverlayOn;');
    expect(src).toContain('waitForWhatIfDiffOverlayPaint(');
    expect(src).toContain('if (!priorOverlayOn && diffOverlayOnRef.current)');
    expect(src).not.toContain('setTimeout(resolve, 30)');
    expect(src).toContain('diffRowFocusEndpoint(graph, row)');
    expect(src).toContain("focusMode === 'changes'");
    const rework = readFileSync(
      new URL('../plugins/rework/ReworkPanel.tsx', import.meta.url),
      'utf8',
    );
    expect(rework).toContain('rework-open-changes-btn');
    expect(rework).toContain('View what-if Changes');
  });

  it('lifted marker stays bright for selected row using it, dims otherwise', () => {
    const g = graph();
    const m = model(g);
    const baseRow = m.diff.rows[0];
    const row = { ...baseRow, id: 'diff:path:uses-lifted', usesLifted: ['Q8.3'] };
    const otherRow = { ...baseRow, id: 'diff:path:other', usesLifted: [] };
    const diff = { ...m.diff, rows: [row, otherRow] };
    const sel = buildWhatIfDiffOverlay(g, diff, liftedQ8, {
      selectedRowId: row.id,
    });
    const marker = sel.result.legs.find(
      (l) => l.segments[0]?.kind === 'lifted-marker',
    );
    expect(marker?.diffDimmed).toBe(false);
    const other = otherRow;
    if (other) {
      const dim = buildWhatIfDiffOverlay(g, diff, liftedQ8, {
        selectedRowId: other.id,
      });
      expect(dim.result.legs.find(
        (l) => l.segments[0]?.kind === 'lifted-marker',
      )?.diffDimmed).toBe(true);
    }
  });
  it('All Supply Domains rail row focuses target rail via toSpec', () => {
    const g = graph();
    const ep = diffRowFocusEndpoint(g, {
      fromSpec: 'All Supply Domains', toSpec: '1.8V_VDDA',
    });
    expect(ep).toEqual({ kind: 'net', id: 'net/1.8V_VDDA', label: '1.8V_VDDA' });
    // Normal rows still focus the from endpoint.
    expect(diffRowFocusEndpoint(g, {
      fromSpec: 'Q8.1', toSpec: '1.8V_VDDA',
    })?.kind).toBe('pin');
    expect(diffRowFocusEndpoint(g, {
      fromSpec: 'All Supply Domains', toSpec: 'NOPE',
    })).toBeNull();
  });

  it('paint wait resolves only after expected legs mount + 2 frames', async () => {
    let frames = 0;
    let mounted: string[] = [];
    const raf = (cb: () => void) => {
      frames += 1;
      if (frames === 3) mounted = ['diff:a', 'diff:b'];
      queueMicrotask(cb);
    };
    const ok = await waitForWhatIfDiffOverlayPaint(['diff:a', 'diff:b'], {
      queryLegIds: () => mounted,
      requestFrame: raf,
      now: () => frames * 16,
      timeoutMs: 5000,
    });
    expect(ok).toBe(true);
    // 3 frames to mount + 2 paint frames.
    expect(frames).toBe(5);
    // Empty expectation is immediate.
    expect(await waitForWhatIfDiffOverlayPaint([], {
      queryLegIds: () => [], requestFrame: raf,
    })).toBe(true);
  });

  it('paint wait times out when legs never mount', async () => {
    let t = 0;
    const ok = await waitForWhatIfDiffOverlayPaint(['diff:missing'], {
      queryLegIds: () => ['diff:other'],
      requestFrame: (cb) => { t += 100; queueMicrotask(cb); },
      now: () => t,
      timeoutMs: 250,
    });
    expect(ok).toBe(false);
  });

});

describe('diff export', () => {
  it('MD carries WHAT-IF banner + lifted modeled / trace cuts not modeled', () => {
    const md = serializeWhatIfDiffMarkdown(model(graph()), { includeImages: true });
    expect(md).toContain('WHAT-IF CHANGE DIFF');
    expect(md).toContain('Lifted leads are modeled severed');
    expect(md).toContain('trace cuts are NOT modeled');
    expect(md).toContain('whatif-diff.png');
  });

  it('redacted model scrubs every field incl causes/labels/chains/scenario', () => {
    const redacted = redactWhatIfDiffModel(model(graph()));
    const md = serializeWhatIfDiffMarkdown(redacted, { includeImages: false });
    for (const token of ['SECRET-BOARD', 'secret scenario', 'Q8', 'J1',
      'L1', 'R178', '3.3V', '1.8V', 'W1']) {
      expect(md, token).not.toContain(token);
    }
    expect(md).not.toContain('![');
    expect(md).toContain('WHAT-IF');
  });

  it('PDF pagination chunks rows; legend plan caps visible rows', () => {
    const m = model(graph());
    const rows = Array.from({ length: 20 }, (_, i) => ({
      ...m.diff.rows[0], id: `r${i}`,
    }));
    expect(chunkWhatIfDiffPdfRows(rows)).toHaveLength(
      Math.ceil(20 / WHATIF_DIFF_PDF_ROWS_PER_SLIDE),
    );
    const deck = buildWhatIfDiffPdfDeck(
      { ...m, diff: { ...m.diff, rows } }, null,
    );
    const rowSlides = deck.slides.filter((s) => s.id.startsWith('diff-rows'));
    expect(rowSlides).toHaveLength(3);
    const plan = planWhatIfDiffLegend(
      { ...m, diff: { ...m.diff, rows } }, 1200,
    );
    expect(plan.visibleSteps.length).toBeLessThanOrEqual(8);
    expect(plan.moreText).toContain('more');
    expect(plan.legendItems.map((i) => i.key)).toEqual(
      ['severed', 'rerouted', 'bridged', 'lifted'],
    );
  });

  it('ZIP deterministic with valid CRC32 entries', () => {
    const parts = {
      mdBytes: new TextEncoder().encode('# diff'),
      pdfBytes: new Uint8Array([1, 2, 3, 4]),
      pngBytes: new Uint8Array([9, 8, 7]),
    };
    const a = buildWhatIfDiffBundle(parts, '2026-12-29T00:00:00.000Z');
    const b = buildWhatIfDiffBundle(parts, '2026-12-29T00:00:00.000Z');
    expect(a).toEqual(b);
    // Parse local file headers and verify stored CRCs.
    const crc32 = (data: Uint8Array): number => {
      let crc = 0xffffffff;
      for (const byte of data) {
        crc ^= byte;
        for (let k = 0; k < 8; k++) {
          crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
        }
      }
      return (crc ^ 0xffffffff) >>> 0;
    };
    const view = new DataView(a.buffer, a.byteOffset, a.byteLength);
    let offset = 0;
    const names: string[] = [];
    while (view.getUint32(offset, true) === 0x04034b50) {
      const crc = view.getUint32(offset + 14, true);
      const size = view.getUint32(offset + 18, true);
      const nameLen = view.getUint16(offset + 26, true);
      const extraLen = view.getUint16(offset + 28, true);
      const name = new TextDecoder().decode(
        a.slice(offset + 30, offset + 30 + nameLen),
      );
      names.push(name);
      const data = a.slice(
        offset + 30 + nameLen + extraLen,
        offset + 30 + nameLen + extraLen + size,
      );
      expect(crc32(data), name).toBe(crc);
      offset += 30 + nameLen + extraLen + size;
    }
    expect(names).toEqual(['whatif-diff.md', 'whatif-diff.pdf', 'whatif-diff.png']);
  });

  it('signature covers sides/lifted/selected; stale abort downloads zero files', async () => {
    const base = {
      boardKey: 'sha', scenarioName: null, removedIds: ['comp/Q8'],
      dnpSyncOn: false, jumperSyncOn: true,
      jumpers: [{ id: 'w1', fromPinId: 'pin/J1.1', toPinId: 'pin/Q8.3', toSide: 'lead' }],
      lifted: [{ pinId: 'pin/Q8.3', mode: 'lifted-lead' }],
      routeFrom: 'J1.1', routeTo: 'R178.1', pathMode: 'logical',
      powerTreeRoot: '3.3V', powerTreeAllDomains: false,
      avoidPowerGround: true,
      treeDepth: 4, voltageRailsOnly: true, viewMode: 'diff',
      selectedRowId: null,
    };
    const sig = whatIfDiffSignature(base);
    expect(whatIfDiffSignature({ ...base, selectedRowId: 'x' })).not.toBe(sig);
    expect(whatIfDiffSignature({
      ...base,
      jumpers: [{ ...base.jumpers[0], toSide: 'pad' }],
    })).not.toBe(sig);
    expect(whatIfDiffSignature({ ...base, pathMode: 'power' }))
      .not.toBe(sig);
    expect(whatIfDiffSignature({
      ...base, powerTreeAllDomains: true,
    })).not.toBe(sig);

    let live = sig;
    const downloads: string[] = [];
    const toasts: string[] = [];
    const result = await exportWhatIfDiff({
      model: model(graph()),
      signature: sig,
      getLiveSignature: () => live,
      localRedact: false,
      boardName: 'SECRET-BOARD',
      sourceSha256: null,
      captureView: async () => {
        live = 'changed-during-capture';
        return {
          pngBytes: new Uint8Array([1]),
          jpegDataUrl: 'data:image/jpeg;base64,x',
        };
      },
      downloadText: (_c, name) => downloads.push(name),
      downloadBundle: (_b, name) => downloads.push(name),
      toast: (m) => toasts.push(m),
    });
    expect(result.ok).toBe(false);
    expect(downloads).toEqual([]);
    expect(toasts[0]).toContain('canceled');
  });

  it('redacted export: MD only, binaries withheld, no dangling image', async () => {
    const downloads: Array<[string, string]> = [];
    const toasts: string[] = [];
    const result = await exportWhatIfDiff({
      model: model(graph()),
      signature: 'sig',
      getLiveSignature: () => 'sig',
      localRedact: true,
      boardName: 'SECRET-BOARD',
      sourceSha256: null,
      captureView: async () => {
        throw new Error('must not capture when redacted');
      },
      downloadText: (content, name) => downloads.push([name, content]),
      downloadBundle: (_b, name) => downloads.push([name, '']),
      toast: (m) => toasts.push(m),
    });
    expect(result).toEqual({ ok: true, redacted: true });
    expect(downloads).toHaveLength(1);
    expect(downloads[0][1]).not.toContain('SECRET-BOARD');
    expect(downloads[0][1]).not.toContain('![');
    expect(toasts[0]).toContain('withheld');
  });
});
