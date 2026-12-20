/*
 * DLA MilSpec Finder — Live 3D Real-Time X-Ray & CT Laminography Renderer & UI
 * True Beer-Lambert multiplicative attenuation buffer, volumetric cylindrical/toroidal/slab primitives,
 * procedural FR-4 weave / solder mottle / sintered Ta textures, microfocus penumbra PSF,
 * Window/Level contrast & brightness LUTs, live attenuation densitometer SVG,
 * and ultra-high-fidelity 3D models across 7 EEE commodities & 35 inspection modes.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var dataApi = root.Xray3dData || (typeof require === 'function' ? require('./xray-3d-data.js') : null);
  var api = factory(root, dataApi);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Xray3dEngine = api;
  }
}(function (root, Data) {
  'use strict';

  var LOGICAL_W = 820;
  var LOGICAL_H = 500;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function degToRad(d) {
    return (d * Math.PI) / 180;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function svgEl(tag, attrs) {
    var n = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
    }
    return n;
  }

  function attenGray(trans01, opacityScale) {
    var op = opacityScale !== undefined ? opacityScale : 1.0;
    var eff = 1 - (1 - clamp(trans01, 0.03, 0.995)) * clamp(op, 0.03, 1.0);
    var g = Math.round(clamp(eff, 0.03, 0.995) * 255);
    return 'rgb(' + g + ',' + g + ',' + g + ')';
  }

  // Fast 256-entry RGB Radiographic LUTs
  var LUT_CACHE = {};
  function getLut(palette) {
    if (LUT_CACHE[palette]) return LUT_CACHE[palette];
    var lut = new Uint8ClampedArray(256 * 3);
    for (var i = 0; i < 256; i += 1) {
      var t = i / 255; // 1 = unattenuated air, 0 = ultra-dense metal
      var r, g, b;
      if (palette === 'inverted') {
        var d = 1 - t;
        var c = Math.pow(d, 0.86);
        r = Math.round(8 + c * 238);
        g = Math.round(12 + c * 240);
        b = Math.round(20 + c * 235);
      } else if (palette === 'thermal') {
        var x = 1 - t;
        if (x < 0.28) {
          var u1 = x / 0.28;
          r = Math.round(10 + u1 * 38);
          g = Math.round(16 + u1 * 48);
          b = Math.round(48 + u1 * 155);
        } else if (x < 0.58) {
          var u2 = (x - 0.28) / 0.30;
          r = Math.round(48 + u2 * 158);
          g = Math.round(64 - u2 * 22);
          b = Math.round(203 - u2 * 85);
        } else if (x < 0.85) {
          var u3 = (x - 0.58) / 0.27;
          r = Math.round(206 + u3 * 49);
          g = Math.round(42 + u3 * 145);
          b = Math.round(118 - u3 * 98);
        } else {
          var u4 = (x - 0.85) / 0.15;
          r = 255;
          g = Math.round(187 + u4 * 68);
          b = Math.round(20 + u4 * 220);
        }
      } else if (palette === 'emboss') {
        var s = 1 / (1 + Math.exp(-(t - 0.50) * 7.2));
        var v = Math.round(clamp(s, 0, 1) * 250);
        r = v;
        g = Math.min(255, v + 5);
        b = Math.min(255, v + 12);
      } else {
        // Silver-Halide / CsI Digital Detector Film
        var f = Math.pow(t, 0.92) * 247;
        r = Math.round(clamp(f * 0.96, 6, 248));
        g = Math.round(clamp(f * 0.99, 8, 251));
        b = Math.round(clamp(f * 1.03 + 3, 12, 255));
      }
      lut[i * 3] = r;
      lut[i * 3 + 1] = g;
      lut[i * 3 + 2] = b;
    }
    LUT_CACHE[palette] = lut;
    return lut;
  }

  // Procedural Seeded Material Micro-Textures
  var grainPattern = null;
  var fr4WeavePattern = null;
  var solderMottlePattern = null;
  var taSinterPattern = null;

  function getGrainPattern(ctx) {
    if (grainPattern) return grainPattern;
    if (typeof document === 'undefined') return null;
    try {
      var c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      var g = c.getContext('2d');
      var img = g.createImageData(128, 128);
      var seed = 8832012;
      for (var i = 0; i < img.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var v = 230 + ((seed >>> 24) % 25);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      grainPattern = ctx.createPattern(c, 'repeat');
    } catch (e) { /* ignore */ }
    return grainPattern;
  }

  function getFr4WeavePattern(ctx) {
    if (fr4WeavePattern) return fr4WeavePattern;
    if (typeof document === 'undefined') return null;
    try {
      var c = document.createElement('canvas');
      c.width = 12; c.height = 12;
      var g = c.getContext('2d');
      g.fillStyle = 'rgb(248,248,248)';
      g.fillRect(0, 0, 12, 12);
      g.fillStyle = 'rgba(190,190,190,0.22)';
      g.fillRect(0, 1, 12, 2);
      g.fillRect(0, 7, 12, 2);
      g.fillStyle = 'rgba(182,182,182,0.22)';
      g.fillRect(1, 0, 2, 12);
      g.fillRect(7, 0, 2, 12);
      fr4WeavePattern = ctx.createPattern(c, 'repeat');
    } catch (e) { /* ignore */ }
    return fr4WeavePattern;
  }

  function getSolderMottlePattern(ctx) {
    if (solderMottlePattern) return solderMottlePattern;
    if (typeof document === 'undefined') return null;
    try {
      var c = document.createElement('canvas');
      c.width = 96; c.height = 96;
      var g = c.getContext('2d');
      g.fillStyle = 'rgb(242,242,242)';
      g.fillRect(0, 0, 96, 96);
      var seed = 70952026;
      for (var i = 0; i < 75; i += 1) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var x = (seed >>> 16) % 96;
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var y = (seed >>> 16) % 96;
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var r = 4 + ((seed >>> 20) % 10);
        var bright = (i % 3 === 0) ? 255 : 210;
        var grd = g.createRadialGradient(x, y, 0.5, x, y, r);
        grd.addColorStop(0, 'rgba(' + bright + ',' + bright + ',' + bright + ',0.35)');
        grd.addColorStop(1, 'rgba(242,242,242,0)');
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
      solderMottlePattern = ctx.createPattern(c, 'repeat');
    } catch (e) { /* ignore */ }
    return solderMottlePattern;
  }

  function getTaSinterPattern(ctx) {
    if (taSinterPattern) return taSinterPattern;
    if (typeof document === 'undefined') return null;
    try {
      var c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      var g = c.getContext('2d');
      var img = g.createImageData(64, 64);
      var seed = 5536500;
      for (var i = 0; i < img.data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        var v = 212 + ((seed >>> 24) % 42);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      taSinterPattern = ctx.createPattern(c, 'repeat');
    } catch (e) { /* ignore */ }
    return taSinterPattern;
  }

  function createProjector(yawDeg, tiltDeg, zoom) {
    var cy = Math.cos(degToRad(yawDeg));
    var sy = Math.sin(degToRad(yawDeg));
    var pitchRad = degToRad(90 - clamp(tiltDeg, 0, 75));
    var cp = Math.cos(pitchRad);
    var sp = Math.sin(pitchRad);
    var dist = 560;
    var scale = 510 * zoom;
    return function project(x, y, z) {
      var rx = x * cy - z * sy;
      var rz1 = x * sy + z * cy;
      var ry = y * cp + rz1 * sp;
      var rz = -y * sp + rz1 * cp;
      var f = scale / Math.max(100, dist + rz);
      return {
        x: LOGICAL_W * 0.5 + rx * f,
        y: LOGICAL_H * 0.52 - ry * f,
        depth: rz,
        f: f
      };
    };
  }

  // Smooth Volumetric Beer-Lambert Slab (supports rounded corners & clipped micro-texture)
  function mulSlab(ctx, proj, x0, x1, y0, y1, z0, z1, trans, opScale, opts) {
    var o = opts || {};
    var r = o.radius || 0;
    var slices = o.slices || 10;
    var op = (opScale !== undefined ? opScale : 1.0) / slices;
    var fill = attenGray(trans, clamp(op * 2.15, 0.04, 0.92));

    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    for (var s = 0; s < slices; s += 1) {
      var y = slices === 1 ? (y0 + y1) * 0.5 : y0 + ((y1 - y0) * s) / (slices - 1);
      var pts;
      if (r > 0) {
        var rr = Math.min(r, Math.abs(x1 - x0) * 0.35, Math.abs(z1 - z0) * 0.35);
        pts = [
          proj(x0 + rr, y, z0), proj(x1 - rr, y, z0),
          proj(x1, y, z0 + rr), proj(x1, y, z1 - rr),
          proj(x1 - rr, y, z1), proj(x0 + rr, y, z1),
          proj(x0, y, z1 - rr), proj(x0, y, z0 + rr)
        ];
      } else {
        pts = [proj(x0, y, z0), proj(x1, y, z0), proj(x1, y, z1), proj(x0, y, z1)];
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (o.edgeDarken && s === 0) {
        ctx.strokeStyle = attenGray(trans * 0.85, clamp(opScale * 0.4, 0.08, 0.7));
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      if (o.texturePattern && s === slices - 1) {
        ctx.save();
        ctx.clip();
        ctx.globalAlpha = o.textureAlpha || 0.75;
        ctx.fillStyle = o.texturePattern;
        ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function mulTaperQuad(ctx, proj, p0, p1, p2, p3, trans, opScale) {
    var a = proj(p0[0], p0[1], p0[2]);
    var b = proj(p1[0], p1[1], p1[2]);
    var c = proj(p2[0], p2[1], p2[2]);
    var d = proj(p3[0], p3[1], p3[2]);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = attenGray(trans, opScale);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function mulSphere(ctx, cx, cy, rx, ry, transCenter, opScale) {
    var rMax = Math.max(rx, ry, 2);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    var grad = ctx.createRadialGradient(cx, cy, rMax * 0.06, cx, cy, rMax);
    grad.addColorStop(0, attenGray(transCenter, opScale));
    grad.addColorStop(0.58, attenGray(Math.min(0.96, transCenter * 1.38), opScale));
    grad.addColorStop(0.88, attenGray(Math.min(0.97, transCenter * 1.85), opScale * 0.78));
    grad.addColorStop(1, 'rgb(255,255,255)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Volumetric Solid Cylinder along Y-axis
  function mulCylinder(ctx, proj, cx, zc, y0, y1, radius, trans, opScale, slices) {
    var n = slices || 7;
    var op = (opScale !== undefined ? opScale : 1.0) / n;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    for (var s = 0; s < n; s += 1) {
      var y = y0 + ((y1 - y0) * s) / Math.max(1, n - 1);
      var pC = proj(cx, y, zc);
      var pE = proj(cx + radius, y, zc);
      var pN = proj(cx, y, zc + radius);
      var rx = Math.max(2, Math.hypot(pE.x - pC.x, pE.y - pC.y));
      var ry = Math.max(1.5, Math.hypot(pN.x - pC.x, pN.y - pC.y));
      var grad = ctx.createRadialGradient(pC.x, pC.y, rx * 0.1, pC.x, pC.y, Math.max(rx, ry));
      grad.addColorStop(0, attenGray(trans, op * 2.2));
      grad.addColorStop(0.82, attenGray(Math.min(0.96, trans * 1.25), op * 2.0));
      grad.addColorStop(1, 'rgb(255,255,255)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(pC.x, pC.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Volumetric Hollow Cylinder along Y-axis (bright inner bore, dark copper/glass wall annulus)
  function mulHollowCylinder(ctx, proj, cx, zc, y0, y1, rOut, rIn, transWall, opScale, slices) {
    var n = slices || 7;
    var op = (opScale !== undefined ? opScale : 1.0) / n;
    var wallColor = attenGray(transWall, clamp(op * 2.4, 0.12, 0.95));
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.strokeStyle = wallColor;
    for (var s = 0; s < n; s += 1) {
      var y = y0 + ((y1 - y0) * s) / Math.max(1, n - 1);
      var pC = proj(cx, y, zc);
      var rMid = (rOut + rIn) * 0.5;
      var pE = proj(cx + rMid, y, zc);
      var pN = proj(cx, y, zc + rMid);
      var rx = Math.max(2, Math.hypot(pE.x - pC.x, pE.y - pC.y));
      var ry = Math.max(1.5, Math.hypot(pN.x - pC.x, pN.y - pC.y));
      ctx.lineWidth = Math.max(1.6, (rOut - rIn) * pC.f);
      ctx.beginPath();
      ctx.ellipse(pC.x, pC.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Volumetric Hollow Tube along X-axis (for axial glass diodes)
  function mulHollowTubeX(ctx, proj, x0, x1, radius, transWall, opScale) {
    var pTop0 = proj(x0, radius, 0), pTop1 = proj(x1, radius, 0);
    var pBot0 = proj(x0, -radius, 0), pBot1 = proj(x1, -radius, 0);
    var pB0 = proj(x0, 0, radius), pB1 = proj(x1, 0, radius);
    var pF0 = proj(x0, 0, -radius), pF1 = proj(x1, 0, -radius);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.strokeStyle = attenGray(transWall, opScale);
    ctx.lineWidth = 3.2 * pTop0.f;
    ctx.lineCap = 'round';
    [[pTop0, pTop1], [pBot0, pBot1], [pB0, pB1], [pF0, pF1]].forEach(function (pair) {
      ctx.beginPath();
      ctx.moveTo(pair[0].x, pair[0].y);
      ctx.lineTo(pair[1].x, pair[1].y);
      ctx.stroke();
    });
    ctx.restore();
  }

  // Volumetric Toroid Core with tangential wall darkening
  function mulTorus(ctx, proj, rMajor, rTube, y0, y1, trans, opScale, slices) {
    var n = slices || 6;
    var op = (opScale !== undefined ? opScale : 1.0) / n;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.strokeStyle = attenGray(trans, clamp(op * 2.15, 0.14, 0.92));
    for (var s = 0; s < n; s += 1) {
      var u = s / Math.max(1, n - 1);
      var y = y0 + (y1 - y0) * u;
      var dy = (u - 0.5) * 2;
      var wScale = Math.sqrt(Math.max(0.18, 1 - dy * dy * 0.72));
      ctx.lineWidth = Math.max(4, rTube * 2 * wScale * proj(0, y, 0).f);
      ctx.beginPath();
      for (var a = 0; a <= 48; a += 1) {
        var ang = (a / 48) * Math.PI * 2;
        var tp = proj(Math.cos(ang) * rMajor, y, Math.sin(ang) * rMajor);
        if (a === 0) ctx.moveTo(tp.x, tp.y); else ctx.lineTo(tp.x, tp.y);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Realistic organic multi-lobe air void (subtle mottled screen core + soft perimeter falloff)
  function addOrganicVoid(ctx, x, y, rx, ry, rotRad, strength, tier) {
    var rSc = tier ? tier.voidRadiusScale : 1.0;
    var sSc = tier ? tier.voidStrengthScale : 1.0;
    var effRx = Math.max(1.8, rx * rSc);
    var effRy = Math.max(1.6, ry * rSc);
    var st = clamp((strength || 0.85) * sSc, 0.14, 0.96);
    var v = Math.round(st * 218);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    var grad = ctx.createRadialGradient(x, y, 0.5, x, y, Math.max(effRx, effRy, 2));
    grad.addColorStop(0, 'rgb(' + v + ',' + v + ',' + v + ')');
    grad.addColorStop(0.65, 'rgb(' + Math.round(v * 0.68) + ',' + Math.round(v * 0.68) + ',' + Math.round(v * 0.68) + ')');
    grad.addColorStop(0.90, 'rgb(' + Math.round(v * 0.22) + ',' + Math.round(v * 0.22) + ',' + Math.round(v * 0.22) + ')');
    grad.addColorStop(1, 'rgb(0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, effRx, effRy, rotRad || 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle secondary organic lobe so void is non-geometric
    if (effRx > 4) {
      var ox = x + effRx * 0.34 * Math.cos((rotRad || 0) + 0.6);
      var oy = y + effRy * 0.34 * Math.sin((rotRad || 0) + 0.6);
      var grad2 = ctx.createRadialGradient(ox, oy, 0.4, ox, oy, Math.max(effRx * 0.6, effRy * 0.6, 2));
      var v2 = Math.round(v * 0.62);
      grad2.addColorStop(0, 'rgb(' + v2 + ',' + v2 + ',' + v2 + ')');
      grad2.addColorStop(1, 'rgb(0,0,0)');
      ctx.fillStyle = grad2;
      ctx.beginPath();
      ctx.ellipse(ox, oy, effRx * 0.58, effRy * 0.52, (rotRad || 0) - 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function addBranchCrack(ctx, pts, branchPts, widthPx, strength, tier) {
    if (!pts || pts.length < 2) return;
    var wSc = tier ? tier.crackWidthScale : 1.0;
    var sSc = tier ? tier.crackStrengthScale : 1.0;
    var coreW = Math.max(0.75, (widthPx || 2.6) * wSc);
    var v = Math.round(clamp((strength || 0.84) * sSc, 0.14, 0.92) * 215);
    var vHalo = Math.round(v * 0.34);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var tracePath = function (arr) {
      ctx.beginPath();
      ctx.moveTo(arr[0].x, arr[0].y);
      for (var i = 1; i < arr.length; i += 1) {
        var prev = arr[i - 1], cur = arr[i];
        var mx = (prev.x + cur.x) * 0.5 + ((i % 2 === 0) ? 1.8 : -1.8);
        var my = (prev.y + cur.y) * 0.5 + ((i % 2 === 0) ? -1.4 : 1.4);
        ctx.lineTo(mx, my);
        ctx.lineTo(cur.x, cur.y);
      }
    };
    // Soft penumbra halo
    ctx.strokeStyle = 'rgb(' + vHalo + ',' + vHalo + ',' + vHalo + ')';
    ctx.lineWidth = coreW * 2.1;
    tracePath(pts);
    ctx.stroke();
    // Hairline core
    ctx.strokeStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
    ctx.lineWidth = coreW;
    tracePath(pts);
    ctx.stroke();
    if (branchPts && branchPts.length >= 2) {
      ctx.lineWidth = Math.max(0.65, coreW * 0.58);
      ctx.beginPath();
      ctx.moveTo(branchPts[0].x, branchPts[0].y);
      for (var j = 1; j < branchPts.length; j += 1) ctx.lineTo(branchPts[j].x, branchPts[j].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawOverlayMarker(ctx, proj, x, y, z, rWorld, label, showOverlay) {
    if (!showOverlay) return;
    var p = proj(x, y, z);
    ctx.save();
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(10, rWorld * p.f), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (label) {
      ctx.font = '700 10px ui-monospace, monospace';
      var tw = ctx.measureText(label).width;
      var lx = clamp(p.x + 12, 8, LOGICAL_W - tw - 16);
      var ly = clamp(p.y - 12, 42, LOGICAL_H - 16);
      ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
      ctx.fillRect(lx - 4, ly - 11, tw + 8, 15);
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx - 4, ly - 11, tw + 8, 15);
      ctx.fillStyle = '#fda4af';
      ctx.fillText(label, lx, ly);
    }
    ctx.restore();
  }

  function mountXray3dLab(rootEl) {
    if (!rootEl || !Data) return null;

    var comm0 = Data.XRAY_COMMODITIES[0];
    var state = {
      commodityId: comm0.id,
      modeId: comm0.modes[0].id,
      specTier: 'ipc_class3',
      defectIntensity: 'realistic',
      compareMode: false,
      compareSplitPct: 50,
      kv: comm0.recKv,
      ua: 120,
      contrast: 120,
      brightness: 0,
      tiltDeg: 0,
      yawDeg: 0,
      zoom: 1.05,
      ctSliceEnabled: false,
      ctSlicePct: 50,
      palette: 'standard',
      showVoidOverlay: true,
      showProfileLine: true,
      showIqi: false,
      caliperEnabled: false,
      caliperPts: [],
      activeHubTab: 'atlas',
      specFilter: '',
      calcState: {
        jointDiamUm: 450,
        voidDiamsStr: '120, 85, 60',
        sddMm: 600,
        sodMm: 45,
        focalSpotUm: 2.0,
        pitchUm: 127,
        stackMat1: 'fr4',
        stackT1: 1.6,
        stackMat2: 'solder',
        stackT2: 0.45,
        tidKv: 120,
        tidUa: 120,
        tidSod: 45,
        tidSec: 180,
        tidCuMm: 0.5
      },
      profileY: 250,
      lastProfile: [],
      profileStats: { min: 0, max: 100, avg: 50 },
      loupeEnabled: false,
      loupePos: null,
      blindActive: false,
      blindScore: 0,
      blindSolved: 0,
      blindFeedback: '',
      activePreset: 'nadir'
    };

    var canvas = null;
    var ctx = null;
    var offCanvas = null;
    var offCtx = null;
    var cmpCanvas = null;
    var cmpCtx = null;
    var blurCanvas = null;
    var blurCtx = null;
    var kpiHost = null;
    var verdictHost = null;
    var blindHost = null;
    var guideHost = null;
    var profileSvgRef = null;
    var profileStatsRef = null;
    var commSelRef = null;
    var modeSelRef = null;
    var kvSlRef = null;
    var kvValRef = null;
    var tiltSlRef = null;
    var tiltValRef = null;
    var ctSlRef = null;
    var ctValRef = null;
    var conSlRef = null;
    var conValRef = null;
    var briSlRef = null;
    var briValRef = null;
    var autoTuneBtnRef = null;
    var voidBtnRef = null;
    var compareBarRef = null;
    var realismBtnRefs = {};

    function sliceOpacity(zPct) {
      if (!state.ctSliceEnabled) return 1.0;
      var diff = Math.abs(zPct - state.ctSlicePct);
      if (diff <= 16) return 1.0;
      if (diff <= 28) return 0.24;
      return 0.06;
    }

    function ensureOffscreen() {
      if (!offCanvas && typeof document !== 'undefined') {
        offCanvas = document.createElement('canvas');
        offCanvas.width = LOGICAL_W;
        offCanvas.height = LOGICAL_H;
        offCtx = offCanvas.getContext('2d');
        cmpCanvas = document.createElement('canvas');
        cmpCanvas.width = LOGICAL_W;
        cmpCanvas.height = LOGICAL_H;
        cmpCtx = cmpCanvas.getContext('2d');
        blurCanvas = document.createElement('canvas');
        blurCanvas.width = LOGICAL_W;
        blurCanvas.height = LOGICAL_H;
        blurCtx = blurCanvas.getContext('2d');
      }
      return offCtx;
    }

    function renderRadiographBuffer(g, ev, overrideTier, targetCanvas) {
      var comm = ev.commodity;
      var mode = ev.mode;
      var tier = overrideTier || ev.realismTier || Data.getRealismTier(state.defectIntensity);
      var gScale = tier.geometryScale || 0.62;
      var srcCanvas = targetCanvas || offCanvas;
      var proj = createProjector(state.yawDeg, state.tiltDeg, state.zoom);

      // Flood-field X-ray cone-beam illumination (bright center, soft CsI detector vignette)
      var bgGrad = g.createRadialGradient(LOGICAL_W * 0.5, LOGICAL_H * 0.5, 45, LOGICAL_W * 0.5, LOGICAL_H * 0.5, 480);
      bgGrad.addColorStop(0, '#f6f8fc');
      bgGrad.addColorStop(0.74, '#e3e9f2');
      bgGrad.addColorStop(1, '#cad4e2');
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = bgGrad;
      g.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      var tFr4 = Data.computeAttenuation('fr4', 1.6, state.kv);
      var tEmc = Data.computeAttenuation('emc', 1.5, state.kv);
      var tSi = Data.computeAttenuation('silicon', 0.45, state.kv);
      var tCu = Data.computeAttenuation('copper', 0.35, state.kv);
      var tSolder = Data.computeAttenuation('solder', 0.65, state.kv);
      var tGold = Data.computeAttenuation('gold', 0.10, state.kv);
      var tFer = Data.computeAttenuation('ferrite', 3.2, state.kv);
      var tKov = Data.computeAttenuation('kovar', 0.9, state.kv);
      var tCer = Data.computeAttenuation('alumina', 1.8, state.kv);
      var tTa = Data.computeAttenuation('tantalum', 1.6, state.kv);
      var tMlcc = Data.computeAttenuation('batio3', 1.25, state.kv);

      var fr4Pat = getFr4WeavePattern(g);
      var solderPat = getSolderMottlePattern(g);
      var taPat = getTaSinterPattern(g);
      var markers = [];

      if (comm.id === 'bga') {
        // Woven FR-4 PCB + Package Substrate + Central Die Shadow + Dog-Bone Fanout + 6x6 BGA Array
        mulSlab(g, proj, -162, 162, -24, -18, -162, 162, tFr4, 0.36 * sliceOpacity(20), { radius: 8, texturePattern: fr4Pat, textureAlpha: 0.72 });
        mulSlab(g, proj, -138, 138, 18, 24, -138, 138, tFr4, 0.46 * sliceOpacity(75), { radius: 6, texturePattern: fr4Pat, textureAlpha: 0.65, edgeDarken: true });
        mulSlab(g, proj, -56, 56, 22, 26, -56, 56, tSi, 0.48 * sliceOpacity(80), { slices: 2 });

        // Tooling fiducial rings
        [[-144, -144], [144, -144], [-144, 144], [144, 144]].forEach(function (fd) {
          mulHollowCylinder(g, proj, fd[0], fd[1], -22, -18, 7, 3, tCu, 0.78 * sliceOpacity(20), 2);
        });

        // Copper ground hatch & dog-bone fan-out traces + hollow micro-vias
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.strokeStyle = attenGray(tCu, 0.48 * sliceOpacity(24));
        g.lineWidth = 1.5;
        for (var r = 0; r < 6; r += 1) {
          for (var c = 0; c < 6; c += 1) {
            var bx = (c - 2.5) * 42;
            var bz = (r - 2.5) * 42;
            var pPad = proj(bx, -17, bz);
            var pVia = proj(bx + 12, -17, bz + 10);
            g.beginPath(); g.moveTo(pPad.x, pPad.y); g.lineTo(pVia.x, pVia.y); g.stroke();
            mulHollowCylinder(g, proj, bx + 12, bz + 10, -22, -16, 4.2, 1.8, tCu, 0.65 * sliceOpacity(24), 2);
          }
        }
        g.restore();

        var opBall = sliceOpacity(50);
        for (var rr = 0; rr < 6; rr += 1) {
          for (var cc = 0; cc < 6; cc += 1) {
            var xB = (cc - 2.5) * 42;
            var zB = (rr - 2.5) * 42;
            if (mode.id === 'bga_nwo_cold' && rr === 2 && cc === 4) {
              var pEmpty = proj(xB, -16, zB);
              mulSphere(g, pEmpty.x, pEmpty.y, 10.5 * pEmpty.f, 8.5 * pEmpty.f, tCu, 0.62);
              markers.push([xB, 0, zB, 15, 'MISSING BALL']);
              continue;
            }
            var pBot = proj(xB, -16, zB);
            var pMid = proj(xB, 0, zB);
            var pTop = proj(xB, 16, zB);

            // Wetted copper pad ring under ball
            mulSphere(g, pBot.x, pBot.y, 11.5 * pBot.f, 9.5 * pBot.f, tCu, 0.35 * opBall);

            if (mode.id === 'bga_head_in_pillow' && rr === 3 && cc === 2) {
              mulSphere(g, pTop.x, pTop.y, 13.5 * pTop.f, 12.2 * pTop.f, tSolder, opBall);
              mulSphere(g, pBot.x, pBot.y, 13.0 * pBot.f, 5.8 * pBot.f, tSolder * 1.12, opBall * 0.88);
              if (state.tiltDeg >= 35 || state.ctSliceEnabled) {
                addBranchCrack(g, [proj(xB - 10 * gScale, -3, zB), proj(xB + 10 * gScale, -3, zB)], null, 2.3, 0.86, tier);
                markers.push([xB, -3, zB, 17, 'HiP NON-COALESCED']);
              }
            } else {
              var rx = 13.8 * pMid.f;
              var ry = Math.max(rx * 0.88, Math.abs(pTop.y - pBot.y) * 0.56 + rx * 0.44);
              mulSphere(g, pMid.x, pMid.y, rx, ry, tSolder, opBall);
              if (mode.id === 'bga_nwo_cold' && rr === 2 && cc === 2) {
                addBranchCrack(g, [proj(xB - 9 * gScale, -13, zB), proj(xB + 9 * gScale, -13, zB)], null, 2.2, 0.86, tier);
                if (state.tiltDeg >= 35) markers.push([xB, -13, zB, 16, 'NWO OPEN']);
              }
            }

            if (mode.id === 'bga_macro_voiding' && ((rr === 2 && cc === 2) || (rr === 1 && cc === 3) || (rr === 4 && cc === 1))) {
              addOrganicVoid(g, pMid.x - 2, pMid.y - 1, 6.8 * pMid.f, 6.2 * pMid.f, 0.2, 0.90, tier);
              addOrganicVoid(g, pMid.x + 4.5, pMid.y + 3.5, 3.2 * pMid.f, 3.0 * pMid.f, -0.4, 0.80, tier);
              if (rr === 2 && cc === 2) markers.push([xB, 0, zB, 18, ev.effVoidSinglePct + '% MACRO VOID']);
            }
          }
        }
        if (mode.id === 'bga_solder_bridge') {
          var bA = proj(-21, 0, -21), bB = proj(21, 0, -21);
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tSolder, clamp(0.55 + 0.40 * gScale, 0.5, 0.95) * opBall);
          g.lineWidth = Math.max(2.6, 10 * gScale) * bA.f;
          g.lineCap = 'round';
          g.beginPath(); g.moveTo(bA.x, bA.y); g.lineTo(bB.x, bB.y); g.stroke();
          g.restore();
          markers.push([0, 0, -21, 18, 'SOLDER BRIDGE']);
        }
      } else if (comm.id === 'pem') {
        // Chamfered EMC Body + Pin-1 Recess + Ejector Marks + Cu Paddle + 4 Tie-Bars + 40 Tapered Leads + Die + 40 Au Wires
        mulSlab(g, proj, -148, 148, -18, 22, -148, 148, tEmc, 0.56, { radius: 8, edgeDarken: true });
        var p1m = proj(-126, 22, -126);
        addOrganicVoid(g, p1m.x, p1m.y, 7 * p1m.f, 7 * p1m.f, 0, 0.42);
        var ej1 = proj(122, 22, -122), ej2 = proj(-122, 22, 122);
        addOrganicVoid(g, ej1.x, ej1.y, 5.5 * ej1.f, 5.5 * ej1.f, 0, 0.25);
        addOrganicVoid(g, ej2.x, ej2.y, 5.5 * ej2.f, 5.5 * ej2.f, 0, 0.25);

        var opPad = sliceOpacity(25);
        mulSlab(g, proj, -76, 76, -10, -5, -76, 76, tCu, 0.80 * opPad, { radius: 4, texturePattern: solderPat, textureAlpha: 0.72 });
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.strokeStyle = attenGray(tCu, 0.85 * opPad);
        g.lineWidth = 6 * proj(0, 0, 0).f;
        [[-74, -74, -148, -148], [74, -74, 148, -148], [-74, 74, -148, 148], [74, 74, 148, 148]].forEach(function (tb) {
          var t1 = proj(tb[0], -7, tb[1]), t2 = proj(tb[2], -7, tb[3]);
          g.beginPath(); g.moveTo(t1.x, t1.y); g.lineTo(t2.x, t2.y); g.stroke();
        });
        g.restore();

        mulSlab(g, proj, -58, 58, -4, 4, -58, 58, tSi, 0.72 * sliceOpacity(50), { edgeDarken: true });
        mulSlab(g, proj, -44, 44, 4, 5, -44, 44, tSi, 0.22 * sliceOpacity(55));

        if (mode.id === 'pem_die_attach_void' || mode.id === 'pem_qfn_epad_void') {
          var vp1 = proj(-16, -6, -12), vp2 = proj(22, -6, 18), vp3 = proj(4, -6, -28);
          addOrganicVoid(g, vp1.x, vp1.y, 26 * vp1.f, 18 * vp1.f, 0.35, 0.88, tier);
          addOrganicVoid(g, vp2.x, vp2.y, 22 * vp2.f, 15 * vp2.f, -0.3, 0.85, tier);
          addOrganicVoid(g, vp3.x, vp3.y, 14 * vp3.f, 11 * vp3.f, 0.1, 0.78, tier);
          markers.push([-14, -6, -10, 30, ev.effVoidTotalPct + '% VOID']);
        }

        // 40 Tapered Leadfingers (10 per side) + 40 Au Wire Arches + Ball-Bond Dots
        var opWire = sliceOpacity(62);
        for (var side = 0; side < 4; side += 1) {
          for (var li = -4; li <= 5; li += 1) {
            var off = (li - 0.5) * 18;
            var lfIn = 92, lfOut = 148, dEdge = 50;
            var wOut = 4.2, wIn = 2.4;
            if (side === 0) {
              mulTaperQuad(g, proj, [-lfOut, -1, off - wOut], [-lfIn, -1, off * 0.86 - wIn], [-lfIn, -1, off * 0.86 + wIn], [-lfOut, -1, off + wOut], tCu, 0.86 * opWire);
            } else if (side === 1) {
              mulTaperQuad(g, proj, [lfOut, -1, off - wOut], [lfIn, -1, off * 0.86 - wIn], [lfIn, -1, off * 0.86 + wIn], [lfOut, -1, off + wOut], tCu, 0.86 * opWire);
            } else if (side === 2) {
              mulTaperQuad(g, proj, [off - wOut, -1, -lfOut], [off * 0.86 - wIn, -1, -lfIn], [off * 0.86 + wIn, -1, -lfIn], [off + wOut, -1, -lfOut], tCu, 0.86 * opWire);
            } else {
              mulTaperQuad(g, proj, [off - wOut, -1, lfOut], [off * 0.86 - wIn, -1, lfIn], [off * 0.86 + wIn, -1, lfIn], [off + wOut, -1, lfOut], tCu, 0.86 * opWire);
            }

            var xB, zB, xD, zD;
            if (side === 0) { xB = -lfIn; zB = off * 0.86; xD = -dEdge; zD = off * 0.72; }
            else if (side === 1) { xB = lfIn; zB = off * 0.86; xD = dEdge; zD = off * 0.72; }
            else if (side === 2) { xB = off * 0.86; zB = -lfIn; xD = off * 0.72; zD = -dEdge; }
            else { xB = off * 0.86; zB = lfIn; xD = off * 0.72; zD = dEdge; }

            var pBall = proj(xD, 4, zD);
            mulSphere(g, pBall.x, pBall.y, 2.8 * pBall.f, 2.8 * pBall.f, tGold, 0.94 * opWire);

            g.save();
            g.globalCompositeOperation = 'multiply';
            if (mode.id === 'pem_broken_wire_lift' && side === 1 && li === 1) {
              var pb1 = proj(xD, 4, zD), pb2 = proj(xD + 22 * (0.45 + 0.55 * gScale), 16, zD + 12 * gScale);
              g.strokeStyle = attenGray(tGold, 0.92 * opWire);
              g.lineWidth = 1.8;
              g.beginPath(); g.moveTo(pb1.x, pb1.y); g.lineTo(pb2.x, pb2.y); g.stroke();
              markers.push([xD + 18, 14, zD + 8, 15, 'BROKEN WIRE']);
            } else {
              var sweep = (mode.id === 'pem_wire_sweep_short' && side === 1 && li >= 0 && li <= 2) ? (li === 1 ? 21 * gScale : 11 * gScale) : 0;
              g.strokeStyle = attenGray(tGold, 0.92 * opWire);
              g.lineWidth = 1.8;
              g.beginPath();
              for (var s = 0; s <= 12; s += 1) {
                var u = s / 12;
                var wx = xD + (xB - xD) * u;
                var wy = 4 + Math.sin(u * Math.PI) * 18;
                var wz = zD + (zB - zD) * u + Math.sin(u * Math.PI) * sweep;
                var wp = proj(wx, wy, wz);
                if (s === 0) g.moveTo(wp.x, wp.y); else g.lineTo(wp.x, wp.y);
              }
              g.stroke();
            }
            g.restore();
          }
        }
        if (mode.id === 'pem_wire_sweep_short') {
          markers.push([72, 18, 22, 18, 'WIRE SWEEP SHORT']);
        }
      } else if (comm.id === 'hermetic') {
        // Stepped Alumina Ceramic + 14 Kovar Leads w/ Glass Feedthroughs + Seal Ring + 2 Wire-Bonded ASICs + 2 MLCCs
        mulSlab(g, proj, -145, 145, -22, 22, -145, 145, tCer, 0.56, { radius: 4, edgeDarken: true });
        mulSlab(g, proj, -110, 110, -14, -8, -110, 110, tCer * 1.15, 0.25);

        var opSeal = sliceOpacity(82);
        [[-140, 140, -140, -116], [-140, 140, 116, 140], [-140, -116, -116, 116], [116, 140, -116, 116]].forEach(function (bx) {
          mulSlab(g, proj, bx[0], bx[1], 14, 22, bx[2], bx[3], tKov, 0.88 * opSeal, { texturePattern: solderPat, textureAlpha: 0.45 });
        });

        // External Kovar leads + glass-to-metal seal rings
        for (var kl = -3; kl <= 3; kl += 1) {
          var kz = kl * 34;
          mulSlab(g, proj, -172, -138, -2, 4, kz - 5, kz + 5, tKov, 0.86);
          mulSlab(g, proj, 138, 172, -2, 4, kz - 5, kz + 5, tKov, 0.86);
          mulHollowCylinder(g, proj, -132, kz, -4, 6, 8, 4, tKov, 0.48, 2);
          mulHollowCylinder(g, proj, 132, kz, -4, 6, 8, 4, tKov, 0.48, 2);
        }

        // Dual ASIC dies with mottled eutectic braze + 16 Au wires + 2 chip MLCCs
        mulSlab(g, proj, -86, -8, -8, 4, -56, 36, tGold, 0.82 * sliceOpacity(32), { texturePattern: solderPat, textureAlpha: 0.65 });
        mulSlab(g, proj, 18, 84, -8, 4, -44, 24, tGold, 0.78 * sliceOpacity(32), { texturePattern: solderPat, textureAlpha: 0.65 });
        mulSlab(g, proj, 24, 68, -6, 8, 46, 76, tMlcc, 0.82 * sliceOpacity(40));
        mulSlab(g, proj, 22, 30, -7, 9, 46, 76, tSolder, 0.90 * sliceOpacity(40));
        mulSlab(g, proj, 62, 70, -7, 9, 46, 76, tSolder, 0.90 * sliceOpacity(40));

        g.save();
        g.globalCompositeOperation = 'multiply';
        g.strokeStyle = attenGray(tGold, 0.88 * sliceOpacity(55));
        g.lineWidth = 1.6;
        for (var hw = -2; hw <= 2; hw += 1) {
          var hz = hw * 18;
          var pAsicL = proj(-80, 4, hz), pShelfL = proj(-106, 6, hz * 1.15);
          var pAsicR = proj(78, 4, hz), pShelfR = proj(106, 6, hz * 1.15);
          g.beginPath(); g.moveTo(pAsicL.x, pAsicL.y); g.lineTo(pShelfL.x, pShelfL.y); g.stroke();
          g.beginPath(); g.moveTo(pAsicR.x, pAsicR.y); g.lineTo(pShelfR.x, pShelfR.y); g.stroke();
        }
        g.restore();

        if (mode.id === 'hermetic_pind_particle') {
          var pp1 = proj(-72, -4, 72), pp2 = proj(88, -4, -76);
          var pRad = Math.max(2.6, 7.2 * gScale);
          mulSphere(g, pp1.x, pp1.y, pRad * pp1.f, pRad * pp1.f, tSolder, 0.95);
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tGold, 0.90);
          g.lineWidth = Math.max(1.1, 2.5 * gScale);
          g.beginPath(); g.moveTo(pp2.x - 8 * gScale, pp2.y); g.quadraticCurveTo(pp2.x, pp2.y - 7 * gScale, pp2.x + 10 * gScale, pp2.y + 3 * gScale); g.stroke();
          g.restore();
          markers.push([-72, -4, 72, 16, 'PIND SOLDER BALL']);
          markers.push([88, -4, -76, 16, 'Au CLIPPING']);
        } else if (mode.id === 'hermetic_seal_void') {
          addBranchCrack(g, [proj(-35, 18, 128), proj(10, 18, 126), proj(48, 18, 131)], [proj(10, 18, 126), proj(22, 18, 118)], 9.5, 0.90, tier);
          markers.push([6, 18, 128, 26, '>50% SEAL VOID']);
        } else if (mode.id === 'hermetic_eutectic_void') {
          var ep = proj(-24, -4, 22);
          addOrganicVoid(g, ep.x, ep.y, 26 * ep.f, 20 * ep.f, 0.3, 0.90, tier);
          markers.push([-24, -4, 22, 26, 'CANTILEVER VOID']);
        } else if (mode.id === 'hermetic_solder_ball_splatter') {
          var spRad = Math.max(2.3, 5.2 * gScale);
          [[-98, -22], [-92, 54], [96, 18], [94, -56], [-18, 68], [4, -76]].forEach(function (spPt) {
            var sProj = proj(spPt[0], -2, spPt[1]);
            mulSphere(g, sProj.x, sProj.y, spRad * sProj.f, spRad * sProj.f, tSolder, 0.94);
          });
          markers.push([-95, -22, -20, 22, 'SOLDER SPLATTER']);
        }
      } else if (comm.id === 'magnetics') {
        // Potting shell + 6 Turret Pins + Volumetric Toroidal Core + 48 Front & Back Helical Cu Windings
        mulSlab(g, proj, -145, 145, -24, 24, -145, 145, tEmc, 0.48, { radius: 8, edgeDarken: true });
        for (var tpIdx = -2; tpIdx <= 2; tpIdx += 1) {
          var tx = tpIdx * 48;
          mulCylinder(g, proj, tx, 126, -26, -4, 5.5, tCu, 0.90, 4);
        }
        var opCore = sliceOpacity(50);
        mulTorus(g, proj, 76, 19, -18, 18, tFer, 0.88 * opCore, 6);

        // 48 front + back helical Cu windings wrapping cleanly around torus + 2 turret leadouts
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.strokeStyle = attenGray(tCu, 0.82 * opCore);
        g.lineWidth = 2.6;
        for (var wIdx = 0; wIdx < 48; wIdx += 1) {
          var wa = (wIdx / 48) * Math.PI * 2;
          var waNext = mode.id === 'mag_crossed_winding' && (wIdx >= 8 && wIdx <= 12) ? wa + 0.32 * gScale + 0.05 : wa + 0.05;
          var wInTop = proj(Math.cos(wa) * 51, 17, Math.sin(wa) * 51);
          var wOutTop = proj(Math.cos(waNext) * 101, 2, Math.sin(waNext) * 101);
          var wOutBot = proj(Math.cos(waNext) * 101, -17, Math.sin(waNext) * 101);
          g.beginPath(); g.moveTo(wInTop.x, wInTop.y); g.lineTo(wOutTop.x, wOutTop.y); g.lineTo(wOutBot.x, wOutBot.y); g.stroke();
        }
        [[-48, 86], [48, 86]].forEach(function (lo) {
          var pStart = proj(lo[0] * 0.9, -12, lo[1]);
          var pPin = proj(lo[0], -14, 126);
          g.beginPath(); g.moveTo(pStart.x, pStart.y); g.lineTo(pPin.x, pPin.y); g.stroke();
        });
        g.restore();

        if (mode.id === 'mag_core_crack') {
          addBranchCrack(g, [proj(52, 6, -6), proj(74, 0, 4), proj(99, -6, 14)], [proj(74, 0, 4), proj(82, 3, -10)], 3.8, 0.92, tier);
          markers.push([76, 0, 4, 20, 'CORE FRACTURE']);
        } else if (mode.id === 'mag_crossed_winding') {
          markers.push([28, 0, 74, 24, 'CROSSED TURNS']);
        } else if (mode.id === 'mag_internal_splice_void') {
          var spP = proj(-76, 4, 22);
          mulSphere(g, spP.x, spP.y, (8 + 5 * gScale) * spP.f, (5.5 + 3 * gScale) * spP.f, tSolder, 0.94);
          addOrganicVoid(g, spP.x + 2, spP.y, 4.5 * spP.f, 3.8 * spP.f, 0, 0.84, tier);
          markers.push([-76, 4, 22, 20, 'BURIED SPLICE']);
        } else if (mode.id === 'mag_potting_void_clearance') {
          var pv1 = proj(-48, 0, -82), pv2 = proj(68, 0, 68);
          addOrganicVoid(g, pv1.x, pv1.y, 22 * pv1.f, 20 * pv1.f, 0.2, 0.90, tier);
          addOrganicVoid(g, pv2.x, pv2.y, 17 * pv2.f, 15 * pv2.f, -0.3, 0.86, tier);
          markers.push([-48, 0, -82, 24, 'POTTING VOID']);
        }
      } else if (comm.id === 'power') {
        if (mode.id === 'power_axial_slug_misalign') {
          // Hollow glass envelope + Cylindrical Cu leads + Dumet/Mo plugs + off-center chipped Si die
          mulHollowTubeX(g, proj, -56, 56, 25, tCer, 0.45);
          mulSlab(g, proj, -165, -45, -7, 7, -7, 7, tCu, 0.90);
          mulSlab(g, proj, 45, 165, -7, 7, -7, 7, tCu, 0.90);
          mulSlab(g, proj, -52, -14, -14, 14, -18, 18, tKov, 0.92);
          mulSlab(g, proj, 14, 52, -14, 14, -18, 18, tKov, 0.92);
          mulSlab(g, proj, -12, 16, -12, 12, -8 * gScale, 12 + 16 * gScale, tSi, 0.78);
          markers.push([2, 0, 18, 24, 'OFF-CENTER DIE']);
        } else {
          // TO-254 / SMD-1 Flange + Mounting Hole + 3 Glass-Sealed Leads + Mottled Solder + MOSFET Die + Stamped Cu Clip
          mulSlab(g, proj, -145, 145, -18, 12, -110, 110, tCu, 0.65, { radius: 8, edgeDarken: true });
          var mh = proj(-116, 0, 0);
          addOrganicVoid(g, mh.x, mh.y, 16 * mh.f, 16 * mh.f, 0, 0.86);
          [-65, 0, 65].forEach(function (lz) {
            mulSlab(g, proj, 120, 175, -6, 4, lz - 9, lz + 9, tCu, 0.88);
            mulHollowCylinder(g, proj, 118, lz, -6, 6, 13, 7, tKov, 0.42, 2);
          });
          var tiltY = mode.id === 'power_die_tilt_extrusion' ? (14 * gScale) : 0;
          mulSlab(g, proj, -64, 72, -6, 6 + tiltY, -62, 62, tSi, 0.66 * sliceOpacity(40), { texturePattern: solderPat, textureAlpha: 0.72 });
          mulTaperQuad(g, proj, [-36, 14, -28], [98, 14, -18], [98, 14, 18], [-36, 14, 28], tCu, 0.76 * sliceOpacity(68));

          if (mode.id === 'power_solder_void_hotspot') {
            var hv = proj(4, -4, 0);
            addOrganicVoid(g, hv.x, hv.y, 34 * hv.f, 24 * hv.f, 0.25, 0.90, tier);
            addOrganicVoid(g, hv.x - 18, hv.y + 14, 14 * hv.f, 11 * hv.f, -0.3, 0.82, tier);
            markers.push([4, -4, 0, 34, ev.effVoidTotalPct + '% HOTSPOT VOID']);
          } else if (mode.id === 'power_die_tilt_extrusion') {
            var exR = Math.max(2.8, 6.2 * gScale);
            [proj(88, -2, 46), proj(96, -2, -32), proj(84, -2, 10)].forEach(function (ep) {
              mulSphere(g, ep.x, ep.y, exR * ep.f, exR * ep.f, tSolder, 0.94);
            });
            markers.push([88, 0, 46, 18, 'EXTRUDED SOLDER']);
          } else if (mode.id === 'power_clip_void_crack') {
            var cv = proj(28, 14, 0);
            addOrganicVoid(g, cv.x, cv.y, 26 * cv.f, 14 * cv.f, 0, 0.88, tier);
            markers.push([28, 14, 0, 24, 'CLIP VOID']);
          }
        }
      } else if (comm.id === 'capacitors') {
        if (mode.id === 'cap_ta_riser_crack') {
          mulSlab(g, proj, -145, 145, -24, 24, -85, 85, tEmc, 0.45, { radius: 6, edgeDarken: true });
          mulSlab(g, proj, -88, 42, -16, 16, -42, 68, tTa, 0.94, { texturePattern: taPat, textureAlpha: 0.78 });
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tTa, 0.92);
          g.lineWidth = 4.2;
          var r1 = proj(42, 0, 14), r2 = proj(88, 14 * gScale, 0), r3 = proj(132, 0, 0);
          g.beginPath(); g.moveTo(r1.x, r1.y); g.lineTo(r2.x, r2.y); g.lineTo(r3.x, r3.y); g.stroke();
          g.restore();
          markers.push([66, 8, 8, 22, 'BENT TA RISER']);
        } else {
          // 28-Plate MLCC with Rounded End-Cap Terminations
          mulSlab(g, proj, -120, 120, -24, 24, -78, 78, tMlcc, 0.72, { radius: 6, texturePattern: solderPat, textureAlpha: 0.35 });
          mulSlab(g, proj, -138, -104, -26, 26, -80, 80, tSolder, 0.92, { radius: 6 });
          mulSlab(g, proj, 104, 138, -26, 26, -80, 80, tSolder, 0.92, { radius: 6 });
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tCu, 0.76);
          g.lineWidth = 1.5;
          for (var pl = -11; pl <= 11; pl += 1) {
            var pz = pl * 6.0;
            var xS = (pl % 2 === 0) ? -104 : -78;
            var xE = (pl % 2 === 0) ? 78 : 104;
            var pL = proj(xS, 0, pz), pR = proj(xE, 0, pz);
            g.beginPath(); g.moveTo(pL.x, pL.y); g.lineTo(pR.x, pR.y); g.stroke();
          }
          g.restore();
          if (mode.id === 'cap_flex_crack') {
            addBranchCrack(g, [proj(-104, -20, -48), proj(-74, 0, -10), proj(-42, 20, 36)], [proj(-74, 0, -10), proj(-60, 8, -24)], 3.8, 0.90, tier);
            markers.push([-74, 0, -10, 24, '45° FLEX CRACK']);
          } else if (mode.id === 'cap_knit_void_delam') {
            var kvp = proj(0, 0, 0);
            addOrganicVoid(g, kvp.x, kvp.y, 58 * kvp.f, 9 * kvp.f, 0, 0.90, tier);
            markers.push([0, 0, 0, 26, 'KNIT-LINE DELAM']);
          } else if (mode.id === 'cap_termination_tombstone') {
            var tv = proj(118, -16, 0);
            addOrganicVoid(g, tv.x, tv.y, 16 * tv.f, 22 * tv.f, 0, 0.90, tier);
            markers.push([118, -16, 0, 20, 'END-CAP VOID']);
          }
        }
      } else if (comm.id === 'pcb_pth') {
        // pcb_pth: Woven FR-4 PCB + Inner Traces + Hollow Cu PTH Barrels + Header Pins + Concave Solder Fill
        mulSlab(g, proj, -155, 155, -24, 24, -118, 118, tFr4, 0.38, { radius: 8, texturePattern: fr4Pat, textureAlpha: 0.78 });
        var opInner = sliceOpacity(45);
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.strokeStyle = attenGray(tCu, 0.78 * opInner);
        g.lineWidth = 3.2;
        [-58, -46].forEach(function (tz, tIdx) {
          var trA = proj(-135, 0, tz), trB = proj(135, 0, tz);
          if (mode.id === 'pcb_inner_trace_crack' && tIdx === 0) {
            var g1 = proj(-7 * gScale, 0, tz), g2 = proj(7 * gScale, 0, tz);
            g.beginPath(); g.moveTo(trA.x, trA.y); g.lineTo(g1.x, g1.y); g.stroke();
            g.beginPath(); g.moveTo(g2.x, g2.y); g.lineTo(trB.x, trB.y); g.stroke();
            addBranchCrack(g, [g1, g2], null, 3.2, 0.90, tier);
            markers.push([0, 0, tz, 18, 'INNER TRACE OPEN']);
          } else {
            g.beginPath(); g.moveTo(trA.x, trA.y); g.lineTo(trB.x, trB.y); g.stroke();
          }
        });
        g.restore();

        [-78, 0, 78].forEach(function (vx, vIdx) {
          var ringShift = (mode.id === 'pcb_layer_misreg_breakout' && vIdx === 1) ? (14 * gScale + 2) : 0;
          var pTopV = proj(vx, 24, 18);
          var pRing = proj(vx + ringShift, 0, 18);
          mulSphere(g, pRing.x, pRing.y, 22 * pRing.f, 22 * pRing.f, tCu, 0.68 * opInner);

          // Hollow Cu plated barrel
          mulHollowCylinder(g, proj, vx, 18, -24, 24, 12, 8.5, tCu, 0.85 * opInner, 7);

          var fillTopY = (mode.id === 'pcb_pth_insufficient_fill' && vIdx === 1)
            ? (tier.id === 'obvious' ? 2 : (tier.id === 'realistic' ? 8 : 13))
            : 24;
          var fillPctLbl = tier.id === 'obvious' ? '42%' : (tier.id === 'realistic' ? '58%' : '68%');
          mulCylinder(g, proj, vx, 18, -24, fillTopY, 8.2, tSolder, 0.92 * sliceOpacity(55), 6);

          if (mode.id === 'pcb_pth_insufficient_fill' && vIdx === 1) {
            addBranchCrack(g, [proj(vx, fillTopY, 18), pTopV], null, 8.5 * pTopV.f, 0.78, tier);
            if (state.tiltDeg >= 35 || state.ctSliceEnabled) {
              markers.push([vx, 14, 18, 18, fillPctLbl + ' BARREL FILL']);
            }
          } else if (mode.id === 'pcb_layer_misreg_breakout' && vIdx === 1) {
            markers.push([vx + 10, 0, 18, 22, 'RING BREAKOUT']);
          } else if (mode.id === 'pcb_via_in_pad_void' && vIdx === 1) {
            addOrganicVoid(g, pTopV.x, pTopV.y, 11 * pTopV.f, 11 * pTopV.f, 0, 0.90, tier);
            markers.push([vx, 20, 18, 18, 'VIPPO VOID']);
          }
        });
      } else if (comm.id === 'connectors') {
        if (mode.id === 'conn_coax_shield_whisker') {
          // Coax RF Connector: outer shield ferrule, PTFE dielectric gap, center pin + stray shield strand
          mulHollowTubeX(g, proj, -140, 140, 44, tKov, 0.85);
          mulSlab(g, proj, -138, 138, -8, 8, -8, 8, tCu, 0.92);
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tCu, 0.90);
          g.lineWidth = Math.max(0.9, 2.2 * gScale);
          var pSh = proj(-26, 2, -40), pPin = proj(14, 2, -6);
          g.beginPath(); g.moveTo(pSh.x, pSh.y); g.quadraticCurveTo(pSh.x + 14, pSh.y + 18, pPin.x, pPin.y); g.stroke();
          g.restore();
          markers.push([-6, 2, -20, 20, 'SHIELD WHISKER']);
        } else if (mode.id === 'conn_pressfit_stub_crack') {
          // Compliant Eye-of-the-Needle Press-Fit Pin in PTH Barrel
          mulSlab(g, proj, -145, 145, -24, 18, -105, 105, tFr4, 0.40, { radius: 8, texturePattern: fr4Pat, textureAlpha: 0.72 });
          mulHollowCylinder(g, proj, 0, 0, -24, 18, 16, 11, tCu, 0.88, 7);
          mulCylinder(g, proj, 0, 0, -22, 52, 8.5, tKov, 0.90, 7);
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tKov, 0.94);
          g.lineWidth = 6 * proj(0, 0, 0).f;
          var pk1 = proj(0, 16, 0), pk2 = proj(14 * gScale, 34, 6 * gScale), pk3 = proj(4 * gScale, 58, 0);
          g.beginPath(); g.moveTo(pk1.x, pk1.y); g.lineTo(pk2.x, pk2.y); g.lineTo(pk3.x, pk3.y); g.stroke();
          g.restore();
          addBranchCrack(g, [proj(13, -18, 0), proj(14, 0, 0), proj(13, 14, 0)], null, 2.8, 0.88, tier);
          markers.push([6, 22, 0, 24, 'BUCKLED PRESS-FIT']);
        } else {
          // AS39029 Crimp Barrel + Inspection Hole + Stranded Wire + Mating Socket Hood/Tines
          mulHollowTubeX(g, proj, -90, 20, 26, tCu, 0.86);
          mulHollowTubeX(g, proj, 20, 130, 32, tKov, 0.82);
          var wireEnd = mode.id === 'conn_short_wire_crimp' ? (-24 - 22 * gScale) : 8;
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tCu, 0.82);
          g.lineWidth = 2.4;
          for (var ws = -3; ws <= 3; ws += 1) {
            var pw1 = proj(-165, ws * 2.5, ws * 3.5), pw2 = proj(wireEnd, ws * 2.1, ws * 2.8);
            g.beginPath(); g.moveTo(pw1.x, pw1.y); g.lineTo(pw2.x, pw2.y); g.stroke();
          }
          // Mating socket tines
          [-14, 14].forEach(function (tz, tIdx) {
            var pt1 = proj(22, 0, tz * 0.6);
            var spread = (mode.id === 'conn_bent_socket_hood' && tIdx === 1) ? (15 + 13 * gScale) : tz;
            var pt2 = proj(124, 0, spread);
            g.strokeStyle = attenGray(tKov, 0.90);
            g.lineWidth = 4.2;
            g.beginPath(); g.moveTo(pt1.x, pt1.y); g.lineTo(pt2.x, pt2.y); g.stroke();
          });
          g.restore();
          // Inspection hole bright circle
          var pHole = proj(-28, 26, 0);
          addOrganicVoid(g, pHole.x, pHole.y, 8.5 * pHole.f, 8.5 * pHole.f, 0, 0.85);
          if (mode.id === 'conn_short_wire_crimp') {
            addOrganicVoid(g, proj(-22, 0, 0).x, proj(-22, 0, 0).y, 18 * pHole.f, 11 * pHole.f, 0, 0.86, tier);
            markers.push([-24, 0, 0, 22, 'SHORT WIRE CRIMP']);
          } else if (mode.id === 'conn_bent_socket_hood') {
            markers.push([95, 0, 22, 22, 'SPREAD SOCKET TINE']);
          }
        }
      } else if (comm.id === 'relays') {
        if (mode.id === 'relay_fuse_element_neck') {
          // MIL-PRF-23419 Subminiature Hi-Rel Fuse
          mulHollowTubeX(g, proj, -110, 110, 34, tCer, 0.62);
          mulSlab(g, proj, -145, -95, -36, 36, -36, 36, tSolder, 0.90, { radius: 4 });
          mulSlab(g, proj, 95, 145, -36, 36, -36, 36, tSolder, 0.90, { radius: 4 });
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tGold, 0.92);
          g.lineWidth = 3.2;
          var f1 = proj(-95, 0, 0), f2 = proj(-20, 0, -14), f3 = proj(25, 0, 14), f4 = proj(95, 0, 0);
          g.beginPath(); g.moveTo(f1.x, f1.y); g.lineTo(f2.x, f2.y); g.stroke();
          g.lineWidth = Math.max(1.0, 2.2 - 1.1 * gScale); // necked section
          g.beginPath(); g.moveTo(f2.x, f2.y); g.lineTo(f3.x, f3.y); g.stroke();
          g.lineWidth = 3.2;
          g.beginPath(); g.moveTo(f3.x, f3.y); g.lineTo(f4.x, f4.y); g.stroke();
          g.restore();
          var fv = proj(118, 0, 0);
          addOrganicVoid(g, fv.x, fv.y, 16 * fv.f, 18 * fv.f, 0, 0.88, tier);
          markers.push([0, 0, 0, 20, 'ELEMENT NECKING']);
          markers.push([118, 0, 0, 18, 'END-CAP VOID']);
        } else {
          // Hermetic TO-5 / Crystal-Can Relay + Header Pins + Wound Coil Bobbin + Armature Blades
          mulSlab(g, proj, -135, 135, -26, 26, -105, 105, tKov, 0.62, { radius: 10, edgeDarken: true });
          [[-90, -55], [-90, 0], [-90, 55], [90, -55], [90, 0], [90, 55]].forEach(function (hp) {
            mulHollowCylinder(g, proj, hp[0], hp[1], -28, 12, 9, 5, tKov, 0.55, 3);
            mulCylinder(g, proj, hp[0], hp[1], -32, 16, 4.5, tKov, 0.92, 4);
          });
          // Wound copper coil bobbin
          mulSlab(g, proj, -65, 15, -18, 18, -58, 58, tCu, 0.85, { radius: 4, texturePattern: solderPat, textureAlpha: 0.5 });
          // Contact blades
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tKov, 0.92);
          g.lineWidth = 4.2;
          var cStat = proj(65, 0, -45), cStat2 = proj(65, 0, 45);
          mulSphere(g, cStat.x, cStat.y, 6 * cStat.f, 6 * cStat.f, tGold, 0.94);
          mulSphere(g, cStat2.x, cStat2.y, 6 * cStat2.f, 6 * cStat2.f, tGold, 0.94);
          var armSkew = mode.id === 'relay_bent_armature_spring' ? (24 * gScale) : 0;
          var aPivot = proj(25, 0, 0), aTip = proj(62, armSkew * 0.4, -22 + armSkew);
          g.beginPath(); g.moveTo(aPivot.x, aPivot.y); g.lineTo(aTip.x, aTip.y); g.stroke();
          if (mode.id === 'relay_coil_wire_pinch') {
            g.strokeStyle = attenGray(tCu, 0.92);
            g.lineWidth = Math.max(1.0, 2.0 * gScale);
            var cw1 = proj(-40, 8, 56), cw2 = proj(-88, 12, 98), cw3 = proj(-90, 8, 55);
            g.beginPath(); g.moveTo(cw1.x, cw1.y); g.lineTo(cw2.x, cw2.y); g.lineTo(cw3.x, cw3.y); g.stroke();
            markers.push([-88, 10, 96, 18, 'PINCHED COIL WIRE']);
          }
          g.restore();
          if (mode.id === 'relay_pind_weld_splatter') {
            var spR = proj(63, 0, -32);
            var spSize = Math.max(2.6, 7.0 * gScale);
            mulSphere(g, spR.x, spR.y, spSize * spR.f, spSize * spR.f, tKov, 0.95);
            markers.push([63, 0, -32, 18, 'WELD SPLATTER PIND']);
          } else if (mode.id === 'relay_bent_armature_spring') {
            markers.push([56, 6, 4, 22, 'BENT ARMATURE']);
          }
        }
      } else if (comm.id === 'flipchip') {
        // Woven Interposer + Silicon Die Shadow + 7x7 Micro-Bump / Cu Pillar Array
        mulSlab(g, proj, -155, 155, -24, -14, -155, 155, tFr4, 0.40 * sliceOpacity(25), { radius: 8, texturePattern: fr4Pat, textureAlpha: 0.72 });
        mulSlab(g, proj, -132, 132, 12, 22, -132, 132, tSi, 0.56 * sliceOpacity(75), { radius: 4, edgeDarken: true });

        var opBump = sliceOpacity(50);
        for (var fr = 0; fr < 7; fr += 1) {
          for (var fc = 0; fc < 7; fc += 1) {
            var fx = (fc - 3) * 34;
            var fz = (fr - 3) * 34;
            var pMidF = proj(fx, 0, fz);
            var hScale = mode.id === 'fc_cu_pillar_tilt' ? (1 - 0.35 * gScale + (fc / 6) * 0.75 * gScale) : 1.0;
            mulCylinder(g, proj, fx, fz, -12, 12 * hScale, 8.5, tCu, 0.88 * opBump, 4);
            mulSphere(g, pMidF.x, pMidF.y, 9.5 * pMidF.f, 9.5 * pMidF.f, tSolder, 0.85 * opBump);
            if (mode.id === 'fc_cold_bump_open' && fr === 0 && fc === 6) {
              if (state.tiltDeg >= 35 || state.ctSliceEnabled) {
                addBranchCrack(g, [proj(fx - 9, -8, fz), proj(fx + 9, -8, fz)], null, 2.3, 0.88, tier);
                markers.push([fx, -8, fz, 16, 'COLD CORNER BUMP']);
              }
            }
          }
        }
        if (mode.id === 'fc_underfill_void_extrusion') {
          var uv = proj(17, 0, 0);
          addOrganicVoid(g, uv.x, uv.y, 16 * uv.f, 12 * uv.f, 0.2, 0.86, tier);
          g.save();
          g.globalCompositeOperation = 'multiply';
          g.strokeStyle = attenGray(tSolder, clamp(0.65 + 0.3 * gScale, 0.6, 0.95));
          g.lineWidth = Math.max(1.8, 6 * gScale) * uv.f;
          var e1 = proj(0, 0, 0), e2 = proj(34, 0, 0);
          g.beginPath(); g.moveTo(e1.x, e1.y); g.lineTo(e2.x, e2.y); g.stroke();
          g.restore();
          markers.push([17, 0, 0, 18, 'EXTRUSION BRIDGE']);
        } else if (mode.id === 'fc_cu_pillar_tilt') {
          if (state.tiltDeg >= 35) markers.push([102, 4, 0, 22, 'DIE TILT SKEW']);
        } else if (mode.id === 'fc_tsv_void_crack') {
          var tsvP = proj(-34, 2, -34);
          addOrganicVoid(g, tsvP.x, tsvP.y, 5.5 * tsvP.f, 10 * tsvP.f, 0, 0.90, tier);
          addBranchCrack(g, [proj(-68, 10, -34), proj(-34, 10, -34)], null, 2.3, 0.88, tier);
          markers.push([-34, 4, -34, 18, 'TSV SEAM VOID']);
        }
      }

      // Optional MIL-STD-883 TM 2012 IQI Penetrameter Calibration Coupon (12.5 - 75 um Au wires + spheres)
      if (state.showIqi) {
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = attenGray(tEmc, 0.35);
        g.fillRect(16, LOGICAL_H - 118, 126, 72);
        g.strokeStyle = attenGray(tCu, 0.45);
        g.lineWidth = 1;
        g.strokeRect(16, LOGICAL_H - 118, 126, 72);
        [0.9, 1.5, 2.4, 3.4].forEach(function (lw, wi) {
          var wy = LOGICAL_H - 104 + wi * 13;
          g.strokeStyle = attenGray(tGold, 0.92);
          g.lineWidth = lw;
          g.beginPath(); g.moveTo(26, wy); g.lineTo(94, wy); g.stroke();
        });
        [3.2, 4.8].forEach(function (sr, si) {
          mulSphere(g, 118, LOGICAL_H - 96 + si * 24, sr, sr, tSolder, 0.92);
        });
        g.restore();
      }

      // Microfocus focal-spot penumbra PSF (soft CsI scintillator feathering)
      if (blurCtx && blurCanvas) {
        try {
          blurCtx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
          blurCtx.filter = 'blur(0.7px)';
          blurCtx.drawImage(srcCanvas, 0, 0);
          blurCtx.filter = 'none';
          g.globalCompositeOperation = 'source-over';
          g.drawImage(blurCanvas, 0, 0);
        } catch (e) { /* fallback if filter unsupported */ }
      }

      // Apply subtle X-ray Quantum Phosphor Grain scaled by 1/sqrt(uA)
      var gp = getGrainPattern(g);
      if (gp) {
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.globalAlpha = clamp(12 / Math.sqrt(Math.max(40, state.ua)), 0.12, 0.55);
        g.fillStyle = gp;
        g.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
        g.restore();
      }

      // Single ImageData pass: sample densitometer profile + Window/Level Contrast & Brightness + Edge Emboss + 256-LUT
      var imgData = g.getImageData(0, 0, LOGICAL_W, LOGICAL_H);
      var data = imgData.data;
      var lut = getLut(state.palette);
      var cScale = clamp(state.contrast / 100, 0.5, 2.2);
      var bShift = clamp(state.brightness, -50, 50) * 2.2;
      var isEmboss = state.palette === 'emboss';
      var scanY = clamp(Math.round(state.profileY), 40, LOGICAL_H - 40);
      var prof = [];
      var pMin = 100, pMax = 0, pSum = 0;

      for (var y = 0; y < LOGICAL_H; y += 1) {
        var rowBase = y * LOGICAL_W * 4;
        var prevLum = data[rowBase];
        for (var x = 0; x < LOGICAL_W; x += 1) {
          var px = rowBase + x * 4;
          var lum = data[px];
          var adj = (lum - 128) * cScale + 128 + bShift;
          if (isEmboss) {
            adj += (lum - prevLum) * 1.75;
          }
          prevLum = lum;
          var idx = clamp(Math.round(adj), 0, 255);
          if (y === scanY && x % 4 === 0) {
            var pct = Math.round((idx / 255) * 100);
            prof.push(pct);
            if (pct < pMin) pMin = pct;
            if (pct > pMax) pMax = pct;
            pSum += pct;
          }
          var li = idx * 3;
          data[px] = lut[li];
          data[px + 1] = lut[li + 1];
          data[px + 2] = lut[li + 2];
          data[px + 3] = 255;
        }
      }
      g.putImageData(imgData, 0, 0);

      state.lastProfile = prof;
      state.profileStats = {
        min: prof.length ? pMin : 0,
        max: prof.length ? pMax : 0,
        avg: prof.length ? Math.round(pSum / prof.length) : 0
      };

      return markers;
    }

    function updateProfileSvg() {
      if (!profileSvgRef) return;
      profileSvgRef.replaceChildren();
      var w = 420, h = 76;
      profileSvgRef.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      profileSvgRef.appendChild(svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: '#080e1c', rx: 6 }));
      [19, 38, 57].forEach(function (gy) {
        profileSvgRef.appendChild(svgEl('line', { x1: 0, y1: gy, x2: w, y2: gy, stroke: 'rgba(148,163,184,0.16)', 'stroke-dasharray': '3 3' }));
      });
      var prof = state.lastProfile || [];
      if (prof.length >= 2) {
        var pts = [];
        for (var i = 0; i < prof.length; i += 1) {
          var px = ((i / (prof.length - 1)) * w).toFixed(1);
          var py = (h - 6 - (prof[i] / 100) * (h - 12)).toFixed(1);
          pts.push(px + ',' + py);
        }
        profileSvgRef.appendChild(svgEl('polyline', {
          fill: 'none',
          stroke: '#38bdf8',
          'stroke-width': '1.8',
          points: pts.join(' ')
        }));
      }
      if (profileStatsRef) {
        var ps = state.profileStats;
        profileStatsRef.textContent = 'Y=' + Math.round(state.profileY) + 'px · Min ' + ps.min + '% · Max ' + ps.max + '% · Avg ' + ps.avg + '%';
      }
    }

    function drawScene() {
      if (!canvas) return;
      if (!ctx) ctx = canvas.getContext('2d');
      var gOff = ensureOffscreen();
      if (!ctx || !gOff) return;

      var dpr = root.devicePixelRatio || 1;
      if (canvas.width !== LOGICAL_W * dpr || canvas.height !== LOGICAL_H * dpr) {
        canvas.width = LOGICAL_W * dpr;
        canvas.height = LOGICAL_H * dpr;
      }

      var ev = Data.evaluateXrayInspection(state);
      var comm = ev.commodity;
      var mode = ev.mode;
      var proj = createProjector(state.yawDeg, state.tiltDeg, state.zoom);
      var markers;

      ctx.save();
      ctx.scale(dpr, dpr);

      if (state.compareMode && cmpCtx && cmpCanvas) {
        markers = renderRadiographBuffer(gOff, ev, Data.getRealismTier('obvious'), offCanvas);
        renderRadiographBuffer(cmpCtx, ev, Data.getRealismTier('expert'), cmpCanvas);
        var splitX = clamp((state.compareSplitPct / 100) * LOGICAL_W, 40, LOGICAL_W - 40);
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, splitX, LOGICAL_H); ctx.clip();
        ctx.drawImage(offCanvas, 0, 0);
        ctx.restore();
        ctx.save();
        ctx.beginPath(); ctx.rect(splitX, 0, LOGICAL_W - splitX, LOGICAL_H); ctx.clip();
        ctx.drawImage(cmpCanvas, 0, 0);
        ctx.restore();

        // Wipe divider & labels
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(splitX, 0); ctx.lineTo(splitX, LOGICAL_H); ctx.stroke();
        ctx.fillStyle = 'rgba(7,11,20,0.88)';
        ctx.fillRect(Math.max(8, splitX - 154), 44, 146, 20);
        ctx.fillRect(Math.min(LOGICAL_W - 154, splitX + 8), 44, 146, 20);
        ctx.fillStyle = '#fbbf24';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.fillText('◀ TEXTBOOK / EXTREME', Math.max(14, splitX - 148), 58);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('EXPERT EYE / SUBTLE ▶', Math.min(LOGICAL_W - 148, splitX + 14), 58);
        ctx.restore();
      } else {
        markers = renderRadiographBuffer(gOff, ev, ev.realismTier, offCanvas);
        ctx.drawImage(offCanvas, 0, 0);
      }

      // Densitometer scanline cursor
      if (state.showProfileLine) {
        var syLine = clamp(Math.round(state.profileY), 40, LOGICAL_H - 40);
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.52)';
        ctx.lineWidth = 1.1;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, syLine);
        ctx.lineTo(LOGICAL_W, syLine);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      markers.forEach(function (mk) {
        drawOverlayMarker(ctx, proj, mk[0], mk[1], mk[2], mk[3], mk[4], state.showVoidOverlay);
      });

      if (state.ctSliceEnabled) {
        var sy = -24 + (state.ctSlicePct / 100) * 48;
        var sPts = [proj(-155, sy, -155), proj(155, sy, -155), proj(155, sy, 155), proj(-155, sy, 155)];
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(sPts[0].x, sPts[0].y);
        for (var si = 1; si < 4; si += 1) ctx.lineTo(sPts[si].x, sPts[si].y);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Calibrated Micrometer Caliper Overlay
      if (state.caliperEnabled && state.caliperPts.length > 0) {
        ctx.save();
        var cp0 = state.caliperPts[0];
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(cp0.x, cp0.y, 4.5, 0, Math.PI * 2); ctx.fill();
        if (state.caliperPts.length >= 2) {
          var cp1 = state.caliperPts[1];
          ctx.beginPath(); ctx.arc(cp1.x, cp1.y, 4.5, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(cp0.x, cp0.y); ctx.lineTo(cp1.x, cp1.y); ctx.stroke();
          var distPx = Math.hypot(cp1.x - cp0.x, cp1.y - cp0.y);
          var umPerPx = 10 / Math.max(0.5, state.zoom);
          var distUm = Math.round(distPx * umPerPx);
          var distMil = (distUm / 25.4).toFixed(1);
          var lbl = distUm + ' µm (' + distMil + ' mil)';
          var mx = (cp0.x + cp1.x) * 0.5, my = (cp0.y + cp1.y) * 0.5 - 10;
          ctx.font = '700 10.5px ui-monospace, monospace';
          var tw = ctx.measureText(lbl).width;
          ctx.fillStyle = 'rgba(7,11,20,0.9)';
          ctx.fillRect(mx - tw * 0.5 - 5, my - 11, tw + 10, 15);
          ctx.strokeRect(mx - tw * 0.5 - 5, my - 11, tw + 10, 15);
          ctx.fillStyle = '#38bdf8';
          ctx.fillText(lbl, mx - tw * 0.5, my);
        }
        ctx.restore();
      }

      if (state.loupeEnabled && state.loupePos) {
        var lx = state.loupePos.x, ly = state.loupePos.y, lr = 68;
        var srcR = lr / 2.5;
        ctx.save();
        ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(offCanvas, lx - srcR, ly - srcR, srcR * 2, srcR * 2, lx - lr, ly - lr, lr * 2, lr * 2);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(lx, ly, lr, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.fillText('2.5× LOUPE', lx - 28, ly + lr + 14);
        ctx.restore();
      }

      // Console HUD & Calibrated 500 um scale bar
      ctx.save();
      ctx.fillStyle = 'rgba(7, 11, 20, 0.84)';
      ctx.fillRect(10, 10, 560, 24);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.strokeRect(10, 10, 560, 24);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText(
        comm.shortName + ' · ' + state.kv + ' kV / ' + state.ua + ' µA · Tilt ' + state.tiltDeg + '° · ' +
        (state.ctSliceEnabled ? ('3D-CT Z=' + state.ctSlicePct + '%') : '2D Real-Time') + ' · ' + state.palette.toUpperCase(),
        18, 25
      );

      ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
      ctx.fillRect(LOGICAL_W - 122, LOGICAL_H - 34, 110, 22);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(LOGICAL_W - 110, LOGICAL_H - 18);
      ctx.lineTo(LOGICAL_W - 60, LOGICAL_H - 18);
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 9.5px ui-monospace, monospace';
      ctx.fillText('500 µm', LOGICAL_W - 54, LOGICAL_H - 15);

      if (ev.visibilityStatus === 'HIDDEN_NEED_OBLIQUE') {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.92)';
        ctx.fillRect(10, LOGICAL_H - 34, 490, 24);
        ctx.fillStyle = '#fff';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillText('⚠ OBLIQUE TILT REQUIRED (>=' + mode.requiresObliqueDeg + '°) TO RESOLVE VERTICAL / HiP INTERFACE!', 18, LOGICAL_H - 18);
      }
      ctx.restore();

      ctx.restore();
      updateProfileSvg();
    }

    function updateTelemetry() {
      var ev = Data.evaluateXrayInspection(state);
      var comm = ev.commodity;
      var mode = ev.mode;

      if (autoTuneBtnRef) autoTuneBtnRef.disabled = state.blindActive;
      if (compareBarRef) compareBarRef.hidden = !state.compareMode;
      ['obvious', 'realistic', 'expert'].forEach(function (rid) {
        if (realismBtnRefs[rid]) realismBtnRefs[rid].classList.toggle('is-active', state.defectIntensity === rid);
      });

      if (kpiHost) {
        kpiHost.replaceChildren();
        [
          ['Tube Voltage / Current', state.kv + ' kV / ' + state.ua + ' µA'],
          ['Oblique Tilt / Azimuth', state.tiltDeg + '° / ' + Math.round(state.yawDeg) + '°'],
          ['Imaging Visibility', ev.visibilityStatus],
          ['Measured Void (Total)', ev.effVoidTotalPct + '%'],
          ['Max Single Void', ev.effVoidSinglePct + '%'],
          ['Defect Realism Tier', ev.realismTier.badge]
        ].forEach(function (it) {
          var kc = el('div', 'xr3d-kpi-card');
          kc.appendChild(el('div', 'xr3d-kpi-lbl', it[0]));
          kc.appendChild(el('div', 'xr3d-kpi-val', it[1]));
          kpiHost.appendChild(kc);
        });
      }

      if (verdictHost) {
        verdictHost.replaceChildren();
        var cls = ev.visibilityStatus === 'HIDDEN_NEED_OBLIQUE'
          ? 'is-warn'
          : (ev.verdict === 'PASS' ? 'is-pass' : 'is-fail');
        verdictHost.className = 'xr3d-verdict ' + cls;
        var titleTxt = state.blindActive
          ? ('Blind X-Ray Audit Active — Visibility: ' + ev.visibilityStatus + ' (' + ev.voidAssessment + ')')
          : ('Radiographic Disposition: ' + ev.verdict + ' — ' + mode.name);
        verdictHost.appendChild(el('strong', null, titleTxt));
        verdictHost.appendChild(el('p', null, ev.guidance));
        if (ev.borderlineAlert && !state.blindActive) {
          verdictHost.appendChild(el('div', 'xr3d-expert-tip', '⚠ ' + ev.borderlineAlert));
        }
        if (ev.expertTip) {
          verdictHost.appendChild(el('div', 'xr3d-expert-tip', '🔍 ' + ev.expertTip));
        }
        if (!state.blindActive) {
          verdictHost.appendChild(el('p', null, mode.criteriaRule + ' (' + ev.voidAssessment + ')'));
        }
      }

      if (blindHost) {
        blindHost.replaceChildren();
        if (state.blindActive) {
          blindHost.hidden = false;
          blindHost.appendChild(el('strong', null, '🕵️ Blind X-Ray Audit Challenge (Score: ' + state.blindScore + ' · Solved: ' + state.blindSolved + ')'));
          blindHost.appendChild(el('p', null, 'Tune kV, Oblique Tilt, and 3D-CT Slice to inspect the hidden sample, then diagnose the mode:'));
          var gSel = document.createElement('select');
          gSel.id = 'xr3dBlindGuessSelect';
          gSel.style.width = '100%';
          gSel.style.marginBottom = '8px';
          comm.modes.forEach(function (m) {
            var op = document.createElement('option');
            op.value = m.id; op.textContent = m.name;
            gSel.appendChild(op);
          });
          blindHost.appendChild(gSel);
          var row = el('div', 'xr3d-action-bar');
          var subBtn = el('button', 'xr3d-btn-primary', 'Submit Diagnosis');
          subBtn.id = 'xr3dBlindSubmitBtn';
          subBtn.type = 'button';
          subBtn.addEventListener('click', function () {
            if (gSel.value === state.modeId) {
              var pts = ev.realismTier ? ev.realismTier.blindBonusPts : 150;
              state.blindScore += pts;
              state.blindSolved += 1;
              state.blindFeedback = '✅ Correct! ' + mode.name + ' (+' + pts + ' pts)';
            } else {
              state.blindScore = Math.max(0, state.blindScore - 25);
              state.blindFeedback = '❌ Incorrect — check >=45° oblique tilt, kV contrast, and CT Z-slice!';
            }
            updateTelemetry();
          });
          var nxtBtn = el('button', 'xr3d-btn-sec', 'Next Blind Sample');
          nxtBtn.id = 'xr3dBlindNextBtn';
          nxtBtn.type = 'button';
          nxtBtn.addEventListener('click', function () {
            var idx = Math.floor(Math.random() * comm.modes.length);
            if (comm.modes[idx].id === state.modeId) idx = (idx + 1) % comm.modes.length;
            state.modeId = comm.modes[idx].id;
            state.blindFeedback = 'New blind sample loaded!';
            drawScene();
            updateTelemetry();
          });
          row.appendChild(subBtn);
          row.appendChild(nxtBtn);
          blindHost.appendChild(row);
          if (state.blindFeedback) {
            var fb = el('div', 'xr3d-val-pill', state.blindFeedback);
            fb.id = 'xr3dBlindStatus';
            fb.style.marginTop = '6px';
            blindHost.appendChild(fb);
          }
        } else {
          blindHost.hidden = true;
        }
      }

      if (guideHost) {
        guideHost.replaceChildren();
        var tabBar = el('div', 'xr3d-hub-tabs');
        tabBar.id = 'xr3dHubTabs';
        [
          ['atlas', 'xr3dTabBtnAtlas', '📋 Criteria & Failure Atlas'],
          ['calc', 'xr3dTabBtnCalc', '🧮 X-Ray Calculators (4)'],
          ['tutorials', 'xr3dTabBtnTutorials', '🎓 Masterclass Tutorials (6)'],
          ['specs', 'xr3dTabBtnSpecs', '📑 Spec Acceptance Matrix'],
          ['artifacts', 'xr3dTabBtnArtifacts', '🔬 Artifacts & False-Call Guide']
        ].forEach(function (tb) {
          var b = el('button', 'xr3d-tab-btn' + (state.activeHubTab === tb[0] ? ' is-active' : ''), tb[2]);
          b.id = tb[1];
          b.type = 'button';
          b.addEventListener('click', function () {
            state.activeHubTab = tb[0];
            updateTelemetry();
          });
          tabBar.appendChild(b);
        });
        guideHost.appendChild(tabBar);

        if (state.activeHubTab === 'atlas') {
          var gh = el('div', 'xr3d-stage-head');
          gh.appendChild(el('strong', null, 'Radiographic Inspection Criteria & Failure-Mode Atlas — ' + comm.name));
          gh.appendChild(el('span', 'xr3d-val-pill', comm.governingSpec + ' · Rec: ' + comm.recKv + ' kV / ' + comm.recTiltDeg + '° Tilt'));
          guideHost.appendChild(gh);
          guideHost.appendChild(el('p', 'xr3d-stage-hint', comm.description));

          if (!state.blindActive) {
            var gg = el('div', 'xr3d-guide-grid');
            [
              ['Visual Signature in X-Ray / CT', mode.visualSignature],
              ['Oblique Tilt & CT Z-Slice Strategy', mode.obliqueNote],
              ['Governing MIL-STD / IPC Acceptance Criteria', mode.specLimitText],
              ['Root Cause & Follow-On FA Verification', mode.rootCause + ' Follow-On FA: ' + mode.followOnFa]
            ].forEach(function (ci) {
              var gc = el('div', 'xr3d-guide-card');
              gc.appendChild(el('strong', null, ci[0]));
              gc.appendChild(el('div', null, ci[1]));
              gg.appendChild(gc);
            });
            guideHost.appendChild(gg);
          }

          var tw = el('div', 'xr3d-table-wrap');
          var tbl = el('table', 'xr3d-table');
          var thead = document.createElement('thead');
          var hr = document.createElement('tr');
          ['Mode', 'Severity', 'Required Tilt / CT Z', 'Voiding', 'Governing Criteria & Root Cause'].forEach(function (h) {
            hr.appendChild(el('th', null, h));
          });
          thead.appendChild(hr);
          tbl.appendChild(thead);
          var tbody = document.createElement('tbody');
          comm.modes.forEach(function (m) {
            var tr = document.createElement('tr');
            tr.appendChild(el('td', null, state.blindActive ? '[Hidden in Blind Mode]' : m.name));
            tr.appendChild(el('td', null, m.severity));
            tr.appendChild(el('td', null, (m.requiresObliqueDeg > 0 ? '>=' + m.requiresObliqueDeg + '° Oblique' : '0° Nadir') + ' / Z=' + m.optimalSliceZ + '%'));
            tr.appendChild(el('td', null, m.voidTotalPct + '% / ' + m.voidSinglePct + '%'));
            tr.appendChild(el('td', null, m.specLimitText));
            if (!state.blindActive) {
              tr.addEventListener('click', function () {
                state.modeId = m.id;
                if (modeSelRef) modeSelRef.value = m.id;
                drawScene();
                updateTelemetry();
              });
            }
            tbody.appendChild(tr);
          });
          tbl.appendChild(tbody);
          tw.appendChild(tbl);
          guideHost.appendChild(tw);
        } else if (state.activeHubTab === 'calc') {
          var cg = el('div', 'xr3d-calc-grid');
          var cs = state.calcState;

          // Calculator 1: Solder Joint Void Area % Evaluator
          var c1 = el('div', 'xr3d-calc-card');
          c1.appendChild(el('strong', null, '1. Solder Joint Void Area % Calculator (IPC-7095 / Space)'));
          var c1Out = el('div', 'xr3d-calc-out');
          var refreshVoidCalc = function () {
            var ds = String(cs.voidDiamsStr).split(',').map(function (x) { return Number(x.trim()); }).filter(function (n) { return n > 0; });
            var res = Data.computeVoidMetrics(cs.jointDiamUm, ds, state.specTier);
            c1Out.textContent = res.summary + ' (' + res.voidCount + ' voids)';
            c1Out.className = 'xr3d-calc-out ' + (res.verdict === 'PASS' ? 'is-pass' : 'is-fail');
          };
          var c1In = el('div', 'xr3d-calc-inputs');
          var fJd = el('label', 'xr3d-field'); fJd.appendChild(el('span', null, 'Ball / Pad Diameter (µm)'));
          var inJd = document.createElement('input'); inJd.type = 'number'; inJd.value = String(cs.jointDiamUm);
          inJd.addEventListener('input', function () { cs.jointDiamUm = Number(inJd.value) || 450; refreshVoidCalc(); });
          fJd.appendChild(inJd); c1In.appendChild(fJd);
          var fVd = el('label', 'xr3d-field'); fVd.appendChild(el('span', null, 'Void Diameters (µm, comma-sep)'));
          var inVd = document.createElement('input'); inVd.type = 'text'; inVd.value = cs.voidDiamsStr;
          inVd.addEventListener('input', function () { cs.voidDiamsStr = inVd.value; refreshVoidCalc(); });
          fVd.appendChild(inVd); c1In.appendChild(fVd);
          c1.appendChild(c1In); refreshVoidCalc(); c1.appendChild(c1Out); cg.appendChild(c1);

          // Calculator 2: Geometric Magnification & Penumbra Unsharpness
          var c2 = el('div', 'xr3d-calc-card');
          c2.appendChild(el('strong', null, '2. Geometric Magnification & Focal-Spot Penumbra'));
          var c2Out = el('div', 'xr3d-calc-out');
          var refreshMagCalc = function () {
            var res = Data.computeGeometricMagnification(cs.sddMm, cs.sodMm, cs.focalSpotUm, cs.pitchUm);
            c2Out.textContent = 'M = ' + res.magnification + '× · Penumbra = ' + res.penumbraUm + ' µm · Total Blur = ' + res.totalBlurUm + ' µm · ' + res.recommendation;
            c2Out.className = 'xr3d-calc-out ' + (res.resolves25umWire ? 'is-pass' : 'is-warn');
          };
          var c2In = el('div', 'xr3d-calc-inputs');
          [['SDD (mm)', 'sddMm'], ['SOD (mm)', 'sodMm'], ['Focal Spot (µm)', 'focalSpotUm'], ['Pixel Pitch (µm)', 'pitchUm']].forEach(function (pr) {
            var fl = el('label', 'xr3d-field'); fl.appendChild(el('span', null, pr[0]));
            var inp = document.createElement('input'); inp.type = 'number'; inp.step = '0.5'; inp.value = String(cs[pr[1]]);
            inp.addEventListener('input', function () { cs[pr[1]] = Number(inp.value) || 1; refreshMagCalc(); });
            fl.appendChild(inp); c2In.appendChild(fl);
          });
          c2.appendChild(c2In); refreshMagCalc(); c2.appendChild(c2Out); cg.appendChild(c2);

          // Calculator 3: Multi-Layer Beer-Lambert Transmission Curve
          var c3 = el('div', 'xr3d-calc-card');
          c3.appendChild(el('strong', null, '3. Multi-Layer Beer-Lambert Attenuation vs. kV'));
          var c3Out = el('div', 'xr3d-calc-out');
          var c3Svg = svgEl('svg', { class: 'xr3d-profile-svg', viewBox: '0 0 360 72' });
          var refreshStackCalc = function () {
            var stRes = Data.computeStackTransmission([
              { materialId: cs.stackMat1, thicknessMm: cs.stackT1 },
              { materialId: cs.stackMat2, thicknessMm: cs.stackT2 }
            ], state.kv);
            c3Out.textContent = 'At ' + state.kv + ' kV: Transmission = ' + stRes.totalPct + '% (optimal contrast window: 12%–65%)';
            c3Svg.replaceChildren();
            c3Svg.appendChild(svgEl('rect', { x: 0, y: 0, width: 360, height: 72, fill: '#080e1c', rx: 6 }));
            var pts = stRes.curve.map(function (pt, idx) {
              var px = (12 + (idx / Math.max(1, stRes.curve.length - 1)) * 336).toFixed(1);
              var py = (64 - pt.trans * 54).toFixed(1);
              return px + ',' + py;
            });
            c3Svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#10b981', 'stroke-width': '2', points: pts.join(' ') }));
          };
          var c3In = el('div', 'xr3d-calc-inputs');
          [['Layer 1 Mat', 'stackMat1', 'stackT1'], ['Layer 2 Mat', 'stackMat2', 'stackT2']].forEach(function (ly) {
            var fm = el('label', 'xr3d-field'); fm.appendChild(el('span', null, ly[0] + ' & mm'));
            var sel = document.createElement('select');
            Data.XRAY_MATERIALS.forEach(function (m) {
              var op = document.createElement('option'); op.value = m.id; op.textContent = m.name;
              if (m.id === cs[ly[1]]) op.selected = true;
              sel.appendChild(op);
            });
            sel.addEventListener('change', function () { cs[ly[1]] = sel.value; refreshStackCalc(); });
            var tin = document.createElement('input'); tin.type = 'number'; tin.step = '0.1'; tin.value = String(cs[ly[2]]);
            tin.addEventListener('input', function () { cs[ly[2]] = Number(tin.value) || 0.1; refreshStackCalc(); });
            fm.appendChild(sel); fm.appendChild(tin); c3In.appendChild(fm);
          });
          c3.appendChild(c3In); refreshStackCalc(); c3.appendChild(c3Svg); c3.appendChild(c3Out); cg.appendChild(c3);

          // Calculator 4: X-Ray Total Ionizing Dose (TID) Flight Gatekeeper
          var c4 = el('div', 'xr3d-calc-card');
          c4.appendChild(el('strong', null, '4. X-Ray Total Ionizing Dose (TID) Gatekeeper (JEP132)'));
          var c4Out = el('div', 'xr3d-calc-out');
          var refreshTidCalc = function () {
            var res = Data.computeXrayTidDose(cs.tidKv, cs.tidUa, cs.tidSod, cs.tidSec, cs.tidCuMm);
            c4Out.textContent = res.doseRateRadSec + ' rad/s · Total = ' + res.totalDoseRad + ' rad(Si) (' + res.totalDoseKrad + ' krad) — ' + res.guidance;
            c4Out.className = 'xr3d-calc-out ' + (res.riskLevel === 'SAFE' ? 'is-pass' : (res.riskLevel === 'CAUTION_NVM' ? 'is-warn' : 'is-fail'));
          };
          var c4In = el('div', 'xr3d-calc-inputs');
          [['kV', 'tidKv'], ['µA', 'tidUa'], ['SOD (mm)', 'tidSod'], ['Scan Time (s)', 'tidSec'], ['Cu Filter (mm)', 'tidCuMm']].forEach(function (pr) {
            var fl = el('label', 'xr3d-field'); fl.appendChild(el('span', null, pr[0]));
            var inp = document.createElement('input'); inp.type = 'number'; inp.step = '0.1'; inp.value = String(cs[pr[1]]);
            inp.addEventListener('input', function () { cs[pr[1]] = Number(inp.value) || 0; refreshTidCalc(); });
            fl.appendChild(inp); c4In.appendChild(fl);
          });
          c4.appendChild(c4In); refreshTidCalc(); c4.appendChild(c4Out); cg.appendChild(c4);

          guideHost.appendChild(cg);
        } else if (state.activeHubTab === 'tutorials') {
          var tg = el('div', 'xr3d-tut-grid');
          (Data.XRAY_TUTORIALS || []).forEach(function (tut) {
            var card = el('article', 'xr3d-tut-card');
            var th = el('div', 'xr3d-profile-head');
            th.appendChild(el('strong', null, tut.title));
            th.appendChild(el('span', 'xr3d-val-pill', tut.badge + ' · ' + tut.specRef));
            card.appendChild(th);
            card.appendChild(el('p', 'xr3d-stage-hint', tut.summary));
            var fmBox = el('div', 'xr3d-calc-out', tut.keyFormulas.join('   ||   '));
            card.appendChild(fmBox);
            var ul = el('ul', 'xr3d-tut-list');
            tut.checklistSteps.forEach(function (st) { ul.appendChild(el('li', null, st)); });
            card.appendChild(ul);
            card.appendChild(el('p', 'xr3d-stage-hint', '💡 Pro-Tip: ' + tut.proTip));
            if (tut.demoPreset) {
              var launchBtn = el('button', 'xr3d-btn-primary', '▶ Launch Live Lab View');
              launchBtn.type = 'button';
              launchBtn.addEventListener('click', function () {
                applyDemoPreset(tut.demoPreset);
              });
              card.appendChild(launchBtn);
            }
            tg.appendChild(card);
          });
          guideHost.appendChild(tg);
        } else if (state.activeHubTab === 'specs') {
          var sBar = el('div', 'xr3d-stage-head');
          sBar.appendChild(el('strong', null, 'Governing MIL-STD / IPC / NASA Radiographic Acceptance Matrix'));
          var sInp = document.createElement('input');
          sInp.id = 'xr3dSpecSearch';
          sInp.className = 'xr3d-spec-search';
          sInp.type = 'search';
          sInp.placeholder = 'Filter spec, commodity, or defect (e.g. HiP, 981, MLCC, PTH)...';
          sInp.value = state.specFilter;
          sBar.appendChild(sInp);
          guideHost.appendChild(sBar);

          var stw = el('div', 'xr3d-table-wrap');
          var stbl = el('table', 'xr3d-table');
          var sthead = document.createElement('thead');
          var shr = document.createElement('tr');
          ['Standard', 'Commodity', 'Feature', 'Class 2', 'Class 3 (Avionics)', 'Class S/V Space', 'Mandatory View'].forEach(function (h) {
            shr.appendChild(el('th', null, h));
          });
          sthead.appendChild(shr); stbl.appendChild(sthead);
          var stbody = document.createElement('tbody');
          var renderSpecRows = function () {
            stbody.replaceChildren();
            var q = state.specFilter.trim().toLowerCase();
            (Data.XRAY_SPEC_MATRIX || []).forEach(function (row) {
              var hay = [row.standard, row.commodity, row.feature, row.class2, row.class3, row.space, row.view].join(' ').toLowerCase();
              if (q && hay.indexOf(q) === -1) return;
              var tr = document.createElement('tr');
              [row.standard, row.commodity, row.feature, row.class2, row.class3, row.space, row.view].forEach(function (val) {
                tr.appendChild(el('td', null, val));
              });
              stbody.appendChild(tr);
            });
          };
          renderSpecRows();
          sInp.addEventListener('input', function () { state.specFilter = sInp.value; renderSpecRows(); });
          stbl.appendChild(stbody); stw.appendChild(stbl); guideHost.appendChild(stw);
        } else if (state.activeHubTab === 'artifacts') {
          var ag = el('div', 'xr3d-art-grid');
          (Data.XRAY_ARTIFACTS_GUIDE || []).forEach(function (art) {
            var card = el('article', 'xr3d-tut-card');
            card.appendChild(el('strong', null, art.title));
            card.appendChild(el('p', 'xr3d-stage-hint', '👀 Looks Like: ' + art.looksLike));
            card.appendChild(el('p', 'xr3d-stage-hint', '🔬 True Root Physics: ' + art.trueCause));
            card.appendChild(el('p', 'xr3d-stage-hint', '✅ How to Verify: ' + art.howToVerify));
            if (art.demoPreset) {
              var dBtn = el('button', 'xr3d-btn-sec', '🎯 Load Example on Stage');
              dBtn.type = 'button';
              dBtn.addEventListener('click', function () { applyDemoPreset(art.demoPreset); });
              card.appendChild(dBtn);
            }
            ag.appendChild(card);
          });
          guideHost.appendChild(ag);
        }
      }
    }

    function applyDemoPreset(preset) {
      if (!preset || state.blindActive) return;
      var c = Data.getCommodityById(preset.commodityId);
      state.commodityId = c.id;
      state.modeId = preset.modeId || c.modes[0].id;
      state.kv = preset.kv !== undefined ? preset.kv : c.recKv;
      state.tiltDeg = preset.tiltDeg !== undefined ? preset.tiltDeg : 0;
      state.ctSliceEnabled = Boolean(preset.ctSliceEnabled);
      state.ctSlicePct = preset.ctSlicePct !== undefined ? preset.ctSlicePct : 50;
      if (commSelRef) commSelRef.value = state.commodityId;
      if (modeSelRef) {
        modeSelRef.replaceChildren();
        c.modes.forEach(function (m) {
          var op = document.createElement('option'); op.value = m.id; op.textContent = m.name;
          if (m.id === state.modeId) op.selected = true;
          modeSelRef.appendChild(op);
        });
      }
      if (kvSlRef) { kvSlRef.value = String(state.kv); kvValRef.textContent = state.kv + ' kV'; }
      if (tiltSlRef) { tiltSlRef.value = String(state.tiltDeg); tiltValRef.textContent = state.tiltDeg + '°'; }
      if (ctSlRef) { ctSlRef.value = String(state.ctSlicePct); ctValRef.textContent = state.ctSlicePct + '%'; }
      drawScene();
      updateTelemetry();
      if (canvas && canvas.scrollIntoView) canvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function applyCameraPreset(preset) {
      state.activePreset = preset;
      if (preset === 'nadir') { state.tiltDeg = 0; state.yawDeg = 0; }
      else if (preset === 'oblique45') { state.tiltDeg = 55; state.yawDeg = -20; }
      else if (preset === 'grazing') { state.tiltDeg = 70; state.yawDeg = 0; }
      else if (preset === 'iso') { state.tiltDeg = 42; state.yawDeg = -32; }
      if (tiltSlRef) { tiltSlRef.value = String(state.tiltDeg); tiltValRef.textContent = state.tiltDeg + '°'; }
      drawScene();
      updateTelemetry();
    }

    function downloadTextFile(filename, content, mimeType) {
      try {
        var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      } catch (e) { /* ignore in headless */ }
    }

    function buildUi() {
      rootEl.replaceChildren();
      var grid = el('div', 'xr3d-grid');

      var stage = el('section', 'xr3d-stage-card');
      var head = el('div', 'xr3d-stage-head');
      head.appendChild(el('strong', null, '3D Volumetric X-Ray & CT Detector Stage'));
      var camBar = el('div', 'xr3d-cam-bar');
      [
        ['nadir', '0° Nadir Top-Down'],
        ['oblique45', '55° Oblique (HiP/PTH)'],
        ['grazing', '70° Grazing Side'],
        ['iso', '3D Isometric']
      ].forEach(function (cp) {
        var b = el('button', 'xr3d-pill-btn' + (state.activePreset === cp[0] ? ' is-active' : ''), cp[1]);
        b.type = 'button';
        b.addEventListener('click', function () {
          Array.from(camBar.querySelectorAll('button')).forEach(function (x) { x.classList.remove('is-active'); });
          b.classList.add('is-active');
          applyCameraPreset(cp[0]);
        });
        camBar.appendChild(b);
      });
      head.appendChild(camBar);
      stage.appendChild(head);

      var cWrap = el('div', 'xr3d-canvas-wrap');
      canvas = document.createElement('canvas');
      canvas.id = 'xr3dCanvas';
      canvas.className = 'xr3d-canvas';
      canvas.width = LOGICAL_W;
      canvas.height = LOGICAL_H;
      ctx = canvas.getContext('2d');
      cWrap.appendChild(canvas);
      stage.appendChild(cWrap);

      stage.appendChild(el('p', 'xr3d-stage-hint', 'Drag detector stage to orbit & tilt (0°–70°) · Scroll to zoom · Toggle 3D-CT Z-Slice, Line-Profile, or 2.5× Loupe below.'));

      // Live Attenuation Line-Profile Densitometer Card
      var profCard = el('div', 'xr3d-profile-card');
      var profHead = el('div', 'xr3d-profile-head');
      profHead.appendChild(el('strong', null, '📈 Live Attenuation Line-Profile Densitometer (0–100% Transmission)'));
      profileStatsRef = el('span', 'xr3d-val-pill', 'Y=250px');
      profileStatsRef.id = 'xr3dProfileStats';
      profHead.appendChild(profileStatsRef);
      profCard.appendChild(profHead);

      profileSvgRef = svgEl('svg', { id: 'xr3dProfileSvg', class: 'xr3d-profile-svg', 'aria-label': 'Radiographic attenuation line profile' });
      profCard.appendChild(profileSvgRef);

      var profCtrl = el('div', 'xr3d-action-bar');
      var pToggleBtn = el('button', 'xr3d-btn-sec is-active', '📏 Scanline Cursor: ON');
      pToggleBtn.id = 'xr3dProfileToggleBtn';
      pToggleBtn.type = 'button';
      pToggleBtn.addEventListener('click', function () {
        state.showProfileLine = !state.showProfileLine;
        pToggleBtn.textContent = '📏 Scanline Cursor: ' + (state.showProfileLine ? 'ON' : 'OFF');
        pToggleBtn.classList.toggle('is-active', state.showProfileLine);
        drawScene();
      });
      profCtrl.appendChild(pToggleBtn);
      var pySl = document.createElement('input');
      pySl.id = 'xr3dProfileYSlider';
      pySl.type = 'range';
      pySl.min = '40'; pySl.max = String(LOGICAL_H - 40); pySl.step = '2'; pySl.value = String(state.profileY);
      pySl.style.flex = '1';
      pySl.setAttribute('aria-label', 'Densitometer Scanline Y Position');
      pySl.addEventListener('input', function () {
        state.profileY = Number(pySl.value);
        drawScene();
      });
      profCtrl.appendChild(pySl);
      profCard.appendChild(profCtrl);
      stage.appendChild(profCard);

      var actBar = el('div', 'xr3d-action-bar');
      var ctBtn = el('button', 'xr3d-btn-sec', '🧊 3D-CT Z-Slice: OFF');
      ctBtn.id = 'xr3dCtToggleBtn';
      ctBtn.type = 'button';
      ctBtn.addEventListener('click', function () {
        state.ctSliceEnabled = !state.ctSliceEnabled;
        ctBtn.textContent = '🧊 3D-CT Z-Slice: ' + (state.ctSliceEnabled ? 'ON' : 'OFF');
        ctBtn.classList.toggle('is-active', state.ctSliceEnabled);
        drawScene();
        updateTelemetry();
      });
      actBar.appendChild(ctBtn);

      var voidBtn = el('button', 'xr3d-btn-sec is-active', '🎯 Void Overlay: ON');
      voidBtn.id = 'xr3dVoidOverlayBtn';
      voidBtn.type = 'button';
      voidBtnRef = voidBtn;
      voidBtn.addEventListener('click', function () {
        state.showVoidOverlay = !state.showVoidOverlay;
        voidBtn.textContent = '🎯 Void Overlay: ' + (state.showVoidOverlay ? 'ON' : 'OFF');
        voidBtn.classList.toggle('is-active', state.showVoidOverlay);
        drawScene();
      });
      actBar.appendChild(voidBtn);

      var cmpBtn = el('button', 'xr3d-btn-sec', '⚖️ Compare: Obvious vs. Subtle');
      cmpBtn.id = 'xr3dCompareBtn';
      cmpBtn.type = 'button';
      cmpBtn.addEventListener('click', function () {
        state.compareMode = !state.compareMode;
        cmpBtn.classList.toggle('is-active', state.compareMode);
        drawScene();
        updateTelemetry();
      });
      actBar.appendChild(cmpBtn);

      var loupeBtn = el('button', 'xr3d-btn-sec', '🔍 2.5× Loupe: OFF');
      loupeBtn.id = 'xr3dLoupeBtn';
      loupeBtn.type = 'button';
      loupeBtn.addEventListener('click', function () {
        state.loupeEnabled = !state.loupeEnabled;
        loupeBtn.textContent = '🔍 2.5× Loupe: ' + (state.loupeEnabled ? 'ON' : 'OFF');
        loupeBtn.classList.toggle('is-active', state.loupeEnabled);
        drawScene();
      });
      actBar.appendChild(loupeBtn);

      var iqiBtn = el('button', 'xr3d-btn-sec', '📏 IQI Phantom: OFF');
      iqiBtn.id = 'xr3dIqiBtn';
      iqiBtn.type = 'button';
      iqiBtn.addEventListener('click', function () {
        state.showIqi = !state.showIqi;
        iqiBtn.textContent = '📏 IQI Phantom: ' + (state.showIqi ? 'ON' : 'OFF');
        iqiBtn.classList.toggle('is-active', state.showIqi);
        drawScene();
      });
      actBar.appendChild(iqiBtn);

      var calBtn = el('button', 'xr3d-btn-sec', '📐 Caliper: OFF');
      calBtn.id = 'xr3dCaliperBtn';
      calBtn.type = 'button';
      calBtn.addEventListener('click', function () {
        state.caliperEnabled = !state.caliperEnabled;
        if (!state.caliperEnabled) state.caliperPts = [];
        calBtn.textContent = '📐 Caliper: ' + (state.caliperEnabled ? 'ON (Click 2 pts)' : 'OFF');
        calBtn.classList.toggle('is-active', state.caliperEnabled);
        drawScene();
      });
      actBar.appendChild(calBtn);

      autoTuneBtnRef = el('button', 'xr3d-btn-sec', '⚡ Auto-Optimize Setup');
      autoTuneBtnRef.id = 'xr3dAutoTuneBtn';
      autoTuneBtnRef.type = 'button';
      autoTuneBtnRef.addEventListener('click', function () {
        if (state.blindActive) return;
        var comm = Data.getCommodityById(state.commodityId);
        var mode = Data.getModeById(state.commodityId, state.modeId);
        state.kv = comm.recKv;
        state.tiltDeg = Math.max(mode.requiresObliqueDeg > 0 ? Math.max(50, mode.requiresObliqueDeg) : comm.recTiltDeg, 0);
        state.ctSlicePct = mode.optimalSliceZ;
        state.contrast = 122;
        state.brightness = 0;
        if (kvSlRef) { kvSlRef.value = String(state.kv); kvValRef.textContent = state.kv + ' kV'; }
        if (tiltSlRef) { tiltSlRef.value = String(state.tiltDeg); tiltValRef.textContent = state.tiltDeg + '°'; }
        if (ctSlRef) { ctSlRef.value = String(state.ctSlicePct); ctValRef.textContent = state.ctSlicePct + '%'; }
        if (conSlRef) { conSlRef.value = String(state.contrast); conValRef.textContent = state.contrast + '%'; }
        if (briSlRef) { briSlRef.value = String(state.brightness); briValRef.textContent = String(state.brightness); }
        drawScene();
        updateTelemetry();
      });
      actBar.appendChild(autoTuneBtnRef);

      var blindBtn = el('button', 'xr3d-btn-sec', '🕵️ Blind X-Ray Audit');
      blindBtn.id = 'xr3dBlindBtn';
      blindBtn.type = 'button';
      blindBtn.addEventListener('click', function () {
        state.blindActive = !state.blindActive;
        blindBtn.textContent = state.blindActive ? '🕵️ Exit Blind Audit' : '🕵️ Blind X-Ray Audit';
        blindBtn.classList.toggle('is-active', state.blindActive);
        if (state.blindActive) {
          var comm = Data.getCommodityById(state.commodityId);
          state.modeId = comm.modes[Math.floor(Math.random() * comm.modes.length)].id;
          state.showVoidOverlay = false;
          if (voidBtnRef) { voidBtnRef.textContent = '🎯 Void Overlay: OFF'; voidBtnRef.classList.remove('is-active'); }
          state.blindFeedback = 'Inspect the sample using Oblique Tilt, kV, and CT Z-Slice!';
        } else {
          state.blindFeedback = '';
        }
        if (modeSelRef) modeSelRef.disabled = state.blindActive;
        drawScene();
        updateTelemetry();
      });
      actBar.appendChild(blindBtn);

      var expMdBtn = el('button', 'xr3d-btn-sec', '📄 Export MD');
      expMdBtn.id = 'xr3dExportMdBtn';
      expMdBtn.type = 'button';
      expMdBtn.addEventListener('click', function () {
        var ev = Data.evaluateXrayInspection(state);
        downloadTextFile('xray-report-' + state.commodityId + '.md', Data.buildXrayReportMarkdown(ev, state), 'text/markdown;charset=utf-8');
      });
      actBar.appendChild(expMdBtn);

      var expCsvBtn = el('button', 'xr3d-btn-sec', '📊 Export CSV');
      expCsvBtn.id = 'xr3dExportCsvBtn';
      expCsvBtn.type = 'button';
      expCsvBtn.addEventListener('click', function () {
        var ev = Data.evaluateXrayInspection(state);
        downloadTextFile('xray-report-' + state.commodityId + '.csv', Data.buildXrayReportCsv(ev, state), 'text/csv;charset=utf-8');
      });
      actBar.appendChild(expCsvBtn);

      stage.appendChild(actBar);

      compareBarRef = el('div', 'xr3d-compare-bar');
      compareBarRef.hidden = true;
      compareBarRef.appendChild(el('span', 'xr3d-val-pill', '◀ Textbook / Extreme'));
      var cmpSl = document.createElement('input');
      cmpSl.id = 'xr3dCompareSlider';
      cmpSl.type = 'range'; cmpSl.min = '10'; cmpSl.max = '90'; cmpSl.step = '1'; cmpSl.value = String(state.compareSplitPct);
      cmpSl.style.flex = '1';
      cmpSl.setAttribute('aria-label', 'Obvious vs. Subtle Wipe Split');
      cmpSl.addEventListener('input', function () {
        state.compareSplitPct = Number(cmpSl.value);
        drawScene();
      });
      compareBarRef.appendChild(cmpSl);
      compareBarRef.appendChild(el('span', 'xr3d-val-pill', 'Expert Eye / Subtle ▶'));
      stage.appendChild(compareBarRef);

      grid.appendChild(stage);

      var panel = el('aside', 'xr3d-panel');
      blindHost = el('div', 'xr3d-blind-card');
      blindHost.id = 'xr3dBlindBox';
      blindHost.hidden = true;
      panel.appendChild(blindHost);

      panel.appendChild(el('div', 'xr3d-section-title', 'Commodity Family & Radiographic Mode'));

      var addSelect = function (id, label, items, getVal, getLbl, curVal, onChg) {
        var f = el('label', 'xr3d-field');
        f.appendChild(el('span', null, label));
        var s = document.createElement('select');
        s.id = id;
        items.forEach(function (it) {
          var op = document.createElement('option');
          op.value = getVal(it);
          op.textContent = getLbl(it);
          if (op.value === curVal) op.selected = true;
          s.appendChild(op);
        });
        s.addEventListener('change', function () { onChg(s.value, s); });
        f.appendChild(s);
        panel.appendChild(f);
        return s;
      };

      var populateModeOptions = function (comm) {
        if (!modeSelRef) return;
        modeSelRef.replaceChildren();
        comm.modes.forEach(function (m) {
          var op = document.createElement('option');
          op.value = m.id; op.textContent = m.name;
          if (m.id === state.modeId) op.selected = true;
          modeSelRef.appendChild(op);
        });
      };

      commSelRef = addSelect('xr3dCommoditySelect', 'EEE Commodity Type (10 Families)', Data.XRAY_COMMODITIES, function (x) { return x.id; }, function (x) { return x.name; }, state.commodityId, function (val) {
        var c = Data.getCommodityById(val);
        state.commodityId = c.id;
        state.modeId = c.modes[0].id;
        state.kv = c.recKv;
        if (kvSlRef) { kvSlRef.value = String(state.kv); kvValRef.textContent = state.kv + ' kV'; }
        populateModeOptions(c);
        drawScene();
        updateTelemetry();
      });

      modeSelRef = addSelect('xr3dModeSelect', 'Inspection Scenario / Failure Mode', comm0.modes, function (x) { return x.id; }, function (x) { return x.name; }, state.modeId, function (val) {
        state.modeId = val;
        var m = Data.getModeById(state.commodityId, val);
        state.ctSlicePct = m.optimalSliceZ;
        if (ctSlRef) { ctSlRef.value = String(state.ctSlicePct); ctValRef.textContent = state.ctSlicePct + '%'; }
        drawScene();
        updateTelemetry();
      });

      var rField = el('div', 'xr3d-field');
      rField.appendChild(el('span', null, 'Defect Subtlety & Realism Tier'));
      var rBar = el('div', 'xr3d-realism-bar');
      rBar.id = 'xr3dRealismBar';
      [
        ['obvious', 'xr3dRealismObvious', 'Textbook'],
        ['realistic', 'xr3dRealismRealistic', 'Realistic'],
        ['expert', 'xr3dRealismExpert', 'Expert Eye']
      ].forEach(function (rt) {
        var rb = el('button', 'xr3d-realism-btn' + (state.defectIntensity === rt[0] ? ' is-active' : ''), rt[2]);
        rb.id = rt[1];
        rb.type = 'button';
        rb.addEventListener('click', function () {
          state.defectIntensity = rt[0];
          state.compareMode = false;
          cmpBtn.classList.remove('is-active');
          if (rt[0] === 'expert' || state.blindActive) {
            state.showVoidOverlay = false;
          } else if (rt[0] === 'obvious') {
            state.showVoidOverlay = true;
          }
          if (voidBtnRef) {
            voidBtnRef.textContent = '🎯 Void Overlay: ' + (state.showVoidOverlay ? 'ON' : 'OFF');
            voidBtnRef.classList.toggle('is-active', state.showVoidOverlay);
          }
          drawScene();
          updateTelemetry();
        });
        realismBtnRefs[rt[0]] = rb;
        rBar.appendChild(rb);
      });
      rField.appendChild(rBar);
      panel.appendChild(rField);

      addSelect('xr3dSpecTierSelect', 'Governing Spec Tier', [
        { id: 'ipc_class3', name: 'IPC-7095 / IPC-6012 Class 3 (Avionics/Defense)' },
        { id: 'mil_space', name: 'MIL-STD-883 TM 2012 / NASA Space (Class S/K)' }
      ], function (x) { return x.id; }, function (x) { return x.name; }, state.specTier, function (val) {
        state.specTier = val;
        updateTelemetry();
      });

      addSelect('xr3dPaletteSelect', 'Radiographic Display Palette', [
        { id: 'standard', name: 'Standard Film Grayscale (Dark = Dense Metal)' },
        { id: 'inverted', name: 'Inverted Darkfield (Bright = Dense Metal)' },
        { id: 'thermal', name: 'Ironbow False-Color Attenuation Map' },
        { id: 'emboss', name: 'High-Contrast Edge-Enhanced Film' }
      ], function (x) { return x.id; }, function (x) { return x.name; }, state.palette, function (val) {
        state.palette = val;
        drawScene();
        updateTelemetry();
      });

      panel.appendChild(el('div', 'xr3d-section-title', 'X-Ray Tube, Window/Level, Tilt & CT Slice'));

      var makeSliderField = function (id, label, min, max, step, val, unit, onInp) {
        var f = el('label', 'xr3d-field');
        var hd = el('div', 'xr3d-slider-head');
        hd.appendChild(el('span', null, label));
        var vp = el('span', 'xr3d-val-pill', val + unit);
        hd.appendChild(vp);
        f.appendChild(hd);
        var sl = document.createElement('input');
        sl.id = id; sl.type = 'range'; sl.min = String(min); sl.max = String(max); sl.step = String(step); sl.value = String(val);
        sl.addEventListener('input', function () {
          var v = Number(sl.value);
          vp.textContent = v + unit;
          onInp(v);
        });
        f.appendChild(sl);
        return { field: f, sl: sl, vp: vp };
      };

      var kvObj = makeSliderField('xr3dKvSlider', 'Tube Voltage (kV — Penetration)', 45, 160, 5, state.kv, ' kV', function (v) { state.kv = v; drawScene(); updateTelemetry(); });
      kvSlRef = kvObj.sl; kvValRef = kvObj.vp; panel.appendChild(kvObj.field);

      var uaObj = makeSliderField('xr3dUaSlider', 'Tube Current (µA — Flux)', 40, 250, 10, state.ua, ' µA', function (v) { state.ua = v; drawScene(); updateTelemetry(); });
      panel.appendChild(uaObj.field);

      var wlRow = el('div', 'xr3d-wl-row');
      var conObj = makeSliderField('xr3dContrastSlider', 'W/L Contrast', 60, 200, 4, state.contrast, '%', function (v) { state.contrast = v; drawScene(); });
      conSlRef = conObj.sl; conValRef = conObj.vp; wlRow.appendChild(conObj.field);
      var briObj = makeSliderField('xr3dBrightnessSlider', 'W/L Brightness', -40, 40, 2, state.brightness, '', function (v) { state.brightness = v; drawScene(); });
      briSlRef = briObj.sl; briValRef = briObj.vp; wlRow.appendChild(briObj.field);
      panel.appendChild(wlRow);

      var tObj = makeSliderField('xr3dTiltSlider', 'Detector Oblique Tilt Angle', 0, 70, 5, state.tiltDeg, '°', function (v) { state.tiltDeg = v; drawScene(); updateTelemetry(); });
      tiltSlRef = tObj.sl; tiltValRef = tObj.vp; panel.appendChild(tObj.field);

      var cObj = makeSliderField('xr3dCtSliceSlider', '3D-CT Z-Slice Plane Depth', 10, 90, 2, state.ctSlicePct, '%', function (v) { state.ctSlicePct = v; drawScene(); updateTelemetry(); });
      ctSlRef = cObj.sl; ctValRef = cObj.vp; panel.appendChild(cObj.field);

      panel.appendChild(el('div', 'xr3d-section-title', 'Radiographic Telemetry & Disposition'));
      kpiHost = el('div', 'xr3d-kpi-grid');
      kpiHost.id = 'xr3dKpiGrid';
      panel.appendChild(kpiHost);

      verdictHost = el('div', 'xr3d-verdict');
      verdictHost.id = 'xr3dVerdictBox';
      panel.appendChild(verdictHost);

      grid.appendChild(panel);
      rootEl.appendChild(grid);

      guideHost = el('section', 'xr3d-guide-panel');
      guideHost.id = 'xr3dGuidePanel';
      rootEl.appendChild(guideHost);

      var dragging = false;
      var lastPt = null;
      canvas.addEventListener('pointerdown', function (e) {
        if (state.caliperEnabled) {
          var rect = canvas.getBoundingClientRect();
          var pt = {
            x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
            y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H
          };
          if (state.caliperPts.length >= 2) state.caliperPts = [pt];
          else state.caliperPts.push(pt);
          drawScene();
          return;
        }
        dragging = true;
        lastPt = { x: e.clientX, y: e.clientY };
        if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', function (e) {
        var rect = canvas.getBoundingClientRect();
        state.loupePos = {
          x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
          y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H
        };
        if (dragging && lastPt) {
          var dx = e.clientX - lastPt.x;
          var dy = e.clientY - lastPt.y;
          lastPt = { x: e.clientX, y: e.clientY };
          state.yawDeg = clamp(state.yawDeg + dx * 0.45, -160, 160);
          state.tiltDeg = clamp(Math.round(state.tiltDeg + dy * 0.35), 0, 70);
          if (tiltSlRef) { tiltSlRef.value = String(state.tiltDeg); tiltValRef.textContent = state.tiltDeg + '°'; }
          drawScene();
          updateTelemetry();
        } else if (state.loupeEnabled) {
          drawScene();
        }
      });
      canvas.addEventListener('pointerup', function () { dragging = false; lastPt = null; });
      canvas.addEventListener('pointerleave', function () { state.loupePos = null; if (state.loupeEnabled) drawScene(); });
      canvas.addEventListener('wheel', function (e) {
        e.preventDefault();
        state.zoom = clamp(state.zoom + (e.deltaY < 0 ? 0.1 : -0.1), 0.7, 3.0);
        drawScene();
      }, { passive: false });
    }

    buildUi();
    drawScene();
    updateTelemetry();

    return {
      getState: function () { return state; },
      applyCameraPreset: applyCameraPreset
    };
  }

  if (typeof document !== 'undefined') {
    root.addEventListener('DOMContentLoaded', function () {
      var host = document.getElementById('xray3dRoot');
      if (host) {
        root._xr3dInstance = mountXray3dLab(host);
      }
      var common = root.Lab3dCommon;
      if (common && typeof common.bindLabThemeToggle === 'function') {
        common.bindLabThemeToggle({
          buttonId: 'xr3dThemeToggle',
          lightLabel: '🌙 Lab Dark',
          darkLabel: '☀️ Lab Light',
          defaultTheme: document.documentElement.getAttribute('data-theme') || 'dark',
          storageTarget: root
        });
      } else {
        var THEME_KEY = 'dla-milspec-theme-v1';
        var resolveGlobalLabTheme = function () {
          try {
            var pref = window.localStorage.getItem(THEME_KEY);
            if (pref === 'light' || pref === 'parchment') return 'light';
            if (pref === 'dark' || pref === 'orbital' || pref === 'console' || pref === 'contrast') return 'dark';
            if (pref === 'system' && window.matchMedia) {
              return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
            }
          } catch (e) { /* ignore */ }
          return null;
        };
        var themeBtn = document.getElementById('xr3dThemeToggle');
        var applyLabTheme = function (themeName) {
          var t = themeName === 'light' ? 'light' : 'dark';
          document.documentElement.setAttribute('data-theme', t);
          if (themeBtn) themeBtn.textContent = t === 'dark' ? '☀️ Lab Light' : '🌙 Lab Dark';
        };
        var initialGlobalTheme = resolveGlobalLabTheme();
        if (initialGlobalTheme) applyLabTheme(initialGlobalTheme);
        if (themeBtn) {
          themeBtn.addEventListener('click', function () {
            var cur = document.documentElement.getAttribute('data-theme') || 'dark';
            var next = cur === 'dark' ? 'light' : 'dark';
            applyLabTheme(next);
            try { window.localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
          });
        }
        root.addEventListener('storage', function (e) {
          if (e && e.key === THEME_KEY) {
            var synced = resolveGlobalLabTheme();
            if (synced) applyLabTheme(synced);
          }
        });
      }
    });
  }

  return {
    mountXray3dLab: mountXray3dLab
  };
}));
