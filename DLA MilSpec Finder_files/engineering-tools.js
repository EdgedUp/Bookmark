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

  function stripPublisherPrefix(number) {
    return String(number || '').trim().replace(/^(?:SAE|RTCA|NASA|ESA)\s+/i, '');
  }

  /* -------------------- #1: RFP / Drawing-Notes Standards Scanner -------------------- */

  var CALLOUT_PATTERNS = [
    // DLA SMD PINs & drawings: 5962R0421501VXC, 5962-8958101Q2A, 5962-89581
    /\b5962[-MDPLRFGH]\d{5}(?:\d{2}[A-Z0-9]{3})?\b/gi,
    // JAN M38510 microcircuits
    /\bM38510\/\d{3,5}[A-Z0-9]{0,4}\b/gi,
    // MIL-PRF-19500 JAN/JANTX/JANTXV/JANS discrete semiconductor PINs
    /\b(?:JANS|JANTXV|JANTX|JANHC|JANKC|JAN)[MDPLRFGH]?(?:1N|2N|3N|4N)\d{3,5}[A-Z0-9-]*\b/gi,
    // MIL-PRF-55342 chip resistor PINs (e.g. M55342K06B10E0R, M55342H12B100DRT1)
    /\b[MD]55342[EHKLM]\d{2}[BCWUTGS][A-Z0-9]{4}[CMPRSTUV][A-Z0-9]{0,2}\b/gi,
    // MIL-PRF-55681 CDR ceramic chip capacitor PINs (e.g. CDR01BP101BKZM, CDR31BX103AKZMAT)
    /\bCDR(?:0[1-6]|3[1-7])(?:BP|BX|BG)[0-9R]{3}[YZABC][BCDFGJKM][MNSUWYZ][CMPRS][A-Z0-9]{0,2}\b/gi,
    // MIL-PRF-32535 BME ceramic chip capacitor PINs (e.g. M3253504E2Z105KRTB, M3253508E2Z226KRMB)
    /\bM325350[2-8](?:E1|E2|BP)[VWXYZABC][0-9R]{3}[BCDFGJKM][DGRVZ][MT]B?(?:TR|\\1)?\b/gi,
    // MIL-PRF-55365 CWR solid tantalum chip capacitor PINs (e.g. CWR29KH106KCBA, CWR11KH155KCBA)
    /\bCWR(?:06|09|11|19|26|29)[CDFHJKMN][HKCB][0-9R]{3}[JKM][MPBRSCDT][A-Z0-9]{0,3}\b/gi,
    // MIL-PRF-39003 / MIL-PRF-39014 slash-sheet capacitor PINs (e.g. M39003/01-6007, M39014/01-1593)
    /\bM390(?:03|14)\/\d{2}-\d{4}[A-Z]?\b/gi,
    // MIL-DTL-38999 circular connector PINs (e.g. D38999/26WD35PN)
    /\bD38999\/\d{2}[WFJMTZKSYNGRC][A-HJ][A-Z0-9]{1,3}[PSABHJ][NABCDE]\b/gi,
    // Explicit MIL-STD-883 / MIL-STD-750 / MIL-STD-202 / MIL-STD-810 test method callouts
    /\bMIL-STD-(?:883|750|202|810)[A-Z]?(?:\s*,?\s*(?:Method|TM)\s*\d{3,4}(?:\.\d+)?|-\d{3})\b/gi,
    // Explicit MIL-STD-461 EMI/EMC requirement callouts (e.g. "MIL-STD-461G CS114", "MIL-STD-461 RE102")
    /\bMIL-STD-461[A-Z]?\s*,?\s*(?:(?:Method|TM)\s*)?(?:CE|CS|RE|RS)\d{3}\b/gi,
    // Explicit RTCA DO-160 section callouts (e.g. "RTCA DO-160G Section 22", "DO-160G Sec 8")
    /\b(?:RTCA\s+)?DO-160[A-Z]?\s*,?\s*(?:Section|Sec\.?)\s*\d{1,2}\b/gi,
    // Military specifications, standards, handbooks
    /\bMIL-(?:PRF|DTL|STD|HDBK|SPEC|[A-Z])-\d+(?:\/\d+)?[A-Z]?(?:-\d+)?\b/gi,
    // IPC & IPC/WHMA standards (including IPC-7711/7721, IPC-A-610H, IPC-6012ES, IPC-6012EA, IPC-SM-840, IPC-T-50)
    /\bIPC(?:\/WHMA)?-(?:A-|CC-|TM-|SM-|T-)?\d{2,4}(?:\/\d{4})?(?:ES|EA)?[A-Z]?\b/gi,
    // J-STD joint standards (including J-STD-001ES)
    /\bJ-STD-\d{3}(?:ES)?[A-Z]?\b/gi,
    // JEDEC standards, publications, ESD joint standards, outlines
    /\b(?:JESD\d+(?:-[A-Z]?\d+[A-Z]?(?:\.\d+)?)?[A-Z]?(?:\.\d+)?|JEP\d+[A-Z]?|JS-\d{3}(?:-\d{4})?|MO-\d{3}[A-Z]?|MS-\d{3}[A-Z]?)\b/gi,
    // NASA standards, handbooks, specs & GSFC EEE-INST-002
    /\bNASA-(?:STD|HDBK|SPEC)-[\d.]+[A-Z]?(?:[-_](?:VOL(?:UME)?[-_]?\d+|ANNEX))?\b/gi,
    /\b(?:NASA\s+)?EEE-INST-002\b/gi,
    // European Space (ECSS) standards
    /\bECSS-[A-Z]-[A-Z]{2}-[\d-]+C(?:\s*Rev\.?\s*\d+)?\b/gi,
    // SAE aerospace, counterfeit, quality, safety & lead-free standards
    /\b(?:SAE\s+)?(?:AS\d{4}[A-Z]?(?:\/\d+[A-Z]?)?|ARP\d{4}[A-Z]?|GEIA-(?:STD|HB)-\d{4}-\d+[A-Z]?)\b/gi,
    // RTCA airborne standards
    /\b(?:RTCA\s+)?DO-\d{3}[A-Z]?\b/gi,
    // Automotive (AEC-Q, IATF, ISO functional safety/cybersecurity/loads) & ESD references
    /\bAEC-Q\d{3}(?:-\d{3})?[A-Z]?\b/gi,
    /\bIATF\s*16949(?::\d{4})?\b/gi,
    /\bISO(?:\/SAE)?\s*(?:26262|21434|21448|16750|7637)(?:-\d+)?(?::\d{4})?\b/gi,
    /\bANSI\/ESD\s*S\d+\.\d+(?:-\d{4})?\b/gi
  ];

  function extractStandardCallouts(rawText) {
    var text = String(rawText || '');
    if (!text.trim()) return [];
    var found = new Map();
    var coveredSpans = [];

    CALLOUT_PATTERNS.forEach(function (pattern) {
      pattern.lastIndex = 0;
      var match;
      while ((match = pattern.exec(text)) !== null) {
        var spanStart = match.index;
        var spanEnd = match.index + match[0].length;
        var isContained = coveredSpans.some(function (span) {
          return spanStart >= span[0] && spanEnd <= span[1];
        });
        if (isContained) continue;
        coveredSpans.push([spanStart, spanEnd]);

        var raw = match[0].replace(/\s+/g, ' ').trim();
        var key = raw.toLocaleUpperCase();
        var start = Math.max(0, spanStart - 45);
        var end = Math.min(text.length, spanEnd + 45);
        var snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
        if (start > 0) snippet = '…' + snippet;
        if (end < text.length) snippet += '…';

        if (!found.has(key)) {
          found.set(key, { raw: raw, key: key, count: 1, snippet: snippet });
        } else {
          found.get(key).count++;
        }
      }
    });

    return Array.from(found.values());
  }

  function auditCallouts(callouts, searchIndex) {
    var byCompact = new Map();
    var byBaseCompact = new Map();

    function addKey(map, key, record) {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      if (map.get(key).indexOf(record) === -1) map.get(key).push(record);
    }

    (searchIndex || []).forEach(function (record) {
      if (!record || !record.number) return;
      var ck = record.numberCompact || compactKey(record.number);
      addKey(byCompact, ck, record);

      // Also index prefix-stripped form (e.g. "AS5553" for "SAE AS5553", "DO-160G" for "RTCA DO-160G")
      var unprefixed = stripPublisherPrefix(record.number);
      if (unprefixed !== record.number) {
        addKey(byCompact, compactKey(unprefixed), record);
      }

      // Index base numbers for both full and prefix-stripped forms (and slash-separated compound entries)
      var parts = record.number.indexOf(' / ') !== -1 ? record.number.split(/\s*\/\s*/) : [record.number];
      parts.forEach(function (part) {
        var cleanPart = stripPublisherPrefix(part);
        addKey(byBaseCompact, compactKey(part), record);
        addKey(byBaseCompact, compactKey(cleanPart), record);
        var stripped = stripTrailingRevision(part);
        addKey(byBaseCompact, compactKey(stripped.base), record);
        var strippedClean = stripTrailingRevision(cleanPart);
        addKey(byBaseCompact, compactKey(strippedClean.base), record);
        var tmBaseMatch = part.match(/^(MIL-STD-(?:883|750|202|810))[A-Z]?\s+Method\s+(\d{3,4})(?:\.\d+)?$/i);
        if (tmBaseMatch) {
          addKey(byBaseCompact, compactKey(tmBaseMatch[1] + ' Method ' + tmBaseMatch[2]), record);
          addKey(byBaseCompact, compactKey(tmBaseMatch[1] + '-' + tmBaseMatch[2]), record);
        }
        var emiMatch = part.match(/^(MIL-STD-461)[A-Z]?\s+((?:CE|CS|RE|RS)\d{3})$/i);
        if (emiMatch) {
          addKey(byBaseCompact, compactKey(emiMatch[1] + ' ' + emiMatch[2]), record);
        }
        var do160Match = cleanPart.match(/^(DO-160)[A-Z]?\s+Section\s+(\d{1,2})$/i);
        if (do160Match) {
          addKey(byBaseCompact, compactKey(do160Match[1] + ' Section ' + do160Match[2]), record);
        }
      });
    });

    function findSmdRecord(fiveDigits) {
      var prefixed = byCompact.get(compactKey('5962-' + fiveDigits));
      if (prefixed && prefixed.length) return prefixed[0];
      var bare = byCompact.get(compactKey(fiveDigits));
      if (bare && bare.length) {
        var preferred = bare.find(function (r) {
          return r.source === 'DLA' && /5962|Microcircuit|SMD/i.test(r.metadata || '');
        });
        return preferred || bare[0];
      }
      return null;
    }

    var items = (callouts || []).map(function (callout) {
      var raw = callout.raw;
      var ck = compactKey(raw);
      var unprefixedCk = compactKey(stripPublisherPrefix(raw));
      var match = null;
      var status = 'unmatched';
      var note = 'Not found in local catalogs — verify publisher or add to My saved links.';

      // 1. Check if this is an SMD drawing or PIN (5962R0050101VXC or 5962-00501 -> base drawing 00501 / 5962-00501)
      var smdPinMatch = raw.match(/^5962([-MDPLRFGH])(\d{5})(?:\d{2}[A-Z0-9]{3})?$/i);
      if (smdPinMatch) {
        var smdMatch = findSmdRecord(smdPinMatch[2]);
        if (smdMatch) {
          match = smdMatch;
          status = 'matched';
          note = 'Resolved SMD ' + (raw.length > 10 ? 'PIN' : 'number') + ' to DLA SMD 5962-' + smdPinMatch[2] +
            (match.revision && match.revision !== '-' ? ' (Rev ' + match.revision + ')' : '') + '.';
        }
      }

      // 1b. Check explicit MIL-STD-883 / 750 / 202 / 810, MIL-STD-461, and RTCA DO-160 test method callouts
      var tmLookupKeys = [];
      var tmCallout = raw.match(/^MIL-STD-(883|750|202|810)([A-Z])?(?:\s*,?\s*(?:Method|TM)\s*(\d{3,4}(?:\.\d+)?)|-(\d{3}))$/i);
      var emiCallout = !tmCallout && raw.match(/^MIL-STD-461[A-Z]?\s*,?\s*(?:(?:Method|TM)\s*)?((?:CE|CS|RE|RS)\d{3})$/i);
      var do160Callout = !tmCallout && !emiCallout && raw.match(/^(?:RTCA\s+)?DO-160[A-Z]?\s*,?\s*(?:Section|Sec\.?)\s*(\d{1,2})$/i);

      if (!match && tmCallout) {
        var tmStd = 'MIL-STD-' + tmCallout[1];
        var tmStdRev = tmCallout[1] === '810' ? 'MIL-STD-810H' : tmStd;
        var tmNum = tmCallout[3] || tmCallout[4];
        var tmBase = tmNum.split('.')[0];
        tmLookupKeys = [
          compactKey(tmStdRev + ' Method ' + tmNum),
          compactKey(tmStd + ' Method ' + tmNum),
          compactKey(tmStd + '-' + tmBase),
          compactKey(tmStd + ' Method ' + tmBase)
        ];
      } else if (!match && emiCallout) {
        var emiCode = emiCallout[1].toLocaleUpperCase();
        tmLookupKeys = [
          compactKey('MIL-STD-461G ' + emiCode),
          compactKey('MIL-STD-461 ' + emiCode)
        ];
      } else if (!match && do160Callout) {
        var secNum = do160Callout[1];
        tmLookupKeys = [
          compactKey('RTCA DO-160G Section ' + secNum),
          compactKey('DO-160G Section ' + secNum),
          compactKey('DO-160 Section ' + secNum)
        ];
      }

      if (!match && tmLookupKeys.length) {
        for (var tk = 0; tk < tmLookupKeys.length; tk++) {
          var tmHits = byCompact.get(tmLookupKeys[tk]) || byBaseCompact.get(tmLookupKeys[tk]);
          if (tmHits && tmHits.length) {
            match = tmHits[0];
            if (match.subtitle && /Cancelled|Superseded/i.test(match.subtitle)) {
              status = 'warning';
              note = match.number + ' — ' + match.subtitle;
            } else {
              status = 'matched';
              note = 'Resolved to ' + match.number + ' (' + match.title + ') · ' + (match.metadata || 'Official source') + '.';
            }
            break;
          }
        }
      }

      // 1c. Resolve military discrete, passive, and connector PINs to their governing DLA specification
      if (!match) {
        var pinSpecMap = [
          { re: /^(?:JANS|JANTXV|JANTX|JANHC|JANKC|JAN)[MDPLRFGH]?(?:1N|2N|3N|4N)\d{3,5}/i, spec: 'MIL-PRF-19500', label: 'MIL-PRF-19500 discrete semiconductor PIN' },
          { re: /^[MD]55342[EHKLM]\d{2}[BCWUTGS]/i, spec: 'MIL-PRF-55342', label: 'MIL-PRF-55342 chip resistor PIN' },
          { re: /^CDR(?:0[1-6]|3[1-7])(?:BP|BX|BG)/i, spec: 'MIL-PRF-55681', label: 'MIL-PRF-55681 ceramic chip capacitor PIN' },
          { re: /^M325350[2-8](?:E1|E2|BP)/i, spec: 'MIL-PRF-32535', label: 'MIL-PRF-32535 BME ceramic chip capacitor PIN' },
          { re: /^CWR(?:06|09|11|19|26|29)[CDFHJKMN][HKCB]/i, spec: 'MIL-PRF-55365', label: 'MIL-PRF-55365 solid tantalum chip capacitor PIN' },
          { re: /^M39003\/\d{2}-\d{4}/i, spec: 'MIL-PRF-39003', label: 'MIL-PRF-39003 tantalum capacitor PIN' },
          { re: /^M39014\/\d{2}-\d{4}/i, spec: 'MIL-PRF-39014', label: 'MIL-PRF-39014 ceramic capacitor PIN' },
          { re: /^D38999\/\d{2}[WFJMTZKSYNGRC]/i, spec: 'MIL-DTL-38999', label: 'MIL-DTL-38999 circular connector PIN' }
        ];
        for (var pm = 0; pm < pinSpecMap.length; pm++) {
          if (pinSpecMap[pm].re.test(raw)) {
            var specHits = byCompact.get(compactKey(pinSpecMap[pm].spec)) || byBaseCompact.get(compactKey(pinSpecMap[pm].spec));
            if (specHits && specHits.length) {
              match = specHits[0];
              status = 'matched';
              note = 'Resolved ' + pinSpecMap[pm].label + ' to governing DLA spec ' + match.number + '.';
            }
            break;
          }
        }
      }

      // 2. Exact compact match (including prefix-stripped match like DO-160G -> RTCA DO-160G)
      if (!match && (byCompact.has(ck) || byCompact.has(unprefixedCk))) {
        match = (byCompact.get(ck) || byCompact.get(unprefixedCk))[0];
        status = 'matched';
        note = 'Exact match in ' + match.source + ' catalog.';
      }

      // 3. Base-number match (e.g. J-STD-020E -> J-STD-020F, MIL-PRF-38535L -> MIL-PRF-38535, AS9102B -> SAE AS9102C)
      if (!match) {
        var parsed = stripTrailingRevision(stripPublisherPrefix(raw));
        var bk = compactKey(parsed.base);
        var candidates = byCompact.get(bk) || byBaseCompact.get(bk);
        if (candidates && candidates.length) {
          match = candidates[0];
          var indexedStripped = stripTrailingRevision(stripPublisherPrefix(match.number));
          var indexedRev = (match.revision && match.revision !== '-' ? match.revision : indexedStripped.rev) || '';
          if (parsed.rev && indexedRev && parsed.rev.toLocaleUpperCase() !== indexedRev.toLocaleUpperCase()) {
            status = 'warning';
            note = 'Cited rev ' + parsed.rev.toLocaleUpperCase() + '; indexed latest is ' + match.number +
              (match.revision && match.revision !== '-' ? ' Rev ' + match.revision : '') + '.';
          } else {
            status = 'matched';
            note = 'Matched base standard ' + match.number + ' in ' + match.source + ' catalog.';
          }
        }
      }

      // 4. Special JAN M38510 -> MIL-PRF-38535 guidance
      if (!match && /^M38510\//i.test(raw)) {
        var prfHits = byCompact.get(compactKey('MIL-PRF-38535'));
        if (prfHits && prfHits.length) {
          match = prfHits[0];
          status = 'warning';
          note = 'JAN M38510 part — governed by MIL-PRF-38535 (verify slash sheet availability on DLA).';
        }
      }

      // 5. Flag Rescinded / Superseded status from JEDEC metadata
      if (match && match.metadata && /\b(Rescinded|Superseded)\b/i.test(match.metadata)) {
        var flag = match.metadata.match(/\b(Rescinded|Superseded)\b/i)[1];
        status = 'warning';
        note = 'Indexed record is marked "' + flag + '" — verify current replacement before citing.';
      }

      return {
        raw: raw,
        count: callout.count || 1,
        snippet: callout.snippet || '',
        status: status,
        note: note,
        match: match
      };
    });

    var summary = {
      total: items.length,
      matched: items.filter(function (i) { return i.status === 'matched'; }).length,
      warnings: items.filter(function (i) { return i.status === 'warning'; }).length,
      unmatched: items.filter(function (i) { return i.status === 'unmatched'; }).length
    };

    return { summary: summary, items: items };
  }

  /* -------------------- #2: Military & Semiconductor Part-Number Decoder -------------------- */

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
    if (/^CDR/.test(raw) || /55681|123/.test(gov)) {
      if (/CDR32/.test(raw)) return 'mlcc1206';
      if (/CDR33/.test(raw)) return 'mlcc1210';
      if (/CDR34/.test(raw)) return 'mlcc1812';
      if (/CDR35/.test(raw)) return 'mlcc2220';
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

  function decodePartOrStandardNumber(rawInput, searchIndex) {
    var result = _decodePartOrStandardNumber(rawInput, searchIndex);
    if (result) {
      result.guideSpecId = resolveGuideSpecId(result);
      result.packageModelId = resolvePackageModelId(result);
    }
    return result;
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

    // 1. Full or partial DLA SMD PIN: 5962R0050101VXC or 5962-0053601Q2A or 5962-00501
    if ((m = upper.match(/^(5962)([-MDPLRFGH])(\d{5})(?:(\d{2})([VQMNPTY])([A-Z0-9])([ABCX]))?$/))) {
      var baseDrawing = '5962-' + m[3];
      var segments = [
        { code: m[1], label: 'FSC', meaning: 'Federal Supply Class 5962 — Microcircuits', tone: 'blue' },
        { code: m[2], label: 'RHA Level', meaning: RHA_LEVELS[m[2]] || 'Radiation designator', tone: m[2] === '-' ? 'neutral' : 'teal' },
        { code: m[3], label: 'Base Drawing', meaning: 'DLA Standard Microcircuit Drawing ' + baseDrawing, tone: 'blue' }
      ];
      if (m[4]) {
        segments.push({ code: m[4], label: 'Device Type', meaning: 'Device Type ' + m[4] + ' (electrical/functional variant in drawing)', tone: 'neutral' });
        segments.push({ code: m[5], label: 'Device Class', meaning: SMD_CLASSES[m[5]] || 'Device quality class ' + m[5], tone: m[5] === 'V' || m[5] === 'Y' ? 'gold' : 'teal' });
        segments.push({ code: m[6], label: 'Case Outline', meaning: CASE_OUTLINES[m[6]] || 'Case outline code ' + m[6] + ' (see drawing)', tone: 'neutral' });
        segments.push({ code: m[7], label: 'Lead Finish', meaning: LEAD_FINISHES[m[7]] || 'Lead finish code ' + m[7], tone: 'neutral' });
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

    // 2b. MIL-PRF-19500 Discrete Semiconductors: JANTXV2N2222A, JANS1N4148-1, JANSR2N7470, JANTXVR2N3904UB, JANHC2N2222A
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
      var capMeaning = capCode + ' pF code';
      if (capCode.indexOf('R') !== -1) {
        capMeaning = capCode.replace('R', '.') + ' pF';
      } else {
        var pf = parseInt(capCode.slice(0, 2), 10) * Math.pow(10, parseInt(capCode.charAt(2), 10));
        if (pf >= 1000000) capMeaning = (pf / 1000000) + ' µF (' + pf.toLocaleString() + ' pF)';
        else if (pf >= 1000) capMeaning = (pf / 1000) + ' nF (' + (pf / 1000000) + ' µF / ' + pf.toLocaleString() + ' pF)';
        else capMeaning = pf + ' pF';
      }
      var cdrSegs = [
        { code: m[1], label: 'Style & Size', meaning: m[1] + ' — ' + (cdrSize[m[1]] || 'MIL-PRF-55681 ceramic chip style'), tone: 'blue' },
        { code: m[2], label: 'Dielectric', meaning: cdrDiel[m[2]] || m[2], tone: 'teal' },
        { code: capCode, label: 'Capacitance', meaning: capMeaning, tone: 'blue' },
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

    // 2d-2. MIL-PRF-32535 BME High-CV Ceramic Chip Capacitors: M3253504E2Z105KRTB
    if ((m = upper.match(/^(M32535)(0[2-8])(E1|E2|BP)([VWXYZABC])([0-9R]{3})([BCDFGJKM])([DGHMRUVZ])([MT])(B)?(TR|\\1)?$/))) {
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
      var m325CapTxt = m325Cap.indexOf('R') !== -1 ? (m325Cap.replace('R', '.') + ' pF') : (function () {
        var pf3 = parseInt(m325Cap.slice(0, 2), 10) * Math.pow(10, parseInt(m325Cap.charAt(2), 10));
        if (pf3 >= 1000000) return (pf3 / 1000000) + ' µF (' + pf3.toLocaleString() + ' pF)';
        if (pf3 >= 1000) return (pf3 / 1000) + ' nF (' + pf3.toLocaleString() + ' pF)';
        return pf3 + ' pF';
      })();
      var m325Segs = [
        { code: m[1], label: 'Base Spec', meaning: 'MIL-PRF-32535 BME High-CV Surface-Mount MLCC', tone: 'blue' },
        { code: m[2], label: 'Slash / Case', meaning: 'MIL-PRF-32535/' + m[2] + ' — ' + (m325Size[m[2]] || m[2]), tone: 'teal' },
        { code: m[3], label: 'Dielectric', meaning: m325Diel[m[3]] || m[3], tone: 'teal' },
        { code: m[4], label: 'Rated Voltage', meaning: m325Volt[m[4]] || m[4], tone: 'neutral' },
        { code: m325Cap, label: 'Capacitance', meaning: m325CapTxt, tone: 'blue' },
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
      var s311Cap = m[4];
      var s311CapTxt = s311Cap.indexOf('R') !== -1 ? (s311Cap.replace('R', '.') + ' pF') : (function () {
        var pf829 = parseInt(s311Cap.slice(0, 2), 10) * Math.pow(10, parseInt(s311Cap.charAt(2), 10));
        if (pf829 >= 1000000) return (pf829 / 1000000) + ' µF (' + pf829.toLocaleString() + ' pF)';
        if (pf829 >= 1000) return (pf829 / 1000) + ' nF (' + pf829.toLocaleString() + ' pF)';
        return pf829 + ' pF';
      })();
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
          { code: s311Cap, label: 'Capacitance', meaning: s311CapTxt, tone: 'blue' },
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
      var pfTa = parseInt(cwrCap.slice(0, 2), 10) * Math.pow(10, parseInt(cwrCap.charAt(2), 10));
      var cwrCapTxt = pfTa >= 1000000 ? ((pfTa / 1000000) + ' µF') : ((pfTa / 1000) + ' nF');
      var cwrSegs = [
        { code: m[1], label: 'Style', meaning: cwrStyles[m[1]] || m[1], tone: 'blue' },
        { code: m[2], label: 'Rated Voltage', meaning: cwrVolts[m[2]] || m[2], tone: 'teal' },
        { code: m[3], label: 'Termination', meaning: cwrTerms[m[3]] || m[3], tone: 'neutral' },
        { code: cwrCap, label: 'Capacitance', meaning: cwrCapTxt + ' (' + pfTa.toLocaleString() + ' pF)', tone: 'blue' },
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

    // 2e. MIL-PRF-39003 (Tantalum) & MIL-PRF-39014 (Ceramic) Slash-Sheet Capacitors: M39003/01-6007, M39014/01-1593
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

    // 2f. MIL-DTL-38999 Circular Connectors: D38999/26WD35PN, D38999/20WF35SN, D38999/24WC98SA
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

  /* -------------------- #3: Local Licensed-PDF Vault Linker -------------------- */

  function extractKeysFromFilename(filename) {
    var baseName = String(filename || '').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ');
    var keys = new Set();

    // Extract structured standard callouts from the PDF filename
    var callouts = extractStandardCallouts(baseName);
    callouts.forEach(function (c) {
      keys.add(compactKey(c.raw));
      var stripped = stripTrailingRevision(c.raw);
      if (stripped.base) keys.add(compactKey(stripped.base));
      var smdMatch = c.raw.match(/^5962[-MDPLRFGH](\d{5})/i);
      if (smdMatch) keys.add(compactKey('5962-' + smdMatch[1]));
    });

    // Also index bare DLA drawing numbers (e.g. "00001.pdf" or "85001.pdf")
    var bareNum = baseName.trim().match(/^(\d{5})/);
    if (bareNum) keys.add(bareNum[1]);

    // Also index full filename stem compactly (e.g. "IPC-A-610.pdf" -> "ipca610")
    var stem = compactKey(baseName);
    if (stem.length >= 4 && stem.length <= 32) keys.add(stem);

    return Array.from(keys);
  }

  function indexLocalPdfFiles(entries) {
    var byKey = new Map();
    var files = [];

    (entries || []).forEach(function (entry) {
      if (!entry || typeof entry.name !== 'string' || !/\.pdf$/i.test(entry.name)) return;
      var keys = extractKeysFromFilename(entry.name);
      var item = {
        name: entry.name,
        path: entry.path || entry.name,
        keys: keys,
        file: entry.file || null,
        getFile: typeof entry.getFile === 'function'
          ? entry.getFile
          : function () { return Promise.resolve(entry.file); }
      };
      files.push(item);
      keys.forEach(function (k) {
        if (!byKey.has(k)) byKey.set(k, item);
      });
    });

    return {
      files: files,
      byKey: byKey,
      count: files.length
    };
  }

  function matchLocalPdf(standardNumber, vaultIndex) {
    if (!vaultIndex || !vaultIndex.byKey || !vaultIndex.byKey.size || !standardNumber) return null;
    var exact = compactKey(standardNumber);
    if (vaultIndex.byKey.has(exact)) return vaultIndex.byKey.get(exact);
    var stripped = compactKey(stripTrailingRevision(standardNumber).base);
    if (stripped && vaultIndex.byKey.has(stripped)) return vaultIndex.byKey.get(stripped);
    return null;
  }

  function pickBriefSpec(rec) {
    if (!rec) return null;
    return {
      number: String(rec.number || '').trim(),
      title: String(rec.title || '').trim(),
      source: String(rec.source || '').trim()
    };
  }

  function rebuildVaultKeyIndex(vault) {
    if (!vault || !Array.isArray(vault.files)) return vault;
    var byKey = new Map();
    var confirmedCount = 0;
    var pendingCount = 0;
    var rejectedCount = 0;
    var unmatchedCount = 0;

    vault.files.forEach(function (item) {
      if (item.status === 'confirmed' && item.assignedSpec && item.assignedSpec.number) {
        confirmedCount += 1;
        var specNum = String(item.assignedSpec.number);
        var keys = new Set();
        var kExact = compactKey(specNum);
        if (kExact) keys.add(kExact);
        var stripped = stripTrailingRevision(specNum);
        if (stripped && stripped.base) {
          var kBase = compactKey(stripped.base);
          if (kBase) keys.add(kBase);
        }
        var smdMatch = specNum.match(/^5962[-MDPLRFGH](\d{5})/i);
        if (smdMatch) keys.add(compactKey('5962-' + smdMatch[1]));

        keys.forEach(function (k) {
          if (!byKey.has(k)) byKey.set(k, item);
        });
      } else if (item.status === 'pending') {
        pendingCount += 1;
      } else if (item.status === 'rejected') {
        rejectedCount += 1;
      } else {
        unmatchedCount += 1;
      }
    });

    vault.byKey = byKey;
    vault.count = vault.files.length;
    vault.confirmedCount = confirmedCount;
    vault.pendingCount = pendingCount;
    vault.rejectedCount = rejectedCount;
    vault.unmatchedCount = unmatchedCount;
    return vault;
  }

  function adjudicateLocalPdfFiles(entries, catalogRecords, savedDecisions) {
    var exactMap = new Map();
    var baseMap = new Map();
    var smdMap = new Map();
    var tokenDocs = [];

    (catalogRecords || []).forEach(function (rec) {
      if (!rec || !rec.number) return;
      var num = String(rec.number).trim();
      var kExact = compactKey(num);
      if (kExact && !exactMap.has(kExact)) exactMap.set(kExact, rec);

      var stripped = stripTrailingRevision(num);
      if (stripped && stripped.base) {
        var kBase = compactKey(stripped.base);
        if (kBase && !baseMap.has(kBase)) baseMap.set(kBase, rec);
      }

      var smdMatch = num.match(/^5962[-MDPLRFGH](\d{5})/i);
      if (smdMatch) {
        var kSmd = compactKey('5962-' + smdMatch[1]);
        if (kSmd && !smdMap.has(kSmd)) smdMap.set(kSmd, rec);
      }

      var words = (num + ' ' + String(rec.title || ''))
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(function (w) { return w.length >= 3; });
      if (words.length) {
        tokenDocs.push({ rec: rec, words: new Set(words) });
      }
    });

    var decisions = savedDecisions || {};
    var files = [];

    (entries || []).forEach(function (entry, idx) {
      if (!entry || typeof entry.name !== 'string' || !/\.pdf$/i.test(entry.name)) return;

      var nameKeys = extractKeysFromFilename(entry.name);
      var pathKeys = entry.path ? extractKeysFromFilename(entry.path) : [];
      var candidateKeys = Array.from(new Set(nameKeys.concat(pathKeys)));

      var suggestedSpec = null;
      var confidence = 'none';
      var suggestions = [];

      // Tier 1: Exact catalog match
      for (var i = 0; i < candidateKeys.length; i += 1) {
        var rec1 = exactMap.get(candidateKeys[i]);
        if (rec1) {
          suggestedSpec = pickBriefSpec(rec1);
          confidence = 'high';
          suggestions.push(suggestedSpec);
          break;
        }
      }

      // Tier 2: Base-revision or SMD 5-digit match
      if (!suggestedSpec) {
        for (var j = 0; j < candidateKeys.length; j += 1) {
          var rec2 = baseMap.get(candidateKeys[j]) || smdMap.get(candidateKeys[j]);
          if (rec2) {
            suggestedSpec = pickBriefSpec(rec2);
            confidence = 'medium';
            suggestions.push(suggestedSpec);
            break;
          }
        }
      }

      // Tier 3: Keyword/token overlap fallback (top 3 suggestions)
      if (!suggestedSpec) {
        var fileText = (entry.name + ' ' + String(entry.path || '')).replace(/\.pdf$/i, '');
        var fileWords = fileText
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim()
          .split(/\s+/)
          .filter(function (w) { return w.length >= 3; });

        if (fileWords.length >= 2 && tokenDocs.length) {
          var scored = [];
          for (var d = 0; d < tokenDocs.length; d += 1) {
            var doc = tokenDocs[d];
            var overlap = 0;
            for (var fw = 0; fw < fileWords.length; fw += 1) {
              if (doc.words.has(fileWords[fw])) overlap += 1;
            }
            if (overlap >= 2) {
              scored.push({ rec: doc.rec, score: overlap / Math.max(fileWords.length, doc.words.size) });
            }
          }
          scored.sort(function (a, b) { return b.score - a.score; });
          if (scored.length) {
            suggestions = scored.slice(0, 3).map(function (s) { return pickBriefSpec(s.rec); });
            suggestedSpec = suggestions[0];
            confidence = 'low';
          }
        }
      }

      var status = suggestedSpec ? 'pending' : 'unmatched';
      var assignedSpec = null;
      var saved = Object.prototype.hasOwnProperty.call(decisions, entry.name) ? decisions[entry.name] : null;
      if (saved === '__REJECTED__') {
        status = 'rejected';
        assignedSpec = null;
      } else if (typeof saved === 'string' && saved.trim()) {
        var savedKey = compactKey(saved);
        var savedRec = exactMap.get(savedKey) || baseMap.get(savedKey) || null;
        status = 'confirmed';
        assignedSpec = savedRec
          ? pickBriefSpec(savedRec)
          : { number: saved.trim(), title: 'Custom specification', source: 'Custom' };
      }

      files.push({
        id: 'vault-' + idx + '-' + entry.name,
        name: entry.name,
        path: entry.path || entry.name,
        keys: candidateKeys,
        file: entry.file || null,
        getFile: typeof entry.getFile === 'function'
          ? entry.getFile
          : function () { return Promise.resolve(entry.file); },
        suggestedSpec: suggestedSpec,
        confidence: confidence,
        suggestions: suggestions,
        status: status,
        assignedSpec: assignedSpec
      });
    });

    return rebuildVaultKeyIndex({
      files: files,
      byKey: new Map(),
      count: files.length,
      confirmedCount: 0,
      pendingCount: 0,
      rejectedCount: 0,
      unmatchedCount: 0
    });
  }

  /* -------------------- Reference Guides: Glossary, Test Matcher, DLA Authority -------------------- */

  function filterGlossary(entries, query, category) {
    var q = String(query || '').trim().toLocaleLowerCase();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];
    var cat = category || 'all';
    return (entries || []).filter(function (entry) {
      if (cat !== 'all' && entry.category !== cat) return false;
      if (!terms.length) return true;
      var haystack = [
        entry.term, entry.expansion, entry.category, entry.definition, (entry.standards || []).join(' ')
      ].join(' ').toLocaleLowerCase();
      return terms.every(function (t) { return haystack.indexOf(t) !== -1; });
    }).sort(function (a, b) {
      if (q) {
        var aExact = a.term.toLocaleLowerCase() === q ? 1 : 0;
        var bExact = b.term.toLocaleLowerCase() === q ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
      }
      return a.term.localeCompare(b.term, undefined, { sensitivity: 'base' });
    });
  }

  function filterTestMatcher(entries, query, category) {
    var q = String(query || '').trim().toLocaleLowerCase();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];
    var cat = category || 'all';
    return (entries || []).filter(function (entry) {
      if (cat !== 'all' && entry.category !== cat) return false;
      if (!terms.length) return true;
      var stdText = (entry.standards || []).map(function (s) { return s.number + ' ' + s.role; }).join(' ');
      var haystack = [
        entry.category, entry.mechanism, entry.symptoms, entry.environments, entry.keywords, stdText
      ].join(' ').toLocaleLowerCase();
      return terms.every(function (t) { return haystack.indexOf(t) !== -1; });
    });
  }

  function buildDlaAuthorityGuide(definitions, dlaDocuments) {
    var counts = new Map();
    (dlaDocuments || []).forEach(function (doc) {
      if (!doc || !doc.type) return;
      counts.set(doc.type, (counts.get(doc.type) || 0) + 1);
    });
    return (definitions || []).map(function (def) {
      return Object.assign({}, def, { count: counts.get(def.type) || 0 });
    });
  }

  function filterEquivalencyMatrix(rows, query) {
    var q = String(query || '').trim().toLocaleLowerCase();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];
    if (!terms.length) return (rows || []).slice();
    return (rows || []).filter(function (row) {
      var haystack = [
        row.domain,
        row.note,
        (row.dod || []).join(' '),
        (row.nasa || []).join(' '),
        (row.ecss || []).join(' '),
        (row.ipcJedec || []).join(' '),
        (row.autoAvionics || []).join(' ')
      ].join(' ').toLocaleLowerCase();
      return terms.every(function (t) { return haystack.indexOf(t) !== -1; });
    });
  }

  function filterTestMethods(methods, query, standardFilter, partFilter) {
    var q = String(query || '').trim().toLocaleLowerCase();
    var normalizedQuery = q.replace(/^(?:method|tm|section|sec\.?)\s*/i, '').trim();
    var terms = q ? q.split(/\s+/).filter(Boolean) : [];
    var std = standardFilter || 'all';
    var part = partFilter || 'all';

    var filtered = (methods || []).filter(function (item) {
      if (std !== 'all' && item.standard !== std) return false;
      if (part !== 'all' && item.part !== part) return false;
      if (!terms.length) return true;
      var haystack = [
        item.standard,
        item.method,
        item.baseMethod,
        'method ' + item.method,
        'method ' + item.baseMethod,
        'tm ' + item.baseMethod,
        'tm' + item.baseMethod,
        item.citation,
        item.title,
        item.conditions,
        item.part,
        String(item.partLabel || '').replace(/\([^)]*\)/g, ''),
        item.subGroup,
        item.pdfFile,
        item.note
      ].join(' ').toLocaleLowerCase();
      return terms.every(function (t) { return haystack.indexOf(t) !== -1; });
    });

    if (!q) return filtered;

    return filtered.slice().sort(function (a, b) {
      function rank(item) {
        var m = String(item.method || '').toLocaleLowerCase();
        var bm = String(item.baseMethod || '').toLocaleLowerCase();
        var mNorm = m.replace(/^section\s+/i, '');
        var cit = String(item.citation || '').toLocaleLowerCase();
        var title = String(item.title || '').toLocaleLowerCase();
        if (m === normalizedQuery || m === q || mNorm === normalizedQuery || cit === q) return 4;
        if (bm === normalizedQuery) return 3;
        if (m.indexOf(normalizedQuery) === 0 || bm.indexOf(normalizedQuery) === 0 || mNorm.indexOf(normalizedQuery) === 0) return 2;
        if (title.indexOf(q) !== -1) return 1;
        return 0;
      }
      var diff = rank(b) - rank(a);
      if (diff !== 0) return diff;
      if (a.standard !== b.standard) return a.standard.localeCompare(b.standard);
      var numA = parseInt(String(a.baseMethod || '').replace(/\D+/g, ''), 10);
      var numB = parseInt(String(b.baseMethod || '').replace(/\D+/g, ''), 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) return numA - numB;
      return String(a.method || '').localeCompare(String(b.method || ''), undefined, { numeric: true, sensitivity: 'base' });
    });
  }

  function auditBomPartNumbers(rawText, searchIndex, baseline) {
    var isSpace = baseline !== 'military';
    var lines = String(rawText || '').split(/\r?\n/);
    var seen = new Set();
    var rows = [];

    lines.forEach(function (line) {
      var cleaned = line.trim();
      if (!cleaned || /^#/.test(cleaned)) return;
      // Support CSV/TSV lines by taking the first token that looks like a MIL/SMD part number or the first cell
      var cells = cleaned.split(/[,\t;]+/).map(function (c) { return c.trim().replace(/^"|"$/g, ''); }).filter(Boolean);
      var candidate = cells[0] || '';
      if (cells.length > 1) {
        var found = cells.find(function (c) {
          return /^(5962|M55342|D55342|M32535|M32700|M38510|M39003|M39014|M39016|M83513|M83536|M55310|M27|CDR|CWR|D38999|JAN|MIL-)/i.test(c);
        });
        if (found) candidate = found;
      }
      if (!candidate) return;
      var upper = candidate.toUpperCase().replace(/\s+/g, '');
      if (seen.has(upper)) return;
      seen.add(upper);

      var decoded = decodePartOrStandardNumber(candidate, searchIndex);
      var status = 'pass';
      var pedigree = 'Verified';
      var findings = [];

      if (!decoded) {
        status = 'review';
        pedigree = 'Unrecognized';
        findings.push('Not a recognized MIL-PRF / SMD / JAN / CWR / CDR / D38999 PIN format');
      } else {
        pedigree = decoded.kind || decoded.governingSpec || 'Decoded';
        var segText = (decoded.segments || []).map(function (s) { return s.label + ': ' + s.code + ' (' + s.meaning + ')'; }).join(' · ');

        // Check pedigree readiness against the selected baseline
        if (/^JAN(?!S|KC)/.test(upper)) {
          var janLevel = upper.match(/^JAN[A-Z]*/)[0];
          if (isSpace) {
            status = 'flag';
            findings.push('Non-space discrete pedigree (' + janLevel + '); JANS required for NASA Level 1 spaceflight');
          } else if (!/^JANTX/.test(upper)) {
            status = 'review';
            findings.push('Base JAN pedigree (no 100% screening); JANTX / JANTXV recommended for hi-rel military');
          }
        } else if (/^5962/.test(upper) && !/V[A-Z]{2}$/.test(upper) && !/Y[A-Z]{2}$/.test(upper)) {
          var smdClass = decoded.segments && decoded.segments.find(function (s) { return /Class/i.test(s.label); });
          if (smdClass && !/Class V|Class Y|Space/i.test(smdClass.meaning)) {
            if (isSpace) {
              status = 'flag';
              findings.push('SMD Class Q/M detected — Class V (QML-V) or Class Y required for NASA Level 1 spaceflight');
            } else if (!/Class Q|QML-Q/i.test(smdClass.meaning)) {
              status = 'review';
              findings.push('Non-QML SMD class — Class Q (QML-Q) recommended for hi-rel military');
            }
          }
        } else if (/^M55342|^D55342/.test(upper)) {
          var rFail = upper.match(/([CMPRSTUV])[A-Z0-9]{0,2}$/);
          if (rFail && rFail[1] !== 'T') {
            if (isSpace) {
              status = 'flag';
              findings.push('Resistor product level "' + rFail[1] + '" — Space Level T required for zero-deletion spaceflight');
            } else if (!/[MPRS]/.test(rFail[1])) {
              status = 'review';
              findings.push('Resistor product level "' + rFail[1] + '" — Established Reliability level M/P/R/S recommended');
            }
          }
        } else if (/^CWR/.test(upper)) {
          if (!/T/.test(upper.slice(-3)) && !/C/.test(upper.slice(-2))) {
            status = 'review';
            findings.push(isSpace
              ? 'Verify Weibull/Space Level T and mandatory Surge Current Option C'
              : 'Verify Weibull failure-rate level and Surge Current Option (B or C) for low-impedance circuits');
          }
        } else if (/^D38999/.test(upper)) {
          if (/\/2[0-9]W/.test(upper)) {
            if (isSpace) {
              status = 'flag';
              findings.push('Cadmium olive-drab finish (W) is prohibited in spaceflight / vacuum — use Ni, Passivated SS, or Au');
            } else {
              status = 'review';
              findings.push('Cadmium finish (W) permitted for ground/airborne but restricted by REACH/DFARS — consider Zn-Ni (Z) or Ni (F)');
            }
          }
        }

        if (/pure tin|Sn100|verify SnPb/i.test(segText)) {
          if (status === 'pass') status = 'review';
          findings.push('Verify SnPb (≥3% Pb) or Au termination finish — pure tin prohibited for space/hi-rel');
        }
        if (/^5962(?!-[0-9])/.test(upper) === false && /^5962/.test(upper) && /5962-/.test(upper)) {
          findings.push('Check RHA designator (M/D/P/L/R/F/G/H) if operating in radiation environment');
        }
        if (!findings.length) {
          findings.push(isSpace
            ? 'Space-grade / high-rel pedigree indicators present; confirm lot data pack & derating'
            : 'Hi-rel military pedigree indicators present; confirm QPL/QML listing & derating');
        }
      }

      rows.push({
        partNumber: candidate,
        status: status,
        pedigree: pedigree,
        governingSpec: decoded ? decoded.governingSpec : '—',
        guideSpecId: decoded ? (decoded.guideSpecId || '') : '',
        findings: findings.join('; ')
      });
    });

    return rows;
  }

  function calculateDerating(rule, missionLevel, ratedVoltage, ratedPower, maxRatedTemp) {
    if (!rule) return null;
    var lvl = missionLevel || 'l1';
    var vf = (rule.vFactor && rule.vFactor[lvl]) || 0.5;
    var pf = (rule.pFactor && rule.pFactor[lvl]) || 1.0;
    var vRated = Number(ratedVoltage) || 0;
    var pRated = Number(ratedPower) || 0;
    var tMax = Number(maxRatedTemp);
    if (isNaN(tMax)) tMax = 125;

    var maxV = vRated > 0 ? +(vRated * vf).toFixed(2) : null;
    var maxP = pRated > 0 ? +(pRated * pf).toFixed(3) : null;
    var maxTemp = +(tMax - (rule.maxTempOffset || 0)).toFixed(1);
    var minSeriesR = null;
    if (rule.seriesOhmPerV && rule.seriesOhmPerV[lvl] && maxV !== null) {
      minSeriesR = +Math.max(1, maxV * rule.seriesOhmPerV[lvl]).toFixed(2);
    }

    return {
      commodity: rule.label,
      missionLevel: lvl,
      vRatioPct: Math.round(vf * 100),
      pRatioPct: Math.round(pf * 100),
      maxAllowedVoltage: maxV,
      maxAllowedPower: maxP,
      maxAllowedTempC: maxTemp,
      minSeriesResistanceOhm: minSeriesR,
      note: rule.note || ''
    };
  }

  /**
   * Compare applied operating stresses against a calculateDerating() result.
   * Returns one entry per supplied stress with % of derated limit and a status:
   *   pass (<= marginPct of limit), marginal (marginPct–100%), fail (> 100%).
   * Temperature is judged by absolute headroom: fail above the limit, marginal within TEMP_MARGIN_C.
   */
  var TEMP_MARGIN_C = 10;
  function evaluateDeratingStress(result, applied, marginPct) {
    if (!result || !applied) return { checks: [], overall: null };
    var guard = typeof marginPct === 'number' ? marginPct : 90;
    var specs = [
      { key: 'voltage', label: 'Voltage', unit: 'V', limit: result.maxAllowedVoltage, value: applied.voltage },
      { key: 'power', label: 'Power / Current', unit: '', limit: result.maxAllowedPower, value: applied.power },
      { key: 'temp', label: 'Temperature', unit: '°C', limit: result.maxAllowedTempC, value: applied.temp }
    ];
    var rank = { pass: 0, marginal: 1, fail: 2 };
    var overall = null;
    var checks = [];
    specs.forEach(function (s) {
      if (s.value === '' || s.value === null || s.value === undefined) return;
      var v = Number(s.value);
      if (isNaN(v) || s.limit === null || s.limit === undefined || isNaN(Number(s.limit))) return;
      var limit = Number(s.limit);
      var pct = null;
      var status;
      if (s.key === 'temp') {
        // Celsius is not a ratio scale; judge by absolute headroom instead.
        var tHead = limit - v;
        status = tHead < 0 ? 'fail' : tHead < TEMP_MARGIN_C ? 'marginal' : 'pass';
      } else {
        if (!(limit > 0)) return;
        pct = +((v / limit) * 100).toFixed(1);
        status = pct > 100 ? 'fail' : pct > guard ? 'marginal' : 'pass';
      }
      if (overall === null || rank[status] > rank[overall]) overall = status;
      checks.push({
        key: s.key,
        label: s.label,
        unit: s.unit,
        applied: v,
        limit: limit,
        pctOfLimit: pct,
        headroom: +(limit - v).toFixed(3),
        status: status
      });
    });
    return { checks: checks, overall: overall };
  }

  function csvCell(value) {
    var str = String(value == null ? '' : value);
    if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
    return '"' + str.replace(/"/g, '""') + '"';
  }

  function deriveSpecSublevels(spec) {
    var sf = String(spec.screeningFlow || '');
    var lf = String(spec.lifeTestAndFailureRate || '');
    var rad = String(spec.radiationAndELDRS || '');
    var term = String(spec.terminationAndFinish || '');
    var dpa = String(spec.dpaAndOutgassing || '');
    var qm = String(spec.qualificationModel || '');

    // Burn-In & PDA
    var burnInMatch = sf.match(/(\d+(?:–\d+)?h[^+.;)]*(?:PDA[^+.;)]*)?)/i);
    var burnInAndPda = burnInMatch ? burnInMatch[1].trim() :
      (/No mandatory 100%|Zero 100%|No 100%/i.test(sf) ? 'None (no 100% burn-in or voltage conditioning; sample qual only)' :
        (/Tailored|Conducted|Group A/i.test(sf) ? 'System-level environmental/EMI qualification (no component burn-in)' : sf));

    // NDI: PIND, X-Ray, C-SAM
    var ndiParts = [];
    if (/C-SAM|Ultrasonic/i.test(sf)) ndiParts.push('100% C-SAM / Ultrasonic');
    if (/PIND/i.test(sf)) ndiParts.push('100% PIND (TM 2020)');
    if (/X-?Ray/i.test(sf)) ndiParts.push(/2-Axis/i.test(sf) ? '100% 2-Axis X-Ray' : '100% X-Ray');
    if (/SEM|TM 5007/i.test(sf)) ndiParts.push('Wafer SEM (TM 5007)');
    if (/Microsection/i.test(sf)) ndiParts.push('Lot/Panel Microsection');
    var ndiText = ndiParts.length ? ndiParts.join(' + ') :
      (/No PIND|No 2-axis|Zero 100%|No mandatory 100%|No 100%/i.test(sf) ? 'Omitted (no 100% PIND, X-Ray, or C-SAM)' : 'Visual / Dimensional / Electrical verification');

    // Hermeticity & RGA
    var hermText = /Hermetic|Fine\/Gross Leak|TM 1014|Seam-welded|Glass-to-metal|Grade 4/i.test(sf + ' ' + dpa + ' ' + qm)
      ? (/TM 1018|RGA/i.test(dpa) ? '100% Fine/Gross Leak (TM 1014) + Internal Water Vapor RGA ≤5,000 ppmv (TM 1018)' : 'Hermetic metal/ceramic/glass seal (Fine/Gross Leak)')
      : (/Plastic|PEM|Unencapsulated|Molded/i.test(spec.technologyLimits + ' ' + dpa + ' ' + spec.title)
        ? 'Non-hermetic (unencapsulated chip or molded plastic/epoxy; MSL-controlled)'
        : 'Environmental / Conformal / System-level enclosure');

    // DPA & Outgassing split
    var dpaDetail = /Mandatory.*DPA|Mandatory.*microsection|Element DPA/i.test(dpa)
      ? dpa
      : (/Level T invokes|DPA optional|not mandatory/i.test(dpa)
        ? dpa
        : (/No lot|No space outgassing/i.test(dpa) ? 'None (no lot-by-lot MIL-STD-1580 DPA)' : dpa));
    var outgasDetail = /ASTM E595|ECSS-Q-ST-70-02|zero outgassing/i.test(dpa + ' ' + term)
      ? (/TML|CVCM/i.test(dpa) ? dpa : 'ASTM E595 / ECSS-Q-ST-70-02 compliant (TML ≤1.0%, CVCM ≤0.1%) or hermetic zero-outgassing')
      : (/not screened for ASTM E595|no ASTM E595/i.test(dpa) ? 'Not screened for ASTM E595 vacuum outgassing' : 'Verify organic/sleeve/elastomer outgassing per ASTM E595 for vacuum');

    // SEE & Neutron
    var seeDetail = /SEE|SEB|SEGR|SET|SEFI|heavy ion|22900/i.test(rad + ' ' + (spec.appNotes || []).join(' '))
      ? 'Addressed: SEE / SET / SEB / SEGR / SEFI characterization & SOA/EDAC mitigation required'
      : (/TID-immune|Passive/i.test(rad) ? 'Inherently SEE-immune (passive component)' :
        (/Atmospheric neutron/i.test(rad) ? 'Atmospheric neutron SEE via IEC 62396 / DO-254' : 'Uncharacterized for heavy-ion/proton SEE'));

    // 5-Pillar Quantitative Scores (1-5)
    var sQual = /QPL|QML|ESCC|NASA/i.test(qm) ? (spec.rigorRank >= 5 ? 5 : 4) : (/ISO/i.test(qm) ? 3 : 2);
    var sScreen = (/No mandatory 100%|Zero 100%|No 100%/i.test(sf)) ? 1 : (/240h|320h|168–264h|C-SAM|PIND|2-Axis X-Ray/i.test(sf) ? 5 : (/100%|160h|Burn-In|Voltage Conditioning/i.test(sf) ? 4 : (/Tailored|Group A/i.test(sf) ? 3 : 1)));
    var sRad = /RHA|TM 1019|ELDRS|22900|TID-immune|Swept Synthetic Quartz/i.test(rad + ' ' + sf) ? 5 : (/Optional RHA|verify/i.test(rad) ? 3 : 1);
    var sMat = /matte Sn.*prohibit|pure Sn.*prohibit|zero pure Sn|Prohibited|SnPb/i.test(term) && !/Matte Sn.*standard|100% Matte Sn/i.test(term) ? (/Class W.*PROHIBITED|Finish C.*NO SPACE/i.test(term) ? 4 : 5) : (/Matte Sn/i.test(term) ? 1 : 3);
    var sRel = /MIL-STD-1580|Mandatory.*DPA|MIL-STD-690|LAT|4,000h/i.test(dpa + ' ' + lf) ? 5 : (/2,000h|Group B\/C/i.test(lf) ? 4 : (/1,000h/i.test(lf) ? 3 : 2));

    return {
      burnInAndPda: burnInAndPda,
      ndiText: ndiText,
      hermText: hermText,
      dpaDetail: dpaDetail,
      outgasDetail: outgasDetail,
      seeDetail: seeDetail,
      envEnvelope: (/TVAC|Space|Satellite|QML-V|JANS|MIL-PRF-123|ESCC|EEE-INST-002|MIL-STD-1547|SMC-S-016/i.test(spec.ecosystem + ' ' + qm + ' ' + sf)
        ? 'Spaceflight / Vacuum (-55°C to +125°C, launch pyroshock & TVAC; conduction-only cooling)'
        : (/DO-160|DO-254|Avionics|MIL-PRF|MIL-STD/i.test(spec.ecosystem + ' ' + qm)
          ? 'Military / Airborne (-55°C to +125°C, altitude/salt fog/vibration)'
          : 'Commercial / Automotive (-40°C to +125°C/150°C; no vacuum or launch qualification)')),
      esdAndLatchup: (/IEC 61000-4-2|HBM|CDM|S20\.20|ESD/i.test(spec.id + ' ' + sf + ' ' + lf + ' ' + (spec.testMethods || []).join(' '))
        ? 'Explicit ESD/transient testing (' + (/IEC 61000-4-2/i.test(sf + ' ' + (spec.testMethods || []).join(' ')) ? 'IEC 61000-4-2 system ESD' : 'HBM/CDM component ESD') + ')'
        : (/QML-V|JANS|ECSS|38534/i.test(spec.id + ' ' + qm) ? 'HBM/CDM ESD + SEL Latchup-free / current-limited verification' : 'Standard component HBM/CDM only (no SEL latchup guarantee)')),
      solderabilityAndReflow: (/Au|Finish W/i.test(term)
        ? 'SnPb reflow (215–235°C) + mandatory gold-removal pre-tinning (≥95% Au stripped per J-STD-001ES to prevent AuSn₄ embrittlement)'
        : (/Matte Sn/i.test(term) && !/prohibit/i.test(term)
          ? 'Pb-free SAC305 peak reflow (245–260°C, J-STD-020 MSL); incompatible with low-temp SnPb unless backward-compatibility verified'
          : 'SnPb solderable finish (J-STD-002); compatible with Sn63/Pb37 space/mil reflow')),
      supplyChain: (/QML|QPL|ESCC|AS5553|AS6171/i.test(qm + ' ' + spec.id)
        ? 'QPL/QML / OCM-traceable lot pedigree + DFARS/AS5553 counterfeit control & GIDEP screening'
        : 'Commercial/Automotive distributor chain — requires AS5553/AS6171B authentication if sourced outside OCM/AD'),
      safetyAndAssurance: (/DO-254|ARP4754/i.test(spec.id + ' ' + sf)
        ? 'Avionics DAL A–E (10⁻⁹/fh catastrophic hardware assurance)'
        : (/ISO 26262|ASIL/i.test(spec.id + ' ' + qm)
          ? 'Automotive ASIL A–D (SPFM ≥99%, LFM ≥90%, <10 FIT)'
          : (/QML-V|JANS|MIL-PRF-123|Class S|Class K|MIL-STD-1547|EEE-INST-002/i.test(spec.id + ' ' + qm + ' ' + sf)
            ? 'Zero-Deletion Space Mission Assurance (Class A/1)'
            : 'Standard Military / Commercial Qualification (no DAL/ASIL safety case)'))),
      costAndLeadTime: (/QML-V|Class K|JANS|MIL-PRF-123|MIL-STD-981|Class S/i.test(spec.id + ' ' + qm + ' ' + sf)
        ? 'High Cost ($$$$) · Long Lead Time (24–52+ wks; custom wafer/lot screening & DPA)'
        : (/QML-Q|JANTXV|MIL-PRF|ESCC/i.test(spec.id + ' ' + qm)
          ? 'Moderate-High Cost ($$$) · 12–26 wks lead time (QPL/QML stock or lot run)'
          : 'Low-Moderate Cost ($–$$) · 2–12 wks standard commercial/AEC-Q lead time')),
      scores: {
        qual: sQual,
        screening: sScreen,
        radiation: sRad,
        materials: sMat,
        reliability: sRel
      }
    };
  }

  function compareSpecs(profiles, specIdA, specIdB) {
    var list = Array.isArray(profiles) ? profiles : [];
    var findProfile = function (id) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i];
      }
      return null;
    };
    var specA = findProfile(specIdA) || list[0] || null;
    var specB = findProfile(specIdB) || list[1] || specA;
    if (!specA || !specB) return null;

    var subA = deriveSpecSublevels(specA);
    var subB = deriveSpecSublevels(specB);

    var sameText = function (a, b) {
      return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
    };

    var dims = [
      // Pillar 1: Qualification & QCI
      { pillar: 'qual', pillarLabel: 'Qualification & QCI', key: 'ecosystem', label: 'Ecosystem & Governing Body', valA: specA.ecosystem + ' — ' + specA.governingBody, valB: specB.ecosystem + ' — ' + specB.governingBody, criticalRule: 'ecosystem' },
      { pillar: 'qual', pillarLabel: 'Qualification & QCI', key: 'qualificationModel', label: 'Qualification & Lot Traceability Model', valA: specA.qualificationModel, valB: specB.qualificationModel, criticalRule: 'qual' },
      { pillar: 'qual', pillarLabel: 'Qualification & QCI', key: 'lifeTestAndFailureRate', label: 'Periodic QCI, Life Test & Failure-Rate Model', valA: specA.lifeTestAndFailureRate, valB: specB.lifeTestAndFailureRate, criticalRule: 'life' },

      // Pillar 2: 100% Screening & Quantitative Limits
      { pillar: 'screening', pillarLabel: '100% Screening & Limits', key: 'screeningFlow', label: '100% Screening Flow Overview', valA: specA.screeningFlow, valB: specB.screeningFlow, criticalRule: 'screening' },
      { pillar: 'screening', pillarLabel: '100% Screening & Limits', key: 'burnInAndPda', label: 'Burn-In / Voltage Conditioning & PDA Limit', valA: subA.burnInAndPda, valB: subB.burnInAndPda, criticalRule: 'burnin' },
      { pillar: 'screening', pillarLabel: '100% Screening & Limits', key: 'ndiText', label: 'Non-Destructive Inspection (PIND / X-Ray / C-SAM / SEM)', valA: subA.ndiText, valB: subB.ndiText, criticalRule: 'ndi' },
      { pillar: 'screening', pillarLabel: '100% Screening & Limits', key: 'hermText', label: 'Hermeticity (TM 1014) & Internal Atmosphere (RGA)', valA: subA.hermText, valB: subB.hermText, criticalRule: 'herm' },

      // Pillar 3: Materials, Construction & DPA
      { pillar: 'materials', pillarLabel: 'Materials & DPA', key: 'terminationAndFinish', label: 'Termination / Finish Metallurgy & Tin-Whisker Policy', valA: specA.terminationAndFinish, valB: specB.terminationAndFinish, criticalRule: 'finish' },
      { pillar: 'materials', pillarLabel: 'Materials & DPA', key: 'solderabilityAndReflow', label: 'Solderability, Reflow Profile & Gold-Removal (AuSn₄)', valA: subA.solderabilityAndReflow, valB: subB.solderabilityAndReflow, criticalRule: 'solder' },
      { pillar: 'materials', pillarLabel: 'Materials & DPA', key: 'technologyLimits', label: 'Dielectric / Construction & Parasitic Limits', valA: specA.technologyLimits, valB: specB.technologyLimits, criticalRule: 'tech' },
      { pillar: 'materials', pillarLabel: 'Materials & DPA', key: 'dpaDetail', label: 'Destructive Physical Analysis (MIL-STD-1580 / ESCC)', valA: subA.dpaDetail, valB: subB.dpaDetail, criticalRule: 'dpa' },
      { pillar: 'materials', pillarLabel: 'Materials & DPA', key: 'outgasDetail', label: 'Vacuum Outgassing (ASTM E595) & MSL', valA: subA.outgasDetail, valB: subB.outgasDetail, criticalRule: 'outgas' },

      // Pillar 4: Radiation, ESD & Derating
      { pillar: 'radiation', pillarLabel: 'Radiation & Derating', key: 'radiationAndELDRS', label: 'TID & ELDRS Radiation Hardness Assurance', valA: specA.radiationAndELDRS, valB: specB.radiationAndELDRS, criticalRule: 'rad' },
      { pillar: 'radiation', pillarLabel: 'Radiation & Derating', key: 'seeDetail', label: 'SEE (SEL / SEU / SET / SEB / SEGR) & Neutron Margin', valA: subA.seeDetail, valB: subB.seeDetail, criticalRule: 'see' },
      { pillar: 'radiation', pillarLabel: 'Radiation & Derating', key: 'esdAndLatchup', label: 'ESD (HBM / CDM / IEC 61000-4-2) & Latchup Protection', valA: subA.esdAndLatchup, valB: subB.esdAndLatchup, criticalRule: 'esd' },
      { pillar: 'radiation', pillarLabel: 'Radiation & Derating', key: 'deratingBaseline', label: 'Spaceflight Derating Baseline (EEE-INST-002)', valA: specA.deratingBaseline, valB: specB.deratingBaseline, criticalRule: 'derating' },
      { pillar: 'radiation', pillarLabel: 'Radiation & Derating', key: 'envEnvelope', label: 'Environmental & Thermal-Vacuum Envelope', valA: subA.envEnvelope, valB: subB.envEnvelope, criticalRule: 'env' },

      // Pillar 5: Supply Chain, Safety & Procurement
      { pillar: 'supply', pillarLabel: 'Supply Chain & Safety', key: 'supplyChain', label: 'Counterfeit Control (AS5553 / AS6171B) & Traceability', valA: subA.supplyChain, valB: subB.supplyChain, criticalRule: 'supply' },
      { pillar: 'supply', pillarLabel: 'Supply Chain & Safety', key: 'safetyAndAssurance', label: 'Safety & Design Assurance Tier (DAL / ASIL / Class)', valA: subA.safetyAndAssurance, valB: subB.safetyAndAssurance, criticalRule: 'safety' },
      { pillar: 'supply', pillarLabel: 'Supply Chain & Safety', key: 'costAndLeadTime', label: 'Procurement Cost Tier & Lead-Time Impact', valA: subA.costAndLeadTime, valB: subB.costAndLeadTime, criticalRule: 'cost' },

      // Pillar 6: Test Methods & Vendor App Notes
      { pillar: 'methods', pillarLabel: 'Methods & App Notes', key: 'testMethods', label: 'Governing Test Methods', valA: (specA.testMethods || []).join(', ') || '—', valB: (specB.testMethods || []).join(', ') || '—', criticalRule: 'methods' },
      { pillar: 'methods', pillarLabel: 'Methods & App Notes', key: 'appNotes', label: 'Linked Vendor Application Notes', valA: (specA.appNotes || []).join(', ') || '—', valB: (specB.appNotes || []).join(', ') || '—', criticalRule: 'appnotes' }
    ];

    var counts = { match: 0, delta: 0, criticalGap: 0 };
    var upscreeningChecklist = [];
    var rows = dims.map(function (d) {
      var status = 'delta';
      var impact = 'Different requirements — review contract tailoring';
      var aLow = String(d.valA || '').toLowerCase();
      var bLow = String(d.valB || '').toLowerCase();

      if (sameText(d.valA, d.valB) || (/^n\/a/.test(aLow) && /^n\/a/.test(bLow))) {
        status = 'match';
        impact = 'Aligned';
      } else if (d.criticalRule === 'finish') {
        var aMatte = /matte sn|100% sn/.test(aLow) && !/prohibit/.test(aLow);
        var bMatte = /matte sn|100% sn/.test(bLow) && !/prohibit/.test(bLow);
        if (aMatte !== bMatte) {
          status = 'critical-gap';
          impact = 'Whisker & finish conflict: pure matte Sn permitted vs. prohibited';
          upscreeningChecklist.push('Tin-Whisker Mitigation: Hot-solder dip leads in Sn63/Pb37 (per GEIA-STD-0005-1B) or replace with SnPb-terminated part.');
        }
      } else if (d.criticalRule === 'rad') {
        var aRad = /rha|tid|eldrs|tm 1019|22900|swept/.test(aLow) && !/none|not specified/.test(aLow);
        var bRad = /rha|tid|eldrs|tm 1019|22900|swept/.test(bLow) && !/none|not specified/.test(bLow);
        if (aRad !== bRad) {
          status = 'critical-gap';
          impact = 'Radiation gap: RHA/TID/ELDRS verified vs. uncharacterized';
          upscreeningChecklist.push('Radiation Lot Acceptance (RLAT): Perform MIL-STD-883/750 TM 1019 Cond. A (TID) & Cond. D (0.01 rad/s ELDRS) on flight lot.');
        }
      } else if (d.criticalRule === 'see') {
        var aSee = /characterized|addressed|immune/.test(aLow);
        var bUn = /uncharacterized/.test(bLow);
        var aUn = /uncharacterized/.test(aLow);
        var bSee2 = /characterized|addressed|immune/.test(bLow);
        if ((aSee && bUn) || (aUn && bSee2)) {
          status = 'critical-gap';
          impact = 'SEE / heavy-ion susceptibility uncharacterized in one spec';
          upscreeningChecklist.push('SEE / Heavy-Ion Testing: Verify SEL-free threshold (LET ≥37–75 MeV·cm²/mg) and SEB/SEGR SOA derating.');
        }
      } else if (d.criticalRule === 'screening' || d.criticalRule === 'burnin') {
        var aNoScreen = /no mandatory 100%|zero 100%|no 100%|none \(no 100%/.test(aLow);
        var bNoScreen = /no mandatory 100%|zero 100%|no 100%|none \(no 100%/.test(bLow);
        var aPind = /pind|c-sam|ultrasonic|240h|320h/.test(aLow);
        var bPind = /pind|c-sam|ultrasonic|240h|320h/.test(bLow);
        if (aNoScreen !== bNoScreen || aPind !== bPind) {
          status = 'critical-gap';
          impact = 'Screening gate gap: 100% burn-in / voltage conditioning / PDA differs';
          if (d.criticalRule === 'burnin') {
            upscreeningChecklist.push('100% Upscreening Burn-In: Execute 160h–240h burn-in / voltage conditioning (PDA ≤3–5%) with pre/post electrical delta read-and-record.');
          }
        }
      } else if (d.criticalRule === 'ndi') {
        var aOmit = /omitted/.test(aLow);
        var bOmit = /omitted/.test(bLow);
        if (aOmit !== bOmit) {
          status = 'critical-gap';
          impact = 'NDI gap: 100% PIND / 2-Axis X-Ray / C-SAM missing in one spec';
          upscreeningChecklist.push('Non-Destructive Screening: Add 100% C-SAM ultrasonic (MLCCs) or 100% PIND + 2-Axis X-Ray (hermetic discretes/ICs).');
        }
      } else if (d.criticalRule === 'herm') {
        var aHerm = /100% fine\/gross|hermetic/.test(aLow) && !/non-hermetic/.test(aLow);
        var bHerm = /100% fine\/gross|hermetic/.test(bLow) && !/non-hermetic/.test(bLow);
        if (aHerm !== bHerm) {
          status = 'critical-gap';
          impact = 'Package hermeticity gap: hermetic cavity vs. plastic/unsealed';
          upscreeningChecklist.push('Plastic/PEM Controls: Enforce MSL bakeout (J-STD-033), 85/85 HAST/THB lot check, and thermal-vacuum survivability.');
        }
      } else if (d.criticalRule === 'dpa') {
        var aDpa = /mandatory/.test(aLow) && /dpa|microsection|cross-section/.test(aLow);
        var bDpa = /mandatory/.test(bLow) && /dpa|microsection|cross-section/.test(bLow);
        var aNoDpa = /none \(no lot|not mandatory/.test(aLow);
        var bNoDpa = /none \(no lot|not mandatory/.test(bLow);
        if ((aDpa && bNoDpa) || (bDpa && aNoDpa)) {
          status = 'critical-gap';
          impact = 'DPA gap: mandatory MIL-STD-1580 lot DPA vs. no lot DPA';
          upscreeningChecklist.push('Lot DPA: Perform MIL-STD-1580 Destructive Physical Analysis on flight lot sample before board assembly.');
        }
      } else if (d.criticalRule === 'outgas') {
        var aOut = /astm e595|ecss-q-st-70-02|zero-outgassing/.test(aLow);
        var bOut = /not screened/.test(bLow);
        var aNot = /not screened/.test(aLow);
        var bOut2 = /astm e595|ecss-q-st-70-02|zero-outgassing/.test(bLow);
        if ((aOut && bOut) || (aNot && bOut2)) {
          status = 'critical-gap';
          impact = 'Outgassing gap: ASTM E595 verified vs. unscreened';
          upscreeningChecklist.push('Outgassing Verification: Test organic/molded materials per ASTM E595 (TML ≤1.0%, CVCM ≤0.1%) or perform thermal-vac bakeout.');
        }
      } else if (d.criticalRule === 'ecosystem' && specA.domain !== specB.domain) {
        status = 'delta';
        impact = 'Cross-domain comparison (' + specA.domain + ' vs. ' + specB.domain + ')';
      }

      if (status === 'match') counts.match++;
      else if (status === 'critical-gap') counts.criticalGap++;
      else counts.delta++;

      return {
        pillar: d.pillar,
        pillarLabel: d.pillarLabel,
        key: d.key,
        label: d.label,
        valA: d.valA,
        valB: d.valB,
        status: status,
        impact: impact
      };
    });

    var rigorDelta = (specA.rigorRank || 0) - (specB.rigorRank || 0);
    var summary = specA.id === specB.id
      ? 'Comparing ' + specA.id + ' against itself (all 16 sublevels aligned).'
      : counts.criticalGap > 0
        ? counts.criticalGap + ' critical engineering gap(s) detected across 16 sublevels between ' + specA.id + ' and ' + specB.id + ' — direct substitution requires formal upscreening/derating review.'
        : 'No critical finish/radiation/DPA blockers across 16 sublevels; review ' + counts.delta + ' technical delta(s) for contract tailoring.';

    return {
      specA: specA,
      specB: specB,
      scoresA: subA.scores,
      scoresB: subB.scores,
      rows: rows,
      counts: counts,
      rigorDelta: rigorDelta,
      upscreeningChecklist: upscreeningChecklist,
      summary: summary
    };
  }

  function buildSpecRelationshipGraph(centerSpecId, profiles, relatedMap, industryRefs, options) {
    var list = Array.isArray(profiles) ? profiles : [];
    var opts = options || {};
    var includeCounterparts = opts.includeCounterparts !== false;
    var includeTestMethods = opts.includeTestMethods !== false;
    var includeAppNotes = opts.includeAppNotes !== false;
    var depth = opts.depth === 2 ? 2 : 1;

    var profileById = Object.create(null);
    list.forEach(function (p) { profileById[p.id] = p; });
    var center = profileById[centerSpecId] || list[0];
    if (!center) return { center: null, nodes: [], edges: [] };

    var refByNum = Object.create(null);
    (Array.isArray(industryRefs) ? industryRefs : []).forEach(function (r) {
      if (r && r.number) refByNum[r.number] = r;
    });

    var cx = 430;
    var cy = 260;
    var nodes = [{
      id: center.id,
      label: center.id,
      sublabel: center.ecosystem,
      group: 'center',
      ecosystem: center.ecosystem,
      x: cx,
      y: cy,
      radius: 38,
      relation: 'Selected focus specification',
      description: center.title,
      url: '',
      actionType: 'search',
      inComparator: true
    }];
    var seenIds = Object.create(null);
    seenIds[center.id] = true;
    var edges = [];

    // Ring 1: Counterparts & Related Specs
    if (includeCounterparts) {
      var counterparts = [];
      (center.equivalents || []).forEach(function (eq) {
        if (!seenIds[eq.id]) {
          seenIds[eq.id] = true;
          counterparts.push({ id: eq.id, relation: eq.relation || 'counterpart' });
        }
      });
      var baseId = center.id.replace(/\s*\([^)]*\)$/, '');
      var relList = (relatedMap && (relatedMap[center.id] || relatedMap[baseId])) || [];
      relList.forEach(function (relId) {
        if (!seenIds[relId] && counterparts.length < 8) {
          seenIds[relId] = true;
          counterparts.push({ id: relId, relation: 'related-standard' });
        }
      });

      var r1 = 128;
      var secondarySpecs = [];
      counterparts.forEach(function (cp, idx) {
        var angle = -Math.PI / 2 + (idx * 2 * Math.PI) / Math.max(counterparts.length, 1);
        var p = profileById[cp.id];
        nodes.push({
          id: cp.id,
          label: cp.id,
          sublabel: p ? p.ecosystem : 'Related Spec',
          group: 'spec',
          ecosystem: p ? p.ecosystem : 'Cross-Catalog',
          x: Math.round(cx + r1 * Math.cos(angle)),
          y: Math.round(cy + r1 * Math.sin(angle)),
          radius: 25,
          relation: cp.relation.replace(/-/g, ' '),
          description: p ? p.title : 'Cross-ecosystem related specification (' + cp.id + ').',
          url: '',
          actionType: p ? 'comparator' : 'search',
          inComparator: !!p
        });
        edges.push({ from: center.id, to: cp.id, relation: cp.relation, group: 'spec', dashed: false });

        // 2-Hop secondary equivalents
        if (depth === 2 && p && p.equivalents) {
          p.equivalents.forEach(function (eq2) {
            if (!seenIds[eq2.id] && secondarySpecs.length < 4) {
              seenIds[eq2.id] = true;
              secondarySpecs.push({ id: eq2.id, parentId: cp.id, angle: angle, relation: eq2.relation || '2-hop' });
            }
          });
        }
      });

      secondarySpecs.forEach(function (sec, idx) {
        var p2 = profileById[sec.id];
        var angle2 = sec.angle + (idx % 2 === 0 ? 0.28 : -0.28);
        nodes.push({
          id: sec.id,
          label: sec.id,
          sublabel: (p2 ? p2.ecosystem : '2-Hop Spec'),
          group: 'spec',
          ecosystem: p2 ? p2.ecosystem : 'Extended Ecosystem',
          x: Math.round(cx + 225 * Math.cos(angle2)),
          y: Math.round(cy + 195 * Math.sin(angle2)),
          radius: 20,
          relation: '2-hop via ' + sec.parentId + ' (' + sec.relation.replace(/-/g, ' ') + ')',
          description: p2 ? p2.title : 'Extended cross-ecosystem specification.',
          url: '',
          actionType: p2 ? 'comparator' : 'search',
          inComparator: !!p2
        });
        edges.push({ from: sec.parentId, to: sec.id, relation: sec.relation, group: 'spec', dashed: true });
      });
    }

    // Ring 2 (bottom arc): Governing Test Methods
    if (includeTestMethods) {
      var methods = (center.testMethods || []).slice(0, 6);
      var mCount = methods.length;
      var r2 = 212;
      methods.forEach(function (tm, idx) {
        var nodeId = 'TM:' + tm;
        var span = Math.PI * 0.78;
        var start = Math.PI / 2 - span / 2;
        var angle = mCount === 1 ? Math.PI / 2 : start + (idx * span) / (mCount - 1);
        nodes.push({
          id: nodeId,
          label: tm,
          sublabel: 'Test Method',
          group: 'method',
          ecosystem: 'Test Method',
          x: Math.round(cx + r2 * Math.cos(angle)),
          y: Math.round(cy + r2 * Math.sin(angle)),
          radius: 21,
          relation: 'Governing test method',
          description: 'Test method / stress standard invoked by ' + center.id + '.',
          url: '',
          actionType: 'method',
          methodQuery: tm,
          inComparator: false
        });
        edges.push({ from: center.id, to: nodeId, relation: 'test-method', group: 'method', dashed: true });
      });
    }

    // Ring 3 (top arc): Vendor Application Notes
    if (includeAppNotes) {
      var appIds = (center.appNotes || []).slice(0, 6);
      var aCount = appIds.length;
      var r3 = 212;
      appIds.forEach(function (appId, idx) {
        var ref = refByNum[appId];
        var nodeId = 'APP:' + appId;
        var span = Math.PI * 0.78;
        var start = -Math.PI / 2 - span / 2;
        var angle = aCount === 1 ? -Math.PI / 2 : start + (idx * span) / (aCount - 1);
        nodes.push({
          id: nodeId,
          label: appId,
          sublabel: ref ? ref.publisher : 'Vendor App Note',
          group: 'appnote',
          ecosystem: ref ? ref.publisher : 'Vendor Note',
          x: Math.round(cx + r3 * Math.cos(angle)),
          y: Math.round(cy + r3 * Math.sin(angle)),
          radius: 21,
          relation: 'Vendor application note',
          description: ref ? (ref.title + ' — ' + ref.summary) : 'Engineering application note.',
          url: ref ? ref.url : '',
          actionType: ref && ref.url ? 'url' : 'search',
          inComparator: false
        });
        edges.push({ from: center.id, to: nodeId, relation: 'app-note', group: 'appnote', dashed: true });
      });
    }

    return { center: center, nodes: nodes, edges: edges };
  }

  function exportSpecComparisonMarkdown(comparison) {
    if (!comparison) return '';
    var a = comparison.specA;
    var b = comparison.specB;
    var lines = [
      '# Specification Comparison: ' + a.id + ' vs. ' + b.id,
      '',
      '- **Summary**: ' + comparison.summary,
      '- **Counts**: ' + comparison.counts.criticalGap + ' critical gaps · ' + comparison.counts.delta + ' deltas · ' + comparison.counts.match + ' aligned',
      '- **5-Pillar Scores (1–5) — ' + a.id + '**: Qual ' + comparison.scoresA.qual + ', Screen ' + comparison.scoresA.screening + ', Rad ' + comparison.scoresA.radiation + ', Mat ' + comparison.scoresA.materials + ', Rel ' + comparison.scoresA.reliability,
      '- **5-Pillar Scores (1–5) — ' + b.id + '**: Qual ' + comparison.scoresB.qual + ', Screen ' + comparison.scoresB.screening + ', Rad ' + comparison.scoresB.radiation + ', Mat ' + comparison.scoresB.materials + ', Rel ' + comparison.scoresB.reliability,
      '- **' + a.id + ' Risk Note**: ' + a.keyGapsAndRisks,
      '- **' + b.id + ' Risk Note**: ' + b.keyGapsAndRisks,
      ''
    ];
    if (comparison.upscreeningChecklist && comparison.upscreeningChecklist.length) {
      lines.push('## Upscreening / Gap-Closure Action Plan');
      comparison.upscreeningChecklist.forEach(function (item) {
        lines.push('- [ ] ' + item);
      });
      lines.push('');
    }
    lines.push('| Pillar | Engineering Dimension | ' + a.id + ' | ' + b.id + ' | Status | Impact |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    comparison.rows.forEach(function (r) {
      var esc = function (s) { return String(s || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' '); };
      lines.push('| ' + esc(r.pillarLabel) + ' | ' + esc(r.label) + ' | ' + esc(r.valA) + ' | ' + esc(r.valB) + ' | ' + esc(r.status.toUpperCase()) + ' | ' + esc(r.impact) + ' |');
    });
    return lines.join('\n');
  }

  function exportSpecComparisonCsv(comparison) {
    if (!comparison) return '';
    var a = comparison.specA;
    var b = comparison.specB;
    var rows = [[
      csvCell('Pillar'),
      csvCell('Engineering Dimension'),
      csvCell(a.id),
      csvCell(b.id),
      csvCell('Status'),
      csvCell('Impact')
    ].join(',')];
    comparison.rows.forEach(function (r) {
      rows.push([
        csvCell(r.pillarLabel),
        csvCell(r.label),
        csvCell(r.valA),
        csvCell(r.valB),
        csvCell(r.status),
        csvCell(r.impact)
      ].join(','));
    });
    return rows.join('\n');
  }

  var tools = {
    extractStandardCallouts: extractStandardCallouts,
    auditCallouts: auditCallouts,
    decodePartOrStandardNumber: decodePartOrStandardNumber,
    resolvePackageModelId: resolvePackageModelId,
    auditBomPartNumbers: auditBomPartNumbers,
    calculateDerating: calculateDerating,
    evaluateDeratingStress: evaluateDeratingStress,
    extractKeysFromFilename: extractKeysFromFilename,
    indexLocalPdfFiles: indexLocalPdfFiles,
    adjudicateLocalPdfFiles: adjudicateLocalPdfFiles,
    rebuildVaultKeyIndex: rebuildVaultKeyIndex,
    matchLocalPdf: matchLocalPdf,
    stripTrailingRevision: stripTrailingRevision,
    filterGlossary: filterGlossary,
    filterTestMatcher: filterTestMatcher,
    buildDlaAuthorityGuide: buildDlaAuthorityGuide,
    filterEquivalencyMatrix: filterEquivalencyMatrix,
    filterTestMethods: filterTestMethods,
    compareSpecs: compareSpecs,
    buildSpecRelationshipGraph: buildSpecRelationshipGraph,
    exportSpecComparisonMarkdown: exportSpecComparisonMarkdown,
    exportSpecComparisonCsv: exportSpecComparisonCsv
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = tools;
  } else {
    root.MilSpecFinderTools = tools;
  }
})(typeof window !== 'undefined' ? window : globalThis);
