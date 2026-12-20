/* Pre-Cap 3D procedural PBR texture generator (offline/file:// safe, zero external assets). */
(function (factory) {
  var root = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this);
  var api = factory(root && root.THREE_PRECAP);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Precap3dTextures = api;
}(function (THREE) {
  'use strict';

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

    // Procedural brittle fracture / micro-scratch bump map for cracks & gouges
    var fractureBump = makeCanvasTex(128, function (g, sz) {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, sz, sz);
      var rnd = makeSeededRand(8831);
      for (var i = 0; i < 1800; i += 1) {
        var v = Math.floor(50 + rnd() * 140);
        g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        g.fillRect(Math.floor(rnd() * sz), Math.floor(rnd() * sz), 2, 1);
      }
      g.strokeStyle = '#202020';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, sz * 0.5);
      for (var x = 8; x <= sz; x += 8) g.lineTo(x, sz * 0.5 + (rnd() - 0.5) * 18);
      g.stroke();
    }, 2, 1, false);

    // Ultrasonic wedge-bond tool striation bump map for heavy Al wire bonds
    var wedgeBump = makeCanvasTex(128, function (g, sz) {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, sz, sz);
      var rnd = makeSeededRand(2072);
      for (var y = 0; y < sz; y += 3) {
        var v = Math.floor(92 + (rnd() - 0.5) * 60 + Math.sin(y * 0.85) * 24);
        g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        g.fillRect(0, y, sz, 2);
      }
    }, 2, 2, false);

    return {
      ceramicAlbedo: ceramicAlbedo,
      fractureBump: fractureBump,
      wedgeBump: wedgeBump,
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


  return {
    makeCanvasTex: makeCanvasTex,
    makeSeededRand: makeSeededRand,
    createPbrTextures: createPbrTextures
  };
}));
