import { Eye, EyeOff, Link2, Lock, LockOpen, Trash2 } from 'lucide-react';
import {
  applyGroupLock,
  applyGroupVisibility,
  deleteAccessoryGroup,
  moveAccessoryGroup,
  type UserAccessory,
} from './userAccessories';
import type { HeightEnvelopeReport } from './accessoryFit';

export interface AccessoryGroupEntry {
  id: string;
  name: string;
  members: readonly UserAccessory[];
}

export interface AccessoryEnvelopeGroupsBarProps {
  accessories: readonly UserAccessory[];
  groups: readonly AccessoryGroupEntry[];
  nudgeStep: number;
  enclosureMaxZMm?: number | null;
  heightEnvelope?: HeightEnvelopeReport | null;
  onChangeEnclosureMaxZMm?: (maxZ: number | null) => void;
  onChangeAccessories: (next: UserAccessory[], opts?: { recordUndo?: boolean }) => void;
  btnCls: string;
  inputCls: string;
}

export function AccessoryEnvelopeGroupsBar({
  accessories,
  groups,
  nudgeStep,
  enclosureMaxZMm,
  heightEnvelope,
  onChangeEnclosureMaxZMm,
  onChangeAccessories,
  btnCls,
  inputCls,
}: AccessoryEnvelopeGroupsBarProps) {
  return (
    <>
      {onChangeEnclosureMaxZMm && (
        <div className="flex flex-wrap items-center gap-1.5 rounded border border-[var(--pcb-border)] px-2 py-1" data-testid="accessory-height-envelope-bar">
          <label className="flex items-center gap-1">
            <span className="pcb-text-muted">Max Z (mm)</span>
            <input
              type="number"
              min={0}
              step={0.5}
              data-testid="accessory-max-z-input"
              className={`${inputCls} w-20 font-mono`}
              placeholder="No limit"
              value={enclosureMaxZMm ?? ''}
              onChange={(e) => {
                const v = e.target.value.trim();
                onChangeEnclosureMaxZMm(v === '' ? null : Number(v));
              }}
            />
          </label>
          {heightEnvelope && (
            <span className={`font-mono text-[11px] ${heightEnvelope.exceedingItems.length > 0 ? 'pcb-badge-danger rounded px-1.5 py-0.5' : 'pcb-text-muted'}`} data-testid="accessory-stack-height">
              Stack {heightEnvelope.totalStackMm.toFixed(2)} mm (TOP {heightEnvelope.topMaxMm.toFixed(2)} / BOT {heightEnvelope.bottomMaxMm.toFixed(2)})
              {heightEnvelope.exceedingItems.length > 0
                ? ` · ⚠ ${heightEnvelope.exceedingItems.length} over limit (+${heightEnvelope.exceedingItems[0].protrusionMm.toFixed(2)} mm)`
                : ''}
              {heightEnvelope.estimated ? ' · est.' : ''}
            </span>
          )}
        </div>
      )}

      {groups.length > 0 && (
        <div className="space-y-1 rounded border border-[var(--pcb-border)] p-1.5" data-testid="accessory-groups-bar">
          <div className="pcb-text-muted font-medium">Groups &amp; Linked Pairs</div>
          {groups.map((grp) => {
            const allVisible = grp.members.every((m) => m.visible);
            const allLocked = grp.members.every((m) => m.locked);
            return (
              <div key={grp.id} className="flex flex-wrap items-center gap-1 text-[11px]" data-testid="accessory-group-row">
                <Link2 className="h-3.5 w-3.5 pcb-text-muted" />
                <span className="pcb-text-primary font-medium">{grp.name} ({grp.members.length})</span>
                {(['X', 'Y', 'Z'] as const).map((axisLabel, axis) => (
                  <span key={axisLabel} className="inline-flex items-center gap-0.5">
                    <button
                      type="button" className={btnCls}
                      title={`Nudge group ${axisLabel}- by ${nudgeStep} mm`}
                      aria-label={`Nudge group ${grp.name} ${axisLabel} by -${nudgeStep} mm`}
                      data-testid={`accessory-group-nudge-${axisLabel.toLowerCase()}-minus`}
                      onClick={() => onChangeAccessories(moveAccessoryGroup(accessories, grp.id, axis as 0 | 1 | 2, -nudgeStep))}
                    >{axisLabel}−</button>
                    <button
                      type="button" className={btnCls}
                      title={`Nudge group ${axisLabel}+ by ${nudgeStep} mm`}
                      aria-label={`Nudge group ${grp.name} ${axisLabel} by +${nudgeStep} mm`}
                      data-testid={`accessory-group-nudge-${axisLabel.toLowerCase()}-plus`}
                      onClick={() => onChangeAccessories(moveAccessoryGroup(accessories, grp.id, axis as 0 | 1 | 2, nudgeStep))}
                    >{axisLabel}+</button>
                  </span>
                ))}
                <button
                  type="button" className={btnCls}
                  aria-label={allVisible ? `Hide group ${grp.name}` : `Show group ${grp.name}`}
                  onClick={() => onChangeAccessories(applyGroupVisibility(accessories, grp.id, !allVisible))}
                >{allVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}</button>
                <button
                  type="button" className={btnCls}
                  aria-label={allLocked ? `Unlock group ${grp.name}` : `Lock group ${grp.name}`}
                  onClick={() => onChangeAccessories(applyGroupLock(accessories, grp.id, !allLocked))}
                >{allLocked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}</button>
                <button
                  type="button" className={btnCls}
                  aria-label={`Delete group ${grp.name}`}
                  title="Delete entire group (undoable)"
                  onClick={() => onChangeAccessories(deleteAccessoryGroup(accessories, grp.id), { recordUndo: true })}
                ><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
