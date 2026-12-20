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
  var AC_W = 360;
  var AC_H = 248;
  var BS_W = 340;
  var BS_H = 200;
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

    // phase_red: authentic Nordson SONOSCAN Grayscale (+R structural metal/Si) + Crimson (-R air delam)
    out.phase_red = makeLut(function (s) {
      if (s < 0) {
        var mag = -s;
        if (mag < 0.14) {
          var t0 = mag / 0.14;
          return [lerp(12, 64, t0), lerp(14, 16, t0), lerp(18, 22, t0)];
        }
        var n = Math.pow((mag - 0.14) / 0.86, 0.78);
        if (n < 0.75) {
          var q = n / 0.75;
          return [lerp(64, 234, q), lerp(16, 24, q), lerp(22, 54, q)];
        }
        var qh = (n - 0.75) / 0.25;
        return [lerp(234, 255, qh), lerp(24, 118, qh), lerp(54, 128, qh)];
      }
      var p = Math.pow(s, 0.86);
      var g = lerp(12, 240, p);
      return [g * 0.96, g * 0.99, Math.min(255, g * 1.03)];
    });

    // grayscale: classic J-STD-035 B&W acoustic (photographic gray +R, stark bright white -R)
    out.grayscale = makeLut(function (s) {
      if (s < 0) {
        var n = Math.pow(-s, 0.72);
        var w = lerp(16, 255, n);
        return [Math.min(255, w * 1.01), w * 0.99, w * 0.97];
      }
      var p = Math.pow(s, 0.86);
      var g = lerp(10, 218, p);
      return [g, g, g];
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

    // sonoscan_rainbow: industry spectral LUT (obsidian -> indigo -> cobalt -> cyan -> emerald -> gold -> scarlet)
    out.sonoscan_rainbow = makeLut(function (s) {
      var u = s < 0 ? clamp(0.55 + (-s) * 0.45, 0.55, 1.0) : clamp(s * 0.55, 0.0, 0.55);
      if (u < 0.18) {
        var k1 = u / 0.18;
        return [lerp(8, 36, k1), lerp(10, 48, k1), lerp(24, 165, k1)];
      }
      if (u < 0.38) {
        var k2 = (u - 0.18) / 0.20;
        return [lerp(36, 16, k2), lerp(48, 200, k2), lerp(165, 215, k2)];
      }
      if (u < 0.58) {
        var k3 = (u - 0.38) / 0.20;
        return [lerp(16, 235, k3), lerp(200, 212, k3), lerp(215, 36, k3)];
      }
      if (u < 0.82) {
        var k4 = (u - 0.58) / 0.24;
        return [lerp(235, 245, k4), lerp(212, 34, k4), lerp(36, 66, k4)];
      }
      var k5 = (u - 0.82) / 0.18;
      return [lerp(245, 255, k5), lerp(34, 150, k5), lerp(66, 155, k5)];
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
      focusOffsetMm: 0,
      gateStartPct: 42,
      gateWidthPct: 14,
      gainDb: 20,
      scanlineY: 50,
      soakMinutes: 0,
      surfaceBubbles: false,
      packageWarpage: false,
      surfaceFollower: false,
      detectionMode: 'phase',
      roiActive: false,
      roiBox: { x0: 0.30, y0: 0.26, x1: 0.70, y1: 0.74 },
      roiThreshPct: 35,
      roiDragStart: null,
      customScanImg: null,
      customScanName: '',
      customFovUm: 4000,
      reflowDeltaActive: false,
      polishPlanePct: 50,
      bgaGrid: Data.createDefaultBgaDyeGrid(),
      selectedBgaBallId: 'A1',
      dyeChem: 'epodye_green',   // 'epodye_green' | 'rhodamine_red'
      yawDeg: -28,
      tiltDeg: 32,
      zoom: 1.0,
      probeRegion: 'defect',     // 'defect' | 'bonded' | 'lead_edge'
      probeNorm: { x: 0.50, y: 0.50 },
      pointerNorm: { x: 0.50, y: 0.50 },
      pointerInsideScan: false,
      ascanHoverPct: null,
      loupeActive: false,
      caliperActive: false,
      caliperPts: [],
      compareActive: false,
      compareSplitPct: 50,
      oscMode: 'rf',             // 'rf' | 'env' | 'fft' | 'profile'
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
    var acVoidScoreBuf = new Float32Array(AC_W * AC_H);
    var acSignedBuf = new Float32Array(AC_W * AC_H);
    var customSampleCanvas = makeBufCanvas(AC_W, AC_H);
    var customSampleCtx = customSampleCanvas.getContext('2d');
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
    var vrmBtnRefs = {};
    var detBtnRefs = {};
    var hubTabRefs = {};
    var tipBtnRefs = {};
    var tooltipPopRef = null;
    var tipState = { id: null, anchor: null, pinned: false };
    var presetSelRef = null;
    var commSelRef = null;
    var modeSelRef = null;
    var specSelRef = null;
    var palSelRef = null;
    var sideTopBtnRef = null;
    var sideBackBtnRef = null;
    var freqSlRef = null;
    var freqValRef = null;
    var freqHintRef = null;
    var focusZSlRef = null;
    var focusZValRef = null;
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
    var surfFollowBtnRef = null;
    var roiBtnRef = null;
    var roiBarRef = null;
    var roiThreshSlRef = null;
    var roiThreshValRef = null;
    var scaleUmInpRef = null;
    var roiReadoutRef = null;
    var reflowDeltaBtnRef = null;
    var uploadBtnRef = null;
    var uploadInputRef = null;
    var clearUploadBtnRef = null;
    var polishBarRef = null;
    var polishSlRef = null;
    var polishValRef = null;
    var bgaBarRef = null;
    var bgaBallPillRef = null;
    var bgaTypeSelRef = null;
    var bgaCovSelRef = null;
    var bgaSummaryRef = null;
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
    // Returns { delam, popcornWing, cornerVoid, inDie, inPaddle, rimFactor }
    function evaluateDefectFieldAt(u, v, comm, mode, freqMhz) {
      var dx = u - 0.5;
      var dy = v - 0.5;
      var rDist = Math.hypot(dx, dy);
      var org = fbmNoise(u * 2.8, v * 2.8, mode.defectDepthPct * 0.13);
      var orgFine = fbmNoise(u * 6.5 + 1.3, v * 6.5 - 0.8, 3.7);
      var microFinger = fbmNoise(u * 13.5 - 0.9, v * 13.5 + 1.7, 7.1);

      var inDie = false;
      var inPaddle = false;
      var edgeProximity = 0;

      if (comm.id === 'qfp_soic') {
        inDie = Math.abs(dx) <= 0.13 && Math.abs(dy) <= 0.15;
        inPaddle = Math.abs(dx) <= 0.19 && Math.abs(dy) <= 0.22;
        edgeProximity = Math.max(Math.abs(dx) / 0.19, Math.abs(dy) / 0.22);
      } else if (comm.id === 'qfn_epad') {
        inDie = Math.abs(dx) <= 0.16 && Math.abs(dy) <= 0.18;
        inPaddle = Math.abs(dx) <= 0.24 && Math.abs(dy) <= 0.26;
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
        return { delam: 0, popcornWing: 0, cornerVoid: 0, inDie: inDie, inPaddle: inPaddle, rimFactor: 0 };
      }

      // Artifact: Polyimide die coat has mild perimeter halo on C-scan but low R mismatch & zero air rim
      if (mode.artifactType === 'polyimide') {
        var piEdge = clamp(1 - Math.abs(rDist - 0.11) / 0.045, 0, 1);
        return { delam: piEdge * 0.44, popcornWing: 0, cornerVoid: 0, inDie: inDie, inPaddle: inPaddle, rimFactor: 0 };
      }

      var delam = 0;
      var popcornWing = 0;
      var cornerVoid = 0;
      var mid = mode.id;

      function voidBubble(cx, cy, rad) {
        var d = Math.hypot(dx - cx, dy - cy);
        return clamp((rad + 0.018 - d) / 0.024, 0, 1);
      }

      if (mode.fullLengthSurfaceBreaking || mode.surfaceBreaking) {
        // Organic capillary wedge advancing inward from left package edge
        var xProg = clamp((0.52 - u) / 0.44, 0, 1);
        var centerOff = Math.abs(dy + 0.03 * Math.sin(u * 13) + 0.045 * org + 0.018 * microFinger);
        var halfBand = 0.11 + 0.08 * xProg;
        if (u > 0.075 && u < 0.48) {
          delam = clamp(((halfBand + 0.03) - centerOff) / 0.045, 0, 1) * clamp(0.74 + 0.26 * (0.5 + 0.5 * orgFine), 0, 1);
        }
      } else if (mode.hasPopcornWingCrack || mid.indexOf('popcorn') !== -1) {
        // Die paddle / central delam + dendritic oblique 45-degree wing cracks
        if (inPaddle) {
          var pDist = rDist + 0.04 * org + 0.016 * microFinger;
          delam = clamp((0.24 - pDist) / 0.045, 0, 1) * clamp(0.80 + 0.20 * orgFine, 0, 1);
        }
        var wDx = dx - 0.16;
        var wDy = Math.abs(dy);
        var dRight = Math.abs(wDy - (wDx * 0.48 + 0.028 * org + 0.012 * microFinger));
        if (wDx > -0.02 && wDx < 0.25 && dRight < 0.034) {
          popcornWing = clamp((0.034 - dRight) / 0.016, 0.2, 0.96);
        }
        var wLx = -dx - 0.16;
        var dLeft = Math.abs(wDy - (wLx * 0.42 + 0.024 * orgFine + 0.01 * microFinger));
        if (wLx > -0.02 && wLx < 0.22 && dLeft < 0.032) {
          popcornWing = Math.max(popcornWing, clamp((0.032 - dLeft) / 0.015, 0.2, 0.92));
        }
      } else if (mid.indexOf('flex') !== -1) {
        // 45-degree arcuate MLCC flex crack from lower-left termination
        var flexDist = Math.abs((u - 0.27) - (v - 0.64) * 0.62 + 0.018 * org);
        if (v > 0.50 && u > 0.21 && u < 0.45 && flexDist < 0.028) {
          delam = clamp((0.028 - flexDist) / 0.014, 0.25, 0.98);
        }
      } else if (mid.indexOf('seal') !== -1 || mid.indexOf('braze') !== -1) {
        // Localized capillary channel breach cutting cleanly across bottom-right hermetic seal ring
        var chDist = Math.abs((u - 0.70) * 0.7 - (v - 0.80) * 0.7 + 0.016 * orgFine);
        if (u > 0.57 && u < 0.85 && v > 0.70 && v < 0.88 && chDist < 0.038) {
          delam = clamp((0.038 - chDist) / 0.018, 0.25, 0.96);
        }
      } else if (mid.indexOf('corner') !== -1 || mid.indexOf('quadrant') !== -1) {
        // Realistic coalesced spherical/elliptical outgassing corner & quadrant voids inside die attach
        cornerVoid = Math.max(
          voidBubble(-0.145, -0.155, 0.054),
          voidBubble(0.140, -0.148, 0.046),
          voidBubble(-0.132, 0.142, 0.038),
          voidBubble(0.152, 0.146, 0.058),
          voidBubble(-0.105, -0.110, 0.032)
        );
        if (inPaddle) {
          delam = Math.max(
            voidBubble(0.035, -0.025, 0.050),
            voidBubble(-0.048, 0.042, 0.042),
            voidBubble(0.065, 0.055, 0.034)
          );
        }
      } else if (mid.indexOf('bump') !== -1 || mid.indexOf('c4') !== -1 || mid.indexOf('fillet') !== -1) {
        if (mid.indexOf('bump') !== -1 || mid.indexOf('c4') !== -1) {
          delam = Math.max(
            voidBubble(-0.09, 0.06, 0.055),
            voidBubble(0.11, -0.07, 0.048),
            voidBubble(0.02, 0.01, 0.032)
          );
        } else if (inDie && edgeProximity + 0.08 * org > 0.82) {
          delam = clamp(((edgeProximity + 0.08 * org) - 0.82) / 0.12, 0.2, 0.94);
        }
      } else if (mid.indexOf('porosity') !== -1) {
        // Dispersed sintered-Ag micro-porosity pockets across die attach
        if (inDie && orgFine > 0.20) {
          delam = clamp((orgFine - 0.20) * 2.2, 0.20, 0.90);
        }
      } else if (mid.indexOf('water_false_adhesion') !== -1) {
        if (inPaddle && edgeProximity + 0.06 * org > 0.76) {
          delam = clamp(((edgeProximity + 0.06 * org) - 0.76) / 0.14, 0.2, 0.92);
        }
      } else {
        // General organic dendritic delamination island inside active die or attach plane
        var islandDist = Math.hypot(dx * 1.12 - 0.015, dy * 1.04 + 0.01) + 0.042 * org + 0.022 * orgFine + 0.012 * microFinger;
        var thresh = freqMhz >= 100 ? 0.132 : 0.146;
        if (inPaddle || inDie) {
          delam = clamp((thresh - islandDist) / 0.034, 0, 1);
        }
      }

      var maxRaw = Math.max(delam, popcornWing, cornerVoid);
      var rimFactor = (maxRaw > 0.08 && maxRaw < 0.56)
        ? Math.sin(clamp((maxRaw - 0.08) / 0.48, 0, 1) * Math.PI)
        : 0;

      return {
        delam: delam,
        popcornWing: popcornWing,
        cornerVoid: cornerVoid,
        inDie: inDie,
        inPaddle: inPaddle,
        rimFactor: rimFactor
      };
    }

    // Check water ingress decay spatially (capillary wicks fastest near edge & full soak)
    function computeLocalWaterFactor(u, v, mode, soakMinutes, evalData) {
      var effSoak = mode.artifactType === 'water_filled' ? Math.max(22, soakMinutes || 0) : (soakMinutes || 0);
      if (effSoak <= 0 || mode.isHealthy || mode.artifactType === 'polyimide') return 0;
      var fillFrac = evalData && evalData.waterDecay ? evalData.waterDecay.fillFraction : 0;
      if (fillFrac <= 0.01) return 0;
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
      var detMode = rState.detectionMode || 'phase';
      var fm = evalData.focusMetrics || { psfBlurScale: 1, ampFactor: 1, sawFringeStrength: 0, status: 'OPTIMAL_WAIST' };
      var vrmPlane = evalData.vrmPlane || Data.getVrmDepthPlane(rState.gateStartPct + rState.gateWidthPct * 0.5);

      tCtx.fillStyle = '#040914';
      tCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      var gx = 62;
      var gy = 54;
      var gw = 696;
      var gh = 398;

      var gateCenter = rState.gateStartPct + rState.gateWidthPct * 0.5;
      var gateHalf = Math.max(4, rState.gateWidthPct * 0.5);
      var gainScale = clamp(0.48 + rState.gainDb / 28, 0.42, 1.85);
      var gainNoiseBoost = rState.gainDb > 26 ? (1 + (rState.gainDb - 26) * 0.065) : 1.0;
      var psfTight = clamp(((rState.freqMhz - 15) / 175) / Math.max(1, fm.psfBlurScale), 0.05, 1.0);
      var attenDb = evalData.txMetrics ? evalData.txMetrics.attenDb : 10;
      var attenPenalty = isTScan ? 0 : clamp((attenDb - 14) / 28, 0, 0.58);
      var attenAmpMult = 1 - attenPenalty * 0.55;

      if (rState.customScanImg) {
        tCtx.drawImage(rState.customScanImg, gx, gy, gw, gh);
        customSampleCtx.clearRect(0, 0, AC_W, AC_H);
        customSampleCtx.drawImage(rState.customScanImg, 0, 0, AC_W, AC_H);
        var sData = customSampleCtx.getImageData(0, 0, AC_W, AC_H).data;
        for (var k = 0; k < AC_W * AC_H; k += 1) {
          var cr = sData[k * 4];
          var cg = sData[k * 4 + 1];
          var cb = sData[k * 4 + 2];
          var redDom = clamp((cr - Math.max(cg, cb) * 0.75) / 135, 0, 1);
          var darkVoid = clamp(1 - (cr * 0.299 + cg * 0.587 + cb * 0.114) / 110, 0, 1);
          var scVal = isTScan ? darkVoid : Math.max(redDom, darkVoid * 0.65);
          acVoidScoreBuf[k] = scVal;
          acSignedBuf[k] = isTScan ? (1 - scVal) : (redDom > 0.2 ? -redDom : (cr * 0.299 + cg * 0.587 + cb * 0.114) / 255);
        }
        tCtx.strokeStyle = '#22d3ee';
        tCtx.lineWidth = 1.6;
        tCtx.strokeRect(gx, gy, gw, gh);
        tCtx.fillStyle = '#22d3ee';
        tCtx.font = 'bold 12px system-ui, sans-serif';
        tCtx.fillText('REAL LAB SCAN OVERLAY — ' + (rState.customScanName || 'Uploaded Scan') + ' (FOV: ' + (rState.customFovUm || 4000) + ' µm)', gx, 28);
        tCtx.fillStyle = '#94a3b8';
        tCtx.font = '11px ui-monospace, monospace';
        tCtx.fillText('Offline Overlay: Adjust ROI Void Thresh & FOV (µm) above or drag box to run TM 2030 / J-STD quantification', gx, 45);
      } else {
        var data = acImg.data;
        var pIdx = 0;
        var isMolded = comm.id === 'qfp_soic' || comm.id === 'qfn_epad' || comm.id === 'pbga_lga';

        for (var py = 0; py < AC_H; py += 1) {
          var v = py / (AC_H - 1);
          var dy = v - 0.5;
          var scanRowRipple = Math.sin(py * Math.PI) * 0.011;
          for (var px = 0; px < AC_W; px += 1) {
            var u = px / (AC_W - 1);
            var dx = u - 0.5;

            var pkgW = comm.id === 'mlcc_cer' ? 0.42 : 0.43;
            var pkgH = comm.id === 'mlcc_cer' ? 0.31 : 0.42;
            var edgeClearX = pkgW - Math.abs(dx);
            var edgeClearY = pkgH - Math.abs(dy);
            var cornerChamfer = comm.id === 'mlcc_cer' ? 0.036 : 0.022;
            var outsideCorner = (edgeClearX < cornerChamfer && edgeClearY < cornerChamfer && (cornerChamfer - edgeClearX) + (cornerChamfer - edgeClearY) > cornerChamfer * 1.15);
            var inPkg = edgeClearX >= 0 && edgeClearY >= 0 && !outsideCorner;

            if (!inPkg) {
              var bathSpeck = sampleSpeckle(u * 5, v * 5) * 0.03;
              var bathCol = isTScan ? [16 + bathSpeck * 40, 148 + bathSpeck * 40, 180] : [5 + Math.max(0, bathSpeck) * 36, 11, 22];
              data[pIdx++] = bathCol[0];
              data[pIdx++] = bathCol[1];
              data[pIdx++] = bathCol[2];
              data[pIdx++] = 255;
              acVoidScoreBuf[py * AC_W + px] = 0;
              acSignedBuf[py * AC_W + px] = isTScan ? 0.85 : 0.0;
              continue;
            }

            // Package Warpage vs Surface Follower gate tracking
            var rEdge2 = clamp((dx * dx + dy * dy) / 0.24, 0, 1.5);
            var localGate = gateCenter;
            var warpEdgeArtifact = 0;
            if (rState.packageWarpage && !rState.surfaceFollower) {
              localGate = gateCenter + (rEdge2 - 0.38) * 26;
              warpEdgeArtifact = clamp((rEdge2 - 0.62) * 1.85, 0, 0.85);
            }

            // Multi-Depth VRM Z-Stack Layer Weights
            var wFse = Math.exp(-Math.pow((localGate - 14) / 11, 2));
            var wWires = Math.exp(-Math.pow((localGate - 30) / 12, 2));
            var wDie = Math.exp(-Math.pow((localGate - 48) / 14, 2));
            var wAttach = Math.exp(-Math.pow((localGate - 66) / 14, 2));
            var wBack = Math.exp(-Math.pow((localGate - 84) / 14, 2));

            var dDiff = Math.abs(mode.defectDepthPct - localGate);
            var gateMatch = isTScan ? 1.0 : clamp(1.15 - Math.max(0, dDiff - gateHalf * 0.65) / 14, 0.08, 1.0);

            var grainFreq = comm.id === 'power_die' ? 30 : (comm.id === 'mlcc_cer' ? 24 : (14 + 12 * psfTight));
            var speck = sampleSpeckle(u * grainFreq, v * grainFreq);
            var speckFine = sampleSpeckle(u * 42 + 0.3, v * 42 + 0.7);
            var noiseAmt = ((0.042 + 0.036 * (1 - realism.defectIntensity)) * realism.noiseScale + attenPenalty * 0.085) * gainNoiseBoost;

            var df = evaluateDefectFieldAt(u, v, comm, mode, rState.freqMhz);
            var rDist = Math.hypot(dx, dy);

            var structAmp = 0.14 + wFse * 0.22 + scanRowRipple;
            var structTrans = 0.88;
            var minEdge = Math.min(edgeClearX, edgeClearY);

            // Molded Package Edge Chamfer + Pin-1 Laser Dimple + 4 Ejector Marks
            if (isMolded) {
              if (minEdge < 0.022) {
                structAmp -= (0.022 - minEdge) * 2.4;
              }
              if (Math.hypot(dx + 0.34, dy + 0.32) < 0.024) {
                structAmp += 0.24 * (0.4 + 0.6 * wFse);
              }
              var ejDist = Math.min(
                Math.hypot(Math.abs(dx) - 0.33, Math.abs(dy) - 0.33),
                0.1
              );
              if (ejDist < 0.018 && wFse > 0.2) {
                structAmp += 0.12 * wFse;
              }
            }

            // VRM Wire-Sweep Layer (~30% gate): radial curved bond wires on wired packages
            if ((comm.id === 'qfp_soic' || comm.id === 'qfn_epad' || comm.id === 'pbga_lga' || comm.id === 'hermetic_lid') && (wWires > 0.22 || isTScan)) {
              var wireWeight = isTScan ? 0.28 : wWires;
              var angW = Math.atan2(dy, dx);
              var rWire = Math.hypot(dx, dy);
              var wireSpread = lerp(0.955, 0.895, psfTight);
              var onWireBand = rWire > 0.135 && rWire < 0.325;
              if (onWireBand && Math.abs(Math.sin(angW * 16 + Math.sin(rWire * 24) * 0.18)) > wireSpread) {
                structAmp += 0.44 * wireWeight;
                structTrans -= 0.08 * wireWeight;
              }
            }

            if (comm.id === 'qfp_soic') {
              var inLeadBand = Math.max(Math.abs(dx), Math.abs(dy)) > 0.225;
              var onTieBar = !inLeadBand && Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.015 && rDist > 0.22;
              if (onTieBar) {
                structAmp += 0.42 * (0.35 + 0.65 * (wDie + wAttach));
                structTrans = 0.72;
              } else if (inLeadBand) {
                // Tapering radial Cu leadframe fingers around all 4 sides
                var leadFreqX = 96;
                var leadFreqY = 76;
                var leadWaveX = Math.sin((u - 0.5) * leadFreqX * (1 - Math.abs(dy) * 0.22));
                var leadWaveY = Math.sin((v - 0.5) * leadFreqY * (1 - Math.abs(dx) * 0.22));
                var leadCut = lerp(0.55, 0.22, psfTight);
                var fingerPhaseX = leadWaveX > leadCut && Math.abs(dy) > 0.235;
                var fingerPhaseY = leadWaveY > leadCut && Math.abs(dx) > 0.235;
                if (fingerPhaseX || fingerPhaseY) {
                  structAmp += (0.42 + (psfTight > 0.4 ? 0.08 : 0)) * (0.35 + 0.65 * (wDie + wAttach));
                  structTrans = 0.72;
                }
              } else if (df.inDie) {
                // Silicon die with active IC bond-pad perimeter & fine macro-cell grid at high MHz
                var padEdgeDist = Math.min(Math.abs(Math.abs(dx) - 0.115), Math.abs(Math.abs(dy) - 0.135));
                var padRing = padEdgeDist < 0.011 && Math.sin(u * 210 + v * 190) > 0.1;
                var cellGrid = psfTight > 0.25 && (Math.abs(Math.sin(u * 165)) > 0.94 || Math.abs(Math.sin(v * 145)) > 0.94) ? 0.07 * psfTight : 0;
                structAmp += (0.36 + (padRing ? 0.16 * psfTight : 0) + cellGrid) * (0.32 + 0.68 * wDie);
                structTrans = 0.84;
              } else if (df.inPaddle) {
                // Cu die paddle + Ag-epoxy fillet rim
                var paddleStep = Math.max(Math.abs(dx) / 0.19, Math.abs(dy) / 0.22) > 0.91 ? -0.10 : 0.05;
                structAmp += (0.34 + paddleStep) * (0.32 + 0.68 * (wAttach + wBack * 0.5));
                structTrans = 0.75;
              }
            } else if (comm.id === 'qfn_epad') {
              var onQfnEdge = Math.max(Math.abs(dx), Math.abs(dy)) > 0.345;
              var qfnPads = onQfnEdge && ((Math.abs(dy) > 0.345 && Math.sin(u * 86) > 0.22) || (Math.abs(dx) > 0.345 && Math.sin(v * 70) > 0.22));
              var qfnTie = !df.inPaddle && Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.016 && rDist > 0.26;
              if (qfnPads || qfnTie) {
                structAmp += 0.44 * (0.35 + 0.65 * (wDie + wAttach));
                structTrans = 0.73;
              } else if (df.inDie) {
                var qPad = Math.min(Math.abs(Math.abs(dx) - 0.14), Math.abs(Math.abs(dy) - 0.16)) < 0.01;
                structAmp += (0.38 + (qPad ? 0.12 * psfTight : 0)) * (0.3 + 0.7 * wDie);
                structTrans = 0.84;
              } else if (df.inPaddle) {
                structAmp += 0.32 * (0.3 + 0.7 * wAttach);
                structTrans = 0.76;
              }
            } else if (comm.id === 'pbga_lga') {
              var bx = Math.sin((u - 0.14) * Math.PI * 18);
              var by = Math.sin((v - 0.14) * Math.PI * 18);
              var bMag = bx * bx + by * by;
              var onBgaBall = bMag > 1.38 && Math.max(Math.abs(dx), Math.abs(dy)) < 0.38;
              var bgaHalo = bMag > 1.15 && bMag <= 1.38 && Math.max(Math.abs(dx), Math.abs(dy)) < 0.38;
              var btWeave = (Math.sin(u * 135) * Math.sin(v * 105)) * 0.042;
              if (df.inDie && wBack < 0.65) {
                structAmp += (0.38 + (Math.sin(u * 160) > 0.9 ? 0.06 * psfTight : 0)) * (0.3 + 0.7 * wDie);
                structTrans = 0.84;
              } else if (onBgaBall) {
                structAmp += 0.46 * (0.28 + 0.72 * wBack);
                structTrans = 0.66;
              } else if (bgaHalo && wBack > 0.35) {
                structAmp -= 0.10 * wBack;
              } else if (df.inPaddle) {
                structAmp += (0.28 + btWeave) * (0.3 + 0.7 * wAttach);
                structTrans = 0.78;
              } else {
                structAmp += btWeave;
              }
            } else if (comm.id === 'flipchip') {
              if (df.inDie) {
                // Crisp C4 micro-bump array (12x10) modulated by frequency PSF & Snell focus
                var gxB = ((u - 0.26) / 0.48) * 11;
                var gyB = ((v - 0.24) / 0.52) * 9;
                var bdx = gxB - Math.round(gxB);
                var bdy = gyB - Math.round(gyB);
                var bR2 = bdx * bdx + bdy * bdy;
                var psfSigma2 = lerp(0.28, 0.065, psfTight) * Math.max(1, fm.psfBlurScale);
                var bumpVal = Math.exp(-bR2 / psfSigma2);
                var bumpRim = Math.exp(-Math.pow((Math.sqrt(bR2) - 0.28) / 0.08, 2)) * psfTight;
                structAmp += (0.14 + bumpVal * 0.62 - bumpRim * 0.14) * (0.32 + 0.68 * (wDie + wAttach * 0.5));
                structTrans = 0.86 - bumpVal * 0.22;
              } else {
                // Mold/underfill meniscus fillet collar around Si die perimeter
                var edgeCollar = Math.max(Math.abs(dx) / 0.24, Math.abs(dy) / 0.26);
                structAmp = edgeCollar < 1.18 ? 0.22 : 0.13;
                structTrans = 0.90;
              }
            } else if (comm.id === 'power_die') {
              // DBC Copper isolated drain/gate/source islands separated by dark ceramic kerf trenches
              var inCeramicTrench = (Math.abs(dx + 0.16) < 0.016 && Math.abs(dy) < 0.35) || (Math.abs(dy - 0.29) < 0.015 && Math.abs(dx) < 0.34);
              if (inCeramicTrench) {
                structAmp = 0.06;
                structTrans = 0.65;
              } else if (df.inDie) {
                var cellPwr = psfTight > 0.2 ? (Math.sin(u * 140) * Math.sin(v * 140) * 0.05 * psfTight) : 0;
                structAmp += (0.36 + speckFine * 0.06 + cellPwr) * (0.3 + 0.7 * (wDie + wAttach));
                structTrans = 0.80;
              } else if (df.inPaddle) {
                structAmp += 0.32 * (0.3 + 0.7 * wAttach);
                structTrans = 0.74;
              }
            } else if (comm.id === 'mlcc_cer') {
              if (Math.abs(dx) > 0.265) {
                // Ni/Sn wrap-around end termination metallization caps
                structAmp += 0.46;
                structTrans = 0.68;
              } else {
                var plateWave = Math.sin(v * 155) * 0.075 * (0.4 + 0.6 * psfTight);
                var activeOverlap = Math.abs(dx) < 0.19 && Math.abs(dy) < 0.22 ? 0.08 : 0;
                structAmp += 0.20 + activeOverlap + plateWave;
                structTrans = 0.82;
              }
            } else if (comm.id === 'hermetic_lid') {
              var inRing = (Math.abs(dx) > 0.275 && Math.abs(dx) < 0.39) || (Math.abs(dy) > 0.275 && Math.abs(dy) < 0.39);
              if (inRing) {
                structAmp += 0.48;
                structTrans = 0.78;
              } else if (df.inDie) {
                structAmp += 0.38;
                structTrans = 0.82;
              } else {
                structAmp = 0.16;
                structTrans = 0.15;
              }
            }

            // Die-edge diffraction halo + Leaky Rayleigh SAW Interference Fringes during positive defocus
            if (df.inDie) {
              var dEdge = Math.min(Math.abs(Math.abs(dx) - (comm.id === 'qfp_soic' ? 0.13 : 0.18)), Math.abs(Math.abs(dy) - (comm.id === 'qfp_soic' ? 0.15 : 0.20)));
              if (dEdge < 0.015) {
                structAmp *= 0.44;
                structTrans *= 0.68;
              }
              if (fm.sawFringeStrength > 0.04 && dEdge < 0.085) {
                structAmp += Math.sin(dEdge * 240) * fm.sawFringeStrength;
              }
            }

            // Apply focus amplitude factor, f^2 attenuation penalty & warpage gate-clipping artifact
            structAmp = structAmp * fm.ampFactor * attenAmpMult + warpEdgeArtifact * 0.38;

            var rawDef = Math.max(df.delam, df.popcornWing, df.cornerVoid);
            var signedVal = structAmp + speck * noiseAmt;
            var transVal = structTrans + speck * 0.032;
            var reflowRim = false;
            var reflowCore = false;

            if (rawDef > 0.01) {
              if (mode.artifactType === 'polyimide') {
                signedVal = lerp(signedVal, -0.36 * gateMatch * attenAmpMult, rawDef * 0.9);
                transVal = lerp(transVal, 0.78, rawDef * 0.4);
              } else {
                var waterW = computeLocalWaterFactor(u, v, mode, rState.soakMinutes, evalData);
                var effStrength = rawDef * realism.defectIntensity * gateMatch * fm.ampFactor * attenAmpMult * (1 - waterW * 0.88);
                var defSign = lerp(-0.99, 0.42, waterW);
                signedVal = lerp(signedVal, defSign, clamp(effStrength * 1.15, 0, 1));
                // Dark Fresnel destructive-interference perimeter rim around genuine air gaps
                if (!isTScan && df.rimFactor > 0.04 && waterW < 0.55) {
                  signedVal *= (1 - df.rimFactor * 0.68);
                }
                transVal = lerp(transVal, lerp(0.02, 0.56, waterW), rawDef * clamp(realism.defectIntensity * 1.15, 0, 1));
                if (rState.reflowDeltaActive && !isTScan && !mode.isHealthy && effStrength > 0.14) {
                  if (rawDef >= 0.70) reflowCore = true;
                  else reflowRim = true;
                }
              }
            }

            if (rState.surfaceBubbles) {
              for (var bi = 0; bi < BUBBLE_CENTERS.length; bi += 1) {
                var bb = BUBBLE_CENTERS[bi];
                var bd = Math.hypot(u - bb.x, v - bb.y);
                if (bd < bb.r) {
                  var rim = Math.exp(-Math.pow((bd - bb.r * 0.85) / (bb.r * 0.16), 2));
                  signedVal = rim > 0.45 ? 0.92 : -0.74 * (1 - bd / bb.r);
                  transVal = 0.03;
                }
              }
            }

            var trueVoidScore = isTScan
              ? clamp((1 - transVal) * 1.12, 0, 1)
              : clamp((-signedVal - 0.10) / 0.85, 0, 1);
            if (mode.artifactType === 'polyimide' && !isTScan) {
              trueVoidScore = 0;
            }
            acVoidScoreBuf[py * AC_W + px] = trueVoidScore;

            // Soft receiver saturation curve at high gain (+28..+42 dB)
            var ampScaled = signedVal * gainScale;
            var clippedSigned = ampScaled > 0.92
              ? clamp(0.92 + (ampScaled - 0.92) * 0.25, -1, 1)
              : (ampScaled < -0.92 ? clamp(-0.92 + (ampScaled + 0.92) * 0.25, -1, 1) : ampScaled);
            acSignedBuf[py * AC_W + px] = isTScan ? clamp(transVal * gainScale, 0, 1) : clippedSigned;

            var rgb;
            if (isTScan) {
              var tv = clamp(transVal * (0.85 + rState.gainDb / 60), 0.01, 1.0);
              rgb = [
                lerp(2, 175, Math.pow(tv, 1.15)),
                lerp(5, 245, Math.pow(tv, 0.92)),
                lerp(12, 255, Math.pow(tv, 0.85))
              ];
            } else if (reflowCore) {
              rgb = [56, 189, 248]; // T0 baseline core void
            } else if (reflowRim) {
              rgb = [255, 59, 107]; // New post-reflow T1 growth halo
            } else if (detMode === 'amp') {
              var aMag = clamp(Math.abs(clippedSigned), 0, 1);
              rgb = [lerp(10, 250, aMag), lerp(16, 232, Math.pow(aMag, 1.08)), lerp(30, 188, Math.pow(aMag, 1.2))];
            } else if (detMode === 'peak_pos') {
              var posVal = clamp(Math.max(0, clippedSigned), 0, 1);
              rgb = lookupRgb(rState.palette, posVal);
            } else if (detMode === 'peak_neg') {
              var negVal = -clamp(Math.max(0, -clippedSigned), 0, 1);
              rgb = lookupRgb(rState.palette, negVal);
            } else {
              rgb = lookupRgb(rState.palette, clippedSigned);
            }

            data[pIdx++] = rgb[0];
            data[pIdx++] = rgb[1];
            data[pIdx++] = rgb[2];
            data[pIdx++] = 255;
          }
        }

        acCtx.putImageData(acImg, 0, 0);
        tCtx.save();
        tCtx.imageSmoothingEnabled = true;
        tCtx.drawImage(acCanvas, gx, gy, gw, gh);
        tCtx.restore();

        // Corner Fiducial Reticles inside scan frame
        tCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        tCtx.lineWidth = 1;
        [
          [gx + 14, gy + 14], [gx + gw - 14, gy + 14],
          [gx + 14, gy + gh - 14], [gx + gw - 14, gy + gh - 14]
        ].forEach(function (fid) {
          tCtx.beginPath();
          tCtx.moveTo(fid[0] - 6, fid[1]); tCtx.lineTo(fid[0] + 6, fid[1]);
          tCtx.moveTo(fid[0], fid[1] - 6); tCtx.lineTo(fid[0], fid[1] + 6);
          tCtx.stroke();
        });

        tCtx.strokeStyle = '#334155';
        tCtx.lineWidth = 1.5;
        tCtx.strokeRect(gx, gy, gw, gh);

        tCtx.fillStyle = '#22d3ee';
        tCtx.font = 'bold 12px system-ui, sans-serif';
        var titlePrefix = isTScan ? 'THRU-SCAN (T-SCAN) SHADOWGRAM' : 'PLANAR GATED C-SCAN [' + detMode.toUpperCase() + ']';
        tCtx.fillText(titlePrefix + ' — ' + comm.name + ' @ ' + rState.freqMhz + ' MHz (' + realism.label.toUpperCase() + ')', gx, 28);

        tCtx.fillStyle = '#94a3b8';
        tCtx.font = '11px ui-monospace, monospace';
        var soakTag = rState.soakMinutes > 0 ? (' | Soak: ' + rState.soakMinutes + 'm') : '';
        var bubTag = rState.surfaceBubbles ? ' | +BUBBLES' : '';
        var warpTag = rState.packageWarpage ? (rState.surfaceFollower ? ' | SURF-FOLLOWER' : ' | WARP-CLIP') : '';
        var focTag = rState.focusOffsetMm ? (' | Z ' + (rState.focusOffsetMm >= 0 ? '+' : '') + Number(rState.focusOffsetMm).toFixed(1) + 'mm') : '';
        tCtx.fillText('VRM: ' + vrmPlane.label + ' | Gate: ' + rState.gateStartPct + '%–' + (rState.gateStartPct + rState.gateWidthPct) + '% | +' + rState.gainDb + ' dB' + soakTag + bubTag + warpTag + focTag, gx, 45);
      }

      // Live Hover Cursor Echo Readout HUD inside top-right corner of scan
      if (rState.pointerInsideScan && rState.pointerNorm) {
        var hx = clamp((rState.pointerNorm.x * LOGICAL_W - gx) / gw, 0, 1);
        var hy = clamp((rState.pointerNorm.y * LOGICAL_H - gy) / gh, 0, 1);
        var sampleX = clamp(Math.round(hx * (AC_W - 1)), 0, AC_W - 1);
        var sampleY = clamp(Math.round(hy * (AC_H - 1)), 0, AC_H - 1);
        var locVal = acSignedBuf[sampleY * AC_W + sampleX] || 0;
        var fovH = clamp(Number(rState.customFovUm || 4000), 200, 25000);
        var umX = Math.round(hx * fovH);
        var umY = Math.round(hy * fovH * (gh / gw));
        var echoTag = isTScan
          ? ('T=' + Math.round(locVal * 100) + '%')
          : (locVal < -0.18 ? ('-R ' + Math.round(locVal * 100) + '% AIR INV') : ('+R +' + Math.round(Math.max(0, locVal) * 100) + '% BONDED'));
        tCtx.fillStyle = 'rgba(2, 6, 23, 0.88)';
        tCtx.fillRect(gx + gw - 252, gy + 8, 244, 20);
        tCtx.strokeStyle = locVal < -0.18 && !isTScan ? '#fb7185' : '#22d3ee';
        tCtx.lineWidth = 1;
        tCtx.strokeRect(gx + gw - 252, gy + 8, 244, 20);
        tCtx.fillStyle = locVal < -0.18 && !isTScan ? '#fda4af' : '#e2e8f0';
        tCtx.font = 'bold 10px ui-monospace, monospace';
        tCtx.fillText('(' + umX + ',' + umY + 'µm) ' + echoTag, gx + gw - 244, gy + 21);
      }

      // Interactive ROI Box & Pixel-Threshold MIL-STD-883 TM 2030 Void Quantifier
      if (rState.roiActive && rState.roiBox) {
        var rb = rState.roiBox;
        var x0P = clamp(Math.floor(rb.x0 * AC_W), 0, AC_W - 4);
        var x1P = clamp(Math.ceil(rb.x1 * AC_W), x0P + 4, AC_W);
        var y0P = clamp(Math.floor(rb.y0 * AC_H), 0, AC_H - 4);
        var y1P = clamp(Math.ceil(rb.y1 * AC_H), y0P + 4, AC_H);
        var thresh = clamp((rState.roiThreshPct || 35) / 100, 0.05, 0.95);
        var rawW = x1P - x0P;
        var rawH = y1P - y0P;
        var stepX = Math.max(1, Math.ceil(rawW / 90));
        var stepY = Math.max(1, Math.ceil(rawH / 70));
        var mCols = Math.max(2, Math.floor(rawW / stepX));
        var mRows = Math.max(2, Math.floor(rawH / stepY));
        var maskGrid = new Uint8Array(mCols * mRows);

        var rx = gx + rb.x0 * gw;
        var ry = gy + rb.y0 * gh;
        var rw = (rb.x1 - rb.x0) * gw;
        var rh = (rb.y1 - rb.y0) * gh;
        var cellW = rw / mCols;
        var cellH = rh / mRows;

        tCtx.save();
        tCtx.fillStyle = 'rgba(244, 63, 94, 0.36)';
        for (var mr = 0; mr < mRows; mr += 1) {
          var sy = Math.min(AC_H - 1, y0P + mr * stepY);
          for (var mc = 0; mc < mCols; mc += 1) {
            var sx = Math.min(AC_W - 1, x0P + mc * stepX);
            if (acVoidScoreBuf[sy * AC_W + sx] >= thresh) {
              maskGrid[mr * mCols + mc] = 1;
              tCtx.fillRect(rx + mc * cellW, ry + mr * cellH, Math.max(1, cellW), Math.max(1, cellH));
            }
          }
        }
        var roiRes = Data.quantifyRoiVoidMetrics(maskGrid, mCols, mRows, rState.specTier === 'nasa_pem_space');
        tCtx.strokeStyle = roiRes.tm2030.pass ? '#34d399' : '#f43f5e';
        tCtx.lineWidth = 2;
        tCtx.setLineDash([6, 3]);
        tCtx.strokeRect(rx, ry, rw, rh);
        tCtx.beginPath();
        tCtx.moveTo(rx + rw * 0.5, ry); tCtx.lineTo(rx + rw * 0.5, ry + rh);
        tCtx.moveTo(rx, ry + rh * 0.5); tCtx.lineTo(rx + rw, ry + rh * 0.5);
        tCtx.stroke();
        tCtx.restore();

        var roiBadgeTxt = 'ROI: Tot ' + roiRes.totalVoidPct + '% · MaxSingle ' + roiRes.singleVoidPct + '% · MaxQuad ' + roiRes.maxQuadrantVoidPct + '% (' + (roiRes.tm2030.pass ? 'TM2030 PASS' : 'TM2030 REJECT') + ')';
        tCtx.fillStyle = 'rgba(2, 6, 23, 0.88)';
        tCtx.fillRect(rx, Math.max(gy + 4, ry - 20), Math.min(gw - 16, 420), 18);
        tCtx.fillStyle = roiRes.tm2030.pass ? '#34d399' : '#fda4af';
        tCtx.font = 'bold 10px ui-monospace, monospace';
        tCtx.fillText(roiBadgeTxt, rx + 6, Math.max(gy + 16, ry - 7));

        if (roiReadoutRef) {
          roiReadoutRef.textContent = 'Total ' + roiRes.totalVoidPct + '% | Single ' + roiRes.singleVoidPct + '% | Corner ' + roiRes.cornerVoidPct + '% | Q1–Q4 [' + roiRes.quadrants.join('/') + ']% | ' + roiRes.clusterCount + ' clusters -> ' + (roiRes.tm2030.pass ? 'PASS' : 'REJECT');
        }
      } else if (roiReadoutRef) {
        roiReadoutRef.textContent = 'Enable ROI Void % and drag a box to quantify pixel voids.';
      }

      // Reflow Delta Legend Banner
      if (!rState.customScanImg && rState.reflowDeltaActive && !isTScan && evalData.reflowDelta) {
        tCtx.fillStyle = 'rgba(2, 6, 23, 0.90)';
        tCtx.fillRect(gx + 10, gy + 10, 390, 22);
        tCtx.strokeStyle = evalData.reflowDelta.pass ? '#34d399' : '#fb7185';
        tCtx.strokeRect(gx + 10, gy + 10, 390, 22);
        tCtx.fillStyle = '#38bdf8';
        tCtx.fillRect(gx + 18, gy + 17, 10, 8);
        tCtx.fillStyle = '#ff3b6b';
        tCtx.fillRect(gx + 118, gy + 17, 10, 8);
        tCtx.fillStyle = '#e2e8f0';
        tCtx.font = 'bold 10px ui-monospace, monospace';
        tCtx.fillText('T0 Baseline    T1 Growth: ' + evalData.reflowDelta.summary.slice(0, 40), gx + 32, gy + 24);
      }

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

      // Calibrated Scale Bar (dynamically scaled by rState.customFovUm)
      var fovUm = clamp(Number(rState.customFovUm || 4000), 200, 25000);
      var barUm = fovUm >= 3000 ? 500 : (fovUm >= 1000 ? 200 : 100);
      var barPx = Math.round(gw * (barUm / fovUm));
      tCtx.fillStyle = 'rgba(2, 6, 23, 0.78)';
      tCtx.fillRect(gx + 12, gy + gh - 30, Math.max(barPx + 24, 72), 22);
      tCtx.fillStyle = '#f8fafc';
      tCtx.fillRect(gx + 20, gy + gh - 15, barPx, 3);
      tCtx.font = 'bold 10px ui-monospace, monospace';
      tCtx.fillText(barUm + ' µm', gx + 20, gy + gh - 19);

      // Right-hand Color Polarity Calibration Bar
      var cbX = gx + gw + 14;
      var cbW = 16;
      for (var cby = 0; cby < 220; cby += 2) {
        var cs = 1 - (cby / 220) * 2;
        var col = isTScan
          ? [lerp(2, 175, Math.max(0, 1 - cby / 220)), lerp(5, 245, 1 - cby / 220), lerp(12, 255, 1 - cby / 220)]
          : (detMode === 'amp'
              ? [lerp(10, 250, Math.abs(cs)), lerp(16, 232, Math.abs(cs)), lerp(30, 188, Math.abs(cs))]
              : lookupRgb(rState.palette, detMode === 'peak_pos' ? Math.max(0, cs) : (detMode === 'peak_neg' ? -Math.max(0, -cs) : cs)));
        tCtx.fillStyle = 'rgb(' + Math.round(col[0]) + ',' + Math.round(col[1]) + ',' + Math.round(col[2]) + ')';
        tCtx.fillRect(cbX, gy + 45 + cby, cbW, 2);
      }
      tCtx.strokeStyle = '#475569';
      tCtx.strokeRect(cbX, gy + 45, cbW, 220);
      tCtx.fillStyle = '#e2e8f0';
      tCtx.font = 'bold 9px ui-monospace, monospace';
      tCtx.fillText(isTScan ? '100%' : (detMode === 'amp' ? '|RF|MAX' : '+R 0°'), cbX - 6, gy + 38);
      tCtx.fillStyle = '#fb7185';
      tCtx.fillText(isTScan ? '0%BLK' : (detMode === 'amp' ? '|RF|0' : '-R 180°'), cbX - 6, gy + 278);

      // Bottom Status Legend
      var totDelam = mode.activeDieDelamPct || mode.dieAttachTotalPct || mode.leadframeDelamPct || 0;
      var maxSingle = mode.dieAttachSinglePct || 0;
      tCtx.fillStyle = '#94a3b8';
      tCtx.font = '11px ui-monospace, monospace';
      tCtx.fillText('Spec: ' + comm.governingSpec + '  |  Detected Void: ' + totDelam + '%  |  Max Single: ' + maxSingle + '%  |  Pixel Spot: ' + (evalData.txMetrics ? evalData.txMetrics.spotSizeUm : 45) + ' µm', gx, LOGICAL_H - 18);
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
      var sigmaZ = lerp(0.028, 0.010, clamp((rState.freqMhz - 15) / 145, 0, 1));
      var rfCarrierK = (2 * Math.PI) / (sigmaZ * 1.45);
      var waterFill = computeLocalWaterFactor(0.5, scanYNorm, mode, rState.soakMinutes, evalData);
      var attenDbB = evalData.txMetrics ? evalData.txMetrics.attenDb : 10;
      var deepRollOff = clamp(1 - Math.max(0, attenDbB - 15) / 36, 0.35, 1.0);

      var bData = bsImg.data;
      var pIdx = 0;

      for (var py = 0; py < BS_H; py += 1) {
        var z = py / (BS_H - 1);
        for (var px = 0; px < BS_W; px += 1) {
          var u = px / (BS_W - 1);
          var dx = u - 0.5;
          var df = evaluateDefectFieldAt(u, scanYNorm, comm, mode, rState.freqMhz);
          var speck = sampleSpeckle(u * 18, z * 22) * 0.042 * realism.noiseScale;

          // Package thermal warpage parabola across edges if enabled
          var warpShift = rState.packageWarpage ? -0.055 * (1 - Math.pow(2 * u - 1, 2)) + 0.032 : 0;

          var zFse = fseBase + warpShift * 0.6;
          var zInt1 = int1Base + warpShift * 0.9;
          var zLead = (int1Base + 0.03) + warpShift * 0.9;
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
          var shadowMask = hasBubbleHere ? 0.05 : (isTrueAir ? lerp(0.05, 0.62, waterFill) : 1.0);

          // Multi-lobe damped Gabor RF wavelet generator
          function gaborBand(zCenter, amp, polarity) {
            var dz = z - zCenter;
            if (Math.abs(dz) > sigmaZ * 3.8) return 0;
            return amp * polarity * Math.cos(rfCarrierK * dz) * Math.exp(-(dz * dz) / (sigmaZ * sigmaZ));
          }

          var rfVal = speck * 0.55;
          var inPkgHoriz = Math.abs(dx) < 0.44;
          var onSideWall = Math.abs(Math.abs(dx) - 0.438) < 0.008 && z > zFse && z < zBwe;
          if (onSideWall) {
            rfVal += 0.28;
          } else if (inPkgHoriz) {
            rfVal += gaborBand(zFse, hasBubbleHere ? 1.05 : 0.88, hasBubbleHere ? -1 : 1);
            // Flanking Cu leadframe shelves vs central die/paddle
            var inLeadZone = Math.abs(dx) > 0.24 && Math.abs(dx) < 0.42;
            if (inLeadZone) {
              rfVal += gaborBand(zLead, 0.54 * shadowMask * deepRollOff, 1);
            }
            if (df.inDie || df.inPaddle) {
              rfVal += gaborBand(zInt1, 0.52 * shadowMask * deepRollOff, 1);
            }
            // Genuine Delam or Polyimide at defectDepth
            if (rawDef > 0.08) {
              if (mode.artifactType === 'polyimide') {
                rfVal += gaborBand(zDef, 0.68, 1); // Positive reflection, zero shadow!
              } else {
                var effDefAmp = 0.96 * realism.defectIntensity * deepRollOff * (1 - waterFill * 0.45);
                var defPol = lerp(-1, 0.35, waterFill);
                rfVal += gaborBand(zDef, effDefAmp, defPol);
                // 2x & 3x reverberation multiples below dry air gap
                if (waterFill < 0.5 && realism.defectIntensity > 0.4) {
                  var revStep = zDef - zFse;
                  if (zDef + revStep * 0.45 < 0.96) {
                    rfVal += gaborBand(zDef + revStep * 0.45, 0.32 * effDefAmp, -defPol);
                  }
                  if (zDef + revStep * 0.88 < 0.97) {
                    rfVal += gaborBand(zDef + revStep * 0.88, 0.16 * effDefAmp, defPol);
                  }
                }
              }
            }
            // Popcorn oblique 45-degree wing trace
            if (mode.hasPopcornWingCrack && u > 0.58 && u < 0.82) {
              var diagZ = zDef + (u - 0.58) * 0.82;
              rfVal += gaborBand(diagZ, 0.72 * realism.defectIntensity, -1);
            }
            // Int2 & Backwall Echo (blacked out inside vertical acoustic shadow)
            if (df.inPaddle || df.inDie) {
              rfVal += gaborBand(zInt2, 0.46 * shadowMask * deepRollOff, 1);
            }
            rfVal += gaborBand(zBwe, 0.66 * shadowMask * deepRollOff, 1);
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

      // Synced vertical A-Scan probe X-cursor line across B-Scan slice
      var bsPrX = gx + gw * rState.probeNorm.x;
      tCtx.save();
      tCtx.strokeStyle = 'rgba(250, 204, 21, 0.68)';
      tCtx.lineWidth = 1.2;
      tCtx.setLineDash([4, 4]);
      tCtx.beginPath(); tCtx.moveTo(bsPrX, gy); tCtx.lineTo(bsPrX, gy + gh); tCtx.stroke();
      tCtx.restore();

      // Live Electronic Gate Band (curved FSE-Locked Surface Follower vs Fixed Gate)
      var gStartF = rState.gateStartPct / 100;
      var gEndF = (rState.gateStartPct + rState.gateWidthPct) / 100;
      if (rState.packageWarpage && rState.surfaceFollower) {
        tCtx.save();
        tCtx.beginPath();
        for (var si = 0; si <= 24; si += 1) {
          var uu = si / 24;
          var ws = -0.055 * (1 - Math.pow(2 * uu - 1, 2)) + 0.032;
          var xPt = gx + gw * uu;
          var yPt = gy + gh * clamp(gStartF + ws * 0.92, 0.02, 0.96);
          if (si === 0) tCtx.moveTo(xPt, yPt);
          else tCtx.lineTo(xPt, yPt);
        }
        for (var si2 = 24; si2 >= 0; si2 -= 1) {
          var uu2 = si2 / 24;
          var ws2 = -0.055 * (1 - Math.pow(2 * uu2 - 1, 2)) + 0.032;
          var xPt2 = gx + gw * uu2;
          var yPt2 = gy + gh * clamp(gEndF + ws2 * 0.92, 0.04, 0.98);
          tCtx.lineTo(xPt2, yPt2);
        }
        tCtx.closePath();
        tCtx.fillStyle = 'rgba(52, 211, 153, 0.16)';
        tCtx.fill();
        tCtx.strokeStyle = '#34d399';
        tCtx.lineWidth = 1.8;
        tCtx.stroke();
        tCtx.restore();
        tCtx.fillStyle = '#34d399';
        tCtx.font = 'bold 10px ui-monospace, monospace';
        tCtx.fillText('FSE-LOCKED SURFACE FOLLOWER GATE (' + rState.gateStartPct + '%–' + (rState.gateStartPct + rState.gateWidthPct) + '%)', gx + gw - 308, gy + gh * gStartF - 6);
      } else {
        var gTop = gy + gh * gStartF;
        var gH = gh * (rState.gateWidthPct / 100);
        tCtx.fillStyle = 'rgba(34, 211, 238, 0.13)';
        tCtx.fillRect(gx, gTop, gw, gH);
        tCtx.strokeStyle = '#22d3ee';
        tCtx.lineWidth = 1.6;
        tCtx.strokeRect(gx, gTop, gw, gH);
        tCtx.fillStyle = '#22d3ee';
        tCtx.font = 'bold 11px ui-monospace, monospace';
        tCtx.fillText('FIXED ELECTRONIC GATE (' + rState.gateStartPct + '%–' + (rState.gateStartPct + rState.gateWidthPct) + '%)', gx + gw - 245, gTop - 5);
      }

      tCtx.fillStyle = '#22d3ee';
      tCtx.font = 'bold 12px system-ui, sans-serif';
      var warpNote = rState.packageWarpage ? (rState.surfaceFollower ? ' [WARPED BOW · SURFACE FOLLOWER LOCKED]' : ' [WARPED BOW · GATE CLIPPING!]') : '';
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

      // 1. DI Water Tank Glass Walls & Meniscus Water Fill
      drawPrism(380, 270, -145, 78, 'rgba(56, 189, 248, 0.05)', 'rgba(14, 116, 144, 0.14)', 'rgba(8, 145, 178, 0.11)', 'rgba(56, 189, 248, 0.35)');
      // Specular DI water meniscus sheen line along top tank perimeter
      var mw0 = project(-188, 76, 134);
      var mw1 = project(188, 76, 134);
      tCtx.save();
      tCtx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
      tCtx.lineWidth = 1.6;
      tCtx.beginPath(); tCtx.moveTo(mw0.x, mw0.y); tCtx.lineTo(mw1.x, mw1.y); tCtx.stroke();
      tCtx.restore();

      // 2. Bottom THRU-Scan Receiver Transducer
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

      // 3. IC Package Multi-Layer Stack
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

      // External Gull-Wing Leads on QFP/SOIC or BGA Balls on PBGA
      if (comm.id === 'qfp_soic') {
        tCtx.save();
        tCtx.strokeStyle = '#d97706';
        tCtx.lineWidth = 2.4;
        for (var lIdx = -3; lIdx <= 3; lIdx += 1) {
          var zLead = lIdx * 18;
          var sL = project(-112, -68, zLead);
          var mL = project(-126, -74, zLead);
          var fL = project(-134, -95, zLead);
          tCtx.beginPath(); tCtx.moveTo(sL.x, sL.y); tCtx.lineTo(mL.x, mL.y); tCtx.lineTo(fL.x, fL.y); tCtx.stroke();
          var sR = project(112, -68, zLead);
          var mR = project(126, -74, zLead);
          var fR = project(134, -95, zLead);
          tCtx.beginPath(); tCtx.moveTo(sR.x, sR.y); tCtx.lineTo(mR.x, mR.y); tCtx.lineTo(fR.x, fR.y); tCtx.stroke();
        }
        tCtx.restore();
      } else if (comm.id === 'pbga_lga') {
        tCtx.save();
        tCtx.fillStyle = '#cbd5e1';
        for (var bx3 = -3; bx3 <= 3; bx3 += 1) {
          var bPt = project(bx3 * 24, -100, 56);
          tCtx.beginPath(); tCtx.arc(bPt.x, bPt.y, 4.2 * bPt.s, 0, Math.PI * 2); tCtx.fill();
        }
        tCtx.restore();
      }

      // Pin-1 Laser Dimple on Top Package Surface
      var pin1 = project(-82, -31, -48);
      tCtx.save();
      tCtx.beginPath();
      tCtx.ellipse(pin1.x, pin1.y, 6 * pin1.s, 3 * pin1.s, 0, 0, Math.PI * 2);
      tCtx.fillStyle = 'rgba(148, 163, 184, 0.52)';
      tCtx.fill();
      tCtx.restore();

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

      // 6. Machined Top Immersion Transducer + Quartz Acoustic Lens + Z-Axis Focus Sweep + Snell Cone!
      var focusOffset = Number(rState.focusOffsetMm || 0);
      var focusWaterY = focusOffset * 24;
      var solidFocusShiftY = focusOffset * (evalData.snell ? evalData.snell.velocityRatio : 2.2) * 14;
      var txShiftX = Math.sin(rState.scanlineY * 0.1) * 16;
      var lensPt = project(txShiftX, 118 - focusWaterY, 0);
      var barrelTop = project(txShiftX, 168 - focusWaterY, 0);
      var coaxTop = project(txShiftX, 188 - focusWaterY, 0);
      var waterEntry = project(txShiftX, -32, 0);
      var focalPt = project(txShiftX, clamp(-98 + totalH * (1 - clamp(mode.defectDepthPct, 20, 82) / 100) - solidFocusShiftY, -108, -28), 0);

      // Coax + Brushed Stainless Steel Housing + Specular highlight
      tCtx.save();
      tCtx.strokeStyle = '#94a3b8';
      tCtx.lineWidth = 6 * barrelTop.s;
      tCtx.beginPath(); tCtx.moveTo(coaxTop.x, coaxTop.y); tCtx.lineTo(barrelTop.x, barrelTop.y); tCtx.stroke();
      tCtx.strokeStyle = '#64748b';
      tCtx.lineWidth = 28 * barrelTop.s;
      tCtx.beginPath(); tCtx.moveTo(barrelTop.x, barrelTop.y); tCtx.lineTo(lensPt.x, lensPt.y); tCtx.stroke();
      tCtx.strokeStyle = 'rgba(241, 245, 249, 0.35)';
      tCtx.lineWidth = 5 * barrelTop.s;
      tCtx.beginPath(); tCtx.moveTo(barrelTop.x - 7 * barrelTop.s, barrelTop.y); tCtx.lineTo(lensPt.x - 7 * lensPt.s, lensPt.y); tCtx.stroke();
      tCtx.strokeStyle = '#eab308';
      tCtx.lineWidth = 4 * lensPt.s;
      tCtx.beginPath(); tCtx.moveTo(lensPt.x - 14 * lensPt.s, lensPt.y - 4); tCtx.lineTo(lensPt.x + 14 * lensPt.s, lensPt.y - 4); tCtx.stroke();
      tCtx.beginPath();
      tCtx.ellipse(lensPt.x, lensPt.y + 4, 15 * lensPt.s, 6 * lensPt.s, 0, 0, Math.PI * 2);
      tCtx.fillStyle = '#38bdf8';
      tCtx.fill();

      // Water column converging beam + Snell-refracted solid cone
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

      // Focal Waist Caustic Ellipse at focalPt
      tCtx.beginPath();
      tCtx.ellipse(focalPt.x, focalPt.y, solidFlare * 0.58, 3.5 * focalPt.s, 0, 0, Math.PI * 2);
      tCtx.fillStyle = mode.isHealthy ? 'rgba(52, 211, 153, 0.72)' : 'rgba(251, 113, 133, 0.78)';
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

      // Transmitted T-Scan beam down to bottom Rx Transducer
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
      tCtx.fillText('Top Tx Quartz Lens (' + rState.freqMhz + ' MHz, Focus Z ' + (focusOffset >= 0 ? '+' : '') + focusOffset.toFixed(1) + ' mm) -> Bottom THRU-Scan Rx', 24, 46);

      if (evalData.snell) {
        var fm = evalData.focusMetrics;
        tCtx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        tCtx.fillRect(24, LOGICAL_H - 64, 520, 44);
        tCtx.strokeStyle = '#334155';
        tCtx.strokeRect(24, LOGICAL_H - 64, 520, 44);
        tCtx.fillStyle = '#7dd3fc';
        tCtx.font = 'bold 10px ui-monospace, monospace';
        tCtx.fillText('SNELL REFRACTION: v_solid/v_water = ' + evalData.snell.velocityRatio + 'x | θ_c = ' + evalData.snell.criticalAngleDeg + '° | Z Offset: ' + (focusOffset >= 0 ? '+' : '') + focusOffset.toFixed(1) + ' mm', 34, LOGICAL_H - 45);
        tCtx.fillStyle = fm && fm.status !== 'OPTIMAL_WAIST' ? '#fbbf24' : '#34d399';
        tCtx.fillText((fm ? fm.status : 'OPTIMAL_WAIST') + ': ' + (fm ? 'PSF ' + fm.psfBlurScale + 'x, Amp ' + Math.round(fm.ampFactor * 100) + '% (SAW ' + Math.round(fm.sawFringeStrength * 100) + '%)' : 'Waist locked'), 34, LOGICAL_H - 29);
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

      // Interactive IPC-TM-650 2.4.53 Mirror-Pair BGA Dye & Pull Mode
      if (mode.id === 'pbga_dye_and_pull_crater') {
        var grid = rState.bgaGrid || Data.createDefaultBgaDyeGrid();
        var gridEval = Data.evaluateBgaDyePullGrid(grid);
        var selBall = grid.find(function (b) { return b.id === rState.selectedBgaBallId; }) || grid[0];
        var selTypeInfo = Data.BGA_DYE_FRACTURE_TYPES.find(function (ft) { return ft.type === selBall.fractureType; }) || Data.BGA_DYE_FRACTURE_TYPES[2];

        tCtx.fillStyle = '#22d3ee';
        tCtx.font = 'bold 12px system-ui, sans-serif';
        tCtx.fillText('IPC-TM-650 2.4.53 BGA DYE & PULL: CLICK ANY BALL TO GRADE FRACTURE TYPE 1–5 & % STAIN', 26, 28);

        var panels = [
          { label: 'PACKAGE SIDE (Component Underside)', x0: 42, y0: 46, isBoard: false },
          { label: 'PCB BOARD SIDE (Mirror Image)', x0: 432, y0: 46, isBoard: true }
        ];
        panels.forEach(function (pn) {
          tCtx.fillStyle = pn.isBoard ? '#0b2218' : '#0f172a';
          tCtx.fillRect(pn.x0, pn.y0, 346, 378);
          tCtx.strokeStyle = '#475569';
          tCtx.strokeRect(pn.x0, pn.y0, 346, 378);
          tCtx.fillStyle = '#e2e8f0';
          tCtx.font = 'bold 11px system-ui, sans-serif';
          tCtx.fillText(pn.label, pn.x0 + 14, pn.y0 + 20);

          grid.forEach(function (ball) {
            var dispCol = pn.isBoard ? (4 - ball.col) : ball.col;
            var cx = pn.x0 + 56 + dispCol * 58;
            var cy = pn.y0 + 70 + ball.row * 56;
            var ftInfo = Data.BGA_DYE_FRACTURE_TYPES.find(function (ft) { return ft.type === ball.fractureType; }) || Data.BGA_DYE_FRACTURE_TYPES[2];
            var isSel = ball.id === selBall.id;

            tCtx.beginPath();
            tCtx.arc(cx, cy, 20, 0, Math.PI * 2);
            tCtx.fillStyle = ball.dyePct > 0 && ball.fractureType === 1 ? '#be123c' : '#92400e';
            tCtx.fill();

            tCtx.beginPath();
            tCtx.arc(cx, cy, 15, 0, Math.PI * 2);
            tCtx.fillStyle = '#cbd5e1';
            tCtx.fill();

            if (ball.dyePct > 0) {
              var frac = clamp(ball.dyePct / 100, 0, 1);
              tCtx.beginPath();
              tCtx.moveTo(cx, cy);
              tCtx.arc(cx, cy, 15, -Math.PI * 0.5, -Math.PI * 0.5 + frac * Math.PI * 2);
              tCtx.closePath();
              tCtx.fillStyle = ftInfo.color;
              tCtx.fill();
            }

            if (isSel) {
              tCtx.beginPath();
              tCtx.arc(cx, cy, 23, 0, Math.PI * 2);
              tCtx.strokeStyle = '#22d3ee';
              tCtx.lineWidth = 2.6;
              tCtx.stroke();
            } else if (ball.dyePct > 0) {
              tCtx.beginPath();
              tCtx.arc(cx, cy, 21.5, 0, Math.PI * 2);
              tCtx.strokeStyle = ftInfo.color;
              tCtx.lineWidth = 1.6;
              tCtx.stroke();
            }

            tCtx.fillStyle = '#020617';
            tCtx.font = 'bold 9px ui-monospace, monospace';
            tCtx.fillText(ball.id, cx - 7, cy + 3);
          });

          tCtx.fillStyle = '#94a3b8';
          tCtx.font = '10px ui-monospace, monospace';
          tCtx.fillText('LOT SUMMARY: ' + gridEval.dyedBallsCount + '/25 Dyed · ' + gridEval.verdict, pn.x0 + 14, pn.y0 + 366);
        });

        var insX = 42, insY = 432, insW = 736, insH = 58;
        tCtx.fillStyle = '#091122';
        tCtx.fillRect(insX, insY, insW, insH);
        tCtx.strokeStyle = '#334155';
        tCtx.strokeRect(insX, insY, insW, insH);

        var sx = insX + 18, sy = insY + 8;
        tCtx.fillStyle = '#14532d'; tCtx.fillRect(sx, sy + 28, 120, 14);
        tCtx.fillStyle = '#d97706'; tCtx.fillRect(sx + 25, sy + 24, 70, 5);
        tCtx.fillStyle = '#94a3b8'; tCtx.beginPath(); tCtx.ellipse(sx + 60, sy + 14, 24, 11, 0, 0, Math.PI * 2); tCtx.fill();
        tCtx.fillStyle = '#1e293b'; tCtx.fillRect(sx + 10, sy - 2, 100, 7);
        var crackY = selBall.fractureType === 1 ? (sy + 30)
          : (selBall.fractureType === 2 ? (sy + 24)
            : (selBall.fractureType === 4 ? (sy + 5)
              : (selBall.fractureType === 5 ? (sy + 26) : (sy + 14))));
        if (selBall.dyePct > 0 || selBall.fractureType !== 3) {
          tCtx.strokeStyle = selTypeInfo.color;
          tCtx.lineWidth = 3;
          tCtx.beginPath();
          tCtx.moveTo(sx + 20, crackY);
          tCtx.lineTo(sx + 20 + 80 * clamp((selBall.dyePct || 25) / 100, 0.25, 1), crackY + (selBall.fractureType === 1 ? 5 : 0));
          tCtx.stroke();
        }

        tCtx.fillStyle = '#22d3ee';
        tCtx.font = 'bold 11px ui-monospace, monospace';
        tCtx.fillText('SELECTED BALL ' + selBall.id + ': ' + selTypeInfo.label + ' (' + selBall.dyePct + '% Stain)', insX + 156, insY + 23);
        tCtx.fillStyle = '#cbd5e1';
        tCtx.font = '10px ui-monospace, monospace';
        tCtx.fillText(gridEval.summary, insX + 156, insY + 42);
        return;
      }

      // Micro-section panes with Metallographic Polish-Plane Scrubber
      var polish = Data.getPolishPlaneStage(rState.polishPlanePct);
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
      tCtx.fillText('METALLOGRAPHIC SECTION vs. 365 nm UV DYE — ' + comm.name + '  [' + polish.label + ']', 25, 32);

      panes.forEach(function (pn) {
        var y0 = 54;
        var h = 392;
        tCtx.save();
        tCtx.beginPath();
        tCtx.rect(pn.x0, y0, pn.w, h);
        tCtx.clip();

        if (pn.isUv) {
          var uvBg = tCtx.createRadialGradient(pn.x0 + pn.w * 0.5, y0 + h * 0.5, 40, pn.x0 + pn.w * 0.5, y0 + h * 0.5, pn.w * 0.72);
          uvBg.addColorStop(0, '#091026');
          uvBg.addColorStop(1, '#02040a');
          tCtx.fillStyle = uvBg;
        } else {
          tCtx.fillStyle = '#1b2434';
        }
        tCtx.fillRect(pn.x0, y0, pn.w, h);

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
          // Fine parallel diamond-polish micro-scratches across specimen
          tCtx.strokeStyle = 'rgba(226, 232, 240, 0.055)';
          tCtx.lineWidth = 0.8;
          for (var ms = 0; ms < 8; ms += 1) {
            var my = emcY + 24 + ms * 32;
            tCtx.beginPath(); tCtx.moveTo(emcX + 8, my); tCtx.lineTo(emcX + emcW - 8, my - 5); tCtx.stroke();
          }
        }

        var dieW = pn.w * 0.40;
        var dieH = 44;
        var dieX = pn.x0 + (pn.w - dieW) * 0.5;
        var dieY = y0 + 178;
        var leadH = 18;
        var leadY = dieY + dieH + 10;

        if (!polish.overGroundWarning) {
          tCtx.fillStyle = pn.isUv ? 'rgba(180, 83, 9, 0.28)' : '#d97706';
          tCtx.fillRect(pn.x0 + 8, leadY - 12, dieX - pn.x0 - 38, leadH);
          tCtx.fillRect(dieX + dieW + 30, leadY - 12, pn.x0 + pn.w - (dieX + dieW + 38), leadH);
          if (!pn.isUv) {
            tCtx.fillStyle = 'rgba(253, 224, 71, 0.25)';
            tCtx.fillRect(pn.x0 + 8, leadY - 12, dieX - pn.x0 - 38, 3);
            tCtx.fillRect(dieX + dieW + 30, leadY - 12, pn.x0 + pn.w - (dieX + dieW + 38), 3);
          }
          if (polish.dieVisible) {
            tCtx.fillStyle = pn.isUv ? 'rgba(180, 83, 9, 0.28)' : '#d97706';
            tCtx.fillRect(dieX - 20, leadY, dieW + 40, leadH);
          }
        }

        if (polish.dieVisible) {
          tCtx.fillStyle = pn.isUv ? 'rgba(148, 163, 184, 0.25)' : '#94a3b8';
          tCtx.fillRect(dieX - 4, dieY + dieH, dieW + 8, 10);
          tCtx.beginPath();
          tCtx.moveTo(dieX - 10, dieY + dieH + 10); tCtx.lineTo(dieX, dieY + dieH - 2); tCtx.lineTo(dieX, dieY + dieH + 10); tCtx.fill();
          tCtx.beginPath();
          tCtx.moveTo(dieX + dieW + 10, dieY + dieH + 10); tCtx.lineTo(dieX + dieW, dieY + dieH - 2); tCtx.lineTo(dieX + dieW, dieY + dieH + 10); tCtx.fill();

          tCtx.fillStyle = pn.isUv ? 'rgba(14, 165, 233, 0.25)' : '#0369a1';
          tCtx.fillRect(dieX, dieY, dieW, dieH);
          tCtx.fillStyle = pn.isUv ? 'rgba(125, 211, 252, 0.35)' : '#38bdf8';
          tCtx.fillRect(dieX, dieY, dieW, 3);

          if (mode.artifactType === 'polyimide') {
            tCtx.fillStyle = pn.isUv ? 'rgba(251, 191, 36, 0.16)' : '#f59e0b';
            tCtx.fillRect(dieX + 6, dieY - 4, dieW - 12, 4);
          }
        }

        if (polish.wireHeelVisible) {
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
        }

        // Surface Dye Crack + Meniscus Entry Pooling or Buried Internal Void
        if (hasSurfaceDye && polish.surfaceCrackVisible) {
          var pathY = leadY - 13;
          tCtx.save();
          tCtx.strokeStyle = pn.isUv ? dyeBright : dyeBfCol;
          tCtx.lineWidth = pn.isUv ? 4.4 : 2.8;
          if (pn.isUv) {
            tCtx.shadowColor = dyeBright;
            tCtx.shadowBlur = 16;
          }
          // Meniscus droplet pool right at exterior EMC shoulder
          tCtx.fillStyle = pn.isUv ? dyeBright : dyeBfCol;
          tCtx.beginPath();
          tCtx.ellipse(pn.x0 + 18, pathY - 1, 8, 5, 0, 0, Math.PI * 2);
          tCtx.fill();

          tCtx.beginPath();
          tCtx.moveTo(pn.x0 + 10, pathY);
          for (var sx = pn.x0 + 10; sx <= dieX + 26; sx += 11) {
            tCtx.lineTo(sx, pathY + Math.sin(sx * 0.36) * 2.8);
          }
          if (mode.hasPopcornWingCrack && polish.dieVisible) {
            tCtx.lineTo(dieX + dieW + 46, leadY + 34);
          }
          tCtx.stroke();
          tCtx.restore();

          if (pn.isUv) {
            tCtx.fillStyle = dyeGlow;
            tCtx.fillRect(pn.x0 + 10, pathY - 6, dieX + 22 - pn.x0, 14);
          }
        } else if (showInternalBuried && polish.buriedVoidVisible) {
          if (!pn.isUv) {
            tCtx.fillStyle = '#090d16';
            tCtx.fillRect(dieX + dieW * 0.25, dieY + dieH + 1, dieW * 0.45, 7);
            tCtx.strokeStyle = '#94a3b8';
            tCtx.lineWidth = 1;
            tCtx.strokeRect(dieX + dieW * 0.25, dieY + dieH + 1, dieW * 0.45, 7);
          }
        } else if (polish.overGroundWarning) {
          tCtx.fillStyle = 'rgba(244, 63, 94, 0.20)';
          tCtx.fillRect(emcX + 16, y0 + 165, emcW - 32, 46);
          tCtx.strokeStyle = '#fb7185';
          tCtx.strokeRect(emcX + 16, y0 + 165, emcW - 32, 46);
          tCtx.fillStyle = '#fda4af';
          tCtx.font = 'bold 11px ui-monospace, monospace';
          tCtx.fillText('⚠ OVER-GROUND PAST DIE & DEFECT HORIZON!', emcX + 28, y0 + 193);
        }

        // Top-Down Cut-Plane Reference Mini-Map in top-right of pane
        var mmW = 76, mmH = 54;
        var mmX = pn.x0 + pn.w - mmW - 12;
        var mmY = y0 + 34;
        tCtx.fillStyle = 'rgba(2, 6, 23, 0.86)';
        tCtx.fillRect(mmX, mmY, mmW, mmH);
        tCtx.strokeStyle = '#475569';
        tCtx.strokeRect(mmX, mmY, mmW, mmH);
        tCtx.fillStyle = '#0284c7';
        tCtx.fillRect(mmX + 20, mmY + 12, mmW - 40, mmH - 24);
        var planeY = mmY + 4 + (mmH - 8) * (polish.polishPct / 100);
        tCtx.save();
        tCtx.strokeStyle = polish.overGroundWarning ? '#fb7185' : '#22d3ee';
        tCtx.lineWidth = 1.6;
        tCtx.setLineDash([4, 3]);
        tCtx.beginPath(); tCtx.moveTo(mmX + 2, planeY); tCtx.lineTo(mmX + mmW - 2, planeY); tCtx.stroke();
        tCtx.restore();
        tCtx.fillStyle = '#cbd5e1';
        tCtx.font = '8.5px ui-monospace, monospace';
        tCtx.fillText('CUT Y=' + polish.polishPct + '%', mmX + 8, mmY + mmH - 4);

        tCtx.fillStyle = pn.isUv ? dyeBright : '#e2e8f0';
        tCtx.font = 'bold 11px system-ui, sans-serif';
        tCtx.fillText(pn.title, pn.x0 + 12, y0 + 22);

        tCtx.fillStyle = polish.overGroundWarning ? '#fda4af' : (hasSurfaceDye && polish.surfaceCrackVisible ? (pn.isUv ? dyeBright : '#f8fafc') : '#94a3b8');
        tCtx.font = 'bold 10px ui-monospace, monospace';
        var dyeStatus = polish.overGroundWarning
          ? 'OVER-GROUND: Target Plane Destroyed — Stop Grind Early!'
          : (hasSurfaceDye && polish.surfaceCrackVisible
              ? 'TRUE POSITIVE: Dye wicked via external surface breach (CRITICAL REJECT)'
              : (showInternalBuried
                  ? (polish.buriedVoidVisible ? 'ISOLATED INTERNAL VOID: Zero UV dye path (Sealed from Ingress)' : 'BURIED VOID NOT EXPOSED AT THIS POLISH PLANE (Grind to 50%)')
                  : (mode.artifactType === 'polyimide' ? 'POLYIMIDE ARTIFACT: Intact Die Interface — ZERO Fluorescence' : 'HEALTHY BONDED INTERFACE: ZERO Fluorescence')));
        tCtx.fillText(dyeStatus, pn.x0 + 12, y0 + h - 14);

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
        var umPerPx = (state.customFovUm || 4000) / 696;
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
    // LIVE SYNCHRONIZED A-SCAN / ENVELOPE / FFT / LINE PROFILE OSCILLOSCOPE SVG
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

        if (state.ascanHoverPct !== null) {
          var hxF = padX + clamp(state.ascanHoverPct / 100, 0, 1) * pw;
          var fHover = Math.round((state.ascanHoverPct / 100) * 160);
          ascanSvgRef.appendChild(svgEl('line', { x1: hxF, y1: padY, x2: hxF, y2: h - padY, stroke: '#facc15', 'stroke-width': 1.2, 'stroke-dasharray': '3 2' }));
          var fHTxt = svgEl('text', { x: clamp(hxF + 4, padX, w - 95), y: padY + 24, fill: '#fde047', 'font-size': 9.5, 'font-weight': 'bold' });
          fHTxt.textContent = fHover + ' MHz';
          ascanSvgRef.appendChild(fHTxt);
        }

        if (ascanBadgeRef) {
          ascanBadgeRef.textContent = 'FFT DOWNSHIFT: -' + ev.spectrum.downshiftMhz + ' MHz';
          ascanBadgeRef.className = 'cs3d-val-pill is-warn';
        }
        return;
      }

      if (state.oscMode === 'profile') {
        if (state.viewMode !== 'c_scan' && state.viewMode !== 't_scan') {
          drawCScanOrTScanView(cmpCtx, Object.assign({}, state, { viewMode: 'c_scan' }), ev);
        }
        var rowY = clamp(Math.round((state.scanlineY / 100) * (AC_H - 1)), 0, AC_H - 1);
        var midYP = padY + ph * 0.5;
        var ampScaleP = ph * 0.45;
        ascanSvgRef.appendChild(svgEl('line', { x1: padX, y1: midYP, x2: w - padX, y2: midYP, stroke: 'rgba(148,163,184,0.35)', 'stroke-width': 1 }));
        var threshY = midYP + 0.35 * ampScaleP;
        ascanSvgRef.appendChild(svgEl('line', { x1: padX, y1: threshY, x2: w - padX, y2: threshY, stroke: '#f43f5e', 'stroke-width': 1.1, 'stroke-dasharray': '4 3' }));

        var pPts = [];
        var minP = 1;
        var maxP = -1;
        for (var colP = 0; colP < AC_W; colP += 2) {
          var vP = acSignedBuf[rowY * AC_W + colP] || 0;
          if (vP < minP) minP = vP;
          if (vP > maxP) maxP = vP;
          var xP = padX + (colP / (AC_W - 1)) * pw;
          var yP = midYP - clamp(vP, -1.02, 1.02) * ampScaleP;
          pPts.push(xP.toFixed(1) + ',' + yP.toFixed(1));
        }

        var probeXP = padX + clamp(state.probeNorm.x, 0, 1) * pw;
        ascanSvgRef.appendChild(svgEl('line', { x1: probeXP, y1: padY, x2: probeXP, y2: h - padY, stroke: '#facc15', 'stroke-width': 1.2, 'stroke-dasharray': '3 3' }));
        ascanSvgRef.appendChild(svgEl('polyline', {
          points: pPts.join(' '), fill: 'none', stroke: minP < -0.25 ? '#fb7185' : '#22d3ee', 'stroke-width': 2
        }));
        var profLbl = svgEl('text', { x: padX + 4, y: padY + 10, fill: '#94a3b8', 'font-size': 9.5, 'font-weight': 'bold' });
        profLbl.textContent = 'LINE PROFILE @ Y=' + state.scanlineY + '% (Dashed Red = −35% Void Threshold)';
        ascanSvgRef.appendChild(profLbl);

        if (state.ascanHoverPct !== null) {
          var hxP = clamp(state.ascanHoverPct / 100, 0, 1);
          var sxP = padX + hxP * pw;
          var idxP = clamp(Math.round(hxP * (AC_W - 1)), 0, AC_W - 1);
          var valAt = acSignedBuf[rowY * AC_W + idxP] || 0;
          ascanSvgRef.appendChild(svgEl('line', { x1: sxP, y1: padY, x2: sxP, y2: h - padY, stroke: '#facc15', 'stroke-width': 1.1 }));
          var hPTxt = svgEl('text', { x: clamp(sxP + 4, padX, w - 125), y: h - 4, fill: '#fde047', 'font-size': 9.5, 'font-weight': 'bold' });
          hPTxt.textContent = 'X=' + Math.round(hxP * (state.customFovUm || 4000)) + ' µm · Echo ' + Math.round(valAt * 100) + '%';
          ascanSvgRef.appendChild(hPTxt);
        }

        if (ascanBadgeRef) {
          ascanBadgeRef.textContent = 'LINE PROFILE Y=' + state.scanlineY + '% (MIN ' + Math.round(minP * 100) + '% / MAX +' + Math.round(maxP * 100) + '%)';
          ascanBadgeRef.className = 'cs3d-val-pill ' + (minP < -0.25 ? 'is-inv' : 'is-pos');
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

      if (state.ascanHoverPct !== null) {
        var hxT = clamp(state.ascanHoverPct / 100, 0, 1);
        var sxT = padX + hxT * pw;
        var idxT = clamp(Math.round(hxT * (activeSrc.length - 1)), 0, activeSrc.length - 1);
        var sampT = activeSrc[idxT] || { amp: 0 };
        var ampValT = state.oscMode === 'env' ? (sampT.env !== undefined ? sampT.env : Math.abs(sampT.amp || 0)) : (sampT.amp || 0);
        var nsT = Math.round(hxT * (ascan.totalNs || 420));
        ascanSvgRef.appendChild(svgEl('line', { x1: sxT, y1: padY, x2: sxT, y2: h - padY, stroke: '#facc15', 'stroke-width': 1.1, 'stroke-dasharray': '3 2' }));
        var hTTxt = svgEl('text', { x: clamp(sxT + 4, padX, w - 135), y: padY + 20, fill: '#fde047', 'font-size': 9.5, 'font-weight': 'bold' });
        hTTxt.textContent = nsT + ' ns (' + Math.round(hxT * 100) + '%) · ' + Math.round(ampValT * 100) + '%';
        ascanSvgRef.appendChild(hTTxt);
      }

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
      if (preset.focusOffsetMm !== undefined) state.focusOffsetMm = preset.focusOffsetMm;
      if (preset.gateStartPct !== undefined) state.gateStartPct = preset.gateStartPct;
      if (preset.gateWidthPct !== undefined) state.gateWidthPct = preset.gateWidthPct;
      if (preset.gainDb !== undefined) state.gainDb = preset.gainDb;
      if (preset.surfaceBubbles !== undefined) state.surfaceBubbles = !!preset.surfaceBubbles;
      if (preset.packageWarpage !== undefined) state.packageWarpage = !!preset.packageWarpage;
      if (preset.surfaceFollower !== undefined) state.surfaceFollower = !!preset.surfaceFollower;
      if (preset.soakMinutes !== undefined) state.soakMinutes = preset.soakMinutes;
      if (preset.palette) state.palette = preset.palette;
      if (preset.realismTier) {
        state.realismTier = preset.realismTier;
        state.defectIntensity = preset.realismTier;
      }
      if (preset.specTier) state.specTier = preset.specTier;
      if (preset.roiActive !== undefined) state.roiActive = !!preset.roiActive;
      if (preset.reflowDeltaActive !== undefined) state.reflowDeltaActive = !!preset.reflowDeltaActive;
      state.customScanImg = null;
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

    function refreshTooltipLive() {
      if (!tipState.id || !tooltipPopRef || !tooltipPopRef.classList.contains('is-visible')) return;
      showControlTooltip(tipState.id, tipState.anchor, tipState.pinned);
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
      if (freqHintRef && Data.getControlTooltip) {
        var fTip = Data.getControlTooltip('freqMhz', state);
        if (fTip) {
          freqHintRef.textContent = fTip.liveSummary;
          freqHintRef.className = 'cs3d-freq-hint is-' + fTip.liveStatus;
        }
      }
      if (focusZSlRef) focusZSlRef.value = String(state.focusOffsetMm);
      if (focusZValRef) focusZValRef.textContent = (state.focusOffsetMm >= 0 ? '+' : '') + Number(state.focusOffsetMm).toFixed(1) + ' mm';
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

      var curVrm = Data.getVrmDepthPlane(state.gateStartPct + state.gateWidthPct * 0.5);
      Object.keys(vrmBtnRefs).forEach(function (k) {
        vrmBtnRefs[k].classList.toggle('is-active', curVrm && curVrm.id === k);
      });
      Object.keys(detBtnRefs).forEach(function (k) {
        detBtnRefs[k].classList.toggle('is-active', state.detectionMode === k);
      });

      if (compareBtnRef) compareBtnRef.classList.toggle('is-active', state.compareActive);
      if (compareBarRef) compareBarRef.style.display = state.compareActive ? 'flex' : 'none';
      if (compareSlRef) compareSlRef.value = String(state.compareSplitPct);
      if (compareValRef) compareValRef.textContent = state.compareSplitPct + '% Split';

      if (loupeBtnRef) loupeBtnRef.classList.toggle('is-active', state.loupeActive);
      if (caliperBtnRef) caliperBtnRef.classList.toggle('is-active', state.caliperActive);
      if (bubblesBtnRef) bubblesBtnRef.classList.toggle('is-active', state.surfaceBubbles);
      if (warpBtnRef) warpBtnRef.classList.toggle('is-active', state.packageWarpage);
      if (surfFollowBtnRef) surfFollowBtnRef.classList.toggle('is-active', state.surfaceFollower);
      if (roiBtnRef) roiBtnRef.classList.toggle('is-active', state.roiActive);
      if (reflowDeltaBtnRef) reflowDeltaBtnRef.classList.toggle('is-active', state.reflowDeltaActive);
      if (clearUploadBtnRef) clearUploadBtnRef.style.display = state.customScanImg ? 'inline-flex' : 'none';
      if (roiBarRef) roiBarRef.style.display = (state.roiActive || state.customScanImg) ? 'flex' : 'none';
      if (roiThreshSlRef) roiThreshSlRef.value = String(state.roiThreshPct);
      if (roiThreshValRef) roiThreshValRef.textContent = state.roiThreshPct + '%';
      if (scaleUmInpRef && document.activeElement !== scaleUmInpRef) scaleUmInpRef.value = String(state.customFovUm);

      var showPolish = state.viewMode === 'dye_confirm' && pair.mode.id !== 'pbga_dye_and_pull_crater';
      var showBga = state.viewMode === 'dye_confirm' && pair.mode.id === 'pbga_dye_and_pull_crater';
      if (polishBarRef) polishBarRef.style.display = showPolish ? 'flex' : 'none';
      if (polishSlRef) polishSlRef.value = String(state.polishPlanePct);
      if (polishValRef) {
        var ps = Data.getPolishPlaneStage(state.polishPlanePct);
        polishValRef.textContent = ps.label;
        polishValRef.className = 'cs3d-val-pill ' + (ps.overGroundWarning ? 'is-inv' : (ps.buriedVoidVisible ? 'is-pos' : ''));
      }
      if (bgaBarRef) bgaBarRef.style.display = showBga ? 'flex' : 'none';
      if (showBga) {
        var selBall = state.bgaGrid.find(function (b) { return b.id === state.selectedBgaBallId; }) || state.bgaGrid[0];
        if (selBall) {
          if (bgaBallPillRef) bgaBallPillRef.textContent = 'Ball ' + selBall.id + (selBall.isCorner ? ' (Corner)' : '');
          if (bgaTypeSelRef) bgaTypeSelRef.value = String(selBall.fractureType);
          if (bgaCovSelRef) bgaCovSelRef.value = String(selBall.dyePct);
        }
        if (bgaSummaryRef) {
          var bgEval = Data.evaluateBgaDyePullGrid(state.bgaGrid);
          bgaSummaryRef.textContent = bgEval.verdict + ' · ' + bgEval.summary;
        }
      }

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
      refreshTooltipLive();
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

    function downloadCanvasPng(filename) {
      try {
        if (!canvas || typeof canvas.toDataURL !== 'function') return;
        var a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = filename || 'csam-lab-snapshot.png';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
      } catch (e) { /* ignore in headless */ }
    }

    function render() {
      var ev = Data.evaluateCsamInspection(state);
      renderCanvas(ev);
      renderAScanSvg(ev);
      renderKpisAndVerdict(ev);
      renderHubContent(ev);
      refreshTooltipLive();
    }

    // -------------------------------------------------------------------------
    // BUILD WORKSPACE DOM (Zero innerHTML / outerHTML / insertAdjacentHTML)
    // -------------------------------------------------------------------------
    rootEl.replaceChildren();

    // Shared Interactive Engineering Tooltip Popover (#cs3dTooltipPopover)
    tooltipPopRef = el('div', 'cs3d-tooltip-popover');
    tooltipPopRef.id = 'cs3dTooltipPopover';
    tooltipPopRef.setAttribute('role', 'tooltip');

    function hideControlTooltip(force) {
      if (!force && tipState.pinned) return;
      if (tooltipPopRef) tooltipPopRef.classList.remove('is-visible');
      tipState = { id: null, anchor: null, pinned: false };
      Object.keys(tipBtnRefs).forEach(function (k) {
        tipBtnRefs[k].classList.remove('is-open');
      });
    }

    function showControlTooltip(controlId, anchorEl, pinned) {
      if (!tooltipPopRef || !Data.getControlTooltip) return;
      var tip = Data.getControlTooltip(controlId, state);
      if (!tip) return;

      tooltipPopRef.replaceChildren();

      var head = el('div', 'cs3d-tip-head');
      head.appendChild(el('strong', null, tip.title));
      head.appendChild(el('span', 'cs3d-val-pill', tip.currentLabel));
      tooltipPopRef.appendChild(head);

      tooltipPopRef.appendChild(el('p', 'cs3d-tip-impact', tip.impact));

      var cols = el('div', 'cs3d-tip-cols');
      var proBox = el('div', 'cs3d-tip-pro');
      proBox.appendChild(el('strong', null, 'Pros / When to Use'));
      var proList = el('ul', null);
      (tip.pros || []).forEach(function (pt) { proList.appendChild(el('li', null, pt)); });
      proBox.appendChild(proList);

      var conBox = el('div', 'cs3d-tip-con');
      conBox.appendChild(el('strong', null, 'Cons / Failure Traps'));
      var conList = el('ul', null);
      (tip.cons || []).forEach(function (cn) { conList.appendChild(el('li', null, cn)); });
      conBox.appendChild(conList);

      cols.appendChild(proBox);
      cols.appendChild(conBox);
      tooltipPopRef.appendChild(cols);

      var liveEl = el('div', 'cs3d-tip-live is-' + tip.liveStatus, 'LIVE IMPACT: ' + tip.liveSummary);
      tooltipPopRef.appendChild(liveEl);

      tooltipPopRef.appendChild(el('div', 'cs3d-tip-rule', 'Field Rule: ' + tip.bestPractice + (pinned ? ' (Pinned — Esc or click outside to close)' : '')));

      tipState = { id: controlId, anchor: anchorEl || tipState.anchor, pinned: Boolean(pinned) };
      Object.keys(tipBtnRefs).forEach(function (k) {
        tipBtnRefs[k].classList.toggle('is-open', k === controlId);
      });

      tooltipPopRef.classList.add('is-visible');
      var effAnchor = tipState.anchor;
      if (effAnchor && typeof effAnchor.getBoundingClientRect === 'function') {
        var aRect = effAnchor.getBoundingClientRect();
        var pRect = tooltipPopRef.getBoundingClientRect();
        var winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
        var winH = typeof window !== 'undefined' ? window.innerHeight : 800;
        var popW = pRect.width || 370;
        var popH = pRect.height || 260;
        var leftPos = (aRect.right + popW + 14 <= winW) ? (aRect.right + 10) : (aRect.left - popW - 10);
        leftPos = clamp(leftPos, 10, Math.max(10, winW - popW - 10));
        var topPos = clamp(aRect.top - 12, 10, Math.max(10, winH - popH - 10));
        tooltipPopRef.style.left = Math.round(leftPos) + 'px';
        tooltipPopRef.style.top = Math.round(topPos) + 'px';
      }
    }

    function buildTooltipBtn(controlId) {
      var btn = el('button', 'cs3d-tip-btn', '?');
      btn.id = 'cs3dTipBtn_' + controlId;
      btn.type = 'button';
      var meta = Data.CSAM_CONTROL_TOOLTIPS && Data.CSAM_CONTROL_TOOLTIPS[controlId];
      btn.setAttribute('aria-label', meta ? ('Explain ' + meta.title) : 'Explain control');
      btn.title = meta ? (meta.title + ' — Hover or click for Pros, Cons & live physics impact') : 'Physics guide';
      btn.addEventListener('mouseenter', function () {
        if (!tipState.pinned) showControlTooltip(controlId, btn, false);
      });
      btn.addEventListener('mouseleave', function () {
        if (!tipState.pinned) hideControlTooltip(false);
      });
      btn.addEventListener('focus', function () {
        if (!tipState.pinned) showControlTooltip(controlId, btn, false);
      });
      btn.addEventListener('blur', function () {
        if (!tipState.pinned) hideControlTooltip(false);
      });
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (tipState.pinned && tipState.id === controlId) {
          hideControlTooltip(true);
        } else {
          showControlTooltip(controlId, btn, true);
        }
      });
      tipBtnRefs[controlId] = btn;
      return btn;
    }

    var workspace = el('section', 'cs3d-grid');

    // LEFT COLUMN: Stage Card + Synchronized A-Scan Oscilloscope
    var leftCol = el('div', null);
    leftCol.style.cssText = 'display:flex;flex-direction:column;gap:12px;min-width:0;';

    var stageCard = el('div', 'cs3d-stage-card');
    var stageHead = el('div', 'cs3d-stage-head');

    // View mode tabs
    var viewRow = el('div', 'cs3d-cam-bar');
    [
      ['3d_tank', 'cs3dView3dTank', '3D Tank Cutaway', 'Interactive 3D DI-water immersion tank, bottom THRU receiver & Snell cone [Key 1]'],
      ['c_scan', 'cs3dViewCScan', 'C-Scan (Planar)', 'Gated planar X-Y interface image [Key 2]'],
      ['t_scan', 'cs3dViewTScan', 'THRU-Scan (T-Scan)', 'Transmission shadowgram checking complete ultrasonic blockage [Key 3]'],
      ['b_scan', 'cs3dViewBScan', 'Q-BAM B-Scan', 'Vertical X-Z cross-section tomogram & gate band [Key 4]'],
      ['dye_confirm', 'cs3dViewDyeConfirm', 'Dye / 365 nm UV', 'Metallography brightfield vs 365 nm UV fluorescence / BGA Dye & Pull [Key 5]']
    ].forEach(function (vw) {
      var b = el('button', 'cs3d-pill-btn', vw[2]);
      b.id = vw[1]; b.type = 'button'; b.title = vw[3];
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
      rb.title = 'Set defect severity & acoustic speckle noise tier: ' + rt[2];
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
    autoBtn.title = 'Auto-select recommended MHz, Top/Backside scan orientation & TOF gate for current defect [Key A]';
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
    compareBtnRef.title = 'Compare Golden Known-Good specimen (left) against active test specimen (right) [Key G]';
    compareBtnRef.addEventListener('click', function () {
      state.compareActive = !state.compareActive;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(compareBtnRef);

    loupeBtnRef = el('button', 'cs3d-pill-btn', '2.5x Loupe');
    loupeBtnRef.id = 'cs3dLoupeBtn'; loupeBtnRef.type = 'button';
    loupeBtnRef.title = 'Toggle 2.5× magnifying inspection lens over cursor [Key L]';
    loupeBtnRef.addEventListener('click', function () {
      state.loupeActive = !state.loupeActive;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(loupeBtnRef);

    caliperBtnRef = el('button', 'cs3d-pill-btn', 'Caliper (µm)');
    caliperBtnRef.id = 'cs3dCaliperBtn'; caliperBtnRef.type = 'button';
    caliperBtnRef.title = 'Click two points on canvas to measure physical feature distance in µm / mils';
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
    quadBtnRef.title = 'Overlay MIL-STD-883 TM 2030 Figure 2030-1 4-quadrant die-attach bisection percentages';
    quadBtnRef.addEventListener('click', function () {
      state.showQuadrants = !state.showQuadrants;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(quadBtnRef);

    uvBtnRef = el('button', 'cs3d-pill-btn', '365 nm UV Full');
    uvBtnRef.id = 'cs3dUvToggleBtn'; uvBtnRef.type = 'button';
    uvBtnRef.title = 'Expand 365 nm UV fluorescence section to full stage width';
    uvBtnRef.addEventListener('click', function () {
      state.uvOnlyMode = !state.uvOnlyMode;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(uvBtnRef);

    bubblesBtnRef = el('button', 'cs3d-pill-btn', 'Surface Bubbles');
    bubblesBtnRef.id = 'cs3dBubblesBtn'; bubblesBtnRef.type = 'button';
    bubblesBtnRef.title = 'Inject adhered tank surface micro-bubbles onto package FSE (artifact training)';
    bubblesBtnRef.addEventListener('click', function () {
      state.surfaceBubbles = !state.surfaceBubbles;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(bubblesBtnRef);

    warpBtnRef = el('button', 'cs3d-pill-btn', 'Pkg Warpage');
    warpBtnRef.id = 'cs3dWarpBtn'; warpBtnRef.type = 'button';
    warpBtnRef.title = 'Simulate thermally warped package bow that pushes edges out of a flat gate';
    warpBtnRef.addEventListener('click', function () {
      state.packageWarpage = !state.packageWarpage;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(warpBtnRef);

    dyeChemBtnRef = el('button', 'cs3d-pill-btn', 'Dye: EpoDye Green');
    dyeChemBtnRef.id = 'cs3dDyeChemBtn'; dyeChemBtnRef.type = 'button';
    dyeChemBtnRef.title = 'Toggle between EpoDye Fluorescent UV Green and Rhodamine Solvent Red Dye';
    dyeChemBtnRef.addEventListener('click', function () {
      state.dyeChem = state.dyeChem === 'epodye_green' ? 'rhodamine_red' : 'epodye_green';
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(dyeChemBtnRef);

    surfFollowBtnRef = el('button', 'cs3d-pill-btn', 'Surface Follower');
    surfFollowBtnRef.id = 'cs3dSurfFollowBtn'; surfFollowBtnRef.type = 'button';
    surfFollowBtnRef.title = 'Lock acquisition gate dynamically to package front-surface curvature to eliminate warpage clipping';
    surfFollowBtnRef.addEventListener('click', function () {
      state.surfaceFollower = !state.surfaceFollower;
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(surfFollowBtnRef);

    roiBtnRef = el('button', 'cs3d-pill-btn', 'ROI Void %');
    roiBtnRef.id = 'cs3dRoiBtn'; roiBtnRef.type = 'button';
    roiBtnRef.title = 'Enable draggable ROI quantification box computing TM 2030 Total, Single, Corner & Quadrant %';
    roiBtnRef.addEventListener('click', function () {
      state.roiActive = !state.roiActive;
      if (state.roiActive && state.viewMode !== 'c_scan' && state.viewMode !== 't_scan') {
        state.viewMode = 'c_scan';
      }
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(roiBtnRef);

    reflowDeltaBtnRef = el('button', 'cs3d-pill-btn', 'T0→T1 Reflow Δ');
    reflowDeltaBtnRef.id = 'cs3dReflowDeltaBtn'; reflowDeltaBtnRef.type = 'button';
    reflowDeltaBtnRef.title = 'Highlight J-STD-020F pre-reflow T0 core (cyan) vs post-3× reflow T1 growth (crimson)';
    reflowDeltaBtnRef.addEventListener('click', function () {
      state.reflowDeltaActive = !state.reflowDeltaActive;
      if (state.reflowDeltaActive && state.viewMode !== 'c_scan') {
        state.viewMode = 'c_scan';
      }
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(reflowDeltaBtnRef);

    uploadBtnRef = el('button', 'cs3d-pill-btn', 'Upload Lab Scan');
    uploadBtnRef.id = 'cs3dUploadImgBtn'; uploadBtnRef.type = 'button';
    uploadBtnRef.title = 'Load a real PNG/JPG microscope or C-SAM image locally offline for ROI quantification & calipering';
    uploadInputRef = document.createElement('input');
    uploadInputRef.id = 'cs3dUploadImgInput';
    uploadInputRef.type = 'file';
    uploadInputRef.accept = 'image/*';
    uploadInputRef.style.display = 'none';
    uploadBtnRef.addEventListener('click', function () { uploadInputRef.click(); });
    actionRow.appendChild(uploadBtnRef);
    actionRow.appendChild(uploadInputRef);

    clearUploadBtnRef = el('button', 'cs3d-btn-sec', 'Clear Scan');
    clearUploadBtnRef.id = 'cs3dClearUploadBtn'; clearUploadBtnRef.type = 'button';
    clearUploadBtnRef.style.display = 'none';
    clearUploadBtnRef.addEventListener('click', function () {
      state.customScanImg = null;
      state.customScanName = '';
      if (uploadInputRef) uploadInputRef.value = '';
      syncAllControlsFromState();
      render();
    });
    actionRow.appendChild(clearUploadBtnRef);

    var blindBtn = el('button', 'cs3d-btn-sec', 'Blind C-SAM Audit');
    blindBtn.id = 'cs3dBlindBtn'; blindBtn.type = 'button';
    blindBtn.title = 'Practice unknown lot PASS/REJECT disposition without scenario labels';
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

    var expPngBtn = el('button', 'cs3d-btn-sec', 'Export PNG');
    expPngBtn.id = 'cs3dExportPngBtn'; expPngBtn.type = 'button';
    expPngBtn.title = 'Save annotated high-resolution canvas view as PNG snapshot';
    expPngBtn.addEventListener('click', function () {
      downloadCanvasPng('csam-lab-snapshot.png');
    });
    actionRow.appendChild(expPngBtn);

    stageCard.appendChild(actionRow);

    // Sub-bar 1: Multi-Depth VRM Z-Stack Pills + Console Detection Mode Strip
    var vrmDetBar = el('div', 'cs3d-subbar');
    var vrmGroup = el('div', 'cs3d-vrm-bar');
    vrmGroup.style.cssText = 'margin:0;padding:0;border:none;background:none;';
    vrmGroup.appendChild(el('span', 'cs3d-subbar-lbl', 'VRM Z-Stack:'));
    [
      ['fse_top', 'cs3dVrmFseBtn', 'FSE 14%', 14],
      ['wire_sweep', 'cs3dVrmWiresBtn', 'Wires 30%', 30],
      ['die_face', 'cs3dVrmDieBtn', 'Die 48%', 48],
      ['die_attach', 'cs3dVrmAttachBtn', 'Attach 66%', 66],
      ['backwall_bga', 'cs3dVrmBackBtn', 'Back 84%', 84]
    ].forEach(function (vp) {
      var vb = el('button', 'cs3d-pill-btn', vp[2]);
      vb.id = vp[1]; vb.type = 'button';
      vb.title = 'Jump electronic TOF gate to ' + vp[2] + ' VRM depth slice [[ / ] keys]';
      vb.addEventListener('click', function () {
        state.gateStartPct = clamp(vp[3] - Math.round(state.gateWidthPct * 0.5), 10, 86);
        if (state.viewMode !== 'c_scan' && state.viewMode !== 'b_scan') {
          state.viewMode = 'c_scan';
        }
        syncAllControlsFromState();
        render();
      });
      vrmBtnRefs[vp[0]] = vb;
      vrmGroup.appendChild(vb);
    });
    vrmDetBar.appendChild(vrmGroup);

    var detGroup = el('div', 'cs3d-det-bar');
    detGroup.style.cssText = 'margin:0 0 0 auto;padding:0;border:none;background:none;';
    detGroup.appendChild(el('span', 'cs3d-subbar-lbl', 'Detect:'));
    [
      ['phase', 'cs3dDetPhaseBtn', 'Phase ±R', 'Bipolar signed phase map (+R solid / −R air inversion)'],
      ['amp', 'cs3dDetAmpBtn', 'Amp |RF|', 'Full-wave magnitude map (metal, polyimide & voids all bright)'],
      ['peak_pos', 'cs3dDetPosBtn', 'Peak +R', 'Positive-only gating highlighting high-Z Si/Cu'],
      ['peak_neg', 'cs3dDetNegBtn', 'Peak −R', 'Negative-only rectifier isolating 180° air delaminations']
    ].forEach(function (dm) {
      var db = el('button', 'cs3d-pill-btn', dm[2]);
      db.id = dm[1]; db.type = 'button'; db.title = dm[3];
      db.addEventListener('click', function () {
        state.detectionMode = dm[0];
        if (state.viewMode === '3d_tank' || state.viewMode === 'dye_confirm') {
          state.viewMode = 'c_scan';
        }
        syncAllControlsFromState();
        render();
      });
      detBtnRefs[dm[0]] = db;
      detGroup.appendChild(db);
    });
    vrmDetBar.appendChild(detGroup);
    stageCard.appendChild(vrmDetBar);

    // Sub-bar 2: Interactive ROI Void % Quantifier & Real Lab Scan Calibration Bar
    roiBarRef = el('div', 'cs3d-roi-bar');
    roiBarRef.id = 'cs3dRoiBar';
    roiBarRef.style.display = 'none';
    var roiLblGrp = el('span', 'cs3d-label-group');
    roiLblGrp.appendChild(el('span', 'cs3d-subbar-lbl', 'ROI Void Thresh:'));
    roiLblGrp.appendChild(buildTooltipBtn('roiThreshPct'));
    roiBarRef.appendChild(roiLblGrp);
    roiThreshSlRef = document.createElement('input');
    roiThreshSlRef.id = 'cs3dRoiThreshSlider';
    roiThreshSlRef.type = 'range';
    roiThreshSlRef.min = '5'; roiThreshSlRef.max = '90'; roiThreshSlRef.step = '5';
    roiThreshSlRef.value = String(state.roiThreshPct);
    var roiTipM = Data.CSAM_CONTROL_TOOLTIPS && Data.CSAM_CONTROL_TOOLTIPS.roiThreshPct;
    if (roiTipM) roiThreshSlRef.title = roiTipM.title + ' — ' + roiTipM.impact;
    roiThreshValRef = el('span', 'cs3d-val-pill', state.roiThreshPct + '%');
    roiThreshSlRef.addEventListener('input', function () {
      state.roiThreshPct = Number(roiThreshSlRef.value);
      syncAllControlsFromState();
      renderCanvas(Data.evaluateCsamInspection(state));
    });
    roiBarRef.appendChild(roiThreshSlRef);
    roiBarRef.appendChild(roiThreshValRef);

    roiBarRef.appendChild(el('span', 'cs3d-subbar-lbl', 'FOV (µm):'));
    scaleUmInpRef = document.createElement('input');
    scaleUmInpRef.id = 'cs3dScaleUmInput';
    scaleUmInpRef.className = 'cs3d-mini-input';
    scaleUmInpRef.type = 'number';
    scaleUmInpRef.min = '200'; scaleUmInpRef.max = '25000'; scaleUmInpRef.step = '100';
    scaleUmInpRef.value = String(state.customFovUm);
    scaleUmInpRef.title = 'Calibrate horizontal scan width in micrometers (µm) for scale bar & caliper';
    scaleUmInpRef.addEventListener('input', function () {
      state.customFovUm = clamp(Number(scaleUmInpRef.value) || 4000, 200, 25000);
      renderCanvas(Data.evaluateCsamInspection(state));
    });
    roiBarRef.appendChild(scaleUmInpRef);

    roiReadoutRef = el('span', 'cs3d-roi-readout', 'Drag box on C-Scan / T-Scan for TM 2030 ROI quantification.');
    roiReadoutRef.id = 'cs3dRoiReadout';
    roiBarRef.appendChild(roiReadoutRef);
    stageCard.appendChild(roiBarRef);

    // Sub-bar 3: Metallographic Polish-Plane Scrubber (shown on Dye Cross-Section mode)
    polishBarRef = el('div', 'cs3d-polish-bar');
    polishBarRef.id = 'cs3dPolishBar';
    polishBarRef.style.display = 'none';
    var polLblGrp = el('span', 'cs3d-label-group');
    polLblGrp.appendChild(el('span', 'cs3d-subbar-lbl', 'Grind / Polish Y-Plane:'));
    polLblGrp.appendChild(buildTooltipBtn('polishPlanePct'));
    polishBarRef.appendChild(polLblGrp);
    polishSlRef = document.createElement('input');
    polishSlRef.id = 'cs3dPolishSlider';
    polishSlRef.type = 'range';
    polishSlRef.min = '0'; polishSlRef.max = '100'; polishSlRef.step = '2';
    polishSlRef.value = String(state.polishPlanePct);
    var polTipM = Data.CSAM_CONTROL_TOOLTIPS && Data.CSAM_CONTROL_TOOLTIPS.polishPlanePct;
    if (polTipM) polishSlRef.title = polTipM.title + ' — ' + polTipM.impact;
    polishValRef = el('span', 'cs3d-val-pill', 'Die Center Target (50%)');
    polishValRef.id = 'cs3dPolishVal';
    polishSlRef.addEventListener('input', function () {
      state.polishPlanePct = Number(polishSlRef.value);
      syncAllControlsFromState();
      render();
    });
    polishBarRef.appendChild(polishSlRef);
    polishBarRef.appendChild(polishValRef);
    stageCard.appendChild(polishBarRef);

    // Sub-bar 4: Interactive IPC-TM-650 2.4.53 BGA Dye & Pull Crack-Type Grader
    bgaBarRef = el('div', 'cs3d-bga-bar');
    bgaBarRef.id = 'cs3dBgaGraderBar';
    bgaBarRef.style.display = 'none';
    bgaBallPillRef = el('span', 'cs3d-val-pill', 'Ball A1 (Corner)');
    bgaBallPillRef.id = 'cs3dBgaBallPill';
    bgaBarRef.appendChild(bgaBallPillRef);

    bgaTypeSelRef = document.createElement('select');
    bgaTypeSelRef.id = 'cs3dBgaTypeSelect';
    bgaTypeSelRef.className = 'cs3d-mini-input';
    Data.BGA_DYE_FRACTURE_TYPES.forEach(function (ft) {
      var op = document.createElement('option');
      op.value = String(ft.type);
      op.textContent = ft.shortLabel;
      bgaTypeSelRef.appendChild(op);
    });
    bgaTypeSelRef.addEventListener('change', function () {
      var ball = state.bgaGrid.find(function (b) { return b.id === state.selectedBgaBallId; });
      if (ball) ball.fractureType = Number(bgaTypeSelRef.value) || 3;
      syncAllControlsFromState();
      renderCanvas(Data.evaluateCsamInspection(state));
    });
    bgaBarRef.appendChild(bgaTypeSelRef);

    bgaCovSelRef = document.createElement('select');
    bgaCovSelRef.id = 'cs3dBgaCovSelect';
    bgaCovSelRef.className = 'cs3d-mini-input';
    [0, 25, 50, 75, 100].forEach(function (cov) {
      var op = document.createElement('option');
      op.value = String(cov);
      op.textContent = cov + '% Dye';
      bgaCovSelRef.appendChild(op);
    });
    bgaCovSelRef.addEventListener('change', function () {
      var ball = state.bgaGrid.find(function (b) { return b.id === state.selectedBgaBallId; });
      if (ball) ball.dyePct = Number(bgaCovSelRef.value) || 0;
      syncAllControlsFromState();
      renderCanvas(Data.evaluateCsamInspection(state));
    });
    bgaBarRef.appendChild(bgaCovSelRef);

    bgaSummaryRef = el('span', 'cs3d-roi-readout', '');
    bgaSummaryRef.id = 'cs3dBgaSummary';
    bgaBarRef.appendChild(bgaSummaryRef);
    stageCard.appendChild(bgaBarRef);

    // Split-Screen Golden Wipe Bar
    compareBarRef = el('div', 'cs3d-compare-bar');
    compareBarRef.id = 'cs3dCompareBar';
    var cmpLblGrp = el('span', 'cs3d-label-group');
    cmpLblGrp.appendChild(el('span', null, 'Golden Known-Good Wipe:'));
    cmpLblGrp.appendChild(buildTooltipBtn('compareSplitPct'));
    compareBarRef.appendChild(cmpLblGrp);
    compareSlRef = document.createElement('input');
    compareSlRef.id = 'cs3dCompareSlider';
    compareSlRef.type = 'range';
    compareSlRef.min = '5'; compareSlRef.max = '95'; compareSlRef.value = String(state.compareSplitPct);
    var cmpTipM = Data.CSAM_CONTROL_TOOLTIPS && Data.CSAM_CONTROL_TOOLTIPS.compareSplitPct;
    if (cmpTipM) compareSlRef.title = cmpTipM.title + ' — ' + cmpTipM.impact;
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

    var kbdBar = el('div', 'cs3d-kbd-bar');
    kbdBar.appendChild(el('span', null, 'Keys: [1–5] Views · [[ / ]] Step VRM Plane · [L] 2.5× Loupe · [G] Golden Wipe · [A] Auto-Tune'));
    kbdBar.appendChild(el('span', null, 'Tip: Hover or click any (?) icon for Acoustic Physics & Pros/Cons'));
    stageCard.appendChild(kbdBar);

    leftCol.appendChild(stageCard);

    // Synchronized Live RF A-Scan / Envelope / FFT / Line Profile Oscilloscope Card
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
      ['fft', 'cs3dOscModeFft', 'FFT Spectrum MHz'],
      ['profile', 'cs3dOscModeProfile', 'Line Profile']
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
    ascanSvgRef.addEventListener('pointermove', function (e) {
      var r = ascanSvgRef.getBoundingClientRect();
      var xSvg = ((e.clientX - r.left) / Math.max(1, r.width)) * 480;
      state.ascanHoverPct = clamp(((xSvg - 32) / (480 - 64)) * 100, 0, 100);
      renderAScanSvg(Data.evaluateCsamInspection(state));
    });
    ascanSvgRef.addEventListener('pointerleave', function () {
      if (state.ascanHoverPct !== null) {
        state.ascanHoverPct = null;
        renderAScanSvg(Data.evaluateCsamInspection(state));
      }
    });
    oscCard.appendChild(ascanSvgRef);
    leftCol.appendChild(oscCard);
    workspace.appendChild(leftCol);

    // RIGHT COLUMN: Preset Loader + Inspection Setup Controls + KPIs + Verdict
    var rightCol = el('aside', 'cs3d-panel');

    var makeField = function (lblText, inputNode, valNode, tooltipKey, extraNode) {
      var w = el('label', 'cs3d-field');
      var top = el('div', (valNode || tooltipKey) ? 'cs3d-slider-head' : null);
      if (tooltipKey) {
        var grp = el('span', 'cs3d-label-group');
        grp.appendChild(el('span', null, lblText));
        grp.appendChild(buildTooltipBtn(tooltipKey));
        top.appendChild(grp);
      } else {
        top.appendChild(el('span', null, lblText));
      }
      if (valNode) top.appendChild(valNode);
      w.appendChild(top);
      w.appendChild(inputNode);
      if (extraNode) w.appendChild(extraNode);
      return w;
    };

    // Quick FA Case Study Presets Selector
    var presetBox = el('div', 'cs3d-preset-box');
    presetSelRef = document.createElement('select');
    presetSelRef.id = 'cs3dPresetSelect';
    presetSelRef.title = 'Load curated real-world FA inspection scenarios with optimal C-SAM machine parameters';
    var defPresetOp = document.createElement('option');
    defPresetOp.value = '';
    defPresetOp.textContent = '— Load Guided FA Case Study (7) —';
    presetSelRef.appendChild(defPresetOp);
    (Data.CSAM_LAB_PRESETS || []).forEach(function (pr) {
      var op = document.createElement('option');
      op.value = pr.id;
      op.textContent = pr.label;
      presetSelRef.appendChild(op);
    });
    presetSelRef.addEventListener('change', function () {
      var picked = (Data.CSAM_LAB_PRESETS || []).find(function (p) { return p.id === presetSelRef.value; });
      if (picked) applyDemoPreset(picked);
    });
    presetBox.appendChild(makeField('Quick FA Case Study Loader', presetSelRef));
    rightCol.appendChild(presetBox);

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
      ['phase_red', 'Sonoscan Grayscale + Crimson (-R) / (+R)'],
      ['grayscale', 'Classic Acoustic B&W Polarity'],
      ['sonoscan_rainbow', 'Sonoscan Spectral Rainbow'],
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

    function makeRangeControl(id, lbl, min, max, step, val, unitStr, onInput, tooltipKey, extraNode) {
      var inp = document.createElement('input');
      inp.id = id; inp.type = 'range';
      inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(val);
      var meta = tooltipKey && Data.CSAM_CONTROL_TOOLTIPS && Data.CSAM_CONTROL_TOOLTIPS[tooltipKey];
      if (meta) {
        inp.title = meta.title + ' — ' + meta.impact + ' Rule: ' + meta.bestPractice;
      }
      var vSpan = el('span', 'cs3d-val-pill', (unitStr === '+' ? '+' : '') + val + (unitStr === '+' ? ' dB' : ' ' + unitStr));
      inp.addEventListener('input', function () {
        onInput(Number(inp.value));
        syncAllControlsFromState();
        render();
      });
      return { wrap: makeField(lbl, inp, vSpan, tooltipKey, extraNode), input: inp, valEl: vSpan };
    }

    freqHintRef = el('div', 'cs3d-freq-hint is-optimal', '');
    freqHintRef.id = 'cs3dFreqTradeHint';
    var cFreq = makeRangeControl('cs3dFreqSlider', 'Transducer Center Freq', 15, 230, 5, state.freqMhz, 'MHz', function (v) { state.freqMhz = v; }, 'freqMhz', freqHintRef);
    freqSlRef = cFreq.input; freqValRef = cFreq.valEl; rightCol.appendChild(cFreq.wrap);

    var cFocusZ = makeRangeControl('cs3dFocusZSlider', 'Z-Axis Focus Sweep (Water Offset)', -1.5, 1.5, 0.1, state.focusOffsetMm, 'mm', function (v) { state.focusOffsetMm = v; }, 'focusOffsetMm');
    focusZSlRef = cFocusZ.input; focusZValRef = cFocusZ.valEl; rightCol.appendChild(cFocusZ.wrap);

    var cGateS = makeRangeControl('cs3dGateStartSlider', 'Electronic Gate Start (TOF)', 10, 86, 1, state.gateStartPct, '%', function (v) { state.gateStartPct = v; }, 'gateStartPct');
    gateStartSlRef = cGateS.input; gateStartValRef = cGateS.valEl; rightCol.appendChild(cGateS.wrap);

    var cGateW = makeRangeControl('cs3dGateWidthSlider', 'Gate Width', 4, 32, 1, state.gateWidthPct, '%', function (v) { state.gateWidthPct = v; }, 'gateWidthPct');
    gateWidthSlRef = cGateW.input; gateWidthValRef = cGateW.valEl; rightCol.appendChild(cGateW.wrap);

    var cGain = makeRangeControl('cs3dGainSlider', 'Receiver Gain', 0, 42, 1, state.gainDb, '+', function (v) { state.gainDb = v; }, 'gainDb');
    gainSlRef = cGain.input; gainValRef = cGain.valEl; rightCol.appendChild(cGain.wrap);

    var cScan = makeRangeControl('cs3dScanlineYSlider', 'B-Scan Cross-Section Line Y', 10, 90, 2, state.scanlineY, '%', function (v) { state.scanlineY = v; }, 'scanlineY');
    scanSlRef = cScan.input; scanValRef = cScan.valEl; rightCol.appendChild(cScan.wrap);

    var cSoak = makeRangeControl('cs3dSoakSlider', 'DI Water Tank Soak Time (Ingress Decay)', 0, 45, 5, state.soakMinutes, 'min', function (v) { state.soakMinutes = v; }, 'soakMinutes');
    soakSlRef = cSoak.input; soakValRef = cSoak.valEl; rightCol.appendChild(cSoak.wrap);

    kpiGridRef = el('div', 'cs3d-kpi-grid');
    kpiGridRef.id = 'cs3dKpiGrid';
    rightCol.appendChild(kpiGridRef);

    verdictBoxRef = el('div', 'cs3d-verdict');
    verdictBoxRef.id = 'cs3dVerdictBox';
    rightCol.appendChild(verdictBoxRef);

    workspace.appendChild(rightCol);
    rootEl.appendChild(workspace);
    rootEl.appendChild(tooltipPopRef);

    // BOTTOM SECTION: 6-Tab Interactive Mastery Hub
    guideHostRef = el('section', 'cs3d-guide-panel');
    guideHostRef.id = 'cs3dGuidePanel';
    rootEl.appendChild(guideHostRef);

    // -------------------------------------------------------------------------
    // OFFLINE REAL MICROSCOPE SCAN LOADER (FILE INPUT & CANVAS DRAG-AND-DROP)
    // -------------------------------------------------------------------------
    function loadCustomScanDataUrl(dataUrl, filename) {
      if (!dataUrl || typeof Image === 'undefined') return;
      var img = new Image();
      img.onload = function () {
        state.customScanImg = img;
        state.customScanName = filename || 'Lab Scan';
        if (state.viewMode !== 'c_scan' && state.viewMode !== 't_scan') {
          state.viewMode = 'c_scan';
        }
        state.roiActive = true;
        syncAllControlsFromState();
        render();
      };
      img.src = dataUrl;
    }

    function loadCustomScanFile(file) {
      if (!file || typeof FileReader === 'undefined') return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        if (ev.target && ev.target.result) {
          loadCustomScanDataUrl(String(ev.target.result), file.name);
        }
      };
      reader.readAsDataURL(file);
    }

    if (uploadInputRef) {
      uploadInputRef.addEventListener('change', function () {
        if (uploadInputRef.files && uploadInputRef.files[0]) {
          loadCustomScanFile(uploadInputRef.files[0]);
        }
      });
    }

    canvas.addEventListener('dragover', function (e) {
      e.preventDefault();
    });

    canvas.addEventListener('drop', function (e) {
      e.preventDefault();
      var dt = e.dataTransfer;
      if (dt && dt.files && dt.files[0]) {
        loadCustomScanFile(dt.files[0]);
      }
    });

    // -------------------------------------------------------------------------
    // POINTER INTERACTION (3D Orbit/Zoom, ROI Drag, BGA Ball Select, Probe, Caliper)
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
      if (state.roiActive && (state.viewMode === 'c_scan' || state.viewMode === 't_scan')) {
        var pt = clientToCanvasNorm(e);
        var sx = clamp((pt.x * LOGICAL_W - 62) / 696, 0.02, 0.98);
        var sy = clamp((pt.y * LOGICAL_H - 54) / 398, 0.02, 0.98);
        state.roiDragStart = { x: sx, y: sy };
      } else {
        state.roiDragStart = null;
      }
    });

    canvas.addEventListener('pointermove', function (e) {
      var pt = clientToCanvasNorm(e);
      state.pointerNorm = pt;
      var lxP = pt.x * LOGICAL_W;
      var lyP = pt.y * LOGICAL_H;
      var wasInside = state.pointerInsideScan;
      state.pointerInsideScan = (state.viewMode === 'c_scan' || state.viewMode === 't_scan') && lxP >= 62 && lxP <= 758 && lyP >= 54 && lyP <= 452;

      if (dragging && state.roiDragStart && (state.viewMode === 'c_scan' || state.viewMode === 't_scan')) {
        var dxR = e.clientX - dragLastX;
        var dyR = e.clientY - dragLastY;
        dragMoved += Math.abs(dxR) + Math.abs(dyR);
        dragLastX = e.clientX;
        dragLastY = e.clientY;
        if (dragMoved >= 8) {
          var sx = clamp((pt.x * LOGICAL_W - 62) / 696, 0.02, 0.98);
          var sy = clamp((pt.y * LOGICAL_H - 54) / 398, 0.02, 0.98);
          state.roiBox = {
            x0: Math.min(state.roiDragStart.x, sx),
            y0: Math.min(state.roiDragStart.y, sy),
            x1: Math.max(state.roiDragStart.x, sx),
            y1: Math.max(state.roiDragStart.y, sy)
          };
          renderCanvas(Data.evaluateCsamInspection(state));
        }
      } else if (dragging && state.viewMode === '3d_tank') {
        var dx = e.clientX - dragLastX;
        var dy = e.clientY - dragLastY;
        dragMoved += Math.abs(dx) + Math.abs(dy);
        state.yawDeg = clamp(state.yawDeg + dx * 0.45, -75, 75);
        state.tiltDeg = clamp(state.tiltDeg + dy * 0.35, 10, 68);
        dragLastX = e.clientX;
        dragLastY = e.clientY;
        renderCanvas(Data.evaluateCsamInspection(state));
      } else if (state.loupeActive || (state.caliperActive && state.caliperPts.length === 1) || state.pointerInsideScan || wasInside) {
        renderCanvas(Data.evaluateCsamInspection(state));
      }
    });

    canvas.addEventListener('pointerleave', function () {
      if (state.pointerInsideScan) {
        state.pointerInsideScan = false;
        renderCanvas(Data.evaluateCsamInspection(state));
      }
    });

    canvas.addEventListener('pointerup', function (e) {
      var wasClick = dragMoved < 6;
      dragging = false;
      state.roiDragStart = null;
      if (!wasClick) return;
      var pt = clientToCanvasNorm(e);

      // Hit-test BGA Dye & Pull mirror balls when in BGA Dye mode
      if (state.viewMode === 'dye_confirm' && getCommodityAndMode(state).mode.id === 'pbga_dye_and_pull_crater') {
        var pxL = pt.x * LOGICAL_W;
        var pyL = pt.y * LOGICAL_H;
        var panelXs = [42, 432];
        var hitBall = null;
        panelXs.forEach(function (x0, pIdx) {
          var isBoard = pIdx === 1;
          state.bgaGrid.forEach(function (b) {
            var dispCol = isBoard ? (4 - b.col) : b.col;
            var bx = x0 + 56 + dispCol * 58;
            var by = 46 + 70 + b.row * 56;
            if (Math.hypot(pxL - bx, pyL - by) <= 24) {
              hitBall = b.id;
            }
          });
        });
        if (hitBall) {
          state.selectedBgaBallId = hitBall;
          syncAllControlsFromState();
          renderCanvas(Data.evaluateCsamInspection(state));
          return;
        }
      }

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

    // Outside click & Keyboard Shortcuts
    if (typeof document !== 'undefined') {
      document.addEventListener('click', function (e) {
        if (!tipState.pinned || !tooltipPopRef) return;
        var tgt = e.target;
        if (tooltipPopRef.contains(tgt) || (tgt && tgt.classList && tgt.classList.contains('cs3d-tip-btn'))) return;
        hideControlTooltip(true);
      });
    }

    root.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        hideControlTooltip(true);
        return;
      }
      var tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      var viewMap = { '1': '3d_tank', '2': 'c_scan', '3': 't_scan', '4': 'b_scan', '5': 'dye_confirm' };
      if (viewMap[e.key]) {
        state.viewMode = viewMap[e.key];
        syncAllControlsFromState();
        render();
      } else if (e.key === '[' || e.key === ']') {
        var planes = Data.VRM_DEPTH_PLANES || [];
        var curP = Data.getVrmDepthPlane(state.gateStartPct + state.gateWidthPct * 0.5);
        var idxP = Math.max(0, planes.findIndex(function (p) { return curP && p.id === curP.id; }));
        var nextIdx = clamp(idxP + (e.key === ']' ? 1 : -1), 0, Math.max(0, planes.length - 1));
        if (planes[nextIdx]) {
          state.gateStartPct = clamp(planes[nextIdx].centerPct - Math.round(state.gateWidthPct * 0.5), 10, 86);
          syncAllControlsFromState();
          render();
        }
      } else if (e.key === 'l' || e.key === 'L') {
        state.loupeActive = !state.loupeActive;
        syncAllControlsFromState();
        render();
      } else if (e.key === 'g' || e.key === 'G') {
        state.compareActive = !state.compareActive;
        syncAllControlsFromState();
        render();
      } else if (e.key === 'a' || e.key === 'A') {
        if (autoBtn) autoBtn.click();
      }
    });

    // Theme Sync via shared Lab3dCommon (supports all 7 Finder presets via dla-milspec-theme-v1)
    if (root.Lab3dCommon && typeof root.Lab3dCommon.bindLabThemeToggle === 'function') {
      root.Lab3dCommon.bindLabThemeToggle({
        buttonId: 'cs3dThemeToggle',
        lightLabel: '🌙 Lab Dark',
        darkLabel: '☀️ Lab Light',
        lightMetaColor: '#f8fafc',
        darkMetaColor: '#050a14',
        defaultTheme: document.documentElement.getAttribute('data-theme') || 'dark',
        storageTarget: root
      });
    } else {
      var themeBtn = document.getElementById('cs3dThemeToggle');
      var applyTheme = function (nextTheme, persist) {
        var clean = nextTheme === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', clean);
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', clean === 'light' ? '#f8fafc' : '#050a14');
        if (themeBtn) themeBtn.textContent = clean === 'light' ? '🌙 Lab Dark' : '☀️ Lab Light';
        if (persist) {
          try { localStorage.setItem(THEME_KEY, clean); } catch (err) { /* ignore */ }
        }
      };
      try {
        var savedTheme = localStorage.getItem(THEME_KEY);
        if (savedTheme === 'light' || savedTheme === 'dark') applyTheme(savedTheme, false);
        else applyTheme(document.documentElement.getAttribute('data-theme') || 'dark', false);
      } catch (err) { /* ignore */ }
      if (themeBtn) {
        themeBtn.addEventListener('click', function () {
          var cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
          applyTheme(cur === 'light' ? 'dark' : 'light', true);
        });
      }
      root.addEventListener('storage', function (ev) {
        if (ev.key === THEME_KEY && (ev.newValue === 'light' || ev.newValue === 'dark')) applyTheme(ev.newValue, false);
      });
    }

    syncAllControlsFromState();
    render();
    return {
      getState: function () { return state; },
      render: render,
      applyDemoPreset: applyDemoPreset,
      loadCustomScanDataUrl: loadCustomScanDataUrl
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
