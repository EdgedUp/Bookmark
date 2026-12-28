import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeIpc2581Compatibility } from '../core/ipc2581Compatibility';
import { sanitizeIpc2581Stackup } from '../core/ipcStackupSanitizer';
import { parseIpc2581Stackup } from '../core/ipcStackupParser';
import { parseIpc2581Geometry } from '../core/ipcGeometryParser';
import { autoRouteWithStatus } from '../plugins/rework/reworkRouting';
import { createDefaultReworkMod } from '../plugins/rework/reworkData';
import { serializeSignalReportCsv, type SignalAnalysisResult } from '../plugins/signals/signalAnalyzer';
import { useViewerStore } from '../state/viewerStore';
import { isValidBoardKey, readBoardStorageJson, writeBoardStorageJson } from '../utils/boardStorage';
import {
  deriveBoardForbiddenTokens,
  prepareBinaryExport,
  prepareTextExport,
  scanExportForLeaks,
  scrubExportTokens,
} from '../utils/exportGateway';

describe('audit hardening — redaction, store undo, signals, routing, corpus', () => {
  it('scrubs forbidden tokens to deterministic aliases without mutating non-redacted exports', () => {
    const tokens = deriveBoardForbiddenTokens({
      boardName: 'AVIONICS_A1',
      rawXmlName: 'AVIONICS_A1_REV2.xml',
      sourceSha256: 'c'.repeat(64),
      author: 'Alice',
      revision: 'R2',
      nets: [{ name: 'CLK_100M' }],
      layers: [{ name: 'L1_SIG' }],
      bomRows: [{ refDes: 'U1', partNumber: 'PN-900', packageName: 'BGA256' }],
    });
    expect(tokens).toContain('Alice');
    expect(tokens).toContain('R2');
    expect(tokens).toContain('L1_SIG');
    expect(tokens).toContain('BGA256');

    const rawCsv = 'RefDes,Net,Layer,Pkg\nU1,CLK_100M,L1_SIG,BGA256\nU1,CLK_100M,L1_SIG,BGA256\n';
    // Non-redacted export must remain BYTE-IDENTICAL (no # comment header)
    const plain = prepareTextExport(
      {
        format: 'csv',
        label: 'bom',
        policy: { redacted: false, classification: 'Internal', forbiddenTokens: tokens },
        boardIdentity: { boardName: 'AVIONICS_A1', sourceSha256: 'c'.repeat(64) },
      },
      rawCsv,
    );
    expect(plain.ok).toBe(true);
    if (plain.ok) {
      expect(plain.content).toBe(rawCsv);
    }

    // Redacted export scrubs tokens deterministically (same token -> same alias)
    const red = prepareTextExport(
      {
        format: 'csv',
        label: 'AVIONICS_A1-bom',
        policy: { redacted: true, classification: 'RESTRICTED', forbiddenTokens: tokens },
        boardIdentity: { boardName: 'AVIONICS_A1', sourceSha256: 'c'.repeat(64) },
      },
      rawCsv,
    );
    expect(red.ok).toBe(true);
    if (red.ok) {
      expect(red.fileName).not.toContain('AVIONICS_A1');
      expect(red.content).not.toContain('CLK_100M');
      expect(red.content).not.toContain('L1_SIG');
      expect(red.content).not.toContain('BGA256');
      expect(red.content).toMatch(/^# export-manifest:/);
      // Verify deterministic alias reuse across repeated rows
      const lines = red.content.split('\n').filter((l) => l && !l.startsWith('#') && !l.startsWith('RefDes'));
      expect(lines[0]).toBe(lines[1]);
    }

    // Raw binary hash is a real 8-char FNV-1a hex digest, not byte length
    const bin = prepareBinaryExport(
      {
        format: 'glb',
        label: 'board',
        policy: { redacted: false, classification: 'Internal', forbiddenTokens: tokens },
        boardIdentity: { boardName: 'AVIONICS_A1', sourceSha256: 'c'.repeat(64) },
      },
      new Uint8Array([1, 2, 3, 4, 5]),
    );
    expect(bin.ok).toBe(true);
    if (bin.ok) {
      expect(bin.manifest.contentHashFnv1a).toMatch(/^[0-9a-f]{8}$/);
      expect(bin.manifest.contentHashFnv1a).not.toBe('5');
    }

    // Direct scrubExportTokens replaces raw SHA-256
    const shaScrub = scrubExportTokens(`sha=${'d'.repeat(64)}`, { redacted: true, classification: 'R', forbiddenTokens: [] });
    expect(shaScrub.text).toBe('sha=[REDACTED-SHA]');
  });

  it('stores redaction policy and clears session-scoped BOM/annotation undo on board switch', () => {
    const s = useViewerStore.getState();
    const id1 = s.beginSession('file', 'BoardA');
    s.setRedactionPolicy(true, 'CUI');
    expect(useViewerStore.getState().redactionEnabled).toBe(true);
    expect(useViewerStore.getState().redactionClassification).toBe('CUI');

    s.setBomUndoSnapshot({ sessionId: id1, rows: [], extraColumns: ['MPN'], fileName: 'prior.csv' });
    s.setAnnotationUndoSnapshot({ sessionId: id1, annotations: [] });
    expect(useViewerStore.getState().bomUndoSnapshot?.fileName).toBe('prior.csv');

    // Board switch must invalidate both undo snapshots
    s.beginSession('file', 'BoardB');
    expect(useViewerStore.getState().bomUndoSnapshot).toBeNull();
    expect(useViewerStore.getState().annotationUndoSnapshot).toBeNull();
  });

  it('labels signal CSV export headers as upper bounds and includes source', () => {
    const sample: SignalAnalysisResult = {
      nets: [{
        netId: 'n1',
        netName: 'CLK',
        pinCount: 2,
        segmentCount: 3,
        totalLengthMm: 12.5,
        avgWidthMm: 0.15,
        minWidthMm: 0.15,
        viaCount: 1,
        dcResistanceOhm: 0.04,
        propDelayPs: 80,
        perLayer: [],
        isEstimated: true,
      }],
      diffPairs: [],
      planeCrossings: [],
      totalTraceLengthMm: 12.5,
      totalVias: 1,
      isEstimated: true,
      source: 'ipc-total-copper',
    };
    const csv = serializeSignalReportCsv(sample);
    const header = csv.split('\n')[0];
    expect(header).toContain('Total Copper Upper Bound (mm)');
    expect(header).toContain('DC Resistance Upper Bound (ohm)');
    expect(header).toContain('Prop Delay Upper Bound (ps)');
    expect(header).toContain('Source');
    expect(csv).toContain('ipc-total-copper');
  });

  it('routes through-board rework legs independently on their own board sides', () => {
    const base = createDefaultReworkMod('TOP', 1);
    const mod = {
      ...base,
      side: 'TOP' as const,
      toSide: 'BOT' as const,
      fromPt: { xMm: 0, yMm: 0 },
      transitionViaPt: { xMm: 10, yMm: 0 },
      toPt: { xMm: 20, yMm: 0 },
      waypoints: [],
    };
    // Obstacle ONLY on BOT side blocking leg 2 (10,0 -> 20,0), completely clear on TOP
    const botWall = [
      { id: 'w1', label: 'N', kind: 'component' as const, side: 'BOT' as const, minXMm: 16, minYMm: 2, maxXMm: 24, maxYMm: 6, heightMm: 4 },
      { id: 'w2', label: 'S', kind: 'component' as const, side: 'BOT' as const, minXMm: 16, minYMm: -6, maxXMm: 24, maxYMm: -2, heightMm: 4 },
      { id: 'w3', label: 'E', kind: 'component' as const, side: 'BOT' as const, minXMm: 22, minYMm: -6, maxXMm: 26, maxYMm: 6, heightMm: 4 },
      { id: 'w4', label: 'W', kind: 'component' as const, side: 'BOT' as const, minXMm: 14, minYMm: -6, maxXMm: 18, maxYMm: 6, heightMm: 4 },
    ];
    const res = autoRouteWithStatus(mod, botWall);
    expect(res.status).toBe('blocked');
    expect(res.remainingHits).toBeGreaterThan(0);

    // Same wall on TOP side at x=15 only should NOT block leg 2 on BOT
    const wrongSideWall = botWall.map((o) => ({ ...o, side: 'TOP' as const }));
    const resClear = autoRouteWithStatus(mod, wrongSideWall);
    expect(resClear.status).toBe('clear');
  });

  it('preserves self-consistent >25mm thick stackup without crushing to 1.6mm', () => {
    const xml = `<IPC-2581 revision="B">
      <Content roleRef="Owner"><FunctionMode mode="FULL" level="3"/></Content>
      <Ecad name="ThickBackplane">
        <CadHeader units="MILLIMETER"/>
        <CadData>
          <Layer name="L1" layerFunction="CONDUCTOR" side="TOP"/>
          <Layer name="CORE1" layerFunction="DIELECTRIC" side="INTERNAL"/>
          <Layer name="L2" layerFunction="CONDUCTOR" side="BOTTOM"/>
          <Stackup overallThickness="30.0">
            <StackupLayer layerOrGroupRef="L1" thickness="0.1" sequence="1"/>
            <StackupLayer layerOrGroupRef="CORE1" thickness="29.8" sequence="2"/>
            <StackupLayer layerOrGroupRef="L2" thickness="0.1" sequence="3"/>
          </Stackup>
          <Step name="PCB">
            <Profile><Polygon><PolyBegin x="0" y="0"/><PolyStepSegment x="100" y="0"/><PolyStepSegment x="100" y="80"/><PolyStepSegment x="0" y="80"/><PolyStepSegment x="0" y="0"/></Polygon></Profile>
          </Step>
        </CadData>
      </Ecad>
    </IPC-2581>`;
    const compat = normalizeIpc2581Compatibility(xml);
    const san = sanitizeIpc2581Stackup(compat.xml);
    const stackup = parseIpc2581Stackup(san.xml);
    const geom = parseIpc2581Geometry(san.xml);
    expect(stackup.overallThicknessMm).toBeCloseTo(30.0, 2);
    expect(geom.conductorLayers).toEqual(['L1', 'L2']);
  });

  it('isolates same-name boards strictly by SHA-256 across namespaces', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
    };
    const shaA = 'a'.repeat(64);
    const shaB = 'b'.repeat(64);
    for (const ns of ['review', 'presentation', 'connectivity', 'annotations', 'assembly', 'drc-waivers']) {
      writeBoardStorageJson(ns, shaA, { who: 'A' }, storage);
      writeBoardStorageJson(ns, shaB, { who: 'B' }, storage);
      expect(readBoardStorageJson<{ who: string }>(ns, shaA, { storage })).toEqual({ who: 'A' });
      expect(readBoardStorageJson<{ who: string }>(ns, shaB, { storage })).toEqual({ who: 'B' });
      expect(writeBoardStorageJson(ns, 'default', { who: 'bad' }, storage).ok).toBe(false);
    }
    expect(isValidBoardKey('no-board')).toBe(false);
  });

  it('routes every navigator.clipboard.writeText call solely through exportPipeline.ts and wires setRedactionPolicy to UI', () => {
    const srcRoot = resolve(__dirname, '..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = resolve(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== '__tests__' && entry.name !== 'node_modules') walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = readFileSync(full, 'utf8');
          if (/clipboard\??\.writeText/.test(text)) hits.push(full.replace(srcRoot + '/', ''));
        }
      }
    };
    walk(srcRoot);
    expect(hits).toEqual(['utils/exportPipeline.ts']);

    const appText = readFileSync(resolve(srcRoot, 'App.tsx'), 'utf8');
    const toolbarText = readFileSync(resolve(srcRoot, 'components/TopToolbar.tsx'), 'utf8');
    expect(appText).toContain('onSetRedactionPolicy={state.setRedactionPolicy}');
    expect(toolbarText).toContain('id="globalRedactionToggle"');
  });
});

describe('scrubber manifest + separator variants', () => {
  it('separator variants scrub; classification token does not leak via manifest', async () => {
    const { prepareTextExport, scrubExportTokens } = await import('../utils/exportGateway');
    const policy = { redacted: true, classification: 'SECRET_BOARD ITAR', forbiddenTokens: ['SECRET_BOARD'] };
    const scrubbed = scrubExportTokens(
      'a SECRET-BOARD b SECRET BOARD c SECRET.BOARD d SECRET--BOARD e SECRET%5FBOARD f SECRETBOARD',
      policy,
    );
    expect(scrubbed.text).not.toMatch(/SECRET/i);
    const out = prepareTextExport(
      { format: 'md', label: 'x', policy, boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: null } },
      'hello SECRET-BOARD',
    );
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.content).not.toMatch(/SECRET/i);
      expect(out.manifest.classification).not.toMatch(/SECRET/i);
      expect(out.content).toContain('export-manifest:');
    }
    const json = prepareTextExport(
      { format: 'json', label: 'x', policy, boardIdentity: { boardName: 'B', sourceSha256: null } },
      JSON.stringify({ note: 'SECRET BOARD' }),
    );
    expect(json.ok).toBe(true);
    if (json.ok) expect(json.content).not.toMatch(/SECRET/i);
  });

  it('percent separator spellings scrub case-insensitively (%5F/%2D)', async () => {
    const { scrubExportTokens } = await import('../utils/exportGateway');
    const policy = { redacted: true, classification: 'Internal', forbiddenTokens: ['SECRET_BOARD'] };
    for (const spelling of [
      'SECRET%5FBOARD', 'SECRET%5fBOARD', 'SECRET%2DBOARD', 'SECRET%2dBOARD',
      'SECRET%20BOARD', 'SECRET&#95;BOARD', 'SECRET&#x5F;BOARD',
    ]) {
      const scrubbed = scrubExportTokens(`a ${spelling} b`, policy);
      expect(scrubbed.text, spelling).not.toMatch(/SECRET/i);
      expect(scrubbed.replacements, spelling).toBe(1);
    }
    // Separator-free token matches the percent-separated spelling too.
    const joined = scrubExportTokens('a SECRET%5FBOARD b', {
      redacted: true, classification: 'Internal', forbiddenTokens: ['SECRETBOARD'],
    });
    expect(joined.text).not.toMatch(/SECRET/i);
  });

  it('separator runs are bounded to four; longer runs fail closed in scan', async () => {
    const { prepareTextExport, scrubExportTokens } = await import('../utils/exportGateway');
    const policy = { redacted: true, classification: 'Internal', forbiddenTokens: ['SECRET_BOARD'] };
    // Four separators still scrub.
    expect(scrubExportTokens('a SECRET____BOARD b', policy).text).not.toMatch(/SECRET/i);
    // Five separators exceed the bounded {0,4} run: the scrubber leaves
    // it, and the scanner's squashed comparison blocks the export.
    const five = 'a SECRET_____BOARD b';
    expect(scrubExportTokens(five, policy).text).toContain('SECRET_____BOARD');
    expect(scanExportForLeaks(five, policy).clean).toBe(false);
    const out = prepareTextExport(
      { format: 'md', label: 'x', policy, boardIdentity: { boardName: 'B', sourceSha256: null } },
      five,
    );
    expect(out.ok).toBe(false);
  });

  it('short tokens (<6) scrub/scan only as whole words', async () => {
    const { prepareTextExport, scrubExportTokens } = await import('../utils/exportGateway');
    const policy = {
      redacted: true,
      classification: 'Internal',
      forbiddenTokens: ['hash', 'U99', 'GND', 'ABC12'],
    };
    // Inside JSON keys, identifiers, and base64-like substrings: clean,
    // unscrubbed, and exportable.
    const embedded = '{"hashValue":"xABC12y","note":"GNDPLANE U990 hashish"}';
    const scrubbedEmbedded = scrubExportTokens(embedded, policy);
    expect(scrubbedEmbedded.text).toBe(embedded);
    expect(scrubbedEmbedded.replacements).toBe(0);
    expect(scanExportForLeaks(embedded, policy)).toEqual({ clean: true, hits: [] });
    const out = prepareTextExport(
      { format: 'json', label: 'x', policy, boardIdentity: { boardName: 'B', sourceSha256: null } },
      embedded,
    );
    expect(out.ok).toBe(true);

    // Exact words still scrub and still scan as leaks.
    const exact = 'hash U99.1 GND ABC12';
    const scrubbedExact = scrubExportTokens(exact, policy);
    expect(scrubbedExact.text).not.toMatch(/hash|U99|GND|ABC12/i);
    expect(scrubbedExact.replacements).toBe(4);
    expect(scanExportForLeaks(exact, policy).hits).toEqual(
      expect.arrayContaining(['hash', 'U99', 'GND', 'ABC12']),
    );
    // Separator variant of a short token is still an exact-word hit.
    expect(scrubExportTokens('a H-A-S-H b', policy).text).not.toMatch(/H-A-S-H/i);
    expect(scanExportForLeaks('a H-A-S-H b', policy).hits).toContain('hash');
    expect(scanExportForLeaks('a hash%56alue b', policy).clean).toBe(true);

    // Six chars is not short: substring scrub/scan still applies.
    const six = { redacted: true, classification: 'Internal', forbiddenTokens: ['SECRET'] };
    expect(scrubExportTokens('SECRETARY', six).text).not.toMatch(/SECRET/i);
    expect(scanExportForLeaks('SECRETARY', six).clean).toBe(false);
  });

  it('manifest boilerplate keys do not false-positive the final scan', async () => {
    const { prepareTextExport } = await import('../utils/exportGateway');
    // Board tokens equal to manifest key names: clean content exports
    // in both summary-manifest and JSON-manifest formats.
    const policy = {
      redacted: true,
      classification: 'Internal',
      forbiddenTokens: ['classification', 'hash'],
    };
    for (const [format, content] of [
      ['md', 'hello'],
      ['csv', 'a,b'],
      ['json', JSON.stringify({ note: 'hello' })],
    ] as const) {
      const out = prepareTextExport(
        { format, label: 'x', policy, boardIdentity: { boardName: 'B', sourceSha256: null } },
        content,
      );
      expect(out.ok, format).toBe(true);
      if (out.ok) {
        expect(out.content).toContain('classification');
        // Summary manifest carries a literal "hash" key; the JSON
        // manifest spells it contentHashFnv1a.
        expect(out.content).toContain(format === 'json' ? 'contentHashFnv1a' : '"hash"');
      }
    }
    // A classification that is itself a forbidden token is scrubbed in
    // the manifest value, so the values scan stays clean.
    for (const token of ['classification', 'hash']) {
      const out = prepareTextExport(
        {
          format: 'md',
          label: 'x',
          policy: { redacted: true, classification: token, forbiddenTokens: [token] },
          boardIdentity: { boardName: 'B', sourceSha256: null },
        },
        'hello',
      );
      expect(out.ok, token).toBe(true);
      if (out.ok) {
        expect(out.manifest.classification).toBe('TOK-001');
        expect(out.content).not.toContain(`"classification":"${token}"`);
      }
    }
  });
});
