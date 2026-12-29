/**
 * Formal Design-Review & ECO Package engine (pure TypeScript, no DOM/React).
 *
 * A review session bundles: session metadata, checklist(s) instantiated from
 * templates, findings/RIDs with a validated workflow, an auto-populate queue
 * fed by other analysers (conformance / DRC / package verifier / connectivity
 * / stackup / models / BOM), an ECO (engineering change order) built from
 * diff-engine changes with impact/risk analysis, role approvals with a gate,
 * and a frozen snapshot checksum. Sessions persist per board in localStorage
 * (schema-versioned, validated on load) and export as Markdown, printable
 * self-contained HTML, JSON, and CSV.
 *
 * All functions are pure: they return a new session object and never mutate
 * their inputs. Timestamps are injectable (`now`) for deterministic tests.
 */

import {
  buildBoardStorageKey,
  isValidBoardKey,
  readBoardStorageJson,
  writeBoardStorageJson,
} from '../../utils/boardStorage';

export const REVIEW_SCHEMA_VERSION = 1;
export const REVIEW_STORAGE_PREFIX = 'dla-pcb3d-review-v1:';

export type ReviewSeverity = 'critical' | 'major' | 'minor' | 'info';
export type FindingStatus = 'open' | 'action' | 'verified' | 'closed' | 'waived';
export type ChecklistStatus = 'pending' | 'pass' | 'fail' | 'na' | 'waived';
export type SessionDisposition =
  | 'pending'
  | 'approved'
  | 'approved-with-actions'
  | 'rejected'
  | 'waived';
export type EcoDisposition = 'pending' | 'use-as-is' | 'rework' | 'scrap';
export type ApprovalDecision = 'pending' | 'approved' | 'rejected' | 'conditional';
export type EvidenceKind =
  | 'net'
  | 'component'
  | 'pin'
  | 'layer'
  | 'finding'
  | 'board'
  | 'document'
  | 'other';
export type FindingCategory =
  | 'electrical'
  | 'mechanical'
  | 'fabrication'
  | 'assembly'
  | 'documentation'
  | 'hi-rel'
  | 'conformance'
  | 'drc'
  | 'models'
  | 'connectivity'
  | 'stackup'
  | 'bom'
  | 'general'
  | 'other';
export type ChecklistTemplateId =
  | 'hi-rel'
  | 'general'
  | 'fabrication'
  | 'assembly'
  | 'electrical'
  | 'mechanical'
  | 'documentation';
export type EcoChangeType =
  | 'component-added'
  | 'component-removed'
  | 'component-modified'
  | 'net-added'
  | 'net-removed'
  | 'net-modified'
  | 'stackup'
  | 'layer'
  | 'bom'
  | 'documentation'
  | 'other';

export interface EvidenceRef {
  kind: EvidenceKind;
  id: string;
  label: string;
}

export interface ReviewMetadata {
  boardName: string;
  revision: string;
  reviewer: string;
  /** ISO date (yyyy-mm-dd) or full ISO timestamp. */
  date: string;
  purpose: string;
  disposition: SessionDisposition;
}

export interface ChecklistItem {
  id: string;
  templateId: ChecklistTemplateId;
  section: string;
  text: string;
  guidance: string;
  status: ChecklistStatus;
  severity: ReviewSeverity;
  evidence: EvidenceRef[];
  comment: string;
  owner: string;
  due: string;
  updatedAt: string;
}

export interface ReviewComment {
  id: string;
  author: string;
  body: string;
  at: string;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  sizeBytes: number | null;
  mime: string;
  note: string;
  addedAt: string;
  addedBy: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface Finding {
  id: string;
  /** Human RID, e.g. "RID-007". Stable once assigned. */
  rid: string;
  title: string;
  description: string;
  severity: ReviewSeverity;
  category: FindingCategory;
  status: FindingStatus;
  source: 'manual' | 'selection' | 'auto' | 'import';
  sourceDetail: string;
  assignee: string;
  due: string;
  evidence: EvidenceRef[];
  thread: ReviewComment[];
  attachments: AttachmentMeta[];
  audit: AuditEntry[];
  waiverReason: string;
  resolution: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AutoFindingInput {
  id?: string;
  /** Originating analyser, e.g. 'conformance' | 'drc' | 'package-verifier' | 'connectivity' | 'stackup' | 'models' | 'bom'. */
  source: string;
  /** Accepts review severities plus analyser vocabularies ('error'/'warning'). */
  severity: string;
  category: string;
  title: string;
  description?: string;
  evidence?: EvidenceRef[];
  suggestedAssignee?: string;
  due?: string;
}

export interface AutoQueueItem {
  id: string;
  fingerprint: string;
  source: string;
  severity: ReviewSeverity;
  category: FindingCategory;
  title: string;
  description: string;
  evidence: EvidenceRef[];
  suggestedAssignee: string;
  due: string;
  status: 'pending' | 'accepted' | 'dismissed';
  dismissReason: string;
  decidedAt: string;
  decidedBy: string;
  findingId: string;
  createdAt: string;
  updatedAt: string;
}

export interface EcoChangeInput {
  id?: string;
  type: string;
  title: string;
  description?: string;
  refDes?: string;
  netName?: string;
  layerName?: string;
  area?: string;
  before?: string;
  after?: string;
  severity?: string;
  evidence?: EvidenceRef[];
}

export interface EcoChange {
  id: string;
  fingerprint: string;
  type: EcoChangeType;
  title: string;
  description: string;
  refDes: string;
  netName: string;
  layerName: string;
  area: string;
  before: string;
  after: string;
  severity: ReviewSeverity;
  evidence: EvidenceRef[];
  createdAt: string;
  updatedAt: string;
}

export interface Redline {
  id: string;
  targetLabel: string;
  instruction: string;
  evidence: EvidenceRef[];
  author: string;
  status: 'open' | 'applied' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

export interface Eco {
  number: string;
  title: string;
  reason: string;
  effectivity: string;
  disposition: EcoDisposition;
  baselineLabel: string;
  changes: EcoChange[];
  redlines: Redline[];
}

export interface Approval {
  id: string;
  role: string;
  name: string;
  decision: ApprovalDecision;
  comment: string;
  conditions: string;
  at: string | null;
  updatedAt: string;
}

export interface GateConfig {
  requiredRoles: string[];
  /** Minimum number of approving (approved/conditional) required-role sign-offs. 0 = all required roles. */
  quorum: number;
  blockOnIncompleteChecklist: boolean;
  blockOnOpenCritical: boolean;
  blockOnOpenMajor: boolean;
}

export interface FrozenSnapshot {
  hash: string;
  /** Honest label, e.g. 'SHA-256' or 'FNV-1a-64 (non-cryptographic checksum)'. */
  algorithm: string;
  at: string;
  by: string;
}

export interface ReviewSession {
  schemaVersion: typeof REVIEW_SCHEMA_VERSION;
  id: string;
  boardKey: string;
  metadata: ReviewMetadata;
  templateIds: ChecklistTemplateId[];
  checklist: ChecklistItem[];
  findings: Finding[];
  autoQueue: AutoQueueItem[];
  eco: Eco;
  approvals: Approval[];
  gateConfig: GateConfig;
  frozen: FrozenSnapshot | null;
  activity: AuditEntry[];
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------------------------------------------ utils */

import {
  audit,
  canonicalStringify,
  fnv1a64Hex,
  freezeSnapshot,
  freezeSnapshotSync,
  nowIso,
  reviewUid,
  snapshotPayload,
  touch,
  verifyFrozenSnapshot,
  verifyFrozenSnapshotAsync,
} from './reviewFreeze';
import {
  CHECKLIST_TEMPLATE_LIST,
  CHECKLIST_TEMPLATES,
  type ChecklistTemplate,
} from './reviewTemplates';
import {
  mergeReviewSessions,
  redactSession,
  type MergeConflict,
  type MergeResult,
} from './reviewMergeRedact';

export {
  canonicalStringify,
  CHECKLIST_TEMPLATE_LIST,
  CHECKLIST_TEMPLATES,
  fnv1a64Hex,
  freezeSnapshot,
  freezeSnapshotSync,
  mergeReviewSessions,
  redactSession,
  reviewUid,
  snapshotPayload,
  verifyFrozenSnapshot,
  verifyFrozenSnapshotAsync,
  type ChecklistTemplate,
  type MergeConflict,
  type MergeResult,
};

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

export function normalizeSeverity(raw: unknown): ReviewSeverity {
  const s = str(raw).trim().toLowerCase();
  if (s === 'critical' || s === 'error' || s === 'fatal' || s === 'blocker') return 'critical';
  if (s === 'major' || s === 'warning' || s === 'warn' || s === 'high') return 'major';
  if (s === 'minor' || s === 'low' || s === 'medium') return 'minor';
  return 'info';
}

const CATEGORIES: FindingCategory[] = [
  'electrical', 'mechanical', 'fabrication', 'assembly', 'documentation',
  'hi-rel', 'conformance', 'drc', 'models', 'connectivity', 'stackup',
  'bom', 'general', 'other',
];

export function normalizeCategory(raw: unknown): FindingCategory {
  const s = str(raw).trim().toLowerCase().replace(/[\s_]+/g, '-');
  if ((CATEGORIES as string[]).includes(s)) return s as FindingCategory;
  if (s.includes('dfm') || s.includes('fab')) return 'fabrication';
  if (s.includes('dfa') || s.includes('assembl')) return 'assembly';
  if (s.includes('mech')) return 'mechanical';
  if (s.includes('elec') || s.includes('signal') || s.includes('power')) return 'electrical';
  if (s.includes('doc')) return 'documentation';
  if (s.includes('verif') || s.includes('package') || s.includes('model')) return 'models';
  if (s.includes('net') || s.includes('connect')) return 'connectivity';
  if (s.includes('stack')) return 'stackup';
  if (s.includes('bom') || s.includes('parts')) return 'bom';
  if (s.includes('reliab') || s.includes('space') || s.includes('hi-rel') || s.includes('hirel')) return 'hi-rel';
  if (s.includes('conform') || s.includes('ipc')) return 'conformance';
  if (s.includes('drc') || s.includes('clearance')) return 'drc';
  return s ? 'other' : 'general';
}

const EVIDENCE_KINDS: EvidenceKind[] = [
  'net', 'component', 'pin', 'layer', 'finding', 'board', 'document', 'other',
];

export function sanitizeEvidence(raw: unknown): EvidenceRef[] {
  if (!Array.isArray(raw)) return [];
  const out: EvidenceRef[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = str(o.id).trim();
    if (!id) continue;
    const kind = (EVIDENCE_KINDS as string[]).includes(str(o.kind))
      ? (str(o.kind) as EvidenceKind)
      : 'other';
    const key = `${kind}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind, id, label: str(o.label).trim() || id });
  }
  return out;
}

/** Normalized identity for duplicate detection: title + evidence ids. */
export function fingerprintFinding(title: string, evidence: readonly EvidenceRef[]): string {
  const t = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  const ev = evidence.map((e) => `${e.kind}:${e.id.toLowerCase()}`).sort().join('|');
  return `${t}::${ev}`;
}

export function findDuplicateFindings(
  findings: readonly Finding[],
  title: string,
  evidence: readonly EvidenceRef[],
  excludeId?: string,
): Finding[] {
  const fp = fingerprintFinding(title, evidence);
  return findings.filter(
    (f) => f.id !== excludeId && fingerprintFinding(f.title, f.evidence) === fp,
  );
}

/* ---------------------------------------------------------------- session */

export interface CreateSessionInput {
  boardName: string;
  boardKey: string;
  revision?: string;
  reviewer?: string;
  purpose?: string;
  templateIds?: ChecklistTemplateId[];
  requiredRoles?: string[];
  now?: string;
}

export function instantiateChecklist(
  templateId: ChecklistTemplateId,
  at: string,
): ChecklistItem[] {
  const tpl = CHECKLIST_TEMPLATES[templateId];
  if (!tpl) return [];
  return tpl.items.map((item, i) => ({
    id: `${templateId}:${i}`,
    templateId,
    section: item.section,
    text: item.text,
    guidance: item.guidance,
    status: 'pending' as ChecklistStatus,
    severity: item.severity,
    evidence: [],
    comment: '',
    owner: '',
    due: '',
    updatedAt: at,
  }));
}

export function createReviewSession(input: CreateSessionInput): ReviewSession {
  const at = nowIso(input.now);
  const requested: ChecklistTemplateId[] = input.templateIds?.length ? input.templateIds : ['general'];
  const templateIds = requested.filter(
    (t, i, arr) => Boolean(CHECKLIST_TEMPLATES[t]) && arr.indexOf(t) === i,
  );
  return {
    schemaVersion: REVIEW_SCHEMA_VERSION,
    id: reviewUid('session'),
    boardKey: input.boardKey || '',
    metadata: {
      boardName: input.boardName || 'Untitled board',
      revision: input.revision ?? '',
      reviewer: input.reviewer ?? '',
      date: at.slice(0, 10),
      purpose: input.purpose ?? '',
      disposition: 'pending',
    },
    templateIds,
    checklist: templateIds.flatMap((t) => instantiateChecklist(t, at)),
    findings: [],
    autoQueue: [],
    eco: {
      number: '', title: '', reason: '', effectivity: '',
      disposition: 'pending', baselineLabel: '', changes: [], redlines: [],
    },
    approvals: [],
    gateConfig: {
      requiredRoles: input.requiredRoles ?? ['Design', 'Quality'],
      quorum: 0,
      blockOnIncompleteChecklist: false,
      blockOnOpenCritical: true,
      blockOnOpenMajor: false,
    },
    frozen: null,
    activity: [audit(input.reviewer ?? '', 'session-created', `Review session created for ${input.boardName || 'board'}`, at)],
    createdAt: at,
    updatedAt: at,
  };
}

export function updateMetadata(
  session: ReviewSession,
  patch: Partial<ReviewMetadata>,
  actor = '',
  now?: string,
): ReviewSession {
  const at = nowIso(now);
  return touch(
    { ...session, metadata: { ...session.metadata, ...patch } },
    at,
    audit(actor, 'metadata-updated', Object.keys(patch).join(', '), at),
  );
}

/** Add a template's items (existing items for that template are preserved). */
export function applyChecklistTemplate(
  session: ReviewSession,
  templateId: ChecklistTemplateId,
  actor = '',
  now?: string,
): ReviewSession {
  if (!CHECKLIST_TEMPLATES[templateId]) return session;
  const at = nowIso(now);
  const existing = new Set(session.checklist.map((c) => c.id));
  const added = instantiateChecklist(templateId, at).filter((c) => !existing.has(c.id));
  return touch(
    {
      ...session,
      templateIds: session.templateIds.includes(templateId)
        ? session.templateIds
        : [...session.templateIds, templateId],
      checklist: [...session.checklist, ...added],
    },
    at,
    audit(actor, 'checklist-template-applied', `${CHECKLIST_TEMPLATES[templateId].label} (+${added.length} items)`, at),
  );
}

export function updateChecklistItem(
  session: ReviewSession,
  itemId: string,
  patch: Partial<Pick<ChecklistItem, 'status' | 'comment' | 'owner' | 'due' | 'evidence' | 'severity'>>,
  actor = '',
  now?: string,
): ReviewSession {
  const at = nowIso(now);
  let changed: ChecklistItem | null = null;
  const checklist = session.checklist.map((c) => {
    if (c.id !== itemId) return c;
    changed = { ...c, ...patch, evidence: patch.evidence ? sanitizeEvidence(patch.evidence) : c.evidence, updatedAt: at };
    return changed;
  });
  if (!changed) return session;
  const item = changed as ChecklistItem;
  return touch(
    { ...session, checklist },
    at,
    audit(actor, 'checklist-updated', `${item.text.slice(0, 80)} → ${item.status}`, at),
  );
}

export interface ChecklistProgress {
  total: number;
  done: number;
  pending: number;
  pass: number;
  fail: number;
  na: number;
  waived: number;
  percent: number;
}

export function checklistProgress(session: ReviewSession): ChecklistProgress {
  const p: ChecklistProgress = {
    total: session.checklist.length, done: 0, pending: 0,
    pass: 0, fail: 0, na: 0, waived: 0, percent: 0,
  };
  for (const c of session.checklist) {
    if (c.status === 'pending') p.pending += 1;
    else { p.done += 1; p[c.status] += 1; }
  }
  p.percent = p.total ? Math.round((p.done / p.total) * 100) : 100;
  return p;
}

/* --------------------------------------------------------------- findings */

export const FINDING_TRANSITIONS: Record<FindingStatus, FindingStatus[]> = {
  open: ['action', 'waived'],
  action: ['verified', 'open', 'waived'],
  verified: ['closed', 'action'],
  closed: ['open'],
  waived: ['open'],
};

export function canTransitionFinding(from: FindingStatus, to: FindingStatus): boolean {
  return FINDING_TRANSITIONS[from]?.includes(to) ?? false;
}

export function nextRid(findings: readonly Finding[]): string {
  let max = 0;
  for (const f of findings) {
    const m = /RID-(\d+)/i.exec(f.rid);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `RID-${String(max + 1).padStart(3, '0')}`;
}

export interface CreateFindingInput {
  title: string;
  description?: string;
  severity?: string;
  category?: string;
  assignee?: string;
  due?: string;
  evidence?: EvidenceRef[];
  source?: Finding['source'];
  sourceDetail?: string;
  createdBy?: string;
}

export interface AddFindingResult {
  session: ReviewSession;
  finding: Finding | null;
  /** Existing finding with same normalized title+evidence, when blocked. */
  duplicateOf: Finding | null;
  error: string | null;
}

export function addFinding(
  session: ReviewSession,
  input: CreateFindingInput,
  opts: { actor?: string; now?: string; allowDuplicate?: boolean } = {},
): AddFindingResult {
  const title = (input.title ?? '').trim();
  if (!title) return { session, finding: null, duplicateOf: null, error: 'Finding title is required.' };
  const evidence = sanitizeEvidence(input.evidence ?? []);
  const dupes = findDuplicateFindings(session.findings, title, evidence);
  if (dupes.length && !opts.allowDuplicate) {
    return {
      session, finding: null, duplicateOf: dupes[0],
      error: `Duplicate of ${dupes[0].rid} (“${dupes[0].title}”) — same title and evidence.`,
    };
  }
  const at = nowIso(opts.now);
  const actor = opts.actor || input.createdBy || session.metadata.reviewer || 'reviewer';
  const finding: Finding = {
    id: reviewUid('finding'),
    rid: nextRid(session.findings),
    title,
    description: (input.description ?? '').trim(),
    severity: normalizeSeverity(input.severity ?? 'major'),
    category: normalizeCategory(input.category ?? 'general'),
    status: 'open',
    source: input.source ?? 'manual',
    sourceDetail: input.sourceDetail ?? '',
    assignee: (input.assignee ?? '').trim(),
    due: input.due ?? '',
    evidence,
    thread: [],
    attachments: [],
    audit: [audit(actor, 'created', `${title} (${normalizeSeverity(input.severity ?? 'major')})`, at)],
    waiverReason: '',
    resolution: '',
    createdBy: actor,
    createdAt: at,
    updatedAt: at,
  };
  const next = touch(
    { ...session, findings: [...session.findings, finding] },
    at,
    audit(actor, 'finding-created', `${finding.rid}: ${title}`, at),
  );
  return { session: next, finding, duplicateOf: dupes[0] ?? null, error: null };
}

function mapFinding(
  session: ReviewSession,
  findingId: string,
  at: string,
  actor: string,
  action: string,
  detail: string,
  fn: (f: Finding) => Finding,
): ReviewSession {
  let found = false;
  const findings = session.findings.map((f) => {
    if (f.id !== findingId) return f;
    found = true;
    const updated = fn(f);
    return {
      ...updated,
      updatedAt: at,
      audit: [...updated.audit.slice(-499), audit(actor, action, detail, at)],
    };
  });
  if (!found) return session;
  return touch({ ...session, findings }, at, audit(actor, action, detail, at));
}

export interface TransitionResult {
  ok: boolean;
  session: ReviewSession;
  error: string | null;
}

export function transitionFinding(
  session: ReviewSession,
  findingId: string,
  to: FindingStatus,
  opts: { actor?: string; now?: string; note?: string; waiverReason?: string; resolution?: string } = {},
): TransitionResult {
  const finding = session.findings.find((f) => f.id === findingId);
  if (!finding) return { ok: false, session, error: 'Finding not found.' };
  if (finding.status === to) return { ok: false, session, error: `Finding is already ${to}.` };
  if (!canTransitionFinding(finding.status, to)) {
    return {
      ok: false, session,
      error: `Invalid transition ${finding.status} → ${to}. Allowed: ${FINDING_TRANSITIONS[finding.status].join(', ') || 'none'}.`,
    };
  }
  const waiverReason = (opts.waiverReason ?? opts.note ?? '').trim();
  if (to === 'waived' && !waiverReason) {
    return { ok: false, session, error: 'Waiving a finding requires a waiver reason.' };
  }
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  const detail = `${finding.rid}: ${finding.status} → ${to}${opts.note ? ` — ${opts.note}` : ''}${to === 'waived' ? ` (waiver: ${waiverReason})` : ''}`;
  const next = mapFinding(session, findingId, at, actor, 'status-changed', detail, (f) => ({
    ...f,
    status: to,
    waiverReason: to === 'waived' ? waiverReason : to === 'open' ? '' : f.waiverReason,
    resolution: (opts.resolution ?? '').trim() || f.resolution,
    thread: opts.note?.trim()
      ? [...f.thread, { id: reviewUid('cmt'), author: actor, body: opts.note.trim(), at }]
      : f.thread,
  }));
  return { ok: true, session: next, error: null };
}

export function updateFinding(
  session: ReviewSession,
  findingId: string,
  patch: Partial<Pick<Finding, 'title' | 'description' | 'severity' | 'category' | 'assignee' | 'due' | 'evidence' | 'resolution'>>,
  opts: { actor?: string; now?: string } = {},
): ReviewSession {
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  const target = session.findings.find((f) => f.id === findingId);
  if (!target) return session;
  return mapFinding(
    session, findingId, at, actor, 'finding-updated',
    `${target.rid}: ${Object.keys(patch).join(', ')}`,
    (f) => ({
      ...f,
      ...patch,
      title: patch.title?.trim() ? patch.title.trim() : f.title,
      evidence: patch.evidence ? sanitizeEvidence(patch.evidence) : f.evidence,
    }),
  );
}

export function addFindingComment(
  session: ReviewSession,
  findingId: string,
  body: string,
  opts: { author?: string; now?: string } = {},
): ReviewSession {
  const text = body.trim();
  if (!text) return session;
  const at = nowIso(opts.now);
  const author = opts.author || session.metadata.reviewer || 'reviewer';
  const target = session.findings.find((f) => f.id === findingId);
  if (!target) return session;
  return mapFinding(session, findingId, at, author, 'comment-added', `${target.rid}: ${text.slice(0, 80)}`, (f) => ({
    ...f,
    thread: [...f.thread, { id: reviewUid('cmt'), author, body: text, at }],
  }));
}

export function addFindingAttachment(
  session: ReviewSession,
  findingId: string,
  attachment: { name: string; sizeBytes?: number | null; mime?: string; note?: string },
  opts: { actor?: string; now?: string } = {},
): ReviewSession {
  const name = attachment.name.trim();
  if (!name) return session;
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  const target = session.findings.find((f) => f.id === findingId);
  if (!target) return session;
  return mapFinding(session, findingId, at, actor, 'attachment-added', `${target.rid}: ${name}`, (f) => ({
    ...f,
    attachments: [
      ...f.attachments,
      {
        id: reviewUid('att'), name,
        sizeBytes: typeof attachment.sizeBytes === 'number' && attachment.sizeBytes >= 0 ? attachment.sizeBytes : null,
        mime: attachment.mime ?? '', note: attachment.note ?? '',
        addedAt: at, addedBy: actor,
      },
    ],
  }));
}

export function isFindingOverdue(f: Finding, todayIso: string): boolean {
  return Boolean(f.due) && f.due.slice(0, 10) < todayIso.slice(0, 10)
    && f.status !== 'closed' && f.status !== 'waived';
}

/* --------------------------------------------------------- auto-populate */

export interface IngestResult {
  session: ReviewSession;
  added: number;
  duplicates: number;
  invalid: number;
}

/**
 * Queue analyser findings for human accept/dismiss. Dedupes (normalized
 * title+evidence) against existing findings and every queue item ever seen —
 * including dismissed ones, so a dismissed item is not re-queued on re-ingest.
 */
export function ingestAutoFindings(
  session: ReviewSession,
  inputs: readonly AutoFindingInput[],
  opts: { actor?: string; now?: string } = {},
): IngestResult {
  const at = nowIso(opts.now);
  const seen = new Set<string>([
    ...session.findings.map((f) => fingerprintFinding(f.title, f.evidence)),
    ...session.autoQueue.map((q) => q.fingerprint),
  ]);
  const queue = [...session.autoQueue];
  let added = 0; let duplicates = 0; let invalid = 0;
  for (const input of inputs) {
    const title = str(input?.title).trim();
    if (!title || !str(input?.source).trim()) { invalid += 1; continue; }
    const evidence = sanitizeEvidence(input.evidence ?? []);
    const fp = fingerprintFinding(title, evidence);
    if (seen.has(fp)) { duplicates += 1; continue; }
    seen.add(fp);
    queue.push({
      id: str(input.id).trim() || reviewUid('auto'),
      fingerprint: fp,
      source: str(input.source).trim(),
      severity: normalizeSeverity(input.severity),
      category: normalizeCategory(input.category),
      title,
      description: str(input.description).trim(),
      evidence,
      suggestedAssignee: str(input.suggestedAssignee).trim(),
      due: str(input.due),
      status: 'pending',
      dismissReason: '', decidedAt: '', decidedBy: '', findingId: '',
      createdAt: at, updatedAt: at,
    });
    added += 1;
  }
  if (!added) return { session, added, duplicates, invalid };
  const actor = opts.actor || 'auto-populate';
  return {
    session: touch(
      { ...session, autoQueue: queue }, at,
      audit(actor, 'auto-findings-ingested', `+${added} queued, ${duplicates} duplicates, ${invalid} invalid`, at),
    ),
    added, duplicates, invalid,
  };
}

export interface DecideAutoResult {
  ok: boolean;
  session: ReviewSession;
  finding: Finding | null;
  error: string | null;
}

export function decideAutoFinding(
  session: ReviewSession,
  queueId: string,
  decision: 'accept' | 'dismiss',
  opts: { actor?: string; now?: string; reason?: string } = {},
): DecideAutoResult {
  const item = session.autoQueue.find((q) => q.id === queueId);
  if (!item) return { ok: false, session, finding: null, error: 'Queue item not found.' };
  if (item.status !== 'pending') {
    return { ok: false, session, finding: null, error: `Queue item already ${item.status}.` };
  }
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  if (decision === 'dismiss') {
    const reason = (opts.reason ?? '').trim();
    if (!reason) return { ok: false, session, finding: null, error: 'Dismissing requires a reason.' };
    const autoQueue = session.autoQueue.map((q) =>
      q.id === queueId
        ? { ...q, status: 'dismissed' as const, dismissReason: reason, decidedAt: at, decidedBy: actor, updatedAt: at }
        : q);
    return {
      ok: true, finding: null, error: null,
      session: touch({ ...session, autoQueue }, at,
        audit(actor, 'auto-finding-dismissed', `${item.title} — ${reason}`, at)),
    };
  }
  const added = addFinding(session, {
    title: item.title,
    description: item.description,
    severity: item.severity,
    category: item.category,
    assignee: item.suggestedAssignee,
    due: item.due,
    evidence: item.evidence,
    source: 'auto',
    sourceDetail: item.source,
    createdBy: actor,
  }, { actor, now: at, allowDuplicate: false });
  if (!added.finding) {
    return { ok: false, session, finding: null, error: added.error ?? 'Could not create finding.' };
  }
  const autoQueue = added.session.autoQueue.map((q) =>
    q.id === queueId
      ? { ...q, status: 'accepted' as const, decidedAt: at, decidedBy: actor, findingId: added.finding!.id, updatedAt: at }
      : q);
  return {
    ok: true, finding: added.finding, error: null,
    session: touch({ ...added.session, autoQueue }, at,
      audit(actor, 'auto-finding-accepted', `${added.finding.rid}: ${item.title} (from ${item.source})`, at)),
  };
}

/* -------------------------------------------------------------------- ECO */

const ECO_TYPES: EcoChangeType[] = [
  'component-added', 'component-removed', 'component-modified',
  'net-added', 'net-removed', 'net-modified',
  'stackup', 'layer', 'bom', 'documentation', 'other',
];

export function normalizeEcoChangeType(raw: unknown): EcoChangeType {
  const s = str(raw).trim().toLowerCase().replace(/[\s_]+/g, '-');
  if ((ECO_TYPES as string[]).includes(s)) return s as EcoChangeType;
  if (s.includes('stack')) return 'stackup';
  if (s.includes('layer') || s.includes('copper') || s.includes('raster')) return 'layer';
  if (s.includes('bom') || s.includes('part')) return 'bom';
  if (s.includes('doc') || s.includes('drawing')) return 'documentation';
  const verb = s.includes('add') ? 'added' : s.includes('remov') || s.includes('delet') ? 'removed' : 'modified';
  if (s.includes('net')) return `net-${verb}` as EcoChangeType;
  if (s.includes('comp') || s.includes('refdes') || s.includes('placement')) {
    return `component-${verb}` as EcoChangeType;
  }
  return 'other';
}

export function fingerprintEcoChange(c: Pick<EcoChange, 'type' | 'title' | 'refDes' | 'netName' | 'layerName'>): string {
  return [c.type, c.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
    c.refDes.toLowerCase(), c.netName.toLowerCase(), c.layerName.toLowerCase()].join('::');
}

export interface AddEcoChangesResult {
  session: ReviewSession;
  added: number;
  duplicates: number;
  invalid: number;
}

export function addEcoChanges(
  session: ReviewSession,
  inputs: readonly EcoChangeInput[],
  opts: { actor?: string; now?: string; baselineLabel?: string } = {},
): AddEcoChangesResult {
  const at = nowIso(opts.now);
  const seen = new Set(session.eco.changes.map((c) => c.fingerprint));
  const changes = [...session.eco.changes];
  let added = 0; let duplicates = 0; let invalid = 0;
  for (const input of inputs) {
    const title = str(input?.title).trim();
    if (!title) { invalid += 1; continue; }
    const draft = {
      type: normalizeEcoChangeType(input.type),
      title,
      refDes: str(input.refDes).trim(),
      netName: str(input.netName).trim(),
      layerName: str(input.layerName).trim(),
    };
    const fp = fingerprintEcoChange(draft);
    if (seen.has(fp)) { duplicates += 1; continue; }
    seen.add(fp);
    changes.push({
      id: str(input.id).trim() || reviewUid('eco-change'),
      fingerprint: fp,
      ...draft,
      description: str(input.description).trim(),
      area: str(input.area).trim(),
      before: str(input.before).trim(),
      after: str(input.after).trim(),
      severity: normalizeSeverity(input.severity ?? 'minor'),
      evidence: sanitizeEvidence(input.evidence ?? []),
      createdAt: at, updatedAt: at,
    });
    added += 1;
  }
  if (!added && !opts.baselineLabel) return { session, added, duplicates, invalid };
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  return {
    session: touch(
      {
        ...session,
        eco: {
          ...session.eco, changes,
          baselineLabel: opts.baselineLabel?.trim() || session.eco.baselineLabel,
        },
      },
      at,
      audit(actor, 'eco-changes-added', `+${added} changes, ${duplicates} duplicates`, at),
    ),
    added, duplicates, invalid,
  };
}

export function updateEcoMetadata(
  session: ReviewSession,
  patch: Partial<Pick<Eco, 'number' | 'title' | 'reason' | 'effectivity' | 'disposition' | 'baselineLabel'>>,
  opts: { actor?: string; now?: string } = {},
): ReviewSession {
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  return touch(
    { ...session, eco: { ...session.eco, ...patch } }, at,
    audit(actor, 'eco-updated', Object.keys(patch).join(', '), at),
  );
}

export function removeEcoChange(
  session: ReviewSession, changeId: string,
  opts: { actor?: string; now?: string } = {},
): ReviewSession {
  const target = session.eco.changes.find((c) => c.id === changeId);
  if (!target) return session;
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  return touch(
    { ...session, eco: { ...session.eco, changes: session.eco.changes.filter((c) => c.id !== changeId) } },
    at, audit(actor, 'eco-change-removed', target.title, at),
  );
}

export function addRedline(
  session: ReviewSession,
  input: { targetLabel: string; instruction: string; evidence?: EvidenceRef[] },
  opts: { actor?: string; now?: string } = {},
): ReviewSession {
  const instruction = input.instruction.trim();
  if (!instruction) return session;
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  const redline: Redline = {
    id: reviewUid('redline'),
    targetLabel: input.targetLabel.trim() || 'Board',
    instruction,
    evidence: sanitizeEvidence(input.evidence ?? []),
    author: actor, status: 'open', createdAt: at, updatedAt: at,
  };
  return touch(
    { ...session, eco: { ...session.eco, redlines: [...session.eco.redlines, redline] } },
    at, audit(actor, 'redline-added', `${redline.targetLabel}: ${instruction.slice(0, 80)}`, at),
  );
}

export function updateRedlineStatus(
  session: ReviewSession, redlineId: string, status: Redline['status'],
  opts: { actor?: string; now?: string } = {},
): ReviewSession {
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  let found = false;
  const redlines = session.eco.redlines.map((r) => {
    if (r.id !== redlineId) return r;
    found = true;
    return { ...r, status, updatedAt: at };
  });
  if (!found) return session;
  return touch({ ...session, eco: { ...session.eco, redlines } }, at,
    audit(actor, 'redline-updated', `${redlineId} → ${status}`, at));
}

export interface EcoImpact {
  totalChanges: number;
  byType: Record<string, number>;
  bySeverity: Record<ReviewSeverity, number>;
  affectedComponents: string[];
  affectedNets: string[];
  affectedLayers: string[];
  affectedAreas: string[];
  /** 0 (no risk) – 100 (highest). Heuristic, see factors. */
  riskScore: number;
  riskLevel: 'none' | 'low' | 'medium' | 'high' | 'critical';
  factors: string[];
}

const ECO_TYPE_WEIGHT: Record<EcoChangeType, number> = {
  stackup: 14, 'net-removed': 11, 'component-removed': 10, layer: 9,
  'net-modified': 8, 'component-modified': 7, 'net-added': 5,
  'component-added': 5, bom: 4, other: 3, documentation: 1,
};
const SEVERITY_MULT: Record<ReviewSeverity, number> = {
  critical: 2, major: 1.4, minor: 1, info: 0.5,
};

/**
 * Impact/risk heuristic: sum of per-change type weights scaled by severity,
 * plus breadth (unique components/nets/layers touched), capped at 100.
 * It is a triage aid, not a substitute for engineering judgement.
 */
export function analyzeEcoImpact(changes: readonly EcoChange[]): EcoImpact {
  const byType: Record<string, number> = {};
  const bySeverity: Record<ReviewSeverity, number> = { critical: 0, major: 0, minor: 0, info: 0 };
  const comps = new Set<string>(); const nets = new Set<string>();
  const layers = new Set<string>(); const areas = new Set<string>();
  let raw = 0;
  for (const c of changes) {
    byType[c.type] = (byType[c.type] ?? 0) + 1;
    bySeverity[c.severity] += 1;
    raw += ECO_TYPE_WEIGHT[c.type] * SEVERITY_MULT[c.severity];
    if (c.refDes) comps.add(c.refDes);
    if (c.netName) nets.add(c.netName);
    if (c.layerName) layers.add(c.layerName);
    if (c.area) areas.add(c.area);
    for (const e of c.evidence) {
      if (e.kind === 'component') comps.add(e.label);
      if (e.kind === 'net') nets.add(e.label);
      if (e.kind === 'layer') layers.add(e.label);
    }
  }
  const breadth = Math.min(20, comps.size * 0.8 + nets.size * 0.8 + layers.size * 1.5);
  const riskScore = changes.length ? Math.min(100, Math.round(raw + breadth)) : 0;
  const riskLevel: EcoImpact['riskLevel'] =
    riskScore === 0 ? 'none' : riskScore < 20 ? 'low' : riskScore < 45 ? 'medium'
      : riskScore < 70 ? 'high' : 'critical';
  const factors: string[] = [];
  if (bySeverity.critical) factors.push(`${bySeverity.critical} critical-severity change(s)`);
  if (byType.stackup) factors.push(`${byType.stackup} stackup change(s) — affects impedance/fabrication`);
  if (byType['net-removed']) factors.push(`${byType['net-removed']} net removal(s) — connectivity risk`);
  if (byType['component-removed']) factors.push(`${byType['component-removed']} component removal(s)`);
  if (nets.size) factors.push(`${nets.size} net(s) affected`);
  if (comps.size) factors.push(`${comps.size} component(s) affected`);
  if (layers.size) factors.push(`${layers.size} layer(s) affected`);
  if (!changes.length) factors.push('No ECO changes recorded');
  return {
    totalChanges: changes.length, byType, bySeverity,
    affectedComponents: [...comps].sort(), affectedNets: [...nets].sort(),
    affectedLayers: [...layers].sort(), affectedAreas: [...areas].sort(),
    riskScore, riskLevel, factors,
  };
}

/* ------------------------------------------------------- approvals & gate */

export function recordApproval(
  session: ReviewSession,
  input: { role: string; name: string; decision: ApprovalDecision; comment?: string; conditions?: string },
  opts: { now?: string } = {},
): ReviewSession {
  const role = input.role.trim();
  const name = input.name.trim();
  if (!role || !name) return session;
  const at = nowIso(opts.now);
  const existing = session.approvals.find(
    (a) => a.role.toLowerCase() === role.toLowerCase() && a.name.toLowerCase() === name.toLowerCase(),
  );
  const approval: Approval = {
    id: existing?.id ?? reviewUid('approval'),
    role, name,
    decision: input.decision,
    comment: (input.comment ?? '').trim(),
    conditions: (input.conditions ?? '').trim(),
    at: input.decision === 'pending' ? null : at,
    updatedAt: at,
  };
  const approvals = existing
    ? session.approvals.map((a) => (a.id === existing.id ? approval : a))
    : [...session.approvals, approval];
  return touch({ ...session, approvals }, at,
    audit(name, 'approval-recorded', `${role}: ${input.decision}${approval.conditions ? ` (${approval.conditions})` : ''}`, at));
}

export function updateGateConfig(
  session: ReviewSession,
  patch: Partial<GateConfig>,
  opts: { actor?: string; now?: string } = {},
): ReviewSession {
  const at = nowIso(opts.now);
  const actor = opts.actor || session.metadata.reviewer || 'reviewer';
  const gateConfig: GateConfig = {
    ...session.gateConfig, ...patch,
    requiredRoles: (patch.requiredRoles ?? session.gateConfig.requiredRoles)
      .map((r) => r.trim()).filter(Boolean),
    quorum: Math.max(0, Math.floor(patch.quorum ?? session.gateConfig.quorum)),
  };
  return touch({ ...session, gateConfig }, at,
    audit(actor, 'gate-config-updated', `required=[${gateConfig.requiredRoles.join(', ')}] quorum=${gateConfig.quorum}`, at));
}

export interface GateResult {
  ready: boolean;
  blockers: string[];
  warnings: string[];
  requiredRoles: string[];
  satisfiedRoles: string[];
  missingRoles: string[];
  rejectedRoles: string[];
  conditionalRoles: string[];
  quorumNeeded: number;
  quorumMet: boolean;
  openCritical: number;
  openMajor: number;
  checklist: ChecklistProgress;
}

export function evaluateGate(session: ReviewSession): GateResult {
  const cfg = session.gateConfig;
  const requiredRoles = cfg.requiredRoles.map((r) => r.trim()).filter(Boolean);
  const byRole = new Map<string, Approval[]>();
  for (const a of session.approvals) {
    const key = a.role.trim().toLowerCase();
    byRole.set(key, [...(byRole.get(key) ?? []), a]);
  }
  const satisfiedRoles: string[] = [];
  const missingRoles: string[] = [];
  const rejectedRoles: string[] = [];
  const conditionalRoles: string[] = [];
  for (const role of requiredRoles) {
    const list = byRole.get(role.toLowerCase()) ?? [];
    if (list.some((a) => a.decision === 'rejected')) rejectedRoles.push(role);
    if (list.some((a) => a.decision === 'approved' || a.decision === 'conditional')) {
      satisfiedRoles.push(role);
      if (!list.some((a) => a.decision === 'approved')) conditionalRoles.push(role);
    } else {
      missingRoles.push(role);
    }
  }
  const quorumNeeded = cfg.quorum > 0 ? Math.min(cfg.quorum, requiredRoles.length) : requiredRoles.length;
  const quorumMet = satisfiedRoles.length >= quorumNeeded && rejectedRoles.length === 0;
  const open = session.findings.filter((f) => f.status === 'open' || f.status === 'action');
  const openCritical = open.filter((f) => f.severity === 'critical').length;
  const openMajor = open.filter((f) => f.severity === 'major').length;
  const progress = checklistProgress(session);
  const blockers: string[] = [];
  const warnings: string[] = [];
  if (rejectedRoles.length) blockers.push(`Rejected by: ${rejectedRoles.join(', ')}`);
  if (!quorumMet && requiredRoles.length) {
    blockers.push(`Approval quorum not met (${satisfiedRoles.length}/${quorumNeeded}); missing: ${missingRoles.join(', ') || 'none'}`);
  }
  if (cfg.blockOnOpenCritical && openCritical) {
    blockers.push(`${openCritical} open critical finding(s) — close or waive with reason`);
  } else if (openCritical) {
    warnings.push(`${openCritical} open critical finding(s)`);
  }
  if (cfg.blockOnOpenMajor && openMajor) {
    blockers.push(`${openMajor} open major finding(s)`);
  } else if (openMajor) {
    warnings.push(`${openMajor} open major finding(s)`);
  }
  if (progress.pending > 0) {
    const msg = `Checklist incomplete (${progress.done}/${progress.total} answered)`;
    if (cfg.blockOnIncompleteChecklist) blockers.push(msg); else warnings.push(msg);
  }
  if (progress.fail > 0) warnings.push(`${progress.fail} checklist item(s) marked fail`);
  if (conditionalRoles.length) {
    warnings.push(`Conditional approval from: ${conditionalRoles.join(', ')} — conditions must be tracked`);
  }
  const pendingAuto = session.autoQueue.filter((q) => q.status === 'pending').length;
  if (pendingAuto) warnings.push(`${pendingAuto} auto-populated finding(s) awaiting accept/dismiss`);
  return {
    ready: blockers.length === 0,
    blockers, warnings, requiredRoles, satisfiedRoles, missingRoles,
    rejectedRoles, conditionalRoles, quorumNeeded, quorumMet,
    openCritical, openMajor, checklist: progress,
  };
}

/* ------------------------------------------------------- metrics/readiness */

export interface ReviewMetrics {
  findingsTotal: number;
  bySeverity: Record<ReviewSeverity, number>;
  byStatus: Record<FindingStatus, number>;
  byCategory: Record<string, number>;
  openCount: number;
  overdueCount: number;
  autoPending: number;
  autoAccepted: number;
  autoDismissed: number;
  checklist: ChecklistProgress;
  eco: EcoImpact;
  gate: GateResult;
}

export function computeMetrics(session: ReviewSession, todayIso = new Date().toISOString()): ReviewMetrics {
  const bySeverity: Record<ReviewSeverity, number> = { critical: 0, major: 0, minor: 0, info: 0 };
  const byStatus: Record<FindingStatus, number> = { open: 0, action: 0, verified: 0, closed: 0, waived: 0 };
  const byCategory: Record<string, number> = {};
  for (const f of session.findings) {
    bySeverity[f.severity] += 1;
    byStatus[f.status] += 1;
    byCategory[f.category] = (byCategory[f.category] ?? 0) + 1;
  }
  return {
    findingsTotal: session.findings.length,
    bySeverity, byStatus, byCategory,
    openCount: byStatus.open + byStatus.action,
    overdueCount: session.findings.filter((f) => isFindingOverdue(f, todayIso)).length,
    autoPending: session.autoQueue.filter((q) => q.status === 'pending').length,
    autoAccepted: session.autoQueue.filter((q) => q.status === 'accepted').length,
    autoDismissed: session.autoQueue.filter((q) => q.status === 'dismissed').length,
    checklist: checklistProgress(session),
    eco: analyzeEcoImpact(session.eco.changes),
    gate: evaluateGate(session),
  };
}

export interface Readiness {
  /** 0–100. Checklist 35 + findings 40 + approvals/gate 15 + package completeness 10. */
  score: number;
  grade: 'ready' | 'nearly-ready' | 'in-progress' | 'not-ready';
  factors: string[];
}

/**
 * Batch 2B: has this review actually started? A fresh session is
 * auto-created (and autosaved) with a pending general checklist, so
 * mere persistence does NOT count as started. Any answered checklist
 * item, finding, auto-queue entry, ECO change/redline, approval,
 * freeze, or filled metadata counts — including in a persisted /
 * imported session.
 */
export function isReviewStarted(session: ReviewSession): boolean {
  if (session.findings.length > 0) return true;
  // Pending auto-queue entries are system-generated on panel open;
  // they do not mean the user started the review. A decided
  // (accepted/dismissed) auto item does.
  if (session.autoQueue.some((q) => q.status !== 'pending')) return true;
  if (session.eco.changes.length > 0 || session.eco.redlines.length > 0) return true;
  if (session.eco.number.trim() || session.eco.title.trim()) return true;
  if (session.approvals.length > 0) return true;
  if (session.frozen) return true;
  const m = session.metadata;
  if (m.revision.trim() || m.reviewer.trim() || m.purpose.trim()) return true;
  if (m.disposition !== 'pending') return true;
  if (session.checklist.some((c) =>
    c.status !== 'pending' || c.comment.trim() || c.owner.trim()
    || c.due.trim() || c.evidence.length > 0)) return true;
  // Activity beyond creation (template applied counts only when it
  // added a non-default template; the default general checklist is
  // part of a fresh session).
  if (session.templateIds.some((t) => t !== 'general')) return true;
  if (session.activity.some((a) =>
    a.action !== 'session-created' && a.action !== 'auto-findings-ingested')) return true;
  return false;
}

export function computeReadiness(session: ReviewSession): Readiness {
  const m = computeMetrics(session);
  const factors: string[] = [];
  // Checklist: completion, minus fails.
  let checklistScore = m.checklist.total ? (m.checklist.done / m.checklist.total) * 35 : 0;
  checklistScore = Math.max(0, checklistScore - m.checklist.fail * 3);
  factors.push(`Checklist ${m.checklist.done}/${m.checklist.total} answered (${m.checklist.fail} fail)`);
  // Findings: start at 40, penalize unresolved by severity.
  let findingsScore = 40;
  for (const f of session.findings) {
    if (f.status === 'closed' || f.status === 'waived') continue;
    const base = f.severity === 'critical' ? 12 : f.severity === 'major' ? 6 : f.severity === 'minor' ? 2 : 0.5;
    findingsScore -= f.status === 'verified' ? base / 4 : base;
  }
  findingsScore = Math.max(0, findingsScore);
  factors.push(`${m.openCount} open finding(s), ${m.gate.openCritical} critical`);
  if (m.overdueCount) factors.push(`${m.overdueCount} overdue finding(s)`);
  // Approvals/gate.
  const gate = m.gate;
  let approvalScore = 0;
  if (gate.requiredRoles.length) {
    approvalScore = (gate.satisfiedRoles.length / gate.requiredRoles.length) * 15;
  } else {
    approvalScore = 7;
    factors.push('No required approval roles configured');
  }
  if (gate.rejectedRoles.length) { approvalScore = 0; factors.push(`Rejected by ${gate.rejectedRoles.join(', ')}`); }
  // Package completeness: metadata + ECO identification.
  let packageScore = 0;
  if (session.metadata.revision.trim()) packageScore += 2;
  if (session.metadata.reviewer.trim()) packageScore += 2;
  if (session.metadata.purpose.trim()) packageScore += 2;
  if (session.metadata.disposition !== 'pending') packageScore += 2;
  if (!session.eco.changes.length || session.eco.number.trim()) packageScore += 2;
  else factors.push('ECO changes present but ECO number not assigned');
  const score = Math.round(Math.min(100, checklistScore + findingsScore + approvalScore + packageScore));
  const grade: Readiness['grade'] =
    score >= 90 && gate.ready ? 'ready' : score >= 75 ? 'nearly-ready'
      : score >= 45 ? 'in-progress' : 'not-ready';
  return { score, grade, factors };
}

/* ------------------------------------------- validation / sanitize / IO */

const FINDING_STATUSES: FindingStatus[] = ['open', 'action', 'verified', 'closed', 'waived'];
const CHECKLIST_STATUSES: ChecklistStatus[] = ['pending', 'pass', 'fail', 'na', 'waived'];
const DISPOSITIONS: SessionDisposition[] = ['pending', 'approved', 'approved-with-actions', 'rejected', 'waived'];
const ECO_DISPOSITIONS: EcoDisposition[] = ['pending', 'use-as-is', 'rework', 'scrap'];
const DECISIONS: ApprovalDecision[] = ['pending', 'approved', 'rejected', 'conditional'];

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(str(v)) ? (str(v) as T) : fallback;
}

function sanitizeComments(raw: unknown): ReviewComment[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 1000).flatMap((c) => {
    if (!c || typeof c !== 'object') return [];
    const o = c as Record<string, unknown>;
    const body = str(o.body).trim();
    if (!body) return [];
    return [{ id: str(o.id) || reviewUid('cmt'), author: str(o.author) || 'reviewer', body, at: str(o.at) }];
  });
}

function sanitizeAudit(raw: unknown): AuditEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-1000).flatMap((a) => {
    if (!a || typeof a !== 'object') return [];
    const o = a as Record<string, unknown>;
    if (!str(o.action)) return [];
    return [{
      id: str(o.id) || reviewUid('aud'), at: str(o.at),
      actor: str(o.actor) || 'reviewer', action: str(o.action), detail: str(o.detail),
    }];
  });
}

function sanitizeAttachments(raw: unknown): AttachmentMeta[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 200).flatMap((a) => {
    if (!a || typeof a !== 'object') return [];
    const o = a as Record<string, unknown>;
    const name = str(o.name).trim();
    if (!name) return [];
    return [{
      id: str(o.id) || reviewUid('att'), name,
      sizeBytes: typeof o.sizeBytes === 'number' && o.sizeBytes >= 0 ? o.sizeBytes : null,
      mime: str(o.mime), note: str(o.note),
      addedAt: str(o.addedAt), addedBy: str(o.addedBy),
    }];
  });
}

export interface SanitizeResult {
  session: ReviewSession | null;
  rejected: number;
  errors: string[];
}

/** Validate/coerce an untrusted object into a session. Never throws. */
export function sanitizeReviewSession(raw: unknown): SanitizeResult {
  const errors: string[] = [];
  let rejected = 0;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { session: null, rejected: 0, errors: ['Root must be a review session object.'] };
  }
  const o = raw as Record<string, unknown>;
  if (o.schemaVersion !== undefined && o.schemaVersion !== REVIEW_SCHEMA_VERSION) {
    return {
      session: null, rejected: 0,
      errors: [`Unsupported review schema version: ${String(o.schemaVersion)} (expected ${REVIEW_SCHEMA_VERSION}).`],
    };
  }
  const meta = (o.metadata && typeof o.metadata === 'object' ? o.metadata : {}) as Record<string, unknown>;
  const at = str(o.updatedAt) || new Date().toISOString();
  const base = createReviewSession({
    boardName: str(meta.boardName) || 'Untitled board',
    boardKey: str(o.boardKey) || '',
    now: str(o.createdAt) || at,
  });

  const checklist: ChecklistItem[] = [];
  if (Array.isArray(o.checklist)) {
    for (const item of o.checklist.slice(0, 2000)) {
      if (!item || typeof item !== 'object') { rejected += 1; continue; }
      const c = item as Record<string, unknown>;
      const text = str(c.text).trim();
      if (!str(c.id) || !text) { rejected += 1; continue; }
      checklist.push({
        id: str(c.id),
        templateId: pick(c.templateId, Object.keys(CHECKLIST_TEMPLATES) as ChecklistTemplateId[], 'general'),
        section: str(c.section) || 'General', text, guidance: str(c.guidance),
        status: pick(c.status, CHECKLIST_STATUSES, 'pending'),
        severity: normalizeSeverity(c.severity ?? 'minor'),
        evidence: sanitizeEvidence(c.evidence),
        comment: str(c.comment), owner: str(c.owner), due: str(c.due),
        updatedAt: str(c.updatedAt) || at,
      });
    }
  }

  const findings: Finding[] = [];
  if (Array.isArray(o.findings)) {
    for (const item of o.findings.slice(0, 5000)) {
      if (!item || typeof item !== 'object') { rejected += 1; continue; }
      const f = item as Record<string, unknown>;
      const title = str(f.title).trim();
      if (!str(f.id) || !title) { rejected += 1; continue; }
      findings.push({
        id: str(f.id),
        rid: str(f.rid).trim() || nextRid(findings),
        title, description: str(f.description),
        severity: normalizeSeverity(f.severity ?? 'major'),
        category: normalizeCategory(f.category ?? 'general'),
        status: pick(f.status, FINDING_STATUSES, 'open'),
        source: pick(f.source, ['manual', 'selection', 'auto', 'import'] as const, 'import'),
        sourceDetail: str(f.sourceDetail),
        assignee: str(f.assignee), due: str(f.due),
        evidence: sanitizeEvidence(f.evidence),
        thread: sanitizeComments(f.thread),
        attachments: sanitizeAttachments(f.attachments),
        audit: sanitizeAudit(f.audit),
        waiverReason: str(f.waiverReason), resolution: str(f.resolution),
        createdBy: str(f.createdBy), createdAt: str(f.createdAt) || at,
        updatedAt: str(f.updatedAt) || at,
      });
    }
  }

  const autoQueue: AutoQueueItem[] = [];
  if (Array.isArray(o.autoQueue)) {
    for (const item of o.autoQueue.slice(0, 5000)) {
      if (!item || typeof item !== 'object') { rejected += 1; continue; }
      const q = item as Record<string, unknown>;
      const title = str(q.title).trim();
      if (!str(q.id) || !title) { rejected += 1; continue; }
      const evidence = sanitizeEvidence(q.evidence);
      autoQueue.push({
        id: str(q.id),
        fingerprint: str(q.fingerprint) || fingerprintFinding(title, evidence),
        source: str(q.source) || 'import',
        severity: normalizeSeverity(q.severity),
        category: normalizeCategory(q.category),
        title, description: str(q.description), evidence,
        suggestedAssignee: str(q.suggestedAssignee), due: str(q.due),
        status: pick(q.status, ['pending', 'accepted', 'dismissed'] as const, 'pending'),
        dismissReason: str(q.dismissReason), decidedAt: str(q.decidedAt),
        decidedBy: str(q.decidedBy), findingId: str(q.findingId),
        createdAt: str(q.createdAt) || at, updatedAt: str(q.updatedAt) || at,
      });
    }
  }

  const ecoRaw = (o.eco && typeof o.eco === 'object' ? o.eco : {}) as Record<string, unknown>;
  const changes: EcoChange[] = [];
  if (Array.isArray(ecoRaw.changes)) {
    for (const item of ecoRaw.changes.slice(0, 5000)) {
      if (!item || typeof item !== 'object') { rejected += 1; continue; }
      const c = item as Record<string, unknown>;
      const title = str(c.title).trim();
      if (!str(c.id) || !title) { rejected += 1; continue; }
      const draft = {
        type: normalizeEcoChangeType(c.type), title,
        refDes: str(c.refDes), netName: str(c.netName), layerName: str(c.layerName),
      };
      changes.push({
        id: str(c.id), fingerprint: str(c.fingerprint) || fingerprintEcoChange(draft),
        ...draft,
        description: str(c.description), area: str(c.area),
        before: str(c.before), after: str(c.after),
        severity: normalizeSeverity(c.severity ?? 'minor'),
        evidence: sanitizeEvidence(c.evidence),
        createdAt: str(c.createdAt) || at, updatedAt: str(c.updatedAt) || at,
      });
    }
  }
  const redlines: Redline[] = [];
  if (Array.isArray(ecoRaw.redlines)) {
    for (const item of ecoRaw.redlines.slice(0, 1000)) {
      if (!item || typeof item !== 'object') { rejected += 1; continue; }
      const r = item as Record<string, unknown>;
      if (!str(r.id) || !str(r.instruction).trim()) { rejected += 1; continue; }
      redlines.push({
        id: str(r.id), targetLabel: str(r.targetLabel) || 'Board',
        instruction: str(r.instruction), evidence: sanitizeEvidence(r.evidence),
        author: str(r.author),
        status: pick(r.status, ['open', 'applied', 'rejected'] as const, 'open'),
        createdAt: str(r.createdAt) || at, updatedAt: str(r.updatedAt) || at,
      });
    }
  }

  const approvals: Approval[] = [];
  if (Array.isArray(o.approvals)) {
    for (const item of o.approvals.slice(0, 200)) {
      if (!item || typeof item !== 'object') { rejected += 1; continue; }
      const a = item as Record<string, unknown>;
      if (!str(a.role).trim() || !str(a.name).trim()) { rejected += 1; continue; }
      const decision = pick(a.decision, DECISIONS, 'pending');
      approvals.push({
        id: str(a.id) || reviewUid('approval'),
        role: str(a.role).trim(), name: str(a.name).trim(), decision,
        comment: str(a.comment), conditions: str(a.conditions),
        at: decision === 'pending' ? null : (str(a.at) || at),
        updatedAt: str(a.updatedAt) || at,
      });
    }
  }

  const gateRaw = (o.gateConfig && typeof o.gateConfig === 'object' ? o.gateConfig : {}) as Record<string, unknown>;
  const frozenRaw = (o.frozen && typeof o.frozen === 'object' ? o.frozen : null) as Record<string, unknown> | null;
  const templateIds = Array.isArray(o.templateIds)
    ? [...new Set(o.templateIds.map((t) => str(t)).filter(
        (t): t is ChecklistTemplateId => t in CHECKLIST_TEMPLATES))]
    : base.templateIds;

  const session: ReviewSession = {
    ...base,
    id: str(o.id) || base.id,
    boardKey: str(o.boardKey) || base.boardKey,
    metadata: {
      boardName: str(meta.boardName) || base.metadata.boardName,
      revision: str(meta.revision), reviewer: str(meta.reviewer),
      date: str(meta.date) || base.metadata.date,
      purpose: str(meta.purpose),
      disposition: pick(meta.disposition, DISPOSITIONS, 'pending'),
    },
    templateIds: templateIds.length ? templateIds : base.templateIds,
    checklist: Array.isArray(o.checklist) ? checklist : base.checklist,
    findings, autoQueue,
    eco: {
      number: str(ecoRaw.number), title: str(ecoRaw.title), reason: str(ecoRaw.reason),
      effectivity: str(ecoRaw.effectivity),
      disposition: pick(ecoRaw.disposition, ECO_DISPOSITIONS, 'pending'),
      baselineLabel: str(ecoRaw.baselineLabel), changes, redlines,
    },
    approvals,
    gateConfig: {
      requiredRoles: Array.isArray(gateRaw.requiredRoles)
        ? gateRaw.requiredRoles.map((r) => str(r).trim()).filter(Boolean).slice(0, 50)
        : base.gateConfig.requiredRoles,
      quorum: typeof gateRaw.quorum === 'number' && gateRaw.quorum >= 0
        ? Math.floor(gateRaw.quorum) : base.gateConfig.quorum,
      blockOnIncompleteChecklist: gateRaw.blockOnIncompleteChecklist === true,
      blockOnOpenCritical: gateRaw.blockOnOpenCritical !== false,
      blockOnOpenMajor: gateRaw.blockOnOpenMajor === true,
    },
    frozen: frozenRaw && str(frozenRaw.hash)
      ? {
          hash: str(frozenRaw.hash), algorithm: str(frozenRaw.algorithm) || 'unknown',
          at: str(frozenRaw.at), by: str(frozenRaw.by),
        }
      : null,
    activity: sanitizeAudit(o.activity),
    createdAt: str(o.createdAt) || base.createdAt,
    updatedAt: at,
  };
  return { session, rejected, errors };
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function reviewStorageKey(boardKey: string): string {
  return `${REVIEW_STORAGE_PREFIX}${boardKey}`;
}

export function saveReviewSession(
  storage: StorageLike, session: ReviewSession,
): { ok: boolean; error: string | null } {
  const res = writeBoardStorageJson('review', session.boardKey, session, storage);
  return { ok: res.ok, error: res.error ?? null };
}

export interface LoadResult {
  session: ReviewSession | null;
  /** True when stored data existed but was malformed/unusable. */
  recovered: boolean;
  error: string | null;
  rejected: number;
}

export function loadReviewSession(storage: StorageLike, boardKey: string): LoadResult {
  if (!isValidBoardKey(boardKey)) {
    return { session: null, recovered: false, error: null, rejected: 0 };
  }
  const legacyKey = reviewStorageKey(boardKey);
  const parsed = readBoardStorageJson<unknown>('review', boardKey, { legacyKey, storage });
  if (parsed === null) {
    // Distinguish missing key vs corrupt JSON
    try {
      const raw = storage.getItem(buildBoardStorageKey('review', boardKey)) ?? storage.getItem(legacyKey);
      if (raw) {
        return { session: null, recovered: true, rejected: 0, error: 'Stored review data is corrupt (could not be parsed).' };
      }
    } catch (err) {
      return { session: null, recovered: true, error: err instanceof Error ? err.message : String(err), rejected: 0 };
    }
    return { session: null, recovered: false, error: null, rejected: 0 };
  }
  try {
    const { session, rejected, errors } = sanitizeReviewSession(parsed);
    if (!session) {
      return { session: null, recovered: true, error: errors.join(' ') || 'Stored review was unusable.', rejected };
    }
    return { session, recovered: rejected > 0, error: null, rejected };
  } catch (err) {
    return {
      session: null, recovered: true, rejected: 0,
      error: `Stored review was corrupt and was ignored: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export interface ReviewPackage {
  kind: 'pcb-design-review-package';
  schemaVersion: typeof REVIEW_SCHEMA_VERSION;
  exportedAt: string;
  redacted: boolean;
  session: ReviewSession;
}

export function serializeReviewPackage(
  session: ReviewSession,
  opts: { redact?: boolean; now?: string } = {},
): string {
  const pkg: ReviewPackage = {
    kind: 'pcb-design-review-package',
    schemaVersion: REVIEW_SCHEMA_VERSION,
    exportedAt: nowIso(opts.now),
    redacted: Boolean(opts.redact),
    session: opts.redact ? redactSession(session) : session,
  };
  return JSON.stringify(pkg, null, 2);
}

export type ParsePackageResult =
  | { ok: true; session: ReviewSession; rejected: number; redacted: boolean }
  | { ok: false; error: string };

export function parseReviewPackage(jsonText: string): ParsePackageResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'JSON root must be a review package or session object.' };
  }
  const o = parsed as Record<string, unknown>;
  const isPackage = o.kind === 'pcb-design-review-package' || 'session' in o;
  if (isPackage && o.schemaVersion !== undefined && o.schemaVersion !== REVIEW_SCHEMA_VERSION) {
    return { ok: false, error: `Unsupported package schema version: ${String(o.schemaVersion)}` };
  }
  const { session, rejected, errors } = sanitizeReviewSession(isPackage ? o.session : o);
  if (!session) return { ok: false, error: errors.join(' ') || 'Package contained no usable session.' };
  return { ok: true, session, rejected, redacted: o.redacted === true };
}

/* ----------------------------------------------------------------- reports */

export {
  buildEcoCsv,
  buildFindingsCsv,
  buildHtmlReport,
  buildMarkdownReport,
  escapeHtml,
  escapeReviewCsvCell,
  reviewReportFileName,
  type ReportKind,
  type ReportOptions,
} from './reviewReports';
