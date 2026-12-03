/*
 * DLA MilSpec Finder — Wire-Bonding (TM 2010/2011) & Die-Attach Shear (TM 2019) Calculator
 * Microcircuit & Hybrid DPA / Lot Acceptance (MIL-STD-883 / MIL-PRF-38535 / MIL-PRF-38534).
 * Offline UMD-lite module; all DOM & SVG built safely via createElement / createElementNS.
 */
(function (root) {
  'use strict';

  var WIRE_SPECS = [
    { id: 'au_07', label: '0.7 mil Au (18 µm)', alloy: 'Au', diaMil: 0.7, preSealGf: 2.0, postSealGf: 1.5 },
    { id: 'au_10', label: '1.0 mil Au (25 µm)', alloy: 'Au', diaMil: 1.0, preSealGf: 3.0, postSealGf: 2.5 },
    { id: 'al_10', label: '1.0 mil Al-1%Si (25 µm)', alloy: 'Al-1%Si', diaMil: 1.0, preSealGf: 2.5, postSealGf: 2.0 },
    { id: 'au_125', label: '1.25 mil Au (32 µm)', alloy: 'Au', diaMil: 1.25, preSealGf: 4.0, postSealGf: 3.0 },
    { id: 'al_125', label: '1.25 mil Al-1%Si (32 µm)', alloy: 'Al-1%Si', diaMil: 1.25, preSealGf: 3.5, postSealGf: 2.5 },
    { id: 'au_15', label: '1.5 mil Au (38 µm)', alloy: 'Au', diaMil: 1.5, preSealGf: 5.0, postSealGf: 4.0 },
    { id: 'al_20', label: '2.0 mil Al-1%Si (50 µm)', alloy: 'Al-1%Si', diaMil: 2.0, preSealGf: 7.0, postSealGf: 5.5 }
  ];

  var FAILURE_MODES = [
    { code: '1', label: 'Code 1: Wire Break at Neck (Just Above Ball)', isProcessDefect: false },
    { code: '2', label: 'Code 2: Mid-Span Wire Break (Preferred)', isProcessDefect: false },
    { code: '3', label: 'Code 3: Wedge Heel Break', isProcessDefect: false },
    { code: '4', label: 'Code 4: Ball / Wedge Bond Lift (REJECT Process)', isProcessDefect: true },
    { code: '5', label: 'Code 5: Die Pad Cratering / Metallization Lift (REJECT)', isProcessDefect: true }
  ];

  function getWireSpec(id) {
    for (var i = 0; i < WIRE_SPECS.length; i += 1) {
      if (WIRE_SPECS[i].id === id) return WIRE_SPECS[i];
    }
    return WIRE_SPECS[1];
  }

  function getFailureMode(code) {
    for (var i = 0; i < FAILURE_MODES.length; i += 1) {
      if (FAILURE_MODES[i].code === String(code)) return FAILURE_MODES[i];
    }
    return FAILURE_MODES[1];
  }

  function computeWirebondMetrics(req) {
    var r = req || {};
    var wire = getWireSpec(r.wireId || 'au_10');
    var stage = r.stage === 'preseal' ? 'preseal' : 'postseal';
    var measuredPullGf = Math.max(0, Number(r.measuredPullGf) || 0);
    var failureMode = getFailureMode(r.failureModeCode || '2');
    var minPullGf = stage === 'preseal' ? wire.preSealGf : wire.postSealGf;
    var pullMargin = measuredPullGf / Math.max(0.1, minPullGf);
    var pullPass = measuredPullGf >= minPullGf && !failureMode.isProcessDefect;

    // TM 2019 Die Shear (1.0x limit ~ 1.0 kgf per mm2 up to 4.13 mm2 -> max 2.5 kgf floor for large dies)
    var dieAreaMm2 = Math.max(0.05, Number(r.dieAreaMm2) || 2.0);
    var attachType = r.attachType === 'eutectic' ? 'eutectic' : 'epoxy';
    var measuredShearKgf = Math.max(0, Number(r.measuredShearKgf) || 0);
    var baseMinShearKgf = Math.min(2.5, Math.max(0.4, dieAreaMm2 * (attachType === 'eutectic' ? 1.25 : 0.9)));
    var shearRatio = measuredShearKgf / Math.max(0.1, baseMinShearKgf);
    var shearPass = measuredShearKgf >= baseMinShearKgf;

    var disposition = (pullPass && shearPass) ? 'PASS' : 'REJECT';
    var rationale = '';
    if (failureMode.isProcessDefect) {
      rationale = failureMode.label + ' observed — automatic TM 2011 / TM 2010 bond-interface reject regardless of pull force (' + measuredPullGf + ' gf).';
    } else if (!pullPass) {
      rationale = 'Measured pull force (' + measuredPullGf + ' gf) is below TM 2011 ' + stage + ' limit (' + minPullGf + ' gf for ' + wire.label + ').';
    } else if (!shearPass) {
      rationale = 'Measured die shear (' + measuredShearKgf + ' kgf) is below TM 2019 minimum (' + baseMinShearKgf.toFixed(2) + ' kgf for ' + dieAreaMm2 + ' mm2 ' + attachType + ').';
    } else {
      rationale = 'Passes TM 2011 bond pull (' + measuredPullGf + ' gf >= ' + minPullGf + ' gf, ' + pullMargin.toFixed(2) + 'x) and TM 2019 die shear (' + measuredShearKgf + ' kgf >= ' + baseMinShearKgf.toFixed(2) + ' kgf, ' + shearRatio.toFixed(2) + 'x).';
    }

    return {
      wire: wire,
      stage: stage,
      measuredPullGf: measuredPullGf,
      minPullGf: minPullGf,
      pullMargin: Math.round(pullMargin * 100) / 100,
      failureMode: failureMode,
      pullPass: pullPass,
      dieAreaMm2: dieAreaMm2,
      attachType: attachType,
      measuredShearKgf: measuredShearKgf,
      minShearKgf: Math.round(baseMinShearKgf * 100) / 100,
      shearRatio: Math.round(shearRatio * 100) / 100,
      shearPass: shearPass,
      disposition: disposition,
      rationale: rationale
    };
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, String(attrs[k])); });
    return node;
  }

  function renderBondLoopSvg(res) {
    var W = 400;
    var H = 175;
    var svg = svgEl('svg', { class: 'wb883-loop-svg dpam-step-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Wire Bond Pull Geometry' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: '#0f172a' }));
    // Die & Leadframe post
    svg.appendChild(svgEl('rect', { x: 24, y: 95, width: 130, height: 55, fill: '#1e293b', stroke: '#475569', 'stroke-width': 1 }));
    svg.appendChild(svgEl('rect', { x: 260, y: 120, width: 110, height: 30, fill: '#334155', stroke: '#64748b', 'stroke-width': 1 }));
    // Die pad & ball bond
    svg.appendChild(svgEl('rect', { x: 112, y: 91, width: 28, height: 4, fill: '#94a3b8' }));
    var col = res.pullPass ? '#10b981' : '#ef4444';
    svg.appendChild(svgEl('circle', { cx: 126, cy: 86, r: 6, fill: '#f59e0b' }));
    // Wire loop arch + pull hook
    svg.appendChild(svgEl('polyline', { fill: 'none', stroke: col, 'stroke-width': 2.2, points: '126,82 200,38 308,120' }));
    svg.appendChild(svgEl('line', { x1: 200, y1: 14, x2: 200, y2: 38, stroke: '#38bdf8', 'stroke-width': 2 }));
    svg.appendChild(svgEl('polygon', { points: '195,18 200,10 205,18', fill: '#38bdf8' }));

    var lbl = svgEl('text', { x: 200, y: 165, 'text-anchor': 'middle', fill: col, 'font-size': 9.5, 'font-weight': 700 });
    lbl.textContent = res.wire.label + ' | Pull: ' + res.measuredPullGf + ' gf (Min ' + res.minPullGf + ' gf) | Shear: ' + res.measuredShearKgf + ' kgf';
    svg.appendChild(lbl);
    return svg;
  }

  function mountWirebondCalculator(container) {
    if (!container || typeof document === 'undefined') return;
    container.textContent = '';

    var state = { wireId: 'au_10', stage: 'postseal', measuredPullGf: 6.8, failureModeCode: '2', dieAreaMm2: 2.2, attachType: 'epoxy', measuredShearKgf: 3.4 };
    var card = el('div', 'dpam-calc-card');
    var head = el('div', 'capm-finder-head-bar');
    var hL = el('div', null);
    hL.appendChild(el('h4', null, 'Interactive MIL-STD-883 TM 2011 Bond-Pull & TM 2019 Die-Shear Calculator'));
    hL.appendChild(el('span', null, 'Verify wire-bond pull force limits, failure-mode codes (Codes 1-5), and die-attach shear strength.'));
    head.appendChild(hL);
    card.appendChild(head);

    var ctrlGrid = el('div', 'capm-finder-controls');
    var kpiWrap = el('div', 'precap-kpi-strip');
    var visWrap = el('div', 'dpam-visual-card');
    var ratBox = el('div', 'dpam-rationale-box');

    function render() {
      var res = computeWirebondMetrics(state);
      kpiWrap.textContent = '';
      [
        { lbl: 'TM 2011 Min Pull', val: res.minPullGf + ' gf', cls: '' },
        { lbl: 'Measured Pull', val: res.measuredPullGf + ' gf (' + res.pullMargin + 'x)', cls: res.pullPass ? 'is-pass' : 'is-fail' },
        { lbl: 'TM 2019 Die Shear', val: res.measuredShearKgf + ' / ' + res.minShearKgf + ' kgf', cls: res.shearPass ? 'is-pass' : 'is-fail' },
        { lbl: 'Disposition', val: res.disposition, cls: res.disposition === 'PASS' ? 'is-pass' : 'is-fail' }
      ].forEach(function (k) {
        var b = el('div', 'mlcc-kpi');
        b.appendChild(el('span', null, k.lbl));
        b.appendChild(el('strong', k.cls, k.val));
        kpiWrap.appendChild(b);
      });
      visWrap.textContent = '';
      visWrap.appendChild(renderBondLoopSvg(res));
      ratBox.textContent = '';
      ratBox.className = 'dpam-rationale-box ' + (res.disposition === 'PASS' ? 'is-pass' : 'is-fail');
      ratBox.appendChild(el('strong', null, res.disposition + ': '));
      ratBox.appendChild(document.createTextNode(res.rationale));
    }

    function addSel(id, lbl, opts, key) {
      var l = el('label', 'precap-field');
      l.appendChild(el('span', null, lbl));
      var s = document.createElement('select');
      s.id = id;
      opts.forEach(function (o) {
        var op = document.createElement('option');
        op.value = o.v;
        op.textContent = o.t;
        if (String(state[key]) === String(o.v)) op.selected = true;
        s.appendChild(op);
      });
      s.addEventListener('change', function () { state[key] = s.value; render(); });
      l.appendChild(s);
      ctrlGrid.appendChild(l);
    }

    function addNum(id, lbl, key, step) {
      var l = el('label', 'precap-field');
      l.appendChild(el('span', null, lbl));
      var i = document.createElement('input');
      i.id = id;
      i.type = 'number';
      i.step = String(step || 'any');
      i.value = String(state[key]);
      i.addEventListener('input', function () { state[key] = Number(i.value); render(); });
      l.appendChild(i);
      ctrlGrid.appendChild(l);
    }

    addSel('wbWireSel', 'Wire Alloy & Dia ▾', WIRE_SPECS.map(function (w) { return { v: w.id, t: w.label }; }), 'wireId');
    addSel('wbStageSel', 'Test Stage ▾', [{ v: 'postseal', t: 'Post-Seal / DPA' }, { v: 'preseal', t: 'Pre-Seal (Higher Limit)' }], 'stage');
    addNum('wbPullGf', 'Measured Pull (gf)', 'measuredPullGf', 0.2);
    addSel('wbFailCodeSel', 'Break Mode ▾', FAILURE_MODES.map(function (f) { return { v: f.code, t: f.label }; }), 'failureModeCode');
    addSel('wbAttachSel', 'Die Attach ▾', [{ v: 'epoxy', t: 'Ag-Filled Epoxy' }, { v: 'eutectic', t: 'Au-Si Eutectic' }], 'attachType');
    addNum('wbDieArea', 'Die Area (mm²)', 'dieAreaMm2', 0.2);
    addNum('wbShearKgf', 'Measured Shear (kgf)', 'measuredShearKgf', 0.2);

    card.appendChild(ctrlGrid);
    card.appendChild(kpiWrap);
    card.appendChild(visWrap);
    card.appendChild(ratBox);
    container.appendChild(card);
    render();
  }

  var api = {
    WIRE_SPECS: WIRE_SPECS,
    FAILURE_MODES: FAILURE_MODES,
    computeWirebondMetrics: computeWirebondMetrics,
    mountWirebondCalculator: mountWirebondCalculator
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.WirebondCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
