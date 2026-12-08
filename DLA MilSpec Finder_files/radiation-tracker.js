/*
 * DLA MilSpec Finder — Radiation Hardness (TID / ELDRS / SEE / DD) Margin Tracker
 * Air-gapped client-side radiation design margin & TM 1019 ELDRS screening tracker.
 * Zero innerHTML / outerHTML / insertAdjacentHTML; builds DOM purely via createElement.
 */
(function (root) {
  'use strict';

  var RHA_TID_KRAD = {
    M: 3,
    D: 10,
    P: 30,
    L: 50,
    R: 100,
    F: 300,
    G: 500,
    H: 1000
  };

  var ORBIT_PRESETS = {
    leo_iss: { id: 'leo_iss', label: 'LEO Low-Inclination / ISS (2.5 krad, LET >= 37)', missionTidKrad: 2.5, rdf: 2.0, requiredLetMeV: 37, protonDdRisk: false },
    leo_sso: { id: 'leo_sso', label: 'LEO Polar / Sun-Sync 5-Yr (15 krad, LET >= 40)', missionTidKrad: 15, rdf: 2.0, requiredLetMeV: 40, protonDdRisk: true },
    meo_gps: { id: 'meo_gps', label: 'MEO / MEO Constellation (50 krad, LET >= 60)', missionTidKrad: 50, rdf: 2.0, requiredLetMeV: 60, protonDdRisk: true },
    geo_15yr: { id: 'geo_15yr', label: 'GEO 15-Year Comms/Weather (100 krad, LET >= 75)', missionTidKrad: 100, rdf: 2.0, requiredLetMeV: 75, protonDdRisk: true },
    lunar_deep: { id: 'lunar_deep', label: 'Deep Space / Cislunar / Jovian (150 krad, LET >= 75)', missionTidKrad: 150, rdf: 2.0, requiredLetMeV: 75, protonDdRisk: true }
  };

  var SAMPLE_RADIATION_BOM = [
    'RefDes,PIN,Technology,RatedTID_krad,ELDRS_Status,LET_th_MeV,Notes',
    'U101,5962R0421501VXC,CMOS Logic,100,N/A (CMOS),75,QML-V RHA R + heavy-ion LET >= 75 verified',
    'U102,5962L1222401VZA,Bipolar Linear Op-Amp,50,HDR-Only,43,Bipolar linear op-amp without TM 1019 Cond D LDR test',
    'U103,5962F9957201QXC,BiCMOS Voltage Reg,300,ELDRS-Free,60,High-LET SEB verified + ELDRS-free wafer lot',
    'U104,5962D0152101VXA,CMOS ADC,10,N/A (CMOS),22,Low LET_th and insufficient RHA D for 15 krad SSO',
    'Q201,JANSR2N7470,Rad-Hard MOSFET,100,N/A (MOSFET),37,SEB/SEGR SOA derated to 65% Vds',
    'ISO1,6N134/883B,Optocoupler,50,N/A (Optical),40,Check proton displacement damage CTR margin',
    'R104,M55342H12T10E0T,Passive Film Resistor,,,,Inherently radiation immune'
  ].join('\n');

  var RAD_DRAFT_KEY = 'dla_rad_tracker_draft_v1';

  function resolvePinDecoder() {
    var dec = root.MilSpecPinDecoder || null;
    if (!dec && typeof require === 'function') {
      try { dec = require('./pin-decoder.js'); } catch (e) { /* ignore */ }
    }
    return dec;
  }

  function resolvePdfReport(overridePdf) {
    var pdf = overridePdf || root.PdfReport || null;
    if (!pdf && typeof require === 'function') {
      try { pdf = require('./pdf-report.js'); } catch (e) { /* ignore */ }
    }
    return pdf;
  }

  function csvCell(v) {
    var s = String(v === undefined || v === null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function splitCsvRow(line) {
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

  function extractRhaFromPin(pin) {
    var upper = String(pin || '').trim().toUpperCase();
    var isPassive = /^(?:[MD]55342|M32535|M32700|CDR|CWR|CKS|M123|M39003|M39014|M49470|M39006|D38999|M83513|M83401|M27|30313|FRSM|RNC|CLR|GRM|GCM)/i.test(upper);
    if (isPassive) {
      return {
        rhaCode: 'IMMUNE',
        ratedTidKrad: null,
        isPassive: true,
        inferredTech: 'Passive / Interconnect'
      };
    }

    var rhaCode = '';
    var mSmd = /^5962([-MDPLRFGH])\d{5}/.exec(upper);
    if (mSmd && mSmd[1] !== '-') rhaCode = mSmd[1];

    var mJan = /^JAN(?:S|TXV|TX|HC|KC)?([MDPLRFGH])(?:1N|2N|3N|4N)/i.exec(upper);
    if (!rhaCode && mJan) rhaCode = mJan[1].toUpperCase();

    var dec = resolvePinDecoder();
    if (!rhaCode && dec && typeof dec.decodePartOrStandardNumber === 'function') {
      var decoded = dec.decodePartOrStandardNumber(upper, []);
      if (decoded && Array.isArray(decoded.segments)) {
        var rhaSeg = decoded.segments.find(function (s) { return /RHA|Radiation/i.test(s.label); });
        if (rhaSeg && RHA_TID_KRAD[String(rhaSeg.code || '').toUpperCase()]) {
          rhaCode = String(rhaSeg.code).toUpperCase();
        }
      }
    }

    var ratedTidKrad = rhaCode && RHA_TID_KRAD[rhaCode] ? RHA_TID_KRAD[rhaCode] : null;
    var inferredTech = 'Active Semiconductor';
    if (/2N|1N|3N|4N|JANS|JANTX/.test(upper)) inferredTech = 'Discrete Semiconductor';
    else if (/^5962|^M38510/.test(upper)) inferredTech = 'Microcircuit (SMD / QML)';

    return {
      rhaCode: rhaCode || '-',
      ratedTidKrad: ratedTidKrad,
      isPassive: false,
      inferredTech: inferredTech
    };
  }

  function parseRadiationBom(rawText) {
    var lines = String(rawText || '').replace(/\r/g, '').split('\n');
    var entries = [];
    lines.forEach(function (line, idx) {
      var t = line.trim();
      if (!t || t.charAt(0) === '#') return;
      var cells = splitCsvRow(t);
      if (!cells.length) return;
      if (/^(refdes|ref|designator|line)$/i.test(cells[0]) && cells.length >= 2 && /^(pin|part)/i.test(cells[1])) {
        return;
      }
      var refDes = cells.length === 1 ? ('U' + (entries.length + 1)) : (cells[0] || ('U' + (entries.length + 1)));
      var pin = cells.length === 1 ? cells[0] : (cells[1] || cells[0]);
      var pinInfo = extractRhaFromPin(pin);
      var tech = cells[2] || pinInfo.inferredTech;
      var explicitTid = (cells[3] !== undefined && cells[3] !== '' && isFinite(Number(cells[3])))
        ? Number(cells[3])
        : null;
      var ratedTid = explicitTid !== null ? explicitTid : pinInfo.ratedTidKrad;
      var eldrsStatus = cells[4] || '';
      var letRaw = (cells[5] !== undefined && cells[5] !== '') ? String(cells[5]).trim() : '';
      var letMatch = letRaw.match(/(\d+(?:\.\d+)?)/);
      var letThreshold = letMatch ? Number(letMatch[1]) : null;
      var notes = cells.slice(6).join(', ');

      entries.push({
        lineNo: idx + 1,
        refDes: refDes,
        pin: pin,
        rhaCode: pinInfo.rhaCode,
        isPassive: pinInfo.isPassive,
        technology: tech,
        ratedTidKrad: ratedTid,
        eldrsStatus: eldrsStatus,
        letThreshold: letThreshold,
        notes: notes
      });
    });
    return entries;
  }

  function evaluateRadiationTracker(envInput, rawText) {
    var env = envInput || {};
    var missionTidKrad = Math.max(0.01, Number(env.missionTidKrad) || 15);
    var rdf = Math.max(1, Number(env.rdf) || 2.0);
    var requiredTidKrad = +(missionTidKrad * rdf).toFixed(2);
    var requiredLetMeV = Math.max(1, Number(env.requiredLetMeV) || 37);
    var protonDdRisk = Boolean(env.protonDdRisk);

    var entries = parseRadiationBom(rawText);
    var worstRdf = null;

    var rows = entries.map(function (item) {
      if (item.isPassive) {
        return {
          lineNo: item.lineNo,
          refDes: item.refDes,
          pin: item.pin,
          rhaCode: 'IMMUNE',
          technology: item.technology,
          ratedTidKrad: null,
          actualRdf: null,
          tidStatus: 'passive',
          eldrsSensitive: false,
          eldrsStatus: 'N/A',
          eldrsFlag: 'pass',
          letThreshold: null,
          seeFlag: 'passive',
          ddFlag: 'pass',
          overall: 'passive',
          findings: 'Passive / electro-mechanical element — intrinsically TID & SEE immune.'
        };
      }

      var actualRdf = (item.ratedTidKrad !== null && item.ratedTidKrad > 0)
        ? +(item.ratedTidKrad / missionTidKrad).toFixed(2)
        : null;
      if (actualRdf !== null && (worstRdf === null || actualRdf < worstRdf)) {
        worstRdf = actualRdf;
      }

      var tidStatus = 'fail';
      if (item.ratedTidKrad === null) {
        tidStatus = 'review';
      } else if (item.ratedTidKrad >= requiredTidKrad) {
        tidStatus = 'pass';
      } else if (item.ratedTidKrad >= missionTidKrad) {
        tidStatus = 'marginal';
      } else {
        tidStatus = 'fail';
      }

      var techStr = String(item.technology || '');
      var eldrsSensitive = /bipolar|bicmos|linear|op-?amp|comparator|regulator|vref|ldo|pwm/i.test(techStr);
      var statusStr = String(item.eldrsStatus || '').trim();
      var notesStr = String(item.notes || '').trim();
      var hasExplicitNegativeStatus = /hdr-?only|unverified|no\s*ldr|not\s*tested|missing|fail|risk/i.test(statusStr);
      var cleanRe = /eldrs-?free|ldr-?tested|cond\.?\s*d|tm\s*1019\s*ldr|rlat-?ldr/i;
      var eldrsCleaned = !hasExplicitNegativeStatus && (
        statusStr
          ? cleanRe.test(statusStr)
          : (cleanRe.test(notesStr) && !/(?:without|lacks?|no|missing)\s+[^.;]*(?:ldr|cond\.?\s*d|eldrs)/i.test(notesStr))
      );
      var eldrsFlag = 'pass';
      var eldrsLabel = item.eldrsStatus || (eldrsSensitive ? 'Unverified' : 'CMOS/FET');
      if (eldrsSensitive && !eldrsCleaned) {
        eldrsFlag = 'fail';
      }

      var seeFlag = 'review';
      if (item.letThreshold !== null) {
        seeFlag = item.letThreshold >= requiredLetMeV ? 'pass' : 'fail';
      }

      var isDdSensitive = protonDdRisk && /opto|phototransistor|led|solar|bipolar\s*pwr|bjt/i.test(techStr + ' ' + item.notes);
      var ddFlag = isDdSensitive ? 'review' : 'pass';

      var overall = 'pass';
      if (tidStatus === 'fail' || eldrsFlag === 'fail' || seeFlag === 'fail') {
        overall = 'fail';
      } else if (tidStatus === 'marginal' || tidStatus === 'review' || seeFlag === 'review' || ddFlag === 'review') {
        overall = 'review';
      }

      var findings = [];
      if (item.ratedTidKrad === null) {
        findings.push('No RHA TID rating specified (SMD code "-" or unrated COTS) — run RLAT/TID characterization');
      } else if (tidStatus === 'fail') {
        findings.push('TID deficit: rated ' + item.ratedTidKrad + ' krad < mission ' + missionTidKrad + ' krad (' + actualRdf + 'x vs ' + rdf + 'x RDF)');
      } else if (tidStatus === 'marginal') {
        findings.push('Below ' + rdf + 'x RDF target: ' + actualRdf + 'x margin (' + item.ratedTidKrad + ' vs ' + requiredTidKrad + ' krad req)');
      }

      if (eldrsFlag === 'fail') {
        findings.push('ELDRS risk: bipolar/linear IC lacks MIL-STD-883 TM 1019 Cond. D (<=10 mrad/s) LDR screening');
      }

      if (item.letThreshold === null) {
        findings.push('Missing heavy-ion LET_th >= ' + requiredLetMeV + ' MeV*cm2/mg (SMD RHA certifies TID only, not SEE)');
      } else if (item.letThreshold < requiredLetMeV) {
        findings.push('SEE risk: LET_th ' + item.letThreshold + ' < ' + requiredLetMeV + ' MeV*cm2/mg target (verify SEL/SEU mitigation)');
      }

      if (isDdSensitive) {
        findings.push('Proton Displacement Damage (DD): check NIEL/CTR degradation margin across mission fluence');
      }

      if (!findings.length) {
        findings.push('Meets ' + rdf + 'x TID RDF, ELDRS, and LET >= ' + requiredLetMeV + ' MeV*cm2/mg targets.');
      }

      return {
        lineNo: item.lineNo,
        refDes: item.refDes,
        pin: item.pin,
        rhaCode: item.rhaCode,
        technology: item.technology,
        ratedTidKrad: item.ratedTidKrad,
        actualRdf: actualRdf,
        tidStatus: tidStatus,
        eldrsSensitive: eldrsSensitive,
        eldrsStatus: eldrsLabel,
        eldrsFlag: eldrsFlag,
        letThreshold: item.letThreshold,
        seeFlag: seeFlag,
        ddFlag: ddFlag,
        overall: overall,
        findings: findings.join('; ')
      };
    });

    var activeRows = rows.filter(function (r) { return r.overall !== 'passive'; });
    return {
      env: {
        missionTidKrad: missionTidKrad,
        rdf: rdf,
        requiredTidKrad: requiredTidKrad,
        requiredLetMeV: requiredLetMeV,
        protonDdRisk: protonDdRisk
      },
      rows: rows,
      summary: {
        total: rows.length,
        activeCount: activeRows.length,
        passiveCount: rows.length - activeRows.length,
        passCount: rows.filter(function (r) { return r.overall === 'pass'; }).length,
        reviewCount: rows.filter(function (r) { return r.overall === 'review'; }).length,
        failCount: rows.filter(function (r) { return r.overall === 'fail'; }).length,
        eldrsActionCount: rows.filter(function (r) { return r.eldrsFlag === 'fail'; }).length,
        seeGapCount: rows.filter(function (r) { return r.seeFlag === 'fail' || r.seeFlag === 'review'; }).length,
        requiredTidKrad: requiredTidKrad,
        worstRdf: worstRdf
      }
    };
  }

  function buildRadiationCsv(report) {
    var rpt = report || { rows: [], env: {} };
    var headers = [
      'RefDes', 'Part Number', 'RHA Code', 'Technology',
      'Rated TID (krad)', 'Req TID w/ RDF (krad)', 'Actual RDF',
      'ELDRS (TM 1019)', 'LET_th (MeV*cm2/mg)', 'Status', 'Findings'
    ];
    var reqTid = (rpt.env && rpt.env.requiredTidKrad) || '';
    var lines = [headers.map(csvCell).join(',')];
    (rpt.rows || []).forEach(function (r) {
      lines.push([
        r.refDes,
        r.pin,
        r.rhaCode,
        r.technology,
        r.ratedTidKrad == null ? (r.overall === 'passive' ? 'IMMUNE' : '') : r.ratedTidKrad,
        r.overall === 'passive' ? 'N/A' : reqTid,
        r.actualRdf == null ? '—' : (r.actualRdf + 'x'),
        r.eldrsStatus + (r.eldrsFlag === 'fail' ? ' [TM 1019 LDR REQ]' : ''),
        r.letThreshold == null ? (r.overall === 'passive' ? 'IMMUNE' : 'UNKNOWN') : r.letThreshold,
        String(r.overall || 'review').toUpperCase(),
        r.findings || ''
      ].map(csvCell).join(','));
    });
    return lines.join('\n');
  }

  function buildRadiationMarkdown(report) {
    var rpt = report || { rows: [], env: {}, summary: {} };
    var env = rpt.env || {};
    var sm = rpt.summary || {};
    var esc = function (s) { return String(s == null ? '—' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' '); };
    var lines = [
      '# Radiation Hardness (TID / ELDRS / SEE) Margin Tracker Report',
      '',
      '- **Mission TID:** ' + (env.missionTidKrad || 0) + ' krad(Si) · **RDM / RDF:** ' + (env.rdf || 2) + '× → **Required TID:** ' + (env.requiredTidKrad || 0) + ' krad(Si)',
      '- **Heavy-Ion SEE Target:** LET_th >= ' + (env.requiredLetMeV || 37) + ' MeV·cm²/mg · **Proton DD Screen:** ' + (env.protonDdRisk ? 'Active' : 'Standard'),
      '- **Summary:** ' + (sm.passCount || 0) + ' PASS · ' + (sm.reviewCount || 0) + ' REVIEW · ' + (sm.failCount || 0) + ' FAIL · ELDRS Action Items: ' + (sm.eldrsActionCount || 0) + ' · SEE Gaps: ' + (sm.seeGapCount || 0),
      '',
      '| RefDes | PIN | RHA | Tech | TID (Actual RDF) | ELDRS (TM 1019) | LET_th | Verdict | Findings |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- |'
    ];
    (rpt.rows || []).forEach(function (r) {
      var tidCell = r.overall === 'passive' ? 'Immune' : (r.ratedTidKrad != null ? (r.ratedTidKrad + ' krad (' + r.actualRdf + 'x)') : 'Unrated');
      var letCell = r.overall === 'passive' ? 'Immune' : (r.letThreshold != null ? (r.letThreshold + ' MeV') : 'Missing');
      lines.push('| ' + esc(r.refDes) + ' | `' + esc(r.pin) + '` | ' + esc(r.rhaCode) + ' | ' + esc(r.technology) + ' | ' + esc(tidCell) + ' | ' + esc(r.eldrsStatus) + ' | ' + esc(letCell) + ' | **' + String(r.overall).toUpperCase() + '** | ' + esc(r.findings) + ' |');
    });
    return lines.join('\n');
  }

  function buildRadiationPdfBytes(report, PdfReportOverride) {
    var Pdf = resolvePdfReport(PdfReportOverride);
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var rpt = report || { rows: [], env: {}, summary: {} };
    var env = rpt.env || {};
    var sm = rpt.summary || {};
    var dateStr = new Date().toISOString().slice(0, 10);
    var doc = Pdf.createPdfDoc({
      continuationTitle: 'RADIATION HARDNESS (TID / ELDRS / SEE) MARGIN TRACKER',
      continuationSub: (env.requiredTidKrad || 0) + ' krad Req | LET >= ' + (env.requiredLetMeV || 37) + ' | ' + dateStr
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;
    var pdfPlain = Pdf.pdfAsciiPlain;
    var wrapLines = Pdf.wrapLines;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 66, '#0f172a');
    doc.fillRect(0, 66, PAGE_W, 3, sm.failCount > 0 ? '#ef4444' : '#3b82f6');
    doc.drawText('RADIATION HARDNESS ASSURANCE (TID / ELDRS / SEE) REPORT', MARGIN, 24, 12.0, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain('Env: ' + (env.missionTidKrad || 0) + ' krad(Si) x ' + (env.rdf || 2) + 'x RDF = ' + (env.requiredTidKrad || 0) + ' krad(Si)  |  Min LET: ' + (env.requiredLetMeV || 37) + ' MeV*cm2/mg'), MARGIN, 41, 7.8, 'F1', '#cbd5e1', 'left');
    doc.drawText('Generated: ' + dateStr + '  |  ELDRS Actions: ' + (sm.eldrsActionCount || 0) + '  |  SEE Gaps: ' + (sm.seeGapCount || 0) + '  |  FAIL: ' + (sm.failCount || 0), MARGIN, 54, 7.4, 'F1', '#94a3b8', 'left');
    doc.curY = 80;

    doc.sectionHeader('1. Component TID, MIL-STD-883 TM 1019 ELDRS & Heavy-Ion LET Audit');
    (rpt.rows || []).forEach(function (r) {
      var col = r.overall === 'fail' ? '#b91c1c' : (r.overall === 'review' ? '#b45309' : (r.overall === 'passive' ? '#475569' : '#047857'));
      var head = r.refDes + ' | ' + r.pin + ' [' + r.rhaCode + ' · ' + r.technology + '] -> ' + String(r.overall).toUpperCase();
      var sub = r.overall === 'passive'
        ? '  Passive hardware — intrinsically TID / ELDRS / SEE immune.'
        : ('  TID: ' + (r.ratedTidKrad != null ? (r.ratedTidKrad + ' krad (' + r.actualRdf + 'x RDF)') : 'Unrated') +
           '  |  ELDRS: ' + r.eldrsStatus + (r.eldrsFlag === 'fail' ? ' [TM 1019 Cond D Req]' : '') +
           '  |  LET_th: ' + (r.letThreshold != null ? (r.letThreshold + ' MeV*cm2/mg') : 'MISSING') +
           '  --  ' + r.findings);
      var l1 = wrapLines(pdfPlain(head), CONTENT_W - 8, 8.0, 'F2');
      var l2 = wrapLines(pdfPlain(sub), CONTENT_W - 10, 7.2, 'F1');
      doc.ensureSpace((l1.length + l2.length) * 11 + 8);
      l1.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + 8, 8.0, 'F2', col, 'left');
        doc.curY += 10.5;
      });
      l2.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + 7.2, 7.2, 'F1', '#334155', 'left');
        doc.curY += 9.5;
      });
      doc.curY += 3;
    });

    doc.stampFooters('DLA Mil-Spec Finder · MIL-STD-883 / 750 TM 1019 & RHA Margin Tracker');
    return doc.buildBytes();
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function loadRadDraft() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      var raw = window.localStorage.getItem(RAD_DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveRadDraft(draft) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(RAD_DRAFT_KEY, JSON.stringify(draft));
    } catch (e) { /* ignore quota errors */ }
  }

  function clearRadDraft() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(RAD_DRAFT_KEY);
      }
    } catch (e) { /* ignore */ }
  }

  function mountRadiationTracker(container, opts) {
    if (!container || typeof document === 'undefined') return null;
    var cfg = opts || {};
    var pfx = cfg.idPrefix || 'rad';
    if (container.getAttribute('data-rad-mounted') === pfx) return null;
    container.setAttribute('data-rad-mounted', pfx);
    container.replaceChildren();

    var card = el('div', 'rad-tracker-card');

    var head = el('div', 'ipc-library-heading');
    var hLeft = el('div', null);
    hLeft.appendChild(el('p', 'eyebrow results-eyebrow', 'RADIATION HARDNESS ASSURANCE · MIL-STD-883 TM 1019 & SEE'));
    hLeft.appendChild(el('h2', null, 'Radiation Hardness (TID / ELDRS / SEE) Margin Tracker'));
    hLeft.appendChild(el('p', null, 'Compute mission TID x RDF margins from RHA SMD/JANS codes, flag unscreened bipolar/BiCMOS ELDRS parts per MIL-STD-883 TM 1019 Cond. D, and check heavy-ion LET thresholds.'));
    head.appendChild(hLeft);

    var actions = el('div', 'section-export-actions');
    var sampleBtn = el('button', 'saved-link-add', 'Load Sample Rad BOM');
    sampleBtn.id = pfx + 'LoadSampleBtn';
    sampleBtn.type = 'button';

    var activeBtn = el('button', 'export-button', 'Import Active BOM');
    activeBtn.id = pfx + 'ImportActiveBomBtn';
    activeBtn.type = 'button';

    var csvBtn = el('button', 'export-button', 'Export CSV');
    csvBtn.id = pfx + 'ExportCsvBtn';
    csvBtn.type = 'button';

    var mdBtn = el('button', 'export-button', 'Copy Markdown');
    mdBtn.id = pfx + 'CopyMdBtn';
    mdBtn.type = 'button';

    var pdfBtn = el('button', 'saved-link-add', 'Export Rad PDF');
    pdfBtn.id = pfx + 'ExportPdfBtn';
    pdfBtn.type = 'button';

    var resetBtn = el('button', 'export-button', 'Reset Draft');
    resetBtn.id = pfx + 'ResetDraftBtn';
    resetBtn.type = 'button';

    [sampleBtn, activeBtn, csvBtn, mdBtn, pdfBtn, resetBtn].forEach(function (b) { actions.appendChild(b); });
    head.appendChild(actions);
    card.appendChild(head);

    var controls = el('div', 'test-methods-controls');

    function makeField(labelText, controlEl) {
      var lbl = document.createElement('label');
      lbl.appendChild(el('span', null, labelText));
      lbl.appendChild(controlEl);
      return lbl;
    }

    var orbitSel = document.createElement('select');
    orbitSel.id = pfx + 'OrbitSelect';
    Object.keys(ORBIT_PRESETS).forEach(function (k) {
      var o = document.createElement('option');
      o.value = k;
      o.textContent = ORBIT_PRESETS[k].label;
      orbitSel.appendChild(o);
    });
    orbitSel.value = 'leo_sso';

    var tidInp = document.createElement('input');
    tidInp.id = pfx + 'MissionTidInput';
    tidInp.type = 'number';
    tidInp.min = '0.1';
    tidInp.step = 'any';
    tidInp.value = '15';

    var rdfInp = document.createElement('input');
    rdfInp.id = pfx + 'RdfInput';
    rdfInp.type = 'number';
    rdfInp.min = '1';
    rdfInp.step = '0.25';
    rdfInp.value = '2';

    var letInp = document.createElement('input');
    letInp.id = pfx + 'LetInput';
    letInp.type = 'number';
    letInp.min = '1';
    letInp.step = 'any';
    letInp.value = '40';

    var ddChk = document.createElement('input');
    ddChk.id = pfx + 'ProtonDdCheck';
    ddChk.type = 'checkbox';
    ddChk.checked = true;

    controls.appendChild(makeField('Orbit Environment Preset', orbitSel));
    controls.appendChild(makeField('Mission Dose TID (krad(Si))', tidInp));
    controls.appendChild(makeField('Radiation Design Factor (RDF)', rdfInp));
    controls.appendChild(makeField('Min Heavy-Ion LET_th (MeV·cm²/mg)', letInp));
    var ddWrap = el('label', 'capm-check rad-dd-check');
    ddWrap.appendChild(ddChk);
    ddWrap.appendChild(document.createTextNode('Flag Opto/BJT Proton DD'));
    controls.appendChild(ddWrap);
    card.appendChild(controls);

    var ta = el('textarea', 'scanner-textarea');
    ta.id = pfx + 'BomInput';
    ta.rows = 4;
    ta.setAttribute('aria-label', 'Radiation BOM parts list');
    ta.placeholder = 'RefDes,PIN,Technology,RatedTID_krad,ELDRS_Status,LET_th_MeV,Notes';
    card.appendChild(ta);

    var kpis = el('div', 'precap-kpi-strip');
    kpis.id = pfx + 'Kpis';
    card.appendChild(kpis);

    var tblWrap = el('div', 'table-wrap');
    var tbl = el('table', 'scanner-table');
    tbl.setAttribute('aria-label', 'Radiation margin tracker results');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['RefDes', 'Part Number / RHA', 'Technology', 'TID Margin (vs RDF)', 'ELDRS (TM 1019)', 'SEE LET_th', 'Status', 'Radiation Findings'].forEach(function (h) {
      hr.appendChild(el('th', null, h));
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);
    var tbody = document.createElement('tbody');
    tbody.id = pfx + 'TableBody';
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    card.appendChild(tblWrap);

    container.appendChild(card);

    var saved = loadRadDraft();
    if (saved) {
      if (saved.orbit && ORBIT_PRESETS[saved.orbit]) orbitSel.value = saved.orbit;
      if (saved.missionTidKrad != null) tidInp.value = String(saved.missionTidKrad);
      if (saved.rdf != null) rdfInp.value = String(saved.rdf);
      if (saved.requiredLetMeV != null) letInp.value = String(saved.requiredLetMeV);
      if (typeof saved.protonDdRisk === 'boolean') ddChk.checked = saved.protonDdRisk;
      if (typeof saved.text === 'string' && saved.text.trim()) ta.value = saved.text;
      else ta.value = SAMPLE_RADIATION_BOM;
    } else {
      ta.value = SAMPLE_RADIATION_BOM;
    }

    var lastReport = null;
    var suppressSave = false;

    function update() {
      var env = {
        orbit: orbitSel.value,
        missionTidKrad: Number(tidInp.value) || 15,
        rdf: Number(rdfInp.value) || 2,
        requiredLetMeV: Number(letInp.value) || 40,
        protonDdRisk: ddChk.checked
      };
      if (!suppressSave) {
        saveRadDraft({
          orbit: env.orbit,
          missionTidKrad: env.missionTidKrad,
          rdf: env.rdf,
          requiredLetMeV: env.requiredLetMeV,
          protonDdRisk: env.protonDdRisk,
          text: ta.value
        });
      }
      var rpt = evaluateRadiationTracker(env, ta.value);
      lastReport = rpt;
      var sm = rpt.summary;

      kpis.replaceChildren();
      [
        ['Required TID (w/ RDF)', sm.requiredTidKrad + ' krad', ''],
        ['Min Worst RDF', sm.worstRdf != null ? (sm.worstRdf + '×') : '—', sm.worstRdf !== null && sm.worstRdf < env.rdf ? 'is-fail' : 'is-pass'],
        ['ELDRS Action Req', String(sm.eldrsActionCount), sm.eldrsActionCount > 0 ? 'is-fail' : 'is-pass'],
        ['SEE LET Gaps', String(sm.seeGapCount), sm.seeGapCount > 0 ? 'is-marginal' : 'is-pass'],
        ['PASS / REV / FAIL', sm.passCount + ' / ' + sm.reviewCount + ' / ' + sm.failCount, sm.failCount > 0 ? 'is-fail' : 'is-pass']
      ].forEach(function (k) {
        var kc = el('div', 'mlcc-kpi');
        kc.appendChild(el('span', null, k[0]));
        kc.appendChild(el('strong', k[2], k[1]));
        kpis.appendChild(kc);
      });

      tbody.replaceChildren();
      var frag = document.createDocumentFragment();
      rpt.rows.forEach(function (r) {
        var tr = document.createElement('tr');
        var tdRef = el('td', null);
        tdRef.appendChild(el('strong', null, r.refDes));
        tr.appendChild(tdRef);

        var tdPin = el('td', null);
        tdPin.appendChild(el('code', null, r.pin));
        if (r.rhaCode && r.rhaCode !== '-') {
          var rBadge = el('span', 'rad-rha-pill', r.rhaCode);
          tdPin.appendChild(document.createTextNode(' '));
          tdPin.appendChild(rBadge);
        }
        tr.appendChild(tdPin);

        tr.appendChild(el('td', null, r.technology));

        var tidText = r.overall === 'passive'
          ? 'Immune'
          : (r.ratedTidKrad != null ? (r.ratedTidKrad + ' krad (' + r.actualRdf + '×)') : 'Unrated');
        tr.appendChild(el('td', null, tidText));

        var eldrsTd = el('td', null);
        var eldrsSpan = el('span', 'bomval-status-pill is-' + (r.eldrsFlag === 'fail' ? 'error' : 'valid'),
          r.eldrsFlag === 'fail' ? 'FAIL (LDR)' : r.eldrsStatus);
        eldrsTd.appendChild(eldrsSpan);
        tr.appendChild(eldrsTd);

        var letText = r.overall === 'passive'
          ? 'Immune'
          : (r.letThreshold != null ? (r.letThreshold + ' MeV') : 'Missing');
        tr.appendChild(el('td', null, letText));

        var stTd = el('td', null);
        var stCls = r.overall === 'fail' ? 'error' : (r.overall === 'review' ? 'warning' : 'valid');
        stTd.appendChild(el('span', 'bomval-status-pill is-' + stCls, r.overall.toUpperCase()));
        tr.appendChild(stTd);

        tr.appendChild(el('td', null, r.findings));
        frag.appendChild(tr);
      });
      tbody.appendChild(frag);
    }

    orbitSel.addEventListener('change', function () {
      var p = ORBIT_PRESETS[orbitSel.value];
      if (p) {
        tidInp.value = String(p.missionTidKrad);
        rdfInp.value = String(p.rdf);
        letInp.value = String(p.requiredLetMeV);
        ddChk.checked = p.protonDdRisk;
      }
      update();
    });
    [tidInp, rdfInp, letInp].forEach(function (inp) { inp.addEventListener('input', update); });
    ddChk.addEventListener('change', update);
    ta.addEventListener('input', update);

    sampleBtn.addEventListener('click', function () {
      ta.value = SAMPLE_RADIATION_BOM;
      update();
    });
    activeBtn.addEventListener('click', function () {
      var h = root.MilSpecBomHandoff || (typeof window !== 'undefined' ? window.MilSpecBomHandoff : null);
      var rec = h && typeof h.load === 'function' ? h.load() : null;
      if (rec && rec.text) {
        ta.value = rec.text;
        update();
      }
    });
    resetBtn.addEventListener('click', function () {
      suppressSave = true;
      try {
        clearRadDraft();
        orbitSel.value = 'leo_sso';
        tidInp.value = '15';
        rdfInp.value = '2';
        letInp.value = '40';
        ddChk.checked = true;
        ta.value = SAMPLE_RADIATION_BOM;
        update();
      } finally {
        suppressSave = false;
      }
    });
    csvBtn.addEventListener('click', function () {
      if (!lastReport) return;
      var csv = buildRadiationCsv(lastReport);
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'radiation-margin-tracker.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    mdBtn.addEventListener('click', function () {
      if (!lastReport) return;
      var md = buildRadiationMarkdown(lastReport);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md).catch(function () {});
      }
      var orig = mdBtn.textContent;
      mdBtn.textContent = '✓ Copied MD';
      setTimeout(function () { mdBtn.textContent = orig; }, 1400);
    });
    pdfBtn.addEventListener('click', function () {
      if (!lastReport) return;
      var bytes = buildRadiationPdfBytes(lastReport);
      if (!bytes || !bytes.length) return;
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'radiation-margin-tracker.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      var orig = pdfBtn.textContent;
      pdfBtn.textContent = '✓ Exported PDF';
      setTimeout(function () { pdfBtn.textContent = orig; }, 1400);
    });

    update();
    return {
      refresh: update,
      getLastReport: function () { return lastReport; }
    };
  }

  var api = {
    RHA_TID_KRAD: RHA_TID_KRAD,
    ORBIT_PRESETS: ORBIT_PRESETS,
    SAMPLE_RADIATION_BOM: SAMPLE_RADIATION_BOM,
    extractRhaFromPin: extractRhaFromPin,
    parseRadiationBom: parseRadiationBom,
    evaluateRadiationTracker: evaluateRadiationTracker,
    buildRadiationCsv: buildRadiationCsv,
    buildRadiationMarkdown: buildRadiationMarkdown,
    buildRadiationPdfBytes: buildRadiationPdfBytes,
    mountRadiationTracker: mountRadiationTracker
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.RadiationTracker = api;
})(typeof window !== 'undefined' ? window : globalThis);
