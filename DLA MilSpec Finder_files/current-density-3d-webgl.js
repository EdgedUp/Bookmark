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

  function createMetalGrainBump() {
    var b = document.createElement('canvas'); b.width = 256; b.height = 256;
    var bg = b.getContext('2d');
    if (!bg) return null;
    var r = seededRand(404);
    bg.fillStyle = '#808080'; bg.fillRect(0, 0, 256, 256);
    // Polycrystalline sputtered grain cell patches
    for (var i = 0; i < 900; i += 1) {
      var x = r() * 256, y = r() * 256, w = 4 + r() * 14, h = 4 + r() * 14;
      var v = Math.floor(92 + r() * 72);
      bg.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.35)';
      bg.fillRect(x, y, w, h);
    }
    return makeCanvasTex(b, false, 2, 1);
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
    var grainBump = createMetalGrainBump();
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

    // Continuous conformal ribbon extruded along Z for realistic sloped oxide-step coverage!
    function buildConformalShape(xL, xR, stepHalfW, stepH, slopeW, tNom, tStep) {
      var s = new THREE.Shape();
      // Top surface left -> climb -> crown -> descend -> right
      s.moveTo(xL, tNom);
      s.lineTo(-stepHalfW - slopeW, tNom);
      s.lineTo(-stepHalfW, stepH + tNom);
      s.lineTo(stepHalfW, stepH + tNom);
      s.lineTo(stepHalfW + slopeW, tNom);
      s.lineTo(xR, tNom);
      // Bottom surface right -> descend -> inner crown -> climb -> left
      s.lineTo(xR, 0);
      s.lineTo(stepHalfW + slopeW - tStep * 0.15, 0);
      s.lineTo(stepHalfW - tStep * 0.15, stepH);
      s.lineTo(-stepHalfW + tStep * 0.15, stepH);
      s.lineTo(-stepHalfW - slopeW + tStep * 0.15, 0);
      s.lineTo(xL, 0);
      s.closePath();
      return s;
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
      function stMat(id, baseMetalness, isPeelable) {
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
        var mat = trackMat(new THREE.MeshStandardMaterial({
          color: heatMode === 'thermal' ? '#ffffff' : col,
          map: (heatMode === 'thermal' || hot) ? gradTex : null,
          bumpMap: grainBump || null,
          bumpScale: 0.18,
          emissive: isHl ? '#fde047' : col,
          emissiveIntensity: isHl ? 1.2 : (isDim ? 0.04 : (isDeg ? 0.88 : (hot ? 0.58 : (heatMode === 'thermal' ? 0.36 : 0.16)))),
          roughness: hot ? 0.22 : 0.28,
          metalness: heatMode === 'thermal' ? 0.32 : (baseMetalness != null ? baseMetalness : 0.84),
          transparent: isDim || (isPeelable && peel < 0.99),
          opacity: isDim ? 0.20 : (isPeelable ? peel : 1.0)
        }));
        if (isPeelable) fdPeelMats.push({ mat: mat, baseOp: isDim ? 0.20 : 1.0 });
        return mat;
      }

      // Distinct PBR materials for every IC layer
      var mCer = trackMat(new THREE.MeshStandardMaterial({ color: '#e5ddd0', map: cerPBR.map || null, bumpMap: cerPBR.bumpMap || null, bumpScale: 0.48, roughness: 0.86, metalness: 0.0 }));
      var mGold = trackMat(new THREE.MeshStandardMaterial({ color: '#ecd07c', map: goldPBR.map || null, bumpMap: goldPBR.bumpMap || null, bumpScale: 0.18, roughness: 0.20, metalness: 0.96 }));
      var mImc = trackMat(new THREE.MeshStandardMaterial({ color: '#b48a3e', roughness: 0.35, metalness: 0.82 }));
      var mEpoxy = trackMat(new THREE.MeshStandardMaterial({ color: '#c4cbd4', map: epoxyPBR.map || null, bumpMap: epoxyPBR.bumpMap || null, bumpScale: 0.55, roughness: 0.42, metalness: 0.56 }));
      var mSi = trackMat(new THREE.MeshStandardMaterial({ color: '#1b2434', bumpMap: grainBump || null, bumpScale: 0.28, roughness: 0.42, metalness: 0.48 }));
      var mWellN = trackMat(new THREE.MeshStandardMaterial({ color: '#1e40af', roughness: 0.50, metalness: 0.18 }));
      var mWellP = trackMat(new THREE.MeshStandardMaterial({ color: '#5b21b6', roughness: 0.50, metalness: 0.18 }));
      var mSti = trackMat(new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.52, metalness: 0.08 }));
      var mPoly = trackMat(new THREE.MeshStandardMaterial({ color: '#64748b', bumpMap: grainBump || null, bumpScale: 0.14, roughness: 0.38, metalness: 0.52 }));
      var mWPlug = trackMat(new THREE.MeshStandardMaterial({ color: '#94a3b8', bumpMap: grainBump || null, bumpScale: 0.12, roughness: 0.44, metalness: 0.80 }));
      var mBarrier = trackMat(new THREE.MeshStandardMaterial({ color: '#a87d3d', roughness: 0.26, metalness: 0.92 }));
      var mVoid = trackMat(new THREE.MeshStandardMaterial({ color: '#050811', roughness: 0.98, metalness: 0.02 }));
      var mOxideStep = trackMat(new THREE.MeshPhysicalMaterial({ color: '#4c617a', roughness: 0.38, metalness: 0.06, clearcoat: 0.38, transparent: true, opacity: Math.max(0.25, dieOp + 0.35) }));
      fdGlassMats.push({ mat: mOxideStep, scale: 1.0, minOp: 0.18 });

      function makeGlassMat(colHex, scale) {
        var gm = trackMat(new THREE.MeshPhysicalMaterial({
          color: colHex, roughness: 0.16, metalness: 0.0, clearcoat: 0.72,
          transparent: true, opacity: dieOp * scale, depthWrite: false
        }));
        fdGlassMats.push({ mat: gm, scale: scale, minOp: 0.0 });
        return gm;
      }
      var mIld0 = makeGlassMat('#60a5fa', 0.55);
      var mIld1 = makeGlassMat('#38bdf8', 0.50);
      var mIld2 = makeGlassMat('#7dd3fc', 0.48);
      var mPass = makeGlassMat('#93c5fd', 0.75);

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

      // 1. Si Bulk Substrate + Active CMOS N/P Wells + STI + Polysilicon Gates + W Contacts (Via 0)
      var gSub = new THREE.Group();
      layerGroups.substrate = gSub;
      stackRoot.add(gSub);
      box(gSub, dieW + 8, 2.8, dieD + 8, 0, 2.6, zMid, mEpoxy, true, true);
      box(gSub, dieW, 7.6, dieD, 0, 7.8, zMid, mSi, true, true);
      // N-Well / P-Well diffusions & STI oxide trenches sitting flush on Si top (y = 11.6)
      [-46, -16, 16, 46].forEach(function (wx, wi) {
        box(gSub, 22, 2.0, Math.max(8, dieD * 0.72), wx, 11.1, zMid, wi % 2 === 0 ? mWellN : mWellP, false, true);
        box(gSub, 4.0, 1.6, Math.max(8, dieD * 0.80), wx + 13.5, 11.3, zMid, mSti, false, true);
      });
      // Polysilicon MOSFET gate lines + Via 0 tungsten S/D contacts rising to M1 (y = 15.8)
      [-46, -16, 16, 46].forEach(function (gx) {
        box(gSub, 3.2, 1.6, Math.max(6, dieD * 0.66), gx, 12.6, zMid, mPoly, true, true);
        [-7, 7].forEach(function (off) {
          [-22, 10].forEach(function (cz) {
            if (cz > zFront - 4) return;
            var ct = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.25, 4.0, 10), mWPlug);
            ct.position.set(gx + off, 13.8, cz);
            gSub.add(ct);
          });
        });
      });

      // 2. Metal 1 (Local Interconnects) + ILD0 translucent glass slab (y = 15.8 .. 18.2)
      var gM1 = new THREE.Group();
      layerGroups.m1 = gM1;
      stackRoot.add(gM1);
      box(gM1, dieW - 2, 4.0, dieD - 2, 0, 13.8, zMid, mIld0, false, false);
      // Local M1 horizontal buses (Logic, SRAM, Analog) + right Output Driver M1 return rail
      if (-24 <= zFront - 4) box(gM1, 108, 2.2, 7.5, -4, 16.9, -24, mM1Bus, true, true);
      if (12 <= zFront - 4) box(gM1, 108, 2.2, 7.5, -4, 16.9, 12, mM1Bus, true, true);
      if (36 <= zFront - 4) box(gM1, 108, 2.2, 6.2, -4, 16.9, 36, mM1Bus, true, true);
      var outW = site === 'output_m1' ? Math.max(3.2, 7.6 * thinS) : 7.6;
      var outH = site === 'output_m1' ? Math.max(0.9, 2.4 * thinS) : 2.4;
      box(gM1, outW, outH, Math.min(dieD - 14, 78), 44, 17.0, Math.min(0, zFront - 40), mOutM1, true, true);
      // M1 feeder stubs out to right VSS pads
      padZs.forEach(function (pz) {
        if (pz > zFront - 4) return;
        box(gM1, 19, 2.0, 4.6, 54, 16.8, pz, mVssWire, true, true);
      });

      // 3. Via 1 Array (CVD W-Plugs) + ILD1 glass + Central Conformal Oxide Step (y = 18.2 .. 24.4)
      var gVia1 = new THREE.Group();
      layerGroups.via1 = gVia1;
      stackRoot.add(gVia1);
      box(gVia1, dieW - 2, 6.2, dieD - 2, 0, 21.3, zMid, mIld1, false, false);
      // Buried central SiO2 oxide step plateau pushing M2 upward
      box(gVia1, 34, 4.2, Math.min(dieD - 18, 72), -12, 20.3, Math.min(0, zFront - 38), mOxideStep, false, true);
      var viaXs = [];
      for (var vi = 0; vi < viaCount; vi += 1) {
        viaXs.push(-40 + (viaCount === 1 ? 40 : (vi * 84) / (viaCount - 1)));
      }
      var damagedViaIdx = (voidFrac >= 0.28 || site === 'sram_via') ? Math.floor(viaCount / 2) : -1;
      viaXs.forEach(function (vx, idx) {
        [-24, 12].forEach(function (vz) {
          if (vz > zFront - 4) return;
          var isDam = (idx === damagedViaIdx);
          var liner = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.1, 6.2, 12), mBarrier);
          liner.position.set(vx, 21.3, vz);
          gVia1.add(liner);
          var plug = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.55, 6.4, 12), isDam ? mVoid : mWPlug);
          plug.position.set(vx, 21.3, vz);
          plug.castShadow = true;
          gVia1.add(plug);
        });
      });

      // 4. Metal 2 Intermediate Routing (Conformal Step Wall over SiO2 Step!) (y = 24.4 .. 27.6)
      var gM2 = new THREE.Group();
      layerGroups.m2 = gM2;
      stackRoot.add(gM2);
      var stepH = 4.2;
      var slopeW = Math.max(1.0, stepH / Math.tan((angleDeg * Math.PI) / 180));
      var tNomM2 = 2.6;
      var tStepM2 = Math.max(0.55, tNomM2 * covFrac);
      var m2Shape = buildConformalShape(-46, 52, 17, stepH, slopeW, tNomM2, tStepM2);
      [-24, 12].forEach(function (mz, mi) {
        if (mz > zFront - 4) return;
        var bDepth = mi === 0 ? 10 : 9;
        var m2Geo = new THREE.ExtrudeGeometry(m2Shape, { depth: bDepth, bevelEnabled: false });
        var matUse = mi === 0 ? mLogicBus : mSramVia;
        var m2Mesh = new THREE.Mesh(m2Geo, matUse);
        m2Mesh.position.set(-12, 22.8, mz - bDepth * 0.5);
        m2Mesh.castShadow = true;
        m2Mesh.receiveShadow = true;
        gM2.add(m2Mesh);
      });
      if (36 <= zFront - 4) box(gM2, 98, 2.2, 6.2, 0, 25.5, 36, mAnalogBus, true, true);
      // Central M2 trunk bar explicitly showing conformal thinning at trunk_step
      var trH = site === 'trunk_step' ? Math.max(0.85, 2.8 * thinS) : 2.8;
      box(gM2, 11, trH, Math.min(dieD - 16, 72), -28, 25.8 + (trH - 2.8) * 0.4, Math.min(0, zFront - 38), mTrunk, true, true);

      // 5. Via 2 Array (CVD W-Plugs) + ILD2 translucent glass slab (y = 27.6 .. 33.8)
      var gVia2 = new THREE.Group();
      layerGroups.via2 = gVia2;
      stackRoot.add(gVia2);
      box(gVia2, dieW - 2, 6.2, dieD - 2, 0, 30.7, zMid, mIld2, false, false);
      viaXs.forEach(function (vx, idx) {
        [-24, 12].forEach(function (vz) {
          if (vz > zFront - 4) return;
          var isDam = (idx === damagedViaIdx && vz === 12);
          var liner2 = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.2, 6.2, 12), mBarrier);
          liner2.position.set(vx, 30.7, vz);
          gVia2.add(liner2);
          var plug2 = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.65, 6.4, 12), isDam ? mVoid : (vz === 12 ? mSramVia : mWPlug));
          plug2.position.set(vx, 30.7, vz);
          plug2.castShadow = true;
          gVia2.add(plug2);
        });
      });

      // 6. Metal 3 Global Power Distribution & Bond Pad Collector Ring (y = 33.8 .. 37.2)
      var gM3 = new THREE.Group();
      layerGroups.m3 = gM3;
      stackRoot.add(gM3);
      // Heavy VDD collector ring on left + VSS collector ring on right
      box(gM3, 12, 3.2, Math.min(dieD - 16, 62), -60, 35.4, Math.min(0, zFront - 33), mVddWire, true, true);
      box(gM3, 12, 3.2, Math.min(dieD - 16, 62), 60, 35.4, Math.min(0, zFront - 33), mVssWire, true, true);
      // Pad Entry Neck connecting left VDD ring to global M3 distribution trunk
      var pnH = site === 'pad_neck' ? Math.max(1.1, 3.2 * thinS) : 3.2;
      var pnW = site === 'pad_neck' ? Math.max(4.0, 10.0 * thinS) : 10.0;
      box(gM3, 28, pnH, pnW, -44, 35.4, 0, mPadNeck, true, true);
      // Global wide M3 redistribution runners
      [-24, 12].forEach(function (rz) {
        if (rz > zFront - 4) return;
        box(gM3, 98, 3.0, 8.5, -2, 35.4, rz, mM3Bus, true, true);
      });
      // Exposed Al bond pads at left VDD & right VSS
      padZs.forEach(function (pz) {
        if (pz > zFront - 4) return;
        box(gM3, 11, 1.4, 11, -62, 37.1, pz, mGold, false, true);
        box(gM3, 11, 1.4, 11, 62, 37.1, pz, mGold, false, true);
      });

      // 7. Passivation Blanket (Si3N4/SiO2) with Etched Open Bond Pad Windows (y = 37.2 .. 38.8)
      var gPass = new THREE.Group();
      layerGroups.passivation = gPass;
      stackRoot.add(gPass);
      // Central blanket leaving left/right pad columns clearly open
      box(gPass, dieW - 42, 1.5, dieD - 4, 0, 38.0, zMid, mPass, false, false);

      // 8. Thermosonic 1 mil Au Ball Bonds (nail-head + IMC collar) & Curved Wire Loops
      var gBw = new THREE.Group();
      layerGroups.bondwire = gBw;
      stackRoot.add(gBw);
      fullDieCurves = { vdd: [], vss: [] };
      padZs.forEach(function (pz) {
        if (pz > zFront - 4) return;
        // VDD wire IN (left package finger -> die pad)
        var vddCurve = new THREE.CubicBezierCurve3(
          new THREE.Vector3(-104, 21.4, pz),
          new THREE.Vector3(-94, 58, pz),
          new THREE.Vector3(-72, 54, pz),
          new THREE.Vector3(-62, 38.2, pz)
        );
        var wIn = new THREE.Mesh(new THREE.TubeGeometry(vddCurve, 28, 1.2, 10, false), mVddWire);
        wIn.castShadow = true;
        gBw.add(wIn);
        var bIn = new THREE.Mesh(new THREE.SphereGeometry(3.2, 14, 10), mGold);
        bIn.scale.set(1, 0.72, 1);
        bIn.position.set(-62, 38.0, pz);
        gBw.add(bIn);
        var imcIn = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.6, 0.6, 14), mImc);
        imcIn.position.set(-62, 37.3, pz);
        gBw.add(imcIn);
        var stIn = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.2, 0.9, 12), mGold);
        stIn.position.set(-104, 21.5, pz);
        gBw.add(stIn);
        fullDieCurves.vdd.push(vddCurve);

        // VSS wire OUT (right die pad -> right package finger)
        var vssCurve = new THREE.CubicBezierCurve3(
          new THREE.Vector3(62, 38.2, pz),
          new THREE.Vector3(72, 54, pz),
          new THREE.Vector3(94, 58, pz),
          new THREE.Vector3(104, 21.4, pz)
        );
        var wOut = new THREE.Mesh(new THREE.TubeGeometry(vssCurve, 28, 1.2, 10, false), mVssWire);
        wOut.castShadow = true;
        gBw.add(wOut);
        var bOut = new THREE.Mesh(new THREE.SphereGeometry(3.2, 14, 10), mGold);
        bOut.scale.set(1, 0.72, 1);
        bOut.position.set(62, 38.0, pz);
        gBw.add(bOut);
        var imcOut = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.6, 0.6, 14), mImc);
        imcOut.position.set(62, 37.3, pz);
        gBw.add(imcOut);
        var stOut = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.2, 0.9, 12), mGold);
        stOut.position.set(104, 21.5, pz);
        gBw.add(stOut);
        fullDieCurves.vss.push(vssCurve);
      });

      // Vertical dashed alignment guides shown when exploded!
      if (THREE.LineBasicMaterial && THREE.LineSegments && THREE.EdgesGeometry) {
        var guideMat = trackMat(new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45 }));
        viaXs.forEach(function (vx) {
          [-24, 12].forEach(function (vz) {
            if (vz > zFront - 4) return;
            var gGeo = new THREE.CylinderGeometry(0.18, 0.18, 92, 4);
            var gm = new THREE.Mesh(gGeo, trackMat(new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 0.9, transparent: true, opacity: 0.35 })));
            gm.position.set(vx, 34, vz);
            fdGuidesGroup.add(gm);
          });
        });
        void guideMat;
      }

      // Highlight pulsing beacon ring on active thinned site
      var sitePos = {
        pad_neck: [-44, 38.2, 0],
        trunk_step: [-28, 29.0, 0],
        logic_m2: [4, 28.5, -24],
        sram_via: [4, 30.5, 12],
        output_m1: [44, 19.2, 0]
      };
      fullDieBeacon = null;
      if (sitePos[site]) {
        var bCol = heatMode === 'thermal' ? '#fde047' : '#fb7185';
        var bMat = trackMat(new THREE.MeshStandardMaterial({ color: bCol, emissive: bCol, emissiveIntensity: 1.4, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.78, side: THREE.DoubleSide }));
        var ring = new THREE.Mesh(new THREE.TorusGeometry(11.5, 0.85, 10, 28), bMat);
        ring.rotation.x = Math.PI * 0.5;
        ring.position.set(sitePos[site][0], sitePos[site][1], sitePos[site][2]);
        gM3.add(ring);
        fullDieBeacon = ring;
      }

      // Dynamic EM cathode void notch when trunk_step or sram_via hits REJECT
      if ((site === 'trunk_step' || site === 'sram_via') && stageMap[site] && stageMap[site].status === 'REJECT') {
        var vxNotch = site === 'trunk_step' ? -33.5 : 2.0;
        var vyNotch = site === 'trunk_step' ? 26.2 : 27.6;
        var vzNotch = site === 'trunk_step' ? -12.0 : 12.0;
        box(gM2, 4.2, 3.2, 5.2, vxNotch, vyNotch, vzNotch, mVoid, false, false);
        var glowNotchMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fb7185', emissive: '#ef4444', emissiveIntensity: 1.5, transparent: true, opacity: 0.72 }));
        box(gM2, 5.2, 0.9, 6.2, vxNotch, vyNotch + 1.8, vzNotch, glowNotchMat, false, false);
      }

      // Glowing laser cross-section slicing frame + ΔT thermal outline strip synced to Cut slider
      if (state.cutPct != null && state.cutPct < 99) {
        var dTVal = (fd && fd.maxDT) || 10;
        var thermCol = heatColor(Math.max(0.18, dTVal / 85), 'thermal');
        var sPlaneMat = trackMat(new THREE.MeshStandardMaterial({ color: '#22d3ee', emissive: '#06b6d4', emissiveIntensity: 0.9, transparent: true, opacity: 0.12, side: THREE.DoubleSide }));
        var sPlane = new THREE.Mesh(new THREE.PlaneGeometry(dieW + 14, 44), sPlaneMat);
        sPlane.position.set(0, 22, zFront);
        gM3.add(sPlane);
        var sBarMat = trackMat(new THREE.MeshStandardMaterial({ color: '#67e8f9', emissive: '#22d3ee', emissiveIntensity: 1.5, roughness: 0.1 }));
        box(gM3, dieW + 16, 0.8, 0.8, 0, 44, zFront, sBarMat, false, false);
        box(gM3, dieW + 16, 0.8, 0.8, 0, 2, zFront, sBarMat, false, false);
        box(gM3, 0.8, 42, 0.8, -dieW * 0.5 - 7, 23, zFront, sBarMat, false, false);
        box(gM3, 0.8, 42, 0.8, dieW * 0.5 + 7, 23, zFront, sBarMat, false, false);
        // Subtle glowing ΔT thermal outline strip right along the active M2 cut face
        var tStripMat = trackMat(new THREE.MeshStandardMaterial({ color: thermCol, emissive: thermCol, emissiveIntensity: 1.4, transparent: true, opacity: 0.85 }));
        box(gM3, dieW - 4, 1.3, 1.1, 0, 25.8, zFront + 0.4, tStripMat, false, false);
      }

      // Animated Bottleneck-Aware Current Streamlines (speed & compression scale directly with J/J_limit!)
      function spawnFd(kind, count, colorHex, speedMul, radius, lane, scaleY) {
        var pg = new THREE.CylinderGeometry(radius * 0.42, radius * 1.15, 4.8 * (scaleY || 1), 8);
        var pm = trackMat(new THREE.MeshStandardMaterial({ color: '#000000', emissive: colorHex, emissiveIntensity: 1.85, roughness: 0.18 }));
        for (var pi = 0; pi < count; pi += 1) {
          var mesh = new THREE.Mesh(pg, pm);
          flowGroup.add(mesh);
          particles.push({ mesh: mesh, kind: kind, t: pi / Math.max(1, count), speed: 0.28 * speedMul, lane: lane || 0 });
        }
      }
      var rWireIn = stRatio('vdd_wire'), rNeck = stRatio('pad_neck'), rLogic = stRatio('logic_m2'), rSram = stRatio('sram_via'), rRet = stRatio('output_m1'), rWireOut = stRatio('vss_wire');
      [0, 1, 2].forEach(function (wi) {
        spawnFd('fd_vdd_wire', 4, heatColor(rWireIn, heatMode), 0.58 + rWireIn * 0.35, 1.05, wi, 0.9);
        spawnFd('fd_vss_wire', 4, heatColor(rWireOut, heatMode), 0.58 + rWireOut * 0.35, 1.05, wi, 0.9);
      });
      spawnFd('fd_neck', Math.max(5, Math.round(shareM3 * 0.18 + rNeck * 2)), heatColor(rNeck, heatMode), 0.85 + rNeck * 0.55, rNeck > 1.0 ? 1.4 : 1.15, 0, rNeck > 1.0 ? 1.3 : 1.0);
      spawnFd('fd_via2', 5, heatColor(rSram, heatMode), 0.85 + voidFrac * 0.9, 1.05, 0, 1.1);
      spawnFd('fd_logic', Math.max(5, Math.round(shareM2 * 0.22 + rLogic * 2)), heatColor(rLogic, heatMode), 0.75 + rLogic * 0.45, 1.15, 0, rLogic > 1.0 ? 1.25 : 1.0);
      spawnFd('fd_sram', Math.max(5, Math.round(4 + rSram * 2)), heatColor(rSram, heatMode), 0.75 + rSram * 0.45, 1.15, 0, rSram > 1.0 ? 1.25 : 1.0);
      spawnFd('fd_via1', 5, heatColor(rRet, heatMode), 0.85 + voidFrac * 0.9, 1.05, 0, 1.1);
      spawnFd('fd_return', Math.max(5, Math.round(shareM1 * 0.20 + rRet * 2)), heatColor(rRet, heatMode), 0.80 + rRet * 0.45, 1.2, 0, rRet > 1.0 ? 1.25 : 1.0);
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

      var stepCov = Math.max(0.10, Math.min(1.0, (state.stepCovPct != null ? state.stepCovPct : 36) / 100));
      var effVoidPct = (metrics && metrics.effectiveVoidPct != null) ? metrics.effectiveVoidPct : (state.voidPct || 0);
      var voidFrac = Math.max(0, Math.min(0.92, effVoidPct / 100));
      var angleDeg = Math.max(42, Math.min(88, Number(state.stepAngleDeg) || 78));
      var stepH = 11.0;
      var slopeW = Math.max(1.4, stepH / Math.tan((angleDeg * Math.PI) / 180));
      var stepHalfW = 24;
      var tNom = Math.max(4.4, Math.min(8.2, (Number(state.thickUm) || 0.9) * 6.0));
      var tStep = Math.max(0.85, tNom * stepCov);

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
      var mM1 = trackMat(new THREE.MeshStandardMaterial({ map: m1HeatTex || null, bumpMap: grainBump || null, bumpScale: 0.22, color: '#ffffff', emissive: heatMode === 'thermal' ? cMid : '#000000', emissiveIntensity: heatMode === 'thermal' ? 0.26 : 0, roughness: 0.30, metalness: 0.64 }));
      var mM2Flat = trackMat(new THREE.MeshStandardMaterial({ map: m2HeatTex || null, bumpMap: grainBump || null, bumpScale: 0.24, color: heatMode === 'thermal' ? '#ffffff' : mColor, emissive: heatMode === 'thermal' ? cHot : cHot, emissiveIntensity: heatMode === 'thermal' ? 0.32 : 0.11, roughness: 0.26, metalness: heatMode === 'thermal' ? 0.26 : 0.72 }));
      var mM2Hot = trackMat(new THREE.MeshStandardMaterial({
        color: cHot,
        bumpMap: grainBump || null,
        bumpScale: 0.18,
        emissive: cHot,
        emissiveIntensity: (jRatio > 1.05 || heatMode === 'thermal') ? 0.68 : 0.22,
        roughness: 0.24,
        metalness: heatMode === 'thermal' ? 0.18 : 0.62
      }));
      var mM3 = trackMat(new THREE.MeshStandardMaterial({ map: m3HeatTex || null, bumpMap: grainBump || null, bumpScale: 0.22, color: '#ffffff', emissive: heatMode === 'thermal' ? cLow : '#000000', emissiveIntensity: heatMode === 'thermal' ? 0.22 : 0, roughness: 0.28, metalness: 0.66 }));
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

      // 3. Poly Gate electrodes, thin gate oxide & W contact plugs dropping from M1 into wells
      var gPoly = addLayerGroup('poly');
      [-56, 56].forEach(function (gx) {
        box(gPoly, 10, 3.6, Math.min(depthZ, 22), gx, 1.5, zFront - Math.min(depthZ, 22) * 0.5 + 0.1, mPoly, true, true);
        box(gPoly, 1.8, 3.0, Math.min(depthZ, 22), gx - 5.9, 1.2, zFront - Math.min(depthZ, 22) * 0.5 + 0.1, mOxide, false, false);
        box(gPoly, 1.8, 3.0, Math.min(depthZ, 22), gx + 5.9, 1.2, zFront - Math.min(depthZ, 22) * 0.5 + 0.1, mOxide, false, false);
        [-11, 11].forEach(function (off) {
          var ct = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.6, 11.5, 12), mVia);
          ct.position.set(gx + off, 6.2, zFront - 10);
          gPoly.add(ct);
        });
      });

      // 4. Subtle ILD0 dielectric hint
      var gIld0 = addLayerGroup('ild0');
      box(gIld0, widthX, 8.0, depthZ * 0.94, 0, 0, zCenter - 1, mIld, false, false);

      // 5. Metal 1 (local interconnect bus — parallel shunt path)
      var gM1 = addLayerGroup('m1');
      var busZ = zFront - 11;
      var busDepth = Math.min(depthZ, 24);
      box(gM1, widthX - 10, 4.8, busDepth, 0, 0, busZ, mM1, true, true);
      box(gM1, widthX - 10, 0.9, busDepth + 0.3, 0, -2.7, busZ, mBarrier, false, false);

      // 6. Via 1 array (tapered W-plugs with TiN liner collar + optional keyhole void + hillock short!)
      var gVia1 = addLayerGroup('via1');
      var viaXs = [];
      for (var vi = 0; vi < viaCount; vi += 1) {
        viaXs.push(-66 + (viaCount === 1 ? 66 : (vi * 132) / (viaCount - 1)));
      }
      var damagedViaIdx = (voidFrac >= 0.30 || faultType === 'keyhole_via') ? Math.floor(viaCount / 2) : -1;
      viaXs.forEach(function (vx, idx) {
        var onStep = Math.abs(vx) < stepHalfW - 2;
        var vH = onStep ? 18.0 : 12.5;
        var vY = onStep ? 4.2 : -0.5;
        var isDamaged = idx === damagedViaIdx;
        var liner = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 3.7, vH, 16), mBarrier);
        liner.position.set(vx, vY, busZ);
        gVia1.add(liner);
        var plug = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.0, vH + 0.2, 16), isDamaged ? mVoid : mVia);
        plug.position.set(vx, vY, busZ);
        plug.castShadow = true;
        gVia1.add(plug);
        if (isDamaged) {
          var kh = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.0, vH * 0.65, 12), mVoid);
          kh.position.set(vx, vY + 1.5, busZ + 2.8);
          gVia1.add(kh);
        }
      });

      // Inter-layer hillock / extrusion short filament bridging M2 down to M1
      if (faultType === 'interlayer_short') {
        var shortMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fb7185', emissive: '#fb7185', emissiveIntensity: 0.95, roughness: 0.25, metalness: 0.5 }));
        var hillock = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 1.6, 13.0, 12), shortMat);
        hillock.position.set(-42, -1.5, busZ + 5.0);
        hillock.rotation.z = 0.22;
        gVia1.add(hillock);
      }

      // 7. Metal 2 Architecture: Subtractive Al (Conformal Step) vs. Dual-Damascene Cu (Planarized Trench + U-Shaped Barrier + SiCN Cap)
      var gM2 = addLayerGroup('m2');
      var isDamascene = metrics && metrics.metal && metrics.metal.arch === 'damascene';
      var isShunted = Boolean(metrics && metrics.linerShunted);
      var isRunaway = Boolean(metrics && metrics.thermalRunaway);

      if (isDamascene) {
        // Planarized Cu trench with subtle CMP dishing + U-shaped TaN/Ta barrier liner + SiCN dielectric cap
        var trenchW = widthX - 10;
        var trenchH = Math.max(5.5, tNom + 2.2);
        // U-shaped TaN/Ta barrier liner (bottom + left/right walls)
        var uMat = isShunted ? trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#fb923c', emissiveIntensity: 1.2, roughness: 0.25, metalness: 0.7 })) : mBarrier;
        box(gM2, trenchW, 1.2, busDepth + 0.6, 0, -4.5, busZ, uMat, false, true);
        box(gM2, 1.4, trenchH, busDepth + 0.6, -trenchW * 0.5 + 0.7, -4.5 + trenchH * 0.5, busZ, uMat, false, true);
        box(gM2, 1.4, trenchH, busDepth + 0.6, trenchW * 0.5 - 0.7, -4.5 + trenchH * 0.5, busZ, uMat, false, true);
        // Cu bulk fill with subtle recessed CMP dishing dip at center
        box(gM2, trenchW - 2.8, trenchH - 1.2, busDepth, 0, -3.9 + (trenchH - 1.2) * 0.5, busZ, mM2Flat, true, true);
        // Subtle SiCN dielectric cap on top
        var mSiCN = trackMat(new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.22, metalness: 0.05, transparent: true, opacity: 0.34, clearcoat: 0.6 }));
        box(gM2, trenchW + 2, 0.9, busDepth + 0.8, 0, -3.9 + trenchH - 0.4, busZ, mSiCN, false, false);
        // Highlighted CMP dishing / crowding center zone
        var dishHot = new THREE.Mesh(new THREE.BoxGeometry(stepHalfW * 2.1, 1.6, busDepth + 0.5), mM2Hot);
        dishHot.position.set(0, -4.2 + trenchH - 1.4, busZ);
        gM2.add(dishHot);
      } else {
        // Subtractive Al/Au: Continuous conformal ribbon over sloped SiO2 step + top TiN ARC cap
        var m2Shape = buildConformalShape(-widthX * 0.5 + 5, widthX * 0.5 - 5, stepHalfW, stepH, slopeW, tNom, tStep);
        var m2Geo = new THREE.ExtrudeGeometry(m2Shape, { depth: busDepth, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.15, bevelSegments: 1 });
        var m2Mesh = new THREE.Mesh(m2Geo, mM2Flat);
        m2Mesh.position.set(0, -6.5, busZ - busDepth * 0.5);
        m2Mesh.castShadow = true;
        m2Mesh.receiveShadow = true;
        gM2.add(m2Mesh);

        // Glowing TiN/TaN barrier liner under M2 when shunted!
        if (isShunted) {
          var lShuntMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#fb923c', emissiveIntensity: 1.35, roughness: 0.25, metalness: 0.6 }));
          box(gM2, widthX - 10, 1.1, busDepth + 0.8, 0, -6.8, busZ, lShuntMat, false, false);
        }

        // Highlighted thinned step-wall hotspots (color-coded by peak J or ΔT!)
        [-1, 1].forEach(function (side) {
          var wx = side * (stepHalfW + slopeW * 0.5);
          var wBar = new THREE.Mesh(new THREE.BoxGeometry(Math.max(1.2, tStep * 1.15), stepH + tNom * 0.55, busDepth + 0.6), mM2Hot);
          wBar.position.set(wx, -6.5 + (stepH + tNom) * 0.45, busZ);
          wBar.rotation.z = side * (Math.PI * 0.5 - (angleDeg * Math.PI) / 180);
          gM2.add(wBar);
        });
      }

      // Micro-crack / Korhonen EM drift void carved on cathode side of step
      if (voidFrac > 0.06) {
        var vLen = 2.6 + voidFrac * 10.5;
        var vX = faultType === 'em_drift' ? stepHalfW + slopeW * 0.2 : -stepHalfW - slopeW * 0.4;
        box(gM2, vLen, Math.max(2.4, tNom * 0.78), busDepth * 0.78, vX, isDamascene ? -1.8 : -3.0, busZ + busDepth * 0.2, mVoid, false, false);
      }

      // Korhonen anode-side hillock extrusion growing as EM evolves
      if ((state.emAgePct || 0) >= 35 || isShunted) {
        var hScale = Math.min(1.6, 0.35 + ((state.emAgePct || 0) / 100) * 1.1);
        var hillMat = trackMat(new THREE.MeshStandardMaterial({ color: isRunaway ? '#fef08a' : '#cbd5e1', emissive: isRunaway ? '#ef4444' : '#f97316', emissiveIntensity: isRunaway ? 1.4 : 0.35, roughness: 0.32, metalness: 0.75 }));
        var hBump = new THREE.Mesh(new THREE.SphereGeometry(2.6 * hScale, 12, 10), hillMat);
        hBump.position.set(stepHalfW + slopeW + 10, isDamascene ? 4.2 : 1.5, busZ + busDepth * 0.28);
        gM2.add(hBump);
      }

      // Thermal runaway / fusing glow halo when T_max >= T_melt
      if (isRunaway) {
        var fuseMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ff3b30', emissive: '#ff3b30', emissiveIntensity: 1.5, transparent: true, opacity: 0.34 }));
        var fuseAura = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), fuseMat);
        fuseAura.position.set(-stepHalfW - slopeW * 0.3, isDamascene ? 0 : 2.5, busZ);
        gM2.add(fuseAura);
      }

      // 8. Via 2 array (W-plugs bridging M2 <-> M3)
      var gVia2 = addLayerGroup('via2');
      viaXs.forEach(function (vx, idx) {
        var onStep = Math.abs(vx) < stepHalfW - 2;
        var v2H = onStep ? 9.5 : 17.5;
        var v2Y = onStep ? 5.2 : 0.2;
        var isDamaged = idx === damagedViaIdx;
        var l2 = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.0, v2H, 16), mBarrier);
        l2.position.set(vx, v2Y, busZ);
        gVia2.add(l2);
        var p2 = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.3, v2H + 0.2, 16), isDamaged ? mVoid : mVia);
        p2.position.set(vx, v2Y, busZ);
        p2.castShadow = true;
        gVia2.add(p2);
      });

      // Subtle vertical Ga+ FIB milling curtain when in FIB/SEM prep mode
      if (isFib) {
        var fibMat = trackMat(new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 1.1, transparent: true, opacity: 0.16, side: THREE.DoubleSide }));
        var fibPlane = new THREE.Mesh(new THREE.PlaneGeometry(widthX * 0.9, 108), fibMat);
        fibPlane.position.set(0, 14, zFront + 1.0);
        gVia2.add(fibPlane);
      }

      // 9. Metal 3 (thick global top power / bond-pad bus)
      var gM3 = addLayerGroup('m3');
      box(gM3, widthX - 10, 7.6, Math.min(depthZ, 30), 0, 0, busZ, mM3, true, true);
      box(gM3, 30, 1.4, Math.min(depthZ, 26), -62, 4.4, busZ, mVia, false, true);

      // 10. Passivation Overcoat (plus top die surface behind cutaway in macro mode!)
      var gPass = addLayerGroup('passivation');
      if (isMacro && depthZ > 36) {
        box(gPass, widthX, 1.4, depthZ - 28, 0, 0.5, zBack + (depthZ - 28) * 0.5, mDieSurf, false, true);
      }
      box(gPass, widthX - 42, 3.2, Math.min(depthZ, 30), 19, 0.6, busZ, mPass, false, false);

      // 11. REAL 3D GOLD BOND WIRE + BALL BOND + CAPILLARY COLLAR + HAZ NECK (macro view!)
      var gBw = addLayerGroup('bondwire');
      if (isMacro) {
        var ball = new THREE.Mesh(new THREE.SphereGeometry(5.6, 22, 14), mAuWire);
        ball.scale.set(1.0, 0.72, 1.0);
        ball.position.set(-62, -3.2, busZ);
        ball.castShadow = true;
        gBw.add(ball);
        var col = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.55, 10, 20), mGold);
        col.rotation.x = Math.PI * 0.5;
        col.position.set(-62, -1.2, busZ);
        gBw.add(col);
        bondCurveRef = new THREE.CubicBezierCurve3(
          new THREE.Vector3(-116, -22.1, -12),
          new THREE.Vector3(-108, 30, -12),
          new THREE.Vector3(-72, 26, busZ),
          new THREE.Vector3(-62, -0.4, busZ)
        );
        var wireMesh = new THREE.Mesh(new THREE.TubeGeometry(bondCurveRef, 36, 1.85, 12, false), mAuWire);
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
      return [
        state.viewMode || 'macro', state.fullDieThinSite || 'none', state.highlightStageId || '',
        Math.round(state.semPeelPct != null ? state.semPeelPct : 100),
        Math.round(state.semBlendPct || 0),
        state.exampleId, state.metalId,
        state.heatMode || 'j', state.faultType || 'none', state.dpaStage || 'intact',
        state.grainMode || 'poly', Math.round(state.emAgePct || 0),
        (metrics && metrics.linerShunted ? 1 : 0), (metrics && metrics.thermalRunaway ? 1 : 0),
        Math.round(state.stepCovPct), Math.round((metrics && metrics.effectiveVoidPct) || state.voidPct || 0),
        Math.round(state.stepAngleDeg || 78), Math.round(state.cutPct),
        state.viaCount, Math.round(((metrics && metrics.jRatio) || 1) * 10),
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
      if (grainBump) grainBump.dispose();
      if (dieTopTex) dieTopTex.dispose();
      if (envRT) envRT.dispose();
      if (renderer && renderer.dispose) renderer.dispose();
    }

    return { render: render, projectWorld: projectWorld, getLabelAnchors: getLabelAnchors, hitTestAnchor: hitTestAnchor, dispose: dispose };
  }

  return { isSupported: isSupported, createRenderer: createRenderer, jToColor: jToColor, thermalToColor: thermalToColor, heatColor: heatColor };
}));
