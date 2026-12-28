import type { IpcUnit } from './ipcUnits';

export type StackupSanitizationIssueCode =
  | 'dielectric-function-normalized'
  | 'copper-function-normalized'
  | 'misclassified-dielectric'
  | 'thickness-unit-rescaled'
  | 'copper-thickness-rescaled'
  | 'thickness-proportionally-rescaled'
  | 'missing-dielectric-thickness-filled'
  | 'no-dielectric-layers'
  | 'dielectric-layers-synthesized'
  | 'thick-stackup-warning'
  | 'duplicate-stackup-entries'
  | 'partial-stackup-entries'
  | 'thin-stackup-warning';

export interface StackupSanitizationIssue {
  code: StackupSanitizationIssueCode;
  message: string;
  layerName?: string;
}

export interface StackupDiagnosticLayer {
  index: number;
  layerName: string;
  layerFunction: string;
  finalFunction: string;
  side: string;
  sequence: number | null;
  rawThickness: number | null;
  rawThicknessMm: number | null;
  repairedThicknessMm: number | null;
  materialType: string;
  materialCategory: string;
  specRefs: string[];
  featureCount: number | null;
  duplicateCount: number;
  groupDepth: number;
}

export interface StackupScaleCandidate {
  label: string;
  scale: number;
  totalThicknessMm: number | null;
  medianCopperMm: number | null;
  plausible: boolean;
}

export interface StackupSanitizationSummary {
  repaired: boolean;
  issues: StackupSanitizationIssue[];
  unit: IpcUnit;
  layerCount: number;
  copperLayerCount: number;
  dielectricLayerCount: number;
  stackupEntryCount: number;
  uniqueStackupLayerCount: number;
  duplicateStackupEntryCount: number;
  functionCounts: Record<string, number>;
  overallRawThickness: number | null;
  rawTotalThickness: number | null;
  rawTotalThicknessMm: number | null;
  repairedTotalThicknessMm: number | null;
  overallThicknessMm: number | null;
  rawToOverallRatio: number | null;
  medianCopperRawThickness: number | null;
  medianCopperThicknessMm: number | null;
  medianDielectricThicknessMm: number | null;
  appliedScale: number | null;
  appliedScaleReason: string | null;
  scaleCandidates: StackupScaleCandidate[];
  synthesizedDielectricCount: number;
  synthesizedDielectricThicknessMm: number | null;
  diagnosticLayers: StackupDiagnosticLayer[];
  diagnosticsText: string;
}

export interface StackupSanitizationResult extends StackupSanitizationSummary {
  xml: string;
}

export function summarizeStackupSanitization(
  result: StackupSanitizationResult,
): StackupSanitizationSummary {
  const { xml: _xml, ...summary } = result;
  return summary;
}
