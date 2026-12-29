import { describe, expect, it } from 'vitest';
import {
  CROSS_PROBE_MAX_ROUTE_NETS,
  CROSS_PROBE_STORAGE_KEY,
  CROSS_PROBE_TTL_MS,
  boardHashForName,
  buildCrossProbeNavigation,
  capRouteNetNames,
  createCrossProbeAttemptGate,
  preferredCrossProbeBoardName,
  consumeCrossProbeHandoff,
  decodeCrossProbeHash,
  encodeCrossProbeHash,
  evaluateCrossProbeInbound,
  normalizeBoardStem,
  readCrossProbeInbound,
  stripCrossProbeFromHash,
  type CrossProbeRecord,
  type CrossProbeStorage,
} from '../utils/crossProbeHandoff';

const NOW = 1_800_000_000_000;

class FakeStorage implements CrossProbeStorage {
  map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
}

function outbound(
  storage: FakeStorage,
  input: Parameters<typeof buildCrossProbeNavigation>[0]['input'],
  redacted = false,
) {
  return buildCrossProbeNavigation({
    baseHref: '../ecad-cross-probe/index.html',
    input,
    redacted,
    storage,
    nowMs: NOW,
  });
}

function hashPayload(hash: string): Record<string, unknown> {
  const payload = new URLSearchParams(hash.replace(/^#/, '')).get('xp') ?? '';
  const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(b64)) as Record<string, unknown>;
}

describe('crossProbeHandoff board stem parity', () => {
  it('shared parity vector: PCB export, schematic, BOM, and plain names hash identically', () => {
    // Parity vector asserted verbatim in BOTH apps' suites. If stem
    // rules change, both copies of crossProbeHandoff.ts and both
    // vectors must change together.
    for (const name of [
      'C:\\Boards\\Telemetry_Controller_RevC-Full.xml',
      'Telemetry_Controller_Schematic_RevC.pdf',
      'telemetry-controller-bom.csv',
      'Telemetry Controller',
    ]) {
      expect(normalizeBoardStem(name)).toBe('telemetry-controller');
      expect(boardHashForName(name)).toBe('cc48467f8cb8c18b');
    }
    expect(boardHashForName('Other_Board_RevA.xml')).toBe('eaafc6c96820fec8');
    expect(boardHashForName('Widget_v2')).toBe(boardHashForName('Widget'));
    expect(boardHashForName('')).toBeNull();
    expect(boardHashForName(null)).toBeNull();
  });
});

describe('crossProbeHandoff encode/decode', () => {
  it('round-trips refdes and net handoffs; hash carries root only, never route nets', () => {
    const storage = new FakeStorage();
    const route = outbound(storage, {
      source: 'pcb-3d',
      kind: 'route-chain',
      netName: '+3V3',
      routeNetNames: ['+3V3', 'VBAT', 'GND'],
      boardName: 'Telemetry_Controller_RevC-Full.xml',
    });
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    const hash = route.url.slice(route.url.indexOf('#'));
    const payload = hashPayload(hash);
    expect(payload).toMatchObject({ v: 1, src: 'pcb-3d', k: 'route-chain', n: '+3V3', t: NOW });
    expect(JSON.stringify(payload)).not.toContain('VBAT');
    expect(JSON.stringify(payload)).not.toContain('Telemetry');
    const stored = JSON.parse(storage.getItem(CROSS_PROBE_STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    expect(stored.routeNetNames).toEqual(['+3V3', 'VBAT', 'GND']);
    expect(JSON.stringify(stored)).not.toContain('Telemetry');

    const decoded = decodeCrossProbeHash(hash, NOW);
    expect(decoded.status).toBe('ok');
    if (decoded.status === 'ok') {
      expect(decoded.record.netName).toBe('+3V3');
      expect(decoded.record.routeNetNames).toBeUndefined();
      expect(decoded.record.boardHash).toBe('cc48467f8cb8c18b');
    }

    const ref = outbound(new FakeStorage(), { source: 'ecad', kind: 'refdes', refDes: 'U12' });
    expect(ref.ok).toBe(true);
    if (ref.ok) {
      const d = decodeCrossProbeHash(ref.url.slice(ref.url.indexOf('#')), NOW);
      expect(d.status === 'ok' && d.record.refDes).toBe('U12');
    }
  });

  it('rejects payloads over 512 chars, v !== 1, malformed base64url, missing/expired/future t', () => {
    const big: CrossProbeRecord = {
      v: 1, source: 'pcb-3d', updatedAt: new Date(NOW).toISOString(), updatedAtMs: NOW,
      kind: 'net', netName: 'N'.repeat(600),
    };
    expect(encodeCrossProbeHash(big)).toBeNull();
    expect(decodeCrossProbeHash(`#xp=${'A'.repeat(513)}`, NOW).status).toBe('invalid');
    expect(decodeCrossProbeHash('#xp=!!!not-base64!!!', NOW).status).toBe('invalid');
    expect(decodeCrossProbeHash('#xp=A', NOW).status).toBe('invalid');

    const encodeRaw = (obj: unknown) =>
      `#xp=${btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
    expect(decodeCrossProbeHash(encodeRaw({ v: 2, src: 'ecad', k: 'net', n: 'GND', t: NOW }), NOW).status)
      .toBe('invalid');
    expect(decodeCrossProbeHash(encodeRaw({ v: 1, src: 'ecad', k: 'net', n: 'GND' }), NOW).status)
      .toBe('invalid');
    expect(decodeCrossProbeHash(
      encodeRaw({ v: 1, src: 'ecad', k: 'net', n: 'GND', t: NOW - CROSS_PROBE_TTL_MS - 1 }), NOW,
    ).status).toBe('expired');
    expect(decodeCrossProbeHash(
      encodeRaw({ v: 1, src: 'ecad', k: 'net', n: 'GND', t: NOW + 10 * 60 * 1000 }), NOW,
    ).status).toBe('invalid');
    expect(decodeCrossProbeHash('#tab=bom', NOW).status).toBe('none');
  });

  it('caps route nets at 64 unique in storage', () => {
    const names = Array.from({ length: 100 }, (_, i) => `NET${i % 80}`);
    const capped = capRouteNetNames(names, 'ROOT');
    expect(capped.length).toBe(CROSS_PROBE_MAX_ROUTE_NETS);
    expect(capped[0]).toBe('ROOT');
    expect(new Set(capped.map((n) => n.toUpperCase())).size).toBe(capped.length);
    const storage = new FakeStorage();
    const res = outbound(storage, {
      source: 'pcb-3d', kind: 'route-chain', netName: 'ROOT', routeNetNames: names,
    });
    expect(res.ok).toBe(true);
    const stored = JSON.parse(storage.getItem(CROSS_PROBE_STORAGE_KEY) ?? '{}') as { routeNetNames: string[] };
    expect(stored.routeNetNames.length).toBe(64);
  });
});

describe('crossProbeHandoff pending, TTL, consume-once', () => {
  it('stays pending with no board loaded, survives reload in TTL, consumes exactly once', () => {
    const storage = new FakeStorage();
    const nav = outbound(storage, {
      source: 'pcb-3d', kind: 'net', netName: 'GND', boardName: 'Telemetry Controller',
    });
    expect(nav.ok).toBe(true);
    if (!nav.ok) return;
    const hash = `${nav.url.slice(nav.url.indexOf('#'))}&tab=bom`;

    // No board loaded: pending, nothing consumed.
    const read1 = readCrossProbeInbound({ ownSource: 'ecad', hash, redacted: false, storage, nowMs: NOW + 1000 });
    expect(read1.status).toBe('pending');
    if (read1.status !== 'pending') return;
    const pendingDecision = evaluateCrossProbeInbound({
      record: read1.record, ownSource: 'ecad', redacted: false, ready: false,
      loadedBoardHashes: [], refDesExists: () => false, netExists: () => true, nowMs: NOW + 1000,
    });
    expect(pendingDecision).toEqual({ action: 'pending', consume: false });
    expect(storage.getItem(CROSS_PROBE_STORAGE_KEY)).not.toBeNull();

    // Reload within TTL: still pending with the original record.
    const read2 = readCrossProbeInbound({ ownSource: 'ecad', hash, redacted: false, storage, nowMs: NOW + 5000 });
    expect(read2.status).toBe('pending');

    // Board loaded and evaluated: consume once, strip only #xp.
    if (read2.status !== 'pending') return;
    const decision = evaluateCrossProbeInbound({
      record: read2.record, ownSource: 'ecad', redacted: false, ready: true,
      loadedBoardHashes: ['cc48467f8cb8c18b'],
      refDesExists: () => false, netExists: (n) => n.toUpperCase() === 'GND', nowMs: NOW + 6000,
    });
    expect(decision.action).toBe('highlight-net');
    expect(decision.consume).toBe(true);
    let replaced = '';
    consumeCrossProbeHandoff({
      storage,
      location: { pathname: '/ecad-cross-probe/index.html', search: '', hash },
      history: { replaceState: (_s: unknown, _t: string, url?: string | URL | null) => { replaced = String(url); } },
    });
    expect(storage.getItem(CROSS_PROBE_STORAGE_KEY)).toBeNull();
    expect(replaced).toBe('/ecad-cross-probe/index.html#tab=bom');
    expect(stripCrossProbeFromHash(hash)).toBe('#tab=bom');
    expect(readCrossProbeInbound({
      ownSource: 'ecad', hash: '#tab=bom', redacted: false, storage, nowMs: NOW + 7000,
    }).status).toBe('none');
  });

  it('expired handoff is rejected and storage-only expiry is cleared', () => {
    const storage = new FakeStorage();
    const nav = outbound(storage, { source: 'ecad', kind: 'refdes', refDes: 'U1' });
    expect(nav.ok).toBe(true);
    if (!nav.ok) return;
    const hash = nav.url.slice(nav.url.indexOf('#'));
    const late = NOW + CROSS_PROBE_TTL_MS + 1;
    expect(readCrossProbeInbound({
      ownSource: 'pcb-3d', hash, redacted: false, storage, nowMs: late,
    }).status).toBe('expired');
    // Storage-only (hash stripped by a reload race): cleared, none.
    expect(readCrossProbeInbound({
      ownSource: 'pcb-3d', hash: '', redacted: false, storage, nowMs: late,
    }).status).toBe('none');
    expect(storage.getItem(CROSS_PROBE_STORAGE_KEY)).toBeNull();
  });

  it('own-source handoff is left untouched for the target app', () => {
    const storage = new FakeStorage();
    const nav = outbound(storage, { source: 'pcb-3d', kind: 'net', netName: 'GND' });
    expect(nav.ok).toBe(true);
    if (!nav.ok) return;
    const hash = nav.url.slice(nav.url.indexOf('#'));
    expect(readCrossProbeInbound({
      ownSource: 'pcb-3d', hash, redacted: false, storage, nowMs: NOW,
    }).status).toBe('own');
    expect(storage.getItem(CROSS_PROBE_STORAGE_KEY)).not.toBeNull();
  });
});

describe('crossProbeHandoff mismatch and redaction', () => {
  it('board mismatch consumes with toast and never highlights a same-named net', () => {
    const storage = new FakeStorage();
    const nav = outbound(storage, {
      source: 'pcb-3d', kind: 'net', netName: 'GND', boardName: 'Telemetry Controller',
    });
    expect(nav.ok).toBe(true);
    if (!nav.ok) return;
    const read = readCrossProbeInbound({
      ownSource: 'ecad', hash: nav.url.slice(nav.url.indexOf('#')),
      redacted: false, storage, nowMs: NOW,
    });
    expect(read.status).toBe('pending');
    if (read.status !== 'pending') return;
    let highlighted: string | null = null;
    const decision = evaluateCrossProbeInbound({
      record: read.record, ownSource: 'ecad', redacted: false, ready: true,
      loadedBoardHashes: [boardHashForName('Other Board') ?? ''],
      refDesExists: () => true,
      netExists: () => true, // same-named GND exists on the wrong board
      nowMs: NOW,
    });
    if (decision.action === 'highlight-net') highlighted = decision.netName;
    expect(decision.action).toBe('mismatch');
    expect(decision.consume).toBe(true);
    expect(highlighted).toBeNull();
    expect(decision.action === 'mismatch' && decision.toast).toContain('different board');
  });

  it('outbound redaction refuses the write, clears stale handoff, and does not navigate', () => {
    const storage = new FakeStorage();
    storage.setItem(CROSS_PROBE_STORAGE_KEY, '{"stale":true}');
    const res = outbound(storage, {
      source: 'pcb-3d', kind: 'route-chain', netName: 'SECRET_NET',
      routeNetNames: ['SECRET_NET', 'OTHER'], boardName: 'Secret Board',
    }, true);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe('redacted');
      expect(res.toast).toContain('redaction');
      expect(res.toast).not.toContain('SECRET');
    }
    expect(storage.getItem(CROSS_PROBE_STORAGE_KEY)).toBeNull();
  });

  it('inbound redaction blocks apply; caller clears storage and strips #xp immediately', () => {
    const storage = new FakeStorage();
    const nav = outbound(storage, { source: 'ecad', kind: 'net', netName: 'GND' });
    expect(nav.ok).toBe(true);
    if (!nav.ok) return;
    const hash = nav.url.slice(nav.url.indexOf('#'));
    const read = readCrossProbeInbound({
      ownSource: 'pcb-3d', hash, redacted: true, storage, nowMs: NOW,
    });
    expect(read.status).toBe('blocked-redacted');
    let replaced = '';
    consumeCrossProbeHandoff({
      storage,
      location: { pathname: '/pcb-3d-viewer/index.html', search: '', hash },
      history: { replaceState: (_s: unknown, _t: string, url?: string | URL | null) => { replaced = String(url); } },
    });
    expect(storage.getItem(CROSS_PROBE_STORAGE_KEY)).toBeNull();
    expect(replaced).toBe('/pcb-3d-viewer/index.html');

    const decision = evaluateCrossProbeInbound({
      record: nav.record, ownSource: 'pcb-3d', redacted: true, ready: true,
      loadedBoardHashes: [], refDesExists: () => true, netExists: () => true, nowMs: NOW,
    });
    expect(decision.action).toBe('blocked-redacted');
    expect(decision.consume).toBe(true);
  });
});

describe('crossProbeHandoff existence semantics', () => {
  it('ECAD absent net: not-found decision leaves activeNet untouched', () => {
    let activeNet: string | null = 'PREVIOUS_NET';
    const record: CrossProbeRecord = {
      v: 1, source: 'pcb-3d', updatedAt: new Date(NOW).toISOString(), updatedAtMs: NOW,
      kind: 'net', netName: 'Missing_Net',
    };
    const schematicNets: Record<string, unknown[]> = { GND: [{}], PREVIOUS_NET: [{}] };
    const decision = evaluateCrossProbeInbound({
      record, ownSource: 'ecad', redacted: false, ready: true, loadedBoardHashes: [],
      refDesExists: () => false,
      netExists: (n) => Boolean(schematicNets[n.toUpperCase()]?.length),
      nowMs: NOW,
    });
    // Caller contract: setActiveNet only on highlight-net.
    if (decision.action === 'highlight-net') activeNet = decision.netName.toUpperCase();
    expect(decision.action).toBe('not-found');
    expect(activeNet).toBe('PREVIOUS_NET');
    expect(decision.action === 'not-found' && decision.toast).toContain('not found');
  });

  it('PCB absent refdes/net produce not-found toasts; present ones select/highlight', () => {
    const bomRefDes = new Set(['U1', 'R5']);
    const boardNets = new Set(['GND', '+3V3']);
    const base = {
      ownSource: 'pcb-3d' as const, redacted: false, ready: true, loadedBoardHashes: [],
      refDesExists: (r: string) => bomRefDes.has(r.toUpperCase()),
      netExists: (n: string) => boardNets.has(n.toUpperCase()),
      nowMs: NOW,
    };
    const mk = (partial: Partial<CrossProbeRecord>): CrossProbeRecord => ({
      v: 1, source: 'ecad', updatedAt: new Date(NOW).toISOString(), updatedAtMs: NOW,
      kind: 'refdes', ...partial,
    });
    const absentRef = evaluateCrossProbeInbound({ ...base, record: mk({ refDes: 'U99' }) });
    expect(absentRef.action).toBe('not-found');
    expect(absentRef.action === 'not-found' && absentRef.toast).toContain('U99');
    const presentRef = evaluateCrossProbeInbound({ ...base, record: mk({ refDes: 'u1' }) });
    expect(presentRef.action).toBe('select-refdes');
    const absentNet = evaluateCrossProbeInbound({
      ...base, record: mk({ kind: 'net', netName: 'NOPE' }),
    });
    expect(absentNet.action).toBe('not-found');
    expect(absentNet.action === 'not-found' && absentNet.toast).toContain('unchanged');
  });

  it('route-chain highlights first matching net with partial/truncated wording', () => {
    const storage = new FakeStorage();
    const routeNames = ['ROOT_MISSING', 'SECOND', ...Array.from({ length: 70 }, (_, i) => `N${i}`)];
    const nav = outbound(storage, {
      source: 'pcb-3d', kind: 'route-chain', netName: 'ROOT_MISSING', routeNetNames: routeNames,
    });
    expect(nav.ok).toBe(true);
    if (!nav.ok) return;
    const read = readCrossProbeInbound({
      ownSource: 'ecad', hash: nav.url.slice(nav.url.indexOf('#')),
      redacted: false, storage, nowMs: NOW,
    });
    expect(read.status).toBe('pending');
    if (read.status !== 'pending') return;
    expect(read.record.routeNetNames?.length).toBe(64);
    const decision = evaluateCrossProbeInbound({
      record: read.record, ownSource: 'ecad', redacted: false, ready: true,
      loadedBoardHashes: [], refDesExists: () => false,
      netExists: (n) => n.toUpperCase() === 'SECOND', nowMs: NOW,
    });
    expect(decision.action).toBe('highlight-net');
    if (decision.action === 'highlight-net') {
      expect(decision.netName).toBe('SECOND');
      expect(decision.toast).toContain('first match highlighted');
      expect(decision.toast).toContain('partial');
      expect(decision.toast).toContain('truncated');
    }
  });

  it('incompatible storage record never supplies route nets to a hash handoff', () => {
    const storage = new FakeStorage();
    // Stale route from an earlier selection, then a fresh hash-only link.
    outbound(storage, {
      source: 'pcb-3d', kind: 'route-chain', netName: 'OLD_ROOT',
      routeNetNames: ['OLD_ROOT', 'OLD_SECOND'],
    });
    const fresh: CrossProbeRecord = {
      v: 1, source: 'pcb-3d', updatedAt: new Date(NOW + 1000).toISOString(),
      updatedAtMs: NOW + 1000, kind: 'route-chain', netName: 'NEW_ROOT',
    };
    const hash = encodeCrossProbeHash(fresh);
    expect(hash).not.toBeNull();
    const read = readCrossProbeInbound({
      ownSource: 'ecad', hash: hash ?? '', redacted: false, storage, nowMs: NOW + 1000,
    });
    expect(read.status).toBe('pending');
    if (read.status === 'pending') {
      expect(read.record.routeNetNames).toBeUndefined();
      const decision = evaluateCrossProbeInbound({
        record: read.record, ownSource: 'ecad', redacted: false, ready: true,
        loadedBoardHashes: [], refDesExists: () => false,
        netExists: (n) => n === 'OLD_SECOND', nowMs: NOW + 1000,
      });
      expect(decision.action).toBe('not-found');
    }
  });
});

describe('crossProbeHandoff storage fallback + gating + board precedence', () => {
  it('storage null/throw still returns hash URL; route-chain degrades to root with note', () => {
    const noStorage = buildCrossProbeNavigation({
      baseHref: '../ecad-cross-probe/index.html',
      input: { source: 'pcb-3d', kind: 'net', netName: 'VBUS' },
      redacted: false, storage: null, nowMs: NOW,
    });
    expect(noStorage.ok).toBe(true);
    if (noStorage.ok) {
      expect(noStorage.degradedStorage).toBe(true);
      expect(noStorage.note).toContain('hash-only');
      const d = decodeCrossProbeHash(noStorage.url.slice(noStorage.url.indexOf('#')), NOW);
      expect(d.status === 'ok' && d.record.netName).toBe('VBUS');
      expect(d.status === 'ok' && d.record.degradedStorage).toBe(true);
    }
    const throwing: CrossProbeStorage = {
      getItem: () => null,
      setItem: () => { throw new Error('quota'); },
      removeItem: () => {},
    };
    const route = buildCrossProbeNavigation({
      baseHref: '../ecad-cross-probe/index.html',
      input: {
        source: 'pcb-3d', kind: 'route-chain', netName: 'VBUS',
        routeNetNames: ['VBUS', 'VCC'],
      },
      redacted: false, storage: throwing, nowMs: NOW,
    });
    expect(route.ok).toBe(true);
    if (route.ok) {
      expect(route.note).toContain('root net only');
      const read = readCrossProbeInbound({
        ownSource: 'ecad',
        hash: route.url.slice(route.url.indexOf('#')),
        redacted: false, storage: null, nowMs: NOW,
      });
      expect(read.status).toBe('pending');
      if (read.status === 'pending') {
        expect(read.record.routeNetNames).toBeUndefined();
        const decision = evaluateCrossProbeInbound({
          record: read.record, ownSource: 'ecad', redacted: false, ready: true,
          loadedBoardHashes: [],
          refDesExists: () => false,
          netExists: (n) => n === 'VBUS',
          nowMs: NOW,
        });
        expect(decision.action).toBe('highlight-net');
        if (decision.action === 'highlight-net') {
          expect(decision.toast).toContain('storage blocked at source; root net only');
        }
      }
    }
  });

  it('attempt gate suppresses unchanged slice churn, runs on change/force', () => {
    const gate = createCrossProbeAttemptGate();
    expect(gate.shouldRun('a')).toBe(true);
    expect(gate.shouldRun('a')).toBe(false);
    expect(gate.shouldRun('a')).toBe(false);
    expect(gate.shouldRun('b')).toBe(true);
    expect(gate.shouldRun('b', true)).toBe(true);
    expect(gate.shouldRun('b')).toBe(false);
  });

  it('boardName wins over generic rawXmlName for outbound identity', () => {
    expect(preferredCrossProbeBoardName({
      boardName: 'Controller_RevC', rawXmlName: 'export.xml', sampleId: 'sample',
    })).toBe('Controller_RevC');
    expect(preferredCrossProbeBoardName({
      boardName: null, rawXmlName: 'export.xml', sampleId: 'sample',
    })).toBe('export.xml');
    expect(preferredCrossProbeBoardName({})).toBeNull();
  });
});
