/*
 * DLA MilSpec Finder — In-Depth Failure Analysis (FA) & MRB Investigation Workbench
 * Covers MIL-STD-1580, MIL-STD-883 TM 5003, J-STD-035, IPC-TM-650 & 8D Root Cause Analysis.
 * Strictly Physics-of-Failure & Failure Analysis (no counterfeit screening).
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var pdfApi = root.PdfReport || (typeof require === 'function' ? require('./pdf-report.js') : null);
  var diagApi = root.FaDiagnostics || (typeof require === 'function' ? require('./fa-diagnostics.js') : null);
  var api = factory(root, pdfApi, diagApi);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.FaWorkbench = api;
  }
}(function (root, PdfReport, diagApi) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function step(id, phase, title, spec, objective, destroysIfEarly, prereqIds) {
    return {
      id: id,
      phase: phase, // NDE | LOC | OPEN | DEST
      title: title,
      spec: spec,
      objective: objective,
      destroysIfEarly: destroysIfEarly || '',
      prereqIds: prereqIds || []
    };
  }

  var FA_SCENARIOS = [
    {
      id: 'eos_vs_esd',
      title: '1. IC / ASIC Short or Leakage — EOS vs. ESD (HBM/CDM) Differentiation',
      commodity: 'Monolithic IC / FPGA / Analog',
      symptoms: 'Elevated I_DDQ, shorted supply/I/O pin, functional lockup after board bring-up or test.',
      primarySpecs: ['MIL-STD-883 TM 5003', 'ANSI/ESDA/JEDEC JS-001/002', 'MIL-STD-1580'],
      physicsSummary: 'ESD delivers nanojoules–microjoules in <1–150 ns leaving sub-micron oxide pinholes or clamp filaments; EOS delivers millijoules–joules over µs–ms causing widespread metallization melting, charred mold, and fused bond wires.',
      commonTraps: 'Decapsulating a PEM before CSAM erases delamination evidence; mistaking secondary EOS thermal damage from latch-up for the primary trigger.',
      steps: [
        step('ext_opt', 'NDE', 'External Optical & Pin-Marking Log', 'MIL-STD-1580 / TM 2009', 'Document package cracks, burnt mold, solder splashes, and exact date/lot code before handling.', '', []),
        step('curve', 'NDE', 'Pin-by-Pin Curve Trace & I_DDQ Baseline', 'MIL-STD-883 TM 3015', 'Map shorted/leaky pins vs. Golden Sample; distinguish resistive short vs. diode shift.', '', ['ext_opt']),
        step('xray', 'NDE', 'Multi-Axis X-Ray (0°/90°) for Fused Wires', 'MIL-STD-883 TM 2012', 'Detect melted/vaporized bond wires (strong EOS indicator) before opening package.', '', ['ext_opt']),
        step('csam', 'NDE', 'C-SAM Acoustic Microscopy (if PEM)', 'J-STD-035', 'Capture die-top/paddle delamination before acid etching dissolves epoxy.', '', ['ext_opt']),
        step('emmi_lit', 'LOC', 'Lock-In Thermography (LIT) / EMMI / OBIRCH', 'FA Localization', 'Pinpoint hot-spot or photon-emission coordinate through backside/top silicon before stripping layers.', '', ['curve', 'xray', 'csam']),
        step('decap', 'OPEN', 'Laser + Acid Decapsulation / Hermetic Delid', 'MIL-STD-1580', 'Expose silicon die cleanly without etching Al bond pads or obscuring EOS char.', 'Dissolves mold compound & erases CSAM/RGA evidence if run before NDE.', ['curve', 'xray', 'csam', 'emmi_lit']),
        step('sem_delayer', 'DEST', 'SEM / EDS & Layer-by-Layer Delayering', 'MIL-STD-883 TM 2018', 'Image sub-micron gate-oxide pinholes (CDM/HBM) vs. melted Al/Si craters (EOS) and verify trace chemistry.', 'Destroys die metallization layers permanently.', ['decap'])
      ]
    },
    {
      id: 'wirebond_lift',
      title: '2. Wire-Bond Open / Intermittent — Code 4 Lift, Purple Plague & Heel Crack',
      commodity: 'Hermetic Hybrid / QML-V IC / Power Discrete',
      symptoms: 'Intermittent open at cold/hot temp, elevated contact resistance, or TM 2011 bond-pull failure.',
      primarySpecs: ['MIL-STD-883 TM 2011', 'MIL-STD-883 TM 2010', 'MIL-STD-883 TM 1018'],
      physicsSummary: 'Healthy wire bonds break mid-span (Code 2) or at the neck (Code 1). Code 4 ball lifts stem from pad fluorine/organic contamination or Au-Al Kirkendall voiding (AuAl₂ Purple Plague), while Code 3 heel tears result from steep loops or worn wedge tools.',
      commonTraps: 'Delidding BEFORE TM 1018 RGA destroys cavity moisture/gas proof; pulling all wires before photographing bond geometry.',
      steps: [
        step('wb_xray', 'NDE', '0°/90° X-Ray for Sagging/Lifted Loops', 'MIL-STD-883 TM 2012', 'Verify loop profile, swept wires, and lifted balls before opening lid.', '', []),
        step('wb_pind', 'NDE', 'PIND & Fine/Gross Leak (Hermetic)', 'MIL-STD-883 TM 2020 / 1014', 'Detect loose wire fragments or hermetic breach driving pad corrosion.', '', ['wb_xray']),
        step('wb_rga', 'OPEN', 'Internal Gas Analysis (RGA) Prior to Delid', 'MIL-STD-883 TM 1018', 'Measure H₂O (<5,000 ppmv), H₂, and halogens inside sealed cavity.', 'Delidding vents cavity gas permanently.', ['wb_pind']),
        step('wb_delid', 'OPEN', 'Mechanical Delid & TM 2010 Internal Visual', 'MIL-STD-883 TM 2010', 'Photograph ball squash (2×–5×), pad centering, and wedge heel tears before touching wires.', 'Vents cavity atmosphere (must follow RGA).', ['wb_xray', 'wb_pind', 'wb_rga']),
        step('wb_pull', 'DEST', 'TM 2011 Bond Pull & Failure-Mode Code Log', 'MIL-STD-883 TM 2011', 'Record gf force AND Code 1–5 failure mode on every wire.', 'Destroys wire loops.', ['wb_delid']),
        step('wb_fib', 'DEST', 'FIB Cross-Section & SEM/EDS of Pad Interface', 'MIL-STD-1580', 'Measure AuAl₂ IMC thickness, Kirkendall voids, and F/Cl contamination.', 'Destroys sampled bond pads.', ['wb_delid'])
      ]
    },
    {
      id: 'die_attach_thermal',
      title: '3. Power Device Over-Temp / Thermal Runaway — Die-Attach Voids & Delamination',
      commodity: 'Power MOSFET / LDO / Buck IC / Hybrid',
      symptoms: 'High T_J, premature thermal shutdown, R_DS(on) thermal drift, or cracked die corner.',
      primarySpecs: ['MIL-STD-883 TM 2012', 'MIL-STD-883 TM 2019', 'MIL-STD-883 TM 1012'],
      physicsSummary: 'Die-attach voids (>15% single / >50% corner) under power dice choke downward heat conduction, creating 30–60 °C local hotspots and cantilevering silicon corners until vertical cracks propagate.',
      commonTraps: 'Assuming a good perimeter epoxy fillet proves void-free attach; skipping ΔV_SD / Ψ_JT transient thermal verification before destructive shear.',
      steps: [
        step('da_therm', 'NDE', 'Transient Thermal (ΔV_SD / Ψ_JT) & IR Check', 'MIL-STD-883 TM 1012 / SPRA953', 'Quantify abnormal Z_th(t) rise in 1–50 ms die-attach time window.', '', []),
        step('da_xray', 'NDE', 'High-Mag X-Ray Void Mapping', 'MIL-STD-883 TM 2012', 'Quantify single-void % and corner-void area beneath die.', '', []),
        step('da_csam', 'NDE', 'C-SAM Acoustic Scan of Die-Attach Interface', 'J-STD-035', 'Detect zero-gap delaminations that X-ray absorption misses.', '', ['da_xray']),
        step('da_open', 'OPEN', 'Delid / Decap & Perimeter Fillet Audit', 'MIL-STD-883 TM 2010', 'Inspect fillet height (≥75%), Ag-epoxy bleed, and die cracks.', 'Opens package irreversibly.', ['da_therm', 'da_xray', 'da_csam']),
        step('da_shear', 'DEST', 'TM 2019 Die Shear & Cross-Section', 'MIL-STD-883 TM 2019', 'Measure shear kgf and inspect cohesive vs. adhesive separation & solder/epoxy thickness.', 'Destroys die & attach layer.', ['da_open'])
      ]
    },
    {
      id: 'mlcc_short',
      title: '4. MLCC Short / Low Insulation Resistance — Flex Crack vs. Intrinsic Delamination',
      commodity: 'Ceramic MLCC (MIL-PRF-32535 / 123 / 55681)',
      symptoms: 'Low IR, intermittent rail short, audible singing, or charred PCB beneath capacitor.',
      primarySpecs: ['MIL-PRF-32535', 'MIL-PRF-123', 'MIL-STD-1580'],
      physicsSummary: '45° tensile cracks from the solder fillet toe indicate PCB flex strain (depaneling, connector mating, CTE), whereas horizontal mid-body delaminations or voids point to intrinsic ceramic firing defects.',
      commonTraps: 'Desoldering the MLCC with excessive thermal shock creates new cracks; grinding past the crack plane before imaging.',
      steps: [
        step('mlcc_board', 'NDE', 'In-Situ Optical & Board-Location Mapping', 'IPC-A-610 / MIL-STD-1580', 'Photograph chip orientation relative to V-score, mounting bosses, and connectors BEFORE removal.', '', []),
        step('mlcc_elec', 'NDE', 'Low-Voltage Curve Trace & IR Measurement', 'MIL-STD-202 TM 302', 'Confirm resistive short without burning away delicate conductive filament.', '', ['mlcc_board']),
        step('mlcc_lit', 'LOC', 'Lock-In Thermography (LIT) Hotspot Pinpoint', 'FA Localization', 'Locate exact X-Y-Z fault coordinate inside the MLCC body before sectioning.', '', ['mlcc_elec']),
        step('mlcc_csam', 'NDE', 'C-SAM Acoustic Scan (Internal Delam Check)', 'MIL-PRF-123 / J-STD-035', 'Distinguish horizontal electrode delamination from corner flex cracks.', '', ['mlcc_board']),
        step('mlcc_sec', 'DEST', 'Potting & Progressive Cross-Section Polish', 'MIL-STD-1580', 'Polish in 50–100 µm increments toward LIT hotspot; classify 45° flex vs. intrinsic void.', 'Destroys capacitor progressively.', ['mlcc_board', 'mlcc_elec', 'mlcc_csam'])
      ]
    },
    {
      id: 'tantalum_ignition',
      title: '5. Solid MnO₂ Tantalum Short / Thermal Ignition — Surge vs. Reverse Bias',
      commodity: 'Tantalum Capacitor (MIL-PRF-55365 / 32700 / 39006)',
      symptoms: 'Dead short, scorched epoxy molding, high DCL leakage, or charred PCB rail.',
      primarySpecs: ['MIL-PRF-55365', 'MIL-PRF-32700', 'NASA EEE-INST-002'],
      physicsSummary: 'Solid MnO₂ releases oxygen when Ta₂O₅ breaks down under inrush surge (<0.3 Ω/V) or reverse bias, driving exothermic ignition. Microsectioning reveals localized Ta₂O₅ dielectric crystallization or reverse-bias cathode damage.',
      commonTraps: 'Assuming every charred tantalum was a bad lot without checking circuit series impedance (≥0.3 Ω/V), inrush dV/dt, and polarity.',
      steps: [
        step('ta_pol', 'NDE', 'Board Polarity, Silkscreen & Inrush Audit', 'MIL-PRF-55365', 'Verify anode (+) orientation on PCB and measure rail series impedance & turn-on dV/dt.', '', []),
        step('ta_xray', 'NDE', '2-Axis X-Ray of Tantalum Slug & Leadframe', 'MIL-STD-1580', 'Inspect internal Ta slug alignment, weld integrity, and localized melt crater.', '', []),
        step('ta_elec', 'NDE', 'DCL / Capacitance / ESR Check on Siblings', 'MIL-PRF-55365', 'Test adjacent/unpowered lot siblings for elevated leakage current.', '', ['ta_pol']),
        step('ta_sec', 'DEST', 'Cross-Section & SEM/EDS of Fault Crater', 'MIL-STD-1580', 'Inspect Ta₂O₅ crystallization, MnO₂ conversion to Mn₂O₃, and silver-paint migration.', 'Destroys capacitor body.', ['ta_pol', 'ta_xray'])
      ]
    },
    {
      id: 'bga_hip_fatigue',
      title: '6. BGA / QFN Intermittent Open — Head-in-Pillow (HiP) vs. Solder Fatigue',
      commodity: 'BGA / CGA / QFN Assembly',
      symptoms: 'Intermittent open that passes at 25 °C and fails at hot/cold or under board flex.',
      primarySpecs: ['J-STD-001ES', 'IPC-9701', 'IPC-A-610'],
      physicsSummary: 'HiP occurs during reflow when BGA warpage separates ball and paste until flux exhausts, leaving an uncoalesced oxide boundary. Thermal-cycle fatigue initiates cracks through bulk solder near the IMC after hundreds of ΔT cycles.',
      commonTraps: 'Relying only on 0° top-down X-ray (which hides HiP) instead of oblique X-ray + Dye-and-Pry.',
      steps: [
        step('bga_elec', 'NDE', 'Hot/Cold Continuity & TDR Pin Isolation', 'FA Localization', 'Identify exact failing corner/peripheral balls during thermal ramp.', '', []),
        step('bga_xray', 'NDE', 'Oblique 5-DX / Laminography X-Ray', 'J-STD-001ES', 'Look for peanut/snowman ball profile (HiP) or >25% voiding at failing balls.', '', ['bga_elec']),
        step('bga_dye', 'DEST', 'Red Dye-and-Pry (IPC-TM-650 2.4.53)', 'IPC-TM-650', 'Wick red dye into open cracks, bake, pry BGA off, and map stained open pads.', 'Destroys BGA assembly.', ['bga_elec', 'bga_xray']),
        step('bga_sec', 'DEST', 'Cross-Section & SEM of Matching Corner Balls', 'IPC-6012 / J-STD-001', 'Distinguish uncoalesced oxide boundary (HiP) vs. Coffin-Manson fatigue crack.', 'Destroys sectioned row.', ['bga_xray'])
      ]
    },
    {
      id: 'enig_blackpad',
      title: '7. BGA / QFN Brittle Pad Separation — ENIG Black Pad vs. Au Embrittlement',
      commodity: 'PCB Surface Finish / Solder Joint',
      symptoms: 'Clean brittle pad lift under low mechanical shock with shiny/dark flat Ni pad exposed.',
      primarySpecs: ['IPC-4552', 'J-STD-001ES', 'IPC-6012'],
      physicsSummary: 'ENIG Black Pad shows mud-cracked, hyper-corroded Ni₃P spikes beneath the IMC from an aggressive immersion Au bath; Au embrittlement shows bulk AuSn₄ needles distributed inside the SnPb solder (>3–4% Au).',
      commonTraps: 'Confusing Black Pad (PCB fab defect) with Gold Embrittlement (assembly thick-Au lead defect) without SEM/EDS.',
      steps: [
        step('bp_opt', 'NDE', 'Optical Fracture-Surface Inspection', 'IPC-A-610', 'Check whether fracture occurred at Ni-IMC interface (dark/muddy pad) vs. inside bulk solder.', '', []),
        step('bp_dye', 'DEST', 'Dye-and-Pry / Mechanical Shear Pull', 'IPC-TM-650', 'Expose fracture plane across failed and adjacent pads.', 'Destroys joint.', ['bp_opt']),
        step('bp_sem', 'DEST', 'Top-Down & Cross-Section SEM/EDS', 'IPC-4552', 'Look for mud-cracked Ni-P spikes (Black Pad) vs. bulk AuSn₄ needles (>3% Au).', 'Destroys sample.', ['bp_opt'])
      ]
    },
    {
      id: 'pth_icd_fatigue',
      title: '8. PCB Via / PTH Intermittent Open — Innerlayer Separation (ICD) vs. Barrel Crack',
      commodity: 'Multilayer Rigid / Rigid-Flex PCB',
      symptoms: 'Net opens at +100–125 °C and recovers at 25 °C.',
      primarySpecs: ['IPC-6012ES', 'IPC-TM-650 2.1.1', 'IPC-9701'],
      physicsSummary: 'Epoxy resin smear left on innerlayer foil blocks metallurgical copper bonding (ICD), opening as Z-axis CTE expands the board. Thin barrel copper (<25 µm) cracks circumferentially under thermal stress.',
      commonTraps: 'Testing continuity only at 25 °C (where Z-axis contraction presses the crack shut!).',
      steps: [
        step('pth_tdr', 'NDE', 'Hot-Stage Continuity / TDR Fault Isolation', 'FA Localization', 'Confirm open occurs above 80–125 °C and isolate exact via/net.', '', []),
        step('pth_xray', 'NDE', 'High-Res X-Ray / CT of Target Via', 'IPC-6012', 'Check drill wander, annular breakout, and barrel anomalies.', '', ['pth_tdr']),
        step('pth_sec', 'DEST', 'Vertical PTH Microsection (Un-etched & Etched)', 'IPC-TM-650 2.1.1', 'Measure barrel copper (µm), inspect innerlayer resin smear (ICD), and barrel cracks.', 'Destroys PCB coupon/via.', ['pth_tdr', 'pth_xray'])
      ]
    },
    {
      id: 'caf_dendrite',
      title: '9. Subsurface PCB Leakage / Short — CAF vs. Surface Dendritic Growth',
      commodity: 'High-Voltage / High-Density PCBA',
      symptoms: 'Sudden low-impedance short between biased planes/traces after humid exposure.',
      primarySpecs: ['IPC-TM-650 2.6.25', 'J-STD-001ES', 'IPC-6012'],
      physicsSummary: 'Surface dendrites grow along uncleaned ionic flux residues on top of soldermask/under components; CAF migrates copper salts subsurface along debonded glass-fiber bundles inside FR-4.',
      commonTraps: 'Washing the board in solvent before photographing/sampling surface ionic contamination!',
      steps: [
        step('caf_opt', 'NDE', 'As-Received Optical & UV Fluorescence', 'J-STD-001ES', 'Look for surface flux halo, white residue, or metallic dendrites before cleaning.', '', []),
        step('caf_lit', 'LOC', 'Lock-In Thermography (LIT) Hotspot Map', 'FA Localization', 'Determine whether short is on surface vs. deep internal layer.', '', ['caf_opt']),
        step('caf_ic', 'DEST', 'Ion Chromatography / ROSE Cleanliness', 'IPC-TM-650 2.3.28', 'Quantify halide/weak-organic-acid flux residues on surface.', 'Washes away surface residues.', ['caf_opt']),
        step('caf_sec', 'DEST', 'Planar Grind-Down & SEM/EDS of Glass Fibers', 'IPC-TM-650 2.6.25', 'Expose copper-chloride/sulfate filament along glass-epoxy interface (CAF).', 'Destroys PCB region.', ['caf_opt', 'caf_lit'])
      ]
    },
    {
      id: 'tin_whisker_pind',
      title: '10. Intermittent Short / PIND Failure — Tin Whiskers vs. Loose Conductive Particles',
      commodity: 'COTS/Finish Hardware & Hermetic Cavity Parts',
      symptoms: 'Intermittent low-voltage short, PIND acoustic fail, or vacuum metal-vapor arc.',
      primarySpecs: ['GEIA-STD-0005-2', 'MIL-STD-883 TM 2020', 'JESD22-A121'],
      physicsSummary: 'Compressive stress in electroplated pure Sn (>97% Sn) extrudes single-crystal metallic whiskers capable of puncturing conformal coat; PIND particles are loose solder balls, Au flecks, or Si chips inside cavity packages.',
      commonTraps: 'Using high-voltage continuity probes (which vaporize thin 2 µm tin whiskers before SEM can image them!).',
      steps: [
        step('tw_opt', 'NDE', 'Low-Disturbance Optical / Digital Microscopy', 'JESD22-A121', 'Inspect leads/coatings at high angle without touching or blowing compressed air.', '', []),
        step('tw_pind', 'NDE', 'PIND & Multi-Axis X-Ray (if cavity part)', 'MIL-STD-883 TM 2020 / 2012', 'Capture loose particle motion and image dense metallic debris.', '', []),
        step('tw_sem', 'DEST', 'Low-kV SEM & EDS Elemental ID', 'GEIA-STD-0005-2', 'Confirm >97% Sn crystal whisker striations vs. Pb-bearing solder ball or Au/Al flake.', 'Requires vacuum chamber / decapping if internal.', ['tw_opt', 'tw_pind'])
      ]
    },
    {
      id: 'hermetic_corrosion',
      title: '11. Hermetic Package Corrosion / Leakage — Seal Breach vs. Outgassing Moisture',
      commodity: 'Ceramic / Metal-Can QML-V / JANS Package',
      symptoms: 'Al bond-pad corrosion, dendritic metal growth inside lid, or failed burn-in drift.',
      primarySpecs: ['MIL-STD-883 TM 1014', 'MIL-STD-883 TM 1018', 'MIL-STD-1580'],
      physicsSummary: 'Elevated internal H₂O (>5,000 ppmv) plus trace halides corrodes Al metallization. TM 1018 RGA distinguishes external air leak (high Ar/O₂ + moisture) from internal epoxy/die-attach outgassing (high CO₂/H₂/H₂O with zero Ar).',
      commonTraps: 'Running fluorocarbon gross leak BEFORE helium fine leak (plugs pinholes); delidding before RGA.',
      steps: [
        step('hc_fine', 'NDE', 'Helium Fine Leak Test (Before Gross Leak)', 'MIL-STD-883 TM 1014', 'Measure He leak rate (atm·cc/s) without plugging micro-cracks.', '', []),
        step('hc_gross', 'NDE', 'Fluorocarbon Gross Leak / Optical Leak', 'MIL-STD-883 TM 1014', 'Pinpoint bubble stream along glass-to-metal seal or seam-weld.', '', ['hc_fine']),
        step('hc_rga', 'OPEN', 'TM 1018 RGA Mass Spectrometry', 'MIL-STD-883 TM 1018', 'Quantify H₂O, Ar, O₂, CO₂, H₂ to separate leak vs. internal outgassing.', 'Punctures lid permanently.', ['hc_fine', 'hc_gross']),
        step('hc_sem', 'DEST', 'Delid, Internal Visual & SEM/EDS of Seal/Die', 'MIL-STD-883 TM 2010', 'Inspect corroded Al pads (Cl/F/S EDS) and cracked glass menisci.', 'Opens package.', ['hc_rga'])
      ]
    },
    {
      id: 'mosfet_soa_segr',
      title: '12. Power MOSFET Gate-Drain-Source Short — Spirito SOA Runaway vs. Avalanche/UIS',
      commodity: 'Power MOSFET (MIL-PRF-19500 JANS / JANTXV)',
      symptoms: '3-terminal dead short in DC-DC converter, hot-swap, or linear pass stage.',
      primarySpecs: ['MIL-STD-750 TM 3470', 'MIL-STD-750 TM 3474', 'MIL-STD-1580'],
      physicsSummary: 'Linear-mode Spirito thermal instability creates a localized hot spot where V_th drops and current crowds into one trench cluster; UIS avalanche breakdown typically concentrates at cell-edge termination rings.',
      commonTraps: 'Blaming the MOSFET die when board gate-drive oscillation or slow linear ramp caused SOA exceedance.',
      steps: [
        step('mos_wave', 'NDE', 'Bench Gate-Drive, V_DS Ringing & SOA Audit', 'MIL-STD-750 TM 3470', 'Check hot-swap pulse width, V_DS overshoot, and Spirito linear-mode margin.', '', []),
        step('mos_xray', 'NDE', 'X-Ray Clip/Wire & Die-Attach Void Check', 'MIL-STD-883 TM 2012', 'Rule out die-attach voiding as the thermal trigger.', '', []),
        step('mos_decap', 'OPEN', 'Decapsulate & Strip Top Al Source Metal', 'MIL-STD-1580', 'Expose silicon active-cell array vs. edge termination.', 'Destroys top metal.', ['mos_wave', 'mos_xray']),
        step('mos_sem', 'DEST', 'SEM Inspection of Melt Site Location', 'MIL-STD-750', 'Localized active-cell melt (Spirito SOA) vs. perimeter termination breakdown (UIS/V_DS overvoltage).', 'Destroys die.', ['mos_decap'])
      ]
    },
    {
      id: 'magnetics_corona',
      title: '13. HV Transformer / Inductor Turn-to-Turn Short — Corona Void vs. Wire Pinch',
      commodity: 'Space / Avionics Magnetics (MIL-STD-981 / MIL-PRF-27)',
      symptoms: 'Hi-pot/DWV failure, partial discharge at altitude/vacuum, or shorted winding turns.',
      primarySpecs: ['MIL-STD-981', 'MIL-PRF-27', 'ASTM E595'],
      physicsSummary: 'Trapped epoxy potting voids ignite Paschen partial discharge / corona under HV AC/pulse stress, carbonizing enamel insulation over time; taut magnet wire can also pinch against sharp ferrite core edges.',
      commonTraps: 'Destructively chiseling epoxy potting before running 2-axis X-ray and partial-discharge inception testing.',
      steps: [
        step('mag_elec', 'NDE', 'Inductance, DCR, Turns Ratio & Low-V Impedance', 'MIL-STD-981', 'Identify shorted layer/winding without blasting carbon track.', '', []),
        step('mag_xray', 'NDE', 'Multi-Axis X-Ray (0°/90°) for Voids & Core Crack', 'MIL-STD-981 App. B/C', 'Map potting air voids, shifted/cracked core, and pinched magnet wire.', '', ['mag_elec']),
        step('mag_sec', 'DEST', 'Potted Cross-Section Through Faulted Winding', 'MIL-STD-981', 'Expose carbonized corona treeing in void or nicked wire insulation at post/core.', 'Destroys transformer.', ['mag_elec', 'mag_xray'])
      ]
    },
    {
      id: 'connector_fretting',
      title: '14. Aerospace Connector High Resistance — Plating Fretting vs. Crimp Fatigue',
      commodity: 'Connectors & Harnesses (MIL-DTL-38999 / 39029)',
      symptoms: 'Milliohm-to-ohm intermittent spikes during vibration or thermal cycling.',
      primarySpecs: ['MIL-DTL-38999', 'MIL-DTL-39029', 'NASA-STD-8739.4'],
      physicsSummary: 'Dissimilar Au-to-Sn mating or thin <15 µin gold flash wears through under micro-motion vibration, oxidizing underlying Sn/Ni into insulating debris (fretting corrosion); improper crimps or solder-wicked strands fatigue at the rear barrel.',
      commonTraps: 'Unmating and re-mating the connector 5 times during troubleshooting wipes away loose oxide debris and masks the fault!',
      steps: [
        step('con_insitu', 'NDE', 'In-Situ 4-Wire Milliohm Check BEFORE Unmating', 'MIL-DTL-39029', 'Measure contact resistance undisturbed before mechanical wiping.', '', []),
        step('con_xray', 'NDE', 'X-Ray of Mated Pin Engagement & Rear Crimp', 'NASA-STD-8739.4', 'Check contact recession, bent pins, and wire-strand break inside crimp barrel.', '', ['con_insitu']),
        step('con_sem', 'DEST', 'Unmate & SEM/EDS of Contact Wear Scar + Crimp Section', 'MIL-DTL-39029', 'Measure remaining Au thickness (≥50 µin spec), SnO₂ fretting debris, or crimp cross-section.', 'Disturbs/destroys contact.', ['con_insitu', 'con_xray'])
      ]
    }
  ];

  var FA_TECHNIQUES = [
    { id: 'optical', name: 'Optical / Digital Microscopy', phase: 'NDE', destructive: 'No', resolution: '1–5 µm', detects: 'External cracks, burnt mold, solder fillets, whiskers, corrosion', spec: 'MIL-STD-883 TM 2009/2010', pitfalls: 'Cannot see subsurface voids or internal wire sag.' },
    { id: 'curvetrace', name: 'Pin-to-Pin Curve Trace & I_DDQ', phase: 'NDE', destructive: 'No', resolution: 'nA / mV', detects: 'Junction shorts, ESD diode shifts, open pins, leaky oxides', spec: 'MIL-STD-883 TM 3015', pitfalls: 'High current compliance can blow delicate ESD filaments.' },
    { id: 'xray5dx', name: 'Multi-Axis X-Ray (0°/90° / 5-DX)', phase: 'NDE', destructive: 'No', resolution: '1–5 µm', detects: 'Die-attach voids, swept/fused wires, BGA HiP, potting voids', spec: 'MIL-STD-883 TM 2012', pitfalls: 'Single 0° view hides sagging wire loops & BGA HiP.' },
    { id: 'csam', name: 'C-SAM Acoustic Microscopy', phase: 'NDE', destructive: 'No', resolution: '10–50 µm', detects: 'Zero-gap mold delamination, popcorning, MLCC internal cracks', spec: 'J-STD-035', pitfalls: 'Water coupling required; air bubbles on surface mask echo.' },
    { id: 'leak1014', name: 'Helium Fine & Fluorocarbon Gross Leak', phase: 'NDE', destructive: 'No', resolution: '10⁻⁹ atm·cc/s', detects: 'Hermetic glass-to-metal seal or lid seam-weld breaches', spec: 'MIL-STD-883 TM 1014', pitfalls: 'Always run fine leak BEFORE gross fluorocarbon leak.' },
    { id: 'pind2020', name: 'PIND (Particle Impact Noise)', phase: 'NDE', destructive: 'No', resolution: 'Acoustic µg', detects: 'Loose solder balls, Au/Al wire clippings, silicon chips in cavity', spec: 'MIL-STD-883 TM 2020', pitfalls: 'Tacky die-coat can temporarily trap particles until thermal shock.' },
    { id: 'lit', name: 'Lock-In Thermography (LIT)', phase: 'LOC', destructive: 'No', resolution: '~5–10 µm', detects: 'Subsurface shorts in ICs, MLCCs, CAF/PCB planes via modulated IR', spec: 'FA Localization', pitfalls: 'Shiny metal lids need matte black emissivity coating.' },
    { id: 'emmi_obirch', name: 'EMMI / OBIRCH Fault Localization', phase: 'LOC', destructive: 'Semi', resolution: '<1 µm', detects: 'Forward/reverse leakage photons (EMMI) & thermal-resistance bridges (OBIRCH)', spec: 'FA Localization', pitfalls: 'Backside IR requires thinned/polished Si substrate.' },
    { id: 'rga1018', name: 'RGA (Internal Gas Analysis)', phase: 'OPEN', destructive: 'Yes (Lid)', detects: 'H₂O (<5,000 ppmv), Ar/O₂ air leak vs. H₂/CO₂ outgassing', resolution: 'ppmv', spec: 'MIL-STD-883 TM 1018', pitfalls: 'MUST be executed BEFORE mechanical delidding!' },
    { id: 'decap_delid', name: 'Acid/Laser Decap & Mechanical Delid', phase: 'OPEN', destructive: 'Yes', resolution: 'Die Access', detects: 'Exposes silicon die, bond pads, and internal EOS char', spec: 'MIL-STD-1580', pitfalls: 'Wrong acid/temp etches Al bond pads and hides EOS/ESD clues.' },
    { id: 'sem_eds', name: 'SEM / EDS Elemental Analysis', phase: 'DEST', destructive: 'Semi/Yes', resolution: '5–20 nm', detects: 'Sub-micron ESD pinholes, Black Pad Ni₃P, F/Cl/S corrosion elements', spec: 'MIL-STD-883 TM 2018', pitfalls: 'High kV beam can charge insulators or mask thin surface films.' },
    { id: 'fib', name: 'FIB (Focused Ion Beam) Cross-Section', phase: 'DEST', destructive: 'Yes', resolution: '5–15 nm', detects: 'Au-Al Kirkendall voids, sub-micron gate-oxide TDDB, metal step coverage', spec: 'MIL-STD-1580', pitfalls: 'Needs Pt/W protective strap to avoid milling top surface.' },
    { id: 'cross_section', name: 'Potted Cross-Section & Metallography', phase: 'DEST', destructive: 'Yes', resolution: '1 µm', detects: 'MLCC 45° flex cracks, PCB ICD smear, PTH plating thickness, BGA fatigue', spec: 'IPC-TM-650 2.1.1', pitfalls: 'Polishing too fast smears copper over cracks or passes tiny fault.' },
    { id: 'dye_pry', name: 'Red Dye-and-Pry (BGA / QFN)', phase: 'DEST', destructive: 'Yes', resolution: 'Pad-Level', detects: '100% map of open/cracked BGA solder joints (HiP vs. fatigue)', spec: 'IPC-TM-650 2.4.53', pitfalls: 'Incomplete dye vacuum-wicking or baking leaves false clean pads.' }
  ];

  var FORENSIC_COMPARISONS = [
    {
      id: 'eos_esd',
      title: 'EOS vs. ESD (HBM / CDM)',
      mechA: 'Electrical Overstress (EOS)',
      mechB: 'Electrostatic Discharge (HBM / CDM)',
      rows: [
        { observable: 'Energy & Time Scale', sigA: 'Millijoules to Joules over µs–ms', sigB: 'Nanojoules to µJ in <1 ns (CDM) to 150 ns (HBM)', decisiveTest: 'System power/hot-plug scope capture' },
        { observable: 'Bond Wires & Mold', sigA: 'Fused/vaporized bond wires, charred mold compound', sigB: 'Bond wires & mold completely intact', decisiveTest: 'TM 2012 X-Ray + Optical' },
        { observable: 'Die Surface Morphology', sigA: 'Widespread melted Al traces, Si craters, cracked passivation', sigB: 'Microscopic sub-micron gate-oxide pinhole or localized junction spike', decisiveTest: 'Delayering + SEM' },
        { observable: 'Root Cause Domain', sigA: 'Circuit transient, latch-up, inductive kick, supply short', sigB: 'EPA handling, tribocharged tape/tray (CDM), un-ionized insulator', decisiveTest: 'S20.20 Audit vs. Bench Transient' }
      ],
      verdictRule: 'If bond wires are melted or wide Al buses are vaporized, primary or secondary high-energy EOS occurred; tiny sub-micron oxide pinholes beneath intact passivation point to CDM/HBM ESD.'
    },
    {
      id: 'blackpad_au',
      title: 'ENIG Black Pad vs. Gold Embrittlement (AuSn₄)',
      mechA: 'ENIG Black Pad (PCB Fab Defect)',
      mechB: 'Gold Embrittlement (Assembly Defect)',
      rows: [
        { observable: 'Fracture Plane Location', sigA: 'Clean planar separation right at Ni-P to Sn-Ni IMC interface', sigB: 'Brittle fracture inside bulk solder fillet or near lead IMC', decisiveTest: 'Cross-Section Optical / SEM' },
        { observable: 'Pad / Interface Appearance', sigA: 'Dark corroded Ni-P mud-cracks & P-rich spike voids', sigB: 'Intact Ni/Cu pad; needle-like AuSn₄ plates throughout bulk solder', decisiveTest: 'Top-Down & Section SEM/EDS' },
        { observable: 'EDS Composition', sigA: 'High Phosphorus spike (12–20 wt% P) + Oxygen at Ni surface', sigB: 'Bulk solder Au > 3–4 wt% (from >50–100 µin Au lead/pad)', decisiveTest: 'EDS Elemental Mapping' },
        { observable: 'Corrective Action', sigA: 'Quarantine PCB fab lot; audit IPC-4552 Au bath immersion rate', sigB: 'Mandate double-pot SnPb degolding per J-STD-001ES', decisiveTest: 'Process Audit' }
      ],
      verdictRule: 'Mud-cracked P-rich Ni spikes at the PCB pad = ENIG Black Pad; long brittle AuSn₄ needles in bulk solder (>3% Au) = omitted degolding.'
    },
    {
      id: 'mlcc_flex_void',
      title: 'MLCC 45° Flex Crack vs. Intrinsic Ceramic Delamination',
      mechA: 'PCB Board-Flex Tensile Crack',
      mechB: 'Intrinsic Firing Delamination / Void',
      rows: [
        { observable: 'Crack Geometry', sigA: 'Diagonal ~45° crack starting at solder fillet toe', sigB: 'Horizontal split parallel to internal electrodes or mid-body void', decisiveTest: 'C-SAM + Cross-Section' },
        { observable: 'Spatial Pattern on PCB', sigA: 'Clustered near V-score break edges, mounting screws, connectors', sigB: 'Random across board; often visible in unmounted lot siblings', decisiveTest: 'Board Map + Sibling CSAM' },
        { observable: 'Mitigation', sigA: 'Flexible epoxy terminations, move ≥3–5 mm from break lines, align parallel', sigB: 'Reject capacitor lot; require 100% C-SAM (MIL-PRF-123/32535)', decisiveTest: 'Sibling Lot DPA' }
      ],
      verdictRule: '45° cracks at the fillet edge near board-strain zones = assembly/handling flex; horizontal mid-body delaminations in unmounted siblings = intrinsic ceramic lot defect.'
    },
    {
      id: 'bga_hip_fatigue',
      title: 'BGA Head-in-Pillow (HiP) vs. Thermal-Cycle Solder Fatigue',
      mechA: 'Head-in-Pillow (Reflow Coalescence Fail)',
      mechB: 'Coffin-Manson Thermal Fatigue',
      rows: [
        { observable: 'Ball Profile & Interface', sigA: 'Hourglass/snowman ball resting on paste with continuous oxide boundary', sigB: 'Fully coalesced joint with crack propagating near package/PCB IMC', decisiveTest: 'Oblique X-Ray + Cross-Section' },
        { observable: 'When Failure Appears', sigA: 'Present at time-zero (latent intermittent open after reflow)', sigB: 'Emerges after hundreds of ΔT thermal cycles', decisiveTest: 'History + Dye-and-Pry' },
        { observable: 'Dye-and-Pry Signature', sigA: 'Smooth non-wet spherical ball dimple stained with red dye', sigB: 'Rough intergranular/transgranular fatigued solder fracture', decisiveTest: 'IPC-TM-650 2.4.53 Dye-and-Pry' }
      ],
      verdictRule: 'Smooth uncoalesced oxide boundary at time-zero = Head-in-Pillow (reflow/warpage); rough fatigue crack through coalesced solder after cycling = Coffin-Manson CTE strain.'
    },
    {
      id: 'rga_leak_outgas',
      title: 'TM 1018 RGA: Hermetic Seal Leak vs. Internal Outgassing',
      mechA: 'External Hermetic Seal Breach',
      mechB: 'Internal Epoxy / Die-Attach Outgassing',
      rows: [
        { observable: 'Argon (Ar) & Oxygen (O₂)', sigA: 'Elevated Ar (>0.01%) and O₂ mirroring external atmosphere', sigB: 'Near-zero Argon (ambient air never entered)', decisiveTest: 'MIL-STD-883 TM 1018 RGA' },
        { observable: 'CO₂ / H₂ / Organics', sigA: 'Low CO₂/H₂; moisture tracks ambient humidity', sigB: 'Elevated H₂O (>5,000 ppmv), CO₂, and H₂ from under-cured epoxy/outgassing', decisiveTest: 'RGA Mass Spectrum' },
        { observable: 'Containment Action', sigA: 'Check TM 1014 fine/gross leak & glass-to-metal / seam-weld', sigB: 'Audit vacuum bake-out prior to lid seal & epoxy cure schedule', decisiveTest: 'Seal + Cure Audit' }
      ],
      verdictRule: 'Presence of atmospheric Argon proves an external seal leak; high H₂O/CO₂/H₂ with zero Argon proves internal outgassing trapped at lid seal.'
    },
    {
      id: 'intrinsic_vs_handling',
      title: 'Intrinsic Wafer/Lot Defect vs. Assembly/Handling Damage',
      mechA: 'Intrinsic Supplier / Wafer-Lot Defect',
      mechB: 'PCBA Assembly / Handling Damage',
      rows: [
        { observable: 'Unmounted Sibling DPA', sigA: 'Same anomaly (e.g., thin metal, F-contaminated pad) found in virgin stock', sigB: 'Virgin stock from same lot is 100% clean', decisiveTest: 'Virgin Sibling DPA' },
        { observable: 'Affected Lot Distribution', sigA: 'Correlates strictly to specific date/wafer lot across multiple boards', sigB: 'Correlates to specific board slot, operator shift, or reflow zone', decisiveTest: 'Traceability Matrix' },
        { observable: 'MRB Disposition', sigA: 'Lot Purge / Reject Lot + Supplier SCAR / GIDEP Alert check', sigB: 'Line containment + work-instruction/fixture/ESD corrective action', decisiveTest: 'MRB Gate' }
      ],
      verdictRule: 'Always pull 3–5 unmounted virgin siblings from stock: if they show the defect, it is an intrinsic supplier lot defect; if virgin parts are clean, investigate PCBA process/overstress.'
    }
  ];

  function getScenarioById(id) {
    for (var i = 0; i < FA_SCENARIOS.length; i += 1) {
      if (FA_SCENARIOS[i].id === id) return FA_SCENARIOS[i];
    }
    return FA_SCENARIOS[0];
  }

  function getComparisonById(id) {
    for (var i = 0; i < FORENSIC_COMPARISONS.length; i += 1) {
      if (FORENSIC_COMPARISONS[i].id === id) return FORENSIC_COMPARISONS[i];
    }
    return FORENSIC_COMPARISONS[0];
  }

  function checkSequenceViolations(scenario, completedStepIds) {
    var sc = scenario || FA_SCENARIOS[0];
    var doneSet = Object.create(null);
    (completedStepIds || []).forEach(function (id) { doneSet[id] = true; });

    var stepById = Object.create(null);
    sc.steps.forEach(function (s) { stepById[s.id] = s; });

    var violations = [];
    sc.steps.forEach(function (s) {
      if (!doneSet[s.id] || !s.prereqIds || !s.prereqIds.length) return;
      var missing = [];
      s.prereqIds.forEach(function (pid) {
        if (!doneSet[pid] && stepById[pid]) {
          missing.push(stepById[pid].title);
        }
      });
      if (missing.length) {
        violations.push({
          stepId: s.id,
          stepTitle: s.title,
          missingPrereqs: missing,
          warning: s.title + ' executed before: ' + missing.join(', ') + (s.destroysIfEarly ? (' — Risk: ' + s.destroysIfEarly) : '')
        });
      }
    });
    return violations;
  }

  function filterFaTechniques(query, phaseFilter) {
    var q = String(query || '').trim().toLowerCase();
    var ph = phaseFilter && phaseFilter !== 'ALL' ? phaseFilter : null;
    return FA_TECHNIQUES.filter(function (t) {
      if (ph && t.phase !== ph) return false;
      if (!q) return true;
      return (t.name + ' ' + t.detects + ' ' + t.spec + ' ' + t.pitfalls).toLowerCase().indexOf(q) !== -1;
    });
  }

  function computeFaDisposition(req) {
    var r = req || {};
    var sc = getScenarioById(r.scenarioId);
    var level = (r.missionLevel === 'l2' || r.missionLevel === 'l3') ? r.missionLevel : 'l1';
    var affectedQty = Math.max(1, Number(r.affectedQty) || 1);
    var lotQty = Math.max(affectedQty, Number(r.lotQty) || 25);
    var affectedPct = Math.round((affectedQty / lotQty) * 1000) / 10;
    var siblingDpa = (r.siblingDpa === 'clean' || r.siblingDpa === 'anomalous') ? r.siblingDpa : 'untested';
    var containment = r.containment === 'wip' ? 'wip' : 'flight';
    var rootCat = r.rootCauseCategory || 'supplier_lot';

    var risk = 25;
    if (level === 'l1') risk += 22;
    else if (level === 'l2') risk += 12;
    else risk += 5;

    if (siblingDpa === 'anomalous') risk += 30;
    else if (siblingDpa === 'untested') risk += 15;
    else risk -= 5;

    if (containment === 'flight') risk += 15;
    if (rootCat === 'supplier_lot') risk += 15;
    else if (rootCat === 'assembly') risk += 10;
    else if (rootCat === 'overstress') risk += 5;

    if (affectedPct >= 10) risk += 10;
    else if (affectedPct >= 4) risk += 5;
    risk = Math.max(5, Math.min(100, Math.round(risk)));

    var disposition = '';
    var severityTone = 'design';
    var rationale = [];

    if (siblingDpa === 'anomalous' || (rootCat === 'supplier_lot' && level === 'l1')) {
      disposition = 'REJECT LOT & PURGE';
      severityTone = 'blocker';
      rationale.push('Intrinsic lot defect or anomalous virgin sibling DPA compromises entire date/wafer lot.');
      if (containment === 'flight') rationale.push('Flight/delivered hardware affected — quarantine bonded stock and issue containment impact assessment.');
    } else if (siblingDpa === 'untested' || risk >= 65) {
      disposition = 'HOLD — EXPAND SIBLING DPA & 100% NDE';
      severityTone = 'design';
      rationale.push('Root-cause containment is incomplete until ≥3–5 virgin siblings from the same date/wafer lot pass DPA.');
    } else if (rootCat === 'overstress' || rootCat === 'handling') {
      disposition = 'CONDITIONAL USE-AS-IS (WITH PROCESS/CIRCUIT FIX)';
      severityTone = 'process';
      rationale.push('Virgin lot siblings passed DPA; defect is isolated to localized EOS/ESD/handling or circuit transient.');
    } else {
      disposition = 'PROCESS / DESIGN CORRECTIVE ACTION';
      severityTone = 'design';
      rationale.push('Assembly defect isolated to board/reflow/workmanship; rework/rescreen affected CCA and verify process fix.');
    }

    var eightD = [
      'D1/D2 Problem & Team: Open NCR for ' + sc.title + ' (' + affectedQty + '/' + lotQty + ' units, ' + affectedPct + '%).',
      'D3 Interim Containment: Quarantine ' + (containment === 'flight' ? 'flight/shipped assemblies & bonded stock' : 'WIP boards & reel/tray stock') + '.',
      'D4 Root Cause (FA): Complete non-destructive ' + sc.steps.filter(function (s) { return s.phase === 'NDE'; }).map(function (s) { return s.title.split(' ')[0]; }).join('/') + ' before destructive opening; test virgin siblings.',
      'D5 Permanent Corrective Action: ' + (rootCat === 'supplier_lot' ? 'Issue SCAR, qualify alternate lot, and enforce 100% NDE/DPA.' : rootCat === 'overstress' ? 'Eliminate circuit transient / verify WCCA SOA & ANSI/ESD S20.20.' : 'Update SMT/bonding/cleaning profile and verify on qualification coupon.'),
      'D6/D7 Verification & Prevention: Validate fix across thermal/electrical stress; update BOM/SOW/workmanship checklist.',
      'D8 Closure: Present FA evidence, SEM/X-ray plates, and MRB sign-off to Parts Control Board.'
    ];

    return {
      riskScore: risk,
      affectedPct: affectedPct,
      disposition: disposition,
      severityTone: severityTone,
      rationale: rationale,
      eightD: eightD
    };
  }

  function buildFaDossierMarkdown(caseMeta, scenario, completedIds, violations, disp) {
    var m = caseMeta || {};
    var sc = scenario || FA_SCENARIOS[0];
    var doneSet = Object.create(null);
    (completedIds || []).forEach(function (id) { doneSet[id] = true; });
    var lines = [
      '# Failure Analysis & 8D MRB Investigation Dossier',
      '',
      '- **NCR / Case ID:** ' + (m.ncrId || 'NCR-2026-FA-001'),
      '- **Part / Lot / Date Code:** ' + (m.partLot || '5962-xxxxx / DC 2418'),
      '- **Investigator:** ' + (m.author || 'Components / FA Engineering'),
      '- **FA Scenario:** ' + sc.title + ' (' + sc.commodity + ')',
      '- **Governing Specs:** ' + sc.primarySpecs.join(', '),
      '- **MRB Disposition:** **' + disp.disposition + '** (Risk Score: ' + disp.riskScore + '/100 · Affected: ' + disp.affectedPct + '%)',
      '',
      '## 1. Failure Physics & Observed Symptoms',
      '- **Symptoms:** ' + sc.symptoms,
      '- **Physics Summary:** ' + sc.physicsSummary,
      '- **FA Notes:** ' + (m.notes || 'Pending lab SEM/X-ray imaging attachment.'),
      '',
      '## 2. Step-by-Step FA Traveler Progress',
      '| Phase | Step | Spec | Status |',
      '| --- | --- | --- | --- |'
    ];
    sc.steps.forEach(function (s) {
      lines.push('| ' + s.phase + ' | ' + s.title + ' | ' + s.spec + ' | ' + (doneSet[s.id] ? 'DONE' : 'Pending') + ' |');
    });
    if (violations && violations.length) {
      lines.push('', '## 2a. Sequence Guardrail Alerts');
      violations.forEach(function (v) { lines.push('- **WARNING:** ' + v.warning); });
    }
    lines.push('', '## 3. MRB Rationale & 8D Action Plan');
    disp.rationale.forEach(function (r) { lines.push('- ' + r); });
    lines.push('');
    disp.eightD.forEach(function (d) { lines.push('- [ ] ' + d); });
    return lines.join('\n');
  }

  function buildFaDossierPdfBytes(caseMeta, scenario, completedIds, violations, disp, pdfLib) {
    var Pdf = pdfLib || PdfReport || (root && root.PdfReport);
    if (!Pdf || typeof Pdf.createPdfDoc !== 'function') return new Uint8Array(0);
    var m = caseMeta || {};
    var sc = scenario || FA_SCENARIOS[0];
    var pdfPlain = Pdf.pdfAsciiPlain;
    var wrapLines = Pdf.wrapLines;
    var doc = Pdf.createPdfDoc({
      continuationTitle: 'FAILURE ANALYSIS & 8D MRB DOSSIER',
      continuationSub: (m.ncrId || 'NCR-2026-FA-001') + ' | ' + (m.partLot || 'Flight Lot')
    });
    var MARGIN = doc.MARGIN;
    var PAGE_W = doc.PAGE_W;
    var CONTENT_W = doc.CONTENT_W;

    doc.pushPage();
    doc.fillRect(0, 0, PAGE_W, 68, '#0f172a');
    doc.fillRect(0, 68, PAGE_W, 3, disp.severityTone === 'blocker' ? '#ef4444' : (disp.severityTone === 'process' ? '#10b981' : '#f59e0b'));
    doc.drawText(pdfPlain('FAILURE ANALYSIS & 8D MRB DOSSIER'), MARGIN, 25, 13.5, 'F2', '#ffffff', 'left');
    doc.drawText(pdfPlain((m.ncrId || 'NCR-2026-FA-001') + '  |  ' + (m.partLot || '5962-xxxxx')), MARGIN, 42, 8.2, 'F1', '#cbd5e1', 'left');
    doc.drawText(pdfPlain('Disposition: ' + disp.disposition + '  |  Risk Score: ' + disp.riskScore + '/100'), MARGIN, 56, 7.6, 'F1', '#94a3b8', 'left');
    doc.curY = 82;

    function addLines(txt, font, size, color) {
      var lines = wrapLines(pdfPlain(txt), CONTENT_W - 8, size, font || 'F1');
      doc.ensureSpace(lines.length * (size + 3.2) + 4);
      lines.forEach(function (ln) {
        doc.drawText(ln, MARGIN + 4, doc.curY + size, size, font || 'F1', color || '#1e293b', 'left');
        doc.curY += size + 3.0;
      });
      doc.curY += 2;
    }

    doc.sectionHeader('1. Case Overview & Physics Summary');
    addLines('Scenario: ' + sc.title + ' (' + sc.commodity + ')', 'F2', 8.4, '#0f172a');
    addLines('Governing Specs: ' + sc.primarySpecs.join(', '), 'F1', 8.0, '#334155');
    addLines('Symptoms: ' + sc.symptoms, 'F1', 8.0, '#334155');
    addLines('Physics: ' + sc.physicsSummary, 'F1', 8.0, '#1e293b');
    if (m.notes) addLines('Lab Notes: ' + m.notes, 'F1', 8.0, '#334155');

    doc.sectionHeader('2. FA Traveler Sequence & Guardrails');
    var doneSet = Object.create(null);
    (completedIds || []).forEach(function (id) { doneSet[id] = true; });
    sc.steps.forEach(function (s, idx) {
      addLines((idx + 1) + '. [' + s.phase + '] ' + s.title + ' (' + s.spec + ') - ' + (doneSet[s.id] ? 'DONE' : 'Pending'), 'F1', 7.9, doneSet[s.id] ? '#047857' : '#334155');
    });
    if (violations && violations.length) {
      violations.forEach(function (v) {
        addLines('[SEQUENCE ALERT] ' + v.warning, 'F2', 7.8, '#b91c1c');
      });
    }

    doc.sectionHeader('3. MRB Disposition & 8D Action Plan');
    addLines('Disposition: ' + disp.disposition + ' (Risk ' + disp.riskScore + '/100, Affected ' + disp.affectedPct + '%)', 'F2', 8.4, disp.severityTone === 'blocker' ? '#b91c1c' : '#0f172a');
    disp.rationale.forEach(function (r) { addLines('* ' + r, 'F1', 8.0, '#1e293b'); });
    disp.eightD.forEach(function (d) { addLines('[ ] ' + d, 'F1', 7.8, '#334155'); });

    doc.stampFooters(pdfPlain('DLA MilSpec Finder | Failure Analysis & 8D MRB Dossier'));
    return doc.buildBytes();
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  var FA_DRAFT_KEY = 'dla_fa_workbench_draft_v1';
  var latestFaLiveState = null;

  function loadFaDraft() {
    if (typeof localStorage === 'undefined') return null;
    try {
      var raw = localStorage.getItem(FA_DRAFT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function saveFaDraft(st) {
    if (!st || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(FA_DRAFT_KEY, JSON.stringify({
        version: 1,
        subtab: st.subtab || 'planner',
        scenarioId: st.scenarioId || FA_SCENARIOS[0].id,
        completedIds: Array.isArray(st.completedIds) ? st.completedIds : [],
        mrb: st.mrb || {},
        updatedAt: new Date().toISOString()
      }));
    } catch (e) { /* quota ignore */ }
  }

  function clearFaDraft() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(FA_DRAFT_KEY);
    } catch (e) { /* ignore */ }
  }

  function getDossierSnapshot() {
    var draft = !latestFaLiveState ? loadFaDraft() : null;
    var st = latestFaLiveState || draft;
    if (!st) return { hasData: false };
    var sc = getScenarioById(st.scenarioId || FA_SCENARIOS[0].id);
    var completed = Array.isArray(st.completedIds) ? st.completedIds : [];
    var violations = checkSequenceViolations(sc, completed);
    var mrb = st.mrb || {};
    var disp = computeFaDisposition({
      scenarioId: sc.id,
      missionLevel: mrb.missionLevel || 'l1',
      affectedQty: mrb.affectedQty || 2,
      lotQty: mrb.lotQty || 25,
      siblingDpa: mrb.siblingDpa || 'untested',
      containment: mrb.containment || 'flight',
      rootCauseCategory: mrb.rootCauseCategory || 'supplier_lot'
    });
    return {
      hasData: true,
      scenarioId: sc.id,
      scenarioTitle: sc.title,
      completedCount: completed.length,
      totalSteps: (sc.steps || []).length,
      violationsCount: violations.length,
      mrb: mrb,
      disposition: disp
    };
  }

  function mountFaWorkbench(container) {
    if (!container || typeof document === 'undefined') return null;
    if (container.dataset && container.dataset.faMounted === '1') return null;
    if (container.dataset) container.dataset.faMounted = '1';
    container.replaceChildren();

    function createDefaultState() {
      return {
        subtab: 'planner', // planner | techniques | comparator | mrb
        scenarioId: FA_SCENARIOS[0].id,
        completedIds: [],
        techPhase: 'ALL',
        techQuery: '',
        compId: FORENSIC_COMPARISONS[0].id,
        mrb: {
          ncrId: 'NCR-2026-FA-014',
          partLot: '5962-9682701VXA · DC 2418',
          author: 'Components / FA Engineering',
          missionLevel: 'l1',
          affectedQty: 2,
          lotQty: 25,
          siblingDpa: 'untested',
          containment: 'flight',
          rootCauseCategory: 'supplier_lot',
          notes: ''
        }
      };
    }

    var state = createDefaultState();
    var savedDraft = loadFaDraft();
    var suppressDraftSave = false;
    if (savedDraft) {
      if (savedDraft.subtab) state.subtab = String(savedDraft.subtab);
      if (savedDraft.scenarioId && FA_SCENARIOS.some(function (s) { return s.id === savedDraft.scenarioId; })) {
        state.scenarioId = savedDraft.scenarioId;
      }
      if (Array.isArray(savedDraft.completedIds)) state.completedIds = savedDraft.completedIds.slice();
      if (savedDraft.mrb && typeof savedDraft.mrb === 'object') {
        Object.assign(state.mrb, savedDraft.mrb);
      }
    }
    latestFaLiveState = state;

    var outer = el('section', 'tools-card');
    var hdr = el('div', 'ipc-library-heading');
    var hLeft = el('div');
    hLeft.appendChild(el('p', 'eyebrow results-eyebrow', 'MIL-STD-1580 · MIL-STD-883 TM 5003 · J-STD-035 · IPC-TM-650 · 8D MRB'));
    hLeft.appendChild(el('h2', null, 'Failure Analysis (FA) & MRB Investigation Lab'));
    hLeft.appendChild(el('p', null, 'Plan non-destructive-first FA sequences across 14 physics-of-failure scenarios, enforce order-of-operations evidence guardrails, compare forensic signatures, and export 8D MRB PDF dossiers.'));
    var hdrActions = el('div', 'section-export-actions');
    var resetDraftBtn = el('button', 'export-button', 'Reset Draft');
    resetDraftBtn.id = 'faResetDraftBtn';
    resetDraftBtn.type = 'button';
    resetDraftBtn.addEventListener('click', function () {
      suppressDraftSave = true;
      try {
        var def = createDefaultState();
        state.subtab = def.subtab;
        state.scenarioId = def.scenarioId;
        state.completedIds = def.completedIds;
        state.techPhase = def.techPhase;
        state.techQuery = def.techQuery;
        state.compId = def.compId;
        state.mrb = def.mrb;
        latestFaLiveState = state;
        clearFaDraft();
        render();
      } finally {
        suppressDraftSave = false;
      }
    });
    hdrActions.appendChild(resetDraftBtn);
    hdr.appendChild(hLeft);
    hdr.appendChild(hdrActions);
    outer.appendChild(hdr);

    var subTabBar = el('div', 'cheat-sheet-tabs');
    subTabBar.id = 'faSubtabBar';
    var SUBTABS = [
      { id: 'planner', label: '1. FA Case Planner & Guardrails' },
      { id: 'techniques', label: '2. Analytical Lab Tools (14)' },
      { id: 'comparator', label: '3. Forensic Signature Battles (6)' },
      { id: 'mrb', label: '4. MRB & 8D Dossier (PDF)' },
      { id: 'curve', label: '5. Curve Tracer (I–V Lab)' },
      { id: 'csam', label: '6. C-SAM Acoustic & Phase' },
      { id: 'rga', label: '7. RGA (TM 1018) Forensics' }
    ];

    var bodyWrap = el('div');
    bodyWrap.id = 'faWorkbenchBody';
    outer.appendChild(subTabBar);
    outer.appendChild(bodyWrap);
    container.appendChild(outer);

    function renderSubtabs() {
      subTabBar.replaceChildren();
      SUBTABS.forEach(function (st) {
        var b = el('button', 'mlcc-subtab', st.label);
        b.type = 'button';
        b.setAttribute('data-fa-subtab', st.id);
        b.setAttribute('aria-selected', state.subtab === st.id ? 'true' : 'false');
        b.addEventListener('click', function () {
          state.subtab = st.id;
          render();
        });
        subTabBar.appendChild(b);
      });
    }

    function renderPhaseSvg(sc, violations) {
      var wrap = el('div', 'dpam-visual-card');
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 640 105');
      svg.setAttribute('class', 'dpam-step-svg');

      var bg = document.createElementNS(SVG_NS, 'rect');
      bg.setAttribute('x', '0');
      bg.setAttribute('y', '0');
      bg.setAttribute('width', '640');
      bg.setAttribute('height', '105');
      bg.setAttribute('rx', '6');
      bg.setAttribute('fill', '#0f172a');
      svg.appendChild(bg);

      var phases = [
        { code: 'NDE', label: '1. Non-Destructive (NDE)', x: 14 },
        { code: 'LOC', label: '2. Fault Localization', x: 170 },
        { code: 'OPEN', label: '3. RGA / Delid / Decap', x: 326 },
        { code: 'DEST', label: '4. Destructive SEM/Sec', x: 482 }
      ];
      var doneSet = Object.create(null);
      state.completedIds.forEach(function (id) { doneSet[id] = true; });

      phases.forEach(function (ph) {
        var phSteps = sc.steps.filter(function (s) { return s.phase === ph.code; });
        var doneCount = phSteps.filter(function (s) { return doneSet[s.id]; }).length;
        var hasViol = violations.some(function (v) {
          var st = sc.steps.find(function (x) { return x.id === v.stepId; });
          return st && st.phase === ph.code;
        });
        var boxColor = hasViol ? '#991b1b' : (phSteps.length && doneCount === phSteps.length ? '#065f46' : '#1e293b');
        var strokeColor = hasViol ? '#ef4444' : (phSteps.length && doneCount === phSteps.length ? '#10b981' : '#475569');

        var rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', String(ph.x));
        rect.setAttribute('y', '18');
        rect.setAttribute('width', '144');
        rect.setAttribute('height', '68');
        rect.setAttribute('rx', '6');
        rect.setAttribute('fill', boxColor);
        rect.setAttribute('stroke', strokeColor);
        rect.setAttribute('stroke-width', '1.8');
        svg.appendChild(rect);

        var t1 = document.createElementNS(SVG_NS, 'text');
        t1.setAttribute('x', String(ph.x + 8));
        t1.setAttribute('y', '40');
        t1.setAttribute('font-size', '10.5');
        t1.setAttribute('font-weight', '700');
        t1.setAttribute('fill', '#f1f5f9');
        t1.textContent = ph.label;
        svg.appendChild(t1);

        var t2 = document.createElementNS(SVG_NS, 'text');
        t2.setAttribute('x', String(ph.x + 8));
        t2.setAttribute('y', '64');
        t2.setAttribute('font-size', '11');
        t2.setAttribute('fill', '#cbd5e1');
        t2.textContent = phSteps.length ? (doneCount + ' / ' + phSteps.length + ' steps') : 'N/A (Skip to next)';
        svg.appendChild(t2);
      });

      wrap.appendChild(svg);
      return wrap;
    }

    function renderPlanner() {
      var sc = getScenarioById(state.scenarioId);
      var violations = checkSequenceViolations(sc, state.completedIds);

      var ctrl = el('div', 'capm-finder-controls');
      var scLbl = el('label', 'precap-field');
      scLbl.appendChild(el('span', null, 'Select Failure Analysis Scenario (14 Physics-of-Failure Cases)'));
      var sel = document.createElement('select');
      sel.id = 'faScenarioSelect';
      FA_SCENARIOS.forEach(function (s) {
        var op = document.createElement('option');
        op.value = s.id;
        op.textContent = s.title;
        if (s.id === state.scenarioId) op.selected = true;
        sel.appendChild(op);
      });
      sel.addEventListener('change', function () {
        state.scenarioId = sel.value;
        state.completedIds = [];
        render();
      });
      scLbl.appendChild(sel);
      ctrl.appendChild(scLbl);
      bodyWrap.appendChild(ctrl);

      var infoBox = el('div', 'dpam-rationale-box');
      infoBox.appendChild(el('strong', null, sc.commodity + ' · ' + sc.primarySpecs.join(' · ') + ' — '));
      infoBox.appendChild(document.createTextNode(sc.physicsSummary + ' Common Trap: ' + sc.commonTraps));
      bodyWrap.appendChild(infoBox);

      function loadMergedLessonsForFa() {
        try {
          if (root && root.localStorage) {
            var shMetaRaw = root.localStorage.getItem('dla_lessons_shared_folder_v1');
            var shMeta = shMetaRaw ? JSON.parse(shMetaRaw) : null;
            if (shMeta && typeof shMeta === 'object' && shMeta.active) {
              var shCatRaw = root.localStorage.getItem('dla_lessons_shared_catalog_v1');
              var shCat = shCatRaw ? JSON.parse(shCatRaw) : null;
              var shRecs = (shCat && typeof shCat === 'object' && shCat.records && typeof shCat.records === 'object' && !Array.isArray(shCat.records))
                ? shCat.records
                : shCat;
              if (shRecs && typeof shRecs === 'object' && !Array.isArray(shRecs)) {
                return Object.keys(shRecs)
                  .map(function (k) { return shRecs[k]; })
                  .filter(function (r) { return r && typeof r === 'object'; });
              }
            }
          }
        } catch (_e0) { /* ignore */ }

        var baseMap = (root && root.LESSONS_CATALOG && root.LESSONS_CATALOG.records)
          ? root.LESSONS_CATALOG.records
          : {};
        var merged = {};
        Object.keys(baseMap).forEach(function (k) {
          if (baseMap[k] && typeof baseMap[k] === 'object') merged[k] = baseMap[k];
        });
        try {
          var ovRaw = root && root.localStorage && root.localStorage.getItem('dla_lessons_local_overlay_v1');
          var ovMap = ovRaw ? JSON.parse(ovRaw) : null;
          if (ovMap && typeof ovMap === 'object' && !Array.isArray(ovMap)) {
            Object.keys(ovMap).forEach(function (k) {
              if (ovMap[k] && typeof ovMap[k] === 'object') {
                merged[k] = Object.assign({}, merged[k] || {}, ovMap[k]);
              }
            });
          }
        } catch (_e) { /* ignore */ }
        var deletedMap = {};
        try {
          var delRaw = root && root.localStorage && root.localStorage.getItem('dla_lessons_deleted_v1');
          var delParsed = delRaw ? JSON.parse(delRaw) : null;
          if (delParsed && typeof delParsed === 'object' && !Array.isArray(delParsed)) deletedMap = delParsed;
        } catch (_e2) { /* ignore */ }
        return Object.keys(merged)
          .filter(function (k) { return !deletedMap[k] && merged[k]; })
          .map(function (k) { return merged[k]; });
      }

      function findMatchingLessonsForScenario(scenario) {
        var lessons = loadMergedLessonsForFa();
        if (!lessons.length || !scenario) return [];
        var stopWords = {
          the: true, and: true, for: true, with: true, from: true, short: true,
          open: true, part: true, parts: true, failure: true, level: true, test: true,
          high: true, low: true, case: true, cases: true
        };
        var specNeedles = [];
        var specSeen = {};
        (scenario.primarySpecs || []).forEach(function (sp) {
          var low = String(sp || '').trim().toLowerCase();
          if (low && !specSeen[low]) {
            specSeen[low] = true;
            specNeedles.push(low);
          }
          var codes = low.match(/(?:mil-(?:prf|std|dtl)-\d+[a-z0-9-]*|ipc-[a-z0-9-]+|j-std-\d+[a-z]*|jesd\d+[a-z0-9-]*|geia-[a-z0-9-]+|astm\s+[a-z0-9-]+|nasa-[a-z0-9.-]+|(?:tm|method)\s+\d+(?:\.\d+)?)/gi) || [];
          codes.forEach(function (cd) {
            var cLow = cd.trim().toLowerCase();
            if (cLow && !specSeen[cLow]) {
              specSeen[cLow] = true;
              specNeedles.push(cLow);
            }
          });
        });

        function extractTokens(textVal) {
          var out = [];
          var seenTok = {};
          String(textVal || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function (tk) {
            if (tk.length >= 3 && !stopWords[tk] && !/^\d+$/.test(tk) && !seenTok[tk]) {
              seenTok[tk] = true;
              out.push(tk);
            }
          });
          return out;
        }

        var commodityTokens = extractTokens(scenario.commodity);
        var titleTokens = extractTokens(scenario.title);

        var scored = [];
        lessons.forEach(function (rec) {
          var extStr = Array.isArray(rec.extracted_text)
            ? rec.extracted_text.map(function (pg) { return (pg && pg.text) || ''; }).join(' ').slice(0, 2000)
            : '';
          var hay = [
            rec.title, rec.filename, rec.category, rec.topic_or_component,
            rec.key_takeaway, rec.root_cause, rec.ai_summary,
            Array.isArray(rec.tags) ? rec.tags.join(' ') : '',
            Array.isArray(rec.affected_specs) ? rec.affected_specs.join(' ') : '',
            extStr
          ].filter(Boolean).join(' ').toLowerCase();

          var score = 0;
          specNeedles.forEach(function (sp) {
            if (hay.indexOf(sp) !== -1) score += 6;
          });
          commodityTokens.forEach(function (tk) {
            if (hay.indexOf(tk) !== -1) score += 3;
          });
          titleTokens.forEach(function (tk) {
            if (hay.indexOf(tk) !== -1) score += 2;
          });
          if (score >= 4) scored.push({ record: rec, score: score });
        });

        scored.sort(function (a, b) {
          if (b.score !== a.score) return b.score - a.score;
          return String(a.record.title || '').localeCompare(String(b.record.title || ''));
        });
        return scored.slice(0, 3).map(function (item) { return item.record; });
      }

      var relatedLessons = findMatchingLessonsForScenario(sc);
      if (relatedLessons.length) {
        var lessonsBanner = el('div', 'fa-lessons-banner');
        lessonsBanner.appendChild(el('div', 'fa-lessons-banner-title', 'Related Lessons Learned (' + relatedLessons.length + ')'));
        var lList = el('div', 'fa-lessons-banner-list');
        relatedLessons.forEach(function (lr) {
          var lItem = el('div', 'fa-lessons-banner-item');
          var lLink = document.createElement('a');
          lLink.className = 'fa-lessons-banner-link';
          lLink.href = './lessons-learned.html?lesson=' + encodeURIComponent(lr.file_hash || '');
          lLink.target = '_blank';
          lLink.rel = 'noopener noreferrer';
          lLink.textContent = (lr.title || lr.filename || 'Lesson Learned') + ' ↗';
          lItem.appendChild(lLink);
          var badgePart = [lr.severity ? String(lr.severity).toUpperCase() : '', lr.category].filter(Boolean).join(' · ');
          var metaText = (badgePart ? ('[' + badgePart + '] ') : '') + (lr.key_takeaway || lr.root_cause || '');
          if (metaText) lItem.appendChild(el('span', 'fa-lessons-banner-meta', metaText));
          lList.appendChild(lItem);
        });
        lessonsBanner.appendChild(lList);
        bodyWrap.appendChild(lessonsBanner);
      }

      bodyWrap.appendChild(renderPhaseSvg(sc, violations));

      var alertBox = el('div', 'dpam-rationale-box ' + (violations.length ? 'is-fail' : 'is-pass'));
      alertBox.id = 'faViolationAlert';
      if (violations.length) {
        alertBox.appendChild(el('strong', null, 'EVIDENCE-DESTRUCTION SEQUENCE ALERT (' + violations.length + '): '));
        alertBox.appendChild(document.createTextNode(violations.map(function (v) { return v.warning; }).join(' | ')));
      } else {
        alertBox.appendChild(el('strong', null, 'SEQUENCE INTEGRITY OK: '));
        alertBox.appendChild(document.createTextNode('All completed steps respect non-destructive-first FA evidence preservation.'));
      }
      bodyWrap.appendChild(alertBox);

      var btnRow = el('div', 'tutorial-delta-filters');
      var markNdeBtn = el('button', 'export-button', 'Complete All NDE Steps');
      markNdeBtn.id = 'faMarkNdeBtn';
      markNdeBtn.type = 'button';
      markNdeBtn.addEventListener('click', function () {
        sc.steps.forEach(function (s) {
          if (s.phase === 'NDE' && state.completedIds.indexOf(s.id) === -1) state.completedIds.push(s.id);
        });
        render();
      });
      var resetBtn = el('button', 'export-button', 'Reset Checklist');
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', function () {
        state.completedIds = [];
        render();
      });
      btnRow.appendChild(markNdeBtn);
      btnRow.appendChild(resetBtn);
      bodyWrap.appendChild(btnRow);

      var tblWrap = el('div', 'table-wrap');
      var tbl = el('table', 'cheat-sheet-table');
      var thead = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Done', 'Phase', 'FA Step & Objective', 'Governing Spec / Method', 'Destructive Guardrail'].forEach(function (c) {
        var th = el('th', null, c);
        th.scope = 'col';
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      tbl.appendChild(thead);

      var tbody = document.createElement('tbody');
      sc.steps.forEach(function (s) {
        var tr = document.createElement('tr');
        var tdChk = document.createElement('td');
        var chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.setAttribute('data-fa-step', s.id);
        chk.checked = state.completedIds.indexOf(s.id) !== -1;
        chk.addEventListener('change', function () {
          var idx = state.completedIds.indexOf(s.id);
          if (chk.checked && idx === -1) state.completedIds.push(s.id);
          else if (!chk.checked && idx !== -1) state.completedIds.splice(idx, 1);
          render();
        });
        tdChk.appendChild(chk);
        tr.appendChild(tdChk);

        tr.appendChild(el('td', null, s.phase));
        var tdTitle = el('td');
        tdTitle.appendChild(el('strong', null, s.title));
        tdTitle.appendChild(el('div', null, s.objective));
        tr.appendChild(tdTitle);
        tr.appendChild(el('td', null, s.spec));
        tr.appendChild(el('td', null, s.destroysIfEarly || 'Non-destructive'));
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      bodyWrap.appendChild(tblWrap);
    }

    function renderTechniques() {
      var bar = el('div', 'tutorial-filter-bar');
      var lbl = el('label', 'tutorial-filter-field');
      lbl.appendChild(el('span', null, 'Search 14 FA Lab Techniques'));
      var inp = document.createElement('input');
      inp.id = 'faTechSearchInput';
      inp.type = 'search';
      inp.value = state.techQuery;
      inp.placeholder = 'e.g. SEM, FIB, CSAM, RGA, OBIRCH, Dye-and-Pry...';
      inp.addEventListener('input', function () {
        state.techQuery = inp.value;
        renderTechRows();
      });
      lbl.appendChild(inp);
      bar.appendChild(lbl);

      var phaseBar = el('div', 'tutorial-delta-filters');
      ['ALL', 'NDE', 'LOC', 'OPEN', 'DEST'].forEach(function (ph) {
        var p = el('button', 'export-button tutorial-delta-pill' + (state.techPhase === ph ? ' is-active' : ''), ph);
        p.type = 'button';
        p.addEventListener('click', function () {
          state.techPhase = ph;
          render();
        });
        phaseBar.appendChild(p);
      });
      bodyWrap.appendChild(bar);
      bodyWrap.appendChild(phaseBar);

      var tblWrap = el('div', 'table-wrap');
      var tbl = el('table', 'cheat-sheet-table');
      tbl.id = 'faTechTable';
      var thead = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Technique', 'Phase / Destructive', 'Resolution', 'Defects & Signatures Detected', 'Lab Pitfall / Artifact'].forEach(function (c) {
        var th = el('th', null, c);
        th.scope = 'col';
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      tbl.appendChild(thead);
      var tbody = document.createElement('tbody');
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      bodyWrap.appendChild(tblWrap);

      function renderTechRows() {
        tbody.replaceChildren();
        filterFaTechniques(state.techQuery, state.techPhase).forEach(function (t) {
          var tr = document.createElement('tr');
          var td1 = el('td');
          td1.appendChild(el('strong', null, t.name));
          td1.appendChild(el('span', 'tutorial-delta-cat', t.spec));
          tr.appendChild(td1);
          tr.appendChild(el('td', null, t.phase + ' · Destructive: ' + t.destructive));
          tr.appendChild(el('td', null, t.resolution));
          tr.appendChild(el('td', null, t.detects));
          tr.appendChild(el('td', null, t.pitfalls));
          tbody.appendChild(tr);
        });
      }
      renderTechRows();
    }

    function renderComparator() {
      var pills = el('div', 'tutorial-delta-filters');
      FORENSIC_COMPARISONS.forEach(function (c) {
        var b = el('button', 'export-button tutorial-delta-pill' + (state.compId === c.id ? ' is-active' : ''), c.title);
        b.type = 'button';
        b.setAttribute('data-fa-comp', c.id);
        b.addEventListener('click', function () {
          state.compId = c.id;
          render();
        });
        pills.appendChild(b);
      });
      bodyWrap.appendChild(pills);

      var comp = getComparisonById(state.compId);
      var tblWrap = el('div', 'table-wrap');
      var tbl = el('table', 'cheat-sheet-table');
      tbl.id = 'faCompTable';
      var thead = document.createElement('thead');
      var hr = document.createElement('tr');
      ['Observable / Clue', comp.mechA, comp.mechB, 'Decisive Lab Test'].forEach(function (col) {
        var th = el('th', null, col);
        th.scope = 'col';
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      tbl.appendChild(thead);

      var tbody = document.createElement('tbody');
      comp.rows.forEach(function (r) {
        var tr = document.createElement('tr');
        var td0 = el('td');
        td0.appendChild(el('strong', null, r.observable));
        tr.appendChild(td0);
        tr.appendChild(el('td', null, r.sigA));
        tr.appendChild(el('td', null, r.sigB));
        tr.appendChild(el('td', null, r.decisiveTest));
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      bodyWrap.appendChild(tblWrap);

      var rule = el('div', 'dpam-rationale-box is-pass');
      rule.appendChild(el('strong', null, 'Forensic Verdict Rule: '));
      rule.appendChild(document.createTextNode(comp.verdictRule));
      bodyWrap.appendChild(rule);
    }

    function renderMrb() {
      var sc = getScenarioById(state.scenarioId);
      var violations = checkSequenceViolations(sc, state.completedIds);

      var ctrl = el('div', 'capm-finder-controls');
      function addTxt(id, lbl, key) {
        var l = el('label', 'precap-field');
        l.appendChild(el('span', null, lbl));
        var inp = document.createElement('input');
        inp.id = id;
        inp.type = 'text';
        inp.value = state.mrb[key];
        inp.addEventListener('input', function () {
          state.mrb[key] = inp.value;
          if (!suppressDraftSave) saveFaDraft(state);
        });
        l.appendChild(inp);
        ctrl.appendChild(l);
      }
      function addNum(id, lbl, key) {
        var l = el('label', 'precap-field');
        l.appendChild(el('span', null, lbl));
        var inp = document.createElement('input');
        inp.id = id;
        inp.type = 'number';
        inp.min = '1';
        inp.value = String(state.mrb[key]);
        inp.addEventListener('input', function () {
          var v = parseInt(inp.value, 10);
          if (Number.isFinite(v) && v >= 1) {
            state.mrb[key] = v;
            updateMrb();
          }
        });
        l.appendChild(inp);
        ctrl.appendChild(l);
      }
      function addSel(id, lbl, opts, key) {
        var l = el('label', 'precap-field');
        l.appendChild(el('span', null, lbl));
        var s = document.createElement('select');
        s.id = id;
        opts.forEach(function (o) {
          var op = document.createElement('option');
          op.value = o.v;
          op.textContent = o.t;
          if (state.mrb[key] === o.v) op.selected = true;
          s.appendChild(op);
        });
        s.addEventListener('change', function () {
          state.mrb[key] = s.value;
          updateMrb();
        });
        l.appendChild(s);
        ctrl.appendChild(l);
      }

      addTxt('faNcrInput', 'NCR / Case ID', 'ncrId');
      addTxt('faPartLotInput', 'Part / Date Lot', 'partLot');
      addSel('faMissionSel', 'Mission Assurance Level', [
        { v: 'l1', t: 'NASA Level 1 (Critical)' },
        { v: 'l2', t: 'NASA Level 2' },
        { v: 'l3', t: 'NASA Level 3' }
      ], 'missionLevel');
      addNum('faAffectedQty', 'Affected Units', 'affectedQty');
      addNum('faLotQty', 'Lot Size', 'lotQty');
      addSel('faSiblingSel', 'Virgin Sibling Lot DPA', [
        { v: 'untested', t: 'Untested (Pending)' },
        { v: 'clean', t: 'Clean (Zero Lot Defects)' },
        { v: 'anomalous', t: 'Anomalous (Lot Defect Confirmed)' }
      ], 'siblingDpa');
      addSel('faContainSel', 'Hardware Containment', [
        { v: 'flight', t: 'Flight / Delivered Hardware' },
        { v: 'wip', t: 'WIP / Incoming Quarantine' }
      ], 'containment');
      addSel('faRootSel', 'Root Cause Category', [
        { v: 'supplier_lot', t: 'Intrinsic Supplier / Wafer Lot' },
        { v: 'assembly', t: 'PCBA / Reflow / Workmanship' },
        { v: 'overstress', t: 'Circuit EOS / Overstress' },
        { v: 'handling', t: 'ESD / Handling / MSL' }
      ], 'rootCauseCategory');

      bodyWrap.appendChild(ctrl);

      var notesLbl = el('label', 'precap-field');
      notesLbl.style.marginBottom = '12px';
      notesLbl.appendChild(el('span', null, 'Lab Observations / SEM & X-Ray Findings'));
      var notesArea = document.createElement('textarea');
      notesArea.id = 'faNotesInput';
      notesArea.rows = 2;
      notesArea.placeholder = 'Document key SEM/EDS, X-ray, RGA, or cross-section findings...';
      notesArea.value = state.mrb.notes;
      notesArea.addEventListener('input', function () {
        state.mrb.notes = notesArea.value;
        if (!suppressDraftSave) saveFaDraft(state);
      });
      notesLbl.appendChild(notesArea);
      bodyWrap.appendChild(notesLbl);

      var kpiWrap = el('div', 'mlcc-kpi-strip');
      var dispBox = el('div', 'dpam-rationale-box');
      var eightDList = el('ul', 'tutorial-pitfall-list');
      bodyWrap.appendChild(kpiWrap);
      bodyWrap.appendChild(dispBox);
      bodyWrap.appendChild(eightDList);

      var btnBar = el('div', 'section-export-actions');
      btnBar.style.marginTop = '12px';
      var pdfBtn = el('button', 'saved-link-add', 'Export FA / MRB Dossier (PDF)');
      pdfBtn.id = 'faExportPdfBtn';
      pdfBtn.type = 'button';
      var mdBtn = el('button', 'export-button', 'Download Markdown');
      mdBtn.type = 'button';
      var cpBtn = el('button', 'export-button', 'Copy Markdown');
      cpBtn.type = 'button';
      var feedback = el('span', 'jedec-result-count');
      feedback.id = 'faExportFeedback';

      function getDisp() {
        return computeFaDisposition({
          scenarioId: state.scenarioId,
          missionLevel: state.mrb.missionLevel,
          affectedQty: state.mrb.affectedQty,
          lotQty: state.mrb.lotQty,
          siblingDpa: state.mrb.siblingDpa,
          containment: state.mrb.containment,
          rootCauseCategory: state.mrb.rootCauseCategory
        });
      }

      pdfBtn.addEventListener('click', function () {
        var bytes = buildFaDossierPdfBytes(state.mrb, sc, state.completedIds, violations, getDisp(), root.PdfReport);
        if (bytes && bytes.length) {
          var blob = new Blob([bytes], { type: 'application/pdf' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = (state.mrb.ncrId || 'fa-mrb-dossier').replace(/[^a-z0-9_-]/gi, '_') + '.pdf';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          feedback.textContent = 'Exported PDF (' + bytes.length + ' bytes)';
        }
      });

      mdBtn.addEventListener('click', function () {
        var md = buildFaDossierMarkdown(state.mrb, sc, state.completedIds, violations, getDisp());
        var blob = new Blob([md], { type: 'text/markdown' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = (state.mrb.ncrId || 'fa-mrb-dossier').replace(/[^a-z0-9_-]/gi, '_') + '.md';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });

      cpBtn.addEventListener('click', function () {
        var md = buildFaDossierMarkdown(state.mrb, sc, state.completedIds, violations, getDisp());
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(md);
        }
        feedback.textContent = 'Copied Markdown!';
      });

      btnBar.appendChild(pdfBtn);
      btnBar.appendChild(mdBtn);
      btnBar.appendChild(cpBtn);
      btnBar.appendChild(feedback);
      bodyWrap.appendChild(btnBar);

      function updateMrb() {
        var d = getDisp();
        kpiWrap.replaceChildren();
        [
          { k: 'MRB Risk Score', v: d.riskScore + ' / 100', cls: d.severityTone === 'blocker' ? 'is-fail' : '' },
          { k: 'Affected Lot %', v: d.affectedPct + '% (' + state.mrb.affectedQty + '/' + state.mrb.lotQty + ')', cls: '' },
          { k: 'Recommended Disposition', v: d.disposition, cls: d.severityTone === 'blocker' ? 'is-fail' : (d.severityTone === 'process' ? 'is-pass' : '') },
          { k: 'FA Sequence Alerts', v: violations.length + ' warnings', cls: violations.length ? 'is-fail' : 'is-pass' }
        ].forEach(function (c) {
          var box = el('div', 'mlcc-kpi');
          box.appendChild(el('span', null, c.k));
          box.appendChild(el('strong', c.cls, c.v));
          kpiWrap.appendChild(box);
        });

        dispBox.className = 'dpam-rationale-box ' + (d.severityTone === 'blocker' ? 'is-fail' : (d.severityTone === 'process' ? 'is-pass' : 'is-marginal'));
        dispBox.textContent = '';
        dispBox.appendChild(el('strong', null, d.disposition + ': '));
        dispBox.appendChild(document.createTextNode(d.rationale.join(' ')));

        eightDList.replaceChildren();
        d.eightD.forEach(function (item) {
          eightDList.appendChild(el('li', null, item));
        });
        if (!suppressDraftSave) {
          saveFaDraft(state);
        }
      }
      updateMrb();
    }

    function render() {
      renderSubtabs();
      bodyWrap.replaceChildren();
      if (state.subtab === 'techniques') renderTechniques();
      else if (state.subtab === 'comparator') renderComparator();
      else if (state.subtab === 'mrb') renderMrb();
      else if (state.subtab === 'curve' && diagApi && diagApi.renderCurveTracer) diagApi.renderCurveTracer(bodyWrap);
      else if (state.subtab === 'csam' && diagApi && diagApi.renderCsamLab) diagApi.renderCsamLab(bodyWrap);
      else if (state.subtab === 'rga' && diagApi && diagApi.renderRgaLab) diagApi.renderRgaLab(bodyWrap);
      else renderPlanner();
      if (!suppressDraftSave) {
        saveFaDraft(state);
      }
    }

    render();
    return { render: render };
  }

  function initFaWorkbench() {
    var mountEl = typeof document !== 'undefined' ? document.getElementById('faWorkbenchMount') : null;
    if (mountEl) return mountFaWorkbench(mountEl);
    return null;
  }

  return {
    FA_SCENARIOS: FA_SCENARIOS,
    FA_TECHNIQUES: FA_TECHNIQUES,
    FORENSIC_COMPARISONS: FORENSIC_COMPARISONS,
    getScenarioById: getScenarioById,
    getComparisonById: getComparisonById,
    checkSequenceViolations: checkSequenceViolations,
    filterFaTechniques: filterFaTechniques,
    computeFaDisposition: computeFaDisposition,
    buildFaDossierMarkdown: buildFaDossierMarkdown,
    buildFaDossierPdfBytes: buildFaDossierPdfBytes,
    getDossierSnapshot: getDossierSnapshot,
    mountFaWorkbench: mountFaWorkbench,
    initFaWorkbench: initFaWorkbench
  };
}));
