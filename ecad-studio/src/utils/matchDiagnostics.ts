import type { ExclusionZone, PdfBox, PdfIndexResult } from '../types/ecad';
import { isInExclusionZone } from './pdfIndexer';

export type MissingMatchReason =
  | 'no-pdf'
  | 'raster-only'
  | 'excluded-zone'
  | 'embedded-substring'
  | 'split-span'
  | 'absent-from-vector-text';

export interface MissingRefDesDiagnostic {
  refDes: string;
  docType: 'schematic' | 'pba';
  reason: MissingMatchReason;
  summary: string;
  hints: string[];
  matches: Array<{ page: number; text: string; box: PdfBox; tag: string }>;
}

/**
 * Inspects `index.rawRunsByPage` and `excludeZones` to explain why a BOM RefDes
 * did not match on a Schematic or PBA PDF and provide actionable fixes.
 */
export function diagnoseMissingRefDes(
  refDes: string,
  docType: 'schematic' | 'pba',
  index: PdfIndexResult | null,
  excludeZones: ExclusionZone[]
): MissingRefDesDiagnostic {
  const up = refDes.trim().toUpperCase();
  const label = docType === 'schematic' ? 'Schematic PDF' : 'PBA Drawing PDF';

  if (!index) {
    return {
      refDes: up,
      docType,
      reason: 'no-pdf',
      summary: `${label} is not loaded yet.`,
      hints: [`Load a ${label} to inspect text runs for ${up}.`],
      matches: [],
    };
  }

  if (index.pages.length > 0 && index.rasterPages.length === index.pages.length) {
    return {
      refDes: up,
      docType,
      reason: 'raster-only',
      summary: `${label} appears to be rasterized (scanned image with 0 vector text items).`,
      hints: [
        'Use the "OCR Page" button in the viewer toolbar to extract RefDes labels from scanned sheets.',
        'Or re-export the PDF from your ECAD tool with TrueType / searchable text enabled.',
      ],
      matches: [],
    };
  }

  const rawRunsByPage = index.rawRunsByPage || {};
  const escaped = up.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactTokenRe = new RegExp(`(?<![A-Z0-9_])${escaped}(?![A-Z0-9_])`);

  const excludedHits: Array<{ page: number; text: string; box: PdfBox; tag: string }> = [];
  const blockingZones = new Set<string>();
  const substringHits: Array<{ page: number; text: string; box: PdfBox; tag: string }> = [];
  const splitHits: Array<{ page: number; text: string; box: PdfBox; tag: string }> = [];
  const nearbyPrefixHits: Array<{ page: number; text: string; box: PdfBox; tag: string }> = [];

  const splitParts = /^([A-Z]+)(\d+[A-Z]?)$/.exec(up);
  const prefix = splitParts ? splitParts[1] : '';
  const numPart = splitParts ? splitParts[2] : '';

  for (const [pStr, runs] of Object.entries(rawRunsByPage)) {
    const page = Number(pStr);
    let pageHasPrefixRun = false;
    let pageHasNumRun = false;
    const pageSplitCandidates: Array<{ page: number; text: string; box: PdfBox; tag: string }> = [];

    for (const run of runs) {
      const textUpper = run.text.toUpperCase();

      if (exactTokenRe.test(textUpper)) {
        const hitZone = excludeZones.find((z) => isInExclusionZone(run.box, [z]));
        if (hitZone) {
          blockingZones.add(hitZone.label);
          excludedHits.push({ page, text: run.text, box: run.box, tag: `Masked by ${hitZone.label}` });
          continue;
        }
      }

      if (textUpper.includes(up) && !exactTokenRe.test(textUpper)) {
        substringHits.push({ page, text: run.text, box: run.box, tag: 'Embedded in longer token' });
      }

      if (splitParts) {
        const trimmed = textUpper.trim();
        if (trimmed === prefix) {
          pageHasPrefixRun = true;
          pageSplitCandidates.push({ page, text: run.text, box: run.box, tag: `Split prefix "${prefix}"` });
        } else if (trimmed === numPart) {
          pageHasNumRun = true;
          pageSplitCandidates.push({ page, text: run.text, box: run.box, tag: `Split number "${numPart}"` });
        } else if (
          nearbyPrefixHits.length < 5 &&
          new RegExp(`(?<![A-Z0-9_])${prefix}\\d{1,4}[A-Z]?(?![A-Z0-9_])`).test(textUpper)
        ) {
          nearbyPrefixHits.push({ page, text: run.text, box: run.box, tag: `Same family (${prefix})` });
        }
      }
    }

    if (pageHasPrefixRun && pageHasNumRun) {
      splitHits.push(...pageSplitCandidates.slice(0, 4));
    }
  }

  if (excludedHits.length > 0) {
    const zoneList = Array.from(blockingZones).join(', ');
    return {
      refDes: up,
      docType,
      reason: 'excluded-zone',
      summary: `"${up}" was found in vector text, but it falls inside an exclusion zone (${zoneList}).`,
      hints: [
        'Toggle off the Title Block exclusion (eye-off icon) or clear custom exclusion masks if the drawing extends into that region.',
        'Click a hit below to jump straight to where the masked text was detected.',
      ],
      matches: excludedHits.slice(0, 8),
    };
  }

  if (substringHits.length > 0) {
    return {
      refDes: up,
      docType,
      reason: 'embedded-substring',
      summary: `"${up}" appears embedded inside a longer concatenated token (e.g. underscore/slash-joined label).`,
      hints: [
        'Token boundary protection ignores substrings inside part numbers or net names.',
        'Use the viewer "Find text..." bar (without Exact checked) or inspect the runs below.',
      ],
      matches: substringHits.slice(0, 8),
    };
  }

  if (splitHits.length > 0) {
    return {
      refDes: up,
      docType,
      reason: 'split-span',
      summary: `Separate "${prefix}" and "${numPart}" runs exist on the same page, but were too far apart or rotated to merge.`,
      hints: [
        'Click a split-span hit below to inspect the CAD label spacing/rotation on the drawing.',
        'On PBA drawings, try switching to Find # probe mode if Find Numbers are ballooned.',
      ],
      matches: splitHits.slice(0, 8),
    };
  }

  return {
    refDes: up,
    docType,
    reason: 'absent-from-vector-text',
    summary: `No vector text containing "${up}" was found on any page of the ${label}.`,
    hints: [
      'The label may be stroked as CAD vector outlines (lines/curves instead of searchable text), or omitted/DNP on this drawing.',
      docType === 'pba'
        ? 'Try switching PBA probe mode to "Find #" if the assembly drawing only balloons Item/Find numbers.'
        : 'Verify whether this RefDes is intentionally unplaced or resides on an unexported sheet.',
    ],
    matches: nearbyPrefixHits,
  };
}
