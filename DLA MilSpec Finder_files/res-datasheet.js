/*
 * DLA MilSpec Finder — MIL-PRF-55342 Chip Resistor QPL Matrix, Aerospace Trade Study & PIN Builder
 * Offline UMD-lite module; all DOM built safely via createElement / createElementNS.
 */
(function (root) {
  'use strict';

  var RES_VENDORS = {
    vishay: { id: 'vishay', code: 'VSH', name: 'Vishay Dale / Techno' },
    sota: { id: 'sota', code: 'SOT', name: 'State of the Art (SOTA)' },
    irc: { id: 'irc', code: 'IRC', name: 'TT Electronics / IRC' },
    mini: { id: 'mini', code: 'MSI', name: 'Mini-Systems (MSI)' },
    vpg: {
      id: 'vpg',
      code: 'VPG',
      name: 'Vishay Precision Group (VPG Foil)',
      datasheetUrl: 'https://vpgfoilresistors.com/product/1459/datasheet',
      legacyUrl: 'https://docs.ampnuts.ru/eevblog.docs/VPG/30313x.pdf'
    }
  };

  var RES_FAMILIES = [
    { id: '55342', name: 'MIL-PRF-55342', shortLabel: '55342 Film', badgeClass: 'capm-spec-32535' },
    { id: 'vpg_30313x', name: 'VPG 303133–303138 (Z-Foil Space)', shortLabel: 'VPG 30313x Z-Foil', badgeClass: 'resm-family-vpg' },
    { id: 'vpg_frsm', name: 'VPG FRSM / 303261–303266 (Z1-Foil Space)', shortLabel: 'VPG FRSM Z1-Foil', badgeClass: 'resm-family-vpg' }
  ];

  var RES_TCRS = [
    { code: 'E', ppm: 25, film: 'Thin Film', label: 'E (±25 ppm/°C · Thin Film)', short: 'E (±25 ppm)' },
    { code: 'H', ppm: 50, film: 'Thin Film', label: 'H (±50 ppm/°C · Thin Film)', short: 'H (±50 ppm)' },
    { code: 'K', ppm: 100, film: 'Thin / Thick', label: 'K (±100 ppm/°C · Thin/Thick)', short: 'K (±100 ppm)' },
    { code: 'M', ppm: 300, film: 'Thick Film', label: 'M (±300 ppm/°C · Thick Film)', short: 'M (±300 ppm)' },
    { code: 'Z', ppm: 0.2, film: 'Bulk Metal Foil', label: 'Z (±0.2 ppm/°C · VPG Bulk Metal® Foil)', short: 'Z (±0.2 ppm Foil)' }
  ];

  var RES_TERMS = [
    { code: 'B', label: 'B — Wraparound Ni Barrier + SnPb Solder' },
    { code: 'C', label: 'C — Pre-Tinned SnPb over Ni Barrier' },
    { code: 'T', label: 'T — Space-Level SnPb (100% Group A)' },
    { code: 'W', label: 'W — Wire-Bondable Gold (Au Hybrid)' },
    { code: 'U', label: 'U — Epoxy-Bondable Pt/Pd/Ag' },
    { code: 'G', label: 'G — Gold over Nickel Barrier' }
  ];

  var RES_LEVELS = [
    { code: 'T', label: 'T — Space Level (100% Screen, Grp A/B, NASA L1)' },
    { code: 'S', label: 'S — ER 0.001% / 1,000 hr' },
    { code: 'R', label: 'R — ER 0.01% / 1,000 hr' },
    { code: 'P', label: 'P — ER 0.1% / 1,000 hr' },
    { code: 'M', label: 'M — ER 1.0% / 1,000 hr' },
    { code: 'C', label: 'C — Non-ER' }
  ];

  var RES_PKGS = [
    { code: '', label: 'Standard Bulk / Tray' },
    { code: 'T1', label: 'T1 — 100 pcs Tape & Reel' },
    { code: 'TR', label: 'TR — Full Tape & Reel' },
    { code: 'WS', label: 'WS — Waffle Pack (Space)' }
  ];

  var RES_TOLS = [
    { pct: 0.01, label: '±0.01% (VPG Foil)' },
    { pct: 0.05, label: '±0.05% (VPG Foil)' },
    { pct: 0.1, label: '±0.1% (Thin Film / Foil)' },
    { pct: 1, label: '±1%' },
    { pct: 2, label: '±2%' },
    { pct: 5, label: '±5%' },
    { pct: 10, label: '±10%' }
  ];

  var RES_CASES = [
    { id: 'RM0402', family: '55342', slash: '11', p70Mw: 50, vMax: 30, lenMm: 1.07, widMm: 0.56, hMm: 0.40, courtyardMm2: 1.5, massMg: 0.8, thetaJbCW: 420, cpPf: 0.025, lsNh: 0.25, pulseEnergyFactor: 0.6, pkg3dId: 'rm0402', minOhmThin: 10, maxOhmThin: 100e3, minOhmThick: 10, maxOhmThick: 1e6, vendors: ['vishay', 'sota', 'irc', 'mini'] },
    { id: 'RM0502', family: '55342', slash: '01', p70Mw: 50, vMax: 40, lenMm: 1.27, widMm: 0.64, hMm: 0.45, courtyardMm2: 1.8, massMg: 1.2, thetaJbCW: 380, cpPf: 0.030, lsNh: 0.30, pulseEnergyFactor: 0.7, pkg3dId: 'rm0402', minOhmThin: 10, maxOhmThin: 150e3, minOhmThick: 10, maxOhmThick: 2.2e6, vendors: ['vishay', 'sota', 'mini'] },
    { id: 'RM0505', family: '55342', slash: '02', p70Mw: 125, vMax: 40, lenMm: 1.40, widMm: 1.27, hMm: 0.50, courtyardMm2: 3.1, massMg: 2.4, thetaJbCW: 240, cpPf: 0.045, lsNh: 0.35, pulseEnergyFactor: 1.0, pkg3dId: 'rm0603', minOhmThin: 10, maxOhmThin: 300e3, minOhmThick: 10, maxOhmThick: 5.1e6, vendors: ['vishay', 'sota', 'mini'] },
    { id: 'RM0603', family: '55342', slash: '12', p70Mw: 100, vMax: 50, lenMm: 1.63, widMm: 0.81, hMm: 0.50, courtyardMm2: 2.6, massMg: 2.0, thetaJbCW: 280, cpPf: 0.040, lsNh: 0.38, pulseEnergyFactor: 0.9, pkg3dId: 'rm0603', minOhmThin: 10, maxOhmThin: 470e3, minOhmThick: 1, maxOhmThick: 10e6, vendors: ['vishay', 'sota', 'irc', 'mini'] },
    { id: 'RM0705', family: '55342', slash: '06', p70Mw: 150, vMax: 50, lenMm: 2.03, widMm: 1.27, hMm: 0.55, courtyardMm2: 4.3, massMg: 4.2, thetaJbCW: 200, cpPf: 0.055, lsNh: 0.45, pulseEnergyFactor: 1.15, pkg3dId: 'mlcc0805', minOhmThin: 10, maxOhmThin: 1e6, minOhmThick: 1, maxOhmThick: 15e6, vendors: ['vishay', 'sota', 'irc', 'mini'] },
    { id: 'RM1005', family: '55342', slash: '03', p70Mw: 200, vMax: 75, lenMm: 2.67, widMm: 1.27, hMm: 0.55, courtyardMm2: 5.5, massMg: 5.6, thetaJbCW: 165, cpPf: 0.070, lsNh: 0.55, pulseEnergyFactor: 1.35, pkg3dId: 'mlcc1206', minOhmThin: 10, maxOhmThin: 1.5e6, minOhmThick: 1, maxOhmThick: 22e6, vendors: ['vishay', 'sota', 'mini'] },
    { id: 'RM1010', family: '55342', slash: '10', p70Mw: 500, vMax: 75, lenMm: 2.67, widMm: 2.54, hMm: 0.60, courtyardMm2: 9.8, massMg: 12.0, thetaJbCW: 95, cpPf: 0.110, lsNh: 0.65, pulseEnergyFactor: 2.1, pkg3dId: 'mlcc1210', minOhmThin: 10, maxOhmThin: 2.2e6, minOhmThick: 1, maxOhmThick: 22e6, vendors: ['vishay', 'sota'] },
    { id: 'RM1206', family: '55342', slash: '07', p70Mw: 250, vMax: 100, lenMm: 3.20, widMm: 1.60, hMm: 0.60, courtyardMm2: 7.5, massMg: 8.8, thetaJbCW: 135, cpPf: 0.085, lsNh: 0.72, pulseEnergyFactor: 1.6, pkg3dId: 'mlcc1206', minOhmThin: 10, maxOhmThin: 2.2e6, minOhmThick: 1, maxOhmThick: 22e6, vendors: ['vishay', 'sota', 'irc', 'mini'] },
    { id: 'RM1505', family: '55342', slash: '04', p70Mw: 150, vMax: 125, lenMm: 3.94, widMm: 1.27, hMm: 0.60, courtyardMm2: 8.2, massMg: 9.2, thetaJbCW: 145, cpPf: 0.080, lsNh: 0.85, pulseEnergyFactor: 1.4, pkg3dId: 'mlcc1206', minOhmThin: 10, maxOhmThin: 3.3e6, minOhmThick: 1, maxOhmThick: 22e6, vendors: ['vishay', 'sota', 'mini'] },
    { id: 'RM2208', family: '55342', slash: '05', p70Mw: 225, vMax: 150, lenMm: 5.84, widMm: 1.91, hMm: 0.65, courtyardMm2: 15.2, massMg: 21.0, thetaJbCW: 90, cpPf: 0.140, lsNh: 1.25, pulseEnergyFactor: 1.9, pkg3dId: 'mlcc1812', minOhmThin: 10, maxOhmThin: 5.1e6, minOhmThick: 1, maxOhmThick: 22e6, vendors: ['vishay', 'sota'] },
    { id: 'RM2010', family: '55342', slash: '08', p70Mw: 800, vMax: 150, lenMm: 5.31, widMm: 2.49, hMm: 0.65, courtyardMm2: 18.0, massMg: 27.0, thetaJbCW: 55, cpPf: 0.180, lsNh: 1.40, pulseEnergyFactor: 3.2, pkg3dId: 'mlcc1812', minOhmThin: 10, maxOhmThin: 4.7e6, minOhmThick: 1, maxOhmThick: 22e6, vendors: ['vishay', 'sota', 'irc'] },
    { id: 'RM2512', family: '55342', slash: '09', p70Mw: 1000, vMax: 200, lenMm: 6.58, widMm: 3.15, hMm: 0.68, courtyardMm2: 26.5, massMg: 42.0, thetaJbCW: 35, cpPf: 0.250, lsNh: 1.80, pulseEnergyFactor: 4.2, pkg3dId: 'mlcc2220', minOhmThin: 10, maxOhmThin: 10e6, minOhmThick: 1, maxOhmThick: 22e6, vendors: ['vishay', 'sota', 'irc'] },
    // VPG Bulk Metal Z-Foil Space Screened (303133–303138, EEE-INST-002 / MIL-PRF-55342 flow)
    { id: '303133', family: 'vpg_30313x', slash: '0603', p70Mw: 50, vMax: 22, lenMm: 1.60, widMm: 0.80, hMm: 0.55, courtyardMm2: 2.6, massMg: 2.5, thetaJbCW: 250, cpPf: 0.050, lsNh: 0.08, pulseEnergyFactor: 1.1, pkg3dId: 'rm0603', minOhmFoil: 100, maxOhmFoil: 2e3, vendors: ['vpg'] },
    { id: '303134', family: 'vpg_30313x', slash: '0805', p70Mw: 100, vMax: 40, lenMm: 2.03, widMm: 1.27, hMm: 0.60, courtyardMm2: 4.3, massMg: 4.5, thetaJbCW: 185, cpPf: 0.060, lsNh: 0.08, pulseEnergyFactor: 1.3, pkg3dId: 'mlcc0805', minOhmFoil: 10, maxOhmFoil: 5e3, vendors: ['vpg'] },
    { id: '303135', family: 'vpg_30313x', slash: '1206', p70Mw: 150, vMax: 75, lenMm: 3.20, widMm: 1.60, hMm: 0.65, courtyardMm2: 7.5, massMg: 9.0, thetaJbCW: 125, cpPf: 0.070, lsNh: 0.08, pulseEnergyFactor: 1.6, pkg3dId: 'mlcc1206', minOhmFoil: 10, maxOhmFoil: 14e3, vendors: ['vpg'] },
    { id: '303136', family: 'vpg_30313x', slash: '1506', p70Mw: 200, vMax: 75, lenMm: 3.81, widMm: 1.52, hMm: 0.65, courtyardMm2: 9.0, massMg: 11.0, thetaJbCW: 110, cpPf: 0.075, lsNh: 0.08, pulseEnergyFactor: 1.8, pkg3dId: 'mlcc1206', minOhmFoil: 10, maxOhmFoil: 16e3, vendors: ['vpg'] },
    { id: '303137', family: 'vpg_30313x', slash: '2010', p70Mw: 300, vMax: 125, lenMm: 5.08, widMm: 2.54, hMm: 0.70, courtyardMm2: 18.0, massMg: 28.0, thetaJbCW: 55, cpPf: 0.080, lsNh: 0.08, pulseEnergyFactor: 2.6, pkg3dId: 'mlcc1812', minOhmFoil: 10, maxOhmFoil: 40e3, vendors: ['vpg'] },
    { id: '303138', family: 'vpg_30313x', slash: '2512', p70Mw: 400, vMax: 150, lenMm: 6.35, widMm: 3.18, hMm: 0.70, courtyardMm2: 26.5, massMg: 44.0, thetaJbCW: 38, cpPf: 0.080, lsNh: 0.08, pulseEnergyFactor: 3.2, pkg3dId: 'mlcc2220', minOhmFoil: 10, maxOhmFoil: 75e3, vendors: ['vpg'] },
    // VPG Bulk Metal Z1-Foil FRSM / 303261–303266 (MIL-PRF-32663 / Product 1459)
    { id: 'FRSM0603', family: 'vpg_frsm', slash: '303261', p70Mw: 50, vMax: 22, lenMm: 1.60, widMm: 0.80, hMm: 0.55, courtyardMm2: 2.6, massMg: 2.5, thetaJbCW: 240, cpPf: 0.045, lsNh: 0.08, pulseEnergyFactor: 1.2, pkg3dId: 'rm0603', minOhmFoil: 100, maxOhmFoil: 4e3, vendors: ['vpg'] },
    { id: 'FRSM0805', family: 'vpg_frsm', slash: '303262', p70Mw: 100, vMax: 40, lenMm: 2.03, widMm: 1.27, hMm: 0.60, courtyardMm2: 4.3, massMg: 4.5, thetaJbCW: 180, cpPf: 0.055, lsNh: 0.08, pulseEnergyFactor: 1.4, pkg3dId: 'mlcc0805', minOhmFoil: 5, maxOhmFoil: 8e3, vendors: ['vpg'] },
    { id: 'FRSM1206', family: 'vpg_frsm', slash: '303263', p70Mw: 150, vMax: 87, lenMm: 3.20, widMm: 1.60, hMm: 0.65, courtyardMm2: 7.5, massMg: 9.0, thetaJbCW: 120, cpPf: 0.065, lsNh: 0.08, pulseEnergyFactor: 1.7, pkg3dId: 'mlcc1206', minOhmFoil: 5, maxOhmFoil: 30e3, vendors: ['vpg'] },
    { id: 'FRSM1506', family: 'vpg_frsm', slash: '303264', p70Mw: 200, vMax: 100, lenMm: 3.81, widMm: 1.52, hMm: 0.65, courtyardMm2: 9.0, massMg: 11.0, thetaJbCW: 105, cpPf: 0.070, lsNh: 0.08, pulseEnergyFactor: 1.9, pkg3dId: 'mlcc1206', minOhmFoil: 5, maxOhmFoil: 40e3, vendors: ['vpg'] },
    { id: 'FRSM2010', family: 'vpg_frsm', slash: '303265', p70Mw: 300, vMax: 125, lenMm: 5.08, widMm: 2.54, hMm: 0.70, courtyardMm2: 18.0, massMg: 28.0, thetaJbCW: 52, cpPf: 0.075, lsNh: 0.08, pulseEnergyFactor: 2.8, pkg3dId: 'mlcc1812', minOhmFoil: 5, maxOhmFoil: 70e3, vendors: ['vpg'] },
    { id: 'FRSM2512', family: 'vpg_frsm', slash: '303266', p70Mw: 400, vMax: 150, lenMm: 6.35, widMm: 3.18, hMm: 0.70, courtyardMm2: 26.5, massMg: 44.0, thetaJbCW: 36, cpPf: 0.080, lsNh: 0.08, pulseEnergyFactor: 3.5, pkg3dId: 'mlcc2220', minOhmFoil: 5, maxOhmFoil: 125e3, vendors: ['vpg'] }
  ];

  var RES_SCENARIOS = [
    { id: 'vpg_ultra_ref', label: 'VPG Foil Reference (10 kΩ · ±0.01% · 5V)', ohms: 10000, tolPct: 0.01, inputMode: 'voltage', stressVal: 5, ambC: 85, pulseMw: 15, pulseMs: 10, env: 'vacuum', allowArray: false, tier: 'space_l1', preset: 'precision' },
    { id: 'adc_divider', label: 'ADC Precision Divider (10 kΩ · ±0.1% · 5V)', ohms: 10000, tolPct: 0.1, inputMode: 'voltage', stressVal: 5, ambC: 85, pulseMw: 15, pulseMs: 10, env: 'vacuum', allowArray: false, tier: 'space_l1', preset: 'precision' },
    { id: 'hv_bleeder', label: 'HV Bus Bleeder (499 kΩ · 120V)', ohms: 499000, tolPct: 1, inputMode: 'voltage', stressVal: 120, ambC: 85, pulseMw: 60, pulseMs: 20, env: 'vacuum', allowArray: true, tier: 'space_l1', preset: 'margin' },
    { id: 'curr_sense', label: 'Current Sense Shunt (10 Ω · 100mA)', ohms: 10, tolPct: 1, inputMode: 'current', stressVal: 100, ambC: 85, pulseMw: 600, pulseMs: 5, env: 'vacuum', allowArray: true, tier: 'space_l1', preset: 'pulse' },
    { id: 'rf_50ohm', label: 'RF 50 Ω Termination (49.9 Ω · 50mW)', ohms: 49.9, tolPct: 1, inputMode: 'power', stressVal: 50, ambC: 70, pulseMw: 150, pulseMs: 1, env: 'vacuum', allowArray: false, tier: 'space_l1', preset: 'compact' },
    { id: 'bus_pullup', label: '28V Bus Pull-Up (2.49 kΩ · 28V)', ohms: 2490, tolPct: 1, inputMode: 'voltage', stressVal: 28, ambC: 85, pulseMw: 500, pulseMs: 10, env: 'vacuum', allowArray: true, tier: 'space_l1', preset: 'balanced' }
  ];

  var RES_TRADE_PRESETS = [
    { id: 'balanced', label: 'Balanced Space', weights: { margin: 28, area: 22, precision: 20, pulse: 15, supply: 15 } },
    { id: 'compact', label: 'Compact Real Estate', weights: { margin: 18, area: 45, precision: 12, pulse: 10, supply: 15 } },
    { id: 'precision', label: 'Precision / Low Drift', weights: { margin: 20, area: 10, precision: 45, pulse: 10, supply: 15 } },
    { id: 'pulse', label: 'High Power / Pulse', weights: { margin: 35, area: 10, precision: 10, pulse: 35, supply: 10 } }
  ];

  var RES_TRADE_FACTORS = [
    { id: 'margin', label: 'Power, Voltage & Hot-Spot Margin', shortLabel: 'Margin', color: '#10b981' },
    { id: 'area', label: 'Compact PCB Area', shortLabel: 'Area', color: '#3b82f6' },
    { id: 'precision', label: 'Low TCR / EOL Drift & Noise', shortLabel: 'Precision', color: '#8b5cf6' },
    { id: 'pulse', label: 'Pulse Overload Margin', shortLabel: 'Pulse', color: '#f59e0b' },
    { id: 'supply', label: 'QPL Multi-Source', shortLabel: 'Multi-Src', color: '#06b6d4' }
  ];

  var RES_DERATING_TIERS = {
    space_l1: { label: 'EEE-INST-002 L1 Space (50% P / 80% V)', pLimitPct: 50, vLimitPct: 80, maxTempC: 110 },
    space_l2: { label: 'EEE-INST-002 L2 (60% P / 80% V)', pLimitPct: 60, vLimitPct: 80, maxTempC: 125 },
    mil: { label: 'Hi-Rel Military (75% P / 85% V)', pLimitPct: 75, vLimitPct: 85, maxTempC: 135 }
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function formatOhmsRes(ohms) {
    var r = Number(ohms) || 0;
    if (r >= 1e6) return +(r / 1e6).toFixed(3) + ' MΩ';
    if (r >= 1e3) return +(r / 1e3).toFixed(3) + ' kΩ';
    return +(r).toFixed(2) + ' Ω';
  }

  function encodeRes55342Code(ohms, tolPct) {
    var r = Math.max(0.1, Number(ohms) || 100);
    var tol = Number(tolPct);
    var tolMap = {
      0.1: ['A', 'B', 'C'],
      1: ['D', 'E', 'F'],
      2: ['G', 'H', 'T'],
      5: ['J', 'K', 'L'],
      10: ['M', 'N', 'P']
    };
    var row = tolMap[tol] || tolMap[1];
    var unitIdx = 0;
    var scaled = r;
    if (r >= 1e6) {
      unitIdx = 2;
      scaled = r / 1e6;
    } else if (r >= 1e3) {
      unitIdx = 1;
      scaled = r / 1e3;
    }
    var letter = row[unitIdx];
    var rounded = Number(scaled.toPrecision(3));
    if (rounded >= 100) {
      var intStr = String(Math.round(rounded)).slice(0, 3);
      while (intStr.length < 3) intStr += '0';
      return intStr + letter;
    }
    if (rounded >= 10) {
      var fixed1 = rounded.toFixed(1).split('.');
      return fixed1[0].slice(0, 2) + letter + fixed1[1].slice(0, 1);
    }
    if (rounded >= 1) {
      var fixed2 = rounded.toFixed(2).split('.');
      return fixed2[0].slice(0, 1) + letter + fixed2[1].slice(0, 2);
    }
    var frac = Math.round(rounded * 1000);
    var fracStr = String(clamp(frac, 1, 999));
    while (fracStr.length < 3) fracStr = '0' + fracStr;
    return letter + fracStr;
  }

  function getCaseById(caseId) {
    for (var i = 0; i < RES_CASES.length; i += 1) {
      if (RES_CASES[i].id === caseId || RES_CASES[i].slash === caseId) return RES_CASES[i];
    }
    return RES_CASES[3];
  }

  function getTcrByCode(code) {
    for (var i = 0; i < RES_TCRS.length; i += 1) {
      if (RES_TCRS[i].code === code) return RES_TCRS[i];
    }
    return RES_TCRS[2];
  }

  function isResistorInQplRange(caseObj, tcrCode, ohms) {
    var r = Number(ohms) || 0;
    if (!caseObj || r <= 0) return false;
    if (caseObj.family === 'vpg_30313x' || caseObj.family === 'vpg_frsm') {
      return tcrCode === 'Z' && r >= caseObj.minOhmFoil * 0.999 && r <= caseObj.maxOhmFoil * 1.001;
    }
    if (tcrCode === 'Z') return false;
    var isThin = tcrCode === 'E' || tcrCode === 'H';
    var lo = isThin ? caseObj.minOhmThin : caseObj.minOhmThick;
    var hi = isThin ? caseObj.maxOhmThin : caseObj.maxOhmThick;
    return r >= lo * 0.999 && r <= hi * 1.001;
  }

  function formatVpgValCode(ohms) {
    var r = Math.max(0.1, Number(ohms) || 1000);
    if (r >= 1e3) return +(r / 1e3).toFixed(3) + 'K';
    return +(r).toFixed(2) + 'R';
  }

  function buildRes55342Pin(cfg) {
    var c = cfg || {};
    var caseObj = getCaseById(c.caseId || 'RM0603');
    var isVpg = caseObj.family === 'vpg_30313x' || caseObj.family === 'vpg_frsm';
    var tcrObj = getTcrByCode(isVpg ? 'Z' : (c.tcr || 'K'));
    var term = c.term || 'B';
    var ohms = Math.max(0.1, Number(c.ohms) || 10000);
    var tolPct = Number(c.tolPct) || 1;
    var level = c.level || 'T';
    var pkg = c.pkg || '';

    if (isVpg) {
      var vpgTolMap = { 0.01: 'T', 0.05: 'A', 0.1: 'B', 1: 'F', 2: 'G', 5: 'J', 10: 'K' };
      var vpgTolCode = vpgTolMap[tolPct] || 'T';
      var vpgVal = formatVpgValCode(ohms);
      var baseCode = caseObj.family === 'vpg_frsm' ? caseObj.slash : caseObj.id;
      var vpgPin = baseCode + '-' + vpgVal + '-' + vpgTolCode + '-' + level + (pkg ? ('-' + pkg) : '');
      return {
        pin: vpgPin,
        valCode: vpgVal,
        family: caseObj.family,
        specLabel: caseObj.family === 'vpg_frsm'
          ? ('VPG FRSM Z1-Foil / ' + caseObj.id + ' (' + caseObj.slash + ') · Space')
          : ('VPG Bulk Metal® Z-Foil ' + caseObj.id + ' (' + caseObj.slash + ') · EEE-INST-002'),
        segments: [
          { code: baseCode, label: caseObj.id + ' Foil', tone: 'blue' },
          { code: 'Z1/Z', label: '±0.2 ppm/°C', tone: 'teal' },
          { code: vpgVal, label: formatOhmsRes(ohms), tone: 'blue' },
          { code: vpgTolCode, label: '±' + tolPct + '%', tone: 'neutral' },
          { code: level, label: level === 'T' ? 'Space Scr' : ('Level ' + level), tone: 'gold' }
        ]
      };
    }

    var valCode = encodeRes55342Code(ohms, tolPct);
    var pin = 'M55342' + tcrObj.code + caseObj.slash + term + valCode + level + pkg;

    var segments = [
      { code: 'M55342', label: 'Base Spec', tone: 'blue' },
      { code: tcrObj.code, label: tcrObj.short, tone: 'teal' },
      { code: caseObj.slash, label: caseObj.id + ' (/' + caseObj.slash + ')', tone: 'teal' },
      { code: term, label: 'Term ' + term, tone: 'neutral' },
      { code: valCode, label: formatOhmsRes(ohms) + ' ±' + tolPct + '%', tone: 'blue' },
      { code: level, label: level === 'T' ? 'Space T' : ('Level ' + level), tone: level === 'T' || level === 'S' ? 'gold' : 'teal' }
    ];
    if (pkg) segments.push({ code: pkg, label: 'Pkg', tone: 'neutral' });

    return {
      pin: pin,
      valCode: valCode,
      family: '55342',
      specLabel: 'MIL-PRF-55342/' + caseObj.slash + ' (' + caseObj.id + ' · ' + tcrObj.film + ')',
      segments: segments
    };
  }

  /**
   * Complex RLC RF impedance Z(f) = (R + j*w*Ls) || (1 / (j*w*Cp))
   */
  function computeResistorRfImpedance(ohms, caseObj, freqHz) {
    var r = Math.max(0.05, Number(ohms) || 50);
    var cObj = caseObj || RES_CASES[3];
    var f = Math.max(1, Number(freqHz) || 1e6);
    var w = 2 * Math.PI * f;
    var ls = (cObj.lsNh || 0.4) * 1e-9;
    var cp = (cObj.cpPf || 0.04) * 1e-12;
    var xl = w * ls;
    var denomRL = r * r + xl * xl;
    var gRL = r / denomRL;
    var bRL = -xl / denomRL;
    var bTot = bRL + w * cp;
    var yMag = Math.sqrt(gRL * gRL + bTot * bTot);
    var zMag = yMag > 0 ? 1 / yMag : r;
    var phaseDeg = Math.atan2(-bTot, gRL) * (180 / Math.PI);
    return {
      freqHz: f,
      zMagOhm: zMag,
      ratioToR: zMag / r,
      phaseDeg: +phaseDeg.toFixed(1)
    };
  }

  function computeResistorOperatingMetrics(cfg, op) {
    var c = cfg || {};
    var o = op || {};
    var caseObj = getCaseById(c.caseId || 'RM0603');
    var tcrObj = getTcrByCode(c.tcr || 'K');
    var topology = o.topology === '2p' ? '2p' : (o.topology === '2s' ? '2s' : '1x');
    var qty = topology === '1x' ? 1 : 2;
    var netOhms = Math.max(0.1, Number(c.ohms) || 10000);
    var unitOhms = topology === '2p' ? netOhms * 2 : (topology === '2s' ? netOhms / 2 : netOhms);
    var tolPct = Number(c.tolPct) || 1;
    var ambC = clamp(o.ambC == null ? 85 : Number(o.ambC), -55, 150);
    var env = o.environment === 'air' ? 'air' : 'vacuum';
    var tierKey = o.tier || 'space_l1';
    var tierCfg = RES_DERATING_TIERS[tierKey] || RES_DERATING_TIERS.space_l1;

    // Resolve total applied power & voltage from inputMode ('power' | 'voltage' | 'current')
    var inputMode = o.inputMode || 'power';
    var totalMw = o.appliedMw != null ? Math.max(0, Number(o.appliedMw)) : 25;
    var totalV = o.appliedV != null ? Math.max(0, Number(o.appliedV)) : Math.sqrt((totalMw / 1000) * netOhms);
    var totalMa = o.appliedMa != null ? Math.max(0, Number(o.appliedMa)) : (totalV / netOhms) * 1000;

    if (inputMode === 'voltage') {
      totalV = Math.max(0, Number(o.appliedV != null ? o.appliedV : o.stressVal) || 0);
      totalMw = ((totalV * totalV) / netOhms) * 1000;
      totalMa = (totalV / netOhms) * 1000;
    } else if (inputMode === 'current') {
      totalMa = Math.max(0, Number(o.appliedMa != null ? o.appliedMa : o.stressVal) || 0);
      var iAmps = totalMa / 1000;
      totalMw = iAmps * iAmps * netOhms * 1000;
      totalV = iAmps * netOhms;
    } else {
      totalMw = Math.max(0, Number(o.appliedMw != null ? o.appliedMw : (o.stressVal != null ? o.stressVal : 25)));
      totalV = Math.sqrt((totalMw / 1000) * netOhms);
      totalMa = (totalV / netOhms) * 1000;
    }

    var perUnitMw = totalMw / qty;
    var perUnitV = topology === '2s' ? totalV / 2 : totalV;

    var tempFactor = ambC <= 70 ? 1 : clamp((150 - ambC) / 80, 0, 1);
    var pRatedAtTempMw = +(caseObj.p70Mw * tempFactor).toFixed(2);
    var pAllowedMw = +(caseObj.p70Mw * (tierCfg.pLimitPct / 100) * tempFactor).toFixed(2);
    var vAllowed = +(caseObj.vMax * (tierCfg.vLimitPct / 100)).toFixed(2);

    var thetaEffCW = env === 'air' ? +(caseObj.thetaJbCW * 0.75).toFixed(1) : caseObj.thetaJbCW;
    var deltaTC = +((perUnitMw / 1000) * thetaEffCW).toFixed(1);
    var hotSpotC = +(ambC + deltaTC).toFixed(1);

    var pRatioPct = pRatedAtTempMw > 0 ? +((perUnitMw / pRatedAtTempMw) * 100).toFixed(1) : (perUnitMw > 0 ? 999 : 0);
    var pVsAllowedPct = pAllowedMw > 0 ? +((perUnitMw / pAllowedMw) * 100).toFixed(1) : (perUnitMw > 0 ? 999 : 0);
    var vVsAllowedPct = vAllowed > 0 ? +((perUnitV / vAllowed) * 100).toFixed(1) : 0;

    var deratingStatus = 'PASS';
    if (hotSpotC > tierCfg.maxTempC || pVsAllowedPct > 100.05 || vVsAllowedPct > 100.05) {
      deratingStatus = 'FAIL';
    } else if (hotSpotC > tierCfg.maxTempC - 10 || pVsAllowedPct > 90 || vVsAllowedPct > 90) {
      deratingStatus = 'MARGINAL';
    }

    // Pulse & short-time overload model (Thick film 1.55x surge glaze; Foil 1.15x)
    var isFoil = caseObj.family === 'vpg_30313x' || caseObj.family === 'vpg_frsm' || tcrObj.code === 'Z';
    var isThin = !isFoil && (tcrObj.code === 'E' || tcrObj.code === 'H');
    var filmPulseMult = isFoil ? 1.15 : (isThin ? 1.0 : 1.55);
    var totalPulseMw = Math.max(0, Number(o.pulseMw == null ? totalMw * 2 : o.pulseMw));
    var perUnitPulseMw = totalPulseMw / qty;
    var pulseMs = Math.max(0.1, Number(o.pulseMs == null ? 10 : o.pulseMs));
    var overloadMult = clamp(2.5 * Math.sqrt(100 / pulseMs) * filmPulseMult, 1, 30);
    var pulseLimitMw = +(caseObj.p70Mw * overloadMult).toFixed(1);
    var pulseRatioPct = pulseLimitMw > 0 ? +((perUnitPulseMw / pulseLimitMw) * 100).toFixed(1) : 999;
    var pulseStatus = pulseRatioPct > 100 ? 'FAIL' : (pulseRatioPct > 85 ? 'MARGINAL' : 'PASS');
    var pulseEnergyMj = +((perUnitPulseMw * pulseMs) / 1000).toFixed(3);
    var pulseLimitMj = +((pulseLimitMw * pulseMs) / 1000).toFixed(3);

    var pulseCurve = [];
    [0.1, 0.3, 1, 3, 10, 30, 100, 300, 1000].forEach(function (msPt) {
      var mMult = clamp(2.5 * Math.sqrt(100 / msPt) * filmPulseMult, 1, 30);
      pulseCurve.push({
        ms: msPt,
        limitMw: +(caseObj.p70Mw * mMult).toFixed(1)
      });
    });

    // Full EOL Drift Breakdown
    var maxDeltaTFrom25 = Math.max(Math.abs(hotSpotC - 25), Math.abs(-55 - 25));
    var tcrDriftPct = (tcrObj.ppm * maxDeltaTFrom25) / 1e4;
    var solderingPct = isFoil ? 0.005 : (isThin ? 0.10 : 0.25);
    var lifeMoisturePct = isFoil ? (caseObj.family === 'vpg_frsm' ? 0.005 : 0.03) : (isThin ? 0.50 : 1.00);
    var vcrPpmPerV = isFoil ? 0.01 : (isThin ? 0.1 : (tcrObj.code === 'M' ? 12 : 5));
    var vcrDriftPct = (vcrPpmPerV * perUnitV) / 1e4;
    var eolWorstCasePct = +(tolPct + tcrDriftPct + solderingPct + lifeMoisturePct + vcrDriftPct).toFixed(3);
    var eolRssPct = +Math.sqrt(
      tolPct * tolPct +
      tcrDriftPct * tcrDriftPct +
      solderingPct * solderingPct +
      lifeMoisturePct * lifeMoisturePct +
      vcrDriftPct * vcrDriftPct
    ).toFixed(3);
    var rMinEolOhm = +(netOhms * (1 - eolWorstCasePct / 100)).toFixed(3);
    var rMaxEolOhm = +(netOhms * (1 + eolWorstCasePct / 100)).toFixed(3);

    // Noise: Johnson thermal + Excess current noise (MIL-STD-202 TM 308)
    var kB = 1.380649e-23;
    var johnsonNvRtHz = +(Math.sqrt(4 * kB * (hotSpotC + 273.15) * netOhms) * 1e9).toFixed(2);
    var baseNoiseDb = isFoil ? (caseObj.family === 'vpg_frsm' ? -40 : -42) : (isThin ? -35 : (tcrObj.code === 'K' ? -15 : -8));
    if (!isFoil && unitOhms > 100e3) baseNoiseDb += 3 * Math.log10(unitOhms / 100e3);
    var excessNoiseDb = +baseNoiseDb.toFixed(1);
    var excessUvPerV = +Math.pow(10, excessNoiseDb / 20).toFixed(5);

    // RF parasitic curve (1 MHz .. 10 GHz)
    var rfCurve = [];
    var rfBandwidthMhz = 10000;
    var bwCrossed = false;
    var rfBehavior = unitOhms < 200 ? 'Inductive' : 'Capacitive';
    for (var fi = 0; fi <= 24; fi += 1) {
      var fHz = Math.pow(10, 6 + (fi / 24) * 4);
      var pt = computeResistorRfImpedance(unitOhms, caseObj, fHz);
      var netZ = topology === '2p' ? pt.zMagOhm / 2 : (topology === '2s' ? pt.zMagOhm * 2 : pt.zMagOhm);
      var ratio = netZ / netOhms;
      if (!bwCrossed && Math.abs(ratio - 1) > 0.05) {
        bwCrossed = true;
        rfBandwidthMhz = +(fHz / 1e6).toFixed(1);
      }
      rfCurve.push({
        freqHz: fHz,
        zMagOhm: +netZ.toFixed(2),
        ratioToR: +ratio.toFixed(4),
        phaseDeg: pt.phaseDeg
      });
    }

    var rcwvLimitV = +Math.min(vAllowed, Math.sqrt((pAllowedMw / 1000) * unitOhms)).toFixed(2);
    var deratingCurve = [];
    for (var tc = 0; tc <= 150; tc += 15) {
      var tf = tc <= 70 ? 1 : Math.max(0, (150 - tc) / 80);
      deratingCurve.push({
        tempC: tc,
        ratedPct: +(tf * 100).toFixed(1),
        allowedPct: +(tf * tierCfg.pLimitPct).toFixed(1),
        allowedMw: +(caseObj.p70Mw * (tierCfg.pLimitPct / 100) * tf).toFixed(2)
      });
    }

    var warnings = [];
    if (c.term === 'W') {
      warnings.push('Termination W (Au) is for wire-bonding only — do NOT reflow with SnPb solder (AuSn4 intermetallic embrittlement).');
    }
    if (caseObj.id === 'RM2010' || caseObj.id === 'RM2512' || caseObj.id === '303137' || caseObj.id === '303138' || caseObj.id === 'FRSM2010' || caseObj.id === 'FRSM2512') {
      warnings.push(caseObj.id + ' alumina body has CTE mismatch risk on FR-4/polyimide over wide ΔT — verify solder-joint fatigue or use 2× smaller packages.');
    }
    if (!isFoil && !isThin && netOhms >= 100e3) {
      warnings.push('High-Ω Thick Film exhibits elevated VCR (' + vcrPpmPerV + ' ppm/V) and excess noise (' + excessNoiseDb + ' dB) — consider Thin Film E/H for precision analog.');
    }
    if (caseObj.family === 'vpg_30313x') {
      warnings.push('VPG 303133–303138 Z-Foil series has transitioned to newer Z1-Foil FRSM / 303261–303266 (MIL-PRF-32663) for new space designs.');
    }
    if (hotSpotC > tierCfg.maxTempC) {
      warnings.push('Vacuum/ambient self-heating hot-spot ' + hotSpotC + ' °C exceeds ' + tierCfg.maxTempC + ' °C ceiling (ΔT=' + deltaTC + ' °C).');
    }

    return {
      caseId: caseObj.id,
      slash: caseObj.slash,
      topology: topology,
      qty: qty,
      unitOhms: unitOhms,
      p70Mw: caseObj.p70Mw,
      vMax: caseObj.vMax,
      pRatedAtTempMw: pRatedAtTempMw,
      pAllowedMw: pAllowedMw,
      vAllowed: vAllowed,
      rcwvLimitV: rcwvLimitV,
      appliedMw: +perUnitMw.toFixed(2),
      totalAppliedMw: +totalMw.toFixed(2),
      appliedV: +perUnitV.toFixed(2),
      totalAppliedV: +totalV.toFixed(2),
      appliedMa: +totalMa.toFixed(2),
      environment: env,
      thetaEffCW: thetaEffCW,
      deltaTC: deltaTC,
      hotSpotC: hotSpotC,
      pRatioPct: pRatioPct,
      pVsAllowedPct: pVsAllowedPct,
      vVsAllowedPct: vVsAllowedPct,
      deratingStatus: deratingStatus,
      pulseLimitMw: pulseLimitMw,
      pulseRatioPct: pulseRatioPct,
      pulseStatus: pulseStatus,
      pulseEnergyMj: pulseEnergyMj,
      pulseLimitMj: pulseLimitMj,
      pulseCurve: pulseCurve,
      tcrDriftPct: +tcrDriftPct.toFixed(2),
      lifeDriftPct: lifeMoisturePct,
      eolDriftPct: eolWorstCasePct,
      eolWorstCasePct: eolWorstCasePct,
      eolRssPct: eolRssPct,
      rMinEolOhm: rMinEolOhm,
      rMaxEolOhm: rMaxEolOhm,
      eolBreakdown: {
        initTolPct: tolPct,
        tcrDriftPct: +tcrDriftPct.toFixed(2),
        solderingPct: solderingPct,
        lifeMoisturePct: lifeMoisturePct,
        vcrDriftPct: +vcrDriftPct.toFixed(3)
      },
      noise: {
        johnsonNvRtHz: johnsonNvRtHz,
        excessNoiseDb: excessNoiseDb,
        excessUvPerV: excessUvPerV
      },
      rf: {
        cpPf: caseObj.cpPf,
        lsNh: caseObj.lsNh,
        rfBandwidthMhz: rfBandwidthMhz,
        rfBehavior: rfBehavior,
        curve: rfCurve
      },
      tierCfg: tierCfg,
      deratingCurve: deratingCurve,
      warnings: warnings
    };
  }

  function normalizeAllowedFamilies(raw) {
    var out = {};
    RES_FAMILIES.forEach(function (f) {
      out[f.id] = raw && typeof raw === 'object' ? raw[f.id] !== false : true;
    });
    return out;
  }

  function normalizeAllowedTcrs(raw) {
    var out = {};
    RES_TCRS.forEach(function (t) {
      out[t.code] = raw && typeof raw === 'object' ? raw[t.code] !== false : true;
    });
    return out;
  }

  function normalizeResWeights(raw) {
    var src = raw || RES_TRADE_PRESETS[0].weights;
    var sum = 0;
    var out = {};
    RES_TRADE_FACTORS.forEach(function (f) {
      var val = Math.max(0, Number(src[f.id]) || 0);
      out[f.id] = val;
      sum += val;
    });
    if (sum <= 0) {
      RES_TRADE_FACTORS.forEach(function (f) { out[f.id] = 1 / RES_TRADE_FACTORS.length; });
      return out;
    }
    RES_TRADE_FACTORS.forEach(function (f) { out[f.id] = out[f.id] / sum; });
    return out;
  }

  function findMatchingResistors(req) {
    var r = req || {};
    var ohms = Math.max(0.1, Number(r.ohms) || 10000);
    var tolPct = Number(r.tolPct) || 1;
    var maxCaseId = r.maxCaseId || 'all';
    var maxCol = maxCaseId !== 'all' ? getCaseById(maxCaseId) : null;
    var maxArea = maxCol ? maxCol.courtyardMm2 : Infinity;
    var tier = r.tier || 'space_l1';
    var multiSourceOnly = Boolean(r.multiSourceOnly);
    var allowArray = Boolean(r.allowArray);
    var allowedFamilies = normalizeAllowedFamilies(r.allowedFamilies);
    var allowedTcrs = normalizeAllowedTcrs(r.allowedTcrs);
    var nw = normalizeResWeights(r.weights);

    var topologies = allowArray ? ['1x', '2s', '2p'] : ['1x'];
    var candidates = [];

    RES_CASES.forEach(function (caseObj) {
      if (!allowedFamilies[caseObj.family || '55342']) return;
      if (caseObj.courtyardMm2 > maxArea) return;
      if (multiSourceOnly && caseObj.vendors.length < 2) return;
      RES_TCRS.forEach(function (tcrObj) {
        if (!allowedTcrs[tcrObj.code]) return;
        if (tolPct < 0.1 && tcrObj.code !== 'Z') return;
        if (tolPct === 0.1 && tcrObj.code !== 'E' && tcrObj.code !== 'H' && tcrObj.code !== 'Z') return;

        topologies.forEach(function (topo) {
          var unitOhms = topo === '2p' ? ohms * 2 : (topo === '2s' ? ohms / 2 : ohms);
          if (!isResistorInQplRange(caseObj, tcrObj.code, unitOhms)) return;
          var cfg = {
            caseId: caseObj.id,
            tcr: tcrObj.code,
            term: r.term || 'T',
            ohms: unitOhms,
            tolPct: tolPct,
            level: r.level || 'T',
            pkg: ''
          };
          var metrics = computeResistorOperatingMetrics(Object.assign({}, cfg, { ohms: ohms }), {
            inputMode: r.inputMode || 'power',
            stressVal: r.stressVal,
            appliedMw: r.appliedMw,
            appliedV: r.appliedV,
            appliedMa: r.appliedMa,
            ambC: r.ambC,
            environment: r.environment || 'vacuum',
            topology: topo,
            tier: tier,
            pulseMw: r.pulseMw,
            pulseMs: r.pulseMs
          });
          if (metrics.deratingStatus === 'FAIL' || metrics.pulseStatus === 'FAIL') return;
          var pinObj = buildRes55342Pin(cfg);

          var tempMarginRatio = clamp((metrics.tierCfg.maxTempC - metrics.hotSpotC) / 50, 0, 1);
          var stressMax = Math.max(metrics.pVsAllowedPct, metrics.vVsAllowedPct);
          var marginScore = clamp(100 - stressMax * 0.65 - (1 - tempMarginRatio) * 18, 10, 100);
          var totalArea = caseObj.courtyardMm2 * metrics.qty;
          var areaScore = clamp(100 - (totalArea / 26.5) * 85 - (metrics.qty > 1 ? 8 : 0), 5, 100);
          var precScore = clamp(100 - (tcrObj.ppm / 300) * 55 - metrics.eolRssPct * 6, 10, 100);
          var pulseScore = clamp(100 - metrics.pulseRatioPct * 0.7, 10, 100);
          var supplyScore = clamp((caseObj.vendors.length / 4) * 100, 25, 100);

          var totalScore = +(
            marginScore * nw.margin +
            areaScore * nw.area +
            precScore * nw.precision +
            pulseScore * nw.pulse +
            supplyScore * nw.supply
          ).toFixed(1);

          candidates.push({
            cfg: cfg,
            topology: topo,
            qty: metrics.qty,
            pin: pinObj.pin,
            caseObj: caseObj,
            tcrObj: tcrObj,
            metrics: metrics,
            vendors: caseObj.vendors.slice(),
            trade: {
              totalScore: totalScore,
              axes: {
                margin: Math.round(marginScore),
                area: Math.round(areaScore),
                precision: Math.round(precScore),
                pulse: Math.round(pulseScore),
                supply: Math.round(supplyScore)
              }
            }
          });
        });
      });
    });

    candidates.sort(function (a, b) { return b.trade.totalScore - a.trade.totalScore; });
    candidates.forEach(function (c, i) { c.rank = i + 1; });
    return candidates;
  }

  function exportResistorTradeCsv(matches) {
    var headers = ['Rank', 'MIL-Spec PIN', 'Case', 'Qty/Topo', 'TCR', 'P_allow (mW)', 'P_stress (%)', 'T_hot (C)', 'EOL RSS (%)', 'EOL WC (%)', 'Noise (dB)', 'RF BW (MHz)', 'Pulse (%)', 'Score'];
    var rows = (matches || []).map(function (c) {
      return [
        c.rank, c.pin, c.caseObj.id, c.qty + 'x ' + c.topology, c.tcrObj.code,
        c.metrics.pAllowedMw, c.metrics.pVsAllowedPct, c.metrics.hotSpotC,
        c.metrics.eolRssPct, c.metrics.eolWorstCasePct, c.metrics.noise.excessNoiseDb,
        c.metrics.rf.rfBandwidthMhz, c.metrics.pulseRatioPct, c.trade.totalScore
      ];
    });
    return [headers.join(',')].concat(rows.map(function (r) { return r.join(','); })).join('\n');
  }

  function exportResistorSummaryMarkdown(cfg, op) {
    var pinObj = buildRes55342Pin(cfg);
    var m = computeResistorOperatingMetrics(cfg, op);
    return [
      '## MIL-PRF-55342 Resistor Analysis — ' + pinObj.pin,
      '',
      '- **Spec:** ' + pinObj.specLabel,
      '- **Operating Status:** ' + m.deratingStatus + ' (P: ' + m.appliedMw + '/' + m.pAllowedMw + ' mW, V: ' + m.appliedV + '/' + m.vAllowed + ' V, T_hot: ' + m.hotSpotC + ' °C in ' + m.environment + ')',
      '- **EOL Drift:** RSS ±' + m.eolRssPct + '% · Worst-Case ±' + m.eolWorstCasePct + '% (' + formatOhmsRes(m.rMinEolOhm) + ' – ' + formatOhmsRes(m.rMaxEolOhm) + ')',
      '- **Noise / RF:** Johnson ' + m.noise.johnsonNvRtHz + ' nV/√Hz · Excess ' + m.noise.excessNoiseDb + ' dB · RF BW (±5%) ' + m.rf.rfBandwidthMhz + ' MHz (' + m.rf.rfBehavior + ')',
      '- **Pulse:** ' + m.pulseRatioPct + '% of ' + m.pulseLimitMw + ' mW limit (' + m.pulseEnergyMj + ' mJ)'
    ].join('\n');
  }

  function buildResistorTradeStudyPdfBytes(req, matches, PdfReportOverride) {
    var Pdf = PdfReportOverride || (typeof globalThis !== 'undefined' && globalThis.PdfReport);
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var r = req || {};
    var list = Array.isArray(matches) ? matches : findMatchingResistors(r);
    var dateStr = new Date().toISOString().slice(0, 10);
    var doc = Pdf.createPdfDoc({
      continuationTitle: 'MIL-PRF-55342 CHIP RESISTOR TRADE STUDY',
      continuationSub: formatOhmsRes(r.ohms || 10000) + ' | ' + dateStr
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;
    var pdfPlain = Pdf.pdfAsciiPlain;
    var wrapLines = Pdf.wrapLines;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 66, '#0f172a');
    doc.fillRect(0, 66, PAGE_W, 3, '#10b981');
    doc.drawText('MIL-PRF-55342 CHIP RESISTOR AEROSPACE TRADE STUDY', MARGIN, 25, 13.0, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain('70->150C Derating | Vacuum Hot-Spot | EOL RSS/WC Drift | Johnson & Excess Noise | RF |Z(f)| | Pulse'), MARGIN, 42, 7.6, 'F1', '#cbd5e1', 'left');
    doc.drawText('Generated: ' + dateStr + '  |  Qualified Candidates: ' + list.length, MARGIN, 55, 7.4, 'F1', '#94a3b8', 'left');
    doc.curY = 80;

    function addLine(txt, font, size, color) {
      var lns = wrapLines(pdfPlain(txt), CONTENT_W - 8, size || 8, font || 'F1');
      doc.ensureSpace(lns.length * (size + 3) + 4);
      lns.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + size, size, font || 'F1', color || '#1e293b', 'left');
        doc.curY += size + 3;
      });
    }

    doc.sectionHeader('1. Input Requirements & Environment');
    addLine('Target: ' + formatOhmsRes(r.ohms || 10000) + ' +/-' + (r.tolPct || 1) + '%  |  Amb: ' + (r.ambC == null ? 85 : r.ambC) + ' deg C (' + (r.environment || 'vacuum') + ')  |  Tier: ' + (r.tier || 'space_l1'), 'F1', 8.0);
    addLine('Pulse: ' + (r.pulseMw || 80) + ' mW / ' + (r.pulseMs || 10) + ' ms  |  Arrays: ' + (r.allowArray ? '1x / 2s / 2p Allowed' : '1x Single Only'), 'F1', 8.0);

    doc.sectionHeader('2. Ranked QPL Candidates');
    if (!list.length) {
      addLine('No MIL-PRF-55342 candidates passed all constraints.', 'F2', 8.2, '#b91c1c');
    } else {
      list.slice(0, 10).forEach(function (c) {
        addLine('#' + c.rank + '  ' + c.pin + '  [' + c.caseObj.id + ' ' + c.qty + 'x ' + c.topology + ' ' + c.tcrObj.code + ']  Score ' + c.trade.totalScore, 'F2', 7.9, '#0f172a');
        addLine('    P ' + c.metrics.pVsAllowedPct + '% | V ' + c.metrics.vVsAllowedPct + '% | T_hot ' + c.metrics.hotSpotC + 'C | EOL RSS +/-' + c.metrics.eolRssPct + '% (WC +/-' + c.metrics.eolWorstCasePct + '%) | Noise ' + c.metrics.noise.excessNoiseDb + 'dB | RF BW ' + c.metrics.rf.rfBandwidthMhz + 'MHz', 'F3', 7.0, '#334155');
      });
    }

    doc.stampFooters('DLA MilSpec Finder  |  MIL-PRF-55342 Trade Study  |  ' + dateStr);
    return doc.buildBytes();
  }

  /* -------------------- Interactive UI State & DOM Rendering -------------------- */

  var uiState = {
    initialized: false,
    matrixSearch: '',
    matrixFilm: 'all',
    compareList: [],
    trade: {
      activeScenario: '',
      ohms: 10000,
      tolPct: 1,
      inputMode: 'power',
      stressVal: 25,
      ambC: 85,
      environment: 'vacuum',
      allowArray: true,
      pulseMw: 80,
      pulseMs: 10,
      maxCaseId: 'all',
      tier: 'space_l1',
      multiSourceOnly: false,
      allowedFamilies: { '55342': true, vpg_30313x: true, vpg_frsm: true },
      allowedTcrs: { E: true, H: true, K: true, M: true, Z: true },
      preset: 'balanced',
      weights: Object.assign({}, RES_TRADE_PRESETS[0].weights)
    },
    builder: {
      caseId: 'RM0603',
      tcr: 'H',
      term: 'T',
      ohms: 10000,
      tolPct: 1,
      level: 'T',
      pkg: ''
    },
    operating: {
      appliedMw: 25,
      ambC: 85,
      environment: 'vacuum',
      tier: 'space_l1',
      pulseMw: 80,
      pulseMs: 10
    }
  };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, String(attrs[k])); });
    }
    return node;
  }

  function renderScenarioBar() {
    var bar = document.getElementById('resmScenarioBar');
    if (!bar) return;
    bar.textContent = '';
    bar.appendChild(el('span', 'capm-toolbar-lbl', 'Aerospace Scenarios:'));
    RES_SCENARIOS.forEach(function (sc) {
      var act = uiState.trade.activeScenario === sc.id;
      var btn = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), sc.label);
      btn.type = 'button';
      btn.setAttribute('data-resm-scenario', sc.id);
      btn.addEventListener('click', function () {
        uiState.trade.activeScenario = sc.id;
        uiState.trade.ohms = sc.ohms;
        uiState.trade.tolPct = sc.tolPct;
        uiState.trade.inputMode = sc.inputMode;
        uiState.trade.stressVal = sc.stressVal;
        uiState.trade.ambC = sc.ambC;
        uiState.trade.environment = sc.env;
        uiState.trade.allowArray = sc.allowArray;
        uiState.trade.pulseMw = sc.pulseMw;
        uiState.trade.pulseMs = sc.pulseMs;
        uiState.trade.tier = sc.tier;
        uiState.trade.preset = sc.preset;
        var pr = RES_TRADE_PRESETS.filter(function (p) { return p.id === sc.preset; })[0];
        if (pr) uiState.trade.weights = Object.assign({}, pr.weights);
        syncTradeInputsFromState();
        renderScenarioBar();
        renderTradeControls();
        renderTradeResults();
      });
      bar.appendChild(btn);
    });
  }

  function syncTradeInputsFromState() {
    var t = uiState.trade;
    var map = [
      ['resmFindOhms', t.ohms],
      ['resmFindTol', t.tolPct],
      ['resmFindInputMode', t.inputMode],
      ['resmFindStressVal', t.stressVal],
      ['resmFindAmbC', t.ambC],
      ['resmFindEnv', t.environment],
      ['resmFindPulseMw', t.pulseMw],
      ['resmFindPulseMs', t.pulseMs],
      ['resmFindMaxCase', t.maxCaseId],
      ['resmFindTier', t.tier]
    ];
    map.forEach(function (pair) {
      var n = document.getElementById(pair[0]);
      if (n) n.value = String(pair[1]);
    });
    var arrChk = document.getElementById('resmFindAllowArray');
    if (arrChk) arrChk.checked = Boolean(t.allowArray);
    var msChk = document.getElementById('resmFindMulti');
    if (msChk) msChk.checked = Boolean(t.multiSourceOnly);
    var lbl = document.getElementById('resmFindStressLbl');
    if (lbl) {
      lbl.textContent = t.inputMode === 'voltage' ? 'Applied Voltage (V)' : (t.inputMode === 'current' ? 'Applied Current (mA)' : 'Applied Power (mW)');
    }
  }

  function renderMatrixTable() {
    var tbody = document.getElementById('resmMatrixBody');
    if (!tbody) return;
    tbody.textContent = '';

    var q = (uiState.matrixSearch || '').trim().toLowerCase();
    RES_CASES.forEach(function (c) {
      var isVpgCase = c.family === 'vpg_30313x' || c.family === 'vpg_frsm';
      if (uiState.matrixFilm === 'foil' && !isVpgCase) return;
      if ((uiState.matrixFilm === 'thin' || uiState.matrixFilm === 'thick') && isVpgCase) return;
      if (q && (c.id + ' ' + c.slash + ' ' + c.family + ' ' + c.p70Mw + 'mw').toLowerCase().indexOf(q) === -1) return;
      var tr = document.createElement('tr');
      var idTd = el('td', null, null);
      idTd.appendChild(el('strong', null, c.id));
      var subTxt = isVpgCase
        ? ((c.family === 'vpg_frsm' ? c.slash + ' Z1-Foil' : '30313x Z-Foil (' + c.slash + ')') + ' · θ=' + c.thetaJbCW + ' °C/W')
        : ('55342/' + c.slash + ' · θ=' + c.thetaJbCW + ' °C/W · ' + c.lenMm.toFixed(1) + '×' + c.widMm.toFixed(1) + ' mm');
      idTd.appendChild(el('div', 'capm-case-sub', subTxt));
      tr.appendChild(idTd);
      tr.appendChild(el('td', null, c.p70Mw + ' mW / ' + c.vMax + ' V'));
      tr.appendChild(el('td', null, c.courtyardMm2 + ' mm²'));

      RES_TCRS.forEach(function (t) {
        var td = document.createElement('td');
        var isFoilCol = t.code === 'Z';
        var isThin = t.code === 'E' || t.code === 'H';
        if ((isVpgCase && !isFoilCol) || (!isVpgCase && isFoilCol) ||
          (uiState.matrixFilm === 'thin' && !isThin) ||
          (uiState.matrixFilm === 'thick' && isThin)) {
          td.appendChild(el('span', 'capm-case-sub', '—'));
          tr.appendChild(td);
          return;
        }
        var lo = isFoilCol ? c.minOhmFoil : (isThin ? c.minOhmThin : c.minOhmThick);
        var hi = isFoilCol ? c.maxOhmFoil : (isThin ? c.maxOhmThin : c.maxOhmThick);
        var btn = el('button', 'resm-matrix-btn' + (uiState.builder.caseId === c.id && uiState.builder.tcr === t.code ? ' is-selected' : ''), formatOhmsRes(lo) + ' – ' + formatOhmsRes(hi));
        btn.type = 'button';
        btn.addEventListener('click', function () {
          uiState.builder.caseId = c.id;
          uiState.builder.tcr = t.code;
          if (!isResistorInQplRange(c, t.code, uiState.builder.ohms)) {
            uiState.builder.ohms = Math.max(lo, Math.min(hi, 1000));
          }
          renderBuilderSection();
          renderMatrixTable();
        });
        td.appendChild(btn);
        tr.appendChild(td);
      });

      var vTd = el('td', null, null);
      var vWrap = el('span', 'resm-chip-vendors');
      c.vendors.forEach(function (vk) {
        vWrap.appendChild(el('span', 'resm-v-badge resm-v-' + vk, RES_VENDORS[vk].code));
      });
      vTd.appendChild(vWrap);
      tr.appendChild(vTd);
      tbody.appendChild(tr);
    });
  }

  function renderTradeControls() {
    var host = document.getElementById('resmTradeControls');
    if (!host) return;
    host.textContent = '';

    var famRow = el('div', 'capm-family-filter-row');
    famRow.id = 'resmFamilyBar';
    famRow.appendChild(el('span', 'capm-toolbar-lbl', 'Allowed Families:'));
    var effFams = normalizeAllowedFamilies(uiState.trade.allowedFamilies);
    var famActive = 0;
    RES_FAMILIES.forEach(function (f) {
      var on = effFams[f.id] !== false;
      if (on) famActive += 1;
      var btn = el('button', 'capm-family-pill ' + f.badgeClass + (on ? ' is-active' : ' is-excluded'), (on ? '✓ ' : '✕ ') + f.shortLabel);
      btn.type = 'button';
      btn.setAttribute('data-resm-family', f.id);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.addEventListener('click', function () {
        uiState.trade.allowedFamilies[f.id] = !on;
        renderTradeControls();
        renderTradeResults();
      });
      famRow.appendChild(btn);
    });
    famRow.appendChild(el('span', 'capm-family-count', famActive + ' / ' + RES_FAMILIES.length + ' active'));
    if (famActive < RES_FAMILIES.length) {
      var famRst = el('button', 'export-button', 'Enable All');
      famRst.type = 'button';
      famRst.setAttribute('data-resm-family-reset', '1');
      famRst.addEventListener('click', function () {
        uiState.trade.allowedFamilies = { '55342': true, vpg_30313x: true, vpg_frsm: true };
        renderTradeControls();
        renderTradeResults();
      });
      famRow.appendChild(famRst);
    }
    host.appendChild(famRow);

    var tcrRow = el('div', 'capm-family-filter-row');
    tcrRow.id = 'resmTcrBar';
    tcrRow.appendChild(el('span', 'capm-toolbar-lbl', 'Allowed TCRs:'));
    var effTcrs = normalizeAllowedTcrs(uiState.trade.allowedTcrs);
    var activeCount = 0;
    RES_TCRS.forEach(function (t) {
      var on = effTcrs[t.code] !== false;
      if (on) activeCount += 1;
      var btn = el('button', 'capm-family-pill ' + (t.code === 'Z' ? 'resm-family-vpg' : 'capm-spec-32535') + (on ? ' is-active' : ' is-excluded'), (on ? '✓ ' : '✕ ') + t.short);
      btn.type = 'button';
      btn.setAttribute('data-resm-tcr', t.code);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.addEventListener('click', function () {
        uiState.trade.allowedTcrs[t.code] = !on;
        renderTradeControls();
        renderTradeResults();
      });
      tcrRow.appendChild(btn);
    });
    tcrRow.appendChild(el('span', 'capm-family-count', activeCount + ' / ' + RES_TCRS.length + ' active'));
    if (activeCount < RES_TCRS.length) {
      var rstBtn = el('button', 'export-button', 'Enable All');
      rstBtn.type = 'button';
      rstBtn.setAttribute('data-resm-tcr-reset', '1');
      rstBtn.addEventListener('click', function () {
        uiState.trade.allowedTcrs = { E: true, H: true, K: true, M: true, Z: true };
        renderTradeControls();
        renderTradeResults();
      });
      tcrRow.appendChild(rstBtn);
    }
    host.appendChild(tcrRow);

    var presetRow = el('div', 'capm-trade-presets');
    presetRow.appendChild(el('span', 'capm-toolbar-lbl', 'Trade Study Priority:'));
    RES_TRADE_PRESETS.forEach(function (pr) {
      var act = uiState.trade.preset === pr.id;
      var btn = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), pr.label);
      btn.type = 'button';
      btn.setAttribute('data-resm-preset', pr.id);
      btn.setAttribute('aria-pressed', act ? 'true' : 'false');
      btn.addEventListener('click', function () {
        uiState.trade.preset = pr.id;
        uiState.trade.weights = Object.assign({}, pr.weights);
        renderTradeControls();
        renderTradeResults();
      });
      presetRow.appendChild(btn);
    });
    host.appendChild(presetRow);

    var sliders = el('div', 'capm-trade-sliders');
    var nw = normalizeResWeights(uiState.trade.weights);
    RES_TRADE_FACTORS.forEach(function (f) {
      var box = el('label', 'capm-trade-slider-item');
      var head = el('div', 'capm-trade-slider-head');
      var lbl = el('span', 'capm-trade-slider-lbl');
      var dot = el('span', 'capm-trade-dot');
      dot.style.backgroundColor = f.color;
      lbl.appendChild(dot);
      lbl.appendChild(document.createTextNode(f.shortLabel));
      var pct = el('span', 'capm-trade-pct', Math.round(nw[f.id] * 100) + '%');
      head.appendChild(lbl);
      head.appendChild(pct);
      box.appendChild(head);

      var rng = document.createElement('input');
      rng.type = 'range';
      rng.min = '0';
      rng.max = '100';
      rng.step = '5';
      rng.value = String(uiState.trade.weights[f.id] == null ? 20 : uiState.trade.weights[f.id]);
      rng.setAttribute('data-resm-weight', f.id);
      rng.addEventListener('input', function () {
        uiState.trade.weights[f.id] = Number(rng.value) || 0;
        uiState.trade.preset = 'custom';
        pct.textContent = Math.round(normalizeResWeights(uiState.trade.weights)[f.id] * 100) + '%';
        renderTradeResults();
      });
      box.appendChild(rng);
      sliders.appendChild(box);
    });
    host.appendChild(sliders);
  }

  function renderTradeVisuals(matches) {
    var box = document.getElementById('resmTradeVisuals');
    if (!box) return;
    box.textContent = '';
    var top3 = (matches || []).slice(0, 3);
    if (!top3.length) return;

    var colors = ['#10b981', '#38bdf8', '#f59e0b'];

    // 1. Radar SVG
    var radCard = el('div', 'capm-trade-visual-card');
    radCard.appendChild(el('h4', 'capm-trade-visual-title', 'Top-3 Multi-Axis Trade Radar'));
    var rSvg = svgEl('svg', { viewBox: '0 0 260 220', class: 'resm-radar-svg', role: 'img', 'aria-label': 'Top 3 resistor trade study radar' });
    var cx = 130;
    var cy = 112;
    var R = 74;
    [0.33, 0.66, 1].forEach(function (frac) {
      var pts = [];
      for (var k = 0; k < 5; k += 1) {
        var a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        pts.push((cx + Math.cos(a) * R * frac).toFixed(1) + ',' + (cy + Math.sin(a) * R * frac).toFixed(1));
      }
      rSvg.appendChild(svgEl('polygon', { points: pts.join(' '), fill: 'none', stroke: 'rgba(148,163,184,0.28)', 'stroke-width': '1' }));
    });
    RES_TRADE_FACTORS.forEach(function (f, k) {
      var a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
      rSvg.appendChild(svgEl('line', { x1: cx, y1: cy, x2: (cx + Math.cos(a) * R).toFixed(1), y2: (cy + Math.sin(a) * R).toFixed(1), stroke: 'rgba(148,163,184,0.24)', 'stroke-width': '1' }));
      var lbl = svgEl('text', { x: (cx + Math.cos(a) * (R + 16)).toFixed(1), y: (cy + Math.sin(a) * (R + 14) + 3).toFixed(1), 'text-anchor': 'middle', fill: 'currentColor', 'font-size': '9.5' });
      lbl.textContent = f.shortLabel;
      rSvg.appendChild(lbl);
    });
    top3.forEach(function (c, idx) {
      var pts = RES_TRADE_FACTORS.map(function (f, k) {
        var a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        var v = clamp((c.trade.axes[f.id] || 0) / 100, 0.05, 1);
        return (cx + Math.cos(a) * R * v).toFixed(1) + ',' + (cy + Math.sin(a) * R * v).toFixed(1);
      }).join(' ');
      rSvg.appendChild(svgEl('polygon', { points: pts, fill: colors[idx], 'fill-opacity': idx === 0 ? '0.22' : '0.10', stroke: colors[idx], 'stroke-width': idx === 0 ? '2.2' : '1.5' }));
    });
    radCard.appendChild(rSvg);
    box.appendChild(radCard);

    // 2. RF |Z(f)| / R SVG (1 MHz - 10 GHz)
    var rfCard = el('div', 'capm-trade-visual-card');
    rfCard.appendChild(el('h4', 'capm-trade-visual-title', 'RF Parasitic |Z(f)| / R (1 MHz–10 GHz)'));
    var rfSvg = svgEl('svg', { viewBox: '0 0 320 220', class: 'resm-rf-svg', role: 'img', 'aria-label': 'Resistor RF parasitic impedance ratio' });
    var PL = 38;
    var PR = 12;
    var PT = 14;
    var PB = 26;
    var pw = 320 - PL - PR;
    var ph = 220 - PT - PB;
    function rx(fHz) { return PL + ((Math.log10(Math.max(1e6, fHz)) - 6) / 4) * pw; }
    function ry(ratio) { return PT + (1 - (clamp(Math.log10(Math.max(0.1, ratio)), -1, 1) + 1) / 2) * ph; }
    [0.2, 0.5, 1, 2, 5].forEach(function (rv) {
      var y = ry(rv);
      rfSvg.appendChild(svgEl('line', { x1: PL, y1: y, x2: 320 - PR, y2: y, stroke: rv === 1 ? 'rgba(16,185,129,0.45)' : 'rgba(148,163,184,0.22)', 'stroke-width': '1' }));
      var t = svgEl('text', { x: PL - 5, y: y + 3, 'text-anchor': 'end', fill: 'currentColor', 'font-size': '9' });
      t.textContent = rv + '×R';
      rfSvg.appendChild(t);
    });
    [1e6, 1e7, 1e8, 1e9, 1e10].forEach(function (fHz, fi) {
      var x = rx(fHz);
      var t = svgEl('text', { x: x, y: 212, 'text-anchor': 'middle', fill: 'currentColor', 'font-size': '9' });
      t.textContent = ['1M', '10M', '100M', '1G', '10G'][fi];
      rfSvg.appendChild(t);
    });
    top3.forEach(function (c, idx) {
      var pts = c.metrics.rf.curve.map(function (pt) { return rx(pt.freqHz).toFixed(1) + ',' + ry(pt.ratioToR).toFixed(1); }).join(' ');
      rfSvg.appendChild(svgEl('polyline', { fill: 'none', stroke: colors[idx], 'stroke-width': idx === 0 ? '2.2' : '1.6', points: pts }));
    });
    rfCard.appendChild(rfSvg);
    box.appendChild(rfCard);

    // 3. Pulse Power Envelope SVG (0.1 ms - 1000 ms)
    var pCard = el('div', 'capm-trade-visual-card');
    pCard.appendChild(el('h4', 'capm-trade-visual-title', 'Single-Pulse Power Limit (0.1–1000 ms)'));
    var pSvg = svgEl('svg', { viewBox: '0 0 320 220', class: 'resm-pulse-svg', role: 'img', 'aria-label': 'Resistor pulse power envelope' });
    var maxPMw = Math.max(100, uiState.trade.pulseMw * 1.4);
    top3.forEach(function (c) {
      c.metrics.pulseCurve.forEach(function (pt) { if (pt.limitMw > maxPMw) maxPMw = pt.limitMw; });
    });
    function pxX(ms) { return PL + ((Math.log10(clamp(ms, 0.1, 1000)) + 1) / 4) * pw; }
    function pyP(mw) { return PT + (1 - clamp(Math.log10(Math.max(10, mw)) / Math.log10(maxPMw * 1.15), 0.05, 1)) * ph; }
    [0.1, 1, 10, 100, 1000].forEach(function (ms) {
      var x = pxX(ms);
      pSvg.appendChild(svgEl('line', { x1: x, y1: PT, x2: x, y2: 220 - PB, stroke: 'rgba(148,163,184,0.18)', 'stroke-width': '1' }));
      var t = svgEl('text', { x: x, y: 212, 'text-anchor': 'middle', fill: 'currentColor', 'font-size': '9' });
      t.textContent = ms + 'ms';
      pSvg.appendChild(t);
    });
    top3.forEach(function (c, idx) {
      var pts = c.metrics.pulseCurve.map(function (pt) { return pxX(pt.ms).toFixed(1) + ',' + pyP(pt.limitMw).toFixed(1); }).join(' ');
      pSvg.appendChild(svgEl('polyline', { fill: 'none', stroke: colors[idx], 'stroke-width': idx === 0 ? '2.2' : '1.6', points: pts }));
    });
    pSvg.appendChild(svgEl('circle', { cx: pxX(uiState.trade.pulseMs), cy: pyP(Math.max(10, uiState.trade.pulseMw)), r: '4.5', fill: '#ef4444', stroke: '#ffffff', 'stroke-width': '1.4' }));
    pCard.appendChild(pSvg);
    box.appendChild(pCard);
  }

  function pinCompareCandidate(c) {
    if (!c) return;
    if (uiState.compareList.some(function (x) { return x.pin === c.pin && x.topology === c.topology; })) return;
    if (uiState.compareList.length >= 4) uiState.compareList.shift();
    uiState.compareList.push(c);
    renderCompareTray();
  }

  function renderCompareTray() {
    var tbody = document.getElementById('resmCompareBody');
    var countEl = document.getElementById('resmCompareCount');
    if (countEl) countEl.textContent = uiState.compareList.length + ' / 4';
    if (!tbody) return;
    tbody.textContent = '';
    if (!uiState.compareList.length) {
      var trE = document.createElement('tr');
      var tdE = el('td', 'capm-case-sub', 'Pin candidates from the trade study above to compare P_allow, hot-spot temperature, EOL RSS/WC drift, noise, and RF bandwidth side-by-side.');
      tdE.colSpan = 9;
      trE.appendChild(tdE);
      tbody.appendChild(trE);
      return;
    }
    uiState.compareList.forEach(function (c, idx) {
      var tr = document.createElement('tr');
      var pTd = el('td', null, null);
      pTd.appendChild(el('code', null, c.pin));
      tr.appendChild(pTd);
      tr.appendChild(el('td', null, c.caseObj.id + ' (' + c.qty + '× ' + c.topology + ')'));
      tr.appendChild(el('td', null, c.metrics.pAllowedMw + ' mW (' + c.metrics.pVsAllowedPct + '%)'));
      tr.appendChild(el('td', null, c.metrics.hotSpotC + ' °C'));
      tr.appendChild(el('td', null, '±' + c.metrics.eolRssPct + '% / ±' + c.metrics.eolWorstCasePct + '%'));
      tr.appendChild(el('td', null, c.metrics.noise.excessNoiseDb + ' dB'));
      tr.appendChild(el('td', null, c.metrics.rf.rfBandwidthMhz + ' MHz'));
      tr.appendChild(el('td', null, c.metrics.pulseRatioPct + '%'));
      var actTd = el('td', null, null);
      var rmBtn = el('button', 'export-button', 'Remove');
      rmBtn.type = 'button';
      rmBtn.addEventListener('click', function () {
        uiState.compareList.splice(idx, 1);
        renderCompareTray();
      });
      actTd.appendChild(rmBtn);
      tr.appendChild(actTd);
      tbody.appendChild(tr);
    });
  }

  function renderTradeResults() {
    var out = document.getElementById('resmTradeResults');
    if (!out) return;
    out.textContent = '';

    var matches = findMatchingResistors(uiState.trade);
    renderTradeVisuals(matches);

    if (!matches.length) {
      out.appendChild(el('p', 'precap-empty', 'No MIL-PRF-55342 QPL resistors pass these power, voltage, thermal, pulse, and TCR constraints. Try enabling 2s/2p arrays, increasing Max Case Size, or re-enabling excluded TCR classes.'));
      return;
    }

    matches.slice(0, 9).forEach(function (hit, idx) {
      var card = el('article', 'capm-finder-card' + (idx === 0 ? ' is-winner' : ''));
      var top = el('div', 'capm-finder-head');
      var leftHead = el('span', 'capm-finder-head');
      leftHead.appendChild(el('span', 'capm-finder-rank', '#' + hit.rank + ' · ' + hit.trade.totalScore));
      if (hit.qty > 1) {
        leftHead.appendChild(el('span', 'capm-finder-par-badge', hit.qty + '× ' + (hit.topology === '2s' ? 'Series' : 'Parallel')));
      }
      leftHead.appendChild(el('span', 'capm-legend-pill ' + (hit.caseObj.family === '55342' ? 'capm-spec-32535' : 'resm-family-vpg'), hit.caseObj.id + ' · ' + hit.tcrObj.code));
      top.appendChild(leftHead);
      var vWrap = el('span', 'resm-chip-vendors');
      hit.vendors.forEach(function (vk) {
        vWrap.appendChild(el('span', 'resm-v-badge resm-v-' + vk, RES_VENDORS[vk].code));
      });
      top.appendChild(vWrap);
      card.appendChild(top);

      card.appendChild(el('code', 'capm-finder-pin', hit.pin));
      card.appendChild(el('span', 'capm-finder-fit-badge', 'P: ' + hit.metrics.pVsAllowedPct + '% · T_hot ' + hit.metrics.hotSpotC + '°C · RSS ±' + hit.metrics.eolRssPct + '%'));

      card.appendChild(el('p', 'capm-finder-meta',
        'V ' + hit.metrics.vVsAllowedPct + '% · Pulse ' + hit.metrics.pulseRatioPct + '% · RF BW ' + hit.metrics.rf.rfBandwidthMhz + ' MHz · Noise ' + hit.metrics.noise.excessNoiseDb + ' dB'));

      var actRow = el('div', 'capm-finder-actions');
      var loadBtn = el('button', 'saved-link-add', 'Load in Builder ↓');
      loadBtn.type = 'button';
      loadBtn.addEventListener('click', function () {
        uiState.builder = Object.assign({}, hit.cfg);
        uiState.operating.appliedMw = hit.metrics.appliedMw;
        uiState.operating.ambC = uiState.trade.ambC;
        uiState.operating.environment = uiState.trade.environment;
        uiState.operating.tier = uiState.trade.tier;
        uiState.operating.pulseMw = uiState.trade.pulseMw;
        uiState.operating.pulseMs = uiState.trade.pulseMs;
        renderBuilderSection();
        renderMatrixTable();
        var sec = document.getElementById('resmBuilderSection');
        if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      var pinBtn = el('button', 'export-button', '+ Compare');
      pinBtn.type = 'button';
      pinBtn.addEventListener('click', function () { pinCompareCandidate(hit); });
      actRow.appendChild(loadBtn);
      actRow.appendChild(pinBtn);
      card.appendChild(actRow);
      out.appendChild(card);
    });
  }

  function renderDeratingCurveSvg(metrics, ambC) {
    var wrap = document.getElementById('resmOpCurveWrap');
    if (!wrap) return;
    wrap.textContent = '';

    var W = 400;
    var H = 195;
    var PL = 42;
    var PR = 14;
    var PT = 16;
    var PB = 28;
    var pw = W - PL - PR;
    var ph = H - PT - PB;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'capm-op-svg', role: 'img', 'aria-label': 'MIL-PRF-55342 70C to 150C power derating curve' });

    function tx(t) { return PL + (clamp(t, 0, 150) / 150) * pw; }
    function py(pct) { return PT + (1 - clamp(pct, 0, 100) / 100) * ph; }

    [0, 25, 50, 75, 100].forEach(function (yPct) {
      var y = py(yPct);
      svg.appendChild(svgEl('line', { x1: PL, y1: y, x2: W - PR, y2: y, stroke: 'rgba(148,163,184,0.22)', 'stroke-width': '1' }));
      var lbl = svgEl('text', { x: PL - 6, y: y + 3, 'text-anchor': 'end', fill: 'currentColor', 'font-size': '9.5' });
      lbl.textContent = yPct + '%';
      svg.appendChild(lbl);
    });
    [0, 50, 70, 100, 125, 150].forEach(function (tC) {
      var x = tx(tC);
      var lbl = svgEl('text', { x: x, y: H - 8, 'text-anchor': 'middle', fill: 'currentColor', 'font-size': '9.5' });
      lbl.textContent = tC + '°C';
      svg.appendChild(lbl);
    });

    var ratedPts = metrics.deratingCurve.map(function (pt) { return tx(pt.tempC).toFixed(1) + ',' + py(pt.ratedPct).toFixed(1); }).join(' ');
    var allowPts = metrics.deratingCurve.map(function (pt) { return tx(pt.tempC).toFixed(1) + ',' + py(pt.allowedPct).toFixed(1); }).join(' ');
    svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#64748b', 'stroke-width': '1.8', 'stroke-dasharray': '4 3', points: ratedPts }));
    svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#10b981', 'stroke-width': '2.4', points: allowPts }));

    var opPctOfP70 = metrics.p70Mw > 0 ? (metrics.appliedMw / metrics.p70Mw) * 100 : 0;
    var dotColor = metrics.deratingStatus === 'FAIL' ? '#ef4444' : (metrics.deratingStatus === 'MARGINAL' ? '#f59e0b' : '#38bdf8');
    svg.appendChild(svgEl('circle', { cx: tx(metrics.hotSpotC), cy: py(opPctOfP70), r: '5', fill: dotColor, stroke: '#ffffff', 'stroke-width': '1.5' }));
    wrap.appendChild(svg);
  }

  function renderBuilderSection() {
    var b = uiState.builder;
    var pinObj = buildRes55342Pin(b);
    var m = computeResistorOperatingMetrics(b, uiState.operating);

    var specLbl = document.getElementById('resmPinSpecLabel');
    if (specLbl) specLbl.textContent = pinObj.specLabel;
    var pinOut = document.getElementById('resmPinOutput');
    if (pinOut) pinOut.textContent = pinObj.pin;

    var segWrap = document.getElementById('resmPinSegments');
    if (segWrap) {
      segWrap.textContent = '';
      pinObj.segments.forEach(function (seg) {
        var tile = el('div', 'decoder-segment tone-' + (seg.tone || 'blue'));
        tile.appendChild(el('span', 'decoder-segment-code', seg.code));
        tile.appendChild(el('span', 'decoder-segment-label', seg.label));
        segWrap.appendChild(tile);
      });
    }

    var tele = document.getElementById('resmOpTelemetry');
    if (tele) {
      tele.textContent = '';
      [
        ['Derating Status', m.deratingStatus + ' (T_hot ' + m.hotSpotC + '°C)', m.deratingStatus === 'PASS' ? 'is-pass' : (m.deratingStatus === 'MARGINAL' ? 'is-marginal' : 'is-fail')],
        ['Power Stress', m.appliedMw + ' / ' + m.pAllowedMw + ' mW (' + m.pVsAllowedPct + '%)', ''],
        ['Voltage / RCWV', m.appliedV + ' V / ' + m.rcwvLimitV + ' V', ''],
        ['Pulse / Energy', m.pulseRatioPct + '% (' + m.pulseEnergyMj + ' / ' + m.pulseLimitMj + ' mJ)', m.pulseStatus === 'PASS' ? 'is-pass' : (m.pulseStatus === 'MARGINAL' ? 'is-marginal' : 'is-fail')],
        ['EOL Drift (RSS / WC)', '±' + m.eolRssPct + '% / ±' + m.eolWorstCasePct + '%', ''],
        ['Noise & RF BW', m.noise.johnsonNvRtHz + ' nV/√Hz · ' + m.noise.excessNoiseDb + ' dB · ' + m.rf.rfBandwidthMhz + ' MHz', '']
      ].forEach(function (item) {
        var card = el('div', 'derating-stat-card');
        card.appendChild(el('span', null, item[0]));
        var st = el('strong', item[2], item[1]);
        card.appendChild(st);
        tele.appendChild(card);
      });
    }

    var warnBox = document.getElementById('resmOpWarnings');
    if (warnBox) {
      warnBox.textContent = '';
      m.warnings.forEach(function (w) {
        warnBox.appendChild(el('div', 'capm-op-warning', '⚠ ' + w));
      });
    }

    var eolBox = document.getElementById('resmEolBreakdown');
    if (eolBox) {
      eolBox.textContent = '';
      var eb = m.eolBreakdown;
      var tbl = el('table', 'cheat-sheet-table resm-eol-table');
      var th = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Init Tol', 'TCR ΔT', 'Solder Heat', 'Life / Moisture', 'VCR', 'RSS Total', 'Worst-Case', 'EOL Span'].forEach(function (h) {
        hr.appendChild(el('th', null, h));
      });
      th.appendChild(hr);
      tbl.appendChild(th);
      var tb = document.createElement('tbody');
      var dr = document.createElement('tr');
      [
        '±' + eb.initTolPct + '%', '±' + eb.tcrDriftPct + '%', '±' + eb.solderingPct + '%',
        '±' + eb.lifeMoisturePct + '%', '±' + eb.vcrDriftPct + '%',
        '±' + m.eolRssPct + '%', '±' + m.eolWorstCasePct + '%',
        formatOhmsRes(m.rMinEolOhm) + ' – ' + formatOhmsRes(m.rMaxEolOhm)
      ].forEach(function (v) { dr.appendChild(el('td', null, v)); });
      tb.appendChild(dr);
      tbl.appendChild(tb);
      eolBox.appendChild(tbl);
    }

    renderDeratingCurveSvg(m, uiState.operating.ambC);

    var selCase = getCaseById(b.caseId);
    var vGrid = document.getElementById('resmVendorXrefs');
    if (vGrid) {
      vGrid.textContent = '';
      selCase.vendors.forEach(function (vk) {
        var v = RES_VENDORS[vk];
        var card = el('article', 'capm-vendor-card');
        var head = el('div', 'capm-vendor-head');
        head.appendChild(el('span', 'resm-v-badge resm-v-' + vk, v.code));
        head.appendChild(el('strong', null, v.name));
        card.appendChild(head);
        card.appendChild(el('p', 'capm-vendor-pn', (selCase.family === '55342' ? 'QPL Qualified: ' + selCase.id + ' (55342/' + selCase.slash + ')' : 'Ultra-Precision Foil: ' + selCase.id + ' (' + selCase.slash + ')') + ' · ' + pinObj.pin));
        if (vk === 'vpg') {
          var linksRow = el('div', 'official-source-links');
          var ds1 = el('a', null, 'VPG Product 1459 Datasheet ↗');
          ds1.href = v.datasheetUrl;
          ds1.target = '_blank';
          ds1.rel = 'noopener noreferrer';
          var ds2 = el('a', null, 'VPG 30313x.pdf ↗');
          ds2.href = v.legacyUrl;
          ds2.target = '_blank';
          ds2.rel = 'noopener noreferrer';
          linksRow.appendChild(ds1);
          linksRow.appendChild(ds2);
          card.appendChild(linksRow);
        }
        vGrid.appendChild(card);
      });
    }

    var syncMap = [
      ['resmBuildCase', b.caseId],
      ['resmBuildTcr', b.tcr],
      ['resmBuildTerm', b.term],
      ['resmBuildTol', String(b.tolPct)],
      ['resmBuildLevel', b.level],
      ['resmBuildPkg', b.pkg]
    ];
    syncMap.forEach(function (p) {
      var sel = document.getElementById(p[0]);
      if (sel && String(sel.value) !== p[1]) sel.value = p[1];
    });
    var ohEl = document.getElementById('resmBuildOhms');
    if (ohEl && Number(ohEl.value) !== b.ohms) ohEl.value = String(b.ohms);

    if (typeof document !== 'undefined' && typeof CustomEvent === 'function') {
      document.dispatchEvent(new CustomEvent('resm:selection-changed'));
    }
  }

  function populateBuilderSelects() {
    function fill(id, items, getVal, getLbl) {
      var sel = document.getElementById(id);
      if (!sel || sel.options.length) return;
      items.forEach(function (it) {
        var opt = document.createElement('option');
        opt.value = getVal(it);
        opt.textContent = getLbl(it);
        sel.appendChild(opt);
      });
    }
    fill('resmBuildCase', RES_CASES, function (c) { return c.id; }, function (c) {
      return c.family === '55342'
        ? (c.id + ' (55342/' + c.slash + ' · ' + c.p70Mw + ' mW)')
        : (c.id + ' (' + c.slash + ' · VPG Foil · ' + c.p70Mw + ' mW)');
    });
    fill('resmBuildTcr', RES_TCRS, function (t) { return t.code; }, function (t) { return t.label; });
    fill('resmBuildTerm', RES_TERMS, function (t) { return t.code; }, function (t) { return t.label; });
    fill('resmBuildTol', RES_TOLS, function (t) { return String(t.pct); }, function (t) { return t.label; });
    fill('resmBuildLevel', RES_LEVELS, function (l) { return l.code; }, function (l) { return l.label; });
    fill('resmBuildPkg', RES_PKGS, function (p) { return p.code; }, function (p) { return p.label; });
    var maxCaseSel = document.getElementById('resmFindMaxCase');
    if (maxCaseSel && maxCaseSel.options.length <= 1) {
      RES_CASES.forEach(function (c) {
        var opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = '<= ' + c.id + ' (' + c.p70Mw + ' mW)';
        maxCaseSel.appendChild(opt);
      });
    }
  }

  function getDossierSnapshot() {
    var matches = findMatchingResistors(uiState.trade);
    var pinObj = buildRes55342Pin(uiState.builder);
    var op = computeResistorOperatingMetrics(uiState.builder, uiState.operating);
    var effTcrs = normalizeAllowedTcrs(uiState.trade.allowedTcrs);
    var excludedTcrs = RES_TCRS.filter(function (t) { return !effTcrs[t.code]; }).map(function (t) { return t.code; });
    return {
      request: Object.assign({}, uiState.trade, { excludedTcrs: excludedTcrs }),
      winner: matches[0] || null,
      candidates: matches.slice(0, 5),
      totalMatches: matches.length,
      builderPin: pinObj.pin,
      operatingMetrics: op
    };
  }

  function getCurrentSelection() {
    var caseObj = getCaseById(uiState.builder.caseId);
    return {
      builder: Object.assign({}, uiState.builder, { pkg3dId: caseObj.pkg3dId }),
      operating: Object.assign({}, uiState.operating)
    };
  }

  function loadBuilderConfig(cfg, op) {
    if (cfg && typeof cfg === 'object') {
      Object.assign(uiState.builder, cfg);
    }
    if (op && typeof op === 'object') {
      Object.assign(uiState.operating, op);
      var opMap = [
        ['resmOpPowerMw', String(uiState.operating.appliedMw)],
        ['resmOpAmbC', String(uiState.operating.ambC)],
        ['resmOpEnv', uiState.operating.environment],
        ['resmOpPulseMw', String(uiState.operating.pulseMw)],
        ['resmOpTier', uiState.operating.tier]
      ];
      opMap.forEach(function (pair) {
        var elNode = typeof document !== 'undefined' ? document.getElementById(pair[0]) : null;
        if (elNode && String(elNode.value) !== pair[1]) elNode.value = pair[1];
      });
    }
    renderBuilderSection();
  }

  function downloadBlob(content, mime, filename, btn, feedback) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    if (btn) {
      var orig = btn.textContent;
      btn.textContent = feedback;
      setTimeout(function () { btn.textContent = orig; }, 1400);
    }
  }

  function initResDatasheet() {
    if (uiState.initialized) {
      renderMatrixTable();
      renderScenarioBar();
      renderTradeControls();
      renderTradeResults();
      renderBuilderSection();
      renderCompareTray();
      return;
    }
    uiState.initialized = true;
    populateBuilderSelects();

    var mSearch = document.getElementById('resmMatrixSearch');
    if (mSearch) mSearch.addEventListener('input', function () { uiState.matrixSearch = mSearch.value; renderMatrixTable(); });
    var mFilm = document.getElementById('resmMatrixFilmFilter');
    if (mFilm) mFilm.addEventListener('change', function () { uiState.matrixFilm = mFilm.value; renderMatrixTable(); });

    function bindTrade(id, evt, fn) {
      var node = document.getElementById(id);
      if (!node) return;
      node.addEventListener(evt, function () {
        uiState.trade.activeScenario = '';
        fn(node);
        syncTradeInputsFromState();
        renderScenarioBar();
        renderTradeResults();
      });
    }
    bindTrade('resmFindOhms', 'input', function (n) { uiState.trade.ohms = Math.max(0.1, Number(n.value) || 100); });
    bindTrade('resmFindTol', 'change', function (n) { uiState.trade.tolPct = Number(n.value) || 1; });
    bindTrade('resmFindInputMode', 'change', function (n) { uiState.trade.inputMode = n.value || 'power'; });
    bindTrade('resmFindStressVal', 'input', function (n) { uiState.trade.stressVal = Math.max(0, Number(n.value) || 0); });
    bindTrade('resmFindAmbC', 'input', function (n) { uiState.trade.ambC = clamp(Number(n.value) || 25, -55, 150); });
    bindTrade('resmFindEnv', 'change', function (n) { uiState.trade.environment = n.value === 'air' ? 'air' : 'vacuum'; });
    bindTrade('resmFindAllowArray', 'change', function (n) { uiState.trade.allowArray = Boolean(n.checked); });
    bindTrade('resmFindPulseMw', 'input', function (n) { uiState.trade.pulseMw = Math.max(0, Number(n.value) || 0); });
    bindTrade('resmFindPulseMs', 'input', function (n) { uiState.trade.pulseMs = Math.max(0.1, Number(n.value) || 1); });
    bindTrade('resmFindMaxCase', 'change', function (n) { uiState.trade.maxCaseId = n.value || 'all'; });
    bindTrade('resmFindTier', 'change', function (n) { uiState.trade.tier = n.value || 'space_l1'; });
    bindTrade('resmFindMulti', 'change', function (n) { uiState.trade.multiSourceOnly = Boolean(n.checked); });

    function bindBuild(id, evt, fn) {
      var node = document.getElementById(id);
      if (!node) return;
      node.addEventListener(evt, function () {
        fn(node);
        renderBuilderSection();
        renderMatrixTable();
      });
    }
    bindBuild('resmBuildCase', 'change', function (n) { uiState.builder.caseId = n.value; });
    bindBuild('resmBuildTcr', 'change', function (n) { uiState.builder.tcr = n.value; });
    bindBuild('resmBuildTerm', 'change', function (n) { uiState.builder.term = n.value; });
    bindBuild('resmBuildOhms', 'input', function (n) { uiState.builder.ohms = Math.max(0.1, Number(n.value) || 100); });
    bindBuild('resmBuildTol', 'change', function (n) { uiState.builder.tolPct = Number(n.value) || 1; });
    bindBuild('resmBuildLevel', 'change', function (n) { uiState.builder.level = n.value; });
    bindBuild('resmBuildPkg', 'change', function (n) { uiState.builder.pkg = n.value; });

    function bindOp(id, evt, fn) {
      var node = document.getElementById(id);
      if (!node) return;
      node.addEventListener(evt, function () {
        fn(node);
        renderBuilderSection();
      });
    }
    bindOp('resmOpPowerMw', 'input', function (n) { uiState.operating.appliedMw = Math.max(0, Number(n.value) || 0); });
    bindOp('resmOpAmbC', 'input', function (n) { uiState.operating.ambC = clamp(Number(n.value) || 25, -55, 150); });
    bindOp('resmOpEnv', 'change', function (n) { uiState.operating.environment = n.value === 'air' ? 'air' : 'vacuum'; });
    bindOp('resmOpTier', 'change', function (n) { uiState.operating.tier = n.value || 'space_l1'; });
    bindOp('resmOpPulseMw', 'input', function (n) { uiState.operating.pulseMw = Math.max(0, Number(n.value) || 0); });

    var copyPinBtn = document.getElementById('resmCopyPinBtn');
    if (copyPinBtn) {
      copyPinBtn.addEventListener('click', function () {
        var pin = buildRes55342Pin(uiState.builder).pin;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(pin).catch(function () {});
        }
        var orig = copyPinBtn.textContent;
        copyPinBtn.textContent = '✓ Copied ' + pin;
        setTimeout(function () { copyPinBtn.textContent = orig; }, 1400);
      });
    }

    var expPdfBtn = document.getElementById('resmExportPdfBtn');
    if (expPdfBtn) {
      expPdfBtn.addEventListener('click', function () {
        var matches = findMatchingResistors(uiState.trade);
        var bytes = buildResistorTradeStudyPdfBytes(uiState.trade, matches);
        downloadBlob(bytes, 'application/pdf', 'mil-prf-55342-trade-study.pdf', expPdfBtn, '✓ Exported PDF');
      });
    }

    var expCsvBtn = document.getElementById('resmExportCsvBtn');
    if (expCsvBtn) {
      expCsvBtn.addEventListener('click', function () {
        var matches = findMatchingResistors(uiState.trade);
        downloadBlob(exportResistorTradeCsv(matches), 'text/csv;charset=utf-8', 'mil-prf-55342-trade-study.csv', expCsvBtn, '✓ Exported CSV');
      });
    }

    var copyMdBtn = document.getElementById('resmCopyMdBtn');
    if (copyMdBtn) {
      copyMdBtn.addEventListener('click', function () {
        var md = exportResistorSummaryMarkdown(uiState.builder, uiState.operating);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(md).catch(function () {});
        }
        var orig = copyMdBtn.textContent;
        copyMdBtn.textContent = '✓ Copied MD';
        setTimeout(function () { copyMdBtn.textContent = orig; }, 1400);
      });
    }

    var clrCmpBtn = document.getElementById('resmClearCompareBtn');
    if (clrCmpBtn) {
      clrCmpBtn.addEventListener('click', function () {
        uiState.compareList = [];
        renderCompareTray();
      });
    }

    syncTradeInputsFromState();
    renderMatrixTable();
    renderScenarioBar();
    renderTradeControls();
    renderTradeResults();
    renderBuilderSection();
    renderCompareTray();
    if (root.ResAdvanced && typeof root.ResAdvanced.initResAdvanced === 'function') {
      root.ResAdvanced.initResAdvanced();
    }
  }

  var api = {
    RES_CASES: RES_CASES,
    RES_FAMILIES: RES_FAMILIES,
    RES_TCRS: RES_TCRS,
    RES_TERMS: RES_TERMS,
    RES_LEVELS: RES_LEVELS,
    RES_VENDORS: RES_VENDORS,
    RES_SCENARIOS: RES_SCENARIOS,
    RES_TRADE_PRESETS: RES_TRADE_PRESETS,
    RES_TRADE_FACTORS: RES_TRADE_FACTORS,
    RES_DERATING_TIERS: RES_DERATING_TIERS,
    encodeRes55342Code: encodeRes55342Code,
    buildRes55342Pin: buildRes55342Pin,
    computeResistorRfImpedance: computeResistorRfImpedance,
    computeResistorOperatingMetrics: computeResistorOperatingMetrics,
    findMatchingResistors: findMatchingResistors,
    exportResistorTradeCsv: exportResistorTradeCsv,
    exportResistorSummaryMarkdown: exportResistorSummaryMarkdown,
    buildResistorTradeStudyPdfBytes: buildResistorTradeStudyPdfBytes,
    formatOhmsRes: formatOhmsRes,
    getCurrentSelection: getCurrentSelection,
    loadBuilderConfig: loadBuilderConfig,
    getDossierSnapshot: getDossierSnapshot,
    initResDatasheet: initResDatasheet
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.ResDatasheet = api;
})(typeof window !== 'undefined' ? window : globalThis);
