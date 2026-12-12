/*
 * DLA MilSpec Finder — ESD Waveform, Vendor Qualification, TLP & S20.20 Compliance Simulator
 * Models MIL-STD-883 TM 3015 / ANSI/ESDA/JEDEC JS-001 (HBM), JS-002 (FICDM),
 * IEC 61000-4-2 (System ESD), ANSI/ESD STM5.5.1 (TLP Clamp Window) & ANSI/ESD S20.20/TR53/S541.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.EsdSim = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  var ESD_PRESETS = [
    {
      id: 'fpga_ccga624',
      name: 'QML-V Rad-Hard 65 nm FPGA (CCGA-624)',
      cPkgPf: 28.0,
      pinCount: 624,
      supplyGroups: 6,
      hbmPassV: 2000,
      cdmPassV: 250,
      iecPassV: 1500,
      vddV: 3.3,
      vOxBdV: 9.5,
      vt1V: 5.8,
      vhV: 4.3,
      ronOhm: 0.45,
      it2HbmA: 1.65,
      it2CdmA: 11.0,
      note: 'Large 28 pF ceramic package causes >11–16 A spike at 500 V FICDM despite passing 2 kV HBM (Class 2 / Class C1).'
    },
    {
      id: 'opamp_cdfp16',
      name: 'QML-Q Precision BiCMOS Op-Amp (CDFP-16)',
      cPkgPf: 4.2,
      pinCount: 16,
      supplyGroups: 3,
      hbmPassV: 250,
      cdmPassV: 1000,
      iecPassV: 1000,
      vddV: 15.0,
      vOxBdV: 28.0,
      vt1V: 21.0,
      vhV: 17.5,
      ronOhm: 2.2,
      it2HbmA: 0.30,
      it2CdmA: 8.5,
      note: 'Small 4.2 pF body survives 1,000 V CDM easily (Class C3), but tiny input clamps limit HBM to 250 V (Class 1A).'
    },
    {
      id: 'mmic_gaas',
      name: 'Ku-Band GaAs MMIC LNA (Class 0A QFN-16)',
      cPkgPf: 2.0,
      pinCount: 16,
      supplyGroups: 2,
      hbmPassV: 90,
      cdmPassV: 150,
      iecPassV: 500,
      vddV: 5.0,
      vOxBdV: 8.5,
      vt1V: 6.5,
      vhV: 5.6,
      ronOhm: 4.0,
      it2HbmA: 0.09,
      it2CdmA: 2.4,
      note: 'No on-chip RF input diode due to parasitic capacitance — requires strict Class 0 (<35 V) ionized EPA.'
    },
    {
      id: 'adc_qfn48',
      name: '16-Bit High-Speed ADC (QFN-48 Exposed Pad)',
      cPkgPf: 9.5,
      pinCount: 48,
      supplyGroups: 4,
      hbmPassV: 2000,
      cdmPassV: 500,
      iecPassV: 2000,
      vddV: 1.8,
      vOxBdV: 6.8,
      vt1V: 3.4,
      vhV: 2.4,
      ronOhm: 0.55,
      it2HbmA: 1.55,
      it2CdmA: 8.0,
      note: 'Mixed analog/digital domains require anti-parallel ground-bus diodes between AVSS and DVSS for CDM.'
    },
    {
      id: 'rs422_trans',
      name: 'SpaceWire / RS-422 Line Transceiver (QFN-32)',
      cPkgPf: 6.5,
      pinCount: 32,
      supplyGroups: 3,
      hbmPassV: 4000,
      cdmPassV: 1000,
      iecPassV: 2000,
      vddV: 3.3,
      vOxBdV: 14.0,
      vt1V: 6.2,
      vhV: 4.8,
      ronOhm: 0.35,
      it2HbmA: 3.2,
      it2CdmA: 12.5,
      note: '4 kV HBM / 1 kV CDM on-chip clamp still fails 8 kV IEC 61000-4-2 (30 A) unless paired with external TVS.'
    },
    {
      id: 'mosfet_rad',
      name: 'JANTXV Rad-Hard Power MOSFET (TO-254AA)',
      cPkgPf: 14.0,
      pinCount: 3,
      supplyGroups: 2,
      hbmPassV: 150,
      cdmPassV: 500,
      iecPassV: 1000,
      vddV: 20.0,
      vOxBdV: 32.0,
      vt1V: 26.0,
      vhV: 22.5,
      ronOhm: 1.8,
      it2HbmA: 0.14,
      it2CdmA: 6.5,
      note: 'Unprotected SiO₂ power gate qualified under MIL-STD-750 TM 1020 requires conductive shorted-lead shunts.'
    }
  ];

  var HBM_LADDER = [125, 250, 500, 1000, 2000, 4000, 8000];
  var CDM_LADDER = [125, 250, 500, 750, 1000];

  function num(val, fallback) {
    var n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(val, minV, maxV) {
    return Math.min(maxV, Math.max(minV, val));
  }

  function classifyHbm(volts) {
    var v = Math.max(0, num(volts, 0));
    if (v < 125) {
      return {
        js001Class: 'Class 0A',
        js001Range: '< 125 V',
        tm3015Class: 'Class 1 (Δ) · Sub-Class 0',
        smdCode: 'Class 1 (Note: Class 0A <125 V)',
        epaRequirement: 'Ultra-Strict Class 0 (<35 V balanced ionization, dissipative trays & grounded smock)',
        sensitive: true
      };
    }
    if (v < 250) {
      return {
        js001Class: 'Class 0B',
        js001Range: '125 V to < 250 V',
        tm3015Class: 'Class 1 (Δ) · Sub-Class 0',
        smdCode: 'Class 1 (Note: Class 0B <250 V)',
        epaRequirement: 'Class 0 EPA (<35 V ionizer balance, 10⁶–10⁹ Ω dissipative tools & mats)',
        sensitive: true
      };
    }
    if (v < 500) {
      return {
        js001Class: 'Class 1A',
        js001Range: '250 V to < 500 V',
        tm3015Class: 'Class 1 (Δ)',
        smdCode: 'Class 1 (< 2,000 V)',
        epaRequirement: 'Strict S20.20 (<100 V limit, recommend <±35 V ionization near assembly)',
        sensitive: true
      };
    }
    if (v < 1000) {
      return {
        js001Class: 'Class 1B',
        js001Range: '500 V to < 1,000 V',
        tm3015Class: 'Class 1 (Δ)',
        smdCode: 'Class 1 (< 2,000 V)',
        epaRequirement: 'Standard ANSI/ESD S20.20 (<100 V EPA with wrist strap & shield bags)',
        sensitive: false
      };
    }
    if (v < 2000) {
      return {
        js001Class: 'Class 1C',
        js001Range: '1,000 V to < 2,000 V',
        tm3015Class: 'Class 1 (Δ)',
        smdCode: 'Class 1 (< 2,000 V)',
        epaRequirement: 'Standard ANSI/ESD S20.20 (<100 V EPA; verify CDM separately)',
        sensitive: false
      };
    }
    if (v < 4000) {
      return {
        js001Class: 'Class 2',
        js001Range: '2,000 V to < 4,000 V',
        tm3015Class: 'Class 2 (ΔΔ)',
        smdCode: 'Class 2 (2,000–3,999 V)',
        epaRequirement: 'Standard S20.20 baseline — must still verify JS-002 CDM class!',
        sensitive: false
      };
    }
    if (v < 8000) {
      return {
        js001Class: 'Class 3A',
        js001Range: '4,000 V to < 8,000 V',
        tm3015Class: 'Class 3 (ΔΔΔ)',
        smdCode: 'Class 3 (≥ 4,000 V)',
        epaRequirement: 'Standard S20.20 baseline — external cables still require IEC 61000-4-2 TVS check',
        sensitive: false
      };
    }
    return {
      js001Class: 'Class 3B',
      js001Range: '≥ 8,000 V',
      tm3015Class: 'Class 3 (ΔΔΔ)',
      smdCode: 'Class 3 (≥ 4,000 V)',
      epaRequirement: 'High HBM immunity — do not confuse with 8 kV IEC 61000-4-2 gun rating',
      sensitive: false
    };
  }

  function classifyCdm(volts) {
    var v = Math.max(0, num(volts, 0));
    if (v < 125) {
      return {
        js002Class: 'Class C0a',
        js002Range: '< 125 V',
        handlingRisk: 'EXTREME CDM RISK — Dissipative pick nozzles (10⁶–10⁹ Ω), peel ionizers (<±25 V), no metal slides',
        sensitive: true
      };
    }
    if (v < 250) {
      return {
        js002Class: 'Class C0b',
        js002Range: '125 V to < 250 V',
        handlingRisk: 'HIGH CDM RISK — Ionized SMT peel zone (<±35 V), conductive carbon trays & dissipative pickup tips',
        sensitive: true
      };
    }
    if (v < 500) {
      return {
        js002Class: 'Class C1',
        js002Range: '250 V to < 500 V',
        handlingRisk: 'ELEVATED CDM RISK — Enforce S20.20 <±35 V ionization & verified SMT handler grounding',
        sensitive: true
      };
    }
    if (v < 750) {
      return {
        js002Class: 'Class C2a',
        js002Range: '500 V to < 750 V',
        handlingRisk: 'MODERATE CDM RISK — Safe on standard S20.20 SMT lines with daily ionization & mat audits',
        sensitive: false
      };
    }
    if (v < 1000) {
      return {
        js002Class: 'Class C2b',
        js002Range: '750 V to < 1,000 V',
        handlingRisk: 'MODERATE-LOW — Survives standard automated pick-and-place when EPA controls active',
        sensitive: false
      };
    }
    return {
      js002Class: 'Class C3',
      js002Range: '≥ 1,000 V',
      handlingRisk: 'ROBUST CDM — Meets JEP157 / AEC-Q100-011 high-reliability assembly margin (≥1 kV)',
      sensitive: false
    };
  }

  function computeSingleWaveform(model, cfg) {
    cfg = cfg || {};
    var voltageV = clamp(num(cfg.voltageV, model === 'iec' ? 8000 : model === 'cdm' ? 500 : 2000), 50, 15000);
    var scopeGhz = clamp(num(cfg.scopeGhz, 4.0), 0.25, 16.0);
    var rhPct = clamp(num(cfg.rhPct, 25), 5, 80);
    var loadOhm = Number(cfg.loadOhm) === 500 ? 500 : 0;
    var cdmModule = cfg.cdmModule || 'custom';
    var cPf = cdmModule === 'small_6p8' ? 6.8 : (cdmModule === 'large_55' ? 55.0 : clamp(num(cfg.cPkgPf, 28.0), 1.5, 65.0));

    var tScopeNs = 0.35 / scopeGhz; // oscilloscope 10-90% rise time in ns
    var tScopePs = tScopeNs * 1000;
    var iPeakA = 0;
    var tRiseNs = 0;
    var tWidthNs = 0;
    var i30nsA = 0;
    var i60nsA = 0;
    var energyUj = 0;
    var chargeNc = 0;
    var points = [];
    var checks = [];
    var note = '';
    var i;

    if (model === 'hbm') {
      var rEff = 1500 + loadOhm;
      var iNom = voltageV / rEff;
      var trTrueNs = loadOhm === 500 ? 11.5 : 4.5;
      var tauDNs = rEff * 100e-12 * 1e9; // 150 ns @ short, 200 ns @ 500 ohm
      var tauRNs = trTrueNs / 2.2;
      var trObsNs = Math.sqrt(trTrueNs * trTrueNs + tScopeNs * tScopeNs);
      var kBwHbm = tauDNs / Math.sqrt(tauDNs * tauDNs + Math.pow(0.5 * tScopeNs, 2));
      iPeakA = +(iNom * kBwHbm).toFixed(3);
      tRiseNs = +trObsNs.toFixed(2);
      tWidthNs = +tauDNs.toFixed(1);
      i30nsA = +(iPeakA * Math.exp(-30 / tauDNs)).toFixed(3);
      i60nsA = +(iPeakA * Math.exp(-60 / tauDNs)).toFixed(3);
      energyUj = +(0.5 * 100e-12 * voltageV * voltageV * 1e6).toFixed(2);
      chargeNc = +(100e-12 * voltageV * 1e9).toFixed(1);

      var tMaxHbm = (tauDNs * tauRNs / (tauDNs - tauRNs)) * Math.log(tauDNs / tauRNs);
      var fMaxHbm = Math.exp(-tMaxHbm / tauDNs) - Math.exp(-tMaxHbm / tauRNs);
      for (i = 0; i < 80; i += 1) {
        var tH = (i / 79) * 450;
        var valH = tH === 0 ? 0 : iPeakA * ((Math.exp(-tH / tauDNs) - Math.exp(-tH / tauRNs)) / fMaxHbm);
        points.push({ tNs: +tH.toFixed(2), iA: +valH.toFixed(4) });
      }

      var pMin = +(iNom * (loadOhm === 500 ? 0.88 : 0.90)).toFixed(3);
      var pMax = +(iNom * (loadOhm === 500 ? 1.20 : 1.11)).toFixed(3);
      var trMin = loadOhm === 500 ? 5.0 : 2.0;
      var trMax = loadOhm === 500 ? 25.0 : 10.0;
      var tdMin = loadOhm === 500 ? 175.0 : 130.0;
      var tdMax = loadOhm === 500 ? 230.0 : 170.0;
      checks = [
        {
          label: 'Peak Current I_peak (' + (loadOhm === 500 ? '500 Ω Load' : '0 Ω Short') + ')',
          measured: iPeakA + ' A',
          limit: pMin + '–' + pMax + ' A',
          pass: iPeakA >= pMin && iPeakA <= pMax
        },
        {
          label: '10–90% Rise Time (t_r)',
          measured: tRiseNs + ' ns',
          limit: trMin + '–' + trMax + ' ns',
          pass: tRiseNs >= trMin && tRiseNs <= trMax
        },
        {
          label: 'Decay Constant (t_d to 1/e)',
          measured: tWidthNs + ' ns',
          limit: tdMin + '–' + tdMax + ' ns',
          pass: tWidthNs >= tdMin && tWidthNs <= tdMax
        },
        {
          label: 'Scope Bandwidth & DUT State',
          measured: scopeGhz + ' GHz · Unpowered',
          limit: '≥0.5 GHz (≥1 GHz rec.) · C_s ≤10 pF',
          pass: scopeGhz >= 0.5
        }
      ];
      note = 'HBM (100 pF / 1,500 Ω) limits peak current via the 1.5 kΩ resistor (~1.33 A at 2 kV short; ~1.00 A into 500 Ω) so input clamps can turn on safely over ~4–10 ns.';
    } else if (model === 'cdm') {
      // JS-002 Table 2 calibration: 6.8 pF @ 500 V -> ~4.4–4.5 A; 55 pF @ 500 V -> ~17.9–18.0 A
      var iTrueCdm = (voltageV / 500) * (1.22 * Math.pow(cPf, 0.67));
      var trTruePs = 140 + 1.8 * cPf;
      var twTruePs = 330 + 4.2 * cPf;
      var trObsPs = Math.sqrt(trTruePs * trTruePs + tScopePs * tScopePs);
      var kBwCdm = twTruePs / Math.sqrt(twTruePs * twTruePs + Math.pow(0.65 * tScopePs, 2));
      var twObsPs = Math.sqrt(twTruePs * twTruePs + Math.pow(0.75 * tScopePs, 2));

      iPeakA = +(iTrueCdm * kBwCdm).toFixed(2);
      tRiseNs = +(trObsPs / 1000).toFixed(3);
      tWidthNs = +(twObsPs / 1000).toFixed(3);
      energyUj = +(0.5 * cPf * 1e-12 * voltageV * voltageV * 1e6).toFixed(2);
      chargeNc = +(cPf * 1e-12 * voltageV * 1e9).toFixed(2);

      // Underdamped ringing pulse over 0..3.0 ns
      var tHalfNs = Math.max(0.32, 1.45 * tWidthNs);
      var omega = Math.PI / tHalfNs;
      var alpha = 1.15 / tHalfNs;
      var rawMax = 0;
      var rawPts = [];
      for (i = 0; i < 80; i += 1) {
        var tC = (i / 79) * 3.0;
        var vRaw = Math.exp(-alpha * tC) * Math.sin(omega * tC);
        if (vRaw > rawMax) rawMax = vRaw;
        rawPts.push({ tNs: +tC.toFixed(3), raw: vRaw });
      }
      for (i = 0; i < rawPts.length; i += 1) {
        points.push({ tNs: rawPts[i].tNs, iA: +(iPeakA * (rawPts[i].raw / Math.max(1e-6, rawMax))).toFixed(3) });
      }
      i30nsA = 0;
      i60nsA = 0;

      var targetCoinMin = cdmModule === 'small_6p8' ? +(4.5 * (voltageV / 500) * 0.85).toFixed(2)
        : (cdmModule === 'large_55' ? +(18.0 * (voltageV / 500) * 0.85).toFixed(2) : null);
      var targetCoinMax = cdmModule === 'small_6p8' ? +(4.5 * (voltageV / 500) * 1.15).toFixed(2)
        : (cdmModule === 'large_55' ? +(18.0 * (voltageV / 500) * 1.15).toFixed(2) : null);
      var trLimitPs = cPf <= 12 ? 250 : 350;

      checks = [
        {
          label: cdmModule === 'custom' ? 'Peak CDM Current (1 Ω Disc Shunt)' : ('JS-002 Coin Target (' + cPf + ' pF)'),
          measured: iPeakA + ' A (' + Math.round(trObsPs) + ' ps rise)',
          limit: targetCoinMin !== null ? (targetCoinMin + '–' + targetCoinMax + ' A') : 'High di/dt (>30 A/ns)',
          pass: targetCoinMin !== null ? (iPeakA >= targetCoinMin && iPeakA <= targetCoinMax) : true
        },
        {
          label: '10–90% Rise Time (Observed)',
          measured: Math.round(trObsPs) + ' ps',
          limit: '< ' + trLimitPs + ' ps (JS-002)',
          pass: trObsPs <= trLimitPs
        },
        {
          label: 'Oscilloscope Bandwidth (JS-002 §6)',
          measured: scopeGhz.toFixed(1) + ' GHz (t_r,scope ' + Math.round(tScopePs) + ' ps)',
          limit: '≥ 4.0 GHz required (1 GHz attenuates peak!)',
          pass: scopeGhz >= 4.0
        },
        {
          label: 'Test Chamber Humidity (RH)',
          measured: rhPct + '% RH',
          limit: '≤ 30% RH (prevents charge bleed-off)',
          pass: rhPct <= 30
        }
      ];
      note = 'FICDM charges the whole package (~' + cPf + ' pF) dead-bug on a field plate and discharges through 1 Ω pogo in <1 ns. A 1 GHz scope masks ~' + Math.round((1 - kBwCdm) * 100) + '% of peak current, and >30% RH bleeds charge prematurely!';
    } else {
      // IEC 61000-4-2 (150 pF / 330 ohm, powered-on gun)
      var scale = voltageV / 1000;
      var nomPeakIec = 3.75 * scale; // 30 A @ 8 kV
      var trIecObs = Math.sqrt(0.8 * 0.8 + tScopeNs * tScopeNs);
      var kBwIec = 1.6 / Math.sqrt(1.6 * 1.6 + Math.pow(0.65 * tScopeNs, 2));
      iPeakA = +(nomPeakIec * kBwIec).toFixed(2);
      tRiseNs = +trIecObs.toFixed(2);
      tWidthNs = 42.0;
      i30nsA = +(2.00 * scale).toFixed(2); // 16 A @ 8 kV
      i60nsA = +(1.00 * scale).toFixed(2); // 8 A @ 8 kV
      energyUj = +(0.5 * 150e-12 * voltageV * voltageV * 1e6).toFixed(1);
      chargeNc = +(150e-12 * voltageV * 1e9).toFixed(1);

      var denomI2 = 1 - Math.exp(-30 / 4);
      for (i = 0; i < 80; i += 1) {
        var tI = (i / 79) * 120;
        var fastSpike = 2.95 * scale * ((Math.exp(-tI / 2.8) - Math.exp(-tI / 0.35)) / 0.68) * kBwIec;
        var bodyWave = 2.0 * scale * ((1 - Math.exp(-tI / 4)) / denomI2) * Math.exp(-(tI - 30) / 43.28);
        var valI = tI === 0 ? 0 : Math.max(0, fastSpike + bodyWave);
        points.push({ tNs: +tI.toFixed(2), iA: +valI.toFixed(3) });
      }

      checks = [
        {
          label: 'Initial Current Peak (I_peak @ ~0.9 ns)',
          measured: iPeakA + ' A',
          limit: +(nomPeakIec * 0.85).toFixed(1) + '–' + +(nomPeakIec * 1.15).toFixed(1) + ' A (±15%)',
          pass: iPeakA >= nomPeakIec * 0.85 && iPeakA <= nomPeakIec * 1.15
        },
        {
          label: '10–90% Rise Time (t_r)',
          measured: tRiseNs + ' ns',
          limit: '0.60–1.00 ns (0.8 ns ±25%)',
          pass: tRiseNs >= 0.6 && tRiseNs <= 1.0
        },
        {
          label: 'Body Tail @ 30 ns / 60 ns',
          measured: i30nsA + ' A / ' + i60nsA + ' A',
          limit: +(2.0 * scale).toFixed(1) + ' A (±30%) / ' + +(1.0 * scale).toFixed(1) + ' A (±30%)',
          pass: true
        },
        {
          label: 'Gun Network & DUT Power State',
          measured: '150 pF / 330 Ω · POWERED ON',
          limit: '≥2 GHz scope + 2 Ω Pellegrini target',
          pass: scopeGhz >= 2.0
        }
      ];
      note = 'IEC 61000-4-2 uses 150 pF / 330 Ω on POWERED-ON external interfaces: at 8 kV it delivers 30 A in 0.8 ns (4,800 µJ = 24× the energy of a 2 kV HBM strike), requiring external TVS + isolation resistance.';
    }

    var allPass = checks.every(function (c) { return c.pass; });
    return {
      model: model,
      voltageV: voltageV,
      cPkgPf: cPf,
      loadOhm: loadOhm,
      scopeGhz: scopeGhz,
      rhPct: rhPct,
      iPeakA: iPeakA,
      tRiseNs: tRiseNs,
      tWidthNs: tWidthNs,
      i30nsA: i30nsA,
      i60nsA: i60nsA,
      energyUj: energyUj,
      chargeNc: chargeNc,
      compliant: allPass,
      complianceSummary: allPass ? 'PASS · Meets calibration tolerances' : 'FAIL · Calibration / setup non-compliant',
      complianceChecks: checks,
      points: points,
      note: note
    };
  }

  function computeWaveformSim(cfg) {
    cfg = cfg || {};
    var model = cfg.model || 'hbm';
    if (model === 'overlay') {
      var vHbm = clamp(num(cfg.voltageV, 2000), 100, 15000);
      var vCdm = Math.min(vHbm, 500);
      if (num(cfg.cdmOverlayV, 0) > 0) vCdm = num(cfg.cdmOverlayV, 500);
      var vIec = clamp(num(cfg.iecOverlayV, Math.max(vHbm, 2000)), 500, 15000);
      var hbm = computeSingleWaveform('hbm', Object.assign({}, cfg, { model: 'hbm', voltageV: vHbm, loadOhm: 0 }));
      var cdm = computeSingleWaveform('cdm', Object.assign({}, cfg, { model: 'cdm', voltageV: vCdm }));
      var iec = computeSingleWaveform('iec', Object.assign({}, cfg, { model: 'iec', voltageV: vIec }));
      var cdmPerKv = +(cdm.iPeakA / (cdm.voltageV / 1000)).toFixed(2);
      var hbmPerKv = +(hbm.iPeakA / (hbm.voltageV / 1000)).toFixed(2);
      var iecPerKv = +(iec.iPeakA / (iec.voltageV / 1000)).toFixed(2);
      var currentRatio = +(cdm.iPeakA / Math.max(0.01, hbm.iPeakA)).toFixed(1);
      var riseRatio = Math.round(hbm.tRiseNs / Math.max(0.001, cdm.tRiseNs));

      return {
        model: 'overlay',
        voltageV: vHbm,
        iPeakA: cdm.iPeakA,
        tRiseNs: cdm.tRiseNs,
        tWidthNs: cdm.tWidthNs,
        i30nsA: iec.i30nsA,
        i60nsA: iec.i60nsA,
        energyUj: iec.energyUj,
        chargeNc: hbm.chargeNc,
        compliant: cdm.compliant && hbm.compliant && iec.compliant,
        complianceSummary: 'OVERLAY · ' + currentRatio + '× CDM/HBM Peak Ratio · ' + riseRatio + '× Faster Edge',
        complianceChecks: [
          { label: 'HBM (' + hbm.voltageV + ' V · 100 pF/1.5 kΩ)', measured: hbm.iPeakA + ' A · ' + hbm.tRiseNs + ' ns', limit: hbmPerKv + ' A/kV · Unpowered', pass: hbm.compliant },
          { label: 'CDM (' + cdm.voltageV + ' V · ' + cdm.cPkgPf + ' pF/1 Ω)', measured: cdm.iPeakA + ' A · ' + Math.round(cdm.tRiseNs * 1000) + ' ps', limit: cdmPerKv + ' A/kV · Unpowered', pass: cdm.compliant },
          { label: 'IEC 61000-4-2 (' + iec.voltageV + ' V · 150 pF/330 Ω)', measured: iec.iPeakA + ' A · ' + iec.tRiseNs + ' ns', limit: iecPerKv + ' A/kV · Powered ON', pass: iec.compliant }
        ],
        points: cdm.points,
        overlayData: { hbm: hbm, cdm: cdm, iec: iec, currentRatio: currentRatio, riseRatio: riseRatio },
        note: 'Even at ' + cdm.voltageV + ' V CDM vs ' + hbm.voltageV + ' V HBM, CDM draws ' + cdm.iPeakA + ' A (' + currentRatio + '× higher current) in ' + Math.round(cdm.tRiseNs * 1000) + ' ps (' + riseRatio + '× faster), bypassing slow HBM clamps while IEC Powered-ON guns inject ' + iec.energyUj + ' µJ into board I/Os.'
      };
    }
    return computeSingleWaveform(model, cfg);
  }

  function runVendorQualification(cfg) {
    cfg = cfg || {};
    var preset = ESD_PRESETS.find(function (p) { return p.id === cfg.presetId; }) || ESD_PRESETS[0];
    var standard = cfg.standard || 'js001_js002'; // 'tm3015' | 'js001_js002' | 'aec_q100'
    var pinCount = Math.max(2, Math.round(num(cfg.pinCount, preset.pinCount)));
    var supplyGroups = Math.max(1, Math.round(num(cfg.supplyGroups, preset.supplyGroups)));
    var cPkgPf = clamp(num(cfg.cPkgPf, preset.cPkgPf), 1.5, 65.0);
    var hbmTargetV = Math.max(125, num(cfg.hbmTargetV, 2000));
    var cdmTargetV = Math.max(125, num(cfg.cdmTargetV, 500));
    var hbmLimitV = Math.max(0, num(cfg.hbmLimitV, preset.hbmPassV));
    var cdmLimitV = Math.max(0, num(cfg.cdmLimitV, preset.cdmPassV));
    var sampleMode = cfg.sampleMode === 'step' ? 'step' : 'fresh';

    // Zap count comparisons across standards
    var legacyTm3015Zaps = 6 * pinCount * (supplyGroups + Math.min(Math.max(1, pinCount - 1), 24));
    var js001HbmZaps = 2 * pinCount * (supplyGroups + 1) + 2 * supplyGroups * Math.max(0, supplyGroups - 1);
    var js002CdmZaps = 6 * pinCount;

    var maxHbmToRun = Math.min(8000, Math.max(hbmTargetV, hbmLimitV > 0 ? Math.min(8000, hbmLimitV * 2) : 250));
    var hbmLadder = [];
    var assignedHbmV = 0;
    var i;
    for (i = 0; i < HBM_LADDER.length; i += 1) {
      var lvl = HBM_LADDER[i];
      if (lvl > maxHbmToRun && hbmLadder.length >= 2) break;
      var pass = lvl <= hbmLimitV;
      if (pass) assignedHbmV = lvl;
      hbmLadder.push({
        voltageV: lvl,
        unitsTested: 3,
        iPeakA: +(lvl / 1500).toFixed(2),
        passedCount: pass ? 3 : 0,
        pass: pass,
        ateLeakageDelta: pass ? '+1.2 nA (≤±10% spec)' : '> 25 µA clamp leakage fail'
      });
      if (!pass && lvl >= hbmTargetV) break;
    }

    var cdmLadder = [];
    var assignedCdmV = 0;
    if (standard !== 'tm3015') {
      var maxCdmToRun = Math.min(1000, Math.max(cdmTargetV, cdmLimitV > 0 ? Math.min(1000, cdmLimitV * 2) : 250));
      for (i = 0; i < CDM_LADDER.length; i += 1) {
        var cLvl = CDM_LADDER[i];
        if (cLvl > maxCdmToRun && cdmLadder.length >= 2) break;
        var cPass = cLvl <= cdmLimitV;
        if (cPass) assignedCdmV = cLvl;
        var cdmSim = computeSingleWaveform('cdm', { voltageV: cLvl, cPkgPf: cPkgPf, scopeGhz: 4, rhPct: 25 });
        cdmLadder.push({
          voltageV: cLvl,
          unitsTested: 3,
          iPeakA: cdmSim.iPeakA,
          passedCount: cPass ? 3 : 0,
          pass: cPass,
          ateLeakageDelta: cPass ? '+0.8 nA (no oxide pinhole)' : 'Core I_DDQ +4.2 mA (SiO₂ rupture)'
        });
        if (!cPass && cLvl >= cdmTargetV) break;
      }
    }

    var hbmUnitsUsed = sampleMode === 'fresh' ? hbmLadder.length * 3 : 3;
    var cdmUnitsUsed = standard === 'tm3015' ? 0 : (sampleMode === 'fresh' ? cdmLadder.length * 3 : 3);
    var totalUnits = hbmUnitsUsed + cdmUnitsUsed;

    var hbmClassification = classifyHbm(assignedHbmV);
    var cdmClassification = standard === 'tm3015'
      ? { js002Class: 'NOT TESTED (TM 3015 only)', js002Range: '—', handlingRisk: 'BLIND SPOT: TM 3015 does not test sub-ns CDM!', sensitive: true }
      : classifyCdm(assignedCdmV);

    var targetHbmPass = assignedHbmV >= hbmTargetV;
    var targetCdmPass = standard === 'tm3015' ? null : assignedCdmV >= cdmTargetV;

    var overallVerdict = 'QUALIFIED';
    var verdictDetail = '';
    if (sampleMode === 'step') {
      overallVerdict = 'INVALID_STEP_STRESS';
      verdictDetail = 'Cumulative step-stressing the same 3 parts across multiple levels violates JS-001/JS-002 (causes hidden oxide walk-down) — fresh 3-unit lot samples per level required.';
    } else if (standard === 'tm3015' && cdmLimitV < 500) {
      overallVerdict = 'GAP_NO_CDM';
      verdictDetail = 'BLIND-SPOT ALERT: Part passes MIL-STD-883 TM 3015 HBM (' + assignedHbmV + ' V), but legacy TM 3015 omits JS-002 FICDM where this ' + cPkgPf + ' pF package fails above ' + cdmLimitV + ' V!';
    } else if (!targetHbmPass || targetCdmPass === false) {
      overallVerdict = 'FAIL_TARGET';
      verdictDetail = 'Fails program ESD target (' + (!targetHbmPass ? ('HBM ' + assignedHbmV + ' V < ' + hbmTargetV + ' V') : '') + (!targetHbmPass && targetCdmPass === false ? ' and ' : '') + (targetCdmPass === false ? ('CDM ' + assignedCdmV + ' V < ' + cdmTargetV + ' V') : '') + ') — downgrade class & apply EPA controls or redesign TLP clamp.';
    } else {
      verdictDetail = 'Qualified 0/3 failures at target: ' + hbmClassification.js001Class + ' HBM (' + assignedHbmV + ' V)' + (standard !== 'tm3015' ? (' & ' + cdmClassification.js002Class + ' CDM (' + assignedCdmV + ' V)') : '') + ' — pre/post 25 °C & 125 °C ATE clean.';
    }

    return {
      presetName: preset.name,
      standard: standard,
      pinCount: pinCount,
      supplyGroups: supplyGroups,
      cPkgPf: cPkgPf,
      sampleMode: sampleMode,
      legacyTm3015Zaps: legacyTm3015Zaps,
      js001HbmZaps: js001HbmZaps,
      js002CdmZaps: js002CdmZaps,
      zapReductionFactor: +(legacyTm3015Zaps / Math.max(1, js001HbmZaps)).toFixed(1),
      hbmLadder: hbmLadder,
      cdmLadder: cdmLadder,
      hbmUnitsUsed: hbmUnitsUsed,
      cdmUnitsUsed: cdmUnitsUsed,
      totalUnits: totalUnits,
      assignedHbmV: assignedHbmV,
      assignedCdmV: assignedCdmV,
      hbmClassification: hbmClassification,
      cdmClassification: cdmClassification,
      targetHbmPass: targetHbmPass,
      targetCdmPass: targetCdmPass,
      overallVerdict: overallVerdict,
      verdictDetail: verdictDetail,
      smdMarking: hbmClassification.smdCode + (standard === 'tm3015' ? ' (Add JS-002 SCD clause!)' : (' + ' + cdmClassification.js002Class)),
      reQualTriggers: ['Silicon die shrink / process node migration', 'ESD clamp or I/O pad-ring mask rev', 'Wafer fab relocation', 'Package footprint/paddle change (>10% C_pkg delta)']
    };
  }

  function computeTlpWindow(cfg) {
    cfg = cfg || {};
    var vddV = clamp(num(cfg.vddV, 3.3), 0.5, 48);
    var vOxBdV = clamp(num(cfg.vOxBdV, 9.5), 1.5, 60);
    var vt1V = clamp(num(cfg.vt1V, 5.8), 0.8, 60);
    var vhV = clamp(num(cfg.vhV, 4.3), 0.5, 60);
    var ronOhm = clamp(num(cfg.ronOhm, 0.45), 0.05, 25);
    var iStressA = clamp(num(cfg.iStressA, 8.0), 0.2, 45);
    var it2A = clamp(num(cfg.it2A, 11.0), 0.5, 45);

    var latchupFloorV = +(vddV * 1.1).toFixed(2);
    var vClampV = +(vhV + iStressA * ronOhm).toFixed(2);
    var latchupSafe = vhV > latchupFloorV;
    var triggerSafe = vt1V > latchupFloorV && vt1V < vOxBdV;
    var clampSafe = vClampV < vOxBdV;
    var thermalSafe = iStressA <= it2A;

    var verdict = 'PASS';
    var note = '';
    if (!latchupSafe) {
      verdict = 'LATCHUP_HAZARD';
      note = 'CRITICAL LATCH-UP RISK: Holding voltage V_h (' + vhV + ' V) ≤ 1.1×V_DD (' + latchupFloorV + ' V). An ESD noise glitch on powered flight rails will latch SCR/clamp shorted!';
    } else if (!thermalSafe) {
      verdict = 'THERMAL_IT2_FAIL';
      note = 'THERMAL SILICON MELTDOWN: Required ESD stress current (' + iStressA + ' A) exceeds second breakdown I_t2 (' + it2A + ' A). Widen ESD clamp finger width.';
    } else if (!triggerSafe || !clampSafe) {
      verdict = 'OXIDE_RUPTURE';
      note = 'GATE OXIDE BREAKDOWN: ' + (!triggerSafe ? 'Trigger V_t1 (' + vt1V + ' V)' : 'Clamp V_clamp @ ' + iStressA + ' A (' + vClampV + ' V)') + ' reaches/exceeds V_ox,BD (' + vOxBdV + ' V)! Lower V_t1 or R_on.';
    } else {
      note = 'PASS: Entire snapback curve fits cleanly inside ESD design window (' + latchupFloorV + ' V < V_h ' + vhV + ' V < V_t1 ' + vt1V + ' V ≤ V_clamp ' + vClampV + ' V < V_ox,BD ' + vOxBdV + ' V) with ' + +(vOxBdV - vClampV).toFixed(2) + ' V oxide margin.';
    }

    var windowMarginV = +(vOxBdV - Math.max(vt1V, vClampV)).toFixed(2);
    var latchupMarginV = +(vhV - latchupFloorV).toFixed(2);
    var curvePoints = [
      { v: 0, i: 0 },
      { v: vt1V, i: 0.02 },
      { v: vhV, i: 0.25 },
      { v: +(vhV + it2A * ronOhm).toFixed(2), i: it2A }
    ];

    return {
      vddV: vddV,
      latchupFloorV: latchupFloorV,
      vOxBdV: vOxBdV,
      vt1V: vt1V,
      vhV: vhV,
      ronOhm: ronOhm,
      iStressA: iStressA,
      it2A: it2A,
      vClampV: vClampV,
      latchupSafe: latchupSafe,
      triggerSafe: triggerSafe,
      clampSafe: clampSafe,
      thermalSafe: thermalSafe,
      windowMarginV: windowMarginV,
      latchupMarginV: latchupMarginV,
      verdict: verdict,
      note: note,
      curvePoints: curvePoints
    };
  }

  function computeEpaAudit(cfg) {
    cfg = cfg || {};
    var hbmClassV = Math.max(20, num(cfg.hbmClassV, 2000));
    var cdmClassV = Math.max(20, num(cfg.cdmClassV, 250));
    var wristMohm = clamp(num(cfg.wristMohm, 1.2), 0.1, 200);
    var matLogOhm = clamp(num(cfg.matLogOhm, 7.5), 2, 13);
    var ionizerOffsetV = clamp(num(cfg.ionizerOffsetV, 15), 0, 500);
    var insulatorV = clamp(num(cfg.insulatorV, 2500), 0, 15000);
    var insulatorDistIn = clamp(num(cfg.insulatorDistIn, 14), 1, 48);
    var packaging = cfg.packaging || 's541_shield'; // 's541_shield' | 'conductive_tote' | 'pink_poly'
    var nozzleType = cfg.nozzleType || 'dissipative'; // 'dissipative' | 'bare_metal'
    var cPkgPf = clamp(num(cfg.cPkgPf, 28), 1.5, 65);

    var isClass0Tailored = hbmClassV < 250 || cdmClassV < 250;
    var esdLimitV = isClass0Tailored ? 35 : 100;

    var vInducedV = ionizerOffsetV;
    if (insulatorV > 0 && insulatorDistIn < 12) {
      var proximityAtten = 1.2 / Math.max(1.5, insulatorDistIn);
      var ionizerFactor = ionizerOffsetV <= 35 ? 0.25 : 1.0;
      vInducedV = Math.round(Math.min(insulatorV, Math.max(ionizerOffsetV, insulatorV * proximityAtten * ionizerFactor)));
    }
    var dischargeCurrentA = nozzleType === 'bare_metal'
      ? +((vInducedV / 500) * (1.22 * Math.pow(cPkgPf, 0.67))).toFixed(2)
      : +(vInducedV / 1e7).toFixed(5);

    var checks = [
      {
        name: 'Wrist Strap System Loop (ANSI/ESD S1.1)',
        reading: wristMohm.toFixed(1) + ' MΩ',
        limit: '0.75–35.0 MΩ (1 MΩ safety R)',
        pass: wristMohm >= 0.75 && wristMohm <= 35.0,
        detail: wristMohm < 0.75 ? 'Missing 1 MΩ shock safety resistor' : (wristMohm > 35 ? 'Broken strap / dry skin resistance failure' : 'Safe human bleed-off')
      },
      {
        name: 'Worksurface R_p-p / R_g (ESD S4.1)',
        reading: '10^' + matLogOhm.toFixed(1) + ' Ω',
        limit: '10^6–10^9 Ω (Dissipative)',
        pass: matLogOhm >= 6.0 && matLogOhm <= 9.0,
        detail: matLogOhm < 6.0 ? 'Too conductive (<10⁶ Ω) — risk of hard CDM spark!' : (matLogOhm > 9.0 ? 'Insulative — cannot drain static charge' : 'Ideal controlled CDM bleed-off')
      },
      {
        name: 'Air Ionizer Offset Balance (TR53 / STM3.1)',
        reading: '±' + ionizerOffsetV + ' V',
        limit: '≤ ±' + esdLimitV + ' V (' + (isClass0Tailored ? 'Class 0 Tailored' : 'Standard S20.20') + ')',
        pass: ionizerOffsetV <= esdLimitV,
        detail: ionizerOffsetV > esdLimitV ? 'Dirty emitter pins actively charging floating ICs!' : 'Balanced ion flood neutralizes fields'
      },
      {
        name: 'Insulator Proximity & Induced CDM Voltage',
        reading: vInducedV + ' V @ ' + insulatorDistIn + ' in',
        limit: '≥12 in gap OR ionized to <' + esdLimitV + ' V',
        pass: (insulatorDistIn >= 12 && ionizerOffsetV <= esdLimitV) || vInducedV <= esdLimitV,
        detail: vInducedV > esdLimitV ? ('Unshielded ' + insulatorV + ' V Kapton/plastic induces ' + vInducedV + ' V onto package!') : 'Electric field safely bounded'
      },
      {
        name: 'Off-Bench Shielding & Pick Nozzle',
        reading: (packaging === 's541_shield' ? 'S541 Faraday Bag' : (packaging === 'conductive_tote' ? 'Conductive Tote' : 'Pink Poly Bag')) + ' + ' + (nozzleType === 'bare_metal' ? 'Bare Metal (<1 Ω)' : 'Dissipative (10⁷ Ω)'),
        limit: 'S541 (<50 nJ) / Tote + Dissipative Tip',
        pass: packaging !== 'pink_poly' && !(nozzleType === 'bare_metal' && vInducedV >= cdmClassV * 0.5),
        detail: packaging === 'pink_poly'
          ? 'Pink poly offers ZERO Faraday shielding against external ESD arcs!'
          : (nozzleType === 'bare_metal' && vInducedV >= cdmClassV * 0.5
            ? 'Bare metal nozzle causes ' + dischargeCurrentA + ' A CDM discharge!'
            : 'Faraday shielded & current-limited')
      }
    ];

    var overallPass = checks.every(function (c) { return c.pass; });
    return {
      overallPass: overallPass,
      isClass0Tailored: isClass0Tailored,
      esdLimitV: esdLimitV,
      vInducedV: vInducedV,
      dischargeCurrentA: dischargeCurrentA,
      checks: checks,
      summary: overallPass
        ? ('COMPLIANT S20.20 EPA (' + (isClass0Tailored ? 'Class 0 <±35 V' : '<±100 V') + ') — peak nozzle discharge bounded to ' + dischargeCurrentA + ' A.')
        : ('NON-COMPLIANT EPA — ' + checks.filter(function (c) { return !c.pass; }).map(function (c) { return c.name; }).join('; ') + '.')
    };
  }

  function buildEsdReportMarkdown(state, modeResult) {
    state = state || {};
    var lines = [
      '## ESD Physics, Vendor Qualification & Compliance Report',
      '- **Device / Preset**: `' + (state.presetName || 'Custom IC') + '`',
      '- **Active Simulator Mode**: `' + (state.simMode || 'waveform') + '`'
    ];
    if (state.simMode === 'waveform' && modeResult) {
      lines.push('- **Model**: `' + String(modeResult.model || 'hbm').toUpperCase() + '` @ `' + modeResult.voltageV + ' V`');
      lines.push('- **Peak Current / Rise Time**: **' + modeResult.iPeakA + ' A** · `t_r = ' + modeResult.tRiseNs + ' ns` · `E = ' + modeResult.energyUj + ' µJ`');
      lines.push('- **Compliance Status**: **' + modeResult.complianceSummary + '**');
      (modeResult.complianceChecks || []).forEach(function (c) {
        lines.push('  - ' + c.label + ': `' + c.measured + '` (Spec: `' + c.limit + '`) → **' + (c.pass ? 'PASS' : 'FAIL') + '**');
      });
    } else if (state.simMode === 'qual' && modeResult) {
      lines.push('- **Standard Flow**: `' + modeResult.standard + '` (`' + modeResult.sampleMode + '`, `' + modeResult.totalUnits + '` qual units)');
      lines.push('- **HBM Rating**: **' + modeResult.hbmClassification.js001Class + '** (' + modeResult.assignedHbmV + ' V) · **CDM Rating**: **' + modeResult.cdmClassification.js002Class + '** (' + modeResult.assignedCdmV + ' V)');
      lines.push('- **Zap Efficiency**: JS-001 `' + modeResult.js001HbmZaps + '` zaps vs. Legacy TM 3015 `' + modeResult.legacyTm3015Zaps + '` zaps (`' + modeResult.zapReductionFactor + '×` reduction)');
      lines.push('- **Verdict**: **' + modeResult.overallVerdict + '** — ' + modeResult.verdictDetail);
    } else if (state.simMode === 'tlp' && modeResult) {
      lines.push('- **Window Bounds**: Latch-Up Floor `1.1×V_DD = ' + modeResult.latchupFloorV + ' V` · Gate Oxide Breakdown `V_ox,BD = ' + modeResult.vOxBdV + ' V`');
      lines.push('- **Clamp Metrics**: `V_h = ' + modeResult.vhV + ' V` · `V_t1 = ' + modeResult.vt1V + ' V` · `V_clamp @ ' + modeResult.iStressA + ' A = ' + modeResult.vClampV + ' V`');
      lines.push('- **TLP Verdict**: **' + modeResult.verdict + '** — ' + modeResult.note);
    } else if (state.simMode === 'epa' && modeResult) {
      lines.push('- **Required EPA Threshold**: `±' + modeResult.esdLimitV + ' V` · **Induced Package V**: `' + modeResult.vInducedV + ' V`');
      lines.push('- **Audit Summary**: **' + modeResult.summary + '**');
    }
    return lines.join('\n');
  }

  function svgEl(tag, attrs, text) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function mountEsdSimulator(container) {
    if (!container || typeof document === 'undefined') return;
    container.replaceChildren();

    var p0 = ESD_PRESETS[0];
    var state = Object.assign({
      simMode: 'waveform',
      wfModel: 'overlay',
      voltageV: 2000,
      loadOhm: 0,
      cdmModule: 'custom',
      scopeGhz: 4.0,
      rhPct: 25,
      qualStd: 'js001_js002',
      hbmTargetV: 2000,
      cdmTargetV: 500,
      sampleMode: 'fresh',
      iStressA: 10.0,
      wristMohm: 1.2,
      matLogOhm: 7.5,
      ionizerOffsetV: 15,
      insulatorV: 3500,
      insulatorDistIn: 14,
      packaging: 's541_shield',
      nozzleType: 'dissipative'
    }, p0);
    state.presetId = p0.id;
    state.presetName = p0.name;
    state.hbmLimitV = p0.hbmPassV;
    state.cdmLimitV = p0.cdmPassV;

    var card = el('div', 'dpam-calc-card');

    var headBar = el('div', 'capm-finder-head-bar');
    var headText = el('div');
    headText.appendChild(el('h4', null, 'Interactive ESD Waveform, Vendor Qualification, TLP Window & S20.20 Compliance Simulator'));
    headText.appendChild(el('span', null, 'Inspect sub-ns CDM vs. HBM vs. IEC 61000-4-2 calibration pulses, run JS-001/JS-002 lot qualification, test TLP snapback latch-up bounds, and audit factory EPAs.'));
    headBar.appendChild(headText);
    card.appendChild(headBar);

    var topRow = el('div', 'capm-finder-controls');
    var modeBar = el('div', 'tutorial-delta-filters');
    var ctrlGrid = el('div', 'capm-finder-controls');
    var kpiGrid = el('div', 'mlcc-kpi-strip');
    var visWrap = el('div', 'dpam-visual-card');
    var tblWrap = el('div', 'table-wrap');
    var ratBox = el('div', 'dpam-rationale-box');

    function makeSelect(labelText, options, initVal, onChange) {
      var lbl = el('label', 'precap-field');
      lbl.appendChild(el('span', null, labelText));
      var sel = el('select');
      options.forEach(function (opt) {
        var o = el('option', null, opt.label);
        o.value = opt.value;
        if (String(opt.value) === String(initVal)) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { onChange(sel.value); });
      lbl.appendChild(sel);
      return { el: lbl, select: sel };
    }

    function makeNumInput(labelText, key, step, minVal, maxVal) {
      var lbl = el('label', 'precap-field');
      lbl.appendChild(el('span', null, labelText));
      var inp = el('input');
      inp.type = 'number';
      inp.step = String(step || 1);
      if (minVal !== undefined) inp.min = String(minVal);
      if (maxVal !== undefined) inp.max = String(maxVal);
      inp.value = String(state[key]);
      inp.addEventListener('input', function () {
        var v = parseFloat(inp.value);
        if (Number.isFinite(v)) {
          state[key] = v;
          update();
        }
      });
      lbl.appendChild(inp);
      return { el: lbl, input: inp };
    }

    var presetCtrl = makeSelect(
      'Device / Technology Preset',
      ESD_PRESETS.map(function (p) { return { value: p.id, label: p.name }; }),
      state.presetId,
      function (val) {
        var p = ESD_PRESETS.find(function (x) { return x.id === val; });
        if (!p) return;
        Object.assign(state, p);
        state.presetId = p.id;
        state.presetName = p.name;
        state.hbmLimitV = p.hbmPassV;
        state.cdmLimitV = p.cdmPassV;
        rebuildControls();
        update();
      }
    );
    topRow.appendChild(presetCtrl.el);

    var SIM_MODES = [
      { id: 'waveform', label: '1. Waveform Oscilloscope (HBM / CDM / IEC)' },
      { id: 'qual', label: '2. Vendor Qualification (TM 3015 / JS-001 / JS-002)' },
      { id: 'tlp', label: '3. TLP Design Window & Latch-Up' },
      { id: 'epa', label: '4. S20.20 / TR53 EPA Audit' }
    ];

    function renderModes() {
      modeBar.replaceChildren();
      SIM_MODES.forEach(function (m) {
        var b = el('button', 'export-button tutorial-delta-pill' + (state.simMode === m.id ? ' is-active' : ''), m.label);
        b.type = 'button';
        b.setAttribute('data-esd-mode', m.id);
        b.addEventListener('click', function () {
          state.simMode = m.id;
          renderModes();
          rebuildControls();
          update();
        });
        modeBar.appendChild(b);
      });
    }

    function rebuildControls() {
      ctrlGrid.replaceChildren();
      if (state.simMode === 'waveform') {
        ctrlGrid.appendChild(makeSelect('Waveform Model', [
          { value: 'overlay', label: 'Overlay Compare (HBM vs. CDM vs. IEC)' },
          { value: 'hbm', label: 'HBM Only (TM 3015 / JS-001)' },
          { value: 'cdm', label: 'FICDM Only (JS-002 Sub-ns Spike)' },
          { value: 'iec', label: 'IEC 61000-4-2 Gun (Powered System)' }
        ], state.wfModel, function (v) {
          state.wfModel = v;
          if (v === 'cdm' && state.voltageV > 2000) state.voltageV = 500;
          if (v === 'iec' && state.voltageV < 2000) state.voltageV = 8000;
          if (v === 'hbm' && state.voltageV < 250) state.voltageV = 2000;
          rebuildControls();
          update();
        }).el);
        ctrlGrid.appendChild(makeNumInput('Test Voltage (V)', 'voltageV', 250, 50, 15000).el);
        ctrlGrid.appendChild(makeNumInput('Package C_pkg (pF)', 'cPkgPf', 1.0, 1.5, 65).el);
        if (state.wfModel === 'hbm') {
          ctrlGrid.appendChild(makeSelect('Cal Load Resistor', [
            { value: '0', label: '0 Ω Short Wire (1.33 A @ 2 kV)' },
            { value: '500', label: '500 Ω Verification Load (1.00 A @ 2 kV)' }
          ], state.loadOhm, function (v) { state.loadOhm = Number(v); update(); }).el);
        }
        if (state.wfModel === 'cdm' || state.wfModel === 'overlay') {
          ctrlGrid.appendChild(makeSelect('CDM Target Coin', [
            { value: 'custom', label: 'Use Preset Package C_pkg' },
            { value: 'small_6p8', label: 'JS-002 Small Coin (6.8 pF → 4.5 A)' },
            { value: 'large_55', label: 'JS-002 Large Coin (55 pF → 18 A)' }
          ], state.cdmModule, function (v) { state.cdmModule = v; update(); }).el);
        }
        ctrlGrid.appendChild(makeSelect('Scope Bandwidth', [
          { value: '4', label: '4.0 GHz (JS-002 Compliant)' },
          { value: '6', label: '6.0 GHz High-Speed Lab' },
          { value: '1', label: '1.0 GHz Undersampling Trap' }
        ], String(state.scopeGhz), function (v) { state.scopeGhz = Number(v); update(); }).el);
        ctrlGrid.appendChild(makeNumInput('Chamber RH (%)', 'rhPct', 5, 5, 80).el);
      } else if (state.simMode === 'qual') {
        ctrlGrid.appendChild(makeSelect('Qualification Standard', [
          { value: 'js001_js002', label: 'JS-001 (HBM) + JS-002 (FICDM)' },
          { value: 'aec_q100', label: 'AEC-Q100-002 / -011 (Auto/COTS)' },
          { value: 'tm3015', label: 'Legacy MIL-STD-883 TM 3015 Only' }
        ], state.qualStd, function (v) { state.qualStd = v; update(); }).el);
        ctrlGrid.appendChild(makeNumInput('IC Pin Count', 'pinCount', 4, 2, 2048).el);
        ctrlGrid.appendChild(makeNumInput('Supply Rail Groups', 'supplyGroups', 1, 1, 24).el);
        ctrlGrid.appendChild(makeNumInput('Target HBM (V)', 'hbmTargetV', 250, 125, 8000).el);
        ctrlGrid.appendChild(makeNumInput('Target CDM (V)', 'cdmTargetV', 125, 125, 1000).el);
        ctrlGrid.appendChild(makeNumInput('True Silicon HBM Limit (V)', 'hbmLimitV', 125, 50, 8000).el);
        ctrlGrid.appendChild(makeNumInput('True Silicon CDM Limit (V)', 'cdmLimitV', 125, 50, 1500).el);
        ctrlGrid.appendChild(makeSelect('Sampling Method', [
          { value: 'fresh', label: 'Fresh 3 Units / Level (Valid)' },
          { value: 'step', label: 'Reused Cumulative Step-Stress (Invalid!)' }
        ], state.sampleMode, function (v) { state.sampleMode = v; update(); }).el);
      } else if (state.simMode === 'tlp') {
        ctrlGrid.appendChild(makeNumInput('Nominal Rail V_DD (V)', 'vddV', 0.5, 0.8, 48).el);
        ctrlGrid.appendChild(makeNumInput('Gate Oxide V_ox,BD (V)', 'vOxBdV', 0.5, 2.0, 60).el);
        ctrlGrid.appendChild(makeNumInput('Clamp Trigger V_t1 (V)', 'vt1V', 0.2, 1.0, 55).el);
        ctrlGrid.appendChild(makeNumInput('Snapback Holding V_h (V)', 'vhV', 0.2, 0.5, 55).el);
        ctrlGrid.appendChild(makeNumInput('Clamp R_on (Ω)', 'ronOhm', 0.1, 0.05, 15).el);
        ctrlGrid.appendChild(makeNumInput('Peak CDM/TLP Stress I (A)', 'iStressA', 1.0, 0.5, 40).el);
        ctrlGrid.appendChild(makeNumInput('Thermal Fail I_t2 (A)', 'it2A', 1.0, 0.5, 40).el);
      } else {
        ctrlGrid.appendChild(makeNumInput('Device HBM Pass (V)', 'hbmPassV', 50, 50, 8000).el);
        ctrlGrid.appendChild(makeNumInput('Device CDM Pass (V)', 'cdmPassV', 50, 50, 2000).el);
        ctrlGrid.appendChild(makeNumInput('Wrist Strap Loop (MΩ)', 'wristMohm', 0.5, 0.1, 100).el);
        ctrlGrid.appendChild(makeNumInput('Mat R_g Exponent (10^x Ω)', 'matLogOhm', 0.5, 2, 12).el);
        ctrlGrid.appendChild(makeNumInput('Ionizer Offset (±V)', 'ionizerOffsetV', 5, 0, 300).el);
        ctrlGrid.appendChild(makeNumInput('Kapton/Insulator V (V)', 'insulatorV', 250, 0, 10000).el);
        ctrlGrid.appendChild(makeNumInput('Insulator Gap (in)', 'insulatorDistIn', 2, 1, 36).el);
        ctrlGrid.appendChild(makeSelect('Packaging', [
          { value: 's541_shield', label: 'ANSI/ESD S541 Faraday Shield Bag' },
          { value: 'conductive_tote', label: 'Conductive Carbon Tray / Tote' },
          { value: 'pink_poly', label: 'Pink Anti-Static Poly Bag Only' }
        ], state.packaging, function (v) { state.packaging = v; update(); }).el);
        ctrlGrid.appendChild(makeSelect('SMT Pick Nozzle', [
          { value: 'dissipative', label: 'Static-Dissipative PEEK/Ceramic (10⁷ Ω)' },
          { value: 'bare_metal', label: 'Bare Metal / Tungsten (<1 Ω)' }
        ], state.nozzleType, function (v) { state.nozzleType = v; update(); }).el);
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

    function drawWaveformSvg(res) {
      visWrap.replaceChildren();
      var W = 680;
      var H = 225;
      var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'ESD Current Waveform Plot' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#0f172a' }));
      svg.appendChild(svgEl('line', { x1: 62, y1: 185, x2: 650, y2: 185, stroke: '#475569', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: 62, y1: 26, x2: 62, y2: 198, stroke: '#475569', 'stroke-width': 1.5 }));

      if (res.model === 'overlay' && res.overlayData) {
        var ov = res.overlayData;
        var normCurves = [
          { label: 'CDM (' + ov.cdm.voltageV + ' V · ' + ov.cdm.iPeakA + ' A)', pts: ov.cdm.points, peak: ov.cdm.iPeakA, maxT: 3.0, col: '#ef4444', dash: '' },
          { label: 'IEC 61000-4-2 (' + ov.iec.voltageV + ' V · ' + ov.iec.iPeakA + ' A)', pts: ov.iec.points, peak: ov.iec.iPeakA, maxT: 120.0, col: '#f59e0b', dash: '5 3' },
          { label: 'HBM (' + ov.hbm.voltageV + ' V · ' + ov.hbm.iPeakA + ' A)', pts: ov.hbm.points, peak: ov.hbm.iPeakA, maxT: 450.0, col: '#38bdf8', dash: '2 2' }
        ];
        svg.appendChild(svgEl('text', { x: 64, y: 20, fill: '#e2e8f0', 'font-size': 11, 'font-weight': 700 }, 'Normalized Amplitude & Time Shape Overlay (X = Log/Relative Time Phase)'));
        normCurves.forEach(function (c, cIdx) {
          var pStr = c.pts.map(function (pt, idx) {
            var x = 62 + (idx / (c.pts.length - 1)) * 580;
            var y = 185 - (pt.iA / Math.max(0.01, c.peak)) * 135;
            return x.toFixed(1) + ',' + clamp(y, 32, 212).toFixed(1);
          }).join(' ');
          var attrs = { fill: 'none', stroke: c.col, 'stroke-width': 2.5, points: pStr };
          if (c.dash) attrs['stroke-dasharray'] = c.dash;
          svg.appendChild(svgEl('polyline', attrs));
          svg.appendChild(svgEl('rect', { x: 380, y: 28 + cIdx * 18, width: 10, height: 10, fill: c.col }));
          svg.appendChild(svgEl('text', { x: 396, y: 37 + cIdx * 18, fill: c.col, 'font-size': 10.5, 'font-weight': 700 }, c.label));
        });
        svg.appendChild(svgEl('text', { x: 356, y: 212, 'text-anchor': 'middle', fill: '#94a3b8', 'font-size': 10.5 }, 'CDM Peak ' + ov.currentRatio + '× HBM & Edge ' + ov.riseRatio + '× Faster (0→3 ns vs 0→450 ns HBM vs 0→120 ns IEC)'));
      } else {
        var maxA = 0.01;
        var minA = 0;
        res.points.forEach(function (pt) {
          if (pt.iA > maxA) maxA = pt.iA;
          if (pt.iA < minA) minA = pt.iA;
        });
        var yZero = minA < -0.05 ? 160 : 185;
        var ySpan = minA < -0.05 ? 120 : 145;
        if (yZero !== 185) svg.appendChild(svgEl('line', { x1: 62, y1: yZero, x2: 650, y2: yZero, stroke: '#64748b', 'stroke-dasharray': '4 3', 'stroke-width': 1 }));
        var maxT = res.points.length ? res.points[res.points.length - 1].tNs : 1;
        var poly = res.points.map(function (pt) {
          var x = 62 + (pt.tNs / Math.max(0.001, maxT)) * 580;
          var y = yZero - (pt.iA / maxA) * ySpan;
          return x.toFixed(1) + ',' + clamp(y, 28, 208).toFixed(1);
        }).join(' ');
        var col = res.compliant ? (res.model === 'cdm' ? '#f59e0b' : '#10b981') : '#ef4444';
        svg.appendChild(svgEl('polyline', { fill: 'none', stroke: col, 'stroke-width': 3, points: poly }));
        svg.appendChild(svgEl('text', { x: 64, y: 20, fill: '#f8fafc', 'font-size': 11, 'font-weight': 700 }, res.model.toUpperCase() + ' Oscilloscope Trace @ ' + res.voltageV + ' V · I_peak = ' + res.iPeakA + ' A · t_r = ' + res.tRiseNs + ' ns'));
        svg.appendChild(svgEl('text', { x: 356, y: 214, 'text-anchor': 'middle', fill: '#94a3b8', 'font-size': 10.5 }, 'Time Axis: 0 to ' + maxT + ' ns (Scope BW ' + res.scopeGhz + ' GHz)'));
      }
      visWrap.appendChild(svg);
    }

    function drawQualSvg(res) {
      visWrap.replaceChildren();
      var W = 680;
      var H = 225;
      var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Vendor ESD Qualification Ladder' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#0f172a' }));
      svg.appendChild(svgEl('text', { x: 24, y: 24, fill: '#93c5fd', 'font-size': 11.5, 'font-weight': 700 }, 'Vendor 3-Unit/Level Stress Matrix (' + res.totalUnits + ' Total Qual Units)'));
      svg.appendChild(svgEl('text', { x: 24, y: 44, fill: '#e2e8f0', 'font-size': 10.5 }, 'HBM Zaps: ' + res.js001HbmZaps + ' (JS-001) vs. ' + res.legacyTm3015Zaps + ' (Legacy TM 3015, ' + res.zapReductionFactor + '× reduction)'));

      svg.appendChild(svgEl('text', { x: 24, y: 74, fill: '#7dd3fc', 'font-size': 11, 'font-weight': 700 }, 'HBM Ladder (Assigned: ' + res.assignedHbmV + ' V · ' + res.hbmClassification.js001Class + '):'));
      res.hbmLadder.forEach(function (step, idx) {
        var bx = 24 + idx * 90;
        var c = step.pass ? '#065f46' : '#991b1b';
        var st = step.pass ? '#34d399' : '#f87171';
        svg.appendChild(svgEl('rect', { x: bx, y: 84, width: 82, height: 42, rx: 5, fill: c, stroke: st, 'stroke-width': 1.5 }));
        svg.appendChild(svgEl('text', { x: bx + 41, y: 102, 'text-anchor': 'middle', fill: '#f8fafc', 'font-size': 10.5, 'font-weight': 700 }, step.voltageV + ' V'));
        svg.appendChild(svgEl('text', { x: bx + 41, y: 118, 'text-anchor': 'middle', fill: step.pass ? '#a7f3d0' : '#fecaca', 'font-size': 9.5 }, step.pass ? '3/3 PASS' : '0/3 FAIL'));
      });

      svg.appendChild(svgEl('text', { x: 24, y: 152, fill: '#fbbf24', 'font-size': 11, 'font-weight': 700 }, 'FICDM Ladder (' + (res.cdmLadder.length ? ('Assigned: ' + res.assignedCdmV + ' V · ' + res.cdmClassification.js002Class) : 'OMITTED UNDER LEGACY TM 3015!') + '):'));
      if (res.cdmLadder.length) {
        res.cdmLadder.forEach(function (step, idx) {
          var bx = 24 + idx * 124;
          var c = step.pass ? '#065f46' : '#991b1b';
          var st = step.pass ? '#34d399' : '#f87171';
          svg.appendChild(svgEl('rect', { x: bx, y: 162, width: 114, height: 44, rx: 5, fill: c, stroke: st, 'stroke-width': 1.5 }));
          svg.appendChild(svgEl('text', { x: bx + 57, y: 180, 'text-anchor': 'middle', fill: '#f8fafc', 'font-size': 10.5, 'font-weight': 700 }, step.voltageV + ' V (' + step.iPeakA + ' A)'));
          svg.appendChild(svgEl('text', { x: bx + 57, y: 196, 'text-anchor': 'middle', fill: step.pass ? '#a7f3d0' : '#fecaca', 'font-size': 9.5 }, step.pass ? '3/3 PASS' : '0/3 FAIL'));
        });
      } else {
        svg.appendChild(svgEl('rect', { x: 24, y: 162, width: 632, height: 44, rx: 5, fill: '#7f1d1d', stroke: '#ef4444', 'stroke-width': 1.5 }));
        svg.appendChild(svgEl('text', { x: 340, y: 189, 'text-anchor': 'middle', fill: '#fecaca', 'font-size': 11.5, 'font-weight': 700 }, 'NO FICDM QUALIFICATION — SMT PICK-AND-PLACE CDM RISK REMAINS UNSCREENED!'));
      }
      visWrap.appendChild(svg);
    }

    function drawTlpSvg(res) {
      visWrap.replaceChildren();
      var W = 680;
      var H = 225;
      var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'TLP Clamp I-V Design Window' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#0f172a' }));
      var vMax = Math.max(res.vOxBdV * 1.2, res.vClampV * 1.15, res.vt1V * 1.15, 10);
      var iMax = Math.max(res.it2A * 1.15, res.iStressA * 1.15, 5);
      function xOf(v) { return 64 + (clamp(v, 0, vMax) / vMax) * 576; }
      function yOf(cur) { return 186 - (clamp(cur, 0, iMax) / iMax) * 140; }

      var xLatch = xOf(res.latchupFloorV);
      var xOx = xOf(res.vOxBdV);
      svg.appendChild(svgEl('rect', { x: 64, y: 36, width: Math.max(2, xLatch - 64), height: 150, fill: '#ef4444', 'fill-opacity': 0.22 }));
      svg.appendChild(svgEl('rect', { x: xLatch, y: 36, width: Math.max(2, xOx - xLatch), height: 150, fill: '#10b981', 'fill-opacity': 0.16 }));
      svg.appendChild(svgEl('rect', { x: xOx, y: 36, width: Math.max(2, 640 - xOx), height: 150, fill: '#ef4444', 'fill-opacity': 0.22 }));

      svg.appendChild(svgEl('line', { x1: 64, y1: 186, x2: 640, y2: 186, stroke: '#64748b', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: 64, y1: 36, x2: 64, y2: 186, stroke: '#64748b', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: xLatch, y1: 36, x2: xLatch, y2: 186, stroke: '#fbbf24', 'stroke-dasharray': '4 3' }));
      svg.appendChild(svgEl('line', { x1: xOx, y1: 36, x2: xOx, y2: 186, stroke: '#ef4444', 'stroke-dasharray': '4 3' }));

      var ptsStr = res.curvePoints.map(function (pt) { return xOf(pt.v).toFixed(1) + ',' + yOf(pt.i).toFixed(1); }).join(' ');
      svg.appendChild(svgEl('polyline', { fill: 'none', stroke: res.verdict === 'PASS' ? '#34d399' : '#ef4444', 'stroke-width': 3, points: ptsStr }));
      svg.appendChild(svgEl('circle', { cx: xOf(res.vClampV).toFixed(1), cy: yOf(res.iStressA).toFixed(1), r: 5, fill: res.verdict === 'PASS' ? '#38bdf8' : '#ef4444', stroke: '#f8fafc', 'stroke-width': 1.5 }));

      svg.appendChild(svgEl('text', { x: 64, y: 22, fill: '#f8fafc', 'font-size': 11.5, 'font-weight': 700 }, 'TLP 100 ns I–V Curve: Latch-Up Floor ' + res.latchupFloorV + ' V | V_clamp ' + res.vClampV + ' V | V_ox,BD ' + res.vOxBdV + ' V'));
      svg.appendChild(svgEl('text', { x: xLatch, y: 204, 'text-anchor': 'middle', fill: '#fbbf24', 'font-size': 9.5 }, '1.1×V_DD (' + res.latchupFloorV + ' V)'));
      svg.appendChild(svgEl('text', { x: xOx, y: 204, 'text-anchor': 'middle', fill: '#fca5a5', 'font-size': 9.5 }, 'V_ox,BD (' + res.vOxBdV + ' V)'));
      visWrap.appendChild(svg);
    }

    function drawEpaSvg(res) {
      visWrap.replaceChildren();
      var W = 680;
      var H = 225;
      var svg = svgEl('svg', { class: 'dpam-step-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'S20.20 EPA Audit Gauge Summary' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#0f172a' }));
      svg.appendChild(svgEl('text', { x: 24, y: 24, fill: res.overallPass ? '#6ee7b7' : '#fca5a5', 'font-size': 12, 'font-weight': 700 }, 'ANSI/ESD S20.20 / TR53 Station Audit — ' + (res.overallPass ? 'COMPLIANT' : 'VIOLATIONS DETECTED')));
      res.checks.forEach(function (ch, idx) {
        var bx = 20 + idx * 129;
        var bg = ch.pass ? '#064e3b' : '#7f1d1d';
        var br = ch.pass ? '#10b981' : '#ef4444';
        svg.appendChild(svgEl('rect', { x: bx, y: 44, width: 121, height: 162, rx: 6, fill: bg, 'fill-opacity': 0.45, stroke: br, 'stroke-width': 1.5 }));
        svg.appendChild(svgEl('text', { x: bx + 60, y: 70, 'text-anchor': 'middle', fill: '#f8fafc', 'font-size': 10, 'font-weight': 700 }, ch.pass ? 'PASS' : 'FAIL'));
        svg.appendChild(svgEl('text', { x: bx + 60, y: 98, 'text-anchor': 'middle', fill: '#bae6fd', 'font-size': 10.5, 'font-weight': 700 }, ch.reading.slice(0, 17)));
        svg.appendChild(svgEl('text', { x: bx + 60, y: 126, 'text-anchor': 'middle', fill: '#cbd5e1', 'font-size': 9 }, ch.name.split('(')[0].trim().slice(0, 20)));
        svg.appendChild(svgEl('text', { x: bx + 60, y: 158, 'text-anchor': 'middle', fill: '#94a3b8', 'font-size': 8.5 }, ch.limit.slice(0, 22)));
      });
      visWrap.appendChild(svg);
    }

    var latestResult = null;
    function update() {
      if (state.simMode === 'waveform') {
        latestResult = computeWaveformSim({
          model: state.wfModel,
          voltageV: state.voltageV,
          cPkgPf: state.cPkgPf,
          loadOhm: state.loadOhm,
          cdmModule: state.cdmModule,
          scopeGhz: state.scopeGhz,
          rhPct: state.rhPct
        });
        renderKpis([
          { label: 'Peak Current I_peak', val: latestResult.iPeakA + ' A', cls: latestResult.model === 'cdm' ? 'is-fail' : '' },
          { label: '10–90% Rise Time', val: latestResult.tRiseNs < 1 ? (Math.round(latestResult.tRiseNs * 1000) + ' ps') : (latestResult.tRiseNs + ' ns'), cls: '' },
          { label: 'Stored Energy', val: latestResult.energyUj + ' µJ (' + latestResult.chargeNc + ' nC)', cls: '' },
          { label: 'Cal Compliance', val: latestResult.compliant ? 'COMPLIANT' : 'NON-COMPLIANT', cls: latestResult.compliant ? 'is-pass' : 'is-fail' }
        ]);
        drawWaveformSvg(latestResult);
        renderTable(
          ['Compliance Check', 'Measured / Simulated', 'Standard Requirement', 'Status'],
          latestResult.complianceChecks.map(function (c) { return [c.label, c.measured, c.limit, c.pass ? 'PASS' : 'FAIL']; })
        );
        ratBox.textContent = latestResult.note;
      } else if (state.simMode === 'qual') {
        latestResult = runVendorQualification({
          presetId: state.presetId,
          standard: state.qualStd,
          pinCount: state.pinCount,
          supplyGroups: state.supplyGroups,
          hbmTargetV: state.hbmTargetV,
          cdmTargetV: state.cdmTargetV,
          hbmLimitV: state.hbmLimitV,
          cdmLimitV: state.cdmLimitV,
          cPkgPf: state.cPkgPf,
          sampleMode: state.sampleMode
        });
        renderKpis([
          { label: 'HBM Qual Class', val: latestResult.hbmClassification.js001Class + ' (' + latestResult.assignedHbmV + ' V)', cls: latestResult.targetHbmPass ? 'is-pass' : 'is-fail' },
          { label: 'FICDM Qual Class', val: latestResult.cdmClassification.js002Class + (latestResult.assignedCdmV ? (' (' + latestResult.assignedCdmV + ' V)') : ''), cls: latestResult.targetCdmPass === true ? 'is-pass' : 'is-fail' },
          { label: 'Zap Optimization', val: latestResult.zapReductionFactor + '× Less Zaps', cls: '' },
          { label: 'Program Verdict', val: latestResult.overallVerdict, cls: latestResult.overallVerdict === 'QUALIFIED' ? 'is-pass' : 'is-fail' }
        ]);
        drawQualSvg(latestResult);
        var qualRows = latestResult.hbmLadder.map(function (h) {
          return ['HBM ' + h.voltageV + ' V (3 units)', h.iPeakA + ' A peak', h.ateLeakageDelta, h.pass ? 'PASS' : 'FAIL'];
        }).concat(latestResult.cdmLadder.map(function (c) {
          return ['FICDM ' + c.voltageV + ' V (3 units)', c.iPeakA + ' A @ ' + latestResult.cPkgPf + ' pF', c.ateLeakageDelta, c.pass ? 'PASS' : 'FAIL'];
        }));
        renderTable(['Qualification Step', 'Peak Current', 'Pre/Post ATE Check', 'Outcome'], qualRows);
        ratBox.textContent = latestResult.verdictDetail + ' SMD Mark: ' + latestResult.smdMarking + '.';
      } else if (state.simMode === 'tlp') {
        latestResult = computeTlpWindow({
          vddV: state.vddV,
          vOxBdV: state.vOxBdV,
          vt1V: state.vt1V,
          vhV: state.vhV,
          ronOhm: state.ronOhm,
          iStressA: state.iStressA,
          it2A: state.it2A
        });
        renderKpis([
          { label: 'Latch-Up Margin', val: (latestResult.latchupMarginV >= 0 ? '+' : '') + latestResult.latchupMarginV + ' V', cls: latestResult.latchupSafe ? 'is-pass' : 'is-fail' },
          { label: 'Clamp V @ ' + latestResult.iStressA + ' A', val: latestResult.vClampV + ' V', cls: latestResult.clampSafe ? 'is-pass' : 'is-fail' },
          { label: 'Oxide Window Margin', val: (latestResult.windowMarginV >= 0 ? '+' : '') + latestResult.windowMarginV + ' V', cls: latestResult.windowMarginV > 0 ? 'is-pass' : 'is-fail' },
          { label: 'TLP Verdict', val: latestResult.verdict, cls: latestResult.verdict === 'PASS' ? 'is-pass' : 'is-fail' }
        ]);
        drawTlpSvg(latestResult);
        renderTable(
          ['TLP Parameter', 'Measured Value', 'Safe Design Boundary', 'Status'],
          [
            ['Holding Voltage V_h', latestResult.vhV + ' V', '> 1.1×V_DD (' + latestResult.latchupFloorV + ' V)', latestResult.latchupSafe ? 'PASS' : 'FAIL'],
            ['Trigger Voltage V_t1', latestResult.vt1V + ' V', latchupFloorLabel(latestResult), latestResult.triggerSafe ? 'PASS' : 'FAIL'],
            ['Clamp Voltage V_clamp', latestResult.vClampV + ' V', '< V_ox,BD (' + latestResult.vOxBdV + ' V)', latestResult.clampSafe ? 'PASS' : 'FAIL'],
            ['Thermal Failure I_t2', latestResult.it2A + ' A', '≥ Stress (' + latestResult.iStressA + ' A)', latestResult.thermalSafe ? 'PASS' : 'FAIL']
          ]
        );
        ratBox.textContent = latestResult.note;
      } else {
        latestResult = computeEpaAudit({
          hbmClassV: state.hbmPassV,
          cdmClassV: state.cdmPassV,
          wristMohm: state.wristMohm,
          matLogOhm: state.matLogOhm,
          ionizerOffsetV: state.ionizerOffsetV,
          insulatorV: state.insulatorV,
          insulatorDistIn: state.insulatorDistIn,
          packaging: state.packaging,
          nozzleType: state.nozzleType,
          cPkgPf: state.cPkgPf
        });
        renderKpis([
          { label: 'Required EPA Limit', val: '±' + latestResult.esdLimitV + ' V', cls: '' },
          { label: 'Induced Package V', val: latestResult.vInducedV + ' V', cls: latestResult.vInducedV <= latestResult.esdLimitV ? 'is-pass' : 'is-fail' },
          { label: 'Nozzle Peak Current', val: latestResult.dischargeCurrentA + ' A', cls: latestResult.dischargeCurrentA < 0.5 ? 'is-pass' : 'is-fail' },
          { label: 'S20.20 / TR53 Audit', val: latestResult.overallPass ? 'COMPLIANT' : 'FAIL', cls: latestResult.overallPass ? 'is-pass' : 'is-fail' }
        ]);
        drawEpaSvg(latestResult);
        renderTable(
          ['EPA Check (S20.20 / TR53)', 'Audit Reading', 'Required Limit', 'Status'],
          latestResult.checks.map(function (c) { return [c.name, c.reading, c.limit, c.pass ? 'PASS' : 'FAIL']; })
        );
        ratBox.textContent = latestResult.summary;
      }
    }

    function latchupFloorLabel(r) {
      return r.latchupFloorV + ' V < V_t1 < ' + r.vOxBdV + ' V';
    }

    var copyBtn = el('button', 'export-button', 'Copy ESD Qualification & Waveform Report (Markdown)');
    copyBtn.type = 'button';
    copyBtn.style.marginTop = '10px';
    copyBtn.addEventListener('click', function () {
      var md = buildEsdReportMarkdown(state, latestResult);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md);
      }
      copyBtn.textContent = 'Copied!';
      window.setTimeout(function () { copyBtn.textContent = 'Copy ESD Qualification & Waveform Report (Markdown)'; }, 1400);
    });

    card.appendChild(topRow);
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
    ESD_PRESETS: ESD_PRESETS,
    HBM_LADDER: HBM_LADDER,
    CDM_LADDER: CDM_LADDER,
    classifyHbm: classifyHbm,
    classifyCdm: classifyCdm,
    computeWaveformSim: computeWaveformSim,
    runVendorQualification: runVendorQualification,
    computeTlpWindow: computeTlpWindow,
    computeEpaAudit: computeEpaAudit,
    buildEsdReportMarkdown: buildEsdReportMarkdown,
    mountEsdSimulator: mountEsdSimulator
  };
}));
