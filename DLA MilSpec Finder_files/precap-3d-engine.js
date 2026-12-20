/*
 * DLA MilSpec Finder — Live 3D Pre-Cap Microscope Renderer & Cleanroom Inspector UI
 * High-DPI 3D perspective projection, live directional ring-light shadows,
 * stepped ceramic shelves, gold lead fingers, glass feedthroughs, kinked-arch wire bonds,
 * 4 high-fidelity commodities, 22 defects, and tactile defect selector cards.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var dataApi = root.Precap3dData || (typeof require === 'function' ? require('./precap-3d-data.js') : null);
  var api = factory(root, dataApi);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Precap3dEngine = api;
  }
}(function (root, Data) {
  'use strict';

  var LOGICAL_W = 760;
  var LOGICAL_H = 510;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function degToRad(d) {
    return (d * Math.PI) / 180;
  }

  function shadeColor(hex, factor) {
    var clean = String(hex || '#64748b').replace('#', '');
    if (clean.length === 3) clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    var r = parseInt(clean.slice(0, 2), 16);
    var g = parseInt(clean.slice(2, 4), 16);
    var b = parseInt(clean.slice(4, 6), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return hex;
    r = clamp(Math.round(r * factor), 0, 255);
    g = clamp(Math.round(g * factor), 0, 255);
    b = clamp(Math.round(b * factor), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  var texCache = null;

  function getMicroTextures(ctx) {
    if (texCache) return texCache;
    texCache = { ceramic: null, epoxy: null, copper: null };
    if (typeof document === 'undefined') return texCache;
    try {
      var makePat = function (size, drawFn) {
        var c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        var g = c.getContext('2d');
        if (!g) return null;
        drawFn(g, size);
        return ctx.createPattern(c, 'repeat');
      };
      // Fine sintered 96% Alumina ceramic grain (128x128 seeded PRNG, zero polka dots)
      texCache.ceramic = makePat(128, function (g, s) {
        g.fillStyle = '#cfd7e3';
        g.fillRect(0, 0, s, s);
        var seed = 1337;
        var rnd = function () {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        for (var i = 0; i < 2600; i += 1) {
          var x = Math.floor(rnd() * s);
          var y = Math.floor(rnd() * s);
          var r = rnd();
          g.fillStyle = r > 0.52 ? 'rgba(255,255,255,0.22)' : 'rgba(100,116,139,0.16)';
          g.fillRect(x, y, 1, 1);
        }
      });
      // Brushed Kovar / nickel-plated cavity floor grain
      texCache.kovar = makePat(128, function (g, s) {
        g.fillStyle = '#182235';
        g.fillRect(0, 0, s, s);
        for (var y = 0; y < s; y += 1) {
          g.fillStyle = (y % 3 === 0) ? 'rgba(148,163,184,0.08)' : 'rgba(2,6,23,0.16)';
          g.fillRect(0, y, s, 1);
        }
      });
      // Fine micro-granular conductive silver-epoxy paste texture (128x128 seeded PRNG, zero polka dots)
      texCache.epoxy = makePat(128, function (g, s) {
        g.fillStyle = '#98a2b0';
        g.fillRect(0, 0, s, s);
        var eSeed = 4242;
        var eRnd = function () {
          eSeed = (eSeed * 1664525 + 1013904223) >>> 0;
          return eSeed / 4294967296;
        };
        for (var i = 0; i < 3400; i += 1) {
          var x = Math.floor(eRnd() * s);
          var y = Math.floor(eRnd() * s);
          var r = eRnd();
          g.fillStyle = r > 0.72
            ? 'rgba(255,255,255,0.26)'
            : (r > 0.45 ? 'rgba(226,232,240,0.20)' : (r > 0.18 ? 'rgba(71,85,105,0.20)' : 'rgba(30,41,59,0.14)'));
          g.fillRect(x, y, 1, 1);
        }
      });
      // Satin Au-Si eutectic crystalline grain
      texCache.eutectic = makePat(128, function (g, s) {
        g.fillStyle = '#b98c2b';
        g.fillRect(0, 0, s, s);
        var uSeed = 7919;
        var uRnd = function () {
          uSeed = (uSeed * 1664525 + 1013904223) >>> 0;
          return uSeed / 4294967296;
        };
        for (var i = 0; i < 2400; i += 1) {
          var x = Math.floor(uRnd() * s);
          var y = Math.floor(uRnd() * s);
          var r = uRnd();
          g.fillStyle = r > 0.55 ? 'rgba(254,240,138,0.20)' : 'rgba(113,63,18,0.20)';
          g.fillRect(x, y, 1, 1);
        }
      });
      // Brushed Cu-Mo heat spreader grain
      texCache.copper = makePat(64, function (g, s) {
        g.fillStyle = '#d97706';
        g.fillRect(0, 0, s, s);
        for (var y = 0; y < s; y += 2) {
          g.fillStyle = (y % 4 === 0) ? 'rgba(254,243,199,0.16)' : 'rgba(120,53,15,0.18)';
          g.fillRect(0, y, s, 1);
        }
      });
    } catch (e) {
      // Fallback cleanly in minimal environments
    }
    return texCache;
  }

  function playCleanroomSfx(kind, enabled) {
    if (!enabled || typeof root === 'undefined') return;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      if (!root._p3dAudioCtx) root._p3dAudioCtx = new AC();
      var ac = root._p3dAudioCtx;
      if (ac.state === 'suspended' && typeof ac.resume === 'function') ac.resume();
      var now = ac.currentTime;
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.connect(gain);
      gain.connect(ac.destination);
      if (kind === 'pass') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.14);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now);
        osc.stop(now + 0.23);
      } else if (kind === 'fail') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (kind === 'pin') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, now);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.09);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        gain.gain.setValueAtTime(0.025, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.start(now);
        osc.stop(now + 0.06);
      }
    } catch (e) {
      // Ignore audio errors in headless browsers
    }
  }

  function createPrecap3dRenderer(canvas) {
    var cam = {
      yawDeg: -22,
      tiltDeg: 32,
      panX: 0,
      panY: 0,
      mag: 30,
      lightMode: 'oblique', // coaxial | oblique | darkfield
      lightAngleDeg: 35,
      showReticle: true,
      showPristinePeek: false,
      showLabels: false,
      compareSplit: false,
      splitRatio: 0.5,
      loupeEnabled: false,
      lightSweep: false,
      reticleMode: 'crosshair', // crosshair | ball_gauge | pitch_grid | off
      focusZ: 14,
      autoFocus: true
    };

    var animTarget = null;
    var currentUnit = null;
    var userPins = [];
    var caliperPts = [];
    var popups = [];
    var revealDefects = false;
    var pulsePhase = 0;
    var mousePos = null;
    var loupeBuf = null;

    function getLightVec() {
      var rad = degToRad(cam.lightAngleDeg);
      return { x: Math.cos(rad), y: Math.sin(rad) };
    }

    function getViewVec() {
      var sy = Math.sin(degToRad(cam.yawDeg));
      var cy = Math.cos(degToRad(cam.yawDeg));
      var st = Math.sin(degToRad(cam.tiltDeg));
      var ct = Math.cos(degToRad(cam.tiltDeg));
      return { x: sy * st, y: cy * st, z: ct };
    }

    function getLightVec3D() {
      var lv = getLightVec();
      var xyScale = cam.lightMode === 'coaxial' ? 0.25 : (cam.lightMode === 'darkfield' ? 0.92 : 0.66);
      var zVal = cam.lightMode === 'coaxial' ? 0.968 : (cam.lightMode === 'darkfield' ? 0.392 : 0.751);
      var len = Math.max(0.001, Math.hypot(lv.x * xyScale, lv.y * xyScale, zVal));
      return { x: (lv.x * xyScale) / len, y: (lv.y * xyScale) / len, z: zVal / len };
    }

    function shadeParabolicQuad(nx, ny, nz, baseRgb, specStrength, shininess, warmSpec) {
      var L = getLightVec3D();
      var V = getViewVec();
      var nDotL = Math.max(0, nx * L.x + ny * L.y + nz * L.z);
      var hx = L.x + V.x;
      var hy = L.y + V.y;
      var hz = L.z + V.z;
      var hLen = Math.max(0.001, Math.hypot(hx, hy, hz));
      var nDotH = Math.max(0, (nx * hx + ny * hy + nz * hz) / hLen);
      var spec = Math.pow(nDotH, shininess || 10) * (specStrength || 0.45);
      var ambient = cam.lightMode === 'darkfield' ? 0.30 : 0.44;
      var diff = (cam.lightMode === 'darkfield' ? 0.56 : 0.58) * nDotL;
      var shade = ambient + diff;
      var sr = warmSpec ? 255 : 248;
      var sg = warmSpec ? 246 : 250;
      var sb = warmSpec ? 214 : 255;
      var r = clamp(Math.round(baseRgb[0] * shade * (1 - spec) + sr * spec), 0, 255);
      var g = clamp(Math.round(baseRgb[1] * shade * (1 - spec) + sg * spec), 0, 255);
      var b = clamp(Math.round(baseRgb[2] * shade * (1 - spec) + sb * spec), 0, 255);
      return 'rgb(' + r + ',' + g + ',' + b + ')';
    }

    function getScaleFactor(w, h) {
      var minDim = Math.min(w || LOGICAL_W, h || LOGICAL_H);
      return (minDim / 310) * (cam.mag / 30);
    }

    function project(wx, wy, wz, w, h) {
      var cy = Math.cos(degToRad(cam.yawDeg));
      var sy = Math.sin(degToRad(cam.yawDeg));
      var rx = wx * cy - wy * sy;
      var ry = wx * sy + wy * cy;

      var ct = Math.cos(degToRad(cam.tiltDeg));
      var st = Math.sin(degToRad(cam.tiltDeg));
      var py = ry * ct - wz * st;
      var pz = ry * st + wz * ct;

      var dist = 740;
      var persp = dist / Math.max(180, dist - pz);
      var sc = getScaleFactor(w, h) * persp;
      return {
        x: (w * 0.5) + (rx + cam.panX) * sc,
        y: (h * 0.5) + (py + cam.panY) * sc,
        depth: pz,
        scale: sc
      };
    }

    function screenToWorldZ(sx, sy, targetZ, w, h) {
      var sc = getScaleFactor(w, h);
      var gx = (sx - w * 0.5) / sc - cam.panX;
      var gy = (sy - h * 0.5) / sc - cam.panY;
      var ct = Math.cos(degToRad(cam.tiltDeg));
      var st = Math.sin(degToRad(cam.tiltDeg));
      var ry = (gy + targetZ * st) / Math.max(0.2, ct);
      var cy = Math.cos(degToRad(cam.yawDeg));
      var syaw = Math.sin(degToRad(cam.yawDeg));
      return {
        x: gx * cy + ry * syaw,
        y: -gx * syaw + ry * cy,
        z: targetZ
      };
    }

    function drawPoly(ctx, pts, fill, stroke, lineW) {
      if (!pts.length) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineW || 1;
        ctx.stroke();
      }
    }

    function drawLine3D(ctx, x1, y1, z1, x2, y2, z2, color, widthMm, w, h) {
      var a = project(x1, y1, z1, w, h);
      var b = project(x2, y2, z2, w, h);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, a.scale * (widthMm || 1.5));
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    function drawBox3D(ctx, x1, y1, z1, x2, y2, z2, colors, w, h) {
      var lv = getLightVec();
      var baseSide = colors.side || '#475569';
      var nShade = clamp(0.95 - lv.y * 0.22, 0.62, 1.25);
      var sShade = clamp(0.95 + lv.y * 0.22, 0.62, 1.25);
      var eShade = clamp(0.95 + lv.x * 0.22, 0.62, 1.25);
      var wShade = clamp(0.95 - lv.x * 0.22, 0.62, 1.25);
      var tShade = cam.lightMode === 'darkfield' ? 0.78 : (cam.lightMode === 'coaxial' ? 1.08 : 1.0);

      var p = [
        project(x1, y1, z1, w, h), project(x2, y1, z1, w, h), project(x2, y2, z1, w, h), project(x1, y2, z1, w, h),
        project(x1, y1, z2, w, h), project(x2, y1, z2, w, h), project(x2, y2, z2, w, h), project(x1, y2, z2, w, h)
      ];
      var faces = [
        { idx: [0, 1, 5, 4], col: colors.north || shadeColor(baseSide, nShade), stroke: colors.stroke },
        { idx: [1, 2, 6, 5], col: colors.east || shadeColor(baseSide, eShade), stroke: colors.stroke },
        { idx: [2, 3, 7, 6], col: colors.south || shadeColor(baseSide, sShade), stroke: colors.stroke },
        { idx: [3, 0, 4, 7], col: colors.west || shadeColor(baseSide, wShade), stroke: colors.stroke },
        { idx: [4, 5, 6, 7], col: shadeColor(colors.top, tShade), stroke: colors.topStroke || colors.stroke }
      ];
      faces.forEach(function (f) {
        f.depth = (p[f.idx[0]].depth + p[f.idx[1]].depth + p[f.idx[2]].depth + p[f.idx[3]].depth) * 0.25;
      });
      faces.sort(function (a, b) { return a.depth - b.depth; });
      faces.forEach(function (f) {
        drawPoly(ctx, [p[f.idx[0]], p[f.idx[1]], p[f.idx[2]], p[f.idx[3]]], f.col, f.stroke, 0.9);
      });
    }

    function fillMetallicPoly(ctx, pts, baseCol, hiCol, stroke, lineW) {
      if (!pts.length) return;
      var minX = pts[0].x, maxX = pts[0].x, minY = pts[0].y, maxY = pts[0].y;
      for (var i = 1; i < pts.length; i += 1) {
        if (pts[i].x < minX) minX = pts[i].x;
        if (pts[i].x > maxX) maxX = pts[i].x;
        if (pts[i].y < minY) minY = pts[i].y;
        if (pts[i].y > maxY) maxY = pts[i].y;
      }
      var lv = getLightVec();
      var cx = (minX + maxX) * 0.5;
      var cy = (minY + maxY) * 0.5;
      var span = Math.max(12, Math.max(maxX - minX, maxY - minY) * 0.65);
      var grad = ctx.createLinearGradient(cx - lv.x * span, cy - lv.y * span, cx + lv.x * span, cy + lv.y * span);
      grad.addColorStop(0, baseCol);
      grad.addColorStop(0.48, hiCol);
      grad.addColorStop(1, baseCol);
      drawPoly(ctx, pts, grad, stroke, lineW);
    }

    function projectEllipse3D(cx, cy, cz, rx, ry, segs, w, h, zSlopeX) {
      var pts = [];
      var n = segs || 20;
      var slope = zSlopeX || 0;
      for (var i = 0; i < n; i += 1) {
        var a = (i / n) * Math.PI * 2;
        var wx = cx + Math.cos(a) * rx;
        var wy = cy + Math.sin(a) * ry;
        var wz = cz + (wx - cx) * slope;
        pts.push(project(wx, wy, wz, w, h));
      }
      return pts;
    }

    function drawPolygonSlab3D(ctx, poly2d, zBotFn, zTopFn, opts, w, h) {
      var o = opts || {};
      var lv = getLightVec();
      var zB = typeof zBotFn === 'function' ? zBotFn : function () { return Number(zBotFn) || 0; };
      var zT = typeof zTopFn === 'function' ? zTopFn : function () { return Number(zTopFn) || 1; };
      var botPts = poly2d.map(function (pt) { return project(pt[0], pt[1], zB(pt[0], pt[1]), w, h); });
      var topPts = poly2d.map(function (pt) { return project(pt[0], pt[1], zT(pt[0], pt[1]), w, h); });

      var sides = [];
      for (var i = 0; i < poly2d.length; i += 1) {
        var j = (i + 1) % poly2d.length;
        var dx = poly2d[j][0] - poly2d[i][0];
        var dy = poly2d[j][1] - poly2d[i][1];
        var len = Math.max(0.001, Math.hypot(dx, dy));
        var nx = dy / len;
        var ny = -dx / len;
        var ndotl = nx * lv.x + ny * lv.y;
        var shade = clamp(0.88 + ndotl * 0.28, 0.52, 1.25);
        var depth = (botPts[i].depth + botPts[j].depth + topPts[j].depth + topPts[i].depth) * 0.25;
        var customCol = o.sideColorFn ? o.sideColorFn(i, j, shade) : null;
        sides.push({
          pts: [botPts[i], botPts[j], topPts[j], topPts[i]],
          col: customCol || shadeColor(o.side || '#475569', shade),
          stroke: o.sideStroke || o.stroke || 'rgba(15,23,42,0.45)',
          depth: depth
        });
      }
      sides.sort(function (a, b) { return a.depth - b.depth; });
      sides.forEach(function (s) {
        drawPoly(ctx, s.pts, s.col, s.stroke, o.sideLineW || 0.8);
      });

      if (o.topGrad) {
        var grad = ctx.createLinearGradient(topPts[0].x, topPts[0].y, topPts[Math.floor(topPts.length * 0.5)].x, topPts[Math.floor(topPts.length * 0.5)].y);
        o.topGrad.forEach(function (stop) { grad.addColorStop(stop[0], stop[1]); });
        drawPoly(ctx, topPts, grad, o.topStroke || o.stroke, o.topLineW || 1.1);
      } else {
        drawPoly(ctx, topPts, o.top || '#94a3b8', o.topStroke || o.stroke, o.topLineW || 1.0);
      }
      return topPts;
    }

    function drawDome3D(ctx, cx, cy, cz, rx, ry, hDome, baseCol, hiCol, strokeCol, w, h) {
      var lv = getLightVec();
      // Contact shadow
      var shPts = projectEllipse3D(cx - lv.x * 1.1, cy - lv.y * 1.1, cz - 0.1, rx * 1.08, ry * 1.08, 14, w, h);
      drawPoly(ctx, shPts, 'rgba(2, 6, 23, 0.48)', null, 0);
      // Lower skirt
      var basePts = projectEllipse3D(cx, cy, cz, rx, ry, 16, w, h);
      fillMetallicPoly(ctx, basePts, baseCol, hiCol, strokeCol, 0.8);
      // Mid crown
      var midPts = projectEllipse3D(cx + lv.x * rx * 0.12, cy + lv.y * ry * 0.12, cz + hDome * 0.55, rx * 0.68, ry * 0.68, 14, w, h);
      drawPoly(ctx, midPts, hiCol, null, 0);
      // Specular apex
      var topPts = projectEllipse3D(cx + lv.x * rx * 0.24, cy + lv.y * ry * 0.24, cz + hDome * 0.92, rx * 0.28, ry * 0.28, 10, w, h);
      drawPoly(ctx, topPts, 'rgba(255, 255, 255, 0.68)', null, 0);
    }

    function drawOrganicBlob3D(ctx, cx, cy, cz, rx, ry, seed, fill, hiFill, stroke, w, h, zSlopeX) {
      var pts = [];
      var n = 18;
      var slope = zSlopeX || 0;
      for (var i = 0; i < n; i += 1) {
        var a = (i / n) * Math.PI * 2;
        var wob = 1 + 0.18 * Math.sin(a * 3 + seed) + 0.11 * Math.cos(a * 5 - seed * 1.7);
        var wx = cx + Math.cos(a) * rx * wob;
        var wy = cy + Math.sin(a) * ry * wob;
        var wz = cz + (wx - cx) * slope;
        pts.push(project(wx, wy, wz, w, h));
      }
      drawPoly(ctx, pts, fill, stroke || null, stroke ? 0.7 : 0);
      if (hiFill) {
        var lv = getLightVec();
        var hiPts = projectEllipse3D(cx + lv.x * rx * 0.22, cy + lv.y * ry * 0.22, cz + 0.35, rx * 0.38, ry * 0.35, 10, w, h, slope);
        drawPoly(ctx, hiPts, hiFill, null, 0);
      }
      return pts;
    }

    function drawStarGlint(ctx, x, y, r, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha !== undefined ? alpha : 0.85;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.2, r * 0.25), 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }

    function drawGlassFeedthroughPin(ctx, x, y, z, w, h, isCracked, opts) {
      var o = opts || {};
      var lv = getLightVec();
      var rFlange = o.rFlange || 5.1;
      var rGlass = o.rGlass || 3.9;
      var shaftR = o.shaftR || 1.9;
      var postTopZ = o.postTopZ || (z + 1.4);
      var isNailhead = Boolean(o.isNailhead);
      var segs = 24;

      // 1. Contact shadow + 3D beveled Kovar outer eyelet bezel
      drawPoly(ctx, projectEllipse3D(x - lv.x * 0.4, y - lv.y * 0.4, z - 0.05, rFlange + 0.5, rFlange + 0.5, segs, w, h), 'rgba(2, 6, 23, 0.36)', null, 0);
      var flangePoly = [];
      for (var fi = 0; fi < segs; fi += 1) {
        var fa = (fi / segs) * Math.PI * 2;
        flangePoly.push([x + Math.cos(fa) * rFlange, y + Math.sin(fa) * rFlange]);
      }
      drawPolygonSlab3D(ctx, flangePoly, z, z + 0.85, {
        top: '#64748b',
        side: '#334155',
        topStroke: '#94a3b8',
        sideStroke: '#1e293b',
        topLineW: 0.8
      }, w, h);

      // 2. Recessed concave emerald borosilicate glass meniscus (multi-zone wetting + specular arc)
      var zGlass = z + 0.88;
      drawPoly(ctx, projectEllipse3D(x, y, zGlass, rGlass, rGlass, segs, w, h), '#022c22', '#0f172a', 0.7);
      drawPoly(ctx, projectEllipse3D(x, y, zGlass + 0.03, rGlass * 0.90, rGlass * 0.90, segs, w, h), '#065f46', '#047857', 0.55);
      drawPoly(ctx, projectEllipse3D(x, y, zGlass + 0.05, rGlass * 0.62, rGlass * 0.62, segs, w, h), '#047857', null, 0);
      drawPoly(ctx, projectEllipse3D(x + lv.x * (rGlass * 0.34), y + lv.y * (rGlass * 0.34), zGlass + 0.08, rGlass * 0.28, rGlass * 0.20, 12, w, h), 'rgba(167, 243, 208, 0.54)', null, 0);

      // 3. Benign <25% outer-rim glass chip (Cosmetic Accept Trap)
      if (o.hasBenignChip && !isCracked) {
        var chAng = 0.85;
        var chX = x + Math.cos(chAng) * (rGlass - 0.55);
        var chY = y + Math.sin(chAng) * (rGlass - 0.55);
        drawPoly(ctx, projectOrientedEllipse3D(chX, chY, zGlass + 0.1, 0.9, 0.55, chAng + Math.PI * 0.5, 10, w, h), 'rgba(203, 213, 225, 0.65)', '#0f172a', 0.5);
      }

      // 4. Reject >50% radial + circumferential borosilicate glass fracture
      if (isCracked) {
        var cs = getUnitSubtlety().crackScale || 0.72;
        var rIn = shaftR + 0.25;
        var rOut = rGlass - 0.15;
        var a1 = -0.55;
        var a2 = 2.35;
        // Primary radial crack >75% across annulus + bright internal glass refraction edge
        drawLine3D(ctx, x + Math.cos(a1) * rIn, y + Math.sin(a1) * rIn, zGlass + 0.12, x + Math.cos(a1 + 0.12) * ((rIn + rOut) * 0.52), y + Math.sin(a1 + 0.12) * ((rIn + rOut) * 0.52), zGlass + 0.12, '#020617', 1.25 * cs + 0.45, w, h);
        drawLine3D(ctx, x + Math.cos(a1 + 0.12) * ((rIn + rOut) * 0.52), y + Math.sin(a1 + 0.12) * ((rIn + rOut) * 0.52), zGlass + 0.12, x + Math.cos(a1 - 0.06) * rOut, y + Math.sin(a1 - 0.06) * rOut, zGlass + 0.12, '#020617', 1.15 * cs + 0.4, w, h);
        drawLine3D(ctx, x + Math.cos(a1 + 0.06) * (rIn + 0.2), y + Math.sin(a1 + 0.06) * (rIn + 0.2), zGlass + 0.14, x + Math.cos(a1 - 0.03) * (rOut - 0.2), y + Math.sin(a1 - 0.03) * (rOut - 0.2), zGlass + 0.14, 'rgba(226, 232, 240, 0.78)', 0.65, w, h);
        // Secondary opposite radial/circumferential fracture branch
        drawLine3D(ctx, x + Math.cos(a2) * rIn, y + Math.sin(a2) * rIn, zGlass + 0.12, x + Math.cos(a2 - 0.15) * rOut, y + Math.sin(a2 - 0.15) * rOut, zGlass + 0.12, '#020617', 1.1 * cs + 0.35, w, h);
        drawLine3D(ctx, x + Math.cos(a1 + 0.25) * (rGlass * 0.70), y + Math.sin(a1 + 0.25) * (rGlass * 0.70), zGlass + 0.12, x + Math.cos(a1 + 1.05) * (rGlass * 0.74), y + Math.sin(a1 + 1.05) * (rGlass * 0.74), zGlass + 0.12, 'rgba(226, 232, 240, 0.72)', 0.7, w, h);
      }

      // 5. Center gold-plated Kovar terminal post
      if (isNailhead) {
        var cSegs = 14;
        var shaftPoly = [];
        for (var si = 0; si < cSegs; si += 1) {
          var sa = (si / cSegs) * Math.PI * 2;
          shaftPoly.push([x + Math.cos(sa) * shaftR, y + Math.sin(sa) * shaftR]);
        }
        drawPolygonSlab3D(ctx, shaftPoly, zGlass + 0.05, postTopZ - 1.3, {
          top: '#ca8a04',
          side: '#a16207',
          stroke: '#713f12',
          sideLineW: 0.45
        }, w, h);
        var nailR = o.nailR || 3.9;
        var nailPoly = [];
        for (var ni = 0; ni < cSegs; ni += 1) {
          var na = (ni / cSegs) * Math.PI * 2;
          nailPoly.push([x + Math.cos(na) * nailR, y + Math.sin(na) * nailR]);
        }
        drawPolygonSlab3D(ctx, nailPoly, postTopZ - 1.3, postTopZ, {
          top: '#eab308',
          side: '#a16207',
          stroke: '#713f12',
          topStroke: '#fde047',
          sideLineW: 0.5
        }, w, h);
      } else {
        drawDome3D(ctx, x, y, zGlass + 0.15, shaftR, shaftR, 1.4, '#ca8a04', '#fef08a', '#854d0e', w, h);
      }
    }

    function getUnitSubtlety() {
      if (currentUnit && currentUnit.subtletyTier) return currentUnit.subtletyTier;
      if (typeof Data.getSubtletyTier === 'function') return Data.getSubtletyTier(currentUnit && currentUnit.subtlety);
      return {
        id: 'realistic', name: 'Realistic Cleanroom',
        offpadShift: 2.05, offpadShiftMil: 2.55, oversquashR: 3.65,
        sweepAmp: 9.2, sagDrop: 2.35, pigtailLen: 7.4,
        fodScale: 0.62, crackScale: 0.62, scratchScale: 0.65, bleedScale: 0.65, corrScale: 0.68
      };
    }

    function getUnitVisualProfile() {
      if (currentUnit && currentUnit.visualProfile) return currentUnit.visualProfile;
      return {
        diePalette: { id: 'cobalt_si3n4', top: '#1e3a5f', dark: '#172554', bus: 'rgba(226, 232, 240, 0.62)', cell: 'rgba(56, 189, 248, 0.15)', sheenA: 'rgba(167, 243, 208, 0.14)', sheenB: 'rgba(192, 132, 252, 0.12)' },
        dieLayout: 'sram_quad',
        dieCode: 'REV 4B',
        ceramicStyle: { id: 'alumina_cool', top: '#dbe3ee', side: '#94a3b8', stroke: '#64748b' },
        floorStyle: 'kovar_brushed',
        goldWarmth: 1.0,
        dieOffsetX: 0,
        dieOffsetY: 0,
        filletWidth: 5.2,
        filletAttachType: 'epoxy',
        benignThinEdge: -1,
        benignFlecks: [],
        bondVariations: []
      };
    }

    function drawSubstrateLandingPad(ctx, post, wireType, defectType, padDirX, padDirY, w, h, bondVar, subTier, isCircularPost) {
      var bv = bondVar || {};
      var st = subTier || getUnitSubtlety();
      if (isCircularPost) {
        fillMetallicPoly(ctx, projectEllipse3D(post.x, post.y, post.z, 3.85, 3.85, 18, w, h), '#a16207', '#fef08a', '#713f12', 0.85);
        fillMetallicPoly(ctx, projectEllipse3D(post.x, post.y, post.z + 0.06, 3.05, 3.05, 16, w, h), '#ca8a04', '#fef9c3', '#854d0e', 0.75);
      } else {
        var ps = 7.8;
        // Outer Ni/Au pad chamfered base + gleaming brushed Au top plating
        var p1 = project(post.x - ps * 0.5, post.y - ps * 0.5, post.z, w, h);
        var p2 = project(post.x + ps * 0.5, post.y - ps * 0.5, post.z, w, h);
        var p3 = project(post.x + ps * 0.5, post.y + ps * 0.5, post.z, w, h);
        var p4 = project(post.x - ps * 0.5, post.y + ps * 0.5, post.z, w, h);
        fillMetallicPoly(ctx, [p1, p2, p3, p4], '#a16207', '#fef08a', '#713f12', 0.9);
        var ip = 6.2;
        var i1 = project(post.x - ip * 0.5, post.y - ip * 0.5, post.z + 0.06, w, h);
        var i2 = project(post.x + ip * 0.5, post.y - ip * 0.5, post.z + 0.06, w, h);
        var i3 = project(post.x + ip * 0.5, post.y + ip * 0.5, post.z + 0.06, w, h);
        var i4 = project(post.x - ip * 0.5, post.y + ip * 0.5, post.z + 0.06, w, h);
        fillMetallicPoly(ctx, [i1, i2, i3, i4], '#ca8a04', '#fef9c3', '#854d0e', 0.85);
      }

      var sx = post.x + (bv.stitchOffX || 0);
      var sy = post.y + (bv.stitchOffY || 0);
      var ang = Math.atan2(padDirY, padDirX);

      if (defectType === 'bond_on_die_mount') {
        var mTex = getMicroTextures(ctx);
        drawOrganicBlob3D(ctx, sx + 0.6, sy + 0.4, post.z + 0.09, 2.9, 2.2, sx + sy, 'rgba(155, 108, 44, 0.28)', null, null, w, h);
        drawOrganicBlob3D(ctx, sx + 0.4, sy + 0.2, post.z + 0.14, 2.35, 1.75, sx * 0.7 + sy, mTex.epoxy || '#98a2b0', 'rgba(248, 250, 252, 0.22)', 'rgba(71, 85, 105, 0.55)', w, h);
      }

      // True 3D perspective crescent/fishtail stitch & ultrasonic wedge footprint
      if (defectType !== 'missing_lifted_wire') {
        var stitchZ = post.z + 0.28;
        // Soft contact shadow beneath stitch
        drawPoly(ctx, projectOrientedEllipse3D(sx + 0.3, sy + 0.35, post.z + 0.12, 2.75, 1.55, ang, 14, w, h), 'rgba(2, 6, 23, 0.24)', null, 0);

        if (defectType === 'bad_compound_bond') {
          // Illegal bimetallic / <75% overlap compound bond: Al wedge base + misaligned Au security ball
          fillMetallicPoly(ctx, projectOrientedEllipse3D(sx, sy, stitchZ, 2.7, 1.5, ang, 16, w, h), '#cbd5e1', '#f8fafc', '#334155', 0.85);
          drawDome3D(ctx, sx + 1.55, sy - 1.15, stitchZ + 0.15, 2.0, 2.0, 1.4, '#ca8a04', '#fef08a', '#713f12', w, h);
        } else if (defectType === 'xaxis_skidded_crescent') {
          // Skidded X-axis (3-to-9) crescent: smeared laterally perpendicular to wire axis
          fillMetallicPoly(ctx, projectOrientedEllipse3D(sx + 0.6, sy + 0.3, stitchZ, 3.1, 1.15, ang + Math.PI * 0.5, 16, w, h), '#f59e0b', '#fef08a', '#92400e', 0.85);
        } else {
          var isAl = wireType === 'al';
          var stCol = isAl ? '#e2e8f0' : '#facc15';
          var stHi = isAl ? '#ffffff' : '#fef9c3';
          var stEdge = isAl ? '#475569' : '#713f12';
          fillMetallicPoly(ctx, projectOrientedEllipse3D(sx, sy, stitchZ, 2.65, 1.45, ang, 16, w, h), stCol, stHi, stEdge, 0.9);
          // Capillary crescent / ultrasonic tool impression arc
          var nx = -Math.sin(ang);
          var ny = Math.cos(ang);
          drawLine3D(ctx, sx - nx * 1.1, sy - ny * 1.1, stitchZ + 0.08, sx + nx * 1.1, sy + ny * 1.1, stitchZ + 0.08, 'rgba(15, 23, 42, 0.48)', 0.75, w, h);
        }

        // Natural short acceptable tail (1.2-2.8 units) on healthy stitches; excessive tail when long_pigtail
        var len = Math.max(1, Math.hypot(padDirX, padDirY));
        var tail = defectType === 'long_pigtail' ? st.pigtailLen : (bv.tailLen || 1.6);
        var tailZ = defectType === 'long_pigtail' ? (post.z + 2.4) : (post.z + 0.52);
        drawLine3D(ctx, sx, sy, post.z + 0.36, sx + (padDirX / len) * tail, sy + (padDirY / len) * tail, tailZ, wireType === 'al' ? '#e2e8f0' : '#fbbf24', wireType === 'al' ? 1.3 : 1.05, w, h);
      }
      return { x: sx, y: sy, z: post.z + 0.35 };
    }

    function projectOrientedEllipse3D(cx, cy, cz, rx, ry, rotRad, segs, w, h) {
      var pts = [];
      var cR = Math.cos(rotRad);
      var sR = Math.sin(rotRad);
      for (var i = 0; i < segs; i += 1) {
        var a = (i / segs) * Math.PI * 2;
        var lx = Math.cos(a) * rx;
        var ly = Math.sin(a) * ry;
        pts.push(project(cx + lx * cR - ly * sR, cy + lx * sR + ly * cR, cz, w, h));
      }
      return pts;
    }

    function buildWireArchData(p0, p1, archH, wireColor, w, h, defectType, defectSeed, bondVar, subTier, wireType, isHeavyAl) {
      var lv = getLightVec();
      var bv = bondVar || {};
      var st = subTier || getUnitSubtlety();
      var segs = 28;
      var pts3d = [];
      var shadPts = [];
      var segShades = [];
      var isBroken = defectType === 'missing_lifted_wire';
      var isSag = defectType === 'sagging_loop';
      var isCross = defectType === 'crossing_wires';
      var isTaut = defectType === 'no_stress_relief_taut';
      var isHighLoop = defectType === 'excessive_loop_height';
      var isNick = defectType === 'wire_neck_nick';
      var isAl = wireType === 'al';
      var effArchH = isTaut ? 1.1 : (isHighLoop ? archH * 1.95 : (archH + (bv.archHDelta || 0)));
      var worldPts = [];

      for (var i = 0; i <= segs; i += 1) {
        var t = i / segs;
        if (isBroken && t > 0.48) break;
        var x = p0.x + (p1.x - p0.x) * t;
        var y = p0.y + (p1.y - p0.y) * t;
        var dx = p1.x - p0.x;
        var dy = p1.y - p0.y;
        var len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        var lat = Math.sin(t * Math.PI) * ((bv.lateralSweep || 0) + (isCross ? (defectSeed % 2 === 0 ? st.sweepAmp : -st.sweepAmp) : 0));
        if (lat !== 0) {
          x += (-dy / len) * lat;
          y += (dx / len) * lat;
        }
        var zBase = p0.z + (p1.z - p0.z) * t;
        var loopShape;
        if (isTaut) {
          loopShape = Math.sin(t * Math.PI) * 0.35;
        } else if (isAl) {
          // Ultrasonic Al wedge: smooth low-angle heel takeoff, balanced arch, tangent descent
          loopShape = Math.sin(Math.pow(t, 0.86) * Math.PI);
        } else {
          // Thermosonic Au ball: steep vertical HAZ takeoff (t=0..0.15), reverse-kink apex, sweeping span
          var rise = Math.min(1, t / 0.16);
          var kink = Math.pow(Math.sin(Math.pow(t, 0.56) * Math.PI), 0.92);
          loopShape = t < 0.16 ? (rise * 0.68 + kink * 0.32) : kink;
        }
        var z = isSag
          ? (zBase - st.sagDrop * Math.sin(t * Math.PI) + 0.7)
          : isBroken
            ? (p0.z + 11 * Math.sin(t * Math.PI * 1.45))
            : (zBase + effArchH * loopShape);
        worldPts.push({ x: x, y: y, z: z, t: t });
        pts3d.push(project(x, y, z, w, h));

        // Anchored cast shadow: smoothstep local surface height from die top (p0.z) to substrate/post (p1.z)
        var sT = Math.max(0, Math.min(1, (t - 0.32) / 0.33));
        var smoothS = sT * sT * (3 - 2 * sT);
        var zFloor = p0.z + (p1.z - p0.z) * smoothS;
        var hAbove = Math.max(0, z - zFloor);
        var shOffX = -lv.x * hAbove * 0.25;
        var shOffY = -lv.y * hAbove * 0.25;
        shadPts.push(project(x + shOffX, y + shOffY, zFloor + 0.08, w, h));
      }

      for (var si = 0; si < worldPts.length - 1; si += 1) {
        var wa = worldPts[si];
        var wb = worldPts[si + 1];
        var tx = wb.x - wa.x;
        var ty = wb.y - wa.y;
        var tz = wb.z - wa.z;
        var tLen = Math.max(0.01, Math.hypot(tx, ty, tz));
        var horizFactor = 1 - Math.abs(tz / tLen) * 0.45;
        segShades.push(Math.max(0.75, Math.min(1.22, 0.85 + horizFactor * 0.32)));
      }

      return {
        p0: p0,
        p1: p1,
        pts3d: pts3d,
        shadPts: shadPts,
        segShades: segShades,
        wireColor: wireColor,
        wireType: wireType || 'au',
        widthScale: isHeavyAl ? 1.38 : 1.0,
        defectType: defectType,
        nickPt: isNick && worldPts.length > 8 ? worldPts[8] : null,
        crackScale: st.crackScale
      };
    }

    function computeWireVertexNormals(pts) {
      var norms = [];
      var prev = { nx: 0, ny: -1 };
      for (var i = 0; i < pts.length; i += 1) {
        var pPrev = i > 0 ? pts[i - 1] : pts[0];
        var pNext = i < pts.length - 1 ? pts[i + 1] : pts[pts.length - 1];
        var tx = pNext.x - pPrev.x;
        var ty = pNext.y - pPrev.y;
        var tLen = Math.hypot(tx, ty);
        if (tLen >= 0.05) {
          prev = { nx: -ty / tLen, ny: tx / tLen };
        }
        norms.push(prev);
      }
      return norms;
    }

    function drawWireTubeSegment(ctx, seg) {
      var a = seg.a;
      var b = seg.b;
      var dx = b.x - a.x;
      var dy = b.y - a.y;
      var segLen = Math.hypot(dx, dy);
      var sc = (a.scale + b.scale) * 0.5;
      var wSc = seg.widthScale || 1.0;
      var rCore = Math.max(0.75, sc * 0.66 * wSc);
      var rOuter = Math.max(1.08, sc * 0.90 * wSc);
      var shade = seg.shade || 1.0;
      var mainCol = shadeColor(seg.color, shade);
      var isAl = seg.wireType === 'al';

      if (segLen < 0.5) {
        ctx.beginPath();
        ctx.arc(a.x, a.y, rOuter, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(a.x, a.y, rCore, 0, Math.PI * 2);
        ctx.fillStyle = mainCol;
        ctx.fill();
        return;
      }

      var nA = seg.nA || { nx: -dy / segLen, ny: dx / segLen };
      var nB = seg.nB || nA;
      var ex = (dx / segLen) * 0.35;
      var ey = (dy / segLen) * 0.35;
      var bx = b.x + ex;
      var by = b.y + ey;

      // 1. Two thin outer edge rim strips (never crossing the interior of the wire!)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
      ctx.beginPath();
      ctx.moveTo(a.x + nA.nx * rCore, a.y + nA.ny * rCore);
      ctx.lineTo(bx + nB.nx * rCore, by + nB.ny * rCore);
      ctx.lineTo(bx + nB.nx * rOuter, by + nB.ny * rOuter);
      ctx.lineTo(a.x + nA.nx * rOuter, a.y + nA.ny * rOuter);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(a.x - nA.nx * rCore, a.y - nA.ny * rCore);
      ctx.lineTo(bx - nB.nx * rCore, by - nB.ny * rCore);
      ctx.lineTo(bx - nB.nx * rOuter, by - nB.ny * rOuter);
      ctx.lineTo(a.x - nA.nx * rOuter, a.y - nA.ny * rOuter);
      ctx.closePath();
      ctx.fill();

      // 2. Seamless cylindrical metallic cross-section gradient quad
      var mx = (a.x + b.x) * 0.5;
      var my = (a.y + b.y) * 0.5;
      var nmx = nA.nx + nB.nx;
      var nmy = nA.ny + nB.ny;
      var nmLen = Math.max(0.01, Math.hypot(nmx, nmy));
      var gSign = seg.gradSign || 1;
      var ux = (nmx / nmLen) * gSign;
      var uy = (nmy / nmLen) * gSign;

      var grad = ctx.createLinearGradient(mx - ux * rCore, my - uy * rCore, mx + ux * rCore, my + uy * rCore);
      if (isAl) {
        grad.addColorStop(0.0, '#475569');
        grad.addColorStop(0.24, shadeColor('#cbd5e1', shade));
        grad.addColorStop(0.55, '#f8fafc');
        grad.addColorStop(0.72, seg.isDarkfield ? '#ffffff' : 'rgba(255, 255, 255, 0.94)');
        grad.addColorStop(0.88, '#cbd5e1');
        grad.addColorStop(1.0, '#64748b');
      } else {
        grad.addColorStop(0.0, '#78350f');
        grad.addColorStop(0.22, shadeColor('#ca8a04', shade));
        grad.addColorStop(0.50, mainCol);
        grad.addColorStop(0.68, seg.isDarkfield ? '#ffffff' : '#fef9c3');
        grad.addColorStop(0.86, shadeColor('#eab308', shade));
        grad.addColorStop(1.0, '#854d0e');
      }

      ctx.beginPath();
      ctx.moveTo(a.x + nA.nx * rCore, a.y + nA.ny * rCore);
      ctx.lineTo(bx + nB.nx * rCore, by + nB.ny * rCore);
      ctx.lineTo(bx - nB.nx * rCore, by - nB.ny * rCore);
      ctx.lineTo(a.x - nA.nx * rCore, a.y - nA.ny * rCore);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      if (seg.isFirst) {
        ctx.beginPath();
        ctx.arc(a.x, a.y, rCore, 0, Math.PI * 2);
        ctx.fillStyle = mainCol;
        ctx.fill();
      }
      if (seg.isLast) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, rCore, 0, Math.PI * 2);
        ctx.fillStyle = mainCol;
        ctx.fill();
      }
    }

    function renderBondPairs3D(ctx, pairsMeta, w, h) {
      var isDarkfield = cam.lightMode === 'darkfield';
      var padDrawables = [];
      var wireDatas = [];

      // Pass A: Compute pads, balls, stitches and depth-sort them back-to-front
      pairsMeta.forEach(function (m) {
        var p = m.pair;
        var postDepth = project(p.post.x, p.post.y, p.post.z, w, h).depth;
        var padDepth = project(p.pad.x, p.pad.y, p.pad.z, w, h).depth;
        var pStitch = null;
        var pBall = null;

        padDrawables.push({
          depth: postDepth,
          draw: function () {
            pStitch = drawSubstrateLandingPad(ctx, p.post, m.wireType, m.dType, m.postDirX, m.postDirY, w, h, m.bv, m.st, m.isCircularPost);
          }
        });
        padDrawables.push({
          depth: padDepth,
          draw: function () {
            pBall = drawBondPadAndBall(ctx, p.pad.x, p.pad.y, p.pad.z, m.padColor, m.ballColor, m.dType, w, h, m.wireType, m.bv, m.st, m.specTier, p.post.x, p.post.y, m.isHeavyAl);
          }
        });
        wireDatas.push({ meta: m, getEndpoints: function () { return { p0: pBall, p1: pStitch }; } });
      });

      padDrawables.sort(function (a, b) { return a.depth - b.depth; });
      padDrawables.forEach(function (d) { d.draw(); });

      var arches = wireDatas.map(function (wd) {
        var ep = wd.getEndpoints();
        var m = wd.meta;
        return buildWireArchData(ep.p0, ep.p1, m.archH, m.wireColor, w, h, m.dType, m.pair.idx, m.bv, m.st, m.wireType, m.isHeavyAl);
      });

      // Pass B: Soft two-layer diffuse wire cast shadows BEFORE any elevated wire arch
      arches.forEach(function (arch) {
        if (arch.shadPts.length > 1) {
          var sc = arch.pts3d[0].scale * (arch.widthScale || 1.0);
          ctx.beginPath();
          ctx.moveTo(arch.shadPts[0].x, arch.shadPts[0].y);
          for (var si = 1; si < arch.shadPts.length; si += 1) ctx.lineTo(arch.shadPts[si].x, arch.shadPts[si].y);
          ctx.strokeStyle = 'rgba(2, 6, 23, 0.11)';
          ctx.lineWidth = Math.max(1.8, sc * 1.9);
          ctx.lineCap = 'round';
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(arch.shadPts[0].x, arch.shadPts[0].y);
          for (var si2 = 1; si2 < arch.shadPts.length; si2 += 1) ctx.lineTo(arch.shadPts[si2].x, arch.shadPts[si2].y);
          ctx.strokeStyle = 'rgba(2, 6, 23, 0.22)';
          ctx.lineWidth = Math.max(1.0, sc * 1.05);
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      });

      // Pass C: Collect all wire segments globally with smooth vertex normals, sort back-to-front, and draw seamless cylindrical quads
      var allSegs = [];
      arches.forEach(function (arch) {
        var pts = arch.pts3d;
        var norms = computeWireVertexNormals(pts);
        var midN = norms[Math.floor(norms.length * 0.5)] || { nx: 0, ny: -1 };
        var gSign = (midN.nx * -0.5 + midN.ny * -0.7) >= 0 ? 1 : -1;
        for (var i = 0; i < pts.length - 1; i += 1) {
          allSegs.push({
            a: pts[i],
            b: pts[i + 1],
            nA: norms[i],
            nB: norms[i + 1],
            gradSign: gSign,
            isFirst: i === 0,
            isLast: i === pts.length - 2,
            depth: (pts[i].depth + pts[i + 1].depth) * 0.5,
            color: arch.wireColor,
            wireType: arch.wireType,
            widthScale: arch.widthScale * ((arch.defectType === 'wire_neck_nick' && i >= 7 && i <= 9) ? 0.54 : 1.0),
            shade: arch.segShades[i] || 1.0,
            isDarkfield: isDarkfield
          });
        }
      });
      allSegs.sort(function (a, b) { return a.depth - b.depth; });
      allSegs.forEach(function (seg) {
        drawWireTubeSegment(ctx, seg);
      });

      // Draw wedge heel crack markers on top of their stitch sites
      arches.forEach(function (arch) {
        if (arch.defectType === 'wedge_heel_crack') {
          var p0 = arch.p0;
          var p1 = arch.p1;
          var hx = p1.x - (p1.x - p0.x) * 0.08;
          var hy = p1.y - (p1.y - p0.y) * 0.08;
          var hz = p1.z + 1.2;
          var cs = arch.crackScale;
          drawLine3D(ctx, hx - 1.3 * cs, hy - 1.1 * cs, hz, hx + 1.2 * cs, hy + 1.2 * cs, hz - 0.25, '#090e1a', 1.3 * cs + 0.3, w, h);
          drawLine3D(ctx, hx + 0.6 * cs, hy - 0.9 * cs, hz + 0.1, hx - 0.7 * cs, hy + 0.9 * cs, hz - 0.2, '#475569', 0.7, w, h);
        } else if (arch.defectType === 'wire_neck_nick' && arch.nickPt) {
          var np = arch.nickPt;
          drawLine3D(ctx, np.x - 0.9, np.y - 0.8, np.z + 0.45, np.x + 0.9, np.y + 0.8, np.z - 0.35, '#090e1a', 1.35, w, h);
          drawLine3D(ctx, np.x - 0.4, np.y + 0.5, np.z + 0.55, np.x + 0.5, np.y - 0.4, np.z + 0.45, '#f8fafc', 0.55, w, h);
        }
      });
    }

    function drawWireArch(ctx, p0, p1, archH, wireColor, w, h, defectType, defectSeed, bondVar, subTier) {
      var arch = buildWireArchData(p0, p1, archH, wireColor, w, h, defectType, defectSeed, bondVar, subTier, 'au', false);
      if (arch.shadPts.length > 1) {
        ctx.beginPath();
        ctx.moveTo(arch.shadPts[0].x, arch.shadPts[0].y);
        for (var si = 1; si < arch.shadPts.length; si += 1) ctx.lineTo(arch.shadPts[si].x, arch.shadPts[si].y);
        ctx.strokeStyle = 'rgba(2, 6, 23, 0.20)';
        ctx.lineWidth = Math.max(1.0, arch.pts3d[0].scale * 1.05);
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      var isDarkfield = cam.lightMode === 'darkfield';
      var norms = computeWireVertexNormals(arch.pts3d);
      var midN = norms[Math.floor(norms.length * 0.5)] || { nx: 0, ny: -1 };
      var gSign = (midN.nx * -0.5 + midN.ny * -0.7) >= 0 ? 1 : -1;
      for (var i = 0; i < arch.pts3d.length - 1; i += 1) {
        drawWireTubeSegment(ctx, {
          a: arch.pts3d[i],
          b: arch.pts3d[i + 1],
          nA: norms[i],
          nB: norms[i + 1],
          gradSign: gSign,
          isFirst: i === 0,
          isLast: i === arch.pts3d.length - 2,
          depth: (arch.pts3d[i].depth + arch.pts3d[i + 1].depth) * 0.5,
          color: wireColor,
          wireType: 'au',
          widthScale: 1.0,
          shade: arch.segShades[i] || 1.0,
          isDarkfield: isDarkfield
        });
      }
      if (defectType === 'wedge_heel_crack') {
        var hx = p1.x - (p1.x - p0.x) * 0.08;
        var hy = p1.y - (p1.y - p0.y) * 0.08;
        var hz = p1.z + 1.2;
        var cs = arch.crackScale;
        drawLine3D(ctx, hx - 1.3 * cs, hy - 1.1 * cs, hz, hx + 1.2 * cs, hy + 1.2 * cs, hz - 0.25, '#090e1a', 1.3 * cs + 0.3, w, h);
        drawLine3D(ctx, hx + 0.6 * cs, hy - 0.9 * cs, hz + 0.1, hx - 0.7 * cs, hy + 0.9 * cs, hz - 0.2, '#475569', 0.7, w, h);
      }
    }

    function drawBondPadAndBall(ctx, padX, padY, padZ, padColor, ballColor, defectType, w, h, wireType, bondVar, subTier, specTier, postX, postY, isHeavyAl) {
      var bv = bondVar || {};
      var st = subTier || getUnitSubtlety();
      var lv = getLightVec();

      // 1. Al-1%Si interconnect feeder trace connecting pad inward toward active die circuitry
      var dirX = (postX !== undefined ? postX : padX) - padX;
      var dirY = (postY !== undefined ? postY : padY - 20) - padY;
      var dirLen = Math.max(1, Math.hypot(dirX, dirY));
      var inX = -dirX / dirLen;
      var inY = -dirY / dirLen;
      drawLine3D(ctx, padX + inX * 4.0, padY + inY * 4.0, padZ - 0.02, padX + inX * 8.6, padY + inY * 8.6, padZ - 0.02, 'rgba(203, 213, 225, 0.72)', 2.1, w, h);

      // 2. Multi-layer beveled Al-1%Si outer metallization stack (8.2 x 8.2)
      var ps = 8.2;
      var p1 = project(padX - ps * 0.5, padY - ps * 0.5, padZ, w, h);
      var p2 = project(padX + ps * 0.5, padY - ps * 0.5, padZ, w, h);
      var p3 = project(padX + ps * 0.5, padY + ps * 0.5, padZ, w, h);
      var p4 = project(padX - ps * 0.5, padY + ps * 0.5, padZ, w, h);
      if (defectType === 'passivation_corrosion') {
        drawPoly(ctx, [p1, p2, p3, p4], '#31443b', '#475569', 0.85);
      } else {
        fillMetallicPoly(ctx, [p1, p2, p3, p4], '#94a3b8', '#e2e8f0', '#475569', 0.85);
      }

      // 3. Inner unglassivated Al bond window (6.2 x 6.2) with Si3N4 passivation lip & recessed shadow
      var gs = 6.2;
      var g1 = project(padX - gs * 0.5, padY - gs * 0.5, padZ + 0.08, w, h);
      var g2 = project(padX + gs * 0.5, padY - gs * 0.5, padZ + 0.08, w, h);
      var g3 = project(padX + gs * 0.5, padY + gs * 0.5, padZ + 0.08, w, h);
      var g4 = project(padX - gs * 0.5, padY + gs * 0.5, padZ + 0.08, w, h);
      if (defectType !== 'passivation_corrosion') {
        fillMetallicPoly(ctx, [g1, g2, g3, g4], '#cbd5e1', '#f8fafc', 'rgba(56, 189, 248, 0.36)', 0.8);
        // Subtle inner passivation step shadow along top/left edges
        drawLine3D(ctx, padX - gs * 0.5, padY - gs * 0.5, padZ + 0.1, padX + gs * 0.5, padY - gs * 0.5, padZ + 0.1, 'rgba(15, 23, 42, 0.25)', 0.7, w, h);
        drawLine3D(ctx, padX - gs * 0.5, padY - gs * 0.5, padZ + 0.1, padX - gs * 0.5, padY + gs * 0.5, padZ + 0.1, 'rgba(15, 23, 42, 0.22)', 0.7, w, h);
      } else {
        drawPoly(ctx, [g1, g2, g3, g4], null, 'rgba(56, 189, 248, 0.34)', 0.75);
      }

      // 4. Benign wafer-sort probe scrub mark (<12% window, zero oxide exposure) when NOT excessive_probe_disturbed
      if (bv.hasProbeMark && defectType !== 'excessive_probe_disturbed') {
        var prA = bv.probeAng || 0.7;
        var prX = padX + (bv.probeOffX || 0.6);
        var prY = padY + (bv.probeOffY || -0.5);
        var pMark = projectOrientedEllipse3D(prX, prY, padZ + 0.12, 0.78, 0.32, prA, 10, w, h);
        drawPoly(ctx, pMark, 'rgba(71, 85, 105, 0.42)', 'rgba(241, 245, 249, 0.45)', 0.45);
      }

      // Compute exact ball / wedge center (off-pad straddles passivation rim rather than floating far away!)
      var bx = padX + (bv.ballOffX || 0);
      var by = padY + (bv.ballOffY || 0);
      if (defectType === 'ball_offpad') {
        var shift = specTier === 'mil' ? st.offpadShiftMil : st.offpadShift;
        var oa = bv.offpadAngle !== undefined ? bv.offpadAngle : 0.65;
        bx = padX + Math.cos(oa) * shift;
        by = padY + Math.sin(oa) * shift;
      } else if (defectType === 'excessive_probe_disturbed') {
        // Offset bond slightly toward one side so the jagged probe scrub trench is clearly visible beside & beneath >50% of the ball
        var pPerpX = -inY;
        var pPerpY = inX;
        bx = padX - pPerpX * 0.72 + inX * 0.35;
        by = padY - pPerpY * 0.72 + inY * 0.35;
      }

      if (defectType === 'passivation_corrosion') {
        var cSc = st.corrScale;
        drawOrganicBlob3D(ctx, padX + 0.4, padY - 0.3, padZ + 0.22, 3.8 * cSc + 0.8, 3.4 * cSc + 0.8, padX + padY, 'rgba(22, 62, 44, 0.82)', 'rgba(74, 222, 128, 0.18)', '#14532d', w, h);
      } else if (defectType === 'excessive_probe_disturbed') {
        // Unmistakable over-driven wafer-probe scrub crater (>55% window disturbed, extending from under ball out across open Al window)
        var crDirX = -inY;
        var crDirY = inX;
        var crAng = Math.atan2(crDirY, crDirX);
        var crCx = padX + crDirX * 0.55 - inX * 0.35;
        var crCy = padY + crDirY * 0.55 - inY * 0.35;
        // Layer 1: Jagged torn Al perimeter lip
        drawPoly(ctx, projectOrientedEllipse3D(crCx, crCy, padZ + 0.12, 2.75, 1.55, crAng, 16, w, h), '#64748b', '#334155', 0.75);
        // Layer 2: Exposed underlying SiO2 dielectric / dark slate-blue oxide floor + iridescent reflection + striations
        var crOxide = projectOrientedEllipse3D(crCx, crCy, padZ + 0.14, 2.35, 1.18, crAng, 16, w, h);
        drawPoly(ctx, crOxide, '#1e293b', '#0f172a', 0.75);
        drawPoly(ctx, projectOrientedEllipse3D(crCx + crDirX * 0.2, crCy + crDirY * 0.2, padZ + 0.15, 1.65, 0.65, crAng, 12, w, h), 'rgba(56, 189, 248, 0.18)', null, 0);
        drawLine3D(ctx, crCx - crDirX * 1.9, crCy - crDirY * 1.9, padZ + 0.16, crCx + crDirX * 1.9, crCy + crDirY * 1.9, padZ + 0.16, '#090e1a', 0.85, w, h);
        drawLine3D(ctx, crCx - crDirX * 1.6 - crDirY * 0.4, crCy - crDirY * 1.6 + crDirX * 0.4, padZ + 0.16, crCx + crDirX * 1.7 - crDirY * 0.35, crCy + crDirY * 1.7 + crDirX * 0.35, padZ + 0.16, '#334155', 0.65, w, h);
        // Layer 3: Raised bright metallic-silver Al "snowplow" mound at far scrub terminus
        var spX = crCx + crDirX * 2.15;
        var spY = crCy + crDirY * 2.15;
        drawPoly(ctx, projectOrientedEllipse3D(spX + 0.18, spY + 0.2, padZ + 0.14, 0.72, 1.12, crAng, 10, w, h), 'rgba(2, 6, 23, 0.35)', null, 0);
        fillMetallicPoly(ctx, projectOrientedEllipse3D(spX, spY, padZ + 0.22, 0.68, 1.05, crAng, 12, w, h), '#e2e8f0', '#ffffff', '#475569', 0.75);
      }

      var isAlWedge = wireType === 'al' || (String(ballColor).toLowerCase().indexOf('fa') === -1 && String(ballColor).toLowerCase().indexOf('fb') === -1);
      if (isAlWedge) {
        // High-resolution 3D perspective ultrasonic Al wedge bond aligned toward landing post
        var wAng = Math.atan2((postY !== undefined ? postY : padY - 20) - padY, (postX !== undefined ? postX : padX) - padX);
        var isDogEars = defectType === 'heavy_dog_ears';
        var wLenR = isHeavyAl ? 3.1 : 2.55;
        var wWidR = isDogEars ? (isHeavyAl ? 2.85 : 2.35) : (isHeavyAl ? 1.65 : 1.25);
        var wZ = padZ + 0.24;

        // Soft contact shadow
        drawPoly(ctx, projectOrientedEllipse3D(bx + 0.25, by + 0.3, padZ + 0.14, wLenR + 0.25, wWidR + 0.2, wAng, 16, w, h), 'rgba(2, 6, 23, 0.24)', null, 0);

        if (isDogEars) {
          // Extruded lateral "dog-ear" side lobes in true 3D perspective
          var nX = -Math.sin(wAng) * wWidR * 0.92;
          var nY = Math.cos(wAng) * wWidR * 0.92;
          fillMetallicPoly(ctx, projectOrientedEllipse3D(bx + nX, by + nY, wZ, 1.5, 0.82, wAng, 12, w, h), '#cbd5e1', '#f1f5f9', '#7f1d1d', 0.75);
          fillMetallicPoly(ctx, projectOrientedEllipse3D(bx - nX, by - nY, wZ, 1.5, 0.82, wAng, 12, w, h), '#cbd5e1', '#f1f5f9', '#7f1d1d', 0.75);
        }

        // Main metallic Al wedge footprint
        fillMetallicPoly(ctx, projectOrientedEllipse3D(bx, by, wZ, wLenR, wWidR, wAng, 18, w, h), '#cbd5e1', '#ffffff', isDogEars ? '#991b1b' : '#334155', isDogEars ? 0.95 : 0.8);

        // Distinct V-groove ultrasonic tool impression or crushed dog-ear flat groove
        var nxW = -Math.sin(wAng);
        var nyW = Math.cos(wAng);
        drawLine3D(ctx, bx - nxW * wWidR * 0.72, by - nyW * wWidR * 0.72, wZ + 0.08, bx + nxW * wWidR * 0.72, by + nyW * wWidR * 0.72, wZ + 0.08, 'rgba(15, 23, 42, 0.52)', isDogEars ? 1.1 : 0.75, w, h);
        if (!isDogEars) {
          // Undisturbed top wire crown specular ridge
          drawLine3D(ctx, bx - Math.cos(wAng) * 1.4, by - Math.sin(wAng) * 1.4, wZ + 0.12, bx + Math.cos(wAng) * 1.6, by + Math.sin(wAng) * 1.6, wZ + 0.12, 'rgba(255, 255, 255, 0.82)', 0.9, w, h);
        }
        return { x: bx, y: by, z: padZ + 0.35 };
      }

      // High-Res 3D Thermosonic Au Ball Bond with IMC halo, dome, chamfer ring & neck collar
      var isSquash = defectType === 'ball_oversquash';
      var isUndersize = defectType === 'undersized_ball';
      var isGolfClub = defectType === 'golf_club_exit';
      var ballR = isSquash ? st.oversquashR : (isUndersize ? 1.48 : (2.15 * (bv.ballScale || 1.0)));
      var ballH = isSquash ? 0.85 : (isUndersize ? 2.4 : 1.95);
      var rx = ballR * (bv.ballEcc || 1.0);
      var ry = ballR / (bv.ballEcc || 1.0);

      // Subtle Au-Al intermetallic (IMC) perimeter halo + soft contact shadow
      drawPoly(ctx, projectEllipse3D(bx + 0.2, by + 0.25, padZ + 0.12, rx * 1.16, ry * 1.16, 16, w, h), 'rgba(120, 53, 15, 0.26)', null, 0);

      if (defectType === 'illegal_rebond') {
        // Torn Al pad crater / crescent imprint beside slightly shifted secondary rebond ball
        drawPoly(ctx, projectEllipse3D(padX - 1.3, padY + 1.1, padZ + 0.16, 2.0, 1.7, 12, w, h), 'rgba(71, 85, 105, 0.72)', '#1e293b', 0.7);
        bx = padX + 1.15;
        by = padY - 0.95;
      }

      drawDome3D(ctx, bx, by, padZ + 0.18, rx, ry, ballH, '#ca8a04', '#fef08a', 'rgba(120, 53, 15, 0.85)', w, h);
      // Capillary chamfer imprint ring + inner chamfer highlight
      drawPoly(ctx, projectEllipse3D(bx, by, padZ + 0.18 + ballH * 0.62, rx * 0.68, ry * 0.68, 16, w, h), null, 'rgba(133, 77, 14, 0.68)', 0.75);
      drawPoly(ctx, projectEllipse3D(bx - lv.x * 0.15, by - lv.y * 0.15, padZ + 0.18 + ballH * 0.66, rx * 0.60, ry * 0.60, 16, w, h), null, 'rgba(254, 249, 195, 0.55)', 0.5);

      var neckX = isGolfClub ? (bx + rx * 0.92) : bx;
      var neckY = isGolfClub ? (by + ry * 0.35) : by;
      if (isGolfClub) {
        // Dark ceramic capillary tip impact nick on adjacent pad/passivation
        drawPoly(ctx, projectEllipse3D(neckX + 0.8, neckY + 0.5, padZ + 0.16, 1.1, 0.85, 10, w, h), 'rgba(15, 23, 42, 0.75)', '#090e1a', 0.6);
      }
      drawDome3D(ctx, neckX, neckY, padZ + 0.18 + ballH * 0.75, rx * 0.34, ry * 0.34, 0.7, '#eab308', '#fef9c3', '#854d0e', w, h);

      return { x: neckX, y: neckY, z: padZ + 0.35 + ballH * 0.4 };
    }

    function buildRoundedFilletContour(xMin, yMin, xMax, yMax, cornerR, seed, rippleAmp) {
      var pts = [];
      var r = Math.max(1.5, Math.min(cornerR, (xMax - xMin) * 0.45, (yMax - yMin) * 0.45));
      var corners = [
        { cx: xMax - r, cy: yMax - r, a0: 0 },
        { cx: xMin + r, cy: yMax - r, a0: Math.PI * 0.5 },
        { cx: xMin + r, cy: yMin + r, a0: Math.PI },
        { cx: xMax - r, cy: yMin + r, a0: Math.PI * 1.5 }
      ];
      var stepsPerCorner = 10;
      var amp = rippleAmp || 0.38;
      for (var ci = 0; ci < 4; ci += 1) {
        var c = corners[ci];
        for (var si = 0; si < stepsPerCorner; si += 1) {
          var ang = c.a0 + (si / stepsPerCorner) * (Math.PI * 0.5);
          var wave = amp * (Math.sin(ang * 5 + (seed || 0)) * 0.65 + Math.cos(ang * 9 - (seed || 0) * 1.4) * 0.35);
          pts.push([c.cx + Math.cos(ang) * (r + wave), c.cy + Math.sin(ang) * (r + wave)]);
        }
      }
      return pts;
    }

    function buildOrganicWettingPts(ox, oy, oz, rx, ry, seed, segs, w, h) {
      var pts = [];
      for (var i = 0; i < segs; i += 1) {
        var a = (i / segs) * Math.PI * 2;
        var mod = 1 + 0.16 * Math.sin(a * 3 + seed) + 0.10 * Math.cos(a * 5 - seed * 1.3) + 0.05 * Math.sin(a * 7 + seed * 0.7);
        pts.push(project(ox + Math.cos(a) * rx * mod, oy + Math.sin(a) * ry * mod, oz, w, h));
      }
      return pts;
    }

    function drawEpoxySubstrateBleed3D(ctx, dx, dy, hw, hh, zBot, w, h, st) {
      var lv = getLightVec();
      var blSc = (st && st.bleedScale) || 0.72;
      var cx = dx + hw + 2.8 * blSc;
      var cy = dy + hh + 2.8 * blSc;
      var zFloor = zBot - 1.12;
      var pts = buildOrganicWettingPts(cx, cy, zFloor, 13.8 * blSc, 11.8 * blSc, 2.4, 28, w, h);
      var cProj = project(cx, cy, zFloor, w, h);
      var rad = Math.max(12, cProj.scale * 14.5 * blSc);

      var grad = ctx.createRadialGradient(cProj.x, cProj.y, rad * 0.08, cProj.x, cProj.y, rad);
      grad.addColorStop(0.0, 'rgba(130, 88, 34, 0.20)');
      grad.addColorStop(0.48, 'rgba(155, 108, 44, 0.12)');
      grad.addColorStop(0.80, 'rgba(170, 128, 68, 0.05)');
      grad.addColorStop(1.0, 'rgba(170, 128, 68, 0.0)');
      drawPoly(ctx, pts, grad, 'rgba(120, 82, 34, 0.14)', 0.55);

      // Subtle oblique wet-resin specular gloss band responding to light vector
      var hiPts = buildOrganicWettingPts(cx - lv.x * 2.2, cy - lv.y * 2.2, zFloor + 0.02, 7.2 * blSc, 5.4 * blSc, 4.1, 18, w, h);
      drawPoly(ctx, hiPts, 'rgba(255, 250, 235, 0.08)', null, 0);
    }

    function drawEpoxyDieCreep3D(ctx, dx, dy, hw, hh, zTop, w, h, st, tex, isEutectic) {
      var lv = getLightVec();
      var blSc = (st && st.bleedScale) || 0.72;
      var cx = dx + hw;
      var cy = dy + hh;

      // 1. Feathered translucent capillary resin halo wicking ~2.2 units ahead of paste onto silicon corner
      var haloPts = buildOrganicWettingPts(cx - 2.4, cy - 2.4, zTop + 0.12, 8.6 * blSc, 7.2 * blSc, 6.1, 24, w, h);
      var hProj = project(cx - 2.4, cy - 2.4, zTop + 0.12, w, h);
      var hRad = Math.max(8, hProj.scale * 9.0 * blSc);
      var hGrad = ctx.createRadialGradient(hProj.x, hProj.y, hRad * 0.1, hProj.x, hProj.y, hRad);
      hGrad.addColorStop(0.0, 'rgba(145, 98, 38, 0.22)');
      hGrad.addColorStop(0.65, 'rgba(165, 118, 52, 0.10)');
      hGrad.addColorStop(1.0, 'rgba(165, 118, 52, 0.0)');
      drawPoly(ctx, haloPts, hGrad, 'rgba(254, 243, 199, 0.14)', 0.5);

      // 2. Soft contact shadow beneath silver-epoxy paste tongue
      var shPts = buildOrganicWettingPts(cx - 0.9 + 0.45, cy - 0.9 + 0.5, zTop + 0.15, 5.0 * blSc, 4.1 * blSc, 2.5, 20, w, h);
      drawPoly(ctx, shPts, 'rgba(2, 6, 23, 0.22)', null, 0);

      // 3. Seamless paste creep tongue using the EXACT same micro-granular epoxy texture as the die fillet
      var pastePts = buildOrganicWettingPts(cx - 1.0, cy - 1.0, zTop + 0.20, 4.8 * blSc, 3.9 * blSc, 2.5, 22, w, h);
      var pasteFill = isEutectic ? (tex.eutectic || '#ca8a04') : (tex.epoxy || '#98a2b0');
      drawPoly(ctx, pastePts, pasteFill, 'rgba(71, 85, 105, 0.48)', 0.65);

      // 4. Curved metallic-gloss highlight aligned with light direction
      var glossPts = buildOrganicWettingPts(cx - 1.2 - lv.x * 0.8, cy - 1.2 - lv.y * 0.8, zTop + 0.24, 2.6 * blSc, 1.9 * blSc, 3.1, 14, w, h);
      drawPoly(ctx, glossPts, 'rgba(255, 255, 255, 0.18)', null, 0);
    }

    function renderParabolicFilletPass(ctx, quads, texPat, texAlpha) {
      if (!quads || !quads.length) return;
      quads.sort(function (a, b) { return a.depth - b.depth; });
      ctx.save();
      ctx.lineWidth = 0.65;
      ctx.lineJoin = 'round';
      for (var i = 0; i < quads.length; i += 1) {
        var q = quads[i];
        var pts = q.pts;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.lineTo(pts[2].x, pts[2].y);
        ctx.lineTo(pts[3].x, pts[3].y);
        ctx.closePath();
        ctx.fillStyle = q.col;
        ctx.strokeStyle = q.col;
        ctx.fill();
        ctx.stroke();
      }
      if (texPat) {
        ctx.beginPath();
        for (var j = 0; j < quads.length; j += 1) {
          var tp = quads[j].pts;
          ctx.moveTo(tp[0].x, tp[0].y);
          ctx.lineTo(tp[1].x, tp[1].y);
          ctx.lineTo(tp[2].x, tp[2].y);
          ctx.lineTo(tp[3].x, tp[3].y);
          ctx.closePath();
        }
        ctx.globalAlpha = texAlpha || 0.22;
        ctx.fillStyle = texPat;
        ctx.fill();
      }
      ctx.restore();
    }

    function buildDieAttachFillet3D(dx, dy, hw, hh, zBot, zTop, w, h, hasLowFillet, vp, st, dieRotRad) {
      var isEutectic = vp.filletAttachType === 'eutectic';
      var fW = vp.filletWidth || 5.2;
      var hBase = clamp((zTop - zBot) * 0.50, 2.8, 4.4);
      var zToe = zBot - 1.15;
      var rC = Math.min(0.75, hw * 0.15, hh * 0.15);
      var xL = dx - hw + rC;
      var xR = dx + hw - rC;
      var yT = dy - hh + rC;
      var yB = dy + hh - rC;
      var rotA = dieRotRad || 0;
      var cosR = rotA ? Math.cos(rotA) : 1;
      var sinR = rotA ? Math.sin(rotA) : 0;

      var wEdge = [1, 1, 1, 1];
      var hEdge = [1, 1, 1, 1];
      if (vp.benignThinEdge >= 0 && vp.benignThinEdge <= 3) {
        wEdge[vp.benignThinEdge] = 0.52;
        hEdge[vp.benignThinEdge] = 0.72;
      }

      var samples = [];
      var nEdge = 10;
      var nCorner = 4;
      var i, t, ang, bx, by, ox, oy;

      // Top edge (-Y): left-to-right
      for (i = 0; i < nEdge; i += 1) {
        t = i / nEdge;
        samples.push({ bx: xL + (xR - xL) * t, by: dy - hh, ox: 0, oy: -1 });
      }
      // Top-Right corner
      for (i = 0; i < nCorner; i += 1) {
        ang = -Math.PI * 0.5 + (i / nCorner) * (Math.PI * 0.5);
        ox = Math.cos(ang);
        oy = Math.sin(ang);
        samples.push({ bx: xR + ox * rC, by: yT + oy * rC, ox: ox, oy: oy });
      }
      // Right edge (+X): top-to-bottom
      for (i = 0; i < nEdge; i += 1) {
        t = i / nEdge;
        samples.push({ bx: dx + hw, by: yT + (yB - yT) * t, ox: 1, oy: 0 });
      }
      // Bottom-Right corner
      for (i = 0; i < nCorner; i += 1) {
        ang = (i / nCorner) * (Math.PI * 0.5);
        ox = Math.cos(ang);
        oy = Math.sin(ang);
        samples.push({ bx: xR + ox * rC, by: yB + oy * rC, ox: ox, oy: oy });
      }
      // Bottom edge (+Y): right-to-left
      for (i = 0; i < nEdge; i += 1) {
        t = i / nEdge;
        samples.push({ bx: xR - (xR - xL) * t, by: dy + hh, ox: 0, oy: 1 });
      }
      // Bottom-Left corner
      for (i = 0; i < nCorner; i += 1) {
        ang = Math.PI * 0.5 + (i / nCorner) * (Math.PI * 0.5);
        ox = Math.cos(ang);
        oy = Math.sin(ang);
        samples.push({ bx: xL + ox * rC, by: yB + oy * rC, ox: ox, oy: oy });
      }
      // Left edge (-X): bottom-to-top
      for (i = 0; i < nEdge; i += 1) {
        t = i / nEdge;
        samples.push({ bx: dx - hw, by: yB - (yB - yT) * t, ox: -1, oy: 0 });
      }
      // Top-Left corner
      for (i = 0; i < nCorner; i += 1) {
        ang = Math.PI + (i / nCorner) * (Math.PI * 0.5);
        ox = Math.cos(ang);
        oy = Math.sin(ang);
        samples.push({ bx: xL + ox * rC, by: yT + oy * rC, ox: ox, oy: oy });
      }

      var nS = samples.length;
      var nR = 6;
      var rings = [];
      var aoPts = [];

      for (var k = 0; k < nS; k += 1) {
        var s = samples[k];
        var pAng = Math.atan2(s.by - dy, s.bx - dx);
        var wave = 1 + 0.085 * Math.sin(pAng * 5 + dx * 0.7) + 0.05 * Math.cos(pAng * 9 - dy * 1.1);
        var ox2 = s.ox * s.ox;
        var oy2 = s.oy * s.oy;
        var wFactor = (s.ox > 0 ? ox2 * wEdge[1] : ox2 * wEdge[3]) + (s.oy > 0 ? oy2 * wEdge[2] : oy2 * wEdge[0]);
        var hFactor = (s.ox > 0 ? ox2 * hEdge[1] : ox2 * hEdge[3]) + (s.oy > 0 ? oy2 * hEdge[2] : oy2 * hEdge[0]);
        var localW = fW * wave * wFactor;
        var localH = hBase * (0.94 + 0.06 * wave) * hFactor;

        if (hasLowFillet) {
          var starveAmt = clamp((Math.max(0, s.ox) * 0.85 + Math.max(0, s.oy) * 0.85) * (0.75 + 0.25 * ((st && st.crackScale) || 1)), 0, 1);
          localW = localW * (1 - starveAmt * 0.92) + 0.25 * (starveAmt * 0.92);
          localH = localH * (1 - starveAmt * 0.92) + 0.20 * (starveAmt * 0.92);
        }

        s.localW = localW;
        s.localH = localH;
        var bwx = rotA ? (dx + (s.bx - dx) * cosR - (s.by - dy) * sinR) : s.bx;
        var bwy = rotA ? (dy + (s.bx - dx) * sinR + (s.by - dy) * cosR) : s.by;
        var rox = rotA ? (s.ox * cosR - s.oy * sinR) : s.ox;
        var roy = rotA ? (s.ox * sinR + s.oy * cosR) : s.oy;
        s.ox = rox;
        s.oy = roy;
        aoPts.push(project(bwx + rox * (localW + 1.1), bwy + roy * (localW + 1.1), zBot - 1.22, w, h));

        var colRings = [];
        for (var r = 0; r <= nR; r += 1) {
          var u = r / nR;
          var dist = localW * (1 - u);
          var wx = bwx + rox * dist;
          var wy = bwy + roy * dist;
          var wz = zToe + localH * Math.pow(u, 2.25);
          colRings.push(project(wx, wy, wz, w, h));
        }
        rings.push(colRings);
      }

      var V = getViewVec();
      var baseRgb = isEutectic ? [194, 148, 52] : [154, 165, 180];
      var specStrength = isEutectic ? 0.56 : 0.42;
      var shininess = isEutectic ? 12 : 9;
      var backQuads = [];
      var frontQuads = [];

      for (var k0 = 0; k0 < nS; k0 += 1) {
        var k1 = (k0 + 1) % nS;
        var s0 = samples[k0];
        var s1 = samples[k1];
        var oxMid = s0.ox + s1.ox;
        var oyMid = s0.oy + s1.oy;
        var oLen = Math.max(0.001, Math.hypot(oxMid, oyMid));
        oxMid /= oLen;
        oyMid /= oLen;
        var localWMid = (s0.localW + s1.localW) * 0.5;
        var localHMid = (s0.localH + s1.localH) * 0.5;
        var outDotView = oxMid * V.x + oyMid * V.y;
        var targetList = outDotView <= 0.02 ? backQuads : frontQuads;

        for (var r0 = 0; r0 < nR; r0 += 1) {
          var uMid = (r0 + 0.5) / nR;
          var slope = (localHMid * 2.25 * Math.pow(uMid, 1.25)) / Math.max(0.35, localWMid);
          var nx = oxMid * slope;
          var ny = oyMid * slope;
          var nz = 1.0;
          var nLen = Math.max(0.001, Math.hypot(nx, ny, nz));
          nx /= nLen;
          ny /= nLen;
          nz /= nLen;

          var p00 = rings[k0][r0];
          var p10 = rings[k1][r0];
          var p11 = rings[k1][r0 + 1];
          var p01 = rings[k0][r0 + 1];
          targetList.push({
            pts: [p00, p10, p11, p01],
            depth: (p00.depth + p10.depth + p11.depth + p01.depth) * 0.25,
            col: shadeParabolicQuad(nx, ny, nz, baseRgb, specStrength, shininess, isEutectic)
          });
        }
      }

      return { aoPts: aoPts, backQuads: backQuads, frontQuads: frontQuads, isEutectic: isEutectic };
    }

    function drawMetalScratch3D(ctx, dx, dy, hw, hh, zTop, trackPitch, trackHalfW, isMosfet, isGaas, st, rotPt, projDie, w, h) {
      var lv = getLightVec();
      var sc = clamp((st && st.scratchScale) || 0.72, 0.55, 1.1);
      var cx = dx + hw * 0.08;
      var cy = dy;
      var halfLen = Math.max(4.5, trackPitch * (1.85 + 0.95 * sc));
      var trenchHalfW = Math.max(0.65, trackHalfW * (0.92 + 0.38 * sc));
      var ang = 0.56; // ~32 deg diagonal gouge across parallel tracks
      var ca = Math.cos(ang), sa = Math.sin(ang);
      var nx = -sa, ny = ca;

      function gPt(u, v) {
        return [cx + ca * u + nx * v, cy + sa * u + ny * v];
      }

      // 1. Tapered 7-point curved gouge polygon exposing dark SiO2 dielectric beneath metal
      var rawPoly = [
        gPt(-halfLen, 0),
        gPt(-halfLen * 0.52, -trenchHalfW * 0.72),
        gPt(0, -trenchHalfW),
        gPt(halfLen * 0.58, -trenchHalfW * 0.85),
        gPt(halfLen, 0.15),
        gPt(halfLen * 0.52, trenchHalfW * 0.92),
        gPt(-0.1, trenchHalfW * 0.95),
        gPt(-halfLen * 0.55, trenchHalfW * 0.65)
      ];
      var trenchPts = rawPoly.map(function (pt) { return projDie(pt[0], pt[1], zTop + 0.16); });
      drawPoly(ctx, trenchPts, '#090e1a', 'rgba(15, 23, 42, 0.88)', 0.75);

      // 2. Thin-film oxide iridescence inside exposed SiO2 trench floor
      var iridPts = [
        gPt(-halfLen * 0.65, -trenchHalfW * 0.48),
        gPt(halfLen * 0.65, -trenchHalfW * 0.45),
        gPt(halfLen * 0.65, trenchHalfW * 0.45),
        gPt(-halfLen * 0.65, trenchHalfW * 0.48)
      ].map(function (pt) { return projDie(pt[0], pt[1], zTop + 0.17); });
      var iridG = ctx.createLinearGradient(iridPts[0].x, iridPts[0].y, iridPts[2].x, iridPts[2].y);
      iridG.addColorStop(0.0, 'rgba(56, 189, 248, 0.24)');
      iridG.addColorStop(0.5, 'rgba(192, 132, 252, 0.20)');
      iridG.addColorStop(1.0, 'rgba(56, 189, 248, 0.16)');
      drawPoly(ctx, iridPts, iridG, null, 0);

      // 3. Fine longitudinal drag striations along gouge bottom
      [-0.36, 0.05, 0.38].forEach(function (f, idx) {
        var a = rotPt.apply(null, gPt(-halfLen * 0.75, trenchHalfW * f));
        var b = rotPt.apply(null, gPt(halfLen * 0.75, trenchHalfW * f));
        drawLine3D(ctx, a[0], a[1], zTop + 0.18, b[0], b[1], zTop + 0.18, idx === 1 ? '#020617' : 'rgba(148, 163, 184, 0.36)', idx === 1 ? 0.65 : 0.48, w, h);
      });

      // 4. Displaced ductile Al / Au plowed burrs along gouge flanks + leeward shadow
      var burrCol = isGaas ? '#fef08a' : '#f8fafc';
      var burrBase = isGaas ? '#ca8a04' : '#cbd5e1';
      [-1, 1].forEach(function (side) {
        var b0 = rotPt.apply(null, gPt(-halfLen * 0.68, side * trenchHalfW * 0.96));
        var b1 = rotPt.apply(null, gPt(0, side * trenchHalfW * 1.12));
        var b2 = rotPt.apply(null, gPt(halfLen * 0.72, side * trenchHalfW * 0.98));
        var shOffX = -lv.x * 0.32;
        var shOffY = -lv.y * 0.32;
        drawLine3D(ctx, b0[0] + shOffX, b0[1] + shOffY, zTop + 0.18, b1[0] + shOffX, b1[1] + shOffY, zTop + 0.18, 'rgba(2, 6, 23, 0.45)', 0.9, w, h);
        drawLine3D(ctx, b1[0] + shOffX, b1[1] + shOffY, zTop + 0.18, b2[0] + shOffX, b2[1] + shOffY, zTop + 0.18, 'rgba(2, 6, 23, 0.45)', 0.9, w, h);
        drawLine3D(ctx, b0[0], b0[1], zTop + 0.21, b1[0], b1[1], zTop + 0.21, burrCol, 0.85, w, h);
        drawLine3D(ctx, b1[0], b1[1], zTop + 0.21, b2[0], b2[1], zTop + 0.21, burrCol, 0.85, w, h);
      });

      // 5. Raised curled metallic "snowplow" mound at gouge exit
      var ex = gPt(halfLen * 0.88, 0.1);
      var exR = rotPt(ex[0], ex[1]);
      drawPoly(ctx, projectOrientedEllipse3D(exR[0] - lv.x * 0.35, exR[1] - lv.y * 0.35, zTop + 0.17, trenchHalfW * 0.95, trenchHalfW * 1.25, ang, 10, w, h), 'rgba(2, 6, 23, 0.40)', null, 0);
      fillMetallicPoly(ctx, projectOrientedEllipse3D(exR[0], exR[1], zTop + 0.24, trenchHalfW * 0.88, trenchHalfW * 1.18, ang, 12, w, h), burrBase, burrCol, isGaas ? '#713f12' : '#475569', 0.65);

      if (cam.lightMode === 'darkfield') {
        var gp = projDie(cx, cy, zTop + 0.26);
        drawStarGlint(ctx, gp.x, gp.y, 7, 0.82);
      }
    }

    function drawMetalBridging3D(ctx, dx, dy, hw, hh, zTop, trackPitch, trackHalfW, isMosfet, isGaas, st, rotPt, projDie, w, h) {
      var lv = getLightVec();
      var sc = clamp((st && st.scratchScale) || 0.72, 0.55, 1.1);
      var cx = dx - hw * 0.16;
      var yTopTrack = dy - trackPitch;
      var yBotTrack = dy;
      var gapMidY = (yTopTrack + yBotTrack) * 0.5;
      var bw = Math.max(0.9, trackHalfW * (1.55 + 0.75 * sc));

      // 1. Contact shadow cast onto recessed SiO2 dielectric gap beneath smeared metal bridge
      var shadPoly = [
        [cx - bw * 1.15, yTopTrack + trackHalfW * 0.2],
        [cx + bw * 0.95, yTopTrack + trackHalfW * 0.25],
        [cx + bw * 0.72, gapMidY],
        [cx + bw * 1.08, yBotTrack - trackHalfW * 0.2],
        [cx - bw * 0.92, yBotTrack - trackHalfW * 0.15],
        [cx - bw * 0.68, gapMidY]
      ].map(function (pt) { return projDie(pt[0] - lv.x * 0.38, pt[1] - lv.y * 0.38, zTop + 0.13); });
      drawPoly(ctx, shadPoly, 'rgba(2, 6, 23, 0.38)', null, 0);

      // 2. Drag-smear source scar on Track A showing ductile metal smeared across the dielectric gap
      var scarP = rotPt(cx - bw * 0.15, yTopTrack);
      drawPoly(ctx, projectOrientedEllipse3D(scarP[0], scarP[1], zTop + 0.15, bw * 0.82, trackHalfW * 0.68, 0.25, 10, w, h), 'rgba(30, 41, 59, 0.45)', null, 0);

      // 3. Organic 12-vertex smeared / incomplete-etch metallic filament welding Track A to Track B
      var bridgeRaw = [
        [cx - bw * 1.20, yTopTrack - trackHalfW * 0.25],
        [cx + bw * 1.05, yTopTrack - trackHalfW * 0.18],
        [cx + bw * 0.72, yTopTrack + trackHalfW * 0.65],
        [cx + bw * 0.56, gapMidY - trackPitch * 0.12],
        [cx + bw * 0.78, gapMidY + trackPitch * 0.16],
        [cx + bw * 1.12, yBotTrack - trackHalfW * 0.50],
        [cx + bw * 1.25, yBotTrack + trackHalfW * 0.28],
        [cx - bw * 1.05, yBotTrack + trackHalfW * 0.22],
        [cx - bw * 0.76, yBotTrack - trackHalfW * 0.55],
        [cx - bw * 0.58, gapMidY + trackPitch * 0.10],
        [cx - bw * 0.82, gapMidY - trackPitch * 0.16],
        [cx - bw * 0.95, yTopTrack + trackHalfW * 0.62]
      ];
      var bridgePts = bridgeRaw.map(function (pt) { return projDie(pt[0], pt[1], zTop + 0.18); });
      var bCol = isGaas ? '#ca8a04' : '#cbd5e1';
      var bHi = isGaas ? '#fef9c3' : '#ffffff';
      var bEdge = isGaas ? '#713f12' : '#475569';
      fillMetallicPoly(ctx, bridgePts, bCol, bHi, bEdge, 0.72);

      // 4. Parallel smear striations & raised weld ridge along bridge axis
      [-0.38, 0.0, 0.36].forEach(function (f, idx) {
        var sa = rotPt(cx + bw * f - 0.15, yTopTrack + trackHalfW * 0.1);
        var sb = rotPt(cx + bw * f + 0.25, yBotTrack - trackHalfW * 0.1);
        drawLine3D(ctx, sa[0], sa[1], zTop + 0.21, sb[0], sb[1], zTop + 0.21, idx === 1 ? bHi : 'rgba(71, 85, 105, 0.55)', idx === 1 ? 0.85 : 0.52, w, h);
      });

      if (cam.lightMode === 'darkfield') {
        var gp = projDie(cx, gapMidY, zTop + 0.24);
        drawStarGlint(ctx, gp.x, gp.y, 7, 0.84);
      }
    }

    function drawDie(ctx, cx, cy, hw, hh, zBot, zTop, w, h, hasLowFillet, hasCrack, hasBleed, hasScratch, hasBridge, variant, extraDefects) {
      var isMosfet = variant === true || variant === 'mosfet';
      var isPierce = variant === 'pierce';
      var isGaas = variant === 'gaas';
      var ex = extraDefects || {};
      var tex = getMicroTextures(ctx);
      var vp = getUnitVisualProfile();
      var st = getUnitSubtlety();
      var dx = cx + (vp.dieOffsetX || 0) * 0.45;
      var dy = cy + (vp.dieOffsetY || 0) * 0.45;
      var dieRotRad = ex.dieRotRad || 0;
      var cosD = dieRotRad ? Math.cos(dieRotRad) : 1;
      var sinD = dieRotRad ? Math.sin(dieRotRad) : 0;
      function rotPt(wx, wy) {
        if (!dieRotRad) return [wx, wy];
        var rx = wx - dx;
        var ry = wy - dy;
        return [dx + rx * cosD - ry * sinD, dy + rx * sinD + ry * cosD];
      }
      function projDie(wx, wy, wz) {
        var rp = rotPt(wx, wy);
        return project(rp[0], rp[1], wz, w, h);
      }

      // Substrate capillary resin bleed (drawn beneath the fillet toe when epoxy_bleedout is active)
      if (hasBleed) {
        drawEpoxySubstrateBleed3D(ctx, dx, dy, hw, hh, zBot, w, h, st);
      }

      // 3D concave parabolic die-attach meniscus (back half drawn before die, front half after die)
      var filletMesh = buildDieAttachFillet3D(dx, dy, hw, hh, zBot, zTop, w, h, hasLowFillet, vp, st, dieRotRad);
      var filletTex = filletMesh.isEutectic ? tex.eutectic : tex.epoxy;
      drawPoly(ctx, filletMesh.aoPts, 'rgba(2, 6, 23, 0.24)', null, 0);
      if (ex.hasBenignEutectic) {
        var euCol = [
          projDie(dx - hw - 5.2, dy - hh - 5.2, zBot - 1.12),
          projDie(dx + hw + 5.2, dy - hh - 5.2, zBot - 1.12),
          projDie(dx + hw + 5.2, dy + hh + 5.2, zBot - 1.12),
          projDie(dx - hw - 5.2, dy + hh + 5.2, zBot - 1.12)
        ];
        drawPoly(ctx, euCol, 'rgba(202, 138, 4, 0.28)', 'rgba(234, 179, 8, 0.42)', 0.75);
      }
      renderParabolicFilletPass(ctx, filletMesh.backQuads, filletTex, 0.22);

      // Silicon Die Body (carved jagged 3D silicon cleavage notch scaled by subtlety)
      var cDepth = (6 + 7 * st.crackScale);
      var rawDiePoly = hasCrack ? [
        [dx - hw, dy - hh],
        [dx + hw, dy - hh],
        [dx + hw, dy - hh * 0.65],
        [dx + hw - cDepth * 0.85, dy - hh * 0.42],
        [dx + hw - cDepth * 0.45, dy - hh * 0.22],
        [dx + hw - cDepth, dy - hh * 0.05],
        [dx + hw, dy + hh * 0.16],
        [dx + hw, dy + hh],
        [dx - hw, dy + hh]
      ] : [
        [dx - hw, dy - hh],
        [dx + hw, dy - hh],
        [dx + hw, dy + hh],
        [dx - hw, dy + hh]
      ];
      var diePoly = dieRotRad ? rawDiePoly.map(function (pt) { return rotPt(pt[0], pt[1]); }) : rawDiePoly;
      var pal = vp.diePalette || { top: '#1e3a5f', dark: '#172554', bus: 'rgba(226, 232, 240, 0.62)', cell: 'rgba(56, 189, 248, 0.15)', sheenA: 'rgba(167, 243, 208, 0.14)', sheenB: 'rgba(192, 132, 252, 0.12)' };
      var dieTopCol = cam.lightMode === 'darkfield'
        ? pal.dark
        : (isMosfet ? '#1e293b' : (isGaas ? '#78350f' : pal.top));
      drawPolygonSlab3D(ctx, diePoly, zBot, zTop, {
        top: dieTopCol,
        side: '#334155',
        stroke: '#64748b',
        topStroke: '#94a3b8',
        sideColorFn: hasCrack ? function (idx, j, shade) {
          if (idx >= 2 && idx <= 5) return shadeColor('#1e293b', shade * 0.9);
          return null;
        } : null
      }, w, h);

      // Front-facing parabolic die-attach meniscus climbing the vertical silicon walls
      renderParabolicFilletPass(ctx, filletMesh.frontQuads, filletTex, 0.22);

      // Scribe guard-ring around active area
      var gr = [
        projDie(dx - hw * 0.88, dy - hh * 0.88, zTop + 0.08),
        projDie(dx + hw * 0.88, dy - hh * 0.88, zTop + 0.08),
        projDie(dx + hw * 0.88, dy + hh * 0.88, zTop + 0.08),
        projDie(dx - hw * 0.88, dy + hh * 0.88, zTop + 0.08)
      ];
      drawPoly(ctx, gr, 'rgba(30, 64, 175, 0.18)', 'rgba(148, 163, 184, 0.55)', 0.9);

      var trackPitch = isMosfet ? (hh * 0.28) : Math.min(4.2, hh * 0.17, hw * 0.17);
      var trackHalfW = isMosfet ? 1.6 : Math.max(0.55, trackPitch * 0.28);
      var mBase = isGaas ? '#a16207' : '#94a3b8';
      var mHi = isGaas ? '#fef08a' : '#f1f5f9';
      var mEdge = isGaas ? '#713f12' : '#475569';

      if (isMosfet) {
        var srcPts = [
          projDie(dx - hw * 0.78, dy - hh * 0.72, zTop + 0.1),
          projDie(dx + hw * 0.78, dy - hh * 0.72, zTop + 0.1),
          projDie(dx + hw * 0.78, dy + hh * 0.72, zTop + 0.1),
          projDie(dx - hw * 0.78, dy + hh * 0.72, zTop + 0.1)
        ];
        drawPoly(ctx, srcPts, 'rgba(30, 58, 138, 0.24)', 'rgba(148, 163, 184, 0.55)', 0.9);
        for (var gi = -2; gi <= 2; gi += 1) {
          var gy = dy + gi * trackPitch;
          var rPts = [
            projDie(dx - hw * 0.72, gy - trackHalfW, zTop + 0.13),
            projDie(dx + hw * 0.72, gy - trackHalfW, zTop + 0.13),
            projDie(dx + hw * 0.72, gy + trackHalfW, zTop + 0.13),
            projDie(dx - hw * 0.72, gy + trackHalfW, zTop + 0.13)
          ];
          fillMetallicPoly(ctx, rPts, mBase, mHi, mEdge, 0.55);
          if (gi < 2) {
            var polyY = gy + trackPitch * 0.5;
            var pA = rotPt(dx - hw * 0.70, polyY);
            var pB = rotPt(dx + hw * 0.70, polyY);
            drawLine3D(ctx, pA[0], pA[1], zTop + 0.12, pB[0], pB[1], zTop + 0.12, 'rgba(56, 189, 248, 0.42)', 0.9, w, h);
          }
        }
        var gatePts = [
          projDie(dx - 1.3, dy - hh * 0.74, zTop + 0.15),
          projDie(dx + 1.3, dy - hh * 0.74, zTop + 0.15),
          projDie(dx + 1.3, dy + hh * 0.74, zTop + 0.15),
          projDie(dx - 1.3, dy + hh * 0.74, zTop + 0.15)
        ];
        fillMetallicPoly(ctx, gatePts, '#0284c7', '#7dd3fc', '#0c4a6e', 0.6);
      } else {
        // 4 distinct IC circuit layouts based on vp.dieLayout
        var lay = vp.dieLayout || 'sram_quad';
        var qBoxes = lay === 'mixed_signal'
          ? [[dx - hw * 0.70, dy - hh * 0.68, dx + hw * 0.12, dy - hh * 0.08], [dx + hw * 0.20, dy - hh * 0.68, dx + hw * 0.70, dy + hh * 0.68], [dx - hw * 0.70, dy + hh * 0.08, dx + hw * 0.12, dy + hh * 0.68]]
          : lay === 'gate_array'
            ? [[dx - hw * 0.72, dy - hh * 0.68, dx - hw * 0.26, dy + hh * 0.68], [dx - hw * 0.18, dy - hh * 0.68, dx + hw * 0.18, dy + hh * 0.68], [dx + hw * 0.26, dy - hh * 0.68, dx + hw * 0.72, dy + hh * 0.68]]
            : lay === 'power_pmic'
              ? [[dx - hw * 0.68, dy - hh * 0.65, dx + hw * 0.68, dy - hh * 0.12], [dx - hw * 0.68, dy + hh * 0.08, dx - hw * 0.06, dy + hh * 0.65], [dx + hw * 0.06, dy + hh * 0.08, dx + hw * 0.68, dy + hh * 0.65]]
              : [[dx - hw * 0.65, dy - hh * 0.65, dx - hw * 0.1, dy - hh * 0.1], [dx + hw * 0.1, dy - hh * 0.65, dx + hw * 0.65, dy - hh * 0.1], [dx - hw * 0.65, dy + hh * 0.1, dx - hw * 0.1, dy + hh * 0.65], [dx + hw * 0.1, dy + hh * 0.1, dx + hw * 0.65, dy + hh * 0.65]];
        qBoxes.forEach(function (qb) {
          var qPts = [
            projDie(qb[0], qb[1], zTop + 0.1),
            projDie(qb[2], qb[1], zTop + 0.1),
            projDie(qb[2], qb[3], zTop + 0.1),
            projDie(qb[0], qb[3], zTop + 0.1)
          ];
          drawPoly(ctx, qPts, pal.cell, 'rgba(148, 163, 184, 0.42)', 0.7);
          for (var s = 0.25; s <= 0.75; s += 0.25) {
            var yLine = qb[1] + (qb[3] - qb[1]) * s;
            var lA = rotPt(qb[0] + 1, yLine);
            var lB = rotPt(qb[2] - 1, yLine);
            drawLine3D(ctx, lA[0], lA[1], zTop + 0.11, lB[0], lB[1], zTop + 0.11, 'rgba(148, 163, 184, 0.28)', 0.75, w, h);
          }
        });
        // 3-track parallel beveled metallic bus array along horizontal & vertical routing corridors
        for (var ti = -1; ti <= 1; ti += 1) {
          var ty = dy + ti * trackPitch;
          var hPts = [
            projDie(dx - hw * 0.72, ty - trackHalfW, zTop + 0.12),
            projDie(dx + hw * 0.72, ty - trackHalfW, zTop + 0.12),
            projDie(dx + hw * 0.72, ty + trackHalfW, zTop + 0.12),
            projDie(dx - hw * 0.72, ty + trackHalfW, zTop + 0.12)
          ];
          fillMetallicPoly(ctx, hPts, mBase, mHi, mEdge, 0.5);

          var tx = dx + ti * trackPitch;
          var vPts = [
            projDie(tx - trackHalfW, dy - hh * 0.72, zTop + 0.125),
            projDie(tx + trackHalfW, dy - hh * 0.72, zTop + 0.125),
            projDie(tx + trackHalfW, dy + hh * 0.72, zTop + 0.125),
            projDie(tx - trackHalfW, dy + hh * 0.72, zTop + 0.125)
          ];
          fillMetallicPoly(ctx, vPts, mBase, mHi, mEdge, 0.5);
        }
        if (isPierce) {
          var indCx = dx, indCy = dy - hh * 0.34;
          for (var ring = 1; ring <= 4; ring += 1) {
            var rInd = ring * 2.4;
            drawPoly(ctx, projectEllipse3D(indCx, indCy, zTop + 0.15, rInd, rInd * 0.85, 14, w, h), null, 'rgba(250, 204, 21, 0.85)', 1.0);
          }
        }
        // Subtle etched wafer rev code in corner
        var codeP = projDie(dx - hw * 0.65, dy - hh * 0.76, zTop + 0.14);
        if (codeP.scale > 1.2) {
          ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
          ctx.font = 'bold ' + Math.max(7, Math.round(codeP.scale * 3.1)) + 'px ui-monospace, monospace';
          ctx.fillText(vp.dieCode || 'REV 4B', codeP.x, codeP.y);
        }
      }

      // Iridescent thin-film SiO2/Si3N4 specular sheen shifting with lightAngleDeg
      var lv = getLightVec();
      var shPts = [
        projDie(dx - hw * 0.85, dy - hh * 0.85, zTop + 0.09),
        projDie(dx + hw * 0.85, dy - hh * 0.85, zTop + 0.09),
        projDie(dx + hw * 0.85, dy + hh * 0.85, zTop + 0.09),
        projDie(dx - hw * 0.85, dy + hh * 0.85, zTop + 0.09)
      ];
      var sx0 = (shPts[0].x + shPts[2].x) * 0.5 - lv.x * 38;
      var sy0 = (shPts[0].y + shPts[2].y) * 0.5 - lv.y * 38;
      var sx1 = (shPts[0].x + shPts[2].x) * 0.5 + lv.x * 38;
      var sy1 = (shPts[0].y + shPts[2].y) * 0.5 + lv.y * 38;
      var sheenG = ctx.createLinearGradient(sx0, sy0, sx1, sy1);
      sheenG.addColorStop(0, 'rgba(56, 189, 248, 0.0)');
      sheenG.addColorStop(0.45, pal.sheenA);
      sheenG.addColorStop(0.55, pal.sheenB);
      sheenG.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
      drawPoly(ctx, shPts, sheenG, null, 0);

      if (hasScratch) {
        drawMetalScratch3D(ctx, dx, dy, hw, hh, zTop, trackPitch, trackHalfW, isMosfet, isGaas, st, rotPt, projDie, w, h);
      }

      if (hasBridge) {
        drawMetalBridging3D(ctx, dx, dy, hw, hh, zTop, trackPitch, trackHalfW, isMosfet, isGaas, st, rotPt, projDie, w, h);
      }

      if (hasCrack) {
        var c1 = rotPt(dx + hw - cDepth * 0.85, dy - hh * 0.22);
        var c2 = rotPt(dx + hw - cDepth * 1.5, dy - hh * 0.12);
        var c3 = rotPt(dx + hw - cDepth * 1.9, dy + hh * 0.04);
        drawLine3D(ctx, c1[0], c1[1], zTop + 0.24, c2[0], c2[1], zTop + 0.24, '#020617', 0.95, w, h);
        drawLine3D(ctx, c2[0], c2[1], zTop + 0.24, c3[0], c3[1], zTop + 0.24, '#334155', 0.6, w, h);
      }

      if (ex.hasPassivationPeel) {
        // Crazed Si3N4 glassivation fracture web + lifted iridescent peeling flake
        var pCx = dx - hw * 0.28, pCy = dy + hh * 0.28;
        var pf = [
          projDie(pCx - 7.5, pCy - 4.2, zTop + 0.22),
          projDie(pCx + 4.5, pCy - 6.0, zTop + 0.35),
          projDie(pCx + 8.0, pCy + 2.5, zTop + 0.55),
          projDie(pCx - 2.5, pCy + 6.0, zTop + 0.28)
        ];
        drawPoly(ctx, [
          projDie(pCx - 6.8, pCy - 3.5, zTop + 0.16),
          projDie(pCx + 4.8, pCy - 5.2, zTop + 0.16),
          projDie(pCx + 8.3, pCy + 3.2, zTop + 0.16),
          projDie(pCx - 2.0, pCy + 6.4, zTop + 0.16)
        ], 'rgba(2, 6, 23, 0.34)', null, 0);
        drawPoly(ctx, pf, 'rgba(56, 189, 248, 0.28)', 'rgba(224, 242, 254, 0.78)', 0.85);
        var cr1A = rotPt(pCx - 11, pCy - 2), cr1B = rotPt(pCx - 3, pCy + 1), cr1C = rotPt(pCx + 5, pCy + 8);
        drawLine3D(ctx, cr1A[0], cr1A[1], zTop + 0.24, cr1B[0], cr1B[1], zTop + 0.24, '#0f172a', 0.85, w, h);
        drawLine3D(ctx, cr1B[0], cr1B[1], zTop + 0.24, cr1C[0], cr1C[1], zTop + 0.24, '#e2e8f0', 0.65, w, h);
      }

      if (ex.hasOxidePinhole) {
        // Active-area ESD melt crater / oxide pinhole with thermal discoloration halo
        var oxP = rotPt(dx + hw * 0.32, dy - hh * 0.25);
        drawPoly(ctx, projectEllipse3D(oxP[0], oxP[1], zTop + 0.16, 4.4, 3.8, 14, w, h), 'rgba(180, 83, 9, 0.36)', 'rgba(192, 132, 252, 0.42)', 0.65);
        drawPoly(ctx, projectEllipse3D(oxP[0], oxP[1], zTop + 0.19, 2.3, 2.0, 12, w, h), '#020617', '#cbd5e1', 0.8);
      }

      if (hasBleed) {
        drawEpoxyDieCreep3D(ctx, dx, dy, hw, hh, zTop, w, h, st, tex, vp.filletAttachType === 'eutectic');
      }
    }

    function getCavityWallElements(hw, hh, depth, w, h) {
      var centerDepth = project(0, 0, depth * 0.5, w, h).depth;
      var walls = [
        {
          id: 'N',
          box: [-hw - 16, -hh - 16, 2, hw + 16, -hh, depth],
          ring: [-hw - 14, -hh - 14, hw + 14, -hh - 2],
          depth: project(0, -hh - 8, depth * 0.5, w, h).depth
        },
        {
          id: 'S',
          box: [-hw - 16, hh, 2, hw + 16, hh + 16, depth],
          ring: [-hw - 14, hh + 2, hw + 14, hh + 14],
          depth: project(0, hh + 8, depth * 0.5, w, h).depth
        },
        {
          id: 'W',
          box: [-hw - 16, -hh, 2, -hw, hh, depth],
          ring: [-hw - 14, -hh - 2, -hw - 2, hh + 2],
          depth: project(-hw - 8, 0, depth * 0.5, w, h).depth
        },
        {
          id: 'E',
          box: [hw, -hh, 2, hw + 16, hh, depth],
          ring: [hw + 2, -hh - 2, hw + 14, hh + 2],
          depth: project(hw + 8, 0, depth * 0.5, w, h).depth
        }
      ];
      var leads = [];
      var leadStep = 26;
      for (var lx = -hw + 14; lx <= hw - 14; lx += leadStep) {
        leads.push({
          box: [lx - 4, -hh - 26, 4, lx + 4, -hh - 16, 7],
          depth: project(lx, -hh - 21, 5.5, w, h).depth
        });
        leads.push({
          box: [lx - 4, hh + 16, 4, lx + 4, hh + 26, 7],
          depth: project(lx, hh + 21, 5.5, w, h).depth
        });
      }
      return { centerDepth: centerDepth, walls: walls, leads: leads };
    }

    function drawCavityWallAndRing(ctx, wall, depth, gWarm, w, h, hasSealDefect, drawPin1) {
      var wallCol = { top: '#334155', side: '#1e293b', stroke: '#475569' };
      var b = wall.box;
      drawBox3D(ctx, b[0], b[1], b[2], b[3], b[4], b[5], wallCol, w, h);

      var ringCol = shadeColor('#eab308', gWarm);
      var r = wall.ring;
      drawBox3D(ctx, r[0], r[1], depth, r[2], r[3], depth + 2, { top: ringCol, side: '#ca8a04', stroke: '#a16207' }, w, h);
      fillMetallicPoly(ctx, [
        project(r[0], r[1], depth + 2.02, w, h),
        project(r[2], r[1], depth + 2.02, w, h),
        project(r[2], r[3], depth + 2.02, w, h),
        project(r[0], r[3], depth + 2.02, w, h)
      ], shadeColor('#ca8a04', gWarm), '#fef08a', '#a16207', 0.7);

      if (drawPin1 && wall.id === 'N') {
        drawDome3D(ctx, b[0] + 8, b[1] + 8, depth + 2.1, 3.0, 3.0, 0.5, '#fef08a', '#ffffff', '#854d0e', w, h);
      }
      if (hasSealDefect && wall.id === 'E') {
        var sSc = getUnitSubtlety().bleedScale;
        drawOrganicBlob3D(ctx, b[0] + 8, -22, depth + 2.3, 9.2 * sSc, 5.8 * sSc, 3.8, 'rgba(31, 41, 55, 0.86)', 'rgba(120, 53, 15, 0.42)', '#111827', w, h);
        drawOrganicBlob3D(ctx, b[0] + 10, -18, depth + 2.4, 5.0 * sSc, 3.2 * sSc, 1.2, 'rgba(180, 120, 40, 0.42)', null, null, w, h);
      }
    }

    function drawCavityBack(ctx, hw, hh, depth, w, h) {
      var vp = getUnitVisualProfile();
      var gWarm = vp.goldWarmth || 1.0;
      var els = getCavityWallElements(hw, hh, depth, w, h);

      // Far external leads (behind package center)
      var backLeads = els.leads.filter(function (l) { return l.depth <= els.centerDepth; });
      backLeads.sort(function (a, b) { return a.depth - b.depth; });
      backLeads.forEach(function (l) {
        var b = l.box;
        drawBox3D(ctx, b[0], b[1], b[2], b[3], b[4], b[5], { top: shadeColor('#eab308', gWarm), side: '#a16207', stroke: '#713f12' }, w, h);
      });

      // Outer ceramic package body base & recessed cavity floor (Kovar or Au-plated)
      var cTex = getMicroTextures(ctx);
      drawBox3D(ctx, -hw - 16, -hh - 16, 0, hw + 16, hh + 16, 2, {
        top: '#1e293b', side: '#0f172a', stroke: '#475569'
      }, w, h);
      var floorTop = cam.lightMode === 'darkfield'
        ? '#0f172a'
        : (vp.floorStyle === 'au_plated' ? shadeColor('#a16207', gWarm * 0.78) : (cTex.kovar || '#1e293b'));
      drawBox3D(ctx, -hw, -hh, 0, hw, hh, 2.1, {
        top: floorTop,
        side: '#0f172a', stroke: '#334155'
      }, w, h);

      // Far cavity walls & their seal ring segments (sorted back-to-front)
      var backWalls = els.walls.filter(function (wl) { return wl.depth <= els.centerDepth; });
      backWalls.sort(function (a, b) { return a.depth - b.depth; });
      backWalls.forEach(function (wl) {
        drawCavityWallAndRing(ctx, wl, depth, gWarm, w, h, false, true);
      });
    }

    function drawCavityFront(ctx, hw, hh, depth, w, h, hasSealDefect) {
      var vp = getUnitVisualProfile();
      var gWarm = vp.goldWarmth || 1.0;
      var els = getCavityWallElements(hw, hh, depth, w, h);

      // Near cavity walls & their seal ring segments (sorted back-to-front)
      var frontWalls = els.walls.filter(function (wl) { return wl.depth > els.centerDepth; });
      frontWalls.sort(function (a, b) { return a.depth - b.depth; });
      frontWalls.forEach(function (wl) {
        drawCavityWallAndRing(ctx, wl, depth, gWarm, w, h, hasSealDefect, true);
      });

      // If East wall was in back pass and hasSealDefect is true, draw seal defect on East seal ring
      if (hasSealDefect) {
        var eastWall = els.walls[3];
        if (eastWall.depth <= els.centerDepth) {
          var sSc = getUnitSubtlety().bleedScale;
          drawOrganicBlob3D(ctx, hw + 8, -22, depth + 2.3, 9.2 * sSc, 5.8 * sSc, 3.8, 'rgba(31, 41, 55, 0.86)', 'rgba(120, 53, 15, 0.42)', '#111827', w, h);
          drawOrganicBlob3D(ctx, hw + 10, -18, depth + 2.4, 5.0 * sSc, 3.2 * sSc, 1.2, 'rgba(180, 120, 40, 0.42)', null, null, w, h);
        }
      }

      // Near external leads (in front of package center, sorted back-to-front)
      var frontLeads = els.leads.filter(function (l) { return l.depth > els.centerDepth; });
      frontLeads.sort(function (a, b) { return a.depth - b.depth; });
      frontLeads.forEach(function (l) {
        var b = l.box;
        drawBox3D(ctx, b[0], b[1], b[2], b[3], b[4], b[5], { top: shadeColor('#eab308', gWarm), side: '#a16207', stroke: '#713f12' }, w, h);
      });
    }

    function getActiveDefectsMap() {
      var map = Object.create(null);
      if (cam.showPristinePeek || !currentUnit || !currentUnit.defects) return map;
      currentUnit.defects.forEach(function (d) {
        map[d.id] = d;
      });
      return map;
    }

    function drawFodIfPresent(ctx, dMap, w, h) {
      var fod = dMap.conductive_fod;
      if (!fod) return;
      var lv = getLightVec();
      var fSc = getUnitSubtlety().fodScale;
      // Faceted irregular metallic gold/solder shaving scaled by subtlety
      drawOrganicBlob3D(ctx, fod.worldPos.x - lv.x * 2.0, fod.worldPos.y - lv.y * 2.0, fod.worldPos.z, 3.8 * fSc + 0.5, 2.5 * fSc + 0.4, 2.1, 'rgba(2, 6, 23, 0.50)', null, null, w, h);
      drawPolygonSlab3D(ctx, [
        [fod.worldPos.x - 3.3 * fSc, fod.worldPos.y - 1.4 * fSc],
        [fod.worldPos.x + 0.8 * fSc, fod.worldPos.y - 2.9 * fSc],
        [fod.worldPos.x + 3.7 * fSc, fod.worldPos.y + 0.6 * fSc],
        [fod.worldPos.x + 1.1 * fSc, fod.worldPos.y + 2.6 * fSc],
        [fod.worldPos.x - 2.5 * fSc, fod.worldPos.y + 1.6 * fSc]
      ], fod.worldPos.z + 0.3, fod.worldPos.z + 0.5 + 1.8 * fSc, {
        top: '#facc15',
        side: '#ca8a04',
        stroke: '#fffbeb'
      }, w, h);
      if (cam.lightMode === 'darkfield') {
        var fGp = project(fod.worldPos.x + 0.5, fod.worldPos.y, fod.worldPos.z + 2.0, w, h);
        drawStarGlint(ctx, fGp.x, fGp.y, 9, 0.92);
      }
    }

    function drawBenignFlecks(ctx, w, h) {
      var vp = getUnitVisualProfile();
      if (!vp.benignFlecks || !vp.benignFlecks.length) return;
      vp.benignFlecks.forEach(function (fl) {
        drawOrganicBlob3D(ctx, fl.x, fl.y, 2.25, fl.rx, fl.ry, fl.seed, 'rgba(148, 163, 184, 0.14)', null, null, w, h);
      });
    }

    function drawSolderBridgeIfPresent(ctx, dMap, w, h) {
      var sb = dMap.solder_bridge_splash;
      if (!sb) return;
      var sx = sb.worldPos.x, sy = sb.worldPos.y, sz = sb.worldPos.z;
      // Shiny tin-lead solder web + satellite splash spheres
      drawOrganicBlob3D(ctx, sx, sy, sz + 0.2, 6.8, 3.5, 4.7, '#cbd5e1', '#ffffff', '#475569', w, h);
      [[-8, -4], [7, 5], [10, -3]].forEach(function (off) {
        drawDome3D(ctx, sx + off[0], sy + off[1], sz + 0.15, 1.7, 1.7, 1.2, '#94a3b8', '#f8fafc', '#334155', w, h);
      });
      if (cam.lightMode === 'darkfield') {
        var gp = project(sx, sy, sz + 0.6, w, h);
        drawStarGlint(ctx, gp.x, gp.y, 8, 0.9);
      }
    }

    function drawPlatingBlisterIfPresent(ctx, dMap, w, h) {
      var pb = dMap.gold_plating_blister;
      if (!pb) return;
      var bx = pb.worldPos.x, by = pb.worldPos.y, bz = pb.worldPos.z;
      // Exposed dull gray Ni underplate + peeled raised gold plating blister dome
      drawPoly(ctx, projectEllipse3D(bx + 0.3, by + 0.3, bz - 0.05, 5.2, 4.1, 14, w, h), 'rgba(2, 6, 23, 0.35)', null, 0);
      drawPoly(ctx, projectEllipse3D(bx, by, bz, 4.6, 3.6, 14, w, h), '#64748b', '#334155', 0.8);
      drawDome3D(ctx, bx - 1.1, by - 0.6, bz + 0.12, 3.4, 2.7, 1.8, '#ca8a04', '#fef08a', '#713f12', w, h);
    }

    function drawOrganicFiberIfPresent(ctx, dMap, w, h) {
      var fb = dMap.organic_fiber_fod;
      if (!fb) return;
      var fx = fb.worldPos.x, fy = fb.worldPos.y, fz = fb.worldPos.z;
      var pts = [
        [fx - 8.5, fy + 3.2, fz + 0.25],
        [fx - 4.0, fy - 1.6, fz + 0.85],
        [fx + 1.2, fy + 2.4, fz + 1.20],
        [fx + 6.5, fy - 2.1, fz + 0.65],
        [fx + 10.5, fy + 1.1, fz + 0.25]
      ];
      for (var i = 0; i < pts.length - 1; i += 1) {
        drawLine3D(ctx, pts[i][0] - 0.5, pts[i][1] + 0.7, fz + 0.06, pts[i + 1][0] - 0.5, pts[i + 1][1] + 0.7, fz + 0.06, 'rgba(2, 6, 23, 0.24)', 1.25, w, h);
      }
      var fibCol = cam.lightMode === 'darkfield' ? 'rgba(248, 250, 252, 0.94)' : 'rgba(241, 245, 249, 0.76)';
      for (var j = 0; j < pts.length - 1; j += 1) {
        drawLine3D(ctx, pts[j][0], pts[j][1], pts[j][2], pts[j + 1][0], pts[j + 1][1], pts[j + 1][2], fibCol, 1.05, w, h);
      }
    }

    function drawSubstrateMetalVoidIfPresent(ctx, dMap, w, h) {
      var mv = dMap.substrate_metallization_void;
      if (!mv) return;
      var vx = mv.worldPos.x, vy = mv.worldPos.y, vz = mv.worldPos.z;
      // Bare white alumina void slicing >60% across gold thick-film conductor run
      drawPoly(ctx, projectOrientedEllipse3D(vx, vy, vz - 0.65, 3.2, 2.2, 0.35, 12, w, h), '#e2e8f0', '#475569', 0.85);
      drawLine3D(ctx, vx - 2.8, vy - 1.2, vz - 0.6, vx + 2.5, vy + 1.4, vz - 0.6, '#334155', 0.75, w, h);
    }

    function rotateDiePadPairs(pairs, pivotX, pivotY, rotRad, filterFn) {
      if (!rotRad) return pairs;
      var cR = Math.cos(rotRad);
      var sR = Math.sin(rotRad);
      return pairs.map(function (p) {
        if (filterFn && !filterFn(p)) return p;
        var rx = p.pad.x - pivotX;
        var ry = p.pad.y - pivotY;
        return {
          idx: p.idx,
          side: p.side,
          isGate: p.isGate,
          dieIndex: p.dieIndex,
          wireType: p.wireType,
          post: p.post,
          pad: {
            x: pivotX + rx * cR - ry * sR,
            y: pivotY + rx * sR + ry * cR,
            z: p.pad.z
          }
        };
      });
    }

    function drawCosmeticAnomalies(ctx, unit, w, h) {
      if (cam.showPristinePeek || !unit || !Array.isArray(unit.cosmeticAnomalies) || !unit.cosmeticAnomalies.length) return;
      unit.cosmeticAnomalies.forEach(function (ca) {
        if (ca.id === 'benign_probe_marks') {
          var pairs = Data.getCommodityBondPairs(unit.commodityId, unit.hybridConfigId);
          pairs.slice(0, 3).forEach(function (p) {
            drawLine3D(ctx, p.pad.x - 1.2, p.pad.y - 0.8, p.pad.z + 0.12, p.pad.x + 1.0, p.pad.y + 0.8, p.pad.z + 0.12, '#475569', 0.7, w, h);
          });
        } else if (ca.id === 'benign_substrate_stain') {
          drawOrganicBlob3D(ctx, 18, -38, 6.18, 16, 11, 5.2, 'rgba(180, 130, 70, 0.22)', null, null, w, h);
        } else if (ca.id === 'benign_trim_kerf') {
          drawLine3D(ctx, 32, 39, 11.25, 32, 44, 11.25, '#94a3b8', 1.1, w, h);
        } else if (ca.id === 'benign_gold_tarnish') {
          drawOrganicBlob3D(ctx, -64, 102, 30.2, 14, 4.5, 2.9, 'rgba(139, 92, 246, 0.20)', null, null, w, h);
        }
      });
    }

    function renderMonolithic(ctx, w, h, dMap) {
      drawCavityBack(ctx, 112, 112, 28, w, h);
      var vp = getUnitVisualProfile();
      var st = getUnitSubtlety();
      var specTier = (currentUnit && currentUnit.tier) || 'space';

      var monoRotRad = dMap.die_rotation_misalign ? degToRad(7.5 * (0.65 + 0.35 * st.crackScale)) : 0;
      var hasBenignEuM = currentUnit && Array.isArray(currentUnit.cosmeticAnomalies) && currentUnit.cosmeticAnomalies.some(function (ca) { return ca.id === 'benign_eutectic_ring'; });
      // Stepped Alumina Ceramic Wire-Bond Shelf (z=2..10) + Central Die depth-sorted back-to-front
      var cerStyle = vp.ceramicStyle || { top: '#cbd5e1', side: '#94a3b8', stroke: '#64748b' };
      var monoStructures = [
        {
          depth: project(0, -90, 6, w, h).depth,
          draw: function () { drawBox3D(ctx, -110, -110, 2, 110, -70, 10, cerStyle, w, h); }
        },
        {
          depth: project(0, 90, 6, w, h).depth,
          draw: function () { drawBox3D(ctx, -110, 70, 2, 110, 110, 10, cerStyle, w, h); }
        },
        {
          depth: project(-90, 0, 6, w, h).depth,
          draw: function () { drawBox3D(ctx, -110, -70, 2, -70, 70, 10, cerStyle, w, h); }
        },
        {
          depth: project(90, 0, 6, w, h).depth,
          draw: function () { drawBox3D(ctx, 70, -70, 2, 110, 70, 10, cerStyle, w, h); }
        },
        {
          depth: project(0, 0, 7, w, h).depth,
          draw: function () {
            drawDie(ctx, 0, 0, 48, 48, 2, 12, w, h,
              Boolean(dMap.insufficient_fillet),
              Boolean(dMap.die_edge_crack),
              Boolean(dMap.epoxy_bleedout),
              Boolean(dMap.metal_scratch),
              Boolean(dMap.metal_bridging),
              false,
              {
                hasPassivationPeel: Boolean(dMap.passivation_crack_peel),
                hasOxidePinhole: Boolean(dMap.oxide_pinhole_void),
                dieRotRad: monoRotRad,
                hasBenignEutectic: hasBenignEuM
              }
            );
          }
        }
      ];
      monoStructures.sort(function (a, b) { return a.depth - b.depth; });
      monoStructures.forEach(function (item) { item.draw(); });

      var monoPivotX = (vp.dieOffsetX || 0) * 0.45;
      var monoPivotY = (vp.dieOffsetY || 0) * 0.45;
      var pairs = rotateDiePadPairs(Data.getCommodityBondPairs('monolithic'), monoPivotX, monoPivotY, monoRotRad);
      var pairsMeta = pairs.map(function (pair) {
        var dType = null;
        ['ball_oversquash', 'ball_offpad', 'illegal_rebond', 'passivation_corrosion', 'long_pigtail', 'sagging_loop', 'crossing_wires', 'missing_lifted_wire', 'golf_club_exit', 'undersized_ball', 'excessive_probe_disturbed', 'xaxis_skidded_crescent', 'wire_neck_nick', 'no_stress_relief_taut', 'excessive_loop_height', 'bond_on_die_mount'].forEach(function (k) {
          if (dMap[k] && dMap[k].targetIdx === pair.idx) dType = k;
        });
        // Gold leadframe finger extending from landing pad outward to cavity wall
        var outX = pair.side === 1 ? 108 : (pair.side === 3 ? -108 : pair.post.x);
        var outY = pair.side === 0 ? -108 : (pair.side === 2 ? 108 : pair.post.y);
        drawLine3D(ctx, pair.post.x, pair.post.y, 10.15, outX, outY, 10.15, shadeColor('#ca8a04', vp.goldWarmth || 1.0), 4.2, w, h);
        return {
          pair: pair,
          dType: dType,
          wireType: 'au',
          wireColor: '#fbbf24',
          archH: 15,
          bv: (vp.bondVariations && vp.bondVariations[pair.idx]) || null,
          st: st,
          specTier: specTier,
          postDirX: pair.post.x - pair.pad.x,
          postDirY: pair.post.y - pair.pad.y,
          padColor: '#cbd5e1',
          ballColor: '#facc15'
        };
      });
      renderBondPairs3D(ctx, pairsMeta, w, h);
      drawBenignFlecks(ctx, w, h);
      drawFodIfPresent(ctx, dMap, w, h);
      drawPlatingBlisterIfPresent(ctx, dMap, w, h);
      drawOrganicFiberIfPresent(ctx, dMap, w, h);
      drawCosmeticAnomalies(ctx, currentUnit, w, h);
      drawCavityFront(ctx, 112, 112, 28, w, h, Boolean(dMap.seal_ring_contamination));
    }

    function drawPassiveAttachFillet(ctx, x1, y1, x2, y2, zBase, zCapTop, side, attachType, w, h, isDewetted, drawMode) {
      var mode = drawMode || 'all';
      if (mode !== 'meniscus') {
        // Gold thick-film pad under termination
        var padPad = 2.2;
        var px1 = x1 - (side < 0 ? padPad : 0.5);
        var px2 = x2 + (side > 0 ? padPad : 0.5);
        var py1 = y1 - 1.6;
        var py2 = y2 + 1.6;
        fillMetallicPoly(ctx, [
          project(px1, py1, zBase + 0.06, w, h),
          project(px2, py1, zBase + 0.06, w, h),
          project(px2, py2, zBase + 0.06, w, h),
          project(px1, py2, zBase + 0.06, w, h)
        ], '#ca8a04', '#fef08a', '#854d0e', 0.7);
      }
      if (mode === 'pad') return;

      if (isDewetted) {
        // Matte balled-up non-wetted solder globule pulled back from bare gold pad
        var dx = side < 0 ? (x1 + 0.6) : (x2 - 0.6);
        var dy = (y1 + y2) * 0.5;
        drawDome3D(ctx, dx, dy, zBase + 0.15, 3.0, 4.2, 2.6, '#64748b', '#94a3b8', '#1e293b', w, h);
        return;
      }

      var tex = getMicroTextures(ctx);
      var isEpoxy = attachType === 'epoxy';
      var capX = side < 0 ? x1 : x2;
      var footReach = isEpoxy ? 3.1 : 2.9;
      var zToe = zBase + 0.08;
      var zFillet = zBase + (zCapTop - zBase) * (isEpoxy ? 0.56 : 0.72);
      var yMid = (y1 + y2) * 0.5;
      var halfY = (y2 - y1) * 0.5;

      if (isEpoxy) {
        // Soft feathered translucent amber resin toe halo beneath conductive Ag-epoxy foot
        var haloX = capX + side * footReach * 0.62;
        var haloPts = buildOrganicWettingPts(haloX, yMid, zToe, 3.8, halfY + 2.2, capX + yMid, 18, w, h);
        var hProj = project(haloX, yMid, zToe, w, h);
        var hRad = Math.max(8, hProj.scale * 4.5);
        var hGrad = ctx.createRadialGradient(hProj.x, hProj.y, hRad * 0.1, hProj.x, hProj.y, hRad);
        hGrad.addColorStop(0.0, 'rgba(155, 108, 44, 0.18)');
        hGrad.addColorStop(0.65, 'rgba(165, 118, 52, 0.08)');
        hGrad.addColorStop(1.0, 'rgba(165, 118, 52, 0.0)');
        drawPoly(ctx, haloPts, hGrad, null, 0);
      }

      // Smooth 7x8 3D concave parabolic saddle meniscus
      var nR = 7;
      var nC = 8;
      var grid = [];
      for (var r = 0; r <= nR; r += 1) {
        var u = r / nR;
        var row = [];
        for (var c = 0; c <= nC; c += 1) {
          var v = c / nC;
          var arch = Math.sin(v * Math.PI);
          var localFoot = footReach * (0.78 + 0.26 * arch);
          var wx = capX + side * localFoot * (1 - u);
          var yPadSpan = halfY + (1 - u) * 1.05 + u * 0.12;
          var wy = yMid + (v * 2 - 1) * yPadSpan;
          var wz = zToe + (zFillet - zToe) * Math.pow(u, 2.25) * (0.82 + 0.18 * arch);
          row.push({ wx: wx, wy: wy, wz: wz, p: project(wx, wy, wz, w, h) });
        }
        grid.push(row);
      }

      var baseRgb = isEpoxy ? [150, 160, 174] : [160, 174, 192];
      var specStrength = isEpoxy ? 0.36 : 0.80;
      var shininess = isEpoxy ? 8 : 14;
      var quads = [];

      for (var r0 = 0; r0 < nR; r0 += 1) {
        for (var c0 = 0; c0 < nC; c0 += 1) {
          var a = grid[r0][c0];
          var b = grid[r0][c0 + 1];
          var cPt = grid[r0 + 1][c0 + 1];
          var d = grid[r0 + 1][c0];
          var tux = (cPt.wx + d.wx - a.wx - b.wx) * 0.5;
          var tuy = (cPt.wy + d.wy - a.wy - b.wy) * 0.5;
          var tuz = (cPt.wz + d.wz - a.wz - b.wz) * 0.5;
          var tvx = (b.wx + cPt.wx - a.wx - d.wx) * 0.5;
          var tvy = (b.wy + cPt.wy - a.wy - d.wy) * 0.5;
          var tvz = (b.wz + cPt.wz - a.wz - d.wz) * 0.5;
          var nx = tuy * tvz - tuz * tvy;
          var ny = tuz * tvx - tux * tvz;
          var nz = tux * tvy - tuy * tvx;
          if (nz < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          var nLen = Math.max(0.001, Math.hypot(nx, ny, nz));
          nx /= nLen;
          ny /= nLen;
          nz /= nLen;
          quads.push({
            pts: [a.p, b.p, cPt.p, d.p],
            depth: (a.p.depth + b.p.depth + cPt.p.depth + d.p.depth) * 0.25,
            col: shadeParabolicQuad(nx, ny, nz, baseRgb, specStrength, shininess, false)
          });
        }
      }

      renderParabolicFilletPass(ctx, quads, isEpoxy ? tex.epoxy : null, 0.22);
    }

    function drawChipCapacitor3D(ctx, cx, cy, zBase, len, wid, hCap, attachType, isDefective, w, h, isDewetted) {
      var hx = len * 0.5;
      var hy = wid * 0.5;
      var zTop = zBase + hCap;
      var lx1 = cx - hx - 2, lx2 = cx - hx + 5;
      var rx1 = cx + hx - 5, rx2 = cx + hx + 2;
      var rAttach = isDefective ? 'epoxy' : attachType;
      var camX = getViewVec().x;

      // Gold thick-film pads beneath both terminations
      drawPassiveAttachFillet(ctx, lx1, cy - hy, lx2, cy + hy, zBase, zTop, -1, attachType, w, h, isDewetted, 'pad');
      drawPassiveAttachFillet(ctx, rx1, cy - hy, rx2, cy + hy, zBase, zTop, 1, rAttach, w, h, false, 'pad');

      // Back-facing meniscus drawn behind the component body
      if (camX >= 0) {
        drawPassiveAttachFillet(ctx, lx1, cy - hy, lx2, cy + hy, zBase, zTop, -1, attachType, w, h, isDewetted, 'meniscus');
      } else {
        drawPassiveAttachFillet(ctx, rx1, cy - hy, rx2, cy + hy, zBase, zTop, 1, rAttach, w, h, false, 'meniscus');
      }

      if (isDefective) {
        var skew = [
          [cx - hx - 1, cy - hy + 4],
          [cx + hx - 1, cy - hy - 3],
          [cx + hx + 3, cy + hy - 3],
          [cx - hx + 3, cy + hy + 4]
        ];
        drawPolygonSlab3D(ctx, skew, zBase, zTop, { top: '#b45309', side: '#92400e', stroke: '#451a03' }, w, h);
        drawLine3D(ctx, cx - 6, cy - hy + 1, zTop + 0.3, cx + 2, cy + 2, zTop + 0.3, '#090e1a', 1.8, w, h);
        drawLine3D(ctx, cx + 2, cy + 2, zTop + 0.3, cx + 9, cy + hy - 2, zTop + 0.3, '#090e1a', 1.5, w, h);
      } else {
        drawBox3D(ctx, cx - hx, cy - hy, zBase, cx + hx, cy + hy, zTop, { top: '#b45309', side: '#78350f', stroke: '#451a03' }, w, h);
        drawBox3D(ctx, lx1, cy - hy, zBase, lx2, cy + hy, zTop + 0.2, { top: '#cbd5e1', side: '#94a3b8', stroke: '#475569' }, w, h);
        drawBox3D(ctx, rx1, cy - hy, zBase, rx2, cy + hy, zTop + 0.2, { top: '#cbd5e1', side: '#94a3b8', stroke: '#475569' }, w, h);
      }

      // Front-facing meniscus drawn in front of the termination face
      if (camX < 0) {
        drawPassiveAttachFillet(ctx, lx1, cy - hy, lx2, cy + hy, zBase, zTop, -1, attachType, w, h, isDewetted, 'meniscus');
      } else {
        drawPassiveAttachFillet(ctx, rx1, cy - hy, rx2, cy + hy, zBase, zTop, 1, rAttach, w, h, false, 'meniscus');
      }
    }

    function drawChipResistor3D(ctx, cx, cy, zBase, len, wid, hRes, attachType, isOvercut, w, h) {
      var hx = len * 0.5;
      var hy = wid * 0.5;
      var zTop = zBase + hRes;
      var lx1 = cx - hx - 2, lx2 = cx - hx + 4;
      var rx1 = cx + hx - 4, rx2 = cx + hx + 2;
      var camX = getViewVec().x;

      drawPassiveAttachFillet(ctx, lx1, cy - hy, lx2, cy + hy, zBase, zTop, -1, attachType, w, h, false, 'pad');
      drawPassiveAttachFillet(ctx, rx1, cy - hy, rx2, cy + hy, zBase, zTop, 1, attachType, w, h, false, 'pad');

      if (camX >= 0) {
        drawPassiveAttachFillet(ctx, lx1, cy - hy, lx2, cy + hy, zBase, zTop, -1, attachType, w, h, false, 'meniscus');
      } else {
        drawPassiveAttachFillet(ctx, rx1, cy - hy, rx2, cy + hy, zBase, zTop, 1, attachType, w, h, false, 'meniscus');
      }

      drawBox3D(ctx, cx - hx, cy - hy, zBase, cx + hx, cy + hy, zTop, { top: '#1e293b', side: '#0f172a', stroke: '#475569' }, w, h);
      drawBox3D(ctx, lx1, cy - hy, zBase, lx2, cy + hy, zTop + 0.2, { top: '#eab308', side: '#ca8a04', stroke: '#854d0e' }, w, h);
      drawBox3D(ctx, rx1, cy - hy, zBase, rx2, cy + hy, zTop + 0.2, { top: '#eab308', side: '#ca8a04', stroke: '#854d0e' }, w, h);
      [-0.6, -0.2, 0.2, 0.6].forEach(function (f) {
        drawLine3D(ctx, cx - hx + 6, cy + hy * f, zTop + 0.15, cx + hx - 6, cy + hy * f, zTop + 0.15, 'rgba(148, 163, 184, 0.32)', 0.85, w, h);
      });
      var trimEnd = isOvercut ? (cy + hy - 1.5) : (cy - 1);
      drawLine3D(ctx, cx, cy - hy, zTop + 0.25, cx, trimEnd, zTop + 0.25, isOvercut ? '#e2e8f0' : '#cbd5e1', 1.6, w, h);
      if (isOvercut) {
        drawLine3D(ctx, cx, trimEnd, zTop + 0.3, cx + 6, trimEnd + 1, zTop + 0.3, '#090e1a', 1.1, w, h);
      }

      if (camX < 0) {
        drawPassiveAttachFillet(ctx, lx1, cy - hy, lx2, cy + hy, zBase, zTop, -1, attachType, w, h, false, 'meniscus');
      } else {
        drawPassiveAttachFillet(ctx, rx1, cy - hy, rx2, cy + hy, zBase, zTop, 1, attachType, w, h, false, 'meniscus');
      }
    }

    function drawToroidInductor3D(ctx, cx, cy, zBase, rOuter, rInner, hTor, w, h, hasStakingCrack) {
      var lv = getLightVec();
      // 1. Staking epoxy bed cradling toroid base + left/right gold termination pads & solder fillets
      drawOrganicBlob3D(ctx, cx, cy, zBase + 0.12, rOuter + 2.6, rOuter + 2.1, 3.3, 'rgba(30, 41, 59, 0.86)', 'rgba(100, 116, 139, 0.25)', '#0f172a', w, h);
      drawOrganicBlob3D(ctx, cx, cy, zBase + 0.85, rOuter + 0.9, rOuter + 0.6, 5.1, 'rgba(51, 65, 85, 0.65)', null, '#1e293b', w, h);
      if (hasStakingCrack) {
        drawLine3D(ctx, cx - rOuter - 2.2, cy + 4.5, zBase + 0.35, cx + rOuter + 2.2, cy - 3.2, zBase + 0.35, '#020617', 2.4, w, h);
        drawLine3D(ctx, cx - 5, cy + 1.5, zBase + 0.4, cx + 6, cy - 1.2, zBase + 0.4, 'rgba(148, 163, 184, 0.45)', 0.9, w, h);
      }

      var padY = cy + rOuter * 0.38;
      var leftPadX = cx - rOuter - 2.5;
      var rightPadX = cx + rOuter + 2.5;
      drawBox3D(ctx, leftPadX - 4.5, padY - 4.5, zBase, leftPadX + 4.5, padY + 4.5, zBase + 0.3, { top: '#eab308', side: '#a16207', stroke: '#713f12' }, w, h);
      drawBox3D(ctx, rightPadX - 4.5, padY - 4.5, zBase, rightPadX + 4.5, padY + 4.5, zBase + 0.3, { top: '#eab308', side: '#a16207', stroke: '#713f12' }, w, h);
      drawPassiveAttachFillet(ctx, leftPadX - 3.5, padY - 3.8, leftPadX + 3.5, padY + 3.8, zBase, zBase + 4.2, -1, 'solder', w, h);
      drawPassiveAttachFillet(ctx, rightPadX - 3.5, padY - 3.8, rightPadX + 3.5, padY + 3.8, zBase, zBase + 4.2, 1, 'solder', w, h);

      // 2. Unified back-to-front depth-sorted 3D chamfered ferrite core + 18 helical copper windings
      var rMid = (rOuter + rInner) * 0.5;
      var rx = (rOuter - rInner) * 0.5;
      var rz = hTor * 0.5;
      var zMid = zBase + 1.4 + rz;
      var uSegs = 28;
      var vSegs = 10;
      var drawList = [];

      function toroidCorePoint(u, v) {
        var cv = Math.cos(v);
        var sv = Math.sin(v);
        var sCos = (cv >= 0 ? 1 : -1) * Math.pow(Math.abs(cv), 0.72);
        var sSin = (sv >= 0 ? 1 : -1) * Math.pow(Math.abs(sv), 0.72);
        var r = rMid + rx * sCos;
        return {
          x: cx + Math.cos(u) * r,
          y: cy + Math.sin(u) * r,
          z: zMid + rz * sSin,
          nx: Math.cos(u) * cv,
          ny: Math.sin(u) * cv,
          nz: sv
        };
      }

      for (var ui = 0; ui < uSegs; ui += 1) {
        var u0 = (ui / uSegs) * Math.PI * 2;
        var u1 = ((ui + 1) / uSegs) * Math.PI * 2;
        for (var vi = 0; vi < vSegs; vi += 1) {
          var v0 = (vi / vSegs) * Math.PI * 2;
          var v1 = ((vi + 1) / vSegs) * Math.PI * 2;
          var q0 = toroidCorePoint(u0, v0);
          var q1 = toroidCorePoint(u1, v0);
          var q2 = toroidCorePoint(u1, v1);
          var q3 = toroidCorePoint(u0, v1);
          var p0 = project(q0.x, q0.y, q0.z, w, h);
          var p1 = project(q1.x, q1.y, q1.z, w, h);
          var p2 = project(q2.x, q2.y, q2.z, w, h);
          var p3 = project(q3.x, q3.y, q3.z, w, h);
          var nDot = Math.max(0, ((q0.nx + q2.nx) * 0.5) * lv.x + ((q0.ny + q2.ny) * 0.5) * lv.y + ((q0.nz + q2.nz) * 0.5) * lv.z);
          var shadeF = 0.78 + nDot * 0.42;
          var nzMid = (q0.nz + q2.nz) * 0.5;
          var baseHex = nzMid > 0.52 ? '#334155' : (nzMid < -0.35 ? '#0f172a' : '#1e293b');
          var col = shadeColor(baseHex, shadeF);
          var depth = (p0.depth + p1.depth + p2.depth + p3.depth) * 0.25;
          (function (pts, fillC) {
            drawList.push({
              depth: depth,
              draw: function () {
                drawPoly(ctx, pts, fillC, 'rgba(71, 85, 105, 0.28)', 0.45);
              }
            });
          })([p0, p1, p2, p3], col);
        }
      }

      function pushCopperSeg(a, b, wireCol, hiCol, isTinned) {
        var depth = (a.depth + b.depth) * 0.5;
        drawList.push({
          depth: depth,
          draw: function () {
            var dx = b.x - a.x;
            var dy = b.y - a.y;
            var segLen = Math.hypot(dx, dy);
            var sc = (a.scale + b.scale) * 0.5;
            var coreW = Math.max(1.5, sc * 1.45);
            var outerW = Math.max(2.2, sc * 2.05);
            var hiW = Math.max(0.55, sc * 0.5);
            if (segLen < 0.5) {
              ctx.beginPath();
              ctx.arc(a.x, a.y, outerW * 0.5, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
              ctx.fill();
              ctx.beginPath();
              ctx.arc(a.x, a.y, coreW * 0.5, 0, Math.PI * 2);
              ctx.fillStyle = wireCol;
              ctx.fill();
              return;
            }
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
            ctx.lineWidth = outerW;
            ctx.lineCap = 'butt';
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = wireCol;
            ctx.lineWidth = coreW;
            ctx.lineCap = 'round';
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(a.x - 0.4, a.y - 0.4);
            ctx.lineTo(b.x - 0.4, b.y - 0.4);
            ctx.strokeStyle = isTinned ? '#ffffff' : hiCol;
            ctx.lineWidth = hiW;
            ctx.lineCap = 'round';
            ctx.stroke();
          }
        });
      }

      // 18-turn helical polyurethane-enameled copper magnet wire leaving 68-deg isolation gap
      var turns = 18;
      var wSegs = 12;
      var wireR = 1.05;
      var uStart = (64 * Math.PI) / 180;
      var uSpan = (292 * Math.PI) / 180;
      var uEnd = uStart + uSpan;
      var prevPt = null;
      var firstPt3d = null;
      var lastPt3d = null;

      for (var ti = 0; ti < turns; ti += 1) {
        for (var si = 0; si <= wSegs; si += 1) {
          if (ti > 0 && si === 0) continue;
          var frac = (ti + si / wSegs) / turns;
          var uW = uStart + frac * uSpan;
          var vW = (si / wSegs) * Math.PI * 2;
          var cvW = Math.cos(vW);
          var svW = Math.sin(vW);
          var sCosW = (cvW >= 0 ? 1 : -1) * Math.pow(Math.abs(cvW), 0.74);
          var sSinW = (svW >= 0 ? 1 : -1) * Math.pow(Math.abs(svW), 0.74);
          var rW = rMid + (rx + wireR) * sCosW;
          var wx = cx + Math.cos(uW) * rW;
          var wy = cy + Math.sin(uW) * rW;
          var wz = zMid + (rz + wireR) * sSinW;
          var curPt = project(wx, wy, wz, w, h);
          if (!firstPt3d) firstPt3d = { x: wx, y: wy, z: wz };
          lastPt3d = { x: wx, y: wy, z: wz };
          if (prevPt) {
            var cuCol = svW > 0.2 ? '#ea580c' : (svW < -0.3 ? '#9a3412' : '#c2410c');
            pushCopperSeg(prevPt, curPt, cuCol, '#fed7aa', false);
          }
          prevPt = curPt;
        }
      }

      // Start & Finish magnet-wire lead-outs transitioning to tinned Sn-Pb ends inside solder fillets
      function addLeadOut(startPos, padXPos, padYPos) {
        var mid1 = { x: (startPos.x + padXPos) * 0.5, y: (startPos.y + padYPos) * 0.5, z: zBase + 4.8 };
        var mid2 = { x: padXPos, y: padYPos, z: zBase + 2.4 };
        var pStart = project(startPos.x, startPos.y, startPos.z, w, h);
        var pM1 = project(mid1.x, mid1.y, mid1.z, w, h);
        var pM2 = project(mid2.x, mid2.y, mid2.z, w, h);
        pushCopperSeg(pStart, pM1, '#ea580c', '#fed7aa', false);
        pushCopperSeg(pM1, pM2, '#cbd5e1', '#ffffff', true);
      }
      if (firstPt3d) addLeadOut(firstPt3d, rightPadX, padY);
      if (lastPt3d) addLeadOut(lastPt3d, leftPadX, padY);

      drawList.sort(function (a, b) { return a.depth - b.depth; });
      drawList.forEach(function (item) { item.draw(); });
    }

    function renderHybrid(ctx, w, h, dMap) {
      drawCavityBack(ctx, 136, 106, 32, w, h);
      var hc = (currentUnit && currentUnit.hybridConfigId) || 'dual_asic_mcm';
      var hTex = getMicroTextures(ctx);
      var subCol = hc === 'power_dc_dc' ? '#e2e8f0' : (hTex.ceramic || '#e2e8f0');
      drawBox3D(ctx, -124, -94, 2, 124, 94, 6, {
        top: subCol, side: '#cbd5e1', stroke: '#94a3b8'
      }, w, h);

      if (dMap.substrate_crack) {
        drawLine3D(ctx, -28, -46, 6.2, -10, -18, 6.2, '#090e1a', 1.8, w, h);
        drawLine3D(ctx, -10, -18, 6.2, 4, -2, 6.2, '#090e1a', 1.6, w, h);
        drawLine3D(ctx, 4, -2, 6.2, 18, 24, 6.2, '#090e1a', 1.3, w, h);
        drawLine3D(ctx, -10, -18, 6.2, 8, -26, 6.2, '#334155', 0.9, w, h);
      }

      var vpH = getUnitVisualProfile();
      var stH = getUnitSubtlety();
      var specH = (currentUnit && currentUnit.tier) || 'space';
      var hRotRad = dMap.die_rotation_misalign ? degToRad(7.5 * (0.65 + 0.35 * stH.crackScale)) : 0;
      var hDieExtra = {
        hasPassivationPeel: Boolean(dMap.passivation_crack_peel),
        hasOxidePinhole: Boolean(dMap.oxide_pinhole_void),
        dieRotRad: hRotRad
      };
      var hasBenignGlassChipH = currentUnit && Array.isArray(currentUnit.cosmeticAnomalies) && currentUnit.cosmeticAnomalies.some(function (ca) { return ca.id === 'benign_glass_meniscus_chip'; });

      // 12 Circular Glass-to-Metal Feedthrough Pins + depth-sorted interior components
      var hybridDrawables = [];
      for (var fi = 0; fi < 6; fi += 1) {
        (function (idx) {
          var fx = -100 + idx * 40;
          hybridDrawables.push({
            depth: project(fx, -82, 6.2, w, h).depth,
            draw: function () { drawGlassFeedthroughPin(ctx, fx, -82, 6.2, w, h, Boolean(dMap.glass_meniscus_crack && idx === 1), { hasBenignChip: hasBenignGlassChipH && idx === 3 }); }
          });
          hybridDrawables.push({
            depth: project(fx, 82, 6.2, w, h).depth,
            draw: function () { drawGlassFeedthroughPin(ctx, fx, 82, 6.2, w, h, false); }
          });
        })(fi);
      }

      if (hc === 'power_dc_dc') {
        // Heavy gold power busbars
        drawLine3D(ctx, -105, 14, 6.18, 105, 14, 6.18, '#ca8a04', 4.5, w, h);
        drawLine3D(ctx, -105, 68, 6.18, 105, 68, 6.18, '#ca8a04', 4.2, w, h);
        hybridDrawables.push({
          depth: project(-66, -22, 10, w, h).depth,
          draw: function () { drawDie(ctx, -66, -22, 24, 22, 6, 13.5, w, h, Boolean(dMap.insufficient_fillet), Boolean(dMap.die_edge_crack), Boolean(dMap.epoxy_bleedout), Boolean(dMap.metal_scratch), Boolean(dMap.metal_bridging), 'vlsi', hDieExtra); }
        });
        hybridDrawables.push({
          depth: project(44, -22, 10, w, h).depth,
          draw: function () { drawDie(ctx, 44, -22, 32, 23, 6, 13.5, w, h, false, false, false, false, false, 'mosfet'); }
        });
        hybridDrawables.push({
          depth: project(-64, 46, 13, w, h).depth,
          draw: function () { drawToroidInductor3D(ctx, -64, 46, 6, 22, 10, 14, w, h, Boolean(dMap.toroid_staking_crack)); }
        });
        hybridDrawables.push({
          depth: project(6, 46, 11, w, h).depth,
          draw: function () { drawChipCapacitor3D(ctx, 6, 46, 6, 30, 18, 10, 'solder', Boolean(dMap.passive_misalign_crack), w, h, Boolean(dMap.dewetted_solder_fillet)); }
        });
        hybridDrawables.push({
          depth: project(66, 46, 8.8, w, h).depth,
          draw: function () { drawChipResistor3D(ctx, 66, 46, 6, 32, 16, 5.5, 'solder', Boolean(dMap.resistor_trim_overcut), w, h); }
        });
      } else if (hc === 'rf_microwave_ltcc') {
        // 50-ohm thin-film gold microstrip lines & quarter-wave radial tuning stubs
        drawLine3D(ctx, -110, 0, 6.18, 110, 0, 6.18, '#eab308', 3.4, w, h);
        drawLine3D(ctx, -2, -52, 6.18, -2, 0, 6.18, '#eab308', 3.0, w, h);
        drawBox3D(ctx, -14, -66, 6.05, 10, -52, 6.28, { top: '#eab308', side: '#ca8a04', stroke: '#854d0e' }, w, h);
        hybridDrawables.push({
          depth: project(-58, 0, 9, w, h).depth,
          draw: function () { drawDie(ctx, -58, 0, 26, 20, 6, 12.0, w, h, Boolean(dMap.insufficient_fillet), Boolean(dMap.die_edge_crack), Boolean(dMap.epoxy_bleedout), Boolean(dMap.metal_scratch), Boolean(dMap.metal_bridging), 'gaas', hDieExtra); }
        });
        hybridDrawables.push({
          depth: project(54, 0, 9, w, h).depth,
          draw: function () { drawDie(ctx, 54, 0, 26, 20, 6, 12.0, w, h, false, false, false, false, false, 'gaas'); }
        });
        hybridDrawables.push({
          depth: project(-58, 60, 10, w, h).depth,
          draw: function () { drawChipCapacitor3D(ctx, -58, 60, 6, 26, 16, 8, 'epoxy', Boolean(dMap.passive_misalign_crack), w, h, Boolean(dMap.dewetted_solder_fillet)); }
        });
        hybridDrawables.push({
          depth: project(-4, 60, 10, w, h).depth,
          draw: function () { drawChipCapacitor3D(ctx, -4, 60, 6, 24, 15, 8, 'epoxy', false, w, h, false); }
        });
        hybridDrawables.push({
          depth: project(54, 60, 8.5, w, h).depth,
          draw: function () { drawChipResistor3D(ctx, 54, 60, 6, 32, 16, 5, 'epoxy', Boolean(dMap.resistor_trim_overcut), w, h); }
        });
      } else if (hc === 'quad_sensor_afe') {
        drawLine3D(ctx, -100, 66, 6.15, 100, 66, 6.15, '#ca8a04', 2.8, w, h);
        hybridDrawables.push({
          depth: project(-72, -30, 9, w, h).depth,
          draw: function () { drawDie(ctx, -72, -30, 20, 16, 6, 12.0, w, h, Boolean(dMap.insufficient_fillet), Boolean(dMap.die_edge_crack), Boolean(dMap.epoxy_bleedout), Boolean(dMap.metal_scratch), Boolean(dMap.metal_bridging), 'vlsi', hDieExtra); }
        });
        hybridDrawables.push({
          depth: project(0, -30, 9, w, h).depth,
          draw: function () { drawDie(ctx, 0, -30, 20, 16, 6, 12.0, w, h, false, false, false, false, false, 'vlsi'); }
        });
        hybridDrawables.push({
          depth: project(-72, 22, 9, w, h).depth,
          draw: function () { drawDie(ctx, -72, 22, 20, 16, 6, 12.0, w, h, false, false, false, false, false, 'vlsi'); }
        });
        hybridDrawables.push({
          depth: project(0, 22, 9, w, h).depth,
          draw: function () { drawDie(ctx, 0, 22, 20, 16, 6, 12.0, w, h, false, false, false, false, false, 'vlsi'); }
        });
        hybridDrawables.push({
          depth: project(76, -34, 8.5, w, h).depth,
          draw: function () { drawChipResistor3D(ctx, 76, -34, 6, 32, 14, 5, 'epoxy', false, w, h); }
        });
        hybridDrawables.push({
          depth: project(76, -12, 8.5, w, h).depth,
          draw: function () { drawChipResistor3D(ctx, 76, -12, 6, 32, 14, 5, 'epoxy', Boolean(dMap.resistor_trim_overcut), w, h); }
        });
        hybridDrawables.push({
          depth: project(76, 10, 8.5, w, h).depth,
          draw: function () { drawChipResistor3D(ctx, 76, 10, 6, 32, 14, 5, 'epoxy', false, w, h); }
        });
        hybridDrawables.push({
          depth: project(76, 46, 10.2, w, h).depth,
          draw: function () { drawChipCapacitor3D(ctx, 76, 46, 6, 30, 18, 8.5, 'solder', Boolean(dMap.passive_misalign_crack), w, h, Boolean(dMap.dewetted_solder_fillet)); }
        });
      } else {
        // dual_asic_mcm (default)
        drawLine3D(ctx, -95, 14, 6.15, 95, 14, 6.15, '#ca8a04', 3.0, w, h);
        drawLine3D(ctx, -95, 68, 6.15, 95, 68, 6.15, '#ca8a04', 2.8, w, h);
        drawLine3D(ctx, -58, 48, 6.15, -58, 68, 6.15, '#ca8a04', 3.0, w, h);
        drawLine3D(ctx, 36, 48, 6.15, 36, 68, 6.15, '#ca8a04', 3.0, w, h);
        hybridDrawables.push({
          depth: project(-56, -18, 10, w, h).depth,
          draw: function () { drawDie(ctx, -56, -18, 28, 25, 6, 13.5, w, h, Boolean(dMap.insufficient_fillet), Boolean(dMap.die_edge_crack), Boolean(dMap.epoxy_bleedout), Boolean(dMap.metal_scratch), Boolean(dMap.metal_bridging), false, hDieExtra); }
        });
        hybridDrawables.push({
          depth: project(52, -18, 10, w, h).depth,
          draw: function () { drawDie(ctx, 52, -18, 28, 25, 6, 13.5, w, h, false, false, false, false, false); }
        });
        hybridDrawables.push({
          depth: project(-58, 48, 10.5, w, h).depth,
          draw: function () { drawChipCapacitor3D(ctx, -58, 48, 6, 32, 20, 9, 'solder', Boolean(dMap.passive_misalign_crack), w, h, Boolean(dMap.dewetted_solder_fillet)); }
        });
        hybridDrawables.push({
          depth: project(36, 48, 8.5, w, h).depth,
          draw: function () { drawChipResistor3D(ctx, 36, 48, 6, 36, 18, 5, 'epoxy', Boolean(dMap.resistor_trim_overcut), w, h); }
        });
      }

      hybridDrawables.sort(function (a, b) { return a.depth - b.depth; });
      hybridDrawables.forEach(function (item) { item.draw(); });

      if (dMap.gold_ribbon_lift) {
        // Wide flat gold RF ribbon bond peeling upward from pad with shadow gap
        drawLine3D(ctx, -30, 1, 6.2, -10, 1, 6.2, 'rgba(2,6,23,0.55)', 3.6, w, h);
        drawLine3D(ctx, -32, 0, 12.2, -12, -2, 16.5, '#facc15', 4.4, w, h);
      }

      // 14 Mixed Au/Al Bond Wires rendered globally in 3D back-to-front
      var hDieBase = hc === 'power_dc_dc' ? { x: -66, y: -22 } : (hc === 'rf_microwave_ltcc' ? { x: -58, y: 0 } : (hc === 'quad_sensor_afe' ? { x: -72, y: -30 } : { x: -56, y: -18 }));
      var hPivotX = hDieBase.x + (vpH.dieOffsetX || 0) * 0.45;
      var hPivotY = hDieBase.y + (vpH.dieOffsetY || 0) * 0.45;
      var pairs = rotateDiePadPairs(Data.getCommodityBondPairs('hybrid', hc), hPivotX, hPivotY, hRotRad, function (pr) { return (pr.dieIndex || 0) === 0; });
      var pairsMetaH = pairs.map(function (p) {
        var dType = null;
        ['ball_oversquash', 'ball_offpad', 'wedge_heel_crack', 'long_pigtail', 'sagging_loop', 'crossing_wires', 'missing_lifted_wire', 'illegal_rebond', 'passivation_corrosion', 'golf_club_exit', 'undersized_ball', 'bad_compound_bond', 'heavy_dog_ears', 'excessive_probe_disturbed', 'xaxis_skidded_crescent', 'wire_neck_nick', 'no_stress_relief_taut', 'excessive_loop_height', 'bond_on_die_mount'].forEach(function (k) {
          if (dMap[k] && dMap[k].targetIdx === p.idx) dType = k;
        });
        return {
          pair: p,
          dType: dType,
          wireType: p.wireType,
          isHeavyAl: hc === 'power_dc_dc' && p.wireType === 'al',
          wireColor: p.wireType === 'au' ? '#fbbf24' : '#e2e8f0',
          archH: 14,
          bv: (vpH.bondVariations && vpH.bondVariations[p.idx]) || null,
          st: stH,
          specTier: specH,
          postDirX: p.post.x - p.pad.x,
          postDirY: p.post.y - p.pad.y,
          padColor: '#cbd5e1',
          ballColor: p.wireType === 'au' ? '#facc15' : '#cbd5e1'
        };
      });
      renderBondPairs3D(ctx, pairsMetaH, w, h);
      drawSubstrateMetalVoidIfPresent(ctx, dMap, w, h);
      drawBenignFlecks(ctx, w, h);
      drawFodIfPresent(ctx, dMap, w, h);
      drawSolderBridgeIfPresent(ctx, dMap, w, h);
      drawPlatingBlisterIfPresent(ctx, dMap, w, h);
      drawOrganicFiberIfPresent(ctx, dMap, w, h);
      drawCosmeticAnomalies(ctx, currentUnit, w, h);
      drawCavityFront(ctx, 136, 106, 32, w, h, Boolean(dMap.seal_ring_contamination));
    }

    function renderOscillator(ctx, w, h, dMap) {
      drawCavityBack(ctx, 122, 96, 34, w, h);
      var oTex = getMicroTextures(ctx);

      function drawLeftCompartment() {
        // Left Compartment: 96% Alumina Ceramic Shelf around Pierce Oscillator IC
        drawBox3D(ctx, -114, -76, 2, -8, 76, 8, { top: oTex.ceramic || '#cbd5e1', side: '#94a3b8', stroke: '#64748b' }, w, h);

        var leftItems = [
          {
            depth: project(-58, 0, 12, w, h).depth,
            draw: function () {
              // Pierce Oscillator IC (-58, 0) with planar spiral tank inductor
              drawDie(ctx, -58, 0, 26, 36, 2, 12, w, h, Boolean(dMap.insufficient_fillet), Boolean(dMap.die_edge_crack), Boolean(dMap.epoxy_bleedout), Boolean(dMap.metal_scratch), false, 'pierce', { hasPassivationPeel: Boolean(dMap.passivation_crack_peel) });

              // 8 Au Bond wires rendered globally in 3D back-to-front
              var vpO = getUnitVisualProfile();
              var stO = getUnitSubtlety();
              var specO = (currentUnit && currentUnit.tier) || 'space';
              var pairs = Data.getCommodityBondPairs('oscillator');
              var pairsMetaO = pairs.map(function (p) {
                var dType = null;
                ['ball_oversquash', 'ball_offpad', 'long_pigtail', 'sagging_loop', 'crossing_wires', 'missing_lifted_wire', 'illegal_rebond', 'passivation_corrosion', 'golf_club_exit', 'undersized_ball', 'excessive_probe_disturbed', 'wire_neck_nick', 'excessive_loop_height'].forEach(function (k) {
                  if (dMap[k] && dMap[k].targetIdx === p.idx) dType = k;
                });
                drawLine3D(ctx, p.post.x, p.post.y, 8.15, p.post.x + (p.post.x < -58 ? -14 : 10), p.post.y, 8.15, '#ca8a04', 2.4, w, h);
                return {
                  pair: p,
                  dType: dType,
                  wireType: 'au',
                  wireColor: '#fbbf24',
                  archH: 12,
                  bv: (vpO.bondVariations && vpO.bondVariations[p.idx]) || null,
                  st: stO,
                  specTier: specO,
                  postDirX: p.post.x - p.pad.x,
                  postDirY: 0,
                  padColor: '#cbd5e1',
                  ballColor: '#facc15'
                };
              });
              renderBondPairs3D(ctx, pairsMetaO, w, h);
            }
          },
          {
            depth: project(-58, 58, 11.5, w, h).depth,
            draw: function () {
              // Decoupling 0402 MLCC chip cap (-58, 58) with gleaming Sn-Pb solder meniscus fillets
              drawChipCapacitor3D(ctx, -58, 58, 8, 32, 16, 7, 'solder', Boolean(dMap.passive_misalign_crack), w, h, Boolean(dMap.dewetted_solder_fillet));
            }
          }
        ];
        leftItems.sort(function (a, b) { return a.depth - b.depth; });
        leftItems.forEach(function (it) { it.draw(); });
      }

      function drawRightCompartment() {
        // Right Compartment: Gold mounting pads + Dual 3D Formed U-Channel Spring Clips
        drawBox3D(ctx, -8, -16, 2, 10, 16, 3.2, { top: '#eab308', side: '#ca8a04', stroke: '#854d0e' }, w, h);
        drawBox3D(ctx, 70, -16, 2, 88, 16, 3.2, { top: '#eab308', side: '#ca8a04', stroke: '#854d0e' }, w, h);

        var zLeft = 20;
        var zRight = dMap.crystal_clip_tilt ? 9 : 20;
        var zSlopeX = (zRight - zLeft) / 78;

        // Left Formed Spring Clip Lower Base (stem under quartz blank)
        drawBox3D(ctx, -4, -12, 3.2, 6, 12, zLeft - 3.0, { top: '#94a3b8', side: '#64748b', stroke: '#334155' }, w, h);

        // Right Formed Spring Clip Lower Base (tilted/collapsed if crystal_clip_tilt)
        drawBox3D(ctx, 74, -12, 3.2, 84, 12, zRight - 3.0, { top: '#94a3b8', side: '#64748b', stroke: '#334155' }, w, h);

        // Quartz Blank 2D contour (carved 7-vertex conchoidal fracture notch when crystal_blank_chip is active!)
        var qContour = dMap.crystal_blank_chip ? [
          [-4, -30],
          [52, -30],
          [57, -25],
          [55, -20],
          [63, -17],
          [68, -13],
          [74, -12],
          [74, 30],
          [-4, 30]
        ] : [
          [-4, -30],
          [74, -30],
          [74, 30],
          [-4, 30]
        ];

        // Soft cast shadow of exact (potentially chipped) quartz contour onto cavity floor
        var qShad = qContour.map(function (pt) { return project(pt[0] + 2, pt[1] + 4, 2.2, w, h); });
        drawPoly(ctx, qShad, 'rgba(2, 6, 23, 0.42)', null, 0);

        // Bottom evaporated gold keyhole electrode faintly visible *through* translucent quartz slab
        var zBotFn = function (wx) { return zLeft - 3.0 + (wx - (-4)) * zSlopeX; };
        var zTopFn = function (wx) { return zLeft + (wx - (-4)) * zSlopeX; };
        var zMidBot = zBotFn(36) - 0.1;
        drawPoly(ctx, projectEllipse3D(36, 0, zMidBot, 16, 16, 22, w, h, zSlopeX), 'rgba(202, 138, 4, 0.34)', null, 0);

        // True 3D Extruded Translucent AT-Cut Quartz Blank (3.0 units thick)
        drawPolygonSlab3D(ctx, qContour, zBotFn, zTopFn, {
          top: 'rgba(186, 230, 253, 0.40)',
          side: '#7dd3fc',
          sideStroke: 'rgba(125, 211, 252, 0.72)',
          topStroke: '#bae6fd',
          topLineW: 1.3,
          sideColorFn: function (idx, j, shade) {
            // Conchoidal clamshell fracture facets on carved corner (indices 1..5) gleam bright ice-white
            if (dMap.crystal_blank_chip && idx >= 1 && idx <= 5) {
              return idx % 2 === 0 ? 'rgba(240, 249, 255, 0.92)' : 'rgba(186, 230, 253, 0.78)';
            }
            return 'rgba(125, 211, 252, ' + (0.38 + shade * 0.2).toFixed(2) + ')';
          }
        }, w, h);

        // Radiating translucent hairline micro-craze stress cracks inside the quartz blank
        if (dMap.crystal_blank_chip) {
          drawLine3D(ctx, 57, -25, zTopFn(57) + 0.15, 47, -19, zTopFn(47) + 0.15, 'rgba(240, 249, 255, 0.82)', 1.0, w, h);
          drawLine3D(ctx, 55, -20, zTopFn(55) + 0.15, 44, -12, zTopFn(44) + 0.15, 'rgba(186, 230, 253, 0.7)', 0.8, w, h);
          drawLine3D(ctx, 63, -17, zTopFn(63) + 0.15, 58, -7, zTopFn(58) + 0.15, 'rgba(240, 249, 255, 0.72)', 0.85, w, h);
        }

        // Fresnel specular sheen streak across quartz top face
        var sheen = [
          project(10, -28, zTopFn(10) + 0.12, w, h),
          project(28, -28, zTopFn(28) + 0.12, w, h),
          project(58, 28, zTopFn(58) + 0.12, w, h),
          project(40, 28, zTopFn(40) + 0.12, w, h)
        ];
        drawPoly(ctx, sheen, 'rgba(255, 255, 255, 0.16)', null, 0);

        // Top Evaporated Gold Keyhole Electrode (true perspective 3D ellipse + lead-out tab)
        var zDisk = zTopFn(36) + 0.25;
        var diskPts = projectEllipse3D(36, 0, zDisk, 16, 16, 24, w, h, zSlopeX);
        fillMetallicPoly(ctx, diskPts, '#ca8a04', '#fef08a', '#854d0e', 0.9);

        var tabPts = [
          project(3, -5, zTopFn(3) + 0.25, w, h),
          project(23, -5, zTopFn(23) + 0.25, w, h),
          project(23, 5, zTopFn(23) + 0.25, w, h),
          project(3, 5, zTopFn(3) + 0.25, w, h)
        ];
        fillMetallicPoly(ctx, tabPts, '#ca8a04', '#fef08a', '#854d0e', 0.8);

        // Upper Metallic U-Channel Spring Clip Jaws physically clamping over the quartz blank edges!
        drawBox3D(ctx, -6, -13, zLeft - 0.2, 2.5, 13, zLeft + 3.4, { top: '#cbd5e1', side: '#64748b', stroke: '#334155' }, w, h);
        drawBox3D(ctx, 71.5, -13, zRight - 0.2, 84, 13, zRight + 3.4, { top: '#cbd5e1', side: '#64748b', stroke: '#334155' }, w, h);

        // Conductive Ag-epoxy mounting mounds at left & right spring clip cradles (micro-granular texture)
        var oscTex = getMicroTextures(ctx);
        var epZ = zTopFn(2) + 0.36;
        drawOrganicBlob3D(ctx, 2, 0, epZ - 0.14, 5.4, 4.7, 1.8, 'rgba(155, 108, 44, 0.22)', null, null, w, h, zSlopeX);
        drawOrganicBlob3D(ctx, 2, 0, epZ, 4.9, 4.3, 1.8, oscTex.epoxy || '#98a2b0', 'rgba(248, 250, 252, 0.24)', 'rgba(71, 85, 105, 0.55)', w, h, zSlopeX);
        drawOrganicBlob3D(ctx, 74, 0, zTopFn(74) + 0.36, 4.1, 3.7, 4.4, oscTex.epoxy || '#98a2b0', 'rgba(248, 250, 252, 0.20)', 'rgba(71, 85, 105, 0.55)', w, h, zSlopeX);

        if (dMap.crystal_epoxy_bridging) {
          // Feathered translucent amber resin-bleed halo spreading from left mount toward center resonator disk
          var cHaloPts = buildOrganicWettingPts(13, 0.5, zTopFn(13) + 0.22, 13.5, 7.6, 6.2, 24, w, h);
          var cHaloP = project(13, 0.5, zTopFn(13) + 0.22, w, h);
          var cHaloR = Math.max(10, cHaloP.scale * 14);
          var cHaloG = ctx.createRadialGradient(cHaloP.x, cHaloP.y, cHaloR * 0.1, cHaloP.x, cHaloP.y, cHaloR);
          cHaloG.addColorStop(0.0, 'rgba(145, 98, 38, 0.26)');
          cHaloG.addColorStop(0.65, 'rgba(165, 118, 52, 0.12)');
          cHaloG.addColorStop(1.0, 'rgba(165, 118, 52, 0.0)');
          drawPoly(ctx, cHaloPts, cHaloG, 'rgba(254, 243, 199, 0.12)', 0.5);
          // Organic conductive Ag-epoxy creep tongue bridging across lead-out strip into the gold disk
          var creepPoly = [
            [2, -3.5], [10, -4.6], [17, -2.5], [23, -3.8], [28, -1.2],
            [26, 3.2], [19, 2.2], [13, 4.4], [5, 3.5], [0, 1.8]
          ];
          var creepShad = creepPoly.map(function (pt) { return project(pt[0] - 0.6, pt[1] + 0.7, zTopFn(pt[0]) + 0.28, w, h); });
          drawPoly(ctx, creepShad, 'rgba(2, 6, 23, 0.26)', null, 0);
          var creepPts = creepPoly.map(function (pt) { return project(pt[0], pt[1], zTopFn(pt[0]) + 0.45, w, h); });
          drawPoly(ctx, creepPts, oscTex.epoxy || '#98a2b0', 'rgba(71, 85, 105, 0.52)', 0.7);
        }
      }

      var oscComps = [
        { depth: project(-58, 0, 12, w, h).depth, draw: drawLeftCompartment },
        { depth: project(36, 0, 16, w, h).depth, draw: drawRightCompartment }
      ];
      oscComps.sort(function (a, b) { return a.depth - b.depth; });
      oscComps.forEach(function (c) { c.draw(); });

      drawFodIfPresent(ctx, dMap, w, h);
      drawSolderBridgeIfPresent(ctx, dMap, w, h);
      drawPlatingBlisterIfPresent(ctx, dMap, w, h);
      drawOrganicFiberIfPresent(ctx, dMap, w, h);
      drawCosmeticAnomalies(ctx, currentUnit, w, h);
      drawCavityFront(ctx, 122, 96, 34, w, h, Boolean(dMap.seal_ring_contamination));
    }

    function renderDiscrete(ctx, w, h, dMap) {
      drawCavityBack(ctx, 116, 106, 32, w, h);
      // Cu-Mo Heat Spreader Tab with brushed texture
      var dTex = getMicroTextures(ctx);
      drawBox3D(ctx, -84, -42, 2, 84, 68, 5, { top: dTex.copper || '#d97706', side: '#92400e', stroke: '#78350f' }, w, h);

      // Depth-sort Power MOSFET die and glass-to-metal hermetic feedthrough posts back-to-front
      var vpD = getUnitVisualProfile();
      var stD = getUnitSubtlety();
      var specD = (currentUnit && currentUnit.tier) || 'space';
      var discRotRad = dMap.die_rotation_misalign ? degToRad(7.5 * (0.65 + 0.35 * stD.crackScale)) : 0;
      var hasBenignEuD = currentUnit && Array.isArray(currentUnit.cosmeticAnomalies) && currentUnit.cosmeticAnomalies.some(function (ca) { return ca.id === 'benign_eutectic_ring'; });
      var pairs = rotateDiePadPairs(Data.getCommodityBondPairs('discrete'), (vpD.dieOffsetX || 0) * 0.45, 12 + (vpD.dieOffsetY || 0) * 0.45, discRotRad);

      var discreteStructures = [
        {
          depth: project(0, 12, 9.5, w, h).depth,
          draw: function () {
            drawDie(ctx, 0, 12, 58, 40, 5, 14, w, h,
              Boolean(dMap.insufficient_fillet),
              Boolean(dMap.die_edge_crack),
              false,
              Boolean(dMap.metal_scratch),
              Boolean(dMap.metal_bridging),
              true,
              {
                hasOxidePinhole: Boolean(dMap.oxide_pinhole_void),
                dieRotRad: discRotRad,
                hasBenignEutectic: hasBenignEuD
              }
            );
          }
        }
      ];
      var hasBenignGlassChipD = currentUnit && Array.isArray(currentUnit.cosmeticAnomalies) && currentUnit.cosmeticAnomalies.some(function (ca) { return ca.id === 'benign_glass_meniscus_chip'; });
      pairs.forEach(function (p) {
        discreteStructures.push({
          depth: project(p.post.x, p.post.y, 6.5, w, h).depth,
          draw: function () {
            drawGlassFeedthroughPin(ctx, p.post.x, p.post.y, 2.2, w, h, Boolean(dMap.glass_meniscus_crack && p.idx === 0), {
              rFlange: 7.6,
              rGlass: 6.0,
              shaftR: 2.3,
              postTopZ: 11.1,
              isNailhead: true,
              hasBenignChip: hasBenignGlassChipD && p.idx === 2
            });
          }
        });
      });
      discreteStructures.sort(function (a, b) { return a.depth - b.depth; });
      discreteStructures.forEach(function (item) { item.draw(); });

      var pairsMetaD = pairs.map(function (p) {
        var dType = null;
        ['wedge_heel_crack', 'long_pigtail', 'sagging_loop', 'crossing_wires', 'missing_lifted_wire', 'passivation_corrosion', 'heavy_dog_ears', 'excessive_probe_disturbed', 'wire_neck_nick', 'no_stress_relief_taut', 'excessive_loop_height', 'bond_on_die_mount'].forEach(function (k) {
          if (dMap[k] && dMap[k].targetIdx === p.idx) dType = k;
        });
        return {
          pair: p,
          dType: dType,
          wireType: 'al',
          isHeavyAl: !p.isGate,
          wireColor: '#e2e8f0',
          archH: 17,
          bv: (vpD.bondVariations && vpD.bondVariations[p.idx]) || null,
          st: stD,
          specTier: specD,
          postDirX: p.post.x - p.pad.x,
          postDirY: p.post.y - p.pad.y,
          padColor: '#e2e8f0',
          ballColor: '#cbd5e1',
          isCircularPost: true
        };
      });
      renderBondPairs3D(ctx, pairsMetaD, w, h);
      drawBenignFlecks(ctx, w, h);
      drawFodIfPresent(ctx, dMap, w, h);
      drawPlatingBlisterIfPresent(ctx, dMap, w, h);
      drawOrganicFiberIfPresent(ctx, dMap, w, h);
      drawCosmeticAnomalies(ctx, currentUnit, w, h);
      drawCavityFront(ctx, 116, 106, 32, w, h, Boolean(dMap.seal_ring_contamination));
    }

    function drawLightingAndReticle(ctx, w, h) {
      if (cam.lightMode === 'oblique') {
        var lx = w * 0.5 + Math.cos(degToRad(cam.lightAngleDeg)) * w * 0.28;
        var ly = h * 0.5 + Math.sin(degToRad(cam.lightAngleDeg)) * h * 0.28;
        var grad = ctx.createRadialGradient(lx, ly, 24, w * 0.5, h * 0.5, w * 0.72);
        grad.addColorStop(0, 'rgba(255, 250, 235, 0.16)');
        grad.addColorStop(1, 'rgba(2, 6, 23, 0.42)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      } else if (cam.lightMode === 'darkfield') {
        var dfGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 45, w * 0.5, h * 0.5, w * 0.65);
        dfGrad.addColorStop(0, 'rgba(15, 23, 42, 0.12)');
        dfGrad.addColorStop(1, 'rgba(2, 6, 23, 0.60)');
        ctx.fillStyle = dfGrad;
        ctx.fillRect(0, 0, w, h);
      }

      // User 3D Inspection Pins
      userPins.forEach(function (pin, idx) {
        var pp = project(pin.x, pin.y, pin.z, w, h);
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 10, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.28)';
        ctx.fill();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.fillStyle = '#fda4af';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillText('P' + (idx + 1), pp.x + 12, pp.y - 6);
      });

      // Post-Disposition Actual Defect Target Rings
      if (revealDefects && currentUnit && currentUnit.defects) {
        var pulseR = 16 + Math.sin(pulsePhase) * 3.5;
        currentUnit.defects.forEach(function (d, idx) {
          var dp = project(d.worldPos.x, d.worldPos.y, d.worldPos.z, w, h);
          ctx.beginPath();
          ctx.arc(dp.x, dp.y, pulseR, 0, Math.PI * 2);
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.4;
          ctx.setLineDash([5, 3]);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = '#fbbf24';
          ctx.font = 'bold 12px system-ui, sans-serif';
          ctx.fillText('#' + (idx + 1) + ' ' + d.shortName, dp.x + 18, dp.y + 4);
        });
      }

      // Selectable Optical Reticle & Calibrated Scale Caliper
      if (cam.showReticle && cam.reticleMode !== 'off') {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
        ctx.lineWidth = 1;
        if (cam.reticleMode === 'ball_gauge') {
          var pxPerD = (Math.min(w, h) / 310) * (cam.mag / 30) * 2.5;
          [2, 3, 5].forEach(function (dMult, idx) {
            var rr = Math.max(4, pxPerD * dMult * 0.5);
            ctx.beginPath();
            ctx.arc(w * 0.5, h * 0.5, rr, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
            ctx.font = 'bold 9px system-ui, sans-serif';
            ctx.fillText(dMult + 'D', w * 0.5 + rr + 3, h * 0.5 - 2 + idx * 9);
          });
          ctx.beginPath();
          ctx.moveTo(w * 0.5 - 24, h * 0.5); ctx.lineTo(w * 0.5 + 24, h * 0.5);
          ctx.moveTo(w * 0.5, h * 0.5 - 24); ctx.lineTo(w * 0.5, h * 0.5 + 24);
          ctx.stroke();
        } else if (cam.reticleMode === 'pitch_grid') {
          var step = Math.max(18, Math.round(28 * (cam.mag / 30)));
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
          ctx.beginPath();
          for (var gx = (w * 0.5) % step; gx < w; gx += step) {
            ctx.moveTo(gx, 0); ctx.lineTo(gx, h);
          }
          for (var gy = (h * 0.5) % step; gy < h; gy += step) {
            ctx.moveTo(0, gy); ctx.lineTo(w, gy);
          }
          ctx.stroke();
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
          ctx.beginPath();
          ctx.moveTo(w * 0.5 - 14, h * 0.5); ctx.lineTo(w * 0.5 + 14, h * 0.5);
          ctx.moveTo(w * 0.5, h * 0.5 - 14); ctx.lineTo(w * 0.5, h * 0.5 + 14);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(w * 0.5 - 22, h * 0.5);
          ctx.lineTo(w * 0.5 + 22, h * 0.5);
          ctx.moveTo(w * 0.5, h * 0.5 - 22);
          ctx.lineTo(w * 0.5, h * 0.5 + 22);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(w * 0.5, h * 0.5, 42, 0, Math.PI * 2);
          ctx.stroke();
        }

        var barPx = 76;
        var milVal = (30 / cam.mag * 10).toFixed(1).replace(/\.0$/, '');
        var umVal = Math.round(Number(milVal) * 25.4);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
        ctx.fillRect(14, h - 42, 168, 28);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(24, h - 22);
        ctx.lineTo(24 + barPx, h - 22);
        ctx.moveTo(24, h - 26);
        ctx.lineTo(24, h - 18);
        ctx.moveTo(24 + barPx, h - 26);
        ctx.lineTo(24 + barPx, h - 18);
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillText(milVal + ' mil (' + umVal + ' µm)', 24 + barPx + 8, h - 18);
      }

      // Darkfield Oblique Specular Star Glints on high-reflectance defects
      if (cam.lightMode === 'darkfield' && currentUnit && !cam.showPristinePeek && currentUnit.defects) {
        currentUnit.defects.forEach(function (d) {
          if (d.id === 'crystal_blank_chip' || d.id === 'metal_scratch' || d.id === 'metal_bridging') {
            var gp = project(d.worldPos.x, d.worldPos.y, d.worldPos.z + 1.2, w, h);
            drawStarGlint(ctx, gp.x, gp.y, 10, 0.85);
          }
        });
      }

      // Z-Axis Manual Focus Plane Depth Cue & Indicator Bar
      if (!cam.autoFocus) {
        var defFocusDiff = Math.abs(cam.focusZ - 14);
        if (defFocusDiff > 8) {
          ctx.fillStyle = 'rgba(2, 6, 23, ' + Math.min(0.28, (defFocusDiff - 8) * 0.012).toFixed(2) + ')';
          ctx.fillRect(0, 0, w, h);
        }
        var fx = w - 28;
        var fyTop = 58;
        var fyBot = h - 110;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
        ctx.fillRect(fx - 12, fyTop - 16, 28, (fyBot - fyTop) + 32);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(fx, fyTop); ctx.lineTo(fx, fyBot);
        ctx.stroke();
        var knobY = fyBot - (clamp(cam.focusZ, 0, 36) / 36) * (fyBot - fyTop);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(fx - 8, knobY - 3, 16, 6);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.fillText('Z:' + Math.round(cam.focusZ), fx - 10, fyBot + 12);
      }

      if (cam.showPristinePeek) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.88)';
        ctx.fillRect(14, 14, 214, 26);
        ctx.fillStyle = '#022c22';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillText('PRISTINE BASELINE PEEK ACTIVE', 24, 31);
      }

      // 3D Anatomy Callouts with 2D Bounding-Box Anti-Collision Engine
      if (cam.showLabels && cam.mag <= 95 && currentUnit && typeof Data.getCommodityAnatomy === 'function') {
        var anatomy = Data.getCommodityAnatomy(currentUnit.commodityId, currentUnit.hybridConfigId);
        ctx.font = '600 10px system-ui, sans-serif';
        var placed = [];
        anatomy.forEach(function (item, idx) {
          var ap = project(item.x, item.y, item.z, w, h);
          if (ap.x < 18 || ap.x > w - 18 || ap.y < 18 || ap.y > h - 18) return;
          var dirX = ap.x < w * 0.5 ? -1 : 1;
          var dirY = (idx % 2 === 0) ? -14 : 14;
          var lx = ap.x + dirX * 16;
          var ly = ap.y + dirY;
          var tw = Math.ceil(ctx.measureText(item.label).width) + 10;
          var bx = clamp(dirX < 0 ? (lx - tw) : lx, 12, w - tw - 12);
          var by = clamp(ly - 8, 12, h - 54);
          placed.push({ item: item, ap: ap, bx: bx, by: by, tw: tw, bh: 15, dirX: dirX });
        });

        // Iterative vertical repulsion pass so no two callout pills overlap
        placed.sort(function (a, b) { return a.by - b.by; });
        for (var pass = 0; pass < 3; pass += 1) {
          for (var i = 0; i < placed.length; i += 1) {
            for (var j = i + 1; j < placed.length; j += 1) {
              var a = placed[i];
              var b = placed[j];
              var horizOverlap = !(a.bx + a.tw + 6 < b.bx || b.bx + b.tw + 6 < a.bx);
              if (horizOverlap && Math.abs(a.by - b.by) < 18) {
                var push = (18 - Math.abs(a.by - b.by)) * 0.5 + 1;
                a.by = clamp(a.by - push, 12, h - 56);
                b.by = clamp(b.by + push, 12, h - 56);
              }
            }
          }
        }

        placed.forEach(function (p) {
          var anchorX = p.dirX < 0 ? (p.bx + p.tw) : p.bx;
          var anchorY = p.by + p.bh * 0.5;
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.ap.x, p.ap.y);
          ctx.lineTo(anchorX, anchorY);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(p.ap.x, p.ap.y, 2.3, 0, Math.PI * 2);
          ctx.fillStyle = '#38bdf8';
          ctx.fill();

          ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
          ctx.fillRect(p.bx, p.by, p.tw, p.bh);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
          ctx.lineWidth = 0.8;
          ctx.strokeRect(p.bx, p.by, p.tw, p.bh);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(p.item.label, p.bx + 5, p.by + 10.5);
        });
      }

      // Corner 2D Package Minimap when zoomed to 60x-200x
      if (cam.mag >= 60 && currentUnit) {
        var mw = 118, mh = 86;
        var mx0 = w - mw - 14, my0 = h - mh - 14;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.84)';
        ctx.fillRect(mx0, my0, mw, mh);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1;
        ctx.strokeRect(mx0, my0, mw, mh);
        var mcx = mx0 + mw * 0.5;
        var mcy = my0 + mh * 0.5 + 3;
        var msc = 0.31;
        // Package outline & die/quartz schematic
        ctx.strokeStyle = '#ca8a04';
        ctx.strokeRect(mcx - 122 * msc, mcy - 102 * msc, 244 * msc, 204 * msc);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.fillRect(mcx - 48 * msc, mcy - 48 * msc, 96 * msc, 96 * msc);
        // Current camera viewport box
        var vw = (180 / (cam.mag / 30)) * msc;
        var vh = (120 / (cam.mag / 30)) * msc;
        var vcx = mcx - cam.panX * msc;
        var vcy = mcy - cam.panY * msc;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(vcx - vw * 0.5, vcy - vh * 0.5, vw, vh);
        // Dropped pin markers
        userPins.forEach(function (pin) {
          ctx.fillStyle = '#f43f5e';
          ctx.fillRect(mcx + pin.x * msc - 2, mcy + pin.y * msc - 2, 4, 4);
        });
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 8.5px system-ui, sans-serif';
        ctx.fillText('STAGE MAP', mx0 + 6, my0 + 11);
      }

      // Live 3D Caliper Measurement Overlay (in mil & µm)
      if (caliperPts.length > 0) {
        var cp1 = project(caliperPts[0].x, caliperPts[0].y, caliperPts[0].z, w, h);
        ctx.beginPath();
        ctx.arc(cp1.x, cp1.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
        if (caliperPts.length > 1) {
          var cp2 = project(caliperPts[1].x, caliperPts[1].y, caliperPts[1].z, w, h);
          ctx.beginPath();
          ctx.moveTo(cp1.x, cp1.y);
          ctx.lineTo(cp2.x, cp2.y);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(cp2.x, cp2.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#38bdf8';
          ctx.fill();
          var wxDist = Math.hypot(caliperPts[1].x - caliperPts[0].x, caliperPts[1].y - caliperPts[0].y);
          var milDist = (wxDist * 0.42).toFixed(1);
          var umDist = Math.round(Number(milDist) * 25.4);
          var mx = (cp1.x + cp2.x) * 0.5;
          var my = (cp1.y + cp2.y) * 0.5 - 10;
          var label = milDist + ' mil (' + umDist + ' µm)';
          ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
          ctx.fillRect(mx - 58, my - 13, 116, 18);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1;
          ctx.strokeRect(mx - 58, my - 13, 116, 18);
          ctx.fillStyle = '#38bdf8';
          ctx.font = 'bold 10.5px system-ui, sans-serif';
          ctx.fillText(label, mx - 50, my);
        }
      }

      // Floating Score / Bonus Popups
      for (var pi = popups.length - 1; pi >= 0; pi -= 1) {
        var pop = popups[pi];
        ctx.save();
        ctx.globalAlpha = clamp(pop.life, 0, 1);
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.fillStyle = pop.color || '#34d399';
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      // Subtle Binocular Optical Vignette
      var vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.36, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
      vig.addColorStop(0, 'rgba(2, 6, 23, 0)');
      vig.addColorStop(1, 'rgba(2, 6, 23, 0.38)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    function renderScenePass(ctx, forcePristine) {
      var prevPeek = cam.showPristinePeek;
      if (forcePristine) cam.showPristinePeek = true;
      var bgGrad = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      bgGrad.addColorStop(0, '#070b14');
      bgGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      if (currentUnit) {
        var dMap = getActiveDefectsMap();
        if (currentUnit.commodityId === 'hybrid') renderHybrid(ctx, LOGICAL_W, LOGICAL_H, dMap);
        else if (currentUnit.commodityId === 'oscillator') renderOscillator(ctx, LOGICAL_W, LOGICAL_H, dMap);
        else if (currentUnit.commodityId === 'discrete') renderDiscrete(ctx, LOGICAL_W, LOGICAL_H, dMap);
        else renderMonolithic(ctx, LOGICAL_W, LOGICAL_H, dMap);
      }

      drawLightingAndReticle(ctx, LOGICAL_W, LOGICAL_H);
      cam.showPristinePeek = prevPeek;
    }

    function drawLoupeOverlay(ctx, dpr) {
      if (!cam.loupeEnabled || !mousePos || typeof document === 'undefined') return;
      var r = 74;
      var lx = clamp(mousePos.x, 12, LOGICAL_W - 12);
      var ly = clamp(mousePos.y, 12, LOGICAL_H - 12);
      var zoom = 2.5;
      var srcW = (r * 2) / zoom;
      var srcH = (r * 2) / zoom;
      var sx = clamp(lx - srcW * 0.5, 0, LOGICAL_W - srcW);
      var sy = clamp(ly - srcH * 0.5, 0, LOGICAL_H - srcH);

      // Copy from backing store to a temporary offscreen buffer to avoid self-copy artifacts
      if (!loupeBuf) loupeBuf = document.createElement('canvas');
      if (loupeBuf.width !== canvas.width || loupeBuf.height !== canvas.height) {
        loupeBuf.width = canvas.width;
        loupeBuf.height = canvas.height;
      }
      var lCtx = loupeBuf.getContext('2d');
      if (lCtx) {
        lCtx.clearRect(0, 0, loupeBuf.width, loupeBuf.height);
        lCtx.drawImage(canvas, 0, 0);
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#070b14';
      ctx.fillRect(lx - r, ly - r, r * 2, r * 2);
      if (lCtx) {
        ctx.drawImage(loupeBuf, sx * dpr, sy * dpr, srcW * dpr, srcH * dpr, lx - r, ly - r, r * 2, r * 2);
      }
      // Fine optical reticle inside loupe
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(lx - 14, ly); ctx.lineTo(lx + 14, ly);
      ctx.moveTo(lx, ly - 14); ctx.lineTo(lx, ly + 14);
      ctx.stroke();
      ctx.restore();

      // Brushed metallic loupe bezel + badge
      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.85)';
      ctx.fillRect(lx - 32, ly + r - 18, 64, 15);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9.5px system-ui, sans-serif';
      ctx.fillText('2.5× LOUPE', lx - 26, ly + r - 7);
      ctx.restore();
    }

    function drawFrame() {
      if (!canvas) return;
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      var dpr = (root && root.devicePixelRatio) ? Math.min(2, root.devicePixelRatio) : 1;
      var targetW = Math.round(LOGICAL_W * dpr);
      var targetH = Math.round(LOGICAL_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

      if (cam.compareSplit && currentUnit) {
        var splitX = Math.round(clamp(cam.splitRatio, 0.1, 0.9) * LOGICAL_W);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, LOGICAL_H);
        ctx.clip();
        renderScenePass(ctx, false);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, 0, LOGICAL_W - splitX, LOGICAL_H);
        ctx.clip();
        renderScenePass(ctx, true);
        ctx.restore();

        // Comparator divider line + handle + top badges
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, LOGICAL_H);
        ctx.stroke();

        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(splitX - 18, LOGICAL_H * 0.5 - 12, 36, 24);
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(splitX - 18, LOGICAL_H * 0.5 - 12, 36, 24);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.fillText('◀ | ▶', splitX - 14, LOGICAL_H * 0.5 + 4);

        ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
        ctx.fillRect(14, 14, 128, 22);
        ctx.fillStyle = '#fb7185';
        ctx.font = 'bold 10.5px system-ui, sans-serif';
        ctx.fillText('UNIT UNDER TEST', 22, 29);

        ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
        ctx.fillRect(LOGICAL_W - 166, 14, 152, 22);
        ctx.fillStyle = '#34d399';
        ctx.fillText('PRISTINE GOLDEN REF', LOGICAL_W - 158, 29);
      } else {
        renderScenePass(ctx, false);
      }

      drawLoupeOverlay(ctx, dpr);
      ctx.restore();
    }

    function tickAnimation() {
      pulsePhase = (pulsePhase + 0.08) % (Math.PI * 2);
      if (cam.lightSweep) {
        cam.lightAngleDeg = (cam.lightAngleDeg + 1.8) % 360;
        if (typeof document !== 'undefined') {
          var sl = document.getElementById('p3dLightAngleSlider');
          if (sl) sl.value = String(Math.round(cam.lightAngleDeg));
        }
      }
      if (animTarget) {
        cam.yawDeg += (animTarget.yawDeg - cam.yawDeg) * 0.18;
        cam.tiltDeg += (animTarget.tiltDeg - cam.tiltDeg) * 0.18;
        cam.panX += (animTarget.panX - cam.panX) * 0.18;
        cam.panY += (animTarget.panY - cam.panY) * 0.18;
        cam.mag += (animTarget.mag - cam.mag) * 0.18;
        if (Math.abs(animTarget.mag - cam.mag) < 0.4 && Math.abs(animTarget.tiltDeg - cam.tiltDeg) < 0.3 && Math.abs(animTarget.panX - cam.panX) < 0.4) {
          cam.yawDeg = animTarget.yawDeg;
          cam.tiltDeg = animTarget.tiltDeg;
          cam.panX = animTarget.panX;
          cam.panY = animTarget.panY;
          cam.mag = animTarget.mag;
          animTarget = null;
        }
      }
      for (var pi = popups.length - 1; pi >= 0; pi -= 1) {
        popups[pi].y -= 0.7;
        popups[pi].life -= 0.02;
        if (popups[pi].life <= 0) popups.splice(pi, 1);
      }
      drawFrame();
      if ((animTarget || revealDefects || popups.length > 0 || cam.lightSweep) && root && typeof root.requestAnimationFrame === 'function') {
        root.requestAnimationFrame(tickAnimation);
      }
    }

    return {
      cam: cam,
      LOGICAL_W: LOGICAL_W,
      LOGICAL_H: LOGICAL_H,
      setUnit: function (unit) {
        currentUnit = unit;
        userPins = [];
        caliperPts = [];
        revealDefects = false;
        cam.showPristinePeek = false;
        drawFrame();
      },
      setPins: function (pins) {
        userPins = pins || [];
        drawFrame();
      },
      setCaliper: function (pts) {
        caliperPts = pts || [];
        drawFrame();
      },
      setMousePos: function (pt) {
        mousePos = pt || null;
        if (cam.loupeEnabled) drawFrame();
      },
      setLightSweep: function (flag) {
        cam.lightSweep = Boolean(flag);
        if (cam.lightSweep && root && typeof root.requestAnimationFrame === 'function') {
          root.requestAnimationFrame(tickAnimation);
        } else {
          drawFrame();
        }
      },
      cancelAnim: function () {
        animTarget = null;
      },
      spawnPopup: function (text, color) {
        popups.push({ text: text, color: color || '#34d399', x: LOGICAL_W * 0.5 - 64, y: LOGICAL_H * 0.44, life: 1.0 });
        if (root && typeof root.requestAnimationFrame === 'function') {
          root.requestAnimationFrame(tickAnimation);
        } else {
          drawFrame();
        }
      },
      setRevealDefects: function (flag) {
        revealDefects = Boolean(flag);
        drawFrame();
        if (revealDefects && root && typeof root.requestAnimationFrame === 'function') {
          root.requestAnimationFrame(tickAnimation);
        }
      },
      focusOn: function (worldPos, targetMag, targetTilt) {
        var wp = worldPos || { x: 0, y: 0, z: 10 };
        var cy = Math.cos(degToRad(cam.yawDeg));
        var sy = Math.sin(degToRad(cam.yawDeg));
        var rx = wp.x * cy - wp.y * sy;
        var ry = wp.x * sy + wp.y * cy;
        var tilt = targetTilt !== undefined ? targetTilt : cam.tiltDeg;
        var ct = Math.cos(degToRad(tilt));
        var st = Math.sin(degToRad(tilt));
        var py = ry * ct - wp.z * st;
        animTarget = {
          yawDeg: cam.yawDeg,
          tiltDeg: clamp(tilt, 0, 70),
          panX: -rx,
          panY: -py,
          mag: clamp(targetMag || 60, 10, 200)
        };
        if (root && typeof root.requestAnimationFrame === 'function') {
          root.requestAnimationFrame(tickAnimation);
        } else {
          cam.tiltDeg = animTarget.tiltDeg;
          cam.panX = animTarget.panX;
          cam.panY = animTarget.panY;
          cam.mag = animTarget.mag;
          animTarget = null;
          drawFrame();
        }
      },
      resetView: function () {
        animTarget = { yawDeg: -22, tiltDeg: 32, panX: 0, panY: 0, mag: 30 };
        if (root && typeof root.requestAnimationFrame === 'function') {
          root.requestAnimationFrame(tickAnimation);
        } else {
          Object.assign(cam, animTarget);
          animTarget = null;
          drawFrame();
        }
      },
      screenToWorldZ: function (sx, sy, targetZ) {
        return screenToWorldZ(sx, sy, targetZ, LOGICAL_W, LOGICAL_H);
      },
      drawFrame: drawFrame
    };
  }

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
      if (renderer) {
        renderer.setUnit(session.unit);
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
        var url = canvasEl.toDataURL('image/png');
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

    dock.appendChild(el('p', 'p3d-controls-hint', 'Controls: Drag Orbit · Shift+Drag Pan · Scroll/1–5 Zoom · T/O/L Tilt · (P) Pin · (M) Caliper · (A) Labels · (Z) Loupe · (C) Split Compare'));
    stageCol.appendChild(dock);

    layout.appendChild(stageCol);
    layout.appendChild(consoleCol);
    container.appendChild(layout);

    renderer = createPrecap3dRenderer(canvasEl);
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
      renderer.setMousePos({ x: sx, y: sy });
    });

    canvasEl.addEventListener('mouseleave', function () {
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
          session.caliperPts.push(wp);
          renderer.setCaliper(session.caliperPts);
          playCleanroomSfx('pin', simState.soundEnabled);
        } else if (session.pinMode || e.shiftKey) {
          session.pins.push(wp);
          renderer.setPins(session.pins);
          playCleanroomSfx('pin', simState.soundEnabled);
          renderConsole();
        }
      }
    });

    canvasEl.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (!renderer) return;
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
        var magMap = { '1': 10, '2': 30, '3': 60, '4': 100, '5': 200 };
        if (magMap[k]) {
          renderer.cam.mag = magMap[k];
          renderer.drawFrame();
          updateHudBar();
          checkScanDiscipline();
        } else if (k === 't') {
          renderer.cam.tiltDeg = 0; renderer.cam.yawDeg = 0; renderer.drawFrame(); updateHudBar(); checkScanDiscipline();
        } else if (k === 'o') {
          renderer.cam.tiltDeg = 45; renderer.cam.yawDeg = -25; renderer.drawFrame(); updateHudBar(); checkScanDiscipline();
        } else if (k === 'l') {
          renderer.cam.tiltDeg = 65; renderer.cam.yawDeg = -18; renderer.drawFrame(); updateHudBar(); checkScanDiscipline();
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
          var launchBtn = el('button', 'p3d-codex-launch', '🔬 Load in 3D →');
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
