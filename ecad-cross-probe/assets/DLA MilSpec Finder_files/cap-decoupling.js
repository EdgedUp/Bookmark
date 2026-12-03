(function (root) {
  'use strict';

  var CANONICAL_SPEC_IDS = ['32535', '123', '55681', 'S311P829', '55365', '32700'];

  function normalizeAllowedSpecs(rawSpecs, allowTantalum) {
    var out = {};
    var i;
    if (Array.isArray(rawSpecs)) {
      var listSet = {};
      rawSpecs.forEach(function (id) { listSet[String(id)] = true; });
      for (i = 0; i < CANONICAL_SPEC_IDS.length; i += 1) {
        out[CANONICAL_SPEC_IDS[i]] = Boolean(listSet[CANONICAL_SPEC_IDS[i]]);
      }
    } else if (rawSpecs && typeof rawSpecs === 'object') {
      for (i = 0; i < CANONICAL_SPEC_IDS.length; i += 1) {
        out[CANONICAL_SPEC_IDS[i]] = rawSpecs[CANONICAL_SPEC_IDS[i]] !== false;
      }
    } else {
      for (i = 0; i < CANONICAL_SPEC_IDS.length; i += 1) {
        out[CANONICAL_SPEC_IDS[i]] = true;
      }
    }
    if (allowTantalum === false) {
      out['55365'] = false;
      out['32700'] = false;
    }
    return out;
  }

  var PDN_RAIL_PRESETS = [
    {
      id: 'fpga_1v0',
      label: 'FPGA Core (1.0V · 8A)',
      name: 'FPGA Core 1.0V',
      railV: 1.0,
      ripplePct: 3,
      deltaIA: 8,
      fMinKhz: 10,
      fMaxMhz: 100,
      mountEslNh: 0.5,
      tier: 'space_l1'
    },
    {
      id: 'soc_3v3',
      label: 'SoC / Digital I/O (3.3V · 3A)',
      name: 'SoC I/O 3.3V',
      railV: 3.3,
      ripplePct: 3,
      deltaIA: 3,
      fMinKhz: 20,
      fMaxMhz: 100,
      mountEslNh: 0.5,
      tier: 'space_l1'
    },
    {
      id: 'avionics_5v0',
      label: 'Avionics 5V Rail (5.0V · 2A)',
      name: 'Avionics 5.0V',
      railV: 5.0,
      ripplePct: 3,
      deltaIA: 2,
      fMinKhz: 10,
      fMaxMhz: 50,
      mountEslNh: 0.6,
      tier: 'space_l1'
    },
    {
      id: 'space_28v',
      label: 'Space 28V Bus (28V · 1.5A)',
      name: 'Space Bus 28V',
      railV: 28,
      ripplePct: 2,
      deltaIA: 1.5,
      fMinKhz: 10,
      fMaxMhz: 20,
      mountEslNh: 0.8,
      tier: 'space_l1'
    }
  ];

  var SAMPLE_CCA_RAILS = [
    { name: 'FPGA Core 1.0V', railV: 1.0, ripplePct: 3, deltaIA: 8, fMinKhz: 10, fMaxMhz: 100, mountEslNh: 0.5, tier: 'space_l1', allowTantalum: true },
    { name: 'DDR / Aux 1.8V', railV: 1.8, ripplePct: 3, deltaIA: 4, fMinKhz: 20, fMaxMhz: 100, mountEslNh: 0.5, tier: 'space_l1', allowTantalum: true },
    { name: 'SoC Digital I/O 3.3V', railV: 3.3, ripplePct: 3, deltaIA: 3, fMinKhz: 20, fMaxMhz: 100, mountEslNh: 0.5, tier: 'space_l1', allowTantalum: true },
    { name: 'Avionics Bus 5.0V', railV: 5.0, ripplePct: 3, deltaIA: 2, fMinKhz: 10, fMaxMhz: 50, mountEslNh: 0.6, tier: 'space_l1', allowTantalum: true }
  ];

  var DEFAULT_ESL_SWEEP_NH = [
    { eslNh: 0.15, label: 'Via-in-Pad 3mil' },
    { eslNh: 0.25, label: 'Via-in-Pad 5mil' },
    { eslNh: 0.35, label: 'Dual Side Vias' },
    { eslNh: 0.50, label: 'Single Side Via' },
    { eslNh: 0.65, label: 'Short Stub' },
    { eslNh: 0.80, label: 'Dog-Bone Stub' },
    { eslNh: 1.00, label: 'High-ESL Fanout' }
  ];

  var PDN_FACTORS = [
    { id: 'compliance', label: 'Impedance Compliance & Margin', shortLabel: 'Compliance', color: '#10b981' },
    { id: 'area', label: 'Board Real Estate (mm²)', shortLabel: 'Board Area', color: '#3b82f6' },
    { id: 'partCount', label: 'Part & Unique PIN Count', shortLabel: 'Part Count', color: '#8b5cf6' },
    { id: 'derating', label: 'Derating & Reliability', shortLabel: 'Derating', color: '#06b6d4' },
    { id: 'cost', label: 'Cost & Screening NRE', shortLabel: 'Cost / NRE', color: '#f59e0b' }
  ];

  var PDN_WEIGHT_PRESETS = [
    { id: 'balanced', label: 'Balanced Space PDN', weights: { compliance: 30, area: 20, partCount: 20, derating: 20, cost: 10 } },
    { id: 'min_area', label: 'Min Board Real Estate', weights: { compliance: 25, area: 45, partCount: 15, derating: 10, cost: 5 } },
    { id: 'min_parts', label: 'Min Component & PIN Count', weights: { compliance: 25, area: 15, partCount: 40, derating: 10, cost: 10 } },
    { id: 'max_margin', label: 'Max Impedance Margin', weights: { compliance: 50, area: 10, partCount: 10, derating: 25, cost: 5 } },
    { id: 'low_cost', label: 'Lowest BOM & Screening Cost', weights: { compliance: 25, area: 10, partCount: 25, derating: 10, cost: 30 } }
  ];

  var STRATEGY_COLORS = {
    ascending_bulk: '#10b981',
    all_ceramic: '#3b82f6',
    min_bom: '#f59e0b',
    min_area: '#a855f7',
    big_v_array: '#06b6d4'
  };

  var DEFAULT_PATH_OPTS = {
    includeVrm: false,
    vrmR0Mohm: 3.0,
    vrmLoutNh: 180,
    includePlanePkg: false,
    planeCapNf: 2.5,
    planeEsrMohm: 15,
    planeEslNh: 0.08,
    dieCapNf: 20,
    pkgEsrMohm: 10,
    pkgEslNh: 0.15
  };

  var R_THETA_JA_BY_CASE = {
    '0402': 240,
    '0603': 185,
    '0805': 140,
    '1206': 105,
    '1210': 85,
    '1812': 65,
    '2220': 50,
    'CWR-A': 150,
    'CWR-B': 130,
    'CWR-C': 115,
    'CWR-D': 100,
    'CWR-E': 90,
    'CWR-F': 75,
    'CWR-G': 65,
    'CWR-H': 55,
    'CWR-X': 50
  };

  function normalizePdnWeights(rawWeights) {
    var defaults = PDN_WEIGHT_PRESETS[0].weights;
    var src = rawWeights || defaults;
    var sum = 0;
    var vals = {};
    PDN_FACTORS.forEach(function (f) {
      var v = src[f.id] == null ? defaults[f.id] : Number(src[f.id]);
      if (!isFinite(v) || v < 0) v = 0;
      vals[f.id] = v;
      sum += v;
    });
    var out = {};
    if (sum <= 0) {
      PDN_FACTORS.forEach(function (f) { out[f.id] = 0.2; });
      return out;
    }
    PDN_FACTORS.forEach(function (f) { out[f.id] = vals[f.id] / sum; });
    return out;
  }

  function normalizePathOpts(raw) {
    var r = raw || {};
    return {
      includeVrm: Boolean(r.includeVrm),
      vrmR0Mohm: Math.max(0.2, r.vrmR0Mohm == null ? DEFAULT_PATH_OPTS.vrmR0Mohm : Number(r.vrmR0Mohm)),
      vrmLoutNh: Math.max(5, r.vrmLoutNh == null ? DEFAULT_PATH_OPTS.vrmLoutNh : Number(r.vrmLoutNh)),
      includePlanePkg: Boolean(r.includePlanePkg),
      planeCapNf: Math.max(0, r.planeCapNf == null ? DEFAULT_PATH_OPTS.planeCapNf : Number(r.planeCapNf)),
      planeEsrMohm: Math.max(1, r.planeEsrMohm == null ? DEFAULT_PATH_OPTS.planeEsrMohm : Number(r.planeEsrMohm)),
      planeEslNh: Math.max(0.01, r.planeEslNh == null ? DEFAULT_PATH_OPTS.planeEslNh : Number(r.planeEslNh)),
      dieCapNf: Math.max(0, r.dieCapNf == null ? DEFAULT_PATH_OPTS.dieCapNf : Number(r.dieCapNf)),
      pkgEsrMohm: Math.max(1, r.pkgEsrMohm == null ? DEFAULT_PATH_OPTS.pkgEsrMohm : Number(r.pkgEsrMohm)),
      pkgEslNh: Math.max(0.02, r.pkgEslNh == null ? DEFAULT_PATH_OPTS.pkgEslNh : Number(r.pkgEslNh))
    };
  }

  function computeTargetImpedanceOhm(railV, ripplePct, deltaIA) {
    var v = Math.max(0.1, Number(railV) || 3.3);
    var rp = Math.max(0.05, Number(ripplePct) || 3);
    var di = Math.max(0.01, Number(deltaIA) || 1);
    return (v * (rp / 100)) / di;
  }

  function parseCourtyardAreaMm2(col) {
    if (!col) return 4.0;
    var m = String(col.mm || '').match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
    if (m) {
      var l = parseFloat(m[1]);
      var w = parseFloat(m[2]);
      if (isFinite(l) && isFinite(w) && l > 0 && w > 0) {
        return +(l * w * 1.35).toFixed(2);
      }
    }
    return +(Math.pow(Math.max(0.25, col.volMm3 || 4), 2 / 3) * 1.35).toFixed(2);
  }

  function formatFreqShort(hz) {
    var f = Number(hz) || 0;
    if (f >= 1e9) return +(f / 1e9).toFixed(2) + ' GHz';
    if (f >= 1e6) return +(f / 1e6).toFixed(f >= 10e6 ? 1 : 2) + ' MHz';
    if (f >= 1e3) return +(f / 1e3).toFixed(f >= 10e3 ? 1 : 2) + ' kHz';
    return Math.round(f) + ' Hz';
  }

  /**
   * Suggestion #6: PCB Stackup & Via-Geometry Mounting ESL Estimator (nH).
   */
  function estimateMountingEslNh(stackup) {
    var s = stackup || {};
    var planeDistMil = Math.max(1, Math.min(62, Number(s.planeDistMil) || 5));
    var viaStyle = s.viaStyle || 'single_side';
    var stubMm = Math.max(0, Math.min(5, s.stubMm == null ? 0.4 : Number(s.stubMm)));
    var viaPitchMm = Math.max(0.3, Math.min(4, Number(s.viaPitchMm) || 1.6));

    // Loop inductance of via pair scaled by plane spacing (~0.032 nH/mil baseline loop) and via topology factor
    var styleMult = viaStyle === 'vip' ? 0.38 : (viaStyle === 'dual_side' ? 0.56 : (viaStyle === 'dogbone' ? 1.45 : 1.0));
    var pitchMult = 0.85 + 0.12 * viaPitchMm;
    var viaNh = +(planeDistMil * 0.042 * styleMult * pitchMult).toFixed(3);
    // Horizontal pad-to-via trace stub adds ~0.48 nH/mm over close return plane
    var stubMult = viaStyle === 'vip' ? 0.08 : (viaStyle === 'dual_side' ? 0.65 : 1.0);
    var stubNh = +(stubMm * 0.48 * stubMult).toFixed(3);
    var total = +Math.max(0.08, Math.min(4.0, viaNh + stubNh)).toFixed(2);
    var labelMap = {
      vip: 'Via-in-Pad',
      dual_side: 'Dual-Via Pair (Low-ESL)',
      single_side: 'Standard Single-Via/Pad',
      dogbone: 'Long Dog-Bone Trace'
    };
    return {
      mountEslNh: total,
      viaNh: +viaNh.toFixed(2),
      stubNh: +stubNh.toFixed(2),
      summary: (labelMap[viaStyle] || viaStyle) + ' · h=' + planeDistMil + ' mil · stub=' + stubMm + ' mm -> ' + total + ' nH'
    };
  }

  /**
   * Suggestion #1: Full-Path Complex Network Impedance (Cap Bank + VRM + PCB Plane + BGA/Die).
   */
  function computeComplexNetworkImpedance(items, freqHz, mountEslNh, rawPathOpts) {
    var f = Math.max(1, Number(freqHz) || 1e6);
    var w = 2 * Math.PI * f;
    var mountH = Math.max(0, Number(mountEslNh) || 0) * 1e-9;
    var gTotal = 0;
    var bTotal = 0;
    var list = items || [];

    for (var i = 0; i < list.length; i += 1) {
      var it = list[i];
      var qty = Number(it && it.qty) || 0;
      if (qty <= 0) continue;
      var c = Math.max(1e-15, Number(it.effCapF) || ((Number(it.effCapPf) || 100000) * 1e-12));
      var r = Math.max(0.0002, Number(it.esrOhm) || ((Number(it.esrMohm) || 20) * 1e-3));
      var baseL = it.eslH != null ? Number(it.eslH) : ((Number(it.eslNh) || 0.75) * 1e-9);
      var lTot = Math.max(1e-12, baseL + mountH);
      var x = w * lTot - 1 / (w * c);
      var denom = r * r + x * x;
      gTotal += qty * (r / denom);
      bTotal += qty * (-x / denom);
    }

    if (rawPathOpts && (rawPathOpts.includeVrm || rawPathOpts.includePlanePkg)) {
      var po = normalizePathOpts(rawPathOpts);
      if (po.includeVrm) {
        var rVrm = po.vrmR0Mohm * 1e-3;
        var xVrm = w * (po.vrmLoutNh * 1e-9);
        var dVrm = rVrm * rVrm + xVrm * xVrm;
        gTotal += rVrm / dVrm;
        bTotal += -xVrm / dVrm;
      }
      if (po.includePlanePkg) {
        if (po.planeCapNf > 0) {
          var rp = po.planeEsrMohm * 1e-3;
          var xp = w * (po.planeEslNh * 1e-9) - 1 / (w * po.planeCapNf * 1e-9);
          var dp = rp * rp + xp * xp;
          gTotal += rp / dp;
          bTotal += -xp / dp;
        }
        if (po.dieCapNf > 0) {
          var rd = po.pkgEsrMohm * 1e-3;
          var xd = w * (po.pkgEslNh * 1e-9) - 1 / (w * po.dieCapNf * 1e-9);
          var dd = rd * rd + xd * xd;
          gTotal += rd / dd;
          bTotal += -xd / dd;
        }
      }
    }

    var y2 = gTotal * gTotal + bTotal * bTotal;
    if (!isFinite(y2) || y2 <= 0) {
      return { re: 1e6, im: 0, mag: 1e6, phaseDeg: 0, yRe: 0, yIm: 0 };
    }
    var reZ = gTotal / y2;
    var imZ = -bTotal / y2;
    return {
      re: reZ,
      im: imZ,
      mag: 1 / Math.sqrt(y2),
      phaseDeg: +(Math.atan2(imZ, reZ) * 180 / Math.PI).toFixed(1),
      yRe: gTotal,
      yIm: bTotal
    };
  }

  /**
   * Computes scalar impedance magnitude |Z(f)| via exact complex parallel admittance.
   */
  function computeBankImpedanceAtFreq(items, freqHz, mountEslNh, pathOpts) {
    return computeComplexNetworkImpedance(items, freqHz, mountEslNh, pathOpts).mag;
  }

  function buildFrequencyGrid(items, mountEslNh, fMinHz, fMaxHz, plotMinHz, plotMaxHz, numLogPts) {
    var pMin = plotMinHz || 1e3;
    var pMax = plotMaxHz || 1e9;
    var n = numLogPts || 140;
    var logMin = Math.log10(pMin);
    var logMax = Math.log10(pMax);
    var raw = [];
    for (var i = 0; i <= n; i += 1) {
      raw.push(Math.pow(10, logMin + (i / n) * (logMax - logMin)));
    }
    var mountH = Math.max(0, Number(mountEslNh) || 0) * 1e-9;
    var srfs = [];
    (items || []).forEach(function (it) {
      if (!it || (Number(it.qty) || 0) <= 0) return;
      var c = Math.max(1e-15, Number(it.effCapF) || ((Number(it.effCapPf) || 100000) * 1e-12));
      var baseL = it.eslH != null ? Number(it.eslH) : ((Number(it.eslNh) || 0.75) * 1e-9);
      var srf = 1 / (2 * Math.PI * Math.sqrt((baseL + mountH) * c));
      srfs.push(srf);
      if (srf >= pMin && srf <= pMax) raw.push(srf);
    });
    srfs.sort(function (a, b) { return a - b; });
    for (var s = 0; s < srfs.length - 1; s += 1) {
      var mid = Math.sqrt(srfs[s] * srfs[s + 1]);
      if (mid >= pMin && mid <= pMax) raw.push(mid);
      [0.78, 0.9, 1.12, 1.28].forEach(function (k) {
        var fProbe = mid * k;
        if (fProbe >= pMin && fProbe <= pMax) raw.push(fProbe);
      });
    }
    if (fMinHz >= pMin && fMinHz <= pMax) raw.push(fMinHz);
    if (fMaxHz >= pMin && fMaxHz <= pMax) raw.push(fMaxHz);

    raw.sort(function (a, b) { return a - b; });
    var out = [];
    for (var j = 0; j < raw.length; j += 1) {
      if (!out.length || raw[j] > out[out.length - 1] * 1.005) {
        out.push(raw[j]);
      }
    }
    return out;
  }

  function computeBankImpedanceCurve(items, opts) {
    var o = opts || {};
    var mountEslNh = o.mountEslNh == null ? 0.5 : Number(o.mountEslNh);
    var fMinHz = Math.max(100, Number(o.fMinHz) || 20000);
    var fMaxHz = Math.max(fMinHz * 1.5, Number(o.fMaxHz) || 100e6);
    var zTargetOhm = Math.max(1e-5, Number(o.zTargetOhm) || 0.033);
    var pathOpts = o.pathOpts || null;
    var plotMinHz = Math.min(1e3, fMinHz);
    var plotMaxHz = Math.max(1e9, fMaxHz);

    var freqs = buildFrequencyGrid(items, mountEslNh, fMinHz, fMaxHz, plotMinHz, plotMaxHz, 140);
    var points = freqs.map(function (f) {
      return {
        freqHz: f,
        zOhm: computeBankImpedanceAtFreq(items, f, mountEslNh, pathOpts)
      };
    });

    var inBand = points.filter(function (p) { return p.freqHz >= fMinHz * 0.999 && p.freqHz <= fMaxHz * 1.001; });
    if (!inBand.length) inBand = points;

    var maxInBand = inBand[0];
    var minInBand = inBand[0];
    var passCount = 0;
    inBand.forEach(function (pt) {
      if (pt.zOhm > maxInBand.zOhm) maxInBand = pt;
      if (pt.zOhm < minInBand.zOhm) minInBand = pt;
      if (pt.zOhm <= zTargetOhm * 1.005) passCount += 1;
    });

    var mountH = Math.max(0, mountEslNh) * 1e-9;
    var srfs = (items || [])
      .filter(function (it) { return it && (Number(it.qty) || 0) > 0; })
      .map(function (it) {
        var c = Math.max(1e-15, Number(it.effCapF) || ((Number(it.effCapPf) || 100000) * 1e-12));
        var baseL = it.eslH != null ? Number(it.eslH) : ((Number(it.eslNh) || 0.75) * 1e-9);
        return 1 / (2 * Math.PI * Math.sqrt((baseL + mountH) * c));
      });
    var minSrf = srfs.length ? Math.min.apply(null, srfs) : fMinHz;
    var maxSrf = srfs.length ? Math.max.apply(null, srfs) : fMaxHz;

    var antiPeak = null;
    if (srfs.length >= 2) {
      for (var i = 1; i < points.length - 1; i += 1) {
        var p = points[i];
        if (p.freqHz < Math.max(minSrf, fMinHz) || p.freqHz > Math.min(maxSrf, fMaxHz)) continue;
        if (p.zOhm > points[i - 1].zOhm * 1.01 && p.zOhm > points[i + 1].zOhm * 1.01) {
          if (!antiPeak || p.zOhm > antiPeak.zOhm) {
            antiPeak = {
              freqHz: p.freqHz,
              zOhm: p.zOhm,
              ratioToTarget: +(p.zOhm / zTargetOhm).toFixed(2)
            };
          }
        }
      }
    }

    var compliant = maxInBand.zOhm <= zTargetOhm * 1.005;
    var passFractionPct = Math.round((passCount / inBand.length) * 100);
    var marginDb = +(20 * Math.log10(zTargetOhm / Math.max(1e-6, maxInBand.zOhm))).toFixed(2);

    return {
      points: points,
      zTargetOhm: zTargetOhm,
      maxInBandZOhm: maxInBand.zOhm,
      maxInBandFreqHz: maxInBand.freqHz,
      minInBandZOhm: minInBand.zOhm,
      compliant: compliant,
      passFractionPct: passFractionPct,
      marginDb: marginDb,
      antiResonancePeak: antiPeak
    };
  }

  /**
   * Suggestion #2: Unconditionally A-Stable Trapezoidal SPICE Companion Step-Load Transient Solver.
   * Integrates ΔV(t) under 0 -> deltaIA step with rise time stepRiseNs over 0..60 us.
   */
  function simulateStepLoadTransient(items, opts) {
    var o = opts || {};
    var railV = Math.max(0.1, Number(o.railV) || 3.3);
    var ripplePct = Math.max(0.1, Number(o.ripplePct) || 3);
    var deltaIA = Math.max(0.05, Number(o.deltaIA) || 3);
    var stepRiseNs = Math.max(0.5, Number(o.stepRiseNs) || 10);
    var mountEslNh = o.mountEslNh == null ? 0.5 : Math.max(0, Number(o.mountEslNh));
    var po = normalizePathOpts(o.pathOpts);

    var branches = [];
    (items || []).forEach(function (it) {
      var qty = Number(it && it.qty) || 0;
      if (qty <= 0) return;
      var unitC = Math.max(1e-15, Number(it.effCapF) || ((Number(it.effCapPf) || 100000) * 1e-12));
      var unitR = Math.max(0.0002, Number(it.esrOhm) || ((Number(it.esrMohm) || 20) * 1e-3));
      var unitL = Math.max(1e-12, (it.eslH != null ? Number(it.eslH) : ((Number(it.eslNh) || 0.75) * 1e-9)) + mountEslNh * 1e-9);
      branches.push({
        isRl: false,
        r: unitR / qty,
        l: unitL / qty,
        c: unitC * qty,
        iPrev: 0,
        vCPrev: 0
      });
    });

    if (po.includePlanePkg) {
      if (po.planeCapNf > 0) {
        branches.push({ isRl: false, r: po.planeEsrMohm * 1e-3, l: po.planeEslNh * 1e-9, c: po.planeCapNf * 1e-9, iPrev: 0, vCPrev: 0 });
      }
      if (po.dieCapNf > 0) {
        branches.push({ isRl: false, r: po.pkgEsrMohm * 1e-3, l: po.pkgEslNh * 1e-9, c: po.dieCapNf * 1e-9, iPrev: 0, vCPrev: 0 });
      }
    }

    // VRM / remote supply RL branch (always keep bounded supply path for DC stability)
    if (po.includeVrm) {
      branches.push({ isRl: true, r: po.vrmR0Mohm * 1e-3, l: po.vrmLoutNh * 1e-9, c: Infinity, iPrev: 0, vCPrev: 0 });
    } else {
      branches.push({ isRl: true, r: 0.25, l: 1500e-9, c: Infinity, iPrev: 0, vCPrev: 0 });
    }

    var riseS = stepRiseNs * 1e-9;
    var segments = [
      { dt: 1e-9, steps: 500 },   // 0 .. 500 ns
      { dt: 20e-9, steps: 225 },  // 500 ns .. 5 us
      { dt: 250e-9, steps: 220 }  // 5 us .. 60 us
    ];

    var dvPrev = 0;
    var tNow = 0;
    var maxDv = 0;
    var minDv = 0;
    var timeOfMinS = 0;
    var rawFast = [{ tUs: 0, dvMv: 0 }];
    var rawFull = [{ tUs: 0, dvMv: 0 }];

    for (var sg = 0; sg < segments.length; sg += 1) {
      var h = segments[sg].dt;
      var nSteps = segments[sg].steps;

      // Precompute segment trapezoidal factors
      for (var bi = 0; bi < branches.length; bi += 1) {
        var b = branches[bi];
        var capTerm = b.isRl ? 0 : (h / (2 * b.c));
        var lTerm = (2 * b.l) / h;
        var zEff = b.r + lTerm + capTerm;
        b.gEq = 1 / Math.max(1e-9, zEff);
        b.histCoeffI = lTerm - b.r - capTerm;
        b.capTerm = capTerm;
      }

      for (var st = 0; st < nSteps; st += 1) {
        tNow += h;
        var iLoad = tNow >= riseS ? deltaIA : deltaIA * (tNow / riseS);

        var gSum = 0;
        var iHistSum = 0;
        for (var j = 0; j < branches.length; j += 1) {
          var br = branches[j];
          var iHist = br.gEq * (dvPrev - (br.isRl ? 0 : 2 * br.vCPrev) + br.histCoeffI * br.iPrev);
          br.lastIHist = iHist;
          gSum += br.gEq;
          iHistSum += iHist;
        }

        var dv = (-iLoad - iHistSum) / Math.max(1e-9, gSum);
        for (var k = 0; k < branches.length; k += 1) {
          var bk = branches[k];
          var iNew = bk.gEq * dv + bk.lastIHist;
          if (!bk.isRl) {
            bk.vCPrev = bk.vCPrev + bk.capTerm * (iNew + bk.iPrev);
          }
          bk.iPrev = iNew;
        }
        dvPrev = dv;

        if (dv < minDv) {
          minDv = dv;
          timeOfMinS = tNow;
        }
        if (dv > maxDv) maxDv = dv;

        if (sg === 0 && (st % 4 === 0 || st === nSteps - 1)) {
          rawFast.push({ tUs: +(tNow * 1e6).toFixed(4), dvMv: +(dv * 1e3).toFixed(2) });
        }
        if (sg === 0 && (st % 20 === 0 || st === nSteps - 1)) {
          rawFull.push({ tUs: +(tNow * 1e6).toFixed(4), dvMv: +(dv * 1e3).toFixed(2) });
        } else if (sg === 1 && (st % 5 === 0 || st === nSteps - 1)) {
          rawFull.push({ tUs: +(tNow * 1e6).toFixed(4), dvMv: +(dv * 1e3).toFixed(2) });
        } else if (sg === 2 && (st % 4 === 0 || st === nSteps - 1)) {
          rawFull.push({ tUs: +(tNow * 1e6).toFixed(4), dvMv: +(dv * 1e3).toFixed(2) });
        }
      }
    }

    var maxDroopMv = +(-minDv * 1e3).toFixed(2);
    var maxOvershootMv = +(Math.max(0, maxDv) * 1e3).toFixed(2);
    var peakToPeakMv = +(maxDroopMv + maxOvershootMv).toFixed(2);
    var allowedRippleMv = +(railV * (ripplePct / 100) * 1000).toFixed(2);
    var transientPass = peakToPeakMv <= allowedRippleMv * 1.005;

    return {
      fastPoints: rawFast,
      fullPoints: rawFull,
      maxDroopMv: maxDroopMv,
      maxOvershootMv: maxOvershootMv,
      peakToPeakMv: peakToPeakMv,
      allowedRippleMv: allowedRippleMv,
      transientPass: transientPass,
      timeOfPeakUs: +(timeOfMinS * 1e6).toFixed(3),
      dampingSummary: maxOvershootMv > maxDroopMv * 0.35
        ? 'Underdamped Ringing (' + maxOvershootMv + ' mV overshoot)'
        : 'Well-Damped Step Response'
    };
  }

  /**
   * Suggestion #3: WCA Worst-Case Corner Envelope across -55C Cold, +125C EOL Aging,
   * Capacitor Tolerance, and Mounting Inductance Variance.
   */
  function computeWcaEnvelope(items, opts) {
    var o = opts || {};
    var mountEslNh = o.mountEslNh == null ? 0.5 : Math.max(0, Number(o.mountEslNh));
    var fMinHz = Math.max(100, Number(o.fMinHz) || 20000);
    var fMaxHz = Math.max(fMinHz * 1.5, Number(o.fMaxHz) || 100e6);
    var zTargetOhm = Math.max(1e-5, Number(o.zTargetOhm) || 0.033);
    var pathOpts = o.pathOpts || null;
    var baseCurve = o.baseCurve || computeBankImpedanceCurve(items, o);

    var cornerDefs = [
      { id: 'cold_bol', label: '-55 °C Cold BOL', mlccC: 0.80, taC: 0.92, c0gC: 0.96, mlccEsr: 1.25, taEsr: 3.0, mntMult: 1.15 },
      { id: 'hot_eol', label: '+125 °C EOL (15 yr)', mlccC: 0.70, taC: 0.98, c0gC: 0.96, mlccEsr: 1.15, taEsr: 0.85, mntMult: 1.25 },
      { id: 'high_q', label: 'High-Q Anti-Res (+25 °C)', mlccC: 1.10, taC: 1.10, c0gC: 1.05, mlccEsr: 0.70, taEsr: 0.75, mntMult: 0.85 },
      { id: 'hf_worst', label: 'Worst-Case HF (+25% ESL / Min C)', mlccC: 0.68, taC: 0.90, c0gC: 0.95, mlccEsr: 1.30, taEsr: 1.20, mntMult: 1.25 }
    ];

    var cornerItemsList = cornerDefs.map(function (cd) {
      var scaled = (items || []).map(function (it) {
        var isMno2 = it.specId === '55365' || it.dielectric === 'TA';
        var isPoly = it.specId === '32700' || it.dielectric === 'TP';
        var isC0g = it.dielectric === 'E1' || it.dielectric === 'BP' || it.dielectric === 'N';
        var cScale = isMno2 ? cd.taC : (isPoly ? Math.max(0.95, cd.taC) : (isC0g ? cd.c0gC : cd.mlccC));
        var rScale = isMno2 ? cd.taEsr : (isPoly ? (cd.taEsr > 2 ? 1.45 : cd.taEsr) : cd.mlccEsr);
        var baseC = Number(it.effCapF) || ((Number(it.effCapPf) || 100000) * 1e-12);
        var baseR = Number(it.esrOhm) || ((Number(it.esrMohm) || 20) * 1e-3);
        return Object.assign({}, it, {
          effCapF: baseC * cScale,
          esrOhm: baseR * rScale
        });
      });
      return { def: cd, items: scaled, mountNh: mountEslNh * cd.mntMult };
    });

    var envelopePoints = baseCurve.points.map(function (pt) {
      var zNom = pt.zOhm;
      var zMin = zNom;
      var zMax = zNom;
      for (var ci = 0; ci < cornerItemsList.length; ci += 1) {
        var zc = computeBankImpedanceAtFreq(cornerItemsList[ci].items, pt.freqHz, cornerItemsList[ci].mountNh, pathOpts);
        if (zc < zMin) zMin = zc;
        if (zc > zMax) zMax = zc;
      }
      return { freqHz: pt.freqHz, zNom: zNom, zMin: zMin, zMax: zMax };
    });

    var corners = cornerItemsList.map(function (ciObj) {
      var maxZ = 0;
      var maxF = fMinHz;
      var pass = 0;
      var inBandPts = baseCurve.points.filter(function (p) { return p.freqHz >= fMinHz * 0.999 && p.freqHz <= fMaxHz * 1.001; });
      if (!inBandPts.length) inBandPts = baseCurve.points;
      inBandPts.forEach(function (pt) {
        var z = computeBankImpedanceAtFreq(ciObj.items, pt.freqHz, ciObj.mountNh, pathOpts);
        if (z > maxZ) {
          maxZ = z;
          maxF = pt.freqHz;
        }
        if (z <= zTargetOhm * 1.005) pass += 1;
      });
      return {
        id: ciObj.def.id,
        label: ciObj.def.label,
        maxInBandZOhm: maxZ,
        maxFreqHz: maxF,
        compliant: maxZ <= zTargetOhm * 1.005,
        passFractionPct: Math.round((pass / inBandPts.length) * 100),
        marginDb: +(20 * Math.log10(zTargetOhm / Math.max(1e-6, maxZ))).toFixed(2)
      };
    });

    var worstCorner = corners.reduce(function (w, c) {
      return (!w || c.maxInBandZOhm > w.maxInBandZOhm) ? c : w;
    }, null);

    return {
      envelopePoints: envelopePoints,
      corners: corners,
      wcaWorstCorner: worstCorner,
      wcaMaxInBandZOhm: worstCorner ? worstCorner.maxInBandZOhm : baseCurve.maxInBandZOhm,
      wcaCompliant: worstCorner ? worstCorner.compliant : baseCurve.compliant,
      wcaMarginDb: worstCorner ? worstCorner.marginDb : baseCurve.marginDb
    };
  }

  function createSeededRng(seed) {
    var s = (Number(seed) >>> 0) || 20260325;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function nextGaussian(rng) {
    var u1 = Math.max(1e-7, rng());
    var u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  /**
   * Statistical Monte Carlo PDN Yield & Tolerance Simulator (seedable PRNG).
   * Samples component tolerance (±10% 3-sigma), -55..+125 C temp/EOL shift,
   * ESR variance, and PCB mounting ESL tolerance across N runs.
   */
  function computeMonteCarloPdnYield(items, opts) {
    var o = opts || {};
    var runs = Math.max(100, Math.min(2000, Math.round(Number(o.runs) || 500)));
    var seed = o.seed == null ? 20260325 : Number(o.seed);
    var mountEslNh = o.mountEslNh == null ? 0.5 : Math.max(0, Number(o.mountEslNh));
    var fMinHz = Math.max(100, Number(o.fMinHz) || 20000);
    var fMaxHz = Math.max(fMinHz * 1.5, Number(o.fMaxHz) || 100e6);
    var zTargetOhm = Math.max(1e-5, Number(o.zTargetOhm) || 0.033);
    var pathOpts = o.pathOpts || null;

    var activeItems = (items || []).filter(function (it) { return it && (Number(it.qty) || 0) > 0; });
    if (!activeItems.length) {
      return {
        runs: runs,
        passCount: 0,
        passYieldPct: 0,
        p50MaxZOhm: 0,
        p95MaxZOhm: 0,
        p99MaxZOhm: 0,
        worstMaxZOhm: 0,
        p99MarginDb: 0,
        p99Compliant: false,
        percentileCurve: [],
        histogram: []
      };
    }

    var freqs = buildFrequencyGrid(activeItems, mountEslNh, fMinHz, fMaxHz, fMinHz, fMaxHz, 44)
      .filter(function (f) { return f >= fMinHz * 0.999 && f <= fMaxHz * 1.001; });
    if (freqs.length < 8) {
      freqs = [];
      var lf0 = Math.log10(fMinHz);
      var lf1 = Math.log10(fMaxHz);
      for (var fi0 = 0; fi0 <= 24; fi0 += 1) {
        freqs.push(Math.pow(10, lf0 + (fi0 / 24) * (lf1 - lf0)));
      }
    }

    var rng = createSeededRng(seed);
    var tierMeta = activeItems.map(function (it) {
      var isMno2 = it.specId === '55365' || it.dielectric === 'TA';
      var isPoly = it.specId === '32700' || it.dielectric === 'TP';
      var isC0g = it.dielectric === 'E1' || it.dielectric === 'BP' || it.dielectric === 'N';
      return {
        qty: Number(it.qty) || 1,
        baseC: Math.max(1e-15, Number(it.effCapF) || ((Number(it.effCapPf) || 100000) * 1e-12)),
        baseR: Math.max(0.0002, Number(it.esrOhm) || ((Number(it.esrMohm) || 20) * 1e-3)),
        eslH: it.eslH != null ? Number(it.eslH) : ((Number(it.eslNh) || 0.75) * 1e-9),
        kind: isMno2 ? 'mno2' : (isPoly ? 'poly' : (isC0g ? 'c0g' : 'x7r'))
      };
    });

    var nF = freqs.length;
    var samplesByFreq = [];
    for (var fInit = 0; fInit < nF; fInit += 1) {
      samplesByFreq.push(new Array(runs));
    }
    var maxZRuns = new Array(runs);
    var passCount = 0;

    for (var ri = 0; ri < runs; ri += 1) {
      // Blend mission ambient distribution (25..105C) with cold/hot thermal extremes (-55..+125C)
      var rawT = rng() < 0.7 ? (65 + 24 * nextGaussian(rng)) : (-55 + 180 * rng());
      var tempC = Math.max(-55, Math.min(125, rawT));
      var eolFrac = 0.03 + 0.08 * rng();
      var mntMult = Math.max(0.76, Math.min(1.30, 1 + 0.055 * nextGaussian(rng)));
      var trialMountNh = mountEslNh * mntMult;

      var trialItems = new Array(tierMeta.length);
      for (var ti = 0; ti < tierMeta.length; ti += 1) {
        var tm = tierMeta[ti];
        var tolScale = Math.max(0.84, Math.min(1.16, 1 + 0.033 * nextGaussian(rng)));
        var rNoise = Math.max(0.72, Math.min(1.35, 1 + 0.085 * nextGaussian(rng)));
        var tDrift = 1.0;
        var rTempMult = 1.0;
        if (tm.kind === 'c0g') {
          tDrift = Math.max(0.95, Math.min(1.03, 1 - 0.015 * rng()));
        } else if (tm.kind === 'mno2') {
          tDrift = tempC < -10 ? (0.91 + 0.04 * (tempC + 55) / 45) : (tempC > 75 ? 1.02 : 0.99);
          rTempMult = tempC < -10 ? (1.2 + 1.45 * ((-10 - tempC) / 45)) : (tempC > 75 ? 0.88 : 1.0);
        } else if (tm.kind === 'poly') {
          tDrift = tempC < -10 ? 0.95 : 1.0;
          rTempMult = tempC < -10 ? 1.38 : 1.0;
        } else {
          var dT = Math.abs(tempC - 25);
          tDrift = Math.max(0.72, 1 - 0.14 * Math.pow(dT / 100, 1.5) - eolFrac * 0.65);
          rTempMult = tempC < -10 ? 1.24 : (tempC > 85 ? 1.12 : 1.0);
        }
        trialItems[ti] = {
          qty: tm.qty,
          effCapF: tm.baseC * tolScale * tDrift,
          esrOhm: tm.baseR * rNoise * rTempMult,
          eslH: tm.eslH
        };
      }

      var runMaxZ = 0;
      for (var fi = 0; fi < nF; fi += 1) {
        var zVal = computeBankImpedanceAtFreq(trialItems, freqs[fi], trialMountNh, pathOpts);
        samplesByFreq[fi][ri] = zVal;
        if (zVal > runMaxZ) runMaxZ = zVal;
      }
      maxZRuns[ri] = runMaxZ;
      if (runMaxZ <= zTargetOhm * 1.005) passCount += 1;
    }

    function pickQuantile(sortedArr, q) {
      if (!sortedArr.length) return 0;
      var idx = Math.max(0, Math.min(sortedArr.length - 1, Math.floor((sortedArr.length - 1) * q)));
      return sortedArr[idx];
    }

    var sortedMax = maxZRuns.slice().sort(function (a, b) { return a - b; });
    var p50MaxZ = pickQuantile(sortedMax, 0.50);
    var p95MaxZ = pickQuantile(sortedMax, 0.95);
    var p99MaxZ = pickQuantile(sortedMax, 0.99);
    var worstMaxZ = sortedMax[sortedMax.length - 1];
    var p99MarginDb = +(20 * Math.log10(zTargetOhm / Math.max(1e-6, p99MaxZ))).toFixed(2);

    var percentileCurve = freqs.map(function (freqHz, fi) {
      var arr = samplesByFreq[fi].slice().sort(function (a, b) { return a - b; });
      return {
        freqHz: freqHz,
        zP50: pickQuantile(arr, 0.50),
        zP95: pickQuantile(arr, 0.95),
        zP99: pickQuantile(arr, 0.99)
      };
    });

    // 10-bin peak |Z| histogram (mOhm)
    var minMohm = sortedMax[0] * 1000;
    var maxMohm = worstMaxZ * 1000;
    var spanMohm = Math.max(0.2, maxMohm - minMohm);
    var bins = 10;
    var stepMohm = spanMohm / bins;
    var histogram = [];
    for (var bi = 0; bi < bins; bi += 1) {
      var lo = minMohm + bi * stepMohm;
      var hi = bi === bins - 1 ? maxMohm + 1e-6 : (minMohm + (bi + 1) * stepMohm);
      histogram.push({
        loMohm: +lo.toFixed(2),
        hiMohm: +hi.toFixed(2),
        count: 0,
        exceedsTarget: (lo + stepMohm * 0.5) > (zTargetOhm * 1000)
      });
    }
    for (var rIdx = 0; rIdx < sortedMax.length; rIdx += 1) {
      var zM = sortedMax[rIdx] * 1000;
      var binIdx = Math.max(0, Math.min(bins - 1, Math.floor((zM - minMohm) / stepMohm)));
      histogram[binIdx].count += 1;
    }

    return {
      runs: runs,
      passCount: passCount,
      passYieldPct: +((passCount / runs) * 100).toFixed(1),
      p50MaxZOhm: p50MaxZ,
      p95MaxZOhm: p95MaxZ,
      p99MaxZOhm: p99MaxZ,
      worstMaxZOhm: worstMaxZ,
      p99MarginDb: p99MarginDb,
      p99Compliant: p99MaxZ <= zTargetOhm * 1.005,
      percentileCurve: percentileCurve,
      histogram: histogram
    };
  }

  /**
   * Suggestion #5: Per-Tier AC Switching Ripple Sharing, Self-Heating (deltaT), and Ta Turn-On Surge Check.
   */
  function computeRippleThermalAndSurge(items, opts) {
    var o = opts || {};
    var fSwHz = Math.max(10e3, (Number(o.fSwKhz) || 500) * 1e3);
    var iRippleArms = Math.max(0.05, Number(o.iRippleArms) || ((Number(o.deltaIA) || 3) * 0.35));
    var ambientC = Number(o.ambientC == null ? 85 : o.ambientC);
    var railV = Math.max(0.1, Number(o.railV) || 3.3);
    var mountEslNh = o.mountEslNh == null ? 0.5 : Math.max(0, Number(o.mountEslNh));
    var sourceLoopOhm = Math.max(0.005, Number(o.sourceLoopOhm == null ? 0.15 : o.sourceLoopOhm));
    var tier = o.tier || 'space_l1';
    var maxTempCeilC = tier === 'space_l1' ? 105 : (tier === 'space_l2' ? 110 : 120);

    var list = (items || []).filter(function (it) { return it && (Number(it.qty) || 0) > 0; });
    if (!list.length) {
      return { tiers: [], currentHogging: false, hoggingNote: '', taSurgeStatus: 'N/A', taSurgeNote: '', maxBodyTempC: ambientC, thermalPass: true };
    }

    var w = 2 * Math.PI * fSwHz;
    var mountH = mountEslNh * 1e-9;
    var admList = [];
    var yTotalSum = 0;

    list.forEach(function (it) {
      var qty = Number(it.qty) || 1;
      var c = Math.max(1e-15, Number(it.effCapF) || ((Number(it.effCapPf) || 100000) * 1e-12));
      var r = Math.max(0.0002, Number(it.esrOhm) || ((Number(it.esrMohm) || 20) * 1e-3));
      var l = Math.max(1e-12, (it.eslH != null ? Number(it.eslH) : ((Number(it.eslNh) || 0.75) * 1e-9)) + mountH);
      var x = w * l - 1 / (w * c);
      var yUnit = 1 / Math.hypot(r, x);
      var yTier = qty * yUnit;
      admList.push({ item: it, yTier: yTier, rUnit: r });
      yTotalSum += yTier;
    });

    var maxBodyTemp = ambientC;
    var anyThermalFail = false;
    var mlccMaxShare = 0;
    var taMaxShare = 0;
    var hasMlcc = false;
    var hasTa = false;
    var taWorstSurge = null;

    var tiers = admList.map(function (entry) {
      var it = entry.item;
      var qty = Number(it.qty) || 1;
      var shareFrac = yTotalSum > 0 ? (entry.yTier / yTotalSum) : (1 / admList.length);
      var sharePct = +(shareFrac * 100).toFixed(1);
      var tierArms = +(iRippleArms * shareFrac).toFixed(3);
      var unitArms = +(tierArms / qty).toFixed(3);
      var unitLossW = unitArms * unitArms * entry.rUnit;
      var unitLossMw = +(unitLossW * 1000).toFixed(2);
      var rThetaJa = R_THETA_JA_BY_CASE[it.caseId] || 110;
      var deltaTC = +(unitLossW * rThetaJa).toFixed(2);
      var bodyTempC = +(ambientC + deltaTC).toFixed(1);
      if (bodyTempC > maxBodyTemp) maxBodyTemp = bodyTempC;
      var thStatus = bodyTempC > maxTempCeilC ? 'FAIL' : (bodyTempC > maxTempCeilC - 10 ? 'MARGINAL' : 'PASS');
      if (thStatus === 'FAIL') anyThermalFail = true;

      var isMno2Ta = it.specId === '55365' || it.dielectric === 'TA';
      var isPolyTa = it.specId === '32700' || it.dielectric === 'TP';
      var isTa = isMno2Ta || isPolyTa;
      if (isMno2Ta) {
        hasTa = true;
        if (sharePct > taMaxShare) taMaxShare = sharePct;
        var minRs = it.minSeriesOhm || (tier === 'space_l1' ? Math.max(1.0, 0.3 * railV) : Math.max(0.5, 0.15 * railV));
        var effTaR = sourceLoopOhm + entry.rUnit / qty;
        var iSurgeA = +(railV / Math.max(0.01, effTaR)).toFixed(1);
        var surgeOk = sourceLoopOhm + entry.rUnit / qty >= minRs * 0.99;
        taWorstSurge = {
          pin: it.pin,
          iSurgeA: iSurgeA,
          minSeriesOhm: +minRs.toFixed(2),
          actualOhm: +effTaR.toFixed(2),
          ok: surgeOk
        };
      } else if (isPolyTa) {
        if (sharePct > taMaxShare) taMaxShare = sharePct;
      } else {
        hasMlcc = true;
        if (sharePct > mlccMaxShare) mlccMaxShare = sharePct;
      }

      return {
        pin: it.pin,
        caseId: it.caseId,
        qty: qty,
        role: it.role || (isTa ? 'Bulk' : 'MLCC'),
        isTa: isTa,
        sharePct: sharePct,
        tierArms: tierArms,
        unitArms: unitArms,
        unitLossMw: unitLossMw,
        deltaTC: deltaTC,
        bodyTempC: bodyTempC,
        thermalStatus: thStatus
      };
    });

    var currentHogging = hasMlcc && hasTa && mlccMaxShare >= 65 && taMaxShare < 15;
    var hoggingNote = currentHogging
      ? ('Low-ESR MLCC absorbs ' + mlccMaxShare + '% of ' + Math.round(fSwHz / 1e3) + ' kHz ripple while CWR29 Ta takes only ' + taMaxShare + '%.')
      : '';

    var taSurgeStatus = !hasTa ? 'N/A (All-MLCC)' : (taWorstSurge.ok ? 'PASS' : 'SURGE ADVISORY');
    var taSurgeNote = !hasTa
      ? 'Zero MnO2 Tantalum bulk in bank — immune to Ta turn-on surge ignition.'
      : (taWorstSurge.ok
        ? ('Ta loop R (' + taWorstSurge.actualOhm + ' Ω) meets ≥' + taWorstSurge.minSeriesOhm + ' Ω surge limit (I_pk=' + taWorstSurge.iSurgeA + 'A).')
        : ('Source loop R (' + taWorstSurge.actualOhm + ' Ω) < required ≥' + taWorstSurge.minSeriesOhm + ' Ω (peak surge ' + taWorstSurge.iSurgeA + 'A on ' + taWorstSurge.pin + '); specify Surge Opt C or add current-limiting soft-start.'));

    return {
      fSwKhz: Math.round(fSwHz / 1e3),
      iRippleArms: +iRippleArms.toFixed(2),
      ambientC: ambientC,
      maxTempCeilC: maxTempCeilC,
      tiers: tiers,
      maxBodyTempC: +maxBodyTemp.toFixed(1),
      thermalPass: !anyThermalFail,
      currentHogging: currentHogging,
      hoggingNote: hoggingNote,
      taSurgeStatus: taSurgeStatus,
      taSurgeNote: taSurgeNote
    };
  }

  function createDecouplingEngine(deps) {
    var d = deps || {};
    var CAP_SPECS = d.CAP_SPECS;
    var SPEC_ORDER = d.SPEC_ORDER;
    var CAP_CASE_COLUMNS = d.CAP_CASE_COLUMNS;
    var CAP_VALUES_PF = d.CAP_VALUES_PF;
    var getAvailableVoltagesForSpec = d.getAvailableVoltagesForSpec;
    var mapColVoltageForSpec = d.mapColVoltageForSpec;
    var getCellAvailability = d.getCellAvailability;
    var computeOperatingMetrics = d.computeOperatingMetrics;
    var estimateRelativeCostIndex = d.estimateRelativeCostIndex;
    var buildMilSpecPin = d.buildMilSpecPin;
    var formatPf = d.formatPf;
    var formatOhms = d.formatOhms;
    var PdfReport = d.PdfReport;
    var massMgMap = d.CASE_MASS_MG || {
      '0402': 1.5, '0603': 5.5, '0805': 17, '1206': 44, '1210': 105, '1812': 215, '2220': 420,
      'CWR-A': 18, 'CWR-B': 32, 'CWR-C': 48, 'CWR-D': 68, 'CWR-E': 95, 'CWR-F': 175, 'CWR-G': 260, 'CWR-H': 370, 'CWR-X': 480
    };
    var heightMmMap = d.CASE_HEIGHT_MM || {};

    var DEFAULT_TERM = { '32535': 'R', '123': 'Z', '55681': 'Z', '55365': 'H', '32700': 'H', 'S311P829': 'N' };

    function makeCandidateRecord(cfg, col, vendors, metrics, mountEslNh) {
      var mountH = Math.max(0, Number(mountEslNh) || 0) * 1e-9;
      var effCapF = Math.max(1e-15, metrics.effectiveCapPf * 1e-12);
      var esrOhm = Math.max(0.001, metrics.esrMohm * 1e-3);
      var eslH = Math.max(1e-11, metrics.eslNh * 1e-9);
      var lTotH = eslH + mountH;
      var srfHz = 1 / (2 * Math.PI * Math.sqrt(lTotH * effCapF));
      var costInfo = estimateRelativeCostIndex(cfg, col, vendors);
      var pinObj = buildMilSpecPin(cfg);
      var isLargeMlcc = cfg.specId !== '55365' && (col.id === '1210' || col.id === '1812' || col.id === '2220');
      var hasFlexTerm = cfg.termination === 'R' || cfg.termination === 'V';
      return {
        cfg: cfg,
        pin: pinObj.pin,
        specId: cfg.specId,
        specName: CAP_SPECS[cfg.specId].name,
        caseId: col.id,
        family: col.family,
        dielectric: cfg.dielectric,
        voltage: cfg.voltage,
        pf: cfg.pf,
        nomUf: +(cfg.pf / 1e6).toFixed(4),
        effCapPf: metrics.effectiveCapPf,
        effCapUf: +(metrics.effectiveCapPf / 1e6).toFixed(4),
        effCapF: effCapF,
        esrOhm: esrOhm,
        esrMohm: metrics.esrMohm,
        eslH: eslH,
        eslNh: metrics.eslNh,
        mountEslNh: mountEslNh,
        loadedSrfHz: srfHz,
        loadedSrfMhz: +(srfHz / 1e6).toFixed(2),
        deratingPct: metrics.deratingPct,
        limitPct: metrics.limitPct,
        deratingStatus: metrics.deratingStatus,
        minSeriesOhm: metrics.minSeriesOhm,
        dcBiasRetPct: metrics.dcBiasRetPct,
        volMm3: col.volMm3,
        courtyardMm2: parseCourtyardAreaMm2(col),
        unitMassMg: massMgMap[col.id] || 40,
        heightMm: metrics.heightMm || heightMmMap[col.id] || 1.7,
        flexAdvisory: isLargeMlcc && !hasFlexTerm,
        vendors: vendors.slice(),
        multiSource: vendors.length >= 2,
        costIndex: costInfo.index,
        costTier: costInfo.tier
      };
    }

    function pickHighestCvPerCase(railV, tier, opts) {
      var o = opts || {};
      var multiSourceOnly = Boolean(o.multiSourceOnly);
      var allowedSpecs = normalizeAllowedSpecs(o.allowedSpecs, o.allowTantalum);
      var allowTantalum = Boolean(allowedSpecs['55365'] || allowedSpecs['32700']);
      var mountEslNh = o.mountEslNh == null ? 0.5 : Number(o.mountEslNh);

      var mlccCols = CAP_CASE_COLUMNS.filter(function (c) { return c.family === 'mlcc'; });
      var cwrCols = CAP_CASE_COLUMNS.filter(function (c) { return c.family === 'cwr29'; });
      var orderedCols = mlccCols.concat(cwrCols);

      var bestPerCase = {};
      var allBulkTa = [];
      var allMlccPool = [];

      orderedCols.forEach(function (col) {
        var best = null;
        SPEC_ORDER.forEach(function (specId) {
          if (!allowedSpecs[specId]) return;
          var isTaSpec = specId === '55365' || specId === '32700';
          if (isTaSpec && (!allowTantalum || col.family !== 'cwr29')) return;
          if (!isTaSpec && col.family !== 'mlcc') return;
          if (specId === '55681' && !col.cdr) return;
          if (specId === '123' && !col.slash123) return;
          if (specId === 'S311P829' && !col.s311Code) return;

          var specDef = CAP_SPECS[specId];
          var volts = getAvailableVoltagesForSpec(specId, col.id);

          specDef.dielectrics.forEach(function (dObj) {
            for (var vi = 0; vi < volts.length; vi += 1) {
              var v = volts[vi];
              var colV = mapColVoltageForSpec(specId, v);
              for (var pi = CAP_VALUES_PF.length - 1; pi >= 0; pi -= 1) {
                var pf = CAP_VALUES_PF[pi];
                var av = getCellAvailability(col.id, colV, pf, {
                  specs: (function () { var s = {}; s[specId] = true; return s; })(),
                  vendors: { kemet: true, avx: true, vishay: true, presidio: true },
                  dielectric: 'all'
                }).filter(function (x) { return x.dielectric === dObj.code; });
                if (!av.length) continue;
                var vendors = av[0].vendors;
                if (multiSourceOnly && vendors.length < 2) continue;

                var cfg = {
                  specId: specId,
                  caseId: col.id,
                  dielectric: dObj.code,
                  voltage: v,
                  pf: pf,
                  tolerance: 'K',
                  termination: DEFAULT_TERM[specId] || 'R',
                  level: specId === '32535' ? 'T' : (specId === 'S311P829' ? '1' : (specId === '55365' ? (tier === 'space_l1' ? 'T' : 'C') : (specId === '32700' ? (tier === 'space_l1' ? 'T' : 'M') : 'S'))),
                  cwrStyle: 'CWR29',
                  surge: tier === 'space_l1' ? 'C' : 'B'
                };
                var m = computeOperatingMetrics(cfg, { appliedV: railV, tempC: 85, tier: tier });
                if (m.deratingStatus === 'FAIL') continue;

                var cand = makeCandidateRecord(cfg, col, vendors, m, mountEslNh);
                if (col.family === 'mlcc') allMlccPool.push(cand);
                if (col.family === 'cwr29' && pf >= 10e6) allBulkTa.push(cand);

                if (!best || cand.effCapPf > best.effCapPf * 1.02) {
                  best = cand;
                } else if (Math.abs(cand.effCapPf - best.effCapPf) <= best.effCapPf * 0.02) {
                  var bestPass = best.deratingStatus === 'PASS' ? 1 : 0;
                  var candPass = cand.deratingStatus === 'PASS' ? 1 : 0;
                  if (candPass > bestPass || (candPass === bestPass && (cand.vendors.length > best.vendors.length || cand.costIndex < best.costIndex))) {
                    best = cand;
                  }
                }
                if (m.dcBiasRetPct >= 75) break;
              }
            }
          });
        });
        if (best) bestPerCase[col.id] = best;
      });

      var ascendingMlcc = [];
      mlccCols.forEach(function (col) {
        if (bestPerCase[col.id]) ascendingMlcc.push(bestPerCase[col.id]);
      });

      var ascendingTa = [];
      cwrCols.forEach(function (col) {
        if (bestPerCase[col.id]) ascendingTa.push(bestPerCase[col.id]);
      });

      allBulkTa.sort(function (a, b) {
        var aPref = (a.pf === 220e6 || a.pf === 100e6 || a.pf === 47e6 || a.pf === 22e6) ? 1 : 0;
        var bPref = (b.pf === 220e6 || b.pf === 100e6 || b.pf === 47e6 || b.pf === 22e6) ? 1 : 0;
        if (b.pf !== a.pf) return b.pf - a.pf;
        if (bPref !== aPref) return bPref - aPref;
        if (a.deratingStatus !== b.deratingStatus) return a.deratingStatus === 'PASS' ? -1 : 1;
        if (a.courtyardMm2 !== b.courtyardMm2) return a.courtyardMm2 - b.courtyardMm2;
        return b.vendors.length - a.vendors.length;
      });

      var standardBulks = [];
      var seenBulkKey = {};
      allBulkTa.forEach(function (b) {
        var bKey = b.specId + '_' + b.pf;
        if (!seenBulkKey[bKey]) {
          seenBulkKey[bKey] = true;
          standardBulks.push(b);
        }
      });

      return {
        bestPerCase: bestPerCase,
        ascendingMlcc: ascendingMlcc,
        ascendingTa: ascendingTa,
        standardBulks: standardBulks,
        allMlccPool: allMlccPool
      };
    }

    function selectStaggeredMlccLadder(ascendingMlcc) {
      if (!ascendingMlcc.length) return [];
      var kept = [];
      ascendingMlcc.forEach(function (cand, idx) {
        if (idx === 0 || idx === ascendingMlcc.length - 1) {
          kept.push(cand);
          return;
        }
        var prev = kept[kept.length - 1];
        var srfRatio = prev.loadedSrfHz / Math.max(1, cand.loadedSrfHz);
        var capRatio = cand.effCapPf / Math.max(1, prev.effCapPf);
        if (srfRatio >= 1.55 || capRatio >= 2.1) {
          kept.push(cand);
        }
      });
      return kept;
    }

    function optimizeBankCounts(pool, spec, opts) {
      var items = (pool || []).filter(Boolean).map(function (c) {
        return Object.assign({}, c, { qty: 1 });
      });
      if (!items.length) return [];

      var o = opts || {};
      var fMinHz = spec.fMinHz;
      var fMaxHz = spec.fMaxHz;
      var mountEslNh = spec.mountEslNh;
      var pathOpts = spec.pathOpts || null;
      var zTarget = spec.zTargetOhm;
      var maxPerTier = o.maxPerTier || 22;
      var maxTotalCaps = o.maxTotalCaps || 48;
      var penaltyFn = o.penaltyFn || function (cand) {
        return Math.max(1, cand.courtyardMm2 * 0.5 + 3.5);
      };

      var evalFreqs = buildFrequencyGrid(items, mountEslNh, fMinHz, fMaxHz, fMinHz, fMaxHz, 72)
        .filter(function (f) { return f >= fMinHz * 0.999 && f <= fMaxHz * 1.001; });
      if (!evalFreqs.length) evalFreqs = [fMinHz, Math.sqrt(fMinHz * fMaxHz), fMaxHz];

      function evalBank(bank) {
        var zs = [];
        var maxRatio = 0;
        var worstIdx = 0;
        var excessSum = 0;
        for (var i = 0; i < evalFreqs.length; i += 1) {
          var z = computeBankImpedanceAtFreq(bank, evalFreqs[i], mountEslNh, pathOpts);
          var ratio = z / zTarget;
          zs.push(ratio);
          if (ratio > maxRatio) {
            maxRatio = ratio;
            worstIdx = i;
          }
          if (ratio > 1) excessSum += (ratio - 1);
        }
        return { ratios: zs, maxRatio: maxRatio, worstIdx: worstIdx, excessSum: excessSum };
      }

      function totalQty(bank) {
        var s = 0;
        for (var i = 0; i < bank.length; i += 1) s += bank[i].qty;
        return s;
      }

      var safetyGoal = 0.97;
      for (var iter = 0; iter < maxTotalCaps; iter += 1) {
        if (totalQty(items) >= maxTotalCaps) break;
        var cur = evalBank(items);
        if (cur.maxRatio <= safetyGoal) break;

        var bestTierIdx = -1;
        var bestScore = 0;
        var bestNewWorst = cur.maxRatio;

        for (var ti = 0; ti < items.length; ti += 1) {
          if (items[ti].qty >= maxPerTier) continue;
          items[ti].qty += 1;
          var trial = evalBank(items);
          items[ti].qty -= 1;

          var worstGain = Math.max(0, cur.maxRatio - trial.maxRatio);
          var excessGain = Math.max(0, cur.excessSum - trial.excessSum);
          var objGain = worstGain * 0.7 + (excessGain / Math.max(1, evalFreqs.length)) * 0.3;
          var effGain = objGain > 1e-6 ? objGain : Math.max(0, cur.ratios[cur.worstIdx] - trial.ratios[cur.worstIdx]) * 0.25;
          var score = effGain / Math.max(0.5, penaltyFn(items[ti]));
          if (score > bestScore) {
            bestScore = score;
            bestTierIdx = ti;
            bestNewWorst = trial.maxRatio;
          }
        }

        if (bestTierIdx === -1) break;
        if (cur.maxRatio - bestNewWorst < 0.002 && cur.excessSum < 0.005) break;
        items[bestTierIdx].qty += 1;
      }

      var finalEval = evalBank(items);
      var targetCeil = finalEval.maxRatio <= 1.0 ? 0.995 : finalEval.maxRatio * 1.005;
      for (var pass = 0; pass < 2; pass += 1) {
        for (var pi = items.length - 1; pi >= 0; pi -= 1) {
          while (items[pi].qty > 1) {
            items[pi].qty -= 1;
            var prEval = evalBank(items);
            if (prEval.maxRatio > targetCeil) {
              items[pi].qty += 1;
              break;
            }
          }
          var activeCount = items.filter(function (x) { return x.qty > 0; }).length;
          if (items[pi].qty === 1 && activeCount >= 3) {
            items[pi].qty = 0;
            var dropEval = evalBank(items);
            if (dropEval.maxRatio > targetCeil) {
              items[pi].qty = 1;
            }
          }
        }
      }

      return items.filter(function (x) { return x.qty > 0; }).map(function (it) {
        var role = it.family === 'cwr29' || it.pf >= 10e6
          ? 'Bulk'
          : (it.loadedSrfHz >= 10e6 ? 'HF Decouple' : 'Mid-Band');
        return Object.assign({}, it, { role: role });
      });
    }

    function scoreStrategies(strategies, spec, rawWeights) {
      var nw = normalizePdnWeights(rawWeights);
      var weightsPct = {};
      PDN_FACTORS.forEach(function (f) { weightsPct[f.id] = Math.round(nw[f.id] * 100); });

      var areas = strategies.map(function (s) { return Math.max(0.25, s.totalAreaMm2); });
      var minArea = Math.min.apply(null, areas);
      var maxArea = Math.max.apply(null, areas);

      var effCounts = strategies.map(function (s) { return s.totalQty * 0.65 + s.uniquePins * 2.5; });
      var minCnt = Math.min.apply(null, effCounts);
      var maxCnt = Math.max.apply(null, effCounts);

      var nreCosts = strategies.map(function (s) { return s.totalCostIndex + s.uniquePins * 1.4; });
      var minCost = Math.min.apply(null, nreCosts);
      var maxCost = Math.max.apply(null, nreCosts);

      strategies.forEach(function (s, idx) {
        var cv = s.curve;
        var sComp;
        if (cv.compliant) {
          var dbBonus = Math.max(0, Math.min(12, cv.marginDb * 2.2));
          var peakPenalty = (cv.antiResonancePeak && cv.antiResonancePeak.ratioToTarget > 0.92) ? 4 : 0;
          sComp = Math.min(100, Math.round(88 + dbBonus - peakPenalty));
        } else {
          var ratioRatio = Math.min(1, spec.zTargetOhm / Math.max(1e-6, cv.maxInBandZOhm));
          sComp = Math.max(8, Math.round(cv.passFractionPct * 0.55 + ratioRatio * 35));
        }

        var relArea = maxArea > minArea ? ((areas[idx] - minArea) / (maxArea - minArea)) : 0;
        var absAreaRef = Math.max(0, Math.min(1, Math.log10(Math.max(1, areas[idx])) / Math.log10(600)));
        var sArea = Math.max(10, Math.min(100, Math.round(100 - (52 * relArea + 28 * absAreaRef))));

        var relCnt = maxCnt > minCnt ? ((effCounts[idx] - minCnt) / (maxCnt - minCnt)) : 0;
        var absCntPen = Math.min(35, s.totalQty * 0.8 + s.uniquePins * 2.2);
        var sCount = Math.max(10, Math.min(100, Math.round(100 - (48 * relCnt + absCntPen))));

        var avgHeadroom = 0;
        if (s.bom.length) {
          var sumH = 0;
          s.bom.forEach(function (b) {
            var h = Math.max(0, Math.min(1, (b.limitPct - b.deratingPct) / Math.max(1, b.limitPct)));
            sumH += (b.deratingStatus === 'PASS' ? (62 + 34 * h) : (32 + 20 * h)) * b.qty;
          });
          avgHeadroom = sumH / Math.max(1, s.totalQty);
        } else {
          avgHeadroom = 50;
        }
        var taNotePenalty = s.hasTantalum ? 5 : 0;
        var jointPenalty = Math.max(0, (s.totalQty - 12) * 0.35);
        var sDer = Math.max(12, Math.min(100, Math.round(avgHeadroom - taNotePenalty - jointPenalty)));

        var relCost = maxCost > minCost ? ((nreCosts[idx] - minCost) / (maxCost - minCost)) : 0;
        var absCostPen = Math.min(35, Math.log10(Math.max(1, nreCosts[idx])) * 16);
        var sCost = Math.max(10, Math.min(100, Math.round(100 - (50 * relCost + absCostPen))));

        var scores = { compliance: sComp, area: sArea, partCount: sCount, derating: sDer, cost: sCost };
        var contrib = {};
        var total = 0;
        PDN_FACTORS.forEach(function (f) {
          var c = +(nw[f.id] * scores[f.id]).toFixed(1);
          contrib[f.id] = c;
          total += nw[f.id] * scores[f.id];
        });

        s.trade = {
          scores: scores,
          contrib: contrib,
          weightsPct: weightsPct,
          totalScore: Math.max(0, Math.min(100, Math.round(total)))
        };
      });

      strategies.sort(function (a, b) {
        if (b.trade.totalScore !== a.trade.totalScore) return b.trade.totalScore - a.trade.totalScore;
        if (Boolean(a.curve.compliant) !== Boolean(b.curve.compliant)) return a.curve.compliant ? -1 : 1;
        return a.totalAreaMm2 - b.totalAreaMm2;
      });
      strategies.forEach(function (s, i) { s.rank = i + 1; });
      return strategies;
    }

    function summarizeStrategyMetrics(id, name, subtitle, poolNote, bom, spec, extraOpts) {
      var eo = extraOpts || {};
      var curve = computeBankImpedanceCurve(bom, {
        mountEslNh: spec.mountEslNh,
        fMinHz: spec.fMinHz,
        fMaxHz: spec.fMaxHz,
        zTargetOhm: spec.zTargetOhm,
        pathOpts: spec.pathOpts
      });
      var totalQty = 0;
      var totalArea = 0;
      var totalVol = 0;
      var totalCost = 0;
      var totalEffUf = 0;
      var totalMassMg = 0;
      var maxHeightMm = 0;
      var hasTantalum = false;
      var hasRigidLargeMlcc = false;
      var bulkValues = [];

      bom.forEach(function (it) {
        totalQty += it.qty;
        totalArea += it.courtyardMm2 * it.qty;
        totalVol += it.volMm3 * it.qty;
        totalCost += it.costIndex * it.qty;
        totalEffUf += it.effCapUf * it.qty;
        totalMassMg += (it.unitMassMg || 40) * it.qty;
        if ((it.heightMm || 0) > maxHeightMm) maxHeightMm = it.heightMm || 0;
        if (it.specId === '55365') hasTantalum = true;
        if (it.flexAdvisory) hasRigidLargeMlcc = true;
        if (it.role === 'Bulk' && bulkValues.indexOf(formatPf(it.pf)) === -1) {
          bulkValues.push(formatPf(it.pf));
        }
      });

      var wca = eo.skipExtras ? null : computeWcaEnvelope(bom, {
        mountEslNh: spec.mountEslNh,
        fMinHz: spec.fMinHz,
        fMaxHz: spec.fMaxHz,
        zTargetOhm: spec.zTargetOhm,
        pathOpts: spec.pathOpts,
        baseCurve: curve
      });

      var transient = eo.skipExtras ? null : simulateStepLoadTransient(bom, {
        railV: spec.railV,
        ripplePct: spec.ripplePct,
        deltaIA: spec.deltaIA,
        stepRiseNs: spec.stepRiseNs,
        mountEslNh: spec.mountEslNh,
        pathOpts: spec.pathOpts
      });

      var rippleAudit = eo.skipExtras ? null : computeRippleThermalAndSurge(bom, {
        fSwKhz: spec.fSwKhz,
        iRippleArms: spec.iRippleArms,
        deltaIA: spec.deltaIA,
        ambientC: spec.ambientC,
        railV: spec.railV,
        mountEslNh: spec.mountEslNh,
        sourceLoopOhm: spec.sourceLoopOhm,
        tier: spec.tier
      });

      return {
        id: id,
        name: name,
        subtitle: subtitle,
        color: STRATEGY_COLORS[id] || '#3b82f6',
        poolNote: poolNote,
        bom: bom,
        curve: curve,
        wca: wca,
        transient: transient,
        rippleAudit: rippleAudit,
        totalQty: totalQty,
        uniquePins: bom.length,
        totalAreaMm2: +totalArea.toFixed(1),
        totalVolMm3: +totalVol.toFixed(1),
        totalCostIndex: +totalCost.toFixed(2),
        totalEffUf: +totalEffUf.toFixed(2),
        totalMassG: +(totalMassMg / 1000).toFixed(2),
        maxHeightMm: +maxHeightMm.toFixed(2),
        hasTantalum: hasTantalum,
        hasRigidLargeMlcc: hasRigidLargeMlcc,
        bulkValues: bulkValues
      };
    }

    /**
     * Suggestion #4b: Re-evaluates a manually tweaked BOM (via +/- qty or bulk override)
     * without rerunning optimizer synthesis.
     */
    function evaluateCustomBom(baseStrategy, tweakedBom, spec) {
      var cleanBom = (tweakedBom || []).filter(function (b) { return b && b.qty > 0; });
      var out = summarizeStrategyMetrics(
        baseStrategy ? baseStrategy.id : 'custom',
        baseStrategy ? (baseStrategy.name + ' (What-If Tweaked)') : 'Custom PDN BOM',
        'Manual Quantity / Bulk Override',
        baseStrategy ? baseStrategy.poolNote : 'User-adjusted PDN bank quantities.',
        cleanBom,
        spec,
        { skipExtras: false }
      );
      out.rank = baseStrategy ? baseStrategy.rank : 1;
      out.trade = baseStrategy ? baseStrategy.trade : null;
      out.isTweaked = true;
      return out;
    }

    function synthesizeDecouplingSolutions(req) {
      var r = req || {};
      var railV = Math.max(0.5, Number(r.railV) || 3.3);
      var ripplePct = Math.max(0.1, Number(r.ripplePct) || 3);
      var deltaIA = Math.max(0.05, Number(r.deltaIA) || 3);
      var fMinKhz = Math.max(0.5, Number(r.fMinKhz) || 20);
      var fMaxMhz = Math.max(Math.max(0.5, fMinKhz / 1000 * 2), Number(r.fMaxMhz) || 100);
      var fMinHz = fMinKhz * 1e3;
      var fMaxHz = fMaxMhz * 1e6;
      var mountEslNh = r.mountEslNh == null ? 0.5 : Math.max(0, Number(r.mountEslNh));
      var tier = r.tier || 'space_l1';
      var allowedSpecs = normalizeAllowedSpecs(r.allowedSpecs, r.allowTantalum);
      var allowTantalum = Boolean(allowedSpecs['55365'] || allowedSpecs['32700']);
      var multiSourceOnly = Boolean(r.multiSourceOnly);
      var zTargetOhm = computeTargetImpedanceOhm(railV, ripplePct, deltaIA);
      var pathOpts = normalizePathOpts(r.pathOpts);

      var spec = {
        railV: railV,
        ripplePct: ripplePct,
        deltaIA: deltaIA,
        fMinKhz: fMinKhz,
        fMaxMhz: fMaxMhz,
        fMinHz: fMinHz,
        fMaxHz: fMaxHz,
        mountEslNh: mountEslNh,
        tier: tier,
        allowedSpecs: allowedSpecs,
        allowTantalum: allowTantalum,
        multiSourceOnly: multiSourceOnly,
        zTargetOhm: zTargetOhm,
        pathOpts: pathOpts,
        stepRiseNs: Math.max(0.5, Number(r.stepRiseNs) || 10),
        fSwKhz: Math.max(10, Number(r.fSwKhz) || 500),
        iRippleArms: Math.max(0.05, Number(r.iRippleArms) || +(deltaIA * 0.35).toFixed(2)),
        ambientC: r.ambientC == null ? 85 : Number(r.ambientC),
        sourceLoopOhm: Math.max(0.005, Number(r.sourceLoopOhm == null ? 0.15 : r.sourceLoopOhm))
      };

      var picked = pickHighestCvPerCase(railV, tier, {
        multiSourceOnly: multiSourceOnly,
        allowedSpecs: allowedSpecs,
        allowTantalum: allowTantalum,
        mountEslNh: mountEslNh
      });

      var mlccLadder = selectStaggeredMlccLadder(picked.ascendingMlcc);
      var specAsc = buildStrategyPoolAndOpts('ascending_bulk', picked, mlccLadder, spec);
      var specCer = buildStrategyPoolAndOpts('all_ceramic', picked, mlccLadder, spec);
      var specMin = buildStrategyPoolAndOpts('min_bom', picked, mlccLadder, spec);
      var specArea = buildStrategyPoolAndOpts('min_area', picked, mlccLadder, spec);
      var specBigV = buildStrategyPoolAndOpts('big_v_array', picked, mlccLadder, spec);

      var bomAsc = optimizeBankCounts(specAsc.pool, spec, specAsc.opt);
      var bomCer = optimizeBankCounts(specCer.pool, spec, specCer.opt);
      var bomMin = optimizeBankCounts(specMin.pool, spec, specMin.opt);
      var bomArea = optimizeBankCounts(specArea.pool, spec, specArea.opt);
      var bomBigV = optimizeBankCounts(specBigV.pool, spec, specBigV.opt);

      var skipExtras = Boolean(r._skipExtras);
      var strategies = [
        summarizeStrategyMetrics('ascending_bulk', 'Ascending Max-C/V + Single Bulk', 'Baseline Strategy (Staggered Cases + 1 Bulk)', specAsc.note, bomAsc, spec, { skipExtras: skipExtras }),
        summarizeStrategyMetrics('all_ceramic', 'All-Ceramic MLCC Only', 'Zero Solid Tantalum / Lowest ESR-ESL', specCer.note, bomCer, spec, { skipExtras: skipExtras }),
        summarizeStrategyMetrics('min_bom', 'Min Unique BOM Lines', 'Consolidated 2–3 Standard MIL PINs', specMin.note, bomMin, spec, { skipExtras: skipExtras }),
        summarizeStrategyMetrics('min_area', 'Compact Board Real Estate', 'Smallest PCB Courtyard Footprint (0402–1206)', specArea.note, bomArea, spec, { skipExtras: skipExtras }),
        summarizeStrategyMetrics('big_v_array', 'Same-Value Low-ESL ("Big-V")', 'Single MLCC Workhorse + Damped Bulk (Low Ringing)', specBigV.note, bomBigV, spec, { skipExtras: skipExtras })
      ];

      scoreStrategies(strategies, spec, r.weights);

      var smallestEslNh = 0.4 + mountEslNh;
      var maxSingleFcMhz = +(zTargetOhm / (2 * Math.PI * smallestEslNh * 1e-9) / 1e6).toFixed(1);
      var hfInductiveFloorNote = null;
      if (!pathOpts.includePlanePkg && maxSingleFcMhz * 1e6 * 12 < fMaxHz) {
        hfInductiveFloorNote = 'At Z_target = ' + formatOhms(zTargetOhm) + ' with ' + mountEslNh + ' nH mount ESL (' + smallestEslNh.toFixed(2) + ' nH/part), discrete MLCCs face an inductive wall above ' + (maxSingleFcMhz * 12).toFixed(0) + ' MHz — enable PCB Plane + BGA/Die capacitance or lower via ESL.';
      }

      var bestCase = picked.bestPerCase;
      var availableBulks = picked.standardBulks.slice();
      if (bestCase['2220'] && !availableBulks.some(function (b) { return b.pin === bestCase['2220'].pin; })) {
        availableBulks.push(bestCase['2220']);
      }

      return {
        spec: spec,
        zTargetOhm: zTargetOhm,
        weights: normalizePdnWeights(r.weights),
        strategies: strategies,
        winner: strategies[0],
        hfInductiveFloorNote: hfInductiveFloorNote,
        availableBulkCount: picked.standardBulks.length,
        availableBulks: availableBulks
      };
    }

    function normalizeSpecRequest(req) {
      var r = req || {};
      var railV = Math.max(0.5, Number(r.railV) || 3.3);
      var ripplePct = Math.max(0.1, Number(r.ripplePct) || 3);
      var deltaIA = Math.max(0.05, Number(r.deltaIA) || 3);
      var fMinKhz = Math.max(0.5, Number(r.fMinKhz) || 20);
      var fMaxMhz = Math.max(Math.max(0.5, fMinKhz / 1000 * 2), Number(r.fMaxMhz) || 100);
      var fMinHz = fMinKhz * 1e3;
      var fMaxHz = fMaxMhz * 1e6;
      var mountEslNh = r.mountEslNh == null ? 0.5 : Math.max(0, Number(r.mountEslNh));
      var tier = r.tier || 'space_l1';
      var allowedSpecs = normalizeAllowedSpecs(r.allowedSpecs, r.allowTantalum);
      var allowTantalum = Boolean(allowedSpecs['55365'] || allowedSpecs['32700']);
      var multiSourceOnly = Boolean(r.multiSourceOnly);
      var zTargetOhm = computeTargetImpedanceOhm(railV, ripplePct, deltaIA);
      var pathOpts = normalizePathOpts(r.pathOpts);
      return {
        railV: railV,
        ripplePct: ripplePct,
        deltaIA: deltaIA,
        fMinKhz: fMinKhz,
        fMaxMhz: fMaxMhz,
        fMinHz: fMinHz,
        fMaxHz: fMaxHz,
        mountEslNh: mountEslNh,
        tier: tier,
        allowedSpecs: allowedSpecs,
        allowTantalum: allowTantalum,
        multiSourceOnly: multiSourceOnly,
        zTargetOhm: zTargetOhm,
        pathOpts: pathOpts,
        stepRiseNs: Math.max(0.5, Number(r.stepRiseNs) || 10),
        fSwKhz: Math.max(10, Number(r.fSwKhz) || 500),
        iRippleArms: Math.max(0.05, Number(r.iRippleArms) || +(deltaIA * 0.35).toFixed(2)),
        ambientC: r.ambientC == null ? 85 : Number(r.ambientC),
        sourceLoopOhm: Math.max(0.005, Number(r.sourceLoopOhm == null ? 0.15 : r.sourceLoopOhm))
      };
    }

    function buildStrategyPoolAndOpts(strategyId, picked, mlccLadder, spec, bulkOverride) {
      var bestCase = picked.bestPerCase;
      var taBulk1 = (spec.allowTantalum && picked.standardBulks.length) ? picked.standardBulks[0] : null;
      var taBulk2 = (spec.allowTantalum && picked.standardBulks.length > 1) ? picked.standardBulks[1] : null;
      var hasExplicitOverride = bulkOverride !== undefined;
      var customBulk = hasExplicitOverride ? bulkOverride : taBulk1;

      if (strategyId === 'all_ceramic') {
        var poolCer = (hasExplicitOverride && bulkOverride === null)
          ? mlccLadder.slice()
          : (picked.ascendingMlcc.length ? mlccLadder.slice() : []);
        if (customBulk && customBulk.specId !== '55365' && customBulk.specId !== '32700' && !poolCer.some(function (x) { return x.pin === customBulk.pin; })) {
          poolCer.push(customBulk);
        }
        return {
          pool: poolCer,
          note: 'All-MLCC ascending C/V stack (' + poolCer.map(function (c) { return c.caseId; }).join(' -> ') + ') eliminating MnO2 Ta surge ignition & series R_s constraints.',
          opt: { maxPerTier: 24, maxTotalCaps: 52, penaltyFn: function (c) { return c.courtyardMm2 * 0.4 + 2.8; } }
        };
      }
      if (strategyId === 'min_bom') {
        var hfMin = bestCase['0402'] || bestCase['0603'] || picked.ascendingMlcc[0];
        var midMin = bestCase['0805'] || bestCase['1206'] || picked.ascendingMlcc[Math.min(1, picked.ascendingMlcc.length - 1)];
        var bulkMin = hasExplicitOverride ? customBulk : (taBulk1 || bestCase['2220'] || bestCase['1812'] || picked.ascendingMlcc[picked.ascendingMlcc.length - 1]);
        var poolMinBom = [];
        [hfMin, midMin, bulkMin].forEach(function (c) {
          if (c && !poolMinBom.some(function (x) { return x.pin === c.pin; })) poolMinBom.push(c);
        });
        return {
          pool: poolMinBom,
          note: 'Consolidates BOM to ' + poolMinBom.length + ' standardized PINs (' + poolMinBom.map(function (c) { return c.caseId + ' ' + formatPf(c.pf); }).join(' + ') + ') to cut lot-screening NRE and feeder slots.',
          opt: { maxPerTier: 24, maxTotalCaps: 50, penaltyFn: function (c) { return c.courtyardMm2 * 0.35 + 4.0 + c.costIndex; } }
        };
      }
      if (strategyId === 'min_area') {
        var compactMlcc = picked.ascendingMlcc.filter(function (c) {
          return c.caseId === '0402' || c.caseId === '0603' || c.caseId === '0805' || c.caseId === '1206';
        });
        if (!compactMlcc.length) compactMlcc = mlccLadder.slice(0, 3);
        var compactBulk = hasExplicitOverride ? customBulk : (taBulk1 && taBulk1.courtyardMm2 <= 38
          ? taBulk1
          : (picked.standardBulks.filter(function (b) { return b.courtyardMm2 <= 28; })[0] || taBulk1 || bestCase['1210'] || bestCase['1812']));
        var poolArea = selectStaggeredMlccLadder(compactMlcc);
        if (compactBulk && !poolArea.some(function (x) { return x.pin === compactBulk.pin; })) {
          poolArea.push(compactBulk);
        }
        return {
          pool: poolArea,
          note: 'Restricts ceramic footprints to 0402–1206' + (compactBulk ? (' + compact ' + compactBulk.caseId + ' (' + formatPf(compactBulk.pf) + ') bulk') : '') + ' and weights optimizer strictly for minimum mm² courtyard.',
          opt: { maxPerTier: 24, maxTotalCaps: 48, penaltyFn: function (c) { return Math.pow(Math.max(1, c.courtyardMm2), 1.35) + 1.5; } }
        };
      }
      if (strategyId === 'big_v_array') {
        var bigVWorkhorse = bestCase['0603'] || bestCase['0805'] || bestCase['0402'] || picked.ascendingMlcc[0];
        var bigVBulk = hasExplicitOverride ? customBulk : (taBulk1 || bestCase['2220'] || bestCase['1812']);
        var poolBigV = [];
        if (bigVWorkhorse) poolBigV.push(bigVWorkhorse);
        if (bigVBulk && !poolBigV.some(function (x) { return x.pin === bigVBulk.pin; })) poolBigV.push(bigVBulk);
        return {
          pool: poolBigV,
          note: 'Uses parallel array of 1 compact MLCC value (' + (bigVWorkhorse ? (bigVWorkhorse.caseId + ' ' + formatPf(bigVWorkhorse.pf)) : 'MLCC') + ') to eliminate MLCC-to-MLCC inter-decade anti-resonance' + (bigVBulk && bigVBulk.specId === '55365' ? (' + 1 damped CWR29 bulk (' + formatPf(bigVBulk.pf) + ').') : '.'),
          opt: { maxPerTier: 24, maxTotalCaps: 52, penaltyFn: function (c) { return c.courtyardMm2 * 0.4 + 3.2; } }
        };
      }
      // Default: ascending_bulk
      var poolAsc = mlccLadder.slice();
      var chosenBulk = hasExplicitOverride ? customBulk : (taBulk1 || taBulk2);
      if (chosenBulk && !poolAsc.some(function (x) { return x.pin === chosenBulk.pin; })) {
        poolAsc.push(chosenBulk);
      }
      return {
        pool: poolAsc,
        note: 'Max-C/V QPL MLCC ascending across staggered cases (' + mlccLadder.map(function (c) { return c.caseId; }).join(' -> ') + ')' +
          (chosenBulk ? (' + 1 standardized ' + (chosenBulk.specId === '55365' ? 'CWR29' : chosenBulk.caseId) + ' bulk (' + formatPf(chosenBulk.pf) + ') for low-frequency hold-up & damping.') : (' + 2220 MLCC bulk (no CWR29 qualified at ' + spec.railV + 'V ' + spec.tier.toUpperCase() + ').')),
        opt: { maxPerTier: 22, maxTotalCaps: 48, penaltyFn: function (c) { return c.courtyardMm2 * 0.45 + 3.0 + c.costIndex * 0.8; } }
      };
    }

    function clonePoolForMountEsl(pool, eslNh) {
      var mountH = Math.max(0, Number(eslNh) || 0) * 1e-9;
      return (pool || []).map(function (c) {
        var srfHz = 1 / (2 * Math.PI * Math.sqrt((c.eslH + mountH) * c.effCapF));
        return Object.assign({}, c, {
          mountEslNh: eslNh,
          loadedSrfHz: srfHz,
          loadedSrfMhz: +(srfHz / 1e6).toFixed(2)
        });
      });
    }

    /**
     * Sweeps mount ESL or bulk capacitor variant and computes the multi-objective Pareto frontier.
     */
    function computePdnSensitivitySweep(req, sweepOpts) {
      var spec = normalizeSpecRequest(req);
      var so = sweepOpts || {};
      var mode = so.mode === 'bulk_cap' ? 'bulk_cap' : 'mount_esl';
      var strategyId = String(so.strategyId || 'ascending_bulk');
      var picked = pickHighestCvPerCase(spec.railV, spec.tier, {
        multiSourceOnly: spec.multiSourceOnly,
        allowedSpecs: spec.allowedSpecs,
        allowTantalum: spec.allowTantalum,
        mountEslNh: spec.mountEslNh
      });
      var mlccLadder = selectStaggeredMlccLadder(picked.ascendingMlcc);
      var points = [];

      if (mode === 'mount_esl') {
        var baseCfg = buildStrategyPoolAndOpts(strategyId, picked, mlccLadder, spec);
        var eslGrid = Array.isArray(so.eslValues) && so.eslValues.length ? so.eslValues : DEFAULT_ESL_SWEEP_NH;
        eslGrid.forEach(function (entry, idx) {
          var eslVal = typeof entry === 'number' ? entry : Number(entry.eslNh);
          var lbl = typeof entry === 'object' && entry.label ? entry.label : (eslVal.toFixed(2) + ' nH');
          var pointSpec = Object.assign({}, spec, { mountEslNh: eslVal });
          var ptPool = clonePoolForMountEsl(baseCfg.pool, eslVal);
          var bom = optimizeBankCounts(ptPool, pointSpec, baseCfg.opt);
          var sum = summarizeStrategyMetrics(strategyId, strategyId, '', '', bom, pointSpec, { skipExtras: true });
          points.push({
            index: idx,
            xVal: +eslVal.toFixed(2),
            xLabel: eslVal.toFixed(2) + ' nH',
            layoutTag: lbl,
            bulkPin: '',
            totalQty: sum.totalQty,
            uniquePins: sum.uniquePins,
            totalAreaMm2: sum.totalAreaMm2,
            totalMassG: sum.totalMassG,
            maxHeightMm: sum.maxHeightMm,
            maxInBandZOhm: sum.curve.maxInBandZOhm,
            marginDb: sum.curve.marginDb,
            compliant: Boolean(sum.curve.compliant),
            passFractionPct: sum.curve.passFractionPct,
            isCurrent: Math.abs(eslVal - spec.mountEslNh) <= 0.04,
            isParetoOptimal: false
          });
        });
      } else {
        var bulkCandidates = [];
        var taAsc = (spec.allowTantalum && picked.standardBulks.length)
          ? picked.standardBulks.slice().sort(function (a, b) { return a.pf - b.pf; })
          : [];
        if (taAsc.length) {
          bulkCandidates.push({ cand: null, label: 'All-Ceramic (No Ta)', tag: 'MLCC Ladder Only' });
          if (taAsc.length > 6) {
            var stepIdx = [0, 1, Math.floor(taAsc.length / 2), taAsc.length - 3, taAsc.length - 2, taAsc.length - 1];
            var pickedSet = {};
            stepIdx.forEach(function (si) {
              var bc = taAsc[Math.max(0, Math.min(taAsc.length - 1, si))];
              if (bc && !pickedSet[bc.pin]) {
                pickedSet[bc.pin] = true;
                bulkCandidates.push({ cand: bc, label: formatPf(bc.pf) + ' (' + bc.caseId + ')', tag: bc.pin });
              }
            });
          } else {
            taAsc.forEach(function (bc) {
              bulkCandidates.push({ cand: bc, label: formatPf(bc.pf) + ' (' + bc.caseId + ')', tag: bc.pin });
            });
          }
        } else {
          var seenMlccPin = {};
          var altBulks = [];
          ['1206', '1210', '1812', '2220'].forEach(function (cid) {
            var bc = picked.bestPerCase[cid];
            if (bc && !seenMlccPin[bc.pin]) {
              seenMlccPin[bc.pin] = true;
              altBulks.push(bc);
            }
          });
          (picked.allMlccPool || []).filter(function (c) { return c.pf >= 1000000; }).forEach(function (bc) {
            if (!seenMlccPin[bc.pin] && altBulks.length < 7) {
              seenMlccPin[bc.pin] = true;
              altBulks.push(bc);
            }
          });
          altBulks.sort(function (a, b) { return a.pf - b.pf; });
          altBulks.slice(0, 7).forEach(function (bc) {
            bulkCandidates.push({ cand: bc, label: formatPf(bc.pf) + ' (' + bc.caseId + ')', tag: bc.pin });
          });
        }
        if (!bulkCandidates.length) {
          bulkCandidates.push({ cand: null, label: 'Baseline Bank', tag: 'Default QPL' });
        }
        var defaultBulkPin = strategyId === 'all_ceramic' ? '' : (picked.standardBulks[0] ? picked.standardBulks[0].pin : (bulkCandidates[0] && bulkCandidates[0].cand ? bulkCandidates[0].cand.pin : ''));
        var activeBulkPin = so.activeBulkPin ? String(so.activeBulkPin) : defaultBulkPin;
        bulkCandidates.forEach(function (bkItem, idx) {
          var stratCfg = buildStrategyPoolAndOpts(strategyId, picked, mlccLadder, spec, bkItem.cand);
          var bom = optimizeBankCounts(stratCfg.pool, spec, stratCfg.opt);
          var sum = summarizeStrategyMetrics(strategyId, strategyId, '', '', bom, spec, { skipExtras: true });
          var bPin = bkItem.cand ? bkItem.cand.pin : '';
          points.push({
            index: idx,
            xVal: bkItem.cand ? +(bkItem.cand.pf / 1e6).toFixed(4) : 0,
            xLabel: bkItem.label,
            layoutTag: bkItem.tag,
            bulkPin: bPin,
            totalQty: sum.totalQty,
            uniquePins: sum.uniquePins,
            totalAreaMm2: sum.totalAreaMm2,
            totalMassG: sum.totalMassG,
            maxHeightMm: sum.maxHeightMm,
            maxInBandZOhm: sum.curve.maxInBandZOhm,
            marginDb: sum.curve.marginDb,
            compliant: Boolean(sum.curve.compliant),
            passFractionPct: sum.curve.passFractionPct,
            isCurrent: bPin === activeBulkPin,
            isParetoOptimal: false
          });
        });
      }

      var hasCompliant = points.some(function (p) { return p.compliant; });
      var paretoPool = hasCompliant ? points.filter(function (p) { return p.compliant; }) : points;
      paretoPool.forEach(function (p) {
        var dominated = paretoPool.some(function (q) {
          return q !== p &&
            q.totalAreaMm2 <= p.totalAreaMm2 &&
            q.totalQty <= p.totalQty &&
            q.maxInBandZOhm <= p.maxInBandZOhm &&
            (q.totalAreaMm2 < p.totalAreaMm2 || q.totalQty < p.totalQty || q.maxInBandZOhm < p.maxInBandZOhm);
        });
        p.isParetoOptimal = !dominated;
      });

      var paretoFrontier = points.filter(function (p) { return p.isParetoOptimal; }).slice().sort(function (a, b) {
        return a.totalAreaMm2 - b.totalAreaMm2 || a.maxInBandZOhm - b.maxInBandZOhm;
      });
      var kneePoint = null;
      var bestKneeMetric = Infinity;
      var kneeSource = paretoFrontier.length ? paretoFrontier : points;
      kneeSource.forEach(function (p) {
        var metric = p.totalAreaMm2 * Math.max(1, p.totalQty) * (0.85 + 0.15 * (p.maxInBandZOhm / Math.max(1e-6, spec.zTargetOhm)));
        if (metric < bestKneeMetric) {
          bestKneeMetric = metric;
          kneePoint = p;
        }
      });

      var summaryNote = '';
      if (points.length >= 2 && mode === 'mount_esl') {
        var lowPt = points[0];
        var highPt = points[points.length - 1];
        var dCaps = highPt.totalQty - lowPt.totalQty;
        var dArea = +(highPt.totalAreaMm2 - lowPt.totalAreaMm2).toFixed(1);
        if (dCaps > 0 || dArea > 0) {
          summaryNote = 'Cutting mount ESL from ' + highPt.xLabel + ' (' + highPt.layoutTag + ') to ' + lowPt.xLabel + ' (' + lowPt.layoutTag + ') saves ' + Math.max(0, dCaps) + ' caps & ' + Math.max(0, dArea) + ' mm2 (|Z|_max ' + formatOhms(lowPt.maxInBandZOhm) + ' vs ' + formatOhms(highPt.maxInBandZOhm) + ').';
        } else {
          summaryNote = 'Cutting mount ESL to ' + lowPt.xLabel + ' lowers HF |Z|_max from ' + formatOhms(highPt.maxInBandZOhm) + ' to ' + formatOhms(lowPt.maxInBandZOhm) + (kneePoint ? (' · Pareto knee: ' + kneePoint.xLabel + ' (' + kneePoint.totalAreaMm2 + ' mm2).') : '.');
        }
      } else if (kneePoint) {
        summaryNote = 'Pareto knee at ' + kneePoint.xLabel + ': ' + kneePoint.totalQty + ' caps, ' + kneePoint.totalAreaMm2 + ' mm2, Max |Z| ' + formatOhms(kneePoint.maxInBandZOhm) + (kneePoint.compliant ? ' (PASS Z_target).' : ' (' + kneePoint.passFractionPct + '% band).');
      }

      return {
        mode: mode,
        strategyId: strategyId,
        railV: spec.railV,
        zTargetOhm: spec.zTargetOhm,
        mountEslNh: spec.mountEslNh,
        points: points,
        paretoFrontier: paretoFrontier,
        kneePoint: kneePoint,
        summaryNote: summaryNote
      };
    }

    /**
     * Suggestion #7: Multi-Rail Flight CCA PDN Consolidator.
     * Synthesizes each rail independently, then unifies rails within shared derating bands onto common QPL PINs.
     */
    function consolidateMultiRailPdn(railList, globalOpts) {
      var list = Array.isArray(railList) && railList.length ? railList : SAMPLE_CCA_RAILS;
      var go = globalOpts || {};
      var tier = go.tier || 'space_l1';
      var globalAllowedSpecs = normalizeAllowedSpecs(go.allowedSpecs, go.allowTantalum);
      var multiSourceOnly = Boolean(go.multiSourceOnly);
      var pathOpts = normalizePathOpts(go.pathOpts);

      var indUniqueMap = {};
      var indTotalQty = 0;
      var indTotalArea = 0;

      var normalizedRails = list.map(function (rl, idx) {
        var railMask = rl.allowedSpecs
          ? normalizeAllowedSpecs(rl.allowedSpecs, rl.allowTantalum !== false)
          : normalizeAllowedSpecs(null, rl.allowTantalum !== false);
        var effSpecs = {};
        CANONICAL_SPEC_IDS.forEach(function (id) {
          effSpecs[id] = Boolean(globalAllowedSpecs[id] && railMask[id]);
        });
        var effTa = Boolean(effSpecs['55365'] || effSpecs['32700']);
        var req = Object.assign({
          name: rl.name || ('Rail ' + (idx + 1) + ' (' + rl.railV + 'V)'),
          railV: Math.max(0.5, Number(rl.railV) || 3.3),
          ripplePct: Math.max(0.1, Number(rl.ripplePct) || 3),
          deltaIA: Math.max(0.05, Number(rl.deltaIA) || 2),
          fMinKhz: Math.max(0.5, Number(rl.fMinKhz) || 20),
          fMaxMhz: Math.max(0.5, Number(rl.fMaxMhz) || 100),
          mountEslNh: rl.mountEslNh == null ? 0.5 : Number(rl.mountEslNh),
          tier: rl.tier || tier,
          allowedSpecs: effSpecs,
          allowTantalum: effTa,
          multiSourceOnly: Boolean(rl.multiSourceOnly || multiSourceOnly),
          pathOpts: pathOpts,
          _skipExtras: true
        });
        var syn = synthesizeDecouplingSolutions(req);
        var indBase = syn.strategies.filter(function (s) { return s.id === 'ascending_bulk'; })[0] || syn.winner;
        indBase.bom.forEach(function (b) {
          indUniqueMap[b.pin] = true;
          indTotalQty += b.qty;
          indTotalArea += b.courtyardMm2 * b.qty;
        });
        return { req: req, zTargetOhm: syn.zTargetOhm, indStrat: indBase };
      });

      // Group rails into voltage derating buckets: <= 5.0V (10V rated fits all), <= 12.5V (25V rated), <= 25V (50V rated), > 25V (100V rated)
      function getBucketKey(v) {
        if (v <= 5.0) return 'b5';
        if (v <= 12.5) return 'b12';
        if (v <= 25.0) return 'b25';
        return 'bHigh';
      }

      var buckets = {};
      normalizedRails.forEach(function (entry) {
        var maskTag = CANONICAL_SPEC_IDS.filter(function (id) { return entry.req.allowedSpecs[id]; }).join(',');
        var bk = getBucketKey(entry.req.railV) + '_' + maskTag;
        if (!buckets[bk]) buckets[bk] = { maxV: 0, allowTa: entry.req.allowTantalum, allowedSpecs: entry.req.allowedSpecs, entries: [] };
        if (entry.req.railV > buckets[bk].maxV) buckets[bk].maxV = entry.req.railV;
        buckets[bk].entries.push(entry);
      });

      var railResults = [];
      var boardBomMap = {};
      var consTotalQty = 0;
      var consTotalArea = 0;
      var consTotalMassMg = 0;
      var boardMaxHeightMm = 0;

      Object.keys(buckets).forEach(function (bk) {
        var grp = buckets[bk];
        var picked = pickHighestCvPerCase(grp.maxV, tier, {
          multiSourceOnly: multiSourceOnly,
          allowedSpecs: grp.allowedSpecs,
          allowTantalum: grp.allowTa,
          mountEslNh: 0.5
        });
        var sharedLadder = selectStaggeredMlccLadder(picked.ascendingMlcc);
        if (grp.allowTa && picked.standardBulks.length) {
          sharedLadder.push(picked.standardBulks[0]);
        }

        grp.entries.forEach(function (entry) {
          var r = entry.req;
          // Re-build candidate objects with this rail's exact DC bias C_eff at r.railV
          var railPool = sharedLadder.map(function (baseCand) {
            var m = computeOperatingMetrics(baseCand.cfg, { appliedV: r.railV, tempC: 85, tier: r.tier });
            if (m.deratingStatus === 'FAIL') return null;
            var col = CAP_CASE_COLUMNS.filter(function (c) { return c.id === baseCand.caseId; })[0];
            return makeCandidateRecord(baseCand.cfg, col, baseCand.vendors, m, r.mountEslNh);
          }).filter(Boolean);

          var fMinHz = r.fMinKhz * 1e3;
          var fMaxHz = r.fMaxMhz * 1e6;
          var railSpec = {
            fMinHz: fMinHz,
            fMaxHz: fMaxHz,
            mountEslNh: r.mountEslNh,
            zTargetOhm: entry.zTargetOhm,
            pathOpts: pathOpts
          };
          var consBom = optimizeBankCounts(railPool, railSpec, {
            maxPerTier: 22,
            maxTotalCaps: 48,
            penaltyFn: function (c) { return c.courtyardMm2 * 0.45 + 3.0; }
          });
          var consCurve = computeBankImpedanceCurve(consBom, railSpec);
          var rQty = 0;
          var rArea = 0;
          var rMassMg = 0;
          consBom.forEach(function (it) {
            var mMg = (it.unitMassMg || 40) * it.qty;
            var hMm = it.heightMm || 1.7;
            rQty += it.qty;
            rArea += it.courtyardMm2 * it.qty;
            rMassMg += mMg;
            consTotalQty += it.qty;
            consTotalArea += it.courtyardMm2 * it.qty;
            consTotalMassMg += mMg;
            if (hMm > boardMaxHeightMm) boardMaxHeightMm = hMm;
            if (!boardBomMap[it.pin]) {
              boardBomMap[it.pin] = {
                pin: it.pin,
                specId: it.specId,
                caseId: it.caseId,
                dielectric: it.dielectric,
                voltage: it.voltage,
                pf: it.pf,
                role: it.role,
                heightMm: hMm,
                vendors: it.vendors,
                qty: 0,
                areaMm2: 0,
                massG: 0,
                rails: []
              };
            }
            boardBomMap[it.pin].qty += it.qty;
            boardBomMap[it.pin].areaMm2 = +(boardBomMap[it.pin].areaMm2 + it.courtyardMm2 * it.qty).toFixed(1);
            boardBomMap[it.pin].massG = +(boardBomMap[it.pin].massG + mMg / 1000).toFixed(3);
            if (boardBomMap[it.pin].rails.indexOf(r.name) === -1) {
              boardBomMap[it.pin].rails.push(r.name);
            }
          });

          railResults.push({
            name: r.name,
            railV: r.railV,
            zTargetOhm: entry.zTargetOhm,
            indUniquePins: entry.indStrat.uniquePins,
            indQty: entry.indStrat.totalQty,
            consUniquePins: consBom.length,
            consQty: rQty,
            consAreaMm2: +rArea.toFixed(1),
            consMassG: +(rMassMg / 1000).toFixed(2),
            maxInBandZOhm: consCurve.maxInBandZOhm,
            compliant: consCurve.compliant,
            passFractionPct: consCurve.passFractionPct,
            bom: consBom
          });
        });
      });

      var boardBom = Object.keys(boardBomMap).map(function (k) { return boardBomMap[k]; });
      boardBom.sort(function (a, b) {
        if (b.rails.length !== a.rails.length) return b.rails.length - a.rails.length;
        return a.pf - b.pf;
      });

      var independentUniquePins = Object.keys(indUniqueMap).length;
      var consolidatedUniquePins = boardBom.length;
      var bomLines = ['# Consolidated Multi-Rail CCA PDN BOM (' + railResults.length + ' rails)'];
      var cNum = 1;
      boardBom.forEach(function (b) {
        var endNum = cNum + b.qty - 1;
        bomLines.push((b.qty > 1 ? ('C' + cNum + '-C' + endNum) : ('C' + cNum)) + ', ' + b.pin + ', ' + b.qty + ' # ' + b.rails.join(' + '));
        cNum = endNum + 1;
      });

      return {
        railCount: railResults.length,
        rails: railResults,
        boardBom: boardBom,
        independentUniquePins: independentUniquePins,
        consolidatedUniquePins: consolidatedUniquePins,
        uniquePinsSaved: Math.max(0, independentUniquePins - consolidatedUniquePins),
        independentTotalQty: indTotalQty,
        boardTotalQty: consTotalQty,
        independentTotalAreaMm2: +indTotalArea.toFixed(1),
        boardTotalAreaMm2: +consTotalArea.toFixed(1),
        boardTotalMassG: +(consTotalMassMg / 1000).toFixed(2),
        boardMaxHeightMm: +boardMaxHeightMm.toFixed(2),
        bomText: bomLines.join('\n')
      };
    }

    function formatPdnBomText(strategy) {
      if (!strategy || !Array.isArray(strategy.bom)) return '';
      var lines = ['# PDN Decoupling Solution: ' + strategy.name];
      var refNum = 1;
      strategy.bom.forEach(function (item) {
        var endNum = refNum + item.qty - 1;
        var refTxt = item.qty > 1 ? ('C' + refNum + '-C' + endNum) : ('C' + refNum);
        refNum = endNum + 1;
        lines.push(refTxt + ', ' + item.pin + ', ' + item.qty);
      });
      return lines.join('\n');
    }

    /**
     * Suggestion #8a: Export ready-to-run SPICE Subcircuit (.subckt) netlist for LTspice/PSpice.
     */
    function exportPdnSpiceSubckt(strategy, spec, rawPathOpts) {
      if (!strategy || !Array.isArray(strategy.bom)) return '';
      var po = normalizePathOpts(rawPathOpts || (spec && spec.pathOpts));
      var railV = (spec && spec.railV) || 3.3;
      var lines = [
        '* DLA MilSpec Finder - PDN Decoupling Network SPICE Subcircuit',
        '* Strategy: ' + strategy.name + '  |  Rail: ' + railV + ' VDC  |  Z_target: ' + formatOhms((spec && spec.zTargetOhm) || 0.033),
        '* Models QPL C_eff @ V_rail (85C), ESR, and package ESL + ' + ((spec && spec.mountEslNh) || 0.5) + ' nH mount ESL',
        '.SUBCKT PDN_DECOUPLE_BANK VDD GND'
      ];
      var mountNh = (spec && spec.mountEslNh != null) ? Number(spec.mountEslNh) : 0.5;
      strategy.bom.forEach(function (b, idx) {
        var ti = idx + 1;
        var q = Math.max(1, Number(b.qty) || 1);
        var rTot = (Math.max(0.0002, Number(b.esrOhm) || (b.esrMohm * 1e-3)) / q).toExponential(4);
        var lTot = ((Math.max(1e-11, b.eslH || (b.eslNh * 1e-9)) + mountNh * 1e-9) / q).toExponential(4);
        var cTot = ((Math.max(1e-15, b.effCapF || (b.effCapPf * 1e-12))) * q).toExponential(4);
        lines.push('* Tier ' + ti + ': ' + q + 'x ' + b.pin + ' (' + b.caseId + ' ' + b.voltage + 'V Nom ' + formatPf(b.pf) + ' -> C_eff ' + formatPf(b.effCapPf) + ')');
        lines.push('R_T' + ti + ' VDD N_RL_' + ti + ' ' + rTot);
        lines.push('L_T' + ti + ' N_RL_' + ti + ' N_LC_' + ti + ' ' + lTot);
        lines.push('C_T' + ti + ' N_LC_' + ti + ' GND ' + cTot);
      });
      if (po.includeVrm) {
        lines.push('* Equivalent VRM Output Loop (R0 + L_out)');
        lines.push('R_VRM VDD N_VRM_L ' + (po.vrmR0Mohm * 1e-3).toExponential(4));
        lines.push('L_VRM N_VRM_L GND ' + (po.vrmLoutNh * 1e-9).toExponential(4));
      }
      if (po.includePlanePkg) {
        lines.push('* PCB Interplane & BGA Package/Die Capacitance');
        if (po.planeCapNf > 0) {
          lines.push('R_PLN VDD N_PLN1 ' + (po.planeEsrMohm * 1e-3).toExponential(4));
          lines.push('L_PLN N_PLN1 N_PLN2 ' + (po.planeEslNh * 1e-9).toExponential(4));
          lines.push('C_PLN N_PLN2 GND ' + (po.planeCapNf * 1e-9).toExponential(4));
        }
        if (po.dieCapNf > 0) {
          lines.push('R_DIE VDD N_DIE1 ' + (po.pkgEsrMohm * 1e-3).toExponential(4));
          lines.push('L_DIE N_DIE1 N_DIE2 ' + (po.pkgEslNh * 1e-9).toExponential(4));
          lines.push('C_DIE N_DIE2 GND ' + (po.dieCapNf * 1e-9).toExponential(4));
        }
      }
      lines.push('.ENDS PDN_DECOUPLE_BANK', '', '* Example AC Sweep: .AC DEC 50 1k 1G', '* Example Usage: XPDN VCC 0 PDN_DECOUPLE_BANK');
      return lines.join('\n');
    }

    /**
     * Suggestion #8b: Export 1-port Touchstone (.s1p) impedance model (# HZ S RI R 50).
     */
    function exportPdnTouchstoneS1p(strategy, spec, rawPathOpts) {
      if (!strategy || !strategy.curve || !strategy.curve.points) return '';
      var po = rawPathOpts || (spec && spec.pathOpts);
      var mountNh = (spec && spec.mountEslNh != null) ? Number(spec.mountEslNh) : 0.5;
      var z0 = 50;
      var lines = [
        '! DLA MilSpec Finder - PDN 1-Port Touchstone File (.s1p)',
        '! Strategy: ' + strategy.name + '  |  Total Qty: ' + strategy.totalQty,
        '# HZ S RI R 50'
      ];
      strategy.curve.points.forEach(function (pt) {
        var z = computeComplexNetworkImpedance(strategy.bom, pt.freqHz, mountNh, po);
        // S11 = (Z - Z0) / (Z + Z0)
        var numRe = z.re - z0;
        var numIm = z.im;
        var denRe = z.re + z0;
        var denIm = z.im;
        var den2 = denRe * denRe + denIm * denIm;
        var sRe = (numRe * denRe + numIm * denIm) / den2;
        var sIm = (numIm * denRe - numRe * denIm) / den2;
        lines.push(pt.freqHz.toExponential(6) + ' ' + sRe.toFixed(7) + ' ' + sIm.toFixed(7));
      });
      return lines.join('\n');
    }

    function buildPdnTradePdfBytes(result, selectedStrategyOverride) {
      if (!PdfReport || !result || !result.strategies || !result.strategies.length) {
        return new Uint8Array(0);
      }
      var res = result;
      var spec = res.spec;
      var winner = selectedStrategyOverride || res.winner || res.strategies[0];
      var dateStr = new Date().toISOString().slice(0, 10);

      var doc = PdfReport.createPdfDoc({
        continuationTitle: 'PDN DECOUPLING TRADE STUDY & WCA REPORT',
        continuationSub: spec.railV + 'V  |  Z_target ' + formatOhms(spec.zTargetOhm) + '  |  ' + dateStr
      });
      var MARGIN = doc.MARGIN;
      var CONTENT_W = doc.CONTENT_W;
      var PAGE_W = doc.PAGE_W;
      var fillRect = doc.fillRect;
      var strokeRect = doc.strokeRect;
      var drawLine = doc.drawLine;
      var drawText = doc.drawText;
      var drawPolygon = doc.drawPolygon;
      var ensureSpace = doc.ensureSpace;
      var sectionHeader = doc.sectionHeader;
      var wrapLines = PdfReport.wrapLines;
      var pdfAsciiPlain = PdfReport.pdfAsciiPlain;

      var effSpecsMap = normalizeAllowedSpecs(spec.allowedSpecs, spec.allowTantalum);
      var activeSpecNames = CANONICAL_SPEC_IDS.filter(function (id) { return effSpecsMap[id]; });
      var excludedSpecNames = CANONICAL_SPEC_IDS.filter(function (id) { return !effSpecsMap[id]; });
      var specSubStr = (activeSpecNames.length ? ('MIL/NASA ' + activeSpecNames.join(' / ')) : 'None Enabled')
        + (excludedSpecNames.length ? (' [Excl: ' + excludedSpecNames.join(', ') + ']') : '');
      doc.pushPage();
      fillRect(0, 0, PAGE_W, 74, '#0f172a');
      fillRect(0, 56 + 18, PAGE_W, 3, '#10b981');
      drawText('PDN DECOUPLING SOLUTION ANALYZER, WCA & TRANSIENT STUDY', MARGIN, 29, 13.0, 'F2', '#f8fafc', 'left');
      drawText(pdfAsciiPlain(specSubStr + '  |  Complex Admittance, WCA (-55/+125C) & Step-Load Simulation'), MARGIN, 47, 7.6, 'F1', '#cbd5e1', 'left');
      drawText('Generated: ' + dateStr + '  |  Derating: ' + spec.tier.toUpperCase() + '  |  Mount ESL: ' + spec.mountEslNh + ' nH  |  Full-Path: ' + (spec.pathOpts.includeVrm ? 'VRM ' : '') + (spec.pathOpts.includePlanePkg ? '+ Plane/Die' : (spec.pathOpts.includeVrm ? 'Loop' : 'Cap Bank Only')), MARGIN, 61, 7.4, 'F1', '#94a3b8', 'left');
      doc.curY = 88;

      // Section 1: PDN Input Envelope & Winning Solution Banner
      sectionHeader('1. Power Rail Target Impedance Specification & Selected Solution');
      fillRect(MARGIN, doc.curY, CONTENT_W, 40, '#f1f5f9');
      strokeRect(MARGIN, doc.curY, CONTENT_W, 40, '#cbd5e1', 0.8);
      var kpiCells = [
        { k: 'RAIL / RIPPLE', v: spec.railV + 'V / ' + spec.ripplePct + '%' },
        { k: 'STEP dI (RISE)', v: spec.deltaIA + 'A (' + spec.stepRiseNs + 'ns)' },
        { k: 'TARGET Z', v: formatOhms(spec.zTargetOhm) },
        { k: 'NOM MAX |Z|', v: formatOhms(winner.curve.maxInBandZOhm) },
        { k: 'TRANSIENT dV', v: winner.transient ? (winner.transient.peakToPeakMv + ' mVpp') : 'N/A' }
      ];
      kpiCells.forEach(function (kc, ki) {
        var kx = MARGIN + ki * (CONTENT_W / 5);
        if (ki > 0) drawLine(kx, doc.curY + 4, kx, doc.curY + 36, '#cbd5e1', 0.6);
        drawText(kc.k, kx + 8, doc.curY + 13, 6.4, 'F2', '#475569', 'left');
        drawText(kc.v, kx + 8, doc.curY + 29, 8.4, 'F2', '#0f172a', 'left');
      });
      doc.curY += 46;

      fillRect(MARGIN, doc.curY, CONTENT_W, 38, '#ecfdf5');
      strokeRect(MARGIN, doc.curY, CONTENT_W, 38, '#10b981', 1.1);
      drawText('SELECTED (' + (winner.trade ? winner.trade.totalScore + '/100' : 'CUSTOM') + '): ' + winner.name, MARGIN + 10, doc.curY + 14, 9.0, 'F2', '#065f46', 'left');
      var wcaLineTxt = winner.wca ? ('  |  WCA Worst (' + pdfAsciiPlain(winner.wca.wcaWorstCorner.label) + '): ' + formatOhms(winner.wca.wcaMaxInBandZOhm)) : '';
      var massPdfTxt = '  |  Mass: ' + (winner.totalMassG != null ? winner.totalMassG : 0) + ' g  |  Max H: ' + (winner.maxHeightMm != null ? winner.maxHeightMm : 0) + ' mm';
      drawText('Qty: ' + winner.totalQty + ' caps (' + winner.uniquePins + ' PINs)  |  Area: ' + winner.totalAreaMm2 + ' mm2' + massPdfTxt + wcaLineTxt, MARGIN + 10, doc.curY + 28, 7.1, 'F1', '#0f172a', 'left');
      doc.curY += 48;

      // Section 2: Vector Target vs Actual Impedance + WCA Envelope Plot
      sectionHeader('2. Target vs. Simulated |Z(f)| with WCA (-55/+125C EOL) Envelope');
      var chartH = 165;
      ensureSpace(chartH + 22);
      var cx0 = MARGIN + 42;
      var cx1 = MARGIN + CONTENT_W - 10;
      var cy0 = doc.curY + 8;
      var cy1 = cy0 + 132;
      fillRect(MARGIN, doc.curY, CONTENT_W, chartH, '#f8fafc');
      strokeRect(MARGIN, doc.curY, CONTENT_W, chartH, '#cbd5e1', 0.8);

      var pMin = Math.min(1e3, spec.fMinHz);
      var pMax = Math.max(1e9, spec.fMaxHz);
      var lgFMin = Math.log10(pMin);
      var lgFMax = Math.log10(pMax);
      function mapX(f) {
        return cx0 + ((Math.log10(Math.max(pMin, Math.min(pMax, f))) - lgFMin) / (lgFMax - lgFMin)) * (cx1 - cx0);
      }
      function mapY(z) {
        var lg = Math.max(-3.5, Math.min(1.5, Math.log10(Math.max(3e-4, z))));
        return cy1 - ((lg + 3.5) / 5.0) * (cy1 - cy0);
      }

      var bX0 = mapX(spec.fMinHz);
      var bX1 = mapX(spec.fMaxHz);
      fillRect(bX0, cy0, Math.max(4, bX1 - bX0), cy1 - cy0, '#dbeafe', 'GS1');

      if (winner.wca && winner.wca.envelopePoints && winner.wca.envelopePoints.length > 2) {
        var envPts = winner.wca.envelopePoints;
        var poly = [];
        for (var ui = 0; ui < envPts.length; ui += 1) {
          poly.push([mapX(envPts[ui].freqHz), mapY(envPts[ui].zMax)]);
        }
        for (var li = envPts.length - 1; li >= 0; li -= 1) {
          poly.push([mapX(envPts[li].freqHz), mapY(envPts[li].zMin)]);
        }
        drawPolygon(poly, null, 0, '#f59e0b', null, 'GS1');
      }

      [1e-3, 1e-2, 1e-1, 1, 10].forEach(function (zv) {
        var yy = mapY(zv);
        drawLine(cx0, yy, cx1, yy, '#e2e8f0', 0.5);
        drawText(formatOhms(zv), cx0 - 4, yy + 2.5, 6.3, 'F1', '#64748b', 'right');
      });
      [[1e3, '1k'], [1e4, '10k'], [1e5, '100k'], [1e6, '1M'], [1e7, '10M'], [1e8, '100M'], [1e9, '1G']].forEach(function (fp) {
        if (fp[0] < pMin || fp[0] > pMax) return;
        var xx = mapX(fp[0]);
        drawLine(xx, cy0, xx, cy1, '#e2e8f0', 0.5);
        drawText(fp[1], xx, cy1 + 10, 6.5, 'F1', '#475569', 'center');
      });

      var ztY = mapY(spec.zTargetOhm);
      drawLine(cx0, ztY, cx1, ztY, '#dc2626', 1.3, '4 2');
      drawText('Z_target = ' + formatOhms(spec.zTargetOhm), cx1 - 4, ztY - 4, 6.8, 'F2', '#dc2626', 'right');

      for (var si = res.strategies.length - 1; si >= 0; si -= 1) {
        var st = res.strategies[si];
        var pts = st.curve.points;
        var lw = st.id === winner.id ? 1.8 : 0.85;
        for (var pi = 1; pi < pts.length; pi += 1) {
          drawLine(mapX(pts[pi - 1].freqHz), mapY(pts[pi - 1].zOhm), mapX(pts[pi].freqHz), mapY(pts[pi].zOhm), st.color, lw);
        }
      }
      strokeRect(cx0, cy0, cx1 - cx0, cy1 - cy0, '#94a3b8', 0.8);
      res.strategies.forEach(function (st, idx) {
        var lx = MARGIN + 10 + (idx % 3) * 178;
        var ly = cy1 + 19 + Math.floor(idx / 3) * 10;
        fillRect(lx, ly - 5, 9, 3, st.color);
        drawText('#' + st.rank + ' ' + pdfAsciiPlain(st.name).slice(0, 18) + ' (' + formatOhms(st.curve.maxInBandZOhm) + ')', lx + 12, ly - 2, 6.0, 'F1', '#1e293b', 'left');
      });
      doc.curY += chartH + 10;

      // Section 3: Time-Domain Step-Load Transient Response (if simulated)
      if (winner.transient && winner.transient.fastPoints && winner.transient.fastPoints.length > 2) {
        sectionHeader('3. Time-Domain Step-Load Transient Response (0 -> ' + spec.deltaIA + 'A in ' + spec.stepRiseNs + ' ns)');
        var trH = 110;
        ensureSpace(trH + 16);
        fillRect(MARGIN, doc.curY, CONTENT_W, trH, '#f8fafc');
        strokeRect(MARGIN, doc.curY, CONTENT_W, trH, '#cbd5e1', 0.8);
        var tPts = winner.transient.fastPoints;
        var tx0 = MARGIN + 46;
        var tx1 = MARGIN + CONTENT_W - 12;
        var ty0 = doc.curY + 12;
        var ty1 = doc.curY + trH - 22;
        var maxAbsMv = Math.max(winner.transient.allowedRippleMv * 1.15, winner.transient.maxDroopMv * 1.15, winner.transient.maxOvershootMv * 1.15, 10);
        var maxT = tPts[tPts.length - 1].tUs || 0.5;
        function mapTX(tUs) { return tx0 + (tUs / maxT) * (tx1 - tx0); }
        function mapTY(dvMv) { return ty0 + ((maxAbsMv - dvMv) / (2 * maxAbsMv)) * (ty1 - ty0); }
        var yZero = mapTY(0);
        drawLine(tx0, yZero, tx1, yZero, '#94a3b8', 0.6);
        drawText('0 mV', tx0 - 4, yZero + 2.5, 6.2, 'F1', '#475569', 'right');
        var yAllowNeg = mapTY(-winner.transient.allowedRippleMv);
        var yAllowPos = mapTY(winner.transient.allowedRippleMv);
        drawLine(tx0, yAllowNeg, tx1, yAllowNeg, '#dc2626', 0.9, '3 2');
        drawLine(tx0, yAllowPos, tx1, yAllowPos, '#dc2626', 0.9, '3 2');
        drawText('-' + winner.transient.allowedRippleMv + 'mV', tx0 - 4, yAllowNeg + 2.5, 6.0, 'F1', '#dc2626', 'right');
        for (var ti = 1; ti < tPts.length; ti += 1) {
          drawLine(mapTX(tPts[ti - 1].tUs), mapTY(tPts[ti - 1].dvMv), mapTX(tPts[ti].tUs), mapTY(tPts[ti].dvMv), '#0284c7', 1.4);
        }
        strokeRect(tx0, ty0, tx1 - tx0, ty1 - ty0, '#cbd5e1', 0.6);
        drawText('Max Droop: -' + winner.transient.maxDroopMv + ' mV  |  Pk-Pk: ' + winner.transient.peakToPeakMv + ' mV (Limit ' + winner.transient.allowedRippleMv + ' mV)  |  ' + winner.transient.dampingSummary, tx0, ty1 + 12, 6.8, 'F2', winner.transient.transientPass ? '#047857' : '#b45309', 'left');
        doc.curY += trH + 10;
      }

      // Section 4: 5-Strategy Weighted Trade Study Matrix
      sectionHeader('4. Decoupling Strategy Trade Study Comparison (5 Architectures)');
      ensureSpace(115);
      fillRect(MARGIN, doc.curY, CONTENT_W, 16, '#1e293b');
      drawText('Rk', MARGIN + 6, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('Strategy', MARGIN + 26, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('Score', MARGIN + 195, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'right');
      drawText('Qty/PINs', MARGIN + 252, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'right');
      drawText('Area', MARGIN + 305, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'right');
      drawText('Nom |Z|', MARGIN + 365, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'right');
      drawText('WCA / Transient Summary', MARGIN + 378, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      doc.curY += 16;

      res.strategies.forEach(function (s, idx) {
        ensureSpace(22);
        fillRect(MARGIN, doc.curY, CONTENT_W, 20, idx % 2 === 0 ? '#f8fafc' : '#ffffff');
        strokeRect(MARGIN, doc.curY, CONTENT_W, 20, '#e2e8f0', 0.5);
        drawText('#' + s.rank, MARGIN + 6, doc.curY + 13, 7.5, 'F2', idx === 0 ? '#047857' : '#0f172a', 'left');
        drawText(pdfAsciiPlain(s.name).slice(0, 29), MARGIN + 26, doc.curY + 13, 7.2, 'F2', '#0f172a', 'left');
        drawText(String(s.trade.totalScore), MARGIN + 195, doc.curY + 13, 7.5, 'F2', '#0f172a', 'right');
        drawText(s.totalQty + ' / ' + s.uniquePins, MARGIN + 252, doc.curY + 13, 7.2, 'F1', '#334155', 'right');
        drawText(s.totalAreaMm2 + ' mm2', MARGIN + 305, doc.curY + 13, 7.2, 'F1', '#334155', 'right');
        drawText(formatOhms(s.curve.maxInBandZOhm), MARGIN + 365, doc.curY + 13, 7.2, 'F2', s.curve.compliant ? '#047857' : '#b45309', 'right');
        var wcaTxt = s.wca ? ('WCA ' + formatOhms(s.wca.wcaMaxInBandZOhm)) : '';
        var trTxt = s.transient ? (' | dV ' + s.transient.peakToPeakMv + 'mV') : '';
        var mTxt = s.totalMassG != null ? (' | ' + s.totalMassG + 'g/' + (s.maxHeightMm != null ? s.maxHeightMm : 0) + 'mm') : '';
        drawText((s.curve.compliant ? 'PASS ' : (s.curve.passFractionPct + '% ')) + wcaTxt + trTxt + mTxt, MARGIN + 378, doc.curY + 13, 6.2, 'F1', '#334155', 'left');
        doc.curY += 20;
      });
      doc.curY += 10;

      // Section 5: Selected BOM + Ripple/Thermal Audit
      sectionHeader('5. Selected Solution BOM & Ripple / Thermal / Surge Verification');
      ensureSpace(40);
      fillRect(MARGIN, doc.curY, CONTENT_W, 16, '#1e293b');
      drawText('Qty', MARGIN + 6, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('Role', MARGIN + 32, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('MIL-Spec PIN', MARGIN + 92, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('Case / V', MARGIN + 245, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('Nom / C_eff', MARGIN + 325, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('ESR / SRF (w/Mnt)', MARGIN + 415, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('Area', MARGIN + CONTENT_W - 6, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'right');
      doc.curY += 16;

      winner.bom.forEach(function (b, bi) {
        ensureSpace(20);
        fillRect(MARGIN, doc.curY, CONTENT_W, 19, bi % 2 === 0 ? '#f8fafc' : '#ffffff');
        strokeRect(MARGIN, doc.curY, CONTENT_W, 19, '#e2e8f0', 0.5);
        drawText(b.qty + 'x', MARGIN + 6, doc.curY + 12.5, 7.5, 'F2', '#0f172a', 'left');
        drawText(b.role, MARGIN + 32, doc.curY + 12.5, 6.9, 'F1', '#475569', 'left');
        drawText(b.pin, MARGIN + 92, doc.curY + 12.5, 7.2, 'F4', '#0f172a', 'left');
        drawText(b.caseId + ' ' + b.voltage + 'V', MARGIN + 245, doc.curY + 12.5, 7.0, 'F1', '#334155', 'left');
        drawText(formatPf(b.pf) + ' / ' + formatPf(b.effCapPf), MARGIN + 325, doc.curY + 12.5, 7.0, 'F1', '#0f172a', 'left');
        drawText(b.esrMohm + ' mOhm / ' + b.loadedSrfMhz + ' MHz', MARGIN + 415, doc.curY + 12.5, 6.8, 'F1', '#334155', 'left');
        drawText((b.courtyardMm2 * b.qty).toFixed(1) + ' mm2', MARGIN + CONTENT_W - 6, doc.curY + 12.5, 7.0, 'F2', '#0f172a', 'right');
        doc.curY += 19;
      });
      doc.curY += 8;

      var auditSummary = [];
      if (winner.rippleAudit) {
        auditSummary.push('Ripple/Thermal (' + winner.rippleAudit.fSwKhz + ' kHz, ' + winner.rippleAudit.iRippleArms + ' Arms @ ' + winner.rippleAudit.ambientC + ' C): Max body ' + winner.rippleAudit.maxBodyTempC + ' C (' + (winner.rippleAudit.thermalPass ? 'PASS' : 'FAIL') + '). ' + (winner.rippleAudit.hoggingNote || '') + ' Ta Surge: ' + winner.rippleAudit.taSurgeNote);
      }
      auditSummary.push('Rationale: ' + winner.poolNote + (res.hfInductiveFloorNote ? ('  |  Advisory: ' + res.hfInductiveFloorNote) : ''));

      auditSummary.forEach(function (txt) {
        var noteLines = wrapLines(txt, CONTENT_W - 8, 7.3, 'F1');
        ensureSpace(10 + noteLines.length * 9.5);
        noteLines.forEach(function (ln, li) {
          drawText(ln, MARGIN + 4, doc.curY + 8 + li * 9.5, 7.3, 'F1', '#334155', 'left');
        });
        doc.curY += 6 + noteLines.length * 9.5;
      });

      doc.stampFooters('DLA MilSpec Finder  |  PDN Decoupling Solution Analyzer  |  Verify QPL status & PCB layout loop inductance');
      return doc.buildBytes();
    }

    return {
      pickHighestCvPerCase: pickHighestCvPerCase,
      optimizeBankCounts: optimizeBankCounts,
      synthesizeDecouplingSolutions: synthesizeDecouplingSolutions,
      evaluateCustomBom: evaluateCustomBom,
      consolidateMultiRailPdn: consolidateMultiRailPdn,
      formatPdnBomText: formatPdnBomText,
      exportPdnSpiceSubckt: exportPdnSpiceSubckt,
      exportPdnTouchstoneS1p: exportPdnTouchstoneS1p,
      buildPdnRemediations: buildPdnRemediations,
      exportMultiRailBoardCsv: exportMultiRailBoardCsv,
      buildPdnTradePdfBytes: buildPdnTradePdfBytes,
      computePdnSensitivitySweep: computePdnSensitivitySweep
    };
  }

  function formatOhmsPlain(zOhm) {
    var z = Math.max(0, Number(zOhm) || 0);
    if (z < 1) return (z * 1000).toFixed(z * 1000 < 10 ? 1 : 0) + ' mOhm';
    if (z < 1000) return z.toFixed(z < 10 ? 2 : 1) + ' Ohm';
    return (z / 1000).toFixed(z < 10000 ? 2 : 1) + ' kOhm';
  }

  /**
   * Builds prioritized actionable design-review remediations for a PDN simulation.
   */
  function buildPdnRemediations(res, activeStrategy) {
    var items = [];
    if (!res || !activeStrategy) return items;
    var spec = res.spec || {};
    var cv = activeStrategy.curve || {};
    var wca = activeStrategy.wca || null;
    var tr = activeStrategy.transient || null;
    var ra = activeStrategy.rippleAudit || null;

    if (!cv.compliant && Number(spec.mountEslNh) > 0.32) {
      items.push({
        id: 'rem_vip',
        severity: 'warn',
        title: 'HF Inductive Floor Exceeds Target Impedance',
        detail: 'Peak |Z| reaches ' + formatOhmsPlain(cv.maxInBandZOhm) + ' vs ' + formatOhmsPlain(res.zTargetOhm) + ' at ' + formatFreqShort(cv.maxInBandFreqHz) + '. Switching to Via-in-Pad stackup cuts mount ESL and raises effective HF bandwidth.',
        actionId: 'apply_vip',
        actionLabel: 'Switch to Via-in-Pad ESL'
      });
    }

    if (ra && ra.taSurgeStatus === 'SURGE ADVISORY') {
      items.push({
        id: 'rem_surge',
        severity: 'warn',
        title: 'Solid Tantalum Turn-On Surge Impedance Advisory',
        detail: ra.taSurgeNote,
        actionId: 'apply_softstart',
        actionLabel: 'Set Loop R_s ≥ Required'
      });
    }

    if (wca && !wca.wcaCompliant && activeStrategy.hasTantalum) {
      items.push({
        id: 'rem_wca_ta',
        severity: 'info',
        title: 'WCA Extreme Corner Exceeds Z_target (' + (wca.wcaWorstCorner ? wca.wcaWorstCorner.label : 'WCA') + ')',
        detail: 'Worst-case |Z| reaches ' + formatOhmsPlain(wca.wcaMaxInBandZOhm) + '. Cold -55 °C increases Ta ESR ~3×; compare All-Ceramic MLCC bank or bump bulk quantity.',
        actionId: 'select_all_ceramic',
        actionLabel: 'Compare All-Ceramic'
      });
    }

    if (tr && (!tr.transientPass || tr.maxOvershootMv > tr.maxDroopMv * 0.35)) {
      items.push({
        id: 'rem_transient',
        severity: tr.transientPass ? 'info' : 'warn',
        title: tr.transientPass ? 'Underdamped Anti-Resonance Step Ringing' : 'Step-Load Excursion Exceeds Ripple Budget',
        detail: 'Simulated step droop −' + tr.maxDroopMv + ' mV / ' + tr.peakToPeakMv + ' mVpp vs ±' + tr.allowedRippleMv + ' mV budget. Same-value Big-V MLCC + controlled-ESR bulk reduces inter-decade ringing.',
        actionId: 'select_big_v',
        actionLabel: 'Inspect Big-V Damped Array'
      });
    }

    if (!items.length) {
      items.push({
        id: 'rem_pass',
        severity: 'pass',
        title: 'All PDN Checks Passed (Nominal, WCA, Step-Load, Thermal & Surge)',
        detail: 'Selected network stays below ' + formatOhmsPlain(res.zTargetOhm) + ' across band & WCA extremes with ' + (tr ? (tr.peakToPeakMv + ' mVpp step excursion.') : 'verified parasitics.'),
        actionId: '',
        actionLabel: ''
      });
    }
    return items;
  }

  /**
   * Exports Consolidated Multi-Rail CCA BOM + Per-Rail Compliance Summary as RFC-4180 CSV.
   */
  function exportMultiRailBoardCsv(ccaResult) {
    if (!ccaResult || !Array.isArray(ccaResult.boardBom)) return '';
    function esc(v) {
      var s = String(v == null ? '' : v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    var lines = [];
    lines.push(['MIL-SpecPIN', 'Spec', 'Case', 'WVDC', 'Capacitance_uF', 'Role', 'BoardQty', 'TotalArea_mm2', 'TotalMass_g', 'MaxHeight_mm', 'UsedOnRails', 'QPLVendors'].join(','));
    ccaResult.boardBom.forEach(function (b) {
      lines.push([
        esc(b.pin),
        esc(b.specId + ' ' + b.dielectric),
        esc(b.caseId),
        b.voltage,
        +(b.pf / 1e6).toFixed(4),
        esc(b.role),
        b.qty,
        b.areaMm2,
        b.massG != null ? b.massG : 0,
        b.heightMm != null ? b.heightMm : 0,
        esc((b.rails || []).join(' | ')),
        esc((b.vendors || []).join(';'))
      ].join(','));
    });
    lines.push('');
    lines.push(['RailName', 'Rail_V', 'Z_target_mOhm', 'ConsolidatedPINs', 'ConsolidatedQty', 'Area_mm2', 'Mass_g', 'MaxZ_mOhm', 'Status'].join(','));
    (ccaResult.rails || []).forEach(function (r) {
      lines.push([
        esc(r.name),
        r.railV,
        +(r.zTargetOhm * 1000).toFixed(2),
        r.consUniquePins,
        r.consQty,
        r.consAreaMm2,
        r.consMassG != null ? r.consMassG : 0,
        +(r.maxInBandZOhm * 1000).toFixed(2),
        r.compliant ? 'PASS' : (r.passFractionPct + '%')
      ].join(','));
    });
    return lines.join('\n');
  }

  function clampNum(val, lo, hi, fallback) {
    var n = Number(val);
    if (!isFinite(n)) return fallback;
    return Math.max(lo, Math.min(hi, n));
  }

  /**
   * Serializes the PDN workbench state to portable JSON for peer review & archives.
   */
  function serializePdnWorkspaceJson(pdnState) {
    var s = pdnState || {};
    var fMinKhz = s.fMinKhz != null ? clampNum(s.fMinKhz, 0.01, 1e5, 20)
      : (s.fMinHz != null ? clampNum(Number(s.fMinHz) / 1000, 0.01, 1e5, 20) : 20);
    var fMaxMhz = s.fMaxMhz != null ? clampNum(s.fMaxMhz, 0.001, 1e4, 100)
      : (s.fMaxHz != null ? clampNum(Number(s.fMaxHz) / 1e6, 0.001, 1e4, 100) : 100);
    if (fMaxMhz * 1000 <= fMinKhz) fMaxMhz = Math.max(fMinKhz * 0.01, 1);
    var deltaIA = s.deltaIA != null ? s.deltaIA : s.stepLoadA;
    var mountEslNh = s.mountEslNh != null ? s.mountEslNh : (s.pathOpts && s.pathOpts.mountingEslNh);
    var ambientC = s.ambientC != null ? s.ambientC : s.tempC;
    var weightPreset = String(s.weightPreset || s.strategyWeightPreset || 'balanced');
    var payload = {
      schema: 'dla-milspec-pdn-v1',
      exportedAt: new Date().toISOString(),
      railV: clampNum(s.railV, 0.3, 100, 3.3),
      ripplePct: clampNum(s.ripplePct, 0.1, 50, 3),
      deltaIA: clampNum(deltaIA, 0.01, 500, 3),
      fMinKhz: fMinKhz,
      fMaxMhz: fMaxMhz,
      mountEslNh: clampNum(mountEslNh, 0, 10, 0.5),
      tier: String(s.tier || 'space_l1'),
      allowedSpecs: normalizeAllowedSpecs(s.allowedSpecs, s.allowTantalum),
      allowTantalum: Boolean(normalizeAllowedSpecs(s.allowedSpecs, s.allowTantalum)['55365'] || normalizeAllowedSpecs(s.allowedSpecs, s.allowTantalum)['32700']),
      multiSourceOnly: Boolean(s.multiSourceOnly),
      showWca: s.showWca !== false,
      includeFullPath: s.includeFullPath !== false,
      weightPreset: weightPreset,
      weights: normalizePdnWeights(s.weights),
      pathOpts: normalizePathOpts(s.pathOpts),
      stackup: {
        planeDistMil: clampNum(s.stackup && s.stackup.planeDistMil, 1, 100, 5),
        viaStyle: String((s.stackup && s.stackup.viaStyle) || 'single_side'),
        stubMm: clampNum(s.stackup && s.stackup.stubMm, 0, 10, 0.4),
        viaPitchMm: clampNum(s.stackup && s.stackup.viaPitchMm, 0.2, 20, 1.6)
      },
      stepRiseNs: clampNum(s.stepRiseNs, 0.5, 5000, 10),
      fSwKhz: clampNum(s.fSwKhz, 10, 20000, 500),
      iRippleArms: clampNum(s.iRippleArms, 0.01, 200, 1.2),
      ambientC: clampNum(ambientC, -55, 150, 85),
      sourceLoopOhm: clampNum(s.sourceLoopOhm, 0.001, 50, 0.15),
      boardRails: Array.isArray(s.boardRails) ? s.boardRails.map(function (r) {
        return {
          name: String((r && r.name) || 'Rail').slice(0, 48),
          railV: clampNum(r && r.railV, 0.3, 100, 3.3),
          ripplePct: clampNum(r && r.ripplePct, 0.1, 50, 3),
          deltaIA: clampNum(r && (r.deltaIA != null ? r.deltaIA : r.stepLoadA), 0.01, 500, 3),
          fMinKhz: clampNum(r && (r.fMinKhz != null ? r.fMinKhz : (r.fMinHz != null ? Number(r.fMinHz) / 1000 : 20)), 0.01, 1e5, 20),
          fMaxMhz: clampNum(r && (r.fMaxMhz != null ? r.fMaxMhz : (r.fMaxHz != null ? Number(r.fMaxHz) / 1e6 : 100)), 0.001, 1e4, 100),
          mountEslNh: clampNum(r && r.mountEslNh, 0, 10, 0.5),
          tier: String((r && r.tier) || s.tier || 'space_l1'),
          allowTantalum: r ? r.allowTantalum !== false : true
        };
      }) : []
    };
    return JSON.stringify(payload, null, 2);
  }

  /**
   * Parses and validates a PDN workspace JSON document safely.
   */
  function parsePdnWorkspaceJson(rawText) {
    if (typeof rawText !== 'string' || !rawText.trim()) {
      return { ok: false, error: 'Empty PDN JSON input.' };
    }
    var parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      return { ok: false, error: 'Invalid JSON syntax: ' + (err && err.message ? err.message : 'parse error') };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'PDN JSON must be an object.' };
    }
    if (parsed.schema !== 'dla-milspec-pdn-v1') {
      return { ok: false, error: 'Unsupported or missing schema (expected dla-milspec-pdn-v1).' };
    }
    var rawCurrent = parsed.deltaIA != null ? parsed.deltaIA : parsed.stepLoadA;
    if (!isFinite(Number(parsed.railV)) || !isFinite(Number(parsed.ripplePct)) || !isFinite(Number(rawCurrent))) {
      return { ok: false, error: 'Missing required numeric rail fields (railV, ripplePct, deltaIA).' };
    }
    var fMinKhz = parsed.fMinKhz != null ? clampNum(parsed.fMinKhz, 0.01, 1e5, 20)
      : (parsed.fMinHz != null ? clampNum(Number(parsed.fMinHz) / 1000, 0.01, 1e5, 20) : 20);
    var fMaxMhz = parsed.fMaxMhz != null ? clampNum(parsed.fMaxMhz, 0.001, 1e4, 100)
      : (parsed.fMaxHz != null ? clampNum(Number(parsed.fMaxHz) / 1e6, 0.001, 1e4, 100) : 100);
    if (fMaxMhz * 1000 <= fMinKhz) fMaxMhz = Math.max(fMinKhz * 0.01, 1);
    var rawWp = String(parsed.weightPreset || parsed.strategyWeightPreset || 'balanced');
    var validWp = rawWp === 'custom' || PDN_WEIGHT_PRESETS.some(function (p) { return p.id === rawWp; });
    var presetKey = validWp ? rawWp : 'balanced';
    var parsedAllowedSpecs = normalizeAllowedSpecs(parsed.allowedSpecs, parsed.allowTantalum);
    var state = {
      railV: clampNum(parsed.railV, 0.3, 100, 3.3),
      ripplePct: clampNum(parsed.ripplePct, 0.1, 50, 3),
      deltaIA: clampNum(rawCurrent, 0.01, 500, 3),
      fMinKhz: fMinKhz,
      fMaxMhz: fMaxMhz,
      mountEslNh: clampNum(parsed.mountEslNh, 0, 10, 0.5),
      tier: String(parsed.tier || 'space_l1'),
      allowedSpecs: parsedAllowedSpecs,
      allowTantalum: Boolean(parsedAllowedSpecs['55365'] || parsedAllowedSpecs['32700']),
      multiSourceOnly: Boolean(parsed.multiSourceOnly),
      showWca: parsed.showWca !== false,
      includeFullPath: parsed.includeFullPath !== false,
      weightPreset: presetKey,
      weights: normalizePdnWeights(parsed.weights),
      pathOpts: normalizePathOpts(parsed.pathOpts),
      stepRiseNs: clampNum(parsed.stepRiseNs, 0.5, 5000, 10),
      fSwKhz: clampNum(parsed.fSwKhz, 10, 20000, 500),
      iRippleArms: clampNum(parsed.iRippleArms, 0.01, 200, 1.2),
      ambientC: clampNum(parsed.ambientC != null ? parsed.ambientC : parsed.tempC, -55, 150, 85),
      sourceLoopOhm: clampNum(parsed.sourceLoopOhm, 0.001, 50, 0.15)
    };
    if (parsed.stackup && typeof parsed.stackup === 'object') {
      state.stackup = {
        planeDistMil: clampNum(parsed.stackup.planeDistMil, 1, 100, 5),
        viaStyle: String(parsed.stackup.viaStyle || 'single_side'),
        stubMm: clampNum(parsed.stackup.stubMm, 0, 10, 0.4),
        viaPitchMm: clampNum(parsed.stackup.viaPitchMm, 0.2, 20, 1.6)
      };
    }
    if (Array.isArray(parsed.boardRails)) {
      state.boardRails = parsed.boardRails.slice(0, 16).map(function (r, idx) {
        var rfMin = clampNum(r && (r.fMinKhz != null ? r.fMinKhz : 20), 0.01, 1e5, 20);
        var rfMax = clampNum(r && (r.fMaxMhz != null ? r.fMaxMhz : 100), 0.001, 1e4, 100);
        if (rfMax * 1000 <= rfMin) rfMax = Math.max(rfMin * 0.01, 1);
        return {
          name: String((r && r.name) || ('Rail ' + (idx + 1))).slice(0, 48),
          railV: clampNum(r && r.railV, 0.3, 100, 3.3),
          ripplePct: clampNum(r && r.ripplePct, 0.1, 50, 3),
          deltaIA: clampNum(r && (r.deltaIA != null ? r.deltaIA : r.stepLoadA), 0.01, 500, 3),
          fMinKhz: rfMin,
          fMaxMhz: rfMax,
          mountEslNh: clampNum(r && r.mountEslNh, 0, 10, 0.5),
          tier: String((r && r.tier) || state.tier || 'space_l1'),
          allowTantalum: r ? r.allowTantalum !== false : true
        };
      });
    }
    return { ok: true, state: state };
  }

  /**
   * Encodes core PDN parameters into a compact URL hash token without `&` or `=`.
   */
  function encodePdnHashParams(pdnState) {
    var s = pdnState || {};
    var fMinKhz = s.fMinKhz != null ? clampNum(s.fMinKhz, 0.01, 1e5, 20)
      : (s.fMinHz != null ? clampNum(Number(s.fMinHz) / 1000, 0.01, 1e5, 20) : 20);
    var fMaxMhz = s.fMaxMhz != null ? clampNum(s.fMaxMhz, 0.001, 1e4, 100)
      : (s.fMaxHz != null ? clampNum(Number(s.fMaxHz) / 1e6, 0.001, 1e4, 100) : 100);
    if (fMaxMhz * 1000 <= fMinKhz) fMaxMhz = Math.max(fMinKhz * 0.01, 1);
    var deltaIA = s.deltaIA != null ? s.deltaIA : s.stepLoadA;
    var mountEsl = s.mountEslNh != null ? s.mountEslNh : 0.5;
    var effSpecsForHash = normalizeAllowedSpecs(s.allowedSpecs, s.allowTantalum);
    var disabledSpecsForHash = CANONICAL_SPEC_IDS.filter(function (id) { return !effSpecsForHash[id]; });
    var parts = [
      'rv:' + clampNum(s.railV, 0.3, 100, 3.3),
      'rp:' + clampNum(s.ripplePct, 0.1, 50, 3),
      'i:' + clampNum(deltaIA, 0.01, 500, 3),
      'fk:' + fMinKhz,
      'fm:' + fMaxMhz,
      'esl:' + clampNum(mountEsl, 0, 10, 0.5),
      'tr:' + encodeURIComponent(String(s.tier || 'space_l1')),
      'ta:' + ((effSpecsForHash['55365'] || effSpecsForHash['32700']) ? 1 : 0),
      'ms:' + (s.multiSourceOnly ? 1 : 0),
      'wca:' + (s.showWca !== false ? 1 : 0),
      'fp:' + (s.includeFullPath !== false ? 1 : 0),
      'wp:' + encodeURIComponent(String(s.weightPreset || s.strategyWeightPreset || 'balanced')),
      'tc:' + clampNum(s.ambientC != null ? s.ambientC : s.tempC, -55, 150, 85),
      'sr:' + clampNum(s.stepRiseNs, 0.5, 5000, 10),
      'fsw:' + clampNum(s.fSwKhz, 10, 20000, 500),
      'ir:' + clampNum(s.iRippleArms, 0.01, 200, 1.2)
    ];
    if (disabledSpecsForHash.length) {
      parts.push('ex:' + disabledSpecsForHash.map(encodeURIComponent).join(','));
    }
    return parts.join('~');
  }

  /**
   * Decodes a compact URL hash PDN token into clamped PDN input overrides.
   */
  function decodePdnHashParams(token) {
    if (typeof token !== 'string' || !token.trim()) return null;
    var map = Object.create(null);
    var found = 0;
    token.split('~').forEach(function (pair) {
      var idx = pair.indexOf(':');
      if (idx <= 0) return;
      var k = pair.slice(0, idx).trim();
      var v = pair.slice(idx + 1).trim();
      if (k && v !== '') {
        map[k] = v;
        found += 1;
      }
    });
    if (!found) return null;
    var out = {};
    if (map.rv != null && isFinite(Number(map.rv))) out.railV = clampNum(map.rv, 0.3, 100, 3.3);
    if (map.rp != null && isFinite(Number(map.rp))) out.ripplePct = clampNum(map.rp, 0.1, 50, 3);
    if (map.i != null && isFinite(Number(map.i))) out.deltaIA = clampNum(map.i, 0.01, 500, 3);
    if (map.fk != null && isFinite(Number(map.fk))) out.fMinKhz = clampNum(map.fk, 0.01, 1e5, 20);
    if (map.fm != null && isFinite(Number(map.fm))) out.fMaxMhz = clampNum(map.fm, 0.001, 1e4, 100);
    if (out.fMinKhz != null && out.fMaxMhz != null && out.fMaxMhz * 1000 <= out.fMinKhz) {
      out.fMaxMhz = Math.max(out.fMinKhz * 0.01, 1);
    }
    if (map.esl != null && isFinite(Number(map.esl))) out.mountEslNh = clampNum(map.esl, 0, 10, 0.5);
    if (map.tr != null) out.tier = decodeURIComponent(map.tr);
    if (map.ta != null) out.allowTantalum = map.ta !== '0';
    if (map.ex != null) {
      var exList = decodeURIComponent(map.ex).split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      var exMap = normalizeAllowedSpecs(null, true);
      exList.forEach(function (id) {
        if (Object.prototype.hasOwnProperty.call(exMap, id)) exMap[id] = false;
      });
      if (out.allowTantalum === false) {
        exMap['55365'] = false;
        exMap['32700'] = false;
      }
      out.allowedSpecs = exMap;
      out.allowTantalum = Boolean(exMap['55365'] || exMap['32700']);
    } else if (out.allowTantalum === false) {
      out.allowedSpecs = normalizeAllowedSpecs(null, false);
    }
    if (map.ms != null) out.multiSourceOnly = map.ms === '1';
    if (map.wca != null) out.showWca = map.wca !== '0';
    if (map.fp != null) out.includeFullPath = map.fp !== '0';
    if (map.wp != null) {
      var wp = decodeURIComponent(map.wp);
      if (wp === 'custom' || PDN_WEIGHT_PRESETS.some(function (p) { return p.id === wp; })) {
        out.weightPreset = wp;
        var matchedPreset = PDN_WEIGHT_PRESETS.filter(function (p) { return p.id === wp; })[0];
        if (matchedPreset) out.weights = Object.assign({}, matchedPreset.weights);
      }
    }
    if (map.tc != null && isFinite(Number(map.tc))) out.ambientC = clampNum(map.tc, -55, 150, 85);
    if (map.sr != null && isFinite(Number(map.sr))) out.stepRiseNs = clampNum(map.sr, 0.5, 5000, 10);
    if (map.fsw != null && isFinite(Number(map.fsw))) out.fSwKhz = clampNum(map.fsw, 10, 20000, 500);
    if (map.ir != null && isFinite(Number(map.ir))) out.iRippleArms = clampNum(map.ir, 0.01, 200, 1.2);
    return Object.keys(out).length ? out : null;
  }

  var api = {
    PDN_RAIL_PRESETS: PDN_RAIL_PRESETS,
    SAMPLE_CCA_RAILS: SAMPLE_CCA_RAILS,
    DEFAULT_ESL_SWEEP_NH: DEFAULT_ESL_SWEEP_NH,
    PDN_FACTORS: PDN_FACTORS,
    PDN_WEIGHT_PRESETS: PDN_WEIGHT_PRESETS,
    DEFAULT_PATH_OPTS: DEFAULT_PATH_OPTS,
    normalizePdnWeights: normalizePdnWeights,
    normalizePathOpts: normalizePathOpts,
    normalizeAllowedSpecs: normalizeAllowedSpecs,
    computeTargetImpedanceOhm: computeTargetImpedanceOhm,
    parseCourtyardAreaMm2: parseCourtyardAreaMm2,
    estimateMountingEslNh: estimateMountingEslNh,
    computeComplexNetworkImpedance: computeComplexNetworkImpedance,
    computeBankImpedanceAtFreq: computeBankImpedanceAtFreq,
    computeBankImpedanceCurve: computeBankImpedanceCurve,
    simulateStepLoadTransient: simulateStepLoadTransient,
    computeWcaEnvelope: computeWcaEnvelope,
    computeMonteCarloPdnYield: computeMonteCarloPdnYield,
    computeRippleThermalAndSurge: computeRippleThermalAndSurge,
    buildPdnRemediations: buildPdnRemediations,
    exportMultiRailBoardCsv: exportMultiRailBoardCsv,
    serializePdnWorkspaceJson: serializePdnWorkspaceJson,
    parsePdnWorkspaceJson: parsePdnWorkspaceJson,
    encodePdnHashParams: encodePdnHashParams,
    decodePdnHashParams: decodePdnHashParams,
    createDecouplingEngine: createDecouplingEngine
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.CapDecoupling = api;
})(typeof window !== 'undefined' ? window : globalThis);
