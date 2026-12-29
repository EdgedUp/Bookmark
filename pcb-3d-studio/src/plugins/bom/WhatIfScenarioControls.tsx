import { useEffect, useRef, useState } from 'react';
import {
  WHATIF_SCENARIO_NAME_MAX, WHATIF_SCENARIO_NOTE_MAX,
} from './whatIfScenario';

/**
 * Stage 4 scenario Save/Load controls, shared by the BOM what-if
 * bar (load works with zero removals) and the ViewportDock removed
 * popover. Session-only: the JSON file is the only persistence.
 * Rework mods are not embedded — only the two sync toggle states;
 * the mods must already exist on the board they are loaded onto.
 */
export function WhatIfScenarioControls({
  activeName,
  activeNote,
  onSave,
  onLoadFile,
  onRequestLoad,
}: {
  activeName?: string | null;
  activeNote?: string | null;
  onSave?: (name: string, note: string) => void;
  onLoadFile?: (file: File) => void;
  /** Preferred: App owns the single shared hidden scenario file
   *  input (also used by Ctrl+K / toolbar overflow); when set, no
   *  local input is rendered. */
  onRequestLoad?: () => void;
}) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // Sync both fields on load: a newly loaded scenario replaces any
  // previously typed name/note (note included, even when empty).
  useEffect(() => {
    if (activeName) {
      setName(activeName.slice(0, WHATIF_SCENARIO_NAME_MAX));
      setNote((activeNote ?? '').slice(0, WHATIF_SCENARIO_NOTE_MAX));
    }
  }, [activeName, activeNote]);

  if (!onSave && !onLoadFile && !onRequestLoad) return null;
  const inputCls = 'min-w-0 flex-1 rounded border border-slate-700 bg-slate-950/70 '
    + 'px-1.5 py-0.5 text-[11px] text-slate-100 placeholder:text-slate-500';
  const btnCls = 'rounded border border-slate-700 bg-slate-800 px-2 py-0.5 '
    + 'text-[11px] hover:bg-slate-700';
  return (
    <div
      className="w-full space-y-1 border-t border-slate-800 pt-1.5"
      data-testid="whatif-scenario-controls"
    >
      {activeName && (
        <div
          className="truncate text-[10px] font-medium text-rose-200"
          data-testid="whatif-scenario-active-name"
          title={`Active What-If scenario: ${activeName}`}
        >
          Scenario: {activeName}
        </div>
      )}
      <div className="flex gap-1">
        <input
          type="text"
          value={name}
          maxLength={WHATIF_SCENARIO_NAME_MAX}
          placeholder="Scenario name"
          aria-label="Scenario name"
          data-testid="whatif-scenario-name-input"
          className={inputCls}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          type="text"
          value={note}
          maxLength={WHATIF_SCENARIO_NOTE_MAX}
          placeholder="Note (optional)"
          aria-label="Scenario note"
          data-testid="whatif-scenario-note-input"
          className={inputCls}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-1">
        {onSave && (
          <button
            type="button"
            className={btnCls}
            data-testid="whatif-scenario-save-btn"
            title={'Save manual removals + Rework DNP/jumper sync toggle states '
              + 'as scenario JSON. Rework mods are not embedded — they must '
              + 'already exist when the scenario is loaded.'}
            onClick={() => onSave(name, note)}
          >
            Save scenario
          </button>
        )}
        {(onRequestLoad || onLoadFile) && (
          <>
            <button
              type="button"
              className={btnCls}
              data-testid="whatif-scenario-load-btn"
              title={'Load a What-If scenario JSON: replaces manual removals '
                + '(one Ctrl+Z undoes) and applies the Rework sync toggles. '
                + 'Rework mods are not embedded — they must already exist.'}
              onClick={() => (onRequestLoad ? onRequestLoad() : fileRef.current?.click())}
            >
              Load scenario
            </button>
            {!onRequestLoad && onLoadFile && (
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                aria-label="Load What-If scenario JSON file"
                data-testid="whatif-scenario-file-input"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  // Reset so re-selecting the same file fires again.
                  e.target.value = '';
                  if (file) onLoadFile(file);
                }}
              />
            )}
          </>
        )}
      </div>
      <p className="text-[10px] text-slate-500">
        Rework mods are not embedded; sync toggles apply to mods already
        on the board. Undo restores removals only, not toggles.
      </p>
    </div>
  );
}
