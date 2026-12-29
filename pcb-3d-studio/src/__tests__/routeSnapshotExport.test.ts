import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildConnectivity, findPath } from '../plugins/connectivity/connectivity';
import {
  buildLogicalRouteOverlay, routeOverlayNetEdgeKey,
  type RouteOverlayLeg, type RouteOverlayWarningKind,
} from '../plugins/connectivity/routeOverlayBuilder';
import type { RouteOverlayOutcome } from '../plugins/connectivity/routeOverlayOrchestration';
import {
  buildRouteSnapshotBundle, buildRouteSnapshotModel,
  buildRouteSnapshotPdfDeck, chunkRouteSnapshotPdfSteps,
  deriveRouteSnapshotTitle, exportRouteSnapshot,
  planRouteSnapshotLegend, serializeRouteSnapshotMarkdown,
  type RouteSnapshotIdentity, type RouteSnapshotModel,
} from '../plugins/connectivity/routeSnapshotExport';
import { captureRouteSnapshotView } from '../plugins/connectivity/routeSnapshotCanvas';
import { deckToPdf } from '../plugins/presentation/exporters';
import {
  prepareBinaryExport, prepareTextExport,
  registerActiveExportContextProvider,
} from '../utils/exportGateway';
import { inferExportFormat, mergePolicy } from '../utils/exportPipeline';
import type { PinToPinMetrics } from '../plugins/signals/copperPathGraph';

const ISO = '2026-12-28T20:30:45.000Z';
const SHA = 'a'.repeat(64);

function leg(partial: Partial<RouteOverlayLeg>): RouteOverlayLeg {
  return {
    legId: 'leg', legIndex: 0, kind: 'net', stepIndex: 0,
    netName: 'NET', netId: 'net/NET', refDes: null, componentId: null,
    fromPin: 'U1.1', toPin: 'U2.1', side: null, bodyHeightMm: null,
    depth: null, parallelIndex: 0, zOffsetMm: 0, estimated: false,
    warnings: [], tintOverride: null, segments: [], metrics: null,
    ...partial,
  };
}
function metrics(lengthMm: number, delayPs: number, resistanceOhm: number) {
  return {
    found: true as const, lengthMm, delayPs, resistanceOhm,
    viaCount: 1, layers: ['F.Cu', 'B.Cu'], confidence: 'exact' as const,
    estimated: false, diagnostics: [],
  };
}
function outcome(legs: RouteOverlayLeg[], extra: Partial<RouteOverlayOutcome> = {}): RouteOverlayOutcome {
  return {
    result: {
      legs, totalHops: legs.length, renderedHops: legs.length,
      truncated: false, stamp: null,
    },
    steps: legs.map((l, i) => ({
      index: i, legId: l.legId, kind: l.kind, stepIndex: l.stepIndex,
      label: l.netName ?? l.refDes ?? l.legId, netName: l.netName,
      refDes: l.refDes, elementId: null, side: 'TOP' as const,
      bboxMm: null, estimated: l.estimated,
      warning: l.tintOverride === 'warning',
    })),
    queriedCount: legs.length, resolvedCount: legs.length,
    denseNetNames: [], queryTruncatedCount: 0, errors: [],
    ...extra,
  };
}
function model(
  legs: RouteOverlayLeg[],
  kind: 'logical' | 'power-tree' | 'power-edge' = 'logical',
  extra: Partial<RouteOverlayOutcome> = {},
): RouteSnapshotModel {
  return buildRouteSnapshotModel({
    outcome: outcome(legs, extra), selectionKind: kind,
    title: 'Test route', boardName: 'SECRET_BOARD',
    depthMode: 'xray', exportedAtIso: ISO,
  });
}

afterEach(() => registerActiveExportContextProvider(null));

describe('route snapshot totals semantics', () => {
  it('logical: sums resolved series legs once, dedupes repeats, excludes fallback/component/open-ended', () => {
    const m = model([
      leg({ legId: 'a', netName: 'VBUS', fromPin: 'J1.1', toPin: 'F1.1', metrics: metrics(10, 60, 0.01) }),
      // Same canonical segment reversed: listed, never double-counted.
      leg({ legId: 'a2', netName: 'VBUS', fromPin: 'F1.1', toPin: 'J1.1', metrics: metrics(10, 60, 0.01) }),
      leg({ legId: 'comp', kind: 'component-hop', netName: null, refDes: 'F1', fromPin: 'F1.1', toPin: 'F1.2', estimated: true }),
      leg({ legId: 'b', netName: 'VCC', fromPin: 'F1.2', toPin: 'U1.1', metrics: metrics(5, 30, 0.005) }),
      // Fallback chord: geometric length only, delay/R n/a.
      leg({
        legId: 'fb', netName: 'SENSE', fromPin: 'U1.2', toPin: 'U2.1', estimated: true,
        segments: [{
          kind: 'fallback-chord', segmentIndex: 0, stepIndex: 4, netName: 'SENSE',
          fromPin: 'U1.2', toPin: 'U2.1', refDes: null, from: null, to: null,
          points: [], layerName: 'F.Cu', toLayerName: null, estimated: true,
          dashed: true, warnings: [], tintOverride: null, zOffsetMm: 0,
          sourceHopKind: null, lengthMm: 7, widthMm: null, viaPour: false,
        }],
      }),
      // Open-ended collapsed leg: no metrics, excluded.
      leg({ legId: 'open', netName: 'RAIL', fromPin: null, toPin: 'U2.2', estimated: true }),
    ]);
    expect(m.totals.seriesLengthMm).toBeCloseTo(15);
    expect(m.totals.seriesDelayPs).toBeCloseTo(90);
    expect(m.totals.seriesResistanceOhm).toBeCloseTo(0.015);
    expect(m.totals.partial).toBe(true); // fallback + open-ended series legs
    expect(m.totals.resolvedUniqueSegments).toBe(2);
    expect(m.steps.map((s) => s.countedInTotals))
      .toEqual([true, false, false, true, false, false]);
    expect(m.steps[4].lengthMm).toBe(7);
    expect(m.steps[4].delayPs).toBeNull();
    expect(m.steps[2].delayPs).toBeNull();
    expect(m.steps[5].resistanceOhm).toBeNull();
  });

  it('power-tree: branching totals n/a, parallel legs labeled branch', () => {
    const m = model([
      leg({ legId: 'a', netName: 'VBUS', metrics: metrics(10, 60, 0.01) }),
      leg({ legId: 'b', netName: 'VBUS', fromPin: 'U3.1', toPin: 'U4.1', parallelIndex: 1, metrics: metrics(4, 24, 0.004) }),
    ], 'power-tree');
    expect(m.totals.branching).toBe(true);
    expect(m.totals.seriesLengthMm).toBeNull();
    expect(m.totals.seriesDelayPs).toBeNull();
    expect(m.totals.resolvedUniqueSegments).toBe(2);
    expect(m.steps[1].branch).toBe(true);
    expect(serializeRouteSnapshotMarkdown(m, { includeImages: false }))
      .toContain('n/a (branching power tree)');
  });

  it('power-edge: chosen parallel edge still counts as the series path', () => {
    const m = model([
      leg({ legId: 'a', netName: 'VBUS', parallelIndex: 1, metrics: metrics(10, 60, 0.01) }),
    ], 'power-edge');
    expect(m.totals.seriesLengthMm).toBeCloseTo(10);
    expect(m.steps[0].branch).toBe(false);
    expect(m.totals.partial).toBe(false);
  });

  it('partial flag from truncation / query cap', () => {
    const m = model(
      [leg({ legId: 'a', metrics: metrics(1, 6, 0.001) })],
      'logical', { queryTruncatedCount: 2 },
    );
    expect(m.totals.partial).toBe(true);
  });

  it('markdown carries every warning kind and step order; info excluded from counts', () => {
    const kinds: RouteOverlayWarningKind[] = [
      'shortcut-net', 'capacitor-component', 'disconnected-copper',
      'dense-net', 'missing-copper', 'chain-truncated', 'return-path-gap',
      'open-rail',
    ];
    const m = model(kinds.map((kind, i) => leg({
      legId: `w${i}`, netName: `N${i}`, fromPin: `U${i}.1`, toPin: `U${i}.2`,
      warnings: [{
        kind, subject: `N${i}`, message: `${kind} happened`,
        ...(kind === 'open-rail' ? { severity: 'info' as const } : {}),
      }],
      tintOverride: 'warning',
    })));
    const md = serializeRouteSnapshotMarkdown(m, { includeImages: true });
    for (const kind of kinds) expect(md).toContain(kind);
    expect(md).toContain('route-snapshot.png');
    expect(md).toContain('ℹ open-rail');
    expect(md).toContain('1 info note(s)');
    // open-rail info is listed but excluded from both warning counts,
    // even on a leg carrying a (stale) warning tint.
    expect(m.warnings).toHaveLength(8);
    expect(m.warningCount).toBe(7);
    expect(m.warningLegCount).toBe(7);
    expect(m.steps.map((s) => s.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const deck = buildRouteSnapshotPdfDeck(m, null, { classification: 'PUBLIC' });
    expect(JSON.stringify(deck)).toContain('open-rail');
    // PDF Warning details prefixes info notes so the slide list
    // reconciles with the summary warning count (7, not 8).
    expect(JSON.stringify(deck)).toContain('[info] open-rail');
    expect(JSON.stringify(deck)).not.toContain('[info] disconnected-copper');
    const cover = deck.slides[0].elements.find(
      (e) => e.kind === 'metrics',
    );
    expect(cover && cover.kind === 'metrics'
      ? cover.metrics.find((x) => x.label === 'Warnings')?.value : null).toBe('7');
  });

  it('redaction: diagnostic snippet net/layer scrubbed in MD, PDF withheld', () => {
    const snippet = 'pour on SECRET_LAYER: 2 attachment groups could not '
      + 'be joined without crossing a cutout';
    const m = model([leg({
      legId: 'disc', netName: 'SECRET_NET', fromPin: 'U99.1', toPin: 'U98.1',
      estimated: true,
      warnings: [{
        kind: 'disconnected-copper', subject: 'SECRET_NET',
        message: `No continuous copper on SECRET_NET between U99.1 and `
          + `U98.1; showing estimated chord. Diagnostic: ${snippet}`,
      }],
      tintOverride: 'warning',
    })]);
    const md = serializeRouteSnapshotMarkdown(m, { includeImages: false });
    expect(md).toContain('SECRET_NET');
    expect(md).toContain('SECRET_LAYER');
    const policy = {
      redacted: true, classification: 'PUBLIC',
      forbiddenTokens: ['SECRET_BOARD', 'SECRET_NET', 'SECRET_LAYER', 'U99', 'U98', SHA],
    };
    const prepared = prepareTextExport(
      {
        format: 'md', label: 'route-snapshot', policy,
        boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: SHA },
      },
      md,
    );
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).not.toContain('SECRET_NET');
      expect(prepared.content).not.toContain('SECRET_LAYER');
      expect(prepared.content).toContain('could not be joined');
    }
    // PDF carries the snippet unredacted, so the binary gateway must
    // withhold it entirely under a redacted policy (fail closed).
    const deck = buildRouteSnapshotPdfDeck(m, null, { classification: 'PUBLIC' });
    expect(JSON.stringify(deck)).toContain('SECRET_LAYER');
    const pdfBytes = deckToPdf(deck);
    const gate = prepareBinaryExport(
      {
        format: 'pdf', label: 'route-snapshot', policy,
        boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: SHA },
      },
      pdfBytes,
    );
    expect(gate.ok).toBe(false);
  });
});

describe('builder metrics preservation (production path)', () => {
  it('resolved leg keeps delay/R/via/layers; endpoint and component legs null', () => {
    const pin = (refDes: string, number: string, netName: string) => ({
      id: `pin/${refDes}.${number}`, number, name: '',
      componentId: `comp/${refDes}`, refDes, netId: `net/${netName}`, netName,
    });
    const bom = (refDes: string) => ({
      id: `comp/${refDes}`, refDes, partNumber: 'P', packageName: 'QFN',
      side: 'TOP', mount: 'SMT', populate: 'YES', pinCount: 0, nets: [],
      attributes: {}, extras: {}, matchedExternal: false,
    });
    const graph = buildConnectivity({
      nets: ['+5V', '+3V3'].map((name) => ({ id: `net/${name}`, name, pinCount: 0 })),
      pins: [pin('J1', '1', '+5V'), pin('U1', '3', '+5V'), pin('U1', '5', '+3V3'), pin('J2', '1', '+3V3')],
      bomRows: [bom('J1'), bom('U1'), bom('J2')],
      ipcGeometry: null, rawXml: null,
    });
    const copper: PinToPinMetrics = {
      found: true, netName: '+3V3',
      from: { componentRef: 'U1', pin: '5' }, to: { componentRef: 'J2', pin: '1' },
      metric: 'length', lengthMm: 8, delayPs: 48, resistanceOhm: 0.008,
      hops: [{
        kind: 'via', layerName: 'F.Cu', toLayerName: 'B.Cu',
        from: { x: 0, y: 0 }, to: { x: 8, y: 0 }, lengthMm: 8, widthMm: 0.25,
        copperOz: 1, er: 4.2, isInternal: false, resistanceOhm: 0.008,
        delayPs: 48, viaPour: false, estimated: false,
      }],
      confidence: 'exact', estimated: false, diagnostics: ['diag'],
    };
    const path = findPath(graph, '+5V', 'J2', { avoidPowerGround: true });
    const result = buildLogicalRouteOverlay(graph, path, new Map([
      [routeOverlayNetEdgeKey('+3V3', 'U1.5', 'J2.1'), copper],
    ]));
    const out = result.legs.find((l) => l.netName === '+3V3')!;
    expect(out.metrics).toMatchObject({
      lengthMm: 8, delayPs: 48, resistanceOhm: 0.008, viaCount: 1,
      layers: ['F.Cu', 'B.Cu'], confidence: 'exact', diagnostics: ['diag'],
    });
    expect(result.legs.find((l) => l.kind === 'component-hop')!.metrics).toBeNull();
    expect(result.legs[0].metrics).toBeNull(); // open-ended endpoint leg
  });
});

function setActive(redacted: boolean, classification: string, tokens: string[] = []) {
  registerActiveExportContextProvider(() => ({
    policy: { redacted, classification, forbiddenTokens: tokens },
    boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: SHA },
  }));
}
const identity: RouteSnapshotIdentity = {
  sourceSha256: SHA, selectionKey: 'logical:0', legIds: ['a'], routeSessionId: 7,
};
function simpleModel() {
  return model([leg({
    legId: 'a', netName: 'SECRET_NET', fromPin: 'U99.1', toPin: 'U98.1',
    metrics: metrics(10, 60, 0.01),
  })]);
}

describe('redaction, classification, binary gating', () => {
  it('zip format inferred and gated fail-closed when redacted', () => {
    expect(inferExportFormat('bundle.zip')).toBe('zip');
    for (const format of ['zip', 'pdf', 'png'] as const) {
      const req = {
        format, label: 'route-snapshot',
        policy: { redacted: true, classification: 'CONFIDENTIAL', forbiddenTokens: [] },
        boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: SHA },
      };
      expect(prepareBinaryExport(req, new Uint8Array([1, 2, 3])).ok).toBe(false);
      const open = prepareBinaryExport(
        { ...req, policy: { ...req.policy, redacted: false } },
        new Uint8Array([1, 2, 3]),
      );
      expect(open.ok).toBe(true);
      if (open.ok) expect(open.fileName).toContain(`.${format}`);
    }
  });

  it('classification monotonic: PUBLIC preserved, ITAR never lowered', () => {
    setActive(false, 'PUBLIC');
    expect(mergePolicy({ policy: { redacted: true, classification: '' } }).policy)
      .toEqual({ redacted: true, classification: 'PUBLIC', forbiddenTokens: [] });
    setActive(false, 'ITAR');
    expect(mergePolicy({ policy: { redacted: false, classification: 'Internal' } })
      .policy.classification).toBe('ITAR');
    setActive(true, 'CONFIDENTIAL');
    const merged = mergePolicy({ policy: { redacted: false, classification: '' } });
    expect(merged.policy.redacted).toBe(true); // local cannot disable global
    expect(merged.policy.classification).toBe('CONFIDENTIAL');
  });

  it('redacted export: MD only, no image refs, scrubbed clean, toast explains', async () => {
    setActive(false, 'PUBLIC', ['SECRET_BOARD', 'SECRET_NET', 'U99', SHA]);
    const downloads: Array<{ content: string; filename: string }> = [];
    const toasts: string[] = [];
    const capture = vi.fn(async () => null);
    const result = await exportRouteSnapshot({
      model: simpleModel(), identity,
      getLiveIdentity: () => identity,
      localRedact: true, boardName: 'SECRET_BOARD',
      captureView: capture,
      downloadText: (content, filename) => downloads.push({ content, filename }),
      downloadBundle: () => { throw new Error('must not download bundle'); },
      toast: (m) => toasts.push(m),
    });
    expect(result).toEqual({ ok: true, redacted: true });
    expect(capture).not.toHaveBeenCalled();
    expect(downloads).toHaveLength(1);
    expect(downloads[0].content).not.toContain('route-snapshot.png');
    expect(downloads[0].content).not.toContain('route-snapshot.pdf');
    expect(toasts[0]).toContain('withheld by the redaction policy');
    // The exact bytes handed to downloadTextFile scrub + scan clean.
    const prepared = prepareTextExport({
      format: 'md', label: 'route-snapshot',
      policy: {
        redacted: true, classification: 'PUBLIC',
        forbiddenTokens: ['SECRET_BOARD', 'SECRET_NET', 'U99', SHA],
      },
      boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: SHA },
    }, downloads[0].content);
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.fileName).toMatch(/^redacted-md-[0-9a-f]+\.md$/);
      expect(prepared.content).not.toContain('SECRET_BOARD');
      expect(prepared.content).not.toContain('SECRET_NET');
      expect(prepared.content).not.toContain(SHA);
      expect(prepared.manifest.classification).toBe('PUBLIC');
    }
  });

  it('unredacted export downloads one gated zip with classification preserved', async () => {
    setActive(false, 'PUBLIC');
    const bundles: Array<{ bytes: Uint8Array; filename: string }> = [];
    let pdfClassification = '';
    const result = await exportRouteSnapshot({
      model: simpleModel(), identity,
      getLiveIdentity: () => identity,
      localRedact: false, boardName: 'SECRET_BOARD',
      captureView: async () => ({
        pngBytes: new Uint8Array([137, 80, 78, 71]),
        jpegDataUrl: 'data:image/jpeg;base64,/9j/2Q==',
      }),
      downloadText: () => { throw new Error('must not download text'); },
      downloadBundle: (bytes, filename) => bundles.push({ bytes, filename }),
      toast: () => {},
      buildPdf: (_m, _jpeg, classification) => {
        pdfClassification = classification;
        return new TextEncoder().encode('%PDF-1.4 fake');
      },
    });
    expect(result.ok).toBe(true);
    expect(pdfClassification).toBe('PUBLIC');
    expect(bundles).toHaveLength(1);
    expect(bundles[0].filename).toMatch(/\.zip$/);
    expect(bundles[0].bytes[0]).toBe(0x50); // PK
  });
});

describe('PDF pagination and ZIP integrity', () => {
  it('many steps chunk across slides, PDF Count >= 2, no dropped rows', () => {
    const legs = Array.from({ length: 40 }, (_, i) => leg({
      legId: `l${i}`, netName: `NET${i}`, fromPin: `U${i}.1`, toPin: `U${i}.2`,
      metrics: metrics(1, 6, 0.001),
    }));
    const deck = buildRouteSnapshotPdfDeck(model(legs), null, { classification: 'PUBLIC' });
    // cover + ceil(40/12)=4 table slides
    expect(deck.slides.length).toBe(5);
    const rows = deck.slides.flatMap((s) => s.elements)
      .filter((e) => e.kind === 'table')
      .reduce((a, e) => a + (e.kind === 'table' ? e.rows.length : 0), 0);
    expect(rows).toBe(40);
    const pdf = deckToPdf(deck);
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    const count = /\/Count (\d+)/.exec(text);
    expect(Number(count?.[1])).toBeGreaterThanOrEqual(2);
  });

  it('zip deterministic, EOCD/central directory order, offsets, DOS time, CRC', () => {
    const parts = {
      mdBytes: new TextEncoder().encode('# md'),
      pdfBytes: new TextEncoder().encode('%PDF-1.4 x'),
      pngBytes: new Uint8Array([137, 80, 78, 71, 1, 2]),
    };
    const a = buildRouteSnapshotBundle(parts, ISO);
    const b = buildRouteSnapshotBundle(parts, ISO);
    expect(a).toEqual(b);
    const dv = new DataView(a.buffer, a.byteOffset, a.byteLength);
    // EOCD is last 22 bytes (no comment).
    const eocd = a.length - 22;
    expect(dv.getUint32(eocd, true)).toBe(0x06054b50);
    expect(dv.getUint16(eocd + 10, true)).toBe(3);
    const centralSize = dv.getUint32(eocd + 12, true);
    const centralOffset = dv.getUint32(eocd + 16, true);
    expect(centralOffset + centralSize).toBe(eocd);

    const crc32 = (data: Uint8Array) => {
      let c = 0xffffffff;
      for (const byte of data) {
        c ^= byte;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      return (c ^ 0xffffffff) >>> 0;
    };
    const expected = [
      ['route-snapshot.md', parts.mdBytes],
      ['route-snapshot.pdf', parts.pdfBytes],
      ['route-snapshot.png', parts.pngBytes],
    ] as const;
    let pos = centralOffset;
    for (const [name, data] of expected) {
      expect(dv.getUint32(pos, true)).toBe(0x02014b50);
      const dosTime = dv.getUint16(pos + 12, true);
      const dosDate = dv.getUint16(pos + 14, true);
      // 2026-12-28 20:30:44 (seconds/2 = 22) UTC
      expect(dosDate).toBe(((2026 - 1980) << 9) | (12 << 5) | 28);
      expect(dosTime).toBe((20 << 11) | (30 << 5) | 22);
      const crc = dv.getUint32(pos + 16, true);
      expect(crc).toBe(crc32(data));
      expect(dv.getUint32(pos + 20, true)).toBe(data.length);
      const nameLen = dv.getUint16(pos + 28, true);
      const localOffset = dv.getUint32(pos + 42, true);
      expect(new TextDecoder().decode(a.subarray(pos + 46, pos + 46 + nameLen))).toBe(name);
      // Local header agrees.
      expect(dv.getUint32(localOffset, true)).toBe(0x04034b50);
      expect(dv.getUint32(localOffset + 14, true)).toBe(crc);
      const localNameLen = dv.getUint16(localOffset + 26, true);
      const dataStart = localOffset + 30 + localNameLen;
      expect(a.subarray(dataStart, dataStart + data.length)).toEqual(data);
      pos += 46 + nameLen;
    }
    expect(pos).toBe(eocd);
  });
});

describe('stale-state abort and atomicity', () => {
  function harness(live: () => RouteSnapshotIdentity) {
    const downloads: string[] = [];
    const toasts: string[] = [];
    return {
      downloads, toasts,
      args: {
        model: simpleModel(), identity, getLiveIdentity: live,
        localRedact: false, boardName: 'SECRET_BOARD',
        captureView: async () => ({
          pngBytes: new Uint8Array([1]), jpegDataUrl: 'data:image/jpeg;base64,/9j/2Q==',
        }),
        downloadText: () => downloads.push('text'),
        downloadBundle: () => downloads.push('bundle'),
        toast: (m: string) => toasts.push(m),
      },
    };
  }

  it.each([
    ['sourceSha256', { ...identity, sourceSha256: 'b'.repeat(64) }],
    ['selectionKey', { ...identity, selectionKey: 'power-tree' }],
    ['legIds', { ...identity, legIds: ['other'] }],
    ['routeSessionId', { ...identity, routeSessionId: 8 }],
  ])('mid-export %s change cancels with zero downloads', async (_name, changed) => {
    setActive(false, 'PUBLIC');
    let live = identity;
    const h = harness(() => live);
    h.args.captureView = async () => {
      live = changed as RouteSnapshotIdentity;
      return { pngBytes: new Uint8Array([1]), jpegDataUrl: 'data:image/jpeg;base64,/9j/2Q==' };
    };
    const result = await exportRouteSnapshot(h.args);
    expect(result.ok).toBe(false);
    expect(h.downloads).toEqual([]);
    expect(h.toasts[0]).toContain('canceled');
  });

  it('PDF/ZIP/capture failure downloads zero files', async () => {
    setActive(false, 'PUBLIC');
    for (const fail of ['pdf', 'zip', 'capture'] as const) {
      const h = harness(() => identity);
      const result = await exportRouteSnapshot({
        ...h.args,
        ...(fail === 'pdf' ? { buildPdf: () => { throw new Error('pdf boom'); } } : {}),
        ...(fail === 'zip' ? { buildBundle: () => { throw new Error('zip boom'); } } : {}),
        ...(fail === 'capture' ? { captureView: async () => null } : {}),
      });
      expect(result.ok).toBe(false);
      expect(h.downloads).toEqual([]);
      expect(h.toasts.length).toBe(1);
    }
  });
});

describe('feedback fixes: chord length, titles, policy flip, PDF diagnostics', () => {
  const seg = (kind: string, lengthMm: number, i = 0) => ({
    kind, segmentIndex: i, stepIndex: 0, netName: 'RAIL',
    fromPin: null, toPin: 'U2.2', refDes: null, from: null, to: null,
    points: [], layerName: 'F.Cu', toLayerName: null, estimated: true,
    dashed: false, warnings: [], tintOverride: null, zOffsetMm: 0,
    sourceHopKind: null, lengthMm, widthMm: null, viaPour: false,
  }) as RouteOverlayLeg['segments'][number];

  it('open-ended multi-hop copper leg length n/a; single component chord kept', () => {
    const m = model([
      leg({
        legId: 'open', netName: 'RAIL', fromPin: null, toPin: 'U2.2', estimated: true,
        segments: [seg('copper', 3, 0), seg('copper', 4, 1), seg('via', 0, 2)],
      }),
      leg({
        legId: 'comp', kind: 'component-hop', netName: null, refDes: 'F1',
        fromPin: 'F1.1', toPin: 'F1.2', estimated: true,
        segments: [seg('component-hop', 2.5)],
      }),
    ]);
    expect(m.steps[0].lengthMm).toBeNull();
    expect(m.steps[1].lengthMm).toBe(2.5);
    expect(serializeRouteSnapshotMarkdown(m, { includeImages: false }))
      .toContain('| n/a est. |');
  });

  it('titles: logical endpoints, power-edge chain, power-tree root rail', () => {
    const chain = outcome([
      leg({ legId: 'a', netName: 'VBUS' }),
      leg({ legId: 'b', kind: 'component-hop', netName: null, refDes: 'F1' }),
      leg({ legId: 'c', kind: 'component-hop', netName: null, refDes: 'D2' }),
      leg({ legId: 'd', netName: 'VCC' }),
    ]);
    expect(deriveRouteSnapshotTitle('logical', chain)).toBe('VBUS → VCC');
    expect(deriveRouteSnapshotTitle('power-edge', chain)).toBe('VBUS → F1 → D2 → VCC');
    expect(deriveRouteSnapshotTitle('power-tree', chain)).toBe('Power tree — VBUS');
  });

  it('redacted export scrubs identifiable title tokens, no leak', async () => {
    setActive(false, 'PUBLIC', ['SECRET_BOARD', 'SECRET_NET', 'F99', SHA]);
    const m = buildRouteSnapshotModel({
      outcome: outcome([leg({
        legId: 'a', netName: 'SECRET_NET', fromPin: 'F99.1', toPin: 'U98.1',
        metrics: metrics(10, 60, 0.01),
      })]),
      selectionKind: 'power-edge', title: 'SECRET_NET → F99 → VCC',
      boardName: 'SECRET_BOARD', depthMode: 'xray', exportedAtIso: ISO,
    });
    const downloads: string[] = [];
    const result = await exportRouteSnapshot({
      model: m, identity, getLiveIdentity: () => identity,
      localRedact: true, boardName: 'SECRET_BOARD',
      captureView: async () => null,
      downloadText: (content) => downloads.push(content),
      downloadBundle: () => { throw new Error('must not download bundle'); },
      toast: () => {},
    });
    expect(result.ok).toBe(true);
    const prepared = prepareTextExport({
      format: 'md', label: 'route-snapshot',
      policy: {
        redacted: true, classification: 'PUBLIC',
        forbiddenTokens: ['SECRET_BOARD', 'SECRET_NET', 'F99', SHA],
      },
      boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: SHA },
    }, downloads[0]);
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).not.toContain('SECRET_NET');
      expect(prepared.content).not.toContain('F99');
    }
  });

  it('redaction flipping on during capture aborts, zero downloads', async () => {
    setActive(false, 'PUBLIC');
    const downloads: string[] = [];
    const toasts: string[] = [];
    const result = await exportRouteSnapshot({
      model: simpleModel(), identity, getLiveIdentity: () => identity,
      localRedact: false, boardName: 'SECRET_BOARD',
      captureView: async () => {
        setActive(true, 'PUBLIC'); // policy flips mid-export
        return { pngBytes: new Uint8Array([1]), jpegDataUrl: 'data:image/jpeg;base64,/9j/2Q==' };
      },
      downloadText: () => downloads.push('text'),
      downloadBundle: () => downloads.push('bundle'),
      toast: (m) => toasts.push(m),
    });
    expect(result.ok).toBe(false);
    expect(result.redacted).toBe(true);
    expect(downloads).toEqual([]);
    expect(toasts[0]).toContain('redaction policy');
  });

  it('PDF diagnostics parity and long wrapped rows chunk without drops', () => {
    const longLayers = ['F.Cu', 'In1.Cu', 'In2.Cu', 'In3.Cu', 'In4.Cu', 'B.Cu'];
    const legs = Array.from({ length: 12 }, (_, i) => leg({
      legId: `l${i}`, netName: `VERY_LONG_NET_NAME_${i}`,
      fromPin: `U${100 + i}.A12`, toPin: `U${200 + i}.B34`,
      metrics: { ...metrics(1, 6, 0.001), layers: longLayers, diagnostics: [`diag ${i}`] },
    }));
    const m = model(legs);
    const chunks = chunkRouteSnapshotPdfSteps(m.steps);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flat()).toHaveLength(12);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(8);
    const deck = buildRouteSnapshotPdfDeck(m, null);
    const bulletItems = deck.slides.flatMap((s) => s.elements)
      .filter((e) => e.kind === 'bullets')
      .flatMap((e) => (e.kind === 'bullets' ? e.items : []));
    expect(bulletItems).toContain('Step 1: diag 0');
    expect(bulletItems).toContain('Step 12: diag 11');
    const rows = deck.slides.flatMap((s) => s.elements)
      .filter((e) => e.kind === 'table')
      .reduce((a, e) => a + (e.kind === 'table' ? e.rows.length : 0), 0);
    expect(rows).toBe(12);
  });
});

describe('legend strip capping', () => {
  it('caps visible steps with +N more and scales fonts with width', () => {
    const legs = Array.from({ length: 20 }, (_, i) => leg({
      legId: `l${i}`, netName: `NET${i}`, metrics: metrics(1, 6, 0.001),
    }));
    const wide = planRouteSnapshotLegend(model(legs), 1920);
    expect(wide.visibleSteps).toHaveLength(8);
    expect(wide.moreText).toBe('+12 more — full list in MD/PDF');
    expect(wide.legendItems.map((i) => i.key))
      .toEqual(['copper', 'pour', 'plane', 'fallback', 'component', 'warning']);
    const planeItem = wide.legendItems.find((i) => i.key === 'plane');
    expect(planeItem?.label)
      .toBe('plane hop — distributed copper, no single path (rings only)');
    // Ring swatch, never a filled bar (no plane fill is drawn).
    expect(planeItem?.swatch).toBe('ring');
    expect(wide.legendItems.filter((i) => i.key !== 'plane')
      .every((i) => i.swatch === 'bar')).toBe(true);
    const narrow = planRouteSnapshotLegend(model(legs), 800);
    expect(narrow.fontPx).toBeLessThan(wide.fontPx);
    // Long plane-hop legend label wraps the strip to two rows.
    expect(wide.legendRows).toBe(2);
    expect(planRouteSnapshotLegend(model(legs), 420).legendRows).toBeGreaterThan(1);
    expect(narrow.footerHeightPx).toBeGreaterThan(0);
  });
});

describe('power-edge parallelIndex totals and capped titles', () => {
  it('power-edge with parallelIndex > 0 counts resolved legs in series totals', () => {
    const m = model([
      leg({ legId: 'e1', netName: 'VBUS', fromPin: 'J1.1', toPin: 'F1.1', parallelIndex: 1, metrics: metrics(10, 60, 0.01) }),
      leg({ legId: 'e2', kind: 'component-hop', netName: null, refDes: 'F1', fromPin: 'F1.1', toPin: 'F1.2', parallelIndex: 1, estimated: true }),
      leg({ legId: 'e3', netName: 'VCC', fromPin: 'F1.2', toPin: 'U1.1', parallelIndex: 1, metrics: metrics(5, 30, 0.005) }),
    ], 'power-edge');
    expect(m.totals.branching).toBe(false);
    expect(m.totals.seriesLengthMm).toBeCloseTo(15);
    expect(m.totals.seriesDelayPs).toBeCloseTo(90);
    expect(m.totals.seriesResistanceOhm).toBeCloseTo(0.015);
    expect(m.totals.partial).toBe(false);
    expect(m.counts.branchLegCount).toBe(0);
    expect(m.steps.map((s) => s.branch)).toEqual([false, false, false]);
    expect(m.steps.map((s) => s.countedInTotals)).toEqual([true, false, true]);
  });

  it('caps long power-edge titles while keeping <= 6 chains intact', () => {
    const six = outcome(Array.from({ length: 6 }, (_, i) => leg({
      legId: `s${i}`, netName: `N${i}`,
    })));
    expect(deriveRouteSnapshotTitle('power-edge', six))
      .toBe('N0 → N1 → N2 → N3 → N4 → N5');

    const ten = outcome(Array.from({ length: 10 }, (_, i) => leg({
      legId: `l${i}`, netName: `N${i}`,
    })));
    expect(deriveRouteSnapshotTitle('power-edge', ten))
      .toBe('N0 → … → N9 (10 legs)');
  });
});

describe('routeSnapshotCanvas capture behavior', () => {
  const origImage = globalThis.Image;
  const origDocument = globalThis.document;

  function installDomStubs(opts: {
    naturalWidth: number;
    naturalHeight: number;
    toBlobResult?: Blob | null;
    pngDataUrl?: string;
    jpegDataUrl?: string;
  }) {
    const drawnTexts: Array<{ text: string; fillStyle: string }> = [];
    const createdCanvases: Array<{ width: number; height: number }> = [];
    let currentFillStyle = '';

    const ctx = {
      get fillStyle() { return currentFillStyle; },
      set fillStyle(v: string) { currentFillStyle = v; },
      globalAlpha: 1,
      textBaseline: 'alphabetic',
      textAlign: 'left',
      font: '',
      save: vi.fn(),
      restore: vi.fn(),
      fillRect: vi.fn(),
      // Ring legend swatch (plane hop) strokes two circles.
      strokeStyle: '',
      lineWidth: 1,
      beginPath: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(),
      drawImage: vi.fn(),
      measureText: (t: string) => ({ width: t.length * 6 }),
      fillText: vi.fn((text: string) => {
        drawnTexts.push({ text, fillStyle: currentFillStyle });
      }),
    };

    const pngUrl = opts.pngDataUrl
      ?? `data:image/png;base64,${btoa(String.fromCharCode(137, 80, 78, 71, 9, 8))}`;
    const jpegUrl = opts.jpegDataUrl ?? 'data:image/jpeg;base64,/9j/2Q==';

    class FakeImage {
      naturalWidth = opts.naturalWidth;
      naturalHeight = opts.naturalHeight;
      width = opts.naturalWidth;
      height = opts.naturalHeight;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }

    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        if (tag !== 'canvas') throw new Error(`unexpected tag ${tag}`);
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toBlob: (cb: (b: Blob | null) => void) => cb(opts.toBlobResult ?? null),
          toDataURL: (mime: string) => (mime === 'image/jpeg' ? jpegUrl : pngUrl),
        };
        createdCanvases.push(canvas);
        return canvas;
      },
    });
    return { drawnTexts, createdCanvases, ctx };
  }

  afterEach(() => {
    globalThis.Image = origImage;
    globalThis.document = origDocument;
  });

  it('clamps capture scale to [0.25, 2], downscales oversized image, and falls back when toBlob returns null', async () => {
    const stub = installDomStubs({
      naturalWidth: 3840,
      naturalHeight: 2160,
      toBlobResult: null,
    });
    const scales: number[] = [];
    const m = simpleModel();

    const smallViewer = {
      loaded: true,
      clientWidth: 200,
      clientHeight: 100,
      capturePng: (o: { scale?: number; includeOverlays?: boolean; transparent?: boolean }) => {
        expect(o.includeOverlays).toBe(true);
        expect(o.transparent).toBe(false);
        scales.push(o.scale ?? 0);
        return 'data:image/png;base64,iVBORw0KGgo=';
      },
    };
    const res1 = await captureRouteSnapshotView(smallViewer, m, { background: '#0f172a', maxLongEdge: 1920 });
    expect(scales[0]).toBe(2);
    expect(stub.createdCanvases[0].width).toBe(1920);
    expect(res1.pngBytes).toEqual(new Uint8Array([137, 80, 78, 71, 9, 8]));
    expect(res1.jpegDataUrl.startsWith('data:image/jpeg')).toBe(true);

    const hugeViewer = {
      loaded: true,
      clientWidth: 10000,
      clientHeight: 5000,
      capturePng: (o: { scale?: number }) => {
        scales.push(o.scale ?? 0);
        return 'data:image/png;base64,iVBORw0KGgo=';
      },
    };
    await captureRouteSnapshotView(hugeViewer, m, { background: '#0f172a', maxLongEdge: 1920 });
    expect(scales[1]).toBe(0.25);
  });

  it('chooses readable footer text contrast for dark vs light backgrounds and restores overlay visibility', async () => {
    const dark = installDomStubs({ naturalWidth: 800, naturalHeight: 600, toBlobResult: new Blob([new Uint8Array([137, 80, 78, 71])]) });
    let overlayVisible = false;
    const viewer = {
      loaded: true,
      clientWidth: 800,
      clientHeight: 600,
      getOverlaysVisible: () => overlayVisible,
      setOverlaysVisible: (v: boolean) => { overlayVisible = v; },
      capturePng: () => 'data:image/png;base64,iVBORw0KGgo=',
    };
    await captureRouteSnapshotView(viewer, simpleModel(), { background: '#0f172a' });
    expect(overlayVisible).toBe(false);
    expect(dark.drawnTexts.length).toBeGreaterThan(0);
    expect(dark.drawnTexts.every((t) => t.fillStyle === '#e2e8f0')).toBe(true);

    const light = installDomStubs({ naturalWidth: 800, naturalHeight: 600, toBlobResult: new Blob([new Uint8Array([137, 80, 78, 71])]) });
    await captureRouteSnapshotView(viewer, simpleModel(), { background: '#f1f5f9' });
    expect(light.drawnTexts.length).toBeGreaterThan(0);
    expect(light.drawnTexts.every((t) => t.fillStyle === '#0f172a')).toBe(true);
  });
});

describe('power-rail via info consistency', () => {
  it('info note excluded from warning counts; plane legend present', () => {
    const infoWarning = {
      kind: 'return-path-gap' as const,
      subject: '1.8V',
      severity: 'info' as const,
      message: 'power-rail via on 1.8V hop 1 (via TOP); '
        + 'reference coverage 56.3%; info only',
    };
    const m = model([
      leg({
        legId: 'rail', netName: '1.8V', warnings: [infoWarning],
        metrics: {
          ...metrics(10, 60, 0.01),
          returnPath: {
            worstSeverity: 'info', minCoveragePct: 56.3,
            totalUncoveredMm: 0, worstGapMm: 0,
            warningCount: 0, severeCount: 0, infoCount: 1,
            crossesSplitCount: 0, referenceTransitionCount: 0,
            estimated: true, diagnostics: [],
          },
        },
      }),
    ]);
    expect(m.warningCount).toBe(0);
    expect(m.warningLegCount).toBe(0);
    const md = serializeRouteSnapshotMarkdown(m, { includeImages: false });
    expect(md).toContain('Warnings: 0');
    expect(md).toContain('1 info note(s)');
    expect(md).toContain('power-rail via');
    expect(md).toContain(
      'plane hop — distributed copper, no single path (rings only)',
    );
    const deckJson = JSON.stringify(buildRouteSnapshotPdfDeck(m, null));
    expect(deckJson).toContain('[info] return-path-gap');
  });
});
