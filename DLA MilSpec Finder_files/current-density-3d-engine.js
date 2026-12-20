/*
 * Live 3D Current Density, Step Coverage & DPA Cross-Section Lab — UI Engine.
 * Zero innerHTML sinks, zero external CDNs, 100% file:// compatible.
 */
(function (root) {
  'use strict';

  var Data = root && root.CurrentDensity3dData;
  var GL = root && root.CurrentDensity3dWebGL;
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
    var visInit = {};
    Data.STACK_LAYERS.forEach(function (ly) { visInit[ly.id] = true; });

    var state = {
      tab: 'tutorials',
      tutIdx: 0,
      stepIdx: 0,
      exampleId: defEx.id,
      metalId: defEx.metalId,
      currentMa: defEx.currentMa,
      widthUm: defEx.widthUm,
      thickUm: defEx.thickUm,
      stepCovPct: defEx.stepCovPct,
      voidPct: defEx.voidPct,
      tempC: defEx.tempC,
      viaCount: defEx.viaCount,
      explodePct: defEx.explodePct || 0,
      cutPct: defEx.cutPct != null ? defEx.cutPct : 50,
      playing: true,
      visibleLayers: visInit
    };

    var cam = { yawDeg: -30, tiltDeg: 62, dist: 275, panX: 0, panY: 0 };

    function setCamPreset(preset) {
      if (preset === 'cross') { cam.yawDeg = 0; cam.tiltDeg = 80; cam.dist = 245; cam.panX = 0; cam.panY = 4; }
      else if (preset === 'top') { cam.yawDeg = 0; cam.tiltDeg = 4; cam.dist = 285; cam.panX = 0; cam.panY = 0; }
      else if (preset === 'step') { cam.yawDeg = -18; cam.tiltDeg = 68; cam.dist = 215; cam.panX = 0; cam.panY = 6; }
      else { cam.yawDeg = -32; cam.tiltDeg = 60; cam.dist = 275; cam.panX = 0; cam.panY = 0; }
    }

    function applyExample(exId) {
      var ex = Data.getExampleById(exId);
      state.exampleId = ex.id;
      state.metalId = ex.metalId;
      state.currentMa = ex.currentMa;
      state.widthUm = ex.widthUm;
      state.thickUm = ex.thickUm;
      state.stepCovPct = ex.stepCovPct;
      state.voidPct = ex.voidPct;
      state.tempC = ex.tempC;
      state.viaCount = ex.viaCount;
      state.explodePct = ex.explodePct || 0;
      state.cutPct = ex.cutPct != null ? ex.cutPct : 50;
      setCamPreset(ex.camPreset || 'iso');
    }

    // Build layout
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
    cWrap.appendChild(canvas);
    stageCol.appendChild(cWrap);

    var dock = el('div', 'cd3d-dock');
    var presets = [
      { id: 'iso', lbl: 'Isometric' },
      { id: 'cross', lbl: 'Cross-Section' },
      { id: 'top', lbl: 'Top-Down' },
      { id: 'step', lbl: 'Step Close-Up' }
    ];
    presets.forEach(function (pr) {
      var b = el('button', 'cd3d-btn', pr.lbl);
      b.type = 'button';
      b.addEventListener('click', function () { setCamPreset(pr.id); });
      dock.appendChild(b);
    });
    var playBtn = el('button', 'cd3d-btn is-active', '⏸ Flow');
    playBtn.type = 'button';
    playBtn.addEventListener('click', function () {
      state.playing = !state.playing;
      playBtn.classList.toggle('is-active', state.playing);
      playBtn.textContent = state.playing ? '⏸ Flow' : '▶ Flow';
    });
    dock.appendChild(playBtn);

    var exWrap = el('label', 'cd3d-slider-grp');
    exWrap.appendChild(el('span', null, 'Explode'));
    var exSlider = document.createElement('input');
    exSlider.id = 'cd3dExplodeSlider';
    exSlider.type = 'range'; exSlider.min = '0'; exSlider.max = '100'; exSlider.value = String(state.explodePct);
    exSlider.addEventListener('input', function () { state.explodePct = Number(exSlider.value); });
    exWrap.appendChild(exSlider);
    dock.appendChild(exWrap);

    var cutWrap = el('label', 'cd3d-slider-grp');
    cutWrap.appendChild(el('span', null, 'Cut Plane'));
    var cutSlider = document.createElement('input');
    cutSlider.id = 'cd3dCutSlider';
    cutSlider.type = 'range'; cutSlider.min = '20'; cutSlider.max = '100'; cutSlider.value = String(state.cutPct);
    cutSlider.addEventListener('input', function () { state.cutPct = Number(cutSlider.value); });
    cutWrap.appendChild(cutSlider);
    dock.appendChild(cutWrap);
    stageCol.appendChild(dock);

    // Live 2D SEM/DPA Step-Coverage Cross-Section Inset
    var crossCard = el('div', 'cd3d-cross-card');
    var crossHead = el('div', 'cd3d-cross-head');
    crossHead.appendChild(el('span', null, 'Live SEM / DPA Step-Coverage Cross-Section (MIL-STD-883 TM 2018)'));
    var crossReadout = el('span', null, '');
    crossHead.appendChild(crossReadout);
    var crossCanvas = document.createElement('canvas');
    crossCanvas.id = 'cd3dCrossCanvas';
    crossCanvas.className = 'cd3d-cross-canvas';
    crossCanvas.width = 740;
    crossCanvas.height = 170;
    crossCard.appendChild(crossHead);
    crossCard.appendChild(crossCanvas);
    stageCol.appendChild(crossCard);

    // Right console
    var panel = el('div', 'cd3d-panel');
    var tabBar = el('div', 'cd3d-tabs');
    var tabBody = el('div', null);
    panel.appendChild(tabBar);
    panel.appendChild(tabBody);
    consoleCol.appendChild(panel);

    layout.appendChild(stageCol);
    layout.appendChild(consoleCol);
    mount.appendChild(layout);

    // WebGL initialization with clean 2D fallback
    var glRenderer = (GL && GL.isSupported()) ? GL.createRenderer(canvas) : null;

    function statusClass(st) {
      return st === 'PASS' ? 'is-pass' : (st === 'MARGINAL' ? 'is-warn' : 'is-fail');
    }

    function drawCrossSection(m) {
      var ctx = crossCanvas.getContext('2d');
      if (!ctx) return;
      var W = crossCanvas.width, H = crossCanvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#060c18';
      ctx.fillRect(0, 0, W, H);

      // Si substrate & Oxide step
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 128, W, 42);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(0, 128); ctx.lineTo(250, 128); ctx.lineTo(262, 72);
      ctx.lineTo(478, 72); ctx.lineTo(490, 128); ctx.lineTo(W, 128);
      ctx.lineTo(W, 140); ctx.lineTo(0, 140); ctx.closePath();
      ctx.fill();

      // Metal film over step (nominal thickness on flats, thinned on vertical walls)
      var tNomPx = Math.max(12, Math.min(34, state.thickUm * 24));
      var tStepPx = Math.max(2.5, tNomPx * (state.stepCovPct / 100));
      var hotCol = GL ? GL.jToColor(m.jRatio) : (m.overallStatus === 'PASS' ? '#34d399' : '#fb7185');

      ctx.fillStyle = m.metal.color;
      ctx.fillRect(20, 128 - tNomPx, 232, tNomPx);          // left flat
      ctx.fillRect(262, 72 - tNomPx, 216, tNomPx);          // top crown
      ctx.fillRect(490, 128 - tNomPx, W - 510, tNomPx);     // right flat

      ctx.fillStyle = hotCol;
      ctx.fillRect(250 - tStepPx * 0.2, 72 - tNomPx * 0.4, tStepPx + 2, 56 + tNomPx * 0.4); // left wall
      ctx.fillRect(478 - tStepPx * 0.2, 72 - tNomPx * 0.4, tStepPx + 2, 56 + tNomPx * 0.4); // right wall

      // Optional void / micro-crack notch
      if (state.voidPct > 8) {
        ctx.fillStyle = '#060c18';
        ctx.fillRect(251, 94, Math.max(3, tStepPx * (state.voidPct / 100)), 14);
      }

      // Labels
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 11.5px ui-monospace, monospace';
      ctx.fillText('Si Bulk', 30, 156);
      ctx.fillText('SiO₂ Step', 338, 106);
      ctx.fillText('t_nom = ' + state.thickUm.toFixed(2) + ' µm', 60, 118 - tNomPx);
      ctx.fillStyle = hotCol;
      ctx.fillText('t_step = ' + m.tStepUm.toFixed(2) + ' µm (' + Math.round(state.stepCovPct) + '%)', 175, 42);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('TM 2018 Rule: ≥50% Pass · 30–49% Marginal · <30% Reject', 360, 156);

      crossReadout.textContent = 'Step Cov: ' + Math.round(state.stepCovPct) + '% · ' + m.stepStatus;
      crossReadout.style.color = m.stepStatus === 'PASS' ? '#34d399' : (m.stepStatus === 'MARGINAL' ? '#fbbf24' : '#fb7185');
    }

    function draw2dFallback(m) {
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#070d18';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText('WebGL unavailable — showing 2D Cross-Section Metrics', 165, 220);
      ctx.font = '14px ui-monospace, monospace';
      ctx.fillText('Peak J = ' + m.jPeakMA.toFixed(2) + ' MA/cm² | Life Loss = ' + m.lifeDegradeX.toFixed(1) + '×', 175, 255);
    }

    function updateHud(m) {
      var ex = Data.getExampleById(state.exampleId);
      hud.replaceChildren();
      hud.appendChild(el('span', 'cd3d-chip', ex.shortName));
      hud.appendChild(el('span', 'cd3d-chip', m.metal.name.split(' ')[0]));
      hud.appendChild(el('span', 'cd3d-chip ' + statusClass(m.overallStatus), 'TM 2018 / EM: ' + m.overallStatus));
      hud.appendChild(el('span', 'cd3d-chip', 'Peak J: ' + m.jPeakMA.toFixed(2) + ' MA/cm²'));
      hud.appendChild(el('span', 'cd3d-chip', 'MTTF Loss: ' + (m.lifeDegradeX >= 100 ? Math.round(m.lifeDegradeX) : m.lifeDegradeX.toFixed(1)) + '×'));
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
        { id: 'tutorials', lbl: '🎓 Tutorials' },
        { id: 'sim', lbl: '⚡ Simulator' },
        { id: 'stack', lbl: '🧱 Stack-Up' },
        { id: 'dpa', lbl: '🔬 DPA Prep' }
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

        var metField = el('div', 'cd3d-field');
        metField.style.marginTop = '8px';
        metField.appendChild(el('span', null, 'Metallization System'));
        var metSel = document.createElement('select');
        Data.METALS.forEach(function (mt) {
          var op = document.createElement('option');
          op.value = mt.id; op.textContent = mt.name + ' (Jmax ' + mt.jMaxMA + ' MA/cm²)';
          if (mt.id === state.metalId) op.selected = true;
          metSel.appendChild(op);
        });
        metSel.addEventListener('change', function () { state.metalId = metSel.value; renderConsole(); });
        metField.appendChild(metSel);
        tabBody.appendChild(metField);

        tabBody.appendChild(el('div', 'cd3d-formula', 'J = I / (w × t_eff)   |   MTTF ∝ J^(-n) · exp(Ea / kT)'));

        addSlider(tabBody, 'Current I', 1, 150, 1, state.currentMa, function (v) { return v + ' mA'; }, function (v) { state.currentMa = v; updateLiveOnly(); });
        addSlider(tabBody, 'Trace Width w', 1, 20, 0.5, state.widthUm, function (v) { return v.toFixed(1) + ' µm'; }, function (v) { state.widthUm = v; updateLiveOnly(); });
        addSlider(tabBody, 'Nominal Thickness t', 0.3, 2.5, 0.05, state.thickUm, function (v) { return v.toFixed(2) + ' µm'; }, function (v) { state.thickUm = v; updateLiveOnly(); });
        addSlider(tabBody, 'Step Coverage %', 10, 100, 1, state.stepCovPct, function (v) { return Math.round(v) + '%'; }, function (v) { state.stepCovPct = v; updateLiveOnly(); });
        addSlider(tabBody, 'Void / Notch %', 0, 75, 1, state.voidPct, function (v) { return Math.round(v) + '%'; }, function (v) { state.voidPct = v; updateLiveOnly(); });
        addSlider(tabBody, 'Ambient Temp T', 25, 175, 5, state.tempC, function (v) { return Math.round(v) + ' °C'; }, function (v) { state.tempC = v; updateLiveOnly(); });
        addSlider(tabBody, 'Parallel W-Vias', 1, 6, 1, state.viaCount, function (v) { return v + ' vias'; }, function (v) { state.viaCount = v; updateLiveOnly(); });

        var metricsBox = el('div', 'cd3d-metrics');
        metricsBox.id = 'cd3dMetricsGrid';
        tabBody.appendChild(metricsBox);
        var barsBox = el('div', 'cd3d-bar-wrap');
        barsBox.id = 'cd3dLayerBars';
        tabBody.appendChild(barsBox);
        updateLiveOnly();
      } else if (state.tab === 'stack') {
        tabBody.appendChild(el('p', 'cd3d-note', 'Toggle any layer to inspect internal vias, dielectric steps, and parallel current buses. Use Explode & Cut Plane below the 3D view.'));
        Data.STACK_LAYERS.slice().reverse().forEach(function (ly) {
          var card = el('div', 'cd3d-layer-card');
          var hd = el('div', 'cd3d-layer-head');
          var lbl = document.createElement('label');
          lbl.style.display = 'flex'; lbl.style.alignItems = 'center'; lbl.style.gap = '6px'; lbl.style.cursor = 'pointer';
          var chk = document.createElement('input');
          chk.type = 'checkbox'; chk.checked = state.visibleLayers[ly.id] !== false;
          chk.addEventListener('change', function () { state.visibleLayers[ly.id] = chk.checked; });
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
        tabBody.appendChild(el('p', 'cd3d-note', 'Standard destructive physical analysis (DPA) workflow for revealing die-level metallization step coverage and via integrity per MIL-STD-883 TM 2018.'));
        Data.DPA_PREP_STEPS.forEach(function (ps) {
          var card = el('div', 'cd3d-prep-card');
          card.appendChild(el('strong', null, ps.step));
          card.appendChild(el('p', 'cd3d-note', ps.detail));
          tabBody.appendChild(card);
        });
      }
      updateHud(m);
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
        if (st.action.preset) setCamPreset(st.action.preset);
      }
      renderConsole();
    }

    function updateLiveOnly() {
      var m = Data.computeMetrics(state);
      updateHud(m);
      drawCrossSection(m);
      var mg = document.getElementById('cd3dMetricsGrid');
      if (mg) {
        mg.replaceChildren();
        [
          ['Peak J', m.jPeakMA.toFixed(2) + ' MA/cm²'],
          ['Nominal J', m.jNomMA.toFixed(2) + ' MA/cm²'],
          ['Joule ΔT', '+' + m.deltaT.toFixed(1) + ' °C'],
          ['Life Loss', (m.lifeDegradeX >= 100 ? Math.round(m.lifeDegradeX) : m.lifeDegradeX.toFixed(1)) + '× faster'],
          ['Current / Via', m.iPerViaMa.toFixed(1) + ' mA (' + m.viaEff + ' eff)'],
          ['Step Verdict', m.stepStatus + ' (' + Math.round(state.stepCovPct) + '%)']
        ].forEach(function (kv) {
          var box = el('div', 'cd3d-metric');
          box.appendChild(el('small', null, kv[0]));
          box.appendChild(el('strong', null, kv[1]));
          mg.appendChild(box);
        });
      }
      var bb = document.getElementById('cd3dLayerBars');
      if (bb) {
        bb.replaceChildren();
        bb.appendChild(el('strong', null, 'Adjacent-Layer Current Redistribution'));
        [
          ['M3', m.shareM3, '#38bdf8'],
          ['M2', m.shareM2, GL ? GL.jToColor(m.jRatio) : '#fbbf24'],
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

    // Orbit / pan / zoom controls (mouse + touch)
    var drag = { on: false, pan: false, lx: 0, ly: 0 };
    canvas.addEventListener('mousedown', function (e) {
      drag.on = true; drag.pan = e.shiftKey || e.button === 2; drag.lx = e.clientX; drag.ly = e.clientY;
    });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    root.addEventListener('mousemove', function (e) {
      if (!drag.on) return;
      var dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
      drag.lx = e.clientX; drag.ly = e.clientY;
      if (drag.pan) { cam.panX += dx * 0.45; cam.panY -= dy * 0.45; }
      else { cam.yawDeg = (cam.yawDeg + dx * 0.5) % 360; cam.tiltDeg = Math.max(2, Math.min(82, cam.tiltDeg + dy * 0.4)); }
    });
    root.addEventListener('mouseup', function () { drag.on = false; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      cam.dist = Math.max(115, Math.min(480, cam.dist * (e.deltaY > 0 ? 1.09 : 0.91)));
    }, { passive: false });

    canvas.addEventListener('touchstart', function (e) {
      if (!e.touches || !e.touches.length) return;
      drag.on = true; drag.lx = e.touches[0].clientX; drag.ly = e.touches[0].clientY; e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', function (e) {
      if (!drag.on || !e.touches || !e.touches.length) return;
      var dx = e.touches[0].clientX - drag.lx, dy = e.touches[0].clientY - drag.ly;
      drag.lx = e.touches[0].clientX; drag.ly = e.touches[0].clientY;
      cam.yawDeg = (cam.yawDeg + dx * 0.5) % 360; cam.tiltDeg = Math.max(2, Math.min(82, cam.tiltDeg + dy * 0.4));
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchend', function () { drag.on = false; });

    renderConsole();
    setCamPreset(defEx.camPreset || 'iso');

    var lastTs = performance.now();
    function frame(ts) {
      var dt = (ts - lastTs) / 1000;
      lastTs = ts;
      var m = Data.computeMetrics(state);
      if (glRenderer) glRenderer.render(state, m, cam, dt);
      else draw2dFallback(m);
      root.requestAnimationFrame(frame);
    }
    root.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}(typeof window !== 'undefined' ? window : this));
