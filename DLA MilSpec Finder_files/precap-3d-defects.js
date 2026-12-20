/* Pre-Cap 3D procedural defect geometry builders (UMD, offline/file:// safe). */
(function (factory) {
  var root = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this);
  var api = factory(root && root.THREE_PRECAP);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Precap3dDefects = api;
}(function (THREE) {
  'use strict';

  function addJaggedCrack(parent, x, y, z, len, rad, angleY, crackMat, w2t) {
    var pts = [];
    var segs = 6;
    var ca = Math.cos(angleY), sa = Math.sin(angleY);
    for (var i = 0; i <= segs; i += 1) {
      var t = (i / segs) - 0.5;
      var jitter = (i === 0 || i === segs) ? 0 : (((i % 2 === 0 ? 1 : -1) * len * 0.055));
      var lx = t * len;
      var ly = jitter;
      pts.push(w2t(x + lx * ca - ly * sa, y + lx * sa + ly * ca, z));
    }
    for (var k = 0; k < pts.length - 1; k += 1) {
      var curve = new THREE.CubicBezierCurve3(
        pts[k],
        pts[k].clone().lerp(pts[k + 1], 0.35),
        pts[k].clone().lerp(pts[k + 1], 0.65),
        pts[k + 1]
      );
      var m = new THREE.Mesh(new THREE.TubeGeometry(curve, 6, rad, 6, false), crackMat);
      parent.add(m);
    }
  }

  function addDefectsGlobal(ctx, parent, dMap, comm) {
    var mat = ctx.mat;
    var w2t = ctx.w2t;
    var addSlab = ctx.addSlab;
    var sK = ctx.subScale || 1.0;

    if (dMap.conductive_fod) {
      var fp = dMap.conductive_fod.worldPos || { x: 46, y: 46, z: 10.2 };
      var curve = new THREE.CubicBezierCurve3(
        w2t(fp.x - 4.2 * sK, fp.y - 1.8 * sK, fp.z + 0.9),
        w2t(fp.x - 1.2 * sK, fp.y + 3.0 * sK, fp.z + 2.6 * sK),
        w2t(fp.x + 2.8 * sK, fp.y - 2.2 * sK, fp.z + 1.8 * sK),
        w2t(fp.x + 4.8 * sK, fp.y + 1.4 * sK, fp.z + 0.8)
      );
      var shaving = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, Math.max(0.55, 1.2 * sK), 10, false), mat.goldWire);
      shaving.scale.set(1, 0.55, 1);
      shaving.castShadow = true;
      parent.add(shaving);
    }
    if (dMap.organic_fiber_fod) {
      var bp = dMap.organic_fiber_fod.worldPos || { x: 10, y: 10, z: 12.6 };
      var fCurve = new THREE.CubicBezierCurve3(
        w2t(bp.x - 12 * sK, bp.y + 3.0 * sK, bp.z + 0.6),
        w2t(bp.x - 3.5 * sK, bp.y - 4.0 * sK, bp.z + 1.9),
        w2t(bp.x + 5 * sK, bp.y + 3.5 * sK, bp.z + 1.4),
        w2t(bp.x + 13 * sK, bp.y - 1.6 * sK, bp.z + 0.5)
      );
      var fib = new THREE.Mesh(new THREE.TubeGeometry(fCurve, 28, Math.max(0.28, 0.48 * sK), 8, false), mat.fiberMat);
      fib.castShadow = true;
      parent.add(fib);
    }
    if (dMap.gold_plating_blister) {
      var gp = dMap.gold_plating_blister.worldPos || { x: 64, y: -58, z: 3.4 };
      var peelBase = new THREE.Mesh(new THREE.CylinderGeometry(4.2 * sK, 4.5 * sK, 0.14, 22), mat.nickelUnder);
      peelBase.position.set(gp.x, gp.z + 0.06, gp.y);
      parent.add(peelBase);
      [[-1.4, 0.3, 1.75], [1.5, -1.0, 1.35], [0.7, 1.5, 1.1]].forEach(function (bl) {
        var dome = new THREE.Mesh(new THREE.SphereGeometry(bl[2] * sK, 16, 10), mat.gold);
        dome.scale.set(1.0, 0.38, 1.0);
        dome.position.set(gp.x + bl[0] * sK, gp.z + 0.28, gp.y + bl[1] * sK);
        dome.castShadow = true;
        parent.add(dome);
      });
    }
    if (dMap.solder_bridge_splash) {
      // Low-profile irregular solder splatter streak + realistic micro solder balls (subtlety-scaled)
      var sp = dMap.solder_bridge_splash.worldPos || { x: 22, y: 48, z: 6.4 };
      [
        [0, 0, 2.5, 1.85, 0.22, 0.68, 0.3],
        [3.6, -1.2, 1.8, 1.35, 0.20, 0.62, -0.4],
        [-2.8, 1.4, 1.6, 1.25, 0.18, 0.58, 0.8],
        [5.8, -0.6, 1.0, 0.95, 0.28, 0.95, 0.0],
        [1.6, 3.1, 0.74, 1.0, 0.55, 1.0, 0.0],
        [-4.9, -1.1, 0.58, 1.0, 0.58, 1.0, 0.0],
        [7.4, 1.8, 0.48, 1.0, 0.60, 1.0, 0.0],
        [-1.5, -2.9, 0.44, 1.0, 0.62, 1.0, 0.0],
        [4.1, 2.4, 0.40, 1.0, 0.62, 1.0, 0.0]
      ].forEach(function (d) {
        var rS = d[2] * sK;
        var sMesh = new THREE.Mesh(new THREE.SphereGeometry(rS, 14, 10), mat.solder);
        sMesh.scale.set(d[3], d[4], d[5]);
        sMesh.rotation.y = d[6];
        sMesh.position.set(sp.x + d[0] * sK, sp.z + rS * d[4] * 0.55, sp.y + d[1] * sK);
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
        addJaggedCrack(parent, gm.x + Math.cos(ang) * 2.2, gm.y - Math.sin(ang) * 2.2, gm.z + 0.66, 6.4 * sK, Math.max(0.14, 0.22 * sK), ang, mat.crackMat, w2t);
      });
    }
    if (dMap.substrate_crack && comm === 'hybrid') {
      var scP = dMap.substrate_crack.worldPos || { x: -28, y: 7, z: 6.4 };
      addJaggedCrack(parent, scP.x, scP.y, 6.32, 38 * sK, Math.max(0.16, 0.26 * sK), 0.52, mat.crackMat, w2t);
      addJaggedCrack(parent, scP.x + 19, scP.y - 13, 6.32, 22 * sK, Math.max(0.13, 0.2 * sK), -0.32, mat.crackMat, w2t);
    }
    if (dMap.substrate_metallization_void && comm === 'hybrid') {
      var mv = dMap.substrate_metallization_void.worldPos || { x: -60, y: -82, z: 6.4 };
      addSlab(parent, mv.x - 16, mv.y - 2.6, mv.x + 16, mv.y + 2.6, 6.18, 6.52, 1.0, 0.12, mat.platedGold, null, false);
      var vGap = new THREE.Mesh(new THREE.BoxGeometry(7.2 * sK, 0.55, 5.8), mat.crackMat);
      vGap.position.set(mv.x, 6.42, mv.y);
      parent.add(vGap);
    }
    if (dMap.resistor_trim_overcut && comm === 'hybrid') {
      var rp = dMap.resistor_trim_overcut.worldPos || { x: -24, y: 68, z: 6.4 };
      addSlab(parent, rp.x - 16, rp.y - 7, rp.x - 10, rp.y + 7, 6.2, 7.1, 0.6, 0.18, mat.platedGold, null, true);
      addSlab(parent, rp.x + 10, rp.y - 7, rp.x + 16, rp.y + 7, 6.2, 7.1, 0.6, 0.18, mat.platedGold, null, true);
      addSlab(parent, rp.x - 10.5, rp.y - 6.6, rp.x + 10.5, rp.y + 6.6, 6.2, 6.95, 0.5, 0.15, mat.resistorBody, null, true);
      var kerf = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 11.4), mat.laserKerf);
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
        w2t(tw.x + 6 * sK, tw.y - 2, tw.z + 6.5 * sK),
        w2t(tw.x + 12 * sK, tw.y + 3, tw.z + 10.5 * sK),
        w2t(tw.x + 18 * sK, tw.y + 1, tw.z + 12.2 * sK)
      );
      var whisk = new THREE.Mesh(new THREE.TubeGeometry(twCurve, 22, Math.max(0.16, 0.22 * sK), 6, false), mat.whiskerMat);
      parent.add(whisk);
    }
    if (dMap.toroid_staking_crack && comm === 'hybrid') {
      var tp = dMap.toroid_staking_crack.worldPos || { x: -72, y: 48, z: 6.4 };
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
      addJaggedCrack(parent, tp.x, tp.y, 10.4, 20 * sK, Math.max(0.22, 0.42 * sK), 0.65, mat.crackMat, w2t);
    }
  }

  return {
    addJaggedCrack: addJaggedCrack,
    addDefectsGlobal: addDefectsGlobal
  };
}));
