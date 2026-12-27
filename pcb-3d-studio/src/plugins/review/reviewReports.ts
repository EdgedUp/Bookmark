import {
  CHECKLIST_TEMPLATES,
  computeMetrics,
  computeReadiness,
  redactSession,
  type EvidenceRef,
  type ReviewSession,
  type ReviewSeverity,
} from './review';

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : v == null ? fallback : String(v);
}

function nowIso(value?: string): string {
  return value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : new Date().toISOString();
}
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
