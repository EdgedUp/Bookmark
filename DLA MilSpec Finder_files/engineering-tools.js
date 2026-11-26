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
    // Explicit MIL-STD-883 / MIL-STD-750 / MIL-STD-202 test method callouts (e.g. "MIL-STD-883 Method 2001.4", "MIL-STD-750 TM 2052", "MIL-STD-202-107")
    /\bMIL-STD-(?:883|750|202)[A-Z]?(?:\s*,?\s*(?:Method|TM)\s*\d{3,4}(?:\.\d+)?|-\d{3})\b/gi,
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
        var tmBaseMatch = part.match(/^(MIL-STD-(?:883|750|202))\s+Method\s+(\d{3,4})(?:\.\d+)?$/i);
        if (tmBaseMatch) {
          addKey(byBaseCompact, compactKey(tmBaseMatch[1] + ' Method ' + tmBaseMatch[2]), record);
          addKey(byBaseCompact, compactKey(tmBaseMatch[1] + '-' + tmBaseMatch[2]), record);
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

      // 1b. Check if this is an explicit MIL-STD-883 / 750 / 202 test method callout
      var tmCallout = raw.match(/^MIL-STD-(883|750|202)[A-Z]?(?:\s*,?\s*(?:Method|TM)\s*(\d{3,4}(?:\.\d+)?)|-(\d{3}))$/i);
      if (!match && tmCallout) {
        var tmStd = 'MIL-STD-' + tmCallout[1];
        var tmNum = tmCallout[2] || tmCallout[3];
        var tmBase = tmNum.split('.')[0];
        var tmLookupKeys = [
          compactKey(tmStd + ' Method ' + tmNum),
          compactKey(tmStd + '-' + tmBase),
          compactKey(tmStd + ' Method ' + tmBase)
        ];
        for (var tk = 0; tk < tmLookupKeys.length; tk++) {
          var tmHits = byCompact.get(tmLookupKeys[tk]) || byBaseCompact.get(tmLookupKeys[tk]);
          if (tmHits && tmHits.length) {
            match = tmHits[0];
            if (match.subtitle && /Cancelled|Superseded/i.test(match.subtitle)) {
              status = 'warning';
              note = match.number + ' — ' + match.subtitle;
            } else {
              status = 'matched';
              note = 'Resolved to ' + match.number + ' (' + match.title + ') · ' + (match.metadata || 'DLA PDF') + '.';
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

  function decodePartOrStandardNumber(rawInput, searchIndex) {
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
    var normalizedQuery = q.replace(/^(?:method|tm)\s*/i, '').trim();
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
        item.part,
        item.partLabel,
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
        var cit = String(item.citation || '').toLocaleLowerCase();
        var title = String(item.title || '').toLocaleLowerCase();
        if (m === normalizedQuery || cit === q) return 4;
        if (bm === normalizedQuery) return 3;
        if (m.indexOf(normalizedQuery) === 0 || bm.indexOf(normalizedQuery) === 0) return 2;
        if (title.indexOf(q) !== -1) return 1;
        return 0;
      }
      var diff = rank(b) - rank(a);
      if (diff !== 0) return diff;
      if (a.standard !== b.standard) return a.standard.localeCompare(b.standard);
      return Number(a.baseMethod) - Number(b.baseMethod);
    });
  }

  var tools = {
    extractStandardCallouts: extractStandardCallouts,
    auditCallouts: auditCallouts,
    decodePartOrStandardNumber: decodePartOrStandardNumber,
    extractKeysFromFilename: extractKeysFromFilename,
    indexLocalPdfFiles: indexLocalPdfFiles,
    matchLocalPdf: matchLocalPdf,
    stripTrailingRevision: stripTrailingRevision,
    filterGlossary: filterGlossary,
    filterTestMatcher: filterTestMatcher,
    buildDlaAuthorityGuide: buildDlaAuthorityGuide,
    filterEquivalencyMatrix: filterEquivalencyMatrix,
    filterTestMethods: filterTestMethods
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = tools;
  } else {
    root.MilSpecFinderTools = tools;
  }
})(typeof window !== 'undefined' ? window : globalThis);
