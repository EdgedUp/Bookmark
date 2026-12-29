import test from 'node:test';
import assert from 'node:assert/strict';

import * as ecad from '../ecad-studio/src/utils/exportGateway.ts';
import * as pcb from '../pcb-3d-studio/src/utils/exportGateway.ts';

const RAW_SHA = 'a'.repeat(64);

const ADVERSARIAL_POLICIES = [
  {
    name: 'separator variants and longest-first aliasing',
    policy: {
      redacted: true,
      classification: 'CONFIDENTIAL',
      forbiddenTokens: ['U1', 'FLIGHT_PSU', 'FLIGHT_PSU_REV_B', '+3.3V', 'DATA[0]-N'],
    },
    payloads: [
      `FLIGHT_PSU_REV_B / FLIGHT-PSU / FLIGHT BOARD / FLIGHT%5FPSU / U1 / U1.3 / U10 / U100 / +3.3V / DATA[0]-N / sha=${RAW_SHA}`,
      'double-encoded SECRET: FLIGHT%255FPSU and entity FLIGHT&#95;PSU',
      'literal percent 100% pass with FLIGHT_PSU_REV_B',
      'non-word boundary U1, U1; U1.5 U10 U100',
    ],
  },
  {
    name: 'special regex chars and short tokens',
    policy: {
      redacted: true,
      classification: 'ITAR',
      forbiddenTokens: ['CLK(100M)', 'GND', 'TOP', '---', 'hash', 'classification'],
    },
    payloads: [
      'net CLK(100M) on TOP and GND; classification=ITAR hashValue=123',
      'entity &#x5f; and CLK&#40;100M&#41; with --- marker',
    ],
  },
  {
    name: 'redaction disabled passes through untouched',
    policy: {
      redacted: false,
      classification: 'PUBLIC',
      forbiddenTokens: ['SECRET_BOARD', 'U1'],
    },
    payloads: [`SECRET_BOARD U1 ${RAW_SHA}`],
  },
];

test('ecad-studio and pcb-3d-studio ExportGateway produce identical scrub/scan/hash outputs', () => {
  for (const suite of ADVERSARIAL_POLICIES) {
    for (const payload of suite.payloads) {
      assert.deepEqual(
        ecad.scrubExportTokens(payload, suite.policy),
        pcb.scrubExportTokens(payload, suite.policy),
        `scrubExportTokens drift (${suite.name}): ${payload}`,
      );
      assert.deepEqual(
        ecad.scanExportForLeaks(payload, suite.policy),
        pcb.scanExportForLeaks(payload, suite.policy),
        `scanExportForLeaks drift (${suite.name}): ${payload}`,
      );
      assert.equal(
        ecad.fnv1a32Hex(payload),
        pcb.fnv1a32Hex(payload),
        `fnv1a32Hex drift (${suite.name})`,
      );
    }
  }
  const bytes = new Uint8Array([0, 1, 137, 80, 78, 71, 255]);
  assert.equal(ecad.fnv1a32BytesHex(bytes), pcb.fnv1a32BytesHex(bytes));
});

test('ecad-studio and pcb-3d-studio ExportGateway agree on binary fail-closed gating and manifest-key non-collision', () => {
  const policy = {
    redacted: true,
    classification: 'PUBLIC',
    forbiddenTokens: ['SECRET_BOARD', 'hash', 'classification', 'redacted'],
  };
  const payload = 'Col,Val\nName,SECRET_BOARD\n';
  const ecadText = ecad.prepareTextExport(
    { format: 'csv', label: 'audit', policy, projectIdentity: { projectName: 'SECRET_BOARD', sourceFingerprint: '12345678' } },
    payload,
  );
  const pcbText = pcb.prepareTextExport(
    { format: 'csv', label: 'audit', policy, boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: RAW_SHA } },
    payload,
  );
  assert.equal(ecadText.ok, true);
  assert.equal(pcbText.ok, true);
  if (ecadText.ok && pcbText.ok) {
    assert.equal(ecadText.fileName, pcbText.fileName);
    assert.equal(ecadText.scrubbedCount, pcbText.scrubbedCount);
    assert.equal(ecadText.manifest.contentHashFnv1a, pcbText.manifest.contentHashFnv1a);
  }

  for (const format of ['pdf', 'png', 'zip', 'pptx', 'glb']) {
    const e = ecad.prepareBinaryExport(
      { format, label: 'x', policy, projectIdentity: { projectName: 'SECRET_BOARD', sourceFingerprint: '12345678' } },
      new Uint8Array([1, 2, 3]),
    );
    const p = pcb.prepareBinaryExport(
      { format, label: 'x', policy, boardIdentity: { boardName: 'SECRET_BOARD', sourceSha256: RAW_SHA } },
      new Uint8Array([1, 2, 3]),
    );
    assert.equal(e.ok, false);
    assert.equal(p.ok, false);
  }
});
