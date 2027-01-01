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
  return `${partNumber} ${packageName}`.toLowerCase().replace(/_+/g, ' ');
}

const CAP_ARRAY_TEXT = /capacitor[\s-]?(array|network)|cap[\s-]?(array|network)|mlcc|tantalum|supercapacitor|\d+\s*x\s*\d+(?:\.\d+)?\s*(?:pf|nf|uf|µf|μf)|\d\s*(?:pf|nf|uf|µf|μf|n|u|µ|μ)\b.*\b(array|network)\b|\b(array|network)\b.*\d\s*(?:pf|nf|uf|µf|μf|n|u|µ|μ)\b/;
/** Array-grade evidence: explicit non-cap nouns (cable, connector,
 *  sensor...) are only overridden by this, not a bare value or
 *  material word ("MLCC connector", "cable assembly 100nF"). */
const CAP_ARRAY_GRADE = /capacitor[\s-]?(array|network)|cap[\s-]?(array|network)|\d+\s*x\s*\d+(?:\.\d+)?\s*(?:pf|nf|uf|µf|μf)|\d\s*(?:pf|nf|uf|µf|μf|n|u|µ|μ)\b.*\b(array|network)\b|\b(array|network)\b.*\d\s*(?:pf|nf|uf|µf|μf|n|u|µ|μ)\b/;
const NON_CAP_TEXT = /connector|cable|thermocouple|header|receptacle|sensor|thermistor|screw|switch|crystal|oscillator/;
/** Strong capacitor evidence beats mount-style words ("capacitor
 *  array, header mount"); a bare connector/cable description with
 *  no strong cap text vetoes weak prefixes. */
const capTextVetoed = (hay0: string, prefix = '') => {
  const hay = hay0.replace(/_+/g, ' ');
  const standaloneCap = /\bcapacitor\b/.test(
    hay.replace(/capacitor([^\w]+\w+){0,2}?[^\w]+(bank|connector|header|cable|sensor|terminal|switch|receptacle|screw|thermistor|thermocouple|crystal|oscillator|socket|plug|jack|port)/g, ''));
  const formEvidence = /supercapacitor|tantalum|electrolytic/.test(hay)
    && !/\b(cables?|connectors?|headers?|sensors?|switch(?:es)?|receptacles?|thermocouples?|thermistors?|crystals?|oscillators?|sockets?|plugs?|jacks?|ports?)\b/.test(hay);
  if (/\b(cables?|connectors?|sensors?|thermistors?|screws?|switch(?:es)?|crystals?|oscillators?|thermocouples?|terminals?|receptacles?|headers?|sockets?|plugs?|jacks?|ports?)\b/.test(hay)
    && !CAP_ARRAY_GRADE.test(hay) && !standaloneCap && !formEvidence) return true;
  return NON_CAP_TEXT.test(hay) && !CAP_ARRAY_TEXT.test(hay)
    && !(prefix === 'CA' && /\d+(?:\.\d+)?\s*(?:pf|nf|uf|µf|μf)\b/.test(hay))
    && !standaloneCap;
};

export function inferComponentKind(refDes: string, partNumber = '', packageName = ''): ComponentKind {
  const prefix = refDesPrefix(refDes);
  const hay = descriptionHaystack(partNumber, packageName);
  // CN capacitor network (value+array text) is passive, not a
  // connector; bare CN stays connector.
  if (['CN', 'CA', 'TC', 'SC'].includes(prefix) && CAP_ARRAY_TEXT.test(hay)
    && !capTextVetoed(hay, prefix)) return 'passive';
  if (['TP', 'TPT'].includes(prefix)
    && !(/header|connector|socket|receptacle/.test(hay)
      && !/test[-\s]?point|testpoint/.test(hay))) return 'testpoint';
  if (['TPAD', 'STP', 'TEST'].includes(prefix)
    && !/connector|header|thermal|shielded|twisted|jack|receptacle|socket|rj45/.test(hay)) {
    return 'testpoint';
  }
  // Description evidence only for weak/unknown refDes: a U/J part
  // mentioning "test point" (mux, JTAG header) is not a test point.
  // Keystone 5015-style formed-loop terminals are test points.
  if (!['U', 'IC', 'M', 'VR', 'REG', 'PS', 'J', 'P', 'CN', 'CON', 'X',
    'R', 'RN', 'C', 'CA', 'CP', 'CAP', 'BC', 'EC', 'TC', 'SC', 'L', 'FB',
    'F', 'RV', 'RT', 'D', 'Q', 'LED', 'CR', 'Y', 'SW', 'S', 'K', 'T',
    'MH', 'H', 'MP', 'FID', 'SP', 'HW', 'ANT', 'BT', 'TR', 'A'].includes(prefix)
    && !/connector|socket|header|receptacle/.test(hay)
    && (/test[-\s]?point/.test(hay) || /\b5015\b/.test(hay))) {
    return 'testpoint';
  }
  // IC/regulator refDes wins over interface keywords in the part
  // description ("U1 USB-C PD controller" is a load, not a connector).
  if (['U', 'IC', 'M', 'VR', 'REG', 'PS'].includes(prefix)) return 'ic';
  if (['J', 'P', 'CN', 'CON', 'X'].includes(prefix) || /connector|header|receptacle|usb|rj45|terminal/.test(hay)) return 'connector';
  if (['R', 'RN', 'C', 'CA', 'CP', 'CAP', 'BC', 'EC', 'TC', 'SC', 'L', 'FB', 'F', 'RV', 'RT'].includes(prefix)) return 'passive';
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
  const hay0 = descriptionHaystack(partNumber, packageName);
  // Explicit non-capacitor description vetoes weak prefixes
  // (CA1 cable assembly, TC1 thermocouple, CN1 connector...).
  if (!['C', 'CP', 'CAP', 'BC', 'EC'].includes(prefix)
    && capTextVetoed(hay0, prefix)) return false;
  if (['C', 'CA', 'CP', 'CAP', 'BC', 'EC', 'TC', 'SC'].includes(prefix)) return true;
  // CN is a capacitor network only when the part text says so
  // (including value+array, e.g. "4x100nF array"); bare CN is a
  // common connector refDes.
  if (prefix === 'CN' && (CAP_ARRAY_TEXT.test(hay0) || /\bcapacitor\b/.test(hay0))) return true;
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
