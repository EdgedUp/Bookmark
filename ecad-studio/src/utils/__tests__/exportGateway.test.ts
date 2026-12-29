import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  copyToClipboard,
  CrossProjectExportError,
  deriveEcadForbiddenTokens,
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

const FP = '1a2b3c4d';
const OTHER_FP = '9f8e7d6c';
const RAW_SHA = 'a'.repeat(64);

function setActive(
  redacted: boolean,
  classification: string,
  forbiddenTokens: string[] = [],
  sourceFingerprint: string | null = FP,
  projectName = 'SECRET_PROJECT',
) {
  registerActiveExportContextProvider(() => ({
    policy: { redacted, classification, forbiddenTokens },
    projectIdentity: { projectName, sourceFingerprint },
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
  it('collects session, filenames, fingerprint, BOM/ECO descriptions, and orphan tokens', () => {
    const tokens = deriveEcadForbiddenTokens({
      activeSessionName: 'Flight PSU Rev C',
      bomFileName: 'FLIGHT_PSU_BOM.xlsx',
      schematicFileName: 'PSU_SCHEMATIC.pdf',
      pbaFileName: 'PSU_ASSEMBLY.pdf',
      baselineBomFileName: 'PSU_REV_A.csv',
      compareRevisedBomFileName: 'PSU_REV_B.csv',
      compareFileNames: ['PSU_REV_B_SCH.pdf'],
      sourceFingerprint: FP,
      bomRows: [{
        refDesList: ['U1', 'R42'],
        partNumber: 'LM317HVT',
        manufacturer: 'TI',
        description: 'RAD_HARD_LDO_REG',
      }],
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
            oldDesc: 'OLD_BYPASS_CAP',
            newDesc: 'NEW_BYPASS_CAP',
          },
        ],
      },
      orphanTokens: [
        { token: 'CLK_SYS_200M' },
        { token: 'DWG_9981_A' },
      ],
    });
    expect(tokens).toContain('Flight PSU Rev C');
    expect(tokens).toContain('FLIGHT_PSU_BOM.xlsx');
    expect(tokens).toContain('FLIGHT_PSU_BOM');
    expect(tokens).toContain('PSU_SCHEMATIC');
    expect(tokens).toContain('PSU_ASSEMBLY');
    expect(tokens).toContain('PSU_REV_A');
    expect(tokens).toContain('PSU_REV_B');
    expect(tokens).toContain('PSU_REV_B_SCH');
    expect(tokens).toContain(FP);
    expect(tokens).toContain('U1');
    expect(tokens).toContain('LM317HVT');
    expect(tokens).toContain('RAD_HARD_LDO_REG');
    expect(tokens).toContain('C99');
    expect(tokens).toContain('CAP-NEW');
    expect(tokens).toContain('AVX');
    expect(tokens).toContain('OLD_BYPASS_CAP');
    expect(tokens).toContain('NEW_BYPASS_CAP');
    expect(tokens).toContain('CLK_SYS_200M');
    expect(tokens).toContain('DWG_9981_A');
  });

  it('scrubs orphan net/drawing tokens and BOM descriptions from redacted audit CSV/MD', () => {
    const tokens = deriveEcadForbiddenTokens({
      bomRows: [{ refDesList: ['U1'], partNumber: 'LM317HVT', manufacturer: 'TI', description: 'FLIGHT_REGULATOR' }],
      orphanTokens: [{ token: 'BUS_HV_SECRET' }, { token: 'DWG_4042' }],
    });
    const policy = { redacted: true, classification: 'CUI', forbiddenTokens: tokens };
    const csv = 'Category,Token,PartNumber,Page,Details\nOrphan in Schematic,BUS_HV_SECRET,,2,\nOrphan in PBA,DWG_4042,,1,FLIGHT_REGULATOR';
    const prepared = prepareTextExport(
      { format: 'csv', label: 'audit', policy, projectIdentity: { projectName: 'P', sourceFingerprint: FP } },
      csv,
    );
    expect(prepared.ok).toBe(true);
    if (prepared.ok) {
      expect(prepared.content).not.toContain('BUS_HV_SECRET');
      expect(prepared.content).not.toContain('DWG_4042');
      expect(prepared.content).not.toContain('FLIGHT_REGULATOR');
      expect(scanExportForLeaks(prepared.content, policy).clean).toBe(true);
    }
  });
});

describe('scrubExportTokens & scanExportForLeaks', () => {
  it('deterministically aliases longest-first, respects short-token boundaries, and scrubs SHAs', () => {
    const policy = {
      redacted: true,
      classification: 'CONFIDENTIAL',
      forbiddenTokens: ['U1', 'FLIGHT_PSU', 'FLIGHT_PSU_REV_B'],
    };
    const input = `Board FLIGHT_PSU_REV_B and FLIGHT-PSU with U1, U1.3, U10, U100, sha=${RAW_SHA}`;
    const scrubbed = scrubExportTokens(input, policy);
    expect(scrubbed.text).not.toContain('FLIGHT_PSU_REV_B');
    expect(scrubbed.text).not.toContain('FLIGHT-PSU');
    expect(scrubbed.text).not.toContain(RAW_SHA);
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
    const projectIdentity = { projectName: 'SECRET_BOARD', sourceFingerprint: FP };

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
      expect(parsed._exportManifest.sourceFingerprint).toBeNull();
    }
  });

  it('infers zip format and blocks binary formats fail-closed when redacted', () => {
    expect(inferExportFormat('packet.zip')).toBe('zip');
    for (const format of ['pdf', 'png', 'zip', 'pptx', 'glb'] as const) {
      const req = {
        format,
        label: 'packet',
        policy: { redacted: true, classification: 'CONFIDENTIAL', forbiddenTokens: [] },
        projectIdentity: { projectName: 'SECRET_BOARD', sourceFingerprint: FP },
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

    expect(() => mergePolicy({ sourceFingerprint: OTHER_FP })).toThrow(CrossProjectExportError);
  });

  it('blocks redacted workspace JSON when blockWhenRedacted is set and scrubs ordinary redacted JSON', async () => {
    setActive(true, 'ITAR', ['SECRET_PROJECT', 'LM317HVT']);
    const env = stubDownloadEnv();
    try {
      const blocked = downloadTextFile(
        JSON.stringify({ bom: 'SECRET_PROJECT', rawBomMatrix: [['Supplier', 'ACME_CORP']] }),
        'ecad-cross-probe-workspace.json',
        'application/json;charset=utf-8',
        { format: 'json', blockWhenRedacted: true, sourceFingerprint: FP },
      );
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) expect(blocked.kind).toBe('policy');
      expect(env.clicks).toHaveLength(0);

      const allowed = downloadTextFile(
        JSON.stringify({ bom: 'SECRET_PROJECT', part: 'LM317HVT' }),
        'ecad-bom-summary.json',
        'application/json;charset=utf-8',
        { format: 'json', blockWhenRedacted: false, sourceFingerprint: FP },
      );
      expect(allowed.ok).toBe(true);
      expect(env.clicks).toHaveLength(1);
      expect(env.clicks[0].download).toMatch(/^redacted-json-[0-9a-f]+\.json$/);
      const body = await env.blobs[0].text();
      expect(body).not.toContain('SECRET_PROJECT');
      expect(body).not.toContain('LM317HVT');
      expect(exportResultMessage(allowed, 'Exported summary')).toContain('ITAR');
    } finally {
      env.restore();
    }
  });

  it('scrubs clipboard copies under redaction and aborts on workspace fingerprint mismatch', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    setActive(true, 'CUI', ['SECRET_PROJECT', 'U42']);

    const okRes = await copyToClipboard('Audit SECRET_PROJECT ref U42', {
      format: 'md',
      sourceFingerprint: FP,
    });
    expect(okRes.ok).toBe(true);
    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedText = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(copiedText).not.toContain('SECRET_PROJECT');
    expect(copiedText).not.toContain('U42');
    expect(copiedText).toContain('TOK-001');

    const stale = await copyToClipboard('Audit', { format: 'md', sourceFingerprint: OTHER_FP });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.kind).toBe('cross-project');
    expect(writeText).toHaveBeenCalledTimes(1);
  });
});
