import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  copyToClipboard,
  CrossProjectExportError,
  deriveEcadForbiddenTokens,
  downloadBlobFile,
  downloadTextFile,
  exportResultMessage,
  inferExportFormat,
  mergePolicy,
  prepareBinaryExport,
  prepareTextExport,
  registerActiveExportContextProvider,
  scanExportForLeaks,
  scrubExportTokens,
  stricterClassification,
} from '../exportGateway';

const SHA = 'a'.repeat(64);
const OTHER_SHA = 'b'.repeat(64);

function setActive(
  redacted: boolean,
  classification: string,
  forbiddenTokens: string[] = [],
  sourceSha256: string | null = SHA,
  projectName = 'SECRET_PROJECT',
) {
  registerActiveExportContextProvider(() => ({
    policy: { redacted, classification, forbiddenTokens },
    projectIdentity: { projectName, sourceSha256 },
  }));
}

function stubDownloadEnv() {
  const clicks: Array<{ download: string; href: string }> = [];
  const blobs: Blob[] = [];
  const origCreate = globalThis.URL.createObjectURL;
  const origRevoke = globalThis.URL.revokeObjectURL;
  const origDocument = globalThis.document;

  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      blobs.push(blob);
      return `blob:mock-${blobs.length}`;
    },
    revokeObjectURL: vi.fn(),
  }));
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag !== 'a') throw new Error(`unexpected tag: ${tag}`);
      const a = {
        href: '',
        download: '',
        click() {
          clicks.push({ download: a.download, href: a.href });
        },
      };
      return a;
    },
  });

  return {
    clicks,
    blobs,
    restore() {
      globalThis.URL.createObjectURL = origCreate;
      globalThis.URL.revokeObjectURL = origRevoke;
      globalThis.document = origDocument;
    },
  };
}

afterEach(() => {
  registerActiveExportContextProvider(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('deriveEcadForbiddenTokens', () => {
  it('collects session, drawing/BOM filenames (with and without ext), SHA prefix, BOM, and ECO tokens', () => {
    const tokens = deriveEcadForbiddenTokens({
      activeSessionName: 'Flight PSU Rev C',
      bomFileName: 'FLIGHT_PSU_BOM.xlsx',
      schematicFileName: 'PSU_SCHEMATIC.pdf',
      pbaFileName: 'PSU_ASSEMBLY.pdf',
      baselineBomFileName: 'PSU_REV_A.csv',
      compareRevisedBomFileName: 'PSU_REV_B.csv',
      compareFileNames: ['PSU_REV_B_SCH.pdf'],
      sourceSha256: SHA,
      bomRows: [{ refDesList: ['U1', 'R42'], partNumber: 'LM317HVT', manufacturer: 'TI' }],
      ecoDiff: {
        changes: [
          {
            refDes: 'C99',
            status: 'pn-changed',
            oldPn: 'CAP-OLD',
            newPn: 'CAP-NEW',
            oldMfr: 'KEMET',
            newMfr: 'AVX',
            oldFind: '1',
            newFind: '2',
            oldDesc: '',
            newDesc: '',
          },
        ],
      },
    });
    expect(tokens).toContain('Flight PSU Rev C');
    expect(tokens).toContain('FLIGHT_PSU_BOM.xlsx');
    expect(tokens).toContain('FLIGHT_PSU_BOM');
    expect(tokens).toContain('PSU_SCHEMATIC');
    expect(tokens).toContain('PSU_ASSEMBLY');
    expect(tokens).toContain('PSU_REV_A');
    expect(tokens).toContain('PSU_REV_B');
    expect(tokens).toContain('PSU_REV_B_SCH');
    expect(tokens).toContain(SHA);
    expect(tokens).toContain(SHA.slice(0, 16));
    expect(tokens).toContain('U1');
    expect(tokens).toContain('LM317HVT');
    expect(tokens).toContain('C99');
    expect(tokens).toContain('CAP-NEW');
    expect(tokens).toContain('AVX');
  });
});

describe('scrubExportTokens & scanExportForLeaks', () => {
  it('deterministically aliases longest-first, respects short-token boundaries, and scrubs SHAs', () => {
    const policy = {
      redacted: true,
      classification: 'CONFIDENTIAL',
      forbiddenTokens: ['U1', 'FLIGHT_PSU', 'FLIGHT_PSU_REV_B'],
    };
    const input = `Board FLIGHT_PSU_REV_B and FLIGHT-PSU with U1, U1.3, U10, U100, sha=${SHA}`;
    const scrubbed = scrubExportTokens(input, policy);
    expect(scrubbed.text).not.toContain('FLIGHT_PSU_REV_B');
    expect(scrubbed.text).not.toContain('FLIGHT-PSU');
    expect(scrubbed.text).not.toContain(SHA);
    expect(scrubbed.text).toContain('TOK-001'); // FLIGHT_PSU_REV_B first
    expect(scrubbed.text).toContain('TOK-002'); // FLIGHT_PSU second
    expect(scrubbed.text).toContain('TOK-003.3'); // U1.3 matched
    expect(scrubbed.text).toContain('U10'); // boundary preserved
    expect(scrubbed.text).toContain('U100'); // boundary preserved
    expect(scrubbed.text).toContain('[REDACTED-SHA]');
    expect(scanExportForLeaks(scrubbed.text, policy).clean).toBe(true);
  });

  it('catches percent-encoded, double-encoded, and HTML-entity separator leaks', () => {
    const policy = {
      redacted: true,
      classification: 'CUI',
      forbiddenTokens: ['SECRET_BOARD'],
    };
    expect(scanExportForLeaks('leak=SECRET%5FBOARD', policy).clean).toBe(false);
    expect(scanExportForLeaks('leak=SECRET%255FBOARD', policy).clean).toBe(false);
    expect(scanExportForLeaks('leak=SECRET&#95;BOARD', policy).clean).toBe(false);
    expect(scanExportForLeaks('leak=SECRET_BOARD', { ...policy, redacted: false }).clean).toBe(true);
  });
});

describe('prepareTextExport & prepareBinaryExport', () => {
  it('redacted CSV/MD/JSON embed manifests, anonymize filenames, and avoid key false positives', () => {
    const policy = {
      redacted: true,
      classification: 'PUBLIC',
      forbiddenTokens: ['SECRET_BOARD', 'hash', 'classification'],
    };
    const projectIdentity = { projectName: 'SECRET_BOARD', sourceSha256: SHA };

    const csv = prepareTextExport(
      { format: 'csv', label: 'audit', policy, projectIdentity },
      'Col,Val\nName,SECRET_BOARD\n',
    );
    expect(csv.ok).toBe(true);
    if (csv.ok) {
      expect(csv.fileName).toMatch(/^redacted-csv-[0-9a-f]+\.csv$/);
      expect(csv.content).toContain('# export-manifest:');
      expect(csv.content).not.toContain('SECRET_BOARD');
    }

    const md = prepareTextExport(
      { format: 'md', label: 'bom-diff', policy, projectIdentity },
      '# Report\nSECRET_BOARD',
    );
    expect(md.ok).toBe(true);
    if (md.ok) {
      expect(md.fileName).toMatch(/^redacted-md-[0-9a-f]+\.md$/);
      expect(md.content).toContain('<!-- export-manifest:');
    }

    const json = prepareTextExport(
      { format: 'json', label: 'workspace', policy, projectIdentity },
      JSON.stringify({ project: 'SECRET_BOARD' }),
    );
    expect(json.ok).toBe(true);
    if (json.ok) {
      expect(json.fileName).toMatch(/^redacted-json-[0-9a-f]+\.json$/);
      const parsed = JSON.parse(json.content);
      expect(parsed._exportManifest.redacted).toBe(true);
      expect(parsed._exportManifest.sourceSha256).toBeNull();
    }
  });

  it('infers zip format and blocks binary formats fail-closed when redacted', () => {
    expect(inferExportFormat('packet.zip')).toBe('zip');
    for (const format of ['pdf', 'png', 'zip', 'pptx', 'glb'] as const) {
      const req = {
        format,
        label: 'packet',
        policy: { redacted: true, classification: 'CONFIDENTIAL', forbiddenTokens: [] },
        projectIdentity: { projectName: 'SECRET_BOARD', sourceSha256: SHA },
      };
      expect(prepareBinaryExport(req, new Uint8Array([1, 2, 3])).ok).toBe(false);
      const open = prepareBinaryExport(
        { ...req, policy: { ...req.policy, redacted: false } },
        new Uint8Array([1, 2, 3]),
      );
      expect(open.ok).toBe(true);
    }
  });
});

describe('classification monotonicity, cross-project abort, and download/clipboard helpers', () => {
  it('merges classification and redaction monotonically and fails closed on unknown markings', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(stricterClassification('PUBLIC', '')).toBe('PUBLIC');
    expect(stricterClassification('ITAR', 'Internal')).toBe('ITAR');
    expect(stricterClassification('ITAR', 'CUSTOM SECRET')).toBe('CUSTOM SECRET');
    expect(warn).toHaveBeenCalled();

    setActive(true, 'CONFIDENTIAL');
    const merged = mergePolicy({ policy: { redacted: false, classification: '' } });
    expect(merged.policy.redacted).toBe(true);
    expect(merged.policy.classification).toBe('CONFIDENTIAL');

    expect(() => mergePolicy({ sourceSha256: OTHER_SHA })).toThrow(CrossProjectExportError);
  });

  it('blocks redacted workspace JSON containing embedded PDFs and allows BOM-only redacted JSON', async () => {
    setActive(true, 'ITAR', ['SECRET_PROJECT', 'LM317HVT']);
    const env = stubDownloadEnv();
    try {
      const blocked = downloadTextFile(
        JSON.stringify({ bom: 'SECRET_PROJECT', schematic: 'base64pdf' }),
        'ecad-cross-probe-workspace.json',
        'application/json;charset=utf-8',
        { format: 'json', containsEmbeddedBinary: true, sourceSha256: SHA },
      );
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) expect(blocked.kind).toBe('policy');
      expect(env.clicks).toHaveLength(0);

      const allowed = downloadTextFile(
        JSON.stringify({ bom: 'SECRET_PROJECT', part: 'LM317HVT' }),
        'ecad-cross-probe-workspace.json',
        'application/json;charset=utf-8',
        { format: 'json', containsEmbeddedBinary: false, sourceSha256: SHA },
      );
      expect(allowed.ok).toBe(true);
      expect(env.clicks).toHaveLength(1);
      expect(env.clicks[0].download).toMatch(/^redacted-json-[0-9a-f]+\.json$/);
      const body = await env.blobs[0].text();
      expect(body).not.toContain('SECRET_PROJECT');
      expect(body).not.toContain('LM317HVT');
      expect(exportResultMessage(allowed, 'Exported workspace')).toContain('ITAR');

      const binBlocked = downloadBlobFile(
        new Blob([new Uint8Array([1, 2, 3])]),
        'drawing.pdf',
        { format: 'pdf', rawBytes: new Uint8Array([1, 2, 3]), sourceSha256: SHA },
      );
      expect(binBlocked.ok).toBe(false);
      expect(env.clicks).toHaveLength(1);
    } finally {
      env.restore();
    }
  });

  it('scrubs clipboard copies under redaction and aborts on workspace mismatch', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    setActive(true, 'CUI', ['SECRET_PROJECT', 'U42']);

    const okRes = await copyToClipboard('Audit SECRET_PROJECT ref U42', {
      format: 'md',
      sourceSha256: SHA,
    });
    expect(okRes.ok).toBe(true);
    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedText = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(copiedText).not.toContain('SECRET_PROJECT');
    expect(copiedText).not.toContain('U42');
    expect(copiedText).toContain('TOK-001');

    const stale = await copyToClipboard('Audit', { format: 'md', sourceSha256: OTHER_SHA });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.kind).toBe('cross-project');
    expect(writeText).toHaveBeenCalledTimes(1);
  });
});
