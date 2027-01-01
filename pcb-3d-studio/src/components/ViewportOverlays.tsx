import { Suspense, lazy } from 'react';
import { ErrorBoundary } from './ErrorBoundary';
import { AnnotationWidgets } from '../plugins/annotations/AnnotationWidgets';
import type { ReviewAnnotation } from '../plugins/annotations/annotationSchema';
import type { DrcViolation } from '../plugins/drc/drcEngine';
import { MeasureWidgets } from '../plugins/measure/MeasureWidgets';
import type { MeasurementResult, MeasureUnit } from '../plugins/measure/measureMath';
import type { ReworkMod } from '../plugins/rework/reworkData';
import type { PlaneSplitCrossing } from '../plugins/signals/signalAnalyzer';
import type { EmcFinding } from '../plugins/emc/emcStitching';
import type { PdnFinding } from '../plugins/pdn/pdnDecoupling';
import type { TestcovFinding } from '../plugins/testcov/testCoverage';

const DrcWidgets = lazy(() =>
  import('../plugins/drc/DrcWidgets').then((m) => ({ default: m.DrcWidgets })),
);
const SignalCrossingWidgets = lazy(() =>
  import('../plugins/signals/SignalCrossingWidgets').then((m) => ({ default: m.SignalCrossingWidgets })),
);
const ReworkWidgets = lazy(() =>
  import('../plugins/rework/ReworkWidgets').then((m) => ({ default: m.ReworkWidgets })),
);
const EmcWidgets = lazy(() =>
  import('../plugins/emc/EmcWidgets').then((m) => ({ default: m.EmcWidgets })),
);
const PdnWidgets = lazy(() =>
  import('../plugins/pdn/PdnWidgets').then((m) => ({ default: m.PdnWidgets })),
);
const TestcovWidgets = lazy(() =>
  import('../plugins/testcov/TestcovWidgets').then((m) => ({ default: m.TestcovWidgets })),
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
  emcFindings?: readonly EmcFinding[];
  showEmcPins?: boolean;
  activeEmcFindingId?: string | null;
  emcRedactionEnabled?: boolean;
  onSelectEmcFinding?: (f: EmcFinding) => void;
  pdnFindings?: readonly PdnFinding[];
  showPdnPins?: boolean;
  activePdnFindingId?: string | null;
  onSelectPdnFinding?: (f: PdnFinding) => void;
  pdnResetKey?: string;
  testcovFindings?: readonly TestcovFinding[];
  showTestcovPins?: boolean;
  activeTestcovFindingId?: string | null;
  onSelectTestcovFinding?: (f: TestcovFinding) => void;
  testcovResetKey?: string;
  redactionEnabled?: boolean;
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
  emcFindings = [],
  showEmcPins = false,
  activeEmcFindingId = null,
  emcRedactionEnabled = false,
  onSelectEmcFinding,
  pdnFindings = [],
  showPdnPins = false,
  activePdnFindingId = null,
  onSelectPdnFinding,
  pdnResetKey = '',
  testcovFindings = [],
  showTestcovPins = false,
  activeTestcovFindingId = null,
  onSelectTestcovFinding,
  testcovResetKey = '',
  redactionEnabled,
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
      {showEmcPins && emcFindings.length > 0 && onSelectEmcFinding && (
        <ErrorBoundary label="EMC overlay pins" variant="overlay" noticeClassName="bottom-60" resetKey={`${emcFindings.length}-${emcFindings[0]?.id ?? ''}`}>
          <Suspense fallback={null}>
            <EmcWidgets findings={emcFindings} visible activeFindingId={activeEmcFindingId} redactionEnabled={emcRedactionEnabled} onSelectFinding={onSelectEmcFinding} />
          </Suspense>
        </ErrorBoundary>
      )}
      {showPdnPins && pdnFindings.length > 0 && onSelectPdnFinding && (
        <ErrorBoundary label="PDN overlay pins" variant="overlay" noticeClassName="bottom-72" resetKey={`${pdnResetKey}-${pdnFindings.length}-${pdnFindings[0]?.id ?? ''}-${pdnFindings[pdnFindings.length - 1]?.id ?? ''}`}>
          <Suspense fallback={null}>
            <PdnWidgets findings={pdnFindings} visible activeFindingId={activePdnFindingId} redactionEnabled={redactionEnabled ?? emcRedactionEnabled} onSelectFinding={onSelectPdnFinding} />
          </Suspense>
        </ErrorBoundary>
      )}
      {showTestcovPins && testcovFindings.length > 0 && onSelectTestcovFinding && (
        <ErrorBoundary label="Test coverage overlay pins" variant="overlay" noticeClassName="bottom-80" resetKey={`${testcovResetKey}-${testcovFindings.length}-${testcovFindings[0]?.id ?? ''}-${testcovFindings[testcovFindings.length - 1]?.id ?? ''}`}>
          <Suspense fallback={null}>
            <TestcovWidgets findings={testcovFindings} visible activeFindingId={activeTestcovFindingId} redactionEnabled={redactionEnabled ?? emcRedactionEnabled} onSelectFinding={onSelectTestcovFinding} />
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
