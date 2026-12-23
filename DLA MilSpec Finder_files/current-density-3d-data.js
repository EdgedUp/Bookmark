/*
 * Live 3D Current Density, Step Coverage & DPA Cross-Section Lab — Data & Physics Engine.
 * Pure UMD module, zero DOM/innerHTML sinks, 100% file:// compatible.
 * References: MIL-STD-883 TM 2018 (SEM), TM 2010, JEDEC JEP122 (Black's Eq / EM).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.CurrentDensity3dData = api;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KB_EV = 8.617333262e-5; // eV/K

  var METALS = [
    {
      id: 'al_si',
      name: 'Al-1%Si (Subtractive Conformal)',
      arch: 'subtractive',
      rhoOhmCm: 2.9e-6,
      jMaxMA: 0.5,
      eaEv: 0.65,
      nExp: 2.0,
      tcr: 0.0039,
      tMeltC: 660,
      kMetalWmK: 237,
      blechCrit: 3000,
      zStar: 4.0,
      bulkModGPa: 50,
      omegaM3: 1.66e-29,
      sigmaCritMPa: 400,
      a0Black: 2.0e-3, // [Empirical JEDEC JEP122 pre-factor: hr·(MA/cm²)^n]
      linerName: 'TiN ARC / Barrier',
      capName: 'SiO₂/Si₃N₄ Passiv.',
      color: '#cbd5e1',
      note: 'Lower EM resistance than Cu; classic DPA failure site over steep SiO₂ steps per MIL-STD-883 TM 2018.'
    },
    {
      id: 'al_cu',
      name: 'Al-0.5%Cu (Subtractive Grain Control)',
      arch: 'subtractive',
      rhoOhmCm: 3.1e-6,
      jMaxMA: 0.75,
      eaEv: 0.78,
      nExp: 2.0,
      tcr: 0.0038,
      tMeltC: 660,
      kMetalWmK: 230,
      blechCrit: 3500,
      zStar: 4.0,
      bulkModGPa: 50,
      omegaM3: 1.66e-29,
      sigmaCritMPa: 450,
      a0Black: 1.2e-4,
      linerName: 'Ti/TiN ARC Liner',
      capName: 'SiO₂/Si₃N₄ Passiv.',
      color: '#d8dee9',
      note: 'Small Cu addition decorates grain boundaries, suppressing Al EM drift and roughly doubling life vs. Al-1%Si.'
    },
    {
      id: 'cu_dam',
      name: 'Cu Dual-Damascene (TaN/Ta + SiCN)',
      arch: 'damascene',
      rhoOhmCm: 1.9e-6,
      jMaxMA: 1.5,
      eaEv: 0.85,
      nExp: 1.5,
      tcr: 0.0038,
      tMeltC: 1085,
      kMetalWmK: 401,
      blechCrit: 4000,
      zStar: 1.0,
      bulkModGPa: 110,
      omegaM3: 1.18e-29,
      sigmaCritMPa: 500,
      a0Black: 5.0e-5,
      linerName: 'U-Shaped TaN/Ta',
      capName: 'SiCN Dielectric Cap',
      color: '#d98a4e',
      note: 'Planarized CMP trench with U-shaped TaN/Ta barrier and SiCN cap; watch for CMP dishing & via-bottom seed voids.'
    },
    {
      id: 'au_mmic',
      name: 'Au Electroplated (RF MMIC)',
      arch: 'subtractive',
      rhoOhmCm: 2.4e-6,
      jMaxMA: 1.2,
      eaEv: 0.88,
      nExp: 1.8,
      tcr: 0.0034,
      tMeltC: 1064,
      kMetalWmK: 318,
      blechCrit: 5000,
      zStar: 8.0,
      bulkModGPa: 180,
      omegaM3: 1.69e-29,
      sigmaCritMPa: 520,
      a0Black: 3.0e-5,
      linerName: 'Ti/Pt Seed Liner',
      capName: 'Si₃N₄ Air-Bridge',
      color: '#e9c878',
      note: 'Ti/Pt/Au air-bridge & top RF metallization resists corrosion and EM; inspect plating voids and bridge thinning.'
    },
    {
      id: 'w_via',
      name: 'W-Plug Via (CVD Tungsten)',
      arch: 'subtractive',
      rhoOhmCm: 8.5e-6,
      jMaxMA: 0.8,
      eaEv: 0.90,
      nExp: 2.0,
      tcr: 0.0045,
      tMeltC: 3422,
      kMetalWmK: 173,
      blechCrit: 6000,
      zStar: 12.0,
      bulkModGPa: 310,
      omegaM3: 1.58e-29,
      sigmaCritMPa: 700,
      a0Black: 2.5e-5,
      linerName: 'CVD Ti/TiN Liner',
      capName: 'SiO₂ ILD',
      color: '#94a3b8',
      note: 'Refractory plug resists EM itself, but drives severe current crowding & voiding in adjacent Al/Cu landing metal.'
    }
  ];

  var STACK_LAYERS = [
    {
      id: 'substrate',
      name: 'Si Substrate (Wafer Bulk)',
      zOrder: 0,
      thicknessUm: 350,
      material: 'Single-crystal P-type Si (100)',
      color: '#334155',
      process: 'Czochralski ingot slicing, CMP polishing, epi growth, well implantation.',
      dpaNote: 'Reference plane for mechanical cross-section grinding; supports heat spreading out of active devices.'
    },
    {
      id: 'sti',
      name: 'STI / Field Oxide (SiO₂)',
      zOrder: 1,
      thicknessUm: 0.45,
      material: 'Thermal / HDP-CVD SiO₂',
      color: '#475569',
      process: 'Trench etch or LOCOS oxidation isolates neighboring transistors.',
      dpaNote: 'Topography from field oxide steps is the classic root cause of poor Al step coverage in upper metal.'
    },
    {
      id: 'poly',
      name: 'Poly Gate & Contacts',
      zOrder: 2,
      thicknessUm: 0.25,
      material: 'Doped Polysilicon / Silicide + W Contacts',
      color: '#64748b',
      process: 'Gate oxide growth, poly deposition/etch, spacer formation, contact plug fill.',
      dpaNote: 'Exposed after glassivation/metal stripping to check gate ESD damage or oxide pinholes.'
    },
    {
      id: 'ild0',
      name: 'ILD0 / PMD Dielectric',
      zOrder: 3,
      thicknessUm: 0.70,
      material: 'BPSG / TEOS SiO₂ (planarized)',
      color: '#38bdf8',
      process: 'Pre-metal dielectric deposition + reflow or CMP to soften underlying topography.',
      dpaNote: 'Check steepness (>70° walls accelerate Al shadowing during PVD sputter deposition).'
    },
    {
      id: 'm1',
      name: 'Metal 1 (M1 Local Interconnect)',
      zOrder: 4,
      thicknessUm: 0.65,
      material: 'TiN / Al-1%Si / TiN or Cu',
      color: '#94a3b8',
      process: 'PVD sputter (Al) or dual-damascene plating (Cu) + photolithography/etch.',
      dpaNote: 'Primary local routing layer; acts as an alternate parallel current path if M2 thins or opens.'
    },
    {
      id: 'via1',
      name: 'ILD1 & Via 1 (W-Plug Array)',
      zOrder: 5,
      thicknessUm: 0.85,
      material: 'SiO₂ + CVD W Plug / TiN Liner',
      color: '#cbd5e1',
      process: 'Inter-metal dielectric deposition, via etch, Ti/TiN liner, W fill + CMP.',
      dpaNote: 'Keyhole voids or incomplete liner coverage drive high contact resistance & current crowding into edge vias.'
    },
    {
      id: 'm2',
      name: 'Metal 2 (M2 Signal / Bus)',
      zOrder: 6,
      thicknessUm: 0.90,
      material: 'Al-1%Si or Cu (Mid-Level Bus)',
      color: '#e2e8f0',
      process: 'Higher-current intermediate metal; crosses oxide/M1 topography steps.',
      dpaNote: 'Frequent TM 2018 SEM cross-section target for step-coverage thinning (<50% wall / <30% reject).'
    },
    {
      id: 'via2',
      name: 'ILD2 & Via 2 (Power Redistribution)',
      zOrder: 7,
      thicknessUm: 0.95,
      material: 'SiO₂ + CVD W Plug Array',
      color: '#cbd5e1',
      process: 'Connects thick top power metal (M3) down into M2/M1 current-spreading grid.',
      dpaNote: 'Inspect in DPA for via pullout, delamination, or EM voiding directly beneath the plug.'
    },
    {
      id: 'm3',
      name: 'Metal 3 (M3 Top Power / Pad)',
      zOrder: 8,
      thicknessUm: 1.40,
      material: 'Thick Al-1%Si or Cu',
      color: '#f1f5f9',
      process: 'Thickest metallization layer for bond pads, global VDD/VSS buses, and current distribution.',
      dpaNote: 'Carries bond-wire current downward into stacked vias; probe marks & thinning affect entire fan-out.'
    },
    {
      id: 'passivation',
      name: 'Passivation (Si₃N₄ / SiO₂)',
      zOrder: 9,
      thicknessUm: 0.80,
      material: 'PECVD SiO₂ + Si₃N₄ Overcoat',
      color: '#7dd3fc',
      process: 'Final hermeticity/scratch barrier deposited over top metal, opened only at bond pads.',
      dpaNote: 'Stripped via plasma/wet etch during DPA to inspect underlying metal micro-cracks and EM hillocks.'
    }
  ];

  var EXAMPLES = [
    {
      id: 'al_step_oxide',
      name: 'Al-1%Si Over Steep Oxide Step',
      shortName: 'Oxide Step Thinning',
      metalId: 'al_si',
      currentMa: 28,
      widthUm: 4.0,
      thickUm: 0.90,
      stepCovPct: 36,
      voidPct: 12,
      tempC: 110,
      viaCount: 3,
      summary: 'Classic MIL-STD-883 TM 2018 SEM failure: PVD aluminum shadows over a steep oxide step, thinning wall metal to <50% nominal and multiplying current density J.',
      camPreset: 'step',
      cutPct: 50,
      explodePct: 0,
      clause: 'MIL-STD-883 TM 2018 §3.3'
    },
    {
      id: 'dual_via_array',
      name: 'Stacked W-Plug Via Array (M1–V1–M2–V2–M3)',
      shortName: 'Via Crowding',
      metalId: 'w_via',
      currentMa: 34,
      widthUm: 5.0,
      thickUm: 0.90,
      stepCovPct: 68,
      voidPct: 28,
      tempC: 125,
      viaCount: 4,
      summary: 'When one via in a redundant stacked array voids or degrades, current crowds into the remaining edge vias and heats adjacent M1/M2 landing pads.',
      camPreset: 'cross',
      cutPct: 48,
      explodePct: 25,
      clause: 'MIL-STD-883 TM 2018 / JEDEC JEP122'
    },
    {
      id: 'cu_damascene_bar',
      name: 'Cu Dual-Damascene Barrier / Seed Void',
      shortName: 'Cu Barrier Void',
      metalId: 'cu_dam',
      currentMa: 65,
      widthUm: 3.5,
      thickUm: 0.85,
      stepCovPct: 78,
      voidPct: 40,
      tempC: 115,
      viaCount: 3,
      summary: 'A liner/seed void beneath M2 chokes cross-section in a high-density Cu line. Current detours through higher-resistance TaN liner and parallel M1/M3 buses.',
      camPreset: 'iso',
      cutPct: 62,
      explodePct: 35,
      clause: 'JEDEC JEP122H (EM / SM)'
    },
    {
      id: 'power_metal_notch',
      name: 'Notched High-Current Al Power Bus',
      shortName: 'Power Bus Notch',
      metalId: 'al_si',
      currentMa: 90,
      widthUm: 10.0,
      thickUm: 1.20,
      stepCovPct: 62,
      voidPct: 38,
      tempC: 130,
      viaCount: 4,
      summary: 'A localized scratch/etch notch pinches a wide VDD bus, spiking local J = I/A, triggering Joule self-heating (I²R) and accelerating electromigration.',
      camPreset: 'top',
      cutPct: 100,
      explodePct: 10,
      clause: 'MIL-STD-883 TM 2010 §3.2 / TM 2018'
    },
    {
      id: 'bondpad_reroute',
      name: 'Bond-Pad to M2/M1 Current Fan-Out',
      shortName: 'Pad Fan-Out',
      metalId: 'al_si',
      currentMa: 48,
      widthUm: 6.0,
      thickUm: 1.00,
      stepCovPct: 74,
      voidPct: 10,
      tempC: 95,
      viaCount: 4,
      summary: 'Shows how bond-wire current lands on M3, funnels through parallel W-plug vias into M2 and M1, and redistributes whenever any intermediate layer thins.',
      camPreset: 'iso',
      cutPct: 100,
      explodePct: 65,
      clause: 'MIL-STD-883 TM 2010 §3.3'
    }
  ];

  var TUTORIALS = [
    {
      id: 'tut_stack',
      title: '1. Wafer & Die Stack-Up Construction',
      badge: 'Foundations',
      steps: [
        {
          heading: 'Bottom-Up Layering on Silicon',
          body: 'Microcircuits are built from the silicon wafer upward: doped transistors sit in the Si bulk, isolated by STI/field oxide (SiO₂), topped by polysilicon gates and pre-metal dielectric (ILD0).',
          action: { preset: 'iso', explodePct: 80, cutPct: 100, stepCovPct: 80, voidPct: 0, exampleId: 'bondpad_reroute' }
        },
        {
          heading: 'Multi-Level Metal & W-Plug Vias',
          body: 'M1 handles dense local wiring, M2 routes intermediate buses, and thick M3 carries global power and bond pads. Vertical tungsten (W) vias bridge dielectric layers between metals.',
          action: { preset: 'cross', explodePct: 50, cutPct: 50, stepCovPct: 75, voidPct: 0, exampleId: 'dual_via_array' }
        },
        {
          heading: 'Passivation Overcoat',
          body: 'A protective SiO₂ / Si₃N₄ passivation layer seals the top metal against scratches and moisture, opened only at bond pads. DPA labs strip or cross-section this to inspect underneath.',
          action: { preset: 'iso', explodePct: 25, cutPct: 100, stepCovPct: 75, voidPct: 0, exampleId: 'bondpad_reroute' }
        }
      ]
    },
    {
      id: 'tut_j_formula',
      title: '2. Current Density (J = I / A) & Thinning',
      badge: 'Physics',
      steps: [
        {
          heading: 'Area Shrinks, Density Spikes',
          body: 'Current density J = I / (w × t_eff). Keeping current I constant while thinning metal thickness t_eff by 50% doubles J locally—even though average trace width looks fine top-down.',
          action: { preset: 'step', explodePct: 0, cutPct: 50, stepCovPct: 50, voidPct: 0, exampleId: 'al_step_oxide' }
        },
        {
          heading: 'Black’s Equation & Life Collapse',
          body: 'Electromigration lifetime follows MTTF = A₀ · J^(-n) · exp(Ea / kT). Because J is raised to power n ≈ 2 for Al, doubling J cuts life by ~4×—before Joule self-heating (I²R) makes it even worse.',
          action: { preset: 'step', explodePct: 0, cutPct: 50, stepCovPct: 28, voidPct: 20, exampleId: 'al_step_oxide' }
        }
      ]
    },
    {
      id: 'tut_step_cov',
      title: '3. Step Coverage Over Oxide Steps (TM 2018)',
      badge: 'DPA Failures',
      steps: [
        {
          heading: 'Shadowing During PVD Sputtering',
          body: 'Line-of-sight sputtered Al builds thick on flat tops (t_nom) but deposits thinly along steep vertical oxide walls (t_step). Step coverage % = (t_step / t_nom) × 100%.',
          action: { preset: 'step', explodePct: 0, cutPct: 50, stepCovPct: 36, voidPct: 0, exampleId: 'al_step_oxide' }
        },
        {
          heading: 'MIL-STD-883 TM 2018 Criteria',
          body: '≥50% step coverage is typically acceptable for high-rel builds, 30–49% is marginal/risk-flagged, and <30% (or micro-cracks at the step base) is a hard DPA reject.',
          action: { preset: 'cross', explodePct: 0, cutPct: 48, stepCovPct: 24, voidPct: 18, exampleId: 'al_step_oxide' }
        }
      ]
    },
    {
      id: 'tut_reroute',
      title: '4. Adjacent-Layer Current Redistribution',
      badge: 'Simulation',
      steps: [
        {
          heading: 'Balanced Parallel Paths',
          body: 'When M1, M2, and M3 are healthy and connected by redundant vias, current shares smoothly across all metal layers in proportion to each layer’s conductance (w × t / ρ).',
          action: { preset: 'iso', explodePct: 45, cutPct: 100, stepCovPct: 85, voidPct: 0, exampleId: 'bondpad_reroute' }
        },
        {
          heading: 'Thinning M2 Forces Shunting to M1 & M3',
          body: 'As M2 thins or develops a void, its resistance spikes. Watch the animated flow particles slow in M2 and accelerate into adjacent M1/M3 layers through the vertical vias—overloading neighbors!',
          action: { preset: 'cross', explodePct: 35, cutPct: 52, stepCovPct: 32, voidPct: 45, exampleId: 'cu_damascene_bar' }
        }
      ]
    },
    {
      id: 'tut_dpa_prep',
      title: '5. How DPA Cross-Sections Are Made',
      badge: 'Lab Practice',
      steps: [
        {
          heading: 'Coarse Grind & Fine Polish (Mechanical)',
          body: 'Samples are potted in epoxy, ground flat to the target bus with SiC papers, then polished with 1 µm → 0.05 µm diamond/alumina slurries. Slide the Cut Plane to mimic progressive polishing.',
          action: { preset: 'cross', explodePct: 0, cutPct: 50, stepCovPct: 42, voidPct: 10, exampleId: 'al_step_oxide' }
        },
        {
          heading: 'FIB Milling for Sub-Micron Precision',
          body: 'Focused Ion Beam (Ga⁺) cuts crisp vertical trenches directly across a suspect via or step wall without mechanical smearing, revealing true film thickness, barrier liners, and keyhole voids.',
          action: { preset: 'step', explodePct: 15, cutPct: 48, stepCovPct: 34, voidPct: 26, exampleId: 'dual_via_array' }
        }
      ]
    }
  ];

  var DPA_PREP_STEPS = [
    {
      step: '1. Non-Destructive Survey',
      detail: 'Perform optical inspection (TM 2010), X-ray (TM 2012), and acoustic microscopy (TM 2030) to record external anomalies and locate target metallization buses before cutting.'
    },
    {
      step: '2. Delid & Glassivation Strip',
      detail: 'Decap hermetic lid cleanly. For top-down SEM step-coverage views, remove Si₃N₄/SiO₂ passivation with controlled CF₄/O₂ plasma etch so Al metal is not attacked.'
    },
    {
      step: '3. Epoxy Potting & Alignment',
      detail: 'Mount die vertically or at a slight bevel in low-shrinkage vacuum-degassed epoxy, aligning the target oxide step or via row parallel to the polishing plane.'
    },
    {
      step: '4. Mechanical Polish or FIB Trench',
      detail: 'Step-grind down to the target trace using SiC grit (400 → 1200) and diamond slurry (6 µm → 0.25 µm), OR use a Ga⁺ Focused Ion Beam (FIB) for smear-free sub-µm cross-sections.'
    },
    {
      step: '5. Light Metal Etch (Optional Decoration)',
      detail: 'Brief selective dielectric etch highlights SiO₂ steps, TiN barrier liners, and W-plug interfaces under FESEM.'
    },
    {
      step: '6. FESEM Measurement (TM 2018)',
      detail: 'Tilt 0–30° at 10,000×–50,000×. Measure flat top thickness t_nom and minimum wall thickness t_step. Compute Step Coverage % = (t_step / t_nom) × 100%.'
    }
  ];

  var FAULT_PRESETS = [
    {
      id: 'nominal',
      label: 'Healthy Planarized',
      faultType: 'none',
      stepCovPct: 86,
      stepAngleDeg: 52,
      voidPct: 0,
      emAgePct: 0,
      note: 'CMP-planarized dielectric yields ≥85% conformal wall coverage with balanced M1/M2/M3 current sharing.'
    },
    {
      id: 'step_thin',
      label: 'Oxide Step Mousebite',
      faultType: 'step_thin',
      stepCovPct: 28,
      stepAngleDeg: 82,
      voidPct: 22,
      emAgePct: 18,
      note: 'Steep 82° oxide wall shadows PVD Al deposition, pinching M2 to 28% with a step-base mousebite notch.'
    },
    {
      id: 'keyhole_via',
      label: 'W-Plug Keyhole Void',
      faultType: 'keyhole_via',
      stepCovPct: 68,
      stepAngleDeg: 66,
      voidPct: 42,
      emAgePct: 25,
      note: 'Center W-plug void opens a vertical path, forcing current to crowd into outer redundant vias.'
    },
    {
      id: 'corner_crowd',
      label: 'Corner Current Crowding',
      faultType: 'corner_crowd',
      stepCovPct: 44,
      stepAngleDeg: 78,
      voidPct: 16,
      emAgePct: 30,
      note: 'Sharp 90° bend + step entry packs electron flux along the inner corner, triggering localized Joule heating.'
    },
    {
      id: 'em_drift',
      label: 'EM Drift Void',
      faultType: 'em_drift',
      stepCovPct: 40,
      stepAngleDeg: 76,
      voidPct: 48,
      emAgePct: 72,
      note: 'Downstream electromigration void grows across M2, raising R(t) and shunting current onto M1 & M3.'
    },
    {
      id: 'interlayer_short',
      label: 'Hillock / Inter-Layer Short',
      faultType: 'interlayer_short',
      stepCovPct: 58,
      stepAngleDeg: 70,
      voidPct: 14,
      emAgePct: 55,
      note: 'Compressive EM stress extrudes a metallic hillock across ILD1, creating a parasitic shunt short from M2 to M1.'
    }
  ];

  var DPA_STAGE_MODES = [
    { id: 'intact', label: '0. Intact Die', cutPct: 100, showPass: true, potting: false, stain: false, fib: false, desc: 'As-received die sealed under Si₃N₄/SiO₂ passivation.' },
    { id: 'decap', label: '1. Decap / Strip', cutPct: 92, showPass: false, potting: false, stain: false, fib: false, desc: 'Hermetic lid opened and glassivation stripped via CF₄/O₂ plasma to expose top M3 buses.' },
    { id: 'potting', label: '2. Epoxy Potting', cutPct: 86, showPass: false, potting: true, stain: false, fib: false, desc: 'Die mounted in vacuum-degassed low-shrinkage epoxy aligned parallel to the target step.' },
    { id: 'polish', label: '3. Grind / Polish', cutPct: 54, showPass: false, potting: true, stain: false, fib: false, desc: 'SiC grinding + diamond slurry reaches the mid-bus cross-section plane. Check bevel angle!' },
    { id: 'stain', label: '4. Chemical Stain', cutPct: 50, showPass: false, potting: true, stain: true, fib: false, desc: 'Selective dielectric etch highlights SiO₂ steps, TiN/TaN barrier liners, and W-plug interfaces.' },
    { id: 'fib', label: '5. FIB / SEM Trench', cutPct: 46, showPass: false, potting: true, stain: true, fib: true, desc: 'Ga⁺ Focused Ion Beam mills a smear-free vertical trench across the suspect step wall or via.' }
  ];

  function getMetalById(id) {
    for (var i = 0; i < METALS.length; i += 1) {
      if (METALS[i].id === id) return METALS[i];
    }
    return METALS[0];
  }

  function getExampleById(id) {
    for (var i = 0; i < EXAMPLES.length; i += 1) {
      if (EXAMPLES[i].id === id) return EXAMPLES[i];
    }
    return EXAMPLES[0];
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /**
   * Computes physically grounded current density, Black's Eq MTTF ratio,
   * Joule self-heating ΔT, TM 2018 step-coverage verdict, and adjacent-layer
   * current redistribution percentages (M3, M2, M1 summing to 100%).
   */
  function numOr(val, def) {
    if (val === null || val === undefined || val === '') return def;
    var n = Number(val);
    return Number.isFinite(n) ? n : def;
  }

  function computeMetrics(params) {
    var p = params || {};
    var metal = getMetalById(p.metalId);

    // Zero-safe parameter parsing (preserves explicit 0 values!)
    var currentMa = clamp(numOr(p.currentMa, 28), 0, 500);
    var widthUm = clamp(numOr(p.widthUm, 4), 0.2, 200);
    var thickUm = clamp(numOr(p.thickUm, 0.9), 0.05, 20);
    var lineLengthUm = clamp(numOr(p.lineLengthUm, 40), 2, 500);
    var stepCovPct = clamp(numOr(p.stepCovPct, 100), 1, 100);
    var stepAngleDeg = clamp(numOr(p.stepAngleDeg, 78), 40, 88);
    var voidPct = clamp(numOr(p.voidPct, 0), 0, 90);
    var emAgePct = clamp(numOr(p.emAgePct, 0), 0, 100);
    var faultType = p.faultType || 'none';
    var polishBevelDeg = clamp(numOr(p.polishBevelDeg, 0), 0, 35);
    var tempC = clamp(numOr(p.tempC, 100), 25, 300);
    var viaCount = Math.max(1, Math.min(16, Math.round(numOr(p.via2Count != null ? p.via2Count : p.viaCount, 3))));
    var grainMode = p.grainMode === 'bamboo' ? 'bamboo' : 'poly';
    var waveformMode = p.waveformMode || 'dc';
    var dutyPct = clamp(numOr(p.dutyPct, 50), 5, 100);
    var freqHz = clamp(numOr(p.freqHz, 1000), 1, 1e7);
    var dRRcrit = clamp(numOr(p.dRRcrit, 0.20), 0.02, 2.0);
    var targetLifeHrs = clamp(numOr(p.targetLifeHrs, 87600), 100, 1e7);

    // Optional calibrated Black's Eq & stack-up overrides
    var eaEv = numOr(p.eaOverrideEv, metal.eaEv);
    var nExp = numOr(p.nOverride, metal.nExp);
    var a0Black = numOr(p.a0Override, metal.a0Black || 2.0e-3);
    var tcrEff = numOr(p.tcrOverride, metal.tcr);
    var blechCritEff = numOr(p.blechCritOverride, metal.blechCrit || 3000);
    var widthScale = clamp(numOr(p.metalWidthScale, 1.0), 0.4, 2.5);
    widthUm = clamp(widthUm * widthScale, 0.2, 200);

    var Solver = (typeof self !== 'undefined' && self.CurrentDensity3dSolver)
      ? self.CurrentDensity3dSolver
      : (typeof require === 'function' ? (function () { try { return require('./current-density-3d-solver.js'); } catch (_e) { return null; } }()) : null);

    var currentA = currentMa * 1e-3;
    var areaNomUm2 = widthUm * thickUm;
    var tStepUm = thickUm * (stepCovPct / 100);
    var cosBevel = Math.max(0.5, Math.cos((polishBevelDeg * Math.PI) / 180));
    var tApparentUm = tStepUm / cosBevel;
    var bevelErrorPct = ((tApparentUm - tStepUm) / Math.max(1e-6, tStepUm)) * 100;

    // 1. Nominal M2 current density (exact J = I / A)
    var jNomMA = currentA / (areaNomUm2 * 1e-8) / 1e6;

    // 2. JEDEC JEP122 waveform decomposition (exact J_avg & J_rms; zero double-counting)
    var wf = Solver
      ? Solver.computeWaveform(waveformMode, dutyPct, freqHz, jNomMA)
      : { mode: waveformMode, dutyPct: dutyPct, freqHz: freqHz, jAvgMA: jNomMA, jRmsMA: jNomMA, recoveryFactor: 1.0, modelLabel: 'DC exact' };

    // 3. Temperature-dependent resistivity ρ(T) = ρ₀[1 + α(T - 25°C)]
    var rho = metal.rhoOhmCm * Math.max(0.2, 1 + tcrEff * (tempC - 25));

    // 4. Time-dependent 1D Korhonen stress-diffusion PDE (evolves void & ΔR/R criterion)
    var korhonen = Solver
      ? Solver.solveKorhonen1D({
          lineLengthUm: lineLengthUm,
          tempC: tempC,
          jAvgMA: wf.jAvgMA,
          rhoOhmCm: rho,
          eaEv: eaEv,
          zStar: metal.zStar || 4.0,
          bulkModGPa: metal.bulkModGPa || 50,
          omegaM3: metal.omegaM3 || 1.66e-29,
          sigmaCritMPa: metal.sigmaCritMPa || 400,
          dRRcrit: dRRcrit,
          voidPct: voidPct,
          emAgePct: emAgePct,
          targetHrs: targetLifeHrs
        })
      : { profile: [], cathodeTensileMPa: 0, anodeCompMPa: 0, stressMaxMPa: 100, sigmaCritMPa: 400, nucleated: false, voidLenFrac: voidPct / 100, dRR: 0, dRRcrit: dRRcrit, failed: false, tNucHrs: Infinity, modelSource: 'Unavailable' };

    var effectiveVoidPct = clamp(Math.max(voidPct, korhonen.voidLenFrac * 100), 0, 96);
    var effFactor = Math.max(0.01, (stepCovPct / 100) * (1 - effectiveVoidPct / 100));
    var areaEffUm2 = areaNomUm2 * effFactor;
    var jEffBaseMA = currentA / (areaEffUm2 * 1e-8) / 1e6;

    // 5. Unified 6-node Kirchhoff resistive network (G·V = I) for M1/M2/M3 & Via1/Via2
    var net = Solver
      ? Solver.solveResistiveNetwork({
          currentMa: currentMa,
          widthUm: widthUm,
          thickUm: thickUm,
          lineLengthUm: lineLengthUm,
          stepCovPct: stepCovPct,
          voidSpanFrac: effectiveVoidPct / 100,
          viaCount: viaCount,
          rhoOhmCm: rho,
          faultType: faultType
        })
      : { rTotalOhm: 1, rM2Ohm: 1, rM2NomOhm: 1, deltaRR: 0, iM3Ma: currentMa * 0.4, iM2Ma: currentMa * 0.3, iM1Ma: currentMa * 0.3, iPerVia2Ma: currentMa * 0.2, iPerVia1Ma: currentMa * 0.1, viaEff: viaCount, shareM3: 40, shareM2: 30, shareM1: 30, kclErrPct: 0 };

    // 6. Blech check uses TRUE average DC current density in target M2 line (NOT corner peak!)
    var jM2AvgDcMA = wf.mode === 'ac' ? 0 : ((net.iM2Ma * 1e-3) / (areaNomUm2 * 1e-8) / 1e6) * (wf.mode === 'pulsed' ? wf.dutyPct / 100 : 1.0);
    var blech = Solver
      ? Solver.computeBlech(jM2AvgDcMA, lineLengthUm, blechCritEff)
      : { lineLengthUm: lineLengthUm, jLineAvgMA: jM2AvgDcMA, jLAcm: jM2AvgDcMA * lineLengthUm * 100, blechCritAcm: blechCritEff, immortal: false, marginRatio: 1.0 };

    // 7. 2D FVM Laplace + Fourier Joule heating solver (skipped during fast Monte Carlo inner loop if skipPDE=true)
    var pde = null;
    if (Solver && !p.skipPDE) {
      var pdeKey = [
        metal.id, metal.arch || 'subtractive', Math.round(stepCovPct), Math.round(effectiveVoidPct),
        Math.round(stepAngleDeg), Math.round(tempC), widthUm.toFixed(1), thickUm.toFixed(2),
        lineLengthUm.toFixed(0), (wf.jRmsMA).toFixed(3)
      ].join('|');
      if (computeMetrics._lastPdeKey === pdeKey && computeMetrics._lastPde) {
        pde = computeMetrics._lastPde;
      } else {
        pde = Solver.solve2DElectroThermal({
          nx: p.nx || 64, ny: p.ny || 24,
          widthUm: widthUm,
          thickUm: thickUm,
          lineLengthUm: lineLengthUm,
          stepCovPct: stepCovPct,
          voidSpanFrac: effectiveVoidPct / 100,
          stepAngleDeg: stepAngleDeg,
          arch: metal.arch || 'subtractive',
          tempC: tempC,
          rhoOhmCm: metal.rhoOhmCm,
          tcr: metal.tcr,
          tMeltC: metal.tMeltC || 660,
          kMetalWmK: metal.kMetalWmK || 237,
          jRmsMA: wf.jRmsMA
        });
        computeMetrics._lastPdeKey = pdeKey;
        computeMetrics._lastPde = pde;
      }
    }

    // Sharp corner peak is reported as area-averaged window peak from PDE (or exact analytical I/A_eff when skipPDE)
    var jPeakMA = pde ? Math.max(jEffBaseMA, pde.jWindowAvgMA) : jEffBaseMA;
    var jRawMaxMA = pde ? pde.jRawMaxMA : jEffBaseMA;
    var windowAreaUm2 = pde ? pde.windowAreaUm2 : areaEffUm2;

    // 8. Coupled Joule heating (sourced 1D oxide thermal resistance fallback when skipPDE=true)
    //    q = ρ · J_rms², ΔT = q · t_metal · (t_ox / k_SiO2) [Physical Fourier 1D conduction]
    var rThOx = 1.5e-6 / 1.4; // m²·K/W
    var jRmsEffAm2 = (jEffBaseMA * (wf.jRmsMA / Math.max(1e-9, jNomMA || 1))) * 1e10;
    var deltaT1D = (rho * 1e-2) * jRmsEffAm2 * jRmsEffAm2 * (thickUm * 1e-6) * rThOx;
    var deltaT = clamp(pde ? pde.deltaTMax : deltaT1D, 0, (metal.tMeltC || 660) + 200);
    var tMaxC = tempC + deltaT;
    var thermalRunaway = tMaxC >= (metal.tMeltC || 660);

    // 9. Black's Equation MTTF — each factor applied EXACTLY ONCE (no double counting!)
    //    MTTF = (A0 * J_em^(-n) * exp(Ea / (kB * T_eff_K))) * recoveryFactor * grainMult
    var grainMult = grainMode === 'bamboo' ? 2.4 : 1.0; // [Empirical: bamboo grain-boundary suppression]
    var jEmMA = Math.max(1e-4, jPeakMA * (jNomMA > 0 ? wf.jAvgMA / jNomMA : 0));
    var tempEffK = tMaxC + 273.15;
    var tempNomK = tempC + 273.15;
    var mttfNomHrs = currentMa <= 0
      ? 1e9
      : (a0Black * Math.pow(Math.max(1e-4, jNomMA), -nExp) * Math.exp(eaEv / (KB_EV * tempNomK)));
    var mttfEffRaw = (currentMa <= 0 || wf.mode === 'ac')
      ? 1e9
      : (a0Black * Math.pow(jEmMA, -nExp) * Math.exp(eaEv / (KB_EV * tempEffK)) * wf.recoveryFactor * grainMult);
    var mttfEffHrs = currentMa <= 0 ? 1e9 : clamp(mttfEffRaw, 1, 1e9);
    var lifeDegradeX = currentMa <= 0 ? 1.0 : clamp(mttfNomHrs / Math.max(1e-6, mttfEffRaw), 0.01, 1e6);

    // 10. Full path current densities (derived strictly from KCL resistive network!)
    var wireDiaUm = 25.4;
    var areaWireUm2 = Math.PI * Math.pow(wireDiaUm * 0.5, 2);
    var areaBallUm2 = Math.PI * Math.pow(wireDiaUm * 1.25, 2);
    var areaM3Um2 = widthUm * (thickUm * 1.45);
    var areaM1Um2 = widthUm * (thickUm * 0.85);
    var viaAreaUm2 = 1.2 * 1.2;

    var jWireMA = currentA / (areaWireUm2 * 1e-8) / 1e6;
    var jBallMA = currentA / (areaBallUm2 * 1e-8) / 1e6;
    var jM3MA = (net.iM3Ma * 1e-3) / (areaM3Um2 * 1e-8) / 1e6;
    var jM1MA = (net.iM1Ma * 1e-3) / (areaM1Um2 * 1e-8) / 1e6;
    var jVia2MA = (net.iPerVia2Ma * 1e-3) / (viaAreaUm2 * 1e-8) / 1e6;
    var jVia1MA = (net.iPerVia1Ma * 1e-3) / (viaAreaUm2 * 1e-8) / 1e6;

    // 11. Separate verdicts with explicit limit, source & margin %
    var stepStatus = stepCovPct >= 50 ? 'PASS' : (stepCovPct >= 30 ? 'MARGINAL' : 'REJECT');
    var jRatio = jPeakMA / Math.max(0.05, metal.jMaxMA);
    var jStatus = jRatio <= 1.0 ? 'PASS' : (jRatio <= 1.5 ? 'MARGINAL' : 'REJECT');
    var tLimitC = (metal.tMeltC || 660) * 0.55; // Conservative thermal derating threshold [Empirical]
    var thermalStatus = thermalRunaway ? 'REJECT' : (tMaxC <= Math.min(200, tLimitC) ? 'PASS' : (tMaxC <= tLimitC ? 'MARGINAL' : 'REJECT'));
    var linerShunted = Boolean(effectiveVoidPct >= 80 || (pde && pde.linerShunted));
    var emStatus = (thermalRunaway || linerShunted || korhonen.failed)
      ? 'REJECT'
      : (blech.immortal || mttfEffHrs >= targetLifeHrs ? 'PASS' : (mttfEffHrs >= targetLifeHrs * 0.25 ? 'MARGINAL' : 'REJECT'));

    var allStatuses = [stepStatus, jStatus, thermalStatus, emStatus];
    var overallStatus = (allStatuses.indexOf('REJECT') >= 0 || faultType === 'interlayer_short')
      ? 'REJECT'
      : (allStatuses.indexOf('MARGINAL') >= 0 ? 'MARGINAL' : 'PASS');

    var verdicts = {
      step: {
        label: 'Step Coverage',
        status: stepStatus,
        value: stepCovPct,
        limit: 50,
        unit: '%',
        marginPct: ((stepCovPct - 50) / 50) * 100,
        source: 'MIL-STD-883 TM 2018 §3.3'
      },
      j: {
        label: 'Current Density J',
        status: jStatus,
        value: jPeakMA,
        limit: metal.jMaxMA,
        unit: 'MA/cm²',
        marginPct: ((metal.jMaxMA - jPeakMA) / metal.jMaxMA) * 100,
        source: 'QML-V / JEP122 design limit [Empirical]'
      },
      thermal: {
        label: 'Peak Temperature',
        status: thermalStatus,
        value: tMaxC,
        limit: metal.tMeltC || 660,
        unit: '°C',
        marginPct: (((metal.tMeltC || 660) - tMaxC) / (metal.tMeltC || 660)) * 100,
        source: 'Melting limit (Fourier q=ρJ², k_SiO2=1.4 W/m·K)'
      },
      em: {
        label: 'EM Lifetime / ΔR',
        status: emStatus,
        value: mttfEffHrs,
        limit: targetLifeHrs,
        unit: 'hr',
        marginPct: blech.immortal ? 100 : (((mttfEffHrs - targetLifeHrs) / targetLifeHrs) * 100),
        source: 'Black Eq + 1D Korhonen ΔR/R ≤ ' + Math.round(dRRcrit * 100) + '%'
      }
    };

    var pathStages = [
      { id: 'wire', label: '1 mil Au Wire', jMA: jWireMA, limitMA: 1.2 },
      { id: 'ball', label: 'Ball Bond Pad', jMA: jBallMA, limitMA: 0.8 },
      { id: 'm3', label: 'M3 Power Bus', jMA: jM3MA, limitMA: metal.jMaxMA },
      { id: 'via2', label: 'Via 2 (W-Plug)', jMA: jVia2MA, limitMA: 0.8 },
      { id: 'm2_step', label: 'M2 Step Wall', jMA: jPeakMA, limitMA: metal.jMaxMA },
      { id: 'via1', label: 'Via 1 (W-Plug)', jMA: jVia1MA, limitMA: 0.8 },
      { id: 'm1', label: 'M1 Local Bus', jMA: jM1MA, limitMA: metal.jMaxMA }
    ];

    var probeSpecs = {
      bondwire: { title: '1 mil Au Bond Wire', tUm: 25.4, wUm: 25.4, areaUm2: areaWireUm2, iMa: currentMa, jMA: jWireMA, limitMA: 1.2, rOhm: 0.09, dT: deltaT * 0.08, note: 'Thermosonic Au wire; carries total pad current into M3.' },
      m3: { title: 'M3 Power Bus', tUm: thickUm * 1.45, wUm: widthUm, areaUm2: areaM3Um2, iMa: net.iM3Ma, jMA: jM3MA, limitMA: metal.jMaxMA, rOhm: net.rM3Ohm || 0, dT: deltaT * 0.25, note: 'Solved from 6-node KCL network (G·V = I).' },
      via2: { title: 'Via 2 (W-Plug Array)', tUm: 0.95, wUm: 1.2, areaUm2: viaAreaUm2, iMa: net.iPerVia2Ma, jMA: jVia2MA, limitMA: 0.8, rOhm: net.rVia2Ohm || 0, dT: deltaT * 0.42, note: 'Redundant plugs feeding M2/M1 (KCL conserved).' },
      m2: { title: 'M2 ' + (metal.arch === 'damascene' ? 'Cu Trench' : 'Step Wall'), tUm: tStepUm, wUm: widthUm, areaUm2: areaEffUm2, iMa: net.iM2Ma, jMA: jPeakMA, limitMA: metal.jMaxMA, rOhm: net.rM2Ohm || 0, dT: deltaT, note: (linerShunted ? 'LINER SHUNTED! ' : '') + (blech.immortal ? 'Blech Immortal.' : 'Korhonen ΔR/R=' + ((korhonen.dRR || 0) * 100).toFixed(1) + '%.') },
      via1: { title: 'Via 1 (TiN/W Plug)', tUm: 0.85, wUm: 1.2, areaUm2: viaAreaUm2, iMa: net.iPerVia1Ma, jMA: jVia1MA, limitMA: 0.8, rOhm: net.rVia1Ohm || 0, dT: deltaT * 0.30, note: 'Bridges M2 down to parallel M1 local bus.' },
      m1: { title: 'M1 Local Bus', tUm: thickUm * 0.85, wUm: widthUm, areaUm2: areaM1Um2, iMa: net.iM1Ma, jMA: jM1MA, limitMA: metal.jMaxMA, rOhm: net.rM1Ohm || 0, dT: deltaT * 0.32, note: 'Parallel shunt path solved from 6-node KCL network.' },
      poly: { title: 'Poly Gate / CMOS Active', tUm: 0.25, wUm: 1.0, areaUm2: 0.25, iMa: currentMa * 0.1, jMA: (currentMa * 0.1 * 1e-3) / (0.25e-8) / 1e6, limitMA: 1.5, rOhm: 12.0, dT: deltaT * 0.18, note: 'Silicided polysilicon gate + W contact plugs to M1.' },
      substrate: { title: 'Si Bulk Substrate', tUm: 350, wUm: 1200, areaUm2: 420000, iMa: 0, jMA: 0, limitMA: 10, rOhm: 0.2, dT: 0, note: 'Isothermal heat-sink reference plane (T_amb = ' + tempC + ' °C).' }
    };

    var rRatio = (net.rM2NomOhm && net.rM2NomOhm > 0) ? (net.rM2Ohm / net.rM2NomOhm) : (1 / effFactor);

    return {
      metal: metal,
      areaNomUm2: areaNomUm2,
      areaEffUm2: areaEffUm2,
      stepAngleDeg: stepAngleDeg,
      tStepUm: tStepUm,
      tApparentUm: tApparentUm,
      bevelErrorPct: bevelErrorPct,
      effectiveVoidPct: effectiveVoidPct,
      emAgePct: emAgePct,
      faultType: faultType,
      grainMode: grainMode,
      waveform: wf,
      blech: blech,
      korhonen: korhonen,
      network: net,
      pde: pde,
      linerShunted: linerShunted,
      thermalRunaway: thermalRunaway,
      tMaxC: tMaxC,
      rRatio: rRatio,
      rStepOhm: net.rM2Ohm || 0,
      effFactor: effFactor,
      jNomMA: jNomMA,
      jPeakMA: jPeakMA,
      jRawMaxMA: jRawMaxMA,
      windowAreaUm2: windowAreaUm2,
      jRatio: jRatio,
      deltaT: deltaT,
      lifeDegradeX: lifeDegradeX,
      mttfNomHrs: mttfNomHrs,
      mttfEffHrs: mttfEffHrs,
      shareM3: net.shareM3,
      shareM2: net.shareM2,
      shareM1: net.shareM1,
      iPerViaMa: net.iPerVia2Ma,
      viaEff: net.viaEff,
      jWireMA: jWireMA,
      jBallMA: jBallMA,
      jVia2MA: jVia2MA,
      jVia1MA: jVia1MA,
      pathStages: pathStages,
      probeSpecs: probeSpecs,
      stepStatus: stepStatus,
      jStatus: jStatus,
      thermalStatus: thermalStatus,
      emStatus: emStatus,
      overallStatus: overallStatus,
      verdicts: verdicts,
      empiricalTags: [
        'Black pre-factor A0 [Empirical / JEP122, calibratable]',
        'Pulsed/AC recovery multiplier [Empirical JEP122]',
        'Bamboo grain multiplier 2.4× [Empirical]',
        'QML-V J_max design limit [Empirical]'
      ]
    };
  }

  var FORENSIC_CASES = [
    { id: 'fc_1', lot: 'LOT-883A-14', metalId: 'al_si', thickUm: 1.00, stepCovPct: 24, stepAngleDeg: 84, voidPct: 8, emAgePct: 12, currentMa: 30, faultType: 'step_thin', cause: 'Step Shadowing', verdict: 'REJECT', hint: 'Steep 84° oxide step with extreme wall thinning (<30% nominal).' },
    { id: 'fc_2', lot: 'LOT-901B-07', metalId: 'al_cu', thickUm: 0.90, stepCovPct: 68, stepAngleDeg: 66, voidPct: 44, emAgePct: 20, currentMa: 36, faultType: 'keyhole_via', cause: 'Keyhole Void', verdict: 'REJECT', hint: 'Conformal wall passes (>50%), but center W-plug shows a severe void.' },
    { id: 'fc_3', lot: 'LOT-742C-29', metalId: 'al_si', thickUm: 1.10, stepCovPct: 41, stepAngleDeg: 76, voidPct: 42, emAgePct: 68, currentMa: 48, faultType: 'em_drift', cause: 'EM Void', verdict: 'REJECT', hint: 'Cathode-side mass depletion void after prolonged burn-in stress.' },
    { id: 'fc_4', lot: 'LOT-615D-03', metalId: 'cu_dam', thickUm: 0.85, stepCovPct: 78, stepAngleDeg: 58, voidPct: 2, emAgePct: 5, currentMa: 28, faultType: 'none', cause: 'Step Shadowing', verdict: 'PASS', hint: 'Healthy planarized dual-damascene trench meeting ≥50% TM 2018.' },
    { id: 'fc_5', lot: 'LOT-808E-11', metalId: 'al_si', thickUm: 0.95, stepCovPct: 38, stepAngleDeg: 79, voidPct: 4, emAgePct: 8, currentMa: 24, faultType: 'step_thin', cause: 'Step Shadowing', verdict: 'MARGINAL', hint: 'Wall thickness falls inside the 30–49% TM 2018 marginal risk band.' },
    { id: 'fc_6', lot: 'LOT-550F-41', metalId: 'al_si', thickUm: 0.90, stepCovPct: 52, stepAngleDeg: 72, voidPct: 62, emAgePct: 88, currentMa: 115, faultType: 'interlayer_short', cause: 'EOS', verdict: 'REJECT', hint: 'Severe fusing/overcurrent thermal spike & inter-layer extrusion.' }
  ];

  var QUIZ_QUESTIONS = [
    {
      q: 'If constant current I flows through an Al trace whose thickness over an oxide step thins to 25% of nominal, how much does peak current density J increase?',
      opts: ['2×', '4×', '8×', 'No change'],
      ans: 1,
      why: 'J = I / (w × t_eff). Reducing t_eff to 0.25× nominal multiplies J by 1 / 0.25 = 4× — and by Black’s equation (n ≈ 2), EM life collapses ~16× even before self-heating.'
    },
    {
      q: 'Under MIL-STD-883 TM 2018 (SEM inspection), what is the typical minimum acceptable metal step coverage over a steep oxide step for high-rel builds?',
      opts: ['≥ 20%', '≥ 30%', '≥ 50%', '≥ 90%'],
      ans: 2,
      why: '≥50% step coverage is typically passing; 30–49% is marginal/risk-flagged; <30% or micro-cracking at the step base is a hard DPA reject.'
    },
    {
      q: 'When M2 develops a void or severely thins over a step inside a parallel M1/M2/M3 stack-up, what happens to the current?',
      opts: ['Current stops completely', 'It shunts via W-plug vias into adjacent M1/M3 layers', 'It jumps into the SiO₂ dielectric', 'Nothing changes in adjacent layers'],
      ans: 1,
      why: 'Increased resistance in M2 forces current to redistribute through connecting vias into parallel lower-resistance M1 and M3 buses, risking crowding in edge vias.'
    }
  ];

  var THINNING_SITES = [
    {
      id: 'none',
      label: 'Healthy Die (Baseline)',
      shortLabel: 'Balanced',
      stageDesc: 'All metallization layers, vias, and bond pads meet nominal thickness across the die.',
      impactSummary: 'Balanced current sharing across Logic, SRAM, Analog/PLL, and Output Drivers with minimal IR drop.'
    },
    {
      id: 'pad_neck',
      label: 'VDD Pad / M3 Entry Neck',
      shortLabel: 'VDD Pad Neck',
      stageDesc: 'Thinning at the M3 bus exiting the VDD bond pad opening (series bottleneck for the entire die).',
      impactSummary: 'Series bottleneck: total die current must squeeze through the neck, raising IR drop and ΔT across every downstream block.'
    },
    {
      id: 'trunk_step',
      label: 'Main M3→M2 Trunk Step',
      shortLabel: 'Trunk Step',
      stageDesc: 'Oxide-step thinning on the central M2 power trunk feeding Logic and SRAM blocks.',
      impactSummary: 'Local resistance spikes on the main trunk, forcing extra current through the parallel M3 bypass and Via 2 edge plugs.'
    },
    {
      id: 'logic_m2',
      label: 'Logic Core M2 Branch',
      shortLabel: 'Logic M2',
      stageDesc: 'Steep topography thinning inside the high-density Logic Core M2 power stripe.',
      impactSummary: 'Logic Core voltage droops (timing risk), while parallel SRAM/Analog buses pick up a small shifted return share.'
    },
    {
      id: 'sram_via',
      label: 'SRAM Macro Via 2 Array',
      shortLabel: 'SRAM Via 2',
      stageDesc: 'Keyhole void / liner thinning in the Via 2 W-plug array supplying the SRAM macro.',
      impactSummary: 'Remaining healthy edge vias absorb crowded current, sharply increasing local Joule ΔT and reducing SRAM retention margin.'
    },
    {
      id: 'output_m1',
      label: 'Output Driver M1 Return Rail',
      shortLabel: 'VSS M1 Return',
      stageDesc: 'Thinning/voiding on the M1 ground-return rail connecting the Output Driver bank to VSS pads.',
      impactSummary: 'Raises ground bounce (ΔV_SS) on the return side, heating the VSS bond-pad entry and degrading noise margin chip-wide.'
    }
  ];

  function solveLinearFallback(A, b) {
    var n = b.length;
    var M = A.map(function (row) { return row.slice(); });
    var rhs = b.slice();
    for (var col = 0; col < n; col += 1) {
      var piv = col;
      var maxAbs = Math.abs(M[col][col]);
      for (var r = col + 1; r < n; r += 1) {
        if (Math.abs(M[r][col]) > maxAbs) { maxAbs = Math.abs(M[r][col]); piv = r; }
      }
      if (maxAbs < 1e-18) continue;
      if (piv !== col) {
        var tmp = M[col]; M[col] = M[piv]; M[piv] = tmp;
        var tr = rhs[col]; rhs[col] = rhs[piv]; rhs[piv] = tr;
      }
      var diag = M[col][col];
      for (var r2 = col + 1; r2 < n; r2 += 1) {
        var f = M[r2][col] / diag;
        if (f === 0) continue;
        for (var c2 = col; c2 < n; c2 += 1) M[r2][c2] -= f * M[col][c2];
        rhs[r2] -= f * rhs[col];
      }
    }
    var x = new Array(n).fill(0);
    for (var i = n - 1; i >= 0; i -= 1) {
      var sum = rhs[i];
      for (var j = i + 1; j < n; j += 1) sum -= M[i][j] * x[j];
      x[i] = Math.abs(M[i][i]) > 1e-18 ? sum / M[i][i] : 0;
    }
    return x;
  }

  /**
   * Dynamic DC resistor-network (nodal analysis) electro-thermal solver for the Full Die:
   * - Models each stage with temperature-dependent R(T) = R0 * [1 + α(T - T0)]
   * - Supports multi-site fault injection via params.fullDieThinSites (array) or params.fullDieThinSite
   * - Solves parallel M3 bypass / Via 2 edge plug redistribution around Main M3->M2 Trunk Step
   * - Solves parallel Logic M2 | SRAM Via 2 | Analog/PLL branches via G·V = I
   * - Computes 1D/2D lateral thermal crosstalk ΔT across adjacent CMOS wells & SRAM Via 2
   * - Evaluates per-stage Blech product (J·L) vs (J·L)_c so top status never contradicts REJECT rows
   */
  function computeFullDieModel(params, baseMetrics) {
    var p = params || {};
    var m = baseMetrics || computeMetrics(p);
    var metal = m.metal;
    var Solver = (typeof self !== 'undefined' && self.CurrentDensity3dSolver)
      ? self.CurrentDensity3dSolver
      : (typeof require === 'function' ? (function () { try { return require('./current-density-3d-solver.js'); } catch (_e) { return null; } }()) : null);
    var solveLin = (Solver && typeof Solver.solveLinearDense === 'function') ? Solver.solveLinearDense : solveLinearFallback;

    // Multi-site thinning selection (backward compatible with single fullDieThinSite)
    var thinSites = [];
    if (Array.isArray(p.fullDieThinSites)) {
      thinSites = p.fullDieThinSites.filter(function (s) { return s && s !== 'none'; });
    } else if (p.fullDieThinSite && p.fullDieThinSite !== 'none') {
      thinSites = [p.fullDieThinSite];
    }
    function isSiteDegraded(id) { return thinSites.indexOf(id) >= 0; }
    var primarySite = thinSites.length ? thinSites[0] : 'none';

    var covFrac = clamp(numOr(p.stepCovPct, 36) / 100, 0.10, 1.0);
    var voidFrac = clamp(numOr(m.effectiveVoidPct, 0) / 100, 0, 0.90);
    var thinFactor = thinSites.length === 0 ? 1.0 : Math.max(0.08, covFrac * (1 - voidFrac * 0.65));
    var totalI = Math.max(0.1, numOr(p.currentMa, 28) * 3.0);
    var tAmbC = numOr(p.tempC, 110);
    var tRefC = 25;
    var tcr = numOr(p.tcrOverride, metal.tcr || 0.0039);
    var rho0 = metal.rhoOhmCm;
    var a0 = numOr(p.a0Override, metal.a0Black || 2.0e-3);
    var nExp = numOr(p.nOverride, metal.nExp);
    var eaEv = numOr(p.eaOverrideEv, metal.eaEv);
    var blechCrit = numOr(p.blechCritOverride, metal.blechCrit || 3000);
    var lineLenOverride = numOr(p.lineLengthUm, 45);
    var widthScale = clamp(numOr(p.metalWidthScale, 1.0), 0.4, 2.5);
    var ildScale = clamp((numOr(p.ild0Um, 0.6) + numOr(p.ild1Um, 0.9) + numOr(p.ild2Um, 1.0)) / 2.5, 0.5, 2.5);
    var via2Count = Math.max(1, Math.min(16, Math.round(numOr(p.via2Count != null ? p.via2Count : p.viaCount, 4))));
    var rThOx = (1.5e-6 / 1.4) * ildScale; // m²·K/W scaled by ILD thickness

    var stageDefs = [
      { id: 'vdd_wire', label: 'VDD Au Bond Wires (×3)', layer: '1 mil Au', wUm: 3 * 25.4, tUm: 19.9, lenUm: 600, limitMA: 1.2, rhoBase: 2.4e-6, alpha: 0.0034, pos: [0.0, 0.5] },
      { id: 'pad_neck', label: 'VDD Pad / M3 Entry Neck', layer: 'M3', wUm: 12.0 * widthScale, tUm: 1.40, lenUm: 28, limitMA: metal.jMaxMA, rhoBase: rho0, alpha: tcr, pos: [0.16, 0.5] },
      { id: 'trunk_step', label: 'Main M3→M2 Trunk Step', layer: 'M2/V2', wUm: 10.0 * widthScale, tUm: 0.90, lenUm: lineLenOverride, limitMA: metal.jMaxMA, rhoBase: rho0, alpha: tcr, pos: [0.36, 0.5] },
      { id: 'logic_m2', label: 'Logic Core M2 Branch', layer: 'M2', wUm: 6.0 * widthScale, tUm: 0.90, lenUm: 65, limitMA: metal.jMaxMA, rhoBase: rho0, alpha: tcr, pos: [0.58, 0.22] },
      { id: 'sram_via', label: 'SRAM Macro Via 2 Array', layer: 'Via 2 (W)', wUm: 1.2 * via2Count, tUm: 1.20, lenUm: 1.0, limitMA: 0.8, rhoBase: 8.5e-6, alpha: 0.0045, pos: [0.58, 0.52] },
      { id: 'analog_bus', label: 'Analog / PLL Power Bus', layer: 'M2/M1', wUm: 4.5 * widthScale, tUm: 0.85, lenUm: 55, limitMA: metal.jMaxMA, rhoBase: rho0, alpha: tcr, pos: [0.58, 0.82] },
      { id: 'output_m1', label: 'Output Driver M1 Return', layer: 'M1/VSS', wUm: 10.0 * widthScale, tUm: 0.78, lenUm: 52, limitMA: metal.jMaxMA, rhoBase: rho0, alpha: tcr, pos: [0.80, 0.5] },
      { id: 'vss_wire', label: 'VSS Return Bond Wires (×3)', layer: '1 mil Au', wUm: 3 * 25.4, tUm: 19.9, lenUm: 600, limitMA: 1.2, rhoBase: 2.4e-6, alpha: 0.0034, pos: [0.98, 0.5] }
    ];

    var defMap = {};
    var tempMap = {};
    var r0Map = {};
    var effTMap = {};
    stageDefs.forEach(function (sd) {
      defMap[sd.id] = sd;
      var deg = isSiteDegraded(sd.id);
      var effT = deg ? Math.max(0.04, sd.tUm * (sd.id === 'sram_via' ? Math.max(0.22, thinFactor) : thinFactor)) : sd.tUm;
      effTMap[sd.id] = effT;
      tempMap[sd.id] = tAmbC;
      r0Map[sd.id] = Math.max(1e-4, (sd.rhoBase * sd.lenUm * 1e-4) / (sd.wUm * effT * 1e-8));
    });
    // Parallel M3 bypass / Via 2 edge plugs shunting trunk_step, and ring return shunting output_m1
    var r0BypassM3 = r0Map.trunk_step * 2.85;
    var r0BypassVss = r0Map.output_m1 * 3.2;

    var lastI = {};
    var lastR = {};
    var lastP = {};
    var selfDT = {};
    var crosstalkDT = {};
    var nodeV = [0, 0, 0, 0, 0, 0];
    var iBypassM3 = 0;
    var iBypassVss = 0;

    // 5-iteration coupled electro-thermal nodal solve: R(T) -> G·V=I -> P=I²R -> ΔT + 2D crosstalk
    for (var iter = 0; iter < 5; iter += 1) {
      stageDefs.forEach(function (sd) {
        var dTPrev = tempMap[sd.id] - tRefC;
        lastR[sd.id] = Math.max(1e-4, r0Map[sd.id] * Math.max(0.2, 1 + sd.alpha * dTPrev));
      });
      var rBypassM3 = Math.max(1e-4, r0BypassM3 * (1 + tcr * (tempMap.trunk_step - tRefC)));
      var rBypassVss = Math.max(1e-4, r0BypassVss * (1 + tcr * (tempMap.output_m1 - tRefC)));

      // 6 unknown nodes (0..5), node 6 = VSS ground (0V)
      // 0->1: vdd_wire, 1->2: pad_neck, 2->3: trunk_step || bypassM3,
      // 3->4: logic_m2 || sram_via || analog_bus, 4->5: output_m1 || bypassVss, 5->GND: vss_wire
      var G = [];
      for (var gi = 0; gi < 6; gi += 1) G.push([0, 0, 0, 0, 0, 0]);
      function stampR(a, b, rOhm) {
        var g = 1 / Math.max(1e-5, rOhm);
        if (a < 6) G[a][a] += g;
        if (b < 6) G[b][b] += g;
        if (a < 6 && b < 6) { G[a][b] -= g; G[b][a] -= g; }
      }
      stampR(0, 1, lastR.vdd_wire);
      stampR(1, 2, lastR.pad_neck);
      stampR(2, 3, lastR.trunk_step);
      stampR(2, 3, rBypassM3);
      stampR(3, 4, lastR.logic_m2);
      stampR(3, 4, lastR.sram_via);
      stampR(3, 4, lastR.analog_bus);
      stampR(4, 5, lastR.output_m1);
      stampR(4, 5, rBypassVss);
      stampR(5, 6, lastR.vss_wire);

      var Ivec = [totalI * 1e-3, 0, 0, 0, 0, 0]; // Amps
      nodeV = solveLin(G, Ivec);

      lastI.vdd_wire = Math.max(0, (nodeV[0] - nodeV[1]) / lastR.vdd_wire) * 1e3;
      lastI.pad_neck = Math.max(0, (nodeV[1] - nodeV[2]) / lastR.pad_neck) * 1e3;
      lastI.trunk_step = Math.max(0, (nodeV[2] - nodeV[3]) / lastR.trunk_step) * 1e3;
      iBypassM3 = Math.max(0, (nodeV[2] - nodeV[3]) / rBypassM3) * 1e3;
      lastI.logic_m2 = Math.max(0, (nodeV[3] - nodeV[4]) / lastR.logic_m2) * 1e3;
      lastI.sram_via = Math.max(0, (nodeV[3] - nodeV[4]) / lastR.sram_via) * 1e3;
      lastI.analog_bus = Math.max(0, (nodeV[3] - nodeV[4]) / lastR.analog_bus) * 1e3;
      lastI.output_m1 = Math.max(0, (nodeV[4] - nodeV[5]) / lastR.output_m1) * 1e3;
      iBypassVss = Math.max(0, (nodeV[4] - nodeV[5]) / rBypassVss) * 1e3;
      lastI.vss_wire = Math.max(0, nodeV[5] / lastR.vss_wire) * 1e3;

      // Self-heating ΔT from Joule power density
      stageDefs.forEach(function (sd) {
        var iMa = lastI[sd.id];
        var effT = effTMap[sd.id];
        var areaEff = sd.wUm * effT;
        var jMA = (iMa * 1e-3) / (areaEff * 1e-8) / 1e6;
        var rhoAtT = sd.rhoBase * Math.max(0.2, 1 + sd.alpha * (tempMap[sd.id] - tRefC));
        var jAm2 = jMA * 1e10;
        lastP[sd.id] = (iMa * 1e-3) * (iMa * 1e-3) * lastR[sd.id] * 1e3; // mW
        selfDT[sd.id] = clamp((rhoAtT * 1e-2) * jAm2 * jAm2 * (effT * 1e-6) * rThOx * 0.55, 0.1, (metal.tMeltC || 660) + 120);
      });

      // 2D lateral thermal crosstalk (Gaussian kernel across die coordinates)
      stageDefs.forEach(function (sd) {
        var xtalk = 0;
        stageDefs.forEach(function (other) {
          if (other.id === sd.id) return;
          var dx = sd.pos[0] - other.pos[0];
          var dy = sd.pos[1] - other.pos[1];
          var dist2 = dx * dx + dy * dy;
          var coupling = 0.22 * Math.exp(-dist2 / 0.14);
          xtalk += selfDT[other.id] * coupling;
        });
        crosstalkDT[sd.id] = xtalk;
        tempMap[sd.id] = clamp(tAmbC + selfDT[sd.id] + xtalk, tAmbC, (metal.tMeltC || 660) + 180);
      });
    }

    var stages = stageDefs.map(function (sd) {
      var deg = isSiteDegraded(sd.id);
      var iMa = lastI[sd.id];
      var effT = effTMap[sd.id];
      var areaNom = sd.wUm * sd.tUm;
      var areaEff = sd.wUm * effT;
      var jMA = (iMa * 1e-3) / (areaEff * 1e-8) / 1e6;
      var jNom = (iMa * 1e-3) / (areaNom * 1e-8) / 1e6;
      var rOhm = lastR[sd.id];
      var irMv = iMa * rOhm;
      var dT = tempMap[sd.id] - tAmbC;
      var tEffK = tempMap[sd.id] + 273.15;
      var mttfHrs = clamp(a0 * Math.pow(Math.max(1e-4, jMA), -nExp) * Math.exp(eaEv / (KB_EV * tEffK)), 1, 1e9);
      var jLAcm = jMA * sd.lenUm * 100;
      var blechImm = jLAcm < blechCrit;
      var ratio = jMA / Math.max(0.05, sd.limitMA);
      var status = (tempMap[sd.id] >= (metal.tMeltC || 660) || ratio > 1.55) ? 'REJECT' : (ratio > 1.0 ? 'MARGINAL' : 'PASS');
      return {
        id: sd.id,
        label: sd.label,
        layer: sd.layer,
        isThinned: deg,
        iMa: iMa,
        nomTUm: sd.tUm,
        effTUm: effT,
        lenUm: sd.lenUm,
        jMA: jMA,
        jNomMA: jNom,
        limitMA: sd.limitMA,
        rOhm: rOhm,
        irMv: irMv,
        powerMw: lastP[sd.id],
        selfDT: selfDT[sd.id],
        crosstalkDT: crosstalkDT[sd.id],
        dT: dT,
        mttfHrs: mttfHrs,
        jLAcm: jLAcm,
        blechImmortal: blechImm,
        pos: sd.pos,
        status: status
      };
    });

    var totalIrDropMv = nodeV[0] * 1e3;
    var worstStage = stages[0];
    stages.forEach(function (st) {
      if ((st.jMA / st.limitMA) > (worstStage.jMA / worstStage.limitMA)) worstStage = st;
    });

    var siteInfo = THINNING_SITES.filter(function (s) { return s.id === primarySite; })[0] || THINNING_SITES[0];
    if (thinSites.length > 1) {
      var names = thinSites.map(function (id) {
        var found = THINNING_SITES.filter(function (s) { return s.id === id; })[0];
        return found ? found.shortLabel : id;
      });
      siteInfo = {
        id: 'multi',
        label: 'Multi-Site: ' + names.join(' + '),
        shortLabel: names.length + ' Sites',
        stageDesc: 'Coupled multi-site fault injection across ' + names.join(', ') + '.',
        impactSummary: 'Combined Joule heating propagates lateral thermal crosstalk ΔT into adjacent CMOS wells & SRAM Via 2; nodal solver shifts parallel current into M3 bypass & edge plugs.'
      };
    }

    var maxDT = stages.reduce(function (mx, st) { return Math.max(mx, st.dT); }, 0);
    var maxCrosstalkDT = stages.reduce(function (mx, st) { return Math.max(mx, st.crosstalkDT); }, 0);
    var minMttfHrs = stages.reduce(function (mn, st) { return Math.min(mn, st.mttfHrs); }, 1e9);
    var anyReject = stages.some(function (st) { return st.status === 'REJECT'; });
    var anyMarginal = stages.some(function (st) { return st.status === 'MARGINAL'; });
    var allBlechImmortal = stages.every(function (st) { return st.blechImmortal; }) && !anyReject;
    var kclErrPct = Math.abs(lastI.vdd_wire - (lastI.trunk_step + iBypassM3)) / Math.max(1e-6, totalI) * 100;
    var thermalMap = {};
    stages.forEach(function (st) { thermalMap[st.id] = st.dT; });

    return {
      totalDieIMa: totalI,
      thinSite: primarySite,
      thinSites: thinSites,
      siteInfo: siteInfo,
      thinFactor: thinFactor,
      totalIrDropMv: totalIrDropMv,
      maxDT: maxDT,
      maxCrosstalkDT: maxCrosstalkDT,
      minMttfHrs: minMttfHrs,
      worstStage: worstStage,
      stages: stages,
      nodeVoltagesMv: nodeV.map(function (v) { return v * 1e3; }),
      bypassM3Ma: iBypassM3,
      bypassM3Pct: (iBypassM3 / Math.max(1e-6, totalI)) * 100,
      bypassVssMa: iBypassVss,
      kclErrPct: kclErrPct,
      thermalMap: thermalMap,
      anyReject: anyReject,
      anyMarginal: anyMarginal,
      allBlechImmortal: allBlechImmortal,
      blechCritAcm: blechCrit
    };
  }

  var DEBUG_SCENARIOS = [
    {
      id: 'dbg_step_open',
      title: 'Case 1: Open-Circuit at M3→M2 Oxide Step',
      mission: 'Flight FPGA qualification failure at 125°C burn-in (4,800 hr).',
      prompt: 'Inspect the die in SE SEM, OBIRCH / IR, and Calipers modes to locate the highest-J bottleneck and classify under MIL-STD-883 TM 2018.',
      truthSite: 'trunk_step',
      truthMechanism: 'Step Coverage Thinning',
      truthCause: 'Step Shadowing',
      truthVerdict: 'REJECT',
      hint: 'Severe thinning (<30%) on the steep M3→M2 trunk step creates an OBIRCH hotspot and thermal runaway open-circuit.',
      hints: [
        'Tier 1: Check the Full-Die IR drop and switch to OBIRCH / IR to see where heat concentrates between the pad neck and logic core.',
        'Tier 2: Look closely at the central M3→M2 power trunk step with Calipers — compare flat-top thickness vs. oxide-step wall.',
        'Tier 3: Step coverage is ~22% on a steep 84° SiO₂ step at the Main M3→M2 Trunk Step, triggering Step Coverage Thinning (REJECT).'
      ],
      apply: { viewMode: 'fulldie', fullDieThinSite: 'trunk_step', fullDieThinSites: ['trunk_step'], metalId: 'al_si', stepCovPct: 22, stepAngleDeg: 84, voidPct: 28, emAgePct: 92, currentMa: 42 }
    },
    {
      id: 'dbg_pad_neck',
      title: 'Case 2: VDD Bond-Pad Entry Neck Burnout',
      mission: 'Telemetry power-rail droop (+180 mV IR) on DC/DC controller.',
      prompt: 'Check the Full Die end-to-end loop table and switch to OBIRCH / IR to find which series interconnect is choking total die current.',
      truthSite: 'pad_neck',
      truthMechanism: 'Joule Burnout',
      truthCause: 'EOS',
      truthVerdict: 'REJECT',
      hint: 'Series bottleneck at the VDD Pad / M3 Entry Neck carries 100% of total die current, causing localized Joule heating and pad-entry neck damage.',
      hints: [
        'Tier 1: Notice that the entire die current passes through the entry stages before splitting into Logic/SRAM/Analog.',
        'Tier 2: Compare IR drop and ΔT on VDD Pad / M3 Entry Neck against the parallel core branches.',
        'Tier 3: The series VDD Pad / M3 Entry Neck suffers severe Joule Burnout under 100% die current (REJECT).'
      ],
      apply: { viewMode: 'fulldie', fullDieThinSite: 'pad_neck', fullDieThinSites: ['pad_neck'], metalId: 'al_si', stepCovPct: 30, stepAngleDeg: 78, voidPct: 35, emAgePct: 78, currentMa: 54 }
    },
    {
      id: 'dbg_sram_via',
      title: 'Case 3: SRAM Via 2 Electromigration Void',
      mission: 'Intermittent single-bit retention errors at elevated temperature.',
      prompt: 'Look at the parallel branch currents and via plug cross-section to diagnose the hidden W-plug failure.',
      truthSite: 'sram_via',
      truthMechanism: 'EM Voiding',
      truthCause: 'Keyhole Void',
      truthVerdict: 'REJECT',
      hint: 'A keyhole void in the SRAM Macro Via 2 array forces crowded current through adjacent healthy edge vias.',
      hints: [
        'Tier 1: Check how current splits among the three parallel branches (Logic Core, SRAM Macro, Analog/PLL).',
        'Tier 2: Step coverage is healthy (~62%), so look for void percentage and Via 2 plug resistance jump.',
        'Tier 3: EM Voiding (keyhole void) inside the SRAM Macro Via 2 Array crowds current into surviving edge vias (REJECT).'
      ],
      apply: { viewMode: 'fulldie', fullDieThinSite: 'sram_via', fullDieThinSites: ['sram_via'], metalId: 'al_cu', stepCovPct: 62, stepAngleDeg: 68, voidPct: 48, emAgePct: 66, currentMa: 38 }
    }
  ];

  /**
   * Builds a shared 2D conformal topography heightfield where buried features
   * (Poly/CMOS, M1, oxide steps, W-via divots) propagate upward into M2/M3 traces
   * with Gaussian smoothing controlled by Oxide Step Angle alpha.
   * Returns layer heights (um) on a (w x h) grid for both 3D SE SEM shading
   * and arbitrary cut-line DPA cross-section slicing.
   */
  function buildSemHeightfield(params) {
    var p = params || {};
    var W = 128, H = 88;
    var alphaDeg = clamp(numOr(p.stepAngleDeg, 78), 40, 88);
    var covFrac = clamp(numOr(p.stepCovPct, 36) / 100, 0.10, 1.0);
    var tNom = clamp(numOr(p.thickUm, 0.90), 0.25, 2.2);
    var voidFrac = clamp(numOr(p.voidPct, 0) / 100, 0, 0.85);
    var smoothR = Math.max(1, Math.round(1 + ((90 - alphaDeg) / 50) * 3.5));

    var poly = new Float32Array(W * H);
    var m1 = new Float32Array(W * H);
    var ox = new Float32Array(W * H);
    var m2 = new Float32Array(W * H);
    var m3 = new Float32Array(W * H);
    var m2Mask = new Uint8Array(W * H);
    var m3Mask = new Uint8Array(W * H);
    var viaMask = new Uint8Array(W * H);

    var vias = [
      [0.24, 0.32], [0.24, 0.68],
      [0.50, 0.32], [0.50, 0.68],
      [0.76, 0.32], [0.76, 0.68]
    ];

    for (var y = 0; y < H; y += 1) {
      var v = y / (H - 1);
      for (var x = 0; x < W; x += 1) {
        var u = x / (W - 1);
        var idx = y * W + x;

        // Buried Poly / CMOS gate fingers (vertical strips)
        var inPoly = (u > 0.14 && u < 0.21) || (u > 0.79 && u < 0.86);
        poly[idx] = inPoly ? 0.35 : 0.0;

        // Buried central SiO2 oxide step plateau
        var inStep = (u > 0.34 && u < 0.66) && (v > 0.14 && v < 0.86);
        ox[idx] = (inStep ? 0.95 : 0.0) + poly[idx] * 0.72;

        // Buried M1 horizontal local power rails
        var inM1 = (v > 0.22 && v < 0.42) || (v > 0.58 && v < 0.78);
        m1[idx] = inM1 ? (ox[idx] + 0.52) : ox[idx];

        // W-via locations (recessed circular divots)
        var divot = 0;
        for (var vi = 0; vi < vias.length; vi += 1) {
          var dx = (u - vias[vi][0]) * 1.45;
          var dy = (v - vias[vi][1]);
          var dr = Math.hypot(dx, dy);
          if (dr < 0.055) {
            viaMask[idx] = 1;
            divot = Math.max(divot, 0.38 * (1 - dr / 0.055));
          }
        }

        // Upper M2 conformal trace (narrows/pinches slightly over steep buried steps!)
        var pinch = inStep ? (0.018 * (1 - covFrac * 0.55) * (alphaDeg / 78)) : 0;
        var inM2 = (v > (0.24 + pinch) && v < (0.40 - pinch)) || (v > (0.60 + pinch) && v < (0.76 - pinch));
        if (inM2) {
          m2Mask[idx] = 1;
          // EM void notch near left step wall
          var inVoid = voidFrac > 0.08 && Math.abs(u - 0.34) < (0.015 + voidFrac * 0.032) && v > 0.24 && v < 0.40;
          m2[idx] = inVoid ? Math.max(ox[idx], m1[idx]) : (m1[idx] + tNom - divot);
        } else {
          m2[idx] = m1[idx];
        }

        // Top M3 bus bars on left/right + cross bridge (conformal over underlying topography)
        var inM3 = (u > 0.06 && u < 0.19) || (u > 0.81 && u < 0.94) || (v > 0.45 && v < 0.55 && u > 0.12 && u < 0.88);
        if (inM3) {
          m3Mask[idx] = 1;
          m3[idx] = m2[idx] + tNom * 0.85 - divot * 0.65;
        } else {
          m3[idx] = m2[idx];
        }
      }
    }

    // Separable box-blur passes approximate Gaussian edge smoothing controlled by alphaDeg
    function blurLayer(src, radius, passes) {
      var cur = new Float32Array(src);
      var tmp = new Float32Array(W * H);
      for (var ps = 0; ps < passes; ps += 1) {
        for (var y = 0; y < H; y += 1) {
          for (var x = 0; x < W; x += 1) {
            var sum = 0, cnt = 0;
            for (var k = -radius; k <= radius; k += 1) {
              var xx = Math.max(0, Math.min(W - 1, x + k));
              sum += cur[y * W + xx];
              cnt += 1;
            }
            tmp[y * W + x] = sum / cnt;
          }
        }
        for (var y2 = 0; y2 < H; y2 += 1) {
          for (var x2 = 0; x2 < W; x2 += 1) {
            var sum2 = 0, cnt2 = 0;
            for (var k2 = -radius; k2 <= radius; k2 += 1) {
              var yy = Math.max(0, Math.min(H - 1, y2 + k2));
              sum2 += tmp[yy * W + x2];
              cnt2 += 1;
            }
            cur[y2 * W + x2] = sum2 / cnt2;
          }
        }
      }
      return cur;
    }

    var oxS = blurLayer(ox, smoothR, 2);
    var m1S = blurLayer(m1, Math.max(1, smoothR - 1), 2);
    var m2S = blurLayer(m2, smoothR, 2);
    var m3S = blurLayer(m3, smoothR, 2);

    return {
      width: W,
      height: H,
      alphaDeg: alphaDeg,
      tNom: tNom,
      covFrac: covFrac,
      poly: poly,
      ox: oxS,
      m1: m1S,
      m2: m2S,
      m3: m3S,
      m2Mask: m2Mask,
      m3Mask: m3Mask,
      viaMask: viaMask
    };
  }

  function sampleSemSlice(field, u1, v1, u2, v2, samples) {
    var n = Math.max(16, samples || 96);
    var out = [];
    var W = field.width, H = field.height;
    var maxSlope = 0;
    var hasVia = false;
    var maxStepJump = 0;

    for (var i = 0; i < n; i += 1) {
      var t = i / (n - 1);
      var u = clamp(u1 + (u2 - u1) * t, 0, 1);
      var v = clamp(v1 + (v2 - v1) * t, 0, 1);
      var gx = Math.min(W - 1, Math.max(0, Math.round(u * (W - 1))));
      var gy = Math.min(H - 1, Math.max(0, Math.round(v * (H - 1))));
      var idx = gy * W + gx;
      var pt = {
        t: t,
        u: u,
        v: v,
        poly: field.poly[idx],
        ox: field.ox[idx],
        m1: field.m1[idx],
        m2: field.m2[idx],
        m3: field.m3[idx],
        hasM2: field.m2Mask[idx] === 1,
        hasM3: field.m3Mask[idx] === 1,
        hasVia: field.viaMask[idx] === 1
      };
      if (pt.hasVia) hasVia = true;
      if (i > 0) {
        var dOx = Math.abs(pt.ox - out[i - 1].ox);
        if (dOx > maxStepJump) maxStepJump = dOx;
        var sl = dOx * 14;
        if (sl > maxSlope) maxSlope = sl;
      }
      out.push(pt);
    }

    // Local step coverage drops when slicing directly across a steep buried oxide step
    var stepPenalty = clamp(maxStepJump * 2.2, 0, 1.0);
    var effCovPct = clamp((100 - stepPenalty * (100 - field.covFrac * 100)), 8, 100);
    var tStepUm = field.tNom * (effCovPct / 100);
    var verdict = effCovPct >= 50 ? 'PASS' : (effCovPct >= 30 ? 'MARGINAL' : 'REJECT');

    return {
      points: out,
      maxSlope: maxSlope,
      maxStepJump: maxStepJump,
      hasVia: hasVia,
      effCovPct: effCovPct,
      tNomUm: field.tNom,
      tStepUm: tStepUm,
      verdict: verdict
    };
  }

  return {
    METALS: METALS,
    STACK_LAYERS: STACK_LAYERS,
    EXAMPLES: EXAMPLES,
    TUTORIALS: TUTORIALS,
    DPA_PREP_STEPS: DPA_PREP_STEPS,
    FAULT_PRESETS: FAULT_PRESETS,
    DPA_STAGE_MODES: DPA_STAGE_MODES,
    FORENSIC_CASES: FORENSIC_CASES,
    DEBUG_SCENARIOS: DEBUG_SCENARIOS,
    THINNING_SITES: THINNING_SITES,
    QUIZ_QUESTIONS: QUIZ_QUESTIONS,
    getMetalById: getMetalById,
    getExampleById: getExampleById,
    computeMetrics: computeMetrics,
    computeFullDieModel: computeFullDieModel,
    buildSemHeightfield: buildSemHeightfield,
    sampleSemSlice: sampleSemSlice
  };
}));
