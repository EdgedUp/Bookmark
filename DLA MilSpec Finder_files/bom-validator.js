/*
 * DLA MilSpec Finder — BOM Validator & Verificator (Capacitors & Resistors)
 * Parses pasted/uploaded BOMs with RefDes, decodes MIL/VPG/Axial/Commercial part numbers
 * into engineering descriptions, validates configuration rules with auto-fix suggestions,
 * flags board-level traps, and exports Consolidated CSV & Vector PDF reports.
 * Offline UMD-lite module; all DOM built safely via createElement.
 */
(function (root) {
  'use strict';

  function resolveDeps(deps) {
    var d = deps || {};
    var ResDatasheet = d.ResDatasheet || root.ResDatasheet || null;
    var ResAdvanced = d.ResAdvanced || root.ResAdvanced || null;
    var CapData = d.CapData || root.CapData || null;
    var PdfReport = d.PdfReport || root.PdfReport || null;
    var QplSupplyRisk = d.QplSupplyRisk || root.QplSupplyRisk || null;
    if (typeof require === 'function') {
      if (!ResDatasheet) { try { ResDatasheet = require('./res-datasheet.js'); } catch (e) {} }
      if (!ResAdvanced) { try { ResAdvanced = require('./res-advanced.js'); } catch (e) {} }
      if (!CapData) { try { CapData = require('./cap-data.js'); } catch (e) {} }
      if (!PdfReport) { try { PdfReport = require('./pdf-report.js'); } catch (e) {} }
      if (!QplSupplyRisk) { try { QplSupplyRisk = require('./qpl-supply-risk.js'); } catch (e) {} }
    }
    return { ResDatasheet: ResDatasheet, ResAdvanced: ResAdvanced, CapData: CapData, PdfReport: PdfReport, QplSupplyRisk: QplSupplyRisk };
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtOhms(ohms) {
    var r = Number(ohms) || 0;
    if (r >= 1e6) return +(r / 1e6).toFixed(3) + ' MΩ';
    if (r >= 1e3) return +(r / 1e3).toFixed(3) + ' kΩ';
    return +(r).toFixed(3) + ' Ω';
  }

  function fmtCapPf(pf) {
    var p = Number(pf) || 0;
    if (p >= 1e6) return +(p / 1e6).toFixed(3) + ' µF';
    if (p >= 1e3) return +(p / 1e3).toFixed(3) + ' nF';
    return +(p).toFixed(2) + ' pF';
  }

  /* ========================================================================
   * 1. RefDes & Quote-Aware BOM Parser
   * ======================================================================== */

  function expandRefDesList(rawText) {
    var s = String(rawText || '').trim().toUpperCase();
    if (!s) return { refs: [], count: 0, prefixSet: [] };
    var tokens = s.split(/[\s,;]+/).filter(Boolean);
    var refs = [];
    var seen = Object.create(null);
    var prefixes = Object.create(null);

    function pushRef(ref) {
      if (!seen[ref]) {
        seen[ref] = true;
        refs.push(ref);
        var pm = /^([A-Z]+)/.exec(ref);
        if (pm) prefixes[pm[1]] = true;
      }
    }

    tokens.forEach(function (tok) {
      var rangeM = /^([A-Z]{1,3})(\d{1,4})\s*[-–]\s*([A-Z]{0,3})(\d{1,4})$/.exec(tok);
      if (rangeM) {
        var p1 = rangeM[1];
        var n1 = Number(rangeM[2]);
        var p2 = rangeM[3] || p1;
        var n2 = Number(rangeM[4]);
        if (p1 === p2 && n2 >= n1 && (n2 - n1) <= 200) {
          for (var n = n1; n <= n2; n += 1) {
            pushRef(p1 + n);
          }
          return;
        }
      }
      if (/^[A-Z]{1,3}\d{1,4}[A-Z]?$/.test(tok)) {
        pushRef(tok);
      }
    });

    return { refs: refs, count: refs.length, prefixSet: Object.keys(prefixes) };
  }

  function splitCsvLine(line) {
    var out = [];
    var cur = '';
    var inQuotes = false;
    for (var i = 0; i < line.length; i += 1) {
      var ch = line.charAt(i);
      if (ch === '"') {
        if (inQuotes && line.charAt(i + 1) === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function splitBomRow(line) {
    if (line.indexOf('\t') !== -1) {
      return line.split('\t').map(function (c) { return c.trim().replace(/^["']|["']$/g, ''); });
    }
    if (line.indexOf('|') !== -1) {
      return line.split('|').map(function (c) { return c.trim().replace(/^["']|["']$/g, ''); });
    }
    if (line.indexOf(',') !== -1) {
      return splitCsvLine(line);
    }
    if (/\s{2,}/.test(line)) {
      return line.trim().split(/\s{2,}/);
    }
    return line.trim().split(/\s+/);
  }

  function looksLikeRefCell(cell) {
    var c = String(cell || '').trim().toUpperCase();
    if (!c) return false;
    var parts = c.split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) return false;
    return parts.every(function (p) {
      return /^[A-Z]{1,3}\d{1,4}(?:\s*[-–]\s*[A-Z]{0,3}\d{1,4})?$/.test(p);
    });
  }

  function looksLikePinCell(cell) {
    var c = String(cell || '').trim().toUpperCase();
    if (!c || c.length < 4) return false;
    return /^([MD]55342|30313[3-8]|30326[1-6]|FRSM\d{4}|CDR\d{2}|M32535|CWR\d{2}|M123|M39003|M39014|M32700|CSR\d{2}|CKR\d{2}|RN[CR]\d{2}|RWR\d{2}|RLR\d{2}|GRM|GCM|CL\d{2}|VJ\d{4}|CRCW|ERJ|RC\d{4}|T491)/.test(c);
  }

  function parseBomText(rawText) {
    var lines = String(rawText || '').replace(/\r/g, '').split('\n');
    var entries = [];
    var headerMap = null;

    lines.forEach(function (rawLine, idx) {
      var trimmed = rawLine.trim();
      if (!trimmed || trimmed.charAt(0) === '#') return;
      var cells = splitBomRow(trimmed).filter(function (c) { return c !== ''; });
      if (!cells.length) return;

      if (!entries.length && !headerMap) {
        var joinedLower = cells.join(' ').toLowerCase();
        if (/\b(refdes|reference|part\s*number|partnumber|mpn|pin|qty|quantity)\b/.test(joinedLower) && !cells.some(looksLikePinCell)) {
          headerMap = { refIdx: -1, pnIdx: -1, qtyIdx: -1 };
          cells.forEach(function (h, hi) {
            var hl = h.toLowerCase();
            if (/ref/.test(hl) && headerMap.refIdx === -1) headerMap.refIdx = hi;
            else if (/(part|pn|mpn|pin)/.test(hl) && headerMap.pnIdx === -1) headerMap.pnIdx = hi;
            else if (/qty|quant/.test(hl) && headerMap.qtyIdx === -1) headerMap.qtyIdx = hi;
          });
          return;
        }
      }

      var refDesRaw = '';
      var partNumber = '';
      var qtyExplicit = null;

      if (headerMap && headerMap.pnIdx !== -1 && cells[headerMap.pnIdx]) {
        partNumber = cells[headerMap.pnIdx].trim();
        if (headerMap.refIdx !== -1 && cells[headerMap.refIdx]) refDesRaw = cells[headerMap.refIdx].trim();
        if (headerMap.qtyIdx !== -1 && /^\d{1,4}$/.test(cells[headerMap.qtyIdx])) qtyExplicit = Number(cells[headerMap.qtyIdx]);
      } else {
        cells.forEach(function (cell) {
          if (!partNumber && looksLikePinCell(cell)) {
            partNumber = cell.trim();
          } else if (/^\d{1,4}$/.test(cell) && qtyExplicit === null && cells.length > 1) {
            qtyExplicit = Number(cell);
          } else if (!refDesRaw && looksLikeRefCell(cell) && cells.length > 1) {
            refDesRaw = cell.trim();
          } else if (!partNumber) {
            partNumber = cell.trim();
          } else if (!refDesRaw && looksLikeRefCell(cell)) {
            refDesRaw = cell.trim();
          }
        });
      }

      if (!partNumber && cells.length) partNumber = cells[0].trim();
      var exp = expandRefDesList(refDesRaw);
      var qty = qtyExplicit !== null ? Math.max(1, qtyExplicit) : (exp.count || 1);

      entries.push({
        lineNo: idx + 1,
        raw: trimmed,
        partNumber: partNumber.toUpperCase().replace(/\s+/g, ''),
        refDesRaw: refDesRaw ? refDesRaw.toUpperCase() : '—',
        refs: exp.refs,
        prefixSet: exp.prefixSet,
        qtyExplicit: qtyExplicit,
        qty: qty
      });
    });

    return entries;
  }

  /* ========================================================================
   * 2. Part Number Decoders, Validators & Auto-Fix Suggestions
   * ======================================================================== */

  function parseEia3CodePf(code) {
    var c = String(code || '').toUpperCase();
    var rM = /^(\d)R(\d)$/.exec(c);
    if (rM) return Number(rM[1] + '.' + rM[2]);
    if (/^R\d{2}$/.test(c)) return Number('0.' + c.slice(1));
    if (/^\d{3}$/.test(c)) {
      var sig = Number(c.slice(0, 2));
      var exp = Number(c.charAt(2));
      if (exp === 9) return sig * 0.1;
      return sig * Math.pow(10, exp);
    }
    return null;
  }

  function parseEia4CodeOhms(code) {
    var c = String(code || '').toUpperCase();
    var rM = /^(\d*)R(\d*)$/.exec(c);
    if (rM) return Number((rM[1] || '0') + '.' + (rM[2] || '0'));
    if (/^\d{4}$/.test(c)) {
      return Number(c.slice(0, 3)) * Math.pow(10, Number(c.charAt(3)));
    }
    return null;
  }

  function parseCommercialOhms(tok) {
    var s = String(tok || '').toUpperCase().replace(/L$/, '');
    var rkm = /^(\d+)([RKM])(\d*)$/.exec(s);
    if (rkm) {
      var mult = rkm[2] === 'M' ? 1e6 : (rkm[2] === 'K' ? 1e3 : 1);
      var num = Number(rkm[1] + (rkm[3] ? ('.' + rkm[3]) : ''));
      return isFinite(num) && num > 0 ? Number((num * mult).toPrecision(4)) : null;
    }
    if (/^\d{4}$/.test(s)) return Number(s.slice(0, 3)) * Math.pow(10, Number(s.charAt(3)));
    if (/^\d{3}$/.test(s)) return Number(s.slice(0, 2)) * Math.pow(10, Number(s.charAt(2)));
    return null;
  }

  function decode55342Detailed(clean, opts, deps) {
    var api = deps.ResDatasheet;
    var errors = [];
    var warnings = [];
    var prefix = clean.slice(0, 6);
    var tcr = clean.charAt(6) || '';
    var slash = clean.slice(7, 9) || '';
    var term = clean.charAt(9) || '';
    var valCode = clean.slice(10, 14) || '';
    var level = clean.charAt(14) || '';
    var pkg = clean.slice(15) || '';

    var validTcrs = { E: '±25 ppm/°C (Thin Film)', H: '±50 ppm/°C (Thin Film)', K: '±100 ppm/°C (Thick Film)', M: '±300 ppm/°C (Thick Film)' };
    if (!validTcrs[tcr]) {
      errors.push('Invalid TCR characteristic "' + (tcr || '?') + '". Valid MIL-PRF-55342 codes: E, H, K, M.');
    }

    var caseObj = null;
    if (api && api.RES_CASES) {
      for (var i = 0; i < api.RES_CASES.length; i += 1) {
        if (api.RES_CASES[i].family === '55342' && api.RES_CASES[i].slash === slash) {
          caseObj = api.RES_CASES[i];
          break;
        }
      }
    }
    if (!caseObj) {
      errors.push('Invalid slash sheet "' + (slash || '?') + '". Valid MIL-PRF-55342 slash sheets: 01–12.');
    }

    var validTerms = { B: 'Wraparound SnPb/Ni', C: 'Pre-tinned SnPb/Ni', T: 'Space SnPb (100% Grp A)', W: 'Wire-bondable Au', U: 'Epoxy Pt/Pd/Ag', G: 'Au over Ni' };
    if (!validTerms[term]) {
      errors.push('Invalid termination code "' + (term || '?') + '". Valid codes: B, C, T, W, U, G.');
    }

    var letterMap = {
      A: [0.1, 1], B: [0.1, 1e3], C: [0.1, 1e6],
      D: [1, 1],   E: [1, 1e3],   F: [1, 1e6],
      G: [2, 1],   H: [2, 1e3],   T: [2, 1e6],
      J: [5, 1],   K: [5, 1e3],   L: [5, 1e6],
      M: [10, 1],  N: [10, 1e3],  P: [10, 1e6]
    };
    var ohms = null;
    var tolPct = null;
    if (valCode.length !== 4) {
      errors.push('Value/tolerance code "' + valCode + '" must be 4 characters (e.g. 10E0, 499E, 1B00).');
    } else {
      var lIdx = -1;
      var lCh = '';
      var badChar = false;
      for (var j = 0; j < 4; j += 1) {
        var ch = valCode.charAt(j);
        if (ch >= 'A' && ch <= 'Z') {
          if (lIdx !== -1) badChar = true;
          lIdx = j;
          lCh = ch;
        } else if (ch < '0' || ch > '9') {
          badChar = true;
        }
      }
      if (badChar || lIdx === -1 || !letterMap[lCh]) {
        errors.push('Malformed 4-character resistance/tolerance code "' + valCode + '".');
      } else {
        var info = letterMap[lCh];
        tolPct = info[0];
        var bef = valCode.slice(0, lIdx);
        var aft = valCode.slice(lIdx + 1);
        var scaled = lIdx === 3 ? Number(bef) : (lIdx === 0 ? Number('0.' + aft) : Number(bef + '.' + aft));
        if (!isFinite(scaled) || scaled <= 0) {
          errors.push('Resistance code "' + valCode + '" decodes to zero/invalid resistance.');
        } else {
          ohms = Number((scaled * info[1]).toPrecision(4));
        }
      }
    }

    var validLevels = { C: 'Non-ER', M: 'ER 1.0%', P: 'ER 0.1%', R: 'ER 0.01%', S: 'ER 0.001%', T: 'Space Level T' };
    if (!validLevels[level]) {
      errors.push('Invalid or missing failure-rate level "' + (level || '?') + '". Valid codes: C, M, P, R, S, T.');
    }
    if (pkg && !/^(T1|TR|WS|W|S|U)$/.test(pkg)) {
      errors.push('Unrecognized packaging suffix "' + pkg + '".');
    }

    var tolFilmError = false;
    var rangeError = false;
    if (tolPct !== null && tolPct < 1 && (tcr === 'K' || tcr === 'M')) {
      tolFilmError = true;
      errors.push('Invalid configuration: ±' + tolPct + '% tolerance is not qualified on Thick Film "' + tcr + '" (requires Thin Film E or H).');
    }
    if (caseObj && ohms !== null && validTcrs[tcr]) {
      var isThin = tcr === 'E' || tcr === 'H';
      var lo = isThin ? caseObj.minOhmThin : caseObj.minOhmThick;
      var hi = isThin ? caseObj.maxOhmThin : caseObj.maxOhmThick;
      if (ohms < lo * 0.999 || ohms > hi * 1.001) {
        rangeError = true;
        errors.push('Out of QPL range: ' + fmtOhms(ohms) + ' exceeds ' + caseObj.id + ' (' + (isThin ? 'Thin' : 'Thick') + ' Film) qualified span [' + fmtOhms(lo) + ' – ' + fmtOhms(hi) + '].');
      }
    }

    if (opts.baseline === 'space') {
      if (level && level !== 'T' && level !== 'S') {
        warnings.push('Space baseline: reliability level "' + level + '" (' + (validLevels[level] || 'Unknown') + ') is below EEE-INST-002 L1 (requires T or S).');
      }
      if (term === 'W' || term === 'U') {
        warnings.push('Hybrid termination "' + term + '" (' + validTerms[term] + ') — verify assembly uses wire-bond/epoxy rather than SMT solder.');
      }
    }

    // Auto-Fix suggestions
    var suggestedFix = null;
    if (tolFilmError && caseObj && validTerms[term] && valCode.length === 4 && validLevels[level]) {
      suggestedFix = {
        pin: prefix + 'E' + slash + term + valCode + level + pkg,
        reason: 'Switch Thick Film ' + tcr + ' to Thin Film E (±25 ppm/°C) for ±' + tolPct + '% tolerance'
      };
    } else if (rangeError && api && api.RES_CASES && api.buildRes55342Pin && ohms !== null) {
      var targetTcr = tcr;
      var isThinCand = targetTcr === 'E' || targetTcr === 'H';
      var foundAlt = null;
      for (var ai = 0; ai < api.RES_CASES.length; ai += 1) {
        var ac = api.RES_CASES[ai];
        if (ac.family !== '55342') continue;
        var aLo = isThinCand ? ac.minOhmThin : ac.minOhmThick;
        var aHi = isThinCand ? ac.maxOhmThin : ac.maxOhmThick;
        if (ohms >= aLo * 0.999 && ohms <= aHi * 1.001) { foundAlt = ac; break; }
      }
      if (!foundAlt && tolPct >= 1) {
        targetTcr = 'K';
        for (var ak = 0; ak < api.RES_CASES.length; ak += 1) {
          var ack = api.RES_CASES[ak];
          if (ack.family === '55342' && ohms >= ack.minOhmThick * 0.999 && ohms <= ack.maxOhmThick * 1.001) { foundAlt = ack; break; }
        }
      }
      if (foundAlt) {
        var altBuilt = api.buildRes55342Pin({
          caseId: foundAlt.id,
          tcr: targetTcr,
          term: validTerms[term] ? term : 'T',
          ohms: ohms,
          tolPct: tolPct || 1,
          level: validLevels[level] ? level : 'T',
          pkg: pkg
        });
        suggestedFix = {
          pin: altBuilt.pin,
          reason: 'Move to ' + foundAlt.id + ' (' + targetTcr + ') where ' + fmtOhms(ohms) + ' is QPL-qualified'
        };
      }
    } else if (errors.length === 0 && opts.baseline === 'space' && level !== 'T' && level !== 'S') {
      suggestedFix = {
        pin: prefix + tcr + slash + term + valCode + 'T' + pkg,
        reason: 'Upgrade ER level "' + level + '" to Space Level T'
      };
    }

    var rCritNomOhm = caseObj ? (caseObj.vMax * caseObj.vMax) / (caseObj.p70Mw / 1000) : null;
    var isAbove2xRCrit = Boolean(caseObj && ohms !== null && rCritNomOhm && ohms > 2 * rCritNomOhm);

    var desc = 'RES, CHIP, ' +
      (ohms !== null ? fmtOhms(ohms) : '?? Ω') + ', ' +
      (tolPct !== null ? ('±' + tolPct + '%') : '±?%') + ', ' +
      (caseObj ? (caseObj.p70Mw + ' mW, ' + caseObj.vMax + ' V') : '?? mW') + ', ' +
      (validTcrs[tcr] || ('TCR ' + tcr)) + ', ' +
      (caseObj ? (caseObj.id + ' (' + prefix.charAt(0) + '55342/' + slash + ')') : ('55342/' + slash)) + ', ' +
      'Term ' + (term || '?') + ', Level ' + (level || '?');

    return {
      ok: errors.length === 0,
      commodity: 'resistor',
      family: 'MIL-PRF-55342',
      spec: 'MIL-PRF-55342' + (slash ? ('/' + slash) : ''),
      caseId: caseObj ? caseObj.id : null,
      valueNum: ohms,
      valueUnit: 'ohm',
      voltage: caseObj ? caseObj.vMax : null,
      tolPct: tolPct,
      level: level,
      term: term,
      isHybridTerm: term === 'W' || term === 'U',
      isSpacePedigree: level === 'T' || level === 'S',
      isAbove2xRCrit: isAbove2xRCrit,
      rCritNomOhm: rCritNomOhm ? Math.round(rCritNomOhm) : null,
      builderCfg: (caseObj && ohms !== null && validTcrs[tcr]) ? {
        caseId: caseObj.id,
        tcr: tcr,
        term: validTerms[term] ? term : 'T',
        ohms: ohms,
        tolPct: tolPct || 1,
        level: validLevels[level] ? level : 'T',
        pkg: pkg
      } : null,
      suggestedFix: suggestedFix,
      description: desc,
      errors: errors,
      warnings: warnings
    };
  }

  function decodeCdrPin(clean, opts) {
    var errors = [];
    var warnings = [];
    var m = /^(CDR(?:0[1-6]|3[1-5]))(B[PX])([0-9R]{3})([ABCDEF])([BCDFGJKM])([ZUWMSN])([MPRS])([A-Z0-9]{0,2})$/.exec(clean);
    if (!m) {
      errors.push('Malformed MIL-PRF-55681 CDR part number. Expected e.g. CDR31BX103AKSS (Style + Dielectric + 3-digit Cap + Voltage + Tol + Term + ER Level).');
      return {
        ok: false, commodity: 'capacitor', family: 'MIL-PRF-55681', spec: 'MIL-PRF-55681',
        caseId: null, valueNum: null, valueUnit: 'pf', voltage: null, tolPct: null, level: null, term: null,
        isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
        description: 'CAP, CERAMIC MLCC, MIL-PRF-55681 (Malformed PIN)',
        errors: errors, warnings: warnings
      };
    }

    var style = m[1];
    var diel = m[2];
    var capCode = m[3];
    var vCode = m[4];
    var tolCode = m[5];
    var term = m[6];
    var level = m[7];
    var tail = m[8] || '';

    var pf = parseEia3CodePf(capCode);
    var vMap = { A: 50, B: 100, C: 200, D: 300, E: 500, F: 1000 };
    var volt = vMap[vCode] || null;
    var tolMap = { B: 0.1, C: 0.25, D: 0.5, F: 1, G: 2, J: 5, K: 10, M: 20 };
    var tolPct = tolMap[tolCode];

    var styleOrder = ['CDR31', 'CDR32', 'CDR33', 'CDR34', 'CDR35'];
    var styleMap = {
      CDR01: { size: '0805', bpMax: 220, bxMax: 4700 },
      CDR02: { size: '1805', bpMax: 680, bxMax: 22000 },
      CDR03: { size: '1808', bpMax: 3300, bxMax: 68000 },
      CDR04: { size: '1812', bpMax: 5600, bxMax: 180000 },
      CDR05: { size: '1825', bpMax: 10000, bxMax: 330000 },
      CDR06: { size: '2225', bpMax: 15000, bxMax: 470000 },
      CDR31: { size: '0805', bpMax: 680, bxMax: 18000 },
      CDR32: { size: '1206', bpMax: 2200, bxMax: 68000 },
      CDR33: { size: '1210', bpMax: 3300, bxMax: 100000 },
      CDR34: { size: '1812', bpMax: 10000, bxMax: 220000 },
      CDR35: { size: '1825', bpMax: 22000, bxMax: 470000 }
    };
    var stInfo = styleMap[style];

    var capExceeded = false;
    if (pf === null) errors.push('Invalid 3-character EIA capacitance code "' + capCode + '".');
    if (diel === 'BP' && tolCode === 'M') {
      errors.push('Invalid configuration: ±20% (M) tolerance is not valid for BP (C0G) dielectric.');
    }
    if (stInfo && pf !== null) {
      var maxAllowed = diel === 'BP' ? stInfo.bpMax : stInfo.bxMax;
      if (pf > maxAllowed * 1.05) {
        capExceeded = true;
        errors.push('Out of QPL range: ' + fmtCapPf(pf) + ' exceeds ' + style + ' (' + stInfo.size + ') ' + diel + ' max (' + fmtCapPf(maxAllowed) + ').');
      }
    }
    if (opts.baseline === 'space' && level !== 'S' && level !== 'R') {
      warnings.push('Space baseline: MIL-PRF-55681 ER level "' + level + '" is below recommended Level S (0.001%/1khr).');
    }

    var suggestedFix = null;
    if (capExceeded && pf !== null) {
      for (var si = 0; si < styleOrder.length; si += 1) {
        var candStyle = styleOrder[si];
        var candMax = diel === 'BP' ? styleMap[candStyle].bpMax : styleMap[candStyle].bxMax;
        if (pf <= candMax * 1.05) {
          suggestedFix = {
            pin: candStyle + diel + capCode + vCode + tolCode + term + level + tail,
            reason: 'Upsize to ' + candStyle + ' (' + styleMap[candStyle].size + ') for ' + fmtCapPf(pf) + ' ' + diel
          };
          break;
        }
      }
    } else if (errors.length === 0 && opts.baseline === 'space' && level !== 'S') {
      suggestedFix = {
        pin: style + diel + capCode + vCode + tolCode + term + 'S' + tail,
        reason: 'Upgrade MIL-PRF-55681 ER level to S (0.001%/1khr)'
      };
    }

    return {
      ok: errors.length === 0,
      commodity: 'capacitor',
      family: 'MIL-PRF-55681',
      spec: 'MIL-PRF-55681',
      caseId: stInfo ? stInfo.size : style,
      valueNum: pf,
      valueUnit: 'pf',
      voltage: volt,
      tolPct: tolPct,
      level: level,
      term: term,
      isHybridTerm: false,
      isSpacePedigree: level === 'S',
      suggestedFix: suggestedFix,
      description: 'CAP, CERAMIC MLCC, ' + (pf !== null ? fmtCapPf(pf) : '??') + ', ±' + tolPct + '%, ' + volt + ' V, ' + diel + ', ' + style + ' (' + (stInfo ? stInfo.size : '') + '), Term ' + term + ', Level ' + level,
      errors: errors,
      warnings: warnings
    };
  }

  function decodeM32535Pin(clean, opts) {
    var errors = [];
    var warnings = [];
    var m = /^M32535(\d{2})([EBGMU])(\d?[ZYXWABCD])([0-9R]{3})([FGJKM])([ZUWMLR])([TSMC])([A-Z0-9]{0,2})$/.exec(clean);
    if (!m) {
      errors.push('Malformed MIL-PRF-32535 PIN. Expected e.g. M3253504E2A104KRTB (M32535 + Slash + Diel + Volt + Cap + Tol + Term + Level).');
      return {
        ok: false, commodity: 'capacitor', family: 'MIL-PRF-32535', spec: 'MIL-PRF-32535',
        caseId: null, valueNum: null, valueUnit: 'pf', voltage: null, tolPct: null, level: null, term: null,
        isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
        description: 'CAP, CERAMIC MLCC, MIL-PRF-32535 (Malformed PIN)',
        errors: errors, warnings: warnings
      };
    }

    var slash = m[1];
    var dielCode = m[2];
    var voltTok = m[3].slice(-1);
    var capCode = m[4];
    var tolCode = m[5];
    var term = m[6];
    var level = m[7];
    var tail = m[8] || '';

    var slashMap = { '01': '0402', '02': '0603', '03': '0603', '04': '0805', '05': '0805', '06': '1206', '07': '1210', '08': '1812', '09': '2220', '10': '2225' };
    var dielMap = { E: 'BP/C0G', B: 'BX', M: 'X7R', G: 'X7R-BME', U: 'BR' };
    var vMap = { Z: 10, Y: 16, X: 25, W: 50, A: 50, B: 100, C: 200, D: 500 };
    var tolMap = { F: 1, G: 2, J: 5, K: 10, M: 20 };

    var size = slashMap[slash];
    var pf = parseEia3CodePf(capCode);
    var volt = vMap[voltTok] || null;
    var tolPct = tolMap[tolCode];

    if (!size) errors.push('Unknown MIL-PRF-32535 slash sheet "/' + slash + '".');
    if (pf === null) errors.push('Invalid capacitance code "' + capCode + '".');
    if (dielCode === 'E' && tolCode === 'M') errors.push('Invalid configuration: ±20% (M) tolerance on BP/C0G (E).');
    if (opts.baseline === 'space' && level !== 'T' && level !== 'S') {
      warnings.push('Space baseline: MIL-PRF-32535 screening "' + level + '" is below Space Level T.');
    }

    var suggestedFix = null;
    if (errors.length === 0 && opts.baseline === 'space' && level !== 'T' && level !== 'S') {
      suggestedFix = {
        pin: 'M32535' + slash + dielCode + m[3] + capCode + tolCode + term + 'T' + tail,
        reason: 'Upgrade MIL-PRF-32535 screening to Space Level T'
      };
    }

    return {
      ok: errors.length === 0,
      commodity: 'capacitor',
      family: 'MIL-PRF-32535',
      spec: 'MIL-PRF-32535/' + slash,
      caseId: size || ('/' + slash),
      valueNum: pf,
      valueUnit: 'pf',
      voltage: volt,
      tolPct: tolPct,
      level: level,
      term: term,
      isHybridTerm: false,
      isSpacePedigree: level === 'T' || level === 'S',
      suggestedFix: suggestedFix,
      description: 'CAP, CERAMIC MLCC, ' + (pf !== null ? fmtCapPf(pf) : '??') + ', ±' + tolPct + '%, ' + volt + ' V, ' + (dielMap[dielCode] || dielCode) + ', ' + (size || ('/' + slash)) + ' (32535/' + slash + '), Level ' + level,
      errors: errors,
      warnings: warnings
    };
  }

  function decodeCwrPin(clean, opts) {
    var errors = [];
    var warnings = [];
    var m = /^(CWR(?:06|09|11|19|26|29))([CDFHJKMN])([BCHK])([0-9R]{3})([JKM])([A-HX])?([BCDMPRST])([ABCZ])?([A-Z0-9]{0,2})$/.exec(clean);
    if (!m) {
      errors.push('Malformed MIL-PRF-55365 CWR tantalum PIN. Expected e.g. CWR11HK106KBA (Style + Volt + Term + Cap + Tol + [Case] + ER + Surge).');
      return {
        ok: false, commodity: 'capacitor', family: 'MIL-PRF-55365', spec: 'MIL-PRF-55365',
        caseId: null, valueNum: null, valueUnit: 'pf', voltage: null, tolPct: null, level: null, term: null,
        isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
        description: 'CAP, TANTALUM MnO2, MIL-PRF-55365 (Malformed PIN)',
        errors: errors, warnings: warnings
      };
    }

    var style = m[1];
    var vMap = { C: 4, D: 6, F: 10, H: 15, J: 20, K: 25, M: 35, N: 50 };
    var volt = vMap[m[2]];
    var term = m[3];
    var pf = parseEia3CodePf(m[4]);
    var tolMap = { J: 5, K: 10, M: 20 };
    var tolPct = tolMap[m[5]];
    var caseChar = m[6] || '';
    var level = m[7];
    var surge = m[8] || '';

    if (pf === null) errors.push('Invalid capacitance code "' + m[4] + '".');
    if (opts.baseline === 'space') {
      if (level !== 'T' && level !== 'S') {
        warnings.push('Space baseline: CWR ER level "' + level + '" is below Space Level T/S.');
      }
      if (!surge || surge === 'Z') {
        warnings.push('Space baseline: Specify Weibull/Surge option A, B, or C (10 cycles -55/+85°C) for MnO2 tantalum.');
      }
    }

    var suggestedFix = null;
    if (errors.length === 0 && opts.baseline === 'space' && ((level !== 'T' && level !== 'S') || !surge || surge === 'Z')) {
      suggestedFix = {
        pin: style + m[2] + term + m[4] + m[5] + caseChar + 'T' + (surge && surge !== 'Z' ? surge : 'A'),
        reason: 'Upgrade to Space Level T with Weibull Surge Option ' + (surge && surge !== 'Z' ? surge : 'A')
      };
    }

    return {
      ok: errors.length === 0,
      commodity: 'capacitor',
      family: 'MIL-PRF-55365',
      spec: 'MIL-PRF-55365',
      caseId: caseChar ? (style + '-' + caseChar) : style,
      valueNum: pf,
      valueUnit: 'pf',
      voltage: volt,
      tolPct: tolPct,
      level: level,
      term: term,
      isHybridTerm: false,
      isSpacePedigree: level === 'T' || level === 'S',
      suggestedFix: suggestedFix,
      description: 'CAP, TANTALUM MnO2, ' + (pf !== null ? fmtCapPf(pf) : '??') + ', ±' + tolPct + '%, ' + volt + ' V, ' + style + (caseChar ? (' Case ' + caseChar) : '') + ', Term ' + term + ', Level ' + level + (surge ? (', Surge ' + surge) : ''),
      errors: errors,
      warnings: warnings
    };
  }

  function decodeAxialMilRes(clean, opts) {
    var m55182 = /^(RN[CR])(50|55|60|65|70)([HJKE])(\d{4}|[0-9R]{4})([BCDF])([MPRST])$/.exec(clean);
    if (m55182) {
      var ohms = parseEia4CodeOhms(m55182[4]);
      var wMap = { '50': '0.05 W', '55': '0.1 W', '60': '0.125 W', '65': '0.25 W', '70': '0.5 W' };
      var tcrMap = { H: '±50 ppm/°C', J: '±25 ppm/°C', K: '±100 ppm/°C', E: '±25 ppm/°C' };
      var tolMap = { B: 0.1, C: 0.25, D: 0.5, F: 1 };
      var lvl = m55182[6];
      var warn = [];
      if (opts.baseline === 'space' && lvl !== 'S' && lvl !== 'T') {
        warn.push('Space baseline: MIL-PRF-55182 ER level "' + lvl + '" is below recommended Level S/T.');
      }
      return {
        ok: true, commodity: 'resistor', family: 'MIL-PRF-55182', spec: 'MIL-PRF-55182',
        caseId: m55182[1] + m55182[2], valueNum: ohms, valueUnit: 'ohm', voltage: 200,
        tolPct: tolMap[m55182[5]], level: lvl, term: 'Axial',
        isHybridTerm: false, isSpacePedigree: lvl === 'S' || lvl === 'T',
        suggestedFix: (opts.baseline === 'space' && lvl !== 'S' && lvl !== 'T')
          ? { pin: clean.slice(0, -1) + 'S', reason: 'Upgrade MIL-PRF-55182 ER level to S' }
          : null,
        description: 'RES, AXIAL HERMETIC METAL FILM, ' + fmtOhms(ohms) + ', ±' + tolMap[m55182[5]] + '%, ' + wMap[m55182[2]] + ', ' + tcrMap[m55182[3]] + ', ' + m55182[1] + m55182[2] + ', Level ' + lvl,
        errors: [], warnings: warn
      };
    }

    var m39007 = /^(RWR)(71|74|78|80|81|82|84|89)([SN])(\d{4}|[0-9R]{4})([BDFJ])([MPRS])$/.exec(clean);
    if (m39007) {
      var ohmsW = parseEia4CodeOhms(m39007[4]);
      var wwMap = { '71': '2 W', '74': '5 W', '78': '10 W', '80': '2 W', '81': '1 W', '82': '1.5 W', '84': '7 W', '89': '3 W' };
      var wTol = { B: 0.1, D: 0.5, F: 1, J: 5 };
      return {
        ok: true, commodity: 'resistor', family: 'MIL-PRF-39007', spec: 'MIL-PRF-39007',
        caseId: 'RWR' + m39007[2], valueNum: ohmsW, valueUnit: 'ohm', voltage: 250,
        tolPct: wTol[m39007[5]], level: m39007[6], term: 'Axial',
        isHybridTerm: false, isSpacePedigree: m39007[6] === 'S',
        suggestedFix: null,
        description: 'RES, AXIAL WIREWOUND POWER, ' + fmtOhms(ohmsW) + ', ±' + wTol[m39007[5]] + '%, ' + wwMap[m39007[2]] + ', RWR' + m39007[2] + (m39007[3] === 'N' ? ' Non-Inductive' : '') + ', Level ' + m39007[6],
        errors: [], warnings: []
      };
    }

    var m39017 = /^(RLR)(05|07|20|32)C(\d{3})([FG])([MPRS])$/.exec(clean);
    if (m39017) {
      var ohmsL = parseEia3CodePf(m39017[3]);
      var lW = { '05': '0.125 W', '07': '0.25 W', '20': '0.5 W', '32': '1 W' };
      var lTol = { F: 1, G: 2 };
      return {
        ok: true, commodity: 'resistor', family: 'MIL-PRF-39017', spec: 'MIL-PRF-39017',
        caseId: 'RLR' + m39017[2], valueNum: ohmsL, valueUnit: 'ohm', voltage: 200,
        tolPct: lTol[m39017[4]], level: m39017[5], term: 'Axial',
        isHybridTerm: false, isSpacePedigree: m39017[5] === 'S',
        suggestedFix: null,
        description: 'RES, AXIAL INSULATED FILM, ' + fmtOhms(ohmsL) + ', ±' + lTol[m39017[4]] + '%, ' + lW[m39017[2]] + ', RLR' + m39017[2] + ', Level ' + m39017[5],
        errors: [], warnings: []
      };
    }
    return null;
  }

  function decodeMurataCap(clean) {
    var m = /^(G[RC]M)(\d{2})[0-9A-Z](R7|5C|R6|7U|B1)(1[ACEHJ]|2[ACEG])([0-9R]{3})([FGJKM])/.exec(clean);
    if (!m) return null;
    var sizeMap = { '03': '0201', '15': '0402', '18': '0603', '21': '0805', '31': '1206', '32': '1210' };
    var slashMap = { '0402': '01', '0603': '03', '0805': '04', '1206': '06', '1210': '07' };
    var dielMap = { R7: 'X7R', '5C': 'C0G (NP0)', R6: 'X5R', '7U': 'U2J', B1: 'B' };
    var vMap = { '1A': 10, '1C': 16, '1E': 25, '1H': 50, '2A': 100, '2C': 200, '2E': 250 };
    var v32Map = { 10: 'Z', 16: 'Y', 25: 'X', 50: 'A', 100: 'B', 200: 'C' };
    var tolMap = { F: 1, G: 2, J: 5, K: 10, M: 20 };

    var size = sizeMap[m[2]] || m[2];
    var diel = dielMap[m[3]] || m[3];
    var volt = vMap[m[4]] || 50;
    var pf = parseEia3CodePf(m[5]);
    var tolPct = tolMap[m[6]] || 10;

    var suggestedFix = null;
    if (slashMap[size] && v32Map[volt] && pf !== null) {
      var d32 = m[3] === '5C' ? 'E' : 'M';
      suggestedFix = {
        pin: 'M32535' + slashMap[size] + d32 + '1' + v32Map[volt] + m[5] + m[6] + 'ZT',
        reason: 'Replace Commercial COTS with MIL-PRF-32535 QPL equivalent (' + size + ', ' + volt + 'V)'
      };
    }

    return {
      ok: true,
      commodity: 'capacitor',
      family: 'Commercial COTS (Murata)',
      spec: m[1] === 'GCM' ? 'AEC-Q200' : 'COTS',
      caseId: size,
      valueNum: pf,
      valueUnit: 'pf',
      voltage: volt,
      tolPct: tolPct,
      level: 'COTS',
      term: 'Sn',
      isHybridTerm: false,
      isSpacePedigree: false,
      suggestedFix: suggestedFix,
      description: 'CAP, COTS MLCC (' + m[1] + '), ' + (pf !== null ? fmtCapPf(pf) : '??') + ', ±' + tolPct + '%, ' + volt + ' V, ' + diel + ', ' + size + ' — Non-QPL',
      errors: [],
      warnings: ['Non-QPL Commercial COTS capacitor (' + m[1] + '): lacks MIL-PRF screening and uses pure-Sn terminations (tin whisker risk).']
    };
  }

  function decodeCommercialRes(clean, deps) {
    var size = null;
    var ohms = null;
    var tolPct = 1;
    var mCrcw = /^CRCW(\d{4})([0-9RKMG]+)([FGJ])/.exec(clean);
    var mRc = /^RC(\d{4})([FGJ])R(?:-\d{2})?([0-9RKMG]+)/.exec(clean);
    var mErj = /^ERJ-?([2368])E([FGJ])([0-9R]{3,4})/.exec(clean);
    var tolMap = { F: 1, G: 2, J: 5 };

    if (mCrcw) {
      size = mCrcw[1];
      ohms = parseCommercialOhms(mCrcw[2]);
      tolPct = tolMap[mCrcw[3]] || 1;
    } else if (mRc) {
      size = mRc[1];
      tolPct = tolMap[mRc[2]] || 1;
      ohms = parseCommercialOhms(mRc[3]);
    } else if (mErj) {
      size = { '2': '0402', '3': '0603', '6': '0805', '8': '1206' }[mErj[1]] || '0603';
      tolPct = tolMap[mErj[2]] || 1;
      ohms = parseCommercialOhms(mErj[3]);
    } else {
      return null;
    }

    var suggestedFix = null;
    var api = deps.ResDatasheet;
    if (api && api.buildRes55342Pin && ohms) {
      var qplCase = 'RM' + size;
      var qplPin = api.buildRes55342Pin({
        caseId: qplCase,
        tcr: tolPct <= 1 ? 'H' : 'K',
        term: 'T',
        ohms: ohms,
        tolPct: tolPct,
        level: 'T'
      });
      suggestedFix = {
        pin: qplPin.pin,
        reason: 'Replace Commercial COTS with MIL-PRF-55342 QPL Space Level T equivalent'
      };
    }

    return {
      ok: true,
      commodity: 'resistor',
      family: 'Commercial COTS',
      spec: 'COTS',
      caseId: size,
      valueNum: ohms,
      valueUnit: 'ohm',
      voltage: null,
      tolPct: tolPct,
      level: 'COTS',
      term: 'Sn',
      isHybridTerm: false,
      isSpacePedigree: false,
      suggestedFix: suggestedFix,
      description: 'RES, COTS CHIP, ' + (ohms ? fmtOhms(ohms) : '?? Ω') + ', ±' + tolPct + '%, ' + size + ' (' + clean + ') — Non-QPL',
      errors: [],
      warnings: ['Non-QPL Commercial COTS resistor: lacks MIL-PRF-55342 screening and uses pure-Sn terminations.']
    };
  }

  function validatePartNumber(rawPin, opts, deps) {
    var o = opts || {};
    var baseline = o.baseline || 'space';
    var d = resolveDeps(deps);
    var clean = String(rawPin || '').trim().toUpperCase().replace(/\s+/g, '');

    if (!clean) {
      return {
        ok: false, commodity: 'unknown', family: 'Unknown', spec: '—',
        caseId: null, valueNum: null, valueUnit: null, voltage: null, tolPct: null, level: null, term: null,
        isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
        description: 'Empty part number', errors: ['Missing part number.'], warnings: []
      };
    }

    if (/^[MD]55342/.test(clean)) return decode55342Detailed(clean, { baseline: baseline }, d);

    if (/^(30313[3-8]|30326[1-6]|FRSM\d{4})/.test(clean)) {
      var vpg = d.ResAdvanced && typeof d.ResAdvanced.decodeResistorPin === 'function'
        ? d.ResAdvanced.decodeResistorPin(clean, d.ResDatasheet)
        : null;
      if (vpg && vpg.ok) {
        var vErrors = [];
        var vWarn = vpg.warnings ? vpg.warnings.slice() : [];
        if (!vpg.inQplRange) {
          vErrors.push('Out of datasheet range: ' + fmtOhms(vpg.ohms) + ' is outside ' + vpg.caseObj.id + ' Foil span [' + fmtOhms(vpg.caseObj.minOhmFoil) + ' – ' + fmtOhms(vpg.caseObj.maxOhmFoil) + '].');
        }
        return {
          ok: vErrors.length === 0,
          commodity: 'resistor',
          family: vpg.family === 'vpg_frsm' ? 'VPG FRSM Z1-Foil' : 'VPG 30313x Z-Foil',
          spec: vpg.specLabel,
          caseId: vpg.caseObj.id,
          valueNum: vpg.ohms,
          valueUnit: 'ohm',
          voltage: vpg.caseObj.vMax,
          tolPct: vpg.tolPct,
          level: vpg.level,
          term: vpg.term,
          isHybridTerm: false,
          isSpacePedigree: vpg.level === 'T' || vpg.level === 'S',
          builderCfg: { caseId: vpg.caseObj.id, tcr: 'Z', term: 'T', ohms: vpg.ohms, tolPct: vpg.tolPct, level: vpg.level, pkg: vpg.pkg || '' },
          suggestedFix: null,
          description: 'RES, CHIP, BULK METAL® FOIL, ' + fmtOhms(vpg.ohms) + ', ±' + vpg.tolPct + '%, ' + vpg.caseObj.p70Mw + ' mW, ' + vpg.caseObj.vMax + ' V, ±0.2 ppm/°C, ' + vpg.caseObj.id + ', Level ' + vpg.level,
          errors: vErrors,
          warnings: vWarn
        };
      }
      return {
        ok: false, commodity: 'resistor', family: 'VPG Foil', spec: 'VPG Bulk Metal® Foil',
        caseId: null, valueNum: null, valueUnit: 'ohm', voltage: null, tolPct: null, level: null, term: null,
        isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
        description: 'RES, CHIP, VPG FOIL (Malformed PIN)',
        errors: [vpg && vpg.error ? vpg.error : 'Malformed VPG Foil part number.'], warnings: []
      };
    }

    var axial = decodeAxialMilRes(clean, { baseline: baseline });
    if (axial) return axial;

    if (/^CDR/.test(clean)) return decodeCdrPin(clean, { baseline: baseline });
    if (/^M32535/.test(clean)) return decodeM32535Pin(clean, { baseline: baseline });
    if (/^CWR/.test(clean)) return decodeCwrPin(clean, { baseline: baseline });

    if (/^M123A/.test(clean)) {
      var m123Cap = /([0-9R]{3})([FGJKM])/.exec(clean.slice(8));
      var pf123 = m123Cap ? parseEia3CodePf(m123Cap[1]) : null;
      return {
        ok: true, commodity: 'capacitor', family: 'MIL-PRF-123', spec: 'MIL-PRF-123',
        caseId: 'M123', valueNum: pf123, valueUnit: 'pf', voltage: null, tolPct: null, level: 'S', term: 'Z',
        isHybridTerm: false, isSpacePedigree: true, suggestedFix: null,
        description: 'CAP, CERAMIC SPACE-QUALIFIED, ' + (pf123 ? fmtCapPf(pf123) + ', ' : '') + 'MIL-PRF-123 High-Rel',
        errors: [], warnings: []
      };
    }
    if (/^(M39003|CSR)/.test(clean)) {
      return {
        ok: true, commodity: 'capacitor', family: 'MIL-PRF-39003', spec: 'MIL-PRF-39003',
        caseId: 'AXIAL', valueNum: null, valueUnit: 'pf', voltage: null, tolPct: null, level: 'S', term: 'S',
        isHybridTerm: false, isSpacePedigree: true, suggestedFix: null,
        description: 'CAP, AXIAL HERMETIC TANTALUM, MIL-PRF-39003 (' + clean + ')',
        errors: [], warnings: []
      };
    }
    if (/^(M39014|CKR)/.test(clean)) {
      return {
        ok: true, commodity: 'capacitor', family: 'MIL-PRF-39014', spec: 'MIL-PRF-39014',
        caseId: 'RADIAL', valueNum: null, valueUnit: 'pf', voltage: null, tolPct: null, level: 'R', term: 'S',
        isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
        description: 'CAP, MOLDED CERAMIC, MIL-PRF-39014 (' + clean + ')',
        errors: [], warnings: baseline === 'space' ? ['Space baseline: MIL-PRF-39014 is typically replaced by MIL-PRF-123 or MIL-PRF-32535 for NASA L1 flight.'] : []
      };
    }
    if (/^M32700/.test(clean)) {
      return {
        ok: true, commodity: 'capacitor', family: 'MIL-PRF-32700', spec: 'MIL-PRF-32700',
        caseId: 'POLY-TANT', valueNum: null, valueUnit: 'pf', voltage: null, tolPct: null, level: 'M', term: 'C',
        isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
        description: 'CAP, POLYMER TANTALUM, MIL-PRF-32700 (' + clean + ')',
        errors: [], warnings: baseline === 'space' ? ['Space baseline: MIL-PRF-32700 polymer tantalum requires program-specific approval (humidity/vacuum derating).'] : []
      };
    }

    var murata = decodeMurataCap(clean);
    if (murata) return murata;

    var commRes = decodeCommercialRes(clean, d);
    if (commRes) return commRes;

    if (/^(CL\d{2}|VJ\d{4}|T491)/.test(clean)) {
      return {
        ok: true, commodity: 'capacitor', family: 'Commercial COTS', spec: 'COTS',
        caseId: null, valueNum: null, valueUnit: 'pf', voltage: null, tolPct: null, level: 'COTS', term: 'Sn',
        isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
        description: 'CAP, COMMERCIAL COTS (' + clean + ') — Non-QPL',
        errors: [],
        warnings: ['Non-QPL Commercial COTS capacitor: lacks MIL-PRF screening and may have pure-Sn terminations (tin whisker risk).']
      };
    }

    return {
      ok: false, commodity: 'unknown', family: 'Unrecognized', spec: '—',
      caseId: null, valueNum: null, valueUnit: null, voltage: null, tolPct: null, level: null, term: null,
      isHybridTerm: false, isSpacePedigree: false, suggestedFix: null,
      description: 'Unrecognized part number format (currently supports MIL/VPG/COTS Capacitors & Resistors)',
      errors: ['Unrecognized PIN "' + clean + '". Verify prefix or format.'],
      warnings: []
    };
  }

  /* ========================================================================
   * 3. Board-Level BOM Validator, Trap Detector & Health Score
   * ======================================================================== */

  function validateBom(rawText, opts, deps) {
    var o = opts || {};
    var baseline = o.baseline || 'space';
    var d = resolveDeps(deps);
    var parsed = parseBomText(rawText);

    var rows = parsed.map(function (entry) {
      var val = validatePartNumber(entry.partNumber, { baseline: baseline }, d);
      var rowErrors = val.errors.slice();
      var rowWarnings = val.warnings.slice();

      if (entry.prefixSet.length && val.commodity !== 'unknown') {
        var hasR = entry.prefixSet.some(function (p) { return p === 'R' || p === 'RN' || p === 'RT'; });
        var hasC = entry.prefixSet.some(function (p) { return p === 'C'; });
        if (val.commodity === 'resistor' && hasC && !hasR) {
          rowErrors.push('RefDes mismatch: Capacitor RefDes ("' + entry.refDesRaw + '") assigned to a Resistor PN.');
        } else if (val.commodity === 'capacitor' && hasR && !hasC) {
          rowErrors.push('RefDes mismatch: Resistor RefDes ("' + entry.refDesRaw + '") assigned to a Capacitor PN.');
        }
      }
      if (entry.qtyExplicit !== null && entry.refs.length > 0 && entry.qtyExplicit !== entry.refs.length) {
        rowWarnings.push('Qty mismatch: Qty=' + entry.qtyExplicit + ' does not match ' + entry.refs.length + ' RefDes (' + entry.refs.join(', ') + ').');
      }

      var Qpl = d.QplSupplyRisk;
      var qplSupply = Qpl && typeof Qpl.assessQplSupplyRisk === 'function'
        ? Qpl.assessQplSupplyRisk(entry.partNumber, val, d)
        : { supplierCount: null, suppliers: [], isSingleSource: false, riskLevel: 'unverified', specMatched: '', note: '' };
      var obsMap = o.obsolescenceNotes || null;
      var obsKey = Qpl && typeof Qpl.normalizePartKey === 'function'
        ? Qpl.normalizePartKey(entry.partNumber)
        : String(entry.partNumber || '').toUpperCase().replace(/\s+/g, '');
      var obsolescenceNote = obsMap ? (obsMap[obsKey] || null) : (Qpl && typeof Qpl.getNote === 'function' ? Qpl.getNote(entry.partNumber) : null);

      if (qplSupply.isSingleSource) {
        rowWarnings.push('Single-source QPL risk: ' + (qplSupply.note || '1 qualified vendor only — verify allocation or dual-source option.'));
      }
      if (obsolescenceNote && obsolescenceNote.status && obsolescenceNote.status !== 'active') {
        var obsLabel = (Qpl && Qpl.STATUS_META && Qpl.STATUS_META[obsolescenceNote.status])
          ? Qpl.STATUS_META[obsolescenceNote.status].label
          : obsolescenceNote.status.toUpperCase();
        var obsMsg = '[' + obsLabel + ']' + (obsolescenceNote.refId ? ' ' + obsolescenceNote.refId : '') +
          (obsolescenceNote.note ? ': ' + obsolescenceNote.note : '');
        if (obsolescenceNote.status === 'pcn') {
          rowWarnings.push(obsMsg);
        } else {
          rowErrors.push(obsMsg);
        }
      }

      var status = rowErrors.length ? 'error' : (rowWarnings.length ? 'warning' : 'valid');
      return {
        lineNo: entry.lineNo,
        raw: entry.raw,
        refDesRaw: entry.refDesRaw,
        refs: entry.refs,
        prefixSet: entry.prefixSet,
        qtyExplicit: entry.qtyExplicit,
        qty: entry.qty,
        partNumber: entry.partNumber,
        status: status,
        commodity: val.commodity,
        family: val.family,
        spec: val.spec,
        caseId: val.caseId,
        valueNum: val.valueNum,
        valueUnit: val.valueUnit,
        voltage: val.voltage,
        tolPct: val.tolPct,
        level: val.level,
        term: val.term,
        isHybridTerm: val.isHybridTerm,
        isSpacePedigree: val.isSpacePedigree,
        isAbove2xRCrit: Boolean(val.isAbove2xRCrit),
        rCritNomOhm: val.rCritNomOhm || null,
        qplSupply: qplSupply,
        obsolescenceNote: obsolescenceNote,
        builderCfg: val.builderCfg || null,
        suggestedFix: val.suggestedFix || null,
        description: val.description,
        errors: rowErrors,
        warnings: rowWarnings
      };
    });

    var traps = [];

    // 1. Duplicate RefDes
    var refMap = Object.create(null);
    rows.forEach(function (r) {
      r.refs.forEach(function (ref) {
        if (!refMap[ref]) refMap[ref] = [];
        refMap[ref].push(r);
      });
    });
    var dupRefs = Object.keys(refMap).filter(function (ref) { return refMap[ref].length > 1; });
    if (dupRefs.length) {
      traps.push({
        id: 'duplicate_refdes',
        severity: 'error',
        title: 'Duplicate Circuit Reference(s): ' + dupRefs.join(', '),
        detail: dupRefs.map(function (ref) {
          return ref + ' appears on lines ' + refMap[ref].map(function (x) { return x.lineNo + ' (' + x.partNumber + ')'; }).join(' & ');
        }).join('; '),
        advice: 'Each RefDes must map to exactly one BOM line item. Merge identical lines or rename conflicting references.'
      });
    }

    // 2. RefDes / Commodity mismatch
    var refMismatchRows = rows.filter(function (r) {
      return r.errors.some(function (e) { return e.indexOf('RefDes mismatch:') === 0; });
    });
    if (refMismatchRows.length) {
      traps.push({
        id: 'refdes_commodity_mismatch',
        severity: 'error',
        title: 'RefDes vs. Commodity Mismatch (' + refMismatchRows.length + ' line' + (refMismatchRows.length > 1 ? 's' : '') + ')',
        detail: refMismatchRows.map(function (r) { return 'Line ' + r.lineNo + ' (' + r.refDesRaw + ' → ' + r.partNumber + ')'; }).join('; '),
        advice: 'Verify schematic Netlist/BOM export column alignment—a resistor PN has a C* RefDes or a capacitor PN has an R* RefDes.'
      });
    }

    // 3. Qty vs RefDes count mismatch
    var qtyMismatchRows = rows.filter(function (r) {
      return r.warnings.some(function (w) { return w.indexOf('Qty mismatch:') === 0; });
    });
    if (qtyMismatchRows.length) {
      traps.push({
        id: 'qty_refdes_mismatch',
        severity: 'warning',
        title: 'Qty vs. RefDes Count Mismatch (' + qtyMismatchRows.length + ' line' + (qtyMismatchRows.length > 1 ? 's' : '') + ')',
        detail: qtyMismatchRows.map(function (r) { return 'Line ' + r.lineNo + ' (' + r.partNumber + ': Qty ' + r.qtyExplicit + ' vs ' + r.refs.length + ' refs)'; }).join('; '),
        advice: 'Reconcile BOM quantity against expanded RefDes count before procurement.'
      });
    }

    // 4. Duplicate exact PN across lines
    var pnRows = Object.create(null);
    rows.forEach(function (r) {
      if (!r.partNumber) return;
      if (!pnRows[r.partNumber]) pnRows[r.partNumber] = [];
      pnRows[r.partNumber].push(r);
    });
    var dupPins = Object.keys(pnRows).filter(function (pn) { return pnRows[pn].length > 1; });
    if (dupPins.length) {
      traps.push({
        id: 'duplicate_pin_row',
        severity: 'warning',
        title: 'Split BOM Lines for Identical Part Number (' + dupPins.length + ' PN' + (dupPins.length > 1 ? 's' : '') + ')',
        detail: dupPins.map(function (pn) {
          return pn + ' on lines ' + pnRows[pn].map(function (x) { return x.lineNo; }).join(', ');
        }).join('; '),
        advice: 'Use "Consolidate BOM" to merge identical part numbers onto a single BOM line.'
      });
    }

    // 5. Redundant values & 6. Voltage diversity
    var valGroups = Object.create(null);
    rows.forEach(function (r) {
      if (r.valueNum === null || !r.valueUnit) return;
      var key = r.commodity + '|' + r.valueUnit + '|' + Number(r.valueNum.toPrecision(4));
      if (!valGroups[key]) valGroups[key] = [];
      valGroups[key].push(r);
    });
    Object.keys(valGroups).forEach(function (key) {
      var grp = valGroups[key];
      var uniquePns = Object.create(null);
      var uniqueVolts = Object.create(null);
      grp.forEach(function (x) {
        uniquePns[x.partNumber] = true;
        if (x.commodity === 'capacitor' && x.voltage) uniqueVolts[x.voltage] = true;
      });
      var pnList = Object.keys(uniquePns);
      var voltList = Object.keys(uniqueVolts);
      var sample = grp[0];
      var vLabel = sample.valueUnit === 'ohm' ? fmtOhms(sample.valueNum) : fmtCapPf(sample.valueNum);
      if (pnList.length > 1) {
        traps.push({
          id: 'redundant_value',
          severity: 'warning',
          title: 'Redundant Value Across Multiple PNs: ' + vLabel + ' (' + pnList.length + ' variants)',
          detail: pnList.join(' vs. '),
          advice: 'Standardize on one common ' + vLabel + ' part number where voltage/TCR/tolerance allow.'
        });
      }
      if (voltList.length > 1) {
        traps.push({
          id: 'voltage_diversity',
          severity: 'warning',
          title: 'Voltage Rating Diversity for ' + vLabel + ' (' + voltList.join('V / ') + 'V)',
          detail: grp.map(function (x) { return x.partNumber + ' (' + x.voltage + 'V)'; }).join(' vs. '),
          advice: 'Consolidate to the higher voltage rating (' + Math.max.apply(null, voltList.map(Number)) + 'V) to cut reel count and gain DC-bias margin.'
        });
      }
    });

    // 7. Near-value proliferation
    function checkNearValues(commodity, minRatio, maxRatio, fmtFn) {
      var items = [];
      var seenVal = Object.create(null);
      rows.forEach(function (r) {
        if (r.commodity !== commodity || r.valueNum === null) return;
        var k = Number(r.valueNum.toPrecision(4));
        if (!seenVal[k]) {
          seenVal[k] = { val: k, pn: r.partNumber };
          items.push(seenVal[k]);
        }
      });
      items.sort(function (a, b) { return a.val - b.val; });
      var pairs = [];
      for (var i = 0; i < items.length - 1; i += 1) {
        var diffPct = ((items[i + 1].val - items[i].val) / items[i].val) * 100;
        if (diffPct >= minRatio && diffPct <= maxRatio) {
          pairs.push(fmtFn(items[i].val) + ' (' + items[i].pn + ') vs ' + fmtFn(items[i + 1].val) + ' (' + items[i + 1].pn + ', +' + diffPct.toFixed(1) + '%)');
        }
      }
      if (pairs.length) {
        traps.push({
          id: 'near_value_proliferation',
          severity: 'info',
          title: 'Near-Value Proliferation (' + commodity + ')',
          detail: pairs.join('; '),
          advice: 'Check whether adjacent values can be unified to a single standard value.'
        });
      }
    }
    checkNearValues('resistor', 0.5, 3.5, fmtOhms);
    checkNearValues('capacitor', 5, 15, fmtCapPf);

    // 8. Mixed pedigree & 9. Mixed terminations
    var hasSpace = rows.some(function (r) { return r.isSpacePedigree; });
    var lowerRows = rows.filter(function (r) { return r.commodity !== 'unknown' && !r.isSpacePedigree; });
    if (hasSpace && lowerRows.length) {
      traps.push({
        id: 'mixed_pedigree',
        severity: 'warning',
        title: 'Mixed Screening Pedigree on Board (' + lowerRows.length + ' non-Space line' + (lowerRows.length > 1 ? 's' : '') + ')',
        detail: lowerRows.map(function (r) { return r.partNumber + ' (' + (r.level || r.family) + ')'; }).join(', '),
        advice: 'Board mixes Space Level T/S parts with lower-grade ER/Non-ER/COTS parts.'
      });
    }

    var hasHybrid = rows.some(function (r) { return r.isHybridTerm; });
    var hasSmt = rows.some(function (r) { return r.commodity !== 'unknown' && !r.isHybridTerm && r.term; });
    if (hasHybrid && hasSmt) {
      traps.push({
        id: 'mixed_termination',
        severity: 'warning',
        title: 'Mixed SMT Solder & Hybrid Wire-Bond/Epoxy Terminations',
        detail: rows.filter(function (r) { return r.isHybridTerm; }).map(function (r) { return r.partNumber + ' (Term ' + r.term + ')'; }).join(', '),
        advice: 'Hybrid terminations (W/U) cannot go through standard SnPb reflow profiles.'
      });
    }

    // 10. Missing RefDes when other rows have them
    var withRefs = rows.filter(function (r) { return r.refs.length > 0; });
    var withoutRefs = rows.filter(function (r) { return r.refs.length === 0; });
    if (withRefs.length > 0 && withoutRefs.length > 0) {
      traps.push({
        id: 'missing_refdes',
        severity: 'info',
        title: 'Missing Circuit References on ' + withoutRefs.length + ' BOM Line(s)',
        detail: withoutRefs.map(function (r) { return 'Line ' + r.lineNo + ' (' + r.partNumber + ')'; }).join(', '),
        advice: 'Add RefDes tags to all BOM lines for complete schematic-to-BOM traceability.'
      });
    }

    // 11. Critical Resistance Voltage-Limited Notice
    var highOhmicRows = rows.filter(function (r) { return r.isAbove2xRCrit; });
    if (highOhmicRows.length) {
      traps.push({
        id: 'critical_resistance_notice',
        severity: 'info',
        title: 'High-Ohmic Resistors Above 2× R_crit (' + highOhmicRows.length + ' line' + (highOhmicRows.length > 1 ? 's' : '') + ')',
        detail: highOhmicRows.map(function (r) { return r.partNumber + ' (' + fmtOhms(r.valueNum) + ' > 2× ' + fmtOhms(r.rCritNomOhm) + ')'; }).join('; '),
        advice: 'Above R_crit = V_max²/P, usable power is voltage-limited (V_der²/R < P_der). Inspect in Resistors 55342 tab.'
      });
    }

    // 12. Single-Source QPL Supplier Risk
    var singleSrcRows = rows.filter(function (r) { return r.qplSupply && r.qplSupply.isSingleSource; });
    if (singleSrcRows.length) {
      traps.push({
        id: 'single_source_qpl',
        severity: 'warning',
        title: 'Single-Source QPL Risk (' + singleSrcRows.length + ' line' + (singleSrcRows.length > 1 ? 's' : '') + ')',
        detail: singleSrcRows.map(function (r) {
          var vName = r.qplSupply.suppliers[0] ? r.qplSupply.suppliers[0].name : '1 QPL vendor';
          return r.partNumber + ' (' + vName + ')';
        }).join('; '),
        advice: 'Carry strategic buffer stock, verify foundry allocation, or qualify a dual-source alternate.'
      });
    }

    // 13. GIDEP / PCN / LTB Obsolescence Alerts
    var obsFlagRows = rows.filter(function (r) {
      return r.obsolescenceNote && r.obsolescenceNote.status && r.obsolescenceNote.status !== 'active';
    });
    if (obsFlagRows.length) {
      var hasSevereObs = obsFlagRows.some(function (r) { return r.obsolescenceNote.status !== 'pcn'; });
      traps.push({
        id: 'obsolescence_gidep_alert',
        severity: hasSevereObs ? 'error' : 'warning',
        title: 'GIDEP / PCN / LTB Supply Chain Alert (' + obsFlagRows.length + ' line' + (obsFlagRows.length > 1 ? 's' : '') + ')',
        detail: obsFlagRows.map(function (r) {
          var st = String(r.obsolescenceNote.status || '').toUpperCase();
          return r.partNumber + ' [' + st + (r.obsolescenceNote.refId ? ' ' + r.obsolescenceNote.refId : '') + ']';
        }).join('; '),
        advice: 'Execute DMSMS / Last-Time Buy (LTB) lifetime procurement, GIDEP containment disposition, or alternate redesign.'
      });
    }

    var totalParts = rows.reduce(function (s, r) { return s + r.qty; }, 0);
    var validCount = rows.filter(function (r) { return r.status === 'valid'; }).length;
    var warningCount = rows.filter(function (r) { return r.status === 'warning'; }).length;
    var errorCount = rows.filter(function (r) { return r.status === 'error'; }).length;
    var unparsedCount = rows.filter(function (r) { return r.commodity === 'unknown'; }).length;
    var resistorCount = rows.filter(function (r) { return r.commodity === 'resistor'; }).length;
    var capacitorCount = rows.filter(function (r) { return r.commodity === 'capacitor'; }).length;
    var errorTrapCount = traps.filter(function (t) { return t.severity === 'error'; }).length;
    var warnTrapCount = traps.filter(function (t) { return t.severity === 'warning'; }).length;

    var healthScore = rows.length
      ? clamp(Math.round(100 - errorCount * 14 - warningCount * 4 - errorTrapCount * 12 - warnTrapCount * 5), 0, 100)
      : 100;
    var grade = healthScore >= 90 ? 'A' : (healthScore >= 80 ? 'B' : (healthScore >= 70 ? 'C' : (healthScore >= 60 ? 'D' : 'F')));

    return {
      baseline: baseline,
      rows: rows,
      traps: traps,
      summary: {
        totalLines: rows.length,
        totalParts: totalParts,
        validCount: validCount,
        warningCount: warningCount,
        errorCount: errorCount,
        unparsedCount: unparsedCount,
        resistorCount: resistorCount,
        capacitorCount: capacitorCount,
        trapCount: traps.length,
        errorTrapCount: errorTrapCount,
        warnTrapCount: warnTrapCount,
        healthScore: healthScore,
        grade: grade
      }
    };
  }

  /* ========================================================================
   * 4. Consolidation, CSV, Markdown & Vector PDF Exporters
   * ======================================================================== */

  function csvCell(v) {
    var s = String(v === undefined || v === null ? '' : v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function buildConsolidatedBomCsv(report, opts) {
    var rpt = report || { rows: [] };
    var applyFixes = Boolean(opts && opts.applyFixes);
    var buckets = Object.create(null);
    var order = [];

    rpt.rows.forEach(function (r) {
      var pn = (applyFixes && r.suggestedFix && r.suggestedFix.pin) ? r.suggestedFix.pin : r.partNumber;
      if (!pn) return;
      if (!buckets[pn]) {
        buckets[pn] = { pn: pn, refs: [], seenRef: Object.create(null), qty: 0 };
        order.push(pn);
      }
      var b = buckets[pn];
      b.qty += r.qty;
      r.refs.forEach(function (ref) {
        if (!b.seenRef[ref]) {
          b.seenRef[ref] = true;
          b.refs.push(ref);
        }
      });
    });

    var lines = ['RefDes,Part Number,Qty'];
    order.forEach(function (pn) {
      var b = buckets[pn];
      var refStr = b.refs.length ? b.refs.join(', ') : '—';
      lines.push([refStr, b.pn, b.qty].map(csvCell).join(','));
    });
    return lines.join('\n');
  }

  function exportBomValidationCsv(report) {
    var rpt = report || { rows: [] };
    var lines = ['Line,RefDes,Qty,Part Number,Commodity,Status,QPL Suppliers,GIDEP/PCN/LTB,Engineering Description,Findings,Suggested Fix'];
    rpt.rows.forEach(function (r) {
      var findings = r.errors.concat(r.warnings).join(' | ') || 'OK';
      var fix = r.suggestedFix ? r.suggestedFix.pin : '';
      var qplTxt = r.qplSupply && r.qplSupply.supplierCount !== null
        ? (r.qplSupply.isSingleSource ? 'SINGLE-SOURCE (' + (r.qplSupply.suppliers[0] ? r.qplSupply.suppliers[0].name : '1') + ')' : r.qplSupply.supplierCount + ' QPL')
        : '';
      var obsTxt = r.obsolescenceNote
        ? (String(r.obsolescenceNote.status || '').toUpperCase() + (r.obsolescenceNote.refId ? ' ' + r.obsolescenceNote.refId : '') + (r.obsolescenceNote.note ? ': ' + r.obsolescenceNote.note : ''))
        : '';
      lines.push([
        r.lineNo, r.refDesRaw, r.qty, r.partNumber, r.commodity, r.status.toUpperCase(), qplTxt, obsTxt, r.description, findings, fix
      ].map(csvCell).join(','));
    });
    return lines.join('\n');
  }

  function exportBomValidationMarkdown(report) {
    var rpt = report || { rows: [], traps: [], summary: {} };
    var sm = rpt.summary;
    var lines = [
      '# BOM Validation & Verification Report',
      '',
      '- **Health Score**: ' + (sm.healthScore || 0) + '/100 (Grade ' + (sm.grade || 'A') + ')',
      '- **Baseline**: ' + (rpt.baseline === 'space' ? 'Spaceflight (EEE-INST-002 L1)' : 'Hi-Rel Military'),
      '- **Lines / Total Qty**: ' + (sm.totalLines || 0) + ' / ' + (sm.totalParts || 0),
      '- **Valid / Warnings / Errors**: ' + (sm.validCount || 0) + ' / ' + (sm.warningCount || 0) + ' / ' + (sm.errorCount || 0),
      '- **Board Traps Detected**: ' + (sm.trapCount || 0),
      '',
      '## Board-Level Traps & Consolidation Findings',
      ''
    ];
    if (!rpt.traps.length) {
      lines.push('- No board-level BOM traps detected.');
    } else {
      rpt.traps.forEach(function (t) {
        lines.push('- **[' + t.severity.toUpperCase() + '] ' + t.title + '**: ' + t.detail + ' — *' + t.advice + '*');
      });
    }
    lines.push('', '## Decoded Engineering BOM', '', '| Line | RefDes (Qty) | Part Number | Status | QPL / Obsolescence | Engineering Description | Findings |', '| --- | --- | --- | --- | --- | --- | --- |');
    rpt.rows.forEach(function (r) {
      var f = r.errors.concat(r.warnings).join('; ') || 'OK';
      var qTxt = r.qplSupply && r.qplSupply.supplierCount !== null
        ? (r.qplSupply.isSingleSource ? 'SOLE QPL' : r.qplSupply.supplierCount + ' QPL')
        : '—';
      if (r.obsolescenceNote && r.obsolescenceNote.status !== 'active') {
        qTxt += ' · ' + String(r.obsolescenceNote.status).toUpperCase();
      }
      lines.push('| ' + r.lineNo + ' | ' + r.refDesRaw + ' (' + r.qty + ') | `' + r.partNumber + '` | ' + r.status.toUpperCase() + ' | ' + qTxt + ' | ' + r.description + ' | ' + f + ' |');
    });
    return lines.join('\n');
  }

  function buildBomValidationPdfBytes(report, PdfReportOverride) {
    var d = resolveDeps({ PdfReport: PdfReportOverride });
    var Pdf = d.PdfReport;
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var rpt = report || { rows: [], traps: [], summary: {} };
    var sm = rpt.summary || {};
    var dateStr = new Date().toISOString().slice(0, 10);
    var doc = Pdf.createPdfDoc({
      continuationTitle: 'BOM VALIDATION & VERIFICATION REPORT',
      continuationSub: 'Grade ' + (sm.grade || 'A') + ' (' + (sm.healthScore || 0) + '/100) | ' + dateStr
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;
    var pdfPlain = Pdf.pdfAsciiPlain;
    var wrapLines = Pdf.wrapLines;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 66, '#0f172a');
    doc.fillRect(0, 66, PAGE_W, 3, '#3b82f6');
    doc.drawText('ENGINEERING BOM VALIDATION & VERIFICATION REPORT', MARGIN, 25, 12.5, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain('Baseline: ' + (rpt.baseline === 'space' ? 'Spaceflight EEE-INST-002 L1' : 'Hi-Rel Military') + '  |  Health Score: ' + (sm.healthScore || 0) + '/100 (Grade ' + (sm.grade || 'A') + ')'), MARGIN, 42, 7.8, 'F1', '#cbd5e1', 'left');
    doc.drawText('Generated: ' + dateStr + '  |  Lines: ' + (sm.totalLines || 0) + '  |  Total Qty: ' + (sm.totalParts || 0) + '  |  Traps: ' + (sm.trapCount || 0), MARGIN, 55, 7.4, 'F1', '#94a3b8', 'left');
    doc.curY = 80;

    function addLine(txt, font, size, color) {
      var lns = wrapLines(pdfPlain(txt), CONTENT_W - 8, size || 8, font || 'F1');
      doc.ensureSpace(lns.length * (size + 3) + 4);
      lns.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + size, size, font || 'F1', color || '#1e293b', 'left');
        doc.curY += size + 3;
      });
    }

    doc.sectionHeader('1. Board-Level Traps & Consolidation Findings');
    if (!rpt.traps.length) {
      addLine('No board-level BOM traps detected.', 'F1', 8.0, '#047857');
    } else {
      rpt.traps.forEach(function (t) {
        addLine('[' + t.severity.toUpperCase() + '] ' + t.title + ': ' + t.detail, 'F2', 8.0, t.severity === 'error' ? '#b91c1c' : '#92400e');
        addLine('  Fix: ' + t.advice, 'F1', 7.4, '#475569');
      });
    }

    doc.sectionHeader('2. Decoded Engineering BOM & Configuration Audit');
    rpt.rows.forEach(function (r) {
      var stColor = r.status === 'error' ? '#b91c1c' : (r.status === 'warning' ? '#b45309' : '#047857');
      var qSuffix = r.qplSupply && r.qplSupply.isSingleSource ? ' [SOLE QPL]' : '';
      addLine('#' + r.lineNo + ' | ' + r.refDesRaw + ' (' + r.qty + ') | ' + r.partNumber + ' [' + r.status.toUpperCase() + ']' + qSuffix, 'F2', 7.8, stColor);
      addLine('  Desc: ' + r.description, 'F1', 7.3, '#1e293b');
      if (r.errors.length || r.warnings.length) {
        addLine('  Findings: ' + r.errors.concat(r.warnings).join('; '), 'F1', 7.2, '#475569');
      }
      if (r.suggestedFix) {
        addLine('  Suggested Fix: ' + r.suggestedFix.pin + ' (' + r.suggestedFix.reason + ')', 'F1', 7.2, '#1d4ed8');
      }
    });

    return doc.buildBytes();
  }

  /* ========================================================================
   * 5. Interactive UI
   * ======================================================================== */

  var SAMPLE_BOM = [
    'RefDes,Part Number,Qty',
    '"R1-R4",M55342H12T10E0T,4',
    'R5,303135-10K-T-T,1',
    'R6,M55342K12B10B0T,1',
    'R7,M55342H12T10E0T,1',
    'R8,M55342H12T9E76T,1',
    'C1,CDR31BX103AKSS,1',
    '"C2, C3",M3253504E2A104KRTB,2',
    'C4,M3253506B1B104KZTB,1',
    'C5,CWR11HK106KBA,1',
    'C6,M55342E07T49D9T,1',
    'C7,GRM188R71H104KA93D,1'
  ].join('\n');

  var BOMVAL_DRAFT_KEY = 'dla_bomval_draft_v1';

  function loadBomValDraft() {
    if (typeof localStorage === 'undefined') return null;
    try {
      var raw = localStorage.getItem(BOMVAL_DRAFT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function saveBomValDraft(text, baseline) {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(BOMVAL_DRAFT_KEY, JSON.stringify({
        version: 1,
        text: String(text || ''),
        baseline: baseline || 'space',
        updatedAt: new Date().toISOString()
      }));
    } catch (e) { /* quota/private mode ignore */ }
  }

  function clearBomValDraft() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(BOMVAL_DRAFT_KEY);
    } catch (e) { /* ignore */ }
  }

  var uiState = {
    initialized: false,
    baseline: 'space',
    filter: 'all',
    lastReport: null,
    pendingText: undefined,
    suppressDraftSave: false
  };

  function applyPinFixInTextarea(lineNo, oldPin, newPin) {
    var ta = document.getElementById('bomValInput');
    if (!ta) return;
    var lines = ta.value.replace(/\r/g, '').split('\n');
    var idx = lineNo - 1;
    if (lines[idx] !== undefined && lines[idx].toUpperCase().indexOf(oldPin) !== -1) {
      var re = new RegExp(oldPin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      lines[idx] = lines[idx].replace(re, newPin);
      ta.value = lines.join('\n');
      runValidationFromUi();
    }
  }

  function renderResults(report) {
    uiState.lastReport = report;
    var kpiWrap = document.getElementById('bomValKpis');
    var trapsWrap = document.getElementById('bomValTraps');
    var tbody = document.getElementById('bomValTableBody');
    var sm = report.summary;

    if (kpiWrap) {
      kpiWrap.textContent = '';
      var gradeCls = sm.healthScore >= 85 ? 'is-pass' : (sm.healthScore >= 65 ? 'is-marginal' : 'is-fail');
      [
        ['BOM Health', sm.healthScore + '/100 (Grade ' + sm.grade + ')', gradeCls],
        ['BOM Lines (Qty)', sm.totalLines + ' (' + sm.totalParts + ' pcs)', ''],
        ['Valid PINs', String(sm.validCount), sm.validCount === sm.totalLines ? 'is-pass' : ''],
        ['Config Warnings', String(sm.warningCount), sm.warningCount > 0 ? 'is-marginal' : ''],
        ['Config Errors', String(sm.errorCount), sm.errorCount > 0 ? 'is-fail' : 'is-pass'],
        ['Board Traps', String(sm.trapCount), sm.errorTrapCount > 0 ? 'is-fail' : (sm.warnTrapCount > 0 ? 'is-marginal' : 'is-pass')]
      ].forEach(function (k) {
        var card = el('div', 'mlcc-kpi');
        card.appendChild(el('span', null, k[0]));
        card.appendChild(el('strong', k[2], k[1]));
        kpiWrap.appendChild(card);
      });
    }

    if (trapsWrap) {
      trapsWrap.textContent = '';
      if (!report.rows.length) {
        trapsWrap.appendChild(el('p', 'tools-placeholder', 'Paste a BOM above, drop a .csv/.tsv file, or click "Load Sample BOM" to run engineering decoding and trap detection.'));
      } else if (!report.traps.length) {
        trapsWrap.appendChild(el('div', 'bomval-trap-card is-clean', '✓ No board-level BOM traps (duplicate RefDes, commodity mismatches, redundant values, or mixed pedigrees) detected.'));
      } else {
        var grid = el('div', 'bomval-trap-grid');
        report.traps.forEach(function (t) {
          var card = el('article', 'bomval-trap-card is-' + t.severity);
          var head = el('div', 'bomval-trap-head');
          head.appendChild(el('span', 'bomval-status-pill is-' + t.severity, t.severity.toUpperCase()));
          head.appendChild(el('strong', null, t.title));
          card.appendChild(head);
          card.appendChild(el('p', 'bomval-trap-detail', t.detail));
          card.appendChild(el('p', 'bomval-trap-advice', 'Fix: ' + t.advice));
          grid.appendChild(card);
        });
        trapsWrap.appendChild(grid);
      }
    }

    if (tbody) {
      tbody.textContent = '';
      report.rows.forEach(function (r) {
        if (uiState.filter === 'errors' && r.status !== 'error') return;
        if (uiState.filter === 'warnings' && r.status !== 'warning') return;
        if (uiState.filter === 'valid' && r.status !== 'valid') return;
        if (uiState.filter === 'resistors' && r.commodity !== 'resistor') return;
        if (uiState.filter === 'capacitors' && r.commodity !== 'capacitor') return;

        var tr = document.createElement('tr');
        tr.appendChild(el('td', null, String(r.lineNo)));
        tr.appendChild(el('td', null, r.refDesRaw + ' (' + r.qty + ')'));
        var pnTd = document.createElement('td');
        pnTd.appendChild(el('code', null, r.partNumber || '—'));
        if (r.builderCfg) {
          var inspBtn = el('button', 'export-button bomval-inspect-btn', 'Inspect →');
          inspBtn.type = 'button';
          inspBtn.addEventListener('click', function () {
            var resTab = document.getElementById('tab-resmatrix');
            if (resTab) resTab.click();
            var ready = (root.MilSpecFinderLoader && typeof root.MilSpecFinderLoader.whenTabReady === 'function')
              ? root.MilSpecFinderLoader.whenTabReady('tab-resmatrix')
              : Promise.resolve();
            Promise.resolve(ready).then(function () {
              if (root.ResDatasheet && typeof root.ResDatasheet.loadBuilderConfig === 'function') {
                root.ResDatasheet.loadBuilderConfig(r.builderCfg);
              }
            });
          });
          var actDiv = el('div', 'bomval-row-actions');
          actDiv.appendChild(inspBtn);
          pnTd.appendChild(actDiv);
        }
        if (r.qplSupply && r.qplSupply.supplierCount !== null) {
          pnTd.appendChild(el(
            'div',
            'qpl-supply-badge ' + (r.qplSupply.isSingleSource ? 'is-single-source' : 'is-multi-source'),
            r.qplSupply.isSingleSource
              ? ('Sole QPL: ' + (r.qplSupply.suppliers[0] ? r.qplSupply.suppliers[0].name : '1 vendor'))
              : (r.qplSupply.supplierCount + ' QPL (' + r.qplSupply.suppliers.map(function (s) { return s.code; }).join('/') + ')')
          ));
        }
        tr.appendChild(pnTd);

        var stTd = document.createElement('td');
        stTd.appendChild(el('span', 'bomval-status-pill is-' + r.status, r.status.toUpperCase()));
        tr.appendChild(stTd);

        tr.appendChild(el('td', 'bomval-desc', r.description));

        var fTd = document.createElement('td');
        if (!r.errors.length && !r.warnings.length) {
          fTd.appendChild(el('span', 'bomval-ok-txt', '✓ Valid configuration'));
        } else {
          var list = el('ul', 'bomval-findings-list');
          r.errors.forEach(function (e) { list.appendChild(el('li', 'is-error', '✖ ' + e)); });
          r.warnings.forEach(function (w) { list.appendChild(el('li', 'is-warning', '⚠ ' + w)); });
          fTd.appendChild(list);
        }
        if (r.suggestedFix) {
          var fixBox = el('div', 'bomval-fix-box');
          fixBox.appendChild(el('span', null, 'Suggested: '));
          fixBox.appendChild(el('code', null, r.suggestedFix.pin));
          var fixBtn = el('button', 'saved-link-add bomval-fix-btn', 'Apply Fix');
          fixBtn.type = 'button';
          fixBtn.title = r.suggestedFix.reason;
          fixBtn.addEventListener('click', function () {
            applyPinFixInTextarea(r.lineNo, r.partNumber, r.suggestedFix.pin);
          });
          fixBox.appendChild(fixBtn);
          fTd.appendChild(fixBox);
        }
        var dObs = resolveDeps({});
        if (dObs.QplSupplyRisk && r.partNumber) {
          var QplApi = dObs.QplSupplyRisk;
          var obsBar = el('div', 'gidep-note-bar');
          if (r.obsolescenceNote) {
            var oMeta = QplApi.STATUS_META[r.obsolescenceNote.status] || { label: r.obsolescenceNote.status, severity: 'warning' };
            obsBar.appendChild(el('span', 'gidep-status-badge is-' + oMeta.severity, oMeta.label + (r.obsolescenceNote.refId ? ' · ' + r.obsolescenceNote.refId : '')));
          }
          var obsBtn = el('button', 'export-button bomval-fix-btn gidep-toggle-btn', r.obsolescenceNote ? 'Edit GIDEP/LTB' : '+ GIDEP/LTB');
          obsBtn.type = 'button';
          var ed = el('div', 'gidep-inline-editor');
          ed.hidden = true;
          obsBtn.addEventListener('click', function () {
            ed.hidden = !ed.hidden;
            if (!ed.hidden && !ed.childElementCount) {
              var stSel = document.createElement('select');
              stSel.className = 'gidep-select';
              Object.keys(QplApi.STATUS_META).forEach(function (k) {
                var o = document.createElement('option');
                o.value = k;
                o.textContent = QplApi.STATUS_META[k].label;
                stSel.appendChild(o);
              });
              stSel.value = r.obsolescenceNote ? r.obsolescenceNote.status : 'gidep';
              var refIn = document.createElement('input');
              refIn.type = 'text';
              refIn.className = 'gidep-ref-input';
              refIn.placeholder = 'GIDEP / PCN / LTB ID';
              refIn.value = r.obsolescenceNote ? (r.obsolescenceNote.refId || '') : '';
              var txtIn = document.createElement('input');
              txtIn.type = 'text';
              txtIn.className = 'gidep-note-input';
              txtIn.placeholder = 'Obsolescence / containment note';
              txtIn.value = r.obsolescenceNote ? (r.obsolescenceNote.note || '') : '';
              var svBtn = el('button', 'saved-link-add gidep-save-btn', 'Save');
              svBtn.type = 'button';
              svBtn.addEventListener('click', function () {
                QplApi.saveNote(r.partNumber, { status: stSel.value, refId: refIn.value, note: txtIn.value });
                runValidationFromUi();
              });
              var clBtn = el('button', 'export-button gidep-clr-btn', 'Clear');
              clBtn.type = 'button';
              clBtn.addEventListener('click', function () {
                QplApi.deleteNote(r.partNumber);
                runValidationFromUi();
              });
              [stSel, refIn, txtIn, svBtn, clBtn].forEach(function (n) { ed.appendChild(n); });
            }
          });
          obsBar.appendChild(obsBtn);
          fTd.appendChild(obsBar);
          fTd.appendChild(ed);
        }
        tr.appendChild(fTd);
        tbody.appendChild(tr);
      });
    }
  }

  function runValidationFromUi() {
    var inp = document.getElementById('bomValInput');
    if (!inp) return;
    var rpt = validateBom(inp.value, { baseline: uiState.baseline });
    renderResults(rpt);
    if (!uiState.suppressDraftSave) {
      saveBomValDraft(inp.value, uiState.baseline);
    }
  }

  function loadBomText(text) {
    uiState.pendingText = String(text || '');
    var inp = typeof document !== 'undefined' ? document.getElementById('bomValInput') : null;
    if (inp) {
      inp.value = uiState.pendingText;
      uiState.pendingText = undefined;
      runValidationFromUi();
    }
    return true;
  }

  function getDossierSnapshot() {
    var report = uiState.lastReport;
    var draft = loadBomValDraft();
    if (!report && draft && typeof draft.text === 'string' && draft.text.trim()) {
      report = validateBom(draft.text, { baseline: draft.baseline || 'space' });
    }
    if (!report || !report.summary || !report.summary.totalLines) {
      return { hasData: false };
    }
    return {
      hasData: true,
      baseline: report.baseline || uiState.baseline || 'space',
      summary: report.summary,
      topFindings: (report.rows || []).filter(function (r) { return r.status !== 'valid'; }).slice(0, 8).map(function (r) {
        return {
          refDes: r.refDes || '',
          partNumber: r.partNumber || '',
          status: r.status || 'warning',
          message: (r.issues && r.issues[0]) || r.note || r.status
        };
      })
    };
  }

  function triggerDownload(content, mime, filename) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function initBomValidator() {
    if (typeof document === 'undefined') return;
    var rootEl = document.getElementById('bomValRoot');
    if (!rootEl) return;
    if (uiState.initialized) return;
    uiState.initialized = true;

    rootEl.textContent = '';

    var head = el('div', 'ipc-library-heading');
    var hLeft = el('div', null);
    hLeft.appendChild(el('p', 'eyebrow results-eyebrow', 'ENGINEERING BOM VERIFICATOR · CAPACITORS & RESISTORS'));
    hLeft.appendChild(el('h2', null, 'BOM Validator & Engineering Part Decoder'));
    hLeft.appendChild(el('p', null, 'Paste or drop any BOM (CSV, TSV, Excel, or space-delimited) to decode MIL/VPG/Axial/COTS Capacitor & Resistor PINs, catch invalid configurations with one-click fixes, and detect duplicate RefDes, commodity mismatches, and redundant values.'));
    head.appendChild(hLeft);

    var actions = el('div', 'section-export-actions');
    var sampleBtn = el('button', 'saved-link-add', 'Load Sample BOM');
    sampleBtn.id = 'bomValLoadSampleBtn';
    sampleBtn.type = 'button';

    var pdfBtn = el('button', 'saved-link-add', 'Export PDF');
    pdfBtn.id = 'bomValExportPdfBtn';
    pdfBtn.type = 'button';

    var consBtn = el('button', 'export-button', 'Consolidate BOM');
    consBtn.id = 'bomValConsolidateBtn';
    consBtn.type = 'button';

    var csvBtn = el('button', 'export-button', 'Export CSV');
    csvBtn.id = 'bomValExportCsvBtn';
    csvBtn.type = 'button';

    var mdBtn = el('button', 'export-button', 'Copy Markdown');
    mdBtn.id = 'bomValCopyMdBtn';
    mdBtn.type = 'button';

    actions.appendChild(sampleBtn);
    actions.appendChild(pdfBtn);
    actions.appendChild(consBtn);
    actions.appendChild(csvBtn);
    actions.appendChild(mdBtn);
    head.appendChild(actions);
    rootEl.appendChild(head);

    var ctrlRow = el('div', 'test-methods-controls bom-controls');
    var baseLbl = document.createElement('label');
    baseLbl.appendChild(el('span', null, 'Audit Baseline'));
    var baseSel = document.createElement('select');
    baseSel.id = 'bomValBaselineSelect';
    [
      ['space', 'Spaceflight — EEE-INST-002 L1 (Level T / S)'],
      ['military', 'Hi-Rel Military — Ground / Airborne (ER / QPL)']
    ].forEach(function (pair) {
      var opt = document.createElement('option');
      opt.value = pair[0];
      opt.textContent = pair[1];
      baseSel.appendChild(opt);
    });
    baseLbl.appendChild(baseSel);
    ctrlRow.appendChild(baseLbl);

    var filterWrap = el('div', 'bomval-filter-bar');
    [
      ['all', 'All Rows'],
      ['errors', 'Errors'],
      ['warnings', 'Warnings'],
      ['valid', 'Valid'],
      ['resistors', 'Resistors'],
      ['capacitors', 'Capacitors']
    ].forEach(function (pair) {
      var btn = el('button', 'export-button' + (pair[0] === uiState.filter ? ' is-active' : ''), pair[1]);
      btn.type = 'button';
      btn.setAttribute('data-bomval-filter', pair[0]);
      btn.addEventListener('click', function () {
        uiState.filter = pair[0];
        filterWrap.querySelectorAll('button').forEach(function (b) {
          b.classList.toggle('is-active', b.getAttribute('data-bomval-filter') === pair[0]);
        });
        if (uiState.lastReport) renderResults(uiState.lastReport);
      });
      filterWrap.appendChild(btn);
    });
    ctrlRow.appendChild(filterWrap);
    rootEl.appendChild(ctrlRow);

    var ta = document.createElement('textarea');
    ta.id = 'bomValInput';
    ta.className = 'scanner-textarea';
    ta.rows = 6;
    ta.placeholder = 'Paste or drag-and-drop a .csv/.tsv BOM (e.g. "R1-R4", M55342H12T10E0T, 4  or  C1, CDR31BX103AKSS)…';
    rootEl.appendChild(ta);

    var runRow = el('div', 'bomval-run-row');
    var runBtn = el('button', 'saved-link-add', 'Validate BOM');
    runBtn.id = 'bomValRunBtn';
    runBtn.type = 'button';
    var fileInp = document.createElement('input');
    fileInp.id = 'bomValFileInput';
    fileInp.type = 'file';
    fileInp.accept = '.csv,.tsv,.txt';
    fileInp.hidden = true;
    var upBtn = el('button', 'export-button', 'Upload CSV/TSV…');
    upBtn.type = 'button';
    upBtn.addEventListener('click', function () { fileInp.click(); });
    fileInp.addEventListener('change', function () {
      var f = fileInp.files && fileInp.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        ta.value = String(reader.result || '');
        runValidationFromUi();
      };
      reader.readAsText(f);
    });
    var clrBtn = el('button', 'export-button', 'Clear');
    clrBtn.type = 'button';
    var resetDraftBtn = el('button', 'export-button', 'Reset Draft');
    resetDraftBtn.id = 'bomValResetDraftBtn';
    resetDraftBtn.type = 'button';
    runRow.appendChild(runBtn);
    runRow.appendChild(upBtn);
    runRow.appendChild(fileInp);
    runRow.appendChild(clrBtn);
    runRow.appendChild(resetDraftBtn);
    rootEl.appendChild(runRow);

    var handoffBar = el('div', 'bom-handoff-bar');
    handoffBar.appendChild(el('span', 'bom-handoff-label', 'Send BOM \u2192'));
    var bomValStatus = el('span', 'bom-handoff-status');
    bomValStatus.id = 'bomValHandoffStatus';
    function makeHandoffBtn(id, label, target, targetName) {
      var b = el('button', 'export-button bom-handoff-btn', label);
      b.id = id;
      b.type = 'button';
      b.addEventListener('click', function () {
        var h = typeof window !== 'undefined' ? window.MilSpecBomHandoff : null;
        var txt = ta.value.trim();
        if (!h || !txt) {
          bomValStatus.textContent = txt ? 'Handoff helper unavailable.' : 'Enter or load a BOM first.';
          return;
        }
        h.sendTo(target, txt, 'bom-validator', 'bom-validator.csv');
        bomValStatus.textContent = 'Sent BOM \u2192 ' + targetName;
      });
      return b;
    }
    handoffBar.appendChild(makeHandoffBtn('bomValSendPedigreeBtn', 'Pedigree Audit', 'pedigree', 'Pedigree Audit'));
    handoffBar.appendChild(makeHandoffBtn('bomValSendCapBomBtn', 'Cap Consolidator', 'capbom', 'Cap Consolidator'));
    handoffBar.appendChild(makeHandoffBtn('bomValSendEcadBtn', 'ECAD Studio', 'ecad', 'ECAD Studio'));
    var loadActiveBtn = el('button', 'export-button bom-handoff-load-btn', 'Load Active BOM');
    loadActiveBtn.id = 'bomValLoadActiveBtn';
    loadActiveBtn.type = 'button';
    loadActiveBtn.addEventListener('click', function () {
      var h = typeof window !== 'undefined' ? window.MilSpecBomHandoff : null;
      var rec = h && h.load ? h.load() : null;
      if (!rec || !rec.text) {
        bomValStatus.textContent = 'No Active Project BOM stored yet.';
        return;
      }
      ta.value = rec.text;
      runValidationFromUi();
      bomValStatus.textContent = 'Loaded Active BOM (' + (rec.source || 'project') + ').';
    });
    handoffBar.appendChild(loadActiveBtn);
    handoffBar.appendChild(bomValStatus);
    rootEl.appendChild(handoffBar);

    ta.addEventListener('dragover', function (e) { e.preventDefault(); ta.classList.add('bomval-drop-active'); });
    ta.addEventListener('dragleave', function () { ta.classList.remove('bomval-drop-active'); });
    ta.addEventListener('drop', function (e) {
      e.preventDefault();
      ta.classList.remove('bomval-drop-active');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        ta.value = String(reader.result || '');
        runValidationFromUi();
      };
      reader.readAsText(f);
    });

    var kpis = el('div', 'precap-kpi-strip');
    kpis.id = 'bomValKpis';
    rootEl.appendChild(kpis);

    var traps = el('div', 'bomval-traps-wrap');
    traps.id = 'bomValTraps';
    rootEl.appendChild(traps);

    var tblWrap = el('div', 'table-wrap');
    var tbl = el('table', 'scanner-table');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['Line', 'RefDes (Qty)', 'Part Number', 'Status', 'Engineering Part Description', 'Configuration Checks & Findings'].forEach(function (h) {
      hr.appendChild(el('th', null, h));
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);
    var tbody = document.createElement('tbody');
    tbody.id = 'bomValTableBody';
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    rootEl.appendChild(tblWrap);

    sampleBtn.addEventListener('click', function () {
      ta.value = SAMPLE_BOM;
      runValidationFromUi();
    });
    runBtn.addEventListener('click', runValidationFromUi);
    clrBtn.addEventListener('click', function () {
      ta.value = '';
      runValidationFromUi();
    });
    baseSel.addEventListener('change', function () {
      uiState.baseline = baseSel.value;
      runValidationFromUi();
    });
    ta.addEventListener('input', runValidationFromUi);

    consBtn.addEventListener('click', function () {
      if (!uiState.lastReport || !uiState.lastReport.rows.length) return;
      ta.value = buildConsolidatedBomCsv(uiState.lastReport, { applyFixes: true });
      runValidationFromUi();
    });

    pdfBtn.addEventListener('click', function () {
      if (!uiState.lastReport) return;
      var bytes = buildBomValidationPdfBytes(uiState.lastReport);
      if (bytes && bytes.length) {
        triggerDownload(bytes, 'application/pdf', 'bom-validation-report.pdf');
        var orig = pdfBtn.textContent;
        pdfBtn.textContent = '✓ Exported PDF';
        setTimeout(function () { pdfBtn.textContent = orig; }, 1400);
      }
    });

    csvBtn.addEventListener('click', function () {
      if (!uiState.lastReport) return;
      triggerDownload(exportBomValidationCsv(uiState.lastReport), 'text/csv;charset=utf-8', 'bom-validation-report.csv');
    });

    mdBtn.addEventListener('click', function () {
      if (!uiState.lastReport) return;
      var md = exportBomValidationMarkdown(uiState.lastReport);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md).catch(function () {});
      }
      var orig = mdBtn.textContent;
      mdBtn.textContent = '✓ Copied MD';
      setTimeout(function () { mdBtn.textContent = orig; }, 1400);
    });

    resetDraftBtn.addEventListener('click', function () {
      uiState.suppressDraftSave = true;
      try {
        ta.value = SAMPLE_BOM;
        uiState.baseline = 'space';
        baseSel.value = 'space';
        clearBomValDraft();
        runValidationFromUi();
      } finally {
        uiState.suppressDraftSave = false;
      }
    });

    if (uiState.pendingText !== undefined) {
      ta.value = uiState.pendingText;
      uiState.pendingText = undefined;
    } else {
      var savedDraft = loadBomValDraft();
      if (savedDraft) {
        if (typeof savedDraft.text === 'string') ta.value = savedDraft.text;
        if (savedDraft.baseline) {
          uiState.baseline = savedDraft.baseline;
          baseSel.value = savedDraft.baseline;
        }
      }
    }

    runValidationFromUi();
  }

  var api = {
    expandRefDesList: expandRefDesList,
    parseBomText: parseBomText,
    validatePartNumber: validatePartNumber,
    validateBom: validateBom,
    buildConsolidatedBomCsv: buildConsolidatedBomCsv,
    buildBomValidationPdfBytes: buildBomValidationPdfBytes,
    exportBomValidationCsv: exportBomValidationCsv,
    exportBomValidationMarkdown: exportBomValidationMarkdown,
    SAMPLE_BOM: SAMPLE_BOM,
    loadBomText: loadBomText,
    getDossierSnapshot: getDossierSnapshot,
    initBomValidator: initBomValidator
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.BomValidator = api;
})(typeof window !== 'undefined' ? window : globalThis);
