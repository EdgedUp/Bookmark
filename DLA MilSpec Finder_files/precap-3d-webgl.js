/*
 * DLA MilSpec Finder — Optional Offline WebGL / Three.js PBR Pre-Cap Renderer
 * Uses tree-shaken local bundle precap-3d-webgl-vendor.js (window.THREE_PRECAP).
 * Zero external CDNs, zero innerHTML/eval, 100% file:// compatible.
 * Falls back cleanly to the 2D Canvas renderer when WebGL is unavailable.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var dataApi = root.Precap3dData || (typeof require === 'function' ? require('./precap-3d-data.js') : null);
  var threeApi = root.THREE_PRECAP || null;
  var api = factory(root, dataApi, threeApi);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Precap3dWebGL = api;
  }
}(function (root, Data, THREE) {
  'use strict';

  function isSupported() {
    if (!THREE || typeof document === 'undefined') return false;
    try {
      var testCanvas = document.createElement('canvas');
      return Boolean(
        testCanvas.getContext('webgl2') ||
        testCanvas.getContext('webgl') ||
        testCanvas.getContext('experimental-webgl')
      );
    } catch (_e) {
      return false;
    }
  }

  function makeCanvasTex(size, drawFn, repeatX, repeatY, isColor) {
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var g = c.getContext('2d');
    if (g) drawFn(g, size);
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (repeatX || repeatY) tex.repeat.set(repeatX || 1, repeatY || 1);
    if (isColor && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function makeSeededRand(seedInit) {
    var s = seedInit >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function createPbrTextures() {
    var ceramicAlbedo = makeCanvasTex(256, function (g, s) {
      g.fillStyle = '#d7d0c3'; // 92% alumina, warm off-white (avoids highlight clipping)
      g.fillRect(0, 0, s, s);
      var rnd = makeSeededRand(1337);
      for (var i = 0; i < 8500; i += 1) {
        var x = Math.floor(rnd() * s);
        var y = Math.floor(rnd() * s);
        g.fillStyle = rnd() > 0.5 ? 'rgba(252,248,240,0.22)' : 'rgba(130,120,104,0.18)';
        g.fillRect(x, y, 2, 2);
      }
    }, 3, 3, true);

    var ceramicBump = makeCanvasTex(256, function (g, s) {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, s, s);
      var rnd = makeSeededRand(1999);
      for (var i = 0; i < 8000; i += 1) {
        var v = Math.floor(90 + rnd() * 80);
        g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        g.fillRect(Math.floor(rnd() * s), Math.floor(rnd() * s), 2, 2);
      }
    }, 3, 3, false);

    var kovarBump = makeCanvasTex(256, function (g, s) {
      g.fillStyle = '#707070';
      g.fillRect(0, 0, s, s);
      var rnd = makeSeededRand(4242);
      for (var y = 0; y < s; y += 1) {
        var v = Math.floor(105 + Math.sin(y * 0.9) * 18 + (rnd() - 0.5) * 16);
        g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        g.fillRect(0, y, s, 1);
      }
    }, 2, 2, false);

    // Photomicrograph-style die artwork. mode: 'albedo' | 'metal' (white = Al metal) | 'rough'
    function drawDie(g, s, mode) {
      var rnd = makeSeededRand(90210);
      var isA = mode === 'albedo';
      var metalCol = isA ? '#d7d4cc' : (mode === 'metal' ? '#ffffff' : '#262626');
      function M(a) { return isA ? 'rgba(215,212,204,' + a + ')' : metalCol; }
      // Base: nitride/oxide passivation with thin-film interference tint
      if (isA) {
        var bg = g.createLinearGradient(0, 0, s, s);
        bg.addColorStop(0, '#3b3352');
        bg.addColorStop(0.45, '#42405c');
        bg.addColorStop(0.75, '#4a4a3c');
        bg.addColorStop(1, '#3d3550');
        g.fillStyle = bg;
      } else {
        g.fillStyle = mode === 'metal' ? '#000000' : '#8a8a8a';
      }
      g.fillRect(0, 0, s, s);
      // Scribe street (bare Si, slightly rough grey)
      g.strokeStyle = isA ? '#5b5d63' : (mode === 'metal' ? '#000' : '#b0b0b0');
      g.lineWidth = s * 0.03;
      g.strokeRect(0, 0, s, s);
      // Seal ring / guard ring
      g.strokeStyle = M(0.9);
      g.lineWidth = s * 0.008;
      g.strokeRect(s * 0.03, s * 0.03, s * 0.94, s * 0.94);
      g.lineWidth = s * 0.003;
      g.strokeRect(s * 0.045, s * 0.045, s * 0.91, s * 0.91);
      // Standard-cell core blocks with row texture
      var blocks = [[0.2, 0.2, 0.28, 0.26], [0.52, 0.2, 0.28, 0.26], [0.2, 0.54, 0.28, 0.26], [0.52, 0.54, 0.16, 0.26], [0.7, 0.54, 0.1, 0.26]];
      blocks.forEach(function (b, bi) {
        var x = b[0] * s, y = b[1] * s, w = b[2] * s, h = b[3] * s;
        if (isA) {
          g.fillStyle = bi % 2 ? 'rgba(92,120,96,0.30)' : 'rgba(120,96,140,0.28)';
          g.fillRect(x, y, w, h);
        }
        for (var ry = y + 2; ry < y + h - 2; ry += Math.max(2, s / 256)) {
          g.fillStyle = isA ? 'rgba(200,196,180,' + (0.10 + rnd() * 0.18) + ')' : (mode === 'metal' ? 'rgba(255,255,255,0.35)' : 'rgba(40,40,40,0.5)');
          g.fillRect(x + 2, ry, w - 4, Math.max(1, s / 1024));
        }
        // SRAM-style dense array in first block
        if (bi === 0) {
          for (var ax = x + 6; ax < x + w - 6; ax += s / 170) {
            for (var ay = y + 6; ay < y + h - 6; ay += s / 170) {
              g.fillStyle = isA ? 'rgba(180,170,200,0.22)' : (mode === 'metal' ? 'rgba(255,255,255,0.25)' : 'rgba(60,60,60,0.5)');
              g.fillRect(ax, ay, s / 400, s / 400);
            }
          }
        }
        g.strokeStyle = M(0.55);
        g.lineWidth = Math.max(1, s / 700);
        g.strokeRect(x, y, w, h);
      });
      // Upper-metal power straps and signal routing
      g.fillStyle = M(0.85);
      [0.17, 0.5, 0.83].forEach(function (f) {
        g.fillRect(s * 0.12, s * f - s * 0.008, s * 0.76, s * 0.016);
        g.fillRect(s * f - s * 0.008, s * 0.12, s * 0.016, s * 0.76);
      });
      for (var r = 0; r < 70; r += 1) {
        var vx = s * (0.14 + rnd() * 0.72), vy = s * (0.14 + rnd() * 0.72);
        var horiz = rnd() > 0.5;
        var ln = s * (0.04 + rnd() * 0.18);
        g.fillStyle = M(0.45 + rnd() * 0.3);
        if (horiz) g.fillRect(vx, vy, ln, s * 0.003); else g.fillRect(vx, vy, s * 0.003, ln);
      }
      // Peripheral I/O ring: bond pads with opened passivation windows
      var nPad = 14;
      for (var i = 0; i < nPad; i += 1) {
        var t = 0.1 + (i / (nPad - 1)) * 0.8;
        [[t, 0.075], [t, 0.925], [0.075, t], [0.925, t]].forEach(function (c) {
          var px = c[0] * s, py = c[1] * s, pw = s * 0.042;
          g.fillStyle = M(1);
          g.fillRect(px - pw / 2, py - pw / 2, pw, pw);
          if (isA) {
            g.strokeStyle = 'rgba(40,36,56,0.9)';
            g.lineWidth = s * 0.004;
            g.strokeRect(px - pw / 2 + s * 0.004, py - pw / 2 + s * 0.004, pw - s * 0.008, pw - s * 0.008);
            // probe scrub mark
            g.fillStyle = 'rgba(120,118,110,0.55)';
            g.fillRect(px - pw * 0.15, py - pw * 0.06, pw * 0.3, pw * 0.12);
          }
        });
      }
      // Fiducials + die mark
      g.strokeStyle = M(0.8);
      g.lineWidth = Math.max(1, s / 500);
      [[0.13, 0.13], [0.87, 0.13], [0.87, 0.87], [0.13, 0.87]].forEach(function (c) {
        g.beginPath();
        g.moveTo(c[0] * s - 8, c[1] * s); g.lineTo(c[0] * s + 8, c[1] * s);
        g.moveTo(c[0] * s, c[1] * s - 8); g.lineTo(c[0] * s, c[1] * s + 8);
        g.stroke();
      });
      g.fillStyle = M(0.75);
      g.font = 'bold ' + Math.round(s * 0.024) + 'px ui-monospace, monospace';
      g.fillText('MIL-883 REV 4B  \u00a9 DLA-7731', s * 0.21, s * 0.18);
    }

    var dieAlbedo = makeCanvasTex(1024, function (g, s) { drawDie(g, s, 'albedo'); }, 1, 1, true);
    var dieMetal = makeCanvasTex(512, function (g, s) { drawDie(g, s, 'metal'); }, 1, 1, false);
    var dieRough = makeCanvasTex(512, function (g, s) { drawDie(g, s, 'rough'); }, 1, 1, false);

    // Vertical Power MOSFET die artwork (striped source fingers + perimeter gate runner + lower-left gate pad)
    function drawMosfetDie(g, s, mode) {
      var isA = mode === 'albedo';
      if (isA) {
        g.fillStyle = '#2d3740'; // dark polyimide / nitride
      } else {
        g.fillStyle = mode === 'metal' ? '#000000' : '#808080';
      }
      g.fillRect(0, 0, s, s);
      // Outer scribe border
      g.strokeStyle = isA ? '#565c66' : (mode === 'metal' ? '#000000' : '#b8b8b8');
      g.lineWidth = s * 0.032;
      g.strokeRect(0, 0, s, s);
      // Gate runner perimeter ring
      var ringCol = isA ? '#c8ccd2' : (mode === 'metal' ? '#ffffff' : '#303030');
      g.strokeStyle = ringCol;
      g.lineWidth = s * 0.012;
      g.strokeRect(s * 0.04, s * 0.04, s * 0.92, s * 0.92);
      // Parallel source metallization fingers / cellular bus bars
      var nCols = 9;
      var padX = s * 0.08, padTop = s * 0.09, padBot = s * 0.72;
      var colW = (s * 0.84) / nCols;
      for (var c = 0; c < nCols; c += 1) {
        var cx = padX + c * colW + colW * 0.14;
        var cw = colW * 0.72;
        g.fillStyle = isA ? '#cfd4da' : (mode === 'metal' ? '#ffffff' : '#2c2c2c');
        g.fillRect(cx, padTop, cw, padBot - padTop);
        if (isA) {
          g.strokeStyle = 'rgba(42,50,60,0.65)';
          g.lineWidth = 2;
          g.strokeRect(cx + 2, padTop + 2, cw - 4, padBot - padTop - 4);
          // fine cellular stripe modulation inside each source finger
          for (var sy = padTop + 8; sy < padBot - 6; sy += 9) {
            g.fillStyle = 'rgba(110,120,132,0.22)';
            g.fillRect(cx + 5, sy, cw - 10, 2);
          }
        }
      }
      // Horizontal source bus bar linking fingers near the top bond row
      g.fillStyle = isA ? '#d5dae0' : (mode === 'metal' ? '#ffffff' : '#282828');
      g.fillRect(s * 0.075, s * 0.25, s * 0.85, s * 0.16);
      // Distinct lower-left gate bond pad + gate bus runner
      g.fillStyle = isA ? '#d5dae0' : (mode === 'metal' ? '#ffffff' : '#262626');
      g.fillRect(s * 0.06, s * 0.76, s * 0.14, s * 0.16);
      if (isA) {
        g.strokeStyle = '#1f2937';
        g.lineWidth = 3;
        g.strokeRect(s * 0.07, s * 0.77, s * 0.12, s * 0.14);
        // Gate distribution spine along bottom
        g.fillStyle = '#c4c9d0';
        g.fillRect(s * 0.20, s * 0.83, s * 0.72, s * 0.022);
        // Etched fab mark
        g.fillStyle = 'rgba(220,226,232,0.65)';
        g.font = 'bold ' + Math.round(s * 0.036) + 'px ui-monospace, monospace';
        g.fillText('JANS FET', s * 0.28, s * 0.89);
      }
    }

    var mosfetAlbedo = makeCanvasTex(512, function (g, s) { drawMosfetDie(g, s, 'albedo'); }, 1, 1, true);
    var mosfetMetal = makeCanvasTex(256, function (g, s) { drawMosfetDie(g, s, 'metal'); }, 1, 1, false);
    var mosfetRough = makeCanvasTex(256, function (g, s) { drawMosfetDie(g, s, 'rough'); }, 1, 1, false);

    // Thick-film alumina hybrid substrate texture with subtle laser-trimmed resistor bars & ground vias
    var hybridSubAlbedo = makeCanvasTex(512, function (g, s) {
      g.fillStyle = '#d4cdc0';
      g.fillRect(0, 0, s, s);
      var rnd = makeSeededRand(5511);
      for (var i = 0; i < 9000; i += 1) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(250,246,238,0.18)' : 'rgba(115,106,90,0.16)';
        g.fillRect(Math.floor(rnd() * s), Math.floor(rnd() * s), 2, 2);
      }
      // Subtle gold thick-film perimeter bus + inner trace grid accents
      g.strokeStyle = 'rgba(212,175,88,0.52)';
      g.lineWidth = 6;
      g.strokeRect(18, 18, s - 36, s - 36);
      // Thick-film RuO2 dark resistor bars with silver-pale laser trim kerfs (clear of MLCCs)
      var resistors = [[66, 444, 42, 16], [130, 444, 34, 16], [326, 444, 44, 16], [392, 444, 34, 16]];
      resistors.forEach(function (r) {
        g.fillStyle = 'rgba(212,175,88,0.75)';
        g.fillRect(r[0] - 8, r[1] + 1, r[2] + 16, r[3] - 2);
        g.fillStyle = '#252930';
        g.fillRect(r[0], r[1], r[2], r[3]);
        // laser L-cut trim kerf
        g.fillStyle = '#d4cdc0';
        g.fillRect(r[0] + r[2] * 0.45, r[1] + r[3] * 0.42, 3, r[3] * 0.58);
      });
      // Gold thick-film routed microstrip/interconnect tracks across substrate
      g.strokeStyle = 'rgba(208,176,94,0.68)';
      g.lineWidth = 4;
      [[42, 42, 42, 470], [470, 42, 470, 470], [42, 240, 470, 240], [256, 42, 256, 470]].forEach(function (ln) {
        g.beginPath(); g.moveTo(ln[0], ln[1]); g.lineTo(ln[2], ln[3]); g.stroke();
      });
      // Small ground-via dot arrays near perimeter
      g.fillStyle = 'rgba(182,150,76,0.72)';
      for (var vi = 56; vi < 460; vi += 36) {
        g.beginPath(); g.arc(vi, 30, 3.2, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(vi, 482, 3.2, 0, Math.PI * 2); g.fill();
      }
    }, 1, 1, true);

    // GaAs RF / MMIC die artwork (spiral inductors, MIM caps, microstrip feed lines)
    function drawRfDie(g, s, mode) {
      var isA = mode === 'albedo';
      g.fillStyle = isA ? '#3d362d' : (mode === 'metal' ? '#000000' : '#808080');
      g.fillRect(0, 0, s, s);
      g.strokeStyle = isA ? '#635847' : (mode === 'metal' ? '#000000' : '#a8a8a8');
      g.lineWidth = s * 0.03;
      g.strokeRect(0, 0, s, s);
      var goldC = isA ? '#d8b464' : (mode === 'metal' ? '#ffffff' : '#323232');
      // Perimeter guard ring
      g.strokeStyle = goldC;
      g.lineWidth = s * 0.012;
      g.strokeRect(s * 0.04, s * 0.04, s * 0.92, s * 0.92);
      // Coplanar microstrip signal buses
      g.fillStyle = goldC;
      g.fillRect(s * 0.06, s * 0.48, s * 0.88, s * 0.04);
      g.fillRect(s * 0.48, s * 0.06, s * 0.04, s * 0.88);
      // Two golden spiral inductors
      [[0.26, 0.28], [0.74, 0.72]].forEach(function (c) {
        var cx = c[0] * s, cy = c[1] * s;
        g.strokeStyle = goldC;
        g.lineWidth = Math.max(2, s * 0.012);
        for (var k = 0; k < 4; k += 1) {
          var rad = s * (0.045 + k * 0.03);
          g.strokeRect(cx - rad, cy - rad, rad * 2, rad * 2);
        }
      });
      // Two MIM capacitors (blue-grey dielectric top plates)
      [[0.74, 0.28], [0.26, 0.72]].forEach(function (c) {
        var cx = c[0] * s, cy = c[1] * s, hw = s * 0.12, hh = s * 0.09;
        g.fillStyle = isA ? '#5f7386' : (mode === 'metal' ? '#bbbbbb' : '#404040');
        g.fillRect(cx - hw, cy - hh, hw * 2, hh * 2);
        g.strokeStyle = goldC;
        g.lineWidth = Math.max(2, s * 0.01);
        g.strokeRect(cx - hw, cy - hh, hw * 2, hh * 2);
      });
      if (isA) {
        g.fillStyle = 'rgba(225,200,140,0.75)';
        g.font = 'bold ' + Math.round(s * 0.034) + 'px ui-monospace, monospace';
        g.fillText('MMIC-RF 18G', s * 0.12, s * 0.14);
      }
    }
    var rfDieAlbedo = makeCanvasTex(512, function (g, s) { drawRfDie(g, s, 'albedo'); }, 1, 1, true);
    var rfDieMetal = makeCanvasTex(256, function (g, s) { drawRfDie(g, s, 'metal'); }, 1, 1, false);
    var rfDieRough = makeCanvasTex(256, function (g, s) { drawRfDie(g, s, 'rough'); }, 1, 1, false);

    // Compact Oscillator / Analog IC die artwork (differential pair + resistor ladder + PLL block)
    function drawOscDie(g, s, mode) {
      var isA = mode === 'albedo';
      g.fillStyle = isA ? '#2c3d3f' : (mode === 'metal' ? '#000000' : '#808080');
      g.fillRect(0, 0, s, s);
      g.strokeStyle = isA ? '#525f60' : (mode === 'metal' ? '#000000' : '#b0b0b0');
      g.lineWidth = s * 0.032;
      g.strokeRect(0, 0, s, s);
      var alC = isA ? '#cdd3d6' : (mode === 'metal' ? '#ffffff' : '#2e2e2e');
      g.strokeStyle = alC;
      g.lineWidth = s * 0.01;
      g.strokeRect(s * 0.045, s * 0.045, s * 0.91, s * 0.91);
      // Resistor ladder stripes on top half
      for (var ry = 0; ry < 7; ry += 1) {
        g.fillStyle = isA ? '#9ca7a9' : (mode === 'metal' ? '#dddddd' : '#3a3a3a');
        g.fillRect(s * 0.22, s * (0.14 + ry * 0.052), s * 0.56, s * 0.022);
      }
      // Matched differential transistor pair + divider blocks
      [[0.22, 0.56, 0.24, 0.26], [0.54, 0.56, 0.24, 0.26]].forEach(function (b) {
        g.fillStyle = isA ? 'rgba(130,170,165,0.28)' : (mode === 'metal' ? '#888888' : '#555555');
        g.fillRect(b[0] * s, b[1] * s, b[2] * s, b[3] * s);
        g.strokeStyle = alC;
        g.lineWidth = Math.max(1, s / 220);
        g.strokeRect(b[0] * s, b[1] * s, b[2] * s, b[3] * s);
      });
      // Left/right bond pads
      for (var pi = 0; pi < 4; pi += 1) {
        var py = s * (0.2 + pi * 0.2);
        [s * 0.09, s * 0.85].forEach(function (px) {
          g.fillStyle = alC;
          g.fillRect(px, py - s * 0.04, s * 0.06, s * 0.08);
        });
      }
      if (isA) {
        g.fillStyle = 'rgba(218,228,226,0.68)';
        g.font = 'bold ' + Math.round(s * 0.032) + 'px ui-monospace, monospace';
        g.fillText('XO-55310', s * 0.28, s * 0.90);
      }
    }
    var oscDieAlbedo = makeCanvasTex(512, function (g, s) { drawOscDie(g, s, 'albedo'); }, 1, 1, true);
    var oscDieMetal = makeCanvasTex(256, function (g, s) { drawOscDie(g, s, 'metal'); }, 1, 1, false);
    var oscDieRough = makeCanvasTex(256, function (g, s) { drawOscDie(g, s, 'rough'); }, 1, 1, false);

    // Subtle laser-etched ceramic package part mark strip
    var pkgMarkTex = makeCanvasTex(512, function (g, s) {
      g.clearRect(0, 0, s, s);
      g.fillStyle = 'rgba(72,66,56,0.68)';
      g.font = 'bold 42px ui-monospace, monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('5962-89512  DC2550  QML-V', s * 0.5, s * 0.5);
    }, 1, 1, true);

    // Bench mat: dissipative vinyl with subtle mottling
    var benchAlbedo = makeCanvasTex(256, function (g, s) {
      g.fillStyle = '#26333a';
      g.fillRect(0, 0, s, s);
      var rnd = makeSeededRand(31337);
      for (var i = 0; i < 9000; i += 1) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.012)' : 'rgba(0,0,0,0.025)';
        g.fillRect(Math.floor(rnd() * s), Math.floor(rnd() * s), 1 + rnd() * 2, 1 + rnd() * 2);
      }
    }, 40, 40, true);

    var epoxyAlbedo = makeCanvasTex(128, function (g, s) {
      g.fillStyle = '#9aa3af';
      g.fillRect(0, 0, s, s);
      var rnd = makeSeededRand(7919);
      for (var i = 0; i < 3200; i += 1) {
        var r = rnd();
        g.fillStyle = r > 0.7 ? 'rgba(255,255,255,0.34)' : (r > 0.35 ? 'rgba(148,163,184,0.28)' : 'rgba(51,65,85,0.28)');
        g.fillRect(Math.floor(rnd() * s), Math.floor(rnd() * s), 2, 2);
      }
    }, 2, 2, true);

    return {
      ceramicAlbedo: ceramicAlbedo,
      ceramicBump: ceramicBump,
      kovarBump: kovarBump,
      dieAlbedo: dieAlbedo,
      dieMetal: dieMetal,
      dieRough: dieRough,
      mosfetAlbedo: mosfetAlbedo,
      mosfetMetal: mosfetMetal,
      mosfetRough: mosfetRough,
      hybridSubAlbedo: hybridSubAlbedo,
      rfDieAlbedo: rfDieAlbedo,
      rfDieMetal: rfDieMetal,
      rfDieRough: rfDieRough,
      oscDieAlbedo: oscDieAlbedo,
      oscDieMetal: oscDieMetal,
      oscDieRough: oscDieRough,
      pkgMarkTex: pkgMarkTex,
      benchAlbedo: benchAlbedo,
      epoxyAlbedo: epoxyAlbedo
    };
  }

  // Procedural microscope-studio environment (softbox panels + ring light) baked to a
  // PMREM so metals, gold plating and passivation get physically plausible reflections.
  function createStudioEnvironment(renderer) {
    if (!THREE.PMREMGenerator) return null;
    try {
      var envScene = new THREE.Scene();
      envScene.background = new THREE.Color('#1a1d22');
      var disposables = [];
      function panel(w, h, color, intensity, pos, look) {
        var g = new THREE.PlaneGeometry(w, h);
        var m = new THREE.MeshStandardMaterial({ color: '#000000', emissive: color, emissiveIntensity: intensity, side: THREE.DoubleSide });
        var p = new THREE.Mesh(g, m);
        p.position.set(pos[0], pos[1], pos[2]);
        p.lookAt(look[0], look[1], look[2]);
        envScene.add(p);
        disposables.push(g, m);
      }
      // Soft neutral diffused lab room (keeps reflections natural, not chrome-like)
      var roomG = new THREE.BoxGeometry(40, 20, 40);
      var roomM = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#4d525a', emissiveIntensity: 0.42, side: THREE.DoubleSide });
      var room = new THREE.Mesh(roomG, roomM);
      room.position.y = 6;
      envScene.add(room);
      disposables.push(roomG, roomM);
      panel(40, 40, '#0e1116', 0.8, [0, -3.9, 0], [0, 10, 0]);
      // Diffused microscope softboxes & subtle ring light
      panel(24, 24, '#f8fafc', 1.5, [0, 15.5, 0], [0, 0, 0]);
      panel(8, 14, '#fff6e8', 1.2, [14, 7, 6], [0, 0, 0]);
      panel(8, 14, '#edf2f7', 0.9, [-14, 7, -6], [0, 0, 0]);
      panel(16, 4, '#f1f5f9', 0.9, [0, 5, -16], [0, 0, 0]);
      var ringG = new THREE.TorusGeometry(8, 1.6, 12, 64);
      var ringM = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#fffaf0', emissiveIntensity: 1.7 });
      var ring = new THREE.Mesh(ringG, ringM);
      ring.position.set(0, 9, 0);
      ring.rotation.x = Math.PI / 2;
      envScene.add(ring);
      disposables.push(ringG, ringM);

      var pmrem = new THREE.PMREMGenerator(renderer);
      var rt = pmrem.fromScene(envScene, 0.02);
      pmrem.dispose();
      disposables.forEach(function (d) { d.dispose(); });
      return rt;
    } catch (_e) {
      return null;
    }
  }

  function createPrecapWebGLRenderer(canvas) {
    if (!isSupported() || !canvas) return null;

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      });
    } catch (_e) {
      return null;
    }

    renderer.setPixelRatio(Math.min(2, (root && root.devicePixelRatio) || 1));
    renderer.setSize(760, 510, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.95;
    }
    if (THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }

    var scene = new THREE.Scene();
    scene.background = new THREE.Color('#090e1a');
    var envRT = createStudioEnvironment(renderer);
    if (envRT) scene.environment = envRT.texture;

    var camera = new THREE.PerspectiveCamera(34, 760 / 510, 1, 2200);
    var tex = createPbrTextures();
    // ExtrudeGeometry uses world-space UVs, so tile ceramic/plating per ~40 units
    function worldTex(t, rep) {
      var c = t.clone();
      c.wrapS = c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rep, rep);
      c.needsUpdate = true;
      return c;
    }
    tex.ceramicAlbedoW = worldTex(tex.ceramicAlbedo, 1 / 40);
    tex.ceramicBumpW = worldTex(tex.ceramicBump, 1 / 40);
    tex.platingW = worldTex(tex.ceramicBump, 1 / 60);

    // Shared PBR materials (base colors approximate measured reflectance: Au, Al, Si, 92% Al2O3)
    var mat = {
      pkgBody: new THREE.MeshPhysicalMaterial({ map: tex.ceramicAlbedoW, roughness: 0.88, metalness: 0.0, bumpMap: tex.ceramicBumpW, bumpScale: 0.1, sheen: 0.08, sheenRoughness: 0.9, sheenColor: '#f5efe6', envMapIntensity: 0.30 }),
      platedGold: new THREE.MeshStandardMaterial({ color: '#dfc07a', roughness: 0.68, roughnessMap: tex.platingW, metalness: 0.92, bumpMap: tex.platingW, bumpScale: 0.025, envMapIntensity: 0.48 }),
      brazeGold: new THREE.MeshStandardMaterial({ color: '#d6b46e', roughness: 0.52, metalness: 0.92, envMapIntensity: 0.48 }),
      floorKovar: new THREE.MeshStandardMaterial({ color: '#d9b974', roughness: 0.58, roughnessMap: tex.kovarBump, metalness: 0.90, bumpMap: tex.kovarBump, bumpScale: 0.05, envMapIntensity: 0.48 }),
      ceramicShelf: new THREE.MeshStandardMaterial({ map: tex.ceramicAlbedo, bumpMap: tex.ceramicBump, bumpScale: 0.14, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.7 }),
      gold: new THREE.MeshStandardMaterial({ color: '#e0c078', roughness: 0.62, roughnessMap: tex.kovarBump, metalness: 0.92, bumpMap: tex.kovarBump, bumpScale: 0.03, envMapIntensity: 0.50 }),
      goldWire: new THREE.MeshStandardMaterial({ color: '#e6c67c', roughness: 0.30, metalness: 0.95, envMapIntensity: 0.60 }),
      alWire: new THREE.MeshStandardMaterial({ color: '#cfd3d8', roughness: 0.38, metalness: 0.92, envMapIntensity: 0.55 }),
      alPad: new THREE.MeshStandardMaterial({ color: '#c2c6cc', roughness: 0.52, metalness: 0.88, envMapIntensity: 0.46 }),
      dieBody: new THREE.MeshStandardMaterial({ color: '#50545c', roughness: 0.48, metalness: 0.55, bumpMap: tex.ceramicBumpW, bumpScale: 0.04 }),
      dieTop: new THREE.MeshPhysicalMaterial({ map: tex.dieAlbedo, metalnessMap: tex.dieMetal, roughnessMap: tex.dieRough, roughness: 0.68, metalness: 0.72, clearcoat: 0.30, clearcoatRoughness: 0.24, iridescence: 0.16, iridescenceIOR: 1.8, envMapIntensity: 0.42 }),
      mosfetDieTop: new THREE.MeshPhysicalMaterial({ map: tex.mosfetAlbedo, metalnessMap: tex.mosfetMetal, roughnessMap: tex.mosfetRough, roughness: 0.64, metalness: 0.78, clearcoat: 0.24, clearcoatRoughness: 0.26, envMapIntensity: 0.42 }),
      hybridSubstrate: new THREE.MeshPhysicalMaterial({ map: tex.hybridSubAlbedo, bumpMap: tex.ceramicBumpW, bumpScale: 0.1, roughness: 0.90, metalness: 0.0, sheen: 0.06, sheenRoughness: 0.92, envMapIntensity: 0.28 }),
      glassSeal: new THREE.MeshPhysicalMaterial({ color: '#1a232e', roughness: 0.12, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.04 }),
      niTinTerm: new THREE.MeshStandardMaterial({ color: '#c4c8ce', roughness: 0.42, metalness: 0.90, envMapIntensity: 0.46 }),
      epoxy: new THREE.MeshPhysicalMaterial({ map: worldTex(tex.epoxyAlbedo, 1 / 12), roughness: 0.62, metalness: 0.42, clearcoat: 0.08, clearcoatRoughness: 0.45, envMapIntensity: 0.35 }),
      solder: new THREE.MeshStandardMaterial({ color: '#bcc0c7', roughness: 0.38, metalness: 0.88, envMapIntensity: 0.50 }),
      dewetted: new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.62, metalness: 0.7 }),
      mlccBody: new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.7, metalness: 0.0, bumpMap: tex.ceramicBump, bumpScale: 0.1 }),
      quartz: new THREE.MeshPhysicalMaterial({ color: '#eef4f8', roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.48, clearcoat: 0.45, clearcoatRoughness: 0.12, ior: 1.46, envMapIntensity: 0.48 }),
      clipMetal: new THREE.MeshStandardMaterial({ color: '#b0b5bc', roughness: 0.46, metalness: 0.88, envMapIntensity: 0.46 }),
      defectDark: new THREE.MeshStandardMaterial({ color: '#141518', roughness: 0.9, metalness: 0.1 }),
      bleedResin: new THREE.MeshPhysicalMaterial({ color: '#6b3410', roughness: 0.28, metalness: 0.0, transparent: true, opacity: 0.26, clearcoat: 0.35, clearcoatRoughness: 0.25 }),
      fiberMat: new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.6, metalness: 0.0, transparent: true, opacity: 0.88, sheen: 0.6 }),
      corrosionMat: new THREE.MeshStandardMaterial({ color: '#5c6b42', roughness: 0.92, metalness: 0.08, transparent: true, opacity: 0.86 }),
      corrosionHalo: new THREE.MeshStandardMaterial({ color: '#8a6f3a', roughness: 0.82, metalness: 0.05, transparent: true, opacity: 0.52 }),
      peelMat: new THREE.MeshPhysicalMaterial({ color: '#a5b4fc', roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.62, clearcoat: 0.8, side: THREE.DoubleSide }),
      scorchMat: new THREE.MeshStandardMaterial({ color: '#1b1410', roughness: 0.95, metalness: 0.05, transparent: true, opacity: 0.85 }),
      craterRim: new THREE.MeshStandardMaterial({ color: '#c0c4ca', roughness: 0.35, metalness: 0.92 }),
      crackMat: new THREE.MeshStandardMaterial({ color: '#0c0e12', roughness: 0.95, metalness: 0.05 }),
      nickelUnder: new THREE.MeshStandardMaterial({ color: '#6b7078', roughness: 0.45, metalness: 0.88 }),
      epoxySilver: new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.48, metalness: 0.62 }),
      toroidCore: new THREE.MeshStandardMaterial({ color: '#2b2d32', roughness: 0.72, metalness: 0.22 }),
      copperWire: new THREE.MeshStandardMaterial({ color: '#be7338', roughness: 0.36, metalness: 0.92, envMapIntensity: 0.52 }),
      resistorBody: new THREE.MeshStandardMaterial({ color: '#1f2329', roughness: 0.78, metalness: 0.12 }),
      laserKerf: new THREE.MeshStandardMaterial({ color: '#d4cdc0', roughness: 0.9, metalness: 0.0 }),
      goldRibbon: new THREE.MeshStandardMaterial({ color: '#e2c278', roughness: 0.30, metalness: 0.94, envMapIntensity: 0.56, side: THREE.DoubleSide }),
      darkAmberEpoxy: new THREE.MeshPhysicalMaterial({ color: '#5c2d0c', roughness: 0.22, metalness: 0.0, transparent: true, opacity: 0.82, clearcoat: 0.9 }),
      calloutMat: new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#fb7185', emissiveIntensity: 1.35, roughness: 0.4, transparent: true, opacity: 0.88 }),
      rfDieTop: new THREE.MeshPhysicalMaterial({ map: tex.rfDieAlbedo, metalnessMap: tex.rfDieMetal, roughnessMap: tex.rfDieRough, roughness: 0.62, metalness: 0.78, clearcoat: 0.25, clearcoatRoughness: 0.24, envMapIntensity: 0.45 }),
      oscDieTop: new THREE.MeshPhysicalMaterial({ map: tex.oscDieAlbedo, metalnessMap: tex.oscDieMetal, roughnessMap: tex.oscDieRough, roughness: 0.64, metalness: 0.75, clearcoat: 0.28, clearcoatRoughness: 0.24, envMapIntensity: 0.42 }),
      pkgMarkMat: new THREE.MeshStandardMaterial({ map: tex.pkgMarkTex, transparent: true, depthWrite: false, roughness: 0.9, metalness: 0.0 }),
      creviceAoMat: new THREE.MeshStandardMaterial({ color: '#2b2620', roughness: 1.0, metalness: 0.0, transparent: true, opacity: 0.22, depthWrite: false }),
      purplePlagueMat: new THREE.MeshStandardMaterial({ color: '#4c2c52', roughness: 0.88, metalness: 0.14, transparent: true, opacity: 0.88 }),
      dendriteMat: new THREE.MeshStandardMaterial({ color: '#adb4bd', roughness: 0.36, metalness: 0.85 }),
      inkSpotMat: new THREE.MeshStandardMaterial({ color: '#172554', roughness: 0.42, metalness: 0.05 }),
      hazeMat: new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.92, metalness: 0.0, transparent: true, opacity: 0.34, depthWrite: false }),
      stainMat: new THREE.MeshStandardMaterial({ color: '#b59d78', roughness: 0.94, metalness: 0.0, transparent: true, opacity: 0.22, depthWrite: false }),
      whiskerMat: new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.22, metalness: 0.95 }),
      blackAlumina: new THREE.MeshPhysicalMaterial({ color: '#343840', bumpMap: tex.ceramicBumpW, bumpScale: 0.1, roughness: 0.88, metalness: 0.0, sheen: 0.06, sheenRoughness: 0.9, envMapIntensity: 0.28 })
    };

    // Anti-static bench mat under the package for grounding + contact shadows
    var benchGeo = new THREE.PlaneGeometry(1600, 1600);
    var benchMat = new THREE.MeshStandardMaterial({ map: tex.benchAlbedo, roughness: 0.99, metalness: 0.0, envMapIntensity: 0.10 });
    var bench = new THREE.Mesh(benchGeo, benchMat);
    bench.rotation.x = -Math.PI / 2;
    bench.position.y = -0.05;
    bench.receiveShadow = true;
    scene.add(bench);

    // Three-mode microscope lighting rig (IBL supplies most of the fill)
    var ambLight = new THREE.AmbientLight('#e5e7eb', envRT ? 0.08 : 0.42);
    scene.add(ambLight);
    var hemiLight = new THREE.HemisphereLight('#f1f5f9', '#1f2937', envRT ? 0.18 : 0.55);
    scene.add(hemiLight);

    var keyLight = new THREE.DirectionalLight('#fff8ec', 2.4);
    keyLight.position.set(160, 260, 120);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 700;
    var dCam = 180;
    keyLight.shadow.camera.left = -dCam;
    keyLight.shadow.camera.right = dCam;
    keyLight.shadow.camera.top = dCam;
    keyLight.shadow.camera.bottom = -dCam;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.4;
    keyLight.shadow.radius = 4;
    scene.add(keyLight);

    var rimLight = new THREE.PointLight('#dbeafe', 4200, 500, 1.8);
    rimLight.position.set(-140, 65, -110);
    scene.add(rimLight);

    var dfLightA = new THREE.PointLight('#fef3c7', 0, 460, 1.8);
    dfLightA.position.set(160, 26, 80);
    scene.add(dfLightA);
    var dfLightB = new THREE.PointLight('#e0f2fe', 0, 460, 1.8);
    dfLightB.position.set(-160, 26, -80);
    scene.add(dfLightB);

    var unitGroup = new THREE.Group();
    scene.add(unitGroup);
    var pristineGroup = new THREE.Group();
    pristineGroup.visible = false;
    scene.add(pristineGroup);
    var lastUnitKey = '';
    var lastPristineKey = '';
    var activePkgMat = mat.pkgBody;

    // Coordinate conversion: 2D engine uses (x, y, z-up); Three.js uses (x, y-up, z)
    function w2t(x, y, z) {
      return new THREE.Vector3(x, z, y);
    }

    function addBox(parent, x1, y1, z1, x2, y2, z2, material, cast, recv) {
      var sx = Math.abs(x2 - x1);
      var sy = Math.abs(z2 - z1);
      var sz = Math.abs(y2 - y1);
      var geom = new THREE.BoxGeometry(sx, sy, sz);
      var mesh = new THREE.Mesh(geom, material);
      mesh.position.set((x1 + x2) * 0.5, (z1 + z2) * 0.5, (y1 + y2) * 0.5);
      mesh.castShadow = cast !== false;
      mesh.receiveShadow = recv !== false;
      parent.add(mesh);
      return mesh;
    }

    function roundRectShape(x1, y1, x2, y2, r) {
      // Shape space: (x, -y) so that after rotation.x = -PI/2 the slab sits in world (x, y)
      var a = Math.min(x1, x2), b = Math.max(x1, x2);
      var c = Math.min(-y1, -y2), d = Math.max(-y1, -y2);
      r = Math.max(0.01, Math.min(r, (b - a) / 2 - 0.01, (d - c) / 2 - 0.01));
      var sh = new THREE.Shape();
      sh.moveTo(a + r, c);
      sh.lineTo(b - r, c);
      sh.quadraticCurveTo(b, c, b, c + r);
      sh.lineTo(b, d - r);
      sh.quadraticCurveTo(b, d, b - r, d);
      sh.lineTo(a + r, d);
      sh.quadraticCurveTo(a, d, a, d - r);
      sh.lineTo(a, c + r);
      sh.quadraticCurveTo(a, c, a + r, c);
      return sh;
    }

    // Rounded, bevelled slab (optionally a frame with a rectangular hole) — real parts never
    // have razor-sharp CG edges; the bevel catches specular highlights like fired ceramic/plating.
    function addSlab(parent, x1, y1, x2, y2, z1, z2, radius, bevel, material, hole, cast) {
      var h = Math.abs(z2 - z1);
      var bv = Math.max(0, Math.min(bevel, h * 0.45));
      var shape = roundRectShape(x1 + (x1 < x2 ? bv : -bv), y1 + (y1 < y2 ? bv : -bv), x2 - (x1 < x2 ? bv : -bv), y2 - (y1 < y2 ? bv : -bv), Math.max(0.01, radius - bv));
      if (hole) {
        shape.holes.push(roundRectShape(hole[0] - bv, hole[1] - bv, hole[2] + bv, hole[3] + bv, Math.max(0.01, (hole[4] || 0.5))));
      }
      var geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.01, h - 2 * bv),
        bevelEnabled: bv > 0,
        bevelThickness: bv,
        bevelSize: bv,
        bevelSegments: bv > 0 ? 3 : 0,
        curveSegments: 8
      });
      var mesh = new THREE.Mesh(geo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = Math.min(z1, z2) + bv;
      mesh.castShadow = cast !== false;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    function addCavity(parent, hw, hh, depth, hasSealDefect, dMap, aMap, unitMeta) {
      unitMeta = unitMeta || {};
      var wallMat = activePkgMat || wallMat;
      dMap = dMap || {}; aMap = aMap || {};
      var wt = 16;
      var ow = hw + wt, oh = hh + wt;
      // Co-fired alumina base (multilayer: visible as a slightly larger bottom tier)
      addSlab(parent, -ow - 2, -oh - 2, ow + 2, oh + 2, 0, 3.2, 5, 0.9, wallMat, null, true);
      // Gold-plated die-attach floor metallization
      addSlab(parent, -hw + 1, -hh + 1, hw - 1, hh - 1, 2.9, 3.25, 1.5, 0.12, mat.platedGold, null, false);
      // Cavity wall ring (one continuous fired-ceramic frame with soft fillets)
      addSlab(parent, -ow, -oh, ow, oh, 3.0, depth, 4, 0.8, wallMat, [-hw, -hh, hw, hh, 1.2], true);
      // Brazed Kovar seal ring, gold plated, with braze meniscus
      var rw = 12;
      addSlab(parent, -hw - rw - 2, -hh - rw - 2, hw + rw + 2, hh + rw + 2, depth - 0.05, depth + 0.5, 3, 0.2, mat.brazeGold, [-hw - 1, -hh - 1, hw + 1, hh + 1, 1], false);
      addSlab(parent, -hw - rw, -hh - rw, hw + rw, hh + rw, depth + 0.3, depth + 2.1, 2.5, 0.55, mat.gold, [-hw - 3, -hh - 3, hw + 3, hh + 3, 1], true);
      // Pin-1 fiducial dot
      var pin1 = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.7, 32), mat.gold);
      pin1.position.set(-hw - 8, depth + 2.4, -hh - 8);
      parent.add(pin1);

      // Side-brazed gold-plated Kovar leads with smooth gull-wing bends
      var leadPitch = 25.4 * 0.5 * 1.6;
      var nLead = Math.max(4, Math.floor((ow * 2 - 30) / leadPitch));
      var span = (nLead - 1) * leadPitch;
      // Single side-profile Shape in (dist, z) extruded across lead width
      var lShape = new THREE.Shape();
      lShape.moveTo(0, 4.6);
      lShape.lineTo(10.5, 4.6);
      lShape.quadraticCurveTo(13.8, 4.6, 14.2, 1.8);
      lShape.lineTo(14.5, 1.4);
      lShape.quadraticCurveTo(14.8, 1.15, 16.5, 1.15);
      lShape.lineTo(24.0, 1.15);
      lShape.lineTo(24.0, 0.05);
      lShape.lineTo(16.0, 0.05);
      lShape.quadraticCurveTo(13.3, 0.05, 13.0, 2.2);
      lShape.lineTo(12.8, 2.7);
      lShape.quadraticCurveTo(12.4, 3.45, 10.2, 3.45);
      lShape.lineTo(0, 3.45);
      lShape.closePath();
      var leadGeoBase = new THREE.ExtrudeGeometry(lShape, { depth: 4.8, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.12, bevelSegments: 2, curveSegments: 8 });
      [-1, 1].forEach(function (side) {
        for (var li = 0; li < nLead; li += 1) {
          var lx = -span / 2 + li * leadPitch;
          var y0 = side * (oh + 2);
          // metallized braze castellation pad on ceramic side wall
          addSlab(parent, lx - 3.6, y0 - side * 0.5, lx + 3.6, y0 + side * 0.9, 0.6, 7.6, 0.6, 0.25, mat.brazeGold, null, false);
          var lm = new THREE.Mesh(leadGeoBase, mat.platedGold);
          lm.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
          lm.position.set(lx + (side > 0 ? 2.4 : -2.4), 0, y0);
          lm.castShadow = true;
          lm.receiveShadow = true;
          parent.add(lm);
        }
      });

      // Subtle cavity inner-corner AO strips (grounds the walls on the floor)
      var aoPlane = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 - 2, hh * 2 - 2), mat.creviceAoMat);
      aoPlane.rotation.x = -Math.PI * 0.5;
      aoPlane.position.y = 3.28;
      // Thin wall-base crevice darkening bands
      [[0, -hh + 2.5, hw * 2 - 2, 5], [0, hh - 2.5, hw * 2 - 2, 5], [-hw + 2.5, 0, 5, hh * 2 - 2], [hw - 2.5, 0, 5, hh * 2 - 2]].forEach(function (ab) {
        var strip = new THREE.Mesh(new THREE.PlaneGeometry(ab[2], ab[3]), mat.creviceAoMat);
        strip.rotation.x = -Math.PI * 0.5;
        strip.position.set(ab[0], 3.30, ab[1]);
        parent.add(strip);
      });
      // Dynamic laser-etched part mark (serial + lotCode + commodity spec) on front ceramic wall
      var markMatUse = mat.pkgMarkMat;
      var dynTex = null;
      if (unitMeta.serial || unitMeta.lotCode) {
        var commCode = unitMeta.commodityId === 'oscillator' ? 'XO-55310'
          : unitMeta.commodityId === 'discrete' ? 'JANS-750'
            : unitMeta.commodityId === 'hybrid' ? 'HYB-2017' : '5962-QMLV';
        var labelTxt = commCode + '  ' + (unitMeta.serial || 'SN-0000') + '  ' + (unitMeta.lotCode || '');
        dynTex = makeCanvasTex(512, function (g, sz) {
          g.clearRect(0, 0, sz, sz);
          g.fillStyle = wallMat === mat.blackAlumina ? 'rgba(218,224,232,0.72)' : 'rgba(68,62,52,0.70)';
          g.font = 'bold 34px ui-monospace, monospace';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(labelTxt, sz * 0.5, sz * 0.5);
        }, 1, 1, true);
        markMatUse = new THREE.MeshStandardMaterial({ map: dynTex, transparent: true, depthWrite: false, roughness: 0.9, metalness: 0.0 });
      }
      var markMesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(165, hw * 1.25), 16), markMatUse);
      markMesh.position.set(0, depth * 0.52, oh + 0.92);
      if (dynTex) markMesh.userData._disposeMatTex = true;
      parent.add(markMesh);

      if (dMap.seal_ring_corner_crack) {
        // Hairline dark fracture radiating outward from upper-right inner cavity corner
        var cCr1 = new THREE.Mesh(new THREE.BoxGeometry(14, 0.45, 0.52), mat.crackMat);
        cCr1.rotation.y = -0.78;
        cCr1.position.set(hw + 4.8, depth + 2.25, -hh - 4.8);
        parent.add(cCr1);
        var cCr2 = new THREE.Mesh(new THREE.BoxGeometry(8, 0.42, 0.36), mat.crackMat);
        cCr2.rotation.y = -0.35;
        cCr2.position.set(hw + 11.5, depth + 2.22, -hh - 9.2);
        parent.add(cCr2);
      }
      if (aMap.benign_gold_tarnish) {
        // Acceptable faint amber non-particulate handling tint on seal ring
        var gTint = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.06, 20), mat.stainMat);
        gTint.scale.set(1.3, 1, 0.85);
        gTint.position.set(-hw * 0.35, depth + 2.18, hh + 7.2);
        parent.add(gTint);
      }
      if (hasSealDefect) {
        // Subtle irregular organic/charred seal-ring contamination cluster (flush, not a thick puck)
        var tarnish = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 0.08, 22), mat.corrosionHalo);
        tarnish.position.set(hw + 7.5, depth + 2.16, -20);
        tarnish.scale.set(0.95, 1, 1.55);
        parent.add(tarnish);
        [[0, 0, 2.2, 1.2], [1.4, -3.4, 1.6, 0.9], [-1.3, 3.8, 1.5, 1.1], [0.8, 1.9, 1.1, 0.8], [-1.8, -1.6, 1.2, 1.0]].forEach(function (sp) {
          var speck = new THREE.Mesh(new THREE.SphereGeometry(sp[2], 12, 8), mat.scorchMat);
          speck.scale.set(sp[3], 0.16, 0.9);
          speck.position.set(hw + 7.5 + sp[0], depth + 2.22, -20 + sp[1]);
          parent.add(speck);
        });
      }
    }

    function addDieBlock(parent, cx, cy, hw, hh, zBot, zTop, dMap, topMat, aMap) {
      aMap = aMap || {};
      var dieGrp = new THREE.Group();
      dieGrp.position.set(cx, 0, cy);
      if (dMap.die_rotation_misalign) {
        // Noticeable ~9 deg die placement skew
        dieGrp.rotation.y = 0.16;
      }

      // Soft contact AO shadow skirt anchoring die-attach fillet to the floor/substrate
      var dieAo = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2 + 12, hh * 2 + 12), mat.creviceAoMat);
      dieAo.rotation.x = -Math.PI * 0.5;
      dieAo.position.set(0, zBot + 0.04, 0);
      dieGrp.add(dieAo);

      // Epoxy / eutectic fillet skirt beneath die
      var isStarved = Boolean(dMap.insufficient_fillet);
      var fPad = isStarved ? 0.6 : 4.2;
      var fH = isStarved ? 1.1 : 3.4;
      if (isStarved) {
        // Only partial starved fillet on two sides — dark un-attached gap exposed on front/right
        addSlab(dieGrp, -hw - 0.8, -hh - 0.8, hw - 4, hh - 4, zBot - 0.1, zBot + fH, 1.0, 0.4, mat.epoxy, null, true);
        addBox(dieGrp, hw - 6, -hh + 6, zBot - 0.05, hw + 0.5, hh + 0.5, zBot + 0.6, mat.crackMat, false, false);
      } else {
        // Concave meniscus: deep bevel makes the fillet climb the die sidewall like real Ag-epoxy
        addSlab(dieGrp, -hw - fPad, -hh - fPad, hw + fPad, hh + fPad, zBot - 0.1, zBot + fH, fPad + 1.5, Math.min(fPad, fH) * 0.95, mat.epoxy, null, true);
      }
      if (dMap.epoxy_bleedout) {
        // Thin irregular capillary amber resin lobes creeping outward from the die-attach fillet
        [
          [hw + 3.5, hh * 0.45, 7.5, 0.72, 1.55],
          [hw + 6.5, hh * 0.85, 5.2, 1.35, 0.8],
          [hw * 0.5, hh + 4.0, 6.4, 1.4, 0.65],
          [-hw - 2.8, hh * 0.65, 4.8, 0.7, 1.3],
          [hw + 11.5, hh * 0.6, 2.1, 1.1, 0.9],
          [hw + 9.2, hh + 6.5, 1.6, 0.9, 1.2]
        ].forEach(function (lb) {
          var lobe = new THREE.Mesh(new THREE.SphereGeometry(lb[2], 16, 10), mat.bleedResin);
          lobe.scale.set(lb[3], 0.045, lb[4]);
          lobe.position.set(lb[0], zBot + 0.08, lb[1]);
          dieGrp.add(lobe);
        });
      }
      // Silicon body + clearcoat metallization top
      addSlab(dieGrp, -hw, -hh, hw, hh, zBot, zTop - 0.3, 0.4, 0.18, mat.dieBody, null, true);
      var topGeo = new THREE.BoxGeometry(hw * 2, 0.4, hh * 2);
      var topMesh = new THREE.Mesh(topGeo, topMat || mat.dieTop);
      topMesh.position.set(0, zTop - 0.15, 0);
      topMesh.receiveShadow = true;
      dieGrp.add(topMesh);

      if (dMap.die_edge_crack) {
        // Conchoidal silicon edge chip + angled fracture plane + tiny Si sliver debris
        var chip = new THREE.Mesh(new THREE.BoxGeometry(11, zTop - zBot + 0.8, 13), mat.crackMat);
        chip.position.set(hw - 2.2, (zBot + zTop) * 0.5, -hh * 0.22);
        chip.rotation.y = 0.46;
        dieGrp.add(chip);
        var crackLine = new THREE.Mesh(new THREE.BoxGeometry(16, 0.35, 0.9), mat.crackMat);
        crackLine.position.set(hw - 10, zTop + 0.1, -hh * 0.22 + 5);
        crackLine.rotation.y = -0.62;
        dieGrp.add(crackLine);
        var sliver = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.8, 3.0), mat.dieBody);
        sliver.position.set(hw + 7, zBot + 0.45, -hh * 0.22 - 4);
        sliver.rotation.set(0.1, 0.8, 0.15);
        sliver.castShadow = true;
        dieGrp.add(sliver);
      }
      if (dMap.metal_scratch) {
        // Deep gouged dark scratch trench cutting across metallization with bright raised Al burrs
        var sc = new THREE.Mesh(new THREE.BoxGeometry(Math.min(hw * 1.3, 30), 0.22, 0.95), mat.crackMat);
        sc.position.set(4, zTop + 0.09, 0);
        sc.rotation.y = -0.56;
        dieGrp.add(sc);
        [-0.62, 0.62].forEach(function (off) {
          var burr = new THREE.Mesh(new THREE.BoxGeometry(Math.min(hw * 1.2, 27), 0.30, 0.32), mat.alWire);
          burr.position.set(4 + Math.sin(0.56) * off, zTop + 0.14, Math.cos(0.56) * off);
          burr.rotation.y = -0.56;
          dieGrp.add(burr);
        });
      }
      if (dMap.metal_bridging) {
        // Smeared metallic conductor bridge shorting adjacent traces
        var br = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.58, 13), mat.alWire);
        br.position.set(-hw * 0.18, zTop + 0.24, -4);
        br.rotation.y = 0.22;
        dieGrp.add(br);
        var br2 = new THREE.Mesh(new THREE.BoxGeometry(10, 0.42, 4.2), mat.alPad);
        br2.position.set(-hw * 0.18 + 3, zTop + 0.2, 1.5);
        dieGrp.add(br2);
      }
      if (dMap.passivation_crack_peel) {
        // Branching dark glassivation cracks + lifted curled translucent passivation flake
        var pCr1 = new THREE.Mesh(new THREE.BoxGeometry(22, 0.3, 0.75), mat.crackMat);
        pCr1.position.set(-hw * 0.22, zTop + 0.14, hh * 0.18);
        pCr1.rotation.y = 0.5;
        dieGrp.add(pCr1);
        var pCr2 = new THREE.Mesh(new THREE.BoxGeometry(15, 0.3, 0.65), mat.crackMat);
        pCr2.position.set(-hw * 0.12, zTop + 0.14, hh * 0.04);
        pCr2.rotation.y = -0.7;
        dieGrp.add(pCr2);
        var flake = new THREE.Mesh(new THREE.PlaneGeometry(11, 8, 4, 4), mat.peelMat);
        flake.rotation.set(-Math.PI * 0.44, 0.25, 0.18);
        flake.position.set(-hw * 0.20, zTop + 2.2, hh * 0.18);
        flake.castShadow = true;
        dieGrp.add(flake);
      }
      if (dMap.oxide_pinhole_void) {
        // ESD / oxide melt crater with scorch halo and bright raised ejecta rim
        var scorch = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.08, 22), mat.scorchMat);
        scorch.position.set(hw * 0.15, zTop + 0.07, hh * 0.12);
        dieGrp.add(scorch);
        var rim = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.38, 10, 22), mat.craterRim);
        rim.rotation.x = Math.PI * 0.5;
        rim.position.set(hw * 0.15, zTop + 0.24, hh * 0.12);
        dieGrp.add(rim);
        var hole = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.0, 0.32, 18), mat.crackMat);
        hole.position.set(hw * 0.15, zTop + 0.14, hh * 0.12);
        dieGrp.add(hole);
      }
      if (dMap.dendrite_migration) {
        // Feathery branching silver-grey electrochemical filaments creeping across die edge
        var dBaseX = -hw * 0.25, dBaseZ = hh * 0.48;
        [[0, 0, 12, 0.35], [4.2, -1.8, 7.5, 0.95], [6.5, 1.5, 6.2, -0.55], [-2.4, -1.2, 5.4, 0.72]].forEach(function (br) {
          var fil = new THREE.Mesh(new THREE.BoxGeometry(br[2], 0.24, 0.32), mat.dendriteMat);
          fil.position.set(dBaseX + br[0], zTop + 0.14, dBaseZ + br[1]);
          fil.rotation.y = br[3];
          dieGrp.add(fil);
        });
      }
      if (dMap.wafer_reject_ink_spot) {
        // Small dark blue-black epoxy reject ink dot on active die surface
        var ink = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.28, 22), mat.inkSpotMat);
        ink.position.set(hw * 0.28, zTop + 0.15, -hh * 0.22);
        dieGrp.add(ink);
      }
      if (aMap.benign_eutectic_ring) {
        // Uniform golden Au-Si eutectic wetting collar around die base (ACCEPTABLE)
        addSlab(dieGrp, -hw - 4.8, -hh - 4.8, hw + 4.8, hh + 4.8, zBot - 0.08, zBot + 0.72, 2.2, 0.22, mat.brazeGold, null, false);
      }
      parent.add(dieGrp);
    }

    function addBondWire(parent, p0, p1, archH, wireType, dTypes, wireIdx, opts, aMap) {
      aMap = aMap || {};
      opts = opts || {};
      var dt = (dTypes && typeof dTypes === 'object') ? dTypes : Object.create(null);
      if (typeof dTypes === 'string' && dTypes) dt[dTypes] = true;
      var isAl = wireType === 'al';
      var wMat = isAl ? mat.alWire : mat.goldWire;
      var padMat = mat.alPad;
      // Outer Al metallization + recessed passivation window frame
      addBox(parent, p0.x - 4.1, p0.y - 4.1, p0.z - 0.1, p0.x + 4.1, p0.y + 4.1, p0.z + 0.12, mat.dieBody, false, true);
      addBox(parent, p0.x - 3.2, p0.y - 3.2, p0.z + 0.08, p0.x + 3.2, p0.y + 3.2, p0.z + 0.25, padMat, false, true);

      // Pad-level defects: corrosion bloom, excessive probe scrub
      if (dt.passivation_corrosion) {
        var cHalo = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 0.16, 20), mat.corrosionHalo);
        cHalo.position.set(p0.x, p0.z + 0.26, p0.y);
        parent.add(cHalo);
        for (var ci = 0; ci < 5; ci += 1) {
          var ang = ci * 1.25;
          var cb = new THREE.Mesh(new THREE.SphereGeometry(1.15 + (ci % 2) * 0.45, 10, 8), mat.corrosionMat);
          cb.scale.set(1.2, 0.45, 1.0);
          cb.position.set(p0.x + Math.cos(ang) * 2.6, p0.z + 0.4, p0.y + Math.sin(ang) * 2.6);
          parent.add(cb);
        }
      }
      if (dt.purple_plague_imc) {
        // Dark granular purple-grey AuAl2 intermetallic ring around ball bond
        var pp = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.8, 0.14, 22), mat.purplePlagueMat);
        pp.position.set(p0.x, p0.z + 0.28, p0.y);
        parent.add(pp);
      }
      if (dt.misaligned_passivation_window) {
        // Semi-opaque glassivation ledge encroaching across active bond pad opening
        var pv = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 3.0), mat.peelMat);
        pv.position.set(p0.x, p0.z + 0.34, p0.y + 1.8);
        parent.add(pv);
      }
      if (aMap.benign_probe_marks && wireIdx % 3 === 0) {
        // Benign tiny probe scrub mark confined strictly within Al pad opening
        var bm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 0.65), mat.dieBody);
        bm.position.set(p0.x + 1.4, p0.z + 0.27, p0.y - 1.3);
        parent.add(bm);
      }
      if (dt.excessive_probe_disturbed) {
        var pGouge = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.32, 2.2), mat.crackMat);
        pGouge.position.set(p0.x - 0.4, p0.z + 0.28, p0.y - 1.1);
        pGouge.rotation.y = 0.25;
        parent.add(pGouge);
        var pPile = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.65, 1.1), mat.alWire);
        pPile.position.set(p0.x - 0.2, p0.z + 0.42, p0.y - 2.3);
        pPile.rotation.y = 0.25;
        parent.add(pPile);
      }

      // Gold landing post finger (or glass-sealed hermetic post for discrete power packages)
      var dirX = p1.x - p0.x;
      var dirY = p1.y - p0.y;
      var dLen = Math.max(1, Math.hypot(dirX, dirY));
      var uX = dirX / dLen;
      var uY = dirY / dLen;
      if (opts.hermeticPost) {
        var baseZ = opts.postBaseZ != null ? opts.postBaseZ : 2.0;
        var pH = Math.max(1.0, p1.z - baseZ);
        // Dark glass-to-metal hermetic seal collar flush on the base
        var gs = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.7, 24), mat.glassSeal);
        if (aMap.benign_glass_meniscus_chip && wireIdx === 1) {
          var bChip = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 1.4), mat.crackMat);
          bChip.position.set(p1.x + 5.8, baseZ + 0.52, p1.y);
          parent.add(bChip);
        }
        gs.position.set(p1.x, baseZ + 0.35, p1.y);
        parent.add(gs);
        // Raised gold-plated Kovar feedthrough post
        var postCyl = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.2, pH, 24), mat.platedGold);
        postCyl.position.set(p1.x, baseZ + pH * 0.5, p1.y);
        postCyl.castShadow = true;
        postCyl.receiveShadow = true;
        parent.add(postCyl);
      } else {
        var traceLen = opts.traceLen != null ? opts.traceLen : 26;
        var outX = Math.abs(p1.x) > Math.abs(p1.y) ? (p1.x > 0 ? p1.x + traceLen : p1.x - traceLen) : p1.x;
        var outY = Math.abs(p1.y) >= Math.abs(p1.x) ? (p1.y > 0 ? p1.y + traceLen : p1.y - traceLen) : p1.y;
        if (opts.minX != null) outX = Math.max(opts.minX, outX);
        if (opts.maxX != null) outX = Math.min(opts.maxX, outX);
        if (opts.minY != null) outY = Math.max(opts.minY, outY);
        if (opts.maxY != null) outY = Math.min(opts.maxY, outY);
        if (opts.shortPad) {
          addSlab(parent, p1.x - 3.8, p1.y - 3.2, p1.x + 3.8, p1.y + 3.2, p1.z - 0.15, p1.z + 0.4, 1.2, 0.14, mat.platedGold, null, false);
        } else {
          addSlab(parent, Math.min(p1.x, outX) - 2.3, Math.min(p1.y, outY) - 2.3, Math.max(p1.x, outX) + 2.3, Math.max(p1.y, outY) + 2.3, p1.z - 0.15, p1.z + 0.4, 1.5, 0.14, mat.platedGold, null, false);
          // Subtle plated via pad at outer trace end
          var via = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.16, 16), mat.brazeGold);
          via.position.set(outX, p1.z + 0.42, outY);
          parent.add(via);
        }
      }

      // First bond geometry (ball or wedge) with all bond-head defects
      var isSquash = Boolean(dt.ball_oversquash);
      var isOff = Boolean(dt.ball_offpad);
      var isSmall = Boolean(dt.undersized_ball);
      var isGolf = Boolean(dt.golf_club_exit);
      var bx = p0.x + (isOff ? 3.5 : 0);
      var by = p0.y + (isOff ? 2.8 : 0);
      var bR = isSquash ? 3.7 : (isSmall ? 1.28 : 2.15);
      var bH = isSquash ? 0.36 : (isSmall ? 0.95 : 0.88);
      var exitOffX = isGolf ? -uY * 1.9 : 0;
      var exitOffY = isGolf ? uX * 1.9 : 0;

      if (dt.illegal_rebond) {
        // Crushed ghost / first-attempt ball footprint beside the stacked rebond ball
        var ghost = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.38, 22), mat.bleedResin);
        ghost.position.set(p0.x - 1.9, p0.z + 0.32, p0.y - 1.5);
        parent.add(ghost);
        var ghostRing = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.34, 8, 20), mat.gold);
        ghostRing.rotation.x = Math.PI * 0.5;
        ghostRing.position.set(p0.x - 1.9, p0.z + 0.5, p0.y - 1.5);
        parent.add(ghostRing);
        bx = p0.x + 1.5;
        by = p0.y + 1.2;
      }

      if (!isAl) {
        var imc = new THREE.Mesh(new THREE.CylinderGeometry(bR * (isSquash ? 1.32 : 1.18), bR * (isSquash ? 1.36 : 1.22), 0.1, 24), mat.bleedResin);
        imc.position.set(bx, p0.z + 0.24, by);
        parent.add(imc);
        var ball = new THREE.Mesh(new THREE.SphereGeometry(bR, 24, 16), wMat);
        ball.scale.set(1, bH, 1);
        ball.position.set(bx, p0.z + bR * bH * 0.48 + 0.18, by);
        ball.castShadow = true;
        ball.receiveShadow = true;
        parent.add(ball);
        // Capillary chamfer ring collar
        var collar = new THREE.Mesh(new THREE.TorusGeometry(bR * 0.62, 0.22, 10, 24), mat.gold);
        collar.rotation.x = Math.PI * 0.5;
        collar.position.set(bx, p0.z + bR * bH * 0.82 + 0.18, by);
        parent.add(collar);
        // Subtle tapered HAZ neck transition bridging ball chamfer into bond wire
        var haz = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 1.08, 1.55, 14), wMat);
        haz.position.set(bx, p0.z + bR * bH * 0.92 + 0.85, by);
        haz.castShadow = true;
        parent.add(haz);
      } else {
        var wScaleZ = dt.heavy_dog_ears ? 1.85 : 0.9;
        var wedge = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.65, 0.78, 16), wMat);
        wedge.scale.set(dt.heavy_dog_ears ? 2.1 : 1.8, 1, wScaleZ);
        wedge.rotation.y = -Math.atan2(dirY, dirX);
        wedge.position.set(bx, p0.z + 0.45, by);
        wedge.castShadow = true;
        parent.add(wedge);
        if (dt.al_wedge_tool_mark) {
          // Deep transverse ultrasonic tool gouge cutting across heavy Al wedge
          var tMark = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 3.6), mat.crackMat);
          tMark.rotation.y = -Math.atan2(dirY, dirX);
          tMark.position.set(bx, p0.z + 0.85, by);
          parent.add(tMark);
        }
        if (dt.heavy_dog_ears) {
          // Pronounced lateral squeezed-out "dog ear" wings (>2x wire dia)
          var perpWX = -uY, perpWY = uX;
          [-2.3, 2.3].forEach(function (side) {
            var ear = new THREE.Mesh(new THREE.SphereGeometry(1.25, 12, 10), wMat);
            ear.scale.set(1.35, 0.55, 1.2);
            ear.position.set(bx + perpWX * side, p0.z + 0.55, by + perpWY * side);
            ear.castShadow = true;
            parent.add(ear);
          });
        }
      }

      // Wire neck nick right above the first bond HAZ
      if (dt.wire_neck_nick) {
        var nick = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.34, 8, 16), mat.crackMat);
        nick.position.set(bx + uX * 3.5, p0.z + 6.8, by + uY * 3.5);
        nick.rotation.x = Math.PI * 0.38;
        parent.add(nick);
      }

      // Smooth 40x14 3D Bezier wire loop tube with authentic HAZ vertical exit
      var wireRadius = isAl ? 0.92 : 0.70;
      if (dt.missing_lifted_wire) {
        var stubCurve = new THREE.CubicBezierCurve3(
          w2t(bx + exitOffX, by + exitOffY, p0.z + 1.1),
          w2t(bx + uX * 5, by + uY * 5, p0.z + 14.0),
          w2t(bx + uX * 15, by + uY * 15, p0.z + 13.5),
          w2t(bx + uX * 23, by + uY * 23, p0.z + 6.0)
        );
        var stubTube = new THREE.Mesh(new THREE.TubeGeometry(stubCurve, 28, wireRadius * 0.94, 12, false), wMat);
        stubTube.castShadow = true;
        parent.add(stubTube);
        return;
      }

      // Second bond target (shifted onto die-attach epoxy melt for bond_on_die_mount)
      var sX = dt.bond_on_die_mount ? (p0.x + uX * 9.5) : p1.x;
      var sY = dt.bond_on_die_mount ? (p0.y + uY * 9.5) : p1.y;
      var sZ = dt.bond_on_die_mount ? (Math.min(p0.z, p1.z) + 0.6) : p1.z;
      if (dt.bond_on_die_mount) {
        var meltPool = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.55, 20), mat.epoxy);
        meltPool.position.set(sX, sZ - 0.1, sY);
        parent.add(meltPool);
      }

      var hMod = dt.sagging_loop ? archH * 0.22 : (dt.excessive_loop_height ? archH * 1.9 : archH);
      var crossOff = dt.crossing_wires ? (wireIdx % 2 === 0 ? 17 : -17) : (dt.swept_bowed_wire ? (wireIdx % 2 === 0 ? 9.5 : -9.5) : 0);
      var mx = (bx + sX) * 0.5 + crossOff * 0.5;
      var my = (by + sY) * 0.5 + crossOff * 0.5;
      var loopCurve;
      if (dt.no_stress_relief_taut) {
        // Dead-straight taut harp-string wire with zero stress-relief arc
        loopCurve = new THREE.CubicBezierCurve3(
          w2t(bx + exitOffX, by + exitOffY, p0.z + 1.2),
          w2t(bx + (sX - bx) * 0.33, by + (sY - by) * 0.33, p0.z + (sZ - p0.z) * 0.33 + 1.0),
          w2t(bx + (sX - bx) * 0.67, by + (sY - by) * 0.67, p0.z + (sZ - p0.z) * 0.67 + 0.7),
          w2t(sX, sY, sZ + 0.55)
        );
      } else {
        loopCurve = new THREE.CubicBezierCurve3(
          w2t(bx + exitOffX, by + exitOffY, p0.z + 1.25),
          w2t(bx + exitOffX * 2.2 + (isAl ? uX * 8 : 0), by + exitOffY * 2.2 + (isAl ? uY * 8 : 0), Math.max(p0.z, sZ) + hMod * (isAl ? 0.85 : 1.08)),
          w2t(sX + (mx - sX) * 0.45, sY + (my - sY) * 0.45, Math.max(p0.z, sZ) + hMod * 0.82),
          w2t(sX, sY, sZ + 0.55)
        );
      }
      var tube = new THREE.Mesh(new THREE.TubeGeometry(loopCurve, 40, wireRadius, 14, false), wMat);
      tube.castShadow = true;
      tube.receiveShadow = true;
      parent.add(tube);

      // Flattened crescent/fishtail stitch bond at landing post
      var stitch = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 0.52, 18), wMat);
      stitch.scale.set(dt.xaxis_skidded_crescent ? 2.4 : 1.6, 1, dt.xaxis_skidded_crescent ? 1.45 : 0.88);
      stitch.rotation.y = -Math.atan2(dirY, dirX);
      stitch.position.set(sX, sZ + 0.52, sY);
      stitch.castShadow = true;
      parent.add(stitch);

      if (dt.xaxis_skidded_crescent) {
        // Dark torn skid trench next to smeared X-axis crescent
        var skid = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.42, 1.5), mat.crackMat);
        skid.rotation.y = -Math.atan2(dirY, dirX);
        skid.position.set(sX - uY * 1.6, sZ + 0.52, sY + uX * 1.6);
        parent.add(skid);
      }
      if (aMap.acceptable_compound_security && wireIdx === 2 && !isAl) {
        // Acceptable monometallic gold security ball neatly centered on crescent (>=75%)
        var secBall = new THREE.Mesh(new THREE.SphereGeometry(1.75, 14, 10), mat.goldWire);
        secBall.scale.set(1.0, 0.65, 1.0);
        secBall.position.set(sX, sZ + 1.05, sY);
        parent.add(secBall);
      }
      if (aMap.acceptable_wedge_heel_offpad && wireIdx === 0) {
        var oHeel = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.36, 12), wMat);
        oHeel.position.set(sX - uX * 1.4, sZ + 0.45, sY - uY * 1.4);
        parent.add(oHeel);
      }
      if (dt.bad_compound_bond) {
        // Illegal mismatched silver/gold offset ball stacked poorly on crescent
        var compBall = new THREE.Mesh(new THREE.SphereGeometry(2.0, 16, 12), mat.alWire);
        compBall.scale.set(1.0, 0.68, 1.0);
        compBall.position.set(sX + 1.4, sZ + 1.25, sY + 1.1);
        compBall.castShadow = true;
        parent.add(compBall);
      }
      if (dt.wedge_heel_crack) {
        var crack = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 3.0), mat.crackMat);
        crack.rotation.y = -Math.atan2(dirY, dirX);
        crack.position.set(sX - uX * 1.4, sZ + 0.78, sY - uY * 1.4);
        parent.add(crack);
      }

      // Real 3D curved cylindrical pigtail wire tail (dramatic whip when long_pigtail!)
      var isLong = Boolean(dt.long_pigtail);
      var perpX = -uY;
      var perpY = uX;
      var sideSign = ((sX * 0.17 + sY * 0.31) % 1) > 0 ? 1 : -1;
      var tailLen = isLong ? 12.5 : 2.1;
      var tailRise = isLong ? 4.8 : 0.72;
      var tailCurve = new THREE.CubicBezierCurve3(
        w2t(sX + uX * 0.9, sY + uY * 0.9, sZ + 0.56),
        w2t(sX + uX * (tailLen * 0.38) + perpX * (isLong ? 3.2 * sideSign : 0.1), sY + uY * (tailLen * 0.38) + perpY * (isLong ? 3.2 * sideSign : 0.1), sZ + 0.56 + tailRise * 0.48),
        w2t(sX + uX * (tailLen * 0.74) - perpX * (isLong ? 2.4 * sideSign : 0), sY + uY * (tailLen * 0.74) - perpY * (isLong ? 2.4 * sideSign : 0), sZ + 0.56 + tailRise * 0.92),
        w2t(sX + uX * tailLen + perpX * (isLong ? 1.1 * sideSign : 0), sY + uY * tailLen + perpY * (isLong ? 1.1 * sideSign : 0), sZ + 0.56 + tailRise)
      );
      var tailTube = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, isLong ? 24 : 8, wireRadius * (isLong ? 0.86 : 0.78), 10, false), wMat);
      tailTube.castShadow = true;
      parent.add(tailTube);
      // Bright sheared chisel tip bead
      var tipEnd = tailCurve.getPoint(1);
      var tipCap = new THREE.Mesh(new THREE.SphereGeometry(wireRadius * (isLong ? 0.82 : 0.70), 10, 8), wMat);
      tipCap.position.copy(tipEnd);
      parent.add(tipCap);
    }

    function addDefectsGlobal(parent, dMap, comm) {
      if (dMap.conductive_fod) {
        var fp = dMap.conductive_fod.worldPos || { x: 46, y: 46, z: 10.2 };
        var curve = new THREE.CubicBezierCurve3(
          w2t(fp.x - 4.2, fp.y - 1.8, fp.z + 0.9),
          w2t(fp.x - 1.2, fp.y + 3.0, fp.z + 2.6),
          w2t(fp.x + 2.8, fp.y - 2.2, fp.z + 1.8),
          w2t(fp.x + 4.8, fp.y + 1.4, fp.z + 0.8)
        );
        var shaving = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 1.25, 10, false), mat.goldWire);
        shaving.scale.set(1, 0.55, 1);
        shaving.castShadow = true;
        parent.add(shaving);
      }
      if (dMap.organic_fiber_fod) {
        var bp = dMap.organic_fiber_fod.worldPos || { x: 10, y: 10, z: 12.6 };
        var fCurve = new THREE.CubicBezierCurve3(
          w2t(bp.x - 12, bp.y + 3.0, bp.z + 0.6),
          w2t(bp.x - 3.5, bp.y - 4.0, bp.z + 1.9),
          w2t(bp.x + 5, bp.y + 3.5, bp.z + 1.4),
          w2t(bp.x + 13, bp.y - 1.6, bp.z + 0.5)
        );
        var fib = new THREE.Mesh(new THREE.TubeGeometry(fCurve, 28, 0.48, 8, false), mat.fiberMat);
        fib.castShadow = true;
        parent.add(fib);
      }
      if (dMap.gold_plating_blister) {
        var gp = dMap.gold_plating_blister.worldPos || { x: 64, y: -58, z: 3.4 };
        var peelBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.5, 0.14, 22), mat.nickelUnder);
        peelBase.position.set(gp.x, gp.z + 0.06, gp.y);
        parent.add(peelBase);
        [[-1.4, 0.3, 1.75], [1.5, -1.0, 1.35], [0.7, 1.5, 1.1]].forEach(function (bl) {
          var dome = new THREE.Mesh(new THREE.SphereGeometry(bl[2], 16, 10), mat.gold);
          dome.scale.set(1.0, 0.38, 1.0);
          dome.position.set(gp.x + bl[0], gp.z + 0.28, gp.y + bl[1]);
          dome.castShadow = true;
          parent.add(dome);
        });
      }
      if (dMap.solder_bridge_splash) {
        // Low-profile irregular solder splatter streak + realistic micro solder balls (SnPb scale)
        var sp = dMap.solder_bridge_splash.worldPos || { x: 22, y: 48, z: 6.4 };
        [
          [0, 0, 2.6, 1.85, 0.22, 0.68, 0.3],
          [3.6, -1.2, 1.9, 1.35, 0.20, 0.62, -0.4],
          [-2.8, 1.4, 1.7, 1.25, 0.18, 0.58, 0.8],
          [5.8, -0.6, 1.05, 0.95, 0.28, 0.95, 0.0],
          [1.6, 3.1, 0.78, 1.0, 0.55, 1.0, 0.0],
          [-4.9, -1.1, 0.62, 1.0, 0.58, 1.0, 0.0],
          [7.4, 1.8, 0.52, 1.0, 0.60, 1.0, 0.0],
          [-1.5, -2.9, 0.46, 1.0, 0.62, 1.0, 0.0],
          [4.1, 2.4, 0.42, 1.0, 0.62, 1.0, 0.0]
        ].forEach(function (d) {
          var sMesh = new THREE.Mesh(new THREE.SphereGeometry(d[2], 16, 10), mat.solder);
          sMesh.scale.set(d[3], d[4], d[5]);
          sMesh.rotation.y = d[6];
          sMesh.position.set(sp.x + d[0], sp.z + d[2] * d[4] * 0.55, sp.y + d[1]);
          sMesh.castShadow = true;
          parent.add(sMesh);
        });
      }
      if (dMap.glass_meniscus_crack) {
        var gm = dMap.glass_meniscus_crack.worldPos || { x: -42, y: -76, z: 8.4 };
        var gCol = new THREE.Mesh(new THREE.CylinderGeometry(7.0, 7.4, 0.72, 24), mat.glassSeal);
        gCol.position.set(gm.x, gm.z + 0.35, gm.y);
        parent.add(gCol);
        [0.4, 1.65, 2.95].forEach(function (ang) {
          var gCr = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.42, 0.32), mat.crackMat);
          gCr.rotation.y = ang;
          gCr.position.set(gm.x + Math.cos(ang) * 2.2, gm.z + 0.56, gm.y - Math.sin(ang) * 2.2);
          parent.add(gCr);
        });
      }
      if (dMap.substrate_crack && comm === 'hybrid') {
        var scP = dMap.substrate_crack.worldPos || { x: -28, y: 7, z: 6.4 };
        var crA = new THREE.Mesh(new THREE.BoxGeometry(36, 0.16, 0.45), mat.crackMat);
        crA.position.set(scP.x, 6.32, scP.y);
        crA.rotation.y = 0.52;
        parent.add(crA);
        var crB = new THREE.Mesh(new THREE.BoxGeometry(22, 0.16, 0.36), mat.crackMat);
        crB.position.set(scP.x + 19, 6.32, scP.y - 13);
        crB.rotation.y = -0.32;
        parent.add(crB);
        var crC = new THREE.Mesh(new THREE.BoxGeometry(12, 0.16, 0.28), mat.crackMat);
        crC.position.set(scP.x - 18, 6.32, scP.y + 8);
        crC.rotation.y = 0.15;
        parent.add(crC);
      }
      if (dMap.substrate_metallization_void && comm === 'hybrid') {
        var mv = dMap.substrate_metallization_void.worldPos || { x: -60, y: -82, z: 6.4 };
        addSlab(parent, mv.x - 16, mv.y - 2.6, mv.x + 16, mv.y + 2.6, 6.18, 6.52, 1.0, 0.12, mat.platedGold, null, false);
        var vGap = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.55, 6.0), mat.crackMat);
        vGap.position.set(mv.x, 6.42, mv.y);
        parent.add(vGap);
      }
      if (dMap.resistor_trim_overcut && comm === 'hybrid') {
        var rp = dMap.resistor_trim_overcut.worldPos || { x: -24, y: 68, z: 6.4 };
        // 3D thick-film RuO2 chip resistor with >75% laser-trim overcut kerf
        addSlab(parent, rp.x - 16, rp.y - 7, rp.x - 10, rp.y + 7, 6.2, 7.1, 0.6, 0.18, mat.platedGold, null, true);
        addSlab(parent, rp.x + 10, rp.y - 7, rp.x + 16, rp.y + 7, 6.2, 7.1, 0.6, 0.18, mat.platedGold, null, true);
        addSlab(parent, rp.x - 10.5, rp.y - 6.6, rp.x + 10.5, rp.y + 6.6, 6.2, 6.95, 0.5, 0.15, mat.resistorBody, null, true);
        var kerf = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 11.4), mat.laserKerf);
        kerf.position.set(rp.x - 1.2, 6.9, rp.y + 1.1);
        parent.add(kerf);
      }
      if (dMap.gold_ribbon_lift && comm === 'hybrid') {
        var rb = dMap.gold_ribbon_lift.worldPos || { x: -4, y: -12, z: 7.2 };
        var rCurve = new THREE.CubicBezierCurve3(
          w2t(rb.x - 14, rb.y, 6.8),
          w2t(rb.x - 4, rb.y - 2, 16.5),
          w2t(rb.x + 8, rb.y + 2, 18.0),
          w2t(rb.x + 14, rb.y, 14.5)
        );
        var rib = new THREE.Mesh(new THREE.TubeGeometry(rCurve, 26, 2.2, 8, false), mat.goldRibbon);
        rib.scale.set(1, 0.35, 1);
        rib.castShadow = true;
        parent.add(rib);
      }
      if (dMap.tin_whisker) {
        var tw = dMap.tin_whisker.worldPos || { x: 52, y: 56, z: 10 };
        var twCurve = new THREE.CubicBezierCurve3(
          w2t(tw.x, tw.y, tw.z + 1.0),
          w2t(tw.x + 6, tw.y - 2, tw.z + 6.5),
          w2t(tw.x + 12, tw.y + 3, tw.z + 10.5),
          w2t(tw.x + 18, tw.y + 1, tw.z + 12.2)
        );
        var whisk = new THREE.Mesh(new THREE.TubeGeometry(twCurve, 22, 0.22, 6, false), mat.whiskerMat);
        parent.add(whisk);
      }
      if (dMap.toroid_staking_crack && comm === 'hybrid') {
        var tp = dMap.toroid_staking_crack.worldPos || { x: -72, y: 48, z: 6.4 };
        // Compact ferrite toroid inductor with copper windings & cracked amber staking epoxy
        var tor = new THREE.Mesh(new THREE.TorusGeometry(9.0, 3.6, 14, 28), mat.toroidCore);
        tor.rotation.x = Math.PI * 0.5;
        tor.position.set(tp.x, 10.2, tp.y);
        tor.castShadow = true;
        parent.add(tor);
        for (var wi = 0; wi < 8; wi += 1) {
          var wa = (wi / 8) * Math.PI * 2;
          var coil = new THREE.Mesh(new THREE.TorusGeometry(4.0, 0.55, 8, 14), mat.copperWire);
          coil.position.set(tp.x + Math.cos(wa) * 9.0, 10.2, tp.y + Math.sin(wa) * 9.0);
          coil.rotation.y = -wa;
          parent.add(coil);
        }
        var stake = new THREE.Mesh(new THREE.CylinderGeometry(11.8, 13.5, 4.2, 24), mat.darkAmberEpoxy);
        stake.position.set(tp.x, 8.2, tp.y);
        parent.add(stake);
        var sCr = new THREE.Mesh(new THREE.BoxGeometry(22, 4.8, 1.3), mat.crackMat);
        sCr.rotation.y = 0.65;
        sCr.position.set(tp.x, 8.5, tp.y);
        parent.add(sCr);
      }
    }

    function addMlcc(parent, cx, cy, zBase, len, wid, hCap, isDewetted, isCracked, isTilted) {
      var mGrp = new THREE.Group();
      mGrp.position.set(cx, zBase, cy);
      if (isTilted) {
        mGrp.rotation.z = 0.24; // noticeably tilted / partially tombstoned upward
        mGrp.position.y += len * 0.12;
      }
      var targetP = mGrp;
      var lx0 = cx, ly0 = cy, lz0 = zBase;
      cx = 0; cy = 0; zBase = 0;
      var hx = len * 0.5, hy = wid * 0.5;
      var capW = Math.min(6.2, len * 0.22);
      // Soft contact AO skirt grounding MLCC beneath terminations
      var mAo = new THREE.Mesh(new THREE.PlaneGeometry(len + 6, wid + 5), mat.creviceAoMat);
      mAo.rotation.x = -Math.PI * 0.5;
      mAo.position.set(0, 0.04, 0);
      targetP.add(mAo);
      // Center BaTiO3 ceramic dielectric body recessed cleanly inside terminations (zero z-fighting)
      addSlab(targetP, cx - hx + capW - 0.6, cy - hy + 0.35, cx + hx - capW + 0.6, cy + hy - 0.35, zBase + 0.15, zBase + hCap - 0.1, 0.8, 0.35, mat.mlccBody, null, true);
      // Gold thick-film landing pads + rounded Ni/Sn end-cap terminations + concave solder fillets
      [-1, 1].forEach(function (side) {
        var xA = side < 0 ? cx - hx - 0.5 : cx + hx - capW;
        var xB = side < 0 ? cx - hx + capW : cx + hx + 0.5;
        addSlab(targetP, xA - (side < 0 ? 1.8 : 0.4), cy - hy - 1.2, xB + (side > 0 ? 1.8 : 0.4), cy + hy + 1.2, zBase - 0.05, zBase + 0.28, 0.9, 0.1, mat.platedGold, null, false);
        // End-cap termination slightly taller and wider than ceramic body
        addSlab(targetP, xA, cy - hy, xB, cy + hy, zBase + 0.12, zBase + hCap + 0.22, 0.9, 0.45, mat.niTinTerm, null, true);
        // Base solder fillet meniscus
        var fX1 = side < 0 ? xA - 1.4 : xA - 0.2;
        var fX2 = side < 0 ? xB + 0.2 : xB + 1.4;
        addSlab(targetP, fX1, cy - hy - 0.7, fX2, cy + hy + 0.7, zBase + 0.12, zBase + Math.min(2.6, hCap * 0.42), 1.0, 0.8, mat.solder, null, true);
      });
      if (isDewetted) {
        var ball = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 14), mat.dewetted);
        ball.position.set(cx - hx - 1.2, zBase + 2.5, cy);
        ball.castShadow = true;
        targetP.add(ball);
      }
      if (isCracked) {
        var mCr = new THREE.Mesh(new THREE.BoxGeometry(len * 0.42, hCap + 0.6, 1.15), mat.crackMat);
        mCr.position.set(cx + 1.5, zBase + hCap * 0.52, cy);
        mCr.rotation.y = 0.72;
        targetP.add(mCr);
      }
      parent.add(mGrp);
    }

    function disposeGroup(g) {
      var seenGeo = typeof Set === 'function' ? new Set() : null;
      function rec(node) {
        while (node.children && node.children.length > 0) {
          var child = node.children[0];
          rec(child);
          if (child.geometry && typeof child.geometry.dispose === 'function') {
            if (!seenGeo || !seenGeo.has(child.geometry)) {
              if (seenGeo) seenGeo.add(child.geometry);
              child.geometry.dispose();
            }
          }
          if (child.userData && child.userData._disposeMatTex && child.material) {
            if (child.material.map && typeof child.material.map.dispose === 'function') child.material.map.dispose();
            if (typeof child.material.dispose === 'function') child.material.dispose();
          }
          node.remove(child);
        }
      }
      rec(g);
    }

    function rebuildUnit(targetGrp, unit, isPristinePeek, showCallouts) {
      targetGrp = targetGrp || unitGroup;
      disposeGroup(targetGrp);
      if (!unit) return;
      var dMap = Object.create(null);
      var aMap = Object.create(null);
      if (!isPristinePeek) {
        (unit.defects || []).forEach(function (d) { dMap[d.id] = d; });
        (unit.cosmeticAnomalies || []).forEach(function (a) { aMap[a.id] = a; });
      }
      var comm = unit.commodityId || 'monolithic';
      activePkgMat = (comm === 'hybrid' && unit.hybridConfigId === 'rf_microwave_ltcc') ? mat.blackAlumina : mat.pkgBody;
      var bondOpts = {};

      if (comm === 'oscillator') {
        addCavity(targetGrp, 118, 92, 26, Boolean(dMap.seal_ring_contamination), dMap, aMap, unit);
        // Alumina IC shelf on left half cleanly clearing all right-side posts (-20)
        addSlab(targetGrp, -116, -90, -10, 90, 2.0, 8.0, 1.5, 0.35, mat.pkgBody, null, true);
        // Die aligned to data pads (-58, 0, z=12.2, pads at ±19)
        addDieBlock(targetGrp, -58, 0, 26, 32, 8.0, 12.0, dMap, mat.oscDieTop, aMap);
        addMlcc(targetGrp, -58, 56, 8.0, 32, 16, 7.0, Boolean(dMap.dewetted_solder_fillet), Boolean(dMap.passive_misalign_crack), Boolean(dMap.tilted_tombstone_passive));
        bondOpts = { traceLen: 14, minX: -112, maxX: -13, minY: -84, maxY: 84 };

        // Slim formed Kovar/stainless spring mounting clips gripping the crystal blank
        var zLeft = 20;
        var zRight = dMap.crystal_clip_tilt ? 9 : 20;
        var zMid = (zLeft + zRight) * 0.5;
        var qTilt = Math.atan2(zRight - zLeft, 78);
        [
          { x: -1, zTop: zLeft },
          { x: 71, zTop: zRight }
        ].forEach(function (cp, ci) {
          // Base solder mounting pad on gold floor
          addSlab(targetGrp, cp.x - 6, -13, cp.x + 6, 13, 3.0, 4.1, 1.2, 0.25, mat.solder, null, false);
          // Slim vertical spring pedestal
          addSlab(targetGrp, cp.x - 2.1, -9, cp.x + 2.1, 9, 3.9, cp.zTop - 2.2, 0.6, 0.25, mat.clipMetal, null, true);
          // Top clamping jaw tab gripping crystal edge + silver conductive epoxy fillet dot
          var jx = ci === 0 ? cp.x + 4.5 : cp.x - 4.5;
          addSlab(targetGrp, Math.min(cp.x - 2.0, jx), -8.5, Math.max(cp.x + 2.0, jx), 8.5, cp.zTop - 0.1, cp.zTop + 1.0, 0.8, 0.22, mat.clipMetal, null, true);
          var epDot = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.6, 20), mat.epoxy);
          epDot.position.set(ci === 0 ? cp.x + 3.2 : cp.x - 3.2, cp.zTop + 0.1, 0);
          targetGrp.add(epDot);
        });

        // Translucent AT-cut quartz crystal blank
        var qGroup = new THREE.Group();
        qGroup.position.set(35, zMid - 1.5, 0);
        qGroup.rotation.z = qTilt;
        var qMesh = new THREE.Mesh(new THREE.BoxGeometry(78, 2.8, 56), mat.quartz);
        qMesh.castShadow = true;
        qMesh.receiveShadow = true;
        qGroup.add(qMesh);
        // Authentic evaporated gold keyhole electrode (center disc + dual neck tabs to clips)
        var elDisc = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.26, 36), mat.gold);
        elDisc.position.set(0, 1.52, 0);
        qGroup.add(elDisc);
        var elTab = new THREE.Mesh(new THREE.BoxGeometry(72, 0.24, 6.2), mat.gold);
        elTab.position.set(0, 1.5, 0);
        qGroup.add(elTab);
        // Matching underside disc subtle hint visible through quartz
        var elBot = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 15.5, 0.18, 32), mat.brazeGold);
        elBot.position.set(0, -1.45, 0);
        qGroup.add(elBot);
        if (dMap.crystal_epoxy_bridging) {
          // Silver conductive epoxy smear bridging from left mounting clip onto gold keyhole electrode
          var eBridge = new THREE.Mesh(new THREE.BoxGeometry(24, 0.55, 7.5), mat.epoxySilver);
          eBridge.position.set(-22, 1.56, 1.2);
          eBridge.rotation.y = 0.08;
          qGroup.add(eBridge);
          var eBlob = new THREE.Mesh(new THREE.SphereGeometry(4.2, 14, 10), mat.epoxySilver);
          eBlob.scale.set(1.4, 0.28, 0.9);
          eBlob.position.set(-14, 1.58, 0.8);
          qGroup.add(eBlob);
        }
        if (dMap.quartz_surface_haze) {
          // Cloudy pale outgassing film patches across translucent quartz blank
          [[-12, 10, 14], [14, -8, 12], [2, 14, 10]].forEach(function (hz) {
            var hPatch = new THREE.Mesh(new THREE.CylinderGeometry(hz[2], hz[2] * 1.1, 0.08, 20), mat.hazeMat);
            hPatch.position.set(hz[0], 1.48, hz[1]);
            qGroup.add(hPatch);
          });
        }
        if (dMap.crystal_blank_chip) {
          var qChip = new THREE.Mesh(new THREE.BoxGeometry(13, 3.4, 11), mat.defectDark);
          qChip.position.set(31, 0, -22);
          qChip.rotation.y = 0.5;
          qGroup.add(qChip);
        }
        targetGrp.add(qGroup);
      } else if (comm === 'discrete') {
        addCavity(targetGrp, 96, 86, 26, Boolean(dMap.seal_ring_contamination), dMap, aMap, unit);
        // Gold-plated Cu/Mo flange base inside cavity
        addSlab(targetGrp, -94, -84, 94, 84, 2.0, 8.0, 1.5, 0.35, mat.platedGold, null, false);
        // Die sized to encompass all 6 source pads (-36..39, -14) AND gate pad (-44, 34) cleanly
        addDieBlock(targetGrp, 0, 2, 52, 42, 8.0, 14.0, dMap, mat.mosfetDieTop, aMap);
        bondOpts = { hermeticPost: true, postBaseZ: 8.0 };

      } else if (comm === 'hybrid') {
        addCavity(targetGrp, 132, 108, 28, Boolean(dMap.seal_ring_contamination), dMap, aMap, unit);
        // Thick-film alumina substrate top at z = 6.2 matching precap-3d-data.js post.z = 6.3
        addSlab(targetGrp, -130, -106, 130, 106, 2.0, 6.2, 2.0, 0.35, mat.pkgBody, null, false);
        // UV-normalized thick-film substrate graphic plane (gold bus, routed tracks, vias, RuO2 resistors)
        var hybTop = new THREE.Mesh(new THREE.PlaneGeometry(256, 208), mat.hybridSubstrate);
        hybTop.rotation.x = -Math.PI * 0.5;
        hybTop.position.set(0, 6.23, 0);
        hybTop.receiveShadow = true;
        targetGrp.add(hybTop);
        if (aMap.benign_substrate_stain) {
          var sStain = new THREE.Mesh(new THREE.CylinderGeometry(18, 20, 0.05, 24), mat.stainMat);
          sStain.scale.set(1.4, 1, 0.8);
          sStain.position.set(-18, 6.26, 74);
          targetGrp.add(sStain);
        }
        if (aMap.benign_trim_kerf && !dMap.resistor_trim_overcut) {
          addSlab(targetGrp, -106, 70, -100, 82, 6.2, 7.0, 0.5, 0.14, mat.platedGold, null, true);
          addSlab(targetGrp, -84, 70, -78, 82, 6.2, 7.0, 0.5, 0.14, mat.platedGold, null, true);
          addSlab(targetGrp, -100.5, 70.5, -83.5, 81.5, 6.2, 6.85, 0.4, 0.12, mat.resistorBody, null, true);
          var okKerf = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 3.8), mat.laserKerf);
          okKerf.position.set(-92, 6.85, 79.4);
          targetGrp.add(okKerf);
        }
        var hCfg = unit.hybridConfigId || 'dual_asic_mcm';
        bondOpts = { shortPad: true };
        if (hCfg === 'power_dc_dc') {
          addDieBlock(targetGrp, -66, -24, 28, 26, 6.2, 13.5, dMap);
          addDieBlock(targetGrp, 44, -22, 34, 26, 6.2, 13.5, {}, mat.mosfetDieTop);
          addMlcc(targetGrp, -36, 56, 6.2, 36, 18, 8.0, Boolean(dMap.dewetted_solder_fillet), Boolean(dMap.passive_misalign_crack), Boolean(dMap.tilted_tombstone_passive));
          addMlcc(targetGrp, 50, 56, 6.2, 32, 16, 7.5, false);
        } else if (hCfg === 'rf_microwave_ltcc') {
          addDieBlock(targetGrp, -58, 0, 26, 24, 6.2, 12.0, dMap, mat.rfDieTop, aMap);
          addDieBlock(targetGrp, 54, 0, 26, 24, 6.2, 12.0, {}, mat.rfDieTop, aMap);
          addMlcc(targetGrp, 0, 68, 6.2, 28, 14, 6.5, Boolean(dMap.dewetted_solder_fillet), Boolean(dMap.passive_misalign_crack), Boolean(dMap.tilted_tombstone_passive));
        } else if (hCfg === 'quad_sensor_afe') {
          addDieBlock(targetGrp, -72, -30, 20, 18, 6.2, 12.0, dMap);
          addDieBlock(targetGrp, 0, -30, 20, 18, 6.2, 12.0, {});
          addDieBlock(targetGrp, -72, 22, 20, 18, 6.2, 12.0, {});
          addDieBlock(targetGrp, 0, 22, 20, 18, 6.2, 12.0, {});
          addMlcc(targetGrp, 68, 2, 6.2, 32, 16, 7.0, Boolean(dMap.dewetted_solder_fillet), Boolean(dMap.passive_misalign_crack), Boolean(dMap.tilted_tombstone_passive));
        } else {
          // dual_asic_mcm (default)
          addDieBlock(targetGrp, -56, -18, 28, 26, 6.2, 13.5, dMap);
          addDieBlock(targetGrp, 52, -18, 29, 26, 6.2, 13.5, {});
          addMlcc(targetGrp, 38, 56, 6.2, 34, 18, 8.0, Boolean(dMap.dewetted_solder_fillet), Boolean(dMap.passive_misalign_crack), Boolean(dMap.tilted_tombstone_passive));
          addMlcc(targetGrp, -62, 60, 6.2, 28, 14, 7.0, false);
        }
      } else {
        // Monolithic IC — single continuous bevelled shelf frame (zero corner seams!)
        addCavity(targetGrp, 112, 112, 28, Boolean(dMap.seal_ring_contamination), dMap, aMap, unit);
        addSlab(targetGrp, -110, -110, 110, 110, 2.0, 10.0, 1.5, 0.35, mat.pkgBody, [-70, -70, 70, 70, 1.5], true);
        addDieBlock(targetGrp, 0, 0, 48, 48, 2.0, 12.0, dMap, mat.dieTop, aMap);
        bondOpts = { traceLen: 22, minX: -108, maxX: 108, minY: -108, maxY: 108 };
      }

      // Wire bonds from shared data source
      if (Data && typeof Data.getCommodityBondPairs === 'function') {
        var pairs = Data.getCommodityBondPairs(comm, unit.hybridConfigId);
        var WIRE_DEFECT_IDS = [
          'ball_oversquash', 'ball_offpad', 'undersized_ball', 'illegal_rebond',
          'golf_club_exit', 'bad_compound_bond', 'wire_neck_nick', 'wedge_heel_crack',
          'heavy_dog_ears', 'xaxis_skidded_crescent', 'long_pigtail', 'missing_lifted_wire',
          'sagging_loop', 'excessive_loop_height', 'crossing_wires', 'no_stress_relief_taut',
          'bond_on_die_mount', 'passivation_corrosion', 'excessive_probe_disturbed', 'purple_plague_imc', 'swept_bowed_wire', 'al_wedge_tool_mark', 'misaligned_passivation_window'
        ];
        pairs.forEach(function (pair) {
          var dTypes = Object.create(null);
          WIRE_DEFECT_IDS.forEach(function (k) {
            if (dMap[k] && dMap[k].targetIdx === pair.idx) dTypes[k] = true;
          });
          var pPad = pair.pad;
          if (dMap.die_rotation_misalign) {
            var dCx = comm === 'hybrid' ? (unit.hybridConfigId === 'power_dc_dc' ? -66 : (unit.hybridConfigId === 'rf_microwave_ltcc' ? -58 : (unit.hybridConfigId === 'quad_sensor_afe' ? -72 : -56))) : (comm === 'oscillator' ? -58 : 0);
            var dCy = comm === 'hybrid' ? (unit.hybridConfigId === 'power_dc_dc' ? -24 : (unit.hybridConfigId === 'rf_microwave_ltcc' ? 0 : (unit.hybridConfigId === 'quad_sensor_afe' ? -30 : -18))) : (comm === 'discrete' ? 2 : 0);
            var applyRot = comm !== 'hybrid' || !pair.dieIndex;
            if (applyRot) {
              var rx0 = pPad.x - dCx, ry0 = pPad.y - dCy;
              var ca = Math.cos(0.16), sa = Math.sin(0.16);
              pPad = { x: dCx + rx0 * ca + ry0 * sa, y: dCy - rx0 * sa + ry0 * ca, z: pPad.z };
            }
          }
          addBondWire(targetGrp, pPad, pair.post, 16, pair.wireType || 'au', dTypes, pair.idx, bondOpts, aMap);
        });
      }

      addDefectsGlobal(targetGrp, dMap, comm);

      // 3D Defect View / debrief highlight rings around every active defect
      if (showCallouts && !isPristinePeek && unit.defects && unit.defects.length) {
        unit.defects.forEach(function (d) {
          var wp = d.worldPos || { x: 0, y: 0, z: 12 };
          var cRing = new THREE.Mesh(new THREE.TorusGeometry(9.5, 0.72, 10, 32), mat.calloutMat);
          cRing.rotation.x = Math.PI * 0.5;
          cRing.position.set(wp.x, (wp.z || 10) + 1.8, wp.y);
          targetGrp.add(cRing);
        });
      }
    }

    function render(unit, cam) {
      if (!cam) return;
      var isPeek = Boolean(cam.showPristinePeek);
      var showCallouts = Boolean(cam.revealDefects);
      var unitKey = unit ? (
        unit.commodityId + '|' + (unit.hybridConfigId || '') + '|' + (unit.unitNum || unit.seed || '') +
        '|' + ((unit.defects || []).map(function (d) { return d.id; }).join(',')) +
        '|a:' + ((unit.cosmeticAnomalies || []).map(function (a) { return a.id; }).join(',')) + '|p:' + (isPeek ? '1' : '0') + '|r:' + (showCallouts ? '1' : '0')
      ) : '';
      if (unitKey !== lastUnitKey) {
        lastUnitKey = unitKey;
        rebuildUnit(unitGroup, unit, isPeek, showCallouts);
      }

      // Exact 1:1 gimbal-free camera basis matching precap-3d-renderer.js project() & focusOn():
      // tiltDeg = 0° is straight top-down; tiltDeg = 70° is low oblique side view.
      var yaw = ((cam.yawDeg || 0) * Math.PI) / 180;
      var tilt = Math.max(0.5, Math.min(72, cam.tiltDeg != null ? cam.tiltDeg : 32));
      var tiltRad = (tilt * Math.PI) / 180;
      var sinY = Math.sin(yaw), cosY = Math.cos(yaw);
      var sinT = Math.sin(tiltRad), cosT = Math.cos(tiltRad);
      var dist = 480 / Math.max(0.32, (cam.mag || 30) / 30);

      // Invert 2D panX/panY onto world target plane (y=10) so panning follows the mouse at any yaw/tilt
      var panX = cam.panX || 0;
      var panY = cam.panY || 0;
      var safeCt = Math.max(0.35, cosT);
      var ryPan = -panY / safeCt;
      var rxPan = -panX;
      var tx = rxPan * cosY + ryPan * sinY;
      var tz = -rxPan * sinY + ryPan * cosY;
      var ty = 10;

      // Orthogonal camera direction & up vector (zero gimbal lock even at Top 0°)
      camera.up.set(-sinY * cosT, sinT, -cosY * cosT);
      camera.position.set(
        tx + sinT * sinY * dist,
        ty + cosT * dist,
        tz + sinT * cosY * dist
      );
      camera.lookAt(tx, ty, tz);

      // Sync calibrated diffused microscope lighting mode & angle (reduced glare/reflectivity)
      var fillK = envRT ? 0.30 : 1;
      var envK = 0.45;
      var la = ((cam.lightAngleDeg || 35) * Math.PI) / 180;
      if (cam.lightMode === 'darkfield') {
        scene.background.set('#04070d');
        ambLight.intensity = 0.08 * fillK;
        envK = 0.08;
        hemiLight.intensity = 0.12 * fillK;
        keyLight.intensity = 0.18;
        rimLight.intensity = 650;
        dfLightA.intensity = 2800;
        dfLightB.intensity = 2400;
        dfLightA.position.set(Math.cos(la) * 165, 26, Math.sin(la) * 165);
        dfLightB.position.set(-Math.cos(la) * 165, 26, -Math.sin(la) * 165);
      } else if (cam.lightMode === 'coaxial') {
        scene.background.set('#0b111e');
        ambLight.intensity = 0.40 * fillK;
        envK = 0.36;
        hemiLight.intensity = 0.48 * fillK;
        keyLight.intensity = 2.4;
        keyLight.position.set(0, 380, 12);
        rimLight.intensity = 500;
        dfLightA.intensity = 0;
        dfLightB.intensity = 0;
      } else {
        // Diffused oblique ring-light mode
        scene.background.set('#090e1a');
        ambLight.intensity = 0.52 * fillK;
        envK = 0.48;
        hemiLight.intensity = 0.65 * fillK;
        keyLight.intensity = 1.65;
        keyLight.position.set(Math.cos(la) * 210, 230, Math.sin(la) * 210);
        rimLight.intensity = 1600;
        dfLightA.intensity = 0;
        dfLightB.intensity = 0;
      }

      if ('environmentIntensity' in scene) scene.environmentIntensity = envK;
      if (showCallouts && mat.calloutMat) {
        var pulse = 0.85 + 0.55 * Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.006);
        mat.calloutMat.emissiveIntensity = pulse;
      }
      if (cam.compareSplit && unit) {
        var baseKey = unit.commodityId + '|' + (unit.hybridConfigId || '') + '|' + (unit.unitNum || unit.seed || '');
        if (baseKey !== lastPristineKey) {
          lastPristineKey = baseKey;
          rebuildUnit(pristineGroup, unit, true, false);
        }
        var wCss = 760;
        var hCss = 510;
        var splitX = Math.max(1, Math.min(wCss - 1, Math.round((cam.splitRatio || 0.5) * wCss)));
        renderer.setScissorTest(true);
        // Left half: active unit under test
        unitGroup.visible = true;
        pristineGroup.visible = false;
        renderer.setScissor(0, 0, splitX, hCss);
        renderer.setViewport(0, 0, wCss, hCss);
        renderer.render(scene, camera);
        // Right half: pristine golden reference
        unitGroup.visible = false;
        pristineGroup.visible = true;
        renderer.setScissor(splitX, 0, wCss - splitX, hCss);
        renderer.setViewport(0, 0, wCss, hCss);
        renderer.render(scene, camera);
        renderer.setScissorTest(false);
        unitGroup.visible = true;
        pristineGroup.visible = false;
      } else {
        renderer.setScissorTest(false);
        unitGroup.visible = true;
        pristineGroup.visible = false;
        renderer.render(scene, camera);
      }
    }

    function getScalePxPerWorld(cam) {
      var dist = 480 / Math.max(0.32, ((cam && cam.mag) || 30) / 30);
      var worldH = 2 * dist * Math.tan((34 * Math.PI) / 360);
      return 510 / Math.max(1, worldH);
    }

    function dispose() {
      disposeGroup(unitGroup);
      disposeGroup(pristineGroup);
      benchGeo.dispose();
      ['ceramicAlbedoW', 'ceramicBumpW', 'platingW'].forEach(function (k) { if (tex[k]) tex[k].dispose(); });
      benchMat.dispose();
      if (envRT) envRT.dispose();
      Object.keys(mat).forEach(function (k) {
        if (mat[k] && typeof mat[k].dispose === 'function') mat[k].dispose();
      });
      Object.keys(tex).forEach(function (k) {
        if (tex[k] && typeof tex[k].dispose === 'function') tex[k].dispose();
      });
      if (renderer && typeof renderer.dispose === 'function') renderer.dispose();
    }

    return {
      render: render,
      getScalePxPerWorld: getScalePxPerWorld,
      dispose: dispose
    };
  }

  return {
    isSupported: isSupported,
    createPrecapWebGLRenderer: createPrecapWebGLRenderer
  };
}));
