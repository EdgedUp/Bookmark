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
        { code: 'F', label: 'F (±1% · C0G)' },
        { code: 'G', label: 'G (±2% · C0G)' },
        { code: 'J', label: 'J (±5%)' },
        { code: 'K', label: 'K (±10%)' },
        { code: 'M', label: 'M (±20%)' }
      ],
      terminations: [
        { code: 'Z', label: 'Z — Flexible Conductive Epoxy + SnPb (Flexiterm® / Flex)' },
        { code: 'U', label: 'U — Standard Ni Barrier + SnPb Solder Coated' },
        { code: 'M', label: 'M — Standard Ni Barrier + SnPb Plated' },
        { code: 'G', label: 'G — Gold Plated (RoHS / Wire-Bond / Epoxy)' }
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
    }
  };

  var CAP_VENDORS = {
    kemet: {
      id: 'kemet',
      code: 'K',
      name: 'KEMET (YAGEO)',
      cage: '31433',
      series32535: 'K-Space / MIL-PRF-32535 BME Flex-Term',
      series55681: 'CDR Series (PME)',
      series55365: 'T429 (CWR29) / T492 (CWR11)',
      strength: 'Highest 32535 BME volumetric CV density (up to 22 µF in 2220 and 4.7 µF in 1812 @ 50V) with conductive-epoxy Flex Termination.'
    },
    avx: {
      id: 'avx',
      code: 'A',
      name: 'KYOCERA AVX',
      cage: '04222',
      series32535: 'MIL-PRF-32535 Flexiterm® BME',
      series55681: 'CDR Series (PME)',
      series55365: 'TAZ (CWR29) / TBJ (CWR11)',
      strength: 'Broadest 200V MIL-PRF-32535 X7R envelope + Flexiterm® standard + widest CWR29 low-ESR Case H tantalum extension.'
    },
    vishay: {
      id: 'vishay',
      code: 'V',
      name: 'Vishay (Vitramon / Sprague)',
      cage: '95275 / 56289',
      series32535: 'Vitramon BME High-CV',
      series55681: 'VJ-CDR Series (Vitramon PME)',
      series55365: 'TANTAMOUNT™ CWR29 / CWR11',
      strength: 'Deepest MIL-PRF-55681 PME heritage & TANTAMOUNT™ CWR29/CWR11 high-CV solid tantalum leadership; focused core 32535 BME range.'
    }
  };

  var VENDOR_ORDER = ['kemet', 'avx', 'vishay'];

  var CAP_CASE_COLUMNS = [
    { id: '0402', label: '0402', mm: '1.0 × 0.5 × 0.5 mm', volMm3: 0.25, slash32535: '02', cdr: null, cwr: null, cwrLabel: '—', voltages: [10, 16, 25, 50, 100] },
    { id: '0603', label: '0603', mm: '1.6 × 0.8 × 0.8 mm', volMm3: 1.02, slash32535: '03', cdr: null, cwr: null, cwrLabel: '—', voltages: [10, 16, 25, 50, 100, 200] },
    { id: '0805', label: '0805', mm: '2.0 × 1.25 × 1.25 mm', volMm3: 3.13, slash32535: '04', cdr: 'CDR31', cwr: null, cwrLabel: '—', voltages: [10, 16, 25, 50, 100, 200] },
    { id: '1206', label: '1206', mm: '3.2 × 1.6 × 1.6 mm', volMm3: 8.19, slash32535: '05', cdr: 'CDR32', cwr: 'A', cwrLabel: 'Case A (3216)', voltages: [10, 16, 25, 50, 100, 200] },
    { id: '1210', label: '1210', mm: '3.2 × 2.5 × 2.5 mm', volMm3: 20.0, slash32535: '06', cdr: 'CDR33', cwr: 'B', cwrLabel: 'Case B (3528)', voltages: [10, 16, 25, 50, 100, 200] },
    { id: '1812', label: '1812', mm: '4.5 × 3.2 × 2.8 mm', volMm3: 40.3, slash32535: '07', cdr: 'CDR34', cwr: 'C', cwrLabel: 'Case C (6032)', voltages: [10, 16, 25, 50, 100, 200] },
    { id: '2220', label: '2220', mm: '5.7 × 5.0 × 2.8 mm', volMm3: 79.8, slash32535: '08', cdr: 'CDR35', cwr: 'D', cwrLabel: 'Case D/H (7343)', voltages: [10, 16, 25, 50, 100, 200] }
  ];

  // Canonical E6/E3 capacitance ladder (pF) from 1 pF to 220 uF
  var CAP_VALUES_PF = [
    1, 2.2, 4.7,
    10, 22, 47,
    100, 150, 220, 330, 470, 680,
    1000, 1200, 1500, 2200, 3300, 3900, 4700, 6800,
    10000, 15000, 18000, 22000, 33000, 39000, 47000, 68000,
    100000, 150000, 180000, 220000, 330000, 470000, 680000,
    1000000, 1500000, 2200000, 3300000, 4700000, 6800000,
    10000000, 15000000, 22000000, 33000000, 47000000, 68000000,
    100000000, 150000000, 220000000
  ];

  // Vendor QPL range builder: [minPf, maxPf] per (spec, diel, caseId, colVoltage, vendor)
  // For MIL-PRF-55365, matrix colVoltage 16 aligns 15V/16V, 25 aligns 20V/25V, 50 aligns 35V/50V.
  var VENDOR_RANGES = {};

  function regRange(spec, diel, caseId, volt, minPf, maxByVendor) {
    if (!VENDOR_RANGES[spec]) VENDOR_RANGES[spec] = {};
    if (!VENDOR_RANGES[spec][diel]) VENDOR_RANGES[spec][diel] = {};
    if (!VENDOR_RANGES[spec][diel][caseId]) VENDOR_RANGES[spec][diel][caseId] = {};
    var entry = {};
    VENDOR_ORDER.forEach(function (v) {
      if (maxByVendor[v] != null) {
        var minV = Array.isArray(maxByVendor[v]) ? maxByVendor[v][0] : minPf;
        var maxV = Array.isArray(maxByVendor[v]) ? maxByVendor[v][1] : maxByVendor[v];
        entry[v] = [minV, maxV];
      }
    });
    VENDOR_RANGES[spec][diel][caseId][volt] = entry;
  }

  // --- MIL-PRF-55681 (PME Ceramic CDR31-CDR35): exact DLA QPL ceiling across KEMET, AVX, Vishay ---
  regRange('55681', 'BP', '0805', 50,  1,   { kemet: 1200,   avx: 1200,   vishay: 1200 });
  regRange('55681', 'BP', '0805', 100, 1,   { kemet: 680,    avx: 680,    vishay: 680 });
  regRange('55681', 'BP', '1206', 50,  10,  { kemet: 3900,   avx: 3900,   vishay: 3900 });
  regRange('55681', 'BP', '1206', 100, 10,  { kemet: 2200,   avx: 2200,   vishay: 2200 });
  regRange('55681', 'BP', '1210', 50,  100, { kemet: 6800,   avx: 6800,   vishay: 6800 });
  regRange('55681', 'BP', '1210', 100, 100, { kemet: 3300,   avx: 3300,   vishay: 3300 });
  regRange('55681', 'BP', '1812', 50,  470, { kemet: 15000,  avx: 15000,  vishay: 15000 });
  regRange('55681', 'BP', '1812', 100, 470, { kemet: 10000,  avx: 10000,  vishay: 10000 });
  regRange('55681', 'BP', '2220', 50,  1000,{ kemet: 47000,  avx: 47000,  vishay: 47000 });
  regRange('55681', 'BP', '2220', 100, 1000,{ kemet: 22000,  avx: 22000,  vishay: 22000 });

  regRange('55681', 'BX', '0805', 50,  470,  { kemet: 18000,  avx: 18000,  vishay: 18000 });
  regRange('55681', 'BX', '0805', 100, 470,  { kemet: 18000,  avx: 18000,  vishay: 18000 });
  regRange('55681', 'BX', '1206', 50,  1000, { kemet: 39000,  avx: 39000,  vishay: 39000 });
  regRange('55681', 'BX', '1206', 100, 1000, { kemet: 39000,  avx: 39000,  vishay: 39000 });
  regRange('55681', 'BX', '1210', 50,  4700, { kemet: 100000, avx: 100000, vishay: 100000 });
  regRange('55681', 'BX', '1210', 100, 4700, { kemet: 100000, avx: 100000, vishay: 100000 });
  regRange('55681', 'BX', '1812', 50,  10000,{ kemet: 180000, avx: 180000, vishay: 180000 });
  regRange('55681', 'BX', '1812', 100, 10000,{ kemet: 180000, avx: 180000, vishay: 180000 });
  regRange('55681', 'BX', '2220', 50,  47000,{ kemet: 470000, avx: 470000, vishay: 470000 });
  regRange('55681', 'BX', '2220', 100, 47000,{ kemet: 470000, avx: 470000, vishay: 470000 });

  // --- MIL-PRF-32535 (BME High-CV MLCC): C0G (E1) ---
  regRange('32535', 'E1', '0402', 10,  1,   { kemet: 2200,   avx: 2200,   vishay: 1000 });
  regRange('32535', 'E1', '0402', 16,  1,   { kemet: 2200,   avx: 1500,   vishay: 1000 });
  regRange('32535', 'E1', '0402', 25,  1,   { kemet: 1500,   avx: 1500,   vishay: 680 });
  regRange('32535', 'E1', '0402', 50,  1,   { kemet: 1000,   avx: 1000,   vishay: 470 });
  regRange('32535', 'E1', '0402', 100, 1,   { kemet: 470,    avx: 470 });
  regRange('32535', 'E1', '0603', 10,  1,   { kemet: 10000,  avx: 10000,  vishay: 4700 });
  regRange('32535', 'E1', '0603', 16,  1,   { kemet: 10000,  avx: 6800,   vishay: 4700 });
  regRange('32535', 'E1', '0603', 25,  1,   { kemet: 6800,   avx: 4700,   vishay: 3300 });
  regRange('32535', 'E1', '0603', 50,  1,   { kemet: 4700,   avx: 4700,   vishay: 2200 });
  regRange('32535', 'E1', '0603', 100, 1,   { kemet: 2200,   avx: 2200,   vishay: 1000 });
  regRange('32535', 'E1', '0603', 200, 1,   { avx: 470,     kemet: 470 });
  regRange('32535', 'E1', '0805', 10,  10,  { kemet: 33000,  avx: 22000,  vishay: 10000 });
  regRange('32535', 'E1', '0805', 16,  10,  { kemet: 22000,  avx: 22000,  vishay: 10000 });
  regRange('32535', 'E1', '0805', 25,  10,  { kemet: 22000,  avx: 15000,  vishay: 6800 });
  regRange('32535', 'E1', '0805', 50,  10,  { kemet: 15000,  avx: 10000,  vishay: 4700 });
  regRange('32535', 'E1', '0805', 100, 10,  { kemet: 6800,   avx: 6800,   vishay: 2200 });
  regRange('32535', 'E1', '0805', 200, 10,  { avx: 2200,    kemet: 1500 });
  regRange('32535', 'E1', '1206', 10,  100, { kemet: 100000, avx: 68000,  vishay: 33000 });
  regRange('32535', 'E1', '1206', 16,  100, { kemet: 68000,  avx: 47000,  vishay: 33000 });
  regRange('32535', 'E1', '1206', 25,  100, { kemet: 47000,  avx: 47000,  vishay: 22000 });
  regRange('32535', 'E1', '1206', 50,  100, { kemet: 33000,  avx: 22000,  vishay: 15000 });
  regRange('32535', 'E1', '1206', 100, 100, { kemet: 15000,  avx: 15000,  vishay: 6800 });
  regRange('32535', 'E1', '1206', 200, 100, { avx: 6800,    kemet: 4700 });
  regRange('32535', 'E1', '1210', 25,  470, { kemet: 100000, avx: 100000, vishay: 47000 });
  regRange('32535', 'E1', '1210', 50,  470, { kemet: 68000,  avx: 47000,  vishay: 33000 });
  regRange('32535', 'E1', '1210', 100, 470, { kemet: 33000,  avx: 33000,  vishay: 15000 });
  regRange('32535', 'E1', '1210', 200, 470, { avx: 15000,   kemet: 10000 });
  regRange('32535', 'E1', '1812', 50,  1000,{ kemet: 150000, avx: 100000 });
  regRange('32535', 'E1', '1812', 100, 1000,{ kemet: 68000,  avx: 68000 });
  regRange('32535', 'E1', '1812', 200, 1000,{ avx: 33000,   kemet: 22000 });
  regRange('32535', 'E1', '2220', 50,  2200,{ kemet: 180000, avx: 150000 });
  regRange('32535', 'E1', '2220', 100, 2200,{ kemet: 100000, avx: 100000 });
  regRange('32535', 'E1', '2220', 200, 2200,{ avx: 47000,   kemet: 33000 });

  // --- MIL-PRF-32535 (BME High-CV MLCC): X7R (E2) ---
  regRange('32535', 'E2', '0402', 10,  100,   { kemet: 220000,   avx: 150000,   vishay: 100000 });
  regRange('32535', 'E2', '0402', 16,  100,   { kemet: 150000,   avx: 100000,   vishay: 100000 });
  regRange('32535', 'E2', '0402', 25,  100,   { kemet: 100000,   avx: 100000,   vishay: 47000 });
  regRange('32535', 'E2', '0402', 50,  100,   { kemet: 47000,    avx: 33000,    vishay: 22000 });
  regRange('32535', 'E2', '0402', 100, 100,   { kemet: 10000,    avx: 10000 });

  regRange('32535', 'E2', '0603', 10,  220,   { kemet: 1000000,  avx: 1000000,  vishay: 470000 });
  regRange('32535', 'E2', '0603', 16,  220,   { kemet: 1000000,  avx: 680000,   vishay: 470000 });
  regRange('32535', 'E2', '0603', 25,  220,   { kemet: 470000,   avx: 470000,   vishay: 220000 });
  regRange('32535', 'E2', '0603', 50,  220,   { kemet: 220000,   avx: 150000,   vishay: 100000 });
  regRange('32535', 'E2', '0603', 100, 220,   { kemet: 100000,   avx: 100000,   vishay: 47000 });
  regRange('32535', 'E2', '0603', 200, 220,   { avx: 15000,     kemet: 10000 });

  regRange('32535', 'E2', '0805', 10,  470,   { kemet: 4700000,  avx: 3300000,  vishay: 1500000 });
  regRange('32535', 'E2', '0805', 16,  470,   { kemet: 2200000,  avx: 2200000,  vishay: 1000000 });
  regRange('32535', 'E2', '0805', 25,  470,   { kemet: 1500000,  avx: 1000000,  vishay: 680000 });
  regRange('32535', 'E2', '0805', 50,  470,   { kemet: 470000,   avx: 470000,   vishay: 220000 });
  regRange('32535', 'E2', '0805', 100, 470,   { kemet: 220000,   avx: 220000,   vishay: 100000 });
  regRange('32535', 'E2', '0805', 200, 470,   { avx: 47000,     kemet: 33000 });

  regRange('32535', 'E2', '1206', 10,  1000,  { kemet: 10000000, avx: 6800000,  vishay: 3300000 });
  regRange('32535', 'E2', '1206', 16,  1000,  { kemet: 4700000,  avx: 4700000,  vishay: 2200000 });
  regRange('32535', 'E2', '1206', 25,  1000,  { kemet: 3300000,  avx: 2200000,  vishay: 1500000 });
  regRange('32535', 'E2', '1206', 50,  1000,  { kemet: 1000000,  avx: 1000000,  vishay: 470000 });
  regRange('32535', 'E2', '1206', 100, 1000,  { kemet: 470000,   avx: 470000,   vishay: 220000 });
  regRange('32535', 'E2', '1206', 200, 1000,  { avx: 150000,    kemet: 100000 });

  regRange('32535', 'E2', '1210', 10,  4700,  { kemet: 15000000, avx: 10000000, vishay: 6800000 });
  regRange('32535', 'E2', '1210', 16,  4700,  { kemet: 10000000, avx: 6800000,  vishay: 4700000 });
  regRange('32535', 'E2', '1210', 25,  4700,  { kemet: 4700000,  avx: 4700000,  vishay: 2200000 });
  regRange('32535', 'E2', '1210', 50,  4700,  { kemet: 2200000,  avx: 1500000,  vishay: 1000000 });
  regRange('32535', 'E2', '1210', 100, 4700,  { kemet: 1000000,  avx: 1000000,  vishay: 470000 });
  regRange('32535', 'E2', '1210', 200, 4700,  { avx: 330000,    kemet: 220000 });

  regRange('32535', 'E2', '1812', 16,  10000, { kemet: 15000000, avx: 10000000 });
  regRange('32535', 'E2', '1812', 25,  10000, { kemet: 10000000, avx: 10000000, vishay: 4700000 });
  regRange('32535', 'E2', '1812', 50,  10000, { kemet: 4700000,  avx: 3300000,  vishay: 2200000 });
  regRange('32535', 'E2', '1812', 100, 10000, { kemet: 2200000,  avx: 2200000,  vishay: 1000000 });
  regRange('32535', 'E2', '1812', 200, 10000, { avx: 470000,    kemet: 330000 });

  regRange('32535', 'E2', '2220', 10,  47000, { kemet: 22000000, avx: 22000000 });
  regRange('32535', 'E2', '2220', 16,  47000, { kemet: 22000000, avx: 15000000 });
  regRange('32535', 'E2', '2220', 25,  47000, { kemet: 22000000, avx: 15000000, vishay: 10000000 });
  regRange('32535', 'E2', '2220', 50,  47000, { kemet: 10000000, avx: 6800000,  vishay: 4700000 });
  regRange('32535', 'E2', '2220', 100, 47000, { kemet: 4700000,  avx: 4700000,  vishay: 2200000 });
  regRange('32535', 'E2', '2220', 200, 47000, { avx: 1000000,   kemet: 680000 });

  // --- MIL-PRF-55365 (Solid Tantalum CWR29 / CWR11): Case A=1206, B=1210, C=1812, D/H=2220 ---
  regRange('55365', 'TA', '1206', 10,  1000000, { avx: 10000000,  vishay: 10000000,  kemet: 6800000 });
  regRange('55365', 'TA', '1206', 16,  680000,  { avx: 4700000,   vishay: 4700000,   kemet: 3300000 });
  regRange('55365', 'TA', '1206', 25,  330000,  { avx: 2200000,   vishay: 2200000,   kemet: 1500000 });
  regRange('55365', 'TA', '1206', 50,  100000,  { avx: 470000,    vishay: 470000,    kemet: 330000 });

  regRange('55365', 'TA', '1210', 10,  2200000, { avx: 22000000,  vishay: 22000000,  kemet: 15000000 });
  regRange('55365', 'TA', '1210', 16,  1500000, { avx: 15000000,  vishay: 15000000,  kemet: 10000000 });
  regRange('55365', 'TA', '1210', 25,  680000,  { avx: 6800000,   vishay: 6800000,   kemet: 4700000 });
  regRange('55365', 'TA', '1210', 50,  220000,  { avx: 1500000,   vishay: 1500000,   kemet: 1000000 });

  regRange('55365', 'TA', '1812', 10,  6800000, { avx: 68000000,  vishay: 68000000,  kemet: 47000000 });
  regRange('55365', 'TA', '1812', 16,  4700000, { avx: 47000000,  vishay: 47000000,  kemet: 33000000 });
  regRange('55365', 'TA', '1812', 25,  2200000, { avx: 22000000,  vishay: 22000000,  kemet: 15000000 });
  regRange('55365', 'TA', '1812', 50,  470000,  { avx: 4700000,   vishay: 4700000,   kemet: 3300000 });

  regRange('55365', 'TA', '2220', 10,  22000000,{ avx: 220000000, vishay: 220000000, kemet: 150000000 });
  regRange('55365', 'TA', '2220', 16,  15000000,{ avx: 100000000, vishay: 100000000, kemet: 68000000 });
  regRange('55365', 'TA', '2220', 25,  6800000, { avx: 47000000,  vishay: 47000000,  kemet: 33000000 });
  regRange('55365', 'TA', '2220', 50,  1500000, { avx: 15000000,  vishay: 15000000,  kemet: 10000000 });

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

  function getCellAvailability(caseId, voltage, pf, filters) {
    var f = filters || {};
    var activeSpecs = f.specs || { '32535': true, '55681': true, '55365': true };
    var activeVendors = f.vendors || { kemet: true, avx: true, vishay: true };
    var dielFilter = f.dielectric || 'all';
    var sourceFilter = f.source || 'all';
    var results = [];

    ['32535', '55681', '55365'].forEach(function (specId) {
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
          if (bounds && pf >= bounds[0] && pf <= bounds[1]) {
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

  function buildMilSpecPin(cfg) {
    var specId = (cfg && cfg.specId) || '32535';
    var caseId = (cfg && cfg.caseId) || '0805';
    var caseObj = CAP_CASE_COLUMNS.filter(function (c) { return c.id === caseId; })[0] || CAP_CASE_COLUMNS[2];
    var pf = Number((cfg && cfg.pf) || 100000);
    var capCode = toEiaCapCode(pf);
    var tol = (cfg && cfg.tolerance) || 'K';
    var pkg = (cfg && cfg.packaging) || '';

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
        specLabel: 'MIL-PRF-55681 PME Ceramic (' + cdrStyle + ')',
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
      var cwrCase = caseObj.cwr || 'A';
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
    var term32535 = (cfg && cfg.termination) || 'Z';
    var lvl32535 = (cfg && cfg.level) || 'T';
    var pin32535 = 'M32535' + slash + diel32535 + vCode32535 + capCode + tol + term32535 + lvl32535 + 'B' + (pkg ? pkg : '');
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
        { code: term32535, label: term32535 === 'Z' ? 'Flex Term' : 'Std Term', tone: 'neutral' },
        { code: lvl32535, label: lvl32535 === 'T' ? 'Space Level T' : 'Std Level M', tone: 'gold' },
        { code: 'B', label: 'BME', tone: 'neutral' }
      ].concat(pkg ? [{ code: pkg, label: 'Pack', tone: 'neutral' }] : [])
    };
  }

  function mapColVoltageForSpec(specId, voltage) {
    if (specId !== '55365') return voltage;
    if (voltage === 15) return 16;
    if (voltage === 20) return 25;
    if (voltage === 35) return 50;
    if (voltage === 4 || voltage === 6) return 10;
    return voltage;
  }

  function getVendorCrossRefs(cfg) {
    var specId = (cfg && cfg.specId) || '32535';
    var caseId = (cfg && cfg.caseId) || '0805';
    var diel = (cfg && cfg.dielectric) || (specId === '55681' ? 'BX' : specId === '55365' ? 'TA' : 'E2');
    var voltage = Number((cfg && cfg.voltage) || 50);
    var colVolt = mapColVoltageForSpec(specId, voltage);
    var pf = Number((cfg && cfg.pf) || 100000);
    var tol = (cfg && cfg.tolerance) || 'K';
    var level = (cfg && cfg.level) || (specId === '32535' ? 'T' : 'S');
    var term = (cfg && cfg.termination) || 'Z';
    var capCode = toEiaCapCode(pf);
    var caseObj = CAP_CASE_COLUMNS.filter(function (c) { return c.id === caseId; })[0] || CAP_CASE_COLUMNS[2];
    var pinObj = buildMilSpecPin(cfg);
    var vMap = VENDOR_RANGES[specId] && VENDOR_RANGES[specId][diel] && VENDOR_RANGES[specId][diel][caseId] && VENDOR_RANGES[specId][diel][caseId][colVolt];

    return VENDOR_ORDER.map(function (vKey) {
      var vMeta = CAP_VENDORS[vKey];
      var bounds = vMap && vMap[vKey];
      var qualified = Boolean(bounds && pf >= bounds[0] && pf <= bounds[1]);
      var series = specId === '32535' ? vMeta.series32535 : specId === '55681' ? vMeta.series55681 : vMeta.series55365;
      var vendorRef = '';
      var reason = '';

      if (qualified) {
        if (specId === '32535') {
          if (vKey === 'kemet') vendorRef = 'C' + caseId + (term === 'Z' ? 'X' : 'C') + capCode + tol + (voltage >= 100 ? '1' : voltage >= 50 ? '5' : voltage >= 25 ? '3' : '4') + (diel === 'E1' ? 'G' : 'R') + 'ACAUTO/' + pinObj.pin;
          else if (vKey === 'avx') vendorRef = caseId + (voltage >= 200 ? '2' : voltage >= 100 ? '1' : voltage >= 50 ? '5' : '3') + (diel === 'E1' ? 'A' : 'C') + capCode + tol + (term === 'Z' ? 'Z' : '4') + 'T2A (' + pinObj.pin + ')';
          else vendorRef = 'VJ' + caseId + (diel === 'E1' ? 'A' : 'Y') + capCode + tol + (term === 'Z' ? 'F' : 'X') + 'M (' + pinObj.pin + ')';
        } else if (specId === '55681') {
          vendorRef = pinObj.pin + ' (' + vMeta.code + '-QPL · ' + series + ')';
        } else {
          var cwrCase = caseObj.cwr || 'A';
          if (vKey === 'kemet') vendorRef = 'T429' + cwrCase + capCode + tol + String(voltage).padStart(3, '0') + level + term + '4251';
          else if (vKey === 'avx') vendorRef = 'TAZ' + cwrCase + capCode + tol + String(voltage).padStart(3, '0') + 'C' + level + 'SB0000';
          else vendorRef = pinObj.pin + '/HR (TANTAMOUNT™)';
        }
      } else {
        if (!vMap) {
          reason = 'Not QPL-offered in ' + caseId + ' at ' + voltage + 'V under ' + specId;
        } else if (!bounds) {
          reason = vMeta.name + ' does not list QPL coverage for ' + caseId + ' @ ' + voltage + 'V (' + diel + ')';
        } else if (pf > bounds[1]) {
          reason = 'Exceeds ' + vMeta.name + ' QPL max (' + formatPf(bounds[1]) + ') for ' + caseId + ' @ ' + voltage + 'V';
        } else {
          reason = 'Below ' + vMeta.name + ' QPL min (' + formatPf(bounds[0]) + ') for ' + caseId + ' @ ' + voltage + 'V';
        }
      }

      return {
        vendorId: vKey,
        code: vMeta.code,
        name: vMeta.name,
        cage: vMeta.cage,
        series: series,
        qualified: qualified,
        maxCapPf: bounds ? bounds[1] : 0,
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
      if (vMap[v] && vMap[v][1] > best) best = vMap[v][1];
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
    '2220': 2.80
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
    '2220': 2.80
  };

  function calcDcBiasRetention(specId, diel, caseId, ratedV, pf, vRatio) {
    var r = Math.max(0, Number(vRatio) || 0);
    if (diel === 'E1' || diel === 'BP' || specId === '55365' || diel === 'TA') {
      return 100;
    }
    if (specId === '55681' && diel === 'BX') {
      return Math.max(75, Math.min(100, Math.round(100 - 20 * Math.pow(Math.min(r, 1.25), 1.4))));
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
    if (diel === 'E2' || diel === 'BX') {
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
    if (specId === '32535' && (caseId === '1210' || caseId === '1812' || caseId === '2220') && c.termination && c.termination !== 'Z') {
      warnings.push('Flex-crack advisory: large BME case (' + caseId + ') should specify Flexible Termination (Code Z) unless PCB is vibration/flex isolated.');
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

  function findMatchingCapacitors(req) {
    var r = req || {};
    var minEffPf = Math.max(1, (Number(r.minEffUf) || 0.47) * 1e6);
    var railV = Math.max(0.5, Number(r.railV) || 12);
    var maxCaseId = r.maxCaseId || 'all';
    var tier = r.tier || 'space_l1';
    var multiSourceOnly = Boolean(r.multiSourceOnly);
    var allowTantalum = r.allowTantalum !== false;
    var requireC0g = Boolean(r.requireC0g);
    var maxCaseCol = CAP_CASE_COLUMNS.filter(function (c) { return c.id === maxCaseId; })[0];
    var maxVol = maxCaseCol ? maxCaseCol.volMm3 : Infinity;

    var bestByGroup = {};
    ['32535', '55681', '55365'].forEach(function (specId) {
      if (specId === '55365' && !allowTantalum) return;
      var specDef = CAP_SPECS[specId];
      specDef.dielectrics.forEach(function (dObj) {
        if (requireC0g && dObj.family !== 'C0G') return;
        CAP_CASE_COLUMNS.forEach(function (col) {
          if (col.volMm3 > maxVol) return;
          if (specId === '55681' && !col.cdr) return;
          if (specId === '55365' && !col.cwr) return;
          var key = specId + '_' + dObj.code + '_' + col.id;
          var volts = getAvailableVoltagesForSpec(specId, col.id);

          for (var vi = 0; vi < volts.length; vi++) {
            var v = volts[vi];
            var colV = mapColVoltageForSpec(specId, v);
            for (var pi = 0; pi < CAP_VALUES_PF.length; pi++) {
              var pf = CAP_VALUES_PF[pi];
              var av = getCellAvailability(col.id, colV, pf, {
                specs: (function () { var s = {}; s[specId] = true; return s; })(),
                vendors: { kemet: true, avx: true, vishay: true },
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
                termination: specId === '55365' ? 'H' : 'Z',
                level: specId === '32535' ? 'T' : (specId === '55365' ? (tier === 'space_l1' ? 'T' : 'C') : 'S'),
                cwrStyle: 'CWR29',
                surge: tier === 'space_l1' ? 'C' : 'B'
              };
              var metrics = computeOperatingMetrics(candidateCfg, { appliedV: railV, tempC: 85, tier: tier });
              if (metrics.deratingStatus === 'FAIL') continue;
              if (metrics.effectiveCapPf < minEffPf) continue;

              var prev = bestByGroup[key];
              var curScore = metrics.effectiveCapPf + (vendors.length < 2 ? 1e12 : 0);
              var prevScore = prev ? (prev.metrics.effectiveCapPf + (prev.vendors.length < 2 ? 1e12 : 0)) : Infinity;
              if (!prev || curScore < prevScore) {
                bestByGroup[key] = {
                  specId: specId,
                  specName: specDef.name,
                  caseId: col.id,
                  volMm3: col.volMm3,
                  dielectric: dObj.code,
                  voltage: v,
                  pf: pf,
                  vendors: vendors,
                  multiSource: vendors.length >= 2,
                  pin: buildMilSpecPin(candidateCfg).pin,
                  cfg: candidateCfg,
                  metrics: metrics
                };
              }
            }
          }
        });
      });
    });

    return Object.keys(bestByGroup).map(function (k) { return bestByGroup[k]; }).sort(function (a, b) {
      if (a.volMm3 !== b.volMm3) return a.volMm3 - b.volMm3;
      if (a.multiSource !== b.multiSource) return a.multiSource ? -1 : 1;
      return a.metrics.effectiveCapPf - b.metrics.effectiveCapPf;
    }).slice(0, 8);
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
          vendors: { kemet: true, avx: true, vishay: true }
        }).filter(function (a) { return a.dielectric === item.dielectric; });
        var vStr = av.length ? av[0].vendors.map(function (v) { return CAP_VENDORS[v].code; }).join('/') : '—';
        lines.push('| `' + ipin + '` | ' + item.specId + ' ' + item.dielectric + ' | ' + item.caseId + ' | ' + formatPf(im.nominalCapPf) + ' | ' + formatPf(im.effectiveCapPf) + ' | ' + im.deratingPct + '% (' + im.deratingStatus + ') | ' + im.esrMohm + ' mΩ / ' + im.srfMhz + ' MHz | ' + vStr + ' |');
      });
    }
    return lines.join('\n');
  }

  function computeDensityComparison(voltage, dielectricMode) {
    var v = Number(voltage) || 50;
    var d32535 = dielectricMode === 'C0G' ? 'E1' : 'E2';
    var d55681 = dielectricMode === 'C0G' ? 'BP' : 'BX';
    return CAP_CASE_COLUMNS.map(function (c) {
      var p55681 = maxCapAcrossVendors('55681', d55681, c.id, v);
      var p32535 = maxCapAcrossVendors('32535', d32535, c.id, v);
      var p55365 = maxCapAcrossVendors('55365', 'TA', c.id, v);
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
        densityLeader: 'KEMET (220 nF @ 10V, 47 nF @ 50V X7R)',
        voltageLeader: 'KEMET & KYOCERA AVX (100V X7R/C0G)',
        flexLowEsr: 'KEMET Flex & AVX Flexiterm®',
        note: '55681 & 55365 do not exist in 0402 — 32535 BME is the sole MIL-PRF QPL option.'
      },
      {
        caseId: '0603',
        aliases: 'M32535/03 (No CDR/CWR)',
        densityLeader: 'KEMET (1 µF @ 16V, 220 nF @ 50V X7R)',
        voltageLeader: 'KYOCERA AVX (200V X7R 15 nF)',
        flexLowEsr: 'KEMET Flex & AVX Flexiterm®',
        note: 'High-density miniature bypass; Vishay covers core 10–100V values up to 470 nF.'
      },
      {
        caseId: '0805',
        aliases: 'M32535/04 · CDR31 (No CWR)',
        densityLeader: 'KEMET (4.7 µF @ 10V, 470 nF @ 50V = 26× CDR31)',
        voltageLeader: 'KYOCERA AVX (200V X7R 47 nF)',
        flexLowEsr: '3-Vendor QPL on 55681 CDR31; Flex Z on 32535',
        note: '55681 CDR31 BX caps at 18 nF (50/100V) while 32535 X7R reaches 470 nF (50V) & 4.7 µF (10V).'
      },
      {
        caseId: '1206',
        aliases: 'M32535/05 · CDR32 · CWR Case A',
        densityLeader: '32535: KEMET (10 µF @ 10V, 1 µF @ 50V) · 55365: AVX/Vishay (10 µF @ 10V)',
        voltageLeader: 'KYOCERA AVX (200V X7R 150 nF)',
        flexLowEsr: 'AVX TAZ / Vishay CWR29 low-ESR Case A',
        note: 'First footprint where all 3 specs overlap: 32535 BME (1 µF @ 50V) matches 55365 CWR Case A (470 nF @ 50V) and beats CDR32 (39 nF) by 25.6×.'
      },
      {
        caseId: '1210',
        aliases: 'M32535/06 · CDR33 · CWR Case B',
        densityLeader: '32535: KEMET (15 µF @ 10V, 2.2 µF @ 50V) · 55365: AVX/Vishay (22 µF @ 10V)',
        voltageLeader: 'KYOCERA AVX (200V X7R 330 nF)',
        flexLowEsr: 'AVX Flexiterm® / TAZ Low-ESR Case B',
        note: '32535 X7R reaches 2.2 µF @ 50V (22× CDR33 100 nF) without tantalum surge-ignition risk.'
      },
      {
        caseId: '1812',
        aliases: 'M32535/07 · CDR34 · CWR Case C',
        densityLeader: '32535: KEMET (4.7 µF @ 50V = 26.1× CDR34) · 55365: AVX/Vishay (68 µF @ 10V)',
        voltageLeader: 'KYOCERA AVX (200V X7R 470 nF)',
        flexLowEsr: 'KEMET / AVX Flex Z critical for >1812 PCB flex survival',
        note: '55365 CWR Case C leads bulk energy storage at ≤25V (22–68 µF), while 32535 dominates ≥50V with ultra-low ESR.'
      },
      {
        caseId: '2220',
        aliases: 'M32535/08 · CDR35 · CWR Case D/H',
        densityLeader: '32535: KEMET/AVX (22 µF @ 10–25V, 10 µF @ 50V) · 55365: AVX/Vishay Case H (220 µF @ 10V)',
        voltageLeader: 'KYOCERA AVX (200V X7R 1 µF)',
        flexLowEsr: '32535 Flex Z mandatory in space/hi-rel 2220; CWR29 Case D/H for bulk hold-up',
        note: '2220 32535 X7R (10 µF @ 50V) gives 21.3× CDR35 (470 nF); 55365 Case D/H reaches 220 µF @ 10V for bulk rails (requires 50% derating + ≥0.15 Ω/V).'
      }
    ];
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportMatrixCsv(filters) {
    var rows = [['Capacitance', 'EIA Code', 'Case Size', 'Rated Voltage', 'MIL-PRF Spec', 'Dielectric', 'KEMET', 'KYOCERA AVX', 'Vishay', 'Sample MIL-Spec PIN'].map(csvCell).join(',')];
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
      specs: { '32535': true, '55681': true, '55365': true },
      vendors: { kemet: true, avx: true, vishay: true },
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
      termination: 'Z',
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
      railV: 12,
      maxCaseId: '1206',
      tier: 'space_l1',
      multiSourceOnly: false,
      allowTantalum: true,
      requireC0g: false
    },
    compareList: [],
    disparityVoltage: 50,
    disparityDiel: 'X7R',
    matrixView: 'byVoltage',
    selectedVoltage: 50,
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
      hint: 'Loads 1206 50V 1 µF M32535 Level T @ 28V Space L1',
      specs: { '32535': true, '55681': true, '55365': true },
      dielectric: 'all',
      matrixView: 'byVoltage',
      selectedVoltage: 50,
      capDecade: 'all',
      builder: { specId: '32535', caseId: '1206', dielectric: 'E2', voltage: 50, pf: 1000000, termination: 'Z', level: 'T' },
      operating: { appliedV: 28, tempC: 85, tier: 'space_l1' }
    },
    {
      id: 'fpga3v3',
      label: 'FPGA 3.3V High-CV Bypass',
      hint: 'Shows 0603/0805/1206 10V–16V X7R decoupling @ 3.3V',
      specs: { '32535': true, '55681': false, '55365': true },
      dielectric: 'X7R',
      matrixView: 'byVoltage',
      selectedVoltage: 10,
      capDecade: 'uf_low',
      builder: { specId: '32535', caseId: '0805', dielectric: 'E2', voltage: 10, pf: 4700000, termination: 'Z', level: 'T' },
      operating: { appliedV: 3.3, tempC: 85, tier: 'space_l1' }
    },
    {
      id: 'rfC0g',
      label: 'RF & Timing (C0G / BP)',
      hint: 'Zero DC-bias drift Class I dielectrics across 32535 E1 & 55681 BP',
      specs: { '32535': true, '55681': true, '55365': false },
      dielectric: 'C0G',
      matrixView: 'byVoltage',
      selectedVoltage: 50,
      capDecade: 'nf_low',
      builder: { specId: '32535', caseId: '0805', dielectric: 'E1', voltage: 50, pf: 10000, termination: 'U', level: 'T' },
      operating: { appliedV: 12, tempC: 85, tier: 'space_l1' }
    },
    {
      id: 'shrink55681',
      label: '55681 → 32535 Shrinkage',
      hint: 'Compares PME CDR vs BME MLCC 20×–26× CV jump at 50V',
      specs: { '32535': true, '55681': true, '55365': false },
      dielectric: 'X7R',
      matrixView: 'byVoltage',
      selectedVoltage: 50,
      capDecade: 'all',
      builder: { specId: '55681', caseId: '0805', dielectric: 'BX', voltage: 50, pf: 18000, termination: 'Z', level: 'S' },
      operating: { appliedV: 25, tempC: 85, tier: 'space_l1' }
    },
    {
      id: 'bulkTa',
      label: 'Bulk Hold-Up: 32535 vs 55365 Ta',
      hint: 'Compares µF/Bulk rails at 16V (15V Ta) with R_s surge rules',
      specs: { '32535': true, '55681': false, '55365': true },
      dielectric: 'all',
      matrixView: 'byVoltage',
      selectedVoltage: 16,
      capDecade: 'uf_high',
      builder: { specId: '55365', caseId: '1812', dielectric: 'TA', voltage: 15, pf: 47000000, termination: 'H', level: 'T', cwrStyle: 'CWR29', surge: 'C' },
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
    return col.voltages.slice();
  }

  function getAvailableCasesForSpec(specId) {
    if (specId === '55681') return CAP_CASE_COLUMNS.filter(function (c) { return Boolean(c.cdr); });
    if (specId === '55365') return CAP_CASE_COLUMNS.filter(function (c) { return Boolean(c.cwr); });
    return CAP_CASE_COLUMNS.slice();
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
      { value: '55365', label: 'MIL-PRF-55365 (Solid Ta CWR29 / CWR11)' }
    ], b.specId);

    populateSelect(caseSel, getAvailableCasesForSpec(b.specId).map(function (c) {
      var alias = b.specId === '55681' ? ' · ' + c.cdr : (b.specId === '55365' ? ' · ' + c.cwrLabel : ' · /' + c.slash32535);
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
        vendors: { kemet: true, avx: true, vishay: true },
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
    uiState.filters.specs = { '32535': sc.specs['32535'], '55681': sc.specs['55681'], '55365': sc.specs['55365'] };
    uiState.filters.vendors = { kemet: true, avx: true, vishay: true };
    uiState.filters.dielectric = sc.dielectric;
    uiState.filters.voltageBand = 'all';
    uiState.filters.caseId = 'all';
    uiState.filters.source = 'all';
    uiState.filters.query = '';
    uiState.matrixView = sc.matrixView;
    uiState.selectedVoltage = sc.selectedVoltage;
    uiState.capDecade = sc.capDecade;

    Object.keys(sc.builder).forEach(function (k) { uiState.builder[k] = sc.builder[k]; });
    uiState.operating.appliedV = sc.operating.appliedV;
    uiState.operating.tempC = sc.operating.tempC;
    uiState.operating.tier = sc.operating.tier;

    var dielSel = document.getElementById('capmFilterDiel');
    if (dielSel) dielSel.value = sc.dielectric;
    var voltBandSel = document.getElementById('capmFilterVoltBand');
    if (voltBandSel) voltBandSel.value = 'all';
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
      { specId: '32535', caseId: '1206', dielectric: 'E2', voltage: 50, pf: 1000000, tolerance: 'K', termination: 'Z', level: 'T', cwrStyle: 'CWR29', surge: 'B', packaging: '' },
      { specId: '55365', caseId: '1206', dielectric: 'TA', voltage: 35, pf: 470000, tolerance: 'K', termination: 'H', level: 'T', cwrStyle: 'CWR29', surge: 'C', packaging: '' }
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
        vendors: { kemet: true, avx: true, vishay: true }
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

  function renderFinderSection() {
    var out = document.getElementById('capmFinderResults');
    if (!out) return;
    out.textContent = '';

    var matches = findMatchingCapacitors(uiState.finder);
    if (!matches.length) {
      out.appendChild(el('p', 'precap-empty', 'No QPL capacitors satisfy this effective capacitance, rail voltage, and footprint constraint. Try increasing Max Case Size or loosening C0G/multi-source constraints.'));
      return;
    }

    matches.forEach(function (hit) {
      var card = el('article', 'capm-finder-card');
      var top = el('div', 'capm-finder-head');
      top.appendChild(el('span', 'capm-legend-pill capm-spec-' + hit.specId, hit.specId + ' ' + hit.dielectric));
      var vWrap = el('span', 'capm-chip-vendors');
      hit.vendors.forEach(function (vk) {
        vWrap.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code));
      });
      top.appendChild(vWrap);
      card.appendChild(top);

      card.appendChild(el('code', 'capm-finder-pin', hit.pin));
      card.appendChild(el('div', 'capm-finder-specs', hit.caseId + ' · ' + hit.voltage + 'V · Nom ' + formatPf(hit.pf)));
      card.appendChild(el('div', 'capm-finder-eff', 'C_eff @ ' + uiState.finder.railV + 'V: ' + formatPf(hit.metrics.effectiveCapPf) + ' (' + hit.metrics.dcBiasRetPct + '%, ' + hit.metrics.deratingStatus + ')'));

      var btns = el('div', 'capm-finder-actions');
      var loadBtn = el('button', 'saved-link-add capm-find-load-btn', 'Load in Builder');
      loadBtn.type = 'button';
      loadBtn.addEventListener('click', function () {
        Object.assign(uiState.builder, hit.cfg);
        uiState.operating.appliedV = uiState.finder.railV;
        uiState.operating.tier = uiState.finder.tier;
        renderBuilderSection();
        renderMatrixTable();
      });
      var cmpBtn = el('button', 'export-button capm-find-cmp-btn', '+ Compare');
      cmpBtn.type = 'button';
      cmpBtn.addEventListener('click', function () { pinCandidate(hit.cfg); });
      btns.appendChild(loadBtn);
      btns.appendChild(cmpBtn);
      card.appendChild(btns);
      out.appendChild(card);
    });
  }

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
      prefix = 'Quick Peek:';
    } else {
      targetCfg = uiState.builder;
      var av = getCellAvailability(targetCfg.caseId, mapColVoltageForSpec(targetCfg.specId, targetCfg.voltage), targetCfg.pf, {
        specs: (function () { var o = {}; o[targetCfg.specId] = true; return o; })(),
        vendors: { kemet: true, avx: true, vishay: true }
      }).filter(function (a) { return a.dielectric === targetCfg.dielectric; });
      vendors = av.length ? av[0].vendors : [];
      prefix = 'Selected Part:';
    }

    var pinObj = buildMilSpecPin(targetCfg);
    var m = computeOperatingMetrics(targetCfg, uiState.operating);
    peek.appendChild(el('strong', 'capm-peek-label', prefix));
    peek.appendChild(el('code', 'capm-peek-pin', pinObj.pin));
    peek.appendChild(el('span', 'capm-peek-meta', targetCfg.caseId + ' · ' + m.ratedV + 'V · Nom ' + formatPf(m.nominalCapPf) + ' → C_eff ' + formatPf(m.effectiveCapPf) + ' @ ' + m.appliedV + 'V (' + m.dcBiasRetPct + '%) · ESR ~' + m.esrMohm + ' mΩ'));
    var bdg = el('span', 'capm-op-badge ' + (m.deratingStatus === 'PASS' ? 'is-pass' : (m.deratingStatus === 'MARGINAL' ? 'is-marginal' : 'is-fail')), m.deratingPct + '% ' + m.deratingStatus);
    peek.appendChild(bdg);
    if (vendors && vendors.length) {
      var vSpan = el('span', 'capm-chip-vendors');
      vendors.forEach(function (vk) { vSpan.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code)); });
      peek.appendChild(vSpan);
    }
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
      { id: 'byVoltage', label: 'By Voltage (7 Cases · No H-Scroll)' },
      { id: 'byCase', label: 'By Case Size (All Volts · No H-Scroll)' },
      { id: 'fullGrid', label: 'Full AVX/KEMET Grid (All × All)' }
    ].forEach(function (vw) {
      var active = uiState.matrixView === vw.id;
      var btn = el('button', 'precap-stage-btn' + (active ? ' is-active' : ''), vw.label);
      btn.type = 'button';
      btn.setAttribute('data-capm-view', vw.id);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.addEventListener('click', function () {
        uiState.matrixView = vw.id;
        renderMatrixToolbar();
        renderMatrixTable();
      });
      viewGroup.appendChild(btn);
    });
    row1.appendChild(viewGroup);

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

    // Row 2: Contextual Quick Picker (Voltages or Case Sizes)
    if (uiState.matrixView === 'byVoltage') {
      var row2v = el('div', 'capm-toolbar-row');
      row2v.appendChild(el('span', 'capm-toolbar-lbl', 'Pick Voltage Rail:'));
      [
        { v: 10, lbl: '10V' },
        { v: 16, lbl: '16V* (15V Ta)' },
        { v: 25, lbl: '25V* (20V Ta)' },
        { v: 50, lbl: '50V* (35V Ta)' },
        { v: 100, lbl: '100V' },
        { v: 200, lbl: '200V' }
      ].forEach(function (vo) {
        var act = uiState.selectedVoltage === vo.v;
        var vb = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), vo.lbl);
        vb.type = 'button';
        vb.setAttribute('data-capm-pick-volt', String(vo.v));
        vb.setAttribute('aria-pressed', act ? 'true' : 'false');
        vb.addEventListener('click', function () {
          uiState.selectedVoltage = vo.v;
          renderMatrixToolbar();
          renderMatrixTable();
        });
        row2v.appendChild(vb);
      });
      tb.appendChild(row2v);
    } else if (uiState.matrixView === 'byCase') {
      var row2c = el('div', 'capm-toolbar-row');
      row2c.appendChild(el('span', 'capm-toolbar-lbl', 'Pick Case Size:'));
      CAP_CASE_COLUMNS.forEach(function (cc) {
        var act = uiState.selectedCaseView === cc.id;
        var lbl = cc.label + (cc.cdr ? ' (' + cc.cdr + ')' : '');
        var cb = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), lbl);
        cb.type = 'button';
        cb.setAttribute('data-capm-pick-case', cc.id);
        cb.setAttribute('aria-pressed', act ? 'true' : 'false');
        cb.addEventListener('click', function () {
          uiState.selectedCaseView = cc.id;
          renderMatrixToolbar();
          renderMatrixTable();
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
      { id: 'pf', label: 'pF (1–680 pF)' },
      { id: 'nf_low', label: 'nF (1–68 nF)' },
      { id: 'nf_high', label: 'Sub-µF (100–680 nF)' },
      { id: 'uf_low', label: 'µF (1–15 µF)' },
      { id: 'uf_high', label: 'Bulk (22–220 µF)' }
    ].forEach(function (dec) {
      var act = uiState.capDecade === dec.id;
      var db = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), dec.label);
      db.type = 'button';
      db.setAttribute('data-capm-decade', dec.id);
      db.setAttribute('aria-pressed', act ? 'true' : 'false');
      db.addEventListener('click', function () {
        uiState.capDecade = dec.id;
        renderMatrixToolbar();
        renderMatrixTable();
      });
      row3.appendChild(db);
    });
    tb.appendChild(row3);
  }

  function renderMatrixTable() {
    var wrap = document.getElementById('capmMatrixWrap');
    if (!wrap) return;
    wrap.textContent = '';

    var f = uiState.filters;
    var q = String(f.query || '').trim().toLowerCase();
    var view = uiState.matrixView || 'byVoltage';
    var visibleCols;

    if (view === 'byVoltage') {
      visibleCols = CAP_CASE_COLUMNS.filter(function (c) {
        return (f.caseId === 'all' || c.id === f.caseId) && c.voltages.indexOf(uiState.selectedVoltage) !== -1;
      }).map(function (c) {
        return { col: c, voltages: [uiState.selectedVoltage] };
      });
    } else if (view === 'byCase') {
      var targetCaseId = f.caseId !== 'all' ? f.caseId : uiState.selectedCaseView;
      visibleCols = CAP_CASE_COLUMNS.filter(function (c) {
        return c.id === targetCaseId;
      }).map(function (c) {
        return {
          col: c,
          voltages: c.voltages.filter(function (v) { return voltageMatchesBand(v, f.voltageBand); })
        };
      }).filter(function (item) { return item.voltages.length > 0; });
    } else {
      visibleCols = CAP_CASE_COLUMNS.filter(function (c) {
        return f.caseId === 'all' || c.id === f.caseId;
      }).map(function (c) {
        return {
          col: c,
          voltages: c.voltages.filter(function (v) { return voltageMatchesBand(v, f.voltageBand); })
        };
      }).filter(function (item) { return item.voltages.length > 0; });
    }

    var visibleRows = CAP_VALUES_PF.map(function (pf) {
      if (!matchesCapDecade(pf, uiState.capDecade)) return null;
      var capStr = formatPf(pf);
      var codeStr = toEiaCapCode(pf);
      if (q && capStr.toLowerCase().indexOf(q) === -1 && codeStr.toLowerCase().indexOf(q) === -1) {
        return null;
      }
      var hasAny = false;
      var cells = {};
      visibleCols.forEach(function (vc) {
        vc.voltages.forEach(function (v) {
          var avail = getCellAvailability(vc.col.id, v, pf, f);
          if (avail.length) hasAny = true;
          cells[vc.col.id + '_' + v] = avail;
        });
      });
      return hasAny ? { pf: pf, capStr: capStr, codeStr: codeStr, cells: cells } : null;
    }).filter(Boolean);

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

    var activeSpecCount = Object.keys(f.specs).filter(function (k) { return f.specs[k]; }).length;
    var kpiCells = document.getElementById('capmKpiCells');
    var kpiMulti = document.getElementById('capmKpiMulti');
    var kpiSole = document.getElementById('capmKpiSole');
    var kpiSpecs = document.getElementById('capmKpiSpecs');
    if (kpiCells) kpiCells.textContent = String(totalCells);
    if (kpiMulti) kpiMulti.textContent = String(multiSourceCells);
    if (kpiSole) kpiSole.textContent = String(soleSourceCells);
    if (kpiSpecs) kpiSpecs.textContent = activeSpecCount + ' / 3';

    if (!visibleRows.length || !visibleCols.length) {
      wrap.appendChild(el('p', 'precap-empty', 'No capacitor configurations match the current MIL-PRF spec, vendor, dielectric, decade, or voltage filters.'));
      return;
    }

    // Track highest visible capacitance per (colId, volt, specId, dielectric) for Max-CV Staircase highlighting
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

    if (view === 'byVoltage') {
      var trSingleV = document.createElement('tr');
      trSingleV.appendChild(el('th', 'capm-sticky-col capm-th-cap', 'Capacitance'));
      trSingleV.appendChild(el('th', 'capm-sticky-code capm-th-code', 'EIA'));
      visibleCols.forEach(function (vc) {
        var c = vc.col;
        var th = document.createElement('th');
        th.className = 'capm-th-case';
        th.appendChild(el('div', 'capm-th-case-title', c.label + ' @ ' + uiState.selectedVoltage + 'V'));
        var sub = ['/' + c.slash32535];
        if (c.cdr) sub.push(c.cdr);
        if (c.cwr) sub.push('CWR ' + c.cwr);
        th.appendChild(el('div', 'capm-th-case-sub', sub.join(' · ')));
        trSingleV.appendChild(th);
      });
      thead.appendChild(trSingleV);
    } else if (view === 'byCase') {
      var vcSingle = visibleCols[0];
      var trSingleC = document.createElement('tr');
      trSingleC.appendChild(el('th', 'capm-sticky-col capm-th-cap', 'Capacitance'));
      trSingleC.appendChild(el('th', 'capm-sticky-code capm-th-code', 'EIA'));
      vcSingle.voltages.forEach(function (v) {
        var vLbl = vcSingle.col.label + ' · ' + v + 'V' + (f.specs['55365'] && (v === 16 || v === 25 || v === 50) ? '*' : '');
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

      visibleCols.forEach(function (vc) {
        var c = vc.col;
        var th = document.createElement('th');
        th.colSpan = vc.voltages.length;
        th.className = 'capm-th-case';
        th.appendChild(el('div', 'capm-th-case-title', c.label + ' (' + c.mm + ')'));
        var subParts = ['M32535/' + c.slash32535];
        if (c.cdr) subParts.push(c.cdr);
        if (c.cwr) subParts.push('CWR ' + c.cwrLabel);
        th.appendChild(el('div', 'capm-th-case-sub', subParts.join(' · ')));
        trTop.appendChild(th);
      });
      thead.appendChild(trTop);

      var trVolt = document.createElement('tr');
      visibleCols.forEach(function (vc) {
        vc.voltages.forEach(function (v) {
          var vLbl = v + 'V' + (f.specs['55365'] && (v === 16 || v === 25 || v === 50) ? '*' : '');
          var thV = el('th', 'capm-th-volt', vLbl);
          if (f.specs['55365'] && (v === 16 || v === 25 || v === 50)) {
            thV.title = v === 16 ? '16V (15V for 55365 Ta)' : v === 25 ? '25V (20V/25V for 55365 Ta)' : '50V (35V/50V for 55365 Ta)';
          }
          trVolt.appendChild(thV);
        });
      });
      thead.appendChild(trVolt);
    }
    table.appendChild(thead);

    var tbody = document.createElement('tbody');
    visibleRows.forEach(function (row) {
      var tr = document.createElement('tr');
      var tdCap = el('td', 'capm-sticky-col capm-td-cap', row.capStr);
      var tdCode = el('td', 'capm-sticky-code capm-td-code', row.codeStr);
      tr.appendChild(tdCap);
      tr.appendChild(tdCode);

      visibleCols.forEach(function (vc) {
        vc.voltages.forEach(function (v) {
          var td = document.createElement('td');
          td.className = 'capm-td-cell';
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
                ? (item.specId.slice(-2) + ' ' + item.dielectric)
                : (item.specId + ' ' + item.dielectric);
              var topLine = el('span', 'capm-chip-spec', chipText);
              var vDots = el('span', 'capm-chip-vendors');
              item.vendors.forEach(function (vk) {
                var vcCode = CAP_VENDORS[vk].code;
                vDots.appendChild(el('span', 'capm-v-badge capm-v-' + vk, vcCode));
              });
              btn.appendChild(topLine);
              btn.appendChild(vDots);
              btn.addEventListener('click', function () {
                uiState.builder.specId = item.specId;
                uiState.builder.caseId = vc.col.id;
                uiState.builder.voltage = v;
                uiState.builder.pf = row.pf;
                uiState.builder.dielectric = item.dielectric;
                renderBuilderSection();
                renderMatrixTable();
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
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroll.appendChild(table);
    wrap.appendChild(scroll);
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
      ['Max CV Density (50V)', 'Lowest: CDR31 (0805) 18 nF, CDR32 (1206) 39 nF, CDR35 (2220) 470 nF.', '20×–26× higher than 55681: 0805 470 nF, 1206 1 µF, 2220 10 µF (22 µF @ 25V).', 'Highest bulk CV at ≤25V (Case D/H up to 220 µF @ 10V), but drops fast at ≥35–50V.'],
      ['Case Size Coverage', '0805 (CDR31) through 2225 (CDR35/06). No 0402 or 0603.', 'Full 0402 (/02) through 2220 (/08). Enables modern dense FPGA/ASIC decoupling.', 'Larger footprints only: Case A (1206), B (1210), C (1812), D/H (2220).'],
      ['DC-Bias Cap Loss', 'BX controls VTC (+15/−25% @ rated V); BP has ~0% DC-bias loss.', 'E2 (X7R) can lose 35–65% capacitance near rated DC voltage due to thin BME layers; E1 (C0G) has 0% loss.', 'Zero DC-bias capacitance loss across rated voltage!'],
      ['EEE-INST-002 Derating', '50% voltage derating (Level 1 Space); low-voltage humidity (LVH) legacy checks.', '50%–60% voltage derating (Level 1 Space); verify effective C(V_dc) at operating bias.', '50% voltage derating + mandatory ≥0.15 Ω/V (0.3–1.0 Ω/V pref) series impedance against surge ignition.'],
      ['Board Flex Cracking', 'Rigid Pd/Ag + SnPb; prone to 45° flex cracks on ≥1206 without careful PCB layout.', 'Supports flexible conductive-epoxy termination (Code Z / Flexiterm®) absorbing ≥3–5 mm PCB bend.', 'Compliant molded epoxy + lead frame handles PCB flex well, but MnO₂ is surge/reverse-bias sensitive.'],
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
        pros: '20×–26× smaller/denser than 55681; 0402/0603 footprints; Flex-Term (Z) mitigates board flex cracks; Level T includes 100% ultrasonic SAM & lot DPA.',
        cons: 'X7R (E2) loses capacitance under DC bias (always check C @ V_dc); non-benign short failure mode.'
      },
      {
        title: 'When to Pick MIL-PRF-55681 (PME CDR)',
        badge: 'capm-spec-55681',
        pros: 'Decades of flight heritage; BX guarantees +15/−25% VTC under rated bias; 3-vendor QPL parity across CDR31–CDR35.',
        cons: 'Very low CV ceiling (CDR31 max 18 nF); no 0402/0603; no Level-T 100% SAM ultrasonic screening unless upscreened to MIL-PRF-123.'
      },
      {
        title: 'When to Pick MIL-PRF-55365 (Solid Ta CWR)',
        badge: 'capm-spec-55365',
        pros: 'Unmatched bulk capacitance at ≤25V (up to 220 µF in Case H); zero DC-bias capacitance drop; no piezoelectric microphonics.',
        cons: 'Polarized; risk of MnO₂ thermal ignition without ≥0.15 Ω/V series resistance & Surge Option B/C; higher ESR above 100 kHz.'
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

  function renderAll() {
    renderScenarioBar();
    renderFilterDock();
    renderFinderSection();
    renderBuilderSection();
    renderCompareTray();
    renderMatrixToolbar();
    renderMatrixTable();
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
    if (capSearch) capSearch.addEventListener('input', function () { uiState.filters.query = capSearch.value; renderMatrixTable(); });

    var resetBtn = document.getElementById('capmResetFiltersBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        uiState.activeScenario = '';
        uiState.filters = {
          specs: { '32535': true, '55681': true, '55365': true },
          vendors: { kemet: true, avx: true, vishay: true },
          dielectric: 'all', voltageBand: 'all', caseId: 'all', source: 'all', query: ''
        };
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
      if (ev.key === 'Escape' && uiState.isFullscreen) {
        toggleFullscreen(false);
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
    bindFinderControl('capmFindRailV', 'input', function (n) { uiState.finder.railV = Math.max(0.5, Number(n.value) || 1); });
    bindFinderControl('capmFindMaxCase', 'change', function (n) { uiState.finder.maxCaseId = n.value || 'all'; });
    bindFinderControl('capmFindTier', 'change', function (n) { uiState.finder.tier = n.value || 'space_l1'; });
    bindFinderControl('capmFindMulti', 'change', function (n) { uiState.finder.multiSourceOnly = Boolean(n.checked); });
    bindFinderControl('capmFindAllowTa', 'change', function (n) { uiState.finder.allowTantalum = Boolean(n.checked); });
    bindFinderControl('capmFindC0g', 'change', function (n) { uiState.finder.requireC0g = Boolean(n.checked); });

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
    CAP_VALUES_PF: CAP_VALUES_PF,
    VENDOR_RANGES: VENDOR_RANGES,
    formatPf: formatPf,
    toEiaCapCode: toEiaCapCode,
    getCellAvailability: getCellAvailability,
    buildMilSpecPin: buildMilSpecPin,
    getVendorCrossRefs: getVendorCrossRefs,
    computeDensityComparison: computeDensityComparison,
    getVendorLeadershipSummary: getVendorLeadershipSummary,
    computeOperatingMetrics: computeOperatingMetrics,
    findMatchingCapacitors: findMatchingCapacitors,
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
