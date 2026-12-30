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
      <ErrorBoundary label="Annotation pins" variant="overlay" noticeClassName="bottom-3" resetKey={annotations.length}>
        <AnnotationWidgets
          annotations={annotations}
          visible={showAnnotationWidgets}
          onFocus={onFocusAnnotation}
          onToggleStatus={onToggleAnnotationStatus}
          onDelete={onDeleteAnnotation}
        />
      </ErrorBoundary>
      <ErrorBoundary label="Measure pins" variant="overlay" noticeClassName="bottom-14" resetKey={`${measureStartId ?? ''}-${measureEndId ?? ''}`}>
        <MeasureWidgets
          startId={measureStartId}
          endId={measureEndId}
          activeMeasurement={activeMeasurement}
          unit={measureUnit}
        />
      </ErrorBoundary>
      {showDrcPins && drcViolations.length > 0 && (
        <ErrorBoundary label="DRC overlay pins" variant="overlay" noticeClassName="bottom-24" resetKey={`${drcViolations.length}-${drcViolations[0]?.id ?? ''}-${drcViolations[drcViolations.length - 1]?.id ?? ''}`}>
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
        <ErrorBoundary label="Signal crossing pins" variant="overlay" noticeClassName="bottom-36" resetKey={`${planeCrossings.length}-${planeCrossings[0]?.netName ?? ''}-${planeCrossings[planeCrossings.length - 1]?.netName ?? ''}`}>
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
        <ErrorBoundary label="Rework overlay pins" variant="overlay" noticeClassName="bottom-48" resetKey={`${reworkMods.length}-${reworkMods[0]?.id ?? ''}-${reworkMods[reworkMods.length - 1]?.id ?? ''}`}>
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
