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

    var state = {
      tab: 'tutorials',
      tutIdx: 0,
      stepIdx: 0,
      viewMode: 'macro',    // 'macro' (die + wirebond cutaway) | 'cross' (focused DPA cross-section)
      showLabels: true,
      exampleId: defEx.id,
      metalId: defEx.metalId,
      currentMa: defEx.currentMa,
      widthUm: defEx.widthUm,
      thickUm: defEx.thickUm,
      stepCovPct: defEx.stepCovPct,
      stepAngleDeg: 78,
      voidPct: defEx.voidPct,
      tempC: defEx.tempC,
      viaCount: defEx.viaCount,
      explodePct: 0,
      cutPct: 68,
      playing: true,
      visibleLayers: visInit,
      quizAns: {}
    };

    var cam = { yawDeg: -22, tiltDeg: 66, dist: 315, panX: 0, panY: 0 };

    function setCamPreset(preset) {
      if (preset === 'cross') { cam.yawDeg = 0; cam.tiltDeg = 84; cam.dist = state.viewMode === 'macro' ? 305 : 235; cam.panX = 0; cam.panY = 4; }
      else if (preset === 'top') { cam.yawDeg = 0; cam.tiltDeg = 6; cam.dist = 335; cam.panX = 0; cam.panY = 0; }
      else if (preset === 'step') { cam.yawDeg = -10; cam.tiltDeg = 76; cam.dist = 195; cam.panX = 12; cam.panY = 10; }
      else { cam.yawDeg = -22; cam.tiltDeg = 66; cam.dist = state.viewMode === 'macro' ? 320 : 255; cam.panX = 0; cam.panY = 0; }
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
      state.explodePct = ex.explodePct != null ? ex.explodePct : 12;
      state.cutPct = ex.cutPct != null ? Math.max(42, ex.cutPct) : 64;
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
    cWrap.appendChild(canvas);
    cWrap.appendChild(hudCanvas);
    stageCol.appendChild(cWrap);

    var dock = el('div', 'cd3d-dock');
    var macroBtn = el('button', 'cd3d-btn is-active', '🔬 Die + Wirebond');
    macroBtn.id = 'cd3dMacroBtn';
    macroBtn.type = 'button';
    var crossBtn = el('button', 'cd3d-btn', '📐 DPA Cross-Section');
    crossBtn.id = 'cd3dCrossBtn';
    crossBtn.type = 'button';
    function syncViewBtns() {
      macroBtn.classList.toggle('is-active', state.viewMode === 'macro');
      crossBtn.classList.toggle('is-active', state.viewMode === 'cross');
    }
    macroBtn.addEventListener('click', function () {
      state.viewMode = 'macro'; state.cutPct = 68; cutSlider.value = '68';
      syncViewBtns(); setCamPreset('iso');
    });
    crossBtn.addEventListener('click', function () {
      state.viewMode = 'cross'; state.cutPct = 50; cutSlider.value = '50';
      syncViewBtns(); setCamPreset('cross');
    });
    dock.appendChild(macroBtn);
    dock.appendChild(crossBtn);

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
    cutWrap.appendChild(el('span', null, 'Cut'));
    var cutSlider = document.createElement('input');
    cutSlider.id = 'cd3dCutSlider';
    cutSlider.type = 'range'; cutSlider.min = '22'; cutSlider.max = '100'; cutSlider.value = String(state.cutPct);
    cutSlider.addEventListener('input', function () { state.cutPct = Number(cutSlider.value); });
    cutWrap.appendChild(cutSlider);
    dock.appendChild(cutWrap);
    stageCol.appendChild(dock);

    // Upgraded SEM / DPA Cross-Section Schematic Inset
    var crossCard = el('div', 'cd3d-cross-card');
    var crossHead = el('div', 'cd3d-cross-head');
    crossHead.appendChild(el('span', null, 'Calibrated SEM / DPA Step-Coverage Cross-Section (MIL-STD-883 TM 2018)'));
    var crossReadout = el('span', null, '');
    crossHead.appendChild(crossReadout);
    var crossCanvas = document.createElement('canvas');
    crossCanvas.id = 'cd3dCrossCanvas';
    crossCanvas.className = 'cd3d-cross-canvas';
    crossCanvas.width = 740;
    crossCanvas.height = 195;
    crossCard.appendChild(crossHead);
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

    function drawHudOverlay(m) {
      var ctx = hudCanvas.getContext('2d');
      if (!ctx) return;
      var W = hudCanvas.width, H = hudCanvas.height;
      ctx.clearRect(0, 0, W, H);

      // View mode badge (top-left)
      var modeTxt = state.viewMode === 'macro' ? 'FULL DIE + WIREBOND CUTAWAY' : 'DPA CROSS-SECTION VIEW';
      ctx.fillStyle = 'rgba(2,6,23,0.72)';
      ctx.fillRect(12, 12, 202, 20);
      ctx.fillStyle = '#bae6fd';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillText(modeTxt, 20, 26);

      // Calibrated Current-Density Colorbar (bottom-left)
      var bx = 14, by = H - 40, bw = 160, bh = 10;
      var grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
      grad.addColorStop(0.0, '#38bdf8');
      grad.addColorStop(0.35, '#34d399');
      grad.addColorStop(0.68, '#fbbf24');
      grad.addColorStop(1.0, '#fb7185');
      ctx.fillStyle = 'rgba(2,6,23,0.78)';
      ctx.fillRect(bx - 6, by - 18, bw + 12, 42);
      ctx.fillStyle = grad;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(226,232,240,0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, bw, bh);
      var markerFrac = Math.max(0, Math.min(1, m.jRatio / 2.2));
      var mx = bx + markerFrac * bw;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(mx, by - 1); ctx.lineTo(mx - 4, by - 6); ctx.lineTo(mx + 4, by - 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      ctx.fillText('J Density: 0', bx, by - 6);
      ctx.fillText((m.metal.jMaxMA * 2).toFixed(1) + '+ MA/cm²', bx + bw - 68, by - 6);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Cut: ' + Math.round(state.cutPct) + '%  ·  α=' + Math.round(state.stepAngleDeg) + '°', bx, by + 20);

      // Projected 3D layer callout labels
      if (state.showLabels && glRenderer && typeof glRenderer.getLabelAnchors === 'function') {
        var anchors = glRenderer.getLabelAnchors(state);
        anchors.forEach(function (a) {
          var p = glRenderer.projectWorld(a.x, a.y, a.z, W, H);
          if (!p || p.z < -1 || p.z > 1 || p.x < 10 || p.x > W - 10 || p.y < 14 || p.y > H - 46) return;
          ctx.font = 'bold 9.5px system-ui, sans-serif';
          var tw = ctx.measureText(a.text).width + 10;
          var lx = Math.max(8, Math.min(W - tw - 8, p.x + 12));
          var ly = Math.max(16, Math.min(H - 52, p.y));
          ctx.strokeStyle = 'rgba(186,230,253,0.55)';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(lx, ly); ctx.stroke();
          ctx.fillStyle = a.id === 'm2' ? (GL ? GL.jToColor(m.jRatio) : '#fb7185') : '#38bdf8';
          ctx.beginPath(); ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(2,6,23,0.78)';
          ctx.fillRect(lx, ly - 8, tw, 15);
          ctx.strokeStyle = 'rgba(148,163,184,0.4)';
          ctx.strokeRect(lx, ly - 8, tw, 15);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(a.text, lx + 5, ly + 2.5);
        });
      }
    }

    function drawCrossSection(m) {
      var ctx = crossCanvas.getContext('2d');
      if (!ctx) return;
      var W = crossCanvas.width, H = crossCanvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#060c18';
      ctx.fillRect(0, 0, W, H);

      var ang = Math.max(42, Math.min(88, state.stepAngleDeg)) * Math.PI / 180;
      var stepH = 62;
      var slopePx = Math.max(4, Math.min(58, stepH / Math.tan(ang)));
      var baseY = 148, topY = baseY - stepH;
      var xL1 = 230 - slopePx, xL2 = 230, xR1 = 510, xR2 = 510 + slopePx;

      // Si bulk + diffusion wells
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, baseY + 12, W, H - baseY);
      ctx.fillStyle = '#1e3a5f';
      ctx.fillRect(70, baseY + 12, 95, 16);
      ctx.fillStyle = '#3b2e4d';
      ctx.fillRect(575, baseY + 12, 95, 16);

      // Sloped trapezoidal SiO2 step
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(0, baseY); ctx.lineTo(xL1, baseY); ctx.lineTo(xL2, topY);
      ctx.lineTo(xR1, topY); ctx.lineTo(xR2, baseY); ctx.lineTo(W, baseY);
      ctx.lineTo(W, baseY + 12); ctx.lineTo(0, baseY + 12); ctx.closePath();
      ctx.fill();

      // Continuous conformal metal ribbon over step
      var tNomPx = Math.max(12, Math.min(34, state.thickUm * 22));
      var tStepPx = Math.max(2.5, tNomPx * (state.stepCovPct / 100));
      var hotCol = GL ? GL.jToColor(m.jRatio) : (m.overallStatus === 'PASS' ? '#34d399' : '#fb7185');

      // TiN barrier liner stripe
      ctx.strokeStyle = '#92703d';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(18, baseY); ctx.lineTo(xL1, baseY); ctx.lineTo(xL2, topY);
      ctx.lineTo(xR1, topY); ctx.lineTo(xR2, baseY); ctx.lineTo(W - 18, baseY);
      ctx.stroke();

      // Flat metal segments
      ctx.fillStyle = m.metal.color;
      ctx.fillRect(18, baseY - tNomPx, xL1 - 18, tNomPx);
      ctx.fillRect(xL2, topY - tNomPx, xR1 - xL2, tNomPx);
      ctx.fillRect(xR2, baseY - tNomPx, W - 18 - xR2, tNomPx);

      // Thinned sloped wall metal segments (color-coded by peak J!)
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

      // Optional micro-crack / void notch at left step base
      if (state.voidPct > 6) {
        ctx.fillStyle = '#060c18';
        ctx.fillRect(xL1 - tStepPx * 0.8, baseY - 20, Math.max(3, tStepPx * (state.voidPct / 80)), 14);
      }

      // Dimension annotations & wall angle
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.fillText('Si Bulk', 16, 180);
      ctx.fillText('N+ Well', 92, 174);
      ctx.fillText('P+ Well', 596, 174);
      ctx.fillText('SiO₂ Oxide Step (α = ' + Math.round(state.stepAngleDeg) + '°)', 282, 122);
      ctx.fillText('t_nom = ' + state.thickUm.toFixed(2) + ' µm', 36, baseY - tNomPx - 8);
      ctx.fillStyle = hotCol;
      ctx.fillText('t_step = ' + m.tStepUm.toFixed(2) + ' µm (' + Math.round(state.stepCovPct) + '%)  ·  Peak J = ' + m.jPeakMA.toFixed(2) + ' MA/cm²', 168, 28);
      ctx.fillStyle = '#92703d';
      ctx.fillText('TiN/TaN liner', 580, baseY - tNomPx - 8);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('TM 2018: ≥50% Pass · 30–49% Marginal · <30% Reject', 280, 180);

      crossReadout.textContent = 'Step Cov: ' + Math.round(state.stepCovPct) + '% · ' + m.stepStatus;
      crossReadout.style.color = m.stepStatus === 'PASS' ? '#34d399' : (m.stepStatus === 'MARGINAL' ? '#fbbf24' : '#fb7185');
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
        { id: 'dpa', lbl: '🔬 DPA & Quiz' }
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
        addSlider(tabBody, 'Oxide Step Angle α', 45, 88, 1, state.stepAngleDeg, function (v) { return Math.round(v) + '°'; }, function (v) { state.stepAngleDeg = v; updateLiveOnly(); });
        addSlider(tabBody, 'Void / Notch %', 0, 75, 1, state.voidPct, function (v) { return Math.round(v) + '%'; }, function (v) { state.voidPct = v; updateLiveOnly(); });
        addSlider(tabBody, 'Ambient Temp T', 25, 175, 5, state.tempC, function (v) { return Math.round(v) + ' °C'; }, function (v) { state.tempC = v; updateLiveOnly(); });
        addSlider(tabBody, 'Parallel W-Vias', 2, 6, 1, state.viaCount, function (v) { return v + ' vias'; }, function (v) { state.viaCount = v; updateLiveOnly(); });

        var metricsBox = el('div', 'cd3d-metrics');
        metricsBox.id = 'cd3dMetricsGrid';
        tabBody.appendChild(metricsBox);
        var pathBox = el('div', 'cd3d-bar-wrap');
        pathBox.id = 'cd3dPathBars';
        tabBody.appendChild(pathBox);
        var barsBox = el('div', 'cd3d-bar-wrap');
        barsBox.id = 'cd3dLayerBars';
        tabBody.appendChild(barsBox);
        updateLiveOnly();
      } else if (state.tab === 'stack') {
        tabBody.appendChild(el('p', 'cd3d-note', 'Toggle any layer (including Bond Wire & Package) to inspect internal vias, barrier liners, CMOS wells, and dielectric steps.'));
        var extraLayers = [{ id: 'bondwire', name: '1 mil Au Bond Wire & Ball', thicknessUm: 25.4, material: '99.99% Au Wire / Al Pad', process: 'Thermosonic ball/wedge bond', dpaNote: 'Current enters M3 pad here and fans out vertically through W vias.' }];
        extraLayers.concat(Data.STACK_LAYERS.slice().reverse()).forEach(function (ly) {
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
      drawCrossSection(m);
      var mg = document.getElementById('cd3dMetricsGrid');
      if (mg) {
        mg.replaceChildren();
        [
          ['Peak J (M2 Step)', m.jPeakMA.toFixed(2) + ' MA/cm²'],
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
          fill.style.background = GL ? GL.jToColor(ps.jMA / ps.limitMA) : '#38bdf8';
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
      else { cam.yawDeg = (cam.yawDeg + dx * 0.5) % 360; cam.tiltDeg = Math.max(2, Math.min(86, cam.tiltDeg + dy * 0.4)); }
    });
    root.addEventListener('mouseup', function () { drag.on = false; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      cam.dist = Math.max(120, Math.min(540, cam.dist * (e.deltaY > 0 ? 1.09 : 0.91)));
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
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchend', function () { drag.on = false; });

    renderConsole();
    setCamPreset('iso');

    var lastTs = performance.now();
    function frame(ts) {
      var dt = (ts - lastTs) / 1000;
      lastTs = ts;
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
