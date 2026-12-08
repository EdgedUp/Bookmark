/*
 * DLA MilSpec Finder — 3D Package & Chip Size Visualizer Controller
 * Extracted from finder.js for modular offline UI architecture.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FinderPackages3d = api;
}(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function defaultAppendCell(tr, text, bold) {
    var td = document.createElement('td');
    if (bold) {
      var s = document.createElement('strong');
      s.textContent = text;
      td.appendChild(s);
    } else {
      td.textContent = text;
    }
    tr.appendChild(td);
    return td;
  }

  function defaultCreateChipButton(stdNumber) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'std-chip-btn';
    btn.textContent = stdNumber;
    return btn;
  }

  function defaultDebounce(fn, delay) {
    var timer = null;
    return function () {
      var ctx = this;
      var args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, delay);
    };
  }

  function shadeHex(hex, factor) {
    var clean = String(hex || '#7f8c9a').replace('#', '');
    if (clean.length === 3) clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    var r = parseInt(clean.slice(0, 2), 16) || 120;
    var g = parseInt(clean.slice(2, 4), 16) || 130;
    var b = parseInt(clean.slice(4, 6), 16) || 140;
    r = Math.max(0, Math.min(255, Math.round(r * factor)));
    g = Math.max(0, Math.min(255, Math.round(g * factor)));
    b = Math.max(0, Math.min(255, Math.round(b * factor)));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  /**
   * Create the 3D Package & Chip Size Visualizer controller.
   */
  function createPackages3dController(deps) {
    deps = deps || {};
    var getModels = function () {
      return deps.models || (typeof window !== 'undefined' && window.DLA_PACKAGE_MODELS) || [];
    };
    var getPresets = function () {
      return deps.presets || (typeof window !== 'undefined' && window.DLA_PACKAGE_PRESETS) || [];
    };
    var debounceFn = deps.debounce || defaultDebounce;
    var appendCell = deps.appendCell || defaultAppendCell;
    var createStandardChipButton = deps.createStandardChipButton || defaultCreateChipButton;
    var isVisible = deps.isVisible || function () { return true; };

    var pkg3dState = {
      selectedIds: ['rm0402', 'mlcc1812', 'cdfp14'],
      yaw: 0.58,
      pitch: 0.56,
      zoom: 1.0,
      trueScale: true,
      showDims: true,
      showLabels: true,
      eventsBound: false
    };

    function setSelectedIds(ids) {
      if (Array.isArray(ids) && ids.length) {
        pkg3dState.selectedIds = ids.slice(0, 4);
      }
      pkg3dState.zoom = 1.0;
    }

    function renderPackage3dCanvas() {
      var models = getModels();
      var canvas = document.getElementById('pkg3dCanvas');
      if (!canvas || !canvas.getContext) return;
      var ctx = canvas.getContext('2d');
      if (!ctx) return;

      var cssW = Math.max(320, canvas.clientWidth || 780);
      var cssH = Math.max(280, canvas.clientHeight || 390);
      var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var cs = getComputedStyle(document.documentElement);
      var bgPaper = (cs.getPropertyValue('--surface') || '#f7fafc').trim();
      var lineSoft = (cs.getPropertyValue('--line') || '#dce6ec').trim();
      var inkColor = (cs.getPropertyValue('--ink-heading') || '#24364a').trim();
      var mutedColor = (cs.getPropertyValue('--muted') || '#667586').trim();
      var accentColor = (cs.getPropertyValue('--accent') || '#17699b').trim();

      ctx.fillStyle = bgPaper;
      ctx.fillRect(0, 0, cssW, cssH);

      var pkgs = pkg3dState.selectedIds
        .map(function (id) { return models.find(function (p) { return p.id === id; }); })
        .filter(Boolean);
      if (!pkgs.length) return;

      var cosY = Math.cos(pkg3dState.yaw);
      var sinY = Math.sin(pkg3dState.yaw);
      var cosP = Math.cos(pkg3dState.pitch);
      var sinP = Math.sin(pkg3dState.pitch);

      function rot(x, y, z) {
        var x1 = x * cosY - y * sinY;
        var y1 = x * sinY + y * cosY;
        var y2 = y1 * cosP - z * sinP;
        var z2 = y1 * sinP + z * cosP;
        return { x: x1, y: y2, z: z2 };
      }

      // Compute slot widths & layout positions along X in mm
      var normSpan = 12;
      var spans = pkgs.map(function (p) {
        return pkg3dState.trueScale ? Math.max(p.footprintL || p.L, p.L) : normSpan;
      });
      var gap = pkg3dState.trueScale ? Math.max(4.5, Math.min(9, Math.max.apply(null, spans) * 0.25)) : 5.5;
      var totalSpanX = spans.reduce(function (a, b) { return a + b; }, 0) + gap * Math.max(0, pkgs.length - 1);
      var maxSpanY = Math.max.apply(null, pkgs.map(function (p) {
        return pkg3dState.trueScale ? Math.max(p.footprintW || p.W, p.W) : normSpan;
      }));
      var maxH = Math.max.apply(null, pkgs.map(function (p) {
        var s = pkg3dState.trueScale ? 1 : (normSpan / Math.max(p.footprintL || p.L, p.footprintW || p.W, 1));
        return p.H * s;
      }));

      var baseScale = Math.min(
        (cssW * 0.74) / Math.max(totalSpanX, 6),
        (cssH * 0.56) / Math.max(maxSpanY + maxH * 0.9, 5)
      );
      var pxPerMm = baseScale * pkg3dState.zoom;
      var cx = cssW * 0.5;
      var cy = cssH * 0.56;

      function proj(x, y, z) {
        var r = rot(x, y, z);
        return { x: cx + r.x * pxPerMm, y: cy - r.z * pxPerMm, depth: r.y };
      }

      // Ground plane grid (1 mm or 5 mm step depending on zoom)
      var gridStep = pxPerMm < 6 ? 5 : 1;
      var gridHalfX = Math.ceil((totalSpanX * 0.65 + 4) / gridStep) * gridStep;
      var gridHalfY = Math.ceil((maxSpanY * 0.75 + 4) / gridStep) * gridStep;
      ctx.strokeStyle = lineSoft;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (var gx = -gridHalfX; gx <= gridHalfX; gx += gridStep) {
        var g1 = proj(gx, -gridHalfY, 0);
        var g2 = proj(gx, gridHalfY, 0);
        ctx.moveTo(g1.x, g1.y);
        ctx.lineTo(g2.x, g2.y);
      }
      for (var gy = -gridHalfY; gy <= gridHalfY; gy += gridStep) {
        var g3 = proj(-gridHalfX, gy, 0);
        var g4 = proj(gridHalfX, gy, 0);
        ctx.moveTo(g3.x, g3.y);
        ctx.lineTo(g4.x, g4.y);
      }
      ctx.stroke();

      // Collect 3D polygons for painter's sort
      var faces = [];
      function pushPoly(pts3d, fill, stroke) {
        var p2 = pts3d.map(function (pt) { return proj(pt[0], pt[1], pt[2]); });
        var d = p2.reduce(function (s, p) { return s + p.depth; }, 0) / p2.length;
        faces.push({ pts: p2, depth: d, fill: fill, stroke: stroke });
      }

      function addBox(x0, x1, y0, y1, z0, z1, baseHex, strokeHex) {
        var str = strokeHex || 'rgba(0,0,0,0.28)';
        var v = [
          [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
          [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]
        ];
        var quads = [
          { idx: [4, 5, 6, 7], n: [0, 0, 1], f: 1.08 },
          { idx: [0, 3, 2, 1], n: [0, 0, -1], f: 0.55 },
          { idx: [0, 1, 5, 4], n: [0, -1, 0], f: 0.88 },
          { idx: [2, 3, 7, 6], n: [0, 1, 0], f: 0.72 },
          { idx: [1, 2, 6, 5], n: [1, 0, 0], f: 0.78 },
          { idx: [3, 0, 4, 7], n: [-1, 0, 0], f: 0.96 }
        ];
        quads.forEach(function (q) {
          var nr = rot(q.n[0], q.n[1], q.n[2]);
          if (nr.y > 0.05) return;
          pushPoly(q.idx.map(function (i) { return v[i]; }), shadeHex(baseHex, q.f), str);
        });
      }

      function addCylinderZ(ox, oy, z0, z1, radius, segs, baseHex) {
        var step = (Math.PI * 2) / segs;
        var topRing = [];
        var botRing = [];
        for (var i = 0; i < segs; i++) {
          var a = i * step;
          var px = ox + Math.cos(a) * radius;
          var py = oy + Math.sin(a) * radius;
          topRing.push([px, py, z1]);
          botRing.push([px, py, z0]);
        }
        pushPoly(topRing, shadeHex(baseHex, 1.08), 'rgba(0,0,0,0.22)');
        for (var j = 0; j < segs; j++) {
          var k = (j + 1) % segs;
          var mx = Math.cos((j + 0.5) * step);
          var my = Math.sin((j + 0.5) * step);
          var nr = rot(mx, my, 0);
          if (nr.y > 0.15) continue;
          var light = 0.78 + 0.25 * Math.max(0, -nr.x * 0.5 - nr.y * 0.5);
          pushPoly([botRing[j], botRing[k], topRing[k], topRing[j]], shadeHex(baseHex, light), 'rgba(0,0,0,0.12)');
        }
      }

      function addCylinderX(x0, x1, oy, oz, radius, segs, baseHex) {
        var step = (Math.PI * 2) / segs;
        var lRing = [];
        var rRing = [];
        for (var i = 0; i < segs; i++) {
          var a = i * step;
          var py = oy + Math.cos(a) * radius;
          var pz = oz + Math.sin(a) * radius;
          lRing.push([x0, py, pz]);
          rRing.push([x1, py, pz]);
        }
        pushPoly(lRing, shadeHex(baseHex, 0.94), 'rgba(0,0,0,0.22)');
        pushPoly(rRing, shadeHex(baseHex, 0.78), 'rgba(0,0,0,0.22)');
        for (var j = 0; j < segs; j++) {
          var k = (j + 1) % segs;
          var my = Math.cos((j + 0.5) * step);
          var mz = Math.sin((j + 0.5) * step);
          var nr = rot(0, my, mz);
          if (nr.y > 0.15) continue;
          var light = 0.76 + 0.30 * Math.max(0, mz * 0.7 + 0.3);
          pushPoly([lRing[j], lRing[k], rRing[k], rRing[j]], shadeHex(baseHex, light), 'rgba(0,0,0,0.10)');
        }
      }

      var cursorX = -totalSpanX / 2;
      var labelAnchors = [];

      pkgs.forEach(function (p, idx) {
        var s = pkg3dState.trueScale ? 1 : (normSpan / Math.max(p.footprintL || p.L, p.footprintW || p.W, 1));
        var spanX = spans[idx];
        var ox = cursorX + spanX / 2;
        cursorX += spanX + gap;

        var L = p.L * s;
        var W = p.W * s;
        var H = p.H * s;
        var fW = (p.footprintW || p.W) * s;
        var metalHex = '#c5cdd6';
        var goldHex = p.lidColor || '#d4af37';

        pushPoly([
          [ox - (p.footprintL * s) / 2, -fW / 2, 0.01],
          [ox + (p.footprintL * s) / 2, -fW / 2, 0.01],
          [ox + (p.footprintL * s) / 2, fW / 2, 0.01],
          [ox - (p.footprintL * s) / 2, fW / 2, 0.01]
        ], 'rgba(15, 23, 42, 0.08)', 'rgba(15, 23, 42, 0.14)');

        if (p.shape === 'chip') {
          var tLen = (p.termLen || L * 0.18) * s;
          var mid0 = ox - L / 2 + tLen;
          var mid1 = ox + L / 2 - tLen;
          addBox(mid0, mid1, -W / 2, W / 2, 0.02, H, p.bodyColor);
          addBox(ox - L / 2, mid0, -W / 2 - 0.02 * s, W / 2 + 0.02 * s, 0, H + 0.02 * s, metalHex);
          addBox(mid1, ox + L / 2, -W / 2 - 0.02 * s, W / 2 + 0.02 * s, 0, H + 0.02 * s, metalHex);
          if (p.polarized) {
            addBox(ox - L / 2 + tLen * 0.1, ox - L / 2 + tLen * 1.15, -W * 0.42, W * 0.42, H, H + 0.06 * s, '#e59f2a');
          }
        } else if (p.shape === 'smps_stacked') {
          var lfW = 0.9 * s;
          addBox(ox - L / 2, ox - L / 2 + lfW, -W / 2, W / 2, 0, H * 0.88, metalHex);
          addBox(ox + L / 2 - lfW, ox + L / 2, -W / 2, W / 2, 0, H * 0.88, metalHex);
          addBox(ox - L / 2 + lfW, ox + L / 2 - lfW, -W * 0.46, W * 0.46, H * 0.12, H * 0.52, p.bodyColor);
          addBox(ox - L / 2 + lfW, ox + L / 2 - lfW, -W * 0.46, W * 0.46, H * 0.56, H, p.bodyColor);
        } else if (p.shape === 'flatpack') {
          var bodyZ0 = 0.25 * s;
          addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, bodyZ0, H, p.bodyColor);
          addBox(ox - L * 0.38, ox + L * 0.38, -W * 0.36, W * 0.36, H, H + 0.18 * s, goldHex);
          var perSide = Math.max(2, Math.floor((p.pins || 14) / 2));
          var pPitch = (p.pitch || 1.27) * s;
          var spanLeads = (perSide - 1) * pPitch;
          var leadW = Math.min(0.45 * s, pPitch * 0.42);
          var leadExt = (fW - W) / 2;
          for (var li = 0; li < perSide; li++) {
            var lx = ox - spanLeads / 2 + li * pPitch;
            addBox(lx - leadW / 2, lx + leadW / 2, -W / 2 - leadExt, -W / 2, 0, bodyZ0 + 0.3 * s, goldHex);
            addBox(lx - leadW / 2, lx + leadW / 2, W / 2, W / 2 + leadExt, 0, bodyZ0 + 0.3 * s, goldHex);
          }
          addBox(ox - L * 0.35, ox - L * 0.27, -W * 0.34, -W * 0.24, H + 0.18 * s, H + 0.22 * s, '#1e293b');
        } else if (p.shape === 'dip') {
          var dipZ0 = H * 0.35;
          addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, dipZ0, H, p.bodyColor);
          addBox(ox - L * 0.36, ox + L * 0.36, -W * 0.34, W * 0.34, H, H + 0.16 * s, goldHex);
          var dSide = Math.max(2, Math.floor((p.pins || 16) / 2));
          var dPitch = (p.pitch || 2.54) * s;
          var dSpan = (dSide - 1) * dPitch;
          for (var di = 0; di < dSide; di++) {
            var dx = ox - dSpan / 2 + di * dPitch;
            addBox(dx - 0.25 * s, dx + 0.25 * s, -W / 2 - 0.35 * s, -W / 2, 0, dipZ0 + 0.4 * s, metalHex);
            addBox(dx - 0.25 * s, dx + 0.25 * s, W / 2, W / 2 + 0.35 * s, 0, dipZ0 + 0.4 * s, metalHex);
          }
        } else if (p.shape === 'lcc') {
          addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, 0, H, p.bodyColor);
          addBox(ox - L * 0.38, ox + L * 0.38, -W * 0.38, W * 0.38, H, H + 0.15 * s, goldHex);
          var perEdge = Math.max(1, Math.round((p.pins || 20) / 4));
          for (var ci = 0; ci < perEdge; ci++) {
            var frac = perEdge === 1 ? 0 : (ci / (perEdge - 1) - 0.5) * 0.72;
            var pw = Math.min(L, W) * 0.08;
            addBox(ox + frac * L - pw, ox + frac * L + pw, -W / 2 - 0.05 * s, -W / 2, 0, H * 0.7, goldHex);
            addBox(ox + frac * L - pw, ox + frac * L + pw, W / 2, W / 2 + 0.05 * s, 0, H * 0.7, goldHex);
          }
        } else if (p.shape === 'qfp') {
          var qZ0 = 0.4 * s;
          addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, qZ0, H, p.bodyColor);
          addBox(ox - L * 0.38, ox + L * 0.38, -W * 0.38, W * 0.38, H, H + 0.16 * s, goldHex);
          var qSide = Math.max(3, Math.floor((p.pins || 44) / 4));
          var qExt = Math.max(1.2 * s, (fW - W) / 2);
          for (var qi = 0; qi < qSide; qi++) {
            var qPos = (qi / (qSide - 1) - 0.5) * L * 0.82;
            var qw = L * 0.025;
            addBox(ox + qPos - qw, ox + qPos + qw, -W / 2 - qExt, -W / 2, 0, qZ0 + 0.4 * s, goldHex);
            addBox(ox + qPos - qw, ox + qPos + qw, W / 2, W / 2 + qExt, 0, qZ0 + 0.4 * s, goldHex);
            addBox(-L / 2 + ox - qExt, ox - L / 2, qPos - qw, qPos + qw, 0, qZ0 + 0.4 * s, goldHex);
            addBox(ox + L / 2, ox + L / 2 + qExt, qPos - qw, qPos + qw, 0, qZ0 + 0.4 * s, goldHex);
          }
        } else if (p.shape === 'bga') {
          var colH = H * 0.42;
          addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, colH, H, p.bodyColor);
          addBox(ox - L * 0.36, ox + L * 0.36, -W * 0.36, W * 0.36, H, H + 0.2 * s, p.lidColor || goldHex);
          var gridN = 6;
          for (var bx = 0; bx < gridN; bx++) {
            for (var by = 0; by < gridN; by++) {
              var bpx = ox + (bx / (gridN - 1) - 0.5) * L * 0.82;
              var bpy = (by / (gridN - 1) - 0.5) * W * 0.82;
              addCylinderZ(bpx, bpy, 0, colH, L * 0.028, 6, metalHex);
            }
          }
        } else if (p.shape === 'cylinder_axial') {
          var rad = W / 2;
          addCylinderX(ox - L / 2, ox + L / 2, 0, rad, rad, 12, p.bodyColor);
          addCylinderX(ox - L / 2, ox - L / 2 + L * 0.14, 0, rad, rad * 1.02, 12, metalHex);
          addCylinderX(ox + L / 2 - L * 0.14, ox + L / 2, 0, rad, rad * 1.02, 12, metalHex);
          if ((p.footprintL * s) > L * 1.1) {
            var leadSpan = ((p.footprintL * s) - L) / 2;
            addCylinderX(ox - L / 2 - leadSpan, ox - L / 2, 0, rad, rad * 0.16, 8, metalHex);
            addCylinderX(ox + L / 2, ox + L / 2 + leadSpan, 0, rad, rad * 0.16, 8, metalHex);
          }
        } else if (p.shape === 'can_radial') {
          var cRad = Math.min(L, W) / 2;
          var pinH = H * 0.25;
          addCylinderZ(ox, 0, pinH, pinH + H * 0.12, cRad * 1.06, 16, metalHex);
          addCylinderZ(ox, 0, pinH + H * 0.12, H, cRad * 0.94, 16, p.bodyColor);
          for (var ri = 0; ri < 6; ri++) {
            var ra = (ri / 6) * Math.PI * 2;
            addCylinderZ(ox + Math.cos(ra) * cRad * 0.55, Math.sin(ra) * cRad * 0.55, 0, pinH, cRad * 0.06, 6, goldHex);
          }
        } else if (p.shape === 'power_tab') {
          var tabH = H * 0.24;
          addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, 0, tabH, metalHex);
          addBox(ox - L * 0.34, ox + L * 0.34, -W * 0.36, W * 0.36, tabH, H, p.bodyColor);
          var pinExt = Math.max(2 * s, ((p.footprintL * s) - L) * 0.7);
          for (var pi = -1; pi <= 1; pi++) {
            addCylinderX(ox + L / 2, ox + L / 2 + pinExt, pi * W * 0.24, tabH * 0.6, 0.35 * s, 8, goldHex);
          }
        } else if (p.shape === 'connector_d') {
          addBox(ox - L / 2, ox + L / 2, -W / 2, W / 2, 0, H * 0.28, p.bodyColor);
          addBox(ox - L * 0.36, ox + L * 0.36, -W * 0.42, W * 0.42, H * 0.28, H, p.bodyColor);
          addBox(ox - L * 0.32, ox + L * 0.32, -W * 0.30, W * 0.30, H, H + 0.15 * s, '#1f2937');
        } else if (p.shape === 'connector_circ') {
          var cr = Math.min(W, H) / 2;
          addCylinderX(ox - L * 0.48, ox - L * 0.35, 0, cr, cr * 1.12, 18, p.bodyColor);
          addCylinderX(ox - L * 0.35, ox + L * 0.18, 0, cr, cr * 0.94, 18, p.bodyColor);
          addCylinderX(ox + L * 0.18, ox + L * 0.48, 0, cr, cr * 1.02, 18, '#4b5563');
        }

        labelAnchors.push({ pkg: p, ox: ox, L: L, W: W, H: H, fW: fW });
      });

      faces.sort(function (a, b) { return b.depth - a.depth; });
      faces.forEach(function (f) {
        ctx.beginPath();
        ctx.moveTo(f.pts[0].x, f.pts[0].y);
        for (var i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        if (f.stroke) {
          ctx.strokeStyle = f.stroke;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      });

      labelAnchors.forEach(function (a, aIdx) {
        if (pkg3dState.showDims) {
          var frontY = -a.fW / 2 - 1.1;
          var d1 = proj(a.ox - a.L / 2, frontY, 0);
          var d2 = proj(a.ox + a.L / 2, frontY, 0);
          ctx.strokeStyle = accentColor;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(d1.x, d1.y);
          ctx.lineTo(d2.x, d2.y);
          ctx.stroke();
          var dimText = a.pkg.L.toFixed(2) + ' × ' + a.pkg.W.toFixed(2) + ' mm';
          var dmx = (d1.x + d2.x) / 2;
          var dmy = Math.max(d1.y, d2.y) + 14;
          ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = bgPaper;
          var tw = ctx.measureText(dimText).width + 8;
          ctx.fillRect(dmx - tw / 2, dmy - 10, tw, 13);
          ctx.fillStyle = accentColor;
          ctx.fillText(dimText, dmx, dmy);
        }
        if (pkg3dState.showLabels) {
          var topP = proj(a.ox, 0, a.H);
          var lift = 28 + (aIdx % 2) * 26;
          var lblY = Math.max(24, topP.y - lift);
          ctx.strokeStyle = lineSoft;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(topP.x, topP.y - 2);
          ctx.lineTo(topP.x, lblY + 12);
          ctx.stroke();

          var titleTxt = a.pkg.code;
          var subTxt = 'H: ' + a.pkg.H.toFixed(2) + ' mm';
          ctx.font = '700 11px system-ui, -apple-system, sans-serif';
          var w1 = ctx.measureText(titleTxt).width;
          ctx.font = '500 9.5px system-ui, -apple-system, sans-serif';
          var w2 = ctx.measureText(subTxt).width;
          var boxW = Math.max(w1, w2) + 14;
          var boxH = 26;
          ctx.fillStyle = bgPaper;
          ctx.strokeStyle = lineSoft;
          ctx.lineWidth = 1;
          ctx.fillRect(topP.x - boxW / 2, lblY - 12, boxW, boxH);
          ctx.strokeRect(topP.x - boxW / 2, lblY - 12, boxW, boxH);

          ctx.textAlign = 'center';
          ctx.fillStyle = inkColor;
          ctx.font = '700 11px system-ui, -apple-system, sans-serif';
          ctx.fillText(titleTxt, topP.x, lblY);
          ctx.fillStyle = mutedColor;
          ctx.font = '500 9.5px system-ui, -apple-system, sans-serif';
          ctx.fillText(subTxt, topP.x, lblY + 11);
        }
      });

      if (pkg3dState.trueScale) {
        var barMm = pxPerMm >= 25 ? 2 : pxPerMm >= 8 ? 5 : 10;
        var barPx = barMm * pxPerMm;
        var bx0 = 16;
        var by0 = cssH - 18;
        ctx.strokeStyle = inkColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(bx0, by0 - 4);
        ctx.lineTo(bx0, by0);
        ctx.lineTo(bx0 + barPx, by0);
        ctx.lineTo(bx0 + barPx, by0 - 4);
        ctx.stroke();
        ctx.fillStyle = inkColor;
        ctx.font = '700 10.5px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(barMm + ' mm (1:1 relative scale)', bx0 + barPx + 8, by0 - 1);
      }

      var hud = document.getElementById('pkgCanvasHud');
      if (hud) {
        hud.textContent = (pkg3dState.trueScale ? 'True 1:1 Scale · ' + gridStep + ' mm grid' : 'Equalized Fit Mode')
          + ' · Zoom ' + Math.round(pkg3dState.zoom * 100) + '% · Drag to orbit';
      }
    }

    function renderPackageVisualizer() {
      var models = getModels();
      var presets = getPresets();
      var presetBar = document.getElementById('pkgPresetBar');
      var chipGrid = document.getElementById('pkgChipGrid');
      var tbody = document.getElementById('pkgCompareBody');
      var detailGrid = document.getElementById('pkgDetailGrid');
      var stageCount = document.getElementById('pkgStageCount');
      var searchEl = document.getElementById('pkgSearchInput');
      var famEl = document.getElementById('pkgFamilySelect');
      if (!presetBar || !chipGrid || !tbody || !models.length) return;

      presetBar.replaceChildren();
      var pLbl = document.createElement('span');
      pLbl.className = 'pkg-preset-label';
      pLbl.textContent = 'Presets:';
      presetBar.appendChild(pLbl);
      presets.forEach(function (pr) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tools-jump-chip pkg-preset-btn';
        var isActive = pr.ids.length === pkg3dState.selectedIds.length
          && pr.ids.every(function (id, i) { return pkg3dState.selectedIds[i] === id; });
        if (isActive) btn.classList.add('is-active');
        btn.textContent = pr.label;
        btn.addEventListener('click', function () {
          pkg3dState.selectedIds = pr.ids.slice();
          pkg3dState.zoom = 1.0;
          renderPackageVisualizer();
        });
        presetBar.appendChild(btn);
      });

      if (stageCount) {
        stageCount.textContent = pkg3dState.selectedIds.length + ' of 4 packages on stage';
      }

      var q = searchEl ? searchEl.value.trim().toLowerCase() : '';
      var fam = famEl ? famEl.value : 'all';
      var filtered = models.filter(function (p) {
        if (fam !== 'all' && p.family !== fam) return false;
        if (!q) return true;
        var hay = [p.code, p.name, p.family, p.finish, p.notes].concat(p.specs || []).join(' ').toLowerCase();
        return hay.indexOf(q) !== -1;
      });

      chipGrid.replaceChildren();
      filtered.forEach(function (p) {
        var isSel = pkg3dState.selectedIds.indexOf(p.id) !== -1;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pkg-pick-chip' + (isSel ? ' is-selected' : '');
        btn.setAttribute('data-pkg-id', p.id);
        btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
        var codeEl = document.createElement('strong');
        codeEl.textContent = p.code;
        var dimEl = document.createElement('span');
        dimEl.textContent = p.L.toFixed(1) + '×' + p.W.toFixed(1) + '×' + p.H.toFixed(1) + ' mm';
        btn.appendChild(codeEl);
        btn.appendChild(dimEl);
        btn.addEventListener('click', function () {
          var idx = pkg3dState.selectedIds.indexOf(p.id);
          if (idx !== -1) {
            if (pkg3dState.selectedIds.length === 1) return;
            pkg3dState.selectedIds.splice(idx, 1);
          } else {
            if (pkg3dState.selectedIds.length >= 4) pkg3dState.selectedIds.shift();
            pkg3dState.selectedIds.push(p.id);
          }
          renderPackageVisualizer();
        });
        chipGrid.appendChild(btn);
      });

      var selectedPkgs = pkg3dState.selectedIds
        .map(function (id) { return models.find(function (p) { return p.id === id; }); })
        .filter(Boolean);
      var minArea = Math.min.apply(null, selectedPkgs.map(function (p) { return (p.footprintL || p.L) * (p.footprintW || p.W); }));

      tbody.replaceChildren();
      selectedPkgs.forEach(function (p) {
        var tr = document.createElement('tr');
        var area = (p.footprintL || p.L) * (p.footprintW || p.W);
        var ratio = minArea > 0 ? +(area / minArea).toFixed(1) : 1;
        var milsL = Math.round((p.L / 25.4) * 1000);
        var milsW = Math.round((p.W / 25.4) * 1000);
        var milsH = Math.round((p.H / 25.4) * 1000);

        appendCell(tr, p.code, true);
        appendCell(tr, p.L.toFixed(2) + ' × ' + p.W.toFixed(2) + ' × ' + p.H.toFixed(2), false);
        appendCell(tr, milsL + ' × ' + milsW + ' × ' + milsH + ' mil', false);
        appendCell(tr, (p.footprintL || p.L).toFixed(2) + ' × ' + (p.footprintW || p.W).toFixed(2) + ' mm (' + area.toFixed(1) + ' mm²)', false);
        appendCell(tr, ratio === 1 ? '1.0× (smallest)' : ratio + '× larger', true);
        appendCell(tr, p.pins + (p.pitch ? ' @ ' + p.pitch + ' mm' : ' term'), false);
        appendCell(tr, p.finish, false);

        var specTd = document.createElement('td');
        var specWrap = document.createElement('div');
        specWrap.className = 'pkg-spec-chips';
        (p.specs || []).forEach(function (s) {
          specWrap.appendChild(createStandardChipButton(s));
        });
        specTd.appendChild(specWrap);
        tr.appendChild(specTd);
        tbody.appendChild(tr);
      });

      if (detailGrid) {
        detailGrid.replaceChildren();
        selectedPkgs.forEach(function (p) {
          var card = document.createElement('article');
          card.className = 'pkg-detail-card';
          var h4 = document.createElement('h4');
          h4.textContent = p.name + ' (' + p.code + ')';
          var meta = document.createElement('p');
          meta.className = 'pkg-detail-meta';
          meta.textContent = p.family + ' · ' + p.pins + ' terminations' + (p.pitch ? ' · ' + p.pitch + ' mm pitch' : '') + ' · ' + p.finish;
          var note = document.createElement('p');
          note.className = 'pkg-detail-note';
          note.textContent = p.notes;
          var precapBtn = document.createElement('button');
          precapBtn.type = 'button';
          precapBtn.className = 'tools-jump-chip pkg-precap-btn';
          precapBtn.textContent = 'Pre-Cap Visual Inspection →';
          precapBtn.addEventListener('click', function () {
            var famStr = (p.family || '').toLowerCase();
            var codeStr = (p.code || '').toLowerCase();
            var targetProfile = '2017K';
            var targetCommodity = 'package';
            if (famStr.indexOf('resistor') !== -1 || codeStr.indexOf('rm') === 0) {
              targetProfile = '2032';
              targetCommodity = 'resistor';
            } else if (famStr.indexOf('mlcc') !== -1 || famStr.indexOf('tantalum') !== -1 || famStr.indexOf('capacitor') !== -1) {
              targetProfile = '2032';
              targetCommodity = 'capacitor';
            } else if (famStr.indexOf('discrete') !== -1 || /to-257|to-254|to-3/.test(codeStr)) {
              targetProfile = '750';
              targetCommodity = 'die';
            }
            var precapTab = document.getElementById('tab-precap');
            if (precapTab) precapTab.click();
            var ready = (window.MilSpecFinderLoader && typeof window.MilSpecFinderLoader.whenTabReady === 'function')
              ? window.MilSpecFinderLoader.whenTabReady('tab-precap')
              : Promise.resolve();
            Promise.resolve(ready).then(function () {
              var profSel = document.getElementById('precapProfileSelect');
              if (profSel) {
                profSel.value = targetProfile;
                profSel.dispatchEvent(new Event('change'));
              }
              var commBtn = document.querySelector('#precapCommodityNav [data-commodity="' + targetCommodity + '"]');
              if (commBtn) commBtn.click();
            });
          });
          card.appendChild(h4);
          card.appendChild(meta);
          card.appendChild(note);
          card.appendChild(precapBtn);
          detailGrid.appendChild(card);
        });
      }

      renderPackage3dCanvas();
    }

    function bindPackageVisualizerEvents() {
      if (pkg3dState.eventsBound) return;
      pkg3dState.eventsBound = true;

      var searchEl = document.getElementById('pkgSearchInput');
      var famEl = document.getElementById('pkgFamilySelect');
      if (searchEl) searchEl.addEventListener('input', debounceFn(renderPackageVisualizer, 80));
      if (famEl) famEl.addEventListener('change', renderPackageVisualizer);

      Array.prototype.forEach.call(document.querySelectorAll('.pkg-cam-btn'), function (btn) {
        btn.addEventListener('click', function () {
          var cam = btn.getAttribute('data-cam');
          Array.prototype.forEach.call(document.querySelectorAll('.pkg-cam-btn'), function (b) {
            b.classList.toggle('is-active', b === btn);
          });
          if (cam === 'iso') { pkg3dState.yaw = 0.58; pkg3dState.pitch = 0.56; }
          else if (cam === 'top') { pkg3dState.yaw = 0.0; pkg3dState.pitch = 1.54; }
          else if (cam === 'side') { pkg3dState.yaw = 1.57; pkg3dState.pitch = 0.06; }
          else if (cam === 'front') { pkg3dState.yaw = 0.0; pkg3dState.pitch = 0.06; }
          renderPackage3dCanvas();
        });
      });

      var zIn = document.getElementById('pkgZoomIn');
      var zOut = document.getElementById('pkgZoomOut');
      var zReset = document.getElementById('pkgZoomReset');
      var sMode = document.getElementById('pkgScaleMode');
      var dToggle = document.getElementById('pkgToggleDims');
      var lToggle = document.getElementById('pkgToggleLabels');

      if (zIn) zIn.addEventListener('click', function () { pkg3dState.zoom = Math.min(4, pkg3dState.zoom * 1.25); renderPackage3dCanvas(); });
      if (zOut) zOut.addEventListener('click', function () { pkg3dState.zoom = Math.max(0.35, pkg3dState.zoom * 0.8); renderPackage3dCanvas(); });
      if (zReset) zReset.addEventListener('click', function () {
        pkg3dState.yaw = 0.58; pkg3dState.pitch = 0.56; pkg3dState.zoom = 1.0;
        renderPackage3dCanvas();
      });
      if (sMode) sMode.addEventListener('click', function () {
        pkg3dState.trueScale = !pkg3dState.trueScale;
        sMode.setAttribute('aria-pressed', pkg3dState.trueScale ? 'true' : 'false');
        sMode.classList.toggle('is-active', pkg3dState.trueScale);
        sMode.textContent = pkg3dState.trueScale ? 'True 1:1 Scale' : 'Equalized Fit';
        renderPackage3dCanvas();
      });
      if (dToggle) dToggle.addEventListener('change', function () { pkg3dState.showDims = dToggle.checked; renderPackage3dCanvas(); });
      if (lToggle) lToggle.addEventListener('change', function () { pkg3dState.showLabels = lToggle.checked; renderPackage3dCanvas(); });

      var canvas = document.getElementById('pkg3dCanvas');
      if (canvas) {
        var dragging = false;
        var lastX = 0;
        var lastY = 0;
        canvas.addEventListener('mousedown', function (e) { dragging = true; lastX = e.clientX; lastY = e.clientY; });
        window.addEventListener('mousemove', function (e) {
          if (!dragging) return;
          var dx = e.clientX - lastX;
          var dy = e.clientY - lastY;
          lastX = e.clientX;
          lastY = e.clientY;
          pkg3dState.yaw += dx * 0.01;
          pkg3dState.pitch = Math.max(0.05, Math.min(1.55, pkg3dState.pitch + dy * 0.01));
          renderPackage3dCanvas();
        });
        window.addEventListener('mouseup', function () { dragging = false; });
        canvas.addEventListener('wheel', function (e) {
          e.preventDefault();
          pkg3dState.zoom = Math.max(0.35, Math.min(4, pkg3dState.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
          renderPackage3dCanvas();
        }, { passive: false });
        window.addEventListener('resize', debounceFn(function () {
          if (isVisible()) renderPackage3dCanvas();
        }, 100));
      }
    }

    return {
      state: pkg3dState,
      setSelectedIds: setSelectedIds,
      renderPackage3dCanvas: renderPackage3dCanvas,
      renderPackageVisualizer: renderPackageVisualizer,
      bindPackageVisualizerEvents: bindPackageVisualizerEvents
    };
  }

  return {
    createPackages3dController: createPackages3dController
  };
}));
