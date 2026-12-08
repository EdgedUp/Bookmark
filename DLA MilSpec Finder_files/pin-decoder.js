(function (root) {
  'use strict';

  var RHA_LEVELS = {
    '-': 'No Radiation Hardness Assurance (Standard)',
    M: '3 krad(Si) — RHA Level M',
    D: '10 krad(Si) — RHA Level D',
    P: '30 krad(Si) — RHA Level P',
    L: '50 krad(Si) — RHA Level L',
    R: '100 krad(Si) — RHA Level R',
    F: '300 krad(Si) — RHA Level F',
    G: '500 krad(Si) — RHA Level G',
    H: '1 Mrad(Si) — RHA Level H'
  };

  var SMD_CLASSES = {
    V: 'Class V — Spaceflight / QML-V qualified',
    Q: 'Class Q — Military / QML-Q qualified',
    M: 'Class M — Compliant non-QML military',
    N: 'Class N — Plastic encapsulated QML-N',
    P: 'Class P — Plastic encapsulated QML-P',
    T: 'Class T — Radiation-tolerant QML-T',
    Y: 'Class Y — Non-hermetic spaceflight QML-Y'
  };

  var CASE_OUTLINES = {
    A: '14-lead flatpack (1/4 × 1/4 in)',
    B: '14-lead flatpack (1/4 × 3/8 in)',
    C: '14-lead dual-in-line package (DIP)',
    D: '14-lead flatpack (ceramic)',
    E: '16-lead dual-in-line package (DIP)',
    F: '16-lead flatpack',
    G: '8-lead TO-99 metal can',
    H: '10-lead flatpack',
    I: '10-lead TO-100 metal can',
    J: '24-lead dual-in-line package (DIP)',
    K: '24-lead flatpack',
    L: '24-lead slim DIP',
    M: '12-lead metal can',
    N: '14-lead ceramic flatpack (variant)',
    P: '8-lead ceramic DIP',
    Q: '40-lead ceramic DIP',
    R: '20-lead ceramic DIP',
    S: '20-lead ceramic flatpack',
    V: '18-lead ceramic DIP',
    W: '22-lead ceramic DIP',
    X: 'Drawing-specific case outline X (see SMD)',
    Y: 'Drawing-specific case outline Y (see SMD)',
    Z: 'Drawing-specific case outline Z (see SMD)',
    '2': '20-terminal leadless chip carrier (LCC)',
    '3': '28-terminal leadless chip carrier (LCC)',
    '4': '20-terminal leaded chip carrier',
    '9': 'Bare die / waffle pack (check SMD)'
  };

  var LEAD_FINISHES = {
    A: 'Hot solder dip (Sn/Pb)',
    B: 'Tin-lead plate',
    C: 'Gold plate',
    X: 'Any lead finish permitted by drawing'
  };

  var MIL_TYPES = {
    PRF: 'Performance Specification',
    DTL: 'Detail Specification',
    STD: 'Military Standard',
    HDBK: 'Military Handbook',
    SPEC: 'Military Specification',
    M: 'Military Microcircuit Specification',
    S: 'Military Semiconductor Specification',
    C: 'Military Connector / Capacitor Specification',
    R: 'Military Resistor / Relay Specification',
    I: 'Military Inductor / Insulation Specification'
  };

  var IPC_SERIES_MEANINGS = {
    '1': 'General / handling & storage',
    '2': 'PCB design & layout (2xxx series)',
    '4': 'Base materials, foils & surface finishes (4xxx series)',
    '6': 'PCB qualification & performance (6xxx series)',
    '7': 'Assembly, footprints, BGA/BTC & rework (7xxx series)',
    '9': 'Testing & reliability qualification (9xxx series)'
  };

  var NASA_SERIES_MEANINGS = {
    '1': 'Systems engineering, digital engineering & facilities (1xxx)',
    '2': 'Software, IT, imagery & AV systems (2xxx)',
    '3': 'Spaceflight human-system & crew health (3xxx)',
    '4': 'Electrical bonding, grounding, charging & PLDs (4xxx)',
    '5': 'Structures, fracture control, fasteners & valves (5xxx)',
    '6': 'Materials, processes, flammability & additive manufacturing (6xxx)',
    '7': 'Vibroacoustic, payload testing & simulation (7xxx)',
    '8': 'Safety, Mission Assurance, EEE parts & workmanship (87xx)'
  };

  var JEDEC_FAMILIES_DESC = {
    JESD: 'JEDEC Standard',
    JEP: 'JEDEC Publication / Guideline',
    JS: 'Joint ESDA / JEDEC Electrostatic Discharge Standard',
    'J-STD': 'Joint IPC / JEDEC Industry Standard',
    MO: 'Microelectronic Package Outline',
    TO: 'Transistor Package Outline',
    DO: 'Diode Package Outline',
    CO: 'Carrier Outline',
    SO: 'Socket Outline',
    MS: 'Microelectronic Standard'
  };

  function compactKey(value) {
    return String(value || '').trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function stripTrailingRevision(number) {
    var text = String(number || '').trim();
    var m;
    if ((m = text.match(/^(JESD\d+(?:-[A-Z]?\d+)?)(?:[A-Z](?:\.\d+)?)$/i))) return { base: m[1], rev: text.slice(m[1].length) };
    if ((m = text.match(/^(J-STD-\d+(?:ES)?)([A-Z])?$/i))) {
      if (m[2]) return { base: m[1], rev: m[2] };
    }
    if ((m = text.match(/^(IPC(?:\/WHMA)?-(?:A-|CC-|TM-|SM-|T-)?\d+(?:\/\d+)?(?:ES|EA)?)([A-Z])?$/i))) {
      if (m[2]) return { base: m[1], rev: m[2] };
    }
    if ((m = text.match(/^(MIL-[A-Z]+-\d+(?:\/\d+)?)([A-Z])$/i))) return { base: m[1], rev: m[2] };
    if ((m = text.match(/^(NASA-(?:STD|HDBK|SPEC)-[\d.]+)([A-Z])$/i))) return { base: m[1], rev: m[2] };
    if ((m = text.match(/^(MO-\d+)([A-Z])$/i))) return { base: m[1], rev: m[2] };
    if ((m = text.match(/^((?:SAE\s+)?(?:AS\d{4}|ARP\d{4}|GEIA-(?:STD|HB)-\d{4}-\d+))([A-Z])$/i))) return { base: m[1], rev: m[2] };
    if ((m = text.match(/^((?:RTCA\s+)?DO-\d{3})([A-Z])$/i))) return { base: m[1], rev: m[2] };
    if ((m = text.match(/^(ECSS-[A-Z]-[A-Z]{2}-[\d-]+C)\s+Rev\.?\s*(\d+)$/i))) return { base: m[1], rev: 'Rev.' + m[2] };
    if ((m = text.match(/^(ISO(?:\/SAE)?\s*\d{4,5})(?:-\d+)?(?::(\d{4}))?$/i))) {
      if (m[2] || text !== m[1]) return { base: m[1], rev: m[2] || '' };
    }
    if ((m = text.match(/^(AEC-Q\d{3})(?:-\d{3})?([A-Z])?$/i))) {
      if (m[2] || text !== m[1]) return { base: m[1], rev: m[2] || '' };
    }
    return { base: text, rev: '' };
  }

  var GUIDE_SPEC_MAP = [
    { re: /32535/, id: 'prf32535' },
    { re: /55342/, id: 'prf55342' },
    { re: /55365|CWR/, id: 'prf55365' },
    { re: /19500|JAN(TX|TXV|S|HC|KC)?/, id: 'prf19500' },
    { re: /38534/, id: 'prf38534' },
    { re: /38535|5962|M38510/, id: 'prf38535' },
    { re: /55310/, id: 'prf55310' },
    { re: /83513/, id: 'dtl83513' },
    { re: /\bMIL-PRF-27\b|\bM27\b/, id: 'prf27' },
    { re: /981/, id: 'std981' },
    { re: /32700/, id: 'prf32700' },
    { re: /123|55681|CDR/, id: 'prf123' },
    { re: /39016|83536/, id: 'prf39016' },
    { re: /38999/, id: 'dtl38999' },
    { re: /49470|87106/, id: 'prf49470' },
    { re: /39006|CLR/, id: 'prf39006' },
    { re: /83401/, id: 'prf83401' }
  ];

  function resolveGuideSpecId(decoded) {
    if (!decoded) return '';
    var hay = [decoded.governingSpec, decoded.baseNumber, decoded.kind, decoded.input].join(' ').toUpperCase();
    for (var i = 0; i < GUIDE_SPEC_MAP.length; i++) {
      if (GUIDE_SPEC_MAP[i].re.test(hay)) return GUIDE_SPEC_MAP[i].id;
    }
    return '';
  }

  function resolvePackageModelId(decoded) {
    if (!decoded) return '';
    var raw = String(decoded.input || decoded.baseNumber || '').toUpperCase().replace(/\s+/g, '');
    var gov = String(decoded.governingSpec || '').toUpperCase();
    if (/^(M|D)55342/.test(raw) || /55342/.test(gov)) {
      var mCase = raw.match(/^[MD]55342[A-Z](\d{2})/);
      var cMap = { '01': 'rm0402', '02': 'rm0603', '03': 'rm0805', '04': 'rm1206', '05': 'rm2010', '06': 'rm0603', '07': 'rm1206', '08': 'rm2010', '09': 'rm2512', '10': 'rm0805', '11': 'rm0402', '12': 'rm0603' };
      return (mCase && cMap[mCase[1]]) || 'rm0603';
    }
    if (/^M32535/.test(raw) || /32535/.test(gov)) {
      var m325Case = { '02': 'mlcc0402', '03': 'mlcc0603', '04': 'mlcc0805', '05': 'mlcc1206', '06': 'mlcc1210', '07': 'mlcc1812', '08': 'mlcc2220' };
      var mc = raw.match(/^M32535(0[2-8])/);
      return (mc && m325Case[mc[1]]) || 'mlcc0805';
    }
    if (/^M123/.test(raw) || /^CDR/.test(raw) || /55681|123/.test(gov)) {
      if (/CDR32|M123[AB]1[26]/.test(raw)) return 'mlcc1206';
      if (/CDR33|M123[AB]1[37]/.test(raw)) return 'mlcc1210';
      if (/CDR34|M123[AB]22/.test(raw)) return 'mlcc1812';
      if (/CDR35|M123[AB]23/.test(raw)) return 'mlcc2220';
      return 'mlcc0805';
    }
    if (/^G311P829/.test(raw) || /311-P-829|S311P829/.test(gov)) {
      var g311Case = { A: 'rm0402', D: 'rm0603', E: 'mlcc0805', F: 'mlcc1206', R: 'mlcc1812' };
      var gm = raw.match(/^G311P829A([ABCDEFGHJKLMNPQR])/);
      return (gm && g311Case[gm[1]]) || 'mlcc0805';
    }
    if (/^CWR/.test(raw) || /55365|32700/.test(gov)) {
      var cwrCase29 = raw.match(/^CWR(?:29|26|19)[A-Z]{2}[0-9R]{3}[JKM][MPBRSCDT]([ABCDEFGHX])/);
      if (cwrCase29) {
        var c29 = cwrCase29[1];
        if (c29 === 'E') return 'cwr_b';
        if (c29 === 'F' || c29 === 'G') return 'cwr_c';
        if (c29 === 'X') return 'cwr_h';
        return 'cwr_' + c29.toLowerCase();
      }
      var cwrCase = raw.match(/^CWR\d{2}[A-Z]([ABCDH])/);
      if (cwrCase) return 'cwr_' + cwrCase[1].toLowerCase();
      return 'cwr_a';
    }
    if (/39006|^CLR/.test(raw + ' ' + gov)) return 'clr90_t1';
    if (/49470|87106/.test(raw + ' ' + gov)) return 'smps49470';
    if (/D38999|38999/.test(raw + ' ' + gov)) return 'd38999_15';
    if (/83513/.test(raw + ' ' + gov)) return 'mdm15';
    if (/55310/.test(raw + ' ' + gov)) return 'xo55310';
    if (/39016|83536/.test(raw + ' ' + gov)) return 'to5_relay';
    if (/^5962|^M38510|38535/.test(raw + ' ' + gov)) return 'cdfp14';
    if (/^JAN/.test(raw) || /19500/.test(gov)) return /1N/.test(raw) ? 'do213aa' : 'to257';
    return '';
  }

  function formatPicofarads(capCode) {
    if (capCode.indexOf('R') !== -1) {
      return capCode.replace('R', '.') + ' pF';
    }
    var pf = parseInt(capCode.slice(0, 2), 10) * Math.pow(10, parseInt(capCode.charAt(2), 10));
    if (pf >= 1000000) return (pf / 1000000) + ' µF (' + pf.toLocaleString() + ' pF)';
    if (pf >= 1000) return (pf / 1000) + ' nF (' + pf.toLocaleString() + ' pF)';
    return pf + ' pF';
  }

  function _decodePartOrStandardNumber(rawInput, searchIndex) {
    var input = String(rawInput || '').trim();
    if (!input) return null;
    var upper = input.toLocaleUpperCase().replace(/\s+/g, '');

    function findCatalogMatch(numberToLookup, alternateFiveDigitSmd) {
      if (!searchIndex || !numberToLookup) return null;
      var target = compactKey(numberToLookup);
      for (var i = 0; i < searchIndex.length; i++) {
        if ((searchIndex[i].numberCompact || compactKey(searchIndex[i].number)) === target) {
          return searchIndex[i];
        }
      }
      if (alternateFiveDigitSmd) {
        var bareKey = compactKey(alternateFiveDigitSmd);
        var fallbackBare = null;
        for (var s = 0; s < searchIndex.length; s++) {
          if ((searchIndex[s].numberCompact || compactKey(searchIndex[s].number)) === bareKey) {
            if (searchIndex[s].source === 'DLA' && /5962|Microcircuit|SMD/i.test(searchIndex[s].metadata || '')) {
              return searchIndex[s];
            }
            if (!fallbackBare) fallbackBare = searchIndex[s];
          }
        }
        if (fallbackBare) return fallbackBare;
      }
      var stripped = compactKey(stripTrailingRevision(numberToLookup).base);
      for (var j = 0; j < searchIndex.length; j++) {
        var base = compactKey(stripTrailingRevision(searchIndex[j].number).base);
        if (base === stripped) return searchIndex[j];
      }
      return null;
    }

    var m;

    // 1. Full or partial DLA SMD PIN: 5962R0050101VXC, 5962-0053601Q2A, 5962-8957201EA, or 5962-00501
    if ((m = upper.match(/^(5962)([-MDPLRFGH])(\d{5})(?:(\d{2})(?:([VQMNPTY])([A-Z0-9])([ABCX])|([A-Z0-9])([ABCX])))?$/))) {
      var baseDrawing = '5962-' + m[3];
      var segments = [
        { code: m[1], label: 'FSC', meaning: 'Federal Supply Class 5962 — Microcircuits', tone: 'blue' },
        { code: m[2], label: 'RHA Level', meaning: RHA_LEVELS[m[2]] || 'Radiation designator', tone: m[2] === '-' ? 'neutral' : 'teal' },
        { code: m[3], label: 'Base Drawing', meaning: 'DLA Standard Microcircuit Drawing ' + baseDrawing, tone: 'blue' }
      ];
      if (m[4]) {
        segments.push({ code: m[4], label: 'Device Type', meaning: 'Device Type ' + m[4] + ' (electrical/functional variant in drawing)', tone: 'neutral' });
        if (m[5]) {
          segments.push({ code: m[5], label: 'Device Class', meaning: SMD_CLASSES[m[5]] || 'Device quality class ' + m[5], tone: m[5] === 'V' || m[5] === 'Y' ? 'gold' : 'teal' });
          segments.push({ code: m[6], label: 'Case Outline', meaning: CASE_OUTLINES[m[6]] || 'Case outline code ' + m[6] + ' (see drawing)', tone: 'neutral' });
          segments.push({ code: m[7], label: 'Lead Finish', meaning: LEAD_FINISHES[m[7]] || 'Lead finish code ' + m[7], tone: 'neutral' });
        } else if (m[8]) {
          segments.push({ code: m[8], label: 'Case Outline', meaning: CASE_OUTLINES[m[8]] || 'Case outline code ' + m[8] + ' (see drawing)', tone: 'neutral' });
          segments.push({ code: m[9], label: 'Lead Finish', meaning: LEAD_FINISHES[m[9]] || 'Lead finish code ' + m[9], tone: 'neutral' });
        }
      }
      return {
        input: input,
        kind: m[4] ? 'DLA SMD Part Identification Number (PIN)' : 'DLA Standard Microcircuit Drawing (SMD)',
        governingSpec: 'MIL-PRF-38535 / DLA Weapons Support',
        baseNumber: baseDrawing,
        segments: segments,
        catalogMatch: findCatalogMatch(baseDrawing, m[3])
      };
    }

    // 2. JAN Microcircuit: M38510/10101BCA
    if ((m = upper.match(/^(M38510)\/(\d{3})(\d{2})([SB])([A-Z0-9])([ABCX])$/))) {
      var slashSheet = 'MIL-M-38510/' + m[2];
      return {
        input: input,
        kind: 'JAN Microcircuit Part Number (MIL-M-38510)',
        governingSpec: 'MIL-PRF-38535 / MIL-M-38510',
        baseNumber: 'MIL-PRF-38535',
        segments: [
          { code: m[1], label: 'Specification', meaning: 'Military Microcircuit General Spec (transitioned to MIL-PRF-38535)', tone: 'blue' },
          { code: '/' + m[2], label: 'Detail Spec', meaning: 'Slash sheet ' + slashSheet, tone: 'teal' },
          { code: m[3], label: 'Device Type', meaning: 'Device Type ' + m[3], tone: 'neutral' },
          { code: m[4], label: 'Product Level', meaning: m[4] === 'S' ? 'Class S — Spaceflight level screening' : 'Class B — Military level screening', tone: m[4] === 'S' ? 'gold' : 'teal' },
          { code: m[5], label: 'Case Outline', meaning: CASE_OUTLINES[m[5]] || 'Case outline ' + m[5], tone: 'neutral' },
          { code: m[6], label: 'Lead Finish', meaning: LEAD_FINISHES[m[6]] || 'Lead finish ' + m[6], tone: 'neutral' }
        ],
        catalogMatch: findCatalogMatch('MIL-PRF-38535')
      };
    }

    // 2b. MIL-PRF-19500 Discrete Semiconductors: JANTXV2N2222A, JANS1N4148-1, JANSR2N7470, JANTXVR2N3904UB
    if ((m = upper.match(/^(JANS|JANTXV|JANTX|JANHC|JANKC|JAN)([MDPLRFGH])?((?:1N|2N|3N|4N)\d{3,5})([A-Z])?(?:(UB[A-Z]{0,2}|U[A234SR]|SMD[\d.]*|LCC)|(-\d))?$/))) {
      var janLevelMap = {
        JAN: 'JAN — Basic QPL military qualification (Group A/B/C lot sampling; no 100% burn-in)',
        JANTX: 'JANTX — 100% screened military discrete (temp cycle, burn-in, seal, PDA ≤ 10%)',
        JANTXV: 'JANTXV — JANTX screening + 100% pre-cap internal visual inspection',
        JANS: 'JANS — Spaceflight-grade discrete (wafer lot acceptance, PIND, X-ray, 240 hr burn-in, PDA ≤ 5%)',
        JANHC: 'JANHC — Class H (military) qualified unencapsulated semiconductor die element',
        JANKC: 'JANKC — Class K (space) qualified unencapsulated semiconductor die element'
      };
      var jedecPrefixMap = {
        '1N': 'Diode / Rectifier / Zener / TVS (1N series)',
        '2N': 'Transistor / MOSFET / BJT / Thyristor (2N series)',
        '3N': 'Dual-Gate / 4-Terminal Semiconductor (3N series)',
        '4N': 'Optocoupler / Optoelectronic Device (4N series)'
      };
      var janPkgMap = {
        UB: 'Ceramic 3-pad surface-mount LCC package (UB)',
        UBC: 'Ceramic LCC with ceramic lid (UBC)',
        UA: 'Ceramic 4-pad surface-mount LCC package (UA)',
        U2: 'Surface-mount leadless ceramic package (U2)',
        U3: 'Surface-mount leadless ceramic package (U3)',
        U4: 'Surface-mount leadless ceramic package (U4)',
        US: 'Surface-mount MELF / round-body diode package (US)',
        UR: 'Surface-mount MELF / glass-body diode package (UR)',
        LCC: 'Leadless Chip Carrier (LCC)',
        SMD: 'Surface-mount power package (SMD)'
      };
      var jedecType = m[3] + (m[4] || '');
      var janSegs = [
        { code: m[1], label: 'Quality Level', meaning: janLevelMap[m[1]] || ('MIL-PRF-19500 level ' + m[1]), tone: m[1] === 'JANS' || m[1] === 'JANKC' ? 'gold' : 'blue' }
      ];
      if (m[2]) {
        janSegs.push({ code: m[2], label: 'RHA Level', meaning: RHA_LEVELS[m[2]] || ('Radiation designator ' + m[2]), tone: 'teal' });
      }
      janSegs.push({
        code: jedecType,
        label: 'JEDEC Type',
        meaning: jedecType + ' — ' + (jedecPrefixMap[m[3].slice(0, 2)] || 'Discrete semiconductor'),
        tone: 'blue'
      });
      if (m[5]) {
        var pkgKey = m[5].indexOf('SMD') === 0 ? 'SMD' : m[5];
        janSegs.push({ code: m[5], label: 'Package', meaning: janPkgMap[pkgKey] || ('Surface-mount / package variant ' + m[5]), tone: 'neutral' });
      }
      if (m[6]) {
        janSegs.push({ code: m[6], label: 'Construction', meaning: m[6] === '-1' ? 'Metallurgical bond / improved construction (-1)' : ('Construction variant ' + m[6]), tone: 'neutral' });
      }
      return {
        input: input,
        kind: 'MIL-PRF-19500 Discrete Semiconductor PIN',
        governingSpec: 'MIL-PRF-19500 / MIL-STD-750',
        baseNumber: 'MIL-PRF-19500',
        segments: janSegs,
        catalogMatch: findCatalogMatch('MIL-PRF-19500')
      };
    }

    // 2c. MIL-PRF-55342 Chip Resistors: M55342K06B10E0R, M55342H12B100DRT1, D55342K07B49D9S
    if ((m = upper.match(/^([MD]55342)([EHKLM])(\d{2})([BCWUTGS])([A-Z0-9]{4})([CMPRSTUV])([A-Z0-9]{1,2})?$/))) {
      var r55342Tcr = {
        E: '±25 ppm/°C (Thin film precision)',
        H: '±50 ppm/°C (Thin film)',
        K: '±100 ppm/°C (Thin/thick film)',
        L: '±200 ppm/°C',
        M: '±300 ppm/°C'
      };
      var r55342Size = {
        '01': 'RM0502 (0.050 × 0.025 in · ~50 mW)',
        '02': 'RM0505 (0.055 × 0.050 in · ~125 mW)',
        '03': 'RM1005 (0.105 × 0.050 in · ~200 mW)',
        '04': 'RM1505 (0.155 × 0.050 in · ~150 mW)',
        '05': 'RM2208 (0.230 × 0.075 in · ~225 mW)',
        '06': 'RM0705 (0.080 × 0.050 in · ~150 mW)',
        '07': 'RM1206 (0.126 × 0.063 in · ~250 mW)',
        '08': 'RM2010 (0.209 × 0.098 in · ~800 mW)',
        '09': 'RM2512 (0.259 × 0.124 in · ~1.0 W)',
        '10': 'RM1010 (0.105 × 0.100 in · ~500 mW)',
        '11': 'RM0402 (0.042 × 0.022 in · ~50 mW)',
        '12': 'RM0603 (0.064 × 0.032 in · ~100 mW)'
      };
      var r55342Term = {
        B: 'Solderable nickel barrier with SnPb solder coating (wraparound)',
        C: 'Pre-tinned SnPb over nickel barrier (solderable)',
        W: 'Wire-bondable gold (Au) — hybrid assembly',
        U: 'Epoxy-bondable Pt/Pd/Ag — conductive adhesive',
        T: 'Space-level solderable nickel barrier w/SnPb (100% Group A)',
        G: 'Gold over nickel barrier (wire/epoxy/solderable)',
        S: 'Solderable termination (verify SnPb vs Pb-free on slash sheet)'
      };
      var r55342TolUnit = {
        A: { tol: '±0.1%', unit: 'Ω' }, B: { tol: '±0.1%', unit: 'kΩ' }, C: { tol: '±0.1%', unit: 'MΩ' },
        D: { tol: '±1%', unit: 'Ω' }, E: { tol: '±1%', unit: 'kΩ' }, F: { tol: '±1%', unit: 'MΩ' },
        G: { tol: '±2%', unit: 'Ω' }, H: { tol: '±2%', unit: 'kΩ' }, T: { tol: '±2%', unit: 'MΩ' },
        J: { tol: '±5%', unit: 'Ω' }, K: { tol: '±5%', unit: 'kΩ' }, L: { tol: '±5%', unit: 'MΩ' },
        M: { tol: '±10%', unit: 'Ω' }, N: { tol: '±10%', unit: 'kΩ' }, P: { tol: '±10%', unit: 'MΩ' }
      };
      var r55342FailRate = {
        C: 'Non-ER (Non-Established Reliability)',
        M: '1.0% / 1,000 hr failure rate (ER Level M)',
        P: '0.1% / 1,000 hr failure rate (ER Level P)',
        R: '0.01% / 1,000 hr failure rate (ER Level R)',
        S: '0.001% / 1,000 hr failure rate (ER Level S)',
        T: 'Space Level (100% screening, Group A/B, NASA Level 1)',
        U: 'Non-ER (COTS/reliability verification)',
        V: 'Space Level (verified per slash sheet)'
      };
      var valCode = m[5];
      var valMeaning = 'Resistance & tolerance code ' + valCode;
      var letterMatch = valCode.match(/[A-Z]/);
      if (letterMatch && r55342TolUnit[letterMatch[0]]) {
        var ltr = letterMatch[0];
        var idx = valCode.indexOf(ltr);
        var info = r55342TolUnit[ltr];
        var numStr;
        if (idx === 0) numStr = '0.' + valCode.slice(1);
        else if (idx === 3) numStr = valCode.slice(0, 3);
        else numStr = valCode.slice(0, idx) + '.' + valCode.slice(idx + 1);
        valMeaning = numStr + ' ' + info.unit + ' ' + info.tol + ' (letter ' + ltr + ' marks decimal, unit & tolerance)';
      }
      var rSegs = [
        { code: m[1], label: 'Spec Prefix', meaning: m[1].charAt(0) === 'D' ? 'D55342 — MIL-PRF-55342 slash-sheet chip resistor (DLA drawing)' : 'M55342 — MIL-PRF-55342 Established Reliability chip resistor', tone: 'blue' },
        { code: m[2], label: 'TCR', meaning: r55342Tcr[m[2]] || ('Characteristic ' + m[2]), tone: 'teal' },
        { code: m[3], label: 'Case Size', meaning: r55342Size[m[3]] || ('MIL-PRF-55342/' + m[3] + ' case size'), tone: 'neutral' },
        { code: m[4], label: 'Termination', meaning: r55342Term[m[4]] || ('Termination style ' + m[4]), tone: 'neutral' },
        { code: valCode, label: 'Value & Tol', meaning: valMeaning, tone: 'blue' },
        { code: m[6], label: 'Reliability', meaning: r55342FailRate[m[6]] || ('Product level ' + m[6]), tone: m[6] === 'T' || m[6] === 'S' ? 'gold' : 'teal' }
      ];
      if (m[7]) {
        rSegs.push({ code: m[7], label: 'Packaging', meaning: 'Packaging / option suffix ' + m[7] + ' (e.g., T/T1/TR = tape & reel, W/WS = waffle pack)', tone: 'neutral' });
      }
      return {
        input: input,
        kind: 'MIL-PRF-55342 Military Chip Resistor PIN',
        governingSpec: 'MIL-PRF-55342 (Slash Sheet /' + m[3] + ')',
        baseNumber: 'MIL-PRF-55342',
        segments: rSegs,
        catalogMatch: findCatalogMatch('MIL-PRF-55342')
      };
    }

    // 2d. MIL-PRF-55681 Ceramic Chip Capacitors (CDR): CDR01BP101BKZM, CDR31BX103AKZMAT
    if ((m = upper.match(/^(CDR(?:0[1-6]|3[1-7]))(BP|BX|BG)([0-9R]{3})([YZABC])([BCDFGJKM])([MNSUWYZ])([CMPRS])([A-Z0-9]{1,2})?$/))) {
      var cdrSize = {
        CDR01: '0805 case (0.080 × 0.050 in)', CDR02: '1805 case (0.180 × 0.050 in)',
        CDR03: '1808 case (0.180 × 0.080 in)', CDR04: '1812 case (0.180 × 0.125 in)',
        CDR05: '1825 case (0.180 × 0.250 in)', CDR06: '2225 case (0.225 × 0.250 in)',
        CDR31: '0805 case (metric/modern slash sheet)', CDR32: '1206 case (0.126 × 0.063 in)',
        CDR33: '1210 case (0.126 × 0.098 in)', CDR34: '1812 case (0.177 × 0.126 in)',
        CDR35: '1825 case (0.177 × 0.252 in)'
      };
      var cdrDiel = {
        BP: 'BP (C0G/NP0) — 0 ±30 ppm/°C, −55 to +125 °C (ultra-stable)',
        BX: 'BX (X7R-like) — ±15% (0 VDC), +15%/−25% (rated VDC), −55 to +125 °C',
        BG: 'BG — 0 +90/−20 ppm/°C, −55 to +125 °C'
      };
      var cdrVolt = { Y: '16 VDC', Z: '25 VDC', A: '50 VDC', B: '100 VDC', C: '200 VDC' };
      var cdrTol = { B: '±0.1 pF', C: '±0.25 pF', D: '±0.5 pF', F: '±1%', G: '±2%', J: '±5%', K: '±10%', M: '±20%' };
      var cdrTerm = {
        M: 'Palladium-silver (Pd/Ag)', N: 'Silver-nickel-gold (Ag-Ni-Au)',
        S: 'Solder coated (≥4% Pb)', U: 'Base metallization + barrier + solder coated (≥4% Pb)',
        W: 'Base metallization + barrier + SnPb plated', Y: 'Base metallization + barrier + 100% Sn (tin whisker review)',
        Z: 'Base metallization + barrier + SnPb tinned (≥4% Pb)'
      };
      var cdrFr = {
        C: 'Non-ER', M: '1.0% / 1,000 hr (Level M)', P: '0.1% / 1,000 hr (Level P)',
        R: '0.01% / 1,000 hr (Level R)', S: '0.001% / 1,000 hr (Level S)'
      };
      var capCode = m[3];
      var cdrSegs = [
        { code: m[1], label: 'Style & Size', meaning: m[1] + ' — ' + (cdrSize[m[1]] || 'MIL-PRF-55681 ceramic chip style'), tone: 'blue' },
        { code: m[2], label: 'Dielectric', meaning: cdrDiel[m[2]] || m[2], tone: 'teal' },
        { code: capCode, label: 'Capacitance', meaning: formatPicofarads(capCode), tone: 'blue' },
        { code: m[4], label: 'Rated Voltage', meaning: cdrVolt[m[4]] || ('Voltage code ' + m[4]), tone: 'neutral' },
        { code: m[5], label: 'Tolerance', meaning: cdrTol[m[5]] || ('Tolerance code ' + m[5]), tone: 'neutral' },
        { code: m[6], label: 'Termination', meaning: cdrTerm[m[6]] || ('Termination ' + m[6]), tone: 'neutral' },
        { code: m[7], label: 'Failure Rate', meaning: cdrFr[m[7]] || ('Level ' + m[7]), tone: m[7] === 'S' || m[7] === 'R' ? 'gold' : 'teal' }
      ];
      if (m[8]) {
        cdrSegs.push({ code: m[8], label: 'Option / Pack', meaning: 'Packaging / option code ' + m[8] + ' (e.g., AT/AR = tape & reel, AB = bulk)', tone: 'neutral' });
      }
      return {
        input: input,
        kind: 'MIL-PRF-55681 Ceramic Chip Capacitor (CDR)',
        governingSpec: 'MIL-PRF-55681',
        baseNumber: 'MIL-PRF-55681',
        segments: cdrSegs,
        catalogMatch: findCatalogMatch('MIL-PRF-55681')
      };
    }

    // 2d-1. MIL-PRF-123 Space-Grade High-Reliability PME MLCCs: M123A10BPC102KZ, M123A05BXB104KS
    if ((m = upper.match(/^(M123)([AB])(\d{2})(BP|BX)([BCD])([0-9R]{3})([BCDFGJKM])([SZWYMN])([A-Z0-9]{0,2})$/))) {
      var m123Level = {
        A: 'Space Screening + 100% Ultrasonic Scan (CSAM), PBA & Group A/B/C Lot Acceptance',
        B: 'Space Screening + Destructive Physical Analysis (100% CSAM)'
      };
      var m123Cases = {
        '10': '0805 case (CKS51 style)',
        '11': '1210 leaded / CKS52 style',
        '12': '1206 case (CKS52 style)',
        '13': '1210 case (CKS53 style)',
        '16': '1206 thin-profile style',
        '17': '1210 high-CV style',
        '21': '0805 CKS55 style',
        '22': '1812 style (CKS56)',
        '23': '2225 style (CKS57)',
        '01': 'Radial CKS05 molded PME cap',
        '02': 'Radial CKS06 molded PME cap',
        '04': 'Axial CKS11 PME cap',
        '05': 'Axial CKS12 PME cap'
      };
      var m123Volt = { B: '50 VDC', C: '100 VDC', D: '200 VDC' };
      var m123Tol = { B: '±0.1 pF', C: '±0.25 pF', D: '±0.5 pF', F: '±1%', G: '±2%', J: '±5%', K: '±10%', M: '±20%' };
      var m123Term = {
        M: 'Palladium-silver (Pd/Ag)',
        S: 'Solder-coated barrier (SnPb ≥4% Pb)',
        Z: 'Ni barrier + SnPb plated (≥4% Pb)',
        W: 'Solder-dipped barrier',
        Y: '100% Sn finish (tin-whisker waiver required)',
        N: 'Gold-plated / wirebond barrier'
      };
      var m123Segs = [
        { code: m[1], label: 'Space Spec', meaning: 'MIL-PRF-123 Spaceflight High-Reliability PME MLCC', tone: 'gold' },
        { code: m[2], label: 'Assurance Opt', meaning: m123Level[m[2]] || ('Qualification option ' + m[2]), tone: 'gold' },
        { code: m[3], label: 'Slash / Case', meaning: m123Cases[m[3]] || ('MIL-PRF-123/' + m[3] + ' package style'), tone: 'teal' },
        { code: m[4], label: 'Dielectric', meaning: m[4] === 'BP' ? 'BP (C0G/NP0, 0 ±30 ppm/°C)' : 'BX (X7R-class, −55 to +125 °C)', tone: 'teal' },
        { code: m[5], label: 'Rated Voltage', meaning: m123Volt[m[5]] || m[5], tone: 'neutral' },
        { code: m[6], label: 'Capacitance', meaning: formatPicofarads(m[6]), tone: 'blue' },
        { code: m[7], label: 'Tolerance', meaning: m123Tol[m[7]] || m[7], tone: 'neutral' },
        { code: m[8], label: 'Termination', meaning: m123Term[m[8]] || ('Termination ' + m[8]), tone: 'neutral' }
      ];
      if (m[9]) {
        m123Segs.push({ code: m[9], label: 'Pack / Option', meaning: 'Option / packaging code ' + m[9], tone: 'neutral' });
      }
      return {
        input: input,
        kind: 'MIL-PRF-123 Spaceflight PME MLCC PIN',
        governingSpec: 'MIL-PRF-123',
        baseNumber: 'MIL-PRF-123',
        segments: m123Segs,
        catalogMatch: findCatalogMatch('MIL-PRF-123')
      };
    }

    // 2d-2. MIL-PRF-32535 BME High-CV Ceramic Chip Capacitors: M3253504E2Z105KRTB
    if ((m = upper.match(/^(M32535)(0[2-8])(E1|E2|BP)([VWXYZABC])([0-9R]{3})([BCDFGJKM])([DGHMRUVZ])([MT])(B)?(TR|\1)?$/))) {
      var m325Size = {
        '02': '0402 case (1.0 × 0.5 mm)', '03': '0603 case (1.6 × 0.8 mm)',
        '04': '0805 case (2.0 × 1.25 mm)', '05': '1206 case (3.2 × 1.6 mm)',
        '06': '1210 case (3.2 × 2.5 mm)', '07': '1812 case (4.5 × 3.2 mm)',
        '08': '2220 case (5.7 × 5.0 mm)'
      };
      var m325Diel = {
        E1: 'E1 (C0G / BP BME) — 0 ±30 ppm/°C, −55 to +125 °C',
        BP: 'BP (C0G BME) — 0 ±30 ppm/°C, −55 to +125 °C',
        E2: 'E2 (X7R BME) — ±15% (0 VDC), −55 to +125 °C (check DC bias!)'
      };
      var m325Volt = { V: '4 VDC', W: '6.3 VDC', X: '10 VDC', Y: '16 VDC', Z: '25 VDC', A: '50 VDC', B: '100 VDC', C: '200 VDC' };
      var m325Tol = { B: '±0.1 pF', C: '±0.25 pF', D: '±0.5 pF', F: '±1%', G: '±2%', J: '±5%', K: '±10%', M: '±20%' };
      var m325Term = {
        R: 'R — Flexible termination (conductive epoxy) + Sn/Pb solder plated (Flexiterm® / KEMET Flex)',
        V: 'V — Flexible termination (conductive epoxy) + Ni/Au gold plated',
        Z: 'Z — Standard rigid Ni barrier + Sn/Pb solder plated (≥3% Pb)',
        D: 'D — Sn/Pb solder dipped (standard non-flex)',
        G: 'G — Nickel gold-plated (RoHS compliant Au finish)',
        U: 'U — Legacy Ni barrier + SnPb solder coated',
        M: 'M — Legacy standard Ni barrier + SnPb plated',
        H: 'H — Legacy solder dipped variant'
      };
      var m325Lvl = {
        M: 'Level M — Standard Military Reliability (100% burn-in)',
        T: 'Level T — High-Rel Space (100% SAM ≥0805, 100% thermal shock, lot DPA)'
      };
      var m325Cap = m[5];
      var m325Segs = [
        { code: m[1], label: 'Base Spec', meaning: 'MIL-PRF-32535 BME High-CV Surface-Mount MLCC', tone: 'blue' },
        { code: m[2], label: 'Slash / Case', meaning: 'MIL-PRF-32535/' + m[2] + ' — ' + (m325Size[m[2]] || m[2]), tone: 'teal' },
        { code: m[3], label: 'Dielectric', meaning: m325Diel[m[3]] || m[3], tone: 'teal' },
        { code: m[4], label: 'Rated Voltage', meaning: m325Volt[m[4]] || m[4], tone: 'neutral' },
        { code: m325Cap, label: 'Capacitance', meaning: formatPicofarads(m325Cap), tone: 'blue' },
        { code: m[6], label: 'Tolerance', meaning: m325Tol[m[6]] || m[6], tone: 'neutral' },
        { code: m[7], label: 'Termination', meaning: m325Term[m[7]] || ('Termination code ' + m[7]), tone: 'neutral' },
        { code: m[8], label: 'Product Level', meaning: m325Lvl[m[8]] || m[8], tone: m[8] === 'T' ? 'gold' : 'teal' }
      ];
      if (m[9]) m325Segs.push({ code: 'B', label: 'Electrode', meaning: 'Base Metal Electrode (BME Ni/Cu)', tone: 'neutral' });
      if (m[10]) m325Segs.push({ code: 'TR', label: 'Packaging', meaning: 'Tape & Reel packaging', tone: 'neutral' });
      return {
        input: input,
        kind: 'MIL-PRF-32535 BME Ceramic Chip Capacitor',
        governingSpec: 'MIL-PRF-32535',
        baseNumber: 'MIL-PRF-32535',
        segments: m325Segs,
        catalogMatch: findCatalogMatch('MIL-PRF-32535')
      };
    }

    // 2d-2b. NASA GSFC S-311-P-829 Extended-Range PME MLCC: G311P829AEX105K5N1
    if ((m = upper.match(/^G311P829(A)([ABCDEFGHJKLMNPQR])([NX])([0-9R]{3})([ABCDFGHJKL])([1-7])([PNGH])([1-4])$/))) {
      var s311Sizes = {
        A: '0402 case (0.040 × 0.020")', B: '0403 case', C: '0504 case', D: '0603 case (0.063 × 0.032")',
        E: '0805 case (0.080 × 0.050")', F: '1206 case (0.126 × 0.063")', G: '1209 case', H: '1725 case',
        J: '2225 case', K: '1712 case', L: '0502 case', M: '0306 rev-geom', N: '0508 rev-geom',
        P: '0612 rev-geom', Q: '0912 rev-geom', R: '1812 case (0.180 × 0.125")'
      };
      var s311Tols = {
        A: '±0.05 pF', B: '±0.10 pF', C: '±0.25 pF', D: '±0.50 pF',
        F: '±1%', G: '±2%', J: '±5%', K: '±10%', L: '+20% / −10%'
      };
      var s311Volts = { '1': '25 VDC', '2': '50 VDC', '3': '100 VDC', '4': '5 VDC', '5': '10 VDC', '6': '16 VDC', '7': '6.3 VDC' };
      var s311Terms = {
        P: 'PdAg alloy (conductive epoxy attach only)',
        N: 'Ni barrier + Sn/Pb plated (≥4% Pb)',
        G: 'Ag-Ni-Au plated (wire bond)',
        H: 'Thick film gold (conductive epoxy / wire bond)'
      };
      var s311Packs = {
        '1': '7" Tape & Reel, unmarked', '2': '7" Tape & Reel, marked (≥0805)',
        '3': 'Waffle pack, unmarked', '4': 'Waffle pack, marked (≥0805)'
      };
      return {
        input: input,
        kind: 'NASA GSFC S-311-P-829 Rev K Extended-Range PME MLCC',
        governingSpec: 'NASA S-311-P-829',
        baseNumber: 'S-311-P-829',
        segments: [
          { code: 'G311P829', label: 'GSFC Spec', meaning: 'NASA S-311-P-829 Extended-Range PME Chip Capacitor (Presidio QPLD)', tone: 'blue' },
          { code: m[1], label: 'CSAM', meaning: '100% Ultrasonic Examination per MIL-PRF-123', tone: 'gold' },
          { code: m[2], label: 'Size Code', meaning: s311Sizes[m[2]] || m[2], tone: 'teal' },
          { code: m[3], label: 'Dielectric', meaning: m[3] === 'N' ? 'NPO / C0G (0 ±30 ppm/°C)' : 'X7R (±15%, −55 to +125 °C)', tone: 'teal' },
          { code: m[4], label: 'Capacitance', meaning: formatPicofarads(m[4]), tone: 'blue' },
          { code: m[5], label: 'Tolerance', meaning: s311Tols[m[5]] || m[5], tone: 'neutral' },
          { code: m[6], label: 'Rated Voltage', meaning: s311Volts[m[6]] || m[6], tone: 'neutral' },
          { code: m[7], label: 'Termination', meaning: s311Terms[m[7]] || m[7], tone: 'neutral' },
          { code: m[8], label: 'Pack / Mark', meaning: s311Packs[m[8]] || m[8], tone: 'neutral' }
        ],
        catalogMatch: findCatalogMatch('S-311-P-829')
      };
    }

    // 2d-3. MIL-PRF-55365 Solid Tantalum Chip Capacitors (CWR): CWR29KH106KCBA, CWR11KH155KCBA
    if ((m = upper.match(/^(CWR(?:06|09|11|19|26|29))([CDFHJKMN])([HKCB])([0-9R]{3})([JKM])([MPBRSCDT])([ABCDEFGHX])?([ABCZ])?$/))) {
      var cwrStyles = {
        CWR06: 'MIL-PRF-55365/4 — Conformal-style molded tantalum',
        CWR09: 'MIL-PRF-55365/6 — Standard molded chip tantalum',
        CWR11: 'MIL-PRF-55365/8 — Standard molded chip tantalum (EIA metric)',
        CWR19: 'MIL-PRF-55365/9 — Extended-range molded tantalum',
        CWR26: 'MIL-PRF-55365/10 — Conformal-coated high-CV tantalum',
        CWR29: 'MIL-PRF-55365/11 — Low-ESR molded chip tantalum (space/hi-rel)'
      };
      var cwrVolts = { C: '4 VDC', D: '6 VDC', F: '10 VDC', H: '15 VDC', J: '20 VDC', K: '25 VDC', M: '35 VDC', N: '50 VDC' };
      var cwrTerms = { H: 'Solder plated (SnPb)', K: 'Fused solder plated', C: 'Hot solder dipped', B: 'Gold plated (epoxy / wire-bond)' };
      var cwrFrs = {
        M: '1.0%/1k hr Exp', P: '0.1%/1k hr Exp', R: '0.01%/1k hr Exp', S: '0.001%/1k hr Exp',
        B: '0.1%/1k hr Weibull', C: '0.01%/1k hr Weibull', D: '0.001%/1k hr Weibull', T: 'Space Grade (0.001%/1k hr Weibull)'
      };
      var cwrCases = {
        A: 'Case A (2.54 × 1.27 × 1.27 mm · Low Profile 1005)',
        B: 'Case B (3.81 × 1.27 × 1.27 mm · Low Profile 1505)',
        C: 'Case C (5.08 × 1.27 × 1.27 mm · Low Profile 2005)',
        D: 'Case D (3.81 × 2.54 × 1.27 mm · Low Profile 1510)',
        E: 'Case E (5.08 × 2.54 × 1.27 mm · Low Profile 2010)',
        F: 'Case F (5.59 × 3.43 × 1.78 mm · Std 2214)',
        G: 'Case G (6.73 × 2.79 × 2.79 mm · High-CV 2711)',
        H: 'Case H (7.24 × 3.81 × 2.79 mm · High-CV 2915)',
        X: 'Case X (6.93 × 5.41 × 2.74 mm · Extended High-CV 2721)'
      };
      var cwrSurges = { A: '10 cycles @ +25 °C', B: '10 cycles @ −55/+85 °C', C: '10 cycles @ −55/+85 °C (Before Weibull)', Z: 'Standard / none' };
      var cwrCap = m[4];
      var cwrSegs = [
        { code: m[1], label: 'Style', meaning: cwrStyles[m[1]] || m[1], tone: 'blue' },
        { code: m[2], label: 'Rated Voltage', meaning: cwrVolts[m[2]] || m[2], tone: 'teal' },
        { code: m[3], label: 'Termination', meaning: cwrTerms[m[3]] || m[3], tone: 'neutral' },
        { code: cwrCap, label: 'Capacitance', meaning: formatPicofarads(cwrCap), tone: 'blue' },
        { code: m[5], label: 'Tolerance', meaning: m[5] === 'J' ? '±5%' : m[5] === 'K' ? '±10%' : '±20%', tone: 'neutral' },
        { code: m[6], label: 'Failure Rate', meaning: cwrFrs[m[6]] || m[6], tone: (m[6] === 'T' || m[6] === 'D' || m[6] === 'S') ? 'gold' : 'teal' }
      ];
      if (m[7]) {
        if (m[1] === 'CWR29' || m[1] === 'CWR19' || m[1] === 'CWR26') {
          cwrSegs.push({ code: m[7], label: 'Case Size', meaning: cwrCases[m[7]] || ('Case ' + m[7]), tone: 'teal' });
        } else {
          cwrSegs.push({ code: m[7], label: 'Surge Test', meaning: cwrSurges[m[7]] || ('Option ' + m[7]), tone: 'neutral' });
        }
      }
      if (m[8]) {
        cwrSegs.push({ code: m[8], label: 'Surge Test', meaning: cwrSurges[m[8]] || ('Option ' + m[8]), tone: 'neutral' });
      }
      return {
        input: input,
        kind: 'MIL-PRF-55365 Solid Tantalum Capacitor (CWR)',
        governingSpec: 'MIL-PRF-55365',
        baseNumber: 'MIL-PRF-55365',
        segments: cwrSegs,
        catalogMatch: findCatalogMatch('MIL-PRF-55365')
      };
    }

    // 2e. MIL-PRF-39003 (Tantalum) & MIL-PRF-39014 (Ceramic) Slash-Sheet Capacitors
    if ((m = upper.match(/^(M39003|M39014)\/(\d{2})-(\d{4})([A-Z])?$/))) {
      var isTant = m[1] === 'M39003';
      var capSpec = isTant ? 'MIL-PRF-39003' : 'MIL-PRF-39014';
      var slashMap = isTant
        ? { '01': 'CSR13 — Axial hermetic solid tantalum (standard)', '03': 'CSR23 — Extended-capacitance axial tantalum', '06': 'CSR33 — High-CV axial tantalum', '09': 'CSR21 — High-frequency / low-ESR tantalum', '10': 'CSS13 — Space-level axial tantalum' }
        : { '01': 'CKR05 — Molded radial ceramic (0.200 in lead spacing)', '02': 'CKR06 — Molded radial ceramic (0.200 in, larger CV)', '05': 'CKR11/CKR12 — Molded axial ceramic', '22': 'CKR22 — 2-pin DIP ceramic' };
      var capSegs = [
        { code: m[1], label: 'Specification', meaning: isTant ? 'MIL-PRF-39003 — Solid Electrolyte Tantalum Capacitor (ER)' : 'MIL-PRF-39014 — Fixed Ceramic Dielectric Capacitor (ER)', tone: 'blue' },
        { code: '/' + m[2], label: 'Slash Sheet', meaning: slashMap[m[2]] || (capSpec + '/' + m[2] + ' detail sheet'), tone: 'teal' },
        { code: '-' + m[3], label: 'Dash Number', meaning: 'Table-indexed capacitance, voltage, tolerance & failure rate (see ' + capSpec + '/' + m[2] + ')', tone: 'blue' }
      ];
      if (m[4]) {
        capSegs.push({ code: m[4], label: 'Option Suffix', meaning: m[4] === 'H' ? 'Surge current / Weibull high-reliability option (H)' : ('Reliability / packaging option ' + m[4]), tone: 'gold' });
      }
      return {
        input: input,
        kind: isTant ? 'MIL-PRF-39003 Solid Tantalum Capacitor PIN' : 'MIL-PRF-39014 Ceramic Capacitor PIN',
        governingSpec: capSpec,
        baseNumber: capSpec,
        segments: capSegs,
        catalogMatch: findCatalogMatch(capSpec)
      };
    }

    // 2f. MIL-DTL-38999 Circular Connectors: D38999/26WD35PN
    if ((m = upper.match(/^(D38999)\/(\d{2})([WFJMTZKSYNGRC])([A-HJ])([A-Z0-9]{1,3})([PSABHJ])([NABCDE])$/))) {
      var d38999Style = {
        '20': 'Series III Wall-Mount Square Flange Receptacle (threaded)',
        '21': 'Series III Box-Mount Hermetic Receptacle',
        '23': 'Series III Jam-Nut Hermetic Receptacle',
        '24': 'Series III Jam-Nut Receptacle (threaded)',
        '25': 'Series III Solder-Mount Hermetic Receptacle',
        '26': 'Series III Straight Plug (self-locking tri-start thread)',
        '27': 'Series III Weld-Mount Hermetic Receptacle',
        '29': 'Series III Lanyard Release Plug (Pin)',
        '30': 'Series III Lanyard Release Plug (Socket)',
        '40': 'Series IV Wall-Mount Receptacle (breech-lock)',
        '44': 'Series IV Jam-Nut Receptacle (breech-lock)',
        '46': 'Series IV Straight Plug (breech-lock)'
      };
      var d38999Finish = {
        W: 'Olive Drab Cadmium over Electroless Ni (500 hr salt spray, −65 to +175 °C, conductive)',
        F: 'Electroless Nickel (48 hr salt spray, −65 to +200 °C, RoHS/space-preferred)',
        J: 'Composite shell, Olive Drab Cadmium (2,000 hr salt spray, lightweight)',
        M: 'Composite shell, Electroless Nickel (2,000 hr salt spray, RoHS, lightweight)',
        T: 'Nickel Fluorocarbon Polymer / Durmalon (500 hr salt spray, RoHS, −65 to +175 °C)',
        Z: 'Black Zinc-Nickel (500 hr salt spray, RoHS, conductive, −65 to +175 °C)',
        K: 'Passivated Stainless Steel, firewall (−65 to +200 °C)',
        S: 'Electrodeposited Nickel on Stainless Steel, firewall (−65 to +200 °C)',
        Y: 'Passivated Stainless Steel, hermetic (−65 to +200 °C)',
        N: 'Electrodeposited Nickel on Stainless Steel, hermetic',
        G: 'Space-grade Electroless Nickel (low outgassing)'
      };
      var d38999Shell = {
        A: 'Shell Size 9 (A)', B: 'Shell Size 11 (B)', C: 'Shell Size 13 (C)',
        D: 'Shell Size 15 (D)', E: 'Shell Size 17 (E)', F: 'Shell Size 19 (F)',
        G: 'Shell Size 21 (G)', H: 'Shell Size 23 (H)', J: 'Shell Size 25 (J)'
      };
      var d38999Contact = {
        P: 'Pin contacts (500 mating cycles)', S: 'Socket contacts (500 mating cycles)',
        A: 'Pin insert — supplied LESS pin contacts', B: 'Socket insert — supplied LESS socket contacts',
        H: 'Pin contacts (1,500 mating cycles — high durability)', J: 'Socket contacts (1,500 mating cycles — high durability)'
      };
      return {
        input: input,
        kind: 'MIL-DTL-38999 High-Density Circular Connector PIN',
        governingSpec: 'MIL-DTL-38999 (Slash Sheet /' + m[2] + ')',
        baseNumber: 'MIL-DTL-38999',
        segments: [
          { code: m[1], label: 'Specification', meaning: 'MIL-DTL-38999 — High-density, environmentally resistant circular connector', tone: 'blue' },
          { code: '/' + m[2], label: 'Shell Style', meaning: d38999Style[m[2]] || ('MIL-DTL-38999/' + m[2] + ' connector style'), tone: 'teal' },
          { code: m[3], label: 'Finish / Class', meaning: d38999Finish[m[3]] || ('Material / finish class ' + m[3]), tone: m[3] === 'G' || m[3] === 'K' ? 'gold' : 'teal' },
          { code: m[4], label: 'Shell Size', meaning: d38999Shell[m[4]] || ('Shell size code ' + m[4]), tone: 'blue' },
          { code: m[5], label: 'Insert Arr.', meaning: 'Insert arrangement ' + m[4] + '-' + m[5] + ' (pin count & contact gauge per MIL-STD-1560)', tone: 'neutral' },
          { code: m[6], label: 'Contact Type', meaning: d38999Contact[m[6]] || ('Contact style ' + m[6]), tone: 'neutral' },
          { code: m[7], label: 'Keying', meaning: m[7] === 'N' ? 'Normal (N) polarization keying' : ('Alternate keying position ' + m[7]), tone: 'neutral' }
        ],
        catalogMatch: findCatalogMatch('MIL-DTL-38999')
      };
    }

    // 2g. MIL-DTL-83513 Micro-D Connectors: M83513/01-A01N, M83513/03-C02C
    if ((m = upper.match(/^(M83513)\/(\d{2})-([A-H])(\d{2})([NCKPWT])([A-Z0-9]{0,4})$/))) {
      var m83513Style = {
        '01': 'Plug connector, solder pot',
        '02': 'Receptacle connector, solder pot',
        '03': 'Plug connector, pre-wired insulated pigtail',
        '04': 'Receptacle connector, pre-wired insulated pigtail',
        '05': 'Jackscrew / mounting hardware kit',
        '10': 'Plug connector, vertical PCB mount (narrow)',
        '11': 'Receptacle connector, vertical PCB mount (narrow)',
        '13': 'Plug connector, right-angle PCB mount (90°)',
        '14': 'Receptacle connector, right-angle PCB mount (90°)'
      };
      var m83513ShellMap = {
        A: '9 contacts (Size A)', B: '15 contacts (Size B)', C: '21 contacts (Size C)',
        D: '25 contacts (Size D)', E: '31 contacts (Size E)', F: '37 contacts (Size F)',
        G: '51 contacts (Size G)', H: '100 contacts (Size H)'
      };
      var m83513Finish = {
        C: 'Cadmium plated aluminum shell (avoid in vacuum/space)',
        N: 'Electroless nickel plated shell (RoHS/space preferred)',
        P: 'Passivated stainless steel shell (space/corrosive)',
        K: 'Zinc-nickel / conductive finish',
        W: 'Space-grade NASA GSFC low-outgassing / Mod 429',
        T: 'Nickel-TFE / Durmalon finish'
      };
      var m835Segs = [
        { code: m[1], label: 'Specification', meaning: 'MIL-DTL-83513 — Microminiature D (0.050 in pitch) connector', tone: 'blue' },
        { code: '/' + m[2], label: 'Configuration', meaning: m83513Style[m[2]] || ('MIL-DTL-83513/' + m[2] + ' configuration'), tone: 'teal' },
        { code: m[3] + m[4], label: 'Shell & Wire/Lead', meaning: (m83513ShellMap[m[3]] || ('Size ' + m[3])) + ' · harness/lead code ' + m[4], tone: 'blue' },
        { code: m[5], label: 'Shell Finish', meaning: m83513Finish[m[5]] || ('Finish code ' + m[5]), tone: m[5] === 'N' || m[5] === 'P' || m[5] === 'W' ? 'gold' : 'teal' }
      ];
      if (m[6]) {
        m835Segs.push({ code: m[6], label: 'Mod / Suffix', meaning: 'Option / hardware suffix ' + m[6] + (m[6].indexOf('429') !== -1 ? ' (NASA Mod 429 space screening)' : ''), tone: 'neutral' });
      }
      return {
        input: input,
        kind: 'MIL-DTL-83513 Micro-D Connector PIN',
        governingSpec: 'MIL-DTL-83513 (Slash Sheet /' + m[2] + ')',
        baseNumber: 'MIL-DTL-83513',
        segments: m835Segs,
        catalogMatch: findCatalogMatch('MIL-DTL-83513')
      };
    }

    // 2h. MIL-DTL-55302 Two-Piece PWB Connectors: M55302/139-01, M55302/61-A10
    if ((m = upper.match(/^(M55302)\/(\d{2,3})(?:-([A-Z0-9-]+))?$/))) {
      var seg553 = [
        { code: m[1], label: 'Specification', meaning: 'MIL-DTL-55302 — Two-piece printed wiring board pin/socket connector', tone: 'blue' },
        { code: '/' + m[2], label: 'Slash Sheet', meaning: 'MIL-DTL-55302/' + m[2] + ' detail specification', tone: 'teal' }
      ];
      if (m[3]) seg553.push({ code: '-' + m[3], label: 'Variant / Dash', meaning: 'Dash configuration & contact count (' + m[3] + ')', tone: 'neutral' });
      return {
        input: input,
        kind: 'MIL-DTL-55302 Two-Piece PWB Connector PIN',
        governingSpec: 'MIL-DTL-55302',
        baseNumber: 'MIL-DTL-55302',
        segments: seg553,
        catalogMatch: findCatalogMatch('MIL-DTL-55302')
      };
    }

    // 2i. MIL-PRF-27 Transformers & Inductors: M27/120-04, M27/99-01
    if ((m = upper.match(/^(M27)\/(\d{1,3})(?:-([A-Z0-9-]+))?$/))) {
      var seg27 = [
        { code: m[1], label: 'Specification', meaning: 'MIL-PRF-27 — Audio, power & pulse transformer/inductor (check MIL-STD-981 for spaceflight)', tone: 'blue' },
        { code: '/' + m[2], label: 'Slash Sheet', meaning: 'MIL-PRF-27/' + m[2] + ' detail magnetic drawing', tone: 'teal' }
      ];
      if (m[3]) seg27.push({ code: '-' + m[3], label: 'Dash Number', meaning: 'Dash winding / electrical rating ' + m[3], tone: 'neutral' });
      return {
        input: input,
        kind: 'MIL-PRF-27 Magnetic Transformer / Inductor PIN',
        governingSpec: 'MIL-PRF-27 (verify MIL-STD-981 for Space)',
        baseNumber: 'MIL-PRF-27',
        segments: seg27,
        catalogMatch: findCatalogMatch('MIL-PRF-27')
      };
    }

    // 2j. MIL-PRF-55310 Hermetic Crystal Oscillators: M55310/16-B01A, MIL-PRF-55310/26-B01A
    if ((m = upper.match(/^(MIL-PRF-55310|M55310)\/(\d{2})(?:-([A-Z0-9-]+))?$/)) || (m = upper.match(/^(M55310)$/))) {
      var seg55310 = [
        { code: m[1], label: 'Specification', meaning: 'MIL-PRF-55310 — Hermetic crystal clock oscillator (Class 1 / Class 2 / Class S space)', tone: 'blue' }
      ];
      if (m[2]) seg55310.push({ code: '/' + m[2], label: 'Slash Sheet', meaning: 'MIL-PRF-55310/' + m[2] + ' oscillator outline & logic family', tone: 'teal' });
      if (m[3]) seg55310.push({ code: '-' + m[3], label: 'Dash / Option', meaning: 'Frequency, Class B/S screening & option code ' + m[3], tone: /S|B/.test(m[3]) ? 'gold' : 'neutral' });
      return {
        input: input,
        kind: 'MIL-PRF-55310 Crystal Oscillator PIN',
        governingSpec: 'MIL-PRF-55310',
        baseNumber: 'MIL-PRF-55310',
        segments: seg55310,
        catalogMatch: findCatalogMatch('MIL-PRF-55310')
      };
    }

    // 2k. MIL-DTL-39024 Printed Circuit Test Point Jacks: M39024/11-01
    if ((m = upper.match(/^(M39024)\/(\d{2})(?:-([A-Z0-9-]+))?$/))) {
      var seg39024 = [
        { code: m[1], label: 'Specification', meaning: 'MIL-DTL-39024 — Electrical test point & turret jack', tone: 'blue' },
        { code: '/' + m[2], label: 'Slash Sheet', meaning: 'MIL-DTL-39024/' + m[2] + ' jack style & mounting geometry', tone: 'teal' }
      ];
      if (m[3]) seg39024.push({ code: '-' + m[3], label: 'Dash / Finish', meaning: 'Color / finish / dash number ' + m[3], tone: 'neutral' });
      return {
        input: input,
        kind: 'MIL-DTL-39024 Test Point Jack PIN',
        governingSpec: 'MIL-DTL-39024',
        baseNumber: 'MIL-DTL-39024',
        segments: seg39024,
        catalogMatch: findCatalogMatch('MIL-DTL-39024')
      };
    }

    // 3. Military Spec / Standard / Handbook: MIL-PRF-38535M, MIL-STD-883L
    if ((m = upper.match(/^(MIL)-([A-Z]+)-(\d+)(?:\/(\d+))?([A-Z])?$/))) {
      var milBase = m[1] + '-' + m[2] + '-' + m[3] + (m[4] ? '/' + m[4] : '');
      var milSegments = [
        { code: m[1], label: 'Origin', meaning: 'U.S. Department of Defense Military Document', tone: 'blue' },
        { code: m[2], label: 'Document Type', meaning: MIL_TYPES[m[2]] || 'Military Document Series ' + m[2], tone: 'teal' },
        { code: m[3], label: 'Document Number', meaning: 'Base identifier ' + milBase, tone: 'blue' }
      ];
      if (m[4]) milSegments.push({ code: '/' + m[4], label: 'Slash Sheet', meaning: 'Detail specification sheet ' + m[4], tone: 'neutral' });
      if (m[5]) milSegments.push({ code: m[5], label: 'Revision', meaning: 'Revision ' + m[5], tone: 'gold' });
      return {
        input: input,
        kind: MIL_TYPES[m[2]] || 'Military Document',
        governingSpec: 'DLA Weapons Support / DoD ASSIST',
        baseNumber: milBase,
        segments: milSegments,
        catalogMatch: findCatalogMatch(milBase)
      };
    }

    // 4. IPC / J-STD: IPC-A-610H, IPC/WHMA-A-620E, IPC-6012F, J-STD-001J
    if ((m = upper.match(/^(IPC(?:\/WHMA)?|J-STD)-((?:A-|CC-|TM-)?)(\d+(?:\/\d+)?)([A-Z])?$/))) {
      var ipcBase = m[1] + '-' + m[2] + m[3];
      var ipcSegs = [
        { code: m[1], label: 'Publisher', meaning: m[1] === 'J-STD' ? 'Joint IPC / JEDEC Industry Standard' : 'IPC (Global Electronics Association)', tone: 'blue' }
      ];
      if (m[2]) {
        var subMeaning = m[2] === 'A-' ? 'Acceptability / Visual Inspection Standard'
          : m[2] === 'CC-' ? 'Conformal Coating Qualification'
            : 'Test Methods Manual';
        ipcSegs.push({ code: m[2].replace(/-$/, ''), label: 'Category', meaning: subMeaning, tone: 'teal' });
      }
      var seriesMeaning = m[1] === 'J-STD'
        ? 'Joint electronics assembly / moisture sensitivity standard'
        : (IPC_SERIES_MEANINGS[m[3].charAt(0)] || 'IPC electronics manufacturing standard');
      ipcSegs.push({ code: m[3], label: 'Number', meaning: seriesMeaning, tone: 'blue' });
      if (m[4]) ipcSegs.push({ code: m[4], label: 'Revision', meaning: 'Revision ' + m[4], tone: 'gold' });
      return {
        input: input,
        kind: m[1] === 'J-STD' ? 'Joint IPC / JEDEC Standard' : 'IPC Standard',
        governingSpec: 'IPC / Electronics Association',
        baseNumber: ipcBase,
        segments: ipcSegs,
        catalogMatch: findCatalogMatch(input) || findCatalogMatch(ipcBase)
      };
    }

    // 5. JEDEC: JESD22-A104F.01, JESD79-5D, JS-002-2025, MO-153I
    if ((m = upper.match(/^(JESD|JEP|JS|MO|TO|DO|CO|SO|MS)-?(\d+)(?:-([A-Z]?\d+))?([A-Z](?:\.\d+)?)?$/))) {
      var fam = m[1];
      var jedecSegs = [
        { code: fam, label: 'Family', meaning: JEDEC_FAMILIES_DESC[fam] || 'JEDEC Document Family ' + fam, tone: 'blue' },
        { code: m[2], label: 'Series', meaning: fam === 'JESD' && m[2] === '22' ? 'Reliability & Environmental Test Methods (JESD22)' : 'Document series ' + m[2], tone: 'teal' }
      ];
      if (m[3]) {
        var partMeaning = 'Sub-document / Test Method ' + m[3];
        if (fam === 'JESD' && m[2] === '22') {
          if (m[3].charAt(0) === 'A') partMeaning = 'Series A — Environmental Stress Test Method (' + m[3] + ')';
          else if (m[3].charAt(0) === 'B') partMeaning = 'Series B — Mechanical & Physical Test Method (' + m[3] + ')';
          else if (m[3].charAt(0) === 'C') partMeaning = 'Series C — Packaging & Solderability Method (' + m[3] + ')';
        } else if (fam === 'JS' && /^\d{4}$/.test(m[3])) {
          partMeaning = 'Publication year ' + m[3];
        }
        jedecSegs.push({ code: m[3], label: fam === 'JS' ? 'Edition' : 'Method / Part', meaning: partMeaning, tone: 'blue' });
      }
      if (m[4]) jedecSegs.push({ code: m[4], label: 'Revision', meaning: 'Revision ' + m[4], tone: 'gold' });
      return {
        input: input,
        kind: JEDEC_FAMILIES_DESC[fam] || 'JEDEC Document',
        governingSpec: 'JEDEC Solid State Technology Association',
        baseNumber: input,
        segments: jedecSegs,
        catalogMatch: findCatalogMatch(input)
      };
    }

    // 6. NASA: NASA-STD-8739.1B, NASA-HDBK-4002B, NASA-SPEC-5022
    if ((m = upper.match(/^(NASA)-(STD|HDBK|SPEC)-([\d.]+)([A-Z])?$/))) {
      var nasaBase = m[1] + '-' + m[2] + '-' + m[3];
      var nasaType = m[2] === 'STD' ? 'NASA Technical Standard'
        : m[2] === 'HDBK' ? 'NASA Technical Handbook'
          : 'NASA Technical Specification';
      var nasaSegs = [
        { code: m[1], label: 'Agency', meaning: 'National Aeronautics and Space Administration', tone: 'blue' },
        { code: m[2], label: 'Document Kind', meaning: nasaType, tone: 'teal' },
        { code: m[3], label: 'Discipline & ID', meaning: NASA_SERIES_MEANINGS[m[3].charAt(0)] || 'NASA technical document ' + m[3], tone: 'blue' }
      ];
      if (m[4]) nasaSegs.push({ code: m[4], label: 'Revision', meaning: 'Revision ' + m[4], tone: 'gold' });
      return {
        input: input,
        kind: nasaType,
        governingSpec: 'NASA Technical Standards System (NTSS)',
        baseNumber: nasaBase,
        segments: nasaSegs,
        catalogMatch: findCatalogMatch(nasaBase)
      };
    }

    // Fallback: direct catalog lookup if user entered a known standard without recognized syntax
    var fallbackMatch = findCatalogMatch(input);
    if (fallbackMatch) {
      return {
        input: input,
        kind: fallbackMatch.source + ' Catalog Record',
        governingSpec: fallbackMatch.source,
        baseNumber: fallbackMatch.number,
        segments: [
          { code: fallbackMatch.number, label: 'Identifier', meaning: fallbackMatch.title || 'Matched local catalog entry', tone: 'blue' }
        ],
        catalogMatch: fallbackMatch
      };
    }

    return null;
  }

  function decodePartOrStandardNumber(rawInput, searchIndex) {
    var result = _decodePartOrStandardNumber(rawInput, searchIndex);
    if (result) {
      result.guideSpecId = resolveGuideSpecId(result);
      result.packageModelId = resolvePackageModelId(result);
    }
    return result;
  }

  function summarizeDecodedPin(rawInput) {
    var d = decodePartOrStandardNumber(rawInput, null);
    if (!d) return null;
    var specRaw = String(d.governingSpec || d.baseNumber || '').split(' / ')[0];
    var spec = specRaw.replace(/\s*\(.*\)$/, '').trim() || d.baseNumber;
    var screeningSegs = (d.segments || []).filter(function (s) {
      return /RHA|Class|Quality|Reliability|Failure|Assurance|Product Level|Finish|Space|Option/i.test(s.label || '') &&
        !/No Radiation/i.test(s.meaning || '');
    });
    var screening = screeningSegs.length
      ? screeningSegs.map(function (s) { return s.meaning.split('—')[0].trim(); }).slice(0, 2).join(' · ')
      : d.governingSpec;
    var keyMeanings = (d.segments || []).slice(1, 5).map(function (s) {
      return s.meaning.split('—')[0].trim();
    }).filter(Boolean);
    return {
      spec: spec,
      family: d.kind,
      screening: screening,
      summary: d.input + ' — ' + d.kind + (keyMeanings.length ? ' (' + keyMeanings.join(', ') + ')' : ''),
      baseNumber: d.baseNumber,
      segments: d.segments
    };
  }

  var api = {
    RHA_LEVELS: RHA_LEVELS,
    SMD_CLASSES: SMD_CLASSES,
    CASE_OUTLINES: CASE_OUTLINES,
    LEAD_FINISHES: LEAD_FINISHES,
    MIL_TYPES: MIL_TYPES,
    IPC_SERIES_MEANINGS: IPC_SERIES_MEANINGS,
    JEDEC_FAMILIES_DESC: JEDEC_FAMILIES_DESC,
    NASA_SERIES_MEANINGS: NASA_SERIES_MEANINGS,
    compactKey: compactKey,
    stripTrailingRevision: stripTrailingRevision,
    resolveGuideSpecId: resolveGuideSpecId,
    resolvePackageModelId: resolvePackageModelId,
    decodePartOrStandardNumber: decodePartOrStandardNumber,
    summarizeDecodedPin: summarizeDecodedPin
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.MilSpecPinDecoder = api;
})(typeof window !== 'undefined' ? window : globalThis);
