/*
 * DLA MilSpec Finder — Advanced Resistor Engineering Tools
 * Reverse PIN Decoder & Cross-Ref, Critical Resistance (R_crit) Analyzer,
 * Precision Voltage Divider Synthesizer, and Monte Carlo EOL/WCCA Simulator.
 * Offline UMD-lite module; all DOM built safely via createElement / createElementNS.
 */
(function (root) {
  'use strict';

  function resolveResApi(ResApi) {
    if (ResApi) return ResApi;
    if (root.ResDatasheet) return root.ResDatasheet;
    if (typeof require === 'function') {
      try { return require('./res-datasheet.js'); } catch (e) { return null; }
    }
    return null;
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function roundTo(v, digits) {
    var f = Math.pow(10, digits || 2);
    return Math.round(v * f) / f;
  }

  function fmtOhms(ohms, ResApi) {
    if (ResApi && typeof ResApi.formatOhmsRes === 'function') return ResApi.formatOhmsRes(ohms);
    var r = Number(ohms) || 0;
    if (r >= 1e6) return +(r / 1e6).toFixed(3) + ' MΩ';
    if (r >= 1e3) return +(r / 1e3).toFixed(3) + ' kΩ';
    return +(r).toFixed(3) + ' Ω';
  }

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

  /* ========================================================================
   * 1. Reverse PIN Decoder & Drop-In Cross-Reference (#8)
   * ======================================================================== */

  var CODE_55342_LETTER_MAP = {
    A: [0.1, 1], B: [0.1, 1e3], C: [0.1, 1e6],
    D: [1, 1],   E: [1, 1e3],   F: [1, 1e6],
    G: [2, 1],   H: [2, 1e3],   T: [2, 1e6],
    J: [5, 1],   K: [5, 1e3],   L: [5, 1e6],
    M: [10, 1],  N: [10, 1e3],  P: [10, 1e6]
  };

  function decode55342ValCode(valCode) {
    if (!valCode || valCode.length !== 4) return null;
    var letterIdx = -1;
    var letter = '';
    for (var i = 0; i < 4; i += 1) {
      var ch = valCode.charAt(i);
      if (ch >= 'A' && ch <= 'Z') {
        if (letterIdx !== -1) return null;
        letterIdx = i;
        letter = ch;
      } else if (ch < '0' || ch > '9') {
        return null;
      }
    }
    if (letterIdx === -1 || !CODE_55342_LETTER_MAP[letter]) return null;
    var info = CODE_55342_LETTER_MAP[letter];
    var before = valCode.slice(0, letterIdx);
    var after = valCode.slice(letterIdx + 1);
    var scaled = 0;
    if (letterIdx === 3) {
      scaled = Number(before);
    } else if (letterIdx === 0) {
      scaled = Number('0.' + after);
    } else {
      scaled = Number(before + '.' + after);
    }
    if (!isFinite(scaled) || scaled <= 0) return null;
    var ohms = Number((scaled * info[1]).toPrecision(4));
    return { ohms: ohms, tolPct: info[0] };
  }

  function parseVpgValue(valStr) {
    var m = /^(\d*)([RKM])(\d*)$/.exec(String(valStr || '').toUpperCase());
    if (!m) {
      var num = Number(valStr);
      return isFinite(num) && num > 0 ? num : null;
    }
    var mult = m[2] === 'M' ? 1e6 : (m[2] === 'K' ? 1e3 : 1);
    var whole = m[1] || '0';
    var frac = m[3] || '';
    var scaled = Number(whole + (frac ? ('.' + frac) : ''));
    if (!isFinite(scaled) || scaled <= 0) return null;
    return Number((scaled * mult).toPrecision(5));
  }

  function isCaseInRange(caseObj, tcrCode, ohms) {
    var r = Number(ohms) || 0;
    if (caseObj.family === 'vpg_30313x' || caseObj.family === 'vpg_frsm') {
      return tcrCode === 'Z' && r >= caseObj.minOhmFoil * 0.999 && r <= caseObj.maxOhmFoil * 1.001;
    }
    if (tcrCode === 'Z') return false;
    var isThin = tcrCode === 'E' || tcrCode === 'H';
    var lo = isThin ? caseObj.minOhmThin : caseObj.minOhmThick;
    var hi = isThin ? caseObj.maxOhmThin : caseObj.maxOhmThick;
    return r >= lo * 0.999 && r <= hi * 1.001;
  }

  function decodeResistorPin(rawPin, ResApi) {
    var api = resolveResApi(ResApi);
    if (!api) return { ok: false, error: 'ResDatasheet API unavailable.' };
    var clean = String(rawPin || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!clean) return { ok: false, error: 'Enter a MIL-PRF-55342 or VPG Foil part number.' };

    var parsed = null;
    var m55342 = /^([MD])55342([EHKM])(\d{2})([BCTWUG])([0-9A-Z]{4})([CMPRST])(T1|TR|WS|[WSU])?$/.exec(clean);
    if (m55342) {
      var valInfo = decode55342ValCode(m55342[5]);
      if (!valInfo) {
        return { ok: false, error: 'Invalid 4-character resistance/tolerance code "' + m55342[5] + '" in MIL-PRF-55342 PIN.' };
      }
      var case55342 = null;
      for (var i = 0; i < api.RES_CASES.length; i += 1) {
        if (api.RES_CASES[i].family === '55342' && api.RES_CASES[i].slash === m55342[3]) {
          case55342 = api.RES_CASES[i];
          break;
        }
      }
      if (!case55342) {
        return { ok: false, error: 'Unknown MIL-PRF-55342 slash sheet "/' + m55342[3] + '".' };
      }
      parsed = {
        family: '55342',
        caseObj: case55342,
        tcr: m55342[2],
        term: m55342[4],
        ohms: valInfo.ohms,
        tolPct: valInfo.tolPct,
        level: m55342[6],
        pkg: m55342[7] || ''
      };
    } else {
      var parts = clean.split('-').filter(Boolean);
      var base = parts[0] || '';
      var vpgCase = null;
      for (var j = 0; j < api.RES_CASES.length; j += 1) {
        var c = api.RES_CASES[j];
        if ((c.family === 'vpg_30313x' || c.family === 'vpg_frsm') && (c.id === base || c.slash === base)) {
          vpgCase = c;
          break;
        }
      }
      if (vpgCase && parts.length >= 2) {
        var vpgOhms = parseVpgValue(parts[1]);
        if (!vpgOhms) {
          return { ok: false, error: 'Could not parse VPG resistance code "' + parts[1] + '". Expected e.g. 10K, 4K99, 100R.' };
        }
        var vpgTolMap = { T: 0.01, A: 0.05, B: 0.1, F: 1, G: 2, J: 5, K: 10 };
        var tolTok = parts[2] || 'T';
        var vpgTolPct = 0.01;
        if (vpgTolMap[tolTok] !== undefined) {
          vpgTolPct = vpgTolMap[tolTok];
        } else if (/^\d+(\.\d+)?%?$/.test(tolTok)) {
          vpgTolPct = Number(tolTok.replace('%', ''));
        } else {
          return { ok: false, error: 'Unknown VPG tolerance code "' + tolTok + '". Use T/A/B/F/G/J/K or numeric %.' };
        }
        var vpgLevel = (parts[3] && /^[CMPRST]$/.test(parts[3])) ? parts[3] : 'T';
        var vpgPkg = (parts[4] && /^(T1|TR|WS)$/.test(parts[4])) ? parts[4] : '';
        parsed = {
          family: vpgCase.family,
          caseObj: vpgCase,
          tcr: 'Z',
          term: 'T',
          ohms: vpgOhms,
          tolPct: vpgTolPct,
          level: vpgLevel,
          pkg: vpgPkg
        };
      }
    }

    if (!parsed) {
      return {
        ok: false,
        error: 'Unrecognized format. Supported: M55342H12T10E0T, 303135-10K-T-T, 303263-10K00-T-T, FRSM1206-10K-T.'
      };
    }

    var built = api.buildRes55342Pin({
      caseId: parsed.caseObj.id,
      tcr: parsed.tcr,
      term: parsed.term,
      ohms: parsed.ohms,
      tolPct: parsed.tolPct,
      level: parsed.level,
      pkg: parsed.pkg
    });

    var inQplRange = isCaseInRange(parsed.caseObj, parsed.tcr, parsed.ohms);
    var warnings = [];
    if (!inQplRange) {
      warnings.push('Value ' + fmtOhms(parsed.ohms, api) + ' is outside the standard QPL/datasheet range for ' + parsed.caseObj.id + ' (' + parsed.tcr + ').');
    }
    if (parsed.family === '55342' && parsed.level !== 'T' && parsed.level !== 'S') {
      warnings.push('Reliability level "' + parsed.level + '" is below EEE-INST-002 Space Level 1 (requires T or S screening).');
    }

    // Build same-footprint cross-references across families
    var crossRefs = [];
    var srcCase = parsed.caseObj;
    api.RES_CASES.forEach(function (alt) {
      if (alt.id === srcCase.id) return;
      var sameFootprint = (alt.pkg3dId === srcCase.pkg3dId) ||
        (Math.abs(alt.lenMm - srcCase.lenMm) < 0.55 && Math.abs(alt.widMm - srcCase.widMm) < 0.4);
      if (!sameFootprint) return;
      var altIsVpg = alt.family === 'vpg_30313x' || alt.family === 'vpg_frsm';
      var altTcr = altIsVpg ? 'Z' : (parsed.tcr === 'Z' ? 'E' : parsed.tcr);
      var altTol = altIsVpg ? Math.min(0.1, parsed.tolPct) : Math.max(0.1, parsed.tolPct);
      var altInRange = isCaseInRange(alt, altTcr, parsed.ohms);
      if (!altInRange) return;
      var altCfg = {
        caseId: alt.id,
        tcr: altTcr,
        term: parsed.term,
        ohms: parsed.ohms,
        tolPct: altTol,
        level: parsed.level,
        pkg: parsed.pkg
      };
      var altPinObj = api.buildRes55342Pin(altCfg);
      var note = altIsVpg
        ? 'Ultra-precision Foil drop-in (±0.2 ppm/°C, -42 dB noise)'
        : ('QPL 55342/' + alt.slash + ' multi-source (' + alt.vendors.length + ' vendors)');
      crossRefs.push({
        caseObj: alt,
        cfg: altCfg,
        pin: altPinObj.pin,
        family: alt.family,
        tcr: altTcr,
        tolPct: altTol,
        note: note
      });
    });

    return {
      ok: true,
      inputPin: clean,
      pin: built.pin,
      specLabel: built.specLabel,
      family: parsed.family,
      caseObj: parsed.caseObj,
      tcr: parsed.tcr,
      term: parsed.term,
      ohms: parsed.ohms,
      tolPct: parsed.tolPct,
      level: parsed.level,
      pkg: parsed.pkg,
      inQplRange: inQplRange,
      segments: built.segments,
      crossRefs: crossRefs,
      warnings: warnings
    };
  }

  /* ========================================================================
   * 2. Critical Resistance Value (R_crit = V_max^2 / P) Analyzer
   * ======================================================================== */

  function computeCriticalResistanceAnalysis(cfg, op, ResApi) {
    var api = resolveResApi(ResApi);
    if (!api) return null;
    var c = cfg || {};
    var o = op || {};
    var metrics = api.computeResistorOperatingMetrics(c, o);
    var caseObj = api.RES_CASES[0];
    for (var ci = 0; ci < api.RES_CASES.length; ci += 1) {
      if (api.RES_CASES[ci].id === (c.caseId || metrics.caseId)) { caseObj = api.RES_CASES[ci]; break; }
    }
    var tiers = api.RES_DERATING_TIERS || {
      space_l1: { label: 'EEE-INST-002 L1 Space', pLimitPct: 50, vLimitPct: 80 },
      space_l2: { label: 'EEE-INST-002 L2', pLimitPct: 60, vLimitPct: 80 },
      mil: { label: 'Hi-Rel Military', pLimitPct: 75, vLimitPct: 85 }
    };
    var tier = tiers[o.tier || 'space_l1'] || tiers.space_l1;
    var ohms = Math.max(0.1, Number(c.ohms) || 10000);

    var pNomMw = caseObj.p70Mw;
    var vNomV = caseObj.vMax;
    var rCritNomOhm = (vNomV * vNomV) / (pNomMw / 1000);

    var pDerMw = metrics.pAllowedMw;
    var vDerLimitV = (tier.vLimitPct / 100) * vNomV;
    var rCritDerOhm = pDerMw > 0 ? (vDerLimitV * vDerLimitV) / (pDerMw / 1000) : Infinity;

    var pEffAllowedMw = pDerMw > 0 ? Math.min(pDerMw, (vDerLimitV * vDerLimitV) / ohms * 1000) : 0;
    var pUtilizationCapPct = pDerMw > 0 ? (pEffAllowedMw / pDerMw) * 100 : 0;
    var vEffAllowedV = pDerMw > 0 ? Math.min(vDerLimitV, Math.sqrt((pDerMw / 1000) * ohms)) : 0;

    var regime = 'transition';
    if (!isFinite(rCritDerOhm) || pDerMw <= 0) {
      regime = 'power_limited';
    } else if (ohms < rCritDerOhm * 0.85) {
      regime = 'power_limited';
    } else if (ohms > rCritDerOhm * 1.15) {
      regime = 'voltage_limited';
    }

    // 41 log-spaced points from 10 Ohm to 10 MOhm
    var curve = [];
    for (var idx = 0; idx <= 40; idx += 1) {
      var rPt = Math.pow(10, 1 + (idx / 40) * 6);
      var pNomPt = Math.min(pNomMw, (vNomV * vNomV) / rPt * 1000);
      var pDerPt = pDerMw > 0 ? Math.min(pDerMw, (vDerLimitV * vDerLimitV) / rPt * 1000) : 0;
      var vNomPt = Math.min(vNomV, Math.sqrt((pNomMw / 1000) * rPt));
      var vDerPt = pDerMw > 0 ? Math.min(vDerLimitV, Math.sqrt((pDerMw / 1000) * rPt)) : 0;
      curve.push({
        ohms: rPt,
        pNomMw: roundTo(pNomPt, 2),
        pDerMw: roundTo(pDerPt, 2),
        vNomV: roundTo(vNomPt, 2),
        vDerV: roundTo(vDerPt, 2)
      });
    }

    var ambC = Number(o.ambC);
    if (!isFinite(ambC)) ambC = 85;
    var ambFactor = ambC <= 70 ? 1 : (ambC >= 150 ? 0 : (150 - ambC) / 80);

    var caseTable = api.RES_CASES.map(function (cs) {
      var rcNom = (cs.vMax * cs.vMax) / (cs.p70Mw / 1000);
      var pCsDer = cs.p70Mw * (tier.pLimitPct / 100) * ambFactor;
      var vCsDer = cs.vMax * (tier.vLimitPct / 100);
      var rcDer = pCsDer > 0 ? (vCsDer * vCsDer) / (pCsDer / 1000) : Infinity;
      var pEff = pCsDer > 0 ? Math.min(pCsDer, (vCsDer * vCsDer) / ohms * 1000) : 0;
      var capPct = pCsDer > 0 ? (pEff / pCsDer) * 100 : 0;
      var reg = (!isFinite(rcDer) || ohms < rcDer * 0.85) ? 'power_limited' : (ohms > rcDer * 1.15 ? 'voltage_limited' : 'transition');
      return {
        id: cs.id,
        family: cs.family,
        p70Mw: cs.p70Mw,
        vMax: cs.vMax,
        rCritNomOhm: Math.round(rcNom),
        rCritDerOhm: isFinite(rcDer) ? Math.round(rcDer) : Infinity,
        pEffAtTargetMw: roundTo(pEff, 2),
        pCapPctAtTarget: roundTo(capPct, 1),
        regimeAtTarget: reg
      };
    });

    var advisories = [];
    if (regime === 'power_limited') {
      advisories.push({
        title: 'Power-Limited Regime (R < R_crit)',
        tone: 'teal',
        body: 'At ' + fmtOhms(ohms, api) + ', you hit the thermal/power ceiling (' + roundTo(pDerMw, 1) + ' mW derated) before reaching the dielectric limit (' + roundTo(vDerLimitV, 1) + ' V). Self-heating ΔT, PCB copper pour, and vacuum R_θJB dominate reliability.'
      });
    } else if (regime === 'voltage_limited') {
      advisories.push({
        title: 'Voltage-Limited Regime (R > R_crit)',
        tone: 'amber',
        body: 'At ' + fmtOhms(ohms, api) + ', dielectric stress caps usable power to ' + roundTo(pEffAllowedMw, 2) + ' mW (' + roundTo(pUtilizationCapPct, 1) + '% of rated derated power). You CANNOT dissipate full datasheet power here—switching to a larger case or a 2s series string doubles V_max and quadruples R_crit.'
      });
    } else {
      advisories.push({
        title: 'Critical Transition Knee (R ≈ R_crit)',
        tone: 'blue',
        body: 'At ' + fmtOhms(ohms, api) + ', the resistor sits right on the R_crit knee (' + fmtOhms(rCritDerOhm, api) + '). Both thermal dissipation and electric-field stress (VCR / creepage) are simultaneously near their derated limits.'
      });
    }

    advisories.push({
      title: 'Why R_crit Shifts Under Space Derating',
      tone: 'neutral',
      body: 'Because R_crit = V_der² / P_der, cutting allowable power to 50% (EEE-INST-002 L1) while only cutting voltage to 80% raises R_crit by 0.8² / 0.5 = 1.28× nominal (' + fmtOhms(rCritNomOhm, api) + ' → ' + (isFinite(rCritDerOhm) ? fmtOhms(rCritDerOhm, api) : '∞') + ').'
    });

    advisories.push({
      title: 'High-Ohmic Design Mitigation',
      tone: 'neutral',
      body: 'Above R_crit, electric field across laser-trimmed kerfs drives Voltage Coefficient of Resistance (VCR) and flashover risk. Prefer 2s series arrays (4× R_crit), larger packages (RM1206/RM2010), or VPG Foil where VCR is ~0.01 ppm/V.'
    });

    return {
      caseObj: caseObj,
      ohms: ohms,
      pNomMw: pNomMw,
      vNomV: vNomV,
      pDerMw: roundTo(pDerMw, 2),
      vDerLimitV: roundTo(vDerLimitV, 2),
      rCritNomOhm: Math.round(rCritNomOhm),
      rCritDerOhm: isFinite(rCritDerOhm) ? Math.round(rCritDerOhm) : Infinity,
      pEffAllowedMw: roundTo(pEffAllowedMw, 2),
      pUtilizationCapPct: roundTo(pUtilizationCapPct, 1),
      vEffAllowedV: roundTo(vEffAllowedV, 2),
      regime: regime,
      curve: curve,
      caseTable: caseTable,
      advisories: advisories
    };
  }

  /* ========================================================================
   * 3. Precision Voltage Divider & Differential Self-Heating Synthesizer (#3)
   * ======================================================================== */

  function generateStandardSeries(perDecade) {
    var vals = [];
    for (var dec = 1; dec <= 6; dec += 1) {
      var base = Math.pow(10, dec);
      for (var i = 0; i < perDecade; i += 1) {
        var mant = Math.pow(10, i / perDecade);
        var rounded = Number((mant * base).toPrecision(3));
        if (!vals.length || Math.abs(vals[vals.length - 1] - rounded) > 1e-6) {
          vals.push(rounded);
        }
      }
    }
    vals.push(1e7);
    return vals;
  }

  function evalDividerTech(opts) {
    var r1 = opts.r1;
    var r2 = opts.r2;
    var rTot = r1 + r2;
    var vIn = opts.vIn;
    var vOutTarget = opts.vOutTarget;
    var vOutActual = vIn * (r2 / rTot);
    var nominalErrorPpm = ((vOutActual - vOutTarget) / vOutTarget) * 1e6;
    var iDivMa = (vIn / rTot) * 1000;
    var pR1Mw = ((iDivMa / 1000) * (iDivMa / 1000) * r1) * 1000;
    var pR2Mw = ((iDivMa / 1000) * (iDivMa / 1000) * r2) * 1000;

    var dT1C = (pR1Mw / 1000) * opts.thetaEff;
    var dT2C = (pR2Mw / 1000) * opts.thetaEff;
    var diffSelfHeatC = Math.abs(dT1C - dT2C);

    // Ratio sensitivity S = R1*R2/(R1+R2)^2
    var S = (r1 * r2) / (rTot * rTot);
    var selfHeatDriftPpm = S * opts.tcrPpm * diffSelfHeatC;
    var ambientTcrDriftPpm = S * (opts.isMatched ? opts.trackingPpm : Math.sqrt(2) * opts.tcrPpm) * opts.tempSwingC;
    var initTolPpm = opts.isMatched ? (opts.tolPct * 1e4) : (Math.sqrt(2) * S * 2 * opts.tolPct * 1e4);
    var lifeDriftPpm = (opts.isMatched ? 0.01 : Math.sqrt(2) * opts.lifePct) * S * 1e4;
    var thermalEmfUv = opts.emfUvPerC * diffSelfHeatC;

    var ratioEolRssPpm = Math.sqrt(
      initTolPpm * initTolPpm +
      selfHeatDriftPpm * selfHeatDriftPpm +
      ambientTcrDriftPpm * ambientTcrDriftPpm +
      lifeDriftPpm * lifeDriftPpm
    );
    var ratioEolWcPpm = initTolPpm + selfHeatDriftPpm + ambientTcrDriftPpm + lifeDriftPpm;

    return {
      label: opts.label,
      familyTag: opts.familyTag,
      tcrPpm: opts.tcrPpm,
      trackingPpm: opts.isMatched ? opts.trackingPpm : roundTo(Math.sqrt(2) * opts.tcrPpm, 1),
      tolPct: opts.tolPct,
      vOutActual: roundTo(vOutActual, 5),
      nominalErrorPpm: Math.round(nominalErrorPpm),
      iDivMa: roundTo(iDivMa, 4),
      pR1Mw: roundTo(pR1Mw, 3),
      pR2Mw: roundTo(pR2Mw, 3),
      dT1C: roundTo(dT1C, 2),
      dT2C: roundTo(dT2C, 2),
      diffSelfHeatC: roundTo(diffSelfHeatC, 2),
      selfHeatDriftPpm: roundTo(selfHeatDriftPpm, 1),
      ambientTcrDriftPpm: roundTo(ambientTcrDriftPpm, 1),
      thermalEmfUv: roundTo(thermalEmfUv, 2),
      ratioEolRssPpm: Math.round(ratioEolRssPpm),
      ratioEolWcPpm: Math.round(ratioEolWcPpm),
      ratioEolRssPct: roundTo(ratioEolRssPpm / 1e4, 4),
      ratioEolWcPct: roundTo(ratioEolWcPpm / 1e4, 4)
    };
  }

  function synthesizeVoltageDivider(req, ResApi) {
    var api = resolveResApi(ResApi);
    if (!api) return null;
    var r = req || {};
    var vIn = Math.max(0.5, Number(r.vIn) || 28);
    var vOutTarget = clamp(Number(r.vOutTarget) || 3.3, 0.05, vIn * 0.995);
    var targetCurrentMa = clamp(Number(r.targetCurrentMa) || 0.5, 0.005, 50);
    var tempSwingC = clamp(Number(r.tempSwingC) || 55, 5, 150);
    var env = r.environment === 'air' ? 'air' : 'vacuum';
    var caseId = r.caseId || 'RM0603';
    var tcrCode = r.tcr || 'E';
    var tolPct = Number(r.tolPct) || 0.1;

    var caseObj = api.RES_CASES[0];
    for (var i = 0; i < api.RES_CASES.length; i += 1) {
      if (api.RES_CASES[i].id === caseId) { caseObj = api.RES_CASES[i]; break; }
    }
    var tcrObj = api.RES_TCRS[0];
    for (var j = 0; j < api.RES_TCRS.length; j += 1) {
      if (api.RES_TCRS[j].code === tcrCode) { tcrObj = api.RES_TCRS[j]; break; }
    }

    var kTarget = vOutTarget / vIn;
    var rTotTarget = vIn / (targetCurrentMa / 1000);
    var series = generateStandardSeries(tolPct < 1 ? 192 : 96);

    // Search candidate R_tot in [0.5x, 2x] target around nearest values
    var best = null;
    for (var a = 0; a < series.length; a += 1) {
      var r2Cand = series[a];
      var rTotEst = r2Cand / kTarget;
      if (rTotEst < rTotTarget * 0.45 || rTotEst > rTotTarget * 2.2) continue;
      var r1Ideal = rTotEst - r2Cand;
      if (r1Ideal < 10 || r1Ideal > 1e7) continue;
      // Binary search nearest R1 in series
      var lo = 0;
      var hi = series.length - 1;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (series[mid] < r1Ideal) lo = mid + 1;
        else hi = mid;
      }
      var cands = [series[lo]];
      if (lo > 0) cands.push(series[lo - 1]);
      for (var b = 0; b < cands.length; b += 1) {
        var r1Cand = cands[b];
        var kActual = r2Cand / (r1Cand + r2Cand);
        var ratioErr = Math.abs(kActual - kTarget) / kTarget;
        var currErr = Math.abs((r1Cand + r2Cand) - rTotTarget) / rTotTarget;
        var cost = ratioErr * 100 + currErr * 0.08;
        if (!best || cost < best.cost) {
          best = { r1: r1Cand, r2: r2Cand, cost: cost };
        }
      }
    }
    if (!best) best = { r1: 75000, r2: 10000, cost: 0 };

    var thetaEff = env === 'vacuum' ? caseObj.thetaJbCW * 1.35 : caseObj.thetaJbCW;
    var activeEval = evalDividerTech({
      label: 'Active Selection (' + caseObj.id + ' · ' + tcrObj.code + ' ±' + tolPct + '%)',
      familyTag: caseObj.family,
      r1: best.r1,
      r2: best.r2,
      vIn: vIn,
      vOutTarget: vOutTarget,
      thetaEff: thetaEff,
      tcrPpm: tcrObj.ppm,
      tolPct: tolPct,
      lifePct: tcrCode === 'Z' ? 0.005 : (tcrCode === 'E' || tcrCode === 'H' ? 0.1 : 0.5),
      emfUvPerC: tcrCode === 'Z' ? 0.05 : (tcrCode === 'E' || tcrCode === 'H' ? 1.5 : 5.0),
      tempSwingC: tempSwingC,
      isMatched: false
    });

    var comparisons = [
      evalDividerTech({
        label: 'MIL-PRF-55342 Thick Film (K ±1%)',
        familyTag: '55342',
        r1: best.r1, r2: best.r2, vIn: vIn, vOutTarget: vOutTarget,
        thetaEff: thetaEff, tcrPpm: 100, tolPct: 1, lifePct: 0.5, emfUvPerC: 5.0,
        tempSwingC: tempSwingC, isMatched: false
      }),
      evalDividerTech({
        label: 'MIL-PRF-55342 Thin Film (E ±0.1%)',
        familyTag: '55342',
        r1: best.r1, r2: best.r2, vIn: vIn, vOutTarget: vOutTarget,
        thetaEff: thetaEff, tcrPpm: 25, tolPct: 0.1, lifePct: 0.1, emfUvPerC: 1.5,
        tempSwingC: tempSwingC, isMatched: false
      }),
      evalDividerTech({
        label: 'VPG FRSM Z1-Foil (Z ±0.01%)',
        familyTag: 'vpg_frsm',
        r1: best.r1, r2: best.r2, vIn: vIn, vOutTarget: vOutTarget,
        thetaEff: thetaEff, tcrPpm: 0.2, tolPct: 0.01, lifePct: 0.005, emfUvPerC: 0.05,
        tempSwingC: tempSwingC, isMatched: false
      }),
      evalDividerTech({
        label: 'Matched Foil Network (0.1 ppm/°C Track)',
        familyTag: 'vpg_matched',
        r1: best.r1, r2: best.r2, vIn: vIn, vOutTarget: vOutTarget,
        thetaEff: thetaEff * 0.7, tcrPpm: 0.2, trackingPpm: 0.1, tolPct: 0.005, lifePct: 0.003, emfUvPerC: 0.03,
        tempSwingC: tempSwingC, isMatched: true
      })
    ];

    var warnings = [];
    var pRatio = Math.max(activeEval.pR1Mw, activeEval.pR2Mw) / Math.max(0.0001, Math.min(activeEval.pR1Mw, activeEval.pR2Mw));
    if (activeEval.diffSelfHeatC > 2) {
      warnings.push('Differential self-heating ΔT = ' + activeEval.diffSelfHeatC + ' °C (' + roundTo(pRatio, 1) + ':1 leg power imbalance) injects ' + activeEval.selfHeatDriftPpm + ' ppm ratio drift.');
    }
    if (pRatio > 5 && activeEval.pR1Mw + activeEval.pR2Mw > 10) {
      warnings.push('High divider ratio (' + roundTo(pRatio, 1) + ':1) heats the upper leg much more than the lower leg; consider splitting R1 into 2s or using a matched foil network.');
    }

    return {
      vIn: vIn,
      vOutTarget: vOutTarget,
      r1Ohms: best.r1,
      r2Ohms: best.r2,
      seriesName: tolPct < 1 ? 'E192' : 'E96',
      caseId: caseObj.id,
      active: activeEval,
      comparisons: comparisons,
      warnings: warnings
    };
  }

  /* ========================================================================
   * 4. Monte Carlo EOL & WCCA Distribution Simulator (#5)
   * ======================================================================== */

  function createMulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sampleNormal(rng) {
    var u1 = Math.max(1e-9, rng());
    var u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  function sampleTriangular(rng, halfWidth) {
    var u = rng();
    if (u < 0.5) return halfWidth * (Math.sqrt(2 * u) - 1);
    return halfWidth * (1 - Math.sqrt(2 * (1 - u)));
  }

  function runResistorMonteCarlo(cfg, op, mcOpts, ResApi) {
    var api = resolveResApi(ResApi);
    if (!api) return null;
    var c = cfg || {};
    var o = op || {};
    var mOpt = mcOpts || {};

    var metrics = api.computeResistorOperatingMetrics(c, o);
    var eb = metrics.eolBreakdown;
    var trials = clamp(Math.round(Number(mOpt.trials) || 3000), 200, 10000);
    var seed = Number(mOpt.seed) || 55342;
    var tMinC = isFinite(Number(mOpt.tMinC)) ? Number(mOpt.tMinC) : -40;
    var tMaxC = isFinite(Number(mOpt.tMaxC)) ? Number(mOpt.tMaxC) : 85;
    if (tMaxC < tMinC) { var tmp = tMinC; tMinC = tMaxC; tMaxC = tmp; }
    var tolPct = Number(c.tolPct) || 1;
    var defaultBudget = tolPct <= 0.05 ? 0.05 : (tolPct <= 0.1 ? 0.25 : (tolPct <= 1 ? 1.5 : tolPct * 1.5));
    var budgetPct = clamp(Number(mOpt.budgetPct) || defaultBudget, 0.01, 25);

    var rng = createMulberry32(seed);
    var tcrObj = api.RES_TCRS[0];
    for (var ti = 0; ti < api.RES_TCRS.length; ti += 1) {
      if (api.RES_TCRS[ti].code === (c.tcr || 'K')) { tcrObj = api.RES_TCRS[ti]; break; }
    }
    var tcrPpm = tcrObj.ppm;
    var selfHeatC = Number(metrics.deltaTC) || 0;

    var samples = new Array(trials);
    var varInit = 0;
    var varTcr = 0;
    var varSolder = 0;
    var varLife = 0;
    var varVcr = 0;
    var inBudget = 0;

    for (var i = 0; i < trials; i += 1) {
      var dInit = sampleTriangular(rng, eb.initTolPct);
      var tAmbSample = tMinC + rng() * (tMaxC - tMinC);
      var tcrSamplePpm = sampleNormal(rng) * (tcrPpm / 2.5);
      var dTcr = (tcrSamplePpm * ((tAmbSample + selfHeatC) - 25)) / 1e4;
      var dSolder = (sampleNormal(rng) * 0.45 - 0.15) * eb.solderingPct;
      var dLife = (sampleNormal(rng) * 0.40 + 0.15) * eb.lifeMoisturePct;
      var dVcr = -Math.abs(sampleNormal(rng) * 0.45) * eb.vcrDriftPct;

      var total = dInit + dTcr + dSolder + dLife + dVcr;
      samples[i] = total;
      if (Math.abs(total) <= budgetPct) inBudget += 1;

      varInit += dInit * dInit;
      varTcr += dTcr * dTcr;
      varSolder += dSolder * dSolder;
      varLife += dLife * dLife;
      varVcr += dVcr * dVcr;
    }

    var sum = 0;
    for (var s = 0; s < trials; s += 1) sum += samples[s];
    var mean = sum / trials;

    var sq = 0;
    var minVal = Infinity;
    var maxVal = -Infinity;
    for (var k = 0; k < trials; k += 1) {
      var d = samples[k] - mean;
      sq += d * d;
      if (samples[k] < minVal) minVal = samples[k];
      if (samples[k] > maxVal) maxVal = samples[k];
    }
    var std = Math.sqrt(sq / trials);
    var cpk = std > 1e-9 ? Math.min((budgetPct - mean) / (3 * std), (mean - (-budgetPct)) / (3 * std)) : 99;

    // EVA worst-case over [tMinC, tMaxC] + selfHeat
    var maxAbsDeltaT = Math.max(Math.abs(tMinC + selfHeatC - 25), Math.abs(tMaxC + selfHeatC - 25));
    var evaTcrPct = (tcrPpm * maxAbsDeltaT) / 1e4;
    var evaHi = eb.initTolPct + evaTcrPct + eb.solderingPct + eb.lifeMoisturePct + eb.vcrDriftPct;
    var evaLo = -evaHi;

    var nBins = 28;
    var loEdge = Math.min(minVal, -budgetPct * 1.15);
    var hiEdge = Math.max(maxVal, budgetPct * 1.15);
    if (hiEdge <= loEdge) { loEdge -= 0.01; hiEdge += 0.01; }
    var binW = (hiEdge - loEdge) / nBins;
    var bins = [];
    for (var b = 0; b < nBins; b += 1) {
      bins.push({
        x0: loEdge + b * binW,
        x1: loEdge + (b + 1) * binW,
        mid: loEdge + (b + 0.5) * binW,
        count: 0
      });
    }
    for (var p = 0; p < trials; p += 1) {
      var bi = Math.floor((samples[p] - loEdge) / binW);
      if (bi < 0) bi = 0;
      if (bi >= nBins) bi = nBins - 1;
      bins[bi].count += 1;
    }

    var varSum = Math.max(1e-12, varInit + varTcr + varSolder + varLife + varVcr);
    var drivers = [
      { id: 'init', label: 'Initial Tolerance', pct: roundTo((varInit / varSum) * 100, 1) },
      { id: 'tcr', label: 'TCR × (ΔT + Self-Heat)', pct: roundTo((varTcr / varSum) * 100, 1) },
      { id: 'life', label: 'Life & Moisture Drift', pct: roundTo((varLife / varSum) * 100, 1) },
      { id: 'solder', label: 'Soldering Heat Shift', pct: roundTo((varSolder / varSum) * 100, 1) },
      { id: 'vcr', label: 'Voltage Coeff (VCR)', pct: roundTo((varVcr / varSum) * 100, 1) }
    ].sort(function (x, y) { return y.pct - x.pct; });

    return {
      trials: trials,
      seed: seed,
      tMinC: tMinC,
      tMaxC: tMaxC,
      budgetPct: budgetPct,
      meanPct: roundTo(mean, 4),
      stdPct: roundTo(std, 4),
      sigma3LoPct: roundTo(mean - 3 * std, 4),
      sigma3HiPct: roundTo(mean + 3 * std, 4),
      sigma6LoPct: roundTo(mean - 6 * std, 4),
      sigma6HiPct: roundTo(mean + 6 * std, 4),
      evaLoPct: roundTo(evaLo, 4),
      evaHiPct: roundTo(evaHi, 4),
      yieldPct: roundTo((inBudget / trials) * 100, 2),
      cpk: roundTo(cpk, 2),
      bins: bins,
      drivers: drivers
    };
  }

  /* ========================================================================
   * 5. Interactive UI Rendering
   * ======================================================================== */

  var uiAdv = {
    initialized: false,
    critFilter: 'all',
    divider: {
      vIn: 28,
      vOutTarget: 3.3,
      targetCurrentMa: 0.5,
      tempSwingC: 55,
      environment: 'vacuum',
      caseId: 'RM0603',
      tcr: 'E',
      tolPct: 0.1
    },
    mc: {
      trials: 3000,
      tMinC: -40,
      tMaxC: 85,
      budgetPct: 1.5
    }
  };

  function renderReverseDecoder() {
    var wrap = document.getElementById('resmReverseDecoderWrap');
    var api = resolveResApi();
    if (!wrap || !api) return;
    wrap.textContent = '';

    var head = el('div', 'resm-rev-head');
    var titleCol = el('div', null);
    titleCol.appendChild(el('h4', null, 'Reverse PIN Decoder & Same-Footprint Cross-Reference'));
    titleCol.appendChild(el('p', 'resm-rev-sub', 'Paste any M55342 / D55342, VPG 303133–303138, 303261–303266, or FRSM part number to decode segments and inspect drop-in alternates.'));
    head.appendChild(titleCol);
    wrap.appendChild(head);

    var bar = el('div', 'resm-rev-bar');
    var inp = document.createElement('input');
    inp.id = 'resmReversePinInput';
    inp.type = 'text';
    inp.placeholder = 'e.g. M55342H12T10E0T or 303135-10K-T-T or FRSM1206-4K99-A-T';
    inp.value = '303135-10K-T-T';

    var decBtn = el('button', 'saved-link-add', 'Decode PIN');
    decBtn.id = 'resmReverseDecodeBtn';
    decBtn.type = 'button';

    var outBox = el('div', 'resm-rev-result');
    outBox.id = 'resmReverseResult';

    function runDecode() {
      var res = decodeResistorPin(inp.value, api);
      outBox.textContent = '';
      if (!res.ok) {
        outBox.appendChild(el('div', 'capm-op-warning', '⚠ ' + res.error));
        return;
      }
      var top = el('div', 'resm-rev-summary');
      top.appendChild(el('strong', null, res.specLabel));
      top.appendChild(el('span', 'capm-family-pill ' + (res.inQplRange ? 'is-pass' : 'is-fail'), res.inQplRange ? 'In Spec Range' : 'Out of Range'));
      var loadBtn = el('button', 'export-button', 'Load into PIN Builder');
      loadBtn.id = 'resmReverseLoadBtn';
      loadBtn.type = 'button';
      loadBtn.addEventListener('click', function () {
        if (typeof api.loadBuilderConfig === 'function') {
          api.loadBuilderConfig({
            caseId: res.caseObj.id,
            tcr: res.tcr,
            term: res.term,
            ohms: res.ohms,
            tolPct: res.tolPct,
            level: res.level,
            pkg: res.pkg
          });
        }
      });
      top.appendChild(loadBtn);
      outBox.appendChild(top);

      var segRow = el('div', 'decoder-segments capm-pin-segments');
      res.segments.forEach(function (seg) {
        var tile = el('div', 'decoder-segment tone-' + (seg.tone || 'blue'));
        tile.appendChild(el('span', 'decoder-segment-code', seg.code));
        tile.appendChild(el('span', 'decoder-segment-label', seg.label));
        segRow.appendChild(tile);
      });
      outBox.appendChild(segRow);

      res.warnings.forEach(function (w) {
        outBox.appendChild(el('div', 'capm-op-warning', '⚠ ' + w));
      });

      if (res.crossRefs.length) {
        var xrTitle = el('div', 'resm-rev-xref-title', 'Same-Footprint Cross-References (' + res.crossRefs.length + '):');
        outBox.appendChild(xrTitle);
        var xrList = el('div', 'resm-rev-xref-list');
        res.crossRefs.slice(0, 6).forEach(function (xr) {
          var row = el('div', 'resm-rev-xref-row');
          row.appendChild(el('code', null, xr.pin));
          row.appendChild(el('span', null, xr.note));
          var useBtn = el('button', 'export-button', 'Use');
          useBtn.type = 'button';
          useBtn.addEventListener('click', function () {
            if (typeof api.loadBuilderConfig === 'function') api.loadBuilderConfig(xr.cfg);
          });
          row.appendChild(useBtn);
          xrList.appendChild(row);
        });
        outBox.appendChild(xrList);
      }
    }

    decBtn.addEventListener('click', runDecode);
    inp.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); runDecode(); }
    });

    ['M55342H12T10E0T', '303135-10K-T-T', 'FRSM1206-4K99-A-T'].forEach(function (sample) {
      var chip = el('button', 'export-button resm-rev-sample', sample);
      chip.type = 'button';
      chip.addEventListener('click', function () {
        inp.value = sample;
        runDecode();
      });
      bar.appendChild(chip);
    });

    var ctrlRow = el('div', 'resm-rev-input-row');
    ctrlRow.appendChild(inp);
    ctrlRow.appendChild(decBtn);
    wrap.appendChild(ctrlRow);
    wrap.appendChild(bar);
    wrap.appendChild(outBox);
  }

  function renderCritResSvg(analysis, api) {
    var W = 560;
    var H = 240;
    var padL = 54;
    var padR = 18;
    var padT = 22;
    var padB = 34;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    var pTop = Math.max(10, analysis.pNomMw * 1.25);
    var pBot = Math.max(0.05, analysis.pNomMw * 0.002);
    var logPMax = Math.log10(pTop);
    var logPMin = Math.log10(pBot);
    var xOf = function (r) {
      var lr = clamp(Math.log10(Math.max(10, r)), 1, 7);
      return padL + ((lr - 1) / 6) * plotW;
    };
    var yOf = function (p) {
      var lp = clamp(Math.log10(Math.max(pBot, p)), logPMin, logPMax);
      return padT + plotH - ((lp - logPMin) / Math.max(0.1, logPMax - logPMin)) * plotH;
    };

    var svg = svgEl('svg', { class: 'resm-crit-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Critical Resistance Log-Log Power Ceiling Chart' });

    // Grid lines (decades 10 to 10M)
    [10, 100, 1000, 10000, 100000, 1000000, 10000000].forEach(function (dec) {
      var gx = xOf(dec);
      svg.appendChild(svgEl('line', { x1: gx, y1: padT, x2: gx, y2: H - padB, stroke: 'rgba(148,163,184,0.18)', 'stroke-width': 1 }));
      var lbl = dec >= 1e6 ? (dec / 1e6) + 'M' : (dec >= 1e3 ? (dec / 1e3) + 'k' : String(dec));
      var t = svgEl('text', { x: gx, y: H - 12, 'text-anchor': 'middle', fill: 'currentColor', 'font-size': 10, opacity: 0.72 });
      t.textContent = lbl + 'Ω';
      svg.appendChild(t);
    });

    // Shaded voltage-limited region right of R_crit,der
    if (isFinite(analysis.rCritDerOhm) && analysis.rCritDerOhm < 1e7) {
      var xCrit = xOf(analysis.rCritDerOhm);
      svg.appendChild(svgEl('rect', {
        x: xCrit, y: padT, width: Math.max(0, W - padR - xCrit), height: plotH,
        fill: 'rgba(245,158,11,0.10)'
      }));
      svg.appendChild(svgEl('line', {
        x1: xCrit, y1: padT, x2: xCrit, y2: H - padB,
        stroke: '#f59e0b', 'stroke-width': 1.5, 'stroke-dasharray': '4 3'
      }));
      var ct = svgEl('text', { x: Math.min(W - padR - 4, xCrit + 4), y: padT + 12, fill: '#f59e0b', 'font-size': 10, 'font-weight': 700 });
      ct.textContent = 'R_crit(der) ' + fmtOhms(analysis.rCritDerOhm, api);
      svg.appendChild(ct);
    }

    // Nominal curve
    var nomPts = analysis.curve.map(function (pt) { return xOf(pt.ohms).toFixed(1) + ',' + yOf(pt.pNomMw).toFixed(1); }).join(' ');
    svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#60a5fa', 'stroke-width': 2, 'stroke-dasharray': '5 3', points: nomPts }));

    // Derated curve
    var derPts = analysis.curve.map(function (pt) { return xOf(pt.ohms).toFixed(1) + ',' + yOf(pt.pDerMw).toFixed(1); }).join(' ');
    svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#10b981', 'stroke-width': 2.5, points: derPts }));

    // Operating marker
    var ox = xOf(analysis.ohms);
    var oy = yOf(analysis.pEffAllowedMw);
    svg.appendChild(svgEl('circle', { cx: ox, cy: oy, r: 5, fill: '#ef4444', stroke: '#ffffff', 'stroke-width': 1.5 }));

    // Y axis labels
    [analysis.pNomMw, analysis.pDerMw, Math.max(pBot * 2, analysis.pEffAllowedMw)].forEach(function (pv, i) {
      if (pv <= 0) return;
      var py = yOf(pv);
      var yt = svgEl('text', { x: padL - 6, y: py + 3, 'text-anchor': 'end', fill: i === 0 ? '#60a5fa' : '#10b981', 'font-size': 9.5 });
      yt.textContent = roundTo(pv, 1) + 'mW';
      svg.appendChild(yt);
    });

    return svg;
  }

  function renderCritResSection() {
    var sec = document.getElementById('resmCritResSection');
    var api = resolveResApi();
    if (!sec || !api) return;
    var sel = api.getCurrentSelection();
    var analysis = computeCriticalResistanceAnalysis(sel.builder, sel.operating, api);
    if (!analysis) return;

    sec.textContent = '';
    var head = el('div', 'capm-finder-head-bar');
    var hLeft = el('div', null);
    hLeft.appendChild(el('h3', null, 'Critical Resistance Value (R_crit = V_max² / P) & Regime Impact'));
    hLeft.appendChild(el('p', null, 'Below R_crit, allowable dissipation is thermally capped by rated/derated power. Above R_crit, dielectric working voltage (RCWV) caps usable power as P_eff = V_der² / R.'));
    head.appendChild(hLeft);

    var regLabel = analysis.regime === 'power_limited' ? 'Power-Limited (R < R_crit)' : (analysis.regime === 'voltage_limited' ? 'Voltage-Limited (R > R_crit)' : 'Transition Knee (R ≈ R_crit)');
    var regCls = analysis.regime === 'power_limited' ? 'is-power' : (analysis.regime === 'voltage_limited' ? 'is-voltage' : 'is-transition');
    head.appendChild(el('span', 'resm-regime-badge ' + regCls, regLabel));
    sec.appendChild(head);

    var kpis = el('div', 'precap-kpi-strip');
    [
      ['Selected Case / R', analysis.caseObj.id + ' · ' + fmtOhms(analysis.ohms, api)],
      ['Nominal R_crit (70°C)', fmtOhms(analysis.rCritNomOhm, api)],
      ['Derated R_crit', isFinite(analysis.rCritDerOhm) ? fmtOhms(analysis.rCritDerOhm, api) : '∞ (0 mW @ 150°C)'],
      ['Effective Power Cap', analysis.pEffAllowedMw + ' mW (' + analysis.pUtilizationCapPct + '% of P_der)'],
      ['Effective V Limit', analysis.vEffAllowedV + ' V (Ceiling ' + analysis.vDerLimitV + ' V)']
    ].forEach(function (k) {
      var box = el('div', 'mlcc-kpi');
      box.appendChild(el('span', null, k[0]));
      box.appendChild(el('strong', null, k[1]));
      kpis.appendChild(box);
    });
    sec.appendChild(kpis);

    var grid = el('div', 'resm-crit-grid');
    var chartCard = el('div', 'resm-crit-chart-card');
    chartCard.appendChild(renderCritResSvg(analysis, api));
    var legend = el('div', 'resm-crit-legend', 'Dashed Blue: Datasheet 70°C Envelope · Solid Green: Derated Envelope · Amber Dashed: R_crit(der) · Red Dot: Active R');
    chartCard.appendChild(legend);
    grid.appendChild(chartCard);

    var advGrid = el('div', 'resm-advice-grid');
    analysis.advisories.forEach(function (adv) {
      var card = el('article', 'resm-advice-card tone-' + adv.tone);
      card.appendChild(el('h4', null, adv.title));
      card.appendChild(el('p', null, adv.body));
      advGrid.appendChild(card);
    });
    grid.appendChild(advGrid);
    sec.appendChild(grid);

    // 24-case R_crit reference table
    var tblBar = el('div', 'resm-crit-tbl-bar');
    tblBar.appendChild(el('strong', null, 'All 24 Packages — Critical Resistance & Power Cap at ' + fmtOhms(analysis.ohms, api)));
    var famSel = document.createElement('select');
    famSel.id = 'resmCritFamilyFilter';
    [
      ['all', 'All 24 Families'],
      ['55342', 'MIL-PRF-55342 Only (12)'],
      ['vpg_30313x', 'VPG 30313x Z-Foil (6)'],
      ['vpg_frsm', 'VPG FRSM Z1-Foil (6)']
    ].forEach(function (optPair) {
      var opt = document.createElement('option');
      opt.value = optPair[0];
      opt.textContent = optPair[1];
      if (uiAdv.critFilter === optPair[0]) opt.selected = true;
      famSel.appendChild(opt);
    });
    famSel.addEventListener('change', function () {
      uiAdv.critFilter = famSel.value;
      renderCritResSection();
    });
    tblBar.appendChild(famSel);
    sec.appendChild(tblBar);

    var tblWrap = el('div', 'table-wrap resm-crit-table-wrap');
    var tbl = el('table', 'cheat-sheet-table');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['Case', 'P_70', 'V_max', 'R_crit (Nom)', 'R_crit (Derated)', 'P_eff @ ' + fmtOhms(analysis.ohms, api), 'Regime'].forEach(function (h) {
      hr.appendChild(el('th', null, h));
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);

    var tbody = document.createElement('tbody');
    tbody.id = 'resmCritTableBody';
    analysis.caseTable.forEach(function (row) {
      if (uiAdv.critFilter !== 'all' && row.family !== uiAdv.critFilter) return;
      var tr = document.createElement('tr');
      if (row.id === analysis.caseObj.id) tr.className = 'is-active-row';
      tr.appendChild(el('td', null, row.id));
      tr.appendChild(el('td', null, row.p70Mw + ' mW'));
      tr.appendChild(el('td', null, row.vMax + ' V'));
      tr.appendChild(el('td', null, fmtOhms(row.rCritNomOhm, api)));
      tr.appendChild(el('td', null, isFinite(row.rCritDerOhm) ? fmtOhms(row.rCritDerOhm, api) : '∞'));
      tr.appendChild(el('td', null, row.pEffAtTargetMw + ' mW (' + row.pCapPctAtTarget + '%)'));
      tr.appendChild(el('td', null, row.regimeAtTarget === 'power_limited' ? 'Power-Lim' : (row.regimeAtTarget === 'voltage_limited' ? 'Volt-Lim' : 'Knee')));
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    sec.appendChild(tblWrap);
  }

  function renderDividerSection() {
    var sec = document.getElementById('resmDividerSection');
    var api = resolveResApi();
    if (!sec || !api) return;
    var d = uiAdv.divider;
    var res = synthesizeVoltageDivider(d, api);
    if (!res) return;

    sec.textContent = '';
    var head = el('div', 'capm-finder-head-bar');
    var hL = el('div', null);
    hL.appendChild(el('h3', null, 'Precision Voltage Divider & Differential Self-Heating Synthesizer'));
    hL.appendChild(el('p', null, 'Synthesizes standard E96/E192 pairs and quantifies differential leg self-heating (ΔT₁ − ΔT₂), TCR tracking drift, and thermal EMF across film & VPG Foil technologies.'));
    head.appendChild(hL);
    sec.appendChild(head);

    var ctrl = el('div', 'capm-finder-controls');
    function numField(id, label, val, step, min) {
      var lbl = el('label', 'precap-field');
      lbl.appendChild(el('span', null, label));
      var inp = document.createElement('input');
      inp.id = id;
      inp.type = 'number';
      inp.step = String(step || 'any');
      if (min !== undefined) inp.min = String(min);
      inp.value = String(val);
      lbl.appendChild(inp);
      return { lbl: lbl, inp: inp };
    }
    var fVin = numField('resmDivVin', 'V_in (V)', d.vIn, 0.5, 0.5);
    var fVout = numField('resmDivVout', 'Target V_out (V)', d.vOutTarget, 0.1, 0.05);
    var fCurr = numField('resmDivCurr', 'Divider Current (mA)', d.targetCurrentMa, 0.05, 0.005);
    var fSwing = numField('resmDivSwing', 'Ambient Swing ΔT (°C)', d.tempSwingC, 5, 5);

    [
      [fVin.inp, 'vIn'], [fVout.inp, 'vOutTarget'], [fCurr.inp, 'targetCurrentMa'], [fSwing.inp, 'tempSwingC']
    ].forEach(function (pair) {
      pair[0].addEventListener('change', function () {
        uiAdv.divider[pair[1]] = Number(pair[0].value) || uiAdv.divider[pair[1]];
        renderDividerSection();
      });
    });

    var fTcrLbl = el('label', 'precap-field');
    fTcrLbl.appendChild(el('span', null, 'Active Tech / TCR ▾'));
    var fTcr = document.createElement('select');
    fTcr.id = 'resmDivTcr';
    [
      ['K', 1, 'RM0603 · K (±100 ppm, ±1%)'],
      ['E', 0.1, 'RM0603 · E (±25 ppm, ±0.1%)'],
      ['Z', 0.01, 'FRSM1206 · Z1-Foil (±0.2 ppm, ±0.01%)']
    ].forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt[0] + '|' + opt[1];
      o.textContent = opt[2];
      if (d.tcr === opt[0]) o.selected = true;
      fTcr.appendChild(o);
    });
    fTcr.addEventListener('change', function () {
      var parts = fTcr.value.split('|');
      uiAdv.divider.tcr = parts[0];
      uiAdv.divider.tolPct = Number(parts[1]);
      uiAdv.divider.caseId = parts[0] === 'Z' ? 'FRSM1206' : 'RM0603';
      renderDividerSection();
    });
    fTcrLbl.appendChild(fTcr);

    ctrl.appendChild(fVin.lbl);
    ctrl.appendChild(fVout.lbl);
    ctrl.appendChild(fCurr.lbl);
    ctrl.appendChild(fSwing.lbl);
    ctrl.appendChild(fTcrLbl);
    sec.appendChild(ctrl);

    var act = res.active;
    var kpis = el('div', 'precap-kpi-strip');
    [
      [res.seriesName + ' Pair (R1 / R2)', fmtOhms(res.r1Ohms, api) + ' / ' + fmtOhms(res.r2Ohms, api)],
      ['Actual V_out (Nom Err)', act.vOutActual + ' V (' + act.nominalErrorPpm + ' ppm)'],
      ['Leg Power (P1 / P2)', act.pR1Mw + ' mW / ' + act.pR2Mw + ' mW'],
      ['Diff Self-Heat |ΔT₁−ΔT₂|', act.diffSelfHeatC + ' °C (' + act.selfHeatDriftPpm + ' ppm)'],
      ['EOL Ratio Drift (RSS / WC)', '±' + act.ratioEolRssPct + '% / ±' + act.ratioEolWcPct + '%']
    ].forEach(function (k) {
      var box = el('div', 'mlcc-kpi');
      box.appendChild(el('span', null, k[0]));
      box.appendChild(el('strong', null, k[1]));
      kpis.appendChild(box);
    });
    sec.appendChild(kpis);

    var actionRow = el('div', 'resm-div-actions');
    var loadR1 = el('button', 'export-button', 'Load R1 (' + fmtOhms(res.r1Ohms, api) + ') in Builder');
    loadR1.type = 'button';
    loadR1.addEventListener('click', function () {
      if (typeof api.loadBuilderConfig === 'function') {
        api.loadBuilderConfig({ caseId: d.caseId, tcr: d.tcr, ohms: res.r1Ohms, tolPct: d.tolPct }, { appliedMw: act.pR1Mw });
      }
    });
    var loadR2 = el('button', 'export-button', 'Load R2 (' + fmtOhms(res.r2Ohms, api) + ') in Builder');
    loadR2.type = 'button';
    loadR2.addEventListener('click', function () {
      if (typeof api.loadBuilderConfig === 'function') {
        api.loadBuilderConfig({ caseId: d.caseId, tcr: d.tcr, ohms: res.r2Ohms, tolPct: d.tolPct }, { appliedMw: act.pR2Mw });
      }
    });
    actionRow.appendChild(loadR1);
    actionRow.appendChild(loadR2);
    sec.appendChild(actionRow);

    res.warnings.forEach(function (w) {
      sec.appendChild(el('div', 'capm-op-warning', '⚠ ' + w));
    });

    var tblWrap = el('div', 'table-wrap');
    var tbl = el('table', 'cheat-sheet-table');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['Technology', 'Diff Self-Heat Drift', 'Ambient TCR Drift', 'Thermal EMF', 'Ratio EOL RSS', 'Ratio EOL WC'].forEach(function (h) {
      hr.appendChild(el('th', null, h));
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);
    var tbody = document.createElement('tbody');
    tbody.id = 'resmDividerCompareBody';
    res.comparisons.forEach(function (cmp) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', null, cmp.label));
      tr.appendChild(el('td', null, cmp.selfHeatDriftPpm + ' ppm'));
      tr.appendChild(el('td', null, cmp.ambientTcrDriftPpm + ' ppm'));
      tr.appendChild(el('td', null, cmp.thermalEmfUv + ' µV'));
      tr.appendChild(el('td', null, '±' + cmp.ratioEolRssPpm + ' ppm (±' + cmp.ratioEolRssPct + '%)'));
      tr.appendChild(el('td', null, '±' + cmp.ratioEolWcPpm + ' ppm (±' + cmp.ratioEolWcPct + '%)'));
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    sec.appendChild(tblWrap);
  }

  function renderMonteCarloSvg(mc) {
    var W = 540;
    var H = 210;
    var padL = 38;
    var padR = 16;
    var padT = 22;
    var padB = 34;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var lo = mc.bins[0].x0;
    var hi = mc.bins[mc.bins.length - 1].x1;
    var span = Math.max(1e-6, hi - lo);
    var maxCnt = 1;
    mc.bins.forEach(function (b) { if (b.count > maxCnt) maxCnt = b.count; });

    var xOf = function (v) { return padL + ((v - lo) / span) * plotW; };
    var svg = svgEl('svg', { class: 'resm-mc-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Monte Carlo EOL Drift Histogram' });

    mc.bins.forEach(function (b) {
      var bx = xOf(b.x0);
      var bw = Math.max(2, xOf(b.x1) - bx - 1.5);
      var bh = (b.count / maxCnt) * plotH;
      var inSpec = Math.abs(b.mid) <= mc.budgetPct;
      svg.appendChild(svgEl('rect', {
        x: bx.toFixed(1),
        y: (padT + plotH - bh).toFixed(1),
        width: bw.toFixed(1),
        height: bh.toFixed(1),
        rx: 1.5,
        fill: inSpec ? '#10b981' : '#ef4444',
        opacity: '0.82'
      }));
    });

    // Budget lines
    [-mc.budgetPct, mc.budgetPct].forEach(function (lim) {
      var lx = xOf(lim);
      if (lx >= padL && lx <= W - padR) {
        svg.appendChild(svgEl('line', { x1: lx, y1: padT, x2: lx, y2: H - padB, stroke: '#f59e0b', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }));
      }
    });
    // Zero line
    var zx = xOf(0);
    svg.appendChild(svgEl('line', { x1: zx, y1: padT, x2: zx, y2: H - padB, stroke: 'rgba(148,163,184,0.6)', 'stroke-width': 1 }));

    [lo, 0, hi].forEach(function (xv) {
      var tx = xOf(xv);
      var t = svgEl('text', { x: tx, y: H - 10, 'text-anchor': xv === lo ? 'start' : (xv === hi ? 'end' : 'middle'), fill: 'currentColor', 'font-size': 10, opacity: 0.75 });
      t.textContent = (xv >= 0 ? '+' : '') + roundTo(xv, 2) + '%';
      svg.appendChild(t);
    });
    return svg;
  }

  function renderMonteCarloSection() {
    var sec = document.getElementById('resmMonteCarloSection');
    var api = resolveResApi();
    if (!sec || !api) return;
    var sel = api.getCurrentSelection();
    var mc = runResistorMonteCarlo(sel.builder, sel.operating, uiAdv.mc, api);
    if (!mc) return;

    sec.textContent = '';
    var head = el('div', 'capm-finder-head-bar');
    var hL = el('div', null);
    hL.appendChild(el('h3', null, 'Monte Carlo EOL & WCCA Distribution Simulator'));
    hL.appendChild(el('p', null, 'Simulates ' + mc.trials + ' mission-life trials across initial tolerance, TCR × (T_amb + ΔT_self), soldering shift, life/moisture drift, and VCR for ' + sel.builder.caseId + ' (' + sel.builder.tcr + ').'));
    head.appendChild(hL);
    sec.appendChild(head);

    var ctrl = el('div', 'capm-finder-controls');
    function mcNum(id, lblTxt, val, step) {
      var lbl = el('label', 'precap-field');
      lbl.appendChild(el('span', null, lblTxt));
      var inp = document.createElement('input');
      inp.id = id;
      inp.type = 'number';
      inp.step = String(step || 'any');
      inp.value = String(val);
      lbl.appendChild(inp);
      return { lbl: lbl, inp: inp };
    }
    var fMin = mcNum('resmMcTmin', 'Mission T_min (°C)', uiAdv.mc.tMinC, 5);
    var fMax = mcNum('resmMcTmax', 'Mission T_max (°C)', uiAdv.mc.tMaxC, 5);
    var fBud = mcNum('resmMcBudget', 'WCCA Budget (±%)', uiAdv.mc.budgetPct, 0.05);
    var fTri = mcNum('resmMcTrials', 'Monte Carlo Trials', uiAdv.mc.trials, 500);
    [
      [fMin.inp, 'tMinC'], [fMax.inp, 'tMaxC'], [fBud.inp, 'budgetPct'], [fTri.inp, 'trials']
    ].forEach(function (pair) {
      pair[0].addEventListener('change', function () {
        uiAdv.mc[pair[1]] = Number(pair[0].value);
        renderMonteCarloSection();
      });
    });
    ctrl.appendChild(fMin.lbl);
    ctrl.appendChild(fMax.lbl);
    ctrl.appendChild(fBud.lbl);
    ctrl.appendChild(fTri.lbl);
    sec.appendChild(ctrl);

    var kpis = el('div', 'precap-kpi-strip');
    [
      ['Yield within ±' + mc.budgetPct + '%', mc.yieldPct + '% (Cpk ' + mc.cpk + ')'],
      ['Mean / σ', (mc.meanPct >= 0 ? '+' : '') + mc.meanPct + '% / ' + mc.stdPct + '%'],
      ['±3σ Bounds', mc.sigma3LoPct + '% to +' + mc.sigma3HiPct + '%'],
      ['±6σ Bounds', mc.sigma6LoPct + '% to +' + mc.sigma6HiPct + '%'],
      ['EVA Worst-Case', mc.evaLoPct + '% to +' + mc.evaHiPct + '%']
    ].forEach(function (k) {
      var box = el('div', 'mlcc-kpi');
      box.appendChild(el('span', null, k[0]));
      box.appendChild(el('strong', null, k[1]));
      kpis.appendChild(box);
    });
    sec.appendChild(kpis);

    var grid = el('div', 'resm-crit-grid');
    var chartCard = el('div', 'resm-crit-chart-card');
    chartCard.appendChild(renderMonteCarloSvg(mc));
    chartCard.appendChild(el('div', 'resm-crit-legend', 'Green: Within WCCA Budget · Red: Out of Budget · Amber Dashed: ±Budget Limits'));
    grid.appendChild(chartCard);

    var drvCard = el('div', 'resm-advice-card');
    drvCard.appendChild(el('h4', null, 'Variance Contribution Drivers (σ²)'));
    mc.drivers.forEach(function (drv) {
      var row = el('div', 'resm-driver-row');
      var top = el('div', 'resm-driver-top');
      top.appendChild(el('span', null, drv.label));
      top.appendChild(el('strong', null, drv.pct + '%'));
      row.appendChild(top);
      var track = el('div', 'resm-driver-track');
      var fill = el('div', 'resm-driver-fill');
      fill.style.width = clamp(drv.pct, 0, 100) + '%';
      track.appendChild(fill);
      row.appendChild(track);
      drvCard.appendChild(row);
    });
    grid.appendChild(drvCard);
    sec.appendChild(grid);
  }

  function initResAdvanced() {
    if (typeof document === 'undefined') return;
    if (!uiAdv.initialized) {
      uiAdv.initialized = true;
      document.addEventListener('resm:selection-changed', function () {
        renderCritResSection();
        renderMonteCarloSection();
      });
    }
    renderReverseDecoder();
    renderCritResSection();
    renderDividerSection();
    renderMonteCarloSection();
  }

  var api = {
    decodeResistorPin: decodeResistorPin,
    computeCriticalResistanceAnalysis: computeCriticalResistanceAnalysis,
    synthesizeVoltageDivider: synthesizeVoltageDivider,
    runResistorMonteCarlo: runResistorMonteCarlo,
    initResAdvanced: initResAdvanced
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.ResAdvanced = api;
})(typeof window !== 'undefined' ? window : globalThis);
