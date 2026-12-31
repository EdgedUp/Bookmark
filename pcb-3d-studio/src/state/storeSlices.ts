import { useShallow } from 'zustand/shallow';
import { useViewerStore, type PcbViewerState } from './viewerStore';

/**
 * Compile-time guard: `hovered` is strictly excluded from App-level selectors
 * and slice hooks so high-frequency pointer-hover commits can never leak back
 * into the root App tree. Only HoverIsolatedViews.tsx reads `s.hovered`.
 *
 * Only hooks with production consumers live here (connected wrappers in
 * components/AppStoreSlices.tsx); add a hook only together with its consumer.
 */
export type AppSafeState = Omit<PcbViewerState, 'hovered'>;

export function useAppStoreSelector<T>(selector: (state: AppSafeState) => T): T {
  return useViewerStore((state) => selector(state as AppSafeState));
}

export function useAppStoreShallow<T>(selector: (state: AppSafeState) => T): T {
  return useViewerStore(useShallow((state) => selector(state as AppSafeState)));
}

/** Selection slice for the connected top toolbar (cross-probe label). */
export function useSelectionState() {
  return useAppStoreShallow((s) => ({
    selection: s.selection,
    selectedComponentId: s.selectedComponentId,
  }));
}

const EMPTY_LAYERS: PcbViewerState['layers'] = [];

/**
 * Layer list for the command palette. Subscribes only while enabled
 * (palette open) so layer toggles refresh palette labels live without
 * re-rendering anything while the palette is closed.
 */
export function useLayerState(enabled: boolean) {
  return useAppStoreSelector((s) => (enabled ? s.layers : EMPTY_LAYERS));
}

/** Board-load progress for the isolated loading overlay. */
export function useLoadProgressState() {
  return useAppStoreShallow((s) => ({
    loading: s.loading,
    progressText: s.progressText,
    progressFraction: s.progressFraction,
  }));
}

/**
 * Fields excluded from the App root subscription: high-frequency or
 * domain-specific state consumed through StoreSlice / connected
 * wrappers / narrow boolean selectors, so writes to them never
 * re-render App. Toggle-frequency booleans (measure/pin/assembly
 * mode) are excluded here too and read via narrow selectors.
 */
/** App root selector: everything except APP_ISOLATED_FIELDS. */
export function pickAppRootState(s: PcbViewerState) {
  const {
    hovered,
    drcRunning,
    drcProgress,
    drcReport,
    drcActiveViolation,
    progressText,
    progressFraction,
    modelStatus,
    toastMessage,
    diffRunning,
    diffReport,
    diffHighlight3d,
    layers,
    selection,
    selectedComponentId,
    appearance,
    explodeFactor,
    explodeAnimated,
    clippingPlane,
    highlightedNets,
    annotations,
    pinMode,
    showAnnotationWidgets,
    measureMode,
    measureUnit,
    measureSnapFilter,
    measureStartId,
    measureEndId,
    activeMeasurement,
    savedMeasurements,
    assemblyMode,
    assemblyDimNonActive,
    assemblyActiveGroupKey,
    assemblyPlaced,
    workflowHomeOpen,
    ...rest
  } = s;
  void hovered;
  void drcRunning;
  void drcProgress;
  void drcReport;
  void drcActiveViolation;
  void progressText;
  void progressFraction;
  void modelStatus;
  void toastMessage;
  void diffRunning;
  void diffReport;
  void diffHighlight3d;
  void layers;
  void selection;
  void selectedComponentId;
  void appearance;
  void explodeFactor;
  void explodeAnimated;
  void clippingPlane;
  void highlightedNets;
  void annotations;
  void pinMode;
  void showAnnotationWidgets;
  void measureMode;
  void measureUnit;
  void measureSnapFilter;
  void measureStartId;
  void measureEndId;
  void activeMeasurement;
  void savedMeasurements;
  void assemblyMode;
  void assemblyDimNonActive;
  void assemblyActiveGroupKey;
  void assemblyPlaced;
  void workflowHomeOpen;
  return rest;
}
