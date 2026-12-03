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
    '123': {
      id: '123',
      name: 'MIL-PRF-123',
      shortLabel: '123 PME Space',
      technology: 'High-Rel Space Precious Metal Electrode (PME) Ceramic (CKS51–CKS56)',
      badgeClass: 'capm-spec-123',
      dielectrics: [
        { code: 'BP', label: 'BP (C0G · ±30 ppm/°C)', short: 'BP (C0G)', family: 'C0G' },
        { code: 'BX', label: 'BX (±15% 0V, +15/−25% @ Vr)', short: 'BX (X7R PME)', family: 'X7R' }
      ],
      voltCodes: { 50: 'B', 100: 'C' },
      tolerances: [
        { code: 'F', label: 'F (±1% · BP Only)' },
        { code: 'G', label: 'G (±2% · BP Only)' },
        { code: 'J', label: 'J (±5%)' },
        { code: 'K', label: 'K (±10%)' },
        { code: 'M', label: 'M (±20% · BX)' }
      ],
      terminations: [
        { code: 'Z', label: 'Z — Base Metal + Barrier + SnPb Plated' },
        { code: 'S', label: 'S — Solder Coated (SnPb ≥4% Pb)' },
        { code: 'W', label: 'W — Barrier + SnPb Coated' },
        { code: 'M', label: 'M — Palladium-Silver Alloy (Pd/Ag)' }
      ],
      levels: [
        { code: 'S', label: 'S — MIL-PRF-123 Space Grade (100% CSAM, Thermal Shock, Burn-In, DPA)' }
      ]
    },
    '32700': {
      id: '32700',
      name: 'MIL-PRF-32700',
      shortLabel: '32700 Poly Ta',
      technology: 'Conductive Polymer Tantalum Space Chip (Low-ESR, Benign Failure)',
      badgeClass: 'capm-spec-32700',
      dielectrics: [
        { code: 'TP', label: 'TP (Conductive Polymer Tantalum)', short: 'TP (Poly Ta)', family: 'TA' }
      ],
      voltCodes: { 4: 'C', 6: 'D', 10: 'F', 15: 'H', 20: 'J', 25: 'K', 35: 'M', 50: 'N' },
      tolerances: [
        { code: 'K', label: 'K (±10%)' },
        { code: 'M', label: 'M (±20%)' }
      ],
      terminations: [
        { code: 'H', label: 'H — Sn/Pb Plated (Space / Non-Tin Whisker)' },
        { code: 'K', label: 'K — Solder Fused' },
        { code: 'B', label: 'B — Gold Plated (Epoxy / Hi-Rel)' }
      ],
      levels: [
        { code: 'T', label: 'T — Space Level T (50% Derating, Weibull + 100% Surge & Burn-In)' },
        { code: 'M', label: 'M — Military High-Rel Level M' }
      ],
      surges: [
        { code: 'A', label: 'A — 10 Cycles @ +25 °C' },
        { code: 'B', label: 'B — 10 Cycles @ −55 °C & +85 °C' },
        { code: 'C', label: 'C — 10 Cycles @ −55 °C & +85 °C (Pre-Burn-In)' }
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

  var SPEC_ORDER = ['32535', '123', '55681', 'S311P829', '55365', '32700'];

  var CAP_VENDORS = {
    kemet: {
      id: 'kemet',
      code: 'K',
      name: 'KEMET (YAGEO)',
      cage: '31433',
      series32535: 'C1096 (X7R 4–100V) / C1095 (C0G/BP 4–200V)',
      series123: 'CKS Series (MIL-PRF-123 Space PME)',
      series55681: 'CDR Series (PME)',
      series55365: 'T429 (CWR29) / T492 (CWR11)',
      series32700: 'T548 / T549 Space Polymer (MIL-PRF-32700)',
      strength: 'Broadest 32535 C0G/BP coverage (0402–2220 up to 180 nF & 200V), MIL-PRF-123 space PME, + MIL-PRF-32700 polymer Ta.'
    },
    avx: {
      id: 'avx',
      code: 'A',
      name: 'KYOCERA AVX',
      cage: '04222',
      series32535: 'TDS-ESA-0001 (X7R 16–100V) / TDS-ESA-0007 (NP0)',
      series123: 'CKS Series (MIL-PRF-123 Space PME)',
      series55681: 'CDR Series (PME)',
      series55365: 'TAZ (CWR29) / TBJ (CWR11)',
      series32700: 'TCQ / TCN High-Rel Space Polymer (MIL-PRF-32700)',
      strength: 'Highest 32535 X7R QPL CV density at 16–100V (2220 up to 22 µF @ 16/25V), MIL-PRF-123 space PME, & MIL-PRF-32700 polymer Ta.'
    },
    vishay: {
      id: 'vishay',
      code: 'V',
      name: 'Vishay (Vitramon / Sprague)',
      cage: '95275 / 56289',
      series32535: 'Not QPL-listed on MIL-PRF-32535 (PME & Ta only)',
      series123: 'VJ-123 Series (MIL-PRF-123 Space PME)',
      series55681: 'VJ-CDR Series (Vitramon PME)',
      series55365: 'TANTAMOUNT™ CWR06 / CWR11 / CWR16 / CWR26 (Not QPL on CWR29 /11)',
      series32700: 'Not QPL-listed on MIL-PRF-32700 (MnO₂ CWR Ta QPL)',
      seriesS311P829: 'Not QPLD-listed on NASA S-311-P-829',
      strength: 'Core DLA QPL leader on MIL-PRF-123 space ceramic (CKS51–56), MIL-PRF-55681 PME ceramic (CDR31–CDR35), and TANTAMOUNT™ Ta.'
    },
    presidio: {
      id: 'presidio',
      code: 'P',
      name: 'Presidio Components',
      cage: '60212',
      series32535: 'QPL-listed on 32535 / MIL-PRF-123 PME',
      series123: 'SR-123 (MIL-PRF-123 QPL Space PME)',
      series55681: 'QPL PME CDR / MIL-PRF-123',
      series55365: 'Ceramic only (N/A on MIL-PRF-55365 Ta)',
      series32700: 'Ceramic only (N/A on MIL-PRF-32700 Polymer Ta)',
      seriesS311P829: 'SR Series (NASA GSFC S-311-P-829 Rev K QPLD · PME)',
      strength: 'MIL-PRF-123 QPL & NASA GSFC S-311-P-829 Rev K QPLD extended-range PME space MLCC leader (100% CSAM).'
    }
  };

  var VENDOR_ORDER = ['kemet', 'avx', 'vishay', 'presidio'];

  var CAP_CASE_COLUMNS = [
    { id: '0402', label: '0402', family: 'mlcc', mm: '1.0 × 0.5 × 0.5 mm', volMm3: 0.25, slash32535: '02', s311Code: 'A', cks: null, slash123: null, cdr: null, cwr: null, cwrEquivCases: [], cwrLabel: '—', voltages: [4, 6.3, 10, 16, 25, 50, 100] },
    { id: '0603', label: '0603', family: 'mlcc', mm: '1.6 × 0.8 × 0.8 mm', volMm3: 1.02, slash32535: '03', s311Code: 'D', cks: null, slash123: null, cdr: null, cwr: null, cwrEquivCases: [], cwrLabel: '—', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '0805', label: '0805', family: 'mlcc', mm: '2.0 × 1.25 × 1.25 mm', volMm3: 3.13, slash32535: '04', s311Code: 'E', cks: 'CKS51', slash123: '10', cdr: 'CDR31', cwr: null, cwrEquivCases: ['CWR-A'], cwrLabel: 'CWR29 A', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '1206', label: '1206', family: 'mlcc', mm: '3.2 × 1.6 × 1.6 mm', volMm3: 8.19, slash32535: '05', s311Code: 'F', cks: 'CKS52', slash123: '11', cdr: 'CDR32', cwr: null, cwrEquivCases: ['CWR-B', 'CWR-C'], cwrLabel: 'CWR29 B/C', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '1210', label: '1210', family: 'mlcc', mm: '3.2 × 2.5 × 2.5 mm', volMm3: 20.0, slash32535: '06', s311Code: null, cks: 'CKS53', slash123: '12', cdr: 'CDR33', cwr: null, cwrEquivCases: ['CWR-D', 'CWR-E'], cwrLabel: 'CWR29 D/E', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '1812', label: '1812', family: 'mlcc', mm: '4.5 × 3.2 × 2.8 mm', volMm3: 40.3, slash32535: '07', s311Code: 'R', cks: 'CKS55', slash123: '21', cdr: 'CDR34', cwr: null, cwrEquivCases: ['CWR-F', 'CWR-G'], cwrLabel: 'CWR29 F/G', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
    { id: '2220', label: '2220', family: 'mlcc', mm: '5.7 × 5.0 × 2.8 mm', volMm3: 79.8, slash32535: '08', s311Code: null, cks: 'CKS56', slash123: '22', cdr: 'CDR35', cdrNote: 'CDR35 (1825)', cwr: null, cwrEquivCases: ['CWR-H', 'CWR-X'], cwrLabel: 'CWR29 H/X', voltages: [4, 6.3, 10, 16, 25, 50, 100, 200] },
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

  // --- MIL-PRF-123 High-Rel Space PME Ceramic (CKS51-CKS56, 100% CSAM / DPA / Burn-In) ---
  regRange('123', 'BP', '0805', 50,  1,    { kemet: 2200, avx: 2200, vishay: 2200, presidio: 2200 });
  regRange('123', 'BP', '0805', 100, 1,    { kemet: 1000, avx: 1000, vishay: 1000, presidio: 1000 });
  regRange('123', 'BP', '1206', 50,  10,   { kemet: 4700, avx: 4700, vishay: 4700, presidio: 4700 });
  regRange('123', 'BP', '1206', 100, 10,   { kemet: 2700, avx: 2700, vishay: 2700, presidio: 2700 });
  regRange('123', 'BP', '1210', 50,  100,  { kemet: 10000, avx: 10000, vishay: 10000, presidio: 10000 });
  regRange('123', 'BP', '1210', 100, 100,  { kemet: 5600, avx: 5600, vishay: 5600, presidio: 5600 });
  regRange('123', 'BP', '1812', 50,  1000, { kemet: 27000, avx: 27000, vishay: 27000, presidio: 27000 });
  regRange('123', 'BP', '1812', 100, 1000, { kemet: 15000, avx: 15000, vishay: 15000, presidio: 15000 });
  regRange('123', 'BP', '2220', 50,  4700, { kemet: 47000, avx: 47000, vishay: 47000, presidio: 47000 });
  regRange('123', 'BP', '2220', 100, 4700, { kemet: 27000, avx: 27000, vishay: 27000, presidio: 27000 });

  regRange('123', 'BX', '0805', 50,  470,    { kemet: 47000, avx: 47000, vishay: 47000, presidio: 47000 });
  regRange('123', 'BX', '0805', 100, 470,    { kemet: 18000, avx: 18000, vishay: 18000, presidio: 18000 });
  regRange('123', 'BX', '1206', 50,  1000,   { kemet: 100000, avx: 100000, vishay: 100000, presidio: 100000 });
  regRange('123', 'BX', '1206', 100, 1000,   { kemet: 39000, avx: 39000, vishay: 39000, presidio: 39000 });
  regRange('123', 'BX', '1210', 50,  4700,   { kemet: 220000, avx: 220000, vishay: 220000, presidio: 220000 });
  regRange('123', 'BX', '1210', 100, 4700,   { kemet: 100000, avx: 100000, vishay: 100000, presidio: 100000 });
  regRange('123', 'BX', '1812', 50,  22000,  { kemet: 470000, avx: 470000, vishay: 470000, presidio: 470000 });
  regRange('123', 'BX', '1812', 100, 22000,  { kemet: 180000, avx: 180000, vishay: 180000, presidio: 180000 });
  regRange('123', 'BX', '2220', 50,  100000, { kemet: 1000000, avx: 1000000, vishay: 1000000, presidio: 1000000 });
  regRange('123', 'BX', '2220', 100, 100000, { kemet: 390000, avx: 390000, vishay: 390000, presidio: 390000 });

  // --- MIL-PRF-32700 Space Conductive Polymer Tantalum (KEMET T548/T549 & KYOCERA AVX TCQ/TCN) ---
  function regPolyTa(caseId, voltage, kVals, aVals) {
    var entry = {};
    if (kVals && kVals.length) entry.kemet = { values: kVals };
    if (aVals && aVals.length) entry.avx = { values: aVals };
    regRange('32700', 'TP', caseId, voltage, 1e6, entry);
  }
  regPolyTa('CWR-D', 6,  [33e6, 47e6], [33e6, 47e6]);
  regPolyTa('CWR-D', 10, [15e6, 22e6], [15e6, 22e6]);
  regPolyTa('CWR-D', 15, [10e6, 15e6], [10e6, 15e6]);
  regPolyTa('CWR-D', 25, [4.7e6, 6.8e6], [4.7e6]);
  regPolyTa('CWR-D', 35, [3.3e6], [3.3e6]);
  regPolyTa('CWR-E', 10, [33e6, 47e6], [33e6, 47e6]);
  regPolyTa('CWR-E', 15, [15e6, 22e6], [15e6, 22e6]);
  regPolyTa('CWR-E', 25, [10e6], [10e6]);
  regPolyTa('CWR-E', 35, [4.7e6, 6.8e6], [4.7e6]);
  regPolyTa('CWR-F', 6,  [68e6, 100e6], [68e6, 100e6]);
  regPolyTa('CWR-F', 10, [47e6, 68e6], [47e6, 68e6]);
  regPolyTa('CWR-F', 15, [33e6, 47e6], [33e6]);
  regPolyTa('CWR-F', 25, [15e6, 22e6], [15e6, 22e6]);
  regPolyTa('CWR-F', 35, [10e6], [10e6]);
  regPolyTa('CWR-F', 50, [4.7e6], [4.7e6]);
  regPolyTa('CWR-G', 6,  [150e6, 220e6], [150e6]);
  regPolyTa('CWR-G', 10, [100e6, 150e6], [100e6]);
  regPolyTa('CWR-G', 15, [47e6, 68e6], [47e6, 68e6]);
  regPolyTa('CWR-G', 25, [22e6, 33e6], [22e6, 33e6]);
  regPolyTa('CWR-G', 35, [15e6], [15e6]);
  regPolyTa('CWR-G', 50, [6.8e6], []);
  regPolyTa('CWR-H', 4,  [330e6], [330e6]);
  regPolyTa('CWR-H', 6,  [220e6, 330e6], [220e6, 330e6]);
  regPolyTa('CWR-H', 10, [150e6, 220e6], [150e6, 220e6]);
  regPolyTa('CWR-H', 15, [100e6], [100e6]);
  regPolyTa('CWR-H', 25, [47e6], [47e6]);
  regPolyTa('CWR-H', 35, [22e6, 33e6], [22e6]);
  regPolyTa('CWR-H', 50, [10e6], [10e6]);
  regPolyTa('CWR-X', 10, [220e6, 330e6], [220e6]);
  regPolyTa('CWR-X', 15, [150e6], [150e6]);
  regPolyTa('CWR-X', 25, [68e6], [68e6]);
  regPolyTa('CWR-X', 35, [33e6, 47e6], [33e6]);
  regPolyTa('CWR-X', 50, [15e6], []);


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

  // Nominal per-unit component mass (mg) for aerospace flight hardware mass budgets
  var CASE_MASS_MG = {
    '0402': 1.5,
    '0603': 5.5,
    '0805': 17,
    '1206': 44,
    '1210': 105,
    '1812': 215,
    '2220': 420,
    'CWR-A': 18,
    'CWR-B': 32,
    'CWR-C': 48,
    'CWR-D': 68,
    'CWR-E': 95,
    'CWR-F': 175,
    'CWR-G': 260,
    'CWR-H': 370,
    'CWR-X': 480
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


  var api = {
    CAP_SPECS: CAP_SPECS,
    SPEC_ORDER: SPEC_ORDER,
    CAP_VENDORS: CAP_VENDORS,
    VENDOR_ORDER: VENDOR_ORDER,
    CAP_CASE_COLUMNS: CAP_CASE_COLUMNS,
    getOrderedCaseColumns: getOrderedCaseColumns,
    CAP_VALUES_PF: CAP_VALUES_PF,
    VENDOR_RANGES: VENDOR_RANGES,
    normalizeBound: normalizeBound,
    isPfInBounds: isPfInBounds,
    regRange: regRange,
    regCwr29: regCwr29,
    CASE_HEIGHT_MM: CASE_HEIGHT_MM,
    CASE_MASS_MG: CASE_MASS_MG,
    ESL_NH_MLCC: ESL_NH_MLCC,
    ESL_NH_TA: ESL_NH_TA,
    TRADE_FACTORS: TRADE_FACTORS,
    TRADE_PRESETS: TRADE_PRESETS,
    SAMPLE_CAP_BOM: SAMPLE_CAP_BOM
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.CapData = api;
})(typeof window !== 'undefined' ? window : globalThis);
