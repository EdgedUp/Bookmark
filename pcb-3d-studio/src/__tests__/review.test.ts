import { describe, expect, it } from 'vitest';
import {
  addEcoChanges,
  addFinding,
  addFindingAttachment,
  addFindingComment,
  addRedline,
  analyzeEcoImpact,
  applyChecklistTemplate,
  buildEcoCsv,
  buildFindingsCsv,
  buildHtmlReport,
  buildMarkdownReport,
  canTransitionFinding,
  checklistProgress,
  computeMetrics,
  computeReadiness,
  createReviewSession,
  decideAutoFinding,
  evaluateGate,
  fingerprintFinding,
  findDuplicateFindings,
  freezeSnapshot,
  freezeSnapshotSync,
  ingestAutoFindings,
  loadReviewSession,
  mergeReviewSessions,
  normalizeCategory,
  normalizeEcoChangeType,
  normalizeSeverity,
  parseReviewPackage,
  recordApproval,
  redactSession,
  reviewReportFileName,
  sanitizeReviewSession,
  saveReviewSession,
  serializeReviewPackage,
  transitionFinding,
  updateChecklistItem,
  updateEcoMetadata,
  updateGateConfig,
  updateMetadata,
  verifyFrozenSnapshot,
  type ReviewSession,
  type StorageLike,
} from '../plugins/review/review';

const T0 = '2026-12-24T10:00:00.000Z';
const T1 = '2026-12-24T11:00:00.000Z';
const T2 = '2026-12-24T12:00:00.000Z';

function baseSession(): ReviewSession {
  return createReviewSession({
    boardName: 'Flight Controller',
    boardKey: 'board-abc',
    revision: 'B',
    reviewer: 'Timothy McConnell',
    purpose: 'CDR for Rev B spin',
    templateIds: ['general'],
    now: T0,
  });
}

function withFinding(severity = 'critical', title = 'Creepage too small near J1') {
  const s = baseSession();
  const res = addFinding(s, {
    title, severity, category: 'electrical',
    description: 'Measured 0.4mm, need 0.8mm',
    evidence: [{ kind: 'component', id: 'cmp/J1', label: 'J1' }],
  }, { now: T0 });
  expect(res.error).toBeNull();
  return { session: res.session, finding: res.finding! };
}

class MockStorage implements StorageLike {
  map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

describe('review session & checklist templates', () => {
  it('creates a session with metadata, default gate roles and instantiated checklist', () => {
    const s = baseSession();
    expect(s.schemaVersion).toBe(1);
    expect(s.metadata.disposition).toBe('pending');
    expect(s.gateConfig.requiredRoles).toEqual(['Design', 'Quality']);
    expect(s.gateConfig.blockOnOpenCritical).toBe(true);
    expect(s.checklist.length).toBeGreaterThan(5);
    expect(s.checklist.every((c) => c.status === 'pending')).toBe(true);
  });

  it('ships all seven templates incl. hi-rel/space', () => {
    let s = baseSession();
    for (const t of ['hi-rel', 'fabrication', 'assembly', 'electrical', 'mechanical', 'documentation'] as const) {
      s = applyChecklistTemplate(s, t, 'Tim', T1);
    }
    expect(s.templateIds).toHaveLength(7);
    const progress = checklistProgress(s);
    expect(progress.total).toBeGreaterThan(60);
    // Re-applying a template does not duplicate items.
    const again = applyChecklistTemplate(s, 'hi-rel', 'Tim', T2);
    expect(again.checklist.length).toBe(s.checklist.length);
  });

  it('tracks checklist status/evidence/owner/due and progress', () => {
    let s = baseSession();
    const item = s.checklist[0];
    s = updateChecklistItem(s, item.id, {
      status: 'pass', owner: 'Ana', due: '2027-01-05', comment: 'Verified vs ICD rev C',
      evidence: [{ kind: 'document', id: 'ICD-C', label: 'ICD Rev C' }],
    }, 'Ana', T1);
    const updated = s.checklist.find((c) => c.id === item.id)!;
    expect(updated.status).toBe('pass');
    expect(updated.evidence[0].label).toBe('ICD Rev C');
    const p = checklistProgress(s);
    expect(p.done).toBe(1);
    expect(p.pass).toBe(1);
    expect(p.percent).toBe(Math.round((1 / p.total) * 100));
  });
});

describe('findings workflow', () => {
  it('assigns sequential RIDs and records audit + activity', () => {
    let { session } = withFinding();
    const second = addFinding(session, { title: 'Silkscreen overlaps pad', severity: 'minor' }, { now: T1 });
    session = second.session;
    expect(session.findings.map((f) => f.rid)).toEqual(['RID-001', 'RID-002']);
    expect(session.findings[0].audit[0].action).toBe('created');
    expect(session.activity.some((a) => a.action === 'finding-created')).toBe(true);
  });

  it('rejects empty titles', () => {
    const res = addFinding(baseSession(), { title: '   ' });
    expect(res.finding).toBeNull();
    expect(res.error).toMatch(/title/i);
  });

  it('enforces open → action → verified → closed, with reopen', () => {
    let { session, finding } = withFinding();
    // open → closed directly is invalid.
    expect(canTransitionFinding('open', 'closed')).toBe(false);
    let res = transitionFinding(session, finding.id, 'closed', { now: T1 });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Invalid transition/);
    res = transitionFinding(session, finding.id, 'action', { now: T1, note: 'Respacing J1' });
    expect(res.ok).toBe(true);
    session = res.session;
    expect(session.findings[0].thread).toHaveLength(1);
    res = transitionFinding(session, finding.id, 'verified', { now: T1 });
    session = res.session;
    res = transitionFinding(session, finding.id, 'closed', { now: T2, resolution: 'Rev B2 respin' });
    expect(res.ok).toBe(true);
    session = res.session;
    expect(session.findings[0].status).toBe('closed');
    expect(session.findings[0].resolution).toBe('Rev B2 respin');
    // verified → action bounce-back and closed → open reopen are legal paths.
    res = transitionFinding(session, finding.id, 'open', { now: T2 });
    expect(res.ok).toBe(true);
    // Same-status is an error, unknown id is an error.
    expect(transitionFinding(res.session, finding.id, 'open').ok).toBe(false);
    expect(transitionFinding(res.session, 'nope', 'action').ok).toBe(false);
  });

  it('requires a reason to waive, and clears it on reopen', () => {
    const { session, finding } = withFinding();
    expect(transitionFinding(session, finding.id, 'waived').ok).toBe(false);
    const waived = transitionFinding(session, finding.id, 'waived', {
      waiverReason: 'Accepted by MRB 2026-12-24', now: T1,
    });
    expect(waived.ok).toBe(true);
    expect(waived.session.findings[0].waiverReason).toContain('MRB');
    const reopened = transitionFinding(waived.session, finding.id, 'open', { now: T2 });
    expect(reopened.session.findings[0].waiverReason).toBe('');
  });

  it('detects duplicates by normalized title + evidence', () => {
    const { session, finding } = withFinding();
    const dupes = findDuplicateFindings(session.findings, '  creepage TOO small, near J1!! ', [
      { kind: 'component', id: 'cmp/J1', label: 'J1 connector' },
    ]);
    expect(dupes.map((f) => f.id)).toEqual([finding.id]);
    expect(fingerprintFinding('A  B', [])).toBe(fingerprintFinding('a-b', []));
    const blocked = addFinding(session, {
      title: 'Creepage too small near J1',
      evidence: [{ kind: 'component', id: 'cmp/J1', label: 'J1' }],
    });
    expect(blocked.finding).toBeNull();
    expect(blocked.duplicateOf?.rid).toBe('RID-001');
    const forced = addFinding(session, {
      title: 'Creepage too small near J1',
      evidence: [{ kind: 'component', id: 'cmp/J1', label: 'J1' }],
    }, { allowDuplicate: true });
    expect(forced.finding?.rid).toBe('RID-002');
    // Same title, different evidence is not a duplicate.
    const distinct = addFinding(session, {
      title: 'Creepage too small near J1',
      evidence: [{ kind: 'component', id: 'cmp/J2', label: 'J2' }],
    });
    expect(distinct.finding).not.toBeNull();
  });

  it('supports discussion thread and attachment metadata', () => {
    let { session, finding } = withFinding();
    session = addFindingComment(session, finding.id, 'Fab confirmed 0.8mm is achievable', { author: 'Ana', now: T1 });
    session = addFindingAttachment(session, finding.id, {
      name: 'creepage-photo.jpg', sizeBytes: 12345, mime: 'image/jpeg', note: 'Macro shot',
    }, { actor: 'Ana', now: T1 });
    const f = session.findings[0];
    expect(f.thread[0]).toMatchObject({ author: 'Ana' });
    expect(f.attachments[0]).toMatchObject({ name: 'creepage-photo.jpg', sizeBytes: 12345 });
    expect(f.audit.map((a) => a.action)).toContain('comment-added');
    expect(addFindingComment(session, finding.id, '  ')).toBe(session);
  });
});

describe('auto-populate queue', () => {
  const inputs = [
    {
      source: 'drc', severity: 'error', category: 'drc',
      title: 'Clearance 0.10mm < 0.15mm on NET_PWR',
      description: 'Trace-to-trace clearance violation',
      evidence: [{ kind: 'net' as const, id: 'net/NET_PWR', label: 'NET_PWR' }],
    },
    {
      source: 'conformance', severity: 'warning', category: 'conformance',
      title: 'Duplicate refdes U7', evidence: [],
    },
    { source: 'bom', severity: 'info', category: 'bom', title: '', evidence: [] },
  ];

  it('normalizes analyser severities/categories', () => {
    expect(normalizeSeverity('error')).toBe('critical');
    expect(normalizeSeverity('warning')).toBe('major');
    expect(normalizeSeverity('bogus')).toBe('info');
    expect(normalizeCategory('DFM')).toBe('fabrication');
    expect(normalizeCategory('package-verifier')).toBe('models');
    expect(normalizeCategory('')).toBe('general');
  });

  it('ingests, dedupes against findings and queue, counts invalid', () => {
    const s = baseSession();
    const first = ingestAutoFindings(s, inputs, { now: T0 });
    expect(first.added).toBe(2);
    expect(first.invalid).toBe(1);
    expect(first.session.autoQueue[0].severity).toBe('critical');
    const again = ingestAutoFindings(first.session, inputs, { now: T1 });
    expect(again.added).toBe(0);
    expect(again.duplicates).toBe(2);
  });

  it('accept creates a finding; dismiss requires reason and sticks', () => {
    let s = ingestAutoFindings(baseSession(), inputs, { now: T0 }).session;
    const [q1, q2] = s.autoQueue;
    expect(decideAutoFinding(s, q2.id, 'dismiss').ok).toBe(false);
    const dismissed = decideAutoFinding(s, q2.id, 'dismiss', { reason: 'False positive, U7A/U7B', now: T1 });
    expect(dismissed.ok).toBe(true);
    s = dismissed.session;
    // Dismissed items are not re-queued.
    expect(ingestAutoFindings(s, inputs, { now: T2 }).added).toBe(0);
    const accepted = decideAutoFinding(s, q1.id, 'accept', { actor: 'Ana', now: T2 });
    expect(accepted.ok).toBe(true);
    expect(accepted.finding).toMatchObject({ source: 'auto', sourceDetail: 'drc', severity: 'critical' });
    s = accepted.session;
    expect(s.autoQueue.find((q) => q.id === q1.id)?.status).toBe('accepted');
    expect(decideAutoFinding(s, q1.id, 'accept').ok).toBe(false);
  });
});

describe('ECO builder & impact', () => {
  it('normalizes diff change types', () => {
    expect(normalizeEcoChangeType('component-modified')).toBe('component-modified');
    expect(normalizeEcoChangeType('net removed')).toBe('net-removed');
    expect(normalizeEcoChangeType('stackup')).toBe('stackup');
    expect(normalizeEcoChangeType('layer-raster')).toBe('layer');
    expect(normalizeEcoChangeType('whatever')).toBe('other');
  });

  it('adds changes with dedupe, metadata, disposition and redlines', () => {
    let s = baseSession();
    const changes = [
      { type: 'component-modified', title: 'R12 value 10k → 4.7k', refDes: 'R12', before: '10k', after: '4.7k', severity: 'minor' },
      { type: 'net-removed', title: 'NET_OLD removed', netName: 'NET_OLD', severity: 'major' },
      { type: 'component-modified', title: 'R12 value 10k → 4.7k', refDes: 'R12' },
      { type: 'bom', title: '' },
    ];
    const res = addEcoChanges(s, changes, { now: T0, baselineLabel: 'Rev A vs Rev B' });
    expect(res).toMatchObject({ added: 2, duplicates: 1, invalid: 1 });
    s = res.session;
    expect(s.eco.baselineLabel).toBe('Rev A vs Rev B');
    s = updateEcoMetadata(s, {
      number: 'ECO-1042', title: 'Rev B release', reason: 'Fix creepage',
      effectivity: 'S/N 100+', disposition: 'rework',
    }, { now: T1 });
    expect(s.eco.disposition).toBe('rework');
    s = addRedline(s, {
      targetLabel: 'J1', instruction: 'Move J1 1mm north',
      evidence: [{ kind: 'component', id: 'cmp/J1', label: 'J1' }],
    }, { now: T1 });
    expect(s.eco.redlines[0].status).toBe('open');
  });

  it('scores risk from change type, severity and breadth', () => {
    const empty = analyzeEcoImpact([]);
    expect(empty).toMatchObject({ riskScore: 0, riskLevel: 'none', totalChanges: 0 });
    let s = baseSession();
    s = addEcoChanges(s, [
      { type: 'documentation', title: 'Typo fix in notes', severity: 'info' },
    ], { now: T0 }).session;
    const low = analyzeEcoImpact(s.eco.changes);
    expect(low.riskLevel).toBe('low');
    s = addEcoChanges(s, [
      { type: 'stackup', title: 'Core thickness change', layerName: 'L2 GND', severity: 'critical' },
      { type: 'net-removed', title: 'GND stitch net removed', netName: 'GND_STITCH', severity: 'critical' },
      { type: 'component-removed', title: 'U9 removed', refDes: 'U9', severity: 'major' },
      { type: 'net-modified', title: 'CLK rerouted', netName: 'CLK_100M', severity: 'major' },
    ], { now: T1 }).session;
    const high = analyzeEcoImpact(s.eco.changes);
    expect(high.riskScore).toBeGreaterThan(low.riskScore);
    expect(['high', 'critical']).toContain(high.riskLevel);
    expect(high.affectedComponents).toContain('U9');
    expect(high.affectedNets).toEqual(expect.arrayContaining(['GND_STITCH', 'CLK_100M']));
    expect(high.affectedLayers).toContain('L2 GND');
    expect(high.factors.join(' ')).toMatch(/stackup/);
    expect(high.riskScore).toBeLessThanOrEqual(100);
  });
});

describe('approvals, gate & readiness', () => {
  it('blocks on open critical and missing quorum; waiving unblocks critical', () => {
    let { session, finding } = withFinding('critical');
    let gate = evaluateGate(session);
    expect(gate.ready).toBe(false);
    expect(gate.blockers.join(' ')).toMatch(/critical/);
    expect(gate.blockers.join(' ')).toMatch(/quorum/i);
    session = transitionFinding(session, finding.id, 'waived', { waiverReason: 'MRB accept', now: T1 }).session;
    session = recordApproval(session, { role: 'Design', name: 'Ana', decision: 'approved' }, { now: T1 });
    gate = evaluateGate(session);
    expect(gate.missingRoles).toEqual(['Quality']);
    expect(gate.ready).toBe(false);
    session = recordApproval(session, { role: 'Quality', name: 'Bo', decision: 'conditional', conditions: 'Close RID-001 waiver paperwork' }, { now: T2 });
    gate = evaluateGate(session);
    expect(gate.ready).toBe(true);
    expect(gate.conditionalRoles).toEqual(['Quality']);
    expect(gate.warnings.join(' ')).toMatch(/Conditional/);
  });

  it('rejection blocks even with quorum; quorum config relaxes required roles', () => {
    let s = baseSession();
    s = updateGateConfig(s, { requiredRoles: ['Design', 'Quality', 'Program'], quorum: 2 }, { now: T0 });
    s = recordApproval(s, { role: 'Design', name: 'Ana', decision: 'approved' }, { now: T1 });
    s = recordApproval(s, { role: 'Quality', name: 'Bo', decision: 'approved' }, { now: T1 });
    expect(evaluateGate(s).quorumMet).toBe(true);
    s = recordApproval(s, { role: 'Program', name: 'Cy', decision: 'rejected', comment: 'Schedule risk' }, { now: T2 });
    const gate = evaluateGate(s);
    expect(gate.ready).toBe(false);
    expect(gate.rejectedRoles).toEqual(['Program']);
  });

  it('checklist incompleteness warns by default and blocks when configured', () => {
    let s = baseSession();
    s = recordApproval(s, { role: 'Design', name: 'Ana', decision: 'approved' }, { now: T1 });
    s = recordApproval(s, { role: 'Quality', name: 'Bo', decision: 'approved' }, { now: T1 });
    let gate = evaluateGate(s);
    expect(gate.ready).toBe(true);
    expect(gate.warnings.join(' ')).toMatch(/Checklist incomplete/);
    s = updateGateConfig(s, { blockOnIncompleteChecklist: true }, { now: T2 });
    gate = evaluateGate(s);
    expect(gate.ready).toBe(false);
    expect(gate.blockers.join(' ')).toMatch(/Checklist incomplete/);
  });

  it('readiness rises as checklist/findings/approvals complete', () => {
    let { session, finding } = withFinding('critical');
    const low = computeReadiness(session);
    expect(low.score).toBeLessThan(60);
    for (const item of [...session.checklist]) {
      session = updateChecklistItem(session, item.id, { status: 'pass' }, 'Ana', T1);
    }
    session = transitionFinding(session, finding.id, 'action', { now: T1 }).session;
    session = transitionFinding(session, finding.id, 'verified', { now: T1 }).session;
    session = transitionFinding(session, finding.id, 'closed', { now: T2 }).session;
    session = recordApproval(session, { role: 'Design', name: 'Ana', decision: 'approved' }, { now: T2 });
    session = recordApproval(session, { role: 'Quality', name: 'Bo', decision: 'approved' }, { now: T2 });
    session = updateMetadata(session, { disposition: 'approved' }, 'Ana', T2);
    const high = computeReadiness(session);
    expect(high.score).toBeGreaterThan(90);
    expect(high.grade).toBe('ready');
    expect(high.factors.length).toBeGreaterThan(0);
  });

  it('metrics count severity/status/category and overdue', () => {
    let { session } = withFinding('major');
    session = addFinding(session, {
      title: 'Overdue minor', severity: 'minor', category: 'assembly', due: '2026-12-01',
    }, { now: T0 }).session;
    const m = computeMetrics(session, T0);
    expect(m.bySeverity).toMatchObject({ major: 1, minor: 1 });
    expect(m.byStatus.open).toBe(2);
    expect(m.byCategory.assembly).toBe(1);
    expect(m.overdueCount).toBe(1);
  });
});

describe('freeze snapshot', () => {
  it('FNV checksum is stable, labelled non-cryptographic, and detects changes', () => {
    const { session } = withFinding();
    const frozen = freezeSnapshotSync(session, 'Ana', T1);
    expect(frozen.frozen?.algorithm).toMatch(/non-cryptographic/);
    expect(frozen.frozen?.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(verifyFrozenSnapshot(frozen).matches).toBe(true);
    const changed = updateMetadata(frozen, { revision: 'C' }, 'Ana', T2);
    expect(verifyFrozenSnapshot(changed).matches).toBe(false);
    expect(verifyFrozenSnapshot(session).frozen).toBe(false);
  });

  it('async freeze uses SHA-256 when WebCrypto is available', async () => {
    const frozen = await freezeSnapshot(baseSession(), 'Ana', T1);
    // Node 20+ exposes crypto.subtle; accept the labelled fallback otherwise.
    if (frozen.frozen?.algorithm === 'SHA-256') {
      expect(frozen.frozen.hash).toMatch(/^[0-9a-f]{64}$/);
    } else {
      expect(frozen.frozen?.algorithm).toMatch(/FNV/);
    }
  });
});

describe('persistence, import/export, merge', () => {
  const SHA_A = 'a'.repeat(64);
  const SHA_B = 'b'.repeat(64);

  it('round-trips through storage per board key and refuses non-SHA keys', () => {
    const storage = new MockStorage();
    const { session } = withFinding();
    // Non-SHA-256 keys must be refused fail-closed.
    expect(saveReviewSession(storage, session).ok).toBe(false);
    expect(loadReviewSession(storage, 'board-abc').session).toBeNull();

    const shaSession = { ...session, boardKey: SHA_A };
    expect(saveReviewSession(storage, shaSession).ok).toBe(true);
    const loaded = loadReviewSession(storage, SHA_A);
    expect(loaded.session?.findings[0].rid).toBe('RID-001');
    expect(loaded.recovered).toBe(false);
    expect(loadReviewSession(storage, SHA_B).session).toBeNull();
  });

  it('recovers gracefully from corrupt or malformed stored data', () => {
    const storage = new MockStorage();
    storage.setItem(`dla-pcb3d-review-v1:${SHA_A}`, '{corrupt');
    const corrupt = loadReviewSession(storage, SHA_A);
    expect(corrupt.session).toBeNull();
    expect(corrupt.recovered).toBe(true);
    expect(corrupt.error).toMatch(/corrupt/);
    storage.setItem(`dla-pcb3d-review-v1:${SHA_A}`, JSON.stringify({
      schemaVersion: 1, boardKey: SHA_A,
      findings: [{ id: 'f1', title: 'Kept' }, { id: '', title: '' }, 'junk'],
      checklist: [],
    }));
    const partial = loadReviewSession(storage, SHA_A);
    expect(partial.session?.findings).toHaveLength(1);
    expect(partial.rejected).toBe(2);
    expect(partial.recovered).toBe(true);
  });

  it('serializes/parses packages and rejects malformed imports', () => {
    const { session } = withFinding();
    const json = serializeReviewPackage(session, { now: T1 });
    const parsed = parseReviewPackage(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.session.metadata.boardName).toBe('Flight Controller');
      expect(parsed.session.findings).toHaveLength(1);
    }
    expect(parseReviewPackage('{nope').ok).toBe(false);
    expect(parseReviewPackage('[]').ok).toBe(false);
    expect(parseReviewPackage(JSON.stringify({ kind: 'pcb-design-review-package', schemaVersion: 99, session: {} })).ok).toBe(false);
    expect(sanitizeReviewSession(null).session).toBeNull();
    expect(sanitizeReviewSession({ schemaVersion: 7 }).errors[0]).toMatch(/Unsupported/);
  });

  it('merge keeps newer by updatedAt, adds new, and reports conflicts', () => {
    const { session: base, finding } = withFinding();
    // Incoming: same finding edited later + a brand-new finding.
    let incoming = transitionFinding(base, finding.id, 'action', { now: T2, note: 'Working it' }).session;
    incoming = addFinding(incoming, { title: 'New from peer review', severity: 'minor' }, { now: T2 }).session;
    const merged = mergeReviewSessions(base, incoming, { now: T2 });
    expect(merged.added).toBeGreaterThanOrEqual(1);
    expect(merged.session.findings).toHaveLength(2);
    expect(merged.session.findings.find((f) => f.id === finding.id)?.status).toBe('action');
    expect(merged.conflicts.some((c) => c.kind === 'finding' && c.kept === 'incoming')).toBe(true);
    // Merging the older base back in must not clobber the newer state.
    const remerged = mergeReviewSessions(merged.session, base, { now: T2 });
    expect(remerged.session.findings.find((f) => f.id === finding.id)?.status).toBe('action');
    expect(remerged.conflicts.some((c) => c.kept === 'base')).toBe(true);
    // Identical merge is a no-op with no conflicts for findings.
    const identical = mergeReviewSessions(base, base, { now: T2 });
    expect(identical.session.findings).toHaveLength(1);
    expect(identical.conflicts.filter((c) => c.kind === 'finding')).toHaveLength(0);
  });

  it('merge re-sequences colliding RIDs from different findings', () => {
    const { session: base } = withFinding('major', 'Local finding');
    const other = addFinding(baseSession(), { title: 'Remote finding', severity: 'minor' }, { now: T1 }).session;
    expect(other.findings[0].rid).toBe('RID-001');
    const merged = mergeReviewSessions(base, other, { now: T2 });
    const rids = merged.session.findings.map((f) => f.rid).sort();
    expect(rids).toEqual(['RID-001', 'RID-002']);
    expect(merged.conflicts.some((c) => /re-sequenced/.test(c.reason))).toBe(true);
  });
});

describe('reports', () => {
  function richSession(): ReviewSession {
    let { session, finding } = withFinding('critical', 'Creepage <script>alert(1)</script> & "quotes"');
    session = addFindingComment(session, finding.id, 'Contact ana@example.com for photos', { author: 'Ana', now: T1 });
    session = updateChecklistItem(session, session.checklist[0].id, { status: 'fail', owner: 'Ana' }, 'Ana', T1);
    session = addEcoChanges(session, [
      { type: 'component-modified', title: '=SUM(A1:A9) formula title', refDes: 'R12', severity: 'minor' },
    ], { now: T1 }).session;
    session = updateEcoMetadata(session, { number: 'ECO-1042', disposition: 'rework' }, { now: T1 });
    session = recordApproval(session, { role: 'Design', name: 'Ana', decision: 'approved' }, { now: T1 });
    return session;
  }

  it('markdown report has summary, metrics, checklist, findings, ECO, approvals, appendix', () => {
    const md = buildMarkdownReport(richSession(), { generatedAt: T2 });
    for (const section of ['# Design Review', '## Executive summary', '## Metrics', '## Checklist',
      '## Findings (RIDs)', '## ECO & impact analysis', '## Approvals',
      '## Appendix — evidence index', 'RID-001', 'ECO-1042', 'Readiness']) {
      expect(md).toContain(section);
    }
  });

  it('HTML report escapes all user text and is self-contained/printable', () => {
    const html = buildHtmlReport(richSession(), { generatedAt: T2 });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&amp;');
    expect(html).not.toMatch(/<script|src=|href="http/);
    expect(html).toContain('@media print');
    expect(html).toContain('<svg');
    expect(html).toContain('Executive summary');
  });

  it('CSVs quote cells and neutralize formula injection', () => {
    const findings = buildFindingsCsv(richSession());
    expect(findings.split('\n')[0]).toContain('RID,Title,Severity');
    expect(findings).toContain('RID-001');
    const eco = buildEcoCsv(richSession());
    expect(eco).toContain("'=SUM(A1:A9) formula title");
    expect(eco).toContain('ECO-1042');
  });

  it('redaction strips names and emails from every format', () => {
    const s = richSession();
    const redacted = redactSession(s);
    expect(redacted.metadata.reviewer).toBe('[redacted]');
    expect(redacted.approvals[0].name).toBe('[redacted]');
    const md = buildMarkdownReport(s, { redact: true, generatedAt: T2 });
    expect(md).not.toContain('Timothy McConnell');
    expect(md).not.toContain('ana@example.com');
    expect(md).toContain('(redacted)');
    const json = serializeReviewPackage(s, { redact: true, now: T2 });
    expect(json).not.toContain('ana@example.com');
    const parsed = parseReviewPackage(json);
    expect(parsed.ok && parsed.redacted).toBe(true);
    const html = buildHtmlReport(s, { redact: true, generatedAt: T2 });
    expect(html).not.toContain('Timothy');
  });

  it('dated filenames include board, revision, ECO number and kind', () => {
    const s = richSession();
    expect(reviewReportFileName(s, 'markdown', T2)).toBe('Flight_Controller-B-2026-12-24-design-review.md');
    expect(reviewReportFileName(s, 'html', T2)).toContain('design-review.html');
    expect(reviewReportFileName(s, 'findings-csv', T2)).toContain('findings.csv');
    expect(reviewReportFileName(s, 'eco-csv', T2)).toContain('ECO-1042');
    expect(reviewReportFileName(s, 'eco-csv', T2)).toContain('eco.csv');
    expect(reviewReportFileName(s, 'json', T2)).toContain('design-review.json');
  });
});
