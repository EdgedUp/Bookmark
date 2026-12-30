import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACTIVE_BOM_SHARED_KEY,
  APP_STORAGE_KEYS,
  clearAppCacheStorage,
  clearAppLocalStorage,
  CROSS_PROBE_SHARED_KEY,
  getLocalStorageUsageSummary,
  loadModelSourcePrefs,
  readAppStorage,
  removeModelSourcePref,
  saveModelSourcePref,
  THEME_SHARED_KEY,
  writeAppStorage,
  type StorageLike,
} from '../utils/appStorage';
import { ACTIVE_BOM_STORAGE_KEY } from '../utils/activeBomHandoff';
import { CROSS_PROBE_STORAGE_KEY } from '../utils/crossProbeHandoff';
import { THEME_STORAGE_KEY } from '../utils/themeSync';
import { loadStepDetailPreset, saveStepDetailPreset, STEP_DETAIL_STORAGE_KEY } from '../plugins/models/stepMesh';
import {
  prepareTextExport,
  registerActiveExportContextProvider,
} from '../utils/exportGateway';
import {
  buildImportReport,
  IMPORT_REPORT_REDACTION_DECISIONS,
  redactImportReport,
  serializeRedactedImportReportJson,
  type ImportReport,
} from '../core/importReport';
import {
  ANALYSIS_IDB_MAX_BYTES,
  ANALYSIS_IDB_MAX_ENTRIES,
  closeAnalysisCacheConnection,
  getAnalysisCacheStats,
  idbClearAnalysisCache,
  loadPersistedConnectivityGraph,
  savePersistedConnectivityGraph,
} from '../core/analysisIdbCache';
import type { ConnectivityGraph } from '../plugins/connectivity/connectivity';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & { dump: () => Record<string, string> } {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

function createFakeIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>();
  const makeRequest = <T>(run: () => T) => {
    const req: {
      result: T | undefined;
      onsuccess: ((ev: unknown) => void) | null;
      onerror: ((ev: unknown) => void) | null;
      onupgradeneeded: ((ev: unknown) => void) | null;
      onblocked: ((ev: unknown) => void) | null;
    } = { result: undefined, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    queueMicrotask(() => {
      req.result = run();
      req.onsuccess?.({});
    });
    return req;
  };
  const db = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore: (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
    },
    close: () => {},
    transaction: (names: string | string[]) => {
      const list = Array.isArray(names) ? names : [names];
      for (const n of list) if (!stores.has(n)) stores.set(n, new Map());
      let pending = 0;
      let doneSent = false;
      const tx = {
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onabort: null as (() => void) | null,
        objectStore: (name: string) => {
          const map = stores.get(name)!;
          const finish = () => {
            pending -= 1;
            if (pending <= 0 && !doneSent) {
              doneSent = true;
              queueMicrotask(() => tx.oncomplete?.());
            }
          };
          return {
            get: (key: string) => {
              pending += 1;
              const req = makeRequest(() => map.get(key));
              const orig = req.onsuccess;
              req.onsuccess = (ev) => {
                orig?.(ev);
                finish();
              };
              queueMicrotask(finish);
              return req;
            },
            put: (value: { key: string }) => {
              pending += 1;
              map.set(value.key, value);
              const req = makeRequest(() => value.key);
              queueMicrotask(finish);
              return req;
            },
            delete: (key: string) => {
              pending += 1;
              map.delete(key);
              const req = makeRequest(() => undefined);
              queueMicrotask(finish);
              return req;
            },
            clear: () => {
              pending += 1;
              map.clear();
              const req = makeRequest(() => undefined);
              queueMicrotask(finish);
              return req;
            },
            getAll: () => {
              pending += 1;
              const req = makeRequest(() => [...map.values()]);
              queueMicrotask(finish);
              return req;
            },
          };
        },
      };
      queueMicrotask(() => {
        if (pending === 0 && !doneSent) {
          doneSent = true;
          tx.oncomplete?.();
        }
      });
      return tx;
    },
  };
  return {
    stores,
    indexedDB: {
      open: () => {
        const req: {
          result: typeof db;
          onupgradeneeded: (() => void) | null;
          onsuccess: (() => void) | null;
          onerror: (() => void) | null;
          onblocked: (() => void) | null;
        } = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
        queueMicrotask(() => {
          req.onupgradeneeded?.();
          req.onsuccess?.();
        });
        return req;
      },
      deleteDatabase: () => {
        stores.clear();
        const req: { onsuccess: (() => void) | null; onerror: (() => void) | null; onblocked: (() => void) | null } = {
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    },
  };
}

function shaFor(n: number): string {
  return n.toString(16).padStart(64, 'a');
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  registerActiveExportContextProvider(null);
  closeAnalysisCacheConnection();
});

describe('appStorage', () => {
  it('keeps shared cross-app key constants identical to their owning modules', () => {
    expect(THEME_SHARED_KEY).toBe(THEME_STORAGE_KEY);
    expect(ACTIVE_BOM_SHARED_KEY).toBe(ACTIVE_BOM_STORAGE_KEY);
    expect(CROSS_PROBE_SHARED_KEY).toBe(CROSS_PROBE_STORAGE_KEY);
  });

  it('writes and reads versioned { v, data } envelopes and validates schema', () => {
    const storage = createMemoryStorage();
    const spec = {
      version: 2,
      defaultValue: { count: 0 },
      validate: (raw: unknown): raw is { count: number } =>
        typeof raw === 'object' && raw !== null && typeof (raw as { count?: unknown }).count === 'number',
      migrate: (oldVersion: number, raw: unknown) =>
        oldVersion === 1 && typeof raw === 'number' ? { count: raw } : null,
    };

    expect(writeAppStorage('dla-pcb3d-test-v2', { count: 42 }, 2, storage).ok).toBe(true);
    expect(JSON.parse(storage.getItem('dla-pcb3d-test-v2')!)).toEqual({ v: 2, data: { count: 42 } });
    expect(readAppStorage('dla-pcb3d-test-v2', spec, storage)).toEqual({ count: 42 });

    // Corrupt JSON -> default
    storage.setItem('dla-pcb3d-test-v2', '{not valid json');
    expect(readAppStorage('dla-pcb3d-test-v2', spec, storage)).toEqual({ count: 0 });

    // Wrong version with migrate -> upgraded
    storage.setItem('dla-pcb3d-test-v2', JSON.stringify({ v: 1, data: 7 }));
    expect(readAppStorage('dla-pcb3d-test-v2', spec, storage)).toEqual({ count: 7 });

    // Unknown old version without matching migrate -> default
    storage.setItem('dla-pcb3d-test-v2', JSON.stringify({ v: 99, data: 'legacy' }));
    expect(readAppStorage('dla-pcb3d-test-v2', spec, storage)).toEqual({ count: 0 });

    // Same version but invalid data shape -> default
    storage.setItem('dla-pcb3d-test-v2', JSON.stringify({ v: 2, data: { count: 'nope' } }));
    expect(readAppStorage('dla-pcb3d-test-v2', spec, storage)).toEqual({ count: 0 });
  });

  it('reports quota errors cleanly via safeStorageSet', () => {
    const quotaStorage: StorageLike = {
      length: 0,
      key: () => null,
      getItem: () => null,
      removeItem: () => {},
      setItem: () => {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };
    const res = writeAppStorage('dla-pcb3d-quota-v1', { big: true }, 1, quotaStorage);
    expect(res.ok).toBe(false);
    expect(res.quotaExceeded).toBe(true);
  });

  it('upgrades legacy stepDetail plain-string value and writes versioned envelope', () => {
    const storage = createMemoryStorage({ [STEP_DETAIL_STORAGE_KEY]: 'ultra' });
    vi.stubGlobal('window', { localStorage: storage });
    vi.stubGlobal('localStorage', storage);
    expect(loadStepDetailPreset()).toBe('ultra');
    expect(saveStepDetailPreset('high')).toBe(true);
    expect(JSON.parse(storage.getItem(STEP_DETAIL_STORAGE_KEY)!)).toEqual({ v: 1, data: 'high' });
    expect(loadStepDetailPreset()).toBe('high');
  });

  it('migrates legacy pcb3d-model-source:* keys and cleans them up on update/remove', () => {
    const storage = createMemoryStorage({
      'pcb3d-model-source:QFN-16': 'kicad',
      [APP_STORAGE_KEYS.modelSourcePrefs]: JSON.stringify({ v: 1, data: { 'SOIC-8': 'vault' } }),
    });
    expect(loadModelSourcePrefs(storage)).toEqual({ 'QFN-16': 'kicad', 'SOIC-8': 'vault' });
    expect(saveModelSourcePref('QFN-16', 'original', storage).ok).toBe(true);
    expect(storage.getItem('pcb3d-model-source:QFN-16')).toBeNull();
    expect(loadModelSourcePrefs(storage)).toEqual({ 'QFN-16': 'original', 'SOIC-8': 'vault' });
    expect(removeModelSourcePref('QFN-16', storage)).toBe(true);
    expect(loadModelSourcePrefs(storage)).toEqual({ 'SOIC-8': 'vault' });
  });

  it('clears only viewer-owned localStorage keys and preserves other apps & shared keys by default', () => {
    const storage = createMemoryStorage({
      'dla-pcb3d-first-run-hint-v1': '{"v":1,"data":true}',
      'dla-pcb3d::v1::workspace::abc': '{"v":1,"data":{}}',
      'pcb3d-model-source:R0603': 'procedural',
      'pcb3d-package-verifier-waivers-v1': '[]',
      'dla-milspec-pcb3d-lighting-v1': '{}',
      [THEME_SHARED_KEY]: 'dark',
      [ACTIVE_BOM_SHARED_KEY]: '{"version":1}',
      [CROSS_PROBE_SHARED_KEY]: '{"version":1}',
      'dla_lessons_overlay_v1': '{"keep":true}',
      'unrelated-app-key': 'keep',
    });

    const summary = getLocalStorageUsageSummary(storage);
    expect(summary.appKeyCount).toBe(5);
    expect(summary.sharedKeyCount).toBe(3);

    const scoped = clearAppLocalStorage({ storage });
    expect(scoped.removedKeys).toHaveLength(5);
    expect(scoped.skippedSharedKeys.sort()).toEqual([
      ACTIVE_BOM_SHARED_KEY,
      CROSS_PROBE_SHARED_KEY,
      THEME_SHARED_KEY,
    ].sort());
    expect(storage.getItem(THEME_SHARED_KEY)).toBe('dark');
    expect(storage.getItem(ACTIVE_BOM_SHARED_KEY)).toBe('{"version":1}');
    expect(storage.getItem('dla_lessons_overlay_v1')).toBe('{"keep":true}');
    expect(storage.getItem('unrelated-app-key')).toBe('keep');

    const withShared = clearAppLocalStorage({ storage, includeSharedKeys: true });
    expect(withShared.removedKeys.sort()).toEqual([
      ACTIVE_BOM_SHARED_KEY,
      CROSS_PROBE_SHARED_KEY,
      THEME_SHARED_KEY,
    ].sort());
    expect(storage.getItem('dla_lessons_overlay_v1')).toBe('{"keep":true}');
    expect(storage.getItem('unrelated-app-key')).toBe('keep');
  });

  it('clears only app-owned Cache Storage buckets and leaves suite-wide SW cache intact', async () => {
    const cacheNames = new Set([
      'dla-milspec-finder-abcd1234',
      'pcb-3d-temp-cache',
      'dla-pcb3d-assets-v1',
    ]);
    const fakeCaches = {
      keys: async () => [...cacheNames],
      delete: async (name: string) => cacheNames.delete(name),
    };
    const deleted = await clearAppCacheStorage(fakeCaches);
    expect(deleted.sort()).toEqual(['dla-pcb3d-assets-v1', 'pcb-3d-temp-cache']);
    expect([...cacheNames]).toEqual(['dla-milspec-finder-abcd1234']);
  });

  it('keeps direct localStorage. calls confined to themeSync.ts in source files', () => {
    const srcRoot = path.resolve(__dirname, '..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === '__tests__') continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          const lines = text.split(/\r?\n/);
          lines.forEach((line, idx) => {
            const trimmed = line.trim();
            if (trimmed.startsWith('*') || trimmed.startsWith('//')) return;
            if (/(?:^|[^.\w]|(?:window|globalThis)\.)localStorage\./.test(line)) {
              hits.push(`${path.relative(srcRoot, full).replace(/\\/g, '/')}:${idx + 1}`);
            }
          });
        }
      }
    };
    walk(srcRoot);
    expect(hits.every((h) => h.startsWith('utils/themeSync.ts:'))).toBe(true);
  });
});

describe('analysisIdbCache LRU and byte cap', () => {
  it('evicts least-recently-used entry under entry cap and tracks byte stats', async () => {
    const fake = createFakeIndexedDb();
    vi.stubGlobal('indexedDB', fake.indexedDB);
    let clock = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 100));

    const makeGraph = (tag: string) => ({ nets: [], tag } as unknown as ConnectivityGraph);
    for (let i = 1; i <= ANALYSIS_IDB_MAX_ENTRIES; i += 1) {
      await savePersistedConnectivityGraph(shaFor(i), makeGraph(`b${i}`));
    }
    // Touch entry 1 so entry 2 becomes the least-recently-used.
    expect(await loadPersistedConnectivityGraph(shaFor(1))).not.toBeNull();
    await new Promise((r) => setTimeout(r, 10));

    // Insert entry 7 -> should evict entry 2, NOT entry 1.
    await savePersistedConnectivityGraph(shaFor(7), makeGraph('b7'));
    expect(await loadPersistedConnectivityGraph(shaFor(1))).not.toBeNull();
    expect(await loadPersistedConnectivityGraph(shaFor(2))).toBeNull();
    expect(await loadPersistedConnectivityGraph(shaFor(7))).not.toBeNull();

    const stats = await getAnalysisCacheStats();
    expect(stats.available).toBe(true);
    expect(stats.connectivityEntries).toBe(ANALYSIS_IDB_MAX_ENTRIES);
    expect(stats.totalBytes).toBeGreaterThan(0);
    expect(stats.maxBytes).toBe(ANALYSIS_IDB_MAX_BYTES);

    await idbClearAnalysisCache();
    expect((await getAnalysisCacheStats()).entryCount).toBe(0);
  });

  it('evicts older entries when combined cache exceeds ANALYSIS_IDB_MAX_BYTES', async () => {
    const fake = createFakeIndexedDb();
    vi.stubGlobal('indexedDB', fake.indexedDB);
    let clock = 10_000;
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 100));

    const bigPayload = 'x'.repeat(12 * 1024 * 1024); // 12 MiB each -> 3 entries = 36 MiB > 32 MiB cap
    const makeBig = () => ({ nets: [], blob: bigPayload } as unknown as ConnectivityGraph);
    await savePersistedConnectivityGraph(shaFor(1), makeBig());
    await savePersistedConnectivityGraph(shaFor(2), makeBig());
    await savePersistedConnectivityGraph(shaFor(3), makeBig());

    const stats = await getAnalysisCacheStats();
    expect(stats.totalBytes).toBeLessThanOrEqual(ANALYSIS_IDB_MAX_BYTES);
    expect(await loadPersistedConnectivityGraph(shaFor(1))).toBeNull();
    expect(await loadPersistedConnectivityGraph(shaFor(3))).not.toBeNull();
  });
});

describe('ExportGateway opaque guard & ImportReport redaction drift audit', () => {
  const redactedPolicy = {
    redacted: true,
    classification: 'CUI',
    forbiddenTokens: ['SECRET-BOARD-ALPHA', 'ACME_VENDOR'],
  };
  const identity = {
    boardName: 'SECRET-BOARD-ALPHA',
    sourceSha256: 'a'.repeat(64),
  };

  it('fails closed on binary formats, NUL bytes, data URLs, large base64 blobs, and invalid JSON', () => {
    expect(
      prepareTextExport({ format: 'zip', label: 'bundle', policy: redactedPolicy, boardIdentity: identity }, 'ok').ok,
    ).toBe(false);
    expect(
      prepareTextExport({ format: 'png', label: 'shot', policy: redactedPolicy, boardIdentity: identity }, 'ok').ok,
    ).toBe(false);
    expect(
      prepareTextExport({ format: 'txt', label: 'nul', policy: redactedPolicy, boardIdentity: identity }, 'a\0b').ok,
    ).toBe(false);
    expect(
      prepareTextExport(
        { format: 'json', label: 'vault', policy: redactedPolicy, boardIdentity: identity },
        JSON.stringify({ url: 'data:image/png;base64,iVBORw0KGgo=' }),
      ).ok,
    ).toBe(false);
    expect(
      prepareTextExport(
        { format: 'json', label: 'b64', policy: redactedPolicy, boardIdentity: identity },
        JSON.stringify({ blob: 'A'.repeat(600) }),
      ).ok,
    ).toBe(false);
    expect(
      prepareTextExport(
        { format: 'json', label: 'bad', policy: redactedPolicy, boardIdentity: identity },
        '{broken json',
      ).ok,
    ).toBe(false);
  });

  it('matches ImportReport top-level keys to IMPORT_REPORT_REDACTION_DECISIONS (drift guard)', () => {
    const report = buildImportReport({
      boardName: 'SECRET-BOARD-ALPHA',
      fileName: 'secret-design-rev4.xml',
      conversionDiagnostics: null,
      stackupSanitization: null,
      conformanceReport: {
        counts: { error: 0, warning: 1, info: 0 },
        vendor: { label: 'ACME_VENDOR CAD' },
        revision: 'C',
        findings: [],
      } as unknown as Parameters<typeof buildImportReport>[0]['conformanceReport'],
    });
    expect(Object.keys(report).sort()).toEqual(Object.keys(IMPORT_REPORT_REDACTION_DECISIONS).sort());
  });

  it('drops unmapped extra fields, scrubs filename stem/vendor/revision, and merges active forbidden tokens', () => {
    registerActiveExportContextProvider(() => ({
      policy: redactedPolicy,
      boardIdentity: identity,
    }));
    const report = buildImportReport({
      boardName: 'SECRET-BOARD-ALPHA',
      fileName: 'secret-design-rev4.xml',
      conversionDiagnostics: null,
      stackupSanitization: {
        unit: 'MILLIMETER',
        layerCount: 2,
        copperLayerCount: 2,
        dielectricLayerCount: 0,
        functionCounts: {},
        stackupEntryCount: 2,
        uniqueStackupLayerCount: 2,
        duplicateStackupEntryCount: 0,
        overallRawThickness: 1.6,
        overallThicknessMm: 1.6,
        rawTotalThickness: 1.6,
        rawTotalThicknessMm: 1.6,
        repairedTotalThicknessMm: 1.6,
        rawToOverallRatio: 1,
        medianCopperRawThickness: 0.035,
        medianCopperThicknessMm: 0.035,
        medianDielectricThicknessMm: null,
        synthesizedDielectricCount: 0,
        synthesizedDielectricThicknessMm: null,
        appliedScale: null,
        appliedScaleReason: null,
        repaired: false,
        scaleCandidates: [],
        layers: [],
        issues: [
          {
            code: 'copper-function-normalized',
            layerName: 'SECRET_LAYER_TOP',
            message: 'Updated SECRET_LAYER_TOP in secret-design-rev4 from ACME_VENDOR',
          },
        ],
        diagnosticsText: '',
      },
      conformanceReport: {
        counts: { error: 0, warning: 0, info: 0 },
        vendor: { label: 'ACME_VENDOR' },
        revision: 'REV-X9',
        findings: [],
      } as unknown as Parameters<typeof buildImportReport>[0]['conformanceReport'],
    });
    const contaminated = {
      ...report,
      unexpectedSecretField: 'TOP_SECRET_LEAK',
    } as ImportReport;

    const redacted = redactImportReport(contaminated) as Record<string, unknown>;
    expect('unexpectedSecretField' in redacted).toBe(false);
    expect(redacted.boardName).toBe('REDACTED_BOARD');
    expect(redacted.fileName).toBe('REDACTED_FILE');
    const serialized = serializeRedactedImportReportJson(contaminated, {
      policy: { forbiddenTokens: ['EXTRA_CALLER_TOKEN'] },
    });
    expect(serialized.ok).toBe(true);
    if (serialized.ok) {
      expect(serialized.json).not.toContain('TOP_SECRET_LEAK');
      expect(serialized.json).not.toContain('SECRET-BOARD-ALPHA');
      expect(serialized.json).not.toContain('secret-design-rev4');
      expect(serialized.json).not.toContain('SECRET_LAYER_TOP');
      expect(serialized.json).not.toContain('ACME_VENDOR');
      expect(serialized.json).not.toContain('REV-X9');
    }
  });
});
