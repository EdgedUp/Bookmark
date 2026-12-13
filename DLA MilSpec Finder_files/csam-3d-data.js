/*
 * DLA MilSpec Finder — Live 3D C-SAM (Scanning Acoustic Microscopy) & Dye-Penetrant Confirmation Data Engine
 * Covers 7 EEE packaging families and 35 acoustic inspection scenarios (baselines, delaminations, voids,
 * popcorn wing cracks, polyimide & water-filled false calls) plus vacuum UV fluorescent dye confirmation
 * per IPC/JEDEC J-STD-035, J-STD-020F, MIL-STD-883 TM 2030/1014, MIL-STD-1580, PEM-INST-001 & IPC-TM-650 2.4.53.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Csam3dData = api;
  }
}(function () {
  'use strict';

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function roundTo(v, d) {
    var f = Math.pow(10, d || 2);
    return Math.round(v * f) / f;
  }

  // Acoustic Properties: longitudinal wave velocity c (m/s), density rho (kg/m^3),
  // acoustic impedance Z = rho * c in MRayl (10^6 kg/(m^2*s)), and alpha (dB / (mm * MHz))
  var CSAM_MATERIALS = [
    { id: 'air', name: 'Air / Vacuum / Dry Delamination Gap', velocityMs: 343, densityKgM3: 1.2, impedanceMRayl: 0.0004, attenDbMmMhz: 0.002 },
    { id: 'water', name: 'Degassed DI Water (Couplant, 21 °C)', velocityMs: 1480, densityKgM3: 1000, impedanceMRayl: 1.48, attenDbMmMhz: 0.00022 },
    { id: 'polyimide', name: 'Polyimide Die Passivation Overcoat (PI)', velocityMs: 2200, densityKgM3: 1420, impedanceMRayl: 3.12, attenDbMmMhz: 0.11 },
    { id: 'underfill', name: 'Silica-Filled Flip-Chip Underfill', velocityMs: 2850, densityKgM3: 1650, impedanceMRayl: 4.70, attenDbMmMhz: 0.085 },
    { id: 'fr4', name: 'BT Resin / FR-4 Organic Laminate', velocityMs: 3100, densityKgM3: 1850, impedanceMRayl: 5.74, attenDbMmMhz: 0.14 },
    { id: 'emc', name: 'Silica-Filled Epoxy Mold Compound (EMC)', velocityMs: 3450, densityKgM3: 1900, impedanceMRayl: 6.56, attenDbMmMhz: 0.075 },
    { id: 'ag_epoxy', name: 'Silver-Filled Conductive Die Attach Epoxy', velocityMs: 3200, densityKgM3: 2800, impedanceMRayl: 8.96, attenDbMmMhz: 0.09 },
    { id: 'silicon', name: 'Monocrystalline Silicon Die (Si)', velocityMs: 8430, densityKgM3: 2330, impedanceMRayl: 19.64, attenDbMmMhz: 0.004 },
    { id: 'solder', name: 'SnPb / SAC305 / AuSn Die-Attach Solder', velocityMs: 3100, densityKgM3: 8400, impedanceMRayl: 26.04, attenDbMmMhz: 0.04 },
    { id: 'batio3', name: 'BaTiO₃ MLCC Ceramic Dielectric', velocityMs: 5400, densityKgM3: 5800, impedanceMRayl: 31.32, attenDbMmMhz: 0.03 },
    { id: 'alumina', name: 'Al₂O₃ Alumina Ceramic Package / DBC', velocityMs: 9900, densityKgM3: 3900, impedanceMRayl: 38.61, attenDbMmMhz: 0.008 },
    { id: 'copper', name: 'Copper Leadframe / Thermal Paddle / DBC Cu', velocityMs: 4700, densityKgM3: 8960, impedanceMRayl: 42.11, attenDbMmMhz: 0.015 }
  ];

  function getMaterialById(id) {
    for (var i = 0; i < CSAM_MATERIALS.length; i += 1) {
      if (CSAM_MATERIALS[i].id === id) return CSAM_MATERIALS[i];
    }
    return CSAM_MATERIALS[5]; // emc fallback
  }

  // Computes plane-wave acoustic reflection R = (Z2 - Z1) / (Z2 + Z1) and 180-degree phase inversion physics
  function computeReflection(mat1Id, mat2Id) {
    var m1 = getMaterialById(mat1Id);
    var m2 = getMaterialById(mat2Id);
    var z1 = m1.impedanceMRayl;
    var z2 = m2.impedanceMRayl;
    var r = (z2 - z1) / (z1 + z2);
    var rSq = r * r;
    var transPct = (1 - rSq) * 100;
    var reflPct = rSq * 100;
    var phaseInverted = r < 0;
    var isAirLike = r < -0.90;
    var isLowZWarning = phaseInverted && Math.abs(r) >= 0.15 && Math.abs(r) <= 0.72;

    var interpretation;
    if (isAirLike) {
      interpretation = 'TOTAL AIR REFLECTION + 180° PHASE INVERSION (R ≈ ' + roundTo(r, 4) + '): Ultrasound cannot cross >0.01 µm air gap; downward acoustic waves are shadowed (THRU-Scan goes pitch black).';
    } else if (isLowZWarning) {
      interpretation = 'LOW-Z NEGATIVE ECHO TRAP (R = ' + roundTo(r, 3) + ', 180° inverted): Partial negative polarity WITHOUT total air reflection — classic signature of Polyimide die overcoat OR Water-Filled False Adhesion (J-STD-035 Annex B)!';
    } else if (phaseInverted) {
      interpretation = 'NEGATIVE POLARITY BOUNDARY (R = ' + roundTo(r, 3) + '): Mild Z2 < Z1 acoustic step (negative A-scan trough; partial transmission continues).';
    } else if (Math.abs(r) < 0.05) {
      interpretation = 'ACOUSTICALLY MATCHED INTERFACE (R = +' + roundTo(r, 3) + '): Minimal reflection; almost 100% energy transmits across bonded layers.';
    } else {
      interpretation = 'WELL-BONDED POSITIVE ECHO (R = +' + roundTo(r, 3) + ', 0° in-phase): Hard Z2 > Z1 boundary (e.g., EMC→Si or EMC→Cu) reflects positive amplitude while transmitting ' + roundTo(transPct, 1) + '% energy downward.';
    }

    return {
      mat1: m1,
      mat2: m2,
      z1: z1,
      z2: z2,
      r: roundTo(r, 4),
      reflPct: roundTo(reflPct, 2),
      transPct: roundTo(transPct, 2),
      phaseInverted: phaseInverted,
      phaseDeg: phaseInverted ? 180 : 0,
      isAirLike: isAirLike,
      isLowZWarning: isLowZWarning,
      interpretation: interpretation
    };
  }

  // Calculates ultrasonic lens resolution, DOF, TOF, and two-way attenuation
  function computeTransducerMetrics(freqMhz, focalLengthMm, apertureMm, materialId, depthMm) {
    var f = clamp(Number(freqMhz) || 50, 5, 400);
    var fl = clamp(Number(focalLengthMm) || 12.7, 4, 60);
    var ap = clamp(Number(apertureMm) || 6.35, 1.5, 25);
    var mat = getMaterialById(materialId || 'emc');
    var depth = clamp(Number(depthMm) || 0.8, 0.05, 12);

    var fNum = fl / ap;
    var lambdaWaterUm = (1480 / f); // um since c/(f*1e6) * 1e6 = c_m_s / f_MHz
    var lambdaMatUm = mat.velocityMs / f;
    var spotSizeUm = 1.028 * lambdaWaterUm * fNum;
    var axialResUm = 0.75 * lambdaMatUm; // ~1.5-cycle damped pulse FWHM axial resolution
    var dofUm = 7.1 * lambdaWaterUm * fNum * fNum;
    var tofUs = (2 * depth) / (mat.velocityMs / 1000);
    var tofNs = tofUs * 1000;
    var attenDb = 2 * depth * mat.attenDbMmMhz * f;

    var status = 'OPTIMAL';
    var guidance = 'Clean SNR and focal spot (' + roundTo(spotSizeUm, 1) + ' µm) for ' + roundTo(depth, 2) + ' mm ' + mat.name + '.';
    if (attenDb > 28) {
      status = 'OVER_ATTENUATED_LOWER_FREQ';
      guidance = 'Excessive two-way attenuation (' + roundTo(attenDb, 1) + ' dB > 28 dB ceiling): Reduce transducer frequency (e.g., 15–50 MHz) or flip sample for Backside Scan.';
    } else if (spotSizeUm > 140 && f < 45) {
      status = 'LOW_RES_INCREASE_FREQ';
      guidance = 'Coarse spot size (' + roundTo(spotSizeUm, 1) + ' µm): Step up to 75–150 MHz if molding compound thickness ≤ 0.6 mm.';
    }

    return {
      freqMhz: f,
      focalLengthMm: fl,
      apertureMm: ap,
      material: mat,
      depthMm: depth,
      fNumber: roundTo(fNum, 2),
      lambdaWaterUm: roundTo(lambdaWaterUm, 1),
      lambdaMatUm: roundTo(lambdaMatUm, 1),
      spotSizeUm: roundTo(spotSizeUm, 1),
      axialResUm: roundTo(axialResUm, 1),
      dofUm: roundTo(dofUm, 1),
      tofUs: roundTo(tofUs, 3),
      tofNs: roundTo(tofNs, 1),
      attenDb: roundTo(attenDb, 1),
      status: status,
      guidance: guidance
    };
  }

  var CSAM_COMMODITIES = [
    {
      id: 'qfp_soic',
      name: 'Metal Leadframe PEM — QFP / SOIC / TSSOP (J-STD-020 / J-STD-035)',
      shortName: 'PEM Leadframe',
      packageType: 'leadframe',
      governingSpec: 'IPC/JEDEC J-STD-020F §6.2.1.1 / J-STD-035',
      recFreqMhz: 50,
      recSide: 'top',
      description: 'Epoxy Mold Compound (EMC, 6.56 MRayl) encapsulating Cu alloy leadframe, Ag-epoxy die attach, and Si die (19.64 MRayl) with gold/copper wire bonds.',
      stackLayers: [
        { name: 'DI Water Couplant', matId: 'water', zPct: 0 },
        { name: 'EMC Top Cap', matId: 'emc', zPct: 24 },
        { name: 'Active Die Top / Leadframe', matId: 'silicon', zPct: 48 },
        { name: 'Ag-Epoxy Die Attach', matId: 'ag_epoxy', zPct: 68 },
        { name: 'Cu Die Paddle / Back EMC', matId: 'copper', zPct: 86 }
      ],
      modes: [
        {
          id: 'qfp_healthy',
          name: '0. Healthy Leadframe PEM (Positive In-Phase Top & Backside)',
          isHealthy: true,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'PASS',
          recSide: 'top',
          recFreqMhz: 50,
          optimalGatePct: 48,
          defectDepthPct: 48,
          activeDieDelamPct: 0,
          leadframeDelamPct: 2,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 5,
          dieAttachSinglePct: 3,
          dieAttachCornerPct: 2,
          maxQuadrantPct: 9,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Zero green UV epoxy fluorescence along lead fingers, mold interface, or die perimeter; complete EMC wetting on bond pads.',
          ascanSignature: 'Strong positive +0.50 in-phase reflection (upward peak) at EMC→Si and +0.73 at EMC→Cu leadframe; zero inverted troughs before Backwall Echo.',
          bscanSignature: 'Flat horizontal positive layers across die top and lead fingers; uniform acoustic transmission cleanly reaches paddle.',
          tscanSignature: 'Uniform bright grey/cyan transmission through package mold & silicon; leadframe outline sharp without black blockage.',
          cscanSignature: 'Clean uniform blue/cyan low-amplitude positive reflection across die surface and lead fingers; zero red inverted islands.',
          specLimitText: 'J-STD-020F §6.2.1.1: 0% delamination allowed on active side of die; ≤10% change on wire-bonding lead fingers/paddle; 0 full-length surface-breaking paths.',
          criteriaRule: 'PASS — Meets J-STD-020F MSL preconditioning & J-STD-035 baseline.',
          rootCause: 'Proper leadframe plasma cleaning, post-mold cure, and dry storage below MSL floor-life.',
          followOnFa: 'Post-scan dehumidification bakeout (24 hr @ 125 °C) if parts remain dry-packed for flight.'
        },
        {
          id: 'qfp_active_die_delam',
          name: '1. Active Die-Surface Delamination (0% Allowed J-STD-020F)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 50,
          optimalGatePct: 48,
          defectDepthPct: 48,
          activeDieDelamPct: 28,
          leadframeDelamPct: 6,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 7,
          dieAttachSinglePct: 4,
          dieAttachCornerPct: 2,
          maxQuadrantPct: 12,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'CRITICAL FA LESSON: Internal closed air cavity over central die surface CANNOT be reached by exterior UV dye (dye-negative!) — destructive cross-section confirms separated EMC-to-passivation gap anyway.',
          ascanSignature: 'Classic 180° PHASE INVERSION (crimson negative trough, R ≈ −0.9999) at EMC→Die Top (48% depth) with strong acoustic shadowing suppressing the die-attach echo below.',
          bscanSignature: 'Bright red inverted horizon over 28% of Si die top with deep black vertical shadow wiping out underlying paddle echo.',
          tscanSignature: 'Sharp pitch-black THRU-Scan shadow blocking transmission across the center of the silicon die.',
          cscanSignature: 'High-amplitude crimson/red inverted patch centered across active circuit metallization and inner bond pads.',
          specLimitText: 'IPC/JEDEC J-STD-020F §6.2.1.1a & NASA PEM-INST-001: 0% delamination permitted on active side of the die (instant REJECT).',
          criteriaRule: 'REJECT — Active-side die delamination shears ball bonds during thermal cycling and traps ionic moisture.',
          rootCause: 'Uncleaned die passivation / mold-release contamination or MSL reflow flash vaporization over active die.',
          followOnFa: 'Verify via dry cross-section (remember: UV dye will NOT penetrate a closed internal pocket!).'
        },
        {
          id: 'qfp_leadframe_surface',
          name: '2. Full-Length Leadframe Finger Delamination (Surface-Breaking)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 50,
          optimalGatePct: 50,
          defectDepthPct: 50,
          activeDieDelamPct: 0,
          leadframeDelamPct: 38,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 8,
          dieAttachSinglePct: 4,
          dieAttachCornerPct: 2,
          maxQuadrantPct: 14,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE 365 nm UV FLUORESCENCE: Neon-green fluorescent epoxy wicks continuously from outer package body shoulder inward along Cu lead finger all the way into wire-bond stitch area.',
          ascanSignature: 'Full-scale 180° inverted negative trough (R = −0.9999) when probing lead fingers; reverts to +0.73 positive echo over adjacent bonded leads.',
          bscanSignature: 'Red inverted delamination shelf extending continuously from package outer mold wall horizontally along leadframe plane.',
          tscanSignature: 'Dark acoustic blockage tracking individual lead fingers inward from left/right package edges.',
          cscanSignature: 'Bright crimson fingers extending uninterrupted from outer package trim line across the wire-bond tip shelf.',
          specLimitText: 'J-STD-020F §6.2.1.1b & e: REJECT — 0 full-length surface-breaking feature delamination permitted; wire-bond shelf change >10%.',
          criteriaRule: 'REJECT — Direct exterior moisture & flux-cleaning solvent ingress highway to internal Al/Au wire bonds.',
          rootCause: 'Leadframe Ag-plating oxidation, trim/form mechanical shock during lead forming, or CTE mismatch.',
          followOnFa: 'Vacuum UV fluorescent epoxy impregnation + planar/longitudinal cross-section + ion chromatography.'
        },
        {
          id: 'qfp_backside_popcorn',
          name: '3. Die-Paddle Delam + 45° Popcorn Crack (Backside Flip Required!)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'backside',
          recFreqMhz: 35,
          optimalGatePct: 42,
          defectDepthPct: 42,
          activeDieDelamPct: 0,
          leadframeDelamPct: 8,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 68,
          dieAttachSinglePct: 52,
          dieAttachCornerPct: 26,
          maxQuadrantPct: 84,
          hasPopcornWingCrack: true,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE UV FLUORESCENCE: Vivid diagonal 45° resin crack glowing from underside of Cu paddle out through bottom mold surface.',
          ascanSignature: 'BACKSIDE TRAP: Top-side scan hits solid Si die and positive bonded top, masking paddle below — flipping 180° to Backside immediately reveals giant −1.0 inverted echo!',
          bscanSignature: 'In Backside Q-BAM B-Scan, reveals flat red delam beneath die paddle turning sharply downward at 45° ("gull-wing popcorn crack") to outer surface.',
          tscanSignature: 'Pitch-black shadow encompassing entire die paddle footprint in THRU-Scan even before flipping part.',
          cscanSignature: 'When scanned Top-Side, paddle area looks ambiguous/shadowed; switching to Backside reveals 68% crimson inverted paddle delamination.',
          specLimitText: 'J-STD-020F §6.2.1.1d/e & MIL-STD-883 TM 2030: REJECT — package internal/external crack & >50% paddle disbond.',
          criteriaRule: 'REJECT — Classic moisture "popcorning" fracture from reflow vapor pressure beneath Cu paddle.',
          rootCause: 'Expired MSL floor life prior to convection reflow without required J-STD-033 125 °C bakeout.',
          followOnFa: 'Always run THRU-Scan + Backside C-SAM, confirm popcorn wing crack via vacuum UV dye + cross-section.'
        },
        {
          id: 'qfp_trap_polyimide',
          name: '4. TRAP: Polyimide Die Overcoat False Delamination (J-STD-035 Pitfall)',
          isHealthy: true,
          isArtifactTrap: true,
          artifactType: 'polyimide',
          severity: 'PASS',
          recSide: 'top',
          recFreqMhz: 50,
          optimalGatePct: 48,
          defectDepthPct: 48,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 4,
          dieAttachSinglePct: 2,
          dieAttachCornerPct: 1,
          maxQuadrantPct: 8,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'DYE-NEGATIVE CROSS-SECTION: High-mag 365 nm UV inspection shows zero dye ingress and intimate, void-free bonding of amber polyimide film onto die passivation.',
          ascanSignature: 'PARTIAL NEGATIVE ECHO (−35% amplitude, R = −0.354): EMC (6.56 MRayl) → Polyimide (3.12 MRayl) is a bonded Z2 < Z1 step, NOT −0.9999 air! T-scan transmits cleanly!',
          bscanSignature: 'Uniform weak amber/red horizon restricted inside scribed die active area, while die-attach and paddle echoes remain strongly visible below (no shadow!).',
          tscanSignature: 'KEY DISCRIMINATOR: THRU-Scan is completely BRIGHT & CLEAR — sound passes freely through polyimide (unlike air)!',
          cscanSignature: 'Uniform geometric rectangle over die interior that looks alarming in uncalibrated red LUT — operator must check T-scan + A-scan amplitude & known-good reference!',
          specLimitText: 'IPC/JEDEC J-STD-035 Annex B: Low-Z polyimide/silicone die-coat produces partial negative reflection — NOT a rejectable delamination.',
          criteriaRule: 'PASS (False-Call Artifact) — Verify bonded integrity via THRU-Scan transmission + amplitude (<45% FSE) + reference part.',
          rootCause: 'Physics: Z_polyimide (3.12 MRayl) < Z_EMC (6.56 MRayl) produces legitimate negative phase without any air gap.',
          followOnFa: 'Compare amplitude against Golden Reference unit and run THRU-Scan before declaring lot reject.'
        }
      ]
    },
    {
      id: 'qfn_epad',
      name: 'QFN / DFN Exposed Thermal Pad (TM 2030 / J-STD-020 / Annex B)',
      shortName: 'QFN / ePAD',
      packageType: 'leadframe',
      governingSpec: 'MIL-STD-883 TM 2030 / J-STD-020F / J-STD-035 Annex B',
      recFreqMhz: 75,
      recSide: 'backside',
      description: 'Bottom-exposed Cu thermal paddle soldered to PCB; thin package allows crisp 75–110 MHz imaging of die attach, peripheral leads, and water-ingress edge channels.',
      stackLayers: [
        { name: 'DI Water Couplant', matId: 'water', zPct: 0 },
        { name: 'Thin EMC Top Cap', matId: 'emc', zPct: 20 },
        { name: 'Silicon Die Top', matId: 'silicon', zPct: 42 },
        { name: 'Solder / Ag-Epoxy Die Attach', matId: 'ag_epoxy', zPct: 68 },
        { name: 'Exposed Cu Thermal Pad (ePAD)', matId: 'copper', zPct: 86 }
      ],
      modes: [
        {
          id: 'qfn_healthy',
          name: '0. Healthy QFN / ePAD (<10% Void & Tight Edge Seal)',
          isHealthy: true,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'PASS',
          recSide: 'backside',
          recFreqMhz: 75,
          optimalGatePct: 36,
          defectDepthPct: 36,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 8,
          dieAttachSinglePct: 4,
          dieAttachCornerPct: 3,
          maxQuadrantPct: 12,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Clean EMC-to-Cu ePAD shoulder fillet; zero green UV fluorescence at die corner or lead posts.',
          ascanSignature: 'Backside Cu ePAD → Ag-epoxy → Si produces crisp positive echoes without negative troughs.',
          bscanSignature: 'Flat continuous die-attach bondline with minor isolated pinholes <4%.',
          tscanSignature: 'Bright high-transmission die footprint with sharp wire-post perimeter.',
          cscanSignature: 'Uniform acoustic bonding across entire QFN thermal paddle and I/O posts.',
          specLimitText: 'TM 2030 §3.7: ≤50% total void, ≤10% single/corner void; J-STD-020F: 0% active die delam, ≤10% thermally enhanced DA change.',
          criteriaRule: 'PASS — Compliant thermal path and moisture seal.',
          rootCause: 'Clean ePAD NiPdAu finish and void-controlled Ag-epoxy cure.',
          followOnFa: 'None required.'
        },
        {
          id: 'qfn_tm2030_corner_void',
          name: '1. Die-Attach Corner & Macro-Void (TM 2030 >10% Reject)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'backside',
          recFreqMhz: 75,
          optimalGatePct: 36,
          defectDepthPct: 36,
          activeDieDelamPct: 0,
          leadframeDelamPct: 4,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 31,
          dieAttachSinglePct: 16,
          dieAttachCornerPct: 14,
          maxQuadrantPct: 58,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Closed internal die-attach air pockets remain un-dyed; metallographic section through marked corner reveals large hollow void in Ag-epoxy layer.',
          ascanSignature: 'Full −1.0 inverted echo across NE corner of die attach when scanned from exposed bottom Cu ePAD.',
          bscanSignature: 'High-amplitude red gap within die-attach plane beneath cantilevered silicon die corner.',
          tscanSignature: 'Distinct irregular black void island in corner quadrant matching C-scan gate.',
          cscanSignature: 'Even though Total Void (31%) is below 50%, Single Void (16%) AND Corner Void (14%) breach TM 2030 §3.7b!',
          specLimitText: 'MIL-STD-883 TM 2030 §3.7b: REJECT if any single void >10% OR any corner void >10% of intended contact area.',
          criteriaRule: 'REJECT — Cantilevered Si die corner cracks under thermal cycling despite passing 50% total rule!',
          rootCause: 'Under-dispensed star-pattern epoxy missing die corner + trapped solvent volatiles during cure.',
          followOnFa: 'Apply TM 2030 Quadrant overlay + cross-section right across cantilevered die corner.'
        },
        {
          id: 'qfn_epad_perimeter_delam',
          name: '2. ePAD Perimeter Surface-Breaking Delam (UV Dye-Positive)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'backside',
          recFreqMhz: 75,
          optimalGatePct: 30,
          defectDepthPct: 30,
          activeDieDelamPct: 0,
          leadframeDelamPct: 44,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 22,
          dieAttachSinglePct: 12,
          dieAttachCornerPct: 9,
          maxQuadrantPct: 36,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'STRONG UV FLUORESCENCE: Liquid fluorescent epoxy penetrates directly under bottom exposed Cu ePAD perimeter lip and climbs vertical mold wall toward die attach.',
          ascanSignature: '180° negative inversion (−0.99) localized along outer rim of exposed ePAD flange.',
          bscanSignature: 'Inverted delamination wedge tracking inward from package underside edge along Cu/EMC shoulder.',
          tscanSignature: 'Dark ring encircling the outer ePAD locking/step-etch groove.',
          cscanSignature: 'Bright red annular halo bridging from exterior underside ePAD edge inward >10% of perimeter.',
          specLimitText: 'J-STD-020F §6.2.1.1e: REJECT — surface-breaking delamination along heat-slug / ePAD edge allows flux & humidity intrusion.',
          criteriaRule: 'REJECT — Direct external moisture entry beneath die paddle causing electrochemical migration.',
          rootCause: 'Poor EMC mold adhesion to bare PPF/NiPdAu ePAD step or PCB depaneling shear stress.',
          followOnFa: 'Mandatory vacuum UV fluorescent dye confirmation along bottom Cu/EMC step interface.'
        },
        {
          id: 'qfn_trap_water_false_adhesion',
          name: '3. TRAP: Water-Filled False Adhesion (J-STD-035 Annex B!)',
          isHealthy: false,
          isArtifactTrap: true,
          artifactType: 'water_filled',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 75,
          optimalGatePct: 46,
          defectDepthPct: 46,
          activeDieDelamPct: 0,
          leadframeDelamPct: 29,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 18,
          dieAttachSinglePct: 9,
          dieAttachCornerPct: 6,
          maxQuadrantPct: 30,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'SMOKING GUN RECOVERY: After 125 °C bake removes trapped immersion water, 365 nm UV dye flood-illuminates the entire delaminated channel that had "disappeared" in wet C-SAM!',
          ascanSignature: 'J-STD-035 ANNEX B TRAP: Wet gap drops reflection from −0.9999 (air) to −0.63 (EMC→water) or faint echo — prolonged DI tank soaking makes real edge delam appear "bonded"!',
          bscanSignature: 'Weak, washed-out echo intensity near package outer perimeter with unexpected partial transmission behind edge crack.',
          tscanSignature: 'Faint/gray partial transmission in water-logged outer perimeter zone instead of solid air blackness!',
          cscanSignature: 'Initially visible on fast dry scan, then shrinks/vanishes after 30 minutes submerged as DI water wicks inside!',
          specLimitText: 'J-STD-035 Annex B §B.2 & MIL-STD-1580: Inspect fresh dry parts rapidly; bake 24h @ 125 °C and re-scan or confirm with UV dye if fluid-filling suspected.',
          criteriaRule: 'REJECT — Real surface-breaking delamination disguised by DI water couplant ingress!',
          rootCause: 'Open perimeter gap sucked in immersion water by capillary pressure, raising gap impedance from 0.0004 to 1.48 MRayl.',
          followOnFa: '125 °C bakeout -> immediate dry rapid C-SAM -> vacuum UV fluorescent dye + cross-section.'
        },
        {
          id: 'qfn_mold_void_wires',
          name: '4. Encapsulant Mold Void Crossing Wire Bonds (ESCC 25200 / PEM-INST-001)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 75,
          optimalGatePct: 26,
          defectDepthPct: 26,
          activeDieDelamPct: 0,
          leadframeDelamPct: 6,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 6,
          dieAttachSinglePct: 4,
          dieAttachCornerPct: 2,
          maxQuadrantPct: 10,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Internal mold pocket is closed unless crater breaches top cap; cross-section exposes hollow spherical cavity surrounding un-supported gold wire loop.',
          ascanSignature: 'Very early high-amplitude −1.0 inverted echo at 26% depth inside EMC cap BEFORE reaching die surface (gate must shift shallow!).',
          bscanSignature: 'Shallow red circular bubble inside EMC above die shelf with strong vertical shadow underneath.',
          tscanSignature: 'Crisp dark circular shadow adjacent to die shoulder.',
          cscanSignature: 'Requires shallower gate (Z = 22–30%) above die top; missed entirely if operator only gates die surface (Z = 46%)!',
          specLimitText: 'ESCC 25200 §7.7.2f & NASA PEM-INST-001: REJECT — zero EMC voids intersecting or exposing bond wires permitted.',
          criteriaRule: 'REJECT — Unsupported wire span fatigues and fractures at mold cavity wall during vibration/thermal shock.',
          rootCause: 'Low mold transfer pressure, gas entrapment near gate vent, or expired mold compound flow viscosity.',
          followOnFa: 'Overlay 2D X-ray wire sweep map on shallow-gated C-SAM void coordinate + cross-section.'
        }
      ]
    },
    {
      id: 'pbga_lga',
      name: 'Substrate PBGA / LGA Package (J-STD-020F §6.2.1.2 & IPC-TM-650 2.4.53)',
      shortName: 'PBGA / LGA',
      packageType: 'substrate',
      governingSpec: 'IPC/JEDEC J-STD-020F §6.2.1.2 / IPC-TM-650 2.4.53',
      recFreqMhz: 35,
      recSide: 'top',
      description: 'Organic BT laminate substrate (5.74 MRayl) with Cu traces, solder mask, wire-bond fingers, overmolded EMC cap, and solder-ball array.',
      stackLayers: [
        { name: 'DI Water Couplant', matId: 'water', zPct: 0 },
        { name: 'Overmolded EMC Cap', matId: 'emc', zPct: 25 },
        { name: 'Die Surface / Bond Shelf', matId: 'silicon', zPct: 50 },
        { name: 'Die Attach / Solder Mask', matId: 'fr4', zPct: 68 },
        { name: 'BT Substrate & BGA Balls', matId: 'solder', zPct: 86 }
      ],
      modes: [
        {
          id: 'pbga_healthy',
          name: '0. Healthy PBGA / LGA (Bonded BT Laminate & Overmold)',
          isHealthy: true,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'PASS',
          recSide: 'top',
          recFreqMhz: 35,
          optimalGatePct: 50,
          defectDepthPct: 50,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 4,
          dieAttachSinglePct: 2,
          dieAttachCornerPct: 1,
          maxQuadrantPct: 7,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Zero green UV dye penetration along mold-to-solder-mask perimeter or within BT laminate core.',
          ascanSignature: 'Clean positive reflections at EMC→Die (+0.50) and EMC→BT substrate, steady attenuation.',
          bscanSignature: 'Coherent substrate laminate weave echo without split delamination horizons.',
          tscanSignature: 'Periodic BGA ball dark array pattern underneath uniform bright die & shelf.',
          cscanSignature: 'Crisp positive reflection across solder mask and wire-bond gold fingers.',
          specLimitText: 'J-STD-020F §6.2.1.2: 0% active die delam, ≤10% bond-shelf/laminate/solder-mask change, 0 full-length surface-breaking paths.',
          criteriaRule: 'PASS — Compliant moisture/reflow substrate package.',
          rootCause: 'Well-baked BT strips before mold + balanced glass-weave CTE.',
          followOnFa: 'None.'
        },
        {
          id: 'pbga_bond_shelf_delam',
          name: '1. Laminate Wire-Bond Shelf Delamination (>10% Reject)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 35,
          optimalGatePct: 62,
          defectDepthPct: 62,
          activeDieDelamPct: 0,
          leadframeDelamPct: 24,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 9,
          dieAttachSinglePct: 5,
          dieAttachCornerPct: 3,
          maxQuadrantPct: 15,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Closed shelf delam directly over wire-bond ring; cross-section reveals EMC separation pulling stitch bond heels off Ni/Au finger.',
          ascanSignature: '180° inverted trough (R ≈ −0.99) gated on laminate wire-bond ring surrounding silicon die.',
          bscanSignature: 'Split red echo trace hovering right along solder-mask opening over Au bond fingers.',
          tscanSignature: 'Dark arc ringing outer perimeter of silicon die footprint.',
          cscanSignature: 'Bright red crescent spanning 24% of wire-bond ring around die periphery (>10% limit).',
          specLimitText: 'J-STD-020F §6.2.1.2b: REJECT — No delamination change >10% on any wire bonding surface of the laminate.',
          criteriaRule: 'REJECT — High risk of stitch-bond heel lift & intermittent open under temp cycling.',
          rootCause: 'Contaminated Ni/Au bond fingers, solder mask bleed, or excessive moisture absorption in BT resin.',
          followOnFa: 'Cross-section through marked bond-shelf coordinate to inspect heel crack beneath stitch.'
        },
        {
          id: 'pbga_mold_mask_edge',
          name: '2. Mold Cap-to-Solder Mask Perimeter Separation (Surface-Breaking)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 35,
          optimalGatePct: 64,
          defectDepthPct: 64,
          activeDieDelamPct: 0,
          leadframeDelamPct: 36,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 6,
          dieAttachSinglePct: 3,
          dieAttachCornerPct: 2,
          maxQuadrantPct: 10,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE UV FLUORESCENCE: Vivid green UV dye wicks under outer saw-singulated mold edge across solder-mask/EMC boundary.',
          ascanSignature: 'Sharp −1.0 phase inversion tracking inward along outer EMC/solder-mask step.',
          bscanSignature: 'Red horizontal inverted line starting cleanly at left/right saw edge of overmolded cap.',
          tscanSignature: 'Dark boundary frame along package perimeter edge.',
          cscanSignature: 'Crimson outer border breaking edge-to-interior >10% of mold/mask interface.',
          specLimitText: 'J-STD-020F §6.2.1.2c/d/h: REJECT — >10% mold/mask change or full-length surface-breaking separation.',
          criteriaRule: 'REJECT — Edge delam propagates via reflow & traps solder flux.',
          rootCause: 'Saw-singulation blade dullness / mechanical delamination or poor EMC adhesion to photo-imageable solder mask.',
          followOnFa: 'Vacuum UV fluorescent dye confirmation + cross-section at saw-singulated perimeter.'
        },
        {
          id: 'pbga_substrate_popcorn',
          name: '3. Inter-Layer BT Substrate Blister & Crack',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 35,
          optimalGatePct: 72,
          defectDepthPct: 72,
          activeDieDelamPct: 0,
          leadframeDelamPct: 12,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 45,
          dieAttachSinglePct: 30,
          dieAttachCornerPct: 18,
          maxQuadrantPct: 62,
          hasPopcornWingCrack: true,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Internal glass-weave resin separation & blister inside BT core; X-Z polish confirms cracked resin bridging between inner Cu planes.',
          ascanSignature: 'Deep negative reflection (72% depth) beneath die attach & within BT laminate core, shadowing BGA solder pads below.',
          bscanSignature: 'Vertical Q-BAM shows domed blister splitting BT core layers underneath silicon die.',
          tscanSignature: 'Large murky dark blister cloud across substrate center shadowing BGA rows.',
          cscanSignature: 'Bright red irregular cloud across deep laminate gate (Z = 72%).',
          specLimitText: 'J-STD-020F §6.2.1.2e/f: REJECT — Zero substrate blistering/popcorn delamination >10% within laminate.',
          criteriaRule: 'REJECT — Inner-layer Cu trace & microvia fatigue failure under thermal shock.',
          rootCause: 'Reflow vapor pressure exceeding BT resin glass transition peel strength.',
          followOnFa: 'Confirm inter-layer depth via B-Scan then section at blister apex.'
        },
        {
          id: 'pbga_dye_and_pull_crater',
          name: '4. BGA Corner Solder Crack & Pad Cratering (IPC-TM-650 2.4.53 Dye-and-Pull)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'backside',
          recFreqMhz: 50,
          optimalGatePct: 82,
          defectDepthPct: 82,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 26,
          dieAttachSinglePct: 14,
          dieAttachCornerPct: 14,
          maxQuadrantPct: 42,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'bga_dye_pull',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE IPC-TM-650 2.4.53 RED DYE & PULL: Mirror-image Type 1/Type 4 crimson dye stains 75–100% of perimeter corner BGA balls & exposes faint pink stain beneath lifted Cu pad craters!',
          ascanSignature: 'Backside / board-mounted BGA scan detects corner ball-to-pad crack (negative phase trough) missed by 0° X-ray.',
          bscanSignature: 'Horizontal red crack trace localized right across outer-corner BGA pad interfaces.',
          tscanSignature: 'Shadowed outer perimeter corner balls compared with clear inner balls.',
          cscanSignature: 'Outer 2×2 corner pads glow bright red relative to clean interior ball matrix.',
          specLimitText: 'IPC-TM-650 2.4.53 & IPC-A-610 / J-STD-001ES: 0% cracked BGA joints or resin pad craters permitted.',
          criteriaRule: 'REJECT — Mechanical board-flex / drop shock / CTE warpage corner fracture.',
          rootCause: 'In-circuit test (ICT) bed-of-nails board flexing or depanelization router strain on brittle SAC/ENIG IMC.',
          followOnFa: 'Execute IPC-TM-650 2.4.53: Degrease flux ≥1h, ≤20 inHg vacuum dye 30m, bake dry ≤100 °C, uniform vertical pull, map mirror halves!'
        }
      ]
    },
    {
      id: 'flipchip',
      name: 'Flip-Chip BGA & Capillary Underfill (100–230 MHz High-Freq C-SAM)',
      shortName: 'Flip-Chip Underfill',
      packageType: 'flipchip',
      governingSpec: 'IPC/JEDEC J-STD-020F §6.2.1.2g / MIL-STD-883 TM 2030',
      recFreqMhz: 150,
      recSide: 'top',
      description: 'Bare-back Si die (8,430 m/s, 19.64 MRayl) flipped onto Cu/C4 bumps with silica underfill (4.70 MRayl); silicon conducts 100–230 MHz ultrasound cleanly with almost zero attenuation.',
      stackLayers: [
        { name: 'DI Water Couplant', matId: 'water', zPct: 0 },
        { name: 'Bare Backside Silicon Die (19.64 MRayl)', matId: 'silicon', zPct: 24 },
        { name: 'Die Active Passivation → Underfill', matId: 'underfill', zPct: 54 },
        { name: 'C4 Solder Bump Grid (26.04 MRayl)', matId: 'solder', zPct: 72 },
        { name: 'Organic Substrate Laminate', matId: 'fr4', zPct: 88 }
      ],
      modes: [
        {
          id: 'fc_healthy',
          name: '0. Healthy Flip-Chip (Sharp C4 Bump Array & Void-Free Underfill)',
          isHealthy: true,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'PASS',
          recSide: 'top',
          recFreqMhz: 150,
          optimalGatePct: 54,
          defectDepthPct: 54,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 2,
          dieAttachSinglePct: 1,
          dieAttachCornerPct: 0,
          maxQuadrantPct: 4,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Continuous capillary underfill meniscus around all 4 die corners; zero UV dye seepage under die passivation.',
          ascanSignature: 'Very clean Si→C4 Solder positive echo (+0.14) and Si→Underfill mild negative boundary without −1.0 air spikes.',
          bscanSignature: 'Crisp regular C4 solder bump columns beneath flat low-attenuation Si roof.',
          tscanSignature: 'Even grid transmission with tiny high-impedance bump circles.',
          cscanSignature: 'Sub-20 µm resolution crisp bump array across entire die at 150 MHz with uniform underfill background.',
          specLimitText: 'J-STD-020F §6.2.1.2g: 0% delamination between underfill resin and active die; 0% voids bridging adjacent C4 bumps.',
          criteriaRule: 'PASS — Properly cured, void-free capillary underfill.',
          rootCause: 'Pre-underfill substrate bake + controlled capillary dispense fillet.',
          followOnFa: 'None.'
        },
        {
          id: 'fc_underfill_corner_delam',
          name: '1. Underfill-to-Die Corner Delamination (High-Stress Shear Zone)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 150,
          optimalGatePct: 54,
          defectDepthPct: 54,
          activeDieDelamPct: 18,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 18,
          dieAttachSinglePct: 18,
          dieAttachCornerPct: 18,
          maxQuadrantPct: 52,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE UV FLUORESCENCE: Neon green fluorescent epoxy wicks inward from outer underfill fillet down active Si corner right across corner C4 bumps!',
          ascanSignature: 'Massive −1.0 inverted echo (Si 19.64 → Air 0.0004) jumping +12 dB above bonded Si→Underfill background!',
          bscanSignature: 'Bright crimson gap peeling horizontally from die outer corner under active passivation.',
          tscanSignature: 'Pitch-black triangular corner shadow masking corner C4 solder bumps.',
          cscanSignature: 'Razor-sharp crimson/white triangle initiating at die corner tip and enveloping 3×3 outer C4 bumps.',
          specLimitText: 'J-STD-020F §6.2.1.2a & g: REJECT — 0% underfill-to-active-die delamination allowed.',
          criteriaRule: 'REJECT — Immediately unloads shear protection from corner C4 bumps causing solder fatigue crack.',
          rootCause: 'Highest Distance-to-Neutral-Point (DNP) CTE shear stress peeling poorly wet underfill fillet from Si polyimide/nitride.',
          followOnFa: 'Vacuum UV fluorescent epoxy penetration + fine polish cross-section through corner bump row.'
        },
        {
          id: 'fc_bump_void_bridging',
          name: '2. Underfill Dispense Void Bridging Adjacent C4 Bumps (Solder Extrusion Risk)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 150,
          optimalGatePct: 58,
          defectDepthPct: 58,
          activeDieDelamPct: 8,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 16,
          dieAttachSinglePct: 11,
          dieAttachCornerPct: 4,
          maxQuadrantPct: 28,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Closed capillary air pocket trapped between interior C4 bump columns; UV dye stays outside unless void connects to fillet.',
          ascanSignature: 'Full −1.0 air pocket echo spanning gap between neighboring C4 bumps in central bump field.',
          bscanSignature: 'Bright red void bridge spanning between two adjacent solder columns.',
          tscanSignature: 'Oval black shadow linking adjacent bump columns inside underfill gap.',
          cscanSignature: 'Circular/oval bright crimson void visibly wrapping around and bridging 2–4 C4 bumps.',
          specLimitText: 'NASA PEM-INST-001 / Industrial Flip-Chip Class 3: REJECT if any underfill void bridges adjacent C4 solder bumps.',
          criteriaRule: 'REJECT — Reflow molten solder extrudes cleanly down open void channel causing dead short!',
          rootCause: 'Dual-pass L-dispense race-tracking air trap around dense micro-bump array.',
          followOnFa: 'Compare directly against X-Ray solder extrusion elongation image along same void axis.'
        },
        {
          id: 'fc_cracked_c4_bumps',
          name: '3. Cracked / Non-Wet Perimeter C4 Micro-Bumps',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 180,
          optimalGatePct: 68,
          defectDepthPct: 68,
          activeDieDelamPct: 4,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 12,
          dieAttachSinglePct: 6,
          dieAttachCornerPct: 6,
          maxQuadrantPct: 24,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'bga_dye_pull',
          dyeExpectedPositive: false,
          dyeSignature: 'Mechanical bump fracture across UBM/IMC plane confirmed via parallel polishing through numbered corner row.',
          ascanSignature: 'Gating deep at C4 bump neck (68%) reveals localized −0.99 air crack turning normally faint +0.14 bump circle blazing bright red!',
          bscanSignature: 'Bright red broken bump interfaces on outer perimeter columns while center columns look normal.',
          tscanSignature: 'Dark swollen bump shadows along outer row at 180 MHz.',
          cscanSignature: 'Individual outer C4 bumps shine stark red vs. subdued dark-cyan healthy interior bumps (requires ≥150 MHz!).',
          specLimitText: 'J-STD-020F / MIL-STD-883: 0% cracked or open flip-chip C4 bumps permitted.',
          criteriaRule: 'REJECT — Open/intermittent high-speed I/O link caused by UBM crack.',
          rootCause: 'Substrate warpage lifting outer bumps before underfill or electromigration voiding.',
          followOnFa: 'Parallel planar sectioning down to cracked bump ring + SEM/EDS UBM check.'
        },
        {
          id: 'fc_underfill_fillet_sep',
          name: '4. Underfill Fillet Perimeter Separation (Edge Delam)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 110,
          optimalGatePct: 54,
          defectDepthPct: 54,
          activeDieDelamPct: 12,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 21,
          dieAttachSinglePct: 12,
          dieAttachCornerPct: 9,
          maxQuadrantPct: 34,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE UV FLUORESCENCE: Vivid green UV halo completely rings die edge gap where fillet peeled away from silicon sidewall.',
          ascanSignature: 'Full −1.0 inverted echo lining entire die edge ring inward 150–400 µm.',
          bscanSignature: 'Inward-trending red lip starting right at vertical Si die perimeter.',
          tscanSignature: 'Dark rectangular picture-frame border tracing entire die edge.',
          cscanSignature: 'Continuous bright red perimeter frame encroaching onto outer signal bumps.',
          specLimitText: 'J-STD-020F §6.2.1.2g/h: REJECT — continuous edge fillet separation violates environmental & stress integrity.',
          criteriaRule: 'REJECT — Moisture & flux migrate cleanly down peeled die sidewall.',
          rootCause: 'Mold/handling contamination on die edge or insufficient fillet dispense volume.',
          followOnFa: 'Vacuum UV fluorescent epoxy penetration + cross-section fillet angle inspection.'
        }
      ]
    },
    {
      id: 'power_die',
      name: 'Power Die Attach, RF GaN & DBC Substrates (MIL-STD-883 TM 2030)',
      shortName: 'Power / DBC',
      packageType: 'power',
      governingSpec: 'MIL-STD-883 Method 2030 / AQG 324 / RF GaN Specs',
      recFreqMhz: 35,
      recSide: 'backside',
      description: 'High-power Si/SiC/GaN dies soldered or sintered onto Cu flanges or DBC (Cu-Al₂O₃-Cu); requires strict single (<10%), corner (<10%), total (<50%), and quadrant (<70%) control.',
      stackLayers: [
        { name: 'DI Water Couplant', matId: 'water', zPct: 0 },
        { name: 'Cu Baseplate / Flange (42.1 MRayl)', matId: 'copper', zPct: 26 },
        { name: 'AuSn / SAC Solder or Sintered Ag', matId: 'solder', zPct: 54 },
        { name: 'Al₂O₃ / SiC / GaN Power Die', matId: 'alumina', zPct: 80 }
      ],
      modes: [
        {
          id: 'pwr_healthy',
          name: '0. Healthy Power / DBC Stack (Even Micro-Voids ≤6%)',
          isHealthy: true,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'PASS',
          recSide: 'backside',
          recFreqMhz: 35,
          optimalGatePct: 54,
          defectDepthPct: 54,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 6,
          dieAttachSinglePct: 2,
          dieAttachCornerPct: 1,
          maxQuadrantPct: 9,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Solid solder & DBC edge fillets; zero UV dye seepage beneath ceramic/Cu flange.',
          ascanSignature: 'Strong positive Cu→Solder vs. minor pinhole reflections; unobstructed backwall echo across whole chip.',
          bscanSignature: 'Parallel horizontal reflection lines with high thermal continuity.',
          tscanSignature: 'High uniform transmission through Cu flange, solder, and ceramic/die.',
          cscanSignature: 'Scattered sub-2% pinhole specks inside solid cyan/blue bonded contact region.',
          specLimitText: 'TM 2030 §3.7: ≤50% Total, ≤10% Single/Corner, ≤70% Quadrant (Space RF GaN: ≤10% total).',
          criteriaRule: 'PASS — Excellent θ_JC thermal conductivity.',
          rootCause: 'Vacuum reflow soldering removing flux outgassing bubbles.',
          followOnFa: 'Baseline thermal impedance calibration.'
        },
        {
          id: 'pwr_macro_corner_reject',
          name: '1. Single Macro-Void (14%) & Corner Void (13%) — TM 2030 §3.7b REJECT',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'backside',
          recFreqMhz: 35,
          optimalGatePct: 54,
          defectDepthPct: 54,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 34,
          dieAttachSinglePct: 14,
          dieAttachCornerPct: 13,
          maxQuadrantPct: 48,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Closed internal solder gas pocket; cross-section confirms hollow smooth-walled cavity reducing θ_JC.',
          ascanSignature: 'Sharp −1.0 air inversion across single large circular pocket and SE corner edge.',
          bscanSignature: 'Wide red horizontal gap directly underneath active MOSFET/GaN region.',
          tscanSignature: 'Sharp dark round void + dark SE corner cutout in THRU-Scan.',
          cscanSignature: 'Though Total (34%) is under 50%, BOTH Single (14%) and Corner (13%) violate TM 2030 §3.7b!',
          specLimitText: 'MIL-STD-883 TM 2030 §3.7b: REJECT — Any single void >10% or any corner void >10%.',
          criteriaRule: 'REJECT — Hot-spot thermal runaway risk and unsupported die corner fracture.',
          rootCause: 'Insufficient vacuum purge during eutectic/SAC reflow or flux puddle coalescence.',
          followOnFa: 'Toggle TM 2030 Quadrant overlay + X-ray verification of exact void morphology.'
        },
        {
          id: 'pwr_quadrant_70_reject',
          name: '2. Quadrant Void Concentration (76%) — TM 2030 §3.7c REJECT',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'backside',
          recFreqMhz: 35,
          optimalGatePct: 54,
          defectDepthPct: 54,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 38,
          dieAttachSinglePct: 7,
          dieAttachCornerPct: 8,
          maxQuadrantPct: 76,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Cluster of micro-voids concentrated entirely inside Q1 (upper-left quadrant); section confirms localized dewetting.',
          ascanSignature: 'Dense cluster of overlapping −1.0 inverted spikes inside Quadrant 1, while Quadrants 2–4 read cleanly bonded.',
          bscanSignature: 'Swarm of closely spaced red gaps across left half of scanline.',
          tscanSignature: 'Upper-left quadrant renders nearly solid black; rest of chip passes ultrasound cleanly.',
          cscanSignature: 'TRAP TEST: Total (38% <= 50%), Single (7% <= 10%), Corner (8% <= 10%) ALL PASS — ONLY 4-Quadrant Bisection (76% > 70%) catches the TM 2030 §3.7c REJECT!',
          specLimitText: 'MIL-STD-883 TM 2030 §3.7c: REJECT — Any quadrant exhibiting contact area voids >70% when bisected.',
          criteriaRule: 'REJECT — Concentrated quadrant starvation induces extreme thermal gradient and die tilt/crack.',
          rootCause: 'Tilted collet placement squeezing solder out of Q1 or localized substrate oxide spot.',
          followOnFa: 'Always run 4-quadrant area calculation per TM 2030 Fig. 2030-1.'
        },
        {
          id: 'pwr_dbc_edge_delam',
          name: '3. DBC Ceramic-to-Cu Baseplate Edge Delamination (Surface-Breaking)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'backside',
          recFreqMhz: 25,
          optimalGatePct: 48,
          defectDepthPct: 48,
          activeDieDelamPct: 0,
          leadframeDelamPct: 32,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 35,
          dieAttachSinglePct: 24,
          dieAttachCornerPct: 24,
          maxQuadrantPct: 60,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE UV FLUORESCENCE: Liquid fluorescent epoxy penetrates inward 3.5 mm from outer DBC copper-clad ceramic shoulder along brittle Al₂O₃-Cu eutectic bond.',
          ascanSignature: 'Needs 25 MHz low-frequency penetration through thick 2 mm Cu flange; shows sweeping −1.0 air inversion along edge.',
          bscanSignature: 'Knife-edge red gap slicing horizontally between Cu foil and Al₂O₃ tile.',
          tscanSignature: 'Bold black border frame enveloping edges of ceramic substrate.',
          cscanSignature: 'Red advancing delam wave peeling inward from DBC edge due to power-cycling CTE fatigue.',
          specLimitText: 'AQG 324 / MIL-STD-883 TM 2030: REJECT — Growing DBC edge delam >10% or any surface-breaking ceramic/Cu disbond.',
          criteriaRule: 'REJECT — Propagates catastrophically under power cycling causing HV arc-over and thermal runaway.',
          rootCause: 'Thermal shock fatigue between Cu (17 ppm/°C) and Al₂O₃ (7 ppm/°C).',
          followOnFa: 'Vacuum UV fluorescent dye confirmation along DBC perimeter + cross-section inspection.'
        },
        {
          id: 'pwr_sintered_ag_porosity',
          name: '4. TRAP: Sintered-Ag Baseline Micro-Porosity vs. True Disbond',
          isHealthy: true,
          isArtifactTrap: true,
          artifactType: 'none',
          severity: 'PASS',
          recSide: 'backside',
          recFreqMhz: 50,
          optimalGatePct: 54,
          defectDepthPct: 54,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 14,
          dieAttachSinglePct: 2,
          dieAttachCornerPct: 2,
          maxQuadrantPct: 16,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Micro-porous sintered Ag sponge structure (nominal 10–15% engineered micro-porosity); continuous inter-metallic Ag-to-Cu sintering with zero gross air gap.',
          ascanSignature: 'Uniform mottled speckle echoes WITHOUT continuous −1.0 planar air reflection; T-scan remains moderately transmissive.',
          bscanSignature: 'Textured salt-and-pepper grain along bondline with intact underlying die/ceramic echo.',
          tscanSignature: 'Even semi-bright mottled transmission (NOT solid black blockage).',
          cscanSignature: 'TRAP: High gain makes normal porous sintered-Ag look like "voiding" — compare strictly against Golden Process Baseline!',
          specLimitText: 'J-STD-035 & IMAPS Sintered-Ag Guidelines: Compare speckle intensity against validated Golden Sample; distinguish porous texture from true macro-disbond.',
          criteriaRule: 'PASS (Normal Sintered-Ag Morphology) — Calibrate gain on Golden Process Sample.',
          rootCause: 'Pressure-assisted silver nanoparticle sintering naturally yields 8–15% sub-micron connected porosity.',
          followOnFa: 'Confirm with Golden Baseline A-scan waveform comparison before mistaking porosity for solder voids.'
        }
      ]
    },
    {
      id: 'mlcc_cer',
      name: 'Ceramic Capacitors (MLCC — MIL-PRF-123 / MIL-PRF-49470 / EIA-469)',
      shortName: 'MLCC Capacitors',
      packageType: 'mlcc',
      governingSpec: 'MIL-PRF-123 / MIL-PRF-49470 / MIL-STD-1580 DPA',
      recFreqMhz: 75,
      recSide: 'top',
      description: 'High-velocity BaTiO₃ ceramic (5,400 m/s, 31.3 MRayl) interleaved with Ni/Pd/Ag inner electrodes; non-destructive C-SAM screening mandatory on MIL-PRF-123 space capacitors.',
      stackLayers: [
        { name: 'DI Water Couplant', matId: 'water', zPct: 0 },
        { name: 'Top BaTiO₃ Cover Margin', matId: 'batio3', zPct: 22 },
        { name: 'Active Interleaved Electrodes', matId: 'copper', zPct: 50 },
        { name: 'Bottom Margin Ceramic', matId: 'batio3', zPct: 78 },
        { name: 'End-Termination Solder Cap', matId: 'solder', zPct: 88 }
      ],
      modes: [
        {
          id: 'mlcc_healthy',
          name: '0. Healthy MIL-PRF-123 MLCC (Uniform Electrode Stack)',
          isHealthy: true,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'PASS',
          recSide: 'top',
          recFreqMhz: 75,
          optimalGatePct: 50,
          defectDepthPct: 50,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 0,
          dieAttachSinglePct: 0,
          dieAttachCornerPct: 0,
          maxQuadrantPct: 0,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Zero green UV dye penetration into ceramic margin or along SnPb termination lip.',
          ascanSignature: 'Clean BaTiO₃ cover echo + smooth periodic electrode stack pulse train + clear backwall echo.',
          bscanSignature: 'Even, flat interleaved horizontal lines spanning symmetrically from left to right.',
          tscanSignature: 'Uniform high transmission across complete rectangular MLCC footprint.',
          cscanSignature: 'Even deep blue/cyan reflection image across body length without red air islands.',
          specLimitText: 'MIL-PRF-123 / MIL-PRF-49470 / EIA-469: Zero planar delaminations, zero flex cracks, zero electrode bridging voids.',
          criteriaRule: 'PASS — Compliant space-grade MLCC screening.',
          rootCause: 'Co-fired binder burnout without trapped pyrolysis gas.',
          followOnFa: 'DPA destructive section on lot sample only per MIL-PRF-123 Group B/1580.'
        },
        {
          id: 'mlcc_planar_delam',
          name: '1. Internal Electrode Planar Delamination (MIL-PRF-123 Reject)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 75,
          optimalGatePct: 44,
          defectDepthPct: 44,
          activeDieDelamPct: 35,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 35,
          dieAttachSinglePct: 35,
          dieAttachCornerPct: 12,
          maxQuadrantPct: 55,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Closed internal delamination along electrode plate; cross-sectioning along C-SAM marker cleanly exposes split ceramic-to-Pd electrode gap.',
          ascanSignature: 'Strong −0.9999 inverted phase trough midway through stack killing lower electrode & backwall echoes!',
          bscanSignature: 'Sharp crimson horizontal fissure slicing across central capacitor plate stack.',
          tscanSignature: 'Pitch-black THRU-Scan silhouette — 100% screening catches ANY depth planar split instantly!',
          cscanSignature: 'Bright crimson oval pocket across center plate zone completely invisible to X-ray!',
          specLimitText: 'MIL-PRF-123 & MIL-STD-1580 Req 7.1: REJECT — Zero internal delamination separating active electrodes permitted.',
          criteriaRule: 'REJECT — Traps voltage stress causing catastrophic low-voltage insulation resistance collapse (short/fire).',
          rootCause: 'Rapid binder burnout or pressing lamination stress between dielectric tape layers.',
          followOnFa: '100% T-Scan ultrasonic screening rejects affected chips prior to destructive DPA.'
        },
        {
          id: 'mlcc_45deg_flex_crack',
          name: '2. 45° Board-Flex / Thermal Shock Crack (UV Dye-Positive End-Cap)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 100,
          optimalGatePct: 58,
          defectDepthPct: 58,
          activeDieDelamPct: 0,
          leadframeDelamPct: 28,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 24,
          dieAttachSinglePct: 20,
          dieAttachCornerPct: 20,
          maxQuadrantPct: 45,
          hasPopcornWingCrack: true,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE UV FLUORESCENCE: Neon green dye wicks straight down open 45° crack starting underneath end-termination cap across opposite plates!',
          ascanSignature: 'Stepping echo arrival times near end-termination lip + strong inverted −1.0 crack face signal.',
          bscanSignature: 'Textbook diagonal 45° crimson V-crack rising from bottom end-cap solder edge upward into active stack!',
          tscanSignature: 'Oblique black line slicing cleanly across termination shoulder.',
          cscanSignature: 'Bright curved crimson crescent hugging one end-termination corner.',
          specLimitText: 'EIA-469 / MIL-PRF-123 / MIL-STD-1580: REJECT — Zero flex cracks or thermal-shock fractures allowed.',
          criteriaRule: 'REJECT — Dead short fire hazard as crack spans opposing polarity plates + humidity ingress.',
          rootCause: 'Excessive PCB depanelization bend strain or localized soldering iron thermal shock.',
          followOnFa: 'Vacuum UV fluorescent dye + lateral DPA grind perpendicular to termination face.'
        },
        {
          id: 'mlcc_knit_void',
          name: '3. Dielectric Knit-Line Void Bridging Opposing Plates',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 100,
          optimalGatePct: 52,
          defectDepthPct: 52,
          activeDieDelamPct: 22,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 22,
          dieAttachSinglePct: 16,
          dieAttachCornerPct: 6,
          maxQuadrantPct: 30,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: false,
          dyeSignature: 'Closed firing void between N and N+1 electrode plates; DPA cross-section measures void ≥50% of inter-electrode dielectric thickness.',
          ascanSignature: 'High-frequency 100 MHz −1.0 reflection from localized sub-millimeter pocket inside BaTiO₃.',
          bscanSignature: 'Small bright red lenticular pocket sitting squarely between two neighboring electrode lines.',
          tscanSignature: 'Distinct round/lenticular dark shadow in center ceramic body.',
          cscanSignature: 'Compact crimson spot sitting mid-span inside active overlap zone.',
          specLimitText: 'MIL-PRF-123 / MIL-PRF-49470: REJECT if void reduces remaining effective dielectric spacing below 50% nominal.',
          criteriaRule: 'REJECT — Local electric field spikes exceed ceramic dielectric breakdown leading to DWV failure.',
          rootCause: 'Foreign fiber/lint burning out during firing leaving hollow void between electrodes.',
          followOnFa: 'Mark X-Y coordinate on C-SAM and polish precisely to mid-void section.'
        },
        {
          id: 'mlcc_end_term_sep',
          name: '4. End-Termination Metallization Separation (Loss of Capacitance)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 75,
          optimalGatePct: 34,
          defectDepthPct: 34,
          activeDieDelamPct: 0,
          leadframeDelamPct: 48,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 30,
          dieAttachSinglePct: 30,
          dieAttachCornerPct: 15,
          maxQuadrantPct: 50,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'pem_vac_epoxy',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE UV FLUORESCENCE: Vivid green UV dye infiltrates completely between Cu/Ag base termination and sintered BaTiO₃ body end face.',
          ascanSignature: 'Immediate shallow −1.0 negative trough along end-cap band before inner electrodes appear.',
          bscanSignature: 'Crimson vertical-angled rim detaching end termination from internal electrode tabs.',
          tscanSignature: 'Dark band eclipsing entire end-cap termination width.',
          cscanSignature: 'Continuous bright crimson wall separating entire left end-cap from ceramic brick.',
          specLimitText: 'MIL-PRF-123 / J-STD-020: REJECT — Zero end-termination blistering/separation allowed.',
          criteriaRule: 'REJECT — Intermittent open / severe ESR jump / delamination of external plate bus.',
          rootCause: 'Termination firing mismatch or Sn/Pb leaching through thin Ni barrier.',
          followOnFa: 'UV fluorescent dye + longitudinal polish checking electrode tab contact to base Ag/Cu.'
        }
      ]
    },
    {
      id: 'hermetic_lid',
      name: 'Hermetic Seal Ring, Ceramic Cavity & Glass Diode (TM 2030 / TM 1014 Cond C)',
      shortName: 'Hermetic / Diode',
      packageType: 'hermetic',
      governingSpec: 'MIL-STD-883 TM 2030 / TM 1014 Cond C / MIL-STD-1580 Req 13.1',
      recFreqMhz: 50,
      recSide: 'top',
      description: 'Alumina ceramic / Kovar AuSn seal frame and glass-bodied diodes; air cavity inside lid reflects ultrasound intentionally, so seal ring & backside die-attach require dedicated gates.',
      stackLayers: [
        { name: 'DI Water Couplant', matId: 'water', zPct: 0 },
        { name: 'Kovar / Alumina Seal Frame (40 MRayl)', matId: 'alumina', zPct: 24 },
        { name: 'AuSn Eutectic Seal Ring Braze', matId: 'solder', zPct: 46 },
        { name: 'Ceramic Cavity Floor / Seal Wall', matId: 'alumina', zPct: 72 },
        { name: 'Package Bottom Base', matId: 'copper', zPct: 90 }
      ],
      modes: [
        {
          id: 'herm_healthy',
          name: '0. Healthy Hermetic Seal Frame & Backside Die Attach',
          isHealthy: true,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'PASS',
          recSide: 'top',
          recFreqMhz: 50,
          optimalGatePct: 46,
          defectDepthPct: 46,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 4,
          dieAttachSinglePct: 2,
          dieAttachCornerPct: 1,
          maxQuadrantPct: 6,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'hermetic_bomb',
          dyeExpectedPositive: false,
          dyeSignature: 'MIL-STD-883 TM 1014 Cond C / TM 1071 Cond C Dye Bomb Negative: Zero UV fluorescence inside seal wall or cavity interior.',
          ascanSignature: 'NOTE: Center cavity ALWAYS shows −1.0 air reflection from sealed N₂ interior — inspect ONLY perimeter AuSn seal ring (46% gate) and backside die attach!',
          bscanSignature: 'Solid bright positive AuSn seal shoulders on left and right rim; intentional flat cavity air roof in center.',
          tscanSignature: 'High transmission around bonded seal ring perimeter walls.',
          cscanSignature: 'Clean uniform blue-cyan frame completely encircling seal perimeter.',
          specLimitText: 'MIL-STD-883 TM 2030 & MIL-PRF-38534: Continuous hermetic braze >50% seal-ring width intact; TM 2030 die-attach rules.',
          criteriaRule: 'PASS — Continuous circumferential hermeticity and void-free die attach.',
          rootCause: 'Clean AuSn preform seam welding & uniform substrate metallization.',
          followOnFa: 'None.'
        },
        {
          id: 'herm_seal_channel_void',
          name: '1. Seal-Ring Channel Void >50% Width (TM 1014 Cond C Dye Bomb Fail)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 50,
          optimalGatePct: 46,
          defectDepthPct: 46,
          activeDieDelamPct: 0,
          leadframeDelamPct: 42,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 22,
          dieAttachSinglePct: 16,
          dieAttachCornerPct: 16,
          maxQuadrantPct: 40,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'hermetic_bomb',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE TM 1014 COND C PRESSURIZED DYE BOMB: After 90 psi × 2 hr Zyglo fluorescent penetrant immersion, UV light reveals glowing leak channel completely across seal ring into cavity!',
          ascanSignature: 'Probing perimeter AuSn seal wall finds continuous −1.0 air gap bridging across >60% of seal frame width.',
          bscanSignature: 'Red gap slicing outward from cavity through AuSn braze channel toward outside air.',
          tscanSignature: 'Dark notch cutting through bright perimeter seal-ring wall.',
          cscanSignature: 'Bright crimson worm-track channel extending from exterior seal edge cleanly into cavity.',
          specLimitText: 'MIL-STD-883 TM 1014 Cond C & MIL-PRF-38535: REJECT — Any radial continuous leak path or seal-ring reduction >50% width.',
          criteriaRule: 'REJECT — Gross-leak hermeticity breach risking moisture condensation & internal corrosion.',
          rootCause: 'Rolled seam-weld roller skip, trapped flux/solder ball void, or cracked ceramic ring metallization.',
          followOnFa: 'Confirm gross leak path via MIL-STD-883 TM 1014 Cond C pressurized fluorescent dye bomb + delid inspect.'
        },
        {
          id: 'herm_backside_da_delam',
          name: '2. AuSn Die-Attach Voiding Beneath Ceramic Floor (Backside 50 MHz)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'backside',
          recFreqMhz: 50,
          optimalGatePct: 38,
          defectDepthPct: 38,
          activeDieDelamPct: 0,
          leadframeDelamPct: 0,
          fullLengthSurfaceBreaking: false,
          dieAttachTotalPct: 54,
          dieAttachSinglePct: 28,
          dieAttachCornerPct: 18,
          maxQuadrantPct: 74,
          hasPopcornWingCrack: false,
          surfaceBreaking: false,
          dyePenetrantMethod: 'hermetic_bomb',
          dyeExpectedPositive: false,
          dyeSignature: 'Hermetic cavity protects exterior; backside C-SAM void map correlates 1:1 with X-ray & post-delid TM 2019 die shear failure.',
          ascanSignature: 'CRITICAL: Top-side cannot image die-attach through sealed N₂ cavity — flip 180° to scan through flat ceramic floor!',
          bscanSignature: 'Backside B-Scan exposes 54% red unbonded AuSn layer directly under Si die.',
          tscanSignature: 'Center cavity always blocks T-scan — Backside Pulse-Echo C-SAM is the ONLY acoustic mode that works!',
          cscanSignature: 'Backside gated map shows 54% Total / 28% Single / 74% Quadrant unbonded AuSn eutectic!',
          specLimitText: 'MIL-STD-883 TM 2030 §3.7a/b/c: REJECT — Fails all three criteria (>50% total, >10% single, >70% quad).',
          criteriaRule: 'REJECT — Severe AuSn non-wetting violating TM 2030 die attach integrity.',
          rootCause: 'Depleted AuSn preform scrubbing or oxidized Mo/Au cavity plating.',
          followOnFa: 'Correlate backside C-SAM with X-ray TM 2012, then run TM 2019 Die Shear during DPA.'
        },
        {
          id: 'herm_corner_braze_delam',
          name: '3. Corner Kovar Seal-Ring Braze Separation',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 50,
          optimalGatePct: 46,
          defectDepthPct: 46,
          activeDieDelamPct: 0,
          leadframeDelamPct: 30,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 18,
          dieAttachSinglePct: 14,
          dieAttachCornerPct: 14,
          maxQuadrantPct: 32,
          hasPopcornWingCrack: false,
          surfaceBreaking: true,
          dyePenetrantMethod: 'hermetic_bomb',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE TM 1014 COND C DYE BOMB: Bright green Zyglo dye collects inside corner CuAg braze fillet between Kovar ring and alumina step.',
          ascanSignature: 'High-amplitude −1.0 inverted echo sweeping across NE corner braze fillet.',
          bscanSignature: 'Edge-hugging red delam separating Kovar frame foot from ceramic shoulder.',
          tscanSignature: 'Corner darkening interrupting seal-frame bright border.',
          cscanSignature: 'Bright crimson wedge cutting across 70% of corner braze width.',
          specLimitText: 'MIL-PRF-38534 / TM 2030: REJECT — Brazed frame separation >50% seal wall width.',
          criteriaRule: 'REJECT — Fatigue-prone fine/gross leak failure under centrifuge/shock.',
          rootCause: 'Kovar ring thermal shock during high-temp lid sealing or board rework.',
          followOnFa: 'Helium fine-leak TM 1014 Cond A + pressurized dye bomb Cond C.'
        },
        {
          id: 'herm_glass_diode_crack',
          name: '4. Glass-to-Metal Seal Radial Crack (MIL-STD-1580 Req 13.1 UV Dye)',
          isHealthy: false,
          isArtifactTrap: false,
          artifactType: 'none',
          severity: 'REJECT',
          recSide: 'top',
          recFreqMhz: 75,
          optimalGatePct: 40,
          defectDepthPct: 40,
          activeDieDelamPct: 0,
          leadframeDelamPct: 38,
          fullLengthSurfaceBreaking: true,
          dieAttachTotalPct: 12,
          dieAttachSinglePct: 12,
          dieAttachCornerPct: 12,
          maxQuadrantPct: 24,
          hasPopcornWingCrack: true,
          surfaceBreaking: true,
          dyePenetrantMethod: 'hermetic_bomb',
          dyeExpectedPositive: true,
          dyeSignature: 'POSITIVE MIL-STD-1580 REQ 13.1 / MIL-STD-750 TM 1071 COND C: Fluorescent penetrant fills hairline glass crack along Dumet/Kovar plug right to die cavity!',
          ascanSignature: '180° negative crack echo obliquely dipping from glass wall inward to metal plug interface.',
          bscanSignature: 'Diagonal crimson crack line radiating from glass shoulder into internal slug.',
          tscanSignature: 'Sharp linear shadow traversing glass bead seal.',
          cscanSignature: 'Crisp curved red hairline fracture along glass-to-metal meniscus.',
          specLimitText: 'MIL-STD-1580 Req 13.1 & MIL-STD-750 TM 2101: REJECT — Zero glass meniscus cracks reaching metal seal permitted.',
          criteriaRule: 'REJECT — Complete loss of glass diode hermeticity causing reverse-leakage drift.',
          rootCause: 'Lead bending within 1.5 mm of glass body without stress-relief pliers.',
          followOnFa: 'Pressurized Zyglo fluorescent dye penetrant under 365 nm UV per MIL-STD-1580 Req 13.1.'
        }
      ]
    }
  ];

  function getCommodityById(id) {
    for (var i = 0; i < CSAM_COMMODITIES.length; i += 1) {
      if (CSAM_COMMODITIES[i].id === id) return CSAM_COMMODITIES[i];
    }
    return CSAM_COMMODITIES[0];
  }

  function getModeById(commodityId, modeId) {
    var comm = getCommodityById(commodityId);
    for (var i = 0; i < comm.modes.length; i += 1) {
      if (comm.modes[i].id === modeId) return comm.modes[i];
    }
    return comm.modes[0];
  }

  var CSAM_REALISM_TIERS = [
    {
      id: 'obvious',
      name: 'Textbook / Training',
      badge: 'TRAINING',
      widthScale: 1.15,
      contrastScale: 1.0,
      noiseAmp: 0.03,
      description: 'High-contrast idealized delamination and void shapes for learning acoustic fundamentals.'
    },
    {
      id: 'realistic',
      name: 'Production Realistic',
      badge: 'PRODUCTION',
      widthScale: 0.85,
      contrastScale: 0.84,
      noiseAmp: 0.08,
      description: 'Realistic silica-filled EMC ultrasonic speckle, diffracted die edges, and natural SNR.'
    },
    {
      id: 'expert',
      name: 'Expert Eye / Subtle',
      badge: 'EXPERT EYE',
      widthScale: 0.50,
      contrastScale: 0.56,
      noiseAmp: 0.14,
      description: 'Tight hairline cracks, subtle low-amplitude air gaps, and elevated silica scattering; pair with 2.5x Loupe, Golden Ref Overlay & FFT Spectrum.'
    }
  ];

  function getRealismTier(id) {
    for (var i = 0; i < CSAM_REALISM_TIERS.length; i += 1) {
      if (CSAM_REALISM_TIERS[i].id === id) return CSAM_REALISM_TIERS[i];
    }
    return CSAM_REALISM_TIERS[1];
  }

  // Models Snell's Law acoustic refraction (water 1480 m/s -> solid c_m), depth multiplier, and spherical aberration / longitudinal-to-shear mode conversion
  function computeSnellFocusShift(waterShiftMm, materialId, focalLengthMm, apertureMm) {
    var wShift = clamp(Number(waterShiftMm !== undefined ? waterShiftMm : 0.45), 0.02, 10);
    var mat = getMaterialById(materialId || 'emc');
    var fl = clamp(Number(focalLengthMm || 12.7), 4, 60);
    var ap = clamp(Number(apertureMm || 6.35), 1.5, 25);

    var velocityRatio = mat.velocityMs / 1480;
    var solidFocusDepthMm = wShift * velocityRatio;
    var reqWaterShiftFor1mmSolid = 1 / velocityRatio;
    var criticalAngleDeg = Math.asin(Math.min(0.999, 1480 / Math.max(1481, mat.velocityMs))) * (180 / Math.PI);
    var lensHalfAngleDeg = Math.atan((ap * 0.5) / fl) * (180 / Math.PI);

    var aberrationRisk = 'LOW_PARAXIAL';
    var guidance = 'Paraxial beam (' + roundTo(lensHalfAngleDeg, 1) + '° < ' + roundTo(criticalAngleDeg, 1) + '° critical angle): Minimal mode conversion; stepping transducer Z downward ' + roundTo(wShift, 2) + ' mm lowers focal plane ' + roundTo(solidFocusDepthMm, 2) + ' mm inside ' + mat.name + '.';
    if (lensHalfAngleDeg > criticalAngleDeg * 0.85) {
      aberrationRisk = 'HIGH_MODE_CONVERSION';
      guidance = '⚠ SPHERICAL ABERRATION / SHEAR MODE CONVERSION: Lens half-angle (' + roundTo(lensHalfAngleDeg, 1) + '°) approaches critical longitudinal angle (' + roundTo(criticalAngleDeg, 1) + '°)! Swap to slower F/# lens (longer FL) for clean focus in ' + mat.name + '.';
    } else if (lensHalfAngleDeg > criticalAngleDeg * 0.60) {
      aberrationRisk = 'MODERATE_SPHERICAL';
      guidance = 'Moderate spherical aberration at ' + roundTo(lensHalfAngleDeg, 1) + '° in high-velocity ' + mat.name + ' (' + roundTo(velocityRatio, 2) + '× water focus shift); gate tightly around target interface.';
    }

    return {
      material: mat,
      waterShiftMm: roundTo(wShift, 3),
      velocityRatio: roundTo(velocityRatio, 2),
      solidFocusDepthMm: roundTo(solidFocusDepthMm, 3),
      reqWaterShiftFor1mmSolid: roundTo(reqWaterShiftFor1mmSolid, 3),
      criticalAngleDeg: roundTo(criticalAngleDeg, 1),
      lensHalfAngleDeg: roundTo(lensHalfAngleDeg, 1),
      aberrationRisk: aberrationRisk,
      guidance: guidance
    };
  }

  // Models J-STD-035 Annex B capillary water wicking into surface-breaking delamination gaps over DI tank soak duration
  function computeWaterIngressDecay(soakMinutes, gapMicrons, materialId) {
    var soak = clamp(Number(soakMinutes !== undefined ? soakMinutes : 0), 0, 120);
    var gapUm = clamp(Number(gapMicrons !== undefined ? gapMicrons : 2.0), 0.1, 100);
    var mat = getMaterialById(materialId || 'emc');
    var z1 = mat.impedanceMRayl;

    // Characteristic Washburn saturation time constant shrinks cleanly for narrower/capillary fissures vs wide cracks
    var tauMin = clamp(24 / Math.sqrt(gapUm), 4, 28);
    var fillFraction = soak <= 0 ? 0 : (1 - Math.exp(-soak / tauMin));
    var zEff = Math.pow(0.0004, 1 - fillFraction) * Math.pow(1.48, fillFraction);

    var rDry = (0.0004 - z1) / (0.0004 + z1);
    var rEffective = (zEff - z1) / (zEff + z1);
    var reflEnergyDryPct = rDry * rDry * 100;
    var reflEnergyEffPct = rEffective * rEffective * 100;
    var contrastDropDb = 20 * Math.log10(Math.max(0.05, Math.abs(rDry)) / Math.max(0.05, Math.abs(rEffective)));

    var status = 'DRY_RELIABLE';
    var recommendedBakeHr = 0;
    var guidance = 'Dry un-soaked gap (R = ' + roundTo(rEffective, 4) + ', ' + roundTo(reflEnergyEffPct, 1) + '% reflection): Full solid-to-air 180° phase inversion preserved.';
    if (fillFraction >= 0.72) {
      status = 'FALSE_ADHESION_MASKED';
      recommendedBakeHr = 24;
      guidance = '⚠ J-STD-035 ANNEX B FALSE ADHESION RISK (' + Math.round(fillFraction * 100) + '% water-filled): Reflection plunged −' + roundTo(contrastDropDb, 1) + ' dB (' + roundTo(reflEnergyEffPct, 1) + '%)! Bake 125 °C ≥24 hr & re-scan quickly or confirm via UV dye!';
    } else if (fillFraction >= 0.25) {
      status = 'PARTIAL_WICKING';
      recommendedBakeHr = 12;
      guidance = 'Partial capillary wicking (' + Math.round(fillFraction * 100) + '% water fill, −' + roundTo(contrastDropDb, 1) + ' dB contrast loss): Complete scan immediately before crack saturates; bake 125 °C before UV dye.';
    }

    return {
      material: mat,
      soakMinutes: roundTo(soak, 1),
      gapMicrons: roundTo(gapUm, 2),
      fillFraction: roundTo(fillFraction, 3),
      zEffMRayl: roundTo(zEff, 4),
      rDry: roundTo(rDry, 4),
      rEffective: roundTo(rEffective, 4),
      reflEnergyDryPct: roundTo(reflEnergyDryPct, 2),
      reflEnergyEffPct: roundTo(reflEnergyEffPct, 2),
      contrastDropDb: roundTo(contrastDropDb, 2),
      status: status,
      recommendedBakeHr: recommendedBakeHr,
      guidance: guidance
    };
  }

  // Models Gaussian ultrasonic transducer TX spectrum vs. frequency-dependent two-way acoustic low-pass downshift
  function computeRfSpectrum(freqMhz, materialId, depthMm) {
    var f0 = clamp(Number(freqMhz !== undefined ? freqMhz : 50), 15, 230);
    var mat = getMaterialById(materialId || 'emc');
    var depth = clamp(Number(depthMm !== undefined ? depthMm : 1.0), 0.05, 12);
    var sigma = 0.28 * f0; // ~66% fractional -6 dB transducer bandwidth
    var fMax = f0 * 2.2;
    var bins = [];
    var sumF = 0;
    var sumRx = 0;

    for (var i = 0; i < 48; i += 1) {
      var f = (i / 47) * fMax;
      var txMag = Math.exp(-((f - f0) * (f - f0)) / (2 * sigma * sigma));
      var attenDb = 2 * mat.attenDbMmMhz * f * depth;
      var rxMag = txMag * Math.pow(10, -attenDb / 20);
      sumF += f * rxMag;
      sumRx += rxMag;
      bins.push({
        fMhz: roundTo(f, 1),
        txMag: roundTo(txMag, 4),
        rxMag: roundTo(rxMag, 4)
      });
    }

    var rxCenterMhz = sumRx > 0 ? (sumF / sumRx) : f0;
    var downshiftMhz = Math.max(0, f0 - rxCenterMhz);
    var bw6dBMhz = 2.355 * sigma * 0.71;

    return {
      material: mat,
      txCenterMhz: roundTo(f0, 1),
      rxCenterMhz: roundTo(rxCenterMhz, 1),
      downshiftMhz: roundTo(downshiftMhz, 1),
      bw6dBMhz: roundTo(bw6dBMhz, 1),
      bins: bins,
      summary: 'TX f₀ = ' + roundTo(f0, 1) + ' MHz → Returning RX centroid = ' + roundTo(rxCenterMhz, 1) + ' MHz (−' + roundTo(downshiftMhz, 1) + ' MHz silica low-pass attenuation shift across ' + roundTo(depth, 2) + ' mm ' + mat.name + ').'
    };
  }

  // Synthesizes authentic RF A-Scan time-of-flight trace with gated window, phase polarity, multiples & Golden Ref
  function synthesizeAScanWaveform(params) {
    var p = params || {};
    var comm = getCommodityById(p.commodityId);
    var mode = getModeById(comm.id, p.modeId);
    var scanSide = p.scanSide === 'backside' ? 'backside' : 'top';
    var probeRegion = p.probeRegion || 'defect'; // 'defect' | 'bonded' | 'lead_edge'
    var freqMhz = clamp(Number(p.freqMhz !== undefined ? p.freqMhz : mode.recFreqMhz) || 50, 15, 230);
    var gateStartPct = clamp(Number(p.gateStartPct !== undefined ? p.gateStartPct : mode.optimalGatePct - 6), 5, 92);
    var gateWidthPct = clamp(Number(p.gateWidthPct !== undefined ? p.gateWidthPct : 14), 4, 35);
    var gainDb = clamp(Number(p.gainDb !== undefined ? p.gainDb : 18), 0, 40);
    var soakMin = clamp(Number(p.soakMinutes !== undefined ? p.soakMinutes : 0), 0, 60);
    var hasBubbles = Boolean(p.surfaceBubbles);
    var realism = getRealismTier(p.defectIntensity);
    var gainScale = Math.pow(10, (gainDb - 18) / 28);

    // Depth percentages inside TOF axis (14% FSE, 48% Interface 1, 68% Interface 2, 86% BWE)
    var fsePct = 14;
    var int1Pct = scanSide === 'backside' ? 38 : 48;
    var int2Pct = scanSide === 'backside' ? 62 : 68;
    var bwePct = 86;

    var targetPct = mode.defectDepthPct || int1Pct;
    if (scanSide !== mode.recSide && !mode.isHealthy) {
      targetPct = int2Pct;
    }

    var echoes = [];
    var fseAmp = hasBubbles ? 0.72 : 0.92;
    echoes.push({ label: 'FSE (Water→Pkg)', pct: fsePct, amp: fseAmp, r: 0.65, phaseInverted: false });
    if (hasBubbles) {
      echoes.push({ label: 'Tank Surface Bubble', pct: fsePct + 4.5, amp: -0.45, r: -0.82, phaseInverted: true });
    }

    // Golden Healthy Reference echoes for side-by-side phase-inversion verification
    var r1G = comm.packageType === 'hermetic' ? 0.52 : (comm.packageType === 'flipchip' ? 0.16 : 0.50);
    var r2G = comm.packageType === 'mlcc' ? 0.25 : 0.42;
    var goldenEchoes = [
      { label: 'FSE', pct: fsePct, amp: 0.92, phaseInverted: false },
      { label: 'Golden Int 1', pct: int1Pct, amp: clamp(r1G * 1.12 * gainScale, 0.08, 0.95), phaseInverted: false },
      { label: 'Golden Int 2', pct: int2Pct, amp: clamp(r2G * 0.85 * gainScale, 0.06, 0.85), phaseInverted: false },
      { label: 'Golden BWE', pct: bwePct, amp: clamp(0.48 * gainScale, 0.08, 0.85), phaseInverted: true }
    ];

    var shadowedBelow = false;
    var targetEcho = null;
    var wrongSideShadowed = (!mode.isHealthy && mode.recSide === 'backside' && scanSide === 'top' && comm.id !== 'qfn_epad' && comm.id !== 'power_die');
    var bubbleAtten = hasBubbles ? 0.62 : 1.0;
    var matCap = comm.packageType === 'mlcc' ? 'batio3' : (comm.packageType === 'hermetic' ? 'alumina' : 'emc');
    var waterDecay = computeWaterIngressDecay(mode.artifactType === 'water_filled' ? Math.max(22, soakMin) : (mode.surfaceBreaking ? soakMin : 0), 2.0, matCap);

    if (probeRegion === 'bonded' || mode.isHealthy) {
      echoes.push({ label: scanSide === 'backside' ? 'Floor / Solder' : 'Interface 1 (Bonded)', pct: int1Pct, amp: clamp(r1G * 1.12 * gainScale * bubbleAtten, 0.08, 0.95), r: r1G, phaseInverted: false });
      if (comm.id === 'hermetic_lid' && scanSide === 'top' && probeRegion === 'bonded') {
        echoes.push({ label: 'AuSn Seal Braze', pct: 46, amp: clamp(0.45 * gainScale * bubbleAtten, 0.1, 0.9), r: 0.45, phaseInverted: false });
      } else {
        echoes.push({ label: 'Interface 2 (Attach)', pct: int2Pct, amp: clamp(r2G * 0.85 * gainScale * bubbleAtten, 0.06, 0.85), r: r2G, phaseInverted: false });
      }
      echoes.push({ label: 'BWE (Backwall)', pct: bwePct, amp: clamp(0.48 * gainScale * bubbleAtten, 0.08, 0.85), r: -0.63, phaseInverted: true });
      targetEcho = echoes[hasBubbles ? 2 : 1];
    } else if (mode.artifactType === 'polyimide') {
      targetEcho = { label: 'EMC→Polyimide (R=-0.35)', pct: int1Pct, amp: -clamp(0.42 * gainScale * bubbleAtten, 0.12, 0.65), r: -0.354, phaseInverted: true };
      echoes.push(targetEcho);
      echoes.push({ label: 'Interface 2 (Clear!)', pct: int2Pct, amp: clamp(0.42 * gainScale * bubbleAtten, 0.08, 0.82), r: 0.48, phaseInverted: false });
      echoes.push({ label: 'BWE (Unshadowed)', pct: bwePct, amp: clamp(0.40 * gainScale * bubbleAtten, 0.08, 0.78), r: -0.63, phaseInverted: true });
    } else if (mode.artifactType === 'water_filled' || (mode.surfaceBreaking && waterDecay.fillFraction >= 0.25)) {
      var ampW = clamp(Math.abs(waterDecay.rEffective) * 0.92 * gainScale * bubbleAtten * realism.contrastScale, 0.14, 0.92);
      targetEcho = { label: 'Water-Wicked Gap (R=' + waterDecay.rEffective + ')', pct: clamp(targetPct, 22, 82), amp: -ampW, r: waterDecay.rEffective, phaseInverted: true };
      echoes.push(targetEcho);
      var leak = clamp(0.06 + 0.24 * waterDecay.fillFraction, 0.04, 0.36);
      echoes.push({ label: 'Water-Leaked BWE', pct: bwePct, amp: clamp(leak * gainScale, 0.03, 0.34), r: -0.35, phaseInverted: true });
    } else if (wrongSideShadowed) {
      targetEcho = { label: 'Si / Cavity Reflection (Obscuring Below)', pct: int1Pct, amp: clamp((comm.id === 'hermetic_lid' ? -0.92 : 0.48) * gainScale, -0.98, 0.88), r: comm.id === 'hermetic_lid' ? -0.99 : 0.50, phaseInverted: comm.id === 'hermetic_lid' };
      echoes.push(targetEcho);
      echoes.push({ label: 'Shadowed Target Zone', pct: int2Pct, amp: 0.03, r: 0.0, phaseInverted: false });
      shadowedBelow = true;
    } else {
      var clampedTgt = clamp(targetPct, 22, 82);
      var defAmp = clamp(0.95 * gainScale * bubbleAtten * realism.contrastScale, 0.32, 1.0);
      targetEcho = { label: '180° AIR DELAM (R=-0.9999)', pct: clampedTgt, amp: -defAmp, r: -0.9999, phaseInverted: true };
      if (clampedTgt > int1Pct + 8) {
        echoes.push({ label: 'Upper Bonded Layer', pct: int1Pct, amp: clamp(0.36 * gainScale * bubbleAtten, 0.08, 0.65), r: 0.42, phaseInverted: false });
      }
      echoes.push(targetEcho);
      // Secondary acoustic reverberation standing-wave multiple between FSE and dry air interface!
      var multPct = clampedTgt + (clampedTgt - fsePct) * 0.85;
      if (multPct < 94) {
        echoes.push({ label: '2× Reverberation', pct: roundTo(multPct, 1), amp: clamp(defAmp * 0.24, 0.05, 0.28), r: 0.24, phaseInverted: false });
      }
      echoes.push({ label: 'Acoustic Shadow Zone', pct: bwePct, amp: 0.02, r: 0.0, phaseInverted: false });
      shadowedBelow = true;
    }

    var totalNs = roundTo(180 + 420 / (freqMhz / 50), 0);
    var samples = [];
    var goldenSamples = [];
    var rectifiedSamples = [];
    var carrierCycles = clamp(freqMhz / 28, 1.4, 3.2);

    function sampleEchoArray(arr, xPct) {
      var yVal = 0;
      for (var j = 0; j < arr.length; j += 1) {
        var ec = arr[j];
        var dt = xPct - ec.pct;
        var sigma = 1.85;
        var env = Math.exp(-(dt * dt) / (2 * sigma * sigma));
        var carrier = Math.cos(dt * carrierCycles * 0.55);
        yVal += ec.amp * env * carrier;
      }
      return yVal;
    }

    for (var i = 0; i < 240; i += 1) {
      var xPct = (i / 239) * 100;
      var y = sampleEchoArray(echoes, xPct);
      var yGold = sampleEchoArray(goldenEchoes, xPct);
      // Instantaneous Hilbert-like magnitude envelope approximation across echoes
      var envSum = 0;
      for (var m = 0; m < echoes.length; m += 1) {
        var dt2 = xPct - echoes[m].pct;
        envSum += Math.abs(echoes[m].amp) * Math.exp(-(dt2 * dt2) / (2 * 1.85 * 1.85));
      }
      var tNs = roundTo((xPct / 100) * totalNs, 1);
      samples.push({ pct: roundTo(xPct, 2), tNs: tNs, amp: roundTo(clamp(y, -1.0, 1.0), 4) });
      goldenSamples.push({ pct: roundTo(xPct, 2), tNs: tNs, amp: roundTo(clamp(yGold, -1.0, 1.0), 4) });
      rectifiedSamples.push({ pct: roundTo(xPct, 2), tNs: tNs, env: roundTo(clamp(envSum, 0, 1.0), 4) });
    }

    var gateEndPct = clamp(gateStartPct + gateWidthPct, 10, 99);
    var inGate = echoes.filter(function (e) { return e.pct >= gateStartPct && e.pct <= gateEndPct; });
    var dominantInGate = null;
    for (var k = 0; k < inGate.length; k += 1) {
      if (!dominantInGate || Math.abs(inGate[k].amp) > Math.abs(dominantInGate.amp)) {
        dominantInGate = inGate[k];
      }
    }

    var gateStatus = 'GATE_EMPTY';
    if (wrongSideShadowed) {
      gateStatus = 'SHADOWED_FLIP_BACKSIDE';
    } else if (dominantInGate) {
      if (dominantInGate.pct <= fsePct + 4) gateStatus = 'GATE_ON_FSE';
      else if (dominantInGate.phaseInverted && mode.artifactType === 'polyimide') gateStatus = 'GATE_LOCKED_WEAK_INVERTED';
      else if (dominantInGate.phaseInverted) gateStatus = 'GATE_LOCKED_INVERTED';
      else gateStatus = 'GATE_LOCKED_POSITIVE';
    } else if (!mode.isHealthy && mode.artifactType === 'none') {
      gateStatus = 'GATE_MISSED_DEFECT';
    }

    return {
      totalNs: totalNs,
      samples: samples,
      goldenSamples: goldenSamples,
      rectifiedSamples: rectifiedSamples,
      echoes: echoes,
      gateStartPct: roundTo(gateStartPct, 1),
      gateEndPct: roundTo(gateEndPct, 1),
      dominantInGate: dominantInGate,
      phaseInverted: Boolean(dominantInGate && dominantInGate.phaseInverted),
      shadowedBelow: shadowedBelow,
      gateStatus: gateStatus,
      waterDecay: waterDecay,
      probeRegion: probeRegion
    };
  }

  // MIL-STD-883 Method 2030 §3.7 & Fig. 2030-1 Die Attach Ultrasonic Criteria
  function evaluateTm2030Criteria(params) {
    var p = params || {};
    var totalPct = Number(p.totalVoidPct || 0);
    var singlePct = Number(p.singleVoidPct || 0);
    var cornerPct = Number(p.cornerVoidPct || 0);
    var quadPct = Number(p.maxQuadrantVoidPct || 0);
    var spaceTight = Boolean(p.spaceTight);

    var violations = [];
    if (totalPct > 50) violations.push('Total contact voids (' + totalPct + '%) > 50% limit (TM 2030 §3.7a)');
    if (singlePct > 10) violations.push('Single internal void (' + singlePct + '%) > 10% limit (TM 2030 §3.7b)');
    if (cornerPct > 10) violations.push('Single corner void (' + cornerPct + '%) > 10% limit (TM 2030 §3.7b)');
    if (quadPct > 70) violations.push('Worst quadrant void (' + quadPct + '%) > 70% limit (TM 2030 §3.7c)');
    if (spaceTight && totalPct > 25) violations.push('Space/RF Power overlay: Total void (' + totalPct + '%) > 25% tightened flight cap');

    return {
      pass: violations.length === 0,
      violations: violations,
      summary: violations.length === 0
        ? 'PASS MIL-STD-883 TM 2030 (Total ' + totalPct + '% ≤50%, Single ' + singlePct + '% ≤10%, Corner ' + cornerPct + '% ≤10%, Max Quad ' + quadPct + '% ≤70%).'
        : 'REJECT MIL-STD-883 TM 2030: ' + violations.join(' · ')
    };
  }

  // IPC/JEDEC J-STD-020F §6.2.1.1 (Leadframe) & §6.2.1.2 (Substrate / Flip-Chip) Criteria
  function evaluateJstd020Criteria(params) {
    var p = params || {};
    var pkgType = p.packageType || 'leadframe';
    var activeDie = Number(p.activeDieDelamPct || 0);
    var bondArea = Number(p.wireBondAreaChangePct || 0);
    var daChange = Number(p.dieAttachChangePct || 0);
    var underfill = Number(p.underfillDelamPct || 0);
    var surfBreak = Boolean(p.fullLengthSurfaceBreaking);

    var violations = [];
    if (activeDie > 0) violations.push('Active die-surface delamination (' + activeDie + '%) violates strict 0% rule (J-STD-020F §6.2.1a)');
    if (bondArea > 10) violations.push('Wire-bond shelf / leadframe delamination change (' + bondArea + '%) > 10% limit (§6.2.1b)');
    if (daChange > 10) violations.push('Thermally/electrically enhanced die-attach change (' + daChange + '%) > 10% limit (§6.2.1d/f)');
    if (pkgType === 'flipchip' && underfill > 0) violations.push('Flip-chip underfill-to-die delamination (' + underfill + '%) violates 0% rule (§6.2.1.2g)');
    if (surfBreak) violations.push('Surface-breaking feature delaminated over full length (lead finger / tie bar / ePAD / fillet)');

    return {
      pass: violations.length === 0,
      violations: violations,
      summary: violations.length === 0
        ? 'PASS IPC/JEDEC J-STD-020F §6.2.1 acoustic acceptance criteria.'
        : 'REJECT IPC/JEDEC J-STD-020F: ' + violations.join(' · ')
    };
  }

  // Dye Penetrant Confirmation Engine & C-SAM x Dye 2x2 Truth Matrix Evaluator
  function evaluateDyePenetrantPlan(params) {
    var p = params || {};
    var method = p.method || 'pem_vac_epoxy'; // 'pem_vac_epoxy' | 'bga_dye_pull' | 'hermetic_bomb'
    var csamInv = Boolean(p.csamPhaseInverted);
    var surfBreak = Boolean(p.surfaceBreaking);
    var dyePos = Boolean(p.dyeObserved);
    var vacInHg = clamp(Number(p.vacuumInHg !== undefined ? p.vacuumInHg : 18), 0, 29.9);
    var bakedBefore = p.bakedBeforeDye !== undefined ? Boolean(p.bakedBeforeDye) : true;
    var curedBefore = p.curedBeforeCut !== undefined ? Boolean(p.curedBeforeCut) : true;

    var processWarnings = [];
    if (method === 'pem_vac_epoxy' && !bakedBefore) {
      processWarnings.push('PROCESS RISK: Unbaked DI water left from C-SAM immersion blocks fluorescent epoxy capillary wicking — bake 125 °C ≥4–24 hr before dye impregnation!');
    }
    if (!curedBefore) {
      processWarnings.push('SMEAR ARTIFACT HAZARD (CRITICAL): Saw-cutting or pulling BEFORE epoxy/dye completely cures smears wet liquid across virgin un-delaminated faces (FALSE POSITIVE)!');
    }
    if (method === 'bga_dye_pull' && vacInHg > 20) {
      processWarnings.push('IPC-TM-650 2.4.53 VIOLATION: Pulling vacuum >20 inHg (67.7 kPa) boils solvent dye prematurely, creating vapor locks that block microcrack entry!');
    }

    var outcomeCode;
    var verdict;
    var narrative;
    if (csamInv && dyePos) {
      outcomeCode = 'CONFIRMED_SURFACE_BREAKING_REJECT';
      verdict = 'CONFIRMED REJECT (True Exterior-Connected Delam)';
      narrative = 'Gold-standard correlation: C-SAM 180° inverted trough + 365 nm UV dye penetration proves an open air channel extending cleanly to the package exterior (direct moisture/flux ingress route).';
    } else if (csamInv && !dyePos && !surfBreak) {
      outcomeCode = 'CONFIRMED_INTERNAL_CLOSED_DELAM_REJECT';
      verdict = 'REJECT ON C-SAM + DRY CROSS-SECTION (Buried Pocket)';
      narrative = 'CRITICAL TRAP AVOIDED: Absence of dye does NOT exonerate this part! Dye cannot enter a hermetically sealed interior void (e.g., active die center or internal MLCC plate). Dry cross-section DPA confirms true separation.';
    } else if (csamInv && !dyePos && surfBreak) {
      outcomeCode = 'POSSIBLE_FALSE_DELAM_OR_BLOCKED_PATH';
      verdict = 'VERIFY WITH CROSS-SECTION (Trap Check)';
      narrative = 'Inverted C-SAM edge reflection without UV dye glow signals either: (A) Polyimide low-Z false call / intact resin fillet, OR (B) Flux residue/trapped moisture blocking capillary dye entry. Cross-section polish at 1000× required!';
    } else if (!csamInv && dyePos) {
      outcomeCode = 'WATER_FILLED_FALSE_ADHESION_REJECT';
      verdict = 'REJECT — J-STD-035 ANNEX B WATER-MASKED DELAM EXPOSED!';
      narrative = 'Forensic save: Wet DI water filled an open edge crack and hid the air reflection on C-SAM ("false adhesion"), but vacuum UV fluorescent dye exposed the real moisture highway!';
    } else {
      outcomeCode = 'CONFIRMED_BONDED_PASS';
      verdict = 'CONFIRMED PASS (Zero Delam / Zero Ingress)';
      narrative = 'In-phase positive C-SAM reflection matches negative dye penetration — interface is mechanically intact and moisture-tight.';
    }

    return {
      method: method,
      outcomeCode: outcomeCode,
      verdict: verdict,
      narrative: narrative,
      processWarnings: processWarnings,
      processValid: processWarnings.length === 0
    };
  }

  // ---------------------------------------------------------------------------
  // 1. MULTI-DEPTH VRM Z-STACK, DETECTION MODES & Z-AXIS FOCUS SWEEP PHYSICS
  // ---------------------------------------------------------------------------
  var VRM_DEPTH_PLANES = [
    {
      id: 'fse_top',
      label: 'FSE Surface (14%)',
      centerPct: 14,
      minPct: 0,
      maxPct: 21,
      description: 'Water-to-package front surface echo, laser mark, and surface bubbles.'
    },
    {
      id: 'wire_sweep',
      label: 'Wire Sweep (30%)',
      centerPct: 30,
      minPct: 22,
      maxPct: 39,
      description: 'Upper mold compound, gold wire-bond arches, and encapsulation micro-voids.'
    },
    {
      id: 'die_face',
      label: 'Die Top (48%)',
      centerPct: 48,
      minPct: 40,
      maxPct: 57,
      description: 'Active silicon passivation, polyimide coat, C4 bump plane, and active-face delamination.'
    },
    {
      id: 'die_attach',
      label: 'Die Attach (66%)',
      centerPct: 66,
      minPct: 58,
      maxPct: 75,
      description: 'Copper paddle / ePAD / DBC attach bondline, corner voids, and sintered-Ag porosity.'
    },
    {
      id: 'backwall_bga',
      label: 'Backwall / BGA (84%)',
      centerPct: 84,
      minPct: 76,
      maxPct: 100,
      description: 'Package backwall echo, BGA solder ball array, and acoustic shadow blackout.'
    }
  ];

  function getVrmDepthPlane(gateCenterPct) {
    var g = clamp(Number(gateCenterPct !== undefined ? gateCenterPct : 48) || 48, 0, 100);
    for (var i = 0; i < VRM_DEPTH_PLANES.length; i += 1) {
      var p = VRM_DEPTH_PLANES[i];
      if (g >= p.minPct && g <= p.maxPct) return p;
    }
    return VRM_DEPTH_PLANES[2];
  }

  var CSAM_DETECTION_MODES = [
    {
      id: 'phase',
      label: 'Phase Polarity (±R)',
      shortLabel: 'Phase ±R',
      description: 'Bipolar signed acoustic impedance map (+R ice blue / −R crimson 180° phase inversion).'
    },
    {
      id: 'amp',
      label: 'Amplitude |RF|',
      shortLabel: 'Amp |RF|',
      description: 'Unipolar full-wave magnitude display: metal traces, polyimide, and air gaps all appear bright.'
    },
    {
      id: 'peak_pos',
      label: 'Peak Positive (+R)',
      shortLabel: 'Peak +R',
      description: 'Positive-only gating that emphasizes bonded high-Z silicon/copper while suppressing air voids.'
    },
    {
      id: 'peak_neg',
      label: 'Peak Negative (−R)',
      shortLabel: 'Peak −R',
      description: 'Negative-phase rectifier isolating 180° air-gap delaminations cleanly from solid interfaces.'
    }
  ];

  function computeFocusDefocusMetrics(focusOffsetMm, freqMhz, materialId, focalLengthMm, apertureMm) {
    var offset = clamp(Number(focusOffsetMm) || 0, -1.5, 1.5);
    var mat = getMaterialById(materialId || 'emc');
    var tx = computeTransducerMetrics(freqMhz || 50, focalLengthMm || 12.7, apertureMm || 6.35, mat.id, 1.0);
    var snell = computeSnellFocusShift(Math.abs(offset), mat.id, focalLengthMm || 12.7, apertureMm || 6.35);
    var dofMm = Math.max(0.08, tx.dofUm / 1000);
    var defocusRatio = Math.abs(offset) / dofMm;
    var psfBlurScale = roundTo(clamp(1 + 0.55 * defocusRatio, 1.0, 3.2), 2);
    var ampFactor = roundTo(clamp(1 / Math.sqrt(1 + 0.45 * defocusRatio * defocusRatio), 0.35, 1.0), 3);

    var highVelSolid = mat.id === 'silicon' || mat.id === 'alumina' || mat.id === 'batio3';
    var sawFringeStrength = 0;
    if (highVelSolid && offset > 0.12) {
      sawFringeStrength = roundTo(clamp((offset - 0.12) * 0.45, 0, 0.55), 2);
    } else if (offset > 0.25) {
      sawFringeStrength = 0.06;
    }

    var status = Math.abs(offset) <= 0.12
      ? 'OPTIMAL_WAIST'
      : (sawFringeStrength >= 0.12 ? 'SAW_FRINGE_REGIME' : 'DEFOCUSED_BLUR');
    var guidance = status === 'OPTIMAL_WAIST'
      ? ('Focal waist aligned inside ' + mat.name + ' (DOF ±' + roundTo(dofMm * 500, 0) + ' µm).')
      : (status === 'SAW_FRINGE_REGIME'
          ? ('Rayleigh / leaky SAW fringes induced at ' + offset + ' mm positive defocus inside high-velocity ' + mat.name + ' (V(z) ripple contrast ' + Math.round(sawFringeStrength * 100) + '%).')
          : ('Defocused beam waist (' + offset + ' mm water offset -> ' + snell.solidFocusDepthMm + ' mm solid shift): PSF widened ' + psfBlurScale + '×, peak amplitude attenuated to ' + Math.round(ampFactor * 100) + '%.'));

    return {
      focusOffsetMm: offset,
      solidShiftMm: snell.solidFocusDepthMm,
      dofMm: roundTo(dofMm, 3),
      defocusRatio: roundTo(defocusRatio, 2),
      psfBlurScale: psfBlurScale,
      ampFactor: ampFactor,
      sawFringeStrength: sawFringeStrength,
      status: status,
      guidance: guidance
    };
  }

  // ---------------------------------------------------------------------------
  // 2. ROI PIXEL-THRESHOLD VOID % QUANTIFIER (MIL-STD-883 TM 2030 FLOOD-FILL)
  // ---------------------------------------------------------------------------
  function quantifyRoiVoidMetrics(maskGrid, cols, rows, spaceTight) {
    var c = Math.max(1, Math.floor(Number(cols) || 1));
    var r = Math.max(1, Math.floor(Number(rows) || 1));
    var totalPixels = c * r;
    var visited = new Uint8Array(totalPixels);
    var voidPixels = 0;
    var largestCluster = 0;
    var clusterCount = 0;
    var qVoid = [0, 0, 0, 0];
    var qTot = [0, 0, 0, 0];
    var midC = Math.floor(c / 2);
    var midR = Math.floor(r / 2);

    var cornerC = Math.max(1, Math.floor(c * 0.25));
    var cornerR = Math.max(1, Math.floor(r * 0.25));
    var cornerVoidPx = [0, 0, 0, 0];
    var cornerTotPx = cornerC * cornerR;

    var x, y, idx;
    for (y = 0; y < r; y += 1) {
      for (x = 0; x < c; x += 1) {
        idx = y * c + x;
        var val = maskGrid && maskGrid[idx] ? 1 : 0;
        var qi = (y < midR ? 0 : 2) + (x < midC ? 0 : 1);
        qTot[qi] += 1;
        if (val) {
          voidPixels += 1;
          qVoid[qi] += 1;
        }
        if (x < cornerC && y < cornerR && val) cornerVoidPx[0] += 1;
        if (x >= c - cornerC && y < cornerR && val) cornerVoidPx[1] += 1;
        if (x < cornerC && y >= r - cornerR && val) cornerVoidPx[2] += 1;
        if (x >= c - cornerC && y >= r - cornerR && val) cornerVoidPx[3] += 1;
      }
    }

    // Iterative 4-connected BFS/DFS for contiguous clusters
    var stack = new Int32Array(totalPixels);
    for (y = 0; y < r; y += 1) {
      for (x = 0; x < c; x += 1) {
        var startIdx = y * c + x;
        if (!maskGrid || !maskGrid[startIdx] || visited[startIdx]) continue;
        clusterCount += 1;
        var sp = 0;
        stack[sp++] = startIdx;
        visited[startIdx] = 1;
        var size = 0;
        while (sp > 0) {
          var cur = stack[--sp];
          size += 1;
          var cx = cur % c;
          var cy = Math.floor(cur / c);
          if (cx > 0 && maskGrid[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; stack[sp++] = cur - 1; }
          if (cx + 1 < c && maskGrid[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; stack[sp++] = cur + 1; }
          if (cy > 0 && maskGrid[cur - c] && !visited[cur - c]) { visited[cur - c] = 1; stack[sp++] = cur - c; }
          if (cy + 1 < r && maskGrid[cur + c] && !visited[cur + c]) { visited[cur + c] = 1; stack[sp++] = cur + c; }
        }
        if (size > largestCluster) largestCluster = size;
      }
    }

    var quadrants = [
      roundTo((qVoid[0] / Math.max(1, qTot[0])) * 100, 1),
      roundTo((qVoid[1] / Math.max(1, qTot[1])) * 100, 1),
      roundTo((qVoid[2] / Math.max(1, qTot[2])) * 100, 1),
      roundTo((qVoid[3] / Math.max(1, qTot[3])) * 100, 1)
    ];
    var totalVoidPct = roundTo((voidPixels / totalPixels) * 100, 1);
    var singleVoidPct = roundTo((largestCluster / totalPixels) * 100, 1);
    var cornerMaxPx = Math.max(cornerVoidPx[0], cornerVoidPx[1], cornerVoidPx[2], cornerVoidPx[3]);
    var cornerVoidPct = roundTo((cornerMaxPx / Math.max(1, totalPixels * 0.25)) * 100 * (cornerTotPx / totalPixels) * 4, 1);
    // Express corner void area directly as % of total ROI area (MIL-STD-883 TM 2030 §3.7b)
    cornerVoidPct = roundTo((cornerMaxPx / totalPixels) * 100, 1);
    var maxQuadrantVoidPct = Math.max(quadrants[0], quadrants[1], quadrants[2], quadrants[3]);

    var tm2030 = evaluateTm2030Criteria({
      totalVoidPct: totalVoidPct,
      singleVoidPct: singleVoidPct,
      cornerVoidPct: cornerVoidPct,
      maxQuadrantVoidPct: maxQuadrantVoidPct,
      spaceTight: Boolean(spaceTight)
    });

    return {
      totalPixels: totalPixels,
      voidPixels: voidPixels,
      totalVoidPct: totalVoidPct,
      singleVoidPct: singleVoidPct,
      cornerVoidPct: cornerVoidPct,
      quadrants: quadrants,
      maxQuadrantVoidPct: maxQuadrantVoidPct,
      clusterCount: clusterCount,
      tm2030: tm2030
    };
  }

  // ---------------------------------------------------------------------------
  // 3. J-STD-020F T0 (PRE-REFLOW) vs. T1 (POST-3X REFLOW) DELTA & DYE WORKFLOWS
  // ---------------------------------------------------------------------------
  function computeJstd020ReflowDelta(mode, specTier) {
    var m = mode || {};
    var tier = specTier || 'jstd020_qual';
    if (m.isHealthy || m.artifactType === 'polyimide') {
      return {
        t0AreaPct: 1.5,
        t1AreaPct: 1.9,
        deltaGrowthPct: 0.4,
        growthRatio: 0.2,
        pass: true,
        verdict: 'PASS — STABLE T0->T1 (Δ +0.4%)',
        summary: 'T0 Pre-Reflow 1.5% -> T1 Post-3× Reflow 1.9% (Δ +0.4% <= 10% limit; 0% active die change).'
      };
    }
    var t1AreaPct = Math.max(m.activeDieDelamPct || 0, m.leadframeDelamPct || 0, m.dieAttachTotalPct || 0, 12);
    var isReflowNucleated = (m.activeDieDelamPct > 0) || Boolean(m.hasPopcornWingCrack) || (m.id && m.id.indexOf('flex') !== -1);
    var t0AreaPct = roundTo(t1AreaPct * (isReflowNucleated ? 0.18 : 0.48), 1);
    var deltaGrowthPct = roundTo(t1AreaPct - t0AreaPct, 1);
    var growthRatio = roundTo(deltaGrowthPct / Math.max(1, t1AreaPct), 2);
    var deltaCap = tier === 'nasa_pem_space' ? 5 : 10;
    var pass = (m.activeDieDelamPct === 0) && !m.fullLengthSurfaceBreaking && !m.hasPopcornWingCrack && (deltaGrowthPct <= deltaCap) && (t1AreaPct <= 50);
    var verdict = pass ? 'PASS — WITHIN J-STD-020F Δ LIMIT' : 'REJECT — EXCESSIVE T0->T1 REFLOW GROWTH';
    return {
      t0AreaPct: t0AreaPct,
      t1AreaPct: roundTo(t1AreaPct, 1),
      deltaGrowthPct: deltaGrowthPct,
      growthRatio: growthRatio,
      pass: pass,
      verdict: verdict,
      summary: 'T0 Baseline ' + t0AreaPct + '% -> T1 Post-Reflow ' + roundTo(t1AreaPct, 1) + '% (Δ +' + deltaGrowthPct + '% vs ≤' + deltaCap + '% limit).'
    };
  }

  var BGA_DYE_FRACTURE_TYPES = [
    { type: 1, label: 'Type 1 — PCB Pad Crater / Laminate Tear', shortLabel: 'Type 1 (Pad Crater)', color: '#f43f5e' },
    { type: 2, label: 'Type 2 — PCB-Side IMC Brittle Fracture', shortLabel: 'Type 2 (PCB IMC)', color: '#fb923c' },
    { type: 3, label: 'Type 3 — Bulk Solder Ductile Pull (Healthy)', shortLabel: 'Type 3 (Bulk Ductile)', color: '#34d399' },
    { type: 4, label: 'Type 4 — Package-Side IMC / SMD Fracture', shortLabel: 'Type 4 (Pkg IMC)', color: '#facc15' },
    { type: 5, label: 'Type 5 — Copper Trace / Microvia Fracture', shortLabel: 'Type 5 (Trace/Via)', color: '#c084fc' }
  ];

  function createDefaultBgaDyeGrid() {
    var rows = ['A', 'B', 'C', 'D', 'E'];
    var preset = {
      A1: { fractureType: 1, dyePct: 100 },
      A5: { fractureType: 4, dyePct: 75 },
      E5: { fractureType: 1, dyePct: 100 },
      E1: { fractureType: 2, dyePct: 50 },
      B1: { fractureType: 4, dyePct: 25 }
    };
    var grid = [];
    for (var r = 0; r < 5; r += 1) {
      for (var c = 0; c < 5; c += 1) {
        var id = rows[r] + String(c + 1);
        var isCorner = (r === 0 || r === 4) && (c === 0 || c === 4);
        var p = preset[id];
        grid.push({
          id: id,
          row: r,
          col: c,
          isCorner: isCorner,
          fractureType: p ? p.fractureType : 3,
          dyePct: p ? p.dyePct : 0
        });
      }
    }
    return grid;
  }

  function evaluateBgaDyePullGrid(grid) {
    var list = Array.isArray(grid) && grid.length ? grid : createDefaultBgaDyeGrid();
    var totalBalls = list.length;
    var dyedBallsCount = 0;
    var critical100PctCount = 0;
    var craterCount = 0;
    var cornerDyedCount = 0;
    var maxCoveragePct = 0;
    var typeCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    list.forEach(function (b) {
      var cov = Number(b.dyePct || 0);
      var ft = Number(b.fractureType || 3);
      if (typeCounts[ft] !== undefined) typeCounts[ft] += 1;
      if (cov > 0) {
        dyedBallsCount += 1;
        if (b.isCorner) cornerDyedCount += 1;
        if (ft === 1) craterCount += 1;
      }
      if (cov >= 100) critical100PctCount += 1;
      if (cov > maxCoveragePct) maxCoveragePct = cov;
    });

    var pass = dyedBallsCount === 0;
    var verdict = pass ? 'PASS (0% Pre-Pull Dye)' : (critical100PctCount > 0 ? 'REJECT — 100% OPEN JOINT(S)' : 'REJECT — PARTIAL PRE-EXISTING CRACKS');
    var summary = pass
      ? '0/' + totalBalls + ' dyed pads (100% Type 3 ductile bulk solder pulls).'
      : (dyedBallsCount + '/' + totalBalls + ' dyed balls · Max ' + maxCoveragePct + '% stain · ' + critical100PctCount + ' complete 100% opens · ' + craterCount + ' Type 1 craters · ' + cornerDyedCount + ' corners affected.');

    return {
      totalBalls: totalBalls,
      dyedBallsCount: dyedBallsCount,
      critical100PctCount: critical100PctCount,
      craterCount: craterCount,
      cornerDyedCount: cornerDyedCount,
      maxCoveragePct: maxCoveragePct,
      typeCounts: typeCounts,
      pass: pass,
      verdict: verdict,
      summary: summary
    };
  }

  function getPolishPlaneStage(polishPct) {
    var p = clamp(Number(polishPct !== undefined ? polishPct : 50) || 0, 0, 100);
    if (p <= 20) {
      return {
        polishPct: p,
        zoneId: 'outer_emc',
        label: 'Outer EMC / Lead Rim (' + p + '%)',
        dieVisible: false,
        wireHeelVisible: false,
        buriedVoidVisible: false,
        surfaceCrackVisible: true,
        overGroundWarning: false,
        guidance: 'Shallow plane before silicon edge: outer lead-to-EMC surface dye shows, but internal die-attach voids remain hidden deeper in Y.'
      };
    }
    if (p <= 38) {
      return {
        polishPct: p,
        zoneId: 'bond_heel',
        label: 'Wire-Bond Heel Plane (' + p + '%)',
        dieVisible: true,
        wireHeelVisible: true,
        buriedVoidVisible: false,
        surfaceCrackVisible: true,
        overGroundWarning: false,
        guidance: 'Optimal plane for wedge/ball bond heel lift & peripheral stitch delamination inspection.'
      };
    }
    if (p <= 65) {
      return {
        polishPct: p,
        zoneId: 'die_center',
        label: 'Die Center Target (' + p + '%)',
        dieVisible: true,
        wireHeelVisible: true,
        buriedVoidVisible: true,
        surfaceCrackVisible: true,
        overGroundWarning: false,
        guidance: 'On-target cross-section plane bisecting active silicon, Ag-epoxy die attach voids, and central delamination.'
      };
    }
    if (p <= 84) {
      return {
        polishPct: p,
        zoneId: 'far_heel',
        label: 'Opposite Bond Heel (' + p + '%)',
        dieVisible: true,
        wireHeelVisible: true,
        buriedVoidVisible: false,
        surfaceCrackVisible: true,
        overGroundWarning: false,
        guidance: 'Far-side wire post & opposite lead finger exit plane; central voids already ground past.'
      };
    }
    return {
      polishPct: p,
      zoneId: 'over_ground',
      label: '⚠ OVER-GROUND PAST DIE (' + p + '%)',
      dieVisible: false,
      wireHeelVisible: false,
      buriedVoidVisible: false,
      surfaceCrackVisible: false,
      overGroundWarning: true,
      guidance: 'DESTRUCTIVE LOSS: Over-ground past target silicon die & defect horizon! Stop SiC wet grind early at C-SAM fiduciary coordinate.'
    };
  }

  function evaluateCsamInspection(state) {
    var s = state || {};
    var comm = getCommodityById(s.commodityId);
    var mode = getModeById(comm.id, s.modeId);
    var freqMhz = clamp(Number(s.freqMhz !== undefined ? s.freqMhz : mode.recFreqMhz) || 50, 15, 230);
    var scanSide = s.scanSide === 'backside' ? 'backside' : 'top';
    var scanMode = s.scanMode || s.viewMode || 'c_scan';
    var specTier = s.specTier || 'jstd020_qual';
    var soakMin = clamp(Number(s.soakMinutes !== undefined ? s.soakMinutes : 0), 0, 60);
    var realismTier = getRealismTier(s.defectIntensity);
    var gateStartPct = s.gateStartPct !== undefined ? Number(s.gateStartPct) : mode.optimalGatePct - 6;
    var gateWidthPct = s.gateWidthPct !== undefined ? Number(s.gateWidthPct) : 14;
    var gateCenterPct = gateStartPct + gateWidthPct * 0.5;
    var detectionMode = s.detectionMode || 'phase';
    var surfaceFollower = Boolean(s.surfaceFollower);
    var focusOffsetMm = s.focusOffsetMm !== undefined ? Number(s.focusOffsetMm) : 0;
    var polishPlanePct = s.polishPlanePct !== undefined ? Number(s.polishPlanePct) : 50;

    var matUnderCap = comm.packageType === 'mlcc' ? 'batio3' : (comm.packageType === 'hermetic' ? 'alumina' : (comm.packageType === 'flipchip' ? 'silicon' : 'emc'));
    var depthMm = comm.packageType === 'flipchip' ? 0.55 : (comm.packageType === 'qfn_epad' ? 0.45 : (comm.packageType === 'power' ? 1.6 : 1.05));
    var txMetrics = computeTransducerMetrics(freqMhz, 12.7, 6.35, matUnderCap, depthMm);
    var snell = computeSnellFocusShift(depthMm / (getMaterialById(matUnderCap).velocityMs / 1480), matUnderCap, 12.7, 6.35);
    var focusMetrics = computeFocusDefocusMetrics(focusOffsetMm, freqMhz, matUnderCap, 12.7, 6.35);
    var spectrum = computeRfSpectrum(freqMhz, matUnderCap, depthMm);
    var waterDecay = computeWaterIngressDecay(mode.artifactType === 'water_filled' ? Math.max(22, soakMin) : (mode.surfaceBreaking ? soakMin : 0), 2.0, matUnderCap);
    var vrmPlane = getVrmDepthPlane(gateCenterPct);
    var reflowDelta = computeJstd020ReflowDelta(mode, specTier);
    var polishStage = getPolishPlaneStage(polishPlanePct);

    var ascan = synthesizeAScanWaveform({
      commodityId: comm.id,
      modeId: mode.id,
      scanSide: scanSide,
      probeRegion: s.probeRegion || 'defect',
      freqMhz: freqMhz,
      gateStartPct: gateStartPct,
      gateWidthPct: gateWidthPct,
      gainDb: s.gainDb !== undefined ? s.gainDb : 18,
      soakMinutes: soakMin,
      surfaceBubbles: Boolean(s.surfaceBubbles),
      defectIntensity: realismTier.id
    });

    var tm2030 = evaluateTm2030Criteria({
      totalVoidPct: mode.dieAttachTotalPct,
      singleVoidPct: mode.dieAttachSinglePct,
      cornerVoidPct: mode.dieAttachCornerPct,
      maxQuadrantVoidPct: mode.maxQuadrantPct,
      spaceTight: specTier === 'nasa_pem_space'
    });

    var jstd020 = evaluateJstd020Criteria({
      packageType: comm.packageType,
      activeDieDelamPct: mode.activeDieDelamPct,
      wireBondAreaChangePct: mode.leadframeDelamPct,
      dieAttachChangePct: mode.dieAttachTotalPct,
      underfillDelamPct: comm.packageType === 'flipchip' ? mode.activeDieDelamPct : 0,
      fullLengthSurfaceBreaking: mode.fullLengthSurfaceBreaking
    });

    var dyeEval = evaluateDyePenetrantPlan({
      method: mode.dyePenetrantMethod,
      csamPhaseInverted: !mode.isHealthy && mode.artifactType !== 'water_filled',
      surfaceBreaking: mode.surfaceBreaking,
      dyeObserved: mode.dyeExpectedPositive,
      vacuumInHg: 18,
      bakedBeforeDye: soakMin === 0,
      curedBeforeCut: true
    });

    var visibilityStatus = 'OPTIMAL';
    var guidance = 'Optimal ' + freqMhz + ' MHz ' + scanSide.toUpperCase() + ' focus (' + txMetrics.spotSizeUm + ' µm spot · RX f₀ ' + spectrum.rxCenterMhz + ' MHz) for ' + comm.shortName + '.';

    if (mode.isArtifactTrap) {
      visibilityStatus = 'FALSE_CALL_TRAP';
      guidance = mode.artifactType === 'polyimide'
        ? '⚠ J-STD-035 TRAP: Partial negative echo (−35%, R = −0.354) without T-Scan black shadow — verify with THRU-Scan & Golden Ref Overlay before false-rejecting polyimide overcoat!'
        : '⚠ J-STD-035 ANNEX B WATER-FILL TRAP: DI tank water wicked into edge crack and dimmed C-SAM air contrast — bake dry 125 °C & confirm via vacuum UV fluorescent dye!';
    } else if (waterDecay.fillFraction >= 0.40 && mode.surfaceBreaking) {
      visibilityStatus = 'WATER_WICKING_MASKED';
      guidance = waterDecay.guidance;
    } else if (!mode.isHealthy && mode.recSide === 'backside' && scanSide === 'top' && comm.id !== 'qfn_epad' && comm.id !== 'power_die') {
      visibilityStatus = 'FLIP_TO_BACKSIDE';
      guidance = '⚠ ACOUSTIC SHADOW / CAVITY BLOCK: Defect sits beneath solid Si die or sealed air cavity! Switch Scan Orientation to "Backside Flip 180°" (or inspect THRU-Scan).';
    } else if (txMetrics.status === 'OVER_ATTENUATED_LOWER_FREQ') {
      visibilityStatus = 'LOWER_FREQ';
      guidance = '⚠ OVER-ATTENUATED (' + txMetrics.attenDb + ' dB @ ' + freqMhz + ' MHz, RX shifts down to ' + spectrum.rxCenterMhz + ' MHz): Lower transducer frequency to ' + mode.recFreqMhz + ' MHz.';
    } else if (!mode.isHealthy && ascan.gateStatus === 'GATE_MISSED_DEFECT' && scanMode === 'c_scan') {
      visibilityStatus = 'GATE_OFF_TARGET';
      guidance = '⚠ GATE OFF-TARGET: Defect sits near ' + mode.optimalGatePct + '% TOF depth — slide Electronic Gate Start near ' + Math.max(5, mode.optimalGatePct - 6) + '% or click Auto-Optimize Setup!';
    } else if (focusMetrics.status === 'SAW_FRINGE_REGIME') {
      visibilityStatus = 'SAW_FRINGES_ACTIVE';
      guidance = focusMetrics.guidance;
    } else if (focusMetrics.status === 'DEFOCUSED_BLUR') {
      visibilityStatus = 'DEFOCUSED';
      guidance = focusMetrics.guidance;
    }

    var overallVerdict = mode.isHealthy ? 'PASS' : 'REJECT';
    if (mode.isArtifactTrap && mode.severity === 'PASS') overallVerdict = 'PASS';

    return {
      commodity: comm,
      mode: mode,
      freqMhz: freqMhz,
      scanSide: scanSide,
      scanMode: scanMode,
      specTier: specTier,
      soakMinutes: soakMin,
      realismTier: realismTier,
      detectionMode: detectionMode,
      surfaceFollower: surfaceFollower,
      vrmPlane: vrmPlane,
      txMetrics: txMetrics,
      snell: snell,
      focusMetrics: focusMetrics,
      spectrum: spectrum,
      waterDecay: waterDecay,
      reflowDelta: reflowDelta,
      polishStage: polishStage,
      ascan: ascan,
      tm2030: tm2030,
      jstd020: jstd020,
      dyeEval: dyeEval,
      visibilityStatus: visibilityStatus,
      guidance: guidance,
      overallVerdict: overallVerdict
    };
  }

  var CSAM_EQUIPMENT_TUTORIALS = [
    {
      id: 'csam_tut_hardware',
      title: '1. C-SAM Hardware & Acoustic Physics (How Ultrasound Sees Inside PEMs)',
      badge: 'EQUIPMENT PHYSICS',
      specRef: 'IPC/JEDEC J-STD-035 §3',
      summary: 'A Scanning Acoustic Microscope uses a piezoelectric transducer capped by a precision concave fused-quartz lens submerged in degassed DI water (21 °C). High-voltage nanosecond spikes fire 15–230 MHz acoustic pulses; reflections depend solely on Acoustic Impedance mismatch R = (Z2−Z1)/(Z2+Z1). Even a 0.01 µm air gap (Z_air = 0.0004 MRayl) reflects >99.99% of energy — catching sub-micron delaminations that X-ray passes right through.',
      keyFormulas: [
        'Z = ρ · c  (MRayl)',
        'R = (Z₂ − Z₁) / (Z₂ + Z₁)   (Air gap R ≈ −0.9999)',
        'd_spot = 1.028 · λ_water · (F/D)'
      ],
      checklistSteps: [
        'Use degassed DI water (<5 ppm dissolved O₂) or add non-ionic surfactant wetting agent; brush away micro-bubbles adhering to leads/molding compound.',
        'Pick transducer frequency to balance spot resolution vs. EMC silica attenuation: 15–35 MHz thick PBGA/DBC, 50–75 MHz QFP/QFN/MLCC, 100–230 MHz bare-die Flip-Chip.',
        'Align transducer perpendicular (normal incidence ±0.5°) on FSE so curved meniscus doesn’t defocus focal plane.',
        'For PEMs returning to flight inventory, log immersion duration (<1 hr typical) and execute post-scan 125 °C bakeout before re-bagging per PEM-INST-001 / J-STD-033.'
      ],
      proTip: 'Thick silica-filled EMC heavily attenuates >75 MHz waves, whereas bare monocrystalline Silicon (Z=19.6 MRayl) is virtually transparent to 230 MHz ultrasound — always scan flip-chips straight through the Si backside!',
      demoPreset: { viewMode: '3d_tank', commodityId: 'flipchip', modeId: 'fc_underfill_corner_delam', freqMhz: 150, scanSide: 'top', gateStartPct: 48 }
    },
    {
      id: 'csam_tut_ascan',
      title: '2. Reading the A-Scan Oscilloscope: TOF, Gain & 180° Phase Inversion',
      badge: 'WAVEFORM READING',
      specRef: 'J-STD-035 §2.1 / MIL-STD-883 TM 2030',
      summary: 'The single most critical rule in C-SAM: A bright white pixel on a C-Scan image does NOT automatically mean delamination! Bright pixels only mean "high echo magnitude". You MUST place the cursor over the bright pixel and read the A-Scan RF phase polarity.',
      keyFormulas: [
        'Positive Peak (+R, 0°): Z₂ > Z₁  (EMC → Si = +0.50, EMC → Cu = +0.73)',
        'Negative Trough (−R, 180° Phase Inversion): Z₂ < Z₁  (EMC → Air = −0.9999)',
        'Trap Warning: EMC → Polyimide = −0.35 (Partial negative, NOT air!)'
      ],
      checklistSteps: [
        'Locate Echo #1 — Front Surface Echo (FSE, Water→Package) — always strong positive (+R) upward spike used as Z=0 reference.',
        'Locate deeper positive reflections (+R) at EMC→Silicon (+0.50) and EMC→Copper (+0.73) — positive peak means bonded.',
        'Click suspect white/red region: check for downward-leading 180° inverted trough with amplitude ≥75%–100% of saturated air standard AND total loss of deeper echoes (acoustic shadow).',
        'Set Electronic Time Gate start & width tightly around the single target interface so deeper leadframe walls don’t contaminate die-surface area maps.'
      ],
      proTip: 'Always acquire an A-scan from a known DELAMINATED package shoulder air corner or lead void to set your negative "-100% air" gain reference before auditing die faces.',
      demoPreset: { viewMode: 'c_scan', commodityId: 'qfp_soic', modeId: 'qfp_active_die_delam', freqMhz: 50, scanSide: 'top', gateStartPct: 42 }
    },
    {
      id: 'csam_tut_modes',
      title: '3. Mastering C-Scan vs. THRU-Scan (T-Scan) vs. Q-BAM B-Scan & Backside Flip',
      badge: 'SCAN MODES',
      specRef: 'J-STD-035 §2.2–2.5',
      summary: 'One scan mode alone can fool you: C-Scan slices one horizontal Z-depth; B-Scan (Q-BAM) cuts a vertical X-Z cross-section revealing 45° popcorn cracks; and T-Scan (THRU-Scan) places a receiving transducer underneath to screen the entire stack for air shadows regardless of depth.',
      keyFormulas: [
        'C-Scan = Horizontal X-Y plane at gated Z depth (High Amplitude = Delam or High-Z)',
        'T-Scan = Dual-probe Transmission (Black Shadow = Air Gap AT ANY DEPTH)',
        'B-Scan (Q-BAM) = Vertical X-Z Slice (Shows 45° Popcorn Cracks & Gate Alignment)'
      ],
      checklistSteps: [
        'Always start with THRU-Scan (T-Scan) across entire tray to catch deep paddle disbonds shadowed beneath the silicon die.',
        'Never confuse polyimide overcoat (clear/bright in T-Scan!) with air delamination (pitch black in T-Scan!).',
        'Flip leadframe QFP/QFN & hermetic ceramic parts 180° ("Backside Scan") to directly gate die attach without Si die reflection interference.',
        'Drop a B-Scan cross-section line directly across suspect corners to distinguish flat pad delam from 45° gull-wing popcorn cracks before cutting.'
      ],
      proTip: 'If T-Scan shows a dark block under the package center while Top-Side C-Scan shows a healthy green/blue die surface, the delamination is sitting UNDER the die attach paddle — flip the part 180°!',
      demoPreset: { viewMode: 'b_scan', commodityId: 'qfp_soic', modeId: 'qfp_backside_popcorn', freqMhz: 35, scanSide: 'backside', gateStartPct: 36 }
    },
    {
      id: 'csam_tut_jstd_flow',
      title: '4. J-STD-035 Annex A 5-Zone Protocol & Post-Scan Moisture Controls',
      badge: 'QUAL FLOW',
      specRef: 'J-STD-035 Annex A / J-STD-020F §5',
      summary: 'IPC/JEDEC J-STD-035 defines 5 discrete inspection view areas (Type I Die Surface, Type II Die Attach, Type III Top Substrate, Type IV Backside Paddle/Substrate, Type V Leadframe) paired with pre-stress Time-Zero baseline scans before J-STD-020 MSL soak + 3× reflow.',
      keyFormulas: [
        'J-STD-020F Δ% = (Post-Reflow Delam Area − T₀ Baseline) / Total Zone Area',
        'Allowable Δ: Active Die = 0% · Wire-Bond Shelf / Paddle / Solder Mask ≤ 10%'
      ],
      checklistSteps: [
        'Acquire Time-Zero (T₀) baseline C-SAM of all 22 qualification units (note: J-STD-020 has no reject criteria at T₀ alone; T₀ establishes baseline % for delta tracking).',
        'Bake 24 hr @ 125 °C -> expose to MSL soak (e.g., 168 hr @ 85 °C / 85% RH for MSL 1) -> 3× peak classification reflow (245 °C / 260 °C).',
        'Re-scan identical gate, gain, and frequency within 1 hour of immersion; compute Δ area% per Annex A.',
        'Reject IMMEDIATELY on any active die surface delam (>0%), >10% bond/paddle change, or any full-length surface-breaking feature.'
      ],
      proTip: 'Keep identical MHz probe, gain (dB), and Time-Zero reference part settings between Pre-Stress and Post-Reflow — boosting gain post-reflow creates artificial "delam growth"!',
      demoPreset: { viewMode: 'c_scan', commodityId: 'pbga_lga', modeId: 'pbga_bond_shelf_delam', freqMhz: 35, scanSide: 'top', gateStartPct: 56 }
    },
    {
      id: 'csam_tut_dye',
      title: '5. Dye Penetrant Confirmation of Delaminations (UV Epoxy, Dye-and-Pull & Dye Bomb)',
      badge: 'DYE CONFIRMATION',
      specRef: 'MIL-STD-1580 Req 16.5 / IPC-TM-650 2.4.53 / TM 1014 Cond C',
      summary: 'When C-SAM flags surface-breaking delamination or ambiguous water/polyimide artifacts, destructive Vacuum Fluorescent Dye Impregnation (under 365 nm UV microscopy), BGA Dye-and-Pull (IPC-TM-650 2.4.53), or Pressurized Zyglo Dye Bomb (TM 1014 Cond C) provides ironclad physical proof.',
      keyFormulas: [
        'PEMs (MIL-STD-1580 Req 16.5): Bake 125 °C -> Vac 25 inHg UV Epoxy -> Cure -> Section @ 365nm UV',
        'BGAs (IPC-TM-650 2.4.53): Flux soak ≥1h -> Vac ≤20 inHg (67.7 kPa!) -> Cure ≤100 °C -> Pull',
        'TRUE RULE: Absent dye ≠ No delamination! Sealed interior cavities NEVER dye!'
      ],
      checklistSteps: [
        'NEVER dye a wet sample fresh out of the C-SAM DI water tank! Residual water blocks capillaries — bake 125 °C ≥4–24 hr first.',
        'Impregnate under controlled vacuum (for IPC-TM-650 2.4.53 solvent dye, strictly ≤20 inHg / 67.7 kPa so solvent doesn’t boil!).',
        'CURE completely BEFORE cutting or pulling — uncured liquid dye smears onto fresh fracture planes during saw cut (instant false positive!).',
        'Interpret 365 nm UV result with C-SAM: Dye + Inverted C-SAM = Confirmed exterior leak path; NO Dye + Inverted closed die center = STILL REJECT via dry DPA cross-section!'
      ],
      proTip: 'J-STD-035 Annex B Rescue: If C-SAM showed "false adhesion" after sitting in DI water, baking dry + UV fluorescent dye reveals neon-green fluorescence flooding the hidden moisture channel!',
      demoPreset: { viewMode: 'dye_confirm', commodityId: 'qfp_soic', modeId: 'qfp_leadframe_surface', freqMhz: 50, scanSide: 'top', gateStartPct: 44 }
    },
    {
      id: 'csam_tut_cross_fa',
      title: '6. Multi-Modal FA Strategy: C-SAM vs. 3D X-Ray vs. Cross-Section DPA',
      badge: 'FA STRATEGY',
      specRef: 'MIL-STD-1580 / MIL-STD-883 TM 5003',
      summary: 'Non-destructive C-SAM and X-Ray answer completely orthogonal physical questions before destructive decapsulation or potting commits permanent coordinates.',
      keyFormulas: [
        'C-SAM sees ELASTIC / AIR GAPS (0.01 µm crack, polyimide, delam — CANNOT penetrate air cavity)',
        'X-Ray sees ATOMIC DENSITY (Au wires, solder bridges, heavy metal FOD — CANNOT see 1 µm planar delam)'
      ],
      checklistSteps: [
        'Run External Optical Visual (TM 2009) + dry Bake -> 3D X-Ray Radiography (TM 2012, checking wire sweep & solder balls — no water contact!).',
        'Next run C-SAM T-Scan + Top/Backside C-Scan + A-Scan phase checks -> mark suspect X-Y defect coordinates.',
        'IF hermetic gross-leak or PEM surface-breaking delam suspected -> execute Pressurized Dye Bomb or Vacuum UV Epoxy Impregnation BEFORE cross-sectioning.',
        'Section perpendicularly along B-Scan coordinate; inspect Brightfield + 365 nm UV -> polish to final SEM/EDS metal inspection.'
      ],
      proTip: 'Watch ionizing dose if planning PEM retention: heavy X-Ray before C-SAM adds TID rads (~5–50 rad), whereas C-SAM DI water requires MSL bakeout afterward.',
      demoPreset: { viewMode: 'dye_confirm', commodityId: 'pbga_lga', modeId: 'pbga_dye_and_pull_crater', freqMhz: 50, scanSide: 'backside', gateStartPct: 76 }
    }
  ];

  // Comprehensive 6-Stage Dye Penetrant Workflow per MIL-STD-1580 Req 16.5 / NASA PEM-INST-001 / IPC-TM-650 2.4.53
  var CSAM_DYE_WORKFLOW_STEPS = [
    {
      step: 1,
      title: '1. Pre-Bake & Non-Destructive Coordinate Mapping',
      specRef: 'J-STD-035 / MIL-STD-1580',
      parameters: '125 °C dry bake ≥ 4–24 hr (PEMs) OR ≥1 hr dedicated flux-remover soak for BGA Dye & Pull (IPC-TM-650 2.4.53).',
      purpose: 'Drives out trapped C-SAM immersion water or solder flux residues that physically plug micron-scale capillary delamination channels.',
      failureTrap: 'Skipping bake or using IPA alone on BGA flux causes "False Negative" — real delamination refuses to absorb dye!',
      visualCue: 'Dry, clean package surface aligned with printed C-SAM X-Y & B-Scan section coordinate.'
    },
    {
      step: 2,
      title: '2. Submersion in Low-Viscosity UV Fluorescent Epoxy / Red Dye',
      specRef: 'MIL-STD-1580 Req 16.5 / TM 2.4.53',
      parameters: 'Ultra-low viscosity epoxy (~40–100 cP) doped with fluorescent UV dye (365 nm glow) for PEMs; or thin red solvent dye (Dykem/Eosin) for BGA Dye-and-Pull.',
      purpose: 'Surrounds all exterior package trim lines, lead shoulders, heat slugs, and solder fillets before pulling vacuum.',
      failureTrap: 'Thick mounting epoxy (>300 cP) bridges exterior openings without wicking deep inside narrow 1–5 µm cracks.'
    },
    {
      step: 3,
      title: '3. Controlled Cyclic Vacuum & Pressure Impregnation',
      specRef: 'IPC-TM-650 2.4.53 / TM 1014 Cond C',
      parameters: 'BGA Solvent Dye: STRICTLY ≤ 20 inHg (67.7 kPa) × 3–4 min hold cycles (30 min total). Low-vapor PEM Fluorescent Epoxy: ~25–28 inHg (degas) then vent to 1 atm (or 60–90 psi pressure assist for TM 1014 Cond C hermetic bomb).',
      purpose: 'Evacuates internal air from surface-breaking cracks, then atmospheric vent forces liquid dye deep down the evacuated gap.',
      failureTrap: 'Exceeding 20 inHg on solvent-based BGA dye BOILS the solvent inside the vacuum bell, creating vapor bubbles that block crack wetting!'
    },
    {
      step: 4,
      title: '4. Complete Thermal Cure / Oven Dry PRIOR to Cutting',
      specRef: 'MIL-STD-1580 / IPC-TM-650 2.4.53',
      parameters: 'Full gel + hard cure at 60–80 °C (PEM epoxy) OR ≤100 °C overnight dry (BGA dye). Verify tack-free zero liquid solvent.',
      purpose: 'Freezes the dye permanently inside pre-existing delamination channels BEFORE any mechanical blade touches the package.',
      failureTrap: 'MOST COMMON LAB ERROR: Sectioning or pulling while dye is still tacky/wet! Diamond saw water or fracture splash smears liquid dye across solid bonded areas (FALSE POSITIVE!).'
    },
    {
      step: 5,
      title: '5. Stress-Free Cross-Section / Uniform Vertical Pull',
      specRef: 'IPC-TM-650 2.4.53 / TM 2.1.1F',
      parameters: 'Diamond wafer saw 2–3 mm shy of target -> vacuum clear mount -> SiC wet grind -> 1 µm diamond + 0.05 µm alumina final polish. (For BGAs: bond pull stud & apply vertical tensile pull — NEVER pry sideways!).',
      purpose: 'Exposes the cured dyed cross-section cleanly without inducing fresh tensile shear cracks or mechanical pad tearing.',
      failureTrap: 'Side-prying BGAs induces fake fiberglass resin tearing ("false pad cratering") — keep both board AND package halves to verify mirror-image dye!'
    },
    {
      step: 6,
      title: '6. Dual Brightfield + 365 nm UV Epifluorescence Microscopy',
      specRef: 'MIL-STD-1580 Req 13.1 & 16.5',
      parameters: 'Inspect at 50×–1000× under White-Light Brightfield AND 365 nm UV excitation barrier filter; overlay pixel-for-pixel onto original C-SAM gate image.',
      purpose: 'Fluorescent green dye traces exact continuous path from package outer wall along leadframes, die attach, popcorn cracks, or glass seals.',
      failureTrap: 'Internal closed die-surface voids NEVER glow because exterior dye cannot teleport through solid EMC — interpret with 2×2 Truth Matrix!'
    }
  ];

  var CSAM_DYE_TRUTH_MATRIX = [
    {
      scenario: 'A. C-SAM 180° Phase-Inverted + UV Dye Positive (Glows Bright Green/Red)',
      physicsMeaning: 'Open air gap physically connected all the way to exterior package surface.',
      disposition: 'CONFIRMED REJECT — Surface-breaking moisture & ionic contaminant ingress highway (J-STD-020F §6.2.1.1e).'
    },
    {
      scenario: 'B. C-SAM 180° Phase-Inverted (T-Scan Shadow) + UV Dye NEGATIVE',
      physicsMeaning: 'Hermetically closed interior delamination (e.g. active die center void, internal MLCC plate split) sealed away from exterior dye.',
      disposition: 'STILL REJECT! Absence of exterior dye does NOT prove adhesion — verify crack width by dry cross-section DPA!'
    },
    {
      scenario: 'C. C-SAM Weak/Inverted Echo + UV Dye NEGATIVE (Zero Gap in Section)',
      physicsMeaning: 'Low-Z Polyimide/Silicone die coating (R ≈ −0.35) OR normal sintered-Ag porosity without physical air separation.',
      disposition: 'FALSE DELAMINATION CLEARED — Document Golden Sample A-scan waveform & T-Scan clarity for MRB closure.'
    },
    {
      scenario: 'D. C-SAM Appears Partially Bonded (No −1.0 Peak) + UV Dye POSITIVE',
      physicsMeaning: 'J-STD-035 Annex B Water-Filled False Adhesion: Tank DI water soaked into surface-breaking crack during C-SAM!',
      disposition: 'CONFIRMED REJECT! Water masked C-SAM contrast, but UV dye exposed true surface-breaking delamination.'
    }
  ];

  var CSAM_SPEC_MATRIX = [
    { standard: 'J-STD-020F §6.2.1.1a', scope: 'Leadframe PEM (QFP/SOIC/QFN)', zone: 'Active Side of Silicon Die', accept: '0% delamination permitted', reject: 'Any (>0%) active die delam', dyeRole: 'Closed interior void won’t dye -> dry DPA' },
    { standard: 'J-STD-020F §6.2.1.1b', scope: 'Leadframe PEM', zone: 'Wire-Bond Lead Fingers / Paddle Downbond', accept: '≤10% Δ post-reflow area change', reject: '>10% Δ area over wire-bond surface', dyeRole: 'UV epoxy confirms exterior lead ingress' },
    { standard: 'J-STD-020F §6.2.1.1d', scope: 'Leadframe Thermally Enhanced (QFN)', zone: 'Die Attach / Backside Electrical Contact', accept: '≤10% Δ delamination/cracking', reject: '>10% Δ change through DA plane', dyeRole: 'Section along marked C-SAM corner' },
    { standard: 'J-STD-020F §6.2.1.1e', scope: 'Leadframe PEM / Power', zone: 'Surface-Breaking Feature (Lead, Tie Bar, Heat Slug)', accept: 'No full-length delamination', reject: '100% length delaminated to exterior', dyeRole: 'PRIMARY USE: Neon UV dye wicks full length' },
    { standard: 'J-STD-020F §6.2.1.2a', scope: 'Substrate Package (PBGA/LGA/CSP)', zone: 'Active Side of Silicon Die', accept: '0% delamination permitted', reject: 'Any (>0%) active die delam', dyeRole: 'Cross-section verification on center die' },
    { standard: 'J-STD-020F §6.2.1.2b–f', scope: 'Substrate Package (PBGA/LGA)', zone: 'Bond Shelf, Solder Mask, BT Core, Die Attach', accept: '≤10% Δ change per zone', reject: '>10% Δ area or substrate blister', dyeRole: 'UV epoxy confirms saw-edge ingress paths' },
    { standard: 'J-STD-020F §6.2.1.2g', scope: 'Flip-Chip BGA (FC-BGA)', zone: 'Underfill Resin to Die / Solder Mask', accept: '0% underfill delam on active die/bumps', reject: 'Any corner underfill peel or bump void bridge', dyeRole: 'UV dye wicks down underfill fillet edge' },
    { standard: 'MIL-STD-883 TM 2030 §3.7a', scope: 'Hermetic & Hi-Rel Die Attach', zone: 'Total Intended Contact Area', accept: '≤50% total void (Space RF: ≤10–25%)', reject: '>50% total contact area voiding', dyeRole: 'Correlate backside C-SAM with die shear' },
    { standard: 'MIL-STD-883 TM 2030 §3.7b', scope: 'Hermetic & Hi-Rel Die Attach', zone: 'Single Void OR Corner Void', accept: '≤10% total contact area each', reject: 'Any single void >10% or corner >10%', dyeRole: 'Corner voids fracture cantilevered Si' },
    { standard: 'MIL-STD-883 TM 2030 §3.7c', scope: 'Hermetic & Hi-Rel Die Attach', zone: '4-Quadrant Bisection Rule (Fig. 2030-1)', accept: '≤70% void in all 4 bisected quadrants', reject: 'Any single quadrant >70% unbonded', dyeRole: 'Verify Q1–Q4 grid on C-SAM bitmap' },
    { standard: 'MIL-STD-1580 Req 16.5 / PEM-INST-001', scope: 'Space / Flight PEM DPA Lot Sample', zone: 'All Encapsulant Interfaces & Wire Exits', accept: 'Zero popcorn cracks, zero active/wire delam', reject: 'Dye along leadframe, popcorn crack, wire void', dyeRole: 'Mandatory fluorescent dye section flow' },
    { standard: 'MIL-STD-1580 Req 13.1 / TM 750-1071', scope: 'Glass-Bodied Diodes & Metal Seals', zone: 'Glass-to-Metal Meniscus & Bead Seal', accept: 'Zero fluorescent penetrant past seal step', reject: 'Radial crack glowing into slug cavity', dyeRole: 'Pressurized Zyglo UV dye penetrant bomb' },
    { standard: 'IPC-TM-650 2.4.53 (Dye & Pull)', scope: 'PBGA / QFN / LGA PCB Solder Joints', zone: 'All 5 Fracture Interfaces (Pad Crater / IMC)', accept: '0% pre-existing dyed solder/pad fracture', reject: 'Any dyed area on Type 1–5 interfaces', dyeRole: '≤20 inHg vacuum red dye + vertical pull' },
    { standard: 'MIL-PRF-123 / MIL-PRF-49470', scope: 'Space-Qualified Ceramic MLCCs', zone: 'Internal Electrodes & Termination Caps', accept: 'Zero planar delam, knit voids <50% spacing', reject: 'Any planar delam or 45° flex crack', dyeRole: '100% T-Scan screen + UV dye for flex crack' },
    { standard: 'MIL-STD-883 TM 1014 Cond C', scope: 'Hermetic Packages (>0.01 cm³)', zone: 'Circumferential Seam-Weld / Braze Seal', accept: 'Zero fluorescent dye trace inside cavity', reject: 'Any continuous Zyglo UV channel', dyeRole: '90 psi pressurized penetrant gross-leak' }
  ];

  var CSAM_ARTIFACTS_GUIDE = [
    {
      id: 'cs_art_polyimide',
      title: '1. Polyimide / Silicone Die Overcoat "False Delamination"',
      looksLike: 'Crisp uniform bright red rectangular border across active Si die in gated C-Scan.',
      trueCause: 'Low-Z Polymer Overcoat (3.12 MRayl) beneath stiffer EMC (6.56 MRayl) legitimately reflects a negative-polarity echo (R = −0.354), WITHOUT any air gap!',
      howToVerify: '1) Check A-Scan peak magnitude (<45% of air reference, NOT −1.0 saturation). 2) Switch to THRU-Scan: sound transmits cleanly (NO black shadow!). 3) Sectioned UV dye stays completely dark.',
      demoPreset: { viewMode: 'c_scan', commodityId: 'qfp_soic', modeId: 'qfp_trap_polyimide', freqMhz: 50, scanSide: 'top', gateStartPct: 42 }
    },
    {
      id: 'cs_art_water_fill',
      title: '2. Water-Filled Crack "False Adhesion" (J-STD-035 Annex B)',
      looksLike: 'Surface-breaking edge delamination visible at T=0 shrinks or disappears after 30 min sitting in C-SAM DI water tank.',
      trueCause: 'Capillary suction draws DI water (1.48 MRayl) into open cracks, cutting R² reflection from 99.98% (air) to 40% (water) so ultrasound leaks right across the gap!',
      howToVerify: 'Scan rapidly (<10 min immersion); if gap dims over time, bake 125 °C dry & re-scan immediately OR prove moisture ingress with Vacuum UV Fluorescent Dye!',
      demoPreset: { viewMode: 'dye_confirm', commodityId: 'qfn_epad', modeId: 'qfn_trap_water_false_adhesion', freqMhz: 75, scanSide: 'top', gateStartPct: 40 }
    },
    {
      id: 'cs_art_shadowing',
      title: '3. Upper-Layer Acoustic Shadowing Blindness',
      looksLike: 'Die-attach paddle appears "empty" or completely uniform dark/blank in deeper C-Scan gate.',
      trueCause: 'Total reflection (>99.99%) at an upper EMC-to-Die Top delamination or mold void blocks 100% of ultrasound from ever reaching the lower die-attach interface.',
      howToVerify: 'Flip sample 180° ("Backside Scan") AND always run a complementary THRU-Scan (T-Scan) to locate lower blocked zones.',
      demoPreset: { viewMode: 'b_scan', commodityId: 'qfp_soic', modeId: 'qfp_backside_popcorn', freqMhz: 35, scanSide: 'top', gateStartPct: 44 }
    },
    {
      id: 'cs_art_surface_bubble',
      title: '4. Adhered Surface Micro-Bubble Artifact',
      looksLike: 'Tiny round 50–300 µm intensely bright crimson spots scattered randomly across mold cap or leads.',
      trueCause: 'Microscopic air bubbles clinging to rough EMC mold texturing or FSE interface scatter ultrasound before it even enters the package.',
      howToVerify: 'Brush surface gently with soft camel-hair brush / wetting surfactant under DI water: if the bright dot moves or vanishes, it was a tank bubble!',
      demoPreset: { viewMode: '3d_tank', commodityId: 'qfp_soic', modeId: 'qfp_healthy', freqMhz: 50, scanSide: 'top', gateStartPct: 42 }
    },
    {
      id: 'cs_art_gate_clipping',
      title: '5. Electronic Gate Drift / Package Warpage Crossing',
      looksLike: 'Asymmetric "corner crescent delamination" fading smoothly across warped PBGA or QFP packages.',
      trueCause: 'Warpage tilts the die or substrate >150 µm vertically in Z, pushing the curved corner out of a tight 10-ns electronic gate or grabbing the adjacent Cu frame echo.',
      howToVerify: 'Run B-Scan (Q-BAM) cross-section along X/Y — a true delam is abrupt step phase inversion; warpage is a gentle arched slope clipping the gate box.',
      demoPreset: { viewMode: 'b_scan', commodityId: 'pbga_lga', modeId: 'pbga_bond_shelf_delam', freqMhz: 35, scanSide: 'top', gateStartPct: 56 }
    },
    {
      id: 'cs_art_sintered_ag',
      title: '6. Sintered Silver Micro-Porosity vs. True Solder Voids',
      looksLike: 'Peppered red/amber texture across entire RF or SiC power die-attach C-Scan at high dB gain.',
      trueCause: 'Nano-silver sintered die attach naturally retains 8–15% uniform sub-micron interconnected porosity (acoustic scattering), unlike smooth discrete circular solder outgassing voids.',
      howToVerify: 'Always calibrate gain against a qualified Golden Sintered-Ag process sample; look for continuous flat −1.0 corner/edge disbond rather than uniform speckle.',
      demoPreset: { viewMode: 'c_scan', commodityId: 'power_die', modeId: 'pwr_sintered_ag_porosity', freqMhz: 50, scanSide: 'backside', gateStartPct: 48 }
    },
    {
      id: 'cs_art_wet_dye_smear',
      title: '7. Destructive DPA Trap: Uncured Dye Saw-Cut Smearing',
      looksLike: 'Bright green/red dye covering huge swaths of interior die/solder faces that previously scanned clean on C-SAM.',
      trueCause: 'Operator cut or pulled sample BEFORE thermal curing epoxy/dye dry — diamond wafer saw blade or mechanical pry dragged wet dye across fresh fractures!',
      howToVerify: 'Enforce full oven cure verification (tack-free check) before diamond sawing; inspect dye film thickness inside crack vs. superficial polish smear.',
      demoPreset: { viewMode: 'dye_confirm', commodityId: 'pbga_lga', modeId: 'pbga_dye_and_pull_crater', freqMhz: 50, scanSide: 'backside', gateStartPct: 76 }
    }
  ];

  var CSAM_CONTROL_TOOLTIPS = {
    freqMhz: {
      id: 'freqMhz',
      title: 'Transducer Center Frequency (15–230 MHz)',
      impact: 'Governs acoustic wavelength λ = c / f, focal spot diameter (−6 dB), axial pulse ring-down, and frequency-squared (f²) silica/EMC attenuation.',
      pros: [
        'Higher MHz (75–230 MHz): Tighter lateral spot (15–45 µm), sharper axial separation of thin bondlines, resolves flip-chip C4 bumps & fine wire-bond pads.',
        'Lower MHz (15–35 MHz): Deep low-loss penetration through 1–3 mm silica-filled EMC, thick PBGA substrates, and Cu/DBC power baseplates.'
      ],
      cons: [
        'Too High for Thick EMC (>100 MHz on QFP/PBGA): Exponential f² mold attenuation + Rayleigh silica scattering starves SNR and downshifts RX center frequency.',
        'Too Low for Fine Die Features (≤25 MHz): Wide >120 µm beam waist blurs sub-100 µm corner voids and extends Gabor pulse ring-down into adjacent layers.'
      ],
      bestPractice: 'Use the highest frequency that still returns a clean unattenuated Backwall Echo (BWE) at <26 dB receiver gain.'
    },
    focusOffsetMm: {
      id: 'focusOffsetMm',
      title: 'Z-Axis Focus Sweep (Water Path Offset ±1.5 mm)',
      impact: 'Translates the quartz lens along Z in DI water; because v_solid / v_water is 2–6×, a 1 mm water drop shifts the internal focus 2–6 mm deeper by Snell\'s Law.',
      pros: [
        '0.0 mm Waist Lock: Places the diffraction-limited acoustic waist squarely on the gated interface for peak contrast & crisp void edges.',
        'Slight Positive Defocus (+0.3 to +0.8 mm): Intentionally excites V(z) leaky Rayleigh Surface Acoustic Waves (SAW) to reveal subsurface grain & micro-cracks in Si/ceramics.'
      ],
      cons: [
        'Large Defocus (>±0.8 mm): Expands Point Spread Function (PSF) 1.5–3×, blurs delamination rims, and slashes peak echo amplitude (-4 to -9 dB).',
        'High-Velocity Solids (Si/Al₂O₃): Over-stepping water travel induces spherical aberration and shear-wave mode conversion.'
      ],
      bestPractice: 'Focus directly on the target interface using maximum positive peak amplitude in A-Scan on a known-good bonded region.'
    },
    gateStartPct: {
      id: 'gateStartPct',
      title: 'Electronic Gate Start (% Time-of-Flight Depth)',
      impact: 'Sets the exact time-of-flight (ns) depth slice captured into the C-Scan pixels and A-Scan polarity detector.',
      pros: [
        'Locks selectively onto a single buried interface (FSE, Wire Sweep, Die Top, Die Attach, or Backwall) without rebuilding hardware.',
        'Lets engineers isolate top-side active-die delam cleanly from deeper paddle or leadframe echoes.'
      ],
      cons: [
        'Placing gate too shallow or too deep misses the true delamination horizon completely, yielding a dangerous false-PASS green/blue scan.',
        'Scanning past an upper air gap falls into complete acoustic blackout (100% reflection above).'
      ],
      bestPractice: 'Always use B-Scan (Q-BAM) or VRM Z-Stack pills to verify the electronic gate straddles the target reflection peak in Z.'
    },
    gateWidthPct: {
      id: 'gateWidthPct',
      title: 'Electronic Gate Width (% TOF Window)',
      impact: 'Controls the vertical Z thickness integrated by the peak/phase detector on every X-Y scan point.',
      pros: [
        'Tight Gate (6–10%): Prevents upper/lower neighbor reflections (e.g., polyimide vs die passivation) from bleeding into the C-Scan.',
        'Moderate Gate (12–18%): Accommodates minor package tilt or die-attach bondline thickness variation.'
      ],
      cons: [
        'Too Narrow (≤6%) on Warped Packages: Thermal bow pushes corners vertically out of the flat gate, fabricating false crescent edge delaminations.',
        'Too Wide (≥22%): Merges two interfaces together so a bright positive Cu paddle masks a thin inverted air pocket.'
      ],
      bestPractice: 'Run 12–16% width for normal production or turn on Surface Follower when scanning warped PBGA/QFP packages.'
    },
    gainDb: {
      id: 'gainDb',
      title: 'Receiver Amplifier Gain (+0 to +42 dB)',
      impact: 'Amplifies returning ultrasonic RF echoes before digitization and LUT color mapping.',
      pros: [
        '+16 to +24 dB Nominal: Separates true −1.0 inverted air delaminations from subtle positive Z transitions without saturating healthy areas.',
        'Boosted Gain (+26 to +32 dB): Recovers weak echoes beneath thick attenuative underfills or high-MHz inspection.'
      ],
      cons: [
        'Excess Gain (>+30 dB): Hard-clips waveforms, "blooms" void diameters artificially (inflating TM 2030 %), and amplifies silica grain noise.',
        'Under-Gain (<+10 dB): Drops legitimate small voids or damped water-wicked fissures into the dark noise floor.'
      ],
      bestPractice: 'Set FSE or Golden bonded peak to ~75–85% full scale in A-Scan; never exceed clipping except when diagnosing weak BWE shadows.'
    },
    scanlineY: {
      id: 'scanlineY',
      title: 'B-Scan (Q-BAM) Cross-Section Line Y (%)',
      impact: 'Moves the virtual X-Z cross-section slice horizontally across the package for real-time B-Scan tomograms and Line Profile sweeps.',
      pros: [
        'Reveals exact depth (Z) of multiple stacked echoes, acoustic shadows, 45° popcorn wings, and package bow curvature in one frame.',
        'Separates true abrupt step delaminations from smooth gate-clipping warpage.'
      ],
      cons: [
        'Single static slice only: Corner voids or edge cracks located away from the active Y% line are invisible until Y intersects them.',
        'At coarse 15–25 MHz, lateral beam width averages neighboring bonded structures into the cross-section trace.'
      ],
      bestPractice: 'Drag Y% directly across any suspect red C-Scan indication to confirm 180° inverted horizontal bands and vertical BWE blackout.'
    },
    soakMinutes: {
      id: 'soakMinutes',
      title: 'DI Tank Soak Time — Capillary Water Ingress (0–45 min)',
      impact: 'Models J-STD-035 Annex B capillary suction of DI water (Z = 1.48 MRayl) into surface-breaking cracks, lowering impedance mismatch vs air.',
      pros: [
        '0 min Fast Scan: Preserves maximum −0.9999 solid-to-air reflection contrast across surface-breaking leadframe and underfill cracks.',
        'Interactive diagnostic reveals how long soak masks real rejects into "false adhesion" if scanning stalls.'
      ],
      cons: [
        '>15–30 min Tank Dwell: Cuts reflection contrast by 1.5–4+ dB so open cracks transmit ultrasound and fade out on C-Scan!',
        'Wet parts taken straight to UV epoxy dye fail capillary wicking unless dry-baked 125 °C first.'
      ],
      bestPractice: 'Scan suspect surface-breaking lots within 10 minutes of immersion; if dwell exceeds 20 min, bake 125 °C ≥24 hr before re-scan or dye.'
    },
    roiThreshPct: {
      id: 'roiThreshPct',
      title: 'ROI Void Quantifier Threshold (5–90%)',
      impact: 'Sets the minimum normalized void/phase-inversion score required for pixels inside the draggable ROI box to count as voided area.',
      pros: [
        '30–45% Calibration: Cleanly segments true −1.0 air cavities and computes 4-connected MIL-STD-883 TM 2030 Total, Single, Corner & Q1–Q4 metrics.',
        'Real-image upload compatibility lets you tune segmentation for third-party C-SAM TIF/PNG exports.'
      ],
      cons: [
        'Too Low (≤15%): Counts normal silica filler speckle or dark bonded trenches as false voids, artificially triggering TM 2030 rejection.',
        'Too High (≥70%): Erodes true delam perimeters and under-reports partial edge/corner voids near failure limits.'
      ],
      bestPractice: 'Validate threshold against A-Scan waveform −R transitions and visually check that segmented red overlay matches true void walls.'
    },
    polishPlanePct: {
      id: 'polishPlanePct',
      title: 'Metallographic Polish-Plane Y-Scrubber (0–100%)',
      impact: 'Simulates progressive SiC wet grinding into the potted cross-section from outer mold shoulder toward the die center and beyond.',
      pros: [
        'Teaches exact Y-depth targeting (40–65% = Die Center) so buried internal die-attach voids and active-die pockets are actually exposed.',
        'Pairs C-SAM XY coordinates with physical cross-section plane verification.'
      ],
      cons: [
        'Stopping Too Shallow (≤20%): Exposes outer lead-finger dye only; buried center die voids stay invisible inside EMC.',
        'Over-Grinding (≥86%): Destroys the die and defect evidence past the horizon—irrecoverable sample loss.'
      ],
      bestPractice: 'Use C-SAM fiduciary offsets to step down grit size 200 µm ahead of target edge, finishing at 50% center with 1 µm diamond polish.'
    },
    compareSplitPct: {
      id: 'compareSplitPct',
      title: 'Golden Known-Good Wipe Position (5–95%)',
      impact: 'Slides the vertical divider comparing the healthy reference C-SAM/B-Scan (left) pixel-for-pixel against the active test unit (right).',
      pros: [
        'Eliminates false calls on symmetrical normal package geometry such as polyimide die overcoats, Cu tie bars, or DBC etched gaps.',
        'Quickly highlights subtle asymmetric corner peels or darkened T-Scan shadows.'
      ],
      cons: [
        'Requires Golden reference to match exact package revision, die size, transducer frequency, and gate timing.',
        'Over-relying on Golden visual subtraction without checking A-Scan phase polarity can miss uniform lot-wide delamination.'
      ],
      bestPractice: 'Overlay Golden A-Scan & Split Wipe whenever a symmetric geometric feature shows unexpected phase inversion.'
    }
  };

  function getControlTooltip(controlId, state, evalData) {
    var meta = CSAM_CONTROL_TOOLTIPS[controlId];
    if (!meta) return null;
    var st = state || {};
    var ev = evalData || evaluateCsamInspection(st);
    var comm = ev.commodity || getCommodityById(st.commodityId);
    var mode = ev.mode || getModeById(comm.id, st.modeId);
    var tx = ev.txMetrics || computeTransducerMetrics(st.freqMhz || 50, 12.7, 6.35, 'emc', 1.0);

    var currentLabel = '';
    var liveStatus = 'optimal';
    var liveSummary = '';

    if (controlId === 'freqMhz') {
      var fVal = Number(st.freqMhz !== undefined ? st.freqMhz : mode.recFreqMhz || 50);
      currentLabel = fVal + ' MHz';
      if (tx.attenDb > 22) {
        liveStatus = 'critical';
        liveSummary = 'Spot ' + tx.spotSizeUm + ' µm · Axial ' + tx.axialResUm + ' µm · Loss ' + tx.attenDb + ' dB — HIGH ATTENUATION: Drop frequency near ' + (comm.recFreqMhz || 50) + ' MHz or flip Backside.';
      } else if (fVal <= 25 && tx.spotSizeUm > 95) {
        liveStatus = 'caution';
        liveSummary = 'Spot ' + tx.spotSizeUm + ' µm · Axial ' + tx.axialResUm + ' µm · Loss ' + tx.attenDb + ' dB — COARSE SPOT: Fine die pads & micro-voids <120 µm may blur.';
      } else {
        liveStatus = 'optimal';
        liveSummary = 'Spot ' + tx.spotSizeUm + ' µm · Axial ' + tx.axialResUm + ' µm · Loss ' + tx.attenDb + ' dB — BALANCED: Clean contrast & penetration for ' + comm.shortName + '.';
      }
    } else if (controlId === 'focusOffsetMm') {
      var fm = ev.focusMetrics || computeFocusDefocusMetrics(st.focusOffsetMm || 0, st.freqMhz || 50, 'emc');
      currentLabel = (fm.focusOffsetMm >= 0 ? '+' : '') + fm.focusOffsetMm.toFixed(1) + ' mm';
      if (fm.status === 'SAW_FRINGE_REGIME') {
        liveStatus = 'caution';
        liveSummary = 'Solid Z Shift ' + fm.solidShiftMm + ' mm · PSF ' + fm.psfBlurScale + '× · SAW ' + Math.round(fm.sawFringeStrength * 100) + '% — Leaky Rayleigh interference fringes active.';
      } else if (fm.status === 'DEFOCUSED_BLUR') {
        liveStatus = Math.abs(fm.focusOffsetMm) >= 1.0 ? 'critical' : 'caution';
        liveSummary = 'Solid Z Shift ' + fm.solidShiftMm + ' mm · PSF ' + fm.psfBlurScale + '× · Amp ' + Math.round(fm.ampFactor * 100) + '% — Defocused beam softens delam edges.';
      } else {
        liveStatus = 'optimal';
        liveSummary = 'DOF ±' + Math.round(fm.dofMm * 500) + ' µm · PSF 1.0× · Amp 100% — Waist locked directly on target horizon.';
      }
    } else if (controlId === 'gateStartPct') {
      var gs = Number(st.gateStartPct !== undefined ? st.gateStartPct : 42);
      var gw = Number(st.gateWidthPct !== undefined ? st.gateWidthPct : 14);
      var ge = gs + gw;
      var vrm = ev.vrmPlane || getVrmDepthPlane(gs + gw * 0.5);
      currentLabel = gs + '%–' + ge + '%';
      if (!mode.isHealthy && (mode.defectDepthPct < gs || mode.defectDepthPct > ge)) {
        liveStatus = 'critical';
        liveSummary = 'VRM: ' + vrm.label + ' — GATE OFF TARGET (defect sits near ' + mode.defectDepthPct + '% TOF depth).';
      } else {
        liveStatus = 'optimal';
        liveSummary = 'VRM: ' + vrm.label + ' — Active gate window captures target horizon (' + mode.defectDepthPct + '% TOF).';
      }
    } else if (controlId === 'gateWidthPct') {
      var gw2 = Number(st.gateWidthPct !== undefined ? st.gateWidthPct : 14);
      currentLabel = gw2 + '% Width';
      if (st.packageWarpage && !st.surfaceFollower && gw2 <= 10) {
        liveStatus = 'critical';
        liveSummary = 'Narrow ' + gw2 + '% gate + Warpage active without Surface Follower -> corner echo clipping artifact!';
      } else if (gw2 >= 22) {
        liveStatus = 'caution';
        liveSummary = 'Wide ' + gw2 + '% gate may blend adjacent interfaces together in C-Scan.';
      } else {
        liveStatus = 'optimal';
        liveSummary = 'Nominal ' + gw2 + '% gate isolates single interface cleanly.';
      }
    } else if (controlId === 'gainDb') {
      var gn = Number(st.gainDb !== undefined ? st.gainDb : 20);
      currentLabel = '+' + gn + ' dB';
      if (gn > 30) {
        liveStatus = 'critical';
        liveSummary = 'Over-gained (+' + gn + ' dB): Signal saturation & void perimeter blooming elevate apparent Void %.';
      } else if (gn < 10) {
        liveStatus = 'caution';
        liveSummary = 'Under-gained (+' + gn + ' dB): Weak delam / water-damped echoes may drop below threshold.';
      } else {
        liveStatus = 'optimal';
        liveSummary = 'Calibrated receiver gain (+' + gn + ' dB) preserves linear −R/+R polarity contrast.';
      }
    } else if (controlId === 'scanlineY') {
      var sy = Number(st.scanlineY !== undefined ? st.scanlineY : 50);
      currentLabel = 'Y = ' + sy + '%';
      liveStatus = 'optimal';
      liveSummary = 'B-Scan & Line Profile slicing horizontally across Y = ' + sy + '%. Move across corner indications to inspect Z depth.';
    } else if (controlId === 'soakMinutes') {
      var sk = Number(st.soakMinutes !== undefined ? st.soakMinutes : 0);
      var wd = ev.waterDecay || computeWaterIngressDecay(sk, 2.0, 'emc');
      currentLabel = sk + ' min';
      if (wd.fillFraction >= 0.6) {
        liveStatus = 'critical';
        liveSummary = Math.round(wd.fillFraction * 100) + '% water filled (−' + wd.contrastDropDb + ' dB): Severe false-adhesion masking! Bake 125 °C ' + wd.recommendedBakeHr + 'h.';
      } else if (sk > 0) {
        liveStatus = 'caution';
        liveSummary = Math.round(wd.fillFraction * 100) + '% capillary wicking (−' + wd.contrastDropDb + ' dB): Surface cracks begin dimming vs dry baseline.';
      } else {
        liveStatus = 'optimal';
        liveSummary = '0 min dry baseline: Full −0.9999 air-gap reflection preserved.';
      }
    } else if (controlId === 'roiThreshPct') {
      var rt = Number(st.roiThreshPct !== undefined ? st.roiThreshPct : 35);
      currentLabel = rt + '% Threshold';
      if (rt < 20) {
        liveStatus = 'caution';
        liveSummary = 'Low threshold (' + rt + '%) may pick up silica speckle or lead trench edges as false voids.';
      } else if (rt > 65) {
        liveStatus = 'caution';
        liveSummary = 'High threshold (' + rt + '%) only counts saturated air cores and under-reports sloped void rims.';
      } else {
        liveStatus = 'optimal';
        liveSummary = 'Balanced segmentation (' + rt + '%) accurately traces TM 2030 void clusters & Q1–Q4 quadrants.';
      }
    } else if (controlId === 'polishPlanePct') {
      var pp = ev.polishStage || getPolishPlaneStage(st.polishPlanePct !== undefined ? st.polishPlanePct : 50);
      currentLabel = pp.polishPct + '% (' + pp.zoneId + ')';
      if (pp.overGroundWarning) {
        liveStatus = 'critical';
        liveSummary = pp.guidance;
      } else if (pp.buriedVoidVisible) {
        liveStatus = 'optimal';
        liveSummary = pp.guidance;
      } else {
        liveStatus = 'caution';
        liveSummary = pp.guidance;
      }
    } else if (controlId === 'compareSplitPct') {
      var sp = Number(st.compareSplitPct !== undefined ? st.compareSplitPct : 50);
      currentLabel = sp + '% Split';
      liveStatus = 'optimal';
      liveSummary = 'Left ' + sp + '% renders Golden Known-Good reference vs Right ' + (100 - sp) + '% Active Specimen.';
    }

    return {
      id: meta.id,
      title: meta.title,
      impact: meta.impact,
      pros: meta.pros,
      cons: meta.cons,
      bestPractice: meta.bestPractice,
      currentLabel: currentLabel,
      liveStatus: liveStatus,
      liveSummary: liveSummary
    };
  }

  var CSAM_LAB_PRESETS = [
    {
      id: 'preset_qfp_popcorn',
      label: 'Case 1: QFP Backside Popcorn Crack (Top Shadow Trap -> Backside Flip)',
      commodityId: 'qfp_soic',
      modeId: 'qfp_backside_popcorn',
      viewMode: 'b_scan',
      scanSide: 'backside',
      freqMhz: 35,
      gateStartPct: 54,
      gateWidthPct: 16,
      gainDb: 22,
      focusOffsetMm: 0,
      soakMinutes: 0,
      packageWarpage: false,
      surfaceFollower: false,
      surfaceBubbles: false,
      palette: 'phase_red',
      realismTier: 'realistic',
      roiActive: false,
      reflowDeltaActive: false
    },
    {
      id: 'preset_polyimide_trap',
      label: 'Case 2: J-STD-035 Polyimide Overcoat "False Delam" Trap',
      commodityId: 'qfp_soic',
      modeId: 'qfp_trap_polyimide',
      viewMode: 'c_scan',
      scanSide: 'top',
      freqMhz: 50,
      gateStartPct: 40,
      gateWidthPct: 14,
      gainDb: 20,
      focusOffsetMm: 0,
      soakMinutes: 0,
      packageWarpage: false,
      surfaceFollower: false,
      surfaceBubbles: false,
      palette: 'phase_red',
      realismTier: 'realistic',
      roiActive: false,
      reflowDeltaActive: false
    },
    {
      id: 'preset_water_soak',
      label: 'Case 3: J-STD-035 Annex B Water-Filled Crack (35 min Soak Decay)',
      commodityId: 'qfn_epad',
      modeId: 'qfn_trap_water_false_adhesion',
      viewMode: 'c_scan',
      scanSide: 'top',
      freqMhz: 75,
      gateStartPct: 40,
      gateWidthPct: 14,
      gainDb: 22,
      focusOffsetMm: 0,
      soakMinutes: 35,
      packageWarpage: false,
      surfaceFollower: false,
      surfaceBubbles: false,
      palette: 'phase_red',
      realismTier: 'realistic',
      roiActive: false,
      reflowDeltaActive: false
    },
    {
      id: 'preset_fc_bumps',
      label: 'Case 4: Flip-Chip 185 MHz C4 Micro-Bump Bridging Inspection',
      commodityId: 'flipchip',
      modeId: 'fc_bump_void_bridging',
      viewMode: 'c_scan',
      scanSide: 'top',
      freqMhz: 185,
      gateStartPct: 46,
      gateWidthPct: 12,
      gainDb: 22,
      focusOffsetMm: 0,
      soakMinutes: 0,
      packageWarpage: false,
      surfaceFollower: false,
      surfaceBubbles: false,
      palette: 'grayscale',
      realismTier: 'realistic',
      roiActive: false,
      reflowDeltaActive: false
    },
    {
      id: 'preset_power_tm2030',
      label: 'Case 5: SiC Power DBC Solder Voiding + ROI TM 2030 Audit',
      commodityId: 'power_die',
      modeId: 'pwr_macro_corner_reject',
      viewMode: 'c_scan',
      scanSide: 'backside',
      freqMhz: 50,
      gateStartPct: 54,
      gateWidthPct: 14,
      gainDb: 20,
      focusOffsetMm: 0,
      soakMinutes: 0,
      packageWarpage: false,
      surfaceFollower: false,
      surfaceBubbles: false,
      palette: 'phase_red',
      realismTier: 'realistic',
      specTier: 'mil883_2030',
      roiActive: true,
      reflowDeltaActive: false
    },
    {
      id: 'preset_bga_dye_pull',
      label: 'Case 6: IPC-TM-650 2.4.53 PBGA Dye & Pull Interactive Grader',
      commodityId: 'pbga_lga',
      modeId: 'pbga_dye_and_pull_crater',
      viewMode: 'dye_confirm',
      scanSide: 'backside',
      freqMhz: 50,
      gateStartPct: 74,
      gateWidthPct: 14,
      gainDb: 20,
      focusOffsetMm: 0,
      soakMinutes: 0,
      packageWarpage: false,
      surfaceFollower: false,
      surfaceBubbles: false,
      palette: 'phase_red',
      realismTier: 'realistic',
      roiActive: false,
      reflowDeltaActive: false
    },
    {
      id: 'preset_warp_follower',
      label: 'Case 7: Warped PBGA Bow + FSE-Locked Surface Follower Gate',
      commodityId: 'pbga_lga',
      modeId: 'pbga_bond_shelf_delam',
      viewMode: 'b_scan',
      scanSide: 'top',
      freqMhz: 35,
      gateStartPct: 50,
      gateWidthPct: 12,
      gainDb: 21,
      focusOffsetMm: 0,
      soakMinutes: 0,
      packageWarpage: true,
      surfaceFollower: true,
      surfaceBubbles: false,
      palette: 'phase_red',
      realismTier: 'realistic',
      roiActive: false,
      reflowDeltaActive: false
    }
  ];

  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function buildCsamReportMarkdown(ev, state) {
    var e = ev || evaluateCsamInspection(state);
    var st = state || {};
    var comm = e.commodity;
    var mode = e.mode;
    var blind = Boolean(st.blindActive);
    var lines = [
      '# C-SAM Acoustic Microscopy & Dye-Penetrant Inspection Report',
      '',
      '- **Commodity Family:** ' + comm.name,
      '- **Inspection Mode:** ' + (blind ? '[Hidden in Blind C-SAM Audit]' : mode.name),
      '- **Defect Realism Tier:** ' + (e.realismTier ? e.realismTier.name : 'Production Realistic'),
      '- **Detection / Gate Lock:** ' + String(e.detectionMode || 'phase').toUpperCase() + ' · ' + (e.surfaceFollower ? 'Surface Follower (FSE-Locked)' : 'Fixed Time Gate') + ' · VRM Plane: ' + (e.vrmPlane ? e.vrmPlane.label : 'Die Top'),
      '- **Governing Standard:** ' + comm.governingSpec + ' (' + e.specTier.toUpperCase() + ')',
      '- **Acoustic Setup:** ' + e.freqMhz + ' MHz (RX Centroid ' + e.spectrum.rxCenterMhz + ' MHz) · ' + e.scanSide.toUpperCase() + ' Scan · Gate ' + e.ascan.gateStartPct + '%–' + e.ascan.gateEndPct + '% (' + e.txMetrics.spotSizeUm + ' µm spot, ' + e.txMetrics.attenDb + ' dB two-way loss)',
      '- **Focus Z & Snell Refraction:** Water Offset ' + (e.focusMetrics ? e.focusMetrics.focusOffsetMm : 0) + ' mm (' + (e.focusMetrics ? e.focusMetrics.status : 'OPTIMAL_WAIST') + ') · Velocity Ratio ' + e.snell.velocityRatio + '× · Immersion Soak ' + e.soakMinutes + ' min (' + Math.round(e.waterDecay.fillFraction * 100) + '% capillary fill)',
      '- **J-STD-020F T0->T1 Reflow Delta:** ' + (e.reflowDelta ? e.reflowDelta.summary : 'N/A'),
      '- **A-Scan Gate Polarity:** ' + e.ascan.gateStatus + (e.ascan.phaseInverted ? ' (180° PHASE INVERSION DETECTED)' : ' (In-Phase Positive / Normal)'),
      '- **TM 2030 / J-STD-020 Check:** ' + e.tm2030.summary + ' | ' + e.jstd020.summary,
      '- **Dye Penetrant Confirmation:** ' + e.dyeEval.verdict,
      '- **Overall Disposition:** **' + e.overallVerdict + '**',
      '',
      '## Engineering Guidance',
      e.guidance
    ];
    if (!blind) {
      lines.push('');
      lines.push('## Acoustic & Dye Signatures');
      lines.push('- **A-Scan:** ' + mode.ascanSignature);
      lines.push('- **B-Scan (Q-BAM):** ' + mode.bscanSignature);
      lines.push('- **T-Scan (THRU-Scan):** ' + mode.tscanSignature);
      lines.push('- **Dye Penetrant (365 nm UV / Dye & Pull):** ' + mode.dyeSignature);
      lines.push('- **Root Cause & FA Action:** ' + mode.rootCause + ' | ' + mode.followOnFa);
    }
    return lines.join('\n');
  }

  function buildCsamReportCsv(ev, state) {
    var e = ev || evaluateCsamInspection(state);
    var st = state || {};
    var comm = e.commodity;
    var mode = e.mode;
    var blind = Boolean(st.blindActive);
    var headers = [
      'Commodity', 'Mode', 'RealismTier', 'DetectionMode', 'SurfaceFollower', 'VrmPlane',
      'FocusOffset_mm', 'ReflowDelta_Pct', 'GoverningSpec', 'SpecTier', 'Frequency_MHz', 'RxCenterFreq_MHz',
      'SnellFocusRatio', 'TankSoak_Min', 'ScanSide', 'ScanMode',
      'SpotSize_um', 'Atten_dB', 'GateStatus', 'PhaseInverted', 'ActiveDieDelam_Pct',
      'LeadframeChange_Pct', 'DieAttachTotal_Pct', 'SingleVoid_Pct', 'CornerVoid_Pct',
      'MaxQuadrant_Pct', 'SurfaceBreaking', 'DyeMethod', 'DyeResult', 'Disposition'
    ];
    var row = [
      comm.name,
      blind ? '[Blind Audit Mode]' : mode.name,
      e.realismTier ? e.realismTier.name : 'Production Realistic',
      e.detectionMode || 'phase',
      e.surfaceFollower ? 'YES' : 'NO',
      e.vrmPlane ? e.vrmPlane.id : 'die_face',
      e.focusMetrics ? e.focusMetrics.focusOffsetMm : 0,
      e.reflowDelta ? e.reflowDelta.deltaGrowthPct : 0,
      comm.governingSpec,
      e.specTier,
      e.freqMhz,
      e.spectrum.rxCenterMhz,
      e.snell.velocityRatio,
      e.soakMinutes,
      e.scanSide,
      e.scanMode,
      e.txMetrics.spotSizeUm,
      e.txMetrics.attenDb,
      e.ascan.gateStatus,
      e.ascan.phaseInverted ? 'YES_180_DEG' : 'NO_0_DEG',
      mode.activeDieDelamPct,
      mode.leadframeDelamPct,
      mode.dieAttachTotalPct,
      mode.dieAttachSinglePct,
      mode.dieAttachCornerPct,
      mode.maxQuadrantPct,
      mode.surfaceBreaking ? 'YES' : 'NO',
      mode.dyePenetrantMethod,
      e.dyeEval.outcomeCode,
      e.overallVerdict
    ];
    return headers.map(csvCell).join(',') + '\n' + row.map(csvCell).join(',');
  }

  return {
    CSAM_MATERIALS: CSAM_MATERIALS,
    CSAM_COMMODITIES: CSAM_COMMODITIES,
    CSAM_REALISM_TIERS: CSAM_REALISM_TIERS,
    VRM_DEPTH_PLANES: VRM_DEPTH_PLANES,
    CSAM_DETECTION_MODES: CSAM_DETECTION_MODES,
    BGA_DYE_FRACTURE_TYPES: BGA_DYE_FRACTURE_TYPES,
    CSAM_CONTROL_TOOLTIPS: CSAM_CONTROL_TOOLTIPS,
    CSAM_LAB_PRESETS: CSAM_LAB_PRESETS,
    CSAM_EQUIPMENT_TUTORIALS: CSAM_EQUIPMENT_TUTORIALS,
    CSAM_DYE_WORKFLOW_STEPS: CSAM_DYE_WORKFLOW_STEPS,
    CSAM_DYE_TRUTH_MATRIX: CSAM_DYE_TRUTH_MATRIX,
    CSAM_SPEC_MATRIX: CSAM_SPEC_MATRIX,
    CSAM_ARTIFACTS_GUIDE: CSAM_ARTIFACTS_GUIDE,
    getMaterialById: getMaterialById,
    getCommodityById: getCommodityById,
    getModeById: getModeById,
    getRealismTier: getRealismTier,
    getVrmDepthPlane: getVrmDepthPlane,
    getPolishPlaneStage: getPolishPlaneStage,
    getControlTooltip: getControlTooltip,
    computeReflection: computeReflection,
    computeTransducerMetrics: computeTransducerMetrics,
    computeSnellFocusShift: computeSnellFocusShift,
    computeFocusDefocusMetrics: computeFocusDefocusMetrics,
    computeWaterIngressDecay: computeWaterIngressDecay,
    computeRfSpectrum: computeRfSpectrum,
    quantifyRoiVoidMetrics: quantifyRoiVoidMetrics,
    computeJstd020ReflowDelta: computeJstd020ReflowDelta,
    createDefaultBgaDyeGrid: createDefaultBgaDyeGrid,
    evaluateBgaDyePullGrid: evaluateBgaDyePullGrid,
    synthesizeAScanWaveform: synthesizeAScanWaveform,
    evaluateTm2030Criteria: evaluateTm2030Criteria,
    evaluateJstd020Criteria: evaluateJstd020Criteria,
    evaluateDyePenetrantPlan: evaluateDyePenetrantPlan,
    evaluateCsamInspection: evaluateCsamInspection,
    buildCsamReportMarkdown: buildCsamReportMarkdown,
    buildCsamReportCsv: buildCsamReportCsv
  };
}));
