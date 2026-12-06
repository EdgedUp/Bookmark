/*
 * DLA MilSpec Finder — Pre-Cap Visual Inspection & Wirebond Fundamentals Data & Calculators
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.PrecapFundamentalsData = api;
  }
}(function () {
  'use strict';

  var STANDARDS_OVERVIEW = {
    perryTitle: 'Perry Initiative (1994): Performance Specifications vs. Rigid Test Methods',
    perrySummary: 'Under the Perry Acquisition Reform Initiative, procurement documents transitioned from prescriptive MIL-M/MIL-S specs to flexible Performance Specifications (MIL-PRF) that define what a device must achieve, while invoking standardized MIL-STD Test Methods (TM) for repeatable verification.',
    performanceSpecs: [
      {
        id: 'MIL-PRF-38534',
        fsc: 'FSC 5962',
        scope: 'Hybrid Microcircuits & Multichip Modules (MCMs)',
        classes: 'Class H (Military/Aerospace) & Class K (Space)',
        notes: 'Uses Qualified Manufacturers List (QML) and Quality Management Plan (QMP) per Appendix A; pre-cap inspection invokes MIL-STD-883 TM 2017.'
      },
      {
        id: 'MIL-PRF-38535',
        fsc: 'FSC 5962',
        scope: 'Monolithic Integrated Circuits (Microcircuits)',
        classes: 'QML-Q (Class B/Mil) & QML-V (Class S/Space)',
        notes: 'Defines monolithic wafer fab, assembly, and screening; pre-cap visual inspection invokes MIL-STD-883 TM 2010.'
      },
      {
        id: 'MIL-PRF-19500',
        fsc: 'FSC 5961',
        scope: 'Discrete Semiconductor Devices (MOSFETs, BJTs, RF FETs, Diodes)',
        classes: 'JAN, JANTX, JANTXV, JANS (Space)',
        notes: 'Governs discrete semiconductor qualification and screening; pre-cap visual inspection invokes MIL-STD-750 TM 2069, 2070, 2072, 2073, 2074.'
      }
    ],
    testMethods: [
      {
        id: 'MIL-STD-883',
        scope: 'Test Method Standard — Microcircuits (Monolithic & Hybrid)',
        methods: 'TM 2010 (Monolithic Internal Visual), TM 2017 (Hybrid Internal Visual), TM 2011 (Bond Pull), TM 2023 (NDBP), TM 2019 (Die Shear), TM 2020 (PIND), TM 1014 (Seal), TM 1018 (IGA).'
      },
      {
        id: 'MIL-STD-750',
        scope: 'Test Method Standard — Discrete Semiconductor Devices',
        methods: 'TM 2069 (Power MOSFETs), TM 2070 (Microwave/RF FETs), TM 2072 (Transistors/BJTs), TM 2073 (Diode Bare Die), TM 2074 (Packaged Diodes).'
      }
    ],
    jedecGovernance: 'Industry standardization and test-method harmonization are coordinated with DLA Land and Maritime through JEDEC JC-13 (Government Liaison Committee for Solid State Products), bridging commercial/QML practices with DoD & NASA requirements.',
    instructorNotes: [
      'Emphasize that MIL-PRF documents are "what" performance specs, whereas MIL-STD-883 and MIL-STD-750 are "how" test-method handbooks.',
      'Point out FSC 5962 (Microcircuits: 38534/38535) vs. FSC 5961 (Semiconductors: 19500) — students often confuse which MIL-STD applies to discrete vs. hybrid elements inside a hybrid!',
      'Remind trainees that inside a MIL-PRF-38534 hybrid, active dice are evaluated via TM 2017 referencing TM 2010 (ICs) and MIL-STD-750 (discretes).'
    ]
  };

  var PACKAGING_HIERARCHY = [
    {
      level: 'Level I',
      title: 'Wafer / Bare Die',
      examples: 'Silicon CMOS/BiCMOS ICs, GaAs/GaN MMICs, Bare Diode/FET Dice',
      specs: 'Wafer Lot Acceptance (TM 5007), Element Evaluation (MIL-PRF-38534 App. C.3)',
      focus: 'Metallization, passivation, probe marks, scribe streets, gate/source fingers.'
    },
    {
      level: 'Level II',
      title: 'Component / Package (Pre-Cap Scope)',
      examples: 'Hybrids (MCMs), Monolithic Microcircuits, Discrete Semiconductors',
      specs: 'MIL-PRF-38534 / 38535 / 19500 · MIL-STD-883 (TM 2010/2017) · MIL-STD-750 (TM 2069–2073)',
      focus: 'Die attach fillets, epoxy bleedout, wire/ribbon bonding, passives, FOD, seal ring prior to lid seal.'
    },
    {
      level: 'Level III',
      title: 'Printed Circuit Board / PWB Assembly (CCA)',
      examples: 'Populated Rigid/Flex PWBs, RF Boards, Power Converter Cards',
      specs: 'IPC-A-610 (Class 3 / Space Addendum), J-STD-001ES, IPC-6012',
      focus: 'Solder joints, component placement, conformal coating, board-level cleanliness.'
    },
    {
      level: 'Level IV',
      title: 'Black Box / Line Replaceable Unit (LRU)',
      examples: 'Avionics Chassis, Radar T/R Module Enclosure, Satellite Payload Box',
      specs: 'MIL-STD-810 (Env), MIL-STD-461 (EMI/EMC), Box-level Acceptance',
      focus: 'Chassis integration, harnesses, thermal interfaces, vibration & EMI shielding.'
    },
    {
      level: 'Level V',
      title: 'System Level',
      examples: 'Aircraft, Missile, Spacecraft Bus, Ground Radar Array',
      specs: 'System Integration & Flight Readiness Review (FRR)',
      focus: 'End-to-end mission performance, redundancy, and environmental survivability.'
    }
  ];

  var DEVICE_ARCHITECTURES = [
    {
      id: 'hybrid',
      title: 'Hybrid Microcircuits',
      spec: 'MIL-PRF-38534 · MIL-STD-883 TM 2017',
      construction: 'Hermetic Kovar or ceramic can, 96% Al2O3 or AlN ceramic substrate, thick/thin-film traces, active ICs, tantalum/MLC chip capacitors, chip resistors, and magnetics.',
      bondPractice: 'Mixed Au ball/crescent, Au/Al fine wedge, and Au ribbon bonds interconnecting dice, substrates, and package feedthroughs.',
      instructorNote: 'Class K hybrids require 100% Non-Destructive Bond Pull (TM 2023) and PIND (TM 2020) in addition to TM 2017 pre-cap.'
    },
    {
      id: 'mmic',
      title: 'RF MMIC / Microwave Modules ("MIC" Hybrids)',
      spec: 'MIL-STD-883 TM 2017',
      construction: 'High-frequency GaAs and GaN monolithic microwave ICs (MMICs) on alumina/LTCC/CuW carriers with 50-ohm microstrip lines and tuning stubs.',
      bondPractice: 'Low-inductance flat-loop Au wires, dual/triple parallel bonds, and Au ribbon bonds; pull-test force must be angle-corrected via V1 = V2 sin(theta).',
      instructorNote: 'GaAs is extremely brittle compared to Si; off-center "golf-club" capillary strikes can fracture the underlying GaAs crystal.'
    },
    {
      id: 'monolithic',
      title: 'Monolithic Integrated Circuits',
      spec: 'MIL-PRF-38535 · MIL-STD-883 TM 2010',
      construction: 'Single semiconductor substrate (Si CMOS/BiCMOS) mounted in a hermetic CerFlatpack, DIP, or LCC with ceramic bond shelf.',
      bondPractice: 'Frequently uses Al-1%Si ultrasonic wedge bonding on Al bond pads for monometallic reliability (eliminating Au-Al Kirkendall intermetallics).',
      instructorNote: 'Contrast TM 2010 ultrasonic wedge width (1.2D–3.0D) vs. TM 2017 fine wedge width (1.2D–2.0D).'
    },
    {
      id: 'discrete',
      title: 'Discrete Semiconductors (MIL-STD-750)',
      spec: 'MIL-PRF-19500 · MIL-STD-750 TM 2069 / 2070 / 2072 / 2073',
      construction: 'Power MOSFETs (TM 2069), Discrete Microwave GaAs MESFET/PHEMT (TM 2070), Bipolar NPN Transistors with diffused Guard Rings (TM 2072), and Semiconductor Diodes (TM 2073 — no wirebond criteria).',
      bondPractice: 'Heavy-gage Al wedge (>4 mil) on Power MOSFETs; fine Au/Al on RF/BJT; diodes (TM 2073) have bare-die visual only with no wirebond criteria.',
      instructorNote: 'Watch for TM 2072 critical rule: 10X–50X low-mag rejects CANNOT be overruled by high-mag inspection, and wire exit >10 deg from perpendicular is rejected.'
    }
  ];

  var MIL_PRF_38534_APPENDICES = [
    { code: 'Appendix A', title: 'Quality Management Plan (QMP)', desc: 'Governs QML manufacturer certification, TRB (Technical Review Board) oversight, and statistical process control.' },
    { code: 'Appendix C', title: 'Performance Verification & Screening', desc: 'Defines Element Evaluation (C.3), In-Line Process Controls (C.4), Screening Table C-IX, Group B Wirebond Bake (C.6.4.2.2), and Group C 5-year/periodic Qualification (Table C-Xc).' },
    { code: 'Appendix D', title: 'Non-Hermetic Hybrid Requirements', desc: 'Qualification and moisture/encapsulant controls for non-hermetic (PEM/glob-top) hybrid assemblies.' },
    { code: 'Appendix E', title: 'Design, Construction & Rework/Repair (E.3)', desc: 'Materials, derating, trace spacing, and authorized rework/repair limits (including E.3 rebonding/replacement controls).' },
    { code: 'Appendix F', title: 'Statistical Sampling Plans', desc: 'LTPD and zero-acceptance-number sampling tables (e.g., 22(0), 44(0)) for lot conformance and qualification.' }
  ];

  var TM2011_TABLE_I = [
    { key: 'al_07', alloy: 'Al', diaMil: 0.7, label: '0.0007" Al (18 µm)', preSealGf: 1.5, postSealGf: 1.0 },
    { key: 'au_07', alloy: 'Au', diaMil: 0.7, label: '0.0007" Au (18 µm)', preSealGf: 2.0, postSealGf: 1.5 },
    { key: 'al_10', alloy: 'Al', diaMil: 1.0, label: '0.0010" Al (25 µm)', preSealGf: 2.5, postSealGf: 1.5 },
    { key: 'au_10', alloy: 'Au', diaMil: 1.0, label: '0.0010" Au (25 µm)', preSealGf: 3.0, postSealGf: 2.0 },
    { key: 'al_125', alloy: 'Al', diaMil: 1.25, label: '0.00125" Al (32 µm)', preSealGf: 3.0, postSealGf: 2.0 },
    { key: 'au_125', alloy: 'Au', diaMil: 1.25, label: '0.00125" Au (32 µm)', preSealGf: 4.0, postSealGf: 3.0 },
    { key: 'al_15', alloy: 'Al', diaMil: 1.5, label: '0.0015" Al (38 µm)', preSealGf: 4.0, postSealGf: 2.5 },
    { key: 'au_15', alloy: 'Au', diaMil: 1.5, label: '0.0015" Au (38 µm)', preSealGf: 5.0, postSealGf: 4.0 },
    { key: 'al_20', alloy: 'Al', diaMil: 2.0, label: '0.0020" Al (50 µm)', preSealGf: 6.0, postSealGf: 4.0 },
    { key: 'au_20', alloy: 'Au', diaMil: 2.0, label: '0.0020" Au (50 µm)', preSealGf: 8.0, postSealGf: 6.0 }
  ];

  function getTm2011Wire(key) {
    for (var i = 0; i < TM2011_TABLE_I.length; i += 1) {
      if (TM2011_TABLE_I[i].key === key) return TM2011_TABLE_I[i];
    }
    return TM2011_TABLE_I[3];
  }

  function computeFlatLoopPull(req) {
    var r = req || {};
    var wire = getTm2011Wire(r.wireKey || 'au_10');
    var condition = r.condition === 'postseal' ? 'postseal' : 'preseal';
    var angleDeg = Math.min(90, Math.max(5, Number(r.angleDeg) || 30));
    var v2Gf = condition === 'preseal' ? wire.preSealGf : wire.postSealGf;
    var rad = (angleDeg * Math.PI) / 180;
    var sinTheta = Math.sin(rad);
    var v1Gf = v2Gf * sinTheta;
    var reductionPct = (1 - sinTheta) * 100;
    var warning = angleDeg < 20
      ? 'Very shallow RF/MMIC loop (<20 deg): corrected limit V1 drops by ' + reductionPct.toFixed(0) + '%. Ensure hook placement does not slip toward stitch.'
      : angleDeg < 45
        ? 'Flat-loop RF geometry: apply V1 = V2 * sin(theta) per MIL-STD-883 TM 2011.'
        : 'Standard loop angle (>=45 deg): verify hook clears die edge and adjacent loops.';
    return {
      wire: wire,
      condition: condition,
      v2Gf: v2Gf,
      angleDeg: angleDeg,
      sinTheta: Math.round(sinTheta * 1000) / 1000,
      v1Gf: Math.round(v1Gf * 100) / 100,
      reductionPct: Math.round(reductionPct * 10) / 10,
      warning: warning
    };
  }

  function evaluateBondGeometry(req) {
    var r = req || {};
    var bondType = r.bondType || 'ball_2017';
    var d = Math.max(0.5, Number(r.wireDiaMil) || 1.0);
    var ratio = Number(r.measuredRatio);
    var overlapPct = r.overlapPct !== undefined ? Number(r.overlapPct) : 85;
    var isMonometallic = r.isMonometallic !== false;
    var exitOffsetPct = r.wireExitOffsetPct !== undefined ? Number(r.wireExitOffsetPct) : 10;
    var disturbedPct = r.disturbedPct !== undefined ? Number(r.disturbedPct) : 15;
    var axis = r.axis === 'x' ? 'x' : 'y';
    var specMode = r.specMode || '2017';

    var status = 'accept';
    var clause = 'MIL-STD-883 TM 2017 §3.1.5.1';
    var headline = 'ACCEPTABLE BOND GEOMETRY';
    var details = '';
    var limitsText = '';

    if (bondType === 'ball_2017') {
      if (isNaN(ratio)) ratio = 2.6;
      clause = 'TM 2017 §3.1.5.1.a–d';
      limitsText = 'Ball Dia: > 2.0D (' + (2 * d).toFixed(2) + ' mil) and < 5.0D (' + (5 * d).toFixed(2) + ' mil) · Nominal 2.0–3.0D';
      if (ratio <= 2.0) {
        status = 'reject';
        headline = 'REJECT — Undersized Au Ball (<= 2.0D)';
        details = 'Measured ' + ratio.toFixed(2) + 'D (' + (ratio * d).toFixed(2) + ' mil) fails TM 2017 §3.1.5.1.a (> 2.0D required). Insufficient weld area / cold bond risk.';
      } else if (ratio >= 5.0) {
        status = 'reject';
        headline = 'REJECT — Over-Squashed Au Ball (>= 5.0D)';
        details = 'Measured ' + ratio.toFixed(2) + 'D (' + (ratio * d).toFixed(2) + ' mil) violates TM 2017 §3.1.5.1.a (< 5.0D). High risk of SiO2 cratering and pad-edge bridging.';
      } else if (exitOffsetPct > 45) {
        status = 'reject';
        headline = 'REJECT — Off-Center Wire Exit ("Golf Club")';
        details = 'Wire exit protrudes outside ball periphery (§3.1.5.1.b). Ceramic capillary tip likely struck adjacent pad/passivation causing latent die crack.';
      } else if (disturbedPct > 50) {
        status = 'reject';
        headline = 'REJECT — > 50% Disturbed Pad Metal';
        details = disturbedPct + '% of ball sits on disturbed metallization (§3.1.5.1.d).';
      } else if (ratio > 3.5 || exitOffsetPct > 30 || disturbedPct > 30) {
        status = 'marginal';
        headline = 'MARGINAL / WATCH — Fine-Pitch & Process Drift Check';
        details = 'Within 2.0D–5.0D spec envelope, but >3.5D squash (or elevated exit/disturbed metal) narrows fine-pitch bottleneck clearance and warrants parameter review.';
      } else {
        status = 'accept';
        headline = 'ACCEPT — Nominal Thermosonic Au Ball';
        details = 'Ball diameter ' + ratio.toFixed(2) + 'D (' + (ratio * d).toFixed(2) + ' mil), centered wire exit, and clean pad placement satisfy TM 2017 §3.1.5.1.';
      }
    } else if (bondType === 'crescent_2017') {
      if (isNaN(ratio)) ratio = 2.2;
      clause = 'TM 2017 Fig. 2017-16b';
      limitsText = 'Crescent Width: 1.2D (' + (1.2 * d).toFixed(2) + ' mil) < W < 5.0D (' + (5 * d).toFixed(2) + ' mil) · Ignore tool mark';
      if (ratio <= 1.2 || ratio >= 5.0) {
        status = 'reject';
        headline = ratio <= 1.2 ? 'REJECT — Under-Deformed Crescent (<= 1.2D)' : 'REJECT — Over-Squashed Crescent (>= 5.0D)';
        details = 'Width ' + ratio.toFixed(2) + 'D falls outside TM 2017 Fig. 2017-16b (1.2D < W < 5.0D).';
      } else if (axis === 'x') {
        status = 'marginal';
        headline = 'MARGINAL / RISK — X-Axis (3-to-9) Ultrasonic Skid';
        details = 'Width ' + ratio.toFixed(2) + 'D is geometrically in-spec, but X-axis (3-to-9) bonding perpendicular to ultrasonics causes skewed/skidded crescents and lower pull strength vs. Y-axis (6-to-12).';
      } else {
        status = 'accept';
        headline = 'ACCEPT — Y-Axis (6-to-12) Tailless Crescent';
        details = 'Width ' + ratio.toFixed(2) + 'D (' + (ratio * d).toFixed(2) + ' mil) aligned along ultrasonic Y-axis (6-to-12) maximizes pull strength.';
      }
    } else if (bondType === 'compound_2017') {
      clause = 'TM 2017 §3.1.5.4 & Fig. 2017-17a';
      limitsText = 'Monometallic ONLY · Second bond contact >= 75% of original bottom bond';
      if (!isMonometallic) {
        status = 'reject';
        headline = 'REJECT — Bimetallic Compound Bond Prohibited';
        details = 'Compound/security bonds (Ball-on-Ball, Ball-on-Crescent, COB/SSOB) must be monometallic (no Au ball on Al wedge) per TM 2017 §3.1.5.4.';
      } else if (overlapPct < 75) {
        status = 'reject';
        headline = 'REJECT — Compound Overlap < 75% (' + overlapPct + '%)';
        details = 'Second reinforcement bond covers only ' + overlapPct + '% of original bottom bond (< 75% minimum per TM 2017 §3.1.5.4).';
      } else if (overlapPct < 82) {
        status = 'marginal';
        headline = 'MARGINAL — Borderline Compound Overlap (' + overlapPct + '%)';
        details = 'Meets >=75% minimum, but close to misalignment threshold; verify no underlying stitch lift.';
      } else {
        status = 'accept';
        headline = 'ACCEPT — Monometallic Compound / Security Bond (' + overlapPct + '%)';
        details = 'Monometallic bond with ' + overlapPct + '% overlap (>= 75% required) satisfies TM 2017 §3.1.5.4 & Fig. 2017-17a.';
      }
    } else if (bondType === 'fine_wedge') {
      if (isNaN(ratio)) ratio = 1.4;
      var is2010 = specMode === '2010_us' || specMode === '2010_ts';
      var minW = specMode === '2010_ts' ? 1.5 : 1.2;
      var maxW = is2010 ? 3.0 : 2.0;
      clause = is2010 ? 'TM 2010 §3.3.3' : 'TM 2017 §3.1.5.3.a & §3.1.5.8.h/o';
      limitsText = is2010
        ? ('TM 2010 Wedge: ' + minW.toFixed(1) + 'D–3.0D (' + (minW * d).toFixed(2) + '–' + (3 * d).toFixed(2) + ' mil)')
        : ('TM 2017 Fine Wedge (<=4 mil): 1.2D < W < 2.0D (' + (1.2 * d).toFixed(2) + '–' + (2 * d).toFixed(2) + ' mil) · Nominal 1.2–1.5D');
      if (ratio <= minW || ratio >= maxW) {
        status = 'reject';
        headline = ratio <= minW ? ('REJECT — Under-Bonded Wedge (<= ' + minW + 'D)') : ('REJECT — Over-Squashed Wedge (>= ' + maxW + 'D)');
        details = 'Measured ' + ratio.toFixed(2) + 'D violates ' + clause + '. Excessive squash is a primary indicator of cracked/lifted heels (inspect > 60X per §3.1.5.8.o).';
      } else if (!is2010 && ratio > 1.65) {
        status = 'marginal';
        headline = 'MARGINAL — Elevated Wedge Deformation (' + ratio.toFixed(2) + 'D)';
        details = 'Exceeds nominal 1.2–1.5D; inspect heel at > 60X for hairline heel cracks (§3.1.5.8.o) and verify tails are < 2D (§3.1.5.8.h).';
      } else {
        status = 'accept';
        headline = 'ACCEPT — Fine-Wire Wedge Bond (' + ratio.toFixed(2) + 'D)';
        details = 'Clear tool impression within ' + limitsText + '. Note: MIL-STD-883 has no rule requiring the wedge heel to be fully on the pad.';
      }
    } else if (bondType === 'heavy_wedge') {
      if (isNaN(ratio)) ratio = 1.35;
      clause = 'TM 2017 Heavy Gage Al (> 4 mil)';
      limitsText = 'Width: 1.0D–2.0D (' + d.toFixed(2) + '–' + (2 * d).toFixed(2) + ' mil) · Length >= 0.5D · V-groove tool mark';
      if (ratio < 1.0 || ratio > 2.0) {
        status = 'reject';
        headline = ratio < 1.0 ? 'REJECT — Unformed Heavy Al Wedge (< 1.0D)' : 'REJECT — Over-Bonded "Dog Ears" (> 2.0D)';
        details = 'Heavy Al wire (' + d.toFixed(1) + ' mil) at ' + ratio.toFixed(2) + 'D exhibits extreme deformation ("Dog Ears"), weak heels, die cratering risk, and Al tool buildup.';
      } else if (ratio > 1.75) {
        status = 'marginal';
        headline = 'MARGINAL — Emerging "Dog Ears" (' + ratio.toFixed(2) + 'D)';
        details = 'Approaching 2.0D limit; ultrasonic power/force is excessive and degrades heel fatigue strength despite passing nominal width.';
      } else {
        status = 'accept';
        headline = 'ACCEPT — Ideal V-Groove Heavy Al Bond (' + ratio.toFixed(2) + 'D)';
        details = 'Low deformation, undisturbed top wire surface, and nick-free heel within 1.0D–2.0D.';
      }
    } else if (bondType === 'probe_disturbed') {
      clause = 'TM 2010 §3.1.1.1.h & TM 2017 §3.1.5.1.d';
      limitsText = 'TM 2010: >= 75% unglassivated pad undisturbed · TM 2017: <= 50% disturbed metal under ball';
      var undisturbedPct = Math.max(0, 100 - disturbedPct);
      if (undisturbedPct < 75 && specMode === '2010_probe') {
        status = 'reject';
        headline = 'REJECT — Excessive Probe Mark (< 75% Undisturbed)';
        details = 'Only ' + undisturbedPct.toFixed(0) + '% undisturbed unglassivated pad metal remains with exposed underlying passivation/substrate (TM 2010 §3.1.1.1.h).';
      } else if (disturbedPct > 50) {
        status = 'reject';
        headline = 'REJECT — Ball on > 50% Disturbed Metal';
        details = disturbedPct + '% of bond sits on disturbed metallization exposing underlying oxide/substrate (TM 2017 §3.1.5.1.d).';
      } else if (disturbedPct > 25) {
        status = 'marginal';
        headline = 'MARGINAL — Moderate Probe/Disturbed Metal (' + disturbedPct + '%)';
        details = 'Acceptable under TM 2017 (<= 50%), but watch TM 2010 §3.1.1.1.h (requires >= 75% undisturbed pad metal if underlying material is exposed).';
      } else {
        status = 'accept';
        headline = 'ACCEPT — Clean Pad Metallization (' + undisturbedPct.toFixed(0) + '% Undisturbed)';
        details = 'Satisfies both TM 2010 §3.1.1.1.h and TM 2017 §3.1.5.1.d.';
      }
    }

    return {
      status: status,
      clause: clause,
      headline: headline,
      details: details,
      limitsText: limitsText,
      wireDiaMil: d,
      measuredRatio: isNaN(ratio) ? 0 : ratio
    };
  }

  var SPEC_COMPARISON_MATRIX = [
    {
      topic: 'Governing Scope & Commodity',
      tags: ['scope', 'commodity'],
      tm2017: 'Hybrid / MCM / RF MMIC (MIL-PRF-38534 Class H & K)',
      tm2010: 'Monolithic Microcircuits (MIL-PRF-38535 Cond A / B)',
      tm2069: 'Discrete Power MOSFETs (MIL-STD-750 / MIL-PRF-19500)',
      tm2070: 'Discrete Microwave GaAs MESFET / PHEMT (MIL-STD-750)',
      tm2072: 'Discrete Bipolar / FET Transistors with Guard Rings (MIL-STD-750)'
    },
    {
      topic: 'Magnification & Override Rules',
      tags: ['magnification', 'override'],
      tm2017: '10X–60X stereo zoom pre-cap (element eval up to 1000X; >60X for heel cracks)',
      tm2010: 'Low 30X–60X + High 100X–200X (Cond A) / 75X–150X (Cond B)',
      tm2069: '30X–100X magnification range',
      tm2070: 'Low/High power per element & microwave geometry',
      tm2072: '10X–50X low mag; CRITICAL: high-mag CANNOT overrule low-mag rejects'
    },
    {
      topic: 'Au Ball Squash & Wire Exit',
      tags: ['ball', 'squash', 'exit'],
      tm2017: '> 2.0D and < 5.0D (nominal 2–3D); wire exit inside ball periphery (no golf club)',
      tm2010: '2.0D–5.0D (Cond A) / 2.0D–6.0D (Cond B); centered exit inside pad',
      tm2069: 'Max 3.0X wire diameter squash limit',
      tm2070: 'Wire/ball footprint within active RF pad; no bridging scratched metal runs',
      tm2072: 'Ball/wedge within bonding island; reject wire exit > 10 deg from perpendicular'
    },
    {
      topic: 'Wedge Width & Heavy Wire',
      tags: ['wedge', 'heavy'],
      tm2017: 'Fine (<=4 mil): 1.2D < W < 2.0D (no heel-on-pad rule). Heavy (>4 mil): 1.0D–2.0D, L >= 0.5D',
      tm2010: 'Ultrasonic wedge: 1.2D–3.0D; Thermosonic wedge: 1.5D–3.0D',
      tm2069: 'Max 3.0X squash (heavy Al source/gate wires common)',
      tm2070: 'No lifted bonds; controlled footprint on sub-100um microwave pads',
      tm2072: 'Consistent tool mark; no cracked/lifted heels'
    },
    {
      topic: 'Rebonding & Compound Bonds',
      tags: ['rebond', 'compound'],
      tm2017: 'Compound/Security (§3.1.5.4): monometallic only, >=75% overlap on original bond',
      tm2010: 'Cond A: ZERO rebonds on die; Cond B: max 1 on clean pad area',
      tm2069: 'NO rebonding permitted',
      tm2070: 'Rebonding allowed on >=50% undisturbed metal, max 10% of total device bonds',
      tm2072: 'Restricted per device spec; never over lifted/cratered pad'
    },
    {
      topic: 'Epoxy / Eutectic / Die-Mount Clearance',
      tags: ['epoxy', 'eutectic', 'clearance'],
      tm2017: '5-mil (0.13 mm) epoxy/resin clearance from wirebond landing sites',
      tm2010: 'Para. 3.2.1.4.h: Reject > 25% of bond on die-mount material',
      tm2069: 'Allows partial bond on eutectic melt; REJECT if < 50% eutectic-free',
      tm2070: 'No solder/eutectic encroaching onto active RF gate/drain fingers',
      tm2072: 'Clean eutectic fillet; no solder/bleedout bridging guard rings'
    },
    {
      topic: 'Looping, Tail & Probe / Disturbed Metal',
      tags: ['loop', 'probe', 'tail'],
      tm2017: 'Tail ~2D (§3.1.5.8.h); >50% disturbed metal under ball is reject (§3.1.5.1.d)',
      tm2010: 'Tail <=2D (Cond A); <75% undisturbed probe mark exposing substrate is reject (§3.1.1.1.h)',
      tm2069: 'Heavy Al loop clearance over gate runner & die edge',
      tm2070: 'Flat-loop RF geometry; no bridging scratched metal runs',
      tm2072: 'Loop radius r >= 5 mil (0.13 mm); reject no arc/stress relief or exit > 10 deg'
    }
  ];

  var PROCESS_FLOW_STAGES = [
    {
      num: 1,
      id: 'vendor_parts',
      title: 'Vendor Parts & Material Receipt',
      spec: 'MIL-PRF-38534 §3.3',
      detail: 'Bare active dice (ICs, MOSFETs, GaAs MMICs), passive chips, ceramic substrates, Kovar packages, and Au/Al bonding wire arrive with lot traceability and C-of-C.'
    },
    {
      num: 2,
      id: 'incoming_eval',
      title: 'Incoming Visual (up to 1000X) & Element Evaluation',
      spec: 'MIL-PRF-38534 App. C.3',
      detail: '100% incoming visual inspection up to 1000X on bare dice/elements plus destructive/electrical Element Evaluation (wire bondability, die shear, SEM metallization) per Appendix C.3.'
    },
    {
      num: 3,
      id: 'storage_kit',
      title: 'Dry N2 Storage & Lot Kitting',
      spec: 'ESD / MSL Control',
      detail: 'Inspected dice and substrates stored in dry nitrogen cabinets (<10% RH) and kitted in ESD-safe waffle packs/gel-paks with traveler documentation.'
    },
    {
      num: 4,
      id: 'assembly',
      title: 'Assembly (Die Attach, Wire/Ribbon Bond, Trim, Clean)',
      spec: 'App. E & §C.4 In-Line',
      detail: 'Eutectic or conductive Ag-epoxy die attach, cure, thermosonic/ultrasonic wire & ribbon bonding (with 4-hr TM 2011 pull checks), laser resistor trimming, and plasma/solvent cleaning.'
    },
    {
      num: 5,
      id: 'precap',
      title: 'Pre-Cap Visual Inspection (10X–60X Stereo Zoom)',
      spec: 'MIL-STD-883 TM 2017',
      detail: 'Critical 100% pre-seal gate using 10X–60X stereo zoom (plus >60X for heel cracks). Verifies bonds, fillets, 5-mil epoxy clearance, passives, seal ring, and zero FOD before lid seal.'
    },
    {
      num: 6,
      id: 'post_precap',
      title: 'Post Pre-Cap (Preseal Burn-In, Seal, Screening)',
      spec: 'Table C-IX',
      detail: 'Preseal burn-in (optional/Class K), vacuum bake & hermetic seam/weld seal, followed by 100% Table C-IX environmental, NDBP (Class K), PIND, electrical, and burn-in screening.'
    },
    {
      num: 7,
      id: 'ext_visual',
      title: 'External Visual Inspection (1X–10X)',
      spec: 'MIL-STD-883 TM 2009',
      detail: '1X–10X inspection of external package body, lid seal integrity, lead finish/coplanarity, glass-to-metal seals, and part marking legibility.'
    },
    {
      num: 8,
      id: 'pack_ship',
      title: 'Final QCI Sign-Off, Pack & Ship',
      spec: 'App. C / F',
      detail: 'Lot traveler review, Group B/C qualification compliance verification, ESD/moisture barrier packaging, and shipment.'
    }
  ];

  var SCREENING_TABLE_CIX = [
    { step: '1. Preseal Burn-In', tm: 'TM 1030', classH: 'Optional', classK: 'Optional / Per QMP', critical: false },
    { step: '2. Non-Destructive Bond Pull (NDBP)', tm: 'TM 2023', classH: 'Not Required', classK: 'MANDATORY 100% of Wires', critical: true },
    { step: '3. Internal Visual (Pre-Cap)', tm: 'TM 2017', classH: '100% Required', classK: '100% Required', critical: true },
    { step: '4. Temperature Cycling', tm: 'TM 1010 Cond C', classH: '100% (10 cycles -65/+150°C)', classK: '100% (10+ cycles)', critical: false },
    { step: '5. Mechanical Shock / Constant Accel', tm: 'TM 2002 / 2001', classH: '100% (Cond E / Y1)', classK: '100% (Y1/Y2 as req)', critical: false },
    { step: '6. Particle Impact Noise Detection (PIND)', tm: 'TM 2020 Cond A', classH: 'Per QMP / Customer', classK: 'MANDATORY 100% Screening', critical: true },
    { step: '7. Interim & Final Electrical Tests', tm: 'Device Spec', classH: '100% (+25°C, min/max)', classK: '100% (+25°C, min/max, PDA)', critical: false },
    { step: '8. Burn-In', tm: 'TM 1015', classH: '100% (160 hrs @ +125°C)', classK: '100% (240 hrs @ +125°C + PDA)', critical: true },
    { step: '9. Fine & Gross Hermetic Seal', tm: 'TM 1014', classH: '100% He Fine + Gross', classK: '100% He Fine + Gross', critical: false },
    { step: '10. Radiographic (X-Ray)', tm: 'TM 2012', classH: 'Optional / Sample', classK: 'MANDATORY 100% (2+ views)', critical: true },
    { step: '11. External Visual', tm: 'TM 2009', classH: '100% (1X–10X)', classK: '100% (1X–10X)', critical: false }
  ];

  var PROCESS_CONTROLS_AND_QUAL = {
    inlineControls: {
      title: 'In-Line Process Controls (MIL-PRF-38534 §C.4 & TM 2011)',
      triggers: [
        'Start of shift / machine startup',
        'Every 4 hours during continuous production',
        'After any operator, part/lot, parameter, wire spool, or device/package change'
      ],
      sampleRule: 'Destructive wire pull of 10–15 wires from 3 devices or a qualified process-monitor coupon, verifying all pulls exceed TM 2011 Table I minimums (with V1 = V2 sin(theta) applied to flat loops) and exhibit zero bond-lift failures (Code 4).'
    },
    groupB: {
      title: 'Group B Wirebond Evaluation (§C.6.4.2.2 — "Purple Plague" Bake)',
      bake: '+300°C for 1 hour minimum (in air or inert atmosphere) on 2 devices or coupons.',
      samples: 'Class H: 22(0) wires · Class K: 44(0) wires sampled across specified die pad and package lead/substrate locations.',
      purpose: 'Accelerates Au-Al Kirkendall intermetallic growth ("Purple Plague" — AuAl2) to expose contaminated pads, weak welds, or voiding prior to shipment.'
    },
    ballShear: {
      title: 'Ball Bond Shear Testing (ASTM F 1269-89 / JESD22-B116)',
      whyUsed: 'Wire pull testing loads the wire neck and loop geometry, which can pass even when only the outer perimeter of a ball is welded. Ball shear pushes laterally at the pad interface to directly measure faying-surface (underside) attachment strength.',
      milStatus: 'Not mandated in MIL-STD-883, but widely adopted in QML/commercial SPC and Element Evaluation to prevent cratering and cold-ball escapes.'
    },
    groupC: {
      title: 'Group C Hybrid Qualification (Table C-Xc — 5-Year & Periodic Inspection)',
      subgroups: [
        'Subgroup 1: Environmental stress (Temp Cycle, Mech Shock, Moisture/Seal)',
        'Subgroup 2: 1000-hour Steady-State Life Test at +125°C',
        'Subgroup 3: Internal Gas Analysis / Water-Vapor Content (TM 1018 — <= 5000 ppmv H2O)',
        'Subgroup 4: Internal Visual (TM 2017), Wire Bond Strength (TM 2011), & Element Shear (TM 2019 / 2027)',
        'Subgroup 5: Electrostatic Discharge (ESD) Sensitivity Classification (TM 3015)'
      ]
    },
    commercialAndImc: {
      title: 'Commercial High-Volume vs. Military Evaluation & IMC Analysis',
      comparison: 'Military/Space relies on 100% manual pre-cap visual (TM 2017/2010), 100% NDBP (Class K), and lot-based Group B/C destructs. Commercial high-volume (AEC-Q100 / JEDEC) relies on Design of Experiments (DOEs), automated optical inspection (AOI), real-time Statistical Process Control (SPC), and destructive ball shear / IMC audits.',
      imcMethods: [
        'Au-on-Al IMC Analysis: KOH-etching dissolves the un-reacted Al pad under Au balls so inspectors can inspect the underside intermetallic footprint, targeting >= 80% IMC coverage via digital pixel counting.',
        'Cu Wire IMC Analysis: Because as-bonded Cu-Al IMC is ultra-thin, coupons undergo a controlled "bake-to-grow" thermal exposure before etching/cross-sectioning to verify uniform interfacial coverage.'
      ]
    }
  };

  var INSPECTOR_SCENARIOS = [
    {
      id: 'sc_golf_club',
      title: 'Off-Center Ball Exit ("Golf Club") on GaAs MMIC',
      commodity: 'RF MMIC (TM 2017)',
      clause: 'TM 2017 §3.1.5.1.b',
      mag: '60X',
      svgType: 'golf_club',
      verdict: 'reject',
      verdictLabel: 'REJECT',
      prompt: 'A 1.0-mil Au ball bond measures 2.6 mil diameter (2.6D), but the wire exits near the edge and extends past the ball periphery like a golf club.',
      rationale: 'Even though ball squash (2.6D) is nominal, TM 2017 §3.1.5.1.b requires the wire exit to be completely within the ball periphery.',
      rootCause: 'Capillary misalignment / off-center impact; the ceramic capillary tip likely struck the brittle GaAs die edge or passivation.',
      instructorCue: 'Ask trainees: "The ball diameter is 2.6D — why is this still a hard reject?" Highlight ceramic tip cratering on GaAs.'
    },
    {
      id: 'sc_undersized_ball',
      title: 'Undersized Au Ball Bond (1.7D)',
      commodity: 'Hybrid MCM (TM 2017)',
      clause: 'TM 2017 §3.1.5.1.a',
      mag: '50X',
      svgType: 'undersized_ball',
      verdict: 'reject',
      verdictLabel: 'REJECT',
      prompt: 'A 1.0-mil Au ball bond on an Al pad measures 1.7 mil in diameter with minimal deformation and a tall neck.',
      rationale: 'TM 2017 §3.1.5.1.a requires ball diameter > 2.0D and < 5.0D. At 1.7D, weld contact area is insufficient.',
      rootCause: 'Low ultrasonic power, insufficient bond force, short bond time, or contaminated Al pad.',
      instructorCue: 'Note that < 2.0D balls often pass pull tests initially if the neck is strong, but fail ball shear (ASTM F 1269-89).'
    },
    {
      id: 'sc_xaxis_crescent',
      title: 'X-Axis (3-to-9) Skidded Gold Crescent',
      commodity: 'Hybrid Ceramic Substrate (TM 2017)',
      clause: 'TM 2017 Fig. 2017-16b',
      mag: '45X',
      svgType: 'xaxis_crescent',
      verdict: 'marginal',
      verdictLabel: 'MARGINAL / PROCESS WATCH',
      prompt: 'A tailless gold crescent measures 2.4D wide (within 1.2D–5.0D), but shows lateral skidding because it was bonded along the X-axis (3-to-9).',
      rationale: 'Width (2.4D) meets Fig. 2017-16b (1.2D < W < 5.0D), so it is not an automatic visual reject unless lifted/torn, but X-axis ultrasonic scrubbing yields lower pull strength than Y-axis (6-to-12).',
      rootCause: 'Substrate trace orientation forced 3-to-9 bonding perpendicular to transducer ultrasonic vibration.',
      instructorCue: 'Use this to teach why process engineers rotate fixtures or program Y-axis (6-to-12) preference whenever possible.'
    },
    {
      id: 'sc_compound_ok',
      title: 'Monometallic Ball-on-Crescent Security Bond (82% Overlap)',
      commodity: 'Hybrid MCM (TM 2017)',
      clause: 'TM 2017 §3.1.5.4 & Fig. 2017-17a',
      mag: '50X',
      svgType: 'compound_ok',
      verdict: 'accept',
      verdictLabel: 'ACCEPT',
      prompt: 'A gold ball security bond is placed on top of a gold crescent stitch on a ceramic substrate pad, covering 82% of the original crescent area.',
      rationale: 'Compound/reinforcement bonds are permitted under TM 2017 §3.1.5.4 when monometallic (Au on Au) and second bond contact area is >= 75% of the bottom bond.',
      rootCause: 'Intentional security/tack reinforcement for high-vibration or marginal substrate metallization.',
      instructorCue: 'Contrast this with TM 2010 Cond A (monolithic), where die-pad rebonding is prohibited.'
    },
    {
      id: 'sc_compound_bimetallic',
      title: 'Au Security Ball Placed on Al Wedge (or < 75% Overlap)',
      commodity: 'Hybrid MCM (TM 2017)',
      clause: 'TM 2017 §3.1.5.4',
      mag: '50X',
      svgType: 'compound_reject',
      verdict: 'reject',
      verdictLabel: 'REJECT',
      prompt: 'An operator placed a gold ball reinforcement bond over an aluminum wedge stitch with ~60% overlap.',
      rationale: 'Violates both TM 2017 §3.1.5.4 rules: compound bonds MUST be monometallic (no Au ball on Al wedge) AND overlap must be >= 75%.',
      rootCause: 'Unauthorized rework/reinforcement mixing incompatible wire metallurgies (Kirkendall voiding hazard).',
      instructorCue: 'Double violation: bimetallic Au/Al interface + < 75% contact area.'
    },
    {
      id: 'sc_wedge_heel_offpad',
      title: 'Fine Al Wedge Heel Overhanging Pad Edge (1.4D Width)',
      commodity: 'Monolithic / Hybrid (TM 2017)',
      clause: 'TM 2017 §3.1.5.3.a',
      mag: '60X',
      svgType: 'wedge_heel_offpad',
      verdict: 'accept',
      verdictLabel: 'ACCEPT',
      prompt: 'A 1.0-mil Al wedge bond has a clean tool impression, 1.4D width (within 1.2D–2.0D), and the bonded area is on the pad, though the heel slightly overhangs the pad edge.',
      rationale: 'ACCEPT: MIL-STD-883 has NO rule requiring the wedge heel to be fully inside the bond pad, provided the weld area meets criteria and the heel does not short adjacent metal.',
      rootCause: 'Normal wedge footprint geometry on compact bond pads.',
      instructorCue: 'Classic inspector myth-buster! Many new inspectors falsely reject heels overhanging the pad edge.'
    },
    {
      id: 'sc_wedge_heel_crack',
      title: 'Over-Squashed Fine Wedge with Cracked Heel (> 60X)',
      commodity: 'Hybrid / Monolithic (TM 2017)',
      clause: 'TM 2017 §3.1.5.8.o',
      mag: '80X (> 60X)',
      svgType: 'wedge_heel_crack',
      verdict: 'reject',
      verdictLabel: 'REJECT',
      prompt: 'At 40X the 1.0-mil wedge looks wide (2.1D); zooming to 80X reveals a dark transverse tear across the wedge heel.',
      rationale: 'Width >= 2.0D fails §3.1.5.3.a, and the cracked/lifted heel violates §3.1.5.8.o. Excessive squash is the primary visual cue requiring > 60X verification.',
      rootCause: 'Excessive ultrasonic power/force or worn wedge tool with sharp heel radius.',
      instructorCue: 'Highlight why 30X–60X stereo zoom alone often misses hairline heel cracks!'
    },
    {
      id: 'sc_wedge_tail',
      title: 'Excessive Wedge Tail (~2.4D)',
      commodity: 'Hybrid / Monolithic (TM 2017)',
      clause: 'TM 2017 §3.1.5.8.h',
      mag: '50X',
      svgType: 'wedge_tail',
      verdict: 'reject',
      verdictLabel: 'REJECT',
      prompt: 'A 1.0-mil wedge stitch exhibits an inconsistent tail protruding 2.4 mil (~2.4D) behind the bond toward an adjacent trace.',
      rationale: 'Excessive/inconsistent tails (~2X wire diameter or greater) indicate clamp/tear process drift and create PIND/shorting hazards per §3.1.5.8.h.',
      rootCause: 'Maladjusted wire clamp timing or dull tear motion on the bonder.',
      instructorCue: 'Point out that tails can break off during TM 2020 PIND or mechanical shock.'
    },
    {
      id: 'sc_heavy_dog_ears',
      title: 'Heavy-Gage Al Wire (> 4 mil) Over-Bonded "Dog Ears"',
      commodity: 'Power Hybrid / MOSFET (TM 2017)',
      clause: 'TM 2017 Heavy Gage Al',
      mag: '30X',
      svgType: 'dog_ears',
      verdict: 'reject',
      verdictLabel: 'REJECT',
      prompt: 'An 8-mil Al power wire shows severe side-extruded "dog ears" measuring 2.2D wide (17.6 mil), deep tool marks, and Al buildup.',
      rationale: 'Heavy Al (> 4 mil) requires 1.0D–2.0D width and L >= 0.5D. At 2.2D with "dog ears", the heel is severely weakened and risks Si cratering.',
      rootCause: 'Excessive ultrasonic power/force causing Al tool buildup and over-deformation.',
      instructorCue: 'Contrast this with the ideal V-groove bond (low deformation, undisturbed wire top, nick-free heel).'
    },
    {
      id: 'sc_disturbed_metal',
      title: 'Au Ball Placed on > 50% Disturbed Pad Metal',
      commodity: 'Monolithic / Hybrid (TM 2010 / 2017)',
      clause: 'TM 2017 §3.1.5.1.d · TM 2010 §3.1.1.1.h',
      mag: '100X',
      svgType: 'disturbed_metal',
      verdict: 'reject',
      verdictLabel: 'REJECT',
      prompt: 'Heavy wafer-probe scrubbing tore away > 55% of the Al pad metallization, exposing underlying SiO2 passivation directly under the Au ball.',
      rationale: 'Rejects under both TM 2017 §3.1.5.1.d (> 50% ball on disturbed metal) and TM 2010 §3.1.1.1.h (< 75% undisturbed unglassivated pad metal).',
      rootCause: 'Excessive wafer-probe overdrive/scrub force before die assembly.',
      instructorCue: 'Remind trainees: probe marks alone are acceptable ONLY if underlying passivation is not exposed and >= 75% pad metal remains undisturbed.'
    },
    {
      id: 'sc_2069_eutectic',
      title: 'Power MOSFET Partial Bond on Eutectic Melt (65% Eutectic-Free)',
      commodity: 'Discrete Power MOSFET (TM 2069)',
      clause: 'MIL-STD-750 TM 2069 vs. TM 2017',
      mag: '50X',
      svgType: 'eutectic_melt',
      verdict: 'accept',
      verdictLabel: 'ACCEPT (UNDER TM 2069)',
      prompt: 'On a discrete Power MOSFET, eutectic die-attach melt crept onto 35% of a source bond pad edge; 65% of the bond sits on eutectic-free Al.',
      rationale: 'ACCEPT under TM 2069: TM 2069 allows partial bond on eutectic melt as long as >= 50% is eutectic-free. (Note: Under TM 2017, epoxy/resin requires 5-mil clearance).',
      rootCause: 'Au-Si eutectic preform flow during die attach.',
      instructorCue: 'Great cross-spec question! Ask how the verdict changes if this were epoxy bleedout in a TM 2017 hybrid (5-mil rule).'
    },
    {
      id: 'sc_2072_exit_angle',
      title: 'Bipolar NPN Wire Exit > 10° & Sharp Loop (< 5 mil Radius)',
      commodity: 'Discrete Bipolar NPN (TM 2072)',
      clause: 'MIL-STD-750 TM 2072',
      mag: '30X',
      svgType: 'tm2072_loop',
      verdict: 'reject',
      verdictLabel: 'REJECT',
      prompt: 'Low-power (30X) inspection of a discrete NPN transistor shows a wire exiting at 14 deg from perpendicular with a tight 3-mil loop radius and no stress-relief arc.',
      rationale: 'TM 2072 requires looping radius r >= 5 mil (0.13 mm), a proper stress-relief arc, and rejects wire exit > 10 deg from perpendicular. Low-mag rejects cannot be overruled by high mag.',
      rootCause: 'Improper capillary loop trajectory / missing reverse-motion kink.',
      instructorCue: 'Highlight TM 2072 golden rule: High-mag CANNOT overrule a 10X–50X low-mag reject!'
    }
  ];

  var MIL_CLAUSE_GLOSSARY = {
    'TM 2017 §3.1.5.1.a': 'Au Ball Squash: > 2.0D and < 5.0D (nominal 2–3D; tighter on fine-pitch bottleneck capillaries).',
    'TM 2017 §3.1.5.1.b': 'Wire Exit: Must be completely within the ball periphery (rejects "golf club" off-center strikes).',
    'TM 2017 §3.1.5.1.c': 'Pad Placement: Wire center exit must be within bond pad periphery; no bridging.',
    'TM 2017 §3.1.5.1.d': 'Disturbed Metal: Reject ball bonds placed on > 50% disturbed pad metallization.',
    'TM 2017 Fig. 2017-16b': 'Au Crescent / Tailless Bond: Width 1.2D < W < 5.0D (ignore tool mark); Y-axis (6-to-12) preferred.',
    'TM 2017 §3.1.5.4': 'Compound/Security Bonds: Must be monometallic; second bond contact >= 75% of original bottom bond.',
    'TM 2017 §3.1.5.3.a': 'Fine Wedge (<= 4 mil): Width 1.2D < W < 2.0D, clear tool mark, nominal 1.2–1.5D; no heel-on-pad rule.',
    'TM 2017 §3.1.5.8.h': 'Wedge Tails: Inconsistent/excessive tails (~2X wire diameter) rejected as process drift & shorting hazard.',
    'TM 2017 §3.1.5.8.o': 'Cracked/Lifted Heels: Caused by excess power/force; often requires > 60X mag to detect.',
    'TM 2010 §3.1.1.1.h': 'Probe Marks: Reject if exposing underlying passivation/substrate and leaving < 75% undisturbed metallization.',
    'TM 2010 §3.2.1.4.h': 'Die-Mount Material: Reject > 25% of bond placed on die-mount material.',
    'TM 750-2069': 'Power MOSFETs: 30–100X mag, max 3X squash, no rebond, allows partial eutectic (< 50% eutectic-free reject).',
    'TM 750-2070': 'Discrete Microwave: Rebond allowed on >= 50% undisturbed metal (max 10% of device bonds); no scratched-metal bridging.',
    'TM 750-2072': 'Transistors: 10–50X low mag (cannot be overruled by high mag), r >= 5 mil, reject exit > 10 deg from perpendicular.',
    'Table C-IX': 'MIL-PRF-38534 100% Hybrid Screening flow (Class K mandates 100% NDBP TM 2023 & PIND TM 2020).',
    'ASTM F 1269-89': 'Ball Bond Shear Test Method (with JESD22-B116) verifying faying-surface attachment strength.'
  };

  return {
    STANDARDS_OVERVIEW: STANDARDS_OVERVIEW,
    PACKAGING_HIERARCHY: PACKAGING_HIERARCHY,
    DEVICE_ARCHITECTURES: DEVICE_ARCHITECTURES,
    MIL_PRF_38534_APPENDICES: MIL_PRF_38534_APPENDICES,
    TM2011_TABLE_I: TM2011_TABLE_I,
    SPEC_COMPARISON_MATRIX: SPEC_COMPARISON_MATRIX,
    PROCESS_FLOW_STAGES: PROCESS_FLOW_STAGES,
    SCREENING_TABLE_CIX: SCREENING_TABLE_CIX,
    PROCESS_CONTROLS_AND_QUAL: PROCESS_CONTROLS_AND_QUAL,
    INSPECTOR_SCENARIOS: INSPECTOR_SCENARIOS,
    MIL_CLAUSE_GLOSSARY: MIL_CLAUSE_GLOSSARY,
    getTm2011Wire: getTm2011Wire,
    computeFlatLoopPull: computeFlatLoopPull,
    evaluateBondGeometry: evaluateBondGeometry
  };
}));
