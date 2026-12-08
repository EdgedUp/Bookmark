(function (root) {
  'use strict';

  var PinDecoder = root.MilSpecPinDecoder || (typeof require === 'function' ? require('./pin-decoder.js') : null);
  if (!PinDecoder) {
    throw new Error('MilSpecPinDecoder (pin-decoder.js) must be loaded before engineering-tools.js');
  }

  var compactKey = PinDecoder.compactKey;
  var stripTrailingRevision = PinDecoder.stripTrailingRevision;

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
  // Shared implementation lives in DLA MilSpec Finder_files/pin-decoder.js.
  var resolveGuideSpecId = PinDecoder.resolveGuideSpecId;
  var resolvePackageModelId = PinDecoder.resolvePackageModelId;
  var decodePartOrStandardNumber = PinDecoder.decodePartOrStandardNumber;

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

  /* -------------------- #10: Batch Part Stress & Derating Analysis (PSDA) Sheet -------------------- */

  var SAMPLE_PSDA_CSV = [
    'RefDes,PIN,Commodity,RatedV/P,AppliedV/P,TempC',
    'C101,M3253505E2A105KRTB,mlcc,50V,22V,125/65',
    'C102,CWR11HK106KBA,tant_mno2,15V,7.2V,125/78',
    'C103,M3270001H106KRTB,tant_poly,25V,15V,125/75',
    'R104,M55342H12T10E0T,resistor,50V / 0.10W,24V / 0.058W,150/85',
    'Q101,JANSR2N7470,discrete,100V / 1.50W,62V / 0.65W,150/92',
    'T101,M27/120-01,magnetics,100V / 2.00W,48V / 0.90W,130/80'
  ].join('\n');

  function splitCsvLineRespectQuotes(line) {
    var s = String(line || '').replace(/\r$/, '');
    var delim = (s.indexOf('\t') !== -1 && s.indexOf(',') === -1) ? '\t' : ((s.indexOf(';') !== -1 && s.indexOf(',') === -1) ? ';' : ',');
    var cells = [];
    var cur = '';
    var inQuotes = false;
    for (var i = 0; i < s.length; i += 1) {
      var ch = s.charAt(i);
      if (ch === '"') {
        if (inQuotes && s.charAt(i + 1) === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delim && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function resolveDeratingRuleForPsda(commodityHint, partNumber, deratingRules) {
    var rules = Array.isArray(deratingRules) ? deratingRules : [];
    if (!rules.length) return null;
    var findRule = function (id) {
      return rules.find(function (r) { return r.id === id; }) || null;
    };
    var hint = String(commodityHint || '').trim().toLowerCase();
    if (hint) {
      var direct = rules.find(function (r) {
        return r.id.toLowerCase() === hint || r.label.toLowerCase() === hint;
      });
      if (direct) return direct;
      if (/poly|32700|polymer/.test(hint)) return findRule('tant_poly') || rules[0];
      if (/tant|mno2|55365|39003|39006|cwr|clr/.test(hint)) return findRule('tant_mno2') || rules[0];
      if (/mlcc|cer|32535|55681|123|49470|cdr|cks/.test(hint)) return findRule('mlcc') || rules[0];
      if (/res|55342|55182|83401|30313|frsm/.test(hint)) return findRule('resistor') || rules[0];
      if (/disc|bjt|mosfet|fet|diode|19500|jan/.test(hint)) return findRule('discrete') || rules[0];
      if (/mag|xfmr|ind|trans|981|\b27\b/.test(hint)) return findRule('magnetics') || rules[0];
    }
    var pn = String(partNumber || '').toUpperCase().trim();
    if (/^M32700/.test(pn)) return findRule('tant_poly') || rules[0];
    if (/^CWR|^M55365|^M3900[36]|^CLR/.test(pn)) return findRule('tant_mno2') || rules[0];
    if (/^M32535|^CDR|^CKS|^M123|^M55681|^M39014|^M49470|^S311|^GRM|^GCM/.test(pn)) return findRule('mlcc') || rules[0];
    if (/^[MD]55342|^M83401|^RNC|^RN|^30313|^FRSM/.test(pn)) return findRule('resistor') || rules[0];
    if (/^JAN|^5962|^M38510/.test(pn)) return findRule('discrete') || rules[0];
    if (/^M27|^MIL-PRF-27|^MIL-STD-981|^981/.test(pn)) return findRule('magnetics') || rules[0];
    var decoded = pn ? decodePartOrStandardNumber(pn, []) : null;
    if (decoded && decoded.governingSpec) {
      return resolveDeratingRuleForPsda(decoded.governingSpec, '', rules);
    }
    return rules[0];
  }

  function parseStressPair(rawToken) {
    var s = String(rawToken || '').trim();
    if (!s || /^[-—n\/a]+$/i.test(s)) return { v: '', p: '' };
    var parts = s.split('/').map(function (x) { return x.trim(); }).filter(Boolean);
    var v = '';
    var p = '';
    function toNumWithScale(tok) {
      var m = String(tok || '').match(/(-?\d+(?:\.\d+)?)\s*(mv|v|mw|w|ma|a)?/i);
      if (!m) return null;
      var val = Number(m[1]);
      if (!isFinite(val)) return null;
      var u = (m[2] || '').toLowerCase();
      if (u === 'mv' || u === 'mw' || u === 'ma') val = +(val / 1000).toFixed(6);
      return { val: val, unit: u };
    }
    if (parts.length >= 2) {
      var left = toNumWithScale(parts[0]);
      var right = toNumWithScale(parts[1]);
      if (left) {
        if (/w|a/.test(left.unit)) p = left.val;
        else v = left.val;
      }
      if (right) {
        if (/v/.test(right.unit) && v === '') v = right.val;
        else p = right.val;
      }
      return { v: v, p: p };
    }
    var single = toNumWithScale(s);
    if (!single) return { v: '', p: '' };
    if (/w|a/.test(single.unit)) return { v: '', p: single.val };
    return { v: single.val, p: '' };
  }

  function parseTempPair(rawToken, rule) {
    var s = String(rawToken || '').replace(/°?\s*c/gi, '').trim();
    var defaultMaxT = (rule && (rule.id === 'resistor' || rule.id === 'discrete')) ? 150 : 125;
    if (!s || /^[-—n\/a]+$/i.test(s)) return { ratedT: defaultMaxT, appliedT: '' };
    if (s.indexOf('/') !== -1) {
      var parts = s.split('/').map(function (x) { return Number(x.trim()); });
      return {
        ratedT: isFinite(parts[0]) ? parts[0] : defaultMaxT,
        appliedT: isFinite(parts[1]) ? parts[1] : ''
      };
    }
    var val = Number(s);
    return { ratedT: defaultMaxT, appliedT: isFinite(val) ? val : '' };
  }

  function parsePsdaTable(rawText, deratingRules) {
    var lines = String(rawText || '').replace(/\r/g, '').split('\n');
    var entries = [];
    lines.forEach(function (line, idx) {
      var trimmed = line.trim();
      if (!trimmed || trimmed.charAt(0) === '#') return;
      var cells = splitCsvLineRespectQuotes(trimmed);
      if (!cells.length) return;
      // Skip header rows
      if (/^(refdes|ref|designator|line)$/i.test(cells[0]) || (cells.length >= 3 && /^(pin|part)/i.test(cells[1]) && /commodity|rated/i.test(cells.slice(2).join(' ')))) {
        return;
      }
      var refDes = cells[0] || ('ITEM-' + (entries.length + 1));
      var partNumber = cells[1] || '';
      var commodityHint = cells[2] || '';
      // If user pasted just RefDes + PIN (e.g. from Active BOM), shift cleanly
      if (cells.length === 2 && /^(M|CWR|CDR|5962|JAN|D38999)/i.test(cells[1])) {
        commodityHint = '';
      }
      var rule = resolveDeratingRuleForPsda(commodityHint, partNumber || refDes, deratingRules);
      var ratedV = '';
      var appliedV = '';
      var ratedP = '';
      var appliedP = '';
      var ratedTempC = (rule && (rule.id === 'resistor' || rule.id === 'discrete')) ? 150 : 125;
      var appliedTempC = '';

      if (cells.length >= 8) {
        // Explicit 8- or 9-col form: RefDes, PIN, Commodity, RatedV, AppliedV, RatedP, AppliedP, RatedTempC, AppliedTempC
        ratedV = cells[3] !== '' && isFinite(Number(cells[3])) ? Number(cells[3]) : '';
        appliedV = cells[4] !== '' && isFinite(Number(cells[4])) ? Number(cells[4]) : '';
        ratedP = cells[5] !== '' && isFinite(Number(cells[5])) ? Number(cells[5]) : '';
        appliedP = cells[6] !== '' && isFinite(Number(cells[6])) ? Number(cells[6]) : '';
        ratedTempC = cells[7] !== '' && isFinite(Number(cells[7])) ? Number(cells[7]) : ratedTempC;
        appliedTempC = (cells[8] !== undefined && cells[8] !== '' && isFinite(Number(cells[8]))) ? Number(cells[8]) : '';
      } else {
        // Compact 4..6-col form: RefDes, PIN, Commodity, RatedV/P, AppliedV/P, TempC
        var rp = parseStressPair(cells[3]);
        var ap = parseStressPair(cells[4]);
        var tp = parseTempPair(cells[5], rule);
        ratedV = rp.v;
        ratedP = rp.p;
        appliedV = ap.v;
        appliedP = ap.p;
        ratedTempC = tp.ratedT;
        appliedTempC = tp.appliedT;
      }

      entries.push({
        lineNo: idx + 1,
        refDes: refDes,
        partNumber: partNumber || '—',
        commodityHint: commodityHint,
        rule: rule,
        ratedV: ratedV,
        appliedV: appliedV,
        ratedP: ratedP,
        appliedP: appliedP,
        ratedTempC: ratedTempC,
        appliedTempC: appliedTempC
      });
    });
    return entries;
  }

  function evaluateBatchPsda(rawText, deratingRules, missionLevel, opts) {
    var lvl = missionLevel || 'l1';
    var lvlLabels = {
      l1: 'NASA EEE-INST-002 Level 1 (Critical)',
      l2: 'NASA EEE-INST-002 Level 2',
      l3: 'NASA EEE-INST-002 Level 3',
      ecss: 'ESA ECSS-Q-ST-30-11C'
    };
    var parsed = parsePsdaTable(rawText, deratingRules);
    var rows = parsed.map(function (item) {
      var res = item.rule
        ? calculateDerating(item.rule, lvl, item.ratedV || 0, item.ratedP || 0, item.ratedTempC)
        : null;
      var stress = res
        ? evaluateDeratingStress(res, {
            voltage: item.appliedV,
            power: item.appliedP,
            temp: item.appliedTempC
          }, opts && opts.marginPct)
        : { checks: [], overall: null };
      var vChk = stress.checks.find(function (c) { return c.key === 'voltage'; }) || null;
      var pChk = stress.checks.find(function (c) { return c.key === 'power'; }) || null;
      var tChk = stress.checks.find(function (c) { return c.key === 'temp'; }) || null;
      var notes = [];
      if (res && res.minSeriesResistanceOhm !== null) {
        notes.push('Min series R >= ' + res.minSeriesResistanceOhm + ' Ω');
      }
      stress.checks.forEach(function (c) {
        if (c.status === 'fail') {
          notes.push(c.label + ' exceeds limit (' + c.applied + (c.unit || '') + ' > ' + c.limit + (c.unit || '') + ')');
        } else if (c.status === 'marginal') {
          notes.push(c.label + ' inside guard band (' + (c.pctOfLimit !== null ? c.pctOfLimit + '%' : (c.headroom + ' °C margin')) + ')');
        }
      });
      if (!stress.checks.length && res) {
        notes.push('No applied stress entered — verify schematic worst-case against limits');
      }
      return {
        lineNo: item.lineNo,
        refDes: item.refDes,
        partNumber: item.partNumber,
        commodityId: item.rule ? item.rule.id : 'unknown',
        commodityLabel: item.rule ? item.rule.label : 'Unmapped',
        ratedV: item.ratedV,
        appliedV: item.appliedV,
        maxAllowedV: res ? res.maxAllowedVoltage : null,
        vPct: vChk ? vChk.pctOfLimit : null,
        vStatus: vChk ? vChk.status : null,
        ratedP: item.ratedP,
        appliedP: item.appliedP,
        maxAllowedP: res ? res.maxAllowedPower : null,
        pPct: pChk ? pChk.pctOfLimit : null,
        pStatus: pChk ? pChk.status : null,
        ratedTempC: item.ratedTempC,
        appliedTempC: item.appliedTempC,
        maxAllowedTempC: res ? res.maxAllowedTempC : null,
        tempHeadroomC: tChk ? tChk.headroom : null,
        tStatus: tChk ? tChk.status : null,
        minSeriesResistanceOhm: res ? res.minSeriesResistanceOhm : null,
        overall: stress.overall || 'info',
        notes: notes.join('; ')
      };
    });

    var passCount = rows.filter(function (r) { return r.overall === 'pass'; }).length;
    var marginalCount = rows.filter(function (r) { return r.overall === 'marginal'; }).length;
    var failCount = rows.filter(function (r) { return r.overall === 'fail'; }).length;
    var infoCount = rows.filter(function (r) { return r.overall === 'info'; }).length;
    var evaluatedCount = passCount + marginalCount + failCount;
    var compliancePct = evaluatedCount ? Math.round(((passCount + marginalCount) / evaluatedCount) * 100) : 100;

    return {
      missionLevel: lvl,
      missionLabel: lvlLabels[lvl] || lvl,
      rows: rows,
      summary: {
        total: rows.length,
        passCount: passCount,
        marginalCount: marginalCount,
        failCount: failCount,
        infoCount: infoCount,
        compliancePct: compliancePct
      }
    };
  }

  function buildPsdaCsv(report) {
    var rpt = report || { rows: [] };
    var headers = [
      'RefDes', 'Part Number', 'Commodity', 'Mission Level',
      'Rated V', 'Applied V', 'Derated Max V', 'V % Limit',
      'Rated P/I', 'Applied P/I', 'Derated Max P/I', 'P/I % Limit',
      'Max Temp (C)', 'Applied Temp (C)', 'Derated Temp Limit (C)', 'Temp Headroom (C)',
      'Min Series R (Ohm)', 'Status', 'Notes'
    ];
    var lines = [headers.map(csvCell).join(',')];
    (rpt.rows || []).forEach(function (r) {
      lines.push([
        r.refDes,
        r.partNumber,
        r.commodityLabel,
        rpt.missionLabel || rpt.missionLevel || '',
        r.ratedV === '' ? '' : r.ratedV,
        r.appliedV === '' ? '' : r.appliedV,
        r.maxAllowedV == null ? '' : r.maxAllowedV,
        r.vPct == null ? '' : (r.vPct + '%'),
        r.ratedP === '' ? '' : r.ratedP,
        r.appliedP === '' ? '' : r.appliedP,
        r.maxAllowedP == null ? '' : r.maxAllowedP,
        r.pPct == null ? '' : (r.pPct + '%'),
        r.ratedTempC === '' ? '' : r.ratedTempC,
        r.appliedTempC === '' ? '' : r.appliedTempC,
        r.maxAllowedTempC == null ? '' : r.maxAllowedTempC,
        r.tempHeadroomC == null ? '' : r.tempHeadroomC,
        r.minSeriesResistanceOhm == null ? '' : r.minSeriesResistanceOhm,
        String(r.overall || 'info').toUpperCase(),
        r.notes || ''
      ].map(csvCell).join(','));
    });
    return lines.join('\n');
  }

  function buildPsdaMarkdown(report) {
    var rpt = report || { rows: [], summary: {} };
    var sm = rpt.summary || {};
    var esc = function (s) { return String(s == null ? '—' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' '); };
    var lines = [
      '# Part Stress & Derating Analysis (PSDA) Matrix',
      '',
      '- **Derating Baseline:** ' + (rpt.missionLabel || rpt.missionLevel || 'NASA EEE-INST-002 Level 1'),
      '- **Parts Evaluated:** ' + (sm.total || 0) + ' · **PASS:** ' + (sm.passCount || 0) + ' · **MARGINAL:** ' + (sm.marginalCount || 0) + ' · **FAIL:** ' + (sm.failCount || 0),
      '',
      '| RefDes | PIN | Commodity | Applied / Max V | Applied / Max P/I | Temp (Appl / Limit) | Status | Notes |',
      '| --- | --- | --- | --- | --- | --- | --- | --- |'
    ];
    (rpt.rows || []).forEach(function (r) {
      var vTxt = r.appliedV !== '' && r.maxAllowedV != null ? (r.appliedV + 'V / ' + r.maxAllowedV + 'V (' + r.vPct + '%)') : (r.maxAllowedV != null ? 'Limit ' + r.maxAllowedV + 'V' : '—');
      var pTxt = r.appliedP !== '' && r.maxAllowedP != null ? (r.appliedP + ' / ' + r.maxAllowedP + ' (' + r.pPct + '%)') : (r.maxAllowedP != null ? 'Limit ' + r.maxAllowedP : '—');
      var tTxt = r.appliedTempC !== '' && r.maxAllowedTempC != null ? (r.appliedTempC + ' / ' + r.maxAllowedTempC + ' °C') : (r.maxAllowedTempC != null ? 'Limit ' + r.maxAllowedTempC + ' °C' : '—');
      lines.push('| ' + esc(r.refDes) + ' | `' + esc(r.partNumber) + '` | ' + esc(r.commodityLabel) + ' | ' + esc(vTxt) + ' | ' + esc(pTxt) + ' | ' + esc(tTxt) + ' | **' + String(r.overall || 'info').toUpperCase() + '** | ' + esc(r.notes || 'OK') + ' |');
    });
    return lines.join('\n');
  }

  function buildPsdaPdfBytes(report, PdfReportOverride) {
    var Pdf = PdfReportOverride || root.PdfReport || null;
    if (!Pdf && typeof require === 'function') {
      try { Pdf = require('./pdf-report.js'); } catch (e) { /* ignore */ }
    }
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var rpt = report || { rows: [], summary: {} };
    var sm = rpt.summary || {};
    var dateStr = new Date().toISOString().slice(0, 10);
    var doc = Pdf.createPdfDoc({
      continuationTitle: 'PART STRESS & DERATING ANALYSIS (PSDA) MATRIX',
      continuationSub: (rpt.missionLabel || 'EEE-INST-002') + ' | ' + dateStr
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;
    var pdfPlain = Pdf.pdfAsciiPlain;
    var wrapLines = Pdf.wrapLines;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 66, '#0f172a');
    doc.fillRect(0, 66, PAGE_W, 3, sm.failCount > 0 ? '#ef4444' : '#10b981');
    doc.drawText('PART STRESS & DERATING ANALYSIS (PSDA) COMPLIANCE MATRIX', MARGIN, 24, 12.0, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain('Baseline: ' + (rpt.missionLabel || rpt.missionLevel || 'EEE-INST-002 Level 1')), MARGIN, 41, 8.0, 'F1', '#cbd5e1', 'left');
    doc.drawText('Generated: ' + dateStr + '  |  Parts: ' + (sm.total || 0) + '  |  PASS: ' + (sm.passCount || 0) + '  |  MARGINAL: ' + (sm.marginalCount || 0) + '  |  FAIL: ' + (sm.failCount || 0), MARGIN, 54, 7.5, 'F1', '#94a3b8', 'left');
    doc.curY = 80;

    // KPI summary row
    var kpiW = (CONTENT_W - 18) / 4;
    var kpis = [
      { label: 'PARTS AUDITED', val: String(sm.total || 0), col: '#0f172a' },
      { label: 'COMPLIANT (PASS)', val: String(sm.passCount || 0), col: '#047857' },
      { label: 'MARGINAL (<10% GB)', val: String(sm.marginalCount || 0), col: '#b45309' },
      { label: 'NON-COMPLIANT (FAIL)', val: String(sm.failCount || 0), col: sm.failCount > 0 ? '#b91c1c' : '#047857' }
    ];
    kpis.forEach(function (k, ki) {
      var kx = MARGIN + ki * (kpiW + 6);
      doc.fillRect(kx, doc.curY, kpiW, 34, '#f8fafc');
      doc.strokeRect(kx, doc.curY, kpiW, 34, '#cbd5e1', 0.7);
      doc.drawText(k.label, kx + 7, doc.curY + 12, 6.5, 'F2', '#64748b', 'left');
      doc.drawText(k.val, kx + 7, doc.curY + 27, 11.5, 'F2', k.col, 'left');
    });
    doc.curY += 46;

    doc.sectionHeader('1. EEE-INST-002 / ECSS-Q-ST-30-11C Batch Derating Matrix');
    (rpt.rows || []).forEach(function (r) {
      var stColor = r.overall === 'fail' ? '#b91c1c' : (r.overall === 'marginal' ? '#b45309' : (r.overall === 'pass' ? '#047857' : '#334155'));
      var headerLine = r.refDes + ' | ' + r.partNumber + ' (' + r.commodityLabel + ')  [' + String(r.overall || 'info').toUpperCase() + ']';
      var detailParts = [];
      if (r.maxAllowedV != null) {
        detailParts.push('V: ' + (r.appliedV !== '' ? r.appliedV + 'V' : '--') + ' / ' + r.maxAllowedV + 'V limit' + (r.vPct != null ? ' (' + r.vPct + '%)' : ''));
      }
      if (r.maxAllowedP != null) {
        detailParts.push('P/I: ' + (r.appliedP !== '' ? r.appliedP : '--') + ' / ' + r.maxAllowedP + ' limit' + (r.pPct != null ? ' (' + r.pPct + '%)' : ''));
      }
      if (r.maxAllowedTempC != null) {
        detailParts.push('T: ' + (r.appliedTempC !== '' ? r.appliedTempC + 'C' : '--') + ' / ' + r.maxAllowedTempC + 'C limit' + (r.tempHeadroomC != null ? ' (' + r.tempHeadroomC + 'C margin)' : ''));
      }
      var lns1 = wrapLines(pdfPlain(headerLine), CONTENT_W - 8, 8.0, 'F2');
      var lns2 = wrapLines(pdfPlain('  ' + detailParts.join('  |  ') + (r.notes ? '  --  ' + r.notes : '')), CONTENT_W - 10, 7.2, 'F1');
      doc.ensureSpace((lns1.length + lns2.length) * 11 + 8);
      lns1.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + 8, 8.0, 'F2', stColor, 'left');
        doc.curY += 10.5;
      });
      lns2.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + 7.2, 7.2, 'F1', '#334155', 'left');
        doc.curY += 9.5;
      });
      doc.curY += 3;
    });

    doc.stampFooters('DLA Mil-Spec Finder · EEE-INST-002 / ECSS-Q-ST-30-11C Batch PSDA Matrix');
    return doc.buildBytes();
  }

  var tools = {
    extractStandardCallouts: extractStandardCallouts,
    auditCallouts: auditCallouts,
    decodePartOrStandardNumber: decodePartOrStandardNumber,
    resolvePackageModelId: resolvePackageModelId,
    auditBomPartNumbers: auditBomPartNumbers,
    calculateDerating: calculateDerating,
    evaluateDeratingStress: evaluateDeratingStress,
    SAMPLE_PSDA_CSV: SAMPLE_PSDA_CSV,
    parsePsdaTable: parsePsdaTable,
    evaluateBatchPsda: evaluateBatchPsda,
    buildPsdaCsv: buildPsdaCsv,
    buildPsdaMarkdown: buildPsdaMarkdown,
    buildPsdaPdfBytes: buildPsdaPdfBytes,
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
