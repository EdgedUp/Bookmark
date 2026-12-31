import type {
  IpcComponentPlacement,
  IpcPackageDefinition,
  IpcPadFeature,
} from '../../core/ipcGeometryParser';

export type PackageFamily =
  | 'chip'
  | 'polarized-chip'
  | 'soic'
  | 'flatpack'
  | 'ceramic-flatpack'
  | 'qfp'
  | 'ceramic-qfp'
  | 'qfn'
  | 'lga'
  | 'cga'
  | 'bga'
  | 'sot'
  | 'electrolytic'
  | 'dip'
  | 'ceramic-dip'
  | 'plcc'
  | 'lcc'
  | 'ceramic-discrete'
  | 'header'
  | 'thermistor'
  | 'testpoint'
  | 'testpoint-loop'
  | 'generic';

export type PassiveKind = 'mlcc' | 'chip-resistor' | 'tantalum' | 'inductor' | 'diode' | 'melf' | 'thermistor';

export type PackageMaterial =
  | 'plastic'
  | 'ceramic'
  | 'metal-lid'
  | 'tantalum'
  | 'electrolytic'
  | 'unknown';

export type LeadForm =
  | 'chip-termination'
  | 'gull-wing'
  | 'flat'
  | 'j-lead'
  | 'castellated'
  | 'formed-flat'
  | 'no-lead'
  | 'land'
  | 'column'
  | 'ball'
  | 'none'
  | 'through-hole'
  | 'unknown';

export interface PackagePinPosition {
  number: string;
  xMm: number;
  yMm: number;
  widthMm?: number;
  heightMm?: number;
}

export type FieldProvenance = 'parsed' | 'standard' | 'inferred' | 'override' | 'conflict';
export interface PackageFieldProvenance {
  body: FieldProvenance; height: FieldProvenance; material: FieldProvenance;
  pitch: FieldProvenance; pinOne: FieldProvenance;
}
export interface PackageSpec {
  family: PackageFamily;
  code: string;
  subtype?: string;
  passiveKind?: PassiveKind;
  canonicalDesignation?: string;
  construction?: string;
  material: PackageMaterial;
  leadForm: LeadForm;
  bodyXmm: number;
  bodyYmm: number;
  bodyZmm: number;
  pinCount: number;
  pitchMm: number;
  leadSpanXmm?: number;
  leadSpanYmm?: number;
  leadLengthMm?: number;
  unformedLeadLengthMm?: number;
  leadWidthMm?: number;
  leadThicknessMm?: number;
  columnHeightMm?: number;
  columnDiameterMm?: number;
  dimensionSource?: string;
  /** Typed provenance derived once from dimensionSource; control flow
   *  keys off this, not evidence/dimensionSource strings. */
  dimensionProvenance?: 'parsed' | 'standard' | 'inferred' | 'ipc' | 'placeholder';
  estimatedBody?: boolean;
  explicitHeaderPitch?: boolean;
  exposedPadXmm?: number;
  exposedPadYmm?: number;
  polarized?: boolean;
  pinPositions?: PackagePinPosition[];
  /** Exposed/thermal pads filtered out of pinPositions, same centered frame. */
  thermalPads?: PackagePinPosition[];
  /** Largest IPC <Package><Outline> ring, centered in the pinPositions frame.
   * May be a courtyard; geometry builders sanity-check vs body dims. */
  outlinePolygonMm?: Array<{ x: number; y: number }>;
  outlineSource?: 'package-outline' | 'assembly-outline';
  originOffsetMm?: { x: number; y: number };
  /** Left, right, bottom, top counts in package-local coordinates. */
  pinSides?: [number, number, number, number];
  /** Pin-1 direction normalized to -1..1 across the lead span (NOT mm).
   * Exact mm comes from the pin-1/A1 entry in pinPositions. */
  pinOne?: { x: number; y: number };
  /** Exact pin-1/A1 coordinate in centered pin frame, mm. */
  pinOneMm?: { x: number; y: number; number?: string };
  pitchConfidence?: number;
  fieldProvenance?: PackageFieldProvenance;
  /** User-assigned override inverting cathode band / pin-1 marker orientation. */
  polarityFlipped?: boolean;
  rows?: number;
  cols?: number;
  confidence: number;
  confidenceLabel: 'high' | 'medium' | 'low';
  evidence: string[];
  packageDecode?: string;
  partNumberDecode?: string;
  verificationEvidence?: string[];
  source: 'parsed-name' | 'ipc-geometry' | 'standard-table' | 'generic-fallback';
}

export interface PackageResolveInput {
  packageName: string;
  partName?: string;
  refDes?: string;
  pinCount?: number;
  mount?: string;
  attributes?: Readonly<Record<string, string>>;
  packageDefinition?: IpcPackageDefinition | null;
  componentHeightMm?: number | null;
  placement?: IpcComponentPlacement | null;
  pads?: readonly IpcPadFeature[];
  placeholderMm?: { x: number; y: number; z?: number; rotationDeg?: number } | null;
}
