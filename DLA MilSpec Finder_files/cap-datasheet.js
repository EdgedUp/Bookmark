(function (root) {
  'use strict';

  var CAP_SPECS = {
    '32535': {
      id: '32535',
      name: 'MIL-PRF-32535',
      shortLabel: '32535 BME MLCC',
      technology: 'Base Metal Electrode (BME) Ni/Cu MLCC',
      badgeClass: 'capm-spec-32535',
      dielectrics: [
        { code: 'E1', label: 'E1 (BP / C0G · ±30 ppm/°C)', short: 'E1 (C0G)', family: 'C0G' },
        { code: 'E2', label: 'E2 (X7R · ±15% 0V)', short: 'E2 (X7R)', family: 'X7R' }
      ],
      voltCodes: { 4: 'V', 6.3: 'W', 10: 'X', 16: 'Y', 25: 'Z', 50: 'A', 100: 'B', 200: 'C' },
      tolerances: [
        { code: 'B', label: 'B (±0.1 pF · <10 pF C0G)' },
        { code: 'C', label: 'C (±0.25 pF · <10 pF C0G)' },
        { code: 'D', label: 'D (±0.5 pF · <10 pF C0G)' },
        { code: 'F', label: 'F (±1% · C0G)' },
        { code: 'G', label: 'G (±2% · C0G)' },
        { code: 'J', label: 'J (±5%)' },
        { code: 'K', label: 'K (±10%)' },
        { code: 'M', label: 'M (±20% · X7R)' }
      ],
      terminations: [
        { code: 'R', label: 'R — Flexible Termination + Sn/Pb Plated (Flexiterm® / KEMET Flex)' },
        { code: 'V', label: 'V — Flexible Termination + Ni/Au Plated (KEMET · N/A 0402)' },
        { code: 'Z', label: 'Z — Standard Rigid Sn/Pb Plated (KEMET · N/A 1812/100V)' },
        { code: 'D', label: 'D — Sn/Pb Solder Dipped (KEMET · N/A 0402/0603/1812/100V)' },
        { code: 'G', label: 'G — Nickel Gold-Plated (RoHS · KEMET · N/A 1812/100V)' }
      ],
      levels: [
        { code: 'M', label: 'M — Standard Reliability (100% Burn-In, Grp B/C Periodic)' },
        { code: 'T', label: 'T — Space / High-Rel (100% SAM ≥0805, Thermal Shock, DPA)' }
      ]
    },
    '55681': {
      id: '55681',
      name: 'MIL-PRF-55681',
      shortLabel: '55681 PME CDR',
      technology: 'Precious Metal Electrode (PME) Pd/Ag MLCC',
      badgeClass: 'capm-spec-55681',
      dielectrics: [
        { code: 'BP', label: 'BP (C0G · ±30 ppm/°C)', short: 'BP (C0G)', family: 'C0G' },
        { code: 'BX', label: 'BX (±15% 0V, +15/−25% @ Vr)', short: 'BX (X7R/VTC)', family: 'X7R' }
      ],
      voltCodes: { 16: 'Y', 25: 'Z', 50: 'A', 100: 'B', 200: 'C' },
      tolerances: [
        { code: 'J', label: 'J (±5%)' },
        { code: 'K', label: 'K (±10%)' },
        { code: 'M', label: 'M (±20%)' }
      ],
      terminations: [
        { code: 'Z', label: 'Z — Base Metal + Barrier + SnPb Tinned (≥4% Pb)' },
        { code: 'S', label: 'S — Solder Coated (≥4% Pb)' },
        { code: 'U', label: 'U — Barrier + Solder Coated (≥4% Pb)' },
        { code: 'W', label: 'W — Barrier + SnPb Plated' },
        { code: 'M', label: 'M — Palladium-Silver (Pd/Ag)' }
      ],
      levels: [
        { code: 'M', label: 'M — 1.0% / 1,000 hr (ER Level M)' },
        { code: 'P', label: 'P — 0.1% / 1,000 hr (ER Level P)' },
        { code: 'R', label: 'R — 0.01% / 1,000 hr (ER Level R)' },
        { code: 'S', label: 'S — 0.001% / 1,000 hr (ER Level S)' }
      ]
    },
    '55365': {
      id: '55365',
      name: 'MIL-PRF-55365',
      shortLabel: '55365 Ta CWR',
      technology: 'Solid MnO₂ Electrolyte Tantalum Chip (CWR29 / CWR11)',
      badgeClass: 'capm-spec-55365',
      dielectrics: [
        { code: 'TA', label: 'TA (Solid MnO₂ Tantalum)', short: 'TA (MnO₂)', family: 'TA' }
      ],
      voltCodes: { 4: 'C', 6: 'D', 10: 'F', 15: 'H', 20: 'J', 25: 'K', 35: 'M', 50: 'N' },
      tolerances: [
        { code: 'J', label: 'J (±5%)' },
        { code: 'K', label: 'K (±10%)' },
        { code: 'M', label: 'M (±20%)' }
      ],
      terminations: [
        { code: 'H', label: 'H — Solder Plated (SnPb)' },
        { code: 'K', label: 'K — Fused Solder Plated' },
        { code: 'C', label: 'C — Hot Solder Dipped' },
        { code: 'B', label: 'B — Gold Plated (Epoxy / Wire-Bond)' }
      ],
      levels: [
        { code: 'T', label: 'T — Space Grade (0.001%/1kh Weibull + High-Rel)' },
        { code: 'D', label: 'D — 0.001% / 1,000 hr Weibull' },
        { code: 'C', label: 'C — 0.01% / 1,000 hr Weibull' },
        { code: 'B', label: 'B — 0.1% / 1,000 hr Weibull' },
        { code: 'S', label: 'S — 0.001% / 1,000 hr Exponential' },
        { code: 'R', label: 'R — 0.01% / 1,000 hr Exponential' },
        { code: 'P', label: 'P — 0.1% / 1,000 hr Exponential' },
        { code: 'M', label: 'M — 1.0% / 1,000 hr Exponential' }
      ],
      surges: [
        { code: 'A', label: 'A — 10 Cycles @ +25 °C' },
        { code: 'B', label: 'B — 10 Cycles @ −55 °C & +85 °C' },
        { code: 'C', label: 'C — 10 Cycles @ −55 °C & +85 °C (Before Weibull)' }
      ]
    },
    'S311P829': {
      id: 'S311P829',
      name: 'NASA S-311-P-829',
      shortLabel: 'S311P829 PME',
      technology: 'NASA GSFC S-311-P-829 Rev K Extended-Range PME MLCC (Presidio QPLD)',
      badgeClass: 'capm-spec-s311p829',
      sizeCodes: { '0402': 'A', '0603': 'D', '0805': 'E', '1206': 'F', '1812': 'R' },
      dielectrics: [
        { code: 'N', label: 'N (NPO / C0G · 0 ±30 ppm/°C)', short: 'N (NPO)', family: 'C0G' },
        { code: 'X', label: 'X (X7R · ±15% −55 to +125 °C)', short: 'X (X7R)', family: 'X7R' }
      ],
      voltCodes: { 5: '4', 6.3: '7', 10: '5', 16: '6', 25: '1', 50: '2', 100: '3' },
      tolerances: [
        { code: 'A', label: 'A (±0.05 pF · NPO ≤6.2 pF)' },
        { code: 'B', label: 'B (±0.10 pF · NPO <10 pF)' },
        { code: 'C', label: 'C (±0.25 pF · NPO <10 pF)' },
        { code: 'D', label: 'D (±0.50 pF · NPO <10 pF)' },
        { code: 'F', label: 'F (±1% · NPO)' },
        { code: 'G', label: 'G (±2% · NPO)' },
        { code: 'J', label: 'J (±5% · NPO)' },
        { code: 'K', label: 'K (±10%)' },
        { code: 'L', label: 'L (+20% / −10%)' }
      ],
      terminations: [
        { code: 'N', label: 'N — Ni-Sn/Pb Plated (≥4% Pb, Solder Attach)' },
        { code: 'P', label: 'P — PdAg Alloy (Conductive Epoxy Only)' },
        { code: 'G', label: 'G — Ag-Ni-Au Plated (Wire Bond / Au)' },
        { code: 'H', label: 'H — Thick Film Gold (Conductive Epoxy / Wire Bond)' }
      ],
      levels: [
        { code: '1', label: '1 — 7" Tape & Reel, Unmarked (100% CSAM)' },
        { code: '2', label: '2 — 7" Tape & Reel, Marked (≥0805 Only · 100% CSAM)' },
        { code: '3', label: '3 — Waffle Pack, Unmarked (100% CSAM)' },
        { code: '4', label: '4 — Waffle Pack, Marked (≥0805 Only · 100% CSAM)' }
      ]
    }
  };

  var SPEC_ORDER = ['32535', '55681', 'S311P829', '55365'];

  var CAP_VENDORS = {
    kemet: {
      id: 'kemet',
      code: 'K',
      name: 'KEMET (YAGEO)',
      cage: '31433',
      series32535: 'C1096 (X7R 4–100V) / C1095 (C0G/BP 4–200V)',
      series55681: 'CDR Series (PME)',
      series55365: 'T429 (CWR29) / T492 (CWR11)',
      strength: 'Broadest 32535 C0G/BP coverage (0402–2220 up to 180 nF & 200V) + 4V/6.3V/10V low-rail X7R up to 10 µF (4–6.3V) & full termination matrix (D/G/R/V/Z).'
    },
    avx: {
      id: 'avx',
      code: 'A',
      name: 'KYOCERA AVX',
      cage: '04222',
      series32535: 'TDS-ESA-0001 (X7R 16–100V) / TDS-ESA-0007 (NP0)',
      series55681: 'CDR Series (PME)',
      series55365: 'TAZ (CWR29) / TBJ (CWR11)',
      strength: 'Highest 32535 X7R QPL CV density at 16–100V (2220 up to 22 µF @ 16/25V, 10 µF @ 50V, 4.7 µF @ 100V) with Flexiterm® (R) standard; 4–100V NP0 (0402–1210).'
    },
    vishay: {
      id: 'vishay',
      code: 'V',
      name: 'Vishay (Vitramon / Sprague)',
      cage: '95275 / 56289',
      series32535: 'Not QPL-listed on MIL-PRF-32535 (PME & Ta only)',
      series55681: 'VJ-CDR Series (Vitramon PME)',
      series55365: 'TANTAMOUNT™ CWR06 / CWR11 / CWR16 / CWR26 (Not QPL on CWR29 /11)',
      seriesS311P829: 'Not QPLD-listed on NASA S-311-P-829',
      strength: 'Core DLA QPL leader on MIL-PRF-55681 PME ceramic (CDR31–CDR35), MIL-PRF-123 space ceramic, and MIL-PRF-55365 TANTAMOUNT™ CWR06/CWR11/CWR16/CWR26 solid tantalum (not QPL on 32535 BME or CWR29 /11).'
    },
    presidio: {
      id: 'presidio',
      code: 'P',
      name: 'Presidio Components',
      cage: '60212',
      series32535: 'QPL-listed on 32535 / MIL-PRF-123 PME',
      series55681: 'QPL PME CDR / MIL-PRF-123',
      series55365: 'Ceramic only (N/A on MIL-PRF-55365 Ta)',
      seriesS311P829: 'SR Series (NASA GSFC S-311-P-829 Rev K QPLD · PME)',
      strength: 'NASA GSFC S-311-P-829 Rev K QPLD extended-range PME space MLCC leader (100% CSAM, ≥0.25 mil X7R/NPO down to 10V 0402–1812, SnPb/PdAg/Au).'
    }
  };

  var VENDOR_ORDER = ['kemet', 'avx', 'vishay', 'presidio'];

  var CAP_CASE_COLUMNS = [
    { id: '0402', label: '0402', family: 'mlcc', mm: '1.0 × 0.5 × 0.5 mm', volMm3: 0.25, slash32535: '02', s311Code: 'A', cdr: null, cwr: null, cwrEquivCases: [], cwrLabel: '—', voltages: [4, 6.3, 10, 16, 25, 50, 100] },
    { id: '0603', label: '0603', family: 'mlcc', mm: '1.6 × 0.8 × 0.8 mm', volMm3: 1.02, slash32535: '03', s311Code: 'D', cdr: null, cwr: null, cwrEquivCases: [], cwrLabel: '—', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '0805', label: '0805', family: 'mlcc', mm: '2.0 × 1.25 × 1.25 mm', volMm3: 3.13, slash32535: '04', s311Code: 'E', cdr: 'CDR31', cwr: null, cwrEquivCases: ['CWR-A'], cwrLabel: 'CWR29 A', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '1206', label: '1206', family: 'mlcc', mm: '3.2 × 1.6 × 1.6 mm', volMm3: 8.19, slash32535: '05', s311Code: 'F', cdr: 'CDR32', cwr: null, cwrEquivCases: ['CWR-B', 'CWR-C'], cwrLabel: 'CWR29 B/C', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '1210', label: '1210', family: 'mlcc', mm: '3.2 × 2.5 × 2.5 mm', volMm3: 20.0, slash32535: '06', s311Code: null, cdr: 'CDR33', cwr: null, cwrEquivCases: ['CWR-D', 'CWR-E'], cwrLabel: 'CWR29 D/E', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '1812', label: '1812', family: 'mlcc', mm: '4.5 × 3.2 × 2.8 mm', volMm3: 40.3, slash32535: '07', s311Code: 'R', cdr: 'CDR34', cwr: null, cwrEquivCases: ['CWR-F', 'CWR-G'], cwrLabel: 'CWR29 F/G', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '2220', label: '2220', family: 'mlcc', mm: '5.7 × 5.0 × 2.8 mm', volMm3: 79.8, slash32535: '08', s311Code: null, cdr: 'CDR35', cdrNote: 'CDR35 (1825)', cwr: null, cwrEquivCases: ['CWR-H', 'CWR-X'], cwrLabel: 'CWR29 H/X', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: 'CWR-A', label: 'CWR A', family: 'cwr29', mm: '2.54 × 1.27 × 1.27 mm', volMm3: 4.10, slash32535: null, cdr: null, cwr: 'A', cwrLabel: 'Case A (1005 Low-Prof)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] },
    { id: 'CWR-B', label: 'CWR B', family: 'cwr29', mm: '3.81 × 1.27 × 1.27 mm', volMm3: 6.14, slash32535: null, cdr: null, cwr: 'B', cwrLabel: 'Case B (1505 Low-Prof)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] },
    { id: 'CWR-C', label: 'CWR C', family: 'cwr29', mm: '5.08 × 1.27 × 1.27 mm', volMm3: 8.19, slash32535: null, cdr: null, cwr: 'C', cwrLabel: 'Case C (2005 Low-Prof)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] },
    { id: 'CWR-D', label: 'CWR D', family: 'cwr29', mm: '3.81 × 2.54 × 1.27 mm', volMm3: 12.29, slash32535: null, cdr: null, cwr: 'D', cwrLabel: 'Case D (1510 Low-Prof)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] },
    { id: 'CWR-E', label: 'CWR E', family: 'cwr29', mm: '5.08 × 2.54 × 1.27 mm', volMm3: 16.39, slash32535: null, cdr: null, cwr: 'E', cwrLabel: 'Case E (2010 Low-Prof)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] },
    { id: 'CWR-F', label: 'CWR F', family: 'cwr29', mm: '5.59 × 3.43 × 1.78 mm', volMm3: 34.13, slash32535: null, cdr: null, cwr: 'F', cwrLabel: 'Case F (2214 Std)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] },
    { id: 'CWR-G', label: 'CWR G', family: 'cwr29', mm: '6.73 × 2.79 × 2.79 mm', volMm3: 52.39, slash32535: null, cdr: null, cwr: 'G', cwrLabel: 'Case G (2711 High-CV)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] },
    { id: 'CWR-H', label: 'CWR H', family: 'cwr29', mm: '7.24 × 3.81 × 2.79 mm', volMm3: 76.96, slash32535: null, cdr: null, cwr: 'H', cwrLabel: 'Case H (2915 High-CV)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] },
    { id: 'CWR-X', label: 'CWR X', family: 'cwr29', mm: '6.93 × 5.41 × 2.74 mm', volMm3: 102.73, slash32535: null, cdr: null, cwr: 'X', cwrLabel: 'Case X (2721 Extended)', voltages: [4, 6, 10, 15, 20, 25, 35, 50] }
  ];

  function getOrderedCaseColumns(orderMode) {
    if (orderMode === 'grouped') return CAP_CASE_COLUMNS.slice();
    return CAP_CASE_COLUMNS
      .map(function (c, idx) { return { col: c, idx: idx }; })
      .sort(function (a, b) {
        var diff = (a.col.volMm3 || 0) - (b.col.volMm3 || 0);
        if (Math.abs(diff) > 1e-6) return diff;
        if (a.col.family !== b.col.family) return a.col.family === 'mlcc' ? -1 : 1;
        return a.idx - b.idx;
      })
      .map(function (entry) { return entry.col; });
  }

  // Canonical full E12 + MIL-PRF-32535 datasheet capacitance ladder (pF) from 1 pF to 330 uF
  var CAP_VALUES_PF = [
    1, 1.5, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2,
    10, 12, 15, 18, 20, 22, 27, 33, 39, 47, 56, 68, 82,
    100, 120, 150, 180, 220, 270, 330, 390, 470, 560, 680, 820,
    1000, 1200, 1500, 1800, 2000, 2200, 2700, 3300, 3900, 4700, 5600, 6200, 6800, 8200,
    10000, 12000, 15000, 18000, 22000, 27000, 33000, 39000, 47000, 51000, 56000, 68000, 82000,
    100000, 120000, 150000, 180000, 220000, 270000, 330000, 390000, 470000, 560000, 680000, 820000,
    1000000, 1200000, 1500000, 1800000, 2200000, 2700000, 3300000, 3900000, 4700000, 5600000, 6800000, 8200000,
    10000000, 12000000, 15000000, 18000000, 22000000, 27000000, 33000000, 47000000, 68000000,
    100000000, 150000000, 220000000, 330000000
  ];

  // Vendor QPL range builder: supports [min, max], scalar max, or { min, max, exclude, flexOnly }
  // For MIL-PRF-55365, matrix colVoltage 6.3->6V, 16->15V, 25->20/25V, 50->35/50V.
  var VENDOR_RANGES = {};

  function normalizeBound(val, defaultMin) {
    if (val == null) return null;
    if (Array.isArray(val)) return { min: val[0], max: val[1], exclude: null, values: null, flexOnly: false };
    if (typeof val === 'object') {
      if (Array.isArray(val.values) && val.values.length) {
        var vals = val.values.slice().sort(function (a, b) { return a - b; });
        return {
          min: vals[0],
          max: vals[vals.length - 1],
          exclude: null,
          values: vals,
          flexOnly: Boolean(val.flexOnly)
        };
      }
      return {
        min: val.min != null ? val.min : (defaultMin || 1),
        max: val.max,
        exclude: Array.isArray(val.exclude) ? val.exclude : null,
        values: null,
        flexOnly: Boolean(val.flexOnly)
      };
    }
    return { min: defaultMin || 1, max: Number(val), exclude: null, values: null, flexOnly: false };
  }

  function isPfInBounds(bounds, pf) {
    if (!bounds) return false;
    if (bounds.values) return bounds.values.indexOf(pf) !== -1;
    if (pf < bounds.min || pf > bounds.max) return false;
    if (bounds.exclude && bounds.exclude.indexOf(pf) !== -1) return false;
    return true;
  }

  function regRange(spec, diel, caseId, volt, minPf, maxByVendor) {
    if (!VENDOR_RANGES[spec]) VENDOR_RANGES[spec] = {};
    if (!VENDOR_RANGES[spec][diel]) VENDOR_RANGES[spec][diel] = {};
    if (!VENDOR_RANGES[spec][diel][caseId]) VENDOR_RANGES[spec][diel][caseId] = {};
    var entry = {};
    VENDOR_ORDER.forEach(function (v) {
      if (maxByVendor[v] != null) {
        entry[v] = normalizeBound(maxByVendor[v], minPf);
      }
    });
    VENDOR_RANGES[spec][diel][caseId][volt] = entry;
  }

  // --- MIL-PRF-55681 (PME Ceramic CDR31-CDR35): exact DLA QPL ceilings across KEMET, AVX, Vishay ---
  regRange('55681', 'BP', '0805', 50,  1,    { kemet: 680,    avx: 680,    vishay: 680 });
  regRange('55681', 'BP', '0805', 100, 1,    { kemet: 680,    avx: 680,    vishay: 680 });
  regRange('55681', 'BP', '1206', 50,  1,    { kemet: 2200,   avx: 2200,   vishay: 2200 });
  regRange('55681', 'BP', '1206', 100, 1,    { kemet: 2200,   avx: 2200,   vishay: 2200 });
  regRange('55681', 'BP', '1210', 50,  1000, { kemet: 3300,   avx: 3300,   vishay: 3300 });
  regRange('55681', 'BP', '1210', 100, 1000, { kemet: 3300,   avx: 3300,   vishay: 3300 });
  regRange('55681', 'BP', '1812', 50,  2200, { kemet: 10000,  avx: 10000,  vishay: 10000 });
  regRange('55681', 'BP', '1812', 100, 2200, { kemet: 10000,  avx: 10000,  vishay: 10000 });
  regRange('55681', 'BP', '2220', 50,  4700, { kemet: 22000,  avx: 22000,  vishay: 22000 }); // CDR35 (1825)
  regRange('55681', 'BP', '2220', 100, 4700, { kemet: 22000,  avx: 22000,  vishay: 22000 }); // CDR35 (1825)

  regRange('55681', 'BX', '0805', 50,  470,   { kemet: 18000,  avx: 18000,  vishay: 18000 });
  regRange('55681', 'BX', '0805', 100, 470,   { kemet: 18000,  avx: 18000,  vishay: 18000 });
  regRange('55681', 'BX', '1206', 50,  4700,  { kemet: 39000,  avx: 39000,  vishay: 39000 });
  regRange('55681', 'BX', '1206', 100, 4700,  { kemet: 39000,  avx: 39000,  vishay: 39000 });
  regRange('55681', 'BX', '1210', 50,  15000, { kemet: 100000, avx: 100000, vishay: 100000 });
  regRange('55681', 'BX', '1210', 100, 15000, { kemet: 100000, avx: 100000, vishay: 100000 });
  regRange('55681', 'BX', '1812', 50,  27000, { kemet: 180000, avx: 180000, vishay: 180000 });
  regRange('55681', 'BX', '1812', 100, 27000, { kemet: 180000, avx: 180000, vishay: 180000 });
  regRange('55681', 'BX', '2220', 50,  56000, { kemet: 470000, avx: 470000, vishay: 470000 }); // CDR35 (1825)
  regRange('55681', 'BX', '2220', 100, 56000, { kemet: 100000, avx: 100000, vishay: 100000 }); // CDR35 (1825) 100V caps at 100nF

  // --- MIL-PRF-32535 (BME High-CV MLCC): C0G / BP (E1) ---
  // Exact KEMET (C1095, 3/14/2024) + KYOCERA AVX (TDS-ESA-0007 Rev 2). Vishay is not QPL on 32535.
  regRange('32535', 'E1', '0402', 4,   1,    { kemet: { min: 10, max: 1000, exclude: [20] }, avx: [68, 1000] });
  regRange('32535', 'E1', '0402', 6.3, 1,    { kemet: { min: 10, max: 1000, exclude: [20] }, avx: [68, 1000] });
  regRange('32535', 'E1', '0402', 10,  1,    { kemet: { min: 10, max: 1000, exclude: [20] }, avx: [68, 1000] });
  regRange('32535', 'E1', '0402', 16,  1,    { kemet: { min: 10, max: 1000, exclude: [20] }, avx: [68, 680] });
  regRange('32535', 'E1', '0402', 25,  1,    { kemet: { min: 10, max: 1000, exclude: [20] }, avx: [68, 680] });
  regRange('32535', 'E1', '0402', 50,  1,    { kemet: { min: 10, max: 680,  exclude: [20] }, avx: [68, 560] });
  regRange('32535', 'E1', '0402', 100, 1,    { kemet: { min: 10, max: 330,  exclude: [20] }, avx: [68, 330] });

  regRange('32535', 'E1', '0603', 4,   1,    { kemet: [1, 4700], avx: [100, 1500] });
  regRange('32535', 'E1', '0603', 6.3, 1,    { kemet: [1, 4700], avx: [100, 1500] });
  regRange('32535', 'E1', '0603', 10,  1,    { kemet: [1, 4700], avx: [100, 1500] });
  regRange('32535', 'E1', '0603', 16,  1,    { kemet: [1, 4700], avx: [100, 1500] });
  regRange('32535', 'E1', '0603', 25,  1,    { kemet: [1, 4700], avx: [100, 1500] });
  regRange('32535', 'E1', '0603', 50,  1,    { kemet: [1, 2200], avx: [100, 1200] });
  regRange('32535', 'E1', '0603', 100, 1,    { kemet: [1, 1000], avx: [100, 1000] });
  regRange('32535', 'E1', '0603', 200, 10,   { kemet: [10, 82] });

  regRange('32535', 'E1', '0805', 4,   1,    { kemet: { min: 1, max: 10000, exclude: [20] }, avx: [100, 1200] });
  regRange('32535', 'E1', '0805', 6.3, 1,    { kemet: { min: 1, max: 10000, exclude: [20] }, avx: [100, 1200] });
  regRange('32535', 'E1', '0805', 10,  1,    { kemet: { min: 1, max: 10000, exclude: [20] }, avx: [100, 1200] });
  regRange('32535', 'E1', '0805', 16,  1,    { kemet: { min: 1, max: 10000, exclude: [20] }, avx: [100, 1200] });
  regRange('32535', 'E1', '0805', 25,  1,    { kemet: { min: 1, max: 10000, exclude: [20] }, avx: [100, 1200] });
  regRange('32535', 'E1', '0805', 50,  1,    { kemet: { min: 1, max: 5600,  exclude: [20] }, avx: [100, 1000] });
  regRange('32535', 'E1', '0805', 100, 1,    { kemet: { min: 1, max: 2200,  exclude: [20] }, avx: [100, 1000] });
  regRange('32535', 'E1', '0805', 200, 10,   { kemet: { min: 10, max: 820,  exclude: [20] } });

  regRange('32535', 'E1', '1206', 4,   470,  { kemet: [560, 22000], avx: [470, 22000] });
  regRange('32535', 'E1', '1206', 6.3, 470,  { kemet: [560, 22000], avx: [470, 22000] });
  regRange('32535', 'E1', '1206', 10,  470,  { kemet: [560, 22000], avx: [470, 22000] });
  regRange('32535', 'E1', '1206', 16,  470,  { kemet: [560, 22000], avx: [470, 22000] });
  regRange('32535', 'E1', '1206', 25,  470,  { kemet: [560, 22000], avx: [470, 22000] });
  regRange('32535', 'E1', '1206', 50,  560,  { kemet: [560, 18000], avx: [560, 18000] });
  regRange('32535', 'E1', '1206', 100, 560,  { kemet: [560, 18000], avx: [560, 18000] });
  regRange('32535', 'E1', '1206', 200, 560,  { kemet: [560, 1800] });

  regRange('32535', 'E1', '1210', 4,   1200, { kemet: { min: 1200, max: 47000, exclude: [2000] }, avx: [1200, 47000] });
  regRange('32535', 'E1', '1210', 6.3, 1200, { kemet: { min: 1200, max: 47000, exclude: [2000] }, avx: [1200, 47000] });
  regRange('32535', 'E1', '1210', 10,  1200, { kemet: { min: 1200, max: 47000, exclude: [2000] }, avx: [1200, 47000] });
  regRange('32535', 'E1', '1210', 16,  1200, { kemet: { min: 1200, max: 47000, exclude: [2000] }, avx: [1200, 47000] });
  regRange('32535', 'E1', '1210', 25,  1200, { kemet: { min: 1200, max: 47000, exclude: [2000] }, avx: [1200, 47000] });
  regRange('32535', 'E1', '1210', 50,  1200, { kemet: { min: 1200, max: 33000, exclude: [2000] }, avx: [1200, 33000] });
  regRange('32535', 'E1', '1210', 100, 1200, { kemet: { min: 1200, max: 33000, exclude: [2000] }, avx: [1200, 33000] });
  regRange('32535', 'E1', '1210', 200, 1200, { kemet: { min: 1200, max: 1800 } });

  regRange('32535', 'E1', '1812', 4,   1000, { kemet: { min: 1000, max: 100000, exclude: [2000] } });
  regRange('32535', 'E1', '1812', 6.3, 1000, { kemet: { min: 1000, max: 100000, exclude: [2000] } });
  regRange('32535', 'E1', '1812', 10,  1000, { kemet: { min: 1000, max: 100000, exclude: [2000] } });
  regRange('32535', 'E1', '1812', 16,  1000, { kemet: { min: 1000, max: 100000, exclude: [2000] } });
  regRange('32535', 'E1', '1812', 25,  1000, { kemet: { min: 1000, max: 100000, exclude: [2000] } });
  regRange('32535', 'E1', '1812', 50,  1000, { kemet: { min: 1000, max: 100000, exclude: [2000] } });
  regRange('32535', 'E1', '1812', 100, 1000, { kemet: { min: 1000, max: 68000,  exclude: [2000] } });
  regRange('32535', 'E1', '1812', 200, 1000, { kemet: { min: 1000, max: 6800,   exclude: [2000] } });

  regRange('32535', 'E1', '2220', 4,   1000, { kemet: { min: 1000, max: 180000, exclude: [2000] } });
  regRange('32535', 'E1', '2220', 6.3, 1000, { kemet: { min: 1000, max: 180000, exclude: [2000] } });
  regRange('32535', 'E1', '2220', 10,  1000, { kemet: { min: 1000, max: 180000, exclude: [2000] } });
  regRange('32535', 'E1', '2220', 16,  1000, { kemet: { min: 1000, max: 180000, exclude: [2000] } });
  regRange('32535', 'E1', '2220', 25,  1000, { kemet: { min: 1000, max: 180000, exclude: [2000] } });
  regRange('32535', 'E1', '2220', 50,  1000, { kemet: { min: 1000, max: 150000, exclude: [2000] } });
  regRange('32535', 'E1', '2220', 100, 1000, { kemet: { min: 1000, max: 100000, exclude: [2000] } });
  regRange('32535', 'E1', '2220', 200, 1000, { kemet: { min: 1000, max: 27000,  exclude: [2000] } });

  // --- MIL-PRF-32535 (BME High-CV MLCC): X7R (E2) ---
  // Exact KYOCERA AVX (AVX-MIL-PRF-32535.pdf, TDS-ESA-0001 Rev 2) + KEMET (C1096, 3/13/2024). X7R tops out at 100V.
  regRange('32535', 'E2', '0402', 4,   39,     { kemet: [39, 51000] });
  regRange('32535', 'E2', '0402', 6.3, 39,     { kemet: [39, 51000] });
  regRange('32535', 'E2', '0402', 10,  39,     { kemet: [39, 51000] });
  regRange('32535', 'E2', '0402', 16,  39,     { kemet: [39, 51000],  avx: [2200, 33000] });
  regRange('32535', 'E2', '0402', 25,  39,     { kemet: [39, 51000],  avx: [2200, 33000] });
  regRange('32535', 'E2', '0402', 50,  39,     { kemet: [39, 6800],   avx: { min: 2200, max: 22000, exclude: [8200] } });
  regRange('32535', 'E2', '0402', 100, 2200,   { avx: [2200, 6800] });

  regRange('32535', 'E2', '0603', 4,   1000,   { kemet: [1000, 220000] });
  regRange('32535', 'E2', '0603', 6.3, 1000,   { kemet: [1000, 220000] });
  regRange('32535', 'E2', '0603', 10,  1000,   { kemet: [1000, 220000] });
  regRange('32535', 'E2', '0603', 16,  1000,   { kemet: [1000, 150000], avx: [2200, 150000] });
  regRange('32535', 'E2', '0603', 25,  1000,   { kemet: [1000, 150000], avx: [2200, 150000] });
  regRange('32535', 'E2', '0603', 50,  1000,   { kemet: [1000, 6800],   avx: [2200, 120000] });
  regRange('32535', 'E2', '0603', 100, 2200,   { avx: [2200, 22000] });

  regRange('32535', 'E2', '0805', 4,   10000,  { kemet: { min: 10000, max: 1000000, exclude: [51000] } });
  regRange('32535', 'E2', '0805', 6.3, 10000,  { kemet: { min: 10000, max: 1000000, exclude: [51000] } });
  regRange('32535', 'E2', '0805', 10,  10000,  { kemet: { min: 10000, max: 1000000, exclude: [51000] } });
  regRange('32535', 'E2', '0805', 16,  4700,   { kemet: { min: 10000, max: 680000,  exclude: [51000] }, avx: [4700, 1000000] });
  regRange('32535', 'E2', '0805', 25,  4700,   { kemet: { min: 10000, max: 680000,  exclude: [51000] }, avx: [4700, 1000000] });
  regRange('32535', 'E2', '0805', 50,  4700,   { kemet: { min: 10000, max: 150000,  exclude: [51000] }, avx: [4700, 470000] });
  regRange('32535', 'E2', '0805', 100, 5600,   { kemet: { min: 10000, max: 56000,   exclude: [51000], flexOnly: true }, avx: [5600, 100000] });

  regRange('32535', 'E2', '1206', 4,   100000, { kemet: { min: 100000, max: 3300000, exclude: [120000, 2700000] } });
  regRange('32535', 'E2', '1206', 6.3, 100000, { kemet: { min: 100000, max: 3300000, exclude: [120000, 2700000] } });
  regRange('32535', 'E2', '1206', 10,  100000, { kemet: { min: 100000, max: 3300000, exclude: [120000, 2700000] } });
  regRange('32535', 'E2', '1206', 16,  15000,  { kemet: { min: 100000, max: 1500000, exclude: [120000] }, avx: [15000, 2200000] });
  regRange('32535', 'E2', '1206', 25,  15000,  { kemet: { min: 100000, max: 1500000, exclude: [120000] }, avx: [15000, 2200000] });
  regRange('32535', 'E2', '1206', 50,  15000,  { kemet: { min: 100000, max: 330000,  exclude: [120000] }, avx: [15000, 1000000] });
  regRange('32535', 'E2', '1206', 100, 15000,  { kemet: { min: 100000, max: 150000,  exclude: [120000], flexOnly: true }, avx: [15000, 390000] });

  regRange('32535', 'E2', '1210', 4,   100000, { kemet: { min: 100000, max: 3300000, exclude: [2700000] } });
  regRange('32535', 'E2', '1210', 6.3, 100000, { kemet: { min: 100000, max: 3300000, exclude: [2700000] } });
  regRange('32535', 'E2', '1210', 10,  100000, { kemet: { min: 100000, max: 3300000, exclude: [2700000] } });
  regRange('32535', 'E2', '1210', 16,  47000,  { kemet: [100000, 2200000], avx: [47000, 820000] });
  regRange('32535', 'E2', '1210', 25,  47000,  { kemet: [100000, 2200000], avx: [47000, 820000] });
  regRange('32535', 'E2', '1210', 50,  47000,  { kemet: [100000, 680000],  avx: [47000, 820000] });
  regRange('32535', 'E2', '1210', 100, 47000,  { kemet: { min: 100000, max: 330000, flexOnly: true }, avx: [47000, 560000] });

  regRange('32535', 'E2', '1812', 4,   100000, { kemet: { min: 100000, max: 4700000, exclude: [120000], flexOnly: true } });
  regRange('32535', 'E2', '1812', 6.3, 100000, { kemet: { min: 100000, max: 4700000, exclude: [120000], flexOnly: true } });
  regRange('32535', 'E2', '1812', 10,  100000, { kemet: { min: 100000, max: 4700000, exclude: [120000], flexOnly: true } });
  regRange('32535', 'E2', '1812', 16,  100000, { kemet: { min: 100000, max: 3900000, exclude: [120000], flexOnly: true }, avx: [120000, 8200000] });
  regRange('32535', 'E2', '1812', 25,  100000, { kemet: { min: 100000, max: 3900000, exclude: [120000], flexOnly: true }, avx: [120000, 8200000] });
  regRange('32535', 'E2', '1812', 50,  100000, { kemet: { min: 100000, max: 1800000, exclude: [120000], flexOnly: true }, avx: [120000, 4700000] });
  regRange('32535', 'E2', '1812', 100, 100000, { kemet: { min: 100000, max: 1000000, exclude: [120000], flexOnly: true }, avx: [120000, 1500000] });

  regRange('32535', 'E2', '2220', 4,   100000, { kemet: { min: 100000, max: 10000000, exclude: [120000] } });
  regRange('32535', 'E2', '2220', 6.3, 100000, { kemet: { min: 100000, max: 10000000, exclude: [120000] } });
  regRange('32535', 'E2', '2220', 10,  100000, { kemet: { min: 100000, max: 4700000,  exclude: [120000] } });
  regRange('32535', 'E2', '2220', 16,  100000, { kemet: { min: 100000, max: 4700000,  exclude: [120000] }, avx: [560000, 22000000] });
  regRange('32535', 'E2', '2220', 25,  100000, { kemet: { min: 100000, max: 3900000,  exclude: [120000] }, avx: [560000, 22000000] });
  regRange('32535', 'E2', '2220', 50,  100000, { kemet: { min: 100000, max: 1500000,  exclude: [120000], flexOnly: true }, avx: [560000, 10000000] });
  regRange('32535', 'E2', '2220', 100, 560000, { avx: [560000, 4700000] });

  // --- MIL-PRF-55365/11 (Solid Tantalum CWR29): Cases A through X across 4V–50V ---
  // KEMET (T429) and KYOCERA AVX (TAZ) are QPL on MIL-PRF-55365/11 CWR29; Vishay is not QPL on /11.
  function regCwr29(caseId, volt, kemetVals, avxVals) {
    regRange('55365', 'TA', caseId, volt, 100000, {
      kemet: { values: kemetVals },
      avx: { values: avxVals || kemetVals }
    });
  }

  regCwr29('CWR-A', 4,  [470e3, 680e3, 1e6, 1.5e6, 2.2e6, 3.3e6, 4.7e6, 6.8e6]);
  regCwr29('CWR-A', 6,  [330e3, 470e3, 680e3, 1e6, 1.5e6, 2.2e6, 3.3e6, 4.7e6]);
  regCwr29('CWR-A', 10, [220e3, 330e3, 470e3, 1e6, 2.2e6, 3.3e6]);
  regCwr29('CWR-A', 15, [150e3, 220e3, 330e3]);
  regCwr29('CWR-A', 20, [100e3, 150e3, 220e3]);
  regCwr29('CWR-A', 25, [100e3, 150e3]);
  regCwr29('CWR-A', 35, [100e3]);

  regCwr29('CWR-B', 4,  [4.7e6, 10e6, 15e6, 22e6]);
  regCwr29('CWR-B', 6,  [680e3, 1.5e6, 2.2e6, 3.3e6, 6.8e6, 10e6, 15e6]);
  regCwr29('CWR-B', 10, [680e3, 1e6, 1.5e6, 4.7e6, 6.8e6, 10e6]);
  regCwr29('CWR-B', 15, [470e3, 1e6, 2.2e6, 3.3e6, 4.7e6]);
  regCwr29('CWR-B', 20, [330e3]);
  regCwr29('CWR-B', 25, [220e3]);
  regCwr29('CWR-B', 35, [150e3]);
  regCwr29('CWR-B', 50, [100e3]);

  regCwr29('CWR-C', 4,  [6.8e6]);
  regCwr29('CWR-C', 6,  [4.7e6]);
  regCwr29('CWR-C', 10, [1.5e6, 2.2e6, 3.3e6, 4.7e6, 6.8e6, 10e6]);
  regCwr29('CWR-C', 15, [680e3, 1e6, 3.3e6, 4.7e6]);
  regCwr29('CWR-C', 20, [470e3]);
  regCwr29('CWR-C', 25, [330e3]);
  regCwr29('CWR-C', 35, [220e3]);

  regCwr29('CWR-D', 4,  [10e6, 22e6, 33e6]);
  regCwr29('CWR-D', 6,  [6.8e6, 15e6, 22e6]);
  regCwr29('CWR-D', 10, [4.7e6, 6.8e6, 10e6, 15e6]);
  regCwr29('CWR-D', 15, [1.5e6, 2.2e6, 3.3e6, 4.7e6, 6.8e6, 10e6]);
  regCwr29('CWR-D', 20, [680e3, 1e6, 2.2e6, 3.3e6]);
  regCwr29('CWR-D', 25, [470e3]);
  regCwr29('CWR-D', 35, [330e3]);
  regCwr29('CWR-D', 50, [150e3, 220e3]);

  regCwr29('CWR-E', 4,  [15e6, 33e6, 47e6, 68e6]);
  regCwr29('CWR-E', 6,  [10e6, 15e6, 22e6, 33e6]);
  regCwr29('CWR-E', 10, [6.8e6, 10e6, 15e6, 22e6]);
  regCwr29('CWR-E', 15, [4.7e6, 6.8e6, 10e6, 15e6]);
  regCwr29('CWR-E', 20, [1.5e6, 2.2e6, 3.3e6, 4.7e6, 6.8e6, 10e6]);
  regCwr29('CWR-E', 25, [680e3, 1e6]);
  regCwr29('CWR-E', 35, [470e3]);
  regCwr29('CWR-E', 50, [330e3]);

  regCwr29('CWR-F', 4,  [33e6, 100e6]);
  regCwr29('CWR-F', 6,  [22e6, 47e6, 68e6]);
  regCwr29('CWR-F', 10, [15e6, 33e6, 47e6]);
  regCwr29('CWR-F', 15, [10e6, 15e6, 22e6, 33e6]);
  regCwr29('CWR-F', 20, [6.8e6, 10e6, 15e6]);
  regCwr29('CWR-F', 25, [1.5e6, 2.2e6, 4.7e6, 6.8e6]);
  regCwr29('CWR-F', 35, [680e3, 1e6]);
  regCwr29('CWR-F', 50, [470e3]);

  regCwr29('CWR-G', 4,  [68e6, 150e6]);
  regCwr29('CWR-G', 6,  [47e6, 68e6, 100e6, 150e6]);
  regCwr29('CWR-G', 10, [33e6, 47e6, 68e6, 100e6]);
  regCwr29('CWR-G', 15, [22e6, 33e6, 47e6, 68e6]);
  regCwr29('CWR-G', 20, [15e6, 22e6]);
  regCwr29('CWR-G', 25, [3.3e6, 6.8e6, 10e6, 15e6, 22e6]);
  regCwr29('CWR-G', 35, [1.5e6, 2.2e6, 4.7e6, 6.8e6]);
  regCwr29('CWR-G', 50, [680e3]);

  regCwr29('CWR-H', 4,  [100e6, 220e6, 330e6]);
  regCwr29('CWR-H', 6,  [68e6, 220e6, 330e6]);
  regCwr29('CWR-H', 10, [47e6, 100e6, 150e6, 220e6]);
  regCwr29('CWR-H', 15, [33e6, 47e6, 68e6, 100e6]);
  regCwr29('CWR-H', 20, [22e6, 33e6, 47e6]);
  regCwr29('CWR-H', 25, [15e6, 22e6, 33e6]);
  regCwr29('CWR-H', 35, [2.2e6, 3.3e6, 6.8e6, 10e6]);
  regCwr29('CWR-H', 50, [1e6, 4.7e6]);

  regCwr29('CWR-X', 4,  [220e6, 330e6], [220e6, 330e6]);
  regCwr29('CWR-X', 6,  [220e6], [220e6]);
  regCwr29('CWR-X', 10, [150e6], [150e6]);
  regCwr29('CWR-X', 15, [100e6], [100e6]);
  regCwr29('CWR-X', 20, [47e6], [47e6, 68e6]);
  regCwr29('CWR-X', 25, [22e6, 33e6], [22e6, 33e6, 47e6]);
  regCwr29('CWR-X', 35, [15e6], [15e6]);
  regCwr29('CWR-X', 50, [1.5e6], [1.5e6, 4.7e6]);

  // --- NASA GSFC S-311-P-829 Rev K (Extended-Range PME MLCC · Presidio Components) ---
  // Typical case sizes matching matrix only: 0402, 0603, 0805, 1206, 1812 (reverse-geom/odd sizes omitted).
  regRange('S311P829', 'N', '0402', 25,  1,   { presidio: [1, 120] });
  regRange('S311P829', 'N', '0402', 50,  1,   { presidio: [1, 100] });
  regRange('S311P829', 'N', '0402', 100, 1,   { presidio: [1, 39] });
  regRange('S311P829', 'N', '0603', 25,  1,   { presidio: [1, 680] });
  regRange('S311P829', 'N', '0603', 50,  1,   { presidio: [1, 560] });
  regRange('S311P829', 'N', '0603', 100, 1,   { presidio: [1, 100] });
  regRange('S311P829', 'N', '0805', 25,  10,  { presidio: [10, 2700] });
  regRange('S311P829', 'N', '0805', 50,  10,  { presidio: [10, 2200] });
  regRange('S311P829', 'N', '0805', 100, 10,  { presidio: [10, 560] });
  regRange('S311P829', 'N', '1206', 25,  100, { presidio: [100, 6800] });
  regRange('S311P829', 'N', '1206', 50,  100, { presidio: [100, 5600] });
  regRange('S311P829', 'N', '1206', 100, 100, { presidio: [100, 1500] });

  regRange('S311P829', 'X', '0402', 10,  100,    { presidio: [100, 100000] });
  regRange('S311P829', 'X', '0402', 16,  100,    { presidio: [100, 10000] });
  regRange('S311P829', 'X', '0402', 25,  100,    { presidio: [100, 4700] });
  regRange('S311P829', 'X', '0402', 50,  100,    { presidio: [100, 3900] });
  regRange('S311P829', 'X', '0402', 100, 100,    { presidio: [100, 1200] });
  regRange('S311P829', 'X', '0603', 10,  470,    { presidio: [470, 220000] });
  regRange('S311P829', 'X', '0603', 16,  470,    { presidio: [470, 100000] });
  regRange('S311P829', 'X', '0603', 25,  470,    { presidio: [470, 27000] });
  regRange('S311P829', 'X', '0603', 50,  470,    { presidio: [470, 22000] });
  regRange('S311P829', 'X', '0603', 100, 470,    { presidio: [470, 3300] });
  regRange('S311P829', 'X', '0805', 10,  1000,   { presidio: [1000, 1000000] });
  regRange('S311P829', 'X', '0805', 16,  1000,   { presidio: [1000, 220000] });
  regRange('S311P829', 'X', '0805', 25,  1000,   { presidio: [1000, 100000] });
  regRange('S311P829', 'X', '0805', 50,  1000,   { presidio: [1000, 100000] });
  regRange('S311P829', 'X', '0805', 100, 1000,   { presidio: [1000, 22000] });
  regRange('S311P829', 'X', '1206', 10,  4700,   { presidio: [4700, 1800000] });
  regRange('S311P829', 'X', '1206', 16,  4700,   { presidio: [4700, 390000] });
  regRange('S311P829', 'X', '1206', 25,  4700,   { presidio: [4700, 270000] });
  regRange('S311P829', 'X', '1206', 50,  4700,   { presidio: [4700, 220000] });
  regRange('S311P829', 'X', '1206', 100, 4700,   { presidio: [4700, 100000] });
  regRange('S311P829', 'X', '1812', 10,  100000, { presidio: [100000, 4700000] });

  function formatPf(pf) {
    var v = Number(pf) || 0;
    if (v >= 1000000) {
      var uf = v / 1000000;
      return (Math.abs(uf - Math.round(uf)) < 1e-6 ? Math.round(uf) : +uf.toFixed(2)) + ' µF';
    }
    if (v >= 1000) {
      var nf = v / 1000;
      return (Math.abs(nf - Math.round(nf)) < 1e-6 ? Math.round(nf) : +nf.toFixed(2)) + ' nF';
    }
    return (Math.abs(v - Math.round(v)) < 1e-6 ? Math.round(v) : +v.toFixed(1)) + ' pF';
  }

  function toEiaCapCode(pf) {
    var v = Number(pf) || 0;
    if (v <= 0) return '100';
    if (v < 10) {
      return v.toFixed(1).replace('.', 'R').replace(/R0$/, 'R0');
    }
    var exp = Math.floor(Math.log10(v)) - 1;
    var sig = Math.round(v / Math.pow(10, exp));
    if (sig >= 100) {
      sig = Math.round(sig / 10);
      exp += 1;
    }
    return String(sig).padStart(2, '0') + String(exp);
  }

  function toKemetCapCode(pf) {
    var v = Number(pf) || 0;
    if (v > 0 && v < 10) return String(Math.round(v * 10)) + '9';
    return toEiaCapCode(pf);
  }

  function parseCapSearchQuery(rawQuery) {
    var raw = String(rawQuery || '').trim();
    var res = {
      raw: raw,
      cases: [],
      vendors: [],
      specs: [],
      dielectrics: [],
      voltages: [],
      capTargetsPf: [],
      textTokens: []
    };
    if (!raw) return res;

    var normalized = raw.toLowerCase()
      .replace(/[µμ]/g, 'u')
      .replace(/\bcwr\s*29\s*([a-hx])\b/g, 'cwr-$1')
      .replace(/\bcwr\s*([a-hx])\b/g, 'cwr-$1')
      .replace(/\bcase\s+([a-hx])\b/g, 'cwr-$1')
      .replace(/(\d)\s+(pf|p|nf|n|uf|u|vdc|v)\b/g, '$1$2');
    var tokens = normalized.split(/[\s,;]+/).filter(Boolean);

    var caseAlias = {
      '0402': '0402', '0603': '0603', '0805': '0805', '1206': '1206',
      '1210': '1210', '1812': '1812', '2220': '2220',
      'cdr31': '0805', 'cdr32': '1206', 'cdr33': '1210', 'cdr34': '1812', 'cdr35': '2220',
      'cwr-a': 'CWR-A', 'cwr-b': 'CWR-B', 'cwr-c': 'CWR-C', 'cwr-d': 'CWR-D',
      'cwr-e': 'CWR-E', 'cwr-f': 'CWR-F', 'cwr-g': 'CWR-G', 'cwr-h': 'CWR-H', 'cwr-x': 'CWR-X'
    };
    var vendorAlias = {
      'kemet': 'kemet', 'yageo': 'kemet',
      'avx': 'avx', 'kyocera': 'avx', 'kyocera-avx': 'avx',
      'vishay': 'vishay', 'vitramon': 'vishay', 'sprague': 'vishay',
      'presidio': 'presidio'
    };
    var specAlias = {
      '32535': '32535', 'm32535': '32535', 'bme': '32535',
      '55681': '55681', 'pme': '55681', 'cdr': '55681',
      's311p829': 'S311P829', 's-311-p-829': 'S311P829', 'g311p829': 'S311P829', '829': 'S311P829', 'nasa': 'S311P829',
      '55365': '55365', 'cwr': '55365', 'cwr29': '55365', 'cwr11': '55365', 'tantalum': '55365', 'ta': '55365'
    };
    var dielAlias = {
      'x7r': 'X7R', 'e2': 'X7R', 'bx': 'X7R',
      'c0g': 'C0G', 'cog': 'C0G', 'np0': 'C0G', 'npo': 'C0G', 'e1': 'C0G', 'bp': 'C0G'
    };
    var voltMap = {
      4: [4], 6: [6, 6.3], 6.3: [6.3, 6], 10: [10], 15: [15, 16], 16: [16, 15],
      20: [20], 25: [25], 35: [35], 50: [50], 100: [100], 200: [200]
    };

    tokens.forEach(function (tok) {
      if (caseAlias[tok]) {
        if (res.cases.indexOf(caseAlias[tok]) === -1) res.cases.push(caseAlias[tok]);
        return;
      }
      if (vendorAlias[tok]) {
        if (res.vendors.indexOf(vendorAlias[tok]) === -1) res.vendors.push(vendorAlias[tok]);
        return;
      }
      if (specAlias[tok]) {
        if (res.specs.indexOf(specAlias[tok]) === -1) res.specs.push(specAlias[tok]);
        return;
      }
      if (dielAlias[tok]) {
        if (res.dielectrics.indexOf(dielAlias[tok]) === -1) res.dielectrics.push(dielAlias[tok]);
        return;
      }
      var vMatch = tok.match(/^(\d+(?:\.\d+)?)v(?:dc)?$/);
      if (vMatch) {
        var vRaw = parseFloat(vMatch[1]);
        var mappedList = voltMap[vRaw] || [vRaw];
        mappedList.forEach(function (mv) {
          if (res.voltages.indexOf(mv) === -1) res.voltages.push(mv);
        });
        return;
      }
      var cMatch = tok.match(/^(\d*\.?\d+)(pf|p|nf|n|uf|u)$/);
      if (cMatch) {
        var num = parseFloat(cMatch[1]);
        var unit = cMatch[2];
        var mult = (unit === 'uf' || unit === 'u') ? 1000000 : ((unit === 'nf' || unit === 'n') ? 1000 : 1);
        var targetPf = num * mult;
        if (isFinite(targetPf) && targetPf > 0) res.capTargetsPf.push(targetPf);
        return;
      }
      res.textTokens.push(tok);
    });
    return res;
  }

  function doesCapRowMatchQuery(parsedQ, pf, capStr, codeStr) {
    if (!parsedQ || !parsedQ.raw) return true;
    if (parsedQ.capTargetsPf.length > 0) {
      var capHit = parsedQ.capTargetsPf.some(function (t) {
        return Math.abs(pf - t) / Math.max(t, 1) < 0.02;
      });
      if (!capHit) return false;
    }
    if (parsedQ.textTokens.length > 0) {
      var capNorm = capStr.toLowerCase().replace(/[µμ]/g, 'u');
      var capCompact = capNorm.replace(/\s+/g, '');
      var codeNorm = codeStr.toLowerCase();
      for (var i = 0; i < parsedQ.textTokens.length; i += 1) {
        var tk = parsedQ.textTokens[i];
        if (capNorm.indexOf(tk) === -1 && capCompact.indexOf(tk) === -1 && codeNorm.indexOf(tk) === -1) {
          return false;
        }
      }
    }
    return true;
  }

  function getCellAvailability(caseId, voltage, pf, filters) {
    var f = filters || {};
    var activeSpecs = f.specs || { '32535': true, '55681': true, 'S311P829': true, '55365': true };
    var activeVendors = f.vendors || { kemet: true, avx: true, vishay: true, presidio: true };
    var dielFilter = f.dielectric || 'all';
    var sourceFilter = f.source || 'all';
    var results = [];

    SPEC_ORDER.forEach(function (specId) {
      if (!activeSpecs[specId]) return;
      var specDef = CAP_SPECS[specId];
      specDef.dielectrics.forEach(function (dObj) {
        if (dielFilter !== 'all' && dObj.family !== dielFilter) return;
        var map = VENDOR_RANGES[specId] && VENDOR_RANGES[specId][dObj.code] && VENDOR_RANGES[specId][dObj.code][caseId];
        var vMap = map && map[voltage];
        if (!vMap) return;
        var vendors = [];
        VENDOR_ORDER.forEach(function (vKey) {
          if (!activeVendors[vKey]) return;
          var bounds = vMap[vKey];
          if (isPfInBounds(bounds, pf)) {
            vendors.push(vKey);
          }
        });
        if (!vendors.length) return;
        if (sourceFilter === 'multi' && vendors.length < 2) return;
        if (sourceFilter === 'sole' && vendors.length !== 1) return;
        results.push({
          specId: specId,
          specName: specDef.name,
          badgeClass: specDef.badgeClass,
          dielectric: dObj.code,
          dielFamily: dObj.family,
          vendors: vendors,
          multiSource: vendors.length >= 2
        });
      });
    });

    return results;
  }

  function getCellPeakVoltageSummary(caseId, pf, allowedVoltages, filters) {
    var f = filters || {};
    var activeSpecs = f.specs || { '32535': true, '55681': true, 'S311P829': true, '55365': true };
    var activeVendors = f.vendors || { kemet: true, avx: true, vishay: true, presidio: true };
    var dielFilter = f.dielectric || 'all';
    var sourceFilter = f.source || 'all';
    var voltsDesc = (Array.isArray(allowedVoltages) && allowedVoltages.length
      ? allowedVoltages
      : [200, 100, 50, 25, 16, 10, 6.3, 4]).slice().sort(function (a, b) { return b - a; });
    var summaries = [];

    SPEC_ORDER.forEach(function (specId) {
      if (!activeSpecs[specId]) return;
      var specDef = CAP_SPECS[specId];
      specDef.dielectrics.forEach(function (dObj) {
        if (dielFilter !== 'all' && dObj.family !== dielFilter) return;
        var map = VENDOR_RANGES[specId] && VENDOR_RANGES[specId][dObj.code] && VENDOR_RANGES[specId][dObj.code][caseId];
        if (!map) return;

        var voltageOptions = [];
        voltsDesc.forEach(function (v) {
          var vMap = map[v];
          if (!vMap) return;
          var vendors = [];
          VENDOR_ORDER.forEach(function (vKey) {
            if (!activeVendors[vKey]) return;
            if (isPfInBounds(vMap[vKey], pf)) vendors.push(vKey);
          });
          if (!vendors.length) return;
          if (sourceFilter === 'multi' && vendors.length < 2) return;
          if (sourceFilter === 'sole' && vendors.length !== 1) return;
          voltageOptions.push({ voltage: v, vendors: vendors, multiSource: vendors.length >= 2 });
        });
        if (!voltageOptions.length) return;

        var vendorMaxVoltages = [];
        VENDOR_ORDER.forEach(function (vKey) {
          for (var i = 0; i < voltageOptions.length; i += 1) {
            if (voltageOptions[i].vendors.indexOf(vKey) !== -1) {
              vendorMaxVoltages.push({ vendorId: vKey, code: CAP_VENDORS[vKey].code, maxVoltage: voltageOptions[i].voltage });
              break;
            }
          }
        });
        var allVendors = vendorMaxVoltages.map(function (vm) { return vm.vendorId; });
        var peakV = voltageOptions[0].voltage;
        var samePeak = vendorMaxVoltages.every(function (vm) { return vm.maxVoltage === peakV; });

        summaries.push({
          specId: specId,
          specName: specDef.name,
          badgeClass: specDef.badgeClass,
          dielectric: dObj.code,
          dielFamily: dObj.family,
          maxVoltage: peakV,
          maxVoltageVendors: voltageOptions[0].vendors,
          vendorMaxVoltages: vendorMaxVoltages,
          allVendors: allVendors,
          samePeakForAllVendors: samePeak,
          multiSource: allVendors.length >= 2,
          voltageOptions: voltageOptions
        });
      });
    });

    return summaries;
  }

  function buildMilSpecPin(cfg) {
    var specId = (cfg && cfg.specId) || '32535';
    var caseId = (cfg && cfg.caseId) || '0805';
    var caseObj = CAP_CASE_COLUMNS.filter(function (c) { return c.id === caseId; })[0] || CAP_CASE_COLUMNS[2];
    var pf = Number((cfg && cfg.pf) || 100000);
    var capCode = toEiaCapCode(pf);
    var tol = (cfg && cfg.tolerance) || 'K';
    var pkg = (cfg && cfg.packaging) || '';

    if (specId === 'S311P829') {
      var sizeCode = (CAP_SPECS.S311P829.sizeCodes && CAP_SPECS.S311P829.sizeCodes[caseId]) || 'E';
      var diel829 = (cfg && (cfg.dielectric === 'N' || cfg.dielectric === 'X')) ? cfg.dielectric : 'X';
      var v829 = Number((cfg && cfg.voltage) || 10);
      var vCode829 = CAP_SPECS.S311P829.voltCodes[v829] || '5';
      var term829 = (cfg && cfg.termination) || 'N';
      var rawPack = (cfg && cfg.level) || '1';
      var pack829 = (caseId === '0402' || caseId === '0603')
        ? (rawPack === '4' ? '3' : rawPack === '2' ? '1' : rawPack)
        : rawPack;
      var capCode829 = pf < 10 ? pf.toFixed(1).replace('.', 'R') : capCode;
      var pin829 = 'G311P829A' + sizeCode + diel829 + capCode829 + tol + vCode829 + term829 + pack829;
      return {
        pin: pin829,
        specId: 'S311P829',
        specLabel: 'NASA S-311-P-829 Rev K Extended-Range PME MLCC (' + caseId + ' · Size ' + sizeCode + ')',
        segments: [
          { code: 'G311P829', label: 'GSFC Spec', tone: 'blue' },
          { code: 'A', label: '100% CSAM', tone: 'gold' },
          { code: sizeCode, label: caseId + ' Case', tone: 'teal' },
          { code: diel829, label: diel829 === 'N' ? 'NPO / C0G' : 'X7R PME', tone: 'teal' },
          { code: capCode829, label: formatPf(pf), tone: 'blue' },
          { code: tol, label: 'Tolerance', tone: 'neutral' },
          { code: vCode829, label: v829 + ' VDC', tone: 'neutral' },
          { code: term829, label: 'Termination', tone: 'neutral' },
          { code: pack829, label: 'Pack / Mark', tone: 'neutral' }
        ]
      };
    }

    if (specId === '55681') {
      var cdrStyle = caseObj.cdr || 'CDR31';
      var diel55681 = (cfg && (cfg.dielectric === 'BP' || cfg.dielectric === 'BX')) ? cfg.dielectric : 'BX';
      var v55681 = Number((cfg && cfg.voltage) || 50);
      var vCode55681 = CAP_SPECS['55681'].voltCodes[v55681] || 'A';
      var term55681 = (cfg && cfg.termination) || 'Z';
      var fr55681 = (cfg && cfg.level) || 'S';
      var pin55681 = cdrStyle + diel55681 + capCode + vCode55681 + tol + term55681 + fr55681 + (pkg ? pkg : '');
      return {
        pin: pin55681,
        specId: '55681',
        specLabel: 'MIL-PRF-55681 PME Ceramic (' + (caseObj.cdrNote || cdrStyle) + ')',
        segments: [
          { code: cdrStyle, label: 'Style / Case', tone: 'blue' },
          { code: diel55681, label: 'Dielectric', tone: 'teal' },
          { code: capCode, label: formatPf(pf), tone: 'blue' },
          { code: vCode55681, label: v55681 + ' VDC', tone: 'neutral' },
          { code: tol, label: 'Tolerance', tone: 'neutral' },
          { code: term55681, label: 'Termination', tone: 'neutral' },
          { code: fr55681, label: 'FR Level', tone: 'gold' }
        ].concat(pkg ? [{ code: pkg, label: 'Packaging', tone: 'neutral' }] : [])
      };
    }

    if (specId === '55365') {
      var cwrStyle = (cfg && cfg.cwrStyle === 'CWR11') ? 'CWR11' : 'CWR29';
      var legacyCwr = { '1206': 'A', '1210': 'B', '1812': 'C', '2220': 'H' };
      var cwrCase = caseObj.cwr || (/^[ABCDEFGHX]$/.test(String(caseId).toUpperCase()) ? String(caseId).toUpperCase() : (legacyCwr[caseId] || 'A'));
      var v55365 = Number((cfg && cfg.voltage) || 25);
      var vCode55365 = CAP_SPECS['55365'].voltCodes[v55365] || 'K';
      var term55365 = (cfg && cfg.termination) || 'H';
      var fr55365 = (cfg && cfg.level) || 'C';
      var surge55365 = (cfg && cfg.surge) || 'B';
      var pin55365 = cwrStyle === 'CWR29'
        ? (cwrStyle + vCode55365 + term55365 + capCode + tol + fr55365 + cwrCase + surge55365)
        : (cwrStyle + vCode55365 + term55365 + capCode + tol + fr55365 + surge55365);
      var segs55365 = [
        { code: cwrStyle, label: 'Slash Sheet', tone: 'blue' },
        { code: vCode55365, label: v55365 + ' VDC', tone: 'teal' },
        { code: term55365, label: 'Termination', tone: 'neutral' },
        { code: capCode, label: formatPf(pf), tone: 'blue' },
        { code: tol, label: 'Tolerance', tone: 'neutral' },
        { code: fr55365, label: 'Weibull / ER', tone: 'gold' }
      ];
      if (cwrStyle === 'CWR29') segs55365.push({ code: cwrCase, label: 'Case ' + cwrCase, tone: 'teal' });
      segs55365.push({ code: surge55365, label: 'Surge Opt', tone: 'neutral' });
      return {
        pin: pin55365,
        specId: '55365',
        specLabel: 'MIL-PRF-55365 Solid Tantalum (' + cwrStyle + ')',
        segments: segs55365
      };
    }

    // Default: MIL-PRF-32535
    var slash = caseObj.slash32535 || '04';
    var diel32535 = (cfg && (cfg.dielectric === 'E1' || cfg.dielectric === 'E2')) ? cfg.dielectric : 'E2';
    var v32535 = Number((cfg && cfg.voltage) || 50);
    var vCode32535 = CAP_SPECS['32535'].voltCodes[v32535] || 'A';
    var term32535 = (cfg && cfg.termination) || 'R';
    var lvl32535 = (cfg && cfg.level) || 'T';
    var pin32535 = 'M32535' + slash + diel32535 + vCode32535 + capCode + tol + term32535 + lvl32535 + 'B' + (pkg ? pkg : '');
    var isFlex = term32535 === 'R' || term32535 === 'V';
    return {
      pin: pin32535,
      specId: '32535',
      specLabel: 'MIL-PRF-32535 BME MLCC (/' + slash + ' · ' + caseId + ')',
      segments: [
        { code: 'M32535', label: 'Base Spec', tone: 'blue' },
        { code: slash, label: caseId + ' Case', tone: 'teal' },
        { code: diel32535, label: diel32535 === 'E1' ? 'C0G / BP' : 'X7R BME', tone: 'teal' },
        { code: vCode32535, label: v32535 + ' VDC', tone: 'neutral' },
        { code: capCode, label: formatPf(pf), tone: 'blue' },
        { code: tol, label: 'Tolerance', tone: 'neutral' },
        { code: term32535, label: isFlex ? 'Flex Term' : 'Std / Dip / Au', tone: isFlex ? 'gold' : 'neutral' },
        { code: lvl32535, label: lvl32535 === 'T' ? 'Space Level T' : 'Std Level M', tone: 'gold' },
        { code: 'B', label: 'BME', tone: 'neutral' }
      ].concat(pkg ? [{ code: pkg, label: 'Pack', tone: 'neutral' }] : [])
    };
  }

  function mapColVoltageForSpec(specId, voltage) {
    if (specId !== '55365') return voltage;
    if (voltage === 6.3) return 6;
    if (voltage === 16) return 15;
    return voltage;
  }

  function getVendorCrossRefs(cfg) {
    var specId = (cfg && cfg.specId) || '32535';
    var caseId = (cfg && cfg.caseId) || '0805';
    var caseKey = specId === '55365' ? ({ '1206': 'CWR-A', '1210': 'CWR-B', '1812': 'CWR-C', '2220': 'CWR-H' }[caseId] || caseId) : caseId;
    var diel = (cfg && cfg.dielectric) || (specId === '55681' ? 'BX' : specId === '55365' ? 'TA' : 'E2');
    var voltage = Number((cfg && cfg.voltage) || 50);
    var colVolt = mapColVoltageForSpec(specId, voltage);
    var pf = Number((cfg && cfg.pf) || 100000);
    var tol = (cfg && cfg.tolerance) || 'K';
    var level = (cfg && cfg.level) || (specId === '32535' ? 'T' : 'S');
    var term = (cfg && cfg.termination) || 'R';
    var capCode = toEiaCapCode(pf);
    var caseObj = CAP_CASE_COLUMNS.filter(function (c) { return c.id === caseKey; })[0] || CAP_CASE_COLUMNS[2];
    var pinObj = buildMilSpecPin(cfg);
    var vMap = VENDOR_RANGES[specId] && VENDOR_RANGES[specId][diel] && VENDOR_RANGES[specId][diel][caseKey] && VENDOR_RANGES[specId][diel][caseKey][colVolt];

    return VENDOR_ORDER.map(function (vKey) {
      var vMeta = CAP_VENDORS[vKey];
      var bounds = vMap && vMap[vKey];
      var qualified = isPfInBounds(bounds, pf);
      var series = specId === '32535'
        ? vMeta.series32535
        : specId === '55681'
          ? vMeta.series55681
          : specId === 'S311P829'
            ? vMeta.seriesS311P829
            : vMeta.series55365;
      var vendorRef = '';
      var reason = '';

      if (qualified) {
        if (specId === '32535') {
          if (vKey === 'kemet') {
            var kemV = { 4: '7', 6.3: '9', 10: '8', 16: '4', 25: '3', 50: '5', 100: '1', 200: '2' }[voltage] || '5';
            var kemLvl = (term === 'R' || term === 'V') ? (level === 'T' ? 'V' : 'N') : level;
            var kemFin = (term === 'G' || term === 'V') ? 'G' : (term === 'D' ? 'H' : 'L');
            var kemCap = toKemetCapCode(pf);
            vendorRef = 'C' + caseId + 'K' + kemCap + tol + kemV + (diel === 'E1' ? 'E' : 'R') + kemLvl + kemFin + (bounds.flexOnly ? ' (Flex R/V req)' : '');
          } else {
            vendorRef = pinObj.pin + ' (Waffle std; add \\1 for T&R)';
          }
        } else if (specId === '55681') {
          vendorRef = pinObj.pin + ' (' + vMeta.code + '-QPL · ' + series + ')';
        } else if (specId === 'S311P829') {
          vendorRef = pinObj.pin + ' (Presidio SR · NASA S-311-P-829 Rev K QPLD)';
        } else {
          var cwrCase = caseObj.cwr || 'A';
          if (vKey === 'kemet') vendorRef = 'T429' + cwrCase + capCode + tol + String(voltage).padStart(3, '0') + level + term + '4251';
          else if (vKey === 'avx') vendorRef = 'TAZ' + cwrCase + capCode + tol + String(voltage).padStart(3, '0') + 'C' + level + 'SB0000';
          else vendorRef = pinObj.pin + '/HR (TANTAMOUNT™)';
        }
      } else {
        if (specId === '32535' && vKey === 'vishay') {
          reason = 'Vishay is not QPL-listed on MIL-PRF-32535 (QPL on MIL-PRF-55681 PME, MIL-PRF-123 & MIL-PRF-55365 Ta)';
        } else if (specId === 'S311P829' && vKey !== 'presidio') {
          reason = vMeta.name + ' is not listed for this Presidio NASA S-311-P-829 Rev K entry';
        } else if (vKey === 'presidio' && specId !== 'S311P829') {
          reason = 'Presidio matrix dataset models NASA S-311-P-829 Rev K QPLD extended-range PME parts (P)';
        } else if (specId === '55365' && vKey === 'vishay' && (!cfg || cfg.cwrStyle !== 'CWR11')) {
          reason = 'Vishay is not QPL-listed on MIL-PRF-55365/11 (CWR29); Vishay QPL covers CWR06 (/4), CWR11 (/8), CWR16 (/12) & CWR26 (/13)';
        } else if (!vMap) {
          reason = 'Not QPL-offered in ' + caseKey + ' at ' + voltage + 'V under ' + specId;
        } else if (!bounds) {
          reason = vMeta.name + ' does not list QPL coverage for ' + caseKey + ' @ ' + voltage + 'V (' + diel + ')';
        } else if (bounds.values) {
          reason = formatPf(pf) + ' is not a MIL-PRF-55365/11 QPL rating in ' + caseKey + ' @ ' + voltage + 'V (QPL range ' + formatPf(bounds.min) + '–' + formatPf(bounds.max) + ')';
        } else if (bounds.exclude && bounds.exclude.indexOf(pf) !== -1) {
          reason = formatPf(pf) + ' is omitted from ' + vMeta.name + ' ' + caseKey + ' @ ' + voltage + 'V QPL table';
        } else if (pf > bounds.max) {
          reason = 'Exceeds ' + vMeta.name + ' QPL max (' + formatPf(bounds.max) + ') for ' + caseKey + ' @ ' + voltage + 'V';
        } else {
          reason = 'Below ' + vMeta.name + ' QPL min (' + formatPf(bounds.min) + ') for ' + caseKey + ' @ ' + voltage + 'V';
        }
      }

      return {
        vendorId: vKey,
        code: vMeta.code,
        name: vMeta.name,
        cage: vMeta.cage,
        series: series,
        qualified: qualified,
        flexOnly: Boolean(bounds && bounds.flexOnly),
        maxCapPf: bounds ? bounds.max : 0,
        vendorRef: vendorRef,
        reason: reason,
        strength: vMeta.strength
      };
    });
  }

  function maxCapAcrossVendors(specId, diel, caseId, voltage) {
    var vMap = VENDOR_RANGES[specId] && VENDOR_RANGES[specId][diel] && VENDOR_RANGES[specId][diel][caseId] && VENDOR_RANGES[specId][diel][caseId][voltage];
    if (!vMap) return 0;
    var best = 0;
    VENDOR_ORDER.forEach(function (v) {
      if (vMap[v] && vMap[v].max > best) best = vMap[v].max;
    });
    return best;
  }

  var CASE_HEIGHT_MM = {
    '0402': 0.55,
    '0603': 0.87,
    '0805': 1.35,
    '1206': 1.70,
    '1210': 2.50,
    '1812': 2.80,
    '2220': 2.80,
    'CWR-A': 1.27,
    'CWR-B': 1.27,
    'CWR-C': 1.27,
    'CWR-D': 1.27,
    'CWR-E': 1.27,
    'CWR-F': 1.78,
    'CWR-G': 2.79,
    'CWR-H': 2.79,
    'CWR-X': 2.74
  };

  var ESL_NH_MLCC = {
    '0402': 0.40,
    '0603': 0.55,
    '0805': 0.75,
    '1206': 1.00,
    '1210': 1.20,
    '1812': 1.50,
    '2220': 1.80
  };

  var ESL_NH_TA = {
    '1206': 1.80,
    '1210': 2.10,
    '1812': 2.40,
    '2220': 2.80,
    'CWR-A': 1.40,
    'CWR-B': 1.60,
    'CWR-C': 1.80,
    'CWR-D': 1.70,
    'CWR-E': 1.90,
    'CWR-F': 2.10,
    'CWR-G': 2.40,
    'CWR-H': 2.60,
    'CWR-X': 2.80
  };

  function calcDcBiasRetention(specId, diel, caseId, ratedV, pf, vRatio) {
    var r = Math.max(0, Number(vRatio) || 0);
    if (diel === 'E1' || diel === 'BP' || diel === 'N' || specId === '55365' || diel === 'TA') {
      return 100;
    }
    if (specId === '55681' && diel === 'BX') {
      return Math.max(75, Math.min(100, Math.round(100 - 20 * Math.pow(Math.min(r, 1.25), 1.4))));
    }
    if (specId === 'S311P829' && diel === 'X') {
      var pmeMax = maxCapAcrossVendors('S311P829', 'X', caseId, ratedV) || pf || 100000;
      var pmeFill = Math.min(1, Math.max(0.2, Math.log10(Math.max(100, pf || 1000)) / Math.log10(Math.max(1000, pmeMax))));
      return Math.max(45, Math.min(100, Math.round(100 - (18 + 20 * pmeFill) * Math.pow(Math.min(r, 1.25), 1.3))));
    }
    var colMax = maxCapAcrossVendors('32535', 'E2', caseId, ratedV) || pf || 100000;
    var fill = Math.min(1, Math.max(0.25, Math.log10(Math.max(100, pf || 1000)) / Math.log10(Math.max(1000, colMax))));
    var dropMax = 28 + 30 * fill;
    return Math.max(25, Math.min(100, Math.round(100 - dropMax * Math.pow(Math.min(r, 1.25), 1.35))));
  }

  function computeOperatingMetrics(cfg, op) {
    var c = cfg || {};
    var o = op || {};
    var specId = c.specId || '32535';
    var caseId = c.caseId || '0805';
    var diel = c.dielectric || (specId === '55681' ? 'BX' : specId === '55365' ? 'TA' : 'E2');
    var ratedV = Math.max(1, Number(c.voltage) || 50);
    var pf = Math.max(1, Number(c.pf) || 100000);
    var appliedV = o.appliedV == null ? Math.round(ratedV * 0.5) : Math.max(0, Number(o.appliedV) || 0);
    var tempC = o.tempC == null ? 85 : Number(o.tempC);
    var tier = o.tier || 'space_l1';

    var vRatio = appliedV / ratedV;
    var deratingPct = +(vRatio * 100).toFixed(1);
    var limitPct = tier === 'space_l1' ? 50 : (tier === 'space_l2' ? (specId === '55365' ? 50 : 60) : 75);
    var deratingStatus = deratingPct > limitPct ? 'FAIL' : (deratingPct > limitPct - 10 ? 'MARGINAL' : 'PASS');

    var minSeriesOhm = 0;
    if (specId === '55365') {
      minSeriesOhm = tier === 'space_l1'
        ? +Math.max(1.0, 0.3 * appliedV).toFixed(2)
        : +Math.max(0.5, 0.15 * appliedV).toFixed(2);
    }

    var dcBiasRetPct = calcDcBiasRetention(specId, diel, caseId, ratedV, pf, vRatio);
    var tempShiftPct = 0;
    if (diel === 'E2' || diel === 'BX' || diel === 'X') {
      tempShiftPct = Math.max(-12, Math.min(0, Math.round(-0.0022 * Math.pow(tempC - 25, 2))));
    } else if (specId === '55365' || diel === 'TA') {
      tempShiftPct = Math.max(-8, Math.min(10, Math.round((tempC - 25) * 0.08)));
    }

    var effectiveCapPf = Math.max(1, Math.round(pf * (dcBiasRetPct / 100) * (1 + tempShiftPct / 100)));
    var eslNh = specId === '55365' ? (ESL_NH_TA[caseId] || 2.1) : (ESL_NH_MLCC[caseId] || 0.85);
    var srfMhz = +(1 / (2 * Math.PI * Math.sqrt((eslNh * 1e-9) * (effectiveCapPf * 1e-12))) / 1e6).toFixed(2);
    var esrMohm = specId === '55365'
      ? Math.max(90, Math.round((c.cwrStyle === 'CWR11' ? 4200 : 1900) / Math.pow(Math.max(0.22, pf / 1e6), 0.45)))
      : Math.max(4, Math.min(850, Math.round(18000 / Math.sqrt(Math.max(100, pf)))));
    var heightMm = CASE_HEIGHT_MM[caseId] || 1.7;

    var biasCurve = [];
    for (var pct = 0; pct <= 100; pct += 10) {
      var vr = pct / 100;
      biasCurve.push({
        vPct: pct,
        vVolts: +(ratedV * vr).toFixed(1),
        retSelected: calcDcBiasRetention(specId, diel, caseId, ratedV, pf, vr),
        ret32535: calcDcBiasRetention('32535', 'E2', caseId, ratedV, pf, vr),
        ret55681: calcDcBiasRetention('55681', 'BX', caseId, ratedV, pf, vr),
        ret55365: 100
      });
    }

    var warnings = [];
    if (deratingStatus === 'FAIL') {
      warnings.push('Voltage derating FAIL: ' + appliedV + 'V is ' + deratingPct + '% of ' + ratedV + 'V rated (limit ' + limitPct + '% for ' + tier.replace('_', ' ').toUpperCase() + '). Step up voltage rating or derate rail.');
    } else if (deratingStatus === 'MARGINAL') {
      warnings.push('Derating within 10% of ' + limitPct + '% ceiling (' + deratingPct + '%); verify transient + ripple peaks stay bounded.');
    }
    if (dcBiasRetPct < 70) {
      warnings.push('High BME X7R DC-bias loss: effective capacitance drops to ' + dcBiasRetPct + '% (' + formatPf(effectiveCapPf) + ' vs ' + formatPf(pf) + ' nominal). Consider next larger case or higher WVDC.');
    }
    if (specId === '55365') {
      warnings.push('Solid MnO₂ Ta requires ≥' + minSeriesOhm + ' Ω series impedance + Surge Option ' + (tier === 'space_l1' ? 'C' : 'B/C') + ' to prevent turn-on surge ignition.');
    }
    if (specId === '32535' && (caseId === '1210' || caseId === '1812' || caseId === '2220') && c.termination && c.termination !== 'R' && c.termination !== 'V') {
      warnings.push('Flex-crack advisory: large BME case (' + caseId + ') should specify Flexible Termination (Code R or V; mandatory in KEMET 1812 / 100V / 2220 50V) unless PCB is flex-isolated.');
    }
    if (specId === 'S311P829' && (c.termination === 'P' || c.termination === 'H')) {
      warnings.push('S-311-P-829 Sec 1.2.3: Termination "' + c.termination + '" (PdAg / Thick-Film Au) is for conductive epoxy / wire-bond attach ONLY — use Termination N (Ni-SnPb) for eutectic solder.');
    }

    return {
      specId: specId,
      caseId: caseId,
      dielectric: diel,
      ratedV: ratedV,
      appliedV: appliedV,
      tempC: tempC,
      tier: tier,
      deratingPct: deratingPct,
      limitPct: limitPct,
      deratingStatus: deratingStatus,
      minSeriesOhm: minSeriesOhm,
      dcBiasRetPct: dcBiasRetPct,
      tempShiftPct: tempShiftPct,
      nominalCapPf: pf,
      effectiveCapPf: effectiveCapPf,
      eslNh: eslNh,
      srfMhz: srfMhz,
      esrMohm: esrMohm,
      heightMm: heightMm,
      biasCurve: biasCurve,
      warnings: warnings
    };
  }

  function computeImpedanceAtFreq(metrics, freqHz) {
    var m = metrics || {};
    var r = Math.max(0.0005, (Number(m.esrMohm) || 20) * 1e-3);
    var l = Math.max(1e-11, (Number(m.eslNh) || 1.0) * 1e-9);
    var c = Math.max(1e-15, (Number(m.effectiveCapPf || m.nominalCapPf) || 100000) * 1e-12);
    var f = Math.max(1, Number(freqHz) || 1e6);
    var w = 2 * Math.PI * f;
    var x = w * l - 1 / (w * c);
    var zOhm = Math.sqrt(r * r + x * x);
    return {
      freqHz: f,
      zOhm: zOhm,
      zMohm: +(zOhm * 1000).toFixed(2),
      phaseDeg: +(Math.atan2(x, r) * 180 / Math.PI).toFixed(1)
    };
  }

  function computeImpedanceCurve(metrics) {
    var m = metrics || {};
    var l = Math.max(1e-11, (Number(m.eslNh) || 1.0) * 1e-9);
    var c = Math.max(1e-15, (Number(m.effectiveCapPf || m.nominalCapPf) || 100000) * 1e-12);
    var srfHz = 1 / (2 * Math.PI * Math.sqrt(l * c));
    var freqs = [];
    for (var i = 0; i <= 60; i += 1) {
      freqs.push(Math.pow(10, 3 + (i / 60) * 6));
    }
    if (srfHz >= 1e3 && srfHz <= 1e9) {
      freqs.push(srfHz);
    }
    freqs.sort(function (a, b) { return a - b; });
    return freqs.map(function (f) { return computeImpedanceAtFreq(m, f); });
  }

  function formatOhms(zOhm) {
    var z = Math.max(0, Number(zOhm) || 0);
    if (z < 1) return (z * 1000).toFixed(z * 1000 < 10 ? 1 : 0) + ' mΩ';
    if (z < 1000) return z.toFixed(z < 10 ? 2 : 1) + ' Ω';
    return (z / 1000).toFixed(z < 10000 ? 2 : 1) + ' kΩ';
  }

  var TRADE_FACTORS = [
    { id: 'derating', label: 'Derating Margin', shortLabel: 'Derating', color: '#10b981' },
    { id: 'density', label: 'Size & C/V Density', shortLabel: 'Size / C-V', color: '#3b82f6' },
    { id: 'performance', label: 'ESR / ESL & RF Perf', shortLabel: 'ESR / ESL', color: '#8b5cf6' },
    { id: 'cost', label: 'Est. Relative Cost', shortLabel: 'Est. Cost', color: '#f59e0b' },
    { id: 'supply', label: 'QPL Multi-Source', shortLabel: 'Multi-Src', color: '#06b6d4' }
  ];

  var TRADE_PRESETS = [
    { id: 'balanced', label: 'Balanced Space', weights: { derating: 25, density: 25, performance: 25, cost: 15, supply: 10 } },
    { id: 'smallest', label: 'Smallest Footprint (C/V)', weights: { derating: 15, density: 45, performance: 20, cost: 10, supply: 10 } },
    { id: 'rf_pdn', label: 'Lowest ESR / ESL (PDN/RF)', weights: { derating: 15, density: 15, performance: 50, cost: 10, supply: 10 } },
    { id: 'reliability', label: 'Max Reliability & Derating', weights: { derating: 45, density: 10, performance: 20, cost: 5, supply: 20 } },
    { id: 'cost_supply', label: 'Lowest Cost & Multi-Source', weights: { derating: 15, density: 15, performance: 15, cost: 30, supply: 25 } }
  ];

  function estimateRelativeCostIndex(cfg, col, vendors) {
    var specId = (cfg && cfg.specId) || '32535';
    var ratedV = Math.max(1, Number(cfg && cfg.voltage) || 50);
    var base = 1.0;
    if (specId === '32535') {
      base = (cfg && (cfg.termination === 'R' || cfg.termination === 'V')) ? 1.2 : 1.0;
    } else if (specId === '55681') {
      base = 1.65;
    } else if (specId === '55365') {
      base = (cfg && (cfg.surge === 'C' || cfg.level === 'T')) ? 2.5 : 2.15;
    } else if (specId === 'S311P829') {
      base = 2.85;
    }
    var volMm3 = Math.max(1, (col && col.volMm3) || 1);
    var volMult = 1 + 0.22 * Math.log10(volMm3);
    var voltMult = ratedV >= 200 ? 1.25 : (ratedV >= 100 ? 1.12 : 1.0);
    var vCount = Array.isArray(vendors) ? vendors.length : 1;
    var srcMult = vCount <= 1 ? 1.18 : (vCount >= 3 ? 0.92 : 1.0);
    var idx = +(base * volMult * voltMult * srcMult).toFixed(2);
    var tier = idx <= 1.55 ? '$' : (idx <= 2.35 ? '$$' : (idx <= 3.3 ? '$$$' : '$$$$'));
    return { index: idx, tier: tier };
  }

  function normalizeTradeWeights(rawWeights) {
    var defaults = TRADE_PRESETS[0].weights;
    var src = rawWeights || defaults;
    var sum = 0;
    var vals = {};
    TRADE_FACTORS.forEach(function (f) {
      var v = src[f.id] == null ? defaults[f.id] : Number(src[f.id]);
      if (!isFinite(v) || v < 0) v = 0;
      vals[f.id] = v;
      sum += v;
    });
    var out = {};
    if (sum <= 0) {
      TRADE_FACTORS.forEach(function (f) { out[f.id] = 0.2; });
      return out;
    }
    TRADE_FACTORS.forEach(function (f) { out[f.id] = vals[f.id] / sum; });
    return out;
  }

  function scoreTradeCandidates(candidates, targetPf, rawWeights) {
    var list = (candidates || []).slice();
    if (!list.length) return [];
    var nw = normalizeTradeWeights(rawWeights);
    var weightsPct = {};
    TRADE_FACTORS.forEach(function (f) {
      weightsPct[f.id] = Math.round(nw[f.id] * 100);
    });

    var volLogs = list.map(function (c) { return Math.log10(Math.max(0.25, c.volMm3 || 1)); });
    var volMinLog = Math.min.apply(null, volLogs);
    var volMaxLog = Math.max.apply(null, volLogs);
    var cvLogs = list.map(function (c) {
      var effUf = Math.max(1e-6, (c.metrics.effectiveCapPf || 1) / 1e6);
      var cvDens = (effUf * c.metrics.ratedV) / Math.max(0.25, c.volMm3 || 1);
      return Math.log10(Math.max(1e-6, cvDens));
    });
    var cvMinLog = Math.min.apply(null, cvLogs);
    var cvMaxLog = Math.max.apply(null, cvLogs);
    var maxPossibleVolLog = Math.log10(102.73 / 0.25);

    var minEsr = Math.min.apply(null, list.map(function (c) { return c.metrics.esrMohm; }));
    var minEsl = Math.min.apply(null, list.map(function (c) { return c.metrics.eslNh; }));
    var minVol = Math.min.apply(null, list.map(function (c) { return c.volMm3; }));

    list.forEach(function (item, idx) {
      var m = item.metrics;
      var vendors = item.vendors || [];
      var col = CAP_CASE_COLUMNS.filter(function (c) { return c.id === item.caseId; })[0] || { volMm3: item.volMm3 || 8.19 };
      var costInfo = item.costIndex != null && item.costTier
        ? { index: item.costIndex, tier: item.costTier }
        : estimateRelativeCostIndex(item.cfg, col, vendors);
      item.costIndex = costInfo.index;
      item.costTier = costInfo.tier;

      var headroom = Math.max(0, Math.min(1, (m.limitPct - m.deratingPct) / Math.max(1, m.limitPct)));
      var derBase = m.deratingStatus === 'PASS' ? (50 + 45 * headroom) : (22 + 22 * headroom);
      if (item.dielectric === 'E1' || item.dielectric === 'BP' || item.dielectric === 'N') derBase += 5;
      if (item.specId === '55365') derBase -= 8;
      if ((item.qty || 1) > 1) derBase -= 2 * ((item.qty || 1) - 1);
      var sDer = Math.max(5, Math.min(100, Math.round(derBase)));

      var volLog = volLogs[idx];
      var volAbs = 100 - 82 * (Math.log10(Math.max(0.25, item.volMm3 || 0.25) / 0.25) / maxPossibleVolLog);
      var volRel = volMaxLog > volMinLog ? (100 - 80 * ((volLog - volMinLog) / (volMaxLog - volMinLog))) : 90;
      var cvRel = cvMaxLog > cvMinLog ? (25 + 75 * ((cvLogs[idx] - cvMinLog) / (cvMaxLog - cvMinLog))) : 80;
      var sDens = Math.max(5, Math.min(100, Math.round(0.45 * volRel + 0.35 * volAbs + 0.20 * cvRel)));

      var esrScore = 100 - 88 * (Math.log10(Math.max(4, m.esrMohm) / 4) / Math.log10(4500 / 4));
      var eslClamped = Math.max(0.4, Math.min(2.8, m.eslNh));
      var eslScore = 100 - 82 * ((eslClamped - 0.4) / 2.4);
      var retPenalty = (targetPf > 0 && m.effectiveCapPf < targetPf)
        ? Math.min(20, (1 - (m.effectiveCapPf / targetPf)) * 40)
        : 0;
      var retScore = Math.max(10, Math.min(100, m.dcBiasRetPct - retPenalty));
      var sPerf = Math.max(5, Math.min(100, Math.round(0.40 * esrScore + 0.35 * eslScore + 0.25 * retScore)));

      var sCost = Math.max(10, Math.min(100, Math.round(100 - 90 * (Math.log10(Math.max(1.0, costInfo.index)) / Math.log10(5.5)))));

      var sSupRaw = (vendors.length >= 3 ? 100 : (vendors.length === 2 ? 82 : 38)) + ((item.specId === '32535' || item.specId === '55681') ? 6 : 0);
      var sSup = Math.max(10, Math.min(100, Math.round(sSupRaw)));

      var scores = { derating: sDer, density: sDens, performance: sPerf, cost: sCost, supply: sSup };
      var contrib = {};
      var total = 0;
      TRADE_FACTORS.forEach(function (f) {
        var cVal = +(nw[f.id] * scores[f.id]).toFixed(1);
        contrib[f.id] = cVal;
        total += nw[f.id] * scores[f.id];
      });
      var totalScore = Math.max(0, Math.min(100, Math.round(total)));

      var highlights = [];
      if (m.esrMohm <= minEsr * 1.15 && m.eslNh <= minEsl * 1.15) {
        highlights.push('Lowest ESR/ESL (' + m.esrMohm + ' mΩ · ' + m.eslNh + ' nH)');
      } else if (m.esrMohm <= minEsr * 1.15) {
        highlights.push('Lowest ESR (' + m.esrMohm + ' mΩ)');
      }
      if (item.volMm3 <= minVol * 1.02) {
        highlights.push('Smallest case (' + item.caseId + ' · ' + item.volMm3 + ' mm³)');
      }
      if (m.deratingStatus === 'PASS' && m.deratingPct <= m.limitPct * 0.6) {
        highlights.push('High margin (' + m.deratingPct + '% derating PASS)');
      } else {
        highlights.push(m.deratingPct + '% derating ' + m.deratingStatus);
      }
      if (vendors.length >= 3) highlights.push(vendors.length + '-vendor QPL (' + costInfo.tier + ')');
      else if (vendors.length === 2) highlights.push('Dual-source (' + costInfo.tier + ')');
      else highlights.push('Sole-source (' + costInfo.tier + ')');

      item.trade = {
        scores: scores,
        contrib: contrib,
        weightsPct: weightsPct,
        totalScore: totalScore,
        reason: highlights.slice(0, 3).join(' · ')
      };
    });

    list.sort(function (a, b) {
      if (b.trade.totalScore !== a.trade.totalScore) return b.trade.totalScore - a.trade.totalScore;
      if (Boolean(a.exactNominalMatch) !== Boolean(b.exactNominalMatch)) return a.exactNominalMatch ? -1 : 1;
      if (a.volMm3 !== b.volMm3) return a.volMm3 - b.volMm3;
      if (a.multiSource !== b.multiSource) return a.multiSource ? -1 : 1;
      return a.pf - b.pf;
    });

    list.forEach(function (item, idx) { item.rank = idx + 1; });
    return list;
  }

  function findMatchingCapacitors(req) {
    var r = req || {};
    var targetUf = Math.max(0.000001, Number(r.targetUf != null ? r.targetUf : r.minEffUf) || 0.47);
    var targetPf = Math.round(targetUf * 1e9) / 1e3;
    var capMatchMode = r.capMatchMode === 'effective' ? 'effective' : 'nominal';
    var railV = Math.max(0.5, Number(r.railV) || 12);
    var maxCaseId = r.maxCaseId || 'all';
    var tier = r.tier || 'space_l1';
    var multiSourceOnly = Boolean(r.multiSourceOnly);
    var allowTantalum = r.allowTantalum !== false;
    var requireC0g = Boolean(r.requireC0g);
    var maxCaseCol = CAP_CASE_COLUMNS.filter(function (c) { return c.id === maxCaseId; })[0];
    var maxVol = maxCaseCol ? maxCaseCol.volMm3 : Infinity;
    var maxParallel = Math.max(1, Math.min(4, Math.round(Number(r.maxParallel) || 1)));
    var nwTie = normalizeTradeWeights(r.weights);

    var bestByGroup = {};
    SPEC_ORDER.forEach(function (specId) {
      if (specId === '55365' && !allowTantalum) return;
      var specDef = CAP_SPECS[specId];
      specDef.dielectrics.forEach(function (dObj) {
        if (requireC0g && dObj.family !== 'C0G') return;
        CAP_CASE_COLUMNS.forEach(function (col) {
          if (col.volMm3 > maxVol) return;
          if (specId === '55681' && !col.cdr) return;
          if (specId === '55365' && !col.cwr) return;
          if (specId === 'S311P829' && !col.s311Code) return;
          var key = specId + '_' + dObj.code + '_' + col.id;
          var volts = getAvailableVoltagesForSpec(specId, col.id);
          var allowParThisSpec = maxParallel > 1 && specId !== '55365';

          for (var vi = 0; vi < volts.length; vi++) {
            var v = volts[vi];
            var colV = mapColVoltageForSpec(specId, v);
            for (var pi = 0; pi < CAP_VALUES_PF.length; pi++) {
              var pf = CAP_VALUES_PF[pi];
              var maxMultHere = allowParThisSpec ? maxParallel : 1;
              if (capMatchMode === 'nominal' && (pf * maxMultHere) + 1e-6 < targetPf) continue;
              var av = getCellAvailability(col.id, colV, pf, {
                specs: (function () { var s = {}; s[specId] = true; return s; })(),
                vendors: { kemet: true, avx: true, vishay: true, presidio: true },
                dielectric: 'all'
              }).filter(function (item) { return item.dielectric === dObj.code; });
              if (!av.length) continue;
              var vendors = av[0].vendors;
              if (multiSourceOnly && vendors.length < 2) continue;

              var candidateCfg = {
                specId: specId,
                caseId: col.id,
                dielectric: dObj.code,
                voltage: v,
                pf: pf,
                tolerance: 'K',
                termination: specId === '55365' ? 'H' : (specId === '55681' ? 'Z' : (specId === 'S311P829' ? 'N' : 'R')),
                level: specId === '32535' ? 'T' : (specId === 'S311P829' ? '1' : (specId === '55365' ? (tier === 'space_l1' ? 'T' : 'C') : 'S')),
                cwrStyle: 'CWR29',
                surge: tier === 'space_l1' ? 'C' : 'B'
              };
              var metrics = computeOperatingMetrics(candidateCfg, { appliedV: railV, tempC: 85, tier: tier });
              if (metrics.deratingStatus === 'FAIL') continue;

              var costInfo = estimateRelativeCostIndex(candidateCfg, col, vendors);
              var builtPin = buildMilSpecPin(candidateCfg).pin;

              var tryQtyList = [1];
              if (allowParThisSpec) {
                for (var q = 2; q <= maxParallel; q += 1) {
                  var prevQOk = capMatchMode === 'effective'
                    ? (metrics.effectiveCapPf * (q - 1) + 1e-6 >= targetPf)
                    : (pf * (q - 1) + 1e-6 >= targetPf);
                  var curQOk = capMatchMode === 'effective'
                    ? (metrics.effectiveCapPf * q + 1e-6 >= targetPf)
                    : (pf * q + 1e-6 >= targetPf);
                  if (curQOk && !prevQOk) {
                    tryQtyList.push(q);
                    break;
                  }
                }
              }

              tryQtyList.forEach(function (qty) {
                var bankNomPf = pf * qty;
                var bankEffPf = metrics.effectiveCapPf * qty;
                var bankOk = capMatchMode === 'effective' ? (bankEffPf + 1e-6 >= targetPf) : (bankNomPf + 1e-6 >= targetPf);
                if (!bankOk) return;
                var bankVol = +(col.volMm3 * qty).toFixed(2);

                var bankMetrics = metrics;
                var bankCostIdx = costInfo.index;
                var bankCostTier = costInfo.tier;
                if (qty > 1) {
                  var bankEsr = Math.max(1, +(metrics.esrMohm / qty).toFixed(1));
                  var bankEsl = +(metrics.eslNh / Math.pow(qty, 0.85)).toFixed(2);
                  var bankSrf = +(1 / (2 * Math.PI * Math.sqrt((bankEsl * 1e-9) * (bankEffPf * 1e-12))) / 1e6).toFixed(2);
                  bankMetrics = Object.assign({}, metrics, {
                    nominalCapPf: bankNomPf,
                    effectiveCapPf: bankEffPf,
                    esrMohm: bankEsr,
                    eslNh: bankEsl,
                    srfMhz: bankSrf
                  });
                  bankCostIdx = +(costInfo.index * qty * 0.94).toFixed(2);
                  bankCostTier = bankCostIdx <= 1.55 ? '$' : (bankCostIdx <= 2.35 ? '$$' : (bankCostIdx <= 3.3 ? '$$$' : '$$$$'));
                }

                var headroomTie = Math.max(0, Math.min(1, (bankMetrics.limitPct - bankMetrics.deratingPct) / Math.max(1, bankMetrics.limitPct)));
                var derTie = bankMetrics.deratingStatus === 'PASS' ? (50 + 45 * headroomTie) : (22 + 22 * headroomTie);
                var supTie = vendors.length >= 3 ? 100 : (vendors.length === 2 ? 82 : 38);
                var costTie = Math.max(10, Math.min(100, 100 - 90 * (Math.log10(Math.max(1.0, bankCostIdx)) / Math.log10(5.5))));
                var qualScore = nwTie.derating * derTie + nwTie.performance * bankMetrics.dcBiasRetPct + nwTie.supply * supTie + nwTie.cost * costTie;

                var grpKey = qty > 1 ? (key + '_par') : key;
                var prev = bestByGroup[grpKey];
                var isBetter = !prev || bankNomPf < prev.pf || (bankNomPf === prev.pf && qualScore > prev._qualScore);
                if (isBetter) {
                  bestByGroup[grpKey] = {
                    specId: specId,
                    specName: specDef.name,
                    caseId: col.id,
                    qty: qty,
                    unitPf: pf,
                    unitVolMm3: col.volMm3,
                    volMm3: bankVol,
                    dielectric: dObj.code,
                    voltage: v,
                    pf: bankNomPf,
                    exactNominalMatch: Math.abs(bankNomPf - targetPf) <= 1e-3,
                    meetsEffectiveCap: bankEffPf + 1e-6 >= targetPf,
                    vendors: vendors,
                    multiSource: vendors.length >= 2,
                    costIndex: bankCostIdx,
                    costTier: bankCostTier,
                    pin: builtPin,
                    displayPin: qty > 1 ? (qty + '× ' + builtPin) : builtPin,
                    cfg: candidateCfg,
                    metrics: bankMetrics,
                    _qualScore: qualScore
                  };
                }
              });
            }
          }
        });
      });
    });

    var groupList = Object.keys(bestByGroup).map(function (k) {
      var item = bestByGroup[k];
      delete item._qualScore;
      return item;
    });
    return scoreTradeCandidates(groupList, targetPf, r.weights).slice(0, 8);
  }

  function buildTradeStudyReportData(req, matches) {
    var r = req || {};
    var targetUf = Math.max(0.000001, Number(r.targetUf != null ? r.targetUf : r.minEffUf) || 0.47);
    var targetPf = Math.round(targetUf * 1e9) / 1e3;
    var capMatchMode = r.capMatchMode === 'effective' ? 'effective' : 'nominal';
    var railV = Math.max(0.5, Number(r.railV) || 12);
    var maxCaseId = r.maxCaseId || 'all';
    var tier = r.tier || 'space_l1';
    var maxParallel = Math.max(1, Math.min(4, Math.round(Number(r.maxParallel) || 1)));
    var tierLabel = tier === 'space_l1'
      ? 'EEE-INST-002 L1 Space (50% Derating)'
      : (tier === 'space_l2' ? 'EEE-INST-002 L2 (60% MLCC / 50% Ta)' : 'Hi-Rel Military (75% Derating)');
    var list = Array.isArray(matches) ? matches.slice() : findMatchingCapacitors(r);
    var nw = normalizeTradeWeights(r.weights);
    var weightsPct = {};
    TRADE_FACTORS.forEach(function (f) { weightsPct[f.id] = Math.round(nw[f.id] * 100); });
    var presetMatch = TRADE_PRESETS.filter(function (pr) { return pr.id === r.tradePreset; })[0];
    var presetLabel = presetMatch ? presetMatch.label : (r.tradePreset === 'custom' ? 'Custom Weighting' : TRADE_PRESETS[0].label);

    var winner = list[0] || null;
    var second = list[1] || null;
    var marginOverSecond = (winner && second) ? (winner.trade.totalScore - second.trade.totalScore) : null;

    var axisLeaders = TRADE_FACTORS.map(function (f) {
      var best = null;
      list.forEach(function (cand) {
        if (!best || cand.trade.scores[f.id] > best.trade.scores[f.id]) best = cand;
      });
      var metricStr = '—';
      if (best) {
        if (f.id === 'derating') metricStr = best.metrics.deratingPct + '% (' + best.metrics.deratingStatus + ')';
        else if (f.id === 'density') metricStr = ((best.qty || 1) > 1 ? (best.qty + 'x ') : '') + best.caseId + ' (' + best.volMm3 + ' mm3)';
        else if (f.id === 'performance') metricStr = best.metrics.esrMohm + ' mOhm | ' + best.metrics.eslNh + ' nH';
        else if (f.id === 'cost') metricStr = best.costTier + ' (' + best.costIndex + 'x)';
        else if (f.id === 'supply') metricStr = best.vendors.length + ' QPL';
      }
      return {
        factorId: f.id,
        label: f.label,
        shortLabel: f.shortLabel,
        color: f.color,
        weightPct: weightsPct[f.id],
        leaderPin: best ? (best.displayPin || best.pin) : 'N/A',
        leaderSpec: best ? (((best.qty || 1) > 1 ? (best.qty + 'x ') : '') + best.specId + ' ' + best.caseId) : 'N/A',
        score: best ? best.trade.scores[f.id] : 0,
        metricStr: metricStr
      };
    });

    var executiveNarrative = '';
    if (winner) {
      var winLabel = winner.displayPin || winner.pin;
      var fitPhrase = winner.exactNominalMatch
        ? ('matches the exact ' + formatPf(targetPf) + ' target')
        : ('exceeds the ' + formatPf(targetPf) + ' requirement at ' + formatPf(winner.pf) + ' nominal');
      var effPhrase = winner.meetsEffectiveCap
        ? ('delivers ' + formatPf(winner.metrics.effectiveCapPf) + ' effective capacitance at ' + railV + 'V (' + winner.metrics.dcBiasRetPct + '% DC-bias retention), satisfying strict effective C targets')
        : ('delivers ' + formatPf(winner.metrics.effectiveCapPf) + ' effective capacitance under ' + railV + 'V DC bias (' + winner.metrics.dcBiasRetPct + '% retention)');
      var marginPhrase = marginOverSecond === null
        ? 'It is the sole qualified option under the active filters.'
        : (marginOverSecond === 0
          ? ('It ties runner-up ' + (second.displayPin || second.pin) + ' at ' + winner.trade.totalScore + '/100 and wins the tie-break on footprint/exact fit.')
          : ('It outscores runner-up ' + (second.displayPin || second.pin) + ' (' + second.trade.totalScore + '/100) by +' + marginOverSecond + ' composite points.'));
      var weightedOrder = TRADE_FACTORS.slice().sort(function (a, b) { return nw[b.id] - nw[a.id]; });
      var topDim = weightedOrder[0];
      var secDim = weightedOrder[1];
      executiveNarrative = winLabel + ' (' + winner.specId + ' ' + winner.dielectric + ', Case ' + ((winner.qty || 1) > 1 ? (winner.qty + 'x ' + winner.caseId) : winner.caseId) + ', ' + winner.voltage + 'V) ranks #1 at ' + winner.trade.totalScore + '/100 under "' + presetLabel + '". It ' + fitPhrase + ', ' + effPhrase + ', and operates at ' + winner.metrics.deratingPct + '% voltage stress (' + winner.metrics.deratingStatus + '). ' + marginPhrase + ' Top weighted drivers: ' + topDim.label + ' (' + winner.trade.scores[topDim.id] + '/100, ' + winner.trade.contrib[topDim.id] + ' pts) and ' + secDim.label + ' (' + winner.trade.scores[secDim.id] + '/100, ' + winner.trade.contrib[secDim.id] + ' pts).';
    }

    function comparePair(label, a, b) {
      var gains = [];
      var tradeoffs = [];
      TRADE_FACTORS.forEach(function (f) {
        var deltaPts = +(a.trade.contrib[f.id] - b.trade.contrib[f.id]).toFixed(1);
        var deltaRaw = a.trade.scores[f.id] - b.trade.scores[f.id];
        if (deltaPts > 0.2 || deltaRaw >= 3) gains.push(f.shortLabel + ' (+' + deltaPts + ' weighted pts / ' + a.trade.scores[f.id] + ' vs ' + b.trade.scores[f.id] + ')');
        else if (deltaPts < -0.2 || deltaRaw <= -3) tradeoffs.push(f.shortLabel + ' (' + deltaPts + ' weighted pts / ' + a.trade.scores[f.id] + ' vs ' + b.trade.scores[f.id] + ')');
      });
      var aCase = ((a.qty || 1) > 1 ? (a.qty + 'x ') : '') + a.caseId;
      var bCase = ((b.qty || 1) > 1 ? (b.qty + 'x ') : '') + b.caseId;
      var physSummary = aCase + ' (' + a.volMm3 + ' mm3) vs ' + bCase + ' (' + b.volMm3 + ' mm3) | ESR ' + a.metrics.esrMohm + ' vs ' + b.metrics.esrMohm + ' mOhm | ESL ' + a.metrics.eslNh + ' vs ' + b.metrics.eslNh + ' nH | C_eff ' + formatPf(a.metrics.effectiveCapPf) + ' vs ' + formatPf(b.metrics.effectiveCapPf) + ' | Cost ' + a.costTier + ' vs ' + b.costTier + ' | QPL ' + a.vendors.length + ' vs ' + b.vendors.length;
      return {
        title: label + ': ' + (a.displayPin || a.pin) + ' (' + a.trade.totalScore + ' pts) vs #' + b.rank + ' ' + (b.displayPin || b.pin) + ' (' + b.trade.totalScore + ' pts)',
        scoreDelta: a.trade.totalScore - b.trade.totalScore,
        advantages: gains.length ? gains.join(', ') : 'Balanced parity across weighted axes',
        tradeoffs: tradeoffs.length ? tradeoffs.join(', ') : 'No weighted disadvantage vs challenger',
        physicalDelta: physSummary
      };
    }

    var headToHead = [];
    if (winner && second) {
      headToHead.push(comparePair('Primary Comparison (#1 vs #2)', winner, second));
    }
    if (winner && list[2]) {
      headToHead.push(comparePair('Secondary Comparison (#1 vs #3)', winner, list[2]));
    }
    if (winner) {
      var winnerIsTa = winner.specId === '55365';
      var altFamily = list.filter(function (c) {
        return winnerIsTa ? c.specId !== '55365' : c.specId === '55365';
      })[0];
      if (altFamily && (!second || altFamily.pin !== second.pin) && (!list[2] || altFamily.pin !== list[2].pin)) {
        headToHead.push(comparePair(winnerIsTa ? 'Solid Ta vs Best Ceramic MLCC' : 'Ceramic MLCC vs Best Solid Tantalum', winner, altFamily));
      }
    }

    var methodology = [
      {
        id: 'derating',
        label: 'Derating Margin',
        weightPct: weightsPct.derating,
        color: '#10b981',
        basis: 'Evaluates V_rail / V_rated against the ' + tierLabel + ' ceiling (' + (winner ? winner.metrics.limitPct : 50) + '%). Rewards PASS margin headroom (50-95 pts), adds +5 pts for zero-aging Class I dielectrics (C0G/BP/N), and applies -8 pts on MnO2 Ta (55365) due to mandatory surge series resistance.'
      },
      {
        id: 'density',
        label: 'Size & C/V Density',
        weightPct: weightsPct.density,
        color: '#3b82f6',
        basis: 'Combines relative log-volume across qualified candidates (45%), absolute package scale from 0402 to CWR-X (35%), and effective volumetric energy density (C_eff * V_rated / mm3, 20%) to identify the smallest footprint delivering required charge.'
      },
      {
        id: 'performance',
        label: 'ESR / ESL & RF Perf',
        weightPct: weightsPct.performance,
        color: '#8b5cf6',
        basis: 'Weights low log-ESR for PDN ripple filtering (40%), low package loop inductance ESL from 0.4-2.8 nH for high SRF (35%), and DC-bias capacitance retention at ' + railV + 'V with a penalty when effective C falls below nominal target (25%).'
      },
      {
        id: 'cost',
        label: 'Est. Relative Cost',
        weightPct: weightsPct.cost,
        color: '#f59e0b',
        basis: 'Heuristic relative cost model scaled from QPL screening level (32535 baseline -> 55681 -> 55365 Surge C -> NASA S-311-P-829), package volume factor, >=100V/200V rating premium, and vendor competition discount ($ to $$$$).'
      },
      {
        id: 'supply',
        label: 'QPL Multi-Source',
        weightPct: weightsPct.supply,
        color: '#06b6d4',
        basis: 'Scores supply resilience from active QPL vendor overlap (KEMET, KYOCERA AVX, Vishay, Presidio): 100 pts for 3+ qualified sources, 82 pts for dual-source, 38 pts for sole-source, plus +6 pts for mature commodity QPL specs.'
      }
    ];

    var riskAdvisories = [];
    if (winner) {
      if (!winner.meetsEffectiveCap) {
        riskAdvisories.push('DC-Bias Effective Capacitance Note: ' + winner.pin + ' matches ' + formatPf(winner.pf) + ' nominal but retains ' + winner.metrics.dcBiasRetPct + '% (' + formatPf(winner.metrics.effectiveCapPf) + ') at ' + railV + 'V & 85 C. Switch Cap Match Mode to "Strict Effective C_eff >= Target" or upsize package/WVDC if hard net capacitance is required.');
      }
      if (winner.vendors.length < 2) {
        var loneV = winner.vendors[0] && CAP_VENDORS[winner.vendors[0]] ? CAP_VENDORS[winner.vendors[0]].name : 'single QPL source';
        riskAdvisories.push('Supply Chain Single-Source Advisory: Only ' + loneV + ' is QPL-qualified for ' + winner.pin + '. Qualify an alternate footprint or voltage rating for flight spares.');
      }
      if (winner.specId === '55365' || list.slice(0, 3).some(function (c) { return c.specId === '55365'; })) {
        var taCand = winner.specId === '55365' ? winner : list.slice(0, 3).filter(function (c) { return c.specId === '55365'; })[0];
        riskAdvisories.push('Tantalum Surge Protection (' + taCand.pin + '): Per EEE-INST-002 / MIL-PRF-55365, verify minimum circuit series impedance >= ' + taCand.metrics.minSeriesOhm + ' Ohm and specify Surge Option C (step-stress) on power rails.');
      }
      (winner.metrics.warnings || []).forEach(function (w) {
        if (riskAdvisories.indexOf(w) === -1) riskAdvisories.push(w);
      });
      if (!riskAdvisories.length) {
        riskAdvisories.push('All primary screening checks PASS: ' + winner.pin + ' maintains ' + winner.metrics.deratingPct + '% stress vs ' + winner.metrics.limitPct + '% ceiling with ' + winner.vendors.length + ' QPL vendors.');
      }
    }

    return {
      generatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
      request: {
        targetUf: targetUf,
        targetPf: targetPf,
        capMatchMode: capMatchMode,
        matchModeLabel: capMatchMode === 'effective' ? 'Strict Effective C_eff >= Target' : 'Nominal >= Target (Incl. Exact)',
        railV: railV,
        maxCaseId: maxCaseId,
        maxCaseLabel: maxCaseId === 'all' ? 'No Limit (0402 - CWR X)' : ('<= ' + maxCaseId),
        tier: tier,
        tierLabel: tierLabel,
        maxParallel: maxParallel,
        multiSourceOnly: Boolean(r.multiSourceOnly),
        allowTantalum: r.allowTantalum !== false,
        requireC0g: Boolean(r.requireC0g),
        presetLabel: presetLabel,
        weightsPct: weightsPct
      },
      candidates: list,
      winner: winner,
      marginOverSecond: marginOverSecond,
      axisLeaders: axisLeaders,
      executiveNarrative: executiveNarrative,
      headToHead: headToHead,
      methodology: methodology,
      riskAdvisories: riskAdvisories
    };
  }

  function buildTradeStudyPdfBytes(req, matches) {
    var report = buildTradeStudyReportData(req, matches);

    function pdfSanitize(val) {
      var s = String(val == null ? '' : val)
        .replace(/\u00b5|\u03bc/g, 'u')
        .replace(/\u03a9/g, 'Ohm')
        .replace(/\u2265/g, '>=')
        .replace(/\u2264/g, '<=')
        .replace(/\u00d7/g, 'x')
        .replace(/\u00b7/g, '|')
        .replace(/\u2014|\u2013/g, '-')
        .replace(/\u2192/g, '->')
        .replace(/\u00b3/g, '3')
        .replace(/\u00b0/g, ' deg')
        .replace(/\u2082/g, '2')
        .replace(/\u2713/g, '[OK]')
        .replace(/\u00b1/g, '+/-')
        .replace(/[^\x20-\x7e]/g, ' ');
      return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    }

    function pdfAsciiPlain(val) {
      return String(val == null ? '' : val)
        .replace(/\u00b5|\u03bc/g, 'u')
        .replace(/\u03a9/g, 'Ohm')
        .replace(/\u2265/g, '>=')
        .replace(/\u2264/g, '<=')
        .replace(/\u00d7/g, 'x')
        .replace(/\u00b7/g, '|')
        .replace(/\u2014|\u2013/g, '-')
        .replace(/\u2192/g, '->')
        .replace(/\u00b3/g, '3')
        .replace(/\u00b0/g, ' deg')
        .replace(/\u2082/g, '2')
        .replace(/\u2713/g, '[OK]')
        .replace(/\u00b1/g, '+/-')
        .replace(/[^\x20-\x7e]/g, ' ');
    }

    function rgb(hex) {
      var h = String(hex || '#0f172a').replace('#', '');
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var n = parseInt(h, 16);
      if (isNaN(n)) return '0 0 0';
      return (((n >> 16) & 255) / 255).toFixed(3) + ' ' + (((n >> 8) & 255) / 255).toFixed(3) + ' ' + ((n & 255) / 255).toFixed(3);
    }

    function estW(str, fs, fontKey) {
      var plain = pdfAsciiPlain(str);
      if (fontKey === 'F3' || fontKey === 'F4') return plain.length * fs * 0.60;
      var wide = 0;
      for (var i = 0; i < plain.length; i += 1) {
        var ch = plain.charAt(i);
        if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '.' || ch === ',' || ch === ' ' || ch === ':') wide += 0.28;
        else if (ch === 'M' || ch === 'W' || ch === 'm' || ch === 'w' || (ch >= 'A' && ch <= 'Z')) wide += 0.62;
        else wide += 0.50;
      }
      return wide * fs * (fontKey === 'F2' ? 1.05 : 1.0);
    }

    function wrapLines(str, maxW, fs, fontKey) {
      var words = pdfAsciiPlain(str).split(/\s+/).filter(Boolean);
      if (!words.length) return [''];
      var lines = [];
      var cur = words[0];
      for (var i = 1; i < words.length; i += 1) {
        var nxt = cur + ' ' + words[i];
        if (estW(nxt, fs, fontKey) <= maxW) cur = nxt;
        else {
          lines.push(cur);
          cur = words[i];
        }
      }
      lines.push(cur);
      return lines;
    }

    var PAGE_W = 612;
    var PAGE_H = 792;
    var MARGIN = 36;
    var CONTENT_W = PAGE_W - MARGIN * 2;
    var MAX_Y = 746;
    var pages = [];
    var curCmds = [];
    var curY = 36;

    function py(topY) { return +(PAGE_H - topY).toFixed(2); }

    function pushPage() {
      curCmds = [];
      pages.push(curCmds);
    }

    function fillRect(x, y, w, h, hex, gs) {
      var bY = +(PAGE_H - y - h).toFixed(2);
      var out = 'q ';
      if (gs) out += '/' + gs + ' gs ';
      out += rgb(hex) + ' rg ' + x.toFixed(2) + ' ' + bY + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re f Q\n';
      curCmds.push(out);
    }

    function strokeRect(x, y, w, h, hex, lw) {
      var bY = +(PAGE_H - y - h).toFixed(2);
      curCmds.push('q ' + (lw || 0.75).toFixed(2) + ' w ' + rgb(hex) + ' RG ' + x.toFixed(2) + ' ' + bY + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re S Q\n');
    }

    function drawLine(x1, y1, x2, y2, hex, lw, dash) {
      var dStr = dash ? ('[' + dash + '] 0 d ') : '[] 0 d ';
      curCmds.push('q ' + (lw || 0.75).toFixed(2) + ' w ' + dStr + rgb(hex) + ' RG ' + x1.toFixed(2) + ' ' + py(y1) + ' m ' + x2.toFixed(2) + ' ' + py(y2) + ' l S Q\n');
    }

    function drawPolygon(pts, strokeHex, lw, fillHex, dash, fillGs) {
      if (!pts.length) return;
      var path = pts.map(function (p, i) {
        return p[0].toFixed(2) + ' ' + py(p[1]) + (i === 0 ? ' m' : ' l');
      }).join(' ') + ' h ';
      if (fillHex) {
        curCmds.push('q /' + (fillGs || 'GS1') + ' gs ' + rgb(fillHex) + ' rg ' + path + 'f Q\n');
      }
      if (strokeHex) {
        var dStr = dash ? ('[' + dash + '] 0 d ') : '[] 0 d ';
        curCmds.push('q ' + (lw || 1.2).toFixed(2) + ' w ' + dStr + rgb(strokeHex) + ' RG ' + path + 'S Q\n');
      }
    }

    function drawCircle(cx, cy, r, fillHex) {
      var k = +(r * 0.5522847).toFixed(2);
      var y0 = PAGE_H - cy;
      curCmds.push(
        'q ' + rgb(fillHex) + ' rg ' +
        (cx + r).toFixed(2) + ' ' + y0.toFixed(2) + ' m ' +
        (cx + r).toFixed(2) + ' ' + (y0 + k).toFixed(2) + ' ' + (cx + k).toFixed(2) + ' ' + (y0 + r).toFixed(2) + ' ' + cx.toFixed(2) + ' ' + (y0 + r).toFixed(2) + ' c ' +
        (cx - k).toFixed(2) + ' ' + (y0 + r).toFixed(2) + ' ' + (cx - r).toFixed(2) + ' ' + (y0 + k).toFixed(2) + ' ' + (cx - r).toFixed(2) + ' ' + y0.toFixed(2) + ' c ' +
        (cx - r).toFixed(2) + ' ' + (y0 - k).toFixed(2) + ' ' + (cx - k).toFixed(2) + ' ' + (y0 - r).toFixed(2) + ' ' + cx.toFixed(2) + ' ' + (y0 - r).toFixed(2) + ' c ' +
        (cx + k).toFixed(2) + ' ' + (y0 - r).toFixed(2) + ' ' + (cx + r).toFixed(2) + ' ' + (y0 - k).toFixed(2) + ' ' + (cx + r).toFixed(2) + ' ' + y0.toFixed(2) + ' c f Q\n'
      );
    }

    function drawText(str, x, topBaselineY, fs, fontKey, hex, align) {
      var fk = fontKey || 'F1';
      var tx = x;
      if (align === 'right') tx = x - estW(str, fs, fk);
      else if (align === 'center') tx = x - estW(str, fs, fk) / 2;
      curCmds.push('BT /' + fk + ' ' + fs.toFixed(1) + ' Tf ' + rgb(hex || '#0f172a') + ' rg 1 0 0 1 ' + tx.toFixed(2) + ' ' + py(topBaselineY) + ' Tm (' + pdfSanitize(str) + ') Tj ET\n');
    }

    function sectionHeader(numTitle) {
      ensureSpace(28);
      drawText(numTitle, MARGIN, curY + 11, 10.5, 'F2', '#0f172a', 'left');
      drawLine(MARGIN, curY + 15, MARGIN + CONTENT_W, curY + 15, '#cbd5e1', 0.9);
      curY += 22;
    }

    function openContinuationPage() {
      pushPage();
      fillRect(0, 0, PAGE_W, 38, '#0f172a');
      fillRect(0, 38, PAGE_W, 2.5, '#10b981');
      drawText('MIL-SPEC CAPACITOR WEIGHTED TRADE STUDY', MARGIN, 24, 9.5, 'F2', '#f8fafc', 'left');
      drawText('Target ' + formatPf(report.request.targetPf) + ' | ' + report.request.railV + 'V | ' + report.request.presetLabel, PAGE_W - MARGIN, 24, 8, 'F1', '#cbd5e1', 'right');
      curY = 52;
    }

    function ensureSpace(neededPt) {
      if (curY + neededPt > MAX_Y) {
        openContinuationPage();
      }
    }

    // ---- PAGE 1: Header, Inputs/Weights, Executive Summary, Visuals, Axis Leaders ----
    pushPage();
    fillRect(0, 0, PAGE_W, 56, '#0f172a');
    fillRect(0, 56, PAGE_W, 3, '#10b981');
    drawText('MIL-SPEC CAPACITOR WEIGHTED TRADE STUDY REPORT', MARGIN, 23, 13.5, 'F2', '#ffffff', 'left');
    drawText('DLA / NASA QPL Selection Analysis  |  MIL-PRF-32535  |  MIL-PRF-55681  |  NASA S-311-P-829  |  MIL-PRF-55365', MARGIN, 40, 8, 'F1', '#cbd5e1', 'left');
    drawText('Generated: ' + report.generatedAt, PAGE_W - MARGIN, 22, 7.5, 'F1', '#94a3b8', 'right');
    drawText('Qualified Groups: ' + report.candidates.length, PAGE_W - MARGIN, 38, 8, 'F2', '#34d399', 'right');
    curY = 68;

    // 1. Design Requirements & Weighting Profile (2 side-by-side cards)
    sectionHeader('1. Design Requirements & Trade Study Weighting Profile');
    var cardY = curY;
    var cardH = 98;
    fillRect(MARGIN, cardY, 264, cardH, '#f8fafc');
    strokeRect(MARGIN, cardY, 264, cardH, '#cbd5e1', 0.7);
    fillRect(MARGIN + 276, cardY, 264, cardH, '#f8fafc');
    strokeRect(MARGIN + 276, cardY, 264, cardH, '#cbd5e1', 0.7);

    drawText('Input Engineering Constraints', MARGIN + 10, cardY + 14, 8.5, 'F2', '#1e293b', 'left');
    var reqRows = [
      ['Target Cap:', formatPf(report.request.targetPf) + ' (' + report.request.matchModeLabel + ')'],
      ['Rail / Tier:', report.request.railV + ' VDC  |  ' + report.request.tierLabel],
      ['Max Package:', report.request.maxCaseLabel + '  |  Max Parallel: ' + (report.request.maxParallel > 1 ? ('Up to ' + report.request.maxParallel + 'x MLCC') : '1x Single Part')],
      ['Technologies:', (report.request.requireC0g ? 'C0G / BP Class I Only' : 'Class I + II MLCC') + (report.request.allowTantalum ? ' + 55365 Ta' : ' (No Ta)')],
      ['Source Rule:', report.request.multiSourceOnly ? 'Multi-Source Only (>=2 QPL)' : 'All QPL Sources (Incl. Sole)']
    ];
    reqRows.forEach(function (rr, ri) {
      var ry = cardY + 30 + ri * 14;
      drawText(rr[0], MARGIN + 10, ry, 7.6, 'F2', '#475569', 'left');
      drawText(rr[1], MARGIN + 72, ry, 7.6, 'F1', '#0f172a', 'left');
    });

    var rx = MARGIN + 276;
    drawText('Priority Profile: ' + report.request.presetLabel, rx + 10, cardY + 14, 8.5, 'F2', '#1e293b', 'left');
    TRADE_FACTORS.forEach(function (f, fi) {
      var fy = cardY + 30 + fi * 14;
      var wPct = report.request.weightsPct[f.id] || 0;
      drawCircle(rx + 14, fy - 2.5, 2.8, f.color);
      drawText(f.label, rx + 21, fy, 7.6, 'F1', '#1e293b', 'left');
      fillRect(rx + 128, fy - 6.5, 92, 6.5, '#e2e8f0');
      fillRect(rx + 128, fy - 6.5, Math.max(1.5, (92 * wPct) / 100), 6.5, f.color);
      drawText(wPct + '%', rx + 252, fy, 7.8, 'F2', '#0f172a', 'right');
    });
    curY = cardY + cardH + 12;

    // 2. Executive Recommendation
    sectionHeader('2. Executive Recommendation (#1 Wisest Part Selection)');
    var w = report.winner;
    if (w) {
      var narrLines = wrapLines(report.executiveNarrative, CONTENT_W - 22, 8.0, 'F1');
      var winBoxH = 52 + narrLines.length * 10.5;
      fillRect(MARGIN, curY, CONTENT_W, winBoxH, '#ecfdf5');
      strokeRect(MARGIN, curY, CONTENT_W, winBoxH, '#10b981', 1.0);
      fillRect(MARGIN, curY, 4.5, winBoxH, '#10b981');

      fillRect(MARGIN + 12, curY + 8, 92, 16, '#047857');
      drawText('#1 WISEST  ' + w.trade.totalScore + '/100', MARGIN + 58, curY + 19, 8.0, 'F2', '#ffffff', 'center');
      drawText(w.displayPin || w.pin, MARGIN + 114, curY + 19.5, 10.0, 'F4', '#064e3b', 'left');
      var wCaseTxt = ((w.qty || 1) > 1 ? (w.qty + 'x ') : '') + w.caseId;
      var wSpecsTop = 'MIL-PRF-' + w.specId + ' (' + w.dielectric + ')  |  Case ' + wCaseTxt + ' (' + w.volMm3 + ' mm3)  |  ' + w.voltage + 'V (' + w.metrics.deratingPct + '% ' + w.metrics.deratingStatus + ')';
      drawText(wSpecsTop, MARGIN + CONTENT_W - 10, curY + 19, 7.6, 'F2', '#065f46', 'right');

      var wTelemetry = 'Nom ' + formatPf(w.pf) + ' -> C_eff ' + formatPf(w.metrics.effectiveCapPf) + ' @ ' + report.request.railV + 'V (' + w.metrics.dcBiasRetPct + '%)   |   ESR ' + w.metrics.esrMohm + ' mOhm   |   ESL ' + w.metrics.eslNh + ' nH   |   SRF ' + w.metrics.srfMhz + ' MHz   |   QPL: ' + w.vendors.map(function (vk) { return CAP_VENDORS[vk].code; }).join(',') + ' (' + w.costTier + ')';
      drawText(wTelemetry, MARGIN + 12, curY + 36, 7.5, 'F1', '#1e293b', 'left');
      drawLine(MARGIN + 12, curY + 42, MARGIN + CONTENT_W - 12, curY + 42, '#a7f3d0', 0.6);

      narrLines.forEach(function (ln, li) {
        drawText(ln, MARGIN + 12, curY + 53 + li * 10.5, 8.0, 'F1', '#0f172a', 'left');
      });
      curY += winBoxH + 12;
    }

    // 3. Visual Trade Study Analysis (Left Stacked Bars + Right 5-Axis Radar)
    sectionHeader('3. Visual Trade Study Analysis');
    var visY = curY;
    var visRows = report.candidates.slice(0, 8);
    var visH = Math.max(198, 42 + visRows.length * 19 + 18);
    var leftW = 308;
    var rightW = 220;
    var rightX = MARGIN + leftW + 12;

    fillRect(MARGIN, visY, leftW, visH, '#f8fafc');
    strokeRect(MARGIN, visY, leftW, visH, '#cbd5e1', 0.7);
    fillRect(rightX, visY, rightW, visH, '#f8fafc');
    strokeRect(rightX, visY, rightW, visH, '#cbd5e1', 0.7);

    drawText('Weighted Composite Bar Breakdown (0-100 pts)', MARGIN + 10, visY + 14, 8.5, 'F2', '#1e293b', 'left');
    visRows.forEach(function (cand, idx) {
      var ry = visY + 26 + idx * 19;
      if (idx === 0) fillRect(MARGIN + 5, ry - 2, leftW - 10, 17, '#ecfdf5');
      var bPrefix = '#' + cand.rank + ' ' + ((cand.qty || 1) > 1 ? (cand.qty + 'x ') : '') + cand.specId + ' ' + cand.caseId + ' ' + formatPf(cand.pf);
      drawText(bPrefix, MARGIN + 9, ry + 7, 7.0, idx === 0 ? 'F2' : 'F1', '#0f172a', 'left');
      drawText(cand.voltage + 'V | ' + cand.metrics.esrMohm + 'mOhm | ' + cand.costTier, MARGIN + 9, ry + 13.5, 6.1, 'F1', '#64748b', 'left');

      var barX = MARGIN + 124;
      var barMaxW = 142;
      fillRect(barX, ry + 2.5, barMaxW, 9.5, '#e2e8f0');
      var curBarX = barX;
      TRADE_FACTORS.forEach(function (f) {
        var segW = (barMaxW * (cand.trade.contrib[f.id] || 0)) / 100;
        if (segW > 0.3) {
          fillRect(curBarX, ry + 2.5, segW, 9.5, f.color);
          curBarX += segW;
        }
      });
      drawText(String(cand.trade.totalScore), MARGIN + leftW - 10, ry + 10, 7.8, 'F2', idx === 0 ? '#047857' : '#0f172a', 'right');
    });

    var legY = visY + visH - 10;
    TRADE_FACTORS.forEach(function (f, fi) {
      var lx = MARGIN + 10 + fi * 59;
      fillRect(lx, legY - 5.5, 6.5, 6.5, f.color);
      drawText(f.shortLabel, lx + 9, legY, 6.5, 'F1', '#475569', 'left');
    });

    // Right Radar Plot
    drawText('Top 3 Profile Radar (0-100)', rightX + 10, visY + 14, 8.5, 'F2', '#1e293b', 'left');
    var rcx = rightX + rightW / 2;
    var rcy = visY + 96;
    var rad = 58;
    function rPt(ai, v01) {
      var ang = -Math.PI / 2 + (ai * 2 * Math.PI) / 5;
      return [rcx + rad * v01 * Math.cos(ang), rcy + rad * v01 * Math.sin(ang)];
    }
    [0.25, 0.5, 0.75, 1.0].forEach(function (ring) {
      drawPolygon(TRADE_FACTORS.map(function (_, ai) { return rPt(ai, ring); }), '#cbd5e1', ring === 1 ? 0.9 : 0.6);
    });
    TRADE_FACTORS.forEach(function (f, ai) {
      var oPt = rPt(ai, 1.0);
      drawLine(rcx, rcy, oPt[0], oPt[1], '#cbd5e1', 0.6);
      var lPt = rPt(ai, 1.24);
      var al = lPt[0] < rcx - 12 ? 'right' : (lPt[0] > rcx + 12 ? 'left' : 'center');
      drawText(f.shortLabel, lPt[0], lPt[1] + 2, 6.8, 'F2', f.color, al);
    });
    var rStyles = [
      { stroke: '#10b981', dash: '', lw: 1.7 },
      { stroke: '#3b82f6', dash: '3 2', lw: 1.2 },
      { stroke: '#f59e0b', dash: '1.5 2', lw: 1.1 }
    ];
    var top3 = report.candidates.slice(0, 3);
    for (var ti = top3.length - 1; ti >= 0; ti -= 1) {
      var tc = top3[ti];
      var st = rStyles[ti];
      var pPts = TRADE_FACTORS.map(function (f, ai) { return rPt(ai, (tc.trade.scores[f.id] || 0) / 100); });
      drawPolygon(pPts, st.stroke, st.lw, st.stroke, st.dash, 'GS1');
      pPts.forEach(function (pt) { drawCircle(pt[0], pt[1], ti === 0 ? 2.2 : 1.7, st.stroke); });
    }
    top3.forEach(function (tc, ti) {
      var ly = visY + visH - 36 + ti * 11;
      drawLine(rightX + 12, ly - 2.5, rightX + 26, ly - 2.5, rStyles[ti].stroke, rStyles[ti].lw, rStyles[ti].dash);
      drawText('#' + tc.rank + ' ' + ((tc.qty || 1) > 1 ? (tc.qty + 'x ') : '') + tc.specId + ' ' + tc.caseId + ' ' + formatPf(tc.pf) + ' (' + tc.trade.totalScore + ' pts)', rightX + 30, ly, 6.6, ti === 0 ? 'F2' : 'F1', '#1e293b', 'left');
    });

    curY = visY + visH + 12;

    // 4. Best-in-Class Axis Leaders
    sectionHeader('4. Best-in-Class Axis Leaders');
    var leaderW = 103.2;
    var leaderGap = 6;
    var leaderH = 48;
    report.axisLeaders.forEach(function (alItem, ai) {
      var lx = MARGIN + ai * (leaderW + leaderGap);
      fillRect(lx, curY, leaderW, leaderH, '#f8fafc');
      strokeRect(lx, curY, leaderW, leaderH, '#cbd5e1', 0.7);
      fillRect(lx, curY, leaderW, 3, alItem.color);
      drawText(alItem.shortLabel + ' (' + alItem.weightPct + '%)', lx + 5, curY + 13, 6.9, 'F2', '#1e293b', 'left');
      drawText(alItem.score + '/100', lx + leaderW - 5, curY + 13, 6.9, 'F2', '#0f172a', 'right');
      drawText(alItem.leaderSpec, lx + 5, curY + 25, 7.2, 'F2', '#0f172a', 'left');
      drawText(alItem.metricStr, lx + 5, curY + 36, 6.4, 'F1', '#475569', 'left');
    });
    curY += leaderH + 10;

    // ---- PAGE 2: Quantitative Matrix, Thought Process, Methodology, Risks & Sign-Off ----
    openContinuationPage();

    sectionHeader('5. Complete Candidate Quantitative Trade Matrix');
    var cols = [
      { key: 'rank', lbl: '#', w: 18, align: 'center' },
      { key: 'pin', lbl: 'MIL-Spec PIN / Spec', w: 118, align: 'left' },
      { key: 'pkg', lbl: 'Case / mm3', w: 48, align: 'left' },
      { key: 'volt', lbl: 'V / Derate', w: 50, align: 'left' },
      { key: 'cap', lbl: 'Nom -> Ceff', w: 58, align: 'left' },
      { key: 'rf', lbl: 'ESR / ESL / SRF', w: 68, align: 'left' },
      { key: 'qpl', lbl: 'QPL / Est', w: 40, align: 'left' },
      { key: 'der', lbl: 'Der', w: 23, align: 'right' },
      { key: 'cv', lbl: 'C/V', w: 23, align: 'right' },
      { key: 'perf', lbl: 'RF', w: 23, align: 'right' },
      { key: 'cost', lbl: 'Cost', w: 23, align: 'right' },
      { key: 'src', lbl: 'Src', w: 22, align: 'right' },
      { key: 'tot', lbl: 'Tot', w: 26, align: 'right' }
    ];

    function drawMatrixHeader() {
      fillRect(MARGIN, curY, CONTENT_W, 18, '#1e293b');
      var cx = MARGIN;
      cols.forEach(function (col) {
        var tx = col.align === 'right' ? (cx + col.w - 3) : (col.align === 'center' ? (cx + col.w / 2) : (cx + 3));
        drawText(col.lbl, tx, curY + 12, 6.7, 'F2', '#f8fafc', col.align);
        cx += col.w;
      });
      curY += 18;
    }

    drawMatrixHeader();
    report.candidates.forEach(function (cand, idx) {
      if (curY + 24 > MAX_Y) {
        openContinuationPage();
        drawMatrixHeader();
      }
      var rowH = 22;
      var bg = idx === 0 ? '#ecfdf5' : (idx % 2 === 1 ? '#f8fafc' : '#ffffff');
      fillRect(MARGIN, curY, CONTENT_W, rowH, bg);
      strokeRect(MARGIN, curY, CONTENT_W, rowH, '#e2e8f0', 0.5);

      var cx = MARGIN;
      var line1Y = curY + 8.5;
      var line2Y = curY + 17.5;
      var vendStr = cand.vendors.map(function (vk) { return CAP_VENDORS[vk].code; }).join(',');

      // #
      drawText('#' + cand.rank, cx + cols[0].w / 2, curY + 13, 7.2, 'F2', idx === 0 ? '#047857' : '#0f172a', 'center');
      cx += cols[0].w;
      // PIN / Spec
      drawText(cand.displayPin || cand.pin, cx + 3, line1Y, 6.6, 'F4', '#0f172a', 'left');
      drawText('MIL-PRF-' + cand.specId + ' | ' + cand.dielectric, cx + 3, line2Y, 6.2, 'F1', '#64748b', 'left');
      cx += cols[1].w;
      // Case / mm3
      drawText(((cand.qty || 1) > 1 ? (cand.qty + 'x ') : '') + cand.caseId, cx + 3, line1Y, 6.9, 'F2', '#0f172a', 'left');
      drawText(cand.volMm3 + ' mm3', cx + 3, line2Y, 6.2, 'F1', '#64748b', 'left');
      cx += cols[2].w;
      // V / Derate
      drawText(cand.voltage + 'V (' + cand.metrics.deratingPct + '%)', cx + 3, line1Y, 6.7, 'F1', '#0f172a', 'left');
      drawText(cand.metrics.deratingStatus, cx + 3, line2Y, 6.2, 'F2', cand.metrics.deratingStatus === 'PASS' ? '#047857' : '#b45309', 'left');
      cx += cols[3].w;
      // Nom -> Ceff
      drawText('Nom ' + formatPf(cand.pf), cx + 3, line1Y, 6.7, 'F1', '#0f172a', 'left');
      drawText('Ceff ' + formatPf(cand.metrics.effectiveCapPf), cx + 3, line2Y, 6.2, 'F1', cand.meetsEffectiveCap ? '#047857' : '#b45309', 'left');
      cx += cols[4].w;
      // ESR / ESL / SRF
      drawText(cand.metrics.esrMohm + ' mOhm | ' + cand.metrics.eslNh + ' nH', cx + 3, line1Y, 6.6, 'F1', '#0f172a', 'left');
      drawText('SRF ' + cand.metrics.srfMhz + ' MHz', cx + 3, line2Y, 6.2, 'F1', '#64748b', 'left');
      cx += cols[5].w;
      // QPL / Cost
      drawText(vendStr + ' (' + cand.vendors.length + ')', cx + 3, line1Y, 6.7, 'F2', '#0f172a', 'left');
      drawText(cand.costTier + ' (' + cand.costIndex + 'x)', cx + 3, line2Y, 6.2, 'F1', '#64748b', 'left');
      cx += cols[6].w;

      // Normalized Factor Scores & Total
      var scoreKeys = ['derating', 'density', 'performance', 'cost', 'supply'];
      scoreKeys.forEach(function (sk, si) {
        var cw = cols[7 + si].w;
        drawText(String(cand.trade.scores[sk]), cx + cw - 3, line1Y, 6.9, 'F1', '#0f172a', 'right');
        drawText('+' + cand.trade.contrib[sk], cx + cw - 3, line2Y, 5.8, 'F1', '#64748b', 'right');
        cx += cw;
      });
      drawText(String(cand.trade.totalScore), cx + cols[12].w - 3, curY + 13, 8.0, 'F2', idx === 0 ? '#047857' : '#0f172a', 'right');

      curY += rowH;
    });
    curY += 12;

    // 5B. Vector Impedance vs Frequency |Z(f)| Bode Plot (Top 3)
    if (top3.length) {
      ensureSpace(195);
      sectionHeader('5B. Impedance vs. Frequency |Z(f)| Bode Analysis (1 kHz - 1 GHz, Top 3)');
      var zBoxY = curY;
      var zPlotW = 342;
      var zTabX = MARGIN + zPlotW + 10;
      var zTabW = CONTENT_W - zPlotW - 10;
      var zBoxH = 160;
      fillRect(MARGIN, zBoxY, zPlotW, zBoxH, '#f8fafc');
      strokeRect(MARGIN, zBoxY, zPlotW, zBoxH, '#cbd5e1', 0.7);
      fillRect(zTabX, zBoxY, zTabW, zBoxH, '#f8fafc');
      strokeRect(zTabX, zBoxY, zTabW, zBoxH, '#cbd5e1', 0.7);

      var zpL = MARGIN + 34;
      var zpR = MARGIN + zPlotW - 10;
      var zpT = zBoxY + 14;
      var zpB = zBoxY + zBoxH - 22;
      var zpW = zpR - zpL;
      var zpH = zpB - zpT;
      function zx(f) { return zpL + ((Math.log10(Math.max(1e3, Math.min(1e9, f))) - 3) / 6) * zpW; }
      function zy(zOhm) {
        var lg = Math.max(-3, Math.min(3, Math.log10(Math.max(1e-3, zOhm))));
        return zpB - ((lg + 3) / 6) * zpH;
      }
      [1e-3, 1e-2, 1e-1, 1, 10, 100, 1e3].forEach(function (zv, zi) {
        var yy = zy(zv);
        drawLine(zpL, yy, zpR, yy, '#e2e8f0', 0.5);
        var zLbl = zv < 1 ? ((zv * 1000) + 'm') : (zv < 1000 ? (zv + 'R') : '1k');
        drawText(zLbl, zpL - 4, yy + 2.5, 5.8, 'F1', '#64748b', 'right');
      });
      [[1e3, '1k'], [1e4, '10k'], [1e5, '100k'], [1e6, '1M'], [1e7, '10M'], [1e8, '100M'], [1e9, '1G']].forEach(function (fp) {
        var xx = zx(fp[0]);
        drawLine(xx, zpT, xx, zpB, '#e2e8f0', 0.5);
        drawText(fp[1], xx, zpB + 10, 5.8, 'F1', '#64748b', 'center');
      });
      strokeRect(zpL, zpT, zpW, zpH, '#94a3b8', 0.6);

      top3.forEach(function (cand, ti) {
        var sty = rStyles[ti];
        var curve = computeImpedanceCurve(cand.metrics);
        for (var ci = 1; ci < curve.length; ci += 1) {
          drawLine(
            zx(curve[ci - 1].freqHz), zy(curve[ci - 1].zOhm),
            zx(curve[ci].freqHz), zy(curve[ci].zOhm),
            sty.stroke, sty.lw, sty.dash
          );
        }
        var srfHz = (cand.metrics.srfMhz || 1) * 1e6;
        if (srfHz >= 1e3 && srfHz <= 1e9) {
          var srfPt = computeImpedanceAtFreq(cand.metrics, srfHz);
          drawCircle(zx(srfHz), zy(srfPt.zOhm), 2.2, sty.stroke);
        }
      });

      drawText('|Z| Spot Table (Ohm)', zTabX + 8, zBoxY + 13, 7.8, 'F2', '#1e293b', 'left');
      var spotFreqs = [[1e5, '100k'], [1e6, '1M'], [1e7, '10M'], [1e8, '100M']];
      fillRect(zTabX + 6, zBoxY + 18, zTabW - 12, 13, '#1e293b');
      drawText('Rank', zTabX + 10, zBoxY + 27, 6.2, 'F2', '#f8fafc', 'left');
      spotFreqs.forEach(function (sf, si) {
        drawText(sf[1], zTabX + 58 + si * 33, zBoxY + 27, 6.2, 'F2', '#f8fafc', 'right');
      });
      top3.forEach(function (cand, ti) {
        var rTop = zBoxY + 33 + ti * 26;
        fillRect(zTabX + 6, rTop, zTabW - 12, 23, ti === 0 ? '#ecfdf5' : '#ffffff');
        strokeRect(zTabX + 6, rTop, zTabW - 12, 23, '#e2e8f0', 0.4);
        drawLine(zTabX + 10, rTop + 7, zTabX + 20, rTop + 7, rStyles[ti].stroke, rStyles[ti].lw, rStyles[ti].dash);
        drawText('#' + cand.rank + ' (' + cand.caseId + ')', zTabX + 23, rTop + 9, 6.2, 'F2', '#0f172a', 'left');
        drawText('SRF ' + cand.metrics.srfMhz + ' MHz | ESR ' + cand.metrics.esrMohm + ' mOhm', zTabX + 10, rTop + 18.5, 5.8, 'F1', '#64748b', 'left');
        spotFreqs.forEach(function (sf, si) {
          var zv = computeImpedanceAtFreq(cand.metrics, sf[0]).zOhm;
          var zStr = zv < 1 ? (zv * 1000).toFixed(0) + 'm' : zv.toFixed(zv < 10 ? 2 : 1);
          drawText(zStr, zTabX + 58 + si * 33, rTop + 9, 6.2, 'F2', '#0f172a', 'right');
        });
      });
      drawText('Dot markers show exact SRF valley (min |Z| = ESR). Parallel N>1 shifts SRF higher and lowers |Z| by ~1/N.', zTabX + 8, zBoxY + zBoxH - 12, 5.9, 'F1', '#475569', 'left');
      curY = zBoxY + zBoxH + 12;
    }

    // 6. Engineering Thought Process & Head-to-Head Trade-Offs
    sectionHeader('6. Engineering Thought Process & Head-to-Head Trade-Offs');
    if (report.headToHead.length) {
      report.headToHead.forEach(function (h) {
        var advLines = wrapLines('Winner Gains: ' + h.advantages, CONTENT_W - 18, 7.4, 'F1');
        var trdLines = wrapLines('Accepted Trade-Offs: ' + h.tradeoffs, CONTENT_W - 18, 7.4, 'F1');
        var phyLines = wrapLines('Physical Delta: ' + h.physicalDelta, CONTENT_W - 18, 7.1, 'F1');
        var hBoxH = 22 + (advLines.length + trdLines.length + phyLines.length) * 9.8;
        ensureSpace(hBoxH + 6);
        fillRect(MARGIN, curY, CONTENT_W, hBoxH, '#f8fafc');
        strokeRect(MARGIN, curY, CONTENT_W, hBoxH, '#cbd5e1', 0.7);
        fillRect(MARGIN, curY, 3, hBoxH, '#3b82f6');
        drawText(h.title, MARGIN + 10, curY + 12, 8.2, 'F2', '#0f172a', 'left');
        var textY = curY + 23;
        advLines.forEach(function (ln) { drawText(ln, MARGIN + 10, textY, 7.4, 'F1', '#065f46', 'left'); textY += 9.8; });
        trdLines.forEach(function (ln) { drawText(ln, MARGIN + 10, textY, 7.4, 'F1', '#92400e', 'left'); textY += 9.8; });
        phyLines.forEach(function (ln) { drawText(ln, MARGIN + 10, textY, 7.1, 'F1', '#475569', 'left'); textY += 9.8; });
        curY += hBoxH + 7;
      });
    } else {
      ensureSpace(22);
      drawText('Single qualified candidate matched current constraints; no head-to-head challenger comparison required.', MARGIN, curY + 11, 7.8, 'F1', '#475569', 'left');
      curY += 20;
    }
    curY += 6;

    // 7. Scoring Methodology & Physical Modeling Basis
    sectionHeader('7. Scoring Methodology & Physical Modeling Basis');
    ensureSpace(22);
    fillRect(MARGIN, curY, CONTENT_W, 16, '#1e293b');
    drawText('Factor', MARGIN + 6, curY + 11, 7.2, 'F2', '#f8fafc', 'left');
    drawText('Wt %', MARGIN + 126, curY + 11, 7.2, 'F2', '#f8fafc', 'right');
    drawText('Normalized 0-100 Scoring Model & Engineering Rationale', MARGIN + 138, curY + 11, 7.2, 'F2', '#f8fafc', 'left');
    curY += 16;

    report.methodology.forEach(function (mRow, mi) {
      var bLines = wrapLines(mRow.basis, CONTENT_W - 146, 7.2, 'F1');
      var mH = Math.max(20, 8 + bLines.length * 9.5);
      ensureSpace(mH);
      fillRect(MARGIN, curY, CONTENT_W, mH, mi % 2 === 0 ? '#f8fafc' : '#ffffff');
      strokeRect(MARGIN, curY, CONTENT_W, mH, '#e2e8f0', 0.5);
      drawCircle(MARGIN + 9, curY + 9, 2.5, mRow.color);
      drawText(mRow.label, MARGIN + 15, curY + 11.5, 7.4, 'F2', '#0f172a', 'left');
      drawText(mRow.weightPct + '%', MARGIN + 126, curY + 11.5, 7.5, 'F2', '#0f172a', 'right');
      bLines.forEach(function (ln, li) {
        drawText(ln, MARGIN + 138, curY + 11 + li * 9.5, 7.2, 'F1', '#334155', 'left');
      });
      curY += mH;
    });
    curY += 12;

    // 8. Design-Review Risk Advisories & Sign-Off
    sectionHeader('8. Design-Review Risk Advisories & Approval Sign-Off');
    report.riskAdvisories.forEach(function (adv) {
      var aLines = wrapLines('- ' + adv, CONTENT_W - 14, 7.5, 'F1');
      var aH = 4 + aLines.length * 9.8;
      ensureSpace(aH);
      aLines.forEach(function (ln, li) {
        drawText(ln, MARGIN + 6, curY + 9 + li * 9.8, 7.5, 'F1', '#1e293b', 'left');
      });
      curY += aH + 2;
    });

    curY += 6;
    ensureSpace(44);
    fillRect(MARGIN, curY, CONTENT_W, 38, '#f8fafc');
    strokeRect(MARGIN, curY, CONTENT_W, 38, '#94a3b8', 0.8);
    var signCols = ['Prepared By (Design)', 'Parts Engineering', 'Reliability / QA', 'Date / Doc Rev'];
    signCols.forEach(function (sc, si) {
      var sx = MARGIN + si * (CONTENT_W / 4);
      if (si > 0) drawLine(sx, curY, sx, curY + 38, '#cbd5e1', 0.6);
      drawText(sc, sx + 8, curY + 12, 6.9, 'F2', '#475569', 'left');
      drawLine(sx + 8, curY + 30, sx + (CONTENT_W / 4) - 8, curY + 30, '#cbd5e1', 0.6);
    });

    // Stamp page footers with exact total page count
    var totalPages = pages.length;
    pages.forEach(function (pgCmds, pIdx) {
      curCmds = pgCmds;
      drawLine(MARGIN, 754, MARGIN + CONTENT_W, 754, '#cbd5e1', 0.6);
      drawText('DLA MilSpec Finder  |  Smart Capacitor Trade Study  |  Verify final procurement against current QPL/QML', MARGIN, 767, 7.0, 'F1', '#64748b', 'left');
      drawText('Page ' + (pIdx + 1) + ' of ' + totalPages, PAGE_W - MARGIN, 767, 7.2, 'F2', '#334155', 'right');
    });

    // Assemble %PDF-1.4 binary with exact ASCII byte lengths and xref table
    function toAsciiBytes(str) {
      var arr = new Uint8Array(str.length);
      for (var i = 0; i < str.length; i += 1) {
        arr[i] = str.charCodeAt(i) & 0x7f;
      }
      return arr;
    }

    var pageObjStart = 9;
    var pageKids = [];
    for (var pi = 0; pi < pages.length; pi += 1) {
      pageKids.push((pageObjStart + pi * 2) + ' 0 R');
    }

    var objStrings = [];
    objStrings[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
    objStrings[2] = '2 0 obj\n<< /Type /Pages /Kids [' + pageKids.join(' ') + '] /Count ' + pages.length + ' >>\nendobj\n';
    objStrings[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';
    objStrings[4] = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n';
    objStrings[5] = '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n';
    objStrings[6] = '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n';
    objStrings[7] = '7 0 obj\n<< /Type /ExtGState /ca 1 /CA 1 >>\nendobj\n';
    objStrings[8] = '8 0 obj\n<< /Type /ExtGState /ca 0.22 /CA 1 >>\nendobj\n';

    pages.forEach(function (pgCmds, pIdx) {
      var pgObjNum = pageObjStart + pIdx * 2;
      var stObjNum = pgObjNum + 1;
      var streamBody = pgCmds.join('');
      var streamBytesLen = streamBody.length;
      objStrings[pgObjNum] = pgObjNum + ' 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> /ExtGState << /GS0 7 0 R /GS1 8 0 R >> >> /Contents ' + stObjNum + ' 0 R >>\nendobj\n';
      objStrings[stObjNum] = stObjNum + ' 0 obj\n<< /Length ' + streamBytesLen + ' >>\nstream\n' + streamBody + 'endstream\nendobj\n';
    });

    var chunks = [];
    var header = '%PDF-1.4\n%\x25\x25DLA\n';
    chunks.push(toAsciiBytes(header));
    var bytePos = chunks[0].length;
    var offsets = [0];

    for (var oi = 1; oi < objStrings.length; oi += 1) {
      offsets[oi] = bytePos;
      var oBytes = toAsciiBytes(objStrings[oi]);
      chunks.push(oBytes);
      bytePos += oBytes.length;
    }

    var xrefStart = bytePos;
    var xrefLines = ['xref\n', '0 ' + objStrings.length + '\n', '0000000000 65535 f \n'];
    for (var xi = 1; xi < objStrings.length; xi += 1) {
      var offStr = String(offsets[xi]);
      while (offStr.length < 10) offStr = '0' + offStr;
      xrefLines.push(offStr + ' 00000 n \n');
    }
    var trailer = 'trailer\n<< /Size ' + objStrings.length + ' /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF\n';
    chunks.push(toAsciiBytes(xrefLines.join('') + trailer));
    bytePos += chunks[chunks.length - 1].length;

    var finalPdf = new Uint8Array(bytePos);
    var writePos = 0;
    chunks.forEach(function (ch) {
      finalPdf.set(ch, writePos);
      writePos += ch.length;
    });
    return finalPdf;
  }

  var SAMPLE_CAP_BOM = [
    '# Flight Control Board Capacitor BOM (Mixed MIL / NASA / Commercial / Wildcards)',
    'C101, M3253505E2A105KRTB, 4',
    'C102-C105, M3253505E2Z105KRTB, 4',
    'C106, G311P829AFX105K5N1, 2',
    'C107, C1206C105K3RAC, 2',
    'C108-C110, M3253504E2X104KRTB, 3',
    'C111, 0805 100nF 16V X7R, 4',
    'C112, C0805C104K5RAC, 6',
    'C113, 08055C104KAT2A, 3',
    'C114, M3253504E2*104*, 2',
    'C115, 1206 100nF 50V X7R, 2',
    'C116, CDR32BX103AKZS, 5',
    'C117, M3253504E2A334KRTB, 2',
    'C118, M3253504E2A474KRTB, 4',
    'C119, CWR29HH106KCFB, 3',
    'C120, CWR29KH106KCFB, 2',
    'C121, CWR29KH106*, 1',
    'C122, M3253503E1B102KRMB, 6'
  ].join('\n');

  function parseEiaCapCodeToPf(code) {
    var c = String(code || '').toUpperCase().trim();
    if (!c) return null;
    if (/^R\d+$/.test(c)) {
      var frac = Number('0.' + c.slice(1));
      return isFinite(frac) && frac > 0 ? frac : null;
    }
    var rMatch = c.match(/^(\d+)R(\d+)$/);
    if (rMatch) {
      var valR = Number(rMatch[1] + '.' + rMatch[2]);
      return isFinite(valR) && valR > 0 ? valR : null;
    }
    if (/^\d{3}$/.test(c)) {
      var sig = Number(c.slice(0, 2));
      var mult = Number(c.slice(2, 3));
      var pf = sig * Math.pow(10, mult);
      return isFinite(pf) && pf > 0 ? pf : null;
    }
    return null;
  }

  function parseCapValueTextToPf(text) {
    var s = String(text || '').trim().replace(/\u00b5|\u03bc/gi, 'u');
    var m = s.match(/(\d+(?:\.\d+)?)\s*(pf|nf|uf|mf|f)\b/i);
    if (m) {
      var n = Number(m[1]);
      var u = m[2].toLowerCase();
      if (!isFinite(n) || n <= 0) return null;
      if (u === 'pf') return n;
      if (u === 'nf') return Math.round(n * 1e6) / 1e3;
      if (u === 'uf') return Math.round(n * 1e9) / 1e3;
      if (u === 'mf') return n * 1e9;
      return n * 1e12;
    }
    var uCompact = s.match(/(\d+(?:\.\d+)?)\s*(p|n|u)\b/i);
    if (uCompact) {
      var nv = Number(uCompact[1]);
      var uv = uCompact[2].toLowerCase();
      if (!isFinite(nv) || nv <= 0) return null;
      if (uv === 'p') return nv;
      if (uv === 'n') return Math.round(nv * 1e6) / 1e3;
      if (uv === 'u') return Math.round(nv * 1e9) / 1e3;
    }
    return null;
  }

  function compileBomWildcardTemplate(tpl) {
    var s = String(tpl || '').trim();
    if (!s) return null;
    var parts = s.split(/(<(?:CASE|CAP|VOLT|DIEL|SPEC)>|\*|\?)/i);
    var src = '^';
    var groupOrder = [];
    parts.forEach(function (chunk) {
      if (!chunk) return;
      var up = chunk.toUpperCase();
      if (up === '<CASE>') {
        groupOrder.push('caseId');
        src += '(0402|0603|0805|1206|1210|1812|2220|CWR-?[ABCDEFGHX])';
      } else if (up === '<CAP>') {
        groupOrder.push('cap');
        src += '([0-9]+(?:\\.[0-9]+)?\\s*(?:[uUnNpP][fF]?)?|[0-9R]{3})';
      } else if (up === '<VOLT>') {
        groupOrder.push('volt');
        src += '([0-9]+(?:\\.[0-9]+)?)[vV]?';
      } else if (up === '<DIEL>') {
        groupOrder.push('diel');
        src += '(C0G|NP0|NPO|BP|E1|E2|X7R|BX|X5R|TA)';
      } else if (up === '<SPEC>') {
        groupOrder.push('spec');
        src += '([A-Za-z0-9-]{2,14})';
      } else if (chunk === '*') {
        src += '.*?';
      } else if (chunk === '?') {
        src += '.';
      } else {
        src += chunk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }
    });
    src += '$';
    try {
      return { re: new RegExp(src, 'i'), groups: groupOrder };
    } catch (_e) {
      return null;
    }
  }

  function normDielLabel(raw) {
    var u = String(raw || '').toUpperCase().trim();
    if (!u || /[*?]/.test(u)) return null;
    if (u === 'E1' || u === 'BP' || u === 'N' || u === 'E' || u === 'NP0' || u === 'NPO' || u === 'C0G' || u === 'A' || u === 'G' || u === '5C' || u === 'BG') return 'C0G';
    if (u === 'E2' || u === 'X' || u === 'X7R' || u === 'BX' || u === 'X5R' || u === 'C' || u === 'R' || u === 'R7' || u === 'B') return 'X7R';
    if (u === 'TA' || u === 'TANT' || u === 'MNO2') return 'TA';
    return u;
  }

  function parseCapacitorBomEntry(rawLine, customPattern) {
    var rawTrim = String(rawLine || '').replace(/\r/g, '').trim();
    if (!rawTrim || rawTrim.charAt(0) === '#') return null;

    var cells = rawTrim.split(/[,;\t|]+/).map(function (c) {
      return c.trim().replace(/^["']|["']$/g, '').trim();
    }).filter(Boolean);
    if (!cells.length) return null;

    var refDes = '—';
    var qty = 1;
    var descCells = [];
    cells.forEach(function (cell, ci) {
      if (ci === 0 && /^C\d+(?:\s*[-–]\s*C?\d+)?$/i.test(cell) && cells.length > 1) {
        refDes = cell.toUpperCase();
      } else if (ci === cells.length - 1 && /^\d{1,4}$/.test(cell) && cells.length > 1) {
        qty = Math.max(1, Number(cell));
      } else {
        descCells.push(cell);
      }
    });
    if (!descCells.length) descCells = cells.slice();
    var body = descCells.join(' ').trim();
    var hasWildcard = /[*?#]/.test(body);

    // Pick best candidate PN token for regex decoders (falls back to full body for multi-word descriptions)
    var tokens = body.split(/\s+/).filter(Boolean);
    var partToken = tokens.length === 1 ? tokens[0] : body;
    for (var ti = 0; ti < tokens.length; ti += 1) {
      if (/^(M32535|CDR|CWR|CKS|M123|[GS]311P829|GRM|GCM|VJ|C\d{4}|T4\d{2}|\d{4}[0-9ZY])/i.test(tokens[ti])) {
        partToken = tokens[ti];
        break;
      }
    }
    var upTok = partToken.toUpperCase().replace(/#/g, '?');
    var upBody = body.toUpperCase().replace(/#/g, '?');

    var out = {
      raw: rawTrim,
      refDes: refDes,
      partToken: partToken,
      qty: qty,
      spec: null,
      format: 'Unparsed',
      caseId: null,
      pf: null,
      voltage: null,
      dielectric: null,
      confidence: 'unparsed',
      qplVerified: false,
      qplSpecs: [],
      qplVendors: []
    };

    // 0. Optional custom wildcard template
    if (customPattern) {
      var compiled = compileBomWildcardTemplate(customPattern);
      if (compiled) {
        var cm = body.match(compiled.re) || partToken.match(compiled.re);
        if (cm) {
          out.format = 'Custom Wildcard';
          compiled.groups.forEach(function (gName, gi) {
            var val = (cm[gi + 1] || '').trim();
            if (!val) return;
            if (gName === 'caseId') {
              var cu = val.toUpperCase();
              out.caseId = cu.indexOf('CWR') === 0 ? ('CWR-' + cu.replace(/^CWR-?/, '')) : cu;
            } else if (gName === 'cap') {
              out.pf = parseCapValueTextToPf(val) || parseEiaCapCodeToPf(val);
            } else if (gName === 'volt') {
              out.voltage = Number(val) || null;
            } else if (gName === 'diel') {
              out.dielectric = normDielLabel(val);
            } else if (gName === 'spec') {
              out.spec = val.toUpperCase();
            }
          });
          out.confidence = (out.caseId && out.pf) ? 'wildcard' : 'inferred';
        }
      }
    }

    // 1. MIL-PRF-32535
    var m;
    if (out.confidence === 'unparsed' && (m = upTok.match(/^M32535(0[2-8]|[*?]{2})(E1|E2|BP|[*?]{2})([VWXYZABC*?])([0-9R]{3}|[*?]{3})(.*)$/))) {
      var m325Cases = { '02': '0402', '03': '0603', '04': '0805', '05': '1206', '06': '1210', '07': '1812', '08': '2220' };
      var m325Volts = { V: 4, W: 6.3, X: 10, Y: 16, Z: 25, A: 50, B: 100, C: 200 };
      out.spec = '32535';
      out.format = 'MIL-PRF-32535';
      out.caseId = m325Cases[m[1]] || null;
      out.dielectric = normDielLabel(m[2]);
      out.voltage = m325Volts[m[3]] || null;
      out.pf = /[*?]/.test(m[4]) ? null : parseEiaCapCodeToPf(m[4]);
      var strictTail325 = /^[BCDFGJKM][DGRVZ][MT]/.test(m[5] || '');
      out.confidence = (!hasWildcard && out.caseId && out.voltage && out.pf && strictTail325) ? 'exact' : 'wildcard';
    }

    // 2. MIL-PRF-55681 (CDR)
    if (out.confidence === 'unparsed' && (m = upTok.match(/^(CDR(?:0[1-6]|3[1-7]|[*?]{2}))(BP|BX|BG|[*?]{2})([0-9R]{3}|[*?]{3})([YZABC*?])?(.*)$/))) {
      var cdrCases = {
        CDR01: '0805', CDR02: '1210', CDR03: '1210', CDR04: '1812', CDR05: '2220', CDR06: '2220',
        CDR31: '0805', CDR32: '1206', CDR33: '1210', CDR34: '1812', CDR35: '2220'
      };
      var cdrVolts = { Y: 16, Z: 25, A: 50, B: 100, C: 200 };
      out.spec = '55681';
      out.format = 'MIL-PRF-55681 (CDR)';
      out.caseId = cdrCases[m[1]] || null;
      out.dielectric = normDielLabel(m[2]);
      out.pf = /[*?]/.test(m[3]) ? null : parseEiaCapCodeToPf(m[3]);
      out.voltage = (m[4] && cdrVolts[m[4]]) || null;
      out.confidence = (!hasWildcard && out.caseId && out.voltage && out.pf && m[5] && m[5].length >= 3) ? 'exact' : 'wildcard';
    }

    // 3. NASA S-311-P-829 (G311P829 / S311P829)
    if (out.confidence === 'unparsed' && (m = upTok.match(/^[GS]311P829[A-Z*?]?([ABCDEFGHJKLMNPQR*?])([XNE*?])([0-9R]{3}|[*?]{3})([BCDFGJKM*?])?([51290*?])?(.*)$/))) {
      var s311Cases = { A: '0402', D: '0603', E: '0805', F: '1206', R: '1812' };
      var s311Volts = { '5': 10, '1': 16, '2': 25, '9': 50, '0': 100 };
      out.spec = 'S311P829';
      out.format = 'NASA S-311-P-829';
      out.caseId = s311Cases[m[1]] || null;
      out.dielectric = normDielLabel(m[2]);
      out.pf = /[*?]/.test(m[3]) ? null : parseEiaCapCodeToPf(m[3]);
      out.voltage = (m[5] && s311Volts[m[5]]) || null;
      out.confidence = (!hasWildcard && out.caseId && out.voltage && out.pf) ? 'exact' : 'wildcard';
    }

    // 4. MIL-PRF-55365 (CWR)
    if (out.confidence === 'unparsed' && (m = upTok.match(/^CWR(06|09|11|19|26|29|[*?]{2})([CDFHJKMN*?])([A-Z*?])?([0-9R]{3}|[*?]{3})(?:([JKM*?])([MPBRSCDT*?])([ABCDEFGHX])?)?(.*)$/))) {
      var cwrVolts = { C: 4, D: 6, F: 10, H: 15, J: 20, K: 25, M: 35, N: 50 };
      out.spec = '55365';
      out.format = 'MIL-PRF-55365 (CWR' + (/^\d+$/.test(m[1]) ? m[1] : '') + ')';
      out.voltage = cwrVolts[m[2]] || null;
      out.pf = /[*?]/.test(m[4]) ? null : parseEiaCapCodeToPf(m[4]);
      out.dielectric = 'TA';
      if (m[7]) out.caseId = 'CWR-' + m[7];
      else if (m[1] === '11') out.caseId = 'CWR11';
      out.confidence = (!hasWildcard && out.voltage && out.pf && out.caseId) ? 'exact' : 'wildcard';
    }

    // 5. MIL-PRF-123 (CKS)
    if (out.confidence === 'unparsed' && (m = upTok.match(/^CKS5([1-7])(BP|BX|BG|[*?]{2})([0-9R]{3}|[*?]{3})([YZABC*?])?(.*)$/))) {
      var cksCases = { '1': '0805', '2': '1206', '3': '1210', '4': '1812', '5': '0603', '6': '2220', '7': '2220' };
      var cksVolts = { Y: 16, Z: 25, A: 50, B: 100, C: 200 };
      out.spec = 'MIL-PRF-123';
      out.format = 'MIL-PRF-123 (CKS)';
      out.caseId = cksCases[m[1]] || null;
      out.dielectric = normDielLabel(m[2]);
      out.pf = /[*?]/.test(m[3]) ? null : parseEiaCapCodeToPf(m[3]);
      out.voltage = (m[4] && cksVolts[m[4]]) || null;
      out.confidence = (!hasWildcard && out.caseId && out.pf && out.voltage) ? 'exact' : 'wildcard';
    }

    // 6. Commercial Series: KEMET C0805C104K5RAC / AVX 08055C104KAT2A / Murata GRM / Vishay VJ / KEMET T429
    if (out.confidence === 'unparsed' && (m = upTok.match(/^C(0402|0603|0805|1206|1210|1812|2220)[CT]?([0-9R]{3})([BCDFGJKM*?])([9843512*?])([RGXC*?])/))) {
      var kVolts = { '9': 6.3, '8': 10, '4': 16, '3': 25, '5': 50, '1': 100, '2': 200 };
      out.spec = 'COMM';
      out.format = 'Commercial KEMET MLCC';
      out.caseId = m[1];
      out.pf = parseEiaCapCodeToPf(m[2]);
      out.voltage = kVolts[m[4]] || null;
      out.dielectric = normDielLabel(m[5]);
      out.confidence = hasWildcard ? 'wildcard' : 'exact';
    }
    if (out.confidence === 'unparsed' && (m = upTok.match(/^(0402|0603|0805|1206|1210|1812|2220)([46ZY35127])([AC])([0-9R]{3})/))) {
      var aVolts = { '4': 4, '6': 6.3, Z: 10, Y: 16, '3': 25, '5': 50, '1': 100, '2': 200, '7': 500 };
      out.spec = 'COMM';
      out.format = 'Commercial AVX MLCC';
      out.caseId = m[1];
      out.voltage = aVolts[m[2]] || null;
      out.dielectric = normDielLabel(m[3]);
      out.pf = parseEiaCapCodeToPf(m[4]);
      out.confidence = hasWildcard ? 'wildcard' : 'exact';
    }
    if (out.confidence === 'unparsed' && (m = upTok.match(/^(?:GRM|GCM)(15|18|21|31|32|43|55)[0-9A-Z](5C|R7)(0G|0J|1A|1C|1E|1H|2A|2D)([0-9R]{3})/))) {
      var muCases = { '15': '0402', '18': '0603', '21': '0805', '31': '1206', '32': '1210', '43': '1812', '55': '2220' };
      var muVolts = { '0G': 4, '0J': 6.3, '1A': 10, '1C': 16, '1E': 25, '1H': 50, '2A': 100, '2D': 200 };
      out.spec = 'COMM';
      out.format = 'Commercial Murata MLCC';
      out.caseId = muCases[m[1]] || null;
      out.dielectric = normDielLabel(m[2]);
      out.voltage = muVolts[m[3]] || null;
      out.pf = parseEiaCapCodeToPf(m[4]);
      out.confidence = hasWildcard ? 'wildcard' : 'exact';
    }
    if (out.confidence === 'unparsed' && (m = upTok.match(/^T(?:429|491|492|495)([ABCDEFGHX])([0-9R]{3})[JKM](004|006|010|015|016|020|025|035|050)/))) {
      out.spec = 'COMM-TA';
      out.format = 'Commercial KEMET Tantalum';
      out.caseId = 'CWR-' + m[1];
      out.pf = parseEiaCapCodeToPf(m[2]);
      out.voltage = Number(m[3]);
      out.dielectric = 'TA';
      out.confidence = hasWildcard ? 'wildcard' : 'exact';
    }

    // 7. Universal Wildcard & Free-Text Fallback
    if (out.confidence === 'unparsed') {
      var normText = upBody.replace(/[*?#/_|+]+/g, ' ');
      var cMatch = normText.match(/\b(0402|0603|0805|1206|1210|1812|2220)\b/);
      var cwrMatch = normText.match(/\bCWR[-\s]?([ABCDEFGHX])\b/);
      var caseFound = cMatch ? cMatch[1] : (cwrMatch ? ('CWR-' + cwrMatch[1]) : null);

      var vMatch = normText.match(/\b(\d+(?:\.\d+)?)\s*V(?:DC)?\b/);
      var voltFound = vMatch ? Number(vMatch[1]) : null;

      var capFound = parseCapValueTextToPf(normText);
      if (!capFound) {
        var tokParts = normText.split(/\s+/);
        for (var k = 0; k < tokParts.length; k += 1) {
          var tk = tokParts[k];
          if (tk === caseFound || /^\d+V/.test(tk)) continue;
          if (/^([1-9]\d[0-7]|[0-9]R\d|R\d{2})$/.test(tk)) {
            capFound = parseEiaCapCodeToPf(tk);
            if (capFound) break;
          }
        }
      }
      var dMatch = normText.match(/\b(C0G|NP0|NPO|BP|E1|E2|X7R|BX|X5R|TA)\b/);
      var dielFound = dMatch ? normDielLabel(dMatch[1]) : (caseFound && caseFound.indexOf('CWR-') === 0 ? 'TA' : null);

      var hits = (caseFound ? 1 : 0) + (capFound ? 1 : 0) + (voltFound ? 1 : 0) + (dielFound ? 1 : 0);
      if (hits >= 2 || (hasWildcard && hits >= 1)) {
        out.caseId = caseFound;
        out.pf = capFound;
        out.voltage = voltFound;
        out.dielectric = dielFound;
        out.spec = /M32535/.test(upTok) ? '32535' : (/CDR/.test(upTok) ? '55681' : (/CWR/.test(upTok) ? '55365' : 'TEXT'));
        out.format = hasWildcard ? 'Wildcard Pattern' : 'Free-Text Spec';
        out.confidence = hasWildcard ? 'wildcard' : 'inferred';
      }
    }

    // Cross-check QPL availability when Case + Voltage + Cap are known
    if (out.caseId && out.voltage && out.pf) {
      var chkSpec = (out.spec === '32535' || out.spec === '55681' || out.spec === '55365' || out.spec === 'S311P829') ? out.spec : null;
      var avAll = getCellAvailability(out.caseId, mapColVoltageForSpec(chkSpec || '32535', out.voltage), out.pf, {
        specs: chkSpec ? (function () { var s = {}; s[chkSpec] = true; return s; })() : { '32535': true, '55681': true, 'S311P829': true, '55365': true },
        vendors: { kemet: true, avx: true, vishay: true, presidio: true },
        dielectric: out.dielectric || 'all'
      });
      if (avAll.length) {
        out.qplVerified = true;
        out.qplSpecs = avAll.map(function (a) { return a.specId; });
        var vMap = {};
        avAll.forEach(function (a) { a.vendors.forEach(function (vk) { vMap[vk] = true; }); });
        out.qplVendors = Object.keys(vMap);
      }
    }
    return out;
  }

  function analyzeCapacitorBom(rawText, opts) {
    var options = opts || {};
    var customPattern = options.pattern || '';
    var lines = String(rawText || '').split(/\r?\n/);
    var entries = [];
    var headerSkipRe = /^\s*(ref|refdes|designator|line|item|part\s*(?:no|num|number)|pn|mpn|mfr)\b/i;

    lines.forEach(function (ln, idx) {
      var trimmed = ln.trim();
      if (!trimmed || trimmed.charAt(0) === '#') return;
      var parsed = parseCapacitorBomEntry(trimmed, customPattern);
      if (!parsed) return;
      if (idx === 0 && parsed.confidence === 'unparsed' && headerSkipRe.test(trimmed)) return;
      parsed.lineNumber = idx + 1;
      entries.push(parsed);
    });

    var uniquePnMap = {};
    var parsedCount = 0;
    var wildcardCount = 0;
    var unparsedCount = 0;
    var totalQty = 0;

    var caseBuckets = {};
    var voltBuckets = {};
    var scatterMap = {};

    entries.forEach(function (ent) {
      totalQty += ent.qty;
      var pnKey = ent.partToken.toUpperCase();
      if (!uniquePnMap[pnKey]) {
        uniquePnMap[pnKey] = {
          pnKey: pnKey,
          partToken: ent.partToken,
          spec: ent.spec,
          format: ent.format,
          caseId: ent.caseId,
          pf: ent.pf,
          voltage: ent.voltage,
          dielectric: ent.dielectric,
          confidence: ent.confidence,
          qplVerified: ent.qplVerified,
          qplSpecs: ent.qplSpecs,
          qplVendors: ent.qplVendors,
          qty: 0,
          refs: []
        };
      }
      uniquePnMap[pnKey].qty += ent.qty;
      if (ent.refDes && ent.refDes !== '—') uniquePnMap[pnKey].refs.push(ent.refDes);

      if (ent.confidence === 'unparsed') unparsedCount += 1;
      else parsedCount += 1;
      if (ent.confidence === 'wildcard') wildcardCount += 1;

      var cKey = ent.caseId || 'Unknown';
      if (!caseBuckets[cKey]) caseBuckets[cKey] = { caseId: cKey, pnSet: {}, qty: 0 };
      caseBuckets[cKey].pnSet[pnKey] = true;
      caseBuckets[cKey].qty += ent.qty;

      var vKey = ent.voltage != null ? String(ent.voltage) : 'Unknown';
      if (!voltBuckets[vKey]) voltBuckets[vKey] = { voltage: ent.voltage, label: vKey === 'Unknown' ? 'Unk V' : (vKey + 'V'), pnSet: {}, qty: 0 };
      voltBuckets[vKey].pnSet[pnKey] = true;
      voltBuckets[vKey].qty += ent.qty;

      if (ent.caseId && ent.pf) {
        var sKey = ent.caseId + '_' + ent.pf + '_' + (ent.voltage || 'u');
        if (!scatterMap[sKey]) {
          scatterMap[sKey] = {
            key: sKey,
            caseId: ent.caseId,
            pf: ent.pf,
            voltage: ent.voltage,
            qty: 0,
            pnSet: {},
            specs: {}
          };
        }
        scatterMap[sKey].qty += ent.qty;
        scatterMap[sKey].pnSet[pnKey] = true;
        if (ent.spec) scatterMap[sKey].specs[ent.spec] = true;
      }
    });

    var uniquePns = Object.keys(uniquePnMap).map(function (k) { return uniquePnMap[k]; });
    var caseOrderIds = getOrderedCaseColumns('bySize').map(function (c) { return c.id; });
    var byCase = Object.keys(caseBuckets).map(function (k) {
      return { caseId: k, uniqueCount: Object.keys(caseBuckets[k].pnSet).length, qty: caseBuckets[k].qty };
    }).sort(function (a, b) {
      var ia = caseOrderIds.indexOf(a.caseId);
      var ib = caseOrderIds.indexOf(b.caseId);
      if (ia === -1 && ib === -1) return a.caseId.localeCompare(b.caseId);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });

    var byVoltage = Object.keys(voltBuckets).map(function (k) {
      return { voltage: voltBuckets[k].voltage, label: voltBuckets[k].label, uniqueCount: Object.keys(voltBuckets[k].pnSet).length, qty: voltBuckets[k].qty };
    }).sort(function (a, b) {
      if (a.voltage == null && b.voltage == null) return 0;
      if (a.voltage == null) return 1;
      if (b.voltage == null) return -1;
      return a.voltage - b.voltage;
    });

    var opportunities = [];
    var eliminablePns = {};

    function pickBestQplTarget(members, targetCase, targetPf, targetVolt, targetDiel) {
      var av32535 = getCellAvailability(targetCase, mapColVoltageForSpec('32535', targetVolt), targetPf, {
        specs: { '32535': true },
        vendors: { kemet: true, avx: true, vishay: true, presidio: true },
        dielectric: targetDiel === 'C0G' ? 'E1' : 'E2'
      });
      if (av32535.length) {
        var cfg = {
          specId: '32535',
          caseId: targetCase,
          dielectric: av32535[0].dielectric,
          voltage: targetVolt,
          pf: targetPf,
          tolerance: 'K',
          termination: 'R',
          level: 'T'
        };
        return { pin: buildMilSpecPin(cfg).pin, cfg: cfg, isQpl: true };
      }
      var qplMem = members.filter(function (u) { return u.qplVerified && u.voltage === targetVolt; })[0] || members[0];
      return { pin: qplMem ? qplMem.partToken : (targetCase + ' ' + formatPf(targetPf) + ' ' + targetVolt + 'V'), cfg: null, isQpl: Boolean(qplMem && qplMem.qplVerified) };
    }

    // Rule A: Voltage / Spec / Commercial vs MIL Redundancy (same Case + Capacitance)
    var byCaseCap = {};
    uniquePns.forEach(function (u) {
      if (!u.caseId || !u.pf) return;
      var k = u.caseId + '_' + u.pf;
      if (!byCaseCap[k]) byCaseCap[k] = [];
      byCaseCap[k].push(u);
    });
    Object.keys(byCaseCap).forEach(function (k) {
      var mems = byCaseCap[k];
      if (mems.length < 2) return;
      var voltsHere = mems.map(function (m) { return m.voltage; }).filter(function (v) { return v != null; });
      var maxV = voltsHere.length ? Math.max.apply(null, voltsHere) : 50;
      var distinctVolts = [];
      voltsHere.forEach(function (v) { if (distinctVolts.indexOf(v) === -1) distinctVolts.push(v); });
      distinctVolts.sort(function (a, b) { return a - b; });
      var leadDiel = mems[0].dielectric || 'X7R';
      var target = pickBestQplTarget(mems, mems[0].caseId, mems[0].pf, maxV, leadDiel);
      var keepKey = target.pin.toUpperCase();
      var affKeys = [];
      mems.forEach(function (m) {
        if (m.pnKey !== keepKey) {
          eliminablePns[m.pnKey] = true;
          affKeys.push(m.pnKey);
        }
      });
      if (!mems.some(function (m) { return m.pnKey === keepKey; }) && mems.length) {
        keepKey = mems.slice().sort(function (a, b) { return (b.voltage || 0) - (a.voltage || 0); })[0].pnKey;
        affKeys = mems.filter(function (m) { return m.pnKey !== keepKey; }).map(function (m) { return m.pnKey; });
      }
      var totalQ = mems.reduce(function (s, m) { return s + m.qty; }, 0);
      var voltSpanTxt = distinctVolts.length >= 2 ? (distinctVolts.map(function (v) { return v + 'V'; }).join(' / ') + ' → ' + maxV + 'V') : (maxV + 'V');
      opportunities.push({
        id: 'opp_v_' + mems[0].caseId + '_' + mems[0].pf,
        ruleType: 'voltage_spec',
        rule: distinctVolts.length >= 2 ? 'Voltage & Spec Redundancy' : 'Spec / QPL Consolidation',
        severity: 'high',
        title: mems[0].caseId + ' · ' + formatPf(mems[0].pf) + ' has ' + mems.length + ' variants (' + voltSpanTxt + ', ' + totalQ + ' pcs)',
        detail: 'Consolidating ' + voltSpanTxt + ' and commercial/wildcard variants up to ' + maxV + 'V ' + (target.isQpl ? 'QPL ' : '') + 'part eliminates ' + (mems.length - 1) + ' BOM line items and lowers X7R DC-bias droop on lower rails.',
        recommendedPin: target.pin,
        recommendedCfg: target.cfg,
        targetVoltage: maxV,
        voltages: distinctVolts,
        affectedPns: mems.map(function (m) { return m.partToken + (m.voltage ? (' (' + m.voltage + 'V)') : ' (Unk V)'); }),
        affectedPnKeys: affKeys,
        keepPnKey: keepKey,
        pnsSaved: mems.length - 1,
        clusterKey: mems[0].caseId + '_' + mems[0].pf
      });
    });

    // Rule B: Adjacent Case Size Redundancy (same Cap + Voltage across different packages)
    var byCapVolt = {};
    uniquePns.forEach(function (u) {
      if (!u.caseId || !u.pf || !u.voltage) return;
      var k = u.pf + '_' + u.voltage;
      if (!byCapVolt[k]) byCapVolt[k] = [];
      byCapVolt[k].push(u);
    });
    var footprintSplitPf = {};
    Object.keys(byCapVolt).forEach(function (k) {
      var mems = byCapVolt[k];
      var distinctCases = {};
      mems.forEach(function (m) { distinctCases[m.caseId] = true; });
      var caseList = Object.keys(distinctCases);
      if (caseList.length < 2) return;
      caseList.sort(function (a, b) {
        var ia = caseOrderIds.indexOf(a);
        var ib = caseOrderIds.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
      footprintSplitPf[mems[0].pf] = caseList;
      var prefCase = caseList[0];
      var target = pickBestQplTarget(mems, prefCase, mems[0].pf, mems[0].voltage, mems[0].dielectric);
      var keepM = mems.filter(function (m) { return m.caseId === prefCase; })[0] || mems[0];
      var affKeysB = mems.filter(function (m) { return m.pnKey !== keepM.pnKey; }).map(function (m) { return m.pnKey; });
      affKeysB.forEach(function (ak) { eliminablePns[ak] = true; });
      opportunities.push({
        id: 'opp_f_' + mems[0].pf + '_' + mems[0].voltage,
        ruleType: 'footprint',
        rule: 'Footprint Redundancy',
        severity: 'medium',
        title: formatPf(mems[0].pf) + ' @ ' + mems[0].voltage + 'V split across ' + caseList.join(' & '),
        detail: 'Verify board thermal/voltage stress to unify both footprints onto ' + prefCase + ' (smallest common QPL size) or higher CV package.',
        recommendedPin: target.pin,
        recommendedCfg: target.cfg,
        targetVoltage: mems[0].voltage,
        voltages: [mems[0].voltage],
        affectedPns: mems.map(function (m) { return m.partToken + ' (' + m.caseId + ')'; }),
        affectedPnKeys: affKeysB,
        keepPnKey: keepM.pnKey,
        pnsSaved: caseList.length - 1,
        clusterKey: null
      });
    });

    // Rule C: Close-Value Decoupling Redundancy (same Case + Voltage, ratio <= 1.55x)
    var byCaseVolt = {};
    uniquePns.forEach(function (u) {
      if (!u.caseId || !u.pf || !u.voltage) return;
      var k = u.caseId + '_' + u.voltage;
      if (!byCaseVolt[k]) byCaseVolt[k] = [];
      byCaseVolt[k].push(u);
    });
    Object.keys(byCaseVolt).forEach(function (k) {
      var mems = byCaseVolt[k].slice().sort(function (a, b) { return a.pf - b.pf; });
      for (var i = 0; i < mems.length - 1; i += 1) {
        var lo = mems[i];
        var hi = mems[i + 1];
        if (hi.pf > lo.pf && (hi.pf / lo.pf) <= 1.55) {
          eliminablePns[lo.pnKey] = true;
          opportunities.push({
            id: 'opp_c_' + lo.caseId + '_' + lo.voltage + '_' + lo.pf,
            ruleType: 'close_value',
            rule: 'Close-Value Decoupling',
            severity: 'low',
            title: lo.caseId + ' @ ' + lo.voltage + 'V: ' + formatPf(lo.pf) + ' vs ' + formatPf(hi.pf),
            detail: formatPf(lo.pf) + ' and ' + formatPf(hi.pf) + ' differ by only ' + Math.round((hi.pf / lo.pf - 1) * 100) + '%. Unless tuning an RF filter/PLL, standardize on ' + formatPf(hi.pf) + '.',
            recommendedPin: hi.partToken,
            recommendedCfg: null,
            targetVoltage: hi.voltage,
            voltages: [hi.voltage],
            affectedPns: [lo.partToken + ' (' + formatPf(lo.pf) + ')', hi.partToken + ' (' + formatPf(hi.pf) + ')'],
            affectedPnKeys: [lo.pnKey],
            keepPnKey: hi.pnKey,
            pnsSaved: 1,
            clusterKey: null
          });
        }
      }
    });

    var redClusterKeys = {};
    var oppByCluster = {};
    opportunities.forEach(function (op) {
      if (op.clusterKey) {
        redClusterKeys[op.clusterKey] = true;
        oppByCluster[op.clusterKey] = op;
      }
    });

    // Build Matrix structure (Case Sizes x Capacitance values)
    var orderedAllCases = getOrderedCaseColumns('bySize');
    var matrixCases = byCase
      .filter(function (bk) { return bk.caseId !== 'Unknown'; })
      .map(function (bk) {
        var meta = orderedAllCases.filter(function (c) { return c.id === bk.caseId; })[0];
        return meta || { id: bk.caseId, label: bk.caseId, family: bk.caseId.indexOf('CWR') === 0 ? 'cwr29' : 'mlcc', volMm3: 10, mm: '' };
      });
    var distinctPfs = [];
    uniquePns.forEach(function (u) {
      if (u.pf && distinctPfs.indexOf(u.pf) === -1) distinctPfs.push(u.pf);
    });
    distinctPfs.sort(function (a, b) { return a - b; });
    var matrixCapRows = distinctPfs.map(function (pf) {
      return {
        pf: pf,
        label: formatPf(pf),
        eia: toEiaCapCode(pf),
        footprintSplitCases: footprintSplitPf[pf] || [],
        hasFootprintSplit: Boolean(footprintSplitPf[pf] && footprintSplitPf[pf].length >= 2)
      };
    });
    var matrixCells = {};
    matrixCases.forEach(function (mc) {
      matrixCapRows.forEach(function (mr) {
        var cKey = mc.id + '_' + mr.pf;
        var cellItems = uniquePns.filter(function (u) { return u.caseId === mc.id && u.pf === mr.pf; })
          .slice()
          .sort(function (a, b) { return (b.voltage || -1) - (a.voltage || -1); });
        if (!cellItems.length) return;
        var dVolts = [];
        cellItems.forEach(function (ci) {
          if (ci.voltage != null && dVolts.indexOf(ci.voltage) === -1) dVolts.push(ci.voltage);
        });
        dVolts.sort(function (a, b) { return a - b; });
        var op = oppByCluster[cKey] || null;
        matrixCells[cKey] = {
          key: cKey,
          caseId: mc.id,
          pf: mr.pf,
          totalQty: cellItems.reduce(function (s, it) { return s + it.qty; }, 0),
          uniqueCount: cellItems.length,
          items: cellItems,
          distinctVoltages: dVolts,
          hasVoltageSpread: dVolts.length >= 2,
          hasSpecSpread: cellItems.length >= 2,
          isRedundant: dVolts.length >= 2 || cellItems.length >= 2,
          oppId: op ? op.id : null,
          recommendedPin: op ? op.recommendedPin : null,
          recommendedVoltage: op ? op.targetVoltage : (dVolts.length ? dVolts[dVolts.length - 1] : null),
          recommendedCfg: op ? op.recommendedCfg : null,
          pnsSaved: op ? op.pnsSaved : 0
        };
      });
    });

    // Build Case x Voltage heatmap grid
    var gridCells = {};
    var multiVoltCases = {};
    byCase.forEach(function (bk) {
      var vCountForCase = 0;
      byVoltage.forEach(function (vk) {
        var matchedPns = uniquePns.filter(function (u) {
          return (u.caseId || 'Unknown') === bk.caseId && u.voltage === vk.voltage;
        });
        if (!matchedPns.length) return;
        if (vk.voltage != null) vCountForCase += 1;
        var vTag = vk.voltage != null ? String(vk.voltage) : 'u';
        gridCells[bk.caseId + '_' + vTag] = {
          caseId: bk.caseId,
          voltage: vk.voltage,
          uniqueCount: matchedPns.length,
          qty: matchedPns.reduce(function (s, m) { return s + m.qty; }, 0),
          caps: matchedPns.map(function (m) { return m.pf ? formatPf(m.pf) : m.partToken; })
        };
      });
      multiVoltCases[bk.caseId] = vCountForCase;
    });

    var scatterPoints = Object.keys(scatterMap).map(function (sk) {
      var pt = scatterMap[sk];
      var pnCount = Object.keys(pt.pnSet).length;
      var cellObj = matrixCells[pt.caseId + '_' + pt.pf];
      return {
        key: pt.key,
        cellKey: pt.caseId + '_' + pt.pf,
        caseId: pt.caseId,
        pf: pt.pf,
        voltage: pt.voltage,
        qty: pt.qty,
        uniqueCount: pnCount,
        pnTokens: Object.keys(pt.pnSet),
        voltageCountInCluster: cellObj ? cellObj.distinctVoltages.length : 1,
        hasRedundancy: pnCount > 1 || Boolean(redClusterKeys[pt.caseId + '_' + pt.pf])
      };
    });

    var uniquePnsSaved = Math.min(Math.max(0, uniquePns.length - 1), Object.keys(eliminablePns).length);
    var consolidationPct = uniquePns.length > 0 ? Math.round((uniquePnsSaved / uniquePns.length) * 100) : 0;

    return {
      entries: entries,
      uniquePns: uniquePns,
      totalLines: entries.length,
      totalQty: totalQty,
      uniqueCount: uniquePns.length,
      parsedCount: parsedCount,
      wildcardCount: wildcardCount,
      unparsedCount: unparsedCount,
      byCase: byCase,
      byVoltage: byVoltage,
      matrix: {
        cases: matrixCases,
        capRows: matrixCapRows,
        cells: matrixCells
      },
      caseVoltGrid: {
        cases: byCase.map(function (b) { return b.caseId; }),
        voltages: byVoltage.map(function (v) { return v.voltage; }),
        cells: gridCells,
        multiVoltCases: multiVoltCases
      },
      scatterPoints: scatterPoints,
      opportunities: opportunities,
      uniquePnsSaved: uniquePnsSaved,
      postConsolidationPns: Math.max(0, uniquePns.length - uniquePnsSaved),
      consolidationPct: consolidationPct
    };
  }

  function exportBomConsolidationCsv(analysis, appliedOppIds) {
    var an = analysis || analyzeCapacitorBom('');
    var applied = appliedOppIds || {};
    var mergedMap = {};
    (an.opportunities || []).forEach(function (op) {
      if (applied[op.id] && op.affectedPnKeys) {
        op.affectedPnKeys.forEach(function (pk) {
          mergedMap[pk] = op.recommendedPin;
        });
      }
    });
    function esc(v) {
      var s = String(v == null ? '' : v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    var lines = [];
    lines.push(['Line', 'RefDes', 'PartToken', 'Format', 'Confidence', 'Case', 'Cap', 'WVDC', 'Dielectric', 'Qty', 'QPLVerified', 'QPLSpecs', 'WhatIfStatus'].join(','));
    an.entries.forEach(function (e) {
      var pk = String(e.partToken || '').toUpperCase();
      var wf = mergedMap[pk] ? ('Merged -> ' + mergedMap[pk]) : 'Kept';
      lines.push([
        e.lineNumber || '',
        esc(e.refDes),
        esc(e.partToken),
        esc(e.format),
        esc(e.confidence),
        esc(e.caseId || ''),
        esc(e.pf ? formatPf(e.pf) : ''),
        e.voltage != null ? e.voltage : '',
        esc(e.dielectric || ''),
        e.qty,
        e.qplVerified ? 'Yes' : 'No',
        esc((e.qplSpecs || []).join(';')),
        esc(wf)
      ].join(','));
    });
    lines.push('');
    lines.push(['ConsolidationRule', 'Summary', 'PNsSaved', 'RecommendedCommonPart', 'AffectedParts', 'Simulated'].join(','));
    an.opportunities.forEach(function (op) {
      lines.push([
        esc(op.rule),
        esc(op.title),
        op.pnsSaved,
        esc(op.recommendedPin),
        esc((op.affectedPns || []).join(' | ')),
        applied[op.id] ? 'Yes' : 'No'
      ].join(','));
    });
    return lines.join('\n');
  }

  function exportEngineeringSummaryMarkdown(cfg, op, compareList) {
    var pinObj = buildMilSpecPin(cfg);
    var m = computeOperatingMetrics(cfg, op);
    var xrefs = getVendorCrossRefs(cfg);
    var lines = [
      '## MIL-Spec Capacitor Engineering Summary',
      '',
      '- **Selected PIN:** `' + pinObj.pin + '` (' + pinObj.specLabel + ')',
      '- **Case / Dielectric / Rated WVDC:** ' + m.caseId + ' · ' + m.dielectric + ' · ' + m.ratedV + ' VDC',
      '- **Nominal Capacitance:** ' + formatPf(m.nominalCapPf),
      '- **Operating Point (`V_app` / Temp / Tier):** ' + m.appliedV + ' VDC (' + m.deratingPct + '% of rated — **' + m.deratingStatus + '** vs ' + m.limitPct + '% limit) · ' + m.tempC + ' °C',
      '- **Effective Capacitance (`C_eff`):** ' + formatPf(m.effectiveCapPf) + ' (' + m.dcBiasRetPct + '% DC-bias retention)',
      '- **Parasitics & Geometry:** Typ ESR ' + m.esrMohm + ' mΩ · ESL ' + m.eslNh + ' nH · SRF ' + m.srfMhz + ' MHz · Max Height ' + m.heightMm + ' mm' + (m.minSeriesOhm > 0 ? ' · Min Ta R_s ≥ ' + m.minSeriesOhm + ' Ω' : ''),
      '',
      '### QPL Vendor Cross-References',
      '| Vendor | Status | Manufacturer Ref | Max QPL @ Case/V |',
      '| --- | --- | --- | --- |'
    ];
    xrefs.forEach(function (x) {
      lines.push('| ' + x.name + ' | ' + (x.qualified ? 'QPL Qualified' : 'Not QPL') + ' | `' + (x.vendorRef || x.reason) + '` | ' + (x.maxCapPf ? formatPf(x.maxCapPf) : '—') + ' |');
    });

    if (Array.isArray(compareList) && compareList.length > 0) {
      lines.push('', '### Side-by-Side Candidate Comparison (@ ' + m.appliedV + ' VDC)', '| PIN | Spec / Diel | Case | C_nom | C_eff @ V_app | Derating | ESR / SRF | QPL Vendors |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
      compareList.forEach(function (item) {
        var ipin = buildMilSpecPin(item).pin;
        var im = computeOperatingMetrics(item, op);
        var av = getCellAvailability(item.caseId, mapColVoltageForSpec(item.specId, item.voltage), item.pf, {
          specs: (function () { var o = {}; o[item.specId] = true; return o; })(),
          vendors: { kemet: true, avx: true, vishay: true, presidio: true }
        }).filter(function (a) { return a.dielectric === item.dielectric; });
        var vStr = av.length ? av[0].vendors.map(function (v) { return CAP_VENDORS[v].code; }).join('/') : '—';
        lines.push('| `' + ipin + '` | ' + item.specId + ' ' + item.dielectric + ' | ' + item.caseId + ' | ' + formatPf(im.nominalCapPf) + ' | ' + formatPf(im.effectiveCapPf) + ' | ' + im.deratingPct + '% (' + im.deratingStatus + ') | ' + im.esrMohm + ' mΩ / ' + im.srfMhz + ' MHz | ' + vStr + ' |');
      });
    }
    return lines.join('\n');
  }

  function computeDensityComparison(voltage, dielectricMode) {
    var v = Number(voltage) || 50;
    var vTa = ({ 4: 4, 6.3: 6, 10: 10, 16: 15, 25: 25, 50: 50 }[v]) || v;
    var d32535 = dielectricMode === 'C0G' ? 'E1' : 'E2';
    var d55681 = dielectricMode === 'C0G' ? 'BP' : 'BX';
    return CAP_CASE_COLUMNS.filter(function (c) { return c.family === 'mlcc'; }).map(function (c) {
      var p55681 = maxCapAcrossVendors('55681', d55681, c.id, v);
      var p32535 = maxCapAcrossVendors('32535', d32535, c.id, v);
      var p55365 = 0;
      (c.cwrEquivCases || []).forEach(function (cwrCaseId) {
        var mx = maxCapAcrossVendors('55365', 'TA', cwrCaseId, vTa);
        if (mx > p55365) p55365 = mx;
      });
      var ratio32535vs55681 = (p55681 > 0 && p32535 > 0) ? +(p32535 / p55681).toFixed(1) : null;
      var ratio55365vs32535 = (p32535 > 0 && p55365 > 0) ? +(p55365 / p32535).toFixed(1) : null;
      return {
        caseId: c.id,
        cdr: c.cdr || '—',
        cwr: c.cwrLabel,
        volMm3: c.volMm3,
        max55681Pf: p55681,
        max32535Pf: p32535,
        max55365Pf: p55365,
        ratio32535vs55681: ratio32535vs55681,
        ratio55365vs32535: ratio55365vs32535
      };
    });
  }

  function getVendorLeadershipSummary() {
    return [
      {
        caseId: '0402',
        aliases: 'M32535/02 (No CDR/CWR)',
        densityLeader: 'KEMET (51 nF @ 4–25V X7R) · AVX (22 nF @ 50V, 6.8 nF @ 100V X7R)',
        voltageLeader: 'AVX (100V X7R 6.8 nF) · KEMET (100V C0G 330 pF)',
        flexLowEsr: 'AVX Flexiterm® (R) · KEMET Z/G (D/R/V N/A in 0402)',
        note: '55681 & 55365 do not exist in 0402. KEMET covers 4–10V (39 pF–51 nF); AVX extends X7R to 100V.'
      },
      {
        caseId: '0603',
        aliases: 'M32535/03 (No CDR/CWR)',
        densityLeader: 'KEMET (220 nF @ 4–10V X7R, 4.7 nF C0G) · AVX (120 nF @ 50V X7R)',
        voltageLeader: 'KEMET (200V C0G 82 pF) · AVX (100V X7R 22 nF)',
        flexLowEsr: 'AVX Flexiterm® (R) · KEMET Flex (R/V) & Std (Z/G)',
        note: 'KEMET leads 4–10V X7R (220 nF) & 200V C0G; AVX leads 50V (120 nF vs 6.8 nF) & 100V X7R (22 nF).'
      },
      {
        caseId: '0805',
        aliases: 'M32535/04 · CDR31 · ≈ CWR29 Case A (1005)',
        densityLeader: 'KEMET (1 µF @ 4–10V, 10 nF C0G) · AVX (1 µF @ 16/25V, 470 nF @ 50V X7R = 26.1× CDR31) · CWR29 A (6.8 µF @ 4V)',
        voltageLeader: 'KEMET (200V C0G 820 pF) · AVX (100V X7R 100 nF) · CWR29 A (35V)',
        flexLowEsr: '3-Vendor QPL on 55681 CDR31; KEMET T429 + AVX TAZ on CWR29 Case A (2.54×1.27 mm)',
        note: '55681 CDR31 caps at 680 pF BP / 18 nF BX while AVX 32535 X7R reaches 470 nF @ 50V; CWR29 Case A covers 0.1–6.8 µF.'
      },
      {
        caseId: '1206',
        aliases: 'M32535/05 · CDR32 · ≈ CWR29 B/C',
        densityLeader: '32535: KEMET (3.3 µF @ 4–10V), AVX (2.2 µF @ 16/25V, 1 µF @ 50V) · CWR29 B (22 µF @ 4V)',
        voltageLeader: 'KEMET (200V C0G 1.8 nF) · AVX (100V X7R 390 nF) · CWR29 B (50V 0.1 µF)',
        flexLowEsr: 'AVX Flexiterm® (R) / TAZ (CWR29 B/C) · KEMET T429 (CWR29 B/C)',
        note: '32535 X7R reaches 1 µF @ 50V (25.6× CDR32 39 nF); CWR29 B (3.81×1.27 mm) & C (5.08×1.27 mm) offer low-profile Ta.'
      },
      {
        caseId: '1210',
        aliases: 'M32535/06 · CDR33 · ≈ CWR29 D/E',
        densityLeader: '32535: KEMET (3.3 µF @ 4–10V, 2.2 µF @ 16/25V) · AVX (820 nF @ 50V, 560 nF @ 100V) · CWR29 E (68 µF @ 4V)',
        voltageLeader: 'KEMET (200V C0G 1.8 nF) · AVX (100V X7R 560 nF) · CWR29 D/E (50V)',
        flexLowEsr: 'AVX Flexiterm® (R) / TAZ · KEMET T429 (Vishay QPL on CWR11/06/16/26, not CWR29 /11)',
        note: 'AVX leads ≥50V X7R (820 nF @ 50V); CWR29 Case D (33 µF @ 4V) & E (68 µF @ 4V, 10 µF @ 20V) cover low-profile bulk.'
      },
      {
        caseId: '1812',
        aliases: 'M32535/07 · CDR34 · ≈ CWR29 F/G',
        densityLeader: '32535: AVX (8.2 µF @ 16/25V, 4.7 µF @ 50V = 26.1× CDR34) · CWR29 F (100 µF @ 4V), G (150 µF @ 4/6V)',
        voltageLeader: 'KEMET (200V C0G 6.8 nF) · AVX (100V X7R 1.5 µF) · CWR29 G (50V 0.68 µF, 35V 6.8 µF)',
        flexLowEsr: 'Flexible Termination (Code R / V) mandatory in 1812 MLCC; KEMET T429 + AVX TAZ QPL on CWR29 F/G',
        note: 'AVX leads 16–100V 32535 X7R; CWR29 F (5.59×3.43 mm) & G (6.73×2.79 mm) bridge 47–150 µF at ≤15V.'
      },
      {
        caseId: '2220',
        aliases: 'M32535/08 · CDR35 (1825) · ≈ CWR29 H/X',
        densityLeader: '32535: AVX (22 µF @ 16/25V, 10 µF @ 50V) · KEMET (10 µF @ 4/6.3V) · CWR29 H/X (330 µF @ 4V)',
        voltageLeader: 'KEMET (200V C0G 27 nF) · AVX (100V X7R 4.7 µF) · CWR29 X (50V 4.7 µF, 25V 47 µF AVX)',
        flexLowEsr: 'Flex (Code R) standard in AVX & mandatory in KEMET 2220 50V X7R; TAZ Case X leads 20V/25V/50V CWR29',
        note: 'AVX 2220 22 µF (`M3253508E2Z226K...`) leads 16–100V MLCC; CWR29 H (7.24×3.81 mm) & X (6.93×5.41 mm) hit 330 µF @ 4V (AVX Case X extends 20V 68 µF, 25V 47 µF, 50V 4.7 µF).'
      }
    ];
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportMatrixCsv(filters) {
    var rows = [['Capacitance', 'EIA Code', 'Case Size', 'Rated Voltage', 'MIL / NASA Spec', 'Dielectric', 'KEMET', 'KYOCERA AVX', 'Vishay', 'Presidio', 'Sample Spec PIN'].map(csvCell).join(',')];
    CAP_VALUES_PF.forEach(function (pf) {
      var capTxt = formatPf(pf);
      var codeTxt = toEiaCapCode(pf);
      CAP_CASE_COLUMNS.forEach(function (col) {
        col.voltages.forEach(function (v) {
          var avail = getCellAvailability(col.id, v, pf, filters);
          avail.forEach(function (a) {
            var pinObj = buildMilSpecPin({ specId: a.specId, caseId: col.id, dielectric: a.dielectric, voltage: v, pf: pf });
            rows.push([
              capTxt,
              codeTxt,
              col.id,
              v + 'V',
              a.specName,
              a.dielectric,
              a.vendors.indexOf('kemet') !== -1 ? 'QPL' : '—',
              a.vendors.indexOf('avx') !== -1 ? 'QPL' : '—',
              a.vendors.indexOf('vishay') !== -1 ? 'QPL' : '—',
              a.vendors.indexOf('presidio') !== -1 ? 'QPLD' : '—',
              pinObj.pin
            ].map(csvCell).join(','));
          });
        });
      });
    });
    return rows.join('\n');
  }

  // Browser UI controller
  var uiState = {
    initialized: false,
    activeScenario: '',
    filters: {
      specs: { '32535': true, '55681': true, 'S311P829': true, '55365': true },
      vendors: { kemet: true, avx: true, vishay: true, presidio: true },
      dielectric: 'all',
      voltageBand: 'all',
      caseId: 'all',
      source: 'all',
      query: ''
    },
    builder: {
      specId: '32535',
      caseId: '0805',
      dielectric: 'E2',
      voltage: 50,
      pf: 470000,
      tolerance: 'K',
      termination: 'R',
      level: 'T',
      cwrStyle: 'CWR29',
      surge: 'B',
      packaging: ''
    },
    operating: {
      appliedV: 25,
      tempC: 85,
      tier: 'space_l1'
    },
    finder: {
      minEffUf: 0.47,
      capMatchMode: 'nominal',
      railV: 12,
      maxCaseId: '1206',
      tier: 'space_l1',
      maxParallel: 3,
      multiSourceOnly: false,
      allowTantalum: true,
      requireC0g: false,
      tradePreset: 'balanced',
      weights: { derating: 25, density: 25, performance: 25, cost: 15, supply: 10 },
      probeFreqHz: 1e6
    },
    bom: {
      rawText: '',
      pattern: '',
      analysis: null,
      filterKey: '',
      selectedCellKey: '',
      viewMode: 'both',
      onlyRedundant: false,
      appliedOppIds: {}
    },
    compareList: [],
    disparityVoltage: 50,
    disparityDiel: 'X7R',
    matrixView: 'maxVolt',
    caseOrderMode: 'bySize',
    openVoltMenuKey: '',
    selectedCaseView: '1206',
    capDecade: 'all',
    compactMode: false,
    colorMode: 'spec',
    showBoundary: true,
    isFullscreen: false
  };

  var CAP_SCENARIOS = [
    {
      id: 'space28v',
      label: '28V Space Bus (50V/100V)',
      hint: 'Loads 1206 50V 1 µF M32535 Flex Level T @ 28V Space L1',
      specs: { '32535': true, '55681': true, 'S311P829': true, '55365': true },
      dielectric: 'all',
      matrixView: 'maxVolt',
      voltageBand: 'all',
      capDecade: 'all',
      builder: { specId: '32535', caseId: '1206', dielectric: 'E2', voltage: 50, pf: 1000000, termination: 'R', level: 'T' },
      operating: { appliedV: 28, tempC: 85, tier: 'space_l1' }
    },
    {
      id: 'fpga3v3',
      label: 'FPGA 3.3V High-CV Bypass',
      hint: 'Loads 0805 10V 1 µF KEMET QPL X7R decoupling @ 3.3V Space L1',
      specs: { '32535': true, '55681': false, 'S311P829': true, '55365': true },
      dielectric: 'X7R',
      matrixView: 'maxVolt',
      voltageBand: 'low',
      capDecade: 'uf_low',
      builder: { specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 10, pf: 1000000, termination: 'R', level: 'T' },
      operating: { appliedV: 3.3, tempC: 85, tier: 'space_l1' }
    },
    {
      id: 'rfC0g',
      label: 'RF & Timing (C0G / BP)',
      hint: 'Loads 0805 50V 4.7 nF KEMET QPL C0G @ 12V (Zero DC-bias drift)',
      specs: { '32535': true, '55681': true, 'S311P829': true, '55365': false },
      dielectric: 'C0G',
      matrixView: 'maxVolt',
      voltageBand: 'all',
      capDecade: 'nf_low',
      builder: { specId: '32535', caseId: '0805', dielectric: 'E1', voltage: 50, pf: 4700, termination: 'R', level: 'T' },
      operating: { appliedV: 12, tempC: 85, tier: 'space_l1' }
    },
    {
      id: 'shrink55681',
      label: '55681 → 32535 Shrinkage',
      hint: 'Compares PME CDR vs BME MLCC 20×–26× CV jump at 50V',
      specs: { '32535': true, '55681': true, 'S311P829': false, '55365': false },
      dielectric: 'X7R',
      matrixView: 'maxVolt',
      voltageBand: 'mid',
      capDecade: 'all',
      builder: { specId: '55681', caseId: '0805', dielectric: 'BX', voltage: 50, pf: 18000, termination: 'Z', level: 'S' },
      operating: { appliedV: 25, tempC: 85, tier: 'space_l1' }
    },
    {
      id: 'bulkTa',
      label: 'Bulk Hold-Up: 32535 vs 55365 Ta',
      hint: 'Compares µF/Bulk rails at 16V (15V Ta) with R_s surge rules',
      specs: { '32535': true, '55681': false, 'S311P829': true, '55365': true },
      dielectric: 'all',
      matrixView: 'maxVolt',
      voltageBand: 'low',
      capDecade: 'uf_high',
      builder: { specId: '55365', caseId: 'CWR-H', dielectric: 'TA', voltage: 15, pf: 33000000, termination: 'H', level: 'T', cwrStyle: 'CWR29', surge: 'C' },
      operating: { appliedV: 5, tempC: 85, tier: 'space_l1' }
    }
  ];

  function matchesCapDecade(pf, decade) {
    if (!decade || decade === 'all') return true;
    if (decade === 'pf') return pf < 1000;
    if (decade === 'nf_low') return pf >= 1000 && pf < 100000;
    if (decade === 'nf_high') return pf >= 100000 && pf < 1000000;
    if (decade === 'uf_low') return pf >= 1000000 && pf < 22000000;
    if (decade === 'uf_high') return pf >= 22000000;
    return true;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function svgEl(tag, attrs, text) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, String(attrs[k])); });
    }
    if (text != null) node.textContent = text;
    return node;
  }

  function getAvailableVoltagesForSpec(specId, caseId) {
    var col = CAP_CASE_COLUMNS.filter(function (c) { return c.id === caseId; })[0] || CAP_CASE_COLUMNS[2];
    if (specId === '55681') return [50, 100];
    if (specId === '55365') return [4, 6, 10, 15, 20, 25, 35, 50];
    if (specId === 'S311P829') return caseId === '1812' ? [10] : [10, 16, 25, 50, 100];
    return col.voltages.slice();
  }

  function getAvailableCasesForSpec(specId) {
    if (specId === '55681') return CAP_CASE_COLUMNS.filter(function (c) { return Boolean(c.cdr); });
    if (specId === '55365') return CAP_CASE_COLUMNS.filter(function (c) { return c.family === 'cwr29'; });
    if (specId === 'S311P829') return CAP_CASE_COLUMNS.filter(function (c) { return Boolean(c.s311Code); });
    return CAP_CASE_COLUMNS.filter(function (c) { return c.family === 'mlcc'; });
  }

  function syncBuilderBounds() {
    var b = uiState.builder;
    var validCases = getAvailableCasesForSpec(b.specId);
    if (!validCases.some(function (c) { return c.id === b.caseId; })) {
      b.caseId = validCases[0].id;
    }
    var specDef = CAP_SPECS[b.specId];
    if (!specDef.dielectrics.some(function (d) { return d.code === b.dielectric; })) {
      b.dielectric = specDef.dielectrics[specDef.dielectrics.length - 1].code;
    }
    var validVolts = getAvailableVoltagesForSpec(b.specId, b.caseId);
    if (validVolts.indexOf(Number(b.voltage)) === -1) {
      b.voltage = validVolts.indexOf(50) !== -1 ? 50 : validVolts[0];
    }
    if (!specDef.tolerances.some(function (t) { return t.code === b.tolerance; })) {
      b.tolerance = 'K';
    }
    if (!specDef.terminations.some(function (t) { return t.code === b.termination; })) {
      b.termination = specDef.terminations[0].code;
    }
    if (!specDef.levels.some(function (l) { return l.code === b.level; })) {
      b.level = specDef.levels[0].code;
    }
  }

  function renderBuilderSection() {
    syncBuilderBounds();
    var b = uiState.builder;
    var specDef = CAP_SPECS[b.specId];

    var specSel = document.getElementById('capmBuildSpec');
    var caseSel = document.getElementById('capmBuildCase');
    var dielSel = document.getElementById('capmBuildDiel');
    var voltSel = document.getElementById('capmBuildVolt');
    var capSel = document.getElementById('capmBuildCap');
    var tolSel = document.getElementById('capmBuildTol');
    var termSel = document.getElementById('capmBuildTerm');
    var lvlSel = document.getElementById('capmBuildLevel');
    var surgeWrap = document.getElementById('capmBuildSurgeWrap');
    var surgeSel = document.getElementById('capmBuildSurge');
    var cwrStyleWrap = document.getElementById('capmBuildCwrStyleWrap');
    var cwrStyleSel = document.getElementById('capmBuildCwrStyle');

    function populateSelect(sel, items, curVal) {
      if (!sel) return;
      sel.textContent = '';
      items.forEach(function (it) {
        var opt = document.createElement('option');
        opt.value = String(it.value);
        opt.textContent = it.label;
        sel.appendChild(opt);
      });
      sel.value = String(curVal);
    }

    populateSelect(specSel, [
      { value: '32535', label: 'MIL-PRF-32535 (BME High-CV MLCC)' },
      { value: '55681', label: 'MIL-PRF-55681 (PME CDR Ceramic)' },
      { value: 'S311P829', label: 'NASA S-311-P-829 Rev K (Presidio PME Space)' },
      { value: '55365', label: 'MIL-PRF-55365 (Solid Ta CWR29 / CWR11)' }
    ], b.specId);

    populateSelect(caseSel, getAvailableCasesForSpec(b.specId).map(function (c) {
      var alias = b.specId === '55681'
        ? ' · ' + c.cdr
        : (b.specId === '55365'
          ? ' · ' + c.cwrLabel
          : (b.specId === 'S311P829' ? ' · Size ' + c.s311Code : ' · /' + c.slash32535));
      return { value: c.id, label: c.id + alias + ' (' + c.mm + ')' };
    }), b.caseId);

    populateSelect(dielSel, specDef.dielectrics.map(function (d) {
      return { value: d.code, label: d.label };
    }), b.dielectric);

    populateSelect(voltSel, getAvailableVoltagesForSpec(b.specId, b.caseId).map(function (v) {
      return { value: v, label: v + ' VDC (Code ' + (specDef.voltCodes[v] || '?') + ')' };
    }), b.voltage);

    var validCapItems = CAP_VALUES_PF.map(function (pf) {
      var av = getCellAvailability(b.caseId, mapColVoltageForSpec(b.specId, b.voltage), pf, {
        specs: (function () { var o = {}; o[b.specId] = true; return o; })(),
        vendors: { kemet: true, avx: true, vishay: true, presidio: true },
        dielectric: 'all'
      }).filter(function (x) { return x.dielectric === b.dielectric; });
      return {
        value: pf,
        label: formatPf(pf) + ' (' + toEiaCapCode(pf) + ')' + (av.length ? ' ✓ QPL' : ' (out of QPL range)')
      };
    });
    populateSelect(capSel, validCapItems, b.pf);

    populateSelect(tolSel, specDef.tolerances.map(function (t) { return { value: t.code, label: t.label }; }), b.tolerance);
    populateSelect(termSel, specDef.terminations.map(function (t) { return { value: t.code, label: t.label }; }), b.termination);
    populateSelect(lvlSel, specDef.levels.map(function (l) { return { value: l.code, label: l.label }; }), b.level);

    if (surgeWrap && surgeSel) {
      surgeWrap.hidden = b.specId !== '55365';
      if (b.specId === '55365') {
        populateSelect(surgeSel, CAP_SPECS['55365'].surges.map(function (s) { return { value: s.code, label: s.label }; }), b.surge);
      }
    }
    if (cwrStyleWrap && cwrStyleSel) {
      cwrStyleWrap.hidden = b.specId !== '55365';
      if (b.specId === '55365') {
        populateSelect(cwrStyleSel, [
          { value: 'CWR29', label: 'CWR29 (/11 Low-ESR)' },
          { value: 'CWR11', label: 'CWR11 (/8 Standard)' }
        ], b.cwrStyle);
      }
    }

    var built = buildMilSpecPin(b);
    var pinOut = document.getElementById('capmPinOutput');
    if (pinOut) pinOut.textContent = built.pin;
    var fsPinOut = document.getElementById('capmFsPin');
    if (fsPinOut) fsPinOut.textContent = built.pin;
    var specOut = document.getElementById('capmPinSpecLabel');
    if (specOut) specOut.textContent = built.specLabel;

    var segWrap = document.getElementById('capmPinSegments');
    if (segWrap) {
      segWrap.textContent = '';
      built.segments.forEach(function (seg) {
        var chip = el('div', 'decoder-segment tone-' + (seg.tone || 'neutral'));
        chip.appendChild(el('code', null, seg.code));
        chip.appendChild(el('span', null, seg.label));
        segWrap.appendChild(chip);
      });
    }

    var xrefsWrap = document.getElementById('capmVendorXrefs');
    if (xrefsWrap) {
      xrefsWrap.textContent = '';
      getVendorCrossRefs(b).forEach(function (xr) {
        var card = el('article', 'capm-vendor-card' + (xr.qualified ? ' is-qpl' : ' is-unavail'));
        var head = el('div', 'capm-vendor-head');
        head.appendChild(el('strong', null, xr.name));
        head.appendChild(el('span', 'capm-qpl-badge ' + (xr.qualified ? 'is-ok' : 'is-no'), xr.qualified ? '✓ QPL Qualified' : 'Not in QPL Envelope'));
        card.appendChild(head);
        card.appendChild(el('div', 'capm-vendor-meta', 'CAGE ' + xr.cage + ' · ' + xr.series));
        if (xr.qualified) {
          card.appendChild(el('code', 'capm-vendor-part', xr.vendorRef));
          card.appendChild(el('div', 'capm-vendor-cap', 'Max QPL Cap @ ' + b.caseId + ' / ' + b.voltage + 'V: ' + formatPf(xr.maxCapPf)));
        } else {
          card.appendChild(el('p', 'capm-vendor-reason', xr.reason));
        }
        xrefsWrap.appendChild(card);
      });
    }

    renderOperatingSection();
    renderHoverPeek(null);
  }

  function applyScenario(id) {
    var sc = CAP_SCENARIOS.filter(function (s) { return s.id === id; })[0];
    if (!sc) return;
    uiState.activeScenario = sc.id;
    uiState.filters.specs = {
      '32535': sc.specs['32535'],
      '55681': sc.specs['55681'],
      'S311P829': Boolean(sc.specs.S311P829),
      '55365': sc.specs['55365']
    };
    uiState.filters.vendors = { kemet: true, avx: true, vishay: true, presidio: true };
    uiState.filters.dielectric = sc.dielectric;
    uiState.filters.voltageBand = sc.voltageBand || 'all';
    uiState.filters.caseId = 'all';
    uiState.filters.source = 'all';
    uiState.filters.query = '';
    uiState.matrixView = sc.matrixView;
    uiState.openVoltMenuKey = '';
    uiState.capDecade = sc.capDecade;

    Object.keys(sc.builder).forEach(function (k) { uiState.builder[k] = sc.builder[k]; });
    uiState.operating.appliedV = sc.operating.appliedV;
    uiState.operating.tempC = sc.operating.tempC;
    uiState.operating.tier = sc.operating.tier;

    var dielSel = document.getElementById('capmFilterDiel');
    if (dielSel) dielSel.value = sc.dielectric;
    var voltBandSel = document.getElementById('capmFilterVoltBand');
    if (voltBandSel) voltBandSel.value = uiState.filters.voltageBand;
    var caseFilterSel = document.getElementById('capmFilterCase');
    if (caseFilterSel) caseFilterSel.value = 'all';
    var capSearch = document.getElementById('capmSearchCap');
    if (capSearch) capSearch.value = '';
    syncOpInputsFromState();
    renderAll();
  }

  function renderScenarioBar() {
    var bar = document.getElementById('capmScenarioBar');
    if (!bar) return;
    bar.textContent = '';
    bar.appendChild(el('span', 'capm-scenario-lbl', 'Quick Engineering Scenarios:'));
    CAP_SCENARIOS.forEach(function (sc) {
      var act = uiState.activeScenario === sc.id;
      var btn = el('button', 'precap-stage-btn capm-scenario-btn' + (act ? ' is-active' : ''), sc.label);
      btn.type = 'button';
      btn.setAttribute('data-capm-scenario', sc.id);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
      btn.title = sc.hint;
      btn.addEventListener('click', function () { applyScenario(sc.id); });
      bar.appendChild(btn);
    });
  }

  function syncOpInputsFromState() {
    var opV = document.getElementById('capmOpVolt');
    var opVRng = document.getElementById('capmOpVoltRange');
    var opTemp = document.getElementById('capmOpTemp');
    var opTier = document.getElementById('capmOpTier');
    var maxV = Math.max(50, Number(uiState.builder.voltage) || 50);
    if (opVRng) {
      opVRng.max = String(maxV);
      opVRng.value = String(Math.min(maxV, uiState.operating.appliedV));
    }
    if (opV) opV.value = String(uiState.operating.appliedV);
    if (opTemp) opTemp.value = String(uiState.operating.tempC);
    if (opTier) opTier.value = uiState.operating.tier;
  }

  function renderOperatingSection() {
    var tel = document.getElementById('capmOpTelemetry');
    var curveWrap = document.getElementById('capmOpCurveWrap');
    var warnWrap = document.getElementById('capmOpWarnings');
    if (!tel && !curveWrap && !warnWrap) return;

    syncOpInputsFromState();
    var m = computeOperatingMetrics(uiState.builder, uiState.operating);

    if (tel) {
      tel.textContent = '';
      var badgeCls = m.deratingStatus === 'PASS' ? 'is-pass' : (m.deratingStatus === 'MARGINAL' ? 'is-marginal' : 'is-fail');
      var stats = [
        { k: 'Voltage Derating (' + m.limitPct + '% max)', v: m.deratingPct + '% (' + m.appliedV + '/' + m.ratedV + 'V)', badge: m.deratingStatus, cls: badgeCls },
        { k: 'Effective C_eff @ ' + m.appliedV + 'V', v: formatPf(m.effectiveCapPf) + ' (' + m.dcBiasRetPct + '%)', sub: 'Nom: ' + formatPf(m.nominalCapPf) },
        { k: 'Parasitics (Typ)', v: m.esrMohm + ' mΩ · ' + m.srfMhz + ' MHz', sub: 'ESL ~' + m.eslNh + ' nH · H≤' + m.heightMm + ' mm' },
        {
          k: m.specId === '55365' ? 'Min Surge Series R_s' : 'Termination / Bias Note',
          v: m.specId === '55365' ? ('≥ ' + m.minSeriesOhm + ' Ω') : (m.dielectric === 'E2' ? 'BME X7R Bias Shift' : 'Zero DC-Bias Loss'),
          sub: m.specId === '55365' ? 'Solid MnO₂ surge protection' : ('Temp shift: ' + m.tempShiftPct + '% @ ' + m.tempC + ' °C')
        }
      ];
      stats.forEach(function (st) {
        var card = el('div', 'capm-op-stat');
        card.appendChild(el('span', 'capm-op-stat-k', st.k));
        var valRow = el('div', 'capm-op-stat-v');
        valRow.appendChild(document.createTextNode(st.v));
        if (st.badge) valRow.appendChild(el('span', 'capm-op-badge ' + st.cls, st.badge));
        card.appendChild(valRow);
        if (st.sub) card.appendChild(el('span', 'capm-op-stat-sub', st.sub));
        tel.appendChild(card);
      });
    }

    if (curveWrap) {
      curveWrap.textContent = '';
      var w = 440;
      var h = 158;
      var pL = 38;
      var pR = 14;
      var pT = 22;
      var pB = 26;
      var pw = w - pL - pR;
      var ph = h - pT - pB;

      var svg = svgEl('svg', { viewBox: '0 0 ' + w + ' ' + h, class: 'capm-op-curve-svg', role: 'img', 'aria-label': 'DC-Bias Capacitance Retention Curve' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: w, height: h, rx: 8, fill: '#0b1220' }));

      // Safe 0-50% Space L1 derating zone
      svg.appendChild(svgEl('rect', { x: pL, y: pT, width: pw * 0.5, height: ph, fill: 'rgba(16, 185, 129, 0.08)' }));
      [25, 50, 75, 100].forEach(function (yPct) {
        var yy = pT + ph - ((yPct - 20) / 85) * ph;
        svg.appendChild(svgEl('line', { x1: pL, y1: yy, x2: w - pR, y2: yy, stroke: '#1e293b', 'stroke-width': 1 }));
        svg.appendChild(svgEl('text', { x: pL - 5, y: yy + 3, fill: '#94a3b8', 'font-size': 9, 'text-anchor': 'end' }, yPct + '%'));
      });

      function ptStr(key) {
        return m.biasCurve.map(function (pt) {
          var x = pL + (pt.vPct / 100) * pw;
          var val = Math.max(20, Math.min(105, pt[key]));
          var y = pT + ph - ((val - 20) / 85) * ph;
          return x.toFixed(1) + ',' + y.toFixed(1);
        }).join(' ');
      }

      svg.appendChild(svgEl('polyline', { points: ptStr('ret55365'), fill: 'none', stroke: '#f59e0b', 'stroke-width': 1.5, 'stroke-dasharray': '4,3' }));
      svg.appendChild(svgEl('polyline', { points: ptStr('ret55681'), fill: 'none', stroke: '#14b8a6', 'stroke-width': 1.8 }));
      svg.appendChild(svgEl('polyline', { points: ptStr('ret32535'), fill: 'none', stroke: '#3b82f6', 'stroke-width': 2.2 }));

      // Current operating point marker
      var opRatioClamped = Math.max(0, Math.min(1, m.appliedV / m.ratedV));
      var mx = pL + opRatioClamped * pw;
      var my = pT + ph - ((Math.max(20, Math.min(105, m.dcBiasRetPct)) - 20) / 85) * ph;
      svg.appendChild(svgEl('line', { x1: mx, y1: pT, x2: mx, y2: pT + ph, stroke: '#e2e8f0', 'stroke-width': 1.2, 'stroke-dasharray': '3,2' }));
      svg.appendChild(svgEl('circle', { cx: mx, cy: my, r: 4.5, fill: '#f8fafc', stroke: m.deratingStatus === 'FAIL' ? '#ef4444' : '#3b82f6', 'stroke-width': 2 }));

      // Labels & Legend
      svg.appendChild(svgEl('text', { x: pL, y: 14, fill: '#60a5fa', 'font-size': 9, 'font-weight': 'bold' }, '■ 32535 E2 X7R'));
      svg.appendChild(svgEl('text', { x: pL + 92, y: 14, fill: '#2dd4bf', 'font-size': 9, 'font-weight': 'bold' }, '■ 55681 BX'));
      svg.appendChild(svgEl('text', { x: pL + 166, y: 14, fill: '#fbbf24', 'font-size': 9, 'font-weight': 'bold' }, '■ Ta / C0G (100%)'));
      svg.appendChild(svgEl('text', { x: w - pR, y: 14, fill: '#cbd5e1', 'font-size': 9, 'text-anchor': 'end' }, 'V_app=' + m.appliedV + 'V (' + m.dcBiasRetPct + '%)'));
      svg.appendChild(svgEl('text', { x: pL, y: h - 7, fill: '#94a3b8', 'font-size': 8.5 }, '0% Vr'));
      svg.appendChild(svgEl('text', { x: pL + pw * 0.5, y: h - 7, fill: '#34d399', 'font-size': 8.5, 'text-anchor': 'middle' }, '50% Space L1 Limit'));
      svg.appendChild(svgEl('text', { x: w - pR, y: h - 7, fill: '#94a3b8', 'font-size': 8.5, 'text-anchor': 'end' }, '100% (' + m.ratedV + 'V)'));
      curveWrap.appendChild(svg);
    }

    if (warnWrap) {
      warnWrap.textContent = '';
      if (!m.warnings.length) {
        warnWrap.appendChild(el('div', 'capm-warn-ok', '✓ Selected part & operating point meet EEE-INST-002 voltage derating and DC-bias stability bounds.'));
      } else {
        m.warnings.forEach(function (wTxt) {
          warnWrap.appendChild(el('div', 'capm-warn-item', '⚠ ' + wTxt));
        });
      }
    }
  }

  function pinCandidate(cfgSnapshot) {
    var snap = Object.assign({}, cfgSnapshot || uiState.builder);
    var pin = buildMilSpecPin(snap).pin;
    var exists = uiState.compareList.some(function (it) { return buildMilSpecPin(it).pin === pin; });
    if (!exists) {
      if (uiState.compareList.length >= 4) uiState.compareList.shift();
      uiState.compareList.push(snap);
    }
    renderCompareTray();
  }

  function seedSampleCompare() {
    uiState.compareList = [
      { specId: '55681', caseId: '1206', dielectric: 'BX', voltage: 50, pf: 39000, tolerance: 'K', termination: 'Z', level: 'S', cwrStyle: 'CWR29', surge: 'B', packaging: '' },
      { specId: '32535', caseId: '1206', dielectric: 'E2', voltage: 50, pf: 1000000, tolerance: 'K', termination: 'R', level: 'T', cwrStyle: 'CWR29', surge: 'B', packaging: '' },
      { specId: '55365', caseId: 'CWR-E', dielectric: 'TA', voltage: 20, pf: 10000000, tolerance: 'K', termination: 'H', level: 'T', cwrStyle: 'CWR29', surge: 'C', packaging: '' }
    ];
    renderCompareTray();
  }

  function renderCompareTray() {
    var countEl = document.getElementById('capmCompareCount');
    var body = document.getElementById('capmCompareBody');
    var emptyWrap = document.getElementById('capmCompareEmpty');
    var tblWrap = document.getElementById('capmCompareTableWrap');
    if (countEl) countEl.textContent = uiState.compareList.length + ' / 4';
    if (!body || !emptyWrap || !tblWrap) return;

    if (!uiState.compareList.length) {
      emptyWrap.hidden = false;
      tblWrap.hidden = true;
      body.textContent = '';
      return;
    }

    emptyWrap.hidden = true;
    tblWrap.hidden = false;
    body.textContent = '';

    uiState.compareList.forEach(function (item, idx) {
      var pinObj = buildMilSpecPin(item);
      var m = computeOperatingMetrics(item, uiState.operating);
      var av = getCellAvailability(item.caseId, mapColVoltageForSpec(item.specId, item.voltage), item.pf, {
        specs: (function () { var o = {}; o[item.specId] = true; return o; })(),
        vendors: { kemet: true, avx: true, vishay: true, presidio: true }
      }).filter(function (a) { return a.dielectric === item.dielectric; });
      var vendors = av.length ? av[0].vendors : [];

      var tr = document.createElement('tr');
      var pinTd = document.createElement('td');
      var codeBtn = el('button', 'capm-cmp-load-btn', pinObj.pin);
      codeBtn.type = 'button';
      codeBtn.title = 'Click to load into PIN Builder';
      codeBtn.addEventListener('click', function () {
        Object.assign(uiState.builder, item);
        renderBuilderSection();
        renderMatrixTable();
      });
      pinTd.appendChild(codeBtn);
      tr.appendChild(pinTd);
      tr.appendChild(el('td', null, item.specId + ' · ' + item.dielectric));
      tr.appendChild(el('td', null, item.caseId + ' · ' + item.voltage + 'V'));
      tr.appendChild(el('td', null, formatPf(m.nominalCapPf)));
      tr.appendChild(el('td', null, formatPf(m.effectiveCapPf) + ' (' + m.dcBiasRetPct + '%)'));

      var derTd = document.createElement('td');
      var bdg = el('span', 'capm-op-badge ' + (m.deratingStatus === 'PASS' ? 'is-pass' : (m.deratingStatus === 'MARGINAL' ? 'is-marginal' : 'is-fail')), m.deratingPct + '% ' + m.deratingStatus);
      derTd.appendChild(bdg);
      if (m.minSeriesOhm > 0) derTd.appendChild(el('div', 'capm-cmp-sub', 'R_s≥' + m.minSeriesOhm + 'Ω'));
      tr.appendChild(derTd);

      tr.appendChild(el('td', null, m.esrMohm + ' mΩ · ' + m.srfMhz + ' MHz'));

      var vTd = document.createElement('td');
      if (!vendors.length) {
        vTd.textContent = 'Out of QPL';
      } else {
        var vSpan = el('span', 'capm-chip-vendors');
        vendors.forEach(function (vk) {
          vSpan.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code));
        });
        vTd.appendChild(vSpan);
      }
      tr.appendChild(vTd);

      var actTd = document.createElement('td');
      var rmBtn = el('button', 'export-button capm-cmp-rm-btn', '✕');
      rmBtn.type = 'button';
      rmBtn.title = 'Remove from compare tray';
      rmBtn.addEventListener('click', function () {
        uiState.compareList.splice(idx, 1);
        renderCompareTray();
      });
      actTd.appendChild(rmBtn);
      tr.appendChild(actTd);

      body.appendChild(tr);
    });
  }

  function syncTradeControlDisplay(ctrlRoot) {
    if (!ctrlRoot) return;
    var nw = normalizeTradeWeights(uiState.finder.weights);
    TRADE_PRESETS.forEach(function (pr) {
      var pBtn = ctrlRoot.querySelector('[data-capm-trade-preset="' + pr.id + '"]');
      if (pBtn) {
        var isAct = uiState.finder.tradePreset === pr.id;
        pBtn.classList.toggle('is-active', isAct);
        pBtn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      }
    });
    TRADE_FACTORS.forEach(function (f) {
      var rng = ctrlRoot.querySelector('[data-capm-trade-weight="' + f.id + '"]');
      if (rng && String(rng.value) !== String(uiState.finder.weights[f.id])) {
        rng.value = String(uiState.finder.weights[f.id]);
      }
      var pctEl = ctrlRoot.querySelector('[data-capm-weight-pct="' + f.id + '"]');
      if (pctEl) pctEl.textContent = Math.round(nw[f.id] * 100) + '%';
    });
  }

  function renderTradeControls() {
    var host = document.getElementById('capmTradeControls');
    if (!host) return;
    host.textContent = '';

    var presetRow = el('div', 'capm-trade-presets');
    presetRow.appendChild(el('span', 'capm-toolbar-lbl', 'Trade Study Priority:'));
    TRADE_PRESETS.forEach(function (pr) {
      var act = uiState.finder.tradePreset === pr.id;
      var btn = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), pr.label);
      btn.type = 'button';
      btn.setAttribute('data-capm-trade-preset', pr.id);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
      btn.addEventListener('click', function () {
        uiState.finder.tradePreset = pr.id;
        uiState.finder.weights = Object.assign({}, pr.weights);
        syncTradeControlDisplay(host);
        renderFinderResultsOnly();
      });
      presetRow.appendChild(btn);
    });
    host.appendChild(presetRow);

    var sliders = el('div', 'capm-trade-sliders');
    var nw = normalizeTradeWeights(uiState.finder.weights);
    TRADE_FACTORS.forEach(function (f) {
      var box = el('label', 'capm-trade-slider-item');
      var head = el('div', 'capm-trade-slider-head');
      var lbl = el('span', 'capm-trade-slider-lbl');
      var dot = el('span', 'capm-trade-dot');
      dot.style.backgroundColor = f.color;
      lbl.appendChild(dot);
      lbl.appendChild(document.createTextNode(f.shortLabel));
      var pct = el('span', 'capm-trade-pct', Math.round(nw[f.id] * 100) + '%');
      pct.setAttribute('data-capm-weight-pct', f.id);
      head.appendChild(lbl);
      head.appendChild(pct);
      box.appendChild(head);

      var rng = document.createElement('input');
      rng.type = 'range';
      rng.min = '0';
      rng.max = '100';
      rng.step = '5';
      rng.value = String(uiState.finder.weights[f.id] == null ? 20 : uiState.finder.weights[f.id]);
      rng.setAttribute('data-capm-trade-weight', f.id);
      rng.setAttribute('aria-label', f.label + ' weight');
      rng.addEventListener('input', function () {
        uiState.finder.weights[f.id] = Number(rng.value) || 0;
        uiState.finder.tradePreset = 'custom';
        syncTradeControlDisplay(host);
        renderFinderResultsOnly();
      });
      box.appendChild(rng);
      sliders.appendChild(box);
    });
    host.appendChild(sliders);
  }

  function loadFinderCandidateIntoBuilder(hit) {
    Object.assign(uiState.builder, hit.cfg);
    uiState.operating.appliedV = uiState.finder.railV;
    uiState.operating.tier = uiState.finder.tier;
    renderBuilderSection();
    renderMatrixTable();
  }

  function downloadTradeStudyPdf(triggerBtn) {
    var matches = findMatchingCapacitors(uiState.finder);
    if (!matches.length) {
      if (triggerBtn) {
        var emptyOrig = triggerBtn.textContent;
        triggerBtn.textContent = 'No matches to export';
        setTimeout(function () { triggerBtn.textContent = emptyOrig; }, 1400);
      }
      return;
    }
    var bytes = buildTradeStudyPdfBytes(uiState.finder, matches);
    var blob = new Blob([bytes], { type: 'application/pdf' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var capSlug = formatPf(Math.round(Math.max(0.000001, Number(uiState.finder.minEffUf) || 0.47) * 1e9) / 1e3).replace(/\s+/g, '').replace(/[^a-zA-Z0-9._-]/g, '');
    a.href = url;
    a.download = 'mil-spec-cap-trade-study-' + capSlug + '-' + uiState.finder.railV + 'V.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    if (triggerBtn) {
      var origLbl = triggerBtn.textContent;
      triggerBtn.textContent = '✓ Exported PDF';
      setTimeout(function () { triggerBtn.textContent = origLbl; }, 1500);
    }
  }

  function renderTradeStudyVisual(matches, targetPf) {
    var box = document.getElementById('capmFinderTradeStudy');
    if (!box) return;
    box.textContent = '';
    if (!matches.length) return;

    var winner = matches[0];
    var nw = normalizeTradeWeights(uiState.finder.weights);

    var winBanner = el('div', 'capm-trade-winner');
    var winMain = el('div', 'capm-trade-winner-main');
    winMain.appendChild(el('span', 'capm-trade-score-pill', '#1 Wisest · ' + winner.trade.totalScore + ' / 100'));
    if ((winner.qty || 1) > 1) {
      winMain.appendChild(el('span', 'capm-finder-par-badge', winner.qty + '× Parallel'));
    }
    winMain.appendChild(el('span', 'capm-legend-pill capm-spec-' + winner.specId, winner.specId + ' ' + winner.dielectric));
    winMain.appendChild(el('code', 'capm-finder-pin', winner.displayPin || winner.pin));
    var wVend = el('span', 'capm-chip-vendors');
    winner.vendors.forEach(function (vk) {
      wVend.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code));
    });
    winMain.appendChild(wVend);
    winMain.appendChild(el('div', 'capm-trade-winner-reason', (((winner.qty || 1) > 1) ? (winner.qty + '× ') : '') + winner.caseId + ' · ' + winner.voltage + 'V · Nom ' + formatPf(winner.pf) + ' (C_eff ' + formatPf(winner.metrics.effectiveCapPf) + ' @ ' + uiState.finder.railV + 'V) — ' + winner.trade.reason));
    winBanner.appendChild(winMain);

    var winAct = el('div', 'capm-trade-winner-actions');
    var loadWinBtn = el('button', 'saved-link-add', 'Load #1 in Builder');
    loadWinBtn.type = 'button';
    loadWinBtn.addEventListener('click', function () { loadFinderCandidateIntoBuilder(winner); });
    var cmpTopBtn = el('button', 'export-button', '+ Compare Top 3');
    cmpTopBtn.type = 'button';
    cmpTopBtn.addEventListener('click', function () {
      matches.slice(0, 3).forEach(function (m) { pinCandidate(m.cfg); });
    });
    var pdfWinBtn = el('button', 'export-button capm-trade-win-pdf-btn', 'Export PDF Report');
    pdfWinBtn.type = 'button';
    pdfWinBtn.addEventListener('click', function () { downloadTradeStudyPdf(pdfWinBtn); });
    winAct.appendChild(loadWinBtn);
    winAct.appendChild(cmpTopBtn);
    winAct.appendChild(pdfWinBtn);
    winBanner.appendChild(winAct);
    box.appendChild(winBanner);

    var legend = el('div', 'capm-trade-legend');
    TRADE_FACTORS.forEach(function (f) {
      var li = el('span', 'capm-trade-legend-item');
      var dot = el('span', 'capm-trade-dot');
      dot.style.backgroundColor = f.color;
      li.appendChild(dot);
      li.appendChild(document.createTextNode(f.label + ' (' + Math.round(nw[f.id] * 100) + '%)'));
      legend.appendChild(li);
    });
    box.appendChild(legend);

    var visGrid = el('div', 'capm-trade-visuals');

    // Left: Weighted Stacked-Bar Ranking
    var barsCard = el('div', 'capm-trade-bars-card');
    barsCard.appendChild(el('h4', 'capm-trade-card-title', 'Weighted Composite Ranking (0–100 pts · Target ' + formatPf(targetPf) + ')'));
    matches.forEach(function (hit, idx) {
      var rowBtn = el('button', 'capm-trade-bar-row' + (idx === 0 ? ' is-winner' : ''));
      rowBtn.type = 'button';
      rowBtn.title = 'Click to load ' + hit.pin + ' into MIL-Spec Builder';
      rowBtn.addEventListener('click', function () { loadFinderCandidateIntoBuilder(hit); });

      var lblWrap = el('div', 'capm-trade-bar-lbl');
      var fitTag = hit.exactNominalMatch ? '=Target' : (hit.meetsEffectiveCap ? 'C_eff OK' : 'Nom OK');
      lblWrap.appendChild(document.createTextNode('#' + hit.rank + ' ' + ((hit.qty || 1) > 1 ? (hit.qty + '× ') : '') + hit.specId + ' ' + hit.caseId + ' · ' + formatPf(hit.pf)));
      lblWrap.appendChild(el('div', 'capm-trade-bar-sub', hit.voltage + 'V · ' + fitTag + ' · ' + hit.metrics.esrMohm + 'mΩ · ' + hit.costTier));
      rowBtn.appendChild(lblWrap);

      var track = el('div', 'capm-trade-bar-track');
      TRADE_FACTORS.forEach(function (f) {
        var pts = hit.trade.contrib[f.id] || 0;
        var seg = el('div', 'capm-trade-seg');
        seg.style.width = Math.max(0, Math.min(100, pts)) + '%';
        seg.style.backgroundColor = f.color;
        seg.title = f.label + ': ' + hit.trade.scores[f.id] + '/100 × ' + hit.trade.weightsPct[f.id] + '% = ' + pts + ' pts';
        track.appendChild(seg);
      });
      rowBtn.appendChild(track);
      rowBtn.appendChild(el('span', 'capm-trade-bar-score', hit.trade.totalScore + ' pts'));
      barsCard.appendChild(rowBtn);
    });
    visGrid.appendChild(barsCard);

    // Right: 5-Axis SVG Radar Comparison (Top 3)
    var radarCard = el('div', 'capm-trade-radar-card');
    radarCard.appendChild(el('h4', 'capm-trade-card-title', 'Top 3 Trade Profile (Normalized 0–100)'));
    var cx = 160;
    var cy = 132;
    var radius = 84;
    var radarSvg = svgEl('svg', { viewBox: '0 0 320 264', class: 'capm-trade-radar-svg', role: 'img', 'aria-label': 'Weighted Capacitor Trade Study Radar' });

    function radarPt(axisIdx, val01) {
      var ang = -Math.PI / 2 + (axisIdx * 2 * Math.PI) / 5;
      var rr = radius * val01;
      return [+(cx + rr * Math.cos(ang)).toFixed(1), +(cy + rr * Math.sin(ang)).toFixed(1)];
    }

    [0.25, 0.5, 0.75, 1.0].forEach(function (ring) {
      var ptsStr = TRADE_FACTORS.map(function (_, ai) {
        var p = radarPt(ai, ring);
        return p[0] + ',' + p[1];
      }).join(' ');
      radarSvg.appendChild(svgEl('polygon', {
        points: ptsStr,
        fill: 'none',
        stroke: 'rgba(148,163,184,0.28)',
        'stroke-width': ring === 1.0 ? '1.3' : '0.9'
      }));
    });

    TRADE_FACTORS.forEach(function (f, ai) {
      var outer = radarPt(ai, 1.0);
      radarSvg.appendChild(svgEl('line', {
        x1: cx, y1: cy, x2: outer[0], y2: outer[1],
        stroke: 'rgba(148,163,184,0.3)', 'stroke-width': '0.9'
      }));
      var lblP = radarPt(ai, 1.24);
      var anchor = lblP[0] < cx - 18 ? 'end' : (lblP[0] > cx + 18 ? 'start' : 'middle');
      radarSvg.appendChild(svgEl('text', {
        x: lblP[0], y: lblP[1] + 3,
        'text-anchor': anchor, 'font-size': '10', 'font-weight': '600',
        fill: f.color
      }, f.shortLabel));
    });

    var seriesStyles = [
      { stroke: '#10b981', fill: 'rgba(16,185,129,0.20)', dash: '' },
      { stroke: '#3b82f6', fill: 'rgba(59,130,246,0.12)', dash: '5 3' },
      { stroke: '#f59e0b', fill: 'rgba(245,158,11,0.10)', dash: '2 3' }
    ];
    var topThree = matches.slice(0, 3);
    for (var ti = topThree.length - 1; ti >= 0; ti -= 1) {
      var cand = topThree[ti];
      var sty = seriesStyles[ti];
      var polyCoords = TRADE_FACTORS.map(function (f, ai) {
        return radarPt(ai, (cand.trade.scores[f.id] || 0) / 100);
      });
      radarSvg.appendChild(svgEl('polygon', {
        points: polyCoords.map(function (p) { return p[0] + ',' + p[1]; }).join(' '),
        fill: sty.fill,
        stroke: sty.stroke,
        'stroke-width': ti === 0 ? '2.2' : '1.6',
        'stroke-dasharray': sty.dash
      }));
      polyCoords.forEach(function (p) {
        radarSvg.appendChild(svgEl('circle', {
          cx: p[0], cy: p[1], r: ti === 0 ? '3.2' : '2.4',
          fill: sty.stroke
        }));
      });
    }
    radarCard.appendChild(radarSvg);

    var rLegend = el('div', 'capm-trade-radar-legend');
    topThree.forEach(function (cand, ti) {
      var row = el('div', 'capm-trade-radar-leg-item');
      var sw = el('span', 'capm-trade-radar-swatch');
      sw.style.backgroundColor = seriesStyles[ti].stroke;
      row.appendChild(sw);
      row.appendChild(document.createTextNode('#' + cand.rank + ' ' + ((cand.qty || 1) > 1 ? (cand.qty + '× ') : '') + cand.specId + ' ' + cand.caseId + ' ' + formatPf(cand.pf) + ' (' + cand.trade.totalScore + ' pts)'));
      rLegend.appendChild(row);
    });
    radarCard.appendChild(rLegend);
    visGrid.appendChild(radarCard);
    box.appendChild(visGrid);

    // Interactive Impedance vs Frequency |Z(f)| Bode Plot (Top 3)
    var bodeCard = el('div', 'capm-trade-bode-card');
    var bodeHead = el('div', 'capm-trade-bode-head');
    bodeHead.appendChild(el('h4', 'capm-trade-card-title', 'Impedance vs. Frequency |Z(f)| Bode Plot (1 kHz – 1 GHz · Top 3)'));
    var probeWrap = el('div', 'capm-trade-probes');
    probeWrap.appendChild(el('span', 'capm-toolbar-lbl', 'Probe f:'));
    var probeHz = uiState.finder.probeFreqHz || 1e6;
    [
      { hz: 1e5, lbl: '100 kHz' },
      { hz: 1e6, lbl: '1 MHz' },
      { hz: 1e7, lbl: '10 MHz' },
      { hz: 1e8, lbl: '100 MHz' }
    ].forEach(function (pr) {
      var actP = Math.abs(probeHz - pr.hz) < 1;
      var pb = el('button', 'precap-stage-btn' + (actP ? ' is-active' : ''), pr.lbl);
      pb.type = 'button';
      pb.setAttribute('data-capm-z-probe', String(pr.hz));
      pb.setAttribute('aria-pressed', actP ? 'true' : 'false');
      pb.addEventListener('click', function () {
        uiState.finder.probeFreqHz = pr.hz;
        renderFinderResultsOnly();
      });
      probeWrap.appendChild(pb);
    });
    bodeHead.appendChild(probeWrap);
    bodeCard.appendChild(bodeHead);

    var zw = 760;
    var zh = 220;
    var zpL = 56;
    var zpR = 738;
    var zpT = 16;
    var zpB = 190;
    var zSvg = svgEl('svg', { viewBox: '0 0 ' + zw + ' ' + zh, class: 'capm-trade-z-svg', role: 'img', 'aria-label': 'Impedance vs Frequency Bode Plot' });
    function bx(f) { return +(zpL + ((Math.log10(Math.max(1e3, Math.min(1e9, f))) - 3) / 6) * (zpR - zpL)).toFixed(1); }
    function by(zOhm) {
      var lg = Math.max(-3, Math.min(3, Math.log10(Math.max(1e-3, zOhm))));
      return +(zpB - ((lg + 3) / 6) * (zpB - zpT)).toFixed(1);
    }
    [1e-3, 1e-2, 1e-1, 1, 10, 100, 1e3].forEach(function (zv) {
      var yy = by(zv);
      zSvg.appendChild(svgEl('line', { x1: zpL, y1: yy, x2: zpR, y2: yy, stroke: 'rgba(148,163,184,0.22)', 'stroke-width': '1' }));
      zSvg.appendChild(svgEl('text', { x: zpL - 7, y: yy + 3.5, 'text-anchor': 'end', 'font-size': '10', fill: '#94a3b8' }, formatOhms(zv).replace('Ω', 'Ω')));
    });
    [[1e3, '1 kHz'], [1e4, '10 kHz'], [1e5, '100 kHz'], [1e6, '1 MHz'], [1e7, '10 MHz'], [1e8, '100 MHz'], [1e9, '1 GHz']].forEach(function (fp) {
      var xx = bx(fp[0]);
      zSvg.appendChild(svgEl('line', { x1: xx, y1: zpT, x2: xx, y2: zpB, stroke: 'rgba(148,163,184,0.22)', 'stroke-width': '1' }));
      zSvg.appendChild(svgEl('text', { x: xx, y: zpB + 16, 'text-anchor': 'middle', 'font-size': '10', fill: '#94a3b8' }, fp[1]));
    });
    zSvg.appendChild(svgEl('rect', { x: zpL, y: zpT, width: zpR - zpL, height: zpB - zpT, fill: 'none', stroke: 'rgba(148,163,184,0.45)', 'stroke-width': '1' }));

    var probeX = bx(probeHz);
    zSvg.appendChild(svgEl('line', { x1: probeX, y1: zpT, x2: probeX, y2: zpB, stroke: '#e2e8f0', 'stroke-width': '1.2', 'stroke-dasharray': '4 3' }));

    for (var bi = topThree.length - 1; bi >= 0; bi -= 1) {
      var bc = topThree[bi];
      var bSty = seriesStyles[bi];
      var bCurve = computeImpedanceCurve(bc.metrics);
      var ptList = bCurve.map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zOhm); }).join(' ');
      zSvg.appendChild(svgEl('polyline', {
        points: ptList,
        fill: 'none',
        stroke: bSty.stroke,
        'stroke-width': bi === 0 ? '2.4' : '1.8',
        'stroke-dasharray': bSty.dash
      }));
      var prPt = computeImpedanceAtFreq(bc.metrics, probeHz);
      zSvg.appendChild(svgEl('circle', { cx: probeX, cy: by(prPt.zOhm), r: bi === 0 ? '4.5' : '3.5', fill: bSty.stroke }));
    }
    bodeCard.appendChild(zSvg);

    var probeMetrics = topThree.map(function (cand, ti) {
      var zAtP = computeImpedanceAtFreq(cand.metrics, probeHz);
      return { cand: cand, idx: ti, zAtP: zAtP };
    });
    var minZ = Math.min.apply(null, probeMetrics.map(function (pm) { return pm.zAtP.zOhm; }));
    var readout = el('div', 'capm-trade-z-readout');
    probeMetrics.forEach(function (pm) {
      var chip = el('div', 'capm-trade-z-chip' + (pm.zAtP.zOhm <= minZ * 1.001 ? ' is-lowest-z' : ''));
      var sw = el('span', 'capm-trade-radar-swatch');
      sw.style.backgroundColor = seriesStyles[pm.idx].stroke;
      chip.appendChild(sw);
      chip.appendChild(document.createTextNode('#' + pm.cand.rank + ' ' + ((pm.cand.qty || 1) > 1 ? (pm.cand.qty + '× ') : '') + pm.cand.caseId + ' · |Z| @ Probe = ' + formatOhms(pm.zAtP.zOhm) + ' · SRF ' + pm.cand.metrics.srfMhz + ' MHz · ESR ' + pm.cand.metrics.esrMohm + ' mΩ'));
      readout.appendChild(chip);
    });
    bodeCard.appendChild(readout);
    box.appendChild(bodeCard);
  }

  function renderFinderResultsOnly() {
    var out = document.getElementById('capmFinderResults');
    if (!out) return;
    out.textContent = '';

    var matches = findMatchingCapacitors(uiState.finder);
    var pdfBtn = document.getElementById('capmExportTradePdfBtn');
    if (pdfBtn) pdfBtn.disabled = !matches.length;
    var targetUf = Math.max(0.000001, Number(uiState.finder.minEffUf) || 0.47);
    var targetPf = Math.round(targetUf * 1e9) / 1e3;
    renderTradeStudyVisual(matches, targetPf);

    if (!matches.length) {
      out.appendChild(el('p', 'precap-empty', 'No QPL capacitors satisfy this capacitance target, rail voltage, and footprint constraint. Try switching Cap Match Mode to Nominal >= Target, increasing Max Case Size, or loosening C0G/multi-source constraints.'));
      return;
    }

    matches.forEach(function (hit, idx) {
      var card = el('article', 'capm-finder-card' + (idx === 0 ? ' is-winner' : ''));
      var top = el('div', 'capm-finder-head');
      var leftHead = el('span', 'capm-finder-head');
      leftHead.appendChild(el('span', 'capm-finder-rank', '#' + hit.rank + ' · ' + hit.trade.totalScore));
      if ((hit.qty || 1) > 1) {
        leftHead.appendChild(el('span', 'capm-finder-par-badge', hit.qty + '× Parallel'));
      }
      leftHead.appendChild(el('span', 'capm-legend-pill capm-spec-' + hit.specId, hit.specId + ' ' + hit.dielectric));
      top.appendChild(leftHead);
      var vWrap = el('span', 'capm-chip-vendors');
      hit.vendors.forEach(function (vk) {
        vWrap.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code));
      });
      top.appendChild(vWrap);
      card.appendChild(top);

      card.appendChild(el('code', 'capm-finder-pin', hit.displayPin || hit.pin));

      var fitLabel = hit.exactNominalMatch
        ? (hit.meetsEffectiveCap ? 'Exact Target · C_eff OK' : 'Exact Nominal (' + hit.metrics.dcBiasRetPct + '% @ ' + uiState.finder.railV + 'V)')
        : (hit.meetsEffectiveCap ? 'C_eff ≥ Target' : 'Nominal ≥ Target');
      var fitBadge = el('span', 'capm-finder-fit-badge' + (!hit.meetsEffectiveCap ? ' is-warn' : ''), fitLabel);
      card.appendChild(fitBadge);

      var pkgSpecTxt = ((hit.qty || 1) > 1 ? (hit.qty + '× ' + hit.caseId + ' [' + formatPf(hit.unitPf) + ' ea] (' + hit.volMm3 + ' mm³ tot)') : (hit.caseId + ' (' + hit.volMm3 + ' mm³)'))
        + ' · ' + hit.voltage + 'V · Nom ' + formatPf(hit.pf) + ' · Est ' + hit.costTier;
      card.appendChild(el('div', 'capm-finder-specs', pkgSpecTxt));
      card.appendChild(el('div', 'capm-finder-eff', 'C_eff @ ' + uiState.finder.railV + 'V: ' + formatPf(hit.metrics.effectiveCapPf) + ' (' + hit.metrics.deratingPct + '% ' + hit.metrics.deratingStatus + ') · ESR ' + hit.metrics.esrMohm + ' mΩ · ESL ' + hit.metrics.eslNh + ' nH · SRF ' + hit.metrics.srfMhz + ' MHz'));

      var micro = el('div', 'capm-finder-microbars');
      TRADE_FACTORS.forEach(function (f) {
        var mc = el('div', 'capm-finder-micro');
        mc.appendChild(el('span', null, f.shortLabel.split(' ')[0] + ' ' + hit.trade.scores[f.id]));
        var trk = el('div', 'capm-finder-micro-track');
        var fil = el('div', 'capm-finder-micro-fill');
        fil.style.width = hit.trade.scores[f.id] + '%';
        fil.style.backgroundColor = f.color;
        trk.appendChild(fil);
        mc.appendChild(trk);
        micro.appendChild(mc);
      });
      card.appendChild(micro);

      var btns = el('div', 'capm-finder-actions');
      var loadBtn = el('button', 'saved-link-add capm-find-load-btn', 'Load in Builder');
      loadBtn.type = 'button';
      loadBtn.addEventListener('click', function () { loadFinderCandidateIntoBuilder(hit); });
      var cmpBtn = el('button', 'export-button capm-find-cmp-btn', '+ Compare');
      cmpBtn.type = 'button';
      cmpBtn.addEventListener('click', function () { pinCandidate(hit.cfg); });
      btns.appendChild(loadBtn);
      btns.appendChild(cmpBtn);
      card.appendChild(btns);
      out.appendChild(card);
    });
  }

  function renderFinderSection() {
    renderTradeControls();
    renderFinderResultsOnly();
  }

  var peekPulseTimer = null;

  function renderHoverPeek(hoverItem) {
    var peek = document.getElementById('capmHoverPeek');
    if (!peek) return;
    peek.textContent = '';

    var targetCfg;
    var vendors;
    var prefix;
    if (hoverItem) {
      targetCfg = Object.assign({}, uiState.builder, {
        specId: hoverItem.specId,
        caseId: hoverItem.caseId,
        dielectric: hoverItem.dielectric,
        voltage: hoverItem.voltage,
        pf: hoverItem.pf
      });
      vendors = hoverItem.vendors;
      prefix = 'Hover Preview (click to select):';
    } else {
      targetCfg = uiState.builder;
      var av = getCellAvailability(targetCfg.caseId, mapColVoltageForSpec(targetCfg.specId, targetCfg.voltage), targetCfg.pf, {
        specs: (function () { var o = {}; o[targetCfg.specId] = true; return o; })(),
        vendors: { kemet: true, avx: true, vishay: true, presidio: true }
      }).filter(function (a) { return a.dielectric === targetCfg.dielectric; });
      vendors = av.length ? av[0].vendors : [];
      prefix = '✓ Selected Part:';
    }

    var info = el('div', 'capm-peek-info');
    var pinObj = buildMilSpecPin(targetCfg);
    var m = computeOperatingMetrics(targetCfg, uiState.operating);
    info.appendChild(el('strong', 'capm-peek-label', prefix));
    info.appendChild(el('code', 'capm-peek-pin', pinObj.pin));
    info.appendChild(el('span', 'capm-peek-meta', targetCfg.caseId + ' · ' + m.ratedV + 'V · Nom ' + formatPf(m.nominalCapPf) + ' → C_eff ' + formatPf(m.effectiveCapPf) + ' @ ' + m.appliedV + 'V (' + m.dcBiasRetPct + '%) · ESR ~' + m.esrMohm + ' mΩ'));
    var bdg = el('span', 'capm-op-badge ' + (m.deratingStatus === 'PASS' ? 'is-pass' : (m.deratingStatus === 'MARGINAL' ? 'is-marginal' : 'is-fail')), m.deratingPct + '% ' + m.deratingStatus);
    info.appendChild(bdg);
    if (vendors && vendors.length) {
      var vSpan = el('span', 'capm-chip-vendors');
      vendors.forEach(function (vk) { vSpan.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code)); });
      info.appendChild(vSpan);
    }
    peek.appendChild(info);

    var actions = el('div', 'capm-peek-actions');
    var copyBtn = el('button', 'saved-link-add capm-peek-btn', 'Copy PIN');
    copyBtn.type = 'button';
    copyBtn.id = 'capmPeekCopyBtn';
    copyBtn.addEventListener('click', function () {
      var builtSel = buildMilSpecPin(uiState.builder);
      if (builtSel.pin && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(builtSel.pin).catch(function () {});
      }
      copyBtn.textContent = '✓ Copied';
      setTimeout(function () { copyBtn.textContent = 'Copy PIN'; }, 1200);
    });

    var cmpBtn = el('button', 'export-button capm-peek-btn', '+ Compare');
    cmpBtn.type = 'button';
    cmpBtn.id = 'capmPeekCompareBtn';
    cmpBtn.addEventListener('click', function () {
      pinCandidate(uiState.builder);
      cmpBtn.textContent = '✓ Pinned';
      setTimeout(function () { cmpBtn.textContent = '+ Compare'; }, 1200);
    });

    var jumpBtn = el('button', 'export-button capm-peek-btn', 'Edit in Builder ↑');
    jumpBtn.type = 'button';
    jumpBtn.id = 'capmPeekJumpBtn';
    jumpBtn.addEventListener('click', function () {
      if (uiState.isFullscreen) toggleFullscreen(false);
      var bPanel = document.querySelector('#panel-capmatrix .capm-builder-panel');
      if (bPanel && bPanel.scrollIntoView) {
        bPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    actions.appendChild(copyBtn);
    actions.appendChild(cmpBtn);
    actions.appendChild(jumpBtn);
    peek.appendChild(actions);
  }

  function voltageMatchesBand(v, band) {
    if (band === 'low') return v <= 16;
    if (band === 'mid') return v >= 20 && v <= 50;
    if (band === 'high') return v >= 100;
    return true;
  }

  function toggleFullscreen(forceState) {
    var sec = document.getElementById('capmMatrixSection');
    var bar = document.getElementById('capmFullscreenBar');
    if (!sec) return;
    uiState.isFullscreen = typeof forceState === 'boolean' ? forceState : !uiState.isFullscreen;
    sec.classList.toggle('is-fullscreen', uiState.isFullscreen);
    document.body.classList.toggle('is-capmatrix-fs-open', uiState.isFullscreen);
    if (bar) bar.hidden = !uiState.isFullscreen;
    renderMatrixToolbar();
  }

  function renderMatrixToolbar() {
    var tb = document.getElementById('capmMatrixToolbar');
    if (!tb) return;
    tb.textContent = '';

    // Row 1: View Mode switcher + Density + Fullscreen
    var row1 = el('div', 'capm-toolbar-row');
    var viewGroup = el('div', 'capm-toolbar-group');
    viewGroup.appendChild(el('span', 'capm-toolbar-lbl', 'Matrix Layout:'));
    [
      { id: 'maxVolt', label: 'Peak Voltage / Case (No H-Scroll · Lower-V Menu)' },
      { id: 'fullGrid', label: 'KEMET/AVX Voltage Columns (Case × Voltage)' },
      { id: 'byCase', label: 'Single Case × All Voltages' }
    ].forEach(function (vw) {
      var active = uiState.matrixView === vw.id;
      var btn = el('button', 'precap-stage-btn' + (active ? ' is-active' : ''), vw.label);
      btn.type = 'button';
      btn.setAttribute('data-capm-view', vw.id);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.addEventListener('click', function () {
        uiState.matrixView = vw.id;
        uiState.openVoltMenuKey = '';
        renderMatrixToolbar();
        renderMatrixTable({ resetScroll: true });
      });
      viewGroup.appendChild(btn);
    });
    row1.appendChild(viewGroup);

    var orderGroup = el('div', 'capm-toolbar-group');
    orderGroup.appendChild(el('span', 'capm-toolbar-lbl', 'Case Order:'));
    [
      { id: 'bySize', label: 'Asc. by Size (mm³ · 1:1)' },
      { id: 'grouped', label: 'Separate Ceramic | Ta' }
    ].forEach(function (co) {
      var actOrd = uiState.caseOrderMode === co.id;
      var ob = el('button', 'precap-stage-btn' + (actOrd ? ' is-active' : ''), co.label);
      ob.type = 'button';
      ob.setAttribute('data-capm-case-order', co.id);
      ob.setAttribute('aria-pressed', actOrd ? 'true' : 'false');
      ob.addEventListener('click', function () {
        uiState.caseOrderMode = co.id;
        renderMatrixToolbar();
        renderMatrixTable({ resetScroll: true });
      });
      orderGroup.appendChild(ob);
    });
    row1.appendChild(orderGroup);

    var actGroup = el('div', 'capm-toolbar-actions');
    [
      { id: 'spec', label: 'Color by Spec' },
      { id: 'heatmap', label: 'Supply-Chain Heatmap' }
    ].forEach(function (cm) {
      var act = uiState.colorMode === cm.id;
      var cb = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), cm.label);
      cb.type = 'button';
      cb.setAttribute('data-capm-color-mode', cm.id);
      cb.setAttribute('aria-pressed', act ? 'true' : 'false');
      cb.addEventListener('click', function () {
        uiState.colorMode = cm.id;
        renderMatrixToolbar();
        renderMatrixTable();
      });
      actGroup.appendChild(cb);
    });

    var bndBtn = el('button', 'precap-stage-btn' + (uiState.showBoundary ? ' is-active' : ''), 'Max-CV Staircase');
    bndBtn.type = 'button';
    bndBtn.id = 'capmBoundaryBtn';
    bndBtn.setAttribute('aria-pressed', uiState.showBoundary ? 'true' : 'false');
    bndBtn.addEventListener('click', function () {
      uiState.showBoundary = !uiState.showBoundary;
      renderMatrixToolbar();
      renderMatrixTable();
    });
    actGroup.appendChild(bndBtn);

    var cmpBtn = el('button', 'precap-stage-btn' + (uiState.compactMode ? ' is-active' : ''), 'Compact Density');
    cmpBtn.type = 'button';
    cmpBtn.id = 'capmCompactBtn';
    cmpBtn.setAttribute('aria-pressed', uiState.compactMode ? 'true' : 'false');
    cmpBtn.addEventListener('click', function () {
      uiState.compactMode = !uiState.compactMode;
      renderMatrixToolbar();
      renderMatrixTable();
    });
    actGroup.appendChild(cmpBtn);

    var fsBtn = el('button', 'export-button capm-fs-btn', uiState.isFullscreen ? '✕ Exit Fullscreen' : '⤢ Expand Fullscreen');
    fsBtn.type = 'button';
    fsBtn.id = 'capmFullscreenBtn';
    fsBtn.addEventListener('click', function () { toggleFullscreen(); });
    actGroup.appendChild(fsBtn);
    row1.appendChild(actGroup);
    tb.appendChild(row1);

    // Row 2: Contextual Single Case Picker (for Single Case view)
    if (uiState.matrixView === 'byCase') {
      var row2c = el('div', 'capm-toolbar-row');
      row2c.appendChild(el('span', 'capm-toolbar-lbl', 'Pick Case Size:'));
      getOrderedCaseColumns(uiState.caseOrderMode).forEach(function (cc) {
        var act = uiState.selectedCaseView === cc.id;
        var lbl = cc.label + (cc.cdr ? ' (' + (cc.cdrNote || cc.cdr) + ')' : '');
        var cb = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), lbl);
        cb.type = 'button';
        cb.setAttribute('data-capm-pick-case', cc.id);
        cb.setAttribute('aria-pressed', act ? 'true' : 'false');
        cb.addEventListener('click', function () {
          uiState.selectedCaseView = cc.id;
          renderMatrixToolbar();
          renderMatrixTable({ resetScroll: true });
        });
        row2c.appendChild(cb);
      });
      tb.appendChild(row2c);
    }

    // Row 3: Capacitance Decade Quick Filter
    var row3 = el('div', 'capm-toolbar-row');
    row3.appendChild(el('span', 'capm-toolbar-lbl', 'Capacitance Range:'));
    [
      { id: 'all', label: 'All Caps' },
      { id: 'pf', label: 'pF (1–820 pF)' },
      { id: 'nf_low', label: 'nF (1–82 nF)' },
      { id: 'nf_high', label: 'Sub-µF (100–820 nF)' },
      { id: 'uf_low', label: 'µF (1–18 µF)' },
      { id: 'uf_high', label: 'Bulk (22–330 µF)' }
    ].forEach(function (dec) {
      var act = uiState.capDecade === dec.id;
      var db = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), dec.label);
      db.type = 'button';
      db.setAttribute('data-capm-decade', dec.id);
      db.setAttribute('aria-pressed', act ? 'true' : 'false');
      db.addEventListener('click', function () {
        uiState.capDecade = dec.id;
        renderMatrixToolbar();
        renderMatrixTable({ resetScroll: true });
      });
      row3.appendChild(db);
    });
    tb.appendChild(row3);
  }

  function selectMatrixPart(fields) {
    var sec = document.getElementById('capmMatrixSection');
    var secTopBefore = (!uiState.isFullscreen && sec) ? sec.getBoundingClientRect().top : null;

    uiState.openVoltMenuKey = '';
    if (fields) {
      uiState.builder.specId = fields.specId;
      uiState.builder.caseId = fields.caseId;
      uiState.builder.voltage = fields.voltage;
      uiState.builder.pf = fields.pf;
      uiState.builder.dielectric = fields.dielectric;
    }

    renderBuilderSection();
    renderMatrixTable({ preserveScroll: true });

    if (secTopBefore !== null && sec && typeof window !== 'undefined' && typeof window.scrollBy === 'function') {
      var secTopAfter = sec.getBoundingClientRect().top;
      if (Math.abs(secTopAfter - secTopBefore) > 0.5) {
        window.scrollBy(0, secTopAfter - secTopBefore);
      }
    }

    var peek = document.getElementById('capmHoverPeek');
    if (peek) {
      peek.classList.remove('is-just-selected');
      void peek.offsetWidth;
      peek.classList.add('is-just-selected');
      if (peekPulseTimer) clearTimeout(peekPulseTimer);
      peekPulseTimer = setTimeout(function () {
        var elPeek = document.getElementById('capmHoverPeek');
        if (elPeek) elPeek.classList.remove('is-just-selected');
      }, 900);
    }
  }

  function renderMatrixTable(opts) {
    var wrap = document.getElementById('capmMatrixWrap');
    if (!wrap) return;

    var resetScroll = Boolean(opts && opts.resetScroll);
    var prevScroll = wrap.querySelector('.capm-matrix-scroll');
    var prevScrollTop = prevScroll ? prevScroll.scrollTop : 0;
    var prevScrollLeft = prevScroll ? prevScroll.scrollLeft : 0;
    var prevWrapHeight = wrap.getBoundingClientRect().height;

    var focusKey = null;
    var activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    if (!resetScroll && activeEl && wrap.contains(activeEl)) {
      if (activeEl.hasAttribute('data-capm-volt-toggle')) {
        focusKey = { kind: 'toggle', val: activeEl.getAttribute('data-capm-volt-toggle') };
      } else if (activeEl.hasAttribute('data-spec') && activeEl.hasAttribute('data-case') && activeEl.hasAttribute('data-pf') && activeEl.hasAttribute('data-diel')) {
        focusKey = {
          kind: 'chip',
          spec: activeEl.getAttribute('data-spec'),
          caseId: activeEl.getAttribute('data-case'),
          volt: activeEl.getAttribute('data-volt'),
          pf: activeEl.getAttribute('data-pf'),
          diel: activeEl.getAttribute('data-diel')
        };
      }
    }

    if (!resetScroll && prevWrapHeight > 0) {
      wrap.style.minHeight = Math.round(prevWrapHeight) + 'px';
    }
    wrap.textContent = '';

    var f = uiState.filters;
    var parsedQ = parseCapSearchQuery(f.query);
    var view = uiState.matrixView || 'maxVolt';

    var effSpecs = {
      '32535': Boolean(f.specs['32535']) && (!parsedQ.specs.length || parsedQ.specs.indexOf('32535') !== -1),
      '55681': Boolean(f.specs['55681']) && (!parsedQ.specs.length || parsedQ.specs.indexOf('55681') !== -1),
      'S311P829': Boolean(f.specs.S311P829) && (!parsedQ.specs.length || parsedQ.specs.indexOf('S311P829') !== -1),
      '55365': Boolean(f.specs['55365']) && (!parsedQ.specs.length || parsedQ.specs.indexOf('55365') !== -1)
    };
    var effVendors = {
      kemet: Boolean(f.vendors.kemet) && (!parsedQ.vendors.length || parsedQ.vendors.indexOf('kemet') !== -1),
      avx: Boolean(f.vendors.avx) && (!parsedQ.vendors.length || parsedQ.vendors.indexOf('avx') !== -1),
      vishay: Boolean(f.vendors.vishay) && (!parsedQ.vendors.length || parsedQ.vendors.indexOf('vishay') !== -1),
      presidio: Boolean(f.vendors.presidio) && (!parsedQ.vendors.length || parsedQ.vendors.indexOf('presidio') !== -1)
    };
    var effDiel = f.dielectric;
    if (parsedQ.dielectrics.length === 1) {
      effDiel = (f.dielectric === 'all' || f.dielectric === parsedQ.dielectrics[0]) ? parsedQ.dielectrics[0] : '__none__';
    }
    var effFilters = {
      specs: effSpecs,
      vendors: effVendors,
      dielectric: effDiel,
      source: f.source
    };

    var caseFiltered = getOrderedCaseColumns(uiState.caseOrderMode).filter(function (c) {
      if (f.caseId === 'mlcc' && c.family !== 'mlcc') return false;
      if (f.caseId === 'cwr29' && c.family !== 'cwr29') return false;
      if (f.caseId !== 'all' && f.caseId !== 'mlcc' && f.caseId !== 'cwr29' && c.id !== f.caseId) return false;
      if (parsedQ.cases.length && parsedQ.cases.indexOf(c.id) === -1) return false;
      return true;
    });

    var visibleCols;
    if (view === 'byCase') {
      var byCaseList = parsedQ.cases.length
        ? caseFiltered
        : ((f.caseId !== 'all' && f.caseId !== 'mlcc' && f.caseId !== 'cwr29')
          ? caseFiltered
          : caseFiltered.filter(function (c) { return c.id === uiState.selectedCaseView; }));
      if (!byCaseList.length && caseFiltered.length) byCaseList = [caseFiltered[0]];
      visibleCols = byCaseList.map(function (c) {
        return {
          col: c,
          voltages: c.voltages.filter(function (v) {
            return voltageMatchesBand(v, f.voltageBand) && (!parsedQ.voltages.length || parsedQ.voltages.indexOf(v) !== -1);
          })
        };
      }).filter(function (item) { return item.voltages.length > 0; });
    } else {
      visibleCols = caseFiltered.map(function (c) {
        return {
          col: c,
          voltages: c.voltages.filter(function (v) {
            return voltageMatchesBand(v, f.voltageBand) && (!parsedQ.voltages.length || parsedQ.voltages.indexOf(v) !== -1);
          })
        };
      }).filter(function (item) { return item.voltages.length > 0; });
    }

    var visibleRows = CAP_VALUES_PF.map(function (pf) {
      if (!matchesCapDecade(pf, uiState.capDecade)) return null;
      var capStr = formatPf(pf);
      var codeStr = toEiaCapCode(pf);
      if (!doesCapRowMatchQuery(parsedQ, pf, capStr, codeStr)) {
        return null;
      }
      var hasAny = false;
      var cells = {};
      if (view === 'maxVolt') {
        visibleCols.forEach(function (vc) {
          var availSummary = getCellPeakVoltageSummary(vc.col.id, pf, vc.voltages, effFilters);
          if (availSummary.length) hasAny = true;
          cells[vc.col.id] = availSummary;
        });
      } else {
        visibleCols.forEach(function (vc) {
          vc.voltages.forEach(function (v) {
            var avail = getCellAvailability(vc.col.id, v, pf, effFilters);
            if (avail.length) hasAny = true;
            cells[vc.col.id + '_' + v] = avail;
          });
        });
      }
      return hasAny ? { pf: pf, capStr: capStr, codeStr: codeStr, cells: cells } : null;
    }).filter(Boolean);

    if (view === 'maxVolt' && visibleRows.length) {
      var nonEmptyCaseCols = {};
      visibleRows.forEach(function (r) {
        visibleCols.forEach(function (vc) {
          if (r.cells[vc.col.id] && r.cells[vc.col.id].length) nonEmptyCaseCols[vc.col.id] = true;
        });
      });
      visibleCols = visibleCols.filter(function (vc) { return Boolean(nonEmptyCaseCols[vc.col.id]); });
    } else if (view === 'fullGrid' && visibleRows.length) {
      var nonEmptyCols = {};
      visibleRows.forEach(function (r) {
        visibleCols.forEach(function (vc) {
          vc.voltages.forEach(function (v) {
            var k = vc.col.id + '_' + v;
            if (r.cells[k] && r.cells[k].length) nonEmptyCols[k] = true;
          });
        });
      });
      visibleCols = visibleCols.map(function (vc) {
        return {
          col: vc.col,
          voltages: vc.voltages.filter(function (v) { return Boolean(nonEmptyCols[vc.col.id + '_' + v]); })
        };
      }).filter(function (vc) { return vc.voltages.length > 0; });
    }

    // Update KPI counters
    var totalCells = 0;
    var multiSourceCells = 0;
    var soleSourceCells = 0;
    visibleRows.forEach(function (r) {
      Object.keys(r.cells).forEach(function (k) {
        var list = r.cells[k];
        if (!list.length) return;
        totalCells += list.length;
        list.forEach(function (item) {
          if (item.multiSource) multiSourceCells += 1;
          else soleSourceCells += 1;
        });
      });
    });

    var activeSpecCount = Object.keys(effSpecs).filter(function (k) { return effSpecs[k]; }).length;
    var kpiCells = document.getElementById('capmKpiCells');
    var kpiMulti = document.getElementById('capmKpiMulti');
    var kpiSole = document.getElementById('capmKpiSole');
    var kpiSpecs = document.getElementById('capmKpiSpecs');
    if (kpiCells) kpiCells.textContent = String(totalCells);
    if (kpiMulti) kpiMulti.textContent = String(multiSourceCells);
    if (kpiSole) kpiSole.textContent = String(soleSourceCells);
    if (kpiSpecs) kpiSpecs.textContent = activeSpecCount + ' / 4';

    if (!visibleRows.length || !visibleCols.length) {
      wrap.appendChild(el('p', 'precap-empty', 'No capacitor configurations match the current MIL-PRF spec, vendor, dielectric, decade, or voltage filters.'));
      return;
    }

    // Track highest visible capacitance per (colKey, specId, dielectric) for Max-CV Staircase highlighting
    var maxPfByColSpec = {};
    visibleRows.forEach(function (r) {
      Object.keys(r.cells).forEach(function (colKey) {
        (r.cells[colKey] || []).forEach(function (it) {
          var gKey = colKey + '_' + it.specId + '_' + it.dielectric;
          if (!maxPfByColSpec[gKey] || r.pf > maxPfByColSpec[gKey]) {
            maxPfByColSpec[gKey] = r.pf;
          }
        });
      });
    });

    var isFit = view !== 'fullGrid';
    var scroll = el('div', 'capm-matrix-scroll' + (isFit ? ' is-fit-width' : ''));
    var tableCls = 'capm-matrix-table' + (isFit ? ' is-fit-width' : ' is-full-grid') + (uiState.compactMode ? ' is-compact' : '');
    var table = el('table', tableCls);
    var thead = document.createElement('thead');

    var hasMlccCols = visibleCols.some(function (vc) { return vc.col.family === 'mlcc'; });
    var firstCwrColId = '';
    if (uiState.caseOrderMode === 'grouped' && hasMlccCols) {
      for (var cwi = 0; cwi < visibleCols.length; cwi += 1) {
        if (visibleCols[cwi].col.family === 'cwr29') {
          firstCwrColId = visibleCols[cwi].col.id;
          break;
        }
      }
    }

    if (view === 'maxVolt') {
      var trPeak = document.createElement('tr');
      trPeak.appendChild(el('th', 'capm-sticky-col capm-th-cap', 'Capacitance'));
      trPeak.appendChild(el('th', 'capm-sticky-code capm-th-code', 'EIA'));
      visibleCols.forEach(function (vc) {
        var c = vc.col;
        var th = document.createElement('th');
        var familyCls = c.family === 'cwr29' ? ' is-cwr-col' : ' is-mlcc-col';
        var volLabel = (c.volMm3 < 10 ? c.volMm3.toFixed(2) : c.volMm3.toFixed(1)) + ' mm³';
        th.className = 'capm-th-case' + familyCls + (c.id === firstCwrColId ? ' capm-case-group-start' : '');
        th.setAttribute('data-case-id', c.id);
        th.appendChild(el('div', 'capm-th-case-title', c.label + ' (' + c.mm.split(' × ').slice(0, 2).join('×') + ')'));
        var sub = [];
        if (c.family === 'cwr29') {
          sub.push('CWR29 · ' + volLabel + ' · ' + c.mm.replace(/ mm$/, ''));
        } else {
          sub.push('/' + c.slash32535);
          sub.push(volLabel);
          if (c.cdr) sub.push(c.cdr);
          if (c.cwrLabel && c.cwrLabel !== '—') sub.push(c.cwrLabel);
        }
        th.appendChild(el('div', 'capm-th-case-sub', sub.join(' · ')));
        trPeak.appendChild(th);
      });
      thead.appendChild(trPeak);
    } else if (view === 'byCase') {
      var vcSingle = visibleCols[0];
      var trSingleC = document.createElement('tr');
      trSingleC.appendChild(el('th', 'capm-sticky-col capm-th-cap', 'Capacitance'));
      trSingleC.appendChild(el('th', 'capm-sticky-code capm-th-code', 'EIA'));
      vcSingle.voltages.forEach(function (v) {
        var vLbl = vcSingle.col.label + ' · ' + v + 'V';
        trSingleC.appendChild(el('th', 'capm-th-volt', vLbl));
      });
      thead.appendChild(trSingleC);
    } else {
      var trTop = document.createElement('tr');
      var thCap = el('th', 'capm-sticky-col capm-th-cap', 'Capacitance');
      thCap.rowSpan = 2;
      var thCode = el('th', 'capm-sticky-code capm-th-code', 'EIA');
      thCode.rowSpan = 2;
      trTop.appendChild(thCap);
      trTop.appendChild(thCode);

      visibleCols.forEach(function (vc, colIdx) {
        var c = vc.col;
        var th = document.createElement('th');
        var familyClsFg = c.family === 'cwr29' ? ' is-cwr-col' : ' is-mlcc-col';
        var volLabelFg = (c.volMm3 < 10 ? c.volMm3.toFixed(2) : c.volMm3.toFixed(1)) + ' mm³';
        th.colSpan = vc.voltages.length;
        th.className = 'capm-th-case' + familyClsFg + (colIdx > 0 ? ' capm-case-group-start' : '');
        th.setAttribute('data-case-id', c.id);
        th.appendChild(el('div', 'capm-th-case-title', c.label + ' (' + c.mm + ')'));
        var subParts = [];
        if (c.family === 'cwr29') {
          subParts.push('MIL-PRF-55365/11 · CWR29 Case ' + c.cwr);
          subParts.push(volLabelFg);
        } else {
          subParts.push('M32535/' + c.slash32535);
          subParts.push(volLabelFg);
          if (c.cdr) subParts.push(c.cdr);
          if (c.cwrLabel && c.cwrLabel !== '—') subParts.push(c.cwrLabel);
        }
        th.appendChild(el('div', 'capm-th-case-sub', subParts.join(' · ')));
        trTop.appendChild(th);
      });
      thead.appendChild(trTop);

      var trVolt = document.createElement('tr');
      visibleCols.forEach(function (vc, colIdx) {
        vc.voltages.forEach(function (v, vIdx) {
          var vLbl = v + 'V';
          var thV = el('th', 'capm-th-volt' + (colIdx > 0 && vIdx === 0 ? ' capm-case-group-start' : ''), vLbl);
          trVolt.appendChild(thV);
        });
      });
      thead.appendChild(trVolt);
    }
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    visibleRows.forEach(function (row) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', 'capm-sticky-col capm-td-cap', row.capStr));
      tr.appendChild(el('td', 'capm-sticky-code capm-td-code', row.codeStr));

      if (view === 'maxVolt') {
        visibleCols.forEach(function (vc) {
          var td = document.createElement('td');
          td.className = 'capm-td-cell' + (vc.col.id === firstCwrColId ? ' capm-case-group-start' : '');
          var items = row.cells[vc.col.id] || [];
          if (!items.length) {
            td.classList.add('is-empty');
            td.textContent = '·';
          } else {
            var stack = el('div', 'capm-cell-stack');
            items.forEach(function (item) {
              var group = el('div', 'capm-peak-group');
              var peakRow = el('div', 'capm-peak-row');
              var menuKey = vc.col.id + '_' + row.pf + '_' + item.specId + '_' + item.dielectric;
              var builderVoltAligned = mapColVoltageForSpec(item.specId, Number(uiState.builder.voltage));
              var matchedOpt = null;
              item.voltageOptions.forEach(function (vo) {
                if (vo.voltage === builderVoltAligned) matchedOpt = vo;
              });
              var isSel = uiState.builder.specId === item.specId &&
                uiState.builder.caseId === vc.col.id &&
                uiState.builder.dielectric === item.dielectric &&
                Number(uiState.builder.pf) === row.pf &&
                Boolean(matchedOpt);
              var gKey = vc.col.id + '_' + item.specId + '_' + item.dielectric;
              var isBoundary = uiState.showBoundary && maxPfByColSpec[gKey] === row.pf;
              var heatmapCls = '';
              if (uiState.colorMode === 'heatmap') {
                heatmapCls = item.allVendors.length >= 3 ? ' is-heatmap-3' : (item.allVendors.length === 2 ? ' is-heatmap-2' : ' is-heatmap-1');
              }

              var btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'capm-cell-chip ' + item.badgeClass + (isSel ? ' is-selected' : '') + (isBoundary ? ' is-max-boundary' : '') + heatmapCls;
              btn.setAttribute('data-spec', item.specId);
              btn.setAttribute('data-case', vc.col.id);
              btn.setAttribute('data-volt', String(item.maxVoltage));
              btn.setAttribute('data-pf', String(row.pf));
              btn.setAttribute('data-diel', item.dielectric);
              btn.setAttribute('data-qpl-count', String(item.allVendors.length));
              btn.title = item.specName + ' (' + item.dielectric + ') · ' + vc.col.id + ' · Peak ' + item.maxVoltage + 'V · ' + row.capStr + ' — Click to load Peak ' + item.maxVoltage + 'V PIN';

              var specSpan = el('span', 'capm-chip-spec');
              var shortSpecId = item.specId === 'S311P829' ? 'S311' : item.specId;
              specSpan.appendChild(document.createTextNode(shortSpecId + ' ' + item.dielectric + ' '));
              var voltText = item.maxVoltage + 'V' + (isSel && builderVoltAligned !== item.maxVoltage ? (' · sel ' + uiState.builder.voltage + 'V') : '');
              specSpan.appendChild(el('span', 'capm-volt-pill', voltText));

              var vDots = el('span', 'capm-chip-vendors');
              item.vendorMaxVoltages.forEach(function (vm) {
                if (item.samePeakForAllVendors) {
                  vDots.appendChild(el('span', 'capm-v-badge capm-v-' + vm.vendorId, vm.code));
                } else {
                  vDots.appendChild(el('span', 'capm-v-badge capm-v-volt capm-v-' + vm.vendorId, vm.code + ' ' + vm.maxVoltage + 'V'));
                }
              });

              btn.appendChild(specSpan);
              btn.appendChild(vDots);
              btn.addEventListener('click', function () {
                selectMatrixPart({
                  specId: item.specId,
                  caseId: vc.col.id,
                  voltage: item.maxVoltage,
                  pf: row.pf,
                  dielectric: item.dielectric
                });
              });
              btn.addEventListener('mouseenter', function () {
                renderHoverPeek({ specId: item.specId, caseId: vc.col.id, dielectric: item.dielectric, voltage: item.maxVoltage, pf: row.pf, vendors: item.maxVoltageVendors });
              });
              btn.addEventListener('focus', function () {
                renderHoverPeek({ specId: item.specId, caseId: vc.col.id, dielectric: item.dielectric, voltage: item.maxVoltage, pf: row.pf, vendors: item.maxVoltageVendors });
              });
              peakRow.appendChild(btn);

              var isOpen = uiState.openVoltMenuKey === menuKey;
              if (item.voltageOptions.length > 1) {
                var allVTitle = 'Lower-voltage ratings available: ' + item.voltageOptions.map(function (o) {
                  return o.voltage + 'V (' + o.vendors.map(function (v) { return CAP_VENDORS[v].code; }).join('/') + ')';
                }).join(', ');
                var menuBtn = el('button', 'capm-volt-menu-btn' + (isOpen ? ' is-open' : ''), '▾ +' + (item.voltageOptions.length - 1) + 'V');
                menuBtn.type = 'button';
                menuBtn.setAttribute('data-capm-volt-toggle', menuKey);
                menuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                menuBtn.title = allVTitle;
                menuBtn.addEventListener('click', function (ev) {
                  ev.stopPropagation();
                  uiState.openVoltMenuKey = isOpen ? '' : menuKey;
                  renderMatrixTable();
                });
                peakRow.appendChild(menuBtn);
              }
              group.appendChild(peakRow);

              if (isOpen) {
                var menu = el('div', 'capm-volt-menu');
                menu.setAttribute('role', 'menu');
                var mHead = el('div', 'capm-volt-menu-head');
                mHead.appendChild(el('span', null, vc.col.id + ' · ' + row.capStr + ' (' + item.specId + ' ' + item.dielectric + ')'));
                var mClose = el('button', 'capm-volt-menu-close', '✕');
                mClose.type = 'button';
                mClose.title = 'Close voltage menu';
                mClose.addEventListener('click', function () {
                  uiState.openVoltMenuKey = '';
                  renderMatrixTable();
                });
                mHead.appendChild(mClose);
                menu.appendChild(mHead);

                item.voltageOptions.forEach(function (opt, optIdx) {
                  var isCurOpt = isSel && builderVoltAligned === opt.voltage;
                  var optBtn = document.createElement('button');
                  optBtn.type = 'button';
                  optBtn.className = 'capm-volt-opt-btn' + (isCurOpt ? ' is-current' : '');
                  optBtn.setAttribute('role', 'menuitem');
                  optBtn.setAttribute('data-capm-volt-opt', String(opt.voltage));

                  var leftMeta = el('span', 'capm-volt-opt-left');
                  leftMeta.appendChild(el('strong', null, opt.voltage + 'V'));
                  if (optIdx === 0) leftMeta.appendChild(el('span', 'capm-volt-peak-tag', 'Peak'));
                  if (isCurOpt) leftMeta.appendChild(el('span', 'capm-volt-peak-tag is-sel', 'Selected'));

                  var rightVend = el('span', 'capm-chip-vendors');
                  opt.vendors.forEach(function (vk) {
                    rightVend.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code));
                  });

                  optBtn.appendChild(leftMeta);
                  optBtn.appendChild(rightVend);
                  optBtn.addEventListener('click', function () {
                    selectMatrixPart({
                      specId: item.specId,
                      caseId: vc.col.id,
                      voltage: opt.voltage,
                      pf: row.pf,
                      dielectric: item.dielectric
                    });
                  });
                  menu.appendChild(optBtn);
                });
                group.appendChild(menu);
              }
              stack.appendChild(group);
            });
            td.appendChild(stack);
          }
          tr.appendChild(td);
        });
      } else {
        visibleCols.forEach(function (vc, colIdx) {
          vc.voltages.forEach(function (v, vIdx) {
            var td = document.createElement('td');
            td.className = 'capm-td-cell' + (view === 'fullGrid' && colIdx > 0 && vIdx === 0 ? ' capm-case-group-start' : '');
            var items = row.cells[vc.col.id + '_' + v] || [];
            if (!items.length) {
              td.classList.add('is-empty');
              td.textContent = '·';
            } else {
              var stack = el('div', 'capm-cell-stack');
              items.forEach(function (item) {
                var isSel = uiState.builder.specId === item.specId &&
                  uiState.builder.caseId === vc.col.id &&
                  Number(uiState.builder.voltage) === v &&
                  Number(uiState.builder.pf) === row.pf &&
                  uiState.builder.dielectric === item.dielectric;
                var gKey = vc.col.id + '_' + v + '_' + item.specId + '_' + item.dielectric;
                var isBoundary = uiState.showBoundary && maxPfByColSpec[gKey] === row.pf;
                var heatmapCls = '';
                if (uiState.colorMode === 'heatmap') {
                  heatmapCls = item.vendors.length >= 3 ? ' is-heatmap-3' : (item.vendors.length === 2 ? ' is-heatmap-2' : ' is-heatmap-1');
                }
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'capm-cell-chip ' + item.badgeClass + (isSel ? ' is-selected' : '') + (isBoundary ? ' is-max-boundary' : '') + heatmapCls;
                btn.setAttribute('data-spec', item.specId);
                btn.setAttribute('data-case', vc.col.id);
                btn.setAttribute('data-volt', String(v));
                btn.setAttribute('data-pf', String(row.pf));
                btn.setAttribute('data-diel', item.dielectric);
                btn.setAttribute('data-qpl-count', String(item.vendors.length));
                btn.title = item.specName + ' (' + item.dielectric + ') · ' + vc.col.id + ' · ' + v + 'V · ' + row.capStr + ' — Click to build PIN';

                var chipText = view === 'fullGrid'
                  ? ((item.specId === 'S311P829' ? '829' : item.specId.slice(-2)) + ' ' + item.dielectric)
                  : ((item.specId === 'S311P829' ? 'S311' : item.specId) + ' ' + item.dielectric);
                var topLine = el('span', 'capm-chip-spec', chipText);
                var vDots = el('span', 'capm-chip-vendors');
                item.vendors.forEach(function (vk) {
                  var vcCode = CAP_VENDORS[vk].code;
                  vDots.appendChild(el('span', 'capm-v-badge capm-v-' + vk, vcCode));
                });
                btn.appendChild(topLine);
                btn.appendChild(vDots);
                btn.addEventListener('click', function () {
                  selectMatrixPart({
                    specId: item.specId,
                    caseId: vc.col.id,
                    voltage: v,
                    pf: row.pf,
                    dielectric: item.dielectric
                  });
                });
                btn.addEventListener('mouseenter', function () {
                  renderHoverPeek({ specId: item.specId, caseId: vc.col.id, dielectric: item.dielectric, voltage: v, pf: row.pf, vendors: item.vendors });
                });
                btn.addEventListener('focus', function () {
                  renderHoverPeek({ specId: item.specId, caseId: vc.col.id, dielectric: item.dielectric, voltage: v, pf: row.pf, vendors: item.vendors });
                });
                stack.appendChild(btn);
              });
              td.appendChild(stack);
            }
            tr.appendChild(td);
          });
        });
      }
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    table.addEventListener('mouseleave', function () { renderHoverPeek(null); });
    scroll.appendChild(table);
    wrap.appendChild(scroll);

    if (!resetScroll) {
      scroll.scrollTop = prevScrollTop;
      scroll.scrollLeft = prevScrollLeft;
    }
    wrap.style.minHeight = '';

    if (focusKey) {
      var targetBtn = null;
      if (focusKey.kind === 'toggle') {
        targetBtn = wrap.querySelector('[data-capm-volt-toggle="' + focusKey.val + '"]');
      } else if (focusKey.kind === 'chip') {
        targetBtn = wrap.querySelector(
          '.capm-cell-chip[data-spec="' + focusKey.spec + '"][data-case="' + focusKey.caseId + '"][data-volt="' + focusKey.volt + '"][data-pf="' + focusKey.pf + '"][data-diel="' + focusKey.diel + '"]'
        );
      }
      if (targetBtn && typeof targetBtn.focus === 'function') {
        try {
          targetBtn.focus({ preventScroll: true });
        } catch (err) {
          targetBtn.focus();
        }
      }
    }
  }

  function renderDisparitySection() {
    var wrap = document.getElementById('capmDisparityChartWrap');
    if (!wrap) return;
    wrap.textContent = '';

    var rows = computeDensityComparison(uiState.disparityVoltage, uiState.disparityDiel);
    var svgW = 860;
    var svgH = 260;
    var padL = 62;
    var padR = 24;
    var padT = 28;
    var padB = 46;
    var plotW = svgW - padL - padR;
    var plotH = svgH - padT - padB;

    var svg = svgEl('svg', {
      viewBox: '0 0 ' + svgW + ' ' + svgH,
      class: 'capm-disparity-svg',
      role: 'img',
      'aria-label': 'Capacitance Density Disparity Chart across 55681, 32535, and 55365'
    });

    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: svgW, height: svgH, rx: 10, fill: '#0b1220' }));

    // Log scale from 100 pF (log=2) to 300,000,000 pF (log=8.48)
    var logMin = 2;
    var logMax = 8.5;
    function yForPf(pf) {
      if (!pf || pf <= 0) return padT + plotH;
      var lv = Math.max(logMin, Math.min(logMax, Math.log10(pf)));
      return padT + plotH - ((lv - logMin) / (logMax - logMin)) * plotH;
    }

    [1000, 10000, 100000, 1000000, 10000000, 100000000].forEach(function (tickPf) {
      var y = yForPf(tickPf);
      svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: svgW - padR, y2: y, stroke: '#1e293b', 'stroke-width': 1 }));
      svg.appendChild(svgEl('text', { x: padL - 8, y: y + 4, fill: '#94a3b8', 'font-size': 10, 'text-anchor': 'end', 'font-family': 'monospace' }, formatPf(tickPf)));
    });

    var groupW = plotW / rows.length;
    var barW = 20;
    var colors = { s55681: '#14b8a6', s32535: '#3b82f6', s55365: '#f59e0b' };

    rows.forEach(function (r, idx) {
      var gx = padL + idx * groupW + groupW / 2;
      svg.appendChild(svgEl('text', { x: gx, y: svgH - 22, fill: '#e2e8f0', 'font-size': 11, 'font-weight': 'bold', 'text-anchor': 'middle' }, r.caseId));
      svg.appendChild(svgEl('text', { x: gx, y: svgH - 8, fill: '#94a3b8', 'font-size': 9.5, 'text-anchor': 'middle' }, r.cdr !== '—' ? r.cdr : '32535-only'));

      var bars = [
        { val: r.max55681Pf, color: colors.s55681, dx: -barW - 3 },
        { val: r.max32535Pf, color: colors.s32535, dx: -barW / 2 + 10 },
        { val: r.max55365Pf, color: colors.s55365, dx: barW + 3 }
      ];
      // Clean centered 3-bar offsets
      bars[0].dx = -33;
      bars[1].dx = -10;
      bars[2].dx = 13;

      bars.forEach(function (b) {
        if (!b.val) return;
        var y = yForPf(b.val);
        var h = Math.max(3, padT + plotH - y);
        svg.appendChild(svgEl('rect', { x: gx + b.dx, y: y, width: barW, height: h, rx: 3, fill: b.color }));
      });

      if (r.ratio32535vs55681) {
        var topY = Math.min(yForPf(r.max32535Pf), yForPf(r.max55681Pf)) - 6;
        svg.appendChild(svgEl('text', { x: gx, y: Math.max(16, topY), fill: '#60a5fa', 'font-size': 10, 'font-weight': 'bold', 'text-anchor': 'middle' }, r.ratio32535vs55681 + '×'));
      }
    });

    // Legend
    var legItems = [
      { label: '55681 PME (CDR)', color: colors.s55681, x: padL },
      { label: '32535 BME (MLCC)', color: colors.s32535, x: padL + 135 },
      { label: '55365 Solid Ta (CWR)', color: colors.s55365, x: padL + 275 },
      { label: 'Blue label = 32535 / 55681 CV Multiplier', color: '#60a5fa', x: padL + 440 }
    ];
    legItems.forEach(function (lg) {
      svg.appendChild(svgEl('rect', { x: lg.x, y: 8, width: 10, height: 10, rx: 2, fill: lg.color }));
      svg.appendChild(svgEl('text', { x: lg.x + 14, y: 17, fill: '#cbd5e1', 'font-size': 10.5 }, lg.label));
    });

    wrap.appendChild(svg);

    // Disparity summary table
    var tblWrap = el('div', 'table-wrap');
    var tbl = el('table', 'cheat-sheet-table');
    var thd = document.createElement('thead');
    var thr = document.createElement('tr');
    ['Case Size', 'CDR / CWR Alias', '55681 Max (' + uiState.disparityVoltage + 'V)', '32535 Max (' + uiState.disparityVoltage + 'V)', '55365 Ta Max', '32535 vs 55681 Gain', '55365 Ta vs 32535'].forEach(function (h) {
      thr.appendChild(el('th', null, h));
    });
    thd.appendChild(thr);
    tbl.appendChild(thd);

    var tb = document.createElement('tbody');
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', null, r.caseId));
      tr.appendChild(el('td', null, r.cdr + ' / ' + r.cwr));
      tr.appendChild(el('td', null, r.max55681Pf ? formatPf(r.max55681Pf) : 'Not Available'));
      tr.appendChild(el('td', null, r.max32535Pf ? formatPf(r.max32535Pf) : '—'));
      tr.appendChild(el('td', null, r.max55365Pf ? formatPf(r.max55365Pf) : 'Not Available'));
      tr.appendChild(el('td', null, r.ratio32535vs55681 ? (r.ratio32535vs55681 + '× higher CV') : '32535 Exclusive'));
      tr.appendChild(el('td', null, r.ratio55365vs32535 ? (r.ratio55365vs32535 + '× Ta bulk') : (r.max55365Pf ? 'Ta Covered' : 'MLCC Only')));
      tb.appendChild(tr);
    });
    tbl.appendChild(tb);
    tblWrap.appendChild(tbl);
    wrap.appendChild(tblWrap);
  }

  function renderEducationSection() {
    var wrap = document.getElementById('capmEducationWrap');
    if (!wrap) return;
    wrap.textContent = '';

    // 1. Vendor Leadership Table
    var leadH = el('h3', 'cheat-sheet-subheading', 'Vendor Leadership by Case Size & Capacitance Density (KEMET vs. KYOCERA AVX vs. Vishay)');
    wrap.appendChild(leadH);

    var lWrap = el('div', 'table-wrap');
    var lTbl = el('table', 'cheat-sheet-table');
    var lHead = document.createElement('thead');
    var lTr = document.createElement('tr');
    ['Case Size', 'Cross-Spec Aliases', 'Max CV Density Leader', 'High-Voltage Leader', 'Flex / Low-ESR Leader', 'Engineering Takeaway'].forEach(function (h) {
      lTr.appendChild(el('th', null, h));
    });
    lHead.appendChild(lTr);
    lTbl.appendChild(lHead);
    var lBody = document.createElement('tbody');
    getVendorLeadershipSummary().forEach(function (row) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', null, row.caseId));
      tr.appendChild(el('td', null, row.aliases));
      tr.appendChild(el('td', null, row.densityLeader));
      tr.appendChild(el('td', null, row.voltageLeader));
      tr.appendChild(el('td', null, row.flexLowEsr));
      tr.appendChild(el('td', null, row.note));
      lBody.appendChild(tr);
    });
    lTbl.appendChild(lBody);
    lWrap.appendChild(lTbl);
    wrap.appendChild(lWrap);

    // 2. 3-Way Spec Comparison Table (55681 vs 32535 vs 55365)
    var compH = el('h3', 'cheat-sheet-subheading', 'Engineering Disparity: MIL-PRF-55681 (PME) vs. MIL-PRF-32535 (BME) vs. MIL-PRF-55365 (Solid Tantalum)');
    wrap.appendChild(compH);

    var cWrap = el('div', 'table-wrap');
    var cTbl = el('table', 'cheat-sheet-table');
    var cHead = document.createElement('thead');
    var cTr = document.createElement('tr');
    ['Engineering Dimension', 'MIL-PRF-55681 (PME Ceramic CDR)', 'MIL-PRF-32535 (BME Ceramic MLCC)', 'MIL-PRF-55365 (Solid MnO₂ Tantalum CWR)'].forEach(function (h) {
      cTr.appendChild(el('th', null, h));
    });
    cHead.appendChild(cTr);
    cTbl.appendChild(cHead);

    var disparityRows = [
      ['Electrode & Dielectric', 'Precious Metal (Pd/Ag) electrodes; thick dielectric layers (10–25 µm). BP (C0G) & BX.', 'Base Metal (Ni/Cu) electrodes; ultra-thin high-layer-count dielectric (1.5–6 µm). E1 (C0G) & E2 (X7R).', 'Sintered Ta anode slug + Ta₂O₅ oxide + MnO₂ solid electrolyte cathode (polar).'],
      ['Max CV Density (50V / Bulk)', 'Lowest: CDR31 (0805) 18 nF, CDR32 (1206) 39 nF, CDR35 (1825) 470 nF (100 nF @ 100V).', '20×–26× higher than 55681: AVX 2220 10 µF @ 50V (22 µF @ 16/25V), KEMET C0G up to 180 nF (200V).', 'Highest bulk CV at ≤16V (Cases H & X reach 330 µF @ 4V, 220 µF @ 6/10V; Case X reaches 47 µF @ 25V AVX), drops rapidly above 25V.'],
      ['Case Size Coverage', '0805 (CDR31) through 1825/2225 (CDR35/06). No 0402 or 0603.', 'Full 0402 (/02) through 2220 (/08). Enables modern dense FPGA/ASIC decoupling.', 'All 9 CWR29 (/11) sizes: Low-profile A–E (1.27 mm H) + Standard/High-CV F–H & Extended X (KEMET T429 + AVX TAZ QPL; Vishay QPL on CWR06/11/16/26).'],
      ['DC-Bias Cap Loss', 'BX controls VTC (+15/−25% @ rated V); BP has ~0% DC-bias loss.', 'E2 (X7R) can lose 35–60% capacitance near rated DC voltage due to thin BME layers; E1 (C0G) has 0% loss.', 'Zero DC-bias capacitance loss across rated voltage!'],
      ['EEE-INST-002 Derating', '50% voltage derating (Level 1 Space); low-voltage humidity (LVH) legacy checks.', '50%–60% voltage derating (Level 1 Space); verify effective C(V_dc) at operating bias.', '50% voltage derating + mandatory ≥0.15 Ω/V (0.3–1.0 Ω/V pref) series impedance against surge ignition.'],
      ['Board Flex Cracking', 'Rigid Pd/Ag + SnPb; prone to 45° flex cracks on ≥1206 without careful PCB layout.', 'Supports flexible conductive-epoxy termination (Code R Sn/Pb or V Au — mandatory in 1812 & AVX series).', 'Compliant molded epoxy + lead frame handles PCB flex well, but MnO₂ is surge/reverse-bias sensitive.'],
      ['Failure Mode & ESR/ESL', 'Short-circuit failure on dielectric breakdown; ultra-low ESR/ESL for MHz–GHz decoupling.', 'Short-circuit failure on dielectric breakdown; lowest ESR/ESL and highest ripple current per mm³.', 'Catastrophic short/thermal ignition on high di/dt surge or reverse bias; higher ESR (except CWR29 low-ESR).'],
      ['Space Screening (Level T/S)', 'Established Reliability (M/P/R/S) + MIL-PRF-123 for space; lacks 100% SAM ultrasonic.', 'Level T mandates 100% thermal shock, 100% SAM ultrasonic (≥0805), 100% burn-in, +125 °C Hot IR & lot DPA.', 'Weibull grading (B/C/D/T) + Surge Option B/C (−55/+85 °C 10-cycle current surge) + voltage aging.']
    ];
    var cBody = document.createElement('tbody');
    disparityRows.forEach(function (r) {
      var tr = document.createElement('tr');
      r.forEach(function (cell) { tr.appendChild(el('td', null, cell)); });
      cBody.appendChild(tr);
    });
    cTbl.appendChild(cBody);
    cWrap.appendChild(cTbl);
    wrap.appendChild(cWrap);

    // 3. Pros / Cons Decision Cards
    var cardGrid = el('div', 'capm-edu-cards');
    var cards = [
      {
        title: 'When to Pick MIL-PRF-32535 (BME MLCC)',
        badge: 'capm-spec-32535',
        pros: '20×–26× denser than 55681; 0402/0603 footprints; Flex-Term (Code R/V) mitigates board flex cracks; Level T includes 100% ultrasonic SAM & lot DPA; KEMET + AVX QPL.',
        cons: 'X7R (E2) loses capacitance under DC bias (always check C_eff @ V_app) and tops at 100V (200V is C0G only); Vishay is not QPL on 32535.'
      },
      {
        title: 'When to Pick MIL-PRF-55681 (PME CDR)',
        badge: 'capm-spec-55681',
        pros: 'Decades of flight heritage; BX guarantees +15/−25% VTC under rated bias; true 3-vendor QPL parity (KEMET/AVX/Vishay) across CDR31–CDR35.',
        cons: 'Low CV ceiling (CDR31 max 680 pF BP / 18 nF BX; CDR35 100V max 100 nF); no 0402/0603; no Level-T 100% SAM unless upscreened to MIL-PRF-123.'
      },
      {
        title: 'When to Pick MIL-PRF-55365 (Solid Ta CWR)',
        badge: 'capm-spec-55365',
        pros: 'Unmatched bulk capacitance at ≤16V (up to 330 µF @ 4V, 100 µF @ 10V in Case D/H); zero DC-bias capacitance drop; no piezoelectric microphonics.',
        cons: 'Polarized; risk of MnO₂ thermal ignition without ≥0.15–0.3 Ω/V series resistance & Surge Option B/C; higher ESR above 100 kHz.'
      },
      {
        title: 'When to Pick NASA S-311-P-829 (Presidio PME)',
        badge: 'capm-spec-s311p829',
        pros: 'NASA GSFC QPLD extended-range PME MLCC (0402–1812) with 100% ultrasonic CSAM, thin-layer 10V X7R up to 4.7 µF (1812) & 1.0 µF (0805), and PdAg/SnPb/Au terminations.',
        cons: 'Not MIL-PRF-123 compliant (requires NASA/project usage approval); DF up to 7.5% at 10V max-CV values; 1812 covers 10V X7R only (no NPO in 1812 or 1210/2220 entries).'
      }
    ];
    cards.forEach(function (cd) {
      var art = el('article', 'capm-edu-card');
      art.appendChild(el('span', 'capm-edu-pill ' + cd.badge, cd.title));
      var pPro = el('p', null);
      pPro.appendChild(el('strong', null, 'Pros: '));
      pPro.appendChild(document.createTextNode(cd.pros));
      var pCon = el('p', null);
      pCon.appendChild(el('strong', null, 'Cons / Watchouts: '));
      pCon.appendChild(document.createTextNode(cd.cons));
      art.appendChild(pPro);
      art.appendChild(pCon);
      cardGrid.appendChild(art);
    });
    wrap.appendChild(cardGrid);
  }

  function renderFilterDock() {
    var f = uiState.filters;
    var specRow = document.getElementById('capmFilterSpecs');
    if (specRow) {
      specRow.textContent = '';
      [
        { id: '32535', label: 'MIL-PRF-32535 (BME MLCC)' },
        { id: '55681', label: 'MIL-PRF-55681 (PME CDR)' },
        { id: 'S311P829', label: 'NASA S-311-P-829 (Presidio PME)' },
        { id: '55365', label: 'MIL-PRF-55365 (Ta CWR)' }
      ].forEach(function (sp) {
        var active = Boolean(f.specs[sp.id]);
        var btn = el('button', 'precap-stage-btn capm-toggle-btn' + (active ? ' is-active' : ''), sp.label);
        btn.type = 'button';
        btn.setAttribute('data-capm-spec', sp.id);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.addEventListener('click', function () {
          f.specs[sp.id] = !f.specs[sp.id];
          renderAll();
        });
        specRow.appendChild(btn);
      });
    }

    var vendRow = document.getElementById('capmFilterVendors');
    if (vendRow) {
      vendRow.textContent = '';
      VENDOR_ORDER.forEach(function (vk) {
        var vm = CAP_VENDORS[vk];
        var active = Boolean(f.vendors[vk]);
        var btn = el('button', 'precap-stage-btn capm-toggle-btn' + (active ? ' is-active' : ''), vm.code + ' · ' + vm.name);
        btn.type = 'button';
        btn.setAttribute('data-capm-vendor', vk);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.addEventListener('click', function () {
          f.vendors[vk] = !f.vendors[vk];
          renderAll();
        });
        vendRow.appendChild(btn);
      });

      [
        { id: 'all', label: 'All Sourcing' },
        { id: 'multi', label: 'Multi-Source (≥2 QPL)' },
        { id: 'sole', label: 'Sole-Source Only' }
      ].forEach(function (sr) {
        var active = f.source === sr.id;
        var sb = el('button', 'precap-stage-btn' + (active ? ' is-active' : ''), sr.label);
        sb.type = 'button';
        sb.setAttribute('data-capm-source', sr.id);
        sb.setAttribute('aria-pressed', active ? 'true' : 'false');
        sb.addEventListener('click', function () {
          f.source = sr.id;
          renderAll();
        });
        vendRow.appendChild(sb);
      });
    }
  }

  function getBomVoltClass(v) {
    if (v == null) return 'is-v-unk';
    if (v <= 10) return 'is-v-10';
    if (v <= 16) return 'is-v-16';
    if (v <= 35) return 'is-v-25';
    if (v <= 50) return 'is-v-50';
    return 'is-v-100';
  }

  function renderBomAnalyzerSection() {
    var sumEl = document.getElementById('capmBomSummary');
    var tbEl = document.getElementById('capmBomToolbar');
    var inspEl = document.getElementById('capmBomInspector');
    var chartsEl = document.getElementById('capmBomCharts');
    var oppsEl = document.getElementById('capmBomOpportunities');
    var tblWrap = document.getElementById('capmBomTableWrap');
    var tblBody = document.getElementById('capmBomTableBody');
    var expBtn = document.getElementById('capmBomExportCsvBtn');
    if (!sumEl || !chartsEl || !oppsEl || !tblWrap || !tblBody) return;

    var an = uiState.bom.analysis;
    sumEl.textContent = '';
    if (tbEl) tbEl.textContent = '';
    if (inspEl) {
      inspEl.textContent = '';
      inspEl.hidden = true;
    }
    chartsEl.textContent = '';
    oppsEl.textContent = '';
    tblBody.textContent = '';

    if (!an || !an.entries.length) {
      tblWrap.hidden = true;
      if (expBtn) expBtn.disabled = true;
      sumEl.appendChild(el('p', 'precap-empty', 'Paste a capacitor BOM or click Load Sample Flight BOM above to inspect capacitance/voltage/case dispersion and consolidation opportunities.'));
      return;
    }

    if (expBtn) expBtn.disabled = false;
    tblWrap.hidden = false;

    // Live What-If consolidation state
    var applied = uiState.bom.appliedOppIds || {};
    var mergedPnMap = {};
    var keptQtyBonus = {};
    var activeSimCount = 0;
    (an.opportunities || []).forEach(function (op) {
      if (!applied[op.id]) return;
      activeSimCount += 1;
      var movedQty = 0;
      (op.affectedPnKeys || []).forEach(function (pk) {
        if (!mergedPnMap[pk]) {
          var srcPn = an.uniquePns.filter(function (u) { return u.pnKey === pk; })[0];
          if (srcPn) movedQty += srcPn.qty;
          mergedPnMap[pk] = { targetPin: op.recommendedPin, oppId: op.id };
        }
      });
      if (op.keepPnKey) {
        keptQtyBonus[op.keepPnKey] = (keptQtyBonus[op.keepPnKey] || 0) + movedQty;
      }
    });
    var simSavedPns = Math.min(Math.max(0, an.uniqueCount - 1), Object.keys(mergedPnMap).length);
    var simActiveUnique = Math.max(0, an.uniqueCount - simSavedPns);
    var redundantCellsList = Object.keys(an.matrix.cells).filter(function (k) { return an.matrix.cells[k].isRedundant; });

    // KPI Cards
    [
      { lbl: 'BOM Lines / Total Qty', val: an.totalLines + ' / ' + an.totalQty + ' pcs' },
      {
        lbl: simSavedPns > 0 ? 'Unique PNs (What-If Active)' : 'Unique Part Numbers',
        val: simSavedPns > 0
          ? (an.uniqueCount + ' → ' + simActiveUnique + ' active (−' + Math.round((simSavedPns / Math.max(1, an.uniqueCount)) * 100) + '%)')
          : (an.uniqueCount + ' (' + an.parsedCount + ' parsed · ' + an.wildcardCount + ' wildcard)')
      },
      { lbl: 'Voltage / Spec Redundant Cells', val: redundantCellsList.length + ' cells (' + an.opportunities.length + ' merge opportunities)' },
      { lbl: 'Max Consolidation Savings', val: 'Save ' + an.uniquePnsSaved + ' PNs (−' + an.consolidationPct + '% → ' + an.postConsolidationPns + ' PNs)' }
    ].forEach(function (kpi) {
      var box = el('div', 'capm-bom-kpi-card');
      box.appendChild(el('span', 'capm-bom-kpi-lbl', kpi.lbl));
      box.appendChild(el('strong', 'capm-bom-kpi-val', kpi.val));
      sumEl.appendChild(box);
    });

    // Interactive BOM Toolbar
    if (tbEl) {
      var leftGrp = el('div', 'capm-toolbar-group');
      leftGrp.appendChild(el('span', 'capm-toolbar-lbl', 'BOM Layout:'));
      [
        { id: 'both', label: 'Matrix + Dispersion (Both)' },
        { id: 'matrix', label: 'BOM Matrix (Case × Cap)' },
        { id: 'visuals', label: 'Dispersion Charts' }
      ].forEach(function (vw) {
        var act = (uiState.bom.viewMode || 'both') === vw.id;
        var vb = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), vw.label);
        vb.type = 'button';
        vb.setAttribute('data-capm-bom-view', vw.id);
        vb.setAttribute('aria-pressed', act ? 'true' : 'false');
        vb.addEventListener('click', function () {
          uiState.bom.viewMode = vw.id;
          renderBomAnalyzerSection();
        });
        leftGrp.appendChild(vb);
      });
      tbEl.appendChild(leftGrp);

      var rightGrp = el('div', 'capm-toolbar-actions');
      var redBtn = el('button', 'precap-stage-btn' + (uiState.bom.onlyRedundant ? ' is-active' : ''), 'Show Redundant Cells Only (' + redundantCellsList.length + ')');
      redBtn.type = 'button';
      redBtn.id = 'capmBomOnlyRedBtn';
      redBtn.setAttribute('aria-pressed', uiState.bom.onlyRedundant ? 'true' : 'false');
      redBtn.addEventListener('click', function () {
        uiState.bom.onlyRedundant = !uiState.bom.onlyRedundant;
        renderBomAnalyzerSection();
      });
      rightGrp.appendChild(redBtn);

      var simAllBtn = el('button', 'saved-link-add capm-bom-sim-btn', '⚡ Simulate All Voltage/Spec Merges');
      simAllBtn.type = 'button';
      simAllBtn.id = 'capmBomSimAllBtn';
      simAllBtn.disabled = !an.opportunities.some(function (op) { return op.ruleType === 'voltage_spec'; });
      simAllBtn.addEventListener('click', function () {
        uiState.bom.appliedOppIds = {};
        an.opportunities.forEach(function (op) {
          if (op.ruleType === 'voltage_spec') uiState.bom.appliedOppIds[op.id] = true;
        });
        renderBomAnalyzerSection();
      });
      rightGrp.appendChild(simAllBtn);

      var simResetBtn = el('button', 'export-button', 'Reset What-If');
      simResetBtn.type = 'button';
      simResetBtn.id = 'capmBomSimResetBtn';
      simResetBtn.disabled = activeSimCount === 0;
      simResetBtn.addEventListener('click', function () {
        uiState.bom.appliedOppIds = {};
        renderBomAnalyzerSection();
      });
      rightGrp.appendChild(simResetBtn);
      tbEl.appendChild(rightGrp);
    }

    // Inline Cell Inspector
    var selCell = uiState.bom.selectedCellKey ? an.matrix.cells[uiState.bom.selectedCellKey] : null;
    if (inspEl && selCell) {
      inspEl.hidden = false;
      var iHead = el('div', 'capm-bom-insp-head');
      var iTitleWrap = el('div', 'capm-bom-insp-title');
      iTitleWrap.appendChild(el('strong', null, 'Cell Inspector: ' + selCell.caseId + ' · ' + formatPf(selCell.pf) + ' (' + selCell.uniqueCount + ' PN' + (selCell.uniqueCount > 1 ? 's' : '') + ' · ' + selCell.totalQty + ' pcs)'));
      if (selCell.hasVoltageSpread) {
        iTitleWrap.appendChild(el('span', 'capm-bom-spread-pill', 'Voltage Spread: ' + selCell.distinctVoltages.map(function (v) { return v + 'V'; }).join(' / ') + ' → Consolidate to ' + selCell.recommendedVoltage + 'V'));
      } else if (selCell.hasSpecSpread) {
        iTitleWrap.appendChild(el('span', 'capm-bom-spread-pill', 'Multi-Spec Overlap (' + selCell.uniqueCount + ' PNs)'));
      }
      iHead.appendChild(iTitleWrap);

      var iAct = el('div', 'capm-bom-insp-actions');
      if (selCell.oppId) {
        var isMergedCell = Boolean(applied[selCell.oppId]);
        var mBtn = el('button', isMergedCell ? 'export-button' : 'saved-link-add', isMergedCell ? '✓ Merged (Undo)' : '⚡ Simulate Merge Cell');
        mBtn.type = 'button';
        mBtn.addEventListener('click', function () {
          if (applied[selCell.oppId]) delete uiState.bom.appliedOppIds[selCell.oppId];
          else uiState.bom.appliedOppIds[selCell.oppId] = true;
          renderBomAnalyzerSection();
        });
        iAct.appendChild(mBtn);
      }
      if (selCell.recommendedCfg) {
        var bBtn = el('button', 'export-button', 'Load QPL in Builder');
        bBtn.type = 'button';
        bBtn.addEventListener('click', function () {
          Object.assign(uiState.builder, selCell.recommendedCfg);
          uiState.operating.appliedV = Math.round(selCell.recommendedCfg.voltage * 0.5);
          renderBuilderSection();
          renderMatrixTable();
        });
        iAct.appendChild(bBtn);
      }
      var clsBtn = el('button', 'export-button', 'Close ✕');
      clsBtn.type = 'button';
      clsBtn.addEventListener('click', function () {
        uiState.bom.selectedCellKey = '';
        uiState.bom.filterKey = '';
        renderBomAnalyzerSection();
      });
      iAct.appendChild(clsBtn);
      iHead.appendChild(iAct);
      inspEl.appendChild(iHead);

      var iBody = el('div', 'capm-bom-insp-items');
      selCell.items.forEach(function (it) {
        var isOut = Boolean(mergedPnMap[it.pnKey]);
        var chip = el('div', 'capm-bom-vchip ' + getBomVoltClass(it.voltage) + (isOut ? ' is-merged-out' : ''));
        chip.appendChild(el('span', 'capm-bom-vc-v', it.voltage != null ? (it.voltage + 'V') : '?V'));
        chip.appendChild(el('code', null, it.partToken));
        chip.appendChild(el('span', 'capm-bom-vc-meta', it.format + ' · ×' + (it.qty + (keptQtyBonus[it.pnKey] || 0)) + (it.refs.length ? (' (' + it.refs.slice(0, 3).join(', ') + ')') : '')));
        iBody.appendChild(chip);
      });
      inspEl.appendChild(iBody);

      if (selCell.isRedundant && selCell.recommendedPin) {
        var noteTxt = 'Recommended Target: ' + selCell.recommendedPin + '. '
          + (selCell.hasVoltageSpread
            ? ('Using the ' + selCell.recommendedVoltage + 'V part on lower-voltage rails (' + selCell.distinctVoltages.filter(function (v) { return v < selCell.recommendedVoltage; }).map(function (v) { return v + 'V'; }).join(', ') + ') eliminates ' + selCell.pnsSaved + ' BOM line' + (selCell.pnsSaved > 1 ? 's' : '') + ' and reduces X7R DC-bias capacitance loss.')
            : ('Unifying these specs onto a single QPL PIN saves ' + selCell.pnsSaved + ' BOM line' + (selCell.pnsSaved > 1 ? 's' : '') + ' and reduces lot screening overhead.'));
        inspEl.appendChild(el('p', 'capm-bom-insp-note', noteTxt));
      }
    }

    var viewMode = uiState.bom.viewMode || 'both';

    // Section A: BOM Matrix View (same interactive visual grammar as the Merged Datasheet Matrix)
    if (viewMode === 'both' || viewMode === 'matrix') {
      var mCard = el('div', 'capm-bom-matrix-card');
      var mHead = el('div', 'capm-bom-chart-head');
      mHead.appendChild(el('h4', 'capm-trade-card-title', 'BOM Case × Capacitance Matrix (Click any cell to inspect · Amber border = voltage/spec consolidation candidate)'));
      if (uiState.bom.filterKey) {
        var clrB = el('button', 'export-button', 'Clear Cell Filter');
        clrB.type = 'button';
        clrB.addEventListener('click', function () {
          uiState.bom.filterKey = '';
          uiState.bom.selectedCellKey = '';
          renderBomAnalyzerSection();
        });
        mHead.appendChild(clrB);
      }
      mCard.appendChild(mHead);

      var mCases = an.matrix.cases;
      var mRows = an.matrix.capRows.filter(function (mr) {
        if (!uiState.bom.onlyRedundant) return true;
        return mr.hasFootprintSplit || mCases.some(function (mc) {
          var cl = an.matrix.cells[mc.id + '_' + mr.pf];
          return cl && cl.isRedundant;
        });
      });

      if (!mCases.length || !mRows.length) {
        mCard.appendChild(el('p', 'precap-empty', 'No matrix cells match the active redundant-only filter.'));
      } else {
        var mScroll = el('div', 'capm-matrix-scroll capm-bom-matrix-wrap');
        var mTbl = el('table', 'capm-matrix-table is-fit-width capm-bom-matrix-table');
        var mThead = document.createElement('thead');
        var trH = document.createElement('tr');
        trH.appendChild(el('th', 'capm-sticky-col capm-th-cap', 'Capacitance'));
        trH.appendChild(el('th', 'capm-sticky-code capm-th-code', 'EIA'));
        mCases.forEach(function (mc) {
          var th = document.createElement('th');
          var famCls = mc.family === 'cwr29' ? ' is-cwr-col' : ' is-mlcc-col';
          th.className = 'capm-th-case' + famCls;
          th.appendChild(el('div', 'capm-th-case-title', mc.label));
          var volLbl = mc.volMm3 ? ((mc.volMm3 < 10 ? mc.volMm3.toFixed(2) : mc.volMm3.toFixed(1)) + ' mm³') : '';
          var mvCount = (an.caseVoltGrid.multiVoltCases && an.caseVoltGrid.multiVoltCases[mc.id]) || 0;
          th.appendChild(el('div', 'capm-th-case-sub', (volLbl ? (volLbl + ' · ') : '') + mvCount + ' WVDC' + (mvCount !== 1 ? 's' : '')));
          trH.appendChild(th);
        });
        mThead.appendChild(trH);
        mTbl.appendChild(mThead);

        var mTbody = document.createElement('tbody');
        mRows.forEach(function (mr) {
          var tr = document.createElement('tr');
          var tdCap = document.createElement('td');
          tdCap.className = 'capm-sticky-col';
          tdCap.appendChild(document.createTextNode(mr.label));
          if (mr.hasFootprintSplit) {
            tdCap.appendChild(el('span', 'capm-bom-row-split-pill', '↔ ' + mr.footprintSplitCases.length + ' cases'));
          }
          tr.appendChild(tdCap);
          tr.appendChild(el('td', 'capm-sticky-code', mr.eia));

          mCases.forEach(function (mc) {
            var cKey = mc.id + '_' + mr.pf;
            var cell = an.matrix.cells[cKey];
            var td = document.createElement('td');
            td.className = 'capm-td-cell capm-bom-cell';
            if (!cell) {
              td.classList.add('is-empty');
              td.textContent = '—';
              tr.appendChild(td);
              return;
            }
            if (cell.isRedundant) td.classList.add('is-redundant-cell');
            if (uiState.bom.selectedCellKey === cKey) td.classList.add('is-selected-cell');
            td.setAttribute('data-bom-cell-key', cKey);
            td.addEventListener('click', function () {
              uiState.bom.selectedCellKey = uiState.bom.selectedCellKey === cKey ? '' : cKey;
              uiState.bom.filterKey = uiState.bom.selectedCellKey ? cKey : '';
              renderBomAnalyzerSection();
            });

            var stack = el('div', 'capm-bom-cell-stack');
            var cellMerged = Boolean(cell.oppId && applied[cell.oppId]);
            cell.items.forEach(function (it) {
              var isOut = Boolean(mergedPnMap[it.pnKey]);
              var isKeep = cellMerged && !isOut;
              var vc = el('div', 'capm-bom-vchip ' + getBomVoltClass(it.voltage) + (isOut ? ' is-merged-out' : '') + (isKeep ? ' is-merged-target' : ''));
              vc.appendChild(el('span', 'capm-bom-vc-v', it.voltage != null ? (it.voltage + 'V') : '?V'));
              vc.appendChild(el('span', 'capm-bom-vc-pn', it.partToken));
              var showQty = isKeep ? (it.qty + (keptQtyBonus[it.pnKey] || 0)) : it.qty;
              vc.appendChild(el('span', 'capm-bom-vc-q', '×' + showQty));
              stack.appendChild(vc);
            });
            if (cell.isRedundant) {
              var calloutTxt = cellMerged
                ? ('✓ Merged → ' + cell.recommendedVoltage + 'V')
                : (cell.hasVoltageSpread
                  ? ('⚡ ' + cell.distinctVoltages.map(function (v) { return v + 'V'; }).join(' / ') + ' → ' + cell.recommendedVoltage + 'V (−' + cell.pnsSaved + ')')
                  : ('⚡ ' + cell.uniqueCount + ' specs → Unify (−' + cell.pnsSaved + ')'));
              stack.appendChild(el('div', 'capm-bom-cell-callout' + (cellMerged ? ' is-applied' : ''), calloutTxt));
            }
            td.appendChild(stack);
            tr.appendChild(td);
          });
          mTbody.appendChild(tr);
        });
        mTbl.appendChild(mTbody);
        mScroll.appendChild(mTbl);
        mCard.appendChild(mScroll);
      }
      chartsEl.appendChild(mCard);
    }

    // Section B: Upgraded Dispersion Charts (Voltage-Dodged Scatter + Case x Voltage Heatmap)
    if (viewMode === 'both' || viewMode === 'visuals') {
      var visRow = el('div', 'capm-bom-visuals-grid');

      // Visual 1: Voltage-Dodged Dispersion Map
      var scCard = el('div', 'capm-bom-chart-card');
      var scTitleRow = el('div', 'capm-bom-chart-head');
      scTitleRow.appendChild(el('h4', 'capm-trade-card-title', 'Voltage-Dodged Dispersion Map (Amber bridge = same-case/cap voltage split)'));
      scCard.appendChild(scTitleRow);

      var sw = 560;
      var sh = 260;
      var spL = 52;
      var spR = 542;
      var spT = 18;
      var spB = 220;
      var scSvg = svgEl('svg', { viewBox: '0 0 ' + sw + ' ' + sh, class: 'capm-bom-scatter-svg', role: 'img', 'aria-label': 'Voltage-Dodged Capacitor BOM Dispersion Map' });
      var orderCases = getOrderedCaseColumns('bySize').map(function (c) { return c.id; });
      var activeCases = an.byCase.map(function (b) { return b.caseId; }).filter(function (cid) { return cid !== 'Unknown'; });
      if (!activeCases.length) activeCases = orderCases.slice(0, 6);
      var laneW = (spR - spL) / Math.max(1, activeCases.length);
      function scLaneCenter(caseId) {
        var idx = activeCases.indexOf(caseId);
        if (idx === -1) idx = 0;
        return spL + laneW * (idx + 0.5);
      }
      var pfMinLog = 0;
      var pfMaxLog = 8.6;
      function scY(pf) {
        var lg = Math.max(pfMinLog, Math.min(pfMaxLog, Math.log10(Math.max(1, pf))));
        return +(spB - (lg / pfMaxLog) * (spB - spT)).toFixed(1);
      }

      // Alternating lane bands
      activeCases.forEach(function (cid, idx) {
        var lx = spL + idx * laneW;
        if (idx % 2 === 0) {
          scSvg.appendChild(svgEl('rect', { x: lx.toFixed(1), y: spT, width: laneW.toFixed(1), height: spB - spT, fill: 'rgba(148,163,184,0.06)' }));
        }
        var cxLane = lx + laneW / 2;
        scSvg.appendChild(svgEl('line', { x1: cxLane.toFixed(1), y1: spT, x2: cxLane.toFixed(1), y2: spB, stroke: 'rgba(148,163,184,0.16)', 'stroke-width': '1' }));
        scSvg.appendChild(svgEl('text', { x: cxLane.toFixed(1), y: spB + 16, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: '#94a3b8' }, cid));
      });
      [
        [10, '10 pF'], [1000, '1 nF'], [100000, '100 nF'], [1000000, '1 µF'], [10000000, '10 µF'], [100000000, '100 µF']
      ].forEach(function (tk) {
        var yy = scY(tk[0]);
        scSvg.appendChild(svgEl('line', { x1: spL, y1: yy, x2: spR, y2: yy, stroke: 'rgba(148,163,184,0.22)', 'stroke-width': '1' }));
        scSvg.appendChild(svgEl('text', { x: spL - 6, y: yy + 3.5, 'text-anchor': 'end', 'font-size': '9.5', fill: '#94a3b8' }, tk[1]));
      });
      scSvg.appendChild(svgEl('rect', { x: spL, y: spT, width: spR - spL, height: spB - spT, fill: 'none', stroke: 'rgba(148,163,184,0.4)', 'stroke-width': '1' }));

      function voltColor(v) {
        if (v == null) return '#94a3b8';
        if (v <= 10) return '#06b6d4';
        if (v <= 16) return '#10b981';
        if (v <= 35) return '#3b82f6';
        if (v <= 50) return '#8b5cf6';
        return '#ef4444';
      }

      // Group scatterPoints by (caseId, pf) to dodge voltage variants horizontally inside the case lane
      var groupedPts = {};
      an.scatterPoints.forEach(function (pt) {
        var gk = pt.cellKey || (pt.caseId + '_' + pt.pf);
        if (!groupedPts[gk]) groupedPts[gk] = [];
        groupedPts[gk].push(pt);
      });

      Object.keys(groupedPts).forEach(function (gk) {
        var grp = groupedPts[gk].slice().sort(function (a, b) { return (a.voltage || 0) - (b.voltage || 0); });
        if (uiState.bom.onlyRedundant && !grp[0].hasRedundancy) return;
        var baseCenter = scLaneCenter(grp[0].caseId);
        var cyp = scY(grp[0].pf);
        var spreadStep = Math.min(22, (laneW * 0.68) / Math.max(1, grp.length));
        var coords = grp.map(function (pt, gi) {
          var offset = grp.length > 1 ? ((gi - (grp.length - 1) / 2) * spreadStep) : 0;
          return { pt: pt, x: +(baseCenter + offset).toFixed(1), y: cyp };
        });

        // Amber consolidation bridge behind dodged voltage bubbles
        if (coords.length > 1) {
          scSvg.appendChild(svgEl('line', {
            x1: coords[0].x, y1: cyp, x2: coords[coords.length - 1].x, y2: cyp,
            class: 'capm-bom-bridge',
            stroke: '#f59e0b', 'stroke-width': '3', 'stroke-opacity': '0.85'
          }));
        }

        coords.forEach(function (item) {
          var pt = item.pt;
          var rad = Math.max(5.5, Math.min(13, 4.5 + Math.sqrt(pt.qty) * 1.9));
          var colr = voltColor(pt.voltage);
          if (pt.hasRedundancy) {
            scSvg.appendChild(svgEl('circle', {
              cx: item.x, cy: item.y, r: rad + 3.2,
              fill: 'none', stroke: '#f59e0b', 'stroke-width': '1.5', 'stroke-dasharray': '3 2'
            }));
          }
          var dot = svgEl('circle', {
            cx: item.x, cy: item.y, r: rad,
            fill: colr, 'fill-opacity': '0.85',
            stroke: uiState.bom.selectedCellKey === pt.cellKey ? '#ffffff' : colr,
            'stroke-width': uiState.bom.selectedCellKey === pt.cellKey ? '2.2' : '1',
            style: 'cursor:pointer'
          });
          dot.appendChild(svgEl('title', null, pt.caseId + ' · ' + formatPf(pt.pf) + ' · ' + (pt.voltage || '?') + 'V · ' + pt.pnTokens.join(', ') + ' (' + pt.qty + ' pcs)'));
          dot.addEventListener('click', function () {
            uiState.bom.selectedCellKey = pt.cellKey;
            uiState.bom.filterKey = pt.cellKey;
            renderBomAnalyzerSection();
          });
          scSvg.appendChild(dot);
          var vTag = pt.voltage != null ? (pt.voltage + 'V') : '?';
          scSvg.appendChild(svgEl('text', {
            x: item.x, y: +(item.y - rad - 3.5).toFixed(1),
            'text-anchor': 'middle', 'font-size': '8.2', 'font-weight': '700', fill: '#e2e8f0'
          }, vTag));
        });
      });
      scCard.appendChild(scSvg);

      var scLeg = el('div', 'capm-trade-legend');
      [
        { lbl: '≤10V', c: '#06b6d4' },
        { lbl: '15–16V', c: '#10b981' },
        { lbl: '20–35V', c: '#3b82f6' },
        { lbl: '50V', c: '#8b5cf6' },
        { lbl: '≥100V', c: '#ef4444' },
        { lbl: 'Unk V', c: '#94a3b8' }
      ].forEach(function (lg) {
        var li = el('span', 'capm-trade-legend-item');
        var d = el('span', 'capm-trade-dot');
        d.style.backgroundColor = lg.c;
        li.appendChild(d);
        li.appendChild(document.createTextNode(lg.lbl));
        scLeg.appendChild(li);
      });
      scCard.appendChild(scLeg);
      visRow.appendChild(scCard);

      // Visual 2: Case Size x Voltage Heatmap Grid
      var distCard = el('div', 'capm-bom-chart-card');
      distCard.appendChild(el('h4', 'capm-trade-card-title', 'Case Size × Voltage Heatmap (Click tile to filter BOM rows)'));
      var gridCases = an.caseVoltGrid.cases.slice(0, 8);
      var gridVolts = an.caseVoltGrid.voltages.slice(0, 7);
      var dw = 440;
      var dh = Math.max(210, 48 + gridCases.length * 28);
      var distSvg = svgEl('svg', { viewBox: '0 0 ' + dw + ' ' + dh, class: 'capm-bom-dist-svg', role: 'img', 'aria-label': 'Case Size and Voltage Heatmap' });

      var gLeft = 62;
      var gTop = 26;
      var gRight = 382;
      var colW = (gRight - gLeft) / Math.max(1, gridVolts.length);

      gridVolts.forEach(function (gv, vi) {
        var gx = gLeft + vi * colW + colW / 2;
        distSvg.appendChild(svgEl('text', { x: gx.toFixed(1), y: 16, 'text-anchor': 'middle', 'font-size': '9.5', 'font-weight': '700', fill: '#cbd5e1' }, gv != null ? (gv + 'V') : 'Unk'));
      });
      distSvg.appendChild(svgEl('text', { x: gRight + 28, y: 16, 'text-anchor': 'middle', 'font-size': '8.8', 'font-weight': '700', fill: '#94a3b8' }, 'Rails'));

      gridCases.forEach(function (gc, ci) {
        var gy = gTop + ci * 27;
        distSvg.appendChild(svgEl('text', { x: gLeft - 6, y: gy + 15, 'text-anchor': 'end', 'font-size': '9.8', 'font-weight': '700', fill: '#cbd5e1' }, gc));
        gridVolts.forEach(function (gv, vi) {
          var vTag = gv != null ? String(gv) : 'u';
          var gCell = an.caseVoltGrid.cells[gc + '_' + vTag];
          var tx = gLeft + vi * colW + 2;
          var tw = Math.max(16, colW - 4);
          var fltKey = 'cv:' + gc + '_' + vTag;
          var isActTile = uiState.bom.filterKey === fltKey;
          if (!gCell) {
            distSvg.appendChild(svgEl('rect', { x: tx.toFixed(1), y: gy + 2, width: tw.toFixed(1), height: 22, rx: '4', fill: 'rgba(148,163,184,0.08)' }));
            return;
          }
          var tileCol = voltColor(gv);
          var tileRect = svgEl('rect', {
            x: tx.toFixed(1), y: gy + 2, width: tw.toFixed(1), height: 22, rx: '4',
            fill: tileCol, 'fill-opacity': '0.26',
            stroke: isActTile ? '#ffffff' : tileCol,
            'stroke-width': isActTile ? '2' : '1',
            style: 'cursor:pointer'
          });
          tileRect.appendChild(svgEl('title', null, gc + ' @ ' + (gv != null ? (gv + 'V') : 'Unk') + ': ' + gCell.uniqueCount + ' PNs (' + gCell.qty + ' pcs) — ' + gCell.caps.join(', ')));
          tileRect.addEventListener('click', function () {
            uiState.bom.filterKey = uiState.bom.filterKey === fltKey ? '' : fltKey;
            uiState.bom.selectedCellKey = '';
            renderBomAnalyzerSection();
          });
          distSvg.appendChild(tileRect);
          distSvg.appendChild(svgEl('text', {
            x: (tx + tw / 2).toFixed(1), y: gy + 16,
            'text-anchor': 'middle', 'font-size': '9.2', 'font-weight': '700', fill: '#f8fafc', style: 'pointer-events:none'
          }, gCell.uniqueCount + '/' + gCell.qty));
        });
        var mv = an.caseVoltGrid.multiVoltCases[gc] || 0;
        distSvg.appendChild(svgEl('text', {
          x: gRight + 28, y: gy + 16,
          'text-anchor': 'middle', 'font-size': '9.2', 'font-weight': '700',
          fill: mv >= 2 ? '#fbbf24' : '#64748b'
        }, mv + 'V'));
      });

      distCard.appendChild(distSvg);
      visRow.appendChild(distCard);
      chartsEl.appendChild(visRow);
    }

    // Consolidation Opportunity Cards
    if (an.opportunities.length) {
      an.opportunities.forEach(function (op) {
        var isApplied = Boolean(applied[op.id]);
        var oCard = el('article', 'capm-bom-opp-card is-' + op.severity + (isApplied ? ' is-applied' : ''));
        var oHead = el('div', 'capm-bom-opp-head');
        oHead.appendChild(el('span', 'capm-legend-pill', op.rule));
        oHead.appendChild(el('span', 'capm-bom-save-pill', isApplied ? ('✓ −' + op.pnsSaved + ' Simulated') : ('Saves ' + op.pnsSaved + ' PN' + (op.pnsSaved > 1 ? 's' : ''))));
        oCard.appendChild(oHead);
        oCard.appendChild(el('strong', 'capm-bom-opp-title', op.title));
        oCard.appendChild(el('p', 'capm-bom-opp-detail', op.detail));
        oCard.appendChild(el('div', 'capm-bom-opp-rec', 'Target Common PN: ' + op.recommendedPin));
        oCard.appendChild(el('div', 'capm-bom-opp-aff', 'Affected: ' + op.affectedPns.join(' · ')));

        var oBtns = el('div', 'capm-bom-opp-btns');
        var simBtn = el('button', isApplied ? 'export-button' : 'saved-link-add', isApplied ? '✓ Merged (Undo)' : 'Simulate Merge');
        simBtn.type = 'button';
        simBtn.setAttribute('data-capm-bom-apply', op.id);
        simBtn.addEventListener('click', function () {
          if (uiState.bom.appliedOppIds[op.id]) delete uiState.bom.appliedOppIds[op.id];
          else uiState.bom.appliedOppIds[op.id] = true;
          renderBomAnalyzerSection();
        });
        oBtns.appendChild(simBtn);

        if (op.clusterKey) {
          var iBtn = el('button', 'export-button', 'Inspect Cell');
          iBtn.type = 'button';
          iBtn.addEventListener('click', function () {
            uiState.bom.selectedCellKey = op.clusterKey;
            uiState.bom.filterKey = op.clusterKey;
            renderBomAnalyzerSection();
          });
          oBtns.appendChild(iBtn);
        }
        if (op.recommendedCfg) {
          var lBtn = el('button', 'export-button capm-bom-load-btn', 'Load QPL');
          lBtn.type = 'button';
          lBtn.addEventListener('click', function () {
            Object.assign(uiState.builder, op.recommendedCfg);
            uiState.operating.appliedV = Math.round(op.recommendedCfg.voltage * 0.5);
            renderBuilderSection();
            renderMatrixTable();
          });
          oBtns.appendChild(lBtn);
        }
        oCard.appendChild(oBtns);
        oppsEl.appendChild(oCard);
      });
    } else {
      oppsEl.appendChild(el('p', 'precap-empty', 'No overlapping voltage/spec/footprint redundancies detected in the parsed BOM.'));
    }

    // Parsed BOM Table (filtered if a matrix cell or heatmap tile is active)
    var fKey = uiState.bom.filterKey;
    var rowsToShow = an.entries.filter(function (e) {
      if (!fKey) return true;
      if (fKey.indexOf('cv:') === 0) {
        var cvPart = fKey.slice(3);
        var eVoltTag = e.voltage != null ? String(e.voltage) : 'u';
        return ((e.caseId || 'Unknown') + '_' + eVoltTag) === cvPart;
      }
      return (e.caseId + '_' + e.pf) === fKey;
    });

    rowsToShow.forEach(function (e) {
      var tr = document.createElement('tr');
      var pk = String(e.partToken || '').toUpperCase();
      var mInfo = mergedPnMap[pk];
      if (mInfo) tr.classList.add('is-bom-row-merged');

      tr.appendChild(el('td', null, e.refDes !== '—' ? (e.refDes + ' (L' + e.lineNumber + ')') : ('Line ' + e.lineNumber)));
      var rawTd = document.createElement('td');
      rawTd.appendChild(el('code', null, e.partToken));
      tr.appendChild(rawTd);
      tr.appendChild(el('td', null, e.format + ' (' + e.confidence + ')'));
      tr.appendChild(el('td', null, e.caseId || '—'));
      tr.appendChild(el('td', null, e.pf ? formatPf(e.pf) : '—'));
      tr.appendChild(el('td', null, e.voltage != null ? (e.voltage + 'V') : '—'));
      tr.appendChild(el('td', null, e.dielectric || '—'));
      tr.appendChild(el('td', null, String(e.qty)));
      var stTd = document.createElement('td');
      if (mInfo) {
        stTd.appendChild(el('span', 'capm-op-badge is-pass', 'Merged → ' + mInfo.targetPin));
      } else if (e.qplVerified) {
        stTd.appendChild(el('span', 'capm-op-badge is-pass', 'QPL ' + e.qplSpecs.join('/')));
      } else if (e.confidence === 'wildcard') {
        stTd.appendChild(el('span', 'capm-op-badge is-marginal', 'Wildcard Match'));
      } else if (e.confidence === 'unparsed') {
        stTd.appendChild(el('span', 'capm-op-badge is-fail', 'Unparsed'));
      } else {
        stTd.appendChild(el('span', 'capm-op-badge is-marginal', 'Commercial / Infer'));
      }
      tr.appendChild(stTd);
      tblBody.appendChild(tr);
    });
  }

  function renderAll() {
    renderScenarioBar();
    renderFilterDock();
    renderFinderSection();
    renderBuilderSection();
    renderCompareTray();
    renderBomAnalyzerSection();
    renderMatrixToolbar();
    renderMatrixTable({ resetScroll: true });
    renderDisparitySection();
    renderEducationSection();
  }

  function getCurrentSelection() {
    return {
      builder: Object.assign({}, uiState.builder),
      operating: Object.assign({}, uiState.operating)
    };
  }

  function initCapDatasheet() {
    if (uiState.initialized) {
      renderAll();
      return;
    }
    uiState.initialized = true;

    // Bind Builder dropdowns
    function bindBuildSel(id, prop, isNum) {
      var node = document.getElementById(id);
      if (!node) return;
      node.addEventListener('change', function () {
        uiState.builder[prop] = isNum ? Number(node.value) : node.value;
        renderBuilderSection();
        renderMatrixTable();
      });
    }
    bindBuildSel('capmBuildSpec', 'specId', false);
    bindBuildSel('capmBuildCase', 'caseId', false);
    bindBuildSel('capmBuildDiel', 'dielectric', false);
    bindBuildSel('capmBuildVolt', 'voltage', true);
    bindBuildSel('capmBuildCap', 'pf', true);
    bindBuildSel('capmBuildTol', 'tolerance', false);
    bindBuildSel('capmBuildTerm', 'termination', false);
    bindBuildSel('capmBuildLevel', 'level', false);
    bindBuildSel('capmBuildSurge', 'surge', false);
    bindBuildSel('capmBuildCwrStyle', 'cwrStyle', false);

    // Bind Filter selects/inputs
    var dielSel = document.getElementById('capmFilterDiel');
    if (dielSel) dielSel.addEventListener('change', function () { uiState.filters.dielectric = dielSel.value; renderAll(); });
    var voltBandSel = document.getElementById('capmFilterVoltBand');
    if (voltBandSel) voltBandSel.addEventListener('change', function () { uiState.filters.voltageBand = voltBandSel.value; renderAll(); });
    var caseFilterSel = document.getElementById('capmFilterCase');
    if (caseFilterSel) caseFilterSel.addEventListener('change', function () { uiState.filters.caseId = caseFilterSel.value; renderAll(); });
    var capSearch = document.getElementById('capmSearchCap');
    if (capSearch) capSearch.addEventListener('input', function () { uiState.filters.query = capSearch.value; renderMatrixTable({ resetScroll: true }); });

    var resetBtn = document.getElementById('capmResetFiltersBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        uiState.activeScenario = '';
        uiState.filters = {
          specs: { '32535': true, '55681': true, 'S311P829': true, '55365': true },
          vendors: { kemet: true, avx: true, vishay: true, presidio: true },
          dielectric: 'all', voltageBand: 'all', caseId: 'all', source: 'all', query: ''
        };
        uiState.openVoltMenuKey = '';
        uiState.capDecade = 'all';
        if (dielSel) dielSel.value = 'all';
        if (voltBandSel) voltBandSel.value = 'all';
        if (caseFilterSel) caseFilterSel.value = 'all';
        if (capSearch) capSearch.value = '';
        renderAll();
      });
    }

    var fsCloseBtn = document.getElementById('capmFsCloseBtn');
    if (fsCloseBtn) fsCloseBtn.addEventListener('click', function () { toggleFullscreen(false); });
    var fsCopyBtn = document.getElementById('capmFsCopyBtn');
    if (fsCopyBtn) {
      fsCopyBtn.addEventListener('click', function () {
        var txt = (document.getElementById('capmFsPin') || {}).textContent || '';
        if (txt && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).catch(function () {});
        }
        fsCopyBtn.textContent = '✓ Copied';
        setTimeout(function () { fsCopyBtn.textContent = 'Copy PIN'; }, 1400);
      });
    }
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (uiState.openVoltMenuKey) {
          uiState.openVoltMenuKey = '';
          renderMatrixTable();
        } else if (uiState.isFullscreen) {
          toggleFullscreen(false);
        }
      }
    });

    var dispVoltSel = document.getElementById('capmDisparityVolt');
    if (dispVoltSel) {
      dispVoltSel.addEventListener('change', function () {
        uiState.disparityVoltage = Number(dispVoltSel.value) || 50;
        renderDisparitySection();
      });
    }
    var dispDielSel = document.getElementById('capmDisparityDiel');
    if (dispDielSel) {
      dispDielSel.addEventListener('change', function () {
        uiState.disparityDiel = dispDielSel.value || 'X7R';
        renderDisparitySection();
      });
    }

    var copyPinBtn = document.getElementById('capmCopyPinBtn');
    if (copyPinBtn) {
      copyPinBtn.addEventListener('click', function () {
        var txt = (document.getElementById('capmPinOutput') || {}).textContent || '';
        if (!txt) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).catch(function () {});
        }
        copyPinBtn.textContent = '✓ Copied PIN';
        setTimeout(function () { copyPinBtn.textContent = 'Copy MIL-Spec PIN'; }, 1400);
      });
    }

    var decodeBtn = document.getElementById('capmDecodeInToolsBtn');
    if (decodeBtn) {
      decodeBtn.addEventListener('click', function () {
        var txt = (document.getElementById('capmPinOutput') || {}).textContent || '';
        var toolsTab = document.getElementById('tab-tools');
        if (toolsTab) toolsTab.click();
        var decInput = document.getElementById('decoderInput');
        if (decInput && txt) {
          decInput.value = txt;
          decInput.dispatchEvent(new Event('input'));
          decInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    var derateBtn = document.getElementById('capmOpenDeratingBtn');
    if (derateBtn) {
      derateBtn.addEventListener('click', function () {
        var toolsTab = document.getElementById('tab-tools');
        if (toolsTab) toolsTab.click();
        var derSel = document.getElementById('deratingCommodity');
        var derVolt = document.getElementById('deratingVoltage');
        var derAppV = document.getElementById('deratingAppliedVoltage');
        if (derSel) {
          derSel.value = uiState.builder.specId === '55365' ? 'tant_mno2' : 'mlcc';
          derSel.dispatchEvent(new Event('change'));
        }
        if (derVolt) {
          derVolt.value = String(uiState.builder.voltage || 50);
          derVolt.dispatchEvent(new Event('input'));
        }
        if (derAppV) {
          derAppV.value = String(uiState.operating.appliedV || 25);
          derAppV.dispatchEvent(new Event('input'));
        }
      });
    }

    // Bind Operating Point Controls
    var opVoltEl = document.getElementById('capmOpVolt');
    var opVoltRng = document.getElementById('capmOpVoltRange');
    var opTempEl = document.getElementById('capmOpTemp');
    var opTierEl = document.getElementById('capmOpTier');
    if (opVoltEl) {
      opVoltEl.addEventListener('input', function () {
        uiState.operating.appliedV = Math.max(0, Number(opVoltEl.value) || 0);
        renderOperatingSection();
        renderCompareTray();
        renderHoverPeek(null);
      });
    }
    if (opVoltRng) {
      opVoltRng.addEventListener('input', function () {
        uiState.operating.appliedV = Math.max(0, Number(opVoltRng.value) || 0);
        renderOperatingSection();
        renderCompareTray();
        renderHoverPeek(null);
      });
    }
    if (opTempEl) {
      opTempEl.addEventListener('input', function () {
        uiState.operating.tempC = Number(opTempEl.value) || 25;
        renderOperatingSection();
        renderCompareTray();
      });
    }
    if (opTierEl) {
      opTierEl.addEventListener('change', function () {
        uiState.operating.tier = opTierEl.value || 'space_l1';
        renderOperatingSection();
        renderCompareTray();
      });
    }

    // Bind Requirement Finder Controls
    function bindFinderControl(id, evt, handler) {
      var node = document.getElementById(id);
      if (!node) return;
      node.addEventListener(evt, function () {
        handler(node);
        renderFinderSection();
      });
    }
    bindFinderControl('capmFindCapUf', 'input', function (n) { uiState.finder.minEffUf = Math.max(0.000001, Number(n.value) || 0.01); });
    bindFinderControl('capmFindMatchMode', 'change', function (n) { uiState.finder.capMatchMode = n.value === 'effective' ? 'effective' : 'nominal'; });
    bindFinderControl('capmFindRailV', 'input', function (n) { uiState.finder.railV = Math.max(0.5, Number(n.value) || 1); });
    bindFinderControl('capmFindMaxCase', 'change', function (n) { uiState.finder.maxCaseId = n.value || 'all'; });
    bindFinderControl('capmFindTier', 'change', function (n) { uiState.finder.tier = n.value || 'space_l1'; });
    bindFinderControl('capmFindMaxPar', 'change', function (n) { uiState.finder.maxParallel = Math.max(1, Math.min(4, Number(n.value) || 1)); });
    bindFinderControl('capmFindMulti', 'change', function (n) { uiState.finder.multiSourceOnly = Boolean(n.checked); });
    bindFinderControl('capmFindAllowTa', 'change', function (n) { uiState.finder.allowTantalum = Boolean(n.checked); });
    bindFinderControl('capmFindC0g', 'change', function (n) { uiState.finder.requireC0g = Boolean(n.checked); });
    var exportTradePdfBtn = document.getElementById('capmExportTradePdfBtn');
    if (exportTradePdfBtn) {
      exportTradePdfBtn.addEventListener('click', function () {
        downloadTradeStudyPdf(exportTradePdfBtn);
      });
    }

    // Bind Capacitor BOM Dispersion & Consolidation Analyzer
    var bomInput = document.getElementById('capmBomInput');
    var bomPattern = document.getElementById('capmBomPattern');
    function runBomAnalysisFromDom() {
      var txt = bomInput ? bomInput.value : '';
      var pat = bomPattern ? bomPattern.value : '';
      uiState.bom.rawText = txt;
      uiState.bom.pattern = pat;
      uiState.bom.filterKey = '';
      uiState.bom.selectedCellKey = '';
      uiState.bom.appliedOppIds = {};
      uiState.bom.analysis = txt.trim() ? analyzeCapacitorBom(txt, { pattern: pat }) : null;
      renderBomAnalyzerSection();
    }
    var bomSampleBtn = document.getElementById('capmBomSampleBtn');
    if (bomSampleBtn) {
      bomSampleBtn.addEventListener('click', function () {
        if (bomInput) bomInput.value = SAMPLE_CAP_BOM;
        if (bomPattern) bomPattern.value = '';
        runBomAnalysisFromDom();
      });
    }
    var bomAnalyzeBtn = document.getElementById('capmBomAnalyzeBtn');
    if (bomAnalyzeBtn) {
      bomAnalyzeBtn.addEventListener('click', runBomAnalysisFromDom);
    }
    if (bomPattern) {
      bomPattern.addEventListener('input', function () {
        if (bomInput && bomInput.value.trim()) runBomAnalysisFromDom();
      });
    }
    var bomFileBtn = document.getElementById('capmBomFileBtn');
    var bomFileInput = document.getElementById('capmBomFileInput');
    if (bomFileBtn && bomFileInput) {
      bomFileBtn.addEventListener('click', function () { bomFileInput.click(); });
      bomFileInput.addEventListener('change', function () {
        var file = bomFileInput.files && bomFileInput.files[0];
        if (!file || typeof FileReader === 'undefined') return;
        var reader = new FileReader();
        reader.onload = function () {
          if (bomInput) bomInput.value = String(reader.result || '');
          runBomAnalysisFromDom();
        };
        reader.readAsText(file);
      });
    }
    var bomExportCsvBtn = document.getElementById('capmBomExportCsvBtn');
    if (bomExportCsvBtn) {
      bomExportCsvBtn.addEventListener('click', function () {
        if (!uiState.bom.analysis) return;
        var csv = exportBomConsolidationCsv(uiState.bom.analysis, uiState.bom.appliedOppIds);
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'capacitor-bom-consolidation.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }
    var bomClearBtn = document.getElementById('capmBomClearBtn');
    if (bomClearBtn) {
      bomClearBtn.addEventListener('click', function () {
        if (bomInput) bomInput.value = '';
        if (bomPattern) bomPattern.value = '';
        uiState.bom = {
          rawText: '',
          pattern: '',
          analysis: null,
          filterKey: '',
          selectedCellKey: '',
          viewMode: uiState.bom.viewMode || 'both',
          onlyRedundant: false,
          appliedOppIds: {}
        };
        renderBomAnalyzerSection();
      });
    }

    // Bind Compare Tray & Summary Markdown Export
    var pinCmpBtn = document.getElementById('capmPinCompareBtn');
    if (pinCmpBtn) pinCmpBtn.addEventListener('click', function () { pinCandidate(uiState.builder); });
    var seedCmpBtn = document.getElementById('capmSeedCompareBtn');
    if (seedCmpBtn) seedCmpBtn.addEventListener('click', seedSampleCompare);
    var clrCmpBtn = document.getElementById('capmClearCompareBtn');
    if (clrCmpBtn) {
      clrCmpBtn.addEventListener('click', function () {
        uiState.compareList = [];
        renderCompareTray();
      });
    }
    var copyCmpMdBtn = document.getElementById('capmCopyCompareMdBtn');
    if (copyCmpMdBtn) {
      copyCmpMdBtn.addEventListener('click', function () {
        var md = exportEngineeringSummaryMarkdown(uiState.builder, uiState.operating, uiState.compareList);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(md).catch(function () {});
        }
        copyCmpMdBtn.textContent = '✓ Copied MD';
        setTimeout(function () { copyCmpMdBtn.textContent = 'Copy Compare Table (MD)'; }, 1400);
      });
    }
    var exportMdBtn = document.getElementById('capmExportMdBtn');
    if (exportMdBtn) {
      exportMdBtn.addEventListener('click', function () {
        var md = exportEngineeringSummaryMarkdown(uiState.builder, uiState.operating, uiState.compareList);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(md).catch(function () {});
        }
        exportMdBtn.textContent = '✓ Copied MD';
        setTimeout(function () { exportMdBtn.textContent = 'Copy Summary (MD)'; }, 1400);
      });
    }

    var exportCsvBtn = document.getElementById('capmExportCsvBtn');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', function () {
        var csv = exportMatrixCsv(uiState.filters);
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'mil-spec-capacitor-merged-datasheet.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }

    renderAll();
  }

  var api = {
    CAP_SPECS: CAP_SPECS,
    CAP_VENDORS: CAP_VENDORS,
    CAP_CASE_COLUMNS: CAP_CASE_COLUMNS,
    getOrderedCaseColumns: getOrderedCaseColumns,
    CAP_VALUES_PF: CAP_VALUES_PF,
    VENDOR_RANGES: VENDOR_RANGES,
    formatPf: formatPf,
    toEiaCapCode: toEiaCapCode,
    parseCapSearchQuery: parseCapSearchQuery,
    getCellAvailability: getCellAvailability,
    getCellPeakVoltageSummary: getCellPeakVoltageSummary,
    buildMilSpecPin: buildMilSpecPin,
    getVendorCrossRefs: getVendorCrossRefs,
    computeDensityComparison: computeDensityComparison,
    getVendorLeadershipSummary: getVendorLeadershipSummary,
    computeOperatingMetrics: computeOperatingMetrics,
    computeImpedanceAtFreq: computeImpedanceAtFreq,
    computeImpedanceCurve: computeImpedanceCurve,
    formatOhms: formatOhms,
    TRADE_FACTORS: TRADE_FACTORS,
    TRADE_PRESETS: TRADE_PRESETS,
    scoreTradeCandidates: scoreTradeCandidates,
    findMatchingCapacitors: findMatchingCapacitors,
    buildTradeStudyReportData: buildTradeStudyReportData,
    buildTradeStudyPdfBytes: buildTradeStudyPdfBytes,
    SAMPLE_CAP_BOM: SAMPLE_CAP_BOM,
    parseEiaCapCodeToPf: parseEiaCapCodeToPf,
    parseCapValueTextToPf: parseCapValueTextToPf,
    parseCapacitorBomEntry: parseCapacitorBomEntry,
    analyzeCapacitorBom: analyzeCapacitorBom,
    exportBomConsolidationCsv: exportBomConsolidationCsv,
    exportEngineeringSummaryMarkdown: exportEngineeringSummaryMarkdown,
    exportMatrixCsv: exportMatrixCsv,
    getCurrentSelection: getCurrentSelection,
    initCapDatasheet: initCapDatasheet
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.CapDatasheet = api;
})(typeof window !== 'undefined' ? window : globalThis);
