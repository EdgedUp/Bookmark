/*
 * Live 3D Current Density Lab — Real-Time 2D PDE, Electro-Thermal, Blech/Korhonen,
 * JEDEC JEP122 Waveform, and Monte Carlo Weibull/Log-Normal Reliability Engine.
 * Pure UMD module, zero DOM/innerHTML/eval sinks, 100% file:// compatible.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CurrentDensity3dSolver = api;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KB_EV = 8.617333262e-5;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function seededRand(seed) {
    var s = (Math.floor(seed) || 1337) % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function boxMuller(rand) {
    var u1 = Math.max(1e-7, rand());
    var u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  /**
   * Computes JEDEC JEP122 waveform metrics: J_avg (EM mass transport),
   * J_rms (Joule heating I²R), and self-healing recovery multiplier.
   */
  function computeWaveform(waveformMode, dutyPct, freqHz, jBaseMA) {
    var mode = waveformMode || 'dc';
    var D = clamp((Number(dutyPct) || 50) / 100, 0.05, 1.0);
    var f = clamp(Number(freqHz) || 1000, 1, 1e6);
    var jAvg = jBaseMA;
    var jRms = jBaseMA;
    var recoveryFactor = 1.0;

    if (mode === 'pulsed') {
      // Unipolar pulsed DC: J_avg = D * J_pk, J_rms = sqrt(D) * J_pk
      // JEP122 pulsed-DC recovery scales inversely with duty cycle up to ~1/D^1.8 for high freq
      var freqBonus = f >= 1000 ? 1.0 : (0.55 + 0.45 * (Math.log10(Math.max(1, f)) / 3));
      jAvg = jBaseMA * D;
      jRms = jBaseMA * Math.sqrt(D);
      recoveryFactor = clamp(Math.pow(1 / D, 0.65 * freqBonus), 1.0, 12.0);
    } else if (mode === 'ac') {
      // Bipolar symmetric AC: near-zero net DC mass transport, full RMS Joule heating
      jAvg = jBaseMA * (0.04 + 0.06 * (1 / Math.max(1, Math.log10(f + 10))));
      jRms = jBaseMA * 0.7071;
      recoveryFactor = clamp(8.0 + 4.0 * Math.min(1, Math.log10(f + 1) / 5), 6.0, 20.0);
    }

    return {
      mode: mode,
      dutyPct: D * 100,
      freqHz: f,
      jAvgMA: jAvg,
      jRmsMA: jRms,
      recoveryFactor: recoveryFactor
    };
  }

  /**
   * Computes Blech length (jL), immortality flag, and cathode-to-anode hydrostatic stress σ(x) (MPa).
   */
  function computeBlechAndStress(jAvgMA, lineLengthUm, blechCritAcm, emAgePct) {
    // Convert j (MA/cm²) to A/cm: 1 MA/cm² = 1e6 A/cm², 1 µm = 1e-4 cm => j * L_um * 100 A/cm
    var L = clamp(Number(lineLengthUm) || 25, 2, 250);
    var crit = Number(blechCritAcm) || 3000;
    var jL = jAvgMA * L * 100;
    var immortal = jL < crit;
    var ageFrac = clamp((Number(emAgePct) || 0) / 100, 0, 1);

    // Build 24-point normalized cathode (0) to anode (1) hydrostatic stress profile (MPa)
    // Cathode goes tensile (negative -> void nucleation), anode goes compressive (positive -> hillock)
    var stressMax = clamp(120 + (jL / Math.max(500, crit)) * 185 * (0.35 + 0.65 * ageFrac), 40, 620);
    var profile = [];
    var N = 24;
    for (var i = 0; i < N; i += 1) {
      var u = i / (N - 1);
      // Slight curvature reflecting transient Korhonen evolution toward linear steady-state
      var shaped = Math.pow(u, 0.72 + 0.28 * ageFrac) * 2 - 1;
      profile.push({
        xFrac: u,
        stressMPa: shaped * stressMax
      });
    }
    return {
      lineLengthUm: L,
      jLAcm: jL,
      blechCritAcm: crit,
      immortal: immortal,
      marginRatio: jL / Math.max(1, crit),
      stressMaxMPa: stressMax,
      profile: profile
    };
  }

  /**
   * Real-time 2D Finite Difference Laplace (∇·(σ∇V)=0) + coupled steady-state
   * Electro-Thermal (∇·(k∇T) + J·E = 0) solver across a conformal metal step cross-section.
   * Includes dynamic Korhonen void growth & high-resistivity TiN/TaN barrier liner shunting.
   */
  function solve2DElectroThermal(params) {
    var p = params || {};
    var nx = p.nx || 64;
    var ny = p.ny || 24;
    var stepCov = clamp((p.stepCovPct != null && !isNaN(Number(p.stepCovPct)) ? Number(p.stepCovPct) : 36) / 100, 0.12, 1.0);
    var voidBase = clamp((Number(p.voidPct) || 0) / 100, 0, 0.85);
    var emAge = clamp((Number(p.emAgePct) || 0) / 100, 0, 1.0);
    var angleDeg = clamp(Number(p.stepAngleDeg) || 78, 42, 88);
    var arch = p.arch === 'damascene' ? 'damascene' : 'subtractive';
    var tAmbC = clamp(p.tempC != null && !isNaN(Number(p.tempC)) ? Number(p.tempC) : 110, 25, 250);
    var rho0 = Number(p.rhoOhmCm) || 2.9e-6;
    var tcr = Number(p.tcr) || 0.0039;
    var tMeltC = Number(p.tMeltC) || 660;
    var jNominalMA = Math.max(0.05, Number(p.jRmsMA) || Number(p.jNomMA) || 0.6);

    // Korhonen dynamic void span (grows nonlinearly toward full line span)
    var voidSpanFrac = clamp(voidBase + emAge * emAge * 0.72, 0, 0.96);
    var linerShunted = voidSpanFrac >= 0.80;
    var linerCondRatio = p.linerCondRatio || 0.035; // TiN/TaN is ~25-35x more resistive than Al/Cu

    var total = nx * ny;
    var matType = new Uint8Array(total); // 0=dielectric, 1=metal, 2=liner, 3=void
    var sigma0 = new Float32Array(total);
    var V = new Float32Array(total);
    var T = new Float32Array(total);
    var Jmag = new Float32Array(total);
    var JxArr = new Float32Array(total);
    var JyArr = new Float32Array(total);

    var sHalf = Math.round(nx * 0.16);
    var midX = Math.floor(nx * 0.5);
    var slopeCols = Math.max(2, Math.round((ny * 0.36) / Math.tan((angleDeg * Math.PI) / 180)));
    var stepLiftRows = Math.round(ny * 0.32);
    var tNomRows = Math.max(4, Math.round(ny * 0.30));
    var tWallRows = Math.max(1, Math.round(tNomRows * stepCov));

    // Build 2D conductivity geometry mask
    for (var x = 0; x < nx; x += 1) {
      var dx = Math.abs(x - midX);
      var yBot, yTop;
      if (arch === 'damascene') {
        // Dual-damascene Cu: planarized top (with subtle CMP dishing center), recessed trench floor
        var dish = dx < sHalf ? Math.round((1 - (dx / Math.max(1, sHalf)) * (dx / Math.max(1, sHalf))) * 1.2) : 0;
        yBot = 5;
        yTop = yBot + tNomRows + 2 - dish;
        if (dx >= sHalf && dx < sHalf + 2) yBot = 6;
      } else {
        // Subtractive Al: conformal metal stepping up over sloped oxide topography
        var lift = dx <= sHalf ? stepLiftRows : (dx < sHalf + slopeCols ? Math.round(stepLiftRows * (1 - (dx - sHalf) / slopeCols)) : 0);
        yBot = 3 + lift;
        var inWall = dx > sHalf && dx < sHalf + slopeCols;
        yTop = yBot + (inWall ? tWallRows : tNomRows);
      }
      yTop = Math.min(ny - 2, Math.max(yBot + 1, yTop));

      for (var y = 0; y < ny; y += 1) {
        var idx = y * nx + x;
        if (y >= yBot && y <= yTop) {
          if (y === yBot || (arch === 'damascene' && (x === midX - sHalf || x === midX + sHalf))) {
            matType[idx] = 2; // TiN / TaN barrier liner
            sigma0[idx] = linerCondRatio;
          } else {
            matType[idx] = 1; // Primary metal (Al / Cu / Au)
            sigma0[idx] = 1.0;
          }
        } else {
          matType[idx] = 0; // Dielectric
          sigma0[idx] = 1e-5;
        }
      }
    }

    // Carve void / EM drift notch on cathode side of step wall (leaving barrier liner intact!)
    if (voidSpanFrac > 0.05) {
      var vStart = Math.max(4, midX - sHalf - Math.max(2, Math.round(slopeCols * 0.6)));
      var vWidth = Math.max(2, Math.round(2 + voidSpanFrac * 4));
      for (var vx = vStart; vx < Math.min(nx - 4, vStart + vWidth); vx += 1) {
        var colBot = -1, colTop = -1;
        for (var vy = 0; vy < ny; vy += 1) {
          if (matType[vy * nx + vx] === 1) {
            if (colBot < 0) colBot = vy;
            colTop = vy;
          }
        }
        if (colBot >= 0) {
          var carveRows = Math.round((colTop - colBot + 1) * clamp(voidSpanFrac, 0, 1));
          for (var cy = colTop; cy > colTop - carveRows && cy >= colBot; cy -= 1) {
            var vidx = cy * nx + vx;
            matType[vidx] = 3; // Void
            sigma0[vidx] = 1e-6;
          }
        }
      }
    }

    // Initialize linear voltage guess V(x,y) = 1 -> 0 and T = T_amb
    for (var ix = 0; ix < nx; ix += 1) {
      var vInit = 1.0 - ix / (nx - 1);
      for (var iy = 0; iy < ny; iy += 1) {
        var k = iy * nx + ix;
        V[k] = vInit;
        T[k] = tAmbC;
      }
    }

    // Coupled outer electro-thermal loop (3 outer passes x fast SOR inner loop)
    var outerPasses = 3;
    var jMaxGrid = 0.0;
    var jSumLeft = 0.0;
    var tMaxC = tAmbC;
    var omega = 1.25;

    for (var op = 0; op < outerPasses; op += 1) {
      // Laplace SOR with insulated (Neumann) boundaries at dielectric/void walls: ∇·(σ(T) ∇V) = 0
      var vIters = op === 0 ? 60 : 30;
      for (var it = 0; it < vIters; it += 1) {
        for (var py = 1; py < ny - 1; py += 1) {
          for (var px = 1; px < nx - 1; px += 1) {
            var id = py * nx + px;
            if (matType[id] !== 1 && matType[id] !== 2) continue;
            var sC = sigma0[id] / Math.max(0.2, 1 + tcr * (T[id] - 25));
            var num = 0, den = 0;
            var nbrs = [id - 1, id + 1, id - nx, id + nx];
            for (var ni = 0; ni < 4; ni += 1) {
              var nid = nbrs[ni];
              if (matType[nid] !== 1 && matType[nid] !== 2) continue;
              var sN = sigma0[nid] / Math.max(0.2, 1 + tcr * (T[nid] - 25));
              var g = (2 * sC * sN) / Math.max(1e-8, sC + sN);
              num += g * V[nid];
              den += g;
            }
            if (den > 1e-8) {
              var vNew = num / den;
              V[id] = clamp(V[id] + omega * (vNew - V[id]), 0, 1);
            }
          }
        }
      }

      // Compute E = -∇V (one-sided at insulated walls) and J = σE
      jSumLeft = 0;
      var cntLeft = 0;
      jMaxGrid = 0;
      for (var y2 = 1; y2 < ny - 1; y2 += 1) {
        for (var x2 = 1; x2 < nx - 1; x2 += 1) {
          var id2 = y2 * nx + x2;
          if (matType[id2] !== 1 && matType[id2] !== 2) {
            Jmag[id2] = 0; JxArr[id2] = 0; JyArr[id2] = 0;
            continue;
          }
          var sLoc = sigma0[id2] / Math.max(0.2, 1 + tcr * (T[id2] - 25));
          var vL = (matType[id2 - 1] === 1 || matType[id2 - 1] === 2) ? V[id2 - 1] : V[id2];
          var vR = (matType[id2 + 1] === 1 || matType[id2 + 1] === 2) ? V[id2 + 1] : V[id2];
          var vD = (matType[id2 - nx] === 1 || matType[id2 - nx] === 2) ? V[id2 - nx] : V[id2];
          var vU = (matType[id2 + nx] === 1 || matType[id2 + nx] === 2) ? V[id2 + nx] : V[id2];
          var ex = -(vR - vL) * 0.5;
          var ey = -(vU - vD) * 0.5;
          var jx = sLoc * ex;
          var jy = sLoc * ey;
          var jm = Math.hypot(jx, jy);
          JxArr[id2] = jx;
          JyArr[id2] = jy;
          Jmag[id2] = jm;
          if (x2 >= 2 && x2 <= 5 && matType[id2] === 1) { jSumLeft += jm; cntLeft += 1; }
          if (jm > jMaxGrid) jMaxGrid = jm;
        }
      }

      var jRef = cntLeft > 0 ? (jSumLeft / cntLeft) : Math.max(1e-5, jMaxGrid * 0.35);
      var jScale = jNominalMA / Math.max(1e-5, jRef);
      var heatScale = 12.0 * (rho0 / 2.9e-6) * Math.pow(jNominalMA / 0.65, 2);

      // Steady-state heat diffusion: ∇·(k∇T) + J·E = 0
      tMaxC = tAmbC;
      for (var tit = 0; tit < 20; tit += 1) {
        for (var ty = 1; ty < ny - 1; ty += 1) {
          for (var tx = 1; tx < nx - 1; tx += 1) {
            var tid = ty * nx + tx;
            var jPhys = clamp(Jmag[tid] * jScale, 0, jNominalMA * 10);
            var q = matType[tid] === 2 ? (jPhys * jPhys * heatScale * 2.2) : (matType[tid] === 1 ? (jPhys * jPhys * heatScale) : 0);
            var sink = matType[tid] === 0 ? 0.38 : 0.12;
            var tAvg = 0.25 * (T[tid - 1] + T[tid + 1] + T[tid - nx] + T[tid + nx]);
            var tNext = (tAvg + q * 0.35 + tAmbC * sink) / (1 + sink);
            T[tid] = clamp(isFinite(tNext) ? tNext : tAmbC, tAmbC, tMeltC + 260);
            if (T[tid] > tMaxC) tMaxC = T[tid];
          }
        }
      }
    }

    // Final calibrated fields in MA/cm² and °C
    var jAvgInlet = 0, cIn = 0;
    for (var fy = 1; fy < ny - 1; fy += 1) {
      var fid = fy * nx + 3;
      if (matType[fid] === 1) { jAvgInlet += Jmag[fid]; cIn += 1; }
    }
    var finalScale = jNominalMA / Math.max(1e-5, cIn > 0 ? jAvgInlet / cIn : jMaxGrid * 0.35);
    var jPeakMA = 0;
    for (var k2 = 0; k2 < total; k2 += 1) {
      Jmag[k2] = clamp(Jmag[k2] * finalScale, 0, jNominalMA * 10);
      if (Jmag[k2] > jPeakMA) jPeakMA = Jmag[k2];
    }

    // Horizontal 1D slice (average J across conductor height) for 3D M2 heatmap texture
    var sliceJ = new Float32Array(nx);
    var sliceT = new Float32Array(nx);
    for (var sx = 0; sx < nx; sx += 1) {
      var maxJCol = 0, maxTCol = tAmbC;
      for (var sy = 0; sy < ny; sy += 1) {
        var sid = sy * nx + sx;
        if (matType[sid] === 1 || matType[sid] === 2) {
          if (Jmag[sid] > maxJCol) maxJCol = Jmag[sid];
          if (T[sid] > maxTCol) maxTCol = T[sid];
        }
      }
      sliceJ[sx] = maxJCol;
      sliceT[sx] = maxTCol;
    }

    var crowdFactor = clamp(jPeakMA / Math.max(0.05, jNominalMA), 1.0, 12.0);
    var linerJump = linerShunted ? (1 + (voidSpanFrac - 0.78) * 38.0) : (1 + voidSpanFrac * 1.8);
    var rRatioPDE = clamp((1 / Math.max(0.08, stepCov)) * linerJump, 1.0, 45.0);

    return {
      nx: nx,
      ny: ny,
      matType: matType,
      V: V,
      T: T,
      Jmag: Jmag,
      sliceJ: sliceJ,
      sliceT: sliceT,
      jPeakMA: jPeakMA,
      crowdFactor: crowdFactor,
      tMaxC: tMaxC,
      deltaTMax: tMaxC - tAmbC,
      tMeltC: tMeltC,
      thermalRunaway: tMaxC >= tMeltC,
      voidSpanFrac: voidSpanFrac,
      linerShunted: linerShunted,
      rRatioPDE: rRatioPDE
    };
  }

  /**
   * 1,000-sample Monte Carlo Reliability Simulator producing Log-Normal & Weibull
   * cumulative failure distributions, t50 (MTTF), t0.1 (1000 ppm), and FIT rate.
   */
  function runMonteCarlo(params) {
    var p = params || {};
    var N = Math.max(200, Math.min(2000, Number(p.samples) || 1000));
    var rand = seededRand(p.seed || 2018);
    var baseMttfHrs = Math.max(500, Number(p.baseMttfHrs) || 45000);
    var stepCov = clamp(Number(p.stepCovPct) || 36, 12, 100);
    var covSigma = clamp(Number(p.covSigmaPct) || 7.5, 1, 20);
    var voidPct = clamp(Number(p.voidPct) || 12, 0, 75);
    var tempC = clamp(Number(p.tempC) || 110, 25, 220);
    var tempSigma = clamp(Number(p.tempSigmaC) || 8, 1, 25);
    var eaEv = Number(p.eaEv) || 0.65;
    var nExp = Number(p.nExp) || 2.0;

    var ttfs = new Float64Array(N);
    var tempNomK = tempC + 273.15;

    for (var i = 0; i < N; i += 1) {
      var sc = clamp(stepCov + boxMuller(rand) * covSigma, 8, 100);
      var vd = clamp(voidPct + boxMuller(rand) * 5.0, 0, 88);
      var tc = clamp(tempC + boxMuller(rand) * tempSigma, 25, 260);
      var tK = tc + 273.15;
      var scRatio = stepCov / sc;
      var vdRatio = (1 - voidPct / 100) / Math.max(0.10, 1 - vd / 100);
      var jMult = Math.pow(scRatio * vdRatio, nExp);
      var arrMult = Math.exp((eaEv / KB_EV) * ((1 / tK) - (1 / tempNomK)));
      // Intrinsic log-normal grain variability (σ_ln ≈ 0.35)
      var grainVar = Math.exp(boxMuller(rand) * 0.35);
      ttfs[i] = Math.max(10, (baseMttfHrs / Math.max(0.05, jMult)) * arrMult * grainVar);
    }

    ttfs.sort();
    var t01 = ttfs[Math.max(0, Math.floor(N * 0.001))];
    var t10 = ttfs[Math.max(0, Math.floor(N * 0.10))];
    var t50 = ttfs[Math.floor(N * 0.50)];
    var t90 = ttfs[Math.min(N - 1, Math.floor(N * 0.90))];

    // Estimate Weibull shape (beta) & scale (eta) from 10th/90th percentiles
    var lnRatio = Math.max(0.15, Math.log(t90 / Math.max(1, t10)));
    var beta = clamp(3.084 / lnRatio, 0.7, 6.0);
    var eta = t50 / Math.pow(Math.log(2), 1 / beta);

    // Estimate FIT (Failures per 10^9 device-hours) at 10-year (87,600 hr) mission life
    var missionHrs = 87600;
    var failsInMission = 0;
    for (var j = 0; j < N; j += 1) {
      if (ttfs[j] <= missionHrs) failsInMission += 1;
    }
    var fitRate = ((failsInMission / N) / missionHrs) * 1e9;

    // Sample 32 log-spaced CDF curve points for Log-Normal empirical & Weibull fit
    var minLog = Math.log10(Math.max(10, ttfs[0]));
    var maxLog = Math.log10(Math.max(100, ttfs[N - 1]));
    var curve = [];
    var idxPtr = 0;
    for (var ci = 0; ci < 32; ci += 1) {
      var u = ci / 31;
      var tVal = Math.pow(10, minLog + u * (maxLog - minLog));
      while (idxPtr < N && ttfs[idxPtr] <= tVal) idxPtr += 1;
      var empCdf = idxPtr / N;
      var weibullCdf = 1 - Math.exp(-Math.pow(tVal / Math.max(1, eta), beta));
      curve.push({ tHrs: tVal, empCdf: empCdf, weibullCdf: weibullCdf });
    }

    return {
      samples: N,
      t01Hrs: t01,
      t10Hrs: t10,
      t50Hrs: t50,
      t90Hrs: t90,
      weibullBeta: beta,
      weibullEtaHrs: eta,
      fitRate: fitRate,
      missionHrs: missionHrs,
      curve: curve
    };
  }

  return {
    computeWaveform: computeWaveform,
    computeBlechAndStress: computeBlechAndStress,
    solve2DElectroThermal: solve2DElectroThermal,
    runMonteCarlo: runMonteCarlo
  };
}));
