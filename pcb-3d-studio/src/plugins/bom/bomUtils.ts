/**
 * Pure BOM RefDes range expansion helper (kept separate from `bomExtractor.ts`
 * so `teamcenterBom.ts` does not pull `read-excel-file` into the initial chunk).
 */
export function expandRefDesList(raw: string): string[] {
  const out: string[] = [];
  const tokens = String(raw || '')
    .replace(/\s*[-–]\s*/g, '-')
    .split(/[,;\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  for (const token of tokens) {
    const rangeMatch = /^([A-Za-z_]+)(\d+)\s*[-–]\s*(?:([A-Za-z_]+))?(\d+)$/.exec(token);
    if (rangeMatch) {
      const prefix = rangeMatch[1];
      const prefixEnd = rangeMatch[3];
      const start = Number(rangeMatch[2]);
      const end = Number(rangeMatch[4]);
      if (
        (!prefixEnd || prefixEnd.toUpperCase() === prefix.toUpperCase()) &&
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        end >= start &&
        end - start <= 500
      ) {
        const pad = rangeMatch[2].length;
        for (let n = start; n <= end; n++) {
          const numStr = rangeMatch[2].startsWith('0') ? String(n).padStart(pad, '0') : String(n);
          out.push(`${prefix}${numStr}`);
        }
        continue;
      }
    }
    out.push(token);
  }
  return out;
}

/**
 * Shared populate/DNP predicate (Presentation extremes + Bulk DNP
 * hide). Word-boundary anchored so "NOTES…"/"NORMAL" stay populated
 * while "DNP", "NO-POP", "NOT POPULATED", "DO NOT POPULATE" do not.
 */
const DNP_POPULATE_RE =
  /^\s*(?:DNP|DNF|UNPOPULATED|NOT\s+POPULATED|DO\s+NOT\s+POPULATE|NO[-\s]?POP(?:ULATE)?|NO)(?=$|[^A-Z0-9])/i;

export function isPopulatedValue(populate: string | null | undefined): boolean {
  return !DNP_POPULATE_RE.test(populate ?? '');
}

/* ------------------------------------------------------------------ */
/* Display-only BOM formatters (Batch 2A).                             */
/*                                                                     */
/* KiCad/ECAD exports stuff library paths into part/package fields,   */
/* e.g. `Resistor_SMD:R_0402_1005Metric_5.1k` or the underscore-      */
/* joined `Package_TO_SOT_SMD_SOT-23-6_USBLC6-2SC6`. These helpers    */
/* derive a scannable display string ONLY: callers must never write   */
/* the result back into row.partNumber / row.packageName, and         */
/* search, sort, export and Teamcenter compare keep using the raw     */
/* values (the raw string rides in the cell title tooltip).           */
/* Conservative by design: a real MPN that merely contains ':' or     */
/* '_' (e.g. `ABC:123-456`, `LM317_T`, `TE_1-234567-8`) is returned  */
/* untouched unless a known library/footprint pattern is present.    */
/* ------------------------------------------------------------------ */

/** KiCad library names (colon form) whose prefix is safe to strip. */
const KNOWN_LIBRARY_PREFIX =
  /^(?:Resistor|Capacitor|Inductor|Diode|LED|Fuse|Crystal|Device|Package|Connector|Button_Switch|Switch|Sensor|Transistor|Amplifier|Logic|Memory|MCU|Interface|Power|Regulator|Mechanical|MountingHole|TestPoint|Jumper|Relay|Transformer|Varistor|Thermistor|Opto|Display|Audio|RF|Battery|Converter|Driver|Timer|Comparator|Reference|Analog|Digital|Simulation|power|Graphic|KiCad|Altium|ECAD|Library)(?:_[A-Za-z0-9]+)*$/;

/** Underscore-joined library prefixes seen in IPC-2581 part fields. */
const UNDERSCORE_LIBRARY_PREFIXES = [
  'Package_TO_SOT_SMD', 'Package_TO_SOT_THT', 'Package_SO', 'Package_DIP',
  'Package_BGA', 'Package_QFP', 'Package_QFN_DFN', 'Package_LGA',
  'Package_SON', 'Package_DFN_QFN', 'Resistor_SMD', 'Resistor_THT',
  'Capacitor_SMD', 'Capacitor_THT', 'Inductor_SMD', 'Inductor_THT',
  'Diode_SMD', 'Diode_THT', 'LED_SMD', 'LED_THT', 'Connector_USB',
  'Connector_PinHeader', 'Connector_PinSocket', 'Connector_BarrelJack',
  'Button_Switch_SMD', 'Button_Switch_THT', 'Switch_SMD', 'Fuse_SMD',
  'Crystal_SMD', 'Sensor_', 'Transistor_SMD', 'Transistor_THT',
] as const;

const CHIP_SIZE_CODE = /(?:^|_)(?:01005|0201|0402|0603|0805|1206|1210|1808|1812|2010|2512)(?:_|$)/;
const KNOWN_PACKAGE_TOKEN =
  /^(?:SOT-?\d+(?:-\d+)?|SOIC-?\d+|SO-?\d+|TSSOP-?\d+|SSOP-?\d+|MSOP-?\d+|QFN-?\d+|DFN-?\d+|QFP-?\d+|LQFP-?\d+|TQFP-?\d+|BGA-?\d+|LGA-?\d+|DIP-?\d+|SOP-?\d+|PLCC-?\d+|TO-?\d+(?:-\d+)?|DPAK|D2PAK|SOD-?\d+|SC-?\d+|WSON-?\d+|UDFN-?\d+|VSON-?\d+)$/i;
const VALUE_TAIL =
  /^\d+(?:\.\d+)?\s?(?:k|M|R|pF|nF|uF|µF|mF|pH|nH|uH|µH|mH|H|mA|A|mV|V|ohm|Ω|%|ppm)?$/i;

function stripLibraryPrefix(raw: string): string {
  const s = raw.trim();
  const colon = s.indexOf(':');
  if (colon > 0) {
    const left = s.slice(0, colon);
    const right = s.slice(colon + 1).trim();
    // Only strip a recognised library path; an MPN colon stays.
    if (right && KNOWN_LIBRARY_PREFIX.test(left)) return right;
    return s;
  }
  for (const prefix of UNDERSCORE_LIBRARY_PREFIXES) {
    if (s.startsWith(`${prefix}_`) && s.length > prefix.length + 1) {
      return s.slice(prefix.length + 1);
    }
  }
  // Fuse_Fuse_0402... / LED_LED_0402... doubled category word.
  const doubled = /^([A-Za-z]+)_\1_(.+)$/.exec(s);
  if (doubled && /^(?:Fuse|LED|Diode|Resistor|Capacitor|Inductor|Crystal|Switch)$/i.test(doubled[1])) {
    return `${doubled[1]}_${doubled[2]}`;
  }
  return s;
}

/**
 * Scannable part display: `Resistor_SMD:R_0402_1005Metric_5.1k` -> `5.1k`,
 * `Package_TO_SOT_SMD_SOT-23-6_USBLC6-2SC6` -> `USBLC6-2SC6`.
 * Anything not matching a known library/footprint pattern is returned
 * byte-for-byte (trimmed only).
 */
export function formatBomDisplayPart(raw: string | null | undefined): string {
  const original = String(raw ?? '').trim();
  if (!original) return '';
  const s = stripLibraryPrefix(original);
  if (!s.includes('_')) return s;
  const typeC = s.split('_').find((seg) => /^TYPE-C/i.test(seg));
  if (typeC && /USB|Connector/i.test(original)) return typeC;
  const segments = s.split('_').filter((seg) => seg !== '');
  if (segments.length < 2) return s;
  const tail = segments[segments.length - 1];
  const head = segments.slice(0, -1).join('_');
  const footprintish =
    CHIP_SIZE_CODE.test(`_${head}_`) ||
    /Metric/i.test(head) ||
    KNOWN_PACKAGE_TOKEN.test(segments[0]) ||
    /^(?:R|C|L|D|LED|Fuse)_\d{4}/.test(s) ||
    /SolderJumper/i.test(head);
  if (footprintish && tail !== '~' && tail.length >= 1) {
    // Value tail (5.1k, 100nF, 500mA) after any footprint pattern.
    if (VALUE_TAIL.test(tail)) return tail;
    // Descriptive/MPN tail (USBLC6-2SC6, PWR/USR LED) only after a
    // strong footprint marker — a bare chip code (X7R_0603_CUSTOM)
    // is not enough, that may be a real MPN.
    const strongFootprint =
      /Metric/i.test(head) ||
      /SolderJumper/i.test(head) ||
      KNOWN_PACKAGE_TOKEN.test(segments[0]) ||
      /^(?:R|C|L|D|LED|Fuse)_\d{4}/.test(s);
    if (strongFootprint && /[A-Za-z]/.test(tail)) return tail;
  }
  // Known package token + MPN tail, e.g. SOT-23-6_USBLC6-2SC6 even
  // when the head check above already covered it; keep underscores
  // inside a multi-segment MPN tail.
  if (KNOWN_PACKAGE_TOKEN.test(segments[0])) {
    if (tail === '~') return segments[0];
    if (segments.length > 2) {
      const rest = segments.slice(1).join('_');
      if (!rest.includes('~') && !/\d+(?:\.\d+)?x\d/i.test(rest)
        && /[A-Za-z0-9]/.test(rest)) return rest;
    }
  }
  return s;
}

/**
 * Scannable package/footprint display:
 * `Package_TO_SOT_SMD:SOT-23-6` -> `SOT-23-6`,
 * `R_0402_1005Metric_5` -> `R_0402`, `SOT-23-6_4` -> `SOT-23-6`.
 * Unknown names (incl. MPN-like `ABC_DEF_123`) pass through.
 */
export function formatBomDisplayPackage(raw: string | null | undefined): string {
  const original = String(raw ?? '').trim();
  if (!original) return '';
  let s = stripLibraryPrefix(original);
  // Drop the metric-size segment: R_0402_1005Metric -> R_0402.
  s = s.replace(/_\d{3,4}Metric(?=_|$)/i, '');
  const segments = s.split('_').filter((seg) => seg !== '');
  if (segments.length >= 2) {
    const last = segments[segments.length - 1];
    const head = segments.slice(0, -1).join('_');
    // Trailing instance index KiCad appends (_5, _8, _10) after a
    // recognised footprint; never strip from an unknown name.
    if (/^\d{1,2}$/.test(last) && (
      CHIP_SIZE_CODE.test(`_${head}_`) ||
      KNOWN_PACKAGE_TOKEN.test(segments[0]) ||
      /^(?:USB|SW|Fuse|LED|D|R|C|L|SolderJumper)/i.test(head) ||
      /Metric|Receptacle|PinHeader|PinSocket/i.test(head)
    )) {
      s = head;
    }
  }
  const parts = s.split('_').filter((seg) => seg !== '');
  // TSSOP-20_4.4x6.5mm_P0.65mm -> TSSOP-20 (dims stay in tooltip).
  if (parts.length > 1 && KNOWN_PACKAGE_TOKEN.test(parts[0])) {
    return parts[0];
  }
  // USB_C_Receptacle_HRO_TYPE-C-31-M-12 -> USB-C receptacle family is
  // clearer as the connector type token when present.
  const typeC = parts.find((p) => /^TYPE-C/i.test(p));
  if (typeC && /USB/i.test(s)) return typeC;
  return s;
}
