/*
 * DLA MilSpec Finder — Component Engineering Quiz Arena Test Bank
 * 120 technical questions across 12 essential CE domains (10 per topic),
 * with rich post-answer teaching explanations, spec citations, and field tips.
 */
(function (factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    (typeof window !== 'undefined' ? window : globalThis).CeQuizData = factory();
  }
}(function () {
  'use strict';

  var TOPICS = [
    { id: 'qml', name: 'DLA, QML & Screening', shortName: 'QML & Screening', icon: '🛡️', color: '#38bdf8', desc: 'QML-V/Q, JANS/JANTXV, SMD 5962, PEMs, upscreening & screening flows.' },
    { id: 'methods', name: 'MIL-STD-883 / 750 / 202', shortName: 'Test Methods', icon: '🔬', color: '#818cf8', desc: 'Hermetic seal, RGA, PIND, burn-in, temp cycle, shock & acceleration.' },
    { id: 'caps', name: 'Capacitors (MLCC & Tantalum)', shortName: 'Capacitors', icon: '⚡', color: '#f59e0b', desc: 'Class I vs II DC bias, flex cracking, MnO₂ Surge Option C & polymer.' },
    { id: 'passives', name: 'Resistors & Magnetics', shortName: 'Resistors & Mag', icon: '🧲', color: '#fb7185', desc: 'MIL-PRF-55342 critical R, sulfur, MIL-PRF-27 vs MIL-STD-981 & outgassing.' },
    { id: 'thermal', name: 'Thermal Resistance & T_J', shortName: 'Thermal & T_J', icon: '🌡️', color: '#f97316', desc: 'θ_JA benchmark trap, Ψ_JT, Ψ_JB, θ_JC(bot) vacuum stackup & 2-R models.' },
    { id: 'reliability', name: 'Derating, WCCA & Physics', shortName: 'Derating & WCCA', icon: '📐', color: '#10b981', desc: 'NASA EEE-INST-002 vs ECSS, Arrhenius, Black’s EM, MOSFET SOA & WCCA.' },
    { id: 'radiation', name: 'Radiation (TID, SEE & DD)', shortName: 'Radiation', icon: '☢️', color: '#a855f7', desc: 'TID, ELDRS, SEL, SEU, SEGR, displacement damage & RHA designators.' },
    { id: 'dpa', name: 'DPA, Wire-Bond & Die Attach', shortName: 'DPA & Bonds', icon: '🔍', color: '#ec4899', desc: 'MIL-STD-1580 DPA order, Purple Plague, Code 4/5 pull & X-ray voids.' },
    { id: 'pcb', name: 'PCB Fab & Solderability', shortName: 'PCB & Solder', icon: '🧩', color: '#14b8a6', desc: 'IPC-6012 3/A, J-STD-001ES, Black Pad, tin whiskers, Au embrittlement & MSL.' },
    { id: 'esd', name: 'ESD, EOS & Latch-Up', shortName: 'ESD & EOS', icon: '🌩️', color: '#eab308', desc: 'HBM vs CDM vs EOS signatures, ANSI/ESD S20.20 & JESD78 latch-up.' },
    { id: 'supply', name: 'Counterfeit & Supply Chain', shortName: 'Supply Chain', icon: '🕵️', color: '#ef4444', desc: 'AS5553/AS6081/AS6171, XRF, SAM, GIDEP alerts, PCNs & DMSMS.' },
    { id: 'env', name: 'Connectors & Environmental', shortName: 'Connectors & Env', icon: '🔌', color: '#06b6d4', desc: 'MIL-DTL-38999, 50 µin Au vs Sn fretting, Paschen breakdown & 810H/461G.' }
  ];

  var RANKS = [
    { id: 'cadet', title: 'Parts Cadet', icon: '🛰️', minAccuracy: 0, minScore: 0, color: '#94a3b8' },
    { id: 'analyst', title: 'Reliability Analyst', icon: '📊', minAccuracy: 50, minScore: 400, color: '#38bdf8' },
    { id: 'specialist', title: 'QPL Specialist', icon: '🛡️', minAccuracy: 65, minScore: 900, color: '#10b981' },
    { id: 'sleuth', title: 'DPA Sleuth', icon: '🔬', minAccuracy: 75, minScore: 1500, color: '#a855f7' },
    { id: 'chief', title: 'Spaceflight Chief CE', icon: '🚀', minAccuracy: 85, minScore: 2200, color: '#f59e0b' },
    { id: 'grandmaster', title: 'Flight-Ready Grandmaster', icon: '🏆', minAccuracy: 92, minScore: 3000, color: '#fb7185' }
  ];

  var QUESTIONS = [
    // === 1. DLA, QML & SCREENING (qml) ===
    {
      id: 'qml-01', topic: 'qml', difficulty: 'Core',
      q: 'Which MIL-PRF-38535 assurance class is specifically intended for critical spaceflight applications requiring 100% PIND, 100% X-ray, wafer-lot acceptance, and serialization?',
      choices: ['Class Q (QML-Q)', 'Class V (QML-V)', 'Class M (Non-JAN)', 'Class N (Plastic)'],
      answer: 1,
      explanation: 'QML Class V (MIL-PRF-38535) is the space-level microcircuit flow, adding wafer-lot acceptance, 100% PIND, 100% radiographic inspection, 240-hour burn-in, and individual part serialization over Class Q.',
      ref: 'MIL-PRF-38535 Table IA',
      tip: 'Think "V = Vacuum/Space, Q = Quality/Military": never substitute QML-Q for a Level 1 spaceflight socket without formal upscreening/DPA.'
    },
    {
      id: 'qml-02', topic: 'qml', difficulty: 'Core',
      q: 'In MIL-PRF-19500 discrete semiconductors, which quality level corresponds to space-level screening with serialization and 100% radiographic/PIND checks?',
      choices: ['JANTX', 'JANTXV', 'JANS', 'JAN'],
      answer: 2,
      explanation: 'MIL-PRF-19500 defines four main tiers: JAN (basic), JANTX (100% burn-in/temp cycle), JANTXV (adds 100% pre-cap visual), and JANS (space level, adding wafer-lot acceptance, 100% X-ray, PIND where applicable, and serialization).',
      ref: 'MIL-PRF-19500 §3.6 & App. E',
      tip: 'JANTXV adds pre-cap visual over JANTX, but only JANS includes full spaceflight wafer-lot controls and Group B/C/D space QCI.'
    },
    {
      id: 'qml-03', topic: 'qml', difficulty: 'Core',
      q: 'A DLA Standard Microcircuit Drawing (SMD) part number reads 5962-9682701QXA. What does the letter "Q" in that PIN denote?',
      choices: ['Quad flatpack package', 'QML Class Q quality level', 'Qualification expired status', 'Radiation hardness level Q'],
      answer: 1,
      explanation: 'In a 5962 SMD PIN, the character immediately after the two-digit device type (01) indicates the device class/quality level: Q for QML-Q (military), V for QML-V (space), or M for legacy non-QML.',
      ref: 'MIL-STD-973 / DLA SMD Format',
      tip: 'Always verify the full PIN suffix: class (Q/V), case outline (e.g., X, 2, F), and lead finish (A = hot solder dip, C = gold).'
    },
    {
      id: 'qml-04', topic: 'qml', difficulty: 'Senior',
      q: 'Why does NASA EEE-INST-002 generally restrict or prohibit Plastic Encapsulated Microcircuits (PEMs) for Level 1 spaceflight unless a strict qualification/DPA plan is approved?',
      choices: ['Plastic packages cannot be soldered with Sn63Pb37', 'Non-hermetic moisture ingress, delamination/popcorning, and uncontrolled commercial fab/assembly changes', 'Plastic ICs always have higher θ_JA than ceramic ICs', 'PEMs cannot pass MIL-STD-883 TM 1014 fine leak'],
      answer: 1,
      explanation: 'PEMs are non-hermetic: moisture diffuses through epoxy mold compound, driving bond-pad corrosion, delamination, and popcorning, while commercial lines often change die/mold/wire materials without Government PCN control. Note that TM 1014 fine/gross leak is only for cavity packages.',
      ref: 'NASA EEE-INST-002 / PEM-INST-001',
      tip: 'If a mission uses -SEP or COTS PEMs, require lot-specific CSAM, temperature-humidity-bias (85°C/85% RH), burn-in, and DPA.'
    },
    {
      id: 'qml-05', topic: 'qml', difficulty: 'Senior',
      q: 'What does a QML manufacturer’s Technology Review Board (TRB) oversee under MIL-PRF-38535?',
      choices: ['Pricing and distributor allocation for DLA contracts', 'Statistical process control, baseline changes, QCI results, and corrective actions across the QML line', 'Customer PCB layout reviews for thermal compliance', 'Only incoming raw silicon wafer purchasing'],
      answer: 1,
      explanation: 'The QML concept replaces rigid end-item-only inspection with continuous line qualification managed by the TRB, which approves process changes, monitors SPC, and dispositions QCI/DPA anomalies.',
      ref: 'MIL-PRF-38535 §3.4 & App. A',
      tip: 'When auditing a QML supplier, review TRB minutes and QCI summary reports—not just the Certificate of Conformance.'
    },
    {
      id: 'qml-06', topic: 'qml', difficulty: 'Senior',
      q: 'On a MIL-PRF-38535 SMD PIN, which lead-finish designator is prohibited in spaceflight without hot-solder-dip mitigation if it represents pure electroplated tin?',
      choices: ['Finish A (Hot solder dip)', 'Pure matte Sn without ≥3% Pb alloying (whisker risk)', 'Finish C (Gold over nickel)', 'Sn63Pb37 eutectic solder'],
      answer: 1,
      explanation: 'Pure tin (>97% Sn) grows conductive tin whiskers under compressive stress, capable of shorting adjacent pins or triggering vacuum metal-vapor arcs. Space standards require ≥3% Pb (SnPb) or gold/nickel-palladium-gold finishes.',
      ref: 'NASA-STD-8739.6 / GEIA-STD-0005-2',
      tip: 'Beware COTS "RoHS" parts with matte Sn: even conformal coat does not stop tin whiskers from puncturing through.'
    },
    {
      id: 'qml-07', topic: 'qml', difficulty: 'Expert',
      q: 'When upscreening a COTS or QML-Q microcircuit for a Level 1/2 space mission, why is running burn-in ONLY after final seal insufficient compared to wafer-lot QCI?',
      choices: ['Burn-in cannot detect gross hermetic leaks', '100% burn-in catches infant mortality but cannot verify wafer-level metallization thickness, step coverage, or radiation lot-to-lot drift', 'Burn-in destroys gold wire bonds on ceramic packages', 'COTS parts are always tested at 250 °C during burn-in'],
      answer: 1,
      explanation: 'Screening (burn-in, temp cycle, seal) weeds out freak defects in that specific lot, whereas wafer-lot QCI and DPA verify intrinsic construction integrity (step coverage, oxide reliability, EM margin, and RHA lot uniformity).',
      ref: 'NASA EEE-INST-002 / MIL-PRF-38535',
      tip: 'Never treat "upscreened to 883" as equivalent to QML-V; you cannot screen reliability into a weak wafer lot.'
    },
    {
      id: 'qml-08', topic: 'qml', difficulty: 'Core',
      q: 'What is the fundamental difference between a Vendor Item Drawing (VID) and a DLA Standard Microcircuit Drawing (SMD)?',
      choices: ['A VID is a multi-source military standard; an SMD is single-vendor only', 'An SMD (5962-xxxxx) is controlled by DLA Land & Maritime and supports qualified multi-source QML suppliers; a VID is controlled by one manufacturer', 'SMDs cover only passive resistors', 'VIDs require 100% radiation testing by default'],
      answer: 1,
      explanation: 'DLA maintains SMDs (5962-xxxxx) as open Government-controlled drawings for QML/QPL qualification, whereas a VID (often V62/xxxxx) is a vendor-controlled drawing documenting a commercial or enhanced-plastic baseline.',
      ref: 'MIL-STD-973 / DLA Land & Maritime',
      tip: 'Always check whether a V62 VID part is actually QML-qualified or simply a vendor-managed enhanced commercial flow.'
    },
    {
      id: 'qml-09', topic: 'qml', difficulty: 'Expert',
      q: 'In MIL-PRF-38534 (Hybrid Microcircuits), why is Class K distinct from Class H?',
      choices: ['Class K uses plastic encapsulation; Class H is hermetic', 'Class K adds spaceflight controls including 100% non-destructive bond pull (or verified SPC), 100% X-ray, PIND, and stricter element evaluation', 'Class K applies only to passive resistor networks', 'Class H requires radiation hardness while Class K does not'],
      answer: 1,
      explanation: 'MIL-PRF-38534 Class K is the space-level hybrid microcircuit tier (analogous to QML-V in 38535), requiring stricter element evaluation, 100% PIND, 100% X-ray, and 320-hour / dual-burn-in controls.',
      ref: 'MIL-PRF-38534 Table I',
      tip: 'For hybrids, verify BOTH the hybrid-level Class K screen AND the active/passive element evaluation traceability inside the package.'
    },
    {
      id: 'qml-10', topic: 'qml', difficulty: 'Senior',
      q: 'What does a "Date Code" (e.g., 2418) on a QML microcircuit primarily indicate?',
      choices: ['The date the distributor shipped the reel', 'The 2-digit year and 2-digit week when the lot was sealed/assembled', 'The expiration date of the solderability guarantee', 'The wafer foundry fabrication date'],
      answer: 1,
      explanation: 'A 4-digit YYWW date code identifies the year (2024) and work week (18) of package seal/assembly, tying the part back to its inspection lot and QCI records (wafer fab may have occurred months or years earlier).',
      ref: 'MIL-PRF-38535 §3.6.5',
      tip: 'Different date codes on the same reel or mixed wafer lots under one date code require separate DPA/lot verification.'
    },

    // === 2. MIL-STD-883 / 750 / 202 TEST METHODS (methods) ===
    {
      id: 'tm-01', topic: 'methods', difficulty: 'Core',
      q: 'Which MIL-STD-883 test method checks a hermetic cavity package for both fine leaks (helium tracer) and gross leaks (fluorocarbon bubble)?',
      choices: ['TM 1010 (Temperature Cycling)', 'TM 1014 (Seal)', 'TM 1018 (Internal Gas Analysis)', 'TM 2020 (PIND)'],
      answer: 1,
      explanation: 'MIL-STD-883 TM 1014 defines hermetic seal testing using helium mass spectrometry (fine leak) or optical leak, followed by fluorocarbon bubble/weight-gain testing (gross leak) to catch large leaks that let helium escape before detection.',
      ref: 'MIL-STD-883 TM 1014',
      tip: 'Always run fine leak BEFORE gross fluorocarbon leak—fluorocarbon liquid can temporarily plug tiny pinholes and mask a fine-leak failure.'
    },
    {
      id: 'tm-02', topic: 'methods', difficulty: 'Core',
      q: 'What does MIL-STD-883 TM 2020 (PIND) detect inside a hermetic cavity package?',
      choices: ['Internal moisture above 5000 ppmv', 'Loose conductive or non-conductive particles using ultrasonic vibration and acoustic sensing', 'Subsurface die-attach voids under the silicon die', 'Bond-pad fluorine contamination'],
      answer: 1,
      explanation: 'Particle Impact Noise Detection (PIND, TM 2020) vibrates and shocks the package on an ultrasonic transducer so any loose wire clippings, solder balls, or die chips bounce inside the cavity and emit acoustic spikes.',
      ref: 'MIL-STD-883 TM 2020',
      tip: 'PIND is mandatory 100% on spaceflight cavity devices (QML-V, JANS, Class K); in zero-g, a single loose solder ball can float onto bond wires.'
    },
    {
      id: 'tm-03', topic: 'methods', difficulty: 'Senior',
      q: 'What is the maximum allowable internal water vapor (moisture) limit in MIL-STD-883 TM 1018 (Internal Gas Analysis / RGA) for hermetic microcircuits?',
      choices: ['500 ppmv', '5,000 ppmv (0.5%)', '10,000 ppmv (1.0%)', '50,000 ppmv (5.0%)'],
      answer: 1,
      explanation: 'TM 1018 punctures the hermetic lid in a vacuum mass spectrometer to measure N₂, O₂, Ar, He, CO₂, H₂, and H₂O. Moisture must stay below 5,000 ppmv (dew point < −2 °C) to prevent aluminum metallization corrosion.',
      ref: 'MIL-STD-883 TM 1018 / TM 5005',
      tip: 'Always perform TM 1018 RGA BEFORE delidding in a DPA flow—once you open the lid, the trapped atmosphere is lost forever.'
    },
    {
      id: 'tm-04', topic: 'methods', difficulty: 'Core',
      q: 'Which MIL-STD-883 method stresses wire bonds and die attach with 20,000–30,000 g centrifugal force in a centrifuge?',
      choices: ['TM 2001 (Constant Acceleration)', 'TM 2002 (Mechanical Shock)', 'TM 2007 (Variable Frequency Vibration)', 'TM 2019 (Die Shear)'],
      answer: 0,
      explanation: 'TM 2001 (Constant Acceleration) spins the device in a centrifuge (typically Y1 orientation at 30,000 g for small packages) to pull weak wire bonds and poorly attached dice away from the header/substrate.',
      ref: 'MIL-STD-883 TM 2001',
      tip: 'Y1 orientation pulls the die and wire loops AWAY from the mounting substrate—the worst-case tensile direction for die attach.'
    },
    {
      id: 'tm-05', topic: 'methods', difficulty: 'Core',
      q: 'When citing a MIL-STD-883 or MIL-STD-750 test method on a drawing or SOW (e.g., TM 1015 vs TM 1015.11), what is the standard DLA rule?',
      choices: ['Always lock the exact dot-suffix revision from 1995', 'Cite the base method number (e.g., TM 1015) unless a specific historical revision is contractually required', 'Add "-REV-Z" to every method', 'Only cite the MIL-STD-202 equivalent'],
      answer: 1,
      explanation: 'Per MIL-STD-883 §4.6 and MIL-STD-750 §1.3, drawings cite the base method number without the revision suffix so contracts automatically track the latest active test method revision.',
      ref: 'MIL-STD-883 §4.6 / MIL-STD-750 §1.3',
      tip: 'Pinning an obsolete suffix can force suppliers to maintain outdated test fixtures or trigger unnecessary waivers.'
    },
    {
      id: 'tm-06', topic: 'methods', difficulty: 'Senior',
      q: 'What is the primary difference between MIL-STD-883 TM 1010 (Temperature Cycling) and TM 1011 (Thermal Shock)?',
      choices: ['TM 1010 uses gas-to-gas chambers; TM 1011 uses liquid-to-liquid immersion with much faster thermal ramp rates', 'TM 1010 tests only resistors; TM 1011 tests only ICs', 'TM 1011 runs at 25 °C only', 'There is no difference; both use liquid nitrogen'],
      answer: 0,
      explanation: 'TM 1010 transfers parts between hot and cold air/gas chambers (typically −65 °C to +150 °C), whereas TM 1011 plunges parts directly between hot and cold fluorocarbon/liquid baths, creating severe transient CTE gradients.',
      ref: 'MIL-STD-883 TM 1010 & TM 1011',
      tip: 'Condition C (−65 °C to +150 °C) in TM 1010 is the classic microcircuit screening workhorse for package/wire/die-attach fatigue.'
    },
    {
      id: 'tm-07', topic: 'methods', difficulty: 'Senior',
      q: 'In MIL-STD-883 TM 1015 (Burn-In), why are Dynamic and HTRB/Bias configurations preferred over unpowered High-Temperature Storage (TM 1008)?',
      choices: ['Electric fields and current density activate oxide breakdown, mobile-ion drift, and electromigration that unbiased baking misses', 'Dynamic burn-in runs at lower temperature (55 °C)', 'TM 1008 takes 2,000 hours', 'Unpowered baking melts gold wire bonds'],
      answer: 0,
      explanation: 'Temperature + electrical bias accelerates voltage-dependent failure mechanisms (TDDB gate-oxide pinholes, ionic contamination drift, surface inversion, and early electromigration) that pure thermal baking (TM 1008) cannot excite.',
      ref: 'MIL-STD-883 TM 1015 / TM 1008',
      tip: 'Check post-burn-in PDA (Percent Defective Allowed, typically ≤3–5%): if PDA is exceeded, the entire lot must be rejected or rescreened.'
    },
    {
      id: 'tm-08', topic: 'methods', difficulty: 'Core',
      q: 'Which standard family governs component-level test methods for passive and electromechanical parts (resistors, capacitors, relays, connectors)?',
      choices: ['MIL-STD-883', 'MIL-STD-750', 'MIL-STD-202', 'MIL-STD-461G'],
      answer: 2,
      explanation: 'Test method ownership is split by commodity: MIL-STD-883 for microcircuits, MIL-STD-750 for discrete semiconductors, MIL-STD-202 for passive/electromechanical components, and 810H/461G/DO-160G for box/system-level qualification.',
      ref: 'MIL-STD-202 §1 / MIL-STD-883 / 750',
      tip: 'Never cite MIL-STD-883 TM 1014 on a chip resistor or MIL-STD-202 TM 301 on an ASIC—always match standard to commodity.'
    },
    {
      id: 'tm-09', topic: 'methods', difficulty: 'Expert',
      q: 'Why does MIL-STD-883 TM 2012 (Radiographic / X-Ray) require multi-axis views (typically 0° and 90° or oblique) for cavity microcircuits?',
      choices: ['To sterilize the silicon die before PIND', 'A single top-down view cannot resolve wire loop sag toward the lid, die-edge clearance, or vertical solder/leadframe defects', 'X-ray erases EEPROM if shot from only one angle', 'To measure internal helium pressure'],
      answer: 1,
      explanation: 'A 0° top-down X-ray collapses 3D wire loops onto a 2D plane. Orthogonal (90°) or oblique views reveal sagging wires near the lid or die edge, lifted die corners, and hidden extraneous metal particles.',
      ref: 'MIL-STD-883 TM 2012',
      tip: 'Note that high-dose X-ray inspection can impart ~1–10 rad(Si) per exposure—rarely an issue for rad-hard parts, but verify cumulative dose on ultra-sensitive memories.'
    },
    {
      id: 'tm-10', topic: 'methods', difficulty: 'Senior',
      q: 'Which MIL-STD-750 test method evaluates Safe Operating Area (SOA) or surge/avalanche ruggedness (UIS) on discrete power MOSFETs?',
      choices: ['TM 3470 / TM 3474 (MOSFET Switching & UIS)', 'TM 1071 (Hermetic Seal)', 'TM 2036 (Terminal Strength)', 'TM 4001 (Forward Voltage)'],
      answer: 0,
      explanation: 'MIL-STD-750 Group 3000 methods (such as TM 3470–3478) cover MOSFET electrical switching, unclamped inductive switching (UIS), and thermal/SOA verification on discrete JANS/JANTXV power transistors.',
      ref: 'MIL-STD-750 TM 3470 / TM 3474',
      tip: 'Always verify whether the datasheet SOA curve includes the Spirito thermal instability region at high V_DS and long pulse widths.'
    },

    // === 3. CAPACITORS — MLCC & TANTALUM (caps) ===
    {
      id: 'cap-01', topic: 'caps', difficulty: 'Core',
      q: 'Why does a Class II (X7R / BX) MLCC lose 30–70% of its nameplate capacitance when biased near its rated DC voltage, whereas a Class I (NP0 / C0G) MLCC stays flat?',
      choices: ['Class II BaTiO₃ is ferroelectric with voltage-alignable domains; Class I is paraelectric/non-ferroelectric', 'Class II electrodes dissolve under DC voltage', 'Class I uses solid tantalum pellets instead of ceramic', 'Class II has higher ESL that cancels capacitance at DC'],
      answer: 0,
      explanation: 'Class II dielectrics rely on high-permittivity ferroelectric barium titanate (BaTiO₃) whose electric dipoles saturate under high V/µm DC electric fields, collapsing ε_r. Class I (NP0/C0G) is paraelectric with near-zero DC bias or temperature coefficient.',
      ref: 'MIL-PRF-32535 / MIL-PRF-123 / EIA RS-198',
      tip: 'Always check the vendor DC-bias curve at your operating voltage and case size—a 10 µF 0805 X7R at 16 V may behave like 2.5 µF.'
    },
    {
      id: 'cap-02', topic: 'caps', difficulty: 'Core',
      q: 'What is the #1 mechanical failure mode of large-case (1206/1812/2220) surface-mount MLCCs on PCBs, and which termination feature mitigates it?',
      choices: ['Tin whisker growth; mitigated by pure matte Sn', 'Flex cracking at the solder fillet due to board bending; mitigated by flexible/epoxy conductive termination or open-mode design', 'Cathode drying; mitigated by hermetic wet-slug sealing', 'Dielectric breakdown at 1 V; mitigated by 0402 footprints'],
      answer: 1,
      explanation: 'Brittle BaTiO₃ ceramic cracks at ~45° from the termination edge under PCB flex (depaneling, connector mating, CTE mismatch), shorting interleaved electrodes. Flexible conductive-epoxy terminations absorb board strain before cracking the ceramic.',
      ref: 'MIL-PRF-32535 / AEC-Q200 Board Flex',
      tip: 'Orient MLCCs parallel to the nearest PCB edge or connector flex axis, never perpendicular across high-strain zones.'
    },
    {
      id: 'cap-03', topic: 'caps', difficulty: 'Senior',
      q: 'In MIL-PRF-55365 solid MnO₂ tantalum capacitors, what is the purpose of Surge Option "C" (Weibull grading + 100% surge current testing)?',
      choices: ['Increases capacitance tolerance to ±1%', 'Screens out latent MnO₂ dielectric defects that cause instantaneous turn-on ignition shorts on low-impedance rails', 'Replaces the MnO₂ cathode with conductive polymer', 'Raises maximum operating temperature to 200 °C'],
      answer: 1,
      explanation: 'Solid MnO₂ tantalum capacitors can ignite thermally if a microscopic Ta₂O₅ flaw breaks down under high inrush current. Surge Option C runs 10-cycle high-current surge screening at −55 °C / +85 °C / +25 °C plus Weibull B/C/D grading.',
      ref: 'MIL-PRF-55365 §3.1 & Table I',
      tip: 'For NASA Level 1 spaceflight, MIL-PRF-55365 requires Surge Option C, 50% voltage derating, AND ≥0.3 Ω/V series circuit impedance (min 1 Ω).'
    },
    {
      id: 'cap-04', topic: 'caps', difficulty: 'Senior',
      q: 'How does the failure mode of a Conductive Polymer Tantalum capacitor (MIL-PRF-32700) differ from a traditional MnO₂ tantalum capacitor (MIL-PRF-55365)?',
      choices: ['Polymer tantalum has a benign high-resistance/self-healing failure mode without MnO₂ oxygen-releasing ignition', 'Polymer tantalum explodes more violently than MnO₂', 'MnO₂ has lower ESR than polymer tantalum', 'Polymer tantalum cannot operate above 100 Hz'],
      answer: 0,
      explanation: 'MnO₂ supplies oxygen when overheated, fueling exothermic ignition. Conductive polymer contains no oxygen donor and pyrolyzes into an insulating carbonized barrier around a fault site, allowing higher voltage ratios (65–80% V_r) and lower ESR.',
      ref: 'MIL-PRF-32700 / NASA EEE-INST-002',
      tip: 'Watch humidity! Polymer tantalum is sensitive to moisture ingress (85 °C/85% RH)—verify hermetic or MIL-PRF-32700 moisture-rated lots.'
    },
    {
      id: 'cap-05', topic: 'caps', difficulty: 'Core',
      q: 'Under NASA EEE-INST-002 Level 1 derating, what is the maximum allowed steady-state + ripple voltage on a 50 V rated Class II MLCC?',
      choices: ['50 V (100%)', '37.5 V (75%)', '25 V (50%)', '10 V (20%)'],
      answer: 2,
      explanation: 'NASA EEE-INST-002 Level 1 derates ceramic MLCCs (MIL-PRF-32535 / 123 / 55681) to 50% of rated voltage (25 V on a 50 V part), and the sum of DC bias plus peak AC ripple must stay within that 50% limit.',
      ref: 'NASA EEE-INST-002 Table 2-3',
      tip: 'Remember that derating limits DC + peak ripple, AND you still need to model DC-bias capacitance loss at that derated voltage.'
    },
    {
      id: 'cap-06', topic: 'caps', difficulty: 'Expert',
      q: 'Why can placing two different MLCC values (e.g., 10 µF and 0.1 µF in 0805) in parallel on a power rail create a sharp high-impedance anti-resonance peak?',
      choices: ['The larger capacitor’s inductive reactance (+jωL) cancels the smaller capacitor’s capacitive reactance (−j/ωC), forming a high-Q parallel tank', 'The 0.1 µF capacitor discharges into the 10 µF capacitor at DC', 'Different dielectric thicknesses cause piezoelectric ringing at 60 Hz', 'Series resistance doubles at the geometric mean frequency'],
      answer: 0,
      explanation: 'Between the SRF of the large cap (now inductive) and the SRF of the small cap (still capacitive), they form a parallel LC tank whose impedance spikes to Z_peak ≈ L_eff / (C_small · ESR_total) if ESR is ultra-low.',
      ref: 'PDN Impedance Theory / TI SLVA689',
      tip: 'Keep decade ratios tight (or use controlled-ESR / same-package small ESL arrays) so anti-resonance peaks stay below your PDN target Z.'
    },
    {
      id: 'cap-07', topic: 'caps', difficulty: 'Senior',
      q: 'What distinguishes MIL-PRF-123 MLCCs from MIL-PRF-55681 MLCCs?',
      choices: ['MIL-PRF-123 adds space-level non-destructive ultrasonic C-SAM / DPA and strict voltage conditioning for zero-defect high-rel applications', 'MIL-PRF-55681 is for aluminum electrolytics only', 'MIL-PRF-123 allows matte Sn terminations', 'MIL-PRF-55681 has 10× higher capacitance density than 32535'],
      answer: 0,
      explanation: 'MIL-PRF-123 is the classic high-reliability space MLCC spec featuring 100% ultrasonic inspection (or DPA) and 168-hour voltage conditioning to eliminate internal delaminations and voids, whereas MIL-PRF-55681 is standard military ER.',
      ref: 'MIL-PRF-123 / MIL-PRF-55681',
      tip: 'MIL-PRF-32535 (T-level) brings modern high-CV base-metal-electrode (BME) MLCCs to spaceflight alongside legacy MIL-PRF-123 PME parts.'
    },
    {
      id: 'cap-08', topic: 'caps', difficulty: 'Senior',
      q: 'When using a Wet-Slug Tantalum capacitor (MIL-PRF-39006, e.g., CLR79/81), what unique mechanical/thermal advantage and risk must a CE account for?',
      choices: ['Zero ESR at 100 MHz, but melts at 60 °C', 'Very high CV/volume and benign self-healing, but must never see reverse voltage and requires hermetic glass-to-metal seal inspection against sulfuric acid electrolyte leakage', 'Lowest cost per µF on the market', 'Only operates in AC-coupled 400 Hz avionics'],
      answer: 1,
      explanation: 'Wet-slug tantalums pack huge energy density and self-heal Ta₂O₅ flaws via wet electrolyte, making them prized for aerospace hold-up banks—but they use corrosive sulfuric acid gel, so seal integrity and zero reverse bias are critical.',
      ref: 'MIL-PRF-39006',
      tip: 'Always check ripple-current heating and never exceed 0 V reverse bias on wet-slug tantalums.'
    },
    {
      id: 'cap-09', topic: 'caps', difficulty: 'Expert',
      q: 'What is "piezoelectric singing" in Class II MLCCs and why does it matter in analog/precision circuits?',
      choices: ['BaTiO₃ crystals mechanically expand/contract under AC voltage (electrostriction), generating audible whine and microphonic noise', 'Gold terminations vibrate at 2.4 GHz', 'Wet tantalum gel boils at 85 °C', 'NP0 capacitors emit ultrasonic waves above 100 V'],
      answer: 0,
      explanation: 'Ferroelectric BaTiO₃ is piezoelectric: AC ripple deforms the chip, flexing the PCB like a speaker cone (audible whine), and mechanical board vibration induces error voltages in high-impedance analog nodes.',
      ref: 'KEMET / Murata Class II Piezo App Notes',
      tip: 'Use Class I C0G/NP0 or film capacitors in PLL loop filters, precision ADC references, and audio/sensor front ends.'
    },
    {
      id: 'cap-10', topic: 'caps', difficulty: 'Core',
      q: 'In a MIL-PRF-55342 / 55365 / 32535 part number, what does Failure Rate Level "T" (e.g., CWR11...T) signify?',
      choices: ['Commercial Tin-plated termination', 'Space-level reliability screening (100% Weibull/space flow)', 'Temperature rating limited to +70 °C', 'Tape-and-reel packaging only'],
      answer: 1,
      explanation: 'Across DLA passive specs (55342, 55365, 32535), Level T designates the space-level product assurance tier with 100% screening, lot-acceptance testing, and tighter DPA/visual requirements than standard ER levels (M, P, R, S).',
      ref: 'MIL-PRF-55365 / MIL-PRF-32535 / MIL-PRF-55342',
      tip: 'Do not confuse Established Reliability "S" (0.001%/1000 hr) with Space Level "T"—always verify the spec’s space-level letter!'
    },

    // === 4. RESISTORS, INDUCTORS & MAGNETICS (passives) ===
    {
      id: 'pas-01', topic: 'passives', difficulty: 'Senior',
      q: 'A 0603 MIL-PRF-55342 chip resistor is rated for P_max = 100 mW and V_max = 50 V. At what "Critical Resistance" R_c = V_max² / P_max does the resistor become voltage-limited instead of power-limited?',
      choices: ['500 Ω', '2.5 kΩ', '25 kΩ', '250 kΩ'],
      answer: 2,
      explanation: 'Critical Resistance is R_c = V_max² / P_max = 50² / 0.100 = 2500 / 0.1 = 25 kΩ. Below 25 kΩ, rated power is reached before 50 V; above 25 kΩ, you hit V_max = 50 V (derated to 40 V at 80% NASA L1) at far less than 100 mW.',
      ref: 'MIL-PRF-55342 / NASA EEE-INST-002',
      tip: 'A 1 MΩ 0603 in a 45 V divider dissipates only 2 mW yet violates the 40 V (80% V_max) voltage limit—always split high-V dividers into series chains.'
    },
    {
      id: 'pas-02', topic: 'passives', difficulty: 'Core',
      q: 'Why does MIL-PRF-55342 derate chip resistor power linearly to zero at +150 °C starting from +70 °C?',
      choices: ['Solder melts at +150 °C', 'The +70 °C rated power assumes a fixed ΔT_max above ambient up to the +150 °C maximum film/termination temperature', 'Resistance drops to 0 Ω at +150 °C', 'Tin whiskers grow faster below +70 °C'],
      answer: 1,
      explanation: 'Rated power at +70 °C is defined by the maximum allowable hotspot temperature (+150 °C). Above +70 °C ambient/mounting temperature, available thermal headroom (150 °C − T_mount) shrinks linearly to 0% at +150 °C.',
      ref: 'MIL-PRF-55342 Fig. 1 Derating Curve',
      tip: 'At +110 °C board temperature, a 55342 resistor only has 50% of its +70 °C power rating left—BEFORE applying NASA 50% derating!'
    },
    {
      id: 'pas-03', topic: 'passives', difficulty: 'Senior',
      q: 'What causes "Sulfur Creep Corrosion" failure (open circuit) in thick-film chip resistors, and how is it prevented?',
      choices: ['Silver (Ag) inner electrodes react with airborne sulfur (H₂S) forming insulating Ag₂S whiskers; prevented using anti-sulfur inner electrodes or NiCr thin-film resistors', 'Copper traces dissolve in flux', 'Carbon film absorbs moisture and shorts', 'Gold terminations oxidize in nitrogen'],
      answer: 0,
      explanation: 'Standard thick-film chip resistors use Ag-Pd inner terminations beneath a porous glass overcoat. Trace sulfur in industrial/volcanic air or rubber gaskets converts Ag into non-conductive Ag₂S, driving the resistor open.',
      ref: 'ASTM B809 / Vishay Anti-Sulfur App Note',
      tip: 'In harsh/industrial or sealed-rubber-gasket assemblies, specify anti-sulfur thick-film (ASTM B809) or MIL-PRF-55342 thin-film NiCr.'
    },
    {
      id: 'pas-04', topic: 'passives', difficulty: 'Core',
      q: 'When converting a MIL-PRF-27 Level T transformer/inductor design to MIL-STD-981 Class S for spaceflight, which material test is mandatory for all organic varnishes, bobbins, and potting compounds?',
      choices: ['ASTM E595 Total Mass Loss (TML ≤ 1.0%) and Collected Volatile Condensable Material (CVCM ≤ 0.1%)', 'MIL-STD-883 TM 1014 Helium Fine Leak', 'IPC-6012 Class 2 Microsection', 'UL 94 V-0 Flame Test only'],
      answer: 0,
      explanation: 'MIL-STD-981 Class S enforces strict space vacuum outgassing limits per ASTM E595 (TML ≤ 1.0%, CVCM ≤ 0.1%) so potting, tape, and varnish do not fog spacecraft optics or degrade solar arrays.',
      ref: 'MIL-STD-981 / NASA SP-R-0022A / ASTM E595',
      tip: 'MIL-PRF-27 does NOT automatically enforce ASTM E595 outgassing or 2-axis X-ray inspection—always audit both when moving to Class S.'
    },
    {
      id: 'pas-05', topic: 'passives', difficulty: 'Senior',
      q: 'In MIL-STD-981 Class S magnetics, why is 2-axis radiographic (X-ray) inspection required instead of visual-only inspection?',
      choices: ['To verify copper wire gauge resistance', 'To detect internal potting voids, shifted/cracked ferrite cores, crossed/pinched magnet wire, and stray solder balls hidden inside the potted case', 'To demagnetize the core before flight', 'To measure core loss at 100 kHz'],
      answer: 1,
      explanation: 'Once a transformer or inductor is encapsulated in epoxy, optical inspection is blind. Orthogonal 0°/90° X-ray (MIL-STD-981 App. B/C) reveals internal potting voids (corona/thermal hazard), cracked cores, and wire-clearance violations.',
      ref: 'MIL-STD-981 Appendix B & C',
      tip: 'MIL-PRF-27 Level T allows much more lenient X-ray criteria (or none on some styles) than MIL-STD-981 Class S.'
    },
    {
      id: 'pas-06', topic: 'passives', difficulty: 'Core',
      q: 'What is the difference between MIL-PRF-55342 Characteristic "E" (or "H") and Characteristic "K" (or "M")?',
      choices: ['E/H are precision thin-film (±25 / ±50 ppm/°C); K/M are standard thick-film (±100 / ±300 ppm/°C)', 'E/H are wirewound; K/M are carbon composition', 'K/M are space-rated; E/H are commercial', 'E/H are rated for 500 V; K/M are rated for 5 V'],
      answer: 0,
      explanation: 'In MIL-PRF-55342, Characteristics E (±25 ppm/°C), H (±50 ppm/°C), and C/D cover precision sputtered thin-film (NiCr/TaN) resistors, while K (±100 ppm/°C) and M (±300 ppm/°C) denote thick-film.',
      ref: 'MIL-PRF-55342 §3.5 / Table I',
      tip: 'Use thin-film E/H in precision op-amp feedback and ADC dividers; thick-film K/M is noisier (excess 1/f current noise) and drifts more.'
    },
    {
      id: 'pas-07', topic: 'passives', difficulty: 'Expert',
      q: 'Why can a ferrite-core power inductor suffer sudden inductance collapse ("hard saturation") while a powdered-iron or Kool Mµ core exhibits "soft saturation"?',
      choices: ['Ferrite has a sharp B-H knee and high permeability that drops precipitously above B_sat (~0.35–0.45 T); distributed-gap powder cores roll off gradually', 'Powdered iron has zero core loss', 'Ferrite saturates only at DC = 0 A', 'Powdered iron uses air-core plastic bobbins only'],
      answer: 0,
      explanation: 'MnZn/NiZn ferrites have a sharp magnetic saturation threshold where µ drops rapidly, causing current spikes in switching regulators. Distributed air-gap powder cores shear the B-H curve so inductance rolls off gently with DC bias.',
      ref: 'Magnetics Design / TI SLVA797',
      tip: 'Remember ferrite B_sat drops significantly at +100 °C to +125 °C—always check hot saturation current, not just 25 °C specs!'
    },
    {
      id: 'pas-08', topic: 'passives', difficulty: 'Senior',
      q: 'In a high-voltage MIL-PRF-55342 resistor divider, why must you check self-heating mismatch even when total power is modest?',
      choices: ['Higher-value resistor sees higher I²R heating, creating a ΔT between the two resistors that causes TCR-induced ratio drift', 'Resistors become inductive above 10 V', 'Lower-value resistor always runs hotter regardless of current', 'Self-heating reduces voltage rating to 0 V'],
      answer: 0,
      explanation: 'In a series divider (R_top >> R_bot), the same current flows through both, so P = I²R concentrates in R_top. R_top runs hotter than R_bot, shifting the divider ratio by ΔT × TCR unless matched networks or multi-resistor strings are used.',
      ref: 'MIL-PRF-55342 / Vishay Precision App Note',
      tip: 'For precision HV dividers, use monolithic thin-film resistor networks (MIL-PRF-83401) or multiple identical resistors in series to equalize ΔT.'
    },
    {
      id: 'pas-09', topic: 'passives', difficulty: 'Core',
      q: 'What is the maximum hotspot temperature derating rule for Magnetics (MIL-PRF-27 / MIL-STD-981) under NASA EEE-INST-002 Level 1?',
      choices: ['Keep hotspot temperature ≥25 °C below the insulation class rating (e.g., ≤105 °C for Class 130)', 'Operate at 100% of insulation class rating', 'Keep hotspot below 40 °C', 'Derate inductance by 50%'],
      answer: 0,
      explanation: 'NASA EEE-INST-002 derates magnetics hotspot temperature (ambient + internal core/copper ΔT) by at least 25 °C below the winding insulation thermal class (e.g., 130 °C Class B → 105 °C max hotspot for L1) and working voltage to ≤70%.',
      ref: 'NASA EEE-INST-002 Magnetics Table',
      tip: 'Always add both I²R copper loss AND AC core loss (flux swing ΔB at switching frequency) when computing hotspot ΔT.'
    },
    {
      id: 'pas-10', topic: 'passives', difficulty: 'Expert',
      q: 'Why does MIL-STD-981 Class S prohibit magnet wire finer than AWG 42–44 (or require special qualification) and require stress-relief bends at termination posts?',
      choices: ['Ultra-fine wire breaks easily under thermal cycling, potting cure shrinkage, and launch vibration if pulled taut', 'Fine wire cannot carry DC current', 'AWG 44 has higher dielectric constant', 'Solder dissolves AWG 30 wire instantly'],
      answer: 0,
      explanation: 'Epoxy potting shrinks during cure and expands/contracts over −55 °C to +125 °C. Taut fine magnet wire snaps at rigid solder posts unless a slack/stress-relief loop and minimum wire gauge controls are enforced.',
      ref: 'MIL-STD-981 §3.5 / §4',
      tip: 'During magnetic DPA, inspect lead exits at terminal posts for nicked enamel, taut straight runs, and copper dissolution at solder joints.'
    },
    // === 5. THERMAL RESISTANCE & JUNCTION TEMP (thermal) ===
    {
      id: 'thm-01', topic: 'thermal', difficulty: 'Core',
      q: 'Why is datasheet θ_JA (Junction-to-Ambient) unreliable for calculating actual junction temperature T_J on a real multi-IC avionics PCB?',
      choices: ['θ_JA is measured on a single isolated IC on a standardized JEDEC 1s0p/2s2p coupon in still air and ignores neighboring heat sources, custom copper pours, airflow, and vacuum', 'θ_JA applies only to ceramic resistors', 'θ_JA is measured at −55 °C only', 'θ_JA assumes 100% of heat leaves the top lid'],
      answer: 0,
      explanation: 'Per JEDEC JESD51-2A/7 and TI SPRA953, θ_JA is strictly a relative package-to-package figure of merit on an isolated test coupon. Real boards have different copper area, adjacent heat-dissipating ICs preheating the plane, or vacuum.',
      ref: 'TI SPRA953 / JEDEC JESD51-7',
      tip: 'Use θ_JA only to compare Package A vs. Package B on identical JEDEC boards—never plug it into flight thermal derating.'
    },
    {
      id: 'thm-02', topic: 'thermal', difficulty: 'Core',
      q: 'On an un-heatsunk QFN or PowerPAD IC in air, you measure the top-center package surface T_T = 84 °C at P = 2.0 W. Which metric gives the realistic T_J?',
      choices: ['T_J = T_T + P × θ_JA', 'T_J = T_T + P × θ_JC(top)', 'T_J = T_T + P × Ψ_JT', 'T_J = T_T − P × Ψ_JB'],
      answer: 2,
      explanation: 'Because 70–90% of heat exits downward into the PCB rather than out the plastic top, multiplying total P by 1D θ_JC(top) wildly overpredicts T_J (often by 20–60 °C). Ψ_JT normalizes (T_J − T_T) to total P under natural 3D parallel flow.',
      ref: 'TI SPRA953 / SLVA462 / JESD51-2A',
      tip: 'For exposed-pad plastic ICs, Ψ_JT is typically 0.2–3.0 °C/W—usually 5–20× smaller than θ_JC(top).'
    },
    {
      id: 'thm-03', topic: 'thermal', difficulty: 'Senior',
      q: 'Why does Ψ_JT become INVALID if you clamp a heatsink or copper thermal strap onto the top of an IC?',
      choices: ['The heatsink alters the boundary condition by pulling most of the heat upward, violating the still-air heat-split ratio assumed by Ψ_JT', 'Ψ_JT applies only to aluminum packages', 'Heatsinks reduce package power to zero', 'Top straps convert Ψ_JT into θ_JA'],
      answer: 0,
      explanation: 'Ψ_JT is NOT a true 1D thermal resistance—it depends on the small natural fraction of heat (~10–30%) exiting the top in still air. Adding a top heatsink dramatically increases upward heat flow, so you must solve the 2-Resistor (2-R) parallel network.',
      ref: 'JEDEC JESD51-8 & JESD51-14',
      tip: 'With a top heatsink/strap, compute R_eff = (θ_JC(top) + R_TIM + R_hs) || (θ_JB + R_pcb) instead of using Ψ_JT.'
    },
    {
      id: 'thm-04', topic: 'thermal', difficulty: 'Core',
      q: 'Where must board temperature T_B be measured to accurately use T_J = T_B + P × Ψ_JB on a populated PCB?',
      choices: ['At the far corner of the PCB near the card-edge mounting screw', 'On the PCB copper trace/pad within <1 mm of the center lead or exposed thermal pad', 'In the ambient air 10 cm above the board', 'On the power supply input connector'],
      answer: 1,
      explanation: 'JEDEC JESD51-12 defines T_B on the PCB copper adjacent (<1 mm) to the package leads/thermal pad. Measuring centimeters away across low-conductivity FR-4 introduces large unmodeled board ΔT error.',
      ref: 'JEDEC JESD51-12 / TI SLVA462',
      tip: 'In a lab thermal survey, Ψ_JB naturally captures neighbor preheating because T_B is measured directly on the preheated local copper.'
    },
    {
      id: 'thm-05', topic: 'thermal', difficulty: 'Senior',
      q: 'When modeling a conduction-cooled PowerPAD/QFN IC in a spaceflight vacuum box, which thermal path dominates?',
      choices: ['Still-air θ_JA convection', 'Conduction stackup: θ_JC(bot) + solder joint (with void factor) + thermal via array + TIM + PCB/chassis rail', 'Top plastic mold convection via Ψ_JT', 'Lead-tip convective boundary layer'],
      answer: 1,
      explanation: 'In vacuum, air convection vanishes completely (θ_JA → ∞ for convection). Heat conducts downward from die through θ_JC(bot), solder, capped/filled thermal vias into internal copper planes, and through TIM/wedgelocks to the chassis.',
      ref: 'MIL-STD-883 TM 1012 / TI SLMA002',
      tip: 'Every 1 °C/W across solder voids or poor TIM directly adds P × 1 °C to T_J in vacuum—never leave un-tented open vias under a thermal pad.'
    },
    {
      id: 'thm-06', topic: 'thermal', difficulty: 'Senior',
      q: 'Why can using thick 24 AWG thermocouple wire on the top of a small QFN/SOIC package cause a dangerously optimistic (too low) T_T reading?',
      choices: ['Thick copper/alloy thermocouple leads act as an unintended mini-heatsink, wicking heat away from the tiny plastic top surface', '24 AWG wire has higher Seebeck voltage', '24 AWG wire melts at 85 °C', 'Small packages require 10 AWG wire for accuracy'],
      answer: 0,
      explanation: 'Plastic mold compound has low thermal conductivity (~0.6–1 W/m·K). A heavy 24 AWG thermocouple conducts significant heat out along its wires, cooling the local spot and under-reporting T_T by 5–20 °C.',
      ref: 'TI SPRA953 / JEDEC JESD51-2A',
      tip: 'Always bond fine 36–40 AWG Type K/T thermocouples with a tiny dot of thermally conductive epoxy, and route leads flat along the board.'
    },
    {
      id: 'thm-07', topic: 'thermal', difficulty: 'Expert',
      q: 'You point an IR thermal camera (emissivity set to 0.95) at a bare, shiny gold-plated Kovar lid of a hermetic MIL-PRF-38535 IC. What happens?',
      choices: ['The camera reads far too LOW because shiny metal has very low emissivity (ε ≈ 0.05–0.15) and reflects cool ambient surroundings', 'The camera reads +50 °C too high', 'Gold lids have emissivity 0.99 automatically', 'IR cameras only measure current, not temperature'],
      answer: 0,
      explanation: 'Bare polished metal has low emissivity (0.05–0.20) and high reflectivity, so an IR camera set to ε = 0.95 mostly sees reflected room/chamber walls and drastically under-reports true lid temperature.',
      ref: 'FLIR / TI Thermal Measurement Guide',
      tip: 'Apply a small piece of matte black Kapton/emissivity tape or flat black paint (known ε ≈ 0.95) on shiny metal lids before IR imaging.'
    },
    {
      id: 'thm-08', topic: 'thermal', difficulty: 'Senior',
      q: 'What PCB design mistake under an exposed thermal pad commonly causes >30% solder voids and poor thermal transfer?',
      choices: ['Using IPC-4761 Type VII copper-filled & capped vias', 'Placing large open un-tented vias directly in the thermal pad, allowing molten solder to wick down the barrels', 'Connecting the pad to solid internal ground planes without thermal reliefs', 'Using Sn63Pb37 solder paste with a segmented stencil'],
      answer: 1,
      explanation: 'Open vias inside an exposed pad act like capillary straws during reflow, sucking solder out of the joint and trapping flux gas—creating large voids under the die flag and raising effective θ_JC(bot).',
      ref: 'IPC-4761 / TI SLMA002 PowerPAD Guide',
      tip: 'Specify IPC-4761 Type VII (filled and planarized/capped) vias-in-pad, and NEVER use spoked thermal-relief pads on power thermal pads.'
    },
    {
      id: 'thm-09', topic: 'thermal', difficulty: 'Expert',
      q: 'A datasheet lists Ψ_JT = 18 °C/W and θ_JC(top) = 12 °C/W for a standard plastic SOIC. What should a Component Engineer immediately suspect?',
      choices: ['A mislabeled or erroneous datasheet parameter, because for plastic packages Ψ_JT should be smaller than θ_JC(top)', 'The SOIC has a diamond substrate', 'Ψ_JT is always greater than θ_JC(top)', 'The package is rated for 500 W'],
      answer: 0,
      explanation: 'By definition, Ψ_JT = (T_J − T_T)/P_total where only a small fraction of P exits the top, whereas θ_JC(top) forces 100% of P through the top. Thus Ψ_JT < θ_JC(top) is a fundamental physics sanity check.',
      ref: 'TI SPRA953 / JEDEC JESD51',
      tip: 'Run the sanity check Ψ_JT ≪ θ_JC(top) and Ψ_JB ≈ θ_JB on every vendor thermal table before trusting it in WCCA.'
    },
    {
      id: 'thm-10', topic: 'thermal', difficulty: 'Core',
      q: 'In a 2-Resistor (2-R) compact thermal model where R_top = 6 °C/W and R_bot = 12 °C/W to the same chassis sink, what is the effective junction-to-sink thermal resistance R_eff?',
      choices: ['18 °C/W', '9 °C/W', '4 °C/W', '2 °C/W'],
      answer: 2,
      explanation: 'Parallel thermal resistances combine just like parallel electrical resistors: R_eff = (R_top × R_bot) / (R_top + R_bot) = (6 × 12) / (6 + 12) = 72 / 18 = 4.0 °C/W (with 2/3 of the heat flowing through the lower-resistance top path).',
      ref: 'JEDEC JESD51-8 & JESD51-14',
      tip: 'Parallel paths always yield R_eff LESS than the smallest individual branch—this is how top thermal straps rescue hot FPGAs.'
    },

    // === 6. DERATING, WCCA & RELIABILITY PHYSICS (reliability) ===
    {
      id: 'rel-01', topic: 'reliability', difficulty: 'Core',
      q: 'Under NASA EEE-INST-002 Level 1, what is the standard maximum junction temperature T_J limit for silicon microcircuits and discrete semiconductors?',
      choices: ['150 °C or T_J(max)', '110 °C or T_J(max) − 40 °C (whichever is lower)', '85 °C fixed for all parts', '125 °C regardless of T_J(max)'],
      answer: 1,
      explanation: 'NASA EEE-INST-002 Level 1 caps semiconductor junction temperature at ≤110 °C or 40 °C below rated T_J(max) (whichever is lower) to preserve electromigration, oxide, and bond-interface lifetimes.',
      ref: 'NASA EEE-INST-002 Section M4 / S4',
      tip: 'For a 150 °C-rated IC, 150 − 40 = 110 °C; for a 125 °C-rated IC, 125 − 40 = 85 °C! Always take the lower of the two.'
    },
    {
      id: 'rel-02', topic: 'reliability', difficulty: 'Core',
      q: 'In the Arrhenius acceleration equation AF = exp[(E_a / k_B) × (1/T_use − 1/T_stress)], which temperatures MUST be plugged into T_use and T_stress?',
      choices: ['Degrees Celsius (°C)', 'Absolute temperature in Kelvin (K = °C + 273.15)', 'Degrees Fahrenheit (°F)', 'Delta T above ambient only'],
      answer: 1,
      explanation: 'Thermodynamic rate equations (Arrhenius, Black’s EM equation) require absolute temperature in Kelvin (K). Using °C in 1/T produces completely wrong acceleration factors.',
      ref: 'JEDEC JEP122H (Failure Mechanisms)',
      tip: 'Rule of thumb for E_a ≈ 0.7 eV near 100 °C: every +10 °C rise roughly doubles chemical/diffusion failure rates.'
    },
    {
      id: 'rel-03', topic: 'reliability', difficulty: 'Senior',
      q: 'According to Black’s Equation for Electromigration (MTTF ∝ J⁻ⁿ · exp(E_a / k_B T)), if aluminum interconnect thinning reduces trace cross-section by 50% (doubling current density J with n = 2), how does MTTF change?',
      choices: ['Drops by 2× (50% remaining)', 'Drops by 4× (25% remaining)', 'Increases by 2×', 'Unchanged if ambient is 25 °C'],
      answer: 1,
      explanation: 'Because MTTF scales as J⁻ⁿ (typically n ≈ 2 for Al interconnects), halving cross-sectional area doubles J and cuts electromigration lifetime by 2² = 4×—plus extra I²R self-heating further accelerates failure.',
      ref: 'JEDEC JEP122H / Black’s Equation',
      tip: 'In DPA metallization thinning MRBs, compute BOTH current density J (MA/cm²) AND Black’s MTTF ratio at mission T_J.'
    },
    {
      id: 'rel-04', topic: 'reliability', difficulty: 'Senior',
      q: 'Which reliability physics model governs solder-joint and wire-bond low-cycle fatigue under repeated ΔT thermal cycling?',
      choices: ['Coffin-Manson / Norris-Landzberg (N_f ∝ ΔT⁻ᵐ)', 'Paschen’s Law', 'Friis Transmission Equation', 'Beer-Lambert Law'],
      answer: 0,
      explanation: 'Thermal-cycle fatigue life (solder joints, BGA balls, wire heels) follows the Coffin-Manson power law (extended by Norris-Landzberg for dwell time and T_max), where cycles-to-failure drops sharply as (ΔT)^−m (m ≈ 1.9–2.5 for SnPb solder).',
      ref: 'JEDEC JEP122H / IPC-9701',
      tip: 'Cutting ΔT in half roughly quadruples to 5×s solder fatigue life—reducing thermal swing is far more effective than beefing up fillets.'
    },
    {
      id: 'rel-05', topic: 'reliability', difficulty: 'Senior',
      q: 'Why can a modern trench/vertical Power MOSFET fail inside its published 1-ms DC-slope Safe Operating Area (SOA) line at high V_DS?',
      choices: ['Spirito (electro-thermal) instability: positive temperature coefficient of carrier injection creates localized current-hogging hotspots at high V_DS', 'Gate oxide becomes superconducting', 'Drain inductance shorts to source at DC', 'Body diode blocks reverse current'],
      answer: 0,
      explanation: 'At low V_GS / high V_DS in linear mode, V_th has a negative temperature coefficient (−mV/°C): a slightly warmer cell turns on harder, hogs current, heats faster, and enters thermal runaway—creating a steeper "Spirito" roll-off on true SOA curves.',
      ref: 'Infineon / TI MOSFET Linear Mode App Note',
      tip: 'Older datasheets drew constant-power 45° SOA lines without Spirito derating—always verify linear/hot-swap SOA with the manufacturer.'
    },
    {
      id: 'rel-06', topic: 'reliability', difficulty: 'Core',
      q: 'What is the purpose of Worst-Case Circuit Analysis (WCCA) in aerospace/defense hardware design?',
      choices: ['Verify circuit performance and part stress stay within limits when all tolerances, temperature drifts, aging, and radiation shifts stack simultaneously in the worst direction', 'Test only typical 25 °C nominal values on one bench prototype', 'Replace all MIL-PRF parts with commercial 5% parts', 'Measure only PCB bare-board impedance'],
      answer: 0,
      explanation: 'WCCA combines Extreme Value Analysis (EVA), Root-Sum-Square (RSS), or Monte Carlo simulation using beginning-of-life tolerances plus end-of-life temperature, aging, and radiation drifts to prove zero flight failures.',
      ref: 'TOR-2006(8583)-5719 / NASA WCCA Guide',
      tip: 'Don’t forget radiation-induced V_OS / I_B / β shifts and MLCC DC-bias + aging capacitance loss in your WCCA spreadsheets!'
    },
    {
      id: 'rel-07', topic: 'reliability', difficulty: 'Core',
      q: 'In the classic "Bathtub Curve" of component reliability, which region does 100% Burn-In (TM 1015) eliminate before flight delivery?',
      choices: ['Infant Mortality (early decreasing hazard rate)', 'Constant Random Failure (useful life)', 'End-of-Life Wearout', 'Storage Shelf-Life'],
      answer: 0,
      explanation: '100% screening and burn-in accelerate latent manufacturing defects (oxide pinholes, marginal bonds, contamination) so weak devices fail in the factory ("infant mortality") rather than on orbit.',
      ref: 'MIL-HDBK-217 / JEDEC JEP122H',
      tip: 'Burn-in cannot extend the wearout cliff—excessive burn-in without life margin actually consumes useful wearout life.'
    },
    {
      id: 'rel-08', topic: 'reliability', difficulty: 'Expert',
      q: 'How does ESA ECSS-Q-ST-30-11C differ from NASA EEE-INST-002 on semiconductor voltage/temperature derating in several categories?',
      choices: ['ECSS often specifies explicit fixed parameter percentages (e.g., V_DS ≤ 80% vs NASA L1 75%) and strict worst-case T_J ≤ 110 °C / T_max−40 °C alignment—requiring careful cross-mapping on joint US/EU missions', 'ECSS allows 120% overvoltage on capacitors', 'NASA allows unlimited T_J up to 175 °C', 'They are word-for-word identical documents'],
      answer: 0,
      explanation: 'While broadly aligned in philosophy, NASA EEE-INST-002 (Levels 1/2/3) and ESA ECSS-Q-ST-30-11C differ in exact derating percentages for MOSFET V_DS, MLCCs, Ta polymers, and resistors—joint programs must audit the stricter envelope.',
      ref: 'NASA EEE-INST-002 / ECSS-Q-ST-30-11C',
      tip: 'When supporting an international payload, build a "strictest-of-both" derating table at PDR so no re-design is needed at CDR.'
    },
    {
      id: 'rel-09', topic: 'reliability', difficulty: 'Senior',
      q: 'Under NASA EEE-INST-002 Level 1, what is the voltage derating limit for discrete semiconductors (BJT V_CEO, MOSFET V_DS, Diode V_RRM)?',
      choices: ['100% of rated breakdown', '75% of rated voltage (and 50–75% of power/current)', '25% of rated voltage', '95% of rated voltage'],
      answer: 1,
      explanation: 'NASA EEE-INST-002 Level 1 caps BJT/MOSFET/Diode peak reverse/blocking voltage at 75% (80% for Level 2), including switching ringing and inductive spikes—not just steady-state DC.',
      ref: 'NASA EEE-INST-002 Section S4',
      tip: 'Remember avalanche/SEGR derating in space: for power MOSFETs exposed to heavy ions, V_DS may need to be derated well below 75% (often ≤50%)!'
    },
    {
      id: 'rel-10', topic: 'reliability', difficulty: 'Expert',
      q: 'What is Time-Dependent Dielectric Breakdown (TDDB) in CMOS gate oxides?',
      choices: ['Gradual trap generation in ultra-thin SiO₂/high-k gate dielectrics under continuous electric field and temperature until a conductive percolation path shorts gate to channel', 'Instantaneous 2 kV HBM ESD strike', 'Tin whisker bridging two QFP pins', 'Thermal grease drying out after 10 years'],
      answer: 0,
      explanation: 'TDDB is a wearout mechanism in MOS gate oxides driven by electric field (V_GS / t_ox) and temperature. Over-voltaging core supplies (even by +10–15%) exponentially shrinks TDDB lifetime.',
      ref: 'JEDEC JEP122H / JESD92',
      tip: 'On deep-submicron FPGAs/ASICs, tighten core-rail WCCA tolerances and avoid over-voltage burn-in conditions that exceed foundry TDDB limits.'
    },

    // === 7. RADIATION EFFECTS — TID, SEE & DD (radiation) ===
    {
      id: 'rad-01', topic: 'radiation', difficulty: 'Core',
      q: 'What does an "R" or "F" or "H" Radiation Hardness Assurance (RHA) designator in a MIL-PRF-38535 SMD PIN (e.g., 5962R... or 5962F...) certify?',
      choices: ['RoHS lead-free compliance', 'Lot-verified Total Ionizing Dose (TID) hardness level (e.g., R = 100 krad(Si), F = 300 krad(Si), H = 1 Mrad(Si)) per TM 1019', 'RF impedance matching at 50 Ω', 'Reflow temperature up to 260 °C'],
      answer: 1,
      explanation: 'DLA RHA prefix/designator letters on 38535/19500 parts indicate verified TID capability per MIL-STD-883 TM 1019: M (3 krad), D (10 krad), P (30 krad), L (50 krad), R (100 krad), F (300 krad), G (500 krad), H (1 Mrad).',
      ref: 'MIL-PRF-38535 §3.6.2 / MIL-STD-883 TM 1019',
      tip: 'An RHA designator certifies TID only—it does NOT automatically guarantee Single-Event Effects (SEL/SEU/SEGR) immunity; check the SEE report!'
    },
    {
      id: 'rad-02', topic: 'radiation', difficulty: 'Senior',
      q: 'What is ELDRS (Enhanced Low Dose Rate Sensitivity), and which technology is famously vulnerable to it?',
      choices: ['Bipolar linear ICs (op-amps, comparators, voltage references) degrade much MORE at space-like low dose rates (≤10 mrad(Si)/s) than at high lab rates (50–300 rad(Si)/s)', 'CMOS SRAMs erase faster in vacuum', 'Metal film resistors gain resistance in protons', 'GaN FETs only fail at high dose rates'],
      answer: 0,
      explanation: 'In bipolar oxides, trapped holes and hydrogen ions migrate slowly; high-dose-rate lab testing (TM 1019 Cond. A) causes charge recombination that masks damage, whereas low space dose rates (≤10 mrad(Si)/s) allow full interface-trap buildup.',
      ref: 'MIL-STD-883 TM 1019 Condition D',
      tip: 'For any bipolar or BiCMOS linear IC on a space mission, insist on ELDRS-free certification or TM 1019 low-dose-rate (≤10 mrad/s) lot data.'
    },
    {
      id: 'rad-03', topic: 'radiation', difficulty: 'Core',
      q: 'Which Single-Event Effect (SEE) is potentially DESTRUCTIVE to a CMOS IC if power is not rapidly removed, because a heavy ion triggers a parasitic PNPN SCR short from VDD to GND?',
      choices: ['Single-Event Upset (SEU)', 'Single-Event Latch-Up (SEL)', 'Single-Event Transient (SET)', 'Single-Event Functional Interrupt (SEFI)'],
      answer: 1,
      explanation: 'SEL occurs when a heavy ion deposits enough charge to forward-bias the parasitic p-n-p-n thyristor between CMOS wells, latching a sustained high-current short that can melt metallization or bond wires unless current-limited/power-cycled.',
      ref: 'JESD57 / MIL-STD-883 TM 1020',
      tip: 'Always verify SEL LET_th (e.g., ≥75–85 MeV·cm²/mg at worst-case T_max and V_max) or design fast current-limiting latch-up protection.'
    },
    {
      id: 'rad-04', topic: 'radiation', difficulty: 'Senior',
      q: 'Which two catastrophic Single-Event Effects threaten power MOSFETs in spaceflight DC-DC converters, and what is the primary circuit mitigation?',
      choices: ['SEU and SET; mitigated by Triple Modular Redundancy', 'SEB (Single-Event Burnout) and SEGR (Single-Event Gate Rupture); mitigated by selecting rad-hard MOSFETs and derating V_DS (and V_GS) well below rated limits', 'ELDRS and TDDB; mitigated by 150 °C bake', 'PIND and Purple Plague; mitigated by conformal coat'],
      answer: 1,
      explanation: 'Heavy ions traversing the high-field drain-source or gate-drain region of an OFF-state power MOSFET can trigger parasitic BJT avalanche burnout (SEB) or punch a conductive filament through the gate oxide (SEGR).',
      ref: 'NASA EEE-INST-002 / MIL-STD-750 TM 1080',
      tip: 'Always inspect the MOSFET’s SOA-like SEB/SEGR heavy-ion Safe Operating Area curve (V_DS vs. V_GS at target LET)—50% V_DS derating is common.'
    },
    {
      id: 'rad-05', topic: 'radiation', difficulty: 'Senior',
      q: 'Unlike ionizing TID (which deposits electron-hole pairs in oxides), what does Displacement Damage (DD, NIEL) primarily degrade?',
      choices: ['Plastic package color only', 'Bulk silicon/GaAs crystal lattice (creating recombination centers), degrading optocoupler CTR, solar cells, CCDs, and bipolar transistor gain (h_FE)', 'Ceramic MLCC capacitance', 'Solder joint tensile strength'],
      answer: 1,
      explanation: 'Protons and neutrons knock atoms out of crystal lattice sites (Non-Ionizing Energy Loss, NIEL), shortening minority-carrier lifetime—devastating optocouplers, LEDs, photodiodes, CCDs, and low-current bipolar transistors.',
      ref: 'MIL-STD-750 TM 1017 / NASA GSFC Rad Guide',
      tip: 'Optocouplers are notorious for proton Displacement Damage—always specify radiation-tolerant optos and budget huge CTR margin at EOL.'
    },
    {
      id: 'rad-06', topic: 'radiation', difficulty: 'Core',
      q: 'What does LET (Linear Energy Transfer, in MeV·cm²/mg) measure in Single-Event Effects testing?',
      choices: ['Total cumulative dose in krad(Si)', 'The rate of energy loss (charge deposited per unit path length) by a heavy ion as it traverses silicon', 'Neutron fluence per cm²', 'X-ray tube filament current'],
      answer: 1,
      explanation: 'LET quantifies how densely a heavy ion ionizes silicon along its track. Higher-LET ions (like Xe, Au, or Fe in galactic cosmic rays) deposit denser charge columns, capable of tripping higher-threshold SEUs or SEL.',
      ref: 'JESD57 / ASTM F1192',
      tip: 'Remember: spaceflight protons can also cause SEEs indirectly via nuclear spallation recoils in silicon—test proton SEE for sensitive memories/FPGAs.'
    },
    {
      id: 'rad-07', topic: 'radiation', difficulty: 'Core',
      q: 'What is the difference between a Single-Event Upset (SEU) and a Single-Event Transient (SET)?',
      choices: ['SEU flips a stored memory/latch bit; SET is a temporary voltage glitch in combinational/analog logic that only becomes an error if clocked or propagated', 'SEU permanently destroys the chip; SET is always harmless', 'SET occurs only in resistors', 'SEU requires 1 Mrad TID first'],
      answer: 0,
      explanation: 'An SEU changes state in a bistable element (SRAM, flip-flop), whereas an SET is a transient pulse on an op-amp, comparator, or logic gate output—which can cause spurious resets or false triggers on power/clock lines.',
      ref: 'NASA GSFC / JEDEC JESD57',
      tip: 'An SET on a voltage supervisor or LDO enable pin can unexpectedly reset an entire flight computer—filter or harden analog control nodes.'
    },
    {
      id: 'rad-08', topic: 'radiation', difficulty: 'Expert',
      q: 'During MIL-STD-883 TM 1019 TID testing, why must biased worst-case irradiation be followed by a room-temperature / 100 °C rebound anneal check on MOS parts?',
      choices: ['Interface traps can continue growing while oxide-trapped holes anneal out ("rebound"), shifting N-MOS V_th positive and potentially causing late functional failure', 'To dry out moisture from the Co-60 pool', 'To melt any tin whiskers', 'Rebound happens only in resistors'],
      answer: 0,
      explanation: 'Immediately post-irradiation, positive oxide-trapped charge shifts V_th negative; during subsequent annealing, oxide holes neutralize faster than slower-forming interface traps, causing V_th to "rebound" above pre-rad limits.',
      ref: 'MIL-STD-883 TM 1019 §3.10',
      tip: 'Check both post-rad AND post-anneal parametric plots in TM 1019 reports, especially for N-channel threshold voltage and leakage.'
    },
    {
      id: 'rad-09', topic: 'radiation', difficulty: 'Senior',
      q: 'What is RDM (Radiation Design Margin) in spaceflight parts engineering?',
      choices: ['The ratio of tested/qualified part TID (or DD) capability to the mission’s worst-case shielded environment dose (typically ≥2× for Level 1)', 'The physical thickness of an aluminum chassis', 'The number of spare parts in flight stores', 'The clock margin of a rad-hard FPGA'],
      answer: 0,
      explanation: 'Mission RDM = (Part Capability) / (Predicted Environment Dose behind spacecraft shielding). NASA/DoD space programs typically require RDM ≥ 2.0 (or higher for ELDRS/untested lot-to-lot variance).',
      ref: 'NASA EEE-INST-002 / ECSS-E-ST-10-12C',
      tip: 'If a COTS lot has no RHA pedigree, you either run Lot-Acceptance TID testing (RLAT) on the exact flight wafer lot or require a much larger RDM.'
    },
    {
      id: 'rad-10', topic: 'radiation', difficulty: 'Expert',
      q: 'Why does worst-case SEL (Single-Event Latch-Up) heavy-ion testing ALWAYS run at maximum rated temperature (e.g., 125 °C) and maximum supply voltage (VDD_max)?',
      choices: ['Higher temperature lowers well/substrate resistance and increases parasitic BJT gain (β), while higher VDD sustains holding current—dramatically lowering SEL threshold LET', 'Cold temperatures cause latch-up easier', '125 °C softens the ceramic lid so ions penetrate', 'VDD_max reduces ion LET'],
      answer: 0,
      explanation: 'Parasitic SCR triggering threshold drops sharply as temperature rises (higher bipolar gain, lower V_BE) and voltage increases. Testing SEL at 25 °C nominal VDD can falsely declare a part "SEL-immune".',
      ref: 'JEDEC JESD57 / MIL-STD-883 TM 1020',
      tip: 'When reviewing an SEL test report, first check the test temperature and VDD—25 °C-only SEL data is non-conservative for hot flight boards.'
    },

    // === 8. DPA, WIRE-BONDING & DIE ATTACH (dpa) ===
    {
      id: 'dpa-01', topic: 'dpa', difficulty: 'Core',
      q: 'In a MIL-STD-1580 Destructive Physical Analysis (DPA) flow for a hermetic cavity microcircuit, why must TM 1018 RGA (Internal Gas Analysis) come BEFORE delidding?',
      choices: ['Delidding vents the cavity atmosphere, permanently destroying the trapped moisture/gas sample needed for mass spectrometry', 'RGA requires the lid to be removed first', 'Delidding magnetizes the gold bond wires', 'RGA is only performed on plastic PEMs'],
      answer: 0,
      explanation: 'Standard DPA flows run External Visual → X-Ray → PIND → Fine/Gross Leak → RGA (puncturing the lid in vacuum) → Delid → Internal Visual (TM 2010) → Bond Pull (TM 2011) → Die Shear (TM 2019).',
      ref: 'MIL-STD-1580',
      tip: 'Always verify the DPA lab’s traveler order: running gross leak before fine leak or delidding before RGA ruins the sample.'
    },
    {
      id: 'dpa-02', topic: 'dpa', difficulty: 'Core',
      q: 'During a MIL-STD-883 TM 2011 wire-bond pull test on 1.0 mil Au wire, all pull forces measure 4.2 gf (above the 2.5 gf limit), but 3 bonds fail as Code 4 (Ball Lift). What is the disposition?',
      choices: ['PASS, because 4.2 gf exceeds 2.5 gf', 'REJECT LOT — Code 4 (Bond Lift) or Code 5 (Pad Crater) indicates a defective bond interface or pad contamination regardless of pull force', 'PASS if heated to 150 °C', 'Re-bond over the same lifted site'],
      answer: 1,
      explanation: 'A healthy wire bond should break in the wire itself (Code 1 neck or Code 2 mid-span), never at the bond-to-pad interface. Code 4 lift (often from fluorine/organic pad contamination or Kirkendall voiding) is an automatic process reject.',
      ref: 'MIL-STD-883 TM 2011 / MIL-STD-1580',
      tip: 'Never sign off a DPA bond-pull report by looking only at min/mean gf—always audit the failure-mode code distribution!'
    },
    {
      id: 'dpa-03', topic: 'dpa', difficulty: 'Senior',
      q: 'What is "Purple Plague" in Au-Al wire-bonding, and what actually causes the bond to fail?',
      choices: ['Cobalt dye from epoxy bleed', 'Rapid growth of brittle AuAl₂ ("purple") intermetallic and asymmetric Au-into-Al diffusion creating a row of Kirkendall voids at the interface after high-temp aging', 'Oxidation of copper leadframes at −55 °C', 'Tin whisker growth on gold pads'],
      answer: 1,
      explanation: 'A thin (<1 µm) Au-Al intermetallic layer is normal and strong. However, excessive 150 °C+ aging, thermal overstress, or halogen/fluorine pad contamination drives rapid AuAl₂ growth and Kirkendall micro-void coalescence, causing brittle Code 4 ball lifts.',
      ref: 'MIL-STD-883 TM 1008 / TM 2011 DPA',
      tip: 'If you see Code 4 lifts on post-burn-in DPA, cross-section or FIB the ball interface to check for continuous Kirkendall void lines.'
    },
    {
      id: 'dpa-04', topic: 'dpa', difficulty: 'Core',
      q: 'Per MIL-STD-883 TM 2010 internal visual inspection, what is the acceptable Au ball-bond squash diameter range relative to wire diameter?',
      choices: ['1.0× to 1.5× wire diameter', '2.0× to 5.0× wire diameter (with ≥75% of ball on pad for Class S)', '6.0× to 10.0× wire diameter', '0.5× to 1.0× wire diameter'],
      answer: 1,
      explanation: 'Below 2.0× wire diameter, ultrasonic/thermosonic bond area is insufficient; above 5.0×, excessive ultrasonic energy crushes the ball and risks cratering the SiO₂ dielectric beneath the Al bond pad.',
      ref: 'MIL-STD-883 TM 2010 §3.2',
      tip: 'Over-squashed balls (>5×) can pass initial pull tests yet cause latent leakage or pad cratering during thermal cycling.'
    },
    {
      id: 'dpa-05', topic: 'dpa', difficulty: 'Senior',
      q: 'Under MIL-STD-883 TM 2012 / TM 2010, why is a 55% corner void under a power MOSFET or driver die a critical reject even if the perimeter epoxy fillet looks 80% complete?',
      choices: ['Perimeter fillet hides internal air pockets; a large corner void blocks heat conduction, creating a severe local thermal hotspot and mechanical die-crack stress', 'Voids increase parasitic capacitance at 1 Hz', 'Epoxy voids turn into gold during burn-in', 'Corner voids are only cosmetic'],
      answer: 0,
      explanation: 'Visual perimeter fillet inspection cannot see beneath the die. A >50% corner void leaves the silicon corner mechanically cantilevered (crack risk) and forces heat around the void, spiking junction temperature by 30–50 °C.',
      ref: 'MIL-STD-883 TM 2012 & TM 2019',
      tip: 'Require 100% X-ray (TM 2012) on power dice and audit both single-void (<15%) and total-void (<25%) limits.'
    },
    {
      id: 'dpa-06', topic: 'dpa', difficulty: 'Senior',
      q: 'What minimum wire-loop clearance must uninsulated gold/aluminum bond wires maintain above unpassivated die edges or scribe lines per MIL-STD-883 TM 2010?',
      choices: ['0.25× wire diameter', '≥2× wire diameter (or ≥0.002 in / 50 µm depending on clause)', '100× wire diameter', 'Touching is allowed if passivated'],
      answer: 1,
      explanation: 'Low or sagging wire loops (<2× wire diameter over unpassivated silicon/scribe lines) can flex downward under launch shock, random vibration, or PIND and short the signal directly to substrate potential.',
      ref: 'MIL-STD-883 TM 2010 §3.2',
      tip: 'Check side-angle optical/SEM views and 90° X-ray in DPA—top-down photos hide sagging loops over die edges.'
    },
    {
      id: 'dpa-07', topic: 'dpa', difficulty: 'Expert',
      q: 'When performing DPA on a Plastic Encapsulated Microcircuit (PEM), what technique must be used BEFORE acid decapsulation to detect internal mold-compound delamination?',
      choices: ['CSAM / C-Mode Scanning Acoustic Microscopy (J-STD-035)', 'Helium Fine Leak (TM 1014)', 'PIND (TM 2020)', 'Solvent boiling in acetone'],
      answer: 0,
      explanation: 'Acid decapsulation dissolves the epoxy mold compound, erasing evidence of die-paddle, leadframe, or die-top delamination. Non-destructive CSAM ultrasound detects air-gap delaminations before destructive opening.',
      ref: 'J-STD-035 / MIL-STD-1580',
      tip: 'In PEM DPA, always run CSAM both as-received AND after simulated MSL reflow preconditioning if popcorning is suspected.'
    },
    {
      id: 'dpa-08', topic: 'dpa', difficulty: 'Core',
      q: 'What is the maximum allowable heel tear/nick on an ultrasonic Al-1%Si wedge bond per MIL-STD-883 TM 2010?',
      choices: ['Up to 75% of wire thickness', '≤25% reduction in wire width/thickness at the heel', '0% deformation allowed', '50% heel crack is acceptable if pull > 1 gf'],
      answer: 1,
      explanation: 'Ultrasonic wedge bonding naturally flattens the heel slightly, but sharp tool edges or steep loop exit angles can tear the heel (>25% cross-section loss), causing early fatigue fractures (Code 3) under thermal cycling.',
      ref: 'MIL-STD-883 TM 2010',
      tip: 'Al wedge heel cracks are the #1 thermal-cycling failure mode in power hybrids—inspect heel radii under high-angle SEM.'
    },
    {
      id: 'dpa-09', topic: 'dpa', difficulty: 'Senior',
      q: 'In MIL-STD-883 TM 2019 Die Shear testing, if a die separates cleanly at <2× minimum limit with zero residual die-attach material on the substrate, what does that reveal?',
      choices: ['Normal cohesive failure', 'Adhesive/interfacial failure from oxidized eutectic preform, contaminated header plating, or uncured/expired silver epoxy', 'Excessive wire loop height', 'Successful silicon cleavage'],
      answer: 1,
      explanation: 'Strong die attach fails cohesively (leaving epoxy/eutectic or fractured silicon on the header) at high force. Clean adhesive separation at low force proves poor wetting or contamination at the attach interface.',
      ref: 'MIL-STD-883 TM 2019 §3.1',
      tip: 'Always record BOTH the shear force (kgf) AND the separation mode (cohesive vs. adhesive vs. silicon fracture).'
    },
    {
      id: 'dpa-10', topic: 'dpa', difficulty: 'Expert',
      q: 'During DPA of an IC wafer die cross-section, what does "step coverage <50%" in aluminum metallization over a SiO₂ contact window indicate?',
      choices: ['Anomalous metal thinning over steep oxide steps, creating high local current density J and premature electromigration/open risk', 'Normal copper CMP planarization', 'Thickened bond pad ideal for Au ball bonding', 'Passivation glass crack only'],
      answer: 0,
      explanation: 'Poor sputter deposition over steep vertical oxide steps thins the Al trace locally. If step coverage drops below ~50% (or spec minimum), current crowds through the thin neck, accelerating Black’s-equation electromigration opens.',
      ref: 'MIL-STD-1580 / MIL-STD-883 TM 2018 SEM',
      tip: 'Use MIL-STD-883 TM 2018 SEM inspection on unglassivated dice to verify step coverage on every new wafer fab line.'
    },
    // === 9. PCB FAB, ASSEMBLY & SOLDERABILITY (pcb) ===
    {
      id: 'pcb-01', topic: 'pcb', difficulty: 'Core',
      q: 'What is "Black Pad" in ENIG (Electroless Nickel Immersion Gold) PCB surface finishes?',
      choices: ['Over-aggressive immersion gold bath hyper-corroding the electroless Ni-P surface, leaving a brittle phosphorus-rich oxide layer that causes catastrophic open BGA solder joints', 'Black soldermask ink bleeding onto copper pads', 'Carbon residue from laser via drilling', 'Sulfur tarnish on HASL SnPb pads'],
      answer: 0,
      explanation: 'During ENIG plating, gold replaces nickel atoms. If the immersion bath attacks grain boundaries excessively, a dark corroded Ni₃P / Ni-oxide mud-cracked layer forms beneath the gold—gold dissolves into solder, leaving solder unable to wet the brittle black nickel.',
      ref: 'IPC-4552 / IPC-6012 Class 3',
      tip: 'Control ENIG gold thickness tightly (2–5 µin) per IPC-4552, or prefer ENEPIG / SnPb HASL on high-reliability BGA assemblies.'
    },
    {
      id: 'pcb-02', topic: 'pcb', difficulty: 'Core',
      q: 'Why does NASA/space soldering (J-STD-001ES Space Addendum) require degolding (hot solder dipping) of gold-plated component leads or pads thicker than ~50–100 µin before SnPb soldering?',
      choices: ['To prevent brittle AuSn₄ intermetallic needles from forming throughout the solder joint ("gold embrittlement")', 'Gold melts at 183 °C', 'To increase tin whisker growth', 'Gold prevents flux activation'],
      answer: 0,
      explanation: 'Gold dissolves rapidly into molten SnPb solder. Above ~3–4% Au by weight in the bulk joint, brittle plate-like AuSn₄ intermetallics precipitate, causing sudden shock/thermal-cycle joint fractures.',
      ref: 'J-STD-001ES §4.5 / NASA-STD-8739.6',
      tip: 'Degold twice in dynamic SnPb solder pots (solder wick + second clean pot) or verify bulk Au < 3% by volume on thick-Au leads.'
    },
    {
      id: 'pcb-03', topic: 'pcb', difficulty: 'Core',
      q: 'What does an IPC-6012 Class 3/A (Space & Military Avionics Addendum) microsection require for plated-through-hole (PTH) copper plating thickness and annular ring?',
      choices: ['Minimum 1.0 mil (25 µm) average barrel copper, stricter wrap/annular ring, and zero resin smear or innerlayer separation', '0.2 mil flash copper is acceptable', '90° breakout allowed on all Class 3/A internal pads', 'Microsectioning is waived on Class 3/A lots'],
      answer: 0,
      explanation: 'IPC-6012 Class 3/A tightens Class 3 with ≥25 µm barrel copper, tighter dielectric spacing, zero 90° breakout on internal annular rings, mandatory Group A/B coupon microsections, and thermal-stress/IST verification.',
      ref: 'IPC-6012ES (Space Addendum)',
      tip: 'Always review the actual A/B coupon microsection photos from the PCB fab—never accept a bare "Class 3 CoC" without coupon data.'
    },
    {
      id: 'pcb-04', topic: 'pcb', difficulty: 'Senior',
      q: 'What causes "Popcorning" during SMD solder reflow of Plastic Encapsulated Microcircuits (PEMs), and which standard controls it?',
      choices: ['Absorbed atmospheric moisture inside the plastic package flashes into high-pressure steam at 215–260 °C reflow, delaminating and cracking the package; controlled by IPC/JEDEC J-STD-020 / J-STD-033 MSL baking', 'Tin whiskers exploding in reflow', 'Copper pads lifting due to high Tg FR-4', 'Nitrogen inerting pressure crushing the die'],
      answer: 0,
      explanation: 'Epoxy mold compounds are hygroscopic. If an MSL 3/4/5 part exceeds its floor life before reflow, trapped moisture at the die-paddle interface vaporizes violently during reflow, causing internal delamination or external cracks.',
      ref: 'IPC/JEDEC J-STD-020 & J-STD-033',
      tip: 'Check Humidity Indicator Cards (HIC) inside dry-packs on receipt; bake per J-STD-033 if the 10% spot is pink or floor life expired.'
    },
    {
      id: 'pcb-05', topic: 'pcb', difficulty: 'Senior',
      q: 'Why does NASA prohibit pure Sn (>97% Sn) finishes in spaceflight hardware even when boards are conformally coated?',
      choices: ['Compressive stress in electroplated pure tin drives conductive single-crystal tin whiskers that can puncture conformal coat and short adjacent leads or cause vacuum metal-vapor arcs', 'Pure tin melts at 100 °C', 'Pure tin cannot wet Sn63Pb37 solder', 'Conformal coat dissolves pure tin'],
      answer: 0,
      explanation: 'Electroplated pure Sn forms intermetallic Cu₆Sn₅ wedges at the interface, creating compressive stress that extrudes metallic tin whiskers (up to millimeters long) capable of bridging fine-pitch leads or triggering sustained vacuum plasma arcs.',
      ref: 'GEIA-STD-0005-2 / NASA-STD-8739.6',
      tip: 'Require ≥3% Pb alloying (SnPb), NiPdAu, or documented tin-whisker mitigation per GEIA-STD-0005-2 Level 2C/3.'
    },
    {
      id: 'pcb-06', topic: 'pcb', difficulty: 'Senior',
      q: 'What is Conductive Anodic Filament (CAF) failure in high-voltage or high-density PCBs?',
      choices: ['Electrochemical migration of copper salts along glass-fiber/epoxy resin micro-voids between biased conductors in humid conditions, forming an internal subsurface short', 'Surface solder-ball bridging under QFNs', 'Wire-bond sweep during transfer molding', 'Capacitor tombstoning during vapor-phase reflow'],
      answer: 0,
      explanation: 'Under DC bias + humidity, copper oxidizes at the anode and migrates along debonded glass-fiber bundles inside FR-4 toward the cathode, creating sudden catastrophic internal PCB shorts.',
      ref: 'IPC-TM-650 2.6.25 / IPC-6012',
      tip: 'Specify CAF-resistant laminate (e.g., Isola/Nelco high-Tg filled epoxy) and enforce IPC-2221/6012 hole-wall-to-plane clearance.'
    },
    {
      id: 'pcb-07', topic: 'pcb', difficulty: 'Core',
      q: 'Which standard defines Solderability Testing of component leads and terminations using dip-and-look or wetting-balance methods?',
      choices: ['J-STD-002 (and MIL-STD-883 TM 2003 / MIL-STD-202 TM 208)', 'MIL-STD-883 TM 1014', 'JEDEC JESD51-12', 'SAE AS5553'],
      answer: 0,
      explanation: 'IPC/JEDEC J-STD-002 (alongside MIL-STD-883 TM 2003 and MIL-STD-202 TM 208) evaluates lead/termination solderability after steam aging to ensure ≥95% continuous solder wetting coverage.',
      ref: 'J-STD-002 / MIL-STD-883 TM 2003',
      tip: 'Always run J-STD-002 solderability testing on aged legacy stock or reclaimed parts BEFORE committing them to flight SMT lines.'
    },
    {
      id: 'pcb-08', topic: 'pcb', difficulty: 'Expert',
      q: 'In mixed Pb-free SAC305 BGA assembly soldered with Sn63Pb37 paste ("backward compatibility"), what process hazard occurs if peak reflow stays below ~217 °C?',
      choices: ['SAC305 balls fail to fully collapse and mix with SnPb paste, leaving cold/un-coalesced interfaces and high voiding under thermal cycling', 'SnPb melts at 300 °C', 'Copper pads dissolve completely', 'BGA balls evaporate'],
      answer: 0,
      explanation: 'Sn63Pb37 melts at 183 °C, whereas SAC305 melts at 217–220 °C. If peak reflow stops at 205–210 °C, the SAC ball remains partially solid, yielding poorly mixed, brittle, high-void joints—requiring either validated hybrid profiles or full BGA reballing to SnPb.',
      ref: 'GEIA-STD-0005-1 / NASA-STD-8739.6',
      tip: 'For Level 1 spaceflight, reballing Pb-free BGAs to Sn63Pb37 (per GEIA-STD-0005-1) is strongly preferred over mixed-alloy reflow.'
    },
    {
      id: 'pcb-09', topic: 'pcb', difficulty: 'Core',
      q: 'What is "Head-in-Pillow" (HiP) in BGA soldering?',
      choices: ['Oxidized or warped BGA ball and solder paste melt separately without coalescing, resting like a head on a pillow—passing electrical test at 25 °C then opening under thermal stress', 'A tilted 0402 resistor standing upright', 'Solder bridging across two adjacent pins', 'Excess conformal coating under a QFP'],
      answer: 0,
      explanation: 'BGA package warpage during reflow lifts corner balls off the paste; by the time the package settles, the flux is exhausted and oxide skins prevent coalescence. It passes room-temp continuity yet fails intermittently in vibration or thermal cycle.',
      ref: 'J-STD-001ES / IPC-A-610',
      tip: 'Use oblique X-ray (5-DX) or dye-and-pry on test coupons to catch Head-in-Pillow—standard 0° top-down X-ray often misses it!'
    },
    {
      id: 'pcb-10', topic: 'pcb', difficulty: 'Senior',
      q: 'Why does IPC-6012ES (Space Addendum) restrict or require qualification of polyimide vs. high-Tg epoxy laminates depending on moisture/outgassing and Z-axis CTE?',
      choices: ['Polyimide handles higher assembly/rework temps and has low Z-axis expansion (preventing PTH barrel cracking), but absorbs more moisture if not baked before reflow', 'Polyimide is conductive at DC', 'High-Tg epoxy melts at 120 °C', 'Polyimide cannot hold copper traces'],
      answer: 0,
      explanation: 'Polyimide (IPC-4101/40/41) excels in Z-axis thermal stability (Tg > 250 °C) and multiple rework cycles, reducing PTH barrel fatigue, but is more hygroscopic than FR-4—requiring controlled pre-reflow baking.',
      ref: 'IPC-6012ES / IPC-4101',
      tip: 'Always bake polyimide PCBs per supplier schedule immediately prior to SMT reflow or hand rework to prevent innerlayer delamination.'
    },

    // === 10. ESD, EOS & LATCH-UP (esd) ===
    {
      id: 'esd-01', topic: 'esd', difficulty: 'Core',
      q: 'What is the key physical and waveform difference between HBM (Human Body Model, JS-001) and CDM (Charged Device Model, JS-002)?',
      choices: ['HBM is a ~150 ns pulse from an external body through 1.5 kΩ; CDM is an ultra-fast (<1 ns, multi-amp) self-discharge from the charged IC package itself to ground', 'CDM is slower than HBM (10 ms)', 'HBM tests only resistors; CDM tests only connectors', 'CDM uses 50 kV AC mains'],
      answer: 1 - 1,
      explanation: 'HBM models a person touching a pin (100 pF through 1.5 kΩ, ~150 ns). CDM models the IC itself tribocharging on rails/tape and discharging in <1 ns with peak currents >5–15 A—often puncturing core gate oxides that standard HBM clamps cannot protect fast enough.',
      ref: 'ANSI/ESDA/JEDEC JS-001 & JS-002',
      tip: 'Automated pick-and-place, tape-and-reel peel, and ungrounded plastic trays are prime CDM hazards—check CDM rating (≥250–500 V) on modern CMOS!'
    },
    {
      id: 'esd-02', topic: 'esd', difficulty: 'Core',
      q: 'During Failure Analysis (FA) after decapsulation, how do you visually distinguish Electrical Overstress (EOS) from pure ESD on a silicon die?',
      choices: ['EOS shows widespread thermal melting, charred passivation, blown bond wires, or cratered metal traces; ESD leaves microscopic sub-micron pinholes or localized junction spiking', 'EOS affects only the ceramic lid', 'ESD always melts the entire leadframe', 'There is no visual difference between EOS and ESD'],
      answer: 0,
      explanation: 'ESD carries nanojoules to microjoules in nanoseconds, leaving tiny localized oxide pinholes or junction filaments. EOS (supply shorts, inductive spikes, hot-plugging, latch-up) delivers millijoules to joules over µs–ms, visibly charring mold/metal and fusing bond wires.',
      ref: 'ESDA EOS Whitepaper / MIL-STD-1580 FA',
      tip: 'Over 70% of "ESD" field returns turn out to be EOS! Always check power-sequencing, inductive kickback, and hot-plug transients first.'
    },
    {
      id: 'esd-03', topic: 'esd', difficulty: 'Core',
      q: 'Which standard governs facility-level ESD Control Programs (wrist straps, grounded mats, static-shielding bags, and air ionizers for insulators)?',
      choices: ['ANSI/ESD S20.20', 'MIL-PRF-55342', 'ASTM E595', 'JEDEC JESD51-7'],
      answer: 0,
      explanation: 'ANSI/ESD S20.20 establishes the administrative and technical requirements for an ESD Control Program, including personnel grounding (<35 MΩ wrist straps), EPA work surfaces, and ionization to neutralize ungroundable insulators.',
      ref: 'ANSI/ESD S20.20',
      tip: 'Because insulators (Kapton tape, plastic trays, PCB fiberglass) cannot be grounded with a wire, balanced air ionizers are mandatory to prevent CDM charging!'
    },
    {
      id: 'esd-04', topic: 'esd', difficulty: 'Senior',
      q: 'What does JEDEC JESD78 test on CMOS integrated circuits?',
      choices: ['Electrical Latch-Up immunity (current injection on I/O pins and overvoltage trigger on VDD at elevated temperature)', 'Hermetic helium leak rate', 'Wire-bond pull strength', 'Solderability after steam aging'],
      answer: 0,
      explanation: 'JESD78 tests electrical latch-up by injecting ±100 mA (or ±200 mA) current pulses into I/O pins and applying 1.5× VDD overvoltage pulses at max ambient temperature to ensure the parasitic PNPN SCR does not latch.',
      ref: 'JEDEC JESD78',
      tip: 'Powering an I/O pin BEFORE VDD rises ("back-powering") is a classic board-level trigger for JESD78-style electrical latch-up!'
    },
    {
      id: 'esd-05', topic: 'esd', difficulty: 'Senior',
      q: 'Why can a Class 0 ESD-sensitive GaAs MMIC or RF FET (<125 V HBM / <50 V CDM) fail during routine incoming visual inspection if handled carelessly?',
      choices: ['Even sliding across a non-dissipative bench or touching with an ungrounded tweezer generates >200–1,000 V static, exceeding the sub-100 V Schottky gate breakdown', 'Room lights melt GaAs', 'Nitrogen storage oxidizes gold gates', 'Tweezers magnetize GaAs'],
      answer: 0,
      explanation: 'RF GaAs/GaN FETs and ultra-high-speed optical/RF ICs lack large on-chip ESD clamp diodes (whose parasitic capacitance would kill RF gain), leaving them Class 0 (<125 V HBM). Normal walking or plastic handling easily generates >1,000 V.',
      ref: 'ANSI/ESD S20.20 / MIL-STD-883 TM 3015',
      tip: 'Flag Class 0 parts in your BOM and require ionizers, conductive metal tweezers grounded via 1 MΩ, and zero unshielded handling.'
    },
    {
      id: 'esd-06', topic: 'esd', difficulty: 'Senior',
      q: 'What is "Charged Board Model" (CBM) ESD, and why can it be worse than component-level CDM?',
      choices: ['A whole assembled PCB accumulates tribocharge (with large board plane capacitance) and discharges through a single connector pin during cable mating, dumping huge energy into I/O clamping structures', 'A battery exploding on a PCB', 'Soldering iron AC leakage only', 'Tin whisker discharge'],
      answer: 0,
      explanation: 'A PCB ground plane has 10–50× more capacitance than a single IC package. When a charged board plugs into a grounded backplane or test cable, all that stored energy discharges in nanoseconds through the first-mate pin.',
      ref: 'ESDA CBM Technical Report',
      tip: 'Add TVS / series current-limiting protection on external connector I/Os and enforce ESD wrist straps during all harness mating!'
    },
    {
      id: 'esd-07', topic: 'esd', difficulty: 'Core',
      q: 'Why are pink "anti-static" poly bags insufficient for shipping ESD-sensitive flight ICs outside an EPA, compared to metallized static-shielding bags?',
      choices: ['Pink poly is merely static-dissipative (low-charging) and offers NO Faraday-cage shielding against external electric fields or direct spark discharges', 'Pink poly conducts 120 V AC', 'Metallized bags are transparent to X-rays only', 'Pink poly melts at 40 °C'],
      answer: 0,
      explanation: 'Static-dissipative (pink/blue poly) bags don’t generate charge themselves, but external static discharges pass straight through them to the pins inside. Metallized static-shielding bags create a conductive Faraday cage around the part.',
      ref: 'ANSI/ESD S541 / S20.20',
      tip: 'Never store or ship flight EEE parts in plain pink poly bags—require MIL-PRF-81705 Type III / ANSI/ESD S541 shielding bags.'
    },
    {
      id: 'esd-08', topic: 'esd', difficulty: 'Expert',
      q: 'Why can "latent ESD damage" (a walking wounded device) pass 100% DC ATE testing right after assembly yet fail weeks later in thermal-vac or flight?',
      choices: ['A partial gate-oxide pinhole or sub-threshold junction filament increases leakage slightly without failing gross functional limits, then grows under bias/temperature into a full short', 'ESD reverses itself at 25 °C', 'ATE testers heal oxide pinholes', 'Latent ESD turns gold wires into aluminum'],
      answer: 0,
      explanation: 'Marginal ESD hits can weaken a gate oxide (soft breakdown) or damage an ESD clamp junction without causing an immediate hard fail. Subsequent burn-in or operational voltage/temperature drives TDDB wearout to failure.',
      ref: 'JEDEC JEP122H / ESDA Latent ESD Guide',
      tip: 'Monitor subtle I_DDQ quiescent leakage shifts—a small jump in standby current after handling is a classic signature of latent ESD.'
    },
    {
      id: 'esd-09', topic: 'esd', difficulty: 'Core',
      q: 'What is the purpose of a 1 MΩ series resistor inside an ESD wrist-strap cord?',
      choices: ['Limits shock current to <0.25 mA if the operator accidentally touches 120–240 V AC line voltage while still bleeding static charge in milliseconds', 'Increases ESD voltage on the wrist', 'Blocks RF signals from reaching the bench', 'Prevents the strap from wearing out'],
      answer: 0,
      explanation: 'A 1 MΩ current-limiting resistor protects human safety (preventing lethal shock if touching energized equipment) while keeping RC bleed time τ = R·C ≈ 1 MΩ × 100 pF = 0.1 ms—far faster than human motion.',
      ref: 'ANSI/ESD S20.20 / S1.1',
      tip: 'Never use a zero-ohm solid copper wire as a wrist strap; always test wrist-strap resistance (0.75–35 MΩ loop) daily.'
    },
    {
      id: 'esd-10', topic: 'esd', difficulty: 'Senior',
      q: 'In MIL-STD-883 TM 3015 (HBM ESD Classification), which class represents the most sensitive microcircuits (<2,000 V, specifically Class 1A/1B/1C)?',
      choices: ['Class 3 (>4,000 V)', 'Class 1 (0 to 1,999 V, with Class 0 <250 V in JS-001)', 'Class 2 (2,000 to 3,999 V)', 'Class 5 (>16,000 V)'],
      answer: 1,
      explanation: 'Both MIL-STD-883 TM 3015 and JS-001 number classes from lowest withstand upward: Class 0 (<250 V), Class 1A/1B/1C (250–1,999 V), Class 2 (2,000–3,999 V), and Class 3A/3B (≥4,000 V).',
      ref: 'MIL-STD-883 TM 3015 / JS-001',
      tip: 'Do not assume a higher class number means "higher sensitivity"—Class 0/1A are the MOST fragile parts!'
    },

    // === 11. COUNTERFEIT, SUPPLY CHAIN & GIDEP (supply) ===
    {
      id: 'sup-01', topic: 'supply', difficulty: 'Core',
      q: 'Which two SAE standards govern OEM Counterfeit Electronic Parts Avoidance (AS5553) and Independent Distributor Fraudulent/Counterfeit Mitigation (AS6081)?',
      choices: ['SAE AS5553 & SAE AS6081 (with AS6171 defining test methods)', 'MIL-STD-883 & MIL-STD-750', 'IPC-6012 & J-STD-001', 'JEDEC JESD51 & JESD78'],
      answer: 0,
      explanation: 'SAE AS5553 sets OEM procurement/risk-mitigation controls (preferring OCM/authorized franchise sourcing), AS6081 governs independent/broker distributor controls, and AS6171 standardizes counterfeit detection test methods.',
      ref: 'SAE AS5553 / AS6081 / AS6171',
      tip: 'Whenever buying outside OCM/authorized franchise channels, mandate AS6171 lot testing (XRF, acetone/heated-solvent blacktop test, X-ray, decaps).'
    },
    {
      id: 'sup-02', topic: 'supply', difficulty: 'Core',
      q: 'During incoming counterfeit screening (AS6171), what does XRF (X-Ray Fluorescence) spectroscopy rapidly verify without destroying the part?',
      choices: ['Lead/termination elemental alloy composition (catching pure Sn re-tinning or Pb-free substitutions on supposed SnPb parts)', 'Internal wire-bond pull force', 'Gate-oxide TID hardness', 'Hermetic fine-leak rate'],
      answer: 0,
      explanation: 'XRF fires X-rays at the component leads/terminations and measures characteristic fluorescent X-rays to quantify Sn, Pb, Ag, Cu, Au, Ni, Pd—immediately exposing remarked RoHS parts re-tinned (or not) to masquerade as SnPb MIL parts.',
      ref: 'SAE AS6171 / ASTM B568',
      tip: 'XRF penetrates only a few micrometers: pair it with external visual, heated-solvent/scrape testing, and X-ray to detect blacktopping.'
    },
    {
      id: 'sup-03', topic: 'supply', difficulty: 'Senior',
      q: 'What is "Blacktopping" on counterfeit ICs, and how do test labs expose it?',
      choices: ['Sanding off original part markings and coating the package with black epoxy/paint before laser-remarking; exposed via heated-solvent swab (acetone/mineral spirits), scrape test, and SEM/FTIR', 'Painting gold lids matte black for IR cameras', 'Using black conductive ESD foam', 'Molding a thicker epoxy package at the OCM'],
      answer: 0,
      explanation: 'Counterfeiters grind down reclaimed/pulled ICs to erase original markings, spray a thin black coating ("blacktop") to hide sanding scratches, and laser-mark a high-value MIL/rad-hard part number. Heated solvent/Dynasolve or microscopy exposes the false coating.',
      ref: 'SAE AS6171/2 External Visual & Permanency',
      tip: 'Also inspect pin-1 dimples and mold ejector marks under raking light—sanding makes dimples abnormally shallow or sharp-edged.'
    },
    {
      id: 'sup-04', topic: 'supply', difficulty: 'Core',
      q: 'What is GIDEP (Government-Industry Data Exchange Program), and why must Component Engineers monitor its Alerts and Safe-Alerts?',
      choices: ['A cooperative database sharing urgent part-failure alerts, counterfeit notices, suspect material alerts, and diminishing manufacturing sources (DMSMS) across aerospace/defense', 'A PCB layout routing tool', 'A commercial distributor price-comparison site', 'An OSHA chemical safety sheet only'],
      answer: 0,
      explanation: 'GIDEP distributes Agency Action Notices, Alerts, Safe-Alerts, and Problem Advisories whenever a manufacturer or user discovers lot defects, counterfeit lots, or critical reliability hazards—requiring immediate BOM/inventory screening.',
      ref: 'GIDEP / DFARS / NASA EEE-INST-002',
      tip: 'Subscribe your active flight BOMs to automated GIDEP + QML Alert checks before ship-to-integration, not just at PDR!'
    },
    {
      id: 'sup-05', topic: 'supply', difficulty: 'Senior',
      q: 'When an Original Component Manufacturer (OCM) issues a PCN (Product Change Notification) moving wafer fab or assembly to a new site, what is the CE’s primary responsibility?',
      choices: ['Ignore it if the commercial part number stays the same', 'Assess impact on form, fit, function, reliability, radiation (TID/SEE), and MSL—and trigger requalification, DPA, or Last-Time-Buy (LTB) if critical', 'Immediately reject all parts from the OCM permanently', 'Ask the distributor to relabel the old date code'],
      answer: 1,
      explanation: 'Even when a commercial or QML part number stays identical, a foundry transfer, mold-compound change, or Cu-wire conversion can alter ELDRS/SEL radiation sensitivity, thermal resistance, or solderability.',
      ref: 'JEDEC JESD46 / MIL-PRF-38535 TRB',
      tip: 'Always check PCNs for "Cu wire bond" conversions on legacy Au-wire BOMs—Cu wire requires strict corrosion/DPA review in high-rel hardware.'
    },
    {
      id: 'sup-06', topic: 'supply', difficulty: 'Core',
      q: 'What does DMSMS stand for, and what is the most common proactive CE mitigation when a critical flight IC receives a PDN (Product Discontinuance Notice)?',
      choices: ['Diminishing Manufacturing Sources and Material Shortages; mitigated by Last-Time-Buy (LTB) lifetime stock, Form-Fit-Function alternate qualification, or redesign', 'Direct Military Standard Microcircuit System; mitigated by deleting the BOM', 'Dynamic Moisture Stress Measurement; mitigated by baking', 'Dielectric Material Safety Metric'],
      answer: 0,
      explanation: 'DMSMS manages obsolescence across long-lived aerospace/defense programs (10–30 year lifecycles vs. 3–5 year commercial silicon lifecycles) via LTB wafer/die banking, qualified alternates, or board-level redesign.',
      ref: 'SD-22 DMSMS Guidebook',
      tip: 'When executing a Last-Time-Buy (LTB) for multi-year storage, store parts in nitrogen-purged dry cabinets or vacuum-sealed dry-packs and budget periodic J-STD-002 solderability re-checks.'
    },
    {
      id: 'sup-07', topic: 'supply', difficulty: 'Senior',
      q: 'Under AS6171 X-ray inspection of a suspected counterfeit lot, you see 3 different die sizes and 2 different leadframe paddle shapes inside 10 parts bearing the SAME date code. What does this prove?',
      choices: ['Normal QML-V manufacturing variance', 'Mixed/reclaimed counterfeit lot—legitimate parts from one seal date code share uniform die and leadframe geometry', 'X-ray distortion from humidity', 'Enhanced dual-die redundancy'],
      answer: 1,
      explanation: 'A genuine inspection lot sealed in a single work week uses consistent die and leadframe tooling. Mixed die sizes, broken bond wires, or varying leadframes under one date code is smoking-gun evidence of reclaimed/remarked scrap.',
      ref: 'SAE AS6171/5 Radiographic Inspection',
      tip: 'X-ray is fast, non-destructive, and catches mixed-die counterfeit reels before you even decapsulate a single part!'
    },
    {
      id: 'sup-08', topic: 'supply', difficulty: 'Expert',
      q: 'Why is decapsulation + die-marking verification (comparing OCM die logo, copyright year, and part mask ID against a "golden" known-good sample) essential in high-risk counterfeit authentication?',
      choices: ['Remarked or cloned parts may look identical externally and even pass DC curve-trace, but internal die markings expose swapped lower-grade/commercial silicon or wrong-rev dice', 'To clean the silicon die before flight use', 'To measure external lead pitch', 'To verify RoHS compliance'],
      answer: 0,
      explanation: 'Counterfeiters sometimes remark a commercial/industrial-temp die (or a completely different logic family with similar pinout) as a MIL-temp or rad-hard SMD. Decapsulating reveals the true OCM mask copyright and die ID etched into the silicon.',
      ref: 'SAE AS6171/6 Delid/Decapsulation',
      tip: 'Maintain a Golden Sample library or request OCM die-topography verification whenever authenticating high-value brokered parts.'
    },
    {
      id: 'sup-09', topic: 'supply', difficulty: 'Core',
      q: 'Which sourcing tier carries the LOWEST counterfeit risk for aerospace/defense procurement?',
      choices: ['Open-market online spot brokers', 'Original Component Manufacturer (OCM) or OCM-Authorized Franchise Distributor with full unbroken chain of custody', 'Unverified surplus auction lots', 'Reclaimed PCB-pull brokers'],
      answer: 1,
      explanation: 'Direct OCM or OCM-authorized franchise distributors maintain unbroken factory-to-customer traceability, factory Certificates of Conformance, and genuine lot/date-code pedigree.',
      ref: 'SAE AS5553 / DFARS 252.246-7007',
      tip: 'Even an AS9120 broker is NOT an OCM-authorized distributor—verify authorization directly on the OCM’s official website.'
    },
    {
      id: 'sup-10', topic: 'supply', difficulty: 'Senior',
      q: 'Why can "bent, tarnished, or tool-marked leads" and "different lead-frame plating sheen" on a tape-and-reel lot indicate reclaimed ("pulled") counterfeit parts?',
      choices: ['Parts desoldered from scrap PCBs show solder-pot re-tinning ridges, lead-forming tool scuffs, and micro-scratches on package corners', 'OCM factories bend leads intentionally for QML-V', 'Tape-and-reel machines plate leads with gold', 'Moisture turns copper leads into silver'],
      answer: 0,
      explanation: 'Reclaimed parts pulled from e-waste boards undergo hot-air/solder-pot desoldering, chemical stripping, lead straightening, and re-tinning—leaving telltale meniscus ridges, tool gouges, and dull/uneven plating.',
      ref: 'SAE AS6171/2',
      tip: 'Check the solder meniscus at the package-body exit under 20×–40× microscopy—new OCM leads never have dipped-solder blobs right up to the mold seam.'
    },

    // === 12. CONNECTORS, CABLES & ENVIRONMENTAL (env) ===
    {
      id: 'env-01', topic: 'env', difficulty: 'Core',
      q: 'Why must you NEVER mate a gold-plated connector contact to a tin-plated mating contact in high-reliability / vibration hardware?',
      choices: ['Micro-motion fretting rapidly oxidizes the soft tin, generating insulating SnO₂ debris at the contact interface and causing intermittent high-resistance opens', 'Gold and tin explode on contact', 'Tin has lower resistance than gold', 'Gold plating melts at 50 °C'],
      answer: 0,
      explanation: 'Dissimilar Au-to-Sn mating suffers severe fretting corrosion under thermal expansion or vibration: hard gold wears through soft tin, oxidizing tin into insulating SnO₂ piles that drive contact resistance from milliohms to ohms/opens.',
      ref: 'MIL-DTL-38999 / TE Connectivity Fretting App Note',
      tip: 'Always match contact plating on both halves: Au-to-Au (50 µin Au over Ni per MIL-DTL-39029) for aerospace/signal, never Au-to-Sn!'
    },
    {
      id: 'env-02', topic: 'env', difficulty: 'Core',
      q: 'Which MIL-spec defines rugged circular aerospace/defense environmental connectors with scoop-proof shells and MIL-DTL-39029 crimp contacts?',
      choices: ['MIL-DTL-38999 (Series I/II/III/IV)', 'MIL-PRF-55342', 'MIL-STD-883 TM 1014', 'IPC-6012'],
      answer: 0,
      explanation: 'MIL-DTL-38999 (especially Series III tri-start threaded coupling with anti-decoupling ratchet) is the flagship aerospace/defense circular connector standard using removable MIL-DTL-39029 rear-release crimp contacts.',
      ref: 'MIL-DTL-38999 / MIL-DTL-39029',
      tip: 'Watch shell finish! Cadmium olive-drab (Class W) is RoHS-restricted in some programs; Electroless Nickel (Class F/M) or Zinc-Nickel (Class Z) are common space/RoHS choices.'
    },
    {
      id: 'env-03', topic: 'env', difficulty: 'Senior',
      q: 'What is Paschen’s Law breakdown, and why is it a critical hazard for high-voltage connectors and PCBs operating at 10,000–100,000 ft altitude or during spacecraft depressurization?',
      choices: ['Gas breakdown voltage drops to a sharp minimum (~327 V in air) at intermediate low pressures (around 1–10 Torr / high altitude), triggering corona/arcing even when sea-level hipot passed easily', 'Air becomes superconducting in vacuum', 'Paschen’s Law increases breakdown voltage at 50,000 ft', 'Only DC < 5 V experiences Paschen arcing'],
      answer: 0,
      explanation: 'At sea level, frequent collisions quench electron avalanches; in hard vacuum, there are too few gas molecules. In between (Paschen minimum ~1–10 Torr, or ~50–120 km / high altitude), mean free path matches ionization energy, causing arcs near ~327 V_peak.',
      ref: 'NASA-STD-4005 / MIL-STD-810H Altitude',
      tip: 'Never rely on sea-level hi-pot alone for >250 V_peak hardware that sees ascent depressurization or high altitude—keep power OFF through the Paschen zone or pot/pressurize.'
    },
    {
      id: 'env-04', topic: 'env', difficulty: 'Core',
      q: 'In MIL-DTL-38999 / MIL-DTL-24308 spaceflight connectors, why is 50 µin (1.27 µm) minimum gold plating over nickel underplate specified on contacts instead of thin "gold flash" (3–10 µin)?',
      choices: ['Thin gold flash wears through in just a few mating cycles, exposing underlying nickel/copper to oxidation and fretting; 50 µin Au survives 500+ mating cycles', 'Gold flash has higher capacitance', '50 µin Au is magnetic', 'Gold flash dissolves in nitrogen'],
      answer: 0,
      explanation: 'Thin decorative gold flash (<15 µin) is porous and abrades down to nickel after 5–20 matings. Heavy 50 µin gold over ≥50 µin nickel barrier ensures gas-tight, corrosion-free contact over hundreds of test/flight matings.',
      ref: 'MIL-DTL-39029 / NASA EEE-INST-002',
      tip: 'For spaceflight, also verify NASA low-outgassing (ASTM E595) silicone grommets/inserts and non-magnetic (Class N) brass/stainless shells where magnetometer proximity matters.'
    },
    {
      id: 'env-05', topic: 'env', difficulty: 'Senior',
      q: 'Which pair of system-level environmental/EMI standards governs military ground/airborne equipment qualification vs. commercial/civilian avionics?',
      choices: ['MIL-STD-810H (Environmental) & MIL-STD-461G (EMI) for defense vs. RTCA DO-160G for civil/commercial airborne', 'MIL-STD-883 & MIL-STD-750 for civil avionics', 'JEDEC JESD51 & IPC-6012 for EMI', 'ASTM E595 & SAE AS5553'],
      answer: 0,
      explanation: 'MIL-STD-810H (shock, vibe, altitude, salt fog, thermal) and MIL-STD-461G (CE/CS/RE/RS EMI) govern military boxes/LRUs, while RTCA DO-160G covers commercial/civilian airborne environmental and EMC qualification.',
      ref: 'MIL-STD-810H / MIL-STD-461G / RTCA DO-160G',
      tip: 'Remember: component-level 883/750/202 qualification does NOT replace box-level 810H/461G/DO-160G testing on the integrated LRU.'
    },
    {
      id: 'env-06', topic: 'env', difficulty: 'Core',
      q: 'Why are crimp terminations (e.g., M22520/2-01 Daniell/DMC tool + MIL-DTL-39029 contacts) preferred over solder cups in high-vibration aerospace wiring harnesses?',
      choices: ['Proper 8-indent crimps form a gas-tight cold weld with zero solder wicking up wire strands, eliminating the stiff solder-wicked stress riser that snaps under vibration', 'Crimping is immune to wire gauge errors', 'Solder cups cannot carry DC current', 'Crimping melts PTFE insulation'],
      answer: 0,
      explanation: 'Soldering stranded wire wicks molten solder up under the insulation, turning flexible copper strands into a rigid solid rod right at the cup edge—where vibration fatigue rapidly fractures strands. Calibrated 8-indent crimps stay flexible and gas-tight.',
      ref: 'NASA-STD-8739.4 / SAE AS22520',
      tip: 'Always verify crimp tool calibration (go/no-go pin gauge) and perform daily crimp pull-force verification samples.'
    },
    {
      id: 'env-07', topic: 'env', difficulty: 'Senior',
      q: 'What is the danger of using PVC or standard commercial wire insulation in a vacuum spacecraft or sealed crewed cabin?',
      choices: ['High outgassing (violating ASTM E595) plus toxic/corrosive HCl off-gassing if overheated, unlike space-qualified PTFE / ETFE / Polyimide (Kapton)', 'PVC turns into copper in vacuum', 'PTFE outgasses more than PVC', 'PVC has zero breakdown voltage at 25 °C'],
      answer: 0,
      explanation: 'PVC contains plasticizers that outgas heavily in vacuum (contaminating optics) and release corrosive hydrochloric acid gas on thermal overload. Aerospace harnesses use cross-linked ETFE (M22759/32–46) or PTFE/Polyimide (M22759) insulations.',
      ref: 'SAE AS22759 / ASTM E595',
      tip: 'Check MIL-W-22759 / SAE AS22759 slash sheets carefully: older aromatic polyimide (Kapton) alone can suffer wet-arc tracking, so modern builds often use PTFE/polyimide composite or XL-ETFE.'
    },
    {
      id: 'env-08', topic: 'env', difficulty: 'Expert',
      q: 'What is "Galvanic Corrosion" in connector shells and chassis mounts, and how do MIL-DTL-38999 requirements address it?',
      choices: ['Coupling dissimilar metals (e.g., bare aluminum to carbon fiber or gold/copper) in salt fog/moisture creates an electrochemical cell that corrodes the anodic aluminum; mitigated via compatible plating, sealing, and <0.25 V galvanic potential delta', 'Magnetic attraction between steel screws', 'Capacitive coupling at 10 MHz', 'Thermal runaway in ferrite beads'],
      answer: 0,
      explanation: 'When two metals with different electrochemical potentials touch in an electrolyte (condensation/salt fog), the less noble metal (anode, e.g., bare Al) sacrifices rapidly. MIL-STD-889 defines compatible couples and protective finishes.',
      ref: 'MIL-STD-889 / MIL-DTL-38999',
      tip: 'Never bolt a bare aluminum connector flange directly onto a conductive CFRP carbon-composite panel—isolate or use compatible Ni/Zn-Ni/Ti hardware.'
    },
    {
      id: 'env-09', topic: 'env', difficulty: 'Senior',
      q: 'What does MIL-STD-810H Method 509 (Salt Fog) or MIL-DTL-38999 500-hour Salt Spray verify on external connector shells?',
      choices: ['Plating corrosion resistance and maintenance of shell-to-shell EMI bonding conductivity without pitting or flaking', 'Internal helium leak rate of the IC', 'Radiation TID hardness', 'Solder reflow peak profile'],
      answer: 0,
      explanation: 'Salt fog tests whether protective shell platings (e.g., 500-hr olive-drab Cd, Zn-Ni, or durmalon) prevent galvanic pitting and preserve low milliohm shell-to-shell EMI ground continuity.',
      ref: 'MIL-STD-810H TM 509 / MIL-DTL-38999',
      tip: 'Standard Electroless Nickel (Class F) is only rated for 48-hour salt spray—for marine/coastal exposed connectors, choose 500-hour Class W, Z, or J.'
    },
    {
      id: 'env-10', topic: 'env', difficulty: 'Core',
      q: 'Why must unused cavities in a grommet-sealed MIL-DTL-38999 environmental connector be populated with contacts AND sealing plugs (e.g., MS27488)?',
      choices: ['Open rear grommet holes break the environmental moisture/pressure seal and allow contamination/humidity straight onto the pin interfacial seal', 'Empty cavities cause short circuits at DC', 'Sealing plugs increase data rate to 10 Gbps', 'Connectors cannot mate mechanically without plugs'],
      answer: 0,
      explanation: 'Rear grommet seals rely on either a wire-jacketed contact or an MS27488 sealing plug to compress the silicone elastomer hole. Leaving spare cavities open creates a direct leak path for moisture, cleaning solvents, and salt fog.',
      ref: 'MIL-DTL-38999 / NASA-STD-8739.4',
      tip: 'Always add spare contacts + MS27488 sealing plugs to your harness BOM—do not rely on technicians improvising RTV silicone!'
    }
  ];

  var VISUAL_QUESTIONS = [
    {
      id: 'vis-01', topic: 'dpa', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/wb883_pf_purple_plague.jpg',
      imageCaption: 'DPA Plate: Au-Al Ball-Bond Interface After Thermal Aging',
      q: 'Inspect this Au-Al bond cross-section plate. What reject mechanism is shown on the FAIL side and what happens during a TM 2011 bond pull?',
      choices: [
        'Au-Al Kirkendall voiding ("Purple Plague" AuAl₂) causing brittle Code 4 Ball Lift even if force > 2.5 gf',
        'Normal <1 µm Au-Al intermetallic with ductile Code 2 mid-span wire break',
        'Excessive tin-whisker extrusion across adjacent aluminum bond pads',
        'Clean gold-to-gold thermosonic stitch weld'
      ],
      answer: 0,
      explanation: 'While a thin (<1 µm) Au-Al intermetallic layer is normal, halogen/fluorine pad contamination or excessive 150 °C+ aging grows brittle purple AuAl₂ and coalesces Kirkendall voids at the interface—causing Code 4 ball lifts.',
      ref: 'MIL-STD-883 TM 2011 / TM 1008',
      tip: 'Always audit TM 2011 failure-mode codes: any Code 4 Lift or Code 5 Crater is an automatic process reject regardless of pull force.'
    },
    {
      id: 'vis-02', topic: 'dpa', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/wb883_pf_ball_wedge.jpg',
      imageCaption: 'Pre-Cap Visual Plate: Au Ball Squash & Al Wedge Heel',
      q: 'Reviewing this TM 2010 bond geometry plate, which pair of defects triggers an immediate Pre-Cap / DPA rejection?',
      choices: [
        'Au ball squash <2× or >5× wire diameter (<50% on pad) and Al wedge heel tear >25% of wire thickness',
        'Au ball 2.5× wire diameter centered 100% on pad and smooth Al wedge heel',
        'Uniform 1.5× wedge width with clean ultrasonic scrub marks',
        'Zero die-edge contact and 3.0× centered ball squash'
      ],
      answer: 0,
      explanation: 'MIL-STD-883 TM 2010 requires Au ball squash between 2.0× and 5.0× wire diameter (≥50% on pad, ≥75% for Class S) and limits Al wedge heel tears to ≤25%. Over-squashing (>5×) craters the SiO₂ beneath the pad.',
      ref: 'MIL-STD-883 TM 2010 §3.2',
      tip: 'Steep wire exit angles and worn ultrasonic wedge tools are the #1 root causes of >25% Al wedge heel cracks.'
    },
    {
      id: 'vis-03', topic: 'dpa', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/wb883_pf_loop_clearance.jpg',
      imageCaption: 'DPA Plate: Wire Loop Profile & Die-Edge Clearance',
      q: 'What critical hazard is illustrated on the FAIL side of this wire-loop clearance plate?',
      choices: [
        'Sagging wire loop violating ≥2× wire-diameter clearance over unpassivated die edge/scribe line, risking shock/PIND shorts',
        'Excessively high loop arch exceeding 10× wire diameter',
        'Normal loop clearance above passivated silicon nitride',
        'Solder fillet wicking up a gold ball bond'
      ],
      answer: 0,
      explanation: 'Low or sagging wire loops (<2× wire diameter above unpassivated silicon or die edges) can flex and short to substrate potential under launch shock, random vibration, or PIND testing.',
      ref: 'MIL-STD-883 TM 2010 / TM 2012',
      tip: 'Use 90° side-angle X-ray (TM 2012) and oblique microscopy—top-down 0° views completely hide sagging loops.'
    },
    {
      id: 'vis-04', topic: 'dpa', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/wb883_pf_die_attach_voids.jpg',
      imageCaption: 'X-Ray & Cross-Section Plate: Die-Attach Voiding & Fillet',
      q: 'Inspecting this power-die attach plate, why is the FAIL condition rejected under MIL-STD-883 TM 2012 & TM 2019?',
      choices: [
        '>50% corner die-attach void creates a severe thermal hotspot and cantilevered corner stress leading to vertical die cracking',
        '≥75% perimeter fillet with <15% internal X-ray voiding violates TM 2010',
        'Silver-filled epoxy naturally requires 60% corner voids for outgassing',
        'Perimeter fillet inspection alone guarantees zero internal voids'
      ],
      answer: 0,
      explanation: 'Even when perimeter fillets look acceptable optically, large internal or corner X-ray voids (>15% single void for Class S) block heat flow and leave the silicon corner unsupported, triggering thermal runaway or die cracks.',
      ref: 'MIL-STD-883 TM 2012 & TM 2019',
      tip: 'Always pair perimeter fillet checks with 100% X-ray (TM 2012) on power, driver, and regulator dice.'
    },
    {
      id: 'vis-05', topic: 'dpa', difficulty: 'Expert', isVisual: true,
      imageSrc: './assets/dpa_metal_step_coverage.jpg',
      imageCaption: 'SEM DPA Plate: Wafer Metallization Step Coverage',
      q: 'In this MIL-STD-883 TM 2018 SEM cross-section, what does severe Al thinning over the steep SiO₂ step cause during mission operation?',
      choices: [
        'Local current density J spikes dramatically, accelerating Black’s-equation electromigration opens and I²R Joule heating',
        'Lower trace resistance and improved ESD robustness',
        'Reduced parasitic capacitance at DC',
        'Improved wire-bond pull strength on the bond pad'
      ],
      answer: 0,
      explanation: 'Because Black’s equation scales MTTF as J⁻ⁿ (n ≈ 2 for Al), thinning the metal cross-section over an oxide step to <50% doubles J and cuts electromigration lifetime by 4× or more.',
      ref: 'MIL-STD-883 TM 2018 / MIL-STD-1580',
      tip: 'Verify step coverage ≥50% (or spec limit) on every new wafer lot during DPA/Element Evaluation.'
    },
    {
      id: 'vis-06', topic: 'pcb', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/ipc6012_pf_enig_blackpad.jpg',
      imageCaption: 'PCB Microsection Plate: ENIG Surface Finish Defect',
      q: 'Identify the catastrophic PCB pad defect shown on the FAIL side of this ENIG microsection plate:',
      choices: [
        'ENIG "Black Pad" — hyper-corroded, mud-cracked phosphorus-rich nickel oxide causing brittle open BGA solder joints',
        'Normal SnPb HASL intermetallic wetting layer',
        'Acceptable 2 µin immersion gold over intact electroless nickel',
        'Copper plating overfill in a blind microvia'
      ],
      answer: 0,
      explanation: 'Over-aggressive immersion gold baths corrode electroless Ni-P grain boundaries, leaving a dark, mud-cracked Ni₃P/oxide barrier. Gold dissolves into solder during reflow, leaving solder unable to wet the corroded nickel.',
      ref: 'IPC-4552 / IPC-6012 Class 3',
      tip: 'Audit ENIG gold thickness (2–5 µin) per IPC-4552 or specify ENEPIG / SnPb HASL on critical BGA boards.'
    },
    {
      id: 'vis-07', topic: 'pcb', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/ipc6012_pf_annular_ring.jpg',
      imageCaption: 'IPC-6012 Class 3/A Plate: Internal Annular Ring & Breakout',
      q: 'Evaluating this PCB coupon plate against IPC-6012 Class 3/A (Space Addendum), what makes the FAIL image an automatic lot reject?',
      choices: [
        '90°+ internal annular ring breakout violating Class 3/A zero-breakout and ≥1 mil (25 µm) internal ring rules',
        'Centered drill hit with full 360° copper land',
        'Teardrop pad reinforcement on an internal trace',
        '1.2 mil barrel copper plating thickness'
      ],
      answer: 0,
      explanation: 'While IPC-6012 Class 2 permits up to 90° breakout, Class 3/A (Space Addendum) requires zero breakout on internal annular rings and strict minimum ring width to prevent trace-to-barrel opens under thermal cycling.',
      ref: 'IPC-6012ES (Class 3/A)',
      tip: 'Add teardrop pads at internal trace-to-via junctions in CAD to protect annular ring integrity against drill wander.'
    },
    {
      id: 'vis-08', topic: 'pcb', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/ipc6012_pf_pth_plating.jpg',
      imageCaption: 'IPC-6012 Plate: Plated-Through-Hole Barrel Copper & Voids',
      q: 'What two acceptance criteria are violated on the FAIL side of this PTH barrel microsection plate?',
      choices: [
        'Barrel copper thickness <25 µm (1.0 mil) average and plating voids exposing glass/resin in the hole wall',
        'Uniform 28 µm copper barrel with smooth knee wrap',
        'Properly planarized Type VII via fill',
        'Zero resin smear at the innerlayer foil junction'
      ],
      answer: 0,
      explanation: 'IPC-6012 Class 3/A requires ≥25 µm average (≥20 µm minimum) electrodeposited copper in PTH barrels with zero plating voids that could crack circumferentially during Z-axis expansion in reflow or thermal cycling.',
      ref: 'IPC-6012 Class 3/A §3.6',
      tip: 'Always check both knee copper thickness and mid-barrel copper thickness on A/B microsection coupons.'
    },
    {
      id: 'vis-09', topic: 'pcb', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/ipc6012_pf_icd_smear.jpg',
      imageCaption: 'PCB Microsection Plate: Innerlayer Foil-to-Barrel Interface',
      q: 'What hidden reliability killer is visible at the innerlayer copper junction on the FAIL side of this microsection?',
      choices: [
        'Epoxy resin smear / Interconnect Defect (ICD) separating the innerlayer plane from the plated barrel copper',
        'Clean metallurgical copper-to-copper bond after plasma desmear',
        'Excess solder mask thickness on the outer pad',
        'Acceptable 3 µm foil thickness'
      ],
      answer: 0,
      explanation: 'Drill heat smears melted epoxy across exposed innerlayer copper edges. If plasma/permanganate desmear fails to remove it, the plated barrel forms a mechanical butt-joint over insulating resin (ICD) that opens intermittently when heated.',
      ref: 'IPC-6012 §3.6.2 / IPC-TM-650 2.1.1',
      tip: 'Run IST (Interconnect Stress Testing) or 6× thermal stress on coupons—ICD often passes 25 °C continuity then opens at +125 °C.'
    },
    {
      id: 'vis-10', topic: 'pcb', difficulty: 'Expert', isVisual: true,
      imageSrc: './assets/ipc6012_pf_microvia_wrap.jpg',
      imageCaption: 'HDI Microsection Plate: Laser Microvia Wrap & Fill',
      q: 'In this HDI laser-microvia plate, what defect on the FAIL side causes weak-knee or target-pad separation in reflow?',
      choices: [
        'Insufficient surface wrap copper (<12–20 µm), voided copper fill, and undercut/separation at the target capture pad',
        'Solid void-free copper fill with continuous wrap plating',
        'Symmetrical laser taper angle (~70°)',
        'Centered capture land with zero etchback'
      ],
      answer: 0,
      explanation: 'Stacked or staggered laser microvias experience severe Z-axis strain during Pb-free/SnPb reflow. Inadequate copper wrap at the rim or voids/contamination on the target pad cause rapid interfacial cracking.',
      ref: 'IPC-6012 §3.6.2.12 / IPC-2226',
      tip: 'Avoid stacking >2 microvias without explicit IST reliability qualification—staggered microvias are far more robust.'
    },
    {
      id: 'vis-11', topic: 'pcb', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/ipc6012_pf_wicking_delam.jpg',
      imageCaption: 'PCB Microsection Plate: Laminate Wicking & Delamination',
      q: 'Inspecting the glass-weave area beside the PTH barrel, what failure risk does the FAIL plate demonstrate?',
      choices: [
        'Excessive copper wicking along glass bundles (>50–80 µm) reducing conductor spacing, plus thermal delamination/blistering',
        'Controlled etchback within 13–25 µm spec',
        'Void-free prepreg resin flow',
        'Normal soldermask dam between SMD pads'
      ],
      answer: 0,
      explanation: 'Over-aggressive desmear or fractured glass fibers allow electroless copper to wick deep along glass bundles, eating into adjacent plane/trace clearance (CAF/short risk), while moisture causes thermal delamination.',
      ref: 'IPC-6012 Class 3/A Table 3-4',
      tip: 'When wicking exceeds spec, verify minimum remaining dielectric spacing to the nearest biased trace or plane.'
    },
    {
      id: 'vis-12', topic: 'pcb', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/jstd001_pf_gold_embrittlement.jpg',
      imageCaption: 'Solder Joint Plate: Thick Gold Plating in SnPb Fillet',
      q: 'Why does the FAIL solder joint in this J-STD-001ES plate fracture easily under shock and thermal cycling?',
      choices: [
        'Thick gold (>50–100 µin) dissolved into SnPb solder, precipitating brittle AuSn₄ intermetallic needles ("Gold Embrittlement")',
        'Sn63Pb37 solder did not reach 183 °C liquidus',
        'Too much rosin flux cleaned the copper pad',
        'Nickel barrier layer prevented gold dissolution'
      ],
      answer: 0,
      explanation: 'When bulk gold in a SnPb joint exceeds ~3–4% by weight, long brittle AuSn₄ plates form throughout the solder matrix and along the pad interface, destroying joint ductility.',
      ref: 'J-STD-001ES §4.5 / NASA-STD-8739.6',
      tip: 'Always double-dip thick-gold component leads in dynamic SnPb solder pots before flight SMT or hand assembly.'
    },
    {
      id: 'vis-13', topic: 'pcb', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/jstd001_pf_gullwing_fillet.jpg',
      imageCaption: 'Workmanship Plate: Class 3 Gull-Wing Lead Solder Fillet',
      q: 'Which criterion distinguishes the PASS vs. FAIL Class 3 gull-wing solder joint in this J-STD-001 / IPC-A-610 plate?',
      choices: [
        'PASS shows concave wetting with heel fillet ≥ lead thickness; FAIL shows insufficient heel fillet / non-wetting dewetting',
        'PASS requires solder bridging between adjacent gull-wing pins',
        'FAIL has too much concave heel fillet',
        'Class 3 allows lifted leads up to 0.5 mm'
      ],
      answer: 0,
      explanation: 'The heel fillet carries the majority of mechanical and thermal-cycling load on a gull-wing QFP/SOIC lead. Class 3 requires visible wetting and a continuous heel fillet rising at least to the top of the lead bend thickness.',
      ref: 'J-STD-001 Class 3 / IPC-A-610 §8.3.5',
      tip: 'Never inspect only the toe of a gull-wing lead—always tilt the scope to verify the heel fillet!'
    },
    {
      id: 'vis-14', topic: 'pcb', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/jstd001_pf_pth_fill.jpg',
      imageCaption: 'Workmanship Plate: Class 3 Plated-Through-Hole Vertical Fill',
      q: 'Under J-STD-001 Class 3 / Space Addendum, what minimum vertical solder fill is required in a standard plated-through-hole?',
      choices: [
        '≥75% vertical barrel fill (with 360° wetting on primary/secondary side lands as specified)',
        '≥25% vertical barrel fill is acceptable for Class 3',
        '10% bottom-only fillet is sufficient',
        '100% fill including covering the entire component body'
      ],
      answer: 0,
      explanation: 'Class 3 requires ≥75% vertical solder fill of the PCB thickness (max 25% depression), ensuring strong mechanical retention and thermal conduction compared to Class 2 (50% fill).',
      ref: 'J-STD-001 / IPC-A-610 Table 7-1',
      tip: 'Check thermal-relief connections on heavy ground planes—insufficient preheat is the #1 cause of <75% PTH fill.'
    },
    {
      id: 'vis-15', topic: 'pcb', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/jstd001_pf_bga_conformal.jpg',
      imageCaption: 'Assembly Plate: BGA Solder Joint & Conformal Coating',
      q: 'What assembly defects are highlighted on the FAIL side of this BGA & conformal coating plate?',
      choices: [
        'Head-in-Pillow / >25–30% BGA ball voiding and conformal coat bridging/voids trapping moisture beneath the package',
        'Uniformly collapsed SnPb BGA spheres with <15% voiding',
        'Complete solder-mask damming around every BGA pad',
        'Zero-void vacuum reflow with clean under-package rinse'
      ],
      answer: 0,
      explanation: 'Warped BGAs can exhibit Head-in-Pillow (uncoalesced ball/paste) or excessive voids (>25–30%), while improper conformal coating traps flux residues or leaves air bubbles under low-standoff packages.',
      ref: 'J-STD-001ES / IPC-A-610 §8.3.12',
      tip: 'Verify ionic cleanliness (ROSE / IC) before conformal coating—trapped flux under BGAs causes dendritic growth!'
    },
    {
      id: 'vis-16', topic: 'caps', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/mlcc04_flex_crack_csam.jpg',
      imageCaption: 'MLCC DPA Plate: Board Flex Crack & C-SAM Delamination',
      q: 'Identify the classic 45° MLCC failure mechanism shown on the FAIL side of this microsection & C-SAM plate:',
      choices: [
        'Board-flex tensile crack propagating at ~45° from the termination edge across interleaved internal electrodes (shorting the rail)',
        'Normal C0G/NP0 dielectric firing grain boundary',
        'Cathode MnO₂ thermal runaway ignition',
        'Electrolytic capacitor vent-plug rupture'
      ],
      answer: 0,
      explanation: 'Excessive PCB bending during depaneling, ICT probing, or connector mating creates tensile stress at the solder fillet toe, cracking brittle BaTiO₃ ceramic at 45° and bridging opposing electrodes—often causing a shorted MLCC fire.',
      ref: 'MIL-PRF-32535 / MIL-PRF-123',
      tip: 'Use flexible conductive-epoxy terminations on ≥1206 MLCCs and keep chips ≥3–5 mm away from V-score/tab-route break lines.'
    },
    {
      id: 'vis-17', topic: 'caps', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/ta03_pf_defects.jpg',
      imageCaption: 'Tantalum Capacitor Plate: Surge Ignition & Polarity Audit',
      q: 'What does the FAIL side of this tantalum capacitor plate warn against on low-impedance power rails?',
      choices: [
        'Reverse polarity or unscreened MnO₂ surge ignition on low-impedance (<0.3 Ω/V) rails—requiring Surge Option C and ≥50% voltage derating',
        'Using Class I NP0 capacitors in series with tantalum',
        'Operating conductive polymer tantalum at 50% derating',
        'Soldering tantalum leads with Sn63Pb37'
      ],
      answer: 0,
      explanation: 'Solid MnO₂ tantalum capacitors contain oxygen in the MnO₂ cathode; a surge breakdown or reverse bias triggers exothermic ignition. MIL-PRF-55365 Surge Option C + 50% V_r derating + ≥0.3 Ω/V series resistance prevent ignition.',
      ref: 'MIL-PRF-55365 / NASA EEE-INST-002',
      tip: 'Never omit Surge Option C on Level 1 solid MnO₂ tantalums, and double-check anode (+) bar polarity on silkscreen!'
    },
    {
      id: 'vis-18', topic: 'passives', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/mag981_xray_defects.jpg',
      imageCaption: 'MIL-STD-981 Class S Plate: 2-Axis X-Ray Magnetics Audit',
      q: 'Inspecting this MIL-STD-981 radiographic plate, what hidden defects disqualify the potted transformer on the FAIL side?',
      choices: [
        'Internal potting voids (corona/thermal hazard), shifted/cracked ferrite core, and pinched magnet wire against the case wall',
        'Uniform epoxy encapsulation with centered core and stress-relieved leads',
        'Proper ASTM E595 outgassing bake cycle',
        'Excessive copper winding turns ratio accuracy'
      ],
      answer: 0,
      explanation: 'MIL-STD-981 Class S requires 100% 2-axis X-ray (App. B/C) because potting hides voids (which trigger high-voltage corona in vacuum), cracked cores, and shifted windings.',
      ref: 'MIL-STD-981 Appendix B & C',
      tip: 'Vacuum-degas epoxy potting before AND after pour to eliminate internal voids around high-voltage transformer windings.'
    },
    {
      id: 'vis-19', topic: 'thermal', difficulty: 'Core', isVisual: true,
      imageSrc: './assets/therm_theta_vs_psi_pitfalls.jpg',
      imageCaption: 'Thermal Plate: θ_JA Coupon Trap vs. θ_JC(top) & Ψ_JT',
      q: 'Based on this thermal-paths comparison plate, why does T_J = T_C + P × θ_JC(top) wildly overpredict T_J on an un-heatsunk PCB?',
      choices: [
        'θ_JC(top) assumes 100% of power exits upward into a coldplate, whereas 70–90% actually conducts downward into the PCB—making Ψ_JT the realistic metric',
        'θ_JC(top) is measured in vacuum only',
        'Ψ_JT multiplies power by zero',
        'Plastic mold compound conducts heat 10× better than copper'
      ],
      answer: 0,
      explanation: 'On a real un-heatsunk IC, most heat escapes downward through the exposed pad/leads into PCB copper. Using 1D θ_JC(top) with total P overpredicts T_J by 20–60 °C, whereas 3D Ψ_JT accounts for natural parallel heat flow.',
      ref: 'TI SPRA953 / JEDEC JESD51-2A',
      tip: 'Use T_J = T_T + P·Ψ_JT for un-heatsunk bench tests; switch to 2-R parallel modeling only if you attach a top heatsink.'
    },
    {
      id: 'vis-20', topic: 'thermal', difficulty: 'Senior', isVisual: true,
      imageSrc: './assets/therm_pf_measurement_errors.jpg',
      imageCaption: 'Lab & PCB Thermal Plate: Thermocouple, IR & Thermal Vias',
      q: 'What three measurement and PCB layout errors are contrasted on the FAIL side of this thermal plate?',
      choices: [
        'Thick 24 AWG thermocouple heat-sinking the top, bare shiny lid IR emissivity error, and open un-tented vias wicking solder into voids',
        '36–40 AWG centered thermocouple, matte black IR paint, and Type VII capped vias',
        'Using Ψ_JB <1 mm from the center lead on solid ground copper',
        'Running TM 1012 coldplate calibration in vacuum'
      ],
      answer: 0,
      explanation: 'Heavy 24 AWG TC leads wick heat away (reading too low), shiny metal lids reflect ambient (emissivity error of 20+ °C), and open vias under an exposed pad wick solder out to create >30% thermal voids.',
      ref: 'TI SPRA953 / IPC-4761 Type VII',
      tip: 'Always pair 36–40 AWG thermocouples (or matte black IR tape) with IPC-4761 Type VII filled & capped vias.'
    }
  ];

  return {
    TOPICS: TOPICS,
    RANKS: RANKS,
    QUESTIONS: QUESTIONS,
    VISUAL_QUESTIONS: VISUAL_QUESTIONS
  };
}));
