import PinDecoder from '../../../DLA MilSpec Finder_files/pin-decoder.js';

export interface MilSpecDecode {
  spec: string;
  family: string;
  screening: string;
  summary: string;
}

export function decodeMilSpecPartNumber(rawPn: string): MilSpecDecode | null {
  const res = PinDecoder.summarizeDecodedPin(rawPn);
  if (!res) return null;
  return {
    spec: res.spec,
    family: res.family,
    screening: res.screening,
    summary: res.summary,
  };
}
