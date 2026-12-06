/*
 * DLA MilSpec Finder — Failure Analysis Advanced Diagnostics Suite
 * #1 Interactive Curve Tracer (I-V Signature Lab)
 * #6 C-SAM Acoustic Phase-Inversion & A-Scan Simulator (J-STD-035)
 * #4 MIL-STD-883 TM 1018 Residual Gas Analysis (RGA) Forensics Lab (12 Failure Scenarios)
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.FaDiagnostics = api;
  }
}(function (root) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function svgEl(tag, attrs, text) {
    var n = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
    }
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // =========================================================================
  // 1. INTERACTIVE CURVE TRACER (I-V SIGNATURE LAB)
  // =========================================================================
  var CURVE_SIGNATURES = [
    {
      id: 'healthy_esd',
      name: 'Healthy CMOS I/O Pin (Golden Reference)',
      category: 'Baseline',
      summary: 'Sharp forward ESD clamp diode conduction below -0.65V and above +3.95V; flat <0.02 mA leakage across normal operating window.',
      mechanism: 'Intact dual-diode ESD protection network + undamaged gate oxide and bond wire.',
      nextStep: 'Log baseline curve for Golden Comparison; proceed to functional or RF check.'
    },
    {
      id: 'dead_short_eos',
      name: 'Dead Ohmic Short (EOS / Melted Metallization)',
      category: 'EOS / Overstress',
      summary: 'Steep linear resistor slope passing through (0V, 0mA) at ~12–25 Ω in both polarities.',
      mechanism: 'High-energy EOS event melted Al/Cu metallization or alloyed Al into silicon substrate, creating a direct metallic filament.',
      nextStep: 'Run 0°/90° X-ray for fused bond wires, then LIT/EMMI to locate melted junction before decap.'
    },
    {
      id: 'resistive_leak_esd',
      name: 'Resistive Leakage (CDM/HBM Gate-Oxide Pinhole)',
      category: 'ESD',
      summary: 'Tilted ~380 Ω resistive leakage slope superimposed on normal diode knee.',
      mechanism: 'Sub-micron electrostatic discharge punctured gate oxide or junction perimeter, leaving a high-resistance conductive filament.',
      nextStep: 'Run EMMI/OBIRCH hot-spot localization followed by layer-by-layer delayering + SEM.'
    },
    {
      id: 'open_wirebond',
      name: 'Complete Open Circuit (Lifted / Fused Wire Bond)',
      category: 'Mechanical / Bond',
      summary: 'Flat 0.00 mA horizontal line across -5V to +5V — missing both ESD clamp knees.',
      mechanism: 'Lifted ball bond (Code 4), heel-cracked wedge (Code 3), or fused bond wire severed electrical continuity.',
      nextStep: 'X-Ray (TM 2012) to inspect wire loop integrity; RGA (TM 1018) before delidding if hermetic.'
    },
    {
      id: 'shifted_knee_corrosion',
      name: 'High-Series-Resistance / Corroded Bond Pad',
      category: 'Corrosion / IMC',
      summary: 'Delayed, rounded diode knee with high series resistance (400–800 Ω) at forward bias.',
      mechanism: 'Halogen/moisture Al pad corrosion or Kirkendall voiding (Purple Plague AuAl2) increases contact impedance.',
      nextStep: 'Perform TM 1018 RGA for moisture/halogens, delid, and run SEM/EDS on bond interface.'
    },
    {
      id: 'soft_avalanche_breakdown',
      name: 'Soft / Walk-In Reverse Breakdown',
      category: 'Junction / Contamination',
      summary: 'Rounded, prematurely curving breakdown starting around +2.2V instead of a crisp +4.0V clamp.',
      mechanism: 'Mobile ionic contamination (Na+/K+), surface moisture inversion, or micro-plasma junction defect.',
      nextStep: 'Bake/re-test to check ionic recovery; run C-SAM and surface EDS analysis.'
    },
    {
      id: 'latchup_snapback',
      name: 'CMOS Latch-Up / Snapback Knee',
      category: 'Overstress / Latch-Up',
      summary: 'Normal up to +3.4V trigger, then abrupt negative-resistance snapback to ~1.4V holding voltage with surge current.',
      mechanism: 'Parasitic SCR (PNPN) triggered by voltage transient, radiation, or substrate current injection.',
      nextStep: 'Check power-supply decoupling, sequencing, and I/O over-voltage transients.'
    },
    {
      id: 'intermittent_contact',
      name: 'Intermittent / Cracked Heel Hysteresis',
      category: 'Mechanical / Bond',
      summary: 'Noisy/stepped conduction drop-outs depending on bias/thermal micro-flexure.',
      mechanism: 'Partial wedge heel crack or hairline die crack opens intermittently under Joule heating.',
      nextStep: 'Curve trace while gently heating/cooling package (-40°C to +85°C) before decapsulation.'
    }
  ];

  function sampleGoldenCurrentMa(v) {
    if (v < -0.65) return -Math.min(24, Math.pow((-v - 0.65) * 3.8, 1.35) * 4.5);
    if (v > 3.95) return Math.min(24, Math.pow((v - 3.95) * 4.2, 1.35) * 5.0);
    return v * 0.004;
  }

  function sampleIvCurve(sigId, voltage) {
    var v = clamp(Number(voltage) || 0, -5, 5);
    var gMa = sampleGoldenCurrentMa(v);
    var iMa = gMa;

    if (sigId === 'dead_short_eos') {
      iMa = clamp(v / 0.18, -24, 24);
    } else if (sigId === 'resistive_leak_esd') {
      iMa = clamp(gMa + (v / 0.38), -24, 24);
    } else if (sigId === 'open_wirebond') {
      iMa = 0;
    } else if (sigId === 'shifted_knee_corrosion') {
      if (v < -1.2) iMa = -Math.min(18, (-v - 1.2) * 3.2);
      else if (v > 4.2) iMa = Math.min(18, (v - 4.2) * 3.5);
      else iMa = v * 0.015;
    } else if (sigId === 'soft_avalanche_breakdown') {
      if (v > 1.8) iMa = clamp(Math.pow(v - 1.8, 1.85) * 2.1, 0, 24);
      else if (v < -0.65) iMa = gMa;
      else iMa = v * 0.05;
    } else if (sigId === 'latchup_snapback') {
      if (v > 3.4) iMa = clamp(12 + (v - 3.4) * 7.5, 0, 24);
      else if (v < -0.65) iMa = gMa;
      else iMa = v * 0.006;
    } else if (sigId === 'intermittent_contact') {
      var chatter = Math.abs(Math.sin(v * 7.3)) > 0.35 ? 1 : 0.18;
      iMa = gMa * chatter;
    }

    var equivOhms = Math.abs(iMa) > 0.001 ? Math.round(Math.abs((v * 1000) / iMa)) : Infinity;
    return {
      voltage: Math.round(v * 100) / 100,
      currentMa: Math.round(iMa * 1000) / 1000,
      goldenMa: Math.round(gMa * 1000) / 1000,
      equivOhms: equivOhms
    };
  }

  function renderCurveTracer(container) {
    if (!container) return;
    var state = {
      sigId: 'resistive_leak_esd',
      probeV: 2.0,
      quizActive: false,
      quizTargetId: 'dead_short_eos',
      quizResult: null
    };

    var wrap = el('div');

    function getSig(id) {
      for (var i = 0; i < CURVE_SIGNATURES.length; i += 1) {
        if (CURVE_SIGNATURES[i].id === id) return CURVE_SIGNATURES[i];
      }
      return CURVE_SIGNATURES[0];
    }

    function draw() {
      wrap.replaceChildren();
      var activeId = state.quizActive ? state.quizTargetId : state.sigId;
      var sig = getSig(activeId);

      var ctrl = el('div', 'capm-finder-controls');
      var selLbl = el('label', 'precap-field');
      selLbl.appendChild(el('span', null, 'I–V Signature Profile'));
      var sel = document.createElement('select');
      sel.id = 'faCurveSigSelect';
      sel.disabled = state.quizActive;
      CURVE_SIGNATURES.forEach(function (s) {
        var op = document.createElement('option');
        op.value = s.id;
        op.textContent = s.name;
        if (s.id === activeId && !state.quizActive) op.selected = true;
        sel.appendChild(op);
      });
      sel.addEventListener('change', function () {
        state.sigId = sel.value;
        draw();
      });
      selLbl.appendChild(sel);
      ctrl.appendChild(selLbl);

      var vLbl = el('label', 'precap-field');
      vLbl.appendChild(el('span', null, 'DC Probe Sweep: ' + state.probeV.toFixed(1) + ' V'));
      var vSlider = document.createElement('input');
      vSlider.id = 'faCurveVoltSlider';
      vSlider.type = 'range';
      vSlider.min = '-5';
      vSlider.max = '5';
      vSlider.step = '0.2';
      vSlider.value = String(state.probeV);
      vSlider.addEventListener('input', function () {
        state.probeV = Number(vSlider.value) || 0;
        draw();
      });
      vLbl.appendChild(vSlider);
      ctrl.appendChild(vLbl);

      var qBtn = el('button', 'export-button', state.quizActive ? 'Exit Mystery Curve Quiz' : '🎲 Mystery Curve Quiz');
      qBtn.id = 'faCurveQuizBtn';
      qBtn.type = 'button';
      qBtn.addEventListener('click', function () {
        if (!state.quizActive) {
          var pool = CURVE_SIGNATURES.filter(function (s) { return s.id !== 'healthy_esd'; });
          state.quizTargetId = pool[Math.floor(Math.random() * pool.length)].id;
          state.quizActive = true;
          state.quizResult = null;
        } else {
          state.quizActive = false;
        }
        draw();
      });
      ctrl.appendChild(qBtn);
      wrap.appendChild(ctrl);

      // Oscilloscope SVG
      var card = el('div', 'dpam-visual-card');
      var W = 640, H = 250, padL = 52, padR = 24, padT = 18, padB = 30;
      var pW = W - padL - padR, pH = H - padT - padB;
      var toX = function (v) { return padL + ((v + 5) / 10) * pW; };
      var toY = function (mA) { return padT + ((24 - clamp(mA, -24, 24)) / 48) * pH; };

      var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'dpam-step-svg' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#070b14' }));

      // Grid lines
      [-4, -2, 0, 2, 4].forEach(function (gv) {
        var gx = toX(gv);
        svg.appendChild(svgEl('line', { x1: gx, y1: padT, x2: gx, y2: padT + pH, stroke: gv === 0 ? '#475569' : '#1e293b', 'stroke-width': gv === 0 ? 1.4 : 1 }));
        svg.appendChild(svgEl('text', { x: gx - 8, y: H - 10, fill: '#94a3b8', 'font-size': 10 }, gv + 'V'));
      });
      [-20, -10, 0, 10, 20].forEach(function (gm) {
        var gy = toY(gm);
        svg.appendChild(svgEl('line', { x1: padL, y1: gy, x2: padL + pW, y2: gy, stroke: gm === 0 ? '#475569' : '#1e293b', 'stroke-width': gm === 0 ? 1.4 : 1 }));
        svg.appendChild(svgEl('text', { x: 8, y: gy + 3, fill: '#94a3b8', 'font-size': 10 }, gm + 'mA'));
      });

      var gPts = [], fPts = [];
      for (var v = -5; v <= 5.01; v += 0.2) {
        var s = sampleIvCurve(activeId, v);
        gPts.push(toX(v).toFixed(1) + ',' + toY(s.goldenMa).toFixed(1));
        fPts.push(toX(v).toFixed(1) + ',' + toY(s.currentMa).toFixed(1));
      }
      svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#38bdf8', 'stroke-width': 2, 'stroke-dasharray': '5,4', points: gPts.join(' ') }));
      svg.appendChild(svgEl('polyline', { fill: 'none', stroke: activeId === 'healthy_esd' ? '#10b981' : '#f43f5e', 'stroke-width': 2.6, points: fPts.join(' ') }));

      var cur = sampleIvCurve(activeId, state.probeV);
      var px = toX(state.probeV), py = toY(cur.currentMa);
      svg.appendChild(svgEl('line', { x1: px, y1: padT, x2: px, y2: padT + pH, stroke: 'rgba(251, 191, 36, 0.45)', 'stroke-dasharray': '3,3' }));
      svg.appendChild(svgEl('circle', { cx: px, cy: py, r: 5, fill: '#fbbf24', stroke: '#070b14', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('text', { x: padL + 8, y: padT + 14, fill: '#38bdf8', 'font-size': 10.5, 'font-weight': 700 }, '--- Golden Reference   ___ Pin Under Test'));

      card.appendChild(svg);
      wrap.appendChild(card);

      var kpis = el('div', 'mlcc-kpi-strip');
      [
        { k: 'Probe Bias', v: cur.voltage.toFixed(1) + ' V' },
        { k: 'Failed Pin Current', v: cur.currentMa.toFixed(2) + ' mA' },
        { k: 'Golden Pin Current', v: cur.goldenMa.toFixed(2) + ' mA' },
        { k: 'Equiv. Impedance', v: cur.equivOhms === Infinity ? 'Open (>10 MΩ)' : (cur.equivOhms + ' Ω') }
      ].forEach(function (item) {
        var box = el('div', 'mlcc-kpi');
        box.appendChild(el('span', null, item.k));
        box.appendChild(el('strong', null, item.v));
        kpis.appendChild(box);
      });
      wrap.appendChild(kpis);

      if (state.quizActive) {
        var qBox = el('div', 'dpam-rationale-box is-marginal');
        qBox.appendChild(el('strong', null, 'Mystery Curve Challenge: Identify the failure mechanism from the trace above:'));
        var qBtns = el('div', 'tutorial-delta-filters');
        qBtns.style.marginTop = '8px';
        CURVE_SIGNATURES.filter(function (s) { return s.id !== 'healthy_esd'; }).forEach(function (opt) {
          var b = el('button', 'export-button', opt.name);
          b.type = 'button';
          b.addEventListener('click', function () {
            state.quizResult = opt.id === state.quizTargetId ? 'correct' : 'wrong';
            draw();
          });
          qBtns.appendChild(b);
        });
        qBox.appendChild(qBtns);
        if (state.quizResult) {
          var msg = state.quizResult === 'correct'
            ? ('✓ Correct! ' + sig.mechanism)
            : ('✕ Not quite — this trace is "' + sig.name + '". ' + sig.mechanism);
          qBox.appendChild(el('p', null, msg));
        }
        wrap.appendChild(qBox);
      } else {
        var info = el('div', 'dpam-rationale-box ' + (sig.id === 'healthy_esd' ? 'is-pass' : 'is-fail'));
        info.appendChild(el('strong', null, sig.name + ': '));
        info.appendChild(document.createTextNode(sig.summary + ' ' + sig.mechanism + ' Next step: ' + sig.nextStep));
        wrap.appendChild(info);
      }
    }

    draw();
    container.appendChild(wrap);
  }

  // =========================================================================
  // 2. C-SAM ACOUSTIC PHASE-INVERSION, SCAN MODES & MIL/JEDEC CRITERIA LAB
  // =========================================================================
  var CSAM_MATERIALS = [
    { name: 'DI Water Couplant', rho: 1.00, c: 1480, z: 1.5 },
    { name: 'Epoxy Mold Compound (EMC)', rho: 1.95, c: 3690, z: 7.2 },
    { name: 'Polyimide Passivation / Underfill', rho: 1.65, c: 2800, z: 4.6 },
    { name: 'Conductive Ag-Epoxy', rho: 3.60, c: 3190, z: 11.5 },
    { name: 'Silicon Die', rho: 2.33, c: 8430, z: 19.7 },
    { name: 'Sn63/Pb37 Solder', rho: 8.40, c: 3060, z: 25.7 },
    { name: 'Alumina Ceramic (Al2O3)', rho: 3.90, c: 9900, z: 38.6 },
    { name: 'Copper Leadframe / Paddle', rho: 8.96, c: 4660, z: 41.6 },
    { name: 'Au80/Sn20 Eutectic', rho: 14.50, c: 3450, z: 50.0 },
    { name: 'Air Gap / Delamination', rho: 0.0012, c: 343, z: 0.0004 }
  ];

  function computeAcousticReflection(z1, z2) {
    var a = Number(z1) || 1.5;
    var b = Number(z2) || 0.0004;
    var r = (b - a) / (b + a);
    var r2 = r * r;
    var lbl = r < -0.95
      ? '180° Phase-Inverted (~100% Reflection — Air / Delam)'
      : (r < 0
        ? '180° Phase-Inverted (Benign High-Z -> Low-Z Solid Drop)'
        : 'In-Phase Positive (Bonded Low-Z -> High-Z Interface)');
    return {
      r: Math.round(r * 1000) / 1000,
      pct: Math.round(Math.abs(r) * 1000) / 10,
      reflectedIntensityPct: Math.round(r2 * 1000) / 10,
      transmittedIntensityPct: Math.round((1 - r2) * 1000) / 10,
      phaseInverted: r < 0,
      isTotalAirBlock: r < -0.95,
      label: lbl
    };
  }

  function computeTransducerResolution(freqMhz) {
    var f = clamp(Number(freqMhz) || 30, 5, 300);
    var lambdaEmcUm = Math.round((3690 / (f * 1e6)) * 1e6);
    var lambdaSiUm = Math.round((8430 / (f * 1e6)) * 1e6);
    var axialResUm = Math.round(lambdaEmcUm * 0.5);
    var lateralSpotUm = Math.round(lambdaEmcUm * 1.8);
    var penMap = { 15: 8.0, 30: 4.5, 50: 2.5, 100: 1.0, 230: 0.35 };
    var maxPenetrationMm = penMap[f] !== undefined ? penMap[f] : Math.round((120 / f) * 100) / 100;
    var bestUse = f <= 20
      ? 'Thick QFP/PBGA/IGBT modules (>3 mm EMC); deep die-attach & paddle scans.'
      : (f <= 35
        ? 'Standard PEMs (SOIC, QFP, TSSOP, BGA); primary J-STD-020/035 workhorse.'
        : (f <= 60
          ? 'Thin QFNs, thin die-top interfaces, and fine leadframe fingers.'
          : (f <= 120
            ? 'Flip-chip C4 bumps, underfill voids, and thin-die backside scans.'
            : 'Ultra-thin wafer-level CSP, TSVs, and sub-20 µm micro-voids.')));
    return {
      freqMhz: f,
      wavelengthEmcUm: lambdaEmcUm,
      wavelengthSiUm: lambdaSiUm,
      axialResUm: axialResUm,
      lateralSpotUm: lateralSpotUm,
      maxPenetrationMm: maxPenetrationMm,
      bestUse: bestUse
    };
  }

  var CSAM_SCAN_MODES = [
    {
      id: 'a_scan',
      name: 'A-Scan (1D RF Waveform)',
      dimension: '1D (Amplitude vs. Time-of-Flight)',
      visualPalette: 'Bipolar RF oscilloscope trace (+ upward in-phase, - downward 180° inverted)',
      whatItShows: 'Raw acoustic echo train at a single (X, Y) spot. Measures exact depth (t = 2d/c) and proves whether a negative echo is a true air gap (R ≈ -1.0) vs. a benign high-Z-to-low-Z solid drop (e.g., Si -> Ag-Epoxy, R = -0.26).',
      specRole: 'Mandatory verification step in J-STD-035 & MIL-STD-883 TM 2030 before rejecting any red pixel.',
      artifactTrap: 'Never rely solely on a rectified C-Scan color without checking the A-Scan polarity.'
    },
    {
      id: 'c_scan',
      name: 'C-Scan (2D Gated Top-Down)',
      dimension: '2D (X–Y plane gated at one Z depth)',
      visualPalette: 'Phase-coded: White/Gray = +In-Phase bonded; Bright Red = -180° phase-inverted air delam; Black = shadowed',
      whatItShows: 'Maps lateral delamination percentage and geometry at a single interface (Die-Top, Leadframe, or Die-Attach) by isolating one time-of-flight gate.',
      specRole: 'Primary visual used to measure % delamination against J-STD-020 / J-STD-035 / TM 2030 area thresholds.',
      artifactTrap: 'An upper delamination reflects ~100% of energy, casting a black shadow on deeper C-Scan gates.'
    },
    {
      id: 'thru_scan',
      name: 'THRU-Scan / T-Scan (Through-Transmission)',
      dimension: '2D (X–Y total path attenuation)',
      visualPalette: 'Bright Gray/White = ultrasonic beam transmitted; Solid Black = total air blockage anywhere in stack',
      whatItShows: 'Separate transmitter (top) and receiver (bottom) transducers. Any air gap at ANY Z depth blocks transmission and appears solid black.',
      specRole: 'Confirms true air gaps vs. acoustic scattering, and detects stacked/shadowed defects hidden beneath upper delams.',
      artifactTrap: 'Gives zero depth (Z) information — must be paired with C-Scan or B-Scan to locate the failing layer.'
    },
    {
      id: 'b_scan',
      name: 'B-Scan / Q-BAM (Vertical X–Z Slice)',
      dimension: '2D (X lateral vs. Z depth cross-section)',
      visualPalette: 'Horizontal bright strata = flat interfaces; Red/White angled trails = propagating cracks; Dark cones = acoustic shadows',
      whatItShows: 'Non-destructive virtual cross-section along one X line. Reveals popcorn crack propagation angles from die-paddle corners to package exterior.',
      specRole: 'Verifies whether an internal crack intersects bond wires or exits the package body (automatic J-STD-020 FAIL).',
      artifactTrap: 'Steeply angled vertical cracks (>60°) reflect sound away from the transducer and appear as faint breaks.'
    },
    {
      id: 'bulk_flip',
      name: 'Bulk Mold & High-Freq Flip-Chip Scan',
      dimension: '2D / 3D Multi-Gate (50–230 MHz)',
      visualPalette: 'High-contrast grayscale/polarity map resolving 15–50 µm C4 solder bumps and underfill voids',
      whatItShows: 'Inspects mold compound bulk for filler settling/voids, or scans through thinned Silicon backside (c = 8,430 m/s) to image C4 bump fatigue and underfill voids.',
      specRole: 'Used in flip-chip BGA qualification and MIL-STD-883 TM 2030 fine-pitch die-attach void mapping.',
      artifactTrap: 'High-frequency (>100 MHz) beams attenuate rapidly in filled EMC; flip-chip must be scanned from the Silicon backside.'
    }
  ];

  var CSAM_SCENARIOS = [
    {
      id: 'healthy_pem',
      title: '1. Healthy PEM Package (Zero Delamination)',
      gate: 'die_top',
      defaultGatePct: 42,
      echoes: [
        { t: 0.12, lbl: 'Water->EMC', r: 0.65 },
        { t: 0.42, lbl: 'EMC->Si Die', r: 0.46 },
        { t: 0.68, lbl: 'Si->Ag-Epoxy', r: -0.26 },
        { t: 0.86, lbl: 'Ag-Epoxy->Cu', r: 0.57 }
      ],
      presetMetrics: { dieTopDelamPct: 0, dieAttachVoidPct: 3, maxSingleVoidPct: 2, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: false },
      visualHint: 'C-Scan shows uniform bright gray/white (+0.46) across die and paddle; THRU-Scan is uniformly bright gray.',
      diagnosis: 'All primary bond interfaces show clean acoustic impedance transitions. Note: Si->Ag-Epoxy (-0.26) is a benign negative solid-to-solid drop, NOT an air void.'
    },
    {
      id: 'die_top_delam',
      title: '2. Die-Top EMC Delamination (J-STD-035 Failure)',
      gate: 'die_top',
      defaultGatePct: 42,
      echoes: [
        { t: 0.12, lbl: 'Water->EMC', r: 0.65 },
        { t: 0.42, lbl: 'EMC->Air Gap!', r: -1.00 },
        { t: 0.68, lbl: 'Shadowed', r: 0.05 },
        { t: 0.86, lbl: 'Shadowed', r: 0.04 }
      ],
      presetMetrics: { dieTopDelamPct: 42, dieAttachVoidPct: 5, maxSingleVoidPct: 3, leadfingerDelamPct: 10, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: true },
      visualHint: 'C-Scan gated at die-top shows bright RED phase-inverted patch over active die; deeper gates fall into black shadow.',
      diagnosis: 'R = -1.00 (100% reflection, 180° phase inversion) at EMC->Die interface! Air gap blocks ultrasound from reaching deeper layers and shears wire bonds.'
    },
    {
      id: 'die_attach_void',
      title: '3. Die-Attach Voiding / Epoxy Separation',
      gate: 'die_attach',
      defaultGatePct: 68,
      echoes: [
        { t: 0.12, lbl: 'Water->EMC', r: 0.65 },
        { t: 0.42, lbl: 'EMC->Si Die', r: 0.46 },
        { t: 0.68, lbl: 'Si->Void!', r: -1.00 },
        { t: 0.86, lbl: 'Shadowed', r: 0.08 }
      ],
      presetMetrics: { dieTopDelamPct: 0, dieAttachVoidPct: 38, maxSingleVoidPct: 22, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: false },
      visualHint: 'Die-top C-Scan is clean gray; die-attach C-Scan gate (68%) reveals bright RED void islands; THRU-Scan confirms black shadow.',
      diagnosis: 'Die-top interface is bonded (+0.46), but Si->Die-Attach flips to R = -1.00 (air void), causing localized hot-spotting and thermal runaway.'
    },
    {
      id: 'paddle_popcorn_crack',
      title: '4. MSL Popcorn Crack Beneath Cu Paddle (Backside Scan)',
      gate: 'paddle',
      defaultGatePct: 86,
      echoes: [
        { t: 0.12, lbl: 'Water->EMC', r: 0.65 },
        { t: 0.42, lbl: 'EMC->Si Die', r: 0.46 },
        { t: 0.68, lbl: 'Si->Ag-Epoxy', r: -0.26 },
        { t: 0.86, lbl: 'Paddle->Crack!', r: -0.99 }
      ],
      presetMetrics: { dieTopDelamPct: 0, dieAttachVoidPct: 6, maxSingleVoidPct: 4, leadfingerDelamPct: 15, paddleDelamPct: 75, hasBodyCrack: true, touchesWireBond: false },
      visualHint: 'B-Scan reveals angled crack trail radiating from Cu paddle edge toward package exterior; backside C-Scan shows red paddle delam.',
      diagnosis: 'Trapped moisture vaporized at 260 °C reflow, delaminating the Cu paddle (R = -0.99) and driving a popcorn crack to the exterior.'
    },
    {
      id: 'leadfinger_delam',
      title: '5. Leadfinger Moisture Ingress Path (J-STD-020)',
      gate: 'die_top',
      defaultGatePct: 42,
      echoes: [
        { t: 0.12, lbl: 'Water->EMC', r: 0.65 },
        { t: 0.42, lbl: 'EMC->Lead Air', r: -0.98 },
        { t: 0.68, lbl: 'Si->Ag-Epoxy', r: -0.26 },
        { t: 0.86, lbl: 'Ag-Epoxy->Cu', r: 0.57 }
      ],
      presetMetrics: { dieTopDelamPct: 0, dieAttachVoidPct: 4, maxSingleVoidPct: 2, leadfingerDelamPct: 68, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: false },
      visualHint: 'C-Scan at leadframe plane shows red delamination fingers creeping >50% inward from package edge toward stitch bonds.',
      diagnosis: 'Perimeter leadfingers show -0.98 phase inversion creating a capillary moisture path straight to wire-bond stitches (J-STD-020 FAIL).'
    },
    {
      id: 'edge_effect_artifact',
      title: '6. Die-Edge Acoustic Scattering (Benign Artifact)',
      gate: 'die_top',
      defaultGatePct: 42,
      echoes: [
        { t: 0.12, lbl: 'Water->EMC', r: 0.65 },
        { t: 0.42, lbl: 'EMC->Si (Scatter)', r: 0.31 },
        { t: 0.68, lbl: 'Si->Ag-Epoxy', r: -0.26 },
        { t: 0.86, lbl: 'Ag-Epoxy->Cu', r: 0.57 }
      ],
      presetMetrics: { dieTopDelamPct: 0, dieAttachVoidPct: 2, maxSingleVoidPct: 2, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: false },
      visualHint: 'C-Scan shows a thin dark gray ring at the die perimeter, NOT bright red; A-Scan stays positive (+0.31) and THRU-Scan remains gray.',
      diagnosis: 'Weakened amplitude (+0.31) at vertical die edge without 180° phase inversion is beam scattering, NOT delamination — do not false-reject.'
    },
    {
      id: 'flip_chip_underfill',
      title: '7. Flip-Chip Underfill Void & C4 Bump Delam (100 MHz)',
      gate: 'die_attach',
      defaultGatePct: 68,
      echoes: [
        { t: 0.12, lbl: 'Water->Si Back', r: 0.86 },
        { t: 0.42, lbl: 'Si->Underfill', r: -0.62 },
        { t: 0.68, lbl: 'Si->C4 Void!', r: -1.00 },
        { t: 0.86, lbl: 'Shadowed', r: 0.06 }
      ],
      presetMetrics: { dieTopDelamPct: 0, dieAttachVoidPct: 18, maxSingleVoidPct: 14, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: true },
      visualHint: '100 MHz backside scan resolves C4 bump array; red underfill void bridges adjacent bumps causing solder extrusion during reflow.',
      diagnosis: 'Backside flip-chip scan at 100 MHz detects -1.00 underfill air void spanning C4 solder bumps; drives electromigration & solder bridging.'
    },
    {
      id: 'stacked_shadow_trap',
      title: '8. Stacked Dual-Plane Delam (C-Scan Shadow Trap)',
      gate: 'die_attach',
      defaultGatePct: 68,
      echoes: [
        { t: 0.12, lbl: 'Water->EMC', r: 0.65 },
        { t: 0.42, lbl: 'EMC->Air Gap!', r: -1.00 },
        { t: 0.68, lbl: 'Shadowed', r: 0.04 },
        { t: 0.86, lbl: 'Shadowed', r: 0.03 }
      ],
      presetMetrics: { dieTopDelamPct: 35, dieAttachVoidPct: 40, maxSingleVoidPct: 25, leadfingerDelamPct: 0, paddleDelamPct: 0, hasBodyCrack: false, touchesWireBond: true },
      visualHint: 'At die-attach gate (68%), C-Scan looks black/empty underneath the die-top delam — switch to THRU-Scan or flip package for backside scan.',
      diagnosis: 'Upper EMC->Die delamination blocks 100% of ultrasound, masking the deeper die-attach void in top-side C-Scan. Always inspect from both sides + THRU-Scan.'
    }
  ];

  var CSAM_CRITERIA_MATRIX = [
    {
      zone: 'Active Die Top Surface & Passivation',
      visualSignature: 'Bright red phase-inverted patch (R ≈ -1.0) on die surface in C-Scan; black shadow in THRU-Scan.',
      jedecCriteria: 'FAIL if > 0% delamination on active die surface or wire-bond pads (J-STD-020 §5.2, J-STD-035).',
      milSpaceCriteria: 'FAIL if > 0% delamination anywhere on active die face or bond pads (NASA PEM-INST-001).',
      physicsAndVerification: 'Shear stress during thermal cycling lifts Al/Au ball bonds. Verify A-Scan polarity (-1.0) to rule out edge scatter.'
    },
    {
      zone: 'Wire-Bond Stitch / Ball-Bond Region',
      visualSignature: 'Red phase-inverted halo around bond pads or leadframe stitch fingers at wire-plane gate.',
      jedecCriteria: 'FAIL if any delamination intersects bond wires, ball bonds, or stitch bonds (J-STD-020 §5.2).',
      milSpaceCriteria: 'FAIL (0% tolerance). Triggers immediate DPA cross-section & wire-pull audit (TM 2011).',
      physicsAndVerification: 'Delaminated mold compound drags wire loops during ΔT expansion, causing heel cracks & intermittent opens.'
    },
    {
      zone: 'Die-Attach Interface (Epoxy / Eutectic)',
      visualSignature: 'Red void islands at Si->Attach gate (C-Scan) + solid black spot in THRU-Scan.',
      jedecCriteria: 'J-STD-020 / TM 2030 Class B: FAIL if total void > 50% or single void > 25% (Warn > 25% total / > 15% single).',
      milSpaceCriteria: 'MIL-STD-883 TM 2030 Class S/K & EEE-INST-002: FAIL if total void > 25% or single void > 10% (or >15% corner void).',
      physicsAndVerification: 'Note: Si (19.7) -> Ag-Epoxy (11.5) is naturally R = -0.26; only R < -0.90 is a true void.'
    },
    {
      zone: 'Leadframe / Leadfinger Interface',
      visualSignature: 'Red fingers creeping inward from package perimeter along Cu leadframes.',
      jedecCriteria: 'FAIL if delamination > 50% of leadfinger length from package exterior toward stitch (J-STD-020 §5.2).',
      milSpaceCriteria: 'FAIL if delamination > 25% of leadfinger length (NASA PEM-INST-001 moisture ingress barrier).',
      physicsAndVerification: 'Creates capillary path for Cl⁻/Br⁻ ions and moisture straight to wire-bond stitches.'
    },
    {
      zone: 'Backside Die Paddle / Exposed Pad',
      visualSignature: 'Red paddle-to-EMC separation in backside C-Scan; angled crack trail in B-Scan.',
      jedecCriteria: 'FAIL if > 50% paddle delamination OR any crack extends from paddle to package exterior (J-STD-020).',
      milSpaceCriteria: 'FAIL if > 25% paddle delamination OR any internal crack initiation at paddle corner.',
      physicsAndVerification: 'Requires backside scan (top-side scan is shadowed by Cu paddle Z = 41.6 MRayl & die).'
    },
    {
      zone: 'Mold Compound Body / Popcorn Crack',
      visualSignature: 'Diagonal red/white echo trail in B-Scan; linear black discontinuity in THRU-Scan.',
      jedecCriteria: 'FAIL if any crack intersects bond wires, die edge, or reaches package exterior (0% tolerance).',
      milSpaceCriteria: 'FAIL if ANY internal or external package crack is detected (0% tolerance).',
      physicsAndVerification: 'Use B-Scan (Q-BAM) to trace crack depth and angle; confirm with cross-section DPA if ambiguous.'
    },
    {
      zone: 'Flip-Chip Underfill / C4 Bump Array',
      visualSignature: '100–230 MHz backside scan through Si shows red void bridging C4 solder bumps.',
      jedecCriteria: 'FAIL if underfill void bridges ≥2 adjacent C4 bumps or shows >5% corner delamination (J-STD-020).',
      milSpaceCriteria: 'FAIL if any void contacts a C4 bump or >0% underfill fillet crack at die edge.',
      physicsAndVerification: 'Voided C4 bumps extrude molten solder into the air cavity during reflow, causing shorts.'
    }
  ];

  function evaluateCsamCriteria(input) {
    var d = input || {};
    var isMil = d.specTier === 'mil_space';
    var specLabel = isMil
      ? 'MIL-STD-883 TM 2030 / NASA PEM-INST-001 & EEE-INST-002 (Space / Hi-Rel)'
      : 'IPC/JEDEC J-STD-020 & J-STD-035 (Commercial / Industrial PEM)';
    var dieTop = Number(d.dieTopDelamPct) || 0;
    var daTotal = Number(d.dieAttachVoidPct) || 0;
    var daSingle = Number(d.maxSingleVoidPct) || 0;
    var leadPct = Number(d.leadfingerDelamPct) || 0;
    var paddlePct = Number(d.paddleDelamPct) || 0;
    var hasCrack = Boolean(d.hasBodyCrack);
    var touchesBond = Boolean(d.touchesWireBond);

    var failures = [];
    var warnings = [];

    if (dieTop > 0) {
      failures.push('Active Die-Top Delamination (' + dieTop + '% > 0% max): Zero active die-surface delamination permitted (J-STD-020 §5.2 / NASA PEM-INST-001).');
    }
    if (touchesBond) {
      failures.push('Wire-Bond / C4 Bump Intersection: Delamination contacts bond pads, ball/stitch bonds, or C4 bumps (0% tolerance).');
    }
    if (hasCrack) {
      failures.push('Internal / Popcorn Package Crack: Any internal crack intersecting die/wires or reaching exterior is an automatic FAIL (J-STD-020 / TM 2030).');
    }

    var daFailTotal = isMil ? 25 : 50;
    var daWarnTotal = isMil ? 15 : 25;
    var daFailSingle = isMil ? 10 : 25;
    var daWarnSingle = isMil ? 7 : 15;
    if (daTotal > daFailTotal || daSingle > daFailSingle) {
      failures.push('Die-Attach Voiding/Delam (' + daTotal + '% total, ' + daSingle + '% max single): Exceeds ' + (isMil ? 'MIL/NASA limit (≤25% total, ≤10% single)' : 'JEDEC/TM 2030 limit (≤50% total, ≤25% single)') + '.');
    } else if (daTotal > daWarnTotal || daSingle > daWarnSingle) {
      warnings.push('Marginal Die-Attach Voiding (' + daTotal + '% total, ' + daSingle + '% single): Approaching threshold; verify thermal dissipation & corner cantilevering.');
    }

    var leadFail = isMil ? 25 : 50;
    var leadWarn = isMil ? 10 : 30;
    if (leadPct > leadFail) {
      failures.push('Leadfinger Delamination (' + leadPct + '% > ' + leadFail + '% max): Excessive moisture ingress path along leadframe toward stitch bonds.');
    } else if (leadPct > leadWarn) {
      warnings.push('Leadfinger Delamination (' + leadPct + '%): Monitor moisture sensitivity level (MSL) bake & reflow profile.');
    }

    var padFail = isMil ? 25 : 50;
    var padWarn = isMil ? 10 : 25;
    if (paddlePct > padFail) {
      failures.push('Backside Paddle Delamination (' + paddlePct + '% > ' + padFail + '% max): High risk of popcorn cracking during reflow.');
    } else if (paddlePct > padWarn) {
      warnings.push('Backside Paddle Delamination (' + paddlePct + '%): Verify with B-Scan for corner crack initiation.');
    }

    var verdict = failures.length ? 'FAIL' : (warnings.length ? 'WARNING' : 'PASS');
    var recommendation = verdict === 'FAIL'
      ? 'REJECT LOT / QUARANTINE: Confirm phase inversion (-1.0) on A-Scan & THRU-Scan, then perform DPA cross-section (MIL-STD-883 TM 2018 / IPC-TM-650) on worst unit.'
      : (verdict === 'WARNING'
        ? 'CONDITIONAL / MRB REVIEW: Perform THRU-Scan + B-Scan at marginal regions and verify thermal/electrical performance before disposition.'
        : 'ACCEPTABLE ACOUSTIC INTEGRITY: Meets ' + specLabel + ' ultrasonic inspection thresholds.');

    return {
      verdict: verdict,
      specLabel: specLabel,
      failures: failures,
      warnings: warnings,
      recommendation: recommendation
    };
  }

  function renderCsamLab(container) {
    if (!container) return;
    var state = {
      scId: 'die_top_delam',
      scanMode: 'c_scan',
      gatePct: 42,
      z1Idx: 1, // EMC
      z2Idx: 9, // Air Gap
      freqMhz: 30,
      evalInput: {
        specTier: 'jedec_pem',
        dieTopDelamPct: 42,
        dieAttachVoidPct: 5,
        maxSingleVoidPct: 3,
        leadfingerDelamPct: 10,
        paddleDelamPct: 0,
        hasBodyCrack: false,
        touchesWireBond: true
      }
    };
    var wrap = el('div');

    function syncScenarioMetrics(sc) {
      if (sc && sc.presetMetrics) {
        Object.keys(sc.presetMetrics).forEach(function (k) {
          state.evalInput[k] = sc.presetMetrics[k];
        });
      }
    }

    function draw() {
      wrap.replaceChildren();
      var sc = CSAM_SCENARIOS[0];
      for (var i = 0; i < CSAM_SCENARIOS.length; i += 1) {
        if (CSAM_SCENARIOS[i].id === state.scId) { sc = CSAM_SCENARIOS[i]; break; }
      }

      // SECTION A: SCIENCE OF C-SAM & INTERACTIVE IMPEDANCE / TRANSDUCER LAB
      var sciHdr = el('h3', null, '1. Science of C-SAM Acoustic Imaging & Impedance Physics');
      wrap.appendChild(sciHdr);

      var sciBox = el('div', 'dpam-rationale-box is-pass');
      sciBox.appendChild(el('strong', null, 'How C-SAM Works (Pulse-Echo & Through-Transmission): '));
      sciBox.appendChild(document.createTextNode(
        'A piezoelectric transducer emits 15–230 MHz ultrasonic pulses through a Deionized (DI) Water couplant (air blocks ultrasound, so immersion is mandatory). ' +
        'At every internal boundary between two materials of acoustic impedance Z = ρ·c (MRayl), a fraction R = (Z₂ − Z₁) / (Z₂ + Z₁) reflects back to the transducer while transmitted intensity Tᵢ = 1 − R² continues deeper. ' +
        'Key Physics Rule: When ultrasound hits a lower-impedance layer (Z₂ < Z₁), R is negative and the RF echo flips 180° in phase. ' +
        'Because Air has Z ≈ 0.0004 MRayl, ANY solid-to-air delamination yields R ≈ −1.00 (~100% reflection, complete 180° phase inversion, zero transmission into deeper layers). ' +
        'Crucial Trap: Solid-to-lower-Z solid (e.g., Si 19.7 → Ag-Epoxy 11.5) gives a benign R = −0.26 negative echo with 93% transmission — always check amplitude and THRU-Scan!'
      ));
      wrap.appendChild(sciBox);

      var physCtrl = el('div', 'capm-finder-controls');
      var z1Lbl = el('label', 'precap-field');
      z1Lbl.appendChild(el('span', null, 'Medium 1 (Incident Z₁)'));
      var z1Sel = document.createElement('select');
      z1Sel.id = 'faCsamZ1Select';
      CSAM_MATERIALS.forEach(function (m, idx) {
        var op = document.createElement('option');
        op.value = String(idx);
        op.textContent = m.name + ' (Z=' + m.z + ')';
        if (idx === state.z1Idx) op.selected = true;
        z1Sel.appendChild(op);
      });
      z1Sel.addEventListener('change', function () { state.z1Idx = Number(z1Sel.value); draw(); });
      z1Lbl.appendChild(z1Sel);
      physCtrl.appendChild(z1Lbl);

      var z2Lbl = el('label', 'precap-field');
      z2Lbl.appendChild(el('span', null, 'Medium 2 (Target Z₂)'));
      var z2Sel = document.createElement('select');
      z2Sel.id = 'faCsamZ2Select';
      CSAM_MATERIALS.forEach(function (m, idx) {
        var op = document.createElement('option');
        op.value = String(idx);
        op.textContent = m.name + ' (Z=' + m.z + ')';
        if (idx === state.z2Idx) op.selected = true;
        z2Sel.appendChild(op);
      });
      z2Sel.addEventListener('change', function () { state.z2Idx = Number(z2Sel.value); draw(); });
      z2Lbl.appendChild(z2Sel);
      physCtrl.appendChild(z2Lbl);

      var fLbl = el('label', 'precap-field');
      fLbl.appendChild(el('span', null, 'Transducer Frequency (MHz)'));
      var fSel = document.createElement('select');
      fSel.id = 'faCsamFreqSelect';
      [15, 30, 50, 100, 230].forEach(function (fv) {
        var op = document.createElement('option');
        op.value = String(fv);
        op.textContent = fv + ' MHz';
        if (fv === state.freqMhz) op.selected = true;
        fSel.appendChild(op);
      });
      fSel.addEventListener('change', function () { state.freqMhz = Number(fSel.value); draw(); });
      fLbl.appendChild(fSel);
      physCtrl.appendChild(fLbl);
      wrap.appendChild(physCtrl);

      var m1 = CSAM_MATERIALS[state.z1Idx] || CSAM_MATERIALS[1];
      var m2 = CSAM_MATERIALS[state.z2Idx] || CSAM_MATERIALS[9];
      var ref = computeAcousticReflection(m1.z, m2.z);
      var resInfo = computeTransducerResolution(state.freqMhz);

      var kpiRow = el('div', 'dpam-kpi-grid');
      [
        ['Reflection Coeff (R)', (ref.r >= 0 ? '+' : '') + ref.r.toFixed(3)],
        ['Reflected Energy (R²)', ref.reflectedIntensityPct + '%'],
        ['Transmitted Energy (Tᵢ)', ref.transmittedIntensityPct + '%'],
        ['Phase Polarity', ref.isTotalAirBlock ? '180° Inverted (AIR DELAM)' : (ref.phaseInverted ? '180° Inverted (Solid Drop)' : 'In-Phase (+)')],
        ['λ in EMC / Axial Res', resInfo.wavelengthEmcUm + ' µm / ' + resInfo.axialResUm + ' µm'],
        ['Max EMC Penetration', resInfo.maxPenetrationMm + ' mm (' + resInfo.freqMhz + ' MHz)']
      ].forEach(function (item) {
        var k = el('div', 'dpam-kpi-card');
        k.appendChild(el('div', 'dpam-kpi-label', item[0]));
        k.appendChild(el('div', 'dpam-kpi-val', item[1]));
        kpiRow.appendChild(k);
      });
      wrap.appendChild(kpiRow);

      var freqNote = el('p', 'dpam-field-hint', 'Transducer Selection (' + resInfo.freqMhz + ' MHz, spot ~' + resInfo.lateralSpotUm + ' µm): ' + resInfo.bestUse);
      wrap.appendChild(freqNote);

      // SECTION B: MULTI-MODE ACOUSTIC VISUAL SIMULATOR
      var simHdr = el('h3', null, '2. Interactive Acoustic Visual Simulator (Cross-Section + A-Scan + 2D Scan)');
      simHdr.style.marginTop = '12px';
      wrap.appendChild(simHdr);

      var ctrl = el('div', 'capm-finder-controls');
      var sLbl = el('label', 'precap-field');
      sLbl.appendChild(el('span', null, 'Defect Scenario'));
      var sel = document.createElement('select');
      sel.id = 'faCsamScenarioSelect';
      CSAM_SCENARIOS.forEach(function (x) {
        var op = document.createElement('option');
        op.value = x.id; op.textContent = x.title;
        if (x.id === sc.id) op.selected = true;
        sel.appendChild(op);
      });
      sel.addEventListener('change', function () {
        state.scId = sel.value;
        for (var j = 0; j < CSAM_SCENARIOS.length; j += 1) {
          if (CSAM_SCENARIOS[j].id === state.scId) {
            state.gatePct = CSAM_SCENARIOS[j].defaultGatePct || 42;
            syncScenarioMetrics(CSAM_SCENARIOS[j]);
            break;
          }
        }
        draw();
      });
      sLbl.appendChild(sel);
      ctrl.appendChild(sLbl);

      var mLbl = el('label', 'precap-field');
      mLbl.appendChild(el('span', null, '2D Visual Mode'));
      var mSel = document.createElement('select');
      mSel.id = 'faCsamModeSelect';
      [
        ['c_scan', 'C-Scan (Phase-Coded Top-Down)'],
        ['thru_scan', 'THRU-Scan (Transmission Shadow)'],
        ['b_scan', 'B-Scan (Vertical X–Z Slice)']
      ].forEach(function (opt) {
        var op = document.createElement('option');
        op.value = opt[0]; op.textContent = opt[1];
        if (opt[0] === state.scanMode) op.selected = true;
        mSel.appendChild(op);
      });
      mSel.addEventListener('change', function () { state.scanMode = mSel.value; draw(); });
      mLbl.appendChild(mSel);
      ctrl.appendChild(mLbl);

      var gLbl = el('label', 'precap-field');
      gLbl.appendChild(el('span', null, 'Time-Gate Depth: ' + state.gatePct + '%'));
      var gSl = document.createElement('input');
      gSl.id = 'faCsamGateSlider';
      gSl.type = 'range';
      gSl.min = '10'; gSl.max = '92'; gSl.value = String(state.gatePct);
      gSl.addEventListener('input', function () {
        state.gatePct = Number(gSl.value) || 42;
        draw();
      });
      gLbl.appendChild(gSl);
      ctrl.appendChild(gLbl);
      wrap.appendChild(ctrl);

      // Triple-Pane SVG: Left Cross-Section + Middle A-Scan + Right 2D C/THRU/B-Scan
      var card = el('div', 'dpam-visual-card');
      var W = 760, H = 266;
      var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'dpam-step-svg' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#070b14' }));

      // Pane 1: Cross-Section (x=14..210)
      svg.appendChild(svgEl('text', { x: 16, y: 18, fill: '#94a3b8', 'font-size': 10, 'font-weight': 700 }, '1. STACK & TIME GATE'));
      svg.appendChild(svgEl('rect', { x: 18, y: 32, width: 184, height: 170, rx: 4, fill: '#1e293b', stroke: '#475569' }));
      // Leadfingers
      svg.appendChild(svgEl('rect', { x: 18, y: 112, width: 32, height: 8, fill: '#d97706' }));
      svg.appendChild(svgEl('rect', { x: 170, y: 112, width: 32, height: 8, fill: '#d97706' }));
      // Die + Attach + Paddle
      svg.appendChild(svgEl('rect', { x: 58, y: 92, width: 104, height: 34, fill: '#1d4ed8', stroke: '#93c5fd' }));
      svg.appendChild(svgEl('text', { x: 86, y: 113, fill: '#e0f2fe', 'font-size': 9.5 }, 'Silicon Die'));
      svg.appendChild(svgEl('rect', { x: 54, y: 126, width: 112, height: 12, fill: '#64748b' }));
      svg.appendChild(svgEl('rect', { x: 40, y: 138, width: 140, height: 18, fill: '#b45309' }));
      svg.appendChild(svgEl('text', { x: 85, y: 150, fill: '#fef3c7', 'font-size': 9 }, 'Cu Paddle'));

      // Defect overlays on cross-section
      if (sc.id === 'die_top_delam' || sc.id === 'stacked_shadow_trap') {
        svg.appendChild(svgEl('rect', { x: 58, y: 87, width: 104, height: 5, fill: '#ef4444' }));
      }
      if (sc.id === 'die_attach_void' || sc.id === 'stacked_shadow_trap' || sc.id === 'flip_chip_underfill') {
        svg.appendChild(svgEl('rect', { x: 74, y: 126, width: 64, height: 8, fill: '#ef4444' }));
      }
      if (sc.id === 'paddle_popcorn_crack') {
        svg.appendChild(svgEl('rect', { x: 40, y: 156, width: 140, height: 5, fill: '#ef4444' }));
        svg.appendChild(svgEl('line', { x1: 180, y1: 158, x2: 202, y2: 186, stroke: '#ef4444', 'stroke-width': 3 }));
      }
      if (sc.id === 'leadfinger_delam') {
        svg.appendChild(svgEl('rect', { x: 18, y: 109, width: 32, height: 4, fill: '#ef4444' }));
        svg.appendChild(svgEl('rect', { x: 170, y: 109, width: 32, height: 4, fill: '#ef4444' }));
      }

      var gateY = 32 + (state.gatePct / 100) * 170;
      svg.appendChild(svgEl('line', { x1: 12, y1: gateY, x2: 206, y2: gateY, stroke: '#fbbf24', 'stroke-width': 2, 'stroke-dasharray': '4,3' }));
      svg.appendChild(svgEl('text', { x: 18, y: 218, fill: '#cbd5e1', 'font-size': 9 }, 'DI Water (Z=1.5) -> EMC (Z=7.2)'));
      svg.appendChild(svgEl('text', { x: 18, y: 232, fill: '#fbbf24', 'font-size': 9 }, 'Gate Z = ' + state.gatePct + '%'));

      // Pane 2: RF A-Scan Waveform (x=222..474)
      var ax0 = 222, aw = 248, ayMid = 128;
      svg.appendChild(svgEl('text', { x: ax0, y: 18, fill: '#94a3b8', 'font-size': 10, 'font-weight': 700 }, '2. RF A-SCAN (+ IN / - INVERTED)'));
      svg.appendChild(svgEl('rect', { x: ax0, y: 28, width: aw, height: 196, rx: 4, fill: '#0b1220', stroke: '#334155' }));
      svg.appendChild(svgEl('line', { x1: ax0, y1: ayMid, x2: ax0 + aw, y2: ayMid, stroke: '#475569', 'stroke-width': 1.1 }));

      var gateX = ax0 + (state.gatePct / 100) * aw;
      svg.appendChild(svgEl('line', { x1: gateX, y1: 30, x2: gateX, y2: 222, stroke: '#fbbf24', 'stroke-width': 1.5, 'stroke-dasharray': '4,3' }));

      var wPts = [ax0 + ',' + ayMid];
      sc.echoes.forEach(function (ec) {
        var ex = ax0 + ec.t * aw;
        var amp = -ec.r * 72;
        wPts.push((ex - 9).toFixed(1) + ',' + ayMid);
        wPts.push((ex - 4).toFixed(1) + ',' + (ayMid + amp * 0.45).toFixed(1));
        wPts.push(ex.toFixed(1) + ',' + (ayMid + amp).toFixed(1));
        wPts.push((ex + 4).toFixed(1) + ',' + (ayMid - amp * 0.35).toFixed(1));
        wPts.push((ex + 9).toFixed(1) + ',' + ayMid);

        var isInv = ec.r < -0.5;
        svg.appendChild(svgEl('text', { x: Math.max(ax0 + 4, ex - 22), y: isInv ? 214 : 42, fill: isInv ? '#f87171' : '#34d399', 'font-size': 8.5, 'font-weight': 700 }, ec.lbl + ' (' + ec.r.toFixed(2) + ')'));
      });
      wPts.push((ax0 + aw) + ',' + ayMid);
      svg.appendChild(svgEl('polyline', { fill: 'none', stroke: '#38bdf8', 'stroke-width': 2.1, points: wPts.join(' ') }));

      // Pane 3: Dynamic 2D Visual (C-Scan / THRU-Scan / B-Scan) (x=486..748)
      var vx0 = 486, vw = 258, vy0 = 28, vh = 196;
      var modeTitle = state.scanMode === 'thru_scan'
        ? '3. THRU-SCAN (SHADOW)'
        : (state.scanMode === 'b_scan' ? '3. B-SCAN (X–Z SLICE)' : '3. C-SCAN (GATED MAP)');
      svg.appendChild(svgEl('text', { x: vx0, y: 18, fill: '#94a3b8', 'font-size': 10, 'font-weight': 700 }, modeTitle));
      svg.appendChild(svgEl('rect', { x: vx0, y: vy0, width: vw, height: vh, rx: 4, fill: '#0b1220', stroke: '#334155' }));

      if (state.scanMode === 'b_scan') {
        // Vertical X-Z virtual slice
        svg.appendChild(svgEl('line', { x1: vx0 + 14, y1: vy0 + 26, x2: vx0 + vw - 14, y2: vy0 + 26, stroke: '#cbd5e1', 'stroke-width': 2 }));
        svg.appendChild(svgEl('text', { x: vx0 + 16, y: vy0 + 21, fill: '#94a3b8', 'font-size': 8.5 }, 'Top Mold Surface'));
        var dieTopColor = (sc.id === 'die_top_delam' || sc.id === 'stacked_shadow_trap') ? '#ef4444' : '#e2e8f0';
        svg.appendChild(svgEl('line', { x1: vx0 + 62, y1: vy0 + 78, x2: vx0 + vw - 62, y2: vy0 + 78, stroke: dieTopColor, 'stroke-width': 3.5 }));
        if (sc.id === 'leadfinger_delam') {
          svg.appendChild(svgEl('line', { x1: vx0 + 14, y1: vy0 + 96, x2: vx0 + 54, y2: vy0 + 96, stroke: '#ef4444', 'stroke-width': 3.5 }));
          svg.appendChild(svgEl('line', { x1: vx0 + vw - 54, y1: vy0 + 96, x2: vx0 + vw - 14, y2: vy0 + 96, stroke: '#ef4444', 'stroke-width': 3.5 }));
        }
        var attachColor = (sc.id === 'die_attach_void' || sc.id === 'flip_chip_underfill') ? '#ef4444' : '#94a3b8';
        svg.appendChild(svgEl('line', { x1: vx0 + 68, y1: vy0 + 122, x2: vx0 + vw - 68, y2: vy0 + 122, stroke: attachColor, 'stroke-width': 3 }));
        if (sc.id === 'die_top_delam' || sc.id === 'stacked_shadow_trap') {
          svg.appendChild(svgEl('rect', { x: vx0 + 62, y: vy0 + 82, width: vw - 124, height: 102, fill: '#020617', opacity: '0.88' }));
          svg.appendChild(svgEl('text', { x: vx0 + 82, y: vy0 + 145, fill: '#64748b', 'font-size': 9 }, 'ACOUSTIC SHADOW'));
        }
        if (sc.id === 'paddle_popcorn_crack') {
          svg.appendChild(svgEl('line', { x1: vx0 + 48, y1: vy0 + 150, x2: vx0 + vw - 48, y2: vy0 + 150, stroke: '#ef4444', 'stroke-width': 3.5 }));
          svg.appendChild(svgEl('line', { x1: vx0 + vw - 48, y1: vy0 + 150, x2: vx0 + vw - 14, y2: vy0 + 184, stroke: '#ef4444', 'stroke-width': 3 }));
          svg.appendChild(svgEl('text', { x: vx0 + 122, y: vy0 + 178, fill: '#fca5a5', 'font-size': 8.5 }, 'Popcorn Crack'));
        }
      } else {
        // Top-Down X-Y View (C-Scan or THRU-Scan)
        var isThru = state.scanMode === 'thru_scan';
        var bodyFill = isThru ? '#cbd5e1' : '#334155';
        svg.appendChild(svgEl('rect', { x: vx0 + 22, y: vy0 + 16, width: vw - 44, height: vh - 36, rx: 4, fill: bodyFill, stroke: '#64748b' }));
        // Leadfingers around perimeter
        for (var lf = 0; lf < 5; lf += 1) {
          var lfy = vy0 + 30 + lf * 28;
          var lfFill = (sc.id === 'leadfinger_delam' && lf >= 1 && lf <= 3) ? (isThru ? '#020617' : '#ef4444') : (isThru ? '#94a3b8' : '#cbd5e1');
          svg.appendChild(svgEl('rect', { x: vx0 + 22, y: lfy, width: 32, height: 10, fill: lfFill }));
          svg.appendChild(svgEl('rect', { x: vx0 + vw - 54, y: lfy, width: 32, height: 10, fill: lfFill }));
        }
        // Die footprint
        var dieX = vx0 + 74, dieY = vy0 + 40, dieW = 110, dieH = 112;
        var dieFill = isThru ? '#e2e8f0' : '#94a3b8';
        var shadowedAtGate = (sc.id === 'die_top_delam' || sc.id === 'stacked_shadow_trap') && state.gatePct > 55 && !isThru;

        if (shadowedAtGate) {
          dieFill = '#020617';
        } else if (sc.id === 'die_top_delam' || sc.id === 'stacked_shadow_trap') {
          dieFill = isThru ? '#020617' : '#ef4444';
        }
        svg.appendChild(svgEl('rect', { x: dieX, y: dieY, width: dieW, height: dieH, fill: dieFill, stroke: '#475569', 'stroke-width': 1.5 }));

        if (sc.id === 'edge_effect_artifact' && !isThru) {
          svg.appendChild(svgEl('rect', { x: dieX, y: dieY, width: dieW, height: dieH, fill: 'none', stroke: '#475569', 'stroke-width': 5 }));
        }
        if ((sc.id === 'die_attach_void' || sc.id === 'flip_chip_underfill') && (isThru || state.gatePct >= 55)) {
          svg.appendChild(svgEl('ellipse', { cx: dieX + 46, cy: dieY + 52, rx: 28, ry: 22, fill: isThru ? '#020617' : '#ef4444' }));
          svg.appendChild(svgEl('circle', { cx: dieX + 86, cy: dieY + 84, r: 14, fill: isThru ? '#020617' : '#ef4444' }));
        }
        if (sc.id === 'paddle_popcorn_crack' && (isThru || state.gatePct >= 75)) {
          svg.appendChild(svgEl('rect', { x: dieX - 12, y: dieY - 10, width: dieW + 24, height: dieH + 20, fill: 'none', stroke: isThru ? '#020617' : '#ef4444', 'stroke-width': 6 }));
        }
        if (shadowedAtGate) {
          svg.appendChild(svgEl('text', { x: dieX + 12, y: dieY + 60, fill: '#94a3b8', 'font-size': 9.5, 'font-weight': 700 }, 'SHADOWED GATE'));
        }
      }

      // Legend footer under Pane 3
      svg.appendChild(svgEl('text', { x: vx0, y: 244, fill: '#cbd5e1', 'font-size': 8.5 },
        state.scanMode === 'thru_scan'
          ? 'Gray/White = Transmitted | Black = Total Air Blockage'
          : 'White/Gray = Bonded (+) | Red = 180° Air Delam (-) | Black = Shadow'));

      card.appendChild(svg);
      wrap.appendChild(card);

      var diag = el('div', 'dpam-rationale-box ' + (sc.id === 'healthy_pem' || sc.id === 'edge_effect_artifact' ? 'is-pass' : 'is-fail'));
      diag.appendChild(el('strong', null, 'Acoustic Interpretation: '));
      diag.appendChild(document.createTextNode(sc.diagnosis + ' Visual Cue: ' + sc.visualHint));
      wrap.appendChild(diag);

      // Scan Modes Reference Table
      var modeHdr = el('h4', null, 'How to Read C-SAM Visual Modes & Avoid Artifact Traps');
      modeHdr.style.marginTop = '10px';
      wrap.appendChild(modeHdr);
      var mTblWrap = el('div', 'table-wrap');
      var mTbl = el('table', 'cheat-sheet-table');
      var mHead = document.createElement('thead');
      var mHr = document.createElement('tr');
      ['Scan Mode', 'Visual Palette & Meaning', 'What It Reveals & Spec Role', 'Common Artifact Trap'].forEach(function (c) {
        var th = el('th', null, c); th.scope = 'col'; mHr.appendChild(th);
      });
      mHead.appendChild(mHr);
      mTbl.appendChild(mHead);
      var mBody = document.createElement('tbody');
      CSAM_SCAN_MODES.forEach(function (md) {
        var tr = document.createElement('tr');
        var td0 = el('td'); td0.appendChild(el('strong', null, md.name)); td0.appendChild(el('div', 'dpam-field-hint', md.dimension)); tr.appendChild(td0);
        tr.appendChild(el('td', null, md.visualPalette));
        tr.appendChild(el('td', null, md.whatItShows + ' ' + md.specRole));
        tr.appendChild(el('td', null, md.artifactTrap));
        mBody.appendChild(tr);
      });
      mTbl.appendChild(mBody);
      mTblWrap.appendChild(mTbl);
      wrap.appendChild(mTblWrap);

      // SECTION C: MIL-STD-883 TM 2030 & JEDEC J-STD-020 / J-STD-035 DISPOSITION EVALUATOR
      var critHdr = el('h3', null, '3. MIL-STD & JEDEC Pass/Fail Inspection Evaluator & Criteria Matrix');
      critHdr.style.marginTop = '14px';
      wrap.appendChild(critHdr);

      var evalCtrl = el('div', 'capm-finder-controls');
      var tierLbl = el('label', 'precap-field');
      tierLbl.appendChild(el('span', null, 'Governing Specification Tier'));
      var tierSel = document.createElement('select');
      tierSel.id = 'faCsamSpecTierSelect';
      [
        ['jedec_pem', 'IPC/JEDEC J-STD-020 / J-STD-035 (Commercial PEM)'],
        ['mil_space', 'MIL-STD-883 TM 2030 / NASA PEM-INST-001 (Space / Hi-Rel)']
      ].forEach(function (tOpt) {
        var op = document.createElement('option');
        op.value = tOpt[0]; op.textContent = tOpt[1];
        if (tOpt[0] === state.evalInput.specTier) op.selected = true;
        tierSel.appendChild(op);
      });
      tierSel.addEventListener('change', function () { state.evalInput.specTier = tierSel.value; draw(); });
      tierLbl.appendChild(tierSel);
      evalCtrl.appendChild(tierLbl);

      [
        ['dieTopDelamPct', 'Die-Top Delam (%)'],
        ['dieAttachVoidPct', 'Die-Attach Void Total (%)'],
        ['maxSingleVoidPct', 'Max Single Void (%)'],
        ['leadfingerDelamPct', 'Leadfinger Delam Length (%)'],
        ['paddleDelamPct', 'Backside Paddle Delam (%)']
      ].forEach(function (fld) {
        var lb = el('label', 'precap-field');
        lb.appendChild(el('span', null, fld[1]));
        var inp = document.createElement('input');
        inp.type = 'number';
        inp.min = '0'; inp.max = '100'; inp.step = '1';
        inp.value = String(state.evalInput[fld[0]]);
        inp.addEventListener('change', function () {
          state.evalInput[fld[0]] = clamp(Number(inp.value) || 0, 0, 100);
          draw();
        });
        lb.appendChild(inp);
        evalCtrl.appendChild(lb);
      });

      [
        ['hasBodyCrack', 'Internal / Popcorn Crack'],
        ['touchesWireBond', 'Touches Wire Bond / C4 Bump']
      ].forEach(function (chk) {
        var lb = el('label', 'precap-field');
        lb.appendChild(el('span', null, chk[1]));
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(state.evalInput[chk[0]]);
        cb.addEventListener('change', function () {
          state.evalInput[chk[0]] = cb.checked;
          draw();
        });
        lb.appendChild(cb);
        evalCtrl.appendChild(lb);
      });
      wrap.appendChild(evalCtrl);

      var critRes = evaluateCsamCriteria(state.evalInput);
      var vBox = el('div', 'dpam-rationale-box ' + (critRes.verdict === 'PASS' ? 'is-pass' : (critRes.verdict === 'WARNING' ? 'is-marginal' : 'is-fail')));
      vBox.id = 'faCsamVerdictBox';
      vBox.appendChild(el('strong', null, 'C-SAM Disposition: ' + critRes.verdict + ' — ' + critRes.specLabel));
      vBox.appendChild(el('p', null, critRes.recommendation));
      if (critRes.failures.length || critRes.warnings.length) {
        var ul = el('ul', 'tutorial-pitfall-list');
        critRes.failures.forEach(function (f) { ul.appendChild(el('li', null, 'FAIL: ' + f)); });
        critRes.warnings.forEach(function (w) { ul.appendChild(el('li', null, 'WARN: ' + w)); });
        vBox.appendChild(ul);
      }
      wrap.appendChild(vBox);

      // Criteria Matrix Table
      var cTblWrap = el('div', 'table-wrap');
      var cTbl = el('table', 'cheat-sheet-table');
      var cHead = document.createElement('thead');
      var cHr = document.createElement('tr');
      ['Package Zone', 'Acoustic Visual Signature', 'JEDEC J-STD-020 / J-STD-035', 'MIL-STD-883 TM 2030 / NASA PEM', 'Physics & Verification'].forEach(function (c) {
        var th = el('th', null, c); th.scope = 'col'; cHr.appendChild(th);
      });
      cHead.appendChild(cHr);
      cTbl.appendChild(cHead);
      var cBody = document.createElement('tbody');
      CSAM_CRITERIA_MATRIX.forEach(function (row) {
        var tr = document.createElement('tr');
        var td0 = el('td'); td0.appendChild(el('strong', null, row.zone)); tr.appendChild(td0);
        tr.appendChild(el('td', null, row.visualSignature));
        tr.appendChild(el('td', null, row.jedecCriteria));
        tr.appendChild(el('td', null, row.milSpaceCriteria));
        tr.appendChild(el('td', null, row.physicsAndVerification));
        cBody.appendChild(tr);
      });
      cTbl.appendChild(cBody);
      cTblWrap.appendChild(cTbl);
      wrap.appendChild(cTblWrap);
    }

    draw();
    container.appendChild(wrap);
  }

  // =========================================================================
  // 3. COMPREHENSIVE MIL-STD-883 TM 1018 RGA FORENSICS LAB (12 FAILURE SCENARIOS)
  // =========================================================================
  var RGA_FAILURE_SCENARIOS = [
    {
      id: 'clean_baseline',
      title: '0. Clean Hermetic Baseline (PASS — Dry N₂ + Trace He)',
      packageClass: 'standard',
      n2Pct: 98.4, h2oPpmv: 680, o2Ppmv: 85, arPpmv: 40, co2Ppmv: 190, h2Ppmv: 120, hePpmv: 14000, fcPpmv: 0, orgPpmv: 15, nh3Ppmv: 0, pressureTorr: 755,
      rootCause: 'Properly baked-out hermetic seal in dry N₂ with trace He leak-test backfill.',
      physics: 'Moisture well below 5,000 ppmv (dew point < -24 °C); zero air leak or organic outgassing.',
      corrective: 'Accept lot; archive TM 1018 RGA report with flight lot traveler.'
    },
    {
      id: 'underbaked_moisture',
      title: '1. Insufficient Pre-Seal Vacuum Bake-Out (Moisture Fail)',
      packageClass: 'standard',
      n2Pct: 97.6, h2oPpmv: 14200, o2Ppmv: 110, arPpmv: 45, co2Ppmv: 310, h2Ppmv: 180, hePpmv: 8500, fcPpmv: 0, orgPpmv: 35, nh3Ppmv: 0, pressureTorr: 748,
      rootCause: 'Pre-seal vacuum bake time/temperature too short or exposure to humid fab air between bake and seam weld.',
      physics: 'Adsorbed H₂O (>5,000 ppmv) desorbs from alumina/epoxy after sealing; condenses above 0 °C driving Al bond-pad corrosion.',
      corrective: 'Increase vacuum bake to 150 °C for >=24 hrs and transfer directly into dry N₂ glovebox (<100 ppm H₂O).'
    },
    {
      id: 'uncured_epoxy_outgas',
      title: '2. Uncured / Overheated Die-Attach Epoxy Outgassing',
      packageClass: 'standard',
      n2Pct: 92.8, h2oPpmv: 11800, o2Ppmv: 140, arPpmv: 60, co2Ppmv: 38500, h2Ppmv: 4200, hePpmv: 4500, fcPpmv: 0, orgPpmv: 1450, nh3Ppmv: 0, pressureTorr: 782,
      rootCause: 'Incomplete die-attach cure or thermal decomposition of polymeric epoxy during lid seal.',
      physics: 'Polymer breakdown releases massive CO₂ (>10,000 ppmv), H₂O, H₂, and VOCs; carbonic acid + moisture corrode Al pads.',
      corrective: 'Audit epoxy cure oven profile (DSC cure verification) and switch to NASA/ESA low-outgassing MIL-STD-883 Method 5011 adhesive.'
    },
    {
      id: 'live_air_leak',
      title: '3. Live Hermetic Air Leak (O₂/Ar ≈ 22.5 Atmospheric Ratio)',
      packageClass: 'standard',
      n2Pct: 79.2, h2oPpmv: 9400, o2Ppmv: 182000, arPpmv: 8100, co2Ppmv: 520, h2Ppmv: 90, hePpmv: 1200, fcPpmv: 0, orgPpmv: 20, nh3Ppmv: 0, pressureTorr: 760,
      rootCause: 'Micro-crack in glass-to-metal feedthrough or seam-weld porosity allowing ambient air ingress.',
      physics: 'O₂ (~18.2%) and Ar (~0.81%) match the ~22.5 atmospheric O₂/Ar ratio along with ambient humidity.',
      corrective: 'Perform dye-penetrant / fine & gross leak localization; inspect glass seals and seam welder parameters.'
    },
    {
      id: 'getter_depleted_leak',
      title: '4. Getter-Depleted Hermetic Leak (Argon-Only Signature)',
      packageClass: 'space_k',
      n2Pct: 97.4, h2oPpmv: 5800, o2Ppmv: 65, arPpmv: 7800, co2Ppmv: 220, h2Ppmv: 310, hePpmv: 900, fcPpmv: 0, orgPpmv: 18, nh3Ppmv: 0, pressureTorr: 752,
      rootCause: 'Slow hermetic air leak where internal active getter or oxidizable metals consumed all ingressed O₂, leaving inert Argon.',
      physics: 'Inert Argon (7,800 ppmv, ~1% air level) cannot be gettered—proving an air leak even though O₂ reads near zero!',
      corrective: 'Do NOT be fooled by low O₂; treat Ar > 1,000 ppmv without Ar-glovebox backfill as a confirmed hermetic leak.'
    },
    {
      id: 'he_bomb_ingress',
      title: '5. TM 1014 Fine-Leak Helium Bombing Ingress',
      packageClass: 'standard',
      n2Pct: 81.5, h2oPpmv: 2100, o2Ppmv: 420, arPpmv: 190, co2Ppmv: 240, h2Ppmv: 150, hePpmv: 175000, fcPpmv: 0, orgPpmv: 25, nh3Ppmv: 0, pressureTorr: 790,
      rootCause: 'Fine leak channel admitted 17.5% Helium during TM 1014 pressurized bombing prior to RGA.',
      physics: 'High He (>50,000 ppmv without intentional He backfill) confirms a fine leak path that may have passed or missed gross leak.',
      corrective: 'Quarantine lot; re-screen with extended dwell fine-leak + optical/SEM audit of seal weld.'
    },
    {
      id: 'fc40_gross_leak',
      title: '6. TM 1014 Fluorocarbon (FC-40 / FC-77) Gross-Leak Ingress',
      packageClass: 'standard',
      n2Pct: 94.1, h2oPpmv: 3400, o2Ppmv: 18500, arPpmv: 820, co2Ppmv: 410, h2Ppmv: 110, hePpmv: 1100, fcPpmv: 28000, orgPpmv: 400, nh3Ppmv: 0, pressureTorr: 774,
      rootCause: 'Gross leak path sucked liquid perfluorocarbon indicator fluid (FC-40/FC-77) into the cavity during TM 1014 Cond C.',
      physics: 'Mass-spec fluorocarbon peaks (m/z 69, 119, 131, 169) prove a gross physical breach.',
      corrective: 'Reject unit/lot as gross leaker; inspect lid seal perimeter and ceramic feedthroughs.'
    },
    {
      id: 'gaas_h2_poisoning',
      title: '7. GaAs / InP RF MMIC Hydrogen Poisoning (Pt Gate Degradation)',
      packageClass: 'gaas_rf',
      n2Pct: 95.8, h2oPpmv: 1200, o2Ppmv: 40, arPpmv: 35, co2Ppmv: 280, h2Ppmv: 38000, hePpmv: 4000, fcPpmv: 0, orgPpmv: 45, nh3Ppmv: 0, pressureTorr: 765,
      rootCause: 'Electroplated Kovar/Ni-Au package walls, braze alloys, and microwave absorbers desorbed trapped H₂ after sealing.',
      physics: 'Hydrogen (>5,000 ppmv limit for GaAs; here 38,000 ppmv) is catalyzed by Pt/Ti Schottky gates into atomic H, shifting V_T and causing RF gain collapse.',
      corrective: 'Require 350–400 °C vacuum H₂ bake of empty Kovar housings and install Pd/Zr hydrogen getter inside RF hybrid.'
    },
    {
      id: 'insitu_h2_o2_water',
      title: '8. Catalytic In-Situ Water Synthesis (H₂ + O₂ -> H₂O)',
      packageClass: 'space_k',
      n2Pct: 96.1, h2oPpmv: 19500, o2Ppmv: 11200, arPpmv: 500, co2Ppmv: 340, h2Ppmv: 8400, hePpmv: 2800, fcPpmv: 0, orgPpmv: 30, nh3Ppmv: 0, pressureTorr: 750,
      rootCause: 'Simultaneous H₂ outgassing from package walls + O₂ from micro-leak or air-trapped epoxy reacting on Au/Pd surfaces.',
      physics: 'Even if parts were sealed dry, catalytic H₂ + ½O₂ -> H₂O generates catastrophic moisture internally during burn-in!',
      corrective: 'Eliminate both H₂ source (housing vacuum bake) and O₂ source (dry N₂ seal & leak screen).'
    },
    {
      id: 'dicy_nh3_corrosion',
      title: '9. DICY Epoxy Breakdown — Ammonia (NH₃) Bond-Pad Corrosion',
      packageClass: 'standard',
      n2Pct: 94.9, h2oPpmv: 8900, o2Ppmv: 120, arPpmv: 55, co2Ppmv: 24500, h2Ppmv: 1900, hePpmv: 3200, fcPpmv: 0, orgPpmv: 980, nh3Ppmv: 4200, pressureTorr: 770,
      rootCause: 'Dicyandiamide (DICY)-cured epoxy decomposed under high temperature/moisture, releasing alkaline NH₃.',
      physics: 'NH₃ + H₂O forms NH₄OH, rapidly attacking aluminum metallization (high-pH corrosion) and lifting Au-Al bonds.',
      corrective: 'Replace DICY-cured die attach with anhydride- or cyanate-ester low-outgassing adhesive.'
    },
    {
      id: 'trapped_solvents',
      title: '10. Trapped Cleaning Solvents (IPA / Acetone / Flux Volatiles)',
      packageClass: 'standard',
      n2Pct: 96.4, h2oPpmv: 4600, o2Ppmv: 95, arPpmv: 45, co2Ppmv: 6800, h2Ppmv: 650, hePpmv: 4100, fcPpmv: 0, orgPpmv: 12400, nh3Ppmv: 0, pressureTorr: 768,
      rootCause: 'Incomplete drying after solvent vapor/ultrasonic cleaning trapped organics under dice or passives.',
      physics: 'Organics > 500 ppmv (here 12,400 ppmv) polymerize into insulating carbon films on relay/crystal surfaces and lower surface IR.',
      corrective: 'Add vacuum bake-out (>=125 °C) after solvent rinse and verify zero organic solvent peaks via RGA.'
    },
    {
      id: 'dirty_glovebox',
      title: '11. Contaminated Seam-Sealing Glovebox Atmosphere',
      packageClass: 'space_k',
      n2Pct: 90.2, h2oPpmv: 7200, o2Ppmv: 21500, arPpmv: 950, co2Ppmv: 950, h2Ppmv: 80, hePpmv: 52000, fcPpmv: 0, orgPpmv: 45, nh3Ppmv: 0, pressureTorr: 758,
      rootCause: 'Sealing chamber N₂ purge dew-point sensor failed or glovebox had a punctured glove during lid welding.',
      physics: 'Entire lot shares uniform elevated H₂O (7,200 ppmv) + O₂ (~2.1%) + Ar (~950 ppmv) despite passing fine/gross leak.',
      corrective: 'Halt seam sealer immediately; calibrate glovebox O₂/H₂O analyzers and purge/regenerate molecular sieve.'
    },
    {
      id: 'check_valve_thermal_leak',
      title: '12. One-Way "Check-Valve" Thermal-Cycle Leak (Low Pressure)',
      packageClass: 'standard',
      n2Pct: 88.5, h2oPpmv: 11500, o2Ppmv: 78000, arPpmv: 3450, co2Ppmv: 460, h2Ppmv: 140, hePpmv: 500, fcPpmv: 0, orgPpmv: 22, nh3Ppmv: 0, pressureTorr: 495,
      rootCause: 'Intermittent seal micro-crack opens only during cold/hot thermal shock and seals shut at 25 °C.',
      physics: 'Low internal pressure (495 Torr) + elevated O₂/Ar/H₂O proves transient breathing during thermal cycling even when 25 °C leak test passes.',
      corrective: 'Run cold/hot leak screening (-55 °C / +125 °C) and cross-section cracked glass seal or seam weld.'
    }
  ];

  function computeDewPointC(h2oPpmv, pressureTorr) {
    var ppm = Math.max(1, Number(h2oPpmv) || 1);
    var pTotPa = (Math.max(50, Number(pressureTorr) || 760) / 760) * 101325;
    var pH2oPa = (ppm / 1e6) * pTotPa;
    // Magnus approximation over ice/water
    var lnRatio = Math.log(Math.max(0.01, pH2oPa / 611.21));
    var dp = (243.5 * lnRatio) / (17.67 - lnRatio);
    return Math.round(dp * 10) / 10;
  }

  function evaluateRgaSample(sample) {
    var s = sample || {};
    var pkg = s.packageClass || 'standard';
    var h2o = Math.max(0, Number(s.h2oPpmv) || 0);
    var o2 = Math.max(0, Number(s.o2Ppmv) || 0);
    var ar = Math.max(0, Number(s.arPpmv) || 0);
    var co2 = Math.max(0, Number(s.co2Ppmv) || 0);
    var h2 = Math.max(0, Number(s.h2Ppmv) || 0);
    var he = Math.max(0, Number(s.hePpmv) || 0);
    var fc = Math.max(0, Number(s.fcPpmv) || 0);
    var org = Math.max(0, Number(s.orgPpmv) || 0);
    var nh3 = Math.max(0, Number(s.nh3Ppmv) || 0);
    var press = Math.max(50, Number(s.pressureTorr) || 760);

    var h2oLimit = (pkg === 'crystal_mems') ? 1000 : (pkg === 'space_k' ? 3000 : 5000);
    var h2Limit = (pkg === 'gaas_rf') ? 5000 : 10000;
    var dewPointC = computeDewPointC(h2o, press);
    var o2ArRatio = ar > 5 ? Math.round((o2 / ar) * 10) / 10 : null;

    var failures = [];
    var warnings = [];
    var diagnoses = [];

    if (h2o > h2oLimit) {
      failures.push('Moisture H₂O = ' + h2o.toLocaleString() + ' ppmv exceeds ' + h2oLimit.toLocaleString() + ' ppmv limit (Dew Point ' + dewPointC + ' °C).');
    } else if (h2o > h2oLimit * 0.7) {
      warnings.push('Moisture H₂O (' + h2o + ' ppmv) is >70% of ' + h2oLimit + ' ppmv threshold.');
    }
    if (fc > 100) {
      failures.push('Fluorocarbon FC-40/FC-77 detected (' + fc.toLocaleString() + ' ppmv) — TM 1014 Gross Leak breach!');
    }
    if (o2 > 2000) {
      failures.push('Oxygen O₂ = ' + o2.toLocaleString() + ' ppmv exceeds 2,000 ppmv limit.');
    }
    if (ar > 1000) {
      failures.push('Argon Ar = ' + ar.toLocaleString() + ' ppmv exceeds 1,000 ppmv (atmospheric air tracer).');
    }
    if (he > 50000) {
      failures.push('Helium He = ' + he.toLocaleString() + ' ppmv (>50,000 ppmv) indicates TM 1014 fine-leak bombing ingress.');
    }
    if (h2 > h2Limit) {
      failures.push('Hydrogen H₂ = ' + h2.toLocaleString() + ' ppmv exceeds ' + h2Limit.toLocaleString() + ' ppmv limit.');
    }
    if (co2 > 10000) {
      failures.push('CO₂ = ' + co2.toLocaleString() + ' ppmv (>10,000 ppmv) indicates severe polymeric/epoxy outgassing.');
    }
    if (org > 500) {
      failures.push('Organics / Solvents = ' + org.toLocaleString() + ' ppmv (>500 ppmv limit).');
    }
    if (nh3 > 50) {
      failures.push('Ammonia NH₃ = ' + nh3.toLocaleString() + ' ppmv detected — DICY epoxy decomposition.');
    }
    if (press < 620) {
      warnings.push('Low internal cavity pressure (' + press + ' Torr) suggests intermittent thermal-cycle leak or vacuum sealing.');
    }

    // Differential Root-Cause Diagnosis Engine
    if (fc > 100) {
      diagnoses.push({ cause: 'TM 1014 Gross Leak — Fluorocarbon Ingress', detail: 'Liquid FC-40/FC-77 entered through a physical cavity breach during gross-leak testing.' });
    }
    if (o2 > 5000 && ar > 400 && o2ArRatio !== null && o2ArRatio >= 14 && o2ArRatio <= 30) {
      diagnoses.push({ cause: 'Hermetic Air Leak (Atmospheric O₂/Ar Ratio ≈ ' + o2ArRatio + ')', detail: 'Simultaneous O₂ + Ar matching air (~22.5 ratio) confirms an active leak path (glass seal or weld seam).' });
    } else if (ar > 1000 && o2 < 500) {
      diagnoses.push({ cause: 'Getter-Depleted Hermetic Air Leak (Ar-Only Signature)', detail: 'Ingressed O₂ was consumed by internal getters/oxidation, leaving ~1% atmospheric Argon as proof of leak.' });
    }
    if (he > 50000 && o2 < 5000) {
      diagnoses.push({ cause: 'TM 1014 Fine-Leak Helium Bombing Ingress', detail: 'Pressurized Helium penetrated a fine leak path without full air equilibration.' });
    }
    if (h2 > h2Limit && pkg === 'gaas_rf') {
      diagnoses.push({ cause: 'GaAs / InP Hydrogen Poisoning Hazard', detail: 'Desorbed H₂ from Kovar walls/braze attacks Pt Schottky gates, shifting V_T and RF gain.' });
    }
    if (h2o > h2oLimit && h2 > 3000 && o2 > 3000) {
      diagnoses.push({ cause: 'Catalytic In-Situ Water Synthesis (H₂ + O₂ -> H₂O)', detail: 'Outgassed H₂ and leaked O₂ reacted on noble metal surfaces to generate moisture internally.' });
    }
    if (nh3 > 50) {
      diagnoses.push({ cause: 'DICY Epoxy Decomposition (NH₃ Al-Pad Corrosion)', detail: 'Dicyandiamide-cured adhesive broke down, generating alkaline NH₄OH with cavity moisture.' });
    }
    if (co2 > 10000) {
      diagnoses.push({ cause: 'Uncured / Overheated Polymeric Epoxy Outgassing', detail: 'Excessive CO₂ + H₂ + H₂O indicates under-cured die attach or thermal scorching during lid seal.' });
    }
    if (org > 500 && co2 <= 10000) {
      diagnoses.push({ cause: 'Trapped Cleaning Solvents / Flux Volatiles', detail: 'Residual IPA, acetone, or flux volatiles were sealed inside without post-clean vacuum bake.' });
    }
    if (h2o > h2oLimit && co2 <= 5000 && o2 <= 2000 && ar <= 1000) {
      diagnoses.push({ cause: 'Insufficient Pre-Seal Vacuum Bake-Out', detail: 'Pure elevated H₂O without air-leak tracers or CO₂ points to adsorbed surface moisture.' });
    }
    if (diagnoses.length === 0 && failures.length === 0) {
      diagnoses.push({ cause: 'Nominal Hermetic Dry-N₂ Cavity', detail: 'All TM 1018 gas limits and dew-point margins pass cleanly.' });
    }

    var verdict = failures.length > 0 ? 'FAIL' : (warnings.length > 0 ? 'WARNING' : 'PASS');
    return {
      verdict: verdict,
      h2oLimit: h2oLimit,
      h2Limit: h2Limit,
      dewPointC: dewPointC,
      o2ArRatio: o2ArRatio,
      failures: failures,
      warnings: warnings,
      diagnoses: diagnoses
    };
  }

  function renderRgaLab(container) {
    if (!container) return;
    var state = {
      presetId: 'live_air_leak',
      sample: Object.assign({}, RGA_FAILURE_SCENARIOS[3]),
      refSearch: ''
    };
    var wrap = el('div');

    function draw() {
      wrap.replaceChildren();
      var res = evaluateRgaSample(state.sample);

      var ctrl = el('div', 'capm-finder-controls');
      var pLbl = el('label', 'precap-field');
      pLbl.appendChild(el('span', null, 'Load TM 1018 RGA Scenario Preset (13 Profiles)'));
      var pSel = document.createElement('select');
      pSel.id = 'faRgaPresetSelect';
      RGA_FAILURE_SCENARIOS.forEach(function (sc) {
        var op = document.createElement('option');
        op.value = sc.id; op.textContent = sc.title;
        if (sc.id === state.presetId) op.selected = true;
        pSel.appendChild(op);
      });
      pSel.addEventListener('change', function () {
        state.presetId = pSel.value;
        for (var i = 0; i < RGA_FAILURE_SCENARIOS.length; i += 1) {
          if (RGA_FAILURE_SCENARIOS[i].id === state.presetId) {
            state.sample = Object.assign({}, RGA_FAILURE_SCENARIOS[i]);
            break;
          }
        }
        draw();
      });
      pLbl.appendChild(pSel);
      ctrl.appendChild(pLbl);

      var cLbl = el('label', 'precap-field');
      cLbl.appendChild(el('span', null, 'Package / Spec Class'));
      var cSel = document.createElement('select');
      cSel.id = 'faRgaClassSelect';
      [
        { v: 'standard', t: 'MIL-STD-883 TM 1018 Standard (<=5,000 ppmv H2O)' },
        { v: 'space_k', t: 'Space Class K / NASA EEE-INST-002 (<=3,000 ppmv)' },
        { v: 'gaas_rf', t: 'GaAs / InP RF MMIC (H2 <=5,000 ppmv)' },
        { v: 'crystal_mems', t: 'Crystal / Optical MEMS (<=1,000 ppmv H2O)' }
      ].forEach(function (o) {
        var op = document.createElement('option');
        op.value = o.v; op.textContent = o.t;
        if (state.sample.packageClass === o.v) op.selected = true;
        cSel.appendChild(op);
      });
      cSel.addEventListener('change', function () {
        state.sample.packageClass = cSel.value;
        draw();
      });
      cLbl.appendChild(cSel);
      ctrl.appendChild(cLbl);
      wrap.appendChild(ctrl);

      // Editable Gas Concentration Inputs
      var numGrid = el('div', 'capm-finder-controls');
      [
        { id: 'faRgaH2oInput', k: 'h2oPpmv', lbl: 'H₂O Moisture (ppmv)' },
        { id: 'faRgaO2Input', k: 'o2Ppmv', lbl: 'Oxygen O₂ (ppmv)' },
        { id: 'faRgaArInput', k: 'arPpmv', lbl: 'Argon Ar (ppmv)' },
        { id: 'faRgaCo2Input', k: 'co2Ppmv', lbl: 'CO₂ (ppmv)' },
        { id: 'faRgaH2Input', k: 'h2Ppmv', lbl: 'Hydrogen H₂ (ppmv)' },
        { id: 'faRgaHeInput', k: 'hePpmv', lbl: 'Helium He (ppmv)' },
        { id: 'faRgaFcInput', k: 'fcPpmv', lbl: 'Fluorocarbons FC-40 (ppmv)' },
        { id: 'faRgaOrgInput', k: 'orgPpmv', lbl: 'Organics / Solvents (ppmv)' },
        { id: 'faRgaNh3Input', k: 'nh3Ppmv', lbl: 'Ammonia NH₃ (ppmv)' },
        { id: 'faRgaPressInput', k: 'pressureTorr', lbl: 'Cavity Pressure (Torr)' }
      ].forEach(function (f) {
        var fl = el('label', 'precap-field');
        fl.appendChild(el('span', null, f.lbl));
        var inp = document.createElement('input');
        inp.id = f.id;
        inp.type = 'number';
        inp.min = '0';
        inp.value = String(state.sample[f.k] || 0);
        inp.addEventListener('change', function () {
          state.sample[f.k] = Math.max(0, Number(inp.value) || 0);
          draw();
        });
        fl.appendChild(inp);
        numGrid.appendChild(fl);
      });
      wrap.appendChild(numGrid);

      // KPI Strip
      var kpis = el('div', 'mlcc-kpi-strip');
      [
        { k: 'TM 1018 Verdict', v: res.verdict, cls: res.verdict === 'PASS' ? 'is-pass' : 'is-fail' },
        { k: 'H₂O / Limit', v: state.sample.h2oPpmv.toLocaleString() + ' / ' + res.h2oLimit.toLocaleString() + ' ppmv', cls: state.sample.h2oPpmv > res.h2oLimit ? 'is-fail' : 'is-pass' },
        { k: 'Dew / Frost Point', v: res.dewPointC + ' °C', cls: res.dewPointC > 0 ? 'is-fail' : '' },
        { k: 'O₂ / Ar Ratio', v: res.o2ArRatio !== null ? (res.o2ArRatio + ' (Air ≈ 22.5)') : 'Trace Ar', cls: '' }
      ].forEach(function (c) {
        var box = el('div', 'mlcc-kpi');
        box.appendChild(el('span', null, c.k));
        box.appendChild(el('strong', c.cls, c.v));
        kpis.appendChild(box);
      });
      wrap.appendChild(kpis);

      // Log-Scale SVG Mass-Spec Bar Chart
      var card = el('div', 'dpam-visual-card');
      var W = 640, H = 195;
      var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'dpam-step-svg' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, rx: 8, fill: '#070b14' }));
      svg.appendChild(svgEl('text', { x: 16, y: 18, fill: '#94a3b8', 'font-size': 10, 'font-weight': 700 }, 'LOG-SCALE MASS-SPEC GAS PROFILE (ppmv) vs. RED MIL-STD THRESHOLDS'));
      var bars = [
        { lbl: 'H₂O', val: state.sample.h2oPpmv, lim: res.h2oLimit },
        { lbl: 'O₂', val: state.sample.o2Ppmv, lim: 2000 },
        { lbl: 'Ar', val: state.sample.arPpmv, lim: 1000 },
        { lbl: 'CO₂', val: state.sample.co2Ppmv, lim: 10000 },
        { lbl: 'H₂', val: state.sample.h2Ppmv, lim: res.h2Limit },
        { lbl: 'He', val: state.sample.hePpmv, lim: 50000 },
        { lbl: 'FC-40', val: state.sample.fcPpmv, lim: 100 },
        { lbl: 'Org', val: state.sample.orgPpmv, lim: 500 },
        { lbl: 'NH₃', val: state.sample.nh3Ppmv, lim: 50 }
      ];
      var baseLineY = 166, maxBarH = 128;
      var toBarH = function (v) { return v <= 0 ? 2 : Math.min(maxBarH, Math.round((Math.log10(v + 1) / 5.4) * maxBarH)); };
      bars.forEach(function (b, idx) {
        var bx = 26 + idx * 68;
        var bh = toBarH(b.val);
        var lh = toBarH(b.lim);
        var over = b.val > b.lim;
        svg.appendChild(svgEl('rect', { x: bx, y: baseLineY - bh, width: 38, height: bh, rx: 3, fill: over ? '#f43f5e' : '#38bdf8' }));
        svg.appendChild(svgEl('line', { x1: bx - 4, y1: baseLineY - lh, x2: bx + 42, y2: baseLineY - lh, stroke: '#fbbf24', 'stroke-width': 1.5, 'stroke-dasharray': '3,2' }));
        svg.appendChild(svgEl('text', { x: bx + 6, y: 183, fill: '#cbd5e1', 'font-size': 10, 'font-weight': 700 }, b.lbl));
      });
      card.appendChild(svg);
      wrap.appendChild(card);

      // Verdict & Differential Diagnosis Box
      var vBox = el('div', 'dpam-rationale-box ' + (res.verdict === 'PASS' ? 'is-pass' : (res.verdict === 'WARNING' ? 'is-marginal' : 'is-fail')));
      vBox.id = 'faRgaVerdictBox';
      vBox.appendChild(el('strong', null, 'RGA Verdict: ' + res.verdict + ' — ' + res.diagnoses[0].cause));
      vBox.appendChild(el('p', null, res.diagnoses[0].detail));
      if (res.failures.length) {
        var fUl = el('ul', 'tutorial-pitfall-list');
        res.failures.forEach(function (f) { fUl.appendChild(el('li', null, f)); });
        vBox.appendChild(fUl);
      }
      wrap.appendChild(vBox);

      // Extensive 12-Scenario RGA Failure Reference Matrix
      var refHdr = el('h3', null, 'Comprehensive MIL-STD-883 TM 1018 RGA Failure Reference Matrix (12 Scenarios)');
      refHdr.style.marginTop = '14px';
      wrap.appendChild(refHdr);
      var tblWrap = el('div', 'table-wrap');
      var tbl = el('table', 'cheat-sheet-table');
      var thead = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Failure Scenario', 'Diagnostic Gas Signature', 'Root Cause & Physics', 'Corrective Action'].forEach(function (c) {
        var th = el('th', null, c); th.scope = 'col'; hr.appendChild(th);
      });
      thead.appendChild(hr);
      tbl.appendChild(thead);
      var tbody = document.createElement('tbody');
      RGA_FAILURE_SCENARIOS.slice(1).forEach(function (sc) {
        var tr = document.createElement('tr');
        var td0 = el('td'); td0.appendChild(el('strong', null, sc.title)); tr.appendChild(td0);
        tr.appendChild(el('td', null, 'H2O ' + sc.h2oPpmv + ' · O2 ' + sc.o2Ppmv + ' · Ar ' + sc.arPpmv + ' · CO2 ' + sc.co2Ppmv + ' · H2 ' + sc.h2Ppmv + ' · FC ' + sc.fcPpmv + ' · NH3 ' + sc.nh3Ppmv));
        tr.appendChild(el('td', null, sc.rootCause + ' ' + sc.physics));
        tr.appendChild(el('td', null, sc.corrective));
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      wrap.appendChild(tblWrap);
    }

    draw();
    container.appendChild(wrap);
  }

  return {
    CURVE_SIGNATURES: CURVE_SIGNATURES,
    CSAM_MATERIALS: CSAM_MATERIALS,
    CSAM_SCAN_MODES: CSAM_SCAN_MODES,
    CSAM_SCENARIOS: CSAM_SCENARIOS,
    CSAM_CRITERIA_MATRIX: CSAM_CRITERIA_MATRIX,
    RGA_FAILURE_SCENARIOS: RGA_FAILURE_SCENARIOS,
    sampleIvCurve: sampleIvCurve,
    computeAcousticReflection: computeAcousticReflection,
    computeTransducerResolution: computeTransducerResolution,
    evaluateCsamCriteria: evaluateCsamCriteria,
    computeDewPointC: computeDewPointC,
    evaluateRgaSample: evaluateRgaSample,
    renderCurveTracer: renderCurveTracer,
    renderCsamLab: renderCsamLab,
    renderRgaLab: renderRgaLab
  };
}));
