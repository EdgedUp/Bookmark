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

let uidCounter = 0;
export function reviewUid(prefix = 'rev'): string {
  uidCounter += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${uidCounter.toString(36)}${rand}`;
}

function nowIso(now?: string): string {
  return now && now.trim() ? now : new Date().toISOString();
}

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

function audit(actor: string, action: string, detail: string, at: string): AuditEntry {
  return { id: reviewUid('aud'), at, actor: actor || 'reviewer', action, detail };
}

function touch(session: ReviewSession, at: string, entry?: AuditEntry): ReviewSession {
  return {
    ...session,
    updatedAt: at,
    activity: entry ? [...session.activity.slice(-499), entry] : session.activity,
  };
}

/* -------------------------------------------------------------- templates */

interface TemplateItemDef {
  section: string;
  text: string;
  severity: ReviewSeverity;
  guidance: string;
}

export interface ChecklistTemplate {
  id: ChecklistTemplateId;
  label: string;
  description: string;
  items: TemplateItemDef[];
}

const ti = (section: string, text: string, severity: ReviewSeverity, guidance = ''): TemplateItemDef => ({
  section, text, severity, guidance,
});

export const CHECKLIST_TEMPLATES: Record<ChecklistTemplateId, ChecklistTemplate> = {
  'hi-rel': {
    id: 'hi-rel',
    label: 'Hi-Rel / Space',
    description: 'MIL / space-grade design review: derating, parts control, workmanship, screening.',
    items: [
      ti('Parts', 'All parts are on the approved parts list / QPL-QML or have an approved deviation', 'critical', 'Cross-check BOM against APL; flag commercial-grade substitutions.'),
      ti('Parts', 'EEE derating analysis complete (voltage, current, power, temperature) per project derating criteria', 'critical'),
      ti('Parts', 'Single-point failures and FMEA reviewed; no unmitigated catastrophic failure modes', 'critical'),
      ti('Design', 'Worst-case analysis (WCA) complete for critical circuits incl. radiation/SEE where applicable', 'major'),
      ti('Design', 'Creepage/clearance and corona/high-voltage spacing verified for operating environment', 'major'),
      ti('Materials', 'Materials & processes list approved; outgassing (ASTM E595) acceptable for vacuum use', 'major'),
      ti('Materials', 'Conformal coat / staking plan defined for vibration and thermal cycling', 'major'),
      ti('Workmanship', 'Soldering & workmanship standard invoked (e.g. IPC J-STD-001 Space Addendum / NASA-STD-8739)', 'major'),
      ti('Workmanship', 'ESD controls and handling plan documented for flight hardware', 'minor'),
      ti('Verification', 'Qualification / protoflight test flow defined (vibration, thermal vacuum/cycle, burn-in)', 'major'),
      ti('Verification', 'Radiation hardness assurance (RHA) levels verified against mission dose', 'major'),
      ti('Documentation', 'As-designed vs as-built configuration and traceability plan in place', 'minor'),
    ],
  },
  general: {
    id: 'general',
    label: 'General',
    description: 'Baseline PDR/CDR-style review applicable to any board spin.',
    items: [
      ti('Requirements', 'Design meets all allocated requirements; open TBD/TBR items listed with owners', 'critical'),
      ti('Requirements', 'Interfaces (electrical, mechanical, software) defined and consistent with ICD', 'major'),
      ti('Design', 'Schematic peer review complete; no unresolved reviewer comments', 'major'),
      ti('Design', 'Layout review complete (placement, routing, planes, keep-outs)', 'major'),
      ti('Analysis', 'Power budget and thermal analysis within allocation with margin', 'major'),
      ti('Analysis', 'Signal/power integrity analysis done where required', 'minor'),
      ti('Risk', 'Top risks identified with mitigation and fallback plans', 'major'),
      ti('Schedule', 'Long-lead parts identified; procurement risk accepted by program', 'minor'),
      ti('Verification', 'Test plan covers requirements verification (analysis/inspection/test/demo)', 'major'),
      ti('Documentation', 'Drawing package, BOM, and revision history complete and released', 'minor'),
    ],
  },
  fabrication: {
    id: 'fabrication',
    label: 'Fabrication (DFM)',
    description: 'Bare-board manufacturability, stackup, tolerances, panelization.',
    items: [
      ti('Stackup', 'Stackup, materials, and impedance targets specified and achievable by chosen fab', 'critical'),
      ti('Geometry', 'Min trace/space, annular ring, and drill sizes within fab capability with margin', 'major'),
      ti('Geometry', 'Copper-to-edge, slot, and cutout clearances meet fab rules', 'major'),
      ti('Finish', 'Surface finish, solder mask, and legend specified; mask dams adequate', 'minor'),
      ti('Tolerances', 'Board outline, hole, and impedance tolerances stated on fab drawing', 'major'),
      ti('Panel', 'Panelization, fiducials, tooling holes, and depanelization method defined', 'minor'),
      ti('Quality', 'Fab notes invoke IPC class, UL/flammability, and material certs as required', 'major'),
      ti('Quality', 'Test coupon / impedance coupon requirements specified', 'minor'),
      ti('Data', 'Gerber/ODB++/IPC-2581 package verified (apertures, drill, netlist compare)', 'critical'),
    ],
  },
  assembly: {
    id: 'assembly',
    label: 'Assembly (DFA)',
    description: 'SMT/through-hole assembly, reflow, inspection, and test access.',
    items: [
      ti('Placement', 'Component spacing allows pick-and-place, rework, and inspection access', 'major'),
      ti('Placement', 'Polarity / pin-1 markings unambiguous; no mirrored footprints', 'critical'),
      ti('Process', 'Reflow profile compatible with all parts (MSL, peak temp, large thermal masses)', 'major'),
      ti('Process', 'Wave/selective solder or hand-solder steps identified for through-hole parts', 'minor'),
      ti('Inspection', 'AOI / X-ray inspection plan covers BGA/QFN hidden joints', 'major'),
      ti('Test', 'ICT / flying-probe / boundary-scan access adequate; test points not tented', 'major'),
      ti('BOM', 'BOM has approved alternates for sole-source / long-lead parts', 'major'),
      ti('BOM', 'DNP / variant population clearly documented per assembly variant', 'minor'),
      ti('Handling', 'ESD, moisture-sensitivity, and bake-out handling notes on assembly drawing', 'minor'),
    ],
  },
  electrical: {
    id: 'electrical',
    label: 'Electrical',
    description: 'Power, signal integrity, grounding, protection, and EMC.',
    items: [
      ti('Power', 'Power tree, sequencing, and inrush verified; regulators stable with actual loads', 'critical'),
      ti('Power', 'Decoupling strategy adequate per device; bulk capacitance and PDN impedance checked', 'major'),
      ti('Signal', 'High-speed interfaces meet length/skew/impedance constraints; reference planes continuous', 'major'),
      ti('Signal', 'Clock distribution, termination, and crosstalk reviewed', 'major'),
      ti('Grounding', 'Grounding/shielding strategy defined; chassis vs signal ground bonding reviewed', 'major'),
      ti('Protection', 'ESD, overvoltage, overcurrent, and reverse-polarity protection adequate', 'major'),
      ti('EMC', 'EMC design rules applied (filtering, connector shielding, edge rates)', 'minor'),
      ti('Analog', 'Analog front-end noise, offset, and calibration reviewed', 'minor'),
      ti('Safety', 'Isolation barriers, creepage/clearance, and safety agency requirements met', 'critical'),
    ],
  },
  mechanical: {
    id: 'mechanical',
    label: 'Mechanical',
    description: 'Fit, mounting, thermal path, connectors, and environment.',
    items: [
      ti('Fit', 'Board outline, keep-outs, and height restrictions verified against enclosure model', 'critical'),
      ti('Fit', 'Connector mating, cable bend radius, and access for mating/unmating verified', 'major'),
      ti('Mounting', 'Mounting holes, standoffs, and fastener torque / thread engagement defined', 'major'),
      ti('Thermal', 'Thermal path for hot components (heatsinks, vias, chassis conduction) verified', 'major'),
      ti('Structural', 'Board stiffness, vibration/shock response, and heavy-part retention reviewed', 'major'),
      ti('Tolerance', 'Tolerance stack-up for mating features within limits', 'minor'),
      ti('Environment', 'Operating/storage temperature, humidity, and altitude ratings verified', 'minor'),
      ti('Service', 'Field replacement / service access and labeling reviewed', 'minor'),
    ],
  },
  documentation: {
    id: 'documentation',
    label: 'Documentation',
    description: 'Drawings, specs, procedures, and configuration control.',
    items: [
      ti('Drawings', 'Schematic, assembly, and fab drawings released at correct revision', 'critical'),
      ti('Drawings', 'BOM revision matches assembly drawing; approved alternates listed', 'major'),
      ti('Specs', 'Procurement / performance specifications current and traceable to requirements', 'major'),
      ti('Procedures', 'Assembly, test, and acceptance procedures written and reviewed', 'major'),
      ti('Config', 'ECO / revision history complete; effectivity and disposition recorded', 'major'),
      ti('Config', 'Firmware/software version compatibility with this hardware revision stated', 'minor'),
      ti('Compliance', 'Regulatory / compliance evidence (UL, CE, RoHS/REACH) on file as applicable', 'minor'),
      ti('Archive', 'Design database, libraries, and analysis files archived under configuration control', 'minor'),
    ],
  },
};

export const CHECKLIST_TEMPLATE_LIST: ChecklistTemplate[] = Object.values(CHECKLIST_TEMPLATES);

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
    boardKey: input.boardKey || 'default',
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

/* ------------------------------------------------------------ freeze/hash */

/** Stable JSON with sorted object keys (for hashing / comparison). */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(',')}}`;
}

/** Content that defines the frozen snapshot (excludes the freeze record itself + activity). */
export function snapshotPayload(session: ReviewSession): string {
  const { frozen: _frozen, activity: _activity, updatedAt: _updatedAt, ...rest } = session;
  return canonicalStringify(rest);
}

/** FNV-1a 64-bit. Non-cryptographic integrity checksum — labelled as such. */
export function fnv1a64Hex(text: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i) & 0xff);
    hash = (hash * prime) & mask;
    hash ^= BigInt((text.charCodeAt(i) >> 8) & 0xff);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export function freezeSnapshotSync(
  session: ReviewSession, by = '', now?: string,
): ReviewSession {
  const at = nowIso(now);
  const actor = by || session.metadata.reviewer || 'reviewer';
  const frozen: FrozenSnapshot = {
    hash: fnv1a64Hex(snapshotPayload(session)),
    algorithm: 'FNV-1a-64 (non-cryptographic checksum)',
    at, by: actor,
  };
  return touch({ ...session, frozen }, at,
    audit(actor, 'snapshot-frozen', `${frozen.algorithm}: ${frozen.hash}`, at));
}

/** SHA-256 via WebCrypto when available; falls back to the FNV checksum. */
export async function freezeSnapshot(
  session: ReviewSession, by = '', now?: string,
): Promise<ReviewSession> {
  const at = nowIso(now);
  const actor = by || session.metadata.reviewer || 'reviewer';
  const payload = snapshotPayload(session);
  try {
    const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
    if (subtle && typeof TextEncoder !== 'undefined') {
      const digest = await subtle.digest('SHA-256', new TextEncoder().encode(payload));
      const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const frozen: FrozenSnapshot = { hash, algorithm: 'SHA-256', at, by: actor };
      return touch({ ...session, frozen }, at,
        audit(actor, 'snapshot-frozen', `SHA-256: ${hash}`, at));
    }
  } catch {
    // fall through to checksum
  }
  return freezeSnapshotSync(session, actor, at);
}

export function verifyFrozenSnapshot(session: ReviewSession): {
  frozen: boolean;
  matches: boolean | null;
  note: string;
} {
  if (!session.frozen) return { frozen: false, matches: null, note: 'No frozen snapshot.' };
  if (session.frozen.algorithm.startsWith('FNV')) {
    const matches = fnv1a64Hex(snapshotPayload(session)) === session.frozen.hash;
    return {
      frozen: true, matches,
      note: matches ? 'Content matches frozen checksum.' : 'Content has changed since freeze.',
    };
  }
  return {
    frozen: true, matches: null,
    note: `Frozen with ${session.frozen.algorithm}; checking SHA-256 asynchronously…`,
  };
}

/** Verify both FNV-1a-64 and WebCrypto SHA-256 frozen snapshots. */
export async function verifyFrozenSnapshotAsync(session: ReviewSession): Promise<{
  frozen: boolean;
  matches: boolean | null;
  note: string;
}> {
  if (!session.frozen) return { frozen: false, matches: null, note: 'No frozen snapshot.' };
  if (session.frozen.algorithm.startsWith('FNV')) return verifyFrozenSnapshot(session);
  if (session.frozen.algorithm === 'SHA-256') {
    try {
      const subtle = (globalThis as { crypto?: Crypto }).crypto?.subtle;
      if (subtle && typeof TextEncoder !== 'undefined') {
        const digest = await subtle.digest('SHA-256', new TextEncoder().encode(snapshotPayload(session)));
        const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
        const matches = hash === session.frozen.hash;
        return {
          frozen: true, matches,
          note: matches ? 'Content matches frozen SHA-256 digest.' : 'Content has changed since freeze (SHA-256 mismatch).',
        };
      }
    } catch {
      // fall through
    }
  }
  return {
    frozen: true, matches: null,
    note: `Frozen with ${session.frozen.algorithm}; WebCrypto unavailable to verify.`,
  };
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
    boardKey: str(o.boardKey) || 'default',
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
  return `${REVIEW_STORAGE_PREFIX}${boardKey || 'default'}`;
}

export function saveReviewSession(
  storage: StorageLike, session: ReviewSession,
): { ok: boolean; error: string | null } {
  try {
    storage.setItem(reviewStorageKey(session.boardKey), JSON.stringify(session));
    return { ok: true, error: null };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export interface LoadResult {
  session: ReviewSession | null;
  /** True when stored data existed but was malformed/unusable. */
  recovered: boolean;
  error: string | null;
  rejected: number;
}

export function loadReviewSession(storage: StorageLike, boardKey: string): LoadResult {
  let raw: string | null;
  try {
    raw = storage.getItem(reviewStorageKey(boardKey));
  } catch (err) {
    return { session: null, recovered: true, error: err instanceof Error ? err.message : String(err), rejected: 0 };
  }
  if (!raw) return { session: null, recovered: false, error: null, rejected: 0 };
  try {
    const { session, rejected, errors } = sanitizeReviewSession(JSON.parse(raw));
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

/* ------------------------------------------------------------------- merge */

export interface MergeConflict {
  kind: 'metadata' | 'checklist' | 'finding' | 'autoQueue' | 'ecoChange' | 'redline' | 'approval' | 'eco' | 'gateConfig';
  id: string;
  label: string;
  kept: 'base' | 'incoming';
  reason: string;
}

export interface MergeResult {
  session: ReviewSession;
  conflicts: MergeConflict[];
  added: number;
  updated: number;
  unchanged: number;
}

function mergeById<T extends { id: string; updatedAt: string }>(
  base: readonly T[], incoming: readonly T[],
  kind: MergeConflict['kind'], label: (item: T) => string,
  conflicts: MergeConflict[], counts: { added: number; updated: number; unchanged: number },
): T[] {
  const byId = new Map(base.map((item) => [item.id, item]));
  const order = base.map((item) => item.id);
  for (const item of incoming) {
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      order.push(item.id);
      counts.added += 1;
      continue;
    }
    if (canonicalStringify(existing) === canonicalStringify(item)) {
      counts.unchanged += 1;
      continue;
    }
    if (item.updatedAt > existing.updatedAt) {
      byId.set(item.id, item);
      counts.updated += 1;
      conflicts.push({
        kind, id: item.id, label: label(item), kept: 'incoming',
        reason: `Incoming is newer (${item.updatedAt} > ${existing.updatedAt}).`,
      });
    } else {
      counts.unchanged += 1;
      conflicts.push({
        kind, id: item.id, label: label(item), kept: 'base',
        reason: item.updatedAt === existing.updatedAt
          ? 'Same updatedAt but different content; kept base.'
          : `Base is newer (${existing.updatedAt} > ${item.updatedAt}).`,
      });
    }
  }
  return order.map((id) => byId.get(id)!).filter(Boolean);
}

/**
 * Merge an imported session into the current one, entity-by-entity by
 * id + updatedAt (newer wins; ties keep base). Every divergence is reported.
 * Approvals merge by role+name identity. RIDs are re-sequenced if an incoming
 * finding's RID collides with a different local finding.
 */
export function mergeReviewSessions(
  base: ReviewSession, incoming: ReviewSession,
  opts: { actor?: string; now?: string } = {},
): MergeResult {
  const at = nowIso(opts.now);
  const actor = opts.actor || base.metadata.reviewer || 'reviewer';
  const conflicts: MergeConflict[] = [];
  const counts = { added: 0, updated: 0, unchanged: 0 };

  const checklist = mergeById(base.checklist, incoming.checklist, 'checklist', (c) => c.text, conflicts, counts);
  let findings = mergeById(base.findings, incoming.findings, 'finding', (f) => `${f.rid}: ${f.title}`, conflicts, counts);
  const autoQueue = mergeById(base.autoQueue, incoming.autoQueue, 'autoQueue', (q) => q.title, conflicts, counts);
  const changes = mergeById(base.eco.changes, incoming.eco.changes, 'ecoChange', (c) => c.title, conflicts, counts);
  const redlines = mergeById(base.eco.redlines, incoming.eco.redlines, 'redline', (r) => r.instruction, conflicts, counts);

  // Approvals: identity is role+name, not id.
  const approvalKey = (a: Approval) => `${a.role.toLowerCase()}::${a.name.toLowerCase()}`;
  const approvalMap = new Map(base.approvals.map((a) => [approvalKey(a), a]));
  for (const a of incoming.approvals) {
    const existing = approvalMap.get(approvalKey(a));
    if (!existing) { approvalMap.set(approvalKey(a), a); counts.added += 1; continue; }
    if (canonicalStringify(existing) === canonicalStringify(a)) { counts.unchanged += 1; continue; }
    if (a.updatedAt > existing.updatedAt) {
      approvalMap.set(approvalKey(a), { ...a, id: existing.id });
      counts.updated += 1;
      conflicts.push({ kind: 'approval', id: existing.id, label: `${a.role} (${a.name})`, kept: 'incoming', reason: 'Incoming approval is newer.' });
    } else {
      counts.unchanged += 1;
      conflicts.push({ kind: 'approval', id: existing.id, label: `${a.role} (${a.name})`, kept: 'base', reason: 'Base approval is newer or tied.' });
    }
  }

  // RID collisions between different findings: re-sequence using a live set so multiple collisions stay unique.
  const ridOwner = new Map<string, string>();
  const usedRids = new Set(findings.map((f) => f.rid));
  let maxRidNum = 0;
  for (const rid of usedRids) {
    const m = /^RID-(\d+)$/i.exec(rid);
    if (m) maxRidNum = Math.max(maxRidNum, Number(m[1]));
  }
  const allocRid = (): string => {
    let candidate = '';
    do {
      maxRidNum += 1;
      candidate = `RID-${String(maxRidNum).padStart(3, '0')}`;
    } while (usedRids.has(candidate));
    usedRids.add(candidate);
    return candidate;
  };
  findings = findings.map((f) => {
    const owner = ridOwner.get(f.rid);
    if (!owner) { ridOwner.set(f.rid, f.id); return f; }
    if (owner === f.id) return f;
    const rid = allocRid();
    const renamed = { ...f, rid };
    ridOwner.set(rid, f.id);
    conflicts.push({
      kind: 'finding', id: f.id, label: f.title, kept: 'incoming',
      reason: `RID ${f.rid} already used by another finding; re-sequenced to ${rid}.`,
    });
    return renamed;
  });

  let metadata = base.metadata;
  if (canonicalStringify(base.metadata) !== canonicalStringify(incoming.metadata)) {
    if (incoming.updatedAt > base.updatedAt) {
      metadata = incoming.metadata;
      conflicts.push({ kind: 'metadata', id: base.id, label: 'Session metadata', kept: 'incoming', reason: 'Incoming session is newer.' });
    } else {
      conflicts.push({ kind: 'metadata', id: base.id, label: 'Session metadata', kept: 'base', reason: 'Base session is newer or tied.' });
    }
  }
  let ecoMeta = base.eco;
  const ecoMetaOf = (e: Eco) => ({
    number: e.number, title: e.title, reason: e.reason,
    effectivity: e.effectivity, disposition: e.disposition, baselineLabel: e.baselineLabel,
  });
  if (canonicalStringify(ecoMetaOf(base.eco)) !== canonicalStringify(ecoMetaOf(incoming.eco))) {
    if (incoming.updatedAt > base.updatedAt) {
      ecoMeta = incoming.eco;
      conflicts.push({ kind: 'eco', id: base.id, label: 'ECO metadata', kept: 'incoming', reason: 'Incoming session is newer.' });
    } else {
      conflicts.push({ kind: 'eco', id: base.id, label: 'ECO metadata', kept: 'base', reason: 'Base session is newer or tied.' });
    }
  }

  const session: ReviewSession = touch(
    {
      ...base,
      metadata,
      templateIds: [...new Set([...base.templateIds, ...incoming.templateIds])],
      checklist, findings, autoQueue,
      eco: { ...ecoMeta, changes, redlines },
      approvals: [...approvalMap.values()],
    },
    at,
    audit(actor, 'package-merged',
      `+${counts.added} added, ${counts.updated} updated, ${conflicts.length} conflict(s)`, at),
  );
  return { session, conflicts, ...counts };
}

/* --------------------------------------------------------------- redaction */

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function escapeRegexLiteral(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function redactText(text: string, nameRegex: RegExp | null): string {
  const withoutEmails = text.replace(EMAIL_RE, '[redacted-email]');
  return nameRegex ? withoutEmails.replace(nameRegex, '[redacted]') : withoutEmails;
}

/** Strip people-identifying fields (names, assignees, authors, emails). */
export function redactSession(session: ReviewSession): ReviewSession {
  const names = new Set<string>();
  const collect = (n: string) => { const trimmed = n.trim(); if (trimmed.length >= 3) names.add(trimmed); };
  collect(session.metadata.reviewer);
  session.findings.forEach((f) => {
    collect(f.assignee);
    collect(f.createdBy);
    f.thread.forEach((c) => collect(c.author));
    f.attachments.forEach((a) => collect(a.addedBy));
    f.audit.forEach((a) => collect(a.actor));
  });
  session.autoQueue.forEach((q) => { collect(q.suggestedAssignee); collect(q.decidedBy); });
  session.eco.redlines.forEach((r) => collect(r.author));
  session.approvals.forEach((a) => collect(a.name));
  session.checklist.forEach((c) => collect(c.owner));
  if (session.frozen) collect(session.frozen.by);
  session.activity.forEach((a) => collect(a.actor));
  const sortedNames = [...names].sort((a, b) => b.length - a.length);
  const nameRegex = sortedNames.length
    ? new RegExp(`(?<![A-Za-z0-9_])(?:${sortedNames.map(escapeRegexLiteral).join('|')})(?![A-Za-z0-9_])`, 'gi')
    : null;
  const person = (n: string) => (n.trim() ? '[redacted]' : '');
  const text = (t: string) => redactText(t, nameRegex);
  return {
    ...session,
    metadata: { ...session.metadata, reviewer: person(session.metadata.reviewer), purpose: text(session.metadata.purpose) },
    checklist: session.checklist.map((c) => ({ ...c, owner: person(c.owner), comment: text(c.comment) })),
    findings: session.findings.map((f) => ({
      ...f,
      title: text(f.title),
      description: text(f.description), assignee: person(f.assignee),
      createdBy: person(f.createdBy), waiverReason: text(f.waiverReason),
      resolution: text(f.resolution),
      thread: f.thread.map((c) => ({ ...c, author: person(c.author), body: text(c.body) })),
      attachments: f.attachments.map((a) => ({ ...a, name: '[redacted-attachment]', addedBy: person(a.addedBy), note: text(a.note) })),
      audit: f.audit.map((a) => ({ ...a, actor: person(a.actor), detail: text(a.detail) })),
    })),
    autoQueue: session.autoQueue.map((q) => ({
      ...q, title: text(q.title), description: text(q.description),
      suggestedAssignee: person(q.suggestedAssignee),
      decidedBy: person(q.decidedBy), dismissReason: text(q.dismissReason),
    })),
    eco: {
      ...session.eco, title: text(session.eco.title), reason: text(session.eco.reason),
      changes: session.eco.changes.map((c) => ({ ...c, title: text(c.title), description: text(c.description) })),
      redlines: session.eco.redlines.map((r) => ({ ...r, targetLabel: text(r.targetLabel), instruction: text(r.instruction), author: person(r.author) })),
    },
    approvals: session.approvals.map((a) => ({
      ...a, name: person(a.name), comment: text(a.comment), conditions: text(a.conditions),
    })),
    frozen: session.frozen ? { ...session.frozen, by: person(session.frozen.by) } : null,
    activity: session.activity.map((a) => ({ ...a, actor: person(a.actor), detail: text(a.detail) })),
  };
}

/* ----------------------------------------------------------------- reports */

export function escapeHtml(text: unknown): string {
  return str(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** CSV cell with quoting + spreadsheet formula-injection guard. */
export function escapeReviewCsvCell(value: unknown): string {
  let s = str(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function mdCell(text: unknown): string {
  return str(text).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export type ReportKind = 'markdown' | 'html' | 'json' | 'findings-csv' | 'eco-csv';

export function reviewReportFileName(
  session: ReviewSession, kind: ReportKind, dateIso = new Date().toISOString(),
): string {
  const stem = (session.metadata.boardName || 'pcb-board').replace(/[^A-Za-z0-9._-]+/g, '_');
  const rev = session.metadata.revision.trim()
    ? `-${session.metadata.revision.trim().replace(/[^A-Za-z0-9._-]+/g, '_')}` : '';
  const eco = kind === 'eco-csv' && session.eco.number.trim()
    ? `-${session.eco.number.trim().replace(/[^A-Za-z0-9._-]+/g, '_')}` : '';
  const date = dateIso.slice(0, 10);
  const suffix: Record<ReportKind, string> = {
    markdown: 'design-review.md', html: 'design-review.html',
    json: 'design-review.json', 'findings-csv': 'findings.csv', 'eco-csv': 'eco.csv',
  };
  return `${stem}${rev}${eco}-${date}-${suffix[kind]}`;
}

export interface ReportOptions {
  redact?: boolean;
  generatedAt?: string;
}

function reportSession(session: ReviewSession, opts: ReportOptions): ReviewSession {
  return opts.redact ? redactSession(session) : session;
}

function evidenceText(evidence: readonly EvidenceRef[]): string {
  return evidence.map((e) => `${e.kind}:${e.label}`).join('; ');
}

export function buildFindingsCsv(session: ReviewSession, opts: ReportOptions = {}): string {
  const s = reportSession(session, opts);
  const headers = [
    'RID', 'Title', 'Severity', 'Category', 'Status', 'Source', 'Assignee',
    'Due', 'Evidence', 'Description', 'Resolution', 'Waiver Reason',
    'Comments', 'Attachments', 'Created By', 'Created', 'Updated',
  ];
  const lines = [headers.map(escapeReviewCsvCell).join(',')];
  for (const f of s.findings) {
    lines.push([
      f.rid, f.title, f.severity, f.category, f.status,
      f.sourceDetail ? `${f.source} (${f.sourceDetail})` : f.source,
      f.assignee, f.due, evidenceText(f.evidence), f.description,
      f.resolution, f.waiverReason, f.thread.length, f.attachments.length,
      f.createdBy, f.createdAt, f.updatedAt,
    ].map(escapeReviewCsvCell).join(','));
  }
  return lines.join('\n');
}

export function buildEcoCsv(session: ReviewSession, opts: ReportOptions = {}): string {
  const s = reportSession(session, opts);
  const headers = [
    'ECO Number', 'Change Type', 'Title', 'Severity', 'RefDes', 'Net', 'Layer',
    'Area', 'Before', 'After', 'Description', 'Evidence', 'Disposition', 'Effectivity',
  ];
  const lines = [headers.map(escapeReviewCsvCell).join(',')];
  for (const c of s.eco.changes) {
    lines.push([
      s.eco.number, c.type, c.title, c.severity, c.refDes, c.netName, c.layerName,
      c.area, c.before, c.after, c.description, evidenceText(c.evidence),
      s.eco.disposition, s.eco.effectivity,
    ].map(escapeReviewCsvCell).join(','));
  }
  return lines.join('\n');
}

export function buildMarkdownReport(session: ReviewSession, opts: ReportOptions = {}): string {
  const s = reportSession(session, opts);
  const generatedAt = nowIso(opts.generatedAt);
  const m = computeMetrics(s, generatedAt);
  const readiness = computeReadiness(s);
  const gate = m.gate;
  const L: string[] = [];
  L.push(`# Design Review & ECO Package — ${s.metadata.boardName}${s.metadata.revision ? ` Rev ${s.metadata.revision}` : ''}`);
  L.push('');
  L.push(`- Generated: ${generatedAt}${opts.redact ? ' (redacted)' : ''}`);
  L.push(`- Reviewer: ${s.metadata.reviewer || '—'} · Date: ${s.metadata.date} · Disposition: **${s.metadata.disposition}**`);
  if (s.metadata.purpose) L.push(`- Purpose: ${s.metadata.purpose}`);
  if (s.frozen) L.push(`- Frozen snapshot: \`${s.frozen.hash}\` (${s.frozen.algorithm}, ${s.frozen.at}, by ${s.frozen.by})`);
  L.push('');
  L.push('## Executive summary');
  L.push('');
  L.push(`Readiness **${readiness.score}/100** (${readiness.grade}). Approval gate: **${gate.ready ? 'READY' : 'BLOCKED'}**. `
    + `${m.findingsTotal} finding(s), ${m.openCount} open (${gate.openCritical} critical, ${gate.openMajor} major), `
    + `${m.overdueCount} overdue. Checklist ${m.checklist.done}/${m.checklist.total} answered (${m.checklist.fail} fail). `
    + `ECO: ${m.eco.totalChanges} change(s), risk ${m.eco.riskScore}/100 (${m.eco.riskLevel}).`);
  if (gate.blockers.length) {
    L.push('');
    L.push('**Gate blockers:**');
    gate.blockers.forEach((b) => L.push(`- ${b}`));
  }
  if (gate.warnings.length) {
    L.push('');
    L.push('**Warnings:**');
    gate.warnings.forEach((w) => L.push(`- ${w}`));
  }
  L.push('');
  L.push('## Metrics');
  L.push('');
  L.push('| Severity | Count | Status | Count | Category | Count |');
  L.push('|---|---|---|---|---|---|');
  const sevRows = (Object.entries(m.bySeverity) as Array<[string, number]>);
  const statusRows = Object.entries(m.byStatus);
  const catRows = Object.entries(m.byCategory).sort((a, b) => b[1] - a[1]);
  const rows = Math.max(sevRows.length, statusRows.length, catRows.length, 1);
  for (let i = 0; i < rows; i += 1) {
    const a = sevRows[i]; const b = statusRows[i]; const c = catRows[i];
    L.push(`| ${a ? a[0] : ''} | ${a ? a[1] : ''} | ${b ? b[0] : ''} | ${b ? b[1] : ''} | ${c ? mdCell(c[0]) : ''} | ${c ? c[1] : ''} |`);
  }
  L.push('');
  L.push(`Auto-populate queue: ${m.autoPending} pending, ${m.autoAccepted} accepted, ${m.autoDismissed} dismissed.`);
  L.push('');
  L.push('## Checklist');
  L.push('');
  if (!s.checklist.length) L.push('_No checklist items._');
  else {
    L.push('| Template | Section | Item | Status | Severity | Owner | Due | Evidence | Comment |');
    L.push('|---|---|---|---|---|---|---|---|---|');
    for (const c of s.checklist) {
      L.push(`| ${mdCell(CHECKLIST_TEMPLATES[c.templateId]?.label ?? c.templateId)} | ${mdCell(c.section)} | ${mdCell(c.text)} | ${c.status} | ${c.severity} | ${mdCell(c.owner)} | ${mdCell(c.due)} | ${mdCell(evidenceText(c.evidence))} | ${mdCell(c.comment)} |`);
    }
  }
  L.push('');
  L.push('## Findings (RIDs)');
  L.push('');
  if (!s.findings.length) L.push('_No findings recorded._');
  for (const f of s.findings) {
    L.push(`### ${f.rid} — ${f.title}`);
    L.push('');
    L.push(`- Severity: **${f.severity}** · Category: ${f.category} · Status: **${f.status}** · Source: ${f.source}${f.sourceDetail ? ` (${f.sourceDetail})` : ''}`);
    L.push(`- Assignee: ${f.assignee || '—'} · Due: ${f.due || '—'} · Created by ${f.createdBy || '—'} at ${f.createdAt}`);
    if (f.evidence.length) L.push(`- Evidence: ${evidenceText(f.evidence)}`);
    if (f.description) { L.push(''); L.push(f.description); }
    if (f.resolution) L.push(`- Resolution: ${f.resolution}`);
    if (f.waiverReason) L.push(`- Waiver reason: ${f.waiverReason}`);
    if (f.thread.length) {
      L.push('');
      L.push('Discussion:');
      f.thread.forEach((c) => L.push(`- ${c.at} ${c.author}: ${c.body}`));
    }
    if (f.attachments.length) {
      L.push('');
      L.push(`Attachments (metadata): ${f.attachments.map((a) => a.name).join(', ')}`);
    }
    L.push('');
  }
  const dismissed = s.autoQueue.filter((q) => q.status === 'dismissed');
  if (dismissed.length) {
    L.push('### Dismissed auto-populated items');
    L.push('');
    dismissed.forEach((q) => L.push(`- [${q.source}] ${q.title} — dismissed by ${q.decidedBy}: ${q.dismissReason}`));
    L.push('');
  }
  L.push('## ECO & impact analysis');
  L.push('');
  L.push(`- ECO number: ${s.eco.number || '—'} · Title: ${s.eco.title || '—'} · Disposition: **${s.eco.disposition}**`);
  L.push(`- Baseline: ${s.eco.baselineLabel || '—'} · Effectivity: ${s.eco.effectivity || '—'}`);
  if (s.eco.reason) L.push(`- Reason: ${s.eco.reason}`);
  L.push(`- Impact: ${m.eco.totalChanges} change(s); risk **${m.eco.riskScore}/100 (${m.eco.riskLevel})**`);
  m.eco.factors.forEach((f) => L.push(`  - ${f}`));
  if (m.eco.affectedComponents.length) L.push(`- Affected components: ${m.eco.affectedComponents.join(', ')}`);
  if (m.eco.affectedNets.length) L.push(`- Affected nets: ${m.eco.affectedNets.join(', ')}`);
  if (m.eco.affectedLayers.length) L.push(`- Affected layers: ${m.eco.affectedLayers.join(', ')}`);
  if (m.eco.affectedAreas.length) L.push(`- Affected areas: ${m.eco.affectedAreas.join(', ')}`);
  L.push('');
  if (s.eco.changes.length) {
    L.push('| Type | Title | Severity | RefDes | Net | Layer | Before | After |');
    L.push('|---|---|---|---|---|---|---|---|');
    for (const c of s.eco.changes) {
      L.push(`| ${c.type} | ${mdCell(c.title)} | ${c.severity} | ${mdCell(c.refDes)} | ${mdCell(c.netName)} | ${mdCell(c.layerName)} | ${mdCell(c.before)} | ${mdCell(c.after)} |`);
    }
    L.push('');
  }
  if (s.eco.redlines.length) {
    L.push('### Redlines');
    L.push('');
    s.eco.redlines.forEach((r) => L.push(`- [${r.status}] ${r.targetLabel}: ${r.instruction} (${r.author})`));
    L.push('');
  }
  L.push('## Approvals');
  L.push('');
  L.push(`Required roles: ${gate.requiredRoles.join(', ') || 'none'} · Quorum: ${gate.quorumNeeded} · `
    + `Satisfied: ${gate.satisfiedRoles.join(', ') || 'none'} · Missing: ${gate.missingRoles.join(', ') || 'none'}`);
  L.push('');
  if (!s.approvals.length) L.push('_No approvals recorded._');
  else {
    L.push('| Role | Name | Decision | Date | Comment | Conditions |');
    L.push('|---|---|---|---|---|---|');
    for (const a of s.approvals) {
      L.push(`| ${mdCell(a.role)} | ${mdCell(a.name)} | ${a.decision} | ${a.at ?? '—'} | ${mdCell(a.comment)} | ${mdCell(a.conditions)} |`);
    }
  }
  L.push('');
  L.push('## Appendix — evidence index');
  L.push('');
  const evidenceIndex = new Map<string, string[]>();
  const addEvidence = (owner: string, evidence: readonly EvidenceRef[]) => {
    for (const e of evidence) {
      const key = `${e.kind}:${e.label} (${e.id})`;
      evidenceIndex.set(key, [...(evidenceIndex.get(key) ?? []), owner]);
    }
  };
  s.findings.forEach((f) => addEvidence(f.rid, f.evidence));
  s.checklist.forEach((c) => addEvidence(`checklist:${c.id}`, c.evidence));
  s.eco.changes.forEach((c) => addEvidence(`eco:${c.title}`, c.evidence));
  s.eco.redlines.forEach((r) => addEvidence(`redline:${r.targetLabel}`, r.evidence));
  if (!evidenceIndex.size) L.push('_No evidence references._');
  else [...evidenceIndex.entries()].sort().forEach(([k, owners]) => L.push(`- ${k} ← ${owners.join(', ')}`));
  L.push('');
  L.push('## Appendix — activity / audit trail');
  L.push('');
  if (!s.activity.length) L.push('_No activity recorded._');
  else s.activity.forEach((a) => L.push(`- ${a.at} ${a.actor} — ${a.action}: ${a.detail}`));
  L.push('');
  return L.join('\n');
}

function htmlBars(title: string, entries: Array<[string, number]>, color: string): string {
  const max = Math.max(1, ...entries.map(([, v]) => v));
  const rows = entries.map(([label, value]) => {
    const w = Math.round((value / max) * 220);
    return `<tr><td>${escapeHtml(label)}</td><td><svg width="230" height="14" role="img" aria-label="${escapeHtml(label)}: ${value}">`
      + `<rect width="220" height="12" y="1" fill="#e2e8f0"></rect>`
      + `<rect width="${w}" height="12" y="1" fill="${color}"></rect></svg></td><td>${value}</td></tr>`;
  }).join('');
  return `<h3>${escapeHtml(title)}</h3><table class="bars">${rows || '<tr><td>—</td></tr>'}</table>`;
}

/**
 * Printable, self-contained HTML report. Every user-supplied string passes
 * through escapeHtml; the document contains no scripts and no external refs.
 */
export function buildHtmlReport(session: ReviewSession, opts: ReportOptions = {}): string {
  const s = reportSession(session, opts);
  const generatedAt = nowIso(opts.generatedAt);
  const m = computeMetrics(s, generatedAt);
  const readiness = computeReadiness(s);
  const gate = m.gate;
  const e = escapeHtml;
  const sevColor: Record<ReviewSeverity, string> = {
    critical: '#dc2626', major: '#ea580c', minor: '#ca8a04', info: '#64748b',
  };
  const badge = (text: string, color: string) =>
    `<span class="badge" style="background:${color}">${e(text)}</span>`;

  const checklistRows = s.checklist.map((c) => `<tr><td>${e(CHECKLIST_TEMPLATES[c.templateId]?.label ?? c.templateId)}</td>`
    + `<td>${e(c.section)}</td><td>${e(c.text)}${c.guidance ? `<div class="muted">${e(c.guidance)}</div>` : ''}</td>`
    + `<td>${e(c.status)}</td><td>${badge(c.severity, sevColor[c.severity])}</td>`
    + `<td>${e(c.owner)}</td><td>${e(c.due)}</td><td>${e(evidenceText(c.evidence))}</td><td>${e(c.comment)}</td></tr>`).join('');

  const findingBlocks = s.findings.map((f) => {
    const thread = f.thread.map((c) =>
      `<li><span class="muted">${e(c.at)}</span> <strong>${e(c.author)}</strong>: ${e(c.body)}</li>`).join('');
    const auditRows = f.audit.map((a) =>
      `<li><span class="muted">${e(a.at)}</span> ${e(a.actor)} — ${e(a.action)}: ${e(a.detail)}</li>`).join('');
    return `<section class="finding"><h3>${e(f.rid)} — ${e(f.title)} ${badge(f.severity, sevColor[f.severity])} ${badge(f.status, '#334155')}</h3>`
      + `<p class="muted">Category ${e(f.category)} · Source ${e(f.source)}${f.sourceDetail ? ` (${e(f.sourceDetail)})` : ''}`
      + ` · Assignee ${e(f.assignee || '—')} · Due ${e(f.due || '—')} · Created by ${e(f.createdBy || '—')} at ${e(f.createdAt)}</p>`
      + (f.evidence.length ? `<p>Evidence: ${e(evidenceText(f.evidence))}</p>` : '')
      + (f.description ? `<p>${e(f.description)}</p>` : '')
      + (f.resolution ? `<p>Resolution: ${e(f.resolution)}</p>` : '')
      + (f.waiverReason ? `<p>Waiver reason: ${e(f.waiverReason)}</p>` : '')
      + (f.attachments.length ? `<p>Attachments (metadata): ${e(f.attachments.map((a) => a.name).join(', '))}</p>` : '')
      + (thread ? `<h4>Discussion</h4><ul>${thread}</ul>` : '')
      + (auditRows ? `<h4>Audit trail</h4><ul class="muted">${auditRows}</ul>` : '')
      + '</section>';
  }).join('');

  const ecoRows = s.eco.changes.map((c) => `<tr><td>${e(c.type)}</td><td>${e(c.title)}</td>`
    + `<td>${badge(c.severity, sevColor[c.severity])}</td><td>${e(c.refDes)}</td><td>${e(c.netName)}</td>`
    + `<td>${e(c.layerName)}</td><td>${e(c.before)}</td><td>${e(c.after)}</td><td>${e(c.description)}</td></tr>`).join('');

  const approvalRows = s.approvals.map((a) => `<tr><td>${e(a.role)}</td><td>${e(a.name)}</td>`
    + `<td>${e(a.decision)}</td><td>${e(a.at ?? '—')}</td><td>${e(a.comment)}</td><td>${e(a.conditions)}</td></tr>`).join('');

  const evidenceIndex = new Map<string, string[]>();
  const addEvidence = (owner: string, evidence: readonly EvidenceRef[]) => {
    for (const ev of evidence) {
      const key = `${ev.kind}:${ev.label} (${ev.id})`;
      evidenceIndex.set(key, [...(evidenceIndex.get(key) ?? []), owner]);
    }
  };
  s.findings.forEach((f) => addEvidence(f.rid, f.evidence));
  s.checklist.forEach((c) => addEvidence(`checklist:${c.id}`, c.evidence));
  s.eco.changes.forEach((c) => addEvidence(`eco:${c.title}`, c.evidence));
  const evidenceRows = [...evidenceIndex.entries()].sort()
    .map(([k, owners]) => `<li>${e(k)} ← ${e(owners.join(', '))}</li>`).join('');

  const dismissed = s.autoQueue.filter((q) => q.status === 'dismissed')
    .map((q) => `<li>[${e(q.source)}] ${e(q.title)} — dismissed by ${e(q.decidedBy)}: ${e(q.dismissReason)}</li>`).join('');

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>Design Review — ${e(s.metadata.boardName)}</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;margin:2rem;line-height:1.45}
h1{font-size:1.5rem}h2{font-size:1.15rem;border-bottom:2px solid #cbd5e1;padding-bottom:.25rem;margin-top:2rem}
h3{font-size:1rem}table{border-collapse:collapse;width:100%;margin:.5rem 0;font-size:.85rem}
th,td{border:1px solid #cbd5e1;padding:.35rem .5rem;text-align:left;vertical-align:top}
th{background:#f1f5f9}.bars{width:auto}.bars td{border:none;padding:.15rem .5rem}
.badge{color:#fff;border-radius:.5rem;padding:.05rem .45rem;font-size:.72rem;font-weight:600}
.muted{color:#64748b;font-size:.85em}.finding{border:1px solid #e2e8f0;border-radius:.5rem;padding:.75rem 1rem;margin:.75rem 0}
.summary{background:#f8fafc;border:1px solid #e2e8f0;border-radius:.5rem;padding:1rem}
.blocker{color:#b91c1c}.warning{color:#b45309}
@media print{body{margin:1cm}.finding{break-inside:avoid}h2{break-after:avoid}}
</style></head><body>
<h1>Design Review &amp; ECO Package — ${e(s.metadata.boardName)}${s.metadata.revision ? ` Rev ${e(s.metadata.revision)}` : ''}</h1>
<p class="muted">Generated ${e(generatedAt)}${opts.redact ? ' (redacted)' : ''} · Reviewer ${e(s.metadata.reviewer || '—')} · Date ${e(s.metadata.date)} · Disposition <strong>${e(s.metadata.disposition)}</strong></p>
${s.metadata.purpose ? `<p>Purpose: ${e(s.metadata.purpose)}</p>` : ''}
${s.frozen ? `<p class="muted">Frozen snapshot: <code>${e(s.frozen.hash)}</code> (${e(s.frozen.algorithm)}, ${e(s.frozen.at)}, by ${e(s.frozen.by)})</p>` : ''}
<h2>Executive summary</h2>
<div class="summary">
<p>Readiness <strong>${readiness.score}/100</strong> (${e(readiness.grade)}). Approval gate: <strong>${gate.ready ? 'READY' : 'BLOCKED'}</strong>.
${m.findingsTotal} finding(s), ${m.openCount} open (${gate.openCritical} critical, ${gate.openMajor} major), ${m.overdueCount} overdue.
Checklist ${m.checklist.done}/${m.checklist.total} answered (${m.checklist.fail} fail).
ECO: ${m.eco.totalChanges} change(s), risk ${m.eco.riskScore}/100 (${e(m.eco.riskLevel)}).</p>
${gate.blockers.length ? `<p class="blocker"><strong>Gate blockers:</strong></p><ul>${gate.blockers.map((b) => `<li class="blocker">${e(b)}</li>`).join('')}</ul>` : ''}
${gate.warnings.length ? `<p class="warning"><strong>Warnings:</strong></p><ul>${gate.warnings.map((w) => `<li class="warning">${e(w)}</li>`).join('')}</ul>` : ''}
</div>
<h2>Metrics</h2>
${htmlBars('Findings by severity', Object.entries(m.bySeverity), '#dc2626')}
${htmlBars('Findings by status', Object.entries(m.byStatus), '#2563eb')}
${htmlBars('Findings by category', Object.entries(m.byCategory).sort((a, b) => b[1] - a[1]), '#7c3aed')}
<p class="muted">Auto-populate queue: ${m.autoPending} pending, ${m.autoAccepted} accepted, ${m.autoDismissed} dismissed.</p>
<h2>Checklist (${m.checklist.done}/${m.checklist.total})</h2>
${s.checklist.length ? `<table><thead><tr><th>Template</th><th>Section</th><th>Item</th><th>Status</th><th>Severity</th><th>Owner</th><th>Due</th><th>Evidence</th><th>Comment</th></tr></thead><tbody>${checklistRows}</tbody></table>` : '<p>No checklist items.</p>'}
<h2>Findings (RIDs)</h2>
${findingBlocks || '<p>No findings recorded.</p>'}
${dismissed ? `<h3>Dismissed auto-populated items</h3><ul>${dismissed}</ul>` : ''}
<h2>ECO &amp; impact analysis</h2>
<p>ECO number: ${e(s.eco.number || '—')} · Title: ${e(s.eco.title || '—')} · Disposition: <strong>${e(s.eco.disposition)}</strong><br>
Baseline: ${e(s.eco.baselineLabel || '—')} · Effectivity: ${e(s.eco.effectivity || '—')}${s.eco.reason ? `<br>Reason: ${e(s.eco.reason)}` : ''}</p>
<p>Impact: ${m.eco.totalChanges} change(s); risk <strong>${m.eco.riskScore}/100 (${e(m.eco.riskLevel)})</strong></p>
<ul>${m.eco.factors.map((f) => `<li>${e(f)}</li>`).join('')}</ul>
${m.eco.affectedComponents.length ? `<p>Affected components: ${e(m.eco.affectedComponents.join(', '))}</p>` : ''}
${m.eco.affectedNets.length ? `<p>Affected nets: ${e(m.eco.affectedNets.join(', '))}</p>` : ''}
${m.eco.affectedLayers.length ? `<p>Affected layers: ${e(m.eco.affectedLayers.join(', '))}</p>` : ''}
${m.eco.affectedAreas.length ? `<p>Affected areas: ${e(m.eco.affectedAreas.join(', '))}</p>` : ''}
${s.eco.changes.length ? `<table><thead><tr><th>Type</th><th>Title</th><th>Severity</th><th>RefDes</th><th>Net</th><th>Layer</th><th>Before</th><th>After</th><th>Description</th></tr></thead><tbody>${ecoRows}</tbody></table>` : '<p>No ECO changes recorded.</p>'}
${s.eco.redlines.length ? `<h3>Redlines</h3><ul>${s.eco.redlines.map((r) => `<li>[${e(r.status)}] ${e(r.targetLabel)}: ${e(r.instruction)} (${e(r.author)})</li>`).join('')}</ul>` : ''}
<h2>Approvals</h2>
<p>Required roles: ${e(gate.requiredRoles.join(', ') || 'none')} · Quorum: ${gate.quorumNeeded} · Satisfied: ${e(gate.satisfiedRoles.join(', ') || 'none')} · Missing: ${e(gate.missingRoles.join(', ') || 'none')}</p>
${s.approvals.length ? `<table><thead><tr><th>Role</th><th>Name</th><th>Decision</th><th>Date</th><th>Comment</th><th>Conditions</th></tr></thead><tbody>${approvalRows}</tbody></table>` : '<p>No approvals recorded.</p>'}
<h2>Appendix — evidence index</h2>
${evidenceRows ? `<ul>${evidenceRows}</ul>` : '<p>No evidence references.</p>'}
<h2>Appendix — activity / audit trail</h2>
${s.activity.length ? `<ul>${s.activity.map((a) => `<li><span class="muted">${e(a.at)}</span> ${e(a.actor)} — ${e(a.action)}: ${e(a.detail)}</li>`).join('')}</ul>` : '<p>No activity recorded.</p>'}
</body></html>`;
}
