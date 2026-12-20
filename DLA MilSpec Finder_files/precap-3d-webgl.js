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
      g.fillStyle = '#cfd7e3';
      g.fillRect(0, 0, s, s);
      var rnd = makeSeededRand(1337);
      for (var i = 0; i < 6500; i += 1) {
        var x = Math.floor(rnd() * s);
        var y = Math.floor(rnd() * s);
        g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.28)' : 'rgba(100,116,139,0.22)';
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

    var dieAlbedo = makeCanvasTex(512, function (g, s) {
      // Deep silicon nitride passivation base
      var bg = g.createLinearGradient(0, 0, s, s);
      bg.addColorStop(0, '#10243d');
      bg.addColorStop(0.5, '#193556');
      bg.addColorStop(1, '#1c2b4a');
      g.fillStyle = bg;
      g.fillRect(0, 0, s, s);

      // Guard ring
      g.strokeStyle = 'rgba(203,213,225,0.68)';
      g.lineWidth = 8;
      g.strokeRect(22, 22, s - 44, s - 44);
      g.strokeStyle = 'rgba(56,189,248,0.35)';
      g.lineWidth = 3;
      g.strokeRect(34, 34, s - 68, s - 68);

      // Quadrant logic / SRAM blocks
      var quads = [
        [76, 76, 162, 162],
        [274, 76, 162, 162],
        [76, 274, 162, 162],
        [274, 274, 162, 162]
      ];
      quads.forEach(function (q) {
        g.fillStyle = 'rgba(56,189,248,0.16)';
        g.fillRect(q[0], q[1], q[2], q[3]);
        g.strokeStyle = 'rgba(148,163,184,0.45)';
        g.lineWidth = 2;
        g.strokeRect(q[0], q[1], q[2], q[3]);
        for (var ry = q[1] + 10; ry < q[1] + q[3] - 4; ry += 10) {
          g.fillStyle = 'rgba(226,232,240,0.28)';
          g.fillRect(q[0] + 6, ry, q[2] - 12, 2);
        }
        for (var rx = q[0] + 16; rx < q[0] + q[2] - 6; rx += 18) {
          g.fillStyle = 'rgba(148,163,184,0.20)';
          g.fillRect(rx, q[1] + 6, 2, q[3] - 12);
        }
      });

      // Central Al-1%Si bus corridors
      g.fillStyle = 'rgba(226,232,240,0.72)';
      [-14, 0, 14].forEach(function (off) {
        g.fillRect(58, s * 0.5 + off - 2, s - 116, 4);
        g.fillRect(s * 0.5 + off - 2, 58, 4, s - 116);
      });

      // Corner lithography fiducials
      g.strokeStyle = 'rgba(241,245,249,0.7)';
      g.lineWidth = 2;
      [[14, 14], [s - 14, 14], [s - 14, s - 14], [14, s - 14]].forEach(function (c) {
        g.beginPath();
        g.moveTo(c[0] - 8, c[1]); g.lineTo(c[0] + 8, c[1]);
        g.moveTo(c[0], c[1] - 8); g.lineTo(c[0], c[1] + 8);
        g.stroke();
      });

      // Etched fab rev code
      g.fillStyle = 'rgba(226,232,240,0.58)';
      g.font = 'bold 18px ui-monospace, monospace';
      g.fillText('MIL-883 REV 4B', 82, 62);
    }, 1, 1, true);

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
      epoxyAlbedo: epoxyAlbedo
    };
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
      renderer.toneMappingExposure = 1.16;
    }
    if (THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }

    var scene = new THREE.Scene();
    scene.background = new THREE.Color('#090e1a');

    var camera = new THREE.PerspectiveCamera(34, 760 / 510, 1, 2200);
    var tex = createPbrTextures();

    // Shared PBR materials
    var mat = {
      pkgBody: new THREE.MeshStandardMaterial({ color: '#1b2434', roughness: 0.72, metalness: 0.12, bumpMap: tex.ceramicBump, bumpScale: 0.25 }),
      floorKovar: new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.34, metalness: 0.86, bumpMap: tex.kovarBump, bumpScale: 0.22 }),
      ceramicShelf: new THREE.MeshStandardMaterial({ map: tex.ceramicAlbedo, bumpMap: tex.ceramicBump, bumpScale: 0.3, roughness: 0.78, metalness: 0.06 }),
      gold: new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.18, metalness: 0.96, bumpMap: tex.kovarBump, bumpScale: 0.08 }),
      goldWire: new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.14, metalness: 0.98 }),
      alWire: new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.22, metalness: 0.94 }),
      alPad: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.24, metalness: 0.90 }),
      dieBody: new THREE.MeshStandardMaterial({ color: '#273345', roughness: 0.42, metalness: 0.65 }),
      dieTop: new THREE.MeshPhysicalMaterial({ map: tex.dieAlbedo, roughness: 0.18, metalness: 0.68, clearcoat: 0.92, clearcoatRoughness: 0.08 }),
      epoxy: new THREE.MeshStandardMaterial({ map: tex.epoxyAlbedo, bumpMap: tex.ceramicBump, bumpScale: 0.25, roughness: 0.46, metalness: 0.62 }),
      solder: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.20, metalness: 0.94 }),
      dewetted: new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.52, metalness: 0.78 }),
      mlccBody: new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.44, metalness: 0.08, bumpMap: tex.ceramicBump, bumpScale: 0.18 }),
      quartz: new THREE.MeshPhysicalMaterial({ color: '#e0f2fe', roughness: 0.10, metalness: 0.0, transparent: true, opacity: 0.56, clearcoat: 1.0, clearcoatRoughness: 0.05 }),
      clipMetal: new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.26, metalness: 0.92 }),
      defectDark: new THREE.MeshStandardMaterial({ color: '#0b1120', roughness: 0.85, metalness: 0.15 }),
      bleedResin: new THREE.MeshPhysicalMaterial({ color: '#92400e', roughness: 0.22, metalness: 0.0, transparent: true, opacity: 0.58, clearcoat: 0.8 }),
      fiberMat: new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.55, metalness: 0.0, transparent: true, opacity: 0.88 })
    };

    // Three-mode microscope lighting rig
    var ambLight = new THREE.AmbientLight('#cbd5e1', 0.42);
    scene.add(ambLight);
    var hemiLight = new THREE.HemisphereLight('#e0f2fe', '#0f172a', 0.55);
    scene.add(hemiLight);

    var keyLight = new THREE.DirectionalLight('#fffbeb', 2.4);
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
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    var rimLight = new THREE.PointLight('#38bdf8', 4200, 500, 1.8);
    rimLight.position.set(-140, 65, -110);
    scene.add(rimLight);

    var dfLightA = new THREE.PointLight('#fef3c7', 0, 460, 1.8);
    dfLightA.position.set(160, 26, 80);
    scene.add(dfLightA);
    var dfLightB = new THREE.PointLight('#7dd3fc', 0, 460, 1.8);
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

    function addCavity(parent, hw, hh, depth, hasSealDefect) {
      // Base + floor
      addBox(parent, -hw - 16, -hh - 16, 0, hw + 16, hh + 16, 2, mat.pkgBody, false, true);
      addBox(parent, -hw, -hh, 0, hw, hh, 2.15, mat.floorKovar, false, true);
      // 4 alumina walls
      var wt = 16;
      addBox(parent, -hw - wt, -hh - wt, 2, hw + wt, -hh, depth, mat.pkgBody, true, true);
      addBox(parent, -hw - wt, hh, 2, hw + wt, hh + wt, depth, mat.pkgBody, true, true);
      addBox(parent, -hw - wt, -hh, 2, -hw, hh, depth, mat.pkgBody, true, true);
      addBox(parent, hw, -hh, 2, hw + wt, hh, depth, mat.pkgBody, true, true);
      // Gold seal ring
      var rw = 12;
      addBox(parent, -hw - rw - 2, -hh - rw - 2, depth, hw + rw + 2, -hh - 2, depth + 2.1, mat.gold, true, true);
      addBox(parent, -hw - rw - 2, hh + 2, depth, hw + rw + 2, hh + rw + 2, depth + 2.1, mat.gold, true, true);
      addBox(parent, -hw - rw - 2, -hh - 2, depth, -hw - 2, hh + 2, depth + 2.1, mat.gold, true, true);
      addBox(parent, hw + 2, -hh - 2, depth, hw + rw + 2, hh + 2, depth + 2.1, mat.gold, true, true);
      // Pin-1 fiducial dot
      var pin1 = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.7, 20), mat.gold);
      pin1.position.set(-hw - 8, depth + 2.4, -hh - 8);
      parent.add(pin1);

      if (hasSealDefect) {
        var smud = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.8, 1.2, 16), mat.defectDark);
        smud.position.set(hw + 8, depth + 2.5, -20);
        smud.scale.set(1, 1, 1.4);
        smud.castShadow = true;
        parent.add(smud);
      }
    }

    function addDieBlock(parent, cx, cy, hw, hh, zBot, zTop, dMap) {
      // Epoxy / eutectic fillet skirt beneath die
      var fPad = dMap.insufficient_fillet ? 1.2 : 4.2;
      addBox(parent, cx - hw - fPad, cy - hh - fPad, zBot - 0.1, cx + hw + fPad, cy + hh + fPad, zBot + (dMap.insufficient_fillet ? 1.4 : 3.2), mat.epoxy, true, true);
      if (dMap.epoxy_bleedout) {
        var bleed = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 0.35, 24), mat.bleedResin);
        bleed.position.set(cx + hw + 6, zBot + 0.1, cy + hh + 4);
        parent.add(bleed);
      }
      // Silicon body + clearcoat metallization top
      addBox(parent, cx - hw, cy - hh, zBot, cx + hw, cy + hh, zTop - 0.35, mat.dieBody, true, true);
      var topGeo = new THREE.BoxGeometry(hw * 2, 0.4, hh * 2);
      var topMesh = new THREE.Mesh(topGeo, mat.dieTop);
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

    function addBondWire(parent, p0, p1, archH, wireType, dType, wireIdx) {
      var isAl = wireType === 'al';
      var wMat = isAl ? mat.alWire : mat.goldWire;
      var padMat = mat.alPad;
      // Outer Al metallization + recessed passivation window frame
      addBox(parent, p0.x - 4.1, p0.y - 4.1, p0.z - 0.1, p0.x + 4.1, p0.y + 4.1, p0.z + 0.12, mat.dieBody, false, true);
      addBox(parent, p0.x - 3.2, p0.y - 3.2, p0.z + 0.08, p0.x + 3.2, p0.y + 3.2, p0.z + 0.25, padMat, false, true);

      // Gold landing post finger
      var dirX = p1.x - p0.x;
      var dirY = p1.y - p0.y;
      var dLen = Math.max(1, Math.hypot(dirX, dirY));
      var uX = dirX / dLen;
      var uY = dirY / dLen;
      var outX = Math.abs(p1.x) > Math.abs(p1.y) ? (p1.x > 0 ? p1.x + 28 : p1.x - 28) : p1.x;
      var outY = Math.abs(p1.y) >= Math.abs(p1.x) ? (p1.y > 0 ? p1.y + 28 : p1.y - 28) : p1.y;
      addBox(parent, Math.min(p1.x, outX) - 2, Math.min(p1.y, outY) - 2, p1.z - 0.15, Math.max(p1.x, outX) + 2, Math.max(p1.y, outY) + 2, p1.z + 0.35, mat.gold, false, true);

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
      addBox(parent, cx - hx, cy - hy, zBase, cx + hx, cy + hy, zBase + hCap, mat.mlccBody, true, true);
      addBox(parent, cx - hx - 2, cy - hy, zBase, cx - hx + 5, cy + hy, zBase + hCap + 0.25, mat.solder, true, true);
      addBox(parent, cx + hx - 5, cy - hy, zBase, cx + hx + 2, cy + hy, zBase + hCap + 0.25, mat.solder, true, true);
      if (isDewetted) {
        var ball = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 12), mat.dewetted);
        ball.position.set(cx - hx - 1.5, zBase + 2.6, cy);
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

      if (comm === 'oscillator') {
        addCavity(unitGroup, 118, 92, 26, Boolean(dMap.seal_ring_contamination));
        addBox(unitGroup, -116, -90, 2, -16, 90, 8, mat.ceramicShelf, true, true);
        addDieBlock(unitGroup, -58, -10, 28, 30, 8, 16, dMap);
        addMlcc(unitGroup, -58, 58, 8, 32, 16, 7, Boolean(dMap.dewetted_solder_fillet));
        // Spring clips
        var zLeft = 20;
        var zRight = dMap.crystal_clip_tilt ? 9 : 20;
        addBox(unitGroup, -4, -12, 3.2, 6, 12, zLeft - 3.0, mat.clipMetal, true, true);
        addBox(unitGroup, 74, -12, 3.2, 84, 12, zRight - 3.0, mat.clipMetal, true, true);
        // Translucent quartz crystal blank
        var qGeo = new THREE.BoxGeometry(78, 3.0, 60);
        var qMesh = new THREE.Mesh(qGeo, mat.quartz);
        qMesh.position.set(35, (zLeft + zRight) * 0.5 - 1.5, 0);
        qMesh.rotation.z = Math.atan2(zRight - zLeft, 78);
        qMesh.castShadow = true;
        qMesh.receiveShadow = true;
        unitGroup.add(qMesh);
        // Evaporated gold keyhole electrode
        var elMesh = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.35, 24), mat.gold);
        elMesh.position.set(35, (zLeft + zRight) * 0.5 + 0.1, 0);
        unitGroup.add(elMesh);
        if (dMap.crystal_blank_chip) {
          var qChip = new THREE.Mesh(new THREE.BoxGeometry(14, 3.6, 12), mat.defectDark);
          qChip.position.set(66, (zLeft + zRight) * 0.5 - 1.5, -24);
          qChip.rotation.y = 0.5;
          unitGroup.add(qChip);
        }
      } else if (comm === 'discrete') {
        addCavity(unitGroup, 96, 86, 26, Boolean(dMap.seal_ring_contamination));
        addBox(unitGroup, -94, -84, 2, 94, 84, 8, mat.ceramicShelf, false, true);
        addDieBlock(unitGroup, 0, 0, 38, 38, 8, 17, dMap);
        if (dMap.solder_bridge_splash) {
          var sb = new THREE.Mesh(new THREE.CylinderGeometry(7, 8, 1.4, 20), mat.solder);
          sb.position.set(22, 8.8, 42);
          unitGroup.add(sb);
        }
      } else if (comm === 'hybrid') {
        addCavity(unitGroup, 132, 108, 28, Boolean(dMap.seal_ring_contamination));
        addBox(unitGroup, -130, -106, 2, 130, 106, 8, mat.ceramicShelf, false, true);
        addDieBlock(unitGroup, -28, -8, 36, 36, 8, 17, dMap);
        addDieBlock(unitGroup, 58, -16, 24, 24, 8, 16, {});
        addMlcc(unitGroup, 38, 56, 8, 34, 18, 8, Boolean(dMap.dewetted_solder_fillet));
        addMlcc(unitGroup, -62, 62, 8, 28, 14, 7, false);
      } else {
        // Monolithic IC
        addCavity(unitGroup, 112, 112, 28, Boolean(dMap.seal_ring_contamination));
        // Stepped alumina ceramic wire-bond shelf
        addBox(unitGroup, -110, -110, 2, 110, -70, 10, mat.ceramicShelf, true, true);
        addBox(unitGroup, -110, 70, 2, 110, 110, 10, mat.ceramicShelf, true, true);
        addBox(unitGroup, -110, -70, 2, -70, 70, 10, mat.ceramicShelf, true, true);
        addBox(unitGroup, 70, -70, 2, 110, 70, 10, mat.ceramicShelf, true, true);
        addDieBlock(unitGroup, 0, 0, 48, 48, 2, 12, dMap);
      }

      // Wire bonds from shared data source
      if (Data && typeof Data.getCommodityBondPairs === 'function') {
        var pairs = Data.getCommodityBondPairs(comm, unit.hybridConfigId);
        pairs.forEach(function (pair) {
          var dType = null;
          ['ball_oversquash', 'ball_offpad', 'long_pigtail', 'wedge_heel_crack', 'sagging_loop', 'crossing_wires', 'missing_lifted_wire', 'excessive_loop_height'].forEach(function (k) {
            if (dMap[k] && dMap[k].targetIdx === pair.idx) dType = k;
          });
          addBondWire(unitGroup, pair.pad, pair.post, 16, pair.wireType || 'au', dType, pair.idx);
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
      var la = ((cam.lightAngleDeg || 35) * Math.PI) / 180;
      if (cam.lightMode === 'darkfield') {
        scene.background.set('#050811');
        ambLight.intensity = 0.14;
        hemiLight.intensity = 0.18;
        keyLight.intensity = 0.28;
        rimLight.intensity = 6500;
        dfLightA.intensity = 8200;
        dfLightB.intensity = 7600;
        dfLightA.position.set(Math.cos(la) * 185, 22, Math.sin(la) * 185);
        dfLightB.position.set(-Math.cos(la) * 185, 22, -Math.sin(la) * 185);
      } else if (cam.lightMode === 'coaxial') {
        scene.background.set('#0d1526');
        ambLight.intensity = 0.72;
        hemiLight.intensity = 0.90;
        keyLight.intensity = 2.1;
        keyLight.position.set(0, 320, 20);
        rimLight.intensity = 1800;
        dfLightA.intensity = 0;
        dfLightB.intensity = 0;
      } else {
        // Oblique ring-light mode
        scene.background.set('#090e1a');
        ambLight.intensity = 0.42;
        hemiLight.intensity = 0.56;
        keyLight.intensity = 2.5;
        keyLight.position.set(Math.cos(la) * 210, 220, Math.sin(la) * 210);
        rimLight.intensity = 4200;
        dfLightA.intensity = 0;
        dfLightB.intensity = 0;
      }

      renderer.render(scene, camera);
    }

    function dispose() {
      disposeGroup(unitGroup);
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
