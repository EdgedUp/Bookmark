import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import type { ReworkComplianceResult } from './reworkData';
import type { TechnicianStep } from './reworkRouting';

const statusBadge = (status: 'pass' | 'warn' | 'fail') =>
  status === 'pass'
    ? 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
    : status === 'warn'
      ? 'border-amber-700/70 bg-amber-950/70 text-amber-300'
      : 'border-rose-700/70 bg-rose-950/70 text-rose-300';

export interface ReworkComplianceCardProps {
  compliance: ReworkComplianceResult;
  techSteps: TechnicianStep[];
}

export function ReworkComplianceCard({ compliance, techSteps }: ReworkComplianceCardProps) {
  return (
    <>
      <div data-testid="rework-compliance-list" className="rounded border border-slate-800 bg-slate-900/70 p-2.5 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">IPC-7711/7721 &amp; Class 3 Checks</span>
          <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusBadge(compliance.status)}`}>{compliance.status}</span>
        </div>
        {compliance.checks.map((chk) => (
          <div key={chk.id} className="flex items-start gap-1.5 rounded border border-slate-800 bg-slate-950/70 px-2 py-1 text-[10px]">
            {chk.severity === 'pass' ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              : chk.severity === 'warn' ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />}
            <div className="min-w-0">
              <div className="font-semibold text-slate-100">{chk.title} <span className="font-normal text-slate-500">({chk.standard})</span></div>
              <div className="text-slate-400">{chk.detail}</div>
            </div>
          </div>
        ))}
      </div>

      <details className="rounded border border-slate-800 bg-slate-900/70 p-2.5">
        <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
          Technician Checklist ({techSteps.length} IPC steps)
        </summary>
        <ol className="mt-2 space-y-1.5 text-[10px]">
          {techSteps.map((s) => (
            <li key={s.num} className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1">
              <div className="font-semibold text-slate-100">{s.num}. {s.phase} <span className="font-normal text-slate-500">({s.standard})</span></div>
              <div className="text-slate-400">{s.instruction}</div>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}
