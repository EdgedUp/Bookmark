/**
 * Review session merge and PII-redaction helpers (extracted from review.ts).
 */
import type { Approval, Eco, ReviewSession } from './review';
import { audit, canonicalStringify, nowIso, touch } from './reviewFreeze';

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
