/*
 * DLA MilSpec Finder — IPC-6012 Class 3 & Space Addendum (3/A)
 * Interactive Microsection, IST & Lot-Sampling Acceptance Workbench.
 * Offline UMD-lite module; all DOM & SVG built safely via createElement / createElementNS.
 */
(function (root) {
  'use strict';

  var IPC6012_SCENARIOS = [
    {
      id: 'space3a_pass',
      label: 'Ex 1: Space 3/A Compliant Lot (PASS)',
      cfg: {
        specTier: 'space3a', pthAvgUm: 31, pthMinUm: 24, intRingUm: 58, extRingUm: 65,
        wickingUm: 32, etchbackUm: 18, voidCount: 0, wrapCuUm: 18, istDeltaRPct: 3.4,
        roseUgCm2: 0.48, hasCrackOrIcd: false, lotBoards: 48, boardsPerPanel: 4
      }
    },
    {
      id: 'void_fails_3a',
      label: 'Ex 2: 1 Minor Void (Class 3 OK → 3/A REJECT)',
      cfg: {
        specTier: 'space3a', pthAvgUm: 28, pthMinUm: 22, intRingUm: 55, extRingUm: 60,
        wickingUm: 35, etchbackUm: 15, voidCount: 1, wrapCuUm: 16, istDeltaRPct: 4.1,
        roseUgCm2: 0.62, hasCrackOrIcd: false, lotBoards: 32, boardsPerPanel: 4
      }
    },
    {
      id: 'thin_knee_17um',
      label: 'Ex 3: Corner Thin Knee 17 µm (REJECT)',
      cfg: {
        specTier: 'space3a', pthAvgUm: 24, pthMinUm: 17, intRingUm: 52, extRingUm: 58,
        wickingUm: 28, etchbackUm: 12, voidCount: 0, wrapCuUm: 15, istDeltaRPct: 5.5,
        roseUgCm2: 0.55, hasCrackOrIcd: false, lotBoards: 24, boardsPerPanel: 4
      }
    },
    {
      id: 'ist_icd_fail',
      label: 'Ex 4: Latent ICD (IST +14.8% ΔR → REJECT)',
      cfg: {
        specTier: 'class3', pthAvgUm: 29, pthMinUm: 23, intRingUm: 35, extRingUm: 55,
        wickingUm: 40, etchbackUm: 10, voidCount: 0, wrapCuUm: 14, istDeltaRPct: 14.8,
        roseUgCm2: 0.70, hasCrackOrIcd: true, lotBoards: 60, boardsPerPanel: 6
      }
    },
    {
      id: 'vippo_wrap_seam',
      label: 'Ex 5: Thin 8 µm Wrap Cu + 18 µm Ring (REJECT)',
      cfg: {
        specTier: 'space3a', pthAvgUm: 27, pthMinUm: 21, intRingUm: 18, extRingUm: 52,
        wickingUm: 42, etchbackUm: 14, voidCount: 0, wrapCuUm: 8, istDeltaRPct: 6.2,
        roseUgCm2: 0.50, hasCrackOrIcd: false, lotBoards: 36, boardsPerPanel: 4
      }
    }
  ];

  function num(v, fallback) {
    var n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function computeIpc6012Metrics(req) {
    var r = req || {};
    var specTier = r.specTier === 'class3' ? 'class3' : 'space3a';
    var is3A = specTier === 'space3a';

    var pthAvgUm = Math.max(0, num(r.pthAvgUm, 30));
    var pthMinUm = Math.max(0, num(r.pthMinUm, 24));
    var intRingUm = Math.max(0, num(r.intRingUm, 55));
    var extRingUm = Math.max(0, num(r.extRingUm, 60));
    var wickingUm = Math.max(0, num(r.wickingUm, 30));
    var etchbackUm = num(r.etchbackUm, 15);
    var voidCount = Math.max(0, Math.round(num(r.voidCount, 0)));
    var wrapCuUm = Math.max(0, num(r.wrapCuUm, 16));
    var istDeltaRPct = Math.max(0, num(r.istDeltaRPct, 3.5));
    var roseUgCm2 = Math.max(0, num(r.roseUgCm2, 0.5));
    var hasCrackOrIcd = Boolean(r.hasCrackOrIcd);
    var lotBoards = Math.max(1, Math.round(num(r.lotBoards, 48)));
    var boardsPerPanel = Math.max(1, Math.round(num(r.boardsPerPanel, 4)));

    var intRingLim = is3A ? 50 : 25;
    var wickingLim = is3A ? 50 : 80;
    var wrapLim = is3A ? 15 : 12;
    var etchMin = is3A ? 5 : -13;
    var etchMax = is3A ? 50 : 80;
    var voidLim = is3A ? 0 : 1;

    var checks = [
      { id: 'pth_avg', label: 'PTH Avg Cu (>=25 um)', val: pthAvgUm + ' um', limit: '>= 25 um', pass: pthAvgUm >= 25 },
      { id: 'pth_min', label: 'PTH Min Cu (>=20 um)', val: pthMinUm + ' um', limit: '>= 20 um', pass: pthMinUm >= 20 },
      { id: 'int_ring', label: 'Internal Annular Ring', val: intRingUm + ' um', limit: '>= ' + intRingLim + ' um', pass: intRingUm >= intRingLim },
      { id: 'ext_ring', label: 'External Annular Ring', val: extRingUm + ' um', limit: '>= 50 um', pass: extRingUm >= 50 },
      { id: 'wicking', label: 'Wicking into Glass', val: wickingUm + ' um', limit: '<= ' + wickingLim + ' um', pass: wickingUm <= wickingLim },
      { id: 'etchback', label: 'Etchback Window', val: etchbackUm + ' um', limit: etchMin + ' to ' + etchMax + ' um', pass: etchbackUm >= etchMin && etchbackUm <= etchMax },
      { id: 'voids', label: 'Plating Voids', val: String(voidCount), limit: is3A ? '0 (Zero)' : '<= 1 minor', pass: voidCount <= voidLim },
      { id: 'wrap_cu', label: 'Wrap Copper (Cap/VIPPO)', val: wrapCuUm + ' um', limit: '>= ' + wrapLim + ' um', pass: wrapCuUm >= wrapLim },
      { id: 'ist_dr', label: 'IST Resistance Shift', val: istDeltaRPct + '%', limit: '<= 10.0%', pass: istDeltaRPct <= 10 },
      { id: 'rose', label: 'ROSE Cleanliness', val: roseUgCm2 + ' ug/cm2', limit: '<= 1.56 ug/cm2', pass: roseUgCm2 <= 1.56 },
      { id: 'cracks', label: 'Barrel/Knee/ICD Cracks', val: hasCrackOrIcd ? 'PRESENT' : 'None', limit: '0 Cracks/ICD', pass: !hasCrackOrIcd }
    ];

    var failedChecks = checks.filter(function (c) { return !c.pass; });
    var disposition = failedChecks.length === 0 ? 'PASS' : 'REJECT';
    var dispositionLabel = disposition === 'PASS'
      ? ('LOT ACCEPT — ' + (is3A ? 'SPACE 3/A' : 'CLASS 3'))
      : ('REJECT — ' + failedChecks.length + ' NONCONFORMANCE' + (failedChecks.length > 1 ? 'S' : ''));

    var panelCount = Math.ceil(lotBoards / boardsPerPanel);
    var c0LotSample = lotBoards <= 15 ? 2 : (lotBoards <= 50 ? 3 : 5);
    var samplingPlan = {
      lotBoards: lotBoards,
      boardsPerPanel: boardsPerPanel,
      panelCount: panelCount,
      couponAB: is3A ? (panelCount * 2 + ' coupons (100% per-panel, 2 opposite corners)') : (c0LotSample + ' panels (C=0 Table 4-1/4-2)'),
      couponD_IST: is3A ? (Math.max(4, panelCount) + ' coupons (6x reflow + 500-1000 cyc)') : '2-4 coupons (if HDI / >=10L)',
      couponS: c0LotSample + ' coupons (J-STD-003 8-hr steam age)',
      roseSamples: Math.min(lotBoards, is3A ? 3 : 2) + ' boards (<=1.56 ug/cm2 + IC for 3/A)',
      sacrificialDpa: is3A ? '1 full sacrificial flight board/lot (Mandatory 3/A)' : 'Optional (Coupons A/B/D govern)',
      electricalTest: lotBoards + ' boards (100% netlist continuity & >=100 MOhm)'
    };

    var rationale = failedChecks.length === 0
      ? ('All 11 ' + (is3A ? 'IPC-6012ES Space Addendum 3/A' : 'IPC-6012 Class 3') + ' microsection, IST, and cleanliness criteria pass. Release ' + lotBoards + ' boards (' + panelCount + ' panels) per C=0 sampling plan.')
      : ('Failed ' + failedChecks.map(function (c) { return c.label + ' (' + c.val + ' vs ' + c.limit + ')'; }).join('; ') + '. Hold/quarantine lot per IPC-6012 ' + (is3A ? 'Space Addendum 3/A' : 'Class 3') + '.');

    return {
      specTier: specTier,
      is3A: is3A,
      pthAvgUm: pthAvgUm,
      pthMinUm: pthMinUm,
      intRingUm: intRingUm,
      extRingUm: extRingUm,
      wickingUm: wickingUm,
      etchbackUm: etchbackUm,
      voidCount: voidCount,
      wrapCuUm: wrapCuUm,
      istDeltaRPct: istDeltaRPct,
      roseUgCm2: roseUgCm2,
      hasCrackOrIcd: hasCrackOrIcd,
      checks: checks,
      failedChecks: failedChecks,
      samplingPlan: samplingPlan,
      disposition: disposition,
      dispositionLabel: dispositionLabel,
      rationale: rationale
    };
  }

  function buildIpc6012Markdown(req, res) {
    var r = res || computeIpc6012Metrics(req);
    var lines = [
      '### IPC-6012 ' + (r.is3A ? 'Space Addendum (3/A)' : 'Class 3') + ' Lot-Acceptance & Microsection Summary',
      '- **Disposition**: **' + r.dispositionLabel + '**',
      '- **Rationale**: ' + r.rationale,
      '- **Sampling Plan (' + r.samplingPlan.lotBoards + ' boards / ' + r.samplingPlan.panelCount + ' panels)**:',
      '  - Coupon A/B Microsection: ' + r.samplingPlan.couponAB,
      '  - Coupon D (IST TM 2.6.26): ' + r.samplingPlan.couponD_IST,
      '  - Sacrificial Board DPA: ' + r.samplingPlan.sacrificialDpa,
      '  - Electrical Test: ' + r.samplingPlan.electricalTest,
      '- **Criteria Audit**:'
    ];
    r.checks.forEach(function (c) {
      lines.push('  - [' + (c.pass ? 'PASS' : 'FAIL') + '] ' + c.label + ': ' + c.val + ' (Limit: ' + c.limit + ')');
    });
    return lines.join('\n');
  }

  function buildIpc6012PdfBytes(req, res, PdfReportOverride) {
    var Pdf = PdfReportOverride || root.PdfReport;
    if (!Pdf && typeof require === 'function') {
      try { Pdf = require('./pdf-report.js'); } catch (e) {}
    }
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var r = res || computeIpc6012Metrics(req);
    var dateStr = new Date().toISOString().slice(0, 10);
    var doc = Pdf.createPdfDoc({
      continuationTitle: 'IPC-6012 LOT ACCEPTANCE REPORT',
      continuationSub: (r.is3A ? 'Space Addendum 3/A' : 'Class 3') + ' | ' + r.dispositionLabel + ' | ' + dateStr
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;
    var pdfPlain = Pdf.pdfAsciiPlain;
    var wrapLines = Pdf.wrapLines;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 66, '#0f172a');
    var barColor = r.disposition === 'PASS' ? '#10b981' : '#ef4444';
    doc.fillRect(0, 66, PAGE_W, 3, barColor);
    doc.drawText('IPC-6012 CLASS 3 / SPACE ADDENDUM (3/A) LOT ACCEPTANCE REPORT', MARGIN, 24, 11.5, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain('Standard: ' + (r.is3A ? 'IPC-6012ES Space Addendum 3/A' : 'IPC-6012E Class 3') + '   |   Generated: ' + dateStr), MARGIN, 40, 7.8, 'F1', '#cbd5e1', 'left');
    doc.drawText(pdfPlain('Disposition: ' + r.dispositionLabel), MARGIN, 54, 7.8, 'F2', '#f8fafc', 'left');
    doc.curY = 80;

    function addLine(txt, font, size, color) {
      var lns = wrapLines(pdfPlain(txt), CONTENT_W - 8, size || 8, font || 'F1');
      doc.ensureSpace(lns.length * (size + 3) + 4);
      lns.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + size, size, font || 'F1', color || '#1e293b', 'left');
        doc.curY += size + 3;
      });
    }

    doc.sectionHeader('1. Lot Disposition & Engineering Rationale');
    addLine('DISPOSITION: ' + r.dispositionLabel, 'F2', 9.2, barColor);
    addLine(r.rationale, 'F1', 7.9, '#1e293b');

    doc.sectionHeader('2. Live PTH Microsection Geometry Summary');
    doc.ensureSpace(105);
    var boxY = doc.curY;
    doc.fillRect(MARGIN, boxY, CONTENT_W, 92, '#0f172a');
    doc.strokeRect(MARGIN, boxY, CONTENT_W, 92, '#334155', 0.8);
    doc.drawText('PTH Cross-Section Profile (' + (r.is3A ? 'Space 3/A' : 'Class 3') + ')', MARGIN + 8, boxY + 12, 7.8, 'F2', '#f8fafc', 'left');
    doc.fillRect(MARGIN + 12, boxY + 24, 120, 56, '#1e293b');
    doc.fillRect(MARGIN + CONTENT_W - 132, boxY + 24, 120, 56, '#1e293b');
    doc.fillRect(MARGIN + 132, boxY + 24, 12, 56, barColor);
    doc.fillRect(MARGIN + CONTENT_W - 144, boxY + 24, 12, 56, barColor);
    doc.drawText(pdfPlain('PTH Avg=' + r.pthAvgUm + 'um / Min=' + r.pthMinUm + 'um | Int Ring=' + r.intRingUm + 'um | Wicking=' + r.wickingUm + 'um'), MARGIN + 152, boxY + 48, 7.6, 'F2', '#e2e8f0', 'left');
    doc.drawText(pdfPlain('Voids=' + r.voidCount + ' | Wrap Cu=' + r.wrapCuUm + 'um | IST dR=' + r.istDeltaRPct + '% | ROSE=' + r.roseUgCm2 + ' ug/cm2'), MARGIN + 152, boxY + 64, 7.4, 'F1', '#cbd5e1', 'left');
    doc.curY = boxY + 102;

    doc.sectionHeader('3. Per-Panel & Per-Lot C=0 Sampling Plan');
    addLine('Lot Size: ' + r.samplingPlan.lotBoards + ' boards across ' + r.samplingPlan.panelCount + ' production panels (' + r.samplingPlan.boardsPerPanel + ' boards/panel)', 'F2', 7.8);
    addLine('- Coupon A/B Microsection: ' + r.samplingPlan.couponAB, 'F1', 7.6);
    addLine('- Coupon D (IST TM 2.6.26): ' + r.samplingPlan.couponD_IST, 'F1', 7.6);
    addLine('- Coupon S (Solderability): ' + r.samplingPlan.couponS, 'F1', 7.6);
    addLine('- Sacrificial Flight Board DPA: ' + r.samplingPlan.sacrificialDpa, 'F1', 7.6);
    addLine('- Electrical Test: ' + r.samplingPlan.electricalTest, 'F1', 7.6);

    doc.sectionHeader('4. Complete Criteria Pass / Fail Audit');
    r.checks.forEach(function (c) {
      addLine('[' + (c.pass ? 'PASS' : 'FAIL') + '] ' + c.label + ': Measured ' + c.val + ' (Limit: ' + c.limit + ')', c.pass ? 'F1' : 'F2', 7.6, c.pass ? '#1e293b' : '#b91c1c');
    });

    doc.stampFooters('IPC-6012 Class 3 / Space Addendum (3/A) Lot Acceptance Report');
    return doc.buildBytes();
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
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, String(attrs[k])); });
    }
    return node;
  }

  function renderLivePthSvg(res) {
    var W = 420;
    var H = 190;
    var svg = svgEl('svg', { class: 'ipc6012-pth-svg dpam-step-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Live PTH Microsection Cross-Section' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: '#0f172a' }));

    // Dielectric laminate left & right of PTH barrel
    svg.appendChild(svgEl('rect', { x: 16, y: 36, width: 140, height: 118, fill: '#1e293b', stroke: '#475569', 'stroke-width': 1 }));
    svg.appendChild(svgEl('rect', { x: 264, y: 36, width: 140, height: 118, fill: '#1e293b', stroke: '#475569', 'stroke-width': 1 }));

    // Inner-layer copper foils (L2 & L3)
    var ringPx = Math.min(48, Math.max(8, res.intRingUm * 0.65));
    [72, 114].forEach(function (fy) {
      svg.appendChild(svgEl('rect', { x: 156 - ringPx, y: fy, width: ringPx, height: 6, fill: '#f59e0b' }));
      svg.appendChild(svgEl('rect', { x: 264, y: fy, width: ringPx, height: 6, fill: '#f59e0b' }));
    });

    // PTH Copper barrel walls (thickness scaled to pthMinUm)
    var wallPx = Math.min(18, Math.max(4, res.pthMinUm * 0.45));
    var cuColor = res.disposition === 'PASS' ? '#10b981' : '#ef4444';
    svg.appendChild(svgEl('rect', { x: 132, y: 28, width: 32, height: 8, fill: cuColor }));
    svg.appendChild(svgEl('rect', { x: 256, y: 28, width: 32, height: 8, fill: cuColor }));
    svg.appendChild(svgEl('rect', { x: 156, y: 28, width: wallPx, height: 134, fill: cuColor }));
    svg.appendChild(svgEl('rect', { x: 264 - wallPx, y: 28, width: wallPx, height: 134, fill: cuColor }));

    // Wicking spike if > 50 um
    if (res.wickingUm > 20) {
      var wickPx = Math.min(34, res.wickingUm * 0.35);
      svg.appendChild(svgEl('polygon', {
        points: '156,92 ' + (156 - wickPx) + ',95 156,98',
        fill: res.wickingUm > (res.is3A ? 50 : 80) ? '#ef4444' : '#f59e0b'
      }));
    }

    // Plating void marker
    if (res.voidCount > 0) {
      svg.appendChild(svgEl('circle', { cx: 156 + wallPx / 2, cy: 96, r: 4.5, fill: '#0f172a', stroke: '#ef4444', 'stroke-width': 1.5 }));
    }

    // ICD / Crack marker
    if (res.hasCrackOrIcd) {
      svg.appendChild(svgEl('line', { x1: 150, y1: 72, x2: 162, y2: 78, stroke: '#ef4444', 'stroke-width': 2.5 }));
    }

    var t1 = svgEl('text', { x: 210, y: 20, 'text-anchor': 'middle', fill: '#e2e8f0', 'font-size': 10, 'font-weight': 700 });
    t1.textContent = (res.is3A ? 'Space 3/A' : 'Class 3') + ' PTH: Avg ' + res.pthAvgUm + ' um / Min ' + res.pthMinUm + ' um';
    svg.appendChild(t1);

    var t2 = svgEl('text', { x: 210, y: 178, 'text-anchor': 'middle', fill: cuColor, 'font-size': 9.5, 'font-weight': 700 });
    t2.textContent = 'Int Ring: ' + res.intRingUm + ' um | Voids: ' + res.voidCount + ' | Wrap: ' + res.wrapCuUm + ' um | IST: ' + res.istDeltaRPct + '%';
    svg.appendChild(t2);

    return svg;
  }

  function mountIpc6012Calculator(container) {
    if (!container || typeof document === 'undefined') return;
    container.textContent = '';

    var state = Object.assign({}, IPC6012_SCENARIOS[0].cfg);
    var card = el('div', 'dpam-calc-card');
    var head = el('div', 'capm-finder-head-bar');
    var hL = el('div', null);
    hL.appendChild(el('h4', null, 'Interactive IPC-6012 Class 3 & Space Addendum (3/A) Lot-Acceptance Workbench'));
    hL.appendChild(el('span', null, 'Enter Coupon A/B microsection measurements, IST % dR, and lot/panel counts to check Class 3 vs. Space 3/A compliance and C=0 sampling requirements.'));
    head.appendChild(hL);

    var btnRow = el('div', 'section-export-actions');
    var pdfBtn = el('button', 'saved-link-add', 'Export Lot Report (PDF)');
    pdfBtn.id = 'ipc6012ExportPdfBtn';
    pdfBtn.type = 'button';
    var copyBtn = el('button', 'export-button', 'Copy Lot Summary (MD)');
    copyBtn.id = 'ipc6012CopyMdBtn';
    copyBtn.type = 'button';
    btnRow.appendChild(pdfBtn);
    btnRow.appendChild(copyBtn);
    head.appendChild(btnRow);
    card.appendChild(head);

    var scenBar = el('div', 'capm-pdn-presets');
    var ctrlGrid = el('div', 'capm-finder-controls');
    var kpiWrap = el('div', 'precap-kpi-strip');
    var visWrap = el('div', 'dpam-visual-card');
    var ratBox = el('div', 'dpam-rationale-box');
    var tblWrap = el('div', 'table-wrap');

    function render() {
      var res = computeIpc6012Metrics(state);
      kpiWrap.textContent = '';
      var dispCls = res.disposition === 'PASS' ? 'is-pass' : 'is-fail';
      [
        { lbl: 'PTH Cu (Avg/Min)', val: res.pthAvgUm + ' / ' + res.pthMinUm + ' um', cls: (res.pthAvgUm >= 25 && res.pthMinUm >= 20) ? 'is-pass' : 'is-fail' },
        { lbl: 'Int Annular Ring', val: res.intRingUm + ' um', cls: res.intRingUm >= (res.is3A ? 50 : 25) ? 'is-pass' : 'is-fail' },
        { lbl: 'Coupon A/B Plan', val: res.samplingPlan.couponAB.split('(')[0].trim(), cls: '' },
        { lbl: 'Lot Disposition', val: res.dispositionLabel, cls: dispCls }
      ].forEach(function (k) {
        var box = el('div', 'mlcc-kpi');
        box.appendChild(el('span', null, k.lbl));
        box.appendChild(el('strong', k.cls, k.val));
        kpiWrap.appendChild(box);
      });

      visWrap.textContent = '';
      visWrap.appendChild(el('div', 'dpam-visual-title', 'Live PTH Microsection & Lot-Sampling Preview'));
      visWrap.appendChild(renderLivePthSvg(res));

      ratBox.textContent = '';
      ratBox.className = 'dpam-rationale-box ' + dispCls;
      ratBox.appendChild(el('strong', null, res.dispositionLabel + ': '));
      ratBox.appendChild(document.createTextNode(res.rationale + ' | Sacrificial DPA: ' + res.samplingPlan.sacrificialDpa));

      tblWrap.textContent = '';
      var tbl = el('table', 'cheat-sheet-table');
      var thead = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Criterion', 'Measured', 'Governing Limit', 'Status'].forEach(function (h) { hr.appendChild(el('th', null, h)); });
      thead.appendChild(hr);
      tbl.appendChild(thead);
      var tbody = document.createElement('tbody');
      res.checks.forEach(function (c) {
        var tr = document.createElement('tr');
        tr.appendChild(el('td', null, c.label));
        tr.appendChild(el('td', null, c.val));
        tr.appendChild(el('td', null, c.limit));
        var tdSt = el('td', null);
        tdSt.appendChild(el('span', 'tutorial-delta-badge ' + (c.pass ? 'is-process' : 'is-blocker'), c.pass ? 'PASS' : 'FAIL'));
        tr.appendChild(tdSt);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
    }

    function buildControls() {
      ctrlGrid.textContent = '';
      var tierLbl = el('label', 'precap-field');
      tierLbl.appendChild(el('span', null, 'Qualification Tier ▾'));
      var tierSel = document.createElement('select');
      tierSel.id = 'ipc6012TierSel';
      [['space3a', 'Space Addendum (IPC-6012ES 3/A)'], ['class3', 'IPC-6012 Class 3 Baseline']].forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt[0];
        o.textContent = opt[1];
        if (state.specTier === opt[0]) o.selected = true;
        tierSel.appendChild(o);
      });
      tierSel.addEventListener('change', function () { state.specTier = tierSel.value; render(); });
      tierLbl.appendChild(tierSel);
      ctrlGrid.appendChild(tierLbl);

      function addNum(id, lbl, key, step) {
        var l = el('label', 'precap-field');
        l.appendChild(el('span', null, lbl));
        var inp = document.createElement('input');
        inp.id = id;
        inp.type = 'number';
        inp.step = String(step || 'any');
        inp.value = String(state[key]);
        inp.addEventListener('input', function () { state[key] = Number(inp.value); render(); });
        l.appendChild(inp);
        ctrlGrid.appendChild(l);
      }

      addNum('ipc6012PthAvg', 'PTH Avg Cu (µm)', 'pthAvgUm', 1);
      addNum('ipc6012PthMin', 'PTH Min Cu (µm)', 'pthMinUm', 1);
      addNum('ipc6012IntRing', 'Internal Ring (µm)', 'intRingUm', 1);
      addNum('ipc6012Wicking', 'Wicking (µm)', 'wickingUm', 1);
      addNum('ipc6012Voids', 'Plating Voids (#)', 'voidCount', 1);
      addNum('ipc6012Wrap', 'Wrap Cu (µm)', 'wrapCuUm', 1);
      addNum('ipc6012Ist', 'IST ΔR (%)', 'istDeltaRPct', 0.5);
      addNum('ipc6012LotBoards', 'Lot Qty (Boards)', 'lotBoards', 1);
      addNum('ipc6012PerPanel', 'Boards / Panel', 'boardsPerPanel', 1);

      var chkLbl = el('label', 'capm-check');
      var chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = Boolean(state.hasCrackOrIcd);
      chk.addEventListener('change', function () { state.hasCrackOrIcd = chk.checked; render(); });
      chkLbl.appendChild(chk);
      chkLbl.appendChild(document.createTextNode('Barrel/Knee Crack or ICD Observed'));
      ctrlGrid.appendChild(chkLbl);
    }

    IPC6012_SCENARIOS.forEach(function (sc, idx) {
      var b = el('button', 'export-button' + (idx === 0 ? ' is-active' : ''), sc.label);
      b.type = 'button';
      b.addEventListener('click', function () {
        Object.assign(state, sc.cfg);
        scenBar.querySelectorAll('button').forEach(function (x) { x.classList.toggle('is-active', x === b); });
        buildControls();
        render();
      });
      scenBar.appendChild(b);
    });

    pdfBtn.addEventListener('click', function () {
      var bytes = buildIpc6012PdfBytes(state);
      if (bytes && bytes.length) {
        var blob = new Blob([bytes], { type: 'application/pdf' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'ipc6012-lot-acceptance.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }
    });

    copyBtn.addEventListener('click', function () {
      var md = buildIpc6012Markdown(state);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md).catch(function () {});
      }
    });

    card.appendChild(scenBar);
    card.appendChild(ctrlGrid);
    card.appendChild(kpiWrap);
    card.appendChild(visWrap);
    card.appendChild(ratBox);
    card.appendChild(tblWrap);
    container.appendChild(card);

    buildControls();
    render();
  }

  var api = {
    IPC6012_SCENARIOS: IPC6012_SCENARIOS,
    computeIpc6012Metrics: computeIpc6012Metrics,
    buildIpc6012Markdown: buildIpc6012Markdown,
    buildIpc6012PdfBytes: buildIpc6012PdfBytes,
    mountIpc6012Calculator: mountIpc6012Calculator
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.Ipc6012Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
