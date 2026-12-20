/*
 * DLA MilSpec Finder — Live 3D Wire-Bond Pull & Ball-Shear Mechanics Renderer & UI
 * High-DPI 3D perspective projection, procedural die/ceramic/leadframe/epoxy textures,
 * tubular 3D wire loop with stress heat-glow & animated rupture physics,
 * dynamic 3D force-vector arrows, MIL-STD-883 default hook marker,
 * Ball-Shear ram clearance simulator, and Force-vs-Displacement SVG telemetry.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var dataApi = root.Wirebond3dData || (typeof require === 'function' ? require('./wirebond-3d-data.js') : null);
  var api = factory(root, dataApi);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Wirebond3dEngine = api;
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

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function dampedSpring(rt, freq, decay) {
    return Math.exp(-decay * rt) * Math.sin(freq * rt);
  }

  function drawFractureBurst(ctx, proj, wx, wy, wz, rt, kind) {
    if (rt <= 0 || rt >= 1) return;
    var p0 = proj(wx, wy, wz);
    var alpha = Math.max(0, 1 - rt);
    ctx.save();

    // Expanding fracture shockwave ring
    var ringCol = kind === 'silicon' ? 'rgba(244, 63, 94, ' + (alpha * 0.75).toFixed(2) + ')'
      : (kind === 'imc' ? 'rgba(251, 146, 60, ' + (alpha * 0.7).toFixed(2) + ')'
        : 'rgba(253, 224, 71, ' + (alpha * 0.75).toFixed(2) + ')');
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 2.2 * (1 - rt * 0.5);
    ctx.beginPath();
    ctx.arc(p0.x, p0.y, 6 + rt * 32, 0, Math.PI * 2);
    ctx.stroke();

    // Deterministic ballistic micro-debris particles
    var count = kind === 'silicon' ? 14 : 11;
    for (var i = 0; i < count; i += 1) {
      var ang = (i / count) * Math.PI * 2 + 0.35;
      var spd = 22 + (i % 3) * 14;
      var px = wx + Math.cos(ang) * spd * rt;
      var py = wy + (Math.abs(Math.sin(ang)) * spd + 18) * rt - 38 * rt * rt;
      var pz = wz + Math.sin(ang * 1.7) * 16 * rt;
      var pp = proj(px, py, pz);
      var sz = (kind === 'silicon' ? 3.2 : 2.3) * (1 - rt * 0.65);
      ctx.fillStyle = kind === 'silicon'
        ? (i % 2 === 0 ? 'rgba(30, 41, 59, ' + alpha.toFixed(2) + ')' : 'rgba(244, 63, 94, ' + alpha.toFixed(2) + ')')
        : (kind === 'imc'
          ? 'rgba(180, 83, 9, ' + alpha.toFixed(2) + ')'
          : 'rgba(254, 240, 138, ' + alpha.toFixed(2) + ')');
      if (kind === 'silicon') {
        ctx.fillRect(pp.x - sz * 0.5, pp.y - sz * 0.5, sz * 1.3, sz);
      } else {
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, Math.max(0.8, sz), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function svgEl(tag, attrs, text) {
    var n = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
    }
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function playSnapSfx(kind, enabled) {
    if (!enabled || typeof root === 'undefined') return;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      if (!root._wb3dAudioCtx) root._wb3dAudioCtx = new AC();
      var ac = root._wb3dAudioCtx;
      if (ac.state === 'suspended' && typeof ac.resume === 'function') ac.resume();
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = kind === 'reject' ? 'sawtooth' : 'triangle';
      var t0 = ac.currentTime;
      osc.frequency.setValueAtTime(kind === 'snap' ? 680 : (kind === 'reject' ? 210 : 520), t0);
      osc.frequency.exponentialRampToValueAtTime(kind === 'snap' ? 190 : 340, t0 + 0.09);
      gain.gain.setValueAtTime(0.06, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.12);
    } catch (e) {
      // Ignore audio errors in headless environments
    }
  }

  var texCache = null;
  function getMicroTextures(ctx) {
    if (texCache) return texCache;
    texCache = {};
    if (typeof document === 'undefined') return texCache;
    try {
      var makePat = function (size, drawFn) {
        var c = document.createElement('canvas');
        c.width = size; c.height = size;
        var g = c.getContext('2d');
        if (!g) return null;
        drawFn(g, size);
        return ctx.createPattern(c, 'repeat');
      };
      texCache.ceramic = makePat(96, function (g, s) {
        g.fillStyle = '#cbd5e1';
        g.fillRect(0, 0, s, s);
        var seed = 2011;
        var rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        for (var i = 0; i < 1600; i += 1) {
          g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.20)' : 'rgba(71,85,105,0.16)';
          g.fillRect(Math.floor(rnd() * s), Math.floor(rnd() * s), 1, 1);
        }
      });
      texCache.die = makePat(64, function (g, s) {
        g.fillStyle = '#1e3a8a';
        g.fillRect(0, 0, s, s);
        g.strokeStyle = 'rgba(147,197,253,0.16)';
        g.lineWidth = 1;
        for (var k = 0; k < s; k += 8) {
          g.beginPath(); g.moveTo(k, 0); g.lineTo(k, s); g.stroke();
          g.beginPath(); g.moveTo(0, k); g.lineTo(s, k); g.stroke();
        }
        g.fillStyle = 'rgba(56,189,248,0.14)';
        g.fillRect(10, 10, 18, 18);
        g.fillRect(36, 36, 18, 18);
      });
      texCache.epoxy = makePat(48, function (g, s) {
        g.fillStyle = '#94a3b8';
        g.fillRect(0, 0, s, s);
        for (var i = 0; i < 90; i += 1) {
          g.fillStyle = i % 2 === 0 ? 'rgba(248,250,252,0.42)' : 'rgba(51,65,85,0.34)';
          g.fillRect((i * 23) % s, (i * 37) % s, 2, 1);
        }
      });
    } catch (e) {
      // Fallback safely
    }
    return texCache;
  }

  function create3dProjector(cam) {
    var cy = Math.cos(degToRad(cam.yaw));
    var sy = Math.sin(degToRad(cam.yaw));
    var cp = Math.cos(degToRad(cam.pitch));
    var sp = Math.sin(degToRad(cam.pitch));
    var dist = 540;
    var scale = 470 * cam.zoom;
    return function project(x, y, z) {
      // y is UP in world space; invert y for canvas screen Y
      var dx = x - cam.tx;
      var dy = y - cam.ty;
      var dz = z - cam.tz;
      var rx = dx * cy - dz * sy;
      var rz1 = dx * sy + dz * cy;
      var ry = dy * cp + rz1 * sp;
      var rz = -dy * sp + rz1 * cp;
      var d = Math.max(90, dist + rz);
      var f = scale / d;
      return {
        x: LOGICAL_W * 0.5 + rx * f,
        y: LOGICAL_H * 0.56 - ry * f,
        depth: rz,
        f: f
      };
    };
  }

  function drawPoly(ctx, pts, fill, stroke, lineWidth) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 1; ctx.stroke(); }
  }

  function drawBox3d(ctx, proj, x0, x1, y0, y1, z0, z1, colors) {
    // 8 corners; collect 5 visible faces (no bottom) and sort by depth
    var c = [
      proj(x0, y0, z0), proj(x1, y0, z0), proj(x1, y0, z1), proj(x0, y0, z1),
      proj(x0, y1, z0), proj(x1, y1, z0), proj(x1, y1, z1), proj(x0, y1, z1)
    ];
    var faces = [
      { pts: [c[4], c[5], c[6], c[7]], fill: colors.top, stroke: colors.edge },
      { pts: [c[0], c[1], c[5], c[4]], fill: colors.front, stroke: colors.edge },
      { pts: [c[3], c[2], c[6], c[7]], fill: colors.back || colors.front, stroke: colors.edge },
      { pts: [c[0], c[3], c[7], c[4]], fill: colors.side, stroke: colors.edge },
      { pts: [c[1], c[2], c[6], c[5]], fill: colors.side, stroke: colors.edge }
    ];
    faces.forEach(function (fc) {
      var avgD = 0;
      fc.pts.forEach(function (p) { avgD += p.depth; });
      fc.d = avgD / fc.pts.length;
    });
    faces.sort(function (a, b) { return b.d - a.d; });
    faces.forEach(function (fc) {
      drawPoly(ctx, fc.pts, fc.fill, fc.stroke, 0.9);
    });
  }

  function drawArrow3d(ctx, proj, pStart, pEnd, color, label) {
    var a = proj(pStart.x, pStart.y, pStart.z);
    var b = proj(pEnd.x, pEnd.y, pEnd.z);
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 6) return;
    var ux = dx / len;
    var uy = dy / len;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    var head = 9;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - ux * head - uy * 4.5, b.y - uy * head + ux * 4.5);
    ctx.lineTo(b.x - ux * head + uy * 4.5, b.y - uy * head - ux * 4.5);
    ctx.closePath();
    ctx.fill();

    if (label) {
      ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      var tw = ctx.measureText(label).width;
      var lx = clamp(b.x + 6, 8, LOGICAL_W - tw - 16);
      var ly = clamp(b.y - 6, 16, LOGICAL_H - 12);
      ctx.fillStyle = 'rgba(7, 11, 20, 0.86)';
      ctx.fillRect(lx - 4, ly - 11, tw + 8, 15);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx - 4, ly - 11, tw + 8, 15);
      ctx.fillStyle = color;
      ctx.fillText(label, lx, ly);
    }
    ctx.restore();
  }

  function drawTermination3d(ctx, proj, x, y, z, kind, wireColor, isCratered, isLifted, liftOffset) {
    var dy = isLifted ? liftOffset : 0;
    var baseP = proj(x, y, z);
    var topP = proj(x, y + dy, z);

    if (isCratered) {
      // Dark jagged silicon crater divot on pad
      ctx.save();
      ctx.fillStyle = '#090d16';
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(baseP.x, baseP.y, 13 * baseP.f, 7 * baseP.f, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    var p = topP;
    var s = p.f;
    ctx.save();
    if (kind === 'ball' || kind === 'stitch_on_bump') {
      // Au-Al IMC halo ring
      if (!isLifted) {
        ctx.fillStyle = 'rgba(217, 119, 6, 0.35)';
        ctx.beginPath();
        ctx.ellipse(baseP.x, baseP.y + 1, 14 * s, 7.5 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Squashed 3D nail-head ball
      var grad = ctx.createRadialGradient(p.x - 3 * s, p.y - 6 * s, 1, p.x, p.y - 3 * s, 13 * s);
      grad.addColorStop(0, '#fef08a');
      grad.addColorStop(0.5, '#f59e0b');
      grad.addColorStop(1, '#92400e');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 3 * s, 10.5 * s, 6.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Capillary concentric imprint
      ctx.strokeStyle = 'rgba(254, 249, 195, 0.65)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 4.5 * s, 5.5 * s, 3.0 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Wedge or crescent stitch foot
      var wW = kind === 'heavy_wedge' ? 18 : 13;
      var wH = kind === 'heavy_wedge' ? 8 : 5.5;
      ctx.fillStyle = wireColor;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 2 * s, wW * s, wH * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Compression bond tool ridges
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.moveTo(p.x - 6 * s, p.y - 3 * s);
      ctx.lineTo(p.x + 6 * s, p.y - 3 * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  function renderForceSvg(container, simPull, simShear, simNdpt, mode, phase, progress01) {
    if (!container) return;
    container.replaceChildren();
    var W = 540, H = 148;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'wb3d-chart-svg' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#070b14' }));

    var padL = 46, padR = 16, padT = 18, padB = 26;
    var pw = W - padL - padR;
    var ph = H - padT - padB;

    var limitGf = mode === 'shear'
      ? simShear.minShearGf
      : (mode === 'ndpt' ? simNdpt.proofLoadGf : simPull.minPullGf);
    var breakGf = mode === 'shear' ? simShear.breakShearGf : simPull.breakHookGf;
    var maxY = Math.max(limitGf * 1.4, breakGf * 1.25, 10);

    // Grid + limit line
    svg.appendChild(svgEl('line', { x1: padL, y1: padT, x2: padL, y2: padT + ph, stroke: '#475569', 'stroke-width': 1.1 }));
    svg.appendChild(svgEl('line', { x1: padL, y1: padT + ph, x2: padL + pw, y2: padT + ph, stroke: '#475569', 'stroke-width': 1.1 }));

    var limY = padT + ph - (limitGf / maxY) * ph;
    svg.appendChild(svgEl('line', { x1: padL, y1: limY, x2: padL + pw, y2: limY, stroke: '#fbbf24', 'stroke-width': 1.4, 'stroke-dasharray': '5,4' }));
    svg.appendChild(svgEl('text', { x: padL + 6, y: Math.max(12, limY - 4), fill: '#fbbf24', 'font-size': 9.5, 'font-weight': 700 },
      (mode === 'shear' ? 'JESD22-B116 Min: ' : (mode === 'ndpt' ? 'TM 2023 Proof Load (80%): ' : 'MIL-STD-883 Min: ')) + limitGf.toFixed(1) + ' gf'));

    var pts = [];
    var steps = 40;
    var activeT = clamp(progress01, 0, 1);

    if (mode === 'ndpt') {
      var peakTarget = simNdpt.survived ? simNdpt.proofLoadGf : breakGf;
      var peakT = 0.55;
      for (var ni = 0; ni <= steps; ni += 1) {
        var nt = ni / steps;
        if (nt > activeT && activeT > 0) break;
        var nf = 0;
        if (nt <= peakT) {
          nf = (nt / peakT) * peakTarget;
        } else if (simNdpt.survived) {
          nf = peakTarget * Math.max(0, 1 - (nt - peakT) / (1 - peakT));
        } else {
          nf = 0.03 * peakTarget;
        }
        var nx = padL + nt * pw;
        var ny = padT + ph - (nf / maxY) * ph;
        pts.push(nx.toFixed(1) + ',' + ny.toFixed(1));
      }
      if (pts.length > 1) {
        svg.appendChild(svgEl('polyline', { fill: 'none', stroke: simNdpt.survived ? '#10b981' : '#f43f5e', 'stroke-width': 2.4, points: pts.join(' ') }));
      }
      if (activeT >= peakT) {
        var pX = padL + peakT * pw;
        var pY = padT + ph - (peakTarget / maxY) * ph;
        svg.appendChild(svgEl('circle', { cx: pX, cy: pY, r: 4.5, fill: simNdpt.survived ? '#10b981' : '#f43f5e', stroke: '#fff', 'stroke-width': 1.2 }));
        svg.appendChild(svgEl('text', { x: Math.min(pX + 8, W - 140), y: Math.max(14, pY + 3), fill: simNdpt.survived ? '#34d399' : '#f87171', 'font-size': 9.5, 'font-weight': 700 },
          (simNdpt.survived ? 'NDPT Peak: ' : 'Screened Out: ') + peakTarget.toFixed(2) + ' gf'));
      }
    } else {
      // Force curve: 0..0.12 slack take-up, 0.12..0.62 elastic/plastic rise to breakGf, 0.62..1.0 sudden snap + recoil
      var breakT = 0.62;
      for (var i = 0; i <= steps; i += 1) {
        var t = i / steps;
        if (t > activeT && activeT > 0) break;
        var fNorm = 0;
        if (t <= breakT) {
          var u = t / breakT;
          fNorm = u < 0.15 ? (u / 0.15) * 0.08 : 0.08 + 0.92 * Math.pow((u - 0.15) / 0.85, 0.78);
        } else {
          fNorm = 0.03;
        }
        var x = padL + t * pw;
        var y = padT + ph - (fNorm * breakGf / maxY) * ph;
        pts.push(x.toFixed(1) + ',' + y.toFixed(1));
      }
      if (pts.length > 1) {
        svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#38bdf8', 'stroke-width': 2.4, points: pts.join(' ') }));
      }
      var peakX = padL + breakT * pw;
      var peakY = padT + ph - (breakGf / maxY) * ph;
      if (activeT >= breakT) {
        svg.appendChild(svgEl('circle', { cx: peakX, cy: peakY, r: 4.5, fill: '#f43f5e', stroke: '#fff', 'stroke-width': 1.2 }));
        svg.appendChild(svgEl('text', { x: Math.min(peakX + 8, W - 120), y: Math.max(14, peakY + 3), fill: '#f87171', 'font-size': 9.5, 'font-weight': 700 },
          'Rupture: ' + breakGf.toFixed(2) + ' gf'));
      }
    }

    svg.appendChild(svgEl('text', { x: 6, y: padT + 10, fill: '#94a3b8', 'font-size': 9 }, 'Force (gf)'));
    svg.appendChild(svgEl('text', { x: padL + pw - 96, y: H - 6, fill: '#94a3b8', 'font-size': 9 }, mode === 'shear' ? 'Ram Travel (µm)' : 'Hook Travel (µm)'));
    container.appendChild(svg);
  }

  function renderFbdSvg(container, sp) {
    if (!container || !sp) return;
    container.replaceChildren();
    var W = 260, H = 152;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'wb3d-chart-svg' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 6, fill: '#070b14' }));

    var cx = 130, cy = 66;
    // Horizontal reference
    svg.appendChild(svgEl('line', { x1: 24, y1: cy, x2: W - 24, y2: cy, stroke: '#334155', 'stroke-dasharray': '3,3' }));

    var phi = degToRad(sp.pullAngleDeg);
    var t1 = degToRad(sp.theta1Deg);
    var t2 = degToRad(sp.theta2Deg);

    // F_hook vector (upward/tilted)
    var hx = cx + Math.sin(phi) * 44;
    var hy = cy - Math.cos(phi) * 44;
    svg.appendChild(svgEl('line', { x1: cx, y1: cy, x2: hx, y2: hy, stroke: '#38bdf8', 'stroke-width': 2.5 }));
    svg.appendChild(svgEl('circle', { cx: hx, cy: hy, r: 3, fill: '#38bdf8' }));
    svg.appendChild(svgEl('text', { x: hx + 6, y: Math.max(14, hy + 2), fill: '#38bdf8', 'font-size': 9, 'font-weight': 700 }, 'F_hook (' + sp.breakHookGf + ' gf)'));

    // Leg 1 vector (down-left)
    var l1Len = clamp(28 * sp.k1, 22, 62);
    var l1x = cx - Math.cos(t1) * l1Len;
    var l1y = cy + Math.sin(t1) * l1Len;
    svg.appendChild(svgEl('line', { x1: cx, y1: cy, x2: l1x, y2: l1y, stroke: sp.k1 > 1.3 ? '#f43f5e' : '#fbbf24', 'stroke-width': 2.4 }));
    svg.appendChild(svgEl('text', { x: 8, y: Math.min(H - 22, l1y + 10), fill: sp.k1 > 1.3 ? '#f87171' : '#fcd34d', 'font-size': 8.5, 'font-weight': 700 },
      'F₁=' + sp.k1.toFixed(2) + '× (θ₁=' + sp.theta1Deg + '°)'));

    // Leg 2 vector (down-right)
    var l2Len = clamp(28 * sp.k2, 22, 62);
    var l2x = cx + Math.cos(t2) * l2Len;
    var l2y = cy + Math.sin(t2) * l2Len;
    svg.appendChild(svgEl('line', { x1: cx, y1: cy, x2: l2x, y2: l2y, stroke: sp.k2 > 1.3 ? '#f43f5e' : '#fbbf24', 'stroke-width': 2.4 }));
    svg.appendChild(svgEl('text', { x: W - 118, y: Math.min(H - 22, l2y + 10), fill: sp.k2 > 1.3 ? '#f87171' : '#fcd34d', 'font-size': 8.5, 'font-weight': 700 },
      'F₂=' + sp.k2.toFixed(2) + '× (θ₂=' + sp.theta2Deg + '°)'));

    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 4, fill: '#e0f2fe', stroke: '#38bdf8', 'stroke-width': 1.5 }));
    svg.appendChild(svgEl('text', { x: 10, y: H - 6, fill: '#94a3b8', 'font-size': 8 },
      'ΣFy = F₁sinθ₁ + F₂sinθ₂ = F_hook·cosφ'));
    container.appendChild(svg);
  }

  function renderForensicInsetSvg(container, sp, sh, ndpt, mode, phase, forensicMode) {
    if (!container) return;
    container.replaceChildren();
    var isSem = forensicMode === 'sem';
    var W = 260, H = 152;
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'wb3d-chart-svg' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 6, fill: isSem ? '#020408' : '#070b14' }));

    // Circular metallurgical microscope / SEM-BSE viewport
    var cx = 84, cy = 76, r = 56;
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: r + 2, fill: '#0f172a', stroke: isSem ? '#94a3b8' : '#475569', 'stroke-width': 2 }));
    svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: r, fill: isSem ? '#0a0f18' : '#1e293b' }));
    // Al bond pad square inside microscope (BSE low-Z dark gray vs Optical bright Al)
    svg.appendChild(svgEl('rect', { x: cx - 34, y: cy - 34, width: 68, height: 68, rx: 4, fill: isSem ? '#475569' : '#cbd5e1', stroke: '#64748b' }));

    var title = isSem ? '2,500× SEM-BSE Intact' : '500× Intact Bond';
    var detail = 'Run test to inspect fracture.';
    var accent = '#34d399';
    var wireMetalFill = isSem ? '#f8fafc' : (sp && (sp.wire.alloy === 'Cu' || sp.wire.alloy === 'PdCu') ? '#e8895c' : '#f59e0b');
    var wireRimStroke = isSem ? '#94a3b8' : '#92400e';

    if (mode === 'shear' && phase === 'ruptured') {
      if (sh.ramStatus === 'PAD_SCRAPE') {
        title = 'MODE 4: PAD SCRAPE';
        detail = 'Carbide ram gouged Al pad (<2.5 µm).';
        accent = '#fbbf24';
        svg.appendChild(svgEl('rect', { x: cx - 30, y: cy - 8, width: 60, height: 14, fill: '#1e293b' }));
        svg.appendChild(svgEl('line', { x1: cx - 30, y1: cy - 2, x2: cx + 30, y2: cy - 2, stroke: isSem ? '#e2e8f0' : '#f43f5e', 'stroke-width': 2 }));
      } else if (sh.ramStatus === 'TOOL_RIDE_OVER') {
        title = 'MODE 4: RIDE-OVER';
        detail = 'Ram skimmed top crown (>40% ball H).';
        accent = '#fbbf24';
        svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 22, fill: wireMetalFill, stroke: wireRimStroke }));
        svg.appendChild(svgEl('rect', { x: cx - 18, y: cy - 8, width: 36, height: 16, fill: '#fef08a', opacity: '0.65' }));
      } else if (sh.scenario.id === 'pad_cratering') {
        title = 'MODE 3: Si CRATER';
        detail = 'Conchoidal silicon divot pulled out.';
        accent = '#f87171';
        svg.appendChild(svgEl('polygon', { points: (cx - 18) + ',' + (cy - 6) + ' ' + (cx + 4) + ',' + (cy - 20) + ' ' + (cx + 22) + ',' + (cy + 4) + ' ' + (cx - 6) + ',' + (cy + 18), fill: '#020617', stroke: isSem ? '#e2e8f0' : '#f43f5e', 'stroke-width': 1.5 }));
      } else if (sh.verdict === 'FAIL') {
        title = 'MODE 1: BALL LIFT';
        detail = 'Low IMC (' + sh.imcCoveragePct + '%), clean lift.';
        accent = '#f87171';
        svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 20, fill: 'none', stroke: isSem ? '#cbd5e1' : '#64748b', 'stroke-dasharray': '3,2', 'stroke-width': 1.5 }));
      } else {
        title = 'MODE 2: BULK SMEAR';
        detail = 'Ductile ' + (sp ? sp.wire.alloy : 'Au') + ' shear across pad.';
        svg.appendChild(svgEl('ellipse', { cx: cx + 4, cy: cy, rx: 24, ry: 18, fill: wireMetalFill, stroke: wireRimStroke }));
        svg.appendChild(svgEl('line', { x1: cx - 14, y1: cy - 5, x2: cx + 22, y2: cy - 5, stroke: '#ffffff', 'stroke-width': 1.5 }));
        svg.appendChild(svgEl('line', { x1: cx - 14, y1: cy + 4, x2: cx + 20, y2: cy + 4, stroke: '#ffffff', 'stroke-width': 1.5 }));
      }
    } else if (phase === 'ruptured') {
      var wz = sp.winningZone;
      if (wz === 'bond1_lift' && sp.scenario.id === 'pad_cratering') {
        title = 'CODE 1: Si CRATER';
        detail = 'US over-power fractured Si under pad.';
        accent = '#f87171';
        svg.appendChild(svgEl('polygon', { points: (cx - 18) + ',' + (cy - 6) + ' ' + (cx + 4) + ',' + (cy - 20) + ' ' + (cx + 22) + ',' + (cy + 4) + ' ' + (cx - 6) + ',' + (cy + 18), fill: '#020617', stroke: isSem ? '#e2e8f0' : '#f43f5e', 'stroke-width': 1.5 }));
        if (isSem) {
          svg.appendChild(svgEl('line', { x1: cx - 12, y1: cy - 4, x2: cx + 12, y2: cy + 8, stroke: '#94a3b8', 'stroke-width': 1 }));
        }
      } else if (wz === 'bond1_lift' && (sp.scenario.id === 'kirkendall_voiding' || sp.scenario.id === 'cu_halogen_corrosion')) {
        title = sp.scenario.id === 'cu_halogen_corrosion' ? 'CODE 1: Cu-Al CORR' : 'CODE 1: KIRKENDALL';
        detail = sp.scenario.id === 'cu_halogen_corrosion' ? 'Halide attack dissolved Cu9Al4 rim.' : 'Porous purple-brown Au-Al IMC.';
        accent = '#f87171';
        svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 21, fill: isSem ? '#94a3b8' : '#7c2d12', opacity: '0.85' }));
        [[-8, -6], [7, -9], [10, 6], [-9, 8], [0, 0]].forEach(function (pt) {
          svg.appendChild(svgEl('circle', { cx: cx + pt[0], cy: cy + pt[1], r: 3.2, fill: '#020617' }));
        });
      } else if (wz === 'bond1_lift' || wz === 'bond2_lift') {
        title = 'CODE ' + sp.failureCode + ': BOND LIFT';
        detail = 'Bare witness ring — weak IMC/NSOL.';
        accent = '#f87171';
        svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 20, fill: 'none', stroke: isSem ? '#e2e8f0' : '#f43f5e', 'stroke-dasharray': '3,2', 'stroke-width': 1.5 }));
      } else {
        title = 'CODE ' + sp.failureCode + ': DUCTILE';
        detail = 'Necked cup-and-cone wire break.';
        svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 20, fill: wireMetalFill, stroke: wireRimStroke }));
        svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 7, fill: isSem ? '#cbd5e1' : '#fef08a', stroke: wireRimStroke, 'stroke-width': 1.5 }));
      }
    } else if (phase === 'ndpt_passed') {
      title = 'NDPT: INTACT';
      detail = 'Zero permanent set after proof load.';
      svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 20, fill: wireMetalFill, stroke: wireRimStroke }));
    } else {
      svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 20, fill: wireMetalFill, stroke: wireRimStroke }));
      svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 8, fill: isSem ? '#cbd5e1' : '#fef08a', opacity: '0.75' }));
    }

    // Scale bar & text readout on right half
    svg.appendChild(svgEl('line', { x1: 24, y1: H - 14, x2: 58, y2: H - 14, stroke: '#e2e8f0', 'stroke-width': 2 }));
    svg.appendChild(svgEl('text', { x: 24, y: H - 18, fill: '#cbd5e1', 'font-size': 8 }, isSem ? '5 µm' : '25 µm'));

    svg.appendChild(svgEl('text', { x: 148, y: 42, fill: accent, 'font-size': 9.5, 'font-weight': 800 }, title));
    svg.appendChild(svgEl('text', { x: 148, y: 60, fill: '#cbd5e1', 'font-size': 8.2 }, detail.slice(0, 22)));
    if (detail.length > 22) {
      svg.appendChild(svgEl('text', { x: 148, y: 72, fill: '#cbd5e1', 'font-size': 8.2 }, detail.slice(22, 46)));
    }
    svg.appendChild(svgEl('text', { x: 148, y: 98, fill: '#94a3b8', 'font-size': 8 }, isSem ? 'Mag: 2,500× SEM-BSE' : 'Mag: 500× Optical'));
    svg.appendChild(svgEl('text', { x: 148, y: 112, fill: '#94a3b8', 'font-size': 8 }, 'Wire: ' + (sp ? sp.wire.diaMil : 1.0) + ' mil ' + (sp ? sp.wire.alloy : 'Au')));
    container.appendChild(svg);
  }

  function renderEdsSpectrumSvg(container, guide) {
    if (!container || !guide) return;
    container.replaceChildren();
    var W = 520, H = 160;
    var svg = svgEl('svg', { id: 'wb3dEdsSvg', viewBox: '0 0 ' + W + ' ' + H, class: 'wb3d-chart-svg' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 6, fill: '#070b14' }));

    var padL = 38, padR = 16, padT = 22, padB = 26;
    var pw = W - padL - padR;
    var ph = H - padT - padB;
    var maxKev = 12.5;

    svg.appendChild(svgEl('line', { x1: padL, y1: padT, x2: padL, y2: padT + ph, stroke: '#475569', 'stroke-width': 1.1 }));
    svg.appendChild(svgEl('line', { x1: padL, y1: padT + ph, x2: padL + pw, y2: padT + ph, stroke: '#475569', 'stroke-width': 1.1 }));

    [0, 2, 4, 6, 8, 10, 12].forEach(function (kv) {
      var tx = padL + (kv / maxKev) * pw;
      svg.appendChild(svgEl('line', { x1: tx, y1: padT + ph, x2: tx, y2: padT + ph + 4, stroke: '#64748b' }));
      svg.appendChild(svgEl('text', { x: tx - 6, y: H - 8, fill: '#94a3b8', 'font-size': 8.5 }, kv));
    });
    svg.appendChild(svgEl('text', { x: W - 92, y: H - 8, fill: '#94a3b8', 'font-size': 8.5 }, 'Energy (keV)'));
    svg.appendChild(svgEl('text', { x: 6, y: padT + 8, fill: '#94a3b8', 'font-size': 8 }, 'Counts'));

    // Continuous Bremsstrahlung + Gaussian peaks
    var pts = [];
    var bins = 180;
    for (var i = 0; i <= bins; i += 1) {
      var kev = (i / bins) * maxKev;
      var base = 0.04 + 0.07 * Math.exp(-kev / 3.8);
      var yVal = base;
      guide.edsPeaks.forEach(function (pk) {
        var d = (kev - pk.kev) / 0.14;
        yVal += pk.relHeight * Math.exp(-0.5 * d * d);
      });
      var x = padL + (kev / maxKev) * pw;
      var y = padT + ph - clamp(yVal, 0, 1.05) * ph;
      pts.push(x.toFixed(1) + ',' + y.toFixed(1));
    }
    svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#38bdf8', 'stroke-width': 1.8, points: pts.join(' ') }));

    // Highlight peak stems & staggered labels
    var lastLabelX = -999;
    guide.edsPeaks.slice().sort(function (a, b) { return a.kev - b.kev; }).forEach(function (pk, idx) {
      var px = padL + (pk.kev / maxKev) * pw;
      var py = padT + ph - clamp(pk.relHeight + 0.06, 0, 1.05) * ph;
      var col = pk.isContaminant ? '#f43f5e' : '#34d399';
      svg.appendChild(svgEl('line', { x1: px.toFixed(1), y1: padT + ph, x2: px.toFixed(1), y2: py.toFixed(1), stroke: col, 'stroke-width': 1.5, 'stroke-dasharray': '2,2' }));
      svg.appendChild(svgEl('circle', { cx: px.toFixed(1), cy: py.toFixed(1), r: 3, fill: col }));
      var stagger = (px - lastLabelX) < 44 ? ((idx % 2 === 0) ? -12 : -22) : -7;
      lastLabelX = px;
      svg.appendChild(svgEl('text', { x: clamp(px - 14, padL, W - 52).toFixed(1), y: Math.max(11, py + stagger).toFixed(1), fill: col, 'font-size': 8.2, 'font-weight': 700 },
        pk.sym + ' ' + pk.kev.toFixed(2)));
    });

    svg.appendChild(svgEl('text', { x: W - 190, y: 14, fill: '#f87171', 'font-size': 8.2, 'font-weight': 700 }, '● Red = Defect / Contaminant'));
    svg.appendChild(svgEl('text', { x: W - 190, y: 24, fill: '#34d399', 'font-size': 8.2, 'font-weight': 700 }, '● Green = Nominal Matrix'));
    container.appendChild(svg);
  }

  function renderLotBarSvg(container, lot, activeCount) {
    if (!container || !lot) return;
    container.replaceChildren();
    var W = 520, H = 108;
    var svg = svgEl('svg', { id: 'wb3dLotBarSvg', viewBox: '0 0 ' + W + ' ' + H, class: 'wb3d-chart-svg' });
    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 6, fill: '#070b14' }));

    var limit = lot.minPullLimitGf || 1;
    var maxV = Math.max(limit * 1.4, lot.maxGf * 1.18, 5);
    var padL = 34, padR = 12, padT = 14, padB = 22;
    var pw = W - padL - padR;
    var ph = H - padT - padB;

    var limY = padT + ph - (limit / maxV) * ph;
    svg.appendChild(svgEl('line', { x1: padL, y1: limY, x2: padL + pw, y2: limY, stroke: '#fbbf24', 'stroke-width': 1.3, 'stroke-dasharray': '4,3' }));
    svg.appendChild(svgEl('text', { x: 4, y: limY + 3, fill: '#fbbf24', 'font-size': 8 }, limit.toFixed(1)));

    var n = lot.samples.length;
    var showN = activeCount !== undefined ? activeCount : n;
    var slot = pw / n;
    var bw = Math.max(12, slot * 0.62);

    for (var i = 0; i < showN; i += 1) {
      var s = lot.samples[i];
      var bx = padL + i * slot + (slot - bw) * 0.5;
      var bh = clamp((s.breakHookGf / maxV) * ph, 3, ph);
      var by = padT + ph - bh;
      var col = s.isProcessDefect ? '#f43f5e' : (s.pass ? '#10b981' : '#fbbf24');
      svg.appendChild(svgEl('rect', { x: bx.toFixed(1), y: by.toFixed(1), width: bw.toFixed(1), height: bh.toFixed(1), rx: 3, fill: col }));
      svg.appendChild(svgEl('text', { x: (bx + bw * 0.5 - 7).toFixed(1), y: Math.max(10, by - 3).toFixed(1), fill: '#e2e8f0', 'font-size': 7.5 }, 'C' + s.failureCode));
      svg.appendChild(svgEl('text', { x: (bx + bw * 0.5 - 4).toFixed(1), y: H - 6, fill: '#94a3b8', 'font-size': 8 }, '#' + s.wireNum));
    }
    container.appendChild(svg);
  }

  function mountWirebond3dLab(rootEl) {
    if (!rootEl || !Data) return null;

    var cfg0 = Data.BOND_CONFIGS[0];
    var state = {
      mode: 'pull', // 'pull' | 'shear'
      configId: cfg0.id,
      wireId: cfg0.defaultWireId,
      profileId: cfg0.defaultProfileId,
      spanUm: cfg0.spanUm,
      loopHeightUm: cfg0.loopHeightUm,
      stepHeightUm: cfg0.stepHeightUm,
      stage: 'preseal',
      scenarioId: 'healthy',
      hookPosPct: Data.getMilSpecDefaultHookPct({ configId: cfg0.id, profileId: cfg0.defaultProfileId, spanUm: cfg0.spanUm, loopHeightUm: cfg0.loopHeightUm, stepHeightUm: cfg0.stepHeightUm }),
      pullAngleDeg: 0,
      ramHeightUm: 5,
      ballHeightUm: 20,
      showVectors: true,
      soundEnabled: true,
      testPhase: 'ready', // 'ready' | 'running' | 'ruptured' | 'ndpt_passed'
      progress: 0,
      forming: false,
      formProgress: 0,
      lotResult: null,
      lotRunCount: 0,
      lotAnimStep: 0,
      mysteryActive: false,
      mysteryScore: 0,
      mysterySolved: 0,
      mysteryFeedback: '',
      forensicMode: 'optical', // 'optical' | 'sem'
      semInspectMode: 'sync', // 'sync' or specific scenarioId
      cutawayMode: false,
      thermalCycles: 0,
      useBonderTuner: false,
      bonderParams: { bondForceGf: 32, usPowerMw: 65, stageTempC: 180, efoCurrentMa: 34 },
      cam: { yaw: -22, pitch: 22, zoom: 1.05, tx: 0, ty: 20, tz: 0 },
      activePreset: 'iso'
    };

    var canvas = null;
    var ctx = null;
    var chartHost = null;
    var fbdHost = null;
    var forensicHost = null;
    var kpiHost = null;
    var verdictHost = null;
    var lotHost = null;
    var mysteryHost = null;
    var semHost = null;
    var tunerHost = null;
    var tunerStatusEl = null;
    var scenSelRef = null;
    var hookReadout = null;
    var hookSlider = null;
    var angleSlider = null;
    var angleReadout = null;
    var animId = null;
    var lotTimerId = null;
    var hookScreenPt = null;

    function getParams() {
      var common = {
        configId: state.configId,
        wireId: state.wireId,
        profileId: state.profileId,
        spanUm: state.spanUm,
        loopHeightUm: state.loopHeightUm,
        stepHeightUm: state.stepHeightUm,
        hookPosPct: state.hookPosPct,
        pullAngleDeg: state.pullAngleDeg,
        stage: state.stage,
        scenarioId: state.scenarioId,
        thermalCycles: state.thermalCycles,
        useBonderTuner: state.useBonderTuner,
        bonderParams: state.bonderParams
      };
      var simPull = Data.solveWirePullVectors(Object.assign({}, common, { appliedHookGf: 0 }));
      var simNdpt = Data.solveNdptScreen(common);
      var applied = 0;
      if (state.mode === 'ndpt') {
        if (state.testPhase === 'running') {
          var peakN = simNdpt.survived ? simNdpt.proofLoadGf : simPull.breakHookGf;
          applied = state.progress <= 0.55
            ? peakN * (state.progress / 0.55)
            : (simNdpt.survived ? peakN * (1 - (state.progress - 0.55) / 0.45) : simPull.breakHookGf);
        } else if (state.testPhase === 'ruptured') {
          applied = simPull.breakHookGf;
        }
      } else {
        applied = state.testPhase === 'ready'
          ? 0
          : (state.testPhase === 'ruptured' ? simPull.breakHookGf : simPull.breakHookGf * clamp(state.progress / 0.80, 0, 1));
      }
      simPull = Data.solveWirePullVectors(Object.assign({}, common, { appliedHookGf: applied }));
      var simShear = Data.solveBallShear({
        wireId: state.wireId,
        ballHeightUm: state.ballHeightUm,
        ramHeightUm: state.ramHeightUm,
        scenarioId: state.scenarioId,
        useBonderTuner: state.useBonderTuner,
        bonderParams: state.bonderParams
      });
      return { pull: simPull, shear: simShear, ndpt: simNdpt };
    }

    function setCameraPreset(preset) {
      state.activePreset = preset;
      if (preset === 'iso') state.cam = { yaw: -22, pitch: 22, zoom: 1.05, tx: 0, ty: 20, tz: 0 };
      else if (preset === 'side_xz') state.cam = { yaw: 0, pitch: 4, zoom: 1.15, tx: 0, ty: 25, tz: 0 };
      else if (preset === 'top') state.cam = { yaw: 0, pitch: 82, zoom: 1.05, tx: 0, ty: 0, tz: 0 };
      else if (preset === 'bond1_macro') state.cam = { yaw: -28, pitch: 18, zoom: 2.05, tx: -105, ty: 28, tz: 0 };
      else if (preset === 'bond2_macro') state.cam = { yaw: 28, pitch: 18, zoom: 2.05, tx: 105, ty: 5, tz: 0 };
      drawScene();
    }

    function drawScene() {
      if (!canvas) return;
      if (!ctx) ctx = canvas.getContext('2d');
      if (!ctx) return;
      var dpr = root.devicePixelRatio || 1;
      if (canvas.width !== LOGICAL_W * dpr || canvas.height !== LOGICAL_H * dpr) {
        canvas.width = LOGICAL_W * dpr;
        canvas.height = LOGICAL_H * dpr;
      }
      ctx.save();
      ctx.scale(dpr, dpr);

      // Cleanroom dark studio gradient background
      var bg = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      bg.addColorStop(0, '#070b14');
      bg.addColorStop(1, '#0f172a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      var tex = getMicroTextures(ctx);
      var proj = create3dProjector(state.cam);
      var res = getParams();
      var sp = res.pull;
      var sh = res.shear;
      var nd = res.ndpt;

      // World coordinate mapping: map spanUm into ~240 world units centered at x=0
      var wScale = 230 / Math.max(400, sp.spanUm);
      var x1W = -0.5 * sp.spanUm * wScale;
      var x2W = 0.5 * sp.spanUm * wScale;
      var y1W = sp.y1Um * wScale;
      var y2W = sp.y2Um * wScale;

      // Subtle floor reference grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (var gx = -180; gx <= 180; gx += 30) {
        var gp1 = proj(gx, -30, -110);
        var gp2 = proj(gx, -30, 110);
        ctx.beginPath(); ctx.moveTo(gp1.x, gp1.y); ctx.lineTo(gp2.x, gp2.y); ctx.stroke();
      }

      // 1. Ceramic substrate / Package base
      drawBox3d(ctx, proj, -180, 180, -30, -12, -88, 88, {
        top: tex.ceramic || '#cbd5e1',
        front: '#64748b',
        side: '#475569',
        edge: 'rgba(15,23,42,0.45)'
      });

      // 2. Right side: Leadframe post OR 2nd Die (for coplanar die-to-die)
      var postTopY = y2W;
      if (sp.config.id === 'die_to_die_flat') {
        drawBox3d(ctx, proj, 18, 165, -12, postTopY, -68, 68, {
          top: tex.die || '#1e3a8a',
          front: '#1e293b',
          side: '#0f172a',
          edge: '#38bdf8'
        });
      } else {
        // Raised or recessed Au/Cu Leadframe pedestal
        drawBox3d(ctx, proj, x2W - 34, 175, -12, postTopY, -65, 65, {
          top: '#d97706',
          front: '#92400e',
          side: '#78350f',
          edge: '#fbbf24'
        });
      }
      // Neighboring Bond 2 pads (z = -38, +38) + active Bond 2 Al/Au pad
      [-38, 0, 38].forEach(function (pz) {
        drawBox3d(ctx, proj, x2W - 14, x2W + 14, postTopY, postTopY + 1.8, pz - 12, pz + 12, {
          top: pz === 0 ? '#f8fafc' : '#cbd5e1',
          front: '#94a3b8',
          side: '#64748b',
          edge: pz === 0 ? '#fbbf24' : '#94a3b8'
        });
      });

      // 3. Left side: Conductive Ag-epoxy fillet + Silicon Die + Passivation + Al Bond Pads
      var dieTopY = y1W;
      drawBox3d(ctx, proj, -172, x1W + 34, -12, Math.max(-6, dieTopY - 14), -72, 72, {
        top: tex.epoxy || '#94a3b8',
        front: '#64748b',
        side: '#475569',
        edge: '#cbd5e1'
      });
      drawBox3d(ctx, proj, -165, x1W + 28, -10, dieTopY, -64, 64, {
        top: tex.die || '#1e3a8a',
        front: '#1e293b',
        side: '#0f172a',
        edge: '#60a5fa'
      });
      // Gold die busbar trace + passivation perimeter around Bond Pad 1
      drawBox3d(ctx, proj, -140, x1W - 22, dieTopY, dieTopY + 0.8, -46, 46, {
        top: 'rgba(56, 189, 248, 0.22)', front: '#1e3a8a', side: '#1e3a8a', edge: '#38bdf8'
      });
      [-38, 0, 38].forEach(function (pz) {
        drawBox3d(ctx, proj, x1W - 14, x1W + 14, dieTopY, dieTopY + 1.8, pz - 12, pz + 12, {
          top: pz === 0 ? '#e2e8f0' : '#94a3b8',
          front: '#94a3b8',
          side: '#64748b',
          edge: pz === 0 ? '#38bdf8' : '#64748b'
        });
      });

      // Faint neighboring reference wire arches for realistic package cavity context
      if (state.mode === 'pull') {
        [-38, 38].forEach(function (nz) {
          ctx.save();
          ctx.strokeStyle = (sp.wire.alloy === 'Cu' || sp.wire.alloy === 'PdCu')
            ? 'rgba(232, 137, 92, 0.25)'
            : (sp.wire.alloy === 'Au' ? 'rgba(251, 191, 36, 0.24)' : 'rgba(203, 213, 225, 0.24)');
          ctx.lineWidth = 2;
          ctx.beginPath();
          sp.restPoints.forEach(function (pt, idx) {
            var np = proj((pt.x - 0.5 * sp.spanUm) * wScale, pt.y * wScale + 2, nz);
            if (idx === 0) ctx.moveTo(np.x, np.y); else ctx.lineTo(np.x, np.y);
          });
          ctx.stroke();
          ctx.restore();
        });
      }

      // #10 Staggered Dual-Row Inner Low-Profile Tier
      if (sp.config.hasInnerRow) {
        var ix1 = x1W + 24;
        var ix2 = x2W - 24;
        [-22, 22].forEach(function (iz) {
          drawBox3d(ctx, proj, ix1 - 8, ix1 + 8, dieTopY, dieTopY + 1.6, iz - 8, iz + 8, {
            top: '#cbd5e1', front: '#64748b', side: '#475569', edge: '#38bdf8'
          });
          drawBox3d(ctx, proj, ix2 - 8, ix2 + 8, postTopY, postTopY + 1.6, iz - 8, iz + 8, {
            top: '#f8fafc', front: '#94a3b8', side: '#64748b', edge: '#fbbf24'
          });
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (var it = 0; it <= 16; it += 1) {
            var u = it / 16;
            var ipx = ix1 + (ix2 - ix1) * u;
            var ipy = dieTopY + (postTopY - dieTopY) * u + Math.sin(u * Math.PI) * 26;
            var ipp = proj(ipx, ipy, iz);
            if (it === 0) ctx.moveTo(ipp.x, ipp.y); else ctx.lineTo(ipp.x, ipp.y);
          }
          ctx.stroke();
          ctx.restore();
        });
      }

      // #10 Die Cross-Section Cutaway (exposing Al Pad, IMC, SiO2 ILD, and Sub-Pad Si Crater)
      if (state.cutawayMode) {
        var cutZ = 18;
        var cX0 = x1W - 24;
        var cX1 = x1W + 24;
        var yPadBot = dieTopY - 3;
        var yImcBot = dieTopY - 5.5;
        var ySioBot = dieTopY - 9.5;
        var ySiBot = dieTopY - 26;
        // Al Pad
        drawPoly(ctx, [proj(cX0, dieTopY, cutZ), proj(cX1, dieTopY, cutZ), proj(cX1, yPadBot, cutZ), proj(cX0, yPadBot, cutZ)], '#e2e8f0', '#64748b', 1);
        // IMC Layer (purple-brown for Au-Al Kirkendall, bronze for Cu-Al, amber for healthy)
        var imcCol = (sp.scenario.id === 'kirkendall_voiding' || sp.scenario.id === 'cu_halogen_corrosion')
          ? '#7c2d12'
          : ((sp.wire.alloy === 'Cu' || sp.wire.alloy === 'PdCu') ? '#d97706' : '#f59e0b');
        drawPoly(ctx, [proj(cX0 + 10, yPadBot, cutZ), proj(cX1 - 10, yPadBot, cutZ), proj(cX1 - 10, yImcBot, cutZ), proj(cX0 + 10, yImcBot, cutZ)], imcCol, '#78350f', 1);
        // SiO2 ILD dielectric
        drawPoly(ctx, [proj(cX0, yImcBot, cutZ), proj(cX1, yImcBot, cutZ), proj(cX1, ySioBot, cutZ), proj(cX0, ySioBot, cutZ)], '#0284c7', '#38bdf8', 1);
        // Bulk Silicon
        drawPoly(ctx, [proj(cX0, ySioBot, cutZ), proj(cX1, ySioBot, cutZ), proj(cX1, ySiBot, cutZ), proj(cX0, ySiBot, cutZ)], '#172554', '#60a5fa', 1);

        // Sub-pad cratering fracture lines if pad_cratering
        if (sp.scenario.id === 'pad_cratering') {
          var cr1 = proj(x1W - 14, ySioBot, cutZ);
          var cr2 = proj(x1W, ySiBot + 5, cutZ);
          var cr3 = proj(x1W + 14, ySioBot, cutZ);
          ctx.save();
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.moveTo(cr1.x, cr1.y); ctx.lineTo(cr2.x, cr2.y); ctx.lineTo(cr3.x, cr3.y); ctx.stroke();
          ctx.restore();
        }
        var cutLblP = proj(cX0 - 4, ySiBot - 6, cutZ);
        ctx.save();
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 9.5px ui-monospace, monospace';
        ctx.fillText('CUTAWAY: Al | IMC | SiO₂ | Si', cutLblP.x, cutLblP.y);
        ctx.restore();
      }

      // #9 Thermal-Cycling Heel Fatigue Ring at Bond 2
      if (state.thermalCycles > 0) {
        var b2FatP = proj(x2W, postTopY + 3, 0);
        ctx.save();
        ctx.strokeStyle = sp.fatigue && sp.fatigue.fatigueStatus === 'HEEL_FATIGUE_CRACK' ? '#f43f5e' : '#fbbf24';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 2]);
        ctx.beginPath();
        ctx.arc(b2FatP.x, b2FatP.y, 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      if (state.forming) {
        // #9 WATCH HOW THE BOND FORMS (3D Ceramic Capillary / Wedge Tool Animation)
        var fp = state.formProgress;
        var isBallFirst = sp.config.bond1Type === 'ball' || sp.config.bond1Type === 'stitch_on_bump';
        var toolX = x1W;
        var toolY = dieTopY + 2;
        var formMsg = '1. Capillary descends & melts EFO Free-Air Ball onto Al Pad (US + Heat)';

        if (fp < 0.28) {
          var d1p = fp / 0.28;
          toolX = x1W;
          toolY = dieTopY + 46 - 44 * Math.min(1, d1p * 1.4);
          // EFO Plasma Spark Wand melting wire tip into Free-Air Ball before touchdown
          if (isBallFirst && d1p >= 0.12 && d1p <= 0.52) {
            var efoP = proj(toolX + 12, toolY + 4, 0);
            var tipP = proj(toolX, toolY + 2, 0);
            ctx.save();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2.4;
            ctx.beginPath(); ctx.moveTo(efoP.x + 14, efoP.y + 4); ctx.lineTo(efoP.x, efoP.y); ctx.stroke();
            ctx.strokeStyle = 'rgba(186, 230, 253, 0.92)';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(efoP.x, efoP.y); ctx.lineTo(tipP.x, tipP.y); ctx.stroke();
            ctx.fillStyle = '#fef08a';
            ctx.beginPath(); ctx.arc(tipP.x, tipP.y, 4.5, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
          if (d1p > 0.55) {
            // High-frequency ultrasonic scrub micro-vibration + expanding acoustic rings
            var scrubX = Math.sin(d1p * 75) * 1.8;
            drawTermination3d(ctx, proj, x1W + scrubX, dieTopY + 1.8, 0, sp.config.bond1Type, sp.wire.color, false, false, 0);
            var sparkP = proj(x1W, dieTopY + 4, 0);
            ctx.save();
            for (var ri = 0; ri < 2; ri += 1) {
              var rr = ((d1p - 0.55) * 45 + ri * 10) % 28;
              ctx.strokeStyle = 'rgba(253, 224, 71, ' + (1 - rr / 28).toFixed(2) + ')';
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.ellipse(sparkP.x, sparkP.y, 8 + rr, 4 + rr * 0.5, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }
          formMsg = isBallFirst
            ? '1. EFO Plasma melts Free-Air Ball -> Ultrasonic scrub forms Au/Cu-Al IMC'
            : '1. Ultrasonic wedge clamps & scrubs 1st bond onto die Al pad';
        } else if (fp < 0.75) {
          drawTermination3d(ctx, proj, x1W, dieTopY + 1.8, 0, sp.config.bond1Type, sp.wire.color, false, false, 0);
          var lp = (fp - 0.28) / 0.47;
          var idxMax = Math.max(1, Math.floor(lp * (sp.restPoints.length - 1)));
          var partialPts = [];
          for (var pi = 0; pi <= idxMax; pi += 1) {
            var rpt = sp.restPoints[pi];
            partialPts.push({ x: (rpt.x - 0.5 * sp.spanUm) * wScale, y: rpt.y * wScale + 2, z: 0 });
          }
          var lastPt = partialPts[partialPts.length - 1];
          toolX = lastPt.x;
          toolY = lastPt.y;
          ctx.save();
          ctx.strokeStyle = sp.wire.color;
          ctx.lineWidth = clamp(2.2 + sp.wire.diaMil * 1.15, 2.5, 11);
          ctx.lineCap = 'round';
          ctx.beginPath();
          partialPts.forEach(function (pw, ix) {
            var p2 = proj(pw.x, pw.y, pw.z);
            if (ix === 0) ctx.moveTo(p2.x, p2.y); else ctx.lineTo(p2.x, p2.y);
          });
          ctx.stroke();
          ctx.restore();
          formMsg = '2. Reverse-kink & loop trajectory feeds ' + sp.wire.label + ' toward Bond 2';
        } else {
          drawTermination3d(ctx, proj, x1W, dieTopY + 1.8, 0, sp.config.bond1Type, sp.wire.color, false, false, 0);
          drawTermination3d(ctx, proj, x2W, postTopY + 1.8, 0, sp.config.bond2Type, sp.wire.color, false, false, 0);
          ctx.save();
          ctx.strokeStyle = sp.wire.color;
          ctx.lineWidth = clamp(2.2 + sp.wire.diaMil * 1.15, 2.5, 11);
          ctx.beginPath();
          sp.restPoints.forEach(function (rpt, ix) {
            var p2 = proj((rpt.x - 0.5 * sp.spanUm) * wScale, rpt.y * wScale + 2, 0);
            if (ix === 0) ctx.moveTo(p2.x, p2.y); else ctx.lineTo(p2.x, p2.y);
          });
          ctx.stroke();
          ctx.restore();
          var r2p = (fp - 0.75) / 0.25;
          toolX = x2W;
          toolY = postTopY + 2 + (r2p > 0.55 ? (r2p - 0.55) * 110 : 0);
          formMsg = r2p <= 0.55
            ? '3. Tool stamps 2nd crescent stitch / wedge & breaks tail'
            : '4. Clamp closes & tool retracts — Bond complete!';
        }

        // Draw 3D Ceramic Capillary / Ultrasonic Wedge Tool
        var tTip = proj(toolX, toolY, 0);
        var tMid = proj(toolX, toolY + 34, 0);
        var tTop = proj(toolX, toolY + 74, 0);
        ctx.save();
        ctx.strokeStyle = isBallFirst ? '#e2e8f0' : '#94a3b8';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(tMid.x, tMid.y); ctx.lineTo(tTop.x, tTop.y); ctx.stroke();
        ctx.fillStyle = isBallFirst ? '#f8fafc' : '#64748b';
        ctx.beginPath();
        ctx.moveTo(tTip.x, tTip.y);
        ctx.lineTo(tMid.x - 6, tMid.y);
        ctx.lineTo(tMid.x + 6, tMid.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
        ctx.fillRect(10, LOGICAL_H - 36, 520, 24);
        ctx.strokeStyle = '#fbbf24';
        ctx.strokeRect(10, LOGICAL_H - 36, 520, 24);
        ctx.fillStyle = '#fde68a';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.fillText(formMsg, 18, LOGICAL_H - 20);
        ctx.restore();
      } else if (state.mode === 'shear') {
        // BALL SHEAR MODE (0..0.30 approach, 0.30..0.62 plastic squash, 0.62..1.00 shear/lift/crater/scrape)
        var sProg = state.testPhase === 'ready' ? 0 : (state.testPhase === 'ruptured' ? 1 : clamp(state.progress, 0, 1));
        var RUPTURE_S = 0.62;
        var postS = sProg > RUPTURE_S ? clamp((sProg - RUPTURE_S) / (1 - RUPTURE_S), 0, 1) : 0;
        var preS = clamp(sProg / RUPTURE_S, 0, 1);
        var squashPhase = sProg >= 0.28 && sProg < RUPTURE_S ? clamp((sProg - 0.28) / (RUPTURE_S - 0.28), 0, 1) : 0;
        var isCrater = sh.scenario.id === 'pad_cratering' && sProg >= RUPTURE_S;

        // Progressive brushed Au/Cu smear plateau on pad for Mode 2 Bulk Shear
        if (sProg >= RUPTURE_S && sh.ramStatus === 'OPTIMAL' && !isCrater && sh.verdict === 'PASS') {
          var smP = proj(x1W + 10 * easeOutCubic(postS), dieTopY + 2.0, 0);
          ctx.save();
          ctx.fillStyle = sp.wire.color;
          ctx.beginPath();
          ctx.ellipse(smP.x, smP.y, (10 + 10 * easeOutCubic(postS)) * smP.f, 6 * smP.f, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Pad gouge trench for Mode 4 PAD_SCRAPE
        if (sProg >= RUPTURE_S && sh.ramStatus === 'PAD_SCRAPE') {
          var gStart = proj(x1W - 18, dieTopY + 2.0, 0);
          var gEnd = proj(x1W + 24 * easeOutCubic(postS), dieTopY + 2.0, 0);
          ctx.save();
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(gStart.x, gStart.y); ctx.lineTo(gEnd.x, gEnd.y); ctx.stroke();
          ctx.restore();
        }

        var ballSlideX = sh.ramStatus === 'TOOL_RIDE_OVER'
          ? squashPhase * 2.5
          : (sProg < RUPTURE_S ? squashPhase * 4.5 : 4.5 + 34 * easeOutCubic(postS));
        var ballJumpY = (sh.verdict === 'FAIL' && sh.ramStatus === 'OPTIMAL' && sProg >= RUPTURE_S)
          ? Math.sin(postS * Math.PI) * 14
          : 0;
        drawTermination3d(ctx, proj, x1W + ballSlideX, dieTopY + 1.8 + ballJumpY, 0, 'ball', sp.wire.color, isCrater, false, 0);

        if (sProg >= RUPTURE_S && postS < 0.95) {
          drawFractureBurst(ctx, proj, x1W + 8, dieTopY + 6, 0, postS,
            isCrater ? 'silicon' : (sh.verdict === 'FAIL' ? 'imc' : 'metal'));
        }

        // Micron clearance guide bands (2.5 um floor, 40% ball ceiling)
        var minClearY = dieTopY + 1.8 + 2.5 * 0.55;
        var maxClearY = dieTopY + 1.8 + sh.maxSafeRamUm * 0.55;
        var g1 = proj(x1W - 55, minClearY, 16);
        var g2 = proj(x1W + 28, minClearY, 16);
        var g3 = proj(x1W - 55, maxClearY, 16);
        var g4 = proj(x1W + 28, maxClearY, 16);
        ctx.save();
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
        ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(g3.x, g3.y); ctx.lineTo(g4.x, g4.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // Chamfered Tungsten-Carbide Ram tool positioned at ramHeightUm above dieTopY
        var ramClearW = clamp(sh.ramHeightUm * 0.55, 1.2, 22);
        var ramX = x1W - 36 + preS * 24 + postS * 34;
        var ramColor = sh.ramStatus === 'OPTIMAL' ? '#10b981' : '#f43f5e';
        drawBox3d(ctx, proj, ramX - 26, ramX, dieTopY + 1.8 + ramClearW, dieTopY + 42, -16, 16, {
          top: '#94a3b8', front: '#64748b', side: '#475569', edge: ramColor
        });

        drawArrow3d(ctx, proj, { x: ramX - 24, y: dieTopY + 22, z: 0 }, { x: ramX + 16, y: dieTopY + 22, z: 0 }, ramColor,
          'Shear Ram @ ' + sh.ramHeightUm.toFixed(1) + ' µm (' + sh.ramStatus + ')');
      } else {
        // WIRE PULL / NDPT MODE — 0..0.44 curve-to-taut morph, 0.44..0.62 peak tension, 0.62..1.00 live rupture/unload
        var RUPTURE_T = 0.62;
        var isLotPulse = state.lotAnimStep > 0 && state.lotResult;
        var lotSample = isLotPulse ? state.lotResult.samples[state.lotAnimStep - 1] : null;
        var activeHookPct = lotSample ? lotSample.hookPosPct : sp.hookPosPct;
        var activeHookX = ((activeHookPct / 100) * sp.spanUm - 0.5 * sp.spanUm) * wScale;
        var pNow = state.testPhase === 'ready'
          ? 0
          : (state.testPhase === 'ruptured'
            ? 1
            : (state.testPhase === 'ndpt_passed' ? 1 : clamp(state.progress, 0, 1)));

        var hookX = activeHookX;
        var restIdx = Math.round((activeHookPct / 100) * (sp.restPoints.length - 1));
        var hookYRest = sp.restPoints[clamp(restIdx, 0, sp.restPoints.length - 1)].y * wScale;
        var hookYTaut = sp.hookYUm * wScale;

        var isRuptured = state.testPhase === 'ruptured' || (state.testPhase === 'running' && state.mode === 'pull' && pNow >= RUPTURE_T);
        var rt = isRuptured ? (state.testPhase === 'ruptured' ? 1 : clamp((pNow - RUPTURE_T) / (1 - RUPTURE_T), 0, 1)) : 0;

        var stretchAlpha = 0;
        if (state.mode === 'ndpt' && (state.testPhase === 'running' || state.testPhase === 'ndpt_passed')) {
          stretchAlpha = pNow <= 0.55 ? easeInOutCubic(pNow / 0.55) * 0.72 : (nd.survived ? (1 - easeInOutCubic((pNow - 0.55) / 0.45)) * 0.72 : 0.72);
        } else if (!isRuptured) {
          stretchAlpha = easeInOutCubic(clamp(pNow / 0.44, 0, 1));
        } else {
          stretchAlpha = 1;
        }

        // Tension micro-vibration right before rupture (0.44..0.62)
        var peakVib = (!isRuptured && state.testPhase === 'running' && pNow > 0.44)
          ? Math.sin(pNow * 140) * 0.65
          : 0;
        var hookY = hookYRest + (hookYTaut - hookYRest) * stretchAlpha + peakVib;

        // MIL-STD-883 Default Apex Crosshair Marker
        var milX = ((sp.milSpecHookPct / 100) * sp.spanUm - 0.5 * sp.spanUm) * wScale;
        var milY = sp.restPoints[Math.round((sp.milSpecHookPct / 100) * (sp.restPoints.length - 1))].y * wScale;
        var milP = proj(milX, milY, 0);
        ctx.save();
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(milP.x, milP.y, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#10b981';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.fillText('MIL-STD Apex (' + sp.milSpecHookPct + '%)', milP.x + 11, milP.y - 4);
        ctx.restore();

        // Terminations with smooth animated lift & cratering
        var b1Lift = isRuptured && sp.winningZone === 'bond1_lift';
        var b1Crater = b1Lift && sp.scenario.id === 'pad_cratering';
        var b2Lift = isRuptured && sp.winningZone === 'bond2_lift';
        var b1LiftAmt = b1Lift ? (26 * easeOutCubic(rt) - 3 * dampedSpring(rt, 14, 4)) : 0;
        var b2LiftAmt = b2Lift ? (24 * easeOutCubic(rt) - 3 * dampedSpring(rt, 14, 4)) : 0;

        // Radial spiderweb pad cracks on cratering
        if (b1Crater) {
          var cp0 = proj(x1W, dieTopY + 1.9, 0);
          ctx.save();
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 1.4;
          for (var ci = 0; ci < 6; ci += 1) {
            var ca = (ci / 6) * Math.PI * 2 + 0.2;
            var cl = (8 + (ci % 2) * 5) * Math.min(1, rt * 2.2);
            ctx.beginPath();
            ctx.moveTo(cp0.x, cp0.y);
            ctx.lineTo(cp0.x + Math.cos(ca) * cl, cp0.y + Math.sin(ca) * cl * 0.55);
            ctx.stroke();
          }
          ctx.restore();
        }

        drawTermination3d(ctx, proj, x1W, dieTopY + 1.8, 0, sp.config.bond1Type, sp.wire.color, b1Crater, b1Lift, b1LiftAmt);
        drawTermination3d(ctx, proj, x2W, postTopY + 1.8, 0, sp.config.bond2Type, sp.wire.color, false, b2Lift, b2LiftAmt);

        // Continuous Curve-to-Taut Interpolation for Smooth Uncoiling
        var wirePtsW = [];
        if (!isRuptured) {
          var nPts = sp.restPoints.length;
          for (var wi = 0; wi < nPts; wi += 1) {
            var rptW = sp.restPoints[wi];
            var rx = (rptW.x - 0.5 * sp.spanUm) * wScale;
            var ry = rptW.y * wScale + 2;
            // Target taut point along 2-leg V-path
            var tHook = clamp(activeHookPct / 100, 0.12, 0.88);
            var tx, ty;
            if (rptW.t <= tHook) {
              var uL = rptW.t / tHook;
              tx = x1W + (hookX - x1W) * uL;
              ty = (y1W + 2) + (hookY - (y1W + 2)) * uL;
            } else {
              var uR = (rptW.t - tHook) / Math.max(0.05, 1 - tHook);
              tx = hookX + (x2W - hookX) * uR;
              ty = hookY + ((y2W + 2) - hookY) * uR;
            }
            wirePtsW.push({
              x: rx + (tx - rx) * stretchAlpha,
              y: ry + (ty - ry) * stretchAlpha,
              z: 0
            });
          }
        }

        var wireWidthPx = clamp(2.2 + sp.wire.diaMil * 1.15, 2.5, 11);
        var stressRatio = sp.breakHookGf > 0 ? clamp(sp.appliedHookGf / sp.breakHookGf, 0, 1) : 0;
        var activeColor = stressRatio > 0.72 ? '#fb7185' : sp.wire.color;

        var drawWirePolyline = function (ptsW, col, taperTip) {
          if (ptsW.length < 2) return;
          ctx.save();
          ctx.strokeStyle = 'rgba(2, 6, 23, 0.45)';
          ctx.lineWidth = wireWidthPx * 0.9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ptsW.forEach(function (pw, idx) {
            var spSh = proj(pw.x + 8, Math.min(y1W, y2W) - 1, pw.z + 10);
            if (idx === 0) ctx.moveTo(spSh.x, spSh.y); else ctx.lineTo(spSh.x, spSh.y);
          });
          ctx.stroke();

          ctx.strokeStyle = col;
          ctx.lineWidth = wireWidthPx;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ptsW.forEach(function (pw, idx) {
            var p2 = proj(pw.x, pw.y, pw.z);
            if (idx === 0) ctx.moveTo(p2.x, p2.y); else ctx.lineTo(p2.x, p2.y);
          });
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.lineWidth = Math.max(1, wireWidthPx * 0.32);
          ctx.beginPath();
          ptsW.forEach(function (pw, idx) {
            var p2 = proj(pw.x, pw.y + 1.2, pw.z);
            if (idx === 0) ctx.moveTo(p2.x, p2.y); else ctx.lineTo(p2.x, p2.y);
          });
          ctx.stroke();

          if (taperTip) {
            var tipP = proj(taperTip.x, taperTip.y, taperTip.z);
            ctx.fillStyle = '#fef08a';
            ctx.beginPath(); ctx.arc(tipP.x, tipP.y, Math.max(2, wireWidthPx * 0.35), 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        };

        var hookKick = isRuptured ? (24 * easeOutCubic(rt) - 4 * dampedSpring(rt, 16, 4.2)) : 0;
        if (!isRuptured) {
          drawWirePolyline(wirePtsW, activeColor);
          // Stress hotspot glow right before rupture (0.44..0.62)
          if (state.testPhase === 'running' && pNow > 0.44) {
            var hotX = hookX, hotY = hookY;
            if (sp.winningZone === 'bond1_lift' || sp.winningZone === 'bond1_neck') { hotX = x1W; hotY = y1W + 4; }
            else if (sp.winningZone === 'bond2_heel' || sp.winningZone === 'bond2_lift') { hotX = x2W; hotY = y2W + 4; }
            else if (sp.winningZone === 'leg1_midspan') { hotX = 0.5 * (x1W + hookX); hotY = 0.5 * (y1W + hookY); }
            else if (sp.winningZone === 'leg2_midspan') { hotX = 0.5 * (hookX + x2W); hotY = 0.5 * (hookY + y2W); }
            var hp = proj(hotX, hotY, 0);
            ctx.save();
            ctx.strokeStyle = 'rgba(244, 63, 94, ' + ((pNow - 0.44) / 0.18).toFixed(2) + ')';
            ctx.lineWidth = 2.4;
            ctx.beginPath(); ctx.arc(hp.x, hp.y, 10 + Math.sin(pNow * 60) * 2, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
          }
        } else {
          // Animated post-rupture whip, curl & spring recoil across all 6 failure zones
          var wz = sp.winningZone;
          var spr = dampedSpring(rt, 16, 3.6);
          var eo = easeOutCubic(rt);
          var hookDynY = hookY + hookKick * 0.65;
          var leg1 = [];
          var leg2 = [];
          var burstPt = { x: hookX, y: hookY, z: 0 };
          var burstKind = 'metal';
          var tip1 = null;

          if (wz === 'bond1_lift') {
            leg1 = [
              { x: x1W, y: y1W + b1LiftAmt + 2, z: 0 },
              { x: 0.5 * (x1W + hookX), y: 0.5 * (y1W + b1LiftAmt + hookDynY) + spr * 5, z: 0 },
              { x: hookX, y: hookDynY, z: 0 },
              { x: x2W, y: y2W + 2, z: 0 }
            ];
            burstPt = { x: x1W, y: y1W + 4, z: 0 };
            burstKind = b1Crater ? 'silicon' : 'imc';
          } else if (wz === 'bond1_neck') {
            var nTip = { x: x1W + 14 * eo, y: y1W + 22 * eo + spr * 8, z: 4 * eo };
            leg1 = [
              nTip,
              { x: 0.5 * (nTip.x + hookX), y: 0.5 * (nTip.y + hookDynY) - 6 * eo, z: 2 * eo },
              { x: hookX, y: hookDynY, z: 0 },
              { x: x2W, y: y2W + 2, z: 0 }
            ];
            tip1 = nTip;
            burstPt = { x: x1W, y: y1W + 6, z: 0 };
          } else if (wz === 'leg1_midspan') {
            var mx1 = 0.5 * (x1W + hookX), my1 = 0.5 * (y1W + hookY);
            var tipL1 = { x: mx1 - 10 * eo, y: my1 - 16 * eo + spr * 7, z: 9 * eo };
            var tipR1 = { x: mx1 + 12 * eo, y: my1 + 18 * eo + spr * 7, z: -7 * eo };
            leg1 = [{ x: x1W, y: y1W + 2, z: 0 }, { x: 0.5 * (x1W + tipL1.x), y: 0.5 * (y1W + tipL1.y) + 5 * eo, z: 4 * eo }, tipL1];
            leg2 = [tipR1, { x: hookX, y: hookDynY, z: 0 }, { x: x2W, y: y2W + 2, z: 0 }];
            tip1 = tipL1;
            burstPt = { x: mx1, y: my1, z: 0 };
          } else if (wz === 'leg2_midspan') {
            var mx2 = 0.5 * (hookX + x2W), my2 = 0.5 * (hookY + y2W);
            var tipL2 = { x: mx2 - 12 * eo, y: my2 + 18 * eo + spr * 7, z: -7 * eo };
            var tipR2 = { x: mx2 + 10 * eo, y: my2 - 16 * eo + spr * 7, z: 9 * eo };
            leg1 = [{ x: x1W, y: y1W + 2, z: 0 }, { x: hookX, y: hookDynY, z: 0 }, tipL2];
            leg2 = [tipR2, { x: 0.5 * (x2W + tipR2.x), y: 0.5 * (y2W + tipR2.y) + 5 * eo, z: 4 * eo }, { x: x2W, y: y2W + 2, z: 0 }];
            tip1 = tipL2;
            burstPt = { x: mx2, y: my2, z: 0 };
          } else if (wz === 'bond2_heel') {
            var hTip = { x: x2W - 16 * eo, y: y2W + 22 * eo + spr * 8, z: 4 * eo };
            leg1 = [
              { x: x1W, y: y1W + 2, z: 0 },
              { x: hookX, y: hookDynY, z: 0 },
              { x: 0.5 * (hookX + hTip.x), y: 0.5 * (hookDynY + hTip.y) - 6 * eo, z: 2 * eo },
              hTip
            ];
            tip1 = hTip;
            burstPt = { x: x2W, y: y2W + 6, z: 0 };
          } else {
            // bond2_lift
            leg1 = [
              { x: x1W, y: y1W + 2, z: 0 },
              { x: hookX, y: hookDynY, z: 0 },
              { x: 0.5 * (hookX + x2W), y: 0.5 * (hookDynY + y2W + b2LiftAmt) + spr * 5, z: 0 },
              { x: x2W, y: y2W + b2LiftAmt + 2, z: 0 }
            ];
            burstPt = { x: x2W, y: y2W + 4, z: 0 };
            burstKind = 'imc';
          }
          drawWirePolyline(leg1, sp.wire.color, tip1);
          drawWirePolyline(leg2, sp.wire.color);
          if (rt > 0 && rt < 0.95) {
            drawFractureBurst(ctx, proj, burstPt.x, burstPt.y, burstPt.z, rt, burstKind);
          }
        }

        // Draw 3D Machined Load-Cell Collet + Curved Tungsten J-Hook
        var phiRad = degToRad(sp.pullAngleDeg);
        var hxOff = Math.sin(phiRad);
        var hyOff = Math.cos(phiRad);
        var hookLiftExtra = hookKick;
        var hBase = proj(hookX, hookY + hookLiftExtra, 0);
        var hShaftMid = proj(hookX + hxOff * 52, hookY + hookLiftExtra + hyOff * 52, 0);
        var hShaftTop = proj(hookX + hxOff * 88, hookY + hookLiftExtra + hyOff * 88, 0);
        hookScreenPt = hBase;

        ctx.save();
        // Curved J-hook cradling underside of wire
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(hBase.x + 2, hBase.y + 1, 7.5, 0.1 * Math.PI, 1.15 * Math.PI);
        ctx.stroke();

        // Tapered tungsten shaft
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(hBase.x - 5, hBase.y + 1);
        ctx.lineTo(hShaftMid.x, hShaftMid.y);
        ctx.stroke();

        // Upper load-cell collet sleeve
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(hShaftMid.x, hShaftMid.y);
        ctx.lineTo(hShaftTop.x, hShaftTop.y);
        ctx.stroke();

        // Cyan interactive grab handle ring at hook
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(hBase.x, hBase.y + 2, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // 3D Force Vector Arrows + #7 Curved Angle Arcs & 3D Dimension Calipers
        if (state.showVectors) {
          var fHookLen = 58;
          drawArrow3d(ctx, proj,
            { x: hookX, y: hookY + hookLiftExtra, z: 0 },
            { x: hookX + hxOff * fHookLen, y: hookY + hookLiftExtra + hyOff * fHookLen, z: 0 },
            '#38bdf8',
            'F_hook: ' + (isRuptured ? sp.breakHookGf : sp.appliedHookGf).toFixed(1) + ' gf'
          );

          var u1x = (x1W - hookX), u1y = (y1W - hookY);
          var d1 = Math.max(1, Math.sqrt(u1x * u1x + u1y * u1y));
          var l1Len = clamp(32 * sp.k1, 24, 78);
          drawArrow3d(ctx, proj,
            { x: hookX, y: hookY, z: 0 },
            { x: hookX + (u1x / d1) * l1Len, y: hookY + (u1y / d1) * l1Len, z: 0 },
            sp.k1 > 1.3 ? '#f43f5e' : '#fbbf24',
            'F1: ' + sp.k1.toFixed(2) + 'x (θ1=' + sp.theta1Deg + '°)'
          );

          var u2x = (x2W - hookX), u2y = (y2W - hookY);
          var d2 = Math.max(1, Math.sqrt(u2x * u2x + u2y * u2y));
          var l2Len = clamp(32 * sp.k2, 24, 78);
          drawArrow3d(ctx, proj,
            { x: hookX, y: hookY, z: 0 },
            { x: hookX + (u2x / d2) * l2Len, y: hookY + (u2y / d2) * l2Len, z: 0 },
            sp.k2 > 1.3 ? '#f43f5e' : '#fbbf24',
            'F2: ' + sp.k2.toFixed(2) + 'x (θ2=' + sp.theta2Deg + '°)'
          );

          // Curved angle reference arcs at hook
          var hRefL = proj(hookX - 34, hookY, 0);
          var hRefR = proj(hookX + 34, hookY, 0);
          ctx.save();
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.lineWidth = 1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(hRefL.x, hRefL.y); ctx.lineTo(hRefR.x, hRefR.y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
          ctx.beginPath(); ctx.arc(hBase.x, hBase.y, 20, Math.PI - degToRad(sp.theta1Deg), Math.PI); ctx.stroke();
          ctx.beginPath(); ctx.arc(hBase.x, hBase.y, 20, 0, degToRad(sp.theta2Deg)); ctx.stroke();
          ctx.restore();
        }

        // #7 3D Dimension Caliper Brackets (Span L, Step Δh)
        var calSpanL = proj(x1W, -32, 68);
        var calSpanR = proj(x2W, -32, 68);
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(calSpanL.x, calSpanL.y - 4); ctx.lineTo(calSpanL.x, calSpanL.y + 4);
        ctx.moveTo(calSpanL.x, calSpanL.y); ctx.lineTo(calSpanR.x, calSpanR.y);
        ctx.moveTo(calSpanR.x, calSpanR.y - 4); ctx.lineTo(calSpanR.x, calSpanR.y + 4);
        ctx.stroke();
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.fillText('L = ' + sp.spanUm + ' µm', 0.5 * (calSpanL.x + calSpanR.x) - 34, calSpanL.y + 14);
        if (Math.abs(sp.stepHeightUm) > 5) {
          var stA = proj(x1W + 24, dieTopY, 34);
          var stB = proj(x1W + 24, postTopY, 34);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
          ctx.beginPath(); ctx.moveTo(stA.x, stA.y); ctx.lineTo(stB.x, stB.y); ctx.stroke();
          ctx.fillStyle = '#fcd34d';
          ctx.fillText('Δh=' + sp.stepHeightUm + 'µm', stA.x + 5, 0.5 * (stA.y + stB.y));
        }
        ctx.restore();
      }

      // 3D Engineering Labels & Top-Left HUD Strip
      var b1LblP = proj(x1W - 10, dieTopY - 12, 46);
      var b2LblP = proj(x2W - 10, postTopY - 12, 46);
      ctx.save();
      ctx.font = '700 10.5px system-ui, sans-serif';
      ctx.fillStyle = '#93c5fd';
      ctx.fillText(sp.config.bond1Label, clamp(b1LblP.x - 40, 10, LOGICAL_W - 180), clamp(b1LblP.y, 38, LOGICAL_H - 22));
      ctx.fillStyle = '#fcd34d';
      ctx.fillText(sp.config.bond2Label, clamp(b2LblP.x - 40, 10, LOGICAL_W - 180), clamp(b2LblP.y, 38, LOGICAL_H - 22));

      // Top-left viewport HUD badge
      ctx.fillStyle = 'rgba(7, 11, 20, 0.82)';
      ctx.fillRect(10, 10, 480, 24);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(10, 10, 480, 24);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      var hudTag = state.lotAnimStep > 0
        ? ('LOT PULL: WIRE #' + state.lotAnimStep + '/10 · ' + sp.wire.label + ' · Hook ' + sp.hookPosPct + '%')
        : (sp.config.shortName + ' · ' + sp.wire.label + ' · Span ' + sp.spanUm + 'µm · Loop ' + sp.loopHeightUm + 'µm · Δh ' + sp.stepHeightUm + 'µm');
      ctx.fillText(hudTag, 18, 25);
      ctx.restore();

      ctx.restore();
    }

    function updateTelemetry() {
      var res = getParams();
      var sp = res.pull;
      var sh = res.shear;
      var nd = res.ndpt;

      if (kpiHost) {
        kpiHost.replaceChildren();
        var items = [];
        if (state.mode === 'shear') {
          items = [
            ['Break Shear Force', sh.breakShearGf + ' gf'],
            ['JESD22-B116 Min', sh.minShearGf + ' gf'],
            ['Shear Stress', sh.shearStressMpa + ' MPa'],
            ['Ram Clearance', sh.ramHeightUm + ' µm'],
            ['IMC Coverage', sh.imcCoveragePct + '%'],
            ['Ram Status', sh.ramStatus]
          ];
        } else if (state.mode === 'ndpt') {
          items = [
            ['TM 2023 Proof (80%)', nd.proofLoadGf + ' gf'],
            ['Predicted Break', sp.breakHookGf + ' gf'],
            ['Leg 1 / Leg 2 Proof', nd.leg1ProofGf + ' / ' + nd.leg2ProofGf + ' gf'],
            ['Hook Pos / MIL Apex', sp.hookPosPct + '% / ' + sp.milSpecHookPct + '%'],
            ['Angles (θ₁ / θ₂)', sp.theta1Deg + '° / ' + sp.theta2Deg + '°'],
            ['NDPT Status', nd.verdict]
          ];
        } else {
          items = [
            ['Peak Break (F_hook)', sp.breakHookGf + ' gf'],
            ['MIL-STD Min Limit', sp.minPullGf + ' gf (' + sp.pullMargin + 'x)'],
            ['Hook Pos / MIL Apex', sp.hookPosPct + '% / ' + sp.milSpecHookPct + '%'],
            ['Leg 1 Mult (k₁ / θ₁)', sp.k1 + '× / ' + sp.theta1Deg + '°'],
            ['Leg 2 Mult (k₂ / θ₂)', sp.k2 + '× / ' + sp.theta2Deg + '°'],
            ['Arc / Failure Code', sp.arcLengthUm + ' µm / Code ' + sp.failureCode]
          ];
        }
        items.forEach(function (it) {
          var kc = el('div', 'wb3d-kpi-card');
          kc.appendChild(el('div', 'wb3d-kpi-lbl', it[0]));
          kc.appendChild(el('div', 'wb3d-kpi-val', it[1]));
          kpiHost.appendChild(kc);
        });
      }

      if (verdictHost) {
        verdictHost.replaceChildren();
        if (state.mode === 'shear') {
          var sCls = sh.verdict === 'PASS' ? 'is-pass' : (sh.verdict === 'INVALID_TEST' ? 'is-warn' : 'is-fail');
          verdictHost.className = 'wb3d-verdict ' + sCls;
          verdictHost.appendChild(el('strong', null, 'Ball Shear Disposition: ' + sh.verdict + ' — ' + sh.shearMode));
          verdictHost.appendChild(el('p', null, state.mysteryActive ? 'Mystery Challenge Active: Use shear force, IMC/smear morphology, and 500× inset to diagnose root cause.' : sh.summary));
        } else if (state.mode === 'ndpt') {
          var nCls = nd.verdict === 'PASS_INTACT' ? 'is-pass' : (nd.verdict === 'WARN_PLASTIC_SET' ? 'is-warn' : 'is-fail');
          verdictHost.className = 'wb3d-verdict ' + nCls;
          verdictHost.appendChild(el('strong', null, 'TM 2023 NDPT Screening: ' + nd.verdict + ' (Proof ' + nd.proofLoadGf + ' gf)'));
          verdictHost.appendChild(el('p', null, state.mysteryActive ? 'Mystery Challenge Active: Observe whether the wire survives proof load or snaps.' : nd.summary));
        } else {
          var pCls = sp.verdict === 'PASS' ? 'is-pass' : (sp.verdict === 'LOW_LOOP_WARNING' ? 'is-warn' : 'is-fail');
          verdictHost.className = 'wb3d-verdict ' + pCls;
          var slipNote = sp.hookSlipRisk ? ' [⚠ HOOK SLIP RISK: Steep angle / off-center pull]' : '';
          verdictHost.appendChild(el('strong', null, 'TM 2011 Disposition: ' + sp.verdict + ' — ' + sp.failureLabel + slipNote));
          var msg = state.mysteryActive
            ? 'Mystery Challenge Active: Move the hook near Bond 1 vs. Bond 2, inspect the 500× forensic inset, or run Ball Shear to diagnose the hidden defect.'
            : sp.scenario.summary;
          if (!state.mysteryActive && sp.lowLoopFalseFail) {
            msg += ' Geometric Low-Loop Trap: Actual wire leg tension (' + Math.max(sp.f1AtBreakGf, sp.f2AtBreakGf) + ' gf) exceeded limit, but shallow angle suppressed vertical hook force.';
          }
          verdictHost.appendChild(el('p', null, msg));
        }
      }

      if (chartHost) {
        var prog = state.testPhase === 'ready' ? 0 : ((state.testPhase === 'ruptured' || state.testPhase === 'ndpt_passed') ? 1 : state.progress);
        renderForceSvg(chartHost, sp, sh, nd, state.mode, state.testPhase, prog);
      }

      if (fbdHost) renderFbdSvg(fbdHost, sp);
      if (forensicHost) renderForensicInsetSvg(forensicHost, sp, sh, nd, state.mode, state.testPhase, state.forensicMode);

      if (tunerStatusEl && state.useBonderTuner && sp.tunerOutput) {
        tunerStatusEl.textContent = sp.tunerOutput.statusLabel + ' — ' + sp.tunerOutput.diagnosis;
      }

      if (lotHost) {
        lotHost.replaceChildren();
        if (!state.lotResult) {
          lotHost.appendChild(el('span', null, 'Click "Run 10-Wire Lot Pull" to animate 10 pulls, plot the lot bar chart, compute Cpk, and export reports.'));
        } else {
          var lt = state.lotResult;
          var showN = state.lotAnimStep > 0 ? state.lotAnimStep : lt.count;
          lotHost.appendChild(el('strong', null, '10-Wire Lot Result: ' + lt.lotVerdict + '  |  Cpk = ' + lt.cpk + '  |  Pass: ' + lt.passCount + '/' + lt.count));
          lotHost.appendChild(el('div', null, 'Min: ' + lt.minGf + ' gf · Mean: ' + lt.meanGf + ' gf · Max: ' + lt.maxGf + ' gf · StdDev: ' + lt.stdDevGf + ' gf (Limit: ' + lt.minPullLimitGf + ' gf)'));
          var modes = Object.keys(lt.modeCounts).map(function (k) { return k + ': ' + lt.modeCounts[k]; }).join(' · ');
          lotHost.appendChild(el('div', null, 'Modes: ' + modes));

          var barWrap = el('div');
          barWrap.style.marginTop = '8px';
          renderLotBarSvg(barWrap, lt, showN);
          lotHost.appendChild(barWrap);

          var tbl = el('table', 'wb3d-lot-table');
          var th = document.createElement('thead');
          var hr = document.createElement('tr');
          ['Wire', 'Hook%', 'Break (gf)', 'Mode', 'Result'].forEach(function (c) { hr.appendChild(el('th', null, c)); });
          th.appendChild(hr);
          tbl.appendChild(th);
          var tb = document.createElement('tbody');
          for (var wi = 0; wi < showN; wi += 1) {
            var sm = lt.samples[wi];
            var tr = document.createElement('tr');
            tr.appendChild(el('td', null, '#' + sm.wireNum));
            tr.appendChild(el('td', null, sm.hookPosPct + '%'));
            tr.appendChild(el('td', null, sm.breakHookGf.toFixed(2)));
            tr.appendChild(el('td', null, 'Code ' + sm.failureCode));
            tr.appendChild(el('td', null, sm.pass ? 'PASS' : 'FAIL'));
            tb.appendChild(tr);
          }
          tbl.appendChild(tb);
          lotHost.appendChild(tbl);

          var expBar = el('div', 'wb3d-export-bar');
          var expFeedback = el('span', 'wb3d-val-pill', '');
          expFeedback.id = 'wb3dExportFeedback';
          var downloadText = function (filename, mime, content) {
            try {
              var blob = new Blob([content], { type: mime });
              var url = URL.createObjectURL(blob);
              var a = document.createElement('a');
              a.href = url; a.download = filename;
              document.body.appendChild(a); a.click(); a.remove();
              setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
            } catch (e) {
              // Headless fallback
            }
          };
          var mdBtn = el('button', 'wb3d-btn-sec', '📄 Export MD Report');
          mdBtn.id = 'wb3dExportMdBtn';
          mdBtn.type = 'button';
          mdBtn.addEventListener('click', function () {
            downloadText('mil-std-883-wirebond-lot.md', 'text/markdown;charset=utf-8', Data.buildLotReportMarkdown(lt, sp, sh));
            expFeedback.textContent = 'Exported MD report';
          });
          var csvBtn = el('button', 'wb3d-btn-sec', '📊 Export CSV');
          csvBtn.id = 'wb3dExportCsvBtn';
          csvBtn.type = 'button';
          csvBtn.addEventListener('click', function () {
            downloadText('mil-std-883-wirebond-lot.csv', 'text/csv;charset=utf-8', Data.buildLotReportCsv(lt, sp));
            expFeedback.textContent = 'Exported CSV';
          });
          expBar.appendChild(mdBtn);
          expBar.appendChild(csvBtn);
          expBar.appendChild(expFeedback);
          lotHost.appendChild(expBar);
        }
      }

      if (mysteryHost) {
        mysteryHost.replaceChildren();
        if (state.mysteryActive) {
          mysteryHost.hidden = false;
          mysteryHost.appendChild(el('strong', null, '🕵️ Mystery Defect Diagnostic Challenge (Score: ' + state.mysteryScore + ' · Solved: ' + state.mysterySolved + ')'));
          mysteryHost.appendChild(el('p', null, 'Identify the hidden metallurgical or workmanship condition using Pull Hook probing, Ball Shear, and the 500× Forensic Inset:'));
          var gSel = document.createElement('select');
          gSel.id = 'wb3dMysteryGuessSelect';
          gSel.style.width = '100%';
          gSel.style.marginBottom = '8px';
          Data.PROCESS_SCENARIOS.forEach(function (scItem) {
            var op = document.createElement('option');
            op.value = scItem.id; op.textContent = scItem.name;
            gSel.appendChild(op);
          });
          mysteryHost.appendChild(gSel);
          var mRow = el('div', 'wb3d-action-bar');
          var subBtn = el('button', 'wb3d-btn-primary', 'Submit Diagnosis');
          subBtn.id = 'wb3dMysterySubmitBtn';
          subBtn.type = 'button';
          subBtn.addEventListener('click', function () {
            if (gSel.value === state.scenarioId) {
              state.mysteryScore += 100;
              state.mysterySolved += 1;
              state.mysteryFeedback = '✅ Correct! ' + sp.scenario.name + ' (+100 pts)';
              playSnapSfx('snap', state.soundEnabled);
            } else {
              state.mysteryScore = Math.max(0, state.mysteryScore - 25);
              state.mysteryFeedback = '❌ Incorrect — inspect Failure Code & 500× surface morphology.';
              playSnapSfx('reject', state.soundEnabled);
            }
            updateTelemetry();
          });
          var nxtBtn = el('button', 'wb3d-btn-sec', 'Next Mystery Unit');
          nxtBtn.id = 'wb3dMysteryNextBtn';
          nxtBtn.type = 'button';
          nxtBtn.addEventListener('click', function () {
            var pool = Data.PROCESS_SCENARIOS;
            var idx = Math.floor(Math.random() * pool.length);
            if (pool[idx].id === state.scenarioId) idx = (idx + 1) % pool.length;
            state.scenarioId = pool[idx].id;
            state.mysteryFeedback = 'New mystery unit loaded!';
            resetTest();
          });
          mRow.appendChild(subBtn);
          mRow.appendChild(nxtBtn);
          mysteryHost.appendChild(mRow);
          if (state.mysteryFeedback) {
            var fb = el('div', 'wb3d-val-pill', state.mysteryFeedback);
            fb.id = 'wb3dMysteryStatus';
            fb.style.marginTop = '6px';
            mysteryHost.appendChild(fb);
          }
        } else {
          mysteryHost.hidden = true;
        }
      }

      if (semHost && Data.getSemForensicGuide) {
        semHost.replaceChildren();
        var semHead = el('div', 'wb3d-stage-head');
        semHead.appendChild(el('strong', null, 'SEM & EDS Bond-Lift Forensic Investigation Guide (MIL-STD-883 TM 2018 / JESD22-B116)'));
        var semSel = document.createElement('select');
        semSel.id = 'wb3dSemModeSelect';
        semSel.style.padding = '5px 8px';
        semSel.style.borderRadius = '7px';
        semSel.style.border = '1px solid var(--wb-border)';
        semSel.style.background = 'var(--wb-surface-2)';
        semSel.style.color = 'var(--wb-text)';
        var syncOp = document.createElement('option');
        syncOp.value = 'sync';
        syncOp.textContent = state.mysteryActive ? 'Handbook: Select Failure Mode Below' : 'Sync with Active Scenario (' + sp.scenario.shortName + ')';
        if (state.semInspectMode === 'sync') syncOp.selected = true;
        semSel.appendChild(syncOp);
        Data.SEM_FORENSIC_GUIDES.forEach(function (g) {
          var op = document.createElement('option');
          op.value = g.scenarioId;
          op.textContent = g.title;
          if (state.semInspectMode === g.scenarioId) op.selected = true;
          semSel.appendChild(op);
        });
        semSel.addEventListener('change', function () {
          state.semInspectMode = semSel.value;
          updateTelemetry();
        });
        semHead.appendChild(semSel);
        semHost.appendChild(semHead);

        var targetSemId = state.semInspectMode === 'sync'
          ? (state.mysteryActive ? 'contaminated_pad_lift' : sp.scenario.id)
          : state.semInspectMode;
        var guide = Data.getSemForensicGuide(targetSemId);

        var sGrid = el('div', 'wb3d-sem-grid');
        var leftCol = el('div');
        var edsWrap = el('div', 'wb3d-card-mini');
        edsWrap.appendChild(el('div', 'wb3d-card-mini-title', 'EDS X-Ray Energy Spectrum (0–12.5 keV) — ' + guide.failureCode));
        var edsSvgHost = el('div');
        renderEdsSpectrumSvg(edsSvgHost, guide);
        edsWrap.appendChild(edsSvgHost);
        leftCol.appendChild(edsWrap);

        var setupCard = el('div', 'wb3d-sem-card');
        setupCard.style.marginTop = '8px';
        setupCard.appendChild(el('strong', null, 'SEM Chamber Setup & Quantitative Spec Limits'));
        setupCard.appendChild(el('div', null, 'Imaging: ' + guide.semSetup));
        setupCard.appendChild(el('div', null, 'Limits: ' + guide.quantMetrics));
        leftCol.appendChild(setupCard);
        sGrid.appendChild(leftCol);

        var rightCol = el('div', 'wb3d-sem-dl');
        [
          ['1. Die Pad / Leadframe Post Site (What to Look For)', guide.padMorphology],
          ['2. Flipped Underside of Lifted Ball / Stitch', guide.liftedUnderside],
          ['3. EDS Elemental Peaks & Spectral-Overlap Traps', guide.edsSummary],
          ['4. Confirmed Root Cause & Corrective Action', guide.rootCauseFix]
        ].forEach(function (cardItem) {
          var sc = el('div', 'wb3d-sem-card');
          sc.appendChild(el('strong', null, cardItem[0]));
          sc.appendChild(el('div', null, cardItem[1]));
          rightCol.appendChild(sc);
        });
        sGrid.appendChild(rightCol);
        semHost.appendChild(sGrid);

        // Full 8-Mode Comparative SEM/EDS Reference Matrix
        var matWrap = el('div', 'wb3d-sem-table-wrap');
        var mTbl = el('table', 'wb3d-lot-table');
        var mHead = document.createElement('thead');
        var mHr = document.createElement('tr');
        ['Failure Mode', 'SEM Pad / Post Site', 'Lifted Bond Underside', 'Smoking-Gun EDS Peaks', 'Root Cause & Fix'].forEach(function (h) {
          mHr.appendChild(el('th', null, h));
        });
        mHead.appendChild(mHr);
        mTbl.appendChild(mHead);
        var mBody = document.createElement('tbody');
        Data.SEM_FORENSIC_GUIDES.forEach(function (row) {
          var tr = document.createElement('tr');
          tr.appendChild(el('td', null, row.title));
          tr.appendChild(el('td', null, row.padMorphology));
          tr.appendChild(el('td', null, row.liftedUnderside));
          var pks = row.edsPeaks.filter(function (pk) { return pk.isContaminant; }).map(function (pk) { return pk.sym + ' (' + pk.kev + ' keV)'; }).join(', ') || 'Clean Matrix Only';
          tr.appendChild(el('td', null, pks));
          tr.appendChild(el('td', null, row.rootCauseFix));
          mBody.appendChild(tr);
        });
        mTbl.appendChild(mBody);
        matWrap.appendChild(mTbl);
        semHost.appendChild(matWrap);
      }
    }

    function runFormationAnim() {
      if (animId) { root.cancelAnimationFrame(animId); animId = null; }
      if (lotTimerId) { root.clearInterval(lotTimerId); lotTimerId = null; state.lotAnimStep = 0; }
      state.forming = true;
      state.formProgress = 0;
      state.testPhase = 'ready';
      var t0 = null;
      var dur = 2200;
      function stepF(ts) {
        if (!t0) t0 = ts;
        var p = clamp((ts - t0) / dur, 0, 1);
        state.formProgress = p;
        drawScene();
        if (p < 1) {
          animId = root.requestAnimationFrame(stepF);
        } else {
          state.forming = false;
          state.formProgress = 0;
          playSnapSfx('snap', state.soundEnabled);
          drawScene();
          updateTelemetry();
        }
      }
      animId = root.requestAnimationFrame(stepF);
    }

    function runAnimatedLotPull() {
      if (animId) { root.cancelAnimationFrame(animId); animId = null; }
      if (lotTimerId) { root.clearInterval(lotTimerId); lotTimerId = null; }
      state.forming = false;
      state.lotRunCount += 1;
      var freshSeed = (Date.now() + state.lotRunCount * 97) >>> 0;
      state.lotResult = Data.runLotPullSimulation({
        configId: state.configId,
        wireId: state.wireId,
        profileId: state.profileId,
        spanUm: state.spanUm,
        loopHeightUm: state.loopHeightUm,
        stepHeightUm: state.stepHeightUm,
        hookPosPct: state.hookPosPct,
        pullAngleDeg: state.pullAngleDeg,
        stage: state.stage,
        scenarioId: state.scenarioId
      }, 10, freshSeed);

      state.lotAnimStep = 1;
      state.testPhase = 'ruptured';
      updateTelemetry();
      drawScene();

      lotTimerId = root.setInterval(function () {
        state.lotAnimStep += 1;
        if (state.lotAnimStep > 10) {
          root.clearInterval(lotTimerId);
          lotTimerId = null;
          state.lotAnimStep = 0;
          playSnapSfx(state.lotResult.lotVerdict === 'LOT ACCEPT' ? 'snap' : 'reject', state.soundEnabled);
          drawScene();
          updateTelemetry();
          if (lotHost) {
            lotHost.classList.add('wb3d-lot-flash');
            if (typeof lotHost.scrollIntoView === 'function') {
              lotHost.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
            root.setTimeout(function () { lotHost.classList.remove('wb3d-lot-flash'); }, 900);
          }
        } else {
          drawScene();
          updateTelemetry();
        }
      }, 90);
    }

    function runAnimatedTest() {
      if (animId) { root.cancelAnimationFrame(animId); animId = null; }
      if (lotTimerId) { root.clearInterval(lotTimerId); lotTimerId = null; state.lotAnimStep = 0; }
      state.forming = false;
      state.testPhase = 'running';
      state.progress = 0;
      var tStart = null;
      var dur = 1300;
      var snappedSfx = false;
      function step(ts) {
        if (!tStart) tStart = ts;
        var p = clamp((ts - tStart) / dur, 0, 1);
        state.progress = p;
        var cur = getParams();
        if (state.mode === 'ndpt' && !cur.ndpt.survived && p >= 0.55) {
          state.testPhase = 'ruptured';
          state.progress = 1;
          playSnapSfx('reject', state.soundEnabled);
          drawScene();
          updateTelemetry();
          return;
        }
        if (state.mode === 'pull' && !snappedSfx && p >= 0.62) {
          snappedSfx = true;
          playSnapSfx(cur.pull.verdict !== 'PASS' ? 'reject' : 'snap', state.soundEnabled);
        }
        if (state.mode === 'shear' && !snappedSfx && p >= 0.62) {
          snappedSfx = true;
          playSnapSfx(cur.shear.verdict !== 'PASS' ? 'reject' : 'snap', state.soundEnabled);
        }
        drawScene();
        if (chartHost) {
          renderForceSvg(chartHost, cur.pull, cur.shear, cur.ndpt, state.mode, state.testPhase, p);
        }
        if (p < 1) {
          animId = root.requestAnimationFrame(step);
        } else {
          if (state.mode === 'ndpt' && cur.ndpt.survived) {
            state.testPhase = 'ndpt_passed';
            playSnapSfx(cur.ndpt.yieldWarning ? 'reject' : 'snap', state.soundEnabled);
          } else {
            state.testPhase = 'ruptured';
          }
          drawScene();
          updateTelemetry();
        }
      }
      animId = root.requestAnimationFrame(step);
    }

    function resetTest() {
      if (animId) { root.cancelAnimationFrame(animId); animId = null; }
      if (lotTimerId) { root.clearInterval(lotTimerId); lotTimerId = null; state.lotAnimStep = 0; }
      state.forming = false;
      state.testPhase = 'ready';
      state.progress = 0;
      drawScene();
      updateTelemetry();
    }

    function buildUi() {
      rootEl.replaceChildren();
      var grid = el('div', 'wb3d-grid');

      // LEFT STAGE
      var stage = el('section', 'wb3d-stage-card');
      var head = el('div', 'wb3d-stage-head');
      head.appendChild(el('strong', null, '3D Mechanical Test Stage'));
      var camBar = el('div', 'wb3d-cam-bar');
      [
        ['iso', '3D Iso'],
        ['side_xz', 'Side X–Z'],
        ['top', 'Top X–Y'],
        ['bond1_macro', 'Bond 1 Macro'],
        ['bond2_macro', 'Bond 2 Macro']
      ].forEach(function (cp) {
        var b = el('button', 'wb3d-pill-btn' + (state.activePreset === cp[0] ? ' is-active' : ''), cp[1]);
        b.type = 'button';
        b.setAttribute('data-cam-preset', cp[0]);
        b.addEventListener('click', function () {
          Array.from(camBar.querySelectorAll('button')).forEach(function (x) { x.classList.remove('is-active'); });
          b.classList.add('is-active');
          setCameraPreset(cp[0]);
        });
        camBar.appendChild(b);
      });
      head.appendChild(camBar);
      stage.appendChild(head);

      var cWrap = el('div', 'wb3d-canvas-wrap');
      canvas = document.createElement('canvas');
      canvas.id = 'wb3dCanvas';
      canvas.className = 'wb3d-canvas';
      canvas.width = LOGICAL_W;
      canvas.height = LOGICAL_H;
      ctx = canvas.getContext('2d');
      cWrap.appendChild(canvas);
      stage.appendChild(cWrap);

      stage.appendChild(el('p', 'wb3d-stage-hint', 'Drag canvas to orbit 3D view · Scroll to zoom · Drag cyan hook handle (or Shift+Drag) to move pull location dynamically.'));

      var actBar = el('div', 'wb3d-action-bar');
      var runBtn = el('button', 'wb3d-btn-primary', '▶ Run Destructive Test');
      runBtn.id = 'wb3dRunTestBtn';
      runBtn.type = 'button';
      runBtn.addEventListener('click', runAnimatedTest);
      actBar.appendChild(runBtn);

      var rstBtn = el('button', 'wb3d-btn-sec', '↺ Reset Wire');
      rstBtn.id = 'wb3dResetWireBtn';
      rstBtn.type = 'button';
      rstBtn.addEventListener('click', resetTest);
      actBar.appendChild(rstBtn);

      var lotBtn = el('button', 'wb3d-btn-emerald', '📊 Run 10-Wire Lot Pull');
      lotBtn.id = 'wb3dLotBtn';
      lotBtn.type = 'button';
      lotBtn.addEventListener('click', runAnimatedLotPull);
      actBar.appendChild(lotBtn);

      var formBtn = el('button', 'wb3d-btn-sec', '⚡ Watch Bond Formation');
      formBtn.id = 'wb3dFormAnimBtn';
      formBtn.type = 'button';
      formBtn.addEventListener('click', runFormationAnim);
      actBar.appendChild(formBtn);

      var mystBtn = el('button', 'wb3d-btn-sec', '🕵️ Mystery Challenge');
      mystBtn.id = 'wb3dMysteryBtn';
      mystBtn.type = 'button';
      mystBtn.addEventListener('click', function () {
        state.mysteryActive = !state.mysteryActive;
        mystBtn.textContent = state.mysteryActive ? '🕵️ Exit Mystery' : '🕵️ Mystery Challenge';
        if (state.mysteryActive) {
          var pool = Data.PROCESS_SCENARIOS;
          state.scenarioId = pool[Math.floor(Math.random() * pool.length)].id;
          state.mysteryFeedback = 'Diagnose the hidden defect using Pull, Ball Shear, and 500× Forensics!';
        } else {
          state.mysteryFeedback = '';
        }
        if (scenSelRef) scenSelRef.disabled = state.mysteryActive;
        resetTest();
      });
      actBar.appendChild(mystBtn);

      var cutBtn = el('button', 'wb3d-btn-sec', '✂️ Die Cutaway');
      cutBtn.id = 'wb3dCutawayBtn';
      cutBtn.type = 'button';
      cutBtn.addEventListener('click', function () {
        state.cutawayMode = !state.cutawayMode;
        cutBtn.textContent = state.cutawayMode ? '✂️ Cutaway: ON' : '✂️ Die Cutaway';
        drawScene();
      });
      actBar.appendChild(cutBtn);

      var vecBtn = el('button', 'wb3d-btn-sec', 'Vectors: ON');
      vecBtn.id = 'wb3dVecToggleBtn';
      vecBtn.type = 'button';
      vecBtn.addEventListener('click', function () {
        state.showVectors = !state.showVectors;
        vecBtn.textContent = 'Vectors: ' + (state.showVectors ? 'ON' : 'OFF');
        drawScene();
      });
      actBar.appendChild(vecBtn);
      stage.appendChild(actBar);

      chartHost = el('div', 'wb3d-chart-wrap');
      chartHost.id = 'wb3dForceChart';
      stage.appendChild(chartHost);

      var subGrid = el('div', 'wb3d-subvisual-grid');
      var fbdCard = el('div', 'wb3d-card-mini');
      fbdCard.id = 'wb3dFbdCard';
      fbdCard.appendChild(el('div', 'wb3d-card-mini-title', '2D Force-Polygon Free-Body Diagram'));
      fbdHost = el('div');
      fbdCard.appendChild(fbdHost);
      subGrid.appendChild(fbdCard);

      var forCard = el('div', 'wb3d-card-mini');
      forCard.id = 'wb3dForensicCard';
      var forHead = el('div', 'wb3d-card-mini-head');
      forHead.appendChild(el('div', 'wb3d-card-mini-title', 'Forensic Fracture Inset'));
      var forToggle = el('button', 'wb3d-pill-btn', '500× Optical');
      forToggle.id = 'wb3dForensicModeBtn';
      forToggle.type = 'button';
      forToggle.addEventListener('click', function () {
        state.forensicMode = state.forensicMode === 'optical' ? 'sem' : 'optical';
        forToggle.textContent = state.forensicMode === 'sem' ? '2,500× SEM-BSE' : '500× Optical';
        forToggle.classList.toggle('is-active', state.forensicMode === 'sem');
        updateTelemetry();
      });
      forHead.appendChild(forToggle);
      forCard.appendChild(forHead);
      forensicHost = el('div');
      forCard.appendChild(forensicHost);
      subGrid.appendChild(forCard);
      stage.appendChild(subGrid);

      lotHost = el('div', 'wb3d-lot-box');
      lotHost.id = 'wb3dLotBox';
      stage.appendChild(lotHost);

      grid.appendChild(stage);

      // RIGHT PANEL
      var panel = el('aside', 'wb3d-panel');
      var mTabs = el('div', 'wb3d-mode-tabs');
      var pullTab = el('button', 'wb3d-mode-tab' + (state.mode === 'pull' ? ' is-active' : ''), 'Pull (TM 2011)');
      pullTab.id = 'wb3dModePullBtn';
      pullTab.type = 'button';
      var ndptTab = el('button', 'wb3d-mode-tab' + (state.mode === 'ndpt' ? ' is-active' : ''), 'NDPT (TM 2023)');
      ndptTab.id = 'wb3dModeNdptBtn';
      ndptTab.type = 'button';
      var shearTab = el('button', 'wb3d-mode-tab' + (state.mode === 'shear' ? ' is-active' : ''), 'Ball Shear');
      shearTab.id = 'wb3dModeShearBtn';
      shearTab.type = 'button';
      var setModeTab = function (nextMode, activeBtn, preset) {
        state.mode = nextMode;
        state.testPhase = 'ready';
        [pullTab, ndptTab, shearTab].forEach(function (b) { b.classList.remove('is-active'); });
        activeBtn.classList.add('is-active');
        setCameraPreset(preset);
        updateTelemetry();
      };
      pullTab.addEventListener('click', function () { setModeTab('pull', pullTab, 'iso'); });
      ndptTab.addEventListener('click', function () { setModeTab('ndpt', ndptTab, 'iso'); });
      shearTab.addEventListener('click', function () { setModeTab('shear', shearTab, 'bond1_macro'); });
      mTabs.appendChild(pullTab);
      mTabs.appendChild(ndptTab);
      mTabs.appendChild(shearTab);
      panel.appendChild(mTabs);

      mysteryHost = el('div', 'wb3d-mystery-card');
      mysteryHost.id = 'wb3dMysteryBox';
      mysteryHost.hidden = true;
      panel.appendChild(mysteryHost);

      panel.appendChild(el('div', 'wb3d-section-title', 'Package, Wire & Metallurgical Scenario'));

      var addSelect = function (id, label, items, getVal, getLbl, curVal, onChg) {
        var f = el('label', 'wb3d-field');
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

      var wireSel, profSel, spanSl, spanVal, loopSl, loopVal, stepSl, stepVal;

      addSelect('wb3dConfigSelect', 'Bond Configuration', Data.BOND_CONFIGS, function (x) { return x.id; }, function (x) { return x.name; }, state.configId, function (val) {
        var c = Data.BOND_CONFIGS[0];
        for (var i = 0; i < Data.BOND_CONFIGS.length; i += 1) if (Data.BOND_CONFIGS[i].id === val) c = Data.BOND_CONFIGS[i];
        state.configId = c.id;
        state.wireId = c.defaultWireId;
        state.profileId = c.defaultProfileId;
        state.spanUm = c.spanUm;
        state.loopHeightUm = c.loopHeightUm;
        state.stepHeightUm = c.stepHeightUm;
        state.hookPosPct = Data.getMilSpecDefaultHookPct({ configId: state.configId, profileId: state.profileId, spanUm: state.spanUm, loopHeightUm: state.loopHeightUm, stepHeightUm: state.stepHeightUm });
        state.pullAngleDeg = 0;
        if (wireSel) wireSel.value = state.wireId;
        if (profSel) profSel.value = state.profileId;
        if (spanSl) { spanSl.value = String(state.spanUm); spanVal.textContent = state.spanUm + ' µm'; }
        if (loopSl) { loopSl.value = String(state.loopHeightUm); loopVal.textContent = state.loopHeightUm + ' µm'; }
        if (stepSl) { stepSl.value = String(state.stepHeightUm); stepVal.textContent = (state.stepHeightUm >= 0 ? '+' : '') + state.stepHeightUm + ' µm'; }
        if (hookSlider) { hookSlider.value = String(state.hookPosPct); hookReadout.textContent = state.hookPosPct + '%'; }
        if (angleSlider) { angleSlider.value = '0'; angleReadout.textContent = '0°'; }
        resetTest();
      });

      wireSel = addSelect('wb3dWireSelect', 'Wire Alloy & Diameter', Data.WIRE_DIAMETERS, function (x) { return x.id; }, function (x) { return x.label + ' (Min ' + x.preSealGf + ' gf)'; }, state.wireId, function (val) {
        state.wireId = val;
        resetTest();
      });

      profSel = addSelect('wb3dProfileSelect', 'Loop Trajectory Shape', Data.LOOP_PROFILES, function (x) { return x.id; }, function (x) { return x.name; }, state.profileId, function (val) {
        state.profileId = val;
        state.hookPosPct = Data.getMilSpecDefaultHookPct({ configId: state.configId, profileId: state.profileId, spanUm: state.spanUm, loopHeightUm: state.loopHeightUm, stepHeightUm: state.stepHeightUm });
        if (hookSlider) { hookSlider.value = String(state.hookPosPct); hookReadout.textContent = state.hookPosPct + '%'; }
        resetTest();
      });

      scenSelRef = addSelect('wb3dScenarioSelect', 'Process Health / Defect Scenario', Data.PROCESS_SCENARIOS, function (x) { return x.id; }, function (x) { return x.name; }, state.scenarioId, function (val) {
        state.scenarioId = val;
        resetTest();
      });

      var tunerBtn = el('button', 'wb3d-btn-sec', '🎛️ Process Window Tuner (Bond Force / US / Temp / EFO)');
      tunerBtn.id = 'wb3dTunerToggleBtn';
      tunerBtn.type = 'button';
      tunerBtn.style.width = '100%';
      tunerBtn.style.marginBottom = '8px';
      panel.appendChild(tunerBtn);

      tunerHost = el('div', 'wb3d-tuner-box');
      tunerHost.id = 'wb3dTunerBox';
      tunerHost.hidden = true;
      panel.appendChild(tunerHost);

      var addTunerSlider = function (id, label, min, max, step, key, unit) {
        var f = el('label', 'wb3d-field');
        var hd = el('div', 'wb3d-slider-head');
        hd.appendChild(el('span', null, label));
        var vp = el('span', 'wb3d-val-pill', state.bonderParams[key] + unit);
        hd.appendChild(vp);
        f.appendChild(hd);
        var sl = document.createElement('input');
        sl.id = id; sl.type = 'range'; sl.min = String(min); sl.max = String(max); sl.step = String(step); sl.value = String(state.bonderParams[key]);
        sl.addEventListener('input', function () {
          state.bonderParams[key] = Number(sl.value);
          vp.textContent = sl.value + unit;
          resetTest();
        });
        f.appendChild(sl);
        tunerHost.appendChild(f);
      };
      addTunerSlider('wb3dBondForceSlider', 'Bond Force', 10, 90, 2, 'bondForceGf', ' gf');
      addTunerSlider('wb3dUsPowerSlider', 'Ultrasonic Power', 20, 140, 2, 'usPowerMw', ' mW');
      addTunerSlider('wb3dStageTempSlider', 'Stage Temperature', 120, 260, 5, 'stageTempC', ' °C');
      addTunerSlider('wb3dEfoSlider', 'EFO Flame-Off Current', 15, 65, 1, 'efoCurrentMa', ' mA');
      tunerStatusEl = el('div', 'wb3d-val-pill', '');
      tunerStatusEl.id = 'wb3dTunerStatus';
      tunerHost.appendChild(tunerStatusEl);

      tunerBtn.addEventListener('click', function () {
        state.useBonderTuner = !state.useBonderTuner;
        tunerHost.hidden = !state.useBonderTuner;
        tunerBtn.textContent = state.useBonderTuner ? '🎛️ Process Tuner: ACTIVE' : '🎛️ Process Window Tuner (Bond Force / US / Temp / EFO)';
        if (scenSelRef && !state.mysteryActive) scenSelRef.disabled = state.useBonderTuner;
        resetTest();
      });

      addSelect('wb3dStageSelect', 'MIL-STD-883 Test Stage', [{ id: 'preseal', name: 'Pre-Seal (100% Limit)' }, { id: 'postseal', name: 'Post-Seal / DPA (~75–80% Limit)' }], function (x) { return x.id; }, function (x) { return x.name; }, state.stage, function (val) {
        state.stage = val;
        updateTelemetry();
      });

      panel.appendChild(el('div', 'wb3d-section-title', 'Dynamic Geometry & Hook Placement'));

      var addSlider = function (id, label, min, max, step, val, unit, onInp) {
        var f = el('label', 'wb3d-field');
        var hd = el('div', 'wb3d-slider-head');
        hd.appendChild(el('span', null, label));
        var vp = el('span', 'wb3d-val-pill', (val >= 0 && unit === ' µm' && min < 0 ? '+' : '') + val + unit);
        hd.appendChild(vp);
        f.appendChild(hd);
        var sl = document.createElement('input');
        sl.id = id; sl.type = 'range'; sl.min = String(min); sl.max = String(max); sl.step = String(step); sl.value = String(val);
        sl.addEventListener('input', function () {
          var v = Number(sl.value);
          vp.textContent = (v >= 0 && min < 0 ? '+' : '') + v + unit;
          onInp(v);
        });
        f.appendChild(sl);
        panel.appendChild(f);
        return { sl: sl, vp: vp };
      };

      var sObj = addSlider('wb3dSpanSlider', 'Bond Span (X₁ -> X₂)', 400, 3200, 50, state.spanUm, ' µm', function (v) { state.spanUm = v; resetTest(); });
      spanSl = sObj.sl; spanVal = sObj.vp;
      var lObj = addSlider('wb3dLoopHeightSlider', 'Loop Height (Above Higher Bond)', 90, 800, 10, state.loopHeightUm, ' µm', function (v) { state.loopHeightUm = v; resetTest(); });
      loopSl = lObj.sl; loopVal = lObj.vp;
      var stObj = addSlider('wb3dStepHeightSlider', 'Step Height (Bond 1 - Bond 2)', -200, 600, 20, state.stepHeightUm, ' µm', function (v) { state.stepHeightUm = v; resetTest(); });
      stepSl = stObj.sl; stepVal = stObj.vp;

      var hkObj = addSlider('wb3dHookPosSlider', 'Hook Position (% Span)', 12, 88, 1, state.hookPosPct, '%', function (v) { state.hookPosPct = v; resetTest(); });
      hookSlider = hkObj.sl; hookReadout = hkObj.vp;

      var angObj = addSlider('wb3dPullAngleSlider', 'Hook Pull Tilt Angle (φ)', -30, 30, 1, state.pullAngleDeg, '°', function (v) { state.pullAngleDeg = v; resetTest(); });
      angleSlider = angObj.sl; angleReadout = angObj.vp;

      var milBtn = el('button', 'wb3d-btn-emerald', '🎯 Reset to MIL-STD-883 Default Apex');
      milBtn.id = 'wb3dMilDefaultBtn';
      milBtn.type = 'button';
      milBtn.style.width = '100%';
      milBtn.style.marginBottom = '8px';
      milBtn.addEventListener('click', function () {
        state.hookPosPct = Data.getMilSpecDefaultHookPct({ configId: state.configId, profileId: state.profileId, spanUm: state.spanUm, loopHeightUm: state.loopHeightUm, stepHeightUm: state.stepHeightUm });
        state.pullAngleDeg = 0;
        hookSlider.value = String(state.hookPosPct);
        hookReadout.textContent = state.hookPosPct + '%';
        angleSlider.value = '0';
        angleReadout.textContent = '0°';
        resetTest();
      });
      panel.appendChild(milBtn);

      addSlider('wb3dRamHeightSlider', 'Ball Shear Ram Height (JESD22-B116)', 1, 18, 0.5, state.ramHeightUm, ' µm', function (v) {
        state.ramHeightUm = v;
        if (state.mode === 'shear') resetTest(); else updateTelemetry();
      });

      addSlider('wb3dThermalCyclesSlider', 'Thermal Cycles (-55↔+125 °C Fatigue)', 0, 2000, 50, state.thermalCycles, ' cyc', function (v) {
        state.thermalCycles = v;
        resetTest();
      });

      panel.appendChild(el('div', 'wb3d-section-title', 'Force-Vector Telemetry & Disposition'));
      kpiHost = el('div', 'wb3d-kpi-grid');
      kpiHost.id = 'wb3dKpiGrid';
      panel.appendChild(kpiHost);

      verdictHost = el('div', 'wb3d-verdict');
      verdictHost.id = 'wb3dVerdictBox';
      panel.appendChild(verdictHost);

      grid.appendChild(panel);
      rootEl.appendChild(grid);

      semHost = el('section', 'wb3d-sem-section');
      semHost.id = 'wb3dSemPanel';
      rootEl.appendChild(semHost);

      // Canvas pointer controls (Orbit + Shift/Handle Hook Drag + Wheel Zoom)
      var dragMode = null;
      var lastPt = null;
      canvas.addEventListener('pointerdown', function (e) {
        var rect = canvas.getBoundingClientRect();
        var cx = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
        var cy = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
        var nearHook = hookScreenPt && Math.hypot(cx - hookScreenPt.x, cy - hookScreenPt.y) < 18;
        dragMode = (e.shiftKey || (nearHook && state.mode === 'pull')) ? 'hook' : 'orbit';
        lastPt = { x: e.clientX, y: e.clientY };
        if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
      });
      canvas.addEventListener('pointermove', function (e) {
        if (!dragMode || !lastPt) return;
        var dx = e.clientX - lastPt.x;
        var dy = e.clientY - lastPt.y;
        lastPt = { x: e.clientX, y: e.clientY };
        if (dragMode === 'hook') {
          state.hookPosPct = clamp(Math.round(state.hookPosPct + dx * 0.25), 12, 88);
          hookSlider.value = String(state.hookPosPct);
          hookReadout.textContent = state.hookPosPct + '%';
          state.testPhase = 'ready';
          drawScene();
          updateTelemetry();
        } else {
          state.cam.yaw = clamp(state.cam.yaw + dx * 0.45, -160, 160);
          state.cam.pitch = clamp(state.cam.pitch + dy * 0.35, -15, 86);
          drawScene();
        }
      });
      canvas.addEventListener('pointerup', function () { dragMode = null; lastPt = null; });
      canvas.addEventListener('wheel', function (e) {
        e.preventDefault();
        state.cam.zoom = clamp(state.cam.zoom + (e.deltaY < 0 ? 0.1 : -0.1), 0.65, 2.8);
        drawScene();
      }, { passive: false });
    }

    buildUi();
    drawScene();
    updateTelemetry();

    return {
      getState: function () { return state; },
      setCameraPreset: setCameraPreset,
      runAnimatedTest: runAnimatedTest
    };
  }

  if (typeof document !== 'undefined') {
    root.addEventListener('DOMContentLoaded', function () {
      var host = document.getElementById('wirebond3dRoot');
      if (host) {
        root._wb3dInstance = mountWirebond3dLab(host);
      }
      var common = root.Lab3dCommon;
      if (common && typeof common.bindLabThemeToggle === 'function') {
        common.bindLabThemeToggle({
          buttonId: 'wb3dThemeToggle',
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
        var themeBtn = document.getElementById('wb3dThemeToggle');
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
      if (common && typeof common.bindLabSoundToggle === 'function') {
        common.bindLabSoundToggle({
          buttonId: 'wb3dSoundToggle',
          onLabel: '🔊 SFX On',
          offLabel: '🔇 SFX Off',
          getEnabled: function () { return root._wb3dInstance ? Boolean(root._wb3dInstance.getState().soundEnabled) : true; },
          setEnabled: function (val) {
            if (root._wb3dInstance) root._wb3dInstance.getState().soundEnabled = val;
          }
        });
      } else {
        var sfxBtn = document.getElementById('wb3dSoundToggle');
        if (sfxBtn) {
          sfxBtn.addEventListener('click', function () {
            if (root._wb3dInstance) {
              var st = root._wb3dInstance.getState();
              st.soundEnabled = !st.soundEnabled;
              sfxBtn.textContent = st.soundEnabled ? '🔊 SFX On' : '🔇 SFX Off';
            }
          });
        }
      }
    });
  }

  return {
    mountWirebond3dLab: mountWirebond3dLab
  };
}));
