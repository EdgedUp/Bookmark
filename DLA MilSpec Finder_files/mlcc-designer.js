(function (root) {
  'use strict';

  var DEFAULT_CASE_SPECS = {
    '0402': { name: '0402', l: 1.00, w: 0.50, h: 0.50, mCover: 50, mSide: 125, mEnd: 100, term: 250 },
    '0603': { name: '0603', l: 1.60, w: 0.81, h: 0.80, mCover: 60, mSide: 175, mEnd: 100, term: 350 },
    '0805': { name: '0805', l: 2.01, w: 1.25, h: 1.25, mCover: 80, mSide: 250, mEnd: 150, term: 500 },
    '1206': { name: '1206', l: 3.20, w: 1.60, h: 1.60, mCover: 100, mSide: 250, mEnd: 150, term: 500 },
    '1210': { name: '1210', l: 3.20, w: 2.50, h: 2.50, mCover: 100, mSide: 250, mEnd: 150, term: 500 },
    '1812': { name: '1812', l: 4.50, w: 3.20, h: 2.79, mCover: 120, mSide: 300, mEnd: 200, term: 610 },
    '2220': { name: '2220', l: 5.70, w: 5.00, h: 2.79, mCover: 150, mSide: 320, mEnd: 220, term: 640 }
  };

  var CASE_ORDER = ['0402', '0603', '0805', '1206', '1210', '1812', '2220'];

  var SCALING_FACTORS = {
    '0402': 1.77, '0603': 1.23, '0805': 1.00,
    '1206': 0.78, '1210': 0.66, '1812': 0.55, '2220': 0.44
  };

  var DIELECTRIC_PRESETS = {
    C0G: { k: 90, grain: 0.5, rc: 10000, biasDrop: 0.01 },
    X7R: { k: 3000, grain: 0.7, rc: 2500, biasDrop: 0.45 },
    X5R: { k: 4500, grain: 0.6, rc: 1500, biasDrop: 0.62 },
    Y5V: { k: 12000, grain: 1.0, rc: 800, biasDrop: 0.82 }
  };

  var GRADES = {
    Commercial: { vPerGrain: 15.0, minGrains: 2, minThick: 1.0, color: '#0d9488' },
    Automotive: { vPerGrain: 8.0, minGrains: 5, minThick: 5.0, color: '#d97706' },
    Military:   { vPerGrain: 4.0, minGrains: 10, minThick: 10.0, color: '#dc2626' },
    Space:      { vPerGrain: 2.0, minGrains: 15, minThick: 15.0, color: '#7c3aed' }
  };

  var MIL_690_C_60 = [0.916, 2.02, 3.11, 4.18, 5.24, 6.29, 7.33, 8.37, 9.40, 10.43, 11.45];
  var MIL_690_C_90 = [2.303, 3.89, 5.32, 6.68, 7.99, 9.27, 10.53, 11.77, 12.99, 14.21, 15.41];

  function formatCap(c) {
    if (!c || isNaN(c)) return '0 pF';
    if (c < 1e-9) return (c * 1e12).toFixed(1) + ' pF';
    if (c < 1e-6) return (c * 1e9).toFixed(1) + ' nF';
    return (c * 1e6).toFixed(2) + ' µF';
  }

  function calcMlccDesign(p) {
    var spec = DEFAULT_CASE_SPECS[p.caseSize] || DEFAULT_CASE_SPECS['0805'];
    var L = spec.l;
    var W = spec.w;
    var H = spec.h;
    var mCover = Number(p.mCover) || spec.mCover;
    var mEnd = Number(p.mEnd) || spec.mEnd;
    var mSide = Number(p.mSide) || spec.mSide;
    var thick = Math.max(0.5, Number(p.thick) || 10);
    var grain = Math.max(0.1, Number(p.grain) || 0.7);
    var elecThick = Math.max(0.2, Number(p.elecThick) || 1.5);
    var K = Math.max(10, Number(p.K) || 3000);
    var grade = GRADES[p.grade] || GRADES.Automotive;
    var refField = Math.max(1, Number(p.refField) || 10);

    var pitchMm = (thick + elecThick) / 1000;
    var activeHAvail = Math.max(0, H - (2 * mCover) / 1000);
    var maxLayers = Math.max(1, Math.floor(activeHAvail / pitchMm));
    var layers = Math.max(1, Math.min(maxLayers, Math.round(Number(p.layers) || 50)));

    var activeL = Math.max(0.05, L - (2 * mEnd) / 1000);
    var activeW = Math.max(0.05, W - (2 * mSide) / 1000);
    var areaM2 = (activeL * 1e-3) * (activeW * 1e-3);
    var e0 = 8.854e-12;
    var kEff = p.fieldDrop ? K * (1 - 0.15 * 0.7) : K;
    var cap = (kEff * e0 * areaM2 * layers) / (thick * 1e-6);

    var gpl = thick / grain;
    var scaleFactor = p.useScaling ? (SCALING_FACTORS[spec.name] || 1.0) : 1.0;
    var effVpG = grade.vPerGrain * scaleFactor;
    var breakdownV = refField * thick;
    var wearoutV = gpl * effVpG;
    var physicalRatedV = Math.min(breakdownV, wearoutV);

    var stdVolts = p.hvMode
      ? [2000, 1500, 1000, 630, 500, 250, 200, 100, 50, 35, 25, 16, 10, 6.3, 4]
      : [100, 50, 35, 25, 16, 10, 6.3, 4];
    var ratedV = physicalRatedV;
    for (var i = 0; i < stdVolts.length; i++) {
      if (physicalRatedV >= stdVolts[i]) { ratedV = stdVolts[i]; break; }
    }

    var preset = DIELECTRIC_PRESETS[p.dielMat] || DIELECTRIC_PRESETS.X7R;
    var ir = cap > 0 ? preset.rc / cap : 0;
    var leakA = ir > 0 ? ratedV / ir : 0;

    var eslMap = { '0402': 0.7e-9, '0603': 0.9e-9, '0805': 1.2e-9, '1206': 1.5e-9, '1210': 1.1e-9, '1812': 1.8e-9, '2220': 2.2e-9 };
    var esl = eslMap[spec.name] || 1.0e-9;
    var rhoNi = 7e-8;
    var rPlate = (rhoNi * (activeL * 0.5)) / ((activeW * 0.5) * (elecThick * 1e-6));
    var esr = (rPlate / layers) + 0.005;

    var mttfYears = 1.5 * Math.pow(8.0 / Math.max(0.2, effVpG), 3.0);
    var fieldStress = ratedV / thick;

    return {
      caseSize: spec.name, L: L, W: W, H: H, termUm: spec.term,
      mCover: mCover, mEnd: mEnd, mSide: mSide,
      thick: thick, grain: grain, gpl: gpl, layers: layers, maxLayers: maxLayers,
      activeL: activeL, activeW: activeW, stackH: layers * pitchMm,
      K: K, kEff: kEff, cap: cap, capFormatted: formatCap(cap),
      breakdownV: breakdownV, wearoutV: wearoutV, physicalRatedV: physicalRatedV, ratedV: ratedV,
      ir: ir, leakA: leakA, esl: esl, esr: esr, mttfYears: mttfYears,
      fieldStress: fieldStress, gradeMinGrains: grade.minGrains, gradeMinThick: grade.minThick,
      passesGrade: gpl >= grade.minGrains && thick >= grade.minThick
    };
  }

  function calcMil690FailureRate(p) {
    var vMult = Math.max(0.5, Number(p.vMult) || 2.0);
    var tempC = Number(p.tempC);
    if (isNaN(tempC)) tempC = 125;
    var timeH = Math.max(1, Number(p.timeH) || 1000);
    var n = Math.max(1, Math.round(Number(p.n) || 40));
    var r = Math.max(0, Math.round(Number(p.r) || 0));
    var cl = String(p.cl || '60');

    var tRatedK = 125 + 273.15;
    var tTestK = tempC + 273.15;
    var kBoltz = 8.617e-5;
    var afVolt = Math.pow(vMult, 3.0);
    var afTemp = Math.exp((1.0 / kBoltz) * (1 / tRatedK - 1 / tTestK));
    var AF = afVolt * afTemp;

    var rawHours = n * timeH;
    var equivHours = rawHours * AF;
    var lookup = cl === '90' ? MIL_690_C_90 : MIL_690_C_60;
    var C = r < lookup.length ? lookup[r] : lookup[lookup.length - 1];
    var lambda = C / equivHours;
    var frPct = lambda * 100000;

    var level = 'None (>2.0%)';
    if (frPct <= 0.001) level = 'S (0.001%/1000h)';
    else if (frPct <= 0.01) level = 'R (0.01%/1000h)';
    else if (frPct <= 0.1) level = 'P (0.1%/1000h)';
    else if (frPct <= 1.0) level = 'M (1.0%/1000h)';
    else if (frPct <= 2.0) level = 'L (2.0%/1000h)';

    var mttfYears = (1 / lambda) / 8760;
    var targetPct = Math.max(0.0001, Number(p.targetPct) || 0.01);
    var reqEquivHours = (C * 100000) / targetPct;
    var reqN = Math.ceil(reqEquivHours / (timeH * AF));

    return {
      AF: AF, rawHours: rawHours, equivHours: equivHours,
      lambda: lambda, frPct: frPct, level: level, mttfYears: mttfYears,
      reqEquivHours: reqEquivHours, reqN: reqN
    };
  }

  function calcMicroReliability(d, r, n) {
    if (!(d > 0)) return 0;
    var ratio = Math.min(1, Math.max(0, r / d));
    return Math.pow(Math.max(0, 1 - Math.pow(ratio, 6)), Math.max(1, n));
  }

  // -------------------- UI Controller --------------------

  var uiState = {
    initialized: false,
    activeSubtab: 'design',
    yaw: 0.62,
    pitch: 0.48,
    cutX: 1.0,
    cutY: 1.0,
    cutZ: 1.0,
    savedDesigns: [],
    screenLot: [],
    screenAge: 0,
    screenInfantFail: 0,
    screenWearoutFail: 0,
    lastRes: null
  };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function themeColors() {
    var cs = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
    return {
      bg: cs ? (cs.getPropertyValue('--surface') || '#f7fafc').trim() : '#f7fafc',
      paper: cs ? (cs.getPropertyValue('--paper') || '#ffffff').trim() : '#ffffff',
      line: cs ? (cs.getPropertyValue('--line') || '#dce6ec').trim() : '#dce6ec',
      ink: cs ? (cs.getPropertyValue('--ink-heading') || '#24364a').trim() : '#24364a',
      muted: cs ? (cs.getPropertyValue('--muted') || '#667586').trim() : '#667586',
      accent: cs ? (cs.getPropertyValue('--accent') || '#17699b').trim() : '#17699b',
      green: cs ? (cs.getPropertyValue('--green') || '#24725f').trim() : '#24725f',
      warn: cs ? (cs.getPropertyValue('--warn') || '#8c5a1f').trim() : '#8c5a1f',
      danger: cs ? (cs.getPropertyValue('--danger') || '#a24545').trim() : '#a24545'
    };
  }

  function prepCanvas(canvas, defaultW, defaultH) {
    if (!canvas || !canvas.getContext) return null;
    var w = Math.max(240, canvas.clientWidth || defaultW || 420);
    var h = Math.max(160, canvas.clientHeight || defaultH || 220);
    var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: w, h: h };
  }

  function shadeHex(hex, factor) {
    var c = String(hex || '#b7895c').replace('#', '');
    var r = Math.max(0, Math.min(255, Math.round(parseInt(c.slice(0, 2), 16) * factor)));
    var g = Math.max(0, Math.min(255, Math.round(parseInt(c.slice(2, 4), 16) * factor)));
    var b = Math.max(0, Math.min(255, Math.round(parseInt(c.slice(4, 6), 16) * factor)));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function readParams() {
    function v(id, fallback) {
      var n = document.getElementById(id);
      return n ? n.value : fallback;
    }
    function chk(id) {
      var n = document.getElementById(id);
      return !!(n && n.checked);
    }
    return {
      caseSize: v('mlccCaseSize', '0805'),
      mCover: v('mlccCover', 80),
      mEnd: v('mlccEnd', 150),
      mSide: v('mlccSide', 250),
      dielMat: v('mlccDielMat', 'X7R'),
      grain: v('mlccGrain', 0.7),
      K: v('mlccK', 3000),
      thick: v('mlccThick', 10),
      layers: v('mlccLayers', 50),
      grade: v('mlccGrade', 'Automotive'),
      hvMode: chk('mlccHvMode'),
      showGrain: chk('mlccShowGrain'),
      showActive: chk('mlccShowActive'),
      useScaling: chk('mlccUseScaling'),
      fieldDrop: v('mlccDielModel', 'constant') === 'field_drop',
      refField: v('mlccRefField', 10),
      elecThick: v('mlccElecThick', 1.5)
    };
  }

  function draw3dCutaway(res) {
    var c = prepCanvas(document.getElementById('mlcc3dCanvas'), 520, 290);
    if (!c) return;
    var ctx = c.ctx, w = c.w, h = c.h;
    var tc = themeColors();
    ctx.fillStyle = tc.bg;
    ctx.fillRect(0, 0, w, h);

    var cosY = Math.cos(uiState.yaw), sinY = Math.sin(uiState.yaw);
    var cosP = Math.cos(uiState.pitch), sinP = Math.sin(uiState.pitch);
    function rot(x, y, z) {
      var x1 = x * cosY - y * sinY;
      var y1 = x * sinY + y * cosY;
      return { x: x1, y: y1 * cosP - z * sinP, z: y1 * sinP + z * cosP };
    }
    var scale = Math.min(w * 0.56 / Math.max(res.L, 0.8), h * 0.48 / Math.max(res.W + res.H, 0.8));
    var cx = w * 0.5, cy = h * 0.56;
    function proj(x, y, z) {
      var r = rot(x, y, z);
      return { x: cx + r.x * scale, y: cy - r.z * scale, depth: r.y };
    }

    var faces = [];
    function addBox(x0, x1, y0, y1, z0, z1, hex, alpha) {
      if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
      var verts = [
        [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
        [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]
      ];
      var quads = [
        { i: [4, 5, 6, 7], n: [0, 0, 1], f: 1.08 },
        { i: [0, 3, 2, 1], n: [0, 0, -1], f: 0.55 },
        { i: [0, 1, 5, 4], n: [0, -1, 0], f: 0.88 },
        { i: [2, 3, 7, 6], n: [0, 1, 0], f: 0.72 },
        { i: [1, 2, 6, 5], n: [1, 0, 0], f: 0.78 },
        { i: [3, 0, 4, 7], n: [-1, 0, 0], f: 0.96 }
      ];
      quads.forEach(function (q) {
        var nr = rot(q.n[0], q.n[1], q.n[2]);
        if (nr.y > 0.06) return;
        var p2 = q.i.map(function (idx) { return proj(verts[idx][0], verts[idx][1], verts[idx][2]); });
        var d = p2.reduce(function (s, pt) { return s + pt.depth; }, 0) / 4;
        faces.push({ pts: p2, depth: d, fill: shadeHex(hex, q.f), alpha: alpha || 1 });
      });
    }

    var cutX = uiState.cutX, cutY = uiState.cutY, cutZ = uiState.cutZ;
    var hx = res.L * 0.5, hy = res.W * 0.5, hz = res.H;
    var xMax = -hx + ((cutX + 1) / 2) * res.L;
    var yMax = -hy + ((cutY + 1) / 2) * res.W;
    var zMax = Math.max(0.05, ((cutZ + 1) / 2) * hz);

    var termL = Math.min(res.L * 0.18, (res.termUm || 400) / 1000);
    // Ceramic core (clipped by cut planes)
    var cx0 = -hx + termL, cx1 = Math.min(xMax, hx - termL);
    if (cx1 > cx0) addBox(cx0, cx1, -hy, yMax, 0, zMax, '#b88958', 0.94);

    // Left & right metallic terminations
    var lx1 = Math.min(xMax, -hx + termL);
    if (lx1 > -hx) addBox(-hx, lx1, -hy - 0.01, yMax + 0.01, 0, zMax + 0.01, '#b8c4d0', 1);
    if (xMax > hx - termL) addBox(hx - termL, xMax, -hy - 0.01, yMax + 0.01, 0, zMax + 0.01, '#b8c4d0', 1);

    // Internal alternating Ni electrode plates (visible when cut open)
    var visLayers = Math.min(18, Math.max(4, Math.round(res.layers / 5)));
    var aH0 = res.mCover / 1000;
    var aH1 = Math.min(zMax, hz - aH0);
    var aY0 = -res.activeW * 0.5;
    var aY1 = Math.min(yMax, res.activeW * 0.5);
    if (aH1 > aH0 && aY1 > aY0) {
      for (var li = 0; li < visLayers; li++) {
        var ez = aH0 + ((li + 0.5) / visLayers) * (aH1 - aH0);
        var isEven = li % 2 === 0;
        var ex0 = isEven ? -hx + termL * 0.65 : -res.activeL * 0.5;
        var ex1 = Math.min(xMax, isEven ? res.activeL * 0.5 : hx - termL * 0.65);
        if (ex1 > ex0) {
          addBox(ex0, ex1, aY0, aY1, ez, ez + Math.max(0.015, (aH1 - aH0) / (visLayers * 2.5)), isEven ? '#475569' : '#64748b', 1);
        }
      }
      if (readParams().showActive) {
        addBox(-res.activeL * 0.5, Math.min(xMax, res.activeL * 0.5), aY0, aY1, aH0, aH1, '#38bdf8', 0.25);
      }
    }

    faces.sort(function (a, b) { return b.depth - a.depth; });
    faces.forEach(function (f) {
      ctx.save();
      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      for (var i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
      ctx.closePath();
      ctx.fillStyle = f.fill;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
      ctx.restore();
    });

    ctx.fillStyle = tc.ink;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(res.caseSize + ' · ' + res.L.toFixed(2) + '×' + res.W.toFixed(2) + '×' + res.H.toFixed(2) + ' mm · ' + res.layers + ' layers', 12, 18);
  }

  function drawMicroAndXSection(res) {
    var tc = themeColors();
    // 1. Microstructure Canvas
    var m = prepCanvas(document.getElementById('mlccMicroCanvas'), 340, 180);
    if (m) {
      var ctx = m.ctx, w = m.w, h = m.h;
      ctx.fillStyle = '#0b1322';
      ctx.fillRect(0, 0, w, h);
      var pad = 16, elecH = (h - 2 * pad) * 0.16, dielH = (h - 2 * pad) * 0.68;
      ctx.fillStyle = '#64748b';
      ctx.fillRect(pad, pad, w - 2 * pad, elecH);
      ctx.fillRect(pad, pad + elecH + dielH, w - 2 * pad, elecH);
      ctx.fillStyle = '#d4a373';
      ctx.fillRect(pad, pad + elecH, w - 2 * pad, dielH);

      var visualG = Math.min(24, Math.max(1, Math.round(res.gpl)));
      var rowH = dielH / visualG;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 1;
      for (var r = 0; r < visualG; r++) {
        var gy = pad + elecH + r * rowH;
        ctx.beginPath();
        ctx.moveTo(pad, gy);
        ctx.lineTo(w - pad, gy);
        ctx.stroke();
        var cols = Math.max(4, Math.round((w - 2 * pad) / Math.max(8, rowH * 1.4)));
        for (var col = 1; col < cols; col++) {
          var gx = pad + (col + (r % 2) * 0.45) * ((w - 2 * pad) / cols);
          if (gx < w - pad) {
            ctx.beginPath();
            ctx.moveTo(gx, gy);
            ctx.lineTo(gx, gy + rowH);
            ctx.stroke();
          }
        }
      }
      var pass = res.gpl >= res.gradeMinGrains;
      ctx.fillStyle = pass ? '#22c55e' : '#ef4444';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText(res.gpl.toFixed(1) + ' grains/layer (min ' + res.gradeMinGrains + ' for ' + document.getElementById('mlccGrade').value + ')', pad + 4, h - 4);
    }

    // 2. Physical X-Section + Stress Gauge
    var x = prepCanvas(document.getElementById('mlccXsecCanvas'), 460, 170);
    if (x) {
      var xctx = x.ctx, xw = x.w, xh = x.h;
      xctx.fillStyle = tc.bg;
      xctx.fillRect(0, 0, xw, xh);
      var bx = 36, by = 22, bw = xw * 0.56, bh = xh - 44;
      xctx.fillStyle = '#c5cdd6';
      xctx.fillRect(bx, by, 18, bh);
      xctx.fillRect(bx + bw - 18, by, 18, bh);
      xctx.fillStyle = '#c99b68';
      xctx.fillRect(bx + 18, by, bw - 36, bh);
      var nShow = Math.min(14, Math.max(4, Math.round(res.layers / 8)));
      for (var i = 0; i < nShow; i++) {
        var py = by + 12 + (i / Math.max(1, nShow - 1)) * (bh - 24);
        xctx.fillStyle = '#1e293b';
        if (i % 2 === 0) xctx.fillRect(bx + 18, py, bw - 48, 2);
        else xctx.fillRect(bx + 30, py, bw - 48, 2);
      }
      // Stress bar on right
      var sx = bx + bw + 26, sw = xw - sx - 18;
      xctx.fillStyle = tc.ink;
      xctx.font = '700 11px system-ui, sans-serif';
      xctx.fillText('Field Stress: ' + res.fieldStress.toFixed(1) + ' V/µm', sx, by + 14);
      xctx.fillStyle = tc.muted;
      xctx.font = '600 10.5px system-ui, sans-serif';
      xctx.fillText('Breakdown: ' + res.breakdownV.toFixed(0) + ' V', sx, by + 34);
      xctx.fillText('Wearout: ' + res.wearoutV.toFixed(0) + ' V', sx, by + 50);
      xctx.fillText('Rated V: ' + res.ratedV.toFixed(1) + ' V', sx, by + 66);
      var barPct = Math.min(1, res.fieldStress / 20);
      xctx.fillStyle = tc.line;
      xctx.fillRect(sx, by + 80, sw, 10);
      xctx.fillStyle = res.fieldStress > 10 ? tc.danger : res.fieldStress > 5 ? tc.warn : tc.green;
      xctx.fillRect(sx, by + 80, sw * barPct, 10);
    }
  }

  function drawLineChart(canvasId, title, seriesList, xLabels, yMin, yMax, yUnit) {
    var c = prepCanvas(document.getElementById(canvasId), 420, 190);
    if (!c) return;
    var ctx = c.ctx, w = c.w, h = c.h, tc = themeColors();
    ctx.fillStyle = tc.bg;
    ctx.fillRect(0, 0, w, h);
    var pl = 44, pr = 14, pt = 24, pb = 26, cw = w - pl - pr, ch = h - pt - pb;

    ctx.strokeStyle = tc.line;
    ctx.lineWidth = 0.8;
    for (var gi = 0; gi <= 4; gi++) {
      var gy = pt + (gi / 4) * ch;
      ctx.beginPath(); ctx.moveTo(pl, gy); ctx.lineTo(w - pr, gy); ctx.stroke();
      var val = yMax - (gi / 4) * (yMax - yMin);
      ctx.fillStyle = tc.muted;
      ctx.font = '600 9.5px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(val.toFixed(val >= 10 || val <= -10 ? 0 : 1) + (yUnit || ''), pl - 5, gy + 3);
    }

    seriesList.forEach(function (ser) {
      ctx.strokeStyle = ser.color || tc.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ser.points.forEach(function (yv, idx) {
        var px = pl + (idx / Math.max(1, ser.points.length - 1)) * cw;
        var norm = Math.max(0, Math.min(1, (yv - yMin) / Math.max(1e-9, yMax - yMin)));
        var py = pt + (1 - norm) * ch;
        if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
    });

    ctx.fillStyle = tc.muted;
    ctx.font = '600 9.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    (xLabels || []).forEach(function (lbl, idx) {
      var lx = pl + (idx / Math.max(1, xLabels.length - 1)) * cw;
      ctx.fillText(lbl, lx, h - 7);
    });
    ctx.fillStyle = tc.ink;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, pl, 15);
  }

  function drawPerfCharts(res) {
    var zPts = [];
    var freqs = ['100 Hz', '1 kHz', '10 kHz', '100 kHz', '1 MHz', '10 MHz', '100 MHz', '1 GHz'];
    for (var i = 0; i < freqs.length; i++) {
      var f = Math.pow(10, i + 2);
      var w = 2 * Math.PI * f;
      var xc = 1 / (w * Math.max(1e-13, res.cap));
      var xl = w * res.esl;
      var z = Math.sqrt(res.esr * res.esr + Math.pow(xl - xc, 2));
      zPts.push(Math.log10(Math.max(1e-3, z)));
    }
    drawLineChart('mlccFreqChart', 'Impedance |Z| (log10 Ω) vs Frequency (SRF)', [{ color: '#0ea5e9', points: zPts }], freqs, -3, 5, '');

    var preset = DIELECTRIC_PRESETS[document.getElementById('mlccDielMat').value] || DIELECTRIC_PRESETS.X7R;
    var dcPts = [];
    var vLabels = ['0%', '20%', '40%', '60%', '80%', '100%'];
    for (var vi = 0; vi < vLabels.length; vi++) {
      var frac = vi / 5;
      dcPts.push(-preset.biasDrop * 100 * Math.pow(frac, 1.35));
    }
    drawLineChart('mlccDcBiasChart', 'DC Bias Capacitance Shift (ΔC%) vs % Rated V', [{ color: '#f97316', points: dcPts }], vLabels, -90, 5, '%');
  }

  function renderDatasheetMatrix() {
    var wrap = document.getElementById('mlccMatrixWrap');
    var sweepEl = document.getElementById('mlccSweepMatrix');
    if (!wrap) return;
    var gradeName = document.getElementById('mlccGrade').value;
    var grade = GRADES[gradeName] || GRADES.Automotive;
    var thick = Number(document.getElementById('mlccMatrixThick').value) || 10;
    var hvMode = !!(document.getElementById('mlccHvMode') && document.getElementById('mlccHvMode').checked);
    var stdVolts = hvMode ? [1000, 630, 500, 250, 100, 50, 25, 16, 10] : [100, 50, 35, 25, 16, 10, 6.3, 4];

    if (sweepEl) {
      sweepEl.replaceChildren();
      var tblS = el('table', 'cheat-sheet-table');
      var thS = el('thead');
      var trH = el('tr');
      ['Case', '5 µm Rated V', '10 µm Rated V', '20 µm Rated V', '50 µm Rated V'].forEach(function (h) {
        trH.appendChild(el('th', '', h));
      });
      thS.appendChild(trH);
      tblS.appendChild(thS);
      var tbS = el('tbody');
      CASE_ORDER.forEach(function (cs) {
        var r = el('tr');
        r.appendChild(el('td', '', cs));
        [5, 10, 20, 50].forEach(function (t) {
          var d = calcMlccDesign({ caseSize: cs, thick: t, grade: gradeName, hvMode: hvMode, layers: 60 });
          r.appendChild(el('td', '', d.ratedV.toFixed(0) + ' V (' + d.gpl.toFixed(1) + ' g/l)'));
        });
        tbS.appendChild(r);
      });
      tblS.appendChild(tbS);
      sweepEl.appendChild(tblS);
    }

    var capTargets = [
      { lbl: '100 pF', f: 1e-10 }, { lbl: '1 nF', f: 1e-9 }, { lbl: '10 nF', f: 1e-8 },
      { lbl: '47 nF', f: 4.7e-8 }, { lbl: '100 nF', f: 1e-7 }, { lbl: '470 nF', f: 4.7e-7 },
      { lbl: '1 µF', f: 1e-6 }, { lbl: '4.7 µF', f: 4.7e-6 }, { lbl: '10 µF', f: 1e-5 }, { lbl: '22 µF', f: 2.2e-5 }
    ];
    wrap.replaceChildren();
    var tbl = el('table', 'cheat-sheet-table mlcc-matrix-table');
    var thead = el('thead');
    var hr = el('tr');
    hr.appendChild(el('th', '', 'Case'));
    capTargets.forEach(function (ct) { hr.appendChild(el('th', '', ct.lbl)); });
    thead.appendChild(hr);
    tbl.appendChild(thead);

    var tbody = el('tbody');
    CASE_ORDER.forEach(function (cs) {
      var tr = el('tr');
      tr.appendChild(el('td', 'mlcc-matrix-case', cs));
      capTargets.forEach(function (ct) {
        var spec = DEFAULT_CASE_SPECS[cs];
        var areaM2 = ((spec.l - (2 * spec.mEnd) / 1000) * 1e-3) * ((spec.w - (2 * spec.mSide) / 1000) * 1e-3);
        var cPerLayer = (3000 * 8.854e-12 * areaM2) / (thick * 1e-6);
        var reqLayers = Math.max(1, Math.ceil(ct.f / Math.max(1e-15, cPerLayer)));
        var maxL = Math.floor((spec.h - (2 * spec.mCover) / 1000) / ((thick + 1.5) / 1000));
        var td = el('td', 'mlcc-matrix-cell');
        if (reqLayers <= maxL && thick >= grade.minThick) {
          var d = calcMlccDesign({ caseSize: cs, thick: thick, layers: reqLayers, grade: gradeName, hvMode: hvMode });
          var btn = el('button', 'mlcc-cell-btn', d.ratedV.toFixed(0) + 'V');
          btn.type = 'button';
          btn.title = cs + ' · ' + ct.lbl + ' · ' + reqLayers + ' layers · ' + d.ratedV.toFixed(0) + 'V (' + gradeName + ')';
          if (reqLayers > 300) btn.classList.add('is-warn');
          btn.addEventListener('click', function () {
            document.getElementById('mlccCaseSize').value = cs;
            document.getElementById('mlccThick').value = thick;
            document.getElementById('mlccLayers').value = reqLayers;
            activateSubtab('design');
            updateAll();
          });
          td.appendChild(btn);
        } else {
          td.appendChild(el('span', 'mlcc-cell-na', '—'));
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    wrap.appendChild(tbl);
  }

  function renderReliabilityAndTradeoff(res) {
    var wf = prepCanvas(document.getElementById('mlccWaterfallCanvas'), 460, 200);
    if (wf) {
      var ctx = wf.ctx, w = wf.w, h = wf.h, tc = themeColors();
      ctx.fillStyle = tc.bg;
      ctx.fillRect(0, 0, w, h);
      var bars = [
        { lbl: 'Breakdown', v: res.breakdownV, col: '#0ea5e9' },
        { lbl: 'Wearout', v: res.wearoutV, col: '#8b5cf6' },
        { lbl: 'Rated V', v: res.ratedV, col: '#22c55e' }
      ];
      var maxV = Math.max(10, Math.max.apply(null, bars.map(function (b) { return b.v; })));
      var bw = 64, gap = (w - 80 - bars.length * bw) / 2;
      bars.forEach(function (b, i) {
        var bx = 40 + i * (bw + gap);
        var bh = Math.max(8, (b.v / maxV) * (h - 68));
        var by = h - 32 - bh;
        ctx.fillStyle = b.col;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = tc.ink;
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.v.toFixed(0) + ' V', bx + bw / 2, by - 6);
        ctx.fillStyle = tc.muted;
        ctx.fillText(b.lbl, bx + bw / 2, h - 12);
      });
    }

    var pts = [];
    var tLabels = ['2 µm', '5 µm', '10 µm', '15 µm', '20 µm', '30 µm'];
    [2, 5, 10, 15, 20, 30].forEach(function (t) {
      var areaM2 = (res.activeL * 1e-3) * (res.activeW * 1e-3);
      var c1 = (res.kEff * 8.854e-12 * areaM2) / (t * 1e-6);
      pts.push(Math.min(1000, Math.ceil(res.cap / Math.max(1e-15, c1))));
    });
    drawLineChart('mlccTradeoffCanvas', 'Layers Required to Hold ' + res.capFormatted + ' vs Thickness', [{ color: '#7c3aed', points: pts }], tLabels, 0, Math.max(100, Math.max.apply(null, pts)), '');
  }

  function renderSimulationAndScaling() {
    var listEl = document.getElementById('mlccSavedList');
    var tbody = document.getElementById('mlccSimTableBody');
    if (listEl && tbody) {
      listEl.replaceChildren();
      tbody.replaceChildren();
      var appV = Number(document.getElementById('mlccAppV').value) || 5;
      var appT = Number(document.getElementById('mlccAppT').value) || 85;
      var qty = Number(document.getElementById('mlccSysQty').value) || 1;
      document.getElementById('mlccAppVDisp').textContent = appV + ' V';
      document.getElementById('mlccAppTDisp').textContent = appT + ' °C';
      document.getElementById('mlccQtyDisp').textContent = qty + '×';

      if (!uiState.savedDesigns.length) {
        listEl.appendChild(el('p', 'mlcc-empty-msg', 'No designs saved yet. Click "+ Save Design to Library" in Design Studio.'));
      } else {
        var series = [];
        var palette = ['#0ea5e9', '#f97316', '#22c55e', '#a855f7', '#ef4444'];
        uiState.savedDesigns.forEach(function (d, idx) {
          var row = el('div', 'mlcc-saved-item');
          row.appendChild(el('span', '', d.caseSize + ' · ' + d.capFormatted + ' · ' + d.ratedV.toFixed(0) + 'V (' + d.grade + ')'));
          var rm = el('button', 'export-button', '×');
          rm.type = 'button';
          rm.addEventListener('click', function () {
            uiState.savedDesigns.splice(idx, 1);
            renderSimulationAndScaling();
          });
          row.appendChild(rm);
          listEl.appendChild(row);

          var afV = Math.pow(Math.max(0.1, appV / Math.max(1, d.ratedV)), 3.0);
          var afT = Math.exp((1 / 8.617e-5) * (1 / 398.15 - 1 / (appT + 273.15)));
          var sysMttf = (d.mttfYears / Math.max(1e-4, afV * afT)) / qty;
          var fit = 1e9 / Math.max(1, sysMttf * 8760);

          var tr = el('tr');
          [d.caseSize + ' ' + d.capFormatted, d.grade, (appV / d.ratedV * 100).toFixed(0) + '% V', (appV / d.thick).toFixed(2) + ' V/µm',
            sysMttf > 1000 ? '>1000 yr' : sysMttf.toFixed(1) + ' yr', fit.toFixed(2)].forEach(function (txt) {
            tr.appendChild(el('td', '', txt));
          });
          tbody.appendChild(tr);

          var surv = [];
          for (var yr = 0; yr <= 5; yr++) surv.push(100 * Math.exp(-(yr * 8760) / Math.max(1, sysMttf * 8760)));
          series.push({ color: palette[idx % palette.length], points: surv });
        });
        drawLineChart('mlccSimChart', 'Projected Survival (%) Over 0–25 Years', series, ['0y', '5y', '10y', '15y', '20y', '25y'], 0, 100, '%');
      }
    }

    // Scaling Table & Chart
    var stBody = document.getElementById('mlccScalingBody');
    if (stBody) {
      stBody.replaceChildren();
      var sPts = [];
      CASE_ORDER.forEach(function (cs) {
        var f = SCALING_FACTORS[cs];
        sPts.push(f);
        var tr = el('tr');
        tr.appendChild(el('td', '', cs));
        tr.appendChild(el('td', '', f.toFixed(2) + '×'));
        tr.appendChild(el('td', '', (10 / f).toFixed(1) + ' µm'));
        stBody.appendChild(tr);
      });
      drawLineChart('mlccScalingChart', 'NASA NEPP Chip Size Scaling Factor (S)', [{ color: '#0ea5e9', points: sPts }], CASE_ORDER, 0, 2.0, '×');
    }

    // Microstructure reliability phi = [1 - (r/d)^6]^N
    var md = Number(document.getElementById('mlccMicroD').value) || 5.0;
    var mr = Number(document.getElementById('mlccMicroR').value) || 0.8;
    var mn = Number(document.getElementById('mlccMicroN').value) || 200;
    var phiPts = [];
    var nLabels = [];
    for (var s = 0; s <= 5; s++) {
      var nCur = Math.max(1, Math.round((s / 5) * mn));
      nLabels.push(String(nCur));
      phiPts.push(calcMicroReliability(md, mr, nCur) * 100);
    }
    drawLineChart('mlccMicroRelChart', 'Microstructure Survival φ = [1 − (r/d)⁶]ᴺ (%)', [{ color: '#22c55e', points: phiPts }], nLabels, 0, 100, '%');
  }

  function updateFrUi() {
    var vMult = document.getElementById('mlccFrVoltMult').value;
    var temp = document.getElementById('mlccFrTemp').value;
    var time = document.getElementById('mlccFrTime').value;
    var n = document.getElementById('mlccFrN').value;
    var r = document.getElementById('mlccFrR').value;
    var cl = document.getElementById('mlccFrCL').value;
    var targetPct = document.getElementById('mlccFrTarget').value;

    document.getElementById('mlccFrMultDisp').textContent = Number(vMult).toFixed(1) + '×';
    document.getElementById('mlccFrTempDisp').textContent = temp + ' °C';
    document.getElementById('mlccFrTimeDisp').textContent = time + ' h';
    document.getElementById('mlccFrNDisp').textContent = n;
    document.getElementById('mlccFrRDisp').textContent = r;

    var res = calcMil690FailureRate({ vMult: vMult, tempC: temp, timeH: time, n: n, r: r, cl: cl, targetPct: targetPct });
    document.getElementById('mlccFrAF').textContent = res.AF.toFixed(1) + '×';
    document.getElementById('mlccFrRawH').textContent = res.rawHours.toLocaleString() + ' h';
    document.getElementById('mlccFrEquivH').textContent = Math.round(res.equivHours).toLocaleString() + ' h';
    document.getElementById('mlccFrLambda').textContent = res.frPct.toExponential(3) + ' %/1000h';
    document.getElementById('mlccFrLevel').textContent = res.level;
    document.getElementById('mlccFrMttf').textContent = res.mttfYears > 1000 ? '>1000 years' : res.mttfYears.toFixed(1) + ' years';
    document.getElementById('mlccFrReqH').textContent = Math.round(res.reqEquivHours).toLocaleString() + ' h';
    document.getElementById('mlccFrReqN').textContent = res.reqN.toLocaleString() + ' pcs';
  }

  function initScreeningLot() {
    var defectPct = Number(document.getElementById('mlccScrDefect').value) || 2.0;
    var beta = Number(document.getElementById('mlccScrBeta').value) || 3.0;
    document.getElementById('mlccScrDefectDisp').textContent = defectPct.toFixed(1) + '%';
    document.getElementById('mlccScrBetaDisp').textContent = beta.toFixed(1);
    uiState.screenLot = [];
    uiState.screenAge = 0;
    uiState.screenInfantFail = 0;
    uiState.screenWearoutFail = 0;
    for (var i = 0; i < 400; i++) {
      var isInfant = Math.random() < defectPct / 100;
      var failH = isInfant ? (10 + Math.random() * 180) : (1e5 * Math.pow(-Math.log(Math.max(0.001, 1 - Math.random())), 1 / beta));
      uiState.screenLot.push({ infant: isInfant, failH: failH, dead: false });
    }
    drawScreening();
  }

  function stepScreening(hours) {
    var vMult = Number(document.getElementById('mlccScrVolts').value) || 2.0;
    var tempC = Number(document.getElementById('mlccScrTemp').value) || 125;
    document.getElementById('mlccScrVoltsDisp').textContent = vMult.toFixed(1) + '×';
    document.getElementById('mlccScrTempDisp').textContent = tempC + ' °C';
    document.getElementById('mlccScrTimeDisp').textContent = (document.getElementById('mlccScrTime').value) + ' h';
    var af = Math.pow(vMult, 3.0) * Math.exp((1 / 8.617e-5) * (1 / 398.15 - 1 / (tempC + 273.15)));
    document.getElementById('mlccScrAF').textContent = af.toFixed(1) + '×';
    document.getElementById('mlccScrEquiv').textContent = Math.round(hours * af).toLocaleString() + ' h';
    if (hours > 0) {
      uiState.screenAge += hours * af;
      uiState.screenLot.forEach(function (u) {
        if (!u.dead && uiState.screenAge >= u.failH) {
          u.dead = true;
          if (u.infant) uiState.screenInfantFail++; else uiState.screenWearoutFail++;
        }
      });
    }
    drawScreening();
  }

  function drawScreening() {
    var total = uiState.screenLot.length || 1;
    var alive = uiState.screenLot.filter(function (u) { return !u.dead; }).length;
    document.getElementById('mlccScrStatAge').textContent = Math.round(uiState.screenAge).toLocaleString() + ' eq-h';
    document.getElementById('mlccScrStatYield').textContent = ((alive / total) * 100).toFixed(1) + '%';
    document.getElementById('mlccScrStatInf').textContent = String(uiState.screenInfantFail);
    document.getElementById('mlccScrStatWear').textContent = String(uiState.screenWearoutFail);

    var pop = prepCanvas(document.getElementById('mlccScrPopCanvas'), 460, 175);
    if (pop) {
      var ctx = pop.ctx, w = pop.w, h = pop.h, tc = themeColors();
      ctx.fillStyle = tc.bg;
      ctx.fillRect(0, 0, w, h);
      var cols = 40, rows = 10, dx = (w - 20) / cols, dy = (h - 28) / rows;
      uiState.screenLot.forEach(function (u, i) {
        var r = Math.floor(i / cols), c = i % cols;
        ctx.fillStyle = !u.dead ? tc.green : (u.infant ? tc.danger : tc.warn);
        ctx.fillRect(10 + c * dx, 20 + r * dy, Math.max(2, dx - 2), Math.max(2, dy - 2));
      });
      ctx.fillStyle = tc.ink;
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText('Lot Population Map (400 sampled units)', 10, 14);
    }

    var btPts = [];
    var btLbl = ['0h', '100h', '1kh', '10kh', '50kh', '100kh'];
    [1, 100, 1000, 10000, 50000, 100000].forEach(function (t) {
      var inf = 0.8 * Math.exp(-t / 120);
      var wear = 0.02 * Math.pow(t / 30000, 2);
      btPts.push(Math.min(1.0, inf + 0.03 + wear));
    });
    drawLineChart('mlccBathtubCanvas', 'Bathtub Hazard Rate λ(t) Profile', [{ color: '#8b5cf6', points: btPts }], btLbl, 0, 1.0, '');
  }

  var MLCC_DRAFT_KEY = 'dla_mlcc_draft_v1';
  var MLCC_FIELD_IDS = [
    'mlccCaseSize', 'mlccCover', 'mlccEnd', 'mlccSide', 'mlccDielMat', 'mlccGrain',
    'mlccK', 'mlccThick', 'mlccLayers', 'mlccGrade', 'mlccHvMode', 'mlccShowGrain',
    'mlccShowActive', 'mlccUseScaling', 'mlccDielModel', 'mlccRefField', 'mlccElecThick',
    'mlccMatrixThick', 'mlccAppV', 'mlccAppT', 'mlccSysQty', 'mlccGplInput'
  ];

  function captureMlccFields() {
    var fields = {};
    if (typeof document === 'undefined') return fields;
    MLCC_FIELD_IDS.forEach(function (id) {
      var n = document.getElementById(id);
      if (!n) return;
      fields[id] = n.type === 'checkbox' ? Boolean(n.checked) : n.value;
    });
    return fields;
  }

  function loadMlccDraft() {
    if (typeof localStorage === 'undefined') return null;
    try {
      var raw = localStorage.getItem(MLCC_DRAFT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function saveMlccDraft() {
    if (uiState.suppressDraftSave || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(MLCC_DRAFT_KEY, JSON.stringify({
        version: 1,
        activeSubtab: uiState.activeSubtab || 'design',
        fields: captureMlccFields(),
        savedDesigns: Array.isArray(uiState.savedDesigns) ? uiState.savedDesigns : [],
        updatedAt: new Date().toISOString()
      }));
    } catch (e) { /* quota ignore */ }
  }

  function clearMlccDraft() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(MLCC_DRAFT_KEY);
    } catch (e) { /* ignore */ }
  }

  function activateSubtab(name) {
    uiState.activeSubtab = name;
    Array.prototype.forEach.call(document.querySelectorAll('.mlcc-subtab'), function (b) {
      var active = b.getAttribute('data-mlcc-tab') === name;
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.mlcc-subpanel'), function (p) {
      p.hidden = p.getAttribute('data-mlcc-panel') !== name;
    });
    updateAll();
  }

  function updateAll() {
    var p = readParams();
    var res = calcMlccDesign(p);
    uiState.lastRes = res;

    // Sync slider displays
    var sync = {
      mlccDispCover: res.mCover + ' µm',
      mlccDispEnd: res.mEnd + ' µm',
      mlccDispSide: res.mSide + ' µm',
      mlccDispGrain: res.grain.toFixed(1) + ' µm',
      mlccDispGplIn: Math.max(1, Math.round(res.gpl)),
      mlccDispK: String(res.K),
      mlccDispThick: res.thick.toFixed(1) + ' µm',
      mlccDispLayers: String(res.layers),
      mlccResCap: res.capFormatted,
      mlccResRatedV: res.ratedV.toFixed(1) + ' V',
      mlccResGpl: res.gpl.toFixed(1) + (res.passesGrade ? ' (Pass)' : ' (Below ' + res.gradeMinGrains + ')'),
      mlccResIr: res.ir >= 1e9 ? (res.ir / 1e9).toFixed(1) + ' GΩ' : (res.ir / 1e6).toFixed(1) + ' MΩ',
      mlccResLeak: res.leakA < 1e-6 ? (res.leakA * 1e9).toFixed(1) + ' nA' : (res.leakA * 1e6).toFixed(1) + ' µA',
      mlccResMttf: res.mttfYears < 10 ? res.mttfYears.toFixed(1) + ' yr' : res.mttfYears.toFixed(0) + ' yr'
    };
    Object.keys(sync).forEach(function (id) {
      var node = document.getElementById(id);
      if (node) node.textContent = sync[id];
    });

    var layersInput = document.getElementById('mlccLayers');
    if (layersInput) {
      layersInput.max = String(Math.max(1, res.maxLayers));
      if (Number(layersInput.value) > res.maxLayers) layersInput.value = String(res.layers);
    }

    if (uiState.activeSubtab === 'design') {
      draw3dCutaway(res);
      drawMicroAndXSection(res);
      drawPerfCharts(res);
    } else if (uiState.activeSubtab === 'datasheet') {
      renderDatasheetMatrix();
    } else if (uiState.activeSubtab === 'reliability') {
      renderReliabilityAndTradeoff(res);
    } else if (uiState.activeSubtab === 'simulation') {
      renderSimulationAndScaling();
    } else if (uiState.activeSubtab === 'fr') {
      updateFrUi();
    } else if (uiState.activeSubtab === 'screening') {
      stepScreening(0);
    }

    if (uiState.initialized) {
      saveMlccDraft();
    }
  }

  function initMlccDesigner() {
    var rootEl = document.getElementById('mlccDesignerApp');
    if (!rootEl) return;
    if (uiState.initialized) {
      updateAll();
      return;
    }
    uiState.defaultFields = captureMlccFields();
    var savedMlccDraft = loadMlccDraft();
    uiState.suppressDraftSave = true;
    try {
      if (savedMlccDraft) {
        if (savedMlccDraft.fields && typeof savedMlccDraft.fields === 'object') {
          Object.keys(savedMlccDraft.fields).forEach(function (id) {
            var n = document.getElementById(id);
            if (!n) return;
            if (n.type === 'checkbox') n.checked = Boolean(savedMlccDraft.fields[id]);
            else n.value = String(savedMlccDraft.fields[id]);
          });
        }
        if (Array.isArray(savedMlccDraft.savedDesigns)) {
          uiState.savedDesigns = savedMlccDraft.savedDesigns.slice();
        }
        if (savedMlccDraft.activeSubtab) {
          uiState.activeSubtab = String(savedMlccDraft.activeSubtab);
        }
      }
      uiState.initialized = true;
    } finally {
      uiState.suppressDraftSave = false;
    }

    Array.prototype.forEach.call(document.querySelectorAll('.mlcc-subtab'), function (btn) {
      btn.addEventListener('click', function () {
        activateSubtab(btn.getAttribute('data-mlcc-tab'));
      });
    });

    var dielSel = document.getElementById('mlccDielMat');
    if (dielSel) {
      dielSel.addEventListener('change', function () {
        var pre = DIELECTRIC_PRESETS[dielSel.value];
        if (pre) {
          document.getElementById('mlccK').value = String(pre.k);
          document.getElementById('mlccGrain').value = String(pre.grain);
        }
        updateAll();
      });
    }

    var caseSel = document.getElementById('mlccCaseSize');
    if (caseSel) {
      caseSel.addEventListener('change', function () {
        var spec = DEFAULT_CASE_SPECS[caseSel.value];
        if (spec) {
          document.getElementById('mlccCover').value = String(spec.mCover);
          document.getElementById('mlccEnd').value = String(spec.mEnd);
          document.getElementById('mlccSide').value = String(spec.mSide);
        }
        updateAll();
      });
    }

    var gplInput = document.getElementById('mlccGplInput');
    if (gplInput) {
      gplInput.addEventListener('input', function () {
        var g = Number(document.getElementById('mlccGrain').value) || 0.7;
        document.getElementById('mlccThick').value = (Number(gplInput.value) * g).toFixed(1);
        updateAll();
      });
    }

    ['mlccCover', 'mlccEnd', 'mlccSide', 'mlccGrain', 'mlccK', 'mlccThick', 'mlccLayers',
      'mlccGrade', 'mlccHvMode', 'mlccShowGrain', 'mlccShowActive', 'mlccUseScaling',
      'mlccDielModel', 'mlccRefField', 'mlccElecThick', 'mlccMatrixThick'].forEach(function (id) {
      var n = document.getElementById(id);
      if (n) n.addEventListener(n.tagName === 'SELECT' || n.type === 'checkbox' ? 'change' : 'input', updateAll);
    });

    ['mlccCutX', 'mlccCutY', 'mlccCutZ'].forEach(function (id) {
      var n = document.getElementById(id);
      if (n) n.addEventListener('input', function () {
        uiState.cutX = Number(document.getElementById('mlccCutX').value);
        uiState.cutY = Number(document.getElementById('mlccCutY').value);
        uiState.cutZ = Number(document.getElementById('mlccCutZ').value);
        if (uiState.lastRes) draw3dCutaway(uiState.lastRes);
      });
    });

    var resetCutBtn = document.getElementById('mlccResetCuts');
    if (resetCutBtn) {
      resetCutBtn.addEventListener('click', function () {
        uiState.cutX = 1; uiState.cutY = 1; uiState.cutZ = 1;
        uiState.yaw = 0.62; uiState.pitch = 0.48;
        document.getElementById('mlccCutX').value = '1';
        document.getElementById('mlccCutY').value = '1';
        document.getElementById('mlccCutZ').value = '1';
        if (uiState.lastRes) draw3dCutaway(uiState.lastRes);
      });
    }

    var saveBtn = document.getElementById('mlccSaveDesignBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        if (!uiState.lastRes) return;
        var copy = Object.assign({}, uiState.lastRes, { grade: document.getElementById('mlccGrade').value });
        uiState.savedDesigns.push(copy);
        if (uiState.activeSubtab === 'simulation') renderSimulationAndScaling();
        saveMlccDraft();
      });
    }

    var resetDraftBtn = document.getElementById('mlccResetDraftBtn');
    if (resetDraftBtn) {
      resetDraftBtn.addEventListener('click', function () {
        uiState.suppressDraftSave = true;
        try {
          Object.keys(uiState.defaultFields || {}).forEach(function (id) {
            var n = document.getElementById(id);
            if (!n) return;
            if (n.type === 'checkbox') n.checked = Boolean(uiState.defaultFields[id]);
            else n.value = String(uiState.defaultFields[id]);
          });
          uiState.savedDesigns = [];
          clearMlccDraft();
          activateSubtab('design');
        } finally {
          uiState.suppressDraftSave = false;
        }
      });
    }

    var expMdBtn = document.getElementById('mlccExportMdBtn');
    if (expMdBtn) {
      expMdBtn.addEventListener('click', function () {
        if (!uiState.lastRes) return;
        var r = uiState.lastRes;
        var grade = document.getElementById('mlccGrade').value;
        var diel = document.getElementById('mlccDielMat').value;
        var md = [
          '## MLCC Design Summary — ' + r.caseSize + ' ' + r.capFormatted + ' (' + diel + ' / ' + grade + ')',
          '',
          '| Parameter | Value |',
          '| --- | --- |',
          '| Case Dimensions (L × W × H) | ' + r.L.toFixed(2) + ' × ' + r.W.toFixed(2) + ' × ' + r.H.toFixed(2) + ' mm |',
          '| Active Layers / Thickness | ' + r.layers + ' layers · ' + r.thick.toFixed(1) + ' µm |',
          '| Grain Size / Grains per Layer | ' + r.grain.toFixed(1) + ' µm · ' + r.gpl.toFixed(1) + ' g/l (min ' + r.gradeMinGrains + ') |',
          '| Capacitance | ' + r.capFormatted + ' (K=' + r.K + ') |',
          '| Rated / Breakdown / Wearout V | ' + r.ratedV.toFixed(1) + ' V / ' + r.breakdownV.toFixed(0) + ' V / ' + r.wearoutV.toFixed(0) + ' V |',
          '| Field Stress | ' + r.fieldStress.toFixed(2) + ' V/µm |',
          '| ESR / ESL | ' + r.esr.toFixed(4) + ' Ω / ' + (r.esl * 1e9).toFixed(2) + ' nH |',
          '| Grade Compliance (' + grade + ') | ' + (r.passesGrade ? 'PASS' : 'FAIL (below min grains or thickness)') + ' |'
        ].join('\n');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(md).catch(function () {});
        }
        var prev = expMdBtn.textContent;
        expMdBtn.textContent = 'Copied ✓';
        setTimeout(function () { expMdBtn.textContent = prev; }, 1400);
      });
    }

    ['mlccAppV', 'mlccAppT', 'mlccSysQty', 'mlccMicroD', 'mlccMicroR', 'mlccMicroN'].forEach(function (id) {
      var n = document.getElementById(id);
      if (n) n.addEventListener('input', renderSimulationAndScaling);
    });

    ['mlccFrVoltMult', 'mlccFrTemp', 'mlccFrTime', 'mlccFrN', 'mlccFrR', 'mlccFrCL', 'mlccFrTarget'].forEach(function (id) {
      var n = document.getElementById(id);
      if (n) n.addEventListener(n.tagName === 'SELECT' ? 'change' : 'input', updateFrUi);
    });

    var scrDef = document.getElementById('mlccScrDefect');
    var scrBeta = document.getElementById('mlccScrBeta');
    if (scrDef) scrDef.addEventListener('input', initScreeningLot);
    if (scrBeta) scrBeta.addEventListener('input', initScreeningLot);
    ['mlccScrVolts', 'mlccScrTemp', 'mlccScrTime'].forEach(function (id) {
      var n = document.getElementById(id);
      if (n) n.addEventListener('input', function () { stepScreening(0); });
    });
    var btnBurn = document.getElementById('mlccBtnBurnIn');
    var btnLife = document.getElementById('mlccBtnLifeTest');
    var btnRst = document.getElementById('mlccBtnResetLot');
    if (btnBurn) btnBurn.addEventListener('click', function () { stepScreening(Number(document.getElementById('mlccScrTime').value) || 48); });
    if (btnLife) btnLife.addEventListener('click', function () { stepScreening(1000); });
    if (btnRst) btnRst.addEventListener('click', initScreeningLot);

    var c3d = document.getElementById('mlcc3dCanvas');
    if (c3d) {
      var dragging = false, lx = 0, ly = 0;
      c3d.addEventListener('mousedown', function (e) { dragging = true; lx = e.clientX; ly = e.clientY; });
      window.addEventListener('mousemove', function (e) {
        if (!dragging) return;
        uiState.yaw += (e.clientX - lx) * 0.01;
        uiState.pitch = Math.max(0.05, Math.min(1.5, uiState.pitch + (e.clientY - ly) * 0.01));
        lx = e.clientX; ly = e.clientY;
        if (uiState.lastRes) draw3dCutaway(uiState.lastRes);
      });
      window.addEventListener('mouseup', function () { dragging = false; });
    }

    initScreeningLot();
    updateAll();
  }

  function loadFromCapSpec(cfg) {
    var c = cfg || {};
    var mlccCases = ['0402', '0603', '0805', '1206', '1210', '1812', '2220'];
    var caseId = mlccCases.indexOf(c.caseId) !== -1 ? c.caseId : '1206';
    var caseSel = document.getElementById('mlccCaseSize');
    if (caseSel) {
      caseSel.value = caseId;
      var cSpec = DEFAULT_CASE_SPECS[caseId];
      if (cSpec) {
        if (document.getElementById('mlccCover')) document.getElementById('mlccCover').value = String(cSpec.mCover);
        if (document.getElementById('mlccEnd')) document.getElementById('mlccEnd').value = String(cSpec.mEnd);
        if (document.getElementById('mlccSide')) document.getElementById('mlccSide').value = String(cSpec.mSide);
      }
    }
    var isC0g = c.dielectric === 'E1' || c.dielectric === 'BP' || c.dielectric === 'N' || c.dielectric === 'C0G';
    var diel = isC0g ? 'C0G' : 'X7R';
    var dielSel = document.getElementById('mlccDielMat');
    if (dielSel) {
      dielSel.value = diel;
      var pre = DIELECTRIC_PRESETS[diel];
      if (pre) {
        if (document.getElementById('mlccK')) document.getElementById('mlccK').value = String(pre.k);
        if (document.getElementById('mlccGrain')) document.getElementById('mlccGrain').value = String(pre.grain);
      }
    }
    var gradeSel = document.getElementById('mlccGrade');
    if (gradeSel) {
      gradeSel.value = (c.specId === '32535' || c.specId === 'S311P829') ? 'Space' : 'Military';
    }
    var hvEl = document.getElementById('mlccHvMode');
    if (hvEl) hvEl.checked = Number(c.voltage) >= 100;
    if (uiState.initialized) {
      updateAll();
    } else {
      initMlccDesigner();
    }
  }

  var api = {
    DEFAULT_CASE_SPECS: DEFAULT_CASE_SPECS,
    GRADES: GRADES,
    formatCap: formatCap,
    calcMlccDesign: calcMlccDesign,
    calcMil690FailureRate: calcMil690FailureRate,
    calcMicroReliability: calcMicroReliability,
    initMlccDesigner: initMlccDesigner,
    loadFromCapSpec: loadFromCapSpec,
    updateAll: updateAll
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.MlccDesigner = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
