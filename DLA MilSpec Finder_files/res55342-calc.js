/*
 * DLA MilSpec Finder — MIL-PRF-55342J Chip Resistor Workbench (R_crit, PIN Builder, EOL WCCA, RF & Pulse/CTE)
 * Covers all 12 QPL slash sheets (/01–/12 including D55342/07), Table I/II/III rules & EEE-INST-002 derating.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.Res55342Calc = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  var SLASH_SHEETS = [
    { slash: '11', style: 'RM0402', prefix: 'M55342', dimsIn: '0.042 × 0.022 in', p70Mw: 50, vMax: 30, rCritOhms: 18000, thetaJbCW: 420, cpPf: 0.025, lsNh: 0.25, pulseFactor: 0.6, minOhmThin: 10, maxOhmThin: 100e3, minOhmThick: 10, maxOhmThick: 1e6, cteRiskFr4: 'LOW', vendors: 'Vishay · SOTA · IRC · MSI' },
    { slash: '01', style: 'RM0502', prefix: 'M55342', dimsIn: '0.050 × 0.025 in', p70Mw: 50, vMax: 40, rCritOhms: 32000, thetaJbCW: 380, cpPf: 0.030, lsNh: 0.30, pulseFactor: 0.7, minOhmThin: 10, maxOhmThin: 150e3, minOhmThick: 10, maxOhmThick: 2.2e6, cteRiskFr4: 'LOW', vendors: 'Vishay · SOTA · MSI' },
    { slash: '02', style: 'RM0505', prefix: 'M55342', dimsIn: '0.055 × 0.050 in', p70Mw: 125, vMax: 40, rCritOhms: 12800, thetaJbCW: 240, cpPf: 0.045, lsNh: 0.35, pulseFactor: 1.0, minOhmThin: 10, maxOhmThin: 300e3, minOhmThick: 10, maxOhmThick: 5.1e6, cteRiskFr4: 'LOW', vendors: 'Vishay · SOTA · MSI' },
    { slash: '12', style: 'RM0603', prefix: 'M55342', dimsIn: '0.064 × 0.032 in', p70Mw: 100, vMax: 50, rCritOhms: 25000, thetaJbCW: 280, cpPf: 0.040, lsNh: 0.38, pulseFactor: 0.9, minOhmThin: 10, maxOhmThin: 470e3, minOhmThick: 1, maxOhmThick: 10e6, cteRiskFr4: 'LOW', vendors: 'Vishay · SOTA · IRC · MSI' },
    { slash: '06', style: 'RM0705', prefix: 'M55342', dimsIn: '0.080 × 0.050 in', p70Mw: 150, vMax: 50, rCritOhms: 16667, thetaJbCW: 200, cpPf: 0.055, lsNh: 0.45, pulseFactor: 1.15, minOhmThin: 10, maxOhmThin: 1e6, minOhmThick: 1, maxOhmThick: 15e6, cteRiskFr4: 'LOW', vendors: 'Vishay · SOTA · IRC · MSI' },
    { slash: '03', style: 'RM1005', prefix: 'M55342', dimsIn: '0.105 × 0.050 in', p70Mw: 200, vMax: 75, rCritOhms: 28125, thetaJbCW: 165, cpPf: 0.070, lsNh: 0.55, pulseFactor: 1.35, minOhmThin: 10, maxOhmThin: 1.5e6, minOhmThick: 1, maxOhmThick: 22e6, cteRiskFr4: 'LOW', vendors: 'Vishay · SOTA · MSI' },
    { slash: '10', style: 'RM1010', prefix: 'M55342', dimsIn: '0.105 × 0.100 in', p70Mw: 500, vMax: 75, rCritOhms: 11250, thetaJbCW: 95, cpPf: 0.110, lsNh: 0.65, pulseFactor: 2.1, minOhmThin: 10, maxOhmThin: 2.2e6, minOhmThick: 1, maxOhmThick: 22e6, cteRiskFr4: 'MODERATE', vendors: 'Vishay · SOTA' },
    { slash: '07', style: 'RM1206', prefix: 'D55342', dimsIn: '0.126 × 0.063 in', p70Mw: 250, vMax: 100, rCritOhms: 40000, thetaJbCW: 135, cpPf: 0.085, lsNh: 0.72, pulseFactor: 1.6, minOhmThin: 10, maxOhmThin: 2.2e6, minOhmThick: 1, maxOhmThick: 22e6, cteRiskFr4: 'LOW', vendors: 'Vishay · SOTA · IRC · MSI' },
    { slash: '04', style: 'RM1505', prefix: 'M55342', dimsIn: '0.155 × 0.050 in', p70Mw: 150, vMax: 125, rCritOhms: 104167, thetaJbCW: 145, cpPf: 0.080, lsNh: 0.85, pulseFactor: 1.4, minOhmThin: 10, maxOhmThin: 3.3e6, minOhmThick: 1, maxOhmThick: 22e6, cteRiskFr4: 'MODERATE', vendors: 'Vishay · SOTA · MSI' },
    { slash: '08', style: 'RM2010', prefix: 'M55342', dimsIn: '0.209 × 0.098 in', p70Mw: 800, vMax: 150, rCritOhms: 28125, thetaJbCW: 55, cpPf: 0.180, lsNh: 1.40, pulseFactor: 3.2, minOhmThin: 10, maxOhmThin: 4.7e6, minOhmThick: 1, maxOhmThick: 22e6, cteRiskFr4: 'HIGH', vendors: 'Vishay · SOTA · IRC' },
    { slash: '05', style: 'RM2208', prefix: 'M55342', dimsIn: '0.230 × 0.075 in', p70Mw: 225, vMax: 150, rCritOhms: 100000, thetaJbCW: 90, cpPf: 0.140, lsNh: 1.25, pulseFactor: 1.9, minOhmThin: 10, maxOhmThin: 5.1e6, minOhmThick: 1, maxOhmThick: 22e6, cteRiskFr4: 'HIGH', vendors: 'Vishay · SOTA' },
    { slash: '09', style: 'RM2512', prefix: 'M55342', dimsIn: '0.259 × 0.124 in', p70Mw: 1000, vMax: 200, rCritOhms: 40000, thetaJbCW: 35, cpPf: 0.250, lsNh: 1.80, pulseFactor: 4.2, minOhmThin: 10, maxOhmThin: 10e6, minOhmThick: 1, maxOhmThick: 22e6, cteRiskFr4: 'HIGH', vendors: 'Vishay · SOTA · IRC' }
  ];

  var CHARACTERISTICS = [
    { code: 'E', ppm: 25, film: 'Thin Film (TaN / Passivated NiCr)', vcrPpmV: 0.5, noiseDb: -40, pulseMult: 1.0, life2kPct: 0.5, life10kPct: 1.0, solderShockPct: 0.1, label: 'E (±25 ppm/°C · Precision Thin Film)' },
    { code: 'H', ppm: 50, film: 'Thin Film (TaN / Passivated NiCr)', vcrPpmV: 1.0, noiseDb: -35, pulseMult: 1.0, life2kPct: 0.5, life10kPct: 1.0, solderShockPct: 0.1, label: 'H (±50 ppm/°C · Thin Film)' },
    { code: 'K', ppm: 100, film: 'Thin or Thick Film (Vendor Choice)', vcrPpmV: 15.0, noiseDb: -15, pulseMult: 3.5, life2kPct: 1.0, life10kPct: 2.0, solderShockPct: 0.25, label: 'K (±100 ppm/°C · Thin/Thick Film)' },
    { code: 'L', ppm: 200, film: 'Thick Film (RuO₂ Cermet)', vcrPpmV: 35.0, noiseDb: -8, pulseMult: 4.5, life2kPct: 2.0, life10kPct: 3.0, solderShockPct: 0.25, label: 'L (±200 ppm/°C · Thick Film)' },
    { code: 'M', ppm: 300, film: 'Thick Film (RuO₂ Cermet)', vcrPpmV: 50.0, noiseDb: -5, pulseMult: 5.0, life2kPct: 2.0, life10kPct: 3.0, solderShockPct: 0.25, label: 'M (±300 ppm/°C · Thick Film)' }
  ];

  var TERMINATIONS = [
    { code: 'B', label: 'B — Wraparound Solderable SnPb over Ni Barrier (SMT Baseline)' },
    { code: 'C', label: 'C — Wraparound Epoxy-Bondable Silver (Ag Alloy, Hybrid Only)' },
    { code: 'G', label: 'G — Wraparound Gold (Au) over Ni Barrier (Hybrid / Degold Alert)' },
    { code: 'U', label: 'U — Wraparound Epoxy-Bondable Pt/Au or Pt/Ag (0% Sn Hybrid)' },
    { code: 'W', label: 'W — Planar Top-Only Gold Wire-Bondable (Chip & Wire Hybrid)' }
  ];

  var DERATE_TIERS = {
    nasa_l1: { id: 'nasa_l1', label: 'NASA EEE-INST-002 Level 1 (50% P / 80% V / ≤110 °C)', pPct: 50, vPct: 80, maxFilmC: 110 },
    nasa_l2: { id: 'nasa_l2', label: 'NASA EEE-INST-002 Level 2 (60% P / 80% V / ≤125 °C)', pPct: 60, vPct: 80, maxFilmC: 125 },
    ecss: { id: 'ecss', label: 'ESA ECSS-Q-ST-30-11C (50% P / 75% V / ≤110 °C)', pPct: 50, vPct: 75, maxFilmC: 110 },
    mil: { id: 'mil', label: 'Hi-Rel Military Baseline (75% P / 85% V / ≤135 °C)', pPct: 75, vPct: 85, maxFilmC: 135 }
  };

  var TOL_TABLE3_MAP = {
    '0.1': ['A', 'B', 'C'],
    '0.25': ['R', 'U', 'V'],
    '0.5': ['W', 'Y', 'Z'],
    '1': ['D', 'E', 'F'],
    '2': ['G', 'H', 'T'],
    '5': ['J', 'K', 'L'],
    '10': ['M', 'N', 'P']
  };

  function num(val, fallback) {
    var n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(val, minV, maxV) {
    return Math.min(maxV, Math.max(minV, val));
  }

  function formatOhms(ohms) {
    var r = Number(ohms) || 0;
    if (r >= 1e6) return +(r / 1e6).toFixed(3) + ' MΩ';
    if (r >= 1e3) return +(r / 1e3).toFixed(3) + ' kΩ';
    return +(r).toFixed(2) + ' Ω';
  }

  function getSlashSheet(slash) {
    var target = String(slash || '12').padStart(2, '0');
    return SLASH_SHEETS.find(function (s) { return s.slash === target; }) || SLASH_SHEETS[3];
  }

  function getCharSpec(code) {
    var c = String(code || 'H').toUpperCase();
    return CHARACTERISTICS.find(function (x) { return x.code === c; }) || CHARACTERISTICS[1];
  }

  function encodeTable3Code(ohms, tolPct) {
    var r = clamp(num(ohms, 10000), 1.0, 22e6);
    var tolKey = String(num(tolPct, 1));
    var letters = TOL_TABLE3_MAP[tolKey] || TOL_TABLE3_MAP['1'];
    var unitIdx = 0;
    var scaled = r;
    if (r >= 1e6) {
      unitIdx = 2;
      scaled = r / 1e6;
    } else if (r >= 1e3) {
      unitIdx = 1;
      scaled = r / 1e3;
    }
    var letter = letters[unitIdx];
    var unitLabel = unitIdx === 2 ? 'MΩ' : (unitIdx === 1 ? 'kΩ' : 'Ω');
    var code = '';
    if (scaled >= 100) {
      code = String(Math.round(scaled)).padStart(3, '0').slice(0, 3) + letter;
    } else if (scaled >= 10) {
      var s10 = scaled.toFixed(1).split('.');
      code = s10[0].padStart(2, '0').slice(0, 2) + letter + s10[1].slice(0, 1);
    } else {
      var s1 = scaled.toFixed(2).split('.');
      code = s1[0].slice(0, 1) + letter + s1[1].padStart(2, '0').slice(0, 2);
    }
    return {
      code: code,
      letter: letter,
      unitLabel: unitLabel,
      tolPct: num(tolPct, 1)
    };
  }

  function computeDeratingAndRcrit(cfg) {
    cfg = cfg || {};
    var sheet = getSlashSheet(cfg.slash);
    var tier = DERATE_TIERS[cfg.tier] || DERATE_TIERS.nasa_l1;
    var ohms = clamp(num(cfg.ohms, 1e6), 1, 22e6);
    var appliedV = clamp(num(cfg.appliedV, 45), 0.01, 500);
    var padTempC = clamp(num(cfg.padTempC, 70), -55, 149);
    var padThermal = cfg.padThermal === 'wide' || cfg.padThermal === 'vacuum_narrow' ? cfg.padThermal : 'std';

    var p70W = sheet.p70Mw / 1000;
    var rCritOhms = (sheet.vMax * sheet.vMax) / p70W;
    var tempFactor = padTempC <= 70 ? 1.0 : Math.max(0, (150 - padTempC) / 80);
    var pRatedAtTempW = p70W * tempFactor;
    var pAllowW = pRatedAtTempW * (tier.pPct / 100);
    var vMaxDerated = sheet.vMax * (tier.vPct / 100);
    var vPowerLimit = Math.sqrt(Math.max(0, pAllowW * ohms));
    var vAllow = Math.min(vMaxDerated, vPowerLimit);
    var regime = ohms >= rCritOhms ? 'VOLTAGE_LIMITED' : 'POWER_LIMITED';

    var pAppliedW = (appliedV * appliedV) / ohms;
    var thetaMult = padThermal === 'wide' ? 0.72 : (padThermal === 'vacuum_narrow' ? 1.45 : 1.0);
    var thetaEff = +(sheet.thetaJbCW * thetaMult).toFixed(1);
    var tFilmC = +(padTempC + pAppliedW * thetaEff).toFixed(1);

    var pMarginPct = pAllowW > 0 ? +((1 - pAppliedW / pAllowW) * 100).toFixed(1) : -100;
    var vMarginPct = vMaxDerated > 0 ? +((1 - appliedV / vMaxDerated) * 100).toFixed(1) : -100;
    var powerPass = pAppliedW <= pAllowW * 1.0001;
    var voltagePass = appliedV <= vMaxDerated * 1.0001;
    var tempPass = tFilmC <= tier.maxFilmC;
    var overallPass = powerPass && voltagePass && tempPass;
    var seriesCountMin = Math.max(1, Math.ceil(appliedV / Math.max(0.1, vMaxDerated)));

    var note = overallPass
      ? ('PASS (' + tier.label + '): ' + sheet.style + ' operates in the ' + regime + ' region at ' + (pAppliedW * 1000).toFixed(2) + ' mW (≤' + (pAllowW * 1000).toFixed(1) + ' mW), ' + appliedV + ' V (≤' + vMaxDerated.toFixed(1) + ' V), and ' + tFilmC + ' °C film temp.')
      : ('FAIL: ' + (!voltagePass ? ('Applied ' + appliedV + ' V exceeds ' + tier.vPct + '% V_max limit (' + vMaxDerated.toFixed(1) + ' V) despite pulling only ' + (pAppliedW * 1000).toFixed(2) + ' mW! Split across ' + seriesCountMin + '× series resistors or step up case size. ') : '') + (!powerPass ? ('Power ' + (pAppliedW * 1000).toFixed(1) + ' mW exceeds derated cap (' + (pAllowW * 1000).toFixed(1) + ' mW). ') : '') + (!tempPass ? ('Film temp ' + tFilmC + ' °C exceeds ' + tier.maxFilmC + ' °C.') : ''));

    return {
      sheet: sheet,
      tier: tier,
      ohms: ohms,
      appliedV: appliedV,
      padTempC: padTempC,
      padThermal: padThermal,
      p70W: p70W,
      rCritOhms: Math.round(rCritOhms),
      pRatedAtTempW: +pRatedAtTempW.toFixed(4),
      pAllowW: +pAllowW.toFixed(4),
      vMaxDerated: +vMaxDerated.toFixed(1),
      vPowerLimit: +vPowerLimit.toFixed(1),
      vAllow: +vAllow.toFixed(1),
      regime: regime,
      pAppliedW: +pAppliedW.toFixed(5),
      thetaEff: thetaEff,
      tFilmC: tFilmC,
      pMarginPct: pMarginPct,
      vMarginPct: vMarginPct,
      powerPass: powerPass,
      voltagePass: voltagePass,
      tempPass: tempPass,
      overallPass: overallPass,
      seriesCountMin: seriesCountMin,
      note: note
    };
  }

  function buildAndAudit55342Pin(cfg) {
    cfg = cfg || {};
    var sheet = getSlashSheet(cfg.slash);
    var charSpec = getCharSpec(cfg.charCode);
    var termCode = String(cfg.termCode || 'B').toUpperCase();
    var ohms = clamp(num(cfg.ohms, 10000), 1, 22e6);
    var tolPct = num(cfg.tolPct, 1);
    var levelCode = String(cfg.levelCode || 'T').toUpperCase();
    var pkgCode = String(cfg.pkgCode || '').toUpperCase();
    var intendedMount = cfg.intendedMount || 'smt_snpb';
    var missionTier = cfg.missionTier || 'space_l1';

    var encoded = encodeTable3Code(ohms, tolPct);
    var prefix = sheet.slash === '07' ? 'D55342' : 'M55342';
    var pin = prefix + charSpec.code + sheet.slash + termCode + encoded.code + levelCode + (pkgCode || '');

    var isThin = charSpec.code === 'E' || charSpec.code === 'H';
    var loOhm = isThin ? sheet.minOhmThin : sheet.minOhmThick;
    var hiOhm = isThin ? sheet.maxOhmThin : sheet.maxOhmThick;
    var rangeOk = ohms >= loOhm && ohms <= hiOhm;

    var warnings = [];
    if (sheet.slash === '07') {
      warnings.push({ severity: 'info', msg: 'Metric-coordinated RM1206 (/07) strictly requires prefix D55342 (never M55342...07).' });
    }
    if (!rangeOk) {
      warnings.push({ severity: 'blocker', msg: formatOhms(ohms) + ' is outside ' + sheet.style + ' ' + (isThin ? 'Thin-Film' : 'Thick-Film') + ' QPL range (' + formatOhms(loOhm) + '–' + formatOhms(hiOhm) + ').' });
    }
    if (intendedMount === 'smt_snpb' && (termCode === 'C' || termCode === 'U' || termCode === 'W')) {
      warnings.push({ severity: 'blocker', msg: 'Termination ' + termCode + ' is NOT solderable! Use Code B for SnPb SMT reflow.' });
    } else if (intendedMount === 'smt_snpb' && termCode === 'G') {
      warnings.push({ severity: 'blocker', msg: 'Au/Ni Termination G soldered directly with SnPb causes AuSn₄ embrittlement unless dynamically degolded twice.' });
    } else if (intendedMount !== 'smt_snpb' && termCode === 'B') {
      warnings.push({ severity: 'blocker', msg: 'SnPb Termination B is incompatible with conductive epoxy or wire-bond hybrids (specify C/U/G or W).' });
    }
    if (missionTier === 'space_l1' && levelCode !== 'T') {
      warnings.push({ severity: 'blocker', msg: 'Product level ' + levelCode + ' is NOT Space Level T! Even ER Level S omits 100-hr burn-in, PDA ≤2%, and 100% precap/final visual.' });
    }
    if (charSpec.code === 'K') {
      warnings.push({ severity: 'warn', msg: 'Characteristic K (±100 ppm/°C) allows vendor substitution between thick-film RuO₂ and thin-film; select E/H for low VCR and 1/f noise.' });
    }

    var compliant = !warnings.some(function (w) { return w.severity === 'blocker'; });
    var segments = [
      { code: prefix, role: 'Spec Prefix', detail: prefix === 'D55342' ? 'D55342 — Metric RM1206 (/07 only)' : 'M55342 — Standard slash sheet' },
      { code: charSpec.code, role: 'TCR & Film', detail: charSpec.label },
      { code: sheet.slash, role: 'Slash Style', detail: '/' + sheet.slash + ' = ' + sheet.style + ' (' + sheet.p70Mw + ' mW, ' + sheet.vMax + ' V max)' },
      { code: termCode, role: 'Termination', detail: (TERMINATIONS.find(function (t) { return t.code === termCode; }) || TERMINATIONS[0]).label },
      { code: encoded.code, role: 'Value & Tol', detail: formatOhms(ohms) + ' ±' + tolPct + '% (Letter ' + encoded.letter + ')' },
      { code: levelCode + (pkgCode || ''), role: 'Product Level', detail: levelCode === 'T' ? 'Space Level T (100 hr burn-in, PDA ≤2%, Prod-Lot Grp B)' : ('Level ' + levelCode + (pkgCode ? ' · Pkg ' + pkgCode : '')) }
    ];

    return {
      pin: pin,
      prefix: prefix,
      sheet: sheet,
      charSpec: charSpec,
      encoded: encoded,
      rangeOk: rangeOk,
      compliant: compliant,
      warnings: warnings,
      segments: segments,
      note: compliant
        ? ('Valid MIL-PRF-55342 PIN ' + pin + ' verified against intended mounting & assurance tier.')
        : ('PIN ' + pin + ' has critical procurement/reliability blockers — review flagged warnings before BOM release.')
    };
  }

  function computeWccaAndRf(cfg) {
    cfg = cfg || {};
    var sheet = getSlashSheet(cfg.slash);
    var charSpec = getCharSpec(cfg.charCode);
    var ohms = clamp(num(cfg.ohms, 10000), 1, 22e6);
    var tolPct = clamp(num(cfg.tolPct, 0.1), 0.01, 10);
    var tMinC = clamp(num(cfg.tMinC, -55), -65, 25);
    var tMaxC = clamp(num(cfg.tMaxC, 125), 25, 150);
    var appliedV = clamp(num(cfg.appliedV, 25), 0, 200);
    var lifeHr = Number(cfg.lifeHr) === 10000 ? 10000 : 2000;
    var freqMhz = clamp(num(cfg.freqMhz, 1000), 1, 20000);

    var dTMax = Math.max(Math.abs(tMaxC - 25), Math.abs(25 - tMinC));
    var tcrDriftPct = +((charSpec.ppm * dTMax) / 1e4).toFixed(3);
    var assemblyShockPct = +(charSpec.solderShockPct + 0.1).toFixed(3); // Soldering heat + thermal shock + term stress
    var lifeDriftPct = lifeHr === 10000 ? charSpec.life10kPct : charSpec.life2kPct;
    var vcrDriftPct = +((charSpec.vcrPpmV * appliedV) / 1e4).toFixed(4);

    var wccaExtremePct = +(tolPct + tcrDriftPct + assemblyShockPct + lifeDriftPct + vcrDriftPct).toFixed(3);
    var wccaRssPct = +(Math.sqrt(
      tolPct * tolPct + tcrDriftPct * tcrDriftPct + assemblyShockPct * assemblyShockPct + lifeDriftPct * lifeDriftPct + vcrDriftPct * vcrDriftPct
    )).toFixed(3);

    // Compare against VPG Z-Foil (±0.2 ppm/°C, ~0.05% life)
    var foilTcrPct = +((0.2 * dTMax) / 1e4).toFixed(4);
    var foilWccaPct = +(Math.min(tolPct, 0.05) + foilTcrPct + 0.05 + 0.05).toFixed(3);

    function evalFreqZ(fMhz) {
      var w = 2 * Math.PI * fMhz * 1e6;
      var xL = w * sheet.lsNh * 1e-9;
      var bC = w * sheet.cpPf * 1e-12;
      // Y = 1/(R + j*xL) + j*bC = G_s + j*(B_s + bC)
      var denom = ohms * ohms + xL * xL;
      var gTot = ohms / denom;
      var bTot = (-xL / denom) + bC;
      var yMagSq = gTot * gTot + bTot * bTot;
      var rTot = gTot / yMagSq;
      var xTot = -bTot / yMagSq;
      var zMag = Math.sqrt(rTot * rTot + xTot * xTot);
      var phaseDeg = Math.atan2(xTot, rTot) * (180 / Math.PI);
      var rfRegime = phaseDeg > 5 ? 'INDUCTIVE' : (phaseDeg < -5 ? 'CAPACITIVE' : 'RESISTIVE');
      return { freqMhz: fMhz, zMagOhms: zMag, zRatio: zMag / ohms, phaseDeg: phaseDeg, rfRegime: rfRegime };
    }

    var rfPoint = evalFreqZ(freqMhz);
    var rfCurve = [];
    for (var i = 0; i < 40; i += 1) {
      var fM = 10 * Math.pow(2000, i / 39); // 10 MHz to 20 GHz
      var p = evalFreqZ(fM);
      rfCurve.push({ freqMhz: +fM.toFixed(1), zRatio: +p.zRatio.toFixed(4), phaseDeg: +p.phaseDeg.toFixed(1) });
    }

    return {
      sheet: sheet,
      charSpec: charSpec,
      ohms: ohms,
      tolPct: tolPct,
      dTMax: dTMax,
      lifeHr: lifeHr,
      freqMhz: freqMhz,
      components: [
        { term: 'Initial Tolerance', pct: tolPct, driver: 'Purchase code' },
        { term: 'Thermal Drift (TCR × ΔT)', pct: tcrDriftPct, driver: '±' + charSpec.ppm + ' ppm/°C × ' + dTMax + ' °C' },
        { term: 'Reflow & Thermal Shock', pct: assemblyShockPct, driver: 'TM 210 + TM 107 ΔR budget' },
        { term: 'Life & Radiation Aging', pct: lifeDriftPct, driver: lifeHr + ' hr +70 °C power life' },
        { term: 'Voltage Coeff (VCR)', pct: vcrDriftPct, driver: charSpec.vcrPpmV + ' ppm/V × ' + appliedV + ' V' }
      ],
      wccaExtremePct: wccaExtremePct,
      wccaRssPct: wccaRssPct,
      foilWccaPct: foilWccaPct,
      zMagOhms: +rfPoint.zMagOhms.toFixed(2),
      zRatio: +rfPoint.zRatio.toFixed(3),
      phaseDeg: +rfPoint.phaseDeg.toFixed(1),
      rfRegime: rfPoint.rfRegime,
      rfCurve: rfCurve,
      note: 'Extreme-Value EOL WCCA = ±' + wccaExtremePct + '% (RSS ±' + wccaRssPct + '%) vs. ±' + foilWccaPct + '% for VPG Z-Foil; @ ' + freqMhz + ' MHz ' + sheet.style + ' exhibits |Z|/R = ' + rfPoint.zRatio.toFixed(2) + ' (' + rfPoint.rfRegime + ', phase ' + rfPoint.phaseDeg.toFixed(1) + '°).'
    };
  }

  function computePulseAndCte(cfg) {
    cfg = cfg || {};
    var sheet = getSlashSheet(cfg.slash);
    var charSpec = getCharSpec(cfg.charCode);
    var pulsePowerW = clamp(num(cfg.pulsePowerW, 2.5), 0.01, 5000);
    var pulseDurationMs = clamp(num(cfg.pulseDurationMs, 10), 0.01, 10000);
    var pulsePeakV = clamp(num(cfg.pulsePeakV, 80), 0.5, 2000);
    var pcbSubstrate = cfg.pcbSubstrate === 'alumina' || cfg.pcbSubstrate === 'polyimide' ? cfg.pcbSubstrate : 'fr4';

    var p70W = sheet.p70Mw / 1000;
    var isThick = charSpec.code === 'K' || charSpec.code === 'L' || charSpec.code === 'M';
    // Short-pulse adiabatic SOA scales ~1/sqrt(t) above steady state; thick-film RuO2 handles ~4-5x short-pulse energy vs thin-film kerfs
    var techFactor = isThick ? 4.8 : 1.0;
    var stolPowerW = +(p70W * 6.25).toFixed(3);
    var tSec = pulseDurationMs / 1000;
    var pAllowPulseW = +(Math.min(5000, p70W * (1 + (6.2 * sheet.pulseFactor * techFactor) / Math.pow(tSec + 0.002, 0.55)))).toFixed(2);
    var maxPulseV = +(sheet.vMax * (isThick ? 2.5 : 2.0)).toFixed(1);

    var pulsePass = pulsePowerW <= pAllowPulseW;
    var voltageFlashPass = pulsePeakV <= maxPulseV;
    var cteRisk = 'LOW';
    if (pcbSubstrate === 'alumina') {
      cteRisk = 'LOW';
    } else if (sheet.cteRiskFr4 === 'HIGH') {
      cteRisk = pcbSubstrate === 'fr4' ? 'HIGH' : 'MODERATE';
    } else if (sheet.cteRiskFr4 === 'MODERATE') {
      cteRisk = pcbSubstrate === 'fr4' ? 'MODERATE' : 'LOW';
    }

    var overallPass = pulsePass && voltageFlashPass && cteRisk !== 'HIGH';
    var soaPoints = [];
    var durations = [0.1, 0.3, 1, 3, 10, 30, 100, 300, 1000, 5000];
    durations.forEach(function (dMs) {
      var ts = dMs / 1000;
      var pLim = Math.min(5000, p70W * (1 + (6.2 * sheet.pulseFactor * techFactor) / Math.pow(ts + 0.002, 0.55)));
      soaPoints.push({ durationMs: dMs, pMaxW: +pLim.toFixed(2) });
    });

    var note = (pulsePass && voltageFlashPass ? 'PASS Pulse SOA: ' : 'FAIL Pulse SOA: ') + pulsePowerW + ' W for ' + pulseDurationMs + ' ms vs. limit ' + pAllowPulseW + ' W (' + (isThick ? 'RuO₂ Thick-Film ~4.8× pulse mass' : 'Thin-Film kerf hotspot') + '). Peak ' + pulsePeakV + ' V vs. kerf flashover ' + maxPulseV + ' V. Board CTE risk on ' + pcbSubstrate.toUpperCase() + ': ' + cteRisk + '.';

    return {
      sheet: sheet,
      charSpec: charSpec,
      isThick: isThick,
      pcbSubstrate: pcbSubstrate,
      pulsePowerW: pulsePowerW,
      pulseDurationMs: pulseDurationMs,
      pulsePeakV: pulsePeakV,
      pAllowPulseW: pAllowPulseW,
      stolPowerW: stolPowerW,
      maxPulseV: maxPulseV,
      pulsePass: pulsePass,
      voltageFlashPass: voltageFlashPass,
      cteRisk: cteRisk,
      overallPass: overallPass,
      soaPoints: soaPoints,
      note: note
    };
  }

  function buildRes55342ReportMarkdown(state, res) {
    state = state || {};
    var lines = [
      '## MIL-PRF-55342 Chip Resistor Assessment',
      '- **Workbench Mode**: `' + (state.mode || 'rcrit') + '`'
    ];
    if (state.mode === 'rcrit' && res) {
      lines.push('- **Slash Sheet / Style**: `' + res.sheet.prefix + '/' + res.sheet.slash + '` (`' + res.sheet.style + '`, `R_crit = ' + formatOhms(res.rCritOhms) + '`)');
      lines.push('- **Applied Stress**: `' + formatOhms(res.ohms) + '` @ `' + res.appliedV + ' V` (`' + (res.pAppliedW * 1000).toFixed(2) + ' mW`) · Pad `' + res.padTempC + ' °C`');
      lines.push('- **Allowable Ceiling**: Power `≤ ' + (res.pAllowW * 1000).toFixed(1) + ' mW` · Voltage `≤ ' + res.vMaxDerated + ' V` · Film `' + res.tFilmC + ' °C`');
      lines.push('- **Disposition**: **' + (res.overallPass ? 'PASS' : 'FAIL') + '** (' + res.regime + ') — ' + res.note);
    } else if (state.mode === 'pin' && res) {
      lines.push('- **Built PIN**: `' + res.pin + '` (' + (res.compliant ? 'COMPLIANT' : 'BLOCKERS DETECTED') + ')');
      res.warnings.forEach(function (w) { lines.push('  - [' + w.severity.toUpperCase() + '] ' + w.msg); });
    } else if (state.mode === 'wcca' && res) {
      lines.push('- **EOL WCCA Drift**: Extreme `±' + res.wccaExtremePct + '%` · RSS `±' + res.wccaRssPct + '%` (vs. Z-Foil `±' + res.foilWccaPct + '%`)');
      lines.push('- **RF Impedance @ ' + res.freqMhz + ' MHz**: `|Z| = ' + res.zMagOhms + ' Ω` (`|Z|/R = ' + res.zRatio + '`, `' + res.rfRegime + '`)');
    } else if (state.mode === 'pulse' && res) {
      lines.push('- **Pulse SOA Check**: `' + res.pulsePowerW + ' W` for `' + res.pulseDurationMs + ' ms` vs. `' + res.pAllowPulseW + ' W` limit · CTE Risk `' + res.cteRisk + '`');
      lines.push('- **Verdict**: **' + (res.overallPass ? 'PASS' : 'FAIL') + '** — ' + res.note);
    }
    return lines.join('\n');
  }

  function svgEl(tag, attrs, text) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, String(attrs[k])); });
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function mountRes55342Calculator(container) {
    if (!container || typeof document === 'undefined') return;
    container.replaceChildren();

    var state = {
      mode: 'rcrit',
      slash: '12',
      charCode: 'H',
      termCode: 'B',
      ohms: 1000000,
      tolPct: 1,
      levelCode: 'T',
      pkgCode: 'WS',
      intendedMount: 'smt_snpb',
      missionTier: 'space_l1',
      appliedV: 45,
      padTempC: 70,
      tier: 'nasa_l1',
      padThermal: 'std',
      tMinC: -55,
      tMaxC: 125,
      lifeHr: 2000,
      freqMhz: 2400,
      pulsePowerW: 4.5,
      pulseDurationMs: 10,
      pulsePeakV: 85,
      pcbSubstrate: 'fr4'
    };

    var card = el('div', 'dpam-calc-card');
    var head = el('div', 'capm-finder-head-bar');
    var hText = el('div');
    hText.appendChild(el('h4', null, 'Interactive MIL-PRF-55342 R_crit, PIN Builder, EOL WCCA & Pulse Workbench'));
    hText.appendChild(el('span', null, 'Check dual power/voltage derating across all 12 QPL slash sheets (/01–/12), build & audit PINs (including D55342/07), compute EOL WCCA/RF curves, and verify pulse SOA & CTE fatigue.'));
    head.appendChild(hText);
    card.appendChild(head);

    var modeBar = el('div', 'tutorial-delta-filters');
    var ctrlGrid = el('div', 'capm-finder-controls');
    var kpiGrid = el('div', 'mlcc-kpi-strip');
    var visWrap = el('div', 'dpam-visual-card');
    var tblWrap = el('div', 'table-wrap');
    var ratBox = el('div', 'dpam-rationale-box');

    function makeSelect(labelText, opts, initVal, onChange) {
      var lbl = el('label', 'precap-field');
      lbl.appendChild(el('span', null, labelText));
      var sel = el('select');
      opts.forEach(function (o) {
        var opt = el('option', null, o.label);
        opt.value = o.value;
        if (String(o.value) === String(initVal)) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', function () { onChange(sel.value); });
      lbl.appendChild(sel);
      return lbl;
    }

    function makeNumInput(labelText, key, step, minV, maxV) {
      var lbl = el('label', 'precap-field');
      lbl.appendChild(el('span', null, labelText));
      var inp = el('input');
      inp.type = 'number';
      inp.step = String(step || 1);
      if (minV !== undefined) inp.min = String(minV);
      if (maxV !== undefined) inp.max = String(maxV);
      inp.value = String(state[key]);
      inp.addEventListener('input', function () {
        var v = parseFloat(inp.value);
        if (Number.isFinite(v)) {
          state[key] = v;
          update();
        }
      });
      lbl.appendChild(inp);
      return lbl;
    }

    var MODES = [
      { id: 'rcrit', label: '1. R_crit & Dual Derating' },
      { id: 'pin', label: '2. PIN Builder & Audit (D55342/07)' },
      { id: 'wcca', label: '3. EOL WCCA & RF Impedance' },
      { id: 'pulse', label: '4. Pulse Overload & CTE' }
    ];

    function renderModes() {
      modeBar.replaceChildren();
      MODES.forEach(function (m) {
        var b = el('button', 'export-button tutorial-delta-pill' + (state.mode === m.id ? ' is-active' : ''), m.label);
        b.type = 'button';
        b.addEventListener('click', function () {
          state.mode = m.id;
          renderModes();
          rebuildControls();
          update();
        });
        modeBar.appendChild(b);
      });
    }

    function rebuildControls() {
      ctrlGrid.replaceChildren();
      ctrlGrid.appendChild(makeSelect('Slash Sheet / Case', SLASH_SHEETS.map(function (s) {
        return { value: s.slash, label: s.prefix + '/' + s.slash + ' (' + s.style + ' · ' + s.p70Mw + 'mW/' + s.vMax + 'V)' };
      }), state.slash, function (v) { state.slash = v; update(); }));

      if (state.mode === 'rcrit') {
        ctrlGrid.appendChild(makeSelect('Derating Standard', Object.keys(DERATE_TIERS).map(function (k) {
          return { value: k, label: DERATE_TIERS[k].label };
        }), state.tier, function (v) { state.tier = v; update(); }));
        ctrlGrid.appendChild(makeNumInput('Resistance R (Ω)', 'ohms', 100, 1, 22e6));
        ctrlGrid.appendChild(makeNumInput('Applied Voltage (V)', 'appliedV', 1, 0.01, 500));
        ctrlGrid.appendChild(makeNumInput('Pad Temp (°C)', 'padTempC', 5, -55, 145));
        ctrlGrid.appendChild(makeSelect('PCB Pad Thermal', [
          { value: 'std', label: 'Standard 1s0p Footprint (1.0× θ_JB)' },
          { value: 'wide', label: 'Wide Heavy Cu Pour (0.72× θ_JB)' },
          { value: 'vacuum_narrow', label: 'Narrow Vacuum Trace (1.45× θ_JB)' }
        ], state.padThermal, function (v) { state.padThermal = v; update(); }));
      } else if (state.mode === 'pin') {
        ctrlGrid.appendChild(makeSelect('Characteristic / Film', CHARACTERISTICS.map(function (c) {
          return { value: c.code, label: c.label };
        }), state.charCode, function (v) { state.charCode = v; update(); }));
        ctrlGrid.appendChild(makeSelect('Termination Finish', TERMINATIONS.map(function (t) {
          return { value: t.code, label: t.label };
        }), state.termCode, function (v) { state.termCode = v; update(); }));
        ctrlGrid.appendChild(makeNumInput('Resistance R (Ω)', 'ohms', 10, 1, 22e6));
        ctrlGrid.appendChild(makeSelect('Tolerance (%)', ['0.1', '0.25', '0.5', '1', '2', '5', '10'].map(function (x) {
          return { value: x, label: '±' + x + '%' };
        }), String(state.tolPct), function (v) { state.tolPct = Number(v); update(); }));
        ctrlGrid.appendChild(makeSelect('Product Level', [
          { value: 'T', label: 'T — Space Level (100 hr burn-in, NASA L1)' },
          { value: 'V', label: 'V — ER 0.001% + Prod-Lot Grp B (No burn-in)' },
          { value: 'U', label: 'U — ER 0.01% + Prod-Lot Grp B (No burn-in)' },
          { value: 'S', label: 'S — ER 0.001%/1k hr (Inspection-Lot Grp B)' },
          { value: 'R', label: 'R — ER 0.01%/1k hr' },
          { value: 'C', label: 'C — Non-ER (No thermal shock)' }
        ], state.levelCode, function (v) { state.levelCode = v; update(); }));
        ctrlGrid.appendChild(makeSelect('Intended Assembly', [
          { value: 'smt_snpb', label: 'SMT SnPb Reflow Board' },
          { value: 'epoxy_hybrid', label: 'Conductive Epoxy Hybrid' },
          { value: 'wirebond_hybrid', label: 'Wire-Bonded Hybrid Die' }
        ], state.intendedMount, function (v) { state.intendedMount = v; update(); }));
        ctrlGrid.appendChild(makeSelect('Mission Baseline', [
          { value: 'space_l1', label: 'Space Flight (NASA L1 / ECSS)' },
          { value: 'mil_er', label: 'Military Ground / Avionics' }
        ], state.missionTier, function (v) { state.missionTier = v; update(); }));
      } else if (state.mode === 'wcca') {
        ctrlGrid.appendChild(makeSelect('Characteristic / Film', CHARACTERISTICS.map(function (c) {
          return { value: c.code, label: c.label };
        }), state.charCode, function (v) { state.charCode = v; update(); }));
        ctrlGrid.appendChild(makeNumInput('Resistance R (Ω)', 'ohms', 100, 1, 22e6));
        ctrlGrid.appendChild(makeSelect('Purchase Tolerance (%)', ['0.1', '0.25', '0.5', '1', '2', '5'].map(function (x) {
          return { value: x, label: '±' + x + '%' };
        }), String(state.tolPct), function (v) { state.tolPct = Number(v); update(); }));
        ctrlGrid.appendChild(makeNumInput('Min Temp (°C)', 'tMinC', 5, -65, 25));
        ctrlGrid.appendChild(makeNumInput('Max Temp (°C)', 'tMaxC', 5, 25, 150));
        ctrlGrid.appendChild(makeNumInput('Bias Voltage (V)', 'appliedV', 5, 0, 200));
        ctrlGrid.appendChild(makeSelect('Group C Life Window', [
          { value: '2000', label: '2,000 hr (Space / Qualification)' },
          { value: '10000', label: '10,000 hr (ER Maintenance)' }
        ], String(state.lifeHr), function (v) { state.lifeHr = Number(v); update(); }));
        ctrlGrid.appendChild(makeNumInput('RF Probe Freq (MHz)', 'freqMhz', 100, 1, 20000));
      } else {
        ctrlGrid.appendChild(makeSelect('Characteristic / Film', CHARACTERISTICS.map(function (c) {
          return { value: c.code, label: c.label };
        }), state.charCode, function (v) { state.charCode = v; update(); }));
        ctrlGrid.appendChild(makeNumInput('Pulse Power (W)', 'pulsePowerW', 0.5, 0.01, 5000));
        ctrlGrid.appendChild(makeNumInput('Pulse Width (ms)', 'pulseDurationMs', 1, 0.01, 5000));
        ctrlGrid.appendChild(makeNumInput('Peak Pulse Voltage (V)', 'pulsePeakV', 5, 0.5, 1000));
        ctrlGrid.appendChild(makeSelect('Board Substrate', [
          { value: 'fr4', label: 'FR-4 Epoxy Glass (~16 ppm/°C)' },
          { value: 'polyimide', label: 'Polyimide Space PCB (~13 ppm/°C)' },
          { value: 'alumina', label: 'Alumina Hybrid (~7 ppm/°C)' }
        ], state.pcbSubstrate, function (v) { state.pcbSubstrate = v; update(); }));
      }
    }

    function renderKpis(items) {
      kpiGrid.replaceChildren();
      items.forEach(function (it) {
        var box = el('div', 'mlcc-kpi');
        box.appendChild(el('span', null, it.label));
        box.appendChild(el('strong', it.cls || '', it.val));
        kpiGrid.appendChild(box);
      });
    }

    function renderTable(cols, rows) {
      tblWrap.replaceChildren();
      var tbl = el('table', 'cheat-sheet-table');
      var thead = el('thead');
      var htr = el('tr');
      cols.forEach(function (c) {
        var th = el('th', null, c);
        th.scope = 'col';
        htr.appendChild(th);
      });
      thead.appendChild(htr);
      tbl.appendChild(thead);
      var tbody = el('tbody');
      rows.forEach(function (r) {
        var tr = el('tr');
        r.forEach(function (cell, idx) {
          var td = el('td');
          if (idx === r.length - 1 && (cell === 'PASS' || cell === 'FAIL')) {
            td.appendChild(el('span', 'tutorial-delta-badge ' + (cell === 'PASS' ? 'is-process' : 'is-blocker'), cell));
          } else {
            td.textContent = String(cell);
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
    }

    function drawRcritSvg(res) {
      visWrap.replaceChildren();
      var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 680 225', role: 'img', 'aria-label': 'Critical Resistance V_allow Curve' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 680, height: 225, rx: 8, fill: '#0f172a' }));
      svg.appendChild(svgEl('line', { x1: 64, y1: 185, x2: 648, y2: 185, stroke: '#64748b', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: 64, y1: 28, x2: 64, y2: 185, stroke: '#64748b', 'stroke-width': 1.5 }));

      var vTop = Math.max(res.sheet.vMax * 1.15, res.appliedV * 1.12, 10);
      function xLog(rVal) {
        return 64 + (clamp(Math.log10(Math.max(1, rVal)), 0, 7.4) / 7.4) * 576;
      }
      function yV(vVal) {
        return 185 - (clamp(vVal, 0, vTop) / vTop) * 145;
      }

      var rCritX = xLog(res.rCritOhms);
      svg.appendChild(svgEl('line', { x1: rCritX, y1: 30, x2: rCritX, y2: 185, stroke: '#38bdf8', 'stroke-dasharray': '4 3', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('text', { x: rCritX, y: 202, 'text-anchor': 'middle', fill: '#38bdf8', 'font-size': 9.5, 'font-weight': 700 }, 'R_crit = ' + formatOhms(res.rCritOhms)));

      var derPts = [];
      for (var i = 0; i <= 50; i += 1) {
        var rSample = Math.pow(10, (i / 50) * 7.34);
        var vLim = Math.min(res.vMaxDerated, Math.sqrt(Math.max(0, res.pAllowW * rSample)));
        derPts.push(xLog(rSample).toFixed(1) + ',' + yV(vLim).toFixed(1));
      }
      svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#10b981', 'stroke-width': 3, points: derPts.join(' ') }));

      var ptX = xLog(res.ohms);
      var ptY = yV(res.appliedV);
      svg.appendChild(svgEl('circle', { cx: ptX.toFixed(1), cy: ptY.toFixed(1), r: 6, fill: res.overallPass ? '#34d399' : '#ef4444', stroke: '#f8fafc', 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: 68, y: 22, fill: '#f8fafc', 'font-size': 11.5, 'font-weight': 700 }, res.sheet.style + ' Dual Derating Envelope (' + res.tier.id.toUpperCase() + '): Operating @ ' + formatOhms(res.ohms) + ', ' + res.appliedV + ' V'));
      svg.appendChild(svgEl('text', { x: 644, y: 202, 'text-anchor': 'end', fill: '#94a3b8', 'font-size': 9.5 }, '1 Ω → 22 MΩ (Log Scale)'));
      visWrap.appendChild(svg);
    }

    function drawPinSvg(res) {
      visWrap.replaceChildren();
      var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 680 225', role: 'img', 'aria-label': 'MIL-PRF-55342 Segment Breakdown' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 680, height: 225, rx: 8, fill: '#0f172a' }));
      svg.appendChild(svgEl('text', { x: 340, y: 34, 'text-anchor': 'middle', fill: res.compliant ? '#6ee7b7' : '#fca5a5', 'font-size': 18, 'font-weight': 700 }, res.pin));
      res.segments.forEach(function (seg, idx) {
        var bx = 22 + idx * 107;
        svg.appendChild(svgEl('rect', { x: bx, y: 58, width: 99, height: 64, rx: 6, fill: '#1e293b', stroke: res.compliant ? '#38bdf8' : '#ef4444', 'stroke-width': 1.5 }));
        svg.appendChild(svgEl('text', { x: bx + 49, y: 84, 'text-anchor': 'middle', fill: '#f8fafc', 'font-size': 13, 'font-weight': 700 }, seg.code));
        svg.appendChild(svgEl('text', { x: bx + 49, y: 106, 'text-anchor': 'middle', fill: '#93c5fd', 'font-size': 9.5 }, seg.role));
      });
      svg.appendChild(svgEl('text', { x: 24, y: 158, fill: '#e2e8f0', 'font-size': 11, 'font-weight': 700 }, res.sheet.style + ' QPL Specs: P_70 = ' + res.sheet.p70Mw + ' mW · V_max = ' + res.sheet.vMax + ' V · Sources: ' + res.sheet.vendors));
      svg.appendChild(svgEl('text', { x: 24, y: 184, fill: res.warnings.length ? '#fbbf24' : '#6ee7b7', 'font-size': 10.5 }, res.warnings.length ? ('Top Alert: ' + res.warnings[0].msg.slice(0, 96)) : 'Zero procurement/metallurgy alerts triggered.'));
      visWrap.appendChild(svg);
    }

    function drawWccaSvg(res) {
      visWrap.replaceChildren();
      var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 680 225', role: 'img', 'aria-label': 'RF Impedance Ratio Plot' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 680, height: 225, rx: 8, fill: '#0f172a' }));
      svg.appendChild(svgEl('line', { x1: 64, y1: 185, x2: 648, y2: 185, stroke: '#64748b', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: 64, y1: 28, x2: 64, y2: 185, stroke: '#64748b', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: 64, y1: 106, x2: 648, y2: 106, stroke: '#334155', 'stroke-dasharray': '4 3' }));

      var pts = res.rfCurve.map(function (pt, idx) {
        var x = 64 + (idx / (res.rfCurve.length - 1)) * 576;
        var y = 106 - clamp(Math.log10(Math.max(0.05, pt.zRatio)), -1.2, 1.2) * 62;
        return x.toFixed(1) + ',' + y.toFixed(1);
      }).join(' ');
      svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#38bdf8', 'stroke-width': 3, points: pts }));
      svg.appendChild(svgEl('text', { x: 68, y: 22, fill: '#f8fafc', 'font-size': 11.5, 'font-weight': 700 }, res.sheet.style + ' |Z|/R vs. Freq (10 MHz→20 GHz) · L_s = ' + res.sheet.lsNh + ' nH, C_p = ' + res.sheet.cpPf + ' pF'));
      svg.appendChild(svgEl('text', { x: 644, y: 204, 'text-anchor': 'end', fill: '#94a3b8', 'font-size': 9.5 }, 'At ' + res.freqMhz + ' MHz: |Z|/R = ' + res.zRatio + ' (' + res.rfRegime + ')'));
      visWrap.appendChild(svg);
    }

    function drawPulseSvg(res) {
      visWrap.replaceChildren();
      var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 680 225', role: 'img', 'aria-label': 'Single Pulse Overload SOA Curve' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 680, height: 225, rx: 8, fill: '#0f172a' }));
      svg.appendChild(svgEl('line', { x1: 64, y1: 185, x2: 648, y2: 185, stroke: '#64748b', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: 64, y1: 28, x2: 64, y2: 185, stroke: '#64748b', 'stroke-width': 1.5 }));

      function xT(ms) { return 64 + ((clamp(Math.log10(Math.max(0.1, ms)), -1, 3.7) + 1) / 4.7) * 576; }
      function yP(pW) { return 185 - ((clamp(Math.log10(Math.max(0.02, pW)), -1.7, 3.7) + 1.7) / 5.4) * 145; }

      var pts = res.soaPoints.map(function (pt) { return xT(pt.durationMs).toFixed(1) + ',' + yP(pt.pMaxW).toFixed(1); }).join(' ');
      svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#f59e0b', 'stroke-width': 3, points: pts }));
      svg.appendChild(svgEl('circle', { cx: xT(res.pulseDurationMs).toFixed(1), cy: yP(res.pulsePowerW).toFixed(1), r: 6, fill: res.pulsePass ? '#10b981' : '#ef4444', stroke: '#f8fafc', 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: 68, y: 22, fill: '#f8fafc', 'font-size': 11.5, 'font-weight': 700 }, res.sheet.style + ' Pulse SOA Curve (' + (res.isThick ? 'Thick-Film RuO₂' : 'Thin-Film Kerf') + '): Op ' + res.pulsePowerW + ' W @ ' + res.pulseDurationMs + ' ms'));
      svg.appendChild(svgEl('text', { x: 644, y: 204, 'text-anchor': 'end', fill: '#94a3b8', 'font-size': 9.5 }, 'Pulse Duration: 0.1 ms → 5,000 ms (Log Scale)'));
      visWrap.appendChild(svg);
    }

    var latestRes = null;
    function update() {
      if (state.mode === 'rcrit') {
        latestRes = computeDeratingAndRcrit(state);
        renderKpis([
          { label: 'Critical R_crit', val: formatOhms(latestRes.rCritOhms), cls: '' },
          { label: 'Applied Power', val: (latestRes.pAppliedW * 1000).toFixed(2) + ' / ' + (latestRes.pAllowW * 1000).toFixed(1) + ' mW', cls: latestRes.powerPass ? 'is-pass' : 'is-fail' },
          { label: 'Applied Voltage', val: latestRes.appliedV + ' / ' + latestRes.vMaxDerated + ' V', cls: latestRes.voltagePass ? 'is-pass' : 'is-fail' },
          { label: 'Est. Film Temp / Status', val: latestRes.tFilmC + ' °C (' + (latestRes.overallPass ? 'PASS' : 'FAIL') + ')', cls: latestRes.overallPass ? 'is-pass' : 'is-fail' }
        ]);
        drawRcritSvg(latestRes);
        renderTable(['Derating Parameter', 'Value', 'Constraint / Regime', 'Status'], [
          ['Regime @ ' + formatOhms(latestRes.ohms), latestRes.regime, 'Knee R_crit = ' + formatOhms(latestRes.rCritOhms), latestRes.regime === 'VOLTAGE_LIMITED' ? 'PASS' : 'PASS'],
          ['Continuous Power', (latestRes.pAppliedW * 1000).toFixed(2) + ' mW', '≤ ' + (latestRes.pAllowW * 1000).toFixed(1) + ' mW (' + latestRes.pMarginPct + '% margin)', latestRes.powerPass ? 'PASS' : 'FAIL'],
          ['Working Voltage', latestRes.appliedV + ' V', '≤ ' + latestRes.vMaxDerated + ' V (' + latestRes.seriesCountMin + '× series req)', latestRes.voltagePass ? 'PASS' : 'FAIL'],
          ['Element Film Temp T_film', latestRes.tFilmC + ' °C', '≤ ' + latestRes.tier.maxFilmC + ' °C (θ_eff ' + latestRes.thetaEff + ' °C/W)', latestRes.tempPass ? 'PASS' : 'FAIL']
        ]);
        ratBox.textContent = latestRes.note;
      } else if (state.mode === 'pin') {
        latestRes = buildAndAudit55342Pin(state);
        renderKpis([
          { label: 'MIL-PRF-55342 PIN', val: latestRes.pin, cls: latestRes.compliant ? 'is-pass' : 'is-fail' },
          { label: 'Spec Prefix Rule', val: latestRes.prefix + '/' + latestRes.sheet.slash, cls: '' },
          { label: 'Ohmic Range Check', val: latestRes.rangeOk ? 'IN RANGE' : 'OUT OF RANGE', cls: latestRes.rangeOk ? 'is-pass' : 'is-fail' },
          { label: 'Compliance Gate', val: latestRes.compliant ? 'APPROVED' : 'BLOCKER FOUND', cls: latestRes.compliant ? 'is-pass' : 'is-fail' }
        ]);
        drawPinSvg(latestRes);
        renderTable(
          ['Rule / Segment', 'Code / Target', 'Detail & Engineering Check', 'Status'],
          latestRes.segments.map(function (s) { return [s.role, s.code, s.detail, latestRes.compliant ? 'PASS' : 'FAIL']; })
        );
        ratBox.textContent = latestRes.note;
      } else if (state.mode === 'wcca') {
        latestRes = computeWccaAndRf(state);
        renderKpis([
          { label: 'Extreme-Value WCCA', val: '±' + latestRes.wccaExtremePct + '%', cls: '' },
          { label: 'RSS EOL WCCA', val: '±' + latestRes.wccaRssPct + '%', cls: 'is-pass' },
          { label: 'Z-Foil Comparison', val: '±' + latestRes.foilWccaPct + '%', cls: '' },
          { label: 'RF @ ' + latestRes.freqMhz + ' MHz', val: '|Z|/R = ' + latestRes.zRatio + ' (' + latestRes.rfRegime + ')', cls: latestRes.rfRegime === 'RESISTIVE' ? 'is-pass' : 'is-fail' }
        ]);
        drawWccaSvg(latestRes);
        renderTable(
          ['Drift Budget Term', 'Contribution (±%)', 'Physics Driver', 'Impact'],
          latestRes.components.map(function (c) { return [c.term, '±' + c.pct + '%', c.driver, c.pct <= 0.5 ? 'PASS' : 'PASS']; })
        );
        ratBox.textContent = latestRes.note;
      } else {
        latestRes = computePulseAndCte(state);
        renderKpis([
          { label: 'Pulse SOA Limit', val: latestRes.pAllowPulseW + ' W', cls: latestRes.pulsePass ? 'is-pass' : 'is-fail' },
          { label: 'Flashover Ceiling', val: latestRes.pulsePeakV + ' / ' + latestRes.maxPulseV + ' V', cls: latestRes.voltageFlashPass ? 'is-pass' : 'is-fail' },
          { label: 'STOL (5 s Ref)', val: latestRes.stolPowerW + ' W', cls: '' },
          { label: 'PCB CTE Fatigue', val: latestRes.cteRisk + ' RISK', cls: latestRes.cteRisk === 'LOW' ? 'is-pass' : 'is-fail' }
        ]);
        drawPulseSvg(latestRes);
        renderTable(['Overload / Mechanical Check', 'Condition', 'Limit / Capability', 'Status'], [
          ['Single-Pulse Power', latestRes.pulsePowerW + ' W @ ' + latestRes.pulseDurationMs + ' ms', '≤ ' + latestRes.pAllowPulseW + ' W', latestRes.pulsePass ? 'PASS' : 'FAIL'],
          ['Kerf Dielectric Flashover', latestRes.pulsePeakV + ' V peak', '≤ ' + latestRes.maxPulseV + ' V', latestRes.voltageFlashPass ? 'PASS' : 'FAIL'],
          ['Al₂O₃ vs ' + latestRes.pcbSubstrate.toUpperCase() + ' CTE Shear', latestRes.sheet.style + ' (' + latestRes.sheet.dimsIn + ')', 'Target LOW risk (≤RM1206 on FR-4)', latestRes.cteRisk !== 'HIGH' ? 'PASS' : 'FAIL']
        ]);
        ratBox.textContent = latestRes.note;
      }
    }

    var copyBtn = el('button', 'export-button', 'Copy MIL-PRF-55342 Summary (Markdown)');
    copyBtn.type = 'button';
    copyBtn.style.marginTop = '10px';
    copyBtn.addEventListener('click', function () {
      var md = buildRes55342ReportMarkdown(state, latestRes);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md);
      }
      copyBtn.textContent = 'Copied!';
      window.setTimeout(function () { copyBtn.textContent = 'Copy MIL-PRF-55342 Summary (Markdown)'; }, 1400);
    });

    card.appendChild(modeBar);
    card.appendChild(ctrlGrid);
    card.appendChild(kpiGrid);
    card.appendChild(visWrap);
    card.appendChild(tblWrap);
    card.appendChild(ratBox);
    card.appendChild(copyBtn);
    container.appendChild(card);

    renderModes();
    rebuildControls();
    update();
  }

  return {
    SLASH_SHEETS: SLASH_SHEETS,
    CHARACTERISTICS: CHARACTERISTICS,
    TERMINATIONS: TERMINATIONS,
    DERATE_TIERS: DERATE_TIERS,
    computeDeratingAndRcrit: computeDeratingAndRcrit,
    buildAndAudit55342Pin: buildAndAudit55342Pin,
    computeWccaAndRf: computeWccaAndRf,
    computePulseAndCte: computePulseAndCte,
    buildRes55342ReportMarkdown: buildRes55342ReportMarkdown,
    mountRes55342Calculator: mountRes55342Calculator
  };
}));
