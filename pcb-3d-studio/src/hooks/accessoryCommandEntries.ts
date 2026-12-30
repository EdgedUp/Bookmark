/**
 * Pure builder for Ctrl+K Command Palette entries covering User Accessories
 * and portable Board Snapshot (.zip) bundles. Extracted from App.tsx to mirror
 * hooks/whatIfCommandEntries.ts.
 */
import type { UserAccessory } from '../plugins/models/userAccessories';

export interface AccessoryCommandEntry {
  id: string;
  kind: 'action';
  title: string;
  subtitle: string;
  badge: string;
  searchText: string;
  execute: () => void;
}

export interface BuildAccessoryCommandEntriesArgs {
  accessories: readonly UserAccessory[];
  undoDepth: number;
  onExportSnapshot: () => void;
  onOpenSnapshot: () => void;
  onUndoAccessories: () => void;
  onJumpToAccessory: (id: string) => void;
}

export function buildAccessoryCommandEntries({
  accessories,
  undoDepth,
  onExportSnapshot,
  onOpenSnapshot,
  onUndoAccessories,
  onJumpToAccessory,
}: BuildAccessoryCommandEntriesArgs): AccessoryCommandEntry[] {
  const list: AccessoryCommandEntry[] = [
    {
      id: 'act:snapshot-save',
      kind: 'action',
      title: 'Save Board Snapshot (.zip)',
      subtitle: 'Bundle parsed board, GLB, accessories & optional workspace data',
      badge: 'SNAP',
      searchText: 'save export reusable board snapshot zip bundle accessories',
      execute: onExportSnapshot,
    },
    {
      id: 'act:snapshot-open',
      kind: 'action',
      title: 'Open Board Snapshot (.zip)',
      subtitle: 'Restore a previously saved snapshot bundle without re-parsing XML',
      badge: 'SNAP',
      searchText: 'open load import board snapshot zip bundle',
      execute: onOpenSnapshot,
    },
  ];
  if (undoDepth > 0) {
    list.push({
      id: 'act:accessory-undo',
      kind: 'action',
      title: 'Undo Accessory Change',
      subtitle: `${undoDepth} step(s) available (snap/array/delete/reset/seat/drag)`,
      badge: 'ACC',
      searchText: 'undo accessory spacer hardware change',
      execute: onUndoAccessories,
    });
  }
  for (const acc of accessories) {
    list.push({
      id: `acc:${acc.id}`,
      kind: 'action',
      title: `Jump to Accessory: ${acc.label}`,
      subtitle: `${acc.anchor.kind === 'component' ? `@${acc.anchor.refDes}` : 'board'} · ${acc.side}${acc.includeInBom ? ` · BOM ${acc.bom?.refDes ?? ''}` : ''}`,
      badge: 'ACC',
      searchText: `accessory spacer hardware ${acc.label} ${acc.bom?.refDes ?? ''} ${acc.bom?.partNumber ?? ''}`,
      execute: () => onJumpToAccessory(acc.id),
    });
  }
  return list;
}
