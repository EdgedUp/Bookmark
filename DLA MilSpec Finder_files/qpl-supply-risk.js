/*
 * DLA MilSpec Finder — Single-Source QPL Supplier & GIDEP / PCN / LTB Obsolescence Risk Engine
 * Leverages multi-vendor QPL matrices in cap-data.js & res-datasheet.js and persists per-part GIDEP/PCN/LTB notes.
 */
(function (root) {
  'use strict';

  var NOTES_STORAGE_KEY = 'dla_part_obsolescence_notes_v1';

  var STATUS_META = {
    active: { id: 'active', label: 'Active / Cleared', severity: 'valid' },
    pcn: { id: 'pcn', label: 'PCN Issued', severity: 'warning' },
    gidep: { id: 'gidep', label: 'GIDEP Alert', severity: 'error' },
    ltb: { id: 'ltb', label: 'LTB / EOL', severity: 'error' },
    obsolete: { id: 'obsolete', label: 'Obsolete / DMSMS', severity: 'error' }
  };

  function resolveCapData(override) {
    var cd = override || root.CapData || null;
    if (!cd && typeof require === 'function') {
      try { cd = require('./cap-data.js'); } catch (e) { /* ignore */ }
    }
    return cd;
  }

  function resolveResData(override) {
    var rd = override || root.ResDatasheet || null;
    if (!rd && typeof require === 'function') {
      try { rd = require('./res-datasheet.js'); } catch (e) { /* ignore */ }
    }
    return rd;
  }

  function normalizePartKey(pn) {
    return String(pn || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function loadAllNotes() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return {};
      var raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeAllNotes(map) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return false;
      window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(map || {}));
      return true;
    } catch (e) {
      return false;
    }
  }

  function getNote(pn) {
    var key = normalizePartKey(pn);
    if (!key) return null;
    var map = loadAllNotes();
    return map[key] || null;
  }

  function saveNote(pn, entry) {
    var key = normalizePartKey(pn);
    if (!key || !entry) return null;
    var st = STATUS_META[entry.status] ? entry.status : 'pcn';
    var record = {
      partNumber: key,
      status: st,
      refId: String(entry.refId || '').trim(),
      note: String(entry.note || '').trim(),
      updatedAt: new Date().toISOString()
    };
    var map = loadAllNotes();
    map[key] = record;
    writeAllNotes(map);
    return record;
  }

  function deleteNote(pn) {
    var key = normalizePartKey(pn);
    if (!key) return false;
    var map = loadAllNotes();
    if (!map[key]) return false;
    delete map[key];
    writeAllNotes(map);
    return true;
  }

  function clearAllNotes() {
    writeAllNotes({});
  }

  function parseCapCodePf(code) {
    var c = String(code || '').toUpperCase().trim();
    if (/^\d{2}R\d$/.test(c)) return Number(c.replace('R', '.'));
    if (/^\dR\d$/.test(c)) return Number(c.replace('R', '.'));
    if (/^R\d+$/.test(c)) return Number('0.' + c.slice(1));
    if (/^\d{3}$/.test(c)) return Number(c.slice(0, 2)) * Math.pow(10, Number(c.slice(2, 3)));
    return null;
  }

  function formatVendors(vendorIds, vendorCatalog) {
    var list = [];
    (vendorIds || []).forEach(function (vid) {
      var v = vendorCatalog && vendorCatalog[vid];
      if (v) {
        list.push({ id: vid, code: v.code || vid.toUpperCase(), name: v.name || vid, cage: v.cage || '' });
      } else {
        list.push({ id: vid, code: vid.toUpperCase(), name: vid, cage: '' });
      }
    });
    return list;
  }

  function checkCapVendorBounds(specId, diel, caseId, volt, pf, CapData) {
    if (!CapData || !CapData.VENDOR_RANGES) return null;
    var specTbl = CapData.VENDOR_RANGES[specId];
    if (!specTbl) return null;
    var dielTbl = specTbl[diel];
    if (!dielTbl) return null;
    var caseTbl = dielTbl[caseId];
    if (!caseTbl) return null;
    var voltTbl = caseTbl[volt];
    if (!voltTbl && volt === 6) voltTbl = caseTbl[6.3];
    if (!voltTbl && volt === 15) voltTbl = caseTbl[16];
    if (!voltTbl && (volt === 20 || volt === 35)) {
      voltTbl = caseTbl[volt === 20 ? 25 : 50];
    }
    if (!voltTbl) return null;

    var vendors = [];
    (CapData.VENDOR_ORDER || Object.keys(voltTbl)).forEach(function (vKey) {
      var bnd = voltTbl[vKey];
      if (!bnd) return;
      if (pf == null || !isFinite(pf) || CapData.isPfInBounds(bnd, pf)) {
        vendors.push(vKey);
      }
    });
    return vendors;
  }

  function assessQplSupplyRisk(partNumber, decodedHint, deps) {
    var d = deps || {};
    var CapData = resolveCapData(d.CapData);
    var ResData = resolveResData(d.ResDatasheet);
    var clean = normalizePartKey(partNumber);

    var unknownRes = {
      supplierCount: null,
      suppliers: [],
      isSingleSource: false,
      riskLevel: 'unverified',
      specMatched: '',
      note: ''
    };
    if (!clean) return unknownRes;

    // 1. VPG Bulk Metal Foil Resistors (Single-Source QPL: Vishay Precision Group)
    if (/^(?:30313[3-8]|FRSM|30326[1-6])/.test(clean) && ResData && ResData.RES_CASES) {
      var vpgCase = ResData.RES_CASES.find(function (c) {
        return clean.indexOf(c.id) === 0 || (c.slash && clean.indexOf(c.slash) === 0);
      });
      var vVendors = vpgCase ? vpgCase.vendors : ['vpg'];
      var vList = formatVendors(vVendors, ResData.RES_VENDORS);
      return {
        supplierCount: vList.length,
        suppliers: vList,
        isSingleSource: vList.length === 1,
        riskLevel: vList.length === 1 ? 'single-source' : 'multi-source',
        specMatched: vpgCase && vpgCase.family === 'vpg_frsm' ? 'MIL-PRF-32663 / VPG Z1-Foil' : 'VPG Z-Foil Space (30313x)',
        note: vList.length === 1
          ? ('Single-source QPL (' + vList[0].name + ') — carry strategic buffer stock or evaluate dual thin-film')
          : ''
      };
    }

    // 2. MIL-PRF-55342 Chip Resistors (multi-vendor lookup by slash sheet)
    var m55342 = /^[MD]55342[EHKLM](\d{2})/.exec(clean);
    if (m55342 && ResData && ResData.RES_CASES) {
      var resCase = ResData.RES_CASES.find(function (c) { return c.family === '55342' && c.slash === m55342[1]; });
      if (resCase && Array.isArray(resCase.vendors)) {
        var rList = formatVendors(resCase.vendors, ResData.RES_VENDORS);
        return {
          supplierCount: rList.length,
          suppliers: rList,
          isSingleSource: rList.length === 1,
          riskLevel: rList.length === 1 ? 'single-source' : 'multi-source',
          specMatched: 'MIL-PRF-55342/' + m55342[1],
          note: rList.length === 1 ? ('Single-source QPL: ' + rList[0].name) : (rList.length + ' QPL suppliers (' + rList.map(function (v) { return v.code; }).join('/') + ')')
        };
      }
    }

    // 3. NASA S-311-P-829 Extended-Range PME MLCC (Single-Source QPLD: Presidio)
    if (/^[GS]311P829/.test(clean) && CapData) {
      var pList = formatVendors(['presidio'], CapData.CAP_VENDORS);
      return {
        supplierCount: 1,
        suppliers: pList,
        isSingleSource: true,
        riskLevel: 'single-source',
        specMatched: 'NASA S-311-P-829',
        note: 'Single-source QPLD (Presidio Components CAGE 60212) — verify MIL-PRF-123 / 32535 alternate'
      };
    }

    // 4. MIL-PRF-32535 BME MLCC
    var m32 = /^M325350([2-8])(E1|E2|BP)([VWXYZABC])([0-9R]{3})/.exec(clean);
    if (m32 && CapData) {
      var slashMap32 = { '2': '0402', '3': '0603', '4': '0805', '5': '1206', '6': '1210', '7': '1812', '8': '2220' };
      var vMap32 = { V: 4, W: 6.3, X: 10, Y: 16, Z: 25, A: 50, B: 100, C: 200 };
      var diel32 = m32[2] === 'BP' ? 'E1' : m32[2];
      var pf32 = parseCapCodePf(m32[4]);
      var vKeys32 = checkCapVendorBounds('32535', diel32, slashMap32[m32[1]], vMap32[m32[3]], pf32, CapData);
      if (vKeys32 && vKeys32.length) {
        var s32 = formatVendors(vKeys32, CapData.CAP_VENDORS);
        return {
          supplierCount: s32.length,
          suppliers: s32,
          isSingleSource: s32.length === 1,
          riskLevel: s32.length === 1 ? 'single-source' : 'multi-source',
          specMatched: 'MIL-PRF-32535',
          note: s32.length === 1
            ? ('Single-source QPL on 32535 cell: ' + s32[0].name + ' only')
            : (s32.length + ' QPL suppliers (' + s32.map(function (v) { return v.name.split(' ')[0]; }).join(' + ') + ')')
        };
      }
    }

    // 5. MIL-PRF-55681 CDR PME MLCC
    var mCdr = /^(CDR3[1-5]|CDR0[1-6])(B[PX])([0-9R]{3})([ABCDEF])/.exec(clean);
    if (mCdr && CapData) {
      var cdrSizeMap = { CDR01: '0805', CDR02: '1805', CDR03: '1808', CDR04: '1812', CDR05: '1825', CDR06: '2225', CDR31: '0805', CDR32: '1206', CDR33: '1210', CDR34: '1812', CDR35: '2220' };
      var cdrVMap = { A: 50, B: 100, C: 200, D: 300, E: 500, F: 1000 };
      var pfCdr = parseCapCodePf(mCdr[3]);
      var vKeysCdr = checkCapVendorBounds('55681', mCdr[2], cdrSizeMap[mCdr[1]], cdrVMap[mCdr[4]], pfCdr, CapData);
      if (vKeysCdr && vKeysCdr.length) {
        var sCdr = formatVendors(vKeysCdr, CapData.CAP_VENDORS);
        return {
          supplierCount: sCdr.length,
          suppliers: sCdr,
          isSingleSource: sCdr.length === 1,
          riskLevel: sCdr.length === 1 ? 'single-source' : 'multi-source',
          specMatched: 'MIL-PRF-55681',
          note: sCdr.length === 1 ? ('Single-source QPL: ' + sCdr[0].name) : (sCdr.length + ' QPL suppliers (' + sCdr.map(function (v) { return v.code; }).join('/') + ')')
        };
      }
    }

    // 6. MIL-PRF-123 Space PME (CKS / M123A)
    var m123 = /^(CKS5[1-6]|M123A(\d{2}))(BP|BX)([0-9R]{3})([BC])/.exec(clean);
    if (m123 && CapData) {
      var size123Map = { CKS51: '0805', CKS52: '1206', CKS53: '1210', CKS55: '1812', CKS56: '2220', '10': '0805', '11': '1206', '12': '1210', '21': '1812', '22': '2220' };
      var sz123 = size123Map[m123[1]] || size123Map[m123[2]];
      var v123 = m123[5] === 'C' ? 100 : 50;
      var pf123 = parseCapCodePf(m123[4]);
      var vKeys123 = checkCapVendorBounds('123', m123[3], sz123, v123, pf123, CapData);
      if (vKeys123 && vKeys123.length) {
        var s123 = formatVendors(vKeys123, CapData.CAP_VENDORS);
        return {
          supplierCount: s123.length,
          suppliers: s123,
          isSingleSource: s123.length === 1,
          riskLevel: s123.length === 1 ? 'single-source' : 'multi-source',
          specMatched: 'MIL-PRF-123',
          note: s123.length === 1 ? ('Single-source QPL: ' + s123[0].name) : (s123.length + ' QPL suppliers (' + s123.map(function (v) { return v.code; }).join('/') + ')')
        };
      }
    }

    // 7. MIL-PRF-55365 Solid Ta (CWR29 / CWR11 / CWR06)
    var mCwr = /^CWR(0[69]|1[19]|2[69])([CDFHJKMN])([A-HJX])([0-9R]{3})/.exec(clean);
    if (mCwr && CapData) {
      var vMapTa = { C: 4, D: 6, F: 10, H: 15, J: 20, K: 25, M: 35, N: 50 };
      var cwrCase = 'CWR-' + mCwr[3];
      var pfTa = parseCapCodePf(mCwr[4]);
      var vKeysTa = checkCapVendorBounds('55365', 'TA', cwrCase, vMapTa[mCwr[2]], pfTa, CapData);
      // Fallback: check CWR style default multi-source if case/volt not registered identically
      if ((!vKeysTa || !vKeysTa.length) && CapData.CAP_VENDORS) {
        vKeysTa = mCwr[1] === '29' ? ['kemet', 'avx'] : (mCwr[1] === '11' ? ['kemet', 'avx', 'vishay'] : ['vishay', 'kemet']);
      }
      if (vKeysTa && vKeysTa.length) {
        var sTa = formatVendors(vKeysTa, CapData.CAP_VENDORS);
        return {
          supplierCount: sTa.length,
          suppliers: sTa,
          isSingleSource: sTa.length === 1,
          riskLevel: sTa.length === 1 ? 'single-source' : 'multi-source',
          specMatched: 'MIL-PRF-55365 (CWR' + mCwr[1] + ')',
          note: sTa.length === 1 ? ('Single-source QPL: ' + sTa[0].name) : (sTa.length + ' QPL suppliers (' + sTa.map(function (v) { return v.name.split(' ')[0]; }).join(' + ') + ')')
        };
      }
    }

    // 8. MIL-PRF-32700 Polymer Tantalum
    var m32700 = /^M32700/.test(clean);
    if (m32700 && CapData) {
      var sPoly = formatVendors(['kemet', 'avx'], CapData.CAP_VENDORS);
      return {
        supplierCount: sPoly.length,
        suppliers: sPoly,
        isSingleSource: false,
        riskLevel: 'multi-source',
        specMatched: 'MIL-PRF-32700',
        note: '2 QPL suppliers (KEMET T548/T549 + KYOCERA AVX TCQ/TCN)'
      };
    }

    return unknownRes;
  }

  var api = {
    NOTES_STORAGE_KEY: NOTES_STORAGE_KEY,
    STATUS_META: STATUS_META,
    normalizePartKey: normalizePartKey,
    loadAllNotes: loadAllNotes,
    getNote: getNote,
    saveNote: saveNote,
    deleteNote: deleteNote,
    clearAllNotes: clearAllNotes,
    assessQplSupplyRisk: assessQplSupplyRisk
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.QplSupplyRisk = api;
})(typeof window !== 'undefined' ? window : globalThis);
