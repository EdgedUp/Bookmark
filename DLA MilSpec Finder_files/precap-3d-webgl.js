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
      // Thick-film RuO2 dark resistor bars with silver-pale laser trim kerfs
      var resistors = [[90, 405, 48, 22], [156, 405, 36, 18], [320, 412, 52, 20], [388, 412, 34, 18]];
      resistors.forEach(function (r) {
        g.fillStyle = 'rgba(212,175,88,0.75)';
        g.fillRect(r[0] - 8, r[1] + 1, r[2] + 16, r[3] - 2);
        g.fillStyle = '#252930';
        g.fillRect(r[0], r[1], r[2], r[3]);
        // laser L-cut trim kerf
        g.fillStyle = '#d4cdc0';
        g.fillRect(r[0] + r[2] * 0.45, r[1] + r[3] * 0.42, 3, r[3] * 0.58);
      });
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
      // Room shell: dim neutral grey lab walls, darker floor
      var roomG = new THREE.BoxGeometry(40, 20, 40);
      var roomM = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#5a5e66', emissiveIntensity: 0.8, side: THREE.DoubleSide });
      var room = new THREE.Mesh(roomG, roomM);
      room.position.y = 6;
      envScene.add(room);
      disposables.push(roomG, roomM);
      panel(40, 40, '#0d0f12', 1.0, [0, -3.9, 0], [0, 10, 0]);
      // Overhead softbox, two side strip-boxes and a warm ring-light halo
      panel(20, 20, '#ffffff', 3.5, [0, 15.5, 0], [0, 0, 0]);
      panel(3, 12, '#fff4e0', 4.0, [14, 6, 6], [0, 0, 0]);
      panel(3, 12, '#e6f0ff', 3.0, [-14, 6, -6], [0, 0, 0]);
      panel(14, 2, '#ffffff', 2.2, [0, 4, -16], [0, 0, 0]);
      var ringG = new THREE.TorusGeometry(7, 1.2, 12, 64);
      var ringM = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#fffaf0', emissiveIntensity: 5.0 });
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
      renderer.toneMappingExposure = 1.0;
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
      pkgBody: new THREE.MeshPhysicalMaterial({ map: tex.ceramicAlbedoW, roughness: 0.78, metalness: 0.0, bumpMap: tex.ceramicBumpW, bumpScale: 0.1, sheen: 0.25, sheenRoughness: 0.8, sheenColor: '#fff8ee', envMapIntensity: 0.8 }),
      platedGold: new THREE.MeshStandardMaterial({ color: '#f2c86e', roughness: 0.55, roughnessMap: tex.platingW, metalness: 1.0, bumpMap: tex.platingW, bumpScale: 0.025 }),
      brazeGold: new THREE.MeshStandardMaterial({ color: '#e9bf66', roughness: 0.3, metalness: 1.0 }),
      floorKovar: new THREE.MeshStandardMaterial({ color: '#e6bd6a', roughness: 0.42, roughnessMap: tex.kovarBump, metalness: 1.0, bumpMap: tex.kovarBump, bumpScale: 0.06 }),
      ceramicShelf: new THREE.MeshStandardMaterial({ map: tex.ceramicAlbedo, bumpMap: tex.ceramicBump, bumpScale: 0.14, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.7 }),
      gold: new THREE.MeshStandardMaterial({ color: '#f2c86e', roughness: 0.5, roughnessMap: tex.kovarBump, metalness: 1.0, bumpMap: tex.kovarBump, bumpScale: 0.03 }),
      goldWire: new THREE.MeshStandardMaterial({ color: '#f5cf7a', roughness: 0.16, metalness: 1.0 }),
      alWire: new THREE.MeshStandardMaterial({ color: '#d9dce0', roughness: 0.24, metalness: 1.0 }),
      alPad: new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.38, metalness: 1.0 }),
      dieBody: new THREE.MeshStandardMaterial({ color: '#50545c', roughness: 0.48, metalness: 0.55, bumpMap: tex.ceramicBumpW, bumpScale: 0.04 }),
      dieTop: new THREE.MeshPhysicalMaterial({ map: tex.dieAlbedo, metalnessMap: tex.dieMetal, roughnessMap: tex.dieRough, roughness: 0.6, metalness: 0.9, clearcoat: 1.0, clearcoatRoughness: 0.04, iridescence: 0.35, iridescenceIOR: 2.0 }),
      mosfetDieTop: new THREE.MeshPhysicalMaterial({ map: tex.mosfetAlbedo, metalnessMap: tex.mosfetMetal, roughnessMap: tex.mosfetRough, roughness: 0.55, metalness: 0.92, clearcoat: 0.72, clearcoatRoughness: 0.1 }),
      hybridSubstrate: new THREE.MeshPhysicalMaterial({ map: tex.hybridSubAlbedo, bumpMap: tex.ceramicBumpW, bumpScale: 0.1, roughness: 0.84, metalness: 0.0, sheen: 0.2, sheenRoughness: 0.85, envMapIntensity: 0.72 }),
      glassSeal: new THREE.MeshPhysicalMaterial({ color: '#1a232e', roughness: 0.12, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.04 }),
      niTinTerm: new THREE.MeshStandardMaterial({ color: '#cfd3d8', roughness: 0.26, metalness: 1.0 }),
      epoxy: new THREE.MeshPhysicalMaterial({ map: worldTex(tex.epoxyAlbedo, 1 / 12), roughness: 0.42, metalness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
      solder: new THREE.MeshStandardMaterial({ color: '#c8ccd2', roughness: 0.18, metalness: 1.0 }),
      dewetted: new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.62, metalness: 0.7 }),
      mlccBody: new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.7, metalness: 0.0, bumpMap: tex.ceramicBump, bumpScale: 0.1 }),
      quartz: new THREE.MeshPhysicalMaterial({ color: '#f1f7fb', roughness: 0.06, metalness: 0.0, transparent: true, opacity: 0.5, clearcoat: 1.0, clearcoatRoughness: 0.03, ior: 1.46 }),
      clipMetal: new THREE.MeshStandardMaterial({ color: '#b8bcc2', roughness: 0.3, metalness: 1.0 }),
      defectDark: new THREE.MeshStandardMaterial({ color: '#141518', roughness: 0.9, metalness: 0.1 }),
      bleedResin: new THREE.MeshPhysicalMaterial({ color: '#92400e', roughness: 0.18, metalness: 0.0, transparent: true, opacity: 0.6, clearcoat: 0.9 }),
      fiberMat: new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.6, metalness: 0.0, transparent: true, opacity: 0.88, sheen: 0.6 })
    };

    // Anti-static bench mat under the package for grounding + contact shadows
    var benchGeo = new THREE.PlaneGeometry(1600, 1600);
    var benchMat = new THREE.MeshStandardMaterial({ map: tex.benchAlbedo, roughness: 0.98, metalness: 0.0, envMapIntensity: 0.2 });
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
    var lastUnitKey = '';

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

    function addCavity(parent, hw, hh, depth, hasSealDefect) {
      var wt = 16;
      var ow = hw + wt, oh = hh + wt;
      // Co-fired alumina base (multilayer: visible as a slightly larger bottom tier)
      addSlab(parent, -ow - 2, -oh - 2, ow + 2, oh + 2, 0, 3.2, 5, 0.9, mat.pkgBody, null, true);
      // Gold-plated die-attach floor metallization
      addSlab(parent, -hw + 1, -hh + 1, hw - 1, hh - 1, 2.9, 3.25, 1.5, 0.12, mat.platedGold, null, false);
      // Cavity wall ring (one continuous fired-ceramic frame with soft fillets)
      addSlab(parent, -ow, -oh, ow, oh, 3.0, depth, 4, 0.8, mat.pkgBody, [-hw, -hh, hw, hh, 1.2], true);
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

      if (hasSealDefect) {
        var smud = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.8, 1.2, 24), mat.defectDark);
        smud.position.set(hw + 8, depth + 2.5, -20);
        smud.scale.set(1, 1, 1.4);
        smud.castShadow = true;
        parent.add(smud);
      }
    }

    function addDieBlock(parent, cx, cy, hw, hh, zBot, zTop, dMap, topMat) {
      // Epoxy / eutectic fillet skirt beneath die
      var fPad = dMap.insufficient_fillet ? 1.2 : 4.2;
      // Concave meniscus: deep bevel makes the fillet climb the die sidewall like real Ag-epoxy
      var fH = dMap.insufficient_fillet ? 1.4 : 3.4;
      addSlab(parent, cx - hw - fPad, cy - hh - fPad, cx + hw + fPad, cy + hh + fPad, zBot - 0.1, zBot + fH, fPad + 1.5, Math.min(fPad, fH) * 0.95, mat.epoxy, null, true);
      if (dMap.epoxy_bleedout) {
        var bleed = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 0.35, 24), mat.bleedResin);
        bleed.position.set(cx + hw + 6, zBot + 0.1, cy + hh + 4);
        parent.add(bleed);
      }
      // Silicon body + clearcoat metallization top
      addSlab(parent, cx - hw, cy - hh, cx + hw, cy + hh, zBot, zTop - 0.3, 0.4, 0.18, mat.dieBody, null, true);
      var topGeo = new THREE.BoxGeometry(hw * 2, 0.4, hh * 2);
      var topMesh = new THREE.Mesh(topGeo, topMat || mat.dieTop);
      topMesh.position.set(cx, zTop - 0.15, cy);
      topMesh.receiveShadow = true;
      parent.add(topMesh);

      if (dMap.die_edge_crack) {
        var chip = new THREE.Mesh(new THREE.BoxGeometry(10, zTop - zBot + 0.6, 12), mat.defectDark);
        chip.position.set(cx + hw - 2, (zBot + zTop) * 0.5, cy - hh * 0.22);
        chip.rotation.y = 0.45;
        parent.add(chip);
      }
      if (dMap.metal_scratch) {
        var sc = new THREE.Mesh(new THREE.BoxGeometry(28, 0.5, 2.2), mat.defectDark);
        sc.position.set(cx + 4, zTop + 0.18, cy);
        sc.rotation.y = -0.56;
        parent.add(sc);
        var burr = new THREE.Mesh(new THREE.BoxGeometry(26, 0.6, 0.55), mat.alWire);
        burr.position.set(cx + 4.8, zTop + 0.25, cy + 1.1);
        burr.rotation.y = -0.56;
        parent.add(burr);
      }
      if (dMap.metal_bridging) {
        var br = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 8.5), mat.alWire);
        br.position.set(cx - hw * 0.18, zTop + 0.22, cy - 3.5);
        parent.add(br);
      }
    }

    function addBondWire(parent, p0, p1, archH, wireType, dType, wireIdx, opts) {
      opts = opts || {};
      var isAl = wireType === 'al';
      var wMat = isAl ? mat.alWire : mat.goldWire;
      var padMat = mat.alPad;
      // Outer Al metallization + recessed passivation window frame
      addBox(parent, p0.x - 4.1, p0.y - 4.1, p0.z - 0.1, p0.x + 4.1, p0.y + 4.1, p0.z + 0.12, mat.dieBody, false, true);
      addBox(parent, p0.x - 3.2, p0.y - 3.2, p0.z + 0.08, p0.x + 3.2, p0.y + 3.2, p0.z + 0.25, padMat, false, true);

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

      // Ball / wedge bond with IMC halo & capillary chamfer torus collar
      var isSquash = dType === 'ball_oversquash';
      var isOff = dType === 'ball_offpad';
      var bx = p0.x + (isOff ? 2.8 : 0);
      var by = p0.y + (isOff ? 2.2 : 0);
      var bR = isSquash ? 3.2 : 2.15;
      var bH = isSquash ? 0.48 : 0.88;

      if (!isAl) {
        var imc = new THREE.Mesh(new THREE.CylinderGeometry(bR * 1.18, bR * 1.22, 0.08, 24), mat.bleedResin);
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
      } else {
        var wedge = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 0.75, 16), wMat);
        wedge.scale.set(1.8, 1, 0.9);
        wedge.rotation.y = -Math.atan2(dirY, dirX);
        wedge.position.set(bx, p0.z + 0.45, by);
        wedge.castShadow = true;
        parent.add(wedge);
      }

      // Smooth 40x14 3D Bezier wire loop tube with authentic HAZ vertical exit
      var wireRadius = isAl ? 0.92 : 0.70;
      if (dType === 'missing_lifted_wire') {
        var stubCurve = new THREE.CubicBezierCurve3(
          w2t(bx, by, p0.z + 1.1),
          w2t(bx + uX * 4, by + uY * 4, p0.z + 12.5),
          w2t(bx + uX * 14, by + uY * 14, p0.z + 13.0),
          w2t(bx + uX * 22, by + uY * 22, p0.z + 6.5)
        );
        var stubTube = new THREE.Mesh(new THREE.TubeGeometry(stubCurve, 28, wireRadius * 0.94, 12, false), wMat);
        stubTube.castShadow = true;
        parent.add(stubTube);
        return;
      }

      var hMod = dType === 'sagging_loop' ? archH * 0.28 : (dType === 'excessive_loop_height' ? archH * 1.65 : archH);
      var crossOff = dType === 'crossing_wires' ? (wireIdx % 2 === 0 ? 14 : -14) : 0;
      var mx = (bx + p1.x) * 0.5 + crossOff * 0.35;
      var my = (by + p1.y) * 0.5 + crossOff * 0.35;
      var loopCurve = new THREE.CubicBezierCurve3(
        w2t(bx, by, p0.z + 1.25),
        w2t(bx + (isAl ? uX * 8 : 0), by + (isAl ? uY * 8 : 0), Math.max(p0.z, p1.z) + hMod * (isAl ? 0.85 : 1.08)),
        w2t(p1.x + (mx - p1.x) * 0.42, p1.y + (my - p1.y) * 0.42, Math.max(p0.z, p1.z) + hMod * 0.82),
        w2t(p1.x, p1.y, p1.z + 0.55)
      );
      var tube = new THREE.Mesh(new THREE.TubeGeometry(loopCurve, 40, wireRadius, 14, false), wMat);
      tube.castShadow = true;
      tube.receiveShadow = true;
      parent.add(tube);

      // Flattened crescent/fishtail stitch bond at landing post
      var stitch = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 0.52, 18), wMat);
      stitch.scale.set(1.6, 1, 0.88);
      stitch.rotation.y = -Math.atan2(dirY, dirX);
      stitch.position.set(p1.x, p1.z + 0.52, p1.y);
      stitch.castShadow = true;
      parent.add(stitch);

      if (dType === 'wedge_heel_crack') {
        var crack = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.85, 2.6), mat.defectDark);
        crack.rotation.y = -Math.atan2(dirY, dirX);
        crack.position.set(p1.x - uX * 1.4, p1.z + 0.72, p1.y - uY * 1.4);
        parent.add(crack);
      }

      // Real 3D curved cylindrical pigtail wire tail (dramatic whip when long_pigtail!)
      var isLong = dType === 'long_pigtail';
      var perpX = -uY;
      var perpY = uX;
      var sideSign = ((p1.x * 0.17 + p1.y * 0.31) % 1) > 0 ? 1 : -1;
      var tailLen = isLong ? 11.5 : 2.1;
      var tailRise = isLong ? 4.4 : 0.72;
      var tailCurve = new THREE.CubicBezierCurve3(
        w2t(p1.x + uX * 0.9, p1.y + uY * 0.9, p1.z + 0.56),
        w2t(p1.x + uX * (tailLen * 0.38) + perpX * (isLong ? 2.8 * sideSign : 0.1), p1.y + uY * (tailLen * 0.38) + perpY * (isLong ? 2.8 * sideSign : 0.1), p1.z + 0.56 + tailRise * 0.48),
        w2t(p1.x + uX * (tailLen * 0.74) - perpX * (isLong ? 2.1 * sideSign : 0), p1.y + uY * (tailLen * 0.74) - perpY * (isLong ? 2.1 * sideSign : 0), p1.z + 0.56 + tailRise * 0.92),
        w2t(p1.x + uX * tailLen + perpX * (isLong ? 0.9 * sideSign : 0), p1.y + uY * tailLen + perpY * (isLong ? 0.9 * sideSign : 0), p1.z + 0.56 + tailRise)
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

    function addDefectsGlobal(parent, dMap) {
      if (dMap.conductive_fod) {
        var fp = dMap.conductive_fod.worldPos;
        var curve = new THREE.CubicBezierCurve3(
          w2t(fp.x - 3.5, fp.y - 1.5, fp.z + 0.8),
          w2t(fp.x - 1.0, fp.y + 2.4, fp.z + 2.2),
          w2t(fp.x + 2.2, fp.y - 1.8, fp.z + 1.6),
          w2t(fp.x + 3.8, fp.y + 1.1, fp.z + 0.7)
        );
        var shaving = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 1.05, 8, false), mat.goldWire);
        shaving.scale.set(1, 0.48, 1);
        shaving.castShadow = true;
        parent.add(shaving);
      }
      if (dMap.organic_fiber_fod) {
        var bp = dMap.organic_fiber_fod.worldPos;
        var fCurve = new THREE.CubicBezierCurve3(
          w2t(bp.x - 10, bp.y + 2.5, bp.z + 0.5),
          w2t(bp.x - 3, bp.y - 3.2, bp.z + 1.6),
          w2t(bp.x + 4, bp.y + 3.0, bp.z + 1.2),
          w2t(bp.x + 11, bp.y - 1.2, bp.z + 0.45)
        );
        var fib = new THREE.Mesh(new THREE.TubeGeometry(fCurve, 28, 0.42, 8, false), mat.fiberMat);
        fib.castShadow = true;
        parent.add(fib);
      }
    }

    function addMlcc(parent, cx, cy, zBase, len, wid, hCap, isDewetted) {
      var hx = len * 0.5, hy = wid * 0.5;
      var capW = Math.min(6.2, len * 0.22);
      // Center BaTiO3 ceramic dielectric body recessed cleanly inside terminations (zero z-fighting)
      addSlab(parent, cx - hx + capW - 0.6, cy - hy + 0.35, cx + hx - capW + 0.6, cy + hy - 0.35, zBase + 0.15, zBase + hCap - 0.1, 0.8, 0.35, mat.mlccBody, null, true);
      // Gold thick-film landing pads + rounded Ni/Sn end-cap terminations + concave solder fillets
      [-1, 1].forEach(function (side) {
        var xA = side < 0 ? cx - hx - 0.5 : cx + hx - capW;
        var xB = side < 0 ? cx - hx + capW : cx + hx + 0.5;
        addSlab(parent, xA - (side < 0 ? 1.8 : 0.4), cy - hy - 1.2, xB + (side > 0 ? 1.8 : 0.4), cy + hy + 1.2, zBase - 0.05, zBase + 0.28, 0.9, 0.1, mat.platedGold, null, false);
        // End-cap termination slightly taller and wider than ceramic body
        addSlab(parent, xA, cy - hy, xB, cy + hy, zBase + 0.12, zBase + hCap + 0.22, 0.9, 0.45, mat.niTinTerm, null, true);
        // Base solder fillet meniscus
        var fX1 = side < 0 ? xA - 1.4 : xA - 0.2;
        var fX2 = side < 0 ? xB + 0.2 : xB + 1.4;
        addSlab(parent, fX1, cy - hy - 0.7, fX2, cy + hy + 0.7, zBase + 0.12, zBase + Math.min(2.6, hCap * 0.42), 1.0, 0.8, mat.solder, null, true);
      });
      if (isDewetted) {
        var ball = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 14), mat.dewetted);
        ball.position.set(cx - hx - 1.2, zBase + 2.5, cy);
        ball.castShadow = true;
        parent.add(ball);
      }
    }

    function disposeGroup(g) {
      while (g.children.length > 0) {
        var child = g.children[0];
        if (child.geometry && typeof child.geometry.dispose === 'function') child.geometry.dispose();
        g.remove(child);
      }
    }

    function rebuildUnit(unit) {
      disposeGroup(unitGroup);
      if (!unit) return;
      var dMap = Object.create(null);
      (unit.defects || []).forEach(function (d) { dMap[d.id] = d; });
      var comm = unit.commodityId || 'monolithic';
      var bondOpts = {};

      if (comm === 'oscillator') {
        addCavity(unitGroup, 118, 92, 26, Boolean(dMap.seal_ring_contamination));
        // Alumina IC shelf on left half cleanly clearing all right-side posts (-20)
        addSlab(unitGroup, -116, -90, -10, 90, 2.0, 8.0, 1.5, 0.35, mat.pkgBody, null, true);
        // Die aligned to data pads (-58, 0, z=12.2, pads at ±19)
        addDieBlock(unitGroup, -58, 0, 26, 32, 8.0, 12.0, dMap);
        addMlcc(unitGroup, -58, 56, 8.0, 32, 16, 7.0, Boolean(dMap.dewetted_solder_fillet));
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
          addSlab(unitGroup, cp.x - 6, -13, cp.x + 6, 13, 3.0, 4.1, 1.2, 0.25, mat.solder, null, false);
          // Slim vertical spring pedestal
          addSlab(unitGroup, cp.x - 2.1, -9, cp.x + 2.1, 9, 3.9, cp.zTop - 2.2, 0.6, 0.25, mat.clipMetal, null, true);
          // Top clamping jaw tab gripping crystal edge + silver conductive epoxy fillet dot
          var jx = ci === 0 ? cp.x + 4.5 : cp.x - 4.5;
          addSlab(unitGroup, Math.min(cp.x - 2.0, jx), -8.5, Math.max(cp.x + 2.0, jx), 8.5, cp.zTop - 0.1, cp.zTop + 1.0, 0.8, 0.22, mat.clipMetal, null, true);
          var epDot = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.6, 20), mat.epoxy);
          epDot.position.set(ci === 0 ? cp.x + 3.2 : cp.x - 3.2, cp.zTop + 0.1, 0);
          unitGroup.add(epDot);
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
        if (dMap.crystal_blank_chip) {
          var qChip = new THREE.Mesh(new THREE.BoxGeometry(13, 3.4, 11), mat.defectDark);
          qChip.position.set(31, 0, -22);
          qChip.rotation.y = 0.5;
          qGroup.add(qChip);
        }
        unitGroup.add(qGroup);
      } else if (comm === 'discrete') {
        addCavity(unitGroup, 96, 86, 26, Boolean(dMap.seal_ring_contamination));
        // Gold-plated Cu/Mo flange base inside cavity
        addSlab(unitGroup, -94, -84, 94, 84, 2.0, 8.0, 1.5, 0.35, mat.platedGold, null, false);
        // Die sized to encompass all 6 source pads (-36..39, -14) AND gate pad (-44, 34) cleanly
        addDieBlock(unitGroup, 0, 2, 52, 42, 8.0, 14.0, dMap, mat.mosfetDieTop);
        bondOpts = { hermeticPost: true, postBaseZ: 8.0 };
        if (dMap.solder_bridge_splash) {
          var sb = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 7.6, 1.4, 24), mat.solder);
          sb.position.set(22, 8.8, 48);
          unitGroup.add(sb);
        }
      } else if (comm === 'hybrid') {
        addCavity(unitGroup, 132, 108, 28, Boolean(dMap.seal_ring_contamination));
        // Thick-film alumina substrate top at z = 6.2 matching precap-3d-data.js post.z = 6.3
        addSlab(unitGroup, -130, -106, 130, 106, 2.0, 6.2, 2.0, 0.35, mat.hybridSubstrate, null, false);
        var hCfg = unit.hybridConfigId || 'dual_asic_mcm';
        bondOpts = { shortPad: true };
        if (hCfg === 'power_dc_dc') {
          addDieBlock(unitGroup, -66, -24, 28, 26, 6.2, 13.5, dMap);
          addDieBlock(unitGroup, 44, -22, 34, 26, 6.2, 13.5, {}, mat.mosfetDieTop);
          addMlcc(unitGroup, -36, 56, 6.2, 36, 18, 8.0, Boolean(dMap.dewetted_solder_fillet));
          addMlcc(unitGroup, 50, 56, 6.2, 32, 16, 7.5, false);
        } else if (hCfg === 'rf_microwave_ltcc') {
          addDieBlock(unitGroup, -58, 0, 26, 24, 6.2, 12.0, dMap);
          addDieBlock(unitGroup, 54, 0, 26, 24, 6.2, 12.0, {});
          addMlcc(unitGroup, 0, 68, 6.2, 28, 14, 6.5, Boolean(dMap.dewetted_solder_fillet));
        } else if (hCfg === 'quad_sensor_afe') {
          addDieBlock(unitGroup, -72, -30, 20, 18, 6.2, 12.0, dMap);
          addDieBlock(unitGroup, 0, -30, 20, 18, 6.2, 12.0, {});
          addDieBlock(unitGroup, -72, 22, 20, 18, 6.2, 12.0, {});
          addDieBlock(unitGroup, 0, 22, 20, 18, 6.2, 12.0, {});
          addMlcc(unitGroup, 68, 2, 6.2, 32, 16, 7.0, Boolean(dMap.dewetted_solder_fillet));
        } else {
          // dual_asic_mcm (default)
          addDieBlock(unitGroup, -56, -18, 28, 26, 6.2, 13.5, dMap);
          addDieBlock(unitGroup, 52, -18, 29, 26, 6.2, 13.5, {});
          addMlcc(unitGroup, 38, 56, 6.2, 34, 18, 8.0, Boolean(dMap.dewetted_solder_fillet));
          addMlcc(unitGroup, -62, 60, 6.2, 28, 14, 7.0, false);
        }
      } else {
        // Monolithic IC — single continuous bevelled shelf frame (zero corner seams!)
        addCavity(unitGroup, 112, 112, 28, Boolean(dMap.seal_ring_contamination));
        addSlab(unitGroup, -110, -110, 110, 110, 2.0, 10.0, 1.5, 0.35, mat.pkgBody, [-70, -70, 70, 70, 1.5], true);
        addDieBlock(unitGroup, 0, 0, 48, 48, 2.0, 12.0, dMap);
        bondOpts = { traceLen: 22, minX: -108, maxX: 108, minY: -108, maxY: 108 };
      }

      // Wire bonds from shared data source
      if (Data && typeof Data.getCommodityBondPairs === 'function') {
        var pairs = Data.getCommodityBondPairs(comm, unit.hybridConfigId);
        pairs.forEach(function (pair) {
          var dType = null;
          ['ball_oversquash', 'ball_offpad', 'long_pigtail', 'wedge_heel_crack', 'sagging_loop', 'crossing_wires', 'missing_lifted_wire', 'excessive_loop_height'].forEach(function (k) {
            if (dMap[k] && dMap[k].targetIdx === pair.idx) dType = k;
          });
          addBondWire(unitGroup, pair.pad, pair.post, 16, pair.wireType || 'au', dType, pair.idx, bondOpts);
        });
      }

      addDefectsGlobal(unitGroup, dMap);
    }

    function render(unit, cam) {
      if (!cam) return;
      var unitKey = unit ? (unit.commodityId + '|' + (unit.hybridConfigId || '') + '|' + (unit.unitNum || unit.seed || '') + '|' + ((unit.defects || []).map(function (d) { return d.id; }).join(','))) : '';
      if (unitKey !== lastUnitKey) {
        lastUnitKey = unitKey;
        rebuildUnit(unit);
      }

      // Sync microscope camera pose
      var yaw = ((cam.yawDeg || 0) * Math.PI) / 180;
      var tilt = Math.max(8, Math.min(89, cam.tiltDeg || 32));
      var tiltRad = (tilt * Math.PI) / 180;
      var dist = 420 / Math.max(0.32, (cam.mag || 30) / 30);
      var tx = -(cam.panX || 0) * 0.7;
      var tz = -(cam.panY || 0) * 0.7;

      camera.position.set(
        tx + Math.sin(yaw) * Math.cos(tiltRad) * dist,
        Math.sin(tiltRad) * dist + 14,
        tz + Math.cos(yaw) * Math.cos(tiltRad) * dist
      );
      camera.lookAt(tx, 10, tz);

      // Sync microscope lighting mode & angle
      var fillK = envRT ? 0.25 : 1;
      var envK = 1;
      var la = ((cam.lightAngleDeg || 35) * Math.PI) / 180;
      if (cam.lightMode === 'darkfield') {
        scene.background.set('#04070d');
        ambLight.intensity = 0.08 * fillK;
        envK = 0.10;
        hemiLight.intensity = 0.12 * fillK;
        keyLight.intensity = 0.22;
        rimLight.intensity = 3200;
        dfLightA.intensity = 4800;
        dfLightB.intensity = 4200;
        dfLightA.position.set(Math.cos(la) * 165, 28, Math.sin(la) * 165);
        dfLightB.position.set(-Math.cos(la) * 165, 28, -Math.sin(la) * 165);
      } else if (cam.lightMode === 'coaxial') {
        // Steep vertical epi-illumination: mirror-bright flat tops, darker sloped sides
        scene.background.set('#0a101d');
        ambLight.intensity = 0.30 * fillK;
        envK = 0.65;
        hemiLight.intensity = 0.38 * fillK;
        keyLight.intensity = 3.2;
        keyLight.position.set(0, 380, 12);
        rimLight.intensity = 900;
        dfLightA.intensity = 0;
        dfLightB.intensity = 0;
      } else {
        // Oblique ring-light mode (balanced so 92% alumina retains grain & shadows)
        scene.background.set('#090e1a');
        ambLight.intensity = 0.36 * fillK;
        envK = 0.88;
        hemiLight.intensity = 0.48 * fillK;
        keyLight.intensity = 2.1;
        keyLight.position.set(Math.cos(la) * 210, 220, Math.sin(la) * 210);
        rimLight.intensity = 3600;
        dfLightA.intensity = 0;
        dfLightB.intensity = 0;
      }

      if ('environmentIntensity' in scene) scene.environmentIntensity = envK;
      renderer.render(scene, camera);
    }

    function dispose() {
      disposeGroup(unitGroup);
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
      dispose: dispose
    };
  }

  return {
    isSupported: isSupported,
    createPrecapWebGLRenderer: createPrecapWebGLRenderer
  };
}));
