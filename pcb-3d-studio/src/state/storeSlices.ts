import { useShallow } from 'zustand/shallow';
import { OPTIONAL_ROLES } from '@boardui/viewer';
import { useViewerStore, type PcbViewerState } from './viewerStore';

/**
 * Compile-time guard: `hovered` is strictly excluded from App-level selectors
 * and slice hooks so high-frequency pointer-hover commits can never leak back
 * into the root App tree. Only HoverIsolatedViews.tsx reads `s.hovered`.
 */
export type AppSafeState = Omit<PcbViewerState, 'hovered'>;

export function useAppStoreSelector<T>(selector: (state: AppSafeState) => T): T {
  return useViewerStore((state) => selector(state as AppSafeState));
}

export function useAppStoreShallow<T>(selector: (state: AppSafeState) => T): T {
  return useViewerStore(useShallow((state) => selector(state as AppSafeState)));
}

export function useSelectionState() {
  return useAppStoreShallow((s) => ({
    selection: s.selection,
    selectedComponentId: s.selectedComponentId,
  }));
}

export function useHasSelection(): boolean {
  return useAppStoreSelector((s) => Boolean(s.selection));
}

export function useLayerState() {
  return useAppStoreSelector((s) => s.layers);
}

export function useHasHiddenRequiredLayer(): boolean {
  return useAppStoreSelector((s) =>
    s.layers.some((l) => !(l.role && OPTIONAL_ROLES.has(l.role)) && !l.visible),
  );
}

export function useDrcState() {
  return useAppStoreShallow((s) => ({
    drcRunning: s.drcRunning,
    drcProgress: s.drcProgress,
    drcReport: s.drcReport,
    drcActiveViolation: s.drcActiveViolation,
  }));
}

export function useDiffState() {
  return useAppStoreShallow((s) => ({
    diffRunning: s.diffRunning,
    diffReport: s.diffReport,
    diffHighlight3d: s.diffHighlight3d,
  }));
}

export function useLoadProgressState() {
  return useAppStoreShallow((s) => ({
    loading: s.loading,
    progressText: s.progressText,
    progressFraction: s.progressFraction,
  }));
}

export function useModelStatusState() {
  return useAppStoreSelector((s) => s.modelStatus);
}

export function useToastMessage() {
  return useAppStoreSelector((s) => s.toastMessage);
}

export function useAppearanceSlice() {
  return useAppStoreShallow((s) => ({
    appearance: s.appearance,
    explodeFactor: s.explodeFactor,
    explodeAnimated: s.explodeAnimated,
    clippingPlane: s.clippingPlane,
  }));
}

export function useExplodeActive(): boolean {
  return useAppStoreSelector((s) => s.explodeFactor > 0.001);
}

export function useHasClippingPlane(): boolean {
  return useAppStoreSelector((s) => Boolean(s.clippingPlane));
}

export function useMeasureState() {
  return useAppStoreShallow((s) => ({
    measureMode: s.measureMode,
    measureUnit: s.measureUnit,
    measureSnapFilter: s.measureSnapFilter,
    measureStartId: s.measureStartId,
    measureEndId: s.measureEndId,
    activeMeasurement: s.activeMeasurement,
    savedMeasurements: s.savedMeasurements,
  }));
}

export function useAnnotationState() {
  return useAppStoreShallow((s) => ({
    annotations: s.annotations,
    pinMode: s.pinMode,
    showAnnotationWidgets: s.showAnnotationWidgets,
  }));
}

export function useAssemblyState() {
  return useAppStoreShallow((s) => ({
    assemblyMode: s.assemblyMode,
    assemblyDimNonActive: s.assemblyDimNonActive,
    assemblyActiveGroupKey: s.assemblyActiveGroupKey,
    assemblyPlaced: s.assemblyPlaced,
  }));
}

export function useRedactionState() {
  return useAppStoreShallow((s) => ({
    redactionEnabled: s.redactionEnabled,
    redactionClassification: s.redactionClassification,
  }));
}
