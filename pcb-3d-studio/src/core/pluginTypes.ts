import type { ReactNode } from 'react';
import type { BoardViewerElement, ElementInfo, LayerState } from '@boardui/viewer';
import type { GeometryIndex } from './geometryIndex';
import type { IpcStackupData } from './ipcStackupParser';

export type PluginTabId =
  | 'bom'
  | 'stackup'
  | 'nets'
  | 'layers'
  | 'signals'
  | 'assembly'
  | 'measure'
  | 'annotations'
  | 'models'
  | 'drc'
  | 'diff'
  | 'conformance'
  | 'performance'
  | 'connectivity'
  | 'review'
  | 'rework'
  | 'present'
  | 'stats';

export interface BomRow {
  id: string;
  refDes: string;
  partNumber: string;
  packageName: string;
  side: string;
  mount: string;
  populate: string;
  pinCount: number;
  nets: string[];
  attributes: Record<string, string>;
  extras: Record<string, string>;
  matchedExternal: boolean;
}

export interface NetSummary {
  id: string;
  name: string;
  pinCount: number;
}

export interface PinSummary {
  id: string;
  number: string;
  name: string;
  componentId: string;
  refDes: string;
  netId: string | null;
  netName: string | null;
}

export interface CommandEntry {
  id: string;
  kind: 'component' | 'net' | 'pin' | 'layer' | 'action';
  title: string;
  subtitle: string;
  badge: string;
  searchText: string;
  execute: () => void;
}

export interface PluginContext {
  viewer: BoardViewerElement | null;
  geometryIndex: GeometryIndex | null;
  ipcStackup: IpcStackupData | null;
  layers: LayerState[];
  bomRows: BomRow[];
  nets: NetSummary[];
  pins: PinSummary[];
  selection: ElementInfo | null;
  hovered: ElementInfo | null;
  focusElement: (id: string) => void;
  selectElement: (id: string | null) => void;
  setLayerVisible: (id: string, visible: boolean) => void;
  isolateLayer: (id: string) => void;
  highlightNet: (netId: string, color: string) => void;
  removeNetHighlight: (netId: string) => void;
}

export interface PcbPlugin {
  id: PluginTabId;
  label: string;
  shortLabel: string;
  onBoardLoad?: (ctx: PluginContext) => void;
  onBoardUnload?: () => void;
  onSelect?: (info: ElementInfo | null, ctx: PluginContext) => void;
  onHover?: (info: ElementInfo | null, ctx: PluginContext) => void;
  getCommands?: (ctx: PluginContext) => CommandEntry[];
  renderPanel?: (ctx: PluginContext) => ReactNode;
  renderWidgets?: (ctx: PluginContext) => ReactNode;
}
