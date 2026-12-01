/*
 * PDN Decoupling Solution Analyzer & Multi-Rail CCA UI Controller
 * Modular offline UMD-lite view controller extracted from cap-datasheet.js.
 */
(function (root) {
  'use strict';

  var PDN_BOARD_STORAGE_KEY = 'dla_pdn_board_rails_v1';

  function formatPdnFreqLabel(hz) {
    var f = Number(hz) || 0;
    if (f >= 1e9) return +(f / 1e9).toFixed(2) + ' GHz';
    if (f >= 1e6) return +(f / 1e6).toFixed(f >= 10e6 ? 1 : 2) + ' MHz';
    if (f >= 1e3) return +(f / 1e3).toFixed(f >= 10e3 ? 1 : 2) + ' kHz';
    return Math.round(f) + ' Hz';
  }

  function createPdnUiController(deps) {
    var d = deps || {};
    var uiState = d.uiState;
    var el = d.el;
    var svgEl = d.svgEl;
    var formatPf = d.formatPf;
    var formatOhms = d.formatOhms;
    var CAP_VENDORS = d.CAP_VENDORS || {};
    var CAP_SPECS = d.CAP_SPECS || {};
    var SPEC_ORDER = d.SPEC_ORDER || ['32535', '123', '55681', 'S311P829', '55365', '32700'];
    var CapDecoupling = d.CapDecoupling || {};
    var normalizeAllowedSpecs = CapDecoupling.normalizeAllowedSpecs || function (raw, allowTa) {
      var out = {};
      SPEC_ORDER.forEach(function (id) {
        out[id] = raw && typeof raw === 'object' ? raw[id] !== false : true;
      });
      if (allowTa === false) { out['55365'] = false; out['32700'] = false; }
      return out;
    };
    var PDN_RAIL_PRESETS = d.PDN_RAIL_PRESETS || [];
    var SAMPLE_CCA_RAILS = d.SAMPLE_CCA_RAILS || [];
    var PDN_FACTORS = d.PDN_FACTORS || [];
    var PDN_WEIGHT_PRESETS = d.PDN_WEIGHT_PRESETS || [];
    var estimateMountingEslNh = d.estimateMountingEslNh;
    var computeBankImpedanceAtFreq = d.computeBankImpedanceAtFreq;
    var computeComplexNetworkImpedance = d.computeComplexNetworkImpedance;
    var synthesizeDecouplingSolutions = d.synthesizeDecouplingSolutions;
    var computePdnSensitivitySweep = d.computePdnSensitivitySweep;
    var computeMonteCarloPdnYield = d.computeMonteCarloPdnYield || CapDecoupling.computeMonteCarloPdnYield;
    var evaluateCustomBom = d.evaluateCustomBom;
    var formatPdnBomText = d.formatPdnBomText;
    var exportPdnSpiceSubckt = d.exportPdnSpiceSubckt;
    var exportPdnTouchstoneS1p = d.exportPdnTouchstoneS1p;
    var buildPdnTradePdfBytes = d.buildPdnTradePdfBytes;
    var consolidateMultiRailPdn = d.consolidateMultiRailPdn;
    var buildPdnRemediations = d.buildPdnRemediations;
    var exportMultiRailBoardCsv = d.exportMultiRailBoardCsv;
    var serializePdnWorkspaceJson = d.serializePdnWorkspaceJson || CapDecoupling.serializePdnWorkspaceJson;
    var parsePdnWorkspaceJson = d.parsePdnWorkspaceJson || CapDecoupling.parsePdnWorkspaceJson;
    var encodePdnHashParams = d.encodePdnHashParams || CapDecoupling.encodePdnHashParams;
    var decodePdnHashParams = d.decodePdnHashParams || CapDecoupling.decodePdnHashParams;
    var downloadAsset = d.downloadAsset;
    var applyBomTextAndRun = d.applyBomTextAndRun || function () {};
    var setCapmSubtab = d.setCapmSubtab || function () {};
    var renderBuilderSection = d.renderBuilderSection || function () {};
    var renderMatrixTable = d.renderMatrixTable || function () {};

    function updatePdnStackupReadout() {
      var est = estimateMountingEslNh(uiState.pdn.stackup);
      var ro = document.getElementById('capmPdnCalcEslReadout');
      if (ro) ro.textContent = 'Estimated: ' + est.mountEslNh + ' nH (Via ' + est.viaNh + ' + Stub ' + est.stubNh + ' nH)';
      return est;
    }

    function syncPdnInputsFromState() {
      var p = uiState.pdn;
      var map = [
        ['capmPdnRailV', p.railV],
        ['capmPdnRipplePct', p.ripplePct],
        ['capmPdnCurrentA', p.deltaIA],
        ['capmPdnFminKhz', p.fMinKhz],
        ['capmPdnFmaxMhz', p.fMaxMhz],
        ['capmPdnMountEsl', p.mountEslNh],
        ['capmPdnTier', p.tier],
        ['capmPdnPlaneMil', p.stackup.planeDistMil],
        ['capmPdnViaStyle', p.stackup.viaStyle],
        ['capmPdnStubMm', p.stackup.stubMm],
        ['capmPdnViaPitchMm', p.stackup.viaPitchMm],
        ['capmPdnVrmR0', p.pathOpts.vrmR0Mohm],
        ['capmPdnVrmL', p.pathOpts.vrmLoutNh],
        ['capmPdnPlaneC', p.pathOpts.planeCapNf],
        ['capmPdnDieC', p.pathOpts.dieCapNf],
        ['capmPdnPkgL', p.pathOpts.pkgEslNh],
        ['capmPdnStepRiseNs', p.stepRiseNs],
        ['capmPdnFswKhz', p.fSwKhz],
        ['capmPdnRippleA', p.iRippleArms],
        ['capmPdnAmbC', p.ambientC],
        ['capmPdnSourceLoopOhm', p.sourceLoopOhm]
      ];
      map.forEach(function (pair) {
        var node = document.getElementById(pair[0]);
        if (node && String(node.value) !== String(pair[1])) {
          node.value = String(pair[1]);
        }
      });
      var taChk = document.getElementById('capmPdnAllowTa');
      if (taChk) taChk.checked = Boolean(p.allowTantalum);
      var msChk = document.getElementById('capmPdnMulti');
      if (msChk) msChk.checked = Boolean(p.multiSourceOnly);
      var wcaChk = document.getElementById('capmPdnShowWca');
      if (wcaChk) wcaChk.checked = Boolean(p.showWca);
      var mcChk = document.getElementById('capmPdnShowMc');
      if (mcChk) mcChk.checked = p.showMc !== false;
      var fpChk = document.getElementById('capmPdnFullPath');
      if (fpChk) fpChk.checked = Boolean(p.includeFullPath);
      renderPdnSpecBar();
      updatePdnStackupReadout();
    }

    function buildEffectivePdnRequest() {
      var p = uiState.pdn;
      return {
        railV: p.railV,
        ripplePct: p.ripplePct,
        deltaIA: p.deltaIA,
        fMinKhz: p.fMinKhz,
        fMaxMhz: p.fMaxMhz,
        mountEslNh: p.mountEslNh,
        tier: p.tier,
        allowedSpecs: normalizeAllowedSpecs(p.allowedSpecs, p.allowTantalum),
        allowTantalum: p.allowTantalum,
        multiSourceOnly: p.multiSourceOnly,
        weights: p.weights,
        stepRiseNs: p.stepRiseNs,
        fSwKhz: p.fSwKhz,
        iRippleArms: p.iRippleArms,
        ambientC: p.ambientC,
        sourceLoopOhm: p.sourceLoopOhm,
        pathOpts: Object.assign({}, p.pathOpts, {
          includeVrm: Boolean(p.includeFullPath),
          includePlanePkg: Boolean(p.includeFullPath)
        })
      };
    }

    function resetPdnWhatIfTweaks() {
      uiState.pdn.bomOverrides = {};
      uiState.pdn.bulkOverridePin = '';
    }

    function applyPdnPreset(presetId) {
      var pr = PDN_RAIL_PRESETS.filter(function (x) { return x.id === presetId; })[0];
      if (!pr) return;
      uiState.pdn.activePreset = pr.id;
      uiState.pdn.railV = pr.railV;
      uiState.pdn.ripplePct = pr.ripplePct;
      uiState.pdn.deltaIA = pr.deltaIA;
      uiState.pdn.fMinKhz = pr.fMinKhz;
      uiState.pdn.fMaxMhz = pr.fMaxMhz;
      uiState.pdn.mountEslNh = pr.mountEslNh;
      uiState.pdn.tier = pr.tier;
      uiState.pdn.iRippleArms = +(pr.deltaIA * 0.35).toFixed(2);
      uiState.pdn.selectedStrategyId = '';
      resetPdnWhatIfTweaks();
      syncPdnInputsFromState();
      renderPdnPresetBar();
      renderPdnResultsOnly();
    }

    function renderPdnPresetBar() {
      var bar = document.getElementById('capmPdnPresetBar');
      if (!bar) return;
      bar.textContent = '';
      bar.appendChild(el('span', 'capm-toolbar-lbl', 'Rail Presets:'));
      PDN_RAIL_PRESETS.forEach(function (pr) {
        var act = uiState.pdn.activePreset === pr.id;
        var btn = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), pr.label);
        btn.type = 'button';
        btn.setAttribute('data-pdn-preset', pr.id);
        btn.setAttribute('aria-pressed', act ? 'true' : 'false');
        btn.addEventListener('click', function () { applyPdnPreset(pr.id); });
        bar.appendChild(btn);
      });
    }

    function renderPdnSpecBar() {
      var bar = document.getElementById('capmPdnSpecBar');
      if (!bar) return;
      bar.textContent = '';
      bar.appendChild(el('span', 'capm-toolbar-lbl', 'Allowed Families:'));
      var effSpecs = normalizeAllowedSpecs(uiState.pdn.allowedSpecs, uiState.pdn.allowTantalum);
      uiState.pdn.allowedSpecs = effSpecs;
      var activeCount = 0;
      SPEC_ORDER.forEach(function (specId) {
        var sp = CAP_SPECS[specId] || { name: 'MIL-PRF-' + specId, shortLabel: specId, badgeClass: 'capm-spec-' + specId };
        var on = effSpecs[specId] !== false;
        if (on) activeCount += 1;
        var btn = el('button', 'capm-family-pill ' + (sp.badgeClass || ('capm-spec-' + specId)) + (on ? ' is-active' : ' is-excluded'), (on ? '✓ ' : '✕ ') + (sp.shortLabel || specId));
        btn.type = 'button';
        btn.setAttribute('data-capm-pdn-spec', specId);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.title = (on ? 'Click to exclude ' : 'Click to include ') + (sp.name || specId) + ' from PDN synthesis & trade study';
        btn.addEventListener('click', function () {
          uiState.pdn.allowedSpecs[specId] = !on;
          var anyTa = Boolean(uiState.pdn.allowedSpecs['55365'] || uiState.pdn.allowedSpecs['32700']);
          uiState.pdn.allowTantalum = anyTa;
          var taChk = document.getElementById('capmPdnAllowTa');
          if (taChk) taChk.checked = anyTa;
          resetPdnWhatIfTweaks();
          renderPdnSpecBar();
          renderPdnResultsOnly();
          renderPdnMultiRailSection();
        });
        bar.appendChild(btn);
      });
      bar.appendChild(el('span', 'capm-family-count', activeCount + ' / ' + SPEC_ORDER.length + ' active'));
      if (activeCount < SPEC_ORDER.length) {
        var resetBtn = el('button', 'export-button', 'Enable All');
        resetBtn.type = 'button';
        resetBtn.setAttribute('data-capm-pdn-spec-reset', '1');
        resetBtn.addEventListener('click', function () {
          uiState.pdn.allowedSpecs = normalizeAllowedSpecs(null, true);
          uiState.pdn.allowTantalum = true;
          var taChk = document.getElementById('capmPdnAllowTa');
          if (taChk) taChk.checked = true;
          resetPdnWhatIfTweaks();
          renderPdnSpecBar();
          renderPdnResultsOnly();
          renderPdnMultiRailSection();
        });
        bar.appendChild(resetBtn);
      }
    }

    function syncPdnTradeControls(ctrlRoot) {
      if (!ctrlRoot) return;
      var nw = CapDecoupling.normalizePdnWeights(uiState.pdn.weights);
      PDN_WEIGHT_PRESETS.forEach(function (pr) {
        var btn = ctrlRoot.querySelector('[data-pdn-wpreset="' + pr.id + '"]');
        if (btn) {
          var act = uiState.pdn.weightPreset === pr.id;
          btn.classList.toggle('is-active', act);
          btn.setAttribute('aria-pressed', act ? 'true' : 'false');
        }
      });
      PDN_FACTORS.forEach(function (f) {
        var rng = ctrlRoot.querySelector('[data-pdn-weight="' + f.id + '"]');
        if (rng && String(rng.value) !== String(uiState.pdn.weights[f.id])) {
          rng.value = String(uiState.pdn.weights[f.id]);
        }
        var pctEl = ctrlRoot.querySelector('[data-pdn-weight-pct="' + f.id + '"]');
        if (pctEl) pctEl.textContent = Math.round(nw[f.id] * 100) + '%';
      });
    }

    function renderPdnTradeControls() {
      var host = document.getElementById('capmPdnTradeControls');
      if (!host) return;
      host.textContent = '';

      var presetRow = el('div', 'capm-trade-presets');
      presetRow.appendChild(el('span', 'capm-toolbar-lbl', 'PDN Trade Study Priority:'));
      PDN_WEIGHT_PRESETS.forEach(function (pr) {
        var act = uiState.pdn.weightPreset === pr.id;
        var btn = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), pr.label);
        btn.type = 'button';
        btn.setAttribute('data-pdn-wpreset', pr.id);
        btn.setAttribute('aria-pressed', act ? 'true' : 'false');
        btn.addEventListener('click', function () {
          uiState.pdn.weightPreset = pr.id;
          uiState.pdn.weights = Object.assign({}, pr.weights);
          syncPdnTradeControls(host);
          renderPdnResultsOnly();
        });
        presetRow.appendChild(btn);
      });
      host.appendChild(presetRow);

      var sliders = el('div', 'capm-trade-sliders');
      var nw = CapDecoupling.normalizePdnWeights(uiState.pdn.weights);
      PDN_FACTORS.forEach(function (f) {
        var box = el('label', 'capm-trade-slider-item');
        var head = el('div', 'capm-trade-slider-head');
        var lbl = el('span', 'capm-trade-slider-lbl');
        var dot = el('span', 'capm-trade-dot');
        dot.style.backgroundColor = f.color;
        lbl.appendChild(dot);
        lbl.appendChild(document.createTextNode(f.shortLabel));
        var pct = el('span', 'capm-trade-pct', Math.round(nw[f.id] * 100) + '%');
        pct.setAttribute('data-pdn-weight-pct', f.id);
        head.appendChild(lbl);
        head.appendChild(pct);
        box.appendChild(head);

        var rng = document.createElement('input');
        rng.type = 'range';
        rng.min = '0';
        rng.max = '100';
        rng.step = '5';
        rng.value = String(uiState.pdn.weights[f.id] == null ? 20 : uiState.pdn.weights[f.id]);
        rng.setAttribute('data-pdn-weight', f.id);
        rng.setAttribute('aria-label', f.label + ' weight');
        rng.addEventListener('input', function () {
          uiState.pdn.weights[f.id] = Number(rng.value) || 0;
          uiState.pdn.weightPreset = 'custom';
          syncPdnTradeControls(host);
          renderPdnResultsOnly();
        });
        box.appendChild(rng);
        sliders.appendChild(box);
      });
      host.appendChild(sliders);
    }

    function renderPdnImpedanceSvg(res, baselineSelected, displaySelected, mcResult) {
      var spec = res.spec;
      var active = displaySelected || baselineSelected;
      var w = 780;
      var h = 268;
      var pL = 62;
      var pR = 758;
      var pT = 20;
      var pB = 230;
      var pMin = Math.min(1e3, spec.fMinHz);
      var pMax = Math.max(1e9, spec.fMaxHz);
      var lgFMin = Math.log10(pMin);
      var lgFMax = Math.log10(pMax);

      function bx(f) {
        return +(pL + ((Math.log10(Math.max(pMin, Math.min(pMax, f))) - lgFMin) / (lgFMax - lgFMin)) * (pR - pL)).toFixed(1);
      }
      var minYDec = -3;
      if (spec.zTargetOhm < 0.002) minYDec = -4;
      var maxYDec = 1.5;
      function by(zOhm) {
        var lg = Math.max(minYDec, Math.min(maxYDec, Math.log10(Math.max(Math.pow(10, minYDec), zOhm))));
        return +(pB - ((lg - minYDec) / (maxYDec - minYDec)) * (pB - pT)).toFixed(1);
      }

      var svg = svgEl('svg', { viewBox: '0 0 ' + w + ' ' + h, class: 'capm-pdn-z-svg', role: 'img', 'aria-label': 'PDN Target vs Actual Impedance Bode Plot' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: w, height: h, rx: 8, fill: '#0b1220' }));

      var bX0 = bx(spec.fMinHz);
      var bX1 = bx(spec.fMaxHz);
      svg.appendChild(svgEl('rect', { x: bX0, y: pT, width: Math.max(4, bX1 - bX0), height: pB - pT, fill: 'rgba(59, 130, 246, 0.10)' }));
      svg.appendChild(svgEl('text', { x: (bX0 + bX1) / 2, y: pT + 12, fill: '#93c5fd', 'font-size': '9.5', 'font-weight': 'bold', 'text-anchor': 'middle' }, 'Design Band: ' + formatPdnFreqLabel(spec.fMinHz) + ' – ' + formatPdnFreqLabel(spec.fMaxHz) + (spec.pathOpts.includeVrm ? ' · Full-Path Loop' : ' · Cap Bank')));

      var zGridVals = minYDec <= -4 ? [1e-4, 1e-3, 1e-2, 1e-1, 1, 10] : [1e-3, 1e-2, 1e-1, 1, 10];
      zGridVals.forEach(function (zv) {
        var yy = by(zv);
        svg.appendChild(svgEl('line', { x1: pL, y1: yy, x2: pR, y2: yy, stroke: 'rgba(148,163,184,0.2)', 'stroke-width': '1' }));
        svg.appendChild(svgEl('text', { x: pL - 7, y: yy + 3.5, 'text-anchor': 'end', 'font-size': '9.5', fill: '#94a3b8' }, formatOhms(zv)));
      });
      [[1e3, '1 kHz'], [1e4, '10 kHz'], [1e5, '100 kHz'], [1e6, '1 MHz'], [1e7, '10 MHz'], [1e8, '100 MHz'], [1e9, '1 GHz']].forEach(function (fp) {
        if (fp[0] < pMin || fp[0] > pMax) return;
        var xx = bx(fp[0]);
        svg.appendChild(svgEl('line', { x1: xx, y1: pT, x2: xx, y2: pB, stroke: 'rgba(148,163,184,0.2)', 'stroke-width': '1' }));
        svg.appendChild(svgEl('text', { x: xx, y: pB + 15, 'text-anchor': 'middle', 'font-size': '9.5', fill: '#94a3b8' }, fp[1]));
      });
      svg.appendChild(svgEl('rect', { x: pL, y: pT, width: pR - pL, height: pB - pT, fill: 'none', stroke: 'rgba(148,163,184,0.4)', 'stroke-width': '1' }));

      if (uiState.pdn.showWca && active && active.wca && active.wca.envelopePoints && active.wca.envelopePoints.length > 2) {
        var env = active.wca.envelopePoints;
        var polyStr = env.map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zMax); }).join(' ') + ' ' +
          env.slice().reverse().map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zMin); }).join(' ');
        svg.appendChild(svgEl('polygon', {
          points: polyStr,
          class: 'capm-pdn-wca-band',
          fill: 'rgba(245, 158, 11, 0.17)',
          stroke: 'rgba(245, 158, 11, 0.45)',
          'stroke-width': '0.8'
        }));
      }

      if (mcResult && Array.isArray(mcResult.percentileCurve) && mcResult.percentileCurve.length > 2) {
        var mcPts = mcResult.percentileCurve;
        var mcPoly = mcPts.map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zP99); }).join(' ') + ' ' +
          mcPts.slice().reverse().map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zP50); }).join(' ');
        svg.appendChild(svgEl('polygon', {
          points: mcPoly,
          class: 'capm-pdn-mc-band',
          fill: 'rgba(139, 92, 246, 0.16)',
          stroke: 'none'
        }));
        svg.appendChild(svgEl('polyline', {
          points: mcPts.map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zP99); }).join(' '),
          class: 'capm-pdn-mc-p99',
          fill: 'none',
          stroke: '#c084fc',
          'stroke-width': '1.5',
          'stroke-dasharray': '4,3'
        }));
      }

      if (active && active.bom.length) {
        active.bom.forEach(function (tierItem) {
          var tierPts = active.curve.points.map(function (pt) {
            var zT = computeBankImpedanceAtFreq([tierItem], pt.freqHz, spec.mountEslNh);
            return bx(pt.freqHz) + ',' + by(zT);
          }).join(' ');
          svg.appendChild(svgEl('polyline', {
            points: tierPts,
            fill: 'none',
            stroke: 'rgba(148, 163, 184, 0.34)',
            'stroke-width': '1.0',
            'stroke-dasharray': '3,3'
          }));
        });
      }

      res.strategies.forEach(function (st) {
        if (baselineSelected && st.id === baselineSelected.id) return;
        var ptList = st.curve.points.map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zOhm); }).join(' ');
        svg.appendChild(svgEl('polyline', {
          points: ptList,
          fill: 'none',
          stroke: st.color,
          'stroke-opacity': '0.45',
          'stroke-width': '1.35'
        }));
      });

      if (active && active.isTweaked && baselineSelected) {
        var basePts = baselineSelected.curve.points.map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zOhm); }).join(' ');
        svg.appendChild(svgEl('polyline', {
          points: basePts,
          fill: 'none',
          stroke: '#cbd5e1',
          'stroke-opacity': '0.65',
          'stroke-width': '1.4',
          'stroke-dasharray': '5,3'
        }));
      }

      if (active) {
        var selPts = active.curve.points.map(function (pt) { return bx(pt.freqHz) + ',' + by(pt.zOhm); }).join(' ');
        svg.appendChild(svgEl('polyline', {
          points: selPts,
          fill: 'none',
          stroke: active.color,
          'stroke-width': '2.8'
        }));
      }

      var ztY = by(spec.zTargetOhm);
      svg.appendChild(svgEl('line', { x1: pL, y1: ztY, x2: pR, y2: ztY, stroke: '#ef4444', 'stroke-width': '1.8', 'stroke-dasharray': '6,3' }));
      svg.appendChild(svgEl('text', { x: pR - 4, y: Math.max(pT + 22, ztY - 5), fill: '#fca5a5', 'font-size': '10', 'font-weight': 'bold', 'text-anchor': 'end' }, 'Z_target = ' + formatOhms(spec.zTargetOhm)));

      if (active && active.curve.antiResonancePeak) {
        var pk = active.curve.antiResonancePeak;
        var pkX = bx(pk.freqHz);
        var pkY = by(pk.zOhm);
        svg.appendChild(svgEl('circle', { cx: pkX, cy: pkY, r: '4.5', fill: '#fbbf24', stroke: '#0b1220', 'stroke-width': '1.5' }));
        svg.appendChild(svgEl('text', {
          x: Math.min(pR - 85, Math.max(pL + 50, pkX)),
          y: Math.max(pT + 26, pkY - 8),
          fill: '#fde68a',
          'font-size': '9',
          'font-weight': 'bold',
          'text-anchor': 'middle'
        }, 'Anti-res: ' + formatOhms(pk.zOhm) + ' @ ' + formatPdnFreqLabel(pk.freqHz)));
      }

      var wcaFooter = uiState.pdn.showWca ? ' · Amber shade = WCA −55/+125 °C EOL envelope' : '';
      svg.appendChild(svgEl('text', { x: pL + 4, y: h - 7, fill: '#94a3b8', 'font-size': '8.4' }, 'Dashed gray = individual tiers · Bold = selected bank (' + spec.mountEslNh + ' nH mount ESL)' + wcaFooter));

      var xhair = svgEl('g', { class: 'capm-pdn-xhair', style: 'display:none' });
      var xLine = svgEl('line', { x1: pL, y1: pT, x2: pL, y2: pB, stroke: '#e2e8f0', 'stroke-width': '1', 'stroke-dasharray': '3,2' });
      var xDot = svgEl('circle', { cx: pL, cy: pT, r: '4', fill: '#38bdf8', stroke: '#0b1220', 'stroke-width': '1.5' });
      xhair.appendChild(xLine);
      xhair.appendChild(xDot);
      svg.appendChild(xhair);

      var hitRect = svgEl('rect', { x: pL, y: pT, width: pR - pL, height: pB - pT, fill: 'transparent', style: 'cursor:crosshair' });
      var defaultReadout = 'Move cursor over plot to probe |Z(f)|, phase & margin · ' +
        (active && active.curve.antiResonancePeak
          ? ('Anti-resonance peak: ' + formatOhms(active.curve.antiResonancePeak.zOhm) + ' @ ' + formatPdnFreqLabel(active.curve.antiResonancePeak.freqHz))
          : 'Smooth damped profile');

      svg.bindProbeReadout = function (readoutEl) {
        if (!readoutEl) return;
        readoutEl.textContent = defaultReadout;
        hitRect.addEventListener('mousemove', function (ev) {
          if (!active) return;
          var rect = svg.getBoundingClientRect();
          if (!rect || rect.width <= 0) return;
          var svgX = ((ev.clientX - rect.left) / rect.width) * w;
          var frac = Math.max(0, Math.min(1, (svgX - pL) / (pR - pL)));
          var freqHz = Math.pow(10, lgFMin + frac * (lgFMax - lgFMin));
          var nz = computeComplexNetworkImpedance(active.bom, freqHz, spec.mountEslNh, spec.pathOpts);
          var marginDb = +(20 * Math.log10(spec.zTargetOhm / Math.max(1e-6, nz.mag))).toFixed(1);
          var px = bx(freqHz);
          var py = by(nz.mag);
          xLine.setAttribute('x1', String(px));
          xLine.setAttribute('x2', String(px));
          xDot.setAttribute('cx', String(px));
          xDot.setAttribute('cy', String(py));
          xhair.style.display = '';
          readoutEl.textContent = 'f = ' + formatPdnFreqLabel(freqHz) + ' · |Z| = ' + formatOhms(nz.mag) + ' (∠' + nz.phaseDeg + '°) · Margin vs Z_target: ' + (marginDb >= 0 ? '+' : '') + marginDb + ' dB';
        });
        hitRect.addEventListener('mouseleave', function () {
          xhair.style.display = 'none';
          readoutEl.textContent = defaultReadout;
        });
      };
      svg.appendChild(hitRect);
      return svg;
    }

    function renderPdnTransientSvg(spec, active) {
      var tr = active && active.transient;
      var w = 480;
      var h = 268;
      var pL = 56;
      var pR = 464;
      var pT = 22;
      var pB = 228;

      var svg = svgEl('svg', { viewBox: '0 0 ' + w + ' ' + h, class: 'capm-pdn-tran-svg', role: 'img', 'aria-label': 'Step-Load Transient Rail Droop Waveform' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: w, height: h, rx: 8, fill: '#0b1220' }));
      if (!tr) return svg;

      var pts = uiState.pdn.tranViewMode === 'full' ? tr.fullPoints : tr.fastPoints;
      var maxT = pts.length ? (pts[pts.length - 1].tUs || 0.5) : 0.5;
      var maxAbsMv = Math.max(tr.allowedRippleMv * 1.18, tr.maxDroopMv * 1.15, tr.maxOvershootMv * 1.15, 5);

      function tx(tUs) { return +(pL + (tUs / maxT) * (pR - pL)).toFixed(1); }
      function ty(dvMv) { return +(pT + ((maxAbsMv - dvMv) / (2 * maxAbsMv)) * (pB - pT)).toFixed(1); }

      [-1, -0.5, 0, 0.5, 1].forEach(function (frac) {
        var val = +(frac * maxAbsMv).toFixed(1);
        var yy = ty(val);
        svg.appendChild(svgEl('line', { x1: pL, y1: yy, x2: pR, y2: yy, stroke: frac === 0 ? 'rgba(148,163,184,0.45)' : 'rgba(148,163,184,0.18)', 'stroke-width': frac === 0 ? '1.1' : '0.8' }));
        svg.appendChild(svgEl('text', { x: pL - 6, y: yy + 3.5, 'text-anchor': 'end', 'font-size': '9', fill: '#94a3b8' }, (val > 0 ? '+' : '') + val + ' mV'));
      });

      [0, 0.25, 0.5, 0.75, 1].forEach(function (tf) {
        var tv = +(maxT * tf).toFixed(tf === 0 ? 0 : (maxT >= 10 ? 1 : 2));
        var xx = tx(maxT * tf);
        svg.appendChild(svgEl('line', { x1: xx, y1: pT, x2: xx, y2: pB, stroke: 'rgba(148,163,184,0.16)', 'stroke-width': '0.8' }));
        svg.appendChild(svgEl('text', { x: xx, y: pB + 15, 'text-anchor': 'middle', 'font-size': '9', fill: '#94a3b8' }, tv + ' µs'));
      });
      svg.appendChild(svgEl('rect', { x: pL, y: pT, width: pR - pL, height: pB - pT, fill: 'none', stroke: 'rgba(148,163,184,0.4)', 'stroke-width': '1' }));

      var yNeg = ty(-tr.allowedRippleMv);
      var yPos = ty(tr.allowedRippleMv);
      svg.appendChild(svgEl('line', { x1: pL, y1: yNeg, x2: pR, y2: yNeg, stroke: '#ef4444', 'stroke-width': '1.4', 'stroke-dasharray': '5,3' }));
      svg.appendChild(svgEl('line', { x1: pL, y1: yPos, x2: pR, y2: yPos, stroke: '#ef4444', 'stroke-width': '1.4', 'stroke-dasharray': '5,3' }));
      svg.appendChild(svgEl('text', { x: pR - 4, y: Math.min(pB - 4, yNeg + 11), fill: '#fca5a5', 'font-size': '9', 'font-weight': 'bold', 'text-anchor': 'end' }, '±' + tr.allowedRippleMv + ' mV Budget'));

      var wfPts = pts.map(function (pt) { return tx(pt.tUs) + ',' + ty(pt.dvMv); }).join(' ');
      svg.appendChild(svgEl('polyline', {
        points: wfPts,
        fill: 'none',
        stroke: tr.transientPass ? '#38bdf8' : '#fbbf24',
        'stroke-width': '2.3'
      }));

      svg.appendChild(svgEl('text', { x: pL + 4, y: pT + 12, fill: '#e2e8f0', 'font-size': '9.5', 'font-weight': 'bold' }, 'ΔV(t) Step 0→' + spec.deltaIA + 'A (' + spec.stepRiseNs + ' ns): Max Droop −' + tr.maxDroopMv + ' mV · Pk-Pk ' + tr.peakToPeakMv + ' mV'));
      svg.appendChild(svgEl('text', { x: pL + 4, y: h - 7, fill: tr.transientPass ? '#34d399' : '#fbbf24', 'font-size': '8.5', 'font-weight': 'bold' }, (tr.transientPass ? '✓ Transient Within Budget' : '⚠ Peak Excursion Exceeds Budget') + ' · ' + tr.dampingSummary));

      var xhair = svgEl('g', { class: 'capm-pdn-tran-xhair', style: 'display:none' });
      var xLine = svgEl('line', { x1: pL, y1: pT, x2: pL, y2: pB, stroke: '#e2e8f0', 'stroke-width': '1', 'stroke-dasharray': '3,2' });
      var xDot = svgEl('circle', { cx: pL, cy: pT, r: '4', fill: '#38bdf8', stroke: '#0b1220', 'stroke-width': '1.5' });
      xhair.appendChild(xLine);
      xhair.appendChild(xDot);
      svg.appendChild(xhair);

      var hitRect = svgEl('rect', { x: pL, y: pT, width: pR - pL, height: pB - pT, fill: 'transparent', style: 'cursor:crosshair' });
      var defaultTrReadout = 'Move cursor over waveform to inspect ΔV(t) · Peak droop at t = ' + tr.timeOfPeakUs + ' µs';
      svg.bindProbeReadout = function (readoutEl) {
        if (!readoutEl) return;
        readoutEl.textContent = defaultTrReadout;
        hitRect.addEventListener('mousemove', function (ev) {
          if (!pts.length) return;
          var rect = svg.getBoundingClientRect();
          if (!rect || rect.width <= 0) return;
          var svgX = ((ev.clientX - rect.left) / rect.width) * w;
          var tTarget = Math.max(0, Math.min(maxT, ((svgX - pL) / (pR - pL)) * maxT));
          var nearest = pts[0];
          var bestDist = Math.abs(nearest.tUs - tTarget);
          for (var pi = 1; pi < pts.length; pi += 1) {
            var dist = Math.abs(pts[pi].tUs - tTarget);
            if (dist < bestDist) {
              bestDist = dist;
              nearest = pts[pi];
            }
          }
          var px = tx(nearest.tUs);
          var py = ty(nearest.dvMv);
          xLine.setAttribute('x1', String(px));
          xLine.setAttribute('x2', String(px));
          xDot.setAttribute('cx', String(px));
          xDot.setAttribute('cy', String(py));
          xhair.style.display = '';
          var actualV = (spec.railV + nearest.dvMv / 1000).toFixed(4);
          var pctBud = Math.round((Math.abs(nearest.dvMv) / Math.max(0.1, tr.allowedRippleMv)) * 100);
          readoutEl.textContent = 't = ' + nearest.tUs + ' µs · ΔV = ' + (nearest.dvMv > 0 ? '+' : '') + nearest.dvMv + ' mV (V_bus = ' + actualV + ' V · ' + pctBud + '% of budget)';
        });
        hitRect.addEventListener('mouseleave', function () {
          xhair.style.display = 'none';
          readoutEl.textContent = defaultTrReadout;
        });
      };
      svg.appendChild(hitRect);
      return svg;
    }

    function buildTweakedDisplayStrategy(res, baseSelected) {
      var overrides = uiState.pdn.bomOverrides || {};
      var bulkPin = uiState.pdn.bulkOverridePin || '';
      var hasOverride = Boolean(bulkPin) || Object.keys(overrides).length > 0;
      if (!hasOverride) {
        return { display: baseSelected, displayRows: baseSelected.bom, isTweaked: false };
      }

      var working = baseSelected.bom.map(function (b) { return Object.assign({}, b); });
      if (bulkPin && res.availableBulks) {
        var newBulk = res.availableBulks.filter(function (b) { return b.pin === bulkPin; })[0];
        if (newBulk) {
          var existingBulkIdx = -1;
          for (var i = 0; i < working.length; i += 1) {
            if (working[i].role === 'Bulk') {
              existingBulkIdx = i;
              break;
            }
          }
          var clonedBulk = Object.assign({}, newBulk, {
            role: 'Bulk',
            qty: existingBulkIdx >= 0 ? working[existingBulkIdx].qty : 2
          });
          if (existingBulkIdx >= 0) working[existingBulkIdx] = clonedBulk;
          else working.push(clonedBulk);
        }
      }

      var displayRows = working.map(function (item) {
        var q = overrides[item.pin] != null ? overrides[item.pin] : item.qty;
        return Object.assign({}, item, { qty: Math.max(0, Math.min(64, Number(q) || 0)) });
      });

      var customEval = evaluateCustomBom(baseSelected, displayRows, res.spec);
      return { display: customEval, displayRows: displayRows, isTweaked: true };
    }

    function loadPdnBoardRailsFromStorage() {
      try {
        if (typeof localStorage === 'undefined') return [];
        var raw = localStorage.getItem(PDN_BOARD_STORAGE_KEY);
        if (!raw) return [];
        var parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch (err) {
        return [];
      }
    }

    function savePdnBoardRailsToStorage(rails) {
      try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(PDN_BOARD_STORAGE_KEY, JSON.stringify(rails || []));
      } catch (err) {
        // Ignore storage quota or private-mode restriction
      }
    }

    function applyPdnRemediationAction(actionId, res) {
      if (actionId === 'apply_vip') {
        uiState.pdn.stackup.viaStyle = 'vip';
        uiState.pdn.stackup.stubMm = 0.1;
        var est = updatePdnStackupReadout();
        uiState.pdn.mountEslNh = est.mountEslNh;
        resetPdnWhatIfTweaks();
        syncPdnInputsFromState();
        renderPdnResultsOnly();
      } else if (actionId === 'select_all_ceramic') {
        uiState.pdn.selectedStrategyId = 'all_ceramic';
        resetPdnWhatIfTweaks();
        renderPdnResultsOnly();
      } else if (actionId === 'select_big_v') {
        uiState.pdn.selectedStrategyId = 'big_v_array';
        resetPdnWhatIfTweaks();
        renderPdnResultsOnly();
      } else if (actionId === 'apply_softstart') {
        var reqOhm = res.spec.tier === 'space_l1' ? Math.max(1.0, 0.3 * res.spec.railV) : Math.max(0.5, 0.15 * res.spec.railV);
        uiState.pdn.sourceLoopOhm = +reqOhm.toFixed(2);
        syncPdnInputsFromState();
        renderPdnResultsOnly();
      }
    }

    function renderPdnMultiRailSection() {
      var host = document.getElementById('capmPdnMultiRailBox');
      if (!host) return;
      host.textContent = '';

      var head = el('div', 'capm-pdn-bom-head');
      var hText = el('div', null);
      hText.appendChild(el('h4', 'capm-trade-card-title', 'Multi-Rail Flight CCA PDN Consolidator (' + uiState.pdn.boardRails.length + ' Queued Rails)'));
      hText.appendChild(el('p', 'capm-pdn-strat-sub', 'Group board rails into shared voltage derating bands and synthesize across common QPL PINs to minimize unique BOM line items & lot-screening NRE.'));
      head.appendChild(hText);

      var btns = el('div', 'capm-pdn-banner-actions');
      var loadSampleBtn = el('button', 'saved-link-add', 'Load Sample 4-Rail Flight CCA');
      loadSampleBtn.id = 'capmPdnLoadSampleCcaBtn';
      loadSampleBtn.type = 'button';
      loadSampleBtn.addEventListener('click', function () {
        uiState.pdn.boardRails = SAMPLE_CCA_RAILS.map(function (r) { return Object.assign({}, r); });
        savePdnBoardRailsToStorage(uiState.pdn.boardRails);
        renderPdnMultiRailSection();
      });
      btns.appendChild(loadSampleBtn);

      if (uiState.pdn.boardRails.length) {
        var sendBoardBtn = el('button', 'export-button', 'Send Consolidated Board BOM →');
        sendBoardBtn.id = 'capmPdnSendBoardBomBtn';
        sendBoardBtn.type = 'button';
        var expBoardCsvBtn = el('button', 'export-button', 'Export Board BOM (CSV)');
        expBoardCsvBtn.id = 'capmPdnExportBoardCsvBtn';
        expBoardCsvBtn.type = 'button';
        var clrBtn = el('button', 'export-button', 'Clear Board');
        clrBtn.id = 'capmPdnClearBoardBtn';
        clrBtn.type = 'button';
        clrBtn.addEventListener('click', function () {
          uiState.pdn.boardRails = [];
          savePdnBoardRailsToStorage([]);
          renderPdnMultiRailSection();
        });
        btns.appendChild(sendBoardBtn);
        btns.appendChild(expBoardCsvBtn);
        btns.appendChild(clrBtn);
      }
      head.appendChild(btns);
      host.appendChild(head);

      if (!uiState.pdn.boardRails.length) {
        host.appendChild(el('p', 'capm-pdn-strat-sub', 'Click "+ Add Rail to CCA Board" above on any rail configuration, or click "Load Sample 4-Rail Flight CCA" to evaluate cross-rail PIN consolidation.'));
        return;
      }

      var cca = consolidateMultiRailPdn(uiState.pdn.boardRails, {
        tier: uiState.pdn.tier,
        allowedSpecs: normalizeAllowedSpecs(uiState.pdn.allowedSpecs, uiState.pdn.allowTantalum),
        allowTantalum: uiState.pdn.allowTantalum,
        multiSourceOnly: uiState.pdn.multiSourceOnly,
        pathOpts: Object.assign({}, uiState.pdn.pathOpts, {
          includeVrm: uiState.pdn.includeFullPath,
          includePlanePkg: uiState.pdn.includeFullPath
        })
      });

      var sBtn = document.getElementById('capmPdnSendBoardBomBtn');
      if (sBtn) {
        sBtn.addEventListener('click', function () {
          applyBomTextAndRun(cca.bomText, '');
          if (uiState.activeSubtab !== 'all' && uiState.activeSubtab !== 'bom') {
            setCapmSubtab('bom');
          }
          var bomSec = document.getElementById('capmBomPanel');
          if (bomSec && bomSec.scrollIntoView) bomSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
      var bCsvBtn = document.getElementById('capmPdnExportBoardCsvBtn');
      if (bCsvBtn) {
        bCsvBtn.addEventListener('click', function () {
          var csv = exportMultiRailBoardCsv(cca);
          downloadAsset(csv, 'text/csv;charset=utf-8;', 'consolidated-cca-pdn-bom.csv', bCsvBtn, '✓ Exported CSV');
        });
      }

      var kpiGrid = el('div', 'capm-pdn-mr-kpis');
      [
        ['Queued Rails', String(cca.railCount)],
        ['Independent → Shared PINs', cca.independentUniquePins + ' → ' + cca.consolidatedUniquePins + ' (' + cca.uniquePinsSaved + ' saved)'],
        ['Board Qty / Area', cca.boardTotalQty + ' pcs · ' + cca.boardTotalAreaMm2 + ' mm²'],
        ['Board Mass / Max H', (cca.boardTotalMassG != null ? cca.boardTotalMassG : 0) + ' g · ' + (cca.boardMaxHeightMm != null ? cca.boardMaxHeightMm : 0) + ' mm max']
      ].forEach(function (kv) {
        var kc = el('div', 'capm-bom-kpi-card');
        kc.appendChild(el('span', 'capm-bom-kpi-lbl', kv[0]));
        kc.appendChild(el('strong', 'capm-bom-kpi-val', kv[1]));
        kpiGrid.appendChild(kc);
      });
      host.appendChild(kpiGrid);

      var tblWrap = el('div', 'table-wrap');
      var tbl = el('table', 'cheat-sheet-table capm-pdn-mr-table');
      var thd = document.createElement('thead');
      var thr = document.createElement('tr');
      ['Rail', 'V_rail', 'Z_target', 'Shared PINs / Qty', 'Max |Z| (Consolidated)', 'Status', ''].forEach(function (h) {
        thr.appendChild(el('th', null, h));
      });
      thd.appendChild(thr);
      tbl.appendChild(thd);
      var tb = document.createElement('tbody');
      cca.rails.forEach(function (rr, rIdx) {
        var tr = document.createElement('tr');
        tr.appendChild(el('td', null, rr.name));
        tr.appendChild(el('td', null, rr.railV + ' V'));
        tr.appendChild(el('td', null, formatOhms(rr.zTargetOhm)));
        tr.appendChild(el('td', null, rr.consUniquePins + ' PINs / ' + rr.consQty + '× (' + rr.consAreaMm2 + ' mm² · ' + (rr.consMassG != null ? rr.consMassG : 0) + ' g)'));
        tr.appendChild(el('td', null, formatOhms(rr.maxInBandZOhm)));
        var stTd = document.createElement('td');
        stTd.appendChild(el('span', 'capm-op-badge ' + (rr.compliant ? 'is-pass' : 'is-marginal'), rr.compliant ? 'PASS' : (rr.passFractionPct + '%')));
        tr.appendChild(stTd);
        var rmTd = document.createElement('td');
        var rmBtn = el('button', 'export-button capm-cmp-rm-btn', '✕');
        rmBtn.type = 'button';
        rmBtn.title = 'Remove rail';
        rmBtn.addEventListener('click', function () {
          uiState.pdn.boardRails.splice(rIdx, 1);
          savePdnBoardRailsToStorage(uiState.pdn.boardRails);
          renderPdnMultiRailSection();
        });
        rmTd.appendChild(rmBtn);
        tr.appendChild(rmTd);
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      tblWrap.appendChild(tbl);
      host.appendChild(tblWrap);

      if (cca.boardBom && cca.boardBom.length) {
        host.appendChild(el('h5', 'capm-pdn-board-bom-head', 'Consolidated Board-Wide Shared Capacitor BOM (' + cca.consolidatedUniquePins + ' Unique PINs · ' + cca.boardTotalQty + ' Placements · ' + (cca.boardTotalMassG != null ? cca.boardTotalMassG : 0) + ' g)'));
        var bWrap = el('div', 'table-wrap');
        var bTbl = el('table', 'cheat-sheet-table capm-pdn-board-bom-table');
        var bThd = document.createElement('thead');
        var bThr = document.createElement('tr');
        ['MIL-Spec PIN', 'Spec / Diel', 'Case / WVDC', 'Cap', 'Board Qty', 'Area / Mass / H', 'Shared Across Rails', 'QPL Vendors'].forEach(function (h) {
          bThr.appendChild(el('th', null, h));
        });
        bThd.appendChild(bThr);
        bTbl.appendChild(bThd);
        var bTb = document.createElement('tbody');
        cca.boardBom.forEach(function (item) {
          var tr = document.createElement('tr');
          var pCell = document.createElement('td');
          pCell.appendChild(el('code', null, item.pin));
          tr.appendChild(pCell);
          tr.appendChild(el('td', null, item.specId + ' · ' + item.dielectric));
          tr.appendChild(el('td', null, item.caseId + ' · ' + item.voltage + 'V'));
          tr.appendChild(el('td', null, formatPf(item.pf)));
          tr.appendChild(el('td', null, item.qty + '×'));
          tr.appendChild(el('td', null, item.areaMm2 + ' mm² · ' + (item.massG != null ? item.massG : 0) + ' g · ' + (item.heightMm != null ? item.heightMm : 0) + ' mm'));
          tr.appendChild(el('td', null, (item.rails || []).join(', ')));
          var vCell = document.createElement('td');
          var vSpan = el('span', 'capm-chip-vendors');
          (item.vendors || []).forEach(function (vk) {
            vSpan.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code));
          });
          vCell.appendChild(vSpan);
          tr.appendChild(vCell);
          bTb.appendChild(tr);
        });
        bTbl.appendChild(bTb);
        bWrap.appendChild(bTbl);
        host.appendChild(bWrap);
      }
    }

    function renderPdnResultsOnly() {
      var out = document.getElementById('capmPdnResults');
      var targetPill = document.getElementById('capmPdnTargetZ');
      var res = synthesizeDecouplingSolutions(buildEffectivePdnRequest());
      uiState.pdn.lastResult = res;
      if (targetPill) targetPill.textContent = formatOhms(res.zTargetOhm);
      if (!out) return;
      out.textContent = '';

      var baseSelected = res.strategies.filter(function (s) { return s.id === uiState.pdn.selectedStrategyId; })[0] || res.winner;
      if (!baseSelected) return;
      if (res.strategies.every(function (s) { return !s.bom || !s.bom.length; })) {
        var emptyBox = el('div', 'capm-pdn-empty-notice');
        emptyBox.appendChild(el('p', 'precap-empty', 'No qualified QPL capacitors exist for the currently enabled families and voltage/derating limits. Enable additional capacitor families above or adjust derating/voltage.'));
        var reEnableBtn = el('button', 'saved-link-add', 'Enable All 6 Families');
        reEnableBtn.type = 'button';
        reEnableBtn.addEventListener('click', function () {
          uiState.pdn.allowedSpecs = normalizeAllowedSpecs(null, true);
          uiState.pdn.allowTantalum = true;
          var taChk = document.getElementById('capmPdnAllowTa');
          if (taChk) taChk.checked = true;
          renderPdnSpecBar();
          renderPdnResultsOnly();
          renderPdnMultiRailSection();
        });
        emptyBox.appendChild(reEnableBtn);
        out.appendChild(emptyBox);
        return;
      }
      uiState.pdn.selectedStrategyId = baseSelected.id;

      var tweakedInfo = buildTweakedDisplayStrategy(res, baseSelected);
      var active = tweakedInfo.display;
      var activeRows = tweakedInfo.displayRows;
      var mcResult = (uiState.pdn.showMc !== false && computeMonteCarloPdnYield && active && active.bom && active.bom.length)
        ? computeMonteCarloPdnYield(active.bom, {
          runs: uiState.pdn.mcRuns || 500,
          mountEslNh: res.spec.mountEslNh,
          fMinHz: res.spec.fMinHz,
          fMaxHz: res.spec.fMaxHz,
          zTargetOhm: res.zTargetOhm,
          pathOpts: res.spec.pathOpts
        })
        : null;

      // 1. Recommended / Active Strategy Banner + Export & CCA Actions
      var banner = el('div', 'capm-pdn-banner');
      var bLeft = el('div', 'capm-pdn-banner-main');
      bLeft.appendChild(el('span', 'capm-trade-score-pill', tweakedInfo.isTweaked ? 'What-If Tweaked' : ('#' + baseSelected.rank + ' Selected · ' + baseSelected.trade.totalScore + ' / 100')));
      bLeft.appendChild(el('span', 'capm-op-badge ' + (active.curve.compliant ? 'is-pass' : 'is-marginal'), active.curve.compliant ? 'PASS Z_target (' + (active.curve.marginDb >= 0 ? '+' : '') + active.curve.marginDb + ' dB)' : (active.curve.passFractionPct + '% Band')));
      if (uiState.pdn.showWca && active.wca) {
        bLeft.appendChild(el('span', 'capm-op-badge ' + (active.wca.wcaCompliant ? 'is-pass' : 'is-marginal'), active.wca.wcaCompliant ? 'WCA PASS' : ('WCA ' + formatOhms(active.wca.wcaMaxInBandZOhm))));
      }
      if (mcResult) {
        bLeft.appendChild(el('span', 'capm-op-badge ' + (mcResult.passYieldPct >= 95 ? 'is-pass' : 'is-marginal'), 'MC Yield ' + mcResult.passYieldPct + '% (P99 ' + formatOhms(mcResult.p99MaxZOhm) + ')'));
      }
      if (active.hasRigidLargeMlcc) {
        bLeft.appendChild(el('span', 'capm-op-badge is-marginal', 'Flex-Crack Watch (≥1206 MLCC)'));
      }
      bLeft.appendChild(el('strong', 'capm-pdn-banner-title', active.name));
      var massPart = active.totalMassG != null ? (' · ' + active.totalMassG + ' g') : '';
      var heightPart = active.maxHeightMm != null ? (' · Max H ' + active.maxHeightMm + ' mm') : '';
      bLeft.appendChild(el('span', 'capm-pdn-banner-meta', active.totalQty + ' caps (' + active.uniquePins + ' PINs) · ' + active.totalAreaMm2 + ' mm²' + massPart + heightPart + ' · Max |Z| ' + formatOhms(active.curve.maxInBandZOhm) + ' @ ' + formatPdnFreqLabel(active.curve.maxInBandFreqHz)));
      banner.appendChild(bLeft);

      var bActions = el('div', 'capm-pdn-banner-actions');
      var sendBomBtn = el('button', 'saved-link-add', 'Send BOM to Consolidation Analyzer →');
      sendBomBtn.id = 'capmPdnSendBomBtn';
      sendBomBtn.type = 'button';
      sendBomBtn.addEventListener('click', function () {
        applyBomTextAndRun(formatPdnBomText(active), '');
        if (uiState.activeSubtab !== 'all' && uiState.activeSubtab !== 'bom') {
          setCapmSubtab('bom');
        }
        var bomSec = document.getElementById('capmBomPanel');
        if (bomSec && bomSec.scrollIntoView) bomSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      var addRailBtn = el('button', 'export-button', '+ Add Rail to CCA Board');
      addRailBtn.id = 'capmPdnAddRailBtn';
      addRailBtn.type = 'button';
      addRailBtn.addEventListener('click', function () {
        var pr = PDN_RAIL_PRESETS.filter(function (x) { return x.id === uiState.pdn.activePreset; })[0];
        uiState.pdn.boardRails.push({
          name: pr ? pr.name : ('Rail ' + uiState.pdn.railV + 'V (' + uiState.pdn.deltaIA + 'A)'),
          railV: uiState.pdn.railV,
          ripplePct: uiState.pdn.ripplePct,
          deltaIA: uiState.pdn.deltaIA,
          fMinKhz: uiState.pdn.fMinKhz,
          fMaxMhz: uiState.pdn.fMaxMhz,
          mountEslNh: uiState.pdn.mountEslNh,
          tier: uiState.pdn.tier,
          allowTantalum: uiState.pdn.allowTantalum
        });
        savePdnBoardRailsToStorage(uiState.pdn.boardRails);
        renderPdnMultiRailSection();
        addRailBtn.textContent = '✓ Added to Board';
        setTimeout(function () { addRailBtn.textContent = '+ Add Rail to CCA Board'; }, 1200);
      });

      var exportSpiceBtn = el('button', 'export-button', 'Export SPICE (.subckt)');
      exportSpiceBtn.id = 'capmPdnExportSpiceBtn';
      exportSpiceBtn.type = 'button';
      exportSpiceBtn.addEventListener('click', function () {
        var net = exportPdnSpiceSubckt(active, res.spec, res.spec.pathOpts);
        downloadAsset(net, 'text/plain;charset=utf-8;', 'pdn-bank-' + res.spec.railV + 'V.lib', exportSpiceBtn, '✓ Exported .lib');
      });

      var exportS1pBtn = el('button', 'export-button', 'Export Touchstone (.s1p)');
      exportS1pBtn.id = 'capmPdnExportS1pBtn';
      exportS1pBtn.type = 'button';
      exportS1pBtn.addEventListener('click', function () {
        var s1p = exportPdnTouchstoneS1p(active, res.spec, res.spec.pathOpts);
        downloadAsset(s1p, 'text/plain;charset=utf-8;', 'pdn-bank-' + res.spec.railV + 'V.s1p', exportS1pBtn, '✓ Exported .s1p');
      });

      var exportPdfBtn = el('button', 'export-button', 'Export PDN Trade Study (PDF)');
      exportPdfBtn.id = 'capmPdnExportPdfBtn';
      exportPdfBtn.type = 'button';
      exportPdfBtn.addEventListener('click', function () {
        var bytes = buildPdnTradePdfBytes(res, active);
        downloadAsset(bytes, 'application/pdf', 'pdn-decoupling-trade-' + res.spec.railV + 'V.pdf', exportPdfBtn, '✓ Exported PDF');
      });

      bActions.appendChild(sendBomBtn);
      bActions.appendChild(addRailBtn);
      bActions.appendChild(exportSpiceBtn);
      bActions.appendChild(exportS1pBtn);
      bActions.appendChild(exportPdfBtn);
      banner.appendChild(bActions);
      out.appendChild(banner);

      if (res.hfInductiveFloorNote) {
        out.appendChild(el('div', 'capm-warn-item', '⚠ Physics Limit Note: ' + res.hfInductiveFloorNote));
      }

      // 1b. Actionable Design-Review Remediation Bar
      var remediations = buildPdnRemediations(res, active);
      if (remediations && remediations.length) {
        var fixBar = el('div', 'capm-pdn-fix-bar');
        remediations.forEach(function (rm) {
          var row = el('div', 'capm-pdn-fix-item is-' + rm.severity);
          var copy = el('div', 'capm-pdn-fix-copy');
          copy.appendChild(el('strong', null, rm.title + ': '));
          copy.appendChild(document.createTextNode(rm.detail));
          row.appendChild(copy);
          if (rm.actionId && rm.actionLabel) {
            var actBtn = el('button', 'export-button capm-pdn-fix-btn', rm.actionLabel);
            actBtn.type = 'button';
            actBtn.setAttribute('data-pdn-fix', rm.actionId);
            actBtn.addEventListener('click', function () {
              applyPdnRemediationAction(rm.actionId, res, active);
            });
            row.appendChild(actBtn);
          }
          fixBar.appendChild(row);
        });
        out.appendChild(fixBar);
      }

      // 2. Dual Chart Grid
      var chartsGrid = el('div', 'capm-pdn-charts-grid');

      var zWrap = el('div', 'capm-pdn-z-wrap');
      var zHead = el('div', 'capm-pdn-z-head');
      zHead.appendChild(el('h4', 'capm-trade-card-title', 'Parallel Bank |Z(f)| vs. Target Impedance (' + formatOhms(res.zTargetOhm) + ')'));
      var zLeg = el('div', 'capm-pdn-z-legend');
      res.strategies.forEach(function (st) {
        var chip = el('button', 'capm-pdn-leg-chip' + (st.id === baseSelected.id ? ' is-selected' : ''));
        chip.type = 'button';
        chip.addEventListener('click', function () {
          uiState.pdn.selectedStrategyId = st.id;
          resetPdnWhatIfTweaks();
          renderPdnResultsOnly();
        });
        var sw = el('span', 'capm-trade-dot');
        sw.style.backgroundColor = st.color;
        chip.appendChild(sw);
        chip.appendChild(document.createTextNode('#' + st.rank + ' ' + st.name.split('(')[0].split('+')[0].trim() + ' (' + formatOhms(st.curve.maxInBandZOhm) + ')'));
        zLeg.appendChild(chip);
      });
      zHead.appendChild(zLeg);
      zWrap.appendChild(zHead);
      var zSvg = renderPdnImpedanceSvg(res, baseSelected, active, mcResult);
      zWrap.appendChild(zSvg);
      var zProbe = el('div', 'capm-pdn-probe-bar');
      zProbe.id = 'capmPdnZProbeReadout';
      if (zSvg.bindProbeReadout) zSvg.bindProbeReadout(zProbe);
      zWrap.appendChild(zProbe);
      chartsGrid.appendChild(zWrap);

      var trWrap = el('div', 'capm-pdn-z-wrap');
      var trHead = el('div', 'capm-pdn-z-head');
      trHead.appendChild(el('h4', 'capm-trade-card-title', 'Step-Load Transient ΔV(t) (' + res.spec.deltaIA + 'A · ' + res.spec.stepRiseNs + 'ns)'));
      var trToggle = el('div', 'capm-trade-probes');
      [
        { id: 'fast', label: 'Fast Edge (0–500 ns)' },
        { id: 'full', label: 'Bulk Droop (0–60 µs)' }
      ].forEach(function (wm) {
        var isActW = uiState.pdn.tranViewMode === wm.id;
        var wb = el('button', 'precap-stage-btn' + (isActW ? ' is-active' : ''), wm.label);
        wb.type = 'button';
        wb.setAttribute('data-pdn-tran-window', wm.id);
        wb.addEventListener('click', function () {
          uiState.pdn.tranViewMode = wm.id;
          renderPdnResultsOnly();
        });
        trToggle.appendChild(wb);
      });
      trHead.appendChild(trToggle);
      trWrap.appendChild(trHead);
      var trSvg = renderPdnTransientSvg(res.spec, active);
      trWrap.appendChild(trSvg);
      var trProbe = el('div', 'capm-pdn-probe-bar');
      trProbe.id = 'capmPdnTranProbeReadout';
      if (trSvg.bindProbeReadout) trSvg.bindProbeReadout(trProbe);
      trWrap.appendChild(trProbe);
      chartsGrid.appendChild(trWrap);
      out.appendChild(chartsGrid);

      // 3. 5-Strategy Trade Study Comparison Cards
      var nw = CapDecoupling.normalizePdnWeights(uiState.pdn.weights);
      var grid = el('div', 'capm-pdn-strat-grid');
      res.strategies.forEach(function (st) {
        var isSel = st.id === baseSelected.id;
        var card = el('article', 'capm-pdn-strat-card' + (st.rank === 1 ? ' is-winner' : '') + (isSel ? ' is-selected' : ''));
        card.setAttribute('data-pdn-strategy', st.id);
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-pressed', isSel ? 'true' : 'false');
        card.addEventListener('click', function () {
          uiState.pdn.selectedStrategyId = st.id;
          resetPdnWhatIfTweaks();
          renderPdnResultsOnly();
        });
        card.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            uiState.pdn.selectedStrategyId = st.id;
            resetPdnWhatIfTweaks();
            renderPdnResultsOnly();
          }
        });

        var top = el('div', 'capm-pdn-strat-top');
        var sw2 = el('span', 'capm-trade-dot');
        sw2.style.backgroundColor = st.color;
        var leftT = el('div', 'capm-pdn-strat-titlewrap');
        leftT.appendChild(el('span', 'capm-finder-rank', '#' + st.rank + ' · ' + st.trade.totalScore));
        leftT.appendChild(sw2);
        leftT.appendChild(el('strong', null, st.name));
        top.appendChild(leftT);
        top.appendChild(el('span', 'capm-op-badge ' + (st.curve.compliant ? 'is-pass' : 'is-marginal'), st.curve.compliant ? 'PASS' : (st.curve.passFractionPct + '%')));
        card.appendChild(top);

        card.appendChild(el('div', 'capm-pdn-strat-sub', st.subtitle));

        var stack = el('div', 'capm-trade-bar-track');
        PDN_FACTORS.forEach(function (f) {
          var wPct = st.trade.contrib[f.id] || 0;
          if (wPct <= 0) return;
          var seg = el('div', 'capm-trade-bar-seg');
          seg.style.width = wPct + '%';
          seg.style.backgroundColor = f.color;
          seg.title = f.label + ': ' + st.trade.scores[f.id] + '/100 × ' + Math.round(nw[f.id] * 100) + '% = ' + wPct;
          stack.appendChild(seg);
        });
        card.appendChild(stack);

        var kpis = el('div', 'capm-pdn-strat-kpis');
        kpis.appendChild(el('span', null, 'Qty: ' + st.totalQty + ' (' + st.uniquePins + ' PINs)'));
        kpis.appendChild(el('span', null, 'Area: ' + st.totalAreaMm2 + ' mm²'));
        kpis.appendChild(el('span', null, 'Mass: ' + (st.totalMassG != null ? st.totalMassG : 0) + ' g'));
        kpis.appendChild(el('span', null, 'Max H: ' + (st.maxHeightMm != null ? st.maxHeightMm : 0) + ' mm'));
        kpis.appendChild(el('span', null, 'Max |Z|: ' + formatOhms(st.curve.maxInBandZOhm)));
        kpis.appendChild(el('span', null, st.transient ? ('Droop: ' + st.transient.peakToPeakMv + ' mVpp') : (st.curve.antiResonancePeak ? ('Peak: ' + formatOhms(st.curve.antiResonancePeak.zOhm)) : 'Damped')));
        card.appendChild(kpis);

        card.appendChild(el('div', 'capm-pdn-strat-note', st.poolNote));
        grid.appendChild(card);
      });
      out.appendChild(grid);

      // 3b. 5-Strategy Head-to-Head Delta Matrix Table
      var deltaWrap = el('div', 'table-wrap');
      var deltaTbl = el('table', 'cheat-sheet-table capm-pdn-delta-table');
      var dThd = document.createElement('thead');
      var dThr = document.createElement('tr');
      ['Rank & Strategy', 'Score', 'Qty (Δ vs #1)', 'Unique PINs', 'Area mm² (Δ vs #1)', 'Mass / Max H', 'Nom Max |Z|', 'WCA Worst |Z|', 'Step Droop', 'Max Temp'].forEach(function (h) {
        dThr.appendChild(el('th', null, h));
      });
      dThd.appendChild(dThr);
      deltaTbl.appendChild(dThd);
      var dTb = document.createElement('tbody');
      var winQty = res.winner ? res.winner.totalQty : 0;
      var winArea = res.winner ? res.winner.totalAreaMm2 : 0;
      res.strategies.forEach(function (st) {
        var tr = document.createElement('tr');
        if (st.id === baseSelected.id) tr.classList.add('is-selected-row');
        tr.addEventListener('click', function () {
          uiState.pdn.selectedStrategyId = st.id;
          resetPdnWhatIfTweaks();
          renderPdnResultsOnly();
        });
        var dQty = st.totalQty - winQty;
        var dArea = +(st.totalAreaMm2 - winArea).toFixed(1);
        tr.appendChild(el('td', null, '#' + st.rank + ' ' + st.name));
        tr.appendChild(el('td', null, String(st.trade.totalScore)));
        tr.appendChild(el('td', null, st.totalQty + ' (' + (dQty === 0 ? 'ref' : ((dQty > 0 ? '+' : '') + dQty)) + ')'));
        tr.appendChild(el('td', null, String(st.uniquePins)));
        tr.appendChild(el('td', null, st.totalAreaMm2 + ' (' + (dArea === 0 ? 'ref' : ((dArea > 0 ? '+' : '') + dArea)) + ')'));
        tr.appendChild(el('td', null, (st.totalMassG != null ? st.totalMassG : 0) + ' g / ' + (st.maxHeightMm != null ? st.maxHeightMm : 0) + ' mm'));
        tr.appendChild(el('td', null, formatOhms(st.curve.maxInBandZOhm)));
        tr.appendChild(el('td', null, st.wca ? formatOhms(st.wca.wcaMaxInBandZOhm) : '—'));
        tr.appendChild(el('td', null, st.transient ? (st.transient.peakToPeakMv + ' mVpp') : '—'));
        tr.appendChild(el('td', null, st.rippleAudit ? (st.rippleAudit.maxBodyTempC + ' °C') : '—'));
        dTb.appendChild(tr);
      });
      deltaTbl.appendChild(dTb);
      deltaWrap.appendChild(deltaTbl);
      out.appendChild(deltaWrap);

      // 4. Interactive What-If BOM Solution Table
      var bomBox = el('div', 'capm-pdn-bom-box');
      var bomHead = el('div', 'capm-pdn-bom-head');
      bomHead.appendChild(el('h4', 'capm-trade-card-title', 'Interactive What-If BOM Solution — ' + active.name + ' (' + active.totalQty + ' pcs · ' + active.totalAreaMm2 + ' mm² · ' + (active.totalMassG != null ? active.totalMassG : 0) + ' g · ' + active.totalEffUf + ' µF C_eff total)'));

      var bomCtrl = el('div', 'capm-pdn-bom-ctrl');
      if (res.availableBulks && res.availableBulks.length) {
        var bLbl = el('label', 'capm-pdn-bulk-wrap');
        bLbl.appendChild(el('span', null, 'Bulk Cap Variant: '));
        var bSel = document.createElement('select');
        bSel.id = 'capmPdnBulkOverride';
        var defOpt = document.createElement('option');
        defOpt.value = '';
        defOpt.textContent = 'Strategy Default Bulk';
        bSel.appendChild(defOpt);
        res.availableBulks.forEach(function (bk) {
          var opt = document.createElement('option');
          opt.value = bk.pin;
          opt.textContent = bk.caseId + ' · ' + formatPf(bk.pf) + ' ' + bk.voltage + 'V (' + bk.specId + ')';
          bSel.appendChild(opt);
        });
        bSel.value = uiState.pdn.bulkOverridePin || '';
        bSel.addEventListener('change', function () {
          uiState.pdn.bulkOverridePin = bSel.value;
          renderPdnResultsOnly();
        });
        bLbl.appendChild(bSel);
        bomCtrl.appendChild(bLbl);
      }
      if (tweakedInfo.isTweaked) {
        var rstBtn = el('button', 'export-button', 'Reset Auto Qty');
        rstBtn.id = 'capmPdnResetTweaksBtn';
        rstBtn.type = 'button';
        rstBtn.addEventListener('click', function () {
          resetPdnWhatIfTweaks();
          renderPdnResultsOnly();
        });
        bomCtrl.appendChild(rstBtn);
      }
      bomHead.appendChild(bomCtrl);
      bomBox.appendChild(bomHead);

      var tblWrap = el('div', 'table-wrap');
      var tbl = el('table', 'cheat-sheet-table capm-pdn-bom-table');
      var thd = document.createElement('thead');
      var thr = document.createElement('tr');
      ['Qty (− / +)', 'Tier Role', 'MIL-Spec PIN', 'Spec / Diel', 'Case / WVDC', 'Nom / C_eff', 'ESR / SRF (Loaded)', 'Area / Mass / H', 'QPL Vendors', 'Action'].forEach(function (h) {
        thr.appendChild(el('th', null, h));
      });
      thd.appendChild(thr);
      tbl.appendChild(thd);

      var tb = document.createElement('tbody');
      activeRows.forEach(function (item) {
        var tr = document.createElement('tr');
        if (item.qty === 0) tr.classList.add('is-bom-row-merged');

        var qTd = document.createElement('td');
        var stepWrap = el('div', 'capm-pdn-qty-stepper');
        var decBtn = el('button', 'export-button capm-pdn-step-btn', '−');
        decBtn.type = 'button';
        decBtn.setAttribute('data-pdn-qty-dec', item.pin);
        decBtn.disabled = item.qty <= 0;
        decBtn.addEventListener('click', function () {
          uiState.pdn.bomOverrides[item.pin] = Math.max(0, item.qty - 1);
          renderPdnResultsOnly();
        });
        var qVal = el('strong', 'capm-pdn-qty-val', item.qty + '×');
        var incBtn = el('button', 'export-button capm-pdn-step-btn', '+');
        incBtn.type = 'button';
        incBtn.setAttribute('data-pdn-qty-inc', item.pin);
        incBtn.addEventListener('click', function () {
          uiState.pdn.bomOverrides[item.pin] = Math.min(64, item.qty + 1);
          renderPdnResultsOnly();
        });
        stepWrap.appendChild(decBtn);
        stepWrap.appendChild(qVal);
        stepWrap.appendChild(incBtn);
        qTd.appendChild(stepWrap);
        tr.appendChild(qTd);

        var roleTd = document.createElement('td');
        roleTd.appendChild(document.createTextNode(item.role));
        if (item.flexAdvisory) {
          roleTd.appendChild(document.createTextNode(' '));
          roleTd.appendChild(el('span', 'capm-op-badge is-marginal', 'Flex Watch'));
        }
        tr.appendChild(roleTd);
        var pinTd = document.createElement('td');
        pinTd.appendChild(el('code', null, item.pin));
        tr.appendChild(pinTd);
        tr.appendChild(el('td', null, item.specId + ' · ' + item.dielectric));
        tr.appendChild(el('td', null, item.caseId + ' · ' + item.voltage + 'V (' + item.deratingPct + '%)'));
        tr.appendChild(el('td', null, formatPf(item.pf) + ' / ' + formatPf(item.effCapPf)));
        tr.appendChild(el('td', null, item.esrMohm + ' mΩ · ' + item.loadedSrfMhz + ' MHz'));
        var physMassG = +(((item.unitMassMg || 0) * item.qty) / 1000).toFixed(3);
        var physH = item.heightMm != null ? (item.heightMm + ' mm') : '—';
        tr.appendChild(el('td', null, (item.courtyardMm2 * item.qty).toFixed(1) + ' mm² · ' + physMassG + ' g · ' + physH));
        var vTd = document.createElement('td');
        var vSpan = el('span', 'capm-chip-vendors');
        item.vendors.forEach(function (vk) {
          vSpan.appendChild(el('span', 'capm-v-badge capm-v-' + vk, CAP_VENDORS[vk].code));
        });
        vTd.appendChild(vSpan);
        tr.appendChild(vTd);

        var actTd = document.createElement('td');
        var ldBtn = el('button', 'export-button capm-cmp-load-btn', 'Load in Builder');
        ldBtn.type = 'button';
        ldBtn.addEventListener('click', function () {
          Object.assign(uiState.builder, item.cfg);
          uiState.operating.appliedV = res.spec.railV;
          uiState.operating.tier = res.spec.tier;
          if (uiState.activeSubtab !== 'all' && uiState.activeSubtab !== 'builder') {
            setCapmSubtab('builder');
          }
          renderBuilderSection();
          renderMatrixTable();
        });
        actTd.appendChild(ldBtn);
        tr.appendChild(actTd);
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      tblWrap.appendChild(tbl);
      bomBox.appendChild(tblWrap);
      out.appendChild(bomBox);

      // 5. Dual Audit Grid
      var auditGrid = el('div', 'capm-pdn-audit-grid');

      if (active.wca) {
        var wcaCard = el('div', 'capm-pdn-bom-box');
        wcaCard.appendChild(el('h4', 'capm-trade-card-title', 'WCA Environmental Envelope (−55 °C / +125 °C EOL / ±Tol / ±ESL)'));
        var wTbl = el('table', 'cheat-sheet-table');
        var wTh = document.createElement('thead');
        var wThr = document.createElement('tr');
        ['Corner Condition', 'Max |Z|', 'Freq', 'Margin', 'Status'].forEach(function (h) { wThr.appendChild(el('th', null, h)); });
        wTh.appendChild(wThr);
        wTbl.appendChild(wTh);
        var wTb = document.createElement('tbody');
        active.wca.corners.forEach(function (cn) {
          var rtr = document.createElement('tr');
          rtr.appendChild(el('td', null, cn.label));
          rtr.appendChild(el('td', null, formatOhms(cn.maxInBandZOhm)));
          rtr.appendChild(el('td', null, formatPdnFreqLabel(cn.maxFreqHz)));
          rtr.appendChild(el('td', null, (cn.marginDb >= 0 ? '+' : '') + cn.marginDb + ' dB'));
          var sTd = document.createElement('td');
          sTd.appendChild(el('span', 'capm-op-badge ' + (cn.compliant ? 'is-pass' : 'is-marginal'), cn.compliant ? 'PASS' : (cn.passFractionPct + '%')));
          rtr.appendChild(sTd);
          wTb.appendChild(rtr);
        });
        wTbl.appendChild(wTb);
        wcaCard.appendChild(wTbl);
        auditGrid.appendChild(wcaCard);
      }

      if (active.rippleAudit) {
        var ra = active.rippleAudit;
        var ripCard = el('div', 'capm-pdn-bom-box');
        ripCard.appendChild(el('h4', 'capm-trade-card-title', 'AC Ripple Sharing (' + ra.fSwKhz + ' kHz, ' + ra.iRippleArms + ' Arms) & Thermal / Surge Audit'));
        var rTbl = el('table', 'cheat-sheet-table');
        var rTh = document.createElement('thead');
        var rThr = document.createElement('tr');
        ['Tier PIN', 'Share %', 'I_rms / Unit', 'Loss', 'Body Temp'].forEach(function (h) { rThr.appendChild(el('th', null, h)); });
        rTh.appendChild(rThr);
        rTbl.appendChild(rTh);
        var rTb = document.createElement('tbody');
        ra.tiers.forEach(function (rt) {
          var rtr = document.createElement('tr');
          var pCell = document.createElement('td');
          pCell.appendChild(el('code', null, rt.pin));
          rtr.appendChild(pCell);
          rtr.appendChild(el('td', null, rt.sharePct + '% (' + rt.qty + '×)'));
          rtr.appendChild(el('td', null, rt.unitArms + ' A'));
          rtr.appendChild(el('td', null, rt.unitLossMw + ' mW'));
          var tCell = document.createElement('td');
          tCell.appendChild(el('span', 'capm-op-badge ' + (rt.thermalStatus === 'PASS' ? 'is-pass' : (rt.thermalStatus === 'MARGINAL' ? 'is-marginal' : 'is-fail')), rt.bodyTempC + ' °C'));
          rtr.appendChild(tCell);
          rTb.appendChild(rtr);
        });
        rTbl.appendChild(rTb);
        ripCard.appendChild(rTbl);
        if (ra.hoggingNote) ripCard.appendChild(el('div', 'capm-warn-item', 'ℹ Ripple Sharing: ' + ra.hoggingNote));
        ripCard.appendChild(el('div', ra.taSurgeStatus === 'SURGE ADVISORY' ? 'capm-warn-item' : 'capm-warn-ok', 'Ta Surge (' + ra.taSurgeStatus + '): ' + ra.taSurgeNote));
        auditGrid.appendChild(ripCard);
      }
      out.appendChild(auditGrid);

      if (mcResult) {
        var mcCard = el('div', 'capm-pdn-bom-box capm-pdn-mc-card');
        mcCard.id = 'capmPdnMcCard';
        var mcHead = el('div', 'capm-pdn-bom-head');
        mcHead.appendChild(el('h4', 'capm-trade-card-title', 'Statistical Monte Carlo PDN Yield & Tolerance Envelope (' + mcResult.runs + ' Runs · −55/+125 °C, ±10% Tol, ±15% Mount ESL)'));
        var mcToggle = el('div', 'capm-trade-probes');
        [500, 1000].forEach(function (nRuns) {
          var isActMc = (uiState.pdn.mcRuns || 500) === nRuns;
          var rb = el('button', 'precap-stage-btn' + (isActMc ? ' is-active' : ''), nRuns + ' Runs');
          rb.type = 'button';
          rb.setAttribute('data-pdn-mc-runs', String(nRuns));
          rb.addEventListener('click', function () {
            uiState.pdn.mcRuns = nRuns;
            renderPdnResultsOnly();
          });
          mcToggle.appendChild(rb);
        });
        mcHead.appendChild(mcToggle);
        mcCard.appendChild(mcHead);

        var mcBody = el('div', 'capm-pdn-mc-grid');
        var mcKpis = el('div', 'capm-pdn-mc-kpis');
        [
          ['Target Impedance Pass Yield', mcResult.passYieldPct + '% (' + mcResult.passCount + ' / ' + mcResult.runs + ' pass)'],
          ['P50 Median Peak |Z|', formatOhms(mcResult.p50MaxZOhm)],
          ['P95 Peak |Z|', formatOhms(mcResult.p95MaxZOhm)],
          ['P99 Statistical Worst |Z|', formatOhms(mcResult.p99MaxZOhm) + ' (' + (mcResult.p99MarginDb >= 0 ? '+' : '') + mcResult.p99MarginDb + ' dB)']
        ].forEach(function (kv) {
          var kc = el('div', 'capm-bom-kpi-card');
          kc.appendChild(el('span', 'capm-bom-kpi-lbl', kv[0]));
          kc.appendChild(el('strong', 'capm-bom-kpi-val', kv[1]));
          mcKpis.appendChild(kc);
        });
        mcBody.appendChild(mcKpis);

        // 10-bin Histogram SVG
        var hw = 540;
        var hh = 158;
        var hpL = 42;
        var hpR = 524;
        var hpT = 16;
        var hpB = 128;
        var hSvg = svgEl('svg', { viewBox: '0 0 ' + hw + ' ' + hh, class: 'capm-pdn-mc-hist', role: 'img', 'aria-label': 'Monte Carlo Peak Impedance Histogram' });
        hSvg.appendChild(svgEl('rect', { x: 0, y: 0, width: hw, height: hh, rx: 8, fill: '#0b1220' }));
        var maxCnt = Math.max.apply(null, mcResult.histogram.map(function (b) { return b.count; }).concat([1]));
        var hSlot = (hpR - hpL) / Math.max(1, mcResult.histogram.length);
        var minH = mcResult.histogram.length ? mcResult.histogram[0].loMohm : 0;
        var maxH = mcResult.histogram.length ? mcResult.histogram[mcResult.histogram.length - 1].hiMohm : 10;
        var zTgtM = res.zTargetOhm * 1000;

        mcResult.histogram.forEach(function (bin, bi) {
          var bxPos = hpL + bi * hSlot + 2;
          var bw = Math.max(8, hSlot - 4);
          var bh = Math.max(2, (bin.count / maxCnt) * (hpB - hpT - 8));
          var byPos = hpB - bh;
          var bar = svgEl('rect', {
            x: bxPos.toFixed(1), y: byPos.toFixed(1), width: bw.toFixed(1), height: bh.toFixed(1),
            rx: '2', fill: bin.exceedsTarget ? '#ef4444' : '#10b981', 'fill-opacity': '0.82'
          });
          bar.appendChild(svgEl('title', null, bin.loMohm + '–' + bin.hiMohm + ' mΩ: ' + bin.count + ' runs'));
          hSvg.appendChild(bar);
          if (bi % 2 === 0 || bi === mcResult.histogram.length - 1) {
            hSvg.appendChild(svgEl('text', { x: (bxPos + bw / 2).toFixed(1), y: hpB + 13, 'text-anchor': 'middle', 'font-size': '8', fill: '#94a3b8' }, bin.loMohm.toFixed(1)));
          }
        });
        if (zTgtM >= minH && zTgtM <= maxH && maxH > minH) {
          var ztX = +(hpL + ((zTgtM - minH) / (maxH - minH)) * (hpR - hpL)).toFixed(1);
          hSvg.appendChild(svgEl('line', { x1: ztX, y1: hpT, x2: ztX, y2: hpB, stroke: '#f87171', 'stroke-width': '1.6', 'stroke-dasharray': '4,3' }));
          hSvg.appendChild(svgEl('text', { x: Math.min(hpR - 36, Math.max(hpL + 28, ztX)), y: hpT + 9, 'text-anchor': 'middle', 'font-size': '8.2', 'font-weight': 'bold', fill: '#fca5a5' }, 'Z_target'));
        }
        hSvg.appendChild(svgEl('line', { x1: hpL, y1: hpB, x2: hpR, y2: hpB, stroke: 'rgba(148,163,184,0.45)', 'stroke-width': '1' }));
        hSvg.appendChild(svgEl('text', { x: hpL, y: hh - 5, 'font-size': '8', fill: '#94a3b8' }, 'Peak In-Band |Z| Distribution (mΩ) · Dashed violet on Bode = P99 Envelope'));
        mcBody.appendChild(hSvg);
        mcCard.appendChild(mcBody);
        out.appendChild(mcCard);
      }

      renderPdnSensitivitySection(baseSelected.id);
    }

    function applySweepPointSelection(pt, mode) {
      if (!pt) return;
      if (mode === 'mount_esl') {
        uiState.pdn.activePreset = '';
        uiState.pdn.mountEslNh = Number(pt.xVal) || 0.5;
        resetPdnWhatIfTweaks();
        syncPdnInputsFromState();
        renderPdnPresetBar();
        renderPdnResultsOnly();
      } else {
        uiState.pdn.bomOverrides = {};
        if (!pt.bulkPin) {
          uiState.pdn.bulkOverridePin = '';
          uiState.pdn.selectedStrategyId = 'all_ceramic';
        } else {
          uiState.pdn.bulkOverridePin = pt.bulkPin;
        }
        renderPdnResultsOnly();
      }
    }

    function renderPdnSensitivitySection(activeStrategyId) {
      var host = document.getElementById('capmPdnSweepBox');
      if (!host || !computePdnSensitivitySweep) return;
      host.textContent = '';

      var mode = uiState.pdn.sweepMode === 'bulk_cap' ? 'bulk_cap' : 'mount_esl';
      var sweep = computePdnSensitivitySweep(buildEffectivePdnRequest(), {
        mode: mode,
        strategyId: activeStrategyId || 'ascending_bulk',
        activeBulkPin: uiState.pdn.bulkOverridePin || ''
      });
      if (!sweep || !Array.isArray(sweep.points) || !sweep.points.length) return;

      var head = el('div', 'capm-pdn-bom-head');
      var hText = el('div', null);
      hText.appendChild(el('h4', 'capm-trade-card-title', 'Layout Sensitivity & Multi-Objective Pareto Sweep'));
      hText.appendChild(el('p', 'capm-pdn-strat-sub', 'Quantify Cap Count, Board Area (mm²), Mass & Max |Z| vs. Via Mount ESL or Bulk Capacitor Variant. Click any point or Apply button to adopt.'));
      head.appendChild(hText);

      var modeBar = el('div', 'capm-trade-probes');
      [
        { id: 'mount_esl', label: 'Mount ESL (0.15 → 1.0 nH)' },
        { id: 'bulk_cap', label: 'Bulk Cap Variant' }
      ].forEach(function (swm) {
        var act = mode === swm.id;
        var btn = el('button', 'precap-stage-btn' + (act ? ' is-active' : ''), swm.label);
        btn.type = 'button';
        btn.setAttribute('data-pdn-sweep-mode', swm.id);
        btn.setAttribute('aria-pressed', act ? 'true' : 'false');
        btn.addEventListener('click', function () {
          uiState.pdn.sweepMode = swm.id;
          renderPdnSensitivitySection(activeStrategyId);
        });
        modeBar.appendChild(btn);
      });
      head.appendChild(modeBar);
      host.appendChild(head);

      if (sweep.summaryNote) {
        host.appendChild(el('div', 'capm-pdn-sweep-note', 'ℹ ' + sweep.summaryNote));
      }

      var pts = sweep.points;
      var sGrid = el('div', 'capm-pdn-sweep-grid');

      // Chart 1: Sensitivity Bars (Caps + Area) & Max |Z| Curve
      var swCard = el('div', 'capm-pdn-sweep-card');
      swCard.appendChild(el('h5', 'capm-trade-card-title', mode === 'mount_esl' ? 'Mount ESL Sensitivity (Total Caps, Area mm² & Max |Z|)' : 'Bulk Cap Variant Sensitivity (Caps, Area mm² & Max |Z|)'));
      var w1 = 540;
      var h1 = 230;
      var pL1 = 44;
      var pR1 = 496;
      var pT1 = 18;
      var pB1 = 192;
      var swSvg = svgEl('svg', { viewBox: '0 0 ' + w1 + ' ' + h1, class: 'capm-pdn-sweep-svg', role: 'img', 'aria-label': 'PDN Layout Sensitivity Sweep Chart' });
      swSvg.appendChild(svgEl('rect', { x: 0, y: 0, width: w1, height: h1, rx: 8, fill: '#0b1220' }));

      var maxQty = Math.max.apply(null, pts.map(function (p) { return p.totalQty; }).concat([10]));
      var maxArea = Math.max.apply(null, pts.map(function (p) { return p.totalAreaMm2; }).concat([40]));
      var zTargetMohm = Math.max(0.1, sweep.zTargetOhm * 1000);
      var maxZMohm = Math.max.apply(null, pts.map(function (p) { return p.maxInBandZOhm * 1000; }).concat([zTargetMohm * 1.25]));

      [0, 0.5, 1].forEach(function (fr) {
        var yy = +(pB1 - fr * (pB1 - pT1)).toFixed(1);
        swSvg.appendChild(svgEl('line', { x1: pL1, y1: yy, x2: pR1, y2: yy, stroke: 'rgba(148,163,184,0.18)', 'stroke-width': '1' }));
        swSvg.appendChild(svgEl('text', { x: pL1 - 5, y: yy + 3.5, 'text-anchor': 'end', 'font-size': '8.5', fill: '#38bdf8' }, Math.round(fr * maxQty) + 'c'));
        swSvg.appendChild(svgEl('text', { x: pR1 + 5, y: yy + 3.5, 'text-anchor': 'start', 'font-size': '8.5', fill: '#fbbf24' }, Math.round(fr * maxZMohm) + 'mΩ'));
      });
      swSvg.appendChild(svgEl('rect', { x: pL1, y: pT1, width: pR1 - pL1, height: pB1 - pT1, fill: 'none', stroke: 'rgba(148,163,184,0.35)', 'stroke-width': '1' }));

      var zLineY = +(pB1 - Math.min(1, zTargetMohm / maxZMohm) * (pB1 - pT1)).toFixed(1);
      swSvg.appendChild(svgEl('line', { x1: pL1, y1: zLineY, x2: pR1, y2: zLineY, stroke: '#ef4444', 'stroke-width': '1.3', 'stroke-dasharray': '5,3' }));
      swSvg.appendChild(svgEl('text', { x: pR1 - 3, y: Math.max(pT1 + 10, zLineY - 4), 'text-anchor': 'end', 'font-size': '8.2', 'font-weight': 'bold', fill: '#fca5a5' }, 'Z_target = ' + formatOhms(sweep.zTargetOhm)));

      var slotW = (pR1 - pL1) / Math.max(1, pts.length);
      var barW = Math.min(16, Math.max(6, slotW * 0.24));
      var zTracePts = [];
      pts.forEach(function (pt, idx) {
        var cx = pL1 + slotW * (idx + 0.5);
        var slotX = pL1 + slotW * idx + 2;
        if (pt.isCurrent || (sweep.kneePoint && pt.index === sweep.kneePoint.index)) {
          swSvg.appendChild(svgEl('rect', {
            x: slotX.toFixed(1),
            y: pT1 + 2,
            width: Math.max(8, slotW - 4).toFixed(1),
            height: pB1 - pT1 - 4,
            rx: '4',
            fill: pt.isCurrent ? 'rgba(56, 189, 248, 0.12)' : 'rgba(16, 185, 129, 0.09)',
            stroke: pt.isCurrent ? 'rgba(56, 189, 248, 0.5)' : 'rgba(16, 185, 129, 0.4)',
            'stroke-width': '1'
          }));
        }
        var qH = Math.max(3, (pt.totalQty / maxQty) * (pB1 - pT1 - 6));
        var aH = Math.max(3, (pt.totalAreaMm2 / maxArea) * (pB1 - pT1 - 6));
        var b1 = svgEl('rect', {
          x: +(cx - barW - 1.5).toFixed(1), y: +(pB1 - qH).toFixed(1), width: barW.toFixed(1), height: qH.toFixed(1),
          rx: '2', fill: '#38bdf8', 'fill-opacity': '0.82', style: 'cursor:pointer'
        });
        var b2 = svgEl('rect', {
          x: +(cx + 1.5).toFixed(1), y: +(pB1 - aH).toFixed(1), width: barW.toFixed(1), height: aH.toFixed(1),
          rx: '2', fill: '#a78bfa', 'fill-opacity': '0.78', style: 'cursor:pointer'
        });
        var tipTxt = pt.xLabel + ' (' + pt.layoutTag + '): ' + pt.totalQty + ' caps · ' + pt.totalAreaMm2 + ' mm² · Max |Z| ' + formatOhms(pt.maxInBandZOhm);
        b1.appendChild(svgEl('title', null, tipTxt));
        b2.appendChild(svgEl('title', null, tipTxt));
        b1.addEventListener('click', function () { applySweepPointSelection(pt, mode); });
        b2.addEventListener('click', function () { applySweepPointSelection(pt, mode); });
        swSvg.appendChild(b1);
        swSvg.appendChild(b2);

        var zy = +(pB1 - Math.min(1, (pt.maxInBandZOhm * 1000) / maxZMohm) * (pB1 - pT1)).toFixed(1);
        zTracePts.push({ cx: +cx.toFixed(1), zy: zy, pt: pt, tip: tipTxt });
        var shortLbl = mode === 'mount_esl' ? pt.xLabel.replace(' nH', '') : pt.xLabel.split(' ')[0];
        swSvg.appendChild(svgEl('text', { x: cx.toFixed(1), y: pB1 + 13, 'text-anchor': 'middle', 'font-size': '8.2', fill: pt.isCurrent ? '#f8fafc' : '#94a3b8', 'font-weight': pt.isCurrent ? 'bold' : 'normal' }, shortLbl));
      });
      if (zTracePts.length > 1) {
        swSvg.appendChild(svgEl('polyline', {
          points: zTracePts.map(function (z) { return z.cx + ',' + z.zy; }).join(' '),
          fill: 'none', stroke: '#fbbf24', 'stroke-width': '2.1'
        }));
      }
      zTracePts.forEach(function (zp) {
        var dot = svgEl('circle', {
          cx: zp.cx, cy: zp.zy, r: '4.2',
          fill: zp.pt.compliant ? '#10b981' : '#f59e0b',
          stroke: '#0b1220', 'stroke-width': '1.3', style: 'cursor:pointer'
        });
        dot.appendChild(svgEl('title', null, zp.tip));
        dot.addEventListener('click', function () { applySweepPointSelection(zp.pt, mode); });
        swSvg.appendChild(dot);
      });
      swSvg.appendChild(svgEl('text', { x: pL1, y: h1 - 6, 'font-size': '8', fill: '#94a3b8' }, 'Blue = Caps · Violet = Area mm² · Gold Line = Max |Z| (mΩ)'));
      swCard.appendChild(swSvg);
      sGrid.appendChild(swCard);

      // Chart 2: Pareto Frontier (Board Area mm² vs Max In-Band |Z| mΩ)
      var prCard = el('div', 'capm-pdn-sweep-card');
      prCard.appendChild(el('h5', 'capm-trade-card-title', 'Pareto Trade Frontier (Board Area vs. Max |Z| · Gold Ring = Knee)'));
      var w2 = 460;
      var h2 = 230;
      var pL2 = 52;
      var pR2 = 440;
      var pT2 = 20;
      var pB2 = 192;
      var prSvg = svgEl('svg', { viewBox: '0 0 ' + w2 + ' ' + h2, class: 'capm-pdn-pareto-svg', role: 'img', 'aria-label': 'PDN Area vs Impedance Pareto Frontier' });
      prSvg.appendChild(svgEl('rect', { x: 0, y: 0, width: w2, height: h2, rx: 8, fill: '#0b1220' }));

      var minA = Math.min.apply(null, pts.map(function (p) { return p.totalAreaMm2; }));
      var maxA2 = Math.max.apply(null, pts.map(function (p) { return p.totalAreaMm2; }));
      var spanA = Math.max(10, (maxA2 - minA) || maxA2 * 0.3 || 10);
      var loA = Math.max(0, minA - spanA * 0.14);
      var hiA = maxA2 + spanA * 0.14;

      var allZ2 = pts.map(function (p) { return p.maxInBandZOhm * 1000; }).concat([zTargetMohm]);
      var minZ2 = Math.min.apply(null, allZ2) * 0.85;
      var maxZ2 = Math.max.apply(null, allZ2) * 1.12;
      if (maxZ2 <= minZ2) maxZ2 = minZ2 + 5;

      function px2(area) { return +(pL2 + ((area - loA) / (hiA - loA)) * (pR2 - pL2)).toFixed(1); }
      function py2(zMohm) { return +(pB2 - ((zMohm - minZ2) / (maxZ2 - minZ2)) * (pB2 - pT2)).toFixed(1); }

      [0, 0.5, 1].forEach(function (f) {
        var yy = +(pB2 - f * (pB2 - pT2)).toFixed(1);
        var zv = +(minZ2 + f * (maxZ2 - minZ2)).toFixed(1);
        prSvg.appendChild(svgEl('line', { x1: pL2, y1: yy, x2: pR2, y2: yy, stroke: 'rgba(148,163,184,0.18)', 'stroke-width': '1' }));
        prSvg.appendChild(svgEl('text', { x: pL2 - 6, y: yy + 3.5, 'text-anchor': 'end', 'font-size': '8.5', fill: '#94a3b8' }, zv + 'mΩ'));
        var xx = +(pL2 + f * (pR2 - pL2)).toFixed(1);
        var av = Math.round(loA + f * (hiA - loA));
        prSvg.appendChild(svgEl('line', { x1: xx, y1: pT2, x2: xx, y2: pB2, stroke: 'rgba(148,163,184,0.14)', 'stroke-width': '1' }));
        prSvg.appendChild(svgEl('text', { x: xx, y: pB2 + 13, 'text-anchor': 'middle', 'font-size': '8.5', fill: '#94a3b8' }, av + ' mm²'));
      });
      prSvg.appendChild(svgEl('rect', { x: pL2, y: pT2, width: pR2 - pL2, height: pB2 - pT2, fill: 'none', stroke: 'rgba(148,163,184,0.35)', 'stroke-width': '1' }));

      var ztY2 = py2(zTargetMohm);
      if (ztY2 >= pT2 && ztY2 <= pB2) {
        prSvg.appendChild(svgEl('line', { x1: pL2, y1: ztY2, x2: pR2, y2: ztY2, stroke: '#ef4444', 'stroke-width': '1.3', 'stroke-dasharray': '5,3' }));
        prSvg.appendChild(svgEl('text', { x: pR2 - 4, y: Math.max(pT2 + 10, ztY2 - 4), 'text-anchor': 'end', 'font-size': '8.2', 'font-weight': 'bold', fill: '#fca5a5' }, 'Z_target'));
      }

      if (sweep.paretoFrontier && sweep.paretoFrontier.length > 1) {
        prSvg.appendChild(svgEl('polyline', {
          points: sweep.paretoFrontier.map(function (pf) { return px2(pf.totalAreaMm2) + ',' + py2(pf.maxInBandZOhm * 1000); }).join(' '),
          fill: 'none', stroke: '#10b981', 'stroke-width': '1.8', 'stroke-dasharray': '4,3'
        }));
      }

      pts.forEach(function (pt) {
        var cx2 = px2(pt.totalAreaMm2);
        var cy2 = py2(pt.maxInBandZOhm * 1000);
        var isKnee = Boolean(sweep.kneePoint && pt.index === sweep.kneePoint.index);
        if (isKnee) {
          prSvg.appendChild(svgEl('circle', { cx: cx2, cy: cy2, r: '9', fill: 'none', stroke: '#fbbf24', 'stroke-width': '1.8' }));
        }
        var dot2 = svgEl('circle', {
          cx: cx2, cy: cy2, r: pt.isCurrent ? '6' : '5',
          fill: pt.compliant ? '#10b981' : '#f59e0b',
          stroke: pt.isCurrent ? '#ffffff' : '#0b1220',
          'stroke-width': pt.isCurrent ? '2' : '1.4',
          style: 'cursor:pointer'
        });
        dot2.appendChild(svgEl('title', null, pt.xLabel + ': ' + pt.totalQty + ' caps · ' + pt.totalAreaMm2 + ' mm² · Max |Z| ' + formatOhms(pt.maxInBandZOhm) + (pt.isParetoOptimal ? ' (Pareto Optimal)' : '')));
        dot2.addEventListener('click', function () { applySweepPointSelection(pt, mode); });
        prSvg.appendChild(dot2);
        prSvg.appendChild(svgEl('text', {
          x: Math.min(pR2 - 22, cx2 + 7), y: Math.max(pT2 + 9, cy2 - 5),
          'font-size': '7.8', fill: pt.isCurrent ? '#ffffff' : '#cbd5e1', 'font-weight': pt.isCurrent ? 'bold' : 'normal'
        }, mode === 'mount_esl' ? pt.xLabel.replace(' nH', 'nH') : pt.xLabel.split(' ')[0]));
      });
      prSvg.appendChild(svgEl('text', { x: pL2, y: h2 - 6, 'font-size': '8', fill: '#94a3b8' }, 'Green = PASS · Gold Ring = Pareto Knee · Dashed = Pareto Frontier'));
      prCard.appendChild(prSvg);
      sGrid.appendChild(prCard);
      host.appendChild(sGrid);

      // Compact Sensitivity & Pareto Table
      var tblWrap = el('div', 'table-wrap');
      var tbl = el('table', 'cheat-sheet-table capm-pdn-sweep-table');
      var thd = document.createElement('thead');
      var thr = document.createElement('tr');
      ['Sweep Point', 'Layout / Part', 'Caps', 'Area (mm²)', 'Mass / Max H', 'Max |Z|', 'Status', 'Action'].forEach(function (h) {
        thr.appendChild(el('th', null, h));
      });
      thd.appendChild(thr);
      tbl.appendChild(thd);

      var tb = document.createElement('tbody');
      pts.forEach(function (pt) {
        var tr = document.createElement('tr');
        if (pt.isCurrent) tr.classList.add('is-selected-row');
        var isKnee = Boolean(sweep.kneePoint && pt.index === sweep.kneePoint.index);

        var ptTd = document.createElement('td');
        ptTd.appendChild(document.createTextNode(pt.xLabel + ' '));
        if (isKnee) {
          ptTd.appendChild(el('span', 'capm-trade-score-pill', 'PARETO KNEE'));
        } else if (pt.isParetoOptimal) {
          ptTd.appendChild(el('span', 'capm-op-badge is-pass', 'Pareto'));
        }
        tr.appendChild(ptTd);

        tr.appendChild(el('td', null, pt.layoutTag));
        tr.appendChild(el('td', null, String(pt.totalQty)));
        tr.appendChild(el('td', null, String(pt.totalAreaMm2)));
        tr.appendChild(el('td', null, (pt.totalMassG != null ? pt.totalMassG : 0) + ' g · ' + (pt.maxHeightMm != null ? pt.maxHeightMm : 0) + ' mm'));
        tr.appendChild(el('td', null, formatOhms(pt.maxInBandZOhm)));
        var stTd = document.createElement('td');
        stTd.appendChild(el('span', 'capm-op-badge ' + (pt.compliant ? 'is-pass' : 'is-marginal'), pt.compliant ? ('PASS (' + (pt.marginDb >= 0 ? '+' : '') + pt.marginDb + ' dB)') : (pt.passFractionPct + '%')));
        tr.appendChild(stTd);

        var actTd = document.createElement('td');
        var apBtn = el('button', pt.isCurrent ? 'saved-link-add' : 'export-button', pt.isCurrent ? 'Active' : 'Apply');
        apBtn.type = 'button';
        apBtn.setAttribute('data-pdn-sweep-apply', String(pt.index));
        apBtn.addEventListener('click', function () {
          applySweepPointSelection(pt, mode);
        });
        actTd.appendChild(apBtn);
        tr.appendChild(actTd);
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      tblWrap.appendChild(tbl);
      host.appendChild(tblWrap);
    }

    function renderPdnSection() {
      syncPdnInputsFromState();
      renderPdnPresetBar();
      renderPdnSpecBar();
      renderPdnTradeControls();
      renderPdnResultsOnly();
      renderPdnMultiRailSection();
    }

    function applyDecodedPdnOverrides(decoded) {
      if (!decoded || typeof decoded !== 'object') return false;
      uiState.pdn.activePreset = '';
      if (decoded.pathOpts) {
        uiState.pdn.pathOpts = Object.assign({}, uiState.pdn.pathOpts, decoded.pathOpts);
      }
      if (decoded.stackup) {
        uiState.pdn.stackup = Object.assign({}, uiState.pdn.stackup, decoded.stackup);
      }
      if (decoded.weights) {
        uiState.pdn.weights = Object.assign({}, uiState.pdn.weights, decoded.weights);
      }
      [
        'railV', 'ripplePct', 'deltaIA', 'fMinKhz', 'fMaxMhz', 'mountEslNh',
        'tier', 'allowTantalum', 'multiSourceOnly', 'showWca', 'includeFullPath',
        'weightPreset', 'stepRiseNs', 'fSwKhz', 'iRippleArms', 'ambientC', 'sourceLoopOhm'
      ].forEach(function (k) {
        if (decoded[k] !== undefined) uiState.pdn[k] = decoded[k];
      });
      uiState.pdn.allowedSpecs = normalizeAllowedSpecs(decoded.allowedSpecs, decoded.allowTantalum);
      uiState.pdn.allowTantalum = Boolean(uiState.pdn.allowedSpecs['55365'] || uiState.pdn.allowedSpecs['32700']);
      if (Array.isArray(decoded.boardRails)) {
        uiState.pdn.boardRails = decoded.boardRails.map(function (r) { return Object.assign({}, r); });
        savePdnBoardRailsToStorage(uiState.pdn.boardRails);
      }
      uiState.pdn.selectedStrategyId = '';
      resetPdnWhatIfTweaks();
      renderPdnSection();
      return true;
    }

    function applyPdnHashParam(token) {
      if (!decodePdnHashParams) return false;
      var decoded = decodePdnHashParams(token);
      if (!decoded) return false;
      return applyDecodedPdnOverrides(decoded);
    }

    function bindPdnDomEvents() {
      function bindPdnControl(id, evt, handler) {
        var node = document.getElementById(id);
        if (!node) return;
        node.addEventListener(evt, function () {
          uiState.pdn.activePreset = '';
          resetPdnWhatIfTweaks();
          handler(node);
          renderPdnPresetBar();
          renderPdnResultsOnly();
        });
      }
      bindPdnControl('capmPdnRailV', 'input', function (n) { uiState.pdn.railV = Math.max(0.5, Number(n.value) || 1); });
      bindPdnControl('capmPdnRipplePct', 'input', function (n) { uiState.pdn.ripplePct = Math.max(0.1, Number(n.value) || 3); });
      bindPdnControl('capmPdnCurrentA', 'input', function (n) { uiState.pdn.deltaIA = Math.max(0.05, Number(n.value) || 1); });
      bindPdnControl('capmPdnFminKhz', 'input', function (n) { uiState.pdn.fMinKhz = Math.max(0.5, Number(n.value) || 10); });
      bindPdnControl('capmPdnFmaxMhz', 'input', function (n) { uiState.pdn.fMaxMhz = Math.max(0.5, Number(n.value) || 100); });
      bindPdnControl('capmPdnMountEsl', 'input', function (n) { uiState.pdn.mountEslNh = Math.max(0, Number(n.value) || 0); });
      bindPdnControl('capmPdnTier', 'change', function (n) { uiState.pdn.tier = n.value || 'space_l1'; });
      bindPdnControl('capmPdnAllowTa', 'change', function (n) {
        var checked = Boolean(n.checked);
        uiState.pdn.allowTantalum = checked;
        uiState.pdn.allowedSpecs = normalizeAllowedSpecs(uiState.pdn.allowedSpecs, true);
        uiState.pdn.allowedSpecs['55365'] = checked;
        uiState.pdn.allowedSpecs['32700'] = checked;
        renderPdnSpecBar();
        renderPdnMultiRailSection();
      });
      bindPdnControl('capmPdnMulti', 'change', function (n) { uiState.pdn.multiSourceOnly = Boolean(n.checked); });

      var pdnWcaChk = document.getElementById('capmPdnShowWca');
      if (pdnWcaChk) {
        pdnWcaChk.addEventListener('change', function () {
          uiState.pdn.showWca = Boolean(pdnWcaChk.checked);
          renderPdnResultsOnly();
        });
      }
      var pdnMcChk = document.getElementById('capmPdnShowMc');
      if (pdnMcChk) {
        pdnMcChk.addEventListener('change', function () {
          uiState.pdn.showMc = Boolean(pdnMcChk.checked);
          renderPdnResultsOnly();
        });
      }
      var pdnFullPathChk = document.getElementById('capmPdnFullPath');
      if (pdnFullPathChk) {
        pdnFullPathChk.addEventListener('change', function () {
          uiState.pdn.includeFullPath = Boolean(pdnFullPathChk.checked);
          renderPdnResultsOnly();
        });
      }

      ['capmPdnPlaneMil', 'capmPdnViaStyle', 'capmPdnStubMm', 'capmPdnViaPitchMm'].forEach(function (id) {
        var node = document.getElementById(id);
        if (!node) return;
        node.addEventListener(node.tagName === 'SELECT' ? 'change' : 'input', function () {
          if (id === 'capmPdnPlaneMil') uiState.pdn.stackup.planeDistMil = Math.max(1, Number(node.value) || 5);
          else if (id === 'capmPdnViaStyle') uiState.pdn.stackup.viaStyle = node.value || 'single_side';
          else if (id === 'capmPdnStubMm') uiState.pdn.stackup.stubMm = Math.max(0, Number(node.value) || 0);
          else if (id === 'capmPdnViaPitchMm') uiState.pdn.stackup.viaPitchMm = Math.max(0.3, Number(node.value) || 1.6);
          updatePdnStackupReadout();
        });
      });
      var applyEslBtn = document.getElementById('capmPdnApplyEslBtn');
      if (applyEslBtn) {
        applyEslBtn.addEventListener('click', function () {
          var est = updatePdnStackupReadout();
          uiState.pdn.mountEslNh = est.mountEslNh;
          var mInput = document.getElementById('capmPdnMountEsl');
          if (mInput) mInput.value = String(est.mountEslNh);
          resetPdnWhatIfTweaks();
          renderPdnResultsOnly();
        });
      }

      function bindPdnAdvInput(id, handler) {
        var node = document.getElementById(id);
        if (!node) return;
        node.addEventListener('input', function () {
          handler(node);
          renderPdnResultsOnly();
        });
      }
      bindPdnAdvInput('capmPdnVrmR0', function (n) { uiState.pdn.pathOpts.vrmR0Mohm = Math.max(0.2, Number(n.value) || 3); });
      bindPdnAdvInput('capmPdnVrmL', function (n) { uiState.pdn.pathOpts.vrmLoutNh = Math.max(5, Number(n.value) || 180); });
      bindPdnAdvInput('capmPdnPlaneC', function (n) { uiState.pdn.pathOpts.planeCapNf = Math.max(0, Number(n.value) || 0); });
      bindPdnAdvInput('capmPdnDieC', function (n) { uiState.pdn.pathOpts.dieCapNf = Math.max(0, Number(n.value) || 0); });
      bindPdnAdvInput('capmPdnPkgL', function (n) { uiState.pdn.pathOpts.pkgEslNh = Math.max(0.02, Number(n.value) || 0.15); });
      bindPdnAdvInput('capmPdnStepRiseNs', function (n) { uiState.pdn.stepRiseNs = Math.max(0.5, Number(n.value) || 10); });
      bindPdnAdvInput('capmPdnFswKhz', function (n) { uiState.pdn.fSwKhz = Math.max(10, Number(n.value) || 500); });
      bindPdnAdvInput('capmPdnRippleA', function (n) { uiState.pdn.iRippleArms = Math.max(0.05, Number(n.value) || 1.2); });
      bindPdnAdvInput('capmPdnAmbC', function (n) { uiState.pdn.ambientC = Number(n.value) || 85; });
      bindPdnAdvInput('capmPdnSourceLoopOhm', function (n) { uiState.pdn.sourceLoopOhm = Math.max(0.005, Number(n.value) || 0.15); });

      // #4 PDN Workspace JSON Save/Load & Shareable Deep-Link Copy
      var saveJsonBtn = document.getElementById('capmPdnSaveJsonBtn');
      if (saveJsonBtn && serializePdnWorkspaceJson) {
        saveJsonBtn.addEventListener('click', function () {
          var jsonStr = serializePdnWorkspaceJson(uiState.pdn);
          downloadAsset(jsonStr, 'application/json;charset=utf-8;', 'pdn-workspace-' + uiState.pdn.railV + 'V.json', saveJsonBtn, '✓ Saved JSON');
        });
      }
      var loadJsonBtn = document.getElementById('capmPdnLoadJsonBtn');
      var loadJsonInput = document.getElementById('capmPdnLoadJsonInput');
      if (loadJsonBtn && loadJsonInput && parsePdnWorkspaceJson) {
        loadJsonBtn.addEventListener('click', function () {
          loadJsonInput.value = '';
          loadJsonInput.click();
        });
        loadJsonInput.addEventListener('change', function () {
          var file = loadJsonInput.files && loadJsonInput.files[0];
          if (!file || typeof FileReader === 'undefined') return;
          var reader = new FileReader();
          reader.onload = function () {
            var res = parsePdnWorkspaceJson(String(reader.result || ''));
            if (res.ok && res.state) {
              applyDecodedPdnOverrides(res.state);
              loadJsonBtn.textContent = '✓ Loaded JSON';
              setTimeout(function () { loadJsonBtn.textContent = 'Load JSON'; }, 1500);
            } else {
              loadJsonBtn.textContent = 'Invalid JSON';
              setTimeout(function () { loadJsonBtn.textContent = 'Load JSON'; }, 1800);
            }
          };
          reader.readAsText(file);
        });
      }
      var copyLinkBtn = document.getElementById('capmPdnCopyLinkBtn');
      if (copyLinkBtn && encodePdnHashParams) {
        copyLinkBtn.addEventListener('click', function () {
          var token = encodePdnHashParams(uiState.pdn);
          var newHash = '#tab=capmatrix&sub=trade&pdn=' + encodeURIComponent(token);
          try {
            if (typeof history !== 'undefined' && history.replaceState) {
              history.replaceState(null, '', newHash);
            } else if (typeof window !== 'undefined' && window.location) {
              window.location.hash = newHash;
            }
          } catch (err) {
            if (typeof window !== 'undefined' && window.location) {
              window.location.hash = newHash;
            }
          }
          var fullUrl = (typeof window !== 'undefined' && window.location) ? window.location.href : newHash;
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(fullUrl).catch(function () {});
          }
          copyLinkBtn.textContent = '✓ Link Copied';
          setTimeout(function () { copyLinkBtn.textContent = 'Copy Shareable Link'; }, 1500);
        });
      }
    }

    return {
      formatPdnFreqLabel: formatPdnFreqLabel,
      syncPdnInputsFromState: syncPdnInputsFromState,
      updatePdnStackupReadout: updatePdnStackupReadout,
      buildEffectivePdnRequest: buildEffectivePdnRequest,
      resetPdnWhatIfTweaks: resetPdnWhatIfTweaks,
      applyPdnPreset: applyPdnPreset,
      renderPdnPresetBar: renderPdnPresetBar,
      renderPdnTradeControls: renderPdnTradeControls,
      renderPdnMultiRailSection: renderPdnMultiRailSection,
      renderPdnResultsOnly: renderPdnResultsOnly,
      renderPdnSection: renderPdnSection,
      loadPdnBoardRailsFromStorage: loadPdnBoardRailsFromStorage,
      savePdnBoardRailsToStorage: savePdnBoardRailsToStorage,
      applyPdnHashParam: applyPdnHashParam,
      bindPdnDomEvents: bindPdnDomEvents
    };
  }

  var api = {
    formatPdnFreqLabel: formatPdnFreqLabel,
    createPdnUiController: createPdnUiController
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.CapPdnUi = api;
})(typeof window !== 'undefined' ? window : globalThis);
