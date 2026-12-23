/*
 * Live 3D Current Density, Step Coverage & DPA Cross-Section Lab — UI Engine (v2).
 * Full wirebond-to-silicon macro view + conformal DPA cross-section view,
 * projected 3D layer labels, calibrated J colorbar, vertical path profile, and quiz.
 * Zero innerHTML sinks, zero external CDNs, 100% file:// compatible.
 */
(function (root) {
  'use strict';

  var Data = root && root.CurrentDensity3dData;
  var GL = root && root.CurrentDensity3dWebGL;
  var Solver = root && root.CurrentDensity3dSolver;
  var WorkerRef = root && root.CurrentDensity3dWorker;
  var Common = root && root.Lab3dCommon;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function init() {
    var mount = document.getElementById('cd3dRoot');
    if (!mount || !Data) return;

    if (Common && typeof Common.initThemeToggle === 'function') {
      Common.initThemeToggle('cd3dThemeToggle');
    } else {
      var tb = document.getElementById('cd3dThemeToggle');
      if (tb) {
        tb.addEventListener('click', function () {
          var cur = document.documentElement.getAttribute('data-theme') || 'dark';
          var next = cur === 'light' ? 'dark' : 'light';
          document.documentElement.setAttribute('data-theme', next);
          tb.textContent = next === 'light' ? '🌙 Lab Dark' : '☀️ Lab Light';
        });
      }
    }

    var defEx = Data.EXAMPLES[0];
    var visInit = { pkg: true, bondwire: true };
    Data.STACK_LAYERS.forEach(function (ly) { visInit[ly.id] = true; });

    var initView = 'macro';
    try {
      var qv = new URLSearchParams(root.location ? root.location.search : '').get('view');
      if (qv === 'fulldie' || qv === 'cross' || qv === 'macro' || qv === 'sem') initView = qv;
    } catch (_e) {}

    var state = {
      tab: 'tutorials',
      tutIdx: 0,
      stepIdx: 0,
      viewMode: initView,
      fullDieThinSite: 'trunk_step',
      fullDieThinSites: ['trunk_step'],
      semPeelPct: 100,
      semBlendPct: 0,
      dielectricOpacity: 0.28,
      semCut: { u1: 0.12, v1: 0.32, u2: 0.88, v2: 0.32 },
      showLabels: true,
      showStreamlines: true,
      exampleId: defEx.id,
      presetLabel: defEx.shortName,
      metalId: defEx.metalId,
      currentMa: defEx.currentMa,
      widthUm: defEx.widthUm,
      thickUm: defEx.thickUm,
      stepCovPct: defEx.stepCovPct,
      stepAngleDeg: 78,
      voidPct: defEx.voidPct,
      tempC: defEx.tempC,
      viaCount: defEx.viaCount,
      via2Count: 4,
      ild0Um: 0.6,
      ild1Um: 0.9,
      ild2Um: 1.0,
      metalWidthScale: 1.0,
      lineLengthUm: 40,
      dRRcrit: 0.20,
      targetLifeHrs: 87600,
      grainMode: 'poly',
      waveformMode: 'dc',
      dutyPct: 50,
      freqHz: 1000,
      explodePct: 0,
      cutPct: 68,
      playing: true,
      heatMode: 'j',
      faMode: 'cad',
      showCalipers: false,
      caliperClass: 'S',
      caliperLog: [],
      calipers: { nomTop: 126, nomBot: 148, stepL: 214, stepR: 224 },
      faultType: 'none',
      emAgePct: 0,
      splitCompare: false,
      splitPos: 0.5,
      compareMetalId: 'cu_dam',
      highlightStageId: '',
      faZoom: 1,
      debugScenarioId: '',
      debugReveal: false,
      debugHintTier: 0,
      debugGuessSite: 'trunk_step',
      debugGuessMechanism: 'Step Coverage Thinning',
      debugScore: null,
      debugSteps: { se: false, obirch: false, cut: false, calipers: false },
      dpaStage: 'intact',
      polishBevelDeg: 0,
      selectedProbe: null,
      hoverProbe: null,
      blindCaseIdx: -1,
      forensicCause: 'Step Shadowing',
      forensicVerdict: 'REJECT',
      forensicResult: null,
      mcSeed: 2018,
      mcCorner: 'typical',
      mcCornerResult: null,
      mcWorstCorner: null,
      mcAngleSigmaDeg: 4.0,
      mcThickSigmaPct: 6.0,
      mcViaRSigmaPct: 12.0,
      covSigmaPct: 7.5,
      tempSigmaC: 8.0,
      voidSigmaPct: 5.0,
      widthSigmaPct: 5.0,
      mcResult: null,
      mcMode: 'ready',
      invResult: null,
      calText: '150, 1.0, 12000\n175, 1.0, 4200\n150, 2.0, 3000\n200, 2.0, 480',
      calStatus: '',
      eaOverrideEv: null,
      nOverride: null,
      a0Override: null,
      tcrOverride: null,
      blechCritOverride: null,
      pinnedScenarioA: null,
      visibleLayers: visInit,
      quizAns: {}
    };

    var cam = { yawDeg: -22, tiltDeg: 66, dist: 315, panX: 0, panY: 0 };
    var camTarget = { yawDeg: -22, tiltDeg: 66, dist: 315, panX: 0, panY: 0 };

    function setCamPreset(preset, instant) {
      var dst = instant ? cam : camTarget;
      if (state.viewMode === 'sem') {
        if (preset === 'iso') { dst.yawDeg = -14; dst.tiltDeg = 32; dst.dist = 285; dst.panX = 0; dst.panY = 4; }
        else if (preset === 'cross') { dst.yawDeg = 0; dst.tiltDeg = 68; dst.dist = 265; dst.panX = 0; dst.panY = 6; }
        else if (preset === 'step') { dst.yawDeg = 0; dst.tiltDeg = 8; dst.dist = 185; dst.panX = 12; dst.panY = 4; }
        else { dst.yawDeg = 0; dst.tiltDeg = 4; dst.dist = 290; dst.panX = 0; dst.panY = 4; }
      } else if (state.viewMode === 'fulldie') {
        if (preset === 'top') { dst.yawDeg = 0; dst.tiltDeg = 4; dst.dist = 345; dst.panX = 0; dst.panY = 0; }
        else if (preset === 'cross') { dst.yawDeg = 0; dst.tiltDeg = 68; dst.dist = 335; dst.panX = 0; dst.panY = 2; }
        else if (preset === 'step') { dst.yawDeg = -12; dst.tiltDeg = 52; dst.dist = 225; dst.panX = -18; dst.panY = 6; }
        else { dst.yawDeg = -18; dst.tiltDeg = 56; dst.dist = 355; dst.panX = 0; dst.panY = 4; }
      } else if (preset === 'cross') { dst.yawDeg = 0; dst.tiltDeg = 84; dst.dist = state.viewMode === 'macro' ? 305 : 235; dst.panX = 0; dst.panY = 4; }
      else if (preset === 'top') { dst.yawDeg = 0; dst.tiltDeg = 6; dst.dist = 335; dst.panX = 0; dst.panY = 0; }
      else if (preset === 'step') { dst.yawDeg = -10; dst.tiltDeg = 76; dst.dist = 195; dst.panX = 12; dst.panY = 10; }
      else { dst.yawDeg = -22; dst.tiltDeg = 66; dst.dist = state.viewMode === 'macro' ? 320 : 255; dst.panX = 0; dst.panY = 0; }
      if (instant) {
        camTarget.yawDeg = cam.yawDeg; camTarget.tiltDeg = cam.tiltDeg;
        camTarget.dist = cam.dist; camTarget.panX = cam.panX; camTarget.panY = cam.panY;
      }
    }

    function focusStageIn3D(stageId) {
      var presets = {
        vdd_wire: { yawDeg: -38, tiltDeg: 58, dist: 215, panX: 52, panY: 8 },
        pad_neck: { yawDeg: -22, tiltDeg: 48, dist: 195, panX: 38, panY: 4 },
        trunk_step: { yawDeg: -10, tiltDeg: 46, dist: 185, panX: 24, panY: 4 },
        logic_m2: { yawDeg: 4, tiltDeg: 42, dist: 195, panX: -4, panY: 6 },
        sram_via: { yawDeg: -8, tiltDeg: 40, dist: 185, panX: -6, panY: -2 },
        analog_bus: { yawDeg: 6, tiltDeg: 44, dist: 195, panX: -10, panY: -14 },
        output_m1: { yawDeg: 24, tiltDeg: 48, dist: 195, panX: -40, panY: 4 },
        vss_wire: { yawDeg: 38, tiltDeg: 58, dist: 215, panX: -52, panY: 8 }
      };
      var p = presets[stageId];
      if (!p) return;
      camTarget.yawDeg = p.yawDeg; camTarget.tiltDeg = p.tiltDeg;
      camTarget.dist = p.dist; camTarget.panX = p.panX; camTarget.panY = p.panY;
    }

    function applyExample(exId) {
      var ex = Data.getExampleById(exId);
      state.exampleId = ex.id;
      state.presetLabel = ex.shortName;
      state.metalId = ex.metalId;
      state.currentMa = ex.currentMa;
      state.widthUm = ex.widthUm;
      state.thickUm = ex.thickUm;
      state.stepCovPct = ex.stepCovPct;
      state.voidPct = ex.voidPct;
      state.tempC = ex.tempC;
      state.viaCount = ex.viaCount;
      state.faultType = 'none';
      state.emAgePct = 0;
      state.explodePct = ex.explodePct != null ? ex.explodePct : 0;
      state.cutPct = ex.cutPct != null ? Math.max(42, ex.cutPct) : 68;
      setCamPreset(ex.camPreset || 'iso');
    }

    mount.replaceChildren();
    var layout = el('div', 'cd3d-layout');
    var stageCol = el('div', 'cd3d-stage-col');
    var consoleCol = el('div', 'cd3d-console-col');

    var hud = el('div', 'cd3d-hud');
    stageCol.appendChild(hud);

    var cWrap = el('div', 'cd3d-canvas-wrap');
    var canvas = document.createElement('canvas');
    canvas.id = 'cd3dCanvas';
    canvas.className = 'cd3d-canvas';
    canvas.width = 760;
    canvas.height = 500;
    var hudCanvas = document.createElement('canvas');
    hudCanvas.id = 'cd3dHudCanvas';
    hudCanvas.className = 'cd3d-hud-canvas';
    hudCanvas.width = 760;
    hudCanvas.height = 500;
    var probeCard = el('div', 'cd3d-probe-card');
    probeCard.id = 'cd3dProbeCard';
    probeCard.hidden = true;
    cWrap.appendChild(canvas);
    cWrap.appendChild(hudCanvas);
    cWrap.appendChild(probeCard);
    stageCol.appendChild(cWrap);

    var dock = el('div', 'cd3d-dock');
    var fullDieBtn = el('button', 'cd3d-btn', '🧩 Full Die');
    fullDieBtn.id = 'cd3dFullDieBtn';
    fullDieBtn.type = 'button';
    var semBtn = el('button', 'cd3d-btn', '🔬 SE SEM (Top)');
    semBtn.id = 'cd3dSemBtn';
    semBtn.type = 'button';
    var macroBtn = el('button', 'cd3d-btn is-active', '🔬 Die + Wirebond');
    macroBtn.id = 'cd3dMacroBtn';
    macroBtn.type = 'button';
    var crossBtn = el('button', 'cd3d-btn', '📐 DPA Cross-Section');
    crossBtn.id = 'cd3dCrossBtn';
    crossBtn.type = 'button';
    var fullDieCardRef = null;
    var peelWrapRef = null;
    var blendWrapRef = null;
    var glassWrapRef = null;
    function syncViewBtns() {
      fullDieBtn.classList.toggle('is-active', state.viewMode === 'fulldie');
      semBtn.classList.toggle('is-active', state.viewMode === 'sem');
      macroBtn.classList.toggle('is-active', state.viewMode === 'macro');
      crossBtn.classList.toggle('is-active', state.viewMode === 'cross');
      if (fullDieCardRef) fullDieCardRef.hidden = state.viewMode !== 'fulldie';
      if (peelWrapRef) peelWrapRef.hidden = (state.viewMode !== 'sem' && state.viewMode !== 'fulldie');
      if (blendWrapRef) blendWrapRef.hidden = state.viewMode !== 'sem';
      if (glassWrapRef) glassWrapRef.hidden = state.viewMode !== 'fulldie';
    }
    fullDieBtn.addEventListener('click', function () {
      state.viewMode = 'fulldie';
      state.splitCompare = false;
      splitBtn.classList.remove('is-active');
      splitWrap.hidden = true;
      syncViewBtns(); setCamPreset('iso');
      updateLiveOnly();
    });
    semBtn.addEventListener('click', function () {
      state.viewMode = 'sem';
      state.splitCompare = false;
      splitBtn.classList.remove('is-active');
      splitWrap.hidden = true;
      syncViewBtns(); setCamPreset('top');
      updateLiveOnly();
    });
    macroBtn.addEventListener('click', function () {
      state.viewMode = 'macro'; state.cutPct = 68; cutSlider.value = '68';
      syncViewBtns(); setCamPreset('iso');
    });
    crossBtn.addEventListener('click', function () {
      state.viewMode = 'cross'; state.cutPct = 50; cutSlider.value = '50';
      syncViewBtns(); setCamPreset('cross');
    });
    dock.appendChild(fullDieBtn);
    dock.appendChild(semBtn);
    dock.appendChild(macroBtn);
    dock.appendChild(crossBtn);
    var peelWrap = el('label', 'cd3d-slider-grp');
    peelWrap.id = 'cd3dPeelWrap';
    peelWrap.title = 'Fade top M2/M3 metal to reveal buried oxide step & Poly/M1 underneath';
    peelWrap.appendChild(el('span', null, 'Peel'));
    var peelSlider = document.createElement('input');
    peelSlider.id = 'cd3dPeelSlider';
    peelSlider.type = 'range'; peelSlider.min = '10'; peelSlider.max = '100'; peelSlider.value = String(state.semPeelPct);
    peelSlider.addEventListener('input', function () {
      state.semPeelPct = Number(peelSlider.value);
      if (typeof drawCrossSection === 'function') drawCrossSection(Data.computeMetrics(state));
    });
    peelWrap.appendChild(peelSlider);
    peelWrapRef = peelWrap;
    dock.appendChild(peelWrap);
    var blendWrap = el('label', 'cd3d-slider-grp');
    blendWrap.id = 'cd3dBlendWrap';
    blendWrap.title = 'Blend 0% Realistic SE SEM micrograph ↔ 100% Educational Current Map';
    blendWrap.appendChild(el('span', null, 'Map'));
    var blendSlider = document.createElement('input');
    blendSlider.id = 'cd3dBlendSlider';
    blendSlider.type = 'range'; blendSlider.min = '0'; blendSlider.max = '100'; blendSlider.value = String(state.semBlendPct || 0);
    blendSlider.addEventListener('input', function () { state.semBlendPct = Number(blendSlider.value); });
    blendWrap.appendChild(blendSlider);
    blendWrapRef = blendWrap;
    dock.appendChild(blendWrap);
    var glassWrap = el('label', 'cd3d-slider-grp');
    glassWrap.id = 'cd3dGlassWrap';
    glassWrap.title = 'Adjust SiO2/SiN dielectric opacity (0% = full etch back to bare metal)';
    glassWrap.appendChild(el('span', null, 'Glass'));
    var glassSlider = document.createElement('input');
    glassSlider.id = 'cd3dGlassSlider';
    glassSlider.type = 'range'; glassSlider.min = '0'; glassSlider.max = '80'; glassSlider.value = String(Math.round((state.dielectricOpacity != null ? state.dielectricOpacity : 0.28) * 100));
    glassSlider.addEventListener('input', function () { state.dielectricOpacity = Number(glassSlider.value) / 100; });
    glassWrap.appendChild(glassSlider);
    glassWrapRef = glassWrap;
    dock.appendChild(glassWrap);
    syncViewBtns();

    [
      { id: 'iso', lbl: 'Iso' },
      { id: 'cross', lbl: 'Front' },
      { id: 'top', lbl: 'Top' },
      { id: 'step', lbl: 'Step' }
    ].forEach(function (pr) {
      var b = el('button', 'cd3d-btn', pr.lbl);
      b.type = 'button';
      b.addEventListener('click', function () { setCamPreset(pr.id); });
      dock.appendChild(b);
    });

    var lblBtn = el('button', 'cd3d-btn is-active', 'Labels');
    lblBtn.type = 'button';
    lblBtn.addEventListener('click', function () {
      state.showLabels = !state.showLabels;
      lblBtn.classList.toggle('is-active', state.showLabels);
    });
    dock.appendChild(lblBtn);

    var heatBtn = el('button', 'cd3d-btn', '🔥 ΔT');
    heatBtn.id = 'cd3dHeatBtn';
    heatBtn.type = 'button';
    heatBtn.title = 'Toggle Joule self-heating (ΔT) thermal view';
    heatBtn.addEventListener('click', function () {
      state.heatMode = state.heatMode === 'thermal' ? 'j' : 'thermal';
      heatBtn.classList.toggle('is-active', state.heatMode === 'thermal');
      updateLiveOnly();
    });
    dock.appendChild(heatBtn);

    var splitWrap = el('label', 'cd3d-slider-grp cd3d-split-bar');
    splitWrap.hidden = true;
    splitWrap.appendChild(el('span', null, 'Vs'));
    var cmpSel = document.createElement('select');
    cmpSel.id = 'cd3dCompareSelect';
    cmpSel.style.fontSize = '10px';
    cmpSel.style.padding = '1px 3px';
    [['baseline', 'Conformal 86%'], ['al_si', 'Al-1%Si'], ['al_cu', 'Al-0.5%Cu'], ['cu_dam', 'Cu Damascene'], ['au_mmic', 'Au MMIC']].forEach(function (pair) {
      var op = document.createElement('option');
      op.value = pair[0]; op.textContent = pair[1];
      if (state.compareMetalId === pair[0]) op.selected = true;
      cmpSel.appendChild(op);
    });
    cmpSel.addEventListener('change', function () { state.compareMetalId = cmpSel.value; updateLiveOnly(); });
    splitWrap.appendChild(cmpSel);
    splitWrap.appendChild(el('span', null, 'Div'));
    var splitSlider = document.createElement('input');
    splitSlider.type = 'range'; splitSlider.min = '15'; splitSlider.max = '85'; splitSlider.value = '50';
    splitSlider.addEventListener('input', function () { state.splitPos = Number(splitSlider.value) / 100; });
    splitWrap.appendChild(splitSlider);

    var splitBtn = el('button', 'cd3d-btn', '◧ Split');
    splitBtn.id = 'cd3dSplitBtn';
    splitBtn.type = 'button';
    splitBtn.title = 'Side-by-side trade study comparison';
    splitBtn.addEventListener('click', function () {
      state.splitCompare = !state.splitCompare;
      splitBtn.classList.toggle('is-active', state.splitCompare);
      splitWrap.hidden = !state.splitCompare;
    });
    dock.appendChild(splitBtn);

    var playBtn = el('button', 'cd3d-btn is-active', '⏸ Flow');
    playBtn.type = 'button';
    playBtn.addEventListener('click', function () {
      state.playing = !state.playing;
      playBtn.classList.toggle('is-active', state.playing);
      playBtn.textContent = state.playing ? '⏸ Flow' : '▶ Flow';
    });
    dock.appendChild(playBtn);

    var snapBtn = el('button', 'cd3d-btn', '📷 PNG');
    snapBtn.type = 'button';
    snapBtn.title = 'Download composite 3D + HUD PNG snapshot';
    snapBtn.addEventListener('click', function () {
      try {
        var out = document.createElement('canvas');
        out.width = canvas.width; out.height = canvas.height;
        var og = out.getContext('2d');
        if (!og) return;
        og.drawImage(canvas, 0, 0);
        og.drawImage(hudCanvas, 0, 0);
        var a = document.createElement('a');
        a.href = out.toDataURL('image/png');
        a.download = 'current-density-3d-' + state.exampleId + '.png';
        a.click();
      } catch (_e) {}
    });
    dock.appendChild(snapBtn);

    var csvBtn = el('button', 'cd3d-btn', '📄 CSV');
    csvBtn.type = 'button';
    csvBtn.title = 'Export calculation dossier CSV';
    csvBtn.addEventListener('click', function () {
      var m = Data.computeMetrics(state);
      var fd = Data.computeFullDieModel(state, m);
      var rows = [
        ['Parameter', 'Value'],
        ['Example', state.exampleId],
        ['Metal', m.metal.name],
        ['Fault Preset', state.faultType],
        ['Active Thinning Sites', (fd.thinSites && fd.thinSites.length) ? fd.thinSites.join(' + ') : 'none'],
        ['Current I (mA)', state.currentMa],
        ['Width w (um)', (state.widthUm * (state.metalWidthScale || 1)).toFixed(2)],
        ['Nominal Thickness t (um)', state.thickUm],
        ['Step Coverage (%)', state.stepCovPct],
        ['Oxide Step Angle (deg)', state.stepAngleDeg],
        ['Base Void (%)', state.voidPct],
        ['EM Age (%)', state.emAgePct],
        ['Effective Void (%)', m.effectiveVoidPct.toFixed(1)],
        ['Peak J (MA/cm2)', m.jPeakMA.toFixed(3)],
        ['Nominal J (MA/cm2)', m.jNomMA.toFixed(3)],
        ['Joule dT (C)', m.deltaT.toFixed(2)],
        ['Lateral Crosstalk dT (C)', fd.maxCrosstalkDT.toFixed(2)],
        ['M3 Bypass Current (%)', fd.bypassM3Pct.toFixed(1)],
        ['Resistance Ratio R/R0', m.rRatio.toFixed(2)],
        ['Life Degrade (x)', m.lifeDegradeX.toFixed(2)],
        ['Share M3 / M2 / M1 (%)', m.shareM3.toFixed(1) + ' / ' + m.shareM2.toFixed(1) + ' / ' + m.shareM1.toFixed(1)],
        ['Blech Product (A/cm)', (m.blech ? m.blech.jLAcm.toFixed(0) : '0')],
        ['Blech Critical (A/cm)', (fd.blechCritAcm || 3000)],
        ['All-Die Blech Immortal', fd.allBlechImmortal ? 'YES' : 'NO'],
        ['TM 2018 Class', state.caliperClass || 'S'],
        ['TM 2018 Step Verdict', m.stepStatus],
        ['Overall Verdict', fd.anyReject ? 'REJECT' : (fd.anyMarginal ? 'MARGINAL' : m.overallStatus)]
      ];
      if (state.caliperLog && state.caliperLog.length) {
        rows.push(['', '']);
        rows.push(['Caliper Log #', 'Timestamp | Class | Mag | t_flat (px) | t_step (px) | Step Cov (%) | Coords | Verdict']);
        state.caliperLog.forEach(function (entry, idx) {
          rows.push([
            'Measurement ' + (idx + 1),
            entry.ts + ' | Class ' + entry.cls + ' | ' + entry.zoom + 'x | ' +
            entry.nomPx.toFixed(1) + ' | ' + entry.stepPx.toFixed(1) + ' | ' +
            entry.covPct.toFixed(1) + '% | ' + entry.coords + ' | ' + entry.verdict
          ]);
        });
      }
      var csv = rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'current-density-dossier-' + state.exampleId + '.csv';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    dock.appendChild(csvBtn);

    var reportBtn = el('button', 'cd3d-btn', '📋 Report');
    reportBtn.id = 'cd3dReportBtn';
    reportBtn.type = 'button';
    reportBtn.title = 'Export self-contained printable HTML/PDF Engineering DPA Report';
    reportBtn.addEventListener('click', function () {
      var m = Data.computeMetrics(state);
      var fd = Data.computeFullDieModel(state, m);
      var snap3d = '';
      var snap2d = '';
      try {
        var c3 = document.createElement('canvas');
        c3.width = canvas.width; c3.height = canvas.height;
        var g3 = c3.getContext('2d');
        if (g3) { g3.drawImage(canvas, 0, 0); g3.drawImage(hudCanvas, 0, 0); snap3d = c3.toDataURL('image/png'); }
        snap2d = crossCanvas.toDataURL('image/png');
      } catch (_e) {}
      var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
      var badge = function (st) {
        var bg = st === 'PASS' ? '#065f46' : (st === 'MARGINAL' ? '#92400e' : '#9f1239');
        return '<span style="background:' + bg + ';color:#fff;padding:2px 7px;border-radius:4px;font-weight:700;font-size:11px">' + esc(st) + '</span>';
      };
      var rowsHtml = fd.stages.map(function (st) {
        return '<tr><td>' + esc(st.label + (st.isThinned ? ' ★' : '')) + '</td>' +
          '<td style="text-align:right">' + st.iMa.toFixed(1) + '</td>' +
          '<td style="text-align:right">' + st.effTUm.toFixed(2) + '</td>' +
          '<td style="text-align:right">' + st.jMA.toFixed(2) + '</td>' +
          '<td style="text-align:right">' + st.irMv.toFixed(1) + '</td>' +
          '<td style="text-align:right">+' + st.dT.toFixed(1) + ' <small style="color:#64748b">(+' + st.crosstalkDT.toFixed(1) + ' xt)</small></td>' +
          '<td style="text-align:right">' + Math.round(st.mttfHrs).toLocaleString() + '</td>' +
          '<td style="text-align:center">' + badge(st.status) + '</td></tr>';
      }).join('');
      var calLogHtml = '';
      if (state.caliperLog && state.caliperLog.length) {
        calLogHtml = '<h2>MIL-STD-883 TM 2018 Caliper Measurement Log (Class ' + esc(state.caliperClass || 'S') + ')</h2>' +
          '<table><thead><tr><th>#</th><th>Time</th><th>Mag</th><th>t_flat (px)</th><th>t_step (px)</th><th>Step Cov</th><th>Coords</th><th>Verdict</th></tr></thead><tbody>' +
          state.caliperLog.map(function (e, i) {
            return '<tr><td>' + (i + 1) + '</td><td>' + esc(e.ts) + '</td><td>' + e.zoom + '×</td>' +
              '<td style="text-align:right">' + e.nomPx.toFixed(1) + '</td><td style="text-align:right">' + e.stepPx.toFixed(1) + '</td>' +
              '<td style="text-align:right">' + e.covPct.toFixed(1) + '%</td><td>' + esc(e.coords) + '</td>' +
              '<td style="text-align:center">' + badge(e.verdict) + '</td></tr>';
          }).join('') + '</tbody></table>';
      }
      var finalVerdict = fd.anyReject ? 'REJECT' : (fd.anyMarginal ? 'MARGINAL' : m.overallStatus);
      var a0Val = state.a0Override != null ? state.a0Override : (m.metal.a0Black || 2.0e-3);
      var nVal = state.nOverride != null ? state.nOverride : m.metal.nExp;
      var eaVal = state.eaOverrideEv != null ? state.eaOverrideEv : m.metal.eaEv;
      var htmlDoc = '<!doctype html><html><head><meta charset="utf-8"><title>Aerospace DPA Report — ' + esc(fd.siteInfo.label) + '</title>' +
        '<style>@media print{body{margin:0;padding:12px}}body{font-family:system-ui,-apple-system,sans-serif;max-width:980px;margin:20px auto;padding:0 16px;color:#0f172a;line-height:1.4}header{border-bottom:2px solid #0f172a;padding-bottom:10px;display:flex;justify-content:space-between;align-items:flex-end}h1{font-size:20px;margin:0}h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid #cbd5e1;padding-bottom:3px;margin-top:18px;color:#1e293b}.meta{color:#475569;font-size:11.5px;margin-top:4px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}img{width:100%;border:1px solid #cbd5e1;border-radius:6px;background:#060c18}table{width:100%;border-collapse:collapse;font-size:11.5px;margin-top:6px}th,td{border:1px solid #cbd5e1;padding:5px 7px}th{background:#f1f5f9}.kpi{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.kpi div{background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:6px 10px;font-size:11.5px}.signoff{display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-top:18px;padding:12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;font-size:11px}.sigline{border-top:1px solid #475569;margin-top:26px;padding-top:3px;color:#475569}</style></head><body>' +
        '<header><div><h1>DESTRUCTIVE PHYSICAL ANALYSIS (DPA) REPORT</h1>' +
        '<div class="meta">MIL-STD-883 TM 2018 (SEM Metallization) &amp; JEDEC JEP122 (Electromigration) · Report ID: DPA-' + esc(Date.now().toString(36).toUpperCase()) + '</div></div>' +
        '<div style="text-align:right;font-size:11.5px"><div><b>Disposition:</b> ' + badge(finalVerdict) + '</div><div style="color:#475569;margin-top:2px">' + esc(new Date().toISOString().slice(0, 19).replace('T', ' ')) + ' UTC</div></div></header>' +
        '<div class="meta">Metal Scheme: <b>' + esc(m.metal.name) + '</b> · Fault Site(s): <b>' + esc(fd.siteInfo.label) + '</b> · Screening Class: <b>Class ' + esc(state.caliperClass || 'S') + '</b> · Cut Plane: <b>' + Math.round(state.cutPct) + '%</b></div>' +
        '<div class="kpi"><div><b>Total Die I:</b> ' + fd.totalDieIMa.toFixed(1) + ' mA</div><div><b>Total IR Drop:</b> ' + fd.totalIrDropMv.toFixed(1) + ' mV</div><div><b>M3 Bypass:</b> ' + fd.bypassM3Pct.toFixed(1) + '%</div><div><b>Peak ΔT:</b> +' + fd.maxDT.toFixed(1) + ' °C (xt +' + fd.maxCrosstalkDT.toFixed(1) + ' °C)</div><div><b>Step Cov:</b> ' + Math.round(state.stepCovPct) + '% ' + badge(m.stepStatus) + '</div><div><b>Blech Status:</b> ' + (fd.allBlechImmortal ? 'IMMORTAL' : 'ACTIVE EM') + '</div></div>' +
        '<div class="grid"><div><h2>3D Full-Die Current Density / Thermal View</h2>' + (snap3d ? '<img src="' + snap3d + '">' : '') + '</div><div><h2>DPA Cross-Section (' + esc(state.faMode.toUpperCase()) + (state.showCalipers ? ' + Calipers' : '') + ')</h2>' + (snap2d ? '<img src="' + snap2d + '">' : '') + '</div></div>' +
        '<h2>Full-Die End-to-End Metallization Loop (Nodal Analysis Solver)</h2><table><thead><tr><th style="text-align:left">Stage</th><th>I (mA)</th><th>t_eff (µm)</th><th>J (MA/cm²)</th><th>IR (mV)</th><th>ΔT (°C)</th><th>MTTF (hr)</th><th>Status</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>' +
        calLogHtml +
        '<h2>Black’s Equation &amp; Physics Parameters</h2><p style="font-size:11.5px;color:#334155">MTTF = A · J<sup>−n</sup> · exp(E<sub>a</sub> / k<sub>B</sub>T) &nbsp;|&nbsp; <b>A</b> = ' + a0Val.toExponential(2) + ', <b>n</b> = ' + nVal.toFixed(2) + ', <b>E<sub>a</sub></b> = ' + eaVal.toFixed(3) + ' eV, <b>T<sub>amb</sub></b> = ' + state.tempC + ' °C, <b>α (TCR)</b> = ' + (state.tcrOverride != null ? state.tcrOverride : m.metal.tcr).toFixed(4) + '/°C, <b>(J·L)<sub>c</sub></b> = ' + fd.blechCritAcm + ' A/cm, <b>L</b> = ' + state.lineLengthUm + ' µm, <b>Void</b> = ' + Math.round(m.effectiveVoidPct) + '%.</p>' +
        '<div class="signoff"><div><b>Compliance Summary</b><br>Standard: MIL-STD-883 TM 2018 / JEDEC JEP122<br>Final Verdict: ' + badge(finalVerdict) + '<br>KCL Conservation Err: ' + fd.kclErrPct.toFixed(4) + '%</div>' +
        '<div><b>Prepared By (FA Engineer)</b><div class="sigline">Signature / Date</div></div>' +
        '<div><b>Quality / MRB Approval</b><div class="sigline">Signature / Date</div></div></div>' +
        '</body></html>';
      var blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'dpa-engineering-report-' + fd.thinSite + '.html'; a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    });
    dock.appendChild(reportBtn);

    var exWrap = el('label', 'cd3d-slider-grp');
    exWrap.appendChild(el('span', null, 'Explode'));
    var exSlider = document.createElement('input');
    exSlider.id = 'cd3dExplodeSlider';
    exSlider.type = 'range'; exSlider.min = '0'; exSlider.max = '100'; exSlider.value = String(state.explodePct);
    exSlider.addEventListener('input', function () { state.explodePct = Number(exSlider.value); });
    exWrap.appendChild(exSlider);
    dock.appendChild(exWrap);

    var cutWrap = el('label', 'cd3d-slider-grp');
    cutWrap.appendChild(el('span', null, 'Cut'));
    var cutSlider = document.createElement('input');
    cutSlider.id = 'cd3dCutSlider';
    cutSlider.type = 'range'; cutSlider.min = '22'; cutSlider.max = '100'; cutSlider.value = String(state.cutPct);
    cutSlider.addEventListener('input', function () {
      state.cutPct = Number(cutSlider.value);
      if (state.debugSteps) state.debugSteps.cut = true;
      if (typeof drawCrossSection === 'function') drawCrossSection(Data.computeMetrics(state));
    });
    cutWrap.appendChild(cutSlider);
    dock.appendChild(cutWrap);
    dock.appendChild(splitWrap);
    stageCol.appendChild(dock);

    // Quick Layer Visibility Pill Strip (Item #2)
    var layerStrip = el('div', 'cd3d-layer-strip');
    layerStrip.appendChild(el('small', null, 'LAYERS:'));
    var layerPills = {};
    [
      { id: 'bondwire', lbl: 'Bond Wire' },
      { id: 'passivation', lbl: 'Passiv.' },
      { id: 'm3', lbl: 'M3' },
      { id: 'via2', lbl: 'Via 2' },
      { id: 'm2', lbl: 'M2' },
      { id: 'via1', lbl: 'Via 1' },
      { id: 'm1', lbl: 'M1' },
      { id: 'poly', lbl: 'CMOS' },
      { id: 'substrate', lbl: 'Si Bulk' }
    ].forEach(function (lp) {
      var p = el('button', 'cd3d-pill is-active', lp.lbl);
      p.type = 'button';
      p.addEventListener('click', function () {
        var next = state.visibleLayers[lp.id] === false;
        state.visibleLayers[lp.id] = next;
        p.classList.toggle('is-active', next);
      });
      layerPills[lp.id] = p;
      layerStrip.appendChild(p);
    });
    function syncLayerPills() {
      Object.keys(layerPills).forEach(function (k) {
        layerPills[k].classList.toggle('is-active', state.visibleLayers[k] !== false);
      });
    }
    stageCol.appendChild(layerStrip);

    // Full-Die End-to-End Thinning Site & Impact Card (shown in Full Die view)
    var fullDieCard = el('div', 'cd3d-prep-card');
    fullDieCard.id = 'cd3dFullDieCard';
    fullDieCard.hidden = state.viewMode !== 'fulldie';
    fullDieCardRef = fullDieCard;
    var fdHead = el('div', 'cd3d-cross-head');
    fdHead.appendChild(el('span', null, 'Full-Die End-to-End Metallization Loop & Thinning Impact'));
    var fdInspectBtn = el('button', 'cd3d-pill is-active', '📐 Inspect Step in DPA');
    fdInspectBtn.type = 'button';
    fdInspectBtn.addEventListener('click', function () {
      state.viewMode = 'cross';
      state.cutPct = 50;
      cutSlider.value = '50';
      syncViewBtns();
      setCamPreset('cross');
      updateLiveOnly();
    });
    fdHead.appendChild(fdInspectBtn);
    fullDieCard.appendChild(fdHead);

    var fdSiteBar = el('div', 'cd3d-fa-bar');
    fdSiteBar.appendChild(el('small', null, 'THINNING SITES (multi-select):'));
    var fdSiteChks = {};
    function syncFdSiteChks() {
      var list = Array.isArray(state.fullDieThinSites) ? state.fullDieThinSites : [];
      Object.keys(fdSiteChks).forEach(function (k) {
        fdSiteChks[k].checked = list.indexOf(k) >= 0;
        if (fdSiteChks[k].parentNode) {
          fdSiteChks[k].parentNode.classList.toggle('is-active', fdSiteChks[k].checked);
        }
      });
    }
    (Data.THINNING_SITES || []).filter(function (s) { return s.id !== 'none'; }).forEach(function (siteItem) {
      var lbl = el('label', 'cd3d-pill');
      lbl.style.display = 'inline-flex';
      lbl.style.alignItems = 'center';
      lbl.style.gap = '4px';
      lbl.style.cursor = 'pointer';
      lbl.title = siteItem.stageDesc;
      var chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.style.margin = '0';
      chk.checked = (state.fullDieThinSites || []).indexOf(siteItem.id) >= 0;
      chk.addEventListener('change', function () {
        var cur = Array.isArray(state.fullDieThinSites) ? state.fullDieThinSites.slice() : [];
        if (chk.checked) {
          if (cur.indexOf(siteItem.id) < 0) cur.push(siteItem.id);
        } else {
          cur = cur.filter(function (x) { return x !== siteItem.id; });
        }
        state.fullDieThinSites = cur;
        state.fullDieThinSite = cur.length ? cur[0] : 'none';
        syncFdSiteChks();
        updateLiveOnly();
      });
      lbl.classList.toggle('is-active', chk.checked);
      lbl.appendChild(chk);
      lbl.appendChild(el('span', null, siteItem.shortLabel));
      fdSiteChks[siteItem.id] = chk;
      fdSiteBar.appendChild(lbl);
    });
    var fdClearBtn = el('button', 'cd3d-pill', 'Clear All');
    fdClearBtn.type = 'button';
    fdClearBtn.addEventListener('click', function () {
      state.fullDieThinSites = [];
      state.fullDieThinSite = 'none';
      syncFdSiteChks();
      updateLiveOnly();
    });
    fdSiteBar.appendChild(fdClearBtn);
    fullDieCard.appendChild(fdSiteBar);

    var fdSummary = el('div', 'cd3d-note', '');
    fdSummary.id = 'cd3dFullDieSummary';
    fullDieCard.appendChild(fdSummary);

    var fdMetrics = el('div', 'cd3d-metrics');
    fdMetrics.id = 'cd3dFullDieMetrics';
    fdMetrics.style.marginTop = '6px';
    fdMetrics.style.gridTemplateColumns = 'repeat(6, minmax(0, 1fr))';
    fullDieCard.appendChild(fdMetrics);

    var fdTableWrap = el('div', null);
    fdTableWrap.style.overflowX = 'auto';
    fdTableWrap.style.marginTop = '6px';
    var fdTable = el('table', null);
    fdTable.style.width = '100%';
    fdTable.style.borderCollapse = 'collapse';
    fdTable.style.fontSize = '0.72rem';
    fdTable.style.fontFamily = 'ui-monospace, monospace';
    fdTableWrap.appendChild(fdTable);
    fullDieCard.appendChild(fdTableWrap);
    stageCol.appendChild(fullDieCard);

    function updateFullDieCard(m) {
      if (!fullDieCard || typeof Data.computeFullDieModel !== 'function') return;
      fullDieCard.hidden = state.viewMode !== 'fulldie';
      if (fullDieCard.hidden) return;
      var fd = Data.computeFullDieModel(state, m);
      var hideTruth = Boolean(state.debugScenarioId && !state.debugReveal);
      fdSummary.textContent = hideTruth
        ? '🕵️ Debug Mode Active: Inspect the 3D die, SE SEM, OBIRCH / IR, and Calipers to identify the hidden bottleneck.'
        : (fd.siteInfo.label + ': ' + fd.siteInfo.impactSummary + '  [Nodal G·V=I KCL err: ' + fd.kclErrPct.toFixed(4) + '%]');
      fdMetrics.replaceChildren();
      [
        ['Total Die I', fd.totalDieIMa.toFixed(1) + ' mA'],
        ['Total IR Drop', fd.totalIrDropMv.toFixed(1) + ' mV'],
        ['M3 Bypass', fd.bypassM3Pct.toFixed(1) + '%'],
        ['Peak ΔT (xt)', '+' + fd.maxDT.toFixed(1) + '°C (+' + fd.maxCrosstalkDT.toFixed(1) + ')'],
        ['Min MTTF', fd.minMttfHrs >= 1e6 ? (fd.minMttfHrs / 1e6).toFixed(1) + 'M hr' : Math.round(fd.minMttfHrs).toLocaleString() + ' hr'],
        ['Bottleneck', hideTruth ? 'Hidden (?)' : (fd.worstStage.label.split(' ')[0] + ' (' + fd.worstStage.status + ')')]
      ].forEach(function (kv) {
        var bx = el('div', 'cd3d-metric');
        bx.appendChild(el('small', null, kv[0]));
        bx.appendChild(el('strong', null, kv[1]));
        fdMetrics.appendChild(bx);
      });
      fdTable.replaceChildren();
      var thead = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Stage (hover/click → 3D)', 'I (mA)', 't_eff (µm)', 'R(T) Ω', 'J (MA/cm²)', 'IR (mV)', 'ΔT (°C)', 'MTTF', 'Status'].forEach(function (h) {
        var th = el('th', null, h);
        th.style.textAlign = h.indexOf('Stage') === 0 ? 'left' : 'right';
        th.style.padding = '3px 5px';
        th.style.borderBottom = '1px solid rgba(148,163,184,0.28)';
        th.style.color = '#94a3b8';
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      fdTable.appendChild(thead);
      var tbody = document.createElement('tbody');
      fd.stages.forEach(function (st) {
        var tr = document.createElement('tr');
        tr.style.cursor = 'pointer';
        tr.title = 'Hover to isolate in 3D · Click to zoom camera to ' + st.label + ' (Self ΔT +' + st.selfDT.toFixed(1) + '°C, Crosstalk +' + st.crosstalkDT.toFixed(1) + '°C, J·L=' + Math.round(st.jLAcm) + ' A/cm)';
        if (st.isThinned && !hideTruth) {
          tr.style.background = 'rgba(251,113,133,0.14)';
          tr.style.borderLeft = st.status === 'REJECT' ? '3px solid #fb7185' : '3px solid #fbbf24';
        }
        if (state.highlightStageId === st.id) tr.style.background = 'rgba(253,224,71,0.18)';
        tr.addEventListener('mouseenter', function () { state.highlightStageId = st.id; });
        tr.addEventListener('mouseleave', function () { if (state.highlightStageId === st.id) state.highlightStageId = ''; });
        tr.addEventListener('click', function () {
          state.highlightStageId = st.id;
          focusStageIn3D(st.id);
        });
        var mttfTxt = st.mttfHrs >= 1e6 ? (st.mttfHrs / 1e6).toFixed(1) + 'M' : (st.mttfHrs >= 1e3 ? (st.mttfHrs / 1e3).toFixed(1) + 'k' : Math.round(st.mttfHrs));
        var vals = [
          st.label + ((st.isThinned && !hideTruth) ? ' ★' : ''),
          st.iMa.toFixed(1),
          st.effTUm.toFixed(2),
          st.rOhm.toFixed(2),
          st.jMA.toFixed(2),
          st.irMv.toFixed(1),
          '+' + st.dT.toFixed(1),
          mttfTxt + 'h',
          st.status
        ];
        vals.forEach(function (v, vi) {
          var td = el('td', null, v);
          td.style.textAlign = vi === 0 ? 'left' : 'right';
          td.style.padding = '3px 5px';
          td.style.fontVariantNumeric = 'tabular-nums';
          td.style.borderBottom = '1px solid rgba(148,163,184,0.12)';
          if (vi === 8) {
            td.style.fontWeight = '700';
            td.style.color = st.status === 'PASS' ? '#34d399' : (st.status === 'MARGINAL' ? '#fbbf24' : '#fb7185');
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      fdTable.appendChild(tbody);
    }

    // Upgraded SEM / DPA Cross-Section Schematic Inset with FA Imaging Modes & Virtual Calipers
    var crossCard = el('div', 'cd3d-cross-card');
    var crossHead = el('div', 'cd3d-cross-head');
    crossHead.appendChild(el('span', null, 'Calibrated Cross-Section & Virtual FA Microscopy (MIL-STD-883 TM 2018)'));
    var crossReadout = el('span', null, '');
    crossHead.appendChild(crossReadout);
    var faBar = el('div', 'cd3d-fa-bar');
    var faBtns = {};
    [
      { id: 'cad', lbl: 'CAD' },
      { id: 'se', lbl: 'SE SEM' },
      { id: 'bse', lbl: 'BSE Material' },
      { id: 'obirch', lbl: 'OBIRCH / IR' }
    ].forEach(function (fm) {
      var fb = el('button', 'cd3d-pill' + (state.faMode === fm.id ? ' is-active' : ''), fm.lbl);
      fb.type = 'button';
      fb.addEventListener('click', function () {
        state.faMode = fm.id;
        if (state.debugSteps) {
          if (fm.id === 'se') state.debugSteps.se = true;
          if (fm.id === 'obirch') state.debugSteps.obirch = true;
        }
        Object.keys(faBtns).forEach(function (k) { faBtns[k].classList.toggle('is-active', k === fm.id); });
        drawCrossSection(Data.computeMetrics(state));
        if (state.debugScenarioId) renderConsole();
      });
      faBtns[fm.id] = fb;
      faBar.appendChild(fb);
    });
    var calBtn = el('button', 'cd3d-pill', '📏 Calipers');
    calBtn.type = 'button';
    var calSnapBtn = el('button', 'cd3d-pill', '⌖ Snap');
    calSnapBtn.type = 'button';
    calSnapBtn.title = 'Snap virtual caliper endpoints to flat-top metal (t_flat) and thinnest oxide-step wall (t_step)';
    calSnapBtn.hidden = !state.showCalipers;
    var calLogBtn = el('button', 'cd3d-pill', '＋ Log');
    calLogBtn.type = 'button';
    calLogBtn.title = 'Log measured coordinates, magnification & MIL-STD-883 verdict to CSV/Report';
    calLogBtn.hidden = !state.showCalipers;
    var clsSBtn = el('button', 'cd3d-pill' + (state.caliperClass === 'S' ? ' is-active' : ''), 'Class S');
    clsSBtn.type = 'button';
    clsSBtn.title = 'MIL-STD-883 TM 2018 Class S: Pass ≥50%, Marginal 30–49%, Reject <30%';
    var clsBBtn = el('button', 'cd3d-pill' + (state.caliperClass === 'B' ? ' is-active' : ''), 'Class B');
    clsBBtn.type = 'button';
    clsBBtn.title = 'MIL-STD-883 TM 2018 Class B: Pass ≥40%, Marginal 25–39%, Reject <25%';
    function syncCalCls() {
      clsSBtn.classList.toggle('is-active', state.caliperClass === 'S');
      clsBBtn.classList.toggle('is-active', state.caliperClass === 'B');
    }
    clsSBtn.addEventListener('click', function () { state.caliperClass = 'S'; syncCalCls(); drawCrossSection(Data.computeMetrics(state)); });
    clsBBtn.addEventListener('click', function () { state.caliperClass = 'B'; syncCalCls(); drawCrossSection(Data.computeMetrics(state)); });

    calBtn.addEventListener('click', function () {
      state.showCalipers = !state.showCalipers;
      if (state.showCalipers && state.debugSteps) state.debugSteps.calipers = true;
      calBtn.classList.toggle('is-active', state.showCalipers);
      calSnapBtn.hidden = !state.showCalipers;
      calLogBtn.hidden = !state.showCalipers;
      drawCrossSection(Data.computeMetrics(state));
      if (state.debugScenarioId) renderConsole();
    });
    calSnapBtn.addEventListener('click', function () {
      var mNow = Data.computeMetrics(state);
      var isDam = mNow.metal && mNow.metal.arch === 'damascene';
      var ang = Math.max(42, Math.min(88, state.stepAngleDeg)) * Math.PI / 180;
      var stepH = isDam ? 0 : 62;
      var slopePx = isDam ? 0 : Math.max(4, Math.min(58, stepH / Math.tan(ang)));
      var baseY = isDam ? 132 : 148;
      var tNomPx = Math.max(14, Math.min(36, state.thickUm * 24));
      var tStepPx = Math.max(2.5, tNomPx * (state.stepCovPct / 100));
      var xL1 = 230 - slopePx;
      state.calipers = { nomTop: baseY - tNomPx, nomBot: baseY, stepL: xL1 - tStepPx, stepR: xL1 };
      if (state.debugSteps) state.debugSteps.calipers = true;
      drawCrossSection(mNow);
    });
    calLogBtn.addEventListener('click', function () {
      var cal = state.calipers;
      var nomPx = Math.max(1, Math.abs(cal.nomBot - cal.nomTop));
      var stpPx = Math.max(1, Math.abs(cal.stepR - cal.stepL));
      var covPct = (stpPx / nomPx) * 100;
      var passTh = state.caliperClass === 'B' ? 40 : 50;
      var margTh = state.caliperClass === 'B' ? 25 : 30;
      var verdict = covPct >= passTh ? 'PASS' : (covPct >= margTh ? 'MARGINAL' : 'REJECT');
      state.caliperLog.push({
        ts: new Date().toISOString().slice(11, 19),
        cls: state.caliperClass || 'S',
        zoom: state.faZoom || 1,
        nomPx: nomPx,
        stepPx: stpPx,
        covPct: covPct,
        coords: 'flat[' + Math.round(cal.nomTop) + '→' + Math.round(cal.nomBot) + '] step[' + Math.round(cal.stepL) + '→' + Math.round(cal.stepR) + ']',
        verdict: verdict
      });
      calLogBtn.textContent = '✓ Logged (' + state.caliperLog.length + ')';
      setTimeout(function () { calLogBtn.textContent = '＋ Log'; }, 1200);
      drawCrossSection(Data.computeMetrics(state));
    });
    faBar.appendChild(calBtn);
    faBar.appendChild(calSnapBtn);
    faBar.appendChild(calLogBtn);
    faBar.appendChild(clsSBtn);
    faBar.appendChild(clsBBtn);
    var faZoomBtns = {};
    [1, 2, 4].forEach(function (zm) {
      var zb = el('button', 'cd3d-pill' + (state.faZoom === zm ? ' is-active' : ''), zm + '×');
      zb.type = 'button';
      zb.title = 'FA micrograph zoom (' + zm + '×) — updates live µm scale bar';
      zb.addEventListener('click', function () {
        state.faZoom = zm;
        Object.keys(faZoomBtns).forEach(function (k) { faZoomBtns[k].classList.toggle('is-active', Number(k) === zm); });
        drawCrossSection(Data.computeMetrics(state));
      });
      faZoomBtns[zm] = zb;
      faBar.appendChild(zb);
    });
    var crossCanvas = document.createElement('canvas');
    crossCanvas.id = 'cd3dCrossCanvas';
    crossCanvas.className = 'cd3d-cross-canvas';
    crossCanvas.width = 740;
    crossCanvas.height = 195;

    // Draggable virtual caliper handles + clickable OBIRCH hotspot → jump to stage in 3D
    var calDrag = null;
    crossCanvas.addEventListener('mousedown', function (e) {
      var rect = crossCanvas.getBoundingClientRect();
      var cx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * crossCanvas.width;
      var cy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * crossCanvas.height;
      if (state.faMode === 'obirch' && !state.showCalipers) {
        // Clicking the glowing thermal hotspot jumps directly to the bottleneck stage in Full Die 3D
        if (Math.hypot(cx - 210, cy - 118) < 90 || Math.hypot(cx - 370, cy - 108) < 90) {
          var targetStage = state.fullDieThinSite && state.fullDieThinSite !== 'none' ? state.fullDieThinSite : 'trunk_step';
          state.viewMode = 'fulldie';
          state.highlightStageId = targetStage;
          syncViewBtns();
          focusStageIn3D(targetStage);
          updateLiveOnly();
          return;
        }
      }
      if (!state.showCalipers) return;
      if (cx < 145) {
        calDrag = Math.abs(cy - state.calipers.nomTop) < Math.abs(cy - state.calipers.nomBot) ? 'nomTop' : 'nomBot';
      } else {
        calDrag = Math.abs(cx - state.calipers.stepL) < Math.abs(cx - state.calipers.stepR) ? 'stepL' : 'stepR';
      }
    });
    root.addEventListener('mousemove', function (e) {
      if (!calDrag) return;
      var rect = crossCanvas.getBoundingClientRect();
      var cx = Math.max(120, Math.min(340, ((e.clientX - rect.left) / Math.max(1, rect.width)) * crossCanvas.width));
      var cy = Math.max(40, Math.min(165, ((e.clientY - rect.top) / Math.max(1, rect.height)) * crossCanvas.height));
      if (calDrag === 'nomTop' || calDrag === 'nomBot') state.calipers[calDrag] = cy;
      else state.calipers[calDrag] = cx;
      drawCrossSection(Data.computeMetrics(state));
    });
    root.addEventListener('mouseup', function () { calDrag = null; });

    crossCard.appendChild(crossHead);
    crossCard.appendChild(faBar);
    crossCard.appendChild(crossCanvas);
    stageCol.appendChild(crossCard);

    var panel = el('div', 'cd3d-panel');
    var tabBar = el('div', 'cd3d-tabs');
    var tabBody = el('div', null);
    panel.appendChild(tabBar);
    panel.appendChild(tabBody);
    consoleCol.appendChild(panel);

    layout.appendChild(stageCol);
    layout.appendChild(consoleCol);
    mount.appendChild(layout);

    var glRenderer = (GL && GL.isSupported()) ? GL.createRenderer(canvas) : null;

    function statusClass(st) {
      return st === 'PASS' ? 'is-pass' : (st === 'MARGINAL' ? 'is-warn' : 'is-fail');
    }

    function updateProbeCard(m) {
      if (!state.selectedProbe || !m.probeSpecs || !m.probeSpecs[state.selectedProbe]) {
        probeCard.hidden = true;
        return;
      }
      var sp = m.probeSpecs[state.selectedProbe];
      var ratio = sp.jMA / Math.max(0.05, sp.limitMA);
      var verdict = ratio <= 1.0 ? 'PASS' : (ratio <= 1.6 ? 'MARGINAL' : 'REJECT');
      var vCol = verdict === 'PASS' ? '#34d399' : (verdict === 'MARGINAL' ? '#fbbf24' : '#fb7185');
      probeCard.hidden = false;
      probeCard.replaceChildren();
      var hd = el('div', 'cd3d-probe-head');
      hd.appendChild(el('span', null, '📍 ' + sp.title));
      var clsBtn = el('button', 'cd3d-probe-close', '×');
      clsBtn.type = 'button';
      clsBtn.addEventListener('click', function () { state.selectedProbe = null; probeCard.hidden = true; });
      hd.appendChild(clsBtn);
      probeCard.appendChild(hd);
      var gr = el('div', 'cd3d-probe-grid');
      [
        ['t', sp.tUm.toFixed(2) + ' µm'],
        ['w', sp.wUm.toFixed(1) + ' µm'],
        ['A', sp.areaUm2.toFixed(2) + ' µm²'],
        ['I', sp.iMa.toFixed(1) + ' mA'],
        ['J', sp.jMA.toFixed(2) + ' MA/cm²'],
        ['Limit', sp.limitMA.toFixed(2) + ' MA/cm²'],
        ['R_est', sp.rOhm.toFixed(2) + ' Ω'],
        ['ΔT', '+' + sp.dT.toFixed(1) + ' °C']
      ].forEach(function (kv) {
        var c = el('span', null, kv[0] + ': ' + kv[1]);
        gr.appendChild(c);
      });
      probeCard.appendChild(gr);
      var vm = el('div', null, 'TM 2018 / EM: ' + verdict + ' (' + (ratio * 100).toFixed(0) + '% of limit)');
      vm.style.fontWeight = '700';
      vm.style.color = vCol;
      vm.style.marginTop = '3px';
      probeCard.appendChild(vm);
      probeCard.appendChild(el('div', 'cd3d-note', sp.note));
    }

    function drawHudOverlay(m) {
      var ctx = hudCanvas.getContext('2d');
      if (!ctx) return;
      var W = hudCanvas.width, H = hudCanvas.height;
      ctx.clearRect(0, 0, W, H);

      // View mode badge (top-left)
      var modeTxt = (state.viewMode === 'sem'
        ? ('SE SEM TOP-DOWN  ·  PEEL ' + Math.round(state.semPeelPct) + '%  ·  DRAG A—A\'')
        : (state.viewMode === 'fulldie'
          ? 'FULL DIE END-TO-END POWER LOOP'
          : (state.viewMode === 'macro' ? 'FULL DIE + WIREBOND CUTAWAY' : 'DPA CROSS-SECTION VIEW'))) +
        (state.heatMode === 'thermal' ? '  ·  THERMAL ΔT' : '');
      ctx.fillStyle = 'rgba(2,6,23,0.78)';
      ctx.fillRect(12, 12, state.viewMode === 'sem' ? 320 : (state.heatMode === 'thermal' ? 304 : 226), 20);
      ctx.fillStyle = state.viewMode === 'sem' ? '#67e8f9' : (state.heatMode === 'thermal' ? '#fde047' : '#bae6fd');
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillText(modeTxt, 20, 26);

      // Interactive Draggable Virtual Cut-Line (A — A') on Top-Down SE SEM View
      if (state.viewMode === 'sem' && glRenderer && typeof glRenderer.projectWorld === 'function') {
        var sc = state.semCut;
        var p1 = glRenderer.projectWorld((sc.u1 - 0.5) * 212, 30, (sc.v1 - 0.5) * 146, W, H);
        var p2 = glRenderer.projectWorld((sc.u2 - 0.5) * 212, 30, (sc.v2 - 0.5) * 146, W, H);
        if (p1 && p2) {
          ctx.save();
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([8, 5]);
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 9]);
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
          ctx.restore();
          [[p1, 'A'], [p2, "A'"]].forEach(function (pair) {
            var pt = pair[0], lb = pair[1];
            ctx.fillStyle = 'rgba(2,6,23,0.9)';
            ctx.beginPath(); ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = '#fde047';
            ctx.font = 'bold 9.5px ui-monospace, monospace';
            ctx.fillText(lb, pt.x - (lb.length > 1 ? 5 : 3.5), pt.y + 3.5);
          });
        }
      }

      // Split compare divider, labels & trade-study delta strip
      if (state.splitCompare) {
        var sx = Math.round(W * state.splitPos);
        var cmpId = state.compareMetalId || 'baseline';
        var baseSt = cmpId === 'baseline'
          ? Object.assign({}, state, { stepCovPct: 86, stepAngleDeg: 52, voidPct: 0, emAgePct: 0, faultType: 'none' })
          : Object.assign({}, state, { metalId: cmpId });
        var bm = Data.computeMetrics(baseSt);
        var leftLbl = cmpId === 'baseline' ? 'CONFORMAL 86%' : bm.metal.name.split(' ')[0].toUpperCase();
        var rightLbl = m.metal.name.split(' ')[0].toUpperCase() + ' (' + Math.round(state.stepCovPct) + '%)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke();
        ctx.fillStyle = 'rgba(2,6,23,0.85)';
        ctx.fillRect(Math.max(8, sx - 134), 38, 126, 18);
        ctx.fillRect(Math.min(W - 134, sx + 8), 38, 126, 18);
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.fillStyle = '#34d399';
        ctx.fillText(leftLbl, Math.max(14, sx - 126), 51);
        ctx.fillStyle = '#fb7185';
        ctx.fillText(rightLbl, Math.min(W - 126, sx + 16), 51);
        // Delta summary strip (top-right)
        var dTxt = 'ΔJ: ' + (m.jPeakMA - bm.jPeakMA >= 0 ? '+' : '') + (m.jPeakMA - bm.jPeakMA).toFixed(2) +
          ' · ΔT: ' + (m.deltaT - bm.deltaT >= 0 ? '+' : '') + (m.deltaT - bm.deltaT).toFixed(1) + '°C' +
          ' · MTTF: ' + (bm.mttfEffHrs > 0 ? (m.mttfEffHrs / bm.mttfEffHrs).toFixed(2) : '1.00') + '×';
        ctx.font = 'bold 9.5px ui-monospace, monospace';
        var dw = ctx.measureText(dTxt).width + 16;
        ctx.fillStyle = 'rgba(2,6,23,0.86)';
        ctx.fillRect(W - dw - 12, 12, dw, 20);
        ctx.strokeStyle = 'rgba(56,189,248,0.6)';
        ctx.strokeRect(W - dw - 12, 12, dw, 20);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(dTxt, W - dw - 4, 25);
      }

      // Calibrated Current-Density / Thermal ΔT Colorbar (bottom-left)
      var bx = 14, by = H - 40, bw = 166, bh = 10;
      var grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      if (state.heatMode === 'thermal') {
        grad.addColorStop(0.0, '#3b0764');
        grad.addColorStop(0.32, '#9333ea');
        grad.addColorStop(0.62, '#f97316');
        grad.addColorStop(0.88, '#fde047');
        grad.addColorStop(1.0, '#fef9c3');
      } else {
        grad.addColorStop(0.0, '#38bdf8');
        grad.addColorStop(0.35, '#34d399');
        grad.addColorStop(0.68, '#fbbf24');
        grad.addColorStop(1.0, '#fb7185');
      }
      ctx.fillStyle = 'rgba(2,6,23,0.80)';
      ctx.fillRect(bx - 6, by - 18, bw + 12, 42);
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(226,232,240,0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
      var markerFrac = state.heatMode === 'thermal'
        ? Math.max(0, Math.min(1, m.deltaT / 120))
        : Math.max(0, Math.min(1, m.jRatio / 2.2));
      var mx = bx + markerFrac * bw;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(mx, by - 1); ctx.lineTo(mx - 4, by - 6); ctx.lineTo(mx + 4, by - 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      if (state.heatMode === 'thermal') {
        ctx.fillText('ΔT: +0°C', bx, by - 6);
        ctx.fillText('+120°C+', bx + bw - 48, by - 6);
      } else {
        ctx.fillText('J Density: 0', bx, by - 6);
        ctx.fillText((m.metal.jMaxMA * 2).toFixed(1) + '+ MA/cm²', bx + bw - 68, by - 6);
      }
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Cut: ' + Math.round(state.cutPct) + '%  ·  α=' + Math.round(state.stepAngleDeg) + '°  ·  EM ' + Math.round(state.emAgePct) + '%', bx, by + 20);

      // Projected 3D layer callout labels with smart margin-stacked collision-avoidance & leader lines
      if (state.showLabels && glRenderer && typeof glRenderer.getLabelAnchors === 'function') {
        var anchors = glRenderer.getLabelAnchors(state);
        var hlId = state.highlightStageId || '';
        ctx.font = 'bold 9.5px system-ui, sans-serif';
        var leftItems = [], rightItems = [];
        anchors.forEach(function (a) {
          var p = glRenderer.projectWorld(a.x, a.y, a.z, W, H);
          if (!p || p.z < -1 || p.z > 1 || p.x < 6 || p.x > W - 6 || p.y < 10 || p.y > H - 40) return;
          var item = { a: a, p: p, tw: ctx.measureText(a.text).width + 12, ly: p.y };
          if (p.x < W * 0.48) leftItems.push(item);
          else rightItems.push(item);
        });
        function stackSide(list, yMin, yMax) {
          list.sort(function (u, v) { return u.p.y - v.p.y; });
          var minGap = 21;
          for (var i = 0; i < list.length; i += 1) {
            list[i].ly = Math.max(yMin + i * minGap, Math.min(yMax, list[i].p.y));
            if (i > 0 && list[i].ly - list[i - 1].ly < minGap) list[i].ly = list[i - 1].ly + minGap;
          }
          for (var j = list.length - 1; j >= 0; j -= 1) {
            if (list[j].ly > yMax) list[j].ly = yMax;
            if (j < list.length - 1 && list[j + 1].ly - list[j].ly < minGap) list[j].ly = list[j + 1].ly - minGap;
          }
        }
        stackSide(leftItems, 52, H - 78);
        stackSide(rightItems, 44, H - 56);
        function drawStack(list, isLeft) {
          list.forEach(function (it) {
            var a = it.a, p = it.p, tw = it.tw, ly = it.ly;
            var isSel = state.selectedProbe === a.id || (hlId && hlId === a.id);
            var isDim = hlId && hlId !== a.id;
            var lx = isLeft ? 10 : (W - tw - 10);
            var edgeX = isLeft ? (lx + tw) : lx;
            var elbowX = isLeft ? Math.min(p.x - 10, edgeX + 16) : Math.max(p.x + 10, edgeX - 16);
            ctx.save();
            ctx.globalAlpha = isDim ? 0.24 : 1.0;
            ctx.strokeStyle = isSel ? '#fde047' : 'rgba(148,163,184,0.68)';
            ctx.lineWidth = isSel ? 1.8 : 1.1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(elbowX, ly);
            ctx.lineTo(edgeX, ly);
            ctx.stroke();
            ctx.fillStyle = a.id === 'm2' ? (GL && GL.heatColor ? GL.heatColor(m.jRatio, state.heatMode) : '#fb7185') : (isSel ? '#fde047' : '#38bdf8');
            ctx.beginPath(); ctx.arc(p.x, p.y, isSel ? 3.5 : 2.6, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(2,6,23,0.88)';
            ctx.fillRect(lx, ly - 8.5, tw, 17);
            ctx.strokeStyle = isSel ? '#fde047' : 'rgba(148,163,184,0.48)';
            ctx.strokeRect(lx, ly - 8.5, tw, 17);
            ctx.fillStyle = isSel ? '#fef08a' : '#e2e8f0';
            ctx.fillText(a.text, lx + 6, ly + 3);
            ctx.restore();
          });
        }
        drawStack(leftItems, true);
        drawStack(rightItems, false);
      }

      // Live Hover 3D Point-Probe Cursor Pill (synchronized with IR & MTTF)
      if (state.hoverProbe) {
        var hp = state.hoverProbe;
        var extra = (hp.irMv != null ? ('  IR=' + hp.irMv.toFixed(1) + 'mV') : '') +
          (hp.mttfHrs != null ? ('  MTTF=' + (hp.mttfHrs >= 1e6 ? (hp.mttfHrs / 1e6).toFixed(1) + 'M' : (hp.mttfHrs >= 1e3 ? (hp.mttfHrs / 1e3).toFixed(1) + 'k' : Math.round(hp.mttfHrs))) + 'h') : '');
        var pTxt = hp.label + '  |J|=' + hp.jMA.toFixed(2) + ' MA/cm²  ΔT=+' + hp.dT.toFixed(1) + '°C' + extra;
        ctx.font = 'bold 9.5px ui-monospace, monospace';
        var pw = ctx.measureText(pTxt).width + 14;
        var px = Math.max(8, Math.min(W - pw - 8, hp.sx + 12));
        var py = Math.max(36, Math.min(H - 54, hp.sy - 20));
        ctx.fillStyle = 'rgba(2,6,23,0.90)';
        ctx.fillRect(px, py, pw, 18);
        ctx.strokeStyle = 'rgba(253,224,71,0.82)';
        ctx.strokeRect(px, py, pw, 18);
        ctx.fillStyle = '#fde047';
        ctx.fillText(pTxt, px + 7, py + 12);
      }
    }

    function drawCrossSection(m) {
      var ctx = crossCanvas.getContext('2d');
      if (!ctx) return;
      var W = crossCanvas.width, H = crossCanvas.height;
      var fa = state.faMode || 'cad';
      if (state.viewMode === 'sem' && typeof Data.buildSemHeightfield === 'function' && typeof Data.sampleSemSlice === 'function') {
        var hf = Data.buildSemHeightfield(state);
        var sc = state.semCut || { u1: 0.12, v1: 0.32, u2: 0.88, v2: 0.32 };
        var sl = Data.sampleSemSlice(hf, sc.u1, sc.v1, sc.u2, sc.v2, 108);
        var pts = sl.points;
        var yBase = 162, yScale = 30;
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = fa === 'se' ? '#101419' : '#060c18';
        ctx.fillRect(0, 0, W, H);
        // Si substrate base
        ctx.fillStyle = fa === 'se' ? '#2c3138' : '#1e293b';
        ctx.fillRect(0, yBase, W, H - yBase);
        function fillProfile(key, color, baseArr) {
          ctx.fillStyle = color;
          ctx.beginPath();
          for (var i = 0; i < pts.length; i += 1) {
            var x = (i / (pts.length - 1)) * W;
            var y = yBase - pts[i][key] * yScale;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          for (var j = pts.length - 1; j >= 0; j -= 1) {
            var xb = (j / (pts.length - 1)) * W;
            var yb = baseArr ? (yBase - pts[j][baseArr] * yScale) : yBase;
            ctx.lineTo(xb, yb);
          }
          ctx.closePath();
          ctx.fill();
        }
        fillProfile('ox', fa === 'se' ? '#4b5563' : '#475569', null);
        fillProfile('poly', fa === 'se' ? '#6b7280' : '#64748b', null);
        fillProfile('m1', fa === 'se' ? '#9ca3af' : '#34d399', 'ox');
        fillProfile('m2', fa === 'se' ? '#d1d5db' : '#fbbf24', 'm1');
        fillProfile('m3', fa === 'se' ? '#f1f5f9' : '#38bdf8', 'm2');
        // Secondary-electron bright rim highlight on top surface
        ctx.strokeStyle = 'rgba(255,255,255,0.88)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (var k = 0; k < pts.length; k += 1) {
          var xr = (k / (pts.length - 1)) * W;
          var yr = yBase - pts[k].m3 * yScale;
          if (k === 0) ctx.moveTo(xr, yr); else ctx.lineTo(xr, yr);
        }
        ctx.stroke();
        // Labels & TM 2018 live verdict from the exact A-A' slice
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 10.5px ui-monospace, monospace';
        ctx.fillText("LIVE SLICE  A → A'  (" + (sc.u1 * 100).toFixed(0) + '%,' + (sc.v1 * 100).toFixed(0) + '%) → (' + (sc.u2 * 100).toFixed(0) + '%,' + (sc.v2 * 100).toFixed(0) + '%)', 14, 18);
        var vCol = sl.verdict === 'PASS' ? '#34d399' : (sl.verdict === 'MARGINAL' ? '#fbbf24' : '#fb7185');
        ctx.fillStyle = vCol;
        ctx.fillText('t_nom=' + sl.tNomUm.toFixed(2) + 'µm  t_step=' + sl.tStepUm.toFixed(2) + 'µm  Step Cov=' + Math.round(sl.effCovPct) + '%  ·  TM 2018: ' + sl.verdict + (sl.hasVia ? '  [W-VIA DIVOT]' : ''), 14, 34);
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('Si Bulk (Sub)', 14, 182);
        ctx.fillText('Poly/Oxide Step (α=' + Math.round(state.stepAngleDeg) + '°)', 260, 182);
        ctx.fillText('M1 (Green) · M2 (Amber) · M3 (Cyan)', 480, 182);
        crossReadout.textContent = "Slice A–A': " + Math.round(sl.effCovPct) + '% · ' + sl.verdict;
        crossReadout.style.color = vCol;
        return;
      }
      var isDam = m.metal && m.metal.arch === 'damascene';
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = fa === 'se' ? '#111418' : (fa === 'bse' ? '#0c0c0d' : (fa === 'obirch' ? '#05020c' : '#060c18'));
      ctx.fillRect(0, 0, W, H);

      var ang = Math.max(42, Math.min(88, state.stepAngleDeg)) * Math.PI / 180;
      var stepH = isDam ? 0 : 62;
      var slopePx = isDam ? 0 : Math.max(4, Math.min(58, stepH / Math.tan(ang)));
      var baseY = isDam ? 132 : 148, topY = baseY - stepH;
      var xL1 = 230 - slopePx, xL2 = 230, xR1 = 510, xR2 = 510 + slopePx;

      // Si bulk + diffusion wells
      ctx.fillStyle = fa === 'se' ? '#2c3138' : (fa === 'bse' ? '#3d3d40' : (fa === 'obirch' ? '#120826' : '#1e293b'));
      ctx.fillRect(0, baseY + 12, W, H - baseY);
      ctx.fillStyle = fa === 'se' ? '#3b424c' : (fa === 'bse' ? '#4a4a4e' : (fa === 'obirch' ? '#1b0f35' : '#1e3a5f'));
      ctx.fillRect(70, baseY + 12, 95, 16);
      ctx.fillStyle = fa === 'se' ? '#3f4650' : (fa === 'bse' ? '#4e4e52' : (fa === 'obirch' ? '#1e103b' : '#3b2e4d'));
      ctx.fillRect(575, baseY + 12, 95, 16);

      // Sloped trapezoidal SiO2 step (or planarized ILD trench for Dual-Damascene Cu)
      ctx.fillStyle = fa === 'se' ? '#464b52' : (fa === 'bse' ? '#262628' : (fa === 'obirch' ? '#1a0b2e' : ((state.dpaStage === 'stain' || state.dpaStage === 'fib') ? '#3b6c8c' : '#475569')));
      ctx.beginPath();
      ctx.moveTo(0, baseY); ctx.lineTo(xL1, baseY); ctx.lineTo(xL2, topY);
      ctx.lineTo(xR1, topY); ctx.lineTo(xR2, baseY); ctx.lineTo(W, baseY);
      ctx.lineTo(W, baseY + 12); ctx.lineTo(0, baseY + 12); ctx.closePath();
      ctx.fill();

      var tNomPx = Math.max(14, Math.min(36, state.thickUm * 24));
      var tStepPx = Math.max(2.5, tNomPx * (state.stepCovPct / 100));
      var hotCol = (GL && GL.heatColor) ? GL.heatColor(m.jRatio, state.heatMode) : (m.overallStatus === 'PASS' ? '#34d399' : '#fb7185');
      if (fa === 'se') hotCol = '#cbd5e1';
      else if (fa === 'bse') hotCol = '#e5e7eb';
      else if (fa === 'obirch') hotCol = '#fde047';

      // Barrier liner stripe (U-shaped TaN/Ta for Dual-Damascene Cu, bottom TiN for Al)
      ctx.strokeStyle = m.linerShunted ? '#fb923c' : (fa === 'bse' ? '#f8fafc' : (fa === 'se' ? '#94a3b8' : ((state.dpaStage === 'stain' || state.dpaStage === 'fib') ? '#d49a35' : '#92703d')));
      ctx.lineWidth = m.linerShunted ? 4.0 : 2.5;
      ctx.beginPath();
      if (isDam) {
        ctx.moveTo(18, baseY - tNomPx); ctx.lineTo(18, baseY); ctx.lineTo(W - 18, baseY); ctx.lineTo(W - 18, baseY - tNomPx);
      } else {
        ctx.moveTo(18, baseY); ctx.lineTo(xL1, baseY); ctx.lineTo(xL2, topY);
        ctx.lineTo(xR1, topY); ctx.lineTo(xR2, baseY); ctx.lineTo(W - 18, baseY);
      }
      ctx.stroke();

      // Metal segments
      var metGrad = ctx.createLinearGradient(0, topY - tNomPx, 0, baseY);
      if (fa === 'se') {
        metGrad.addColorStop(0, '#d1d5db'); metGrad.addColorStop(0.5, '#7c828a'); metGrad.addColorStop(1, '#4b5563');
      } else if (fa === 'bse') {
        var bseCol = isDam ? '#d4d4d8' : '#a1a1aa';
        metGrad.addColorStop(0, bseCol); metGrad.addColorStop(1, bseCol);
      } else if (fa === 'obirch') {
        metGrad.addColorStop(0, '#4c1d95'); metGrad.addColorStop(1, '#1e1b4b');
      } else if (state.heatMode === 'thermal') {
        metGrad.addColorStop(0, '#6d28d9'); metGrad.addColorStop(1, '#3b0764');
      } else {
        metGrad.addColorStop(0, '#f1f5f9'); metGrad.addColorStop(0.55, m.metal.color); metGrad.addColorStop(1, '#64748b');
      }
      ctx.fillStyle = metGrad;

      if (isDam) {
        // Planarized Dual-Damascene Cu fill with CMP dishing
        ctx.beginPath();
        ctx.moveTo(18, baseY);
        ctx.lineTo(18, baseY - tNomPx);
        ctx.quadraticCurveTo(W * 0.5, baseY - tNomPx + 7, W - 18, baseY - tNomPx);
        ctx.lineTo(W - 18, baseY);
        ctx.closePath();
        ctx.fill();
        // SiCN dielectric cap
        ctx.fillStyle = fa === 'se' ? '#9ca3af' : (fa === 'bse' ? '#3f3f46' : 'rgba(56,189,248,0.45)');
        ctx.fillRect(14, baseY - tNomPx - 5, W - 28, 5);
      } else {
        ctx.fillRect(18, baseY - tNomPx, xL1 - 18, tNomPx);
        ctx.fillRect(xL2, topY - tNomPx, xR1 - xL2, tNomPx);
        ctx.fillRect(xR2, baseY - tNomPx, W - 18 - xR2, tNomPx);
        ctx.fillStyle = hotCol;
        ctx.beginPath();
        ctx.moveTo(xL1 - tStepPx, baseY - tNomPx);
        ctx.lineTo(xL2 - tStepPx * 0.25, topY - tNomPx);
        ctx.lineTo(xL2, topY);
        ctx.lineTo(xL1, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(xR1, topY);
        ctx.lineTo(xR1 + tStepPx * 0.25, topY - tNomPx);
        ctx.lineTo(xR2 + tStepPx, baseY - tNomPx);
        ctx.lineTo(xR2, baseY);
        ctx.closePath();
        ctx.fill();
      }

      // Via 2 Tungsten (W) plugs connecting down through oxide (true high-Z brightness in BSE)
      var viaPlugXs = [150, 355, 385, 595];
      viaPlugXs.forEach(function (vx) {
        var isSramVoid = (state.fullDieThinSites || []).indexOf('sram_via') >= 0 && vx === 355;
        ctx.fillStyle = fa === 'bse' ? '#f8fafc' : (fa === 'se' ? '#b8c0cc' : (fa === 'obirch' ? '#3b0764' : '#64748b'));
        ctx.fillRect(vx - 6, baseY, 12, 14);
        if (isSramVoid) {
          ctx.fillStyle = '#04060c';
          ctx.beginPath(); ctx.ellipse(vx, baseY + 7, 3.5, 5, 0, 0, Math.PI * 2); ctx.fill();
        }
      });

      // SE SEM topographic edge-effect brightness on M3->M2 oxide step walls & columnar grain boundaries
      if (fa === 'se' && !isDam) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.78)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(xL1, baseY); ctx.lineTo(xL2, topY);
        ctx.moveTo(xR1, topY); ctx.lineTo(xR2, baseY);
        ctx.stroke();
        // Columnar Al grain boundary striations
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        for (var gb = 34; gb < W - 26; gb += 19) {
          var inTop = gb >= xL2 && gb <= xR1;
          var gTop = inTop ? topY - tNomPx : baseY - tNomPx;
          var gBot = inTop ? topY : baseY;
          ctx.beginPath(); ctx.moveTo(gb, gTop); ctx.lineTo(gb + ((gb % 38 === 0) ? 2 : -2), gBot); ctx.stroke();
        }
        ctx.restore();
      }

      // BSE Material atomic-number (Z) contrast legend
      if (fa === 'bse') {
        ctx.fillStyle = 'rgba(10,10,12,0.82)';
        ctx.fillRect(W - 228, 30, 214, 18);
        ctx.fillStyle = '#e5e7eb';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.fillText('BSE Z: W(74) > Cu(29) > Si(14) > Al(13) > SiO₂(11)', W - 222, 42);
      }

      // OBIRCH / IR localized Gaussian thermal-spot overlay centered on highest I²R bottleneck
      if (fa === 'obirch') {
        var fdNow = (typeof Data.computeFullDieModel === 'function') ? Data.computeFullDieModel(state, m) : null;
        var worstId = (fdNow && fdNow.worstStage) ? fdNow.worstStage.id : 'trunk_step';
        var hx = isDam ? W * 0.5 : xL1;
        var hy = isDam ? baseY - tNomPx * 0.5 : (baseY + topY) * 0.5;
        if (worstId === 'pad_neck') { hx = 105; hy = baseY - tNomPx * 0.5; }
        else if (worstId === 'sram_via') { hx = 355; hy = baseY + 6; }
        else if (worstId === 'logic_m2') { hx = 370; hy = topY - tNomPx * 0.5; }
        else if (worstId === 'output_m1') { hx = 595; hy = baseY - tNomPx * 0.4; }
        else if (worstId === 'trunk_step') { hx = xL1; hy = (baseY + topY) * 0.5; }
        var pwrRatio = fdNow ? Math.max(0.5, fdNow.maxDT / 18) : m.jRatio;
        var rad = 34 + Math.min(92, pwrRatio * 26);
        var og = ctx.createRadialGradient(hx, hy, 3, hx, hy, rad);
        og.addColorStop(0, 'rgba(255,255,220,0.96)');
        og.addColorStop(0.22, 'rgba(251,146,60,0.80)');
        og.addColorStop(0.55, 'rgba(190,18,60,0.38)');
        og.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = og;
        ctx.fillRect(hx - rad, hy - rad, rad * 2, rad * 2);
        ctx.strokeStyle = 'rgba(253,224,71,0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(hx, hy, 12, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.fillText('PEAK I²R: ' + worstId.toUpperCase(), Math.max(12, Math.min(W - 140, hx + 14)), Math.max(46, hy - 8));
      }

      // Live 3D Cut-plane vertical slice marker (synced to Cut slider)
      var cutFrac = Math.max(0.22, Math.min(1.0, (state.cutPct != null ? state.cutPct : 100) / 100));
      if (cutFrac < 0.99) {
        var cutX = 24 + cutFrac * (W - 48);
        ctx.save();
        ctx.strokeStyle = 'rgba(34,211,238,0.82)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(cutX, 32); ctx.lineTo(cutX, baseY + 26); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#22d3ee';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.fillText('CUT ' + Math.round(state.cutPct) + '%', Math.max(8, cutX - 24), 42);
        ctx.restore();
      }

      // Secondary-electron bright edge highlight
      ctx.strokeStyle = fa === 'se' ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.58)';
      ctx.lineWidth = fa === 'se' ? 1.8 : 1.2;
      ctx.beginPath();
      if (isDam) {
        ctx.moveTo(18, baseY - tNomPx);
        ctx.quadraticCurveTo(W * 0.5, baseY - tNomPx + 7, W - 18, baseY - tNomPx);
      } else {
        ctx.moveTo(18, baseY - tNomPx);
        ctx.lineTo(xL1 - tStepPx, baseY - tNomPx);
        ctx.lineTo(xL2 - tStepPx * 0.25, topY - tNomPx);
        ctx.lineTo(xR1 + tStepPx * 0.25, topY - tNomPx);
        ctx.lineTo(xR2 + tStepPx, baseY - tNomPx);
        ctx.lineTo(W - 18, baseY - tNomPx);
      }
      ctx.stroke();

      // Effective void / EM drift notch & micro-void grain rim
      if (m.effectiveVoidPct > 6) {
        var vX = state.faultType === 'em_drift' ? xR1 + 2 : xL1 - Math.max(4, tStepPx * 0.8);
        var vW = Math.max(4, tStepPx * (m.effectiveVoidPct / 70));
        ctx.fillStyle = '#04060c';
        ctx.fillRect(vX, baseY - 22, vW, 18);
        if (fa === 'se') {
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(vX, baseY - 22, vW, 18);
        }
      }

      // Oxide step angle arc (α) annotation on left step corner
      if (!isDam) {
        ctx.strokeStyle = 'rgba(34,211,238,0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(xL1, baseY, 20, -ang, 0);
        ctx.stroke();
        ctx.fillStyle = '#67e8f9';
        ctx.font = 'bold 9.5px ui-monospace, monospace';
        ctx.fillText('α=' + Math.round(state.stepAngleDeg) + '°', xL1 + 22, baseY - 6);
      }

      // Authentic SE SEM deterministic grain speckles & raster scanlines
      var lineStep = fa === 'se' ? 2 : 3;
      ctx.fillStyle = fa === 'se' ? 'rgba(255,255,255,0.065)' : 'rgba(255,255,255,0.022)';
      for (var sy = 0; sy < H; sy += lineStep) ctx.fillRect(0, sy, W, 1);
      if (fa === 'se') {
        for (var gi = 0; gi < 260; gi += 1) {
          var gx = ((gi * 197 + 31) % W);
          var gy = ((gi * 131 + 17) % H);
          ctx.fillStyle = (gi % 2 === 0) ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.16)';
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }

      // Soft micrograph radial vignette
      var vig = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.45, W * 0.5, H * 0.5, W * 0.62);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(2,6,23,0.48)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      // Virtual draggable measurement calipers (MIL-STD-883 TM 2018 Class S/B)
      var calPassTh = state.caliperClass === 'B' ? 40 : 50;
      var calMargTh = state.caliperClass === 'B' ? 25 : 30;
      if (state.showCalipers) {
        var cal = state.calipers;
        var nomPx = Math.max(1, Math.abs(cal.nomBot - cal.nomTop));
        var stpPx = Math.max(1, Math.abs(cal.stepR - cal.stepL));
        var measPct = (stpPx / nomPx) * 100;
        var calVerdict = measPct >= calPassTh ? 'PASS' : (measPct >= calMargTh ? 'MARGINAL' : 'REJECT');
        var calCol = calVerdict === 'PASS' ? '#34d399' : (calVerdict === 'MARGINAL' ? '#fbbf24' : '#fb7185');
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(40, cal.nomTop); ctx.lineTo(135, cal.nomTop); ctx.moveTo(40, cal.nomBot); ctx.lineTo(135, cal.nomBot); ctx.stroke();
        ctx.strokeStyle = '#fde047';
        ctx.beginPath(); ctx.moveTo(cal.stepL, 58); ctx.lineTo(cal.stepL, 160); ctx.moveTo(cal.stepR, 58); ctx.lineTo(cal.stepR, 160); ctx.stroke();
        ctx.fillStyle = 'rgba(2,6,23,0.92)';
        ctx.fillRect(14, 6, 405, 18);
        ctx.fillStyle = calCol;
        ctx.font = 'bold 9.5px ui-monospace, monospace';
        ctx.fillText('CALIPER [Class ' + (state.caliperClass || 'S') + ']: ' + stpPx.toFixed(0) + ' / ' + nomPx.toFixed(0) + 'px = ' + measPct.toFixed(0) + '% · TM 2018: ' + calVerdict + (state.caliperLog.length ? ' (Log:' + state.caliperLog.length + ')' : ''), 20, 18);
      }

      // Open-Circuit failure flag when EM age reaches 100% and line is not Blech-immortal
      var isOpenCkt = (state.emAgePct >= 100) && !(m.blech && m.blech.immortal);
      if (isOpenCkt) {
        ctx.fillStyle = 'rgba(159,18,57,0.92)';
        ctx.fillRect(W * 0.5 - 115, 48, 230, 22);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px ui-monospace, monospace';
        ctx.fillText('⚠ EM OPEN-CIRCUIT FAILURE', W * 0.5 - 92, 63);
      }

      // Dimension annotations & mode label
      var zm = state.faZoom || 1;
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.fillText('Si Bulk', 16, 180);
      ctx.fillText(isDam ? 'Dual-Damascene Cu (CMP + SiCN Cap)' : ('SiO₂ Oxide Step (α = ' + Math.round(state.stepAngleDeg) + '°)'), isDam ? 255 : 282, isDam ? 168 : 122);
      ctx.fillText('t_nom = ' + state.thickUm.toFixed(2) + ' µm', 36, baseY - tNomPx - 8);
      ctx.fillStyle = hotCol;
      var topLine = '[' + fa.toUpperCase() + ' ' + zm + '×]  t_step = ' + m.tStepUm.toFixed(2) + ' µm (' + Math.round(state.stepCovPct) + '%)  ·  Peak J = ' + m.jPeakMA.toFixed(2) + ' MA/cm²  ·  Void ' + Math.round(m.effectiveVoidPct) + '%';
      ctx.fillText(topLine, state.showCalipers ? 426 : 96, 24);
      if (state.polishBevelDeg > 0) {
        ctx.fillStyle = '#fbbf24';
        ctx.fillText('Bevel θ=' + Math.round(state.polishBevelDeg) + '° → t_app=' + m.tApparentUm.toFixed(2) + ' µm (+' + m.bevelErrorPct.toFixed(1) + '% error)', 225, 42);
      }
      ctx.fillStyle = '#d49a35';
      ctx.fillText(m.metal.linerName, 560, baseY - tNomPx - 8);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('TM 2018 Class ' + (state.caliperClass || 'S') + ': ≥' + calPassTh + '% Pass · ' + calMargTh + '–' + (calPassTh - 1) + '% Marginal · <' + calMargTh + '% Reject', 235, 180);

      // Calibrated live µm scale bar synced to FA zoom (bottom-right)
      var barUm = zm >= 4 ? '0.25 µm' : (zm >= 2 ? '0.50 µm' : '1.0 µm');
      var sbX = W - 82, sbY = 182, sbW = 54;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sbX, sbY - 3); ctx.lineTo(sbX, sbY); ctx.lineTo(sbX + sbW, sbY); ctx.lineTo(sbX + sbW, sbY - 3);
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      ctx.fillText(barUm, sbX + 8, sbY - 5);

      crossReadout.textContent = 'Step Cov: ' + Math.round(state.stepCovPct) + '% · ' + m.stepStatus + ' (Class ' + (state.caliperClass || 'S') + ')' + (isOpenCkt ? ' · OPEN-CKT' : '');
      crossReadout.style.color = isOpenCkt ? '#fb7185' : (m.stepStatus === 'PASS' ? '#34d399' : (m.stepStatus === 'MARGINAL' ? '#fbbf24' : '#fb7185'));
    }

    function updateHud(m) {
      var fd = (typeof Data.computeFullDieModel === 'function') ? Data.computeFullDieModel(state, m) : null;
      var syncJStatus = (fd && fd.anyReject) ? 'REJECT' : ((fd && fd.anyMarginal) ? 'MARGINAL' : (m.jStatus || m.overallStatus));
      var trulyImmortal = Boolean(m.blech && m.blech.immortal) && !(fd && fd.anyReject) && (!fd || fd.allBlechImmortal);
      hud.replaceChildren();
      hud.appendChild(el('span', 'cd3d-chip', state.presetLabel || 'Custom'));
      hud.appendChild(el('span', 'cd3d-chip', m.metal.name.split(' ')[0]));
      hud.appendChild(el('span', 'cd3d-chip ' + statusClass(m.stepStatus), 'STEP: ' + m.stepStatus));
      hud.appendChild(el('span', 'cd3d-chip ' + statusClass(syncJStatus), 'J: ' + syncJStatus));
      hud.appendChild(el('span', 'cd3d-chip ' + statusClass(m.thermalStatus || 'PASS'), 'T: ' + (m.thermalStatus || 'PASS')));
      hud.appendChild(el('span', 'cd3d-chip ' + statusClass(m.emStatus), 'EM: ' + m.emStatus));
      hud.appendChild(el('span', 'cd3d-chip', 'J=' + (fd ? fd.worstStage.jMA : m.jPeakMA).toFixed(2)));
      hud.appendChild(el('span', 'cd3d-chip', 'ΔT=+' + (fd ? fd.maxDT : m.deltaT).toFixed(1) + '°C'));
      if (trulyImmortal) {
        hud.appendChild(el('span', 'cd3d-chip is-immortal', 'BLECH IMMORTAL'));
      } else {
        hud.appendChild(el('span', 'cd3d-chip ' + ((fd && fd.anyReject) ? 'is-fail' : 'is-warn'), (fd && fd.anyReject) ? 'ACTIVE EM VOIDING' : 'EM DRIFT ACTIVE'));
      }
      if (m.linerShunted) {
        hud.appendChild(el('span', 'cd3d-chip is-warn', 'LINER SHUNTED'));
      }
      if (m.thermalRunaway) {
        hud.appendChild(el('span', 'cd3d-chip is-runaway', '⚠ THERMAL RUNAWAY / FUSING'));
      }
    }

    function addSlider(parent, label, min, max, step, val, fmt, onChange) {
      var f = el('div', 'cd3d-field');
      var r = el('div', 'cd3d-field-row');
      r.appendChild(el('span', null, label));
      var vEl = el('strong', null, fmt(val));
      r.appendChild(vEl);
      var inp = document.createElement('input');
      inp.type = 'range'; inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(val);
      inp.addEventListener('input', function () {
        var nv = Number(inp.value);
        vEl.textContent = fmt(nv);
        onChange(nv);
      });
      f.appendChild(r);
      f.appendChild(inp);
      parent.appendChild(f);
    }

    function renderConsole() {
      var m = Data.computeMetrics(state);
      tabBar.replaceChildren();
      [
        { id: 'tutorials', lbl: '🎓 Learn' },
        { id: 'sim', lbl: '⚡ Sim' },
        { id: 'stats', lbl: '📊 Stats' },
        { id: 'stack', lbl: '🧱 Stack' },
        { id: 'dpa', lbl: '🔬 DPA' }
      ].forEach(function (t) {
        var b = el('button', 'cd3d-tab' + (state.tab === t.id ? ' is-active' : ''), t.lbl);
        b.type = 'button';
        b.addEventListener('click', function () { state.tab = t.id; renderConsole(); });
        tabBar.appendChild(b);
      });

      tabBody.replaceChildren();
      if (state.tab === 'tutorials') {
        Data.TUTORIALS.forEach(function (tut, ti) {
          var isCur = ti === state.tutIdx;
          var card = el('div', 'cd3d-tut-card' + (isCur ? ' is-active' : ''));
          var h = el('div', 'cd3d-layer-head');
          h.appendChild(el('span', null, tut.title));
          h.appendChild(el('span', 'cd3d-chip', tut.badge));
          card.appendChild(h);
          if (isCur) {
            var st = tut.steps[state.stepIdx] || tut.steps[0];
            card.appendChild(el('strong', null, 'Step ' + (state.stepIdx + 1) + '/' + tut.steps.length + ': ' + st.heading));
            card.appendChild(el('p', 'cd3d-note', st.body));
            var nav = el('div', 'cd3d-tut-nav');
            var prevB = el('button', 'cd3d-btn', '← Prev');
            prevB.type = 'button';
            prevB.disabled = state.stepIdx === 0;
            prevB.addEventListener('click', function () {
              state.stepIdx = Math.max(0, state.stepIdx - 1);
              applyTutStep();
            });
            var nextB = el('button', 'cd3d-btn is-active', state.stepIdx < tut.steps.length - 1 ? 'Next Step →' : 'Next Lesson →');
            nextB.type = 'button';
            nextB.addEventListener('click', function () {
              if (state.stepIdx < tut.steps.length - 1) state.stepIdx += 1;
              else { state.tutIdx = (state.tutIdx + 1) % Data.TUTORIALS.length; state.stepIdx = 0; }
              applyTutStep();
            });
            nav.appendChild(prevB);
            nav.appendChild(nextB);
            card.appendChild(nav);
          } else {
            card.style.cursor = 'pointer';
            card.addEventListener('click', function () {
              state.tutIdx = ti; state.stepIdx = 0; applyTutStep();
            });
          }
          tabBody.appendChild(card);
        });
        // Interactive Failure-Analysis Guided Scenarios / Debug Mode
        if (Data.DEBUG_SCENARIOS && Data.DEBUG_SCENARIOS.length) {
          var dbgCard = el('div', 'cd3d-prep-card');
          dbgCard.style.marginTop = '8px';
          dbgCard.appendChild(el('strong', null, '🕵️ Debug Mode / FA Lab Assessment'));
          dbgCard.appendChild(el('p', 'cd3d-note', 'Load an aerospace failure case. The bottleneck stays hidden until you inspect in SE SEM, OBIRCH / IR & Calipers and submit your diagnosis.'));
          Data.DEBUG_SCENARIOS.forEach(function (ds) {
            var isAct = state.debugScenarioId === ds.id;
            var btn = el('button', 'cd3d-btn' + (isAct ? ' is-active' : ''), ds.title);
            btn.type = 'button';
            btn.style.display = 'block';
            btn.style.width = '100%';
            btn.style.textAlign = 'left';
            btn.style.marginTop = '4px';
            btn.addEventListener('click', function () {
              state.debugScenarioId = ds.id;
              state.debugReveal = false;
              state.debugHintTier = 0;
              state.debugScore = null;
              state.debugSteps = { se: false, obirch: false, cut: false, calipers: false };
              Object.keys(ds.apply).forEach(function (k) { state[k] = ds.apply[k]; });
              if (Array.isArray(ds.apply.fullDieThinSites)) {
                state.fullDieThinSites = ds.apply.fullDieThinSites.slice();
                syncFdSiteChks();
              }
              state.faMode = 'obirch';
              state.debugSteps.obirch = true;
              Object.keys(faBtns).forEach(function (k) { faBtns[k].classList.toggle('is-active', k === 'obirch'); });
              syncViewBtns();
              setCamPreset('iso');
              renderConsole();
            });
            dbgCard.appendChild(btn);
            if (isAct) {
              dbgCard.appendChild(el('p', 'cd3d-note', ds.mission + ' ' + ds.prompt));
              var stp = state.debugSteps || { se: false, obirch: false, cut: false, calipers: false };
              var chkWrap = el('div', 'cd3d-note');
              chkWrap.style.marginTop = '4px';
              chkWrap.style.fontFamily = 'ui-monospace, monospace';
              chkWrap.style.fontSize = '0.70rem';
              [
                [stp.se, '1. Inspect in SE SEM mode'],
                [stp.obirch, '2. Inspect OBIRCH / IR hotspot'],
                [stp.calipers, '3. Measure step cov with Calipers'],
                [stp.cut, '4. Drag Cut slider through defect']
              ].forEach(function (pair) {
                var ln = el('div', null, (pair[0] ? '☑ ' : '☐ ') + pair[1]);
                ln.style.color = pair[0] ? 'var(--cd-pass)' : 'var(--cd-muted)';
                chkWrap.appendChild(ln);
              });
              dbgCard.appendChild(chkWrap);

              // Suspect stage & primary failure mechanism selectors
              var dGrid = el('div', 'cd3d-forensic-grid');
              dGrid.style.marginTop = '6px';
              var stSel = document.createElement('select');
              [
                ['pad_neck', 'VDD Pad / M3 Entry Neck'],
                ['trunk_step', 'Main M3→M2 Trunk Step'],
                ['logic_m2', 'Logic Core M2 Branch'],
                ['sram_via', 'SRAM Macro Via 2 Array'],
                ['output_m1', 'Output Driver M1 Return']
              ].forEach(function (pair) {
                var op = document.createElement('option');
                op.value = pair[0]; op.textContent = pair[1];
                if (state.debugGuessSite === pair[0]) op.selected = true;
                stSel.appendChild(op);
              });
              stSel.addEventListener('change', function () { state.debugGuessSite = stSel.value; });

              var mechSel = document.createElement('select');
              ['Step Coverage Thinning', 'EM Voiding', 'Joule Burnout'].forEach(function (mc) {
                var op = document.createElement('option');
                op.value = mc; op.textContent = mc;
                if (state.debugGuessMechanism === mc) op.selected = true;
                mechSel.appendChild(op);
              });
              mechSel.addEventListener('change', function () { state.debugGuessMechanism = mechSel.value; });
              dGrid.appendChild(stSel);
              dGrid.appendChild(mechSel);
              dbgCard.appendChild(dGrid);

              // 3-tier hint system
              var hintRow = el('div', 'cd3d-tut-nav');
              hintRow.style.marginTop = '6px';
              var hintBtn = el('button', 'cd3d-btn', state.debugHintTier >= 3 ? 'Hints Exhausted (3/3)' : ('💡 Hint (' + state.debugHintTier + '/3)'));
              hintBtn.type = 'button';
              hintBtn.disabled = state.debugHintTier >= 3;
              hintBtn.addEventListener('click', function () {
                state.debugHintTier = Math.min(3, (state.debugHintTier || 0) + 1);
                renderConsole();
              });
              var revBtn = el('button', 'cd3d-btn is-active', state.debugReveal ? '✓ Diagnosed' : 'Submit Diagnosis');
              revBtn.type = 'button';
              revBtn.addEventListener('click', function () {
                var siteOk = state.debugGuessSite === ds.truthSite;
                var mechOk = state.debugGuessMechanism === (ds.truthMechanism || 'Step Coverage Thinning');
                var checksDone = (stp.se ? 1 : 0) + (stp.obirch ? 1 : 0) + (stp.calipers ? 1 : 0);
                var rawScore = (siteOk ? 45 : 0) + (mechOk ? 35 : 0) + Math.round((checksDone / 3) * 20);
                var penalty = (state.debugHintTier || 0) * 10;
                state.debugScore = {
                  score: Math.max(0, rawScore - penalty),
                  siteOk: siteOk,
                  mechOk: mechOk,
                  checksDone: checksDone,
                  hintsUsed: state.debugHintTier || 0
                };
                state.debugReveal = true;
                renderConsole();
              });
              var exitBtn = el('button', 'cd3d-btn', 'Exit');
              exitBtn.type = 'button';
              exitBtn.addEventListener('click', function () {
                state.debugScenarioId = ''; state.debugReveal = false; state.debugScore = null; renderConsole();
              });
              hintRow.appendChild(hintBtn);
              hintRow.appendChild(revBtn);
              hintRow.appendChild(exitBtn);
              dbgCard.appendChild(hintRow);

              if (state.debugHintTier > 0 && Array.isArray(ds.hints)) {
                for (var hi = 0; hi < Math.min(state.debugHintTier, ds.hints.length); hi += 1) {
                  var hp = el('div', 'cd3d-note', ds.hints[hi]);
                  hp.style.marginTop = '4px';
                  hp.style.color = '#fbbf24';
                  dbgCard.appendChild(hp);
                }
              }

              if (state.debugReveal && state.debugScore) {
                var sc = state.debugScore;
                var cmp = el('div', 'cd3d-prep-card');
                cmp.style.marginTop = '6px';
                cmp.style.borderColor = sc.score >= 70 ? '#34d399' : '#fbbf24';
                cmp.appendChild(el('strong', null, 'Diagnostic Accuracy Score: ' + sc.score + ' / 100'));
                cmp.appendChild(el('div', 'cd3d-note', 'Your Stage: ' + state.debugGuessSite + (sc.siteOk ? ' ✓' : ' ✕') + '  |  Truth: ' + ds.truthSite));
                cmp.appendChild(el('div', 'cd3d-note', 'Your Mechanism: ' + state.debugGuessMechanism + (sc.mechOk ? ' ✓' : ' ✕') + '  |  Truth: ' + (ds.truthMechanism || ds.truthCause)));
                cmp.appendChild(el('div', 'cd3d-note', 'Evidence Checks: ' + sc.checksDone + '/3 (SE SEM, OBIRCH, Calipers) · Hints: ' + sc.hintsUsed + '/3 (-' + (sc.hintsUsed * 10) + ' pts)'));
                cmp.appendChild(el('div', 'cd3d-note', 'Root Cause: ' + ds.hint));
                dbgCard.appendChild(cmp);
              }
            }
          });
          tabBody.appendChild(dbgCard);
        }
      } else if (state.tab === 'sim') {
        var exField = el('div', 'cd3d-field');
        exField.appendChild(el('span', null, 'Microcircuit Example'));
        var exSel = document.createElement('select');
        exSel.id = 'cd3dExampleSelect';
        Data.EXAMPLES.forEach(function (ex) {
          var op = document.createElement('option');
          op.value = ex.id; op.textContent = ex.name;
          if (ex.id === state.exampleId) op.selected = true;
          exSel.appendChild(op);
        });
        exSel.addEventListener('change', function () {
          applyExample(exSel.value);
          exSlider.value = String(state.explodePct);
          cutSlider.value = String(state.cutPct);
          renderConsole();
        });
        exField.appendChild(exSel);
        tabBody.appendChild(exField);

        var curEx = Data.getExampleById(state.exampleId);
        tabBody.appendChild(el('p', 'cd3d-note', curEx.summary + ' (' + curEx.clause + ')'));

        // Adjacent-layer rerouting fault presets (Item #3)
        if (Data.FAULT_PRESETS && Data.FAULT_PRESETS.length) {
          var fLbl = el('small', null, 'FAULT SCENARIO PRESETS');
          fLbl.style.display = 'block';
          fLbl.style.marginTop = '8px';
          fLbl.style.marginBottom = '4px';
          fLbl.style.fontWeight = '700';
          fLbl.style.color = 'var(--cd-muted)';
          tabBody.appendChild(fLbl);
          var fGrid = el('div', 'cd3d-fault-grid');
          Data.FAULT_PRESETS.forEach(function (fp) {
            var fb = el('button', 'cd3d-btn' + (state.faultType === fp.faultType ? ' is-active' : ''), fp.label);
            fb.type = 'button';
            fb.title = fp.note;
            fb.addEventListener('click', function () {
              state.presetLabel = fp.label;
              state.faultType = fp.faultType;
              state.stepCovPct = fp.stepCovPct;
              state.stepAngleDeg = fp.stepAngleDeg;
              state.voidPct = fp.voidPct;
              state.emAgePct = fp.emAgePct;
              renderConsole();
            });
            fGrid.appendChild(fb);
          });
          tabBody.appendChild(fGrid);
        }

        // Save / Load JSON + Scenario Compare A vs B
        var ioRow = el('div', 'cd3d-fa-bar');
        var pinBtn = el('button', 'cd3d-btn', state.pinnedScenarioA ? '📌 Re-Pin A' : '📌 Pin A');
        pinBtn.type = 'button';
        pinBtn.addEventListener('click', function () {
          var mm = Data.computeMetrics(state);
          state.pinnedScenarioA = { label: state.presetLabel, jPeakMA: mm.jPeakMA, deltaT: mm.deltaT, mttfEffHrs: mm.mttfEffHrs, rRatio: mm.rRatio };
          renderConsole();
        });
        var saveJsonBtn = el('button', 'cd3d-btn', '💾 Save JSON');
        saveJsonBtn.type = 'button';
        saveJsonBtn.addEventListener('click', function () {
          var payload = {
            version: Solver ? Solver.SOLVER_VERSION : '3.0.0',
            timestamp: new Date().toISOString(),
            params: {
              metalId: state.metalId, currentMa: state.currentMa, widthUm: state.widthUm,
              thickUm: state.thickUm, lineLengthUm: state.lineLengthUm, stepCovPct: state.stepCovPct,
              stepAngleDeg: state.stepAngleDeg, voidPct: state.voidPct, emAgePct: state.emAgePct,
              tempC: state.tempC, viaCount: state.viaCount, grainMode: state.grainMode,
              waveformMode: state.waveformMode, dutyPct: state.dutyPct, freqHz: state.freqHz,
              dRRcrit: state.dRRcrit, targetLifeHrs: state.targetLifeHrs
            }
          };
          var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a'); a.href = url; a.download = 'cd3d-scenario.json'; a.click();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        });
        var loadInp = document.createElement('input');
        loadInp.type = 'file'; loadInp.accept = '.json,application/json'; loadInp.hidden = true;
        loadInp.addEventListener('change', function () {
          if (!loadInp.files || !loadInp.files[0]) return;
          var rd = new FileReader();
          rd.onload = function () {
            try {
              var obj = JSON.parse(String(rd.result || '{}'));
              var pr = obj.params || obj;
              Object.keys(pr).forEach(function (k) { if (k in state) state[k] = pr[k]; });
              state.presetLabel = 'Loaded JSON';
              renderConsole();
            } catch (_e) {}
          };
          rd.readAsText(loadInp.files[0]);
        });
        var loadJsonBtn = el('button', 'cd3d-btn', '📂 Load JSON');
        loadJsonBtn.type = 'button';
        loadJsonBtn.addEventListener('click', function () { loadInp.click(); });
        ioRow.appendChild(pinBtn);
        ioRow.appendChild(saveJsonBtn);
        ioRow.appendChild(loadJsonBtn);
        ioRow.appendChild(loadInp);
        tabBody.appendChild(ioRow);

        var metField = el('div', 'cd3d-field');
        metField.style.marginTop = '4px';
        metField.appendChild(el('span', null, 'Metallization System'));
        var metSel = document.createElement('select');
        Data.METALS.forEach(function (mt) {
          var op = document.createElement('option');
          op.value = mt.id; op.textContent = mt.name + ' (Jmax ' + mt.jMaxMA + ' MA/cm²)';
          if (mt.id === state.metalId) op.selected = true;
          metSel.appendChild(op);
        });
        metSel.addEventListener('change', function () { state.metalId = metSel.value; state.presetLabel = 'Custom'; renderConsole(); });
        metField.appendChild(metSel);
        tabBody.appendChild(metField);

        tabBody.appendChild(el('div', 'cd3d-formula', 'J = I / (w × t_eff)   |   ∇·(σ(T)∇V)=0   |   G·V=I (KCL)'));

        function markCustomAndUpdate(fn) {
          return function (v) { state.presetLabel = 'Custom'; fn(v); updateLiveOnly(); };
        }
        addSlider(tabBody, 'Current I', 0, 150, 1, state.currentMa, function (v) { return v + ' mA'; }, markCustomAndUpdate(function (v) { state.currentMa = v; }));
        addSlider(tabBody, 'Trace Width w', 0.5, 20, 0.5, state.widthUm, function (v) { return v.toFixed(1) + ' µm'; }, markCustomAndUpdate(function (v) { state.widthUm = v; }));
        addSlider(tabBody, 'Nominal Thickness t', 0.2, 2.5, 0.05, state.thickUm, function (v) { return v.toFixed(2) + ' µm'; }, markCustomAndUpdate(function (v) { state.thickUm = v; }));
        addSlider(tabBody, 'Line Length L (Blech)', 2, 200, 1, state.lineLengthUm, function (v) { return Math.round(v) + ' µm'; }, markCustomAndUpdate(function (v) { state.lineLengthUm = v; }));
        addSlider(tabBody, 'Step Coverage %', 5, 100, 1, state.stepCovPct, function (v) { return Math.round(v) + '%'; }, markCustomAndUpdate(function (v) { state.stepCovPct = v; }));
        addSlider(tabBody, 'Oxide Step Angle α', 40, 88, 1, state.stepAngleDeg, function (v) { return Math.round(v) + '°'; }, markCustomAndUpdate(function (v) { state.stepAngleDeg = v; }));
        addSlider(tabBody, 'Base Void / Notch %', 0, 75, 1, state.voidPct, function (v) { return Math.round(v) + '%'; }, markCustomAndUpdate(function (v) { state.voidPct = v; }));
        addSlider(tabBody, 'Time / Stress Aging (0 → MTTF)', 0, 100, 1, state.emAgePct, function (v) {
          var mm = Data.computeMetrics(state);
          var hrs = ((mm.mttfEffHrs || 10000) * (v / 100));
          var hTxt = hrs >= 1e6 ? (hrs / 1e6).toFixed(1) + 'Mh' : (hrs >= 1e3 ? (hrs / 1e3).toFixed(1) + 'kh' : Math.round(hrs) + 'h');
          return Math.round(v) + '% (' + hTxt + (v >= 100 ? ' ⚠' : '') + ')';
        }, markCustomAndUpdate(function (v) { state.emAgePct = v; }));
        addSlider(tabBody, 'Ambient Temp T', 25, 175, 5, state.tempC, function (v) { return Math.round(v) + ' °C'; }, markCustomAndUpdate(function (v) { state.tempC = v; }));
        addSlider(tabBody, 'Parallel W-Vias', 1, 8, 1, state.viaCount, function (v) { return v + ' vias'; }, markCustomAndUpdate(function (v) { state.viaCount = v; }));

        var grainRow = el('div', 'cd3d-fa-bar');
        grainRow.style.marginTop = '4px';
        grainRow.appendChild(el('small', null, 'GRAIN:'));
        ['poly', 'bamboo'].forEach(function (gm) {
          var gb = el('button', 'cd3d-pill' + (state.grainMode === gm ? ' is-active' : ''), gm === 'poly' ? 'Polycrystalline' : 'Bamboo (2.4×)');
          gb.type = 'button';
          gb.addEventListener('click', function () { state.grainMode = gm; state.presetLabel = 'Custom'; renderConsole(); });
          grainRow.appendChild(gb);
        });
        tabBody.appendChild(grainRow);

        var wfField = el('div', 'cd3d-field');
        wfField.appendChild(el('span', null, 'Waveform Mode (JEDEC JEP122)'));
        var wfSel = document.createElement('select');
        [
          ['dc', 'Constant DC'],
          ['pulsed', 'Unipolar Pulsed DC (Recovery)'],
          ['ac', 'Bipolar AC (Self-Healing)']
        ].forEach(function (wp) {
          var op = document.createElement('option');
          op.value = wp[0]; op.textContent = wp[1];
          if (state.waveformMode === wp[0]) op.selected = true;
          wfSel.appendChild(op);
        });
        wfSel.addEventListener('change', function () { state.waveformMode = wfSel.value; state.presetLabel = 'Custom'; renderConsole(); });
        wfField.appendChild(wfSel);
        tabBody.appendChild(wfField);
        if (state.waveformMode === 'pulsed') {
          addSlider(tabBody, 'Duty Cycle D', 5, 95, 5, state.dutyPct, function (v) { return Math.round(v) + '%'; }, markCustomAndUpdate(function (v) { state.dutyPct = v; }));
        }
        if (state.waveformMode !== 'dc') {
          addSlider(tabBody, 'Frequency f', 10, 100000, 100, state.freqHz, function (v) { return v >= 1000 ? (v / 1000).toFixed(1) + ' kHz' : Math.round(v) + ' Hz'; }, markCustomAndUpdate(function (v) { state.freqHz = v; }));
        }

        // Dedicated Blech-Effect & Void-Nucleation Sub-Model (Item #2)
        var blechCard = el('div', 'cd3d-prep-card');
        blechCard.style.marginTop = '8px';
        blechCard.appendChild(el('strong', null, '⚡ Blech-Effect & Void-Nucleation Sub-Model'));
        var curBlechCrit = state.blechCritOverride != null ? state.blechCritOverride : (m.metal.blechCrit || 3000);
        var fdB = (typeof Data.computeFullDieModel === 'function') ? Data.computeFullDieModel(state, m) : null;
        var bStatusEl = el('div', 'cd3d-note', '');
        function syncBlechStatus() {
          var mm = Data.computeMetrics(state);
          var fdm = (typeof Data.computeFullDieModel === 'function') ? Data.computeFullDieModel(state, mm) : null;
          var jl = mm.blech ? mm.blech.jLAcm : 0;
          var crit = state.blechCritOverride != null ? state.blechCritOverride : (mm.metal.blechCrit || 3000);
          var imm = (jl < crit) && !(fdm && fdm.anyReject) && (!fdm || fdm.allBlechImmortal);
          bStatusEl.textContent = (imm ? 'BLECH IMMORTAL — back-stress balances electron wind (J·L = ' : 'ACTIVE EM VOIDING — electron wind overcomes back-stress (J·L = ') +
            Math.round(jl) + ' vs. (J·L)c = ' + Math.round(crit) + ' A/cm' +
            (fdm && fdm.anyReject ? ' · REJECT stage detected!' : '') + ')';
          bStatusEl.style.color = imm ? 'var(--cd-pass)' : 'var(--cd-fail)';
          bStatusEl.style.fontWeight = '700';
        }
        addSlider(blechCard, 'Segment Length L (µm)', 2, 200, 1, state.lineLengthUm, function (v) { return Math.round(v) + ' µm'; }, markCustomAndUpdate(function (v) { state.lineLengthUm = v; syncBlechStatus(); }));
        addSlider(blechCard, 'Critical (J·L)c (A/cm)', 500, 10000, 100, curBlechCrit, function (v) { return Math.round(v) + ' A/cm'; }, markCustomAndUpdate(function (v) { state.blechCritOverride = v; syncBlechStatus(); }));
        addSlider(blechCard, 'Ambient T_amb (°C)', 25, 175, 5, state.tempC, function (v) { return Math.round(v) + ' °C'; }, markCustomAndUpdate(function (v) { state.tempC = v; syncBlechStatus(); }));
        syncBlechStatus();
        blechCard.appendChild(bStatusEl);
        tabBody.appendChild(blechCard);

        var metricsBox = el('div', 'cd3d-metrics');
        metricsBox.id = 'cd3dMetricsGrid';
        tabBody.appendChild(metricsBox);

        var verdictsBox = el('div', 'cd3d-prep-card');
        verdictsBox.id = 'cd3dVerdictsBox';
        tabBody.appendChild(verdictsBox);

        if (state.pinnedScenarioA) {
          var cmpCard = el('div', 'cd3d-prep-card');
          var pa = state.pinnedScenarioA;
          cmpCard.appendChild(el('strong', null, 'Scenario Compare: A (' + pa.label + ') vs. B (' + state.presetLabel + ')'));
          cmpCard.appendChild(el('div', 'cd3d-note', 'J_peak: ' + pa.jPeakMA.toFixed(2) + ' → ' + m.jPeakMA.toFixed(2) + ' MA/cm²  |  ΔT: +' + pa.deltaT.toFixed(1) + ' → +' + m.deltaT.toFixed(1) + ' °C  |  MTTF: ' + Math.round(pa.mttfEffHrs).toLocaleString() + ' → ' + Math.round(m.mttfEffHrs).toLocaleString() + ' hr'));
          tabBody.appendChild(cmpCard);
        }

        var stressCanvas = document.createElement('canvas');
        stressCanvas.id = 'cd3dStressCanvas';
        stressCanvas.className = 'cd3d-mini-canvas';
        stressCanvas.width = 360; stressCanvas.height = 104;
        tabBody.appendChild(stressCanvas);

        var pathBox = el('div', 'cd3d-bar-wrap');
        pathBox.id = 'cd3dPathBars';
        tabBody.appendChild(pathBox);
        var barsBox = el('div', 'cd3d-bar-wrap');
        barsBox.id = 'cd3dLayerBars';
        tabBody.appendChild(barsBox);
        updateLiveOnly();
      } else if (state.tab === 'stats') {
        // 1,000-Sample Wafer-Lot Process Corner Sweeper (Item #7)
        var cornerCard = el('div', 'cd3d-prep-card');
        cornerCard.appendChild(el('strong', null, '📊 Wafer-Lot Process Corner Sweeper (1,000 Samples)'));
        cornerCard.appendChild(el('p', 'cd3d-note', 'Sweeps oxide step angle (θ), minimum step coverage, metal thickness, and Via 2 resistance across Fast / Typical / Slow corners.'));
        var cRow = el('div', 'cd3d-fa-bar');
        cRow.appendChild(el('small', null, 'CORNER:'));
        [
          { id: 'fast', lbl: 'Fast' },
          { id: 'typical', lbl: 'Typical' },
          { id: 'slow', lbl: 'Slow' }
        ].forEach(function (cn) {
          var cb = el('button', 'cd3d-pill' + (state.mcCorner === cn.id ? ' is-active' : ''), cn.lbl);
          cb.type = 'button';
          cb.addEventListener('click', function () { state.mcCorner = cn.id; renderConsole(); });
          cRow.appendChild(cb);
        });
        cornerCard.appendChild(cRow);
        addSlider(cornerCard, 'Step Angle σ (θ)', 1, 10, 0.5, state.mcAngleSigmaDeg, function (v) { return '±' + v.toFixed(1) + '°'; }, function (v) { state.mcAngleSigmaDeg = v; });
        addSlider(cornerCard, 'Metal Thick σ', 1, 15, 0.5, state.mcThickSigmaPct, function (v) { return '±' + v.toFixed(1) + '%'; }, function (v) { state.mcThickSigmaPct = v; });
        addSlider(cornerCard, 'Via 2 R σ', 2, 30, 1, state.mcViaRSigmaPct, function (v) { return '±' + Math.round(v) + '%'; }, function (v) { state.mcViaRSigmaPct = v; });

        var runCornerBtn = el('button', 'cd3d-btn is-active', '🎲 Run 1,000-Sample Corner Sweep');
        runCornerBtn.type = 'button';
        runCornerBtn.style.marginTop = '5px';
        runCornerBtn.addEventListener('click', function () {
          var N = 1000;
          var seed = (state.mcSeed = (state.mcSeed + 3571) % 999999);
          function rng() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
          function gauss() { return Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng()); }
          var shift = state.mcCorner === 'fast' ? 1.0 : (state.mcCorner === 'slow' ? -1.0 : 0.0);
          var jArr = new Float64Array(N);
          var mArr = new Float64Array(N);
          var nPass = 0, nMarg = 0, nRej = 0;
          var worst = { jMA: -1, stepCovPct: state.stepCovPct, stepAngleDeg: state.stepAngleDeg, thickUm: state.thickUm, voidPct: state.voidPct };
          var metal = Data.getMetalById(state.metalId);
          var limitMA = metal.jMaxMA || 0.5;
          var a0 = state.a0Override != null ? state.a0Override : (metal.a0Black || 2.0e-3);
          var nExp = state.nOverride != null ? state.nOverride : metal.nExp;
          var eaEv = state.eaOverrideEv != null ? state.eaOverrideEv : metal.eaEv;
          var tK = state.tempC + 273.15;
          var wUm = Math.max(0.2, state.widthUm * (state.metalWidthScale || 1));
          for (var i = 0; i < N; i += 1) {
            var ang = Math.max(40, Math.min(88, state.stepAngleDeg - shift * 3 + gauss() * state.mcAngleSigmaDeg));
            var cov = Math.max(8, Math.min(100, state.stepCovPct + shift * 8 + gauss() * state.covSigmaPct));
            var thk = Math.max(0.15, state.thickUm * (1 + shift * 0.06 + gauss() * (state.mcThickSigmaPct / 100)));
            var viaMult = Math.max(0.5, Math.exp(gauss() * (state.mcViaRSigmaPct / 100) - shift * 0.08));
            var effArea = wUm * thk * (cov / 100);
            var jVal = ((state.currentMa * 1e-3) / (effArea * 1e-8) / 1e6) * (0.85 + 0.15 * viaMult);
            var mttfVal = Math.max(10, Math.min(1e9, a0 * Math.pow(Math.max(1e-4, jVal), -nExp) * Math.exp(eaEv / (8.617333e-5 * tK))));
            jArr[i] = jVal;
            mArr[i] = mttfVal;
            var r = jVal / Math.max(0.05, limitMA);
            if (r > 1.55) nRej += 1; else if (r > 1.0) nMarg += 1; else nPass += 1;
            if (jVal > worst.jMA) worst = { jMA: jVal, stepCovPct: Math.round(cov), stepAngleDeg: Math.round(ang), thickUm: Number(thk.toFixed(2)), mttfHrs: mttfVal };
          }
          state.mcCornerResult = { N: N, corner: state.mcCorner, jArr: jArr, mArr: mArr, nPass: nPass, nMarg: nMarg, nRej: nRej };
          state.mcWorstCorner = worst;
          renderConsole();
        });
        cornerCard.appendChild(runCornerBtn);

        if (state.mcCornerResult) {
          var cr = state.mcCornerResult;
          var pctPass = (cr.nPass / cr.N * 100).toFixed(1);
          var pctMarg = (cr.nMarg / cr.N * 100).toFixed(1);
          var pctRej = (cr.nRej / cr.N * 100).toFixed(1);
          var yldRow = el('div', 'cd3d-metrics');
          yldRow.style.marginTop = '6px';
          yldRow.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))';
          [['PASS', pctPass + '%', '#34d399'], ['MARGINAL', pctMarg + '%', '#fbbf24'], ['REJECT', pctRej + '%', '#fb7185']].forEach(function (kv) {
            var b = el('div', 'cd3d-metric');
            b.appendChild(el('small', null, kv[0]));
            var s = el('strong', null, kv[1]); s.style.color = kv[2];
            b.appendChild(s); yldRow.appendChild(b);
          });
          cornerCard.appendChild(yldRow);

          var histCan = document.createElement('canvas');
          histCan.className = 'cd3d-mini-canvas';
          histCan.width = 360; histCan.height = 140;
          histCan.style.marginTop = '6px';
          cornerCard.appendChild(histCan);
          var hg = histCan.getContext('2d');
          if (hg) {
            hg.fillStyle = '#060c18'; hg.fillRect(0, 0, 360, 140);
            function drawHist(arr, x0, title, col, isLog) {
              var bins = 14;
              var vals = Array.prototype.map.call(arr, function (v) { return isLog ? Math.log10(Math.max(10, v)) : v; });
              var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
              if (mx <= mn) mx = mn + 1;
              var cnt = new Array(bins).fill(0);
              vals.forEach(function (v) { var bi = Math.min(bins - 1, Math.floor((v - mn) / (mx - mn) * bins)); cnt[bi] += 1; });
              var cMax = Math.max(1, Math.max.apply(null, cnt));
              var bw = 152 / bins;
              hg.fillStyle = col;
              cnt.forEach(function (c, idx) {
                var bh = (c / cMax) * 86;
                hg.fillRect(x0 + idx * bw, 114 - bh, Math.max(2, bw - 2), bh);
              });
              hg.fillStyle = '#bae6fd'; hg.font = 'bold 9.5px ui-monospace, monospace';
              hg.fillText(title, x0, 16);
              hg.fillStyle = '#94a3b8'; hg.font = '8.5px ui-monospace, monospace';
              hg.fillText(isLog ? ('10^' + mn.toFixed(1) + 'h') : mn.toFixed(2), x0, 130);
              hg.fillText(isLog ? ('10^' + mx.toFixed(1) + 'h') : mx.toFixed(2), x0 + 106, 130);
            }
            drawHist(cr.jArr, 14, 'J Histogram (MA/cm²)', '#38bdf8', false);
            drawHist(cr.mArr, 194, 'log₁₀ MTTF (hours)', '#fbbf24', true);
          }

          if (state.mcWorstCorner) {
            var wc = state.mcWorstCorner;
            var wcBtn = el('button', 'cd3d-btn', '⚠ Highlight Worst-Case Corner in 3D (J=' + wc.jMA.toFixed(2) + ')');
            wcBtn.type = 'button';
            wcBtn.style.marginTop = '6px';
            wcBtn.addEventListener('click', function () {
              state.stepCovPct = wc.stepCovPct;
              state.stepAngleDeg = wc.stepAngleDeg;
              state.thickUm = wc.thickUm;
              state.viewMode = 'fulldie';
              state.faMode = 'obirch';
              Object.keys(faBtns).forEach(function (k) { faBtns[k].classList.toggle('is-active', k === 'obirch'); });
              syncViewBtns();
              setCamPreset('iso');
              updateLiveOnly();
            });
            cornerCard.appendChild(wcBtn);
          }
        }
        tabBody.appendChild(cornerCard);

        var stCard = el('div', 'cd3d-prep-card');
        stCard.appendChild(el('strong', null, 'Monte Carlo Reliability (' + state.mcMode + ')'));
        stCard.appendChild(el('p', 'cd3d-note', 'Reruns real physics (KCL + Korhonen + Black Eq) per sample with fitted Weibull (OLS), Log-Normal (MLE), and 95% confidence bounds.'));
        addSlider(stCard, 'Step Cov σ', 1, 20, 0.5, state.covSigmaPct, function (v) { return '±' + v.toFixed(1) + '%'; }, function (v) { state.covSigmaPct = v; });
        addSlider(stCard, 'Temp σ', 1, 25, 1, state.tempSigmaC, function (v) { return '±' + Math.round(v) + ' °C'; }, function (v) { state.tempSigmaC = v; });
        addSlider(stCard, 'Void σ', 0, 15, 0.5, state.voidSigmaPct, function (v) { return '±' + v.toFixed(1) + '%'; }, function (v) { state.voidSigmaPct = v; });
        addSlider(stCard, 'Width σ', 0, 15, 0.5, state.widthSigmaPct, function (v) { return '±' + v.toFixed(1) + '%'; }, function (v) { state.widthSigmaPct = v; });

        var runMcBtn = el('button', 'cd3d-btn is-active', '🎲 Run 400 Physics Samples');
        runMcBtn.type = 'button';
        runMcBtn.addEventListener('click', function () {
          state.mcSeed = (state.mcSeed + 7919) % 999999;
          state.mcMode = 'running...';
          var payload = {
            baseParams: {
              metalId: state.metalId, currentMa: state.currentMa, widthUm: state.widthUm,
              thickUm: state.thickUm, lineLengthUm: state.lineLengthUm, stepCovPct: state.stepCovPct,
              voidPct: state.voidPct, tempC: state.tempC, viaCount: state.viaCount,
              grainMode: state.grainMode, waveformMode: state.waveformMode, dutyPct: state.dutyPct,
              freqHz: state.freqHz, eaOverrideEv: state.eaOverrideEv, nOverride: state.nOverride, a0Override: state.a0Override
            },
            mcParams: {
              samples: 400, seed: state.mcSeed, stepCovPct: state.stepCovPct,
              covSigmaPct: state.covSigmaPct, voidPct: state.voidPct, voidSigmaPct: state.voidSigmaPct,
              tempC: state.tempC, tempSigmaC: state.tempSigmaC, widthUm: state.widthUm, widthSigmaPct: state.widthSigmaPct
            }
          };
          if (WorkerRef) {
            WorkerRef.runTask('mc', payload).then(function (out) {
              state.mcResult = out.result; state.mcMode = out.mode; renderConsole();
            }).catch(function () { state.mcMode = 'error'; renderConsole(); });
          } else if (Solver) {
            state.mcResult = Solver.runMonteCarlo(payload.mcParams, function (ov) { return Data.computeMetrics(Object.assign({}, payload.baseParams, ov)); });
            state.mcMode = 'main-thread'; renderConsole();
          }
        });
        stCard.appendChild(runMcBtn);
        tabBody.appendChild(stCard);

        if (!state.mcResult && Solver) {
          state.mcResult = Solver.runMonteCarlo({
            samples: 200, seed: state.mcSeed, stepCovPct: state.stepCovPct,
            covSigmaPct: state.covSigmaPct, voidPct: state.voidPct, voidSigmaPct: state.voidSigmaPct,
            tempC: state.tempC, tempSigmaC: state.tempSigmaC, widthUm: state.widthUm, widthSigmaPct: state.widthSigmaPct
          }, function (ov) {
            return Data.computeMetrics(Object.assign({
              metalId: state.metalId, currentMa: state.currentMa, widthUm: state.widthUm,
              thickUm: state.thickUm, lineLengthUm: state.lineLengthUm, stepCovPct: state.stepCovPct,
              voidPct: state.voidPct, tempC: state.tempC, viaCount: state.viaCount,
              grainMode: state.grainMode, waveformMode: state.waveformMode, dutyPct: state.dutyPct, freqHz: state.freqHz
            }, ov));
          });
          state.mcMode = 'initial';
        }
        var mc = state.mcResult;
        if (mc) {
          var sGrid = el('div', 'cd3d-metrics');
          [
            ['t₅₀ [95% CI]', Math.round(mc.t50Hrs).toLocaleString() + ' hr (' + Math.round(mc.t50CiLoHrs / 1000) + 'k–' + Math.round(mc.t50CiHiHrs / 1000) + 'k)'],
            ['t₀.₁ (1000 ppm)', Math.round(mc.t01Hrs).toLocaleString() + ' hr'],
            ['Weibull β / R²', mc.weibullBeta.toFixed(2) + ' / ' + mc.r2Weibull.toFixed(3)],
            ['LogNorm μ / σ', mc.lnMu.toFixed(2) + ' / ' + mc.lnSigma.toFixed(2)]
          ].forEach(function (kv) {
            var b = el('div', 'cd3d-metric');
            b.appendChild(el('small', null, kv[0]));
            b.appendChild(el('strong', null, kv[1]));
            sGrid.appendChild(b);
          });
          tabBody.appendChild(sGrid);

          var cdfCan = document.createElement('canvas');
          cdfCan.className = 'cd3d-mini-canvas';
          cdfCan.width = 360; cdfCan.height = 165;
          tabBody.appendChild(cdfCan);
          var cg = cdfCan.getContext('2d');
          if (cg) {
            var CW = cdfCan.width, CH = cdfCan.height;
            cg.fillStyle = '#060c18'; cg.fillRect(0, 0, CW, CH);
            var padL = 34, padR = 14, padT = 22, padB = 24;
            var pw = CW - padL - padR, ph = CH - padT - padB;
            cg.strokeStyle = 'rgba(148,163,184,0.28)';
            cg.strokeRect(padL, padT, pw, ph);
            cg.fillStyle = '#bae6fd'; cg.font = 'bold 9.5px ui-monospace, monospace';
            cg.fillText('CDF: Emp + 95% CI (Cyan) · Weibull (Amber) · LN (Green)', padL - 22, 13);
            // 95% CI shaded band
            cg.fillStyle = 'rgba(56,189,248,0.16)'; cg.beginPath();
            mc.curve.forEach(function (pt, idx) {
              var x = padL + (idx / (mc.curve.length - 1)) * pw;
              var y = padT + (1 - pt.ciHi) * ph;
              if (idx === 0) cg.moveTo(x, y); else cg.lineTo(x, y);
            });
            for (var ci = mc.curve.length - 1; ci >= 0; ci -= 1) {
              var x2 = padL + (ci / (mc.curve.length - 1)) * pw;
              var y2 = padT + (1 - mc.curve[ci].ciLo) * ph;
              cg.lineTo(x2, y2);
            }
            cg.closePath(); cg.fill();
            // Empirical CDF
            cg.strokeStyle = '#38bdf8'; cg.lineWidth = 1.8; cg.beginPath();
            mc.curve.forEach(function (pt, idx) {
              var x = padL + (idx / (mc.curve.length - 1)) * pw;
              var y = padT + (1 - pt.empCdf) * ph;
              if (idx === 0) cg.moveTo(x, y); else cg.lineTo(x, y);
            });
            cg.stroke();
            // Weibull fit
            cg.strokeStyle = '#fbbf24'; cg.lineWidth = 1.4; cg.setLineDash([4, 3]); cg.beginPath();
            mc.curve.forEach(function (pt, idx) {
              var x = padL + (idx / (mc.curve.length - 1)) * pw;
              var y = padT + (1 - pt.weibullCdf) * ph;
              if (idx === 0) cg.moveTo(x, y); else cg.lineTo(x, y);
            });
            cg.stroke();
            // Log-Normal fit
            cg.strokeStyle = '#34d399'; cg.lineWidth = 1.4; cg.setLineDash([2, 2]); cg.beginPath();
            mc.curve.forEach(function (pt, idx) {
              var x = padL + (idx / (mc.curve.length - 1)) * pw;
              var y = padT + (1 - pt.logNormalCdf) * ph;
              if (idx === 0) cg.moveTo(x, y); else cg.lineTo(x, y);
            });
            cg.stroke(); cg.setLineDash([]);
            cg.fillStyle = '#94a3b8'; cg.font = '9px ui-monospace, monospace';
            cg.fillText('100%', 2, padT + 6); cg.fillText('0%', 12, padT + ph);
            cg.fillText(Math.round(mc.curve[0].tHrs) + ' hr', padL, CH - 6);
            cg.fillText(Math.round(mc.curve[mc.curve.length - 1].tHrs).toLocaleString() + ' hr', CW - 86, CH - 6);
          }
        }

        // Inverse Design Solver + Sensitivity & SOA Plots
        var invCard = el('div', 'cd3d-prep-card');
        invCard.appendChild(el('strong', null, 'Inverse Design Solver (Target Life)'));
        addSlider(invCard, 'Target Life', 10000, 175200, 8760, state.targetLifeHrs, function (v) { return (v / 8760).toFixed(1) + ' yr'; }, function (v) { state.targetLifeHrs = v; });
        var runInvBtn = el('button', 'cd3d-btn is-active', 'Solve I_max / w_min / Vias');
        runInvBtn.type = 'button';
        runInvBtn.addEventListener('click', function () {
          if (!Solver) return;
          var bp = {
            metalId: state.metalId, currentMa: state.currentMa, widthUm: state.widthUm,
            thickUm: state.thickUm, lineLengthUm: state.lineLengthUm, stepCovPct: state.stepCovPct,
            voidPct: state.voidPct, tempC: state.tempC, viaCount: state.viaCount,
            grainMode: state.grainMode, waveformMode: state.waveformMode, dutyPct: state.dutyPct, freqHz: state.freqHz
          };
          state.invResult = Solver.solveInverseDesign(bp, state.targetLifeHrs, function (ov) { return Data.computeMetrics(ov); });
          renderConsole();
        });
        invCard.appendChild(runInvBtn);
        if (state.invResult) {
          var ir = state.invResult;
          invCard.appendChild(el('div', 'cd3d-note', 'I_max = ' + ir.iMaxMa.toFixed(1) + ' mA  ·  w_min = ' + ir.wMinUm.toFixed(2) + ' µm  ·  Min Vias = ' + ir.viaMin));
          var soaCan = document.createElement('canvas');
          soaCan.className = 'cd3d-mini-canvas'; soaCan.width = 340; soaCan.height = 110;
          invCard.appendChild(soaCan);
          var sg2 = soaCan.getContext('2d');
          if (sg2 && ir.soa.length) {
            sg2.fillStyle = '#060c18'; sg2.fillRect(0, 0, 340, 110);
            var maxI = Math.max(10, Math.max.apply(null, ir.soa.map(function (q) { return q.iMaxMa; })));
            sg2.strokeStyle = '#34d399'; sg2.lineWidth = 2; sg2.beginPath();
            ir.soa.forEach(function (q, idx) {
              var x = 28 + (idx / (ir.soa.length - 1)) * 296;
              var y = 88 - (q.iMaxMa / maxI) * 62;
              if (idx === 0) sg2.moveTo(x, y); else sg2.lineTo(x, y);
            });
            sg2.stroke();
            var opX = 28 + Math.max(0, Math.min(1, (state.tempC - 25) / 150)) * 296;
            var opY = Math.max(18, Math.min(88, 88 - (state.currentMa / maxI) * 62));
            sg2.fillStyle = state.currentMa <= ir.iMaxMa ? '#34d399' : '#fb7185';
            sg2.beginPath(); sg2.arc(opX, opY, 4.5, 0, Math.PI * 2); sg2.fill();
            sg2.fillStyle = '#bae6fd'; sg2.font = 'bold 9.5px ui-monospace, monospace';
            sg2.fillText('SOA: I_max (mA) vs. T_amb (25–175°C)', 10, 13);
            sg2.fillStyle = '#94a3b8'; sg2.fillText('25°C', 24, 102); sg2.fillText('175°C', 298, 102);
          }
        }
        tabBody.appendChild(invCard);

        // Test-Data Black's Equation Calibration (OLS)
        var calCard = el('div', 'cd3d-prep-card');
        calCard.appendChild(el('strong', null, 'Test-Data Calibration (Black Eq OLS)'));
        calCard.appendChild(el('p', 'cd3d-note', 'Format: tempC, jMA, mttfHrs (one per line)'));
        var calArea = document.createElement('textarea');
        calArea.rows = 3; calArea.style.width = '100%'; calArea.style.marginTop = '4px';
        calArea.style.fontSize = '10.5px'; calArea.style.fontFamily = 'ui-monospace, monospace';
        calArea.value = state.calText;
        calArea.addEventListener('input', function () { state.calText = calArea.value; });
        calCard.appendChild(calArea);
        var calFitBtn = el('button', 'cd3d-btn', 'Fit & Apply Black Constants');
        calFitBtn.type = 'button'; calFitBtn.style.marginTop = '5px';
        calFitBtn.addEventListener('click', function () {
          if (!Solver) return;
          var pts = state.calText.split('\n').map(function (ln) {
            var p = ln.split(',').map(function (s) { return Number(s.trim()); });
            return { tempC: p[0], jMA: p[1], mttfHrs: p[2] };
          });
          var fit = Solver.calibrateBlack(pts);
          if (fit.ok) {
            state.a0Override = fit.a0Black; state.nOverride = fit.nExp; state.eaOverrideEv = fit.eaEv;
            state.calStatus = 'Applied: n=' + fit.nExp.toFixed(2) + ', Ea=' + fit.eaEv.toFixed(3) + ' eV, R²=' + fit.rSquared.toFixed(3);
          } else {
            state.calStatus = fit.error;
          }
          renderConsole();
        });
        calCard.appendChild(calFitBtn);
        if (state.calStatus) calCard.appendChild(el('p', 'cd3d-note', state.calStatus));
        tabBody.appendChild(calCard);
      } else if (state.tab === 'stack') {
        // Custom Die Stack-Up & Alloy Material Library (Item #10)
        var libCard = el('div', 'cd3d-prep-card');
        libCard.appendChild(el('strong', null, '🧱 Alloy Material Library & Custom Stack-Up'));
        libCard.appendChild(el('p', 'cd3d-note', 'Switch metallization schemes to update sheet resistance, TCR (α), activation energy (Ea), current exponent (n), and EM limits across the entire simulation.'));
        var matField = el('div', 'cd3d-field');
        matField.style.marginTop = '4px';
        matField.appendChild(el('span', null, 'Metallization Preset'));
        var matSel = document.createElement('select');
        [
          ['al_si', 'Al-1%Si (Subtractive Conformal)'],
          ['al_cu', 'Al-0.5%Cu (Grain Control)'],
          ['cu_dam', 'Dual-Damascene Cu (TaN Barrier)']
        ].forEach(function (pair) {
          var op = document.createElement('option');
          op.value = pair[0]; op.textContent = pair[1];
          if (state.metalId === pair[0]) op.selected = true;
          matSel.appendChild(op);
        });
        matSel.addEventListener('change', function () {
          state.metalId = matSel.value;
          state.tcrOverride = null;
          state.eaOverrideEv = null;
          state.nOverride = null;
          state.a0Override = null;
          state.blechCritOverride = null;
          state.presetLabel = 'Custom';
          renderConsole();
        });
        matField.appendChild(matSel);
        libCard.appendChild(matField);

        var curMet = Data.getMetalById(state.metalId);
        var rsOhmSq = (curMet.rhoOhmCm / Math.max(1e-5, state.thickUm * 1e-4));
        var propRow = el('div', 'cd3d-metrics');
        propRow.style.marginTop = '6px';
        propRow.style.gridTemplateColumns = 'repeat(4, minmax(0, 1fr))';
        [
          ['R_sheet', rsOhmSq.toFixed(3) + ' Ω/□'],
          ['TCR (α)', (curMet.tcr * 1000).toFixed(2) + '‰/K'],
          ['E_a / n', curMet.eaEv + 'eV / ' + curMet.nExp],
          ['J_max', curMet.jMaxMA + ' MA/cm²']
        ].forEach(function (kv) {
          var b = el('div', 'cd3d-metric');
          b.appendChild(el('small', null, kv[0]));
          b.appendChild(el('strong', null, kv[1]));
          propRow.appendChild(b);
        });
        libCard.appendChild(propRow);

        addSlider(libCard, 'ILD0 Thickness (µm)', 0.2, 2.0, 0.05, state.ild0Um, function (v) { return v.toFixed(2) + ' µm'; }, function (v) { state.ild0Um = v; updateLiveOnly(); });
        addSlider(libCard, 'ILD1 Thickness (µm)', 0.3, 2.2, 0.05, state.ild1Um, function (v) { return v.toFixed(2) + ' µm'; }, function (v) { state.ild1Um = v; updateLiveOnly(); });
        addSlider(libCard, 'ILD2 Thickness (µm)', 0.3, 2.5, 0.05, state.ild2Um, function (v) { return v.toFixed(2) + ' µm'; }, function (v) { state.ild2Um = v; updateLiveOnly(); });
        addSlider(libCard, 'Metal Line Width Scale', 0.5, 2.0, 0.05, state.metalWidthScale, function (v) { return v.toFixed(2) + '×'; }, function (v) { state.metalWidthScale = v; updateLiveOnly(); });
        addSlider(libCard, 'Via 2 Plug Count', 1, 12, 1, state.via2Count, function (v) { return Math.round(v) + ' plugs'; }, function (v) { state.via2Count = Math.round(v); state.viaCount = Math.round(v); updateLiveOnly(); });
        tabBody.appendChild(libCard);

        tabBody.appendChild(el('p', 'cd3d-note', 'Toggle any layer (including Bond Wire & Package) to inspect internal vias, barrier liners, CMOS wells, and dielectric steps.'));
        var extraLayers = [{ id: 'bondwire', name: '1 mil Au Bond Wire & Ball', thicknessUm: 25.4, material: '99.99% Au Wire / Al Pad', process: 'Thermosonic ball/wedge bond', dpaNote: 'Current enters M3 pad here and fans out vertically through W vias.' }];
        extraLayers.concat(Data.STACK_LAYERS.slice().reverse()).forEach(function (ly) {
          var card = el('div', 'cd3d-layer-card');
          var hd = el('div', 'cd3d-layer-head');
          var lbl = document.createElement('label');
          lbl.style.display = 'flex'; lbl.style.alignItems = 'center'; lbl.style.gap = '6px'; lbl.style.cursor = 'pointer';
          var chk = document.createElement('input');
          chk.type = 'checkbox'; chk.checked = state.visibleLayers[ly.id] !== false;
          chk.addEventListener('change', function () { state.visibleLayers[ly.id] = chk.checked; syncLayerPills(); });
          lbl.appendChild(chk);
          lbl.appendChild(el('span', null, ly.name));
          hd.appendChild(lbl);
          hd.appendChild(el('span', 'cd3d-chip', ly.thicknessUm + ' µm'));
          card.appendChild(hd);
          card.appendChild(el('div', 'cd3d-layer-meta', ly.material + ' — ' + ly.process));
          card.appendChild(el('p', 'cd3d-note', 'DPA: ' + ly.dpaNote));
          tabBody.appendChild(card);
        });
      } else {
        // Live MIL-STD-883 TM 2018 Step Coverage & Pass/Fail Calculator
        var calcCard = el('div', 'cd3d-prep-card');
        calcCard.appendChild(el('strong', null, '📐 Live TM 2018 Step Coverage Calculator'));
        var curTStep = Math.max(0.05, Number((state.thickUm * (state.stepCovPct / 100)).toFixed(2)));
        var calcVerdictEl = el('div', 'cd3d-note', '');
        function syncCalcVerdict() {
          var v = state.stepCovPct >= 50 ? 'PASS' : (state.stepCovPct >= 30 ? 'MARGINAL' : 'REJECT');
          calcVerdictEl.textContent = 'Step Cov = ' + Math.round(state.stepCovPct) + '% (' + (state.thickUm * state.stepCovPct / 100).toFixed(2) + ' / ' + state.thickUm.toFixed(2) + ' µm) → TM 2018: ' + v;
          calcVerdictEl.style.color = v === 'PASS' ? 'var(--cd-pass)' : (v === 'MARGINAL' ? 'var(--cd-warn)' : 'var(--cd-fail)');
          calcVerdictEl.style.fontWeight = '700';
        }
        addSlider(calcCard, 'Oxide Step Angle α', 40, 88, 1, state.stepAngleDeg, function (v) { return Math.round(v) + '°'; }, function (v) {
          state.stepAngleDeg = v; state.showCalipers = true; calBtn.classList.add('is-active'); syncCalcVerdict(); updateLiveOnly();
        });
        addSlider(calcCard, 'Flat-Top Thickness t_nom', 0.3, 2.2, 0.05, state.thickUm, function (v) { return v.toFixed(2) + ' µm'; }, function (v) {
          state.thickUm = v; state.showCalipers = true; calBtn.classList.add('is-active'); syncCalcVerdict(); updateLiveOnly();
        });
        addSlider(calcCard, 'Sidewall Thickness t_step', 0.05, 2.2, 0.02, curTStep, function (v) { return v.toFixed(2) + ' µm'; }, function (v) {
          state.stepCovPct = Math.max(5, Math.min(100, Math.round((v / Math.max(0.1, state.thickUm)) * 100)));
          state.showCalipers = true; calBtn.classList.add('is-active'); syncCalcVerdict(); updateLiveOnly();
        });
        syncCalcVerdict();
        calcCard.appendChild(calcVerdictEl);
        tabBody.appendChild(calcCard);

        // Interactive MIL-STD-883 TM 2018 Blind Field-Failure Forensic Lab (Item #10)
        if (Data.FORENSIC_CASES && Data.FORENSIC_CASES.length) {
          var fCard = el('div', 'cd3d-prep-card');
          fCard.appendChild(el('strong', null, '🕵️ Blind TM 2018 Forensic Lab'));
          var fBtns = el('div', 'cd3d-tut-nav');
          var loadBlindBtn = el('button', 'cd3d-btn is-active', 'Load Blind Die');
          loadBlindBtn.type = 'button';
          loadBlindBtn.addEventListener('click', function () {
            state.blindCaseIdx = (state.blindCaseIdx + 1) % Data.FORENSIC_CASES.length;
            var fc = Data.FORENSIC_CASES[state.blindCaseIdx];
            state.metalId = fc.metalId;
            state.thickUm = fc.thickUm;
            state.stepCovPct = fc.stepCovPct;
            state.stepAngleDeg = fc.stepAngleDeg;
            state.voidPct = fc.voidPct;
            state.emAgePct = fc.emAgePct;
            state.currentMa = fc.currentMa;
            state.faultType = fc.faultType;
            state.viewMode = 'cross';
            state.faMode = 'se';
            state.showCalipers = true;
            state.forensicResult = null;
            Object.keys(faBtns).forEach(function (k) { faBtns[k].classList.toggle('is-active', k === 'se'); });
            calBtn.classList.add('is-active');
            syncViewBtns();
            setCamPreset('cross');
            renderConsole();
          });
          var expJsonBtn = el('button', 'cd3d-btn', 'Export JSON Report');
          expJsonBtn.type = 'button';
          expJsonBtn.addEventListener('click', function () {
            var report = {
              standard: 'MIL-STD-883 TM 2018 / JEDEC JEP122',
              timestamp: new Date().toISOString(),
              activeMetal: m.metal.name,
              stepCoveragePct: state.stepCovPct,
              peakJ_MAcm2: Number(m.jPeakMA.toFixed(3)),
              deltaT_C: Number(m.deltaT.toFixed(2)),
              blechImmortal: Boolean(m.blech && m.blech.immortal),
              linerShunted: Boolean(m.linerShunted),
              thermalRunaway: Boolean(m.thermalRunaway),
              overallVerdict: m.overallStatus,
              forensicGrade: state.forensicResult || 'not_attempted'
            };
            var blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url; a.download = 'dpa-tm2018-compliance-report.json'; a.click();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          });
          fBtns.appendChild(loadBlindBtn);
          fBtns.appendChild(expJsonBtn);
          fCard.appendChild(fBtns);

          if (state.blindCaseIdx >= 0) {
            var curFc = Data.FORENSIC_CASES[state.blindCaseIdx];
            fCard.appendChild(el('p', 'cd3d-note', 'Active Sample: ' + curFc.lot + ' — Drag the calipers on the SE SEM cross-section above, then classify root cause & verdict:'));
            var fSelRow = el('div', 'cd3d-forensic-grid');
            var cSel = document.createElement('select');
            ['Step Shadowing', 'EM Void', 'EOS', 'Keyhole Void'].forEach(function (nm) {
              var op = document.createElement('option'); op.value = nm; op.textContent = nm;
              if (state.forensicCause === nm) op.selected = true;
              cSel.appendChild(op);
            });
            cSel.addEventListener('change', function () { state.forensicCause = cSel.value; });
            var vSel = document.createElement('select');
            ['PASS', 'MARGINAL', 'REJECT'].forEach(function (nm) {
              var op = document.createElement('option'); op.value = nm; op.textContent = nm;
              if (state.forensicVerdict === nm) op.selected = true;
              vSel.appendChild(op);
            });
            vSel.addEventListener('change', function () { state.forensicVerdict = vSel.value; });
            fSelRow.appendChild(cSel);
            fSelRow.appendChild(vSel);
            fCard.appendChild(fSelRow);
            var gradeBtn = el('button', 'cd3d-btn is-active', 'Submit Diagnosis');
            gradeBtn.type = 'button';
            gradeBtn.addEventListener('click', function () {
              var ok = (state.forensicCause === curFc.cause && state.forensicVerdict === curFc.verdict);
              state.forensicResult = (ok ? '✓ PASS — ' : '✕ RETRY — ') + 'Truth: ' + curFc.cause + ' / ' + curFc.verdict + '. ' + curFc.hint;
              renderConsole();
            });
            fCard.appendChild(gradeBtn);
            if (state.forensicResult) fCard.appendChild(el('p', 'cd3d-note', state.forensicResult));
          }
          tabBody.appendChild(fCard);
        }

        // Interactive DPA Sample-Prep Walkthrough (Item #9)
        if (Data.DPA_STAGE_MODES && Data.DPA_STAGE_MODES.length) {
          var dCard = el('div', 'cd3d-prep-card');
          dCard.appendChild(el('strong', null, 'Interactive DPA Sample-Prep Mode'));
          var stGrid = el('div', 'cd3d-stage-strip');
          stGrid.style.marginTop = '6px';
          var activeDesc = '';
          Data.DPA_STAGE_MODES.forEach(function (ds) {
            if (state.dpaStage === ds.id) activeDesc = ds.desc;
            var sb = el('button', 'cd3d-btn' + (state.dpaStage === ds.id ? ' is-active' : ''), ds.label);
            sb.type = 'button';
            sb.addEventListener('click', function () {
              state.dpaStage = ds.id;
              state.cutPct = ds.cutPct;
              cutSlider.value = String(ds.cutPct);
              state.visibleLayers.passivation = ds.showPass;
              if (ds.id === 'polish' || ds.id === 'stain' || ds.id === 'fib') {
                state.viewMode = 'cross';
                syncViewBtns();
                setCamPreset('cross');
              } else {
                state.viewMode = 'macro';
                syncViewBtns();
                setCamPreset('iso');
              }
              syncLayerPills();
              renderConsole();
            });
            stGrid.appendChild(sb);
          });
          dCard.appendChild(stGrid);
          if (activeDesc) dCard.appendChild(el('p', 'cd3d-note', activeDesc));
          addSlider(dCard, 'Polish Bevel Angle θ', 0, 35, 1, state.polishBevelDeg, function (v) { return Math.round(v) + '°'; }, function (v) { state.polishBevelDeg = v; updateLiveOnly(); });
          tabBody.appendChild(dCard);
        }

        tabBody.appendChild(el('p', 'cd3d-note', 'Standard DPA cross-sectioning workflow per MIL-STD-883 TM 2018:'));
        Data.DPA_PREP_STEPS.forEach(function (ps) {
          var card = el('div', 'cd3d-prep-card');
          card.appendChild(el('strong', null, ps.step));
          card.appendChild(el('p', 'cd3d-note', ps.detail));
          tabBody.appendChild(card);
        });
        if (Data.QUIZ_QUESTIONS && Data.QUIZ_QUESTIONS.length) {
          tabBody.appendChild(el('strong', null, 'Quick Knowledge Check'));
          Data.QUIZ_QUESTIONS.forEach(function (qq, qi) {
            var qc = el('div', 'cd3d-prep-card');
            qc.style.marginTop = '6px';
            qc.appendChild(el('div', null, (qi + 1) + '. ' + qq.q));
            var picked = state.quizAns[qi];
            qq.opts.forEach(function (opTxt, oi) {
              var cls = 'cd3d-quiz-opt' + (picked === oi ? (oi === qq.ans ? ' is-right' : ' is-wrong') : '');
              var ob = el('button', cls, opTxt);
              ob.type = 'button';
              ob.addEventListener('click', function () { state.quizAns[qi] = oi; renderConsole(); });
              qc.appendChild(ob);
            });
            if (picked != null) {
              qc.appendChild(el('p', 'cd3d-note', (picked === qq.ans ? '✓ Correct: ' : '✕ Not quite: ') + qq.why));
            }
            tabBody.appendChild(qc);
          });
        }
      }
      updateHud(m);
      updateProbeCard(m);
      updateFullDieCard(m);
      drawCrossSection(m);
    }

    function applyTutStep() {
      var st = Data.TUTORIALS[state.tutIdx].steps[state.stepIdx];
      if (st && st.action) {
        if (st.action.exampleId) applyExample(st.action.exampleId);
        if (st.action.stepCovPct != null) state.stepCovPct = st.action.stepCovPct;
        if (st.action.voidPct != null) state.voidPct = st.action.voidPct;
        if (st.action.explodePct != null) { state.explodePct = st.action.explodePct; exSlider.value = String(state.explodePct); }
        if (st.action.cutPct != null) { state.cutPct = st.action.cutPct; cutSlider.value = String(state.cutPct); }
        state.viewMode = (st.action.preset === 'cross' || st.action.preset === 'step') ? 'cross' : 'macro';
        syncViewBtns();
        if (st.action.preset) setCamPreset(st.action.preset);
      }
      renderConsole();
    }

    function updateLiveOnly() {
      var m = Data.computeMetrics(state);
      updateHud(m);
      updateProbeCard(m);
      updateFullDieCard(m);
      drawCrossSection(m);
      var mg = document.getElementById('cd3dMetricsGrid');
      if (mg) {
        mg.replaceChildren();
        [
          ['Peak J (PDE)', m.jPeakMA.toFixed(2) + ' MA/cm²'],
          ['J_avg / J_rms', (m.waveform ? m.waveform.jAvgMA : m.jNomMA).toFixed(2) + ' / ' + (m.waveform ? m.waveform.jRmsMA : m.jNomMA).toFixed(2)],
          ['T_max / ΔT', Math.round(m.tMaxC || (state.tempC + m.deltaT)) + '°C (+' + m.deltaT.toFixed(0) + '°)'],
          ['R/R₀ & Void', m.rRatio.toFixed(2) + '× (' + Math.round(m.effectiveVoidPct) + '%)'],
          ['Blech jL', m.blech ? (Math.round(m.blech.jLAcm) + (m.blech.immortal ? ' ✓' : ' A/cm')) : '—'],
          ['JEP122 Rec.', (m.waveform ? m.waveform.recoveryFactor.toFixed(1) : '1.0') + '× life']
        ].forEach(function (kv) {
          var box = el('div', 'cd3d-metric');
          box.appendChild(el('small', null, kv[0]));
          box.appendChild(el('strong', null, kv[1]));
          mg.appendChild(box);
        });
      }
      var vb = document.getElementById('cd3dVerdictsBox');
      if (vb && m.verdicts) {
        vb.replaceChildren();
        vb.appendChild(el('strong', null, 'Separate Engineering Verdicts & Limits'));
        ['step', 'j', 'thermal', 'em'].forEach(function (vk) {
          var v = m.verdicts[vk];
          if (!v) return;
          var line = el('div', 'cd3d-note',
            v.label + ': ' + v.status +
            ' (val ' + (v.value >= 1000 ? Math.round(v.value).toLocaleString() : v.value.toFixed(2)) +
            ' vs limit ' + (v.limit >= 1000 ? Math.round(v.limit).toLocaleString() : v.limit.toFixed(2)) +
            ' ' + v.unit + ', margin ' + (v.marginPct >= 0 ? '+' : '') + v.marginPct.toFixed(0) + '%) — ' + v.source);
          line.style.color = v.status === 'PASS' ? 'var(--cd-pass)' : (v.status === 'MARGINAL' ? 'var(--cd-warn)' : 'var(--cd-fail)');
          vb.appendChild(line);
        });
        if (m.pde) {
          vb.appendChild(el('div', 'cd3d-note',
            'Solver: vRes=' + m.pde.vResidual.toExponential(1) +
            ' tRes=' + m.pde.tResidual.toExponential(1) +
            ' fluxErr=' + m.pde.fluxConservationErrPct.toFixed(1) + '%' +
            ' KCL=' + (m.network ? m.network.kclErrPct.toExponential(1) : '0') + '%' +
            ' win=' + m.windowAreaUm2.toFixed(2) + 'µm²'));
        }
        if (m.empiricalTags && m.empiricalTags.length) {
          vb.appendChild(el('div', 'cd3d-note', 'Empirical: ' + m.empiricalTags.join(' · ')));
        }
      }
      var sc = document.getElementById('cd3dStressCanvas');
      var kProf = (m.korhonen && m.korhonen.profile && m.korhonen.profile.length) ? m.korhonen.profile : null;
      if (sc && kProf) {
        var sg = sc.getContext('2d');
        if (sg) {
          var SW = sc.width, SH = sc.height;
          sg.fillStyle = '#060c18'; sg.fillRect(0, 0, SW, SH);
          var midY = SH * 0.56;
          sg.strokeStyle = 'rgba(148,163,184,0.3)';
          sg.beginPath(); sg.moveTo(26, midY); sg.lineTo(SW - 14, midY); sg.stroke();
          var sMax = Math.max(100, m.korhonen.stressMaxMPa);
          var grad = sg.createLinearGradient(26, 0, SW - 14, 0);
          grad.addColorStop(0, '#fb7185'); grad.addColorStop(0.5, '#cbd5e1'); grad.addColorStop(1, '#38bdf8');
          sg.strokeStyle = grad; sg.lineWidth = 2.2; sg.beginPath();
          kProf.forEach(function (pt, i) {
            var x = 26 + pt.xFrac * (SW - 40);
            var y = midY - (pt.stressMPa / sMax) * (SH * 0.34);
            if (i === 0) sg.moveTo(x, y); else sg.lineTo(x, y);
          });
          sg.stroke();
          sg.fillStyle = '#bae6fd'; sg.font = 'bold 9px ui-monospace, monospace';
          sg.fillText('1D Korhonen σ(x,t) PDE · ΔR/R=' + ((m.korhonen.dRR || 0) * 100).toFixed(1) + '% (crit ' + Math.round((m.korhonen.dRRcrit || 0.2) * 100) + '%)', 8, 14);
          sg.fillStyle = '#fb7185'; sg.fillText('−' + Math.round(m.korhonen.cathodeTensileMPa) + ' MPa', 26, SH - 7);
          sg.fillStyle = '#38bdf8'; sg.fillText('+' + Math.round(m.korhonen.anodeCompMPa) + ' MPa', SW - 76, 30);
        }
      }
      var pb = document.getElementById('cd3dPathBars');
      if (pb && m.pathStages) {
        pb.replaceChildren();
        pb.appendChild(el('strong', null, 'Full Path Current Density (Wirebond → M1)'));
        var maxJ = Math.max(1.5, m.jPeakMA, m.jVia2MA || 0);
        m.pathStages.forEach(function (ps) {
          var row = el('div', 'cd3d-path-row');
          row.appendChild(el('span', null, ps.label));
          var bg = el('div', 'cd3d-bar-bg');
          var fill = el('div', 'cd3d-bar-fill');
          fill.style.width = Math.max(3, Math.min(100, (ps.jMA / maxJ) * 100)) + '%';
          fill.style.background = (GL && GL.heatColor) ? GL.heatColor(ps.jMA / ps.limitMA, state.heatMode) : '#38bdf8';
          bg.appendChild(fill);
          row.appendChild(bg);
          row.appendChild(el('span', null, ps.jMA.toFixed(2)));
          pb.appendChild(row);
        });
      }
      var bb = document.getElementById('cd3dLayerBars');
      if (bb) {
        bb.replaceChildren();
        bb.appendChild(el('strong', null, 'Adjacent-Layer Current Redistribution'));
        [
          ['M3', m.shareM3, '#38bdf8'],
          ['M2', m.shareM2, (GL && GL.heatColor) ? GL.heatColor(m.jRatio, state.heatMode) : '#fbbf24'],
          ['M1', m.shareM1, '#34d399']
        ].forEach(function (lr) {
          var row = el('div', 'cd3d-bar-row');
          row.appendChild(el('span', null, lr[0]));
          var bg = el('div', 'cd3d-bar-bg');
          var fill = el('div', 'cd3d-bar-fill');
          fill.style.width = Math.max(2, Math.round(lr[1])) + '%';
          fill.style.background = lr[2];
          bg.appendChild(fill);
          row.appendChild(bg);
          row.appendChild(el('span', null, lr[1].toFixed(0) + '%'));
          bb.appendChild(row);
        });
      }
    }

    var drag = { on: false, pan: false, cutHandle: null, lx: 0, ly: 0, sx: 0, sy: 0, moved: 0 };
    canvas.addEventListener('mousedown', function (e) {
      drag.on = true; drag.pan = e.shiftKey || e.button === 2;
      drag.cutHandle = null;
      if (state.viewMode === 'sem' && glRenderer && typeof glRenderer.projectWorld === 'function') {
        var r0 = canvas.getBoundingClientRect();
        var mx = ((e.clientX - r0.left) / Math.max(1, r0.width)) * canvas.width;
        var my = ((e.clientY - r0.top) / Math.max(1, r0.height)) * canvas.height;
        var sc = state.semCut;
        var hp1 = glRenderer.projectWorld((sc.u1 - 0.5) * 212, 30, (sc.v1 - 0.5) * 146, canvas.width, canvas.height);
        var hp2 = glRenderer.projectWorld((sc.u2 - 0.5) * 212, 30, (sc.v2 - 0.5) * 146, canvas.width, canvas.height);
        if (hp1 && Math.hypot(mx - hp1.x, my - hp1.y) < 22) drag.cutHandle = 'p1';
        else if (hp2 && Math.hypot(mx - hp2.x, my - hp2.y) < 22) drag.cutHandle = 'p2';
      }
      drag.lx = e.clientX; drag.ly = e.clientY;
      drag.sx = e.clientX; drag.sy = e.clientY; drag.moved = 0;
    });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('mouseleave', function () { state.hoverProbe = null; });
    root.addEventListener('mousemove', function (e) {
      if (!drag.on) {
        if (e.target === canvas && glRenderer && typeof glRenderer.hitTestAnchor === 'function') {
          var rect = canvas.getBoundingClientRect();
          var hx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
          var hy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
          var hHit = glRenderer.hitTestAnchor(hx, hy, canvas.width, canvas.height, state);
          if (hHit) {
            var hm = Data.computeMetrics(state);
            var fdSt = null;
            if (state.viewMode === 'fulldie' && typeof Data.computeFullDieModel === 'function') {
              var hfd = Data.computeFullDieModel(state, hm);
              fdSt = hfd.stages.filter(function (s) { return s.id === hHit.id; })[0] || null;
            }
            var sp = fdSt || (hm.probeSpecs && hm.probeSpecs[hHit.id]) || { jMA: hm.jPeakMA, dT: hm.deltaT };
            state.hoverProbe = {
              label: hHit.text, wx: hHit.x, wy: hHit.y, wz: hHit.z, sx: hx, sy: hy,
              jMA: sp.jMA, dT: sp.dT, irMv: fdSt ? fdSt.irMv : null, mttfHrs: fdSt ? fdSt.mttfHrs : null
            };
          } else {
            state.hoverProbe = null;
          }
        }
        return;
      }
      var dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.lx = e.clientX; drag.ly = e.clientY;
      if (drag.cutHandle) {
        var du = dx / 520;
        var dv = dy / 360;
        if (drag.cutHandle === 'p1') {
          state.semCut.u1 = Math.max(0.02, Math.min(0.98, state.semCut.u1 + du));
          state.semCut.v1 = Math.max(0.02, Math.min(0.98, state.semCut.v1 + dv));
        } else {
          state.semCut.u2 = Math.max(0.02, Math.min(0.98, state.semCut.u2 + du));
          state.semCut.v2 = Math.max(0.02, Math.min(0.98, state.semCut.v2 + dv));
        }
        drawCrossSection(Data.computeMetrics(state));
        return;
      }
      if (drag.pan) { cam.panX += dx * 0.45; cam.panY -= dy * 0.45; }
      else { cam.yawDeg = (cam.yawDeg + dx * 0.5) % 360; cam.tiltDeg = Math.max(2, Math.min(86, cam.tiltDeg + dy * 0.4)); }
      camTarget.yawDeg = cam.yawDeg; camTarget.tiltDeg = cam.tiltDeg; camTarget.panX = cam.panX; camTarget.panY = cam.panY;
    });
    root.addEventListener('mouseup', function (e) {
      if (drag.on && !drag.cutHandle && drag.moved < 5 && e.target === canvas && glRenderer && typeof glRenderer.hitTestAnchor === 'function') {
        var rect = canvas.getBoundingClientRect();
        var px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
        var py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
        var hit = glRenderer.hitTestAnchor(px, py, canvas.width, canvas.height, state);
        state.selectedProbe = hit ? hit.id : null;
        if (hit && state.viewMode === 'fulldie') focusStageIn3D(hit.id);
        updateProbeCard(Data.computeMetrics(state));
      }
      drag.cutHandle = null;
      drag.on = false;
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      cam.dist = Math.max(120, Math.min(540, cam.dist * (e.deltaY > 0 ? 1.09 : 0.91)));
      camTarget.dist = cam.dist;
    }, { passive: false });
    canvas.addEventListener('touchstart', function (e) {
      if (!e.touches || !e.touches.length) return;
      drag.on = true; drag.lx = e.touches[0].clientX; drag.ly = e.touches[0].clientY; e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', function (e) {
      if (!drag.on || !e.touches || !e.touches.length) return;
      var dx = e.touches[0].clientX - drag.lx, dy = e.touches[0].clientY - drag.ly;
      drag.lx = e.touches[0].clientX; drag.ly = e.touches[0].clientY;
      cam.yawDeg = (cam.yawDeg + dx * 0.5) % 360; cam.tiltDeg = Math.max(2, Math.min(86, cam.tiltDeg + dy * 0.4));
      camTarget.yawDeg = cam.yawDeg; camTarget.tiltDeg = cam.tiltDeg;
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchend', function () { drag.on = false; });

    renderConsole();
    setCamPreset('iso', true);

    var lastTs = performance.now();
    function frame(ts) {
      var dt = Math.min(0.08, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      if (!drag.on) {
        var ease = 1 - Math.exp(-8.5 * dt);
        cam.yawDeg += (camTarget.yawDeg - cam.yawDeg) * ease;
        cam.tiltDeg += (camTarget.tiltDeg - cam.tiltDeg) * ease;
        cam.dist += (camTarget.dist - cam.dist) * ease;
        cam.panX += (camTarget.panX - cam.panX) * ease;
        cam.panY += (camTarget.panY - cam.panY) * ease;
      }
      var m = Data.computeMetrics(state);
      if (glRenderer) {
        glRenderer.render(state, m, cam, dt);
        drawHudOverlay(m);
      }
      root.requestAnimationFrame(frame);
    }
    root.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}(typeof window !== 'undefined' ? window : this));
