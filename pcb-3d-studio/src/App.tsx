import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { kicadSource, registerLoaders } from '@boardui/models';
import { BoardViewer } from '@boardui/react';
import {
  OPTIONAL_ROLES,
  type BoardViewerElement,
  type ElementInfo,
  type LoadProgress,
  type ModelSource,
  type ModelStatus,
} from '@boardui/viewer';
import {
  BarChart3,
  Box,
  Cpu,
  Highlighter,
  Layers,
  MapPin,
  Ruler,
  Table2,
  Upload,
} from 'lucide-react';
import { AboutModal } from './components/AboutModal';
import { BoardStatsPanel } from './components/BoardStatsPanel';
import { ElementDetailsCard } from './components/ElementDetailsCard';
import { FileProtocolNotice } from './components/FileProtocolNotice';
import { LayerVisibilityPanel } from './components/LayerVisibilityPanel';
import { TopToolbar } from './components/TopToolbar';
import { extractBoardData } from './core/boardData';
import { buildGeometryIndexFromGlb } from './core/geometryIndex';
import { parseIpc2581Stackup } from './core/ipcStackupParser';
import type { CommandEntry, PluginTabId } from './core/pluginTypes';
import { BUNDLED_SAMPLES, type BundledSample } from './core/samples';
import {
  loadAnnotationsFromStorage,
  saveAnnotationsToStorage,
  type ReviewAnnotation,
} from './plugins/annotations/annotationSchema';
import { AnnotationsPanel } from './plugins/annotations/AnnotationsPanel';
import { AnnotationWidgets } from './plugins/annotations/AnnotationWidgets';
import { BomCrossProbePanel } from './plugins/bom/BomCrossProbePanel';
import { computeMeasurement, type MeasurementResult } from './plugins/measure/measureMath';
import { MeasurePanel } from './plugins/measure/MeasurePanel';
import { MeasureWidgets } from './plugins/measure/MeasureWidgets';
import {
  createLocalFileModelSource,
  createLocalSourceFromUrls,
  localEntriesFromFileList,
} from './plugins/models/localModelSource';
import { RuntimeModelsPanel } from './plugins/models/RuntimeModelsPanel';
import { buildUnifiedCommandIndex, nextHighlightColor } from './plugins/search/commandIndex';
import { CommandPalette } from './plugins/search/CommandPalette';
import { MultiNetPanel } from './plugins/search/MultiNetPanel';
import { StackupCrossSection } from './plugins/stackup/StackupCrossSection';
import { useViewerStore } from './state/viewerStore';
import { applyPcbTheme, subscribeToThemeSync, togglePcbTheme, type PcbThemeMode } from './utils/themeSync';

const TABS: Array<{ id: PluginTabId; label: string; icon: typeof Table2 }> = [
  { id: 'bom', label: 'BOM', icon: Table2 },
  { id: 'stackup', label: 'Stackup', icon: Layers },
  { id: 'nets', label: 'Nets', icon: Highlighter },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'annotations', label: 'Pins', icon: MapPin },
  { id: 'measure', label: 'Measure', icon: Ruler },
  { id: 'models', label: 'Models', icon: Cpu },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
];

export default function App() {
  const viewerRef = useRef<BoardViewerElement>(null);
  const netHighlightDisposersRef = useRef<Map<string, () => void>>(new Map());
  const pendingXmlRef = useRef<string | null>(null);
  const pendingMetaRef = useRef<{
    boardName: string;
    sampleId: string | null;
    rawXmlName: string | null;
    conversion: ReturnType<typeof useViewerStore.getState>['conversion'];
    glbBytes: ArrayBuffer | null;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [themeMode, setThemeMode] = useState<PcbThemeMode>(() => applyPcbTheme());
  const [dragActive, setDragActive] = useState(false);

  const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:';
  const forceWebgl = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('backend') === 'webgl';
  }, []);

  const state = useViewerStore();
  const hasBoard = Boolean(state.boardName);

  const showToast = useCallback((msg: string) => {
    useViewerStore.getState().setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      useViewerStore.getState().setToast(null);
    }, 3600);
  }, []);

  // Register STEP/OBJ loaders once on mount
  useEffect(() => {
    const step = registerLoaders();
    return () => {
      step.dispose();
    };
  }, []);

  // Sync theme with dla-milspec-theme-v1 across apps/tabs
  useEffect(() => {
    return subscribeToThemeSync((mode) => setThemeMode(mode));
  }, []);

  // Clear all active net highlights helper
  const clearAllHighlights = useCallback(() => {
    for (const dispose of netHighlightDisposersRef.current.values()) {
      try {
        dispose();
      } catch {
        // board may have been unloaded already
      }
    }
    netHighlightDisposersRef.current.clear();
    useViewerStore.getState().setHighlightedNets([]);
  }, []);

  // Compute combined ModelSources (local air-gapped source first, optional KiCad opt-in second)
  const effectiveModelSources = useMemo<ModelSource[]>(() => {
    const sources: ModelSource[] = [];
    if (state.localModelSource) sources.push(state.localModelSource);
    if (state.kicadOnlineEnabled) sources.push(kicadSource());
    return sources;
  }, [state.localModelSource, state.kicadOnlineEnabled]);

  const highlightNet = useCallback((netId: string, netName: string, color?: string) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    const prev = netHighlightDisposersRef.current.get(netId);
    if (prev) {
      try {
        prev();
      } catch {
        // ignore stale disposer
      }
    }
    const resolvedColor =
      color ??
      nextHighlightColor(
        useViewerStore
          .getState()
          .highlightedNets.filter((h) => h.netId !== netId)
          .map((h) => h.color),
      );
    try {
      const dispose = viewer.highlight({ net: netId }, { color: resolvedColor });
      netHighlightDisposersRef.current.set(netId, dispose);
      const curr = useViewerStore.getState().highlightedNets.filter((h) => h.netId !== netId);
      useViewerStore.getState().setHighlightedNets([...curr, { netId, netName, color: resolvedColor }]);
    } catch (err) {
      showToast(`Could not highlight net: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [showToast]);

  const removeNetHighlight = useCallback((netId: string) => {
    const prev = netHighlightDisposersRef.current.get(netId);
    if (prev) {
      try {
        prev();
      } catch {
        // ignore stale disposer
      }
      netHighlightDisposersRef.current.delete(netId);
    }
    useViewerStore
      .getState()
      .setHighlightedNets(useViewerStore.getState().highlightedNets.filter((h) => h.netId !== netId));
  }, []);

  const focusElement = useCallback((id: string) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    try {
      viewer.focus(id);
    } catch {
      // unknown element id
    }
  }, []);

  const selectAndFocus = useCallback(
    (id: string | null, shouldFocus = false) => {
      const viewer = viewerRef.current;
      if (!viewer || !viewer.loaded) return;
      try {
        viewer.select(id);
        const info = id ? viewer.info(id) : null;
        const resolvedComp =
          info?.kind === 'component'
            ? info.id
            : typeof info?.properties?.component === 'string'
              ? info.properties.component
              : null;
        useViewerStore.getState().setSelection(info, resolvedComp);
        if (id && shouldFocus) viewer.focus(id);
      } catch {
        // ignore unknown element
      }
    },
    [],
  );

  const toggleLayer = useCallback((id: string, visible: boolean) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    try {
      viewer.setLayerVisible(id, visible);
      useViewerStore.getState().setLayers(viewer.layers);
    } catch {
      // ignore
    }
  }, []);

  const isolateLayer = useCallback((id: string) => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    for (const l of viewer.layers) {
      viewer.setLayerVisible(l.id, l.id === id);
    }
    useViewerStore.getState().setLayers(viewer.layers);
  }, []);

  const applyLayerPreset = useCallback((preset: 'all-board' | 'copper' | 'top' | 'bottom' | 'all') => {
    const viewer = viewerRef.current;
    if (!viewer || !viewer.loaded) return;
    for (const l of viewer.layers) {
      let show = true;
      const isOptional = Boolean(l.role && OPTIONAL_ROLES.has(l.role));
      if (preset === 'all-board') show = !isOptional;
      else if (preset === 'copper') show = l.kind === 'layer' && l.role === 'COPPER';
      else if (preset === 'top') show = l.kind === 'drill' || (!isOptional && l.side === 'TOP');
      else if (preset === 'bottom') show = l.kind === 'drill' || (!isOptional && l.side === 'BOTTOM');
      else show = true;
      viewer.setLayerVisible(l.id, show);
    }
    useViewerStore.getState().setLayers(viewer.layers);
  }, []);

  const loadIpcFile = useCallback(
    async (file: File, sampleId: string | null = null, sampleModels?: BundledSample['models']) => {
      const viewer = viewerRef.current;
      if (!viewer) return;
      if (isFileProtocol) {
        showToast('Serve over HTTP (npm run serve) to run WASM conversion workers.');
        return;
      }

      const store = useViewerStore.getState();
      const baseName = file.name.replace(/\.(xml|cvg|glb)$/i, '');
      const lower = file.name.toLowerCase();
      store.setBoardLoading(true, lower.endsWith('.glb') ? 'Loading GLB...' : 'Starting WASM converter...', 0.02);

      try {
        // Pre-configure sample runtime models if bundled sample defines them
        if (sampleModels) {
          const sampleSrc = await createLocalSourceFromUrls(
            sampleModels.mappingUrl,
            sampleModels.fileUrls,
            'Sample glTF Models',
          );
          store.setLocalModelSource(sampleSrc, sampleModels.fileUrls.length, 'Sample r0603.gltf');
        }

        if (lower.endsWith('.glb')) {
          const buf = await file.arrayBuffer();
          pendingXmlRef.current = null;
          pendingMetaRef.current = {
            boardName: baseName,
            sampleId,
            rawXmlName: null,
            conversion: null,
            glbBytes: buf,
          };
          await viewer.load(buf.slice(0));
        } else {
          const xmlText = await file.text();
          pendingXmlRef.current = xmlText;
          const result = await viewer.loadIpc2581(new Blob([xmlText], { type: 'application/xml' }), {
            onProgress: (p: LoadProgress) => {
              useViewerStore
                .getState()
                .setBoardLoading(true, `${p.step || 'Converting'}...`, p.fraction ?? 0);
            },
          });
          // Ensure board metadata is updated in case bui-load fired before promise returned
          const meta = {
            boardName: baseName,
            sampleId,
            rawXmlName: file.name,
            conversion: result,
            glbBytes: result.glb,
          };
          pendingMetaRef.current = meta;
          const geometryIndex = buildGeometryIndexFromGlb(result.glb);
          const ipcStackup = parseIpc2581Stackup(xmlText);
          const data = extractBoardData(viewer);
          const annotations = loadAnnotationsFromStorage(data.boardSha256);
          useViewerStore.getState().setBoardLoadedData({
            boardName: baseName,
            boardSha256: data.boardSha256,
            boardThicknessMm: data.boardThicknessMm,
            exportedBy: data.exportedBy,
            functionMode: data.functionMode,
            sampleId,
            conversion: result,
            glbBytes: result.glb,
            rawXmlName: file.name,
            geometryIndex,
            ipcStackup,
            layers: viewer.layers,
            bomRows: data.bomRows,
            nets: data.nets,
            pins: data.pins,
            annotations,
          });
          showToast(`Loaded ${baseName} (${data.bomRows.length} components, ${data.nets.length} nets).`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        useViewerStore.getState().setBoardError(message);
        showToast(`Load error: ${message}`);
      }
    },
    [isFileProtocol, showToast],
  );

  const loadSampleBoard = useCallback(
    async (sample: BundledSample) => {
      if (isFileProtocol) {
        showToast('Serve over HTTP (npm run serve) to load sample boards.');
        return;
      }
      useViewerStore.getState().setBoardLoading(true, `Fetching ${sample.name}...`, 0.05);
      try {
        const resp = await fetch(sample.xmlUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${sample.xmlUrl}`);
        const blob = await resp.blob();
        const filename = sample.xmlUrl.split('/').pop() || `${sample.id}${sample.format}`;
        const file = new File([blob], filename, { type: 'application/xml' });
        await loadIpcFile(file, sample.id, sample.models);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        useViewerStore.getState().setBoardError(message);
        showToast(`Sample load failed: ${message}`);
      }
    },
    [isFileProtocol, loadIpcFile, showToast],
  );

  // Support optional ?sample=<id> query param on initial load
  useEffect(() => {
    if (isFileProtocol) return;
    const sampleId = new URLSearchParams(window.location.search).get('sample');
    if (!sampleId) return;
    const found = BUNDLED_SAMPLES.find((s) => s.id === sampleId);
    if (found) void loadSampleBoard(found);
  }, [isFileProtocol, loadSampleBoard]);

  const handleBoardLoad = useCallback(() => {
    const viewer = viewerRef.current;
    const meta = pendingMetaRef.current;
    if (!viewer || !meta || meta.conversion) return;
    // GLB direct load path (loadIpc2581 updates store with conversion result after promise settles)
    const data = extractBoardData(viewer);
    const geometryIndex = meta.glbBytes ? buildGeometryIndexFromGlb(meta.glbBytes) : null;
    const ipcStackup = pendingXmlRef.current ? parseIpc2581Stackup(pendingXmlRef.current) : null;
    const annotations = loadAnnotationsFromStorage(data.boardSha256);
    useViewerStore.getState().setBoardLoadedData({
      boardName: meta.boardName,
      boardSha256: data.boardSha256,
      boardThicknessMm: data.boardThicknessMm,
      exportedBy: data.exportedBy,
      functionMode: data.functionMode,
      sampleId: meta.sampleId,
      conversion: null,
      glbBytes: meta.glbBytes,
      rawXmlName: meta.rawXmlName,
      geometryIndex,
      ipcStackup,
      layers: viewer.layers,
      bomRows: data.bomRows,
      nets: data.nets,
      pins: data.pins,
      annotations,
    });
    showToast(`Loaded ${meta.boardName} (${data.bomRows.length} components, ${data.nets.length} nets).`);
  }, [showToast]);

  const handleBoardUnload = useCallback(() => {
    netHighlightDisposersRef.current.clear();
  }, []);

  const handleSelectEvent = useCallback(
    (e: CustomEvent<ElementInfo | null>) => {
      const info = e.detail;
      const store = useViewerStore.getState();
      const resolvedComp =
        info?.kind === 'component'
          ? info.id
          : typeof info?.properties?.component === 'string'
            ? info.properties.component
            : null;
      store.setSelection(info, resolvedComp);

      if (!info) return;

      // Measurement mode: capture A then B
      if (store.measureMode) {
        const gIdx = store.geometryIndex;
        const box = gIdx?.getBox(info.id) ?? (resolvedComp ? gIdx?.getBox(resolvedComp) : null) ?? null;
        if (!box) {
          showToast(`No 3D bounds found for ${info.id}. Try clicking a pin, pad, via, or component.`);
          return;
        }
        const targetId = gIdx?.getBox(info.id) ? info.id : (resolvedComp ?? info.id);
        if (!store.measureStartId || (store.measureStartId && store.measureEndId)) {
          store.setMeasurePoints(targetId, null, null);
          store.setActiveTab('measure');
        } else {
          const startBox = gIdx?.getBox(store.measureStartId);
          if (startBox) {
            const meas = computeMeasurement(store.measureStartId, targetId, startBox, box);
            store.setMeasurePoints(store.measureStartId, targetId, meas);
            store.addSavedMeasurement(meas);
            store.setActiveTab('measure');
          }
        }
        return;
      }

      // Click-to-Pin review note mode
      if (store.pinMode) {
        store.setActiveTab('annotations');
        showToast(`Selected ${info.id} — enter note title and click Add.`);
      }
    },
    [showToast],
  );

  const handleHoverEvent = useCallback((e: CustomEvent<ElementInfo | null>) => {
    useViewerStore.getState().setHovered(e.detail);
  }, []);

  const handleModelStatusEvent = useCallback((e: CustomEvent<ModelStatus>) => {
    useViewerStore.getState().setModelStatus(e.detail);
  }, []);

  const handleExportGlb = useCallback(() => {
    const { glbBytes, boardName } = useViewerStore.getState();
    if (!glbBytes) return;
    const url = URL.createObjectURL(new Blob([glbBytes], { type: 'model/gltf-binary' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(boardName || 'pcb-board').replace(/[^A-Za-z0-9._-]+/g, '_')}.glb`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    showToast(`Exported ${boardName || 'pcb-board'}.glb`);
  }, [showToast]);

  const handleLocalModelFiles = useCallback(
    async (files: FileList) => {
      const { entries, mappingFile } = localEntriesFromFileList(files);
      if (!entries.length) {
        showToast('No supported .step, .stp, .obj, .glb, or .gltf model files found.');
        return;
      }
      let mapping = null;
      if (mappingFile) {
        try {
          mapping = JSON.parse(await mappingFile.text());
        } catch {
          showToast('Invalid models.json — falling back to filename matching.');
        }
      }
      const source = createLocalFileModelSource({ entries, mapping });
      useViewerStore.getState().setLocalModelSource(source, entries.length, mappingFile ? 'Local + models.json' : 'Local filename match');
      showToast(`Loaded ${entries.length} local 3D model file(s) offline.`);
    },
    [showToast],
  );

  const handleUpdateAnnotations = useCallback((next: ReviewAnnotation[]) => {
    const sha = useViewerStore.getState().boardSha256;
    useViewerStore.getState().setAnnotations(next);
    if (sha) saveAnnotationsToStorage(sha, next);
  }, []);

  // Unified Ctrl+K commands index
  const commandEntries = useMemo<CommandEntry[]>(() => {
    const extraActions: CommandEntry[] = [
      { id: 'act:top', kind: 'action', title: 'Camera: Top View', subtitle: 'Shortcut: T', badge: 'VIEW', searchText: 'camera top view', execute: () => viewerRef.current?.setView('top') },
      { id: 'act:bottom', kind: 'action', title: 'Camera: Bottom View', subtitle: 'Shortcut: B', badge: 'VIEW', searchText: 'camera bottom view', execute: () => viewerRef.current?.setView('bottom') },
      { id: 'act:iso', kind: 'action', title: 'Camera: Isometric View', subtitle: 'Shortcut: I', badge: 'VIEW', searchText: 'camera iso isometric', execute: () => viewerRef.current?.setView('iso') },
      { id: 'act:xray', kind: 'action', title: 'Toggle X-Ray Mode', subtitle: 'Shortcut: X', badge: 'MODE', searchText: 'xray translucent', execute: () => useViewerStore.getState().setXray(!useViewerStore.getState().xray) },
      { id: 'act:measure', kind: 'action', title: 'Toggle Measurement Mode', subtitle: 'Shortcut: M', badge: 'TOOL', searchText: 'measure distance clearance', execute: () => { const s = useViewerStore.getState(); s.setMeasureMode(!s.measureMode); s.setActiveTab('measure'); } },
      { id: 'act:clear-hl', kind: 'action', title: 'Clear All Net Highlights', subtitle: 'Remove color overlays', badge: 'NET', searchText: 'clear net highlight', execute: clearAllHighlights },
    ];
    return buildUnifiedCommandIndex({
      bomRows: state.bomRows,
      nets: state.nets,
      pins: state.pins,
      layers: state.layers,
      extraActions,
      onSelectComponent: (id) => {
        selectAndFocus(id, true);
        useViewerStore.getState().setActiveTab('bom');
      },
      onJumpNet: (netId) => {
        const net = useViewerStore.getState().nets.find((n) => n.id === netId);
        if (net) {
          const used = useViewerStore.getState().highlightedNets.map((h) => h.color);
          highlightNet(netId, net.name, nextHighlightColor(used));
        }
        focusElement(netId);
        useViewerStore.getState().setActiveTab('nets');
      },
      onJumpPin: (pinId) => selectAndFocus(pinId, true),
      onToggleLayer: (layerId) => {
        const layer = useViewerStore.getState().layers.find((l) => l.id === layerId);
        if (layer) toggleLayer(layerId, !layer.visible);
      },
    });
  }, [state.bomRows, state.nets, state.pins, state.layers, clearAllHighlights, focusElement, highlightNet, selectAndFocus, toggleLayer]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (useViewerStore.getState().boardName) {
          useViewerStore.getState().setCommandPaletteOpen(!useViewerStore.getState().commandPaletteOpen);
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      const inField =
        typeof target?.closest === 'function' && Boolean(target.closest('input, select, textarea'));
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const s = useViewerStore.getState();
      if (e.key === 'Escape') {
        if (s.commandPaletteOpen) s.setCommandPaletteOpen(false);
        else if (s.aboutOpen) s.setAboutOpen(false);
        else if (s.measureMode) s.setMeasureMode(false);
        else if (s.pinMode) s.setPinMode(false);
        else if (!inField) selectAndFocus(null);
        return;
      }
      if (inField) return;
      if (!viewerRef.current?.loaded) return;
      const k = e.key.toLowerCase();
      if (k === 't') viewerRef.current.setView('top');
      else if (k === 'b') viewerRef.current.setView('bottom');
      else if (k === 'i') viewerRef.current.setView('iso');
      else if (k === 'x') s.setXray(!s.xray);
      else if (k === 'f' && s.selection) viewerRef.current.focus(s.selection.id);
      else if (k === 'm') {
        s.setMeasureMode(!s.measureMode);
        if (!s.measureMode) s.setActiveTab('measure');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectAndFocus]);

  const cardInfo = state.selection ?? state.hovered;

  return (
    <div
      className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) void loadIpcFile(file);
      }}
    >
      <TopToolbar
        boardName={state.boardName}
        sampleId={state.sampleId}
        loading={state.loading}
        xray={state.xray}
        hasBoard={hasBoard}
        themeMode={themeMode}
        measureMode={state.measureMode}
        pinMode={state.pinMode}
        onPickFile={(f) => void loadIpcFile(f)}
        onSelectSample={(s) => void loadSampleBoard(s)}
        onSetView={(v) => viewerRef.current?.setView(v)}
        onFrame={() => viewerRef.current?.frame()}
        onToggleXray={() => state.setXray(!state.xray)}
        onExportGlb={handleExportGlb}
        onOpenCommandPalette={() => state.setCommandPaletteOpen(true)}
        onToggleMeasureMode={() => {
          state.setMeasureMode(!state.measureMode);
          if (!state.measureMode) state.setActiveTab('measure');
        }}
        onTogglePinMode={() => {
          state.setPinMode(!state.pinMode);
          if (!state.pinMode) state.setActiveTab('annotations');
        }}
        onToggleTheme={() => setThemeMode(togglePcbTheme())}
        onOpenAbout={() => state.setAboutOpen(true)}
        onToggleSidebar={() => state.setSidebarOpen(!state.sidebarOpen)}
        sidebarOpen={state.sidebarOpen}
      />

      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 3D Viewport */}
        <section className="relative min-w-0 flex-1 bg-slate-950">
          {isFileProtocol ? (
            <div className="flex h-full items-center justify-center">
              <FileProtocolNotice />
            </div>
          ) : (
            <BoardViewer
              ref={viewerRef}
              backend={forceWebgl ? 'webgl' : undefined}
              xray={state.xray}
              modelsShown={state.modelsShown}
              modelSources={effectiveModelSources}
              onLoad={handleBoardLoad}
              onUnload={handleBoardUnload}
              onSelect={handleSelectEvent}
              onHover={handleHoverEvent}
              onModelProgress={handleModelStatusEvent}
              onModelDone={handleModelStatusEvent}
              onError={(e) => state.setBoardError(e.message || 'Viewer error')}
              style={{ width: '100%', height: '100%' }}
            >
              <AnnotationWidgets
                annotations={state.annotations}
                visible={state.showAnnotationWidgets}
                onFocus={(id) => selectAndFocus(id, true)}
                onToggleStatus={(id) =>
                  handleUpdateAnnotations(
                    state.annotations.map((a) =>
                      a.id === id ? { ...a, status: a.status === 'resolved' ? 'open' : 'resolved' } : a,
                    ),
                  )
                }
                onDelete={(id) => handleUpdateAnnotations(state.annotations.filter((a) => a.id !== id))}
              />
              <MeasureWidgets
                startId={state.measureStartId}
                endId={state.measureEndId}
                activeMeasurement={state.activeMeasurement}
                unit={state.measureUnit}
              />
            </BoardViewer>
          )}

          {/* Landing overlay before a board is loaded */}
          {!isFileProtocol && !hasBoard && !state.loading && (
            <div
              id="pcbEmptyState"
              className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
            >
              <div className="pointer-events-auto w-full max-w-lg rounded-xl border border-slate-700/80 bg-slate-900/90 p-6 text-center shadow-2xl backdrop-blur">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-950/70 text-cyan-400">
                  <Box className="h-7 w-7" />
                </div>
                <h1 className="text-lg font-semibold text-slate-100">
                  3D IPC-2581 PCB Inspection Studio
                </h1>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                  Drop an IPC-2581 <code>.xml</code> or <code>.cvg</code> file here (or pick a sample
                  below). Parsing and GLB conversion run 100% client-side in WebAssembly.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {BUNDLED_SAMPLES.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      data-sample-btn={sample.id}
                      onClick={() => void loadSampleBoard(sample)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:border-cyan-500 hover:bg-slate-700 transition-colors"
                      title={sample.description}
                    >
                      {sample.name}{' '}
                      <span className="font-mono text-[10px] text-cyan-400">{sample.format}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Progress overlay */}
          {state.loading && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm">
              <div className="w-72 rounded-lg border border-slate-700 bg-slate-900 p-4 text-xs shadow-2xl">
                <div className="mb-2 flex items-center justify-between font-medium text-slate-100">
                  <span>{state.progressText || 'Converting IPC-2581...'}</span>
                  <span className="font-mono text-cyan-400">
                    {Math.round(Math.min(1, Math.max(0, state.progressFraction)) * 100)}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-cyan-500 transition-all duration-150"
                    style={{ width: `${Math.max(5, Math.min(100, state.progressFraction * 100))}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Error banner */}
          {state.errorText && (
            <div
              role="alert"
              className="absolute left-3 top-3 z-20 max-w-md rounded border border-rose-500/50 bg-rose-950/90 px-3 py-2 text-xs text-rose-100 shadow-lg"
            >
              {state.errorText}
            </div>
          )}

          {/* Mode indicator pill */}
          {(state.measureMode || state.pinMode) && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-amber-400/70 bg-slate-950/90 px-3 py-1 text-[11px] font-medium text-amber-200 shadow-lg">
              {state.measureMode
                ? state.measureStartId && !state.measureEndId
                  ? 'Measurement Mode: click second pin, pad, or component (Point B)'
                  : 'Measurement Mode: click first pin, pad, or component (Point A)'
                : 'Click-to-Pin Mode: click any component, pin, or pad to target a review note'}
            </div>
          )}

          {/* Live Hover / Selection Details Card */}
          {cardInfo && hasBoard && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10">
              <ElementDetailsCard
                info={cardInfo}
                isHovered={!state.selection && Boolean(state.hovered)}
                onClose={() => selectAndFocus(null)}
                onFocus={focusElement}
                onHighlightNet={(netId) => {
                  const net = state.nets.find((n) => n.id === netId);
                  const used = state.highlightedNets.map((h) => h.color);
                  highlightNet(netId, net?.name ?? netId.replace(/^net\//, ''), nextHighlightColor(used));
                  state.setActiveTab('nets');
                }}
                onStartPin={() => state.setActiveTab('annotations')}
                onMeasureFrom={(id) => {
                  state.setMeasureMode(true);
                  state.setMeasurePoints(id, null, null);
                  state.setActiveTab('measure');
                }}
              />
            </div>
          )}

          {/* Drag-and-drop overlay */}
          {dragActive && (
            <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center border-2 border-dashed border-cyan-400 bg-cyan-950/40 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-2 rounded-xl bg-slate-900/95 px-6 py-4 text-sm font-semibold text-cyan-200 shadow-2xl">
                <Upload className="h-7 w-7" />
                <span>Drop IPC-2581 (.xml / .cvg) or .glb file</span>
              </div>
            </div>
          )}
        </section>

        {/* Right Inspector & Enhancement Plugins Drawer */}
        {state.sidebarOpen && (
          <aside className="flex w-[390px] max-w-[46vw] shrink-0 flex-col border-l border-slate-800 bg-slate-950">
            <nav
              aria-label="PCB viewer tool tabs"
              className="grid grid-cols-4 border-b border-slate-800 bg-slate-900/95 text-[11px]"
            >
              {TABS.map(({ id, label, icon: Icon }) => {
                const active = state.activeTab === id;
                return (
                  <button
                    key={id}
                    id={`pcbTab-${id}`}
                    type="button"
                    onClick={() => state.setActiveTab(id)}
                    className={`flex items-center justify-center gap-1 border-b-2 px-1.5 py-2 font-medium transition-colors ${
                      active
                        ? 'border-cyan-400 bg-slate-950 text-cyan-300'
                        : 'border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="min-h-0 flex-1 overflow-hidden">
              {state.activeTab === 'bom' && (
                <BomCrossProbePanel
                  boardName={state.boardName}
                  bomRows={state.bomRows}
                  externalColumns={state.externalBomColumns}
                  externalFileName={state.externalBomFileName}
                  selectedComponentId={state.selectedComponentId}
                  onSelectComponent={(id) => selectAndFocus(id, true)}
                  onMergeResult={(rows, cols, fileName) => state.setBomMergeResult(rows, cols, fileName)}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'stackup' && (
                <StackupCrossSection
                  viewer={viewerRef.current}
                  layers={state.layers}
                  ipcStackup={state.ipcStackup}
                  onToggleLayer={toggleLayer}
                  onIsolateLayer={isolateLayer}
                  onRestoreDefaults={() => applyLayerPreset('all-board')}
                />
              )}

              {state.activeTab === 'nets' && (
                <MultiNetPanel
                  nets={state.nets}
                  highlightedNets={state.highlightedNets}
                  onHighlightNet={highlightNet}
                  onRemoveHighlight={removeNetHighlight}
                  onClearAllHighlights={clearAllHighlights}
                  onFocusNet={focusElement}
                />
              )}

              {state.activeTab === 'layers' && (
                <LayerVisibilityPanel
                  layers={state.layers}
                  onToggleLayer={toggleLayer}
                  onIsolateLayer={isolateLayer}
                  onApplyPreset={applyLayerPreset}
                />
              )}

              {state.activeTab === 'annotations' && (
                <AnnotationsPanel
                  boardName={state.boardName}
                  boardSha256={state.boardSha256}
                  selection={state.selection}
                  annotations={state.annotations}
                  pinMode={state.pinMode}
                  showWidgets={state.showAnnotationWidgets}
                  onTogglePinMode={() => state.setPinMode(!state.pinMode)}
                  onToggleShowWidgets={() => state.setShowAnnotationWidgets(!state.showAnnotationWidgets)}
                  onAddAnnotation={(ann) => handleUpdateAnnotations([ann, ...state.annotations])}
                  onUpdateAnnotations={handleUpdateAnnotations}
                  onFocusTarget={(id) => selectAndFocus(id, true)}
                  onToast={showToast}
                />
              )}

              {state.activeTab === 'measure' && (
                <MeasurePanel
                  boardName={state.boardName}
                  measureMode={state.measureMode}
                  unit={state.measureUnit}
                  startId={state.measureStartId}
                  endId={state.measureEndId}
                  activeMeasurement={state.activeMeasurement}
                  savedMeasurements={state.savedMeasurements}
                  onToggleMode={() => state.setMeasureMode(!state.measureMode)}
                  onChangeUnit={(u) => state.setMeasureUnit(u)}
                  onResetCurrent={() => state.setMeasurePoints(null, null, null)}
                  onFocusPair={(m: MeasurementResult) => {
                    state.setMeasurePoints(m.fromId, m.toId, m);
                    focusElement(m.toId);
                  }}
                  onDeleteSaved={(id) => state.removeSavedMeasurement(id)}
                  onClearAll={() => state.clearSavedMeasurements()}
                />
              )}

              {state.activeTab === 'models' && (
                <RuntimeModelsPanel
                  modelsShown={state.modelsShown}
                  kicadOnlineEnabled={state.kicadOnlineEnabled}
                  localModelCount={state.localModelCount}
                  localModelLabel={state.localModelLabel}
                  modelStatus={state.modelStatus}
                  onToggleModelsShown={(on) => state.setModelsShown(on)}
                  onToggleKicadOnline={(on) => {
                    state.setKicadOnlineEnabled(on);
                    showToast(
                      on
                        ? 'Enabled optional KiCad online 3D libraries (gitlab.com).'
                        : 'Disabled KiCad online libraries (air-gapped offline mode).',
                    );
                  }}
                  onPickLocalFiles={(files) => void handleLocalModelFiles(files)}
                  onClearLocalModels={() => state.setLocalModelSource(null, 0, null)}
                />
              )}

              {state.activeTab === 'stats' && (
                <BoardStatsPanel
                  viewer={viewerRef.current}
                  boardName={state.boardName}
                  boardSha256={state.boardSha256}
                  boardThicknessMm={state.boardThicknessMm}
                  exportedBy={state.exportedBy}
                  functionMode={state.functionMode}
                  componentCount={state.bomRows.length}
                  netCount={state.nets.length}
                  pinCount={state.pins.length}
                  layerCount={state.layers.length}
                  conversion={state.conversion}
                  glbBytes={state.glbBytes}
                  geometryIndex={state.geometryIndex}
                />
              )}
            </div>
          </aside>
        )}
      </main>

      <CommandPalette
        open={state.commandPaletteOpen}
        entries={commandEntries}
        onClose={() => state.setCommandPaletteOpen(false)}
      />

      <AboutModal open={state.aboutOpen} onClose={() => state.setAboutOpen(false)} />

      {state.toastMessage && (
        <div
          id="pcbToast"
          role="status"
          className="fixed bottom-4 right-4 z-50 rounded-lg border border-cyan-500/40 bg-slate-900/95 px-3.5 py-2 text-xs text-slate-100 shadow-2xl"
        >
          {state.toastMessage}
        </div>
      )}
    </div>
  );
}
