/*
 * DLA MilSpec Finder — Live 3D C-SAM (Scanning Acoustic Microscopy) & Dye-Penetrant Confirmation UI & Renderer
 * Hyper-realistic pixel-buffer ultrasonic acoustic field, multi-lobe Gabor B-Scan tomograms,
 * Snell-refracted 3D immersion tank cutaway (with bottom THRU-Scan Rx transducer & 3D wire bonds),
 * Brightfield / 365 nm UV metallographic cross-sections, 2.5x Magnifying Loupe, Calibrated Caliper,
 * Split-Screen Golden Wipe Comparator, and synchronized RF / Envelope / FFT A-Scan Oscilloscope.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var dataApi = root.Csam3dData || (typeof require === 'function' ? require('./csam-3d-data.js') : null);
  var api = factory(root, dataApi);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Csam3dEngine = api;
  }
}(function (root, Data) {
  'use strict';

  var LOGICAL_W = 820;
  var LOGICAL_H = 500;
  var AC_W = 280;
  var AC_H = 192;
  var BS_W = 280;
  var BS_H = 180;
  var SPECKLE_SIZE = 256;
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var THEME_KEY = 'dla-milspec-theme-v1';

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function degToRad(d) {
    return (d * Math.PI) / 180;
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function svgEl(tag, attrs) {
    var n = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
    }
    return n;
  }

  // Deterministic PRNG & precomputed ultrasonic silica speckle LUT
  function createRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  var SPECKLE_LUT = (function buildSpeckleLut() {
    var raw = new Float32Array(SPECKLE_SIZE * SPECKLE_SIZE);
    var smooth = new Float32Array(SPECKLE_SIZE * SPECKLE_SIZE);
    var rng = createRng(0x51a9c3d7);
    var i, x, y;
    for (i = 0; i < raw.length; i += 1) {
      var u1 = Math.max(1e-5, rng());
      var u2 = rng();
      raw[i] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    }
    for (y = 0; y < SPECKLE_SIZE; y += 1) {
      var ym = (y - 1 + SPECKLE_SIZE) % SPECKLE_SIZE;
      var yp = (y + 1) % SPECKLE_SIZE;
      for (x = 0; x < SPECKLE_SIZE; x += 1) {
        var xm = (x - 1 + SPECKLE_SIZE) % SPECKLE_SIZE;
        var xp = (x + 1) % SPECKLE_SIZE;
        var sum =
          raw[y * SPECKLE_SIZE + x] * 4 +
          raw[y * SPECKLE_SIZE + xm] * 2 +
          raw[y * SPECKLE_SIZE + xp] * 2 +
          raw[ym * SPECKLE_SIZE + x] * 2 +
          raw[yp * SPECKLE_SIZE + x] * 2 +
          raw[ym * SPECKLE_SIZE + xm] +
          raw[ym * SPECKLE_SIZE + xp] +
          raw[yp * SPECKLE_SIZE + xm] +
          raw[yp * SPECKLE_SIZE + xp];
        smooth[y * SPECKLE_SIZE + x] = clamp(sum / 10, -2.5, 2.5);
      }
    }
    return smooth;
  }());

  function sampleSpeckle(u, v) {
    var fx = ((u % 1) + 1) % 1 * (SPECKLE_SIZE - 1);
    var fy = ((v % 1) + 1) % 1 * (SPECKLE_SIZE - 1);
    var ix = Math.floor(fx);
    var iy = Math.floor(fy);
    var tx = fx - ix;
    var ty = fy - iy;
    var ix1 = (ix + 1) % SPECKLE_SIZE;
    var iy1 = (iy + 1) % SPECKLE_SIZE;
    var a = SPECKLE_LUT[iy * SPECKLE_SIZE + ix];
    var b = SPECKLE_LUT[iy * SPECKLE_SIZE + ix1];
    var c = SPECKLE_LUT[iy1 * SPECKLE_SIZE + ix];
    var d = SPECKLE_LUT[iy1 * SPECKLE_SIZE + ix1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
  }

  function fbmNoise(x, y, seedShift) {
    var sx = x + seedShift * 1.7;
    var sy = y - seedShift * 2.3;
    return (
      0.55 * Math.sin(sx * 9.3 + sy * 7.1) * Math.cos(sx * 5.7 - sy * 11.4) +
      0.30 * Math.sin(sx * 19.2 - sy * 15.8 + 1.1) +
      0.15 * Math.cos(sx * 37.5 + sy * 31.2 - 0.6)
    );
  }

  // Precomputed 256-entry RGB LUTs mapping signed amplitude s in [-1, 1] -> RGBA
  var PALETTE_LUTS = (function buildPaletteLuts() {
    var out = {};
    function makeLut(fn) {
      var arr = new Uint8ClampedArray(256 * 4);
      for (var i = 0; i < 256; i += 1) {
        var s = (i / 127.5) - 1;
        var rgb = fn(clamp(s, -1, 1));
        arr[i * 4] = clamp(Math.round(rgb[0]), 0, 255);
        arr[i * 4 + 1] = clamp(Math.round(rgb[1]), 0, 255);
        arr[i * 4 + 2] = clamp(Math.round(rgb[2]), 0, 255);
        arr[i * 4 + 3] = 255;
      }
      return arr;
    }

    // phase_red: negative -> vibrant crimson/magenta-red, 0 -> deep navy, positive -> ice blue-white
    out.phase_red = makeLut(function (s) {
      if (s < 0) {
        var n = Math.pow(-s, 0.78);
        return [lerp(10, 248, n), lerp(16, 46, n * 0.72), lerp(32, 98, n * 0.85)];
      }
      var p = Math.pow(s, 0.84);
      return [lerp(10, 224, p), lerp(16, 242, p * 0.96), lerp(32, 254, Math.min(1, p * 1.08))];
    });

    // grayscale: dark zero, cool silver positive, high-contrast bright rimmed negative
    out.grayscale = makeLut(function (s) {
      if (s < 0) {
        var n = Math.pow(-s, 0.82);
        return [lerp(18, 250, n * 0.92), lerp(18, 215, n * 0.85), lerp(22, 198, n * 0.8)];
      }
      var p = Math.pow(s, 0.88);
      var g = lerp(12, 242, p);
      return [g * 0.96, g * 0.99, Math.min(255, g * 1.03)];
    });

    // ironbow: dark violet -> magenta -> ember -> gold -> white
    out.ironbow = makeLut(function (s) {
      var u = Math.abs(s);
      if (s < 0) u = Math.min(1, 0.25 + u * 0.75);
      if (u < 0.25) {
        var t1 = u / 0.25;
        return [lerp(8, 76, t1), lerp(6, 18, t1), lerp(20, 128, t1)];
      }
      if (u < 0.55) {
        var t2 = (u - 0.25) / 0.30;
        return [lerp(76, 212, t2), lerp(18, 42, t2), lerp(128, 88, t2)];
      }
      if (u < 0.82) {
        var t3 = (u - 0.55) / 0.27;
        return [lerp(212, 250, t3), lerp(42, 178, t3), lerp(88, 24, t3)];
      }
      var t4 = (u - 0.82) / 0.18;
      return [lerp(250, 255, t4), lerp(178, 252, t4), lerp(24, 218, t4)];
    });

    // tof_depth: depth/polarity false-color (teal shallow -> emerald mid -> amber/red delam)
    out.tof_depth = makeLut(function (s) {
      if (s < 0) {
        var n = Math.pow(-s, 0.76);
        return [lerp(12, 251, n), lerp(24, 113, n * 0.6), lerp(44, 52, n * 0.45)];
      }
      var p = Math.pow(s, 0.85);
      if (p < 0.5) {
        var q = p / 0.5;
        return [lerp(8, 16, q), lerp(20, 185, q), lerp(38, 168, q)];
      }
      var q2 = (p - 0.5) / 0.5;
      return [lerp(16, 232, q2), lerp(185, 248, q2), lerp(168, 255, q2)];
    });

    return out;
  }());

  function lookupRgb(paletteId, signedVal) {
    var lut = PALETTE_LUTS[paletteId] || PALETTE_LUTS.phase_red;
    var idx = clamp(Math.round((clamp(signedVal, -1, 1) + 1) * 127.5), 0, 255) * 4;
    return [lut[idx], lut[idx + 1], lut[idx + 2]];
  }

  function buildGoldenHealthyModeId(comm) {
    if (!comm || !comm.modes) return null;
    for (var i = 0; i < comm.modes.length; i += 1) {
      if (comm.modes[i].isHealthy) return comm.modes[i].id;
    }
    return comm.modes[0] ? comm.modes[0].id : null;
  }

  function mountCsam3dLab(rootEl) {
    if (!rootEl || !Data) return null;

    var comm0 = Data.CSAM_COMMODITIES[0];
    var state = {
      commodityId: comm0.id,
      modeId: comm0.modes[1].id, // Active Die Surface Delamination for clear initial demo
      viewMode: '3d_tank',       // '3d_tank' | 'c_scan' | 't_scan' | 'b_scan' | 'dye_confirm'
      scanSide: 'top',           // 'top' | 'backside'
      specTier: 'jstd020_qual',  // 'jstd020_qual' | 'mil883_2030' | 'nasa_pem_space'
      palette: 'phase_red',      // 'phase_red' | 'grayscale' | 'ironbow' | 'tof_depth'
      realismTier: 'realistic',  // 'obvious' | 'realistic' | 'expert'
      defectIntensity: 'realistic',
      freqMhz: 50,
      gateStartPct: 42,
      gateWidthPct: 14,
      gainDb: 20,
      scanlineY: 50,
      soakMinutes: 0,
      surfaceBubbles: false,
      packageWarpage: false,
      dyeChem: 'epodye_green',   // 'epodye_green' | 'rhodamine_red'
      yawDeg: -28,
      tiltDeg: 32,
      zoom: 1.0,
      probeRegion: 'defect',     // 'defect' | 'bonded' | 'lead_edge'
      probeNorm: { x: 0.50, y: 0.50 },
      pointerNorm: { x: 0.50, y: 0.50 },
      loupeActive: false,
      caliperActive: false,
      caliperPts: [],
      compareActive: false,
      compareSplitPct: 50,
      oscMode: 'rf',             // 'rf' | 'env' | 'fft'
      showGoldenOverlay: false,
      showQuadrants: false,
      uvOnlyMode: false,
      activeHubTab: 'forensic',  // 'forensic' | 'equipment' | 'dye' | 'calc' | 'specs' | 'artifacts'
      dyeStepIdx: 0,
      specFilter: '',
      blindActive: false,
      blindScore: 0,
      blindStreak: 0,
      blindCount: 0,
      blindFeedback: '',
      dyeSim: {
        method: 'pem_vac_epoxy',
        csamPhaseInverted: true,
        surfaceBreaking: true,
        dyeObserved: true,
        vacuumInHg: 18,
        bakedBeforeDye: true,
        curedBeforeCut: true
      },
      calcState: {
        mat1: 'emc',
        mat2: 'air',
        txFreq: 75,
        txFocal: 12.7,
        txAper: 6.35,
        txMat: 'emc',
        txDepth: 0.85,
        totalVoid: 34,
        singleVoid: 14,
        cornerVoid: 8,
        quadVoid: 42,
        pkgType: 'leadframe',
        activeDie: 0,
        bondArea: 12,
        surfBreak: false,
        snellMat: 'emc',
        snellWaterShift: 1.5,
        snellFocal: 12.7,
        snellAper: 6.35,
        waterMat: 'emc',
        waterSoakMin: 35,
        waterGapUm: 2.0
      }
    };

    var canvas = null;
    var ctx = null;

    // Offscreen compositing & pixel-buffer canvases
    function makeBufCanvas(w, h) {
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    var offCanvas = makeBufCanvas(LOGICAL_W, LOGICAL_H);
    var offCtx = offCanvas.getContext('2d');
    var cmpCanvas = makeBufCanvas(LOGICAL_W, LOGICAL_H);
    var cmpCtx = cmpCanvas.getContext('2d');
    var acCanvas = makeBufCanvas(AC_W, AC_H);
    var acCtx = acCanvas.getContext('2d');
    var acImg = acCtx.createImageData(AC_W, AC_H);
    var bsCanvas = makeBufCanvas(BS_W, BS_H);
    var bsCtx = bsCanvas.getContext('2d');
    var bsImg = bsCtx.createImageData(BS_W, BS_H);

    // Precomputed inorganic silica filler specks for metallography
    var SILICA_GRAINS = (function () {
      var r = createRng(0x8832030);
      var list = [];
      for (var i = 0; i < 110; i += 1) {
        list.push({
          nx: r(),
          ny: r(),
          rad: 2.2 + r() * 4.4,
          rot: r() * Math.PI * 2,
          tone: r()
        });
      }
      return list;
    }());

    // Precomputed surface bubbles on C-scan / T-scan
    var BUBBLE_CENTERS = [
      { x: 0.28, y: 0.34, r: 0.032 },
      { x: 0.67, y: 0.41, r: 0.026 },
      { x: 0.43, y: 0.71, r: 0.036 },
      { x: 0.74, y: 0.66, r: 0.024 },
      { x: 0.22, y: 0.60, r: 0.028 }
    ];

    // Control element refs
    var viewBtnRefs = {};
    var realismBtnRefs = {};
    var oscBtnRefs = {};
    var hubTabRefs = {};
    var commSelRef = null;
    var modeSelRef = null;
    var specSelRef = null;
    var palSelRef = null;
    var sideTopBtnRef = null;
    var sideBackBtnRef = null;
    var freqSlRef = null;
    var freqValRef = null;
    var gateStartSlRef = null;
    var gateStartValRef = null;
    var gateWidthSlRef = null;
    var gateWidthValRef = null;
    var gainSlRef = null;
    var gainValRef = null;
    var scanSlRef = null;
    var scanValRef = null;
    var soakSlRef = null;
    var soakValRef = null;
    var compareBtnRef = null;
    var compareBarRef = null;
    var compareSlRef = null;
    var compareValRef = null;
    var loupeBtnRef = null;
    var caliperBtnRef = null;
    var bubblesBtnRef = null;
    var warpBtnRef = null;
    var dyeChemBtnRef = null;
    var quadBtnRef = null;
    var uvBtnRef = null;
    var goldenRefBtnRef = null;
    var probeDefBtnRef = null;
    var probeBondBtnRef = null;
    var probeEdgeBtnRef = null;
    var ascanSvgRef = null;
    var ascanBadgeRef = null;
    var kpiGridRef = null;
    var verdictBoxRef = null;
    var guideHostRef = null;
    var blindBoxRef = null;
    var blindStatusRef = null;

    function getRealismInfo(rId) {
      var raw = Data.getRealismTier ? Data.getRealismTier(rId || state.realismTier) : null;
      var t = raw || { id: 'realistic', name: 'Production Realistic', badge: 'PRODUCTION', widthScale: 0.85, contrastScale: 0.84, noiseAmp: 0.08 };
      var cScale = t.contrastScale !== undefined ? t.contrastScale : 0.84;
      var nAmp = t.noiseAmp !== undefined ? t.noiseAmp : 0.08;
      return {
        id: t.id || 'realistic',
        name: t.name || 'Realistic',
        badge: t.badge || 'PRODUCTION',
        label: t.badge || t.name || 'REALISTIC',
        widthScale: t.widthScale !== undefined ? t.widthScale : 0.85,
        contrastScale: cScale,
        noiseAmp: nAmp,
        defectIntensity: cScale,
        noiseScale: clamp(nAmp / 0.08, 0.3, 2.2)
      };
    }

    function getCommodityAndMode(st) {
      var comm = Data.CSAM_COMMODITIES.find(function (c) { return c.id === st.commodityId; }) || Data.CSAM_COMMODITIES[0];
      var mode = comm.modes.find(function (m) { return m.id === st.modeId; }) || comm.modes[0];
      return { comm: comm, mode: mode };
    }

    // Defect Spatial Field Mask in normalized coords u,v in [0..1]
    // Returns { delam: 0..1, popcornWing: 0..1, cornerVoid: 0..1, surfaceCrack: 0..1, dieZone: bool, paddleZone: bool }
    function evaluateDefectFieldAt(u, v, comm, mode, freqMhz) {
      var dx = u - 0.5;
      var dy = v - 0.5;
      var rDist = Math.hypot(dx, dy);
      var ang = Math.atan2(dy, dx);
      var org = fbmNoise(u * 2.8, v * 2.8, mode.defectDepthPct * 0.13);
      var orgFine = fbmNoise(u * 6.5 + 1.3, v * 6.5 - 0.8, 3.7);

      var inDie = false;
      var inPaddle = false;
      var edgeProximity = 0;

      if (comm.id === 'qfp_soic') {
        inDie = Math.abs(dx) <= 0.12 && Math.abs(dy) <= 0.14;
        inPaddle = Math.abs(dx) <= 0.18 && Math.abs(dy) <= 0.21;
        edgeProximity = Math.max(Math.abs(dx) / 0.19, Math.abs(dy) / 0.22);
      } else if (comm.id === 'qfn_epad') {
        inDie = Math.abs(dx) <= 0.15 && Math.abs(dy) <= 0.17;
        inPaddle = Math.abs(dx) <= 0.23 && Math.abs(dy) <= 0.25;
        edgeProximity = Math.max(Math.abs(dx) / 0.24, Math.abs(dy) / 0.26);
      } else if (comm.id === 'pbga_lga') {
        inDie = Math.abs(dx) <= 0.17 && Math.abs(dy) <= 0.20;
        inPaddle = Math.abs(dx) <= 0.24 && Math.abs(dy) <= 0.26;
        edgeProximity = Math.max(Math.abs(dx) / 0.22, Math.abs(dy) / 0.24);
      } else if (comm.id === 'flipchip') {
        inDie = Math.abs(dx) <= 0.24 && Math.abs(dy) <= 0.26;
        inPaddle = inDie;
        edgeProximity = Math.max(Math.abs(dx) / 0.24, Math.abs(dy) / 0.26);
      } else if (comm.id === 'power_die') {
        inDie = Math.abs(dx) <= 0.22 && Math.abs(dy) <= 0.25;
        inPaddle = Math.abs(dx) <= 0.30 && Math.abs(dy) <= 0.32;
        edgeProximity = Math.max(Math.abs(dx) / 0.25, Math.abs(dy) / 0.28);
      } else if (comm.id === 'mlcc_cer') {
        inDie = Math.abs(dx) <= 0.24 && Math.abs(dy) <= 0.26;
        inPaddle = inDie;
        edgeProximity = Math.abs(dx) / 0.26;
      } else if (comm.id === 'hermetic_lid') {
        inDie = Math.abs(dx) <= 0.14 && Math.abs(dy) <= 0.16;
        inPaddle = Math.abs(dx) <= 0.34 && Math.abs(dy) <= 0.34;
        edgeProximity = Math.max(Math.abs(dx) / 0.35, Math.abs(dy) / 0.35);
      } else {
        inDie = Math.abs(dx) <= 0.20 && Math.abs(dy) <= 0.20;
        inPaddle = Math.abs(dx) <= 0.26 && Math.abs(dy) <= 0.26;
        edgeProximity = Math.max(Math.abs(dx) / 0.25, Math.abs(dy) / 0.25);
      }

      if (mode.isHealthy) {
        return { delam: 0, popcornWing: 0, cornerVoid: 0, inDie: inDie, inPaddle: inPaddle };
      }

      // Artifact: Polyimide die coat has positive/moderate mild halo on C-scan but low R mismatch
      if (mode.artifactType === 'polyimide') {
        var piEdge = clamp(1 - Math.abs(rDist - 0.11) / 0.045, 0, 1);
        return { delam: piEdge * 0.42, popcornWing: 0, cornerVoid: 0, inDie: inDie, inPaddle: inPaddle };
      }

      var delam = 0;
      var popcornWing = 0;
      var cornerVoid = 0;
      var mid = mode.id;

      if (mode.fullLengthSurfaceBreaking || mode.surfaceBreaking) {
        // Wedge delamination advancing from left external lead/package edge inward
        var xProgress = clamp((0.52 - u) / 0.44, 0, 1);
        var bandY = Math.abs(dy + 0.04 * Math.sin(u * 12) + 0.05 * org) < (0.14 + 0.09 * xProgress);
        if (u > 0.08 && u < 0.46 && bandY) {
          delam = clamp(0.65 + 0.35 * (0.5 + 0.5 * orgFine), 0, 1);
        }
      } else if (mode.hasPopcornWingCrack || mid.indexOf('popcorn') !== -1) {
        // Die paddle / central delam + dendritic oblique 45-degree wing cracks
        if (inPaddle && (rDist + 0.045 * org) < 0.23) {
          delam = clamp(0.76 + 0.24 * orgFine, 0, 1);
        }
        var wDx = dx - 0.16;
        var wDy = Math.abs(dy);
        if (wDx > -0.02 && wDx < 0.25 && Math.abs(wDy - (wDx * 0.48 + 0.03 * org)) < 0.028) {
          popcornWing = 0.92;
        }
        var wLx = -dx - 0.16;
        if (wLx > -0.02 && wLx < 0.22 && Math.abs(wDy - (wLx * 0.42 + 0.025 * orgFine)) < 0.026) {
          popcornWing = Math.max(popcornWing, 0.85);
        }
      } else if (mid.indexOf('flex') !== -1) {
        // 45-degree MLCC flex crack propagating from lower-left termination corner
        var flexDist = Math.abs((u - 0.27) - (v - 0.64) * 0.62 + 0.02 * org);
        if (v > 0.50 && u > 0.22 && u < 0.44 && flexDist < 0.024) {
          delam = 0.94;
        }
      } else if (mid.indexOf('seal') !== -1 || mid.indexOf('braze') !== -1) {
        // Localized breach in bottom-right hermetic Kovar seal/braze ring
        if (u > 0.58 && u < 0.84 && v > 0.72 && v < 0.86 && (org > -0.35)) {
          delam = 0.90;
        }
      } else if (mid.indexOf('corner') !== -1 || mid.indexOf('quadrant') !== -1) {
        // Corner clusters + quadrant stress voids inside attach zone (TM 2030)
        var cDist = Math.hypot(Math.abs(dx) - 0.14, Math.abs(dy) - 0.15);
        if (cDist + 0.02 * org < 0.072) cornerVoid = 0.92;
        if (inPaddle && Math.hypot(dx - 0.04, dy + 0.03) + 0.018 * orgFine < 0.065) delam = 0.85;
      } else if (mid.indexOf('bump') !== -1 || mid.indexOf('c4') !== -1 || mid.indexOf('fillet') !== -1) {
        // Underfill voids around C4 bump array or meniscus perimeter separation
        if (mid.indexOf('bump') !== -1 || mid.indexOf('c4') !== -1) {
          var hole1 = Math.hypot(dx + 0.09, dy - 0.06) + 0.015 * org < 0.062;
          var hole2 = Math.hypot(dx - 0.11, dy + 0.07) + 0.015 * orgFine < 0.054;
          var hole3 = Math.hypot(dx - 0.02, dy - 0.01) + 0.01 * org < 0.036;
          if (hole1 || hole2 || hole3) delam = 0.92;
        } else if (inDie && edgeProximity + 0.08 * org > 0.84) {
          delam = 0.88;
        }
      } else if (mid.indexOf('porosity') !== -1) {
        // Dispersed sintered-Ag micro-porosity pockets across die attach
        if (inDie && orgFine > 0.24) {
          delam = clamp((orgFine - 0.24) * 2.1, 0.25, 0.88);
        }
      } else if (mid.indexOf('water_false_adhesion') !== -1) {
        // Perimeter QFN exposed pad delam (strongly affected by water ingress decay)
        if (inPaddle && edgeProximity + 0.06 * org > 0.78) {
          delam = 0.88;
        }
      } else {
        // General ragged delamination island inside active die or attach plane
        var islandDist = Math.hypot(dx * 1.15 - 0.02, dy * 1.05 + 0.01) + 0.042 * org + 0.02 * orgFine;
        var thresh = freqMhz >= 100 ? 0.125 : 0.14;
        if ((inPaddle || inDie) && islandDist < thresh) {
          delam = clamp(0.75 + 0.25 * (1 - islandDist / thresh), 0, 1);
        }
      }

      return {
        delam: delam,
        popcornWing: popcornWing,
        cornerVoid: cornerVoid,
        inDie: inDie,
        inPaddle: inPaddle
      };
    }

    // Check water ingress decay spatially (capillary wicks fastest near edge & full soak)
    function computeLocalWaterFactor(u, v, mode, soakMinutes, evalData) {
      var effSoak = mode.artifactType === 'water_filled' ? Math.max(22, soakMinutes || 0) : (soakMinutes || 0);
      if (effSoak <= 0 || mode.isHealthy || mode.artifactType === 'polyimide') return 0;
      var fillFrac = evalData && evalData.waterDecay ? evalData.waterDecay.fillFraction : 0;
      if (fillFrac <= 0.01) return 0;
      // Surface-breaking defects wick edge-to-center; trapped buried voids barely fill (0.25x)
      var breachBoost = (mode.fullLengthSurfaceBreaking || mode.surfaceBreaking || mode.artifactType === 'water_filled') ? 1.0 : 0.25;
      var edgeBias = clamp(Math.hypot(u - 0.5, v - 0.5) * 1.7 + 0.35, 0.35, 1.0);
      return clamp(fillFrac * breachBoost * edgeBias, 0, 0.94);
    }

    // -------------------------------------------------------------------------
    // PIXEL-BUFFER RENDERER 1: Planar C-Scan & THRU-Scan (T-Scan)
    // -------------------------------------------------------------------------
    function drawCScanOrTScanView(tCtx, rState, evalData) {
      var pair = getCommodityAndMode(rState);
      var comm = pair.comm;
      var mode = pair.mode;
      var isTScan = rState.viewMode === 't_scan';
      var realism = getRealismInfo(rState.realismTier);

      tCtx.fillStyle = '#040914';
      tCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Scan frame layout
      var gx = 62;
      var gy = 54;
      var gw = 696;
      var gh = 398;

      // Compute gate coupling efficiency to defect plane
      var gateCenter = rState.gateStartPct + rState.gateWidthPct * 0.5;
      var gateHalf = Math.max(4, rState.gateWidthPct * 0.5);
      var dDiff = Math.abs(mode.defectDepthPct - gateCenter);
      var gateMatch = isTScan ? 1.0 : clamp(1.15 - Math.max(0, dDiff - gateHalf * 0.65) / 14, 0.08, 1.0);
      var gainScale = clamp(0.65 + rState.gainDb / 42, 0.55, 1.45);
      var psfTight = clamp((rState.freqMhz - 15) / 110, 0, 1); // higher MHz = sharper bumps & finer scatter

      var data = acImg.data;
      var pIdx = 0;

      for (var py = 0; py < AC_H; py += 1) {
        var v = py / (AC_H - 1);
        var dy = v - 0.5;
        for (var px = 0; px < AC_W; px += 1) {
          var u = px / (AC_W - 1);
          var dx = u - 0.5;

          // Package silhouette bounds
          var pkgW = comm.id === 'mlcc_cer' ? 0.42 : 0.43;
          var pkgH = comm.id === 'mlcc_cer' ? 0.31 : 0.42;
          var inPkg = Math.abs(dx) <= pkgW && Math.abs(dy) <= pkgH;

          // Water bath border outside package
          if (!inPkg) {
            var bathSpeck = sampleSpeckle(u * 4, v * 4) * 0.03;
            var bathCol = isTScan ? [16 + bathSpeck * 40, 152 + bathSpeck * 40, 185] : [6 + Math.max(0, bathSpeck) * 40, 14, 28];
            data[pIdx++] = bathCol[0];
            data[pIdx++] = bathCol[1];
            data[pIdx++] = bathCol[2];
            data[pIdx++] = 255;
            continue;
          }

          // Ultrasonic silica filler / ceramic grain speckle
          var grainFreq = comm.id === 'power_die' ? 28 : (comm.id === 'mlcc_cer' ? 22 : (11 + 8 * psfTight));
          var speck = sampleSpeckle(u * grainFreq, v * grainFreq);
          var speckFine = sampleSpeckle(u * 33 + 0.3, v * 33 + 0.7);
          var noiseAmt = (0.045 + 0.04 * (1 - realism.defectIntensity)) * realism.noiseScale;

          var df = evaluateDefectFieldAt(u, v, comm, mode, rState.freqMhz);

          // Structural reflection / transmission map per package anatomy
          var structAmp = 0.22; // nominal EMC background echo at gated depth
          var structTrans = 0.88; // nominal T-scan transmission

          if (comm.id === 'qfp_soic') {
            var inLeadBand = Math.max(Math.abs(dx), Math.abs(dy)) > 0.23;
            if (inLeadBand) {
              var fingerPhaseX = Math.sin(u * 94) > 0.25 && Math.abs(dy) > 0.24;
              var fingerPhaseY = Math.sin(v * 74) > 0.25 && Math.abs(dx) > 0.24;
              if (fingerPhaseX || fingerPhaseY) {
                structAmp = 0.56;
                structTrans = 0.72;
              }
            } else if (df.inDie) {
              structAmp = 0.52;
              structTrans = 0.84;
            } else if (df.inPaddle) {
              structAmp = 0.44;
              structTrans = 0.76;
            }
          } else if (comm.id === 'qfn_epad') {
            var qfnEdgePads = (Math.max(Math.abs(dx), Math.abs(dy)) > 0.34) && (Math.sin(u * 78) > 0.3 || Math.sin(v * 64) > 0.3);
            if (qfnEdgePads) {
              structAmp = 0.58;
              structTrans = 0.74;
            } else if (df.inDie) {
              structAmp = 0.54;
              structTrans = 0.84;
            } else if (df.inPaddle) {
              structAmp = 0.48;
              structTrans = 0.76;
            }
          } else if (comm.id === 'pbga_lga') {
            if (df.inDie) {
              structAmp = 0.56;
              structTrans = 0.84;
            } else if (df.inPaddle) {
              structAmp = 0.38;
              structTrans = 0.78;
            } else {
              var bx = Math.sin((u - 0.14) * Math.PI * 18);
              var by = Math.sin((v - 0.14) * Math.PI * 18);
              if (bx * bx + by * by > 1.35 && Math.max(Math.abs(dx), Math.abs(dy)) < 0.38) {
                structAmp = 0.42;
                structTrans = 0.68;
              }
            }
          } else if (comm.id === 'flipchip') {
            if (df.inDie) {
              // Frequency-dependent Gaussian PSF on C4 bump grid!
              var gxB = ((u - 0.26) / 0.48) * 10;
              var gyB = ((v - 0.24) / 0.52) * 8;
              var bdx = gxB - Math.round(gxB);
              var bdy = gyB - Math.round(gyB);
              var bR2 = bdx * bdx + bdy * bdy;
              var psfSigma2 = lerp(0.28, 0.075, psfTight);
              var bumpVal = Math.exp(-bR2 / psfSigma2);
              structAmp = 0.30 + bumpVal * 0.58;
              structTrans = 0.86 - bumpVal * 0.22;
            } else {
              structAmp = 0.14;
              structTrans = 0.90;
            }
          } else if (comm.id === 'power_die') {
            if (df.inDie) {
              structAmp = 0.54 + speckFine * 0.08;
              structTrans = 0.80;
            } else if (df.inPaddle) {
              structAmp = 0.46;
              structTrans = 0.74;
            }
          } else if (comm.id === 'mlcc_cer') {
            if (Math.abs(dx) > 0.25) {
              structAmp = 0.62;
              structTrans = 0.70;
            } else {
              var plateWave = Math.sin(v * 145) * 0.08;
              structAmp = 0.38 + plateWave;
              structTrans = 0.82;
            }
          } else if (comm.id === 'hermetic_lid') {
            var inRing = (Math.abs(dx) > 0.28 && Math.abs(dx) < 0.39) || (Math.abs(dy) > 0.28 && Math.abs(dy) < 0.39);
            if (inRing) {
              structAmp = 0.66;
              structTrans = 0.78;
            } else if (df.inDie) {
              structAmp = 0.58;
              structTrans = 0.82;
            } else {
              structAmp = 0.20;
              structTrans = 0.15;
            }
          }

          // Die-edge diffraction halo (bright/dark ring artifact even on healthy silicon edges!)
          if (df.inDie) {
            var dEdge = Math.min(Math.abs(Math.abs(dx) - (comm.id === 'qfp_soic' ? 0.12 : 0.18)), Math.abs(Math.abs(dy) - (comm.id === 'qfp_soic' ? 0.14 : 0.20)));
            if (dEdge < 0.016) {
              structAmp *= 0.45;
              structTrans *= 0.68;
            }
          }

          // Apply defect field (phase inversion in C-scan, blackout in T-scan)
          var rawDef = Math.max(df.delam, df.popcornWing, df.cornerVoid);
          var signedVal = structAmp + speck * noiseAmt;
          var transVal = structTrans + speck * 0.035;

          if (rawDef > 0.01) {
            if (mode.artifactType === 'polyimide') {
              // Polyimide film shows amber/positive contrast in C-scan, NO blackout in T-scan
              signedVal = lerp(signedVal, 0.78, rawDef * gateMatch);
              transVal = lerp(transVal, 0.78, rawDef * 0.4);
            } else {
              // Genuine air-gap delamination: water ingress reduces contrast!
              var waterW = computeLocalWaterFactor(u, v, mode, rState.soakMinutes, evalData);
              var effStrength = rawDef * realism.defectIntensity * gateMatch * (1 - waterW * 0.88);
              // Negative -R polarity echo, softened toward positive when water-filled
              var defSign = lerp(-0.98, 0.42, waterW);
              signedVal = lerp(signedVal, defSign, clamp(effStrength * 1.15, 0, 1));
              // Air blocks nearly 100% of THRU-scan acoustic energy unless water fills crack!
              transVal = lerp(transVal, lerp(0.02, 0.56, waterW), rawDef * clamp(realism.defectIntensity * 1.15, 0, 1));
            }
          }

          // Surface Bubbles Artifact overlay (Fresnel white ring + deep shadow interior)
          if (rState.surfaceBubbles) {
            for (var bi = 0; bi < BUBBLE_CENTERS.length; bi += 1) {
              var bb = BUBBLE_CENTERS[bi];
              var bd = Math.hypot(u - bb.x, v - bb.y);
              if (bd < bb.r) {
                var rim = Math.exp(-Math.pow((bd - bb.r * 0.85) / (bb.r * 0.16), 2));
                signedVal = rim > 0.45 ? 0.92 : -0.72 * (1 - bd / bb.r);
                transVal = 0.03;
              }
            }
          }

          var rgb;
          if (isTScan) {
            var tv = clamp(transVal * (0.85 + rState.gainDb / 60), 0.01, 1.0);
            rgb = [
              lerp(2, 165, Math.pow(tv, 1.15)),
              lerp(5, 243, Math.pow(tv, 0.92)),
              lerp(12, 252, Math.pow(tv, 0.85))
            ];
          } else {
            rgb = lookupRgb(rState.palette, clamp(signedVal * gainScale, -1, 1));
          }

          data[pIdx++] = rgb[0];
          data[pIdx++] = rgb[1];
          data[pIdx++] = rgb[2];
          data[pIdx++] = 255;
        }
      }

      acCtx.putImageData(acImg, 0, 0);

      // Blit upsampled acoustic field onto scan frame with crisp contrast
      tCtx.save();
      tCtx.imageSmoothingEnabled = true;
      tCtx.drawImage(acCanvas, gx, gy, gw, gh);
      tCtx.restore();

      tCtx.strokeStyle = '#334155';
      tCtx.lineWidth = 1.5;
      tCtx.strokeRect(gx, gy, gw, gh);

      // Header telemetry
      tCtx.fillStyle = '#22d3ee';
      tCtx.font = 'bold 12px system-ui, sans-serif';
      var titlePrefix = isTScan ? 'THRU-SCAN (T-SCAN) ACOUSTIC SHADOWGRAM' : 'PLANAR GATED C-SCAN IMAGING';
      tCtx.fillText(titlePrefix + ' — ' + comm.name + ' @ ' + rState.freqMhz + ' MHz (' + realism.label.toUpperCase() + ')', gx, 28);

      tCtx.fillStyle = '#94a3b8';
      tCtx.font = '11px ui-monospace, monospace';
      var soakTag = rState.soakMinutes > 0 ? (' | Water Soak: ' + rState.soakMinutes + ' min') : '';
      var bubTag = rState.surfaceBubbles ? ' | +SURFACE BUBBLES' : '';
      tCtx.fillText('Gate: ' + rState.gateStartPct + '%–' + (rState.gateStartPct + rState.gateWidthPct) + '% | Gain: +' + rState.gainDb + ' dB' + soakTag + bubTag, gx, 45);

      // Q-BAM Y-scanline overlay
      var slY = gy + gh * (rState.scanlineY / 100);
      tCtx.save();
      tCtx.strokeStyle = 'rgba(34, 211, 238, 0.78)';
      tCtx.lineWidth = 1.4;
      tCtx.setLineDash([7, 5]);
      tCtx.beginPath();
      tCtx.moveTo(gx, slY);
      tCtx.lineTo(gx + gw, slY);
      tCtx.stroke();
      tCtx.restore();
      tCtx.fillStyle = '#22d3ee';
      tCtx.font = 'bold 10px ui-monospace, monospace';
      tCtx.fillText('B-SCAN Y = ' + rState.scanlineY + '%', gx + gw - 102, slY - 5);

      // Optional MIL-STD-883 TM 2030 4-Quadrant Grid overlay
      if (rState.showQuadrants) {
        var qx = gx + gw * 0.34;
        var qy = gy + gh * 0.28;
        var qw = gw * 0.32;
        var qh = gh * 0.44;
        tCtx.save();
        tCtx.strokeStyle = '#fbbf24';
        tCtx.lineWidth = 1.6;
        tCtx.setLineDash([5, 3]);
        tCtx.strokeRect(qx, qy, qw, qh);
        tCtx.beginPath();
        tCtx.moveTo(qx + qw * 0.5, qy); tCtx.lineTo(qx + qw * 0.5, qy + qh);
        tCtx.moveTo(qx, qy + qh * 0.5); tCtx.lineTo(qx + qw, qy + qh * 0.5);
        tCtx.stroke();
        tCtx.restore();
        var qMax = Number.isFinite(mode.maxQuadrantPct) ? mode.maxQuadrantPct : 0;
        var qBase = Number.isFinite(mode.dieAttachTotalPct) ? mode.dieAttachTotalPct : 0;
        var qOther = Math.max(0, Math.round((qBase * 4 - qMax) / 3));
        var qVals = [qMax, Math.min(qMax, Math.round(qOther * 1.1)), Math.min(qMax, qOther), Math.max(0, Math.round(qOther * 0.85))];
        var qLabels = ['Q1: ', 'Q2: ', 'Q3: ', 'Q4: '];
        var qPos = [[qx + 8, qy + 18], [qx + qw * 0.5 + 8, qy + 18], [qx + 8, qy + qh * 0.5 + 18], [qx + qw * 0.5 + 8, qy + qh * 0.5 + 18]];
        qLabels.forEach(function (ql, idx) {
          var vPct = qVals[idx];
          tCtx.fillStyle = 'rgba(15, 23, 42, 0.82)';
          tCtx.fillRect(qPos[idx][0] - 4, qPos[idx][1] - 12, 68, 16);
          tCtx.fillStyle = vPct > 70 ? '#fb7185' : '#fde047';
          tCtx.font = 'bold 10px ui-monospace, monospace';
          tCtx.fillText(ql + vPct + '%', qPos[idx][0], qPos[idx][1]);
        });
      }

      // Live A-Scan Probe Crosshair
      var prX = gx + gw * rState.probeNorm.x;
      var prY = gy + gh * rState.probeNorm.y;
      tCtx.save();
      tCtx.strokeStyle = '#facc15';
      tCtx.lineWidth = 1.5;
      tCtx.beginPath();
      tCtx.arc(prX, prY, 9, 0, Math.PI * 2);
      tCtx.moveTo(prX - 15, prY); tCtx.lineTo(prX + 15, prY);
      tCtx.moveTo(prX, prY - 15); tCtx.lineTo(prX, prY + 15);
      tCtx.stroke();
      tCtx.restore();

      // Scale bar (500 um assuming ~4000 um package span)
      var barPx = Math.round(gw * (500 / 4000));
      tCtx.fillStyle = 'rgba(2, 6, 23, 0.78)';
      tCtx.fillRect(gx + 12, gy + gh - 30, barPx + 24, 22);
      tCtx.fillStyle = '#f8fafc';
      tCtx.fillRect(gx + 20, gy + gh - 15, barPx, 3);
      tCtx.font = 'bold 10px ui-monospace, monospace';
      tCtx.fillText('500 µm', gx + 20, gy + gh - 19);

      // Right-hand Color Polarity Calibration Bar
      var cbX = gx + gw + 14;
      var cbW = 16;
      for (var cby = 0; cby < 220; cby += 2) {
        var cs = 1 - (cby / 220) * 2;
        var col = isTScan
          ? [lerp(2, 165, Math.max(0, 1 - cby / 220)), lerp(5, 243, 1 - cby / 220), lerp(12, 252, 1 - cby / 220)]
          : lookupRgb(rState.palette, cs);
        tCtx.fillStyle = 'rgb(' + Math.round(col[0]) + ',' + Math.round(col[1]) + ',' + Math.round(col[2]) + ')';
        tCtx.fillRect(cbX, gy + 45 + cby, cbW, 2);
      }
      tCtx.strokeStyle = '#475569';
      tCtx.strokeRect(cbX, gy + 45, cbW, 220);
      tCtx.fillStyle = '#38bdf8';
      tCtx.font = 'bold 9px ui-monospace, monospace';
      tCtx.fillText(isTScan ? '100%' : '+R 0°', cbX - 4, gy + 38);
      tCtx.fillStyle = '#fb7185';
      tCtx.fillText(isTScan ? '0%BLK' : '-R 180°', cbX - 6, gy + 278);

      // Bottom Status Legend
      var totDelam = mode.activeDieDelamPct || mode.dieAttachTotalPct || mode.leadframeDelamPct || 0;
      var maxSingle = mode.dieAttachSinglePct || 0;
      tCtx.fillStyle = '#94a3b8';
      tCtx.font = '11px ui-monospace, monospace';
      tCtx.fillText('Spec: ' + comm.governingSpec + '  |  Detected Void: ' + totDelam + '%  |  Max Single: ' + maxSingle + '%', gx, LOGICAL_H - 18);
    }

    // -------------------------------------------------------------------------
    // PIXEL-BUFFER RENDERER 2: Q-BAM RF B-Scan Cross-Section Tomogram
    // -------------------------------------------------------------------------
    function drawBScanView(tCtx, rState, evalData) {
      var pair = getCommodityAndMode(rState);
      var comm = pair.comm;
      var mode = pair.mode;
      var realism = getRealismInfo(rState.realismTier);

      tCtx.fillStyle = '#040914';
      tCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      var gx = 74;
      var gy = 56;
      var gw = 668;
      var gh = 392;

      var fseBase = 0.14;
      var int1Base = rState.scanSide === 'backside' ? 0.42 : 0.48;
      var int2Base = rState.scanSide === 'backside' ? 0.62 : 0.70;
      var bweBase = 0.87;
      var defDepth = clamp(mode.defectDepthPct, 20, 82) / 100;
      var scanYNorm = rState.scanlineY / 100;

      // Carrier wavelength proportional to frequency (higher freq = tighter pulse)
      var sigmaZ = lerp(0.028, 0.011, clamp((rState.freqMhz - 15) / 115, 0, 1));
      var rfCarrierK = (2 * Math.PI) / (sigmaZ * 1.45);
      var waterFill = computeLocalWaterFactor(0.5, scanYNorm, mode, rState.soakMinutes, evalData);

      var bData = bsImg.data;
      var pIdx = 0;

      for (var py = 0; py < BS_H; py += 1) {
        var z = py / (BS_H - 1);
        for (var px = 0; px < BS_W; px += 1) {
          var u = px / (BS_W - 1);
          var df = evaluateDefectFieldAt(u, scanYNorm, comm, mode, rState.freqMhz);
          var speck = sampleSpeckle(u * 16, z * 20) * 0.045 * realism.noiseScale;

          // Package thermal warpage parabola across edges if enabled
          var warpShift = rState.packageWarpage ? -0.055 * (1 - Math.pow(2 * u - 1, 2)) + 0.032 : 0;

          var zFse = fseBase + warpShift * 0.6;
          var zInt1 = int1Base + warpShift * 0.9;
          var zDef = defDepth + warpShift * 0.95;
          var zInt2 = int2Base + warpShift;
          var zBwe = bweBase + warpShift * 0.85;

          var hasBubbleHere = false;
          if (rState.surfaceBubbles) {
            for (var bi = 0; bi < BUBBLE_CENTERS.length; bi += 1) {
              var bb = BUBBLE_CENTERS[bi];
              if (Math.hypot(u - bb.x, scanYNorm - bb.y) < bb.r) {
                hasBubbleHere = true;
                break;
              }
            }
          }

          var rawDef = Math.max(df.delam, df.popcornWing, df.cornerVoid);
          var isTrueAir = rawDef > 0.08 && mode.artifactType !== 'polyimide';
          var shadowMask = hasBubbleHere ? 0.08 : (isTrueAir ? lerp(0.08, 0.62, waterFill) : 1.0);

          // Multi-lobe damped Gabor RF wavelet generator
          function gaborBand(zCenter, amp, polarity) {
            var dz = z - zCenter;
            if (Math.abs(dz) > sigmaZ * 3.8) return 0;
            return amp * polarity * Math.cos(rfCarrierK * dz) * Math.exp(-(dz * dz) / (sigmaZ * sigmaZ));
          }

          var rfVal = speck;
          // FSE (Water -> Package Top)
          var inPkgHoriz = Math.abs(u - 0.5) < 0.44;
          if (inPkgHoriz) {
            rfVal += gaborBand(zFse, hasBubbleHere ? 1.05 : 0.85, hasBubbleHere ? -1 : 1);
            // Die/Substrate top interface
            if (df.inDie || df.inPaddle) {
              rfVal += gaborBand(zInt1, 0.48 * shadowMask, 1);
            }
            // Genuine Delam or Polyimide at defectDepth
            if (rawDef > 0.08) {
              if (mode.artifactType === 'polyimide') {
                rfVal += gaborBand(zDef, 0.70, 1); // Positive reflection, no shadow!
              } else {
                var effDefAmp = 0.95 * realism.defectIntensity * (1 - waterFill * 0.45);
                var defPol = lerp(-1, 0.35, waterFill);
                rfVal += gaborBand(zDef, effDefAmp, defPol);
                // 2x & 3x reverberation multiples below air gap!
                if (waterFill < 0.5 && realism.defectIntensity > 0.4) {
                  var revStep = zDef - zFse;
                  if (zDef + revStep < 0.96) {
                    rfVal += gaborBand(zDef + revStep * 0.45, 0.32 * effDefAmp, -defPol);
                  }
                }
              }
            }
            // Popcorn oblique 45-degree wing trace
            if (mode.hasPopcornWingCrack && u > 0.58 && u < 0.82) {
              var diagZ = zDef + (u - 0.58) * 0.82;
              rfVal += gaborBand(diagZ, 0.72 * realism.defectIntensity, -1);
            }
            // Int2 & Backwall Echo (attenuated/blacked out inside acoustic shadow)
            if (df.inPaddle || df.inDie) {
              rfVal += gaborBand(zInt2, 0.44 * shadowMask, 1);
            }
            rfVal += gaborBand(zBwe, 0.62 * shadowMask, 1);
          }

          var rgb = lookupRgb(rState.palette, clamp(rfVal, -1, 1));
          bData[pIdx++] = rgb[0];
          bData[pIdx++] = rgb[1];
          bData[pIdx++] = rgb[2];
          bData[pIdx++] = 255;
        }
      }

      bsCtx.putImageData(bsImg, 0, 0);
      tCtx.save();
      tCtx.imageSmoothingEnabled = true;
      tCtx.drawImage(bsCanvas, gx, gy, gw, gh);
      tCtx.restore();

      tCtx.strokeStyle = '#334155';
      tCtx.lineWidth = 1.5;
      tCtx.strokeRect(gx, gy, gw, gh);

      // Left axis: Physical Depth (µm), Right axis: Two-Way TOF (ns)
      var totalNs = evalData.ascan ? evalData.ascan.totalNs : 420;
      tCtx.fillStyle = '#94a3b8';
      tCtx.font = '10px ui-monospace, monospace';
      for (var t = 0; t <= 4; t += 1) {
        var ty = gy + gh * (t / 4);
        tCtx.fillText(Math.round(t * 375) + ' µm', 14, ty + 4);
        tCtx.fillText(Math.round((t / 4) * totalNs) + ' ns', gx + gw + 8, ty + 4);
        tCtx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        tCtx.beginPath(); tCtx.moveTo(gx, ty); tCtx.lineTo(gx + gw, ty); tCtx.stroke();
      }

      // Live Electronic Gate Band (horizontal window)
      var gTop = gy + gh * (rState.gateStartPct / 100);
      var gH = gh * (rState.gateWidthPct / 100);
      tCtx.fillStyle = 'rgba(34, 211, 238, 0.13)';
      tCtx.fillRect(gx, gTop, gw, gH);
      tCtx.strokeStyle = '#22d3ee';
      tCtx.lineWidth = 1.6;
      tCtx.strokeRect(gx, gTop, gw, gH);
      tCtx.fillStyle = '#22d3ee';
      tCtx.font = 'bold 11px ui-monospace, monospace';
      tCtx.fillText('ELECTRONIC GATE (' + rState.gateStartPct + '%–' + (rState.gateStartPct + rState.gateWidthPct) + '%)', gx + gw - 220, gTop - 5);

      tCtx.fillStyle = '#22d3ee';
      tCtx.font = 'bold 12px system-ui, sans-serif';
      var warpNote = rState.packageWarpage ? ' [WARPED BOW]' : '';
      tCtx.fillText('Q-BAM RF B-SCAN TOMOGRAM (X-Section @ Y = ' + rState.scanlineY + '%' + warpNote + ')', gx, 34);
      tCtx.fillStyle = '#94a3b8';
      tCtx.font = '11px ui-monospace, monospace';
      tCtx.fillText('Dark Zones Under -R Crimson Bands = Acoustic Shadows (Not Visible Under Polyimide Tape)', gx, LOGICAL_H - 18);
    }

    // -------------------------------------------------------------------------
    // RENDERER 3: Hyper-Realistic 3D Immersion Tank Cutaway + Bottom Rx + Snell Cone
    // -------------------------------------------------------------------------
    function draw3dTankView(tCtx, rState, evalData) {
      var pair = getCommodityAndMode(rState);
      var comm = pair.comm;
      var mode = pair.mode;
      var yaw = degToRad(rState.yawDeg);
      var tilt = degToRad(rState.tiltDeg);
      var cosY = Math.cos(yaw);
      var sinY = Math.sin(yaw);
      var cosT = Math.cos(tilt);
      var sinT = Math.sin(tilt);
      var fov = 590 * rState.zoom;

      function project(x, y, z) {
        var x1 = x * cosY - z * sinY;
        var z1 = x * sinY + z * cosY;
        var y2 = y * cosT - z1 * sinT;
        var z2 = y * sinT + z1 * cosT;
        var depth = clamp(fov + z2 + 230, 120, 1500);
        var scale = fov / depth;
        return { x: LOGICAL_W * 0.5 + x1 * scale, y: LOGICAL_H * 0.52 - y2 * scale, s: scale, z: z2 };
      }

      // Rich lab dark-tank backdrop gradient
      var bgGrad = tCtx.createLinearGradient(0, 0, 0, LOGICAL_H);
      bgGrad.addColorStop(0, '#040a17');
      bgGrad.addColorStop(1, '#081226');
      tCtx.fillStyle = bgGrad;
      tCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      function drawPrism(w, d, yBot, yTop, fillTop, fillFront, fillSide, strokeCol) {
        var hw = w * 0.5, hd = d * 0.5;
        var ptsTop = [project(-hw, yTop, -hd), project(hw, yTop, -hd), project(hw, yTop, hd), project(-hw, yTop, hd)];
        var ptsBot = [project(-hw, yBot, -hd), project(hw, yBot, -hd), project(hw, yBot, hd), project(-hw, yBot, hd)];
        [
          { pts: [ptsBot[3], ptsBot[2], ptsTop[2], ptsTop[3]], col: fillFront },
          { pts: [ptsBot[2], ptsBot[1], ptsTop[1], ptsTop[2]], col: fillSide },
          { pts: [ptsTop[0], ptsTop[1], ptsTop[2], ptsTop[3]], col: fillTop }
        ].forEach(function (fc) {
          tCtx.beginPath();
          tCtx.moveTo(fc.pts[0].x, fc.pts[0].y);
          for (var i = 1; i < fc.pts.length; i += 1) tCtx.lineTo(fc.pts[i].x, fc.pts[i].y);
          tCtx.closePath();
          tCtx.fillStyle = fc.col;
          tCtx.fill();
          if (strokeCol) {
            tCtx.strokeStyle = strokeCol;
            tCtx.lineWidth = 0.8;
            tCtx.stroke();
          }
        });
      }

      // 1. DI Water Tank Glass Walls & Subtle Fluid Fill
      drawPrism(380, 270, -145, 78, 'rgba(56, 189, 248, 0.05)', 'rgba(14, 116, 144, 0.14)', 'rgba(8, 145, 178, 0.11)', 'rgba(56, 189, 248, 0.35)');

      // 2. Bottom THRU-Scan Receiver Transducer (below perforated stainless steel tray)
      var rxPos = project(0, -138, 0);
      var rxBase = project(0, -162, 0);
      tCtx.save();
      tCtx.strokeStyle = '#64748b';
      tCtx.lineWidth = 22 * rxPos.s;
      tCtx.beginPath(); tCtx.moveTo(rxBase.x, rxBase.y); tCtx.lineTo(rxPos.x, rxPos.y); tCtx.stroke();
      tCtx.beginPath(); tCtx.ellipse(rxPos.x, rxPos.y, 16 * rxPos.s, 7 * rxPos.s, 0, 0, Math.PI * 2);
      tCtx.fillStyle = '#22d3ee';
      tCtx.fill();
      tCtx.restore();

      // Perforated specimen fixture tray
      drawPrism(310, 210, -112, -98, '#334155', '#1e293b', '#0f172a', 'rgba(148, 163, 184, 0.35)');

      // 3. IC Package Multi-Layer Stack with realistic shading & package curvature
      var MATERIAL_LAYER_COLORS = {
        air: '#0f172a',
        water: '#0284c7',
        polyimide: '#eab308',
        underfill: '#475569',
        fr4: '#15803d',
        emc: '#334155',
        ag_epoxy: '#94a3b8',
        silicon: '#0284c7',
        solder: '#a1a1aa',
        batio3: '#b45309',
        alumina: '#e2e8f0',
        copper: '#d97706'
      };
      var stackY = -98;
      var totalH = 66;
      var layerH = totalH / comm.stackLayers.length;
      for (var li = comm.stackLayers.length - 1; li >= 0; li -= 1) {
        var ly = comm.stackLayers[li];
        var isDieLayer = ly.matId === 'silicon' || ly.name.toLowerCase().indexOf('die') !== -1;
        var w = li === 0 ? 225 : (isDieLayer ? 105 : 178);
        var d = li === 0 ? 155 : (isDieLayer ? 76 : 122);
        if (rState.scanSide === 'backside' && li === 0) { w = 185; d = 130; }
        var col = MATERIAL_LAYER_COLORS[ly.matId] || '#334155';
        drawPrism(w, d, stackY, stackY + layerH, col, 'rgba(15,23,42,0.88)', 'rgba(30,41,59,0.85)', 'rgba(148,163,184,0.28)');
        stackY += layerH;
      }

      // 4. Curved 3D Gold Wire-Bond Loops (QFP / PBGA / Hermetic)
      if (comm.id === 'qfp_soic' || comm.id === 'pbga_lga' || comm.id === 'hermetic_lid') {
        tCtx.save();
        tCtx.strokeStyle = '#facc15';
        tCtx.lineWidth = 1.6;
        for (var wi = -2; wi <= 2; wi += 1) {
          var zOff = wi * 16;
          var pad = project(-46, -55, zOff);
          var apex = project(-66, -34, zOff);
          var post = project(-86, -68, zOff);
          tCtx.beginPath(); tCtx.moveTo(pad.x, pad.y); tCtx.quadraticCurveTo(apex.x, apex.y, post.x, post.y); tCtx.stroke();
          var padR = project(46, -55, zOff);
          var apexR = project(66, -34, zOff);
          var postR = project(86, -68, zOff);
          tCtx.beginPath(); tCtx.moveTo(padR.x, padR.y); tCtx.quadraticCurveTo(apexR.x, apexR.y, postR.x, postR.y); tCtx.stroke();
        }
        tCtx.restore();
      }

      // 5. Embedded Glowing 3D Defect Plane
      if (!mode.isHealthy) {
        var defY = -98 + totalH * (1 - clamp(mode.defectDepthPct, 18, 84) / 100);
        var defCol = mode.artifactType === 'polyimide' ? 'rgba(251, 191, 36, 0.72)' : 'rgba(244, 63, 94, 0.84)';
        drawPrism(108, 72, defY - 2.5, defY + 2.5, defCol, 'rgba(225, 29, 72, 0.92)', 'rgba(190, 18, 60, 0.88)', '#fda4af');
      }

      // 6. Machined Top Immersion Transducer + Quartz Acoustic Lens + Snell-Refracted Cone!
      var txShiftX = Math.sin(rState.scanlineY * 0.1) * 16;
      var lensPt = project(txShiftX, 118, 0);
      var barrelTop = project(txShiftX, 168, 0);
      var coaxTop = project(txShiftX, 188, 0);
      var waterEntry = project(txShiftX, -32, 0);
      var focalPt = project(txShiftX, -98 + totalH * (1 - clamp(mode.defectDepthPct, 20, 82) / 100), 0);

      // Coax + Stainless Steel Housing
      tCtx.save();
      tCtx.strokeStyle = '#94a3b8';
      tCtx.lineWidth = 6 * barrelTop.s;
      tCtx.beginPath(); tCtx.moveTo(coaxTop.x, coaxTop.y); tCtx.lineTo(barrelTop.x, barrelTop.y); tCtx.stroke();
      tCtx.strokeStyle = '#64748b';
      tCtx.lineWidth = 28 * barrelTop.s;
      tCtx.beginPath(); tCtx.moveTo(barrelTop.x, barrelTop.y); tCtx.lineTo(lensPt.x, lensPt.y); tCtx.stroke();
      tCtx.strokeStyle = '#eab308';
      tCtx.lineWidth = 4 * lensPt.s;
      tCtx.beginPath(); tCtx.moveTo(lensPt.x - 14 * lensPt.s, lensPt.y - 4); tCtx.lineTo(lensPt.x + 14 * lensPt.s, lensPt.y - 4); tCtx.stroke();
      // Concave Quartz Lens bottom
      tCtx.beginPath();
      tCtx.ellipse(lensPt.x, lensPt.y + 4, 15 * lensPt.s, 6 * lensPt.s, 0, 0, Math.PI * 2);
      tCtx.fillStyle = '#38bdf8';
      tCtx.fill();

      // Water column converging beam + Snell-refracted solid cone!
      var topBeamW = 24 * lensPt.s;
      var entryW = 9 * waterEntry.s;
      var solidFlare = clamp((evalData.snell ? evalData.snell.velocityRatio : 2.1) * 4.5, 6, 18) * focalPt.s;

      tCtx.beginPath();
      tCtx.moveTo(lensPt.x - topBeamW * 0.55, lensPt.y + 4);
      tCtx.lineTo(lensPt.x + topBeamW * 0.55, lensPt.y + 4);
      tCtx.lineTo(waterEntry.x + entryW, waterEntry.y);
      tCtx.lineTo(waterEntry.x - entryW, waterEntry.y);
      tCtx.closePath();
      tCtx.fillStyle = 'rgba(56, 189, 248, 0.24)';
      tCtx.fill();

      // Refracted Snell Cone inside Package
      tCtx.beginPath();
      tCtx.moveTo(waterEntry.x - entryW, waterEntry.y);
      tCtx.lineTo(waterEntry.x + entryW, waterEntry.y);
      tCtx.lineTo(focalPt.x + solidFlare * 0.5, focalPt.y);
      tCtx.lineTo(focalPt.x - solidFlare * 0.5, focalPt.y);
      tCtx.closePath();
      tCtx.fillStyle = mode.isHealthy ? 'rgba(52, 211, 153, 0.34)' : 'rgba(244, 63, 94, 0.36)';
      tCtx.fill();

      // Pulsed Spherical Wavefront Arcs along Water Beam
      tCtx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
      tCtx.lineWidth = 1.2;
      for (var wiArc = 0.25; wiArc <= 0.85; wiArc += 0.28) {
        var wyArc = lerp(lensPt.y + 8, waterEntry.y, wiArc);
        var wHalf = lerp(topBeamW * 0.5, entryW, wiArc);
        tCtx.beginPath();
        tCtx.arc(lensPt.x, wyArc - 10, wHalf, 0.25 * Math.PI, 0.75 * Math.PI);
        tCtx.stroke();
      }

      // Transmitted T-Scan beam down to bottom Rx Transducer (faded if air blocks)
      var thruAlpha = mode.isHealthy ? 0.38 : 0.08;
      tCtx.strokeStyle = 'rgba(34, 211, 238, ' + thruAlpha + ')';
      tCtx.setLineDash([4, 4]);
      tCtx.beginPath();
      tCtx.moveTo(focalPt.x, focalPt.y);
      tCtx.lineTo(rxPos.x, rxPos.y);
      tCtx.stroke();
      tCtx.restore();

      // Callouts & Snell Refraction HUD
      tCtx.fillStyle = '#22d3ee';
      tCtx.font = 'bold 12px system-ui, sans-serif';
      tCtx.fillText('LIVE 3D DI-WATER IMMERSION TANK CUTAWAY — ' + comm.name + ' (' + rState.freqMhz + ' MHz)', 24, 28);
      tCtx.fillStyle = '#cbd5e1';
      tCtx.font = '11px ui-monospace, monospace';
      tCtx.fillText('Top Tx Quartz Lens (' + rState.freqMhz + ' MHz) -> Bottom THRU-Scan Rx  |  Drag to Orbit, Wheel to Zoom', 24, 46);

      if (evalData.snell) {
        tCtx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        tCtx.fillRect(24, LOGICAL_H - 64, 470, 44);
        tCtx.strokeStyle = '#334155';
        tCtx.strokeRect(24, LOGICAL_H - 64, 470, 44);
        tCtx.fillStyle = '#7dd3fc';
        tCtx.font = 'bold 10px ui-monospace, monospace';
        tCtx.fillText('SNELL FOCAL REFRACTION: v_solid/v_water = ' + evalData.snell.velocityRatio + 'x  |  Crit Angle θ_c = ' + evalData.snell.criticalAngleDeg + '°', 34, LOGICAL_H - 45);
        tCtx.fillStyle = evalData.snell.aberrationRisk.indexOf('LOW') !== -1 ? '#34d399' : '#fbbf24';
        tCtx.fillText('Focus Drop Ratio: 1 mm water shift -> ' + evalData.snell.solidFocusDepthMm + ' mm inside EMC (' + evalData.snell.aberrationRisk + ')', 34, LOGICAL_H - 29);
      }
    }

    // -------------------------------------------------------------------------
    // RENDERER 4: Brightfield vs. 365 nm UV Dye Penetrant / BGA Dye & Pull
    // -------------------------------------------------------------------------
    function drawDyeConfirmationView(tCtx, rState) {
      var pair = getCommodityAndMode(rState);
      var comm = pair.comm;
      var mode = pair.mode;

      tCtx.fillStyle = '#040914';
      tCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      var dyeIsRed = rState.dyeChem === 'rhodamine_red';
      var dyeBright = dyeIsRed ? '#fb7185' : '#a3e635';
      var dyeGlow = dyeIsRed ? 'rgba(251, 113, 133, 0.42)' : 'rgba(163, 230, 53, 0.42)';
      var dyeBfCol = dyeIsRed ? '#e11d48' : '#84cc16';

      // Special IPC-TM-650 2.4.53 Mirror-Pair BGA Dye & Pull Mode
      if (mode.id === 'pbga_dye_and_pull_crater') {
        tCtx.fillStyle = '#22d3ee';
        tCtx.font = 'bold 13px system-ui, sans-serif';
        tCtx.fillText('IPC-TM-650 2.4.53 BGA DYE & PULL: MIRROR-PAIR PACKAGE vs. PCB BOARD SIDE (≤20 inHg Vac)', 26, 30);

        var panels = [
          { label: 'PACKAGE SIDE (Component Underside)', x0: 42, y0: 52, isBoard: false },
          { label: 'PCB BOARD SIDE (Mirror Image)', x0: 432, y0: 52, isBoard: true }
        ];
        var rows = ['A', 'B', 'C', 'D', 'E'];
        panels.forEach(function (pn) {
          tCtx.fillStyle = pn.isBoard ? '#0b2218' : '#0f172a';
          tCtx.fillRect(pn.x0, pn.y0, 346, 386);
          tCtx.strokeStyle = '#475569';
          tCtx.strokeRect(pn.x0, pn.y0, 346, 386);
          tCtx.fillStyle = '#e2e8f0';
          tCtx.font = 'bold 11px system-ui, sans-serif';
          tCtx.fillText(pn.label, pn.x0 + 14, pn.y0 + 22);

          for (var r = 0; r < 5; r += 1) {
            for (var c = 0; c < 5; c += 1) {
              var colMir = pn.isBoard ? (4 - c) : c;
              var cx = pn.x0 + 56 + c * 58;
              var cy = pn.y0 + 76 + r * 60;
              var isCorner = (r === 0 && colMir === 0) || (r === 4 && colMir === 4) || (r === 0 && colMir === 4);

              // Copper solder mask pad outline
              tCtx.beginPath();
              tCtx.arc(cx, cy, 20, 0, Math.PI * 2);
              tCtx.fillStyle = isCorner ? '#be123c' : '#b45309';
              tCtx.fill();

              // Fractured solder ball or lifted crater
              tCtx.beginPath();
              tCtx.arc(cx, cy, 15, 0, Math.PI * 2);
              tCtx.fillStyle = isCorner ? dyeBfCol : '#cbd5e1';
              tCtx.fill();

              if (isCorner) {
                tCtx.beginPath();
                tCtx.arc(cx, cy, 22, 0, Math.PI * 2);
                tCtx.strokeStyle = dyeBright;
                tCtx.lineWidth = 2.2;
                tCtx.stroke();
              }

              tCtx.fillStyle = '#0f172a';
              tCtx.font = 'bold 9px ui-monospace, monospace';
              tCtx.fillText(rows[r] + String(colMir + 1), cx - 7, cy + 3);
            }
          }
          tCtx.fillStyle = '#fda4af';
          tCtx.font = '10px ui-monospace, monospace';
          tCtx.fillText('100% Corner Type 1/4 Pre-Pull Dye Stain  |  Scale: 500 µm pad pitch', pn.x0 + 14, pn.y0 + 370);
        });
        return;
      }

      // Micro-section panes: Left = Brightfield 500x (angular silica filler, Cu, Ag fillets, curved bond wire), Right = 365 nm UV
      var uvOnly = rState.uvOnlyMode;
      var panes = uvOnly
        ? [{ title: '365 nm UV EPIFLUORESCENCE (' + (dyeIsRed ? 'Rhodamine Red' : 'EpoDye Green') + ')', x0: 35, w: 750, isUv: true }]
        : [
            { title: 'WHITE-LIGHT BRIGHTFIELD SECTION (500×)', x0: 25, w: 375, isUv: false },
            { title: '365 nm UV FLUORESCENCE (' + (dyeIsRed ? 'Rhodamine Red' : 'EpoDye Green') + ')', x0: 420, w: 375, isUv: true }
          ];

      var hasSurfaceDye = !mode.isHealthy && mode.artifactType !== 'polyimide' && Boolean(mode.dyeExpectedPositive || mode.fullLengthSurfaceBreaking || mode.surfaceBreaking || mode.hasPopcornWingCrack);
      var showInternalBuried = !mode.isHealthy && !hasSurfaceDye && mode.artifactType !== 'polyimide';

      tCtx.fillStyle = '#22d3ee';
      tCtx.font = 'bold 12px system-ui, sans-serif';
      tCtx.fillText('METALLOGRAPHIC CROSS-SECTION vs. 365 nm UV DYE PENETRANT CONFIRMATION — ' + comm.name, 25, 32);

      panes.forEach(function (pn) {
        var y0 = 54;
        var h = 392;
        tCtx.save();
        tCtx.beginPath();
        tCtx.rect(pn.x0, y0, pn.w, h);
        tCtx.clip();

        tCtx.fillStyle = pn.isUv ? '#03060f' : '#1b2434';
        tCtx.fillRect(pn.x0, y0, pn.w, h);

        // Mold compound body region + angular fused-silica filler triangles!
        var emcX = pn.x0 + 26;
        var emcY = y0 + 70;
        var emcW = pn.w - 52;
        var emcH = 264;
        tCtx.fillStyle = pn.isUv ? 'rgba(67, 56, 202, 0.14)' : '#1e293b';
        tCtx.fillRect(emcX, emcY, emcW, emcH);

        if (!pn.isUv) {
          SILICA_GRAINS.forEach(function (gr) {
            var gxS = emcX + gr.nx * emcW;
            var gyS = emcY + gr.ny * emcH;
            tCtx.beginPath();
            tCtx.moveTo(gxS + Math.cos(gr.rot) * gr.rad, gyS + Math.sin(gr.rot) * gr.rad);
            tCtx.lineTo(gxS + Math.cos(gr.rot + 2.1) * gr.rad, gyS + Math.sin(gr.rot + 2.1) * gr.rad);
            tCtx.lineTo(gxS + Math.cos(gr.rot + 4.3) * gr.rad, gyS + Math.sin(gr.rot + 4.3) * gr.rad);
            tCtx.closePath();
            tCtx.fillStyle = gr.tone > 0.5 ? '#475569' : '#334155';
            tCtx.fill();
            tCtx.strokeStyle = 'rgba(148,163,184,0.22)';
            tCtx.lineWidth = 0.6;
            tCtx.stroke();
          });
        }

        // Silicon Die, Cu Leadframe Fingers, Ag-Epoxy Die Attach & Curved Gold Wire Bond
        var dieW = pn.w * 0.40;
        var dieH = 44;
        var dieX = pn.x0 + (pn.w - dieW) * 0.5;
        var dieY = y0 + 178;

        // Cu Leadframe fingers (Left & Right) + central Cu paddle
        var leadH = 18;
        var leadY = dieY + dieH + 10;
        tCtx.fillStyle = pn.isUv ? 'rgba(180, 83, 9, 0.28)' : '#d97706';
        tCtx.fillRect(pn.x0 + 8, leadY - 12, dieX - pn.x0 - 38, leadH);
        tCtx.fillRect(dieX + dieW + 30, leadY - 12, pn.x0 + pn.w - (dieX + dieW + 38), leadH);
        tCtx.fillRect(dieX - 20, leadY, dieW + 40, leadH);

        // Ag-Epoxy Fillets & Die Attach layer
        tCtx.fillStyle = pn.isUv ? 'rgba(148, 163, 184, 0.25)' : '#94a3b8';
        tCtx.fillRect(dieX - 4, dieY + dieH, dieW + 8, 10);
        tCtx.beginPath();
        tCtx.moveTo(dieX - 10, dieY + dieH + 10); tCtx.lineTo(dieX, dieY + dieH - 2); tCtx.lineTo(dieX, dieY + dieH + 10); tCtx.fill();
        tCtx.beginPath();
        tCtx.moveTo(dieX + dieW + 10, dieY + dieH + 10); tCtx.lineTo(dieX + dieW, dieY + dieH - 2); tCtx.lineTo(dieX + dieW, dieY + dieH + 10); tCtx.fill();

        // Silicon Die + passivation top
        tCtx.fillStyle = pn.isUv ? 'rgba(14, 165, 233, 0.25)' : '#0369a1';
        tCtx.fillRect(dieX, dieY, dieW, dieH);
        tCtx.fillStyle = pn.isUv ? 'rgba(125, 211, 252, 0.35)' : '#38bdf8';
        tCtx.fillRect(dieX, dieY, dieW, 3);

        // Polyimide die coat layer if polyimide artifact mode
        if (mode.artifactType === 'polyimide') {
          tCtx.fillStyle = pn.isUv ? 'rgba(251, 191, 36, 0.16)' : '#f59e0b';
          tCtx.fillRect(dieX + 6, dieY - 4, dieW - 12, 4);
        }

        // Curved Gold Wire Bond on both sides
        tCtx.strokeStyle = pn.isUv ? 'rgba(250, 204, 21, 0.38)' : '#facc15';
        tCtx.lineWidth = 2.2;
        tCtx.beginPath();
        tCtx.moveTo(dieX + 12, dieY);
        tCtx.quadraticCurveTo(dieX - 8, dieY - 42, pn.x0 + 46, leadY - 12);
        tCtx.stroke();
        tCtx.beginPath();
        tCtx.moveTo(dieX + dieW - 12, dieY);
        tCtx.quadraticCurveTo(dieX + dieW + 8, dieY - 42, pn.x0 + pn.w - 46, leadY - 12);
        tCtx.stroke();

        // Jagged Crack & UV Bloom rendering!
        if (hasSurfaceDye) {
          var pathY = leadY - 13;
          tCtx.save();
          tCtx.strokeStyle = pn.isUv ? dyeBright : dyeBfCol;
          tCtx.lineWidth = pn.isUv ? 4.2 : 2.8;
          if (pn.isUv) {
            tCtx.shadowColor = dyeBright;
            tCtx.shadowBlur = 14;
          }
          tCtx.beginPath();
          tCtx.moveTo(pn.x0 + 10, pathY);
          for (var sx = pn.x0 + 10; sx <= dieX + 26; sx += 14) {
            tCtx.lineTo(sx, pathY + Math.sin(sx * 0.3) * 2.5);
          }
          if (mode.hasPopcornWingCrack) {
            tCtx.lineTo(dieX + dieW + 46, leadY + 34);
          }
          tCtx.stroke();
          tCtx.restore();

          if (pn.isUv) {
            tCtx.fillStyle = dyeGlow;
            tCtx.fillRect(pn.x0 + 10, pathY - 6, dieX + 22 - pn.x0, 14);
          }
        } else if (showInternalBuried) {
          // Physical isolated air void inside die attach — visible ONLY in brightfield, ZERO fluorescence in UV!
          if (!pn.isUv) {
            tCtx.fillStyle = '#090d16';
            tCtx.fillRect(dieX + dieW * 0.25, dieY + dieH + 1, dieW * 0.45, 7);
            tCtx.strokeStyle = '#94a3b8';
            tCtx.lineWidth = 1;
            tCtx.strokeRect(dieX + dieW * 0.25, dieY + dieH + 1, dieW * 0.45, 7);
          }
        }

        // Caption & Scale Bar inside pane
        tCtx.fillStyle = pn.isUv ? dyeBright : '#e2e8f0';
        tCtx.font = 'bold 11px system-ui, sans-serif';
        tCtx.fillText(pn.title, pn.x0 + 12, y0 + 22);

        tCtx.fillStyle = hasSurfaceDye ? (pn.isUv ? dyeBright : '#f8fafc') : '#94a3b8';
        tCtx.font = 'bold 10px ui-monospace, monospace';
        var dyeStatus = hasSurfaceDye
          ? 'TRUE POSITIVE: Dye wicked via external surface breach (CRITICAL REJECT)'
          : (showInternalBuried
              ? 'ISOLATED INTERNAL VOID: Zero UV dye path (Sealed from Moisture Ingress)'
              : (mode.artifactType === 'polyimide' ? 'POLYIMIDE ARTIFACT: Intact Die Interface — ZERO Fluorescence' : 'HEALTHY BONDED INTERFACE: ZERO Fluorescence'));
        tCtx.fillText(dyeStatus, pn.x0 + 12, y0 + h - 14);

        // 50 um calibration bar
        tCtx.fillStyle = '#f8fafc';
        tCtx.fillRect(pn.x0 + pn.w - 78, y0 + h - 38, 56, 3);
        tCtx.fillText('50 µm', pn.x0 + pn.w - 64, y0 + h - 43);

        tCtx.restore();
        tCtx.strokeStyle = pn.isUv ? dyeBright : '#64748b';
        tCtx.lineWidth = 1.4;
        tCtx.strokeRect(pn.x0, y0, pn.w, h);
      });
    }

    // Master dispatch onto target 2D canvas for a specific state object
    function renderViewToCanvas(tCtx, rState, evalData) {
      if (rState.viewMode === 'c_scan' || rState.viewMode === 't_scan') {
        drawCScanOrTScanView(tCtx, rState, evalData);
      } else if (rState.viewMode === 'b_scan') {
        drawBScanView(tCtx, rState, evalData);
      } else if (rState.viewMode === 'dye_confirm') {
        drawDyeConfirmationView(tCtx, rState);
      } else {
        draw3dTankView(tCtx, rState, evalData);
      }
    }

    // -------------------------------------------------------------------------
    // MAIN COMPOSITOR + SPLIT WIPE + 2.5x LOUPE + CALIBRATED CALIPER
    // -------------------------------------------------------------------------
    function renderCanvas(ev) {
      if (!ctx) return;
      renderViewToCanvas(offCtx, state, ev);

      if (state.compareActive) {
        var pair = getCommodityAndMode(state);
        var healthyId = buildGoldenHealthyModeId(pair.comm) || state.modeId;
        var goldenState = Object.assign({}, state, {
          modeId: healthyId,
          soakMinutes: 0,
          surfaceBubbles: false,
          packageWarpage: false
        });
        var goldenEv = Data.evaluateCsamInspection(goldenState);
        renderViewToCanvas(cmpCtx, goldenState, goldenEv);

        var splitX = Math.round(LOGICAL_W * clamp(state.compareSplitPct, 5, 95) / 100);
        ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
        ctx.drawImage(cmpCanvas, 0, 0, splitX, LOGICAL_H, 0, 0, splitX, LOGICAL_H);
        ctx.drawImage(offCanvas, splitX, 0, LOGICAL_W - splitX, LOGICAL_H, splitX, 0, LOGICAL_W - splitX, LOGICAL_H);

        // Glowing wipe divider + labels
        ctx.save();
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(splitX, 0); ctx.lineTo(splitX, LOGICAL_H); ctx.stroke();
        ctx.fillStyle = 'rgba(6, 78, 59, 0.90)';
        ctx.fillRect(Math.max(12, splitX - 160), 6, 150, 20);
        ctx.fillStyle = '#34d399';
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.fillText('◀ GOLDEN KNOWN-GOOD', Math.max(18, splitX - 154), 20);
        ctx.fillStyle = 'rgba(30, 41, 59, 0.90)';
        ctx.fillRect(Math.min(LOGICAL_W - 146, splitX + 10), 6, 136, 20);
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('ACTIVE SPECIMEN ▶', Math.min(LOGICAL_W - 140, splitX + 16), 20);
        ctx.restore();
      } else {
        ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
        ctx.drawImage(offCanvas, 0, 0);
      }

      // Draw Calibrated µm / mil Caliper if active & points present
      if (state.caliperActive && state.caliperPts.length > 0) {
        var p0 = state.caliperPts[0];
        var p1 = state.caliperPts[1] || state.pointerNorm;
        var x0 = p0.x * LOGICAL_W, y0 = p0.y * LOGICAL_H;
        var x1 = p1.x * LOGICAL_W, y1 = p1.y * LOGICAL_H;
        var umPerPx = 4000 / 696;
        var distPx = Math.hypot(x1 - x0, y1 - y0);
        var distUm = Math.round(distPx * umPerPx);
        var distMil = (distUm / 25.4).toFixed(1);

        ctx.save();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        [ [x0, y0], [x1, y1] ].forEach(function (pt) {
          ctx.beginPath(); ctx.arc(pt[0], pt[1], 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#facc15'; ctx.fill();
        });
        var midX = clamp((x0 + x1) * 0.5 - 65, 14, LOGICAL_W - 150);
        var midY = clamp((y0 + y1) * 0.5 - 24, 18, LOGICAL_H - 26);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(midX, midY, 144, 20);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1;
        ctx.strokeRect(midX, midY, 144, 20);
        ctx.fillStyle = '#fde047';
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.fillText(distUm + ' µm (' + distMil + ' mil)', midX + 8, midY + 13);
        ctx.restore();
      }

      // Draw 2.5x Circular Magnifying Loupe Lens
      if (state.loupeActive) {
        var ptNorm = state.pointerNorm || state.probeNorm;
        var lx = clamp(ptNorm.x * LOGICAL_W, 75, LOGICAL_W - 75);
        var ly = clamp(ptNorm.y * LOGICAL_H, 75, LOGICAL_H - 75);
        var lRad = 66;
        var srcSize = (lRad * 2) / 2.5;

        // Snapshot current view (before caliper overlay) from offCanvas (or compare composited region)
        var srcCanvas = state.compareActive && (lx < LOGICAL_W * state.compareSplitPct / 100) ? cmpCanvas : offCanvas;
        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, lRad, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(
          srcCanvas,
          clamp(lx - srcSize * 0.5, 0, LOGICAL_W - srcSize),
          clamp(ly - srcSize * 0.5, 0, LOGICAL_H - srcSize),
          srcSize, srcSize,
          lx - lRad, ly - lRad, lRad * 2, lRad * 2
        );
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(lx - 14, ly); ctx.lineTo(lx + 14, ly);
        ctx.moveTo(lx, ly - 14); ctx.lineTo(lx, ly + 14);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, lRad, 0, Math.PI * 2);
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
        ctx.fillRect(lx - 42, ly + lRad - 18, 84, 16);
        ctx.fillStyle = '#22d3ee';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.fillText('2.5× LOUPE', lx - 31, ly + lRad - 7);
        ctx.restore();
      }
    }

    // -------------------------------------------------------------------------
    // LIVE SYNCHRONIZED A-SCAN / ENVELOPE / FFT OSCILLOSCOPE SVG
    // -------------------------------------------------------------------------
    function renderAScanSvg(ev) {
      if (!ascanSvgRef || !ev || !ev.ascan) return;
      ascanSvgRef.replaceChildren();
      var w = 480;
      var h = 158;
      var padX = 32;
      var padY = 14;
      var pw = w - padX * 2;
      var ph = h - padY * 2;

      ascanSvgRef.appendChild(svgEl('rect', { x: 0, y: 0, width: w, height: h, fill: '#050b16', rx: 6 }));

      if (state.oscMode === 'fft' && ev.spectrum && ev.spectrum.bins) {
        // Frequency Domain: TX Spectrum (dashed cyan) vs RX Attenuated Spectrum (solid amber/crimson)
        var bins = ev.spectrum.bins;
        for (var g = 0; g <= 4; g += 1) {
          var gxPos = padX + (g / 4) * pw;
          ascanSvgRef.appendChild(svgEl('line', { x1: gxPos, y1: padY, x2: gxPos, y2: h - padY, stroke: 'rgba(148,163,184,0.16)', 'stroke-width': 1 }));
          var fTxt = svgEl('text', { x: gxPos - 10, y: h - 2, fill: '#94a3b8', 'font-size': 9 });
          fTxt.textContent = Math.round((g / 4) * 160) + 'MHz';
          ascanSvgRef.appendChild(fTxt);
        }

        var txPts = [];
        var rxPts = [];
        bins.forEach(function (bn) {
          var xB = padX + clamp(bn.fMhz / 160, 0, 1) * pw;
          var yTx = (h - padY) - clamp(bn.txMag, 0, 1) * ph;
          var yRx = (h - padY) - clamp(bn.rxMag, 0, 1) * ph;
          txPts.push(xB.toFixed(1) + ',' + yTx.toFixed(1));
          rxPts.push(xB.toFixed(1) + ',' + yRx.toFixed(1));
        });

        ascanSvgRef.appendChild(svgEl('polyline', {
          points: txPts.join(' '), fill: 'none', stroke: '#38bdf8', 'stroke-width': 1.6, 'stroke-dasharray': '4 3'
        }));
        ascanSvgRef.appendChild(svgEl('polyline', {
          points: rxPts.join(' '), fill: 'none', stroke: '#f59e0b', 'stroke-width': 2.3
        }));

        var fftLabel = svgEl('text', { x: padX + 6, y: padY + 12, fill: '#fbbf24', 'font-size': 10, 'font-weight': 'bold' });
        fftLabel.textContent = 'TX: ' + ev.spectrum.txCenterMhz + ' MHz -> RX Peak: ' + ev.spectrum.rxCenterMhz + ' MHz (-' + ev.spectrum.downshiftMhz + ' MHz attenuation downshift)';
        ascanSvgRef.appendChild(fftLabel);

        if (ascanBadgeRef) {
          ascanBadgeRef.textContent = 'FFT DOWNSHIFT: -' + ev.spectrum.downshiftMhz + ' MHz';
          ascanBadgeRef.className = 'cs3d-val-pill is-warn';
        }
        return;
      }

      // Time-Domain RF or Envelope Oscilloscope
      var ascan = ev.ascan;
      var midY = padY + (state.oscMode === 'env' ? ph : ph * 0.5);
      var ampScale = state.oscMode === 'env' ? ph * 0.92 : ph * 0.45;

      // Electronic Gate shaded window
      var gateX = padX + (ascan.gateStartPct / 100) * pw;
      var gateW = Math.max(4, ((ascan.gateEndPct - ascan.gateStartPct) / 100) * pw);
      ascanSvgRef.appendChild(svgEl('rect', {
        x: gateX, y: padY, width: gateW, height: ph,
        fill: ascan.phaseInverted ? 'rgba(244,63,94,0.16)' : 'rgba(34,211,238,0.14)',
        stroke: ascan.phaseInverted ? '#f43f5e' : '#22d3ee',
        'stroke-dasharray': '4 3', 'stroke-width': 1.2
      }));
      ascanSvgRef.appendChild(svgEl('line', { x1: padX, y1: midY, x2: w - padX, y2: midY, stroke: 'rgba(148,163,184,0.35)', 'stroke-width': 1 }));

      // Optional Golden Known-Good Reference overlay
      if (state.showGoldenOverlay && ascan.goldenSamples) {
        var gPts = ascan.goldenSamples.map(function (pt) {
          var sx = padX + (pt.pct / 100) * pw;
          var val = state.oscMode === 'env' ? Math.abs(pt.amp) : pt.amp;
          var sy = midY - clamp(val, -1.05, 1.05) * ampScale;
          return sx.toFixed(1) + ',' + sy.toFixed(1);
        }).join(' ');
        ascanSvgRef.appendChild(svgEl('polyline', {
          points: gPts, fill: 'none', stroke: '#34d399', 'stroke-width': 1.5, 'stroke-dasharray': '4 3', opacity: 0.85
        }));
      }

      // Live RF / Envelope waveform
      var activeSrc = (state.oscMode === 'env' && ascan.rectifiedSamples) ? ascan.rectifiedSamples : ascan.samples;
      var ptsStr = activeSrc.map(function (pt) {
        var sx = padX + (pt.pct / 100) * pw;
        var val = state.oscMode === 'env' ? (pt.env !== undefined ? pt.env : Math.abs(pt.amp)) : pt.amp;
        var sy = midY - clamp(val, -1.05, 1.05) * ampScale;
        return sx.toFixed(1) + ',' + sy.toFixed(1);
      }).join(' ');

      var waveStroke = ascan.phaseInverted ? '#fb7185' : '#38bdf8';
      ascanSvgRef.appendChild(svgEl('polyline', {
        points: ptsStr, fill: 'none', stroke: waveStroke, 'stroke-width': 2
      }));

      // Peak Callouts (FSE, Delam, BWE)
      ascan.echoes.forEach(function (ec) {
        var ex = padX + (ec.pct / 100) * pw;
        var lTxt = svgEl('text', {
          x: clamp(ex - 16, padX, w - padX - 42),
          y: ec.phaseInverted ? h - 3 : padY + 9,
          fill: ec.phaseInverted ? '#fda4af' : '#94a3b8',
          'font-size': 8.5
        });
        lTxt.textContent = ec.label.slice(0, 12);
        ascanSvgRef.appendChild(lTxt);
      });

      if (ascanBadgeRef) {
        var soakSuffix = (ascan.waterDecay && ascan.waterDecay.soakMinutes > 0 && !state.blindActive)
          ? (' (SOAK ' + Math.round(ascan.waterDecay.fillFraction * 100) + '%)') : '';
        if (ascan.phaseInverted) {
          ascanBadgeRef.textContent = '⚠ 180° PHASE INVERSION (−R Air Gap)' + soakSuffix;
          ascanBadgeRef.className = 'cs3d-val-pill is-inv';
        } else if (ascan.dominantInGate) {
          ascanBadgeRef.textContent = '✓ +R POSITIVE ECHO (0° Bonded)' + soakSuffix;
          ascanBadgeRef.className = 'cs3d-val-pill is-pos';
        } else {
          ascanBadgeRef.textContent = 'GATE EMPTY / MISSED INTERFACE';
          ascanBadgeRef.className = 'cs3d-val-pill';
        }
      }
    }

    // -------------------------------------------------------------------------
    // RENDER HUB TABS (Forensic / Equipment / Dye / 6 Calculators / Specs / Artifacts)
    // -------------------------------------------------------------------------
    function applyDemoPreset(preset) {
      if (!preset) return;
      if (preset.commodityId) state.commodityId = preset.commodityId;
      if (preset.modeId) state.modeId = preset.modeId;
      if (preset.viewMode) state.viewMode = preset.viewMode;
      if (preset.scanSide) state.scanSide = preset.scanSide;
      if (preset.freqMhz) state.freqMhz = preset.freqMhz;
      if (preset.gateStartPct !== undefined) state.gateStartPct = preset.gateStartPct;
      if (preset.gateWidthPct !== undefined) state.gateWidthPct = preset.gateWidthPct;
      if (preset.surfaceBubbles !== undefined) state.surfaceBubbles = !!preset.surfaceBubbles;
      if (preset.packageWarpage !== undefined) state.packageWarpage = !!preset.packageWarpage;
      if (preset.soakMinutes !== undefined) state.soakMinutes = preset.soakMinutes;
      syncAllControlsFromState();
      render();
    }

    function renderHubContent(ev) {
      if (!guideHostRef) return;
      guideHostRef.replaceChildren();

      var tabBar = el('div', 'cs3d-hub-tabs');
      var tabs = [
        ['forensic', 'cs3dTabBtnForensic', 'Forensic Breakdown'],
        ['equipment', 'cs3dTabBtnEquipment', 'Equipment & Physics (6)'],
        ['dye', 'cs3dTabBtnDye', 'Dye Penetrant Protocol'],
        ['calc', 'cs3dTabBtnCalc', 'Engineering Calculators (6)'],
        ['specs', 'cs3dTabBtnSpecs', 'J-STD / MIL-STD Matrix (15)'],
        ['artifacts', 'cs3dTabBtnArtifacts', 'Artifact Traps (7)']
      ];
      tabs.forEach(function (t) {
        var b = el('button', 'cs3d-tab-btn' + (state.activeHubTab === t[0] ? ' is-active' : ''), t[2]);
        b.id = t[1];
        b.type = 'button';
        b.addEventListener('click', function () {
          state.activeHubTab = t[0];
          renderHubContent(Data.evaluateCsamInspection(state));
        });
        hubTabRefs[t[0]] = b;
        tabBar.appendChild(b);
      });
      guideHostRef.appendChild(tabBar);

      var comm = ev.commodity;
      var mode = ev.mode;
      var blind = state.blindActive;

      if (state.activeHubTab === 'forensic') {
        var fg = el('div', 'cs3d-guide-grid');
        var cards = [
          ['A-Scan Waveform Signature', blind ? 'Disabled in Blind Audit Mode.' : mode.ascanSignature],
          ['B-Scan (Q-BAM) & T-Scan (THRU-Scan)', blind ? 'Disabled in Blind Audit Mode.' : ('B-Scan: ' + mode.bscanSignature + ' | T-Scan: ' + mode.tscanSignature)],
          ['J-STD / MIL-STD Acceptance Criteria', blind ? comm.governingSpec : (mode.specLimitText + ' — ' + ev.tm2030.summary + ' | ' + ev.jstd020.summary)],
          ['Dye Penetrant Confirmation & Follow-On FA', blind ? 'Audit visually first!' : (mode.dyeSignature + ' || Root Cause: ' + mode.rootCause)]
        ];
        cards.forEach(function (cd) {
          var box = el('div', 'cs3d-guide-card');
          box.appendChild(el('strong', null, cd[0]));
          box.appendChild(el('div', null, cd[1]));
          fg.appendChild(box);
        });
        guideHostRef.appendChild(fg);

        var tw = el('div', 'cs3d-table-wrap');
        var tbl = el('table', 'cs3d-table');
        var th = document.createElement('thead');
        var thr = document.createElement('tr');
        ['Layer Stack', 'Material', 'Acoustic Z (MRayl)', 'Velocity (m/s)', 'Step Reflection R vs. Above'].forEach(function (h) {
          thr.appendChild(el('th', null, h));
        });
        th.appendChild(thr); tbl.appendChild(th);
        var tb = document.createElement('tbody');
        comm.stackLayers.forEach(function (ly, idx) {
          var mat = Data.getMaterialById(ly.matId);
          var prevMat = idx > 0 ? Data.getMaterialById(comm.stackLayers[idx - 1].matId) : null;
          var rStr = prevMat
            ? ('R = ' + Data.computeReflection(prevMat.id, mat.id).r + (Data.computeReflection(prevMat.id, mat.id).phaseInverted ? ' (180° −)' : ' (0° +)'))
            : 'Incident Medium (DI Water)';
          var tr = document.createElement('tr');
          [ly.name, mat.name, String(mat.impedanceMRayl), String(mat.velocityMs), rStr].forEach(function (v) {
            tr.appendChild(el('td', null, v));
          });
          tb.appendChild(tr);
        });
        tbl.appendChild(tb); tw.appendChild(tbl);
        guideHostRef.appendChild(tw);
      } else if (state.activeHubTab === 'equipment') {
        var tg = el('div', 'cs3d-tut-grid');
        Data.CSAM_EQUIPMENT_TUTORIALS.forEach(function (tut) {
          var card = el('article', 'cs3d-tut-card');
          var hd = el('div', 'cs3d-ascan-head');
          hd.appendChild(el('strong', null, tut.title));
          hd.appendChild(el('span', 'cs3d-val-pill', tut.badge + ' · ' + tut.specRef));
          card.appendChild(hd);
          card.appendChild(el('p', 'cs3d-stage-hint', tut.summary));
          card.appendChild(el('div', 'cs3d-calc-out', tut.keyFormulas.join('  ||  ')));
          var ul = el('ul', 'cs3d-tut-list');
          tut.checklistSteps.forEach(function (st) { ul.appendChild(el('li', null, st)); });
          card.appendChild(ul);
          card.appendChild(el('p', 'cs3d-stage-hint', 'Field Rule: ' + tut.proTip));
          if (tut.demoPreset) {
            var btn = el('button', 'cs3d-btn-primary', '▶ Launch Live Lab View');
            btn.type = 'button';
            btn.addEventListener('click', function () { applyDemoPreset(tut.demoPreset); });
            card.appendChild(btn);
          }
          tg.appendChild(card);
        });
        guideHostRef.appendChild(tg);
      } else if (state.activeHubTab === 'dye') {
        var stepperBar = el('div', 'cs3d-dye-stepper');
        Data.CSAM_DYE_WORKFLOW_STEPS.forEach(function (ds, idx) {
          var sb = el('button', 'cs3d-pill-btn' + (state.dyeStepIdx === idx ? ' is-active' : ''), 'Step ' + ds.step);
          sb.type = 'button';
          sb.addEventListener('click', function () {
            state.dyeStepIdx = idx;
            renderHubContent(Data.evaluateCsamInspection(state));
          });
          stepperBar.appendChild(sb);
        });
        guideHostRef.appendChild(stepperBar);

        var activeStep = Data.CSAM_DYE_WORKFLOW_STEPS[state.dyeStepIdx] || Data.CSAM_DYE_WORKFLOW_STEPS[0];
        var dGrid = el('div', 'cs3d-guide-grid');

        var stepCard = el('div', 'cs3d-calc-card');
        stepCard.appendChild(el('strong', null, activeStep.title + ' (' + activeStep.specRef + ')'));
        stepCard.appendChild(el('div', null, 'Parameters: ' + activeStep.parameters));
        stepCard.appendChild(el('div', null, 'Why It Matters: ' + activeStep.purpose));
        stepCard.appendChild(el('div', 'cs3d-calc-out is-warn', 'Lab Trap: ' + activeStep.failureTrap));

        var dSvg = svgEl('svg', { class: 'cs3d-dye-svg', viewBox: '0 0 560 155', role: 'img', 'aria-label': activeStep.title });
        dSvg.appendChild(svgEl('rect', { x: 0, y: 0, width: 560, height: 155, fill: '#060d1c', rx: 6 }));
        dSvg.appendChild(svgEl('rect', { x: 140, y: 38, width: 280, height: 84, fill: '#1e293b', stroke: '#475569' }));
        dSvg.appendChild(svgEl('rect', { x: 215, y: 66, width: 130, height: 24, fill: '#0284c7' }));
        dSvg.appendChild(svgEl('rect', { x: 75, y: 80, width: 85, height: 10, fill: '#d97706' }));
        dSvg.appendChild(svgEl('rect', { x: 400, y: 80, width: 85, height: 10, fill: '#d97706' }));
        var dyeGlowCol = state.dyeStepIdx >= 1 ? (state.dyeStepIdx >= 5 ? '#a3e635' : '#22c55e') : '#ef4444';
        if (state.dyeStepIdx === 2) {
          dSvg.appendChild(svgEl('rect', { x: 45, y: 18, width: 470, height: 120, fill: 'none', stroke: '#38bdf8', 'stroke-dasharray': '5 4' }));
        }
        dSvg.appendChild(svgEl('rect', { x: 140, y: 74, width: 80, height: 5, fill: dyeGlowCol }));
        var dTxt = svgEl('text', { x: 18, y: 24, fill: state.dyeStepIdx === 5 ? '#a3e635' : '#22d3ee', 'font-size': 12, 'font-weight': 'bold' });
        dTxt.textContent = activeStep.title;
        dSvg.appendChild(dTxt);
        stepCard.appendChild(dSvg);
        dGrid.appendChild(stepCard);

        var simCard = el('div', 'cs3d-calc-card');
        simCard.appendChild(el('strong', null, 'Interactive Dye Penetrant Guardrail & Outcome Evaluator'));
        var simInputs = el('div', 'cs3d-calc-inputs');
        var addSimSel = function (lbl, opts, cur, onC) {
          var w = el('label', 'cs3d-field'); w.appendChild(el('span', null, lbl));
          var s = document.createElement('select');
          opts.forEach(function (o) {
            var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1];
            if (String(cur) === o[0]) op.selected = true;
            s.appendChild(op);
          });
          s.addEventListener('change', function () { onC(s.value); renderHubContent(Data.evaluateCsamInspection(state)); });
          w.appendChild(s); simInputs.appendChild(w);
        };
        addSimSel('Method', [
          ['pem_vac_epoxy', 'PEM Vacuum UV Epoxy (MIL-STD-1580 Req 16.5)'],
          ['bga_dye_pull', 'BGA Solvent Red Dye & Pull (IPC-TM-650 2.4.53)'],
          ['hermetic_bomb', 'Hermetic Pressurized Zyglo Bomb (TM 1014 Cond C)']
        ], state.dyeSim.method, function (v) { state.dyeSim.method = v; });
        addSimSel('C-SAM 180° Phase Inv?', [['true', 'YES (-R Air Echo)'], ['false', 'NO (Positive / Water-Masked)']], state.dyeSim.csamPhaseInverted, function (v) { state.dyeSim.csamPhaseInverted = v === 'true'; });
        addSimSel('Surface-Breaking Path?', [['true', 'YES (Reaches Lead / Edge)'], ['false', 'NO (Buried Interior Zone)']], state.dyeSim.surfaceBreaking, function (v) { state.dyeSim.surfaceBreaking = v === 'true'; });
        addSimSel('UV / Red Dye Observed?', [['true', 'YES (Fluoresces / Stains)'], ['false', 'NO Dye Visible']], state.dyeSim.dyeObserved, function (v) { state.dyeSim.dyeObserved = v === 'true'; });
        addSimSel('Dry Baked Pre-Dye?', [['true', 'YES (Dry Baked 125 °C)'], ['false', 'NO (Wet Out of C-SAM!)']], state.dyeSim.bakedBeforeDye, function (v) { state.dyeSim.bakedBeforeDye = v === 'true'; });
        addSimSel('Cured Pre-Cut/Pull?', [['true', 'YES (Hard Cured)'], ['false', 'NO (Wet Cut Smear Risk!)']], state.dyeSim.curedBeforeCut, function (v) { state.dyeSim.curedBeforeCut = v === 'true'; });

        var vacW = el('label', 'cs3d-field'); vacW.appendChild(el('span', null, 'Vacuum (inHg)'));
        var vacIn = document.createElement('input'); vacIn.type = 'number'; vacIn.step = '1'; vacIn.value = String(state.dyeSim.vacuumInHg);
        vacIn.addEventListener('input', function () {
          state.dyeSim.vacuumInHg = Number(vacIn.value) || 0;
          var r = Data.evaluateDyePenetrantPlan(state.dyeSim);
          simOutEl.textContent = r.verdict + ' — ' + (r.processWarnings.length ? r.processWarnings.join(' | ') : r.narrative);
          simOutEl.className = 'cs3d-calc-out ' + (!r.processValid ? 'is-fail' : (r.outcomeCode === 'CONFIRMED_BONDED_PASS' ? 'is-pass' : 'is-warn'));
        });
        vacW.appendChild(vacIn); simInputs.appendChild(vacW);
        simCard.appendChild(simInputs);

        var simRes = Data.evaluateDyePenetrantPlan(state.dyeSim);
        var simOutEl = el('div', 'cs3d-calc-out ' + (!simRes.processValid ? 'is-fail' : (simRes.outcomeCode === 'CONFIRMED_BONDED_PASS' ? 'is-pass' : 'is-warn')),
          simRes.verdict + ' — ' + (simRes.processWarnings.length ? simRes.processWarnings.join(' | ') : simRes.narrative)
        );
        simCard.appendChild(simOutEl);
        dGrid.appendChild(simCard);
        guideHostRef.appendChild(dGrid);

        var twDye = el('div', 'cs3d-table-wrap');
        var tblDye = el('table', 'cs3d-table');
        var thD = document.createElement('thead');
        var hrD = document.createElement('tr');
        ['C-SAM x Dye Penetrant Observation', 'Physical Interface Reality', 'Correct Engineering Disposition'].forEach(function (h) {
          hrD.appendChild(el('th', null, h));
        });
        thD.appendChild(hrD); tblDye.appendChild(thD);
        var tbD = document.createElement('tbody');
        Data.CSAM_DYE_TRUTH_MATRIX.forEach(function (rw) {
          var tr = document.createElement('tr');
          [rw.scenario, rw.physicsMeaning, rw.disposition].forEach(function (v) { tr.appendChild(el('td', null, v)); });
          tbD.appendChild(tr);
        });
        tblDye.appendChild(tbD); twDye.appendChild(tblDye);
        guideHostRef.appendChild(twDye);
      } else if (state.activeHubTab === 'calc') {
        var cs = state.calcState;
        var cg = el('div', 'cs3d-calc-grid');

        // Calculator 1: Acoustic Impedance & Phase Polarity
        var c1 = el('div', 'cs3d-calc-card');
        c1.appendChild(el('strong', null, '1. Acoustic Reflection R = (Z2 - Z1)/(Z2 + Z1) & Phase Polarity'));
        var c1Out = el('div', 'cs3d-calc-out');
        var refreshC1 = function () {
          var r = Data.computeReflection(cs.mat1, cs.mat2);
          c1Out.textContent = 'R = ' + r.r + ' | Phase: ' + r.phaseDeg + '° | Reflect ' + r.reflPct + '% / Transmit ' + r.transPct + '% — ' + r.interpretation;
          c1Out.className = 'cs3d-calc-out ' + (r.isAirLike ? 'is-fail' : (r.isLowZWarning ? 'is-warn' : 'is-pass'));
        };
        var c1In = el('div', 'cs3d-calc-inputs');
        [['Incident Material Z1', 'mat1'], ['Target Interface Z2', 'mat2']].forEach(function (pr) {
          var w = el('label', 'cs3d-field'); w.appendChild(el('span', null, pr[0]));
          var s = document.createElement('select');
          Data.CSAM_MATERIALS.forEach(function (m) {
            var op = document.createElement('option'); op.value = m.id; op.textContent = m.name + ' (' + m.impedanceMRayl + ')';
            if (m.id === cs[pr[1]]) op.selected = true;
            s.appendChild(op);
          });
          s.addEventListener('change', function () { cs[pr[1]] = s.value; refreshC1(); });
          w.appendChild(s); c1In.appendChild(w);
        });
        c1.appendChild(c1In); refreshC1(); c1.appendChild(c1Out); cg.appendChild(c1);

        // Calculator 2: Transducer Spot Size, TOF & Attenuation
        var c2 = el('div', 'cs3d-calc-card');
        c2.appendChild(el('strong', null, '2. Transducer Spot Size (-6 dB), Time-of-Flight & Attenuation'));
        var c2Out = el('div', 'cs3d-calc-out');
        var refreshC2 = function () {
          var t = Data.computeTransducerMetrics(cs.txFreq, cs.txFocal, cs.txAper, cs.txMat, cs.txDepth);
          c2Out.textContent = 'Spot = ' + t.spotSizeUm + ' µm · Axial = ' + t.axialResUm + ' µm · TOF = ' + t.tofNs + ' ns · Two-Way Loss = ' + t.attenDb + ' dB — ' + t.guidance;
          c2Out.className = 'cs3d-calc-out ' + (t.status === 'OPTIMAL' ? 'is-pass' : 'is-warn');
        };
        var c2In = el('div', 'cs3d-calc-inputs');
        [['Freq (MHz)', 'txFreq', 5], ['Focal (mm)', 'txFocal', 1], ['Aperture (mm)', 'txAper', 0.5], ['Depth (mm)', 'txDepth', 0.1]].forEach(function (pr) {
          var w = el('label', 'cs3d-field'); w.appendChild(el('span', null, pr[0]));
          var inp = document.createElement('input'); inp.type = 'number'; inp.step = String(pr[2]); inp.value = String(cs[pr[1]]);
          inp.addEventListener('input', function () { cs[pr[1]] = Number(inp.value) || 0.1; refreshC2(); });
          w.appendChild(inp); c2In.appendChild(w);
        });
        c2.appendChild(c2In); refreshC2(); c2.appendChild(c2Out); cg.appendChild(c2);

        // Calculator 3: MIL-STD-883 TM 2030
        var c3 = el('div', 'cs3d-calc-card');
        c3.appendChild(el('strong', null, '3. MIL-STD-883 TM 2030 Die Attach Accept / Reject Checker'));
        var c3Out = el('div', 'cs3d-calc-out');
        var refreshC3 = function () {
          var res = Data.evaluateTm2030Criteria({
            totalVoidPct: cs.totalVoid, singleVoidPct: cs.singleVoid, cornerVoidPct: cs.cornerVoid, maxQuadrantVoidPct: cs.quadVoid
          });
          c3Out.textContent = res.summary;
          c3Out.className = 'cs3d-calc-out ' + (res.pass ? 'is-pass' : 'is-fail');
        };
        var c3In = el('div', 'cs3d-calc-inputs');
        [['Total Void % (<=50)', 'totalVoid'], ['Single Void % (<=10)', 'singleVoid'], ['Corner Void % (<=10)', 'cornerVoid'], ['Max Quad % (<=70)', 'quadVoid']].forEach(function (pr) {
          var w = el('label', 'cs3d-field'); w.appendChild(el('span', null, pr[0]));
          var inp = document.createElement('input'); inp.type = 'number'; inp.step = '1'; inp.value = String(cs[pr[1]]);
          inp.addEventListener('input', function () { cs[pr[1]] = Number(inp.value) || 0; refreshC3(); });
          w.appendChild(inp); c3In.appendChild(w);
        });
        c3.appendChild(c3In); refreshC3(); c3.appendChild(c3Out); cg.appendChild(c3);

        // Calculator 4: IPC/JEDEC J-STD-020F
        var c4 = el('div', 'cs3d-calc-card');
        c4.appendChild(el('strong', null, '4. IPC/JEDEC J-STD-020F §6.2.1 Package Delamination Auditor'));
        var c4Out = el('div', 'cs3d-calc-out');
        var refreshC4 = function () {
          var res = Data.evaluateJstd020Criteria({
            packageType: cs.pkgType, activeDieDelamPct: cs.activeDie, wireBondAreaChangePct: cs.bondArea, fullLengthSurfaceBreaking: cs.surfBreak
          });
          c4Out.textContent = res.summary;
          c4Out.className = 'cs3d-calc-out ' + (res.pass ? 'is-pass' : 'is-fail');
        };
        var c4In = el('div', 'cs3d-calc-inputs');
        var pkW = el('label', 'cs3d-field'); pkW.appendChild(el('span', null, 'Pkg Style'));
        var pkS = document.createElement('select');
        [['leadframe', 'Metal Leadframe (QFP/QFN)'], ['substrate', 'Substrate (PBGA/LGA)'], ['flipchip', 'Flip-Chip (Underfill)']].forEach(function (o) {
          var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (o[0] === cs.pkgType) op.selected = true; pkS.appendChild(op);
        });
        pkS.addEventListener('change', function () { cs.pkgType = pkS.value; refreshC4(); });
        pkW.appendChild(pkS); c4In.appendChild(pkW);
        [['Active Die % (0)', 'activeDie'], ['Bond Shelf Δ% (<=10)', 'bondArea']].forEach(function (pr) {
          var w = el('label', 'cs3d-field'); w.appendChild(el('span', null, pr[0]));
          var inp = document.createElement('input'); inp.type = 'number'; inp.step = '1'; inp.value = String(cs[pr[1]]);
          inp.addEventListener('input', function () { cs[pr[1]] = Number(inp.value) || 0; refreshC4(); });
          w.appendChild(inp); c4In.appendChild(w);
        });
        var sbW = el('label', 'cs3d-field'); sbW.appendChild(el('span', null, 'Full Surf Break?'));
        var sbS = document.createElement('select');
        [['false', 'NO'], ['true', 'YES (Full Length)']].forEach(function (o) {
          var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (String(cs.surfBreak) === o[0]) op.selected = true; sbS.appendChild(op);
        });
        sbS.addEventListener('change', function () { cs.surfBreak = sbS.value === 'true'; refreshC4(); });
        sbW.appendChild(sbS); c4In.appendChild(sbW);
        c4.appendChild(c4In); refreshC4(); c4.appendChild(c4Out); cg.appendChild(c4);

        // Calculator 5: Snell's Law Solid-Focus Shift & Critical Angle
        var c5 = el('div', 'cs3d-calc-card');
        c5.appendChild(el('strong', null, '5. Snell\'s Law Solid-Focus Shift & Critical Angle Checker'));
        var c5Out = el('div', 'cs3d-calc-out');
        var refreshC5 = function () {
          var s = Data.computeSnellFocusShift(cs.snellWaterShift, cs.snellMat, cs.snellFocal, cs.snellAper);
          c5Out.textContent = 'Solid Depth = ' + s.solidFocusDepthMm + ' mm (' + s.velocityRatio + 'x) | Crit Angle = ' + s.criticalAngleDeg + '° (Lens ' + s.lensHalfAngleDeg + '°) — ' + s.aberrationRisk + ': ' + s.guidance;
          c5Out.className = 'cs3d-calc-out ' + (s.aberrationRisk.indexOf('LOW') !== -1 ? 'is-pass' : 'is-warn');
        };
        var c5In = el('div', 'cs3d-calc-inputs');
        var smW = el('label', 'cs3d-field'); smW.appendChild(el('span', null, 'Solid Medium'));
        var smS = document.createElement('select');
        Data.CSAM_MATERIALS.filter(function (m) { return m.id !== 'water' && m.id !== 'air'; }).forEach(function (m) {
          var op = document.createElement('option'); op.value = m.id; op.textContent = m.name + ' (' + m.velocityMs + ' m/s)';
          if (m.id === cs.snellMat) op.selected = true;
          smS.appendChild(op);
        });
        smS.addEventListener('change', function () { cs.snellMat = smS.value; refreshC5(); });
        smW.appendChild(smS); c5In.appendChild(smW);
        [['Water Shift (mm)', 'snellWaterShift', 0.25], ['Focal (mm)', 'snellFocal', 1], ['Aperture (mm)', 'snellAper', 0.5]].forEach(function (pr) {
          var w = el('label', 'cs3d-field'); w.appendChild(el('span', null, pr[0]));
          var inp = document.createElement('input'); inp.type = 'number'; inp.step = String(pr[2]); inp.value = String(cs[pr[1]]);
          inp.addEventListener('input', function () { cs[pr[1]] = Number(inp.value) || 0.1; refreshC5(); });
          w.appendChild(inp); c5In.appendChild(w);
        });
        c5.appendChild(c5In); refreshC5(); c5.appendChild(c5Out); cg.appendChild(c5);

        // Calculator 6: Capillary Water-Ingress Soak Decay & False-Adhesion Timer
        var c6 = el('div', 'cs3d-calc-card');
        c6.appendChild(el('strong', null, '6. Capillary Water-Ingress Soak Decay & False-Adhesion Timer'));
        var c6Out = el('div', 'cs3d-calc-out');
        var refreshC6 = function () {
          var wd = Data.computeWaterIngressDecay(cs.waterSoakMin, cs.waterGapUm, cs.waterMat);
          c6Out.textContent = 'Fill ' + Math.round(wd.fillFraction * 100) + '% | R_eff = ' + wd.rEffective + ' | Contrast Drop = ' + wd.contrastDropDb + ' dB (' + wd.status + ', Bake ' + wd.recommendedBakeHr + 'h) — ' + wd.guidance;
          c6Out.className = 'cs3d-calc-out ' + (wd.status === 'FALSE_ADHESION_MASKED' ? 'is-fail' : (wd.status.indexOf('DRY') === 0 ? 'is-pass' : 'is-warn'));
        };
        var c6In = el('div', 'cs3d-calc-inputs');
        var wmW = el('label', 'cs3d-field'); wmW.appendChild(el('span', null, 'Matrix'));
        var wmS = document.createElement('select');
        Data.CSAM_MATERIALS.filter(function (m) { return m.id !== 'water' && m.id !== 'air'; }).forEach(function (m) {
          var op = document.createElement('option'); op.value = m.id; op.textContent = m.name;
          if (m.id === cs.waterMat) op.selected = true;
          wmS.appendChild(op);
        });
        wmS.addEventListener('change', function () { cs.waterMat = wmS.value; refreshC6(); });
        wmW.appendChild(wmS); c6In.appendChild(wmW);
        [['Tank Soak (min)', 'waterSoakMin', 5], ['Gap Width (µm)', 'waterGapUm', 0.5]].forEach(function (pr) {
          var w = el('label', 'cs3d-field'); w.appendChild(el('span', null, pr[0]));
          var inp = document.createElement('input'); inp.type = 'number'; inp.step = String(pr[2]); inp.value = String(cs[pr[1]]);
          inp.addEventListener('input', function () { cs[pr[1]] = Number(inp.value) || 0; refreshC6(); });
          w.appendChild(inp); c6In.appendChild(w);
        });
        c6.appendChild(c6In); refreshC6(); c6.appendChild(c6Out); cg.appendChild(c6);

        guideHostRef.appendChild(cg);
      } else if (state.activeHubTab === 'specs') {
        var sBar = el('div', 'cs3d-stage-head');
        sBar.appendChild(el('strong', null, 'Governing J-STD / MIL-STD / NASA C-SAM & Dye Penetrant Matrix'));
        var sInp = document.createElement('input');
        sInp.id = 'cs3dSpecSearch';
        sInp.className = 'cs3d-spec-search';
        sInp.type = 'search';
        sInp.placeholder = 'Filter spec, zone, or defect (e.g. 2030, J-STD-020, 2.4.53, MLCC)...';
        sInp.value = state.specFilter;
        sBar.appendChild(sInp);
        guideHostRef.appendChild(sBar);

        var stw = el('div', 'cs3d-table-wrap');
        var stbl = el('table', 'cs3d-table');
        var sthd = document.createElement('thead');
        var shr = document.createElement('tr');
        ['Standard', 'Scope', 'Inspection Zone', 'Accept Criterion', 'Reject Criterion', 'Dye Penetrant Confirmation'].forEach(function (h) {
          shr.appendChild(el('th', null, h));
        });
        sthd.appendChild(shr); stbl.appendChild(sthd);
        var stbd = document.createElement('tbody');
        var renderRows = function () {
          stbd.replaceChildren();
          var q = state.specFilter.trim().toLowerCase();
          Data.CSAM_SPEC_MATRIX.forEach(function (row) {
            var hay = [row.standard, row.scope, row.zone, row.accept, row.reject, row.dyeRole].join(' ').toLowerCase();
            if (q && hay.indexOf(q) === -1) return;
            var tr = document.createElement('tr');
            [row.standard, row.scope, row.zone, row.accept, row.reject, row.dyeRole].forEach(function (v) {
              tr.appendChild(el('td', null, v));
            });
            stbd.appendChild(tr);
          });
        };
        renderRows();
        sInp.addEventListener('input', function () { state.specFilter = sInp.value; renderRows(); });
        stbl.appendChild(stbd); stw.appendChild(stbl);
        guideHostRef.appendChild(stw);
      } else if (state.activeHubTab === 'artifacts') {
        var ag = el('div', 'cs3d-art-grid');
        Data.CSAM_ARTIFACTS_GUIDE.forEach(function (art) {
          var card = el('article', 'cs3d-tut-card');
          card.appendChild(el('strong', null, art.title));
          card.appendChild(el('p', 'cs3d-stage-hint', 'Looks Like: ' + art.looksLike));
          card.appendChild(el('p', 'cs3d-stage-hint', 'Acoustic Physics: ' + art.trueCause));
          card.appendChild(el('p', 'cs3d-stage-hint', 'How to Confirm: ' + art.howToVerify));
          if (art.demoPreset) {
            var btn = el('button', 'cs3d-btn-sec', 'Load Example on Stage');
            btn.type = 'button';
            btn.addEventListener('click', function () { applyDemoPreset(art.demoPreset); });
            card.appendChild(btn);
          }
          ag.appendChild(card);
        });
        guideHostRef.appendChild(ag);
      }
    }

    // -------------------------------------------------------------------------
    // TELEMETRY KPIs & VERDICT BOX + SYNC HELPERS
    // -------------------------------------------------------------------------
    function renderKpisAndVerdict(ev) {
      if (kpiGridRef) {
        kpiGridRef.replaceChildren();
        var t = ev.txMetrics;
        var sn = ev.snell;
        var kpis = [
          ['Spot Size (-6 dB)', t.spotSizeUm + ' µm'],
          ['Axial Res.', t.axialResUm + ' µm'],
          ['Two-Way Loss', t.attenDb + ' dB'],
          ['Snell Focus Shift', sn.solidFocusDepthMm + ' mm (' + sn.velocityRatio + 'x)'],
          ['Total Delam', (state.blindActive ? 'AUDIT' : ((ev.mode.activeDieDelamPct || ev.mode.dieAttachTotalPct || ev.mode.leadframeDelamPct || 0) + '%'))],
          ['Dye Protocol', state.blindActive ? 'LOCKED' : ev.dyeEval.verdict.split(':')[0]]
        ];
        kpis.forEach(function (kp) {
          var box = el('div', 'cs3d-kpi-card');
          box.appendChild(el('span', 'cs3d-kpi-lbl', kp[0]));
          box.appendChild(el('span', 'cs3d-kpi-val', kp[1]));
          kpiGridRef.appendChild(box);
        });
      }

      if (verdictBoxRef) {
        verdictBoxRef.replaceChildren();
        var cls = 'is-pass';
        var titleText = '';
        if (state.blindActive) {
          cls = 'is-warn';
          titleText = 'BLIND AUDIT MODE ACTIVE — Inspect C-Scan / T-Scan / B-Scan & A-Scan Phase, then submit PASS or REJECT above.';
        } else {
          cls = ev.overallVerdict.indexOf('FAIL') !== -1 || ev.overallVerdict.indexOf('REJECT') !== -1
            ? 'is-fail'
            : (ev.overallVerdict.indexOf('WARN') !== -1 || ev.overallVerdict.indexOf('INFO') !== -1 ? 'is-warn' : 'is-pass');
          titleText = ev.overallVerdict + ' — ' + ev.visibilityStatus + ' | ' + ev.guidance;
        }
        verdictBoxRef.className = 'cs3d-verdict ' + cls;
        verdictBoxRef.textContent = titleText;
      }
    }

    function syncAllControlsFromState() {
      var pair = getCommodityAndMode(state);
      if (commSelRef) commSelRef.value = pair.comm.id;
      if (modeSelRef) {
        modeSelRef.replaceChildren();
        pair.comm.modes.forEach(function (m, idx) {
          var op = document.createElement('option');
          op.value = m.id;
          op.textContent = state.blindActive ? ('Blind Specimen #' + (idx + 1)) : m.name;
          if (m.id === pair.mode.id) op.selected = true;
          modeSelRef.appendChild(op);
        });
        modeSelRef.disabled = state.blindActive;
      }
      if (specSelRef) specSelRef.value = state.specTier;
      if (palSelRef) palSelRef.value = state.palette;
      if (sideTopBtnRef) sideTopBtnRef.classList.toggle('is-active', state.scanSide === 'top');
      if (sideBackBtnRef) sideBackBtnRef.classList.toggle('is-active', state.scanSide === 'backside');
      if (freqSlRef) freqSlRef.value = String(state.freqMhz);
      if (freqValRef) freqValRef.textContent = state.freqMhz + ' MHz';
      if (gateStartSlRef) gateStartSlRef.value = String(state.gateStartPct);
      if (gateStartValRef) gateStartValRef.textContent = state.gateStartPct + '%';
      if (gateWidthSlRef) gateWidthSlRef.value = String(state.gateWidthPct);
      if (gateWidthValRef) gateWidthValRef.textContent = state.gateWidthPct + '%';
      if (gainSlRef) gainSlRef.value = String(state.gainDb);
      if (gainValRef) gainValRef.textContent = '+' + state.gainDb + ' dB';
      if (scanSlRef) scanSlRef.value = String(state.scanlineY);
      if (scanValRef) scanValRef.textContent = state.scanlineY + '%';
      if (soakSlRef) soakSlRef.value = String(state.soakMinutes);
      if (soakValRef) soakValRef.textContent = state.soakMinutes + ' min';

      Object.keys(viewBtnRefs).forEach(function (k) {
        viewBtnRefs[k].classList.toggle('is-active', state.viewMode === k);
      });
      Object.keys(realismBtnRefs).forEach(function (k) {
        realismBtnRefs[k].classList.toggle('is-active', state.realismTier === k);
      });
      Object.keys(oscBtnRefs).forEach(function (k) {
        oscBtnRefs[k].classList.toggle('is-active', state.oscMode === k);
      });

      if (compareBtnRef) compareBtnRef.classList.toggle('is-active', state.compareActive);
      if (compareBarRef) compareBarRef.style.display = state.compareActive ? 'flex' : 'none';
      if (compareSlRef) compareSlRef.value = String(state.compareSplitPct);
      if (compareValRef) compareValRef.textContent = state.compareSplitPct + '% Split';

      if (loupeBtnRef) loupeBtnRef.classList.toggle('is-active', state.loupeActive);
      if (caliperBtnRef) caliperBtnRef.classList.toggle('is-active', state.caliperActive);
      if (bubblesBtnRef) bubblesBtnRef.classList.toggle('is-active', state.surfaceBubbles);
      if (warpBtnRef) warpBtnRef.classList.toggle('is-active', state.packageWarpage);
      if (dyeChemBtnRef) {
        dyeChemBtnRef.textContent = state.dyeChem === 'rhodamine_red' ? 'Dye: Rhodamine Red' : 'Dye: EpoDye Green';
        dyeChemBtnRef.classList.toggle('is-active', state.dyeChem === 'rhodamine_red');
      }
      if (quadBtnRef) quadBtnRef.classList.toggle('is-active', state.showQuadrants);
      if (uvBtnRef) uvBtnRef.classList.toggle('is-active', state.uvOnlyMode);
      if (goldenRefBtnRef) goldenRefBtnRef.classList.toggle('is-active', state.showGoldenOverlay);

      if (probeDefBtnRef) probeDefBtnRef.classList.toggle('is-active', state.probeRegion === 'defect');
      if (probeBondBtnRef) probeBondBtnRef.classList.toggle('is-active', state.probeRegion === 'bonded');
      if (probeEdgeBtnRef) probeEdgeBtnRef.classList.toggle('is-active', state.probeRegion === 'lead_edge');

      if (blindBoxRef) blindBoxRef.style.display = state.blindActive ? 'flex' : 'none';
    }

    function downloadTextFile(filename, content, mimeType) {
      try {
        var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      } catch (e) { /* ignore in headless */ }
    }

    function render() {
      var ev = Data.evaluateCsamInspection(state);
      renderCanvas(ev);
      renderAScanSvg(ev);
      renderKpisAndVerdict(ev);
      renderHubContent(ev);
    }

    // -------------------------------------------------------------------------
    // BUILD WORKSPACE DOM (Zero innerHTML / outerHTML / insertAdjacentHTML)
    // -------------------------------------------------------------------------
    rootEl.replaceChildren();

    var workspace = el('section', 'cs3d-grid');

    // LEFT COLUMN: Stage Card + Synchronized A-Scan Oscilloscope
    var leftCol = el('div', null);
    leftCol.style.cssText = 'display:flex;flex-direction:column;gap:12px;min-width:0;';

    var stageCard = el('div', 'cs3d-stage-card');
    var stageHead = el('div', 'cs3d-stage-head');

    // View mode tabs
    var viewRow = el('div', 'cs3d-cam-bar');
    [
      ['3d_tank', 'cs3dView3dTank', '3D Tank Cutaway'],
      ['c_scan', 'cs3dViewCScan', 'C-Scan (Planar)'],
      ['t_scan', 'cs3dViewTScan', 'THRU-Scan (T-Scan)'],
      ['b_scan', 'cs3dViewBScan', 'Q-BAM B-Scan'],
      ['dye_confirm', 'cs3dViewDyeConfirm', 'Dye / 365 nm UV']
    ].forEach(function (vw) {
      var b = el('button', 'cs3d-pill-btn', vw[2]);
      b.id = vw[1]; b.type = 'button';
      b.addEventListener('click', function () {
        state.viewMode = vw[0];
        syncAllControlsFromState();
        render();
      });
      viewBtnRefs[vw[0]] = b;
      viewRow.appendChild(b);
    });
    stageHead.appendChild(viewRow);

    // Realism 3-Tier Strip
    var realismBar = el('div', 'cs3d-realism-bar');
    [
      ['obvious', 'cs3dRealismObvious', 'Obvious'],
      ['realistic', 'cs3dRealismRealistic', 'Realistic'],
      ['expert', 'cs3dRealismExpert', 'Expert']
    ].forEach(function (rt) {
      var rb = el('button', 'cs3d-realism-btn', rt[2]);
      rb.id = rt[1]; rb.type = 'button';
      rb.addEventListener('click', function () {
        state.realismTier = rt[0];
        state.defectIntensity = rt[0];
        syncAllControlsFromState();
        render();
      });
      realismBtnRefs[rt[0]] = rb;
      realismBar.appendChild(rb);
    });
    stageHead.appendChild(realismBar);
    stageCard.appendChild(stageHead);

    // Metrology & Action Toolbar
    var actionRow = el('div', 'cs3d-action-bar');

    var autoBtn = el('button', 'cs3d-btn-primary', 'Auto-Tune Focus & Gate');
    autoBtn.id = 'cs3dAutoTuneBtn'; autoBtn.type = 'button';
    autoBtn.addEventListener('click', function () {
      var mode = getCommodityAndMode(state).mode;
      state.freqMhz = mode.recFreqMhz || 50;
      state.gateStartPct = clamp(Math.round((mode.optimalGatePct || mode.defectDepthPct || 48) - 7), 12, 84);
      state.scanSide = mode.recSide || state.scanSide;
      state.gateWidthPct = 14;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(autoBtn);

    compareBtnRef = el('button', 'cs3d-pill-btn', 'Split Golden Wipe');
    compareBtnRef.id = 'cs3dCompareBtn'; compareBtnRef.type = 'button';
    compareBtnRef.addEventListener('click', function () {
      state.compareActive = !state.compareActive;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(compareBtnRef);

    loupeBtnRef = el('button', 'cs3d-pill-btn', '2.5x Loupe');
    loupeBtnRef.id = 'cs3dLoupeBtn'; loupeBtnRef.type = 'button';
    loupeBtnRef.addEventListener('click', function () {
      state.loupeActive = !state.loupeActive;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(loupeBtnRef);

    caliperBtnRef = el('button', 'cs3d-pill-btn', 'Caliper (µm)');
    caliperBtnRef.id = 'cs3dCaliperBtn'; caliperBtnRef.type = 'button';
    caliperBtnRef.addEventListener('click', function () {
      state.caliperActive = !state.caliperActive;
      if (state.caliperActive && state.caliperPts.length === 0) {
        state.caliperPts = [{ x: 0.36, y: 0.50 }, { x: 0.62, y: 0.50 }];
      } else if (!state.caliperActive) {
        state.caliperPts = [];
      }
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(caliperBtnRef);

    quadBtnRef = el('button', 'cs3d-pill-btn', 'TM 2030 Quadrants');
    quadBtnRef.id = 'cs3dQuadrantBtn'; quadBtnRef.type = 'button';
    quadBtnRef.addEventListener('click', function () {
      state.showQuadrants = !state.showQuadrants;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(quadBtnRef);

    uvBtnRef = el('button', 'cs3d-pill-btn', '365 nm UV Full');
    uvBtnRef.id = 'cs3dUvToggleBtn'; uvBtnRef.type = 'button';
    uvBtnRef.addEventListener('click', function () {
      state.uvOnlyMode = !state.uvOnlyMode;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(uvBtnRef);

    bubblesBtnRef = el('button', 'cs3d-pill-btn', 'Surface Bubbles');
    bubblesBtnRef.id = 'cs3dBubblesBtn'; bubblesBtnRef.type = 'button';
    bubblesBtnRef.addEventListener('click', function () {
      state.surfaceBubbles = !state.surfaceBubbles;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(bubblesBtnRef);

    warpBtnRef = el('button', 'cs3d-pill-btn', 'Pkg Warpage');
    warpBtnRef.id = 'cs3dWarpBtn'; warpBtnRef.type = 'button';
    warpBtnRef.addEventListener('click', function () {
      state.packageWarpage = !state.packageWarpage;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(warpBtnRef);

    dyeChemBtnRef = el('button', 'cs3d-pill-btn', 'Dye: EpoDye Green');
    dyeChemBtnRef.id = 'cs3dDyeChemBtn'; dyeChemBtnRef.type = 'button';
    dyeChemBtnRef.addEventListener('click', function () {
      state.dyeChem = state.dyeChem === 'epodye_green' ? 'rhodamine_red' : 'epodye_green';
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(dyeChemBtnRef);

    var blindBtn = el('button', 'cs3d-btn-sec', 'Blind C-SAM Audit');
    blindBtn.id = 'cs3dBlindBtn'; blindBtn.type = 'button';
    blindBtn.addEventListener('click', function () {
      state.blindActive = !state.blindActive;
      state.blindFeedback = '';
      if (state.blindActive) {
        var cIdx = state.blindCount % Data.CSAM_COMMODITIES.length;
        var cm = Data.CSAM_COMMODITIES[cIdx];
        state.commodityId = cm.id;
        state.modeId = cm.modes[(state.blindCount + 1) % cm.modes.length].id;
      }
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(blindBtn);

    var expMdBtn = el('button', 'cs3d-btn-sec', 'Export MD');
    expMdBtn.id = 'cs3dExportMdBtn'; expMdBtn.type = 'button';
    expMdBtn.addEventListener('click', function () {
      var ev = Data.evaluateCsamInspection(state);
      downloadTextFile('csam-inspection-report.md', Data.buildCsamReportMarkdown(ev, state), 'text/markdown');
    });
    actionRow.appendChild(expMdBtn);

    var expCsvBtn = el('button', 'cs3d-btn-sec', 'Export CSV');
    expCsvBtn.id = 'cs3dExportCsvBtn'; expCsvBtn.type = 'button';
    expCsvBtn.addEventListener('click', function () {
      var ev = Data.evaluateCsamInspection(state);
      downloadTextFile('csam-inspection-report.csv', Data.buildCsamReportCsv(ev, state), 'text/csv');
    });
    actionRow.appendChild(expCsvBtn);

    stageCard.appendChild(actionRow);

    // Split-Screen Golden Wipe Bar
    compareBarRef = el('div', 'cs3d-compare-bar');
    compareBarRef.id = 'cs3dCompareBar';
    compareBarRef.appendChild(el('span', null, 'Golden Known-Good Wipe:'));
    compareSlRef = document.createElement('input');
    compareSlRef.id = 'cs3dCompareSlider';
    compareSlRef.type = 'range';
    compareSlRef.min = '5'; compareSlRef.max = '95'; compareSlRef.value = String(state.compareSplitPct);
    compareSlRef.addEventListener('input', function () {
      state.compareSplitPct = Number(compareSlRef.value);
      syncAllControlsFromState();
      renderCanvas(Data.evaluateCsamInspection(state));
    });
    compareValRef = el('span', 'cs3d-val-pill', state.compareSplitPct + '% Split');
    compareBarRef.appendChild(compareSlRef);
    compareBarRef.appendChild(compareValRef);
    stageCard.appendChild(compareBarRef);

    // Blind Audit Box
    blindBoxRef = el('div', 'cs3d-blind-card');
    blindBoxRef.id = 'cs3dBlindBox';
    blindBoxRef.style.display = 'none';
    blindBoxRef.appendChild(el('strong', null, 'BLIND QUAL AUDIT: Does this unit PASS or REJECT?'));
    var bBtns = el('div', null);
    bBtns.style.cssText = 'display:flex;gap:8px;align-items:center;';
    var bPass = el('button', 'cs3d-btn-primary', 'Disposition: PASS');
    bPass.id = 'cs3dBlindPassBtn'; bPass.type = 'button';
    var bRej = el('button', 'cs3d-btn-sec', 'Disposition: REJECT');
    bRej.id = 'cs3dBlindRejectBtn'; bRej.type = 'button';
    blindStatusRef = el('span', null, 'Awaiting auditor disposition...');
    blindStatusRef.id = 'cs3dBlindStatus';
    var submitBlind = function (userRejects) {
      var ev = Data.evaluateCsamInspection(state);
      var actualReject = ev.overallVerdict.indexOf('FAIL') !== -1 || ev.overallVerdict.indexOf('REJECT') !== -1;
      var ok = userRejects === actualReject;
      state.blindCount += 1;
      if (ok) { state.blindScore += 1; state.blindStreak += 1; } else { state.blindStreak = 0; }
      blindStatusRef.textContent = (ok ? 'CORRECT! ' : 'MISSED! ') + 'True finding: ' + ev.mode.name + ' (' + ev.overallVerdict + '). Score ' + state.blindScore + '/' + state.blindCount + ' (Streak ' + state.blindStreak + ').';
    };
    bPass.addEventListener('click', function () { submitBlind(false); });
    bRej.addEventListener('click', function () { submitBlind(true); });
    bBtns.appendChild(bPass); bBtns.appendChild(bRej);
    blindBoxRef.appendChild(bBtns);
    blindBoxRef.appendChild(blindStatusRef);
    stageCard.appendChild(blindBoxRef);

    // Main High-DPI Canvas
    var canvasWrap = el('div', 'cs3d-canvas-wrap');
    canvas = document.createElement('canvas');
    canvas.id = 'cs3dCanvas';
    canvas.className = 'cs3d-canvas';
    canvas.width = LOGICAL_W;
    canvas.height = LOGICAL_H;
    ctx = canvas.getContext('2d');
    canvasWrap.appendChild(canvas);
    stageCard.appendChild(canvasWrap);
    leftCol.appendChild(stageCard);

    // Synchronized Live RF A-Scan / Envelope / FFT Oscilloscope Card
    var oscCard = el('div', 'cs3d-ascan-card');
    var oscHead = el('div', 'cs3d-ascan-head');
    oscHead.appendChild(el('strong', null, 'LIVE SYNCHRONIZED A-SCAN RF OSCILLOSCOPE'));
    ascanBadgeRef = el('span', 'cs3d-val-pill', 'GATE LOCKED');
    ascanBadgeRef.id = 'cs3dAScanBadge';
    oscHead.appendChild(ascanBadgeRef);
    oscCard.appendChild(oscHead);

    var oscCtrlRow = el('div', null);
    oscCtrlRow.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;margin-bottom:6px;';

    var probeRow = el('div', null);
    probeRow.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;';
    [
      ['defect', 'cs3dProbeDefectBtn', 'Probe: Defect Center'],
      ['bonded', 'cs3dProbeBondedBtn', 'Probe: Bonded Zone'],
      ['lead_edge', 'cs3dProbeEdgeBtn', 'Probe: Lead Edge']
    ].forEach(function (pr) {
      var pb = el('button', 'cs3d-pill-btn', pr[2]);
      pb.id = pr[1]; pb.type = 'button';
      pb.addEventListener('click', function () {
        state.probeRegion = pr[0];
        if (pr[0] === 'defect') state.probeNorm = { x: 0.50, y: 0.50 };
        else if (pr[0] === 'bonded') state.probeNorm = { x: 0.56, y: 0.36 };
        else state.probeNorm = { x: 0.19, y: 0.50 };
        syncAllControlsFromState();
        render();
      });
      if (pr[0] === 'defect') probeDefBtnRef = pb;
      if (pr[0] === 'bonded') probeBondBtnRef = pb;
      if (pr[0] === 'lead_edge') probeEdgeBtnRef = pb;
      probeRow.appendChild(pb);
    });
    oscCtrlRow.appendChild(probeRow);

    var oscPills = el('div', 'cs3d-osc-pills');
    [
      ['rf', 'cs3dOscModeRf', 'RF Bipolar'],
      ['env', 'cs3dOscModeEnv', 'Rectified Env'],
      ['fft', 'cs3dOscModeFft', 'FFT Spectrum MHz']
    ].forEach(function (om) {
      var ob = el('button', 'cs3d-pill-btn', om[2]);
      ob.id = om[1]; ob.type = 'button';
      ob.addEventListener('click', function () {
        state.oscMode = om[0];
        syncAllControlsFromState();
        renderAScanSvg(Data.evaluateCsamInspection(state));
      });
      oscBtnRefs[om[0]] = ob;
      oscPills.appendChild(ob);
    });
    goldenRefBtnRef = el('button', 'cs3d-pill-btn', 'Golden Ref Overlay');
    goldenRefBtnRef.id = 'cs3dGoldenRefBtn'; goldenRefBtnRef.type = 'button';
    goldenRefBtnRef.addEventListener('click', function () {
      state.showGoldenOverlay = !state.showGoldenOverlay;
      syncAllControlsFromState();
      renderAScanSvg(Data.evaluateCsamInspection(state));
    });
    oscPills.appendChild(goldenRefBtnRef);
    oscCtrlRow.appendChild(oscPills);
    oscCard.appendChild(oscCtrlRow);

    ascanSvgRef = svgEl('svg', { id: 'cs3dAScanSvg', class: 'cs3d-ascan-svg', viewBox: '0 0 480 158' });
    oscCard.appendChild(ascanSvgRef);
    leftCol.appendChild(oscCard);
    workspace.appendChild(leftCol);

    // RIGHT COLUMN: Inspection Setup Controls + KPIs + Verdict
    var rightCol = el('aside', 'cs3d-panel');

    var makeField = function (lblText, inputNode, valNode) {
      var w = el('label', 'cs3d-field');
      var top = el('div', valNode ? 'cs3d-slider-head' : null);
      top.appendChild(el('span', null, lblText));
      if (valNode) top.appendChild(valNode);
      w.appendChild(top);
      w.appendChild(inputNode);
      return w;
    };

    commSelRef = document.createElement('select');
    commSelRef.id = 'cs3dCommoditySelect';
    Data.CSAM_COMMODITIES.forEach(function (c) {
      var op = document.createElement('option'); op.value = c.id; op.textContent = c.name;
      commSelRef.appendChild(op);
    });
    commSelRef.addEventListener('change', function () {
      state.commodityId = commSelRef.value;
      var cm = Data.CSAM_COMMODITIES.find(function (c) { return c.id === state.commodityId; }) || Data.CSAM_COMMODITIES[0];
      state.modeId = (cm.modes[1] || cm.modes[0]).id;
      syncAllControlsFromState();
      render();
    });
    rightCol.appendChild(makeField('1. Device / Package Architecture', commSelRef));

    modeSelRef = document.createElement('select');
    modeSelRef.id = 'cs3dModeSelect';
    modeSelRef.addEventListener('change', function () {
      state.modeId = modeSelRef.value;
      syncAllControlsFromState();
      render();
    });
    rightCol.appendChild(makeField('2. Defect / Healthy / Artifact Scenario', modeSelRef));

    specSelRef = document.createElement('select');
    specSelRef.id = 'cs3dSpecTierSelect';
    [
      ['jstd020_qual', 'IPC/JEDEC J-STD-020F / J-STD-035'],
      ['mil883_2030', 'MIL-STD-883 TM 2030 (Die Attach / Quad)'],
      ['nasa_pem_space', 'NASA PEM-INST-001 / MIL-STD-1580']
    ].forEach(function (o) {
      var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1];
      specSelRef.appendChild(op);
    });
    specSelRef.addEventListener('change', function () { state.specTier = specSelRef.value; render(); });
    rightCol.appendChild(makeField('3. Governing Spec Tier', specSelRef));

    palSelRef = document.createElement('select');
    palSelRef.id = 'cs3dPaletteSelect';
    [
      ['phase_red', 'Phase Polarity (Crimson -R / Ice +R)'],
      ['grayscale', 'Classic Acoustic Grayscale'],
      ['ironbow', 'Ironbow Thermal Acoustic'],
      ['tof_depth', 'Time-of-Flight (TOF) Depth Map']
    ].forEach(function (o) {
      var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1];
      palSelRef.appendChild(op);
    });
    palSelRef.addEventListener('change', function () { state.palette = palSelRef.value; render(); });
    rightCol.appendChild(makeField('4. Acoustic Color LUT Palette', palSelRef));

    // Top-side vs Backside scan direction toggle
    var sideRow = el('div', 'cs3d-side-bar');
    sideTopBtnRef = el('button', 'cs3d-pill-btn', 'Top-Side Scan');
    sideTopBtnRef.id = 'cs3dSideTopBtn'; sideTopBtnRef.type = 'button';
    sideBackBtnRef = el('button', 'cs3d-pill-btn', 'Backside Thru-Paddle');
    sideBackBtnRef.id = 'cs3dSideBackBtn'; sideBackBtnRef.type = 'button';
    sideTopBtnRef.addEventListener('click', function () { state.scanSide = 'top'; syncAllControlsFromState(); render(); });
    sideBackBtnRef.addEventListener('click', function () { state.scanSide = 'backside'; syncAllControlsFromState(); render(); });
    sideRow.appendChild(sideTopBtnRef);
    sideRow.appendChild(sideBackBtnRef);
    rightCol.appendChild(sideRow);

    function makeRangeControl(id, lbl, min, max, step, val, unitStr, onInput) {
      var inp = document.createElement('input');
      inp.id = id; inp.type = 'range';
      inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(val);
      var vSpan = el('span', 'cs3d-val-pill', (unitStr === '+' ? '+' : '') + val + (unitStr === '+' ? ' dB' : ' ' + unitStr));
      inp.addEventListener('input', function () {
        onInput(Number(inp.value));
        syncAllControlsFromState();
        render();
      });
      return { wrap: makeField(lbl, inp, vSpan), input: inp, valEl: vSpan };
    }

    var cFreq = makeRangeControl('cs3dFreqSlider', 'Transducer Center Freq', 15, 230, 5, state.freqMhz, 'MHz', function (v) { state.freqMhz = v; });
    freqSlRef = cFreq.input; freqValRef = cFreq.valEl; rightCol.appendChild(cFreq.wrap);

    var cGateS = makeRangeControl('cs3dGateStartSlider', 'Electronic Gate Start (TOF)', 10, 86, 1, state.gateStartPct, '%', function (v) { state.gateStartPct = v; });
    gateStartSlRef = cGateS.input; gateStartValRef = cGateS.valEl; rightCol.appendChild(cGateS.wrap);

    var cGateW = makeRangeControl('cs3dGateWidthSlider', 'Gate Width', 4, 32, 1, state.gateWidthPct, '%', function (v) { state.gateWidthPct = v; });
    gateWidthSlRef = cGateW.input; gateWidthValRef = cGateW.valEl; rightCol.appendChild(cGateW.wrap);

    var cGain = makeRangeControl('cs3dGainSlider', 'Receiver Gain', 0, 42, 1, state.gainDb, '+', function (v) { state.gainDb = v; });
    gainSlRef = cGain.input; gainValRef = cGain.valEl; rightCol.appendChild(cGain.wrap);

    var cScan = makeRangeControl('cs3dScanlineYSlider', 'B-Scan Cross-Section Line Y', 10, 90, 2, state.scanlineY, '%', function (v) { state.scanlineY = v; });
    scanSlRef = cScan.input; scanValRef = cScan.valEl; rightCol.appendChild(cScan.wrap);

    var cSoak = makeRangeControl('cs3dSoakSlider', 'DI Water Tank Soak Time (Ingress Decay)', 0, 45, 5, state.soakMinutes, 'min', function (v) { state.soakMinutes = v; });
    soakSlRef = cSoak.input; soakValRef = cSoak.valEl; rightCol.appendChild(cSoak.wrap);

    kpiGridRef = el('div', 'cs3d-kpi-grid');
    kpiGridRef.id = 'cs3dKpiGrid';
    rightCol.appendChild(kpiGridRef);

    verdictBoxRef = el('div', 'cs3d-verdict');
    verdictBoxRef.id = 'cs3dVerdictBox';
    rightCol.appendChild(verdictBoxRef);

    workspace.appendChild(rightCol);
    rootEl.appendChild(workspace);

    // BOTTOM SECTION: 6-Tab Interactive Mastery Hub
    guideHostRef = el('section', 'cs3d-guide-panel');
    guideHostRef.id = 'cs3dGuidePanel';
    rootEl.appendChild(guideHostRef);

    // -------------------------------------------------------------------------
    // POINTER INTERACTION (3D Orbit/Zoom, Canvas Probe Click, Loupe Track, Caliper)
    // -------------------------------------------------------------------------
    var dragging = false;
    var dragLastX = 0;
    var dragLastY = 0;
    var dragMoved = 0;

    function clientToCanvasNorm(e) {
      var rect = canvas.getBoundingClientRect();
      var nx = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      var ny = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      return { x: nx, y: ny };
    }

    canvas.addEventListener('pointerdown', function (e) {
      dragging = true;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      dragMoved = 0;
    });

    canvas.addEventListener('pointermove', function (e) {
      var pt = clientToCanvasNorm(e);
      state.pointerNorm = pt;
      if (dragging && state.viewMode === '3d_tank') {
        var dx = e.clientX - dragLastX;
        var dy = e.clientY - dragLastY;
        dragMoved += Math.abs(dx) + Math.abs(dy);
        state.yawDeg = clamp(state.yawDeg + dx * 0.45, -75, 75);
        state.tiltDeg = clamp(state.tiltDeg + dy * 0.35, 10, 68);
        dragLastX = e.clientX;
        dragLastY = e.clientY;
        renderCanvas(Data.evaluateCsamInspection(state));
      } else if (state.loupeActive || (state.caliperActive && state.caliperPts.length === 1)) {
        renderCanvas(Data.evaluateCsamInspection(state));
      }
    });

    canvas.addEventListener('pointerup', function (e) {
      var wasClick = dragMoved < 6;
      dragging = false;
      if (!wasClick) return;
      var pt = clientToCanvasNorm(e);
      if (state.caliperActive) {
        if (state.caliperPts.length >= 2 || state.caliperPts.length === 0) {
          state.caliperPts = [pt];
        } else {
          state.caliperPts.push(pt);
        }
        renderCanvas(Data.evaluateCsamInspection(state));
        return;
      }
      if (state.viewMode === 'c_scan' || state.viewMode === 't_scan') {
        // Normalize click within scan window (62..758, 54..452)
        var fx = clamp((pt.x * LOGICAL_W - 62) / 696, 0.05, 0.95);
        var fy = clamp((pt.y * LOGICAL_H - 54) / 398, 0.05, 0.95);
        state.probeNorm = { x: fx, y: fy };
        var dCenter = Math.hypot(fx - 0.5, fy - 0.5);
        if (fx < 0.25 || fx > 0.75) state.probeRegion = 'lead_edge';
        else if (dCenter < 0.14) state.probeRegion = 'defect';
        else state.probeRegion = 'bonded';
        syncAllControlsFromState();
        render();
      }
    });

    canvas.addEventListener('wheel', function (e) {
      if (state.viewMode !== '3d_tank') return;
      e.preventDefault();
      state.zoom = clamp(state.zoom + (e.deltaY < 0 ? 0.08 : -0.08), 0.70, 1.55);
      renderCanvas(Data.evaluateCsamInspection(state));
    }, { passive: false });

    // Theme Sync via localStorage('dla-milspec-theme-v1')
    var themeBtn = document.getElementById('cs3dThemeToggle');
    function applyTheme(nextTheme, persist) {
      var clean = nextTheme === 'light' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', clean);
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', clean === 'light' ? '#f8fafc' : '#050a14');
      if (themeBtn) themeBtn.textContent = clean === 'light' ? '🌙 Lab Dark' : '☀️ Lab Light';
      if (persist) {
        try { localStorage.setItem(THEME_KEY, clean); } catch (err) { /* ignore */ }
      }
    }
    try {
      var savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === 'light' || savedTheme === 'dark') {
        applyTheme(savedTheme, false);
      } else {
        applyTheme(document.documentElement.getAttribute('data-theme') || 'dark', false);
      }
    } catch (err) { /* ignore */ }

    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
        applyTheme(cur === 'light' ? 'dark' : 'light', true);
      });
    }
    root.addEventListener('storage', function (ev) {
      if (ev.key === THEME_KEY && (ev.newValue === 'light' || ev.newValue === 'dark')) {
        applyTheme(ev.newValue, false);
      }
    });

    syncAllControlsFromState();
    render();
    return {
      getState: function () { return state; },
      render: render,
      applyDemoPreset: applyDemoPreset
    };
  }

  // Auto-mount on page load if running inside csam-3d-lab.html
  if (typeof document !== 'undefined') {
    var autoMount = function () {
      var rootNode = document.getElementById('csam3dRoot');
      if (rootNode && !rootNode.dataset.cs3dMounted) {
        rootNode.dataset.cs3dMounted = '1';
        mountCsam3dLab(rootNode);
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', autoMount);
    } else {
      autoMount();
    }
  }

  return {
    mountCsam3dLab: mountCsam3dLab
  };
}));
