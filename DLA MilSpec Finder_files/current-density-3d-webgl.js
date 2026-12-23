/*
 * Live 3D Current Density, Step Coverage & DPA Cross-Section WebGL Renderer (v2).
 * Full top-to-bottom vertical cutaway: Au Bond Wire -> Ball Bond -> M3 Pad -> Via2 (W)
 * -> Conformal M2 over sloped SiO2 Step -> Via1 (W) -> M1 -> W Contacts -> CMOS Active Si
 * -> Ag-Epoxy Attach -> Gold Package Floor.
 * Reuses offline precap-3d-webgl-vendor.js (THREE_PRECAP). Zero external CDNs.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root, root && root.THREE_PRECAP);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CurrentDensity3dWebGL = api;
  }
}(typeof self !== 'undefined' ? self : this, function (root, THREE) {
  'use strict';

  function isSupported() {
    if (!THREE || !THREE.WebGLRenderer) return false;
    try {
      var c = document.createElement('canvas');
      return Boolean(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
    } catch (_e) {
      return false;
    }
  }

  function jToColor(ratio) {
    if (ratio <= 0.65) return '#38bdf8'; // low cyan
    if (ratio <= 1.0) return '#34d399';  // nominal green
    if (ratio <= 1.55) return '#fbbf24'; // marginal amber
    return '#fb7185';                    // critical red
  }

  function thermalToColor(ratio) {
    if (ratio <= 0.45) return '#3b0764'; // cool indigo
    if (ratio <= 0.85) return '#9333ea'; // warm violet
    if (ratio <= 1.25) return '#f97316'; // hot orange
    if (ratio <= 1.75) return '#fde047'; // very hot yellow
    return '#fef9c3';                    // white-hot
  }

  function heatColor(ratio, heatMode) {
    return heatMode === 'thermal' ? thermalToColor(ratio) : jToColor(ratio);
  }

  function createHeatmapTex(stops) {
    var c = document.createElement('canvas');
    c.width = 256; c.height = 32;
    var g = c.getContext('2d');
    if (!g) return null;
    var grad = g.createLinearGradient(0, 0, 256, 0);
    stops.forEach(function (st) { grad.addColorStop(st[0], st[1]); });
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 32);
    // Subtle grain / current-line micro-streaks for depth
    g.fillStyle = 'rgba(255,255,255,0.09)';
    for (var y = 3; y < 30; y += 6) g.fillRect(0, y, 256, 1.2);
    var t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function makeEnv(renderer) {
    if (!THREE.PMREMGenerator) return null;
    try {
      var es = new THREE.Scene();
      es.background = new THREE.Color('#0f1622');
      var disp = [];
      function panel(w, h, col, inten, pos) {
        var g = new THREE.PlaneGeometry(w, h);
        var m = new THREE.MeshStandardMaterial({ color: '#000000', emissive: col, emissiveIntensity: inten, side: THREE.DoubleSide });
        var p = new THREE.Mesh(g, m);
        p.position.set(pos[0], pos[1], pos[2]);
        p.lookAt(0, 0, 0);
        es.add(p);
        disp.push(g, m);
      }
      // 6-panel softbox cleanroom studio for realistic anisotropic metallic reflections
      panel(34, 34, '#f8fafc', 1.85, [0, 18, 0]);     // overhead diffuser
      panel(14, 14, '#fff3dc', 1.35, [16, 7, 10]);    // warm key softbox
      panel(14, 14, '#dbeafe', 1.05, [-16, 7, 8]);    // cool fill softbox
      panel(20, 8, '#e0f2fe', 1.25, [0, 9, -18]);     // crisp rear rim strip
      panel(10, 10, '#fef3c7', 0.55, [14, -10, 0]);   // subtle warm gold floor bounce
      panel(24, 24, '#0b1220', 0.30, [0, -16, 0]);    // dark ambient floor
      var pmrem = new THREE.PMREMGenerator(renderer);
      var rt = pmrem.fromScene(es, 0.025);
      pmrem.dispose();
      disp.forEach(function (d) { d.dispose(); });
      return rt;
    } catch (_e) {
      return null;
    }
  }

  function seededRand(seed) {
    var s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }

  function makeCanvasTex(c, isSRGB, repeatX, repeatY) {
    var t = new THREE.CanvasTexture(c);
    if (isSRGB && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    if (THREE.RepeatWrapping && (repeatX > 1 || repeatY > 1)) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX || 1, repeatY || 1);
    }
    return t;
  }

  function createCeramicPBR() {
    var c = document.createElement('canvas'); c.width = 256; c.height = 256;
    var b = document.createElement('canvas'); b.width = 256; b.height = 256;
    var g = c.getContext('2d'), bg = b.getContext('2d');
    if (!g || !bg) return {};
    var r = seededRand(101);
    g.fillStyle = '#d8d0c2'; g.fillRect(0, 0, 256, 256);
    bg.fillStyle = '#808080'; bg.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 4200; i += 1) {
      var x = r() * 256, y = r() * 256, sz = 0.8 + r() * 2.2;
      var d = Math.floor((r() - 0.5) * 28);
      g.fillStyle = 'rgb(' + (214 + d) + ',' + (206 + d) + ',' + (192 + d) + ')';
      g.fillRect(x, y, sz, sz);
      var bv = 128 + d * 2;
      bg.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
      bg.fillRect(x, y, sz, sz);
    }
    return { map: makeCanvasTex(c, true, 2, 2), bumpMap: makeCanvasTex(b, false, 2, 2) };
  }

  function createBrushedGoldPBR() {
    var c = document.createElement('canvas'); c.width = 256; c.height = 256;
    var b = document.createElement('canvas'); b.width = 256; b.height = 256;
    var g = c.getContext('2d'), bg = b.getContext('2d');
    if (!g || !bg) return {};
    var r = seededRand(202);
    g.fillStyle = '#dfc072'; g.fillRect(0, 0, 256, 256);
    bg.fillStyle = '#808080'; bg.fillRect(0, 0, 256, 256);
    for (var y = 0; y < 256; y += 1) {
      var d = Math.floor((r() - 0.5) * 22);
      g.fillStyle = 'rgb(' + (223 + d) + ',' + (192 + d) + ',' + (114 + Math.round(d * 0.6)) + ')';
      g.fillRect(0, y, 256, 1);
      var bv = 128 + d * 2;
      bg.fillStyle = 'rgb(' + bv + ',' + bv + ',' + bv + ')';
      bg.fillRect(0, y, 256, 1);
    }
    return { map: makeCanvasTex(c, true, 2, 2), bumpMap: makeCanvasTex(b, false, 2, 2) };
  }

  function createEpoxyPBR() {
    var c = document.createElement('canvas'); c.width = 256; c.height = 256;
    var b = document.createElement('canvas'); b.width = 256; b.height = 256;
    var g = c.getContext('2d'), bg = b.getContext('2d');
    if (!g || !bg) return {};
    var r = seededRand(303);
    g.fillStyle = '#6f7785'; g.fillRect(0, 0, 256, 256);
    bg.fillStyle = '#606060'; bg.fillRect(0, 0, 256, 256);
    for (var i = 0; i < 3600; i += 1) {
      var x = r() * 256, y = r() * 256, sz = 1 + r() * 3;
      var hi = r() > 0.45 ? Math.floor(140 + r() * 75) : Math.floor(65 + r() * 45);
      g.fillStyle = 'rgb(' + hi + ',' + hi + ',' + Math.min(255, hi + 4) + ')';
      g.fillRect(x, y, sz, sz * 0.7);
      bg.fillStyle = 'rgb(' + hi + ',' + hi + ',' + hi + ')';
      bg.fillRect(x, y, sz, sz * 0.7);
    }
    return { map: makeCanvasTex(c, true, 2, 2), bumpMap: makeCanvasTex(b, false, 2, 2) };
  }

  function createAlGrainPBR() {
    var sz = 256;
    var r = seededRand(404);
    var nSeeds = 48;
    var sx = new Float32Array(nSeeds);
    var sy = new Float32Array(nSeeds);
    var sv = new Float32Array(nSeeds);
    for (var i = 0; i < nSeeds; i += 1) {
      sx[i] = r() * sz;
      sy[i] = r() * sz;
      sv[i] = 0.25 + r() * 0.7;
    }
    var hField = new Float32Array(sz * sz);
    for (var y = 0; y < sz; y += 1) {
      for (var x = 0; x < sz; x += 1) {
        var d1 = 1e9, d2 = 1e9, gVal = 0.5;
        for (var k = 0; k < nSeeds; k += 1) {
          var dx = Math.abs(x - sx[k]);
          if (dx > sz * 0.5) dx = sz - dx;
          var dy = Math.abs(y - sy[k]);
          if (dy > sz * 0.5) dy = sz - dy;
          var d = Math.sqrt(dx * dx + dy * dy);
          if (d < d1) { d2 = d1; d1 = d; gVal = sv[k]; }
          else if (d < d2) { d2 = d; }
        }
        var edge = Math.min(1, (d2 - d1) / 3.5);
        // Grain interior variation + sharp dark grain boundary groove
        hField[y * sz + x] = (0.35 + 0.45 * gVal) * (0.28 + 0.72 * edge);
      }
    }
    var bc = document.createElement('canvas'); bc.width = sz; bc.height = sz;
    var nc = document.createElement('canvas'); nc.width = sz; nc.height = sz;
    var rc = document.createElement('canvas'); rc.width = sz; rc.height = sz;
    var bg = bc.getContext('2d'), ng = nc.getContext('2d'), rg = rc.getContext('2d');
    if (!bg || !ng || !rg) return { bumpMap: null, normalMap: null, roughnessMap: null };
    var bImg = bg.createImageData(sz, sz);
    var nImg = ng.createImageData(sz, sz);
    var rImg = rg.createImageData(sz, sz);
    for (var yy = 0; yy < sz; yy += 1) {
      var ym = (yy - 1 + sz) % sz, yp = (yy + 1) % sz;
      for (var xx = 0; xx < sz; xx += 1) {
        var xm = (xx - 1 + sz) % sz, xp = (xx + 1) % sz;
        var idx = yy * sz + xx;
        var p = idx * 4;
        var hv = Math.max(0, Math.min(255, Math.round(hField[idx] * 255)));
        bImg.data[p] = hv; bImg.data[p + 1] = hv; bImg.data[p + 2] = hv; bImg.data[p + 3] = 255;

        // Tangent-space normal from height gradient
        var gx = (hField[yy * sz + xp] - hField[yy * sz + xm]) * 2.8;
        var gy = (hField[yp * sz + xx] - hField[ym * sz + xx]) * 2.8;
        var gz = 1.0;
        var invL = 1 / Math.sqrt(gx * gx + gy * gy + gz * gz);
        nImg.data[p] = Math.round((-gx * invL * 0.5 + 0.5) * 255);
        nImg.data[p + 1] = Math.round((-gy * invL * 0.5 + 0.5) * 255);
        nImg.data[p + 2] = Math.round((gz * invL * 0.5 + 0.5) * 255);
        nImg.data[p + 3] = 255;

        // Roughness: grain boundaries rougher (brighter), crystal facets smoother (darker)
        var rv = Math.max(38, Math.min(220, Math.round((1.0 - hField[idx] * 0.68) * 190)));
        rImg.data[p] = rv; rImg.data[p + 1] = rv; rImg.data[p + 2] = rv; rImg.data[p + 3] = 255;
      }
    }
    bg.putImageData(bImg, 0, 0);
    ng.putImageData(nImg, 0, 0);
    rg.putImageData(rImg, 0, 0);
    return {
      bumpMap: makeCanvasTex(bc, false, 3, 2),
      normalMap: makeCanvasTex(nc, false, 3, 2),
      roughnessMap: makeCanvasTex(rc, false, 3, 2)
    };
  }

  function createMetalGrainBump() {
    return createAlGrainPBR().bumpMap;
  }

  function createSeSemMaterial(baseGray, rimBoost) {
    if (!THREE.ShaderMaterial) return new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.72, metalness: 0.25 });
    return new THREE.ShaderMaterial({
      uniforms: {
        uBase: { value: baseGray != null ? baseGray : 0.28 },
        uRim: { value: rimBoost != null ? rimBoost : 0.85 }
      },
      vertexShader: [
        'varying vec3 vNormal;',
        'varying vec3 vViewPos;',
        'varying vec3 vWorldPos;',
        'void main() {',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorldPos = wp.xyz;',
        '  vec4 mv = viewMatrix * wp;',
        '  vViewPos = -mv.xyz;',
        '  vNormal = normalize(normalMatrix * normal);',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uBase;',
        'uniform float uRim;',
        'varying vec3 vNormal;',
        'varying vec3 vViewPos;',
        'varying vec3 vWorldPos;',
        'float hash(vec2 p) {',
        '  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);',
        '}',
        'void main() {',
        '  vec3 N = normalize(vNormal);',
        '  vec3 V = normalize(vViewPos);',
        '  float ndv = abs(dot(N, V));',
        '  float fres = pow(1.0 - ndv, 2.2);',
        '  float top = smoothstep(-0.3, 0.9, N.y);',
        '  float scan = 0.94 + 0.06 * sin(vWorldPos.z * 9.5);',
        '  float grain = (hash(floor(vWorldPos.xz * 7.5 + vWorldPos.y * 5.0)) - 0.5) * 0.09;',
        '  float lum = clamp((uBase * (0.65 + 0.35 * top) + uRim * fres + grain) * scan, 0.03, 0.98);',
        '  gl_FragColor = vec4(vec3(lum), 1.0);',
        '}'
      ].join('\n')
    });
  }

  function createDieTopTexture() {
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    var g = c.getContext('2d');
    if (!g) return null;
    // Deep iridescent SiN/poly silicon base
    var bgGrad = g.createLinearGradient(0, 0, 1024, 512);
    bgGrad.addColorStop(0, '#132033');
    bgGrad.addColorStop(0.5, '#1d324c');
    bgGrad.addColorStop(1, '#18253a');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, 1024, 512);
    // Guard ring frame
    g.strokeStyle = 'rgba(203,213,225,0.52)';
    g.lineWidth = 8;
    g.strokeRect(14, 14, 996, 484);
    g.strokeStyle = 'rgba(56,189,248,0.28)';
    g.lineWidth = 2;
    g.strokeRect(28, 28, 968, 456);
    // Logic / SRAM macro banks
    var banks = [[48, 48, 280, 180], [360, 48, 300, 180], [692, 48, 284, 180], [48, 276, 440, 184], [520, 276, 456, 184]];
    banks.forEach(function (bk, bi) {
      g.fillStyle = bi % 2 === 0 ? 'rgba(30,58,95,0.55)' : 'rgba(42,67,98,0.45)';
      g.fillRect(bk[0], bk[1], bk[2], bk[3]);
      g.strokeStyle = 'rgba(148,163,184,0.36)';
      g.lineWidth = 2;
      g.strokeRect(bk[0], bk[1], bk[2], bk[3]);
      for (var y = bk[1] + 10; y < bk[1] + bk[3] - 6; y += 12) {
        g.fillStyle = (y % 24 === 0) ? 'rgba(186,230,253,0.22)' : 'rgba(148,163,184,0.18)';
        g.fillRect(bk[0] + 6, y, bk[2] - 12, 4);
      }
      for (var x = bk[0] + 18; x < bk[0] + bk[2] - 8; x += 28) {
        g.fillStyle = 'rgba(226,232,240,0.14)';
        g.fillRect(x, bk[1] + 4, 1.5, bk[3] - 8);
      }
    });
    // Thick VDD/VSS power bus stripes across center channel
    g.fillStyle = 'rgba(226,232,240,0.62)';
    g.fillRect(28, 240, 968, 10);
    g.fillStyle = 'rgba(251,191,36,0.38)';
    g.fillRect(28, 255, 968, 5);
    return makeCanvasTex(c, true, 1, 1);
  }

  function createRenderer(canvas) {
    if (!isSupported() || !canvas) return null;
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    } catch (_e) {
      return null;
    }
    var W = 760, H = 500;
    renderer.setPixelRatio(Math.min(2, (root && root.devicePixelRatio) || 1));
    renderer.setSize(W, H, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    if (THREE.ACESFilmicToneMapping) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
    }
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

    var scene = new THREE.Scene();
    scene.background = new THREE.Color('#060c16');
    if (THREE.FogExp2) scene.fog = new THREE.FogExp2('#060c16', 0.00115);
    var envRT = makeEnv(renderer);
    if (envRT) scene.environment = envRT.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.62;

    var camera = new THREE.PerspectiveCamera(34, W / H, 1, 2200);
    scene.add(new THREE.AmbientLight('#dbeafe', 0.42));
    scene.add(new THREE.HemisphereLight('#f8fafc', '#0b1220', 0.56));
    var key = new THREE.DirectionalLight('#fff8eb', 2.05);
    key.position.set(170, 230, 155);
    key.castShadow = true;
    key.shadow.mapSize.width = 2048;
    key.shadow.mapSize.height = 2048;
    if (key.shadow.camera) {
      key.shadow.camera.left = -210;
      key.shadow.camera.right = 180;
      key.shadow.camera.top = 180;
      key.shadow.camera.bottom = -160;
      key.shadow.camera.near = 40;
      key.shadow.camera.far = 650;
    }
    key.shadow.bias = -0.0005;
    if ('normalBias' in key.shadow) key.shadow.normalBias = 0.04;
    scene.add(key);
    var fill = new THREE.PointLight('#bae6fd', 1100, 620, 1.75);
    fill.position.set(-165, 85, 130);
    scene.add(fill);
    var rim = new THREE.DirectionalLight('#93c5fd', 1.15);
    rim.position.set(-120, 140, -180);
    scene.add(rim);

    // Persistent reusable procedural PBR maps (created once per renderer)
    var dieTopTex = createDieTopTexture();
    var cerPBR = createCeramicPBR();
    var goldPBR = createBrushedGoldPBR();
    var epoxyPBR = createEpoxyPBR();
    var alGrainPBR = createAlGrainPBR();
    var grainBump = alGrainPBR.bumpMap;
    var layerOrder = ['pkg', 'substrate', 'sti', 'poly', 'ild0', 'm1', 'via1', 'm2', 'via2', 'm3', 'passivation', 'bondwire'];
    var baseY = {
      pkg: -38,
      substrate: -26,
      sti: -13,
      poly: -7,
      ild0: -2,
      m1: 6,
      via1: 15,
      m2: 24,
      via2: 34,
      m3: 44,
      passivation: 52,
      bondwire: 54
    };
    var layerGroups = Object.create(null);
    var stackRoot = new THREE.Group();
    scene.add(stackRoot);
    var flowGroup = new THREE.Group();
    scene.add(flowGroup);

    var particles = [];
    var matList = [];
    var texList = [];
    var lastBuildKey = '';
    var bondCurveRef = null;
    var fullDieCurves = { vdd: [], vss: [] };
    var fullDieBeacon = null;
    var fullDiePhase = 0;
    var fdLayerOrder = ['substrate', 'm1', 'via1', 'm2', 'via2', 'm3', 'passivation', 'bondwire'];
    var fdGuidesGroup = new THREE.Group();
    scene.add(fdGuidesGroup);
    var fdGlassMats = [];
    var fdPeelMats = [];

    function trackMat(m) { matList.push(m); return m; }
    function trackTex(t) { if (t) texList.push(t); return t; }
    function clearGroup(g) {
      while (g.children.length > 0) {
        var c = g.children[0];
        clearGroup(c);
        if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
        g.remove(c);
      }
    }
    function addLayerGroup(id) {
      var g = new THREE.Group();
      g.position.y = baseY[id];
      layerGroups[id] = g;
      stackRoot.add(g);
      return g;
    }
    function box(parent, sx, sy, sz, x, y, z, mat, cast, recv) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(x, y, z);
      m.castShadow = Boolean(cast);
      m.receiveShadow = recv !== false;
      parent.add(m);
      return m;
    }

    // Trapezoidal RIE plasma-etch trace (~84° sidewall slope + subtle top bevel)
    function trapezoidBar(parent, sx, sy, sz, x, y, z, mat, cast, recv) {
      var inset = Math.min(sz * 0.14, sy * 0.105); // ~84 deg sidewall
      var s = new THREE.Shape();
      s.moveTo(-sz * 0.5, -sy * 0.5);
      s.lineTo(sz * 0.5, -sy * 0.5);
      s.lineTo(sz * 0.5 - inset, sy * 0.5);
      s.lineTo(-sz * 0.5 + inset, sy * 0.5);
      s.closePath();
      var g = new THREE.ExtrudeGeometry(s, { depth: sx, bevelEnabled: true, bevelThickness: Math.min(0.18, sy * 0.06), bevelSize: Math.min(0.12, sy * 0.04), bevelSegments: 1 });
      g.translate(0, 0, -sx * 0.5);
      g.rotateY(Math.PI * 0.5);
      var m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.castShadow = Boolean(cast);
      m.receiveShadow = recv !== false;
      parent.add(m);
      return m;
    }

    // Thin-film metallization sandwich: Ti/TiW bottom barrier + Al-1%Si body + TiN ARC top cap
    function sandwichedTrace(parent, sx, sy, sz, x, y, z, matMetal, matBarrier, matArc, cast, recv) {
      var barH = Math.max(0.16, sy * 0.095);
      var arcH = Math.max(0.16, sy * 0.095);
      var coreH = Math.max(0.35, sy - barH - arcH);
      trapezoidBar(parent, sx, coreH, sz, x, y, z, matMetal, cast, recv);
      box(parent, sx, barH, sz, x, y - coreH * 0.5 - barH * 0.5, z, matBarrier, false, recv);
      box(parent, sx, arcH, Math.max(0.3, sz - coreH * 0.18), x, y + coreH * 0.5 + arcH * 0.5, z, matArc, false, recv);
    }

    // Realistic symmetric PVD step coverage profile (MIL-STD-883 TM 2018):
    //   - At 100% coverage (>= 98.5%): exact uniform parallel offset (terrace === wall)
    //   - Below 100%: Chaikin-smoothed organic profile — rounded top shoulder rolling smoothly off the
    //     upper terrace, broad sidewall thinning down to perpendicular tStep, and soft concave toe fillet
    //   - Strictly symmetric across x=0 with zero self-intersections across 40°-88° and 5%-100%
    function buildConformalShape(xL, xR, stepHalfW, stepH, slopeW, tNom, tStep) {
      var cov = Math.max(0.05, Math.min(1.0, tStep / Math.max(0.01, tNom)));
      var effStep = tNom * cov;
      var sev = 1.0 - cov;
      var L = Math.max(1e-4, Math.hypot(slopeW, stepH));
      var sinT = stepH / L;
      var cosT = slopeW / L;
      var miterShift = tNom * (1.0 - cosT) / Math.max(1e-4, sinT);

      var axL = -stepHalfW - slopeW;
      var bxL = -stepHalfW;
      var axR = stepHalfW + slopeW;
      var bxR = stepHalfW;
      var lToeX = axL - miterShift;
      var lCrestX = bxL - miterShift;
      var rCrestX = bxR + miterShift;
      var rToeX = axR + miterShift;

      var leftPts = [];
      if (cov >= 0.985) {
        // 100% step coverage: exact uniform parallel miter
        leftPts.push({ x: lToeX, y: tNom });
        leftPts.push({ x: lCrestX, y: stepH + tNom });
      } else {
        var raw = [];
        // 1. Lower terrace rolling smoothly into concave toe depression
        var toeStart = lToeX - tNom * (0.4 + 1.0 * sev);
        raw.push({ x: toeStart, y: tNom });
        var toeDipY = tNom * (1.0 - 0.55 * sev);
        raw.push({ x: axL - effStep * 1.15 - tNom * 0.25 * cov, y: Math.max(effStep * 1.05, toeDipY) });

        // 2. Smooth sloped wall thinning from lower-mid toe (s=0.14) up to rounded crest (s=0.86)
        var wallN = 10;
        for (var i = 1; i <= wallN; i += 1) {
          var s = 0.14 + (i / wallN) * 0.72;
          var wy = s * stepH;
          var wx = axL + s * slopeW;
          var pinch = Math.exp(-Math.pow((s - 0.34) / 0.42, 2));
          var upperThin = Math.pow(s, 1.5) * sev * 0.25;
          var d = Math.max(effStep, tNom * (1.0 - upperThin) - (tNom - effStep) * pinch * 0.98);
          var ox = wx - d * sinT;
          var oy = wy + d * cosT;
          raw.push({ x: ox, y: Math.max(effStep * 0.95, oy) });
        }

        // 3. Rounded upper corner shoulder rolling smoothly onto the flat top terrace
        var crestDrop = sev * tNom * 0.34;
        var shoulderW = Math.min(18, tNom * (0.55 + 1.85 * sev));
        raw.push({ x: bxL - tNom * (0.28 + 0.35 * cov) * sinT, y: stepH + tNom - crestDrop * 0.72 });
        raw.push({ x: bxL + shoulderW * 0.25, y: stepH + tNom - crestDrop * 0.22 });
        raw.push({ x: bxL + shoulderW * 0.78, y: stepH + tNom - crestDrop * 0.04 });
        raw.push({ x: bxL + shoulderW * 1.25, y: stepH + tNom });

        // Chaikin corner-rounding passes for silky-smooth organic PVD film
        var pts = raw;
        var passes = cov > 0.72 ? 2 : 3;
        for (var p = 0; p < passes; p += 1) {
          var nxt = [pts[0]];
          for (var k = 0; k < pts.length - 1; k += 1) {
            var a = pts[k], b = pts[k + 1];
            nxt.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
            nxt.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
          }
          nxt.push(pts[pts.length - 1]);
          pts = nxt;
        }

        // Clamp strictly outside oxide slope so low coverage never clips into SiO2
        for (var m = 0; m < pts.length; m += 1) {
          var pt = pts[m];
          if (pt.y > 0.1 && pt.y < stepH) {
            var wxCheck = axL + (pt.y / stepH) * slopeW;
            if (pt.x > wxCheck - effStep * 0.85) pt = { x: wxCheck - effStep * 0.85, y: pt.y };
          }
          leftPts.push(pt);
        }
      }

      var sh = new THREE.Shape();
      sh.moveTo(xL, tNom);
      for (var li = 0; li < leftPts.length; li += 1) {
        sh.lineTo(leftPts[li].x, leftPts[li].y);
      }
      // Mirror left contour symmetrically for right side (crest -> toe)
      for (var ri = leftPts.length - 1; ri >= 0; ri -= 1) {
        sh.lineTo(-leftPts[ri].x, leftPts[ri].y);
      }
      sh.lineTo(xR, tNom);
      // Exact underlying SiO2 oxide step contour
      sh.lineTo(xR, 0);
      sh.lineTo(axR, 0);
      sh.lineTo(bxR, stepH);
      sh.lineTo(bxL, stepH);
      sh.lineTo(axL, 0);
      sh.lineTo(xL, 0);
      sh.closePath();
      return sh;
    }

    function buildFullDie(state, metrics) {
      var DataRef = root && root.CurrentDensity3dData;
      var fd = (DataRef && typeof DataRef.computeFullDieModel === 'function')
        ? DataRef.computeFullDieModel(state, metrics)
        : null;
      var heatMode = state.heatMode === 'thermal' ? 'thermal' : 'j';
      var thinSites = (fd && Array.isArray(fd.thinSites))
        ? fd.thinSites
        : (Array.isArray(state.fullDieThinSites) ? state.fullDieThinSites : ((state.fullDieThinSite && state.fullDieThinSite !== 'none') ? [state.fullDieThinSite] : []));
      function isDegradedSite(id) { return thinSites.indexOf(id) >= 0; }
      var site = (fd && fd.thinSite) || state.fullDieThinSite || 'none';
      var hl = state.highlightStageId || '';
      var stageMap = {};
      if (fd && fd.stages) {
        fd.stages.forEach(function (st) { stageMap[st.id] = st; });
      }
      var shareM3 = (metrics && metrics.shareM3) || 40;
      var shareM2 = (metrics && metrics.shareM2) || 30;
      var shareM1 = (metrics && metrics.shareM1) || 30;
      var viaCount = Math.max(2, Math.min(6, Math.round(state.viaCount || 4)));
      var voidFrac = Math.max(0, Math.min(0.85, ((metrics && metrics.effectiveVoidPct) || state.voidPct || 0) / 100));
      var covFrac = Math.max(0.10, Math.min(1.0, (state.stepCovPct != null ? state.stepCovPct : 36) / 100));
      var angleDeg = Math.max(42, Math.min(88, Number(state.stepAngleDeg) || 78));
      var dieOp = (state.dielectricOpacity != null ? state.dielectricOpacity : 0.28);
      var peel = Math.max(0.05, Math.min(1.0, (state.semPeelPct != null ? state.semPeelPct : 100) / 100));
      var thinS = (fd && fd.thinFactor) ? Math.max(0.28, fd.thinFactor) : 1.0;

      fdGlassMats = [];
      fdPeelMats = [];
      clearGroup(fdGuidesGroup);

      function stRatio(id) {
        var st = stageMap[id];
        if (!st) return 0.5;
        if (heatMode === 'thermal') {
          var peakRef = (fd && fd.maxDT) ? Math.max(24, fd.maxDT * 1.15) : 90;
          return Math.max(0.08, (st.dT + (st.crosstalkDT || 0) * 0.45) / peakRef * 1.4);
        }
        return Math.max(0.08, st.jMA / Math.max(0.1, st.limitMA));
      }
      var isSeShader = (state.faMode === 'se' && state.viewMode === 'fulldie' && state.seOverride === true);
      function stMat(id, baseMetalness, isPeelable) {
        if (isSeShader) return trackMat(createSeSemMaterial(0.46, 0.88));
        var r = stRatio(id);
        var st = stageMap[id];
        var col = heatColor(r, heatMode);
        var isHl = hl && hl === id;
        var isDim = hl && hl !== id;
        var isDeg = isDegradedSite(id);
        var hasXt = st && (st.crosstalkDT || 0) > 1.5;
        var hot = isDeg || r > 1.05 || (heatMode === 'thermal' && hasXt);
        var cStart = heatColor(Math.max(0.12, r * 0.52), heatMode);
        var cPeak = heatColor(Math.min(2.2, r * (hot ? 1.28 : 1.05)), heatMode);
        var cEnd = heatColor(Math.max(0.16, r * 0.68), heatMode);
        var gradTex = trackTex(createHeatmapTex([
          [0.0, cStart], [0.35, col], [0.55, cPeak], [0.78, col], [1.0, cEnd]
        ]));
        var matOpts = {
          color: heatMode === 'thermal' ? '#ffffff' : col,
          map: (heatMode === 'thermal' || hot) ? gradTex : null,
          normalMap: alGrainPBR.normalMap || null,
          roughnessMap: alGrainPBR.roughnessMap || null,
          bumpMap: grainBump || null,
          bumpScale: 0.14,
          emissive: isHl ? '#fde047' : col,
          emissiveIntensity: isHl ? 1.2 : (isDim ? 0.04 : (isDeg ? 0.84 : (hot ? 0.52 : (heatMode === 'thermal' ? 0.34 : 0.14)))),
          roughness: hot ? 0.28 : 0.34,
          metalness: heatMode === 'thermal' ? 0.32 : (baseMetalness != null ? baseMetalness : 0.86),
          transparent: isDim || (isPeelable && peel < 0.99),
          opacity: isDim ? 0.20 : (isPeelable ? peel : 1.0)
        };
        var mat = trackMat(new THREE.MeshStandardMaterial(matOpts));
        if (isPeelable) fdPeelMats.push({ mat: mat, baseOp: isDim ? 0.20 : 1.0 });
        return mat;
      }

      // Distinct PBR materials for every IC layer
      var mCer = trackMat(new THREE.MeshStandardMaterial({ color: '#e5ddd0', map: cerPBR.map || null, bumpMap: cerPBR.bumpMap || null, bumpScale: 0.48, roughness: 0.86, metalness: 0.0 }));
      var mGold = trackMat(new THREE.MeshStandardMaterial({ color: '#f0cf72', map: goldPBR.map || null, bumpMap: goldPBR.bumpMap || null, bumpScale: 0.12, roughness: 0.18, metalness: 0.95 }));
      var mImc = trackMat(new THREE.MeshStandardMaterial({ color: '#a87d32', roughness: 0.34, metalness: 0.84 }));
      var mEpoxy = trackMat(new THREE.MeshStandardMaterial({ color: '#b8c0ca', map: epoxyPBR.map || null, bumpMap: epoxyPBR.bumpMap || null, bumpScale: 0.52, roughness: 0.44, metalness: 0.54 }));
      var mSi = trackMat(new THREE.MeshStandardMaterial({ color: '#141c29', normalMap: alGrainPBR.normalMap || null, roughness: 0.28, metalness: 0.62 }));
      var mWellN = trackMat(new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.46, metalness: 0.22 }));
      var mWellP = trackMat(new THREE.MeshStandardMaterial({ color: '#6d28d9', roughness: 0.46, metalness: 0.22 }));
      var mSti = trackMat(new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.42, metalness: 0.06 }));
      var mPoly = trackMat(new THREE.MeshStandardMaterial({ color: '#5b6b80', bumpMap: grainBump || null, bumpScale: 0.12, roughness: 0.36, metalness: 0.56 }));
      var mSpacer = trackMat(new THREE.MeshStandardMaterial({ color: '#7a8ea3', roughness: 0.34, metalness: 0.08 }));
      var mWPlug = trackMat(new THREE.MeshStandardMaterial({ color: '#9ca8b8', bumpMap: grainBump || null, bumpScale: 0.10, roughness: 0.38, metalness: 0.84 }));
      var mBarrier = trackMat(new THREE.MeshStandardMaterial({ color: '#3b4252', roughness: 0.28, metalness: 0.90 }));
      var mArc = trackMat(new THREE.MeshStandardMaterial({ color: '#4c4637', roughness: 0.24, metalness: 0.88 }));
      var mVoid = trackMat(new THREE.MeshStandardMaterial({ color: '#03050a', roughness: 0.99, metalness: 0.02 }));
      var mOxideStep = trackMat(new THREE.MeshPhysicalMaterial({ color: '#52708f', roughness: 0.26, metalness: 0.04, clearcoat: 0.48, transparent: true, opacity: Math.max(0.32, dieOp + 0.38) }));
      fdGlassMats.push({ mat: mOxideStep, scale: 1.0, minOp: 0.22 });

      function makeGlassMat(colHex, scale) {
        var gm = trackMat(new THREE.MeshPhysicalMaterial({
          color: colHex, roughness: 0.14, metalness: 0.0, clearcoat: 0.78,
          transparent: true, opacity: dieOp * scale, depthWrite: false
        }));
        fdGlassMats.push({ mat: gm, scale: scale, minOp: 0.0 });
        return gm;
      }
      var mIld0 = makeGlassMat('#60a5fa', 0.46);
      var mIld1 = makeGlassMat('#38bdf8', 0.42);
      var mIld2 = makeGlassMat('#5eead4', 0.38);
      var mPass = makeGlassMat('#7dd3fc', 0.68);
      // Solid cross-section cap materials for FIB/DPA Cut plane (never hollow)
      var mCapSi = trackMat(new THREE.MeshStandardMaterial({ color: '#1a2436', roughness: 0.32, metalness: 0.55 }));
      var mCapIld = trackMat(new THREE.MeshStandardMaterial({ color: '#3c546e', roughness: 0.38, metalness: 0.08, transparent: true, opacity: 0.78 }));
      var mCapMetal = trackMat(new THREE.MeshStandardMaterial({ color: '#b8c4d4', normalMap: alGrainPBR.normalMap || null, roughness: 0.28, metalness: 0.88 }));

      var mPadNeck = stMat('pad_neck', 0.88, true);
      var mTrunk = stMat('trunk_step', 0.86, false);
      var mLogicBus = stMat('logic_m2', 0.86, false);
      var mSramVia = stMat('sram_via', 0.84, false);
      var mAnalogBus = stMat('analog_bus', 0.84, false);
      var mOutM1 = stMat('output_m1', 0.86, false);
      var mVddWire = stMat('vdd_wire', 0.95, false);
      var mVssWire = stMat('vss_wire', 0.95, false);
      var mM3Bus = stMat('pad_neck', 0.88, true);
      var mM1Bus = stMat('output_m1', 0.84, false);

      // Helper to keep Cut slice consistent across full die depth
      var cutFrac = Math.max(0.28, Math.min(1.0, (state.cutPct != null ? state.cutPct : 100) / 100));
      var dieW = 148, dieD = 104 * cutFrac;
      var zBack = -52, zFront = zBack + dieD, zMid = (zBack + zFront) * 0.5;
      var padZs = [-22, 0, 22];

      // 0. Ceramic Cavity Package (stationary base)
      var gPkg = new THREE.Group();
      gPkg.position.y = 0;
      layerGroups.pkg = gPkg;
      stackRoot.add(gPkg);
      box(gPkg, 252, 6, 178, 0, -3, 0, mCer, false, true);
      box(gPkg, 194, 1.4, 134, 0, 0.7, 0, mGold, false, true);
      box(gPkg, 29, 20, 178, -111.5, 10, 0, mCer, true, true);
      box(gPkg, 29, 20, 178, 111.5, 10, 0, mCer, true, true);
      box(gPkg, 194, 20, 22, 0, 10, -78, mCer, true, true);
      box(gPkg, 194, 20, 22, 0, 10, 78, mCer, true, true);
      [-52, -32, -12, 12, 32, 52].forEach(function (fx) {
        box(gPkg, 7.5, 1.2, 14, fx, 20.6, -73, mGold, false, true);
        box(gPkg, 7.5, 1.2, 14, fx, 20.6, 73, mGold, false, true);
      });
      padZs.forEach(function (pz) {
        box(gPkg, 16, 1.4, 9.5, -104, 20.7, pz, mGold, false, true);
        box(gPkg, 16, 1.4, 9.5, 104, 20.7, pz, mGold, false, true);
      });
      [-52, -22, 0, 22, 52].forEach(function (lz) {
        box(gPkg, 9, 2.6, 6, -129, 8, lz, mGold, false, false);
        box(gPkg, 9, 2.6, 6, 129, 8, lz, mGold, false, false);
      });

      // 1. Si Bulk Substrate + N/P Wells + STI Channels + Fine-Pitched Poly Gates w/ Si3N4 Spacers + InstancedMesh W Contacts
      var gSub = new THREE.Group();
      layerGroups.substrate = gSub;
      stackRoot.add(gSub);
      box(gSub, dieW + 8, 2.6, dieD + 8, 0, 2.5, zMid, mEpoxy, true, true);
      box(gSub, dieW, 8.6, dieD, 0, 8.1, zMid, mSi, true, true);
      // N-Well / P-Well diffusions & STI oxide channels flush on Si top (y = 12.4)
      [-48, -18, 12, 42].forEach(function (wx, wi) {
        box(gSub, 24, 1.6, Math.max(8, dieD * 0.78), wx, 11.9, zMid, wi % 2 === 0 ? mWellN : mWellP, false, true);
        box(gSub, 4.4, 1.4, Math.max(8, dieD * 0.84), wx + 14.5, 12.1, zMid, mSti, false, true);
      });
      // Fine-pitched Polysilicon gate lines with thin Si3N4 sidewall spacers
      var gateXs = [];
      for (var gx0 = -56; gx0 <= 56; gx0 += 14) gateXs.push(gx0);
      gateXs.forEach(function (gx) {
        box(gSub, 1.6, 1.5, Math.max(6, dieD * 0.68), gx, 13.15, zMid, mPoly, true, true);
        box(gSub, 0.45, 1.35, Math.max(6, dieD * 0.68), gx - 1.0, 13.08, zMid, mSpacer, false, true);
        box(gSub, 0.45, 1.35, Math.max(6, dieD * 0.68), gx + 1.0, 13.08, zMid, mSpacer, false, true);
      });
      // Dense W Contact Plug (Via 0) grid using shared geometry (THREE_PRECAP compatible)
      var cPts = [];
      gateXs.forEach(function (gx) {
        for (var cz = -34; cz <= 34; cz += 14) {
          if (cz > zFront - 3.5) continue;
          cPts.push([gx + 4.2, 14.3, cz]);
          cPts.push([gx - 4.2, 14.3, cz]);
        }
      });
      if (cPts.length > 0) {
        var cGeo = new THREE.CylinderGeometry(0.68, 0.56, 3.6, 8);
        cPts.forEach(function (p) {
          var cm = new THREE.Mesh(cGeo, mWPlug);
          cm.position.set(p[0], p[1], p[2]);
          gSub.add(cm);
        });
      }

      // 2. Metal 1 (Thin Local Interconnects ~0.5x = 1.6) + Ti/TiW & TiN ARC Sandwich + ILD0
      var gM1 = new THREE.Group();
      layerGroups.m1 = gM1;
      stackRoot.add(gM1);
      box(gM1, dieW - 1.6, 3.8, dieD - 1.6, 0, 14.3, zMid, mIld0, false, false);
      var tM1 = 1.65;
      if (-24 <= zFront - 3) sandwichedTrace(gM1, 108, tM1, 6.2, -4, 16.9, -24, mM1Bus, mBarrier, mArc, true, true);
      if (12 <= zFront - 3) sandwichedTrace(gM1, 108, tM1, 6.2, -4, 16.9, 12, mM1Bus, mBarrier, mArc, true, true);
      if (36 <= zFront - 3) sandwichedTrace(gM1, 108, tM1, 5.2, -4, 16.9, 36, mM1Bus, mBarrier, mArc, true, true);
      var outW = isDegradedSite('output_m1') ? Math.max(3.0, 7.2 * thinS) : 7.2;
      var outH = isDegradedSite('output_m1') ? Math.max(0.8, 1.9 * thinS) : 1.9;
      sandwichedTrace(gM1, outW, outH, Math.min(dieD - 14, 78), 44, 17.0, Math.min(0, zFront - 40), mOutM1, mBarrier, mArc, true, true);
      padZs.forEach(function (pz) {
        if (pz > zFront - 3.5) return;
        sandwichedTrace(gM1, 19, 1.6, 4.2, 54, 16.9, pz, mVssWire, mBarrier, mArc, true, true);
      });

      // 3. Via 1 Dense InstancedMesh Array (Tapered W Plugs + Ti/TiN Barrier Collars) + ILD1 + Buried Oxide Step
      var gVia1 = new THREE.Group();
      layerGroups.via1 = gVia1;
      stackRoot.add(gVia1);
      box(gVia1, dieW - 1.6, 6.0, dieD - 1.6, 0, 20.8, zMid, mIld1, false, false);
      // Steep non-planarized SiO2 oxide step plateau underneath M2 transition
      var stepH = 4.2;
      var slopeW = Math.max(0.8, stepH / Math.tan((angleDeg * Math.PI) / 180));
      var oxShape = new THREE.Shape();
      oxShape.moveTo(-17 - slopeW, 0);
      oxShape.lineTo(-17, stepH);
      oxShape.lineTo(17, stepH);
      oxShape.lineTo(17 + slopeW, 0);
      oxShape.closePath();
      var oxDepth = Math.min(dieD - 16, 74);
      var oxGeo = new THREE.ExtrudeGeometry(oxShape, { depth: oxDepth, bevelEnabled: false });
      var oxMesh = new THREE.Mesh(oxGeo, mOxideStep);
      oxMesh.position.set(-12, 17.8, Math.min(0, zFront - 38) - oxDepth * 0.5);
      gVia1.add(oxMesh);

      var via1Pts = [];
      for (var v1x = -46; v1x <= 46; v1x += 11.5) {
        [-25.5, -22.5, 10.5, 13.5].forEach(function (v1z) {
          if (v1z > zFront - 3) return;
          via1Pts.push([v1x, 20.8, v1z]);
        });
      }
      if (via1Pts.length > 0) {
        var v1PlugGeo = new THREE.CylinderGeometry(0.95, 0.78, 5.9, 10);
        var v1ColGeo = new THREE.CylinderGeometry(1.18, 1.12, 0.85, 10);
        via1Pts.forEach(function (p) {
          var pm = new THREE.Mesh(v1PlugGeo, mWPlug);
          pm.position.set(p[0], p[1], p[2]);
          pm.castShadow = true;
          gVia1.add(pm);
          var tm = new THREE.Mesh(v1ColGeo, mBarrier);
          tm.position.set(p[0], p[1] + 2.6, p[2]);
          gVia1.add(tm);
          var bm = new THREE.Mesh(v1ColGeo, mBarrier);
          bm.position.set(p[0], p[1] - 2.6, p[2]);
          gVia1.add(bm);
        });
      }

      // 4. Metal 2 Intermediate Routing (~0.85x = 2.6) — True Conformal PVD Step Coverage!
      var gM2 = new THREE.Group();
      layerGroups.m2 = gM2;
      stackRoot.add(gM2);
      var tNomM2 = 2.65;
      var tStepM2 = Math.max(0.50, tNomM2 * covFrac);
      var m2Shape = buildConformalShape(-46, 52, 17, stepH, slopeW, tNomM2, tStepM2);
      [-24, 12].forEach(function (mz, mi) {
        if (mz > zFront - 3.5) return;
        var bDepth = mi === 0 ? 10 : 9.2;
        var m2Geo = new THREE.ExtrudeGeometry(m2Shape, { depth: bDepth, bevelEnabled: false });
        var matUse = mi === 0 ? mLogicBus : mSramVia;
        var m2Mesh = new THREE.Mesh(m2Geo, matUse);
        m2Mesh.position.set(-12, 22.8, mz - bDepth * 0.5);
        m2Mesh.castShadow = true;
        m2Mesh.receiveShadow = true;
        gM2.add(m2Mesh);
      });
      if (36 <= zFront - 3.5) sandwichedTrace(gM2, 98, 2.3, 6.0, 0, 25.4, 36, mAnalogBus, mBarrier, mArc, true, true);
      var trH = isDegradedSite('trunk_step') ? Math.max(0.85, 2.75 * thinS) : 2.75;
      sandwichedTrace(gM2, 11, trH, Math.min(dieD - 16, 72), -28, 25.6 + (trH - 2.75) * 0.4, Math.min(0, zFront - 38), mTrunk, mBarrier, mArc, true, true);

      // 5. Via 2 Dense InstancedMesh Array (Extra dense 6×4 SRAM Macro Via 2 Array + Barrier Collars!) + ILD2
      var gVia2 = new THREE.Group();
      layerGroups.via2 = gVia2;
      stackRoot.add(gVia2);
      box(gVia2, dieW - 1.6, 6.2, dieD - 1.6, 0, 30.2, zMid, mIld2, false, false);
      var via2Pts = [];
      for (var v2x = -46; v2x <= 46; v2x += 9.5) {
        if (-24 <= zFront - 3) { via2Pts.push([v2x, 30.2, -26.2]); via2Pts.push([v2x, 30.2, -21.8]); }
      }
      // Dense 6×4 SRAM Macro Via 2 W-plug array
      for (var sx = -14; sx <= 21; sx += 7.0) {
        [6.5, 9.8, 13.1, 16.4].forEach(function (sz) {
          if (sz > zFront - 3) return;
          via2Pts.push([sx, 30.2, sz]);
        });
      }
      var damagedViaIdx = (voidFrac >= 0.28 || isDegradedSite('sram_via')) ? Math.floor(via2Pts.length * 0.72) : -1;
      if (via2Pts.length > 0) {
        var v2PlugGeo = new THREE.CylinderGeometry(1.05, 0.85, 6.1, 10);
        var v2ColGeo = new THREE.CylinderGeometry(1.28, 1.22, 0.9, 10);
        via2Pts.forEach(function (p, i) {
          var isVoidPlug = (i === damagedViaIdx);
          if (!isVoidPlug) {
            var pm = new THREE.Mesh(v2PlugGeo, mWPlug);
            pm.position.set(p[0], p[1], p[2]);
            pm.castShadow = true;
            gVia2.add(pm);
          } else {
            var vp = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 4), mVoid);
            vp.position.set(p[0], p[1], p[2]);
            gVia2.add(vp);
          }
          var tm = new THREE.Mesh(v2ColGeo, mBarrier);
          tm.position.set(p[0], p[1] + 2.7, p[2]);
          gVia2.add(tm);
          var bm = new THREE.Mesh(v2ColGeo, mBarrier);
          bm.position.set(p[0], p[1] - 2.7, p[2]);
          gVia2.add(bm);
        });
      }

      // 6. Metal 3 Global Power Distribution (~1.4x = 4.2 thick & wide) + Sandwich + Bond Pads
      var gM3 = new THREE.Group();
      layerGroups.m3 = gM3;
      stackRoot.add(gM3);
      var tM3 = 4.1;
      sandwichedTrace(gM3, 13.5, tM3, Math.min(dieD - 14, 66), -60, 35.3, Math.min(0, zFront - 35), mVddWire, mBarrier, mArc, true, true);
      sandwichedTrace(gM3, 13.5, tM3, Math.min(dieD - 14, 66), 60, 35.3, Math.min(0, zFront - 35), mVssWire, mBarrier, mArc, true, true);
      var pnH = isDegradedSite('pad_neck') ? Math.max(1.2, tM3 * thinS) : tM3;
      var pnW = isDegradedSite('pad_neck') ? Math.max(4.0, 10.6 * thinS) : 10.6;
      sandwichedTrace(gM3, 28, pnH, pnW, -44, 35.3, 0, mPadNeck, mBarrier, mArc, true, true);
      [-24, 12].forEach(function (rz) {
        if (rz > zFront - 3.5) return;
        sandwichedTrace(gM3, 98, tM3 * 0.92, 9.6, -2, 35.3, rz, mM3Bus, mBarrier, mArc, true, true);
      });
      // Exposed Al-1%Si bond pads with chamfered frame rim
      padZs.forEach(function (pz) {
        if (pz > zFront - 4) return;
        box(gM3, 11.4, 1.3, 11.4, -62, 37.5, pz, mGold, false, true);
        box(gM3, 11.4, 1.3, 11.4, 62, 37.5, pz, mGold, false, true);
      });

      // 7. Conformal Passivation Blanket (Si3N4 / PSG) with Stepped Chamfered Bond-Pad Window Openings & Rounded Mounds
      var gPass = new THREE.Group();
      layerGroups.passivation = gPass;
      stackRoot.add(gPass);
      box(gPass, dieW - 40, 1.6, dieD - 4, 0, 38.4, zMid, mPass, false, false);
      // Conformal passivation mounds over M3 runners
      [-24, 12].forEach(function (rz) {
        if (rz > zFront - 4) return;
        var mound = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 6.4, 1.15, 14), mPass);
        mound.rotation.z = Math.PI * 0.5;
        mound.scale.set(0.28, 98 / 10.4, 1.0);
        mound.position.set(-2, 39.2, rz);
        gPass.add(mound);
      });
      // Stepped chamfered passivation window collars exposing M3 pads
      padZs.forEach(function (pz) {
        if (pz > zFront - 4) return;
        [-62, 62].forEach(function (px) {
          box(gPass, 14.2, 1.3, 1.6, px, 38.3, pz - 6.3, mSpacer, false, true);
          box(gPass, 14.2, 1.3, 1.6, px, 38.3, pz + 6.3, mSpacer, false, true);
          box(gPass, 1.6, 1.3, 11.0, px - 6.3, 38.3, pz, mSpacer, false, true);
          box(gPass, 1.6, 1.3, 11.0, px + 6.3, 38.3, pz, mSpacer, false, true);
        });
      });

      // 8. Authentic Thermosonic Au Ball Bonds (flattened ball + capillary imprint + HAZ neck) & CatmullRomCurve3 High Loops
      var gBw = new THREE.Group();
      layerGroups.bondwire = gBw;
      stackRoot.add(gBw);
      fullDieCurves = { vdd: [], vss: [] };
      function addAuBallBond(px, py, pz) {
        // Intermetallic Au-Al collar ring
        var imc = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.55, 16), mImc);
        imc.position.set(px, py - 0.5, pz);
        gBw.add(imc);
        // Compressed flattened thermosonic gold ball
        var ball = new THREE.Mesh(new THREE.SphereGeometry(3.25, 18, 12), mGold);
        ball.scale.set(1.0, 0.62, 1.0);
        ball.position.set(px, py + 0.35, pz);
        ball.castShadow = true;
        gBw.add(ball);
        // Subtle capillary-tip ring imprint on top shoulder
        var imp = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.28, 8, 18), mImc);
        imp.rotation.x = Math.PI * 0.5;
        imp.position.set(px, py + 1.85, pz);
        gBw.add(imp);
        // Tapered Heat-Affected Zone (HAZ) neck transitioning into wire
        var haz = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.75, 2.6, 12), mGold);
        haz.position.set(px, py + 2.75, pz);
        gBw.add(haz);
      }
      padZs.forEach(function (pz) {
        if (pz > zFront - 4) return;
        var vddCurve = new THREE.CubicBezierCurve3(
          new THREE.Vector3(-104, 21.5, pz),
          new THREE.Vector3(-95, 62, pz),
          new THREE.Vector3(-70, 58, pz),
          new THREE.Vector3(-62, 41.2, pz)
        );
        var wIn = new THREE.Mesh(new THREE.TubeGeometry(vddCurve, 32, 1.18, 12, false), mVddWire);
        wIn.castShadow = true;
        gBw.add(wIn);
        addAuBallBond(-62, 38.0, pz);
        var stIn = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.3, 0.85, 12), mGold);
        stIn.position.set(-104, 21.5, pz);
        gBw.add(stIn);
        fullDieCurves.vdd.push(vddCurve);

        var vssCurve = new THREE.CubicBezierCurve3(
          new THREE.Vector3(62, 41.2, pz),
          new THREE.Vector3(70, 58, pz),
          new THREE.Vector3(95, 62, pz),
          new THREE.Vector3(104, 21.5, pz)
        );
        var wOut = new THREE.Mesh(new THREE.TubeGeometry(vssCurve, 32, 1.18, 12, false), mVssWire);
        wOut.castShadow = true;
        gBw.add(wOut);
        addAuBallBond(62, 38.0, pz);
        var stOut = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.3, 0.85, 12), mGold);
        stOut.position.set(104, 21.5, pz);
        gBw.add(stOut);
        fullDieCurves.vss.push(vssCurve);
      });

      // Vertical alignment guides shown when exploded
      for (var gx2 = -46; gx2 <= 46; gx2 += 23) {
        [-24, 12].forEach(function (vz) {
          if (vz > zFront - 4) return;
          var gGeo = new THREE.CylinderGeometry(0.16, 0.16, 92, 4);
          var gm = new THREE.Mesh(gGeo, trackMat(new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 0.9, transparent: true, opacity: 0.32 })));
          gm.position.set(gx2, 34, vz);
          fdGuidesGroup.add(gm);
        });
      }

      // Highlight pulsing beacon ring on primary degraded site
      var sitePos = {
        pad_neck: [-44, 38.6, 0],
        trunk_step: [-28, 29.0, 0],
        logic_m2: [4, 28.5, -24],
        sram_via: [4, 30.5, 12],
        output_m1: [44, 19.2, 0]
      };
      fullDieBeacon = null;
      if (sitePos[site]) {
        var bCol = heatMode === 'thermal' ? '#fde047' : '#fb7185';
        var bMat = trackMat(new THREE.MeshStandardMaterial({ color: bCol, emissive: bCol, emissiveIntensity: 1.4, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.78, side: THREE.DoubleSide }));
        var ring = new THREE.Mesh(new THREE.TorusGeometry(11.5, 0.75, 10, 28), bMat);
        ring.rotation.x = Math.PI * 0.5;
        ring.position.set(sitePos[site][0], sitePos[site][1], sitePos[site][2]);
        gM3.add(ring);
        fullDieBeacon = ring;
      }

      // Active EM Voiding: jagged faceted cathode slit/wedge voids + downstream hillock extrusion bumps
      thinSites.forEach(function (ds) {
        if (stageMap[ds] && (stageMap[ds].status === 'REJECT' || voidFrac >= 0.2)) {
          var vx = ds === 'trunk_step' ? -33.2 : (ds === 'sram_via' ? 2.5 : (ds === 'pad_neck' ? -46 : (ds === 'output_m1' ? 44 : 0)));
          var vy = ds === 'pad_neck' ? 35.8 : (ds === 'output_m1' ? 17.5 : 26.2);
          var vz = ds === 'sram_via' ? 12.0 : (ds === 'logic_m2' ? -24.0 : 0.0);
          var vShape = new THREE.Shape();
          vShape.moveTo(0, 0); vShape.lineTo(1.6, 2.2); vShape.lineTo(0.8, 3.4); vShape.lineTo(-1.1, 2.5); vShape.lineTo(-0.4, 0.9);
          vShape.closePath();
          var vGeo = new THREE.ExtrudeGeometry(vShape, { depth: 3.6, bevelEnabled: false });
          var vMesh = new THREE.Mesh(vGeo, mVoid);
          vMesh.position.set(vx, vy - 1.5, vz - 1.8);
          gM2.add(vMesh);
          // Downstream compressive hillock bump
          var hillock = new THREE.Mesh(new THREE.SphereGeometry(2.1, 10, 8), ds === 'pad_neck' ? mPadNeck : mTrunk);
          hillock.scale.set(1.2, 0.55, 1.1);
          hillock.position.set(vx + 6.5, vy + 1.5, vz);
          gM2.add(hillock);
        }
      });

      // Solid FIB/DPA Cleave Cross-Section Cap + ΔT thermal outline strip synced to Cut slider
      if (state.cutPct != null && state.cutPct < 99) {
        var dTVal = (fd && fd.maxDT) || 10;
        var thermCol = heatColor(Math.max(0.18, dTVal / 85), 'thermal');
        // Solid capped cross-section faces so sliced die looks polished & solid, not hollow
        box(gSub, dieW, 8.6, 0.5, 0, 8.1, zFront, mCapSi, false, true);
        box(gM1, dieW - 1.6, 25.0, 0.35, 0, 25.0, zFront + 0.02, mCapIld, false, true);
        box(gM2, dieW - 4, 2.2, 0.45, 0, 25.4, zFront + 0.08, mCapMetal, false, true);
        box(gM3, dieW - 4, 3.4, 0.45, 0, 35.3, zFront + 0.08, mCapMetal, false, true);
        // Subtle glowing cyan laser frame & ΔT thermal strip along active cut plane
        var sBarMat = trackMat(new THREE.MeshStandardMaterial({ color: '#67e8f9', emissive: '#22d3ee', emissiveIntensity: 1.4, roughness: 0.1 }));
        box(gM3, dieW + 14, 0.7, 0.7, 0, 41.5, zFront + 0.2, sBarMat, false, false);
        box(gM3, dieW + 14, 0.7, 0.7, 0, 2.5, zFront + 0.2, sBarMat, false, false);
        box(gM3, 0.7, 39, 0.7, -dieW * 0.5 - 6.5, 22, zFront + 0.2, sBarMat, false, false);
        box(gM3, 0.7, 39, 0.7, dieW * 0.5 + 6.5, 22, zFront + 0.2, sBarMat, false, false);
        var tStripMat = trackMat(new THREE.MeshStandardMaterial({ color: thermCol, emissive: thermCol, emissiveIntensity: 1.45, transparent: true, opacity: 0.9 }));
        box(gM3, dieW - 4, 1.2, 0.9, 0, 25.6, zFront + 0.35, tStripMat, false, false);
      }

      // Animated Bottleneck-Aware Current Streamlines (including parallel M3 bypass lane synced to nodal solver!)
      function spawnFd(kind, count, colorHex, speedMul, radius, lane, scaleY) {
        var pg = new THREE.CylinderGeometry(radius * 0.38, radius * 1.12, 4.6 * (scaleY || 1), 8);
        var pm = trackMat(new THREE.MeshStandardMaterial({ color: '#000000', emissive: colorHex, emissiveIntensity: 1.85, roughness: 0.18 }));
        for (var pi = 0; pi < count; pi += 1) {
          var mesh = new THREE.Mesh(pg, pm);
          flowGroup.add(mesh);
          particles.push({ mesh: mesh, kind: kind, t: pi / Math.max(1, count), speed: 0.28 * speedMul, lane: lane || 0 });
        }
      }
      var rWireIn = stRatio('vdd_wire'), rNeck = stRatio('pad_neck'), rLogic = stRatio('logic_m2'), rSram = stRatio('sram_via'), rRet = stRatio('output_m1'), rWireOut = stRatio('vss_wire');
      var bypassPct = (fd && fd.bypassM3Pct) || 18;
      [0, 1, 2].forEach(function (wi) {
        spawnFd('fd_vdd_wire', 4, heatColor(rWireIn, heatMode), 0.58 + rWireIn * 0.35, 1.0, wi, 0.9);
        spawnFd('fd_vss_wire', 4, heatColor(rWireOut, heatMode), 0.58 + rWireOut * 0.35, 1.0, wi, 0.9);
      });
      spawnFd('fd_neck', Math.max(5, Math.round(shareM3 * 0.18 + rNeck * 2)), heatColor(rNeck, heatMode), 0.85 + rNeck * 0.55, rNeck > 1.0 ? 1.35 : 1.1, 0, rNeck > 1.0 ? 1.25 : 1.0);
      spawnFd('fd_m3_bypass', Math.max(3, Math.round(bypassPct * 0.22)), heatColor(Math.max(rNeck, bypassPct / 22), heatMode), 0.9 + bypassPct * 0.025, 0.98, 0, 1.1);
      spawnFd('fd_via2', 6, heatColor(rSram, heatMode), 0.85 + voidFrac * 0.9, 0.95, 0, 1.1);
      spawnFd('fd_logic', Math.max(5, Math.round(shareM2 * 0.22 + rLogic * 2)), heatColor(rLogic, heatMode), 0.75 + rLogic * 0.45, 1.1, 0, rLogic > 1.0 ? 1.2 : 1.0);
      spawnFd('fd_sram', Math.max(5, Math.round(4 + rSram * 2)), heatColor(rSram, heatMode), 0.75 + rSram * 0.45, 1.1, 0, rSram > 1.0 ? 1.2 : 1.0);
      spawnFd('fd_via1', 6, heatColor(rRet, heatMode), 0.85 + voidFrac * 0.9, 0.95, 0, 1.1);
      spawnFd('fd_return', Math.max(5, Math.round(shareM1 * 0.20 + rRet * 2)), heatColor(rRet, heatMode), 0.80 + rRet * 0.45, 1.15, 0, rRet > 1.0 ? 1.2 : 1.0);
    }

    function buildSemTopDown(state) {
      var DataRef = root && root.CurrentDensity3dData;
      if (!DataRef || typeof DataRef.buildSemHeightfield !== 'function') return;
      var hf = DataRef.buildSemHeightfield(state);
      var Wf = hf.width, Hf = hf.height;
      var peel = Math.max(0, Math.min(1, (state.semPeelPct != null ? state.semPeelPct : 100) / 100));

      // Evaluate true surface normal & exact SE SEM edge-enhancement formula into CanvasTexture:
      //   intensity = baseGray + rimStrength * pow(1.0 - abs(dot(N, V)), 2.5) + subtleNoise
      var tw = 512, th = 352;
      var cv = document.createElement('canvas');
      cv.width = tw; cv.height = th;
      var ctx = cv.getContext('2d');
      var img = ctx.createImageData(tw, th);
      var data = img.data;

      function sampleL(arr, u, v) {
        var fx = Math.max(0, Math.min(Wf - 1.001, u * (Wf - 1)));
        var fy = Math.max(0, Math.min(Hf - 1.001, v * (Hf - 1)));
        var x0 = Math.floor(fx), y0 = Math.floor(fy);
        var tx = fx - x0, ty = fy - y0;
        var a = arr[y0 * Wf + x0], b = arr[y0 * Wf + x0 + 1];
        var c = arr[(y0 + 1) * Wf + x0], d = arr[(y0 + 1) * Wf + x0 + 1];
        return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      }

      var du = 1 / (Wf - 1), dv = 1 / (Hf - 1);
      var zScale = 5.4;
      for (var py = 0; py < th; py += 1) {
        var v = py / (th - 1);
        for (var px = 0; px < tw; px += 1) {
          var u = px / (tw - 1);
          var gx = Math.min(Wf - 1, Math.round(u * (Wf - 1)));
          var gy = Math.min(Hf - 1, Math.round(v * (Hf - 1)));
          var gi = gy * Wf + gx;

          var hTop = sampleL(hf.m3, u, v);
          var hBur = sampleL(hf.m1, u, v);
          var h = hBur + (hTop - hBur) * peel;

          var hL = sampleL(hf.m1, Math.max(0, u - du), v) + (sampleL(hf.m3, Math.max(0, u - du), v) - sampleL(hf.m1, Math.max(0, u - du), v)) * peel;
          var hR = sampleL(hf.m1, Math.min(1, u + du), v) + (sampleL(hf.m3, Math.min(1, u + du), v) - sampleL(hf.m1, Math.min(1, u + du), v)) * peel;
          var hD = sampleL(hf.m1, u, Math.max(0, v - dv)) + (sampleL(hf.m3, u, Math.max(0, v - dv)) - sampleL(hf.m1, u, Math.max(0, v - dv))) * peel;
          var hU = sampleL(hf.m1, u, Math.min(1, v + dv)) + (sampleL(hf.m3, u, Math.min(1, v + dv)) - sampleL(hf.m1, u, Math.min(1, v + dv))) * peel;

          var nx = -(hR - hL) * zScale;
          var nz = -(hU - hD) * zScale;
          var ny = 1.0;
          var invLen = 1.0 / Math.hypot(nx, ny, nz);
          var dotNV = Math.abs(ny * invLen); // top-down camera V = (0, 1, 0)

          var isMetalTop = (hf.m2Mask[gi] || hf.m3Mask[gi]);
          var baseGray = isMetalTop ? (0.36 + 0.14 * (h / 3.8)) : (0.14 + 0.08 * (h / 3.8));
          if (peel < 0.85 && hf.poly[gi] > 0.1 && !isMetalTop) baseGray = 0.28;
          if (hf.viaMask[gi]) baseGray *= 0.72; // recessed via dimple dark center

          var rimStrength = 0.82;
          // Slight oblique topographic directional shadowing so M3, M2 step, and recessed pad windows pop
          var shadowDot = Math.max(0.45, Math.min(1.22, 0.88 + (nx * 0.16 + nz * 0.12)));
          // Deterministic fine grain micro-texture simulating secondary-electron shot noise
          var hash = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
          var subtleNoise = ((hash - Math.floor(hash)) - 0.5) * 0.068;
          var intensity = baseGray * shadowDot + rimStrength * Math.pow(1.0 - dotNV, 2.5) + subtleNoise;
          var val = Math.max(8, Math.min(255, Math.round(intensity * 255)));

          var off = (py * tw + px) * 4;
          var blend = Math.max(0, Math.min(1, (state.semBlendPct != null ? state.semBlendPct : 0) / 100));
          var stepSlope = Math.abs(sampleL(hf.ox, u + du, v) - sampleL(hf.ox, u - du, v));
          var rOut = val, gOut = val, bOut = val;
          if (blend > 0.02) {
            // Educational current-density false-color overlay (cyan M3/flat, amber/red steep step & via pinch)
            var eduR = hf.viaMask[gi] ? 251 : (stepSlope > 0.055 ? 249 : (hf.m3Mask[gi] ? 56 : (hf.m2Mask[gi] ? 52 : 30)));
            var eduG = hf.viaMask[gi] ? 113 : (stepSlope > 0.055 ? 115 : (hf.m3Mask[gi] ? 189 : (hf.m2Mask[gi] ? 211 : 41)));
            var eduB = hf.viaMask[gi] ? 133 : (stepSlope > 0.055 ? 22 : (hf.m3Mask[gi] ? 248 : (hf.m2Mask[gi] ? 153 : 59)));
            rOut = Math.round(val * (1 - blend) + eduR * blend);
            gOut = Math.round(val * (1 - blend) + eduG * blend);
            bOut = Math.round(val * (1 - blend) + eduB * blend);
          } else if (peel < 0.6 && stepSlope > 0.08) {
            rOut = Math.max(0, val - 18); gOut = Math.min(255, val + 20); bOut = Math.min(255, val + 28);
          }
          data[off] = rOut;
          data[off + 1] = gOut;
          data[off + 2] = bOut;
          data[off + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      var semTex = trackTex(new THREE.CanvasTexture(cv));
      semTex.needsUpdate = true;

      // Displaced 3D conformal mesh using the exact same heightfield
      var segX = 95, segZ = 65;
      var planeGeo = new THREE.PlaneGeometry(212, 146, segX, segZ);
      planeGeo.rotateX(-Math.PI * 0.5);
      var pos = planeGeo.attributes && planeGeo.attributes.position;
      if (pos) {
        for (var vi = 0; vi < pos.count; vi += 1) {
          var vx = pos.getX(vi);
          var vz = pos.getZ(vi);
          var u2 = (vx / 212) + 0.5;
          var v2 = (vz / 146) + 0.5;
          var ht = sampleL(hf.m1, u2, v2) + (sampleL(hf.m3, u2, v2) - sampleL(hf.m1, u2, v2)) * peel;
          pos.setY(vi, 6 + ht * 8.5);
        }
        pos.needsUpdate = true;
        planeGeo.computeVertexNormals();
      }
      var semMat = trackMat(new THREE.MeshStandardMaterial({
        map: semTex,
        emissiveMap: semTex,
        emissive: '#ffffff',
        emissiveIntensity: 0.72,
        roughness: 0.85,
        metalness: 0.08
      }));
      var gSem = new THREE.Group();
      layerGroups.sem = gSem;
      stackRoot.add(gSem);
      var semMesh = new THREE.Mesh(planeGeo, semMat);
      gSem.add(semMesh);

      var mBase = trackMat(new THREE.MeshStandardMaterial({ color: '#111622', roughness: 0.9, metalness: 0.2 }));
      box(gSem, 216, 6, 150, 0, 2.5, 0, mBase, false, true);
    }

    function buildStack(state, metrics) {
      clearGroup(stackRoot);
      clearGroup(flowGroup);
      layerGroups = Object.create(null);
      particles = [];
      matList.forEach(function (m) { if (m && m.dispose) m.dispose(); });
      matList = [];
      texList.forEach(function (t) { if (t && t.dispose) t.dispose(); });
      texList = [];
      bondCurveRef = null;
      fullDieCurves = { vdd: [], vss: [] };
      fullDieBeacon = null;

      if (state.viewMode === 'sem') {
        buildSemTopDown(state);
        return;
      }
      if (state.viewMode === 'fulldie') {
        buildFullDie(state, metrics);
        return;
      }

      var isMacro = state.viewMode !== 'cross';
      var heatMode = state.heatMode === 'thermal' ? 'thermal' : 'j';
      var faultType = state.faultType || 'none';
      var dpaStage = state.dpaStage || 'intact';
      var isStain = dpaStage === 'stain' || dpaStage === 'fib';
      var isFib = dpaStage === 'fib';
      var isPotted = dpaStage === 'potting' || dpaStage === 'polish' || isStain;

      var cutFrac = Math.max(0.22, Math.min(1.0, (state.cutPct != null ? state.cutPct : (isMacro ? 65 : 52)) / 100));
      var widthX = 176;
      var fullZ = isMacro ? 116 : 64;
      var depthZ = fullZ * cutFrac;
      var zBack = -fullZ * 0.5;
      var zFront = zBack + depthZ;
      var zCenter = zBack + depthZ * 0.5;

      var stepCov = Math.max(0.05, Math.min(1.0, (state.stepCovPct != null ? state.stepCovPct : 36) / 100));
      var effVoidPct = (metrics && metrics.effectiveVoidPct != null) ? metrics.effectiveVoidPct : (state.voidPct || 0);
      var voidFrac = Math.max(0, Math.min(0.92, effVoidPct / 100));
      var angleDeg = Math.max(42, Math.min(88, Number(state.stepAngleDeg) || 78));
      var stepH = 11.0;
      var slopeW = Math.max(1.4, stepH / Math.tan((angleDeg * Math.PI) / 180));
      var stepHalfW = 24;
      var tNom = Math.max(4.4, Math.min(8.2, (Number(state.thickUm) || 0.9) * 6.0));
      var tStep = Math.max(tNom * 0.05, tNom * stepCov);

      var jRatio = (metrics && metrics.jRatio) || 1.0;
      var shareM3 = (metrics && metrics.shareM3) || 40;
      var shareM2 = (metrics && metrics.shareM2) || 30;
      var shareM1 = (metrics && metrics.shareM1) || 30;
      var viaCount = Math.max(2, Math.min(6, Math.round(state.viaCount || 4)));
      var mColor = (metrics && metrics.metal && metrics.metal.color) || '#cbd5e1';

      // Heatmap canvas textures driven directly by real 2D Laplace / Electro-Thermal PDE slice!
      var cLow = heatColor(0.35, heatMode);
      var cMid = heatColor(0.85, heatMode);
      var cHot = heatColor(jRatio, heatMode);
      var cPeak = heatColor(jRatio * 1.18, heatMode);
      var m2Stops = [
        [0.0, cLow], [0.22, cMid], [0.34, cPeak], [0.42, cHot],
        [0.50, cMid], [0.58, cHot], [0.66, cPeak], [0.78, cMid], [1.0, cLow]
      ];
      if (metrics && metrics.pde && metrics.pde.sliceJ && metrics.pde.sliceJ.length > 8) {
        var sl = heatMode === 'thermal' ? metrics.pde.sliceT : metrics.pde.sliceJ;
        var slLen = sl.length;
        var jMaxLimit = (metrics.metal && metrics.metal.jMaxMA) || 0.5;
        var tAmbBase = Number(state.tempC) || 110;
        m2Stops = [];
        for (var si = 0; si < 16; si += 1) {
          var uFrac = si / 15;
          var sIdx = Math.min(slLen - 1, Math.round(uFrac * (slLen - 1)));
          var normVal = heatMode === 'thermal'
            ? Math.max(0.1, (sl[sIdx] - tAmbBase) / 110)
            : Math.max(0.1, sl[sIdx] / Math.max(0.2, jMaxLimit));
          m2Stops.push([uFrac, heatColor(normVal, heatMode)]);
        }
      }
      var m2HeatTex = trackTex(createHeatmapTex(m2Stops));
      var m3HeatTex = trackTex(createHeatmapTex([
        [0.0, heatColor(jRatio * 0.45, heatMode)],
        [0.16, heatColor(jRatio * (shareM3 / 36), heatMode)],
        [0.50, heatColor(jRatio * 0.52, heatMode)],
        [0.84, heatColor(jRatio * (shareM3 / 36), heatMode)],
        [1.0, heatColor(jRatio * 0.42, heatMode)]
      ]));
      var m1HeatTex = trackTex(createHeatmapTex([
        [0.0, heatColor(jRatio * 0.35, heatMode)],
        [0.24, heatColor(jRatio * (shareM1 / 32), heatMode)],
        [0.50, heatColor(faultType === 'interlayer_short' ? 1.9 : jRatio * 0.48, heatMode)],
        [0.76, heatColor(jRatio * (shareM1 / 32), heatMode)],
        [1.0, heatColor(jRatio * 0.35, heatMode)]
      ]));

      // High-fidelity PBR Materials with procedural grain, brushed metal, ceramic & iridescence
      var mCer = trackMat(new THREE.MeshStandardMaterial({ color: '#e5ddd0', map: cerPBR.map || null, bumpMap: cerPBR.bumpMap || null, bumpScale: 0.45, roughness: 0.88, metalness: 0.0 }));
      var mGold = trackMat(new THREE.MeshStandardMaterial({ color: '#e8c776', map: goldPBR.map || null, bumpMap: goldPBR.bumpMap || null, bumpScale: 0.16, roughness: 0.30, metalness: 0.94 }));
      var mAuWire = trackMat(new THREE.MeshStandardMaterial({ color: '#f0cf7d', bumpMap: goldPBR.bumpMap || null, bumpScale: 0.08, roughness: 0.22, metalness: 0.96 }));
      var mEpoxy = trackMat(new THREE.MeshStandardMaterial({ color: isPotted ? '#3b4656' : '#c0c6cf', map: epoxyPBR.map || null, bumpMap: epoxyPBR.bumpMap || null, bumpScale: 0.55, roughness: isPotted ? 0.72 : 0.46, metalness: isPotted ? 0.08 : 0.52 }));
      var mSi = trackMat(new THREE.MeshStandardMaterial({ color: '#283242', bumpMap: grainBump || null, bumpScale: 0.18, roughness: 0.58, metalness: 0.28 }));
      var mWellN = trackMat(new THREE.MeshStandardMaterial({ color: '#1b3a63', roughness: 0.52, metalness: 0.14 }));
      var mWellP = trackMat(new THREE.MeshStandardMaterial({ color: '#412b57', roughness: 0.52, metalness: 0.14 }));
      var mOxide = trackMat(new THREE.MeshPhysicalMaterial({ color: isStain ? '#3b6c8c' : '#536478', bumpMap: grainBump || null, bumpScale: 0.12, roughness: isStain ? 0.40 : 0.62, metalness: isStain ? 0.12 : 0.04, clearcoat: isStain ? 0.35 : 0.08 }));
      var mPoly = trackMat(new THREE.MeshStandardMaterial({ color: '#64748b', bumpMap: grainBump || null, bumpScale: 0.15, roughness: 0.42, metalness: 0.44 }));
      var mBarrier = trackMat(new THREE.MeshStandardMaterial({ color: isStain ? '#d6972e' : '#8a6635', bumpMap: grainBump || null, bumpScale: 0.10, roughness: 0.34, metalness: 0.88 }));
      var mVia = trackMat(new THREE.MeshStandardMaterial({ color: '#a1aebf', bumpMap: grainBump || null, bumpScale: 0.12, roughness: 0.26, metalness: 0.90 }));
      var mVoid = trackMat(new THREE.MeshStandardMaterial({ color: '#04060c', roughness: 0.98, metalness: 0.02 }));
      var metalBaseHex = (metrics && metrics.metal && metrics.metal.id === 'cu_dam') ? '#c9824f' : ((metrics && metrics.metal && metrics.metal.id === 'au_mmic') ? '#e3c16d' : '#c2cbd6');
      var mM1 = trackMat(new THREE.MeshStandardMaterial({
        map: heatMode === 'thermal' ? (m1HeatTex || null) : null,
        normalMap: alGrainPBR.normalMap || null,
        roughnessMap: alGrainPBR.roughnessMap || null,
        bumpMap: grainBump || null,
        bumpScale: 0.16,
        color: heatMode === 'thermal' ? '#ffffff' : metalBaseHex,
        emissive: heatMode === 'thermal' ? cMid : '#000000',
        emissiveIntensity: heatMode === 'thermal' ? 0.28 : 0,
        roughness: 0.28,
        metalness: heatMode === 'thermal' ? 0.28 : 0.86
      }));
      var mM2Flat = trackMat(new THREE.MeshStandardMaterial({
        map: heatMode === 'thermal' ? (m2HeatTex || null) : null,
        normalMap: alGrainPBR.normalMap || null,
        roughnessMap: alGrainPBR.roughnessMap || null,
        bumpMap: grainBump || null,
        bumpScale: 0.18,
        color: heatMode === 'thermal' ? '#ffffff' : metalBaseHex,
        emissive: heatMode === 'thermal' ? cHot : '#000000',
        emissiveIntensity: heatMode === 'thermal' ? 0.34 : 0,
        roughness: 0.24,
        metalness: heatMode === 'thermal' ? 0.26 : 0.88
      }));
      var mM2Hot = trackMat(new THREE.MeshStandardMaterial({
        color: heatMode === 'thermal' ? cHot : metalBaseHex,
        normalMap: alGrainPBR.normalMap || null,
        bumpMap: grainBump || null,
        bumpScale: 0.18,
        emissive: heatMode === 'thermal' ? cHot : '#000000',
        emissiveIntensity: heatMode === 'thermal' ? 0.62 : 0,
        roughness: 0.24,
        metalness: heatMode === 'thermal' ? 0.20 : 0.88
      }));
      var mM3 = trackMat(new THREE.MeshStandardMaterial({
        map: heatMode === 'thermal' ? (m3HeatTex || null) : null,
        normalMap: alGrainPBR.normalMap || null,
        roughnessMap: alGrainPBR.roughnessMap || null,
        bumpMap: grainBump || null,
        bumpScale: 0.16,
        color: heatMode === 'thermal' ? '#ffffff' : metalBaseHex,
        emissive: heatMode === 'thermal' ? cLow : '#000000',
        emissiveIntensity: heatMode === 'thermal' ? 0.24 : 0,
        roughness: 0.26,
        metalness: heatMode === 'thermal' ? 0.28 : 0.88
      }));
      var mPass = trackMat(new THREE.MeshPhysicalMaterial({ color: '#7dd3fc', roughness: 0.14, metalness: 0.0, transparent: true, opacity: 0.24, clearcoat: 0.85, clearcoatRoughness: 0.12, iridescence: 0.72, iridescenceIOR: 1.9 }));
      var mIld = trackMat(new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.22, metalness: 0.0, transparent: true, opacity: isStain ? 0.15 : 0.08, clearcoat: 0.35 }));
      var mDieSurf = dieTopTex ? trackMat(new THREE.MeshPhysicalMaterial({ map: dieTopTex, roughness: 0.38, metalness: 0.48, clearcoat: 0.42, clearcoatRoughness: 0.22, iridescence: 0.36, iridescenceIOR: 1.48 })) : mSi;

      // 0. Ceramic Package Ledge, Gold Floor & Ag-Epoxy Die-Attach Fillet (or epoxy potting slab in DPA mode)
      var gPkg = addLayerGroup('pkg');
      if (isMacro) {
        box(gPkg, widthX + 94, 4.0, fullZ + 28, -26, -2.0, 0, mGold, false, true);
        box(gPkg, 52, 68, fullZ + 18, -124, 34, 0, mCer, true, true);
        box(gPkg, 30, 1.8, 18, -116, 69, -12, mGold, false, true);
        box(gPkg, widthX + 12, 5.2, depthZ + 10, 0, 2.6, zCenter, mEpoxy, true, true);
      } else {
        box(gPkg, widthX + 16, 6.0, depthZ + 10, 0, -2.0, zCenter, mEpoxy, false, true);
      }
      if (isPotted && !isMacro) {
        // Subtle epoxy mounting side walls framing the cross-section
        box(gPkg, 4, 108, depthZ + 8, -widthX * 0.5 - 6, 48, zCenter, mEpoxy, false, false);
        box(gPkg, 4, 108, depthZ + 8, widthX * 0.5 + 6, 48, zCenter, mEpoxy, false, false);
      }

      // 1. P-Type Si Bulk Substrate + N+/P+ diffusion wells
      var gSub = addLayerGroup('substrate');
      box(gSub, widthX, 15, depthZ, 0, 0, zCenter, mSi, false, true);
      [-56, -24, 24, 56].forEach(function (wx, wi) {
        box(gSub, 22, 4.2, Math.min(depthZ, 26), wx, 5.6, zFront - Math.min(depthZ, 26) * 0.5 + 0.15, wi % 2 ? mWellP : mWellN, false, false);
      });

      // 2. STI / Field Oxide with trapezoidal central step topography
      var gSti = addLayerGroup('sti');
      var stiShape = new THREE.Shape();
      stiShape.moveTo(-widthX * 0.5, 0);
      stiShape.lineTo(widthX * 0.5, 0);
      stiShape.lineTo(widthX * 0.5, 4.2);
      stiShape.lineTo(stepHalfW + slopeW, 4.2);
      stiShape.lineTo(stepHalfW, 4.2 + stepH);
      stiShape.lineTo(-stepHalfW, 4.2 + stepH);
      stiShape.lineTo(-stepHalfW - slopeW, 4.2);
      stiShape.lineTo(-widthX * 0.5, 4.2);
      stiShape.closePath();
      var stiGeo = new THREE.ExtrudeGeometry(stiShape, { depth: depthZ, bevelEnabled: false });
      var stiMesh = new THREE.Mesh(stiGeo, mOxide);
      stiMesh.position.set(0, -1.5, zBack);
      stiMesh.receiveShadow = true;
      stiMesh.castShadow = true;
      gSti.add(stiMesh);
      if (THREE.EdgesGeometry && THREE.LineSegments && THREE.LineBasicMaterial) {
        var edgeMat = trackMat(new THREE.LineBasicMaterial({ color: isStain ? '#bae6fd' : '#94a3b8', transparent: true, opacity: 0.28 }));
        var stiEdge = new THREE.LineSegments(new THREE.EdgesGeometry(stiGeo, 25), edgeMat);
        stiEdge.position.set(0, -1.5, zBack);
        gSti.add(stiEdge);
      }

      // 3. Fine-pitched Poly Gate lines, Si3N4 sidewall spacers & dense InstancedMesh W contact plugs (Via 0)
      var gPoly = addLayerGroup('poly');
      var mSpacer = trackMat(new THREE.MeshStandardMaterial({ color: '#7a8ea3', roughness: 0.34, metalness: 0.08 }));
      var gateXs = [-66, -50, -34, 34, 50, 66];
      var gDepth = Math.min(depthZ, 24);
      var gZ = zFront - gDepth * 0.5 + 0.1;
      gateXs.forEach(function (gx) {
        box(gPoly, 3.0, 3.2, gDepth, gx, 1.4, gZ, mPoly, true, true);
        box(gPoly, 1.0, 2.8, gDepth, gx - 2.0, 1.2, gZ, mSpacer, false, false);
        box(gPoly, 1.0, 2.8, gDepth, gx + 2.0, 1.2, gZ, mSpacer, false, false);
      });
      var ctPts = [];
      gateXs.forEach(function (gx) {
        [-14, -8, -2].forEach(function (czOff) {
          var cz = zFront + czOff;
          if (cz < zBack + 2) return;
          ctPts.push([gx + 6.0, 6.0, cz]);
          ctPts.push([gx - 6.0, 6.0, cz]);
        });
      });
      if (ctPts.length > 0) {
        var ctGeo = new THREE.CylinderGeometry(1.05, 0.85, 11.2, 10);
        ctPts.forEach(function (p) {
          var cm = new THREE.Mesh(ctGeo, mVia);
          cm.position.set(p[0], p[1], p[2]);
          gPoly.add(cm);
        });
      }

      // 4. Subtle ILD0 dielectric volume + solid front cleave cap
      var gIld0 = addLayerGroup('ild0');
      box(gIld0, widthX, 8.0, depthZ * 0.94, 0, 0, zCenter - 1, mIld, false, false);

      // 5. Metal 1 (thin local interconnect bus — ~84° RIE trapezoid + Ti/TiW barrier & TiN ARC cap)
      var gM1 = addLayerGroup('m1');
      var busZ = zFront - 11;
      var busDepth = Math.min(depthZ, 24);
      var mArcCap = trackMat(new THREE.MeshStandardMaterial({ color: '#4c4637', roughness: 0.24, metalness: 0.88 }));
      sandwichedTrace(gM1, widthX - 10, 3.6, busDepth, 0, 0, busZ, mM1, mBarrier, mArcCap, true, true);

      // 6. Via 1 Dense Shared-Geometry Array (tapered W-plugs + Ti/TiN barrier collars)
      var gVia1 = addLayerGroup('via1');
      var viaXs = [];
      for (var vi = 0; vi < Math.max(viaCount, 6); vi += 1) {
        viaXs.push(-64 + (vi * 128) / (Math.max(viaCount, 6) - 1));
      }
      var damagedViaIdx = (voidFrac >= 0.30 || faultType === 'keyhole_via') ? Math.floor(viaXs.length / 2) : -1;
      var v1Pts = [];
      viaXs.forEach(function (vx, idx) {
        var onStep = Math.abs(vx) < stepHalfW - 2;
        [-4.8, 0, 4.8].forEach(function (zOff) {
          var vz = busZ + zOff;
          if (vz < zBack + 2 || vz > zFront - 1.5) return;
          v1Pts.push({ x: vx, y: onStep ? 4.2 : -0.5, z: vz, h: onStep ? 18.0 : 12.5, dam: (idx === damagedViaIdx && zOff === 0) });
        });
      });
      if (v1Pts.length > 0) {
        var v1PG = new THREE.CylinderGeometry(1.55, 1.28, 1.0, 10);
        var v1CG = new THREE.CylinderGeometry(1.95, 1.85, 1.3, 10);
        v1Pts.forEach(function (pt) {
          if (!pt.dam) {
            var pm = new THREE.Mesh(v1PG, mVia);
            pm.position.set(pt.x, pt.y, pt.z);
            pm.scale.set(1, pt.h, 1);
            pm.castShadow = true;
            gVia1.add(pm);
          } else {
            var vp = new THREE.Mesh(new THREE.SphereGeometry(1.8, 6, 4), mVoid);
            vp.position.set(pt.x, pt.y, pt.z);
            gVia1.add(vp);
          }
          var tm = new THREE.Mesh(v1CG, mBarrier);
          tm.position.set(pt.x, pt.y + pt.h * 0.45, pt.z);
          gVia1.add(tm);
          var bm = new THREE.Mesh(v1CG, mBarrier);
          bm.position.set(pt.x, pt.y - pt.h * 0.45, pt.z);
          gVia1.add(bm);
        });
      }

      // Inter-layer hillock / extrusion short filament bridging M2 down to M1
      if (faultType === 'interlayer_short') {
        var shortMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fb7185', emissive: '#fb7185', emissiveIntensity: 0.95, roughness: 0.25, metalness: 0.5 }));
        var hillock = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.4, 13.0, 12), shortMat);
        hillock.position.set(-42, -1.5, busZ + 5.0);
        hillock.rotation.z = 0.22;
        gVia1.add(hillock);
      }

      // 7. Metal 2 Architecture: Subtractive Al (True Conformal PVD Step w/ bread-loafing & notch) vs. Dual-Damascene Cu
      var gM2 = addLayerGroup('m2');
      var isDamascene = metrics && metrics.metal && metrics.metal.arch === 'damascene';
      var isShunted = Boolean(metrics && metrics.linerShunted);
      var isRunaway = Boolean(metrics && metrics.thermalRunaway);

      if (isDamascene) {
        var trenchW = widthX - 10;
        var trenchH = Math.max(5.5, tNom + 2.2);
        var uMat = isShunted ? trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#fb923c', emissiveIntensity: 1.2, roughness: 0.25, metalness: 0.7 })) : mBarrier;
        box(gM2, trenchW, 1.2, busDepth + 0.6, 0, -4.5, busZ, uMat, false, true);
        box(gM2, 1.4, trenchH, busDepth + 0.6, -trenchW * 0.5 + 0.7, -4.5 + trenchH * 0.5, busZ, uMat, false, true);
        box(gM2, 1.4, trenchH, busDepth + 0.6, trenchW * 0.5 - 0.7, -4.5 + trenchH * 0.5, busZ, uMat, false, true);
        box(gM2, trenchW - 2.8, trenchH - 1.2, busDepth, 0, -3.9 + (trenchH - 1.2) * 0.5, busZ, mM2Flat, true, true);
        var mSiCN = trackMat(new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.22, metalness: 0.05, transparent: true, opacity: 0.34, clearcoat: 0.6 }));
        box(gM2, trenchW + 2, 0.9, busDepth + 0.8, 0, -3.9 + trenchH - 0.4, busZ, mSiCN, false, false);
        var dishHot = new THREE.Mesh(new THREE.BoxGeometry(stepHalfW * 2.1, 1.6, busDepth + 0.5), mM2Hot);
        dishHot.position.set(0, -4.2 + trenchH - 1.4, busZ);
        gM2.add(dishHot);
      } else {
        var m2Shape = buildConformalShape(-widthX * 0.5 + 5, widthX * 0.5 - 5, stepHalfW, stepH, slopeW, tNom, tStep);
        var m2Geo = new THREE.ExtrudeGeometry(m2Shape, { depth: busDepth, bevelEnabled: true, bevelThickness: 0.28, bevelSize: 0.16, bevelSegments: 1 });
        var m2Mesh = new THREE.Mesh(m2Geo, mM2Flat);
        m2Mesh.position.set(0, -6.5, busZ - busDepth * 0.5);
        m2Mesh.castShadow = true;
        m2Mesh.receiveShadow = true;
        gM2.add(m2Mesh);

        if (isShunted) {
          var lShuntMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#fb923c', emissiveIntensity: 1.35, roughness: 0.25, metalness: 0.6 }));
          box(gM2, widthX - 10, 1.1, busDepth + 0.8, 0, -6.8, busZ, lShuntMat, false, false);
        }

        // Only add a thin amber/red thermal overlay right inside the step wall when ΔT heatmap mode is active
        if (heatMode === 'thermal') {
          [-1, 1].forEach(function (side) {
            var wx = side * (stepHalfW + slopeW * 0.5);
            var wBar = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.6, tStep * 0.65), stepH * 0.85, busDepth + 0.12), mM2Hot);
            wBar.position.set(wx, -6.5 + (stepH + tNom) * 0.45, busZ);
            wBar.rotation.z = side * (Math.PI * 0.5 - (angleDeg * Math.PI) / 180);
            gM2.add(wBar);
          });
        }
      }

      // Jagged faceted cathode slit/wedge void eating into grain boundary (clamped strictly inside wall)
      if (voidFrac > 0.06 && (isDamascene || stepCov >= 0.22)) {
        var vLen = Math.min(tStep * 0.72, 1.4 + voidFrac * 3.8);
        var vX = faultType === 'em_drift' ? stepHalfW + slopeW * 0.45 : -stepHalfW - slopeW * 0.45;
        var vShape = new THREE.Shape();
        vShape.moveTo(-vLen * 0.45, -1.0); vShape.lineTo(vLen * 0.35, -0.2); vShape.lineTo(vLen * 0.1, 1.4); vShape.lineTo(-vLen * 0.4, 0.9);
        vShape.closePath();
        var vGeo = new THREE.ExtrudeGeometry(vShape, { depth: busDepth * 0.20, bevelEnabled: false });
        var vMesh = new THREE.Mesh(vGeo, mVoid);
        vMesh.position.set(vX, isDamascene ? -2.0 : -3.5, busZ + busDepth * 0.30);
        gM2.add(vMesh);
      }

      // Korhonen anode-side hillock extrusion growing as EM evolves
      if ((state.emAgePct || 0) >= 35 || isShunted) {
        var hScale = Math.min(1.6, 0.35 + ((state.emAgePct || 0) / 100) * 1.1);
        var hillMat = trackMat(new THREE.MeshStandardMaterial({ color: isRunaway ? '#fef08a' : '#cbd5e1', emissive: isRunaway ? '#ef4444' : '#f97316', emissiveIntensity: isRunaway ? 1.4 : 0.35, roughness: 0.32, metalness: 0.75 }));
        var hBump = new THREE.Mesh(new THREE.SphereGeometry(2.6 * hScale, 12, 10), hillMat);
        hBump.scale.set(1.25, 0.65, 1.1);
        hBump.position.set(stepHalfW + slopeW + 10, isDamascene ? 4.2 : 1.5, busZ + busDepth * 0.28);
        gM2.add(hBump);
      }

      if (isRunaway) {
        var fuseMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ff3b30', emissive: '#ff3b30', emissiveIntensity: 1.5, transparent: true, opacity: 0.34 }));
        var fuseAura = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), fuseMat);
        fuseAura.position.set(-stepHalfW - slopeW * 0.3, isDamascene ? 0 : 2.5, busZ);
        gM2.add(fuseAura);
      }

      // 8. Via 2 Dense Shared-Geometry Array (tapered W-plugs + Ti/TiN barrier collars)
      var gVia2 = addLayerGroup('via2');
      var v2Pts = [];
      viaXs.forEach(function (vx, idx) {
        var onStep = Math.abs(vx) < stepHalfW - 2;
        [-4.8, 0, 4.8].forEach(function (zOff) {
          var vz = busZ + zOff;
          if (vz < zBack + 2 || vz > zFront - 1.5) return;
          v2Pts.push({ x: vx, y: onStep ? 5.2 : 0.2, z: vz, h: onStep ? 9.5 : 17.5, dam: (idx === damagedViaIdx && zOff === 0) });
        });
      });
      if (v2Pts.length > 0) {
        var v2PG = new THREE.CylinderGeometry(1.7, 1.4, 1.0, 10);
        var v2CG = new THREE.CylinderGeometry(2.1, 2.0, 1.4, 10);
        v2Pts.forEach(function (pt) {
          if (!pt.dam) {
            var pm = new THREE.Mesh(v2PG, mVia);
            pm.position.set(pt.x, pt.y, pt.z);
            pm.scale.set(1, pt.h, 1);
            pm.castShadow = true;
            gVia2.add(pm);
          } else {
            var vp = new THREE.Mesh(new THREE.SphereGeometry(2.0, 6, 4), mVoid);
            vp.position.set(pt.x, pt.y, pt.z);
            gVia2.add(vp);
          }
          var tm = new THREE.Mesh(v2CG, mBarrier);
          tm.position.set(pt.x, pt.y + pt.h * 0.45, pt.z);
          gVia2.add(tm);
          var bm = new THREE.Mesh(v2CG, mBarrier);
          bm.position.set(pt.x, pt.y - pt.h * 0.45, pt.z);
          gVia2.add(bm);
        });
      }

      if (isFib) {
        var fibMat = trackMat(new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.1, transparent: true, opacity: 0.16, side: THREE.DoubleSide }));
        var fibPlane = new THREE.Mesh(new THREE.PlaneGeometry(widthX * 0.9, 108), fibMat);
        fibPlane.position.set(0, 14, zFront + 1.0);
        gVia2.add(fibPlane);
      }

      // 9. Metal 3 (thick global power bus — ~84° RIE trapezoid + Ti/TiW barrier & TiN ARC cap)
      var gM3 = addLayerGroup('m3');
      sandwichedTrace(gM3, widthX - 10, 7.6, Math.min(depthZ, 30), 0, 0, busZ, mM3, mBarrier, mArcCap, true, true);
      box(gM3, 30, 1.4, Math.min(depthZ, 26), -62, 4.4, busZ, mGold, false, true);

      // 10. Passivation Overcoat with stepped window collar exposing bond pad
      var gPass = addLayerGroup('passivation');
      if (isMacro && depthZ > 36) {
        box(gPass, widthX, 1.4, depthZ - 28, 0, 0.5, zBack + (depthZ - 28) * 0.5, mDieSurf, false, true);
      }
      box(gPass, widthX - 42, 3.0, Math.min(depthZ, 30), 19, 0.6, busZ, mPass, false, false);
      // Chamfered passivation collar around bond pad opening
      box(gPass, 3.2, 2.2, Math.min(depthZ, 28), -46, 0.2, busZ, mSpacer, false, true);

      // 11. Authentic Thermosonic Au Ball Bond (IMC collar + flattened ball + capillary imprint + HAZ neck) & High Loop
      var gBw = addLayerGroup('bondwire');
      if (isMacro) {
        var mImcMacro = trackMat(new THREE.MeshStandardMaterial({ color: '#a87d32', roughness: 0.34, metalness: 0.84 }));
        var imcM = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 6.4, 0.9, 20), mImcMacro);
        imcM.position.set(-62, -4.6, busZ);
        gBw.add(imcM);
        var ball = new THREE.Mesh(new THREE.SphereGeometry(5.8, 22, 14), mAuWire);
        ball.scale.set(1.0, 0.62, 1.0);
        ball.position.set(-62, -3.1, busZ);
        ball.castShadow = true;
        gBw.add(ball);
        var col = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.55, 10, 22), mImcMacro);
        col.rotation.x = Math.PI * 0.5;
        col.position.set(-62, -0.8, busZ);
        gBw.add(col);
        var hazM = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 3.2, 4.0, 14), mAuWire);
        hazM.position.set(-62, 0.8, busZ);
        gBw.add(hazM);
        bondCurveRef = new THREE.CubicBezierCurve3(
          new THREE.Vector3(-116, -22.1, -12),
          new THREE.Vector3(-106, 36, -10),
          new THREE.Vector3(-72, 32, busZ),
          new THREE.Vector3(-62, 2.4, busZ)
        );
        var wireMesh = new THREE.Mesh(new THREE.TubeGeometry(bondCurveRef, 40, 1.85, 12, false), mAuWire);
        wireMesh.castShadow = true;
        gBw.add(wireMesh);
        var st = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 1.2, 16), mAuWire);
        st.position.set(-116, -22.1, -12);
        gBw.add(st);
      }

      // ---- Animated Tapered 3D Flux Ribbons / Streamlines along FULL vertical path! ----
      function spawnTrack(kind, count, colorHex, speedMul, radius) {
        var pg = new THREE.CylinderGeometry(radius * 0.45, radius * 1.15, 7.2, 8);
        var pm = trackMat(new THREE.MeshStandardMaterial({ color: '#000000', emissive: colorHex, emissiveIntensity: 1.65, roughness: 0.2 }));
        for (var pi = 0; pi < count; pi += 1) {
          var mesh = new THREE.Mesh(pg, pm);
          flowGroup.add(mesh);
          particles.push({ mesh: mesh, kind: kind, t: pi / Math.max(1, count), speed: 0.28 * speedMul, busZ: busZ, stepHalfW: stepHalfW, slopeW: slopeW, stepH: stepH, viaXs: viaXs, tStepFrac: stepCov });
        }
      }

      if (isMacro) spawnTrack('bondwire', 7, heatColor((metrics && metrics.jWireMA || 0.5) / 1.2, heatMode), 0.72, 1.55);
      spawnTrack('m3', Math.max(6, Math.round(shareM3 * 0.2)), heatColor(jRatio * (shareM3 / 44), heatMode), 0.8 + shareM3 * 0.012, 1.45);
      spawnTrack('m2', Math.max(5, Math.round(shareM2 * 0.22)), heatColor(jRatio, heatMode), 0.75 + jRatio * 0.55, jRatio > 1.4 ? 1.8 : 1.4);
      spawnTrack('m1', Math.max(5, Math.round(shareM1 * 0.2)), heatColor(jRatio * (shareM1 / 30), heatMode), 0.8 + shareM1 * 0.014, 1.4);
      spawnTrack('via_drop', 6, heatColor((metrics && metrics.jVia2MA || 0.7) / 0.8, heatMode), 0.95 + (voidFrac * 0.85), 1.35);
    }

    function applyExplodeAndVis(state) {
      if (state.viewMode === 'sem') {
        fdGuidesGroup.visible = false;
        Object.keys(layerGroups).forEach(function (k) {
          if (layerGroups[k]) { layerGroups[k].visible = true; layerGroups[k].position.y = 0; }
        });
        return;
      }
      var ex = (state.explodePct || 0) / 100;
      var vis = state.visibleLayers || {};
      if (state.viewMode === 'fulldie') {
        if (layerGroups.pkg) { layerGroups.pkg.visible = true; layerGroups.pkg.position.y = 0; }
        fdLayerOrder.forEach(function (id, idx) {
          var g = layerGroups[id];
          if (!g) return;
          g.visible = vis[id] !== false;
          g.position.y = idx * ex * 9.0;
        });
        fdGuidesGroup.visible = ex > 0.03;
        var dieOp = (state.dielectricOpacity != null ? state.dielectricOpacity : 0.28);
        fdGlassMats.forEach(function (gm) {
          gm.mat.opacity = Math.max(gm.minOp, dieOp * gm.scale);
          gm.mat.visible = gm.mat.opacity > 0.01;
        });
        var peel = Math.max(0.05, Math.min(1.0, (state.semPeelPct != null ? state.semPeelPct : 100) / 100));
        fdPeelMats.forEach(function (pm) {
          pm.mat.transparent = pm.baseOp < 0.99 || peel < 0.99;
          pm.mat.opacity = Math.min(pm.baseOp, peel);
        });
        return;
      }
      fdGuidesGroup.visible = false;
      layerOrder.forEach(function (id, idx) {
        var g = layerGroups[id];
        if (!g) return;
        g.visible = vis[id] !== false;
        g.position.y = baseY[id] + (idx - 5.0) * ex * 10.5;
      });
    }

    function layerY(id, state) {
      var g = layerGroups[id];
      return g ? g.position.y : baseY[id];
    }

    function updateParticles(state, stepDt) {
      if (state.viewMode === 'sem') { flowGroup.visible = false; return; }
      flowGroup.visible = state.showStreamlines !== false;
      if (state.viewMode === 'fulldie') {
        fullDiePhase += stepDt * 3.8;
        if (fullDieBeacon) {
          var s = 1.0 + 0.14 * Math.sin(fullDiePhase);
          fullDieBeacon.scale.set(s, s, 1);
          if (fullDieBeacon.material) fullDieBeacon.material.opacity = 0.55 + 0.30 * Math.abs(Math.sin(fullDiePhase));
        }
        if (!flowGroup.visible) return;
        var yBw = layerGroups.bondwire ? layerGroups.bondwire.position.y : 0;
        var yM3 = layerGroups.m3 ? layerGroups.m3.position.y : 0;
        var yV2 = layerGroups.via2 ? layerGroups.via2.position.y : 0;
        var yM2 = layerGroups.m2 ? layerGroups.m2.position.y : 0;
        var yV1 = layerGroups.via1 ? layerGroups.via1.position.y : 0;
        var yM1 = layerGroups.m1 ? layerGroups.m1.position.y : 0;
        particles.forEach(function (pt, idx) {
          pt.t = (pt.t + pt.speed * stepDt) % 1.0;
          if (pt.kind === 'fd_vdd_wire' && fullDieCurves.vdd[pt.lane]) {
            var c1 = fullDieCurves.vdd[pt.lane];
            var p1 = c1.getPoint(pt.t);
            var t1 = c1.getTangent(pt.t);
            pt.mesh.position.set(p1.x, p1.y + yBw, p1.z);
            pt.mesh.rotation.set(0, 0, Math.atan2(t1.y, t1.x) - Math.PI * 0.5);
            pt.mesh.visible = Boolean(layerGroups.bondwire && layerGroups.bondwire.visible);
          } else if (pt.kind === 'fd_vss_wire' && fullDieCurves.vss[pt.lane]) {
            var c2 = fullDieCurves.vss[pt.lane];
            var p2 = c2.getPoint(pt.t);
            var t2 = c2.getTangent(pt.t);
            pt.mesh.position.set(p2.x, p2.y + yBw, p2.z);
            pt.mesh.rotation.set(0, 0, Math.atan2(t2.y, t2.x) - Math.PI * 0.5);
            pt.mesh.visible = Boolean(layerGroups.bondwire && layerGroups.bondwire.visible);
          } else if (pt.kind === 'fd_neck') {
            pt.mesh.position.set(-60 + pt.t * 58, 37.6 + yM3, 0);
            pt.mesh.rotation.set(0, 0, -Math.PI * 0.5);
            pt.mesh.visible = Boolean(layerGroups.m3 && layerGroups.m3.visible);
          } else if (pt.kind === 'fd_m3_bypass') {
            pt.mesh.position.set(-48 + pt.t * 92, 37.6 + yM3, -24);
            pt.mesh.rotation.set(0, 0, -Math.PI * 0.5);
            pt.mesh.visible = Boolean(layerGroups.m3 && layerGroups.m3.visible);
          } else if (pt.kind === 'fd_via2') {
            var vx2 = idx % 2 === 0 ? -40 : 44;
            pt.mesh.position.set(vx2, (34.0 + yM3) - pt.t * ((34.0 + yM3) - (26.5 + yM2)), -24);
            pt.mesh.rotation.set(0, 0, Math.PI);
            pt.mesh.visible = Boolean(layerGroups.via2 && layerGroups.via2.visible);
            void yV2;
          } else if (pt.kind === 'fd_logic') {
            pt.mesh.position.set(-54 + pt.t * 98, 27.6 + yM2, -24);
            pt.mesh.rotation.set(0, 0, -Math.PI * 0.5);
            pt.mesh.visible = Boolean(layerGroups.m2 && layerGroups.m2.visible);
          } else if (pt.kind === 'fd_sram') {
            pt.mesh.position.set(-54 + pt.t * 98, 27.6 + yM2, 12);
            pt.mesh.rotation.set(0, 0, -Math.PI * 0.5);
            pt.mesh.visible = Boolean(layerGroups.m2 && layerGroups.m2.visible);
          } else if (pt.kind === 'fd_via1') {
            var vx1 = idx % 2 === 0 ? 44 : -12;
            pt.mesh.position.set(vx1, (24.5 + yM2) - pt.t * ((24.5 + yM2) - (17.5 + yM1)), 12);
            pt.mesh.rotation.set(0, 0, Math.PI);
            pt.mesh.visible = Boolean(layerGroups.via1 && layerGroups.via1.visible);
            void yV1;
          } else if (pt.kind === 'fd_return') {
            var rz = pt.t < 0.5 ? (-24 + (pt.t / 0.5) * 24) : (36 - ((pt.t - 0.5) / 0.5) * 36);
            pt.mesh.position.set(44, 18.6 + yM1, rz);
            pt.mesh.rotation.set(Math.PI * 0.5, 0, 0);
            pt.mesh.visible = Boolean(layerGroups.m1 && layerGroups.m1.visible);
          } else {
            pt.mesh.visible = false;
          }
        });
        return;
      }
      if (!flowGroup.visible) return;
      particles.forEach(function (pt, idx) {
        pt.t = (pt.t + pt.speed * stepDt) % 1.0;
        if (pt.kind === 'bondwire' && bondCurveRef && layerGroups.bondwire && layerGroups.bondwire.visible) {
          var bp = bondCurveRef.getPoint(pt.t);
          var bt = bondCurveRef.getTangent(pt.t);
          pt.mesh.position.set(bp.x, bp.y + layerGroups.bondwire.position.y, bp.z);
          pt.mesh.rotation.set(0, 0, Math.atan2(bt.y, bt.x) - Math.PI * 0.5);
          pt.mesh.scale.set(1, 1, 1);
          pt.mesh.visible = true;
        } else if (pt.kind === 'm3' && layerGroups.m3 && layerGroups.m3.visible) {
          pt.mesh.position.set(-72 + pt.t * 144, layerY('m3', state) + 0.5, pt.busZ);
          pt.mesh.rotation.set(0, 0, -Math.PI * 0.5);
          pt.mesh.scale.set(1, 1, 1);
          pt.mesh.visible = true;
        } else if (pt.kind === 'm2' && layerGroups.m2 && layerGroups.m2.visible) {
          var lx = -72 + pt.t * 144;
          var ax = Math.abs(lx);
          var inWall = ax >= pt.stepHalfW && ax <= pt.stepHalfW + pt.slopeW;
          var stepLift = ax < pt.stepHalfW ? pt.stepH : (inWall ? pt.stepH * (1 - (ax - pt.stepHalfW) / pt.slopeW) : 0);
          var slopeAng = inWall ? (lx < 0 ? 1 : -1) * Math.atan2(pt.stepH, pt.slopeW) : 0;
          pt.mesh.position.set(lx, layerY('m2', state) - 3.0 + stepLift, pt.busZ);
          pt.mesh.rotation.set(0, 0, slopeAng - Math.PI * 0.5);
          var pinch = inWall ? Math.max(0.45, pt.tStepFrac || 0.5) : 1.0;
          pt.mesh.scale.set(pinch, inWall ? 1.45 : 1.0, pinch);
          pt.mesh.visible = true;
        } else if (pt.kind === 'm1' && layerGroups.m1 && layerGroups.m1.visible) {
          pt.mesh.position.set(-72 + pt.t * 144, layerY('m1', state) + 0.5, pt.busZ);
          pt.mesh.rotation.set(0, 0, -Math.PI * 0.5);
          pt.mesh.scale.set(1, 1, 1);
          pt.mesh.visible = true;
        } else if (pt.kind === 'via_drop' && layerGroups.via2 && layerGroups.via2.visible) {
          var vx = pt.viaXs[idx % 2 === 0 ? 0 : pt.viaXs.length - 1];
          var yTop = layerY('m3', state);
          var yBot = layerY('m1', state);
          pt.mesh.position.set(vx, yTop - pt.t * (yTop - yBot), pt.busZ);
          pt.mesh.rotation.set(0, 0, Math.PI);
          pt.mesh.scale.set(1, 1, 1);
          pt.mesh.visible = true;
        } else {
          pt.mesh.visible = false;
        }
      });
    }

    function applyCam(state, cam) {
      var yaw = ((cam.yawDeg || 0) * Math.PI) / 180;
      var tilt = Math.max(0.5, Math.min(86, cam.tiltDeg != null ? cam.tiltDeg : 66));
      var tiltRad = (tilt * Math.PI) / 180;
      var dist = cam.dist || 310;
      var tx = (state.viewMode === 'macro' ? -18 : 0) - (cam.panX || 0);
      var ty = (state.viewMode === 'fulldie' ? 6 : 14) - (cam.panY || 0);
      var tz = state.viewMode === 'fulldie' ? 0 : -8;
      var sinY = Math.sin(yaw), cosY = Math.cos(yaw);
      var sinT = Math.sin(tiltRad), cosT = Math.cos(tiltRad);
      camera.up.set(-sinY * cosT, sinT, -cosY * cosT);
      camera.position.set(tx + sinT * sinY * dist, ty + cosT * dist, tz + sinT * cosY * dist);
      camera.lookAt(tx, ty, tz);
    }

    function buildKeyFor(state, metrics) {
      var sitesKey = Array.isArray(state.fullDieThinSites) ? state.fullDieThinSites.slice().sort().join(',') : (state.fullDieThinSite || 'none');
      return [
        state.viewMode || 'macro', sitesKey, state.highlightStageId || '', state.faMode || 'cad',
        Math.round(state.semPeelPct != null ? state.semPeelPct : 100),
        Math.round(state.semBlendPct || 0),
        state.exampleId, state.metalId,
        state.heatMode || 'j', state.faultType || 'none', state.dpaStage || 'intact',
        state.grainMode || 'poly', Math.round(state.emAgePct || 0),
        (metrics && metrics.linerShunted ? 1 : 0), (metrics && metrics.thermalRunaway ? 1 : 0),
        Math.round(state.stepCovPct), Math.round((metrics && metrics.effectiveVoidPct) || state.voidPct || 0),
        Math.round(state.stepAngleDeg || 78), Math.round(state.cutPct),
        state.viaCount, state.via2Count || 4, (state.metalWidthScale || 1).toFixed(2),
        Math.round(((metrics && metrics.jRatio) || 1) * 10),
        (Number(state.thickUm) || 0.9).toFixed(2)
      ].join('|');
    }

    function render(state, metrics, cam, dtSec) {
      var stepDt = (state.playing !== false) ? Math.min(0.08, Math.max(0, dtSec || 0.016)) : 0;
      applyCam(state, cam);

      if (state.splitCompare && root && root.CurrentDensity3dData) {
        var splitX = Math.max(40, Math.min(W - 40, Math.round(W * (state.splitPos != null ? state.splitPos : 0.5))));
        renderer.setScissorTest(true);

        // Left half: Trade-study metal comparison (or healthy conformal baseline when compareMetalId === 'baseline')
        var cmpId = state.compareMetalId || 'baseline';
        var baseState = cmpId === 'baseline'
          ? Object.assign({}, state, { stepCovPct: 86, stepAngleDeg: 52, voidPct: 0, emAgePct: 0, faultType: 'none' })
          : Object.assign({}, state, { metalId: cmpId });
        var baseMetrics = root.CurrentDensity3dData.computeMetrics(baseState);
        buildStack(baseState, baseMetrics);
        applyExplodeAndVis(baseState);
        updateParticles(baseState, 0);
        renderer.setViewport(0, 0, W, H);
        renderer.setScissor(0, 0, splitX, H);
        renderer.render(scene, camera);

        // Right half: Active state
        buildStack(state, metrics);
        applyExplodeAndVis(state);
        updateParticles(state, stepDt);
        renderer.setScissor(splitX, 0, W - splitX, H);
        renderer.render(scene, camera);

        renderer.setScissorTest(false);
        lastBuildKey = ''; // Force clean rebuild when exiting split mode
        return;
      }

      var key = buildKeyFor(state, metrics);
      if (key !== lastBuildKey) {
        lastBuildKey = key;
        buildStack(state, metrics);
      }
      applyExplodeAndVis(state);
      updateParticles(state, stepDt);
      renderer.setViewport(0, 0, W, H);
      renderer.render(scene, camera);
    }

    function projectWorld(wx, wy, wz, w, h) {
      var v = new THREE.Vector3(wx, wy, wz);
      v.project(camera);
      return { x: (v.x * 0.5 + 0.5) * (w || W), y: (-v.y * 0.5 + 0.5) * (h || H), z: v.z };
    }

    function getLabelAnchors(state) {
      if (state.viewMode === 'sem') {
        return [
          { id: 'sem_m3', text: 'M3 Bus Bar', x: -80, y: 26, z: 0 },
          { id: 'sem_step', text: 'Buried Oxide Step', x: -34, y: 22, z: -26 },
          { id: 'sem_via', text: 'W-Via Divot', x: 0, y: 24, z: -26 },
          { id: 'sem_m2', text: 'M2 Conformal Pinch', x: 24, y: 22, z: 26 },
          { id: 'sem_poly', text: 'Poly / CMOS Gate', x: 70, y: 18, z: -20 }
        ];
      }
      if (state.viewMode === 'fulldie') {
        var ly = function (id) { return layerGroups[id] ? layerGroups[id].position.y : 0; };
        return [
          { id: 'vdd_wire', text: 'VDD Au Wires (×3)', x: -96, y: 54 + ly('bondwire'), z: -22 },
          { id: 'pad_neck', text: 'M3 / Pad Neck', x: -44, y: 38 + ly('m3'), z: 0 },
          { id: 'trunk_step', text: 'M2 Conformal Step', x: -28, y: 29 + ly('m2'), z: -24 },
          { id: 'logic_m2', text: 'Logic M2 / Via 2', x: 18, y: 30 + ly('via2'), z: -24 },
          { id: 'sram_via', text: 'SRAM Via 1/2 (W)', x: 2, y: 22 + ly('via1'), z: 12 },
          { id: 'analog_bus', text: 'Analog / CMOS Wells', x: 10, y: 14 + ly('substrate'), z: 36 },
          { id: 'output_m1', text: 'M1 Return Bus', x: 44, y: 19 + ly('m1'), z: -12 },
          { id: 'vss_wire', text: 'VSS Wires (×3)', x: 96, y: 54 + ly('bondwire'), z: 22 }
        ];
      }
      var out = [
        { id: 'm3', text: 'M3 Power Bus', x: 76, y: layerY('m3', state), z: 8 },
        { id: 'via2', text: 'Via 2 (W-Plug)', x: 66, y: layerY('via2', state), z: 8 },
        { id: 'm2', text: 'M2 Step Wall (' + Math.round(state.stepCovPct) + '%)', x: -24, y: layerY('m2', state) + 4, z: 10 },
        { id: 'via1', text: 'Via 1 (TiN/W)', x: -66, y: layerY('via1', state), z: 8 },
        { id: 'm1', text: 'M1 Local Bus', x: 76, y: layerY('m1', state), z: 8 },
        { id: 'poly', text: 'Poly Gate / CMOS', x: -56, y: layerY('poly', state), z: 12 },
        { id: 'substrate', text: 'Si Bulk Substrate', x: 68, y: layerY('substrate', state), z: 12 }
      ];
      if (state.viewMode !== 'cross') {
        out.push({ id: 'bondwire', text: '1 mil Au Bond Wire', x: -94, y: layerY('bondwire', state) + 22, z: -8 });
        out.push({ id: 'pkg', text: 'Ag-Epoxy / Gold Floor', x: -102, y: layerY('pkg', state) + 4, z: 14 });
      }
      return out.filter(function (a) { return layerGroups[a.id] && layerGroups[a.id].visible; });
    }

    function hitTestAnchor(px, py, w, h, state) {
      var anchors = getLabelAnchors(state);
      var best = null;
      var bestD = 38;
      anchors.forEach(function (a) {
        if (a.id === 'pkg') return;
        var p = projectWorld(a.x, a.y, a.z, w, h);
        if (!p || p.z < -1 || p.z > 1) return;
        var d = Math.hypot(p.x - px, p.y - py);
        if (d < bestD) { bestD = d; best = a; }
      });
      return best;
    }

    function dispose() {
      clearGroup(stackRoot);
      clearGroup(flowGroup);
      matList.forEach(function (m) { if (m && m.dispose) m.dispose(); });
      texList.forEach(function (t) { if (t && t.dispose) t.dispose(); });
      [cerPBR, goldPBR, epoxyPBR].forEach(function (p) {
        if (p && p.map) p.map.dispose();
        if (p && p.bumpMap) p.bumpMap.dispose();
      });
      if (alGrainPBR) {
        if (alGrainPBR.bumpMap) alGrainPBR.bumpMap.dispose();
        if (alGrainPBR.normalMap) alGrainPBR.normalMap.dispose();
        if (alGrainPBR.roughnessMap) alGrainPBR.roughnessMap.dispose();
      }
      if (dieTopTex) dieTopTex.dispose();
      if (envRT) envRT.dispose();
      if (renderer && renderer.dispose) renderer.dispose();
    }

    return { render: render, projectWorld: projectWorld, getLabelAnchors: getLabelAnchors, hitTestAnchor: hitTestAnchor, dispose: dispose };
  }

  return { isSupported: isSupported, createRenderer: createRenderer, jToColor: jToColor, thermalToColor: thermalToColor, heatColor: heatColor };
}));
