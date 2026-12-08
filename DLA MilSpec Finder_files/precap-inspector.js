(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PrecapInspector = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

  var PRECAP_PROFILES = [
    {
      id: '2010A',
      label: 'MIL-STD-883 TM 2010 — Cond A (Class S / V Space)',
      shortLabel: 'TM 2010 Cond A (Space)',
      spec: 'MIL-STD-883 Method 2010.14',
      tier: 'Space / Flight (Class S, QML-V)',
      summary: 'Strictest monolithic pre-cap criteria: >=75% ball pad area, 2.0-5.0X ball size, <=2X wedge tail, >=2X wire clearance, NO crossing wires, NO rebonding on die, >=75% die attach perimeter, conductive FOD >=0.5 mil rejected.'
    },
    {
      id: '2010B',
      label: 'MIL-STD-883 TM 2010 — Cond B (Class B / Q Military)',
      shortLabel: 'TM 2010 Cond B (Mil)',
      spec: 'MIL-STD-883 Method 2010.14',
      tier: 'Military / Aerospace (Class B, QML-Q)',
      summary: 'Standard military monolithic criteria: >=50% ball pad area, 2.0-6.0X ball size, <=3X wedge tail, >=1X wire clearance, controlled rebond allowed on clean pad area, >=50% die attach perimeter.'
    },
    {
      id: '2017K',
      label: 'MIL-STD-883 TM 2017 — Class K (Hybrid Space)',
      shortLabel: 'TM 2017 Class K (Space)',
      spec: 'MIL-STD-883 TM 2017.14 / TM 2010 / MIL-STD-750 TM 2069, 2070, 2072, 2073',
      tier: 'Space Hybrid / MCM (MIL-PRF-38534 Class K)',
      summary: 'Space hybrid/MCM pre-cap & element eval: enforces TM 2010 Cond A, MIL-STD-750 TM 2069/2070/2072/2073, element acquisition documents, substrate/via integrity, epoxies/staking, passives, and >=15 mil lid clearance.'
    },
    {
      id: '2017H',
      label: 'MIL-STD-883 TM 2017 — Class H (Hybrid Military)',
      shortLabel: 'TM 2017 Class H (Mil)',
      spec: 'MIL-STD-883 TM 2017.14 / TM 2010 / MIL-STD-750 TM 2069, 2070, 2072, 2073',
      tier: 'Military Hybrid / MCM (MIL-PRF-38534 Class H)',
      summary: 'Military hybrid/MCM pre-cap & element eval: enforces TM 2010 Cond B, MIL-STD-750 TM 2069/2070/2072/2073, element acquisition documents, substrate, epoxies/passives, and seal-ring checks.'
    },
    {
      id: '750',
      label: 'MIL-STD-750 TM 2069 / 2070 / 2072 / 2073 / 2074 (Discretes)',
      shortLabel: 'TM 750-2069/70/72/73/74',
      spec: 'MIL-STD-750 Methods 2069.2, 2070.2, 2072.7, 2073.2 & 2074.6',
      tier: 'Discrete & Hybrid-Element Semiconductors (MIL-PRF-19500 / 38534)',
      summary: 'Discrete & hybrid-element semiconductor visual: power MOSFETs (2069), microwave/RF multichip transistors (2070), BJT/FET transistors (2072), diode bare dice (2073), packaged diodes (2074), and element acquisition documents.'
    },
    {
      id: '2032',
      label: 'MIL-STD-883 TM 2032 — Passive Elements',
      shortLabel: 'TM 2032 (Passives)',
      spec: 'MIL-STD-883 Method 2032.3',
      tier: 'Chip Resistors, MLCCs, Thin-Film Networks & Inductors',
      summary: 'Passive element visual inspection: thin-film/thick-film resistor voids & laser-trim kerfs, MLCC/chip termination leaching & microcracks, and inductor winding/lead-dress checks.'
    }
  ];

  var PRECAP_STAGES = [
    { id: 'setup', num: 1, title: 'Pre-Inspection Setup, ESD & Calibration', shortTitle: '1. Setup & ESD', std: 'ANSI/ESD S20.20 · TM 2010 §3.1' },
    { id: 'metallization', num: 2, title: 'Monolithic Die — Metallization & Conductors', shortTitle: '2. Metallization', std: 'TM 2010 §3.2.1' },
    { id: 'passivation', num: 3, title: 'Monolithic Die — Diffusion, Passivation & Scribing', shortTitle: '3. Passivation & Die', std: 'TM 2010 §3.2.2–3.2.3' },
    { id: 'thinfilm', num: 4, title: 'On-Die Thin-Film Resistors & MOS Capacitors', shortTitle: '4. On-Die Passives', std: 'TM 2010 §3.2.4–3.2.5' },
    { id: 'dieattach', num: 5, title: 'Die Attach, Fillet Coverage & Bleedout', shortTitle: '5. Die Attach', std: 'TM 2010 §3.3.1 · TM 2017 §3.2' },
    { id: 'ballbond', num: 6, title: 'Wire Bonding — Gold Ball Bonds (TS / TC)', shortTitle: '6. Ball Bonds', std: 'TM 2010 §3.3.2' },
    { id: 'wedgebond', num: 7, title: 'Wire Bonding — Wedge / Ultrasonic Bonds & Tails', shortTitle: '7. Wedge Bonds', std: 'TM 2010 §3.3.3' },
    { id: 'wirerouting', num: 8, title: 'Wire Geometry, Looping, Clearance & Rework', shortTitle: '8. Wire Routing', std: 'TM 2010 §3.3.4' },
    { id: 'fod', num: 9, title: 'Package Cavity, Seal Ring, Leads & FOD', shortTitle: '9. Cavity & FOD', std: 'TM 2010 §3.3.5–3.3.6' },
    { id: 'hybrid', num: 10, title: 'Hybrid / MCM Substrates, Epoxies & Passives', shortTitle: '10. Hybrid / MCM', std: 'TM 2017 · MIL-PRF-38534' },
    { id: 'discrete', num: 11, title: 'Discrete & Element Visual (2069 / 2070 / 2072 / 2073)', shortTitle: '11. Discretes (750)', std: 'MIL-STD-750 TM 2069 / 2070 / 2072 / 2073' },
    { id: 'passive', num: 12, title: 'Passive Elements & Pre-Seal Sign-Off', shortTitle: '12. Passives & Sign-Off', std: 'TM 2032 · TM 2010 §4' }
  ];

  var PRECAP_CRITERIA = [
    // STAGE 1: Setup & Calibration
    {
      id: 'PC-01',
      stageId: 'setup',
      title: 'ESD Workstation, Ionization & Grounding Verification',
      ref: 'ANSI/ESD S20.20 · MIL-STD-883 TM 2010 §3.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750', '2032'],
      mag: 'N/A (Workstation Pre-Check)',
      illum: 'Ambient Cleanroom',
      condA: 'Wrist strap <35 MΩ; mat 10^6–10^9 Ω; ionizer offset <±35 V; grounded vacuum wand & scope stage.',
      condB: 'Wrist strap <35 MΩ; mat 10^6–10^9 Ω; ionizer offset <±50 V; grounded stage.',
      lookFor: 'Verify daily wrist-strap tester log, static-dissipative mat ground snap, ionizer balance LED, and conductive/dissipative tray before opening any Waffle Pack or GEL-PAK.',
      acceptText: 'All ESD monitors green; ionizer within ±35 V; grounded stainless/carbon-filled tweezers or grounded vacuum pickup.',
      marginalText: 'Ionizer drift ±35–50 V or approaching calibration due date; re-balance or swap station before handling Class S/K.',
      failText: 'Unverified/failed wrist strap, ungrounded metal tweezers, or missing ionizer on unpassivated GaAs/CMOS die.',
      diagram: 'esd_setup'
    },
    {
      id: 'PC-02',
      stageId: 'setup',
      title: 'Microscope Magnification, Illumination & Reticle Calibration',
      ref: 'MIL-STD-883 TM 2010 §3.1.1 · TM 2017 §3.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750', '2032'],
      mag: 'Low: 30X–60X · High: 100X–200X',
      illum: 'Brightfield + Oblique / Darkfield',
      condA: '100% High Power (100X–200X) for die features + 100% Low Power (30X–60X) for wires/die attach/FOD; calibrated 0.1 mil reticle.',
      condB: 'High Power (75X–150X) for die + Low Power (30X–60X) for assembly; calibrated ocular scale.',
      lookFor: 'Verify objective parfocal alignment, stage micrometer calibration (0.5 mil / 12.7 µm & 1.0 mil divisions), and oblique/ring light angle for 3D wire loop and FOD contrast.',
      acceptText: 'Crisp focus across full field; calibrated reticle matches stage micrometer within ±5%; both brightfield & oblique functional.',
      marginalText: 'Dirty eyepiece/objective reducing contrast or unverified reticle factor — clean optics and verify scale before lot start.',
      failText: 'Uncalibrated reticle, insufficient magnification (<100X for monolithic die), or missing oblique illumination for wire/FOD.',
      diagram: 'microscope_reticle'
    },
    {
      id: 'PC-03',
      stageId: 'setup',
      title: 'Lot Traceability, Die Revision & Pin-1 Orientation',
      ref: 'MIL-STD-883 TM 2010 §3.1.2 · TM 2017 §3.1.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750', '2032'],
      mag: 'Low Power 30X–60X',
      illum: 'Brightfield / Oblique',
      condA: '100% match to bonding diagram rev, die part/mask mark, and Pin-1 cavity index.',
      condB: '100% match to bonding diagram rev and Pin-1 orientation.',
      lookFor: 'Compare die top-metal logo/mask revision and Pin-1 fiducial (dot, notch, chamfered corner) against the controlled Bonding Diagram.',
      acceptText: 'Die mask code, wafer lot traveler, and Pin-1 orientation match bonding diagram 100%.',
      marginalText: 'Faint/partially etched die logo that is still legible under oblique light; verify against traveler.',
      failText: 'Wrong die revision, rotated die (90°/180°/270°), or mismatched Pin-1 index.',
      diagram: 'pin1_orientation'
    },

    // STAGE 2: Metallization
    {
      id: 'PC-04',
      stageId: 'metallization',
      title: 'Metallization Scratches & Voids',
      ref: 'MIL-STD-883 TM 2010 §3.2.1.1',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Reject any scratch/void exposing underlying oxide or reducing undisturbed conductor width >25% (or >50% at bond pad).',
      condB: 'Reject scratch/void reducing undisturbed conductor width >50% or exposing oxide in narrow trace.',
      lookFor: 'Scan all Al/Au/Cu interconnect traces and bond pads at 100X–200X. Measure remaining undisturbed metal width across the narrowest cross-section.',
      acceptText: 'Superficial probe/tweezer mark in metal surface only; >75% (Cond A) or >50% (Cond B) width undisturbed; no oxide exposed.',
      marginalText: 'Scratch reducing trace width 20%–25% (Cond A) or 40%–50% (Cond B) without oxide exposure — verify with reticle.',
      failText: 'Scratch/void exposing underlying SiO2/nitride or reducing conductor width >25% (Cond A) / >50% (Cond B).',
      diagram: 'met_scratch'
    },
    {
      id: 'PC-05',
      stageId: 'metallization',
      title: 'Metallization Bridging & Adjacent Trace Clearance',
      ref: 'MIL-STD-883 TM 2010 §3.2.1.2',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Reject any smear/bridge reducing design spacing between adjacent metallization to <50% of nominal (or <0.1 mil).',
      condB: 'Reject any bridge reducing design spacing to <25% of nominal or shorting traces.',
      lookFor: 'Inspect tight bus lines, interdigitated fingers, and pad-to-pad gaps for unetched metal residues, smears, or whiskers.',
      acceptText: 'Clean, sharp photolithography edges; >75% of nominal spacing preserved everywhere.',
      marginalText: 'Minor metal burr reducing spacing to 50%–60% of nominal (Cond A) without bridging.',
      failText: 'Metal bridge/smear reducing spacing <50% (Cond A) / <25% (Cond B) or creating a direct short.',
      diagram: 'met_bridging'
    },
    {
      id: 'PC-06',
      stageId: 'metallization',
      title: 'Metallization Corrosion, Discoloration & Hillocks',
      ref: 'MIL-STD-883 TM 2010 §3.2.1.3',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Darkfield',
      condA: 'Reject any corrosion, chemical stain, dendritic growth, darkened/pitted Al, or hillocks piercing passivation.',
      condB: 'Reject any active corrosion, pitting, or flaking; minor uniform thermal tint acceptable if bondable.',
      lookFor: 'Look for dark/blackened spots, white Al(OH)3 bloom around bond pads, rainbow interference fringes under metal, or bright hillock spikes in darkfield.',
      acceptText: 'Uniform bright silvery Al (or uniform Au) luster; zero pitting, dendrites, or white corrosion halo.',
      marginalText: 'Slight uniform alloy/thermal tint on bond pad from wafer probe without pitting or contamination.',
      failText: 'Any localized corrosion, pitting, chemical etching, dendritic growth, or Al(OH)3 bloom.',
      diagram: 'met_corrosion'
    },
    {
      id: 'PC-07',
      stageId: 'metallization',
      title: 'Metallization Adherence, Lifting & Peeling',
      ref: 'MIL-STD-883 TM 2010 §3.2.1.4',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Oblique / Brightfield',
      condA: 'Zero lifting, peeling, curling, or blistering of metallization permitted anywhere on die.',
      condB: 'Zero lifting or peeling permitted; blistering >25% trace width rejected.',
      lookFor: 'Use oblique lighting at trace edges, bond pads, and die perimeter to catch shadows under curled or blistered metal film.',
      acceptText: 'Flat, fully adherent metallization with crisp edges and zero shadows/blisters.',
      marginalText: 'Slight edge roughness from etch <10% of trace width, fully flat and adherent.',
      failText: 'Any lifted, curled, or blistered metallization flap or delaminating bond pad.',
      diagram: 'met_lifting'
    },
    {
      id: 'PC-08',
      stageId: 'metallization',
      title: 'Oxide Step Coverage & Contact Window Alignment',
      ref: 'MIL-STD-883 TM 2010 §3.2.1.5',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 150X–200X',
      illum: 'Brightfield / DIC',
      condA: 'Reject microcracks, necking >25% at oxide steps, or contact window misalignment leaving <50% contact area.',
      condB: 'Reject open/cracked step coverage or contact misalignment <25% overlap.',
      lookFor: 'Focus up and down at deep contact vias and poly/field-oxide steps to detect dark shadow lines (mouse-hole voids) or misaligned metal-to-contact overlap.',
      acceptText: 'Smooth continuous metal over oxide steps; contact window centered with full metal surround.',
      marginalText: 'Minor contact offset still maintaining >=50% contact area and full perimeter ring.',
      failText: 'Step-coverage microcrack/void or contact window exposed outside metal surround.',
      diagram: 'step_coverage'
    },

    // STAGE 3: Passivation, Diffusion & Scribing
    {
      id: 'PC-09',
      stageId: 'passivation',
      title: 'Diffusion & Active Junction Faults',
      ref: 'MIL-STD-883 TM 2010 §3.2.2.1',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Reject any oxide fault, pinhole, or diffusion irregularity bridging two diffused areas, PN junctions, or isolation moats.',
      condB: 'Reject any diffusion/oxide fault bridging active junctions or reducing isolation <50%.',
      lookFor: 'Inspect active transistor/MOSFET regions for irregular color fringes, pinholes in gate/field oxide, or diffused fingers touching adjacent wells.',
      acceptText: 'Clean, uniform oxide colors; sharp diffusion boundaries with full isolation spacing.',
      marginalText: 'Cosmetic oxide thickness color variation outside active junction with no pinhole.',
      failText: 'Oxide pinhole, diffusion spike, or fault bridging PN junction or isolation region.',
      diagram: 'oxide_junction'
    },
    {
      id: 'PC-10',
      stageId: 'passivation',
      title: 'Passivation / Glassivation Cracks, Crazing & Voids',
      ref: 'MIL-STD-883 TM 2010 §3.2.2.2',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Darkfield',
      condA: 'Reject any passivation crack, crazing, or missing glassivation over metallization (outside bond pads) or bridging adjacent traces.',
      condB: 'Reject passivation voids/cracks bridging two adjacent conductors or exposing >25% of a trace.',
      lookFor: 'Scan across top metal buses in darkfield (cracks glow brightly) and brightfield for spiderweb crazing, flaking, or pinholes in Si3N4/PSG.',
      acceptText: 'Intact, crack-free glassivation over 100% of active circuitry and interconnects.',
      marginalText: 'Isolated hairline crack in field oxide outside metallization/active area (Cond B only).',
      failText: 'Passivation crack/void over metallization, spiderweb crazing, or flaking glassivation.',
      diagram: 'passivation_crack'
    },
    {
      id: 'PC-11',
      stageId: 'passivation',
      title: 'Passivation Window Etch & Bond Pad Opening',
      ref: 'MIL-STD-883 TM 2010 §3.2.2.3',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Glassivation must be completely cleared from bond pad bonding area; no over-etch exposing bare silicon around pad.',
      condB: 'Bond pad opening >=75% clear; no exposed active silicon shorting to pad.',
      lookFor: 'Check perimeter of every bond pad for unetched glassivation rings ("scum") encroaching on ball/wedge zone or over-etched moat.',
      acceptText: 'Crisp passivation window centered inside bond pad metal; clean Al/Au surface.',
      marginalText: 'Slight window offset <10% still leaving full bonding zone clear and metal margin intact.',
      failText: 'Passivation encroaching into bond zone (>25%) or over-etch exposing silicon/oxide under pad.',
      diagram: 'pad_window'
    },
    {
      id: 'PC-12',
      stageId: 'passivation',
      title: 'Die Cracks, Edge Chips & Active Margin',
      ref: 'MIL-STD-883 TM 2010 §3.2.3.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Brightfield',
      condA: 'Reject ANY crack in active area or scribe crack extending toward active circuitry, or edge chip <1.0 mil (25 µm) from metallization/diffusion.',
      condB: 'Reject cracks entering active area or edge chips <0.5 mil from metallization/scribe guard ring.',
      lookFor: 'Trace all 4 die edges and corners under oblique light. Watch for conchoidal chips, vertical hairline cracks, or crack tips pointing inward.',
      acceptText: 'Clean sawn edges; any minor outer-kerf chip >2.0 mil from seal ring/metallization.',
      marginalText: 'Outer scribe-street chip 1.0–1.5 mil from guard ring with no crack propagation.',
      failText: 'Any crack propagating toward active area, corner crack >50% thickness, or chip <1.0 mil (Cond A) / <0.5 mil (Cond B) from metal.',
      diagram: 'die_crack_chip'
    },
    {
      id: 'PC-13',
      stageId: 'passivation',
      title: 'Scribe-Line Residual Silicon & Saw Undercutting',
      ref: 'MIL-STD-883 TM 2010 §3.2.3.2',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique / Darkfield',
      condA: 'Reject any loose/hanging silicon slivers, burrs, or saw undercutting that could detach during vibration/shock.',
      condB: 'Reject loose silicon slivers or overhangs >1.0 mil.',
      lookFor: 'Tilt or use oblique illumination along saw streets and die sidewalls to spot protruding silicon ears or delaminated backside metal.',
      acceptText: 'Smooth, clean dicing street; zero hanging silicon slivers or backside metal burrs.',
      marginalText: 'Tiny attached kerf roughness <0.3 mil fully supported by die attach fillet.',
      failText: 'Hanging silicon sliver ("mouse-ear"), protruding burr, or saw undercut.',
      diagram: 'scribe_sliver'
    },

    // STAGE 4: On-Die Thin-Film & MOS Passives
    {
      id: 'PC-14',
      stageId: 'thinfilm',
      title: 'Thin-Film Resistor Width, Voids & Pitting',
      ref: 'MIL-STD-883 TM 2010 §3.2.4 · TM 2032 §3.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '2032'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Reject voids, pinholes, or edge necking reducing resistor film width >25% or exposing substrate.',
      condB: 'Reject voids/necking reducing resistor width >50%.',
      lookFor: 'Inspect NiCr, TaN, or SiCr thin-film serpentine bodies for pinholes, etch undercuts, and current-crowding necks.',
      acceptText: 'Uniform film color and sharp edges; >85% nominal width everywhere.',
      marginalText: 'Pinpoint void reducing effective width 15%–25% (Cond A) away from bends.',
      failText: 'Void/necking >25% (Cond A) / >50% (Cond B) or bridging across serpentine legs.',
      diagram: 'thinfilm_resistor'
    },
    {
      id: 'PC-15',
      stageId: 'thinfilm',
      title: 'Laser-Trim Kerf Cleanout & Microcracks',
      ref: 'MIL-STD-883 TM 2010 §3.2.4.2 · TM 2032 §3.2',
      profiles: ['2010A', '2010B', '2017K', '2017H', '2032'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Darkfield',
      condA: 'Kerf must be completely vaporized (no conductive debris), >=50% resistor width remaining, zero radial microcracks.',
      condB: 'Clean kerf; >=25%–50% remaining width per drawing; no cracks bridging legs.',
      lookFor: 'Look inside laser L-cut or plunge-cut kerf for unvaporized metal filaments, slag globules, or dark microcracks at the kerf tip.',
      acceptText: 'Clean, debris-free kerf with >=50% undisturbed resistor path and zero microcracks.',
      marginalText: 'Minor slag at kerf entrance not bridging kerf; >=50% width intact.',
      failText: 'Incomplete kerf vaporization, radial microcrack from kerf tip, or <50% remaining width.',
      diagram: 'laser_trim'
    },
    {
      id: 'PC-16',
      stageId: 'thinfilm',
      title: 'On-Die MOS / MIM Capacitor Dielectric & Top Plate',
      ref: 'MIL-STD-883 TM 2010 §3.2.5',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Zero dielectric pinholes, top-plate edge shorts, or breakdown discoloration permitted.',
      condB: 'Zero dielectric pinholes or top-plate shorts.',
      lookFor: 'Inspect capacitor top-plate perimeter for metal overlap past dielectric edge and scan plate surface for dark pinhole craters.',
      acceptText: 'Top plate fully within dielectric boundary; uniform color; zero pinholes.',
      marginalText: 'Minor top-plate edge wave still maintaining full dielectric margin.',
      failText: 'Dielectric pinhole, top-plate overhanging dielectric edge, or arc/burn mark.',
      diagram: 'mos_capacitor'
    },

    // STAGE 5: Die Attach
    {
      id: 'PC-17',
      stageId: 'dieattach',
      title: 'Die Attach Fillet Coverage (Eutectic / Epoxy / Glass)',
      ref: 'MIL-STD-883 TM 2010 §3.3.1.1 · TM 2017 §3.2.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: '>=75%–100% perimeter wetting (or 3 complete sides + >=50% of 4th side); continuous visible fillet.',
      condB: '>=50% perimeter wetting (2 adjacent sides or 50% total perimeter) with continuous support.',
      lookFor: 'Inspect all 4 sides of the die at 30X–60X with oblique lighting to verify continuous Au-Si eutectic or Ag-epoxy fillet.',
      acceptText: 'Continuous, uniform wetting fillet around 100% (or >=75% Cond A / >=50% Cond B) of die perimeter.',
      marginalText: 'Fillet 75%–85% (Cond A) or 50%–60% (Cond B) with minor dry corner; verify no die tilt.',
      failText: 'Insufficient fillet (<75% Cond A / <50% Cond B), unbonded corner overhang, or dry/cracked eutectic.',
      diagram: 'die_attach_fillet'
    },
    {
      id: 'PC-18',
      stageId: 'dieattach',
      title: 'Fillet Height, Creep & Top-Surface Bridging',
      ref: 'MIL-STD-883 TM 2010 §3.3.1.2',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Fillet height must not exceed 50% of die thickness where it could bridge to top edge/metallization.',
      condB: 'Fillet must not reach top surface of die or short active edge.',
      lookFor: 'View die sidewalls at ~45° oblique angle to judge vertical meniscus climb of conductive epoxy or eutectic preform.',
      acceptText: 'Smooth concave meniscus reaching 25%–50% of die sidewall height; zero top-edge contact.',
      marginalText: 'Localized meniscus climbing 60%–75% of sidewall height, still clearly below top edge.',
      failText: 'Epoxy/eutectic touching top die surface, curling over die edge, or shorting scribe/pad.',
      diagram: 'fillet_height'
    },
    {
      id: 'PC-19',
      stageId: 'dieattach',
      title: 'Epoxy Bleedout / Resin Creep & Outgassing Halo',
      ref: 'MIL-STD-883 TM 2010 §3.3.1.3 · TM 2017 §3.2.2',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Darkfield',
      condA: 'Zero resin bleedout on bond pads, active die surface, or package wire-bond posts.',
      condB: 'No resin bleedout on bond pads or bond posts; minor bleed on substrate <2 mil from fillet.',
      lookFor: 'Look for a glossy/iridescent clear resin ring creeping outward from silver epoxy onto gold bond fingers or up die sidewalls.',
      acceptText: 'Crisp epoxy fillet edge; clean gold bond posts and die pads with zero resin halo.',
      marginalText: 'Slight <1 mil clear resin halo on ceramic/substrate away from all bond posts.',
      failText: 'Resin bleedout contaminating package bond posts, die bond pads, or seal ring.',
      diagram: 'epoxy_bleedout'
    },
    {
      id: 'PC-20',
      stageId: 'dieattach',
      title: 'Die Tilt, Placement Alignment & Voids',
      ref: 'MIL-STD-883 TM 2010 §3.3.1.4 · TM 2017 §3.2.3',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: 'Die tilt <=5° (or within bonder depth-of-field); die completely within attach pad; no visible fillet voids.',
      condB: 'Die tilt <=10°; die within attach pad; no unbonded edge voids.',
      lookFor: 'Check focus plane across all 4 corners of the die (defocus indicates tilt) and verify die sits inside the metallized paddle.',
      acceptText: 'Die flat (<2° tilt), centered on paddle, all 4 corners in simultaneous focus.',
      marginalText: 'Minor rotational skew (2°–4°) not violating wire clearance or pad boundaries.',
      failText: 'Severe die tilt (>5°/10°), die overhanging paddle edge, or large void/crack under corner.',
      diagram: 'die_tilt'
    },

    // STAGE 6: Ball Bonds
    {
      id: 'PC-21',
      stageId: 'ballbond',
      title: 'Gold Ball Bond Diameter & Aspect Ratio',
      ref: 'MIL-STD-883 TM 2010 §3.3.2.1',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Ball diameter must be 2.0X to 5.0X nominal wire diameter (e.g., 2.0–5.0 mil for 1.0 mil Au wire).',
      condB: 'Ball diameter must be 2.0X to 6.0X nominal wire diameter.',
      lookFor: 'Measure ball diameter with calibrated ocular reticle and compare to wire diameter (typically 0.7, 1.0, or 1.25 mil).',
      acceptText: 'Uniform round ball 2.5X–4.0X wire diameter with clean capillary imprint.',
      marginalText: 'Ball at 2.0X–2.2X or 4.6X–5.0X (Cond A) — inspect closely for lift or pad overhang.',
      failText: 'Undersized "nail-head" (<2.0X) or over-squashed pancake ball (>5.0X Cond A / >6.0X Cond B).',
      diagram: 'ball_size'
    },
    {
      id: 'PC-22',
      stageId: 'ballbond',
      title: 'Ball Bond Pad Placement & Bond Area',
      ref: 'MIL-STD-883 TM 2010 §3.3.2.2',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: '>=75% of ball bond area must lie within the unpassivated bond pad; zero contact with adjacent metal/silicon.',
      condB: '>=50% of ball bond area within bond pad; zero contact with adjacent metal/silicon.',
      lookFor: 'Check every ball bond against the pad metal boundary and glassivation opening. Ensure no overhang onto active circuitry.',
      acceptText: 'Ball 100% centered inside unpassivated bond pad with clear Al margin all around.',
      marginalText: 'Slightly off-center ball with 75%–85% (Cond A) or 50%–65% (Cond B) inside pad, no passivation overlap.',
      failText: '<75% (Cond A) / <50% (Cond B) ball area on pad, or ball touching adjacent trace/unpassivated silicon.',
      diagram: 'ball_placement'
    },
    {
      id: 'PC-23',
      stageId: 'ballbond',
      title: 'Ball Concentricity, Neckdown & Golf-Clubbing',
      ref: 'MIL-STD-883 TM 2010 §3.3.2.3',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Oblique',
      condA: 'Wire exit centered in ball; reject "golf-club" eccentric balls, neck cracks, or >25% wire neck reduction.',
      condB: 'Wire exit within ball perimeter; reject >25% neck reduction or severe golf-clubbing.',
      lookFor: 'Look straight down at the capillary neck transition; an off-center wire exit ("golf club") indicates EFO/capillary misalignment.',
      acceptText: 'Wire exits concentrically from center of ball; smooth heat-affected zone transition.',
      marginalText: 'Minor wire-exit offset <20% of ball radius with zero neck cracking or thinning.',
      failText: 'Severe "golf-club" eccentric ball, neck crack, or >25% neck diameter reduction.',
      diagram: 'ball_golfclub'
    },
    {
      id: 'PC-24',
      stageId: 'ballbond',
      title: 'Intermetallic Formation ("Purple Plague") & Lifted Balls',
      ref: 'MIL-STD-883 TM 2010 §3.3.2.4',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Oblique',
      condA: 'Reject any lifted/peeling ball edge, dark brittle Au-Al intermetallic ring ("purple plague"), or pad cratering.',
      condB: 'Reject lifted balls, cratering, or excessive dark Au-Al intermetallic voiding.',
      lookFor: 'Check ball-to-Al-pad interface for dark purple/black annular rings, Kirkendall voiding, or dark shadow under lifted ball perimeter.',
      acceptText: 'Clean gold-to-aluminum interface; tight perimeter contact; zero cratering.',
      marginalText: 'Faint uniform tan/gold thermal intermetallic rim after bake without voiding or lift.',
      failText: 'Dark purple/black brittle intermetallic ring, lifted ball edge, or cracked/cratered pad silicon.',
      diagram: 'ball_plague_lift'
    },

    // STAGE 7: Wedge Bonds
    {
      id: 'PC-25',
      stageId: 'wedgebond',
      title: 'Wedge / Stitch Bond Width & Length',
      ref: 'MIL-STD-883 TM 2010 §3.3.3.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Wedge width 1.2X to 3.0X wire diameter (1.5X–5.0X length for Al/Au); >=75% bond on pad/post.',
      condB: 'Wedge width 1.2X to 3.0X wire diameter (1.5X–6.0X length); >=50% bond on pad/post.',
      lookFor: 'Inspect both die-side Al wedges and package-post Au crescent/stitch bonds for proper ultrasonic deformation.',
      acceptText: 'Uniform 1.5X–2.2X width deformation, 2.0X–4.0X length, centered on post/pad.',
      marginalText: 'Deformation near 1.25X (slightly cold) or 2.8X (slightly over-squashed) — verify heel integrity.',
      failText: 'Under-bonded (<1.2X width, poor squish) or over-deformed (>3.0X width, thin/torn metal).',
      diagram: 'wedge_size'
    },
    {
      id: 'PC-26',
      stageId: 'wedgebond',
      title: 'Wedge Heel Cracks & Tool Marks',
      ref: 'MIL-STD-883 TM 2010 §3.3.3.2',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Oblique',
      condA: 'Reject ANY crack, tear, or >25% cross-section reduction at the wedge heel.',
      condB: 'Reject heel cracks/tears or >25% cross-section reduction.',
      lookFor: 'Focus on the sharp transition where the wire rises out of the back of the wedge/crescent bond; look for dark transverse fissures.',
      acceptText: 'Smooth, continuous heel transition with <15% wire thickness reduction and zero cracks.',
      marginalText: 'Noticeable tool mark with 15%–25% reduction, no visible crack under 200X oblique.',
      failText: 'Transverse heel crack, torn wire strand, or >25% cross-section reduction at heel.',
      diagram: 'wedge_heel'
    },
    {
      id: 'PC-27',
      stageId: 'wedgebond',
      title: 'Bond Tail Length & Loose Tail Clearance',
      ref: 'MIL-STD-883 TM 2010 §3.3.3.3',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Oblique',
      condA: 'Tail length <=2.0X wire diameter; zero loose/upturned tails or tails violating adjacent clearance.',
      condB: 'Tail length <=3.0X wire diameter; no tail bridging >50% of pad-to-pad gap.',
      lookFor: 'Measure the wire tail extending past the back of every wedge/crescent bond and verify it is flat and well clear of adjacent traces.',
      acceptText: 'Cleanly sheared tail <=1.5X wire diameter, flat on post/pad.',
      marginalText: 'Tail 1.8X–2.0X (Cond A) or 2.5X–3.0X (Cond B), flat and clear of neighbors.',
      failText: 'Long tail (>2X Cond A / >3X Cond B), upturned/loose "pig-tail", or tail violating spacing.',
      diagram: 'wedge_tail'
    },

    // STAGE 8: Wire Routing & Rework
    {
      id: 'PC-28',
      stageId: 'wirerouting',
      title: 'Wire-to-Wire, Die-Edge & Metallization Clearance',
      ref: 'MIL-STD-883 TM 2010 §3.3.4.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low 30X–60X + Oblique',
      illum: 'Oblique + Brightfield',
      condA: 'Minimum 2.0X wire diameter clearance between adjacent wires, die edge, and unpassivated metallization.',
      condB: 'Minimum 1.0X wire diameter clearance between adjacent wires and die edge.',
      lookFor: 'Scan from multiple oblique angles to check 3D clearance over the unpassivated silicon die edge and between converging bond wires.',
      acceptText: 'Uniform fan-out; >=3X wire diameter clearance everywhere; high clear arc over die edge.',
      marginalText: 'Clearance 2.0X–2.5X (Cond A) or 1.0X–1.5X (Cond B) at tightest point.',
      failText: 'Clearance <2.0X (Cond A) / <1.0X (Cond B), or wire touching/sagging onto die edge.',
      diagram: 'wire_clearance'
    },
    {
      id: 'PC-29',
      stageId: 'wirerouting',
      title: 'Wire Crossing & Loop Height / Lid Clearance',
      ref: 'MIL-STD-883 TM 2010 §3.3.4.2',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Crossing wires are PROHIBITED. Loop apex must clear lid/seal plane by >=5–10 mil.',
      condB: 'Crossing wires permitted ONLY if >=2X wire diameter vertical separation and not over active die; >=5 mil lid clearance.',
      lookFor: 'Check entire wire fan-out for any overlapping trajectories and measure loop apex Z-height using calibrated focus drum against seal ring.',
      acceptText: 'Zero crossing wires; uniform loop height well below seal ring plane (>=10 mil lid clearance).',
      marginalText: 'Loop apex within 5–7 mil of lid plane (verify package lid step/dimple clearance).',
      failText: 'ANY crossing wires in Cond A, touching/near-touching crossing in Cond B, or loop above seal ring.',
      diagram: 'wire_crossing'
    },
    {
      id: 'PC-30',
      stageId: 'wirerouting',
      title: 'Wire Nicks, Kinks, Sags & Diameter Reduction',
      ref: 'MIL-STD-883 TM 2010 §3.3.4.3',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Brightfield',
      condA: 'Reject any wire with nick, cut, crimp, or sharp kink reducing diameter >25%, or excessive sag/S-bow.',
      condB: 'Reject >25% diameter reduction, sharp kinks, or sag violating 1X clearance.',
      lookFor: 'Follow each wire from 1st bond to 2nd bond for tweezer nicks, sharp bends ("kinks"), or lateral S-sweep.',
      acceptText: 'Smooth parabolic loop; uniform wire diameter; zero kinks or tool nicks.',
      marginalText: 'Slight smooth lateral bow (<15% span) maintaining full >2X clearance.',
      failText: 'Sharp kink, tweezer nick >25% diameter, or severe sag touching die/package.',
      diagram: 'wire_nick_sag'
    },
    {
      id: 'PC-31',
      stageId: 'wirerouting',
      title: 'Rebonding / Double-Bonding Limits',
      ref: 'MIL-STD-883 TM 2010 §3.3.4.4',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Class S / Cond A: NO rebonding permitted on top of an existing bond or on a lifted bond site on the die.',
      condB: 'Max 1 rebond permitted on separate clean pad area if >=50% undisturbed pad remains and documented.',
      lookFor: 'Inspect every bond pad and package post for double-imprints, stacked balls, or abandoned lifted-bond craters.',
      acceptText: 'Single clean bond per pad and per package post; zero rework marks.',
      marginalText: 'Cond B only: Single rebond on adjacent clean post/pad area (>=50% intact) logged on traveler.',
      failText: 'ANY rebond on die in Cond A, bond-on-top-of-bond, or >1 rebond on same pad in Cond B.',
      diagram: 'wire_rebond'
    },

    // STAGE 9: Cavity, Seal Ring & FOD
    {
      id: 'PC-32',
      stageId: 'fod',
      title: 'Conductive Foreign Material (FOD) & Solder/Au Balls',
      ref: 'MIL-STD-883 TM 2010 §3.3.5.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Darkfield',
      condA: 'Reject ANY loose or attached conductive particle >=0.5 mil (12.7 µm), or any particle bridging >25% of adjacent conductor spacing.',
      condB: 'Reject conductive FOD >=1.0 mil (25.4 µm) or bridging >50% of spacing.',
      lookFor: 'Use bright oblique/darkfield illumination across cavity floor, die surface, and bond posts to catch metallic glint from Au/solder balls or wire clippings.',
      acceptText: 'Zero conductive particles, wire clippings, or solder/Au splatter anywhere in cavity.',
      marginalText: 'Attached sub-0.5 mil speck on inert cavity floor (Cond B only) — clean with dry N2 if loose.',
      failText: 'Any loose conductive particle, wire clipping, solder ball, or attached FOD >=0.5 mil (Cond A) / >=1.0 mil (Cond B).',
      diagram: 'fod_conductive'
    },
    {
      id: 'PC-33',
      stageId: 'fod',
      title: 'Non-Conductive FOD, Fibers & Chemical Residue',
      ref: 'MIL-STD-883 TM 2010 §3.3.5.2',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750', '2032'],
      mag: 'Low 30X–60X + Darkfield',
      illum: 'Oblique / UV-Darkfield',
      condA: 'Zero lint, fibers, dust, flux, or stain residue on die surface, bond pads, or seal ring.',
      condB: 'No fibers/debris >2.0 mil or bridging conductors; no flux/ionic residue on active die.',
      lookFor: 'Scan in darkfield for glowing cleanroom lint/fibers and in brightfield for dried solvent/flux rings.',
      acceptText: 'Spotless cavity, die, and bond posts; zero fibers or stain rings.',
      marginalText: 'Single sub-1 mil inert dust speck on outer ceramic ledge (blow off with ionized N2).',
      failText: 'Lint fiber across wires/die, dried flux/water stain on active die, or organic debris.',
      diagram: 'fod_nonconductive'
    },
    {
      id: 'PC-34',
      stageId: 'fod',
      title: 'Seal Ring Cleanliness, Plating & Scratches',
      ref: 'MIL-STD-883 TM 2010 §3.3.6.1 · TM 2017 §3.4',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 30X–60X',
      illum: 'Brightfield + Oblique',
      condA: 'Reject radial scratches crossing >25% of seal ring width, Au/Ni plating blistering, or epoxy/FOD on seal ring.',
      condB: 'Reject radial scratches >50% width, peeling plating, or seal-ring contamination.',
      lookFor: 'Trace 360° around the Kovar/ceramic seal ring for radial tweezer scratches, epoxy smears, or plating blisters that compromise hermetic seam welding.',
      acceptText: 'Clean, flat, continuous Au/Ni seal ring 360° around perimeter; zero scratches or epoxy.',
      marginalText: 'Circumferential buff mark <10% depth not crossing radially.',
      failText: 'Radial scratch >25% (Cond A) / >50% (Cond B) width, peeling Au plating, or epoxy on seal ring.',
      diagram: 'seal_ring'
    },
    {
      id: 'PC-35',
      stageId: 'fod',
      title: 'Internal Lead Posts & Glass-to-Metal Seals',
      ref: 'MIL-STD-883 TM 2010 §3.3.6.2',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 30X–60X',
      illum: 'Brightfield + Oblique',
      condA: 'Reject glass meniscus cracks >50% radial distance, exposed base metal (Kovar) on bond posts, or bent leads.',
      condB: 'Reject glass cracks bridging pin-to-housing or flaking post plating.',
      lookFor: 'Inspect every feedthrough glass bead for radial cracks/chips and verify bond-post Au plating is intact.',
      acceptText: 'Smooth, crack-free glass meniscus; bright intact Au plating on all bond posts.',
      marginalText: 'Minor surface chip in glass meniscus <25% radial distance away from lead.',
      failText: 'Radial glass crack >50% distance, exposed Kovar/Cu on bond post, or flaking plating.',
      diagram: 'glass_seal'
    },

    // STAGE 10: Hybrid / MCM (TM 2017)
    {
      id: 'PC-36',
      stageId: 'hybrid',
      title: 'Hybrid Substrate Cracks, Vias & Thick/Thin Film',
      ref: 'MIL-STD-883 TM 2017 §3.1–3.2',
      profiles: ['2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Class K: Reject any substrate crack, via-fill void >25%, thick-film conductor blister, or crossover dielectric pinhole.',
      condB: 'Class H: Reject substrate cracks, open vias, or crossover dielectric shorts.',
      lookFor: 'Inspect Al2O3/AlN/LTCC substrate edges, laser-drilled vias, and multilayer crossover glass for pinholes or delamination.',
      acceptText: 'Crack-free substrate; flush via fills; smooth thick/thin-film traces without blisters.',
      marginalText: 'Minor outer substrate edge chip <5 mil away from metallization and mounting pad.',
      failText: 'Any substrate crack, hollow/cracked via fill, or crossover dielectric pinhole.',
      diagram: 'hybrid_substrate'
    },
    {
      id: 'PC-37',
      stageId: 'hybrid',
      title: 'Hybrid Passive Chip Solder / Epoxy Fillet & Tombstoning',
      ref: 'MIL-STD-883 TM 2017 §3.3',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Class K: Fillet height 25%–100% of termination; <=25% lateral overhang; zero tombstoning, solder balls, or under-body bridging.',
      condB: 'Class H: Fillet >=25% termination height; <=25% overhang; zero bridging or tombstoning.',
      lookFor: 'Check both ends of every hybrid MLCC and chip resistor for symmetric wetting, alignment on lands, and absence of solder beads.',
      acceptText: 'Symmetric concave fillets (25%–75% height), centered on pads, zero overhang.',
      marginalText: 'Minor rotational offset (<15% termination overhang) with full end-cap wetting.',
      failText: 'Insufficient fillet (<25%), >25% overhang, tombstoning, or solder bridging under chip.',
      diagram: 'hybrid_chip_solder'
    },
    {
      id: 'PC-38',
      stageId: 'hybrid',
      title: 'Hybrid Lid Clearance & Multi-Tier Wire Routing',
      ref: 'MIL-STD-883 TM 2017 §3.4',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Z-Focus',
      condA: 'Class K: >=15 mil clearance from highest wire/component to lid; no uninsulated jumper wires crossing bare conductors.',
      condB: 'Class H: >=10 mil lid clearance; no crossing wires over bare traces.',
      lookFor: 'Measure Z-height of tallest capacitor/inductor and highest wire loop relative to package seal ring.',
      acceptText: 'All components and wire loops >=15 mil below seal ring / lid step.',
      marginalText: 'Clearance 10–15 mil (Class H) — verify lid cavity depth tolerance.',
      failText: 'Clearance <10 mil (<15 mil Class K) or wire/component protruding above seal ring.',
      diagram: 'hybrid_clearance'
    },

    // STAGE 11: Discrete Semiconductors (MIL-STD-750)
    {
      id: 'PC-39',
      stageId: 'discrete',
      title: 'Discrete Mesa / Planar Junction, Guard Ring & Bevel',
      ref: 'MIL-STD-750 TM 2072.7 §3.1 · TM 2074.6',
      profiles: ['750'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Darkfield',
      condA: 'JANS: Zero oxide/glassivation voids over emitter-base or collector-base junctions; clean mesa moat; intact Schottky guard ring.',
      condB: 'JANTXV/JANTX: No junction bridging or exposed mesa bevel contamination.',
      lookFor: 'Inspect interdigitated emitter/base fingers (transistors) or annular guard rings (diodes) for metal bridging or mesa-moat debris.',
      acceptText: 'Clean interdigitated fingers, intact glassivated mesa moat, uniform guard ring.',
      marginalText: 'Minor glassivation tint variation outside active junction moat.',
      failText: 'Metal bridge across emitter-base finger, contaminated mesa moat, or cracked guard ring.',
      diagram: 'discrete_mesa'
    },
    {
      id: 'PC-40',
      stageId: 'discrete',
      title: 'Discrete S-Bend / C-Bend Clip, Ribbon & Heavy-Al Wire',
      ref: 'MIL-STD-750 TM 2072.7 §3.3 · TM 2074.6',
      profiles: ['750'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: 'JANS: <=25% solder voiding under Cu/Mo clip; zero clip overhang reducing junction creepage; no heavy-Al (>5 mil) heel cracks.',
      condB: 'JANTXV: <=35% clip solder voiding; no junction shorting or cracked ribbon heel.',
      lookFor: 'Check S-bend/C-bend strap solder wetting on diode/power-FET die top and inspect heavy-gauge Al wedge heels.',
      acceptText: 'Full clip solder fillet, centered on die pad, smooth stress-relief S-bend, intact Al wedge.',
      marginalText: 'Clip offset <10% still fully within die top-metal pad and clear of guard ring.',
      failText: 'Clip overhanging pad toward mesa/guard ring, starved solder joint, or cracked Al ribbon heel.',
      diagram: 'discrete_clip'
    },

    // STAGE 12: Passive Elements & Sign-Off
    {
      id: 'PC-41',
      stageId: 'passive',
      title: 'Passive Termination Leaching, Wrap-Around & Microcracks',
      ref: 'MIL-STD-883 TM 2032.3 §3.1',
      profiles: ['2032', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Reject termination metallization leaching >25% of end-cap width, exposed inner electrodes, or flex/thermal microcracks.',
      condB: 'Reject leaching >50% of end-cap width or any ceramic body crack.',
      lookFor: 'Inspect Ni/Au or SnPb terminations on MLCCs and chip resistors for silver-leaching craters and 45° flex cracks near termination edge.',
      acceptText: 'Smooth, continuous termination wrap-around; zero leaching craters or ceramic cracks.',
      marginalText: 'Minor superficial termination scuff <15% depth, no exposed base ceramic or inner electrode.',
      failText: 'Leaching >25% (exposed ceramic/inner electrode) or 45° flex/thermal microcrack.',
      diagram: 'passive_leach'
    },
    {
      id: 'PC-42',
      stageId: 'passive',
      title: 'Final Pre-Seal Sign-Off & Vacuum Bake / N2 Seal Readiness',
      ref: 'MIL-STD-883 TM 2010 §4 · TM 2017 §4',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750', '2032'],
      mag: 'Low Power 30X (Final Sweep)',
      illum: 'Oblique + Darkfield',
      condA: '100% criteria dispositioned; all rejects segregated; vacuum bake (150°C) & dry N2 glovebox transfer verified.',
      condB: '100% criteria dispositioned; rejects segregated; pre-seal bake & dry N2 transfer ready.',
      lookFor: 'Perform final 30X sweep after any ionized N2 blow-off, verify traveler stamps/operator ID, and transfer immediately to vacuum bake / seam-seal dry box.',
      acceptText: 'All applicable criteria PASS; 0 open FOD/rework items; lot cleared for vacuum bake & hermetic seal.',
      marginalText: 'One or more Marginal items flagged for MRB / Engineering disposition prior to lidding.',
      failText: 'Any Fail item present — quarantine unit/lot for MRB or scrap; DO NOT LID.',
      diagram: 'final_signoff'
    },

    // STAGE 2–3 EXPANSION: Multi-layer Metallization, Probe Damage, Poly Gate, Die-ID
    {
      id: 'PC-43',
      stageId: 'metallization',
      title: 'Multi-Layer / Dual-Level Metallization & Via-Plug Voids',
      ref: 'MIL-STD-883 TM 2010 §3.2.1.6',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 150X–200X',
      illum: 'Brightfield / DIC',
      condA: 'Reject M1/M2 inter-level dielectric (ILD) pinholes, via-plug voids >25%, or CMP dishing exposing underlying metal.',
      condB: 'Reject ILD shorts, open via plugs, or CMP scratches exposing M1.',
      lookFor: 'Focus through top passivation onto M2-to-M1 via arrays for dark void rings, CMP slurry scratches, or ILD delamination fringes.',
      acceptText: 'Uniform M2 planarization over vias; zero ILD pinholes or rainbow delamination rings.',
      marginalText: 'Minor CMP dish <15% via depth with intact barrier and full M2 continuity.',
      failText: 'ILD pinhole/short, hollow via plug >25%, or CMP scratch exposing M1.',
      diagram: 'multilayer_via'
    },
    {
      id: 'PC-44',
      stageId: 'metallization',
      title: 'Wafer Probe Marks & Bond Pad Scrubbing Damage',
      ref: 'MIL-STD-883 TM 2010 §3.2.1.7',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Oblique',
      condA: 'Reject probe marks exposing underlying oxide/silicon, disturbing >25% of pad area, or pushing Al piles outside pad.',
      condB: 'Reject probe marks exposing silicon/oxide or >50% pad area disturbed.',
      lookFor: 'Check unbonded and bonded pads for deep probe gouges, exposed dark SiO2 at bottom of scrub trench, or pushed Al snowplows.',
      acceptText: 'Shallow surface probe scrub <15% pad area; zero exposed oxide; no Al snowplow.',
      marginalText: 'Probe scrub 15%–25% pad area (Cond A) with Al intact and clear bonding zone.',
      failText: 'Exposed SiO2/Si inside probe mark, >25% pad disturbed (Cond A), or Al snowplow bridging.',
      diagram: 'probe_damage'
    },
    {
      id: 'PC-45',
      stageId: 'passivation',
      title: 'Poly-Silicon Gate Runners & ESD Clamp Ring Continuity',
      ref: 'MIL-STD-883 TM 2010 §3.2.2.4',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 150X–200X',
      illum: 'Brightfield',
      condA: 'Reject any necked, broken, or bridged poly-Si gate runner or discontinuity in perimeter ESD clamp / guard ring.',
      condB: 'Reject broken poly gate runners or >50% necking in ESD/guard rings.',
      lookFor: 'Scan perimeter ESD protection cells and polysilicon gate bus lines for etch breaks, bridging, or oxide voids.',
      acceptText: 'Continuous poly-Si runners and intact perimeter ESD guard ring.',
      marginalText: 'Minor poly edge ripple <15% width outside active transistor gate.',
      failText: 'Broken/voided poly runner, shorted gate finger, or interrupted ESD guard ring.',
      diagram: 'poly_gate'
    },
    {
      id: 'PC-46',
      stageId: 'passivation',
      title: 'Die Alignment Marks, Mask Revision & Lot ID Legibility',
      ref: 'MIL-STD-883 TM 2010 §3.2.3.3',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X',
      illum: 'Brightfield / Oblique',
      condA: 'Die part number, mask revision, and alignment verniers must be clearly legible and match traveler.',
      condB: 'Die identification and mask revision must be legible and match traveler.',
      lookFor: 'Locate die-ID corner block and verify alphanumeric mask/rev code against controlled wafer map.',
      acceptText: 'Sharp, etched/metallized die ID and verniers matching traveler 100%.',
      marginalText: 'Partially etched character still unambiguously readable at 100X oblique.',
      failText: 'Illegible/corroded die ID, missing mask code, or mismatch to lot traveler.',
      diagram: 'pin1_orientation'
    },

    // STAGE 5 EXPANSION: Epoxy Stringers, Eutectic Dewetting, Flip-Chip Underfill
    {
      id: 'PC-47',
      stageId: 'dieattach',
      title: 'Conductive Epoxy / Silver-Glass Balling & Stringers',
      ref: 'MIL-STD-883 TM 2010 §3.3.1.5 · TM 2017 §3.2.2',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Darkfield',
      condA: 'Zero conductive epoxy stringers, stalagmites, or satellite silver-resin balls permitted anywhere in cavity.',
      condB: 'Reject stringers/balls reducing spacing >25% or loose on cavity floor.',
      lookFor: 'Scan epoxy fillet perimeter for sharp needle-like dispense stringers or spatter droplets near bond posts.',
      acceptText: 'Smooth, rounded fillet contour; zero epoxy stringers or satellite balls.',
      marginalText: 'Tiny attached fillet bump <0.5 mil fully integrated into main fillet (Cond B).',
      failText: 'Dispense stringer/stalagmite, detached Ag-epoxy ball, or spatter near bond post.',
      diagram: 'epoxy_stringer'
    },
    {
      id: 'PC-48',
      stageId: 'dieattach',
      title: 'Eutectic Au-Si Preform Dewetting & Oxidation',
      ref: 'MIL-STD-883 TM 2010 §3.3.1.6',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: 'Eutectic fillet must be bright, metallic, and uniformly wetted; reject grey/granular cold eutectic or unmelted preform corners.',
      condB: 'Reject unmelted preform, grey/oxidized dewetting >25% perimeter, or voids.',
      lookFor: 'Inspect Au-Si fillet luster; true eutectic is bright/silvery-gold and smooth, whereas cold/oxidized joints look dull grey/granular.',
      acceptText: 'Bright, smooth metallic Au-Si meniscus wetting >=75%–100% perimeter.',
      marginalText: 'Slight matte texture on outer preform edge with continuous bright fillet at die wall.',
      failText: 'Dull grey/granular cold eutectic, unmelted preform corner, or dewetting gap.',
      diagram: 'eutectic_dewet'
    },
    {
      id: 'PC-49',
      stageId: 'dieattach',
      title: 'Flip-Chip / Solder Bump Underfill Fillet & Standoff',
      ref: 'MIL-STD-883 TM 2010 §3.3.1.7 · TM 2017',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low 30X–60X + Oblique',
      illum: 'Oblique',
      condA: 'Continuous 100% underfill fillet around all 4 flip-chip edges; zero un-filled gap, air-bubble craters, or top-die overflow.',
      condB: 'Continuous fillet >=75% perimeter; no corner voids or bump bridging.',
      lookFor: 'Inspect all 4 flip-chip edges at 45° oblique angle for capillary underfill meniscus completeness and air-pocket craters.',
      acceptText: 'Smooth 100% perimeter underfill fillet reaching 50%–80% die sidewall; zero craters.',
      marginalText: 'Minor dispense-side fillet asymmetry still sealing all 4 corners.',
      failText: 'Under-filled edge gap, corner void exposing C4 bumps, or underfill on top backside.',
      diagram: 'flipchip_underfill'
    },

    // STAGE 6–8 EXPANSION: Post Crescent, Stud Bump, Ribbon Bond, Crossing Bare Trace, Bond-Over-Probe
    {
      id: 'PC-50',
      stageId: 'wedgebond',
      title: '2nd-Bond Crescent / Stitch Placement on Package Post',
      ref: 'MIL-STD-883 TM 2010 §3.3.3.4',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Crescent/stitch bond >=75% on flat package post Au plating; zero overhang off post edge; width 1.2X–3.0X wire.',
      condB: '>=50% crescent bond area on post plating; zero shorting to adjacent post.',
      lookFor: 'Inspect every package-side 2nd bond on lead-frame fingers/ceramic tiers for off-edge placement or torn crescent wings.',
      acceptText: 'Symmetric crescent bond centered 100% on post Au plating with clean tail.',
      marginalText: 'Crescent shifted slightly with >=75% (Cond A) / >=50% (Cond B) on post.',
      failText: 'Crescent hanging off post edge (<75% Cond A / <50% Cond B) or split crescent.',
      diagram: 'crescent_post'
    },
    {
      id: 'PC-51',
      stageId: 'ballbond',
      title: 'Security / Stud Bump & Bumped-Pad Bonding',
      ref: 'MIL-STD-883 TM 2010 §3.3.2.5',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Oblique',
      condA: 'Security bump must be centered over 2nd-bond crescent/wedge with >=75% overlap; no shifted bump crushing heel.',
      condB: 'Security bump >=50% centered over 2nd-bond without heel damage.',
      lookFor: 'When security bumps are specified on reverse-bonded or post connections, verify the bump sits squarely on the stitch without pinching the heel.',
      acceptText: 'Centered flat stud bump covering stitch bond cleanly; heel undisturbed.',
      marginalText: 'Slight bump offset (>=75% overlap) not touching wire heel.',
      failText: 'Off-target security bump crushing wire heel or missing stitch bond.',
      diagram: 'ball_placement'
    },
    {
      id: 'PC-52',
      stageId: 'wedgebond',
      title: 'Gold / Aluminum Ribbon Bonding (RF / Microwave)',
      ref: 'MIL-STD-883 TM 2010 §3.3.3.5 · TM 2017',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Ribbon centered on microstrip/pad (>=75% width); zero torn/split edges; heel deformation <25%; controlled RF loop arc.',
      condB: '>=50% ribbon width on pad; no split edges or >25% heel thinning.',
      lookFor: 'Check RF/GaAs/MMIC Au ribbons for edge tearing, twisted ribbon span, or excessive wedge tool indentation at the heel.',
      acceptText: 'Flat, untwisted ribbon centered on pad/microstrip with smooth gentle RF arc.',
      marginalText: 'Minor ribbon skew (<15%) maintaining >=75% pad contact and clean heel.',
      failText: 'Torn/split ribbon edge, twisted span, or >25% heel crush.',
      diagram: 'ribbon_bond'
    },
    {
      id: 'PC-53',
      stageId: 'wirerouting',
      title: 'Wire-to-Unglassivated Metallization & Substrate Crossing',
      ref: 'MIL-STD-883 TM 2010 §3.3.4.5',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low 30X–60X + Oblique',
      illum: 'Oblique',
      condA: 'Minimum 2.0X wire diameter vertical/lateral clearance over unglassivated die metallization or bare substrate traces.',
      condB: 'Minimum 1.0X wire diameter clearance over unpassivated conductors.',
      lookFor: 'Use Z-focus and oblique viewing where bond wires pass over peripheral guard rings, die-edge seal rings, or hybrid bus traces.',
      acceptText: 'High, crisp wire arc >=3X diameter above all unglassivated traces.',
      marginalText: 'Clearance 2.0X–2.5X (Cond A) or 1.0X–1.5X (Cond B) verified via Z-focus.',
      failText: 'Wire sagging within <2X (Cond A) / <1X (Cond B) of unpassivated metal.',
      diagram: 'wire_clearance'
    },
    {
      id: 'PC-54',
      stageId: 'ballbond',
      title: 'Bond-Over-Probe Crater & Pad Metallization Integrity',
      ref: 'MIL-STD-883 TM 2010 §3.3.2.6',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 150X–200X',
      illum: 'Brightfield + Darkfield',
      condA: 'Reject ball bond placed over deep probe gouge exposing SiO2 or reducing undisturbed Al under ball >25%.',
      condB: 'Reject ball over exposed silicon/oxide crater; <=50% probe overlap permitted.',
      lookFor: 'Inspect around ball bond perimeter for deep probe trenches emerging from beneath the ball or cracked pad oxide.',
      acceptText: 'Ball bonded on clean, unprobed zone of pad (or shallow probe mark <15%).',
      marginalText: 'Shallow probe mark touching ball edge with zero exposed oxide.',
      failText: 'Deep probe gouge exposing SiO2 under ball or cratered pad silicon.',
      diagram: 'bond_over_probe'
    },

    // STAGE 9 EXPANSION: Cavity Floor Plating & Getter Attach
    {
      id: 'PC-55',
      stageId: 'fod',
      title: 'Package Cavity Floor Plating, Blistering & Pits',
      ref: 'MIL-STD-883 TM 2010 §3.3.6.3',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 30X–60X',
      illum: 'Brightfield + Oblique',
      condA: 'Zero Au/Ni plating blistering, peeling, flaking, or exposed W/Mo/Kovar base metal on cavity floor or bond tiers.',
      condB: 'Zero flaking/peeling plating; no exposed base metal on wire-bond tiers.',
      lookFor: 'Scan cavity floor, braze fillets, and ceramic bond tiers for raised plating blisters or dark oxidized tungsten/nickel pits.',
      acceptText: 'Smooth, bright, adherent Au plating across cavity floor and all bond tiers.',
      marginalText: 'Minor braze-meniscus color tint at outer ceramic wall, fully adherent.',
      failText: 'Plating blister, peeling Au flake, or exposed dark Kovar/tungsten on bond tier.',
      diagram: 'cavity_plating'
    },
    {
      id: 'PC-56',
      stageId: 'fod',
      title: 'Moisture Getter / Particle Getter / RF Absorber Attach',
      ref: 'MIL-STD-883 TM 2017 §3.4.2',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Class K: Getter/absorber fully seated with continuous adhesive fillet; zero flaking/powdering; >=15 mil clearance to wires.',
      condB: 'Class H: Securely attached with >=10 mil clearance; zero loose particles.',
      lookFor: 'Inspect lid-mounted or cavity-mounted moisture/H2 getters and RF absorber tiles for cracked edges or shedding.',
      acceptText: 'Intact getter/absorber, clean adhesive fillet, >=15 mil clearance to all wires.',
      marginalText: 'Minor adhesive fillet asymmetry with full mechanical retention and clearance.',
      failText: 'Cracked/powdering getter, loose adhesive bead, or <10 mil wire clearance.',
      diagram: 'getter_attach'
    },

    // STAGE 10–12 EXPANSION: Thick-Film Overglaze, Discrete Diode C-Bend, Power FET Multi-Wire, Inductor Winding
    {
      id: 'PC-57',
      stageId: 'hybrid',
      title: 'Hybrid Thick-Film Resistor Overglaze & Trim Kerf',
      ref: 'MIL-STD-883 TM 2017 §3.2.4',
      profiles: ['2017K', '2017H', '2032'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Class K: Zero overglaze cracks, blistered glass, or laser-trim kerf debris; >=50% resistor width remaining.',
      condB: 'Class H: Clean laser kerf; no overglaze peeling or cracks bridging termination.',
      lookFor: 'Inspect RuO2 thick-film resistor bodies on alumina substrates for laser-trim slag, cracked overglaze, or conductor-to-resistor overlap voids.',
      acceptText: 'Smooth glassy overglaze, clean laser kerf, >=50% resistor path intact.',
      marginalText: 'Minor laser-entry heat tint in overglaze without cracking.',
      failText: 'Cracked/peeling overglaze, unvaporized trim bridge, or <50% width remaining.',
      diagram: 'thickfilm_overglaze'
    },
    {
      id: 'PC-58',
      stageId: 'discrete',
      title: 'Discrete Diode Axial / Dumet Plug / C-Bend Contact',
      ref: 'MIL-STD-750 TM 2073.2 · TM 2074.6',
      profiles: ['750'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Brightfield',
      condA: 'JANS: Centered Dumet/Mo plug or C-bend contact (>=75% pad); zero solder/Ag splatter on glass body or junction bevel.',
      condB: 'JANTXV: >=50% contact alignment; zero glass cracks or junction bridging.',
      lookFor: 'Inspect axial/melded diode die-to-plug interface or C-bend spring strap for centered wetting and clean passivated silicon walls.',
      acceptText: 'Centered plug/C-bend, clean uniform solder/braze fillet, spotless glass/junction.',
      marginalText: 'Minor plug offset still >=75% on die top metal and clear of junction edge.',
      failText: 'Off-center plug overhanging die edge, solder splatter on junction, or glass crack.',
      diagram: 'diode_cbend'
    },
    {
      id: 'PC-59',
      stageId: 'discrete',
      title: 'Discrete Power Transistor / MOSFET Multi-Wire Symmetry',
      ref: 'MIL-STD-750 TM 2072.7 §3.3',
      profiles: ['750'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: 'JANS: All parallel heavy-Al (>5 mil) source/emitter wires intact, uniform loop height, >=2X wire clearance, zero lifted stitches.',
      condB: 'JANTXV: Uniform parallel Al bonds, >=1X clearance, zero heel cracks.',
      lookFor: 'Verify every heavy-Al source/emitter stitch bond on power MOSFETs/BJTs and check gate-wire isolation from source bus.',
      acceptText: 'Uniform parallel heavy-Al loops, crisp ultrasonic footprints, clean gate wire.',
      marginalText: 'Slight loop-height variation <15% maintaining full lid and gate clearance.',
      failText: 'Missing/lifted parallel wire, heel crack on heavy-Al wedge, or gate-to-source <1X.',
      diagram: 'power_fet_wires'
    },
    {
      id: 'PC-60',
      stageId: 'passive',
      title: 'Passive Chip Inductor / Transformer Winding & Lead Dress',
      ref: 'MIL-STD-883 TM 2032.3 §3.3',
      profiles: ['2032', '2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Zero magnet-wire insulation nicks/pinholes; neat turn-to-turn lay; clean weld/solder termination; zero cracked ferrite/ceramic core.',
      condB: 'Intact enamel insulation; secure termination weld/solder; no core cracks.',
      lookFor: 'Inspect fine magnet wire windings on chip inductors/miniature transformers for scraped enamel, crossed/tangled turns, and core edge chips.',
      acceptText: 'Uniformly wound turns, intact enamel, clean termination weld, crack-free core.',
      marginalText: 'Minor non-uniform turn spacing with intact enamel and zero core damage.',
      failText: 'Scraped/bare magnet wire shorting turns, cold termination joint, or cracked core.',
      diagram: 'inductor_winding'
    },

    // STAGE 10–12 & SPECIALIZED EXPANSION: Rad-Hard/SOI, GaAs MMIC, Optical, MEMS, 3D Stack, RF Launch, NDBP, Tool Wear
    {
      id: 'PC-61',
      stageId: 'passivation',
      title: 'Rad-Hard / SOI Isolation Trench & Annular-Gate Continuity',
      ref: 'MIL-STD-883 TM 2010 §3.2.2.5',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 150X–200X',
      illum: 'Brightfield / DIC',
      condA: 'Zero discontinuities in closed-annular rad-hard gate rings, STI/DTI isolation trenches, or body-tie contacts.',
      condB: 'Zero breaks in annular gate rings or isolation trench shorts.',
      lookFor: 'Inspect rad-hard enclosed-layout transistors (ELTs) and SOI isolation moats for pinch-offs or oxide voids.',
      acceptText: 'Uniform closed annular gate geometry and intact isolation trench rings.',
      marginalText: 'Minor outer field-oxide tint variation outside active ELT channel.',
      failText: 'Broken annular gate, isolation trench void, or missing body-tie contact.',
      diagram: 'poly_gate'
    },
    {
      id: 'PC-62',
      stageId: 'metallization',
      title: 'GaAs / GaN MMIC Plated Au Air-Bridges & Backside Vias',
      ref: 'MIL-STD-883 TM 2010 §3.2.1.8 · TM 2017',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Oblique + Brightfield',
      condA: 'All Au air-bridges arched cleanly above underlying traces; zero collapsed/sagging bridges or plated-via voids.',
      condB: 'Zero collapsed air-bridges touching underlying metal; clean gate recess.',
      lookFor: 'Use 45° oblique lighting to check shadow gap under every MMIC Au air-bridge and verify backside via-pad dimples.',
      acceptText: 'Crisp arched Au air-bridges with clear shadow gap; clean gate-recess channels.',
      marginalText: 'Slight air-bridge arch asymmetry still maintaining >=50% nominal air gap.',
      failText: 'Collapsed/touching air-bridge, torn bridge post, or contaminated gate recess.',
      diagram: 'gaas_airbridge'
    },
    {
      id: 'PC-63',
      stageId: 'fod',
      title: 'Optoelectronic / LED / Photodiode Optical Aperture Cleanliness',
      ref: 'MIL-STD-883 TM 2010 §3.3.5 · MIL-STD-750 TM 2072',
      profiles: ['2010A', '2010B', '750'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Darkfield',
      condA: '100% optical active aperture free of epoxy, silicone haze, FOD, or bond-wire shadowing.',
      condB: 'Active optical window free of FOD/epoxy; no wire crossing optical aperture.',
      lookFor: 'Inspect photodiode/VCSEL/LED optical window for any resin creep, dust speck, or misplaced wire loop.',
      acceptText: 'Crystal-clear optical aperture; wire bonds routed outside active optical zone.',
      marginalText: 'Trace epoxy halo outside guard ring >=2 mil clear of optical window.',
      failText: 'Any FOD, epoxy/silicone haze, or wire loop encroaching over optical aperture.',
      diagram: 'optical_aperture'
    },
    {
      id: 'PC-64',
      stageId: 'passivation',
      title: 'MEMS / Sensor Cavity & Micro-Beam Release Cleanliness',
      ref: 'MIL-STD-883 TM 2010 §3.2.3.4 · TM 2017',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Oblique + Darkfield',
      condA: 'Zero particulate bridging comb-drive fingers, stiction-collapsed beams, or residual sacrificial oxide.',
      condB: 'Zero FOD between moving beams; all proof-mass fingers aligned and free.',
      lookFor: 'Focus on comb-drive gaps and flexures in darkfield to spot sub-micron debris or stiction-stuck beams.',
      acceptText: 'Uniformly spaced comb fingers, free-standing proof mass, zero debris.',
      marginalText: 'Cosmetic etch-pit on anchor frame away from flexures and comb gaps.',
      failText: 'FOD bridging comb fingers, stuck/collapsed beam, or cracked flexure.',
      diagram: 'met_bridging'
    },
    {
      id: 'PC-65',
      stageId: 'dieattach',
      title: '3D Stacked-Die / Spacer Adhesion & Inter-Die Wire Clearance',
      ref: 'MIL-STD-883 TM 2010 §3.3.1.8 · TM 2017',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Continuous spacer/film-over-wire (FOW) adhesive fillet; >=2X wire clearance between lower-tier wires and upper die overhang.',
      condB: '>=75% inter-die fillet; >=1X clearance between lower wires and upper die.',
      lookFor: 'Inspect overhang edge of upper stacked die to verify lower-tier wire loops are not pinched or shorted.',
      acceptText: 'Uniform inter-die adhesive fillet; generous clearance over lower-tier wires.',
      marginalText: 'Minor upper-die rotational skew (<2°) with >=2X clearance maintained.',
      failText: 'Upper die pinching/touching lower-tier wire or voided spacer attach.',
      diagram: 'stacked_die'
    },
    {
      id: 'PC-66',
      stageId: 'hybrid',
      title: 'Hybrid Active / Passive Polarity & Kelvin Sense Routing',
      ref: 'MIL-STD-883 TM 2017 §3.3.2',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Brightfield',
      condA: '100% polarity match (diode cathode band, tantalum + mark, IC Pin-1) and Kelvin sense trace separation.',
      condB: '100% polarity match against hybrid assembly drawing.',
      lookFor: 'Verify every polarized diode, capacitor, and IC orientation against the controlled hybrid assembly drawing.',
      acceptText: 'All cathode bands, Pin-1 dots, and polarity marks match drawing 100%.',
      marginalText: 'Slightly faint laser polarity mark still unambiguously legible at 30X.',
      failText: 'Reversed diode/capacitor polarity or miswired Kelvin sense connection.',
      diagram: 'pin1_orientation'
    },
    {
      id: 'PC-67',
      stageId: 'hybrid',
      title: 'Hybrid Substrate-to-Header Braze / Epoxy & Ground Strap',
      ref: 'MIL-STD-883 TM 2017 §3.1.3',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Class K: >=75%–100% substrate perimeter wetting; zero unbonded corner lift; intact substrate-to-case ground strap.',
      condB: 'Class H: >=50% perimeter wetting; zero cracked ceramic or lifted ground strap.',
      lookFor: 'Inspect gap between ceramic substrate perimeter and Kovar package floor for continuous braze/epoxy fillet.',
      acceptText: 'Continuous substrate attach fillet around perimeter and clean ground ribbon.',
      marginalText: 'Fillet 75%–85% (Class K) with all 4 corners supported and flat.',
      failText: 'Unbonded substrate corner, cracked braze fillet, or lifted ground strap.',
      diagram: 'die_attach_fillet'
    },
    {
      id: 'PC-68',
      stageId: 'hybrid',
      title: 'RF / Coaxial Feedthrough Pin & Microstrip Launch Gap',
      ref: 'MIL-STD-883 TM 2017 §3.4.3',
      profiles: ['2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Brightfield',
      condA: 'Centered RF launch pin/tab on microstrip; controlled gap; zero solder wicking onto glass/PTFE bead.',
      condB: '>=50% tab-to-microstrip alignment; zero solder bridging to housing.',
      lookFor: 'Inspect 50 Ω coaxial glass-bead center pin transition to alumina microstrip for solder wicking or misaligned Au ribbon.',
      acceptText: 'Centered launch pin/ribbon, crisp solder/weld fillet, clean glass bead.',
      marginalText: 'Minor launch tab offset <15% still maintaining full impedance transition.',
      failText: 'Solder wicked onto glass bead, cracked bead meniscus, or shorted launch.',
      diagram: 'rf_launch'
    },
    {
      id: 'PC-69',
      stageId: 'fod',
      title: 'Hermetic Lid / Cover Pre-Clean, AuSn Preform & Alignment',
      ref: 'MIL-STD-883 TM 2010 §3.3.6.4 · TM 2017',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 10X–30X',
      illum: 'Oblique + Brightfield',
      condA: 'Lid inner surface spotless; AuSn preform tacked flush to seal ring; zero inner-cavity solder squeeze-out risk.',
      condB: 'Clean lid inner surface; aligned preform/stepped lid; zero flaking plating.',
      lookFor: 'Inspect both the stepped Kovar lid underside and tacked Au80Sn20 preform before loading into seam-welder.',
      acceptText: 'Spotless lid interior, centered preform, flush tack welds.',
      marginalText: 'Minor preform edge burr outside seal-ring inner wall.',
      failText: 'Contaminated lid underside, misaligned preform overhanging cavity, or flaking Ni/Au.',
      diagram: 'lid_preform'
    },
    {
      id: 'PC-70',
      stageId: 'ballbond',
      title: 'Monometallic vs. Bimetallic Wire/Pad Interface Control',
      ref: 'MIL-STD-883 TM 2010 §3.3.2.7',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Verify approved wire/pad metallurgy (Au-Au, Al-Al, or qualified Au-Al); zero unauthorized Cu wire or darkened Kirkendall voiding.',
      condB: 'Approved wire/pad metallurgy; zero dark brittle intermetallic halo.',
      lookFor: 'Confirm wire color (bright gold vs. silver Al) matches drawing and check Au-Al bonds after bake for purple/black rings.',
      acceptText: 'Approved metallurgy; clean bright interface with zero Kirkendall voiding.',
      marginalText: 'Thin uniform tan/amber thermal zone on Au-Al pad without cracking.',
      failText: 'Unapproved Cu wire, dark purple/black brittle halo, or lifted bond.',
      diagram: 'ball_plague_lift'
    },
    {
      id: 'PC-71',
      stageId: 'wirerouting',
      title: 'Non-Destructive Bond Pull (NDBP) Post-Test Visual Check',
      ref: 'MIL-STD-883 TM 2010 · TM 2023',
      profiles: ['2010A', '2017K'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique',
      condA: 'After 100% NDBP (when required for Class S/K), verify zero hook-induced wire nicks, stretched loops, or lifted heels.',
      condB: 'When NDBP is invoked by drawing, verify zero wire/heel damage.',
      lookFor: 'Inspect loop apex where NDBP hook contacted wire and check both 1st and 2nd bond heels for incipient lift.',
      acceptText: 'Zero hook nicks, intact loop geometry, zero lifted balls or wedge heels.',
      marginalText: 'Slight loop apex flattening <10% without necking or clearance loss.',
      failText: 'Hook nick >25% wire diameter, stretched/deformed loop, or lifted heel.',
      diagram: 'ndbp_hook'
    },
    {
      id: 'PC-72',
      stageId: 'discrete',
      title: 'Discrete Glass-Passivated Mesa Bevel & Junction Bead',
      ref: 'MIL-STD-750 TM 2074.6 §3.2',
      profiles: ['750'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Darkfield',
      condA: 'JANS: Continuous, bubble-free passivating glass bead covering entire mesa bevel; zero radial cracks or voids.',
      condB: 'JANTXV: Intact glass passivation over junction bevel; no exposed silicon.',
      lookFor: 'Focus along the mesa bevel/trench of high-voltage diodes and rectifiers for air bubbles, cracks, or pinholes in glass.',
      acceptText: 'Smooth, glossy, bubble-free glass bead sealing 100% of mesa junction.',
      marginalText: 'Micro-bubble <10% bead thickness away from silicon junction interface.',
      failText: 'Radial crack in passivating glass, void exposing junction silicon, or flaking.',
      diagram: 'glass_seal'
    },
    {
      id: 'PC-73',
      stageId: 'passive',
      title: 'Passive Element End-Cap Weld & Lead-Dress (TM 2032)',
      ref: 'MIL-STD-883 TM 2032.3 §3.2',
      profiles: ['2032', '2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Centered lead-to-cap weld; zero weld splatter balls; intact conformal/sleeve insulation margin.',
      condB: 'Secure lead weld; zero loose weld splatter or damaged end-cap.',
      lookFor: 'Inspect axial/leaded passive resistors, capacitors, and inductors for cold welds, splatter spheres, or cracked end-caps.',
      acceptText: 'Centered weld nugget, zero splatter spheres, intact end-cap plating.',
      marginalText: 'Minor weld discoloration on cap without splatter or plating peel.',
      failText: 'Off-center weld, loose weld splatter ball, or cracked ceramic end-cap.',
      diagram: 'passive_leach'
    },
    {
      id: 'PC-74',
      stageId: 'ballbond',
      title: 'Bonding Capillary / Wedge Tool Wear Footprint Check',
      ref: 'MIL-STD-883 TM 2010 §3.3.2 / §3.3.3',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'High Power 150X–200X',
      illum: 'Brightfield',
      condA: 'Symmetric capillary chamfer imprint on balls; clean wedge tool mark; reject double-ring, chipped, or asymmetric tool prints.',
      condB: 'Uniform tool imprint; reject sharp tool gouges or asymmetric squash.',
      lookFor: 'Check capillary ring on top of ball bonds and ultrasonic ribs on wedges for signs of worn/chipped bonding tools.',
      acceptText: 'Concentric, smooth capillary ring and uniform wedge tool imprint.',
      marginalText: 'Slightly worn/faint capillary imprint with full bond area and strength.',
      failText: 'Chipped/gouged tool mark, asymmetric squashed ball, or sharp heel cut.',
      diagram: 'tool_wear'
    },
    {
      id: 'PC-75',
      stageId: 'passive',
      title: '100% Lot Serialization, Traveler Stamp & Witness Coupon',
      ref: 'MIL-STD-883 TM 2010 §4.1 · TM 2017 §4',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750', '2032'],
      mag: 'Macro / Low Power 10X',
      illum: 'Ambient / Brightfield',
      condA: 'Class S / K: 100% serialized unit map, inspector stamp/date, and destructive bond-pull/die-shear witness coupon verified.',
      condB: '100% lot traveler signed, rejects segregated, witness sample verified.',
      lookFor: 'Confirm serialized tray map matches physical unit positions and witness-coupon bond-pull / die-shear lot numbers.',
      acceptText: '100% serialized map, inspector ID, and witness coupon verified; ready to seal.',
      marginalText: 'Traveler clerical update needed before transferring to vacuum bake.',
      failText: 'Missing serialization, unverified witness coupon, or mixed-lot units.',
      diagram: 'final_signoff'
    },

    // HYBRID / MCM DEEP-DIVE EXPANSION (MIL-STD-883 TM 2017.14 Class K & Class H)
    {
      id: 'PC-76',
      stageId: 'hybrid',
      title: 'Hybrid Thick-Film Conductor & Crossover Dielectric Blisters',
      ref: 'MIL-STD-883 TM 2017.14 §3.2.1',
      profiles: ['2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Class K: Reject any thick-film Au/PdAg conductor blister, lifting, pinhole >25% width, or crossover glass pinhole.',
      condB: 'Class H: Reject lifted conductors, blisters >25% trace width, or crossover dielectric shorts.',
      lookFor: 'Inspect multilayer alumina thick-film crossovers and Au conductor runs for firing blisters, glass-frit bleed, or exposed underlying layer.',
      acceptText: 'Dense, flat fired Au conductor and bubble-free crossover dielectric.',
      marginalText: 'Minor surface dimple in thick film <15% trace width with full thickness.',
      failText: 'Lifted/blistered thick-film Au, pinhole in crossover glass, or trace void >25%.',
      diagram: 'thickfilm_overglaze'
    },
    {
      id: 'PC-77',
      stageId: 'hybrid',
      title: 'Hybrid Thin-Film Resistor / Conductor Adhesion & Etch Undercut',
      ref: 'MIL-STD-883 TM 2017.14 §3.2.2',
      profiles: ['2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Class K: Zero thin-film delamination on Al2O3/AlN/BeO; etch undercut/voids <=25% conductor or resistor width.',
      condB: 'Class H: Zero peeling thin film; etch voids <=50% width; >=50% design spacing.',
      lookFor: 'Scan thin-film TaN/NiCr resistors and TiW/Au conductor edges on polished ceramic for ragged etch undercuts or peeling.',
      acceptText: 'Crisp photolithographic thin-film edges, uniform color, zero peeling.',
      marginalText: 'Minor edge serration <15% trace width away from resistor bends.',
      failText: 'Peeling thin-film Au, >25% etch void, or bridging across narrow gaps.',
      diagram: 'thinfilm_resistor'
    },
    {
      id: 'PC-78',
      stageId: 'hybrid',
      title: 'Hybrid Laser-Drilled / Punched Via Fill, Cracking & Haloing',
      ref: 'MIL-STD-883 TM 2017.14 §3.2.3',
      profiles: ['2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Class K: Via fill flush/continuous; reject hollow/cracked vias, radial ceramic cracks around via, or >25% rim void.',
      condB: 'Class H: Continuous electrical via wall; reject radial cracks or open via plugs.',
      lookFor: 'Check every thick-film/LTCC via capture pad for hollow center craters, radial firing cracks in alumina, or glass halo.',
      acceptText: 'Solid, flush Au/Ag-Pd via fill with intact capture pad and zero cracks.',
      marginalText: 'Slight concave dimple (<20% depth) with continuous plated/filled wall.',
      failText: 'Hollow open via, radial ceramic crack from via rim, or lifted capture pad.',
      diagram: 'hybrid_substrate'
    },
    {
      id: 'PC-79',
      stageId: 'hybrid',
      title: 'Hybrid Chip Component (MLCC / R / L) Cracking & Delamination',
      ref: 'MIL-STD-883 TM 2017.14 §3.3.1',
      profiles: ['2017K', '2017H'],
      mag: 'Low 30X–60X + Oblique',
      illum: 'Oblique + Darkfield',
      condA: 'Class K: Zero ceramic body cracks, end-cap delamination, or edge chips exposing inner electrodes.',
      condB: 'Class H: Zero body cracks or exposed inner electrodes; minor outer chip <10% thickness.',
      lookFor: 'Inspect all 4 exposed faces of hybrid MLCCs and chip resistors for 45° thermal-shock cracks or end-cap separation.',
      acceptText: 'Intact ceramic body, clean termination cap, zero cracks or chips.',
      marginalText: 'Superficial corner nick <5 mil in outer ceramic margin (Class H only).',
      failText: 'Any ceramic crack, delaminated termination cap, or exposed inner electrode.',
      diagram: 'hybrid_chip_solder'
    },
    {
      id: 'PC-80',
      stageId: 'hybrid',
      title: 'Hybrid Discrete Package & Leadless Chip Carrier (LCC) Fillet',
      ref: 'MIL-STD-883 TM 2017.14 §3.3.3',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Class K: LCC/SOT/MELF castellations must have >=75% solder/epoxy fillet wetting; zero cold/dull joints or under-body solder balls.',
      condB: 'Class H: >=50% castellation fillet height; zero bridging between adjacent castellations.',
      lookFor: 'Inspect every castellation of surface-mounted LCCs and hermetic sub-packages on the hybrid substrate.',
      acceptText: 'Shiny concave solder meniscus filling 75%–100% of every LCC castellation.',
      marginalText: 'Fillet 50%–75% height on one castellation (Class H) with clean wetting.',
      failText: 'Dewetted/cold castellation, solder bridge between pads, or loose solder ball.',
      diagram: 'hybrid_chip_solder'
    },
    {
      id: 'PC-81',
      stageId: 'hybrid',
      title: 'Hybrid Wire-Bonding on Thick-Film Au / PdAg Substrate Pads',
      ref: 'MIL-STD-883 TM 2017.14 §3.3.4',
      profiles: ['2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Oblique',
      condA: 'Class K: >=75% bond footprint on clean thick-film pad; zero glass-frit bleedout under bond or ceramic-pad cratering.',
      condB: 'Class H: >=50% bond footprint on pad; zero lifted stitch or pad delamination.',
      lookFor: 'Inspect 2nd-bond stitches on fired thick-film gold substrate pads for lifted thick-film metal or glassy frit contamination.',
      acceptText: 'Clean Au/Al stitch centered on flat thick-film pad; zero pad lift.',
      marginalText: 'Minor pad-edge proximity (>=75% Class K) with adherent thick film.',
      failText: 'Lifted thick-film pad, glass-frit contamination preventing bond, or crater.',
      diagram: 'crescent_post'
    },
    {
      id: 'PC-82',
      stageId: 'hybrid',
      title: 'Hybrid Multi-Level / Staircase Wire-Bonding & Jumper Wires',
      ref: 'MIL-STD-883 TM 2017.14 §3.3.5',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Class K: Flying jumper wires prohibited over bare conductors unless drawing-approved with >=2X clearance; staircase tiers >=2X apart.',
      condB: 'Class H: >=1X clearance on multi-tier loops; no unapproved jumper wires.',
      lookFor: 'Check multi-tier wire fans (die-to-substrate and substrate-to-header) for vertical clearance and zero mid-span sags.',
      acceptText: 'Clean tiered wire arcs with >=2X–3X separation and controlled loop height.',
      marginalText: 'Tighter 2X vertical separation between tiers verified via Z-focus.',
      failText: 'Jumper wire sagging onto bare trace or <2X (Class K) / <1X (Class H) tier gap.',
      diagram: 'wire_clearance'
    },
    {
      id: 'PC-83',
      stageId: 'hybrid',
      title: 'Hybrid Polymer / Silicone Die-Coat & Conformal Barrier',
      ref: 'MIL-STD-883 TM 2017.14 §3.3.6',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: 'When die-coat/glob-top is specified: 100% coverage of active die & wire necks; zero voids/bubbles or bleed onto seal ring.',
      condB: 'Continuous coverage over specified zone; zero contamination on seal ring.',
      lookFor: 'Inspect junction-coat silicone/polyimide drops on hybrid dice for air bubbles, exposed wire necks, or creeping onto seal ring.',
      acceptText: 'Smooth, bubble-free die-coat covering target zone; clean seal ring.',
      marginalText: 'Tiny trapped micro-bubble <2 mil not exposing wire or die surface.',
      failText: 'Exposed active die corner, large void bubble, or silicone creep onto seal ring.',
      diagram: 'epoxy_bleedout'
    },
    {
      id: 'PC-84',
      stageId: 'hybrid',
      title: 'Hybrid Package Header, Brazed Feedthroughs & Seal-Ring Step',
      ref: 'MIL-STD-883 TM 2017.14 §3.1.2',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Brightfield + Oblique',
      condA: 'Class K: Flat Kovar/AlSiC seal ring; zero radial scratches >25%; intact brazed ceramic feedthroughs; no braze splash.',
      condB: 'Class H: Zero radial scratches >50%; intact feedthroughs and weld lip.',
      lookFor: 'Check large-area hybrid seam-weld/solder-seal ring for warpage, braze overflow, or radial scratches.',
      acceptText: 'Flat 360° Au/Ni seal ring, clean brazed feedthroughs, zero braze splash.',
      marginalText: 'Light circumferential buff mark not crossing seal ring radially.',
      failText: 'Radial seal-ring scratch, cracked ceramic feedthrough, or braze splash.',
      diagram: 'seal_ring'
    },
    {
      id: 'PC-85',
      stageId: 'hybrid',
      title: 'Hybrid Element Evaluation & Active/Passive Lot Traceability',
      ref: 'MIL-STD-883 TM 2017.14 §3.1.1 · MIL-PRF-38534 App C',
      profiles: ['2017K', '2017H'],
      mag: 'Macro / Low Power 30X',
      illum: 'Brightfield',
      condA: 'Class K: 100% of active dice, passives, and substrate lots match qualified MIL-PRF-38534 Element Evaluation traveler.',
      condB: 'Class H: 100% element lot numbers and assembly BOM placement verified.',
      lookFor: 'Cross-check every die mask ID and passive component marking on the hybrid substrate against the hybrid Element Evaluation traveler.',
      acceptText: 'All sub-elements match Element Evaluation lot IDs and assembly BOM 100%.',
      marginalText: 'Faint component marking verified via traveler reel/waffle-pack traceability.',
      failText: 'Unqualified/mismatched element lot, wrong component value, or missing BOM link.',
      diagram: 'final_signoff'
    },

    // MIL-PRF-38534 HYBRID EPOXIES & PASSIVES DEEP-DIVE (PC-86..PC-95)
    {
      id: 'PC-86',
      stageId: 'hybrid',
      title: 'Hybrid Non-Conductive Structural Staking Epoxy (Inductors / Tall Parts)',
      ref: 'MIL-PRF-38534 · MIL-STD-883 TM 2017.14',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Class K: Continuous amber/clear staking fillet locking heavy inductors/transformers/crystals to substrate; zero uncured chalkiness, voids, or pad bleed.',
      condB: 'Class H: Secure mechanical fillet on >=2 opposite sides; zero encroachment on wire-bond/solder pads.',
      lookFor: 'Inspect structural staking epoxy around tall magnetics and crystals for unmixed/chalky zones, large outgassing craters, or resin creeping onto Au bond pads.',
      acceptText: 'Smooth, glossy cured staking fillet locking component to alumina; pads clean.',
      marginalText: 'Minor fillet asymmetry or tiny surface micro-bubble (<2 mil) with full mechanical lock.',
      failText: 'Chalky/uncured epoxy, large void craters, lifted component side, or epoxy on bond pad.',
      diagram: 'getter_attach'
    },
    {
      id: 'PC-87',
      stageId: 'hybrid',
      title: 'Hybrid Conductive Silver / Gold Epoxy on Passives & Substrates',
      ref: 'MIL-PRF-38534 · MIL-STD-883 TM 2017.14 §3.3',
      profiles: ['2017K', '2017H'],
      mag: 'Low 30X–60X + Oblique',
      illum: 'Oblique + Darkfield',
      condA: 'Class K: >=75% end-cap/perimeter conductive epoxy fillet; zero under-body bridging, Ag-epoxy stringers, or satellite balls.',
      condB: 'Class H: >=50% end-cap conductive epoxy wetting; zero bridging between terminations.',
      lookFor: 'Check conductive Ag/Au epoxy fillets on hybrid chip resistors, MLCCs, and substrates for starved corners, under-body shorts, or dispense stringers.',
      acceptText: 'Uniform metallic silver/gold epoxy fillet 25%–75% height; clean gap under body.',
      marginalText: 'Minor fillet height variation (25%–35%) with continuous end-cap wetting.',
      failText: 'Under-body conductive epoxy bridge, stringer/ball FOD, or <25% starved fillet.',
      diagram: 'epoxy_stringer'
    },
    {
      id: 'PC-88',
      stageId: 'hybrid',
      title: 'Hybrid Tantalum Chip Capacitor (MIL-PRF-55365 / CWR) Inspection',
      ref: 'MIL-PRF-38534 · MIL-PRF-55365 · TM 2017.14',
      profiles: ['2017K', '2017H', '2032'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: 'Class K: Anode polarity band/bevel matches + pad; >=50%–75% riser/end-cap fillet; zero molded body cracks or under-body bridging.',
      condB: 'Class H: Correct anode polarity; >=25% fillet wetting; zero body cracks.',
      lookFor: 'Verify white/laser anode polarity bar on CWR tantalum chips matches substrate + mark, and inspect anode riser weld and end-cap wetting.',
      acceptText: 'Correct anode polarity, clean riser weld, shiny concave fillets, intact molded body.',
      marginalText: 'Minor 10% lateral pad offset with full end-cap fillet and clear polarity.',
      failText: 'Reversed polarity, starved anode riser joint, cracked molded case, or under-body bridge.',
      diagram: 'hybrid_chip_solder'
    },
    {
      id: 'PC-89',
      stageId: 'hybrid',
      title: 'Hybrid Single-Layer RF Capacitor (SLC / MIL-PRF-49464) Mount & Bond',
      ref: 'MIL-PRF-38534 · MIL-STD-883 TM 2017.14',
      profiles: ['2017K', '2017H', '2032'],
      mag: 'High Power 100X',
      illum: 'Oblique + Brightfield',
      condA: 'Conductive epoxy fillet <=50% ceramic sidewall height (zero top-plate shorting); centered wire bond (>=75%) on top Au plate.',
      condB: 'Clean ceramic sidewall (<75% fillet climb, clear of top plate); >=50% wire bond on top plate.',
      lookFor: 'Inspect all 4 vertical ceramic sidewalls of miniature SLC RF caps for conductive Ag-epoxy creeping up to short the top Au electrode.',
      acceptText: 'Clean Ag-epoxy fillet around bottom 25% only; spotless ceramic wall; centered ball/wedge.',
      marginalText: 'Ag-epoxy climbing 45%–50% up sidewall, still clearly separated from top Au plate.',
      failText: 'Conductive epoxy creeping to top Au plate (short) or off-edge wire bond.',
      diagram: 'slc_rf_cap'
    },
    {
      id: 'PC-90',
      stageId: 'hybrid',
      title: 'Hybrid Chip Resistor (MIL-PRF-55342) Film, Trim & Termination',
      ref: 'MIL-PRF-38534 · MIL-PRF-55342 · TM 2032.3',
      profiles: ['2017K', '2017H', '2032'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Face-up mounting per drawing; zero resistive film scratches >25% width; clean laser kerf; zero epoxy/solder smear on resistive film.',
      condB: 'No film scratches >50% width; intact wrap-around terminations; no conductive smear on film.',
      lookFor: 'Inspect TaN/RuO2 chip resistor top face for tweezer scratches, conductive epoxy/solder splatter on film, and leached termination caps.',
      acceptText: 'Clean resistive film, sharp laser kerf, intact terminations, 50% epoxy/solder fillet.',
      marginalText: 'Minor 10%–15% skew or slight laser heat tint with intact film.',
      failText: 'Scratch across resistive film, epoxy/solder smeared on film, or leached end-cap.',
      diagram: 'thinfilm_resistor'
    },
    {
      id: 'PC-91',
      stageId: 'hybrid',
      title: 'Hybrid Thermally Conductive / Insulating Epoxy (AlN / BN-Filled)',
      ref: 'MIL-PRF-38534 · MIL-STD-883 TM 2017.14 §3.2',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Class K: Continuous >=75%–100% perimeter squeeze-out under power dice/substrates; uniform filler dispersion; zero dry corners.',
      condB: 'Class H: >=50% perimeter fillet; no unbonded corners or filler separation.',
      lookFor: 'Inspect thermally conductive electrically insulating epoxy under power RF/hybrid components for uniform white/tan filler consistency and continuous fillet.',
      acceptText: 'Uniformly mixed, continuous thermal epoxy fillet around >=75%–100% perimeter.',
      marginalText: 'Minor fillet width variation (75%–85% Class K) with all corners supported.',
      failText: 'Starved/unbonded corner, separated clear resin pockets, or cracked fillet.',
      diagram: 'die_attach_fillet'
    },
    {
      id: 'PC-92',
      stageId: 'hybrid',
      title: 'Hybrid Epoxy Cure Uniformity, Resin Bleedout & Outgassing Halo',
      ref: 'MIL-PRF-38534 · MIL-STD-883 TM 2017.14 §3.2.2',
      profiles: ['2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Darkfield',
      condA: 'Uniform cured color/gloss; zero resin bleedout onto wire-bond pads, thick-film traces, or seal ring.',
      condB: 'Fully cured resin; zero bleedout contaminating bond pads or seal ring.',
      lookFor: 'Use darkfield and oblique light around every conductive and non-conductive epoxy fillet on the alumina substrate to spot iridescent clear resin creep.',
      acceptText: 'Crisp, fully cured epoxy edge; spotless adjacent Au bond pads and traces.',
      marginalText: 'Faint <0.8 mil clear resin halo on bare alumina well away from Au pads.',
      failText: 'Resin bleedout contaminating Au wire-bond pads, active die, or seal ring.',
      diagram: 'epoxy_bleedout'
    },
    {
      id: 'PC-93',
      stageId: 'hybrid',
      title: 'Hybrid Chip Inductors & Transformers (MIL-PRF-83446 / 981)',
      ref: 'MIL-PRF-38534 · MIL-PRF-83446 · TM 2032.3',
      profiles: ['2017K', '2017H', '2032'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Zero magnet-wire enamel nicks; crack-free ferrite/ceramic core; >=50% lead-to-pad fillet; staking epoxy locked cleanly.',
      condB: 'Intact winding insulation; crack-free core; secure pad joint and staking.',
      lookFor: 'Inspect hybrid wire-wound inductors/transformers for scraped enamel turns, chipped ferrite cores, and staking epoxy security.',
      acceptText: 'Neat enamel turns, intact ferrite core, clean pad fillets, locked staking epoxy.',
      marginalText: 'Minor turn-spacing irregularity with intact enamel and solid staking.',
      failText: 'Scraped bare magnet wire, cracked ferrite core, or loose/un-staked inductor.',
      diagram: 'inductor_winding'
    },
    {
      id: 'PC-94',
      stageId: 'hybrid',
      title: 'Hybrid Conformal / Die-Coat Bubble, Void & Delamination Check',
      ref: 'MIL-PRF-38534 · MIL-STD-883 TM 2017.14 §3.3.6',
      profiles: ['2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Darkfield',
      condA: 'Zero trapped bubbles >2 mil, delaminated pockets, or uncoated active junctions/wire necks where die-coat is specified.',
      condB: 'No large voids exposing bare die/wire necks; zero seal-ring contamination.',
      lookFor: 'Inspect silicone/polyimide die-coat domes under oblique light for trapped air voids, pinholes, or lifting from alumina substrate.',
      acceptText: 'Crystal-clear/uniform die-coat fully encapsulating target area; zero voids.',
      marginalText: 'Single sub-1.5 mil micro-bubble suspended away from wire necks and die surface.',
      failText: 'Open void crater exposing die/wire, delaminated edge, or bleed onto seal ring.',
      diagram: 'epoxy_bleedout'
    },
    {
      id: 'PC-95',
      stageId: 'hybrid',
      title: 'Hybrid Multi-Chip Coplanarity, Tilt & Lid Z-Clearance',
      ref: 'MIL-PRF-38534 · MIL-STD-883 TM 2017.14 §3.4',
      profiles: ['2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Z-Focus',
      condA: 'Class K: All dice and passives <=5° tilt; >=15 mil Z-clearance from tallest component/wire apex to lid.',
      condB: 'Class H: <=10° tilt; >=10 mil Z-clearance to lid.',
      lookFor: 'Use calibrated microscope Z-focus drum to measure tallest capacitor/inductor/wire loop relative to the hybrid package seal ring.',
      acceptText: 'All components flat (<2° tilt) and >=15 mil below lid seal plane.',
      marginalText: 'Z-clearance 10–14 mil (Class H) — verify stepped lid internal cavity depth.',
      failText: 'Component tilt >5°/10°, tombstoned passive, or <10 mil (<15 mil Class K) lid clearance.',
      diagram: 'hybrid_clearance'
    },

    // MIL-STD-750 TM 2069, 2070, 2073 & ELEMENT ACQUISITION DOCUMENTS (PC-96..PC-105)
    {
      id: 'PC-96',
      stageId: 'discrete',
      title: 'Power MOSFET Pre-Cap — Gate Oxide, Poly Cells & Source Bus',
      ref: 'MIL-STD-750 TM 2069.2 §3.1',
      profiles: ['750', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Darkfield',
      condA: 'JANS / Class K: Zero gate-runner breaks, poly-to-source shorts, or source-pad metallization voids >25% reducing current path.',
      condB: 'JANTXV / Class H: Zero open gate runners, active-cell oxide pinholes, or >50% source-bus voids.',
      lookFor: 'Scan vertical DMOS / trench power MOSFET cell arrays at 100X–200X for dark oxide pinholes, polysilicon gate bus discontinuities, and source metal scratches.',
      acceptText: 'Uniform cellular array, continuous poly gate runner, >75% intact source metal.',
      marginalText: 'Superficial source-bus scratch <20% thickness not exposing underlying oxide.',
      failText: 'Broken poly gate bus, active-cell oxide pinhole, or >25% source-bus void/scratch.',
      diagram: 'poly_gate'
    },
    {
      id: 'PC-97',
      stageId: 'discrete',
      title: 'Power MOSFET Pre-Cap — Gate Pad Moat, ESD Zener & Kelvin Source',
      ref: 'MIL-STD-750 TM 2069.2 §3.2',
      profiles: ['750', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'Intact gate-pad isolation moat and integrated ESD Zener protection ring; Kelvin source-sense wire >=2X wire Ø from gate wire.',
      condB: 'Clean gate-pad isolation moat; >=1X wire Ø separation between Kelvin source and gate.',
      lookFor: 'Inspect gate bond pad perimeter for metal smear bridging the isolation moat to the source bus and verify ESD Zener diode ring continuity.',
      acceptText: 'Clean gate-pad isolation moat, intact ESD Zener ring, >=2X Kelvin clearance.',
      marginalText: 'Minor ESD ring oxide tint variation with zero pinhole or metal bridging.',
      failText: 'Metal bridge across gate moat, damaged ESD Zener ring, or <1X Kelvin spacing.',
      diagram: 'met_bridging'
    },
    {
      id: 'PC-98',
      stageId: 'discrete',
      title: 'Power MOSFET Pre-Cap — Heavy-Al Source/Drain Wire & Clip Attach',
      ref: 'MIL-STD-750 TM 2069.2 §3.3',
      profiles: ['750', '2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: 'JANS: Heavy-Al wires (5–20 mil) free of heel cracks; Cu/Mo drain/source clip <=25% solder voiding & zero overhang toward gate runner.',
      condB: 'JANTXV: No cracked heavy-Al heels; clip <=35% solder voiding; clear of gate runner.',
      lookFor: 'Inspect heavy-gauge Al wedge heels on source pad and check Cu/Mo clip solder fillets for starved edges or gate-runner encroachment.',
      acceptText: 'Symmetric heavy-Al loops, smooth heel radii, full clip solder fillet clear of gate.',
      marginalText: 'Clip offset <10% within source pad boundary and clear of gate moat.',
      failText: 'Cracked heavy-Al wedge heel, lifted source wire, or clip overhanging gate runner.',
      diagram: 'power_fet_wires'
    },
    {
      id: 'PC-99',
      stageId: 'discrete',
      title: 'Microwave / RF Transistors — Sub-Micron Gate & Interdigitated Fingers',
      ref: 'MIL-STD-750 TM 2070.2 §3.1',
      profiles: ['750', '2017K', '2017H'],
      mag: 'High Power 150X–200X',
      illum: 'Brightfield + DIC',
      condA: 'Zero bridging/missing fingers in interdigitated emitter/base or gate/drain arrays; zero emitter-ballast resistor voids >25%.',
      condB: 'Zero finger bridging or open emitter/gate fingers; ballast resistor voids <=50%.',
      lookFor: 'Inspect RF/microwave Si BJT, GaAs FET, and GaN HEMT interdigitated fingers at 150X–200X for sub-micron metal bridging or burnt fingers.',
      acceptText: 'Uniformly spaced interdigitated fingers; intact ballast resistors; clean gate recess.',
      marginalText: 'Cosmetic finger edge ripple <15% spacing without bridging.',
      failText: 'Bridged emitter-base / gate-drain fingers, missing finger, or ballast void >25%.',
      diagram: 'gaas_airbridge'
    },
    {
      id: 'PC-100',
      stageId: 'discrete',
      title: 'Microwave / RF Multichip — Internal Matching Networks & MOS Caps',
      ref: 'MIL-STD-750 TM 2070.2 §3.2',
      profiles: ['750', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Brightfield',
      condA: 'Uniform wire-loop inductance geometry on internal L-C pre-match; zero MOS tuning-cap dielectric pinholes or top-plate shorts.',
      condB: 'Consistent RF matching wire geometry; zero MOS cap shorts or cracked alumina bars.',
      lookFor: 'Check internal shunt/series MOS capacitor chips and matching wire arrays inside RF power packages for uniform loop height and clean top plates.',
      acceptText: 'Uniform RF matching wire loops, intact MOS cap dielectrics, clean microstrip.',
      marginalText: 'Minor wire-loop height variation (<10%) maintaining >=2X wire clearance.',
      failText: 'MOS cap pinhole/short, crushed RF loop, or cracked matching substrate.',
      diagram: 'ribbon_bond'
    },
    {
      id: 'PC-101',
      stageId: 'discrete',
      title: 'Microwave Multichip — RF Flange Eutectic, Via-Holes & Ground Straps',
      ref: 'MIL-STD-750 TM 2070.2 §3.3',
      profiles: ['750', '2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique',
      condA: 'Bright metallic AuSn/AuSi eutectic >=75%–100% around RF die/BeO/AlN flange; intact Au ground ribbons and backside via fills.',
      condB: '>=50% bright eutectic wetting on RF flange; intact ground straps.',
      lookFor: 'Inspect RF transistor die and BeO/AlN carrier attachment on CuW/Cu flange for cold grey dewetting or lifted Au ground ribbons.',
      acceptText: 'Bright metallic eutectic fillet around >=75%–100% RF die; flush ground straps.',
      marginalText: 'Fillet 75%–85% with all corners wetted and zero thermal-path voids.',
      failText: 'Grey/oxidized eutectic dewetting, lifted ground ribbon, or cracked BeO/AlN carrier.',
      diagram: 'eutectic_dewet'
    },
    {
      id: 'PC-102',
      stageId: 'discrete',
      title: 'Diode Die Visual (TM 2073) — Junction, Guard Ring & Top Metallization',
      ref: 'MIL-STD-750 TM 2073.2 §3.1',
      profiles: ['750', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Darkfield',
      condA: '100% bare diode die check: zero anode/cathode metal voids >25%, zero oxide pinholes over junction, intact Schottky guard ring.',
      condB: 'Zero metal voids >50%, zero junction bridging, no cracks entering active area.',
      lookFor: 'Inspect unmounted or mounted diode dice (Schottky, Zener, PIN, rectifier) for guard-ring breaks, junction oxide voids, and scribe-edge chips.',
      acceptText: 'Clean anode/cathode top metal, intact annular guard ring, crack-free die.',
      marginalText: 'Outer scribe-street chip >1.0 mil from guard ring with zero crack tip.',
      failText: 'Broken guard ring, oxide pinhole over junction, or scribe crack entering active zone.',
      diagram: 'discrete_mesa'
    },
    {
      id: 'PC-103',
      stageId: 'discrete',
      title: 'Diode Die Visual (TM 2073) — Backside Metallization & Wafer-Map Exclude',
      ref: 'MIL-STD-750 TM 2073.2 §3.2',
      profiles: ['750', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Uniform backside Au/TiNiAg metallization (zero peeling, oxidation, or bare Si exposure); zero ink-dot / wafer-map reject dice.',
      condB: 'Adherent backside metal >=90% coverage; zero ink-dot rejects in lot.',
      lookFor: 'Inspect waffle-pack / GEL-PAK diode dice (front and backside) for peeled backside Au, dark oxidation stains, or stray probe ink dots.',
      acceptText: 'Bright, uniform, adherent backside metal; 100% ink-dot rejects excluded.',
      marginalText: 'Slight cosmetic backside Au tint without peeling or contamination.',
      failText: 'Peeling backside metal, bare exposed silicon, or ink-dot reject die present.',
      diagram: 'cavity_plating'
    },
    {
      id: 'PC-104',
      stageId: 'hybrid',
      title: 'Element Acquisition Document — Geometry, Metallurgy & RHA Grade',
      ref: 'MIL-PRF-38534 App C · Element Acquisition Documents',
      profiles: ['2017K', '2017H', '750'],
      mag: 'Macro + High Power 100X',
      illum: 'Brightfield + Reticle',
      condA: '100% conformance to Element Acquisition Document / SCD: die dimensions (L×W×T), pad metal (Al/Au), backside finish, and RHA lot code.',
      condB: '100% conformance to Element Acquisition Document dimensional and metallurgy callouts.',
      lookFor: 'Measure sampled element dimensions with calibrated reticle and verify bond-pad/backside metallurgy and mask rev against the Element Acquisition Document.',
      acceptText: 'Dimensions, pad/backside metallurgy, and RHA/lot code match acquisition doc 100%.',
      marginalText: 'Dimension near tolerance limit (within ±5%) — log exact measurement on traveler.',
      failText: 'Wrong die thickness/size, unapproved pad/backside metallurgy, or wrong RHA/lot code.',
      diagram: 'microscope_reticle'
    },
    {
      id: 'PC-105',
      stageId: 'hybrid',
      title: 'Element Acquisition Document — Approved Waivers & Sample Lot Sign-Off',
      ref: 'MIL-PRF-38534 App C · TM 2010 / 750-2069/2070/2072/2073',
      profiles: ['2017K', '2017H', '750'],
      mag: 'Low 30X + Traveler Audit',
      illum: 'Brightfield',
      condA: 'All visual exceptions must be explicitly authorized in Element Acquisition Document; sample lot acceptance c = 0; traveler signed.',
      condB: 'Verify any customer-approved visual deviations in acquisition doc; c = 0 lot disposition.',
      lookFor: 'Cross-check any borderline visual feature against documented Element Acquisition Document waivers before final Element Evaluation lot sign-off.',
      acceptText: 'Zero unauthorized deviations; all sampled elements pass (c = 0) and traveler signed.',
      marginalText: 'Feature covered by written Element Acquisition Document waiver — cite waiver #.',
      failText: 'Unauthorized visual deviation or any sample failure (c > 0) — reject element lot.',
      diagram: 'final_signoff'
    },

    // CONDUCTIVE EPOXY SPACING / BRIDGING & COMMODITY-SPECIFIC VISUAL INSPECTION (PC-106..PC-111)
    {
      id: 'PC-106',
      stageId: 'hybrid',
      title: 'Conductive Epoxy Minimum Spacing, Bleed & Adjacent-Trace Clearance',
      ref: 'MIL-STD-883 TM 2017.14 §3.2.2 · MIL-PRF-38534',
      profiles: ['2017K', '2017H', '2010A', '2010B'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Darkfield',
      condA: 'Class K / Cond A: Conductive epoxy fillet/bleed must NOT reduce spacing between adjacent conductive pads/traces/fillets by >50% of nominal design gap (and never <2.0 mil / 50 µm); ZERO bridging.',
      condB: 'Class H / Cond B: Must NOT reduce adjacent conductive spacing by >50% (never <1.0 mil / 25 µm); ZERO bridging.',
      lookFor: 'Measure with calibrated reticle the narrowest gap between any two conductive epoxy fillets, or between a conductive epoxy fillet and an adjacent Au trace, via, or seal ring.',
      acceptText: 'Clean conductive epoxy fillet preserving >=75% of nominal design spacing to all adjacent conductors.',
      marginalText: 'Epoxy spread reducing gap to 50%–65% of nominal design spacing (still >=2.0 mil Class K / >=1.0 mil Class H).',
      failText: 'Conductive epoxy reducing spacing <50% (<2.0 mil Class K / <1.0 mil Class H), bridging traces, or touching adjacent pad.',
      diagram: 'epoxy_stringer'
    },
    {
      id: 'PC-107',
      stageId: 'hybrid',
      title: 'Conductive Epoxy Under-Body Bridging & Component Top/Sidewall Climb',
      ref: 'MIL-STD-883 TM 2017.14 §3.3 · MIL-PRF-38534',
      profiles: ['2017K', '2017H', '2032'],
      mag: 'Low 30X–60X + Oblique',
      illum: 'Oblique + Darkfield',
      condA: 'ZERO conductive epoxy bridging underneath chip resistors, MLCCs, or tantalum caps; must NOT climb onto top resistive/dielectric face or >50% up SLC sidewall.',
      condB: 'ZERO under-body conductive epoxy bridging or top-element contamination; <=75% termination height.',
      lookFor: 'Inspect underneath chip components at 45° oblique angle and verify conductive Ag/Au epoxy stops cleanly at termination end-caps.',
      acceptText: 'Clean open gap under component body; conductive epoxy confined to end-cap terminations (25%–75% height).',
      marginalText: 'Conductive epoxy creeping slightly onto termination wrap-around margin without touching resistive film/dielectric.',
      failText: 'Conductive epoxy bridging under component body, smeared onto resistive/ceramic face, or shorting SLC top plate.',
      diagram: 'slc_rf_cap'
    },
    {
      id: 'PC-108',
      stageId: 'passivation',
      title: 'Commodity Visual: Bare Semiconductor Die (IC / Transistor / Diode)',
      ref: 'MIL-STD-883 TM 2010 · MIL-STD-750 TM 2073 · MIL-PRF-38534',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield + Darkfield',
      condA: '100% bare die commodity check: active-area metallization (>75% width), passivation integrity (zero cracks over metal), scribe-edge chips (>1.0 mil from active), pad probe (<25%), backside Au.',
      condB: 'Bare die check: metallization >50% width, no cracks entering active area, scribe chips >0.5 mil, pad probe <50%.',
      lookFor: 'Execute full 4-quadrant die scan (top active circuitry -> bond pads -> scribe perimeter -> backside metal) prior to or immediately after die mount.',
      acceptText: 'Clean active metallization, intact glassivation, crisp scribe edges, un-gouged pads, bright backside metal.',
      marginalText: 'Cosmetic scribe chip >1.0 mil from guard ring or shallow probe mark <20% pad area.',
      failText: 'Active crack, passivation crazing over metal, >25% trace scratch, exposed SiO2 probe crater, or ink-dot reject.',
      diagram: 'passivation_crack'
    },
    {
      id: 'PC-109',
      stageId: 'passive',
      title: 'Commodity Visual: Chip Resistor (MIL-PRF-55342 / TM 2032)',
      ref: 'MIL-PRF-55342 · MIL-STD-883 TM 2032.3 §3.1',
      profiles: ['2032', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Chip resistor commodity check: zero ceramic body cracks/chips >25% thickness, zero resistive-film scratches >25% width, clean laser-trim kerf, zero overcoat blisters, <=25% termination leaching.',
      condB: 'Zero body cracks, <=50% film scratch/trim width, intact wrap-around terminations (<=50% leaching).',
      lookFor: 'Inspect resistor top resistive film, glass overcoat, laser-trim L-cut kerf, ceramic sidewalls, and wrap-around Ni/Au or SnPb terminations.',
      acceptText: 'Intact alumina body, clean resistive film & overcoat, debris-free laser kerf, smooth wrap-around terminations.',
      marginalText: 'Minor laser heat tint or superficial termination scuff <15% without exposed ceramic.',
      failText: 'Ceramic crack, >25% film void/scratch, conductive slag in laser kerf, blistered overcoat, or >25% leaching.',
      diagram: 'thinfilm_resistor'
    },
    {
      id: 'PC-110',
      stageId: 'passive',
      title: 'Commodity Visual: Ceramic MLCC & Tantalum Capacitor (TM 2032)',
      ref: 'MIL-PRF-123 / 55681 / 32535 / 55365 · TM 2032.3',
      profiles: ['2032', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Darkfield',
      condA: 'Capacitor commodity check: zero 45° flex/thermal ceramic cracks, zero delamination/exposed inner electrodes, <=25% termination leaching, tantalum anode polarity & riser weld intact.',
      condB: 'Zero body cracks or exposed electrodes; <=50% termination leaching; tantalum polarity & riser intact.',
      lookFor: 'Scan MLCC end-cap edges for 45° flex cracks, silver-leaching craters exposing internal plates, and verify CWR tantalum anode polarity & riser weld.',
      acceptText: 'Crack-free ceramic/molded body, smooth end-cap plating, verified polarity & riser weld.',
      marginalText: 'Superficial outer corner nick <5 mil (MLCC) or 10% pad offset with full fillet.',
      failText: '45° flex crack, exposed inner electrode, >25% leaching, reversed tantalum polarity, or cracked case.',
      diagram: 'passive_leach'
    },
    {
      id: 'PC-111',
      stageId: 'passive',
      title: 'Commodity Visual: Thin/Thick-Film Resistor & Capacitor Networks',
      ref: 'MIL-PRF-83401 / 914 · MIL-STD-883 TM 2032.3',
      profiles: ['2032', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Network commodity check: crack-free alumina/Si substrate, legible Pin-1 index, clean laser-trim kerfs across all network elements, intact lead-frame/pad joints.',
      condB: 'Crack-free network substrate, Pin-1 verified, clean trim kerfs, secure terminations.',
      lookFor: 'Inspect multi-element resistor/capacitor network substrates for Pin-1 orientation, inter-resistor bridging, and lead-to-pad solder/braze fillets.',
      acceptText: 'Clean network substrate, crisp Pin-1 mark, uniform trim kerfs, symmetric lead fillets.',
      marginalText: 'Slight laser-entry tint on overglaze with >50% element width intact.',
      failText: 'Cracked network substrate, wrong Pin-1 orientation, bridged resistor elements, or cold lead joint.',
      diagram: 'thickfilm_overglaze'
    },

    // FINAL AUDIT COMPLETENESS GATES (PC-112..PC-120)
    {
      id: 'PC-112',
      stageId: 'fod',
      title: 'Ceramic / HTCC Package Body Cracks, Chips & Braze Runout',
      ref: 'MIL-STD-883 TM 2010 §3.3.6 · TM 2017.14 §3.1',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Brightfield',
      condA: 'Zero cracks in HTCC ceramic sidewalls/tiers; zero corner chips exposing W/Mo metallization; zero braze runout bridging leads/castellations.',
      condB: 'Zero structural ceramic cracks or braze bridging; minor outer corner chip <25% wall thickness away from seal ring.',
      lookFor: 'Inspect ceramic package internal tiers, external castellations, and lead-frame braze fillets for hairline firing cracks or silver/copper braze splash.',
      acceptText: 'Crack-free ceramic body, clean braze fillets, zero exposed tungsten/moly.',
      marginalText: 'Superficial outer ceramic chip <15% wall thickness well clear of seal ring and metallization.',
      failText: 'Structural ceramic crack, chip exposing internal metal layer, or braze runout bridging.',
      diagram: 'hybrid_substrate'
    },
    {
      id: 'PC-113',
      stageId: 'wirerouting',
      title: 'Wire-to-Cavity Wall & Stepped-Tier Shelf Clearance',
      ref: 'MIL-STD-883 TM 2010 §3.3.4 · TM 2017.14 §3.3.4',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Oblique + Z-Focus',
      condA: 'Minimum 2.0X wire diameter clearance between wire span and metallized cavity wall, lower ceramic tier edge, or adjacent lid step.',
      condB: 'Minimum 1.0X wire diameter clearance to cavity wall and lower tier shelf.',
      lookFor: 'Follow wire trajectories in stepped-cavity ceramic packages where upper-tier wires pass over lower-tier metallized shelves or near cavity walls.',
      acceptText: 'Clean >=3X wire diameter arc above lower shelves and away from cavity walls.',
      marginalText: 'Clearance 2.0X–2.5X (Cond A) or 1.0X–1.5X (Cond B) verified via Z-focus.',
      failText: 'Wire touching or <2X (Cond A) / <1X (Cond B) from metallized cavity wall or shelf edge.',
      diagram: 'wire_clearance'
    },
    {
      id: 'PC-114',
      stageId: 'dieattach',
      title: 'Die-to-Die & Die-to-Cavity-Wall Minimum Placement Clearance',
      ref: 'MIL-STD-883 TM 2010 §3.3.1 · TM 2017.14 §3.2.1',
      profiles: ['2010A', '2010B', '2017K', '2017H'],
      mag: 'Low Power 30X–60X',
      illum: 'Brightfield + Oblique',
      condA: 'Dice must be separated from adjacent dice, passives, and cavity walls per drawing (typically >=3–5 mil) with zero fillet contact.',
      condB: 'Zero die-to-die or die-to-wall contact; conductive fillets separated >=50% nominal gap.',
      lookFor: 'Check tight multichip layouts for dice placed too close to cavity walls (blocking wedge/ball tool) or adjacent die-attach fillets touching.',
      acceptText: 'All dice centered in target zones with full drawing clearance to walls and neighbors.',
      marginalText: 'Minor placement offset still maintaining >=50% nominal spacing and unobstructed bonding.',
      failText: 'Die touching cavity wall/neighbor, overlapping attach fillets, or blocked bond post.',
      diagram: 'die_tilt'
    },
    {
      id: 'PC-115',
      stageId: 'passive',
      title: 'Component Value, Polarity & Serialization Marking Legibility',
      ref: 'MIL-STD-883 TM 2010 / TM 2017 / TM 2032',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750', '2032'],
      mag: 'Low Power 10X–30X',
      illum: 'Brightfield + Oblique',
      condA: 'All component value codes, polarity bands, Pin-1 dots, and package/substrate serial marks must be legible, solvent-resistant, and match BOM.',
      condB: 'All markings legible and matching assembly BOM / traveler.',
      lookFor: 'Verify resistor/capacitor markings, tantalum + polarity, and hybrid substrate serial numbers are not smeared by epoxy or cleaning solvents.',
      acceptText: 'Crisp, legible markings matching BOM and traveler 100%.',
      marginalText: 'Slightly faint laser mark still unambiguously readable at 30X oblique.',
      failText: 'Illegible/smeared marking, wrong value code, or missing substrate serialization.',
      diagram: 'pin1_orientation'
    },
    {
      id: 'PC-116',
      stageId: 'passive',
      title: 'Commodity Visual: Porcelain / High-Q RF Chip Capacitors (TM 2032)',
      ref: 'MIL-STD-883 TM 2032.3 §3.1.2 · MIL-PRF-55681',
      profiles: ['2032', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Oblique + Brightfield',
      condA: 'Zero porcelain/ceramic edge chips >10% thickness, zero Ag/Pd/Au wrap-around blistering, zero microcracks at high-Q RF pad.',
      condB: 'Zero body cracks or exposed inner plates; intact wrap-around end-caps.',
      lookFor: 'Inspect high-Q porcelain RF chip capacitors on hybrid microstrips for termination blistering, tombstoning, or thermal-shock cracks.',
      acceptText: 'Smooth intact porcelain body, bright blister-free terminations, symmetric fillets.',
      marginalText: 'Tiny outer edge nick <5% thickness away from termination interface.',
      failText: 'Porcelain crack, blistered termination plating, or exposed inner electrode.',
      diagram: 'hybrid_chip_solder'
    },
    {
      id: 'PC-117',
      stageId: 'passive',
      title: 'Commodity Visual: Precision Foil / Wire-Wound Resistors (TM 2032)',
      ref: 'MIL-STD-883 TM 2032.3 §3.1.3 · MIL-PRF-55182',
      profiles: ['2032', '2017K', '2017H'],
      mag: 'Low 30X–60X + High 100X',
      illum: 'Brightfield + Oblique',
      condA: 'Zero foil/wire scratches >25% cross-section, intact end-post weld nuggets, zero protective coating pinholes or cracked bobbins.',
      condB: 'Zero scratches >50%, secure end-post welds, intact coating/bobbin.',
      lookFor: 'Inspect precision metal-foil or wire-wound resistor elements for nicked turns/foil lines, cold end-post welds, or cracked conformal coating.',
      acceptText: 'Undamaged foil/wire element, clean end-post weld, pinhole-free coating.',
      marginalText: 'Minor cosmetic coating tint without pinholes or foil damage.',
      failText: 'Nicked foil/wire >25%, cold weld at post, or cracked bobbin/coating.',
      diagram: 'thinfilm_resistor'
    },
    {
      id: 'PC-118',
      stageId: 'discrete',
      title: 'Bipolar / IGBT Transistor — Channel-Stop Ring & Overlay Alignment',
      ref: 'MIL-STD-750 TM 2072.7 §3.1.2',
      profiles: ['750', '2017K', '2017H'],
      mag: 'High Power 100X–200X',
      illum: 'Brightfield',
      condA: 'JANS: Continuous perimeter channel-stop / equipotential ring; >=50% emitter-base overlay alignment; zero ballast resistor voids >25%.',
      condB: 'JANTXV: Intact channel-stop ring; no emitter-base shorting or open ballast.',
      lookFor: 'Inspect perimeter channel-stop metal/diffusion ring on bipolar/IGBT dice and check interdigitated emitter-base overlay alignment.',
      acceptText: 'Continuous channel-stop ring, aligned emitter-base fingers, intact ballast.',
      marginalText: 'Minor overlay shift still maintaining >=50% contact and full isolation.',
      failText: 'Broken channel-stop ring, shorted emitter-base finger, or ballast void >25%.',
      diagram: 'discrete_mesa'
    },
    {
      id: 'PC-119',
      stageId: 'setup',
      title: 'Mandatory 100% Re-Inspection After Cleaning, Bake or N2 Blow-Off',
      ref: 'MIL-STD-883 TM 2010 §3.1.3 · TM 2017.14 §3.1.4',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750', '2032'],
      mag: 'Low 30X–60X + High 100X (as req)',
      illum: 'Oblique + Darkfield',
      condA: 'Any unit subjected to ionized N2 blow-off, solvent/plasma clean, or rework MUST undergo 100% post-process visual re-inspection.',
      condB: '100% post-clean / post-rework visual re-inspection of affected cavity and wires.',
      lookFor: 'Verify N2 blow-off did not bend/sweep bond wires together or re-deposit FOD onto the die or seal ring; update traveler stamp.',
      acceptText: 'Post-clean/rework 100% visual re-inspection complete; zero shifted wires or FOD.',
      marginalText: 'Traveler awaits second-pass inspector stamp after N2 blow-off.',
      failText: 'Unit sent to seal after N2 blow-off/rework WITHOUT post-process visual sign-off.',
      diagram: 'final_signoff'
    },
    {
      id: 'PC-120',
      stageId: 'fod',
      title: 'Pre-Weld Tack-Spot Alignment, Splash & Lid Pin-1 Orientation',
      ref: 'MIL-STD-883 TM 2010 §3.3.6.4 · TM 2017.14 §3.4',
      profiles: ['2010A', '2010B', '2017K', '2017H', '750'],
      mag: 'Low Power 10X–30X',
      illum: 'Oblique + Brightfield',
      condA: 'Tack-weld spots confined to seal-ring outer/center track; zero weld-splash spheres inside cavity; lid Pin-1 mark aligned.',
      condB: 'Aligned stepped lid & tack spots; zero weld-splash FOD inside cavity.',
      lookFor: 'Before final seam weld, check tack-weld spots for molten expulsion beads inside the cavity and verify lid Pin-1 orientation.',
      acceptText: 'Clean tack spots on seal ring, zero weld expulsion inside cavity, Pin-1 aligned.',
      marginalText: 'Minor tack-weld discoloration confined to outer seal-ring track.',
      failText: 'Weld-splash sphere inside cavity, misaligned lid overhanging ring, or wrong Pin-1.',
      diagram: 'lid_preform'
    }
  ];

  function createSvgEl(tag, attrs, textContent) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    if (textContent !== undefined && textContent !== null) {
      el.textContent = String(textContent);
    }
    return el;
  }

  function addText(parent, x, y, text, attrs) {
    var base = Object.assign({
      x: x,
      y: y,
      'font-family': 'system-ui, -apple-system, sans-serif',
      'font-size': '9',
      fill: '#cbd5e1'
    }, attrs || {});
    var el = createSvgEl('text', base, text);
    parent.appendChild(el);
    return el;
  }

  function drawSceneForState(g, diagram, state) {
    // state: 'accept' | 'marginal' | 'fail'
    var isA = state === 'accept';
    var isM = state === 'marginal';
    var isF = state === 'fail';
    var stateColor = isA ? '#22c55e' : (isM ? '#f59e0b' : '#ef4444');

    if (diagram === 'esd_setup') {
      // Grounded mat + wrist strap + ionizer
      g.appendChild(createSvgEl('rect', { x: 18, y: 42, width: 144, height: 64, rx: 4, fill: '#1e293b', stroke: '#475569' }));
      g.appendChild(createSvgEl('rect', { x: 35, y: 54, width: 58, height: 38, rx: 3, fill: '#334155', stroke: '#64748b' }));
      addText(g, 64, 76, 'MAT', { 'text-anchor': 'middle', fill: '#94a3b8', 'font-weight': '700' });
      // Ground wire
      g.appendChild(createSvgEl('path', { d: 'M93 73 L118 73 L118 92', fill: 'none', stroke: isF ? '#ef4444' : '#22c55e', 'stroke-width': 2.2, 'stroke-dasharray': isF ? '3,3' : 'none' }));
      g.appendChild(createSvgEl('circle', { cx: 118, cy: 96, r: 5, fill: stateColor }));
      addText(g, 136, 62, isA ? '<35MΩ' : (isM ? '±42V' : 'OPEN'), { 'text-anchor': 'middle', fill: stateColor, 'font-weight': '700' });
      addText(g, 136, 75, isA ? 'ION OK' : (isM ? 'DRIFT' : 'NO GND'), { 'text-anchor': 'middle', fill: '#94a3b8', 'font-size': '8' });
      return;
    }

    if (diagram === 'microscope_reticle') {
      g.appendChild(createSvgEl('circle', { cx: 90, cy: 65, r: 44, fill: '#0f172a', stroke: '#64748b', 'stroke-width': 1.5 }));
      // Crosshair reticle
      g.appendChild(createSvgEl('line', { x1: 52, y1: 65, x2: 128, y2: 65, stroke: isF ? '#475569' : '#38bdf8', 'stroke-width': 1 }));
      g.appendChild(createSvgEl('line', { x1: 90, y1: 27, x2: 90, y2: 103, stroke: isF ? '#475569' : '#38bdf8', 'stroke-width': 1 }));
      for (var t = 60; t <= 120; t += 10) {
        g.appendChild(createSvgEl('line', { x1: t, y1: 61, x2: t, y2: 69, stroke: '#38bdf8', 'stroke-width': 1 }));
      }
      if (isM) {
        g.appendChild(createSvgEl('circle', { cx: 102, cy: 52, r: 10, fill: 'rgba(245,158,11,0.28)' }));
        addText(g, 90, 95, 'DUST / HAZE', { 'text-anchor': 'middle', fill: '#f59e0b', 'font-size': '8' });
      } else if (isF) {
        addText(g, 90, 56, '50X ONLY', { 'text-anchor': 'middle', fill: '#ef4444', 'font-weight': '700' });
        addText(g, 90, 82, 'UNCALIBRATED', { 'text-anchor': 'middle', fill: '#ef4444', 'font-size': '8' });
      } else {
        addText(g, 90, 95, '200X · 0.1 mil', { 'text-anchor': 'middle', fill: '#22c55e', 'font-size': '8', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'pin1_orientation') {
      g.appendChild(createSvgEl('rect', { x: 40, y: 28, width: 100, height: 74, rx: 4, fill: '#1e293b', stroke: '#64748b' }));
      g.appendChild(createSvgEl('circle', { cx: 50, cy: 38, r: 4, fill: '#facc15' }));
      addText(g, 58, 41, 'PIN 1', { fill: '#facc15', 'font-size': '8', 'font-weight': '700' });
      g.appendChild(createSvgEl('rect', { x: 64, y: 42, width: 52, height: 46, fill: '#334155', stroke: '#94a3b8' }));
      var fidX = isF ? 108 : 72;
      var fidY = isF ? 80 : 50;
      g.appendChild(createSvgEl('circle', { cx: fidX, cy: fidY, r: 3.5, fill: stateColor }));
      addText(g, 90, 68, isA ? 'REV B' : (isM ? 'FAINT' : '180° ROT'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'met_scratch' || diagram === 'met_lifting') {
      // Trace running horizontally
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 24, y: 46, width: 132, height: 34, fill: '#cbd5e1', stroke: '#94a3b8' }));
      if (diagram === 'met_scratch') {
        var cutH = isA ? 5 : (isM ? 8 : 18);
        g.appendChild(createSvgEl('path', { d: 'M82 46 L94 46 L90 ' + (46 + cutH) + ' L84 ' + (46 + cutH) + ' Z', fill: isF ? '#0f172a' : '#64748b' }));
        addText(g, 90, 96, isA ? '<15% WIDTH' : (isM ? '~24% WIDTH' : '>25% / SiO2'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        if (!isA) {
          g.appendChild(createSvgEl('path', { d: 'M70 46 Q90 ' + (isM ? 43 : 30) + ' 110 46', fill: isF ? '#f8fafc' : '#94a3b8', stroke: stateColor, 'stroke-width': 1.5 }));
        }
        addText(g, 90, 96, isA ? 'FLAT ADHERENT' : (isM ? '<10% EDGE' : 'LIFTED FLAP'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'met_bridging' || diagram === 'step_coverage') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 24, y: 36, width: 132, height: 18, fill: '#cbd5e1' }));
      g.appendChild(createSvgEl('rect', { x: 24, y: 74, width: 132, height: 18, fill: '#cbd5e1' }));
      if (diagram === 'met_bridging') {
        if (isM) {
          g.appendChild(createSvgEl('path', { d: 'M82 54 L94 54 L88 63 Z', fill: '#cbd5e1', stroke: '#f59e0b', 'stroke-width': 1 }));
        } else if (isF) {
          g.appendChild(createSvgEl('rect', { x: 82, y: 54, width: 12, height: 20, fill: '#cbd5e1', stroke: '#ef4444', 'stroke-width': 1.2 }));
        }
        addText(g, 90, 102, isA ? '100% GAP' : (isM ? '~55% GAP' : 'SHORTED'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        // Step coverage contact window
        g.appendChild(createSvgEl('rect', { x: 74, y: 39, width: 32, height: 12, fill: '#334155', stroke: '#38bdf8' }));
        if (isF) {
          g.appendChild(createSvgEl('line', { x1: 74, y1: 36, x2: 74, y2: 54, stroke: '#ef4444', 'stroke-width': 2.5 }));
        }
        addText(g, 90, 102, isA ? 'FULL COVER' : (isM ? '>=50% VIA' : 'STEP CRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'met_corrosion' || diagram === 'oxide_junction') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 30, y: 36, width: 120, height: 50, rx: 3, fill: diagram === 'met_corrosion' ? '#cbd5e1' : '#312e81', stroke: '#64748b' }));
      if (isM) {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 61, r: 10, fill: 'rgba(245,158,11,0.35)' }));
      } else if (isF) {
        g.appendChild(createSvgEl('circle', { cx: 80, cy: 56, r: 9, fill: '#0f172a', stroke: '#ef4444', 'stroke-width': 1.5 }));
        g.appendChild(createSvgEl('circle', { cx: 105, cy: 66, r: 7, fill: '#0f172a', stroke: '#ef4444', 'stroke-width': 1.5 }));
      }
      addText(g, 90, 101, isA ? 'CLEAN FILM' : (isM ? 'SLIGHT TINT' : (diagram === 'met_corrosion' ? 'CORROSION' : 'PINHOLE')), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'passivation_crack' || diagram === 'pad_window') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 46, y: 36, width: 88, height: 52, fill: '#cbd5e1', stroke: '#94a3b8' }));
      if (diagram === 'passivation_crack') {
        g.appendChild(createSvgEl('rect', { x: 46, y: 36, width: 88, height: 52, fill: 'rgba(56,189,248,0.18)', stroke: '#38bdf8' }));
        if (isM) {
          g.appendChild(createSvgEl('path', { d: 'M24 32 L38 42', stroke: '#f59e0b', 'stroke-width': 1.5, fill: 'none' }));
        } else if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M55 40 L85 62 L115 48 M85 62 L96 84', stroke: '#ef4444', 'stroke-width': 2, fill: 'none' }));
        }
        addText(g, 90, 101, isA ? 'INTACT SiN' : (isM ? 'FIELD ONLY' : 'CRAZED/VOID'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        var winX = isA ? 56 : (isM ? 62 : 76);
        g.appendChild(createSvgEl('rect', { x: winX, y: 44, width: 68, height: 36, fill: '#e2e8f0', stroke: stateColor, 'stroke-width': 1.8 }));
        addText(g, 90, 101, isA ? 'CENTERED' : (isM ? '<10% SHIFT' : '>25% SCUM'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'die_crack_chip' || diagram === 'scribe_sliver') {
      g.appendChild(createSvgEl('rect', { x: 26, y: 26, width: 128, height: 74, fill: '#334155', stroke: '#94a3b8', 'stroke-width': 1.5 }));
      g.appendChild(createSvgEl('rect', { x: 42, y: 38, width: 96, height: 50, fill: '#1e293b', stroke: '#38bdf8', 'stroke-dasharray': '3,2' }));
      if (diagram === 'die_crack_chip') {
        if (isM) {
          g.appendChild(createSvgEl('path', { d: 'M26 52 L34 58 L26 64 Z', fill: '#0f172a', stroke: '#f59e0b' }));
        } else if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M26 48 L56 62 L68 72', stroke: '#ef4444', 'stroke-width': 2.2, fill: 'none' }));
        }
        addText(g, 90, 66, isA ? '>2 mil MARGIN' : (isM ? '1.2 mil CHIP' : 'ACTIVE CRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M154 44 L168 48 L154 58 Z', fill: '#94a3b8', stroke: '#ef4444', 'stroke-width': 1.5 }));
        } else if (isM) {
          g.appendChild(createSvgEl('path', { d: 'M154 50 L158 53 L154 56 Z', fill: '#94a3b8', stroke: '#f59e0b' }));
        }
        addText(g, 90, 66, isA ? 'CLEAN SAW' : (isM ? '<0.3 mil BURR' : 'SLIVER BURR'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'thinfilm_resistor' || diagram === 'laser_trim' || diagram === 'mos_capacitor') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 34, y: 40, width: 112, height: 42, fill: '#0f766e', stroke: '#2dd4bf' }));
      if (diagram === 'laser_trim') {
        g.appendChild(createSvgEl('path', { d: 'M78 82 L78 58 L104 58', fill: 'none', stroke: '#0f172a', 'stroke-width': 5 }));
        if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M104 58 L122 44', stroke: '#ef4444', 'stroke-width': 2 }));
        } else if (isM) {
          g.appendChild(createSvgEl('circle', { cx: 78, cy: 76, r: 2.5, fill: '#f59e0b' }));
        }
        addText(g, 90, 99, isA ? 'CLEAN KERF' : (isM ? 'SLAG @ ENTRY' : 'MICROCRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        if (isM) {
          g.appendChild(createSvgEl('circle', { cx: 88, cy: 52, r: 4, fill: '#1e293b', stroke: '#f59e0b' }));
        } else if (isF) {
          g.appendChild(createSvgEl('circle', { cx: 88, cy: 58, r: 10, fill: '#1e293b', stroke: '#ef4444', 'stroke-width': 1.8 }));
        }
        addText(g, 90, 99, isA ? 'UNIFORM' : (isM ? '<20% VOID' : '>25% / PINHOLE'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'die_attach_fillet' || diagram === 'fillet_height' || diagram === 'epoxy_bleedout' || diagram === 'die_tilt') {
      if (diagram === 'fillet_height' || diagram === 'die_tilt') {
        // Side cross-section
        g.appendChild(createSvgEl('rect', { x: 20, y: 84, width: 140, height: 12, fill: '#475569' }));
        var rot = (diagram === 'die_tilt' && isF) ? 'rotate(-10 90 70)' : ((diagram === 'die_tilt' && isM) ? 'rotate(-3 90 70)' : '');
        g.appendChild(createSvgEl('rect', { x: 46, y: 50, width: 88, height: 30, fill: '#334155', stroke: '#94a3b8', transform: rot }));
        var climbY = (diagram === 'fillet_height' && isF) ? 48 : ((diagram === 'fillet_height' && isM) ? 58 : 68);
        g.appendChild(createSvgEl('path', { d: 'M32 84 Q42 ' + climbY + ' 46 ' + climbY + ' L46 84 Z', fill: stateColor }));
        g.appendChild(createSvgEl('path', { d: 'M148 84 Q138 ' + climbY + ' 134 ' + climbY + ' L134 84 Z', fill: stateColor }));
        addText(g, 90, 38, isA ? (diagram === 'die_tilt' ? '<2° FLAT' : '25-50% FILLET') : (isM ? (diagram === 'die_tilt' ? '3° SKEW' : '65% CLIMB') : (diagram === 'die_tilt' ? '>10° TILT' : 'TOP BRIDGE')), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        // Top view die attach
        g.appendChild(createSvgEl('rect', { x: 26, y: 24, width: 128, height: 80, rx: 4, fill: '#1e293b', stroke: '#475569' }));
        var filletStroke = isA ? '#22c55e' : (isM ? '#f59e0b' : '#ef4444');
        g.appendChild(createSvgEl('rect', { x: 44, y: 36, width: 92, height: 56, rx: 3, fill: isF && diagram === 'die_attach_fillet' ? 'none' : '#94a3b8', stroke: filletStroke, 'stroke-width': 3, 'stroke-dasharray': isF ? '14,14' : 'none' }));
        g.appendChild(createSvgEl('rect', { x: 52, y: 42, width: 76, height: 44, fill: '#334155', stroke: '#cbd5e1' }));
        if (diagram === 'epoxy_bleedout' && !isA) {
          g.appendChild(createSvgEl('rect', { x: 34, y: 28, width: 112, height: 72, rx: 6, fill: 'none', stroke: stateColor, 'stroke-width': 2, 'stroke-dasharray': '4,2' }));
        }
        addText(g, 90, 67, isA ? '100% WET' : (isM ? '75% / <1 mil' : (diagram === 'epoxy_bleedout' ? 'PAD BLEED' : '<50% VOID')), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'ball_size' || diagram === 'ball_placement' || diagram === 'ball_golfclub' || diagram === 'ball_plague_lift') {
      // Bond pad + gold ball
      g.appendChild(createSvgEl('rect', { x: 20, y: 22, width: 140, height: 86, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 46, y: 32, width: 88, height: 60, fill: '#cbd5e1', stroke: '#94a3b8' }));
      var ballR = (diagram === 'ball_size') ? (isA ? 16 : (isM ? 11 : 28)) : 16;
      var ballX = (diagram === 'ball_placement') ? (isA ? 90 : (isM ? 116 : 132)) : 90;
      var ballColor = (diagram === 'ball_plague_lift' && isF) ? '#7e22ce' : '#facc15';
      g.appendChild(createSvgEl('circle', { cx: ballX, cy: 62, r: ballR, fill: ballColor, stroke: stateColor, 'stroke-width': 2 }));
      var wireX = (diagram === 'ball_golfclub' && isF) ? ballX + 14 : ((diagram === 'ball_golfclub' && isM) ? ballX + 5 : ballX);
      g.appendChild(createSvgEl('line', { x1: wireX, y1: 62, x2: 160, y2: 26, stroke: '#fde047', 'stroke-width': 4, 'stroke-linecap': 'round' }));
      var lbl = isA ? '3.2X · 100% PAD' : (isM ? '2.1X / >=75%' : (diagram === 'ball_size' ? '>5.5X SQUASH' : (diagram === 'ball_placement' ? '<50% PAD' : (diagram === 'ball_golfclub' ? 'GOLF CLUB' : 'PLAGUE/LIFT'))));
      addText(g, 90, 102, lbl, { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'wedge_size' || diagram === 'wedge_heel' || diagram === 'wedge_tail') {
      g.appendChild(createSvgEl('rect', { x: 20, y: 24, width: 140, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 38, y: 36, width: 104, height: 50, fill: '#cbd5e1' }));
      var wH = (diagram === 'wedge_size' && isF) ? 28 : 16;
      var tailLen = (diagram === 'wedge_tail') ? (isA ? 10 : (isM ? 18 : 38)) : 10;
      g.appendChild(createSvgEl('rect', { x: 64, y: 61 - wH / 2, width: 34, height: wH, rx: 4, fill: '#94a3b8', stroke: stateColor, 'stroke-width': 1.8 }));
      g.appendChild(createSvgEl('line', { x1: 98, y1: 61, x2: 150, y2: 61, stroke: '#e2e8f0', 'stroke-width': 5 }));
      g.appendChild(createSvgEl('line', { x1: 64 - tailLen, y1: 61, x2: 64, y2: 61, stroke: '#e2e8f0', 'stroke-width': 5 }));
      if (diagram === 'wedge_heel' && !isA) {
        g.appendChild(createSvgEl('line', { x1: 98, y1: 53, x2: 98, y2: 69, stroke: stateColor, 'stroke-width': isF ? 3 : 1.5 }));
      }
      addText(g, 90, 99, isA ? '1.8X · TAIL<=2X' : (isM ? 'NEAR LIMIT' : (diagram === 'wedge_heel' ? 'HEEL CRACK' : (diagram === 'wedge_tail' ? 'TAIL >3X' : 'OVER-SQUASH'))), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'wire_clearance' || diagram === 'wire_crossing' || diagram === 'wire_nick_sag' || diagram === 'wire_rebond') {
      g.appendChild(createSvgEl('rect', { x: 16, y: 24, width: 148, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 28, y: 34, width: 36, height: 58, fill: '#334155', stroke: '#64748b' }));
      g.appendChild(createSvgEl('rect', { x: 124, y: 34, width: 28, height: 58, fill: '#475569' }));
      if (diagram === 'wire_crossing' && isF) {
        g.appendChild(createSvgEl('line', { x1: 48, y1: 42, x2: 136, y2: 80, stroke: '#ef4444', 'stroke-width': 2.5 }));
        g.appendChild(createSvgEl('line', { x1: 48, y1: 80, x2: 136, y2: 42, stroke: '#facc15', 'stroke-width': 2.5 }));
      } else {
        g.appendChild(createSvgEl('path', { d: 'M48 44 Q90 36 136 44', fill: 'none', stroke: '#facc15', 'stroke-width': 2.5 }));
        var y2 = (diagram === 'wire_clearance' && isF) ? 49 : 74;
        var d2 = (diagram === 'wire_nick_sag' && isF) ? 'M48 74 L84 86 L92 70 L136 74' : 'M48 ' + y2 + ' Q90 ' + (y2 - 4) + ' 136 ' + y2;
        g.appendChild(createSvgEl('path', { d: d2, fill: 'none', stroke: stateColor, 'stroke-width': 2.5 }));
        if (diagram === 'wire_rebond' && isF) {
          g.appendChild(createSvgEl('circle', { cx: 48, cy: 74, r: 6, fill: 'none', stroke: '#ef4444', 'stroke-width': 2 }));
        }
      }
      addText(g, 90, 101, isA ? '>=2X CLEAR' : (isM ? '1.5X / COND B' : (diagram === 'wire_crossing' ? 'CROSSING' : (diagram === 'wire_rebond' ? 'DOUBLE BOND' : 'NICK / <1X'))), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'fod_conductive' || diagram === 'fod_nonconductive' || diagram === 'seal_ring' || diagram === 'glass_seal') {
      g.appendChild(createSvgEl('rect', { x: 20, y: 24, width: 140, height: 82, rx: 4, fill: '#1e293b', stroke: diagram === 'seal_ring' ? '#facc15' : '#475569', 'stroke-width': diagram === 'seal_ring' ? 5 : 1.5 }));
      if (diagram === 'seal_ring') {
        if (isF) {
          g.appendChild(createSvgEl('line', { x1: 86, y1: 18, x2: 86, y2: 30, stroke: '#ef4444', 'stroke-width': 3 }));
        } else if (isM) {
          g.appendChild(createSvgEl('line', { x1: 70, y1: 24, x2: 105, y2: 24, stroke: '#f59e0b', 'stroke-width': 1.5 }));
        }
        addText(g, 90, 66, isA ? '360° CLEAN' : (isM ? 'BUFF MARK' : 'RADIAL SCRATCH'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'glass_seal') {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 62, r: 24, fill: '#0ea5e9', 'fill-opacity': 0.35, stroke: '#38bdf8' }));
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 62, r: 7, fill: '#facc15' }));
        if (isF) {
          g.appendChild(createSvgEl('line', { x1: 97, y1: 62, x2: 114, y2: 62, stroke: '#ef4444', 'stroke-width': 2.5 }));
        }
        addText(g, 90, 100, isA ? 'INTACT BEAD' : (isM ? '<25% CHIP' : '>50% CRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        if (isF) {
          g.appendChild(createSvgEl('circle', { cx: 74, cy: 56, r: 6, fill: diagram === 'fod_conductive' ? '#facc15' : '#f8fafc', stroke: '#ef4444', 'stroke-width': 1.5 }));
          g.appendChild(createSvgEl('path', { d: 'M98 46 Q116 62 128 78', fill: 'none', stroke: '#ef4444', 'stroke-width': 2 }));
        } else if (isM) {
          g.appendChild(createSvgEl('circle', { cx: 120, cy: 76, r: 2, fill: '#f59e0b' }));
        }
        addText(g, 90, 99, isA ? 'ZERO FOD' : (isM ? 'SUB-0.5 mil' : (diagram === 'fod_conductive' ? 'Au/SOLDER FOD' : 'FIBER / STAIN')), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'hybrid_substrate' || diagram === 'hybrid_chip_solder' || diagram === 'hybrid_clearance') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 26, width: 144, height: 78, rx: 4, fill: '#1e293b', stroke: '#64748b' }));
      if (diagram === 'hybrid_chip_solder') {
        g.appendChild(createSvgEl('rect', { x: 52, y: 46, width: 76, height: 34, fill: '#78350f', stroke: '#d97706' }));
        g.appendChild(createSvgEl('rect', { x: 46, y: 46, width: 12, height: 34, fill: '#cbd5e1' }));
        g.appendChild(createSvgEl('rect', { x: 122, y: 46, width: 12, height: 34, fill: '#cbd5e1' }));
        if (isA) {
          g.appendChild(createSvgEl('path', { d: 'M36 80 L46 54 L46 80 Z', fill: '#22c55e' }));
          g.appendChild(createSvgEl('path', { d: 'M144 80 L134 54 L134 80 Z', fill: '#22c55e' }));
        } else if (isF) {
          g.appendChild(createSvgEl('rect', { x: 58, y: 78, width: 64, height: 6, fill: '#ef4444' }));
        }
        addText(g, 90, 98, isA ? '25-75% FILLET' : (isM ? '<15% SKEW' : 'BRIDGE / <25%'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('line', { x1: 24, y1: 38, x2: 156, y2: 38, stroke: '#facc15', 'stroke-dasharray': '4,3', 'stroke-width': 1.5 }));
        var apex = isF ? 32 : (isM ? 46 : 58);
        g.appendChild(createSvgEl('path', { d: 'M44 84 Q90 ' + apex + ' 136 84', fill: 'none', stroke: stateColor, 'stroke-width': 2.5 }));
        addText(g, 90, 99, isA ? '>=15 mil LID' : (isM ? '10-14 mil' : 'LID SHORT RISK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'discrete_mesa' || diagram === 'discrete_clip' || diagram === 'passive_leach' || diagram === 'final_signoff') {
      g.appendChild(createSvgEl('rect', { x: 20, y: 24, width: 140, height: 82, rx: 4, fill: '#1e293b', stroke: '#64748b' }));
      if (diagram === 'final_signoff') {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 56, r: 22, fill: 'none', stroke: stateColor, 'stroke-width': 3 }));
        addText(g, 90, 60, isA ? 'PASS' : (isM ? 'MRB' : 'HOLD'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '11', 'font-weight': '800' });
        addText(g, 90, 96, isA ? '150C BAKE + N2' : (isM ? 'ENG REVIEW' : 'DO NOT LID'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('rect', { x: 46, y: 40, width: 88, height: 42, fill: '#475569', stroke: stateColor, 'stroke-width': 2 }));
        if (isF) {
          g.appendChild(createSvgEl('path', { d: 'M50 40 L72 64', stroke: '#ef4444', 'stroke-width': 2.5 }));
        }
        addText(g, 90, 98, isA ? 'INTACT' : (isM ? 'MINOR SCUFF' : 'CRACK / LEACH'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'multilayer_via' || diagram === 'probe_damage' || diagram === 'poly_gate' || diagram === 'bond_over_probe') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 44, y: 34, width: 92, height: 54, fill: '#cbd5e1', stroke: '#64748b' }));
      if (diagram === 'probe_damage' || diagram === 'bond_over_probe') {
        var gougeW = isA ? 14 : (isM ? 22 : 34);
        g.appendChild(createSvgEl('rect', { x: 56, y: 52, width: gougeW, height: 10, rx: 3, fill: isF ? '#0f172a' : '#64748b', stroke: stateColor }));
        if (diagram === 'bond_over_probe') {
          g.appendChild(createSvgEl('circle', { cx: isF ? 76 : 108, cy: 58, r: 14, fill: '#facc15', stroke: stateColor, 'stroke-width': 1.8 }));
        }
        addText(g, 90, 100, isA ? '<15% SCRUB' : (isM ? '15-25% PAD' : 'SiO2 EXPOSED'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'multilayer_via') {
        g.appendChild(createSvgEl('circle', { cx: 70, cy: 61, r: 10, fill: '#334155', stroke: '#38bdf8' }));
        g.appendChild(createSvgEl('circle', { cx: 110, cy: 61, r: 10, fill: isF ? '#0f172a' : '#334155', stroke: stateColor, 'stroke-width': isF ? 2 : 1 }));
        addText(g, 90, 100, isA ? 'FULL VIA' : (isM ? '<15% DISH' : 'VIA VOID >25%'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('line', { x1: 30, y1: 61, x2: isF ? 80 : 150, y2: 61, stroke: '#38bdf8', 'stroke-width': 4 }));
        if (isF) g.appendChild(createSvgEl('line', { x1: 98, y1: 61, x2: 150, y2: 61, stroke: '#ef4444', 'stroke-width': 4 }));
        addText(g, 90, 100, isA ? 'INTACT POLY' : (isM ? '<15% RIPPLE' : 'OPEN GATE'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'epoxy_stringer' || diagram === 'eutectic_dewet' || diagram === 'flipchip_underfill') {
      g.appendChild(createSvgEl('rect', { x: 20, y: 24, width: 140, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 48, y: 40, width: 84, height: 44, fill: '#334155', stroke: stateColor, 'stroke-width': 2.5 }));
      if (diagram === 'epoxy_stringer' && isF) {
        g.appendChild(createSvgEl('path', { d: 'M132 54 L152 44', stroke: '#ef4444', 'stroke-width': 2.5 }));
        g.appendChild(createSvgEl('circle', { cx: 152, cy: 70, r: 4, fill: '#ef4444' }));
      } else if (diagram === 'eutectic_dewet' && isF) {
        g.appendChild(createSvgEl('rect', { x: 46, y: 38, width: 22, height: 14, fill: '#64748b', stroke: '#ef4444' }));
      } else if (diagram === 'flipchip_underfill' && isF) {
        g.appendChild(createSvgEl('rect', { x: 76, y: 80, width: 28, height: 6, fill: '#0f172a', stroke: '#ef4444' }));
      }
      addText(g, 90, 99, isA ? 'CLEAN FILLET' : (isM ? 'MINOR VAR' : (diagram === 'epoxy_stringer' ? 'STRINGER/BALL' : (diagram === 'eutectic_dewet' ? 'COLD DEWET' : 'UF VOID'))), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'crescent_post' || diagram === 'ribbon_bond' || diagram === 'power_fet_wires' || diagram === 'diode_cbend') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 44, y: 38, width: 92, height: 46, fill: '#475569', stroke: '#94a3b8' }));
      if (diagram === 'crescent_post') {
        var cx = isA ? 90 : (isM ? 104 : 128);
        g.appendChild(createSvgEl('ellipse', { cx: cx, cy: 61, rx: 16, ry: 9, fill: '#facc15', stroke: stateColor, 'stroke-width': 1.8 }));
        addText(g, 90, 100, isA ? '100% ON POST' : (isM ? '>=75% POST' : 'OFF-POST EDGE'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'ribbon_bond') {
        g.appendChild(createSvgEl('rect', { x: 34, y: 52, width: 112, height: 18, fill: '#facc15', stroke: stateColor, 'stroke-width': 1.5 }));
        if (isF) g.appendChild(createSvgEl('path', { d: 'M85 52 L92 61 L85 70', stroke: '#ef4444', 'stroke-width': 2.5, fill: 'none' }));
        addText(g, 90, 100, isA ? 'FLAT RIBBON' : (isM ? '<15% SKEW' : 'SPLIT/CRUSH'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'power_fet_wires') {
        [46, 61, 76].forEach(function (yy, idx) {
          var broken = isF && idx === 1;
          g.appendChild(createSvgEl('line', { x1: 48, y1: yy, x2: broken ? 90 : 132, y2: yy, stroke: broken ? '#ef4444' : '#e2e8f0', 'stroke-width': 3.5 }));
        });
        addText(g, 90, 100, isA ? 'PARALLEL OK' : (isM ? '<15% ARC VAR' : 'LIFTED WIRE'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('path', { d: 'M55 61 L90 46 L125 61', fill: 'none', stroke: stateColor, 'stroke-width': 5 }));
        addText(g, 90, 100, isA ? 'CENTERED' : (isM ? '>=75% PAD' : 'SPLITTER/OFF'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'cavity_plating' || diagram === 'getter_attach' || diagram === 'thickfilm_overglaze' || diagram === 'inductor_winding') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b', stroke: stateColor, 'stroke-width': 1.5 }));
      if (diagram === 'inductor_winding') {
        for (var wx = 44; wx <= 128; wx += 14) {
          g.appendChild(createSvgEl('rect', { x: wx, y: 42, width: 8, height: 38, rx: 3, fill: (isF && wx === 86) ? '#ef4444' : '#d97706' }));
        }
        addText(g, 90, 99, isA ? 'NEAT TURNS' : (isM ? 'UNEVEN GAP' : 'NICKED ENAMEL'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('rect', { x: 40, y: 40, width: 100, height: 42, fill: '#334155', stroke: stateColor }));
        if (isF) g.appendChild(createSvgEl('circle', { cx: 90, cy: 61, r: 10, fill: '#ef4444' }));
        addText(g, 90, 99, isA ? 'INTACT' : (isM ? 'MINOR TINT' : 'BLISTER/CRACK'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
      return;
    }

    if (diagram === 'gaas_airbridge' || diagram === 'stacked_die' || diagram === 'ndbp_hook') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b' }));
      g.appendChild(createSvgEl('rect', { x: 28, y: 74, width: 124, height: 14, fill: '#475569' }));
      var archY = isF ? 74 : (isM ? 56 : 40);
      g.appendChild(createSvgEl('path', { d: 'M42 74 Q90 ' + archY + ' 138 74', fill: 'none', stroke: stateColor, 'stroke-width': 3.5 }));
      addText(g, 90, 100, isA ? 'CLEAR ARCH' : (isM ? 'SLIGHT SAG' : (diagram === 'gaas_airbridge' ? 'COLLAPSED' : (diagram === 'stacked_die' ? 'PINCHED WIRE' : 'HOOK NICK'))), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      return;
    }

    if (diagram === 'optical_aperture' || diagram === 'rf_launch' || diagram === 'lid_preform' || diagram === 'tool_wear') {
      g.appendChild(createSvgEl('rect', { x: 18, y: 24, width: 144, height: 82, rx: 4, fill: '#1e293b', stroke: '#475569' }));
      if (diagram === 'optical_aperture') {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 58, r: 22, fill: '#0ea5e9', 'fill-opacity': 0.28, stroke: stateColor, 'stroke-width': 1.8 }));
        if (isF) g.appendChild(createSvgEl('line', { x1: 68, y1: 58, x2: 112, y2: 58, stroke: '#ef4444', 'stroke-width': 2.5 }));
        addText(g, 90, 99, isA ? 'CLEAR WINDOW' : (isM ? 'HALO >2 mil' : 'SHADOW / FOD'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else if (diagram === 'tool_wear') {
        g.appendChild(createSvgEl('circle', { cx: 90, cy: 58, r: 18, fill: '#facc15', stroke: stateColor, 'stroke-width': 2 }));
        g.appendChild(createSvgEl('circle', { cx: isF ? 96 : 90, cy: 58, r: 9, fill: 'none', stroke: isF ? '#ef4444' : '#0f172a', 'stroke-width': isF ? 2.5 : 1.5 }));
        addText(g, 90, 99, isA ? 'SYMMETRIC' : (isM ? 'FAINT RING' : 'CHIPPED TOOL'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      } else {
        g.appendChild(createSvgEl('rect', { x: 36, y: 44, width: 108, height: 28, fill: '#334155', stroke: stateColor, 'stroke-width': 2 }));
        if (isF) g.appendChild(createSvgEl('circle', { cx: 90, cy: 58, r: 8, fill: '#ef4444' }));
        addText(g, 90, 99, isA ? 'ALIGNED' : (isM ? '<15% OFFSET' : 'MISALIGNED'), { 'text-anchor': 'middle', fill: stateColor, 'font-size': '8.5', 'font-weight': '700' });
      }
    }
  }

  function buildCriterionVisualSvg(criterion) {
    var svg = createSvgEl('svg', {
      class: 'precap-diagram-svg',
      viewBox: '0 0 560 124',
      role: 'img',
      'aria-label': criterion.title + ' — Accept, Marginal, and Failure visual comparison'
    });

    var panels = [
      { state: 'accept', title: 'ACCEPTABLE', x: 0, color: '#16a34a', bg: 'rgba(22,163,74,0.08)' },
      { state: 'marginal', title: 'MARGINAL / WATCH', x: 190, color: '#d97706', bg: 'rgba(217,119,6,0.08)' },
      { state: 'fail', title: 'FAILURE / REJECT', x: 380, color: '#dc2626', bg: 'rgba(220,38,38,0.08)' }
    ];

    panels.forEach(function (p) {
      var g = createSvgEl('g', { transform: 'translate(' + p.x + ', 0)' });
      g.appendChild(createSvgEl('rect', {
        x: 2,
        y: 2,
        width: 176,
        height: 118,
        rx: 8,
        fill: p.bg,
        stroke: p.color,
        'stroke-width': 1.4
      }));
      g.appendChild(createSvgEl('rect', {
        x: 2,
        y: 2,
        width: 176,
        height: 18,
        rx: 6,
        fill: p.color
      }));
      addText(g, 90, 14, p.title, {
        'text-anchor': 'middle',
        fill: '#ffffff',
        'font-size': '9.5',
        'font-weight': '800',
        'letter-spacing': '0.04em'
      });
      drawSceneForState(g, criterion.diagram, p.state);
      svg.appendChild(g);
    });

    return svg;
  }

  var PRECAP_COMMODITIES = [
    { id: 'all', label: 'All Commodities' },
    { id: 'die', label: 'Bare Die (IC / Transistor / Diode)' },
    { id: 'resistor', label: 'Resistors & Networks' },
    { id: 'capacitor', label: 'Capacitors (MLCC / Ta / SLC)' },
    { id: 'inductor', label: 'Inductors & Magnetics' },
    { id: 'epoxy', label: 'Epoxies, Adhesives & Spacing' },
    { id: 'wire', label: 'Wires, Ribbons & Bonds' },
    { id: 'package', label: 'Package, Seal Ring & FOD' }
  ];

  function matchesCommodity(c, commodityId) {
    if (!commodityId || commodityId === 'all') return true;
    var text = [c.title, c.ref, c.lookFor, c.condA, c.diagram].join(' ').toLowerCase();
    if (commodityId === 'die') {
      return c.stageId === 'metallization' || c.stageId === 'passivation' || c.stageId === 'discrete' || /\bdie\b|wafer|mosfet|diode|gaas|soi/.test(text);
    }
    if (commodityId === 'resistor') {
      return c.stageId === 'thinfilm' || /resistor|laser-trim|laser trim|overglaze|55342|83401|thick-film/.test(text);
    }
    if (commodityId === 'capacitor') {
      return /capacitor|mlcc|tantalum|55365|slc|single-layer|mos cap|49464/.test(text);
    }
    if (commodityId === 'inductor') {
      return /inductor|transformer|winding|83446|ferrite/.test(text);
    }
    if (commodityId === 'epoxy') {
      return c.stageId === 'dieattach' || /epoxy|bleedout|resin|staking|die-coat|underfill|stringer|eutectic/.test(text);
    }
    if (commodityId === 'wire') {
      return c.stageId === 'ballbond' || c.stageId === 'wedgebond' || c.stageId === 'wirerouting' || /wire|ball bond|wedge|ribbon|crescent|rebond|ndbp/.test(text);
    }
    if (commodityId === 'package') {
      return c.stageId === 'fod' || /fod|seal ring|glass-to-metal|cavity|lid|getter|header|serialization/.test(text);
    }
    return true;
  }

  function getCriteriaForProfile(profileId, stageId, statusFilter, query, dispositions, commodityId) {
    var q = String(query || '').trim().toLowerCase();
    return PRECAP_CRITERIA.filter(function (c) {
      if (profileId && profileId !== 'all' && c.profiles.indexOf(profileId) === -1) return false;
      if (stageId && stageId !== 'all' && c.stageId !== stageId) return false;
      if (commodityId && commodityId !== 'all' && !matchesCommodity(c, commodityId)) return false;
      var disp = (dispositions && dispositions[c.id]) || 'pending';
      if (statusFilter && statusFilter !== 'all' && disp !== statusFilter) return false;
      if (q) {
        var hay = [c.id, c.title, c.ref, c.condA, c.condB, c.lookFor, c.acceptText, c.marginalText, c.failText].join(' ').toLowerCase();
        var terms = q.split(/\s+/);
        for (var i = 0; i < terms.length; i++) {
          if (terms[i] && hay.indexOf(terms[i]) === -1) return false;
        }
      }
      return true;
    });
  }

  function computeChecklistSummary(profileId, dispositions) {
    var applicable = getCriteriaForProfile(profileId, 'all', 'all', '', dispositions);
    var counts = { total: applicable.length, pass: 0, marginal: 0, fail: 0, pending: 0 };
    applicable.forEach(function (c) {
      var st = (dispositions && dispositions[c.id]) || 'pending';
      if (counts[st] !== undefined) counts[st] += 1;
      else counts.pending += 1;
    });
    var completed = counts.pass + counts.marginal + counts.fail;
    var pct = counts.total ? Math.round((completed / counts.total) * 100) : 0;
    var lotStatus = 'IN PROGRESS';
    if (counts.fail > 0) lotStatus = 'REJECT / HOLD';
    else if (counts.marginal > 0 && counts.pending === 0) lotStatus = 'MRB REVIEW';
    else if (counts.total > 0 && counts.pending === 0 && counts.marginal === 0) lotStatus = 'PASS — READY TO SEAL';
    return {
      counts: counts,
      completed: completed,
      pct: pct,
      lotStatus: lotStatus
    };
  }

  var ALL_PROFILES_META = {
    id: 'all',
    label: 'All MIL-STD Profiles (All 120 Criteria)',
    shortLabel: 'All Profiles',
    spec: 'MIL-STD-883 TM 2010 / 2017 / 2032 · MIL-STD-750 · MIL-PRF-38534',
    tier: 'Complete 120-Criterion Master Library',
    summary: 'Showing all 120 inspection criteria across Monolithic ICs (TM 2010), Hybrids/MCMs (TM 2017 & 38534), Discretes (MIL-STD-750), and Passive / Chip Resistor / MLCC Commodities (TM 2032).'
  };

  function getProfileMeta(profileId) {
    if (!profileId || profileId === 'all') return ALL_PROFILES_META;
    return PRECAP_PROFILES.filter(function (p) { return p.id === profileId; })[0] || PRECAP_PROFILES[0];
  }

  function exportPrecapReportMarkdown(profileId, dispositions, notes, lotMeta) {
    var profile = getProfileMeta(profileId);
    var summary = computeChecklistSummary(profileId, dispositions);
    var applicable = getCriteriaForProfile(profileId, 'all', 'all', '', dispositions);
    var lines = [
      '# Pre-Cap Internal Visual Inspection Report',
      '',
      '- **Standard / Assurance Tier:** ' + profile.label,
      '- **Lot / Part / Wafer ID:** ' + ((lotMeta && lotMeta.lotId) || 'N/A'),
      '- **Inspector:** ' + ((lotMeta && lotMeta.inspector) || 'N/A'),
      '- **Completion:** ' + summary.completed + ' / ' + summary.counts.total + ' (' + summary.pct + '%)',
      '- **Lot Disposition:** **' + summary.lotStatus + '**',
      '- **Breakdown:** Pass: ' + summary.counts.pass + ' | Marginal: ' + summary.counts.marginal + ' | Fail: ' + summary.counts.fail + ' | Pending: ' + summary.counts.pending,
      '',
      '| ID | Criterion | MIL-STD Ref | Mag | Disposition | Note |',
      '|---|---|---|---|---|---|'
    ];
    applicable.forEach(function (c) {
      var st = ((dispositions && dispositions[c.id]) || 'pending').toUpperCase();
      var note = ((notes && notes[c.id]) || '').replace(/\|/g, '/').replace(/\n/g, ' ');
      lines.push('| ' + c.id + ' | ' + c.title + ' | ' + c.ref + ' | ' + c.mag + ' | ' + st + ' | ' + note + ' |');
    });
    return lines.join('\n');
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportPrecapCsv(profileId, dispositions, notes) {
    var applicable = getCriteriaForProfile(profileId, 'all', 'all', '', dispositions);
    var rows = [['ID', 'Stage', 'Title', 'MIL-STD Reference', 'Magnification', 'Disposition', 'Note'].map(csvCell).join(',')];
    applicable.forEach(function (c) {
      var st = ((dispositions && dispositions[c.id]) || 'pending').toUpperCase();
      var note = (notes && notes[c.id]) || '';
      rows.push([c.id, c.stageId, c.title, c.ref, c.mag, st, note].map(csvCell).join(','));
    });
    return rows.join('\n');
  }

  // Browser UI controller
  var PRECAP_DRAFT_KEY = 'dla_precap_draft_v1';

  var state = {
    initialized: false,
    profileId: 'all',
    stageId: 'all',
    commodityId: 'all',
    statusFilter: 'all',
    query: '',
    dispositions: {},
    notes: {},
    lotId: '',
    inspector: '',
    wireMil: 1.0,
    suppressDraftSave: false
  };

  function loadPrecapDraft() {
    if (typeof localStorage === 'undefined') return null;
    try {
      var raw = localStorage.getItem(PRECAP_DRAFT_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function savePrecapDraft() {
    if (state.suppressDraftSave || typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(PRECAP_DRAFT_KEY, JSON.stringify({
        version: 1,
        profileId: state.profileId,
        activeStage: state.stageId,
        activeCommodity: state.commodityId,
        activeStatus: state.statusFilter,
        query: state.query,
        dispositions: state.dispositions || {},
        notes: state.notes || {},
        lotId: state.lotId || '',
        inspector: state.inspector || '',
        wireMil: state.wireMil || 1.0,
        updatedAt: new Date().toISOString()
      }));
    } catch (e) { /* quota ignore */ }
  }

  function clearPrecapDraft() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(PRECAP_DRAFT_KEY);
    } catch (e) { /* ignore */ }
  }

  function getDossierSnapshot() {
    var draft = !state.initialized ? loadPrecapDraft() : null;
    var profId = draft ? (draft.profileId || 'all') : state.profileId;
    var disp = draft ? (draft.dispositions || {}) : (state.dispositions || {});
    var lotId = draft ? (draft.lotId || '') : (state.lotId || '');
    var inspector = draft ? (draft.inspector || '') : (state.inspector || '');
    var notes = draft ? (draft.notes || {}) : (state.notes || {});
    var hasDispositions = Object.keys(disp).length > 0;
    if (!state.initialized && !draft) {
      return { hasData: false };
    }
    if (!hasDispositions && !lotId && !inspector && !draft) {
      return { hasData: false };
    }
    var summary = computeChecklistSummary(profId, disp);
    var profObj = profId === 'all' ? { id: 'all', title: 'All Pre-Cap Profiles' } : getProfileMeta(profId);
    var failedItems = getCriteriaForProfile(profId).filter(function (c) {
      return disp[c.id] === 'fail';
    }).slice(0, 8).map(function (c) {
      return { id: c.id, title: c.title, method: c.method || '', note: notes[c.id] || '' };
    });
    return {
      hasData: true,
      profileId: profId,
      profileLabel: (profObj && (profObj.shortLabel || profObj.title)) || profId,
      lotId: lotId || 'Unspecified',
      inspector: inspector || 'Unspecified',
      summary: summary,
      failedItems: failedItems
    };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  var PHOTO_BASE = './DLA%20MilSpec%20Finder_files/precap-images/';

  var CRITERION_PHOTO_OVERRIDES = {
    'PC-05': { file: 'precap_pc05_met_bridging_clearance.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Metallization Bridging & Adjacent Trace Clearance' },
    'PC-07': { file: 'precap_pc07_met_lifting_peeling.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Metallization Adherence, Lifting & Peeling' },
    'PC-16': { file: 'precap_pc16_mos_mim_capacitor.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): On-Die MOS / MIM Capacitor Dielectric & Top Plate' },
    'PC-18': { file: 'precap_pc18_fillet_height_creep.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Die Attach Fillet Height, Creep & Top-Surface Bridging' },
    'PC-22': { file: 'precap_pc22_ball_placement.jpg', caption: 'Optical Microscopy Plate (180X Brightfield): Ball Bond Pad Placement & Bond Area' },
    'PC-24': { file: 'precap_pc24_purple_plague.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Au-Al Intermetallic ("Purple Plague") & Lifted Balls' },
    'PC-27': { file: 'precap_pc27_wedge_tail_length.jpg', caption: 'Optical Microscopy Plate (180X Oblique): Ultrasonic Wedge Bond Tail Length & Loose Tail Clearance' },
    'PC-30': { file: 'precap_pc30_wire_nick_kink_sag.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Wire Nicks, Kinks, Sags & Diameter Reduction' },
    'PC-38': { file: 'precap_pc38_hybrid_lid_z_clearance.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Lid Z-Clearance & Multi-Tier Wire Loop Height' },
    'PC-44': { file: 'precap_pc44_wafer_probe_scrub.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Wafer Probe Marks & Bond Pad Scrubbing Damage' },
    'PC-45': { file: 'precap_pc45_poly_gate_esd_ring.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Poly-Silicon Gate Runners & ESD Clamp Ring Continuity' },
    'PC-46': { file: 'precap_pc46_die_alignment_mask.jpg', caption: 'Optical Microscopy Plate (180X Brightfield): Die Alignment Marks, Mask Revision & Lot ID Legibility' },
    'PC-77': { file: 'precap_pc77_hybrid_thinfilm_adhesion.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Hybrid Thin-Film Resistor / Conductor Adhesion & Etch Undercut' },
    'PC-79': { file: 'precap_pc79_hybrid_mlcc_crack.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Hybrid Chip Component (MLCC / R / L) Cracking & Delamination' },
    'PC-81': { file: 'precap_pc81_thickfilm_bondpad.jpg', caption: 'Optical Microscopy Plate (120X Oblique): Hybrid Wire-Bonding on Thick-Film Au / PdAg Substrate Pads' },
    'PC-87': { file: 'precap_pc87_hybrid_ag_au_epoxy.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Hybrid Conductive Silver / Gold Epoxy on Passives & Substrates' },
    'PC-92': { file: 'precap_pc92_hybrid_epoxy_cure.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Hybrid Epoxy Cure Uniformity, Resin Bleedout & Outgassing Halo' },
    'PC-93': { file: 'precap_pc93_hybrid_transformer.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Chip Inductors & Transformers (MIL-PRF-83446 / 981)' },
    'PC-94': { file: 'precap_pc94_conformal_bubble_void.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Hybrid Conformal / Die-Coat Bubble, Void & Delamination Check' },
    'PC-95': { file: 'precap_pc95_hybrid_coplanarity_tilt.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Multi-Chip Coplanarity, Tilt & Lid Z-Clearance' },
    'PC-98': { file: 'precap_pc98_mosfet_heavy_al_clip.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Power MOSFET Pre-Cap — Heavy-Al Source/Drain Wire & Clip Attach' },
    'PC-100': { file: 'precap_pc100_rf_matching_moscap.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Microwave / RF Multichip — Internal Matching Networks & MOS Caps' },
    'PC-104': { file: 'precap_pc104_ead_geometry_rha.jpg', caption: 'QA Verification Plate: Element Acquisition Document — Geometry, Metallurgy & RHA Grade' },
    'PC-105': { file: 'precap_pc105_ead_waiver_signoff.jpg', caption: 'QA Verification Plate: Element Acquisition Document — Approved Waivers & Sample Lot Sign-Off' },
    'PC-107': { file: 'precap_pc107_slc_underbody_bridge.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Conductive Epoxy Under-Body Bridging & SLC Sidewall Climb' },
    'PC-108': { file: 'precap_pc108_bare_die_commodity.jpg', caption: 'Optical Microscopy Plate (100X Brightfield): Commodity Visual — Bare Semiconductor Die (IC / Transistor / Diode)' },
    'PC-109': { file: 'precap_pc109_commodity_chip_res.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Commodity Visual — Chip Resistor (MIL-PRF-55342 / TM 2032)' },
    'PC-110': { file: 'precap_pc110_mlcc_tantalum_tm2032.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Commodity Visual — Ceramic MLCC & Tantalum Capacitor (TM 2032)' },
    'PC-114': { file: 'precap_pc114_die_cavity_clearance.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Die-to-Die & Die-to-Cavity-Wall Minimum Placement Clearance' },
    'PC-115': { file: 'precap_pc115_component_marking.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Component Value, Polarity & Serialization Marking Legibility' },
    'PC-118': { file: 'precap_pc118_igbt_channel_stop.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Bipolar / IGBT Transistor — Channel-Stop Ring & Overlay Alignment' },
    'PC-119': { file: 'precap_pc119_post_clean_reinspect.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Mandatory 100% Re-Inspection After Cleaning, Bake or N2 Blow-Off' },
    'PC-120': { file: 'precap_pc120_preweld_tack_spot.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Pre-Weld Tack-Spot Alignment, Splash & Lid Pin-1 Orientation' }
  };

  function getPhotoForCriterion(c) {
    if (c && CRITERION_PHOTO_OVERRIDES[c.id]) {
      var ov = CRITERION_PHOTO_OVERRIDES[c.id];
      return { usePhoto: true, src: PHOTO_BASE + ov.file, caption: ov.caption };
    }
    var d = c && c.diagram ? c.diagram : '';
    var st = c && c.stageId ? c.stageId : '';
    // Exclusive, tight-matched photorealistic JPG plates (no broad generic reuse)
    if (d === 'slc_rf_cap') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_slc_rf_cap.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Single-Layer RF Capacitor (SLC) Conductive Epoxy Sidewall Creep & Top-Plate Bond' };
    }
    if ((c && c.id === 'PC-89') || /tantalum|55365|cwr/i.test((c && c.title) || '')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_tantalum_cwr.jpg', caption: 'Optical Microscopy Plate (40X Oblique): MIL-PRF-55365 CWR Tantalum Capacitor Polarity, Epoxy Fillet & Riser Weld' };
    }
    if (c && (c.id === 'PC-14' || c.id === 'PC-77')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_thinfilm_resistor_die.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): On-Die / Hybrid Thin-Film NiCr/TaN Serpentine Resistor Width, Voids & Undercut' };
    }
    if (c && c.id === 'PC-117') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_foil_wirewound_resistor.jpg', caption: 'Optical Microscopy Plate (45X Oblique): MIL-STD-883 TM 2032 Precision Bulk Metal Foil & Wire-Wound Resistor' };
    }
    if (d === 'laser_trim') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_laser_trim_kerf.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Laser-Trim Kerf Cleanout, Slag & Microcracks' };
    }
    if (d === 'thinfilm_resistor') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_chip_resistor.jpg', caption: 'Optical Microscopy Plate (60X Brightfield/Oblique): MIL-PRF-55342 Thin-Film / Thick-Film Chip Resistor, Laser-Trim Kerf & Termination' };
    }
    if (d === 'bond_over_probe') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_bond_over_probe_crater.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Bond-Over-Probe Crater & Pad Metallization Integrity' };
    }
    if (d === 'pad_window' || d === 'probe_damage') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_passivation_probe.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Passivation Window Etch & Wafer Probe Scrubbing Damage' };
    }
    if (d === 'met_corrosion' || d === 'met_lifting') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_metallization_corrosion.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Die Metallization Corrosion, Discoloration & Adherence Lifting' };
    }
    if (d === 'step_coverage') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_oxide_step_coverage.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Oxide Step Coverage & Contact Window Alignment' };
    }
    if (c && c.id === 'PC-70') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_bimetallic_wire_pad.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Monometallic vs. Bimetallic Wire/Pad Interface & Kirkendall Voiding' };
    }
    if (d === 'ball_golfclub' || d === 'ball_plague_lift') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_ball_plague_golfclub.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Golf-Club Ball Bond, Au-Al Intermetallic ("Purple Plague") & Lifted Ball' };
    }
    if (c && c.id === 'PC-51') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_stud_bump_security.jpg', caption: 'Optical Microscopy Plate (180X Oblique): Security / Gold Stud Bump & Bumped-Pad Bonding' };
    }
    if (d === 'ndbp_hook') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_ndbp_hook_test.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Non-Destructive Bond Pull (NDBP) Post-Test Visual & Hook Apex Check' };
    }
    if (d === 'tool_wear') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_capillary_tool_wear.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Bonding Capillary / Ultrasonic Wedge Tool Wear Footprint' };
    }
    if (d === 'wire_crossing' || d === 'wire_nick_sag') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_crossing_sag.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Wire Crossing, Loop Height, Nicks, Kinks & Wire Sag' };
    }
    if (d === 'crescent_post') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_crescent_stitch_post.jpg', caption: 'Optical Microscopy Plate (150X Oblique): 2nd-Bond Crescent / Stitch Placement on Package Post & Thick-Film Pad' };
    }
    if (d === 'wire_rebond') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_rebond_kink.jpg', caption: 'Optical Microscopy Plate (100X Oblique): Rebonding / Double-Bonding Limits & Post Footprint Integrity' };
    }
    if (d === 'flipchip_underfill') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_flipchip_underfill.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Flip-Chip Solder Bump Standoff & Capillary Underfill Fillet' };
    }
    if (c && c.id === 'PC-106') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_epoxy_pad_spacing.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Conductive Epoxy Minimum Spacing, Bleed & Adjacent-Trace Clearance' };
    }
    if (d === 'epoxy_stringer') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_epoxy_stringers.jpg', caption: 'Optical Microscopy Plate (80X Oblique): Conductive Silver/Gold Epoxy Balling, Stringers & Adjacent-Trace Clearance' };
    }
    if (d === 'die_tilt') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_die_tilt_clearance.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Die Tilt, Placement Alignment & Die-to-Die / Cavity-Wall Clearance' };
    }
    if (c && c.id === 'PC-101') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_rf_flange_eutectic.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Microwave RF Flange AuSn Eutectic, Ground Vias & Ground Straps' };
    }
    if (d === 'eutectic_dewet' || d === 'fillet_height') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_eutectic_flipchip.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Eutectic Au-Si Preform Dewetting, Oxidation & Die-Attach Fillet Height' };
    }
    if (c && c.id === 'PC-103') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diode_backside_metal.jpg', caption: 'Optical Microscopy Plate (80X Brightfield): MIL-STD-750 TM 2073 Diode Backside Metallization & Wafer-Map Exclude' };
    }
    if (c && c.id === 'PC-72') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diode_mesa_bevel.jpg', caption: 'Optical Microscopy Plate (80X Oblique): Discrete Glass-Passivated Mesa Bevel & Junction Bead' };
    }
    if (c && c.id === 'PC-102') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diode_die_tm2073.jpg', caption: 'Optical Microscopy Plate (120X Brightfield): MIL-STD-750 TM 2073 Diode Die Junction, Guard Ring & Top Metal' };
    }
    if (d === 'diode_cbend') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diode_2073.jpg', caption: 'Optical Microscopy Plate (60X Oblique): MIL-STD-750 TM 2073 Discrete Diode Axial / Dumet Plug & C-Bend Contact' };
    }
    if (d === 'lid_preform') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_lid_weld_preform.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hermetic Kovar Lid, AuSn Preform Alignment, Tack-Spot Weld & Splash' };
    }
    if (c && c.id === 'PC-84') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_header_brazed_feedthrough.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Package Header, Brazed Feedthroughs & Seal-Ring Step' };
    }
    if (d === 'glass_seal') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_glass_metal_lead_seal.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Internal Lead Posts & Glass-to-Metal Hermetic Seals' };
    }
    if (d === 'cavity_plating') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_substrate_braze_lcc.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Package Cavity Floor Plating, Blistering & Pits' };
    }
    if (c && c.id === 'PC-64') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_mems_cavity.jpg', caption: 'Optical Microscopy Plate (150X Brightfield/Oblique): MEMS / Sensor Etched Cavity & Micro-Beam Release Cleanliness' };
    }
    if (d === 'stacked_die') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_stacked_die_3d.jpg', caption: 'Optical Microscopy Plate (60X Oblique): 3D Stacked-Die / Silicon Spacer Adhesion & Inter-Die Wire Clearance' };
    }
    if (d === 'multilayer_via' || d === 'mos_capacitor') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_multilayer_via_plug.jpg', caption: 'Optical Microscopy Plate (250X Brightfield): Multi-Layer / Dual-Level Metallization, Via-Plug Voids & MIM Capacitor' };
    }
    if (d === 'optical_aperture') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_optical_mems_3d.jpg', caption: 'Optical Microscopy Plate (80X Oblique): Optoelectronic / Photodiode Optical Aperture Cleanliness' };
    }
    if (c && c.id === 'PC-61') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_radhard_soi_trench.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Rad-Hard / SOI Isolation Trench & Annular-Gate Continuity' };
    }
    if (d === 'discrete_mesa') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_bipolar_igbt_mesa.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Discrete Mesa / Bipolar / IGBT Channel-Stop Ring & Junction Bevel' };
    }
    if (d === 'oxide_junction') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_diffusion_junction.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Diffusion Wells, Active Junction Boundaries & Oxide Integrity' };
    }
    if (d === 'poly_gate') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_power_mosfet_2069.jpg', caption: 'Optical Microscopy Plate (100X Brightfield): MIL-STD-750 TM 2069 Power MOSFET Poly Gate Runners, Source Bus & Guard Ring' };
    }
    if (d === 'esd_setup') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_esd_workstation.jpg', caption: 'Cleanroom Verification Plate: ANSI/ESD S20.20 Workstation Mat, Ionization & Wrist-Strap Grounding' };
    }
    if (d === 'fod_nonconductive') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_fod_nonconductive.jpg', caption: 'Optical Microscopy Plate (60X Darkfield/Oblique): Non-Conductive FOD, Lint Fibers & Flux/Chemical Residue' };
    }
    if (c && (c.id === 'PC-42' || c.id === 'PC-119')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_vacuum_bake_n2_seal.jpg', caption: 'Cleanroom Verification Plate: Vacuum Bake Oven Tray, Dry N2 Purge & Post-Clean Re-Inspection' };
    }
    if (c && (c.id === 'PC-85' || c.id === 'PC-104' || c.id === 'PC-105')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_element_eval_ead.jpg', caption: 'QA Traceability Plate: MIL-PRF-38534 Element Evaluation & Element Acquisition Document (EAD / RHA)' };
    }
    if (d === 'final_signoff') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_lot_traveler_signoff.jpg', caption: 'QA Sign-Off Plate: Final Pre-Seal Lot Traveler, Serialization Stamp & Witness Coupon' };
    }
    if (c && (c.id === 'PC-66' || c.id === 'PC-115')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_kelvin_sense_polarity.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Active/Passive Polarity, Kelvin Sense Routing & Value Marking' };
    }
    if (d === 'pin1_orientation') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_pin1_marking.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Die Alignment Marks, Pin-1 Fiducial & Mask Revision Legibility' };
    }
    if (d === 'microscope_reticle') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_esd_reticle_setup.jpg', caption: 'Optical Microscopy Plate (40X): Calibrated Eyepiece Micrometer Reticle & Illumination Verification' };
    }
    if (c && c.id === 'PC-91') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_aln_bn_epoxy_fill.jpg', caption: 'Optical Microscopy Plate (50X Oblique): Hybrid Thermally Conductive / Insulating AlN / BN-Filled Epoxy' };
    }
    if (c && c.id === 'PC-97') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_mosfet_gate_moat.jpg', caption: 'Optical Microscopy Plate (180X Brightfield): Power MOSFET Gate Pad Moat, ESD Zener & Kelvin Source' };
    }
    if (c && c.id === 'PC-111') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_resistor_network.jpg', caption: 'Optical Microscopy Plate (45X Oblique): MIL-STD-883 TM 2032 Thin/Thick-Film Resistor & Capacitor Networks' };
    }
    if (c && c.id === 'PC-76') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_thickfilm_blisters.jpg', caption: 'Optical Microscopy Plate (80X Brightfield): Hybrid Thick-Film Conductor & Crossover Dielectric Blisters' };
    }
    if (c && c.id === 'PC-80') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_lcc_fillet_hybrid.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Hybrid Discrete Package & Leadless Chip Carrier (LCC) Castellation Fillet' };
    }
    if (c && c.id === 'PC-113') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_cavity_wall.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Wire-to-Cavity Wall & Stepped-Tier Shelf Clearance' };
    }
    if (c && c.id === 'PC-53') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_unglassivated.jpg', caption: 'Optical Microscopy Plate (120X Oblique): Wire-to-Unglassivated Metallization & Substrate Crossing' };
    }
    if (c && (c.id === 'PC-83' || c.id === 'PC-94')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_die_coat_conformal.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Hybrid Silicone Die-Coat / Conformal Barrier Bubbles, Voids & Delamination' };
    }
    if (d === 'inductor_winding') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_inductor_winding.jpg', caption: 'Optical Microscopy Plate (45X Oblique): MIL-PRF-83446 / 981 Wire-Wound Chip Inductor & Transformer Lead Dress' };
    }
    if (c && (c.id === 'PC-82' || c.id === 'PC-95')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_staircase_jumper.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Multi-Level Staircase Wire-Bonding, Jumpers & Z-Clearance' };
    }
    if (c && c.id === 'PC-112') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_ceramic_package_cracks.jpg', caption: 'Optical Microscopy Plate (30X Oblique): Ceramic / HTCC Package Body Cracks, Chips & Braze Runout' };
    }
    if (c && c.id === 'PC-78') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_via_halo.jpg', caption: 'Optical Microscopy Plate (100X Brightfield): Hybrid Laser-Drilled / Punched Via Fill, Cracking & Haloing' };
    }
    if (d === 'ribbon_bond') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_rf_ribbon_bond.jpg', caption: 'Optical Microscopy Plate (80X Oblique): Gold / Aluminum Ribbon Bonding & Internal RF Matching Networks' };
    }
    if (d === 'rf_launch') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_rf_coax_launch.jpg', caption: 'Optical Microscopy Plate (40X Oblique): RF / Coaxial Feedthrough Pin & 50 Ω Microstrip Launch Gap' };
    }
    if (d === 'scribe_sliver' || (c && c.id === 'PC-108')) {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_scribe_line_sliver.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Scribe-Line Residual Silicon, Saw Undercutting & Bare Die Saw Kerf' };
    }
    if (c && c.id === 'PC-116') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_porcelain_rf_cap.jpg', caption: 'Optical Microscopy Plate (50X Oblique): MIL-STD-883 TM 2032 Porcelain / High-Q RF Chip Capacitors' };
    }
    if (c && c.id === 'PC-56') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_getter_rf_absorber.jpg', caption: 'Optical Microscopy Plate (30X Oblique): Moisture Getter / Particle Getter / RF Absorber Staking Attach' };
    }
    if (d === 'getter_attach') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_epoxy_staking.jpg', caption: 'Optical Microscopy Plate (35X Oblique): Hybrid Non-Conductive Structural Staking Epoxy, Cure Uniformity & Pad Clearance' };
    }
    if (d === 'epoxy_bleedout') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_epoxy_bleedout.jpg', caption: 'Optical Microscopy Plate (60X Oblique): Epoxy Resin Bleedout Halo, Conductive Stringers & Bond-Post Contamination' };
    }
    if (c && c.id === 'PC-99') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_rf_submicron_gate.jpg', caption: 'Optical Microscopy Plate (300X Brightfield): Microwave/RF Transistors — Sub-Micron Gate & Interdigitated Fingers' };
    }
    if (d === 'gaas_airbridge' || d === 'ribbon_bond' || d === 'rf_launch') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_mmic_rf.jpg', caption: 'Optical Microscopy Plate (120X Oblique): GaAs MMIC Au Air-Bridges, Ribbon Bonds & 50 Ω Microstrip Launch' };
    }
    if (d === 'hybrid_chip_solder') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_passives.jpg', caption: 'Optical Microscopy Plate (40X Oblique): Hybrid MLCC / Chip Resistor / Tantalum Solder & Epoxy Fillets, Skew & Cracks' };
    }
    if (d === 'thickfilm_overglaze') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_thickfilm_overglaze_trim.jpg', caption: 'Optical Microscopy Plate (80X Brightfield): Hybrid Thick-Film Resistor Overglaze & Laser-Trim Kerf' };
    }
    if (d === 'hybrid_substrate') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_hybrid_thickfilm.jpg', caption: 'Optical Microscopy Plate (60X Brightfield): Hybrid Substrate Cracks, Vias & Thick/Thin Film' };
    }
    if (c && c.id === 'PC-73') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_endcap_weld_leaddress.jpg', caption: 'Optical Microscopy Plate (45X Oblique): MIL-STD-883 TM 2032 Passive Element End-Cap Weld & Lead-Dress' };
    }
    if (d === 'passive_leach' || d === 'inductor_winding') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_passive_elements.jpg', caption: 'Optical Microscopy Plate (60X): MIL-STD-883 TM 2032 MLCC Termination Leaching, Flex Cracks & Chip Inductor Windings' };
    }
    if (d === 'discrete_clip') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_discrete_clip_sbend.jpg', caption: 'Optical Microscopy Plate (40X Oblique): MIL-STD-750 Discrete S-Bend / C-Bend Copper Clip & Ribbon Attach' };
    }
    if (d === 'power_fet_wires') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_discrete_power.jpg', caption: 'Optical Microscopy Plate (50X Oblique): MIL-STD-750 Heavy-Al Source Wires, Copper Clip & Mesa Junction Moat' };
    }
    if (d === 'ball_size' || d === 'ball_placement') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_ball_bonds.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Thermosonic Gold Ball Bond Diameter & Bond Pad Placement' };
    }
    if (d === 'wedge_heel' || d === 'wedge_tail') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wedge_heel_tail.jpg', caption: 'Optical Microscopy Plate (200X Oblique): Ultrasonic Wedge Heel Cracks & Bond Tail Length Clearance' };
    }
    if (d === 'wedge_size') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wedge_bonds.jpg', caption: 'Optical Microscopy Plate (150X): Ultrasonic Wedge / Stitch Width & Length' };
    }
    if (d === 'wire_clearance' || d === 'hybrid_clearance') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_wire_routing.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Bond Wire Loop Profile, Adjacent Clearance & Die-Edge Arc' };
    }
    if (c && c.id === 'PC-67') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_substrate_header_braze.jpg', caption: 'Optical Microscopy Plate (30X Oblique): Hybrid Substrate-to-Header Braze / Epoxy & Gold Ground Strap' };
    }
    if (d === 'die_attach_fillet') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_die_attach.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Die Attach Fillet Coverage, Eutectic Wetting & Corner Voids' };
    }
    if (d === 'seal_ring') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_seal_ring_scratches.jpg', caption: 'Optical Microscopy Plate (45X Oblique): Package Seal Ring Cleanliness, Gold Plating & Radial Scratches' };
    }
    if (d === 'fod_conductive') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_fod_sealring.jpg', caption: 'Optical Microscopy Plate (40X Darkfield/Oblique): Cavity Conductive FOD & Solder/Au Balls' };
    }
    if (d === 'die_crack_chip') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_die_edge_crack_chip.jpg', caption: 'Optical Microscopy Plate (150X Brightfield): Die Cracks, Edge Chips & Active Metallization Margin' };
    }
    if (d === 'passivation_crack' || d === 'scribe_sliver') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_passivation_cracks.jpg', caption: 'Optical Microscopy Plate (150X Brightfield/Darkfield): Passivation Crazing, Die Edge Chips, Cracks & Scribe Slivers' };
    }
    if (d === 'met_scratch' || d === 'met_bridging') {
      return { usePhoto: true, src: PHOTO_BASE + 'precap_metallization.jpg', caption: 'Optical Microscopy Plate (200X Brightfield): Die Metallization Scratches & Adjacent Trace Bridging' };
    }
    return {
      usePhoto: false,
      src: PHOTO_BASE + 'precap_metallization.jpg',
      caption: 'High-Res Optical Microscopy Simulation (' + (c.mag || '100X') + ' · ' + (c.illum || 'Brightfield') + '): ' + c.title
    };
  }

  function buildRealisticMicroscopyCanvas(c) {
    var canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 320;
    canvas.className = 'precap-photo-plate precap-canvas-plate';
    canvas.setAttribute('aria-label', c.title + ' — Optical Microscopy Reference');
    var ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    var d = c.diagram || 'met_corrosion';
    var panels = [
      { state: 'accept', label: 'ACCEPTABLE', x: 0, accent: '#22c55e' },
      { state: 'marginal', label: 'MARGINAL', x: 364, accent: '#f59e0b' },
      { state: 'fail', label: 'FAILURE', x: 728, accent: '#ef4444' }
    ];

    ctx.fillStyle = '#0a0f1c';
    ctx.fillRect(0, 0, 1080, 320);

    function drawBrushedMetal(x, y, w, h, baseA, baseB) {
      var g = ctx.createLinearGradient(x, y, x + w, y + h);
      g.addColorStop(0, baseA);
      g.addColorStop(0.5, baseB);
      g.addColorStop(1, baseA);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      for (var yy = y + 3; yy < y + h; yy += 4) {
        ctx.beginPath();
        ctx.moveTo(x, yy);
        ctx.lineTo(x + w, yy);
        ctx.stroke();
      }
    }

    function drawGoldBall(cx, cy, r, plague) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      if (plague) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
        ctx.fillStyle = '#581c87';
        ctx.fill();
      }
      var rg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      rg.addColorStop(0, '#fef9c3');
      rg.addColorStop(0.35, '#facc15');
      rg.addColorStop(0.8, '#b45309');
      rg.addColorStop(1, '#713f12');
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(120,53,15,0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    panels.forEach(function (p) {
      var px = p.x;
      var pw = 352;
      var ph = 320;
      var isA = p.state === 'accept';
      var isM = p.state === 'marginal';
      var isF = p.state === 'fail';

      ctx.save();
      ctx.beginPath();
      ctx.rect(px, 0, pw, ph);
      ctx.clip();

      // Silicon / ceramic / gold substrate base
      var isCeramic = /epoxy|crescent|lid|rf|thinfilm|laser|diode|fillet|die_tilt|eutectic/.test(d);
      var isDarkfield = /fod|optical|ndbp|mosfet|poly|oxide/.test(d);
      var bg = ctx.createRadialGradient(px + pw / 2, 175, 20, px + pw / 2, 175, 220);
      if (isCeramic) {
        bg.addColorStop(0, '#ece6da');
        bg.addColorStop(1, '#c8bfa9');
      } else if (isDarkfield) {
        bg.addColorStop(0, '#1e293b');
        bg.addColorStop(1, '#090d16');
      } else {
        bg.addColorStop(0, '#2e3c6e');
        bg.addColorStop(0.6, '#1e284d');
        bg.addColorStop(1, '#111827');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(px, 34, pw, ph - 34);

      // Scene-specific photorealistic optical rendering
      if (d === 'ball_golfclub' || d === 'ball_plague_lift' || d === 'bond_over_probe' || d === 'tool_wear') {
        drawBrushedMetal(px + 66, 72, 220, 196, '#d1d5db', '#f3f4f6');
        ctx.strokeStyle = '#0f766e';
        ctx.lineWidth = 6;
        ctx.strokeRect(px + 66, 72, 220, 196);
        if (d === 'bond_over_probe') {
          ctx.fillStyle = isF ? '#1e293b' : '#9ca3af';
          ctx.fillRect(px + 96, 152, isA ? 26 : (isM ? 44 : 74), 22);
        }
        var bx = px + (isF && d === 'bond_over_probe' ? 148 : 176);
        drawGoldBall(bx, 170, 44, d === 'ball_plague_lift' && isF);
        var wx = (d === 'ball_golfclub' && isF) ? bx + 32 : ((d === 'ball_golfclub' && isM) ? bx + 12 : bx);
        ctx.beginPath();
        ctx.moveTo(wx, 170);
        ctx.quadraticCurveTo(wx + 40, 110, px + pw, 72);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.stroke();
        if (d === 'tool_wear' && isF) {
          ctx.beginPath();
          ctx.arc(bx + 10, 170, 22, 0, Math.PI * 2);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      } else if (d === 'met_corrosion' || d === 'met_lifting' || d === 'step_coverage' || d === 'multilayer_via') {
        drawBrushedMetal(px + 30, 108, 292, 54, '#cbd5e1', '#f8fafc');
        drawBrushedMetal(px + 30, 194, 292, 54, '#cbd5e1', '#f8fafc');
        if (d === 'met_corrosion' && !isA) {
          ctx.fillStyle = isF ? 'rgba(248,250,252,0.88)' : 'rgba(245,158,11,0.35)';
          ctx.beginPath();
          ctx.arc(px + 176, 135, isF ? 28 : 16, 0, Math.PI * 2);
          ctx.fill();
          if (isF) {
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.arc(px + 176, 135, 10, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (d === 'met_lifting' && isF) {
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.moveTo(px + 120, 108);
          ctx.quadraticCurveTo(px + 176, 60, px + 230, 108);
          ctx.fill();
        } else if (d === 'multilayer_via') {
          [116, 176, 236].forEach(function (vx, idx) {
            ctx.beginPath();
            ctx.arc(px + vx, 135, 14, 0, Math.PI * 2);
            ctx.fillStyle = (isF && idx === 1) ? '#0f172a' : '#64748b';
            ctx.fill();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.stroke();
          });
        }
      } else if (d === 'pad_window' || d === 'probe_damage' || d === 'oxide_junction' || d === 'poly_gate') {
        drawBrushedMetal(px + 68, 76, 216, 192, '#d1d5db', '#f3f4f6');
        var winShift = (d === 'pad_window' && isF) ? 38 : ((d === 'pad_window' && isM) ? 16 : 0);
        ctx.strokeStyle = '#0d9488';
        ctx.lineWidth = 10;
        ctx.strokeRect(px + 78 + winShift, 86, 196 - winShift, 172);
        if (d === 'probe_damage' || d === 'pad_window') {
          ctx.fillStyle = isF ? '#0f172a' : '#6b7280';
          ctx.beginPath();
          ctx.ellipse(px + 176, 170, isA ? 16 : (isM ? 28 : 48), isA ? 8 : 14, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (d === 'poly_gate' && isF) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(px + 162, 150, 28, 44);
        }
      } else if (d === 'thinfilm_resistor' || d === 'laser_trim' || d === 'mos_capacitor') {
        drawBrushedMetal(px + 34, 96, 56, 152, '#facc15', '#fef08a');
        drawBrushedMetal(px + 262, 96, 56, 152, '#facc15', '#fef08a');
        ctx.fillStyle = '#115e59';
        ctx.fillRect(px + 90, 96, 172, 152);
        if (d === 'laser_trim') {
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 12;
          ctx.beginPath();
          ctx.moveTo(px + 160, 248);
          ctx.lineTo(px + 160, 156);
          ctx.lineTo(px + 216, 156);
          ctx.stroke();
          if (isF) {
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(px + 216, 156);
            ctx.lineTo(px + 248, 120);
            ctx.stroke();
          }
        } else if (isF) {
          ctx.beginPath();
          ctx.arc(px + 176, 170, 22, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
        }
      } else if (d === 'fillet_height' || d === 'die_tilt' || d === 'eutectic_dewet' || d === 'flipchip_underfill' || d === 'epoxy_stringer') {
        drawBrushedMetal(px + 28, 226, 296, 26, '#ca8a04', '#facc15');
        ctx.save();
        if (d === 'die_tilt' && isF) {
          ctx.translate(px + 176, 195);
          ctx.rotate(-0.18);
          ctx.translate(-(px + 176), -195);
        }
        drawBrushedMetal(px + 86, 146, 180, 74, '#334155', '#64748b');
        ctx.restore();
        ctx.fillStyle = (d === 'eutectic_dewet' && isF) ? '#64748b' : '#cbd5e1';
        var climb = (d === 'fillet_height' && isF) ? 138 : 186;
        ctx.beginPath();
        ctx.moveTo(px + 54, 226);
        ctx.quadraticCurveTo(px + 78, climb, px + 86, climb);
        ctx.lineTo(px + 86, 226);
        ctx.fill();
        if (d === 'epoxy_stringer' && isF) {
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(px + 266, 210);
          ctx.lineTo(px + 322, 165);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px + 322, 195, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#cbd5e1';
          ctx.fill();
        }
      } else if (d === 'wire_crossing' || d === 'wire_nick_sag' || d === 'wire_rebond' || d === 'ndbp_hook' || d === 'crescent_post') {
        drawBrushedMetal(px + 34, 96, 72, 160, '#cbd5e1', '#e2e8f0');
        drawBrushedMetal(px + 250, 96, 68, 160, '#ca8a04', '#facc15');
        if (d === 'wire_crossing' && isF) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(px + 72, 126); ctx.lineTo(px + 280, 214); ctx.stroke();
          ctx.strokeStyle = '#ef4444';
          ctx.beginPath(); ctx.moveTo(px + 72, 214); ctx.lineTo(px + 280, 126); ctx.stroke();
        } else {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(px + 72, 136);
          ctx.quadraticCurveTo(px + 176, 98, px + 280, 136);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px + 72, 206);
          if ((d === 'wire_nick_sag' || d === 'ndbp_hook') && isF) {
            ctx.lineTo(px + 168, 240);
            ctx.lineTo(px + 188, 192);
            ctx.lineTo(px + 280, 206);
          } else {
            ctx.quadraticCurveTo(px + 176, 174, px + 280, 206);
          }
          ctx.stroke();
          if (d === 'wire_rebond' && isF) {
            drawGoldBall(px + 72, 206, 16, false);
            drawGoldBall(px + 78, 202, 14, false);
          }
        }
      } else if (d === 'glass_seal' || d === 'cavity_plating' || d === 'lid_preform' || d === 'fod_nonconductive') {
        drawBrushedMetal(px + 36, 70, 280, 200, '#b45309', '#facc15');
        if (d === 'glass_seal') {
          ctx.beginPath();
          ctx.arc(px + 176, 170, 56, 0, Math.PI * 2);
          ctx.fillStyle = '#0369a1';
          ctx.fill();
          drawGoldBall(px + 176, 170, 18, false);
          if (isF) {
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(px + 194, 170); ctx.lineTo(px + 232, 170); ctx.stroke();
          }
        } else if (d === 'fod_nonconductive' && isF) {
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(px + 110, 110); ctx.quadraticCurveTo(px + 176, 190, px + 245, 140); ctx.stroke();
        } else if (isF) {
          ctx.fillStyle = '#0f172a';
          ctx.beginPath(); ctx.arc(px + 176, 170, 24, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        // ESD setup, reticle, Pin-1, optical aperture, discrete mesa, stacked die, final signoff
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px + 176, 170, 74, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px + 102, 170); ctx.lineTo(px + 250, 170);
        ctx.moveTo(px + 176, 96); ctx.lineTo(px + 176, 244);
        ctx.stroke();
        ctx.fillStyle = p.accent;
        ctx.font = 'bold 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isA ? 'PASS / VERIFIED' : (isM ? 'WATCH / MRB' : 'REJECT / HOLD'), px + 176, 276);
      }

      // Header bar + calibrated scale bar
      ctx.fillStyle = 'rgba(15,23,42,0.88)';
      ctx.fillRect(px, 0, pw, 34);
      ctx.fillStyle = p.accent;
      ctx.fillRect(px, 31, pw, 3);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, px + pw / 2, 22);

      // Microscope scale bar
      ctx.fillStyle = 'rgba(15,23,42,0.78)';
      ctx.fillRect(px + pw - 84, ph - 26, 74, 18);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px + pw - 74, ph - 12, 54, 2);
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText('50 µm', px + pw - 47, ph - 16);

      ctx.restore();
    });

    return canvas;
  }

  function openPrecapLightbox(src, title) {
    var existing = document.getElementById('precapLightbox');
    if (existing) existing.parentNode.removeChild(existing);
    var overlay = el('div', 'precap-lightbox');
    overlay.id = 'precapLightbox';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    var inner = el('div', 'precap-lightbox-inner');
    var topBar = el('div', 'precap-lightbox-head');
    topBar.appendChild(el('strong', null, title));
    var closeBtn = el('button', 'precap-lightbox-close', '× Close (Esc)');
    closeBtn.type = 'button';
    function close() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
    topBar.appendChild(closeBtn);
    inner.appendChild(topBar);
    var img = document.createElement('img');
    img.src = src;
    img.alt = title;
    img.className = 'precap-lightbox-img';
    inner.appendChild(img);
    overlay.appendChild(inner);
    document.body.appendChild(overlay);
  }

  function renderPrecapModule() {
    var root = document.getElementById('precapModuleRoot');
    if (!root) return;

    var profile = getProfileMeta(state.profileId);
    var summary = computeChecklistSummary(state.profileId, state.dispositions);
    var visible = getCriteriaForProfile(state.profileId, state.stageId, state.statusFilter, state.query, state.dispositions, state.commodityId);

    var profileSelectEl = document.getElementById('precapProfileSelect');
    if (profileSelectEl && profileSelectEl.value !== state.profileId) {
      profileSelectEl.value = state.profileId;
    }

    var profileNav = document.getElementById('precapProfileNav');
    if (profileNav) {
      profileNav.textContent = '';
      [ALL_PROFILES_META].concat(PRECAP_PROFILES).forEach(function (pm) {
        var count = getCriteriaForProfile(pm.id, 'all', 'all', '', state.dispositions).length;
        var pb = el('button', 'precap-stage-btn' + (state.profileId === pm.id ? ' is-active' : ''), pm.shortLabel + ' (' + count + ')');
        pb.type = 'button';
        pb.setAttribute('data-profile', pm.id);
        pb.setAttribute('aria-pressed', state.profileId === pm.id ? 'true' : 'false');
        pb.addEventListener('click', function () {
          state.profileId = pm.id;
          state.stageId = 'all';
          renderPrecapModule();
        });
        profileNav.appendChild(pb);
      });
    }

    // Update KPI strip
    var kpiTotal = document.getElementById('precapKpiTotal');
    var kpiPass = document.getElementById('precapKpiPass');
    var kpiMarg = document.getElementById('precapKpiMarginal');
    var kpiFail = document.getElementById('precapKpiFail');
    var kpiPct = document.getElementById('precapKpiPct');
    var kpiDisp = document.getElementById('precapKpiDisposition');
    if (kpiTotal) kpiTotal.textContent = String(summary.counts.total);
    if (kpiPass) kpiPass.textContent = String(summary.counts.pass);
    if (kpiMarg) kpiMarg.textContent = String(summary.counts.marginal);
    if (kpiFail) kpiFail.textContent = String(summary.counts.fail);
    if (kpiPct) kpiPct.textContent = summary.pct + '%';
    if (kpiDisp) {
      kpiDisp.textContent = summary.lotStatus;
      kpiDisp.className = 'precap-disp-badge ' + (
        summary.counts.fail > 0 ? 'is-fail' :
        (summary.counts.marginal > 0 && summary.counts.pending === 0 ? 'is-marginal' :
        (summary.counts.pending === 0 && summary.counts.total > 0 ? 'is-pass' : 'is-pending'))
      );
    }

    var banner = document.getElementById('precapProfileBanner');
    if (banner) {
      banner.textContent = '';
      banner.appendChild(el('strong', null, profile.spec + ' — ' + profile.tier + ': '));
      banner.appendChild(document.createTextNode(profile.summary));
    }

    // Update stage pills
    var stageNav = document.getElementById('precapStageNav');
    if (stageNav) {
      stageNav.textContent = '';
      var allBtn = el('button', 'precap-stage-btn' + (state.stageId === 'all' ? ' is-active' : ''), 'All Stages (' + summary.counts.total + ')');
      allBtn.type = 'button';
      allBtn.addEventListener('click', function () { state.stageId = 'all'; renderPrecapModule(); });
      stageNav.appendChild(allBtn);

      PRECAP_STAGES.forEach(function (st) {
        var stItems = getCriteriaForProfile(state.profileId, st.id, 'all', '', state.dispositions);
        if (!stItems.length) return;
        var stDone = stItems.filter(function (c) { return (state.dispositions[c.id] || 'pending') !== 'pending'; }).length;
        var b = el('button', 'precap-stage-btn' + (state.stageId === st.id ? ' is-active' : ''), st.shortTitle + ' (' + stDone + '/' + stItems.length + ')');
        b.type = 'button';
        b.addEventListener('click', function () { state.stageId = st.id; renderPrecapModule(); });
        stageNav.appendChild(b);
      });
    }

    // Update commodity filter pills
    var commNav = document.getElementById('precapCommodityNav');
    if (commNav) {
      commNav.textContent = '';
      PRECAP_COMMODITIES.forEach(function (cm) {
        var cmItems = getCriteriaForProfile(state.profileId, 'all', 'all', '', state.dispositions, cm.id);
        if (cm.id !== 'all' && !cmItems.length) return;
        var cb = el('button', 'precap-stage-btn' + (state.commodityId === cm.id ? ' is-active' : ''), cm.label + ' (' + cmItems.length + ')');
        cb.type = 'button';
        cb.setAttribute('data-commodity', cm.id);
        cb.setAttribute('aria-pressed', state.commodityId === cm.id ? 'true' : 'false');
        cb.addEventListener('click', function () { state.commodityId = cm.id; renderPrecapModule(); });
        commNav.appendChild(cb);
      });
    }

    // Render criteria cards
    var listWrap = document.getElementById('precapCriteriaList');
    if (!listWrap) return;
    listWrap.textContent = '';

    if (!visible.length) {
      listWrap.appendChild(el('p', 'precap-empty', 'No pre-cap inspection criteria match the current stage, status, or keyword filter.'));
      return;
    }

    visible.forEach(function (c) {
      var st = state.dispositions[c.id] || 'pending';
      var card = el('article', 'precap-card is-' + st);
      card.setAttribute('data-criterion-id', c.id);

      var head = el('div', 'precap-card-head');
      var titleGroup = el('div', 'precap-card-title-group');
      var metaRow = el('div', 'precap-card-meta');
      metaRow.appendChild(el('span', 'precap-id-badge', c.id));
      metaRow.appendChild(el('span', 'precap-ref-badge', c.ref));
      metaRow.appendChild(el('span', 'precap-mag-badge', c.mag + ' · ' + c.illum));
      titleGroup.appendChild(metaRow);
      titleGroup.appendChild(el('h3', 'precap-card-title', c.title));
      head.appendChild(titleGroup);

      var dispGroup = el('div', 'precap-disp-actions');
      [
        { key: 'pass', label: '✓ Accept' },
        { key: 'marginal', label: '⚠ Marginal' },
        { key: 'fail', label: '✕ Fail' }
      ].forEach(function (opt) {
        var btn = el('button', 'precap-disp-btn is-' + opt.key + (st === opt.key ? ' is-selected' : ''), opt.label);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', st === opt.key ? 'true' : 'false');
        btn.addEventListener('click', function () {
          state.dispositions[c.id] = (state.dispositions[c.id] === opt.key) ? 'pending' : opt.key;
          renderPrecapModule();
        });
        dispGroup.appendChild(btn);
      });
      head.appendChild(dispGroup);
      card.appendChild(head);

      // Photorealistic Optical Microscopy Plate + Quantitative Callout Schematic
      var vizWrap = el('div', 'precap-visual-wrap');
      var photoMeta = getPhotoForCriterion(c);
      if (photoMeta.usePhoto) {
        var photoImg = document.createElement('img');
        photoImg.className = 'precap-photo-plate';
        photoImg.src = photoMeta.src;
        photoImg.alt = c.title + ' — Optical Microscopy Reference (Acceptable / Marginal / Failure)';
        photoImg.loading = 'lazy';
        photoImg.title = 'Click to enlarge optical microscopy plate';
        photoImg.addEventListener('click', function () {
          openPrecapLightbox(photoMeta.src, c.id + ': ' + c.title);
        });
        vizWrap.appendChild(photoImg);
      } else {
        var canvasEl = buildRealisticMicroscopyCanvas(c);
        canvasEl.title = 'Click to enlarge optical microscopy plate';
        canvasEl.addEventListener('click', function () {
          openPrecapLightbox(canvasEl.toDataURL('image/png'), c.id + ': ' + c.title);
        });
        vizWrap.appendChild(canvasEl);
      }

      var caption = el('div', 'precap-photo-caption', photoMeta.caption + ' · Click image to zoom');
      vizWrap.appendChild(caption);

      var schemDetails = el('details', 'precap-schematic-details');
      schemDetails.appendChild(el('summary', null, 'View Quantitative MIL-STD Dimension Callout Schematic'));
      schemDetails.appendChild(buildCriterionVisualSvg(c));
      vizWrap.appendChild(schemDetails);
      card.appendChild(vizWrap);

      // Quantitative thresholds & inspector technique
      var details = el('div', 'precap-details-grid');
      var techBox = el('div', 'precap-detail-box');
      techBox.appendChild(el('strong', null, 'What to Look For (Inspector Technique): '));
      techBox.appendChild(document.createTextNode(c.lookFor));
      details.appendChild(techBox);

      var threshBox = el('div', 'precap-detail-box');
      threshBox.appendChild(el('strong', null, 'Cond A / Space Limit: '));
      threshBox.appendChild(document.createTextNode(c.condA + ' '));
      threshBox.appendChild(el('strong', null, 'Cond B / Mil Limit: '));
      threshBox.appendChild(document.createTextNode(c.condB));
      details.appendChild(threshBox);
      card.appendChild(details);

      // 3-column Accept / Marginal / Fail text rubric
      var rubric = el('div', 'precap-rubric-grid');
      [
        { cls: 'is-accept', label: 'Acceptable', text: c.acceptText },
        { cls: 'is-marginal', label: 'Marginal / Watch', text: c.marginalText },
        { cls: 'is-fail', label: 'Failure / Reject', text: c.failText }
      ].forEach(function (r) {
        var box = el('div', 'precap-rubric-box ' + r.cls);
        box.appendChild(el('span', 'precap-rubric-label', r.label));
        box.appendChild(el('p', null, r.text));
        rubric.appendChild(box);
      });
      card.appendChild(rubric);

      // Inspector note input
      var noteRow = el('div', 'precap-note-row');
      var noteInput = el('input', 'precap-note-input');
      noteInput.type = 'text';
      noteInput.placeholder = 'Optional inspector note / S/N / defect measurement for ' + c.id + '…';
      noteInput.value = state.notes[c.id] || '';
      noteInput.addEventListener('input', function () {
        state.notes[c.id] = noteInput.value;
        savePrecapDraft();
      });
      noteRow.appendChild(noteInput);
      card.appendChild(noteRow);

      listWrap.appendChild(card);
    });
    savePrecapDraft();
  }

  function initPrecapInspector() {
    if (state.initialized) {
      renderPrecapModule();
      return;
    }
    state.initialized = true;

    var draft = loadPrecapDraft();
    if (draft) {
      if (draft.profileId) state.profileId = draft.profileId;
      if (draft.activeStage) state.stageId = draft.activeStage;
      if (draft.activeCommodity) state.commodityId = draft.activeCommodity;
      if (draft.activeStatus) state.statusFilter = draft.activeStatus;
      if (typeof draft.query === 'string') state.query = draft.query;
      if (draft.dispositions && typeof draft.dispositions === 'object') state.dispositions = draft.dispositions;
      if (draft.notes && typeof draft.notes === 'object') state.notes = draft.notes;
      if (typeof draft.lotId === 'string') state.lotId = draft.lotId;
      if (typeof draft.inspector === 'string') state.inspector = draft.inspector;
      if (Number.isFinite(Number(draft.wireMil))) state.wireMil = Number(draft.wireMil);
    }

    var profileSelect = document.getElementById('precapProfileSelect');
    if (profileSelect) {
      profileSelect.textContent = '';
      [ALL_PROFILES_META].concat(PRECAP_PROFILES).forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.label;
        profileSelect.appendChild(opt);
      });
      profileSelect.value = state.profileId;
      profileSelect.addEventListener('change', function () {
        state.profileId = profileSelect.value;
        state.stageId = 'all';
        renderPrecapModule();
      });
    }

    var statusSelect = document.getElementById('precapStatusFilter');
    if (statusSelect) {
      statusSelect.value = state.statusFilter;
      statusSelect.addEventListener('change', function () {
        state.statusFilter = statusSelect.value;
        renderPrecapModule();
      });
    }

    var searchInput = document.getElementById('precapSearchInput');
    if (searchInput) {
      searchInput.value = state.query;
      searchInput.addEventListener('input', function () {
        state.query = searchInput.value;
        renderPrecapModule();
      });
    }

    var lotInput = document.getElementById('precapLotInput');
    if (lotInput) {
      lotInput.value = state.lotId;
      lotInput.addEventListener('input', function () {
        state.lotId = lotInput.value;
        savePrecapDraft();
      });
    }
    var inspInput = document.getElementById('precapInspectorInput');
    if (inspInput) {
      inspInput.value = state.inspector;
      inspInput.addEventListener('input', function () {
        state.inspector = inspInput.value;
        savePrecapDraft();
      });
    }

    var markStageBtn = document.getElementById('precapMarkStagePassBtn');
    if (markStageBtn) {
      markStageBtn.addEventListener('click', function () {
        var visible = getCriteriaForProfile(state.profileId, state.stageId, 'all', state.query, state.dispositions);
        visible.forEach(function (c) {
          if (!state.dispositions[c.id] || state.dispositions[c.id] === 'pending') {
            state.dispositions[c.id] = 'pass';
          }
        });
        renderPrecapModule();
      });
    }

    var resetBtn = document.getElementById('precapResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.suppressDraftSave = true;
        try {
          state.profileId = 'all';
          state.stageId = 'all';
          state.commodityId = 'all';
          state.statusFilter = 'all';
          state.query = '';
          state.dispositions = {};
          state.notes = {};
          state.lotId = '';
          state.inspector = '';
          state.wireMil = 1.0;
          var profEl = document.getElementById('precapProfileSelect');
          var statEl = document.getElementById('precapStatusFilter');
          var lotEl = document.getElementById('precapLotInput');
          var inspEl = document.getElementById('precapInspectorInput');
          var qEl = document.getElementById('precapSearchInput');
          var wireEl = document.getElementById('precapWireDiamSelect');
          if (profEl) profEl.value = 'all';
          if (statEl) statEl.value = 'all';
          if (lotEl) lotEl.value = '';
          if (inspEl) inspEl.value = '';
          if (qEl) qEl.value = '';
          if (wireEl) wireEl.value = '1.0';
          clearPrecapDraft();
          renderPrecapModule();
        } finally {
          state.suppressDraftSave = false;
        }
      });
    }

    var copyMdBtn = document.getElementById('precapCopyMdBtn');
    if (copyMdBtn) {
      copyMdBtn.addEventListener('click', function () {
        var md = exportPrecapReportMarkdown(state.profileId, state.dispositions, state.notes, {
          lotId: state.lotId,
          inspector: state.inspector
        });
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(md);
        }
        copyMdBtn.textContent = 'Copied MD ✓';
        setTimeout(function () { copyMdBtn.textContent = 'Copy Report (MD)'; }, 1800);
      });
    }

    var exportCsvBtn = document.getElementById('precapExportCsvBtn');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', function () {
        var csv = exportPrecapCsv(state.profileId, state.dispositions, state.notes);
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'precap-visual-checklist-' + state.profileId + '.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }

    var wireSel = document.getElementById('precapWireDiamSelect');
    if (wireSel) {
      if (state.wireMil) wireSel.value = String(state.wireMil);
      wireSel.addEventListener('change', function () {
        state.wireMil = parseFloat(wireSel.value) || 1.0;
        renderWireThresholds(state.wireMil);
        savePrecapDraft();
      });
      renderWireThresholds(parseFloat(wireSel.value) || 1.0);
    }

    renderPrecapModule();
  }

  function computeWireThresholds(wireMil) {
    var d = Math.max(0.5, Number(wireMil) || 1.0);
    function fmt(mult) {
      var m = d * mult;
      return m.toFixed(2) + ' mil (' + (m * 25.4).toFixed(1) + ' µm)';
    }
    return {
      wireMil: d,
      wireUm: +(d * 25.4).toFixed(1),
      ballCondA: fmt(2.0) + ' – ' + fmt(5.0),
      ballCondB: fmt(2.0) + ' – ' + fmt(6.0),
      wedgeWidth: fmt(1.2) + ' – ' + fmt(3.0),
      wedgeLength: fmt(1.5) + ' – ' + fmt(6.0),
      tailCondA: '≤ ' + fmt(2.0),
      tailCondB: '≤ ' + fmt(3.0),
      clearCondA: '≥ ' + fmt(2.0),
      clearCondB: '≥ ' + fmt(1.0),
      fodCondA: 'Reject ≥ 0.50 mil (12.7 µm)',
      fodCondB: 'Reject ≥ 1.00 mil (25.4 µm)'
    };
  }

  function renderWireThresholds(wireMil) {
    var out = document.getElementById('precapWireCalcOut');
    if (!out) return;
    var t = computeWireThresholds(wireMil);
    out.textContent = '';
    [
      ['Wire Ø', t.wireMil.toFixed(2) + ' mil (' + t.wireUm + ' µm)'],
      ['Ball Ø (Cond A)', t.ballCondA],
      ['Ball Ø (Cond B)', t.ballCondB],
      ['Wedge Width', t.wedgeWidth],
      ['Tail Max (A / B)', t.tailCondA + ' / ' + t.tailCondB],
      ['Wire Clear (A / B)', t.clearCondA + ' / ' + t.clearCondB],
      ['Conductive FOD (A / B)', t.fodCondA + ' / ' + t.fodCondB]
    ].forEach(function (pair) {
      var pill = el('div', 'precap-wire-pill');
      pill.appendChild(el('span', null, pair[0]));
      pill.appendChild(el('strong', null, pair[1]));
      out.appendChild(pill);
    });
  }

  var PRECAP_RULEBOOK = [
    {
      title: '1. Magnification, Illumination & Inspection Sequence (TM 2010 §3.1 / TM 2017 §3.1)',
      rows: [
        ['High-Power Die Scan', '100X–200X (Cond A/K) · 75X–150X (Cond B/H)', 'Brightfield + Darkfield/DIC', '100% scan of metallization, contacts, diffusion, poly, passivation, laser trims, and bond pads BEFORE low-power assembly scan.'],
        ['Low-Power Assembly Scan', '30X–60X', 'Oblique + Brightfield + Darkfield', '100% scan of die attach fillet, epoxy bleedout, wire loops, clearances, cavity floor, seal ring, and FOD.'],
        ['Ocular Reticle Calibration', 'Calibrated 0.1 mil (2.5 µm) / 0.5 mil scale', 'Stage Micrometer', 'Verify reticle scale factor against NIST-traceable stage micrometer at shift start and objective change.']
      ]
    },
    {
      title: '2. Rebond, Rework & Repair Authorization Matrix',
      rows: [
        ['Die-Side Rebonding', 'Cond A / Class K: PROHIBITED on die', 'Cond B / Class H: Max 1 on clean pad', 'Never bond over a lifted-ball crater or existing ball; Cond B requires >=50% undisturbed pad & traveler log.'],
        ['Post-Side Rebonding', 'Cond A / Class K: Max 1 on clean post area', 'Cond B / Class H: Max 1–2 on clean post', 'Never bond on top of existing stitch/crescent; maintain >=75% (A) / >=50% (B) on post plating.'],
        ['FOD Blow-Off / Clean', 'Ionized dry N2 (<=20–30 psi)', 'Approved solvent wash ONLY pre-wire', 'After N2 blow-off, re-inspect 100% of wires and cavity for shifted loops or re-deposited FOD.']
      ]
    },
    {
      title: '3. Cross-Referenced Pre-Cap & Post-Seal MIL-STD Methods',
      rows: [
        ['TM 2011 / TM 2023', 'Bond Pull (Destructive / NDBP)', 'TM 2019', 'Die Shear Strength (witness coupon / QCI)'],
        ['TM 2012', 'Radiography (X-Ray voiding <=25–50%)', 'TM 2020', 'PIND (Particle Impact Noise Detection — 100% Class S/K)'],
        ['TM 1014', 'Hermetic Seal (Fine He + Gross Leak)', 'TM 1018', 'Internal Water-Vapor Content (RGA <=5000 ppmv H2O)']
      ]
    }
  ];

  function renderPrecapRulebook() {
    var host = document.getElementById('precapRulebook');
    if (!host) return;
    host.textContent = '';
    PRECAP_RULEBOOK.forEach(function (sec) {
      var box = el('div', 'precap-rule-section');
      box.appendChild(el('h4', 'precap-rule-title', sec.title));
      var tbl = document.createElement('table');
      tbl.className = 'cheat-sheet-table precap-rule-table';
      var tbody = document.createElement('tbody');
      sec.rows.forEach(function (r) {
        var tr = document.createElement('tr');
        r.forEach(function (cell, idx) {
          var td = document.createElement(idx === 0 ? 'th' : 'td');
          td.textContent = cell;
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      box.appendChild(tbl);
      host.appendChild(box);
    });
  }

  var _origInit = initPrecapInspector;
  initPrecapInspector = function () {
    _origInit();
    renderPrecapRulebook();
  };

  return {
    PRECAP_PROFILES: PRECAP_PROFILES,
    PRECAP_STAGES: PRECAP_STAGES,
    PRECAP_CRITERIA: PRECAP_CRITERIA,
    PRECAP_RULEBOOK: PRECAP_RULEBOOK,
    getCriteriaForProfile: getCriteriaForProfile,
    computeChecklistSummary: computeChecklistSummary,
    computeWireThresholds: computeWireThresholds,
    getPhotoForCriterion: getPhotoForCriterion,
    exportPrecapReportMarkdown: exportPrecapReportMarkdown,
    exportPrecapCsv: exportPrecapCsv,
    buildCriterionVisualSvg: buildCriterionVisualSvg,
    getDossierSnapshot: getDossierSnapshot,
    initPrecapInspector: initPrecapInspector
  };
}));
