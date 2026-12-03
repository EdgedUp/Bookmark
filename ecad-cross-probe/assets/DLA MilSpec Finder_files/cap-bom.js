(function (root) {
  'use strict';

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
    if (u === 'TA' || u === 'TANT' || u === 'MNO2' || u === 'TP' || u === 'POLY' || u === 'POLYMER') return 'TA';
    return u;
  }


  function createBomEngine(deps) {
    var formatPf = deps.formatPf;
    var toEiaCapCode = deps.toEiaCapCode;
    var getOrderedCaseColumns = deps.getOrderedCaseColumns;
    var getCellAvailability = deps.getCellAvailability;
    var buildMilSpecPin = deps.buildMilSpecPin;
    var mapColVoltageForSpec = deps.mapColVoltageForSpec;
    var PdfReport = deps.PdfReport;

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
      if (/^(M32535|M32700|CDR|CWR|CKS|M123|[GS]311P829|GRM|GCM|VJ|C\d{4}|T4\d{2}|T54[89]|\d{4}[0-9ZY])/i.test(tokens[ti])) {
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

    // 5. MIL-PRF-123 (CKS & M123A) + MIL-PRF-32700 (Polymer Ta)
    if (out.confidence === 'unparsed' && (m = upTok.match(/^M123A(10|11|12|21|22|[*?]{2})(BP|BX|BG|[*?]{2})([0-9R]{3}|[*?]{3})([BC*?])?(.*)$/))) {
      var m123Cases = { '10': '0805', '11': '1206', '12': '1210', '21': '1812', '22': '2220' };
      var m123Volts = { B: 50, C: 100 };
      out.spec = '123';
      out.format = 'MIL-PRF-123';
      out.caseId = m123Cases[m[1]] || null;
      out.dielectric = normDielLabel(m[2]);
      out.pf = /[*?]/.test(m[3]) ? null : parseEiaCapCodeToPf(m[3]);
      out.voltage = (m[4] && m123Volts[m[4]]) || null;
      var strict123Tail = /^[FGJKM][ZSWM]/.test(m[5] || '');
      out.confidence = (!hasWildcard && out.caseId && out.pf && out.voltage && strict123Tail) ? 'exact' : 'wildcard';
    }
    if (out.confidence === 'unparsed' && (m = upTok.match(/^CKS5([1-7])(BP|BX|BG|[*?]{2})([0-9R]{3}|[*?]{3})([YZABC*?])?(.*)$/))) {
      var cksCases = { '1': '0805', '2': '1206', '3': '1210', '4': '1812', '5': '0603', '6': '2220', '7': '2220' };
      var cksVolts = { Y: 16, Z: 25, A: 50, B: 100, C: 200 };
      out.spec = '123';
      out.format = 'MIL-PRF-123 (CKS)';
      out.caseId = cksCases[m[1]] || null;
      out.dielectric = normDielLabel(m[2]);
      out.pf = /[*?]/.test(m[3]) ? null : parseEiaCapCodeToPf(m[3]);
      out.voltage = (m[4] && cksVolts[m[4]]) || null;
      out.confidence = (!hasWildcard && out.caseId && out.pf && out.voltage) ? 'exact' : 'wildcard';
    }
    if (out.confidence === 'unparsed' && (m = upTok.match(/^M32700\/01-([CDFHJKMN*?])([0-9R]{3}|[*?]{3})([KM*?])([ABCDEFGHX])?(.*)$/))) {
      var pTaVolts = { C: 4, D: 6, F: 10, H: 15, J: 20, K: 25, M: 35, N: 50 };
      out.spec = '32700';
      out.format = 'MIL-PRF-32700 (Poly Ta)';
      out.voltage = pTaVolts[m[1]] || null;
      out.pf = /[*?]/.test(m[2]) ? null : parseEiaCapCodeToPf(m[2]);
      out.caseId = m[4] ? ('CWR-' + m[4]) : null;
      out.dielectric = 'TA';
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
    if (out.confidence === 'unparsed' && (m = upTok.match(/^T(?:429|491|492|495|548|549)([ABCDEFGHX])([0-9R]{3})[JKM](004|006|010|015|016|020|025|035|050)/))) {
      out.spec = /^T54[89]/.test(upTok) ? '32700' : 'COMM-TA';
      out.format = /^T54[89]/.test(upTok) ? 'Commercial Polymer Space Ta (T548/T549)' : 'Commercial KEMET Tantalum';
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
        out.spec = /M32535/.test(upTok) ? '32535' : (/M123|CKS/.test(upTok) ? '123' : (/M32700/.test(upTok) ? '32700' : (/CDR/.test(upTok) ? '55681' : (/CWR/.test(upTok) ? '55365' : 'TEXT'))));
        out.format = hasWildcard ? 'Wildcard Pattern' : 'Free-Text Spec';
        out.confidence = hasWildcard ? 'wildcard' : 'inferred';
      }
    }

    // Cross-check QPL availability when Case + Voltage + Cap are known
    if (out.caseId && out.voltage && out.pf) {
      var chkSpec = (out.spec === '32535' || out.spec === '123' || out.spec === '55681' || out.spec === '55365' || out.spec === '32700' || out.spec === 'S311P829') ? out.spec : null;
      var avAll = getCellAvailability(out.caseId, mapColVoltageForSpec(chkSpec || '32535', out.voltage), out.pf, {
        specs: chkSpec ? (function () { var s = {}; s[chkSpec] = true; return s; })() : { '32535': true, '123': true, '55681': true, 'S311P829': true, '55365': true, '32700': true },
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

  function buildBomConsolidationPdfBytes(analysis, appliedOppIds) {
    if (!PdfReport || !analysis || !Array.isArray(analysis.entries)) {
      return new Uint8Array(0);
    }
    var an = analysis;
    var applied = appliedOppIds || {};
    var dateStr = new Date().toISOString().slice(0, 10);
    var doc = PdfReport.createPdfDoc({
      continuationTitle: 'CAPACITOR BOM DISPERSION & CONSOLIDATION REPORT',
      continuationSub: an.uniqueCount + ' Unique PNs  |  ' + dateStr
    });
    var MARGIN = doc.MARGIN;
    var CONTENT_W = doc.CONTENT_W;
    var PAGE_W = doc.PAGE_W;
    var fillRect = doc.fillRect;
    var strokeRect = doc.strokeRect;
    var drawLine = doc.drawLine;
    var drawText = doc.drawText;
    var ensureSpace = doc.ensureSpace;
    var sectionHeader = doc.sectionHeader;
    var wrapLines = PdfReport.wrapLines;
    var pdfAsciiPlain = PdfReport.pdfAsciiPlain;

    var simSaved = 0;
    var mergedMap = {};
    (an.opportunities || []).forEach(function (op) {
      if (applied[op.id]) {
        simSaved += (op.pnsSaved || 0);
        (op.affectedPnKeys || []).forEach(function (pk) {
          mergedMap[pk] = op.recommendedPin;
        });
      }
    });
    var hasSim = Object.keys(mergedMap).length > 0;
    var shownPost = hasSim ? Math.max(1, an.uniqueCount - simSaved) : an.postConsolidationPns;
    var shownSaved = hasSim ? simSaved : an.uniquePnsSaved;
    var shownPct = an.uniqueCount > 0 ? Math.round((shownSaved / an.uniqueCount) * 100) : 0;

    doc.pushPage();
    fillRect(0, 0, PAGE_W, 74, '#0f172a');
    fillRect(0, 74, PAGE_W, 3, '#10b981');
    drawText('CAPACITOR BOM DISPERSION & CONSOLIDATION REPORT', MARGIN, 29, 13.5, 'F2', '#f8fafc', 'left');
    drawText('QPL Cross-Spec Alignment, Same-Case Voltage Merging & Wildcard Pattern Audit', MARGIN, 47, 8.2, 'F1', '#cbd5e1', 'left');
    drawText('Generated: ' + dateStr + '  |  Lines: ' + an.totalLines + '  |  Mode: ' + (hasSim ? 'Active What-If Simulation' : 'Full Opportunity Envelope'), MARGIN, 61, 7.6, 'F1', '#94a3b8', 'left');
    doc.curY = 88;

    sectionHeader('1. BOM Consolidation Executive Summary');
    fillRect(MARGIN, doc.curY, CONTENT_W, 40, '#f1f5f9');
    strokeRect(MARGIN, doc.curY, CONTENT_W, 40, '#cbd5e1', 0.8);
    var kpis = [
      { k: 'BOM LINES / QTY', v: an.parsedCount + ' / ' + an.totalPlacements },
      { k: 'UNIQUE PNs NOW', v: String(an.uniqueCount) },
      { k: 'POST-CONSOL PNs', v: String(shownPost) },
      { k: 'PNs SAVED', v: shownSaved + ' (' + shownPct + '%)' },
      { k: 'QPL / WILDCARDS', v: an.qplVerifiedCount + ' QPL · ' + an.wildcardCount + ' *' }
    ];
    kpis.forEach(function (kc, ki) {
      var kx = MARGIN + ki * (CONTENT_W / 5);
      if (ki > 0) drawLine(kx, doc.curY + 4, kx, doc.curY + 36, '#cbd5e1', 0.6);
      drawText(kc.k, kx + 8, doc.curY + 13, 6.4, 'F2', '#475569', 'left');
      drawText(kc.v, kx + 8, doc.curY + 29, 8.6, 'F2', ki === 3 ? '#047857' : '#0f172a', 'left');
    });
    doc.curY += 50;

    sectionHeader('2. Identified Consolidation Opportunities (' + (an.opportunities || []).length + ')');
    if (!(an.opportunities || []).length) {
      drawText('No redundant voltage/dielectric/spec overlaps detected in imported BOM.', MARGIN + 6, doc.curY + 12, 8.0, 'F1', '#334155', 'left');
      doc.curY += 24;
    } else {
      ensureSpace(32);
      fillRect(MARGIN, doc.curY, CONTENT_W, 16, '#1e293b');
      drawText('Rule / Opportunity', MARGIN + 6, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('Recommended Common PIN', MARGIN + 220, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      drawText('Saved', MARGIN + 390, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'right');
      drawText('Affected Parts', MARGIN + 402, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
      doc.curY += 16;
      an.opportunities.forEach(function (op, oi) {
        var affLines = wrapLines((op.affectedPns || []).join(', '), CONTENT_W - 408, 6.8, 'F1');
        var rowH = Math.max(20, 8 + affLines.length * 9);
        ensureSpace(rowH);
        fillRect(MARGIN, doc.curY, CONTENT_W, rowH, oi % 2 === 0 ? '#f8fafc' : '#ffffff');
        strokeRect(MARGIN, doc.curY, CONTENT_W, rowH, '#e2e8f0', 0.5);
        drawText(pdfAsciiPlain(op.title).slice(0, 38), MARGIN + 6, doc.curY + 12, 7.1, 'F2', '#0f172a', 'left');
        drawText(op.recommendedPin + (applied[op.id] ? ' [SIM]' : ''), MARGIN + 220, doc.curY + 12, 7.0, 'F4', '#047857', 'left');
        drawText('-' + op.pnsSaved + ' PN', MARGIN + 390, doc.curY + 12, 7.2, 'F2', '#0f172a', 'right');
        affLines.forEach(function (ln, li) {
          drawText(ln, MARGIN + 402, doc.curY + 11 + li * 9, 6.7, 'F1', '#334155', 'left');
        });
        doc.curY += rowH;
      });
      doc.curY += 10;
    }

    sectionHeader('3. Parsed Capacitor BOM Line-by-Line Audit');
    ensureSpace(32);
    fillRect(MARGIN, doc.curY, CONTENT_W, 16, '#1e293b');
    drawText('RefDes', MARGIN + 6, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
    drawText('Part Token / Format', MARGIN + 68, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
    drawText('Case / Cap / WVDC', MARGIN + 250, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
    drawText('Qty', MARGIN + 372, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'right');
    drawText('QPL & What-If Action', MARGIN + 384, doc.curY + 11, 7.0, 'F2', '#f8fafc', 'left');
    doc.curY += 16;

    an.entries.forEach(function (e, ei) {
      ensureSpace(19);
      fillRect(MARGIN, doc.curY, CONTENT_W, 18, ei % 2 === 0 ? '#f8fafc' : '#ffffff');
      strokeRect(MARGIN, doc.curY, CONTENT_W, 18, '#e2e8f0', 0.5);
      var pk = String(e.partToken || '').toUpperCase();
      var wf = mergedMap[pk] ? ('Merged -> ' + mergedMap[pk]) : (e.qplVerified ? ('QPL ' + (e.qplSpecs || []).join('/')) : e.confidence);
      drawText(pdfAsciiPlain(e.refDes).slice(0, 11), MARGIN + 6, doc.curY + 12, 7.0, 'F1', '#334155', 'left');
      drawText(pdfAsciiPlain(e.partToken).slice(0, 28), MARGIN + 68, doc.curY + 12, 7.0, 'F4', '#0f172a', 'left');
      drawText((e.caseId || '-') + ' / ' + (e.pf ? formatPf(e.pf) : '-') + ' / ' + (e.voltage != null ? e.voltage + 'V' : '-'), MARGIN + 250, doc.curY + 12, 6.9, 'F1', '#334155', 'left');
      drawText(String(e.qty), MARGIN + 372, doc.curY + 12, 7.0, 'F2', '#0f172a', 'right');
      drawText(pdfAsciiPlain(wf).slice(0, 28), MARGIN + 384, doc.curY + 12, 6.8, mergedMap[pk] ? 'F2' : 'F1', mergedMap[pk] ? '#047857' : '#334155', 'left');
      doc.curY += 18;
    });

    doc.stampFooters('DLA MilSpec Finder  |  Capacitor BOM Consolidation Analyzer  |  Verify derating before finalizing merges');
    return doc.buildBytes();
  }

    return {
      parseCapacitorBomEntry: parseCapacitorBomEntry,
      analyzeCapacitorBom: analyzeCapacitorBom,
      exportBomConsolidationCsv: exportBomConsolidationCsv,
      buildBomConsolidationPdfBytes: buildBomConsolidationPdfBytes
    };
  }

  var api = {
    parseEiaCapCodeToPf: parseEiaCapCodeToPf,
    parseCapValueTextToPf: parseCapValueTextToPf,
    compileBomWildcardTemplate: compileBomWildcardTemplate,
    normDielLabel: normDielLabel,
    createBomEngine: createBomEngine
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.CapBom = api;
})(typeof window !== 'undefined' ? window : globalThis);
