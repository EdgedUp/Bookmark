/*
 * DLA MilSpec Finder — DPA Thinning Metallization & Current Density MRB Calculator
 * Microcircuit & Semiconductor DPA (MIL-PRF-38535 / MIL-STD-883 TM 2018 / MIL-STD-1580 / MIL-PRF-19500).
 * Models step coverage, SEM tilt correction, J = I / (W * t_min), pulsed RMS Joule heating,
 * Black's Equation MTF, live SVG diagnostics, worked subscript formulas, and vector PDF export.
 * Offline UMD-lite module; all DOM built safely via createElement / createElementNS.
 */
(function (root) {
  'use strict';

  var KB_EV_K = 8.617333e-5;

  var METAL_ALLOYS = [
    { id: 'al_pure', label: 'Pure Al (Legacy Bipolar / Linear)', jMaxSpace: 2e5, eaEv: 0.55, n: 2.0, aFactor: 1.0e9, hasShunt: false, note: 'Lowest EM resistance; prone to hillock/void growth above 2×10⁵ A/cm².' },
    { id: 'al_si', label: 'Al-1%Si (Standard Rad-Hard CMOS/Bipolar)', jMaxSpace: 2e5, eaEv: 0.60, n: 2.0, aFactor: 3.0e8, hasShunt: false, note: 'Si suppresses junction spiking; EM limit remains ~2×10⁵ A/cm².' },
    { id: 'al_cu', label: 'Al-0.5%Cu (Space-Grade Sub-Micron CMOS)', jMaxSpace: 5e5, eaEv: 0.80, n: 2.0, aFactor: 1.0e7, hasShunt: false, note: 'Cu segregates at grain boundaries, raising EM ceiling to ~5×10⁵ A/cm².' },
    { id: 'al_cu_tiw', label: 'Al-Cu + TiW/TiN Refractory Barrier Shunt', jMaxSpace: 5e5, eaEv: 0.85, n: 2.0, aFactor: 3.0e6, hasShunt: true, note: 'Refractory TiW/TiN underlayer acts as a redundant current shunt if Al voids.' },
    { id: 'cu_damascene', label: 'Damascene Cu + TaN/Ta Barrier', jMaxSpace: 1e6, eaEv: 0.95, n: 1.8, aFactor: 4.0e4, hasShunt: true, note: 'High EM threshold (~1×10⁶ A/cm²); watch for CMP dishing and barrier continuity.' },
    { id: 'au_tiw', label: 'Au / TiW (GaAs / GaN MMIC & RFIC)', jMaxSpace: 5e5, eaEv: 0.85, n: 2.0, aFactor: 3.0e6, hasShunt: true, note: 'High EM resistance; thinning over air-bridges or mesa steps still concentrates J.' }
  ];

  var STEP_TYPES = [
    { id: 'contact', label: 'Contact Window (M1 → Si / Poly)', classVLimitPct: 50, classBLimitPct: 30, note: 'Metal 1 drops through SiO2/BPSG to active Si or Poly; steepest aspect ratio (TM 2018 Class V: >=50%).' },
    { id: 'via', label: 'Inter-Layer Via (M2 → M1)', classVLimitPct: 50, classBLimitPct: 30, note: 'Upper metal drops through ILD to lower metal; PVD Al necks at upper rim (TM 2018 Class V: >=50%).' },
    { id: 'crossover', label: 'Metal / Poly Crossover (M2 over M1/Poly)', classVLimitPct: 30, classBLimitPct: 30, note: 'Upper trace climbs over insulated lower line; general topography step (TM 2018: >=30%).' },
    { id: 'field_oxide', label: 'Field Oxide / LOCOS / Mesa Step', classVLimitPct: 30, classBLimitPct: 30, note: 'Trace transitions from thin gate oxide onto thick field oxide; general topography step (TM 2018: >=30%).' }
  ];

  var MRB_LOT_CHECKLIST = [
    { id: 'sample_incidence', label: '1/3 vs. 3/3 Sample Incidence Verified (MIL-STD-1580)', note: 'Confirm whether thinning is isolated to 1 die/site or systemic across all 3 DPA dice.' },
    { id: 'wafer_traceability', label: 'Wafer / Diffusion Lot Traceability Confirmed', note: 'Verify all flight parts share the same wafer lot / date code as the DPA sample.' },
    { id: 'barrier_eds', label: 'Refractory Barrier (TiW/TiN/TaN) Continuity Checked', note: 'Confirm via high-mag SEM/EDS that barrier underlayer is intact with no voids.' },
    { id: 'artifact_exclusion', label: 'DPA Prep Artifacts Excluded (Curtaining / Wet Over-Etch / Tilt)', note: 'Confirm low-kV polish, direct Pt-strap FIB, and sin(theta)/cut-angle corrections.' },
    { id: 'escalation_gate', label: 'Escalation Gate Evaluated (Extra DPA Sample / 1000-hr Life Test)', note: 'Define whether borderline coverage (<20%) triggers 2nd DPA sample or burn-in screen.' }
  ];

  function estimateCurrentBound(params) {
    var p = params || {};
    var mode = p.mode || 'output_pin';
    if (mode === 'power_bus') {
      var iCc = Math.max(0.01, Number(p.iCcMa) || 120);
      var nRails = Math.max(1, Number(p.nRails) || 4);
      var iBus = roundTo(iCc / nRails, 3);
      return {
        mode: 'power_bus',
        label: 'Power Bus (I_CC / N_rails)',
        currentMode: 'dc',
        currentMa: iBus,
        dutyPct: 100,
        iAvgMa: iBus,
        iRmsMa: iBus
      };
    }
    if (mode === 'cmos_switch') {
      var cPf = Math.max(0.1, Number(p.cLoadPf) || 15);
      var vdd = Math.max(0.5, Number(p.vddV) || 3.3);
      var fMhz = Math.max(0.01, Number(p.freqMhz) || 20);
      var rOn = Math.max(1, Number(p.rOnOhm) || 50);
      var iAvgMa = cPf * 1e-12 * vdd * (fMhz * 1e6) * 1000;
      var iPkMa = (vdd / rOn) * 1000;
      var duty = clamp((iAvgMa / Math.max(1e-6, iPkMa)) * 100, 0.5, 100);
      var iRmsMa = iPkMa * Math.sqrt(duty / 100);
      return {
        mode: 'cmos_switch',
        label: 'CMOS Switching (C·V_DD·f_sw)',
        currentMode: 'pulsed',
        currentMa: roundTo(iPkMa, 3),
        dutyPct: roundTo(duty, 2),
        iAvgMa: roundTo(iAvgMa, 3),
        iRmsMa: roundTo(iRmsMa, 3)
      };
    }
    var iOh = Math.max(0.01, Number(p.iOhMa) || 24);
    var iOl = Math.max(0.01, Number(p.iOlMa) || 24);
    var nFingers = Math.max(1, Number(p.nFingers) || 4);
    var iPin = roundTo(Math.max(iOh, iOl) / nFingers, 3);
    return {
      mode: 'output_pin',
      label: 'Output Pin (max(I_OH, I_OL) / N_fingers)',
      currentMode: 'dc',
      currentMa: iPin,
      dutyPct: 100,
      iAvgMa: iPin,
      iRmsMa: iPin
    };
  }

  var DPA_SCENARIOS = [
    {
      id: 'bias_use_as_is',
      label: 'Ex 1: Bias Trace (22% Cov · 150 µA · USE-AS-IS)',
      cfg: { alloyId: 'al_si', tNomUm: 1.0, tMinUm: 0.22, tiltDeg: 90, widthUm: 4.0, currentMode: 'dc', currentMa: 0.15, dutyPct: 100, tjC: 110, missionYears: 15, hasCrack: false, specClass: 'V' }
    },
    {
      id: 'driver_reject',
      label: 'Ex 2: Output Driver (28% Cov · 50 mA · REJECT)',
      cfg: { alloyId: 'al_pure', tNomUm: 1.0, tMinUm: 0.28, tiltDeg: 90, widthUm: 2.0, currentMode: 'dc', currentMa: 50, dutyPct: 100, tjC: 125, missionYears: 15, hasCrack: false, specClass: 'V' }
    },
    {
      id: 'pulsed_shunt',
      label: 'Ex 3: Pulsed Driver + TiW (35% · 80 mA @ 10%)',
      cfg: { alloyId: 'al_cu_tiw', tNomUm: 1.2, tMinUm: 0.42, tiltDeg: 90, widthUm: 6.0, currentMode: 'pulsed', currentMa: 80, dutyPct: 10, tjC: 115, missionYears: 15, hasCrack: false, specClass: 'V' }
    },
    {
      id: 'crack_reject',
      label: 'Ex 4: Micro-Crack / <10% Cov (Structural REJECT)',
      cfg: { alloyId: 'al_cu', tNomUm: 1.0, tMinUm: 0.08, tiltDeg: 90, widthUm: 5.0, currentMode: 'dc', currentMa: 0.05, dutyPct: 100, tjC: 85, missionYears: 10, hasCrack: true, specClass: 'V' }
    },
    {
      id: 'power_bus_shared',
      label: 'Ex 5: Wide Shared Bus (32% Cov · 12 mA · USE-AS-IS)',
      cfg: { alloyId: 'al_cu', tNomUm: 1.2, tMinUm: 0.38, tiltDeg: 90, widthUm: 20.0, currentMode: 'dc', currentMa: 12, dutyPct: 100, tjC: 110, missionYears: 15, hasCrack: false, specClass: 'V' }
    },
    {
      id: 'hot_ldo_reject',
      label: 'Ex 6: Hot LDO Pass Trace (40% Cov · 25 mA @ 135 °C)',
      cfg: { alloyId: 'al_si', tNomUm: 1.0, tMinUm: 0.40, tiltDeg: 90, widthUm: 3.0, currentMode: 'dc', currentMa: 25, dutyPct: 100, tjC: 135, missionYears: 15, hasCrack: false, specClass: 'V' }
    }
  ];

  var VAR_CONTEXT_GUIDE = [
    {
      varName: 'Step Type (Topography)',
      howAcquired: 'Identified in SEM/optical plan view: Contact Window (M1→Si), Inter-Layer Via (M2→M1), Crossover (M2 over M1/Poly), or Field Oxide (LOCOS).',
      significance: 'Sets TM 2018 threshold (50% Contact/Via Class V vs. 30% Crossover/Field). Steps are measured instead of flats because directional PVD shadowing makes sidewalls the weakest series link.'
    },
    {
      varName: 'Metallization Alloy',
      howAcquired: 'Vendor Process/PDK spec, MIL-PRF-38535 QML baseline, or SEM/EDS elemental scan during DPA.',
      significance: 'Sets electromigration ceiling J_max (2×10⁵ A/cm² for Pure Al/Al-Si vs. 5×10⁵ for Al-Cu) and activation energy E_a (0.55–0.95 eV).'
    },
    {
      varName: 't_nom & t_min (µm)',
      howAcquired: 'Ga+ FIB cross-section perpendicular to trace (with Pt protective strap) imaged via high-mag SEM per MIL-STD-883 TM 2018.',
      significance: 'Step coverage = t_min / t_nom. TM 2018 requires ≥30% (general) or ≥50% (contacts/Class V). t_min governs neck area A_min.'
    },
    {
      varName: 'SEM Tilt Angle θ (°)',
      howAcquired: 'Read from SEM stage tilt (typically 52° for dual-beam FIB/SEM, or 90° if SEM tilt-correction cursor is already enabled).',
      significance: 'Uncorrected 52° imaging foreshortens vertical thickness by sin(52°) = 0.788; t_true = t_apparent / sin(θ).'
    },
    {
      varName: 'Trace Width W (µm)',
      howAcquired: 'Measured from top-down optical/SEM image at the exact thinned oxide step (or from foundry GDSII layout rule).',
      significance: 'Cross-sectional area A_min = W · t_min. Narrow driver fingers (1–3 µm) concentrate J far faster than wide power buses.'
    },
    {
      varName: 'Current I & Duty (%)',
      howAcquired: 'Bounded from datasheet I_OH/I_OL, bias spec, I_CC / parallel rail count, or SPICE netlist worst-case.',
      significance: 'I_avg = I_pk · D drives unidirectional EM atom transport; I_RMS = I_pk · √D drives local I²R Joule heating in the neck.'
    },
    {
      varName: 'Junction Temp T_j (°C)',
      howAcquired: 'Worst-case flight ambient/case temp + (P_diss · θ_JC) from spaceflight thermal derating analysis (EEE-INST-002).',
      significance: 'Black\'s MTF drops exponentially with T_j via exp(E_a / k_B T_j); every +10–15 °C roughly halves EM lifetime.'
    },
    {
      varName: 'Physical Crack / Void',
      howAcquired: 'High-mag SEM inspection of the FIB face looking for grain-boundary separations, mouse-bites, or <10% necking.',
      significance: 'Physical cracks cannot be waived by low J—thermal cycling (-55/+125 °C) propagates discontinuities into hard opens.'
    }
  ];

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function roundTo(v, d) {
    var f = Math.pow(10, d || 2);
    return Math.round(v * f) / f;
  }

  function getAlloyById(id) {
    for (var i = 0; i < METAL_ALLOYS.length; i += 1) {
      if (METAL_ALLOYS[i].id === id) return METAL_ALLOYS[i];
    }
    return METAL_ALLOYS[1];
  }

  function getStepTypeById(id) {
    for (var i = 0; i < STEP_TYPES.length; i += 1) {
      if (STEP_TYPES[i].id === id) return STEP_TYPES[i];
    }
    return STEP_TYPES[0];
  }

  function computeThinningMetalMetrics(req) {
    var r = req || {};
    var alloy = getAlloyById(r.alloyId || 'al_si');
    var stepType = getStepTypeById(r.stepType || 'contact');
    var tNomAppUm = Math.max(0.05, Number(r.tNomUm) || 1.0);
    var tMinAppUm = clamp(Number(r.tMinUm) || 0.25, 0.005, tNomAppUm * 1.2);
    var tiltDeg = clamp(Number(r.tiltDeg) || 90, 30, 90);
    var sinTheta = tiltDeg < 89.5 ? Math.sin(tiltDeg * Math.PI / 180) : 1.0;
    var tNomTrueUm = tNomAppUm / sinTheta;
    var tMinTrueUm = tMinAppUm / sinTheta;

    var widthUm = Math.max(0.1, Number(r.widthUm) || 4.0);
    var cutAngleDeg = clamp(Number(r.cutAngleDeg) || 90, 45, 90);
    var obliqueWarning = cutAngleDeg < 88;
    var sinPhi = cutAngleDeg < 89.5 ? Math.sin(cutAngleDeg * Math.PI / 180) : 1.0;
    var widthTrueUm = widthUm * sinPhi;
    var traceLengthUm = Math.max(0, Number(r.traceLengthUm) || 0);
    var currentMode = r.currentMode === 'pulsed' ? 'pulsed' : 'dc';
    var currentMa = Math.max(0.0001, Number(r.currentMa) || 0.15);
    var dutyPct = currentMode === 'pulsed' ? clamp(Number(r.dutyPct) || 10, 0.5, 100) : 100;
    var tjC = clamp(Number(r.tjC) || 110, -55, 200);
    var missionYears = clamp(Number(r.missionYears) || 15, 0.5, 40);
    var hasCrack = Boolean(r.hasCrack);
    var specClass = r.specClass === 'B' ? 'B' : 'V';

    var stepCoveragePct = (tMinTrueUm / tNomTrueUm) * 100;
    var tm2018LimitPct = specClass === 'V' ? stepType.classVLimitPct : stepType.classBLimitPct;
    var tm2018VisualPass = !hasCrack && stepCoveragePct >= tm2018LimitPct;

    var areaMinCm2 = (widthTrueUm * 1e-4) * (tMinTrueUm * 1e-4);
    var areaNomCm2 = (widthTrueUm * 1e-4) * (tNomTrueUm * 1e-4);

    var iPeakA = currentMa / 1000;
    var iAvgA = currentMode === 'pulsed' ? iPeakA * (dutyPct / 100) : iPeakA;
    var iRmsA = currentMode === 'pulsed' ? iPeakA * Math.sqrt(dutyPct / 100) : iPeakA;

    var jAvgACm2 = iAvgA / areaMinCm2;
    var jRmsACm2 = iRmsA / areaMinCm2;
    var jPeakACm2 = iPeakA / areaMinCm2;
    var jNomACm2 = iAvgA / areaNomCm2;

    var jRatioPct = (jAvgACm2 / alloy.jMaxSpace) * 100;
    var jMarginFactor = alloy.jMaxSpace / Math.max(1e-3, jAvgACm2);

    var tk = tjC + 273.15;
    var expTerm = Math.exp(alloy.eaEv / (KB_EV_K * tk));
    var jEffNom = Math.max(100, jNomACm2);
    var jEffThin = Math.max(100, jAvgACm2);
    var mtfNomHours = alloy.aFactor * Math.pow(jEffNom, -alloy.n) * expTerm;
    var mtfThinHours = alloy.aFactor * Math.pow(jEffThin, -alloy.n) * expTerm;
    var mtfThinYears = mtfThinHours / 8760;
    var mtfReductionFactor = Math.pow(tNomTrueUm / tMinTrueUm, alloy.n);

    var blechCritACm = alloy.id === 'cu_damascene' ? 3000 : 1500;
    var blechProductACm = traceLengthUm > 0 ? roundTo(jAvgACm2 * (traceLengthUm * 1e-4), 1) : 0;
    var blechImmortal = traceLengthUm > 0 && blechProductACm < blechCritACm;
    var maxAllowableJForMtf = Math.pow((alloy.aFactor * expTerm) / (missionYears * 2 * 8760), 1 / alloy.n);
    var maxAllowableIMa = roundTo(Math.min(alloy.jMaxSpace, maxAllowableJForMtf) * areaMinCm2 * 1000, 3);
    var lnReq = Math.log((missionYears * 2 * 8760) / (alloy.aFactor * Math.pow(jEffThin, -alloy.n)));
    var maxAllowableTjC = lnReq > 0 ? roundTo(clamp((alloy.eaEv / (KB_EV_K * lnReq)) - 273.15, -55, 250), 1) : 250;

    var emCurve = [];
    for (var ci = 0; ci <= 24; ci += 1) {
      var jPt = Math.pow(10, 3 + (ci / 24) * 4);
      var mtfPtYrs = (alloy.aFactor * Math.pow(jPt, -alloy.n) * expTerm) / 8760;
      emCurve.push({ j: jPt, mtfYears: mtfPtYrs });
    }

    var disposition = 'USE_AS_IS';
    var dispositionLabel = 'USE-AS-IS JUSTIFIED';
    var rationale = '';

    if (hasCrack || stepCoveragePct < 10) {
      disposition = 'REJECT';
      dispositionLabel = 'REJECT — STRUCTURAL';
      rationale = hasCrack
        ? 'Physical crack/void discontinuity observed in cross-section. Cannot be waived by low current density; thermal cycling will propagate the open.'
        : 'Step coverage (' + roundTo(stepCoveragePct, 1) + '%) is <10% severe constriction. Measurement uncertainty and thermal-fatigue open risk prohibit Use-As-Is.';
    } else if (jAvgACm2 > alloy.jMaxSpace || mtfThinYears < missionYears * 2) {
      disposition = 'REJECT';
      dispositionLabel = 'REJECT — EM LIMIT EXCEEDED';
      rationale = 'Thinned cross-section drives J_avg = ' + Math.round(jAvgACm2).toLocaleString('en-US') + ' A/cm² (' + roundTo(jRatioPct, 1) + '% of ' + alloy.jMaxSpace.toExponential(1) + ' A/cm² MIL-PRF-38535 limit); Black MTF (' + roundTo(mtfThinYears, 1) + ' yr) lacks ≥2× margin over ' + missionYears + '-yr mission.';
    } else if (jRatioPct > 65 || jRmsACm2 > alloy.jMaxSpace * 1.5 || stepCoveragePct < 20) {
      disposition = 'CONDITIONAL';
      dispositionLabel = 'CONDITIONAL — MRB REVIEW';
      rationale = 'J_avg (' + roundTo(jRatioPct, 1) + '% of J_max) is below the EM ceiling, but elevated RMS Joule heating or <20% step coverage requires layout/shunt verification before MRB approval.';
    } else {
      disposition = 'USE_AS_IS';
      dispositionLabel = 'USE-AS-IS JUSTIFIED';
      rationale = 'Although step coverage (' + roundTo(stepCoveragePct, 1) + '%) fails TM 2018 visual (' + tm2018LimitPct + '%), J_avg = ' + Math.round(jAvgACm2).toLocaleString('en-US') + ' A/cm² is ' + roundTo(jMarginFactor, 1) + '× below ' + alloy.label + ' EM limit with ' + roundTo(mtfThinYears, 1) + ' yr Black MTF.';
    }

    return {
      alloy: alloy,
      stepType: stepType,
      tNomUm: tNomAppUm,
      tMinUm: tMinAppUm,
      tiltDeg: tiltDeg,
      sinTheta: roundTo(sinTheta, 4),
      tNomTrueUm: roundTo(tNomTrueUm, 3),
      tMinTrueUm: roundTo(tMinTrueUm, 3),
      widthUm: widthUm,
      cutAngleDeg: cutAngleDeg,
      obliqueWarning: obliqueWarning,
      traceLengthUm: traceLengthUm,
      blechProductACm: blechProductACm,
      blechCritACm: blechCritACm,
      blechImmortal: blechImmortal,
      maxAllowableIMa: maxAllowableIMa,
      maxAllowableTjC: maxAllowableTjC,
      currentMode: currentMode,
      currentMa: currentMa,
      dutyPct: dutyPct,
      tjC: tjC,
      missionYears: missionYears,
      hasCrack: hasCrack,
      specClass: specClass,
      stepCoveragePct: roundTo(stepCoveragePct, 1),
      tm2018LimitPct: tm2018LimitPct,
      tm2018VisualPass: tm2018VisualPass,
      areaMinCm2: areaMinCm2,
      areaNomCm2: areaNomCm2,
      iAvgA: iAvgA,
      iRmsA: iRmsA,
      jAvgACm2: Math.round(jAvgACm2),
      jRmsACm2: Math.round(jRmsACm2),
      jPeakACm2: Math.round(jPeakACm2),
      jNomACm2: Math.round(jNomACm2),
      jMaxSpaceACm2: alloy.jMaxSpace,
      jRatioPct: roundTo(jRatioPct, 2),
      jMarginFactor: roundTo(jMarginFactor, 1),
      mtfNomHours: mtfNomHours,
      mtfThinHours: mtfThinHours,
      mtfThinYears: roundTo(mtfThinYears, 1),
      mtfReductionFactor: roundTo(mtfReductionFactor, 1),
      emCurve: emCurve,
      disposition: disposition,
      dispositionLabel: dispositionLabel,
      rationale: rationale
    };
  }

  function buildMrbRationaleMarkdown(req, res, options) {
    var r = res || computeThinningMetalMetrics(req);
    var opts = options || {};
    var lines = [
      '### DPA Thinning Metallization — Current Density & EM MRB Summary (MIL-PRF-38535 / MIL-STD-883 TM 2018)',
      '- **Step Topography**: ' + r.stepType.label + ' — ' + r.stepType.note,
      '- **Why Steps Are Measured vs. Flats**: PVD sputter flux is directional (line-of-sight), so flat metal receives 100% flux (t_nom) while vertical/sloped sidewalls are shadowed (t_min). Because current flows in series, the thinned step neck governs peak J and EM voiding.',
      '- **Metallurgy**: ' + r.alloy.label + ' (Space J_max = ' + r.jMaxSpaceACm2.toExponential(1) + ' A/cm², E_a = ' + r.alloy.eaEv + ' eV)',
      '- **DPA Geometry**: t_nom = ' + r.tNomTrueUm + ' µm, t_min = ' + r.tMinTrueUm + ' µm (Tilt θ = ' + r.tiltDeg + '°, Cut φ = ' + r.cutAngleDeg + '°), Width W = ' + r.widthUm + ' µm → **Step Coverage = ' + r.stepCoveragePct + '%** (TM 2018 Class ' + r.specClass + ' limit: ' + r.tm2018LimitPct + '%)',
      '- **Cross-Section Area (A_min)**: ' + r.areaMinCm2.toExponential(3) + ' cm²',
      '- **Operating Current**: ' + (r.currentMode === 'pulsed' ? (r.currentMa + ' mA pk @ ' + r.dutyPct + '% duty (I_avg = ' + roundTo(r.iAvgA * 1000, 3) + ' mA)') : (r.currentMa + ' mA DC')) + ' at T_j = ' + r.tjC + ' °C',
      '- **Calculated Current Density (J_avg / J_RMS)**: ' + r.jAvgACm2.toLocaleString('en-US') + ' / ' + r.jRmsACm2.toLocaleString('en-US') + ' A/cm² (' + r.jRatioPct + '% of J_max; ' + r.jMarginFactor + '× margin)',
      '- **Black\'s Equation MTF (thinned)**: ' + r.mtfThinYears + ' years (MTF reduction factor vs. nominal: ' + r.mtfReductionFactor + '×)',
      '- **Margin-to-Pass Headroom**: Max Allowable I = ' + r.maxAllowableIMa + ' mA · Max Allowable T_j (2× mission) = ' + r.maxAllowableTjC + ' °C' + (r.traceLengthUm > 0 ? (' · Blech (j·L) = ' + r.blechProductACm + ' A/cm (' + (r.blechImmortal ? 'BELOW ' + r.blechCritACm + ' IMMORTAL' : 'ABOVE ' + r.blechCritACm + ' A/cm') + ')') : ''),
      '- **MRB Disposition**: **' + r.dispositionLabel + '** — ' + r.rationale
    ];
    if (Array.isArray(opts.sites) && opts.sites.length > 0) {
      lines.push('', '#### Multi-Site DPA Batch (' + opts.sites.length + ' Sites)');
      opts.sites.forEach(function (s, idx) {
        lines.push((idx + 1) + '. **' + s.siteName + '** (' + s.res.stepType.label + '): Cov ' + s.res.stepCoveragePct + '% · J_avg ' + s.res.jAvgACm2.toLocaleString('en-US') + ' A/cm² · MTF ' + s.res.mtfThinYears + ' yr → **' + s.res.dispositionLabel + '**');
      });
    }
    return lines.join('\n');
  }

  function buildDpaMetalPdfBytes(req, res, PdfReportOverride, options) {
    var Pdf = (PdfReportOverride && typeof PdfReportOverride.createPdfDoc === 'function') ? PdfReportOverride : root.PdfReport;
    var opts = options || ((PdfReportOverride && !PdfReportOverride.createPdfDoc) ? PdfReportOverride : {});
    if (!Pdf && typeof require === 'function') {
      try { Pdf = require('./pdf-report.js'); } catch (e) {}
    }
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var r = res || computeThinningMetalMetrics(req);
    var dateStr = new Date().toISOString().slice(0, 10);
    var doc = Pdf.createPdfDoc({
      continuationTitle: 'DPA THINNING METALLIZATION MRB REPORT',
      continuationSub: r.alloy.label + ' | ' + r.dispositionLabel + ' | ' + dateStr
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;
    var pdfPlain = Pdf.pdfAsciiPlain;
    var wrapLines = Pdf.wrapLines;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 68, '#0f172a');
    var barColor = r.disposition === 'USE_AS_IS' ? '#10b981' : (r.disposition === 'CONDITIONAL' ? '#f59e0b' : '#ef4444');
    doc.fillRect(0, 68, PAGE_W, 3, barColor);
    doc.drawText('MICROCIRCUIT DPA THINNING METALLIZATION MRB REPORT', MARGIN, 24, 12.5, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain('MIL-PRF-38535 (QML-V/Q) | MIL-STD-883 TM 2018 | MIL-STD-1580 | MIL-PRF-19500'), MARGIN, 41, 7.8, 'F1', '#cbd5e1', 'left');
    doc.drawText(pdfPlain('Disposition: ' + r.dispositionLabel + '   |   Generated: ' + dateStr), MARGIN, 55, 7.8, 'F2', '#f8fafc', 'left');
    doc.curY = 82;

    function addLine(txt, font, size, color) {
      var lns = wrapLines(pdfPlain(txt), CONTENT_W - 8, size || 8, font || 'F1');
      doc.ensureSpace(lns.length * (size + 3) + 4);
      lns.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + size, size, font || 'F1', color || '#1e293b', 'left');
        doc.curY += size + 3;
      });
    }

    doc.sectionHeader('1. Executive MRB Disposition & Rationale');
    addLine('DISPOSITION: ' + r.dispositionLabel, 'F2', 9.5, barColor);
    addLine(r.rationale, 'F1', 8.0, '#1e293b');

    doc.sectionHeader('2. DPA Background: What Is a "Step", PVD Shadowing & FIB/SEM');
    addLine('Step Topography: ' + r.stepType.label + ' — ' + r.stepType.note, 'F1', 7.8);
    addLine('Why Steps Are Measured vs. Flats: Directional PVD sputtering coats flat regions at 100% (t_nom) while shadowing vertical/sloped oxide steps (Contact Windows M1->Si, Inter-Layer Vias M2->M1, Crossovers, Field Oxide). Because current flows in series, the thinned sidewall (t_min) dictates peak J and EM voiding.', 'F1', 7.8);
    addLine('Per MIL-STD-883 TM 2018 & MIL-STD-1580, dice are decapsulated, glassivation-stripped (or protected with a Pt strap), milled perpendicular to the trace via Ga+ FIB, and imaged via SEM with tilt correction t_true = t_apparent / sin(theta).', 'F1', 7.8);

    doc.sectionHeader('3. Interactive Geometry & Electromigration Visuals');
    doc.ensureSpace(136);
    var vTopY = doc.curY;
    var halfW = (CONTENT_W - 12) / 2;
    var boxH = 116;

    // Diagram A (Left): 2D Oxide-Step Cross-Section A-A'
    var ax = MARGIN;
    doc.fillRect(ax, vTopY, halfW, boxH, '#0f172a');
    doc.strokeRect(ax, vTopY, halfW, boxH, '#334155', 0.8);
    doc.drawText('A) 2D Oxide-Step Cross-Section (A - A\')', ax + 6, vTopY + 11, 7.4, 'F2', '#f8fafc', 'left');
    var stepBaseY = vTopY + 86;
    doc.fillRect(ax + 6, stepBaseY, halfW - 12, 22, '#1e293b');
    doc.drawPolygon([
      [ax + 6, vTopY + 54], [ax + 96, vTopY + 54], [ax + 118, stepBaseY],
      [ax + halfW - 6, stepBaseY], [ax + halfW - 6, stepBaseY + 12], [ax + 6, stepBaseY + 12]
    ], '#64748b', 0.8, '#334155');
    var pNom = clamp(r.tNomTrueUm * 16, 8, 24);
    var pMin = clamp((r.stepCoveragePct / 100) * pNom, 2, pNom);
    if (r.alloy.hasShunt) {
      doc.drawLine(ax + 6, vTopY + 53, ax + 96, vTopY + 53, '#38bdf8', 1.6);
      doc.drawLine(ax + 96, vTopY + 53, ax + 118, stepBaseY - 1, '#38bdf8', 1.6);
      doc.drawLine(ax + 118, stepBaseY - 1, ax + halfW - 6, stepBaseY - 1, '#38bdf8', 1.6);
    }
    doc.drawPolygon([
      [ax + 6, vTopY + 53 - pNom], [ax + 96 + pMin * 0.65, vTopY + 53 - pNom],
      [ax + 118 + pMin * 0.72, stepBaseY - 1 - pNom], [ax + halfW - 6, stepBaseY - 1 - pNom],
      [ax + halfW - 6, stepBaseY - 1], [ax + 118, stepBaseY - 1], [ax + 96, vTopY + 53], [ax + 6, vTopY + 53]
    ], barColor, 1.2, barColor, '', 'GS1');
    if (r.hasCrack) {
      doc.drawLine(ax + 104, vTopY + 64, ax + 110, vTopY + 76, '#ef4444', 1.8);
    }
    doc.drawText(pdfPlain('t_nom=' + r.tNomTrueUm + ' um'), ax + 10, vTopY + 46 - pNom, 6.8, 'F1', '#e2e8f0', 'left');
    doc.drawText(pdfPlain('t_min=' + r.tMinTrueUm + ' um (' + r.stepCoveragePct + '%)'), ax + 124, vTopY + 68, 6.8, 'F2', barColor, 'left');

    // Diagram B (Right): Top-Down Trace Plan View (W x t_min)
    var bx = MARGIN + halfW + 12;
    doc.fillRect(bx, vTopY, halfW, boxH, '#0f172a');
    doc.strokeRect(bx, vTopY, halfW, boxH, '#334155', 0.8);
    doc.drawText('B) Top-Down Plan View (Trace Width W)', bx + 6, vTopY + 11, 7.4, 'F2', '#f8fafc', 'left');
    var trH = clamp(16 + Math.log10(Math.max(0.5, r.widthUm)) * 22, 16, 46);
    var trY = vTopY + 60 - trH / 2;
    doc.fillRect(bx + 18, trY, halfW - 36, trH, '#1e3a8a', 'GS1');
    doc.strokeRect(bx + 18, trY, halfW - 36, trH, '#60a5fa', 1.0);
    doc.fillRect(bx + halfW * 0.45, trY - 4, 24, trH + 8, barColor, 'GS1');
    doc.drawLine(bx + halfW * 0.45 + 12, vTopY + 20, bx + halfW * 0.45 + 12, vTopY + boxH - 12, '#f8fafc', 1.0, '3 2');
    doc.drawText('A', bx + halfW * 0.45 + 15, vTopY + 26, 6.8, 'F2', '#f8fafc', 'left');
    doc.drawText('A\'', bx + halfW * 0.45 + 15, vTopY + boxH - 14, 6.8, 'F2', '#f8fafc', 'left');
    doc.drawText(pdfPlain('W = ' + r.widthUm + ' um  |  A_min = ' + r.areaMinCm2.toExponential(2) + ' cm^2'), bx + 10, vTopY + boxH - 6, 6.6, 'F1', '#cbd5e1', 'left');
    doc.curY = vTopY + boxH + 10;

    // Diagram C (Full Width): Black's Equation MTF vs Current Density
    doc.ensureSpace(125);
    var cy = doc.curY;
    var ch = 108;
    doc.fillRect(MARGIN, cy, CONTENT_W, ch, '#0f172a');
    doc.strokeRect(MARGIN, cy, CONTENT_W, ch, '#334155', 0.8);
    doc.drawText(pdfPlain('C) Black\'s Equation MTF Curve at T_j = ' + r.tjC + ' C (Log-Log)'), MARGIN + 6, cy + 11, 7.4, 'F2', '#f8fafc', 'left');
    var pL = MARGIN + 40;
    var pR = MARGIN + CONTENT_W - 14;
    var pT = cy + 20;
    var pB = cy + ch - 20;
    var xPdf = function (j) { return pL + (clamp(Math.log10(Math.max(1e3, j)), 3, 7) - 3) / 4 * (pR - pL); };
    var yPdf = function (yr) { return pB - (clamp(Math.log10(Math.max(0.1, yr)), -1, 6) + 1) / 7 * (pB - pT); };
    [1e3, 1e4, 1e5, 1e6, 1e7].forEach(function (jv, idx) {
      var gx = xPdf(jv);
      doc.drawLine(gx, pT, gx, pB, '#334155', 0.5);
      doc.drawText('10^' + (3 + idx), gx, pB + 9, 6.4, 'F1', '#94a3b8', 'center');
    });
    var yM = yPdf(r.missionYears * 2);
    doc.drawLine(pL, yM, pR, yM, '#10b981', 0.9, '3 2');
    doc.drawText('2x Mission (' + (r.missionYears * 2) + ' yr)', pL + 3, yM - 3, 6.2, 'F1', '#10b981', 'left');
    var xJm = xPdf(r.jMaxSpaceACm2);
    doc.drawLine(xJm, pT, xJm, pB, '#f59e0b', 1.0, '3 2');
    doc.drawText('J_max', xJm - 3, pT + 8, 6.4, 'F2', '#f59e0b', 'right');
    var pdfCurvePts = r.emCurve.map(function (pt) { return [xPdf(pt.j), yPdf(pt.mtfYears)]; });
    doc.drawPolygon(pdfCurvePts, '#60a5fa', 1.4, null);
    doc.drawCircle(xPdf(r.jAvgACm2), yPdf(r.mtfThinYears), 3.2, barColor);
    doc.curY = cy + ch + 12;

    doc.sectionHeader('4. Input Variables, Acquisition Method & Engineering Significance');
    VAR_CONTEXT_GUIDE.forEach(function (vg) {
      addLine(vg.varName + ': ' + vg.howAcquired, 'F2', 7.6, '#0f172a');
      addLine('  Significance: ' + vg.significance, 'F1', 7.3, '#475569');
    });

    doc.sectionHeader('5. Step-by-Step Worked Equations & Calculations');
    addLine('1) Tilt-Corrected Thickness: t_nom = ' + r.tNomTrueUm + ' um, t_min = ' + r.tMinTrueUm + ' um (theta = ' + r.tiltDeg + ' deg, sin(theta) = ' + r.sinTheta + ')', 'F1', 7.8);
    addLine('2) Step Coverage % = (t_min / t_nom) x 100 = (' + r.tMinTrueUm + ' / ' + r.tNomTrueUm + ') x 100 = ' + r.stepCoveragePct + '%  [TM 2018 Limit: ' + r.tm2018LimitPct + '%]', 'F1', 7.8);
    addLine('3) Thinned Cross-Section Area A_min = W x t_min = ' + r.widthUm + ' um x ' + r.tMinTrueUm + ' um = ' + r.areaMinCm2.toExponential(3) + ' cm^2', 'F1', 7.8);
    addLine('4) Current Bound: I_avg = ' + roundTo(r.iAvgA * 1000, 4) + ' mA, I_RMS = ' + roundTo(r.iRmsA * 1000, 4) + ' mA (' + r.currentMode.toUpperCase() + ')', 'F1', 7.8);
    addLine('5) Current Density J_avg = I_avg / A_min = ' + r.jAvgACm2 + ' A/cm^2  (' + r.jRatioPct + '% of MIL-PRF-38535 limit ' + r.jMaxSpaceACm2.toExponential(1) + ' A/cm^2; ' + r.jMarginFactor + 'x margin)', 'F2', 7.8, '#0f172a');
    addLine('6) Black\'s Equation MTF = A * J^(-n) * exp(Ea / (k_B * T_j)) at T_j = ' + r.tjC + ' C -> MTF_thinned = ' + r.mtfThinYears + ' yr (Reduction = ' + r.mtfReductionFactor + 'x vs nominal)', 'F2', 7.8, '#0f172a');
    addLine('7) Sensitivity & Blech Headroom: Max Allowable I = ' + r.maxAllowableIMa + ' mA | Max Allowable T_j (2x mission) = ' + r.maxAllowableTjC + ' C' + (r.traceLengthUm > 0 ? (' | Blech j*L = ' + r.blechProductACm + ' A/cm (' + (r.blechImmortal ? 'IMMORTAL' : 'CHECK') + ')') : ''), 'F1', 7.6, '#334155');

    doc.sectionHeader('6. Reference Microcircuit MRB Scenarios');
    DPA_SCENARIOS.forEach(function (sc) {
      var sr = computeThinningMetalMetrics(sc.cfg);
      addLine(sc.label + ' -> J_avg=' + sr.jAvgACm2 + ' A/cm^2, MTF=' + sr.mtfThinYears + ' yr [' + sr.dispositionLabel + ']', 'F1', 7.4, '#334155');
    });

    var hasSites = Array.isArray(opts.sites) && opts.sites.length > 0;
    if (hasSites) {
      doc.sectionHeader('7. Multi-Site DPA Batch Summary (' + opts.sites.length + ' Sites)');
      opts.sites.forEach(function (s, idx) {
        addLine((idx + 1) + '. ' + s.siteName + ' [' + s.res.stepType.label + ']: Cov=' + s.res.stepCoveragePct + '% | J_avg=' + s.res.jAvgACm2 + ' A/cm^2 | MTF=' + s.res.mtfThinYears + ' yr -> ' + s.res.dispositionLabel, 'F1', 7.5, '#1e293b');
      });
    }

    var chkNum = hasSites ? '8' : '7';
    doc.sectionHeader(chkNum + '. MIL-STD-1580 / EEE-INST-002 Lot-Disposition Checklist');
    var chkMap = opts.checklist || {};
    MRB_LOT_CHECKLIST.forEach(function (item) {
      var mark = chkMap[item.id] ? '[X] ' : '[ ] ';
      addLine(mark + item.label + ' — ' + item.note, 'F1', 7.4, chkMap[item.id] ? '#0f172a' : '#475569');
    });

    doc.stampFooters('MIL-PRF-38535 / MIL-STD-883 TM 2018 / MIL-STD-1580 DPA MRB Report');
    return doc.buildBytes();
  }

  /* ========================================================================
   * DOM Helpers with Proper Subscript/Superscript Formatting
   * ======================================================================== */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    return node;
  }

  // Tokens: string | ['sub', text] | ['sup', text] | ['b', text] | ['var', text] | ['frac', numTokens, denTokens]
  function appendRich(parent, tokens) {
    tokens.forEach(function (tk) {
      if (typeof tk === 'string') {
        parent.appendChild(document.createTextNode(tk));
      } else if (Array.isArray(tk)) {
        if (tk[0] === 'frac') {
          var frac = el('span', 'dpam-frac');
          var num = el('span', 'dpam-frac-num');
          var den = el('span', 'dpam-frac-den');
          appendRich(num, tk[1]);
          appendRich(den, tk[2]);
          frac.appendChild(num);
          frac.appendChild(den);
          parent.appendChild(frac);
        } else {
          var tag = tk[0] === 'b' ? 'strong' : tk[0];
          var node = document.createElement(tag);
          if (tk[0] === 'var') node.className = 'dpam-var';
          node.textContent = String(tk[1]);
          parent.appendChild(node);
        }
      }
    });
    return parent;
  }

  function svgRichText(x, y, tokens, attrs) {
    var txt = svgEl('text', Object.assign({ x: x, y: y }, attrs || {}));
    var inSubOrSup = false;
    tokens.forEach(function (tk) {
      if (typeof tk === 'string') {
        var ts = svgEl('tspan', inSubOrSup ? { dy: 0 } : {});
        if (inSubOrSup) { ts.setAttribute('dy', '0'); inSubOrSup = false; }
        ts.textContent = tk;
        txt.appendChild(ts);
      } else if (Array.isArray(tk)) {
        var sub = svgEl('tspan', {
          dy: tk[0] === 'sup' ? '-3.5' : '3',
          'font-size': '7.5'
        });
        sub.textContent = String(tk[1]);
        txt.appendChild(sub);
        inSubOrSup = tk[0] === 'sup' ? 'sup' : 'sub';
      }
    });
    return txt;
  }

  function richSpan(tokens, cls) {
    var sp = el('span', cls || null);
    return appendRich(sp, tokens);
  }

  function renderLiveStepSvg(res) {
    var W = 380;
    var H = 190;
    var stId = res.stepType ? res.stepType.id : 'contact';
    var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Live Oxide Step Coverage Cross-Section' });

    var nomPx = clamp(res.tNomTrueUm * 28, 12, 40);
    var minPx = clamp((res.stepCoveragePct / 100) * nomPx, 2.5, nomPx);
    var metalColor = res.disposition === 'USE_AS_IS' ? '#10b981' : (res.disposition === 'CONDITIONAL' ? '#f59e0b' : '#ef4444');
    var topY = 90 - nomPx;
    var botTopY = 146 - nomPx;

    // Base substrate / lower conductor
    svg.appendChild(svgEl('rect', { x: 0, y: 148, width: W, height: 42, fill: '#1e293b' }));
    if (stId === 'via') {
      // Lower M1 pad at bottom of via
      svg.appendChild(svgEl('rect', { x: 110, y: 146, width: 160, height: 14, fill: '#3b82f6', 'fill-opacity': '0.35', stroke: '#60a5fa', 'stroke-width': 1 }));
    }

    if (stId === 'crossover') {
      // Raised insulated M1/Poly ridge in center
      svg.appendChild(svgEl('rect', { x: 145, y: 112, width: 90, height: 34, fill: '#475569', stroke: '#94a3b8', 'stroke-width': 1 }));
      svg.appendChild(svgEl('rect', { x: 158, y: 122, width: 64, height: 22, fill: '#3b82f6', 'fill-opacity': '0.35', stroke: '#60a5fa', 'stroke-width': 1 }));
      if (res.alloy.hasShunt) {
        svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#38bdf8', 'stroke-width': 3, points: '0,146 130,146 145,112 235,112 250,146 380,146' }));
      }
      svg.appendChild(svgEl('polygon', {
        points: '0,' + botTopY + ' 128,' + botTopY + ' 145,' + (112 - nomPx) + ' 235,' + (112 - nomPx) + ' 252,' + botTopY + ' 380,' + botTopY + ' 380,146 250,146 235,112 145,112 130,146 0,146',
        fill: metalColor, 'fill-opacity': '0.32', stroke: metalColor, 'stroke-width': 1.8
      }));
      topY = 112 - nomPx;
    } else if (stId === 'field_oxide') {
      // Gentle LOCOS bird's-beak transition
      svg.appendChild(svgEl('polygon', {
        points: '0,92 120,92 205,148 380,148 380,162 0,162',
        fill: '#334155', stroke: '#64748b', 'stroke-width': 1
      }));
      if (res.alloy.hasShunt) {
        svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#38bdf8', 'stroke-width': 3, points: '0,90 121,90 206,146 380,146' }));
      }
      svg.appendChild(svgEl('polygon', {
        points: '0,' + topY + ' ' + (120 + minPx * 0.65) + ',' + topY + ' ' + (205 + minPx * 0.72) + ',' + botTopY + ' 380,' + botTopY + ' 380,146 205,146 120,90 0,90',
        fill: metalColor, 'fill-opacity': '0.32', stroke: metalColor, 'stroke-width': 1.8
      }));
    } else {
      // Contact Window (M1->Si) or Inter-Layer Via (M2->M1) trench
      svg.appendChild(svgEl('polygon', {
        points: '0,92 145,92 175,148 380,148 380,162 0,162',
        fill: '#334155', stroke: '#64748b', 'stroke-width': 1
      }));
      if (res.alloy.hasShunt) {
        svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#38bdf8', 'stroke-width': 3, points: '0,90 146,90 176,146 380,146' }));
      }
      svg.appendChild(svgEl('polygon', {
        points: '0,' + topY + ' ' + (145 + minPx * 0.65) + ',' + topY + ' ' + (175 + minPx * 0.72) + ',' + botTopY + ' 380,' + botTopY + ' 380,146 175,146 145,90 0,90',
        fill: metalColor, 'fill-opacity': '0.32', stroke: metalColor, 'stroke-width': 1.8
      }));
    }

    if (res.hasCrack) {
      svg.appendChild(svgEl('polyline', {
        fill: 'none', stroke: '#ef4444', 'stroke-width': 2.4,
        points: '158,112 164,120 156,128 166,136'
      }));
    }

    svg.appendChild(svgRichText(14, Math.max(16, topY - 6), ['t', ['sub', 'nom'], ' = ' + res.tNomTrueUm + ' µm'], { fill: '#e2e8f0', 'font-size': 10, 'font-weight': 700 }));
    svg.appendChild(svgRichText(186, 112, ['t', ['sub', 'min'], ' = ' + res.tMinTrueUm + ' µm (' + res.stepCoveragePct + '%)'], { fill: metalColor, 'font-size': 10.5, 'font-weight': 700 }));
    svg.appendChild(svgRichText(W - 10, 16, ['Cut Plane A – A\''], { 'text-anchor': 'end', fill: '#94a3b8', 'font-size': 9 }));

    var t3 = svgEl('text', { x: 14, y: 176, fill: '#94a3b8', 'font-size': 9.2 });
    t3.textContent = (res.stepType ? res.stepType.label : 'Oxide Step') + (res.alloy.hasShunt ? ' + Barrier Shunt' : '');
    svg.appendChild(t3);

    return svg;
  }

  function renderLiveTopDownSvg(res) {
    var W = 380;
    var H = 190;
    var svg = svgEl('svg', { class: 'dpam-top-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Top-Down Trace Geometry and FIB Cut Plane A-A\'' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: '#0f172a' }));

    var traceH = clamp(24 + Math.log10(Math.max(0.5, res.widthUm)) * 36, 24, 86);
    var traceY = 96 - traceH / 2;
    var stepX = 165;
    var stepW = 40;
    var metalColor = res.disposition === 'USE_AS_IS' ? '#10b981' : (res.disposition === 'CONDITIONAL' ? '#f59e0b' : '#ef4444');

    // Oxide step band running vertically under trace
    svg.appendChild(svgEl('rect', { x: stepX, y: 18, width: stepW, height: H - 36, fill: 'rgba(148,163,184,0.12)', stroke: '#475569', 'stroke-width': 1 }));
    var stepLbl = svgEl('text', { x: stepX + stepW / 2, y: 14, 'text-anchor': 'middle', fill: '#94a3b8', 'font-size': 8.5 });
    stepLbl.textContent = 'Oxide Step Zone';
    svg.appendChild(stepLbl);

    // Horizontal metal trace
    svg.appendChild(svgEl('rect', {
      x: 24, y: traceY, width: W - 48, height: traceH,
      fill: '#3b82f6', 'fill-opacity': '0.24', stroke: '#60a5fa', 'stroke-width': 1.6
    }));

    // Highlighted thinned neck region over the oxide step
    svg.appendChild(svgEl('rect', {
      x: stepX, y: traceY, width: stepW, height: traceH,
      fill: metalColor, 'fill-opacity': '0.35', stroke: metalColor, 'stroke-width': 1.8
    }));

    // Dashed FIB cross-section cut plane A - A' (tilted if oblique cut angle != 90)
    var cutX = stepX + stepW / 2;
    var halfSpan = (H - 44) / 2;
    var dxOblique = Math.tan((90 - (res.cutAngleDeg || 90)) * Math.PI / 180) * halfSpan;
    svg.appendChild(svgEl('line', {
      x1: (cutX - dxOblique).toFixed(1), y1: 22, x2: (cutX + dxOblique).toFixed(1), y2: H - 22,
      stroke: res.obliqueWarning ? '#f59e0b' : '#f8fafc', 'stroke-width': 1.5, 'stroke-dasharray': '5 3'
    }));
    var a1 = svgEl('text', { x: cutX - dxOblique + 5, y: 30, fill: res.obliqueWarning ? '#f59e0b' : '#f8fafc', 'font-size': 10, 'font-weight': 700 });
    a1.textContent = 'A';
    svg.appendChild(a1);
    var a2 = svgEl('text', { x: cutX + dxOblique + 5, y: H - 22, fill: res.obliqueWarning ? '#f59e0b' : '#f8fafc', 'font-size': 10, 'font-weight': 700 });
    a2.textContent = 'A\'';
    svg.appendChild(a2);
    if (res.obliqueWarning) {
      var obLbl = svgEl('text', { x: W - 10, y: 14, 'text-anchor': 'end', fill: '#f59e0b', 'font-size': 8.5, 'font-weight': 700 });
      obLbl.textContent = 'Oblique Cut φ=' + res.cutAngleDeg + '°';
      svg.appendChild(obLbl);
    }

    // Width dimension bracket on left
    svg.appendChild(svgEl('line', { x1: 58, y1: traceY, x2: 58, y2: traceY + traceH, stroke: '#e2e8f0', 'stroke-width': 1.2 }));
    svg.appendChild(svgEl('line', { x1: 53, y1: traceY, x2: 63, y2: traceY, stroke: '#e2e8f0', 'stroke-width': 1.2 }));
    svg.appendChild(svgEl('line', { x1: 53, y1: traceY + traceH, x2: 63, y2: traceY + traceH, stroke: '#e2e8f0', 'stroke-width': 1.2 }));
    svg.appendChild(svgRichText(66, 99, ['W = ' + res.widthUm + ' µm'], { fill: '#e2e8f0', 'font-size': 10, 'font-weight': 700 }));

    // Current flow arrow & A_min label
    svg.appendChild(svgEl('line', { x1: 235, y1: 96, x2: 330, y2: 96, stroke: '#fbbf24', 'stroke-width': 2 }));
    svg.appendChild(svgEl('polygon', { points: '330,91 340,96 330,101', fill: '#fbbf24' }));
    svg.appendChild(svgRichText(240, 88, ['I', ['sub', 'avg'], ' = ' + roundTo(res.iAvgA * 1000, 3) + ' mA'], { fill: '#fbbf24', 'font-size': 9.5, 'font-weight': 700 }));
    svg.appendChild(svgRichText(14, H - 8, ['Neck Area A', ['sub', 'min'], ' = W · t', ['sub', 'min'], ' = ' + res.areaMinCm2.toExponential(2) + ' cm', ['sup', '2']], { fill: '#cbd5e1', 'font-size': 9.5 }));

    return svg;
  }

  function renderLiveEmSvg(res) {
    var W = 380;
    var H = 190;
    var padL = 48;
    var padR = 14;
    var padT = 18;
    var padB = 30;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    var xOf = function (j) {
      var lj = clamp(Math.log10(Math.max(1e3, j)), 3, 7);
      return padL + ((lj - 3) / 4) * plotW;
    };
    var yOf = function (yr) {
      var ly = clamp(Math.log10(Math.max(0.1, yr)), -1, 6);
      return padT + plotH - ((ly - (-1)) / 7) * plotH;
    };

    var svg = svgEl('svg', { class: 'dpam-em-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Black Equation MTF vs Current Density' });

    [1e3, 1e4, 1e5, 1e6, 1e7].forEach(function (jv, idx) {
      var gx = xOf(jv);
      svg.appendChild(svgEl('line', { x1: gx, y1: padT, x2: gx, y2: H - padB, stroke: 'rgba(148,163,184,0.18)', 'stroke-width': 1 }));
      svg.appendChild(svgRichText(gx, H - 10, ['10', ['sup', String(3 + idx)]], { 'text-anchor': 'middle', fill: 'currentColor', 'font-size': 9.5, opacity: 0.75 }));
    });

    // 2x Mission Life line
    var yMiss = yOf(res.missionYears * 2);
    svg.appendChild(svgEl('line', { x1: padL, y1: yMiss, x2: W - padR, y2: yMiss, stroke: '#10b981', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }));
    var tm = svgEl('text', { x: padL + 4, y: yMiss - 4, fill: '#10b981', 'font-size': 9 });
    tm.textContent = '2x Mission (' + (res.missionYears * 2) + ' yr)';
    svg.appendChild(tm);

    // J_max vertical line
    var xJmax = xOf(res.jMaxSpaceACm2);
    svg.appendChild(svgEl('line', { x1: xJmax, y1: padT, x2: xJmax, y2: H - padB, stroke: '#f59e0b', 'stroke-width': 1.4, 'stroke-dasharray': '4 3' }));
    svg.appendChild(svgRichText(xJmax - 4, padT + 11, ['J', ['sub', 'max']], { 'text-anchor': 'end', fill: '#f59e0b', 'font-size': 9, 'font-weight': 700 }));

    // Black MTF curve
    var pts = res.emCurve.map(function (pt) { return xOf(pt.j).toFixed(1) + ',' + yOf(pt.mtfYears).toFixed(1); }).join(' ');
    svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#60a5fa', 'stroke-width': 2.2, points: pts }));

    // Operating dot J_avg
    var ox = xOf(res.jAvgACm2);
    var oy = yOf(res.mtfThinYears);
    var dotColor = res.disposition === 'USE_AS_IS' ? '#10b981' : (res.disposition === 'CONDITIONAL' ? '#f59e0b' : '#ef4444');
    svg.appendChild(svgEl('circle', { cx: ox, cy: oy, r: 5, fill: dotColor, stroke: '#ffffff', 'stroke-width': 1.5 }));

    return svg;
  }

  function mountDpaMetalCalculator(container) {
    if (!container || typeof document === 'undefined') return;
    container.textContent = '';

    var state = Object.assign({ traceLengthUm: 0, cutAngleDeg: 90 }, DPA_SCENARIOS[0].cfg);
    var batchSites = [];
    var checklistState = {};

    var card = el('div', 'dpam-calc-card');
    var head = el('div', 'capm-finder-head-bar');
    var hL = el('div', null);
    hL.appendChild(el('h4', null, 'Interactive Microcircuit DPA Current Density & Black\'s Equation MRB Calculator'));
    hL.appendChild(richSpan([
      'Enter FIB/SEM measurements (', 't', ['sub', 'nom'], ', ', 't', ['sub', 'min'], ', tilt θ, trace width ', 'W', ') and worst-case current to compute ',
      'J', ['sub', 'avg'], ', ', 'J', ['sub', 'RMS'], ', Black\'s MTF, and MRB disposition.'
    ]));
    head.appendChild(hL);

    var btnRow = el('div', 'section-export-actions');
    var pdfBtn = el('button', 'saved-link-add', 'Export MRB Report (PDF)');
    pdfBtn.id = 'dpaMetalExportPdfBtn';
    pdfBtn.type = 'button';
    var copyBtn = el('button', 'export-button', 'Copy MRB Rationale (MD)');
    copyBtn.id = 'dpaMetalCopyMrbBtn';
    copyBtn.type = 'button';
    btnRow.appendChild(pdfBtn);
    btnRow.appendChild(copyBtn);
    head.appendChild(btnRow);
    card.appendChild(head);

    var scenBar = el('div', 'capm-pdn-presets');
    scenBar.id = 'dpaMetalScenarioBar';
    var ctrlGrid = el('div', 'capm-finder-controls');
    var kpiWrap = el('div', 'precap-kpi-strip');
    kpiWrap.id = 'dpaMetalKpis';
    var visualsWrap = el('div', 'dpam-visuals-grid');
    var formulasWrap = el('div', 'dpam-formula-grid');
    formulasWrap.id = 'dpaMetalFormulas';
    var sensWrap = el('div', 'dpam-sens-strip');
    sensWrap.id = 'dpaMetalSensitivity';
    var ratBox = el('div', 'dpam-rationale-box');
    ratBox.id = 'dpaMetalRationale';
    var estDetails = el('details', 'dpam-subpanel');
    estDetails.id = 'dpaCurrentEstimator';
    var batchWrap = el('div', 'dpam-subpanel');
    batchWrap.id = 'dpaSiteBatchWrap';
    var chkDetails = el('details', 'dpam-subpanel');
    chkDetails.id = 'dpaMrbChecklistWrap';
    var guideWrap = el('div', 'dpam-var-guide');
    guideWrap.id = 'dpaMetalVarGuide';

    function renderCalc() {
      var res = computeThinningMetalMetrics(state);
      saveDpaMetalSnapshot(state, res);
      kpiWrap.textContent = '';
      var dispCls = res.disposition === 'USE_AS_IS' ? 'is-pass' : (res.disposition === 'CONDITIONAL' ? 'is-marginal' : 'is-fail');

      var kpis = [
        { lbl: ['Step Coverage'], val: [res.stepCoveragePct + '% (TM 2018: ' + res.tm2018LimitPct + '%)'], cls: res.tm2018VisualPass ? 'is-pass' : 'is-fail' },
        { lbl: ['J', ['sub', 'avg'], ' / J', ['sub', 'RMS'], ' (A/cm', ['sup', '2'], ')'], val: [res.jAvgACm2.toLocaleString('en-US') + ' / ' + res.jRmsACm2.toLocaleString('en-US')], cls: '' },
        { lbl: ['J', ['sub', 'max'], ' Margin (38535)'], val: [(res.jMaxSpaceACm2 / 1e5) + '×10', ['sup', '5'], ' (' + res.jMarginFactor + '×)'], cls: res.jRatioPct <= 65 ? 'is-pass' : (res.jRatioPct <= 100 ? 'is-marginal' : 'is-fail') },
        { lbl: ['Black\'s MTF (Thinned)'], val: [(res.mtfThinYears > 1e5 ? '>100,000' : String(res.mtfThinYears)) + ' yr'], cls: res.mtfThinYears >= res.missionYears * 2 ? 'is-pass' : 'is-fail' },
        { lbl: ['MRB Disposition'], val: [res.dispositionLabel], cls: dispCls }
      ];
      kpis.forEach(function (k) {
        var box = el('div', 'mlcc-kpi');
        box.appendChild(richSpan(k.lbl));
        var st = el('strong', k.cls);
        appendRich(st, k.val);
        box.appendChild(st);
        kpiWrap.appendChild(box);
      });

      visualsWrap.textContent = '';
      var v1 = el('div', 'dpam-visual-card');
      v1.appendChild(richSpan([['b', '1. 2D Cross-Section (A – A\')'], ' · ', ['var', 't'], ['sub', 'min'], ' = ' + res.tMinTrueUm + ' µm'], 'dpam-visual-title'));
      v1.appendChild(renderLiveStepSvg(res));
      var vTop = el('div', 'dpam-visual-card');
      vTop.appendChild(richSpan([['b', '2. Top-Down Plan View'], ' · ', ['var', 'W'], ' = ' + res.widthUm + ' µm'], 'dpam-visual-title'));
      vTop.appendChild(renderLiveTopDownSvg(res));
      var v2 = el('div', 'dpam-visual-card');
      v2.appendChild(richSpan([['b', '3. Black\'s Equation MTF'], ' · ', ['var', 'T'], ['sub', 'j'], ' = ' + res.tjC + ' °C'], 'dpam-visual-title'));
      v2.appendChild(renderLiveEmSvg(res));
      visualsWrap.appendChild(v1);
      visualsWrap.appendChild(vTop);
      visualsWrap.appendChild(v2);

      // Step-by-step worked formulas with real stacked fractions & subscripts
      formulasWrap.textContent = '';
      var fRows = [
        [
          ['1. Tilt Correction: ', ['var', 't'], ['sub', 'true'], ' = ', ['frac', [['var', 't'], ['sub', 'app']], ['sin(θ)']]],
          [['var', 't'], ['sub', 'nom'], ' = ', ['frac', [String(res.tNomUm)], ['sin(' + res.tiltDeg + '°)']], ' = ' + res.tNomTrueUm + ' µm · ', ['var', 't'], ['sub', 'min'], ' = ' + res.tMinTrueUm + ' µm']
        ],
        [
          ['2. Step Coverage = ', ['frac', [['var', 't'], ['sub', 'min']], [['var', 't'], ['sub', 'nom']]], ' × 100%'],
          [['frac', [res.tMinTrueUm + ' µm'], [res.tNomTrueUm + ' µm']], ' × 100% = ', ['b', res.stepCoveragePct + '%']]
        ],
        [
          ['3. Neck Area: ', ['var', 'A'], ['sub', 'min'], ' = ', ['var', 'W'], ' · ', ['var', 't'], ['sub', 'min']],
          [res.widthUm + ' µm × ' + res.tMinTrueUm + ' µm = ', ['b', res.areaMinCm2.toExponential(2) + ' cm'], ['sup', '2']]
        ],
        [
          ['4. Current Density: ', ['var', 'J'], ['sub', 'avg'], ' = ', ['frac', [['var', 'I'], ['sub', 'avg']], [['var', 'A'], ['sub', 'min']]]],
          [['frac', [roundTo(res.iAvgA * 1000, 3) + ' mA'], [res.areaMinCm2.toExponential(2) + ' cm', ['sup', '2']]], ' = ', ['b', res.jAvgACm2.toLocaleString('en-US') + ' A/cm'], ['sup', '2']]
        ],
        [
          ['5. Black\'s MTF = ', ['var', 'A'], ' · ', ['var', 'J'], ['sup', '−n'], ' · exp(', ['frac', [['var', 'E'], ['sub', 'a']], [['var', 'k'], ['sub', 'B'], ['var', 'T'], ['sub', 'j']]], ')'],
          ['MTF', ['sub', 'thin'], ' = ', ['b', (res.mtfThinYears > 1e5 ? '>100,000' : String(res.mtfThinYears)) + ' yr'], ' (', res.mtfReductionFactor + '× vs. nominal)']
        ]
      ];
      fRows.forEach(function (fr) {
        var row = el('div', 'dpam-formula-row');
        row.appendChild(richSpan(fr[0], 'dpam-formula-eq'));
        row.appendChild(richSpan(fr[1], 'dpam-formula-val'));
        formulasWrap.appendChild(row);
      });

      ratBox.textContent = '';
      ratBox.className = 'dpam-rationale-box ' + dispCls;
      ratBox.appendChild(el('strong', null, res.dispositionLabel + ': '));
      ratBox.appendChild(document.createTextNode(res.rationale));

      sensWrap.textContent = '';
      var sensItems = [
        { k: ['Max Allowable I (2× Life)'], v: res.maxAllowableIMa + ' mA' },
        { k: ['Max Allowable ', ['var', 'T'], ['sub', 'j'], ' (2× Life)'], v: res.maxAllowableTjC + ' °C' },
        {
          k: ['Blech (', ['var', 'j'], '·', ['var', 'L'], ')'],
          v: res.traceLengthUm > 0
            ? (res.blechProductACm + ' A/cm (' + (res.blechImmortal ? 'Immortal <' + res.blechCritACm : 'Above ' + res.blechCritACm) + ')')
            : 'Enter L (µm) to check'
        }
      ];
      if (res.obliqueWarning) {
        sensItems.push({ k: ['FIB Cut Angle φ'], v: res.cutAngleDeg + '° (Oblique cut correction active)' });
      }
      sensItems.forEach(function (si) {
        var box = el('div', 'dpam-sens-item');
        box.appendChild(richSpan(si.k, 'dpam-sens-k'));
        box.appendChild(el('strong', null, si.v));
        sensWrap.appendChild(box);
      });
    }

    function buildControls() {
      ctrlGrid.textContent = '';
      var allLbl = el('label', 'precap-field');
      allLbl.appendChild(el('span', null, 'Metallization Alloy ▾'));
      var allSel = document.createElement('select');
      allSel.id = 'dpaMetalAlloySel';
      METAL_ALLOYS.forEach(function (a) {
        var o = document.createElement('option');
        o.value = a.id;
        o.textContent = a.label;
        if (state.alloyId === a.id) o.selected = true;
        allSel.appendChild(o);
      });
      allSel.addEventListener('change', function () { state.alloyId = allSel.value; renderCalc(); });
      allLbl.appendChild(allSel);
      allLbl.appendChild(el('small', 'dpam-field-hint', 'From PDK / MIL-PRF-38535 / EDS'));

      var stepLbl = el('label', 'precap-field');
      stepLbl.appendChild(el('span', null, 'Step Topography Type ▾'));
      var stepSel = document.createElement('select');
      stepSel.id = 'dpaMetalStepTypeSel';
      STEP_TYPES.forEach(function (st) {
        var o = document.createElement('option');
        o.value = st.id;
        o.textContent = st.label;
        if ((state.stepType || 'contact') === st.id) o.selected = true;
        stepSel.appendChild(o);
      });
      stepSel.addEventListener('change', function () { state.stepType = stepSel.value; renderCalc(); });
      stepLbl.appendChild(stepSel);
      stepLbl.appendChild(el('small', 'dpam-field-hint', 'Contact/Via (50%) vs. Crossover/Field (30%)'));
      ctrlGrid.appendChild(allLbl);
      ctrlGrid.appendChild(stepLbl);

      function addNum(id, lblTokens, hint, key, step, min) {
        var l = el('label', 'precap-field');
        l.appendChild(richSpan(lblTokens));
        var inp = document.createElement('input');
        inp.id = id;
        inp.type = 'number';
        inp.step = String(step || 'any');
        if (min !== undefined) inp.min = String(min);
        inp.value = String(state[key]);
        inp.addEventListener('input', function () {
          state[key] = Number(inp.value);
          renderCalc();
        });
        l.appendChild(inp);
        if (hint) l.appendChild(el('small', 'dpam-field-hint', hint));
        ctrlGrid.appendChild(l);
      }

      addNum('dpaMetalTnom', ['t', ['sub', 'nom'], ' (µm)'], 'Flat-field FIB/SEM thickness', 'tNomUm', 0.05, 0.05);
      addNum('dpaMetalTmin', ['t', ['sub', 'min'], ' (µm)'], 'Thinnest sidewall neck', 'tMinUm', 0.01, 0.01);
      addNum('dpaMetalTilt', ['SEM Tilt θ (°)'], '90° = corrected; 52° = FIB tilt', 'tiltDeg', 1, 30);
      addNum('dpaMetalWidth', ['Trace Width W (µm)'], 'Top-down SEM / GDSII width', 'widthUm', 0.5, 0.1);

      var modeLbl = el('label', 'precap-field');
      modeLbl.appendChild(el('span', null, 'Current Mode ▾'));
      var modeSel = document.createElement('select');
      modeSel.id = 'dpaMetalModeSel';
      [['dc', 'Continuous DC'], ['pulsed', 'Pulsed (Duty Cycle)']].forEach(function (p) {
        var o = document.createElement('option');
        o.value = p[0];
        o.textContent = p[1];
        if (state.currentMode === p[0]) o.selected = true;
        modeSel.appendChild(o);
      });
      modeSel.addEventListener('change', function () { state.currentMode = modeSel.value; renderCalc(); });
      modeLbl.appendChild(modeSel);
      ctrlGrid.appendChild(modeLbl);

      addNum('dpaMetalCurr', ['Current I', ['sub', 'pk/DC'], ' (mA)'], 'Datasheet / Spice upper bound', 'currentMa', 0.05, 0.001);
      addNum('dpaMetalDuty', ['Duty Cycle (%)'], '100% for DC; D for pulsed', 'dutyPct', 1, 0.5);
      addNum('dpaMetalTj', ['Max T', ['sub', 'j'], ' (°C)'], 'Flight thermal junction temp', 'tjC', 5, -55);
      addNum('dpaMetalLength', ['Trace Length L (µm)'], 'Optional: 0 skips Blech j·L check', 'traceLengthUm', 5, 0);
      addNum('dpaMetalCutAngle', ['FIB Cut Angle φ (°)'], '90° = perpendicular; <88° oblique', 'cutAngleDeg', 1, 45);

      var crackLbl = el('label', 'capm-check');
      var crackChk = document.createElement('input');
      crackChk.id = 'dpaMetalCrackChk';
      crackChk.type = 'checkbox';
      crackChk.checked = Boolean(state.hasCrack);
      crackChk.addEventListener('change', function () { state.hasCrack = crackChk.checked; renderCalc(); });
      crackLbl.appendChild(crackChk);
      crackLbl.appendChild(document.createTextNode('Physical Crack / Discontinuity'));
      ctrlGrid.appendChild(crackLbl);
    }

    DPA_SCENARIOS.forEach(function (sc, idx) {
      var btn = el('button', 'export-button' + (idx === 0 ? ' is-active' : ''), sc.label);
      btn.type = 'button';
      btn.setAttribute('data-dpa-scen', sc.id);
      btn.addEventListener('click', function () {
        Object.assign(state, sc.cfg);
        scenBar.querySelectorAll('button').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        buildControls();
        renderCalc();
      });
      scenBar.appendChild(btn);
    });

    pdfBtn.addEventListener('click', function () {
      var bytes = buildDpaMetalPdfBytes(state, null, null, { sites: batchSites, checklist: checklistState });
      if (bytes && bytes.length) {
        var blob = new Blob([bytes], { type: 'application/pdf' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'dpa-thinning-metallization-mrb.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        var orig = pdfBtn.textContent;
        pdfBtn.textContent = '✓ Exported PDF';
        setTimeout(function () { pdfBtn.textContent = orig; }, 1400);
      }
    });

    copyBtn.addEventListener('click', function () {
      var md = buildMrbRationaleMarkdown(state, null, { sites: batchSites, checklist: checklistState });
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md).catch(function () {});
      }
      var orig = copyBtn.textContent;
      copyBtn.textContent = '✓ Copied MRB MD';
      setTimeout(function () { copyBtn.textContent = orig; }, 1400);
    });

    // Current-Bounding Estimator (Datasheet -> I_avg / I_RMS)
    var estSum = el('summary', null, 'Datasheet Current-Bounding Estimator (Output Pin / Power Bus / CMOS Switching)');
    estDetails.appendChild(estSum);
    var estBody = el('div', 'dpam-subpanel-body');
    var estState = { mode: 'output_pin', iOhMa: 24, iOlMa: 24, nFingers: 4, iCcMa: 120, nRails: 4, cLoadPf: 15, vddV: 3.3, freqMhz: 20, rOnOhm: 50 };
    var estCtrl = el('div', 'capm-finder-controls');
    var estReadout = el('div', 'dpam-est-readout');
    var applyEstBtn = el('button', 'saved-link-add', 'Apply Estimated Current to Calculator');
    applyEstBtn.id = 'dpaApplyEstBtn';
    applyEstBtn.type = 'button';

    function renderEstimator() {
      estCtrl.textContent = '';
      var mLbl = el('label', 'precap-field');
      mLbl.appendChild(el('span', null, 'Bounding Method ▾'));
      var mSel = document.createElement('select');
      mSel.id = 'dpaEstModeSel';
      [['output_pin', 'Output Pin (max(I_OH, I_OL) / N_fingers)'], ['power_bus', 'Power Bus (I_CC / N_rails)'], ['cmos_switch', 'CMOS Switching (C·V_DD·f_sw)']].forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt[0];
        o.textContent = opt[1];
        if (estState.mode === opt[0]) o.selected = true;
        mSel.appendChild(o);
      });
      mSel.addEventListener('change', function () { estState.mode = mSel.value; renderEstimator(); });
      mLbl.appendChild(mSel);
      estCtrl.appendChild(mLbl);

      function addEstNum(label, key, step) {
        var l = el('label', 'precap-field');
        l.appendChild(el('span', null, label));
        var inp = document.createElement('input');
        inp.type = 'number';
        inp.step = String(step || 'any');
        inp.value = String(estState[key]);
        inp.addEventListener('input', function () {
          estState[key] = Number(inp.value);
          updateEstReadout();
        });
        l.appendChild(inp);
        estCtrl.appendChild(l);
      }

      if (estState.mode === 'power_bus') {
        addEstNum('Datasheet I_CC,max (mA)', 'iCcMa', 1);
        addEstNum('Parallel Metal Rails (N)', 'nRails', 1);
      } else if (estState.mode === 'cmos_switch') {
        addEstNum('Load Cap C_load (pF)', 'cLoadPf', 1);
        addEstNum('Supply V_DD (V)', 'vddV', 0.1);
        addEstNum('Switching Freq f (MHz)', 'freqMhz', 1);
        addEstNum('Driver R_ON (Ω)', 'rOnOhm', 5);
      } else {
        addEstNum('I_OH (mA)', 'iOhMa', 1);
        addEstNum('I_OL (mA)', 'iOlMa', 1);
        addEstNum('Driver Fingers (N)', 'nFingers', 1);
      }
      updateEstReadout();
    }

    function updateEstReadout() {
      var est = estimateCurrentBound(estState);
      estReadout.textContent = 'Estimated Bound (' + est.label + '): I_pk/DC = ' + est.currentMa + ' mA, Duty = ' + est.dutyPct + '% (I_avg = ' + est.iAvgMa + ' mA, I_RMS = ' + est.iRmsMa + ' mA)';
    }

    applyEstBtn.addEventListener('click', function () {
      var est = estimateCurrentBound(estState);
      state.currentMode = est.currentMode;
      state.currentMa = est.currentMa;
      state.dutyPct = est.dutyPct;
      buildControls();
      renderCalc();
    });

    estBody.appendChild(estCtrl);
    estBody.appendChild(estReadout);
    estBody.appendChild(applyEstBtn);
    estDetails.appendChild(estBody);
    renderEstimator();

    // Multi-Site DPA Batch Table
    var batchHead = el('div', 'dpam-batch-bar');
    batchHead.appendChild(el('strong', null, 'Multi-Site DPA Batch Table'));
    var siteInp = document.createElement('input');
    siteInp.id = 'dpaSiteNameInput';
    siteInp.type = 'text';
    siteInp.placeholder = 'Site label (e.g., Site 1: Vcc Bus)';
    var addSiteBtn = el('button', 'saved-link-add', 'Add Site to MRB Batch');
    addSiteBtn.id = 'dpaAddSiteBtn';
    addSiteBtn.type = 'button';
    var clrBatchBtn = el('button', 'export-button', 'Clear Batch');
    clrBatchBtn.id = 'dpaClearBatchBtn';
    clrBatchBtn.type = 'button';
    batchHead.appendChild(siteInp);
    batchHead.appendChild(addSiteBtn);
    batchHead.appendChild(clrBatchBtn);
    batchWrap.appendChild(batchHead);
    var batchBody = el('div', null);
    batchWrap.appendChild(batchBody);

    function renderBatch() {
      batchBody.textContent = '';
      if (!batchSites.length) {
        batchBody.appendChild(el('p', 'dpam-field-hint', 'No sites logged yet. Configure any trace/step above and click "Add Site to MRB Batch" to track worst-case governing sites in the consolidated PDF.'));
        return;
      }
      var worst = batchSites.reduce(function (acc, s) {
        var rank = function (d) { return d === 'REJECT' ? 2 : (d === 'CONDITIONAL' ? 1 : 0); };
        return rank(s.res.disposition) > rank(acc.res.disposition) ? s : acc;
      }, batchSites[0]);
      var banner = el('div', 'dpam-rationale-box ' + (worst.res.disposition === 'USE_AS_IS' ? 'is-pass' : (worst.res.disposition === 'CONDITIONAL' ? 'is-marginal' : 'is-fail')));
      banner.appendChild(el('strong', null, 'Governing Batch Disposition (' + batchSites.length + ' sites): ' + worst.res.dispositionLabel + ' '));
      banner.appendChild(document.createTextNode('— Driven by ' + worst.siteName + ' (J_avg = ' + worst.res.jAvgACm2.toLocaleString('en-US') + ' A/cm², Cov = ' + worst.res.stepCoveragePct + '%).'));
      batchBody.appendChild(banner);

      var bTblWrap = el('div', 'table-wrap');
      var bTbl = el('table', 'cheat-sheet-table');
      var bThead = document.createElement('thead');
      var bHr = document.createElement('tr');
      ['Site', 'Step Type', 'Cov %', 'J_avg (A/cm²)', 'MTF (yr)', 'Disposition'].forEach(function (h) {
        bHr.appendChild(el('th', null, h));
      });
      bThead.appendChild(bHr);
      bTbl.appendChild(bThead);
      var bTbody = document.createElement('tbody');
      batchSites.forEach(function (s) {
        var tr = document.createElement('tr');
        tr.appendChild(el('td', null, s.siteName));
        tr.appendChild(el('td', null, s.res.stepType.label));
        tr.appendChild(el('td', null, s.res.stepCoveragePct + '%'));
        tr.appendChild(el('td', null, s.res.jAvgACm2.toLocaleString('en-US')));
        tr.appendChild(el('td', null, String(s.res.mtfThinYears)));
        tr.appendChild(el('td', null, s.res.dispositionLabel));
        bTbody.appendChild(tr);
      });
      bTbl.appendChild(bTbody);
      bTblWrap.appendChild(bTbl);
      batchBody.appendChild(bTblWrap);
    }

    addSiteBtn.addEventListener('click', function () {
      var res = computeThinningMetalMetrics(state);
      var name = (siteInp.value || '').trim() || ('Site ' + (batchSites.length + 1) + ': ' + res.stepType.label.split(' ')[0]);
      batchSites.push({ siteName: name, cfg: Object.assign({}, state), res: res });
      siteInp.value = '';
      renderBatch();
    });
    clrBatchBtn.addEventListener('click', function () {
      batchSites = [];
      renderBatch();
    });
    renderBatch();

    // MIL-STD-1580 / EEE-INST-002 Lot-Disposition Checklist
    chkDetails.appendChild(el('summary', null, 'MIL-STD-1580 / NASA EEE-INST-002 Lot-Disposition Checklist (5 Gates)'));
    var chkList = el('div', 'dpam-checklist');
    MRB_LOT_CHECKLIST.forEach(function (item) {
      var lbl = el('label', 'capm-check');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.setAttribute('data-chk-id', item.id);
      cb.checked = Boolean(checklistState[item.id]);
      cb.addEventListener('change', function () { checklistState[item.id] = cb.checked; });
      lbl.appendChild(cb);
      var txt = el('span', null);
      txt.appendChild(el('strong', null, item.label + ': '));
      txt.appendChild(document.createTextNode(item.note));
      lbl.appendChild(txt);
      chkList.appendChild(lbl);
    });
    chkDetails.appendChild(chkList);

    // Variable Acquisition & Significance Guide
    guideWrap.appendChild(el('h5', null, 'How to Acquire Each Measurement & Why It Matters'));
    var gTblWrap = el('div', 'table-wrap');
    var gTbl = el('table', 'cheat-sheet-table');
    var gHead = document.createElement('thead');
    var gHr = document.createElement('tr');
    ['Variable', 'How It Is Acquired (DPA / Circuit)', 'Engineering Significance'].forEach(function (h) {
      gHr.appendChild(el('th', null, h));
    });
    gHead.appendChild(gHr);
    gTbl.appendChild(gHead);
    var gBody = document.createElement('tbody');
    var varRichMap = {
      't_nom & t_min (µm)': [['var', 't'], ['sub', 'nom'], ' & ', ['var', 't'], ['sub', 'min'], ' (µm)'],
      'Junction Temp T_j (°C)': ['Junction Temp ', ['var', 'T'], ['sub', 'j'], ' (°C)']
    };
    VAR_CONTEXT_GUIDE.forEach(function (vg) {
      var tr = document.createElement('tr');
      var tdVar = document.createElement('td');
      if (varRichMap[vg.varName]) appendRich(tdVar, varRichMap[vg.varName]);
      else tdVar.textContent = vg.varName;
      tr.appendChild(tdVar);
      tr.appendChild(el('td', null, vg.howAcquired));
      tr.appendChild(el('td', null, vg.significance));
      gBody.appendChild(tr);
    });
    gTbl.appendChild(gBody);
    gTblWrap.appendChild(gTbl);
    guideWrap.appendChild(gTblWrap);

    card.appendChild(scenBar);
    card.appendChild(ctrlGrid);
    card.appendChild(kpiWrap);
    card.appendChild(visualsWrap);
    card.appendChild(formulasWrap);
    card.appendChild(sensWrap);
    card.appendChild(ratBox);
    card.appendChild(estDetails);
    card.appendChild(batchWrap);
    card.appendChild(chkDetails);
    card.appendChild(guideWrap);
    container.appendChild(card);

    buildControls();
    renderCalc();
  }

  var DPA_METAL_SNAPSHOT_KEY = 'dla_dpa_metal_snapshot_v1';
  var latestDpaMetalSnapshot = null;

  function saveDpaMetalSnapshot(st, res) {
    var snap = {
      hasData: true,
      alloy: st.alloy || 'Al',
      stepCoveragePct: res.stepCoveragePct,
      tm2018LimitPct: res.tm2018LimitPct,
      tm2018VisualPass: Boolean(res.tm2018VisualPass),
      jAvgACm2: res.jAvgACm2,
      jRmsACm2: res.jRmsACm2,
      jMaxSpaceACm2: res.jMaxSpaceACm2,
      jMarginFactor: res.jMarginFactor,
      mtfThinYears: res.mtfThinYears,
      disposition: res.disposition,
      dispositionLabel: res.dispositionLabel,
      updatedAt: new Date().toISOString()
    };
    latestDpaMetalSnapshot = snap;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(DPA_METAL_SNAPSHOT_KEY, JSON.stringify(snap));
      } catch (e) { /* quota ignore */ }
    }
    return snap;
  }

  function getDossierSnapshot() {
    if (latestDpaMetalSnapshot) return latestDpaMetalSnapshot;
    if (typeof localStorage !== 'undefined') {
      try {
        var raw = localStorage.getItem(DPA_METAL_SNAPSHOT_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.hasData) return parsed;
        }
      } catch (e) { /* ignore */ }
    }
    return { hasData: false };
  }

  var api = {
    METAL_ALLOYS: METAL_ALLOYS,
    STEP_TYPES: STEP_TYPES,
    MRB_LOT_CHECKLIST: MRB_LOT_CHECKLIST,
    DPA_SCENARIOS: DPA_SCENARIOS,
    VAR_CONTEXT_GUIDE: VAR_CONTEXT_GUIDE,
    estimateCurrentBound: estimateCurrentBound,
    computeThinningMetalMetrics: computeThinningMetalMetrics,
    buildMrbRationaleMarkdown: buildMrbRationaleMarkdown,
    buildDpaMetalPdfBytes: buildDpaMetalPdfBytes,
    getDossierSnapshot: getDossierSnapshot,
    mountDpaMetalCalculator: mountDpaMetalCalculator
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.DpaMetalCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
