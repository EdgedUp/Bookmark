import { Suspense, lazy } from 'react';
import { ErrorBoundary } from './ErrorBoundary';
import { AnnotationWidgets } from '../plugins/annotations/AnnotationWidgets';
import type { ReviewAnnotation } from '../plugins/annotations/annotationSchema';
import type { DrcViolation } from '../plugins/drc/drcEngine';
import { MeasureWidgets } from '../plugins/measure/MeasureWidgets';
import type { MeasurementResult, MeasureUnit } from '../plugins/measure/measureMath';
import type { ReworkMod } from '../plugins/rework/reworkData';
import type { PlaneSplitCrossing } from '../plugins/signals/signalAnalyzer';

const DrcWidgets = lazy(() =>
  import('../plugins/drc/DrcWidgets').then((m) => ({ default: m.DrcWidgets })),
);
const SignalCrossingWidgets = lazy(() =>
  import('../plugins/signals/SignalCrossingWidgets').then((m) => ({ default: m.SignalCrossingWidgets })),
);
const ReworkWidgets = lazy(() =>
  import('../plugins/rework/ReworkWidgets').then((m) => ({ default: m.ReworkWidgets })),
);

export interface ViewportOverlaysProps {
  annotations: ReviewAnnotation[];
  showAnnotationWidgets: boolean;
  onFocusAnnotation: (id: string) => void;
  onToggleAnnotationStatus: (id: string) => void;
  onDeleteAnnotation: (id: string) => void;
  measureStartId: string | null;
  measureEndId: string | null;
  activeMeasurement: MeasurementResult | null;
  measureUnit: MeasureUnit;
  drcViolations: readonly DrcViolation[];
  showDrcPins: boolean;
  activeDrcViolationId: string | null;
  onSelectDrcViolation: (v: DrcViolation) => void;
  planeCrossings: readonly PlaneSplitCrossing[];
  showCrossingPins: boolean;
  activeCrossingKey: string | null;
  onSelectCrossing: (c: PlaneSplitCrossing, key: string) => void;
  reworkMods?: readonly ReworkMod[];
  showReworkPins?: boolean;
  activeReworkModId?: string | null;
  onSelectReworkMod?: (id: string) => void;
}

/**
 * 3D viewport overlay widgets mounted inside `<BoardViewer>`.
 */
export function ViewportOverlays({
  annotations,
  showAnnotationWidgets,
  onFocusAnnotation,
  onToggleAnnotationStatus,
  onDeleteAnnotation,
  measureStartId,
  measureEndId,
  activeMeasurement,
  measureUnit,
  drcViolations,
  showDrcPins,
  activeDrcViolationId,
  onSelectDrcViolation,
  planeCrossings,
  showCrossingPins,
  activeCrossingKey,
  onSelectCrossing,
  reworkMods = [],
  showReworkPins = false,
  activeReworkModId = null,
  onSelectReworkMod,
}: ViewportOverlaysProps) {
  return (
    <>
      <AnnotationWidgets
        annotations={annotations}
        visible={showAnnotationWidgets}
        onFocus={onFocusAnnotation}
        onToggleStatus={onToggleAnnotationStatus}
        onDelete={onDeleteAnnotation}
      />
      <MeasureWidgets
        startId={measureStartId}
        endId={measureEndId}
        activeMeasurement={activeMeasurement}
        unit={measureUnit}
      />
      {showDrcPins && drcViolations.length > 0 && (
        <ErrorBoundary label="DRC overlay pins" variant="silent" resetKey={drcViolations.length}>
          <Suspense fallback={null}>
            <DrcWidgets
              violations={drcViolations}
              visible
              activeViolationId={activeDrcViolationId}
              onSelectViolation={onSelectDrcViolation}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {showCrossingPins && planeCrossings.length > 0 && (
        <ErrorBoundary label="Signal crossing pins" variant="silent" resetKey={planeCrossings.length}>
          <Suspense fallback={null}>
            <SignalCrossingWidgets
              crossings={planeCrossings}
              visible={showCrossingPins}
              activeKey={activeCrossingKey}
              onSelectCrossing={onSelectCrossing}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {showReworkPins && reworkMods.length > 0 && (
        <ErrorBoundary label="Rework overlay pins" variant="silent" resetKey={reworkMods.length}>
          <Suspense fallback={null}>
            <ReworkWidgets
              mods={reworkMods}
              visible={showReworkPins}
              activeModId={activeReworkModId}
              onSelectMod={onSelectReworkMod}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </>
  );
}
