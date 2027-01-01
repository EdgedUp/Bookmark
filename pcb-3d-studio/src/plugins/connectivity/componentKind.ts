/**
 * Single source of truth for component classification from
 * refDes / partNumber / packageName.
 *
 * Leaf module (no imports) so both connectivity.ts and
 * connectivityPaths.ts can use it without a runtime import cycle:
 * connectivity.ts imports connectivityPaths.ts, so the pathfinder
 * cannot import classification helpers back from connectivity.ts.
 */

export type ComponentKind =
  | 'ic' | 'connector' | 'testpoint' | 'passive' | 'discrete' | 'mechanical' | 'unknown';

function refDesPrefix(refDes: string): string {
  return (/^[A-Za-z]+/.exec(refDes)?.[0] ?? '').toUpperCase();
}

function descriptionHaystack(partNumber: string, packageName: string): string {
  return `${partNumber} ${packageName}`.toLowerCase();
}

export function inferComponentKind(refDes: string, partNumber = '', packageName = ''): ComponentKind {
  const prefix = refDesPrefix(refDes);
  const hay = descriptionHaystack(partNumber, packageName);
  if (prefix === 'TP' || prefix === 'TPT' || /test\s?point/.test(hay)) return 'testpoint';
  // IC/regulator refDes wins over interface keywords in the part
  // description ("U1 USB-C PD controller" is a load, not a connector).
  if (['U', 'IC', 'M', 'VR', 'REG', 'PS'].includes(prefix)) return 'ic';
  if (['J', 'P', 'CN', 'CON', 'X'].includes(prefix) || /connector|header|receptacle|usb|rj45|terminal/.test(hay)) return 'connector';
  if (['R', 'RN', 'C', 'CP', 'CAP', 'BC', 'EC', 'L', 'FB', 'F', 'RV', 'RT'].includes(prefix)) return 'passive';
  if (['D', 'Q', 'LED', 'CR'].includes(prefix)) return 'discrete';
  if (['MH', 'H', 'MP', 'FID', 'SP', 'HW'].includes(prefix) || /mounting|fiducial|standoff|spacer|washer|hardware/.test(hay)) return 'mechanical';
  if (['Y', 'X', 'SW', 'S', 'K', 'T'].includes(prefix)) return 'discrete';
  return 'unknown';
}

/**
 * Capacitor-specific check for DC-path honesty: inferComponentKind
 * only reports 'passive' for C/R/L/F alike, so pathfinding needs this
 * narrower predicate. Shares the prefix/description parsing above so
 * classification cannot drift between the two.
 */
export function isCapacitorComponent(refDes: string, partNumber = '', packageName = ''): boolean {
  const prefix = refDesPrefix(refDes);
  if (['C', 'CP', 'CAP', 'BC', 'EC'].includes(prefix)) return true;
  // Known non-capacitor refDes wins over description keywords:
  // U1 "capacitor charger IC" is a load, not its own decap.
  const hay = descriptionHaystack(partNumber, packageName);
  // Strong capacitor terms override weak prefixes (X1 MLCC), but
  // never IC/resistor/connector/discrete refDes.
  if (/mlcc|tantalum|electrolytic|ceramic cap/.test(hay)
    && !['U', 'IC', 'R', 'RN', 'J', 'CN', 'CON', 'P', 'Q', 'D'].includes(prefix)) {
    return true;
  }
  if (prefix && inferComponentKind(refDes, partNumber, packageName) !== 'unknown') {
    return false;
  }
  return /capacitor|ceramic cap|mlcc|tantalum|electrolytic/.test(
    descriptionHaystack(partNumber, packageName),
  );
}
