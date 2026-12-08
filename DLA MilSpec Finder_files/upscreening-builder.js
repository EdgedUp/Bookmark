/*
 * DLA MilSpec Finder — Upscreening & Qualification Delta Flow Builder
 * Generates sequential MIL-STD-883/750/202/1580 delta flows, sample sizes, and SCD/SOW appendices.
 * Zero innerHTML / outerHTML / insertAdjacentHTML; constructs all UI safely via DOM APIs.
 */
(function (root) {
  'use strict';

  var UPSCREEN_DRAFT_KEY = 'dla_upscreening_draft_v1';

  var BASELINES = [
    { id: 'cots', label: 'Commercial COTS / PEM (Catalog Non-Screened)' },
    { id: 'aecq', label: 'Automotive Grade (AEC-Q100 / Q101 / Q200)' },
    { id: 'qmlq', label: 'Military Grade (QML-Q / JANTXV / ER Level M–S)' }
  ];

  var TARGETS = [
    { id: 'nasa_l1', label: 'NASA EEE-INST-002 Level 1 (Critical Spaceflight)' },
    { id: 'nasa_l2', label: 'NASA EEE-INST-002 Level 2 (Standard Flight)' },
    { id: 'class_sv', label: 'DoD Space Grade (Class S / QML-V / JANS / Level T)' }
  ];

  var SPEC_META = {
    prf38535: { guideKey: 'guide38535', label: 'MIL-PRF-38535 (QML Microcircuits)', commodityClass: 'microcircuit', testStd: 'MIL-STD-883', defaultPkg: 'hermetic', qmlqCol: 'q', spaceCol: 'v', l2Col: 'q' },
    prf38534: { guideKey: 'guide38534', label: 'MIL-PRF-38534 (Hybrid Microcircuits)', commodityClass: 'hybrid', testStd: 'MIL-STD-883', defaultPkg: 'hermetic', qmlqCol: 'h', spaceCol: 'k', l2Col: 'h' },
    prf19500: { guideKey: 'guide19500', label: 'MIL-PRF-19500 (Discrete Semiconductors)', commodityClass: 'discrete', testStd: 'MIL-STD-750', defaultPkg: 'hermetic', qmlqCol: 'jantxv', spaceCol: 'jans', l2Col: 'jantxv' },
    prf32535: { guideKey: 'guide32535', label: 'MIL-PRF-32535 (BME MLCCs)', commodityClass: 'passive_mlcc', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'm', spaceCol: 't', l2Col: 't' },
    prf123: { guideKey: 'guide123', label: 'MIL-PRF-123 / 55681 (PME MLCCs)', commodityClass: 'passive_mlcc', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'cdr', spaceCol: 't123', l2Col: 'a123' },
    prf49470: { guideKey: 'guide49470', label: 'MIL-PRF-49470 (SMPS MLCCs)', commodityClass: 'passive_mlcc', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'b', spaceCol: 't', l2Col: 'b' },
    prf55342: { guideKey: 'guide55342', label: 'MIL-PRF-55342 (Chip Resistors)', commodityClass: 'passive_res', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'er', spaceCol: 't', l2Col: 'er' },
    prf83401: { guideKey: 'guide83401', label: 'MIL-PRF-83401 (Resistor Networks)', commodityClass: 'passive_res', testStd: 'MIL-STD-202', defaultPkg: 'hermetic', qmlqCol: 'er', spaceCol: 'space', l2Col: 'er' },
    prf55365: { guideKey: 'guide55365', label: 'MIL-PRF-55365 (CWR Solid Tantalum)', commodityClass: 'passive_tant', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'weibull', spaceCol: 't', l2Col: 'weibull' },
    prf32700: { guideKey: 'guide32700', label: 'MIL-PRF-32700 (Polymer Tantalum)', commodityClass: 'passive_tant', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'm', spaceCol: 't', l2Col: 't' },
    prf39006: { guideKey: 'guide39006', label: 'MIL-PRF-39006 (Wet Slug Tantalum)', commodityClass: 'passive_tant', testStd: 'MIL-STD-202', defaultPkg: 'hermetic', qmlqCol: 'clr81', spaceCol: 'clr90', l2Col: 'clr81' },
    prf55310: { guideKey: 'guide55310', label: 'MIL-PRF-55310 (Crystal Oscillators)', commodityClass: 'oscillator', testStd: 'MIL-STD-883', defaultPkg: 'hermetic', qmlqCol: 'b', spaceCol: 's', l2Col: 'b' },
    dtl38999: { guideKey: 'guide38999', label: 'MIL-DTL-38999 (Circular Connectors)', commodityClass: 'connector', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'f', spaceCol: 'space', l2Col: 'f' },
    dtl83513: { guideKey: 'guide83513', label: 'MIL-DTL-83513 (Micro-D Connectors)', commodityClass: 'connector', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'mil', spaceCol: 'space', l2Col: 'space' },
    prf27: { guideKey: 'guide27', label: 'MIL-PRF-27 (Transformers & Inductors)', commodityClass: 'magnetics', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'ct', spaceCol: 'space', l2Col: 'ct' },
    std981: { guideKey: 'guide981', label: 'MIL-STD-981 (Space Magnetics)', commodityClass: 'magnetics', testStd: 'MIL-STD-202', defaultPkg: 'non_cavity', qmlqCol: 'b', spaceCol: 's', l2Col: 'b' },
    prf39016: { guideKey: 'guide39016', label: 'MIL-PRF-39016 / 83536 (Relays)', commodityClass: 'relay', testStd: 'MIL-STD-202', defaultPkg: 'hermetic', qmlqCol: 'er', spaceCol: 'space', l2Col: 'er' }
  };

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

  function computeDpaSampleSize(lotSize, commodityClass, target) {
    var lot = Math.max(1, Number(lotSize) || 50);
    var isL1 = target === 'nasa_l1' || target === 'class_sv';
    if (/^passive_/.test(commodityClass)) {
      if (commodityClass === 'passive_res') return isL1 ? Math.min(5, Math.max(2, Math.ceil(lot * 0.02))) : 2;
      return isL1 ? Math.min(10, Math.max(5, Math.ceil(lot * 0.03))) : 3;
    }
    if (commodityClass === 'connector') return isL1 ? 2 : 1;
    if (commodityClass === 'magnetics' || commodityClass === 'relay') return isL1 ? 2 : 1;
    return isL1 ? Math.min(5, Math.max(3, Math.ceil(lot * 0.02))) : Math.min(3, Math.max(2, Math.ceil(lot * 0.01)));
  }

  function computeRgaSampleSize(packageType, commodityClass, target) {
    if (packageType === 'pem') {
      return {
        qty: 0,
        method: 'J-STD-020 / TM 2030 CSAM + SAE AS6171 Acid Decap',
        label: 'N/A (PEM — Run 100% CSAM + 3-pc Decap/Bond Pull)'
      };
    }
    if (/^passive_|connector|magnetics/.test(commodityClass) && commodityClass !== 'passive_tant') {
      return { qty: 0, method: 'ASTM E595 Outgassing / X-Ray', label: 'N/A (Non-cavity package)' };
    }
    if (commodityClass === 'microcircuit' || commodityClass === 'hybrid' || commodityClass === 'discrete' || commodityClass === 'oscillator' || commodityClass === 'relay') {
      var qty = (target === 'nasa_l1' || target === 'class_sv') ? 3 : 2;
      return {
        qty: qty,
        method: (commodityClass === 'discrete' ? 'MIL-STD-750 TM 1018' : 'MIL-STD-883 TM 1018') + ' Internal Water Vapor',
        label: qty + '(0) pcs (<=5,000 ppmv H2O limit; must run BEFORE delid)'
      };
    }
    return { qty: 0, method: 'Seal / Radiographic Screening', label: 'Not applicable' };
  }

  function buildUpscreeningPlan(specId, guideData, overlayData, opts) {
    var o = opts || {};
    var meta = SPEC_META[specId] || SPEC_META.prf38535;
    var baseline = o.baseline || 'cots';
    var target = o.target || 'nasa_l1';
    var pkgType = o.packageType || meta.defaultPkg || 'hermetic';
    var lotSize = Math.max(1, Number(o.lotSize) || 50);
    var includeRlat = Boolean(o.includeRlat);
    var partNumber = String(o.partNumber || '').trim() || (meta.label.split(' ')[0] + ' Candidate Part');
    var programName = String(o.programName || '').trim() || 'Flight Avionics EEE Parts Program';

    var gData = guideData || {};
    var cols = gData.pedigreeColumns || [];
    var targetColKey = target === 'nasa_l2' ? meta.l2Col : meta.spaceCol;
    if (!cols.some(function (c) { return c.key === targetColKey; }) && cols.length) {
      targetColKey = cols[cols.length - 1].key;
    }
    var qmlqColKey = meta.qmlqCol;
    if (!cols.some(function (c) { return c.key === qmlqColKey; }) && cols.length) {
      qmlqColKey = cols[0].key;
    }

    var baselineObj = BASELINES.find(function (b) { return b.id === baseline; }) || BASELINES[0];
    var targetObj = TARGETS.find(function (t) { return t.id === target; }) || TARGETS[0];

    var phases = {
      incoming: [],
      screening100: [],
      destructiveQci: []
    };

    // Phase 1: Counterfeit & Receiving Inspection Gates
    if (baseline === 'cots' || baseline === 'aecq') {
      phases.incoming.push({
        seq: 'I-1',
        phase: 'Incoming / Counterfeit',
        action: 'ADD',
        step: 'External Visual & Suspect-Counterfeit Inspection',
        method: 'SAE AS6171 / AS5553 + AS6081',
        sampleSize: '100% + Lot Sample Decap (3 pcs)',
        requirement: 'Optical mark-permanency, acetone/solvent resistance, XRF finish screen (prohibit pure Sn >97%), and COTS die-marking verification.'
      });
      if (pkgType === 'pem') {
        phases.incoming.push({
          seq: 'I-2',
          phase: 'PEM Integrity (J-STD-020)',
          action: 'ADD',
          step: 'C-SAM Acoustic Delamination Pre-Screen & MSL Bakeout',
          method: 'J-STD-020 / MIL-STD-883 TM 2030',
          sampleSize: '100% of Flight Lot',
          requirement: 'Verify zero die-surface/lead-frame delamination before thermal stresses; enforce dry-pack and 125 °C/40 °C bake controls.'
        });
      }
    } else {
      phases.incoming.push({
        seq: 'I-1',
        phase: 'Lot Pedigree Audit',
        action: 'BASELINE',
        step: 'DLA QML/QPL CoC & Date-Code Traceability Verification',
        method: meta.label.split(' ')[0] + ' Traceability',
        sampleSize: '100% Lot Paperwork',
        requirement: 'Confirm single-lot wafer/batch homogeneity, CoC, Group A/B/C/D attributes, and SnPb/Ni/Au finish compliance.'
      });
    }

    // Phase 2: Sequential 100% Screening Matrix Deltas
    var matrix = Array.isArray(gData.matrix) ? gData.matrix : [];
    var destructivePreCount = baseline === 'cots' || baseline === 'aecq' ? 3 : 0;

    matrix.forEach(function (row) {
      var tgtCell = row[targetColKey] || { status: 'none', label: '—' };
      if (tgtCell.status === 'none') return;
      var baseCell = baseline === 'qmlq'
        ? (row[qmlqColKey] || { status: 'none', label: '—' })
        : { status: 'none', label: 'Not run in ' + baseline.toUpperCase() };

      var stepTxt = String(row.step || '');
      var methodTxt = String(row.method || meta.testStd);
      var detailTxt = String(row.detail || '');

      // Adapt PIND/Seal for PEM packages
      if (pkgType === 'pem' && /PIND|Fine.*Gross|Hermetic/i.test(stepTxt)) {
        if (/PIND/i.test(stepTxt)) {
          stepTxt = 'C-SAM Acoustic Microscopy (PEM PIND Equivalent)';
          methodTxt = 'J-STD-035 / MIL-STD-883 TM 2030';
          detailTxt = 'PEM non-cavity adaptation: replace cavity PIND with C-SAM delamination & void scan.';
        } else {
          stepTxt = 'C-SAM Package Moisture/Leadframe Seal Integrity';
          methodTxt = 'IPC/JEDEC J-STD-020 / TM 2030';
          detailTxt = 'Non-hermetic plastic package — replace He leak with C-SAM + HAST/bias-humidity couponing.';
        }
      }

      var action = 'ADD';
      if (baseline === 'qmlq' && baseCell.status === tgtCell.status && baseCell.label === tgtCell.label) {
        action = 'BASELINE';
      } else if (baseline === 'qmlq' && baseCell.status !== 'none') {
        action = 'UPGRADE';
      }

      phases.screening100.push({
        seq: 'S-' + row.seq,
        phase: '100% Screening',
        action: action,
        step: stepTxt,
        method: methodTxt,
        sampleSize: tgtCell.label,
        requirement: detailTxt + (baseline === 'qmlq' ? (' [Baseline ' + qmlqColKey.toUpperCase() + ': ' + baseCell.label + ']') : '')
      });
    });

    // Phase 3: Destructive Sample Gates (DPA + RGA + QCI Groups B-E + RLAT)
    var dpaQty = computeDpaSampleSize(lotSize, meta.commodityClass, target);
    var rgaInfo = computeRgaSampleSize(pkgType, meta.commodityClass, target);

    phases.destructiveQci.push({
      seq: 'Q-DPA',
      phase: 'Mandatory DPA Gate',
      action: (baseline === 'qmlq' && target === 'nasa_l2') ? 'UPGRADE' : 'ADD',
      step: 'Destructive Physical Analysis (DPA) Cross-Section & Wire/Die Integrity',
      method: 'MIL-STD-1580',
      sampleSize: dpaQty + ' pcs / lot',
      requirement: 'Perform external, X-ray, RGA (first if cavity), delid, SEM metallization step coverage (TM 2018), wire pull (TM 2011), die shear (TM 2019), or ceramic/Ta cross-sectioning prior to flight release.'
    });

    if (rgaInfo.qty > 0 || pkgType === 'pem') {
      phases.destructiveQci.push({
        seq: 'Q-RGA',
        phase: 'Atmospheric / Package Gate',
        action: 'ADD',
        step: pkgType === 'pem' ? 'PEM Acid Decap + Bond Integrity Check' : 'Residual Gas Analysis (RGA) Internal Moisture',
        method: rgaInfo.method,
        sampleSize: rgaInfo.qty > 0 ? (rgaInfo.qty + '(0) pcs') : '3 pcs (in DPA)',
        requirement: rgaInfo.label + '. Must be completed prior to destructive delid inside DPA.'
      });
    }

    var qciMatrix = Array.isArray(gData.qciMatrix) ? gData.qciMatrix : [];
    var extraQciSamples = 0;
    qciMatrix.forEach(function (qRow, qIdx) {
      var tgtQ = qRow[targetColKey] || { status: 'none', label: '—' };
      if (tgtQ.status === 'none') return;
      var baseQ = baseline === 'qmlq' ? (qRow[qmlqColKey] || { status: 'none', label: '—' }) : { status: 'none', label: 'None' };
      var action = (baseline === 'qmlq' && baseQ.status === tgtQ.status && baseQ.label === tgtQ.label) ? 'BASELINE' : (baseline === 'qmlq' && baseQ.status !== 'none' ? 'UPGRADE' : 'ADD');
      var sampleStr = tgtQ.label;
      if (/HTOL|Life|Endurance/i.test(qRow.step || '') && action !== 'BASELINE' && (target === 'nasa_l1' || target === 'class_sv')) {
        extraQciSamples += 22;
        sampleStr = '22(0) pcs / 1,000 hr (or QCI LTPD)';
      } else if (/Shock|Vib|Temp Cycle|Thermal Shock|Moisture|HAST/i.test(qRow.step || '') && action !== 'BASELINE' && baseline !== 'qmlq') {
        extraQciSamples += 10;
        sampleStr = '10–15 pcs lot sample';
      }
      phases.destructiveQci.push({
        seq: 'Q-' + (qIdx + 1),
        phase: qRow.group || 'QCI',
        action: action,
        step: qRow.step,
        method: qRow.method,
        sampleSize: sampleStr,
        requirement: qRow.detail
      });
    });

    if (includeRlat) {
      extraQciSamples += 11;
      phases.destructiveQci.push({
        seq: 'Q-RLAT',
        phase: 'Radiation RLAT / ELDRS',
        action: 'ADD',
        step: 'Radiation Lot Acceptance Testing (TID + TM 1019 Cond. D LDR ELDRS)',
        method: meta.commodityClass === 'discrete' ? 'MIL-STD-750 TM 1019' : 'MIL-STD-883 TM 1019',
        sampleSize: '11(0) pcs (5 HDR + 5 LDR + 1 ctrl)',
        requirement: 'Mandatory wafer-lot radiation verification for active silicon; verify bipolar linear ICs at <=10 mrad(Si)/s low dose rate.'
      });
    }

    var allSteps = phases.incoming.concat(phases.screening100, phases.destructiveQci);
    var deltaCount = allSteps.filter(function (s) { return s.action !== 'BASELINE'; }).length;
    var totalDestructiveSamples = destructivePreCount + dpaQty + rgaInfo.qty + extraQciSamples;
    var recommendedOrderQty = lotSize + totalDestructiveSamples;

    var ov = overlayData || {};
    var eeeOverlayNote = target === 'nasa_l2' ? (ov.level2 || '') : (ov.level1 || '');

    return {
      specId: specId,
      specLabel: meta.label,
      commodityClass: meta.commodityClass,
      testStd: meta.testStd,
      baseline: baseline,
      baselineLabel: baselineObj.label,
      target: target,
      targetLabel: targetObj.label,
      packageType: pkgType,
      lotSize: lotSize,
      includeRlat: includeRlat,
      partNumber: partNumber,
      programName: programName,
      eeeOverlayNote: eeeOverlayNote,
      phases: phases,
      allSteps: allSteps,
      deltaCount: deltaCount,
      dpaSamples: dpaQty,
      rgaSamples: rgaInfo.qty,
      qciSamples: destructivePreCount + extraQciSamples,
      totalDestructiveSamples: totalDestructiveSamples,
      recommendedOrderQty: recommendedOrderQty
    };
  }

  function exportUpscreeningScdMarkdown(plan) {
    var p = plan || {};
    var esc = function (s) { return String(s == null ? '—' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' '); };
    var lines = [
      '# SOURCE CONTROL DRAWING / SOW APPENDIX — EEE PARTS UPSCREENING & QCI',
      '',
      '- **Program / CCA:** ' + (p.programName || 'Flight Avionics Program'),
      '- **Candidate Part / Drawing:** `' + (p.partNumber || 'TBD') + '`',
      '- **Governing Specification:** ' + (p.specLabel || p.specId),
      '- **Upgrade Path:** ' + (p.baselineLabel || p.baseline) + ' → **' + (p.targetLabel || p.target) + '**',
      '- **Package / Construction:** ' + (p.packageType === 'pem' ? 'Non-Hermetic Plastic (PEM / J-STD-020 / TM 2030 CSAM)' : (p.packageType === 'hermetic' ? 'Hermetic Cavity' : 'Solid / Non-Cavity')) + ' · **Flight Lot Qty:** ' + (p.lotSize || 0),
      '- **Total Order Quantity (Incl. Destructive DPA/RGA/QCI Samples):** **' + (p.recommendedOrderQty || 0) + ' pcs** (' + (p.totalDestructiveSamples || 0) + ' destructive sample pcs: ' + (p.dpaSamples || 0) + ' DPA + ' + (p.rgaSamples || 0) + ' RGA + ' + (p.qciSamples || 0) + ' QCI/RLAT)',
      ''
    ];
    if (p.eeeOverlayNote) {
      lines.push('> **NASA EEE-INST-002 Guidance:** ' + p.eeeOverlayNote, '');
    }
    lines.push(
      '## Clause 1.0–3.0 — Sequential Screening, Counterfeit Avoidance & Destructive Sample Matrix',
      '',
      '| Seq | Phase | Action | Inspection / Test Gate | Governing Method | Sample / Lot Scope | Pass / Engineering Requirements |',
      '| --- | --- | --- | --- | --- | --- | --- |'
    );
    (p.allSteps || []).forEach(function (st) {
      lines.push('| ' + esc(st.seq) + ' | ' + esc(st.phase) + ' | **' + esc(st.action) + '** | ' + esc(st.step) + ' | ' + esc(st.method) + ' | ' + esc(st.sampleSize) + ' | ' + esc(st.requirement) + ' |');
    });
    lines.push(
      '',
      '## Clause 4.0 — Materials & Workmanship Prohibitions',
      '- Pure tin (>=97 wt% Sn) terminations/platings are prohibited; hot solder dipped or plated SnPb (>=3% Pb) or Ni/Au required per GEIA-STD-0005-2.',
      '- Cadmium, zinc, mercury, and uncapped silicone outgassing materials exceeding ASTM E595 (TML <= 1.0%, CVCM <= 0.10%) are prohibited.',
      '- Deliver complete lot data package: travelers, attributes, burn-in delta/PDA records, X-ray films, RGA report, and MIL-STD-1580 DPA report prior to Parts Control Board release.'
    );
    return lines.join('\n');
  }

  function exportUpscreeningCsv(plan) {
    var p = plan || { allSteps: [] };
    var headers = ['Seq', 'Phase', 'Action', 'Test / Gate', 'Governing Method', 'Sample Size', 'Engineering Requirement'];
    var lines = [headers.map(csvCell).join(',')];
    (p.allSteps || []).forEach(function (st) {
      lines.push([st.seq, st.phase, st.action, st.step, st.method, st.sampleSize, st.requirement].map(csvCell).join(','));
    });
    return lines.join('\n');
  }

  function buildUpscreeningPdfBytes(plan, PdfReportOverride) {
    var Pdf = resolvePdfReport(PdfReportOverride);
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var p = plan || {};
    var dateStr = new Date().toISOString().slice(0, 10);
    var doc = Pdf.createPdfDoc({
      continuationTitle: 'UPSCREENING & QUALIFICATION DELTA FLOW (SCD APPENDIX)',
      continuationSub: (p.specId || '') + ' | ' + dateStr
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;
    var pdfPlain = Pdf.pdfAsciiPlain;
    var wrapLines = Pdf.wrapLines;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 70, '#0f172a');
    doc.fillRect(0, 70, PAGE_W, 3, '#06b6d4');
    doc.drawText('UPSCREENING & QUALIFICATION DELTA PLAN (SCD / SOW APPENDIX)', MARGIN, 23, 11.5, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain((p.programName || 'Flight Avionics Program') + '  |  Part: ' + (p.partNumber || 'TBD') + '  |  Spec: ' + (p.specLabel || p.specId)), MARGIN, 39, 7.8, 'F1', '#cbd5e1', 'left');
    doc.drawText(pdfPlain('Path: ' + (p.baselineLabel || '') + ' -> ' + (p.targetLabel || '')), MARGIN, 52, 7.5, 'F1', '#38bdf8', 'left');
    doc.drawText('Procurement Lot: ' + (p.lotSize || 0) + ' flight + ' + (p.totalDestructiveSamples || 0) + ' destructive = ' + (p.recommendedOrderQty || 0) + ' total pcs  |  Delta Gates: ' + (p.deltaCount || 0), MARGIN, 64, 7.2, 'F1', '#94a3b8', 'left');
    doc.curY = 84;

    if (p.eeeOverlayNote) {
      doc.sectionHeader('1. EEE-INST-002 Assurance Overlay');
      wrapLines(pdfPlain(p.eeeOverlayNote), CONTENT_W - 8, 7.8, 'F1').forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + 8, 7.8, 'F1', '#1e293b', 'left');
        doc.curY += 10.5;
      });
      doc.curY += 6;
    }

    doc.sectionHeader('2. Sequential Upscreening, DPA, RGA & QCI Delta Sequence');
    (p.allSteps || []).forEach(function (st) {
      var col = st.action === 'ADD' ? '#b45309' : (st.action === 'UPGRADE' ? '#1d4ed8' : '#047857');
      var hdr = st.seq + ' [' + st.action + '] ' + st.step + '  (' + st.method + ')  --  Scope: ' + st.sampleSize;
      var l1 = wrapLines(pdfPlain(hdr), CONTENT_W - 8, 7.8, 'F2');
      var l2 = wrapLines(pdfPlain('  ' + st.requirement), CONTENT_W - 10, 7.1, 'F1');
      doc.ensureSpace((l1.length + l2.length) * 10.5 + 7);
      l1.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + 8, 7.8, 'F2', col, 'left');
        doc.curY += 10.2;
      });
      l2.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + 7.1, 7.1, 'F1', '#334155', 'left');
        doc.curY += 9.2;
      });
      doc.curY += 2.5;
    });

    doc.stampFooters('DLA Mil-Spec Finder · Upscreening & Qualification Delta Flow Builder');
    return doc.buildBytes();
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function loadUpscreenDraft() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      var raw = window.localStorage.getItem(UPSCREEN_DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveUpscreenDraft(draft) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(UPSCREEN_DRAFT_KEY, JSON.stringify(draft));
    } catch (e) { /* ignore */ }
  }

  function clearUpscreenDraft() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(UPSCREEN_DRAFT_KEY);
      }
    } catch (e) { /* ignore */ }
  }

  var mountedInstance = null;

  function mountUpscreeningBuilder(container, deps) {
    if (!container || typeof document === 'undefined') return null;
    if (container.getAttribute('data-upscreen-mounted') === '1' && mountedInstance) {
      return mountedInstance;
    }
    container.setAttribute('data-upscreen-mounted', '1');
    container.replaceChildren();

    var d = deps || {};
    var cheatSheets = d.cheatSheets || (root.MilSpecFinderData && root.MilSpecFinderData.ENGINEERING_CHEAT_SHEETS) || {};
    var overlayMap = d.eeeOverlay || (root.MilSpecFinderData && root.MilSpecFinderData.EEE_INST_002_OVERLAY) || {};

    var card = el('div', 'upscreening-builder-card');
    var head = el('div', 'ipc-library-heading');
    var hLeft = el('div', null);
    hLeft.appendChild(el('p', 'eyebrow results-eyebrow', 'UPSCREENING & QUALIFICATION DELTA PLANNER · SCD / SOW GENERATOR'));
    hLeft.appendChild(el('h3', null, 'Upscreening & Qualification Delta Flow Builder'));
    hLeft.appendChild(el('p', null, 'Select baseline pedigree → flight target across any of the 17 MIL-PRF specifications to generate the exact 883/750/202 screening delta sequence, DPA/RGA sample quantities, procurement order size, and exportable SCD/SOW appendix.'));
    head.appendChild(hLeft);

    var actions = el('div', 'section-export-actions');
    var copyScdBtn = el('button', 'saved-link-add', 'Copy SCD / SOW (MD)');
    copyScdBtn.id = 'upscreenCopyScdBtn';
    copyScdBtn.type = 'button';

    var downloadScdBtn = el('button', 'export-button', 'Download SCD (.md)');
    downloadScdBtn.id = 'upscreenDownloadScdBtn';
    downloadScdBtn.type = 'button';

    var csvBtn = el('button', 'export-button', 'Export CSV');
    csvBtn.id = 'upscreenExportCsvBtn';
    csvBtn.type = 'button';

    var pdfBtn = el('button', 'saved-link-add', 'Export Delta PDF');
    pdfBtn.id = 'upscreenExportPdfBtn';
    pdfBtn.type = 'button';

    var resetBtn = el('button', 'export-button', 'Reset Draft');
    resetBtn.id = 'upscreenResetDraftBtn';
    resetBtn.type = 'button';

    [copyScdBtn, downloadScdBtn, csvBtn, pdfBtn, resetBtn].forEach(function (b) { actions.appendChild(b); });
    head.appendChild(actions);
    card.appendChild(head);

    var controls = el('div', 'test-methods-controls');
    function makeField(labelText, ctrl) {
      var l = document.createElement('label');
      l.appendChild(el('span', null, labelText));
      l.appendChild(ctrl);
      return l;
    }

    var specSel = document.createElement('select');
    specSel.id = 'upscreenSpecSelect';
    Object.keys(SPEC_META).forEach(function (k) {
      var o = document.createElement('option');
      o.value = k;
      o.textContent = SPEC_META[k].label;
      specSel.appendChild(o);
    });

    var baseSel = document.createElement('select');
    baseSel.id = 'upscreenBaselineSelect';
    BASELINES.forEach(function (b) {
      var o = document.createElement('option');
      o.value = b.id;
      o.textContent = b.label;
      baseSel.appendChild(o);
    });

    var tgtSel = document.createElement('select');
    tgtSel.id = 'upscreenTargetSelect';
    TARGETS.forEach(function (t) {
      var o = document.createElement('option');
      o.value = t.id;
      o.textContent = t.label;
      tgtSel.appendChild(o);
    });

    var pkgSel = document.createElement('select');
    pkgSel.id = 'upscreenPkgSelect';
    [
      { id: 'hermetic', label: 'Hermetic Cavity (PIND / Fine+Gross Seal / RGA)' },
      { id: 'pem', label: 'Non-Hermetic PEM (C-SAM / J-STD-020 / Decap)' },
      { id: 'non_cavity', label: 'Solid / Passives / Magnetics (X-Ray / CSAM / Cross-Section)' }
    ].forEach(function (p) {
      var o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.label;
      pkgSel.appendChild(o);
    });

    var lotInp = document.createElement('input');
    lotInp.id = 'upscreenLotQtyInput';
    lotInp.type = 'number';
    lotInp.min = '1';
    lotInp.step = '1';
    lotInp.value = '50';

    var pnInp = document.createElement('input');
    pnInp.id = 'upscreenPartInput';
    pnInp.type = 'text';
    pnInp.placeholder = 'e.g. LM139 / C1206X7R / M32535...';

    var rlatChk = document.createElement('input');
    rlatChk.id = 'upscreenRlatToggle';
    rlatChk.type = 'checkbox';

    controls.appendChild(makeField('Commodity Specification', specSel));
    controls.appendChild(makeField('Baseline Starting Pedigree', baseSel));
    controls.appendChild(makeField('Target Flight Pedigree', tgtSel));
    controls.appendChild(makeField('Package Construction', pkgSel));
    controls.appendChild(makeField('Flight Lot Qty (pcs)', lotInp));
    controls.appendChild(makeField('Candidate Part Number / Drawing', pnInp));
    var rlatWrap = el('label', 'capm-check rad-dd-check');
    rlatWrap.appendChild(rlatChk);
    rlatWrap.appendChild(document.createTextNode('Add Radiation RLAT (TM 1019)'));
    controls.appendChild(rlatWrap);
    card.appendChild(controls);

    var kpis = el('div', 'precap-kpi-strip');
    kpis.id = 'upscreenKpis';
    card.appendChild(kpis);

    var tblWrap = el('div', 'table-wrap');
    var tbl = el('table', 'scanner-table');
    tbl.setAttribute('aria-label', 'Upscreening and qualification delta flow steps');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['Seq', 'Phase', 'Action', 'Test / Gate', 'Governing Method', 'Sample Scope', 'SCD / Engineering Requirements'].forEach(function (h) {
      hr.appendChild(el('th', null, h));
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);
    var tbody = document.createElement('tbody');
    tbody.id = 'upscreenTableBody';
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    card.appendChild(tblWrap);
    container.appendChild(card);

    var saved = loadUpscreenDraft();
    specSel.value = (saved && SPEC_META[saved.specId]) ? saved.specId : (d.initialSpecId && SPEC_META[d.initialSpecId] ? d.initialSpecId : 'prf32535');
    if (saved) {
      if (saved.baseline) baseSel.value = saved.baseline;
      if (saved.target) tgtSel.value = saved.target;
      if (saved.packageType) pkgSel.value = saved.packageType;
      if (saved.lotSize) lotInp.value = String(saved.lotSize);
      if (saved.partNumber) pnInp.value = saved.partNumber;
      rlatChk.checked = Boolean(saved.includeRlat);
    } else {
      pkgSel.value = SPEC_META[specSel.value].defaultPkg || 'non_cavity';
    }

    var lastPlan = null;
    var suppressSave = false;

    function update() {
      var specId = specSel.value;
      var meta = SPEC_META[specId] || SPEC_META.prf32535;
      var gData = cheatSheets[meta.guideKey] || {};
      var ovData = overlayMap[specId] || {};
      var opts = {
        baseline: baseSel.value,
        target: tgtSel.value,
        packageType: pkgSel.value,
        lotSize: Number(lotInp.value) || 50,
        includeRlat: rlatChk.checked,
        partNumber: pnInp.value
      };
      if (!suppressSave) {
        saveUpscreenDraft({
          specId: specId,
          baseline: opts.baseline,
          target: opts.target,
          packageType: opts.packageType,
          lotSize: opts.lotSize,
          includeRlat: opts.includeRlat,
          partNumber: opts.partNumber
        });
      }

      lastPlan = buildUpscreeningPlan(specId, gData, ovData, opts);
      kpis.replaceChildren();
      [
        ['Delta Gates Added', String(lastPlan.deltaCount), 'is-marginal'],
        ['DPA Samples (1580)', lastPlan.dpaSamples + ' pcs', ''],
        ['RGA / Cavity Gate', lastPlan.rgaSamples > 0 ? (lastPlan.rgaSamples + '(0) pcs') : (lastPlan.packageType === 'pem' ? 'CSAM + Decap' : 'N/A'), ''],
        ['Total Order Qty', lastPlan.recommendedOrderQty + ' pcs (' + lastPlan.totalDestructiveSamples + ' destr.)', 'is-pass']
      ].forEach(function (k) {
        var kc = el('div', 'mlcc-kpi');
        kc.appendChild(el('span', null, k[0]));
        kc.appendChild(el('strong', k[2], k[1]));
        kpis.appendChild(kc);
      });

      tbody.replaceChildren();
      var frag = document.createDocumentFragment();
      lastPlan.allSteps.forEach(function (st) {
        var tr = document.createElement('tr');
        tr.appendChild(el('td', null, st.seq));
        tr.appendChild(el('td', null, st.phase));
        var actTd = el('td', null);
        var actCls = st.action === 'ADD' ? 'warning' : (st.action === 'UPGRADE' ? 'marginal' : 'valid');
        actTd.appendChild(el('span', 'bomval-status-pill is-' + actCls, st.action));
        tr.appendChild(actTd);
        var stepTd = el('td', null);
        stepTd.appendChild(el('strong', null, st.step));
        tr.appendChild(stepTd);
        tr.appendChild(el('td', null, st.method));
        tr.appendChild(el('td', null, st.sampleSize));
        tr.appendChild(el('td', null, st.requirement));
        frag.appendChild(tr);
      });
      tbody.appendChild(frag);
    }

    specSel.addEventListener('change', function () {
      var meta = SPEC_META[specSel.value];
      if (meta && meta.defaultPkg && pkgSel.value !== 'pem') {
        pkgSel.value = meta.defaultPkg;
      }
      update();
    });
    [baseSel, tgtSel, pkgSel, rlatChk].forEach(function (c) { c.addEventListener('change', update); });
    [lotInp, pnInp].forEach(function (c) { c.addEventListener('input', update); });

    copyScdBtn.addEventListener('click', function () {
      if (!lastPlan) return;
      var md = exportUpscreeningScdMarkdown(lastPlan);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md).catch(function () {});
      }
      var orig = copyScdBtn.textContent;
      copyScdBtn.textContent = '✓ Copied SCD MD';
      setTimeout(function () { copyScdBtn.textContent = orig; }, 1400);
    });
    downloadScdBtn.addEventListener('click', function () {
      if (!lastPlan) return;
      var md = exportUpscreeningScdMarkdown(lastPlan);
      var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = lastPlan.specId + '-upscreening-scd.md';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    csvBtn.addEventListener('click', function () {
      if (!lastPlan) return;
      var csv = exportUpscreeningCsv(lastPlan);
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = lastPlan.specId + '-upscreening-delta.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    pdfBtn.addEventListener('click', function () {
      if (!lastPlan) return;
      var bytes = buildUpscreeningPdfBytes(lastPlan);
      if (!bytes || !bytes.length) return;
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = lastPlan.specId + '-upscreening-delta.pdf';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      var orig = pdfBtn.textContent;
      pdfBtn.textContent = '✓ Exported PDF';
      setTimeout(function () { pdfBtn.textContent = orig; }, 1400);
    });
    resetBtn.addEventListener('click', function () {
      suppressSave = true;
      try {
        clearUpscreenDraft();
        baseSel.value = 'cots';
        tgtSel.value = 'nasa_l1';
        pkgSel.value = (SPEC_META[specSel.value] && SPEC_META[specSel.value].defaultPkg) || 'hermetic';
        lotInp.value = '50';
        pnInp.value = '';
        rlatChk.checked = false;
        update();
      } finally {
        suppressSave = false;
      }
    });

    update();

    mountedInstance = {
      syncSpec: function (nextSpecId) {
        if (SPEC_META[nextSpecId] && specSel.value !== nextSpecId) {
          specSel.value = nextSpecId;
          if (pkgSel.value !== 'pem') {
            pkgSel.value = SPEC_META[nextSpecId].defaultPkg || 'non_cavity';
          }
          update();
        }
      },
      getLastPlan: function () { return lastPlan; },
      refresh: update
    };
    return mountedInstance;
  }

  function syncActiveSpec(specId) {
    if (mountedInstance && typeof mountedInstance.syncSpec === 'function') {
      mountedInstance.syncSpec(specId);
    }
  }

  var api = {
    BASELINES: BASELINES,
    TARGETS: TARGETS,
    SPEC_META: SPEC_META,
    computeDpaSampleSize: computeDpaSampleSize,
    computeRgaSampleSize: computeRgaSampleSize,
    buildUpscreeningPlan: buildUpscreeningPlan,
    exportUpscreeningScdMarkdown: exportUpscreeningScdMarkdown,
    exportUpscreeningCsv: exportUpscreeningCsv,
    buildUpscreeningPdfBytes: buildUpscreeningPdfBytes,
    mountUpscreeningBuilder: mountUpscreeningBuilder,
    syncActiveSpec: syncActiveSpec
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.UpscreeningBuilder = api;
})(typeof window !== 'undefined' ? window : globalThis);
