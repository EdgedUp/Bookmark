/*
 * Live 3D Current Density, Step Coverage & DPA Cross-Section WebGL Renderer.
 * Reuses offline precap-3d-webgl-vendor.js (THREE_PRECAP). Zero external CDNs.
 * Pure UMD module, 100% file:// compatible.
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
    if (ratio <= 0.85) return '#38bdf8'; // safe cyan
    if (ratio <= 1.15) return '#34d399'; // nominal green
    if (ratio <= 1.65) return '#fbbf24'; // marginal amber
    return '#fb7185';                    // critical red
  }

  function makeEnv(renderer) {
    if (!THREE.PMREMGenerator) return null;
    try {
      var es = new THREE.Scene();
      es.background = new THREE.Color('#161b24');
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
      panel(28, 28, '#f8fafc', 1.8, [0, 14, 0]);
      panel(10, 12, '#dbeafe', 1.2, [14, 6, 8]);
      panel(10, 12, '#fef3c7', 1.1, [-14, 6, -8]);
      var pmrem = new THREE.PMREMGenerator(renderer);
      var rt = pmrem.fromScene(es, 0.04);
      pmrem.dispose();
      disp.forEach(function (d) { d.dispose(); });
      return rt;
    } catch (_e) {
      return null;
    }
  }

  function createRenderer(canvas) {
    if (!isSupported() || !canvas) return null;
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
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
      renderer.toneMappingExposure = 1.02;
    }
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

    var scene = new THREE.Scene();
    scene.background = new THREE.Color('#070d18');
    var envRT = makeEnv(renderer);
    if (envRT) scene.environment = envRT.texture;
    if ('environmentIntensity' in scene) scene.environmentIntensity = 0.52;

    var camera = new THREE.PerspectiveCamera(34, W / H, 1, 1800);
    var amb = new THREE.AmbientLight('#dbeafe', 0.42);
    scene.add(amb);
    var hemi = new THREE.HemisphereLight('#f1f5f9', '#0f172a', 0.5);
    scene.add(hemi);
    var key = new THREE.DirectionalLight('#fffaf0', 1.9);
    key.position.set(140, 210, 130);
    key.castShadow = true;
    key.shadow.mapSize.width = 1024;
    key.shadow.mapSize.height = 1024;
    scene.add(key);
    var rim = new THREE.PointLight('#38bdf8', 1800, 480, 1.8);
    rim.position.set(-140, 90, -110);
    scene.add(rim);

    // Layer groups mapped by layer id so visibility & explode sliders work instantaneously
    var layerGroups = Object.create(null);
    var layerOrder = ['substrate', 'sti', 'poly', 'ild0', 'm1', 'via1', 'm2', 'via2', 'm3', 'passivation'];
    var baseY = {
      substrate: -24,
      sti: -10,
      poly: -5,
      ild0: -1,
      m1: 6,
      via1: 14,
      m2: 24,
      via2: 33,
      m3: 42,
      passivation: 51
    };
    var stackRoot = new THREE.Group();
    scene.add(stackRoot);
    var flowGroup = new THREE.Group();
    scene.add(flowGroup);

    var particles = [];
    var lastBuildKey = '';
    var matList = [];

    function trackMat(m) { matList.push(m); return m; }
    function clearGroup(g) {
      while (g.children.length > 0) {
        var c = g.children[0];
        clearGroup(c);
        if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
        if (c.userData && c.userData._ownMat && c.material && typeof c.material.dispose === 'function') c.material.dispose();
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

    function makeBox(parent, sx, sy, sz, x, y, z, mat, cast, recv) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = Boolean(cast);
      mesh.receiveShadow = recv !== false;
      parent.add(mesh);
      return mesh;
    }

    function buildStack(state, metrics) {
      clearGroup(stackRoot);
      clearGroup(flowGroup);
      particles = [];
      matList.forEach(function (m) { if (m && m.dispose) m.dispose(); });
      matList = [];

      var cutFrac = Math.max(0.18, Math.min(1.0, (state.cutPct != null ? state.cutPct : 100) / 100));
      var depthZ = 110 * cutFrac;
      var zCenter = -55 + depthZ * 0.5;
      var widthX = 160;
      var stepCov = Math.max(0.08, Math.min(1.0, (state.stepCovPct != null ? state.stepCovPct : 60) / 100));
      var voidFrac = Math.max(0, Math.min(0.88, (state.voidPct || 0) / 100));
      var metalColor = (metrics && metrics.metal && metrics.metal.color) || '#cbd5e1';
      var jRatio = (metrics && metrics.jRatio) || 0.8;
      var shareM3 = (metrics && metrics.shareM3) || 40;
      var shareM2 = (metrics && metrics.shareM2) || 30;
      var shareM1 = (metrics && metrics.shareM1) || 30;
      var viaCount = Math.max(1, Math.min(6, Math.round(state.viaCount || 3)));

      var mSub = trackMat(new THREE.MeshStandardMaterial({ color: '#2b3648', roughness: 0.72, metalness: 0.25 }));
      var mSti = trackMat(new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.65, metalness: 0.05 }));
      var mPoly = trackMat(new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.45, metalness: 0.45 }));
      var mIld = trackMat(new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.22, metalness: 0.0, transparent: true, opacity: 0.17 }));
      var mPass = trackMat(new THREE.MeshPhysicalMaterial({ color: '#7dd3fc', roughness: 0.18, metalness: 0.0, transparent: true, opacity: 0.22 }));
      var mVia = trackMat(new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.32, metalness: 0.88 }));
      var mVoid = trackMat(new THREE.MeshStandardMaterial({ color: '#0b101b', roughness: 0.92, metalness: 0.1 }));

      var mM1 = trackMat(new THREE.MeshStandardMaterial({ color: jToColor(jRatio * (shareM1 / 33)), roughness: 0.38, metalness: 0.78 }));
      var mM2Base = trackMat(new THREE.MeshStandardMaterial({ color: metalColor, roughness: 0.34, metalness: 0.85 }));
      var mM2Hot = trackMat(new THREE.MeshStandardMaterial({
        color: jToColor(jRatio),
        emissive: jToColor(jRatio),
        emissiveIntensity: jRatio > 1.2 ? 0.52 : 0.16,
        roughness: 0.32,
        metalness: 0.7
      }));
      var mM3 = trackMat(new THREE.MeshStandardMaterial({ color: jToColor(jRatio * (shareM3 / 45)), roughness: 0.32, metalness: 0.82 }));
      var mCutGlow = trackMat(new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#38bdf8', emissiveIntensity: 0.6, transparent: true, opacity: 0.08 }));

      // 0. Si Substrate bulk
      var gSub = addLayerGroup('substrate');
      makeBox(gSub, widthX, 14, depthZ, 0, 0, zCenter, mSub, false, true);

      // 1. STI / Field oxide with prominent central step topography
      var gSti = addLayerGroup('sti');
      makeBox(gSti, widthX, 4.5, depthZ, 0, 0, zCenter, mSti, true, true);
      // Steep oxide step pedestal driving TM 2018 step coverage thinning in M2
      makeBox(gSti, 52, 8.5, depthZ * 0.98, 0, 6.2, zCenter, mSti, true, true);

      // 2. Poly gate fingers + contact dots
      var gPoly = addLayerGroup('poly');
      [-52, -16, 16, 52].forEach(function (px) {
        makeBox(gPoly, 8, 3.0, depthZ * 0.92, px, 0, zCenter, mPoly, true, true);
      });

      // 3. ILD0 translucent dielectric
      var gIld0 = addLayerGroup('ild0');
      makeBox(gIld0, widthX, 7.0, depthZ, 0, 0, zCenter, mIld, false, false);

      // 4. Metal 1 (local interconnect bus — parallel path for rerouted current)
      var gM1 = addLayerGroup('m1');
      makeBox(gM1, widthX - 8, 4.8, Math.min(depthZ, 38), 0, 0, Math.min(zCenter, -16), mM1, true, true);

      // 5. Via 1 array (W-plugs bridging M1 <-> M2)
      var gVia1 = addLayerGroup('via1');
      var viaXs = [];
      for (var vi = 0; vi < viaCount; vi += 1) {
        viaXs.push(-58 + (viaCount === 1 ? 58 : (vi * 116) / (viaCount - 1)));
      }
      viaXs.forEach(function (vx, idx) {
        var isDamaged = voidFrac >= 0.30 && idx === Math.floor(viaCount / 2);
        var cyl = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.6, 13.5, 16), isDamaged ? mVoid : mVia);
        cyl.position.set(vx, 0, -16);
        cyl.castShadow = true;
        gVia1.add(cyl);
      });

      // 6. Metal 2 (target bus with live step-coverage thinning & void/notch!)
      var gM2 = addLayerGroup('m2');
      var busZ = Math.min(zCenter, -16);
      var busW = Math.min(depthZ, 34);
      // Left flat section (nominal thickness)
      makeBox(gM2, 50, 6.2, busW, -51, -2.5, busZ, mM2Base, true, true);
      // Right flat section (nominal thickness)
      makeBox(gM2, 50, 6.2, busW, 51, -2.5, busZ, mM2Base, true, true);
      // Raised flat crown over oxide step
      makeBox(gM2, 48, 6.0, busW, 0, 4.2, busZ, mM2Base, true, true);
      // THINNED STEP WALLS (left & right vertical climbs — directly scaled by stepCov!)
      var wallThick = Math.max(0.85, 6.2 * stepCov);
      makeBox(gM2, wallThick, 12.8, busW * (1 - voidFrac * 0.45), -25.5, 0.9, busZ, mM2Hot, true, true);
      makeBox(gM2, wallThick, 12.8, busW * (1 - voidFrac * 0.45), 25.5, 0.9, busZ, mM2Hot, true, true);
      // Visible void / etch notch carved on step wall or Cu barrier bottom
      if (voidFrac > 0.05) {
        makeBox(gM2, 3.2 + voidFrac * 8, 5.2 + voidFrac * 3.5, busW * 0.62, -25.5, 0.8, busZ + busW * 0.25, mVoid, false, false);
      }

      // 7. Via 2 array (W-plugs bridging M2 <-> M3)
      var gVia2 = addLayerGroup('via2');
      viaXs.forEach(function (vx) {
        var cyl2 = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.0, 13.5, 16), mVia);
        cyl2.position.set(vx, 0, -16);
        cyl2.castShadow = true;
        gVia2.add(cyl2);
      });

      // 8. Metal 3 (thick global top power / bond-pad layer)
      var gM3 = addLayerGroup('m3');
      makeBox(gM3, widthX - 10, 8.2, Math.min(depthZ, 44), 0, 0, Math.min(zCenter, -16), mM3, true, true);
      // Subtle bond-pad landing square on left end of M3
      makeBox(gM3, 30, 1.4, Math.min(depthZ, 30), -58, 4.6, Math.min(zCenter, -16), mVia, false, true);

      // 9. Translucent Passivation overcoat
      var gPass = addLayerGroup('passivation');
      makeBox(gPass, widthX, 4.5, depthZ, 0, 0, zCenter, mPass, false, false);

      // Subtle glowing DPA cross-section plane rim when cut < 98%
      if (cutFrac < 0.98) {
        var cutFrame = new THREE.Mesh(new THREE.PlaneGeometry(widthX + 4, 88), mCutGlow);
        cutFrame.position.set(0, 14, -55 + depthZ + 0.6);
        stackRoot.add(cutFrame);
      }

      // Build animated current-density flow particles across M3, M2, and M1
      function spawnTrack(layerId, count, yLocal, zPos, speedMul, colorHex, size) {
        var pGeo = new THREE.SphereGeometry(size, 8, 6);
        var pMat = trackMat(new THREE.MeshStandardMaterial({ color: '#000000', emissive: colorHex, emissiveIntensity: 1.5, roughness: 0.2 }));
        for (var pi = 0; pi < count; pi += 1) {
          var pm = new THREE.Mesh(pGeo, pMat);
          var t = pi / Math.max(1, count);
          pm.position.set(-72 + t * 144, baseY[layerId] + yLocal, zPos);
          flowGroup.add(pm);
          particles.push({ mesh: pm, layerId: layerId, yLocal: yLocal, zPos: zPos, t: t, speed: 0.26 * speedMul });
        }
      }

      var cM3 = jToColor(jRatio * (shareM3 / 42));
      var cM2 = jToColor(jRatio);
      var cM1 = jToColor(jRatio * (shareM1 / 30));
      spawnTrack('m3', Math.max(6, Math.round(shareM3 * 0.22)), 0.5, -16, 0.75 + shareM3 * 0.015, cM3, 1.8);
      spawnTrack('m2', Math.max(5, Math.round(shareM2 * 0.22)), 2.5, -16, 0.65 + jRatio * 0.55, cM2, 1.7 + (jRatio > 1.5 ? 0.5 : 0));
      spawnTrack('m1', Math.max(5, Math.round(shareM1 * 0.22)), 0.5, -16, 0.75 + shareM1 * 0.018, cM1, 1.7);
    }

    function applyExplodeAndVis(state) {
      var ex = (state.explodePct || 0) / 100;
      var vis = state.visibleLayers || {};
      layerOrder.forEach(function (id, idx) {
        var g = layerGroups[id];
        if (!g) return;
        g.visible = vis[id] !== false;
        g.position.y = baseY[id] + (idx - 4.5) * ex * 11.5;
      });
    }

    function render(state, metrics, cam, dtSec) {
      var key = [
        state.exampleId, state.metalId, Math.round(state.stepCovPct),
        Math.round(state.voidPct), Math.round(state.cutPct), state.viaCount,
        Math.round((metrics && metrics.jRatio || 1) * 10)
      ].join('|');
      if (key !== lastBuildKey) {
        lastBuildKey = key;
        buildStack(state, metrics);
      }
      applyExplodeAndVis(state);

      // Update animated current particles
      var stepDt = (state.playing !== false) ? Math.min(0.08, Math.max(0, dtSec || 0.016)) : 0;
      var ex = (state.explodePct || 0) / 100;
      particles.forEach(function (pt) {
        pt.t = (pt.t + pt.speed * stepDt) % 1.0;
        var lx = -72 + pt.t * 144;
        var idx = layerOrder.indexOf(pt.layerId);
        var ly = baseY[pt.layerId] + (idx - 4.5) * ex * 11.5 + pt.yLocal;
        // Follow oxide step profile on M2!
        if (pt.layerId === 'm2') {
          if (Math.abs(lx) < 24) ly += 4.2;
          else if (Math.abs(lx) < 28) ly += 1.0;
          else ly -= 2.2;
        }
        pt.mesh.position.set(lx, ly, pt.zPos);
        var g = layerGroups[pt.layerId];
        pt.mesh.visible = Boolean(g && g.visible);
      });

      // Camera pose
      var yaw = ((cam.yawDeg || 0) * Math.PI) / 180;
      var tilt = Math.max(0.5, Math.min(82, cam.tiltDeg != null ? cam.tiltDeg : 64));
      var tiltRad = (tilt * Math.PI) / 180;
      var dist = (cam.dist || 275);
      var tx = -(cam.panX || 0);
      var ty = 12 - (cam.panY || 0);
      var tz = -8;
      var sinY = Math.sin(yaw), cosY = Math.cos(yaw);
      var sinT = Math.sin(tiltRad), cosT = Math.cos(tiltRad);
      camera.up.set(-sinY * cosT, sinT, -cosY * cosT);
      camera.position.set(tx + sinT * sinY * dist, ty + cosT * dist, tz + sinT * cosY * dist);
      camera.lookAt(tx, ty, tz);

      renderer.render(scene, camera);
    }

    function dispose() {
      clearGroup(stackRoot);
      clearGroup(flowGroup);
      matList.forEach(function (m) { if (m && m.dispose) m.dispose(); });
      if (envRT) envRT.dispose();
      if (renderer && renderer.dispose) renderer.dispose();
    }

    return {
      render: render,
      dispose: dispose
    };
  }

  return {
    isSupported: isSupported,
    createRenderer: createRenderer,
    jToColor: jToColor
  };
}));
