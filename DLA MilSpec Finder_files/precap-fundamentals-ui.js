/*
 * DLA MilSpec Finder — Pre-Cap Visual Inspection & Wirebond Fundamentals Interactive UI
 * Dual-Mode (Learner & Instructor), SVG Criteria Simulators, Cross-Spec Matrix,
 * MIL-PRF-38534 Process/Screening Explorer & "Be the Inspector" Assessment Lab.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.PrecapFundamentalsUI = api;
  }
}(function (root) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function getData() {
    return root.PrecapFundamentalsData || (typeof require === 'function' ? require('./precap-fundamentals-data.js') : null);
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    return node;
  }

  var state = {
    initialized: false,
    mountId: 'precapFundamentalsRoot',
    mode: 'learner', // 'learner' | 'instructor'
    activeTab: 'standards', // 'standards' | 'simulators' | 'matrix' | 'process' | 'inspector'
    selectedLevelIdx: 1,
    selectedFlowIdx: 4,
    screeningFilter: 'all', // 'all' | 'critical'
    matrixQuery: '',
    matrixSpecs: { tm2017: true, tm2010: true, tm2069: true, tm2070: true, tm2072: true },
    sim: {
      bondType: 'ball_2017',
      wireDiaMil: 1.0,
      measuredRatio: 2.6,
      wireExitOffsetPct: 8,
      disturbedPct: 10,
      overlapPct: 85,
      isMonometallic: true,
      axis: 'y',
      specMode: '2017'
    },
    pull: {
      wireKey: 'au_10',
      condition: 'preseal',
      angleDeg: 30
    },
    lab: {
      filter: 'all', // 'all' | 'unanswered' | 'accept' | 'reject'
      answers: {}, // scenarioId -> 'accept' | 'marginal' | 'reject'
      polls: {}, // scenarioId -> { accept: 0, marginal: 0, reject: 0 }
      revealed: {} // scenarioId -> boolean
    },
    activeGlossaryKey: null
  };

  function makeClauseBadge(clauseText) {
    var data = getData();
    var glossary = data ? data.MIL_CLAUSE_GLOSSARY : {};
    var wrap = el('span', 'pf-clause-wrap');
    var btn = el('button', 'pf-clause-badge', clauseText);
    btn.type = 'button';
    var matchedKey = null;
    Object.keys(glossary).forEach(function (k) {
      if (!matchedKey && (clauseText.indexOf(k) !== -1 || k.indexOf(clauseText) !== -1)) {
        matchedKey = k;
      }
    });
    if (matchedKey) {
      btn.title = glossary[matchedKey];
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        state.activeGlossaryKey = state.activeGlossaryKey === matchedKey ? null : matchedKey;
        renderActiveTooltip(wrap, matchedKey, glossary[matchedKey]);
      });
    }
    wrap.appendChild(btn);
    return wrap;
  }

  function renderActiveTooltip(hostWrap, key, definition) {
    var existing = hostWrap.querySelector('.pf-clause-popover');
    if (existing) {
      existing.remove();
      return;
    }
    document.querySelectorAll('.pf-clause-popover').forEach(function (n) { n.remove(); });
    var pop = el('div', 'pf-clause-popover');
    pop.setAttribute('role', 'note');
    pop.appendChild(el('strong', null, key));
    pop.appendChild(el('p', null, definition));
    hostWrap.appendChild(pop);
  }

  function makeInstructorDrawer(title, notes) {
    if (state.mode !== 'instructor') return null;
    var box = el('aside', 'pf-instructor-drawer');
    box.appendChild(el('div', 'pf-instructor-title', '👨‍🏫 Instructor Talking Points — ' + title));
    var ul = el('ul', 'pf-instructor-list');
    notes.forEach(function (n) {
      ul.appendChild(el('li', null, n));
    });
    box.appendChild(ul);
    return box;
  }

  function renderBondSimSvg(res) {
    var s = state.sim;
    var W = 380;
    var H = 190;
    var svg = svgEl('svg', {
      id: 'pfBondSimSvg',
      class: 'pf-sim-svg',
      viewBox: '0 0 ' + W + ' ' + H,
      role: 'img',
      'aria-label': 'Interactive Wirebond Geometry Visualizer'
    });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 10, fill: '#0b1324' }));

    var statusCol = res.status === 'accept' ? '#10b981' : (res.status === 'marginal' ? '#f59e0b' : '#ef4444');
    var padX = 110;
    var padY = 30;
    var padW = 160;
    var padH = 120;

    // Pad metallization
    svg.appendChild(svgEl('rect', { x: padX, y: padY, width: padW, height: padH, rx: 4, fill: '#cbd5e1', stroke: '#64748b', 'stroke-width': 2 }));
    var padLbl = svgEl('text', { x: padX + 8, y: padY + 16, fill: '#334155', 'font-size': 10, 'font-weight': 700 });
    padLbl.textContent = 'BOND PAD (' + s.wireDiaMil.toFixed(2) + ' mil wire)';
    svg.appendChild(padLbl);

    var cx = 190;
    var cy = 96;

    if (s.bondType === 'ball_2017' || s.bondType === 'probe_disturbed') {
      // Disturbed / probe mark zone
      if (s.disturbedPct > 5) {
        var dW = (padW - 24) * (Math.min(95, s.disturbedPct) / 100);
        svg.appendChild(svgEl('rect', { x: padX + 12, y: padY + 24, width: dW, height: 72, rx: 3, fill: '#334155', stroke: '#ef4444', 'stroke-dasharray': '3 2', 'stroke-width': 1.2 }));
      }
      var rBall = Math.max(12, Math.min(52, s.measuredRatio * 9));
      // 2D and 5D reference rings
      svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 18, fill: 'none', stroke: '#38bdf8', 'stroke-dasharray': '3 3', 'stroke-width': 1 }));
      svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 45, fill: 'none', stroke: '#f43f5e', 'stroke-dasharray': '4 3', 'stroke-width': 1 }));
      svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: rBall, fill: '#facc15', stroke: statusCol, 'stroke-width': 2.5 }));
      // Wire exit
      var exitX = cx + (s.wireExitOffsetPct / 100) * rBall * 1.35;
      svg.appendChild(svgEl('circle', { cx: exitX, cy: cy, r: 6, fill: '#fef08a', stroke: '#854d0e', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: exitX, y1: cy, x2: exitX + 46, y2: cy - 34, stroke: '#fbbf24', 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
    } else if (s.bondType === 'crescent_2017') {
      var cw = Math.max(18, Math.min(92, s.measuredRatio * 17));
      var ch = 30;
      var rot = s.axis === 'x' ? 14 : 0;
      var g = svgEl('g', { transform: 'translate(' + cx + ',' + cy + ') rotate(' + rot + ')' });
      g.appendChild(svgEl('ellipse', { cx: 0, cy: 0, rx: cw * 0.5, ry: ch * 0.5, fill: '#facc15', stroke: statusCol, 'stroke-width': 2.5 }));
      g.appendChild(svgEl('rect', { x: -cw * 0.25, y: -5, width: cw * 0.5, height: 10, fill: '#ca8a04', opacity: 0.7 }));
      g.appendChild(svgEl('line', { x1: 0, y1: 0, x2: s.axis === 'x' ? 42 : 0, y2: s.axis === 'x' ? 0 : -46, stroke: '#fbbf24', 'stroke-width': 3.5, 'stroke-linecap': 'round' }));
      svg.appendChild(g);
    } else if (s.bondType === 'compound_2017') {
      var botCol = s.isMonometallic ? '#eab308' : '#94a3b8';
      svg.appendChild(svgEl('rect', { x: cx - 30, y: cy - 16, width: 60, height: 32, rx: 10, fill: botCol, stroke: '#475569', 'stroke-width': 2 }));
      var shiftX = ((100 - s.overlapPct) / 100) * 52;
      svg.appendChild(svgEl('circle', { cx: cx + shiftX, cy: cy, r: 22, fill: '#fde047', stroke: statusCol, 'stroke-width': 2.5, opacity: 0.92 }));
      svg.appendChild(svgEl('circle', { cx: cx + shiftX, cy: cy, r: 6, fill: '#fef9c3', stroke: '#854d0e', 'stroke-width': 1.2 }));
    } else {
      // Fine or heavy wedge
      var wW = Math.max(14, Math.min(64, s.measuredRatio * 20));
      var wL = 56;
      svg.appendChild(svgEl('rect', { x: cx - wL * 0.5, y: cy - wW * 0.5, width: wL, height: wW, rx: 4, fill: '#e2e8f0', stroke: statusCol, 'stroke-width': 2.5 }));
      // Tool groove
      svg.appendChild(svgEl('rect', { x: cx - 10, y: cy - wW * 0.45, width: 20, height: wW * 0.9, fill: '#94a3b8', opacity: 0.65 }));
      // Wire exiting right
      svg.appendChild(svgEl('line', { x1: cx + wL * 0.5, y1: cy, x2: cx + 78, y2: cy, stroke: '#f8fafc', 'stroke-width': s.bondType === 'heavy_wedge' ? 7 : 3.5 }));
      if (s.measuredRatio > 1.75) {
        // Dog-ear wings
        svg.appendChild(svgEl('polygon', { points: (cx - 12) + ',' + (cy - wW * 0.5) + ' ' + cx + ',' + (cy - wW * 0.5 - 9) + ' ' + (cx + 12) + ',' + (cy - wW * 0.5), fill: '#ef4444', opacity: 0.8 }));
        svg.appendChild(svgEl('polygon', { points: (cx - 12) + ',' + (cy + wW * 0.5) + ' ' + cx + ',' + (cy + wW * 0.5 + 9) + ' ' + (cx + 12) + ',' + (cy + wW * 0.5), fill: '#ef4444', opacity: 0.8 }));
      }
    }

    var badge = svgEl('rect', { x: 14, y: H - 30, width: W - 28, height: 22, rx: 5, fill: '#0f172a', stroke: statusCol, 'stroke-width': 1.4 });
    svg.appendChild(badge);
    var bTxt = svgEl('text', { x: W / 2, y: H - 15, 'text-anchor': 'middle', fill: statusCol, 'font-size': 10.5, 'font-weight': 700 });
    bTxt.textContent = res.headline;
    svg.appendChild(bTxt);

    return svg;
  }

  function renderPullLoopSvg(pullRes) {
    var W = 380;
    var H = 175;
    var svg = svgEl('svg', {
      id: 'pfPullLoopSvg',
      class: 'pf-sim-svg',
      viewBox: '0 0 ' + W + ' ' + H,
      role: 'img',
      'aria-label': 'Flat-Loop Pull Force Vector Diagram'
    });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 10, fill: '#0b1324' }));
    // Die & Substrate
    svg.appendChild(svgEl('rect', { x: 24, y: 112, width: 120, height: 42, fill: '#1e293b', stroke: '#475569', 'stroke-width': 1.5 }));
    svg.appendChild(svgEl('rect', { x: 236, y: 126, width: 120, height: 28, fill: '#334155', stroke: '#64748b', 'stroke-width': 1.5 }));
    svg.appendChild(svgEl('circle', { cx: 118, cy: 108, r: 6, fill: '#facc15' }));

    var apexY = Math.max(24, 118 - Math.tan((pullRes.angleDeg * Math.PI) / 180) * 65);
    var apexX = 192;
    svg.appendChild(svgEl('polyline', {
      points: '118,106 ' + apexX + ',' + apexY.toFixed(1) + ' 286,126',
      fill: 'none',
      stroke: '#fbbf24',
      'stroke-width': 2.5
    }));
    // Pull hook arrow
    svg.appendChild(svgEl('line', { x1: apexX, y1: Math.max(6, apexY - 22), x2: apexX, y2: apexY, stroke: '#38bdf8', 'stroke-width': 2.2 }));
    svg.appendChild(svgEl('polygon', { points: (apexX - 5) + ',' + (Math.max(6, apexY - 22) + 6) + ' ' + apexX + ',' + Math.max(6, apexY - 24) + ' ' + (apexX + 5) + ',' + (Math.max(6, apexY - 22) + 6), fill: '#38bdf8' }));

    var eqTxt = svgEl('text', { x: 190, y: 164, 'text-anchor': 'middle', fill: '#e2e8f0', 'font-size': 10.5, 'font-weight': 700 });
    eqTxt.textContent = 'theta = ' + pullRes.angleDeg + ' deg  |  V1 = V2 * sin(theta) = ' + pullRes.v1Gf.toFixed(2) + ' gf (Table I V2 = ' + pullRes.v2Gf.toFixed(2) + ' gf)';
    svg.appendChild(eqTxt);
    return svg;
  }

  function renderScenarioSvg(sc) {
    var W = 280;
    var H = 128;
    var svg = svgEl('svg', { class: 'pf-scenario-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': sc.title });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#0b1324' }));
    svg.appendChild(svgEl('rect', { x: 75, y: 20, width: 130, height: 86, rx: 4, fill: '#cbd5e1', stroke: '#64748b', 'stroke-width': 1.5 }));

    var t = sc.svgType;
    if (t === 'golf_club') {
      svg.appendChild(svgEl('circle', { cx: 132, cy: 64, r: 22, fill: '#facc15', stroke: '#b45309', 'stroke-width': 2 }));
      svg.appendChild(svgEl('circle', { cx: 158, cy: 64, r: 6, fill: '#fef08a', stroke: '#ef4444', 'stroke-width': 1.8 }));
      svg.appendChild(svgEl('line', { x1: 158, y1: 64, x2: 235, y2: 40, stroke: '#fbbf24', 'stroke-width': 3.5 }));
    } else if (t === 'undersized_ball') {
      svg.appendChild(svgEl('circle', { cx: 140, cy: 64, r: 22, fill: 'none', stroke: '#38bdf8', 'stroke-dasharray': '3 3', 'stroke-width': 1.2 }));
      svg.appendChild(svgEl('circle', { cx: 140, cy: 64, r: 12, fill: '#facc15', stroke: '#ef4444', 'stroke-width': 2 }));
      svg.appendChild(svgEl('line', { x1: 140, y1: 64, x2: 215, y2: 38, stroke: '#fbbf24', 'stroke-width': 3.2 }));
    } else if (t === 'xaxis_crescent') {
      svg.appendChild(svgEl('ellipse', { cx: 140, cy: 64, rx: 28, ry: 14, transform: 'rotate(16 140 64)', fill: '#facc15', stroke: '#f59e0b', 'stroke-width': 2 }));
      svg.appendChild(svgEl('line', { x1: 140, y1: 64, x2: 220, y2: 64, stroke: '#fbbf24', 'stroke-width': 3 }));
    } else if (t === 'compound_ok' || t === 'compound_reject') {
      var mono = t === 'compound_ok';
      svg.appendChild(svgEl('rect', { x: 112, y: 50, width: 52, height: 28, rx: 8, fill: mono ? '#eab308' : '#94a3b8', stroke: '#475569', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('circle', { cx: mono ? 142 : 164, cy: 64, r: 18, fill: '#fde047', stroke: mono ? '#10b981' : '#ef4444', 'stroke-width': 2 }));
    } else if (t === 'wedge_heel_offpad') {
      svg.appendChild(svgEl('rect', { x: 70, y: 52, width: 44, height: 24, rx: 3, fill: '#e2e8f0', stroke: '#10b981', 'stroke-width': 2 }));
      svg.appendChild(svgEl('line', { x1: 114, y1: 64, x2: 225, y2: 64, stroke: '#f8fafc', 'stroke-width': 3.2 }));
    } else if (t === 'wedge_heel_crack') {
      svg.appendChild(svgEl('rect', { x: 110, y: 44, width: 54, height: 40, rx: 4, fill: '#e2e8f0', stroke: '#ef4444', 'stroke-width': 2 }));
      svg.appendChild(svgEl('line', { x1: 156, y1: 46, x2: 162, y2: 82, stroke: '#0f172a', 'stroke-width': 3 }));
      svg.appendChild(svgEl('line', { x1: 164, y1: 64, x2: 235, y2: 64, stroke: '#f8fafc', 'stroke-width': 3.2 }));
    } else if (t === 'wedge_tail') {
      svg.appendChild(svgEl('rect', { x: 120, y: 52, width: 44, height: 24, rx: 3, fill: '#e2e8f0', stroke: '#475569', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('line', { x1: 86, y1: 64, x2: 120, y2: 64, stroke: '#ef4444', 'stroke-width': 3.5 }));
      svg.appendChild(svgEl('line', { x1: 164, y1: 64, x2: 235, y2: 64, stroke: '#f8fafc', 'stroke-width': 3.2 }));
    } else if (t === 'dog_ears') {
      svg.appendChild(svgEl('rect', { x: 112, y: 38, width: 58, height: 52, rx: 4, fill: '#e2e8f0', stroke: '#ef4444', 'stroke-width': 2 }));
      svg.appendChild(svgEl('polygon', { points: '126,38 141,25 156,38', fill: '#ef4444' }));
      svg.appendChild(svgEl('polygon', { points: '126,90 141,103 156,90', fill: '#ef4444' }));
      svg.appendChild(svgEl('line', { x1: 170, y1: 64, x2: 235, y2: 64, stroke: '#f8fafc', 'stroke-width': 6.5 }));
    } else if (t === 'disturbed_metal') {
      svg.appendChild(svgEl('rect', { x: 96, y: 34, width: 72, height: 58, fill: '#334155', stroke: '#ef4444', 'stroke-dasharray': '3 2', 'stroke-width': 1.4 }));
      svg.appendChild(svgEl('circle', { cx: 136, cy: 64, r: 20, fill: '#facc15', stroke: '#b45309', 'stroke-width': 2 }));
    } else if (t === 'eutectic_melt') {
      svg.appendChild(svgEl('path', { d: 'M75,20 L125,20 Q112,56 75,78 Z', fill: '#a16207', opacity: 0.78 }));
      svg.appendChild(svgEl('rect', { x: 108, y: 48, width: 52, height: 28, rx: 4, fill: '#e2e8f0', stroke: '#10b981', 'stroke-width': 2 }));
    } else {
      // tm2072_loop
      svg.appendChild(svgEl('polyline', { points: '110,90 132,32 230,92', fill: 'none', stroke: '#ef4444', 'stroke-width': 3 }));
      svg.appendChild(svgEl('circle', { cx: 110, cy: 90, r: 8, fill: '#facc15' }));
    }

    var magTxt = svgEl('text', { x: 14, y: 18, fill: '#94a3b8', 'font-size': 9.5, 'font-weight': 700 });
    magTxt.textContent = sc.mag + ' · ' + sc.commodity;
    svg.appendChild(magTxt);
    return svg;
  }

  function renderStandardsTab(host, data) {
    var ov = data.STANDARDS_OVERVIEW;
    var sec = el('div', 'pf-tab-pane');

    // 1. Perry Initiative & Spec vs Test Method Cards
    var grid = el('div', 'pf-two-col');
    var prfCard = el('article', 'pf-card');
    prfCard.appendChild(el('h3', null, '1. Performance Specifications (MIL-PRF — "What")'));
    prfCard.appendChild(el('p', 'pf-muted', ov.perrySummary));
    ov.performanceSpecs.forEach(function (sp) {
      var item = el('div', 'pf-spec-item');
      var top = el('div', 'pf-spec-top');
      top.appendChild(el('strong', null, sp.id));
      top.appendChild(el('span', 'pf-pill', sp.fsc));
      top.appendChild(el('span', 'pf-pill is-alt', sp.classes));
      item.appendChild(top);
      item.appendChild(el('div', 'pf-spec-scope', sp.scope));
      item.appendChild(el('div', 'pf-spec-note', sp.notes));
      prfCard.appendChild(item);
    });
    grid.appendChild(prfCard);

    var tmCard = el('article', 'pf-card');
    tmCard.appendChild(el('h3', null, '2. Test Method Standards (MIL-STD — "How") & JEDEC JC-13'));
    ov.testMethods.forEach(function (tm) {
      var item = el('div', 'pf-spec-item');
      item.appendChild(el('strong', null, tm.id + ' — ' + tm.scope));
      item.appendChild(el('div', 'pf-spec-note', tm.methods));
      tmCard.appendChild(item);
    });
    var jedecBox = el('div', 'pf-callout-info');
    jedecBox.appendChild(el('strong', null, 'Industry Governance: JEDEC JC-13'));
    jedecBox.appendChild(el('p', null, ov.jedecGovernance));
    tmCard.appendChild(jedecBox);
    grid.appendChild(tmCard);
    sec.appendChild(grid);

    // 2. Interactive Packaging Hierarchy (Levels I-V)
    var hierCard = el('article', 'pf-card');
    hierCard.appendChild(el('h3', null, 'Electronics Packaging Hierarchy (Levels I–V) — Click a Level'));
    var hierGrid = el('div', 'pf-hier-grid');
    var btnsWrap = el('div', 'pf-hier-levels');
    data.PACKAGING_HIERARCHY.forEach(function (lv, idx) {
      var b = el('button', 'pf-hier-btn' + (state.selectedLevelIdx === idx ? ' is-active' : ''), lv.level + ': ' + lv.title);
      b.type = 'button';
      b.setAttribute('data-level-idx', String(idx));
      b.addEventListener('click', function () {
        state.selectedLevelIdx = idx;
        renderModule();
      });
      btnsWrap.appendChild(b);
    });
    hierGrid.appendChild(btnsWrap);
    var activeLv = data.PACKAGING_HIERARCHY[state.selectedLevelIdx] || data.PACKAGING_HIERARCHY[1];
    var detail = el('div', 'pf-hier-detail');
    detail.appendChild(el('h4', null, activeLv.level + ' — ' + activeLv.title));
    detail.appendChild(el('p', null, 'Examples: ' + activeLv.examples));
    detail.appendChild(el('p', null, 'Governing Specs: ' + activeLv.specs));
    detail.appendChild(el('p', 'pf-muted', 'Inspection Focus: ' + activeLv.focus));
    hierGrid.appendChild(detail);
    hierCard.appendChild(hierGrid);
    sec.appendChild(hierCard);

    // 3. Device Architectures & Governing Methods
    var archCard = el('article', 'pf-card');
    archCard.appendChild(el('h3', null, 'Device Architectures & Governing Inspection Methods'));
    var archGrid = el('div', 'pf-arch-grid');
    data.DEVICE_ARCHITECTURES.forEach(function (a) {
      var c = el('div', 'pf-arch-item');
      c.appendChild(el('strong', null, a.title));
      c.appendChild(el('div', 'pf-pill-row', a.spec));
      c.appendChild(el('p', null, a.construction));
      c.appendChild(el('p', 'pf-muted', 'Bonding: ' + a.bondPractice));
      if (state.mode === 'instructor') {
        c.appendChild(el('div', 'pf-inline-note', '👨‍🏫 ' + a.instructorNote));
      }
      archGrid.appendChild(c);
    });
    archCard.appendChild(archGrid);
    sec.appendChild(archCard);

    // 4. MIL-PRF-38534 Appendices A, C, D, E, F
    var appCard = el('article', 'pf-card');
    appCard.appendChild(el('h3', null, 'MIL-PRF-38534 Structure — Key Appendices'));
    var appGrid = el('div', 'pf-app-grid');
    data.MIL_PRF_38534_APPENDICES.forEach(function (ap) {
      var box = el('div', 'pf-app-item');
      box.appendChild(el('strong', null, ap.code + ': ' + ap.title));
      box.appendChild(el('p', 'pf-muted', ap.desc));
      appGrid.appendChild(box);
    });
    appCard.appendChild(appGrid);
    sec.appendChild(appCard);

    var drawer = makeInstructorDrawer('Standards & Hierarchy', ov.instructorNotes);
    if (drawer) sec.appendChild(drawer);
    host.appendChild(sec);
  }

  function renderSimulatorsTab(host, data) {
    var sec = el('div', 'pf-tab-pane');
    var s = state.sim;
    var simRes = data.evaluateBondGeometry(s);

    // Simulator 1: Dimension & Squash Visual Criteria Simulator
    var simCard = el('article', 'pf-card');
    simCard.appendChild(el('h3', null, 'Interactive Wirebond Dimension, Squash & Placement Simulator'));

    var typeBar = el('div', 'pf-pill-bar');
    [
      { id: 'ball_2017', lbl: 'Au Ball (TM 2017)' },
      { id: 'crescent_2017', lbl: 'Au Crescent (Fig. 2017-16b)' },
      { id: 'compound_2017', lbl: 'Compound / Security (§3.1.5.4)' },
      { id: 'fine_wedge', lbl: 'Fine Wedge (<=4 mil)' },
      { id: 'heavy_wedge', lbl: 'Heavy Al Wedge (>4 mil)' },
      { id: 'probe_disturbed', lbl: 'Probe & Disturbed Metal' }
    ].forEach(function (bt) {
      var b = el('button', 'pf-sub-btn' + (s.bondType === bt.id ? ' is-active' : ''), bt.lbl);
      b.type = 'button';
      b.setAttribute('data-bond-type', bt.id);
      b.addEventListener('click', function () {
        s.bondType = bt.id;
        if (bt.id === 'ball_2017') { s.wireDiaMil = 1.0; s.measuredRatio = 2.6; s.wireExitOffsetPct = 8; s.disturbedPct = 10; }
        else if (bt.id === 'crescent_2017') { s.wireDiaMil = 1.0; s.measuredRatio = 2.2; s.axis = 'y'; }
        else if (bt.id === 'compound_2017') { s.overlapPct = 85; s.isMonometallic = true; }
        else if (bt.id === 'fine_wedge') { s.wireDiaMil = 1.0; s.measuredRatio = 1.4; s.specMode = '2017'; }
        else if (bt.id === 'heavy_wedge') { s.wireDiaMil = 8.0; s.measuredRatio = 1.35; }
        else if (bt.id === 'probe_disturbed') { s.disturbedPct = 20; s.specMode = '2010_probe'; }
        renderModule();
      });
      typeBar.appendChild(b);
    });
    simCard.appendChild(typeBar);

    var simGrid = el('div', 'pf-two-col');
    var ctrlCol = el('div', 'pf-ctrl-col');

    // Wire Diameter Slider
    var dField = el('label', 'pf-slider-field');
    dField.appendChild(el('span', null, 'Wire Diameter (D): ' + s.wireDiaMil.toFixed(2) + ' mil (' + (s.wireDiaMil * 25.4).toFixed(1) + ' µm)'));
    var dInp = document.createElement('input');
    dInp.id = 'pfSimDiaSlider';
    dInp.type = 'range';
    dInp.min = s.bondType === 'heavy_wedge' ? '5' : '0.7';
    dInp.max = s.bondType === 'heavy_wedge' ? '15' : '3.0';
    dInp.step = s.bondType === 'heavy_wedge' ? '0.5' : '0.05';
    dInp.value = String(s.wireDiaMil);
    dInp.addEventListener('input', function () { s.wireDiaMil = Number(dInp.value); renderModule(); });
    dField.appendChild(dInp);
    ctrlCol.appendChild(dField);

    if (s.bondType === 'ball_2017' || s.bondType === 'crescent_2017' || s.bondType === 'fine_wedge' || s.bondType === 'heavy_wedge') {
      var rField = el('label', 'pf-slider-field');
      rField.appendChild(el('span', null, 'Measured Squash / Width Ratio: ' + s.measuredRatio.toFixed(2) + '× D (' + (s.measuredRatio * s.wireDiaMil).toFixed(2) + ' mil)'));
      var rInp = document.createElement('input');
      rInp.id = 'pfSimRatioSlider';
      rInp.type = 'range';
      rInp.min = '0.8';
      rInp.max = (s.bondType === 'ball_2017' || s.bondType === 'crescent_2017') ? '5.6' : '3.4';
      rInp.step = '0.1';
      rInp.value = String(s.measuredRatio);
      rInp.addEventListener('input', function () { s.measuredRatio = Number(rInp.value); renderModule(); });
      rField.appendChild(rInp);
      ctrlCol.appendChild(rField);
    }

    if (s.bondType === 'ball_2017') {
      var exField = el('label', 'pf-slider-field');
      exField.appendChild(el('span', null, 'Wire Exit Off-Center Offset: ' + s.wireExitOffsetPct + '% (>45% = Golf Club Reject)'));
      var exInp = document.createElement('input');
      exInp.type = 'range'; exInp.min = '0'; exInp.max = '75'; exInp.step = '5';
      exInp.value = String(s.wireExitOffsetPct);
      exInp.addEventListener('input', function () { s.wireExitOffsetPct = Number(exInp.value); renderModule(); });
      exField.appendChild(exInp);
      ctrlCol.appendChild(exField);
    }

    if (s.bondType === 'ball_2017' || s.bondType === 'probe_disturbed') {
      var dmField = el('label', 'pf-slider-field');
      dmField.appendChild(el('span', null, 'Disturbed Pad Metal Area: ' + s.disturbedPct + '% (Undisturbed: ' + (100 - s.disturbedPct) + '%)'));
      var dmInp = document.createElement('input');
      dmInp.type = 'range'; dmInp.min = '0'; dmInp.max = '80'; dmInp.step = '5';
      dmInp.value = String(s.disturbedPct);
      dmInp.addEventListener('input', function () { s.disturbedPct = Number(dmInp.value); renderModule(); });
      dmField.appendChild(dmInp);
      ctrlCol.appendChild(dmField);
    }

    if (s.bondType === 'crescent_2017') {
      var axRow = el('div', 'pf-toggle-row');
      ['y', 'x'].forEach(function (ax) {
        var ab = el('button', 'pf-mini-btn' + (s.axis === ax ? ' is-active' : ''), ax === 'y' ? 'Y-Axis (6-to-12 Ultrasonic)' : 'X-Axis (3-to-9 Skidded)');
        ab.type = 'button';
        ab.addEventListener('click', function () { s.axis = ax; renderModule(); });
        axRow.appendChild(ab);
      });
      ctrlCol.appendChild(axRow);
    }

    if (s.bondType === 'compound_2017') {
      var ovField = el('label', 'pf-slider-field');
      ovField.appendChild(el('span', null, '2nd Bond Overlap on Bottom Bond: ' + s.overlapPct + '% (Min >= 75%)'));
      var ovInp = document.createElement('input');
      ovInp.type = 'range'; ovInp.min = '40'; ovInp.max = '100'; ovInp.step = '1';
      ovInp.value = String(s.overlapPct);
      ovInp.addEventListener('input', function () { s.overlapPct = Number(ovInp.value); renderModule(); });
      ovField.appendChild(ovInp);
      ctrlCol.appendChild(ovField);

      var mRow = el('div', 'pf-toggle-row');
      [true, false].forEach(function (mono) {
        var mb = el('button', 'pf-mini-btn' + (s.isMonometallic === mono ? ' is-active' : ''), mono ? 'Monometallic (Au-on-Au / Al-on-Al)' : 'Bimetallic (Au Ball on Al Wedge)');
        mb.type = 'button';
        mb.addEventListener('click', function () { s.isMonometallic = mono; renderModule(); });
        mRow.appendChild(mb);
      });
      ctrlCol.appendChild(mRow);
    }

    if (s.bondType === 'fine_wedge') {
      var spRow = el('div', 'pf-toggle-row');
      [
        { id: '2017', lbl: 'TM 2017 Fine (1.2–2.0D)' },
        { id: '2010_us', lbl: 'TM 2010 Ultrasonic (1.2–3.0D)' },
        { id: '2010_ts', lbl: 'TM 2010 Thermosonic (1.5–3.0D)' }
      ].forEach(function (sm) {
        var sb = el('button', 'pf-mini-btn' + (s.specMode === sm.id ? ' is-active' : ''), sm.lbl);
        sb.type = 'button';
        sb.addEventListener('click', function () { s.specMode = sm.id; renderModule(); });
        spRow.appendChild(sb);
      });
      ctrlCol.appendChild(spRow);
    }

    var resBox = el('div', 'pf-sim-result is-' + simRes.status);
    resBox.id = 'pfSimResultBox';
    var resTop = el('div', 'pf-sim-res-top');
    resTop.appendChild(el('strong', null, simRes.headline));
    resTop.appendChild(makeClauseBadge(simRes.clause));
    resBox.appendChild(resTop);
    resBox.appendChild(el('div', 'pf-sim-limits', simRes.limitsText));
    resBox.appendChild(el('p', null, simRes.details));
    ctrlCol.appendChild(resBox);
    simGrid.appendChild(ctrlCol);

    var visCol = el('div', 'pf-vis-col');
    visCol.appendChild(renderBondSimSvg(simRes));
    simGrid.appendChild(visCol);
    simCard.appendChild(simGrid);
    sec.appendChild(simCard);

    // Simulator 2: Flat-Loop Pull Force Calculator (V1 = V2 sin theta) + TM 2011 Table I
    var p = state.pull;
    var pullRes = data.computeFlatLoopPull(p);
    var pullCard = el('article', 'pf-card');
    pullCard.appendChild(el('h3', null, 'Flat-Loop Pull Force Calculator (V1 = V2 sin theta) & TM 2011 Table I'));

    var pullGrid = el('div', 'pf-two-col');
    var pCtrl = el('div', 'pf-ctrl-col');

    var wLabel = el('label', 'pf-field-inline');
    wLabel.appendChild(el('span', null, 'Wire Material & Diameter (TM 2011 Table I)'));
    var wSel = document.createElement('select');
    wSel.id = 'pfPullWireSelect';
    data.TM2011_TABLE_I.forEach(function (w) {
      var op = document.createElement('option');
      op.value = w.key;
      op.textContent = w.label + ' (Pre: ' + w.preSealGf + ' gf / Post: ' + w.postSealGf + ' gf)';
      if (w.key === p.wireKey) op.selected = true;
      wSel.appendChild(op);
    });
    wSel.addEventListener('change', function () { p.wireKey = wSel.value; renderModule(); });
    wLabel.appendChild(wSel);
    pCtrl.appendChild(wLabel);

    var condRow = el('div', 'pf-toggle-row');
    ['preseal', 'postseal'].forEach(function (cnd) {
      var cb = el('button', 'pf-mini-btn' + (p.condition === cnd ? ' is-active' : ''), cnd === 'preseal' ? 'Pre-Seal Limit (V2 = ' + pullRes.wire.preSealGf + ' gf)' : 'Post-Seal Limit (V2 = ' + pullRes.wire.postSealGf + ' gf)');
      cb.type = 'button';
      cb.addEventListener('click', function () { p.condition = cnd; renderModule(); });
      condRow.appendChild(cb);
    });
    pCtrl.appendChild(condRow);

    var angField = el('label', 'pf-slider-field');
    angField.appendChild(el('span', null, 'Wire Loop Angle theta: ' + p.angleDeg + ' deg (sin theta = ' + pullRes.sinTheta.toFixed(3) + ')'));
    var angInp = document.createElement('input');
    angInp.id = 'pfPullAngleSlider';
    angInp.type = 'range'; angInp.min = '5'; angInp.max = '90'; angInp.step = '1';
    angInp.value = String(p.angleDeg);
    angInp.addEventListener('input', function () { p.angleDeg = Number(angInp.value); renderModule(); });
    angField.appendChild(angInp);
    pCtrl.appendChild(angField);

    var kpiRow = el('div', 'pf-pull-kpis');
    kpiRow.id = 'pfPullResultOut';
    [
      ['Table I V2', pullRes.v2Gf.toFixed(2) + ' gf'],
      ['Adjusted V1', pullRes.v1Gf.toFixed(2) + ' gf'],
      ['Reduction', '-' + pullRes.reductionPct.toFixed(1) + '%']
    ].forEach(function (kp) {
      var k = el('div', 'pf-pull-kpi');
      k.appendChild(el('span', null, kp[0]));
      k.appendChild(el('strong', null, kp[1]));
      kpiRow.appendChild(k);
    });
    pCtrl.appendChild(kpiRow);
    pCtrl.appendChild(el('div', 'pf-muted', pullRes.warning));
    pullGrid.appendChild(pCtrl);

    var pVis = el('div', 'pf-vis-col');
    pVis.appendChild(renderPullLoopSvg(pullRes));
    pullGrid.appendChild(pVis);
    pullCard.appendChild(pullGrid);
    sec.appendChild(pullCard);

    var drawer = makeInstructorDrawer('Visual Criteria & Heavy-Wire Critiques', [
      'Practical Critique (Heavy Al Wire >4 mil): MIL-STD-883 TM 2017 defines width 1.0D–2.0D, but an over-bonded "Dog Ear" bond at 1.9D can appear visually in-spec while suffering severe heel cracking and low fatigue life. Always inspect for V-groove vs. flat crushed wire.',
      'Magnification Limit: TM 2017 §3.1.5.8.o heel cracks frequently cannot be resolved at 30X–60X stereo zoom — use >60X verification whenever wedge squash exceeds 1.5D.',
      'No Heel-on-Pad Rule: Clarify that MIL-STD-883 does NOT require fine-wire wedge heels to remain completely on the pad.'
    ]);
    if (drawer) sec.appendChild(drawer);
    host.appendChild(sec);
  }

  function renderMatrixTab(host, data) {
    var sec = el('div', 'pf-tab-pane');
    var card = el('article', 'pf-card');
    card.appendChild(el('h3', null, 'Cross-Spec Comparison Matrix: TM 2017 vs. TM 2010 vs. MIL-STD-750 (2069 / 2070 / 2072)'));

    var bar = el('div', 'pf-matrix-controls');
    var inp = document.createElement('input');
    inp.id = 'pfMatrixSearch';
    inp.type = 'search';
    inp.placeholder = 'Filter rows (e.g. rebonding, eutectic, 10 deg, 5 mil, probe, 30X)…';
    inp.value = state.matrixQuery;
    inp.addEventListener('input', function () { state.matrixQuery = inp.value; renderModule(); });
    bar.appendChild(inp);

    var specToggles = el('div', 'pf-toggle-row');
    [
      { k: 'tm2017', lbl: 'TM 2017 (Hybrids)' },
      { k: 'tm2010', lbl: 'TM 2010 (Monolithic)' },
      { k: 'tm2069', lbl: 'TM 2069 (MOSFET)' },
      { k: 'tm2070', lbl: 'TM 2070 (RF GaAs)' },
      { k: 'tm2072', lbl: 'TM 2072 (BJT/FET)' }
    ].forEach(function (sp) {
      var b = el('button', 'pf-mini-btn' + (state.matrixSpecs[sp.k] ? ' is-active' : ''), sp.lbl);
      b.type = 'button';
      b.addEventListener('click', function () {
        state.matrixSpecs[sp.k] = !state.matrixSpecs[sp.k];
        renderModule();
      });
      specToggles.appendChild(b);
    });
    bar.appendChild(specToggles);
    card.appendChild(bar);

    var tblWrap = el('div', 'pf-table-wrap');
    var tbl = document.createElement('table');
    tbl.id = 'pfSpecMatrixTable';
    tbl.className = 'cheat-sheet-table pf-matrix-table';
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    hr.appendChild(el('th', null, 'Inspection Criterion'));
    var cols = [
      { k: 'tm2017', lbl: 'TM 2017 (Hybrids)' },
      { k: 'tm2010', lbl: 'TM 2010 (Monolithic)' },
      { k: 'tm2069', lbl: 'TM 2069 (Power MOSFET)' },
      { k: 'tm2070', lbl: 'TM 2070 (Microwave FET)' },
      { k: 'tm2072', lbl: 'TM 2072 (Transistors)' }
    ];
    cols.forEach(function (c) {
      if (state.matrixSpecs[c.k]) hr.appendChild(el('th', null, c.lbl));
    });
    thead.appendChild(hr);
    tbl.appendChild(thead);

    var tbody = document.createElement('tbody');
    var q = state.matrixQuery.trim().toLowerCase();
    data.SPEC_COMPARISON_MATRIX.forEach(function (row) {
      var haystack = (row.topic + ' ' + row.tm2017 + ' ' + row.tm2010 + ' ' + row.tm2069 + ' ' + row.tm2070 + ' ' + row.tm2072).toLowerCase();
      if (q && haystack.indexOf(q) === -1) return;
      var tr = document.createElement('tr');
      tr.appendChild(el('th', null, row.topic));
      cols.forEach(function (c) {
        if (state.matrixSpecs[c.k]) tr.appendChild(el('td', null, row[c.k]));
      });
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    card.appendChild(tblWrap);
    sec.appendChild(card);

    var drawer = makeInstructorDrawer('Cross-Spec Comparison', [
      'Highlight the eutectic vs. epoxy rule trap: TM 2069 permits partial bonds on eutectic melt (>= 50% eutectic-free), whereas TM 2017 enforces a strict 5-mil epoxy/resin clearance.',
      'Emphasize TM 2072 low-mag authority: A reject observed at 10X–50X cannot be overruled by zooming in to 100X+.'
    ]);
    if (drawer) sec.appendChild(drawer);
    host.appendChild(sec);
  }

  function renderProcessTab(host, data) {
    var sec = el('div', 'pf-tab-pane');

    // 1. Clickable 8-Stage MIL-PRF-38534 Sequence
    var flowCard = el('article', 'pf-card');
    flowCard.appendChild(el('h3', null, 'MIL-PRF-38534 Hybrid Manufacturing & Pre-Cap Inspection Sequence'));
    var flowRow = el('div', 'pf-flow-row');
    data.PROCESS_FLOW_STAGES.forEach(function (st, idx) {
      var b = el('button', 'pf-flow-step' + (state.selectedFlowIdx === idx ? ' is-active' : ''), st.num + '. ' + st.title);
      b.type = 'button';
      b.setAttribute('data-flow-idx', String(idx));
      b.addEventListener('click', function () { state.selectedFlowIdx = idx; renderModule(); });
      flowRow.appendChild(b);
    });
    flowCard.appendChild(flowRow);
    var activeSt = data.PROCESS_FLOW_STAGES[state.selectedFlowIdx] || data.PROCESS_FLOW_STAGES[4];
    var fDet = el('div', 'pf-hier-detail');
    fDet.id = 'pfFlowDetailBox';
    fDet.appendChild(el('strong', null, 'Stage ' + activeSt.num + ': ' + activeSt.title + ' (' + activeSt.spec + ')'));
    fDet.appendChild(el('p', null, activeSt.detail));
    flowCard.appendChild(fDet);
    sec.appendChild(flowCard);

    // 2. Class H vs Class K Screening Table C-IX
    var scrCard = el('article', 'pf-card');
    var scrHead = el('div', 'pf-card-head');
    scrHead.appendChild(el('h3', null, '100% Hybrid Screening (MIL-PRF-38534 Table C-IX) — Class H vs. Class K'));
    var scrFilterRow = el('div', 'pf-toggle-row');
    ['all', 'critical'].forEach(function (f) {
      var fb = el('button', 'pf-mini-btn' + (state.screeningFilter === f ? ' is-active' : ''), f === 'all' ? 'All 11 Steps' : 'Class K Critical Gates Only');
      fb.type = 'button';
      fb.addEventListener('click', function () { state.screeningFilter = f; renderModule(); });
      scrFilterRow.appendChild(fb);
    });
    scrHead.appendChild(scrFilterRow);
    scrCard.appendChild(scrHead);

    var tblWrap = el('div', 'pf-table-wrap');
    var tbl = document.createElement('table');
    tbl.className = 'cheat-sheet-table';
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    ['Screening Step', 'Test Method', 'Class H (Military)', 'Class K (Space)'].forEach(function (h) { hr.appendChild(el('th', null, h)); });
    thead.appendChild(hr);
    tbl.appendChild(thead);
    var tbody = document.createElement('tbody');
    data.SCREENING_TABLE_CIX.forEach(function (row) {
      if (state.screeningFilter === 'critical' && !row.critical) return;
      var tr = document.createElement('tr');
      if (row.critical) tr.className = 'pf-row-critical';
      tr.appendChild(el('th', null, row.step));
      tr.appendChild(el('td', null, row.tm));
      tr.appendChild(el('td', null, row.classH));
      tr.appendChild(el('td', null, row.classK));
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    tblWrap.appendChild(tbl);
    scrCard.appendChild(tblWrap);
    sec.appendChild(scrCard);

    // 3. Process Controls, Group B, Ball Shear, Group C & IMC Analysis
    var pc = data.PROCESS_CONTROLS_AND_QUAL;
    var qualGrid = el('div', 'pf-two-col');

    var c1 = el('article', 'pf-card');
    c1.appendChild(el('h3', null, pc.inlineControls.title));
    var ul1 = el('ul', 'pf-bullet-list');
    pc.inlineControls.triggers.forEach(function (t) { ul1.appendChild(el('li', null, t)); });
    c1.appendChild(ul1);
    c1.appendChild(el('p', 'pf-muted', pc.inlineControls.sampleRule));
    c1.appendChild(el('h4', null, pc.groupB.title));
    c1.appendChild(el('p', null, pc.groupB.bake + ' ' + pc.groupB.samples));
    c1.appendChild(el('p', 'pf-muted', pc.groupB.purpose));
    qualGrid.appendChild(c1);

    var c2 = el('article', 'pf-card');
    c2.appendChild(el('h3', null, pc.ballShear.title));
    c2.appendChild(el('p', null, pc.ballShear.whyUsed));
    c2.appendChild(el('p', 'pf-muted', pc.ballShear.milStatus));
    c2.appendChild(el('h4', null, pc.groupC.title));
    var ul2 = el('ul', 'pf-bullet-list');
    pc.groupC.subgroups.forEach(function (sg) { ul2.appendChild(el('li', null, sg)); });
    c2.appendChild(ul2);
    qualGrid.appendChild(c2);
    sec.appendChild(qualGrid);

    var imcCard = el('article', 'pf-card');
    imcCard.appendChild(el('h3', null, pc.commercialAndImc.title));
    imcCard.appendChild(el('p', null, pc.commercialAndImc.comparison));
    var ul3 = el('ul', 'pf-bullet-list');
    pc.commercialAndImc.imcMethods.forEach(function (im) { ul3.appendChild(el('li', null, im)); });
    imcCard.appendChild(ul3);
    sec.appendChild(imcCard);

    host.appendChild(sec);
  }

  function renderInspectorTab(host, data) {
    var sec = el('div', 'pf-tab-pane');
    var scenarios = data.INSPECTOR_SCENARIOS;
    var answeredCount = Object.keys(state.lab.answers).length;
    var correctCount = 0;
    scenarios.forEach(function (sc) {
      if (state.lab.answers[sc.id] === sc.verdict) correctCount += 1;
    });

    var topCard = el('article', 'pf-card pf-lab-header');
    var topInfo = el('div', null);
    topInfo.appendChild(el('h3', null, '🕵️ "Be the Inspector" Assessment Lab (' + correctCount + '/' + scenarios.length + ' Correct · ' + answeredCount + ' Answered)'));
    topInfo.appendChild(el('p', 'pf-muted', 'Evaluate each real-world scenario as Accept, Marginal, or Reject against MIL-STD-883 / MIL-STD-750 criteria.'));
    topCard.appendChild(topInfo);

    var actRow = el('div', 'pf-toggle-row');
    [
      { id: 'all', lbl: 'All (' + scenarios.length + ')' },
      { id: 'unanswered', lbl: 'Unanswered' },
      { id: 'accept', lbl: 'Accept Cases' },
      { id: 'reject', lbl: 'Reject Cases' }
    ].forEach(function (f) {
      var b = el('button', 'pf-mini-btn' + (state.lab.filter === f.id ? ' is-active' : ''), f.lbl);
      b.type = 'button';
      b.addEventListener('click', function () { state.lab.filter = f.id; renderModule(); });
      actRow.appendChild(b);
    });
    var rstBtn = el('button', 'pf-mini-btn', 'Reset Lab');
    rstBtn.type = 'button';
    rstBtn.addEventListener('click', function () { state.lab.answers = {}; state.lab.revealed = {}; state.lab.polls = {}; renderModule(); });
    actRow.appendChild(rstBtn);
    actRow.appendChild(el('a', 'pf-mini-link', '🔬 Launch 3D Pre-Cap Sim ↗'));
    actRow.lastChild.href = './precap-3d-sim.html';
    actRow.appendChild(el('a', 'pf-mini-link', '⚡ Launch 3D Wire-Bond Lab ↗'));
    actRow.lastChild.href = './wirebond-3d-lab.html';
    topCard.appendChild(actRow);
    sec.appendChild(topCard);

    var grid = el('div', 'pf-lab-grid');
    scenarios.forEach(function (sc) {
      var ans = state.lab.answers[sc.id];
      if (state.lab.filter === 'unanswered' && ans) return;
      if (state.lab.filter === 'accept' && sc.verdict !== 'accept') return;
      if (state.lab.filter === 'reject' && sc.verdict !== 'reject') return;

      var card = el('article', 'pf-card pf-scenario-card');
      card.setAttribute('data-scenario-id', sc.id);
      card.appendChild(el('h4', null, sc.title));
      card.appendChild(renderScenarioSvg(sc));
      card.appendChild(el('p', 'pf-scenario-prompt', sc.prompt));

      var btnRow = el('div', 'pf-decision-row');
      [
        { v: 'accept', lbl: '✓ Accept' },
        { v: 'marginal', lbl: '⚠ Marginal' },
        { v: 'reject', lbl: '✕ Reject' }
      ].forEach(function (opt) {
        var b = el('button', 'pf-dec-btn is-' + opt.v + (ans === opt.v ? ' is-selected' : ''), opt.lbl);
        b.type = 'button';
        b.setAttribute('data-decision', opt.v);
        b.addEventListener('click', function () {
          state.lab.answers[sc.id] = opt.v;
          state.lab.revealed[sc.id] = true;
          renderModule();
        });
        btnRow.appendChild(b);
      });
      card.appendChild(btnRow);

      if (state.mode === 'instructor') {
        var poll = state.lab.polls[sc.id] || { accept: 0, marginal: 0, reject: 0 };
        var pollRow = el('div', 'pf-poll-row');
        pollRow.appendChild(el('span', null, 'Class Poll:'));
        ['accept', 'marginal', 'reject'].forEach(function (pv) {
          var pb = el('button', 'pf-poll-btn', '+1 ' + pv + ' (' + poll[pv] + ')');
          pb.type = 'button';
          pb.addEventListener('click', function () {
            if (!state.lab.polls[sc.id]) state.lab.polls[sc.id] = { accept: 0, marginal: 0, reject: 0 };
            state.lab.polls[sc.id][pv] += 1;
            renderModule();
          });
          pollRow.appendChild(pb);
        });
        var revBtn = el('button', 'pf-poll-btn', state.lab.revealed[sc.id] ? 'Hide Answer' : 'Reveal Verdict');
        revBtn.type = 'button';
        revBtn.addEventListener('click', function () {
          state.lab.revealed[sc.id] = !state.lab.revealed[sc.id];
          renderModule();
        });
        pollRow.appendChild(revBtn);
        card.appendChild(pollRow);
      }

      if (state.lab.revealed[sc.id]) {
        var isRight = ans === sc.verdict;
        var fb = el('div', 'pf-scenario-fb is-' + sc.verdict);
        var fbHead = el('div', 'pf-sim-res-top');
        fbHead.appendChild(el('strong', null, (ans ? (isRight ? '✅ Correct — ' : '❌ Review — ') : '') + sc.verdictLabel));
        fbHead.appendChild(makeClauseBadge(sc.clause));
        fb.appendChild(fbHead);
        fb.appendChild(el('p', null, sc.rationale));
        fb.appendChild(el('p', 'pf-muted', 'Root Cause: ' + sc.rootCause));
        if (state.mode === 'instructor') {
          fb.appendChild(el('div', 'pf-inline-note', '👨‍🏫 ' + sc.instructorCue));
        }
        card.appendChild(fb);
      }

      grid.appendChild(card);
    });
    sec.appendChild(grid);
    host.appendChild(sec);
  }

  function renderModule() {
    var rootEl = document.getElementById(state.mountId);
    var data = getData();
    if (!rootEl || !data) return;

    rootEl.classList.toggle('pf-instructor-mode', state.mode === 'instructor');
    rootEl.replaceChildren();

    // Header Bar + Dual-Mode Toggle
    var header = el('div', 'pf-header');
    var titleWrap = el('div', 'pf-title-wrap');
    titleWrap.appendChild(el('span', 'pf-eyebrow', 'CURRICULUM & INTERACTIVE LAB · MIL-PRF-38534 / 38535 / 19500'));
    titleWrap.appendChild(el('h3', 'pf-title', 'Pre-Cap Visual Inspection & Wirebond Fundamentals'));
    header.appendChild(titleWrap);

    var modeBox = el('div', 'pf-mode-switch');
    [
      { id: 'learner', lbl: '🎓 Learner Mode' },
      { id: 'instructor', lbl: '👨‍🏫 Instructor Mode' }
    ].forEach(function (m) {
      var mb = el('button', 'pf-mode-btn' + (state.mode === m.id ? ' is-active' : ''), m.lbl);
      mb.type = 'button';
      mb.setAttribute('data-pf-mode', m.id);
      mb.addEventListener('click', function () {
        state.mode = m.id;
        renderModule();
      });
      modeBox.appendChild(mb);
    });
    header.appendChild(modeBox);
    rootEl.appendChild(header);

    // 5 Sub-tabs + Jump to 120-Criterion Checklist
    var nav = el('div', 'pf-subtabs');
    nav.setAttribute('role', 'tablist');
    [
      { id: 'standards', lbl: '🏛️ Standards & Hierarchy' },
      { id: 'simulators', lbl: '🔬 Wirebond Criteria & Simulators' },
      { id: 'matrix', lbl: '📊 Cross-Spec Matrix' },
      { id: 'process', lbl: '🔄 Process Flow & Screening' },
      { id: 'inspector', lbl: '🕵️ "Be the Inspector" Lab' }
    ].forEach(function (tb) {
      var b = el('button', 'pf-subtab-btn' + (state.activeTab === tb.id ? ' is-active' : ''), tb.lbl);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', state.activeTab === tb.id ? 'true' : 'false');
      b.setAttribute('data-pf-tab', tb.id);
      b.addEventListener('click', function () {
        state.activeTab = tb.id;
        renderModule();
      });
      nav.appendChild(b);
    });

    var jumpBtn = el('button', 'pf-subtab-jump', '✅ 120-Criterion Checklist ↓');
    jumpBtn.type = 'button';
    jumpBtn.addEventListener('click', function () {
      var target = document.getElementById('precapCriteriaList') || document.querySelector('.precap-kpi-strip');
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    nav.appendChild(jumpBtn);
    rootEl.appendChild(nav);

    var body = el('div', 'pf-body');
    if (state.activeTab === 'standards') renderStandardsTab(body, data);
    else if (state.activeTab === 'simulators') renderSimulatorsTab(body, data);
    else if (state.activeTab === 'matrix') renderMatrixTab(body, data);
    else if (state.activeTab === 'process') renderProcessTab(body, data);
    else renderInspectorTab(body, data);
    rootEl.appendChild(body);
  }

  function init(mountId) {
    if (mountId) state.mountId = mountId;
    state.initialized = true;
    renderModule();
  }

  return {
    init: init,
    renderModule: renderModule,
    getState: function () { return state; }
  };
}));
