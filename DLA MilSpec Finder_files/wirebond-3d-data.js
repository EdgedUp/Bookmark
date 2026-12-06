/*
 * DLA MilSpec Finder — Live 3D Wire-Bond Pull (MIL-STD-883 TM 2011 / TM 2037)
 * & Ball-Shear Mechanics (JESD22-B116 / ASTM F1269) Physics Engine
 * Dynamic static-equilibrium force-vector solver across wire configurations,
 * loop profiles, step heights, wire diameters, MIL-STD default hook placement,
 * custom hook position/pull angle, and 10-wire lot Cpk statistics.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Wirebond3dData = api;
  }
}(function () {
  'use strict';

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function roundTo(v, decimals) {
    var f = Math.pow(10, decimals || 2);
    return Math.round(v * f) / f;
  }

  var BOND_CONFIGS = [
    {
      id: 'au_ball_wedge',
      name: 'Gold Ball-Wedge Thermosonic (IC Die -> Leadframe)',
      shortName: 'Au Ball-Wedge',
      defaultWireId: 'au_10',
      defaultProfileId: 'standard_kink',
      spanUm: 1250,
      loopHeightUm: 320,
      stepHeightUm: 220,
      bond1Type: 'ball',
      bond2Type: 'stitch',
      bond1Label: 'Die Al Pad (Ball)',
      bond2Label: 'Leadfinger Post (Stitch)',
      description: 'Standard thermosonic gold ball on IC Al pad to crescent stitch on Ag/Au-plated Cu leadframe.'
    },
    {
      id: 'al_wedge_wedge',
      name: 'Aluminum Wedge-Wedge Ultrasonic (Hybrid Die -> Alumina)',
      shortName: 'Al Wedge-Wedge',
      defaultWireId: 'al_125',
      defaultProfileId: 'parabolic',
      spanUm: 1500,
      loopHeightUm: 380,
      stepHeightUm: 180,
      bond1Type: 'wedge',
      bond2Type: 'wedge',
      bond1Label: 'Hybrid Die Pad (1st Wedge)',
      bond2Label: 'Thick-Film Au Substrate (2nd Wedge)',
      description: 'Room-temperature ultrasonic Al-1%Si wedge-to-wedge interconnect typical in MIL-PRF-38534 hybrids.'
    },
    {
      id: 'heavy_al_power',
      name: 'Heavy Al Power Wedge (MOSFET/IGBT -> Cu DBC Busbar)',
      shortName: 'Heavy Al Power',
      defaultWireId: 'al_50',
      defaultProfileId: 'high_arch',
      spanUm: 2400,
      loopHeightUm: 620,
      stepHeightUm: 260,
      bond1Type: 'heavy_wedge',
      bond2Type: 'heavy_wedge',
      bond1Label: 'MOSFET Source Metallization',
      bond2Label: 'Cu DBC Source Post',
      description: 'High-current 5–10 mil aluminum wire bond per MIL-STD-750 TM 2037 for power discretes & modules.'
    },
    {
      id: 'reverse_sbob',
      name: 'Reverse / Security-Bump Ball Bond (BSOB Ultra-Low Loop)',
      shortName: 'Reverse BSOB',
      defaultWireId: 'au_10',
      defaultProfileId: 'low_profile',
      spanUm: 1100,
      loopHeightUm: 160,
      stepHeightUm: 150,
      bond1Type: 'stitch_on_bump',
      bond2Type: 'ball',
      bond1Label: 'Die Stud Bump + Stitch',
      bond2Label: 'Substrate Ball Bond',
      description: 'Ball-first on substrate, stitch-on-bump on die for ultra-low loop height (~150 µm); high geometric tension multiplier.'
    },
    {
      id: 'stepped_dual_tier',
      name: 'High-Step Stacked-Die / Hybrid Pedestal Loop',
      shortName: 'High-Step Tier',
      defaultWireId: 'au_10',
      defaultProfileId: 'trapezoidal',
      spanUm: 1400,
      loopHeightUm: 280,
      stepHeightUm: 480,
      bond1Type: 'ball',
      bond2Type: 'stitch',
      bond1Label: 'Upper Stacked Die Pad',
      bond2Label: 'Lower Package Shelf',
      description: 'Large vertical step height (+480 µm) causes asymmetric leg angles (θ₁ ≠ θ₂) and shifts loop apex toward Bond 1.'
    },
    {
      id: 'die_to_die_flat',
      name: 'Coplanar Die-to-Die MCM Interconnect (Zero Step)',
      shortName: 'Coplanar Die-Die',
      defaultWireId: 'au_07',
      defaultProfileId: 'm_loop',
      spanUm: 800,
      loopHeightUm: 220,
      stepHeightUm: 0,
      bond1Type: 'ball',
      bond2Type: 'stitch',
      bond1Label: 'ASIC-A Al Pad (Ball)',
      bond2Label: 'ASIC-B Stud/Pad (Stitch)',
      description: 'Symmetric coplanar die-to-die bridge (step = 0 µm) with fine 0.7 mil Au wire and M-loop stiffness profile.'
    },
    {
      id: 'staggered_dual_row',
      name: 'Dual-Row Staggered Tier Package (Inner Low + Outer High Loop)',
      shortName: 'Staggered Dual-Row',
      defaultWireId: 'pdcu_10',
      defaultProfileId: 'high_arch',
      spanUm: 1650,
      loopHeightUm: 440,
      stepHeightUm: 240,
      bond1Type: 'ball',
      bond2Type: 'stitch',
      bond1Label: 'Outer Row Pad (High Loop)',
      bond2Label: 'Outer Leadfinger Tier',
      hasInnerRow: true,
      description: 'High-density staggered dual-row die pads with tall outer loop clearing an inner low-profile bond tier.'
    }
  ];

  var LOOP_PROFILES = [
    { id: 'standard_kink', name: 'Standard Kinked Ball-Loop (BGA/QFP)', apexBias: 0.34, description: 'Vertical HAZ rise above ball, sharp kink bend, smooth sweep down to stitch.' },
    { id: 'parabolic', name: 'Smooth Parabolic Arch (Ultrasonic Wedge)', apexBias: 0.50, description: 'Continuous symmetric or step-shifted parabolic trajectory from 1st to 2nd wedge.' },
    { id: 'trapezoidal', name: 'Trapezoidal / Flat-Top Plateau Loop', apexBias: 0.42, description: 'Steep rise, flat mid-span clearance plateau, and controlled descent over die edge.' },
    { id: 'low_profile', name: 'Ultra-Low Profile (BSOB / Thin Pkg)', apexBias: 0.46, description: 'Shallow loop height minimizing mold-sweep & package thickness, elevating wire tension.' },
    { id: 'high_arch', name: 'High-Arch Power Loop (Stress Relief)', apexBias: 0.44, description: 'Tall thermal-cycling strain-relief arch for heavy Al power bonds.' },
    { id: 'm_loop', name: 'M-Loop Anti-Sag / Long-Span', apexBias: 0.38, description: 'Dual-kink stiffened profile preventing long-span wire sweep during encapsulation.' }
  ];

  var WIRE_DIAMETERS = [
    { id: 'au_07', label: '0.7 mil Au (18 µm)', alloy: 'Au', diaMil: 0.7, diaUm: 18, preSealGf: 2.0, postSealGf: 1.5, utsGf: 5.4, ballDiaMil: 2.1, minBallShearGf: 14, color: '#fbbf24' },
    { id: 'au_10', label: '1.0 mil Au (25 µm)', alloy: 'Au', diaMil: 1.0, diaUm: 25, preSealGf: 3.0, postSealGf: 2.5, utsGf: 10.2, ballDiaMil: 2.8, minBallShearGf: 26, color: '#fbbf24' },
    { id: 'al_10', label: '1.0 mil Al-1%Si (25 µm)', alloy: 'Al-1%Si', diaMil: 1.0, diaUm: 25, preSealGf: 2.5, postSealGf: 2.0, utsGf: 12.5, ballDiaMil: null, minBallShearGf: null, color: '#cbd5e1' },
    { id: 'au_125', label: '1.25 mil Au (32 µm)', alloy: 'Au', diaMil: 1.25, diaUm: 32, preSealGf: 4.0, postSealGf: 3.0, utsGf: 15.8, ballDiaMil: 3.4, minBallShearGf: 38, color: '#fbbf24' },
    { id: 'al_125', label: '1.25 mil Al-1%Si (32 µm)', alloy: 'Al-1%Si', diaMil: 1.25, diaUm: 32, preSealGf: 3.5, postSealGf: 2.5, utsGf: 18.5, ballDiaMil: null, minBallShearGf: null, color: '#cbd5e1' },
    { id: 'au_15', label: '1.5 mil Au (38 µm)', alloy: 'Au', diaMil: 1.5, diaUm: 38, preSealGf: 5.0, postSealGf: 4.0, utsGf: 22.0, ballDiaMil: 4.1, minBallShearGf: 55, color: '#fbbf24' },
    { id: 'al_20', label: '2.0 mil Al-1%Si (50 µm)', alloy: 'Al-1%Si', diaMil: 2.0, diaUm: 50, preSealGf: 7.0, postSealGf: 5.5, utsGf: 34.0, ballDiaMil: null, minBallShearGf: null, color: '#cbd5e1' },
    { id: 'al_50', label: '5.0 mil Heavy Al (127 µm)', alloy: 'Al', diaMil: 5.0, diaUm: 127, preSealGf: 30.0, postSealGf: 22.0, utsGf: 115.0, ballDiaMil: null, minBallShearGf: null, color: '#e2e8f0' },
    { id: 'al_100', label: '10.0 mil Power Al (254 µm)', alloy: 'Al', diaMil: 10.0, diaUm: 254, preSealGf: 100.0, postSealGf: 75.0, utsGf: 390.0, ballDiaMil: null, minBallShearGf: null, color: '#e2e8f0' },
    { id: 'cu_10', label: '1.0 mil Bare Cu (25 µm)', alloy: 'Cu', diaMil: 1.0, diaUm: 25, preSealGf: 4.5, postSealGf: 3.5, utsGf: 14.8, ballDiaMil: 2.6, minBallShearGf: 32, color: '#e8895c', craterSensitivity: 1.35 },
    { id: 'pdcu_10', label: '1.0 mil PdCu (25 µm)', alloy: 'PdCu', diaMil: 1.0, diaUm: 25, preSealGf: 4.5, postSealGf: 3.5, utsGf: 15.2, ballDiaMil: 2.6, minBallShearGf: 34, color: '#f0a27a', craterSensitivity: 1.25 },
    { id: 'pdcu_125', label: '1.25 mil PdCu (32 µm)', alloy: 'PdCu', diaMil: 1.25, diaUm: 32, preSealGf: 6.0, postSealGf: 4.8, utsGf: 23.0, ballDiaMil: 3.2, minBallShearGf: 48, color: '#f0a27a', craterSensitivity: 1.28 }
  ];

  var PROCESS_SCENARIOS = [
    {
      id: 'healthy',
      name: 'Golden Qualified Process (Nominal IMC)',
      shortName: 'Healthy Baseline',
      zoneFactors: { bond1_lift: 1.35, bond1_neck: 0.90, leg1_midspan: 1.00, leg2_midspan: 1.00, bond2_heel: 0.88, bond2_lift: 1.30 },
      ballShearFactor: 1.45,
      imcCoveragePct: 88,
      summary: 'Strong Au-Al intermetallic / ultrasonic weld; breaks cleanly in wire bulk (Code 2/3/4) well above MIL-STD-883 minimum.'
    },
    {
      id: 'overworked_heel',
      name: 'Over-Deformed Wedge Heel Crack (Bond 2)',
      shortName: 'Heel Crack',
      zoneFactors: { bond1_lift: 1.32, bond1_neck: 0.90, leg1_midspan: 1.00, leg2_midspan: 1.00, bond2_heel: 0.48, bond2_lift: 1.25 },
      ballShearFactor: 1.40,
      imcCoveragePct: 85,
      summary: 'Excessive ultrasonic power / sharp capillary back-radius thinned Bond 2 heel to 48% UTS — premature Code 4 heel break.'
    },
    {
      id: 'weak_haz_neck',
      name: 'Brittle Recrystallized HAZ Neck (Above Ball)',
      shortName: 'Weak HAZ Neck',
      zoneFactors: { bond1_lift: 1.30, bond1_neck: 0.52, leg1_midspan: 1.00, leg2_midspan: 1.00, bond2_heel: 0.88, bond2_lift: 1.28 },
      ballShearFactor: 1.38,
      imcCoveragePct: 84,
      summary: 'Over-heated EFO flame-off enlarged coarse-grained Heat-Affected Zone above ball; fractures at 52% UTS (Code 2 neck break).'
    },
    {
      id: 'contaminated_pad_lift',
      name: 'Contaminated Al Pad / Weak IMC (Bond 1 Lift)',
      shortName: 'Bond 1 Lift',
      zoneFactors: { bond1_lift: 0.42, bond1_neck: 0.90, leg1_midspan: 1.00, leg2_midspan: 1.00, bond2_heel: 0.88, bond2_lift: 1.28 },
      ballShearFactor: 0.42,
      imcCoveragePct: 28,
      summary: 'Fluorine/organic pad residue inhibited Au-Al intermetallic formation; clean Bond 1 Ball Lift (Code 1 AUTOMATIC REJECT).'
    },
    {
      id: 'kirkendall_voiding',
      name: 'Thermal-Aged Au-Al Kirkendall Voiding (Purple Plague)',
      shortName: 'Kirkendall Voids',
      zoneFactors: { bond1_lift: 0.38, bond1_neck: 0.86, leg1_midspan: 0.98, leg2_midspan: 0.98, bond2_heel: 0.84, bond2_lift: 1.20 },
      ballShearFactor: 0.36,
      imcCoveragePct: 22,
      summary: 'High-temp bake/aging grew brittle Au₂Al/AuAl₂ phases with coalesced Kirkendall voids — brittle Code 1 Bond Lift.'
    },
    {
      id: 'pad_cratering',
      name: 'Ultrasonic Over-Power Silicon Pad Cratering',
      shortName: 'Pad Cratering',
      zoneFactors: { bond1_lift: 0.45, bond1_neck: 0.90, leg1_midspan: 1.00, leg2_midspan: 1.00, bond2_heel: 0.88, bond2_lift: 1.28 },
      ballShearFactor: 0.55,
      imcCoveragePct: 75,
      summary: 'Excessive impact/US force fractured underlying SiO₂/Si crystal beneath Al pad; lifts divot of silicon (Code 1 REJECT).'
    },
    {
      id: 'stitch_nonstick',
      name: 'Oxidized Leadframe Post / NSOL (Bond 2 Lift)',
      shortName: 'Stitch Lift (NSOL)',
      zoneFactors: { bond1_lift: 1.32, bond1_neck: 0.90, leg1_midspan: 1.00, leg2_midspan: 1.00, bond2_heel: 0.86, bond2_lift: 0.36 },
      ballShearFactor: 1.42,
      imcCoveragePct: 86,
      summary: 'Tarnished Ag/NiPdAu post prevented diffusion weld at 2nd bond; crescent stitch peels cleanly (Code 5 AUTOMATIC REJECT).'
    },
    {
      id: 'cu_halogen_corrosion',
      name: 'Cu-Al Halogen-Induced IMC Corrosion (Cl⁻ / Br⁻)',
      shortName: 'Cu-Al Corrosion',
      zoneFactors: { bond1_lift: 0.40, bond1_neck: 0.88, leg1_midspan: 1.00, leg2_midspan: 1.00, bond2_heel: 0.86, bond2_lift: 1.25 },
      ballShearFactor: 0.39,
      imcCoveragePct: 30,
      summary: 'Halide ions (Cl⁻/Br⁻ from EMC) + moisture selectively dissolved Cu₉Al₄ intermetallic perimeter, driving brittle Code 1 lift.'
    }
  ];

  var SEM_FORENSIC_GUIDES = [
    {
      scenarioId: 'contaminated_pad_lift',
      title: 'Code 1: Contaminated Al Pad / Under-Bonded Clean Ball Lift (NSOP)',
      failureCode: 'Code 1',
      semSetup: 'SE 5 kV (surface fluorine/organic sensitivity) + BSE 15 kV; 30°–45° stage tilt; 1,000×–5,000×.',
      padMorphology: 'Clean, smooth circular witness ring on Al-1%Si pad with minimal or patchy Au-Al intermetallic islands (<35% area). Look for dark charging organic residue halos or undisturbed probe-card scrub marks inside the bond footprint.',
      liftedUnderside: 'Flip the lifted ball in SEM: bottom is flat, smooth, and shiny Au with little to no torn Al or gray Au₅Al₂ IMC crust clinging to the ball bottom — proving zero metallurgical diffusion weld.',
      edsSummary: 'Point EDS directly inside the pad witness footprint at 5–10 kV: Fluorine (F Kα 0.677 keV) indicates plasma/CF₄ etch residue; elevated Carbon (C Kα 0.277 keV) + Oxygen (O Kα 0.525 keV) indicates epoxy outgassing, flux, or thick Al₂O₃ native oxide. Trap: keep beam current low and scan F/C first before carbon contamination builds.',
      edsPeaks: [
        { sym: 'C', kev: 0.28, relHeight: 0.42, isContaminant: true },
        { sym: 'O', kev: 0.53, relHeight: 0.48, isContaminant: true },
        { sym: 'F', kev: 0.68, relHeight: 0.62, isContaminant: true },
        { sym: 'Al', kev: 1.49, relHeight: 0.95, isContaminant: false },
        { sym: 'Si', kev: 1.74, relHeight: 0.22, isContaminant: false },
        { sym: 'Au M', kev: 2.12, relHeight: 0.18, isContaminant: false }
      ],
      quantMetrics: 'MIL-STD-883 TM 2010 / TM 2011: 0% Code 1 lifts allowed. Healthy IMC coverage after etch/shear >= 75% (reject <50%). Native Al₂O₃ > 5 nm or F > 1.5 at.% blocks Au-Al interdiffusion.',
      rootCauseFix: 'Root Cause: Fluorine plasma-etch residue, epoxy bleedout outgassing during cure, or excessive Al₂O₃ oxidation. Fix: Add O₂/Ar plasma clean (<24 hr before wire bond), verify epoxy cure profile, and raise US power/stage temp within cratering limits.'
    },
    {
      scenarioId: 'kirkendall_voiding',
      title: 'Code 1: Thermal-Aged Au–Al Kirkendall Voiding (Purple Plague)',
      failureCode: 'Code 1',
      semSetup: 'BSE 15–20 kV (Z-contrast separates Au₄Al/AuAl₂ phases) + SE 10 kV (void topography); 1,500×–10,000×.',
      padMorphology: 'Spongy, porous purple-brown/dark-gray AuAl₂ / Au₅Al₂ intermetallic crust covering the pad with coalesced micro-voids (0.2–1.5 µm pores) along the brittle IMC interface plane.',
      liftedUnderside: 'Underside of lifted ball exhibits a rough honeycomb of fractured IMC platelets and dark Kirkendall void cavities rather than smooth Au — confirming the weld originally formed, then degraded thermally.',
      edsSummary: 'EDS confirms stoichiometric Au–Al IMC phases (Au Kα/Mα 2.12 & 9.71 keV + Al Kα 1.49 keV). Watch for Br Lα (1.480 keV) overlapping Al Kα (1.486 keV) when inspecting decapsulated PEMs — always run at 20 kV and check Br Kα (11.92 keV) to rule out brominated flame-retardant attack!',
      edsPeaks: [
        { sym: 'O', kev: 0.53, relHeight: 0.22, isContaminant: false },
        { sym: 'Al', kev: 1.49, relHeight: 0.85, isContaminant: false },
        { sym: 'Au M', kev: 2.12, relHeight: 0.92, isContaminant: false },
        { sym: 'Au Lα', kev: 9.71, relHeight: 0.45, isContaminant: false },
        { sym: 'Br Kα', kev: 11.92, relHeight: 0.36, isContaminant: true }
      ],
      quantMetrics: 'MIL-STD-883 TM 1008 / TM 2011: Continuous Kirkendall voiding >25% of bond perimeter or any Code 1 lift = REJECT. Accelerated above 175 °C (Au diffuses ~4× faster into Al than Al into Au).',
      rootCauseFix: 'Root Cause: Excessive thermal exposure (high-temp bake/burn-in >175 °C) or halogen-accelerated Au₄Al decomposition. Fix: Limit HTS/bake temperatures, qualify PdCu/Al-pad stack, or use low-halogen green EMC.'
    },
    {
      scenarioId: 'pad_cratering',
      title: 'Code 1: Ultrasonic Over-Power Silicon / ILD Pad Cratering',
      failureCode: 'Code 1',
      semSetup: 'SE 5–10 kV at 45° tilt (reveals 3D step depth of divot) + BSE 15 kV; 800×–3,000×.',
      padMorphology: 'Angular, conchoidal fractured pit torn through the Al pad, SiO₂/low-k ILD dielectric, and into underlying monocrystalline Silicon. Look for stepped cleavage planes and radial micro-cracks propagating outward from the pad.',
      liftedUnderside: 'Flip the lifted ball: a dark, faceted Silicon/SiO₂ chunk remains welded firmly to the bottom of the gold/copper ball! This proves the bond interface was strong, but mechanical shock shattered the die beneath.',
      edsSummary: 'EDS inside the crater pit shows a massive Silicon peak (Si Kα 1.740 keV) with plummeting Al Kα (1.486 keV) and O Kα (0.525 keV from exposed SiO₂ ILD). Zero halogen/fluorine contaminants required.',
      edsPeaks: [
        { sym: 'O', kev: 0.53, relHeight: 0.44, isContaminant: false },
        { sym: 'Al', kev: 1.49, relHeight: 0.26, isContaminant: false },
        { sym: 'Si', kev: 1.74, relHeight: 1.00, isContaminant: true },
        { sym: 'Au M', kev: 2.12, relHeight: 0.14, isContaminant: false }
      ],
      quantMetrics: 'MIL-STD-883 TM 2010 / TM 2011 / JESD22-B116: 0% Silicon/ILD cratering permitted (automatic lot REJECT). Cu/PdCu wire has ~25–35% narrower cratering margin than Au.',
      rootCauseFix: 'Root Cause: Excessive ultrasonic power, high impact velocity/bond force, or thin/fragile low-k ILD stack without Cu/Al pad reinforcement. Fix: Lower US power & impact force, widen soft-touch ramp, or add dummy metal under pad.'
    },
    {
      scenarioId: 'cu_halogen_corrosion',
      title: 'Code 1: Cu–Al Halogen-Induced IMC Corrosion (Cl⁻ / Br⁻)',
      failureCode: 'Code 1',
      semSetup: 'BSE 15 kV + SE 5 kV (inspect corroded peripheral moat); 1,500×–8,000×; scan Cl IMMEDIATELY before beam volatilization.',
      padMorphology: 'Peripheral corrosion moat eating inward from the ball outer perimeter along the Cu₉Al₄ / CuAl₂ IMC layer. Dark hydrated aluminum-oxide/hydroxide mud-cracking around the ball edge.',
      liftedUnderside: 'Underside of lifted Cu/PdCu ball shows a corroded dark outer ring surrounding a small residual central metallic island — classic perimeter-inward galvanic hydrolysis.',
      edsSummary: 'Smoking-gun Chlorine peak (Cl Kα 2.622 keV) or Bromine peak (Br Kα 11.92 keV at 20 kV) localized at the corroded IMC perimeter alongside Cu Lα (0.930 keV) / Cu Kα (8.040 keV) and O Kα (0.525 keV). Trap: high beam current volatilizes Cl quickly — map Cl first!',
      edsPeaks: [
        { sym: 'O', kev: 0.53, relHeight: 0.65, isContaminant: true },
        { sym: 'Cu L', kev: 0.93, relHeight: 0.58, isContaminant: false },
        { sym: 'Al', kev: 1.49, relHeight: 0.82, isContaminant: false },
        { sym: 'Cl', kev: 2.62, relHeight: 0.56, isContaminant: true },
        { sym: 'Pd L', kev: 2.84, relHeight: 0.24, isContaminant: false },
        { sym: 'Cu Kα', kev: 8.04, relHeight: 0.72, isContaminant: false }
      ],
      quantMetrics: 'JEDEC J-STD-020 / AEC-Q100: Halide-free green EMC requires Cl⁻/Br⁻ < 20–50 ppm. Any peripheral Cu-Al IMC corrosion or Code 1 lift after THB/HAST = REJECT.',
      rootCauseFix: 'Root Cause: Halide ions (Cl⁻/Br⁻ from mold compound or flux) + moisture ingress hydrolyze Cu₉Al₄ at pH < 4 or > 9. Fix: Switch to ultra-low-halogen (<20 ppm) EMC, verify MSL bake, and use Pd-coated Cu wire.'
    },
    {
      scenarioId: 'stitch_nonstick',
      title: 'Code 5: Leadframe / Substrate Stitch Lift (NSOL)',
      failureCode: 'Code 5',
      semSetup: 'SE 5–10 kV at 45° tilt on leadframe post; 800×–3,500×.',
      padMorphology: 'Smooth, undisturbed Ag/NiPdAu leadframe plating inside a faint crescent compression footprint. Look for dark tarnish film, Cu bleed-through oxidation, or solder-flux/mold-bleed contamination on the post.',
      liftedUnderside: 'Underside of the crescent stitch tail is flat and un-welded with smooth capillary imprint and zero torn Ag/Au plating from the leadframe.',
      edsSummary: 'EDS on the leadframe post detects Sulfur (S Kα 2.307 keV — Ag₂S tarnish!), Chlorine (Cl Kα 2.622 keV), or elevated Carbon/Oxygen (C 0.28 / O 0.53 keV from flux/bleedout) over Ag Lα (2.984 keV) or Ni/Cu substrate.',
      edsPeaks: [
        { sym: 'C', kev: 0.28, relHeight: 0.46, isContaminant: true },
        { sym: 'O', kev: 0.53, relHeight: 0.40, isContaminant: true },
        { sym: 'Cu L', kev: 0.93, relHeight: 0.38, isContaminant: false },
        { sym: 'S', kev: 2.31, relHeight: 0.58, isContaminant: true },
        { sym: 'Ag L', kev: 2.98, relHeight: 0.90, isContaminant: false },
        { sym: 'Cu Kα', kev: 8.04, relHeight: 0.52, isContaminant: false }
      ],
      quantMetrics: 'MIL-STD-883 TM 2010 / TM 2011: 0% Code 5 stitch lifts allowed. Ag plating >= 2.5 µm (100 µin) or Au >= 1.27 µm (50 µin); Cu oxidation / Ag₂S tarnish > 3 nm causes NSOL.',
      rootCauseFix: 'Root Cause: Silver sulfide (Ag₂S) tarnish, Cu diffusion through thin Ni/Au barrier during die-attach cure, or organic contamination. Fix: Store leadframes in dry N₂, plasma clean pre-bond, and audit plating thickness.'
    },
    {
      scenarioId: 'overworked_heel',
      title: 'Code 4: Over-Deformed Wedge Heel Crack / Fatigue Break',
      failureCode: 'Code 4',
      semSetup: 'SE 10–15 kV at 45°–60° oblique tilt (to view vertical heel fracture face); 1,500×–6,000×.',
      padMorphology: 'Wedge foot remains firmly welded to post/pad! Inspect the heel transition: look for >40% wire thickness reduction, sharp wedge tool back-radius notch, or beach-mark fatigue striations across the heel fracture face.',
      liftedUnderside: 'Not a lift — wedge foot stays intact on pad. Examine the fractured wire stub face: brittle flat cleavage/fatigue striations (thermal cycling) vs. narrow micro-dimple band.',
      edsSummary: 'EDS confirms clean metallic Al (1.486 keV) or Au (2.12 keV) wire with zero interfacial contaminants. Confirms failure is purely mechanical/geometric (over-squashed heel or CTE fatigue), NOT chemical contamination.',
      edsPeaks: [
        { sym: 'Al', kev: 1.49, relHeight: 0.96, isContaminant: false },
        { sym: 'Au M', kev: 2.12, relHeight: 0.35, isContaminant: false }
      ],
      quantMetrics: 'MIL-STD-883 TM 2010: Wedge bond deformation width must stay 1.2×–2.5× wire diameter (Al) and heel thickness >= 50% of wire diameter.',
      rootCauseFix: 'Root Cause: Excessive bond force/US power squashing heel, worn/sharp wedge back-radius, or low loop aspect ratio during ΔT cycling. Fix: Reduce 2nd bond US/force, increase loop height, and inspect capillary/wedge wear.'
    },
    {
      scenarioId: 'weak_haz_neck',
      title: 'Code 2: Recrystallized / Brittle HAZ Neck Break Above Ball',
      failureCode: 'Code 2',
      semSetup: 'SE 10 kV at 45° tilt; 1,500×–5,000× (focus on intact ball top & fractured neck stub).',
      padMorphology: 'Ball remains solidly welded to the Al pad. Inspect the top of the ball neck: coarse recrystallized grain facets (bamboo grain structure) with minimal necking reduction (<20% area reduction).',
      liftedUnderside: 'Ball stays on pad; examine the mating wire end for flat intergranular grain-boundary facets rather than ductile 45° cup-and-cone dimples.',
      edsSummary: 'EDS shows pure wire alloy (Au Mα 2.12 keV or Cu/Pd) with zero contamination. Confirms metallurgical Heat-Affected Zone (HAZ) embrittlement from EFO flame-off energy.',
      edsPeaks: [
        { sym: 'Au M', kev: 2.12, relHeight: 0.96, isContaminant: false },
        { sym: 'Au Lα', kev: 9.71, relHeight: 0.42, isContaminant: false }
      ],
      quantMetrics: 'MIL-STD-883 TM 2011: Acceptable break mode ONLY if pull force >= min limit. HAZ length typically 30–60 µm; excessive EFO current extends coarse-grain HAZ >100 µm.',
      rootCauseFix: 'Root Cause: Excessive EFO spark current/time over-annealed the neck above the Free-Air Ball. Fix: Lower EFO current/gap, increase kink/reverse-loop radius, and verify wire dopant spec.'
    },
    {
      scenarioId: 'healthy',
      title: 'Code 2/3/4: Healthy Ductile Tensile Break (Golden Reference)',
      failureCode: 'Code 2/3',
      semSetup: 'SE 10 kV at 30°–45° tilt; 1,000×–4,000×.',
      padMorphology: 'Ball and stitch remain 100% intact on pad and post with uniform Au-Al IMC halo (no cracking, lifting, or cratering).',
      liftedUnderside: 'N/A (no lift). Fractured wire ends display classic 45° cup-and-cone necking (>50% reduction in area) filled with equiaxed ductile micro-dimples.',
      edsSummary: 'EDS on wire fracture surface and pad perimeter shows clean matrix alloys (Au/Al/Cu) with background-level C/O and zero F, Cl, S, or Br.',
      edsPeaks: [
        { sym: 'Al', kev: 1.49, relHeight: 0.55, isContaminant: false },
        { sym: 'Au M', kev: 2.12, relHeight: 0.95, isContaminant: false },
        { sym: 'Au Lα', kev: 9.71, relHeight: 0.40, isContaminant: false }
      ],
      quantMetrics: 'MIL-STD-883 TM 2011: 100% tensile wire breaks >= pre-seal/post-seal minimum with 0% Code 1 or Code 5 lifts.',
      rootCauseFix: 'Process Qualified: Archive baseline SEM/EDS golden reference images and pull Cpk >= 1.33 in lot traveler.'
    }
  ];

  function getSemForensicGuide(scenarioId) {
    var target = scenarioId || 'healthy';
    for (var i = 0; i < SEM_FORENSIC_GUIDES.length; i += 1) {
      if (SEM_FORENSIC_GUIDES[i].scenarioId === target) return SEM_FORENSIC_GUIDES[i];
    }
    return SEM_FORENSIC_GUIDES[SEM_FORENSIC_GUIDES.length - 1];
  }

  function getById(arr, id, fallbackIdx) {
    for (var i = 0; i < arr.length; i += 1) {
      if (arr[i].id === id) return arr[i];
    }
    return arr[fallbackIdx || 0];
  }

  function evaluateBonderProcessWindow(bonderParams, wire) {
    var bp = bonderParams || {};
    var w = wire || getById(WIRE_DIAMETERS, 'au_10', 1);
    var bondForceGf = clamp(Number(bp.bondForceGf !== undefined ? bp.bondForceGf : 32) || 32, 10, 90);
    var usPowerMw = clamp(Number(bp.usPowerMw !== undefined ? bp.usPowerMw : 65) || 65, 20, 140);
    var stageTempC = clamp(Number(bp.stageTempC !== undefined ? bp.stageTempC : 180) || 180, 120, 260);
    var efoCurrentMa = clamp(Number(bp.efoCurrentMa !== undefined ? bp.efoCurrentMa : 34) || 34, 15, 65);
    var sens = Number(w.craterSensitivity) || 1.0;

    var craterUsLimit = 102 / sens;
    var craterForceLimit = 62 / sens;
    var craterRisk = usPowerMw > craterUsLimit || bondForceGf > craterForceLimit;
    var alSplashRisk = (usPowerMw > craterUsLimit * 0.90 || bondForceGf > craterForceLimit * 0.90) && sens > 1.1;

    var derivedId = 'healthy';
    var statusLabel = 'Nominal Process Sweet Spot';
    var diagnosis = 'Balanced force (' + bondForceGf + ' gf), US (' + usPowerMw + ' mW), stage (' + stageTempC + ' °C), and EFO (' + efoCurrentMa + ' mA) yield uniform IMC.';

    if (craterRisk) {
      derivedId = 'pad_cratering';
      statusLabel = sens > 1.1 ? (w.alloy + ' Al-Splash & Si Cratering!') : 'Ultrasonic Over-Power Si Cratering!';
      diagnosis = 'US power (' + usPowerMw + ' mW) or force (' + bondForceGf + ' gf) exceeded ' + w.alloy + ' crater threshold; sub-pad SiO₂/Si fractured.';
    } else if (usPowerMw < 38 || bondForceGf < 18 || stageTempC < 145) {
      derivedId = 'contaminated_pad_lift';
      statusLabel = 'Under-Bonded Weak IMC (Lift Risk)';
      diagnosis = 'Insufficient ultrasonic energy (' + usPowerMw + ' mW), force (' + bondForceGf + ' gf), or stage heat (' + stageTempC + ' °C) starved Au/Cu-Al interdiffusion.';
    } else if (efoCurrentMa > 50) {
      derivedId = 'weak_haz_neck';
      statusLabel = 'Overheated EFO Coarsened HAZ Neck';
      diagnosis = 'High EFO current (' + efoCurrentMa + ' mA) enlarged recrystallized grains in the neck above the ball.';
    } else if (stageTempC > 230 && w.alloy === 'Au') {
      derivedId = 'kirkendall_voiding';
      statusLabel = 'Over-Temp Kirkendall IMC Voiding';
      diagnosis = 'Excessive stage temperature (' + stageTempC + ' °C) accelerated brittle Au-Al phase growth and Kirkendall voids.';
    } else if (usPowerMw > 88) {
      derivedId = 'overworked_heel';
      statusLabel = 'Elevated US Heel Thinning';
      diagnosis = 'High ultrasonic scrub (' + usPowerMw + ' mW) work-hardened and thinned Bond 2 heel.';
    }

    var scenObj = getById(PROCESS_SCENARIOS, derivedId, 0);
    return {
      derivedScenarioId: derivedId,
      zoneFactors: scenObj.zoneFactors,
      ballShearFactor: scenObj.ballShearFactor,
      imcCoveragePct: scenObj.imcCoveragePct,
      alSplashRisk: alSplashRisk,
      craterRisk: craterRisk,
      statusLabel: statusLabel,
      diagnosis: diagnosis
    };
  }

  function computeThermalFatigue(params) {
    var p = params || {};
    var cycles = clamp(Number(p.thermalCycles) || 0, 0, 2000);
    var spanUm = Math.max(200, Number(p.spanUm) || 1250);
    var loopHeightUm = Math.max(60, Number(p.loopHeightUm) || 320);
    var diaMil = Number(p.diaMil) || 1.0;

    if (cycles <= 0) {
      return {
        cycles: 0,
        heelRetentionFactor: 1.0,
        neckRetentionFactor: 1.0,
        damagePct: 0,
        estimatedCyclesToFail: 5000,
        fatigueStatus: 'NOMINAL'
      };
    }

    var aspect = loopHeightUm / spanUm;
    var lowLoopStress = clamp(0.24 / Math.max(0.08, aspect), 0.7, 2.2);
    var diaFactor = diaMil >= 2.0 ? 1.45 : (diaMil >= 1.25 ? 1.15 : 1.0);
    var nf = Math.round(clamp(2200 / (lowLoopStress * diaFactor), 380, 4500));
    var damageFrac = clamp(cycles / nf, 0, 1.35);
    var heelRet = roundTo(clamp(1 - 0.56 * Math.pow(damageFrac, 0.85), 0.34, 1.0), 3);
    var neckRet = roundTo(clamp(1 - 0.30 * Math.pow(damageFrac, 0.90), 0.62, 1.0), 3);
    var dmgPct = Math.round(clamp(damageFrac * 100, 0, 100));
    var status = heelRet < 0.62 ? 'HEEL_FATIGUE_CRACK' : (heelRet < 0.82 ? 'FATIGUE_WARNING' : 'NOMINAL');

    return {
      cycles: cycles,
      heelRetentionFactor: heelRet,
      neckRetentionFactor: neckRet,
      damagePct: dmgPct,
      estimatedCyclesToFail: nf,
      fatigueStatus: status
    };
  }

  function normalizeParams(raw) {
    var r = raw || {};
    var cfg = getById(BOND_CONFIGS, r.configId || 'au_ball_wedge', 0);
    var wire = getById(WIRE_DIAMETERS, r.wireId || cfg.defaultWireId, 1);
    var prof = getById(LOOP_PROFILES, r.profileId || cfg.defaultProfileId, 0);
    var scen = getById(PROCESS_SCENARIOS, r.scenarioId || 'healthy', 0);

    var spanUm = clamp(Number(r.spanUm !== undefined ? r.spanUm : cfg.spanUm) || cfg.spanUm, 400, 3500);
    var loopHeightUm = clamp(Number(r.loopHeightUm !== undefined ? r.loopHeightUm : cfg.loopHeightUm) || cfg.loopHeightUm, 80, 900);
    var stepHeightUm = clamp(Number(r.stepHeightUm !== undefined ? r.stepHeightUm : cfg.stepHeightUm), -250, 650);
    if (isNaN(stepHeightUm)) stepHeightUm = cfg.stepHeightUm;
    var pullAngleDeg = clamp(Number(r.pullAngleDeg !== undefined ? r.pullAngleDeg : 0) || 0, -35, 35);
    var stage = r.stage === 'postseal' ? 'postseal' : 'preseal';

    return {
      cfg: cfg,
      wire: wire,
      prof: prof,
      scen: scen,
      spanUm: spanUm,
      loopHeightUm: loopHeightUm,
      stepHeightUm: stepHeightUm,
      pullAngleDeg: pullAngleDeg,
      stage: stage,
      rawHookPct: r.hookPosPct,
      appliedHookGf: Number(r.appliedHookGf) || 0
    };
  }

  function evalProfileShapeY(profileId, t, y1, y2, loopHeightUm) {
    var yRef = Math.max(y1, y2);
    var yPeak = yRef + loopHeightUm;
    var yBase = y1 + (y2 - y1) * t;
    var shape = 0;

    if (profileId === 'parabolic') {
      shape = 4 * t * (1 - t);
      return yBase + (yPeak - (y1 + y2) * 0.5) * shape;
    }

    if (profileId === 'trapezoidal') {
      if (t < 0.22) {
        var u1 = t / 0.22;
        return y1 + (yPeak - y1) * Math.sin(u1 * Math.PI * 0.5);
      }
      if (t <= 0.65) {
        return yPeak - 10 * Math.sin(((t - 0.22) / 0.43) * Math.PI);
      }
      var u2 = (t - 0.65) / 0.35;
      return yPeak - (yPeak - y2) * (1 - Math.cos(u2 * Math.PI * 0.5));
    }

    if (profileId === 'low_profile') {
      if (t < 0.28) {
        return y1 + (yPeak - y1) * Math.pow(t / 0.28, 0.72);
      }
      var ul = (t - 0.28) / 0.72;
      return yPeak - (yPeak - y2) * Math.pow(ul, 1.35);
    }

    if (profileId === 'high_arch') {
      if (t < 0.35) {
        return y1 + (yPeak - y1) * Math.sin((t / 0.35) * Math.PI * 0.5);
      }
      var uh = (t - 0.35) / 0.65;
      return yPeak - (yPeak - y2) * Math.pow(uh, 1.55);
    }

    if (profileId === 'm_loop') {
      if (t < 0.22) {
        return y1 + (yPeak - y1) * Math.sin((t / 0.22) * Math.PI * 0.5);
      }
      if (t < 0.52) {
        var um = (t - 0.22) / 0.30;
        return yPeak - 0.14 * loopHeightUm * Math.sin(um * Math.PI);
      }
      if (t < 0.70) {
        return yPeak - 0.08 * loopHeightUm * ((t - 0.52) / 0.18);
      }
      var ue = (t - 0.70) / 0.30;
      return (yPeak - 0.08 * loopHeightUm) - (yPeak - 0.08 * loopHeightUm - y2) * Math.pow(ue, 1.4);
    }

    // standard_kink: steep rise to ~28% span, kink bend, smooth sweep to Bond 2
    if (t < 0.28) {
      var uk = t / 0.28;
      return y1 + (yPeak - y1) * Math.sin(uk * Math.PI * 0.5);
    }
    var ud = (t - 0.28) / 0.72;
    return yPeak - (yPeak - y2) * Math.pow(ud, 1.48);
  }

  function sampleRestLoopPoints(rawParams, count) {
    var p = normalizeParams(rawParams);
    var n = Math.max(12, count || 40);
    var y1 = p.stepHeightUm >= 0 ? p.stepHeightUm : 0;
    var y2 = p.stepHeightUm >= 0 ? 0 : -p.stepHeightUm;
    var pts = [];
    var arcLen = 0;
    var maxY = -Infinity;
    var apexT = 0.5;

    for (var i = 0; i <= n; i += 1) {
      var t = i / n;
      var x = t * p.spanUm;
      var y = evalProfileShapeY(p.prof.id, t, y1, y2, p.loopHeightUm);
      pts.push({ x: x, y: y, t: t });
      if (y > maxY) {
        maxY = y;
        apexT = t;
      }
      if (i > 0) {
        var dx = x - pts[i - 1].x;
        var dy = y - pts[i - 1].y;
        arcLen += Math.sqrt(dx * dx + dy * dy);
      }
    }

    return {
      points: pts,
      y1: y1,
      y2: y2,
      arcLengthUm: arcLen,
      maxYUm: maxY,
      apexPct: roundTo(clamp(apexT * 100, 15, 85), 1)
    };
  }

  function getMilSpecDefaultHookPct(rawParams) {
    var p = normalizeParams(rawParams);
    // For symmetric parabolic coplanar (stepHeight=0), apex is 50% per MIL-STD-883 TM 2011.10
    if (p.prof.id === 'parabolic' && Math.abs(p.stepHeightUm) < 1) {
      return 50;
    }
    var rest = sampleRestLoopPoints(p, 60);
    return clamp(rest.apexPct, 25, 75);
  }

  function solveHookApexY(x1, y1, x2, y2, xh, targetArcLen) {
    var yStart = Math.max(y1, y2) + 5;
    var lo = yStart;
    var hi = yStart + targetArcLen;
    for (var iter = 0; iter < 26; iter += 1) {
      var mid = 0.5 * (lo + hi);
      var l1 = Math.sqrt((xh - x1) * (xh - x1) + (mid - y1) * (mid - y1));
      var l2 = Math.sqrt((x2 - xh) * (x2 - xh) + (mid - y2) * (mid - y2));
      if (l1 + l2 < targetArcLen) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return 0.5 * (lo + hi);
  }

  function solveWirePullVectors(rawParams) {
    var p = normalizeParams(rawParams);
    var rest = sampleRestLoopPoints(p, 50);
    var milSpecHookPct = getMilSpecDefaultHookPct(p);
    var hookPosPct = p.rawHookPct !== undefined && p.rawHookPct !== null
      ? clamp(Number(p.rawHookPct) || milSpecHookPct, 12, 88)
      : milSpecHookPct;

    var x1 = 0;
    var y1 = rest.y1;
    var x2 = p.spanUm;
    var y2 = rest.y2;
    var xh = (hookPosPct / 100) * p.spanUm;
    var effectiveArc = rest.arcLengthUm * 1.012; // ~1.2% elastic stretch before rupture
    var yh = solveHookApexY(x1, y1, x2, y2, xh, effectiveArc);

    var theta1Rad = Math.atan2(Math.max(4, yh - y1), Math.max(10, xh - x1));
    var theta2Rad = Math.atan2(Math.max(4, yh - y2), Math.max(10, x2 - xh));
    var phiRad = (p.pullAngleDeg * Math.PI) / 180;

    var theta1Deg = (theta1Rad * 180) / Math.PI;
    var theta2Deg = (theta2Rad * 180) / Math.PI;

    // Exact static equilibrium:
    // F1*sin(t1) + F2*sin(t2) = F_hook*cos(phi)
    // F1*cos(t1) - F2*cos(t2) = F_hook*sin(phi)
    var rawDenom = Math.sin(theta1Rad + theta2Rad);
    var denom = Math.max(0.08, rawDenom);
    var rawK1 = Math.cos(theta2Rad - phiRad) / denom;
    var rawK2 = Math.cos(theta1Rad + phiRad) / denom;

    var hookSlipRisk = rawDenom < 0.16 || rawK1 <= 0.10 || rawK2 <= 0.10;
    var k1 = clamp(rawK1, 0.08, 8.5);
    var k2 = clamp(rawK2, 0.08, 8.5);

    var uts = p.wire.utsGf;
    var tunerOut = (rawParams && rawParams.useBonderTuner && rawParams.bonderParams)
      ? evaluateBonderProcessWindow(rawParams.bonderParams, p.wire)
      : null;
    var activeScen = tunerOut ? getById(PROCESS_SCENARIOS, tunerOut.derivedScenarioId, 0) : p.scen;
    var zf = tunerOut ? tunerOut.zoneFactors : p.scen.zoneFactors;
    var thermalCycles = rawParams && rawParams.thermalCycles ? Number(rawParams.thermalCycles) : 0;
    var fatigue = computeThermalFatigue({
      thermalCycles: thermalCycles,
      spanUm: p.spanUm,
      loopHeightUm: p.loopHeightUm,
      diaMil: p.wire.diaMil,
      alloy: p.wire.alloy
    });
    // Slight peel-angle sensitivity on interfacial lifts: steeper pull peels slightly easier
    var peel1 = 1 - 0.08 * Math.sin(theta1Rad);
    var peel2 = 1 - 0.08 * Math.sin(theta2Rad);

    var candidates = [
      {
        id: 'bond1_lift',
        label: 'Code 1: Bond 1 Lift / Pad Crater',
        code: 1,
        isProcessDefect: true,
        side: 1,
        k: k1,
        capacityGf: uts * zf.bond1_lift * peel1
      },
      {
        id: 'bond1_neck',
        label: 'Code 2: Wire Break at Bond 1 Neck / HAZ',
        code: 2,
        isProcessDefect: false,
        side: 1,
        k: k1,
        capacityGf: uts * zf.bond1_neck * fatigue.neckRetentionFactor
      },
      {
        id: 'leg1_midspan',
        label: 'Code 3: Mid-Span Wire Break (Leg 1)',
        code: 3,
        isProcessDefect: false,
        side: 1,
        k: k1,
        capacityGf: uts * zf.leg1_midspan
      },
      {
        id: 'leg2_midspan',
        label: 'Code 3: Mid-Span Wire Break (Leg 2)',
        code: 3,
        isProcessDefect: false,
        side: 2,
        k: k2,
        capacityGf: uts * zf.leg2_midspan
      },
      {
        id: 'bond2_heel',
        label: 'Code 4: Bond 2 Wedge Heel Break',
        code: 4,
        isProcessDefect: false,
        side: 2,
        k: k2,
        capacityGf: uts * zf.bond2_heel * fatigue.heelRetentionFactor
      },
      {
        id: 'bond2_lift',
        label: 'Code 5: Bond 2 Stitch / Wedge Lift (NSOL)',
        code: 5,
        isProcessDefect: true,
        side: 2,
        k: k2,
        capacityGf: uts * zf.bond2_lift * peel2
      }
    ];

    var winner = candidates[0];
    var minBreakHook = Infinity;
    for (var i = 0; i < candidates.length; i += 1) {
      var c = candidates[i];
      var hookReq = c.capacityGf / c.k;
      c.breakHookGf = hookReq;
      if (hookReq < minBreakHook) {
        minBreakHook = hookReq;
        winner = c;
      }
    }

    var breakHookGf = roundTo(minBreakHook, 2);
    var f1AtBreak = roundTo(breakHookGf * k1, 2);
    var f2AtBreak = roundTo(breakHookGf * k2, 2);
    var minPullGf = p.stage === 'postseal' ? p.wire.postSealGf : p.wire.preSealGf;
    var pullMargin = roundTo(breakHookGf / Math.max(0.1, minPullGf), 2);
    var maxLegAtBreak = Math.max(f1AtBreak, f2AtBreak);

    var lowLoopFalseFail = !winner.isProcessDefect && breakHookGf < minPullGf && maxLegAtBreak >= minPullGf;
    var verdict = 'PASS';
    if (winner.isProcessDefect) {
      verdict = 'REJECT_PROCESS_DEFECT';
    } else if (breakHookGf < minPullGf) {
      verdict = lowLoopFalseFail ? 'LOW_LOOP_WARNING' : 'FAIL';
    }

    var appliedHook = clamp(p.appliedHookGf, 0, breakHookGf);
    var appliedLeg1Gf = roundTo(appliedHook * k1, 2);
    var appliedLeg2Gf = roundTo(appliedHook * k2, 2);

    return {
      config: p.cfg,
      wire: p.wire,
      profile: p.prof,
      scenario: activeScen,
      tunerOutput: tunerOut,
      fatigue: fatigue,
      stage: p.stage,
      spanUm: p.spanUm,
      loopHeightUm: p.loopHeightUm,
      stepHeightUm: p.stepHeightUm,
      pullAngleDeg: p.pullAngleDeg,
      milSpecHookPct: milSpecHookPct,
      hookPosPct: roundTo(hookPosPct, 1),
      isAtMilSpecHook: Math.abs(hookPosPct - milSpecHookPct) <= 1.5 && Math.abs(p.pullAngleDeg) < 0.5,
      y1Um: y1,
      y2Um: y2,
      hookXUm: roundTo(xh, 1),
      hookYUm: roundTo(yh, 1),
      arcLengthUm: roundTo(rest.arcLengthUm, 1),
      restPoints: rest.points,
      theta1Deg: roundTo(theta1Deg, 1),
      theta2Deg: roundTo(theta2Deg, 1),
      k1: roundTo(k1, 3),
      k2: roundTo(k2, 3),
      hookSlipRisk: hookSlipRisk,
      breakHookGf: breakHookGf,
      f1AtBreakGf: f1AtBreak,
      f2AtBreakGf: f2AtBreak,
      appliedHookGf: roundTo(appliedHook, 2),
      appliedLeg1Gf: appliedLeg1Gf,
      appliedLeg2Gf: appliedLeg2Gf,
      minPullGf: minPullGf,
      pullMargin: pullMargin,
      lowLoopFalseFail: lowLoopFalseFail,
      winningZone: winner.id,
      failureCode: winner.code,
      failureLabel: winner.label,
      isProcessDefect: winner.isProcessDefect,
      verdict: verdict,
      candidates: candidates
    };
  }

  function solveBallShear(rawParams) {
    var r = rawParams || {};
    var wire = getById(WIRE_DIAMETERS, r.wireId || 'au_10', 1);
    if (!wire.ballDiaMil) {
      wire = getById(WIRE_DIAMETERS, 'au_10', 1);
    }
    var scen = getById(PROCESS_SCENARIOS, r.scenarioId || 'healthy', 0);
    var tunerOut = (r.useBonderTuner && r.bonderParams)
      ? evaluateBonderProcessWindow(r.bonderParams, wire)
      : null;
    if (tunerOut) scen = getById(PROCESS_SCENARIOS, tunerOut.derivedScenarioId, 0);
    var ballHeightUm = clamp(Number(r.ballHeightUm !== undefined ? r.ballHeightUm : 20) || 20, 10, 45);
    var ramHeightUm = clamp(Number(r.ramHeightUm !== undefined ? r.ramHeightUm : 5) || 5, 0.5, 25);
    var imcPct = clamp(Number(r.imcCoveragePct !== undefined ? r.imcCoveragePct : (tunerOut ? tunerOut.imcCoveragePct : scen.imcCoveragePct)) || scen.imcCoveragePct, 5, 100);

    var ballDiaMil = wire.ballDiaMil;
    var ballRadiusMil = ballDiaMil * 0.5;
    var areaMil2 = Math.PI * ballRadiusMil * ballRadiusMil;
    var minShearGf = wire.minBallShearGf;

    var maxSafeRamUm = roundTo(ballHeightUm * 0.35, 1);
    var ramStatus = 'OPTIMAL';
    var ramFactor = 1.0;
    if (ramHeightUm < 2.5) {
      ramStatus = 'PAD_SCRAPE';
      ramFactor = 1.32;
    } else if (ramHeightUm > ballHeightUm * 0.40) {
      ramStatus = 'TOOL_RIDE_OVER';
      ramFactor = 0.42;
    }

    var imcScale = clamp(imcPct / 80, 0.25, 1.25);
    var baseBreak = minShearGf * scen.ballShearFactor * imcScale;
    var breakShearGf = roundTo(baseBreak * ramFactor, 1);
    var shearStressGfPerMil2 = roundTo(breakShearGf / areaMil2, 2);
    // 1 gf/mil^2 = 15.207 MPa
    var shearStressMpa = roundTo(shearStressGfPerMil2 * 15.207, 1);

    var shearMode = 'Mode 2: Au Bulk Shear (Ideal)';
    var verdict = 'PASS';
    var summary = 'Clean ductile gold bulk smear across Al pad; exceeds JESD22-B116 minimum (' + breakShearGf + ' gf >= ' + minShearGf + ' gf).';

    if (ramStatus === 'PAD_SCRAPE') {
      shearMode = 'Mode 4: Invalid Test — Tool Drag / Pad Scrape (<2.5 µm)';
      verdict = 'INVALID_TEST';
      summary = 'Shear ram height (' + ramHeightUm + ' µm < 2.5 µm) gouges the Al bond pad, artificially inflating force. Raise ram to 3–5 µm.';
    } else if (ramStatus === 'TOOL_RIDE_OVER') {
      shearMode = 'Mode 4: Invalid Test — Tool Ride-Over (>40% Ball Height)';
      verdict = 'INVALID_TEST';
      summary = 'Shear ram (' + ramHeightUm + ' µm > ' + maxSafeRamUm + ' µm) rides over top crown of ball, yielding false low reading.';
    } else if (scen.id === 'pad_cratering') {
      shearMode = 'Mode 3: Silicon Pad Peel / Cratering (REJECT)';
      verdict = 'FAIL';
      summary = 'Sub-pad SiO₂/Si divot pulled out under shear load due to ultrasonic over-power.';
    } else if (scen.id === 'contaminated_pad_lift' || scen.id === 'kirkendall_voiding' || breakShearGf < minShearGf) {
      shearMode = 'Mode 1: Clean Ball Lift / Weak IMC (REJECT)';
      verdict = 'FAIL';
      summary = 'Ball lifts cleanly at ' + breakShearGf + ' gf (< ' + minShearGf + ' gf min) with low IMC coverage (' + imcPct + '%).';
    }

    return {
      wire: wire,
      scenario: scen,
      ballDiaMil: ballDiaMil,
      ballHeightUm: ballHeightUm,
      ramHeightUm: ramHeightUm,
      maxSafeRamUm: maxSafeRamUm,
      areaMil2: roundTo(areaMil2, 2),
      imcCoveragePct: imcPct,
      ramStatus: ramStatus,
      minShearGf: minShearGf,
      breakShearGf: breakShearGf,
      shearStressGfPerMil2: shearStressGfPerMil2,
      shearStressMpa: shearStressMpa,
      shearMode: shearMode,
      verdict: verdict,
      summary: summary
    };
  }

  function runLotPullSimulation(rawParams, sampleCount, seedOverride) {
    var count = clamp(Number(sampleCount) || 10, 3, 30);
    var base = solveWirePullVectors(rawParams);
    var seed = (seedOverride !== undefined && seedOverride !== null)
      ? (Number(seedOverride) >>> 0)
      : ((rawParams && rawParams.seed !== undefined) ? (Number(rawParams.seed) >>> 0) : 4219);
    if (!seed) seed = 4219;
    var nextRnd = function () {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    var gaussianApprox = function () {
      return (nextRnd() + nextRnd() + nextRnd() - 1.5) * 0.85;
    };

    var samples = [];
    var sum = 0;
    var minGf = Infinity;
    var maxGf = -Infinity;
    var passCount = 0;
    var failCount = 0;
    var defectCount = 0;
    var modeCounts = {};

    for (var i = 0; i < count; i += 1) {
      var jitterHook = clamp(base.hookPosPct + gaussianApprox() * 2.8, 12, 88);
      var jitterWireFactor = clamp(1 + gaussianApprox() * 0.055, 0.82, 1.18);
      var sim = solveWirePullVectors({
        configId: base.config.id,
        wireId: base.wire.id,
        profileId: base.profile.id,
        spanUm: base.spanUm,
        loopHeightUm: base.loopHeightUm,
        stepHeightUm: base.stepHeightUm,
        pullAngleDeg: base.pullAngleDeg,
        hookPosPct: jitterHook,
        stage: base.stage,
        scenarioId: base.scenario.id
      });
      var force = roundTo(sim.breakHookGf * jitterWireFactor, 2);
      var isPass = force >= sim.minPullGf && !sim.isProcessDefect;
      if (isPass) passCount += 1;
      else failCount += 1;
      if (sim.isProcessDefect) defectCount += 1;
      var codeKey = 'Code ' + sim.failureCode;
      modeCounts[codeKey] = (modeCounts[codeKey] || 0) + 1;

      sum += force;
      if (force < minGf) minGf = force;
      if (force > maxGf) maxGf = force;
      samples.push({
        wireNum: i + 1,
        hookPosPct: sim.hookPosPct,
        breakHookGf: force,
        failureCode: sim.failureCode,
        isProcessDefect: sim.isProcessDefect,
        pass: isPass
      });
    }

    var meanGf = sum / count;
    var sqDiff = 0;
    for (var j = 0; j < count; j += 1) {
      var d = samples[j].breakHookGf - meanGf;
      sqDiff += d * d;
    }
    var stdDevGf = Math.max(0.05, Math.sqrt(sqDiff / Math.max(1, count - 1)));
    var cpk = (meanGf - base.minPullGf) / (3 * stdDevGf);
    var lotVerdict = (failCount === 0 && defectCount === 0) ? 'LOT ACCEPT' : 'LOT REJECT / HOLD';

    return {
      count: count,
      minPullLimitGf: base.minPullGf,
      samples: samples,
      minGf: roundTo(minGf, 2),
      maxGf: roundTo(maxGf, 2),
      meanGf: roundTo(meanGf, 2),
      stdDevGf: roundTo(stdDevGf, 2),
      cpk: roundTo(cpk, 2),
      passCount: passCount,
      failCount: failCount,
      defectCount: defectCount,
      modeCounts: modeCounts,
      lotVerdict: lotVerdict
    };
  }

  function solveNdptScreen(rawParams) {
    var sim = solveWirePullVectors(rawParams);
    var proofLoadGf = roundTo(sim.wire.preSealGf * 0.80, 2);
    var leg1ProofGf = roundTo(proofLoadGf * sim.k1, 2);
    var leg2ProofGf = roundTo(proofLoadGf * sim.k2, 2);

    var survived = sim.breakHookGf > proofLoadGf;
    var yieldWarning = survived && proofLoadGf >= sim.breakHookGf * 0.78;
    var verdict = 'PASS_INTACT';
    var summary = 'Wire survived MIL-STD-883 TM 2023 NDPT proof load (' + proofLoadGf + ' gf = 80% pre-seal min) elastically with zero permanent set.';

    if (!survived) {
      verdict = 'FAIL_SCREENED_OUT';
      summary = 'Screened out during TM 2023 NDPT! Wire fractured at ' + sim.breakHookGf + ' gf (below ' + proofLoadGf + ' gf proof load) via ' + sim.failureLabel + '.';
    } else if (yieldWarning) {
      verdict = 'WARN_PLASTIC_SET';
      summary = 'Wire survived ' + proofLoadGf + ' gf NDPT, but proof load reached >=78% of predicted break (' + sim.breakHookGf + ' gf) — risk of neck/heel plastic elongation.';
    } else if (sim.isProcessDefect) {
      summary += ' Caution: Latent interfacial defect (' + sim.scenario.shortName + ') survived mild NDPT; destructive TM 2011 lot sampling is required to catch it.';
    }

    return {
      pullSim: sim,
      proofLoadGf: proofLoadGf,
      leg1ProofGf: leg1ProofGf,
      leg2ProofGf: leg2ProofGf,
      survived: survived,
      yieldWarning: yieldWarning,
      verdict: verdict,
      summary: summary
    };
  }

  function safeCsvCell(v) {
    var s = String(v === undefined || v === null ? '' : v);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function buildLotReportMarkdown(lotResult, pullSim, shearSim) {
    var lt = lotResult || {};
    var sp = pullSim || {};
    var cfgName = sp.config ? sp.config.name : 'Wire Bond';
    var wireLbl = sp.wire ? sp.wire.label : '';
    var lines = [
      '# MIL-STD-883 TM 2011 / TM 2019 Wire-Bond Lot Traveler Report',
      '',
      '- **Configuration:** ' + cfgName,
      '- **Wire Alloy & Diameter:** ' + wireLbl,
      '- **Geometry:** Span `' + (sp.spanUm || 0) + ' µm` · Loop Height `' + (sp.loopHeightUm || 0) + ' µm` · Step Height `' + (sp.stepHeightUm || 0) + ' µm`',
      '- **Hook Placement:** `' + (sp.hookPosPct || 50) + '%` (MIL-STD Apex: `' + (sp.milSpecHookPct || 50) + '%`) · Pull Tilt `' + (sp.pullAngleDeg || 0) + '°`',
      '- **Lot Verdict:** **' + (lt.lotVerdict || 'N/A') + '** (`' + (lt.passCount || 0) + '/' + (lt.count || 0) + '` Pass · `Cpk = ' + (lt.cpk || 0) + '`)',
      '- **Statistics:** Min `' + (lt.minGf || 0) + ' gf` · Mean `' + (lt.meanGf || 0) + ' gf` · Max `' + (lt.maxGf || 0) + ' gf` · StdDev `' + (lt.stdDevGf || 0) + ' gf` (Limit: `' + (lt.minPullLimitGf || 0) + ' gf`)',
      ''
    ];
    if (shearSim) {
      lines.push('- **Ball Shear Reference (JESD22-B116):** `' + shearSim.breakShearGf + ' gf` (Min `' + shearSim.minShearGf + ' gf`, Ram `' + shearSim.ramHeightUm + ' µm`, `' + shearSim.verdict + '`)');
      lines.push('');
    }
    lines.push('| Wire # | Hook (%) | Break Force (gf) | Failure Code | Process Defect | Result |');
    lines.push('|---:|---:|---:|---:|:---:|:---:|');
    (lt.samples || []).forEach(function (s) {
      lines.push('| ' + s.wireNum + ' | ' + s.hookPosPct + ' | ' + s.breakHookGf + ' | Code ' + s.failureCode + ' | ' + (s.isProcessDefect ? 'YES' : 'No') + ' | ' + (s.pass ? 'PASS' : 'FAIL') + ' |');
    });
    return lines.join('\n');
  }

  function buildLotReportCsv(lotResult, pullSim) {
    var lt = lotResult || {};
    var limit = lt.minPullLimitGf || (pullSim ? pullSim.minPullGf : 0);
    var rows = [['Wire', 'HookPct', 'BreakGf', 'MinLimitGf', 'FailureCode', 'ProcessDefect', 'Result'].join(',')];
    (lt.samples || []).forEach(function (s) {
      rows.push([
        safeCsvCell(s.wireNum),
        safeCsvCell(s.hookPosPct),
        safeCsvCell(s.breakHookGf),
        safeCsvCell(limit),
        safeCsvCell('Code ' + s.failureCode),
        safeCsvCell(s.isProcessDefect ? 'YES' : 'NO'),
        safeCsvCell(s.pass ? 'PASS' : 'FAIL')
      ].join(','));
    });
    return rows.join('\n');
  }

  return {
    BOND_CONFIGS: BOND_CONFIGS,
    LOOP_PROFILES: LOOP_PROFILES,
    WIRE_DIAMETERS: WIRE_DIAMETERS,
    PROCESS_SCENARIOS: PROCESS_SCENARIOS,
    SEM_FORENSIC_GUIDES: SEM_FORENSIC_GUIDES,
    sampleRestLoopPoints: sampleRestLoopPoints,
    getMilSpecDefaultHookPct: getMilSpecDefaultHookPct,
    getSemForensicGuide: getSemForensicGuide,
    evaluateBonderProcessWindow: evaluateBonderProcessWindow,
    computeThermalFatigue: computeThermalFatigue,
    solveWirePullVectors: solveWirePullVectors,
    solveNdptScreen: solveNdptScreen,
    solveBallShear: solveBallShear,
    runLotPullSimulation: runLotPullSimulation,
    buildLotReportMarkdown: buildLotReportMarkdown,
    buildLotReportCsv: buildLotReportCsv
  };
}));
