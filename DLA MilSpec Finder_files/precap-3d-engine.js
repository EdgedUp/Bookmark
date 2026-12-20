/*
 * DLA MilSpec Finder — Live 3D Pre-Cap Cleanroom Inspector UI
 * Pairs with precap-3d-renderer.js (canvas renderer) and precap-3d-data.js.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var dataApi = root.Precap3dData || (typeof require === 'function' ? require('./precap-3d-data.js') : null);
  var rendererApi = root.Precap3dRenderer || (typeof require === 'function' ? require('./precap-3d-renderer.js') : null);
  var api = factory(root, dataApi, rendererApi);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Precap3dEngine = api;
  }
}(function (root, Data, Renderer) {
  'use strict';

  var LOGICAL_W = Renderer.LOGICAL_W;
  var LOGICAL_H = Renderer.LOGICAL_H;
  var clamp = Renderer.clamp;
  var playCleanroomSfx = Renderer.playCleanroomSfx;
  var createPrecap3dRenderer = Renderer.createPrecap3dRenderer;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function mountPrecap3dSim(container) {
    if (!container || typeof document === 'undefined' || !Data) return null;
    var simState = Data.loadSimState();
    var GLOBAL_THEME_KEY = 'dla-milspec-theme-v1';
    function resolveGlobalThemePref() {
      try {
        var pref = root.localStorage && root.localStorage.getItem(GLOBAL_THEME_KEY);
        if (pref === 'light' || pref === 'parchment') return 'light';
        if (pref === 'dark' || pref === 'orbital' || pref === 'console' || pref === 'contrast') return 'dark';
        if (pref === 'system' && root.matchMedia) {
          return root.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
      } catch (e) { /* ignore */ }
      return null;
    }
    var initialGlobalTheme = resolveGlobalThemePref();
    if (initialGlobalTheme) {
      simState.theme = initialGlobalTheme;
    }

    var session = {
      mode: 'training',
      commodityFilter: 'all',
      hybridConfigFilter: 'random',
      tier: 'space',
      subtlety: 'realistic',
      forceState: 'random',
      forcedDefectId: '',
      forcedDefectIds: null,
      forcedCosmeticId: '',
      showLabels: false,
      storyId: 'bonder_us_drift',
      selectedRootCauseId: '',
      score: 0,
      streak: 0,
      maxStreak: 0,
      hearts: 3,
      unitNum: 1,
      shiftTotal: 10,
      caughtCount: 0,
      escapedCount: 0,
      falseRejectCount: 0,
      unit: null,
      pins: [],
      caliperPts: [],
      selectedDefectIds: [],
      defectCatFilter: 'All',
      defectSearchQuery: '',
      pinMode: false,
      measureMode: false,
      hintShown: false,
      scanSteps: { lowMag: true, highMag: false, tiltAngle: false },
      usedPeek: false,
      debrief: null,
      showBoard: false,
      showCodex: false,
      showBuilder: false,
      builderCfg: { commodityId: 'hybrid', hybridConfigId: 'power_dc_dc', tier: 'space', defectIds: ['dewetted_solder_fillet'], cosmeticId: '' },
      codexCat: 'All',
      history: [],
      savedShift: false
    };

    var renderer = null;
    var canvasEl = null;

    function applyTheme() {
      document.documentElement.setAttribute('data-theme', simState.theme === 'light' ? 'light' : 'dark');
      var tBtn = document.getElementById('p3dThemeToggle');
      if (tBtn) tBtn.textContent = simState.theme === 'light' ? '🌙 Cleanroom Dark' : '☀️ Lab Light';
      var topBest = document.getElementById('p3dTopBest');
      var bestScore = simState.leaderboard.length ? simState.leaderboard[0].score : 0;
      if (topBest) topBest.textContent = '🏆 Best Shift: ' + bestScore.toLocaleString();
      var rankBadge = document.getElementById('p3dRankBadge');
      if (rankBadge && typeof Data.getInspectorRank === 'function') {
        var rk = Data.getInspectorRank(simState.xp || 0);
        rankBadge.textContent = rk.badge + ' ' + rk.title + ' (' + rk.xp + ' XP)';
      }
      var sBtn = document.getElementById('p3dSoundToggle');
      if (sBtn) sBtn.textContent = simState.soundEnabled ? '🔊 SFX On' : '🔇 SFX Off';
    }

    function bindTopbar() {
      var common = root.Lab3dCommon;
      if (common && typeof common.bindLabThemeToggle === 'function') {
        common.bindLabThemeToggle({
          buttonId: 'p3dThemeToggle',
          lightLabel: '🌙 Cleanroom Dark',
          darkLabel: '☀️ Lab Light',
          defaultTheme: simState.theme,
          storageTarget: root,
          onApply: function (nextTheme, persist) {
            if (simState.theme !== nextTheme) {
              simState.theme = nextTheme;
              Data.saveSimState(null, simState);
            } else if (persist) {
              Data.saveSimState(null, simState);
            }
            applyTheme();
          }
        });
      } else {
        var tBtn = document.getElementById('p3dThemeToggle');
        if (tBtn && !tBtn._p3dBound) {
          tBtn._p3dBound = true;
          tBtn.addEventListener('click', function () {
            simState.theme = simState.theme === 'light' ? 'dark' : 'light';
            Data.saveSimState(null, simState);
            try { if (root.localStorage) root.localStorage.setItem(GLOBAL_THEME_KEY, simState.theme); } catch (e) { /* ignore */ }
            applyTheme();
          });
        }
        if (!root._p3dThemeStorageBound && root.addEventListener) {
          root._p3dThemeStorageBound = true;
          root.addEventListener('storage', function (e) {
            if (e && e.key === GLOBAL_THEME_KEY) {
              var synced = resolveGlobalThemePref();
              if (synced) {
                simState.theme = synced;
                Data.saveSimState(null, simState);
                applyTheme();
              }
            }
          });
        }
      }
      var bBtn = document.getElementById('p3dTopBoardBtn');
      if (bBtn && !bBtn._p3dBound) {
        bBtn._p3dBound = true;
        bBtn.addEventListener('click', function () {
          session.showBoard = !session.showBoard;
          if (session.showBoard) { session.showCodex = false; session.showBuilder = false; }
          renderConsole();
        });
      }
      var cBtn = document.getElementById('p3dCodexBtn');
      if (cBtn && !cBtn._p3dBound) {
        cBtn._p3dBound = true;
        cBtn.addEventListener('click', function () {
          session.showCodex = !session.showCodex;
          if (session.showCodex) { session.showBoard = false; session.showBuilder = false; }
          renderConsole();
        });
      }
      var bldBtn = document.getElementById('p3dBuilderBtn');
      if (bldBtn && !bldBtn._p3dBound) {
        bldBtn._p3dBound = true;
        bldBtn.addEventListener('click', function () {
          session.showBuilder = !session.showBuilder;
          if (session.showBuilder) { session.showBoard = false; session.showCodex = false; }
          renderConsole();
        });
      }
      if (common && typeof common.bindLabSoundToggle === 'function') {
        common.bindLabSoundToggle({
          buttonId: 'p3dSoundToggle',
          onLabel: '🔊 SFX On',
          offLabel: '🔇 SFX Off',
          getEnabled: function () { return Boolean(simState.soundEnabled); },
          setEnabled: function (val) {
            simState.soundEnabled = val;
            Data.saveSimState(null, simState);
          },
          onToggle: function (val) {
            applyTheme();
            if (val) playCleanroomSfx('click', true);
          }
        });
      } else {
        var sBtn = document.getElementById('p3dSoundToggle');
        if (sBtn && !sBtn._p3dBound) {
          sBtn._p3dBound = true;
          sBtn.addEventListener('click', function () {
            simState.soundEnabled = !simState.soundEnabled;
            Data.saveSimState(null, simState);
            applyTheme();
            if (simState.soundEnabled) playCleanroomSfx('click', true);
          });
        }
      }
    }

    function renderScanStepsUi() {
      var bar = document.getElementById('p3dScanSteps');
      if (!bar) return;
      bar.replaceChildren();
      var steps = [
        { k: 'lowMag', lbl: '1. 30× Overview' },
        { k: 'highMag', lbl: '2. 100×+ High Mag' },
        { k: 'tiltAngle', lbl: '3. 50°+ Oblique Tilt' }
      ];
      steps.forEach(function (s) {
        var done = Boolean(session.scanSteps[s.k]);
        bar.appendChild(el('span', 'p3d-scan-step' + (done ? ' is-done' : ''), (done ? '✓ ' : '○ ') + s.lbl));
      });
      var allDone = session.scanSteps.highMag && session.scanSteps.tiltAngle;
      bar.appendChild(el('span', 'p3d-scan-bonus' + (allDone ? ' is-ready' : ''), allDone ? '+25 Scan Bonus Ready!' : 'Complete 3-Stage Scan for +25 pts'));
    }

    function checkScanDiscipline() {
      if (!renderer) return;
      var changed = false;
      if (renderer.cam.mag >= 100 && !session.scanSteps.highMag) {
        session.scanSteps.highMag = true;
        changed = true;
      }
      if (renderer.cam.tiltDeg >= 50 && !session.scanSteps.tiltAngle) {
        session.scanSteps.tiltAngle = true;
        changed = true;
      }
      if (changed) renderScanStepsUi();
    }

    function spawnNextUnit(resetViewFlag) {
      if (typeof closeDefectContextMenu === 'function') closeDefectContextMenu();
      if (session.mode === 'story' && typeof Data.generateStoryUnit === 'function') {
        session.unit = Data.generateStoryUnit(session.storyId, session.tier, session.subtlety);
        session.selectedRootCauseId = session.unit.storyScenario && session.unit.storyScenario.rootCauseOptions[0]
          ? session.unit.storyScenario.rootCauseOptions[0].id
          : '';
      } else {
        session.unit = Data.generateUnitInstance({
          commodityId: session.commodityFilter,
          hybridConfigId: session.hybridConfigFilter,
          tier: session.tier,
          subtlety: session.subtlety,
          forceState: session.mode === 'training' ? session.forceState : 'random',
          forcedDefectId: session.mode === 'training' ? session.forcedDefectId : '',
          forcedDefectIds: session.mode === 'training' ? session.forcedDefectIds : null,
          forcedCosmeticId: session.mode === 'training' ? session.forcedCosmeticId : ''
        });
      }
      session.pins = [];
      session.caliperPts = [];
      session.selectedDefectIds = [];
      session.defectCatFilter = 'All';
      session.defectSearchQuery = '';
      session.hintShown = false;
      session.scanSteps = { lowMag: true, highMag: false, tiltAngle: false };
      session.usedPeek = false;
      session.debrief = null;
      session.seenZones = { overview: true };
      session.defectStepIdx = 0;
      if (renderer) {
        renderer.setUnit(session.unit);
        if (typeof webglActive !== 'undefined' && webglActive && webglRenderer) {
          webglRenderer.render(session.unit, renderer.cam);
        }
        renderer.cam.showLabels = Boolean(session.showLabels);
        if (labelsBtn) labelsBtn.classList.toggle('is-active', renderer.cam.showLabels);
        if (resetViewFlag) renderer.resetView();
        else renderer.drawFrame();
      }
      renderConsole();
      updateHudBar();
      renderScanStepsUi();
      renderZonesUi();
    }

    function startNewSession(modeId) {
      session.mode = modeId || session.mode;
      session.score = 0;
      session.streak = 0;
      session.maxStreak = 0;
      session.hearts = 3;
      session.unitNum = 1;
      session.caughtCount = 0;
      session.escapedCount = 0;
      session.falseRejectCount = 0;
      session.history = [];
      session.savedShift = false;
      session.showBoard = false;
      spawnNextUnit(true);
    }

    function submitDisposition(decision) {
      if (!session.unit || session.debrief) return;
      if (decision === 'fail' && session.selectedDefectIds.length === 0) {
        var warn = document.getElementById('p3dRejectWarn');
        if (warn) warn.textContent = 'Select at least 1 MIL-STD defect card below before rejecting.';
        return;
      }
      var thorough = Boolean(session.scanSteps.highMag && session.scanSteps.tiltAngle);
      var res = Data.evaluateDisposition(session.unit, {
        decision: decision,
        selectedDefectIds: session.selectedDefectIds,
        pins: session.pins,
        usedPeek: session.usedPeek,
        thoroughScan: thorough,
        streak: session.streak,
        rootCauseId: session.selectedRootCauseId
      });
      session.debrief = res;
      session.score += res.points;
      var xpGain = res.isSuccess ? Math.max(40, Math.round(res.points * 0.45)) : 15;
      simState.xp = (simState.xp || 0) + xpGain;
      if (res.isSuccess) {
        session.streak += 1;
        if (session.streak > session.maxStreak) session.maxStreak = session.streak;
        if (!session.unit.isPristine) session.caughtCount += 1;
        playCleanroomSfx('pass', simState.soundEnabled);
        var multTxt = res.streakMult > 1 ? (' (' + res.streakMult + '×)') : '';
        if (renderer) renderer.spawnPopup('+' + res.points + ' pts' + multTxt + ' · +' + xpGain + ' XP', '#34d399');
      } else {
        session.streak = 0;
        if (res.outcome === 'FALSE_ACCEPT_ESCAPE') session.escapedCount += 1;
        if (res.outcome === 'FALSE_REJECT') session.falseRejectCount += 1;
        if (session.mode === 'endless') session.hearts = Math.max(0, session.hearts - 1);
        playCleanroomSfx('fail', simState.soundEnabled);
        if (renderer) renderer.spawnPopup(res.outcome === 'FALSE_ACCEPT_ESCAPE' ? 'ESCAPE!' : 'FALSE REJECT', '#fb7185');
      }

      simState.inspected += 1;
      if (res.outcome === 'PERFECT_PASS' || res.outcome === 'PERFECT_REJECT') simState.perfectCount += 1;
      if (res.outcome === 'FALSE_ACCEPT_ESCAPE') simState.escapes += 1;
      if (res.outcome === 'FALSE_REJECT') simState.falseRejects += 1;
      if (session.maxStreak > simState.bestStreak) simState.bestStreak = session.maxStreak;
      if (typeof Data.updateCategoryStats === 'function') {
        simState.catStats = Data.updateCategoryStats(simState.catStats, session.unit, res);
      }
      session.history.push({
        serial: session.unit.serial,
        commodity: session.unit.commodity.shortName,
        isPristine: session.unit.isPristine,
        outcome: res.outcome,
        points: res.points,
        cited: session.selectedDefectIds.slice()
      });
      Data.saveSimState(null, simState);
      applyTheme();

      if (renderer) renderer.setRevealDefects(true);
      renderConsole();
      updateHudBar();
    }

    function updateHudBar() {
      var hud = document.getElementById('p3dHudBar');
      if (!hud || !session.unit) return;
      hud.replaceChildren();
      hud.appendChild(el('span', 'p3d-hud-chip is-comm', session.unit.commodity.icon + ' ' + session.unit.commodity.shortName));
      if (session.unit.hybridConfig) {
        hud.appendChild(el('span', 'p3d-hud-chip', session.unit.hybridConfig.shortName));
      }
      hud.appendChild(el('span', 'p3d-hud-chip', session.unit.serial + ' · ' + session.unit.lotCode));
      hud.appendChild(el('span', 'p3d-hud-chip is-spec', session.unit.specLabel));
      if (renderer) {
        hud.appendChild(el('span', 'p3d-hud-chip is-cam', renderer.cam.mag + '× · Tilt ' + Math.round(renderer.cam.tiltDeg) + '° · Yaw ' + Math.round(renderer.cam.yawDeg) + '°'));
      }
      if (session.seenZones) {
        var seenCount = Object.keys(session.seenZones).length;
        hud.appendChild(el('span', 'p3d-hud-chip', 'Coverage ' + seenCount + '/4'));
      }
      if (session.history && session.history.length) {
        var passCnt = 0, escCnt = 0;
        session.history.forEach(function (hi) {
          if (hi.outcome === 'FALSE_ACCEPT_ESCAPE') escCnt += 1;
          else if (hi.outcome && hi.outcome.indexOf('CORRECT') === 0) passCnt += 1;
        });
        hud.appendChild(el('span', 'p3d-hud-chip', 'Shift ' + passCnt + '/' + session.history.length + (escCnt ? ' · ' + escCnt + ' Esc' : '')));
      }
      if (session.debrief && session.unit && session.unit.defects && session.unit.defects.length && renderer) {
        var citedSet = session.selectedDefectIds || [];
        var defs = session.missedOnlyStep
          ? session.unit.defects.filter(function (x) { return citedSet.indexOf(x.id) === -1; })
          : session.unit.defects;
        if (!defs.length) defs = session.unit.defects;
        var stIdx = Math.max(0, Math.min(defs.length - 1, session.defectStepIdx || 0));
        var prevB = el('button', 'p3d-mini-btn', '◀ Defect');
        prevB.type = 'button';
        prevB.addEventListener('click', function () {
          session.defectStepIdx = (stIdx - 1 + defs.length) % defs.length;
          var dd = defs[session.defectStepIdx];
          renderer.focusOn(dd.worldPos, dd.idealMag || 110, dd.idealTilt || 28);
          updateHudBar();
        });
        var nextB = el('button', 'p3d-mini-btn', 'Defect ' + (stIdx + 1) + '/' + defs.length + ' ▶');
        nextB.type = 'button';
        nextB.addEventListener('click', function () {
          session.defectStepIdx = (stIdx + 1) % defs.length;
          var dd = defs[session.defectStepIdx];
          renderer.focusOn(dd.worldPos, dd.idealMag || 110, dd.idealTilt || 28);
          updateHudBar();
        });
        var missBtn = el('button', 'p3d-mini-btn' + (session.missedOnlyStep ? ' is-active' : ''), session.missedOnlyStep ? 'Missed Only: ON' : 'Missed Only');
        missBtn.type = 'button';
        missBtn.addEventListener('click', function () {
          session.missedOnlyStep = !session.missedOnlyStep;
          session.defectStepIdx = 0;
          updateHudBar();
        });
        hud.appendChild(prevB);
        hud.appendChild(nextB);
        hud.appendChild(missBtn);
        var missedList = session.unit.defects.filter(function (x) { return citedSet.indexOf(x.id) === -1; });
        if (missedList.length) {
          var drillMissBtn = el('button', 'p3d-mini-btn', '🎯 Drill Missed (' + missedList.length + ')');
          drillMissBtn.type = 'button';
          drillMissBtn.addEventListener('click', function () {
            session.mode = 'training';
            session.forcedDefectIds = missedList.map(function (m) { return m.id; });
            session.forcedDefectId = missedList[0].id;
            loadNewUnit(true);
            if (renderer && typeof renderer.setRevealDefects === 'function') renderer.setRevealDefects(false);
          });
          hud.appendChild(drillMissBtn);
        }
      }
    }

    container.replaceChildren();
    var layout = el('div', 'p3d-layout');
    var stageCol = el('div', 'p3d-stage-col');
    var consoleCol = el('div', 'p3d-console-col');
    consoleCol.id = 'p3dConsoleCol';

    var hudBar = el('div', 'p3d-hud-bar');
    hudBar.id = 'p3dHudBar';
    stageCol.appendChild(hudBar);

    var scanBar = el('div', 'p3d-scan-bar');
    scanBar.id = 'p3dScanSteps';
    stageCol.appendChild(scanBar);

    var canvasWrap = el('div', 'p3d-canvas-wrap');
    canvasEl = document.createElement('canvas');
    canvasEl.id = 'p3dCanvas';
    canvasEl.width = LOGICAL_W;
    canvasEl.height = LOGICAL_H;
    var webglCanvas = document.createElement('canvas');
    webglCanvas.id = 'p3dWebglCanvas';
    webglCanvas.className = 'p3d-webgl-canvas';
    webglCanvas.width = LOGICAL_W;
    webglCanvas.height = LOGICAL_H;
    webglCanvas.hidden = true;
    canvasWrap.appendChild(webglCanvas);
    var hudCanvas = document.createElement('canvas');
    hudCanvas.id = 'p3dHudCanvas';
    hudCanvas.className = 'p3d-hud-canvas';
    hudCanvas.width = LOGICAL_W;
    hudCanvas.height = LOGICAL_H;
    hudCanvas.hidden = true;
    canvasWrap.appendChild(hudCanvas);
    var lastMouseHud = null;
    var webglPulseRaf = 0;
    var hudMoveRaf = 0;
    canvasWrap.appendChild(canvasEl);
    stageCol.appendChild(canvasWrap);

    // Microscope Controls Dock
    var dock = el('div', 'p3d-dock');
    var turretRow = el('div', 'p3d-dock-group');
    turretRow.appendChild(el('span', 'p3d-dock-lbl', 'Objective:'));
    [10, 30, 60, 100, 200].forEach(function (m) {
      var b = el('button', 'p3d-turret-btn' + (m === 30 ? ' is-active' : ''), m + '×');
      b.type = 'button';
      b.setAttribute('data-mag', String(m));
      b.addEventListener('click', function () {
        if (!renderer) return;
        renderer.cancelAnim();
        renderer.cam.mag = m;
        renderer.drawFrame();
        turretRow.querySelectorAll('.p3d-turret-btn').forEach(function (x) { x.classList.toggle('is-active', x === b); });
        updateHudBar();
        checkScanDiscipline();
        playCleanroomSfx('click', simState.soundEnabled);
      });
      turretRow.appendChild(b);
    });
    dock.appendChild(turretRow);

    var angleRow = el('div', 'p3d-dock-group');
    angleRow.appendChild(el('span', 'p3d-dock-lbl', 'Tilt:'));
    [
      { lbl: 'Top 0° (T)', t: 0, y: 0 },
      { lbl: 'Oblique 45° (O)', t: 45, y: -25 },
      { lbl: 'Loop 65° (L)', t: 65, y: -18 },
      { lbl: 'Reset', t: 32, y: -22 }
    ].forEach(function (p) {
      var b = el('button', 'p3d-mini-btn', p.lbl);
      b.type = 'button';
      b.setAttribute('data-tilt-preset', String(p.t));
      b.addEventListener('click', function () {
        if (!renderer) return;
        renderer.cancelAnim();
        renderer.cam.tiltDeg = p.t;
        renderer.cam.yawDeg = p.y;
        renderer.cam.panX = 0;
        renderer.cam.panY = 0;
        renderer.drawFrame();
        updateHudBar();
        checkScanDiscipline();
        playCleanroomSfx('click', simState.soundEnabled);
      });
      angleRow.appendChild(b);
    });
    dock.appendChild(angleRow);

    var lightRow = el('div', 'p3d-dock-group');
    lightRow.appendChild(el('span', 'p3d-dock-lbl', 'Light:'));
    [
      { id: 'coaxial', lbl: 'Coaxial' },
      { id: 'oblique', lbl: 'Oblique Ring' },
      { id: 'darkfield', lbl: 'Darkfield' }
    ].forEach(function (lm) {
      var b = el('button', 'p3d-mini-btn' + (lm.id === 'oblique' ? ' is-active' : ''), lm.lbl);
      b.type = 'button';
      b.setAttribute('data-light', lm.id);
      b.addEventListener('click', function () {
        if (!renderer) return;
        renderer.cam.lightMode = lm.id;
        renderer.drawFrame();
        lightRow.querySelectorAll('[data-light]').forEach(function (x) { x.classList.toggle('is-active', x === b); });
      });
      lightRow.appendChild(b);
    });

    var sliderWrap = el('label', 'p3d-slider-wrap');
    sliderWrap.appendChild(el('span', null, 'Ring Azimuth'));
    var lightSlider = document.createElement('input');
    lightSlider.id = 'p3dLightAngleSlider';
    lightSlider.type = 'range';
    lightSlider.min = '0';
    lightSlider.max = '360';
    lightSlider.value = '35';
    lightSlider.addEventListener('input', function () {
      if (!renderer) return;
      renderer.cam.lightAngleDeg = Number(lightSlider.value) || 0;
      renderer.drawFrame();
    });
    sliderWrap.appendChild(lightSlider);
    lightRow.appendChild(sliderWrap);

    var pinToggleBtn = el('button', 'p3d-mini-btn', '📍 Pin Tool (P)');
    pinToggleBtn.id = 'p3dPinModeBtn';
    pinToggleBtn.type = 'button';
    pinToggleBtn.addEventListener('click', function () {
      session.pinMode = !session.pinMode;
      if (session.pinMode) {
        session.measureMode = false;
        measureBtn.classList.remove('is-active');
        measureBtn.textContent = '📏 Caliper (M)';
      }
      pinToggleBtn.classList.toggle('is-active', session.pinMode);
      pinToggleBtn.textContent = session.pinMode ? '📍 Pin Tool: ON (Click 3D)' : '📍 Pin Tool (P)';
    });
    lightRow.appendChild(pinToggleBtn);

    var measureBtn = el('button', 'p3d-mini-btn', '📏 Caliper (M)');
    measureBtn.id = 'p3dMeasureModeBtn';
    measureBtn.type = 'button';
    measureBtn.addEventListener('click', function () {
      session.measureMode = !session.measureMode;
      if (session.measureMode) {
        session.pinMode = false;
        pinToggleBtn.classList.remove('is-active');
        pinToggleBtn.textContent = '📍 Pin Tool (P)';
      } else {
        session.caliperPts = [];
        if (renderer) renderer.setCaliper([]);
      }
      measureBtn.classList.toggle('is-active', session.measureMode);
      measureBtn.textContent = session.measureMode ? '📏 Caliper: ON (Click 2 Pts)' : '📏 Caliper (M)';
    });
    lightRow.appendChild(measureBtn);

    var hintBtn = el('button', 'p3d-mini-btn', '💡 Mentor Hint');
    hintBtn.id = 'p3dHintBtn';
    hintBtn.type = 'button';
    hintBtn.addEventListener('click', function () {
      session.hintShown = !session.hintShown;
      hintBtn.classList.toggle('is-active', session.hintShown);
      renderConsole();
    });
    lightRow.appendChild(hintBtn);

    var peekBtn = el('button', 'p3d-mini-btn', '👁️ Peek Pristine');
    peekBtn.id = 'p3dPeekBtn';
    peekBtn.type = 'button';
    peekBtn.addEventListener('click', function () {
      if (!renderer) return;
      renderer.cam.showPristinePeek = !renderer.cam.showPristinePeek;
      if (renderer.cam.showPristinePeek) session.usedPeek = true;
      peekBtn.classList.toggle('is-active', renderer.cam.showPristinePeek);
      renderer.drawFrame();
    });
    lightRow.appendChild(peekBtn);

    var labelsBtn = el('button', 'p3d-mini-btn', '🏷️ Labels (A)');
    labelsBtn.id = 'p3dLabelsBtn';
    labelsBtn.type = 'button';
    labelsBtn.addEventListener('click', function () {
      if (!renderer) return;
      session.showLabels = !session.showLabels;
      renderer.cam.showLabels = session.showLabels;
      labelsBtn.classList.toggle('is-active', session.showLabels);
      renderer.drawFrame();
    });
    lightRow.appendChild(labelsBtn);

    var loupeBtn = el('button', 'p3d-mini-btn', '🔍 2.5× Loupe (Z)');
    loupeBtn.id = 'p3dLoupeBtn';
    loupeBtn.type = 'button';
    loupeBtn.addEventListener('click', function () {
      if (!renderer) return;
      renderer.cam.loupeEnabled = !renderer.cam.loupeEnabled;
      loupeBtn.classList.toggle('is-active', renderer.cam.loupeEnabled);
      renderer.drawFrame();
    });
    lightRow.appendChild(loupeBtn);

    var compareBtn = el('button', 'p3d-mini-btn', '⚖️ Split Compare (C)');
    compareBtn.id = 'p3dCompareBtn';
    compareBtn.type = 'button';
    compareBtn.addEventListener('click', function () {
      if (!renderer) return;
      renderer.cam.compareSplit = !renderer.cam.compareSplit;
      if (renderer.cam.compareSplit) session.usedPeek = true;
      compareBtn.classList.toggle('is-active', renderer.cam.compareSplit);
      renderer.drawFrame();
    });
    lightRow.appendChild(compareBtn);

    var sweepBtn = el('button', 'p3d-mini-btn', '💫 Auto Sweep');
    sweepBtn.id = 'p3dSweepBtn';
    sweepBtn.type = 'button';
    sweepBtn.addEventListener('click', function () {
      if (!renderer) return;
      var next = !renderer.cam.lightSweep;
      renderer.setLightSweep(next);
      sweepBtn.classList.toggle('is-active', next);
    });
    lightRow.appendChild(sweepBtn);

    var RENDER_MODE_KEY = 'dla_precap_render_mode_v2';
    var webglRenderer = null;
    var webglActive = false;
    var webglAvailable = Boolean(root && root.Precap3dWebGL && typeof root.Precap3dWebGL.isSupported === 'function' && root.Precap3dWebGL.isSupported());

    var webglBtn = el('button', 'p3d-mini-btn', '⚡ WebGL PBR');
    webglBtn.id = 'p3dWebglBtn';
    webglBtn.type = 'button';
    webglBtn.title = webglAvailable
      ? 'Toggle real-time Three.js PBR WebGL renderer (2D Canvas fallback)'
      : 'WebGL unavailable in this browser — using 2D Canvas renderer';
    if (!webglAvailable) webglBtn.disabled = true;

    function setWebglMode(enable) {
      if (enable && !webglAvailable) enable = false;
      if (enable && !webglRenderer && root.Precap3dWebGL && typeof root.Precap3dWebGL.createPrecapWebGLRenderer === 'function') {
        webglRenderer = root.Precap3dWebGL.createPrecapWebGLRenderer(webglCanvas);
        if (webglRenderer && typeof webglRenderer.setContextLostHandler === 'function') {
          webglRenderer.setContextLostHandler(function (lost) {
            if (lost) {
              setWebglMode(false);
              if (webglBtn) webglBtn.title = 'WebGL context lost — using 2D Canvas fallback';
            }
          });
        }
      }
      webglActive = Boolean(enable && webglRenderer);
      webglCanvas.hidden = !webglActive;
      hudCanvas.hidden = !webglActive;
      if (!webglActive) webglCanvas.style.filter = '';
      canvasWrap.classList.toggle('is-webgl', webglActive);
      webglBtn.classList.toggle('is-active', webglActive);
      webglBtn.textContent = webglActive ? '⚡ WebGL PBR: ON' : '⚡ WebGL PBR';
      try {
        if (root.localStorage) root.localStorage.setItem(RENDER_MODE_KEY, webglActive ? 'webgl' : '2d');
      } catch (_e) { /* ignore storage errors */ }
      if (renderer) renderer.drawFrame();
    }

    webglBtn.addEventListener('click', function () {
      setWebglMode(!webglActive);
    });
    lightRow.appendChild(webglBtn);

    var retSel = document.createElement('select');
    retSel.id = 'p3dReticleSelect';
    retSel.className = 'p3d-dock-select';
    retSel.setAttribute('aria-label', 'Optical Graticule');
    [
      { v: 'crosshair', t: '⊕ Crosshair' },
      { v: 'ball_gauge', t: '◎ 2D–5D Ball Gauge' },
      { v: 'pitch_grid', t: '▦ 25µm Pitch Grid' },
      { v: 'off', t: '○ Graticule Off' }
    ].forEach(function (o) {
      var op = document.createElement('option');
      op.value = o.v;
      op.textContent = o.t;
      retSel.appendChild(op);
    });
    retSel.addEventListener('change', function () {
      if (!renderer) return;
      renderer.cam.reticleMode = retSel.value;
      renderer.drawFrame();
    });
    lightRow.appendChild(retSel);

    var focusWrap = el('label', 'p3d-slider-wrap');
    focusWrap.appendChild(el('span', null, 'Z-Focus'));
    var focusSlider = document.createElement('input');
    focusSlider.id = 'p3dFocusSlider';
    focusSlider.type = 'range';
    focusSlider.min = '0';
    focusSlider.max = '36';
    focusSlider.value = '14';
    focusSlider.addEventListener('input', function () {
      if (!renderer) return;
      renderer.cam.autoFocus = false;
      renderer.cam.focusZ = Number(focusSlider.value) || 0;
      afBtn.classList.remove('is-active');
      renderer.drawFrame();
    });
    focusWrap.appendChild(focusSlider);
    lightRow.appendChild(focusWrap);
    var expWrap = el('label', 'p3d-slider-wrap');
    expWrap.appendChild(el('span', null, 'Exp'));
    var expSlider = document.createElement('input');
    expSlider.id = 'p3dExposureSlider';
    expSlider.type = 'range';
    expSlider.min = '0.65';
    expSlider.max = '1.35';
    expSlider.step = '0.05';
    expSlider.value = '0.95';
    expSlider.addEventListener('input', function () {
      if (webglRenderer && typeof webglRenderer.setExposure === 'function') {
        webglRenderer.setExposure(Number(expSlider.value));
        if (webglActive && renderer) renderer.drawFrame();
      }
    });
    expWrap.appendChild(expSlider);
    lightRow.appendChild(expWrap);

    var afBtn = el('button', 'p3d-mini-btn is-active', '🎯 AF');
    afBtn.id = 'p3dAutoFocusBtn';
    afBtn.type = 'button';
    afBtn.addEventListener('click', function () {
      if (!renderer) return;
      renderer.cam.autoFocus = !renderer.cam.autoFocus;
      afBtn.classList.toggle('is-active', renderer.cam.autoFocus);
      renderer.drawFrame();
    });
    lightRow.appendChild(afBtn);

    var snapBtn = el('button', 'p3d-mini-btn', '📷 Snapshot PNG');
    snapBtn.id = 'p3dSnapBtn';
    snapBtn.type = 'button';
    snapBtn.addEventListener('click', function () {
      if (!canvasEl) return;
      try {
        var url;
        if (webglActive && webglCanvas && hudCanvas) {
          var outC = document.createElement('canvas');
          outC.width = webglCanvas.width;
          outC.height = webglCanvas.height;
          var oCtx = outC.getContext('2d');
          oCtx.drawImage(webglCanvas, 0, 0, outC.width, outC.height);
          oCtx.drawImage(hudCanvas, 0, 0, outC.width, outC.height);
          url = outC.toDataURL('image/png');
        } else {
          url = canvasEl.toDataURL('image/png');
        }
        var a = document.createElement('a');
        a.href = url;
        a.download = (session.unit ? session.unit.serial : 'precap-3d') + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch (e) {}
    });
    lightRow.appendChild(snapBtn);

    var varyBtn = el('button', 'p3d-mini-btn', '🎲 Vary Appearance');
    varyBtn.id = 'p3dVaryLookBtn';
    varyBtn.type = 'button';
    varyBtn.addEventListener('click', function () {
      if (!session.unit || typeof Data.generateVisualProfile !== 'function') return;
      session.unit.visualProfile = Data.generateVisualProfile(
        session.unit.commodityId,
        session.unit.hybridConfigId,
        session.unit.tier,
        session.subtlety
      );
      if (renderer) renderer.drawFrame();
      playCleanroomSfx('click', simState.soundEnabled);
    });
    lightRow.appendChild(varyBtn);

    var expLogBtn = el('button', 'p3d-mini-btn', '📄 Export Lot Log');
    expLogBtn.id = 'p3dExportLogBtn';
    expLogBtn.type = 'button';
    expLogBtn.addEventListener('click', function () {
      if (typeof Data.buildLotTravelerMarkdown !== 'function') return;
      var md = Data.buildLotTravelerMarkdown(session.history, {
        callsign: simState.lastCallsign,
        tier: session.tier,
        mode: session.mode,
        score: session.score
      });
      if (simState && simState.categoryStats) {
        md += '\n\n## Per-Category Accuracy\n';
        Object.keys(simState.categoryStats).forEach(function (ck) {
          var st = simState.categoryStats[ck];
          if (st && st.total) md += '- **' + ck + ':** ' + Math.round((st.correct / st.total) * 100) + '% (' + st.correct + '/' + st.total + ')\n';
        });
      }
      if (webglActive && webglCanvas) {
        md += '\n\n_Rendered via WebGL PBR (use Snapshot PNG button to attach viewport image)._\n';
      }
      try {
        var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'precap-lot-traveler.md';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      } catch (e) {}
    });
    lightRow.appendChild(expLogBtn);
    dock.appendChild(lightRow);

    var zoneRow = el('div', 'p3d-zone-row');
    zoneRow.id = 'p3dZoneRow';
    dock.appendChild(zoneRow);

    function renderZonesUi() {
      if (!zoneRow || !session.unit || typeof Data.getCommodityZones !== 'function') return;
      zoneRow.replaceChildren();
      zoneRow.appendChild(el('span', 'p3d-dock-lbl', 'Inspect Zone:'));
      Data.getCommodityZones(session.unit.commodityId, session.unit.hybridConfigId).forEach(function (z) {
        var zb = el('button', 'p3d-zone-btn', z.label);
        zb.type = 'button';
        zb.setAttribute('data-zone-id', z.id);
        zb.addEventListener('click', function () {
          if (!renderer) return;
          renderer.focusOn({ x: z.x, y: z.y, z: z.z }, z.zoneMag, z.zoneTilt);
          updateHudBar();
          checkScanDiscipline();
        });
        zoneRow.appendChild(zb);
      });
    }

    dock.appendChild(el('p', 'p3d-controls-hint', 'Controls: Click Part to Cite Defect · Drag Orbit · Shift+Drag Pan · Scroll/1–5 Zoom · T/O/L Tilt · (P) Pin · (M) Caliper · (A) Labels · (Z) Loupe · (C) Split'));
    stageCol.appendChild(dock);

    layout.appendChild(stageCol);
    layout.appendChild(consoleCol);
    container.appendChild(layout);

    renderer = createPrecap3dRenderer(canvasEl);
    if (typeof ResizeObserver === 'function' && canvasWrap) {
      try {
        var ro = new ResizeObserver(function () {
          if (webglRenderer && typeof webglRenderer.refreshPixelRatio === 'function') webglRenderer.refreshPixelRatio();
          if (webglActive && renderer) renderer.drawFrame();
        });
        ro.observe(canvasWrap);
      } catch (_roErr) {}
    }
    var _origDrawFrame = renderer && typeof renderer.drawFrame === 'function' ? renderer.drawFrame.bind(renderer) : null;
    if (_origDrawFrame) {
      function drawWebglHud() {
        if (!webglActive || !hudCanvas || !renderer) return;
        var ctx = hudCanvas.getContext('2d');
        if (!ctx) return;
        var W = LOGICAL_W, H = LOGICAL_H;
        ctx.clearRect(0, 0, W, H);
        var cam = renderer.cam;

        // True Z-Focus optical depth-of-field blur cue when manually defocused off the nominal die/loop plane
        var blurPx = 0;
        if (!cam.autoFocus) {
          var dz = Math.max(0, Math.abs((cam.focusZ || 14) - 12.5) - 3.0);
          blurPx = Math.min(3.5, dz * 0.18);
          if (dz > 0) {
            var blurAlpha = Math.min(0.24, dz * 0.012);
            var fg = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.16, W * 0.5, H * 0.5, W * 0.62);
            fg.addColorStop(0, 'rgba(9,14,26,0)');
            fg.addColorStop(1, 'rgba(9,14,26,' + blurAlpha.toFixed(3) + ')');
            ctx.fillStyle = fg;
            ctx.fillRect(0, 0, W, H);
          }
        }
        webglCanvas.style.filter = blurPx > 0.05 ? ('blur(' + blurPx.toFixed(2) + 'px)') : '';

        // Optical graticule / reticle
        var ret = cam.reticleMode || 'crosshair';
        if (ret === 'crosshair') {
          ctx.strokeStyle = 'rgba(56,189,248,0.38)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(W * 0.5 - 24, H * 0.5); ctx.lineTo(W * 0.5 - 6, H * 0.5);
          ctx.moveTo(W * 0.5 + 6, H * 0.5); ctx.lineTo(W * 0.5 + 24, H * 0.5);
          ctx.moveTo(W * 0.5, H * 0.5 - 24); ctx.lineTo(W * 0.5, H * 0.5 - 6);
          ctx.moveTo(W * 0.5, H * 0.5 + 6); ctx.lineTo(W * 0.5, H * 0.5 + 24);
          ctx.stroke();
        } else if (ret === 'ball_gauge') {
          [16, 26, 38].forEach(function (r, idx) {
            ctx.strokeStyle = idx === 1 ? 'rgba(52,211,153,0.48)' : 'rgba(251,191,36,0.42)';
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(W * 0.5, H * 0.5, r, 0, Math.PI * 2); ctx.stroke();
          });
        } else if (ret === 'pitch_grid') {
          ctx.strokeStyle = 'rgba(56,189,248,0.16)';
          ctx.lineWidth = 1;
          var step = Math.max(18, Math.round(32 * Math.max(0.6, (cam.mag || 30) / 30)));
          ctx.beginPath();
          for (var gx = W * 0.5 % step; gx < W; gx += step) { ctx.moveTo(gx, 0); ctx.lineTo(gx, H); }
          for (var gy = H * 0.5 % step; gy < H; gy += step) { ctx.moveTo(0, gy); ctx.lineTo(W, gy); }
          ctx.stroke();
        }

        // Camera-calibrated scale bar (bottom-left) locked to WebGL FOV/distance
        var pxPerW = (webglRenderer && typeof webglRenderer.getScalePxPerWorld === 'function')
          ? webglRenderer.getScalePxPerWorld(cam) : (2.8 * ((cam.mag || 30) / 30));
        var pxPerMil = pxPerW / 0.28; // matches caliper conversion
        var milSteps = [1, 2, 5, 10, 20, 50];
        var milVal = 10;
        for (var ms = 0; ms < milSteps.length; ms += 1) {
          if (milSteps[ms] * pxPerMil >= 52) { milVal = milSteps[ms]; break; }
        }
        var barPx = Math.max(40, Math.min(180, Math.round(milVal * pxPerMil)));
        var umVal = Math.round(milVal * 25.4);
        ctx.fillStyle = 'rgba(2,6,23,0.68)';
        ctx.fillRect(16, H - 36, barPx + 18, 22);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(25, H - 22); ctx.lineTo(25 + barPx, H - 22);
        ctx.moveTo(25, H - 26); ctx.lineTo(25, H - 18);
        ctx.moveTo(25 + barPx, H - 26); ctx.lineTo(25 + barPx, H - 18);
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 10.5px ui-monospace, monospace';
        ctx.fillText(milVal + ' mil (' + umVal + ' \u00b5m)', 25, H - 28);
        // Z-Focus optical plane readout chip (bottom-right)
        var fz = Math.round(cam.focusZ || 14);
        var fLbl = fz <= 6 ? 'Floor ' + fz + ' \u00b5m' : (fz <= 16 ? 'Die ' + fz + ' \u00b5m' : 'Loop ' + fz + ' \u00b5m');
        var fTag = (cam.autoFocus ? 'AF · ' : 'Z · ') + fLbl;
        ctx.fillStyle = 'rgba(2,6,23,0.68)';
        ctx.fillRect(W - 118, H - 36, 102, 22);
        ctx.fillStyle = cam.autoFocus ? '#7dd3fc' : '#fde68a';
        ctx.font = 'bold 10.5px ui-monospace, monospace';
        ctx.fillText(fTag, W - 110, H - 21);
        var zFrac = Math.max(0, Math.min(1, fz / 36));
        ctx.fillStyle = 'rgba(148,163,184,0.35)';
        ctx.fillRect(W - 110, H - 17, 86, 2.5);
        ctx.fillStyle = cam.autoFocus ? '#38bdf8' : '#fbbf24';
        ctx.fillRect(W - 110 + zFrac * 78, H - 18, 8, 4.5);

        // Component Labels (A)
        if (cam.showLabels && session.unit) {
          var comm = session.unit.commodityId || 'monolithic';
          var lbls = comm === 'oscillator' ? [['IC Die', -58, 0, 14], ['Quartz Blank', 35, 0, 22], ['MLCC', -58, 56, 16]]
            : comm === 'discrete' ? [['Power MOSFET', 0, 2, 16], ['Hermetic Posts', 0, -76, 14]]
              : comm === 'hybrid' ? [['ASIC Die', -56, -18, 16], ['Driver Die', 52, -18, 16], ['MLCC', 38, 56, 16]]
                : [['VLSI Die', 0, 0, 14], ['Seal Ring', 112, -20, 30], ['Bond Shelf', -90, 0, 12]];
          lbls.forEach(function (lb) {
            var p = renderer.project ? renderer.project(lb[1], lb[2], lb[3], W, H) : null;
            if (!p) return;
            ctx.font = 'bold 10.5px system-ui, sans-serif';
            var tw = ctx.measureText(lb[0]).width + 12;
            ctx.fillStyle = 'rgba(2,6,23,0.78)';
            ctx.fillRect(p.x - tw * 0.5, p.y - 10, tw, 18);
            ctx.strokeStyle = 'rgba(56,189,248,0.6)';
            ctx.lineWidth = 1;
            ctx.strokeRect(p.x - tw * 0.5, p.y - 10, tw, 18);
            ctx.fillStyle = '#e0f2fe';
            ctx.fillText(lb[0], p.x - tw * 0.5 + 6, p.y + 3);
          });
        }

        // User Pins (P)
        if (session.pins && session.pins.length && renderer.project) {
          session.pins.forEach(function (pn, idx) {
            var p = renderer.project(pn.x, pn.y, pn.z || 12, W, H);
            ctx.strokeStyle = '#fb7185';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = '#fb7185';
            ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill();
            ctx.font = 'bold 10px system-ui, sans-serif';
            ctx.fillText('P' + (idx + 1), p.x + 12, p.y - 4);
          });
        }

        // Caliper Measurement Line (M)
        if (session.caliperPts && session.caliperPts.length > 0 && renderer.project) {
          var pA = renderer.project(session.caliperPts[0].x, session.caliperPts[0].y, session.caliperPts[0].z || 12, W, H);
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath(); ctx.arc(pA.x, pA.y, 4, 0, Math.PI * 2); ctx.fill();
          if (session.caliperPts.length >= 2) {
            var c1 = session.caliperPts[0], c2 = session.caliperPts[1];
            var pB = renderer.project(c2.x, c2.y, c2.z || 12, W, H);
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
            ctx.beginPath(); ctx.arc(pB.x, pB.y, 4, 0, Math.PI * 2); ctx.fill();
            var dMil = (Math.hypot(c2.x - c1.x, c2.y - c1.y) * 0.28).toFixed(1);
            var dUm = Math.round(Number(dMil) * 25.4);
            var mx = (pA.x + pB.x) * 0.5, my = (pA.y + pB.y) * 0.5 - 8;
            ctx.fillStyle = 'rgba(2,6,23,0.85)';
            ctx.fillRect(mx - 54, my - 11, 122, 17);
            ctx.fillStyle = '#fde68a';
            ctx.font = 'bold 10px ui-monospace, monospace';
            var dRatio = (Number(dMil) / 1.0).toFixed(1);
            ctx.fillText(dMil + 'm / ' + dUm + '\u00b5m (' + dRatio + 'D)', mx - 46, my + 1);
          }
        }

        // Numbered Defect View callout badges (D1, D2, ...) matching debrief list
        if (cam.revealDefects && !cam.showPristinePeek && session.unit && session.unit.defects && session.unit.defects.length) {
          session.unit.defects.forEach(function (dd, di) {
            var wp = dd.worldPos || { x: 0, y: 0, z: 12 };
            var pt = (webglRenderer && typeof webglRenderer.projectWorld === 'function')
              ? webglRenderer.projectWorld(wp.x, wp.y, (wp.z || 10) + 3, W, H)
              : (renderer.project ? renderer.project(wp.x, wp.y, (wp.z || 10) + 3, W, H) : null);
            if (!pt) return;
            var tag = 'D' + (di + 1);
            ctx.fillStyle = 'rgba(190,18,60,0.92)';
            ctx.beginPath(); ctx.arc(pt.x + 14, pt.y - 14, 9.5, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#ffe4e6';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 9.5px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tag, pt.x + 14, pt.y - 14);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'alphabetic';
          });
        }

        // Split Compare badge when enabled
        if (cam.compareSplit) {
          var sx = Math.round(clamp(cam.splitRatio || 0.5, 0.1, 0.9) * W);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke();
          ctx.fillStyle = 'rgba(2,6,23,0.8)';
          ctx.fillRect(14, 14, 134, 20);
          ctx.fillStyle = '#fb7185';
          ctx.font = 'bold 10px system-ui, sans-serif';
          ctx.fillText('UNIT UNDER TEST', 22, 28);
          ctx.fillStyle = 'rgba(2,6,23,0.8)';
          ctx.fillRect(W - 156, 14, 142, 20);
          ctx.fillStyle = '#34d399';
          ctx.fillText('PRISTINE REF (HOLD)', W - 148, 28);
        }

        // Subtle hover-zone highlight ring before clicking to cite a defect
        if (lastMouseHud && !cam.loupeEnabled && renderer.screenToWorldZ && typeof classifyInspectionZone === 'function' && session.unit) {
          var hz3 = (webglRenderer && typeof webglRenderer.hitTestZone === 'function')
            ? webglRenderer.hitTestZone(session.unit, lastMouseHud.x, lastMouseHud.y, W, H) : null;
          var hwp = renderer.screenToWorldZ(lastMouseHud.x, lastMouseHud.y, 12);
          if (hz3 || (hwp && Math.abs(hwp.x) < 160 && Math.abs(hwp.y) < 140)) {
            var hz = hz3 || classifyInspectionZone(session.unit, hwp);
            if (hz && hz.label) {
              if (!session.seenZones) session.seenZones = { overview: true };
              if (hz.label.indexOf('Bond') !== -1 || hz.label.indexOf('Wire') !== -1) session.seenZones.bonds = true;
              else if (hz.label.indexOf('Die') !== -1) session.seenZones.die = true;
              else if (hz.label.indexOf('Seal') !== -1 || hz.label.indexOf('Cavity') !== -1) session.seenZones.seal = true;
              ctx.strokeStyle = 'rgba(56,189,248,0.52)';
              ctx.lineWidth = 1.4;
              ctx.beginPath(); ctx.arc(lastMouseHud.x, lastMouseHud.y, 14, 0, Math.PI * 2); ctx.stroke();
              ctx.font = 'bold 9.5px system-ui, sans-serif';
              var htw = ctx.measureText(hz.label).width + 10;
              var hlx = Math.min(W - htw - 6, lastMouseHud.x + 16);
              var hly = Math.max(18, lastMouseHud.y - 12);
              ctx.fillStyle = 'rgba(2,6,23,0.72)';
              ctx.fillRect(hlx, hly - 10, htw, 16);
              ctx.fillStyle = '#bae6fd';
              ctx.fillText(hz.label, hlx + 5, hly + 1);
            }
          }
        }

        // Live 2.5x Optical Loupe sampling directly from #p3dWebglCanvas
        if (cam.loupeEnabled && lastMouseHud) {
          var lx = lastMouseHud.x, ly = lastMouseHud.y, rL = 62;
          var srcX = (lx / W) * webglCanvas.width, srcY = (ly / H) * webglCanvas.height;
          var sR = (rL / 2.5) * (webglCanvas.width / W);
          ctx.save();
          ctx.beginPath(); ctx.arc(lx, ly, rL, 0, Math.PI * 2); ctx.clip();
          ctx.drawImage(webglCanvas, srcX - sR, srcY - sR, sR * 2, sR * 2, lx - rL, ly - rL, rL * 2, rL * 2);
          ctx.restore();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.arc(lx, ly, rL, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = 'rgba(2,6,23,0.8)';
          ctx.fillRect(lx - 20, ly + rL - 18, 40, 14);
          ctx.fillStyle = '#e0f2fe';
          ctx.font = 'bold 9.5px ui-monospace, monospace';
          ctx.fillText('2.5\u00d7', lx - 12, ly + rL - 8);
        }
      }
      renderer.drawFrame = function () {
        _origDrawFrame();
        if (webglActive && webglRenderer && session.unit) {
          webglRenderer.render(session.unit, renderer.cam);
          drawWebglHud();
          if (renderer.cam.revealDefects && !webglPulseRaf && root && typeof root.requestAnimationFrame === 'function') {
            webglPulseRaf = root.requestAnimationFrame(function tickCallout() {
              webglPulseRaf = 0;
              if (!webglActive || !webglRenderer || !renderer || !renderer.cam.revealDefects) return;
              webglRenderer.render(session.unit, renderer.cam);
              drawWebglHud();
              webglPulseRaf = root.requestAnimationFrame(tickCallout);
            });
          }
        }
      };
    }
    try {
      var savedMode = root.localStorage ? root.localStorage.getItem(RENDER_MODE_KEY) : null;
      if (webglAvailable && savedMode !== '2d') {
        setWebglMode(true);
      }
    } catch (_e) { /* ignore storage errors */ }
    var dragging = false;
    var dragPan = false;
    var splitDrag = false;
    var movedDist = 0;
    var lastX = 0;
    var lastY = 0;

    canvasEl.addEventListener('mousedown', function (e) {
      var rect = canvasEl.getBoundingClientRect();
      var sx = (e.clientX - rect.left) * (LOGICAL_W / Math.max(1, rect.width));
      if (renderer && renderer.cam.compareSplit) {
        var splitPx = renderer.cam.splitRatio * LOGICAL_W;
        if (Math.abs(sx - splitPx) <= 18) {
          splitDrag = true;
          dragging = true;
          movedDist = 0;
          lastX = e.clientX;
          lastY = e.clientY;
          return;
        }
      }
      splitDrag = false;
      dragging = true;
      dragPan = e.shiftKey || e.button === 2;
      movedDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    });

    canvasEl.addEventListener('mousemove', function (e) {
      if (!renderer) return;
      var rect = canvasEl.getBoundingClientRect();
      var sx = (e.clientX - rect.left) * (LOGICAL_W / Math.max(1, rect.width));
      var sy = (e.clientY - rect.top) * (LOGICAL_H / Math.max(1, rect.height));
      lastMouseHud = { x: sx, y: sy };
      renderer.setMousePos({ x: sx, y: sy });
      if (webglActive && !hudMoveRaf && root && typeof root.requestAnimationFrame === 'function') {
        hudMoveRaf = root.requestAnimationFrame(function () {
          hudMoveRaf = 0;
          drawWebglHud();
        });
      }
    });

    // Touch / mobile navigation: 1-finger orbit, 2-finger pan + pinch-to-zoom
    var touchState = { active: false, mode: '', lastX: 0, lastY: 0, lastDist: 0, lastMag: 30 };
    canvasEl.addEventListener('touchstart', function (e) {
      if (!renderer || !e.touches || !e.touches.length) return;
      renderer.cancelAnim();
      touchState.active = true;
      if (e.touches.length === 1) {
        touchState.mode = 'orbit';
        touchState.lastX = e.touches[0].clientX;
        touchState.lastY = e.touches[0].clientY;
      } else {
        touchState.mode = 'pinch';
        var t0 = e.touches[0], t1 = e.touches[1];
        touchState.lastX = (t0.clientX + t1.clientX) * 0.5;
        touchState.lastY = (t0.clientY + t1.clientY) * 0.5;
        touchState.lastDist = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
        touchState.lastMag = renderer.cam.mag || 30;
      }
      e.preventDefault();
    }, { passive: false });
    canvasEl.addEventListener('touchmove', function (e) {
      if (!touchState.active || !renderer || !e.touches || !e.touches.length) return;
      if (e.touches.length === 1 && touchState.mode === 'orbit') {
        var dx = e.touches[0].clientX - touchState.lastX;
        var dy = e.touches[0].clientY - touchState.lastY;
        touchState.lastX = e.touches[0].clientX;
        touchState.lastY = e.touches[0].clientY;
        renderer.cam.yawDeg = (renderer.cam.yawDeg + dx * 0.48) % 360;
        renderer.cam.tiltDeg = clamp(renderer.cam.tiltDeg + dy * 0.36, 0, 70);
      } else if (e.touches.length >= 2) {
        var a = e.touches[0], b = e.touches[1];
        var mx = (a.clientX + b.clientX) * 0.5, my = (a.clientY + b.clientY) * 0.5;
        var dist = Math.max(10, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY));
        var sc = (Math.min(LOGICAL_W, LOGICAL_H) / 310) * (renderer.cam.mag / 30);
        renderer.cam.panX += (mx - touchState.lastX) / Math.max(0.5, sc);
        renderer.cam.panY += (my - touchState.lastY) / Math.max(0.5, sc);
        renderer.cam.mag = clamp(touchState.lastMag * (dist / touchState.lastDist), 10, 200);
        touchState.lastX = mx;
        touchState.lastY = my;
      }
      renderer.drawFrame();
      updateHudBar();
      checkScanDiscipline();
      e.preventDefault();
    }, { passive: false });
    canvasEl.addEventListener('touchend', function () { touchState.active = false; touchState.mode = ''; });

    canvasEl.addEventListener('mouseleave', function () {
      lastMouseHud = null;
      if (renderer) renderer.setMousePos(null);
    });

    root.addEventListener('mousemove', function (e) {
      if (!dragging || !renderer) return;
      renderer.cancelAnim();
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      movedDist += Math.abs(dx) + Math.abs(dy);
      lastX = e.clientX;
      lastY = e.clientY;
      if (splitDrag) {
        var rect = canvasEl.getBoundingClientRect();
        var sx = (e.clientX - rect.left) * (LOGICAL_W / Math.max(1, rect.width));
        renderer.cam.splitRatio = clamp(sx / LOGICAL_W, 0.1, 0.9);
        renderer.drawFrame();
        return;
      }
      if (dragPan) {
        var sc = (Math.min(LOGICAL_W, LOGICAL_H) / 310) * (renderer.cam.mag / 30);
        renderer.cam.panX += dx / Math.max(0.5, sc);
        renderer.cam.panY += dy / Math.max(0.5, sc);
      } else {
        renderer.cam.yawDeg = (renderer.cam.yawDeg + dx * 0.45) % 360;
        renderer.cam.tiltDeg = clamp(renderer.cam.tiltDeg + dy * 0.35, 0, 70);
      }
      renderer.drawFrame();
      updateHudBar();
      checkScanDiscipline();
    });

    var ctxMenuEl = null;

    function closeDefectContextMenu() {
      if (ctxMenuEl && ctxMenuEl.parentNode) {
        ctxMenuEl.parentNode.removeChild(ctxMenuEl);
      }
      ctxMenuEl = null;
    }

    function classifyInspectionZone(unit, wp) {
      if (!unit) return { label: 'Inspection Stage', defects: [] };
      var commId = unit.commodityId || 'monolithic';
      var commDefects = (typeof Data.getDefectsForCommodity === 'function')
        ? Data.getDefectsForCommodity(commId)
        : (Data.DEFECT_CATALOG || []);

      var zoneKey = 'cavity';
      var zoneLabel = 'Cavity Floor / Package';

      // 1. Check proximity to bond balls, landing posts, and wire loop midpoints
      var pairs = (typeof Data.getCommodityBondPairs === 'function')
        ? Data.getCommodityBondPairs(commId, unit.hybridConfigId)
        : [];
      var bestPadD = 999, bestPostD = 999, bestWireD = 999;
      pairs.forEach(function (p) {
        var dp = Math.hypot(wp.x - p.pad.x, wp.y - p.pad.y);
        if (dp < bestPadD) bestPadD = dp;
        var dq = Math.hypot(wp.x - p.post.x, wp.y - p.post.y);
        if (dq < bestPostD) bestPostD = dq;
        var mx = (p.pad.x + p.post.x) * 0.5;
        var my = (p.pad.y + p.post.y) * 0.5;
        var dw = Math.hypot(wp.x - mx, wp.y - my);
        if (dw < bestWireD) bestWireD = dw;
      });

      if (bestPadD <= 13) {
        zoneKey = 'bond_ball';
        zoneLabel = 'Bond Pad / Ball Zone';
      } else if (bestPostD <= 14) {
        zoneKey = 'bond_wedge';
        zoneLabel = 'Wedge / Landing Post';
      } else if (bestWireD <= 16) {
        zoneKey = 'wire_loop';
        zoneLabel = 'Wire Loop / Span';
      } else if (commId === 'oscillator') {
        if (Math.abs(wp.x) <= 68 && Math.abs(wp.y) <= 44) {
          zoneKey = 'crystal';
          zoneLabel = 'Quartz Blank / Mount Clips';
        } else {
          zoneKey = 'seal';
          zoneLabel = 'Package Seal / Cavity';
        }
      } else if (commId === 'discrete') {
        if (Math.abs(wp.x) <= 58 && Math.abs(wp.y) <= 44) {
          zoneKey = 'discrete_joint';
          zoneLabel = 'Die / Solder / Ribbon Joint';
        } else {
          zoneKey = 'seal';
          zoneLabel = 'Glass Seal / Staking / Leads';
        }
      } else {
        var ax = Math.abs(wp.x), ay = Math.abs(wp.y);
        var edgeX = commId === 'hybrid' ? 112 : 98;
        var edgeY = commId === 'hybrid' ? 92 : 98;
        if (ax >= edgeX || ay >= edgeY) {
          zoneKey = 'seal';
          zoneLabel = commId === 'hybrid' ? 'Seal Ring / Feedthroughs' : 'Seal Ring / Cavity Wall';
        } else if (ax <= 48 && ay <= 48) {
          zoneKey = 'die_surface';
          zoneLabel = 'Die Surface / Metallization';
        } else if (ax <= 62 && ay <= 62) {
          zoneKey = 'die_attach';
          zoneLabel = 'Die Edge / Attach Fillet';
        } else {
          zoneKey = commId === 'hybrid' ? 'substrate' : 'cavity';
          zoneLabel = commId === 'hybrid' ? 'Substrate / Passives / Trim' : 'Ceramic Shelf / Cavity Floor';
        }
      }

      var zoneRegex = {
        bond_ball: /ball|pad|rebond|probe|corrosion|golf|undersiz|skid|bond_on_die/,
        bond_wedge: /wedge|heel|pigtail|dog_ear|compound|missing|lifted|bond_on_die/,
        wire_loop: /wire|loop|sag|crossing|nick|taut|missing|lifted|ribbon/,
        die_surface: /scratch|bridg|passivation|oxide|pinhole|corrosion|metal|die_rot/,
        die_attach: /fillet|bleed|die_edge|crack|die_rot|void|eutectic/,
        seal: /seal|glass|meniscus|blister|staking|toroid|fod|fiber/,
        crystal: /crystal|quartz|clip|epoxy_bridg/,
        discrete_joint: /solder|dewet|ribbon|die_edge|scratch|crack|meniscus/,
        substrate: /substrate|passive|trim|resistor|void|solder|blister|fod|fiber/,
        cavity: /fod|fiber|seal|blister|void|fillet|bleed/
      };
      var re = zoneRegex[zoneKey] || /fod|crack/;
      var matched = [];
      var fallback = [];
      commDefects.forEach(function (d) {
        var hay = (d.id + ' ' + (d.shortName || '') + ' ' + (d.category || '')).toLowerCase();
        if (re.test(hay) || d.id === 'conductive_fod' || d.id === 'organic_fiber_fod') {
          matched.push(d);
        } else {
          fallback.push(d);
        }
      });
      var list = matched.length ? matched.slice(0, 10) : fallback.slice(0, 8);
      return { label: zoneLabel, defects: list };
    }

    function openDefectContextMenu(clientX, clientY, wp) {
      closeDefectContextMenu();
      if (!session.unit || !canvasWrap) return;
      var info = classifyInspectionZone(session.unit, wp);
      var wrapRect = canvasWrap.getBoundingClientRect();

      var menu = el('div', 'p3d-ctx-menu');
      menu.setAttribute('role', 'menu');
      menu.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
      menu.addEventListener('click', function (ev) { ev.stopPropagation(); });

      var head = el('div', 'p3d-ctx-head');
      var titleBox = el('div', null);
      titleBox.appendChild(el('div', 'p3d-ctx-title', info.label));
      titleBox.appendChild(el('div', 'p3d-ctx-coords', 'X:' + Math.round(wp.x) + ' Y:' + Math.round(wp.y) + ' · Click to cite'));
      head.appendChild(titleBox);
      var closeBtn = el('button', 'p3d-ctx-close', '✕');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', 'Close menu');
      closeBtn.addEventListener('click', closeDefectContextMenu);
      head.appendChild(closeBtn);
      menu.appendChild(head);

      var quick = el('div', 'p3d-ctx-quick');
      var passBtn = el('button', 'p3d-ctx-quick-btn is-pass', '✓ Area Clean');
      passBtn.type = 'button';
      passBtn.addEventListener('click', function () {
        playCleanroomSfx('click', simState.soundEnabled);
        closeDefectContextMenu();
      });
      var pinOnlyBtn = el('button', 'p3d-ctx-quick-btn is-pin', '📍 Pin Only');
      pinOnlyBtn.type = 'button';
      pinOnlyBtn.addEventListener('click', function () {
        session.pins.push(wp);
        renderer.setPins(session.pins);
        playCleanroomSfx('pin', simState.soundEnabled);
        closeDefectContextMenu();
        renderConsole();
      });
      quick.appendChild(passBtn);
      quick.appendChild(pinOnlyBtn);
      menu.appendChild(quick);

      var listEl = el('div', 'p3d-ctx-list');
      var zLblLow = String(info.label || '').toLowerCase();
      var sortedDefs = info.defects.slice().sort(function (a, b) {
        function score(dd) {
          var c = String(dd.category || '').toLowerCase();
          if ((zLblLow.indexOf('wire') !== -1 || zLblLow.indexOf('pad') !== -1 || zLblLow.indexOf('post') !== -1) && c.indexOf('wire') !== -1) return 0;
          if (zLblLow.indexOf('die') !== -1 && c.indexOf('die') !== -1) return 0;
          if (zLblLow.indexOf('quartz') !== -1 && c.indexOf('osc') !== -1) return 0;
          if ((zLblLow.indexOf('mlcc') !== -1 || zLblLow.indexOf('sub') !== -1) && c.indexOf('hybrid') !== -1) return 0;
          return 1;
        }
        return score(a) - score(b);
      });
      sortedDefs.forEach(function (d) {
        var isCited = session.selectedDefectIds.indexOf(d.id) !== -1;
        var item = el('button', 'p3d-ctx-item' + (isCited ? ' is-selected' : ''));
        item.type = 'button';
        item.setAttribute('role', 'menuitem');
        item.appendChild(el('span', null, d.icon || '⚠'));
        var txt = el('div', 'p3d-ctx-item-text');
        txt.appendChild(el('span', 'p3d-ctx-item-name', d.shortName || d.name));
        txt.appendChild(el('span', 'p3d-ctx-item-sub', d.clause || d.category || ''));
        item.appendChild(txt);
        if (isCited) {
          item.appendChild(el('span', 'p3d-ctx-item-badge', 'CITED'));
        }
        item.addEventListener('click', function () {
          var idx = session.selectedDefectIds.indexOf(d.id);
          if (idx === -1) {
            session.selectedDefectIds.push(d.id);
            var hasNearPin = session.pins.some(function (p) {
              return Math.hypot(p.x - wp.x, p.y - wp.y) < 10;
            });
            if (!hasNearPin) {
              session.pins.push(wp);
              renderer.setPins(session.pins);
            }
            playCleanroomSfx('pin', simState.soundEnabled);
          } else {
            session.selectedDefectIds.splice(idx, 1);
            playCleanroomSfx('click', simState.soundEnabled);
          }
          closeDefectContextMenu();
          renderConsole();
        });
        listEl.appendChild(item);
      });
      menu.appendChild(listEl);

      canvasWrap.appendChild(menu);
      var menuW = 274;
      var menuH = Math.min(320, menu.offsetHeight || 280);
      var rawX = clientX - wrapRect.left + 8;
      var rawY = clientY - wrapRect.top + 8;
      var left = clamp(rawX, 8, Math.max(8, wrapRect.width - menuW - 8));
      var top = clamp(rawY, 8, Math.max(8, wrapRect.height - menuH - 8));
      menu.style.left = Math.round(left) + 'px';
      menu.style.top = Math.round(top) + 'px';
      ctxMenuEl = menu;
    }

    root.addEventListener('mouseup', function (e) {
      if (!dragging) return;
      dragging = false;
      if (splitDrag) { splitDrag = false; return; }
      if (movedDist < 5 && !session.debrief) {
        var rect = canvasEl.getBoundingClientRect();
        var sx = (e.clientX - rect.left) * (LOGICAL_W / Math.max(1, rect.width));
        var sy = (e.clientY - rect.top) * (LOGICAL_H / Math.max(1, rect.height));
        var wp = renderer.screenToWorldZ(sx, sy, 12);
        if (session.measureMode) {
          if (session.caliperPts.length >= 2) session.caliperPts = [];
          var snap3 = (webglActive && webglRenderer && typeof webglRenderer.hitTestZone === 'function')
            ? webglRenderer.hitTestZone(session.unit, sx, sy, LOGICAL_W, LOGICAL_H) : null;
          session.caliperPts.push(snap3 ? { x: snap3.x, y: snap3.y, z: snap3.z } : wp);
          renderer.setCaliper(session.caliperPts);
          playCleanroomSfx('pin', simState.soundEnabled);
        } else if (session.pinMode || e.shiftKey) {
          session.pins.push(wp);
          renderer.setPins(session.pins);
          playCleanroomSfx('pin', simState.soundEnabled);
          renderConsole();
        } else if (session.unit && e.target === canvasEl) {
          var hit3 = (webglActive && webglRenderer && typeof webglRenderer.hitTestZone === 'function')
            ? webglRenderer.hitTestZone(session.unit, sx, sy, LOGICAL_W, LOGICAL_H) : null;
          openDefectContextMenu(e.clientX, e.clientY, hit3 ? { x: hit3.x, y: hit3.y, z: hit3.z } : wp);
        }
      } else if (movedDist >= 5) {
        closeDefectContextMenu();
      }
    });

    canvasEl.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (!renderer) return;
      closeDefectContextMenu();
      var factor = e.deltaY < 0 ? 1.15 : 0.87;
      renderer.cam.mag = Math.round(clamp(renderer.cam.mag * factor, 10, 200));
      renderer.drawFrame();
      updateHudBar();
      checkScanDiscipline();
    }, { passive: false });

    canvasEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    if (!document._p3dKeyBound) {
      document._p3dKeyBound = true;
      document.addEventListener('keydown', function (e) {
        if (!renderer) return;
        var tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        var k = String(e.key || '').toLowerCase();
        if (k === 'escape') { closeDefectContextMenu(); return; }
        var magMap = { '1': 10, '2': 30, '3': 60, '4': 100, '5': 200 };
        if (magMap[k]) {
          renderer.cam.mag = magMap[k];
          renderer.drawFrame();
          updateHudBar();
          checkScanDiscipline();
        } else if (k === 't') {
          if (renderer.focusOn) renderer.focusOn({ x: 0, y: 0, z: 10 }, renderer.cam.mag, 0); else { renderer.cam.tiltDeg = 0; renderer.cam.yawDeg = 0; renderer.drawFrame(); } updateHudBar(); checkScanDiscipline();
        } else if (k === 'o') {
          if (renderer.focusOn) renderer.focusOn({ x: 0, y: 0, z: 10 }, renderer.cam.mag, 45); else { renderer.cam.tiltDeg = 45; renderer.cam.yawDeg = -25; renderer.drawFrame(); } updateHudBar(); checkScanDiscipline();
        } else if (k === 'l') {
          if (renderer.focusOn) renderer.focusOn({ x: 0, y: 0, z: 10 }, renderer.cam.mag, 65); else { renderer.cam.tiltDeg = 65; renderer.cam.yawDeg = -18; renderer.drawFrame(); } updateHudBar(); checkScanDiscipline();
        } else if (k === 'r') {
          renderer.resetView(); updateHudBar();
        } else if ((k === '[' || k === ']') && session.debrief && session.unit && session.unit.defects && session.unit.defects.length) {
          var defsK = session.unit.defects;
          var curK = session.defectStepIdx || 0;
          session.defectStepIdx = k === ']' ? (curK + 1) % defsK.length : (curK - 1 + defsK.length) % defsK.length;
          var dk = defsK[session.defectStepIdx];
          renderer.focusOn(dk.worldPos, dk.idealMag || 110, dk.idealTilt || 28);
          updateHudBar();
        } else if (k === 'p') {
          pinToggleBtn.click();
        } else if (k === 'm') {
          measureBtn.click();
        } else if (k === 'a') {
          labelsBtn.click();
        } else if (k === 'z') {
          loupeBtn.click();
        } else if (k === 'c') {
          compareBtn.click();
        }
      });
    }

    function renderConsole() {
      consoleCol.replaceChildren();

      if (session.showCodex) {
        var cCard = el('div', 'p3d-panel');
        cCard.id = 'p3dCodexPanel';
        var cHead = el('div', 'p3d-panel-head');
        cHead.appendChild(el('h2', null, '📚 ' + Data.DEFECT_CATALOG.length + '-Defect MIL-STD 3D Visual Codex'));
        var backC = el('button', 'p3d-mini-btn', '← Back to Microscope');
        backC.type = 'button';
        backC.addEventListener('click', function () { session.showCodex = false; renderConsole(); });
        cHead.appendChild(backC);
        cCard.appendChild(cHead);

        var cCats = ['All'];
        Data.DEFECT_CATALOG.forEach(function (d) {
          if (cCats.indexOf(d.category) === -1) cCats.push(d.category);
        });
        var cBar = el('div', 'p3d-cat-pills');
        cCats.forEach(function (cat) {
          var cb = el('button', 'p3d-cat-pill' + (session.codexCat === cat ? ' is-active' : ''), cat);
          cb.type = 'button';
          cb.addEventListener('click', function () { session.codexCat = cat; renderConsole(); });
          cBar.appendChild(cb);
        });
        cCard.appendChild(cBar);

        var cList = el('div', 'p3d-codex-list');
        Data.DEFECT_CATALOG.forEach(function (d) {
          if (session.codexCat !== 'All' && d.category !== session.codexCat) return;
          var item = el('div', 'p3d-codex-item');
          var top = el('div', 'p3d-def-top');
          top.appendChild(el('strong', null, d.icon + ' ' + d.name));
          top.appendChild(el('span', 'p3d-def-clause', d.clause));
          item.appendChild(top);
          item.appendChild(el('div', 'p3d-def-cue', 'Threshold: ' + d.threshold + ' · Cue: ' + d.visualCue));
          var launchBtn = el('button', 'p3d-codex-launch', '🔬 ' + (d.idealMag || 100) + '× / ' + (d.idealTilt || 28) + '° · Load →');
          launchBtn.type = 'button';
          launchBtn.setAttribute('data-codex-launch', d.id);
          launchBtn.addEventListener('click', function () {
            session.mode = 'training';
            session.commodityFilter = d.commodities[0];
            session.forceState = 'defective';
            session.forcedDefectId = d.id;
            session.showCodex = false;
            spawnNextUnit(false);
            if (renderer && session.unit && session.unit.defects[0]) {
              var target = session.unit.defects[0];
              renderer.focusOn(target.worldPos, target.idealMag, target.idealTilt);
              updateHudBar();
            }
          });
          item.appendChild(launchBtn);
          cList.appendChild(item);
        });
        cCard.appendChild(cList);
        consoleCol.appendChild(cCard);
        return;
      }

      if (session.showBuilder) {
        var scCard = el('div', 'p3d-panel');
        scCard.id = 'p3dBuilderPanel';
        var scHead = el('div', 'p3d-panel-head');
        scHead.appendChild(el('h2', null, '🛠️ Custom Scenario Builder & Challenge Link'));
        var backBld = el('button', 'p3d-mini-btn', '← Back to Microscope');
        backBld.type = 'button';
        backBld.addEventListener('click', function () { session.showBuilder = false; renderConsole(); });
        scHead.appendChild(backBld);
        scCard.appendChild(scHead);

        var bc = session.builderCfg;
        var bGrid = el('div', 'p3d-builder-grid');

        var bCommL = el('label', 'p3d-field');
        bCommL.appendChild(el('span', null, 'Commodity'));
        var bCommS = document.createElement('select');
        bCommS.id = 'p3dBuilderCommSelect';
        Data.COMMODITIES.forEach(function (c) {
          var op = document.createElement('option');
          op.value = c.id; op.textContent = c.shortName;
          if (bc.commodityId === c.id) op.selected = true;
          bCommS.appendChild(op);
        });
        bCommS.addEventListener('change', function () {
          bc.commodityId = bCommS.value;
          var avail = Data.getDefectsForCommodity(bc.commodityId).map(function (d) { return d.id; });
          bc.defectIds = bc.defectIds.filter(function (id) { return avail.indexOf(id) !== -1; });
          renderConsole();
        });
        bCommL.appendChild(bCommS);
        bGrid.appendChild(bCommL);

        if (bc.commodityId === 'hybrid') {
          var bHcL = el('label', 'p3d-field');
          bHcL.appendChild(el('span', null, 'Hybrid Architecture'));
          var bHcS = document.createElement('select');
          Data.HYBRID_CONFIGS.forEach(function (hc) {
            var op = document.createElement('option');
            op.value = hc.id; op.textContent = hc.name;
            if (bc.hybridConfigId === hc.id) op.selected = true;
            bHcS.appendChild(op);
          });
          bHcS.addEventListener('change', function () { bc.hybridConfigId = bHcS.value; renderConsole(); });
          bHcL.appendChild(bHcS);
          bGrid.appendChild(bHcL);
        }

        var bTierL = el('label', 'p3d-field');
        bTierL.appendChild(el('span', null, 'Assurance Tier'));
        var bTierS = document.createElement('select');
        [{ v: 'space', t: 'Space (Cond A / K / S / JANS)' }, { v: 'mil', t: 'Military (Cond B / H / B / JANTXV)' }].forEach(function (o) {
          var op = document.createElement('option');
          op.value = o.v; op.textContent = o.t;
          if (bc.tier === o.v) op.selected = true;
          bTierS.appendChild(op);
        });
        bTierS.addEventListener('change', function () { bc.tier = bTierS.value; renderConsole(); });
        bTierL.appendChild(bTierS);
        bGrid.appendChild(bTierL);

        var bCosL = el('label', 'p3d-field');
        bCosL.appendChild(el('span', null, 'Cosmetic Trap (If 0 Defects)'));
        var bCosS = document.createElement('select');
        [{ v: '', t: 'None (Pure Golden Baseline)' }].concat(Data.getCosmeticAnomaliesForCommodity(bc.commodityId).map(function (c) { return { v: c.id, t: c.shortName }; })).forEach(function (o) {
          var op = document.createElement('option');
          op.value = o.v; op.textContent = o.t;
          if (bc.cosmeticId === o.v) op.selected = true;
          bCosS.appendChild(op);
        });
        bCosS.addEventListener('change', function () { bc.cosmeticId = bCosS.value; renderConsole(); });
        bCosL.appendChild(bCosS);
        bGrid.appendChild(bCosL);
        scCard.appendChild(bGrid);

        scCard.appendChild(el('p', 'p3d-subhead-sm', 'Select up to 3 Defects to Inject:'));
        var bDefList = el('div', 'p3d-codex-list');
        Data.getDefectsForCommodity(bc.commodityId).forEach(function (d) {
          var isC = bc.defectIds.indexOf(d.id) !== -1;
          var lbl = el('label', 'p3d-def-card' + (isC ? ' is-selected' : ''));
          var chk = document.createElement('input');
          chk.type = 'checkbox';
          chk.className = 'p3d-def-chk';
          chk.checked = isC;
          chk.addEventListener('change', function () {
            var idx = bc.defectIds.indexOf(d.id);
            if (chk.checked && idx === -1 && bc.defectIds.length < 3) bc.defectIds.push(d.id);
            else if (!chk.checked && idx !== -1) bc.defectIds.splice(idx, 1);
            else chk.checked = false;
            renderConsole();
          });
          lbl.appendChild(chk);
          var body = el('div', 'p3d-def-body');
          body.appendChild(el('strong', null, d.icon + ' ' + d.shortName));
          lbl.appendChild(body);
          bDefList.appendChild(lbl);
        });
        scCard.appendChild(bDefList);

        var hashStr = Data.encodeScenarioHash(bc);
        var baseHref = (root && root.location) ? root.location.href.split('#')[0] : 'precap-3d-sim.html';
        var fullUrl = baseHref + hashStr;
        var shareRow = el('div', 'p3d-share-row');
        var urlIn = document.createElement('input');
        urlIn.id = 'p3dShareUrlInput';
        urlIn.type = 'text';
        urlIn.readOnly = true;
        urlIn.value = fullUrl;
        shareRow.appendChild(urlIn);

        var copyB = el('button', 'p3d-mini-btn', '🔗 Copy Challenge Link');
        copyB.id = 'p3dCopyLinkBtn';
        copyB.type = 'button';
        copyB.addEventListener('click', function () {
          try {
            if (navigator && navigator.clipboard) navigator.clipboard.writeText(fullUrl);
            if (root && root.history && root.history.replaceState) root.history.replaceState(null, '', hashStr);
            copyB.textContent = '✓ Link Copied!';
          } catch (e) {}
        });
        shareRow.appendChild(copyB);
        scCard.appendChild(shareRow);

        var launchCustom = el('button', 'p3d-next-btn', '▶️ Launch Custom 3D Unit');
        launchCustom.id = 'p3dLaunchCustomBtn';
        launchCustom.type = 'button';
        launchCustom.addEventListener('click', function () {
          session.mode = 'training';
          session.commodityFilter = bc.commodityId;
          session.hybridConfigFilter = bc.hybridConfigId || 'random';
          session.tier = bc.tier;
          session.forceState = bc.defectIds.length ? 'defective' : (bc.cosmeticId ? 'cosmetic_trap' : 'pristine');
          session.forcedDefectId = bc.defectIds[0] || '';
          session.forcedDefectIds = bc.defectIds.length ? bc.defectIds.slice() : null;
          session.forcedCosmeticId = bc.cosmeticId || '';
          session.showBuilder = false;
          spawnNextUnit(true);
        });
        scCard.appendChild(launchCustom);
        consoleCol.appendChild(scCard);
        return;
      }

      if (session.showBoard) {
        var bCard = el('div', 'p3d-panel');
        var bHead = el('div', 'p3d-panel-head');
        bHead.appendChild(el('h2', null, '🏆 Pre-Cap Inspector Leaderboard'));
        var backB = el('button', 'p3d-mini-btn', '← Back to Microscope');
        backB.type = 'button';
        backB.addEventListener('click', function () { session.showBoard = false; renderConsole(); });
        bHead.appendChild(backB);
        bCard.appendChild(bHead);
        bCard.appendChild(el('p', 'p3d-muted', 'Lifetime: ' + simState.inspected + ' inspected · ' + simState.perfectCount + ' perfect · ' + simState.escapes + ' escapes · ' + simState.falseRejects + ' false rejects'));
        if (!simState.leaderboard.length) {
          bCard.appendChild(el('p', 'p3d-muted', 'Complete a 10-Unit Shift or Endless Gauntlet to post your score!'));
        } else {
          var tbl = el('table', 'p3d-table');
          var th = document.createElement('thead');
          var hr = document.createElement('tr');
          ['#', 'Callsign', 'Score', 'Catch %', 'Streak', 'Mode'].forEach(function (c) { hr.appendChild(el('th', null, c)); });
          th.appendChild(hr);
          tbl.appendChild(th);
          var tb = document.createElement('tbody');
          simState.leaderboard.forEach(function (r, idx) {
            var tr = document.createElement('tr');
            tr.appendChild(el('td', null, String(idx + 1)));
            tr.appendChild(el('td', null, r.callsign));
            tr.appendChild(el('td', 'is-gold', r.score.toLocaleString()));
            tr.appendChild(el('td', null, r.catchRate + '%'));
            tr.appendChild(el('td', null, '🔥 ' + r.maxStreak));
            tr.appendChild(el('td', null, r.mode));
            tb.appendChild(tr);
          });
          tbl.appendChild(tb);
          bCard.appendChild(tbl);
        }

        // Per-Category Blind-Spot Analytics + Drill Weakest Category
        if (simState.catStats && Object.keys(simState.catStats).length > 0) {
          var ana = el('div', 'p3d-cat-analytics');
          ana.id = 'p3dCatAnalytics';
          ana.appendChild(el('h3', 'p3d-subhead-sm', '📊 Defect Category Catch-Rate Analytics'));
          Object.keys(simState.catStats).forEach(function (cat) {
            var st = simState.catStats[cat];
            if (!st || !st.seen) return;
            var pct = Math.round((st.caught / st.seen) * 100);
            var row = el('div', 'p3d-cat-bar-row');
            var top = el('div', 'p3d-rank-top');
            top.appendChild(el('strong', null, cat));
            top.appendChild(el('span', null, st.caught + '/' + st.seen + ' (' + pct + '%)'));
            row.appendChild(top);
            var trk = el('div', 'p3d-cat-bar-track');
            var fl = el('div', 'p3d-cat-bar-fill');
            fl.style.width = pct + '%';
            trk.appendChild(fl);
            row.appendChild(trk);
            ana.appendChild(row);
          });
          var weak = typeof Data.getWeakestCategory === 'function' ? Data.getWeakestCategory(simState.catStats) : null;
          if (weak && weak.sampleDefectId) {
            var drillB = el('button', 'p3d-codex-launch', '🎯 Drill Weakest Category: ' + weak.category + ' (' + weak.rate + '%)');
            drillB.id = 'p3dDrillWeakBtn';
            drillB.type = 'button';
            drillB.addEventListener('click', function () {
              var dObj = Data.getDefectById(weak.sampleDefectId);
              if (!dObj) return;
              session.mode = 'training';
              session.commodityFilter = dObj.commodities[0];
              session.forceState = 'defective';
              session.forcedDefectId = dObj.id;
              session.showBoard = false;
              spawnNextUnit(false);
            });
            ana.appendChild(drillB);
          }
          bCard.appendChild(ana);
        }
        consoleCol.appendChild(bCard);
        return;
      }

      var cfgCard = el('div', 'p3d-panel');
      var modeRow = el('div', 'p3d-pill-row');
      [
        { id: 'training', lbl: '🔬 Training Lab' },
        { id: 'shift', lbl: '📋 10-Unit Shift' },
        { id: 'endless', lbl: '❤️ Endless Gauntlet' },
        { id: 'story', lbl: '🧪 Root-Cause Stories' }
      ].forEach(function (m) {
        var b = el('button', 'p3d-pill' + (session.mode === m.id ? ' is-active' : ''), m.lbl);
        b.type = 'button';
        b.setAttribute('data-sim-mode', m.id);
        b.addEventListener('click', function () { startNewSession(m.id); });
        modeRow.appendChild(b);
      });
      cfgCard.appendChild(modeRow);

      var selGrid = el('div', 'p3d-select-grid');
      var commLbl = el('label', 'p3d-field');
      commLbl.appendChild(el('span', null, 'Commodity'));
      var commSel = document.createElement('select');
      commSel.id = 'p3dCommoditySelect';
      [{ v: 'all', t: 'All 4 Commodities Mixed' }].concat(Data.COMMODITIES.map(function (c) { return { v: c.id, t: c.shortName }; })).forEach(function (o) {
        var op = document.createElement('option');
        op.value = o.v;
        op.textContent = o.t;
        if (session.commodityFilter === o.v) op.selected = true;
        commSel.appendChild(op);
      });
      commSel.addEventListener('change', function () {
        session.commodityFilter = commSel.value;
        session.forcedDefectId = '';
        spawnNextUnit(true);
      });
      commLbl.appendChild(commSel);
      selGrid.appendChild(commLbl);

      if ((session.commodityFilter === 'hybrid' || (session.unit && session.unit.commodityId === 'hybrid')) && Array.isArray(Data.HYBRID_CONFIGS)) {
        var hcLbl = el('label', 'p3d-field');
        hcLbl.appendChild(el('span', null, 'Hybrid Architecture'));
        var hcSel = document.createElement('select');
        hcSel.id = 'p3dHybridConfigSelect';
        [{ v: 'random', t: '🎲 Random (All 4 Hybrid Types)' }].concat(Data.HYBRID_CONFIGS.map(function (c) { return { v: c.id, t: c.name }; })).forEach(function (o) {
          var op = document.createElement('option');
          op.value = o.v;
          op.textContent = o.t;
          if (session.hybridConfigFilter === o.v) op.selected = true;
          hcSel.appendChild(op);
        });
        hcSel.addEventListener('change', function () {
          session.hybridConfigFilter = hcSel.value;
          spawnNextUnit(false);
        });
        hcLbl.appendChild(hcSel);
        selGrid.appendChild(hcLbl);
      }

      var tierLbl = el('label', 'p3d-field');
      tierLbl.appendChild(el('span', null, 'Assurance Tier'));
      var tierSel = document.createElement('select');
      tierSel.id = 'p3dTierSelect';
      [
        { v: 'space', t: 'Space (Cond A / K / S / JANS)' },
        { v: 'mil', t: 'Military (Cond B / H / B / JANTXV)' }
      ].forEach(function (o) {
        var op = document.createElement('option');
        op.value = o.v;
        op.textContent = o.t;
        if (session.tier === o.v) op.selected = true;
        tierSel.appendChild(op);
      });
      tierSel.addEventListener('change', function () {
        session.tier = tierSel.value;
        spawnNextUnit(false);
      });
      tierLbl.appendChild(tierSel);
      selGrid.appendChild(tierLbl);

      var subLbl = el('label', 'p3d-field');
      subLbl.appendChild(el('span', null, 'Defect Subtlety'));
      var subSel = document.createElement('select');
      subSel.id = 'p3dSubtletySelect';
      (Data.SUBTLETY_TIERS || [
        { id: 'realistic', name: 'Realistic Cleanroom' },
        { id: 'marginal', name: 'Marginal / Expert' },
        { id: 'training', name: 'Training / Textbook' }
      ]).forEach(function (st) {
        var op = document.createElement('option');
        op.value = st.id;
        op.textContent = st.name;
        if (session.subtlety === st.id) op.selected = true;
        subSel.appendChild(op);
      });
      subSel.addEventListener('change', function () {
        session.subtlety = subSel.value;
        if (session.unit && typeof Data.getSubtletyTier === 'function') {
          session.unit.subtlety = session.subtlety;
          session.unit.subtletyTier = Data.getSubtletyTier(session.subtlety);
          if (renderer) renderer.drawFrame();
          updateHudBar();
        }
      });
      subLbl.appendChild(subSel);
      selGrid.appendChild(subLbl);

      if (session.mode === 'training') {
        var injLbl = el('label', 'p3d-field');
        injLbl.appendChild(el('span', null, 'Training Randomizer / Inject'));
        var injSel = document.createElement('select');
        injSel.id = 'p3dInjectSelect';
        var opts = [
          { v: 'random', t: '🎲 Random (Pristine or Defective)' },
          { v: 'pristine', t: '✨ Force Pristine Baseline' },
          { v: 'cosmetic_trap', t: '🎭 Force Cosmetic Trap (Acceptable)' }
        ];
        Data.DEFECT_CATALOG.forEach(function (d) {
          opts.push({ v: 'def:' + d.id, t: '🐛 Inject: ' + d.shortName });
        });
        var curVal = session.forcedDefectId ? ('def:' + session.forcedDefectId) : session.forceState;
        opts.forEach(function (o) {
          var op = document.createElement('option');
          op.value = o.v;
          op.textContent = o.t;
          if (curVal === o.v) op.selected = true;
          injSel.appendChild(op);
        });
        injSel.addEventListener('change', function () {
          var val = injSel.value;
          session.forcedDefectIds = null;
          session.forcedCosmeticId = '';
          if (val.indexOf('def:') === 0) {
            var did = val.slice(4);
            var dObj = Data.getDefectById(did);
            session.forceState = 'defective';
            session.forcedDefectId = did;
            if (dObj && session.commodityFilter !== 'all' && dObj.commodities.indexOf(session.commodityFilter) === -1) {
              session.commodityFilter = dObj.commodities[0];
            }
          } else {
            session.forceState = val;
            session.forcedDefectId = '';
          }
          spawnNextUnit(false);
        });
        injLbl.appendChild(injSel);
        selGrid.appendChild(injLbl);
      }

      if (session.mode === 'story' && Array.isArray(Data.EXCURSION_SCENARIOS) && session.unit && session.unit.storyScenario) {
        var stSc = session.unit.storyScenario;
        var stBox = el('div', 'p3d-story-banner');
        stBox.id = 'p3dStoryBanner';
        var stLbl = el('label', 'p3d-field');
        stLbl.appendChild(el('span', null, 'Process Excursion Story'));
        var stSel = document.createElement('select');
        stSel.id = 'p3dStorySelect';
        Data.EXCURSION_SCENARIOS.forEach(function (sc) {
          var op = document.createElement('option');
          op.value = sc.id; op.textContent = sc.title;
          if (sc.id === stSc.id) op.selected = true;
          stSel.appendChild(op);
        });
        stSel.addEventListener('change', function () {
          session.storyId = stSel.value;
          spawnNextUnit(true);
        });
        stLbl.appendChild(stSel);
        stBox.appendChild(stLbl);
        stBox.appendChild(el('p', 'p3d-story-brief', stSc.lotBrief));

        var rcaLbl = el('label', 'p3d-field');
        rcaLbl.appendChild(el('span', null, 'Suspected Fab/Assembly Root Cause (+150 pts)'));
        var rcaSel = document.createElement('select');
        rcaSel.id = 'p3dRootCauseSelect';
        stSc.rootCauseOptions.forEach(function (opt) {
          var op = document.createElement('option');
          op.value = opt.id; op.textContent = opt.label;
          if (session.selectedRootCauseId === opt.id) op.selected = true;
          rcaSel.appendChild(op);
        });
        rcaSel.addEventListener('change', function () {
          session.selectedRootCauseId = rcaSel.value;
        });
        rcaLbl.appendChild(rcaSel);
        stBox.appendChild(rcaLbl);
        cfgCard.appendChild(stBox);
      }

      cfgCard.appendChild(selGrid);

      if (typeof Data.getCommoditySpecContext === 'function') {
        var ctxInfo = Data.getCommoditySpecContext(session.unit.commodityId, session.tier);
        var specDet = document.createElement('details');
        specDet.id = 'p3dSpecContext';
        specDet.className = 'p3d-spec-context';
        var sum = el('summary', null, '📘 MIL-SPEC & Process Context (' + ctxInfo.tierLabel + ')');
        specDet.appendChild(sum);
        var ctxBody = el('div', 'p3d-spec-context-body');
        [
          ['Governing Spec', ctxInfo.perfSpec],
          ['Visual & Mag Rules', ctxInfo.visualTm],
          ['Bonding Geometry', ctxInfo.bondRules],
          ['Rebond & Clearance', ctxInfo.rebondAndClearance],
          ['Screening, Pull & IMC', ctxInfo.screeningAndQual]
        ].forEach(function (row) {
          var pRow = el('div', 'p3d-spec-row');
          pRow.appendChild(el('strong', null, row[0] + ': '));
          pRow.appendChild(document.createTextNode(row[1]));
          ctxBody.appendChild(pRow);
        });
        specDet.appendChild(ctxBody);
        cfgCard.appendChild(specDet);
      }

      var kpiRow = el('div', 'p3d-kpi-row');
      var progVal = session.mode === 'shift'
        ? ('Unit ' + session.unitNum + '/' + session.shiftTotal)
        : session.mode === 'endless'
          ? ('❤️❤️❤️'.slice(0, session.hearts * 2) + '🖤🖤🖤'.slice(0, (3 - session.hearts) * 2))
          : ('Unit #' + session.unitNum);
      var multInfo = typeof Data.getStreakMultiplier === 'function' ? Data.getStreakMultiplier(session.streak) : { mult: 1 };
      [
        { k: 'Score', v: session.score.toLocaleString(), cls: 'is-gold' },
        { k: 'Streak', v: '🔥 ' + session.streak + (multInfo.mult > 1 ? (' (' + multInfo.mult + '×)') : ''), cls: multInfo.mult > 1 ? 'is-gold' : '' },
        { k: session.mode === 'endless' ? 'Hearts' : 'Progress', v: progVal, cls: '' },
        { k: 'Pins Dropped', v: String(session.pins.length), cls: '' }
      ].forEach(function (k) {
        var c = el('div', 'p3d-kpi ' + k.cls);
        c.appendChild(el('span', null, k.k));
        c.appendChild(el('strong', null, k.v));
        kpiRow.appendChild(c);
      });
      cfgCard.appendChild(kpiRow);

      if (typeof Data.getInspectorRank === 'function') {
        var rkInfo = Data.getInspectorRank(simState.xp || 0);
        var rkCard = el('div', 'p3d-rank-card');
        rkCard.id = 'p3dRankCard';
        var rkTop = el('div', 'p3d-rank-top');
        rkTop.appendChild(el('strong', null, rkInfo.badge + ' ' + rkInfo.title));
        rkTop.appendChild(el('span', null, rkInfo.nextXp ? (rkInfo.xp + ' / ' + rkInfo.nextXp + ' XP → ' + rkInfo.nextTitle) : (rkInfo.xp + ' XP (MAX RANK)')));
        rkCard.appendChild(rkTop);
        var xpTrack = el('div', 'p3d-xp-track');
        var xpFill = el('div', 'p3d-xp-fill');
        xpFill.style.width = rkInfo.progressPct + '%';
        xpTrack.appendChild(xpFill);
        rkCard.appendChild(xpTrack);
        cfgCard.appendChild(rkCard);
      }

      if (session.hintShown && !session.debrief && typeof Data.getMentorHint === 'function') {
        var hintObj = Data.getMentorHint(session.unit);
        var hBox = el('div', 'p3d-hint-banner');
        hBox.id = 'p3dHintBanner';
        hBox.appendChild(el('strong', null, '💡 ' + hintObj.headline));
        hBox.appendChild(el('p', null, hintObj.text));
        cfgCard.appendChild(hBox);
      }
      consoleCol.appendChild(cfgCard);

      var runOver = (session.mode === 'endless' && session.hearts <= 0) || (session.mode === 'shift' && session.unitNum > session.shiftTotal);
      if (runOver) {
        var finCard = el('div', 'p3d-panel p3d-debrief is-pass');
        finCard.appendChild(el('h2', null, session.mode === 'endless' ? 'Gauntlet Complete!' : '10-Unit Shift Complete!'));
        finCard.appendChild(el('p', null, 'Final Score: ' + session.score.toLocaleString() + ' pts · Caught: ' + session.caughtCount + ' · Escapes: ' + session.escapedCount + ' · False Rejects: ' + session.falseRejectCount));
        if (!session.savedShift) {
          var csIn = document.createElement('input');
          csIn.id = 'p3dCallsignInput';
          csIn.type = 'text';
          csIn.value = simState.lastCallsign || 'INSP-01';
          var saveB = el('button', 'p3d-accept-btn', '🏆 Save Score to Leaderboard');
          saveB.type = 'button';
          saveB.addEventListener('click', function () {
            simState.lastCallsign = csIn.value.trim() || 'INSP-01';
            var totalUnits = Math.max(1, session.unitNum - 1);
            var catchPct = Math.round(((totalUnits - session.escapedCount - session.falseRejectCount) / totalUnits) * 100);
            var r = Data.recordSimScore(simState.leaderboard, {
              callsign: simState.lastCallsign,
              score: session.score,
              units: totalUnits,
              catchRate: catchPct,
              maxStreak: session.maxStreak,
              mode: session.mode,
              commodity: session.commodityFilter
            });
            simState.leaderboard = r.leaderboard;
            Data.saveSimState(null, simState);
            applyTheme();
            session.savedShift = true;
            renderConsole();
          });
          finCard.appendChild(csIn);
          finCard.appendChild(saveB);
        } else {
          finCard.appendChild(el('p', 'p3d-saved-ok', '✓ Score saved to Leaderboard!'));
        }
        var restartB = el('button', 'p3d-next-btn', '🔄 Start New Shift');
        restartB.type = 'button';
        restartB.addEventListener('click', function () { startNewSession(session.mode); });
        finCard.appendChild(restartB);
        consoleCol.appendChild(finCard);
        return;
      }

      if (!session.debrief) {
        var dispCard = el('div', 'p3d-panel');
        dispCard.appendChild(el('h3', 'p3d-subhead', 'Inspector Disposition'));

        if (session.pins.length > 0) {
          var pinList = el('div', 'p3d-pin-list');
          session.pins.forEach(function (p, idx) {
            var chip = el('button', 'p3d-mini-btn', '📍 Pin #' + (idx + 1) + ' (' + Math.round(p.x) + ',' + Math.round(p.y) + ') ✕');
            chip.type = 'button';
            chip.addEventListener('click', function () {
              session.pins.splice(idx, 1);
              if (renderer) renderer.setPins(session.pins);
              renderConsole();
            });
            pinList.appendChild(chip);
          });
          dispCard.appendChild(pinList);
        }

        var actRow = el('div', 'p3d-disp-actions');
        var accBtn = el('button', 'p3d-accept-btn', '✓ ACCEPT (PASS UNIT)');
        accBtn.id = 'p3dAcceptBtn';
        accBtn.type = 'button';
        accBtn.addEventListener('click', function () { submitDisposition('pass'); });

        var rejBtn = el('button', 'p3d-reject-btn', session.selectedDefectIds.length ? ('✕ REJECT (' + session.selectedDefectIds.length + ' Cited)') : '✕ REJECT (FAIL UNIT)');
        rejBtn.id = 'p3dRejectBtn';
        rejBtn.type = 'button';
        rejBtn.addEventListener('click', function () { submitDisposition('fail'); });
        actRow.appendChild(accBtn);
        actRow.appendChild(rejBtn);
        dispCard.appendChild(actRow);

        var warnEl = el('p', 'p3d-warn-text', '');
        warnEl.id = 'p3dRejectWarn';
        dispCard.appendChild(warnEl);

        // Selected Defects Summary Strip
        var citedStrip = el('div', 'p3d-cited-strip');
        citedStrip.id = 'p3dCitedStrip';
        function refreshCitedUi() {
          citedStrip.replaceChildren();
          rejBtn.textContent = session.selectedDefectIds.length
            ? ('✕ REJECT (' + session.selectedDefectIds.length + ' Cited)')
            : '✕ REJECT (FAIL UNIT)';
          session.selectedDefectIds.forEach(function (id) {
            var dObj = Data.getDefectById(id);
            if (!dObj) return;
            var tag = el('button', 'p3d-cited-chip', dObj.icon + ' ' + dObj.shortName + ' ✕');
            tag.type = 'button';
            tag.addEventListener('click', function () {
              var idx = session.selectedDefectIds.indexOf(id);
              if (idx !== -1) session.selectedDefectIds.splice(idx, 1);
              renderDefectCards();
              refreshCitedUi();
            });
            citedStrip.appendChild(tag);
          });
        }
        dispCard.appendChild(citedStrip);

        // Category Pills + Quick Search
        var commDefects = Data.getDefectsForCommodity(session.unit.commodityId);
        var cats = ['All'];
        commDefects.forEach(function (d) {
          if (cats.indexOf(d.category) === -1) cats.push(d.category);
        });

        var catBar = el('div', 'p3d-cat-pills');
        cats.forEach(function (cat) {
          var cb = el('button', 'p3d-cat-pill' + (session.defectCatFilter === cat ? ' is-active' : ''), cat);
          cb.type = 'button';
          cb.setAttribute('data-def-cat', cat);
          cb.addEventListener('click', function () {
            session.defectCatFilter = cat;
            catBar.querySelectorAll('.p3d-cat-pill').forEach(function (x) { x.classList.toggle('is-active', x === cb); });
            renderDefectCards();
          });
          catBar.appendChild(cb);
        });
        dispCard.appendChild(catBar);

        var searchInp = document.createElement('input');
        searchInp.id = 'p3dDefectSearch';
        searchInp.type = 'search';
        searchInp.className = 'p3d-defect-search';
        searchInp.placeholder = 'Filter defects (e.g. sagging, FOD, ball, quartz, crack)...';
        searchInp.value = session.defectSearchQuery;
        searchInp.addEventListener('input', function () {
          session.defectSearchQuery = searchInp.value;
          renderDefectCards();
        });
        dispCard.appendChild(searchInp);

        var defList = el('div', 'p3d-defect-cards');
        defList.id = 'p3dDefectCards';
        dispCard.appendChild(defList);

        function renderDefectCards() {
          defList.replaceChildren();
          var q = String(session.defectSearchQuery || '').trim().toLowerCase();
          commDefects.forEach(function (d) {
            if (session.defectCatFilter !== 'All' && d.category !== session.defectCatFilter) return;
            if (q && (d.name + ' ' + d.visualCue + ' ' + d.clause).toLowerCase().indexOf(q) === -1) return;

            var isSel = session.selectedDefectIds.indexOf(d.id) !== -1;
            var card = el('label', 'p3d-def-card' + (isSel ? ' is-selected' : ''));

            var chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.className = 'p3d-def-chk';
            chk.setAttribute('data-defect-id', d.id);
            chk.checked = isSel;
            chk.addEventListener('change', function () {
              var idx = session.selectedDefectIds.indexOf(d.id);
              if (chk.checked && idx === -1) session.selectedDefectIds.push(d.id);
              else if (!chk.checked && idx !== -1) session.selectedDefectIds.splice(idx, 1);
              card.classList.toggle('is-selected', chk.checked);
              warnEl.textContent = '';
              refreshCitedUi();
            });
            card.appendChild(chk);

            var content = el('div', 'p3d-def-body');
            var top = el('div', 'p3d-def-top');
            top.appendChild(el('strong', null, d.icon + ' ' + d.shortName));
            top.appendChild(el('span', 'p3d-def-clause', d.clause.replace('MIL-STD-883 ', '').replace('MIL-STD-750 ', '750 ')));
            content.appendChild(top);
            content.appendChild(el('div', 'p3d-def-cue', d.visualCue));
            card.appendChild(content);

            defList.appendChild(card);
          });
        }

        renderDefectCards();
        refreshCitedUi();
        consoleCol.appendChild(dispCard);
      } else {
        var deb = session.debrief;
        var debCard = el('div', 'p3d-panel p3d-debrief ' + (deb.isSuccess ? 'is-pass' : 'is-fail'));
        debCard.id = 'p3dDebriefCard';
        debCard.appendChild(el('h3', null, deb.headline));
        debCard.appendChild(el('p', null, deb.summary + (deb.points > 0 ? (' (+' + deb.points + ' pts)') : '')));

        if (session.unit.cosmeticAnomalies && session.unit.cosmeticAnomalies.length > 0) {
          session.unit.cosmeticAnomalies.forEach(function (ca) {
            var cNote = el('div', 'p3d-cosmetic-note');
            cNote.appendChild(el('strong', null, '🎭 Cosmetic Guardrail: ' + ca.name + ' (' + ca.clause + ')'));
            cNote.appendChild(el('p', null, ca.acceptanceReason));
            debCard.appendChild(cNote);
          });
        }

        if (session.unit.storyScenario) {
          var scInfo = session.unit.storyScenario;
          var rcaBox = el('div', 'p3d-cosmetic-note');
          rcaBox.appendChild(el('strong', null, deb.rcaMatched ? '✓ Root Cause Verified (+150 pts)' : '🧪 Excursion Corrective Action'));
          rcaBox.appendChild(el('p', null, scInfo.correctiveAction));
          debCard.appendChild(rcaBox);
        }

        if (session.unit.defects.length > 0) {
          var list = el('div', 'p3d-debrief-defects');
          session.unit.defects.forEach(function (d, idx) {
            var item = el('div', 'p3d-debrief-item');
            var top = el('div', 'p3d-debrief-top');
            top.appendChild(el('strong', null, '#' + (idx + 1) + ' ' + d.name));
            var focBtn = el('button', 'p3d-mini-btn', '🎯 Focus Defect');
            focBtn.type = 'button';
            focBtn.setAttribute('data-focus-defect', String(idx));
            focBtn.addEventListener('click', function () {
              if (renderer) renderer.focusOn(d.worldPos, d.idealMag, d.idealTilt);
            });
            top.appendChild(focBtn);
            item.appendChild(top);
            item.appendChild(el('div', 'p3d-clause', d.clause + ' — ' + d.threshold));
            item.appendChild(el('p', null, d.physics));
            if (typeof Data.getTierDeltaNote === 'function') {
              item.appendChild(el('div', 'p3d-tier-delta', Data.getTierDeltaNote(d, session.tier)));
            }
            list.appendChild(item);
          });
          debCard.appendChild(list);
        }

        var guideLink = document.createElement('a');
        guideLink.className = 'p3d-guide-link';
        guideLink.href = './DLA MilSpec Finder.html#tab=precap';
        guideLink.textContent = '📖 Review Pre-Cap Fundamentals & Checklist ↗';
        debCard.appendChild(guideLink);

        var nextBtn = el('button', 'p3d-next-btn', 'Next Unit (Randomize) →');
        nextBtn.id = 'p3dNextUnitBtn';
        nextBtn.type = 'button';
        nextBtn.addEventListener('click', function () {
          session.unitNum += 1;
          if ((session.mode === 'endless' && session.hearts <= 0) || (session.mode === 'shift' && session.unitNum > session.shiftTotal)) {
            renderConsole();
          } else {
            spawnNextUnit(false);
          }
        });
        debCard.appendChild(nextBtn);
        consoleCol.appendChild(debCard);
      }
    }

    bindTopbar();
    applyTheme();
    var initScenario = (root && root.location && typeof Data.decodeScenarioHash === 'function')
      ? Data.decodeScenarioHash(root.location.hash)
      : null;
    if (!initScenario && root && root.location && root.location.search && typeof URLSearchParams === 'function') {
      try {
        var qp = new URLSearchParams(root.location.search);
        var qComm = (qp.get('commodity') || '').trim().toLowerCase();
        var qDefect = (qp.get('defect') || '').trim();
        var qCosmetic = (qp.get('cosmetic') || '').trim();
        var qTier = (qp.get('tier') || '').trim().toLowerCase();
        var validComms = { monolithic: 1, hybrid: 1, oscillator: 1, discrete: 1 };
        if (validComms[qComm] || qDefect || qCosmetic) {
          initScenario = {
            commodityId: validComms[qComm] ? qComm : 'monolithic',
            hybridConfigId: (qp.get('hybridConfig') || 'random').trim(),
            tier: (qTier === 'military' || qTier === 'space') ? qTier : 'space',
            defectIds: qDefect ? qDefect.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [],
            cosmeticId: qCosmetic
          };
        }
      } catch (_err) { /* ignore malformed query */ }
    }
    if (initScenario) {
      session.mode = 'training';
      session.commodityFilter = initScenario.commodityId;
      session.hybridConfigFilter = initScenario.hybridConfigId || 'random';
      session.tier = initScenario.tier;
      session.forceState = initScenario.defectIds.length ? 'defective' : (initScenario.cosmeticId ? 'cosmetic_trap' : 'pristine');
      session.forcedDefectId = initScenario.defectIds[0] || '';
      session.forcedDefectIds = initScenario.defectIds.length ? initScenario.defectIds.slice() : null;
      session.forcedCosmeticId = initScenario.cosmeticId || '';
      spawnNextUnit(true);
    } else {
      startNewSession('training');
    }
    return {
      getUnit: function () { return session.unit; },
      getRenderer: function () { return renderer; }
    };
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      var mountEl = document.getElementById('precap3dRoot');
      if (mountEl) mountPrecap3dSim(mountEl);
    });
  }

  return {
    createPrecap3dRenderer: createPrecap3dRenderer,
    mountPrecap3dSim: mountPrecap3dSim
  };
}));
