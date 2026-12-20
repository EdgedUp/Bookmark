/* Pre-Cap 3D wire-bond & pad geometry builder (UMD, offline/file:// safe). */
(function (factory) {
  var root = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this);
  var api = factory(root && root.THREE_PRECAP);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Precap3dBonds = api;
}(function (THREE) {
  'use strict';

  function addBondWire(ctx, parent, p0, p1, archH, wireType, dTypes, wireIdx, opts, aMap) {
    var mat = ctx.mat;
    var w2t = ctx.w2t;
    var addBox = ctx.addBox;
    var addSlab = ctx.addSlab;
    var geoPool = ctx.geoPool;
    var activeSubScale = ctx.subScale || 1.0;
    var unitJitter = ctx.jitter || 0;
    // Deterministic per-wire subtle arch/sweep jitter so pristine units look authentic
    var jPhase = Math.sin((wireIdx + 1) * 12.9898 + unitJitter * 78.233);
    var archJitter = 1.0 + jPhase * 0.055;
    var sweepJitter = Math.cos((wireIdx + 1) * 4.141 + unitJitter * 19.7) * 0.65;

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
        var cHalo = new THREE.Mesh(new THREE.CylinderGeometry(5.6 * activeSubScale, 6.2 * activeSubScale, 0.16, 20), mat.corrosionHalo);
        cHalo.position.set(p0.x, p0.z + 0.26, p0.y);
        parent.add(cHalo);
        for (var ci = 0; ci < 5; ci += 1) {
          var ang = ci * 1.25;
          var cb = new THREE.Mesh(new THREE.SphereGeometry((1.15 + (ci % 2) * 0.45) * activeSubScale, 10, 8), mat.corrosionMat);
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
      var bx = p0.x + (isOff ? 3.5 * activeSubScale : 0);
      var by = p0.y + (isOff ? 2.8 * activeSubScale : 0);
      var bR = isSquash ? (2.2 + 1.5 * activeSubScale) : (isSmall ? 1.28 : 2.15);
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
        var ball = new THREE.Mesh(geoPool.ballUnit, wMat);
        ball.scale.set(bR, bR * bH, bR);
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
        var haz = new THREE.Mesh(geoPool.hazNeck, wMat);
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

      var hMod = dt.sagging_loop ? archH * 0.22 : (dt.excessive_loop_height ? archH * 1.9 : archH * archJitter);
      var perpLX = -uY;
      var perpLY = uX;
      var latAmp = dt.crossing_wires ? ((wireIdx % 2 === 0 ? 1 : -1) * 20 * activeSubScale)
        : (dt.swept_bowed_wire ? ((wireIdx % 2 === 0 ? 1 : -1) * 14.5 * activeSubScale) : sweepJitter);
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
          w2t(bx + exitOffX * 2.2 + (isAl ? uX * 8 : 0) + (sX - bx) * 0.22 + perpLX * latAmp, by + exitOffY * 2.2 + (isAl ? uY * 8 : 0) + (sY - by) * 0.22 + perpLY * latAmp, Math.max(p0.z, sZ) + hMod * (isAl ? 0.85 : 1.08)),
          w2t(bx + (sX - bx) * 0.72 + perpLX * latAmp * 0.92, by + (sY - by) * 0.72 + perpLY * latAmp * 0.92, Math.max(p0.z, sZ) + hMod * 0.82),
          w2t(sX, sY, sZ + 0.55)
        );
      }
      var tube = new THREE.Mesh(new THREE.TubeGeometry(loopCurve, 40, wireRadius, 14, false), wMat);
      tube.castShadow = true;
      tube.receiveShadow = true;
      parent.add(tube);

      // Flattened crescent/fishtail stitch bond at landing post
      var stitch = new THREE.Mesh(geoPool.stitchUnit, wMat);
      stitch.scale.set(dt.xaxis_skidded_crescent ? 2.4 : 1.6, 1, dt.xaxis_skidded_crescent ? 1.45 : 0.88);
      stitch.rotation.y = -Math.atan2(dirY, dirX);
      stitch.position.set(sX, sZ + 0.52, sY);
      stitch.castShadow = true;
      parent.add(stitch);
      if (!isAl) {
        var tailFlare = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 2.0, 0.24, 14), wMat);
        tailFlare.scale.set(0.9, 1, 1.35);
        tailFlare.rotation.y = -Math.atan2(dirY, dirX);
        tailFlare.position.set(sX + uX * 1.15, sZ + 0.44, sY + uY * 1.15);
        parent.add(tailFlare);
      }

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
      var tailLen = isLong ? (4.0 + 8.5 * activeSubScale) : 2.1;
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


  return {
    addBondWire: addBondWire
  };
}));
