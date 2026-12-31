import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { WorkspaceSnapshotExportOptions } from '../hooks/useUserAccessories';
import type { SnapshotSourceInfo } from '../state/viewerStore';

const WORKSPACE_OPT_ROWS = [
  ['externalBom', 'External merged BOM columns', 'snapshot-opt-external-bom'],
  ['annotations', 'Review annotations', 'snapshot-opt-annotations'],
  ['reworkMods', 'Rework mods', 'snapshot-opt-rework'],
  ['measurements', 'Saved measurements', 'snapshot-opt-measurements'],
] as const;

export interface BoardSnapshotSectionProps {
  hasBoard: boolean;
  boardSha256: string | null;
  redactionEnabled: boolean;
  snapshotSource: SnapshotSourceInfo | null;
  includeRawXmlInSnapshot: boolean;
  onChangeIncludeRawXml: (checked: boolean) => void;
  workspaceExportOpts: WorkspaceSnapshotExportOptions;
  onChangeWorkspaceExportOpts: Dispatch<SetStateAction<WorkspaceSnapshotExportOptions>>;
  snapshotFileInputRef: RefObject<HTMLInputElement | null>;
  onExportSnapshot: () => void;
  onOpenSnapshotFile: (file: File) => void;
}

export function BoardSnapshotSection({
  hasBoard,
  boardSha256,
  redactionEnabled,
  snapshotSource,
  includeRawXmlInSnapshot,
  onChangeIncludeRawXml,
  workspaceExportOpts,
  onChangeWorkspaceExportOpts,
  snapshotFileInputRef,
  onExportSnapshot,
  onOpenSnapshotFile,
}: BoardSnapshotSectionProps) {
  return (
    <section
      data-testid="board-snapshot-bundle-section"
      className="pcb-surface space-y-2 rounded border p-2.5 text-[11px]"
    >
      <div>
        <div className="font-semibold pcb-text-primary">Reusable Board Snapshot (.zip)</div>
        {snapshotSource && (
          <div data-testid="snapshot-source-indicator-explore" className="pcb-badge-info rounded px-2 py-1">
            Current board opened from snapshot {redactionEnabled
              ? '(file name hidden while redaction is active)'
              : snapshotSource.fileName}
            {snapshotSource.includesRawXml
              ? ' (includes source.xml)'
              : ' — no source.xml in bundle (parsed data only; raw-XML exports unavailable)'}
          </div>
        )}
        <div className="pcb-text-muted">
          Saves parsed board data, 3D GLB, cached graphs, and positioned accessories. Source XML stays untouched and is omitted unless checked.
        </div>
      </div>
      <label className="flex cursor-pointer items-center gap-1.5 pcb-text-secondary">
        <input
          type="checkbox"
          data-testid="snapshot-include-xml-toggle"
          className="h-3.5 w-3.5 accent-cyan-500"
          checked={includeRawXmlInSnapshot}
          onChange={(e) => onChangeIncludeRawXml(e.target.checked)}
        />
        <span>Include raw source IPC-2581 XML (off by default)</span>
      </label>
      <fieldset className="space-y-1 rounded border border-[var(--pcb-border)] p-1.5" data-testid="snapshot-workspace-opts">
        <legend className="px-1 text-[11px] pcb-text-muted">
          Optional workspace state (all off by default; blocked if redacted). Enclosure Max Z is saved in the snapshot manifest, not workspace data.
        </legend>
        {WORKSPACE_OPT_ROWS.map(([key, label, testId]) => (
          <label key={key} className="flex cursor-pointer items-center gap-1.5 pcb-text-secondary">
            <input
              type="checkbox"
              data-testid={testId}
              className="h-3.5 w-3.5 accent-cyan-500"
              checked={workspaceExportOpts[key]}
              onChange={(e) => onChangeWorkspaceExportOpts((prev) => ({
                ...prev,
                [key]: e.target.checked,
              }))}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          data-testid="snapshot-save-btn"
          disabled={!hasBoard || !boardSha256}
          className="pcb-control inline-flex min-h-[28px] items-center gap-1 rounded px-2 py-1 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 disabled:opacity-40"
          onClick={onExportSnapshot}
        >
          Save Snapshot (.zip)
        </button>
        <input
          ref={snapshotFileInputRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onOpenSnapshotFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          data-testid="snapshot-open-btn"
          className="pcb-control inline-flex min-h-[28px] items-center gap-1 rounded px-2 py-1 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          onClick={() => snapshotFileInputRef.current?.click()}
        >
          Open Snapshot (.zip)
        </button>
      </div>
    </section>
  );
}
