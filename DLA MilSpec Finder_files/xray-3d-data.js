/*
 * DLA MilSpec Finder — Live 3D Real-Time X-Ray & CT Laminography Data & Physics Engine
 * Covers 7 EEE commodity families and 35 comprehensive radiographic states (baselines + failure modes)
 * per MIL-STD-883 TM 2012, MIL-STD-750 TM 2076, MIL-STD-981, IPC-7095, and IPC-6012.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Xray3dData = api;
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

  var XRAY_MATERIALS = [
    { id: 'air', name: 'Air / Void / Crack', z: 7, muBase: 0.001 },
    { id: 'fr4', name: 'FR-4 / Polyimide PCB', z: 11, muBase: 0.12 },
    { id: 'emc', name: 'Epoxy Mold Compound (EMC)', z: 10, muBase: 0.14 },
    { id: 'silicon', name: 'Silicon Die', z: 14, muBase: 0.24 },
    { id: 'al_wire', name: 'Aluminum Wire / Pad', z: 13, muBase: 0.25 },
    { id: 'alumina', name: 'Alumina Ceramic (Al2O3)', z: 13, muBase: 0.28 },
    { id: 'ferrite', name: 'Ferrite / MPP Magnetic Core', z: 26, muBase: 0.68 },
    { id: 'kovar', name: 'Kovar Lid / Seal Frame', z: 27, muBase: 0.72 },
    { id: 'copper', name: 'Copper Leadframe / Trace', z: 29, muBase: 0.78 },
    { id: 'batio3', name: 'BaTiO3 Ceramic (MLCC)', z: 42, muBase: 0.92 },
    { id: 'solder', name: 'SnPb / SAC305 Solder', z: 62, muBase: 1.35 },
    { id: 'tantalum', name: 'Tantalum Anode Slug', z: 73, muBase: 1.65 },
    { id: 'gold', name: 'Gold Wire / AuSn Eutectic', z: 79, muBase: 1.85 }
  ];

  function computeAttenuation(materialId, thicknessMm, kv) {
    var mat = XRAY_MATERIALS[2];
    for (var i = 0; i < XRAY_MATERIALS.length; i += 1) {
      if (XRAY_MATERIALS[i].id === materialId) { mat = XRAY_MATERIALS[i]; break; }
    }
    var k = clamp(Number(kv) || 90, 40, 160);
    var t = Math.max(0.02, Number(thicknessMm) || 0.5);
    var mu = mat.muBase * Math.pow(90 / k, 1.65);
    var trans = Math.exp(-mu * t);
    return roundTo(clamp(trans, 0.03, 0.99), 3);
  }

  var XRAY_COMMODITIES = [
    {
      id: 'bga',
      name: 'BGA / CCGA Solder Ball Array (IPC-7095 Class 3)',
      shortName: 'BGA / CCGA',
      governingSpec: 'IPC-7095 Class 3 / J-STD-001ES',
      recKv: 105,
      recTiltDeg: 50,
      description: 'Area-array SnPb/SAC305 solder balls beneath ceramic or organic package substrates; requires oblique detector tilt to resolve vertical Head-in-Pillow interfaces.',
      modes: [
        {
          id: 'bga_healthy',
          name: '0. Healthy BGA Array (Nominal Collapse & Wetting)',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 4,
          voidSinglePct: 3,
          specLimitText: 'IPC-7095 Class 3: <=25% total ball void area (<=15% Space); uniform ball diameter & smooth hourglass collapse at oblique tilt.',
          visualSignature: 'Uniform circular dark-Z solder spheres in 0° nadir view; smooth barrel collapse with zero necking or double-sphere separation at 45°–60° tilt.',
          obliqueNote: 'At 45°–60° oblique tilt, all 25 balls show continuous wetting fillets at both package pad and PCB pad.',
          criteriaRule: 'PASS — Meets IPC-7095 Class 3 & J-STD-001ES solder ball integrity.',
          followOnFa: 'Archive baseline radiograph; no destructive cross-section required.',
          rootCause: 'Proper reflow soak/TAL profile and fresh solder paste activity.'
        },
        {
          id: 'bga_macro_voiding',
          name: '1. Macro Solder Ball Voiding (>25% Class 3 / >15% Space)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 34,
          voidSinglePct: 28,
          specLimitText: 'IPC-7095 Class 3: REJECT if void area >25% of ball area (J-STD-001ES Space: >15% or >10% at pad interface).',
          visualSignature: 'Sharp bright low-attenuation circular pockets inside high-Z dark SnPb/SAC solder spheres (34% total, 28% single macro-void).',
          obliqueNote: 'Use 45° oblique tilt or 3D-CT Z-slice to confirm whether the macro-void sits directly on the PCB/package IMC pad interface.',
          criteriaRule: 'REJECT — Exceeds both IPC-7095 Class 3 (25%) and Space (15%) voiding limits; reduces thermo-mechanical fatigue life.',
          followOnFa: 'CT slice at pad interface + dye-and-pry or cross-section DPA to verify void plane.',
          rootCause: 'Excessive flux volatiles, oxidized PCB OSP/ENIG pads, or insufficient reflow soak time.'
        },
        {
          id: 'bga_head_in_pillow',
          name: '2. Head-in-Pillow (HiP) Open Joint (Oblique Trap!)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 45,
          optimalSliceZ: 28,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'IPC-7095 / J-STD-001ES: 0% non-coalesced Head-in-Pillow joints permitted.',
          visualSignature: 'CRITICAL TRAP: Appears 100% normal circular in 0° top-down nadir X-ray! At >=45° oblique tilt, reveals a distinct double-sphere "snowman" / waisted gap where the ball rests in the paste pillow without coalescing.',
          obliqueNote: 'Mandatory >=45° oblique tilt (or CT slice at Z=28% PCB pad plane) is required to expose the un-coalesced neck.',
          criteriaRule: 'REJECT — Non-coalesced electrical intermittent open; fails thermal cycling immediately.',
          followOnFa: '45°–60° oblique X-ray across perimeter rows + dye-and-pry / cross-section confirmation.',
          rootCause: 'Dynamic BGA package warpage during reflow lifting balls out of paste before liquidus, combined with paste dry-out.'
        },
        {
          id: 'bga_solder_bridge',
          name: '3. Adjacent Ball Solder Bridge (Sub-Package Short)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 45,
          voidTotalPct: 6,
          voidSinglePct: 4,
          specLimitText: 'IPC-A-610 / J-STD-001ES: 0% bridging between adjacent balls or traces permitted.',
          visualSignature: 'High-Z dark metallic solder neck spanning across the dielectric gap between two neighboring balls.',
          obliqueNote: 'Verify at 0° nadir and 45° oblique to confirm true physical bridge vs. parallax overlap.',
          criteriaRule: 'REJECT — Direct electrical short violating minimum electrical clearance.',
          followOnFa: 'Curve-trace pin-to-pin resistance + CT slice to locate bridge height.',
          rootCause: 'Excessive stencil paste volume, stencil smear, or placement squishing.'
        },
        {
          id: 'bga_nwo_cold',
          name: '4. Non-Wet Open (NWO) & Missing Solder Ball',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 40,
          optimalSliceZ: 25,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'IPC-7095 / J-STD-001ES: 0% missing balls or non-wet opens permitted.',
          visualSignature: 'One array site is completely devoid of high-Z ball; adjacent ball shows flat un-wetted solder paste pancake at >=40° oblique tilt.',
          obliqueNote: 'Oblique tilt >=40° reveals lack of meniscus wetting onto the PCB copper pad.',
          criteriaRule: 'REJECT — Open circuit / missing interconnect.',
          followOnFa: 'Verify PCB pad finish (Black Pad ENIG) via dye-and-pry + SEM/EDS.',
          rootCause: 'ENIG Black Pad Ni₃P corrosion, severe pad contamination, or missing ball during package bump.'
        }
      ]
    },
    {
      id: 'pem',
      name: 'Plastic Encapsulated IC — QFP / QFN (MIL-STD-883 TM 2012)',
      shortName: 'PEM IC (QFP/QFN)',
      governingSpec: 'MIL-STD-883 TM 2012 / NASA PEM-INST-001',
      recKv: 90,
      recTiltDeg: 0,
      description: 'Low-Z Epoxy Mold Compound (EMC) surrounding Cu leadframe, Si die, and Au/Cu wire bonds; ideal for high-contrast wire sweep and QFN ePAD void inspection.',
      modes: [
        {
          id: 'pem_healthy',
          name: '0. Healthy PEM QFP/QFN (Straight Wires & <10% ePAD Void)',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 55,
          voidTotalPct: 6,
          voidSinglePct: 4,
          specLimitText: 'MIL-STD-883 TM 2012 / NASA PEM-INST-001: Wire sweep <15% of span (no crossing); die-attach/ePAD void <=25% Space.',
          visualSignature: 'Crisp, uniform radial Au wire fan-out within low-Z EMC; uniform die-attach bondline beneath Si die.',
          obliqueNote: '0° nadir clearly resolves wire paths; 30°–45° tilt checks wire loop clearance above die edge.',
          criteriaRule: 'PASS — Meets TM 2012 & PEM-INST-001 radiographic criteria.',
          followOnFa: 'Proceed to C-SAM (J-STD-035) for delamination check (X-ray cannot see air-gap delam).',
          rootCause: 'Balanced mold transfer velocity and void-free solder paste/epoxy dispense.'
        },
        {
          id: 'pem_wire_sweep_short',
          name: '1. Severe Mold-Flow Wire Sweep (>25% Sweep / Crossing)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 62,
          voidTotalPct: 5,
          voidSinglePct: 3,
          specLimitText: 'MIL-STD-883 TM 2012 §3.1: REJECT if adjacent wires cross/touch or lateral sweep >15–25% (clearance <2× wire dia).',
          visualSignature: 'Two adjacent high-Z Au wires bowed laterally in the mold-gate flow direction until they overlap/touch mid-span.',
          obliqueNote: 'Use 35° oblique tilt or CT Z-slice to confirm whether wires physically touch in Z or merely overlap in 2D projection.',
          criteriaRule: 'REJECT — Intermittent or dead short between adjacent I/O pins.',
          followOnFa: 'Curve trace pin-to-pin short + laser/plasma decapsulation to visually confirm contact.',
          rootCause: 'Excessive EMC transfer pressure/viscosity, high loop height, or premature gelation.'
        },
        {
          id: 'pem_die_attach_void',
          name: '2. Die-Attach Epoxy Voiding (36% Total / 22% Single)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 35,
          voidTotalPct: 36,
          voidSinglePct: 22,
          specLimitText: 'MIL-STD-883 TM 2012 / TM 2030: REJECT if total void >25% (Space) or single void >15% / corner cantilevering.',
          visualSignature: 'Irregular bright low-density void pockets visible through the Si die inside the Ag-epoxy bondline.',
          obliqueNote: 'Reduce kV slightly (~75–85 kV) to maximize contrast between Ag-epoxy and air voids.',
          criteriaRule: 'REJECT — Causes localized junction hot-spotting and thermal-cycling die crack.',
          followOnFa: 'Confirm with C-SAM (Z=die-attach) and cross-section DPA.',
          rootCause: 'Trapped air in Ag-epoxy syringe, incomplete vacuum degas, or outgassing on unbaked leadframe.'
        },
        {
          id: 'pem_qfn_epad_void',
          name: '3. QFN Exposed Thermal Pad (ePAD) Solder Voiding (48%)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 20,
          voidTotalPct: 48,
          voidSinglePct: 30,
          specLimitText: 'IPC-A-610 Class 3 / J-STD-001ES: Typical limit <=25%–30% ePAD voiding (or <=20% Space thermal specs).',
          visualSignature: 'Large coalesced bright void islands occupying ~48% of the high-Z solder interface beneath the QFN center thermal paddle.',
          obliqueNote: 'Check perimeter QFN I/O fillets at 45° oblique to detect package float/tilt from excess ePAD paste.',
          criteriaRule: 'REJECT — Severe θJA thermal resistance degradation and package float risk.',
          followOnFa: 'CT slice at Z=20% board interface + thermal IR camera verification.',
          rootCause: 'Unsegmented ePAD solder stencil (use window-pane 60–70% paste coverage) or via-in-pad outgassing.'
        },
        {
          id: 'pem_broken_wire_lift',
          name: '4. Severed / Lifted Internal Bond Wire',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 60,
          voidTotalPct: 4,
          voidSinglePct: 3,
          specLimitText: 'MIL-STD-883 TM 2012: 0% broken, lifted, or discontinuous internal wires permitted.',
          visualSignature: 'Discontinuous high-Z wire arc with a curled, floating free end inside the EMC cavity.',
          obliqueNote: 'Lower kV (~75–85 kV) improves fine 0.7–1.0 mil Au wire contrast; Note: Al wire is nearly invisible in EMC X-ray.',
          criteriaRule: 'REJECT — Open circuit failure.',
          followOnFa: 'Curve trace open pin + decapsulation + SEM inspection of bond pad.',
          rootCause: 'Heel crack sheared open by mold flow or thermal-cycling fatigue.'
        }
      ]
    },
    {
      id: 'hermetic',
      name: 'Hermetic Ceramic IC & Hybrid MCM (MIL-STD-883 TM 2012)',
      shortName: 'Hermetic / Hybrid',
      governingSpec: 'MIL-STD-883 TM 2012 / MIL-PRF-38534',
      recKv: 120,
      recTiltDeg: 0,
      description: 'Alumina ceramic cavity with dense Kovar lid/seal ring and AuSn eutectic die/lid attach; requires higher kV (110–135 kV) to penetrate ceramic and seal frames.',
      modes: [
        {
          id: 'hermetic_healthy',
          name: '0. Healthy Hermetic Hybrid (Clean Cavity & Continuous Seal)',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 5,
          voidSinglePct: 3,
          specLimitText: 'MIL-STD-883 TM 2012: Zero loose particles >=1 mil; lid seal void <50% wall width; eutectic die void <=25% (Class S/K).',
          visualSignature: 'Clean uniform ceramic floor, continuous dense AuSn seal ring around perimeter, zero stray high-Z spheres.',
          obliqueNote: 'Use 30°–45° tilt to inspect beneath dense Kovar lid overhang.',
          criteriaRule: 'PASS — Meets TM 2012 Class S / Class K radiographic inspection.',
          followOnFa: 'Proceed to TM 1014 Fine/Gross Leak and TM 2020 PIND.',
          rootCause: 'Cleanroom assembly and void-free Au80/Sn20 belt-furnace seal.'
        },
        {
          id: 'hermetic_pind_particle',
          name: '1. Loose Conductive PIND Particle (Solder Ball & Au Clipping)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 45,
          voidTotalPct: 4,
          voidSinglePct: 3,
          specLimitText: 'MIL-STD-883 TM 2012 / TM 2020: 0% loose conductive particles >= 1 mil (25 µm) permitted inside hermetic cavity.',
          visualSignature: 'Isolated dark high-Z sphere (4 mil solder ball) and bright-edged curved Au wire clipping sitting inside the open cavity.',
          obliqueNote: 'Take two radiographs after tapping/inverting package to prove particle movement!',
          criteriaRule: 'REJECT — Lethal short-circuit hazard in zero-G / vibration environments.',
          followOnFa: 'TM 2020 PIND confirmation + delid & SEM/EDS particle capture to trace source.',
          rootCause: 'Uncleaned wire-tail clipping or solder-seal splatter trapped prior to lid weld.'
        },
        {
          id: 'hermetic_seal_void',
          name: '2. Lid Seal-Ring Voiding (>50% Wall Width Leak Path)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 82,
          voidTotalPct: 55,
          voidSinglePct: 42,
          specLimitText: 'MIL-STD-883 TM 2012 §3.2: REJECT if seal-ring voiding reduces effective seal width below 50% of nominal.',
          visualSignature: 'Elongated bright low-density channels cutting >50% across the dense dark AuSn/kovar perimeter seal frame.',
          obliqueNote: 'CT Z-slice at lid plane (Z=82%) isolates seal-ring voids from underlying ceramic metallization.',
          criteriaRule: 'REJECT — Compromised hermeticity; high risk of moisture ingress & RGA failure.',
          followOnFa: 'TM 1014 Fine/Gross Leak + TM 1018 RGA moisture check.',
          rootCause: 'Preform contamination, uneven lid clamp pressure, or insufficient seam-weld/reflow peak.'
        },
        {
          id: 'hermetic_eutectic_void',
          name: '3. Corner-Cantilever Eutectic Die-Attach Void (>30%)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 32,
          voidTotalPct: 38,
          voidSinglePct: 32,
          specLimitText: 'MIL-STD-883 TM 2012: REJECT if total die-attach void >25% (Class S) or >50% (Class B), or corner void cantilevers die.',
          visualSignature: 'Large bright irregular void spanning beneath two corners of the Si die within the dense AuSn eutectic preform.',
          obliqueNote: 'Increase kV to 125–135 kV to penetrate AuSn eutectic cleanly.',
          criteriaRule: 'REJECT — High risk of die fracture under TM 2001 Constant Acceleration (30,000 g).',
          followOnFa: 'TM 2019 Die Shear or cross-section DPA.',
          rootCause: 'Insufficient scrub during eutectic die attach or oxidized Au backside metallization.'
        },
        {
          id: 'hermetic_solder_ball_splatter',
          name: '4. Internal Reflow Solder Splatter Bridging Hybrid Traces',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 42,
          voidTotalPct: 6,
          voidSinglePct: 4,
          specLimitText: 'MIL-STD-883 TM 2012 / MIL-PRF-38534: 0% stray solder spheres reducing trace clearance below 50% min.',
          visualSignature: 'Cluster of small dark high-Z spheres scattered inward from the seal ring / substrate attach pads onto active traces.',
          obliqueNote: 'High-zoom 2.5× loupe resolves 1–3 mil splatter spheres against alumina substrate.',
          criteriaRule: 'REJECT — Clearance violation & PIND detachment risk.',
          followOnFa: 'Delid inspection + optical/SEM verification.',
          rootCause: 'Rapid reflow ramp without flux preheat or excessive eutectic preform volume.'
        }
      ]
    },
    {
      id: 'magnetics',
      name: 'Potted Magnetics — Toroid & Transformer (MIL-STD-981)',
      shortName: 'Magnetics (981/27)',
      governingSpec: 'MIL-STD-981 Appendix B / MIL-PRF-27',
      recKv: 135,
      recTiltDeg: 35,
      description: 'High-Z ferrite/MPP cores and dense Cu windings encapsulated in opaque epoxy potting; X-ray is the ONLY non-destructive window inside potted magnetics.',
      modes: [
        {
          id: 'mag_healthy',
          name: '0. Healthy Potted Toroid (Intact Core & Uniform Windings)',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 2,
          voidSinglePct: 2,
          specLimitText: 'MIL-STD-981 App. B: Zero core cracks, zero crossed/pinched turns, zero unapproved internal splices, intact margin creepage.',
          visualSignature: 'Smooth continuous dark toroidal core ring with evenly spaced radial Cu turns and void-free potting.',
          obliqueNote: 'Two orthogonal/oblique views (0° and 45°) are required by MIL-STD-981 to detect core cracks at any orientation.',
          criteriaRule: 'PASS — Meets MIL-STD-981 Appendix B radiographic acceptance.',
          followOnFa: 'Proceed to Inductance, Hi-Pot, and Thermal Shock.',
          rootCause: 'Compliant silicone core cushion and controlled winding tension.'
        },
        {
          id: 'mag_core_crack',
          name: '1. Hidden Ferrite / MPP Core Fracture Fissure',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 3,
          voidSinglePct: 3,
          specLimitText: 'MIL-STD-981 App. B: 0% core cracks, chips, or fractures permitted.',
          visualSignature: 'Sharp, jagged bright hairline fissure cutting radially across the dense ferrite/MPP core ring.',
          obliqueNote: 'Rotate azimuth yaw & tilt 35°–45° if crack plane is oblique to the 0° beam.',
          criteriaRule: 'REJECT — Inductance drift, saturation shift, and catastrophic crack growth in vibration.',
          followOnFa: 'Inductance vs. DC bias sweep + potting removal DPA to confirm core fracture.',
          rootCause: 'Rigid epoxy potting shrinkage CTE stress without elastomeric core buffer coating.'
        },
        {
          id: 'mag_crossed_winding',
          name: '2. Crossed / Pinched Copper Magnet-Wire Turns',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 55,
          voidTotalPct: 2,
          voidSinglePct: 2,
          specLimitText: 'MIL-STD-981 App. B: Zero crossed turns in single-layer windings or pinched turn-to-turn insulation.',
          visualSignature: 'Irregular overlapping X-shaped Cu wire crossovers breaking the uniform radial turn spacing.',
          obliqueNote: 'Oblique tilt separates top-layer crossovers from bottom-layer turns.',
          criteriaRule: 'REJECT — Turn-to-turn enamel abrasion leads to inter-winding Hi-Pot breakdown.',
          followOnFa: 'Surge/Impulse winding test + Hi-Pot dielectric withstand.',
          rootCause: 'Manual winding tension lapse or missing Kapton interlayer barrier.'
        },
        {
          id: 'mag_internal_splice_void',
          name: '3. Unapproved Internal Wire Splice & Cold Turret Solder',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 45,
          voidTotalPct: 12,
          voidSinglePct: 10,
          specLimitText: 'MIL-STD-981: Zero unapproved buried splices permitted; terminal solder fill >=75%.',
          visualSignature: 'Dense irregular high-Z solder/crimp blob buried mid-winding inside potting + bright void at turret terminal.',
          obliqueNote: 'CT slice isolates buried splice depth from core shadow.',
          criteriaRule: 'REJECT — Unapproved reliability hazard and cold-joint intermittent open.',
          followOnFa: 'DC resistance check + destructive depotting DPA.',
          rootCause: 'Operator repaired broken magnet wire mid-coil instead of scrapping winding.'
        },
        {
          id: 'mag_potting_void_clearance',
          name: '4. Potting Air Cavities & Margin Creepage Violation',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 28,
          voidSinglePct: 18,
          specLimitText: 'MIL-STD-981 App. B: Zero potting voids bridging windings or violating HV creepage margin.',
          visualSignature: 'Large bright air bubbles trapped inside potting adjacent to Cu turns and encroaching into core margin.',
          obliqueNote: 'Reduce kV slightly (~110 kV) to sharpen epoxy-to-air void edges.',
          criteriaRule: 'REJECT — Corona / partial discharge failure at high altitude or high voltage.',
          followOnFa: 'Partial Discharge (PD) / Hi-Pot test at reduced barometric pressure.',
          rootCause: 'Skipped vacuum potting degas cycle or trapped air under tight bobbin.'
        }
      ]
    },
    {
      id: 'power',
      name: 'Discrete Power MOSFET / Axial Diode (MIL-STD-750 TM 2076)',
      shortName: 'Power Discrete',
      governingSpec: 'MIL-STD-750 TM 2076',
      recKv: 115,
      recTiltDeg: 40,
      description: 'High-current power MOSFETs, Cu source clips, and axial glass-body diodes; inspects die-attach thermal voids, die tilt, and Dumet/slug alignment.',
      modes: [
        {
          id: 'power_healthy',
          name: '0. Healthy Power MOSFET (Uniform Die-Attach & Clip Solder)',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 40,
          voidTotalPct: 5,
          voidSinglePct: 3,
          specLimitText: 'MIL-STD-750 TM 2076: Die-attach void <=25% total (<=15% single); centered die & uniform solder fillet.',
          visualSignature: 'Centered silicon die on dense Cu spreader with uniform solder contrast and zero extruded spheres.',
          obliqueNote: '40° oblique tilt confirms die planarity (zero tilt) and fillet height.',
          criteriaRule: 'PASS — Meets MIL-STD-750 TM 2076 radiographic inspection.',
          followOnFa: 'Proceed to ΔVSD / RthJC thermal impedance screening.',
          rootCause: 'Controlled vacuum-reflow solder preform.'
        },
        {
          id: 'power_solder_void_hotspot',
          name: '1. Center Die-Attach Solder Void (>25% Active Hot-Spot)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 30,
          voidTotalPct: 36,
          voidSinglePct: 29,
          specLimitText: 'MIL-STD-750 TM 2076: REJECT if void >25% total or >15% single under active MOSFET cell array.',
          visualSignature: 'Large bright central void directly beneath active MOSFET gate/source region (36% total, 29% single).',
          obliqueNote: 'Verify void does not connect to die edge (solder starvation).',
          criteriaRule: 'REJECT — Severe RthJC thermal runaway & SOA failure under pulse load.',
          followOnFa: 'Transient Thermal Impedance (Zth) test + cross-section DPA.',
          rootCause: 'Flux entrapment during non-vacuum solder reflow.'
        },
        {
          id: 'power_die_tilt_extrusion',
          name: '2. Die Tilt (12°) & Extruded Solder Balls (Oblique Check)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 40,
          optimalSliceZ: 35,
          voidTotalPct: 14,
          voidSinglePct: 10,
          specLimitText: 'MIL-STD-750 TM 2076: Zero extruded loose solder spheres; die tilt must not thin bondline <50% min.',
          visualSignature: 'Dark extruded solder spheres outside die perimeter; >=40° oblique tilt reveals 12° slanted die plane.',
          obliqueNote: 'Requires >=40° oblique tilt to measure die tilt angle and uneven solder squeeze-out.',
          criteriaRule: 'REJECT — Loose solder spheres risk gate-source short; thin corner cracks under ΔT.',
          followOnFa: '40° oblique X-ray + cross-section bondline thickness measurement.',
          rootCause: 'Non-parallel die collet pickup or uneven solder preform wetting.'
        },
        {
          id: 'power_axial_slug_misalign',
          name: '3. Axial Diode Off-Center Slug & Chipped Die Corner',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 12,
          voidSinglePct: 12,
          specLimitText: 'MIL-STD-750 TM 2076 §3.2: Die/slug must be centered within Dumet plugs; zero corner chips encroaching junction.',
          visualSignature: 'High-Z Dumet/Mo plugs misaligned relative to silicon diode chip, with missing corner facet on die.',
          obliqueNote: 'Rotate 90° around axial centerline to check full radial alignment.',
          criteriaRule: 'REJECT — High surge-current crowding and glass-seal cracking risk.',
          followOnFa: 'Reverse leakage (IR) & surge test + glass-dissolution DPA.',
          rootCause: 'Worn axial assembly jig during glass sleeve sealing.'
        },
        {
          id: 'power_clip_void_crack',
          name: '4. Copper Source-Clip Solder Voiding & Heel Starvation',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 68,
          voidTotalPct: 32,
          voidSinglePct: 24,
          specLimitText: 'MIL-STD-750 TM 2076: Clip-to-die solder void <=25%; continuous fillet at source landing.',
          visualSignature: 'Bright voids along the thick high-Z Cu source clip solder joint above the silicon die.',
          obliqueNote: 'CT Z-slice at Z=68% separates top clip voids from bottom die-attach voids!',
          criteriaRule: 'REJECT — High RDS(on) drift and localized current crowding.',
          followOnFa: '4-wire Kelvin RDS(on) + CT laminography at Z=68%.',
          rootCause: 'Insufficient solder paste on clip or oxidized Cu clip surface.'
        }
      ]
    },
    {
      id: 'capacitors',
      name: 'MLCC & Solid Tantalum CWR29 (MIL-PRF-32535 / 55365)',
      shortName: 'MLCC / Tantalum',
      governingSpec: 'MIL-PRF-32535 / 55681 / 55365',
      recKv: 125,
      recTiltDeg: 35,
      description: 'High-Z BaTiO₃ MLCCs with interleaved Ni/Pd electrodes and dense Tantalum CWR29 anode slugs; detects flex cracks, knit-line voids, and Ta riser defects.',
      modes: [
        {
          id: 'cap_healthy',
          name: '0. Healthy MLCC (Aligned Interleaved Plates & Zero Cracks)',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 1,
          voidSinglePct: 1,
          specLimitText: 'MIL-PRF-32535 / 55681: Zero cracks, zero delamination voids, uniform electrode overlap.',
          visualSignature: 'Crisp parallel alternating electrode plates terminating cleanly into opposing end-caps.',
          obliqueNote: '35° tilt helps separate overlapping plate cracks from termination edges.',
          criteriaRule: 'PASS — Meets MIL-PRF-32535 / 55681 internal construction integrity.',
          followOnFa: 'Archive baseline radiograph.',
          rootCause: 'Controlled co-firing profile and compliant board handling.'
        },
        {
          id: 'cap_flex_crack',
          name: '1. 45° Board-Flex Crack Across Internal Electrodes',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 4,
          voidSinglePct: 4,
          specLimitText: 'MIL-PRF-32535 / IPC-A-610: 0% ceramic flex cracks permitted (latent catastrophic short hazard).',
          visualSignature: 'Sharp diagonal 45° bright crack propagating upward from the bottom termination solder fillet across opposing plates.',
          obliqueNote: 'Align X-ray beam parallel to crack plane (25°–40° tilt) to maximize crack contrast.',
          criteriaRule: 'REJECT — Moisture + Ag/Cu migration across crack causes sudden low-impedance thermal runaway.',
          followOnFa: 'IR leakage under bias + cross-section DPA polishing parallel to side face.',
          rootCause: 'Excessive PCB depaneling/ICT flex strain without flexible-polymer termination.'
        },
        {
          id: 'cap_knit_void_delam',
          name: '2. Horizontal Firing Delamination & Knit-Line Void',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 18,
          voidSinglePct: 18,
          specLimitText: 'MIL-PRF-32535 / 55681: Zero internal delamination voids spanning >=2 dielectric layers.',
          visualSignature: 'Elongated horizontal bright air gap splitting parallel ceramic/electrode layers mid-body.',
          obliqueNote: 'CT Z-slice or grazing tilt confirms lateral extent of internal delamination.',
          criteriaRule: 'REJECT — Dielectric breakdown (DWV/IR failure) and capacitance drop.',
          followOnFa: 'C-SAM acoustic scan + cross-section DPA.',
          rootCause: 'Binder burnout gas entrapment during MLCC co-firing.'
        },
        {
          id: 'cap_ta_riser_crack',
          name: '3. Solid Tantalum CWR29 Bent/Cracked Riser & Slug Shift',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 8,
          voidSinglePct: 8,
          specLimitText: 'MIL-PRF-55365: Anode slug must be centered; zero cracked/kinked Ta riser wires or solder-to-slug bridging.',
          visualSignature: 'Dense cylindrical Ta slug shifted off-axis inside package with sharply bent/cracked anode riser wire near weld.',
          obliqueNote: 'High kV (130–145 kV) needed to penetrate dense Z=73 Tantalum slug.',
          criteriaRule: 'REJECT — High ESR, intermittent open, or surge ignition short.',
          followOnFa: 'ESR/DCL check + X-ray at 90° rotation + decapsulation.',
          rootCause: 'Mechanical shock during leadframe weld or mold-flow slug displacement.'
        },
        {
          id: 'cap_termination_tombstone',
          name: '4. End-Cap Termination Solder Voiding & Skew',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 35,
          optimalSliceZ: 25,
          voidTotalPct: 35,
          voidSinglePct: 26,
          specLimitText: 'J-STD-001ES / IPC-A-610 Class 3: End-cap fillet voiding <=25% and zero lifted tombstoned terminations.',
          visualSignature: 'Bright solder voids beneath one end-cap fillet and slight asymmetric lift visible at 35° oblique tilt.',
          obliqueNote: 'Oblique tilt >=35° exposes heel/under-body fillet starvation.',
          criteriaRule: 'REJECT — Weak mechanical joint & thermal fatigue crack initiation.',
          followOnFa: 'Optical fillet check + cross-section.',
          rootCause: 'Uneven pad thermal mass or oxidized termination finish.'
        }
      ]
    },
    {
      id: 'pcb_pth',
      name: 'Multilayer PCB PTH Via & Inner Traces (IPC-6012 Class 3/A)',
      shortName: 'PCB PTH / Vias',
      governingSpec: 'IPC-6012 Class 3/A / IPC-A-610',
      recKv: 95,
      recTiltDeg: 45,
      description: '6+ layer FR-4/polyimide PWBs with plated-through-hole barrels, component leads, VIPPO plugs, and buried inner-layer annular rings; oblique tilt is mandatory for barrel fill.',
      modes: [
        {
          id: 'pcb_healthy',
          name: '0. Healthy PTH Barrel & Centered Annular Rings (>=75% Fill)',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 4,
          voidSinglePct: 3,
          specLimitText: 'IPC-A-610 / J-STD-001ES Class 3: >=75% vertical PTH solder fill; zero inner-layer annular breakout.',
          visualSignature: 'Concentric inner-layer copper pads centered around barrels; >=75% vertical solder column visible at 45° oblique tilt.',
          obliqueNote: 'At 45° tilt, vertical solder barrel fill is clearly measurable from bottom to top land.',
          criteriaRule: 'PASS — Meets IPC-6012 Class 3 & J-STD-001ES Space PTH fill.',
          followOnFa: 'None required.',
          rootCause: 'Proper wave/selective solder preheat and accurate drill registration.'
        },
        {
          id: 'pcb_pth_insufficient_fill',
          name: '1. Insufficient PTH Vertical Fill (42%) & Blowhole (Oblique)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 45,
          optimalSliceZ: 55,
          voidTotalPct: 30,
          voidSinglePct: 24,
          specLimitText: 'IPC-A-610 Class 3 / J-STD-001ES: REJECT if vertical solder fill <75% (or <50% where allowed) or blowhole reduces fillet.',
          visualSignature: 'CRITICAL TRAP: Looks completely dark/filled in 0° nadir view! At >=45° oblique tilt, barrel reveals only 42% vertical solder rise + bright blowhole void.',
          obliqueNote: 'Mandatory >=45° oblique tilt is the ONLY non-destructive way to measure PTH vertical solder fill.',
          criteriaRule: 'REJECT — Fails Class 3 75% vertical barrel-fill requirement.',
          followOnFa: '45°–55° oblique X-ray + cross-section DPA.',
          rootCause: 'Insufficient board preheat (internal ground-plane heat sinking) or moisture outgassing from FR-4.'
        },
        {
          id: 'pcb_layer_misreg_breakout',
          name: '2. Inner-Layer Annular Ring Breakout (>90° Drill Shift)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 45,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'IPC-6012 Class 3/A: Zero 90°+ annular ring breakout on Class 3/A Space boards; min 50 µm (2 mil) internal annular ring.',
          visualSignature: 'Concentric dark copper barrel hole is shifted off-center relative to inner-layer copper pad, breaking cleanly past the pad edge.',
          obliqueNote: 'CT Z-slice at inner layer (Z=45%) isolates the exact misregistered layer from top/bottom lands.',
          criteriaRule: 'REJECT — Compromised interconnect reliability & high risk of inner-layer separation (ICD).',
          followOnFa: 'Microsection coupon / DPA per IPC-TM-650 2.1.1.',
          rootCause: 'Inner-layer lamination artwork scaling error or CNC drill wander.'
        },
        {
          id: 'pcb_via_in_pad_void',
          name: '3. VIPPO (Via-in-Pad) Incomplete Plug & Venting Void',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 35,
          optimalSliceZ: 50,
          voidTotalPct: 40,
          voidSinglePct: 35,
          specLimitText: 'IPC-6012 Class 3: VIPPO fill must be >=90% void-free without venting into surface BGA/QFN solder joint.',
          visualSignature: 'Large bright air cavity trapped inside plugged via barrel, venting upward into surface component pad.',
          obliqueNote: '35°–45° tilt or CT Z-slice shows vertical void column inside the via.',
          criteriaRule: 'REJECT — Outgasses during reflow, creating large BGA/QFN solder voids.',
          followOnFa: 'CT laminography + cross-section.',
          rootCause: 'Trapped air during conductive/non-conductive epoxy via-fill process.'
        },
        {
          id: 'pcb_inner_trace_crack',
          name: '4. Buried Inner-Layer Trace Crack / Micro-Via Separation',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 60,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'IPC-6012 Class 3: 0% broken inner traces or micro-via target-pad separations permitted.',
          visualSignature: 'Crisp bright hairline gap severing an internal Cu signal trace or separating a stacked micro-via base.',
          obliqueNote: 'CT Z-slice at Z=60% removes surface copper clutter to expose the buried trace break.',
          criteriaRule: 'REJECT — Intermittent thermal open (often passes at 25 °C, opens at >100 °C).',
          followOnFa: 'IST (Interconnect Stress Test) / TDR + microsection.',
          rootCause: 'Z-axis resin CTE expansion stress during lead-free reflow.'
        }
      ]
    },
    {
      id: 'connectors',
      name: 'Hi-Rel Circular / Coax Connectors & Press-Fit (MIL-DTL-38999 / AS39029)',
      shortName: 'Connectors / Coax',
      governingSpec: 'MIL-DTL-38999 / AS39029 / IPC-A-610',
      recKv: 115,
      recTiltDeg: 40,
      description: 'Crimp barrels with inspection holes, multi-tine socket hoods, semi-rigid/braided coax RF contacts, and compliant eye-of-the-needle press-fit backplane pins.',
      modes: [
        {
          id: 'conn_healthy',
          name: '0. Healthy AS39029 Crimp Barrel & Centered Coax Pin',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'AS39029 / SAE AS22520: Conductor strands fully visible through crimp inspection hole; symmetric 4-indent/8-indent crimp; centered coax dielectric & pin.',
          visualSignature: 'Dense cylindrical crimp barrel with wire strands extending all the way past the inspection window; straight, symmetric socket tines.',
          obliqueNote: 'Rotate 45° around barrel axis to verify all 8 crimp indents and centered coax pin.',
          criteriaRule: 'PASS — Meets AS39029 crimp insertion & contact alignment requirements.',
          followOnFa: 'Archive baseline radiograph; pull-force lot sample per AS22520.',
          rootCause: 'Calibrated M22520/1-01 turret crimper and verified strip length.'
        },
        {
          id: 'conn_short_wire_crimp',
          name: '1. Insufficient Wire Insertion in Crimp Inspection Hole',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'NASA-STD-8739.4 / AS39029: Stranded wire end MUST be visible in inspection hole; zero partial-barrel crimps.',
          visualSignature: 'Bright low-Z air gap inside crimp barrel behind the inspection hole where the copper conductor stops short of the crimp zone.',
          obliqueNote: '0° top-down view immediately exposes the air gap inside the barrel; 40° tilt confirms strand tip position.',
          criteriaRule: 'REJECT — Severe mechanical pull-out and high contact-resistance open hazard.',
          followOnFa: 'Pull-to-destruction test + longitudinal cross-section of crimp barrel.',
          rootCause: 'Incorrect wire strip length or wire backed out of contact pocket during crimping.'
        },
        {
          id: 'conn_bent_socket_hood',
          name: '2. Spread / Crushed Socket Tine & Unseated Retention Clip',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'MIL-DTL-38999: Zero bent, spread, or crushed socket contact tines; retention clip fully seated behind shoulder.',
          visualSignature: 'Asymmetric splayed socket tines inside the outer stainless/BeCu hood and tilted retention clip collar.',
          obliqueNote: 'Use 35°–45° oblique tilt to inspect all mating tines across 360°.',
          criteriaRule: 'REJECT — Intermittent mate, loss of normal contact force, or pin stubbing.',
          followOnFa: 'Contact retention force check + pin-gauge inspection.',
          rootCause: 'Probing with oversized multimeter leads or misaligned mating.'
        },
        {
          id: 'conn_coax_shield_whisker',
          name: '3. Stray Braided Coax Shield Strand Bridging Center Pin',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'MIL-PRF-39012: 0% stray braid strands crossing PTFE dielectric barrier toward center conductor.',
          visualSignature: 'Fine dark high-Z copper whisker arcing across the bright PTFE dielectric gap between outer shield ferrule and center pin.',
          obliqueNote: 'High-contrast Emboss LUT + 40° tilt separates stray shield strand from outer shell shadow.',
          criteriaRule: 'REJECT — Dead RF short or intermittent VSWR/arc-breakdown under power.',
          followOnFa: 'TDR / HiPot DWV test + RF connector teardown.',
          rootCause: 'Frayed shield braid during coax jacket trimming prior to ferrule crimp.'
        },
        {
          id: 'conn_pressfit_stub_crack',
          name: '4. Compliant Eye-of-the-Needle Press-Fit Pin Buckled / Barrel Split',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 40,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'IPC-A-610 / IPC-9797: Compliant eye-of-the-needle zone must sit centered in PTH barrel without pin buckling or copper barrel split.',
          visualSignature: 'At >=40° oblique tilt, compliant pin shank bends/buckles above PCB surface and PTH copper barrel wall shows vertical bright split.',
          obliqueNote: 'Mandatory >=40° oblique tilt is required to see vertical pin buckling inside the PTH.',
          criteriaRule: 'REJECT — Compromised gas-tight cold weld and damaged PCB inner-layer ring.',
          followOnFa: '45° oblique X-ray + vertical PTH microsection.',
          rootCause: 'Undersized finished PTH drill diameter or excessive press-fit insertion speed.'
        }
      ]
    },
    {
      id: 'relays',
      name: 'Hermetic Relays & Hi-Rel Subminiature Fuses (MIL-PRF-39016 / 83536)',
      shortName: 'Relays / Fuses',
      governingSpec: 'MIL-PRF-39016 / MIL-PRF-83536 / MIL-PRF-23419',
      recKv: 130,
      recTiltDeg: 25,
      description: 'Hermetically sealed TO-5 and crystal-can electromechanical relays plus subminiature flight fuses; 130+ kV penetrates metal cans to inspect armatures, coils, and PIND.',
      modes: [
        {
          id: 'relay_healthy',
          name: '0. Healthy Balanced Armature, Contact Gap & Coil Bobbin',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'MIL-PRF-39016 / MIL-STD-202 TM 209: Clean symmetric contact gaps, uniform coil winding, zero loose PIND particles.',
          visualSignature: 'Crisp parallel contact blades, dense wound copper coil bobbin, and clean internal cavity inside Kovar/nickel can.',
          obliqueNote: '25°–35° tilt verifies clearance between armature blade, coil bobbin, and header pins.',
          criteriaRule: 'PASS — Meets MIL-PRF-39016 internal radiographic construction requirements.',
          followOnFa: 'Archive baseline radiograph; run standard PIND screening per TM 2052.',
          rootCause: 'Cleanroom laser/resistance hermetic seam welding and precision armature calibration.'
        },
        {
          id: 'relay_pind_weld_splatter',
          name: '1. Loose Metallic Weld-Splatter Ball in Contact Gap (PIND)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'MIL-PRF-39016 / MIL-STD-883 TM 2012: 0% loose weld splatter or conductive foreign material permitted inside relay can.',
          visualSignature: 'Sharp high-Z dark spherical weld-splatter particle lodged directly between stationary and movable contact buttons.',
          obliqueNote: 'Tap/re-X-ray at 0° and 30° tilt to confirm particle mobility or contact-gap bridging.',
          criteriaRule: 'REJECT — Catastrophic welded-closed contact or latent intermittent short.',
          followOnFa: 'Acoustic PIND test + decapsulation under stereomicroscope + SEM/EDS.',
          rootCause: 'Excessive can-to-header projection weld energy expelling molten nickel/Kovar droplets.'
        },
        {
          id: 'relay_bent_armature_spring',
          name: '2. Misaligned / Over-Bent Movable Contact Armature Blade',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'MIL-PRF-39016: Contact wipe/overtravel springs must be parallel and centered on stationary contact pads.',
          visualSignature: 'Kinked/bent movable armature blade skewed off-axis from the stationary contact button.',
          obliqueNote: '25°–45° tilt reveals asymmetric air gap and contact miss.',
          criteriaRule: 'REJECT — High contact resistance, bounce instability, or failure to transfer.',
          followOnFa: 'Dynamic contact resistance & bounce oscilloscope test + de-canning DPA.',
          rootCause: 'Mechanical shock drop during handling or improper laser weld fixture clamping.'
        },
        {
          id: 'relay_coil_wire_pinch',
          name: '3. Pinched Coil Magnet Wire Against Header Wall',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'MIL-PRF-39016 / MIL-PRF-83536: Coil leadout wires must have positive clearance from metal can and header pins.',
          visualSignature: 'Fine copper coil leadout wire routed tightly against header rim and pinched/nicked at the can weld seam.',
          obliqueNote: 'Use 130–145 kV and Emboss LUT to resolve fine 40 AWG coil leadout near thick can wall.',
          criteriaRule: 'REJECT — Latent coil-to-case insulation breakdown (DWV failure) or open coil.',
          followOnFa: 'HiPot DWV (500 VAC) + coil resistance check + de-canning.',
          rootCause: 'Insufficient leadout dress tension before seating can over header.'
        },
        {
          id: 'relay_fuse_element_neck',
          name: '4. Subminiature Hi-Rel Fuse Element Necking & End-Cap Void',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 32,
          voidSinglePct: 24,
          specLimitText: 'MIL-PRF-23419: Fusible element must have uniform cross-section without kinks/nicks; end-cap solder/weld void <=20%.',
          visualSignature: 'Visible local thinning/necking along the fine S-curved fusible wire plus bright air void inside right end-cap termination.',
          obliqueNote: 'Low-to-mid kV (75–95 kV) maximizes contrast of thin Ag/Cu fuse link inside ceramic/glass sleeve.',
          criteriaRule: 'REJECT — Premature nuisance blow below rated I2t curve.',
          followOnFa: 'Cold-resistance delta check + destructive fuse cross-section.',
          rootCause: 'Thermal shock during end-cap soldering or mechanical nick during element tensioning.'
        }
      ]
    },
    {
      id: 'flipchip',
      name: 'Flip-Chip Micro-Bumps, Cu Pillars & 2.5D Interposer (MIL-PRF-38535)',
      shortName: 'Flip-Chip / 2.5D',
      governingSpec: 'MIL-PRF-38535 / JEDEC JESD22 / IPC-7093',
      recKv: 95,
      recTiltDeg: 50,
      description: 'Fine-pitch (40–150 um) flip-chip SnAg micro-bumps, copper pillars, capillary underfill, and 2.5D silicon interposer TSVs requiring sub-5 um microfocus resolution.',
      modes: [
        {
          id: 'fc_healthy',
          name: '0. Healthy Flip-Chip Micro-Bumps & Void-Free Underfill',
          isHealthy: true,
          severity: 'PASS',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 2,
          voidSinglePct: 2,
          specLimitText: 'MIL-PRF-38535 / IPC-7093: Uniform micro-bump pitch & collapse; <=15% bump voiding; zero underfill-extrusion bridges.',
          visualSignature: 'Crisp 7x7 fine-pitch array of dark SnAg/Cu pillars with uniform diameter and zero bridging.',
          obliqueNote: '50° oblique tilt confirms uniform Cu-pillar-to-SnAg cap coplanarity across all die corners.',
          criteriaRule: 'PASS — Meets MIL-PRF-38535 flip-chip interconnect integrity.',
          followOnFa: 'Pair with 230 MHz C-SAM to verify void-free capillary underfill.',
          rootCause: 'Controlled thermo-compression bonding (TCB) force and fluxless plasma clean.'
        },
        {
          id: 'fc_cold_bump_open',
          name: '1. Non-Wetted / Cracked Corner Micro-Bump (Oblique Trap)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 45,
          optimalSliceZ: 35,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'MIL-PRF-38535: 0% non-coalesced or cracked corner micro-bumps permitted.',
          visualSignature: 'CRITICAL TRAP: Looks circular in 0° nadir! At >=45° oblique tilt, corner Cu pillar shows bright horizontal crack/separation from interposer pad.',
          obliqueNote: 'Mandatory >=45° oblique tilt (or CT slice Z=35%) exposes corner bump separation.',
          criteriaRule: 'REJECT — High-risk corner DNP (Distance from Neutral Point) fatigue open.',
          followOnFa: '50° oblique X-ray + C-SAM + corner microsection.',
          rootCause: 'Die warpage mismatch during reflow or underfill CTE mismatch.'
        },
        {
          id: 'fc_underfill_void_extrusion',
          name: '2. Underfill Void Solder Extrusion Bridge (Sub-Die Short)',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 50,
          voidTotalPct: 18,
          voidSinglePct: 14,
          specLimitText: 'IPC-7093 / J-STD-001ES: 0% solder extrusion whiskers/bridges between adjacent flip-chip micro-bumps.',
          visualSignature: 'Dark high-Z SnAg solder filament extruded along an underfill air pocket, shorting two adjacent micro-bumps.',
          obliqueNote: 'Use 85–95 kV and 2.5x Loupe to trace thin solder extrusion wisps.',
          criteriaRule: 'REJECT — Hard electrical short or dendritic migration failure.',
          followOnFa: 'Curve tracer I-V pin-to-pin check + C-SAM void map + parallel-lap DPA.',
          rootCause: 'Trapped underfill void adjacent to bump allowing molten solder extrusion during second reflow.'
        },
        {
          id: 'fc_cu_pillar_tilt',
          name: '3. Tilted Cu Pillar Die Coplanarity Skew & Starvation',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 45,
          optimalSliceZ: 50,
          voidTotalPct: 0,
          voidSinglePct: 0,
          specLimitText: 'MIL-PRF-38535: Flip-chip die tilt must be <0.5°; all Cu pillars must show full solder cap wetting.',
          visualSignature: 'At >=45° tilt, left-row Cu pillars are visibly compressed while right-row pillars show elongated stretched/starved solder caps.',
          obliqueNote: 'Oblique tilt >=45° directly reveals bump-height gradient left-to-right.',
          criteriaRule: 'REJECT — Over-compressed left-side bridging risk + starved right-side open risk.',
          followOnFa: '55° oblique X-ray measurement + cross-section bump-height profile.',
          rootCause: 'Unleveled TCB bond-head chuck or debris on collet.'
        },
        {
          id: 'fc_tsv_void_crack',
          name: '4. 2.5D Interposer TSV Copper-Fill Seam Void & RDL Crack',
          isHealthy: false,
          severity: 'REJECT',
          requiresObliqueDeg: 0,
          optimalSliceZ: 62,
          voidTotalPct: 26,
          voidSinglePct: 20,
          specLimitText: 'JEDEC JESD22 / MIL-PRF-38535: TSV copper-fill must be free of centerline pinch-off seam voids and RDL cracks.',
          visualSignature: 'Bright vertical keyhole/seam void inside dense Cu TSV column plus hairline RDL trace crack at CT Z=62%.',
          obliqueNote: 'CT Z-slice at Z=62% isolates interposer RDL plane from overlying micro-bumps.',
          criteriaRule: 'REJECT — Cu-pumping extrusion or open TSV interconnect under thermal cycling.',
          followOnFa: '3D-CT laminography + FIB/SEM cross-section of suspect TSV.',
          rootCause: 'Sub-conformal copper electroplating chemistry pinching off TSV mouth before bottom fill.'
        }
      ]
    }
  ];

  function computeVoidMetrics(jointDiamUm, voidDiamsUm, specTier) {
    var jD = Math.max(10, Number(jointDiamUm) || 450);
    var jointAreaUm2 = Math.PI * Math.pow(jD * 0.5, 2);
    var diams = Array.isArray(voidDiamsUm) ? voidDiamsUm : [];
    var totalVoidAreaUm2 = 0;
    var maxSingleArea = 0;
    var count = 0;
    for (var i = 0; i < diams.length; i += 1) {
      var d = Math.max(0, Number(diams[i]) || 0);
      if (d <= 0) continue;
      count += 1;
      var a = Math.PI * Math.pow(d * 0.5, 2);
      totalVoidAreaUm2 += a;
      if (a > maxSingleArea) maxSingleArea = a;
    }
    var totalVoidPct = roundTo((totalVoidAreaUm2 / jointAreaUm2) * 100, 1);
    var maxSingleVoidPct = roundTo((maxSingleArea / jointAreaUm2) * 100, 1);
    var isSpace = specTier === 'mil_space';
    var limitTotalPct = isSpace ? 15 : 25;
    var limitSinglePct = isSpace ? 10 : 20;
    var verdict = (totalVoidPct <= limitTotalPct && maxSingleVoidPct <= limitSinglePct) ? 'PASS' : 'FAIL';
    return {
      jointAreaUm2: Math.round(jointAreaUm2),
      totalVoidAreaUm2: Math.round(totalVoidAreaUm2),
      totalVoidPct: totalVoidPct,
      maxSingleVoidPct: maxSingleVoidPct,
      voidCount: count,
      limitTotalPct: limitTotalPct,
      limitSinglePct: limitSinglePct,
      verdict: verdict,
      summary: verdict + ' — Total ' + totalVoidPct + '% (limit <=' + limitTotalPct + '%), Max Single ' + maxSingleVoidPct + '% (limit <=' + limitSinglePct + '%)'
    };
  }

  function computeGeometricMagnification(sddMm, sodMm, focalSpotUm, detectorPitchUm) {
    var sdd = clamp(Number(sddMm) || 600, 50, 1500);
    var sod = clamp(Number(sodMm) || 40, 2, sdd - 1);
    var fs = clamp(Number(focalSpotUm) || 2.0, 0.3, 50);
    var pitch = clamp(Number(detectorPitchUm) || 127, 20, 400);
    var magnification = roundTo(sdd / sod, 2);
    var penumbraUm = roundTo(fs * Math.max(0, magnification - 1), 2);
    var effectivePixelUm = roundTo(pitch / magnification, 2);
    var totalBlurUm = roundTo(Math.hypot(penumbraUm, effectivePixelUm), 2);
    var resolves25umWire = totalBlurUm <= 18;
    var resolves5umCrack = totalBlurUm <= 5.5;
    var recommendation = resolves5umCrack
      ? 'Sub-5 um crack & 25 um wire resolution achieved.'
      : (resolves25umWire
        ? 'Resolves 25 um Au wires (MIL-STD-883 TM 2012); reduce focal spot or optimize SOD for <5 um MLCC cracks.'
        : 'Excessive geometric unsharpness (' + totalBlurUm + ' um). Reduce magnification or switch to <2 um nanofocus spot.');
    return {
      magnification: magnification,
      penumbraUm: penumbraUm,
      effectivePixelUm: effectivePixelUm,
      totalBlurUm: totalBlurUm,
      resolves25umWire: resolves25umWire,
      resolves5umCrack: resolves5umCrack,
      recommendation: recommendation
    };
  }

  function computeStackTransmission(layers, kv) {
    var list = Array.isArray(layers) ? layers : [];
    var k = clamp(Number(kv) || 105, 40, 160);
    var totalTrans = 1.0;
    var layerDetails = [];
    for (var i = 0; i < list.length; i += 1) {
      var l = list[i];
      var tr = computeAttenuation(l.materialId, l.thicknessMm, k);
      totalTrans *= tr;
      layerDetails.push({ materialId: l.materialId, thicknessMm: l.thicknessMm, trans: tr });
    }
    var curve = [];
    for (var ck = 45; ck <= 160; ck += 15) {
      var ct = 1.0;
      for (var j = 0; j < list.length; j += 1) {
        ct *= computeAttenuation(list[j].materialId, list[j].thicknessMm, ck);
      }
      curve.push({ kv: ck, trans: roundTo(ct, 4) });
    }
    return {
      kv: k,
      totalTrans: roundTo(totalTrans, 4),
      totalPct: roundTo(totalTrans * 100, 1),
      layerDetails: layerDetails,
      curve: curve
    };
  }

  function computeXrayTidDose(kv, ua, sodMm, exposureSec, filterMmCu) {
    var k = clamp(Number(kv) || 110, 40, 160);
    var u = clamp(Number(ua) || 120, 10, 500);
    var sod = clamp(Number(sodMm) || 50, 3, 500);
    var sec = clamp(Number(exposureSec) || 60, 1, 7200);
    var cu = clamp(Number(filterMmCu) || 0, 0, 3.0);
    var doseRateRadSec = roundTo(0.85 * (u / 100) * Math.pow(k / 90, 2) * Math.pow(100 / sod, 2) * Math.exp(-cu * 3.8), 2);
    var totalDoseRad = roundTo(doseRateRadSec * sec, 1);
    var totalDoseKrad = roundTo(totalDoseRad / 1000, 3);
    var riskLevel = totalDoseRad > 2000 ? 'CRITICAL_TID' : (totalDoseRad >= 100 ? 'CAUTION_NVM' : 'SAFE');
    var guidance = riskLevel === 'CRITICAL_TID'
      ? 'CRITICAL (>2 krad(Si)): High risk of Flash/EEPROM charge loss & CMOS Vth drift! Add >=0.5 mm Cu filter, increase SOD, or shorten CT scan.'
      : (riskLevel === 'CAUTION_NVM'
        ? 'CAUTION (100–2000 rad(Si)): Acceptable for passive/discrete parts, but add >=0.3 mm Cu filter for flight Flash/NVM/FPGA (IPC/JEDEC JEP132).'
        : 'SAFE (<100 rad(Si)): Negligible Total Ionizing Dose; safe for active flight electronics.');
    return {
      doseRateRadSec: doseRateRadSec,
      totalDoseRad: totalDoseRad,
      totalDoseKrad: totalDoseKrad,
      riskLevel: riskLevel,
      guidance: guidance
    };
  }

  var XRAY_TUTORIALS = [
    {
      id: 'tut_physics',
      title: '1. X-Ray Physics & Beer-Lambert Contrast',
      badge: 'FUNDAMENTALS',
      specRef: 'MIL-STD-883 TM 2012',
      summary: 'Understand why Gold (Z=79) and SnPb Solder (Z=62) cast deep dark shadows while Aluminum wire (Z=13) and Air voids transmit brightly.',
      keyFormulas: [
        'I = I0 * exp(-mu * x)   |   mu ~ rho * Z^4 / E^3',
        'Higher kV = deeper penetration, LOWER material contrast',
        'Higher uA = higher photon flux, LOWER quantum grain noise (1/sqrt(uA))'
      ],
      checklistSteps: [
        'Start at the lowest kV that penetrates the thickest metal layer without saturating black.',
        'Increase tube current (uA) or frame averaging to suppress quantum mottle before raising kV.',
        'Never expect 1-mil Al wirebonds (Z=13) inside Kovar cans (Z=27) to be clearly visible — Aluminum is nearly X-ray transparent.',
        'Use the Line-Profile Densitometer to verify >=15% transmission delta between defect and surrounding bulk.'
      ],
      proTip: 'If a BGA or Power MOSFET looks uniformly pitch black, raise kV (+20 kV). If thin Au wires wash out into gray, lower kV (-15 kV).',
      demoPreset: { commodityId: 'pem', modeId: 'pem_wire_sweep_short', kv: 85, tiltDeg: 0, ctSliceEnabled: false, ctSlicePct: 50 }
    },
    {
      id: 'tut_oblique',
      title: '2. The Oblique Tilt Revolution — Why 0° Nadir Lies',
      badge: 'CRITICAL SKILL',
      specRef: 'IPC-7095 / IPC-A-610',
      summary: 'A vertical open joint (BGA Head-in-Pillow, Flip-Chip cold bump, or 42% PTH barrel fill) projects an identical circular shadow to a good joint at 0° top-down.',
      keyFormulas: [
        'Apparent PTH Fill Height: h_true = L_projected / sin(theta_tilt)',
        'Mandatory Oblique Angle: theta >= 45 deg (50–60 deg optimal)'
      ],
      checklistSteps: [
        'Always inspect perimeter BGA rows and corner Flip-Chip bumps at 45°–60° oblique tilt.',
        'Look for the "snowman" or peanut waist indicating an un-coalesced Head-in-Pillow interface.',
        'On PTH headers, measure solder rise from the bottom land up the barrel wall at 55° tilt (>=75% for Class 3).',
        'Combine oblique tilt with 360° azimuth yaw rotation to check all 4 package edges.'
      ],
      proTip: 'Toggle between 0° Nadir and 55° Oblique on the BGA HiP or PCB PTH scenario in this lab to see the hidden defect appear instantly.',
      demoPreset: { commodityId: 'bga', modeId: 'bga_head_in_pillow', kv: 105, tiltDeg: 55, ctSliceEnabled: false, ctSlicePct: 28 }
    },
    {
      id: 'tut_ct',
      title: '3. 2D Real-Time vs. 2.5D Oblique vs. 3D-CT Laminography',
      badge: 'ADVANCED 3D',
      specRef: 'IPC-7095 / NASA-HDBK-8739',
      summary: 'Double-sided PCBs, PoP packages, and VIPPOs superimpose components in 2D transmission. Digital Tomosynthesis / CT Laminography isolates a single Z-plane.',
      keyFormulas: [
        '2D Nadir: Fastest (1 sec) — best for die-attach voids, wire sweep, PIND',
        '3D-CT Z-Slice: Isolates exact Z-depth (PCB pad Z=28% vs. Clip Z=68% vs. RDL Z=62%)'
      ],
      checklistSteps: [
        'Use 2D real-time first to scan the full lot and flag suspect regions.',
        'Enable 3D-CT Z-Slice when overlapping copper planes or back-side components mask the region of interest.',
        'Sweep Z-Slice from Z=25% (PCB land) to Z=75% (package/clip land) to pinpoint which interface holds a void.',
        'Watch for beam-hardening streak artifacts around dense tantalum slugs or large copper buses.'
      ],
      proTip: 'On Power MOSFETs, Z=40% isolates die-attach solder voids while Z=68% isolates the upper copper source-clip solder joint.',
      demoPreset: { commodityId: 'power', modeId: 'power_clip_void_crack', kv: 120, tiltDeg: 35, ctSliceEnabled: true, ctSlicePct: 68 }
    },
    {
      id: 'tut_883',
      title: '4. MIL-STD-883 TM 2012 & IQI Penetrameter Qualification',
      badge: 'MIL-SPEC SOP',
      specRef: 'MIL-STD-883 TM 2012 / TM 2076',
      summary: 'Qualification of military/space radiographic setups requires Image Quality Indicators (IQI) proving the system resolves 25 um (1 mil) gold wire and 2% thickness steps.',
      keyFormulas: [
        'Penumbra Unsharpness: U_g = F * (M - 1)   where M = SDD / SOD',
        'Total Blur: U_total = sqrt(U_g^2 + (PixelPitch / M)^2)'
      ],
      checklistSteps: [
        'Run flat-field (gain) and dark-field (offset) detector calibration at the target kV before imaging.',
        'Place an IQI / penetrameter coupon (12.5 um, 25 um, 50 um Au wires) in the beam edge.',
        'Verify the 25 um (1 mil) Au wire and 50 um calibration spheres are sharply resolved at working magnification.',
        'Capture orthogonal X, Y, and Z-axis views for hermetic hybrids (TM 2012) and axial diodes (TM 2076).'
      ],
      proTip: 'Turn on the IQI Phantom button on the stage toolbar and tune kV/Contrast to see how 12.5–75 um calibration wires respond.',
      demoPreset: { commodityId: 'hermetic', modeId: 'hermetic_pind_particle', kv: 120, tiltDeg: 15, ctSliceEnabled: false, ctSlicePct: 50 }
    },
    {
      id: 'tut_tid',
      title: '5. Protecting Flight Hardware from X-Ray TID Damage',
      badge: 'FLIGHT SAFETY',
      specRef: 'IPC/JEDEC JEP132 / NASA-HDBK',
      summary: 'Long high-flux 3D-CT scans can deliver >2,000 rad(Si) to sensitive Flash, EEPROM, MRAM, or unhardened CMOS, causing threshold shifts and bit flips.',
      keyFormulas: [
        'Dose Rate ~ uA * (kV/90)^2 * (100/SOD)^2 * exp(-3.8 * t_Cu_mm)',
        'Flight NVM Caution: >=100 rad(Si)   |   Critical TID: >2,000 rad(Si)'
      ],
      checklistSteps: [
        'Always calculate expected Total Ionizing Dose (TID) before running a 3D-CT scan on programmed flight NVM.',
        'Insert a 0.5–1.0 mm Copper (or Cu+Al) beam-hardening filter at the tube exit to strip low-energy soft X-rays.',
        'Keep SOD >= 40 mm when possible; moving from 10 mm to 40 mm cuts dose rate by 16x (inverse-square law!).',
        'Verify Flash/EEPROM checksums post-CT if total exposure exceeded 100 rad(Si).'
      ],
      proTip: 'Use the X-Ray TID Radiation Gatekeeper in the Calculators tab to verify your Cu filter thickness before scanning flight FPGAs.',
      demoPreset: { commodityId: 'flipchip', modeId: 'fc_tsv_void_crack', kv: 95, tiltDeg: 0, ctSliceEnabled: true, ctSlicePct: 62 }
    },
    {
      id: 'tut_modality',
      title: '6. Modality Selection: X-Ray vs. C-SAM vs. DPA',
      badge: 'FA STRATEGY',
      specRef: 'MIL-STD-883 / J-STD-020',
      summary: 'X-Ray detects density/thickness differences (Z & path length). It CANNOT reliably detect zero-volume planar delaminations — that is where C-SAM wins.',
      keyFormulas: [
        'X-Ray Excels: Solder voids, HiP, wire sweep, PIND, PTH fill, MLCC cracks, crimps',
        'C-SAM Excels: Zero-gap mold-to-die delamination, popcorn cracks, flip-chip underfill voids'
      ],
      checklistSteps: [
        'Run Real-Time X-Ray before C-SAM on hermetic parts or wire-bonded PEMs to document bond sweep and solder integrity.',
        'Never clear a PEM IC for "zero delamination" using X-ray alone — a tight 0.1 um air gap has zero X-ray attenuation delta.',
        'If X-ray flags a 45° MLCC flex crack or 42% PTH fill, confirm non-destructively at multiple angles before destructive cross-section DPA.',
        'Export the calibrated MD/CSV radiographic report with kV, uA, tilt angle, and IQI verification for MRB review.'
      ],
      proTip: 'Check the Artifacts & False-Call Guide tab to avoid common traps like blaming Al wire invisibility or TiO2 silkscreen ink on a defect.',
      demoPreset: { commodityId: 'capacitors', modeId: 'cap_flex_crack', kv: 125, tiltDeg: 30, ctSliceEnabled: false, ctSlicePct: 50 }
    }
  ];

  var XRAY_SPEC_MATRIX = [
    { standard: 'IPC-7095 Class 3', commodity: 'BGA / CCGA', feature: 'Solder Ball Voiding', class2: '<=30% area', class3: '<=25% area', space: '<=15% total / <=10% pad', view: '0° Nadir + 45° Tilt' },
    { standard: 'IPC-7095 / J-STD-001ES', commodity: 'BGA / CCGA', feature: 'Head-in-Pillow / NWO', class2: '0% allowed', class3: '0% allowed', space: '0% allowed', view: '>=45° Oblique Mandatory' },
    { standard: 'MIL-STD-883 TM 2012', commodity: 'PEM / Hermetic', feature: 'Die-Attach Voiding', class2: '<=30% total', class3: '<=25% total / <=15% single', space: '<=15% total / <=10% single', view: '0° Nadir / CT Z=25%' },
    { standard: 'MIL-STD-883 TM 2012', commodity: 'PEM IC', feature: 'Gold Wire Sweep', class2: '<15% span', class3: '<10% span / >=1D clear', space: '<=5% span / >=2D clear', view: '0° Nadir + 25° Tilt' },
    { standard: 'MIL-STD-883 TM 2012', commodity: 'Hermetic Hybrid', feature: 'PIND / Loose Particles', class2: 'N/A', class3: '0 particles >25 um', space: '0 loose particles', view: 'X/Y/Z Orthogonal + Tilt' },
    { standard: 'MIL-STD-883 TM 2012', commodity: 'Hermetic Hybrid', feature: 'AuSn Lid Seal Void', class2: 'N/A', class3: '<=35% wall width', space: '<=25% wall / 0% continuous', view: '0° Nadir / CT Z=82%' },
    { standard: 'MIL-STD-981 / App B', commodity: 'Magnetics', feature: 'Ferrite Core Crack', class2: '0% through-crack', class3: '0% cracks', space: '0% cracks / chips', view: '0° + 35° Tilt' },
    { standard: 'MIL-STD-981 / App B', commodity: 'Magnetics', feature: 'Crossed / Buried Splice', class2: 'Documented', class3: '0% unapproved splice', space: '0% buried splices', view: '0° + 30° Tilt' },
    { standard: 'MIL-STD-750 TM 2076', commodity: 'Power Discrete', feature: 'Thermal Die-Attach Void', class2: '<=25% total', class3: '<=15% total / <=10% single', space: '<=10% total / <=5% single', view: '0° Nadir / CT Z=40%' },
    { standard: 'MIL-STD-750 TM 2076', commodity: 'Axial Glass Diode', feature: 'Dumet Plug / Die Align', class2: 'Centered <=25%', class3: 'Centered / 0% chip', space: 'Full contact / 0% chip', view: '0° + 90° Axial Rotation' },
    { standard: 'MIL-PRF-32535 / 55681', commodity: 'MLCC Capacitor', feature: 'Flex Crack / Delam', class2: '0% cracks', class3: '0% cracks / 0% delam', space: '0% cracks / delam >=2 layers', view: '25°–40° Oblique Tilt' },
    { standard: 'MIL-PRF-55365', commodity: 'Tantalum CWR29', feature: 'Anode Riser & Slug', class2: 'Intact weld', class3: 'Centered / 0% riser kink', space: 'Centered / 0% riser crack', view: '130–145 kV + 90° Rot' },
    { standard: 'IPC-6012 / J-STD-001ES', commodity: 'PCB PTH Barrel', feature: 'Vertical Solder Fill', class2: '>=50% (or 75%)', class3: '>=75% vertical fill', space: '>=75% Class 3 Space', view: '>=45° Oblique Mandatory' },
    { standard: 'IPC-6012 Class 3/A', commodity: 'Multilayer PCB', feature: 'Annular Ring Breakout', class2: '<=90° breakout', class3: '0% breakout (>=25 um)', space: '0% breakout (>=50 um)', view: 'CT Z-Slice Inner Layer' },
    { standard: 'AS39029 / NASA-8739.4', commodity: 'Crimp / Coax', feature: 'Wire Insertion & Whisker', class2: 'Visible in hole', class3: 'Full hole / 0% whisker', space: 'Full hole / 0% whisker', view: '0° + 45° Barrel Rot' },
    { standard: 'MIL-PRF-39016 / 38535', commodity: 'Relays / Flip-Chip', feature: 'PIND / Cold Bump / TSV', class2: '<=20% bump void', class3: '0% PIND / 0% cold bump', space: '0% PIND / 0% TSV seam', view: '130 kV (Relay) / 50° (FC)' }
  ];

  var XRAY_ARTIFACTS_GUIDE = [
    {
      id: 'art_vippo',
      title: 'Via-in-Pad (VIPPO) Plated Barrel Ghosting',
      looksLike: 'A sharp dark ring or bright central dot inside a BGA ball that looks like a huge 40% macro-void.',
      trueCause: 'The underlying PCB pad sits directly over a hollow copper VIPPO barrel filled with low-Z epoxy.',
      howToVerify: 'Tilt 45°–55° or run a CT Z-slice: a true BGA ball void moves WITH the solder sphere, whereas a VIPPO barrel extends downward into the PCB.',
      demoPreset: { commodityId: 'pcb_pth', modeId: 'pcb_via_in_pad_void', kv: 95, tiltDeg: 45, ctSliceEnabled: false, ctSlicePct: 50 }
    },
    {
      id: 'art_double_sided',
      title: 'Double-Sided PCB Component Shadowing',
      looksLike: 'Weird rectangular bars, capacitor plates, or extra leads appearing straight through a QFN or BGA.',
      trueCause: '2D transmission X-ray sums all Z-layers simultaneously — a decoupling capacitor on the bottom of the PCB overlays the top-side IC.',
      howToVerify: 'Rotate azimuth yaw or enable 3D-CT Laminography to slice at the exact Z-height of the top package.',
      demoPreset: { commodityId: 'bga', modeId: 'bga_healthy', kv: 105, tiltDeg: 42, ctSliceEnabled: true, ctSlicePct: 50 }
    },
    {
      id: 'art_al_wire',
      title: 'Aluminum Bond Wire "Missing Wire" False Call',
      looksLike: 'Wire bonds appear completely missing inside a hermetic hybrid or TO-254 power MOSFET.',
      trueCause: 'Aluminum (Z=13) has nearly the same X-ray attenuation as silicon/alumina, making 1-mil Al wires virtually invisible at >100 kV.',
      howToVerify: 'Check part drawing for Au vs. Al wire metallurgy; lower kV (65–80 kV) and use Emboss edge-enhancement or optical pre-cap records.',
      demoPreset: { commodityId: 'power', modeId: 'power_healthy', kv: 120, tiltDeg: 0, ctSliceEnabled: false, ctSlicePct: 50 }
    },
    {
      id: 'art_beam_hardening',
      title: 'Beam-Hardening Streaks & Cupping',
      looksLike: 'Bright radiating streaks or dark false bands next to dense Tantalum slugs or Kovar walls.',
      trueCause: 'Polychromatic X-rays lose low-energy photons preferentially in ultra-dense Z=73 Ta or Z=62 solder, skewing CT back-projection.',
      howToVerify: 'Add a 0.5 mm Cu beam-hardening filter, raise kV (130–145 kV), and inspect from orthogonal angles.',
      demoPreset: { commodityId: 'capacitors', modeId: 'cap_ta_riser_crack', kv: 135, tiltDeg: 20, ctSliceEnabled: false, ctSlicePct: 50 }
    },
    {
      id: 'art_penumbra',
      title: 'Focal-Spot Penumbra Washing Out 5 um Cracks',
      looksLike: 'An MLCC with known board-flex leakage looks blurry and crack-free at high magnification.',
      trueCause: 'Geometric unsharpness U_g = F*(M-1) exceeds the 5 um crack width when using a >5 um focal spot at high magnification.',
      howToVerify: 'Use the Geometric Magnification Calculator, lower focal spot to <=1–2 um nanofocus, and align beam parallel to the 45° crack plane.',
      demoPreset: { commodityId: 'capacitors', modeId: 'cap_flex_crack', kv: 125, tiltDeg: 35, ctSliceEnabled: false, ctSlicePct: 50 }
    },
    {
      id: 'art_tio2',
      title: 'TiO2 / BaSO4 Silkscreen Legend Ghosting',
      looksLike: 'Faint bright/dark blobs or lines across PCB inner traces.',
      trueCause: 'Heavy white PCB silkscreen ink contains Titanium Dioxide (Z=22) or Barium Sulfate (Z=56), casting faint radiographic text shadows.',
      howToVerify: 'Compare 0° radiograph directly against optical top-side photo of the PCB legend.',
      demoPreset: { commodityId: 'pcb_pth', modeId: 'pcb_healthy', kv: 95, tiltDeg: 0, ctSliceEnabled: false, ctSlicePct: 50 }
    },
    {
      id: 'art_hip_vs_hourglass',
      title: 'Normal BGA Barrel Collapse vs. True HiP',
      looksLike: 'Tilted outer BGA balls look slightly oval or offset from their pads at 55° tilt.',
      trueCause: 'Parallax projection of normal vertical ball height vs. pad plane creates an oval silhouette — not necessarily a Head-in-Pillow defect.',
      howToVerify: 'Look specifically for a pinched horizontal bright cleft or double-sphere "snowman" waist at the PCB pad interface.',
      demoPreset: { commodityId: 'bga', modeId: 'bga_head_in_pillow', kv: 105, tiltDeg: 55, ctSliceEnabled: false, ctSlicePct: 50 }
    },
    {
      id: 'art_gain_pixel',
      title: 'Uncalibrated Detector Dead-Pixel / Gain Spots',
      looksLike: 'Tiny pinpoint 1–2 px bright "void" dots in the exact same screen coordinates across every part.',
      trueCause: 'Stale CsI flat-panel detector gain/offset map or single hot detector pixel.',
      howToVerify: 'Jog the XY stage slightly: a real part defect moves with the device; a detector artifact stays fixed on the monitor.',
      demoPreset: { commodityId: 'hermetic', modeId: 'hermetic_solder_ball_splatter', kv: 120, tiltDeg: 0, ctSliceEnabled: false, ctSlicePct: 50 }
    }
  ];

  function getCommodityById(id) {
    for (var i = 0; i < XRAY_COMMODITIES.length; i += 1) {
      if (XRAY_COMMODITIES[i].id === id) return XRAY_COMMODITIES[i];
    }
    return XRAY_COMMODITIES[0];
  }

  function getModeById(commodityId, modeId) {
    var comm = getCommodityById(commodityId);
    for (var i = 0; i < comm.modes.length; i += 1) {
      if (comm.modes[i].id === modeId) return comm.modes[i];
    }
    return comm.modes[0];
  }

  var XRAY_REALISM_TIERS = [
    {
      id: 'obvious',
      name: 'Textbook / Extreme',
      badge: 'TRAINING',
      crackWidthScale: 1.05,
      crackStrengthScale: 0.92,
      voidRadiusScale: 1.05,
      voidStrengthScale: 0.92,
      geometryScale: 1.05,
      voidPctScale: 1.0,
      blindBonusPts: 100,
      description: 'High-contrast textbook defects for learning visual signatures.'
    },
    {
      id: 'realistic',
      name: 'Production Realistic',
      badge: 'PRODUCTION',
      crackWidthScale: 0.56,
      crackStrengthScale: 0.52,
      voidRadiusScale: 0.72,
      voidStrengthScale: 0.56,
      geometryScale: 0.62,
      voidPctScale: 0.85,
      blindBonusPts: 150,
      description: 'Realistic microfocus radiographic contrast requiring proper kV, tilt, and W/L tuning.'
    },
    {
      id: 'expert',
      name: 'Expert Eye / Subtle',
      badge: 'EXPERT EYE',
      crackWidthScale: 0.34,
      crackStrengthScale: 0.30,
      voidRadiusScale: 0.50,
      voidStrengthScale: 0.34,
      geometryScale: 0.38,
      voidPctScale: 0.62,
      blindBonusPts: 250,
      description: 'Subtle hairline cracks, 25–35 um micro-PIND, and borderline Class 3/Space voids; use Emboss LUT, 165% Contrast, 2.5x Loupe, and Densitometer.'
    }
  ];

  function getRealismTier(id) {
    for (var i = 0; i < XRAY_REALISM_TIERS.length; i += 1) {
      if (XRAY_REALISM_TIERS[i].id === id) return XRAY_REALISM_TIERS[i];
    }
    return XRAY_REALISM_TIERS[1]; // default 'realistic'
  }

  function evaluateXrayInspection(params) {
    var p = params || {};
    var comm = getCommodityById(p.commodityId);
    var mode = getModeById(comm.id, p.modeId);
    var kv = clamp(Number(p.kv !== undefined ? p.kv : comm.recKv) || comm.recKv, 40, 160);
    var tiltDeg = clamp(Number(p.tiltDeg !== undefined ? p.tiltDeg : 0) || 0, 0, 70);
    var ctOn = Boolean(p.ctSliceEnabled);
    var specTier = p.specTier === 'mil_space' ? 'mil_space' : 'ipc_class3';
    var realismTier = getRealismTier(p.defectIntensity);

    var visibilityStatus = 'OPTIMAL';
    var guidance = 'Optimal kV (' + kv + ' kV) and detector geometry (' + tiltDeg + '°) for ' + comm.shortName + '.';

    if (mode.requiresObliqueDeg > 0 && tiltDeg < mode.requiresObliqueDeg - 5 && !ctOn) {
      visibilityStatus = 'HIDDEN_NEED_OBLIQUE';
      guidance = '⚠ BLIND SPOT AT ' + tiltDeg + '° NADIR: ' + mode.obliqueNote + ' Increase Oblique Tilt to >= ' + mode.requiresObliqueDeg + '° (or enable 3D-CT Z-Slice)!';
    } else if (kv < comm.recKv - 35) {
      visibilityStatus = 'UNDER_PENETRATED';
      guidance = 'Under-penetrated at ' + kv + ' kV: Dense metal features look uniformly dark. Increase tube voltage toward ' + comm.recKv + ' kV.';
    } else if (kv > comm.recKv + 45) {
      visibilityStatus = 'OVER_PENETRATED';
      guidance = 'Over-penetrated at ' + kv + ' kV: Low-Z wires/voids lose contrast. Lower tube voltage toward ' + comm.recKv + ' kV.';
    }

    var effVoidTotalPct = mode.isHealthy
      ? mode.voidTotalPct
      : Math.max(mode.voidTotalPct > 0 ? 4 : 0, Math.round(mode.voidTotalPct * realismTier.voidPctScale));
    var effVoidSinglePct = mode.isHealthy
      ? mode.voidSinglePct
      : Math.max(mode.voidSinglePct > 0 ? 3 : 0, Math.round(mode.voidSinglePct * realismTier.voidPctScale));

    var maxTotal = specTier === 'mil_space' ? 15 : 25;
    var maxSingle = specTier === 'mil_space' ? 10 : 20;
    var voidFail = effVoidTotalPct > maxTotal || effVoidSinglePct > maxSingle;
    var verdict = (mode.isHealthy && !voidFail) ? 'PASS' : 'FAIL';

    var borderlineAlert = (!mode.isHealthy && effVoidTotalPct > 15 && effVoidTotalPct <= 25)
      ? 'BORDERLINE SPACE vs. CLASS 3: Passes IPC-7095 Class 3 (<=25%) but FAILS MIL-STD-883 / NASA Space (<=15%)!'
      : '';
    var expertTip = realismTier.id === 'expert'
      ? 'Expert Eye Tip: Switch Display Palette to "High-Contrast Edge-Enhanced Film (Emboss)", boost W/L Contrast to 160–180%, and sweep the 2.5x Loupe & Densitometer across suspect zones.'
      : '';

    var voidAssessment = effVoidTotalPct + '% total / ' + effVoidSinglePct + '% max single void (Spec limit: <=' + maxTotal + '% total, <=' + maxSingle + '% single)';

    return {
      commodity: comm,
      mode: mode,
      kv: kv,
      tiltDeg: tiltDeg,
      ctSliceEnabled: ctOn,
      specTier: specTier,
      realismTier: realismTier,
      effVoidTotalPct: effVoidTotalPct,
      effVoidSinglePct: effVoidSinglePct,
      borderlineAlert: borderlineAlert,
      expertTip: expertTip,
      visibilityStatus: visibilityStatus,
      verdict: verdict,
      voidAssessment: voidAssessment,
      guidance: guidance
    };
  }

  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function buildXrayReportMarkdown(ev, state) {
    var e = ev || evaluateXrayInspection(state);
    var st = state || {};
    var comm = e.commodity;
    var mode = e.mode;
    var blind = Boolean(st.blindActive);
    var modeLabel = blind ? '[Hidden in Blind Audit Mode]' : mode.name;
    var specLabel = e.specTier === 'mil_space'
      ? 'MIL-STD-883 TM 2012 / NASA Space (Class S/K)'
      : 'IPC-7095 / IPC-6012 Class 3 (Avionics/Defense)';
    var lines = [
      '# Real-Time X-Ray & CT Laminography Inspection Report',
      '',
      '- **Commodity Family:** ' + comm.name,
      '- **Inspection Scenario / Mode:** ' + modeLabel,
      '- **Defect Realism Tier:** ' + (e.realismTier ? e.realismTier.name : 'Production Realistic'),
      '- **Governing Standard:** ' + comm.governingSpec + ' (' + specLabel + ')',
      '- **Tube Settings:** ' + e.kv + ' kV / ' + (st.ua || 120) + ' uA · Window Contrast ' + (st.contrast || 120) + '% · Brightness ' + (st.brightness || 0),
      '- **Detector Geometry:** Oblique Tilt ' + e.tiltDeg + ' deg · Azimuth ' + Math.round(st.yawDeg || 0) + ' deg · ' + (e.ctSliceEnabled ? ('3D-CT Z-Slice ' + (st.ctSlicePct || 50) + '%') : '2D Real-Time') + ' · Palette ' + String(st.palette || 'standard').toUpperCase(),
      '- **Imaging Visibility:** ' + e.visibilityStatus,
      '- **Measured Voiding:** ' + e.voidAssessment,
      '- **Disposition Verdict:** ' + e.verdict,
      '',
      '## Inspection Guidance',
      e.guidance,
      ''
    ];
    if (!blind) {
      lines.push('## Acceptance Criteria & Forensic Details');
      lines.push('- **Spec Limit:** ' + mode.specLimitText);
      lines.push('- **Criteria Rule:** ' + mode.criteriaRule);
      lines.push('- **Visual Signature:** ' + mode.visualSignature);
      lines.push('- **Oblique / CT Strategy:** ' + mode.obliqueNote);
      lines.push('- **Root Cause:** ' + mode.rootCause);
      lines.push('- **Follow-On FA Verification:** ' + mode.followOnFa);
    }
    return lines.join('\n');
  }

  function buildXrayReportCsv(ev, state) {
    var e = ev || evaluateXrayInspection(state);
    var st = state || {};
    var comm = e.commodity;
    var mode = e.mode;
    var blind = Boolean(st.blindActive);
    var headers = [
      'Commodity', 'Mode', 'RealismTier', 'GoverningSpec', 'SpecTier', 'Tube_kV', 'Tube_uA',
      'Contrast_Pct', 'Brightness', 'Tilt_Deg', 'Azimuth_Deg', 'CT_Slice_Pct',
      'Palette', 'VisibilityStatus', 'VoidTotal_Pct', 'VoidSingle_Pct',
      'Verdict', 'SpecLimit', 'RootCause', 'FollowOnFA'
    ];
    var row = [
      comm.name,
      blind ? '[Blind Audit Mode]' : mode.name,
      e.realismTier ? e.realismTier.name : 'Production Realistic',
      comm.governingSpec,
      e.specTier,
      e.kv,
      st.ua || 120,
      st.contrast || 120,
      st.brightness || 0,
      e.tiltDeg,
      Math.round(st.yawDeg || 0),
      e.ctSliceEnabled ? (st.ctSlicePct || 50) : 'OFF',
      String(st.palette || 'standard').toUpperCase(),
      e.visibilityStatus,
      e.effVoidTotalPct,
      e.effVoidSinglePct,
      e.verdict,
      blind ? '[Hidden]' : mode.specLimitText,
      blind ? '[Hidden]' : mode.rootCause,
      blind ? '[Hidden]' : mode.followOnFa
    ];
    return headers.map(csvCell).join(',') + '\n' + row.map(csvCell).join(',');
  }

  return {
    XRAY_MATERIALS: XRAY_MATERIALS,
    XRAY_COMMODITIES: XRAY_COMMODITIES,
    XRAY_REALISM_TIERS: XRAY_REALISM_TIERS,
    XRAY_TUTORIALS: XRAY_TUTORIALS,
    XRAY_SPEC_MATRIX: XRAY_SPEC_MATRIX,
    XRAY_ARTIFACTS_GUIDE: XRAY_ARTIFACTS_GUIDE,
    computeAttenuation: computeAttenuation,
    computeVoidMetrics: computeVoidMetrics,
    computeGeometricMagnification: computeGeometricMagnification,
    computeStackTransmission: computeStackTransmission,
    computeXrayTidDose: computeXrayTidDose,
    getCommodityById: getCommodityById,
    getModeById: getModeById,
    getRealismTier: getRealismTier,
    evaluateXrayInspection: evaluateXrayInspection,
    buildXrayReportMarkdown: buildXrayReportMarkdown,
    buildXrayReportCsv: buildXrayReportCsv
  };
}));
