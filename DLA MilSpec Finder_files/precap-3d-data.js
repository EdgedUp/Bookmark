/*
 * DLA MilSpec Finder — Live 3D Pre-Cap Microscope Simulator Data & Evaluator
 * 4 Cavity Commodities (Monolithic IC, Hybrid/MCM, Quartz Oscillator, Discrete Power MOSFET),
 * 22 MIL-STD-883/750/55310 defects, shared exact 3D bond-pair geometry, endless generator & scoring.
 * Offline UMD-lite module; zero innerHTML/outerHTML/insertAdjacentHTML.
 */
(function (factory) {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Precap3dData = api;
  }
}(function (root) {
  'use strict';

  var STORAGE_KEY = 'dla_precap_3d_v1';

  var COMMODITIES = [
    {
      id: 'monolithic',
      name: 'Monolithic Microcircuit (CerFlatpack / LCC)',
      shortName: 'Monolithic IC',
      icon: '🔲',
      specSpace: 'MIL-STD-883 TM 2010 Cond A (QML-V)',
      specMil: 'MIL-STD-883 TM 2010 Cond B (QML-Q)',
      cavitySize: { w: 224, h: 224, depth: 28 },
      wireCount: 16,
      desc: '16-pad silicon ASIC die in a stepped alumina ceramic cavity with gold leadframe fingers & Au ball bonds.'
    },
    {
      id: 'hybrid',
      name: 'Hybrid / Multichip Module (MCM)',
      shortName: 'Hybrid / MCM',
      icon: '🧩',
      specSpace: 'MIL-STD-883 TM 2017 Class K (MIL-PRF-38534)',
      specMil: 'MIL-STD-883 TM 2017 Class H (MIL-PRF-38534)',
      cavitySize: { w: 276, h: 216, depth: 32 },
      wireCount: 14,
      desc: '96% Alumina substrate with dual active dice, gold thick-film traces, glass feedthroughs, MLCC & laser-trimmed resistor.'
    },
    {
      id: 'oscillator',
      name: 'Quartz Crystal Oscillator (Hermetic Cavity)',
      shortName: 'Quartz Oscillator',
      icon: '💎',
      specSpace: 'MIL-PRF-55310 / TM 2010 & 2017 Class S',
      specMil: 'MIL-PRF-55310 / TM 2010 & 2017 Class B',
      cavitySize: { w: 244, h: 196, depth: 34 },
      wireCount: 8,
      desc: 'Oscillator IC die + gold shelf pads + suspended AT-cut quartz blank with keyhole electrode on dual spring clips.'
    },
    {
      id: 'discrete',
      name: 'Discrete Power MOSFET (TO-254 / SMD-1)',
      shortName: 'Discrete MOSFET',
      icon: '⚡',
      specSpace: 'MIL-STD-750 TM 2069 / 2072 JANS',
      specMil: 'MIL-STD-750 TM 2069 / 2072 JANTXV',
      cavitySize: { w: 234, h: 214, depth: 32 },
      wireCount: 7,
      desc: 'Cu-Mo heat spreader tab with vertical power MOSFET die, gate bus, eutectic fillet & heavy Al wedge bonds on glass posts.'
    }
  ];

  var HYBRID_CONFIGS = [
    {
      id: 'dual_asic_mcm',
      name: 'Dual-ASIC Mixed-Signal MCM',
      shortName: 'Dual-ASIC MCM',
      desc: '96% Alumina · Sn-Pb Solder & Ag-Epoxy Passives'
    },
    {
      id: 'power_dc_dc',
      name: 'Space DC-DC Power Converter',
      shortName: 'DC-DC Power Converter',
      desc: 'AlN Ceramic · Power MOSFET · Toroid Inductor · Bulk MLCCs'
    },
    {
      id: 'rf_microwave_ltcc',
      name: 'RF / Microwave GaAs MMIC',
      shortName: 'RF / GaAs MMIC',
      desc: 'Thin-Film Alumina · 50Ω Microstrip · GaAs Dice · Ag-Epoxy Bypass'
    },
    {
      id: 'quad_sensor_afe',
      name: 'Quad Analog Front-End (AFE)',
      shortName: 'Quad Sensor AFE',
      desc: '4-Die Precision Array · 3× Laser-Trimmed Resistors · Solder MLCCs'
    }
  ];

  function getHybridConfigById(id) {
    for (var i = 0; i < HYBRID_CONFIGS.length; i += 1) {
      if (HYBRID_CONFIGS[i].id === id) return HYBRID_CONFIGS[i];
    }
    return HYBRID_CONFIGS[0];
  }

  var DEFECT_CATALOG = [
    // Wire Bonding (5)
    {
      id: 'ball_oversquash',
      name: 'Over-Squashed Au Ball Bond (>5× Dia)',
      shortName: 'Ball Over-Squash >5×',
      icon: '🟡',
      visualCue: 'Flattened gold ball pancake >5× wire dia risking SiO₂ pad cratering',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2010 §3.3.2',
      threshold: 'Au ball diameter must be 2.0×–5.0× wire dia (Cond A) / 2.0×–6.0× (Cond B).',
      physics: 'Excessive ultrasonic power/force crushes the ball >5× and risks cratering the SiO₂ dielectric beneath the Al bond pad.',
      idealMag: 100, idealTilt: 22, pinRadius: 24
    },
    {
      id: 'ball_offpad',
      name: 'Off-Pad Au Ball Placement (<75% / <50% on Pad)',
      shortName: 'Off-Pad Ball',
      icon: '🟡',
      visualCue: 'Gold ball shifted off Al pad edge onto glassivation / metal',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2010 §3.3.2',
      threshold: 'Cond A (Space): ≥75% of ball area on pad; Cond B (Mil): ≥50% on pad.',
      physics: 'Off-pad ball overhangs onto passivation or adjacent metal, reducing weld area and risking pad-edge shorting.',
      idealMag: 100, idealTilt: 18, pinRadius: 24
    },
    {
      id: 'wedge_heel_crack',
      name: 'Wedge Heel Tear / Over-Deformation (>25%)',
      shortName: 'Wedge Heel Tear',
      icon: '⚡',
      visualCue: 'Dark notch/crack across ultrasonic wedge heel (>25% wire thickness)',
      category: 'Wire Bonding',
      commodities: ['hybrid', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.3 / TM 750-2069',
      threshold: 'Heel reduction/tear must not exceed 25% of wire thickness/width.',
      physics: 'Sharp ultrasonic wedge tool or steep exit angle tears the heel, causing premature Code 3 fatigue opens in thermal cycling.',
      idealMag: 100, idealTilt: 38, pinRadius: 24
    },
    {
      id: 'long_pigtail',
      name: 'Excessive Wedge Pigtail (>2× Wire Dia)',
      shortName: 'Long Pigtail >2×',
      icon: '📏',
      visualCue: 'Protruding wire tail >2× dia extending past substrate/post stitch',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.3',
      threshold: 'Cond A: tail ≤2× wire dia; Cond B: ≤3× wire dia (never overhanging pad/adjacent trace).',
      physics: 'Long tail whiskers can vibrate free during PIND/launch shock or bend over to short adjacent leads/die edge.',
      idealMag: 100, idealTilt: 30, pinRadius: 24
    },
    {
      id: 'missing_lifted_wire',
      name: 'Lifted / Missing / Open Bond Wire',
      shortName: 'Lifted / Open Wire',
      icon: '✂️',
      visualCue: 'Detached or severed wire curling upward with open substrate pad',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.2',
      threshold: 'Zero lifted, broken, or missing wires from pad or post.',
      physics: 'Contaminated pad or bad bond energy leaves an open circuit or loose dangling wire inside the cavity.',
      idealMag: 60, idealTilt: 45, pinRadius: 28
    },
    {
      id: 'illegal_rebond',
      name: 'Illegal Rebond / Double-Ball Footprint on Die Pad',
      shortName: 'Illegal Rebond',
      icon: '♊',
      visualCue: 'Second gold ball or torn pad crater beside primary bond on die pad',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2010 §3.3.4',
      threshold: 'Cond A (Space): ZERO rebonding on monolithic die pads; Cond B: restricted.',
      physics: 'Rebonding on top of or beside a lifted bond damages Al pad metallization and leaves latent Kirkendall/cratering risk.',
      idealMag: 100, idealTilt: 24, pinRadius: 24
    },

    // Wire Routing (2)
    {
      id: 'sagging_loop',
      name: 'Sagging Wire Loop (<2× Dia Die-Edge Clearance)',
      shortName: 'Sagging Loop <2×',
      icon: '➰',
      visualCue: 'Collapsed low wire loop skimming close to exposed silicon die edge',
      category: 'Wire Routing',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.4',
      threshold: 'Minimum ≥2× wire diameter clearance over unpassivated die edge / scribe line.',
      physics: 'Collapsed loop flexes downward under 1500 G shock or PIND vibration, shorting signal directly to silicon substrate.',
      idealMag: 60, idealTilt: 62, pinRadius: 28
    },
    {
      id: 'crossing_wires',
      name: 'Crossing / Touching Bond Wires',
      shortName: 'Crossing Wires',
      icon: '❌',
      visualCue: 'Swept wire bowing laterally across neighbor wire (<2× clearance)',
      category: 'Wire Routing',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.4',
      threshold: 'Cond A (Space): ZERO crossing wires permitted; ≥2× wire dia separation.',
      physics: 'Crossing or touching wires rub through oxide under vibration/shock, causing intermittent or dead shorts.',
      idealMag: 60, idealTilt: 42, pinRadius: 28
    },

    // Die & Metallization (4)
    {
      id: 'metal_scratch',
      name: 'Metallization Scratch / Void (>50% Width Cut)',
      shortName: 'Metal Scratch >50%',
      icon: '🔪',
      visualCue: 'Dark gouge cutting >50% across Al bus exposing underlying oxide',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.2.1',
      threshold: 'Scratch/void exposing oxide across >50% of active Al conductor width is reject.',
      physics: 'Deep probe/tweezer scratch cuts cross-sectional area, spiking current density J and triggering Black’s-equation electromigration.',
      idealMag: 100, idealTilt: 15, pinRadius: 24
    },
    {
      id: 'metal_bridging',
      name: 'Metallization Bridging / Smeared Conductor',
      shortName: 'Metal Bridging',
      icon: '🌉',
      visualCue: 'Bright smeared Al filament bridging across adjacent die buses',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.2.1',
      threshold: 'Bridging reducing conductor spacing below 50% (or bridging adjacent runs) is reject.',
      physics: 'Incomplete photolithography etch or smeared Al bridges adjacent signal/power buses, causing shorts or high leakage.',
      idealMag: 100, idealTilt: 15, pinRadius: 24
    },
    {
      id: 'die_edge_crack',
      name: 'Silicon Die-Edge Crack / Conchoidal Chip',
      shortName: 'Die Edge Crack',
      icon: '💥',
      visualCue: 'Jagged dark conchoidal fracture intruding from silicon die edge',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.2.3 / TM 750-2072',
      threshold: 'Any crack entering active circuit/scribe boundary or >50% die thickness chip is reject.',
      physics: 'Dicing saw/pick-and-place microcracks propagate through active junctions under thermal cycling.',
      idealMag: 60, idealTilt: 35, pinRadius: 26
    },
    {
      id: 'passivation_corrosion',
      name: 'Bond-Pad Corrosion / Discolored Contamination',
      shortName: 'Pad Corrosion',
      icon: '🧪',
      visualCue: 'Dark green-gray Al(OH)₃ corrosion halo eating around bond pad',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.2.1 / §3.2.2',
      threshold: 'Zero visible Al(OH)₃ corrosion, halogen staining, or unpassivated metal tarnish.',
      physics: 'Trace Cl/F/moisture contamination corrodes Al bond pads, driving brittle bond lifts and high-resistance opens.',
      idealMag: 100, idealTilt: 18, pinRadius: 24
    },

    // Attach & FOD (4)
    {
      id: 'insufficient_fillet',
      name: 'Insufficient Die-Attach Fillet (<75% Perimeter)',
      shortName: 'Low Die Fillet <75%',
      icon: '📐',
      visualCue: 'Starved/missing silver-epoxy or eutectic fillet along die edges',
      category: 'Attach & FOD',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.1',
      threshold: 'Cond A: ≥75% perimeter fillet wetting (eutectic/epoxy); Cond B: ≥50%.',
      physics: 'Starved die attach leaves internal voids and unsupported die corners, causing thermal runaway and die cracking.',
      idealMag: 60, idealTilt: 52, pinRadius: 30
    },
    {
      id: 'epoxy_bleedout',
      name: 'Conductive Ag-Epoxy Bleedout / Splatter',
      shortName: 'Epoxy Bleedout',
      icon: '💧',
      visualCue: 'Silver-flake resin droplets/bleed creeping up onto die surface',
      category: 'Attach & FOD',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2010 §3.3.1 / TM 2017',
      threshold: 'Zero conductive epoxy bleed onto die top, bond pads, or bridging substrate traces.',
      physics: 'Resin bleed or silver-flake splatter creeps onto active silicon or bridges adjacent thick-film pads.',
      idealMag: 60, idealTilt: 35, pinRadius: 28
    },
    {
      id: 'conductive_fod',
      name: 'Loose Conductive FOD (≥0.5 mil Metallic Sphere/Flake)',
      shortName: 'Conductive FOD',
      icon: '✨',
      visualCue: 'Loose gleaming metallic gold/solder particle resting in cavity',
      category: 'Attach & FOD',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.5',
      threshold: 'Cond A: Any loose conductive particle ≥0.5 mil (12.7 µm) rejected; zero unattached debris.',
      physics: 'In zero-g or vibration, a single loose solder ball or gold clipping floats across bond wires and shorts the device.',
      idealMag: 60, idealTilt: 32, pinRadius: 26
    },
    {
      id: 'seal_ring_contamination',
      name: 'Seal-Ring Contamination / Blistered Gold',
      shortName: 'Seal-Ring Defect',
      icon: '⭕',
      visualCue: 'Dark epoxy/oxide smudge or blister across gold weld seal ring',
      category: 'Attach & FOD',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.6',
      threshold: 'Seal ring must be 100% clean, flat, and free of epoxy, solder, or plating blisters.',
      physics: 'Contamination on the Kovar gold weld ring prevents hermetic seam-sealing, causing TM 1014 fine/gross leak failures.',
      idealMag: 30, idealTilt: 38, pinRadius: 30
    },

    // Hybrid / MCM (3)
    {
      id: 'substrate_crack',
      name: 'Hybrid Ceramic Substrate Crack / Chipped Via',
      shortName: 'Substrate Crack',
      icon: '🪨',
      visualCue: 'Dark jagged hairline fracture across white alumina ceramic substrate',
      category: 'Hybrid / MCM',
      commodities: ['hybrid'],
      clause: 'MIL-STD-883 TM 2017 §3.2',
      threshold: 'Zero cracks in alumina/BeO substrate or fractured thick-film conductor runs.',
      physics: 'Substrate microcracks propagate under thermal shock, severing thick-film traces and causing open MCM nets.',
      idealMag: 60, idealTilt: 28, pinRadius: 30
    },
    {
      id: 'passive_misalign_crack',
      name: 'Hybrid Chip Capacitor Flex Crack / Misaligned Mount',
      shortName: 'Chip Cap Crack',
      icon: '🧱',
      visualCue: 'Skewed chip capacitor with diagonal crack across ceramic body',
      category: 'Hybrid / MCM',
      commodities: ['hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2017 / TM 2032',
      threshold: 'Zero ceramic body cracks, ≥75% termination overlap on substrate pads.',
      physics: 'Cracked or skewed MLCC chip caps short power rails inside sealed hybrids where rework is impossible post-seal.',
      idealMag: 60, idealTilt: 35, pinRadius: 26
    },
    {
      id: 'resistor_trim_overcut',
      name: 'Thin-Film Chip Resistor Laser-Trim Overcut (>75%)',
      shortName: 'Resistor Trim Overcut',
      icon: '🔦',
      visualCue: 'Red/dark laser kerf slicing >75% across thin-film resistor body',
      category: 'Hybrid / MCM',
      commodities: ['hybrid'],
      clause: 'MIL-STD-883 TM 2032 §3.2',
      threshold: 'Laser trim kerf leaving <25% active resistor width or slag/debris is reject.',
      physics: 'Over-trimmed resistor path creates extreme local current crowding, TCR drift, and hotspot burnout.',
      idealMag: 100, idealTilt: 20, pinRadius: 24
    },

    // Oscillator (3)
    {
      id: 'crystal_blank_chip',
      name: 'Quartz Resonator Blank Edge Chip / Micro-Crack',
      shortName: 'Quartz Blank Chip',
      icon: '💎',
      visualCue: 'Conchoidal corner chip missing from translucent AT-cut quartz blank',
      category: 'Oscillator',
      commodities: ['oscillator'],
      clause: 'MIL-PRF-55310 / TM 2017',
      threshold: 'Zero edge chips or fractures entering resonator active area on AT-cut quartz blank.',
      physics: 'Edge damage alters crystal Q/frequency stability and shatters under launch random vibration.',
      idealMag: 60, idealTilt: 35, pinRadius: 28
    },
    {
      id: 'crystal_epoxy_bridging',
      name: 'Ag-Epoxy Bridging Onto Quartz Keyhole Electrode',
      shortName: 'Crystal Epoxy Creep',
      icon: '🩶',
      visualCue: 'Conductive Ag-epoxy smearing from clip onto gold keyhole disk',
      category: 'Oscillator',
      commodities: ['oscillator'],
      clause: 'MIL-PRF-55310 §3.5',
      threshold: 'Conductive epoxy must stay confined to clip mount tab — never touching active electrode.',
      physics: 'Epoxy creeping onto the vibrating quartz electrode damps resonance (high ESR) and shifts frequency over temperature.',
      idealMag: 60, idealTilt: 30, pinRadius: 26
    },
    {
      id: 'crystal_clip_tilt',
      name: 'Tilted Quartz Blank Touching Cavity Wall / Floor',
      shortName: 'Tilted Quartz Blank',
      icon: '📐',
      visualCue: 'Quartz blank tilted sharply downward on right spring clip',
      category: 'Oscillator',
      commodities: ['oscillator'],
      clause: 'MIL-PRF-55310 / TM 2017',
      threshold: 'Suspended crystal must maintain uniform ≥10 mil clearance to cavity floor, wall & lid.',
      physics: 'Tilted mount clip causes mechanical damping or shorting of the crystal blank against the package wall under shock.',
      idealMag: 30, idealTilt: 62, pinRadius: 32
    },
    // 5 New Passive, Solder, Feedthrough & Ribbon Defects (27 Total)
    {
      id: 'dewetted_solder_fillet',
      name: 'Dewetted / Non-Wetted Passive Solder Fillet',
      shortName: 'Dewetted Solder Fillet',
      icon: '🔘',
      visualCue: 'Matte balled-up Sn-Pb solder pulled back from bare gold pad with zero concave meniscus',
      category: 'Hybrid / MCM',
      commodities: ['hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2017 §3.1.2',
      threshold: 'Solder must wet >=75% of passive termination width with smooth concave fillet.',
      physics: 'Oxidized termination or contaminated gold pad prevents intermetallic wetting, causing open/intermittent joints under thermal cycling.',
      idealMag: 100, idealTilt: 38, pinRadius: 26
    },
    {
      id: 'solder_bridge_splash',
      name: 'Solder Splash / Bridging Between Substrate Traces',
      shortName: 'Solder Bridge / Splash',
      icon: '⚡',
      visualCue: 'Shiny tin-lead solder web & satellite spheres bridging adjacent gold traces',
      category: 'Attach & FOD',
      commodities: ['hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2017 §3.2.1',
      threshold: 'Zero solder balls/splashes >=0.5 mil or bridging reducing conductor spacing below 2 mil.',
      physics: 'Flux outgassing during reflow ejects solder spheres that create dead shorts or corona breakdown paths.',
      idealMag: 100, idealTilt: 30, pinRadius: 28
    },
    {
      id: 'glass_meniscus_crack',
      name: 'Cracked Borosilicate Glass Feedthrough Meniscus (>50%)',
      shortName: 'Cracked Glass Feedthrough',
      icon: '🟢',
      visualCue: 'Radial/circumferential fracture splitting >50% of emerald glass seal around pin',
      category: 'Attach & FOD',
      commodities: ['hybrid', 'discrete'],
      clause: 'MIL-STD-883 TM 2017 §3.2.3',
      threshold: 'Zero radial cracks exceeding 50% of glass-to-metal seal annulus (hermeticity risk).',
      physics: 'Lead bending or thermal shock fractures the borosilicate seal, causing gross/fine leak failure and moisture ingress.',
      idealMag: 100, idealTilt: 35, pinRadius: 26
    },
    {
      id: 'gold_ribbon_lift',
      name: 'Lifted / Peeling Gold RF Ribbon Bond',
      shortName: 'Lifted Gold Ribbon',
      icon: '🎗️',
      visualCue: 'Wide flat gold RF ribbon peeling upward off substrate/die pad with shadow gap',
      category: 'Wire Bonding',
      commodities: ['hybrid'],
      clause: 'MIL-STD-883 TM 2017 §3.3',
      threshold: '100% of gold ribbon heel & bond footprint must remain intimately welded to pad.',
      physics: 'Insufficient thermocompression bond energy causes ribbon delamination and RF impedance open circuits.',
      idealMag: 100, idealTilt: 55, pinRadius: 26
    },
    {
      id: 'toroid_staking_crack',
      name: 'Cracked Inductor / Passive Staking Epoxy',
      shortName: 'Cracked Staking Epoxy',
      icon: '🧲',
      visualCue: 'Dark structural cleavage crack splitting the toroid/passive staking epoxy bed',
      category: 'Hybrid / MCM',
      commodities: ['hybrid'],
      clause: 'MIL-STD-883 TM 2017 §3.1.2',
      threshold: 'Staking compound must be continuous and free of structural cracks or delamination.',
      physics: 'Brittle over-cured staking epoxy cracks under CTE mismatch, freeing heavy magnetics to fatigue solder joints under launch vibe.',
      idealMag: 90, idealTilt: 40, pinRadius: 30
    },
    // 6 Curriculum Wirebond & Probe Defects (33 Total)
    {
      id: 'golf_club_exit',
      name: 'Off-Center Ball Wire Exit ("Golf Club")',
      shortName: 'Golf-Club Exit',
      icon: '🏌️',
      visualCue: 'Wire exits outside Au ball periphery with capillary-tip nick on adjacent passivation',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2017 §3.1.5.1.b',
      threshold: 'Wire exit must remain completely within ball periphery (2.0D–5.0D ball, centered neck).',
      physics: 'Capillary misalignment ("golf club") drives the hard ceramic tip onto the silicon/GaAs pad edge, causing latent microcratering.',
      idealMag: 100, idealTilt: 24, pinRadius: 24
    },
    {
      id: 'undersized_ball',
      name: 'Undersized Au Ball Bond (<2.0× Wire Dia)',
      shortName: 'Undersized Ball <2×',
      icon: '🔸',
      visualCue: 'Small un-squashed gold ball (<2.0D) with tall narrow neck & minimal IMC rim',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2017 §3.1.5.1.a',
      threshold: 'Au ball diameter must be >2.0D and <5.0D (nominal 2.0–3.0D; tighter for fine pitch).',
      physics: 'Insufficient ultrasonic energy or bond force leaves a cold weld that may pass pull but fails ASTM F 1269-89 ball shear.',
      idealMag: 100, idealTilt: 28, pinRadius: 24
    },
    {
      id: 'bad_compound_bond',
      name: 'Illegal Bimetallic / <75% Compound Security Bond',
      shortName: 'Bad Compound Bond',
      icon: '🔗',
      visualCue: 'Au security ball placed over Al wedge or misaligned (<75% overlap) on substrate stitch',
      category: 'Wire Bonding',
      commodities: ['hybrid'],
      clause: 'MIL-STD-883 TM 2017 §3.1.5.4 & Fig. 2017-17a',
      threshold: 'Compound/security bonds must be monometallic AND cover >=75% of original bottom bond.',
      physics: 'Mixing Au on Al accelerates Kirkendall voiding ("Purple Plague"), while <75% overlap fails mechanical reinforcement.',
      idealMag: 100, idealTilt: 32, pinRadius: 24
    },
    {
      id: 'heavy_dog_ears',
      name: 'Over-Bonded Heavy Al Wedge ("Dog Ears" >2.0×)',
      shortName: 'Heavy Al Dog Ears',
      icon: '🐕',
      visualCue: 'Severely flattened heavy Al wedge (>2.0D) with extruded lateral "dog-ear" lobes',
      category: 'Wire Bonding',
      commodities: ['discrete', 'hybrid'],
      clause: 'MIL-STD-883 TM 2017 Heavy Al / TM 750-2069',
      threshold: 'Heavy Al (>4 mil): width 1.0D–2.0D, length >=0.5D, clean V-groove; TM 2069 max 3X.',
      physics: 'Excessive ultrasonic power extrudes side "dog ears", causes Al tool buildup, weakens heels, and craters MOSFET silicon.',
      idealMag: 100, idealTilt: 35, pinRadius: 26
    },
    {
      id: 'excessive_probe_disturbed',
      name: 'Excessive Probe Scrub / >50% Disturbed Pad Metal',
      shortName: 'Disturbed Pad >50%',
      icon: '🪡',
      visualCue: 'Deep probe gouge exposing dark SiO2 beneath >50% of bond (<75% undisturbed metal)',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.1.1.1.h / TM 2017 §3.1.5.1.d',
      threshold: 'TM 2010: >=75% unglassivated pad undisturbed; TM 2017: reject >50% disturbed metal under ball.',
      physics: 'Over-driven wafer probe needles gouge Al down to oxide, starving the bond of weldable metallization.',
      idealMag: 100, idealTilt: 18, pinRadius: 24
    },
    {
      id: 'xaxis_skidded_crescent',
      name: 'Skidded / Torn X-Axis (3-to-9) Au Crescent Stitch',
      shortName: 'Skidded X-Axis Crescent',
      icon: '🥐',
      visualCue: 'Laterally smeared gold crescent stitch perpendicular to wire axis with torn rim',
      category: 'Wire Bonding',
      commodities: ['hybrid', 'monolithic'],
      clause: 'MIL-STD-883 TM 2017 Fig. 2017-16b',
      threshold: 'Crescent width 1.2D < W < 5.0D; Y-axis (6-to-12) preferred to prevent X-axis skidding.',
      physics: 'Bonding perpendicular to ultrasonic motion (3-to-9 X-axis) skids the capillary across the pad, lowering pull strength.',
      idealMag: 100, idealTilt: 32, pinRadius: 24
    },
    // 10 New MIL-SPEC Pre-Cap Defects (43 Total)
    {
      id: 'passivation_crack_peel',
      name: 'Passivation / Glassivation Crack & Peeling',
      shortName: 'Passivation Crack/Peel',
      icon: '🪟',
      visualCue: 'Crazed fracture lines and lifting iridescent Si₃N₄/SiO₂ passivation flake over active metal',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2010 §3.2.2',
      threshold: 'Zero crazed, cracked, or peeling passivation exposing underlying active metallization.',
      physics: 'Compressive nitride stress or probe/handling shock fractures glassivation, inviting moisture corrosion and metal shorts.',
      idealMag: 100, idealTilt: 22, pinRadius: 24
    },
    {
      id: 'wire_neck_nick',
      name: 'Bond Wire Nick / Crimped Neck (>25% Dia)',
      shortName: 'Wire Neck Nick >25%',
      icon: '🗜️',
      visualCue: 'Sharp mechanical tool gouge pinching wire cross-section >25% near loop neck',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.4 / TM 2017 §3.1.5.8.c',
      threshold: 'Zero wire nicks, cuts, or crimps reducing wire diameter by >25%.',
      physics: 'Damaged capillary/wedge edge or tweezer contact notches the wire, creating a stress concentrator that snaps in TM 1010 temp cycling.',
      idealMag: 100, idealTilt: 42, pinRadius: 24
    },
    {
      id: 'no_stress_relief_taut',
      name: 'Taut Straight Wire — Zero Stress-Relief Arc',
      shortName: 'Taut Wire (No Arc)',
      icon: '➖',
      visualCue: 'Dead-straight wire pulled tight between die and post with zero stress-relief loop',
      category: 'Wire Routing',
      commodities: ['discrete', 'hybrid', 'monolithic'],
      clause: 'MIL-STD-750 TM 2072 §3.1 / TM 2017 §3.1.5.8',
      threshold: 'Wire must exhibit a smooth stress-relief arc (TM 2072 looping radius r ≥ 5 mil / 0.13 mm).',
      physics: 'A taut straight wire cannot absorb CTE expansion mismatch between silicon, Kovar, and ceramic, fracturing heels at cold extremes.',
      idealMag: 60, idealTilt: 58, pinRadius: 28
    },
    {
      id: 'excessive_loop_height',
      name: 'Excessive High Wire Loop — Lid-Short Hazard',
      shortName: 'High Loop (Lid Risk)',
      icon: '🗻',
      visualCue: 'Abnormally tall wire arch towering near cavity seal-ring plane',
      category: 'Wire Routing',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.4 / TM 2017 §3.1.5.8',
      threshold: 'Wire loop apex must maintain ≥2–5 mil clearance below lid plane (zero lid-short risk).',
      physics: 'Runaway capillary loop-height or Z-axis drift pushes the wire apex into the seam-welded metal lid, causing dead shorts post-seal.',
      idealMag: 60, idealTilt: 65, pinRadius: 28
    },
    {
      id: 'bond_on_die_mount',
      name: 'Bond Placed on Die-Attach / Eutectic Melt',
      shortName: 'Bond on Mount Material',
      icon: '🧈',
      visualCue: 'Substrate/post stitch landed on >25% extruded epoxy or eutectic melt zone',
      category: 'Attach & FOD',
      commodities: ['discrete', 'hybrid', 'monolithic'],
      clause: 'MIL-STD-883 TM 2010 §3.2.1.4.h / TM 750-2069',
      threshold: 'TM 2010: reject >25% bond on die-mount material; TM 2069: <50% eutectic-free is reject.',
      physics: 'Resin/eutectic bleed on the bonding land contaminates the weld interface, driving low pull strength and premature lift.',
      idealMag: 100, idealTilt: 30, pinRadius: 26
    },
    {
      id: 'die_rotation_misalign',
      name: 'Excessive Die Placement Rotation / Skew (>5°)',
      shortName: 'Die Skew / Rotation',
      icon: '🔄',
      visualCue: 'Silicon die rotated noticeably off cavity orthogonal axis with skewed wires',
      category: 'Attach & FOD',
      commodities: ['monolithic', 'hybrid', 'discrete'],
      clause: 'MIL-STD-883 TM 2017 §3.1.2 / TM 2010 §3.3.1',
      threshold: 'Die placement rotation/skew must stay within drawing tolerances (typically ≤5°) without crowding.',
      physics: 'Collet misalignment rotates the die during attach, distorting wire angles, reducing pad clearance, and unbalancing thermal fillets.',
      idealMag: 30, idealTilt: 28, pinRadius: 34
    },
    {
      id: 'gold_plating_blister',
      name: 'Blistered / Peeling Gold Plating on Floor / Lead',
      shortName: 'Au Plating Blister',
      icon: '🫧',
      visualCue: 'Raised gold plating blister with peeled lip exposing dull gray nickel underplate',
      category: 'Attach & FOD',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.4 / TM 2017 §3.2.4',
      threshold: 'Zero blistering, peeling, flaking, or non-adherent gold plating inside cavity or on leads.',
      physics: 'Contaminated nickel underplate outgasses during +300°C die attach/bake, lifting Au flakes that break loose as conductive FOD.',
      idealMag: 90, idealTilt: 34, pinRadius: 26
    },
    {
      id: 'oxide_pinhole_void',
      name: 'Active-Area Oxide Pinhole / ESD Melt Crater',
      shortName: 'Oxide Pinhole / ESD',
      icon: '🕳️',
      visualCue: 'Micro-scale charred ESD/oxide pinhole crater with thermal discoloration halo on die',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.2.1 / §3.2.3',
      threshold: 'Zero oxide pinholes, thermal melt craters, or ESD blowouts in active semiconductor regions.',
      physics: 'Uncontrolled ESD pulse or gate-oxide defect melts silicon/aluminum locally, causing catastrophic gate leakage or time-dependent breakdown.',
      idealMag: 150, idealTilt: 18, pinRadius: 22
    },
    {
      id: 'organic_fiber_fod',
      name: 'Non-Conductive Organic Fiber / Lint FOD',
      shortName: 'Organic Fiber FOD',
      icon: '🧵',
      visualCue: 'Curved translucent cleanroom garment fiber draped across cavity/die surface',
      category: 'Attach & FOD',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.5 / TM 2017 §3.1.1',
      threshold: 'Zero unattached organic fibers, lint, or non-conductive foreign debris inside sealed cavity.',
      physics: 'Trapped cellulose/polyester fibers outgas moisture during burn-in, failing RGA (TM 1018 >5000 ppm H₂O) and driving pad corrosion.',
      idealMag: 60, idealTilt: 30, pinRadius: 28
    },
    {
      id: 'substrate_metallization_void',
      name: 'Hybrid Thick-Film Conductor Void (>50% Width)',
      shortName: 'Substrate Trace Void',
      icon: '🚧',
      visualCue: 'Jagged void cutting >50% across gold thick-film trace exposing white alumina',
      category: 'Hybrid / MCM',
      commodities: ['hybrid'],
      clause: 'MIL-STD-883 TM 2017 §3.1.3',
      threshold: 'Thick-film/thin-film conductor voids/nicks >50% of trace width are reject.',
      physics: 'Screen-print pinholes or handling gouges choke cross-section on high-current gold busbars, causing resistive heating and fusing.',
      idealMag: 100, idealTilt: 24, pinRadius: 26
    },
    {
      id: 'purple_plague_imc',
      name: 'Purple Plague / AuAl₂ Intermetallic Voiding Ring',
      shortName: 'Purple Plague IMC',
      icon: '🟣',
      visualCue: 'Dark granular purple-grey intermetallic ring spreading around Au ball bond on Al pad',
      category: 'Wire Bonding',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2010 §3.3.1',
      threshold: 'Visible Au-Al intermetallic voiding/cracking or peripheral purple-grey ring is reject.',
      physics: 'Excessive thermal exposure drives Kirkendall diffusion between gold ball and aluminum pad, creating brittle AuAl₂ voids that cause open-circuit lift.',
      idealMag: 140, idealTilt: 20, pinRadius: 18
    },
    {
      id: 'swept_bowed_wire',
      name: 'Swept / Bowed Bond Wire (<2× Dia Clearance)',
      shortName: 'Swept Wire',
      icon: '↪️',
      visualCue: 'Bond wire bowed laterally toward adjacent wire or die edge without crossing',
      category: 'Wire Routing',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.3.4',
      threshold: 'Wire-to-wire or wire-to-edge lateral clearance <2× wire diameter is reject.',
      physics: 'Handling shock or poor loop trajectory sweeps wires close enough to arc or short under vibration.',
      idealMag: 100, idealTilt: 38, pinRadius: 24
    },
    {
      id: 'al_wedge_tool_mark',
      name: 'Heavy Al Wedge Over-Bond / Deep Tool Mark',
      shortName: 'Wedge Tool Mark',
      icon: '🪓',
      visualCue: 'Deep transverse ultrasonic tool gouge cutting across heavy Al wedge impression',
      category: 'Wire Bonding',
      commodities: ['discrete', 'hybrid'],
      clause: 'MIL-STD-750 TM 2072 §3.3',
      threshold: 'Severe tool scoring reducing heel thickness >25% or splitting the wedge is reject.',
      physics: 'Excessive ultrasonic force or worn bonding wedge scores the wire, initiating fatigue cracks under power cycling.',
      idealMag: 130, idealTilt: 30, pinRadius: 20
    },
    {
      id: 'dendrite_migration',
      name: 'Electrochemical Migration / Dendritic Filaments',
      shortName: 'Dendrite Growth',
      icon: '🌿',
      visualCue: 'Feathery branching silver-grey metallic filaments creeping between adjacent pads',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2010 §3.2.4',
      threshold: 'Any conductive dendritic growth bridging >25% of spacing between biased conductors is reject.',
      physics: 'Ionic contamination plus residual moisture under bias dissolves metal ions and redeposits conductive filaments causing leakage or shorts.',
      idealMag: 130, idealTilt: 18, pinRadius: 22
    },
    {
      id: 'misaligned_passivation_window',
      name: 'Misaligned Passivation Window Over Bond Pad',
      shortName: 'Passivation Overlap',
      icon: '🪟',
      visualCue: 'Semi-opaque glassivation ledge encroaching across active bond pad metallization',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2010 §3.1.2',
      threshold: 'Passivation covering active bond contact area and interfering with >25% of ball footprint is reject.',
      physics: 'Mask misalignment shrinks the exposed Al window, forcing the ball onto brittle glassivation where it can crack or lift.',
      idealMag: 150, idealTilt: 16, pinRadius: 18
    },
    {
      id: 'wafer_reject_ink_spot',
      name: 'Stray Wafer-Reject Ink Spot on Active Die',
      shortName: 'Reject Ink Spot',
      icon: '🔵',
      visualCue: 'Small dark blue-black epoxy/probe reject ink dot mistakenly packaged on die surface',
      category: 'Die & Metal',
      commodities: ['monolithic', 'hybrid', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.2.1',
      threshold: 'Any wafer-sort ink dot present inside a sealed package indicates a failed die escapee and is reject.',
      physics: 'Probe-failed dies are marked with ink at wafer sort; presence post-attach indicates a severe lot-escape or counterfeit screen failure.',
      idealMag: 100, idealTilt: 18, pinRadius: 22
    },
    {
      id: 'tin_whisker',
      name: 'Conductive Tin Whisker Filament',
      shortName: 'Tin Whisker',
      icon: '🪡',
      visualCue: 'Ultra-fine bright metallic hair growing outward off tin-plated termination',
      category: 'Attach & FOD',
      commodities: ['hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.4 / GEIA-STD-0005-2',
      threshold: 'Any conductive metallic whisker ≥0.5 mil posing a shorting risk is reject for Class S/QML-V.',
      physics: 'Compressive residual stress in pure-Sn platings extrudes single-crystal metallic whiskers that break loose or bridge fine-pitch conductors.',
      idealMag: 130, idealTilt: 32, pinRadius: 22
    },
    {
      id: 'quartz_surface_haze',
      name: 'Quartz Resonator Surface Haze / Outgassing Film',
      shortName: 'Quartz Haze',
      icon: '🌫️',
      visualCue: 'Cloudy pale residue spots fogging the translucent AT-cut quartz crystal blank',
      category: 'Oscillator',
      commodities: ['oscillator'],
      clause: 'MIL-PRF-55310 §3.6 / TM 2017',
      threshold: 'Visible particulate film, fogging, or outgassing condensation on the quartz blank is reject.',
      physics: 'Uncured organic adhesive outgassing condenses on the resonator surface, mass-loading the crystal and causing frequency drift.',
      idealMag: 90, idealTilt: 24, pinRadius: 28
    },
    {
      id: 'seal_ring_corner_crack',
      name: 'Ceramic Seal-Ring / Corner Micro-Crack',
      shortName: 'Corner Crack',
      icon: '⚡',
      visualCue: 'Hairline dark fracture radiating outward from an inner ceramic cavity corner',
      category: 'Attach & FOD',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.4.1',
      threshold: 'Any crack crossing the seal-ring area or radiating from a cavity corner >50% of wall width is reject.',
      physics: 'Thermal-shock stress concentrates at sharp alumina cavity corners, threatening hermetic seal loss and moisture ingress.',
      idealMag: 90, idealTilt: 26, pinRadius: 24
    },
    {
      id: 'tilted_tombstone_passive',
      name: 'Tilted / Partially Tombstoned Chip Capacitor',
      shortName: 'Tilted Passive',
      icon: '📐',
      visualCue: 'MLCC tilted noticeably upward at one end with uneven solder meniscus',
      category: 'Hybrid / MCM',
      commodities: ['hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2017 §3.1.2',
      threshold: 'Passive end-cap lifted off its landing pad or tilted >10° is reject.',
      physics: 'Uneven reflow wetting tension pulls one termination upward during solder melt, creating a weak intermittent joint.',
      idealMag: 110, idealTilt: 40, pinRadius: 24
    }
  ];

  var COSMETIC_ANOMALIES = [
    {
      id: 'benign_probe_marks',
      name: 'Benign Wafer Probe Marks Inside Bond Pad',
      shortName: 'Benign Probe Marks',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.1',
      acceptanceReason: 'Minor probe scrub marks confined within the Al bond pad opening (no SiO₂ exposure or pad tearing) are 100% ACCEPTABLE.'
    },
    {
      id: 'benign_substrate_stain',
      name: 'Benign Ceramic Firing Discoloration',
      shortName: 'Benign Substrate Tint',
      commodities: ['hybrid', 'oscillator'],
      clause: 'MIL-STD-883 TM 2017 §3.1',
      acceptanceReason: 'Light non-conductive firing tint or surface stain on 96% alumina without cracks, voids, or metallic bridging is ACCEPTABLE.'
    },
    {
      id: 'benign_trim_kerf',
      name: 'Acceptable Laser-Trim Kerf (<40% Width)',
      shortName: 'Acceptable Trim Kerf',
      commodities: ['hybrid'],
      clause: 'MIL-STD-883 TM 2017 §3.1.4',
      acceptanceReason: 'Clean laser trim kerf penetrating <50% of resistor width with zero micro-cracking is normal calibration and ACCEPTABLE.'
    },
    {
      id: 'benign_gold_tarnish',
      name: 'Minor Non-Particulate Seal-Ring Handling Tint',
      shortName: 'Minor Gold Tint',
      commodities: ['monolithic', 'hybrid', 'oscillator', 'discrete'],
      clause: 'MIL-STD-883 TM 2010 §3.4',
      acceptanceReason: 'Faint iridescent surface tarnish on outer seal-ring chamfer without loose particles or solder/epoxy residue is ACCEPTABLE.'
    },
    {
      id: 'acceptable_wedge_heel_offpad',
      name: 'Fine Wedge Heel Overhanging Pad Edge (1.4D Width)',
      shortName: 'Heel Overhang (OK)',
      commodities: ['monolithic', 'hybrid', 'discrete'],
      clause: 'MIL-STD-883 TM 2017 §3.1.5.3.a',
      acceptanceReason: 'Fine wedge (1.2D–2.0D) with clear tool impression is ACCEPTABLE even if the heel overhangs the pad edge — MIL-STD-883 has no heel-on-pad rule.'
    },
    {
      id: 'acceptable_compound_security',
      name: 'Monometallic Ball-on-Crescent Security Bond (>=75%)',
      shortName: 'Security Bond (OK)',
      commodities: ['hybrid'],
      clause: 'MIL-STD-883 TM 2017 §3.1.5.4 & Fig. 2017-17a',
      acceptanceReason: 'Monometallic Au ball-on-crescent reinforcement covering >=75% of the bottom stitch is 100% ACCEPTABLE under TM 2017.'
    },
    {
      id: 'benign_glass_meniscus_chip',
      name: 'Minor Outer Glass Meniscus Chip (<25% Annulus)',
      shortName: 'Minor Glass Chip (OK)',
      commodities: ['hybrid', 'discrete'],
      clause: 'MIL-STD-883 TM 2017 §3.2.3',
      acceptanceReason: 'Shallow outer-rim chip <25% of borosilicate glass annulus with zero radial crack toward the center pin is ACCEPTABLE.'
    },
    {
      id: 'benign_eutectic_ring',
      name: 'Uniform Golden Au-Si Eutectic Wetting Collar',
      shortName: 'Eutectic Collar (OK)',
      commodities: ['discrete', 'monolithic'],
      clause: 'MIL-STD-750 TM 2069',
      acceptanceReason: 'Continuous, uniform golden Au-Si eutectic fillet collar around the die perimeter without splatter or bridging is ACCEPTABLE.'
    }
  ];

  function getCosmeticAnomaliesForCommodity(commodityId) {
    return COSMETIC_ANOMALIES.filter(function (c) {
      return c.commodities.indexOf(commodityId) !== -1;
    });
  }

  function getCosmeticAnomalyById(id) {
    for (var i = 0; i < COSMETIC_ANOMALIES.length; i += 1) {
      if (COSMETIC_ANOMALIES[i].id === id) return COSMETIC_ANOMALIES[i];
    }
    return null;
  }

  var EXCURSION_SCENARIOS = [
    {
      id: 'bonder_us_drift',
      title: 'Excursion #1: Ultrasonic Bonder Power Drift',
      lotBrief: 'Lot 2514 Monolithic ASICs — Automated thermosonic bonder transducer drifted +35% power mid-shift.',
      commodityId: 'monolithic',
      hybridConfigId: null,
      defectIds: ['ball_oversquash', 'long_pigtail'],
      rootCauseOptions: [
        { id: 'us_drift', label: 'Thermosonic transducer power/clamp drift (+35% energy)' },
        { id: 'oven_ramp', label: 'Die-attach cure oven nitrogen purge loss' },
        { id: 'wafer_saw', label: 'Dicing blade diamond grit wear' }
      ],
      correctRootCauseId: 'us_drift',
      correctiveAction: 'Recalibrate ultrasonic generator & capillary clamp force; run 20-wire TM 2011 bond pull verification.'
    },
    {
      id: 'cure_oven_ramp',
      title: 'Excursion #2: Ag-Epoxy Cure Ramp & Outgassing',
      lotBrief: 'Lot 2519 Dual-ASIC Hybrids — Epoxy cure oven ramped too fast, volatilizing uncured resin.',
      commodityId: 'hybrid',
      hybridConfigId: 'dual_asic_mcm',
      defectIds: ['epoxy_bleedout', 'passivation_corrosion'],
      rootCauseOptions: [
        { id: 'oven_ramp', label: 'Fast epoxy cure thermal ramp causing resin bleed & outgassing' },
        { id: 'solder_flux', label: 'No-clean solder paste expired shelf life' },
        { id: 'cap_cracking', label: 'Pick-and-place nozzle impact shock' }
      ],
      correctRootCauseId: 'oven_ramp',
      correctiveAction: 'Restore 2-stage slow cure profile; bake out & plasma-clean substrates before wire bonding.'
    },
    {
      id: 'reflow_flux_contamination',
      title: 'Excursion #3: Contaminated Reflow & Flux Splatter',
      lotBrief: 'Lot 2528 Space DC-DC Converters — Stale Sn-Pb paste & oxidized passive terminations ran through belt reflow.',
      commodityId: 'hybrid',
      hybridConfigId: 'power_dc_dc',
      defectIds: ['dewetted_solder_fillet', 'solder_bridge_splash', 'seal_ring_contamination'],
      rootCauseOptions: [
        { id: 'reflow_flux', label: 'Oxidized terminations + stale flux paste spattering during reflow' },
        { id: 'us_drift', label: 'Wire bonder EFO spark gap misalignment' },
        { id: 'lid_weld', label: 'Seam welder electrode pressure drop' }
      ],
      correctRootCauseId: 'reflow_flux',
      correctiveAction: 'Quarantine lot; replace solder paste batch, solder-dip oxidized passive terminations, and re-verify solvent vapor clean.'
    },
    {
      id: 'osc_assembly_handling',
      title: 'Excursion #4: Quartz Crystal Blank Mis-Dispense',
      lotBrief: 'Lot 2533 Quartz Oscillators — Dispense needle over-stroked Ag-epoxy while tweezers chipped crystal edge.',
      commodityId: 'oscillator',
      hybridConfigId: null,
      defectIds: ['crystal_epoxy_bridging', 'crystal_blank_chip'],
      rootCauseOptions: [
        { id: 'dispense_tweezer', label: 'Ag-epoxy needle over-dispense + hard metal tweezer crystal handling' },
        { id: 'al_etch', label: 'Wafer fab wet-etch undercut' },
        { id: 'kovar_plating', label: 'Package Ni/Au plating blistering' }
      ],
      correctRootCauseId: 'dispense_tweezer',
      correctiveAction: 'Switch to vacuum-tip quartz pick-up tool and reduce Ag-epoxy dispense pressure/dwell.'
    },
    {
      id: 'hermetic_thermal_shock',
      title: 'Excursion #5: Lead-Forming & Thermal Shock Stress',
      lotBrief: 'Lot 2541 Discrete Power MOSFETs — Unsupported lead forming stressed glass seals & heavy Al wedge heels.',
      commodityId: 'discrete',
      hybridConfigId: null,
      defectIds: ['glass_meniscus_crack', 'wedge_heel_crack'],
      rootCauseOptions: [
        { id: 'lead_stress', label: 'Unsupported lead-form stress + steep Al wedge loop angle' },
        { id: 'laser_trim', label: 'Laser trimmer Q-switch pulse spike' },
        { id: 'resin_bleed', label: 'Silver-filled polyimide resin bleed' }
      ],
      correctRootCauseId: 'lead_stress',
      correctiveAction: 'Clamp leads between package body and bend die; increase Al wedge loop factor and inspect glass seals at 100%.'
    },
    {
      id: 'gaas_golf_club_crater',
      title: 'Excursion #6: GaAs MMIC Off-Center "Golf Club" & Ribbon Lift',
      lotBrief: 'Lot 2548 RF GaAs MMICs — Capillary misalignment caused off-center ball exits ("golf club") and lifted RF ribbons; pull limits adjusted via V1 = V2 sin(theta).',
      commodityId: 'hybrid',
      hybridConfigId: 'rf_microwave_ltcc',
      defectIds: ['golf_club_exit', 'gold_ribbon_lift'],
      rootCauseOptions: [
        { id: 'cap_offset', label: 'Capillary XY offset + low thermocompression ribbon dwell' },
        { id: 'koh_etch', label: 'Excessive KOH intermetallic etch time' },
        { id: 'pind_shock', label: 'PIND shaker amplitude spike' }
      ],
      correctRootCauseId: 'cap_offset',
      correctiveAction: 'Re-teach capillary bond coordinates on GaAs pads, verify zero cratering at 200X, and validate flat-loop pulls with V1 = V2 sin(theta).'
    },
    {
      id: 'heavy_al_dog_ears',
      title: 'Excursion #7: Power MOSFET Heavy Al "Dog Ears" (>4 mil)',
      lotBrief: 'Lot 2552 JANS Power MOSFETs — Over-powered 8-mil Al wedge bonder created >2.0D "Dog Ears" and >60X heel cracks under TM 750-2069.',
      commodityId: 'discrete',
      hybridConfigId: null,
      defectIds: ['heavy_dog_ears', 'wedge_heel_crack'],
      rootCauseOptions: [
        { id: 'heavy_overpower', label: 'Excessive ultrasonic power/force causing Al tool buildup & Dog Ears' },
        { id: 'eutectic_void', label: 'Au-Si preform oxidation on Cu-Mo tab' },
        { id: 'guard_ring', label: 'TM 2072 guard-ring diffusion drift' }
      ],
      correctRootCauseId: 'heavy_overpower',
      correctiveAction: 'Clean Al buildup from wedge tool, tune back to ideal V-groove (1.0D–2.0D), and enforce >60X heel-crack verification.'
    },
    {
      id: 'wafer_probe_purple_plague',
      title: 'Excursion #8: Probe Overdrive & Group B "Purple Plague" Bake',
      lotBrief: 'Lot 2557 QML-V Monolithic ASICs — Wafer-probe overdrive (<75% undisturbed) & cold balls failed ASTM F 1269-89 shear and +300°C 1-hr Group B bake.',
      commodityId: 'monolithic',
      hybridConfigId: null,
      defectIds: ['excessive_probe_disturbed', 'undersized_ball'],
      rootCauseOptions: [
        { id: 'probe_cold', label: 'Wafer-probe overdrive tearing Al pads + under-powered Au ball bonds' },
        { id: 'laser_kerf', label: 'Thin-film resistor laser overcut' },
        { id: 'toroid_cure', label: 'Toroid staking epoxy over-cure' }
      ],
      correctRootCauseId: 'probe_cold',
      correctiveAction: 'Reduce probe overdrive to preserve >=75% undisturbed pad metal, increase ball energy (>2.0D), and verify 80% IMC via KOH etch.'
    },
    {
      id: 'compound_xaxis_rework',
      title: 'Excursion #9: Unauthorized Bimetallic Rework & Toroid Staking Crack',
      lotBrief: 'Lot 2561 Class K DC-DC Converters — Operator placed Au security balls on Al stitches (<75%), skidded X-axis crescents, and over-cured toroid staking.',
      commodityId: 'hybrid',
      hybridConfigId: 'power_dc_dc',
      defectIds: ['bad_compound_bond', 'xaxis_skidded_crescent', 'toroid_staking_crack'],
      rootCauseOptions: [
        { id: 'rework_axis', label: 'Unauthorized bimetallic rework + X-axis (3-to-9) skidding + brittle staking' },
        { id: 'probe_mark', label: 'Acceptable probe marks inside Al window' },
        { id: 'seal_tarnish', label: 'Minor non-particulate gold seal-ring tint' }
      ],
      correctRootCauseId: 'rework_axis',
      correctiveAction: 'Enforce monometallic >=75% compound rules (§3.1.5.4), rotate to Y-axis (6-to-12), re-stake toroid, and run Class K 100% NDBP (TM 2023) & PIND (TM 2020).'
    },
    {
      id: 'loop_height_nick_fault',
      title: 'Excursion #10: Capillary Loop-Height Drift & Wire Nicking',
      lotBrief: 'Lot 2570 Space QML-V ASICs — Worn ceramic capillary and Z-axis loop encoder fault produced towering lid-short loops and neck nicks.',
      commodityId: 'monolithic',
      hybridConfigId: null,
      defectIds: ['excessive_loop_height', 'wire_neck_nick'],
      rootCauseOptions: [
        { id: 'capillary_z_drift', label: 'Worn capillary inner chamfer nicking necks + Z-loop encoder runaway' },
        { id: 'benign_probe', label: 'Acceptable wafer-sort probe marks inside pad window' },
        { id: 'resin_stain', label: 'Light ceramic firing discoloration' }
      ],
      correctRootCauseId: 'capillary_z_drift',
      correctiveAction: 'Replace worn capillary, recalibrate Z-loop height profile, and run 100% NDBP (TM 2023) + TM 2010 oblique inspection.'
    },
    {
      id: 'plating_blister_lint',
      title: 'Excursion #11: Contaminated Ni Underplate & Cleanroom Lint',
      lotBrief: 'Lot 2574 Discrete Power MOSFETs — Outgassing Ni underplate blistered floor Au plating while torn wiper shed organic fiber FOD.',
      commodityId: 'discrete',
      hybridConfigId: null,
      defectIds: ['gold_plating_blister', 'organic_fiber_fod'],
      rootCauseOptions: [
        { id: 'ni_blister_wiper', label: 'Contaminated Ni/Au header plating blistering at +300°C + cleanroom wiper lint' },
        { id: 'eutectic_collar', label: 'Uniform golden Au-Si eutectic wetting collar' },
        { id: 'glass_chip', label: 'Minor <25% outer glass meniscus chip' }
      ],
      correctRootCauseId: 'ni_blister_wiper',
      correctiveAction: 'Quarantine header plating lot, switch to low-lint Class 100 wipers, and perform 100% pre-cap FOD/plating screen.'
    },
    {
      id: 'die_skew_passivation_peel',
      title: 'Excursion #12: Pick-and-Place Collet Slip & Nitride Peel',
      lotBrief: 'Lot 2582 Hybrid MCMs — Worn vacuum collet rotated ASIC >7° during epoxy attach and chipped/peeled Si₃N₄ passivation.',
      commodityId: 'hybrid',
      hybridConfigId: 'dual_asic_mcm',
      defectIds: ['die_rotation_misalign', 'passivation_crack_peel'],
      rootCauseOptions: [
        { id: 'collet_slip_peel', label: 'Worn pick-and-place collet skewing die >5° & cracking nitride glassivation' },
        { id: 'security_bond', label: 'Acceptable >=75% monometallic security bond' },
        { id: 'trim_kerf', label: 'Normal <40% resistor laser trim kerf' }
      ],
      correctRootCauseId: 'collet_slip_peel',
      correctiveAction: 'Replace rubber-tip collet, tighten die-attach rotation limit (<=5°), and reject any die with peeling glassivation.'
    }
  ];

  function getCommodityBondPairs(commodityId, hybridConfigId) {
    var pairs = [];
    var i;
    if (commodityId === 'monolithic') {
      // 16 perimeter IC pads (z=12.1) -> 16 gold shelf landing pads (z=10.1)
      for (i = 0; i < 16; i += 1) {
        var side = Math.floor(i / 4);
        var pos = ((i % 4) - 1.5) * 22;
        var pad = side === 0 ? { x: pos, y: -40, z: 12.2 }
          : side === 1 ? { x: 40, y: pos, z: 12.2 }
            : side === 2 ? { x: pos, y: 40, z: 12.2 }
              : { x: -40, y: pos, z: 12.2 };
        var post = side === 0 ? { x: pos * 1.48, y: -82, z: 10.2 }
          : side === 1 ? { x: 82, y: pos * 1.48, z: 10.2 }
            : side === 2 ? { x: pos * 1.48, y: 82, z: 10.2 }
              : { x: -82, y: pos * 1.48, z: 10.2 };
        pairs.push({ idx: i, side: side, pad: pad, post: post, wireType: 'au' });
      }
      return pairs;
    }

    if (commodityId === 'hybrid') {
      var hCfg = hybridConfigId || 'dual_asic_mcm';
      if (hCfg === 'power_dc_dc') {
        // 14 bonds: 7 from PWM IC (-66,-24) + 7 heavy Al bonds from Power MOSFET (44,-22)
        for (i = 0; i < 14; i += 1) {
          var isPwm = i < 7;
          var dCx = isPwm ? -66 : 44;
          var locP = i % 7;
          var isTopP = locP < 4;
          var colP = isTopP ? ((locP - 1.5) * 14) : ((locP - 5) * 18);
          var pY = -22 + (isTopP ? -18 : 18);
          pairs.push({
            idx: i,
            dieIndex: isPwm ? 0 : 1,
            pad: { x: dCx + colP, y: pY, z: 13.7 },
            post: { x: dCx + colP * 1.2, y: isTopP ? -66 : 8, z: 6.3 },
            wireType: isPwm ? 'au' : 'al'
          });
        }
        return pairs;
      }
      if (hCfg === 'rf_microwave_ltcc') {
        // 14 Au bonds: 7 from GaAs MMIC #1 (-58,0) + 7 from GaAs MMIC #2 (54,0)
        for (i = 0; i < 14; i += 1) {
          var isG1 = i < 7;
          var gCx = isG1 ? -58 : 54;
          var locR = i % 7;
          var isTopR = locR < 4;
          var colR = isTopR ? ((locR - 1.5) * 13) : ((locR - 5) * 16);
          pairs.push({
            idx: i,
            dieIndex: isG1 ? 0 : 1,
            pad: { x: gCx + colR, y: isTopR ? -17 : 17, z: 12.2 },
            post: { x: gCx + colR * 1.22, y: isTopR ? -46 : 44, z: 6.3 },
            wireType: 'au'
          });
        }
        return pairs;
      }
      if (hCfg === 'quad_sensor_afe') {
        // 14 Au bonds across 4 precision dice with generous center channel (-48 vs +46)
        var qDice = [
          { cx: -72, cy: -48, count: 4 },
          { cx: 0, cy: -48, count: 4 },
          { cx: -72, cy: 46, count: 3 },
          { cx: 0, cy: 46, count: 3 }
        ];
        var qIdx = 0;
        qDice.forEach(function (qd, dIdx) {
          for (var k = 0; k < qd.count; k += 1) {
            var isTopQ = k < 2;
            var offQ = isTopQ
              ? ((k - 0.5) * 16)
              : (qd.count === 4 ? ((k - 2.5) * 16) : 0);
            pairs.push({
              idx: qIdx++,
              dieIndex: dIdx,
              pad: { x: qd.cx + offQ, y: qd.cy + (isTopQ ? -13 : 13), z: 12.2 },
              post: { x: qd.cx + offQ * 1.15, y: qd.cy + (isTopQ ? -32 : 30), z: 6.3 },
              wireType: 'au'
            });
          }
        });
        return pairs;
      }
      // dual_asic_mcm (default): 7 Au from Left ASIC (-56,-18), 7 Al from Right Driver (52,-18)
      for (i = 0; i < 14; i += 1) {
        var dieX = i < 7 ? -56 : 52;
        var loc = i % 7;
        var isTop = loc < 4;
        var colOff = isTop ? ((loc - 1.5) * 14) : ((loc - 5) * 18);
        var padY = -18 + (isTop ? -20 : 20);
        var postX = dieX + colOff * 1.25;
        var postY = isTop ? -66 : 8;
        pairs.push({
          idx: i,
          dieIndex: i < 7 ? 0 : 1,
          pad: { x: dieX + colOff, y: padY, z: 13.7 },
          post: { x: postX, y: postY, z: 6.3 },
          wireType: i < 7 ? 'au' : 'al'
        });
      }
      return pairs;
    }

    if (commodityId === 'oscillator') {
      // 8 Au bonds from Oscillator IC (-58, 0, z=12.2) -> gold shelf pads (z=8.2)
      for (i = 0; i < 8; i += 1) {
        var isLeft = i % 2 === 0;
        var rowY = -24 + Math.floor(i / 2) * 16;
        var px = -58 + (isLeft ? -19 : 19);
        var postX = isLeft ? -98 : -20;
        pairs.push({
          idx: i,
          pad: { x: px, y: rowY, z: 12.2 },
          post: { x: postX, y: rowY, z: 8.2 },
          wireType: 'au'
        });
      }
      return pairs;
    }

    // discrete MOSFET: 6 heavy Al source wedge wires + 1 gate Al wire -> glass-sealed hermetic posts (z=11.2)
    for (i = 0; i < 7; i += 1) {
      var isGate = i === 6;
      var sx = isGate ? -44 : (-36 + i * 15);
      var sy = isGate ? 34 : -14;
      var px = isGate ? -78 : (-42 + i * 17);
      var py = isGate ? 34 : -76;
      pairs.push({
        idx: i,
        isGate: isGate,
        pad: { x: sx, y: sy, z: 14.2 },
        post: { x: px, y: py, z: 11.2 },
        wireType: 'al'
      });
    }
    return pairs;
  }

  function getCommodityById(id) {
    for (var i = 0; i < COMMODITIES.length; i += 1) {
      if (COMMODITIES[i].id === id) return COMMODITIES[i];
    }
    return COMMODITIES[0];
  }

  function getDefectById(id) {
    for (var i = 0; i < DEFECT_CATALOG.length; i += 1) {
      if (DEFECT_CATALOG[i].id === id) return DEFECT_CATALOG[i];
    }
    return null;
  }

  function getDefectsForCommodity(commodityId) {
    return DEFECT_CATALOG.filter(function (d) {
      return d.commodities.indexOf(commodityId) !== -1;
    });
  }

  function getCommodityAnatomy(commodityId, hybridConfigId) {
    if (commodityId === 'oscillator') {
      return [
        { id: 'ic', label: 'Pierce IC Die', x: -66, y: 12, z: 12, zoneMag: 75, zoneTilt: 25 },
        { id: 'wires', label: 'Au Bond Wires', x: -22, y: -22, z: 16, zoneMag: 95, zoneTilt: 55 },
        { id: 'cap', label: '0402 Cap (Sn-Pb Solder)', x: -58, y: 58, z: 15, zoneMag: 95, zoneTilt: 35 },
        { id: 'quartz', label: 'AT-Cut Quartz Blank', x: 20, y: -26, z: 22, zoneMag: 75, zoneTilt: 32 },
        { id: 'electrode', label: 'Keyhole Au Electrode', x: 42, y: 8, z: 22, zoneMag: 85, zoneTilt: 25 },
        { id: 'lclip', label: 'Left Spring Clip & Ag-Epoxy', x: 2, y: 0, z: 22, zoneMag: 105, zoneTilt: 42 },
        { id: 'rclip', label: 'Right Spring Clip', x: 78, y: 0, z: 22, zoneMag: 105, zoneTilt: 45 },
        { id: 'ring', label: 'Au Seal Ring', x: 128, y: -50, z: 36, zoneMag: 75, zoneTilt: 32 }
      ];
    }
    if (commodityId === 'hybrid') {
      var hCfg = hybridConfigId || 'dual_asic_mcm';
      if (hCfg === 'power_dc_dc') {
        return [
          { id: 'pwm', label: 'PWM Controller IC', x: -66, y: -22, z: 14, zoneMag: 80, zoneTilt: 28 },
          { id: 'fet', label: 'Power MOSFET Die', x: 44, y: -22, z: 14, zoneMag: 80, zoneTilt: 28 },
          { id: 'toroid', label: 'Wound Ferrite Toroid', x: -64, y: 46, z: 22, zoneMag: 90, zoneTilt: 42 },
          { id: 'bulk1', label: 'Bulk MLCC (Solder Fillet)', x: 6, y: 46, z: 16, zoneMag: 100, zoneTilt: 38 },
          { id: 'csres', label: 'Current-Sense Resistor', x: 66, y: 46, z: 12, zoneMag: 105, zoneTilt: 25 },
          { id: 'aln', label: 'AlN Power Substrate', x: 0, y: -62, z: 6, zoneMag: 55, zoneTilt: 28 }
        ];
      }
      if (hCfg === 'rf_microwave_ltcc') {
        return [
          { id: 'gaas1', label: 'GaAs MMIC #1', x: -58, y: 0, z: 12, zoneMag: 85, zoneTilt: 28 },
          { id: 'gaas2', label: 'GaAs MMIC #2', x: 54, y: 0, z: 12, zoneMag: 85, zoneTilt: 28 },
          { id: 'stub', label: '50Ω Microstrip Stub', x: -2, y: -60, z: 7, zoneMag: 85, zoneTilt: 22 },
          { id: 'byp', label: 'Ag-Epoxy Bypass Cap', x: -58, y: 60, z: 14, zoneMag: 105, zoneTilt: 35 },
          { id: 'tan', label: 'TaN Thin-Film Resistor', x: 54, y: 60, z: 11, zoneMag: 105, zoneTilt: 24 },
          { id: 'glass', label: 'RF Coax Feedthroughs', x: -100, y: -82, z: 6, zoneMag: 95, zoneTilt: 40 }
        ];
      }
      if (hCfg === 'quad_sensor_afe') {
        return [
          { id: 'adc1', label: 'Precision Op-Amp #1', x: -72, y: -48, z: 12, zoneMag: 85, zoneTilt: 28 },
          { id: 'adc2', label: '16-Bit ADC Die', x: 0, y: -48, z: 12, zoneMag: 85, zoneTilt: 28 },
          { id: 'jfet', label: 'Matched JFET Pair', x: -72, y: 46, z: 12, zoneMag: 85, zoneTilt: 28 },
          { id: 'rbank', label: 'Precision Resistor Bank', x: 76, y: -12, z: 12, zoneMag: 95, zoneTilt: 25 },
          { id: 'mlcc', label: 'Solder MLCC Filter', x: 76, y: 46, z: 15, zoneMag: 105, zoneTilt: 35 },
          { id: 'glass', label: 'Glass Feedthroughs', x: -60, y: -82, z: 6, zoneMag: 95, zoneTilt: 40 }
        ];
      }
      return [
        { id: 'ic1', label: 'Active IC #1', x: -56, y: -18, z: 14, zoneMag: 80, zoneTilt: 28 },
        { id: 'ic2', label: 'Active IC #2', x: 52, y: -18, z: 14, zoneMag: 80, zoneTilt: 28 },
        { id: 'sub', label: '96% Alumina Substrate', x: 0, y: -60, z: 6, zoneMag: 55, zoneTilt: 28 },
        { id: 'mlcc', label: 'MLCC (Sn-Pb Solder)', x: -58, y: 48, z: 15, zoneMag: 100, zoneTilt: 38 },
        { id: 'res', label: 'Resistor (Ag-Epoxy)', x: 36, y: 48, z: 11, zoneMag: 105, zoneTilt: 22 },
        { id: 'glass', label: 'Glass Feedthroughs', x: -60, y: -82, z: 6, zoneMag: 95, zoneTilt: 40 }
      ];
    }
    if (commodityId === 'discrete') {
      return [
        { id: 'mosfet', label: 'Power MOSFET Die', x: 0, y: 12, z: 14, zoneMag: 70, zoneTilt: 25 },
        { id: 'gate', label: 'Gate Runner', x: 0, y: 12, z: 15, zoneMag: 85, zoneTilt: 20 },
        { id: 'alwire', label: 'Heavy Al Wedge Bonds', x: 0, y: -52, z: 18, zoneMag: 85, zoneTilt: 58 },
        { id: 'cumo', label: 'Cu-Mo Spreader', x: -68, y: 52, z: 5, zoneMag: 75, zoneTilt: 35 },
        { id: 'post', label: 'Glass Feedthrough Post', x: -74, y: -62, z: 11, zoneMag: 95, zoneTilt: 42 }
      ];
    }
    return [
      { id: 'die', label: 'VLSI Silicon Die', x: 0, y: 0, z: 12, zoneMag: 70, zoneTilt: 25 },
      { id: 'wires', label: 'Au Wire Bonds', x: 56, y: -24, z: 18, zoneMag: 90, zoneTilt: 58 },
      { id: 'shelf', label: 'Alumina Bond Shelf', x: -90, y: -86, z: 10, zoneMag: 80, zoneTilt: 38 },
      { id: 'ring', label: 'Au Seal Ring', x: 118, y: -50, z: 30, zoneMag: 75, zoneTilt: 32 }
    ];
  }

  function getCommodityZones(commodityId, hybridConfigId) {
    return getCommodityAnatomy(commodityId, hybridConfigId).slice(0, 6);
  }

  function computeDefectWorldPos(commodityId, defectId, rng, hybridConfigId, usedPairIndices) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    var pick = function (arr) { return arr[Math.floor(rand() * arr.length)]; };
    var pairs = getCommodityBondPairs(commodityId, hybridConfigId);
    var used = Array.isArray(usedPairIndices) ? usedPairIndices : [];
    var avail = pairs.filter(function (pr) { return used.indexOf(pr.idx) === -1; });
    var poolPairs = avail.length ? avail : pairs;
    var pair = poolPairs[Math.floor(rand() * poolPairs.length)];

    // Wire-bond / pad / loop defects map directly onto exact bond pair coordinates
    if (defectId === 'heavy_dog_ears' && commodityId === 'hybrid') {
      var alPairs = poolPairs.filter(function (pr) { return pr.wireType === 'al'; });
      if (!alPairs.length) alPairs = pairs.filter(function (pr) { return pr.wireType === 'al'; });
      if (alPairs.length) pair = alPairs[Math.floor(rand() * alPairs.length)];
    } else if ((defectId === 'golf_club_exit' || defectId === 'undersized_ball') && commodityId === 'hybrid') {
      var auPairs = poolPairs.filter(function (pr) { return pr.wireType === 'au'; });
      if (!auPairs.length) auPairs = pairs.filter(function (pr) { return pr.wireType === 'au'; });
      if (auPairs.length) pair = auPairs[Math.floor(rand() * auPairs.length)];
    }

    if (defectId === 'ball_oversquash' || defectId === 'ball_offpad' || defectId === 'illegal_rebond' || defectId === 'passivation_corrosion' || defectId === 'golf_club_exit' || defectId === 'undersized_ball' || defectId === 'excessive_probe_disturbed' || defectId === 'heavy_dog_ears' || defectId === 'purple_plague_imc' || defectId === 'misaligned_passivation_window' || defectId === 'al_wedge_tool_mark') {
      return { worldPos: { x: pair.pad.x, y: pair.pad.y, z: pair.pad.z + 1 }, targetIdx: pair.idx };
    }
    if (defectId === 'wedge_heel_crack' || defectId === 'long_pigtail' || defectId === 'bad_compound_bond' || defectId === 'xaxis_skidded_crescent' || defectId === 'bond_on_die_mount') {
      return { worldPos: { x: pair.post.x, y: pair.post.y, z: pair.post.z + 1 }, targetIdx: pair.idx };
    }
    if (defectId === 'wire_neck_nick') {
      return {
        worldPos: {
          x: pair.pad.x + (pair.post.x - pair.pad.x) * 0.28,
          y: pair.pad.y + (pair.post.y - pair.pad.y) * 0.28,
          z: Math.max(pair.pad.z, pair.post.z) + 7
        },
        targetIdx: pair.idx
      };
    }
    if (defectId === 'no_stress_relief_taut') {
      return {
        worldPos: {
          x: (pair.pad.x + pair.post.x) * 0.5,
          y: (pair.pad.y + pair.post.y) * 0.5,
          z: (pair.pad.z + pair.post.z) * 0.5 + 1
        },
        targetIdx: pair.idx
      };
    }
    if (defectId === 'excessive_loop_height') {
      return {
        worldPos: {
          x: (pair.pad.x + pair.post.x) * 0.5,
          y: (pair.pad.y + pair.post.y) * 0.5,
          z: Math.max(pair.pad.z, pair.post.z) + 18
        },
        targetIdx: pair.idx
      };
    }
    if (defectId === 'sagging_loop' || defectId === 'crossing_wires' || defectId === 'missing_lifted_wire' || defectId === 'swept_bowed_wire') {
      return {
        worldPos: {
          x: (pair.pad.x + pair.post.x) * 0.5,
          y: (pair.pad.y + pair.post.y) * 0.5,
          z: Math.max(pair.pad.z, pair.post.z) + 6
        },
        targetIdx: pair.idx
      };
    }

    if (commodityId === 'monolithic') {
      if (defectId === 'metal_scratch') {
        return { worldPos: { x: 4, y: 0, z: 12.4 }, targetIdx: 0 };
      }
      if (defectId === 'metal_bridging') {
        return { worldPos: { x: -8, y: -2, z: 12.4 }, targetIdx: 0 };
      }
      if (defectId === 'passivation_crack_peel') {
        return { worldPos: { x: -14, y: 14, z: 13 }, targetIdx: 0 };
      }
      if (defectId === 'oxide_pinhole_void') {
        return { worldPos: { x: 16, y: -12, z: 13 }, targetIdx: 0 };
      }
      if (defectId === 'die_rotation_misalign') {
        return { worldPos: { x: 0, y: 0, z: 12 }, targetIdx: 0 };
      }
      if (defectId === 'gold_plating_blister') {
        return { worldPos: { x: 60, y: -48, z: 3.4 }, targetIdx: 0 };
      }
      if (defectId === 'organic_fiber_fod') {
        return { worldPos: { x: -62, y: 48, z: 3 }, targetIdx: 0 };
      }
      if (defectId === 'epoxy_bleedout') {
        return { worldPos: { x: 46, y: 46, z: 10 }, targetIdx: 0 };
      }
      if (defectId === 'die_edge_crack' || defectId === 'insufficient_fillet') {
        return { worldPos: { x: pick([-48, 48]), y: pick([-42, 42]), z: 8 }, targetIdx: 0 };
      }
      if (defectId === 'seal_ring_contamination') {
        return { worldPos: { x: 112, y: -22, z: 30 }, targetIdx: 0 };
      }
      if (defectId === 'seal_ring_corner_crack') {
        return { worldPos: { x: 108, y: -108, z: 30 }, targetIdx: 0 };
      }
      if (defectId === 'dendrite_migration') {
        return { worldPos: { x: -12, y: 26, z: 12.6 }, targetIdx: 0 };
      }
      if (defectId === 'wafer_reject_ink_spot') {
        return { worldPos: { x: 14, y: -10, z: 12.6 }, targetIdx: 0 };
      }
      return { worldPos: { x: pick([-64, 64]), y: pick([-58, 58]), z: 4 }, targetIdx: 0 };
    }

    if (commodityId === 'hybrid') {
      var hc = hybridConfigId || 'dual_asic_mcm';
      if (defectId === 'passive_misalign_crack') {
        if (hc === 'power_dc_dc') return { worldPos: { x: 6, y: 46, z: 15 }, targetIdx: 0 };
        if (hc === 'rf_microwave_ltcc') return { worldPos: { x: -58, y: 60, z: 14 }, targetIdx: 0 };
        if (hc === 'quad_sensor_afe') return { worldPos: { x: 76, y: 46, z: 15 }, targetIdx: 0 };
        return { worldPos: { x: -58, y: 48, z: 14 }, targetIdx: 0 };
      }
      if (defectId === 'resistor_trim_overcut') {
        if (hc === 'power_dc_dc') return { worldPos: { x: 66, y: 46, z: 12 }, targetIdx: 0 };
        if (hc === 'rf_microwave_ltcc') return { worldPos: { x: 54, y: 60, z: 11 }, targetIdx: 0 };
        if (hc === 'quad_sensor_afe') return { worldPos: { x: 76, y: -12, z: 12 }, targetIdx: 0 };
        return { worldPos: { x: 36, y: 48, z: 12 }, targetIdx: 0 };
      }
      if (defectId === 'metal_scratch') {
        if (hc === 'power_dc_dc') return { worldPos: { x: -64, y: -22, z: 13.8 }, targetIdx: 0 };
        if (hc === 'rf_microwave_ltcc') return { worldPos: { x: -56, y: 0, z: 12.4 }, targetIdx: 0 };
        if (hc === 'quad_sensor_afe') return { worldPos: { x: -70, y: -48, z: 12.4 }, targetIdx: 0 };
        return { worldPos: { x: -54, y: -18, z: 13.8 }, targetIdx: 0 };
      }
      if (defectId === 'metal_bridging') {
        if (hc === 'power_dc_dc') return { worldPos: { x: -70, y: -24, z: 13.8 }, targetIdx: 0 };
        if (hc === 'rf_microwave_ltcc') return { worldPos: { x: -62, y: -2, z: 12.4 }, targetIdx: 0 };
        if (hc === 'quad_sensor_afe') return { worldPos: { x: -75, y: -50, z: 12.4 }, targetIdx: 0 };
        return { worldPos: { x: -60, y: -20, z: 13.8 }, targetIdx: 0 };
      }
      if (defectId === 'epoxy_bleedout') {
        if (hc === 'quad_sensor_afe') return { worldPos: { x: -52, y: -14, z: 10 }, targetIdx: 0 };
        if (hc === 'rf_microwave_ltcc') return { worldPos: { x: -32, y: 20, z: 10 }, targetIdx: 0 };
        if (hc === 'power_dc_dc') return { worldPos: { x: -42, y: 0, z: 10 }, targetIdx: 0 };
        return { worldPos: { x: -28, y: 7, z: 10 }, targetIdx: 0 };
      }
      if (defectId === 'die_edge_crack' || defectId === 'insufficient_fillet') {
        return { worldPos: { x: hc === 'quad_sensor_afe' ? -50 : -28, y: hc === 'rf_microwave_ltcc' ? 0 : -18, z: 10 }, targetIdx: 0 };
      }
      if (defectId === 'substrate_crack') {
        return { worldPos: { x: -4, y: -12, z: 7 }, targetIdx: 0 };
      }
      if (defectId === 'seal_ring_contamination') {
        return { worldPos: { x: 136, y: -22, z: 34 }, targetIdx: 0 };
      }
      if (defectId === 'seal_ring_corner_crack') {
        return { worldPos: { x: 130, y: -106, z: 30 }, targetIdx: 0 };
      }
      if (defectId === 'dendrite_migration') {
        return { worldPos: { x: -56, y: -2, z: 14 }, targetIdx: 0 };
      }
      if (defectId === 'wafer_reject_ink_spot') {
        return { worldPos: { x: 48, y: -14, z: 14 }, targetIdx: 0 };
      }
      if (defectId === 'tin_whisker') {
        return { worldPos: { x: 52, y: 56, z: 10 }, targetIdx: 0 };
      }
      if (defectId === 'tilted_tombstone_passive') {
        return { worldPos: { x: 38, y: 56, z: 12 }, targetIdx: 0 };
      }
      if (defectId === 'dewetted_solder_fillet') {
        if (hc === 'power_dc_dc') return { worldPos: { x: -8, y: 46, z: 12 }, targetIdx: 0 };
        if (hc === 'quad_sensor_afe') return { worldPos: { x: 62, y: 46, z: 12 }, targetIdx: 0 };
        return { worldPos: { x: -72, y: 48, z: 12 }, targetIdx: 0 };
      }
      if (defectId === 'solder_bridge_splash') {
        return { worldPos: { x: -24, y: 68, z: 7 }, targetIdx: 0 };
      }
      if (defectId === 'glass_meniscus_crack') {
        return { worldPos: { x: -60, y: -82, z: 7 }, targetIdx: 0 };
      }
      if (defectId === 'gold_ribbon_lift') {
        return { worldPos: { x: -20, y: 0, z: 12 }, targetIdx: 0 };
      }
      if (defectId === 'toroid_staking_crack') {
        if (hc === 'power_dc_dc') return { worldPos: { x: -64, y: 46, z: 8 }, targetIdx: 0 };
        return { worldPos: { x: 36, y: 48, z: 8 }, targetIdx: 0 };
      }
      if (defectId === 'passivation_crack_peel') {
        return { worldPos: { x: hc === 'quad_sensor_afe' ? -68 : -54, y: hc === 'rf_microwave_ltcc' ? -4 : -22, z: 14 }, targetIdx: 0 };
      }
      if (defectId === 'oxide_pinhole_void') {
        return { worldPos: { x: hc === 'quad_sensor_afe' ? -58 : -44, y: hc === 'rf_microwave_ltcc' ? 6 : -14, z: 14 }, targetIdx: 0 };
      }
      if (defectId === 'die_rotation_misalign') {
        return { worldPos: { x: hc === 'quad_sensor_afe' ? -64 : (hc === 'power_dc_dc' ? -66 : -52), y: hc === 'rf_microwave_ltcc' ? 0 : -20, z: 12 }, targetIdx: 0 };
      }
      if (defectId === 'gold_plating_blister') {
        return { worldPos: { x: 96, y: -56, z: 7 }, targetIdx: 0 };
      }
      if (defectId === 'organic_fiber_fod') {
        return { worldPos: { x: 22, y: -62, z: 7 }, targetIdx: 0 };
      }
      if (defectId === 'substrate_metallization_void') {
        if (hc === 'power_dc_dc') return { worldPos: { x: 8, y: 14, z: 7 }, targetIdx: 0 };
        if (hc === 'rf_microwave_ltcc') return { worldPos: { x: 42, y: 0, z: 7 }, targetIdx: 0 };
        return { worldPos: { x: -18, y: 20, z: 7 }, targetIdx: 0 };
      }
      return { worldPos: { x: pick([-10, 86]), y: pick([26, 62]), z: 7 }, targetIdx: 0 };
    }

    if (commodityId === 'oscillator') {
      if (defectId === 'crystal_blank_chip') {
        return { worldPos: { x: 64, y: -22, z: 21 }, targetIdx: 0 };
      }
      if (defectId === 'quartz_surface_haze') {
        return { worldPos: { x: 35, y: 6, z: 21 }, targetIdx: 0 };
      }
      if (defectId === 'tilted_tombstone_passive') {
        return { worldPos: { x: -58, y: 56, z: 13 }, targetIdx: 0 };
      }
      if (defectId === 'tin_whisker') {
        return { worldPos: { x: -42, y: 56, z: 11 }, targetIdx: 0 };
      }
      if (defectId === 'seal_ring_corner_crack') {
        return { worldPos: { x: 116, y: -90, z: 28 }, targetIdx: 0 };
      }
      if (defectId === 'dendrite_migration') {
        return { worldPos: { x: -52, y: 12, z: 12.6 }, targetIdx: 0 };
      }
      if (defectId === 'crystal_epoxy_bridging') {
        return { worldPos: { x: 10, y: 0, z: 21 }, targetIdx: 0 };
      }
      if (defectId === 'crystal_clip_tilt') {
        return { worldPos: { x: 74, y: 0, z: 15 }, targetIdx: 0 };
      }
      if (defectId === 'passive_misalign_crack' || defectId === 'dewetted_solder_fillet') {
        return { worldPos: { x: -58, y: 58, z: 10 }, targetIdx: 0 };
      }
      if (defectId === 'solder_bridge_splash') {
        return { worldPos: { x: -32, y: 58, z: 9 }, targetIdx: 0 };
      }
      if (defectId === 'passivation_crack_peel') {
        return { worldPos: { x: -58, y: -6, z: 13 }, targetIdx: 0 };
      }
      if (defectId === 'gold_plating_blister') {
        return { worldPos: { x: 46, y: 60, z: 3.4 }, targetIdx: 0 };
      }
      if (defectId === 'organic_fiber_fod') {
        return { worldPos: { x: -24, y: 54, z: 8.2 }, targetIdx: 0 };
      }
      if (defectId === 'metal_scratch') {
        return { worldPos: { x: -56, y: 0, z: 12.4 }, targetIdx: 0 };
      }
      if (defectId === 'die_edge_crack' || defectId === 'insufficient_fillet' || defectId === 'epoxy_bleedout') {
        return { worldPos: { x: -58, y: 0, z: 12 }, targetIdx: 0 };
      }
      if (defectId === 'seal_ring_contamination') {
        return { worldPos: { x: 122, y: -22, z: 36 }, targetIdx: 0 };
      }
      return { worldPos: { x: -24, y: 58, z: 8.2 }, targetIdx: 0 };
    }

    // discrete MOSFET
    if (defectId === 'metal_scratch') {
      return { worldPos: { x: 5, y: 12, z: 14.4 }, targetIdx: 0 };
    }
    if (defectId === 'metal_bridging') {
      return { worldPos: { x: -9, y: 7, z: 14.4 }, targetIdx: 0 };
    }
    if (defectId === 'oxide_pinhole_void') {
      return { worldPos: { x: 14, y: 16, z: 15 }, targetIdx: 0 };
    }
    if (defectId === 'die_rotation_misalign') {
      return { worldPos: { x: 0, y: 12, z: 14 }, targetIdx: 0 };
    }
    if (defectId === 'gold_plating_blister') {
      return { worldPos: { x: 76, y: -52, z: 8.2 }, targetIdx: 0 };
    }
    if (defectId === 'organic_fiber_fod') {
      return { worldPos: { x: -76, y: 52, z: 8.2 }, targetIdx: 0 };
    }
    if (defectId === 'die_edge_crack' || defectId === 'insufficient_fillet') {
      return { worldPos: { x: 56, y: 10, z: 10 }, targetIdx: 0 };
    }
    if (defectId === 'glass_meniscus_crack') {
      return { worldPos: { x: -42, y: -76, z: 4 }, targetIdx: 0 };
    }
    if (defectId === 'seal_ring_contamination') {
      return { worldPos: { x: 116, y: -22, z: 34 }, targetIdx: 0 };
    }
    return { worldPos: { x: pick([-72, 72]), y: pick([-52, 52]), z: 6 }, targetIdx: 0 };
  }

  var SUBTLETY_TIERS = [
    {
      id: 'realistic',
      name: 'Realistic Cleanroom',
      offpadShift: 2.05,
      offpadShiftMil: 2.55,
      oversquashR: 3.65,
      sweepAmp: 9.2,
      sagDrop: 2.35,
      pigtailLen: 7.4,
      fodScale: 0.62,
      crackScale: 0.62,
      scratchScale: 0.65,
      bleedScale: 0.65,
      corrScale: 0.68
    },
    {
      id: 'marginal',
      name: 'Marginal / Expert',
      offpadShift: 1.65,
      offpadShiftMil: 2.25,
      oversquashR: 3.32,
      sweepAmp: 6.8,
      sagDrop: 1.75,
      pigtailLen: 5.8,
      fodScale: 0.44,
      crackScale: 0.44,
      scratchScale: 0.48,
      bleedScale: 0.48,
      corrScale: 0.50
    },
    {
      id: 'training',
      name: 'Training / Textbook',
      offpadShift: 2.85,
      offpadShiftMil: 3.25,
      oversquashR: 4.35,
      sweepAmp: 14.5,
      sagDrop: 3.5,
      pigtailLen: 10.5,
      fodScale: 0.95,
      crackScale: 0.92,
      scratchScale: 0.95,
      bleedScale: 0.92,
      corrScale: 0.92
    }
  ];

  function getSubtletyTier(id) {
    for (var i = 0; i < SUBTLETY_TIERS.length; i += 1) {
      if (SUBTLETY_TIERS[i].id === id) return SUBTLETY_TIERS[i];
    }
    return SUBTLETY_TIERS[0];
  }

  var DIE_PALETTES = [
    { id: 'cobalt_si3n4', top: '#1e3a5f', dark: '#172554', bus: 'rgba(226, 232, 240, 0.62)', cell: 'rgba(56, 189, 248, 0.15)', sheenA: 'rgba(167, 243, 208, 0.14)', sheenB: 'rgba(192, 132, 252, 0.12)' },
    { id: 'violet_nitride', top: '#2e2a62', dark: '#1e1b4b', bus: 'rgba(224, 231, 255, 0.58)', cell: 'rgba(167, 139, 250, 0.16)', sheenA: 'rgba(196, 181, 253, 0.16)', sheenB: 'rgba(56, 189, 248, 0.12)' },
    { id: 'teal_oxide', top: '#16444b', dark: '#0f2f36', bus: 'rgba(209, 250, 229, 0.58)', cell: 'rgba(52, 211, 153, 0.15)', sheenA: 'rgba(110, 231, 183, 0.15)', sheenB: 'rgba(250, 204, 21, 0.10)' },
    { id: 'slate_metal', top: '#243247', dark: '#172030', bus: 'rgba(241, 245, 249, 0.64)', cell: 'rgba(148, 163, 184, 0.16)', sheenA: 'rgba(226, 232, 240, 0.14)', sheenB: 'rgba(56, 189, 248, 0.10)' },
    { id: 'bronze_poly', top: '#3f2f26', dark: '#271c16', bus: 'rgba(254, 243, 199, 0.60)', cell: 'rgba(251, 191, 36, 0.14)', sheenA: 'rgba(253, 230, 138, 0.15)', sheenB: 'rgba(244, 114, 182, 0.10)' }
  ];

  var CERAMIC_STYLES = [
    { id: 'alumina_cool', top: '#dbe3ee', side: '#94a3b8', stroke: '#64748b' },
    { id: 'alumina_ivory', top: '#dfd8c8', side: '#a89f8d', stroke: '#78716c' },
    { id: 'htcc_slate', top: '#64748b', side: '#475569', stroke: '#334155' },
    { id: 'aln_pale', top: '#cfdbe4', side: '#8ba0b2', stroke: '#64748b' }
  ];

  var DIE_LAYOUTS = ['sram_quad', 'mixed_signal', 'gate_array', 'power_pmic'];
  var DIE_CODES = ['REV 4B', 'M883-14', 'L72-C', 'D9A-02', 'Q51-V', 'K38-H'];

  function generateVisualProfile(commId, hybridConfigId, tier, subtletyId, rng) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    var pick = function (arr) { return arr[Math.floor(rand() * arr.length)]; };
    var pairs = getCommodityBondPairs(commId, hybridConfigId);
    var bondVariations = pairs.map(function () {
      var isMarginalBall = rand() < 0.16;
      var shiftMag = isMarginalBall ? (0.82 + rand() * 0.30) : (rand() * 0.46);
      var shiftAng = rand() * Math.PI * 2;
      return {
        ballOffX: Math.cos(shiftAng) * shiftMag,
        ballOffY: Math.sin(shiftAng) * shiftMag,
        ballScale: rand() < 0.14 ? (1.14 + rand() * 0.08) : (0.89 + rand() * 0.24),
        ballEcc: 0.92 + rand() * 0.16,
        ballRot: rand() * Math.PI,
        hasProbeMark: rand() < 0.56,
        probeOffX: (rand() - 0.5) * 1.8,
        probeOffY: (rand() - 0.5) * 1.8,
        probeAng: rand() * Math.PI,
        archHDelta: (rand() - 0.5) * 3.6,
        lateralSweep: (rand() - 0.5) * 4.0,
        stitchOffX: (rand() - 0.5) * 1.15,
        stitchOffY: (rand() - 0.5) * 1.15,
        tailLen: 1.2 + rand() * 1.65,
        offpadAngle: rand() * Math.PI * 2
      };
    });

    var fleckCount = 2 + Math.floor(rand() * 3);
    var benignFlecks = [];
    for (var fi = 0; fi < fleckCount; fi += 1) {
      benignFlecks.push({
        x: (rand() - 0.5) * 185,
        y: (rand() - 0.5) * 165,
        rx: 2.2 + rand() * 4.5,
        ry: 1.6 + rand() * 3.2,
        seed: rand() * 10
      });
    }

    return {
      diePalette: pick(DIE_PALETTES),
      dieLayout: pick(DIE_LAYOUTS),
      dieCode: pick(DIE_CODES),
      ceramicStyle: pick(CERAMIC_STYLES),
      floorStyle: rand() < 0.28 ? 'au_plated' : 'kovar_brushed',
      goldWarmth: 0.94 + rand() * 0.12,
      dieOffsetX: (rand() - 0.5) * 3.2,
      dieOffsetY: (rand() - 0.5) * 3.2,
      filletWidth: 4.1 + rand() * 2.2,
      filletAttachType: rand() < 0.72 ? 'epoxy' : 'eutectic',
      benignThinEdge: rand() < 0.42 ? Math.floor(rand() * 4) : -1,
      benignFlecks: benignFlecks,
      bondVariations: bondVariations,
      subtletyId: getSubtletyTier(subtletyId).id
    };
  }

  function generateUnitInstance(opts) {
    var o = opts || {};
    var rand = typeof o.rng === 'function' ? o.rng : Math.random;
    var commId = (o.commodityId && o.commodityId !== 'all')
      ? o.commodityId
      : COMMODITIES[Math.floor(rand() * COMMODITIES.length)].id;
    var comm = getCommodityById(commId);
    var tier = o.tier === 'mil' ? 'mil' : 'space';
    var forceState = o.forceState || 'random';
    var maxDefects = Math.max(1, Math.min(3, Number(o.maxDefects) || 2));

    var isPristine = false;
    if (forceState === 'pristine' || forceState === 'cosmetic_trap') isPristine = true;
    else if (forceState === 'random' && !o.forcedDefectId && !(Array.isArray(o.forcedDefectIds) && o.forcedDefectIds.length) && rand() < 0.30) isPristine = true;

    var hybridConfigId = null;
    var hybridConfig = null;
    if (comm.id === 'hybrid') {
      hybridConfigId = (o.hybridConfigId && o.hybridConfigId !== 'random')
        ? o.hybridConfigId
        : HYBRID_CONFIGS[Math.floor(rand() * HYBRID_CONFIGS.length)].id;
      hybridConfig = getHybridConfigById(hybridConfigId);
      hybridConfigId = hybridConfig.id;
    }

    var pool = getDefectsForCommodity(comm.id);
    var defects = [];
    var cosmeticAnomalies = [];

    if (isPristine) {
      var cosPool = getCosmeticAnomaliesForCommodity(comm.id);
      if (o.forcedCosmeticId) {
        var fc = getCosmeticAnomalyById(o.forcedCosmeticId);
        if (fc && fc.commodities.indexOf(comm.id) !== -1) cosmeticAnomalies.push(fc);
      } else if (forceState === 'cosmetic_trap' && cosPool.length) {
        cosmeticAnomalies.push(cosPool[Math.floor(rand() * cosPool.length)]);
      } else if (forceState === 'random' && cosPool.length && rand() < 0.55) {
        cosmeticAnomalies.push(cosPool[Math.floor(rand() * cosPool.length)]);
      }
    }

    if (!isPristine) {
      var usedPairIndices = [];
      var pushDefect = function (dObj) {
        if (!dObj || dObj.commodities.indexOf(comm.id) === -1) return;
        var fp = computeDefectWorldPos(comm.id, dObj.id, rand, hybridConfigId, usedPairIndices);
        if (typeof fp.targetIdx === 'number' && usedPairIndices.indexOf(fp.targetIdx) === -1) {
          usedPairIndices.push(fp.targetIdx);
        }
        defects.push({
          id: dObj.id,
          name: dObj.name,
          shortName: dObj.shortName,
          icon: dObj.icon,
          visualCue: dObj.visualCue,
          category: dObj.category,
          clause: dObj.clause,
          threshold: dObj.threshold,
          physics: dObj.physics,
          idealMag: dObj.idealMag,
          idealTilt: dObj.idealTilt,
          pinRadius: dObj.pinRadius,
          worldPos: fp.worldPos,
          targetIdx: fp.targetIdx
        });
      };
      if (Array.isArray(o.forcedDefectIds) && o.forcedDefectIds.length) {
        o.forcedDefectIds.slice(0, 3).forEach(function (did) {
          pushDefect(getDefectById(did));
        });
      } else if (o.forcedDefectId) {
        pushDefect(getDefectById(o.forcedDefectId));
      }
      if (!defects.length && pool.length) {
        var count = 1 + Math.floor(rand() * maxDefects);
        var copy = pool.slice();
        for (var i = copy.length - 1; i > 0; i -= 1) {
          var j = Math.floor(rand() * (i + 1));
          var tmp = copy[i];
          copy[i] = copy[j];
          copy[j] = tmp;
        }
        copy.slice(0, count).forEach(function (d) {
          pushDefect(d);
        });
      }
    }

    var snNum = 1000 + Math.floor(rand() * 9000);
    var dcWk = 10 + Math.floor(rand() * 42);
    var subTier = getSubtletyTier(o.subtlety);
    var visualProfile = generateVisualProfile(comm.id, hybridConfigId, tier, subTier.id, rand);
    return {
      serial: 'SN-' + snNum,
      lotCode: 'DC 25' + dcWk,
      commodityId: comm.id,
      commodity: comm,
      hybridConfigId: hybridConfigId,
      hybridConfig: hybridConfig,
      tier: tier,
      subtlety: subTier.id,
      subtletyTier: subTier,
      visualProfile: visualProfile,
      specLabel: tier === 'space' ? comm.specSpace : comm.specMil,
      isPristine: defects.length === 0,
      cosmeticAnomalies: cosmeticAnomalies,
      storyScenario: o.storyScenario || null,
      defects: defects
    };
  }

  function generateStoryUnit(scenarioId, tier, subtlety) {
    var sc = null;
    for (var i = 0; i < EXCURSION_SCENARIOS.length; i += 1) {
      if (EXCURSION_SCENARIOS[i].id === scenarioId) { sc = EXCURSION_SCENARIOS[i]; break; }
    }
    if (!sc) sc = EXCURSION_SCENARIOS[0];
    return generateUnitInstance({
      commodityId: sc.commodityId,
      hybridConfigId: sc.hybridConfigId,
      tier: tier || 'space',
      subtlety: subtlety || 'realistic',
      forceState: 'defective',
      forcedDefectIds: sc.defectIds,
      storyScenario: sc
    });
  }

  function encodeScenarioHash(cfg) {
    var c = cfg || {};
    var parts = ['v1', 'comm=' + (c.commodityId || 'monolithic')];
    if (c.commodityId === 'hybrid' && c.hybridConfigId) parts.push('hc=' + c.hybridConfigId);
    parts.push('tier=' + (c.tier === 'mil' ? 'mil' : 'space'));
    if (Array.isArray(c.defectIds) && c.defectIds.length) parts.push('def=' + c.defectIds.join(','));
    if (c.cosmeticId) parts.push('cos=' + c.cosmeticId);
    return '#scenario=' + encodeURIComponent(parts.join('|'));
  }

  function decodeScenarioHash(hashStr) {
    var raw = String(hashStr || '');
    var idx = raw.indexOf('#scenario=');
    if (idx === -1) return null;
    try {
      var decoded = decodeURIComponent(raw.slice(idx + 10));
      var tokens = decoded.split('|');
      var out = { commodityId: 'monolithic', hybridConfigId: 'dual_asic_mcm', tier: 'space', defectIds: [], cosmeticId: '' };
      tokens.forEach(function (t) {
        var eq = t.indexOf('=');
        if (eq === -1) return;
        var k = t.slice(0, eq);
        var v = t.slice(eq + 1);
        if (k === 'comm' && COMMODITIES.some(function (x) { return x.id === v; })) out.commodityId = v;
        if (k === 'hc' && HYBRID_CONFIGS.some(function (x) { return x.id === v; })) out.hybridConfigId = v;
        if (k === 'tier') out.tier = v === 'mil' ? 'mil' : 'space';
        if (k === 'def' && v) {
          out.defectIds = v.split(',').filter(function (id) { return Boolean(getDefectById(id)); }).slice(0, 3);
        }
        if (k === 'cos' && getCosmeticAnomalyById(v)) out.cosmeticId = v;
      });
      return out;
    } catch (e) {
      return null;
    }
  }

  var INSPECTOR_RANKS = [
    { id: 'trainee', title: 'Cleanroom Trainee', minXp: 0, badge: '🌱' },
    { id: 'level1', title: 'MIL-STD Level I Inspector', minXp: 400, badge: '🔬' },
    { id: 'level2', title: 'Class-H Flight Inspector', minXp: 1200, badge: '🛡️' },
    { id: 'senior', title: 'Class-K Space Lead', minXp: 2500, badge: '🛰️' },
    { id: 'principal', title: 'Principal DPA Fellow', minXp: 4200, badge: '🏆' },
    { id: 'chief', title: 'NASA Chief Flight Inspector', minXp: 6000, badge: '🚀' }
  ];

  function getInspectorRank(xp) {
    var val = Math.max(0, Number(xp) || 0);
    var curIdx = 0;
    for (var i = 0; i < INSPECTOR_RANKS.length; i += 1) {
      if (val >= INSPECTOR_RANKS[i].minXp) curIdx = i;
    }
    var cur = INSPECTOR_RANKS[curIdx];
    var next = INSPECTOR_RANKS[curIdx + 1] || null;
    var progressPct = 100;
    if (next) {
      var span = Math.max(1, next.minXp - cur.minXp);
      progressPct = Math.max(0, Math.min(100, Math.round(((val - cur.minXp) / span) * 100)));
    }
    return {
      id: cur.id,
      title: cur.title,
      badge: cur.badge,
      xp: val,
      nextTitle: next ? next.title : null,
      nextXp: next ? next.minXp : null,
      progressPct: progressPct
    };
  }

  function getMentorHint(unit) {
    var u = unit || { isPristine: true, defects: [] };
    if (u.isPristine || !u.defects || u.defects.length === 0) {
      return {
        isPristineHint: true,
        headline: 'Mentor Tip — Baseline Symmetry Looks Clean',
        text: 'Scan all wire-bond loops at 60° tilt, inspect the die attach fillet perimeter, and check the gold seal ring. If everything matches the pristine reference, PASS the unit.'
      };
    }
    var d = u.defects[0];
    var x = d.worldPos ? Math.round(d.worldPos.x) : 0;
    var y = d.worldPos ? Math.round(d.worldPos.y) : 0;
    var quad = (y < -15 ? 'Upper-' : y > 15 ? 'Lower-' : 'Mid-') + (x < -15 ? 'Left' : x > 15 ? 'Right' : 'Center');
    var advice = d.category === 'Wire & Bond'
      ? 'Tilt to 55°-65° and sweep the light azimuth to catch heel cracks, squashed balls, or sagging loops.'
      : d.category === 'Die & Attach'
        ? 'Inspect the die perimeter and active aluminum metallization at 65x-100x.'
        : d.category === 'FOD & Package'
          ? 'Switch on Darkfield Oblique lighting to make metallic particles or seal-ring contamination pop.'
          : 'Inspect the substrate, laser-trimmed resistors, or quartz blank mounting clips at 100x.';
    return {
      isPristineHint: false,
      headline: 'Mentor Hint — Check ' + quad + ' (' + d.category + ')',
      text: advice + ' Visual cue: ' + (d.visualCue || d.shortName) + '.'
    };
  }

  function getStreakMultiplier(streak) {
    var s = Math.max(0, Number(streak) || 0);
    if (s >= 8) return { mult: 2.5, label: '2.5× Master Streak' };
    if (s >= 5) return { mult: 2.0, label: '2× Hot Streak' };
    if (s >= 3) return { mult: 1.5, label: '1.5× Streak' };
    return { mult: 1.0, label: '1×' };
  }

  function evaluateDisposition(unit, submission) {
    var u = unit || { isPristine: true, defects: [] };
    var sub = submission || { decision: 'pass', selectedDefectIds: [], pins: [], usedPeek: false, thoroughScan: false, streak: 0 };
    var decision = sub.decision === 'fail' ? 'fail' : 'pass';
    var selectedIds = Array.isArray(sub.selectedDefectIds) ? sub.selectedDefectIds : [];
    var pins = Array.isArray(sub.pins) ? sub.pins : [];
    var usedPeek = Boolean(sub.usedPeek);
    var peekFactor = usedPeek ? 0.75 : 1.0;
    var scanBonus = sub.thoroughScan ? 25 : 0;
    var streak = Math.max(0, Number(sub.streak) || 0);
    var mult = getStreakMultiplier(streak).mult;

    if (u.isPristine && decision === 'pass') {
      var cosList = Array.isArray(u.cosmeticAnomalies) ? u.cosmeticAnomalies : [];
      var cosBonus = cosList.length > 0 ? 40 : 0;
      return {
        outcome: 'PERFECT_PASS',
        isSuccess: true,
        points: Math.round((Math.round(200 * peekFactor) + scanBonus + cosBonus) * mult),
        pinBonus: 0,
        scanBonus: scanBonus,
        cosmeticBonus: cosBonus,
        rcaBonus: 0,
        rcaMatched: false,
        streakMult: mult,
        matchedIds: [],
        missedIds: [],
        extraIds: [],
        headline: cosBonus ? 'GUARDRAIL PASS — Benign Cosmetic Anomaly Verified!' : 'PERFECT PASS — Pristine Baseline Verified!',
        summary: (cosBonus ? ('Correctly passed benign "' + cosList[0].shortName + '" (' + cosList[0].clause + '). +40 Guardrail Bonus! ') : ('Unit is 100% compliant with ' + u.specLabel + '. Correctly accepted for lid seal.')) + (scanBonus ? ' (+25 Thorough Scan Bonus)' : '')
      };
    }

    if (u.isPristine && decision === 'fail') {
      var cosFail = Array.isArray(u.cosmeticAnomalies) ? u.cosmeticAnomalies : [];
      return {
        outcome: 'FALSE_REJECT',
        isSuccess: false,
        points: 0,
        pinBonus: 0,
        scanBonus: 0,
        cosmeticBonus: 0,
        rcaBonus: 0,
        rcaMatched: false,
        streakMult: 1,
        matchedIds: [],
        missedIds: [],
        extraIds: selectedIds.slice(),
        headline: 'FALSE REJECT — Scrapped Good Flight Hardware!',
        summary: cosFail.length
          ? ('Fell for cosmetic trap "' + cosFail[0].name + '": ' + cosFail[0].acceptanceReason)
          : 'This unit was a pristine baseline with zero MIL-STD violations. Over-rejecting good hardware wastes flight lots.'
      };
    }

    if (!u.isPristine && decision === 'pass') {
      return {
        outcome: 'FALSE_ACCEPT_ESCAPE',
        isSuccess: false,
        points: 0,
        pinBonus: 0,
        scanBonus: 0,
        streakMult: 1,
        matchedIds: [],
        missedIds: u.defects.map(function (d) { return d.id; }),
        extraIds: [],
        headline: 'CRITICAL ESCAPE — Defective Unit Sealed for Flight!',
        summary: 'Missed ' + u.defects.length + ' defect(s): ' + u.defects.map(function (d) { return d.shortName; }).join(', ') + '.'
      };
    }

    var actualIds = u.defects.map(function (d) { return d.id; });
    var matchedIds = actualIds.filter(function (id) { return selectedIds.indexOf(id) !== -1; });
    var missedIds = actualIds.filter(function (id) { return selectedIds.indexOf(id) === -1; });
    var extraIds = selectedIds.filter(function (id) { return actualIds.indexOf(id) === -1; });

    var pinHits = 0;
    u.defects.forEach(function (d) {
      var hit = pins.some(function (p) {
        var dx = (Number(p.x) || 0) - d.worldPos.x;
        var dy = (Number(p.y) || 0) - d.worldPos.y;
        return Math.sqrt(dx * dx + dy * dy) <= (d.pinRadius || 28);
      });
      if (hit) pinHits += 1;
    });
    var pinBonus = pinHits * 50;

    var rcaMatched = Boolean(u.storyScenario && sub.rootCauseId && sub.rootCauseId === u.storyScenario.correctRootCauseId);
    var rcaBonus = rcaMatched ? 150 : 0;

    if (missedIds.length === 0 && extraIds.length === 0) {
      var pts = Math.round((Math.round((matchedIds.length * 250 + pinBonus) * peekFactor) + scanBonus + rcaBonus) * mult);
      return {
        outcome: 'PERFECT_REJECT',
        isSuccess: true,
        points: pts,
        pinBonus: Math.round(pinBonus * peekFactor),
        scanBonus: scanBonus,
        cosmeticBonus: 0,
        rcaBonus: rcaBonus,
        rcaMatched: rcaMatched,
        streakMult: mult,
        matchedIds: matchedIds,
        missedIds: [],
        extraIds: [],
        headline: 'PERFECT REJECT — All ' + matchedIds.length + ' Defect(s) Caught!',
        summary: 'Exact MIL-STD citation match' + (pinBonus > 0 ? ' + ' + Math.round(pinBonus * peekFactor) + ' pts Pin Bonus' : '') + (rcaBonus ? ' + 150 pts Root-Cause Match!' : '') + (scanBonus ? ' + 25 pts Scan Bonus!' : '.')
      };
    }

    var partialPts = Math.round((Math.round((100 + matchedIds.length * 100 + pinBonus) * peekFactor) + scanBonus + rcaBonus) * mult);
    return {
      outcome: 'PARTIAL_REJECT',
      isSuccess: true,
      points: partialPts,
      pinBonus: Math.round(pinBonus * peekFactor),
      scanBonus: scanBonus,
      cosmeticBonus: 0,
      rcaBonus: rcaBonus,
      rcaMatched: rcaMatched,
      streakMult: mult,
      matchedIds: matchedIds,
      missedIds: missedIds,
      extraIds: extraIds,
      headline: 'DEFECTIVE UNIT CAUGHT (Partial Code Match)',
      summary: 'Good catch rejecting the unit! Matched ' + matchedIds.length + '/' + actualIds.length + ' exact defect codes.' + (rcaBonus ? ' (+150 pts Root-Cause Match!)' : '')
    };
  }

  function getTierDeltaNote(defect, tier) {
    var d = defect || {};
    var isSpace = tier !== 'mil';
    var cat = d.category || '';
    if (cat === 'Wire & Bond') {
      return isSpace
        ? 'Cond A / Space Delta: Stricter 2.0D–5.0D ball diameter limits, >=75% bond pad overlap, and zero heel-crack tolerance under TM 2010 Cond A / Class S.'
        : 'Cond B / Mil Delta: TM 2010 Cond B / Class B permits >=50% bond-on-pad area and up to 25% heel-notch width where pull-test Lot Tolerance passes.';
    }
    if (cat === 'Wire Routing') {
      return isSpace
        ? 'Cond A / Space Delta: Minimum 2-wire-diameter clearance to adjacent conductors/lids and zero crossing wires permitted in flight builds.'
        : 'Cond B / Mil Delta: Crossing wires remain rejectable; minimum 1-wire-diameter clearance applies for lower-tier military hybrids.';
    }
    if (cat === 'Die & Attach') {
      return isSpace
        ? 'Cond A / Space Delta: Requires >=75% visible perimeter fillet wetting (zero bleedout onto pads) and zero active-area scribe/metallization scratches.'
        : 'Cond B / Mil Delta: >=50% continuous perimeter die-attach fillet acceptable for Class B/H if die shear & X-ray voiding (<50%) pass.';
    }
    if (cat === 'FOD & Package') {
      return isSpace
        ? 'Cond A / Space Delta: Zero loose or attached conductive particles >=0.5 mil (12.7 µm) allowed; 100% seal ring inspection at 30×–60×.'
        : 'Cond B / Mil Delta: Particle rejection threshold relaxes slightly to >=1.0 mil (25 µm) on non-critical cavity zones, still zero tolerance on active die.';
    }
    return isSpace
      ? 'Cond A / Space Delta: Class K / MIL-PRF-55310 Space requires zero quartz edge chips, zero epoxy creep onto resonator electrodes, and tighter resistor trim kerf margins.'
      : 'Cond B / Mil Delta: Class H / Military permits minor non-propagating bevel chips outside the mounting/active region if vibration & aging pass.';
  }

  function updateCategoryStats(catStats, unit, evalResult) {
    var next = {};
    if (catStats && typeof catStats === 'object') {
      Object.keys(catStats).forEach(function (k) {
        var cur = catStats[k] || {};
        next[k] = { seen: Math.max(0, Number(cur.seen) || 0), caught: Math.max(0, Number(cur.caught) || 0) };
      });
    }
    if (!unit || unit.isPristine || !Array.isArray(unit.defects) || !unit.defects.length) return next;
    var caught = Boolean(evalResult && evalResult.isSuccess);
    var seenCats = {};
    unit.defects.forEach(function (d) {
      if (!d || !d.category || seenCats[d.category]) return;
      seenCats[d.category] = true;
      if (!next[d.category]) next[d.category] = { seen: 0, caught: 0 };
      next[d.category].seen += 1;
      if (caught) next[d.category].caught += 1;
    });
    return next;
  }

  function getWeakestCategory(catStats) {
    if (!catStats || typeof catStats !== 'object') return null;
    var weakest = null;
    Object.keys(catStats).forEach(function (cat) {
      var st = catStats[cat];
      if (!st || !st.seen) return;
      var rate = Math.round((st.caught / st.seen) * 100);
      if (!weakest || rate < weakest.rate || (rate === weakest.rate && st.seen > weakest.seen)) {
        var sample = DEFECT_CATALOG.filter(function (d) { return d.category === cat; })[0];
        weakest = {
          category: cat,
          rate: rate,
          seen: st.seen,
          caught: st.caught,
          sampleDefectId: sample ? sample.id : null
        };
      }
    });
    return weakest;
  }

  function buildLotTravelerMarkdown(history, meta) {
    var list = Array.isArray(history) ? history : [];
    var m = meta || {};
    var lines = [
      '# MIL-STD Pre-Cap Inspection Lot Traveler',
      '',
      '- **Inspector Callsign:** ' + (m.callsign || 'INSP-01'),
      '- **Assurance Tier:** ' + (m.tier === 'mil' ? 'Military (Cond B / Class H / JANTXV)' : 'Space (Cond A / Class K / JANS)'),
      '- **Mode:** ' + (m.mode || 'training'),
      '- **Total Units Inspected:** ' + list.length,
      '- **Session Score:** ' + (Number(m.score) || 0).toLocaleString() + ' pts',
      '- **Generated:** ' + (m.dateIso || new Date().toISOString()),
      '',
      '| # | Serial | Commodity | Baseline | Disposition | Cited Defect(s) | Points |',
      '|---|--------|-----------|----------|-------------|-----------------|--------|'
    ];
    list.forEach(function (r, idx) {
      var cited = (Array.isArray(r.cited) && r.cited.length) ? r.cited.join(', ') : '—';
      lines.push('| ' + (idx + 1) + ' | ' + (r.serial || '—') + ' | ' + (r.commodity || '—') + ' | ' + (r.isPristine ? 'Pristine' : 'Defective') + ' | ' + (r.outcome || '—') + ' | ' + cited + ' | ' + (Number(r.points) || 0) + ' |');
    });
    return lines.join('\n');
  }

  function createDefaultSimState() {
    return {
      leaderboard: [],
      inspected: 0,
      perfectCount: 0,
      escapes: 0,
      falseRejects: 0,
      bestStreak: 0,
      xp: 0,
      soundEnabled: true,
      catStats: {},
      lastCallsign: 'INSP-01',
      theme: 'dark'
    };
  }

  function loadSimState(storage) {
    var def = createDefaultSimState();
    try {
      var st = storage || (root && root.localStorage);
      if (!st || typeof st.getItem !== 'function') return def;
      var raw = st.getItem(STORAGE_KEY);
      if (!raw) return def;
      var p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return def;
      var cleanCats = {};
      if (p.catStats && typeof p.catStats === 'object') {
        Object.keys(p.catStats).forEach(function (k) {
          var c = p.catStats[k];
          if (c && typeof c === 'object') {
            cleanCats[k] = { seen: Math.max(0, Number(c.seen) || 0), caught: Math.max(0, Number(c.caught) || 0) };
          }
        });
      }
      return {
        leaderboard: Array.isArray(p.leaderboard) ? p.leaderboard.slice(0, 10) : [],
        inspected: Math.max(0, Number(p.inspected) || 0),
        perfectCount: Math.max(0, Number(p.perfectCount) || 0),
        escapes: Math.max(0, Number(p.escapes) || 0),
        falseRejects: Math.max(0, Number(p.falseRejects) || 0),
        bestStreak: Math.max(0, Number(p.bestStreak) || 0),
        xp: Math.max(0, Number(p.xp) || 0),
        soundEnabled: p.soundEnabled !== false,
        catStats: cleanCats,
        lastCallsign: typeof p.lastCallsign === 'string' && p.lastCallsign.trim() ? p.lastCallsign.trim().slice(0, 20) : 'INSP-01',
        theme: p.theme === 'light' ? 'light' : 'dark'
      };
    } catch (e) {
      return def;
    }
  }

  function saveSimState(storage, state) {
    try {
      var st = storage || (root && root.localStorage);
      if (!st || typeof st.setItem !== 'function') return false;
      st.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  function recordSimScore(leaderboard, entry) {
    var list = Array.isArray(leaderboard) ? leaderboard.slice() : [];
    var prevBest = list.length ? (Number(list[0].score) || 0) : 0;
    var rec = {
      id: (entry && entry.id) || ('p3d-' + Date.now() + '-' + Math.floor(Math.random() * 1000)),
      callsign: String((entry && entry.callsign) || 'INSP-01').trim().slice(0, 20) || 'INSP-01',
      score: Math.max(0, Number(entry && entry.score) || 0),
      units: Math.max(1, Number(entry && entry.units) || 1),
      catchRate: Math.max(0, Math.min(100, Math.round(Number(entry && entry.catchRate) || 0))),
      maxStreak: Math.max(0, Number(entry && entry.maxStreak) || 0),
      mode: (entry && entry.mode) || 'shift',
      commodity: (entry && entry.commodity) || 'All 4 Mixed',
      dateIso: (entry && entry.dateIso) || new Date().toISOString()
    };
    list.push(rec);
    list.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.catchRate - a.catchRate;
    });
    var trimmed = list.slice(0, 10);
    return {
      leaderboard: trimmed,
      entry: rec,
      isNewBest: rec.score > prevBest && rec.score > 0
    };
  }

  var COMMODITY_SPEC_CONTEXT = {
    monolithic: {
      perfSpec: 'MIL-PRF-38535 (FSC 5962) · Level II Monolithic Microcircuit · JEDEC JC-13',
      visualTm: 'MIL-STD-883 TM 2010: Low 30X–60X + High 100X–200X (Cond A) / 75X–150X (Cond B)',
      bondRules: 'US Wedge 1.2D–3.0D · TS Wedge 1.5D–3.0D · Ball 2D–5D (A) / 2D–6D (B) · Reject >25% on die-mount (§3.2.1.4.h) · Reject <75% undisturbed probe mark (§3.1.1.1.h)',
      rebondAndClearance: 'Cond A: ZERO die-pad rebonds. Note: MIL-STD-883 has no rule requiring wedge heel fully on pad.',
      screeningAndQual: 'In-Line TM 2011 pull (start/4-hr/change) · ASTM F 1269-89 / JESD22-B116 ball shear · Group B +300°C/1 hr ("Purple Plague") · KOH-etch 80% IMC target.'
    },
    hybrid: {
      perfSpec: 'MIL-PRF-38534 (FSC 5962) · Level II Hybrid/MCM · Appendices A, C, D, E (E.3), F',
      visualTm: 'MIL-STD-883 TM 2017: 10X–60X stereo zoom pre-cap (>60X for heel cracks §3.1.5.8.o; up to 1000X incoming Element Eval §C.3)',
      bondRules: 'Au Ball >2D & <5D (§3.1.5.1.a), exit inside ball (§3.1.5.1.b), <=50% disturbed metal (§3.1.5.1.d) · Crescent 1.2D–5D (Y-axis 6-to-12) · Fine Wedge 1.2D–2.0D · Heavy Al 1.0D–2.0D',
      rebondAndClearance: 'Compound/Security (§3.1.5.4): monometallic only, >=75% overlap · 5-mil epoxy/resin clearance · Toroid magnetics per MIL-PRF-27 / staking continuity.',
      screeningAndQual: 'Table C-IX: Class K mandates 100% NDBP (TM 2023), PIND (TM 2020) & X-Ray (TM 2012) · Group B +300°C 1 hr (22(0) H / 44(0) K) · Group C Table C-Xc 5-yr qual · RF flat-loop V1 = V2 sin(theta).'
    },
    oscillator: {
      perfSpec: 'MIL-PRF-55310 & MIL-PRF-38534 (FSC 5962) · Level II Hermetic Quartz Oscillator',
      visualTm: 'MIL-STD-883 TM 2017 & TM 2010: 30X–60X assembly/crystal + 100X IC die',
      bondRules: 'Au Ball >2D & <5D, centered wire exit (§3.1.5.1.b), <=50% disturbed metal · Pierce IC + shelf traces + Ag-epoxy crystal mount isolation.',
      rebondAndClearance: 'Zero Ag-epoxy creep onto keyhole electrode · >=10 mil blank clearance to floor/wall/lid · 5-mil epoxy clearance on wirebond pads.',
      screeningAndQual: 'Table C-IX Screening (Class S/K 100% NDBP TM 2023 & PIND TM 2020) · TM 1018 IGA (<=5000 ppmv H2O) · TM 1014 Fine/Gross He Seal.'
    },
    discrete: {
      perfSpec: 'MIL-PRF-19500 (FSC 5961) · Level II Discrete Semiconductor (JANS / JANTXV)',
      visualTm: 'MIL-STD-750 TM 2069 (Power MOSFETs 30–100X), TM 2070 (Microwave GaAs), TM 2072 (BJT 10–50X: high-mag CANNOT overrule low-mag rejects), TM 2073 (Diodes: no wirebond criteria)',
      bondRules: 'TM 2069: max 3X squash, heavy Al >4 mil (1.0D–2.0D V-groove vs Dog Ears) · TM 2072: loop radius r >= 5 mil (0.13 mm), reject exit >10 deg from perpendicular.',
      rebondAndClearance: 'TM 2069: NO rebonding; allows partial bond on eutectic melt (>=50% eutectic-free) · TM 2070: rebond on >=50% undisturbed metal (max 10% device bonds).',
      screeningAndQual: 'In-Line TM 2011 / TM 2037 bond pull · Heavy Al >60X heel-crack check · TM 1014 Seal & TM 2020 PIND (JANS).'
    }
  };

  function getCommoditySpecContext(commodityId, tier) {
    var ctx = COMMODITY_SPEC_CONTEXT[commodityId] || COMMODITY_SPEC_CONTEXT.monolithic;
    return {
      commodityId: commodityId,
      tierLabel: tier === 'mil' ? 'Military (Class B / H / JANTXV)' : 'Space (Class S / K / QML-V / JANS)',
      perfSpec: ctx.perfSpec,
      visualTm: ctx.visualTm,
      bondRules: ctx.bondRules,
      rebondAndClearance: ctx.rebondAndClearance,
      screeningAndQual: ctx.screeningAndQual
    };
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    COMMODITIES: COMMODITIES,
    HYBRID_CONFIGS: HYBRID_CONFIGS,
    DEFECT_CATALOG: DEFECT_CATALOG,
    COSMETIC_ANOMALIES: COSMETIC_ANOMALIES,
    EXCURSION_SCENARIOS: EXCURSION_SCENARIOS,
    COMMODITY_SPEC_CONTEXT: COMMODITY_SPEC_CONTEXT,
    getCommoditySpecContext: getCommoditySpecContext,
    INSPECTOR_RANKS: INSPECTOR_RANKS,
    SUBTLETY_TIERS: SUBTLETY_TIERS,
    getSubtletyTier: getSubtletyTier,
    generateVisualProfile: generateVisualProfile,
    getCommodityBondPairs: getCommodityBondPairs,
    getCommodityById: getCommodityById,
    getHybridConfigById: getHybridConfigById,
    getDefectById: getDefectById,
    getDefectsForCommodity: getDefectsForCommodity,
    getCosmeticAnomaliesForCommodity: getCosmeticAnomaliesForCommodity,
    getCosmeticAnomalyById: getCosmeticAnomalyById,
    getCommodityAnatomy: getCommodityAnatomy,
    getCommodityZones: getCommodityZones,
    getInspectorRank: getInspectorRank,
    getMentorHint: getMentorHint,
    getStreakMultiplier: getStreakMultiplier,
    getTierDeltaNote: getTierDeltaNote,
    updateCategoryStats: updateCategoryStats,
    getWeakestCategory: getWeakestCategory,
    buildLotTravelerMarkdown: buildLotTravelerMarkdown,
    generateUnitInstance: generateUnitInstance,
    generateStoryUnit: generateStoryUnit,
    encodeScenarioHash: encodeScenarioHash,
    decodeScenarioHash: decodeScenarioHash,
    evaluateDisposition: evaluateDisposition,
    createDefaultSimState: createDefaultSimState,
    loadSimState: loadSimState,
    saveSimState: saveSimState,
    recordSimScore: recordSimScore
  };
}));
