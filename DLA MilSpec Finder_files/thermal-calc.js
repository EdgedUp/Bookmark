/*
 * DLA MilSpec Finder — Microcircuit Thermal Resistance & Junction Temperature Workbench
 * Models JEDEC JESD51 / TI SPRA953 / SLVA462 / MIL-STD-883 TM 1012 thermal metrics:
 * Psi_JT, Psi_JB, Theta_JA, Theta_JC(top), Theta_JC(bot), Theta_JB, thermal via arrays, and parallel 2R networks.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ThermalCalc = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  var THERMAL_PRESETS = [
    {
      id: 'htssop16_pp',
      name: 'TI PowerPAD HTSSOP-16 (Buck Converter)',
      thetaJa: 38.0,
      thetaJcTop: 24.0,
      thetaJcBot: 2.1,
      thetaJb: 19.0,
      psiJt: 0.8,
      psiJb: 18.5,
      powerW: 2.2,
      tMaxC: 150,
      padAreaMm2: 12.0,
      note: 'Exposed bottom thermal pad conducts ~85% of heat into internal PCB planes.'
    },
    {
      id: 'qfn24_ep',
      name: 'QFN-24 Exposed Pad (LDO / Switcher)',
      thetaJa: 34.0,
      thetaJcTop: 28.0,
      thetaJcBot: 1.8,
      thetaJb: 12.0,
      psiJt: 0.4,
      psiJb: 11.6,
      powerW: 1.8,
      tMaxC: 150,
      padAreaMm2: 10.2,
      note: 'Ultra-low Psi_JT (0.4 °C/W) because minimal heat exits the plastic top.'
    },
    {
      id: 'sot23_5',
      name: 'SOT-23-5 Small Logic / LDO',
      thetaJa: 205.0,
      thetaJcTop: 95.0,
      thetaJcBot: 45.0,
      thetaJb: 52.0,
      psiJt: 18.0,
      psiJb: 50.0,
      powerW: 0.35,
      tMaxC: 125,
      padAreaMm2: 2.0,
      note: 'No exposed thermal pad; heat exits primarily through copper leads into PCB.'
    },
    {
      id: 'cdfp24_qmlv',
      name: 'QML-V CDFP-24 Hermetic Ceramic Flatpack',
      thetaJa: 68.0,
      thetaJcTop: 16.0,
      thetaJcBot: 11.0,
      thetaJb: 22.0,
      psiJt: 2.5,
      psiJb: 20.0,
      powerW: 1.4,
      tMaxC: 150,
      padAreaMm2: 45.0,
      note: 'Alumina ceramic body spreads heat well; bottom thermal strap/pad key for vacuum.'
    },
    {
      id: 'ccga256_space',
      name: 'Spaceflight CCGA-256 FPGA (Top Strap)',
      thetaJa: 16.0,
      thetaJcTop: 1.2,
      thetaJcBot: 4.8,
      thetaJb: 5.4,
      psiJt: 0.3,
      psiJb: 5.1,
      powerW: 6.5,
      tMaxC: 125,
      padAreaMm2: 180.0,
      note: 'Flip-chip / cavity-down with lid conduction path; parallel top strap + board cooling.'
    },
    {
      id: 'd2pak_pwr',
      name: 'TO-263 / D2PAK Power Regulator',
      thetaJa: 42.0,
      thetaJcTop: 32.0,
      thetaJcBot: 1.1,
      thetaJb: 16.0,
      psiJt: 1.6,
      psiJb: 15.4,
      powerW: 3.0,
      tMaxC: 150,
      padAreaMm2: 65.0,
      note: 'Large copper tab (Theta_JC(bot) = 1.1 °C/W) dominates conduction into PCB copper.'
    }
  ];

  var DERATING_TIERS = {
    l1: { id: 'l1', label: 'NASA EEE-INST-002 Level 1 (Space)', maxCapC: 110, offsetC: 40 },
    l2: { id: 'l2', label: 'NASA EEE-INST-002 Level 2 (Space)', maxCapC: 115, offsetC: 30 },
    comm: { id: 'comm', label: 'Commercial / Datasheet T_J(max)', maxCapC: 200, offsetC: 0 }
  };

  function num(val, fallback) {
    var n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  /**
   * Computes single-via and parallel array thermal resistance (°C/W) for plated-through copper vias.
   */
  function computeThermalViaArrayR(viaCount, drillMm, platingUm, pcbThicknessMm) {
    var count = Math.max(1, Math.round(num(viaCount, 9)));
    var dMm = Math.max(0.1, num(drillMm, 0.3));
    var tMm = Math.max(0.005, num(platingUm, 25) / 1000);
    var lMm = Math.max(0.2, num(pcbThicknessMm, 1.6));
    var effectiveT = Math.min(tMm, dMm / 2);
    // Copper barrel cross-section area in m^2: pi * (d - t) * t * 1e-6
    var areaM2 = Math.PI * (dMm - effectiveT) * effectiveT * 1e-6;
    var lengthM = lMm * 1e-3;
    var kCu = 385; // W/(m*K)
    var singleViaR = lengthM / (kCu * Math.max(areaM2, 1e-12));
    var arrayR = singleViaR / count;
    return {
      viaCount: count,
      singleViaR: +singleViaR.toFixed(2),
      arrayR: +arrayR.toFixed(2)
    };
  }

  function computeDeratingLimit(tMaxC, tierId) {
    var tier = DERATING_TIERS[tierId] || DERATING_TIERS.l1;
    var offsetLimit = tMaxC - tier.offsetC;
    return {
      tier: tier,
      limitC: Math.min(tier.maxCapC, offsetLimit)
    };
  }

  /**
   * Evaluates Junction Temperature (T_J), NASA derating margin, and comparative traps across 4 modes.
   */
  function computeThermalMetrics(cfg) {
    cfg = cfg || {};
    var mode = cfg.mode || 'psi_jt';
    var powerW = Math.max(0.01, num(cfg.powerW, 2.2));
    var tMaxC = Math.max(85, num(cfg.tMaxC, 150));
    var tierId = cfg.tierId || 'l1';

    var thetaJa = Math.max(0.1, num(cfg.thetaJa, 38.0));
    var thetaJcTop = Math.max(0.1, num(cfg.thetaJcTop, 24.0));
    var thetaJcBot = Math.max(0.05, num(cfg.thetaJcBot, 2.1));
    var thetaJb = Math.max(0.1, num(cfg.thetaJb, 19.0));
    var psiJt = Math.max(0.05, num(cfg.psiJt, 0.8));
    var psiJb = Math.max(0.1, num(cfg.psiJb, 18.5));

    var tTopC = num(cfg.tTopC, 82.0);
    var tBoardC = num(cfg.tBoardC, 72.0);
    var tAmbC = num(cfg.tAmbC, 55.0);
    var tSinkC = num(cfg.tSinkC, 65.0);

    var rSolderBase = Math.max(0.05, num(cfg.rSolderBase, 0.35));
    var voidPct = Math.max(0, Math.min(85, num(cfg.voidPct, 10)));
    var viaRes = computeThermalViaArrayR(cfg.viaCount, cfg.viaDrillMm, cfg.viaPlatingUm, cfg.pcbThicknessMm);
    var timThickMm = Math.max(0, num(cfg.timThickMm, 0.25));
    var timK = Math.max(0.2, num(cfg.timK, 3.0));
    var padAreaMm2 = Math.max(1, num(cfg.padAreaMm2, 12.0));

    var rTopHeatsink = Math.max(0.2, num(cfg.rTopHeatsink, 8.0));
    var rBoardToSink = Math.max(0.2, num(cfg.rBoardToSink, 10.0));

    var tjC = 0;
    var rEffective = 0;
    var refBaseC = 0;
    var comparisonLabel = '';
    var comparisonTjC = 0;
    var errorDeltaC = 0;
    var stages = [];
    var topHeatPct = 0;
    var boardHeatPct = 100;
    var equationText = '';
    var noteText = '';

    if (mode === 'psi_jt') {
      tjC = tTopC + powerW * psiJt;
      rEffective = psiJt;
      refBaseC = tTopC;
      comparisonTjC = tTopC + powerW * thetaJcTop;
      errorDeltaC = +(comparisonTjC - tjC).toFixed(1);
      comparisonLabel = 'Naïve θ_JC(top) Trap';
      equationText = 'T_J = T_T (' + tTopC.toFixed(1) + ' °C) + P (' + powerW.toFixed(2) + ' W) × Ψ_JT (' + psiJt.toFixed(2) + ' °C/W) = ' + tjC.toFixed(1) + ' °C';
      noteText = 'Using θ_JC(top) (' + thetaJcTop.toFixed(1) + ' °C/W) without a top heatsink overpredicts T_J by +' + errorDeltaC.toFixed(1) + ' °C (' + comparisonTjC.toFixed(1) + ' °C)!';
      stages = [
        { label: 'Measured Top Case (T_T)', deltaC: tTopC, rCperW: 0, color: '#38bdf8' },
        { label: 'Die-to-Top Drop (P × Ψ_JT)', deltaC: +(powerW * psiJt).toFixed(2), rCperW: psiJt, color: '#10b981' }
      ];
    } else if (mode === 'psi_jb') {
      tjC = tBoardC + powerW * psiJb;
      rEffective = psiJb;
      refBaseC = tBoardC;
      comparisonTjC = tAmbC + powerW * thetaJa;
      errorDeltaC = +(comparisonTjC - tjC).toFixed(1);
      comparisonLabel = 'Naïve θ_JA (T_A=' + tAmbC.toFixed(0) + '°C)';
      equationText = 'T_J = T_B (' + tBoardC.toFixed(1) + ' °C) + P (' + powerW.toFixed(2) + ' W) × Ψ_JB (' + psiJb.toFixed(2) + ' °C/W) = ' + tjC.toFixed(1) + ' °C';
      noteText = 'Ψ_JB anchors T_J to actual measured PCB copper (<1 mm from lead), avoiding JEDEC still-air θ_JA assumptions.';
      stages = [
        { label: 'Measured Board Edge (T_B)', deltaC: tBoardC, rCperW: 0, color: '#38bdf8' },
        { label: 'Die-to-Board Drop (P × Ψ_JB)', deltaC: +(powerW * psiJb).toFixed(2), rCperW: psiJb, color: '#10b981' }
      ];
    } else if (mode === 'bottom_conduction') {
      var rSolder = +(rSolderBase / (1 - voidPct / 100)).toFixed(3);
      var rVias = viaRes.arrayR;
      var rTim = +((timThickMm * 1e-3) / (timK * (padAreaMm2 * 1e-6))).toFixed(3);
      rEffective = +(thetaJcBot + rSolder + rVias + rTim).toFixed(3);
      tjC = tSinkC + powerW * rEffective;
      refBaseC = tSinkC;
      comparisonTjC = tAmbC + powerW * thetaJa;
      errorDeltaC = +(tjC - comparisonTjC).toFixed(1);
      comparisonLabel = 'vs. Still-Air θ_JA';
      equationText = 'T_J = T_sink (' + tSinkC.toFixed(1) + ' °C) + P (' + powerW.toFixed(2) + ' W) × R_stack (' + rEffective.toFixed(2) + ' °C/W) = ' + tjC.toFixed(1) + ' °C';
      noteText = 'Conduction stackup (valid in vacuum/space): θ_JC(bot) ' + thetaJcBot.toFixed(2) + ' + Solder ' + rSolder.toFixed(2) + ' (' + voidPct + '% void) + ' + viaRes.viaCount + ' Vias ' + rVias.toFixed(2) + ' + TIM ' + rTim.toFixed(2) + ' °C/W.';
      stages = [
        { label: 'Chassis / Coldplate (T_sink)', deltaC: tSinkC, rCperW: 0, color: '#64748b' },
        { label: 'TIM / Gap Pad', deltaC: +(powerW * rTim).toFixed(2), rCperW: rTim, color: '#38bdf8' },
        { label: 'Thermal Via Array (' + viaRes.viaCount + '×)', deltaC: +(powerW * rVias).toFixed(2), rCperW: rVias, color: '#a78bfa' },
        { label: 'Solder Joint (' + voidPct + '% void)', deltaC: +(powerW * rSolder).toFixed(2), rCperW: rSolder, color: '#f59e0b' },
        { label: 'Package θ_JC(bot)', deltaC: +(powerW * thetaJcBot).toFixed(2), rCperW: thetaJcBot, color: '#ef4444' }
      ];
    } else {
      // parallel_2r: Top Heatsink Path (θ_JC(top) + R_top_hs) || Board Path (θ_JB + R_board_to_sink)
      var rTopPath = +(thetaJcTop + rTopHeatsink).toFixed(3);
      var rBotPath = +(thetaJb + rBoardToSink).toFixed(3);
      rEffective = +((rTopPath * rBotPath) / (rTopPath + rBotPath)).toFixed(3);
      topHeatPct = +((rBotPath / (rTopPath + rBotPath)) * 100).toFixed(1);
      boardHeatPct = +(100 - topHeatPct).toFixed(1);
      tjC = tSinkC + powerW * rEffective;
      refBaseC = tSinkC;
      comparisonTjC = tSinkC + powerW * rBotPath;
      errorDeltaC = +(comparisonTjC - tjC).toFixed(1);
      comparisonLabel = 'Board-Only Savings';
      equationText = 'R_eff = (' + rTopPath.toFixed(1) + ' || ' + rBotPath.toFixed(1) + ') = ' + rEffective.toFixed(2) + ' °C/W → T_J = ' + tjC.toFixed(1) + ' °C';
      noteText = 'With a top heatsink attached, ' + topHeatPct.toFixed(1) + '% of heat exits the top and ' + boardHeatPct.toFixed(1) + '% exits the board (Ψ_JT is invalid here; use θ_JC(top) + R_hs || θ_JB + R_pcb).';
      stages = [
        { label: 'Sink / Chassis Base (T_sink)', deltaC: tSinkC, rCperW: 0, color: '#64748b' },
        { label: 'Parallel 2-R Network Drop', deltaC: +(powerW * rEffective).toFixed(2), rCperW: rEffective, color: '#10b981' }
      ];
    }

    var derate = computeDeratingLimit(tMaxC, tierId);
    var marginC = +(derate.limitC - tjC).toFixed(1);
    var disposition = marginC >= 10 ? 'PASS' : (marginC >= 0 ? 'MARGINAL' : 'FAIL');
    var pMaxAllowableW = rEffective > 0
      ? +Math.max(0, (derate.limitC - refBaseC) / rEffective).toFixed(2)
      : 0;

    return {
      mode: mode,
      tjC: +tjC.toFixed(1),
      rEffective: +rEffective.toFixed(2),
      deratingLimitC: +derate.limitC.toFixed(1),
      deratingLabel: derate.tier.label,
      marginC: marginC,
      disposition: disposition,
      pMaxAllowableW: pMaxAllowableW,
      comparisonLabel: comparisonLabel,
      comparisonTjC: +comparisonTjC.toFixed(1),
      errorDeltaC: errorDeltaC,
      topHeatPct: topHeatPct,
      boardHeatPct: boardHeatPct,
      viaArray: viaRes,
      stages: stages,
      equationText: equationText,
      noteText: noteText
    };
  }

  function buildThermalSummaryMarkdown(cfg, res) {
    return [
      '## Microcircuit Thermal Assessment (' + (cfg.presetName || 'Custom Package') + ')',
      '- **Method**: `' + res.mode + '`',
      '- **Equation**: ' + res.equationText,
      '- **Estimated Junction Temp (T_J)**: **' + res.tjC + ' °C**',
      '- **Derating Limit (' + res.deratingLabel + ')**: ' + res.deratingLimitC + ' °C (Margin: ' + (res.marginC >= 0 ? '+' : '') + res.marginC + ' °C → **' + res.disposition + '**)',
      '- **Max Allowable Power at Current Base Temp**: ' + res.pMaxAllowableW + ' W',
      '- **Engineering Note**: ' + res.noteText
    ].join('\n');
  }

  function mountThermalCalculator(container) {
    if (!container) return;
    container.replaceChildren();

    var state = Object.assign({
      mode: 'psi_jt',
      tierId: 'l1',
      tTopC: 82.0,
      tBoardC: 72.0,
      tAmbC: 55.0,
      tSinkC: 65.0,
      rSolderBase: 0.35,
      voidPct: 10,
      viaCount: 9,
      viaDrillMm: 0.30,
      viaPlatingUm: 25,
      pcbThicknessMm: 1.6,
      timThickMm: 0.25,
      timK: 3.0,
      rTopHeatsink: 8.0,
      rBoardToSink: 10.0
    }, THERMAL_PRESETS[0]);
    state.presetName = THERMAL_PRESETS[0].name;

    var wrap = document.createElement('div');
    wrap.className = 'dpam-calc-card';

    var headBar = document.createElement('div');
    headBar.className = 'capm-finder-head-bar';
    var headText = document.createElement('div');
    var headH4 = document.createElement('h4');
    headH4.textContent = 'Interactive Microcircuit Thermal Resistance & Junction Temp Workbench';
    var headSub = document.createElement('span');
    headSub.textContent = 'Compare Ψ_JT, Ψ_JB, vacuum θ_JC(bot) via/void stackups, and 2-R parallel top-heatsink networks against NASA EEE-INST-002.';
    headText.appendChild(headH4);
    headText.appendChild(headSub);
    headBar.appendChild(headText);
    wrap.appendChild(headBar);

    // Top row: Preset & Derating Tier
    var topBar = document.createElement('div');
    topBar.className = 'capm-finder-controls';

    function makeSelect(labelText, options, initVal, onChange) {
      var lbl = document.createElement('label');
      lbl.className = 'precap-field';
      var sp = document.createElement('span');
      sp.textContent = labelText;
      var sel = document.createElement('select');
      options.forEach(function (opt) {
        var o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if (opt.value === initVal) o.selected = true;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () { onChange(sel.value); });
      lbl.appendChild(sp);
      lbl.appendChild(sel);
      return { el: lbl, select: sel };
    }

    function makeNumInput(labelText, key, step, minVal, maxVal) {
      var lbl = document.createElement('label');
      lbl.className = 'precap-field';
      var sp = document.createElement('span');
      sp.textContent = labelText;
      var inp = document.createElement('input');
      inp.type = 'number';
      inp.step = String(step || 0.1);
      if (minVal !== undefined) inp.min = String(minVal);
      if (maxVal !== undefined) inp.max = String(maxVal);
      inp.value = String(state[key]);
      inp.addEventListener('input', function () {
        var v = parseFloat(inp.value);
        if (Number.isFinite(v)) {
          state[key] = v;
          update();
        }
      });
      lbl.appendChild(sp);
      lbl.appendChild(inp);
      return { el: lbl, input: inp };
    }

    var modeBar = document.createElement('div');
    modeBar.className = 'tutorial-delta-filters';
    var MODES = [
      { id: 'psi_jt', label: '1. Lab Top-Case (Ψ_JT vs θ_JC)' },
      { id: 'psi_jb', label: '2. Board Temp (Ψ_JB vs θ_JA)' },
      { id: 'bottom_conduction', label: '3. Vacuum Conduction Stackup' },
      { id: 'parallel_2r', label: '4. Top Heatsink + Board (2-R Parallel)' }
    ];

    var modeInputsWrap = document.createElement('div');
    modeInputsWrap.className = 'capm-finder-controls';

    var presetCtrl = makeSelect(
      'Package Preset',
      THERMAL_PRESETS.map(function (p) { return { value: p.id, label: p.name }; }),
      state.id,
      function (val) {
        var p = THERMAL_PRESETS.find(function (x) { return x.id === val; });
        if (!p) return;
        state.id = p.id;
        state.presetName = p.name;
        state.thetaJa = p.thetaJa;
        state.thetaJcTop = p.thetaJcTop;
        state.thetaJcBot = p.thetaJcBot;
        state.thetaJb = p.thetaJb;
        state.psiJt = p.psiJt;
        state.psiJb = p.psiJb;
        state.powerW = p.powerW;
        state.tMaxC = p.tMaxC;
        state.padAreaMm2 = p.padAreaMm2;
        rebuildModeInputs();
        update();
      }
    );

    var tierCtrl = makeSelect(
      'Derating Standard',
      [
        { value: 'l1', label: DERATING_TIERS.l1.label },
        { value: 'l2', label: DERATING_TIERS.l2.label },
        { value: 'comm', label: DERATING_TIERS.comm.label }
      ],
      state.tierId,
      function (val) {
        state.tierId = val;
        update();
      }
    );

    topBar.appendChild(presetCtrl.el);
    topBar.appendChild(tierCtrl.el);
    wrap.appendChild(topBar);
    wrap.appendChild(modeBar);
    wrap.appendChild(modeInputsWrap);

    var kpiGrid = document.createElement('div');
    kpiGrid.className = 'mlcc-kpi-strip';
    var eqBanner = document.createElement('div');
    eqBanner.className = 'dpam-rationale-box';
    var noteBanner = document.createElement('div');
    noteBanner.className = 'dpam-rationale-box';

    var svgWrap = document.createElement('div');
    svgWrap.className = 'dpam-visual-card';

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'export-button';
    copyBtn.style.marginTop = '10px';
    copyBtn.textContent = 'Copy Thermal Summary (Markdown)';
    copyBtn.addEventListener('click', function () {
      var res = computeThermalMetrics(state);
      var md = buildThermalSummaryMarkdown(state, res);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(md);
      }
      copyBtn.textContent = 'Copied!';
      window.setTimeout(function () { copyBtn.textContent = 'Copy Thermal Summary (Markdown)'; }, 1400);
    });

    wrap.appendChild(kpiGrid);
    wrap.appendChild(eqBanner);
    wrap.appendChild(noteBanner);
    wrap.appendChild(svgWrap);
    wrap.appendChild(copyBtn);
    container.appendChild(wrap);

    function rebuildModeInputs() {
      modeInputsWrap.replaceChildren();
      modeInputsWrap.appendChild(makeNumInput('Power P (W)', 'powerW', 0.1, 0.01, 50).el);
      modeInputsWrap.appendChild(makeNumInput('Max T_J (°C)', 'tMaxC', 5, 85, 200).el);
      if (state.mode === 'psi_jt') {
        modeInputsWrap.appendChild(makeNumInput('Measured Top T_T (°C)', 'tTopC', 1, -55, 150).el);
        modeInputsWrap.appendChild(makeNumInput('Ψ_JT (°C/W)', 'psiJt', 0.1, 0.05, 50).el);
        modeInputsWrap.appendChild(makeNumInput('θ_JC(top) (°C/W)', 'thetaJcTop', 0.5, 0.1, 150).el);
      } else if (state.mode === 'psi_jb') {
        modeInputsWrap.appendChild(makeNumInput('Board Edge T_B (°C)', 'tBoardC', 1, -55, 150).el);
        modeInputsWrap.appendChild(makeNumInput('Ψ_JB (°C/W)', 'psiJb', 0.2, 0.1, 100).el);
        modeInputsWrap.appendChild(makeNumInput('Ambient T_A (°C)', 'tAmbC', 1, -55, 125).el);
        modeInputsWrap.appendChild(makeNumInput('θ_JA (°C/W)', 'thetaJa', 1, 1, 300).el);
      } else if (state.mode === 'bottom_conduction') {
        modeInputsWrap.appendChild(makeNumInput('Coldplate T_sink (°C)', 'tSinkC', 1, -55, 125).el);
        modeInputsWrap.appendChild(makeNumInput('θ_JC(bot) (°C/W)', 'thetaJcBot', 0.1, 0.05, 60).el);
        modeInputsWrap.appendChild(makeNumInput('Thermal Vias (qty)', 'viaCount', 1, 1, 64).el);
        modeInputsWrap.appendChild(makeNumInput('Solder Void (%)', 'voidPct', 2, 0, 80).el);
        modeInputsWrap.appendChild(makeNumInput('TIM Thick (mm)', 'timThickMm', 0.05, 0, 3).el);
        modeInputsWrap.appendChild(makeNumInput('TIM k (W/m·K)', 'timK', 0.5, 0.2, 20).el);
      } else {
        modeInputsWrap.appendChild(makeNumInput('Sink / Chassis T (°C)', 'tSinkC', 1, -55, 125).el);
        modeInputsWrap.appendChild(makeNumInput('θ_JC(top) (°C/W)', 'thetaJcTop', 0.5, 0.1, 150).el);
        modeInputsWrap.appendChild(makeNumInput('Top Heatsink R (°C/W)', 'rTopHeatsink', 0.5, 0.2, 60).el);
        modeInputsWrap.appendChild(makeNumInput('θ_JB (°C/W)', 'thetaJb', 0.5, 0.1, 100).el);
        modeInputsWrap.appendChild(makeNumInput('Board-to-Sink R (°C/W)', 'rBoardToSink', 0.5, 0.2, 60).el);
      }
    }

    function renderModes() {
      modeBar.replaceChildren();
      MODES.forEach(function (m) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'export-button tutorial-delta-pill' + (state.mode === m.id ? ' is-active' : '');
        b.textContent = m.label;
        b.addEventListener('click', function () {
          state.mode = m.id;
          renderModes();
          rebuildModeInputs();
          update();
        });
        modeBar.appendChild(b);
      });
    }

    function renderSvg(res) {
      svgWrap.replaceChildren();
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 640 165');
      svg.setAttribute('class', 'dpam-step-svg');

      var bg = document.createElementNS(SVG_NS, 'rect');
      bg.setAttribute('x', '0');
      bg.setAttribute('y', '0');
      bg.setAttribute('width', '640');
      bg.setAttribute('height', '165');
      bg.setAttribute('rx', '6');
      bg.setAttribute('fill', '#0f172a');
      svg.appendChild(bg);

      var title = document.createElementNS(SVG_NS, 'text');
      title.setAttribute('x', '12');
      title.setAttribute('y', '20');
      title.setAttribute('font-size', '12');
      title.setAttribute('font-weight', '700');
      title.setAttribute('fill', '#e2e8f0');
      title.textContent = 'Temperature Stackup vs. Derating Limit (' + res.deratingLimitC + ' °C)';
      svg.appendChild(title);

      var maxScale = Math.max(res.deratingLimitC + 25, res.tjC + 15, res.comparisonTjC + 10, 150);
      var barX = 12;
      var barW = 610;
      var scaleX = function (temp) { return barX + (Math.max(0, temp) / maxScale) * barW; };

      // Stacked stages bar
      var curT = 0;
      res.stages.forEach(function (st, idx) {
        var x1 = scaleX(curT);
        curT += st.deltaC;
        var x2 = scaleX(curT);
        var w = Math.max(2, x2 - x1);
        var rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', x1.toFixed(1));
        rect.setAttribute('y', '40');
        rect.setAttribute('width', w.toFixed(1));
        rect.setAttribute('height', '28');
        rect.setAttribute('fill', st.color);
        rect.setAttribute('rx', idx === 0 ? '3' : '0');
        svg.appendChild(rect);
      });

      // Derating vertical marker
      var limX = scaleX(res.deratingLimitC);
      var limLine = document.createElementNS(SVG_NS, 'line');
      limLine.setAttribute('x1', limX.toFixed(1));
      limLine.setAttribute('y1', '32');
      limLine.setAttribute('x2', limX.toFixed(1));
      limLine.setAttribute('y2', '82');
      limLine.setAttribute('stroke', '#ef4444');
      limLine.setAttribute('stroke-width', '2');
      limLine.setAttribute('stroke-dasharray', '4 3');
      svg.appendChild(limLine);

      var limTxt = document.createElementNS(SVG_NS, 'text');
      limTxt.setAttribute('x', Math.min(540, limX + 4).toFixed(1));
      limTxt.setAttribute('y', '93');
      limTxt.setAttribute('font-size', '10');
      limTxt.setAttribute('font-weight', '700');
      limTxt.setAttribute('fill', '#ef4444');
      limTxt.textContent = 'Limit ' + res.deratingLimitC + ' °C';
      svg.appendChild(limTxt);

      // Legend rows
      res.stages.forEach(function (st, idx) {
        var y = 112 + (idx % 3) * 16;
        var x = idx < 3 ? 12 : 325;
        var dot = document.createElementNS(SVG_NS, 'rect');
        dot.setAttribute('x', String(x));
        dot.setAttribute('y', String(y - 9));
        dot.setAttribute('width', '10');
        dot.setAttribute('height', '10');
        dot.setAttribute('rx', '2');
        dot.setAttribute('fill', st.color);
        svg.appendChild(dot);

        var lbl = document.createElementNS(SVG_NS, 'text');
        lbl.setAttribute('x', String(x + 15));
        lbl.setAttribute('y', String(y));
        lbl.setAttribute('font-size', '10.5');
        lbl.setAttribute('fill', '#e2e8f0');
        lbl.textContent = st.label + ': ' + st.deltaC.toFixed(1) + ' °C' + (st.rCperW ? ' (' + st.rCperW.toFixed(2) + ' °C/W)' : '');
        svg.appendChild(lbl);
      });

      svgWrap.appendChild(svg);
    }

    function update() {
      var res = computeThermalMetrics(state);
      saveThermalSnapshot(state, res);
      kpiGrid.replaceChildren();
      var cards = [
        { k: 'Estimated T_J', v: res.tjC + ' °C', sub: 'Eff. R = ' + res.rEffective + ' °C/W', cls: '' },
        { k: 'Derating Margin', v: (res.marginC >= 0 ? '+' : '') + res.marginC + ' °C', sub: res.disposition + ' (Limit ' + res.deratingLimitC + ' °C)', cls: res.disposition === 'PASS' ? 'is-pass' : 'is-fail' },
        { k: 'Max Power @ Base T', v: res.pMaxAllowableW + ' W', sub: 'Before exceeding limit', cls: '' },
        { k: res.comparisonLabel, v: res.comparisonTjC + ' °C', sub: 'Δ = ' + (res.errorDeltaC >= 0 ? '+' : '') + res.errorDeltaC + ' °C', cls: Math.abs(res.errorDeltaC) >= 10 ? 'is-fail' : '' }
      ];
      cards.forEach(function (c) {
        var d = document.createElement('div');
        d.className = 'mlcc-kpi';
        var s = document.createElement('span');
        s.textContent = c.k;
        var st = document.createElement('strong');
        if (c.cls) st.className = c.cls;
        st.textContent = c.v;
        var sm = document.createElement('small');
        sm.textContent = c.sub;
        d.appendChild(s);
        d.appendChild(st);
        d.appendChild(sm);
        kpiGrid.appendChild(d);
      });
      eqBanner.textContent = res.equationText;
      noteBanner.className = 'dpam-rationale-box ' + (res.disposition === 'PASS' ? 'is-pass' : 'is-fail');
      noteBanner.textContent = res.noteText;
      renderSvg(res);
    }

    renderModes();
    rebuildModeInputs();
    update();
  }

  var THERMAL_SNAPSHOT_KEY = 'dla_thermal_snapshot_v1';
  var latestThermalSnapshot = null;

  function saveThermalSnapshot(st, res) {
    var snap = {
      hasData: true,
      presetName: st.presetName || st.id || 'Package',
      mode: st.mode || 'psi_jt',
      powerW: st.powerW,
      tAmbientC: st.tAmbientC,
      tMaxC: st.tMaxC,
      tjC: res.tjC,
      marginC: res.marginC,
      deratingLimitC: res.deratingLimitC,
      disposition: res.disposition,
      rEffective: res.rEffective,
      updatedAt: new Date().toISOString()
    };
    latestThermalSnapshot = snap;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(THERMAL_SNAPSHOT_KEY, JSON.stringify(snap));
      } catch (e) { /* quota ignore */ }
    }
    return snap;
  }

  function getDossierSnapshot() {
    if (latestThermalSnapshot) return latestThermalSnapshot;
    if (typeof localStorage !== 'undefined') {
      try {
        var raw = localStorage.getItem(THERMAL_SNAPSHOT_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.hasData) return parsed;
        }
      } catch (e) { /* ignore */ }
    }
    return { hasData: false };
  }

  var api = {
    THERMAL_PRESETS: THERMAL_PRESETS,
    DERATING_TIERS: DERATING_TIERS,
    computeThermalViaArrayR: computeThermalViaArrayR,
    computeThermalMetrics: computeThermalMetrics,
    buildThermalSummaryMarkdown: buildThermalSummaryMarkdown,
    getDossierSnapshot: getDossierSnapshot,
    mountThermalCalculator: mountThermalCalculator
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    (typeof window !== 'undefined' ? window : globalThis).ThermalCalc = api;
  }
  return api;
}));
