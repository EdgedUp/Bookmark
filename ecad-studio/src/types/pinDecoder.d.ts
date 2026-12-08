declare module '*pin-decoder.js' {
  export interface DecodedPinSegment {
    code: string;
    label: string;
    meaning: string;
    tone: string;
  }

  export interface DecodedPinResult {
    input: string;
    kind: string;
    governingSpec: string;
    baseNumber: string;
    segments: DecodedPinSegment[];
    catalogMatch: unknown;
    guideSpecId: string;
    packageModelId: string;
  }

  export interface PinSummaryResult {
    spec: string;
    family: string;
    screening: string;
    summary: string;
    baseNumber: string;
    segments: DecodedPinSegment[];
  }

  const PinDecoder: {
    decodePartOrStandardNumber: (rawInput: string, searchIndex?: unknown[] | null) => DecodedPinResult | null;
    summarizeDecodedPin: (rawInput: string) => PinSummaryResult | null;
    resolveGuideSpecId: (decoded: DecodedPinResult | null) => string;
    resolvePackageModelId: (decoded: DecodedPinResult | null) => string;
  };

  export default PinDecoder;
}
