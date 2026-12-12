(function (root) {
  'use strict';

  var IPC_STAGES = [
    {
      id: 'design',
      step: '01',
      title: 'Design & layout',
      intro: 'Define board structure, technology, and component footprints.',
      standards: [
        ['IPC-2221', 'Generic printed board design', 'Use as the broad starting point for electrical, mechanical, thermal, and layout design requirements.'],
        ['IPC-2222', 'Sectional design standard for rigid organic boards', 'Use for design requirements specific to rigid organic printed boards.'],
        ['IPC-2223', 'Sectional design standard for flexible and rigid-flex boards', 'Use when defining flex construction, bend areas, and rigid-flex design details.'],
        ['IPC-2225', 'Sectional design standard for organic multichip modules', 'Use for organic multichip module substrate design.'],
        ['IPC-2226', 'Sectional design standard for high-density interconnect boards', 'Use for HDI structures such as microvias, build-up layers, and fine-feature routing.'],
        ['IPC-2152', 'Current-carrying capacity in printed board design', 'Use to estimate conductor current capacity and temperature rise during board design.'],
        ['IPC-7351', 'Surface-mount land pattern requirements', 'Use to select or define component footprints for surface-mount assembly.'],
        ['IPC-2581', 'Intelligent design-to-manufacturing data exchange', 'Use to transfer PCB design and manufacturing information in a structured digital format.'],
        ['IPC-2615', 'Printed board dimensions and tolerances', 'Use to communicate board dimensions, tolerances, and drawing conventions.'],
        ['IPC-2612', 'Sectional requirements for electronic diagramming documentation', 'Use to standardize schematic, logic, and circuit diagram documentation conventions.'],
        ['IPC-4761', 'Design guide for protection of printed board via structures', 'Use to specify Types I–VII tented, plugged, filled, and capped (VIPPO) via structures.'],
        ['IPC-T-50', 'Terms and definitions for interconnecting and packaging electronic circuits', 'Use as the authoritative IPC glossary for PCB fabrication, assembly, and packaging terminology.']
      ]
    },
    {
      id: 'fabrication',
      step: '02',
      title: 'Materials & board build',
      intro: 'Choose materials, fabrication requirements, and board finishes.',
      standards: [
        ['IPC-4101', 'Base materials for rigid and multilayer boards', 'Use to specify laminate and prepreg materials for rigid and multilayer constructions.'],
        ['IPC-4202', 'Flexible base dielectric materials', 'Use to specify dielectric films used in flexible printed circuitry.'],
        ['IPC-4203', 'Flexible metal-clad dielectric materials', 'Use when selecting metal-clad dielectric materials for flexible circuitry.'],
        ['IPC-6011', 'Generic printed board performance requirements', 'Use as the general performance framework; pair it with the relevant sectional specification.'],
        ['IPC-6012', 'Rigid printed board qualification and performance', 'Use to define qualification and performance requirements for rigid boards.'],
        ['IPC-6012ES', 'Space and military avionics applications addendum to IPC-6012', 'Use to add stricter microsection, thermal stress, dielectric spacing, and cleanliness controls for space & avionics rigid PCBs.'],
        ['IPC-6012EA', 'Automotive applications addendum to IPC-6012', 'Use to add automotive reliability, cleanliness, and microvia requirements to IPC-6012.'],
        ['IPC-6013', 'Flexible and rigid-flex printed board qualification', 'Use to define performance requirements for flexible and rigid-flex boards.'],
        ['IPC-6018', 'High-frequency printed board qualification', 'Use when qualifying printed boards intended for high-frequency applications.'],
        ['IPC-4552', 'Electroless nickel / immersion gold (ENIG)', 'Use to specify requirements for the ENIG surface finish.'],
        ['IPC-4553', 'Immersion silver surface finish', 'Use to specify requirements for immersion-silver-finished printed boards.'],
        ['IPC-4554', 'Immersion tin surface finish', 'Use to specify immersion tin thickness, solderability, and tin-whisker mitigation controls.'],
        ['IPC-4556', 'Electroless nickel / electroless palladium / immersion gold', 'Use to specify requirements for the ENEPIG surface finish.'],
        ['IPC-4562', 'Metal foils for printed wiring applications', 'Use to specify copper and other metal foils used in printed wiring boards.'],
        ['IPC-SM-840', 'Qualification and performance of permanent solder mask', 'Use to qualify Class T/H permanent solder mask adhesion, chemical resistance, and dielectric integrity.'],
        ['IPC-CC-830', 'Electrical insulating compounds for printed wiring assemblies', 'Use to qualify conformal coating materials and their performance.'],
        ['IPC-1752A', 'Materials declaration management (RoHS / REACH)', 'Use to exchange standardized XML materials, RoHS, REACH SVHC, and substance declarations across suppliers.']
      ]
    },
    {
      id: 'assembly',
      step: '03',
      title: 'Assembly & soldering',
      intro: 'Set process requirements for soldered electronic assemblies.',
      standards: [
        ['J-STD-001', 'Requirements for soldered electrical and electronic assemblies', 'Use to set soldering process and acceptance requirements for electronic assemblies.'],
        ['J-STD-001ES', 'Space applications electronic hardware addendum to J-STD-001', 'Use to invoke spaceflight solder-fillet, cleanliness, pure-tin prohibition, and lot-verification controls.'],
        ['J-STD-002', 'Solderability tests for component leads, terminations, lugs, terminals, and wires', 'Use to qualify component termination solderability via dip-and-look, wetting-balance, and steam aging.'],
        ['J-STD-003', 'Solderability tests for printed boards', 'Use to qualify bare-PCB pad and plated-through-hole solderability and storage aging performance.'],
        ['J-STD-004', 'Requirements for soldering fluxes', 'Use to classify and specify soldering flux materials.'],
        ['J-STD-005', 'Requirements for soldering pastes', 'Use to specify solder paste material properties and classification.'],
        ['J-STD-006', 'Requirements for electronic-grade solder alloys', 'Use to specify solder alloy composition and related material requirements.'],
        ['J-STD-020', 'Moisture / reflow sensitivity classification for SMDs', 'Use to determine moisture sensitivity classification and handling floor-life controls.'],
        ['J-STD-033', 'Handling, packing, shipping, and use of moisture-sensitive devices', 'Use to define storage, dry-pack, exposure, and bake controls for moisture-sensitive components.'],
        ['IPC-7093', 'Bottom-termination component design and assembly', 'Use for process and implementation guidance for bottom-termination components such as QFNs.'],
        ['IPC-7095', 'Ball-grid array design and assembly', 'Use for BGA design, assembly process, inspection, and reliability considerations.'],
        ['IPC-7525', 'Stencil design guidelines', 'Use to design solder paste stencils and manage aperture choices.'],
        ['IPC-7530', 'Temperature profiling for mass soldering processes', 'Use to establish and evaluate thermal profiles for reflow and wave soldering.']
      ]
    },
    {
      id: 'inspection',
      step: '04',
      title: 'Inspection & acceptance',
      intro: 'Evaluate bare boards, completed assemblies, and cable harnesses.',
      standards: [
        ['IPC-A-600', 'Acceptability of printed boards', 'Use as a visual acceptance reference for bare printed boards; align the class with the procurement requirement.'],
        ['IPC-A-610', 'Acceptability of electronic assemblies', 'Use for visual acceptance criteria for assembled electronic products.'],
        ['IPC/WHMA-A-620', 'Cable and wire harness requirements and acceptance', 'Use to set workmanship and acceptance criteria for cable and wire-harness assemblies.'],
        ['IPC/WHMA-A-620ES', 'Space applications electronic hardware addendum to IPC/WHMA-A-620', 'Use to add spaceflight crimp, shield-termination, outgassing, and cleanliness requirements for flight harnesses.'],
        ['IPC-A-630', 'Manufacture, inspection, and testing of electronic enclosures', 'Use for workmanship and acceptance of electronic enclosures.'],
        ['IPC-9252', 'Electrical testing of unpopulated printed boards', 'Use to define electrical test requirements for unpopulated boards.']
      ]
    },
    {
      id: 'test-repair',
      step: '05',
      title: 'Test, repair & handling',
      intro: 'Find test methods, reliability guidance, and repair references.',
      standards: [
        ['IPC-TM-650', 'Test methods manual', 'Use to locate standardized test methods for printed boards and related materials.'],
        ['IPC-9701', 'Performance testing of surface-mount solder attachments', 'Use for solder-attachment reliability testing and qualification planning.'],
        ['IPC-7711/7721', 'Rework, modification, and repair of electronic assemblies', 'Use for controlled procedures to rework, modify, or repair electronic assemblies and printed boards.'],
        ['IPC-1602', 'Printed board handling and storage', 'Use to manage handling, packaging, storage, and moisture-related risks for bare boards.'],
        ['IPC-1782', 'Manufacturing and supply chain traceability of electronic products', 'Use to define material and process traceability levels (M1–M4 / P1–P4) across PCBAs and components.'],
        ['IPC-2611', 'Generic requirements for electronic product documentation', 'Use as the overarching framework for electronic product technical data packages and drawings.']
      ]
    }
  ];

  var RELATED_STANDARDS = {
    'IPC-2221': ['IPC-2222', 'IPC-2223', 'IPC-2226', 'IPC-7351', 'IPC-4761'],
    'IPC-2222': ['IPC-2221', 'IPC-6012'],
    'IPC-2223': ['IPC-2221', 'IPC-6013'],
    'IPC-2226': ['IPC-2221', 'IPC-6012', 'IPC-4761'],
    'IPC-4761': ['IPC-2226', 'IPC-6012', 'IPC-SM-840'],
    'IPC-2611': ['IPC-2612', 'IPC-2615', 'IPC-2581'],
    'IPC-2612': ['IPC-2611', 'IPC-2615'],
    'IPC-T-50': ['IPC-2221', 'IPC-6012', 'IPC-A-610'],
    'IPC-6011': ['IPC-6012', 'IPC-6013', 'IPC-6018', 'MIL-PRF-31032'],
    'IPC-6012': ['IPC-6012ES', 'IPC-6012EA', 'IPC-A-600', 'IPC-2222', 'MIL-PRF-31032', 'ECSS-Q-ST-70-60C Rev.1'],
    'IPC-6012ES': ['IPC-6012', 'MIL-PRF-31032', 'ECSS-Q-ST-70-60C Rev.1', 'NASA-STD-8739.6'],
    'IPC-6012EA': ['IPC-6012', 'AEC-Q007', 'IATF 16949:2016'],
    'IPC-6013': ['IPC-6011', 'IPC-A-600', 'IPC-2223', 'MIL-PRF-31032'],
    'IPC-6018': ['IPC-6011', 'IPC-A-600'],
    'IPC-4554': ['IPC-4552', 'IPC-4556', 'SAE GEIA-STD-0005-2'],
    'IPC-SM-840': ['IPC-6012', 'IPC-A-600', 'IPC-4761'],
    'IPC-CC-830': ['NASA-STD-8739.1', 'IPC-A-610'],
    'IPC-1752A': ['IPC-1782', 'SAE GEIA-STD-0005-1B'],
    'IPC-1782': ['IPC-1752A', 'SAE AS5553', 'SAE AS9100D'],
    'IPC-A-600': ['IPC-6011', 'IPC-6012', 'IPC-6013', 'IPC-6018'],
    'J-STD-001': ['J-STD-001ES', 'IPC-A-610', 'J-STD-002', 'J-STD-003', 'J-STD-004', 'NASA-STD-8739.6'],
    'J-STD-001ES': ['J-STD-001', 'NASA-STD-8739.6', 'ECSS-Q-ST-70-61C', 'IPC-6012ES'],
    'J-STD-002': ['J-STD-003', 'J-STD-001', 'MIL-STD-883'],
    'J-STD-003': ['J-STD-002', 'IPC-6012', 'IPC-4552'],
    'IPC-A-610': ['J-STD-001', 'IPC-7711/7721', 'NASA-STD-8739.1', 'NASA-STD-8739.6'],
    'IPC/WHMA-A-620': ['IPC/WHMA-A-620ES', 'NASA-STD-8739.4', 'NASA-STD-8739.5', 'NASA-STD-8739.6'],
    'IPC/WHMA-A-620ES': ['IPC/WHMA-A-620', 'NASA-STD-8739.4', 'NASA-STD-8739.5'],
    'IPC-7711/7721': ['IPC-A-610', 'J-STD-001'],
    'J-STD-020': ['J-STD-033', 'JESD22-A113J'],
    'J-STD-033': ['J-STD-020', 'JESD22-A113J'],
    'J-STD-020F': ['J-STD-033D', 'JESD22-A113J'],
    'J-STD-033D': ['J-STD-020F', 'JESD22-A113J'],
    'MIL-PRF-38535': ['MIL-STD-883', 'NASA-STD-8739.10', 'NASA EEE-INST-002', 'AEC-Q100', 'JESD22-A108G'],
    'MIL-STD-883': ['MIL-PRF-38535', 'MIL-PRF-19500', 'JESD22-A104F.01', 'NASA-STD-8739.10', 'SAE AS6171B'],
    'MIL-PRF-19500': ['MIL-STD-750', 'AEC-Q101', 'NASA-STD-8739.10', 'NASA EEE-INST-002'],
    'MIL-STD-750': ['MIL-PRF-19500', 'MIL-STD-883'],
    'MIL-PRF-31032': ['IPC-6012', 'IPC-6013', 'IPC-A-600', 'MIL-PRF-55110', 'ECSS-Q-ST-70-60C Rev.1'],
    'MIL-PRF-55110': ['MIL-PRF-31032', 'IPC-6012', 'IPC-A-600'],
    'MIL-STD-810H': ['RTCA DO-160G', 'MIL-STD-461G', 'ISO 16750', 'NASA-STD-7001'],
    'MIL-STD-461G': ['MIL-STD-464D', 'RTCA DO-160G', 'MIL-STD-704F', 'MIL-STD-1275F'],
    'MIL-STD-464D': ['MIL-STD-461G', 'RTCA DO-160G', 'NASA-STD-4003'],
    'MIL-STD-704F': ['MIL-STD-1275F', 'MIL-STD-461G', 'RTCA DO-160G'],
    'MIL-STD-1275F': ['MIL-STD-704F', 'MIL-STD-461G', 'ISO 7637', 'ISO 16750'],
    'MIL-HDBK-217F': ['MIL-STD-883', 'NASA EEE-INST-002', 'MIL-STD-882E'],
    'MIL-STD-882E': ['SAE ARP4761A', 'SAE ARP4754B', 'ISO 26262:2018'],
    'MIL-STD-1686C': ['ANSI/ESD S20.20-2021', 'JS-002-2025', 'NASA-HDBK-8739.21'],
    'MIL-STD-1553B': ['MIL-STD-461G', 'MIL-STD-704F', 'RTCA DO-160G'],
    'SAE AS5553': ['SAE AS6081', 'SAE AS6496', 'SAE AS6171B', 'SAE AS6174B', 'GIDEP'],
    'SAE AS6081': ['SAE AS5553', 'SAE AS6496', 'SAE AS6171B', 'GIDEP'],
    'SAE AS6496': ['SAE AS5553', 'SAE AS6081', 'SAE AS6171B'],
    'SAE AS6171B': ['SAE AS5553', 'SAE AS6081', 'MIL-STD-883', 'GIDEP'],
    'SAE AS6174B': ['SAE AS5553', 'SAE AS9100D', 'GIDEP'],
    'SAE AS9100D': ['SAE AS9102C', 'SAE AS9145', 'SAE AS5553', 'IATF 16949:2016'],
    'SAE AS9102C': ['SAE AS9100D', 'SAE AS9145'],
    'SAE AS9145': ['SAE AS9100D', 'SAE AS9102C', 'AIAG Core Tools'],
    'SAE GEIA-STD-0005-1B': ['SAE GEIA-STD-0005-2', 'J-STD-001', 'MIL-PRF-38535'],
    'SAE GEIA-STD-0005-2': ['SAE GEIA-STD-0005-1B', 'NASA NEPP', 'J-STD-001'],
    'SAE GEIA-STD-0002-1': ['IEC TS 62239-1', 'RTCA DO-254', 'NASA EEE-INST-002'],
    'RTCA DO-160G': ['MIL-STD-810H', 'MIL-STD-461G', 'MIL-STD-704F', 'RTCA DO-254'],
    'RTCA DO-254': ['SAE ARP4754B', 'SAE ARP4761A', 'RTCA DO-178C', 'RTCA DO-330'],
    'RTCA DO-178C': ['RTCA DO-254', 'RTCA DO-330', 'SAE ARP4754B', 'SAE ARP4761A'],
    'RTCA DO-330': ['RTCA DO-178C', 'RTCA DO-254'],
    'RTCA DO-326A / DO-356A': ['SAE ARP4754B', 'RTCA DO-178C', 'ISO/SAE 21434:2021'],
    'SAE ARP4754B': ['SAE ARP4761A', 'RTCA DO-254', 'RTCA DO-178C', 'MIL-STD-882E'],
    'SAE ARP4761A': ['SAE ARP4754B', 'RTCA DO-254', 'RTCA DO-178C', 'MIL-STD-882E'],
    'ANSI/ESD S20.20-2021': ['MIL-STD-1686C', 'JS-002-2025', 'NASA-HDBK-8739.21', 'ESDA Standards & Technical Reports'],
    'JS-002-2025': ['ANSI/ESD S20.20-2021', 'MIL-STD-1686C', 'NASA-HDBK-8739.21', 'JESD22-A113J'],
    'NASA-HDBK-8739.21': ['ANSI/ESD S20.20-2021', 'MIL-STD-1686C', 'JS-002-2025'],
    'NASA-STD-8739.10': ['NASA EEE-INST-002', 'NASA NPSL', 'MIL-PRF-38535', 'MIL-STD-883', 'ECSS-Q-ST-60C Rev.4'],
    'NASA-STD-8739.1': ['IPC-A-610', 'IPC-CC-830', 'NASA-STD-8739.6'],
    'NASA-STD-8739.4': ['IPC/WHMA-A-620', 'NASA-STD-8739.6'],
    'NASA-STD-8739.5': ['IPC/WHMA-A-620', 'NASA-STD-8739.6'],
    'NASA-STD-8739.6': ['NASA-STD-8739.1', 'NASA-STD-8739.4', 'NASA-STD-8739.5', 'J-STD-001', 'ECSS-Q-ST-70-61C'],
    'NASA NEPP': ['NASA EEE-INST-002', 'NASA NPSL', 'NASA-STD-8739.10', 'MIL-PRF-38535'],
    'NASA EEE-INST-002': ['NASA NPSL', 'NASA-STD-8739.10', 'NASA NEPP', 'MIL-PRF-38535', 'ECSS-Q-ST-60C Rev.4'],
    'NASA NPSL': ['NASA EEE-INST-002', 'NASA-STD-8739.10', 'NASA NEPP', 'ASSIST Quick Search & QPD'],
    'ECSS-Q-ST-60C Rev.4': ['ECSS-Q-ST-60-13C Rev.2', 'ESA ESCC Specifications (ESCIES)', 'NASA EEE-INST-002', 'MIL-PRF-38535'],
    'ECSS-Q-ST-60-13C Rev.2': ['ECSS-Q-ST-60C Rev.4', 'NASA EEE-INST-002', 'AEC-Q100'],
    'ECSS-Q-ST-60-03C / ECSS-E-ST-20-40C': ['ECSS-Q-ST-60C Rev.4', 'RTCA DO-254', 'NASA-HDBK-4008'],
    'ECSS-Q-ST-70-60C Rev.1': ['ECSS-Q-ST-70-12C Rev.1', 'ECSS-Q-ST-70-61C', 'IPC-6012', 'MIL-PRF-31032'],
    'ECSS-Q-ST-70-12C Rev.1': ['ECSS-Q-ST-70-60C Rev.1', 'IPC-2221', 'IPC-2222'],
    'ECSS-Q-ST-70-61C': ['ECSS-Q-ST-70-60C Rev.1', 'J-STD-001', 'IPC-A-610', 'NASA-STD-8739.6'],
    'ESA ESCC Specifications (ESCIES)': ['ECSS-Q-ST-60C Rev.4', 'MIL-PRF-38535', 'NASA NPSL'],
    'AEC-Q100': ['AEC-Q101', 'AEC-Q102', 'AEC-Q103', 'AEC-Q104', 'AEC-Q200', 'AEC-Q006', 'ISO 26262:2018'],
    'AEC-Q101': ['AEC-Q100', 'AEC-Q200', 'AEC-Q006', 'MIL-PRF-19500'],
    'AEC-Q102': ['AEC-Q100', 'AEC-Q101', 'AEC-Q104'],
    'AEC-Q103': ['AEC-Q100', 'AEC-Q104', 'ISO 16750'],
    'AEC-Q104': ['AEC-Q100', 'AEC-Q102', 'AEC-Q007'],
    'AEC-Q200': ['AEC-Q100', 'AEC-Q101', 'AEC-Q007'],
    'AEC-Q001 / Q002 / Q003': ['AEC-Q100', 'AEC-Q004', 'AIAG Core Tools'],
    'AEC-Q004': ['AEC-Q100', 'AEC-Q001 / Q002 / Q003', 'IATF 16949:2016'],
    'AEC-Q006': ['AEC-Q100', 'AEC-Q101'],
    'AEC-Q007': ['AEC-Q100', 'AEC-Q104', 'IPC-9701', 'JESD22-A104F.01'],
    'ISO 26262:2018': ['ISO 21448:2022', 'ISO/SAE 21434:2021', 'AEC-Q100', 'IATF 16949:2016'],
    'ISO 21448:2022': ['ISO 26262:2018', 'ISO/SAE 21434:2021'],
    'ISO/SAE 21434:2021': ['ISO 26262:2018', 'ISO 21448:2022', 'RTCA DO-326A / DO-356A'],
    'ISO 16750': ['ISO 7637', 'AEC-Q100', 'MIL-STD-810H', 'MIL-STD-1275F'],
    'ISO 7637': ['ISO 16750', 'MIL-STD-1275F', 'MIL-STD-461G'],
    'JESD22-A104F.01': ['JESD22-A110E.01', 'JESD22-A113J', 'MIL-STD-883', 'AEC-Q100', 'AEC-Q007'],
    'JESD22-A110E.01': ['JESD22-A104F.01', 'JESD22-A113J', 'AEC-Q100'],
    'JESD22-A113J': ['J-STD-020F', 'J-STD-033D', 'JESD22-A104F.01', 'JESD22-A110E.01'],
    'JESD22-A108G': ['MIL-PRF-38535', 'MIL-STD-883', 'AEC-Q100']
  };

  var SEARCH_SYNONYMS = {
    hbm: ['human body model', 'high bandwidth memory'],
    cdm: ['charged device model'],
    msd: ['moisture', 'moisture-sensitive', 'moisture/reflow'],
    msl: ['moisture', 'j-std-020', 'j-std-033'],
    esd: ['electrostatic discharge'],
    eee: ['electrical, electronic, and electromechanical', 'microcircuit', 'semiconductor'],
    pcb: ['printed board', 'printed wiring'],
    pwb: ['printed board', 'printed wiring'],
    pcba: ['electronic assemblies', 'soldered'],
    bga: ['ball-grid array', 'ball grid array'],
    qfn: ['bottom-termination', 'btc'],
    enig: ['electroless nickel', 'immersion gold'],
    enepig: ['electroless palladium', 'immersion gold'],
    hast: ['humidity stress test', 'jesd22-a110'],
    htol: ['operating life', 'jesd22-a108'],
    tbol: ['operating life', 'jesd22-a108'],
    smd: ['standard microcircuit drawing', 'surface-mount'],
    ic: ['integrated circuit', 'microcircuit'],
    qms: ['quality management'],
    emc: ['electromagnetic', 'emi', 'mil-std-461'],
    emi: ['electromagnetic', 'filter', 'mil-std-461'],
    e3: ['electromagnetic environmental effects', 'mil-std-464'],
    hirf: ['electromagnetic', 'do-160', 'mil-std-464'],
    conformal: ['insulating compounds', 'polymeric', 'ipc-cc-830'],
    rework: ['repair', 'ipc-7711'],
    harness: ['cable', 'wiring', 'crimping'],
    counterfeit: ['as5553', 'as6081', 'as6171', 'as6496', 'gidep'],
    whisker: ['tin whisker', 'geia-std-0005-2', 'lead-free'],
    lfcp: ['lead-free control plan', 'geia-std-0005-1'],
    fair: ['first article inspection', 'as9102'],
    asil: ['functional safety', 'iso 26262'],
    sotif: ['intended functionality', 'iso 21448'],
    dal: ['design assurance', 'do-254', 'do-178', 'arp4754'],
    mtbf: ['reliability prediction', 'mil-hdbk-217'],
    pat: ['part average testing', 'aec-q001'],
    blr: ['board-level reliability', 'aec-q007', 'ipc-9701'],
    ecmp: ['electronic components management plan', 'geia-std-0002', '62239'],
    ecss: ['european cooperation for space standardization', 'esa'],
    escc: ['european space components', 'escies'],
    mems: ['sensor', 'aec-q103'],
    mcm: ['multichip module', 'aec-q104'],
    cybersecurity: ['21434', 'do-326', 'do-356'],
    vippo: ['via', 'ipc-4761', 'filled'],
    soldermask: ['solder mask', 'ipc-sm-840'],
    solderability: ['j-std-002', 'j-std-003'],
    imsn: ['immersion tin', 'ipc-4554'],
    traceability: ['ipc-1782', 'as5553', 'as9100']
  };

  var INDUSTRY_CATEGORIES = [
    'NASA Standards',
    'NASA & space',
    'DoD System & ASSIST',
    'Aerospace & Counterfeit',
    'Avionics & Certification',
    'Automotive',
    'ESD & workmanship',
    'Texas Instruments App Notes',
    'Vendor Application Notes',
    'Space & Hi-Rel App Notes'
  ];

  var STATIC_INDUSTRY_REFERENCES = [
    /* ---------- DoD System-Level Standards & Portals (#1) ---------- */
    {
      number: 'MIL-STD-810H',
      title: 'Environmental Engineering Considerations and Laboratory Tests',
      summary: 'Primary DoD environmental test standard covering shock, vibration, temperature, humidity, altitude, salt fog, sand/dust, and pyroshock tailoring.',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military standard',
      category: 'DoD System & ASSIST',
      revision: 'Rev H (with Change 1) · Verify latest status on ASSIST Quick Search',
      keywords: 'environmental vibration shock thermal altitude humidity salt fog sand dust pyroshock test tailoring',
      url: 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=35978'
    },
    {
      number: 'MIL-STD-461G',
      title: 'Requirements for the Control of Electromagnetic Interference Characteristics of Subsystems and Equipment',
      summary: 'Defines conducted and radiated EMI emissions (CE/RE) and susceptibility (CS/RS) limits and test procedures for military electronic enclosures and subsystems.',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military standard',
      category: 'DoD System & ASSIST',
      revision: 'Rev G · Verify latest status on ASSIST Quick Search',
      keywords: 'EMI EMC emissions susceptibility CE101 CE102 CS101 CS114 CS115 CS116 RE102 RS103 shielding',
      url: 'https://quicksearch.dla.mil/qsdocdetails.aspx?ident_number=35789'
    },
    {
      number: 'MIL-STD-464D',
      title: 'Electromagnetic Environmental Effects (E3) Requirements for Systems',
      summary: 'Platform-level E3 interface and verification standard covering lightning, HIRF, EMP, HERO, precipitation static, and electrical bonding for air, sea, space, and ground systems.',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military standard',
      category: 'DoD System & ASSIST',
      revision: 'Rev D · Verify latest status on ASSIST Quick Search',
      keywords: 'E3 electromagnetic lightning EMP HIRF HERO bonding grounding platform system EMC',
      url: 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=35794'
    },
    {
      number: 'MIL-STD-704F',
      title: 'Aircraft Electric Power Characteristics',
      summary: 'Specifies steady-state, transient, abnormal, and emergency limits for aircraft 28 VDC, 270 VDC, and 115 VAC 400 Hz utilization power (paired with MIL-HDBK-704-1 through -8 compliance tests).',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military standard',
      category: 'DoD System & ASSIST',
      revision: 'Rev F · Verify latest status on ASSIST Quick Search',
      keywords: 'aircraft electric power 28VDC 270VDC 115VAC 400Hz transients hold-up MIL-HDBK-704',
      url: 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=35901'
    },
    {
      number: 'MIL-STD-1275F',
      title: 'Characteristics of 28 Volt DC Input Power to Utilization Equipment in Military Vehicles',
      summary: 'Defines steady-state operating limits, cranking dips, load dumps, surge/spike transients, and reverse polarity for military ground-vehicle 28 VDC power buses.',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military interface standard',
      category: 'DoD System & ASSIST',
      revision: 'Rev F · Verify latest status on ASSIST Quick Search',
      keywords: 'ground vehicle 28VDC power bus surge spike cranking load dump transient reverse polarity',
      url: 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=36186'
    },
    {
      number: 'MIL-HDBK-217F',
      title: 'Reliability Prediction of Electronic Equipment',
      summary: 'Classic DoD handbook providing Parts Count and Parts Stress failure-rate models (MTBF / FIT) for estimating inherent reliability of military electronic designs.',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military handbook (guidance only)',
      category: 'DoD System & ASSIST',
      revision: 'Rev F Notice 2 · Guidance only; check ASSIST for status',
      keywords: 'reliability prediction MTBF FIT failure rate parts stress parts count derating',
      url: 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=53939'
    },
    {
      number: 'MIL-STD-882E',
      title: 'Department of Defense Standard Practice: System Safety',
      summary: 'Establishes the DoD systems-engineering methodology for identifying hazards, assessing severity/probability risk matrices, and tracking safety mitigations across hardware and software.',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military standard practice',
      category: 'DoD System & ASSIST',
      revision: 'Rev E (with Change 1) · Verify latest status on ASSIST Quick Search',
      keywords: 'system safety hazard analysis risk matrix FMEA FTA software safety DoDI 5000',
      url: 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=36027'
    },
    {
      number: 'MIL-STD-1686C',
      title: 'Electrostatic Discharge Control Program for Protection of Electrical and Electronic Parts, Assemblies and Equipment',
      summary: 'Military ESD control program standard defining sensitivity classifications, protective work areas, packaging, and audit requirements (often cross-referenced with ANSI/ESD S20.20).',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military standard',
      category: 'DoD System & ASSIST',
      revision: 'Rev C · Verify latest status on ASSIST Quick Search',
      keywords: 'ESD electrostatic discharge control program military grounding packaging S20.20',
      url: 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=37095'
    },
    {
      number: 'MIL-STD-1553B',
      title: 'Digital Time Division Command/Response Multiplex Data Bus',
      summary: 'Defines the dual-redundant 1 Mbps command/response avionics serial data bus, transformer/direct coupling, electrical waveforms, and message protocols.',
      publisher: 'U.S. Department of Defense (ASSIST)',
      kind: 'Military interface standard',
      category: 'DoD System & ASSIST',
      revision: 'Rev B (with Notices / Rev C check ASSIST) · Verify latest status on ASSIST',
      keywords: '1553 avionics data bus multiplex serial command response bus controller remote terminal',
      url: 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=36973'
    },
    {
      number: 'ASSIST Quick Search & QPD',
      title: 'DoD ASSIST Document Repository & Qualified Products Database (QPD)',
      summary: 'Official DoD portal to download active/historical MIL-SPECs, verify superseding documents outside the DLA parts index, and check live QML/QPL qualified manufacturers in the QPD.',
      publisher: 'Defense Logistics Agency (DLA)',
      kind: 'Official DoD portal',
      category: 'DoD System & ASSIST',
      revision: 'Live DoD database',
      keywords: 'ASSIST Quick Search QPD QML QPL qualified products manufacturers DoD standards portal',
      url: 'https://quicksearch.dla.mil/'
    },
    {
      number: 'GIDEP',
      title: 'Government-Industry Data Exchange Program',
      summary: 'Cooperative DoD/NASA/industry portal distributing component Failure Alerts, Suspect Counterfeit Reports, Safe-Alerts, and DMSMS obsolescence advisories.',
      publisher: 'GIDEP Operations Center',
      kind: 'Official government-industry portal',
      category: 'DoD System & ASSIST',
      revision: 'Live alert & DMSMS exchange (registration required for full access)',
      keywords: 'GIDEP alerts counterfeit parts failure reports DMSMS obsolescence supply chain',
      url: 'https://www.gidep.org/'
    },

    /* ---------- Aerospace Quality, Counterfeit Avoidance & Lead-Free (#2) ---------- */
    {
      number: 'SAE AS5553',
      title: 'Counterfeit Electronic Parts; Avoidance, Detection, Mitigation, and Disposition',
      summary: 'Primary aerospace/defense OEM standard (invoked via DFARS counterfeit flowdowns) for authentic parts procurement, risk assessment, quarantine, and GIDEP reporting.',
      publisher: 'SAE International',
      kind: 'Aerospace standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Check SAE for current revision (Rev D)',
      keywords: 'counterfeit electronic parts avoidance detection mitigation DFARS OEM supply chain G-19',
      url: 'https://www.sae.org/standards/as5553-counterfeit-electronic-parts-avoidance-detection-mitigation-disposition'
    },
    {
      number: 'SAE AS6081',
      title: 'Fraudulent/Counterfeit Electronic Parts: Avoidance, Detection, Mitigation, and Disposition — Distributors',
      summary: 'Sets procurement, inspection, verification testing, and traceability controls for independent (non-franchised) electronic component distributors.',
      publisher: 'SAE International',
      kind: 'Aerospace standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Check SAE for current revision (Rev A)',
      keywords: 'counterfeit independent distributor broker EEE parts traceability inspection AS6301',
      url: 'https://www.sae.org/standards/as6081-fraudulent-counterfeit-electronic-parts-avoidance-detection-mitigation-disposition-distributors'
    },
    {
      number: 'SAE AS6496',
      title: 'Fraudulent/Counterfeit Electronic Parts: Avoidance, Detection, Mitigation, and Disposition — Authorized/Franchised Distribution',
      summary: 'Companion to AS5553/AS6081 establishing chain-of-custody, returns control, and counterfeit mitigation requirements for OCM-authorized/franchised distributors.',
      publisher: 'SAE International',
      kind: 'Aerospace standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Check SAE for current revision',
      keywords: 'counterfeit authorized franchised distributor OCM chain of custody supply chain',
      url: 'https://www.sae.org/standards/as6496-fraudulent-counterfeit-electronic-parts-avoidance-detection-mitigation-disposition-authorized-franchised-distribution'
    },
    {
      number: 'SAE AS6171B',
      title: 'Test Methods Standard; General Requirements, Suspect/Counterfeit EEE Parts',
      summary: 'Standardizes ISO/IEC 17025 lab test methods (slash sheets /1 through /22: EVI, remarking/resurfacing, X-ray, XRF, decapsulation, SEM, SAM, electrical testing) for suspect counterfeit parts.',
      publisher: 'SAE International',
      kind: 'Aerospace test standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Rev B · Check SAE for individual slash-sheet revisions',
      keywords: 'counterfeit test methods EVI remarking resurfacing X-ray XRF decapsulation SEM electrical testing',
      url: 'https://www.sae.org/standards/as6171b-test-methods-standard-general-requirements-suspect-counterfeit-electrical-electronic-electromechanical-parts'
    },
    {
      number: 'SAE AS6174B',
      title: 'Counterfeit Materiel; Assuring Acquisition of Authentic and Conforming Materiel',
      summary: 'Extends counterfeit avoidance beyond EEE parts to mechanical hardware, fasteners, raw alloys, seals, and structural materiel across aerospace and defense supply chains.',
      publisher: 'SAE International',
      kind: 'Aerospace standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Rev B · Current standard',
      keywords: 'counterfeit materiel mechanical fasteners alloys raw materials authenticity supply chain',
      url: 'https://www.sae.org/standards/as6174-counterfeit-materiel-assuring-acquisition-authentic-conforming-materiel'
    },
    {
      number: 'SAE AS9100D',
      title: 'Quality Management Systems — Requirements for Aviation, Space, and Defense Organizations',
      summary: 'Aerospace QMS standard (ISO 9001 plus aviation/space/defense controls for configuration management, risk, counterfeit prevention, product safety, and traceability).',
      publisher: 'SAE International (IAQG)',
      kind: 'Quality management standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Rev D · Check SAE/IAQG for current edition',
      keywords: 'aerospace QMS quality management system IAQG ISO 9001 configuration management traceability',
      url: 'https://www.sae.org/standards/as9100-quality-systems-aerospace-model-quality-assurance-design-development-production-installation-servicing'
    },
    {
      number: 'SAE AS9102C',
      title: 'Aerospace First Article Inspection Requirement (FAIR)',
      summary: 'Defines Forms 1, 2, and 3 and objective verification rules to prove production tooling, processes, and drawing characteristics match engineering design.',
      publisher: 'SAE International (IAQG)',
      kind: 'Aerospace quality standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Rev C · Current standard',
      keywords: 'FAIR first article inspection Form 1 Form 2 Form 3 balloon drawing verification production',
      url: 'https://www.sae.org/standards/as9102-aerospace-first-article-inspection-requirement'
    },
    {
      number: 'SAE AS9145',
      title: 'Requirements for Advanced Product Quality Planning (APQP) and Production Part Approval Process (PPAP)',
      summary: 'Aerospace counterpart to AIAG APQP/PPAP defining phase-gated product realization, PFMEA, control plans, MSA, and production readiness approval.',
      publisher: 'SAE International (IAQG)',
      kind: 'Aerospace quality standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Current standard · Check SAE/IAQG for updates',
      keywords: 'aerospace APQP PPAP PFMEA control plan production part approval quality planning',
      url: 'https://www.sae.org/standards/as9145-aerospace-series-requirements-advanced-product-quality-planning-production-part-approval-process'
    },
    {
      number: 'SAE GEIA-STD-0005-1B',
      title: 'Standard for Developing a Lead-Free Control Plan (LFCP) for Aerospace, Defense & High-Performance Electronics',
      summary: 'Establishes requirements for a program Lead-Free Control Plan managing reliability, mixed SnPb/SAC assembly, identification, and rework risks of Pb-free solders and finishes.',
      publisher: 'SAE International',
      kind: 'Aerospace performance standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Rev B · Paired with GEIA-HB-0005-1 and GEIA-HB-0005-2A',
      keywords: 'lead-free LFCP Pb-free solder SAC SnPb reliability aerospace defense control plan',
      url: 'https://www.sae.org/standards/geiastd0005_1b-standard-developing-a-lead-free-control-plan-manage-risks-lead-free-solders-finishes-aerospace-defense-high-performance-soldered-electronic-products'
    },
    {
      number: 'SAE GEIA-STD-0005-2',
      title: 'Standard for Mitigating the Effects of Tin Whiskers in Aerospace and High-Performance Electronic Systems',
      summary: 'Defines Control Levels (1 through 3) and mitigation strategies (hot-solder dip, SnPb re-finish, conformal coat, alloy selection) to prevent pure-tin whisker short circuits.',
      publisher: 'SAE International',
      kind: 'Aerospace standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Rev A · Verify current status on SAE Standards',
      keywords: 'tin whisker pure tin mitigation hot solder dip conformal coating lead-free short circuit',
      url: 'https://www.sae.org/standards'
    },
    {
      number: 'SAE GEIA-STD-0002-1',
      title: 'Qualified Manufacturers List / Electronic Components Management Plan (ECMP) for Aerospace & Defense (cf. IEC TS 62239-1)',
      summary: 'Framework for managing COTS and plastic-encapsulated microcircuits (PEMs) via a documented Electronic Components Management Plan covering uprating, derating, and obsolescence.',
      publisher: 'SAE International / IEC',
      kind: 'Aerospace parts management standard',
      category: 'Aerospace & Counterfeit',
      revision: 'Check SAE & IEC for current edition (IEC TS 62239-1)',
      keywords: 'ECMP COTS PEMs electronic components management plan uprating derating obsolescence avionics',
      url: 'https://www.sae.org/standards'
    },

    /* ---------- Avionics Environmental & Certification Assurance (#3) ---------- */
    {
      number: 'RTCA DO-160G',
      title: 'Environmental Conditions and Test Procedures for Airborne Equipment (EUROCAE ED-14G)',
      summary: 'Civil and dual-use avionics environmental qualification standard covering temperature/altitude, vibration, shock, power input, voltage spikes, EMI, HIRF, and lightning.',
      publisher: 'RTCA / EUROCAE',
      kind: 'Avionics environmental standard',
      category: 'Avionics & Certification',
      revision: 'Rev G (with Change 1) · Verify current edition at RTCA',
      keywords: 'avionics airborne environmental vibration altitude lightning HIRF EMI power input ED-14G FAA TSO',
      url: 'https://www.rtca.org/do-160/'
    },
    {
      number: 'RTCA DO-254',
      title: 'Design Assurance Guidance for Airborne Electronic Hardware (EUROCAE ED-80)',
      summary: 'Defines Design Assurance Levels (DAL A–E) and lifecycle verification for complex airborne electronic hardware including FPGAs, ASICs, PLDs, and COTS boards.',
      publisher: 'RTCA / EUROCAE',
      kind: 'Avionics hardware assurance standard',
      category: 'Avionics & Certification',
      revision: 'Current baseline (update in progress per RTCA) · Check RTCA',
      keywords: 'DO-254 ED-80 airborne electronic hardware FPGA ASIC PLD DAL certification FAA EASA',
      url: 'https://www.rtca.org/path-to-certification/'
    },
    {
      number: 'RTCA DO-178C',
      title: 'Software Considerations in Airborne Systems and Equipment Certification (EUROCAE ED-12C)',
      summary: 'Primary civil aviation software certification standard (DAL A–E) paired with DO-254 for embedded avionics firmware, MC/DC structural coverage, and requirements traceability.',
      publisher: 'RTCA / EUROCAE',
      kind: 'Avionics software assurance standard',
      category: 'Avionics & Certification',
      revision: 'Rev C · Check RTCA for supplements (DO-330/331/332/333)',
      keywords: 'DO-178C ED-12C airborne software certification DAL MC/DC traceability embedded avionics',
      url: 'https://www.rtca.org/do-178/'
    },
    {
      number: 'RTCA DO-330',
      title: 'Software Tool Qualification Considerations (EUROCAE ED-215)',
      summary: 'Establishes Tool Qualification Levels (TQL-1 through TQL-5) when automated synthesis, verification, test, or code-generation tools are used in DO-178C / DO-254 workflows.',
      publisher: 'RTCA / EUROCAE',
      kind: 'Avionics tool qualification standard',
      category: 'Avionics & Certification',
      revision: 'Current standard · Check RTCA',
      keywords: 'DO-330 ED-215 tool qualification TQL verification compiler simulation DO-178C DO-254',
      url: 'https://www.rtca.org/standards/'
    },
    {
      number: 'RTCA DO-326A / DO-356A',
      title: 'Airworthiness Security Process Specification & Security Methods (EUROCAE ED-202A / ED-203A)',
      summary: 'Defines airborne cybersecurity risk assessment, security assurance levels (SAL), and verification methods for connected aircraft systems and avionics.',
      publisher: 'RTCA / EUROCAE',
      kind: 'Avionics cybersecurity standards',
      category: 'Avionics & Certification',
      revision: 'Rev A · Check RTCA for current editions',
      keywords: 'DO-326A DO-356A ED-202A ED-203A airworthiness cybersecurity avionics security assurance',
      url: 'https://www.rtca.org/path-to-certification/'
    },
    {
      number: 'SAE ARP4754B',
      title: 'Guidelines for Development of Civil Aircraft and Systems (EUROCAE ED-79B)',
      summary: 'System-level development assurance parent to DO-254 and DO-178C, governing requirements validation, architecture allocation, and FDAL/IDAL assignment for aircraft systems.',
      publisher: 'SAE International / EUROCAE',
      kind: 'Aerospace recommended practice',
      category: 'Avionics & Certification',
      revision: 'Rev B (Dec 2023) · Current standard',
      keywords: 'ARP4754B ED-79B civil aircraft systems development assurance FDAL IDAL certification 25.1309',
      url: 'https://www.sae.org/standards/arp4754b-guidelines-development-civil-aircraft-systems'
    },
    {
      number: 'SAE ARP4761A',
      title: 'Guidelines for Conducting the Safety Assessment Process on Civil Aircraft, Systems, and Equipment (EUROCAE ED-135)',
      summary: 'Defines aircraft/system safety assessment methods—FHA, PSSA, SSA, FTA, FMEA/FMES, and Common Cause Analysis (ZSA, PRA, CMA)—to show compliance with 14 CFR / CS 25.1309.',
      publisher: 'SAE International / EUROCAE',
      kind: 'Aerospace recommended practice',
      category: 'Avionics & Certification',
      revision: 'Rev A (Dec 2023) · Current standard',
      keywords: 'ARP4761A ED-135 safety assessment FHA PSSA SSA FTA FMEA CCA ZSA PRA CMA 25.1309',
      url: 'https://www.sae.org/standards/arp4761a-guidelines-conducting-safety-assessment-process-civil-aircraft-systems-equipment'
    },

    /* ---------- Spaceflight Parts & European Space Standards (#4) ---------- */
    {
      number: 'NASA NEPP',
      title: 'Electronic Parts and Packaging Program',
      summary: 'NASA technical publications and guidance on EEE-part reliability, testing, failure mechanisms, radiation, and supply-chain quality.',
      publisher: 'NASA',
      kind: 'Technical reference program',
      category: 'NASA & space',
      revision: 'Publication collection · Check NEPP for current material',
      keywords: 'EEE electronic components reliability parts packaging radiation failure analysis',
      url: 'https://nepp.nasa.gov/'
    },
    {
      number: 'NASA EEE-INST-002',
      title: 'Instructions for EEE Parts Selection, Screening, Qualification, and Derating',
      summary: 'Widely cited NASA GSFC spaceflight parts baseline defining Mission Levels 1, 2, and 3 screening tables, DPA, radiation criteria, and component derating rules (includes Stress Derating Workbook).',
      publisher: 'NASA Goddard Space Flight Center (NEPP)',
      kind: 'Spaceflight parts instruction',
      category: 'NASA & space',
      revision: 'Includes Addendum 1 · Check NEPP page for latest release & workbook',
      keywords: 'EEE-INST-002 GSFC Level 1 Level 2 Level 3 screening qualification derating spaceflight parts',
      url: 'https://nepp.nasa.gov/pages/EEE-INST-002.cfm'
    },
    {
      number: 'NASA NPSL',
      title: 'NASA Parts Selection List (NEPAG Recommended Flight EEE Parts)',
      summary: 'Curated NASA EEE Parts Assurance Group (NEPAG) listing of recommended flight-qualified EEE part families and preferred procurement specifications.',
      publisher: 'NASA NEPP / NEPAG',
      kind: 'Preferred parts list',
      category: 'NASA & space',
      revision: 'Live NEPP reference list',
      keywords: 'NPSL NEPAG preferred parts list spaceflight EEE microcircuits passives selection',
      url: 'https://nepp.nasa.gov/npsl/'
    },
    {
      number: 'ECSS-Q-ST-60C Rev.4',
      title: 'Space Product Assurance — Electrical, Electronic and Electromechanical (EEE) Components',
      summary: 'European Space Agency / ECSS baseline for flight EEE component selection, procurement, screening, radiation, and lot acceptance (European counterpart to NASA-STD-8739.10 & MIL-PRF-38535).',
      publisher: 'ECSS (European Cooperation for Space Standardization)',
      kind: 'European space standard',
      category: 'NASA & space',
      revision: 'Rev.4 (Apr 2025) · Current ECSS standard',
      keywords: 'ECSS ESA European space EEE components procurement screening qualification lot acceptance',
      url: 'https://ecss.nl/standard/ecss-q-st-60c-rev-4-electrical-electronic-and-electromechanical-eee-components-30-april-2025/'
    },
    {
      number: 'ECSS-Q-ST-60-13C Rev.2',
      title: 'Space Product Assurance — Commercial (COTS) Electrical, Electronic and Electromechanical Components',
      summary: 'Defines tailoring, upscreening, evaluation testing, and risk mitigation for using commercial / automotive-grade COTS EEE parts in ESA and NewSpace missions.',
      publisher: 'ECSS (European Cooperation for Space Standardization)',
      kind: 'European space standard',
      category: 'NASA & space',
      revision: 'Rev.2 (Apr 2025) · Current ECSS standard',
      keywords: 'ECSS COTS commercial EEE components NewSpace upscreening AEC-Q spaceflight',
      url: 'https://ecss.nl/standard/ecss-q-st-60-13c-rev-2-commercial-electrical-electronic-and-electromechanical-eee-components-30-april-2025/'
    },
    {
      number: 'ECSS-Q-ST-60-03C / ECSS-E-ST-20-40C',
      title: 'Space ASIC, FPGA and IP Core Product Assurance & Engineering (Supersedes ECSS-Q-ST-60-02C)',
      summary: 'Paired ECSS product-assurance and engineering standards governing spaceflight ASIC, FPGA, and IP-core design, verification, and radiation mitigation (with ECSS-E-HB-20-40A handbook).',
      publisher: 'ECSS (European Cooperation for Space Standardization)',
      kind: 'European space standards',
      category: 'NASA & space',
      revision: 'Oct 2023 · Supersedes ECSS-Q-ST-60-02C',
      keywords: 'ECSS ASIC FPGA IP core spaceflight product assurance radiation mitigation ECSS-Q-ST-60-02C',
      url: 'https://ecss.nl/list-of-published-ecss-standards-long/'
    },
    {
      number: 'ECSS-Q-ST-70-60C Rev.1',
      title: 'Space Product Assurance — Qualification and Procurement of Printed Circuit Boards',
      summary: 'European spaceflight PCB qualification, microsection acceptance, and manufacturer approval standard for rigid, flex, rigid-flex, HDI, and RF boards (ESA counterpart to IPC-6012ES / MIL-PRF-31032).',
      publisher: 'ECSS (European Cooperation for Space Standardization)',
      kind: 'European space PCB standard',
      category: 'NASA & space',
      revision: 'Rev.1 (Apr 2025, adds HDI PCB updates) · Current ECSS standard',
      keywords: 'ECSS PCB printed circuit board qualification procurement HDI rigid flex microsection space',
      url: 'https://ecss.nl/standard/ecss-q-st-70-60c-rev-1-qualification-and-procurement-of-printed-circuit-boards-30-april-2025/'
    },
    {
      number: 'ECSS-Q-ST-70-12C Rev.1',
      title: 'Space Product Assurance — Design Rules for Printed Circuit Boards',
      summary: 'Companion to ECSS-Q-ST-70-60C specifying trace spacing, annular rings, thermal relief, via structures, and HDI layout rules for spaceflight PCBs.',
      publisher: 'ECSS (European Cooperation for Space Standardization)',
      kind: 'European space PCB design standard',
      category: 'NASA & space',
      revision: 'Rev.1 (Apr 2025) · Current ECSS standard',
      keywords: 'ECSS PCB design rules layout spacing annular ring via HDI spaceflight',
      url: 'https://ecss.nl/standard/ecss-q-st-70-12c-rev-1-design-rules-for-printed-circuit-boards-30-april-2025/'
    },
    {
      number: 'ECSS-Q-ST-70-61C',
      title: 'Space Product Assurance — High-Reliability Assembly for Surface-Mount and Through-Hole Connections',
      summary: 'Unified ESA/ECSS spaceflight soldering and electronic assembly workmanship standard (complementing ECSS-Q-ST-70-08C manual soldering and ECSS-Q-ST-70-38C SMT; counterpart to J-STD-001 Space).',
      publisher: 'ECSS (European Cooperation for Space Standardization)',
      kind: 'European space assembly standard',
      category: 'NASA & space',
      revision: 'Apr 2022 · Check ECSS for latest assembly updates (also 70-08C / 70-38C)',
      keywords: 'ECSS soldering assembly SMT through-hole workmanship ECSS-Q-ST-70-08C ECSS-Q-ST-70-38C space',
      url: 'https://ecss.nl/standard/ecss-q-st-70-61c-high-reliability-assembly-for-surface-mount-and-through-hole-connections-8-april-2022/'
    },
    {
      number: 'ESA ESCC Specifications (ESCIES)',
      title: 'European Space Components Coordination Specifications, QPL & QML',
      summary: 'Public European Space Agency library of ESCC Basic, Generic, and Detail specifications plus Qualified Parts/Manufacturers Lists (European counterpart to DLA SMDs and QML).',
      publisher: 'ESA / ESCC (ESCIES)',
      kind: 'Official space components catalog',
      category: 'NASA & space',
      revision: 'Live ESA/ESCC repository',
      keywords: 'ESA ESCC ESCIES European space components QPL QML EPPL specifications detail generic',
      url: 'https://escies.org/specfamily/view'
    },

    /* ---------- Automotive Component Qualification, Safety & Loads (#5) ---------- */
    {
      number: 'AEC-Q100',
      title: 'Failure Mechanism Based Stress Test Qualification for Integrated Circuits',
      summary: 'Automotive IC qualification standard organized around stress tests, Grade 0–3 temperature ranges (-40 to +150 °C), and 77-part × 3-lot validation.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification standard',
      category: 'Automotive',
      revision: 'Rev J1 (Mar 2026) · Verify latest base & sub-documents at AEC',
      keywords: 'automotive semiconductor integrated circuit IC qualification stress testing Grade 0 Grade 1',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q101',
      title: 'Failure Mechanism Based Stress Test Qualification for Discrete Semiconductors',
      summary: 'Automotive qualification standard for discrete diodes, transistors, MOSFETs, and IGBTs (-40 to +125 °C minimum; defers to AEC-Q006 for Cu wire).',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification standard',
      category: 'Automotive',
      revision: 'Rev E · Verify latest base & sub-documents at AEC',
      keywords: 'automotive semiconductor discrete diode MOSFET IGBT transistor qualification stress testing',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q102',
      title: 'Failure Mechanism Based Stress Test Qualification for Discrete Optoelectronic Semiconductors',
      summary: 'Automotive qualification standard for LEDs, laser diodes, photodiodes, optical couplers, and Optoelectronic Multichip Modules (sub-docs include Dew Test, Board Flex, and Q102-003 OE-MCMs).',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification standard',
      category: 'Automotive',
      revision: 'Rev A · Verify latest base & sub-documents at AEC',
      keywords: 'automotive optoelectronic LED LiDAR laser photodiode optocoupler OE-MCM dew test',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q103',
      title: 'Failure Mechanism Based Stress Test Qualification for Sensors (MEMS Pressure & Microphones)',
      summary: 'Automotive sensor qualification family covering MEMS pressure sensors (AEC-Q103-002 Rev A) and MEMS microphones (AEC-Q103-003).',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification standard',
      category: 'Automotive',
      revision: 'Q103-002 Rev A / Q103-003 · Verify latest sensor documents at AEC',
      keywords: 'automotive sensor MEMS pressure sensor microphone qualification AEC-Q103-002 AEC-Q103-003',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q104',
      title: 'Failure Mechanism Based Stress Test Qualification for Multichip Modules (MCM)',
      summary: 'Automotive qualification standard for multi-die / system-in-package (SiP) and multichip modules integrating ICs, passives, and substrates.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification standard',
      category: 'Automotive',
      revision: 'Rev A (Nov 2025) · Verify latest status at AEC',
      keywords: 'automotive multichip module MCM SiP heterogeneous package qualification',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q200',
      title: 'Stress Test Qualification for Passive Components',
      summary: 'Automotive qualification standard for MLCCs, resistors, inductors, crystals, fuses, varistors, and board-flex / terminal-strength reliability.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification standard',
      category: 'Automotive',
      revision: 'Rev E · Verify latest base & sub-documents at AEC',
      keywords: 'automotive passive capacitor MLCC resistor inductor crystal fuse qualification stress testing',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q001 / Q002 / Q003',
      title: 'Part Average Testing (PAT), Statistical Yield Analysis & Electrical Characterization Guidelines',
      summary: 'Core AEC statistical screening methods (Q001 Rev D PAT outlier removal, Q002 Rev B SYL/SBL abnormal-lot detection, Q003 Rev A electrical characterization).',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Quality & screening guidelines',
      category: 'Automotive',
      revision: 'Q001 Rev D · Q002 Rev B · Q003 Rev A',
      keywords: 'PAT part average testing outlier screening statistical yield SYL SBL characterization',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q004',
      title: 'Automotive Zero Defects Framework',
      summary: 'Defines industry best-practice processes, design-for-reliability, and manufacturing controls to drive automotive semiconductor supply chains toward zero field defects.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Zero-defects guideline',
      category: 'Automotive',
      revision: 'Initial release (with Q004-001 Casebook) · Check AEC',
      keywords: 'zero defects automotive semiconductor quality framework Q004-001',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q006',
      title: 'Qualification Requirements for Components Using Copper (Cu) Wire Interconnections',
      summary: 'Mandatory additional stress-test, corrosion, and bond-integrity requirements for AEC-Q100 and AEC-Q101 parts built with copper wire bonds.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Interconnect qualification standard',
      category: 'Automotive',
      revision: 'Rev B (Jun 2025) · Applies on top of Q100/Q101',
      keywords: 'copper wire bond Cu wire interconnect corrosion HAST TC qualification Q100 Q101',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q007',
      title: 'Failure Mechanism Based Testing Guidelines for Components Mounted to a Printed Board (BLR)',
      summary: 'Board-level reliability (BLR) testing guidelines and temperature cycling method (Q007-001) evaluating solder-joint fatigue of automotive components mounted on PCBs.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Board-level reliability guideline',
      category: 'Automotive',
      revision: 'Initial release (Mar 2024) · Includes Q007-001 & Q007-002',
      keywords: 'BLR board level reliability mounted printed board solder joint fatigue temperature cycling',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'ISO 26262:2018',
      title: 'Road Vehicles — Functional Safety (Parts 1–12)',
      summary: 'Automotive functional safety standard covering ASIL A–D hazard classification, hardware architectural metrics (SPFM, LFM, PMHF), FMEDA, and semiconductor SEooC guidelines (Part 11).',
      publisher: 'ISO',
      kind: 'Functional safety standard',
      category: 'Automotive',
      revision: '2nd edition (2018; 3rd edition in development) · Verify on ISO',
      keywords: 'functional safety ASIL SPFM LFM PMHF FMEDA SEooC road vehicles semiconductor Part 11',
      url: 'https://www.iso.org/standard/68383.html'
    },
    {
      number: 'ISO 21448:2022',
      title: 'Road Vehicles — Safety of the Intended Functionality (SOTIF)',
      summary: 'Companion to ISO 26262 addressing hazards from sensor/algorithm performance limitations and foreseeable misuse in ADAS and automated driving even without hardware faults.',
      publisher: 'ISO',
      kind: 'Automotive safety standard',
      category: 'Automotive',
      revision: '2022 edition · Verify current status on ISO',
      keywords: 'SOTIF safety intended functionality ADAS autonomous perception triggering conditions ODD',
      url: 'https://www.iso.org/search.html?q=ISO%2021448'
    },
    {
      number: 'ISO/SAE 21434:2021',
      title: 'Road Vehicles — Cybersecurity Engineering',
      summary: 'Defines Threat Analysis and Risk Assessment (TARA), cybersecurity management systems (CSMS), secure hardware/firmware development, and UN R155 alignment for connected vehicles.',
      publisher: 'ISO / SAE International',
      kind: 'Automotive cybersecurity standard',
      category: 'Automotive',
      revision: '2021 edition · Current standard',
      keywords: 'automotive cybersecurity TARA CSMS UN R155 ECU secure boot HSM threat analysis',
      url: 'https://www.sae.org/standards/isosae21434-road-vehicles-cybersecurity-engineering'
    },
    {
      number: 'ISO 16750',
      title: 'Road Vehicles — Environmental Conditions and Testing for Electrical and Electronic Equipment (Parts 1–5)',
      summary: 'Vehicle-level ECU environmental test suite (Part 2 electrical loads: jump start, cranking, load dump, micro-interruptions; Part 3 mechanical; Part 4 climatic; Part 5 chemical; cf. LV 124 / VW 80000).',
      publisher: 'ISO',
      kind: 'Automotive environmental standard',
      category: 'Automotive',
      revision: 'Multi-part series (Part 2: 2023) · Check ISO for each part',
      keywords: 'ISO 16750 LV 124 VW 80000 load dump cranking jump start ECU environmental vibration thermal chemical',
      url: 'https://www.iso.org/standard/76119.html'
    },
    {
      number: 'ISO 7637',
      title: 'Road Vehicles — Electrical Disturbances from Conduction and Coupling',
      summary: 'Companion to ISO 16750 specifying fast conducted transient pulse immunity (Pulses 1, 2a, 2b, 3a, 3b) and capacitive/inductive coupling tests on 12 V and 24 V vehicle supply and signal lines.',
      publisher: 'ISO',
      kind: 'Automotive EMC / transient standard',
      category: 'Automotive',
      revision: 'Parts 1–3 · Check ISO for current part editions',
      keywords: 'ISO 7637 conducted transients pulse 1 2a 2b 3a 3b 12V 24V EMC immunity coupling',
      url: 'https://www.iso.org/search.html?q=ISO%207637'
    },
    {
      number: 'IATF 16949:2016',
      title: 'Automotive Quality Management System Requirements',
      summary: 'Automotive-sector quality management system requirements used with applicable customer-specific requirements.',
      publisher: 'International Automotive Task Force (IATF)',
      kind: 'Quality management standard',
      category: 'Automotive',
      revision: '2016 edition · Check IATF for current rules and access',
      keywords: 'automotive quality QMS production service parts',
      url: 'https://www.iatfglobaloversight.org/iatf-169492016/'
    },
    {
      number: 'AIAG Core Tools',
      title: 'APQP, PPAP, FMEA, MSA, SPC, and CQI manuals',
      summary: 'Automotive quality planning, production approval, risk analysis, measurement, process control, and special-process references.',
      publisher: 'Automotive Industry Action Group (AIAG)',
      kind: 'Licensed manuals and guidance',
      category: 'Automotive',
      revision: 'Manual editions and access terms vary',
      keywords: 'automotive APQP PPAP FMEA MSA SPC CQI quality core tools',
      url: 'https://www.aiag.org/training-and-resources/manuals'
    },

    /* ---------- ESD & Workmanship ---------- */
    {
      number: 'ANSI/ESD S20.20-2021',
      title: 'ESD Control Program Standard',
      summary: 'Requirements and guidance for establishing, implementing, and maintaining an electrostatic discharge control program.',
      publisher: 'EOS/ESD Association, Inc. (ESDA)',
      kind: 'Industry standard',
      category: 'ESD & workmanship',
      revision: '2021 edition reference · Verify current edition and access at ESDA',
      keywords: 'electrostatic discharge ESD control program ANSI standard',
      url: 'https://www.esda.org/standards/'
    },
    {
      number: 'ESDA Standards & Technical Reports',
      title: 'ESD standards, technical reports, and adoption information',
      summary: 'Publisher index for ESD control, device testing, process assessment, and standards adoption information.',
      publisher: 'EOS/ESD Association, Inc. (ESDA)',
      kind: 'Standards catalog',
      category: 'ESD & workmanship',
      revision: 'Catalog; check ESDA for latest status',
      keywords: 'ESD HBM CDM system-level testing standards technical reports',
      url: 'https://www.esda.org/standards/'
    },

    /* ---------- Texas Instruments Application Notes & Design Guides ---------- */
    {
      number: 'SLYT532J',
      title: 'TI Space Products Guide (MIL-PRF-38535 QML-V/QML-P, RHA, & -SEP)',
      summary: 'Comprehensive guide to Texas Instruments space-grade and radiation-hardened assured (RHA) QML-V, QML-P, and -SEP plastic products, radiation performance, and screening.',
      publisher: 'Texas Instruments',
      kind: 'Application / selection guide',
      category: 'Texas Instruments App Notes',
      revision: 'SLYT532J · Verify latest revision on TI.com',
      keywords: 'TI space products QML-V QML-P MIL-PRF-38535 RHA radiation hardened SEP TID SEE',
      url: 'https://www.ti.com/lit/sg/slyt532j/slyt532j.pdf'
    },
    {
      number: 'SGZT006',
      title: 'TI Space Products Selection & Reference Guide',
      summary: 'Reference guide for TI aerospace and defense space-qualified ICs, including rad-hard power, signal chain, clocking, and MIL-PRF-38535 / QML screening options.',
      publisher: 'Texas Instruments',
      kind: 'Selection guide',
      category: 'Texas Instruments App Notes',
      revision: 'SGZT006 · Verify latest revision on TI.com',
      keywords: 'TI space selection guide QML-V QML-P aerospace defense radiation RHA',
      url: 'https://www.ti.com/lit/pdf/sgzt006'
    },
    {
      number: 'SLYT639',
      title: 'Ceramic or Electrolytic Output Capacitors in DC/DC Converters (DC Bias & ESR)',
      summary: 'Analyzes ceramic MLCC vs. electrolytic output capacitor selection for DC/DC converters, covering DC bias capacitance derating, ESR, ripple, and transient response.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLYT639 · Verify latest revision on TI.com',
      keywords: 'MLCC ceramic electrolytic capacitor DC bias derating ESR ripple DC/DC converter',
      url: 'https://www.ti.com/lit/an/slyt639/slyt639.pdf'
    },
    {
      number: 'SLYT675',
      title: 'MLCC Input Capacitor Selection & DC-Bias Derating in Buck Converters',
      summary: 'Covers input MLCC sizing, voltage rating, dielectric temperature/DC-bias capacitance loss, and RMS ripple current considerations in step-down buck regulators.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLYT675 · Verify latest revision on TI.com',
      keywords: 'MLCC input capacitor DC-bias derating X7R X5R buck converter RMS ripple',
      url: 'https://www.ti.com/lit/an/slyt675/slyt675.pdf'
    },
    {
      number: 'SLTA055',
      title: 'Input and Output Capacitor Selection (ESR, ESL & Self-Resonant Frequency)',
      summary: 'Details input and output decoupling/bulk capacitor selection, including ESR, ESL, self-resonant frequency (SRF), and impedance across frequency.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLTA055 · Verify latest revision on TI.com',
      keywords: 'capacitor selection ESR ESL SRF self-resonant frequency decoupling MLCC',
      url: 'https://www.ti.com/lit/pdf/slta055'
    },
    {
      number: 'SPRA953',
      title: 'Semiconductor and IC Package Thermal Metrics (θJA, θJC, ΨJT)',
      summary: 'Foundational TI application report explaining JEDEC thermal metrics (θJA, θJC, θJB, ΨJT, ΨJB), measurement conditions, and proper junction temperature estimation.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SPRA953 · Verify latest revision on TI.com',
      keywords: 'thermal metrics thetaJA thetaJC psiJT junction temperature JEDEC JESD51',
      url: 'https://www.ti.com/lit/pdf/spra953'
    },
    {
      number: 'SLUA844',
      title: 'How to Properly Evaluate Junction Temperature with Thermal Metrics',
      summary: 'Practical guide on avoiding common θJA misuse and applying ΨJT, θJCtop, and board-level thermal measurements to accurately calculate IC junction temperature.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLUA844 · Verify latest revision on TI.com',
      keywords: 'junction temperature Tj thermal metrics psiJT thetaJA thermal characterization',
      url: 'https://www.ti.com/lit/pdf/slua844'
    },
    {
      number: 'SNVA183C',
      title: 'AN-1520: Guide to Board Layout for Best Thermal Resistance (θJA)',
      summary: 'PCB layout guidelines for minimizing θJA using thermal vias, copper pours, plane thickness, and exposed pad soldering on QFN, HTSSOP, and power packages.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SNVA183C · Verify latest revision on TI.com',
      keywords: 'AN-1520 board layout thermal resistance thetaJA thermal vias copper pour',
      url: 'https://www.ti.com/lit/an/snva183c/snva183c.pdf'
    },
    {
      number: 'SLRR012',
      title: 'Thermal Reference Sheet (θJA,effective vs. θJC,top)',
      summary: 'Concise reference comparing effective board-level θJA with θJC,top and explaining how PCB copper area and airflow affect real-world thermal performance.',
      publisher: 'Texas Instruments',
      kind: 'Reference sheet',
      category: 'Texas Instruments App Notes',
      revision: 'SLRR012 · Verify latest revision on TI.com',
      keywords: 'thermal reference sheet thetaJA effective thetaJC top PCB copper airflow',
      url: 'https://www.ti.com/lit/pdf/slrr012'
    },
    {
      number: 'SSZB130',
      title: 'System-Level ESD Protection Guide (IEC 61000-4-2 vs. HBM & CDM)',
      summary: 'Comprehensive TI guide contrasting component-level HBM/CDM ESD ratings with system-level IEC 61000-4-2 stress, TVS diode selection, and clamping behavior.',
      publisher: 'Texas Instruments',
      kind: 'Design guide',
      category: 'Texas Instruments App Notes',
      revision: 'SSZB130 · Verify latest revision on TI.com',
      keywords: 'ESD protection IEC 61000-4-2 HBM CDM TVS diode clamping system-level',
      url: 'https://www.ti.com/lit/sszb130'
    },
    {
      number: 'SLYT492',
      title: 'Design Considerations for System-Level ESD Circuit Protection',
      summary: 'Covers PCB trace inductance, TVS placement, dynamic resistance, and IEC 61000-4-2 / ISO 10605 protection strategies for robust system-level ESD immunity.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLYT492 · Verify latest revision on TI.com',
      keywords: 'system-level ESD TVS placement trace inductance dynamic resistance IEC 61000-4-2',
      url: 'https://www.ti.com/lit/pdf/slyt492'
    },
    {
      number: 'SLVAFR3',
      title: 'Data Line ESD Protection: TVS Diodes or Chip Varistors?',
      summary: 'Compares silicon TVS diodes against multilayer chip varistors for high-speed data lines, focusing on clamping voltage, capacitance, and degradation over strikes.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLVAFR3 · Verify latest revision on TI.com',
      keywords: 'data line ESD TVS diode chip varistor clamping capacitance high-speed',
      url: 'https://www.ti.com/lit/pdf/slvafr3'
    },
    {
      number: 'SPRABY3',
      title: 'Calculating FIT for a Mission Profile (HTOL, Arrhenius & χ² Confidence)',
      summary: 'Explains how to convert High Temperature Operating Life (HTOL) test data into Failure In Time (FIT) and MTBF using Arrhenius acceleration and chi-squared confidence.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SPRABY3 · Verify latest revision on TI.com',
      keywords: 'FIT mission profile HTOL Arrhenius chi-squared confidence MTBF reliability',
      url: 'https://www.ti.com/lit/pdf/spraby3'
    },
    {
      number: 'SBFA011',
      title: 'MTTF, Failrate, Reliability, and Life Testing',
      summary: 'Covers reliability fundamentals, bathtub curve phases, MTTF, failure rate units (FIT), activation energy, and accelerated life testing methodology.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SBFA011 · Verify latest revision on TI.com',
      keywords: 'MTTF failrate FIT reliability life testing bathtub curve activation energy',
      url: 'https://www.ti.com/lit/pdf/sbfa011'
    },
    {
      number: 'SNAA391',
      title: 'High-Reliability BAW Oscillator MTBF & FIT Rate Calculations',
      summary: 'Demonstrates MTBF and FIT rate calculations for high-reliability Bulk Acoustic Wave (BAW) oscillators across mission temperature profiles and confidence bounds.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SNAA391 · Verify latest revision on TI.com',
      keywords: 'BAW oscillator MTBF FIT rate high-reliability Arrhenius mission profile',
      url: 'https://www.ti.com/lit/SNAA391'
    },
    {
      number: 'SPRAAR7',
      title: 'High-Speed Interface Layout Guidelines (Impedance, Decoupling & EMI/ESD)',
      summary: 'Detailed PCB routing rules for differential pairs, controlled impedance, via transitions, reference planes, decoupling, and EMI/ESD mitigation on high-speed interfaces.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SPRAAR7 · Verify latest revision on TI.com',
      keywords: 'high-speed PCB layout differential pairs controlled impedance EMI ESD decoupling',
      url: 'https://www.ti.com/lit/pdf/spraar7'
    },
    {
      number: 'SZZA009',
      title: 'PCB Design Guidelines for Reduced EMI',
      summary: 'Design rules for minimizing radiated and conducted EMI via stackup planning, ground plane continuity, clock routing, and power-bus decoupling.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SZZA009 · Verify latest revision on TI.com',
      keywords: 'PCB design guidelines EMI EMC stackup ground plane decoupling',
      url: 'https://www.ti.com/lit/pdf/szza009'
    },
    {
      number: 'SLYP173',
      title: 'High Speed PCB Layout Techniques (Return Paths & Loop Area)',
      summary: 'Focuses on current return paths, minimizing high-di/dt loop area, crosstalk reduction, and ground plane splits in high-speed mixed-signal and power PCBs.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLYP173 · Verify latest revision on TI.com',
      keywords: 'high speed PCB layout return path loop area crosstalk ground plane',
      url: 'https://www.ti.com/lit/ml/slyp173/slyp173.pdf'
    },
    {
      number: 'SNVA020',
      title: 'AN-1148 Linear Regulators: Theory of Operation and Compensation',
      summary: 'Explains NPN, LDO, and quasi-LDO regulator topologies, pass-transistor loop stability, and output capacitor ESR zero compensation.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SNVA020 · Verify latest revision on TI.com',
      keywords: 'AN-1148 LDO linear regulator compensation ESR stability loop',
      url: 'https://www.ti.com/lit/pdf/snva020'
    },
    {
      number: 'SNVA021',
      title: 'AN-1149 Layout Guidelines for Switching Power Supplies',
      summary: 'Practical PCB layout rules for buck/boost switching regulators, minimizing high-di/dt loops, ground plane splits, and switching node ringing.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SNVA021 · Verify latest revision on TI.com',
      keywords: 'AN-1149 switching power supply PCB layout buck boost di/dt EMI',
      url: 'https://www.ti.com/lit/pdf/snva021'
    },
    {
      number: 'SNOA826',
      title: "A User's Guide to Compensating Low-Dropout Regulators",
      summary: 'Detailed frequency-domain guide to LDO phase margin, output capacitor ESR tunnels, and preventing oscillation with ceramic MLCC outputs.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SNOA826 · Verify latest revision on TI.com',
      keywords: 'LDO compensation ESR tunnel phase margin MLCC stability',
      url: 'https://www.ti.com/lit/pdf/snoa826'
    },
    {
      number: 'SLYT614',
      title: 'Five Steps to a Great PCB Layout for a Step-Down Converter',
      summary: 'Step-by-step buck converter PCB layout checklist focusing on input capacitor placement, SW node area, feedback routing, and EMI reduction.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLYT614 · Verify latest revision on TI.com',
      keywords: 'step-down buck converter PCB layout SW node input capacitor EMI',
      url: 'https://www.ti.com/lit/pdf/slyt614'
    },
    {
      number: 'SLVAE85',
      title: 'An Empirical Analysis of the Impact of Board Layout on LDO Thermal Performance',
      summary: 'Measured θJA impact across 5 PCB copper-coverage layouts for WSON, TO-252, and SOT-23 packages, showing diminishing returns and thermal pad guidance.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLVAE85 · Verify latest revision on TI.com',
      keywords: 'LDO thermal performance thetaJA copper area PCB layout WSON SOT-23',
      url: 'https://www.ti.com/lit/an/slvae85/slvae85.pdf'
    },
    {
      number: 'SBOA344',
      title: 'Reduce the Risk in Low-Earth Orbit Missions with Space Enhanced Plastic (Tin Whiskers)',
      summary: 'Covers LEO mission risk mitigation for plastic-encapsulated microcircuits (-SEP), prohibiting pure matte Sn to prevent tin whiskers and using Sn63Pb37/NiPdAu.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SBOA344 · Verify latest revision on TI.com',
      keywords: 'LEO space EP SEP tin whiskers matte tin Sn63Pb37 NiPdAu PEM radiation',
      url: 'https://www.ti.com/lit/pdf/sboa344'
    },
    {
      number: 'SLVA894',
      title: 'Use of an LDO as a Load Switch for Space Applications',
      summary: 'Demonstrates operating a radiation-hardened LDO (TPS7H1101A-SP) as a soft-start load switch in spaceflight power distribution.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLVA894 · Verify latest revision on TI.com',
      keywords: 'space load switch rad-hard LDO soft-start inrush current TPS7H1101A-SP',
      url: 'https://www.ti.com/lit/pdf/slva894'
    },
    {
      number: 'SLUA110',
      title: 'Practical Considerations in Current Mode Power Supplies',
      summary: 'Classic Unitrode/TI reference on peak current-mode control, slope compensation, leading-edge blanking, synchronization, and current sharing.',
      publisher: 'Texas Instruments (Unitrode)',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLUA110 · Verify latest revision on TI.com',
      keywords: 'current mode control slope compensation PWM synchronization Unitrode',
      url: 'https://www.ti.com/lit/pdf/slua110'
    },
    {
      number: 'SBOA093A',
      title: 'Handbook of Operational Amplifier Active RC Networks',
      summary: 'Classic Burr-Brown/TI handbook on op-amp active RC filter topologies, Sallen-Key, multiple-feedback, and transfer function synthesis.',
      publisher: 'Texas Instruments (Burr-Brown)',
      kind: 'Application handbook',
      category: 'Texas Instruments App Notes',
      revision: 'SBOA093A · Verify latest revision on TI.com',
      keywords: 'op amp active RC filter Sallen-Key MFB transfer function Burr-Brown',
      url: 'https://www.ti.com/lit/an/sboa093a/sboa093a.pdf'
    },
    {
      number: 'SLOA035',
      title: 'An Introduction to Selecting Amplifiers for Data Converters',
      summary: 'Explains how to match op-amp open-loop gain, bandwidth, noise, and settling time to ADC/DAC dynamic range and sampling requirements.',
      publisher: 'Texas Instruments',
      kind: 'Application note',
      category: 'Texas Instruments App Notes',
      revision: 'SLOA035 · Verify latest revision on TI.com',
      keywords: 'op amp ADC driver Bode plot open-loop gain settling time data converter',
      url: 'https://www.ti.com/lit/pdf/sloa035'
    },

    /* ---------- Multi-Vendor Application Notes (ADI, Vishay, Infineon, ST, Microchip, onsemi, NXP, TDK) ---------- */
    {
      number: 'ADI AN-202',
      title: "An IC Amplifier User's Guide to Decoupling, Grounding, and Making Things Go Right for a Change",
      summary: 'Seminal Analog Devices guide on op-amp power supply decoupling, signal return paths, capacitive-load instability, and ground loop elimination.',
      publisher: 'Analog Devices (ADI)',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN-202 · Verify latest revision on analog.com',
      keywords: 'ADI AN-202 decoupling grounding op-amp stability return path',
      url: 'https://www.analog.com/media/en/technical-documentation/application-notes/AN-202.pdf'
    },
    {
      number: 'ADI AN-280',
      title: 'Mixed Signal Circuit Techniques',
      summary: 'Deep-dive ADI seminar note on Johnson noise, stray PCB capacitance, thermal gradients on resistors, and mixed-signal layout partitioning.',
      publisher: 'Analog Devices (ADI)',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN-280 · Verify latest revision on analog.com',
      keywords: 'ADI AN-280 mixed signal Johnson noise stray capacitance layout',
      url: 'https://www.analog.com/media/en/technical-documentation/application-notes/294542582256114777959693992461771205an280.pdf'
    },
    {
      number: 'ADI AN-1142',
      title: 'Techniques for High Speed ADC PCB Layout',
      summary: 'Covers power distribution system (PDS) target impedance, PCB stackup plane capacitance, decoupling placement, and high-speed ADC routing.',
      publisher: 'Analog Devices (ADI)',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN-1142 · Verify latest revision on analog.com',
      keywords: 'ADI AN-1142 high speed ADC PCB layout PDS impedance decoupling',
      url: 'https://www.analog.com/en/resources/app-notes/an-1142.html'
    },
    {
      number: 'ADI MT-095',
      title: 'EMI, RFI, and Shielding Concepts',
      summary: 'ADI tutorial on common-impedance coupling, cable shield termination, Faraday shields, and PCB stackup strategies for EMI/RFI immunity.',
      publisher: 'Analog Devices (ADI)',
      kind: 'Tutorial',
      category: 'Vendor Application Notes',
      revision: 'MT-095 · Verify latest revision on analog.com',
      keywords: 'ADI MT-095 EMI RFI shielding common impedance ground loop',
      url: 'https://www.analog.com/media/en/training-seminars/tutorials/mt-095.pdf'
    },
    {
      number: 'LTC AN70',
      title: 'A Monolithic Switching Regulator with 100 µV Output Noise (Jim Williams)',
      summary: 'Classic Jim Williams / Linear Technology note on slew-rate-controlled switching transitions to suppress high-frequency harmonic EMI and output ripple.',
      publisher: 'Analog Devices (Linear Technology)',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN70 · Verify latest revision on analog.com',
      keywords: 'Jim Williams AN70 low noise switching regulator EMI harmonic suppression',
      url: 'https://www.analog.com/media/en/technical-documentation/application-notes/an70.pdf'
    },
    {
      number: 'LTC AN101F',
      title: 'Minimizing Switching Regulator Residue in Linear Regulator Outputs (Jim Williams)',
      summary: 'Classic Jim Williams guide on measuring microvolt-level switching ripple, ferrite bead loss characteristics, and post-regulator filtering.',
      publisher: 'Analog Devices (Linear Technology)',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN101F · Verify latest revision on analog.com',
      keywords: 'Jim Williams AN101F LDO post-filter ferrite bead ripple measurement',
      url: 'https://www.analog.com/media/en/technical-documentation/application-notes/an101f.pdf'
    },
    {
      number: 'Vishay 53048',
      title: 'Power Dissipation in High Precision Vishay Sfernice Chip Resistors and Arrays',
      summary: 'Explains why >90% of SMD chip resistor heat conducts into PCB pads, providing thermal resistance Rthjsp tables across FR4, alumina, and AlN.',
      publisher: 'Vishay Sfernice',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'Doc 53048 · Verify latest revision on vishay.com',
      keywords: 'Vishay chip resistor power dissipation thermal model Rthjsp FR4 AlN',
      url: 'https://www.vishay.com/docs/53048/pprachp.pdf'
    },
    {
      number: 'Vishay 50512',
      title: 'SMD Resistor Thermal Analysis',
      summary: 'Thermal resistance network analysis for surface-mount resistors, filled thermal vias, solder-joint temperature limits, and derating curves.',
      publisher: 'Vishay',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'Doc 50512 · Verify latest revision on vishay.com',
      keywords: 'Vishay SMD resistor thermal analysis derating thermal vias solder joint',
      url: 'https://www.vishay.com/docs/50512/smd_resistor_thermal_analysis.pdf'
    },
    {
      number: 'Vishay 50060',
      title: 'Pulse Capabilities for Thick Film Power Resistors',
      summary: 'Step-by-step method for evaluating capacitor-discharge and square-pulse energy, peak pulse voltage, and heatsink thermal resistance on power resistors.',
      publisher: 'Vishay',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'Doc 50060 · Verify latest revision on vishay.com',
      keywords: 'Vishay thick film power resistor pulse energy capacitor discharge thermal',
      url: 'https://www.vishay.com/docs/50060/pulsecapabilities.pdf'
    },
    {
      number: 'Vishay 88490',
      title: 'Transient Voltage Suppressors (TVS) for Automotive Electronic Protection',
      summary: 'Covers TVS standoff, breakdown, and clamping voltages, 10/1000 µs vs. 8/20 µs surge waveforms, load dump, and reverse-polarity protection.',
      publisher: 'Vishay',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'Doc 88490 · Verify latest revision on vishay.com',
      keywords: 'Vishay TVS transient voltage suppressor 10/1000 8/20 automotive surge',
      url: 'https://www.vishay.com/docs/88490/tvs.pdf'
    },
    {
      number: 'Vishay 40256',
      title: 'Low ESR Tantalum Capacitors Make a Difference in Circuit Designs',
      summary: 'Explains how low-ESR solid tantalum capacitors reduce SMPS ripple heating, improve transient response, and maintain volumetric efficiency.',
      publisher: 'Vishay',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'Doc 40256 · Verify latest revision on vishay.com',
      keywords: 'Vishay low ESR tantalum capacitor SMPS ripple current derating',
      url: 'https://www.vishay.com/docs/40256/lowesrtantcapsincircdes.pdf'
    },
    {
      number: 'Infineon SOA',
      title: 'Linear Mode Operation and Safe Operating Diagram of Power MOSFETs',
      summary: 'Explains MOSFET Safe Operating Area (SOA) curves, Spirito thermal instability effect, and derating SOA for non-datasheet Tc and duty cycles.',
      publisher: 'Infineon Technologies',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'Infineon AN · Verify latest revision on infineon.com',
      keywords: 'Infineon MOSFET SOA safe operating area linear mode Spirito thermal instability',
      url: 'https://www.infineon.com/assets/row/public/documents/24/42/infineon-applicationnote-linear-mode-operation-safe-operation-diagram-mosfets-applicationnotes-en.pdf'
    },
    {
      number: 'Infineon Gate Drive',
      title: 'Gate Drive for Power MOSFETs in Switching Applications',
      summary: 'Covers gate resistor sizing, Miller plateau, parasitic turn-on (dV/dt), gate-loop inductance, and switching loss optimization.',
      publisher: 'Infineon Technologies',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'Infineon AN · Verify latest revision on infineon.com',
      keywords: 'Infineon MOSFET gate drive Miller plateau Rg dV/dt switching loss',
      url: 'https://www.infineon.com/assets/row/public/documents/24/42/infineon-gate-drive-for-power-mosfets-in-switchtin-applications-applicationnotes-en.pdf'
    },
    {
      number: 'Infineon Gate PCB',
      title: 'PCB Layout Guidelines for MOSFET Gate Driver',
      summary: 'Practical PCB layout guidelines for high-speed isolated and non-isolated gate drivers, VDD decoupling placement, and Kelvin source returns.',
      publisher: 'Infineon Technologies',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'Infineon AN · Verify latest revision on infineon.com',
      keywords: 'Infineon gate driver PCB layout VDD bypass Kelvin source',
      url: 'https://www.infineon.com/assets/row/public/documents/24/42/infineon-applicationnote-gatedriver-mosfet-pcb-layout-guidelines-for-mosfet-gatedriver-applicationnotes-en.pdf'
    },
    {
      number: 'ST AN1709',
      title: 'EMC Design Guide for STM8, STM32 and Legacy MCUs',
      summary: 'Comprehensive EMC design guide covering EMI/EMS, ESD, EFT burst immunity, oscillator layout, decoupling, and PCB ground plane partitioning.',
      publisher: 'STMicroelectronics',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN1709 · Verify latest revision on st.com',
      keywords: 'STMicroelectronics AN1709 EMC EMI EMS ESD EFT PCB layout',
      url: 'https://www.st.com/resource/en/application_note/an1709-emc-design-guide-for-stm8-stm32-and-legacy-mcus-stmicroelectronics.pdf'
    },
    {
      number: 'ST AN5612',
      title: 'ESD Protection of STM32 MCUs and MPUs (HBM/CDM vs. IEC 61000-4-2)',
      summary: 'Contrasts JEDEC component-level HBM/CDM ESD ratings with system-level IEC 61000-4-2 functional susceptibility and TVS selection.',
      publisher: 'STMicroelectronics',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN5612 · Verify latest revision on st.com',
      keywords: 'STMicroelectronics AN5612 ESD HBM CDM IEC 61000-4-2 TVS MCU',
      url: 'https://www.st.com/resource/en/application_note/an5612-esd-protection-of-stm32-mcus-and-mpus-stmicroelectronics.pdf'
    },
    {
      number: 'ST DM00241971',
      title: 'Thermal Effects and Junction Temperature Evaluation of Power MOSFETs',
      summary: 'Explains Foster/Cauer RC thermal models, transient thermal impedance ZthJC, convection/radiation heat transfer, and Tj estimation.',
      publisher: 'STMicroelectronics',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'DM00241971 · Verify latest revision on st.com',
      keywords: 'STMicroelectronics thermal Foster Cauer ZthJC junction temperature MOSFET',
      url: 'https://www.st.com/resource/en/application_note/dm00241971-thermal-effects-and-junction-temperature-evaluation-of-power-mosfets-stmicroelectronics.pdf'
    },
    {
      number: 'Microchip DOC1740',
      title: 'Crystal Oscillator and PLL Consideration (Load Capacitance & Startup Margin)',
      summary: 'Formulas for computing crystal load capacitance (CL) from PCB stray capacitance, external load caps, ESR, and negative-resistance startup margin.',
      publisher: 'Microchip (Atmel)',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'DOC1740 · Verify latest revision on microchip.com',
      keywords: 'Microchip Atmel crystal oscillator load capacitance CL PLL stray capacitance',
      url: 'https://ww1.microchip.com/downloads/en/Appnotes/DOC1740.PDF'
    },
    {
      number: 'onsemi AND90004',
      title: 'Analysis of Power Dissipation and Thermal Calculation in Gate Drivers',
      summary: 'Breaks down gate-driving loss (Qg*VDD*fsw), external gate resistor power sharing, level-shifter losses, and Tj reduction techniques.',
      publisher: 'onsemi',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AND90004/D · Verify latest revision on onsemi.com',
      keywords: 'onsemi AND90004 gate driver power dissipation thermal Rg',
      url: 'https://www.onsemi.com/pub/collateral/and90004-d.pdf'
    },
    {
      number: 'NXP AN2321',
      title: 'Designing for Board Level Electromagnetic Compatibility',
      summary: 'Board-level EMC design manual covering current return paths, PCB layer stackups, clock routing, decoupling, and connector/TVS filtering.',
      publisher: 'NXP Semiconductors',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN2321 · Verify latest revision on nxp.com',
      keywords: 'NXP AN2321 EMC board level PCB stackup return path TVS filtering',
      url: 'https://www.nxp.com/docs/en/application-note/AN2321.pdf'
    },
    {
      number: 'NXP AN10897',
      title: 'A Guide to Designing for ESD and EMC',
      summary: 'Explains IEC 61000-4-2 ESD pulse spectrum (~300 MHz), critical trace antenna lengths (λ/20), and PCB layout rules for ESD/EMC immunity.',
      publisher: 'NXP Semiconductors',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN10897 · Verify latest revision on nxp.com',
      keywords: 'NXP AN10897 ESD EMC IEC 61000-4-2 trace antenna length PCB',
      url: 'https://www.nxp.com/docs/en/application-note/AN10897.pdf'
    },
    {
      number: 'NXP AN10216',
      title: 'I2C Manual (Bus Specification, Capacitance, Pull-ups & Troubleshooting)',
      summary: 'Definitive NXP/Philips I2C reference covering pull-up resistor sizing, bus capacitance limits, rise-time budgeting, and bus lockup recovery.',
      publisher: 'NXP Semiconductors',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'AN10216-01 · Verify latest revision on nxp.com',
      keywords: 'NXP I2C manual pull-up resistor bus capacitance troubleshooting',
      url: 'https://www.nxp.com/docs/en/application-note/AN10216.pdf'
    },
    {
      number: 'TDK Ferrites AN',
      title: 'Ferrites and Accessories — Application Notes (Core Loss, Hysteresis & Inductors)',
      summary: 'Engineering guide to ferrite core selection, hysteresis loss factor, temperature coefficient αe, and resonant/power inductor design.',
      publisher: 'TDK Electronics (EPCOS)',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'TDK/EPCOS AN · Verify latest revision on tdk-electronics.tdk.com',
      keywords: 'TDK EPCOS ferrite core loss hysteresis inductor design SIFERRIT',
      url: 'https://www.tdk-electronics.tdk.com/download/531596/b68d29f7f71611c71bc5b261eb4d585c/pdf-application.pdf'
    },
    {
      number: 'TDK Ferrite Processing',
      title: 'Ferrites and Accessories — Processing & Winding Notes',
      summary: 'Practical mechanical, bonding, gapping, winding, and thermal shock precautions for ferrite cores in military/industrial magnetics.',
      publisher: 'TDK Electronics (EPCOS)',
      kind: 'Application note',
      category: 'Vendor Application Notes',
      revision: 'TDK/EPCOS Processing · Verify latest revision on tdk-electronics.tdk.com',
      keywords: 'TDK EPCOS ferrite processing winding bonding thermal shock magnetics',
      url: 'https://www.tdk-electronics.tdk.com/download/531538/67fa2f237fae90fab6f31f4a10f42772/pdf-processingnotes.pdf'
    },

    /* ---------- Space & Hi-Rel Vendor Application Notes ---------- */
    {
      number: 'IR AN-999',
      title: "International Rectifier's Total Dose Radiation Hardness Assurance (RHA) Test Program",
      summary: 'Explains MIL-PRF-19500 & MIL-STD-750 TM 1019 Cond. A wafer-lot sampling, bias schemes, and total ionizing dose (TID) disposition for rad-hard MOSFETs.',
      publisher: 'Infineon (IR HiRel)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN-999 · Verify latest revision on infineon.com',
      keywords: 'IR HiRel RHA MIL-PRF-19500 MIL-STD-750 TM 1019 TID radiation MOSFET',
      url: 'https://www.infineon.com/assets/row/public/documents/24/42/infineon-international-rectifiers-total-dose-radiation-hardness-assurance-rha-test-program-applicationnotes-en.pdf'
    },
    {
      number: 'Infineon AN010144',
      title: 'Minimize PCB Thermal Stresses and ESD Events with Rad Hard SMD-0.2e',
      summary: 'Details alumina-based SMD-0.2e rad-hard discrete packaging, CTE mismatch mitigation, and MIL-PRF-19500 QCI vibration, shock, and temp-cycle survival.',
      publisher: 'Infineon (IR HiRel)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN010144 · Verify latest revision on infineon.com',
      keywords: 'IR HiRel SMD-0.2e rad hard MIL-PRF-19500 QCI thermal stress CTE ESD',
      url: 'https://www.infineon.com/assets/row/public/documents/24/42/infineon-an010144-minimize-pcb-thermal-stresses-and-esd-events-with-the-rad-hard-smd-0-2e-applicationnotes-en.pdf'
    },
    {
      number: 'Infineon AN224438',
      title: 'PowIR-SMD for Medium Voltage Rad Hard GaN Power Transistors',
      summary: 'Covers MIL-PRF-19500 space-grade GaN power transistor packaging, gate-drive parasitics, and thermal dissipation in satellite power architectures.',
      publisher: 'Infineon (IR HiRel)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN224438 · Verify latest revision on infineon.com',
      keywords: 'IR HiRel PowIR-SMD rad hard GaN MIL-PRF-19500 space power',
      url: 'https://www.infineon.com/assets/row/public/documents/24/42/infineon-an224438-powir-smd-for-medium-voltage-rad-hard-gan-power-transistors-applicationnotes-en.pdf'
    },
    {
      number: 'Infineon SMD-0.5e',
      title: 'Solve PCB Thermal Expansion Issues with New Rad Hard Discrete Package (SMD-0.5e)',
      summary: 'Analyzes CTE mismatch on satellite boards for SMD-0.5 rad-hard MOSFETs and strain-relief copper ribbon/lead options.',
      publisher: 'Infineon (IR HiRel)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'Infineon HiRel AN · Verify latest revision on infineon.com',
      keywords: 'IR HiRel SMD-0.5e CTE thermal expansion satellite PCB rad hard MOSFET',
      url: 'https://www.infineon.com/assets/row/public/documents/24/42/infineon-smd-05e-solve-pcb-thermal-expansion-issues-with-new-rad-hard-discrete-package-applicationnotes-en.pdf'
    },
    {
      number: 'Infineon Si vs GaN HiRel',
      title: 'Design Considerations: Trade-Offs Between Si and GaN in High-Reliability Applications',
      summary: 'Compares radiation-hardened silicon MOSFETs vs. GaN HEMTs for space and avionics converters (SEE, TID, switching loss, and gate-drive margin).',
      publisher: 'Infineon (IR HiRel)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'Infineon HiRel AN · Verify latest revision on infineon.com',
      keywords: 'Si vs GaN HiRel space radiation SEE TID switching loss',
      url: 'https://www.infineon.com/assets/row/public/documents/24/42/infineon-design-considerations-understanding-the-trade-offs-between-si-and-gan-in-high-reliability-applications-applicationnotes-en.pdf'
    },
    {
      number: 'AVX Rad-Tol Caps',
      title: 'Radiation Tolerance of Tantalum & Ceramic Capacitors',
      summary: 'Evaluates MIL-PRF-39006/33 hermetic wet tantalum and Class I/II (X7R) MLCC performance under high-energy radiation for aerospace and space.',
      publisher: 'KYOCERA AVX',
      kind: 'Technical paper',
      category: 'Space & Hi-Rel App Notes',
      revision: 'KYOCERA AVX · Verify latest revision on kyocera-avx.com',
      keywords: 'AVX radiation tolerance tantalum MIL-PRF-39006 MLCC X7R space',
      url: 'https://www.kyocera-avx.com/docs/techinfo/Application-Based/Radiation-Tolerance-Tantalum-&-Ceramic-Capacitors.pdf'
    },
    {
      number: 'AVX Tantalum Reliability',
      title: 'High-Temperature & High-Reliability Tantalum Capacitors (175°C & Surge Screening)',
      summary: 'Covers 100% dynamic multiple-surge screening, thermal shock (-55/+175°C), and Weibull/accelerated reliability for hi-rel MnO2 tantalum capacitors.',
      publisher: 'KYOCERA AVX',
      kind: 'Technical paper',
      category: 'Space & Hi-Rel App Notes',
      revision: 'KYOCERA AVX · Verify latest revision on kyocera-avx.com',
      keywords: 'AVX tantalum reliability surge screening 175C Weibull hi-rel',
      url: 'https://www.kyocera-avx.com/docs/techinfo/Tantalum-NiobiumCapacitors/tantcapt.pdf'
    },
    {
      number: 'AVX Ta vs MLCC',
      title: 'Tantalum Capacitors Characteristics & Component Comparison (vs. MLCC)',
      summary: 'Contrasts MnO2/polymer tantalum and niobium oxide (fail-open) against MLCCs on DC bias capacitance loss, piezoelectric noise, and vibration.',
      publisher: 'KYOCERA AVX',
      kind: 'Technical paper',
      category: 'Space & Hi-Rel App Notes',
      revision: 'KYOCERA AVX · Verify latest revision on kyocera-avx.com',
      keywords: 'AVX tantalum MLCC DC bias piezoelectric niobium oxide vibration',
      url: 'https://www.kyocera-avx.com/docs/techinfo/Tantalum-NiobiumCapacitors/Tantalum-Capacitors-Characteristics-and-Component.pdf'
    },
    {
      number: 'ST AN2984',
      title: 'Minimizing SET-Related Effects on the Output of a Voltage Linear Regulator (RHFL4913A)',
      summary: 'Analyzes heavy-ion Single-Event Transients (SET) on rad-hard linear regulators and demonstrates output RC + 60 µF filtering for FPGA rails.',
      publisher: 'STMicroelectronics',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN2984 · Verify latest revision on st.com',
      keywords: 'ST RHFL4913A SET single event transient heavy ion LDO space FPGA',
      url: 'https://www.st.com/resource/en/application_note/an2984-minimizing-the-setrelated-effects-on-the-output-of-a-voltage-linear-regulator-stmicroelectronics.pdf'
    },
    {
      number: 'ST AN5666',
      title: 'ST Space Products in Die Form (PAT, GPAT, WLQ & RHA)',
      summary: 'Explains Part Average Testing (PAT), Geographical PAT (GPAT), Wafer Lot Qualification (WLQ), and RHA sampling for space bare-die hybrids.',
      publisher: 'STMicroelectronics',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN5666 · Verify latest revision on st.com',
      keywords: 'ST space bare die PAT GPAT WLQ RHA hybrid microcircuit',
      url: 'https://www.st.com/resource/en/application_note/an5666-st-space-products-in-die-form-stmicroelectronics.pdf'
    },
    {
      number: 'Microchip AC459',
      title: 'LX7730 Interface Reference Design Using RTG4 Radiation-Tolerant FPGA',
      summary: 'Reference design interfacing the RTG4 spaceflight FPGA to the LX7730 rad-hard spacecraft telemetry/actuator controller via parity-protected SPI.',
      publisher: 'Microchip Technology',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AC459 · Verify latest revision on microchip.com',
      keywords: 'Microchip RTG4 LX7730 spaceflight FPGA telemetry SPI rad-tolerant',
      url: 'https://www.microchip.com/content/dam/mchp/documents/FPGA/ApplicationNotes/ApplicationNotes/AC459_LX7730_Interface_Reference_Design%20_Using%20_RTG4_rev1_1.pdf'
    },
    {
      number: 'Microchip AN6498',
      title: 'Temperature and Voltage Sensor (TVS) in PolarFire & RT PolarFire FPGAs',
      summary: 'Characterizes on-die temperature and voltage sensor accuracy across thermal chambers for RT PolarFire radiation-tolerant space FPGAs.',
      publisher: 'Microchip Technology',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN6498 · Verify latest revision on microchip.com',
      keywords: 'Microchip RT PolarFire FPGA temperature voltage sensor space telemetry',
      url: 'https://www.microchip.com/content/dam/mchp/documents/FPGA/ApplicationNotes/ApplicationNotes/PolarFire_RTPolarFire_FPGA_Temperature_and_Voltage_Sensor_AN6498.pdf'
    },
    {
      number: 'Vishay 40135',
      title: 'Tantalum Capacitors and Moisture Sensitivity (CWR06 / CWR16 / CWR26 MSL 1)',
      summary: 'Explains MSL ratings and reflow precautions for military CWR06, CWR16, and CWR26 conformal-coated tantalum chip capacitors.',
      publisher: 'Vishay',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'Doc 40135 · Verify latest revision on vishay.com',
      keywords: 'Vishay tantalum MSL 1 CWR06 CWR16 CWR26 moisture sensitivity reflow',
      url: 'https://www.vishay.com/docs/40135/tantcapsandsensitivity.pdf'
    },
    {
      number: 'Vishay SG2090',
      title: 'Military & Aerospace Passive Components Selection Guide',
      summary: 'Overview of Vishay QPL/SCD capabilities across MIL-PRF-39003, 39006, 55365, 123, and 55681 capacitors, custom magnetics, and hi-rel resistors.',
      publisher: 'Vishay',
      kind: 'Selection guide',
      category: 'Space & Hi-Rel App Notes',
      revision: 'SG2090 · Verify latest revision on vishay.com',
      keywords: 'Vishay military aerospace QPL MIL-PRF-39003 39006 55365 123 55681',
      url: 'https://www.vishay.com/docs/49605/sg2090-2404-military_space_passive_components.pdf'
    },
    {
      number: 'Renesas AN9867',
      title: 'End of Life Derating: A Necessity or Overkill',
      summary: 'Intersil/Renesas reliability analysis of burn-in, 1000–3000 h life testing at 125°C, post-radiation parameter drift, and end-of-life design margins.',
      publisher: 'Renesas (Intersil)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN9867 · Verify latest revision on renesas.com',
      keywords: 'Renesas Intersil AN9867 end of life derating burn-in post-radiation drift',
      url: 'https://www.renesas.com/en/document/apn/an9867-end-life-derating-necessity-or-overkill'
    },
    {
      number: 'Renesas AN1785',
      title: 'ISL70417SEH Radiation-Tolerant Op-Amp SEE / SET Heavy-Ion Test Report',
      summary: 'Heavy-ion SET cross-section vs. LET curves at ±5V and ±15V with 90% confidence intervals for rad-tolerant precision op-amps.',
      publisher: 'Renesas (Intersil)',
      kind: 'Radiation test report',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN1785 · Verify latest revision on renesas.com',
      keywords: 'Renesas Intersil ISL70417SEH SET SEE heavy ion LET cross section',
      url: 'https://www.renesas.com/en/doc/test-reports/see/an1785.pdf'
    },
    {
      number: 'Frontgrade AN-MEM-004',
      title: 'SEFI Work-Arounds for Radiation-Hardened MRAM (UT8MRxM8)',
      summary: 'System-level Single-Event Functional Interrupt (SEFI) detection and recovery strategies (watchdog, Reed-Solomon EDAC, power-cycle) for space MRAM.',
      publisher: 'Frontgrade (Cobham / Aeroflex)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN-MEM-004 · Verify latest revision on frontgrade.com',
      keywords: 'Frontgrade Cobham Aeroflex MRAM SEFI EDAC Reed-Solomon space memory',
      url: 'https://www.frontgrade.com/sites/default/files/documents/App-Note-UT8MRxM8-SEFI-Workarounds%20r1.0.1.pdf'
    },
    {
      number: 'Frontgrade UT700',
      title: 'Enabling the Ethernet MAC Controller on UT700 LEON3FT Rad-Hard Processor',
      summary: 'Hardware/software initialization sequence and C driver flow for the MII Ethernet MAC on the UT700 LEON3FT spaceflight microcontroller.',
      publisher: 'Frontgrade (Cobham / Aeroflex)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'UT700 AN · Verify latest revision on frontgrade.com',
      keywords: 'Frontgrade UT700 LEON3FT rad-hard processor Ethernet MAC MII',
      url: 'https://www.frontgrade.com/sites/default/files/documents/app-note-ut700-enableethernetmaccontroller.pdf'
    },
    {
      number: 'Glenair MIL-Aero Guide',
      title: 'MIL-Aero Connector Reference Guide (D38999, Outgassing & Space Interconnects)',
      summary: 'Essential reference for MIL-DTL-38999, hermetic feed-throughs, NASA/ESA space-grade outgassing properties, and military aerospace interconnect selection.',
      publisher: 'Glenair',
      kind: 'Reference guide',
      category: 'Space & Hi-Rel App Notes',
      revision: 'Glenair QwikConnect · Verify latest revision on glenair.com',
      keywords: 'Glenair MIL-DTL-38999 connector outgassing NASA ESA hermetic space',
      url: 'https://www.glenair.com/qwikconnect/2019/pdf/mil-aero-connector-reference-guide.pdf'
    },
    {
      number: 'TE D38999 White Paper',
      title: 'MIL-DTL-38999: Connecting the Past to the Future of Military Aviation',
      summary: 'Technical white paper on MIL-DTL-38999 harsh-environment circular connectors, high-speed inserts, shielding, and aerospace evolution.',
      publisher: 'TE Connectivity',
      kind: 'White paper',
      category: 'Space & Hi-Rel App Notes',
      revision: 'TE Connectivity · Verify latest revision on te.com',
      keywords: 'TE Connectivity MIL-DTL-38999 military aviation circular connector',
      url: 'https://www.te.com/content/dam/te-com/documents/aerospace-defense-and-marine/white-papers/ConnectingPastToFuture.ScottMiller-Whitepaper.pdf'
    },
    {
      number: 'ADI AN-0971',
      title: 'Recommendations for Control of Radiated Emissions with isoPower Devices',
      summary: 'PCB stackup, ground-plane stitching capacitance, edge guarding, and dipole EMI mitigation across isolation barriers.',
      publisher: 'Analog Devices (ADI)',
      kind: 'Application note',
      category: 'Space & Hi-Rel App Notes',
      revision: 'AN-0971 · Verify latest revision on analog.com',
      keywords: 'ADI AN-0971 isoPower isolated DC-DC EMI stitching capacitance CISPR',
      url: 'https://www.analog.com/en/resources/app-notes/an-0971.html'
    }
  ];

  var JEDEC_QUICK_REFERENCES = [
    {
      family: 'JESD',
      number: 'JESD79-5D',
      title: 'DDR5 SDRAM',
      use: 'Reference for DDR5 SDRAM device and interface requirements.',
      url: 'https://www.jedec.org/standards-documents/docs/jesd79-5d'
    },
    {
      family: 'JESD',
      number: 'JESD238B.01',
      title: 'High Bandwidth Memory (HBM3) DRAM',
      use: 'Reference for HBM3 memory devices and their interface requirements.',
      url: 'https://www.jedec.org/standards-documents/docs/jesd238b01'
    },
    {
      family: 'JESD',
      number: 'JESD22-A110E.01',
      title: 'Highly accelerated temperature and humidity stress test (HAST)',
      use: 'Use for accelerated temperature-and-humidity stress testing in reliability evaluation.',
      url: 'https://www.jedec.org/node/8537'
    },
    {
      family: 'JESD',
      number: 'JESD22-A113J',
      title: 'Preconditioning of nonhermetic surface-mount devices',
      use: 'Use to precondition nonhermetic surface-mount devices before reliability testing.',
      url: 'https://www.jedec.org/node/8493'
    },
    {
      family: 'JESD',
      number: 'JESD22-A104F.01',
      title: 'Temperature cycling',
      use: 'Use to assess device robustness under repeated temperature transitions.',
      url: 'https://www.jedec.org/node/8430'
    },
    {
      family: 'JESD',
      number: 'JESD22-A108G',
      title: 'Temperature, bias, and operating life',
      use: 'Use for life testing under specified temperature and electrical bias conditions.',
      url: 'https://www.jedec.org/node/8314'
    },
    {
      family: 'J-STD',
      number: 'J-STD-033D',
      title: 'Handling, packing, shipping, and use of moisture/reflow-sensitive devices',
      use: 'Use to control storage, floor life, dry packing, and handling of moisture-sensitive devices.',
      url: 'https://www.jedec.org/node/8319'
    },
    {
      family: 'J-STD',
      number: 'J-STD-020F',
      title: 'Moisture/reflow sensitivity classification for nonhermetic surface-mount devices',
      use: 'Use to classify moisture/reflow sensitivity and inform component handling controls.',
      url: 'https://www.jedec.org/node/8433'
    },
    {
      family: 'JS',
      number: 'JS-002-2025',
      title: 'Charged device model (CDM) electrostatic discharge sensitivity test',
      use: 'Use for device-level CDM ESD sensitivity testing.',
      url: 'https://www.jedec.org/node/8601'
    },
    {
      family: 'MO',
      number: 'MO-153I',
      title: 'Plastic dual small-outline, rectangular family package',
      use: 'Use as the registered package outline reference for this small-outline package family.',
      url: 'https://www.jedec.org/node/7751'
    }
  ];

  var ENGINEERING_GLOSSARY = [
    { term: 'QML', expansion: 'Qualified Manufacturers List', category: 'Qualification & Supply Chain', definition: 'DLA list of manufacturers certified and audited to produce military/space microcircuits and boards under performance specs (e.g., MIL-PRF-38535, MIL-PRF-31032) rather than line-by-line detail drawings.', standards: ['MIL-PRF-38535', 'MIL-PRF-31032'] },
    { term: 'QPL', expansion: 'Qualified Products List', category: 'Qualification & Supply Chain', definition: 'List of specific part numbers qualified to meet a military detail or performance specification through periodic qualification testing.', standards: ['MIL-PRF-19500', 'MIL-PRF-55110'] },
    { term: 'SMD', expansion: 'Standard Microcircuit Drawing', category: 'DLA & Mil-Spec', definition: 'DLA-controlled drawing (FSC 5962) defining electrical, mechanical, radiation, and screening requirements for military and space microcircuits (Class Q, V, Y, M, N, T).', standards: ['MIL-PRF-38535', 'MIL-STD-883'] },
    { term: 'VID', expansion: 'Vendor Item Drawing', category: 'DLA & Mil-Spec', definition: 'DLA drawing capturing a single commercial vendor’s baseline part configuration without full QML/SMD multi-source qualification.', standards: ['MIL-PRF-38535'] },
    { term: 'CID', expansion: 'Commercial Item Description (A-A)', category: 'DLA & Mil-Spec', definition: 'Simplified federal procurement document (prefix A-A) describing salient commercial characteristics when a full military specification is unnecessary.', standards: ['MIL-STD-883'] },
    { term: 'DSCC', expansion: 'Defense Supply Center Columbus (now DLA Land and Maritime / Weapons Support)', category: 'DLA & Mil-Spec', definition: 'Legacy name for the DLA center managing electronic components, SMDs, and DSCC drawings.', standards: ['MIL-PRF-38535'] },
    { term: 'ASSIST', expansion: 'Acquisition Streamlining and Standardization Information System', category: 'DLA & Mil-Spec', definition: 'Official DoD database for military specifications, standards, handbooks, and adoption notices.', standards: ['MIL-PRF-38535', 'MIL-STD-883'] },
    { term: 'GIDEP', expansion: 'Government-Industry Data Exchange Program', category: 'Qualification & Supply Chain', definition: 'Cooperative program sharing component failure alerts, counterfeit notices, and diminishing manufacturing sources (DMSMS) advisories across defense and aerospace.', standards: ['NASA-STD-8739.10', 'NASA NEPP'] },
    { term: 'NTSS', expansion: 'NASA Technical Standards System', category: 'Space & Radiation', definition: 'Official repository hosting NASA technical standards, handbooks, and specifications (standards.nasa.gov).', standards: ['NASA-STD-8739.10', 'NASA-STD-8739.6'] },
    { term: 'FSC', expansion: 'Federal Supply Class', category: 'DLA & Mil-Spec', definition: 'Four-digit commodity classification code used in DoD catalogs (e.g., 5962 Microcircuits, 5935 Connectors, 5905 Resistors, 5910 Capacitors).', standards: ['MIL-PRF-38535'] },
    { term: 'NSN', expansion: 'National Stock Number', category: 'DLA & Mil-Spec', definition: '13-digit NATO/DoD supply identifier combining the 4-digit FSC and a 9-digit National Item Identification Number (NIIN).', standards: ['MIL-PRF-38535'] },
    { term: 'CAGE', expansion: 'Commercial and Government Entity Code', category: 'Qualification & Supply Chain', definition: 'Five-character identifier assigned by DLA to uniquely identify defense contractors, manufacturers, and approved QML facilities.', standards: ['MIL-PRF-38535'] },
    { term: 'RHA', expansion: 'Radiation Hardness Assurance', category: 'Space & Radiation', definition: 'Designator in SMD part numbers (M=3k, D=10k, P=30k, L=50k, R=100k, F=300k, G=500k, H=1M rad(Si)) guaranteeing total ionizing dose testing per lot.', standards: ['MIL-PRF-38535', 'MIL-STD-883', 'NASA-STD-8739.10'] },
    { term: 'TID', expansion: 'Total Ionizing Dose', category: 'Space & Radiation', definition: 'Cumulative ionizing radiation energy absorbed by semiconductor oxides over a mission, causing threshold voltage shifts and leakage current.', standards: ['MIL-PRF-38535', 'MIL-STD-883', 'NASA NEPP'] },
    { term: 'ELDRS', expansion: 'Enhanced Low Dose Rate Sensitivity', category: 'Space & Radiation', definition: 'Degradation phenomenon in bipolar linear ICs where low space-like dose rates cause significantly greater damage than high-rate lab irradiation.', standards: ['MIL-STD-883', 'NASA NEPP', 'NASA-STD-8739.10'] },
    { term: 'SEE', expansion: 'Single Event Effects (SEU / SEL / SEB / SET)', category: 'Space & Radiation', definition: 'Transient or destructive effects caused by a single energetic heavy ion or proton strike in spaceflight microelectronics (upset, latchup, burnout, transient).', standards: ['NASA NEPP', 'NASA-STD-8739.10', 'MIL-PRF-38535'] },
    { term: 'DPA', expansion: 'Destructive Physical Analysis', category: 'Reliability & Testing', definition: 'Lot-sample teardown (decapsulation, SEM, bond pull, die shear, cross-section) verifying internal construction quality before flight use.', standards: ['MIL-STD-883', 'NASA-STD-8739.10'] },
    { term: 'PIND', expansion: 'Particle Impact Noise Detection', category: 'Reliability & Testing', definition: 'Acoustic vibration screening test for hermetic cavity packages to detect loose conductive particles that could short bond wires or die.', standards: ['MIL-STD-883', 'MIL-PRF-38535'] },
    { term: 'CSAM', expansion: 'C-Mode Scanning Acoustic Microscopy', category: 'Reliability & Testing', definition: 'Non-destructive ultrasonic inspection used to detect internal delamination, die-attach voids, and package cracks in plastic-encapsulated SMDs.', standards: ['J-STD-020F', 'JESD22-A113J'] },
    { term: 'HAST', expansion: 'Highly Accelerated Temperature and Humidity Stress Test', category: 'Reliability & Testing', definition: 'Pressurized high-temperature/high-humidity reliability test (biased or unbiased) accelerating moisture-driven corrosion in non-hermetic packages.', standards: ['JESD22-A110E.01', 'AEC-Q100'] },
    { term: 'HTOL', expansion: 'High Temperature Operating Life', category: 'Reliability & Testing', definition: 'Extended high-temperature electrical-bias stress test (typically 1000 hours at 125°C) used to qualify semiconductor intrinsic reliability and wear-out.', standards: ['JESD22-A108G', 'MIL-STD-883', 'AEC-Q100'] },
    { term: 'HBM', expansion: 'Human Body Model (ESD)', category: 'ESD & Protection', definition: 'Device-level electrostatic discharge model simulating discharge from a charged human fingertip (100 pF through 1.5 kΩ). Also refers to High Bandwidth Memory in DRAM specs.', standards: ['ESDA Standards & Technical Reports', 'JESD238B.01'] },
    { term: 'CDM', expansion: 'Charged Device Model (ESD)', category: 'ESD & Protection', definition: 'Fast, high-current ESD event occurring when an electrostatically charged IC discharges rapidly through a single lead upon contacting a grounded surface.', standards: ['JS-002-2025', 'ANSI/ESD S20.20-2021'] },
    { term: 'MSL', expansion: 'Moisture Sensitivity Level', category: 'PCB & Assembly', definition: 'Classification (Levels 1 through 6) defining how long a non-hermetic SMD can sit exposed to shop-floor ambient humidity before reflow without popcorning/delamination.', standards: ['J-STD-020F', 'J-STD-033D', 'JESD22-A113J'] },
    { term: 'BTC', expansion: 'Bottom-Termination Component (QFN / DFN / LGA)', category: 'PCB & Assembly', definition: 'Leadless surface-mount package with electrical/thermal terminations underneath the body, requiring careful stencil aperture and voiding control.', standards: ['IPC-7093', 'IPC-7525', 'J-STD-001'] },
    { term: 'ENIG', expansion: 'Electroless Nickel / Immersion Gold', category: 'PCB & Assembly', definition: 'Flat, wire-bondable PCB surface finish regulated by IPC-4552; requires strict nickel phosphorus and gold thickness control to prevent black pad.', standards: ['IPC-4552', 'IPC-6012', 'IPC-A-600'] },
    { term: 'ENEPIG', expansion: 'Electroless Nickel / Electroless Palladium / Immersion Gold', category: 'PCB & Assembly', definition: 'Universal PCB finish adding a palladium barrier layer for robust gold/aluminum wire bonding and lead-free solder joint reliability.', standards: ['IPC-4556', 'IPC-6012'] },
    { term: 'CAF', expansion: 'Conductive Anodic Filament', category: 'PCB & Assembly', definition: 'Electrochemical migration along glass-resin interfaces inside a PCB under bias and humidity, causing latent internal short circuits.', standards: ['IPC-4101', 'IPC-6012', 'IPC-TM-650'] },
    { term: 'CTE', expansion: 'Coefficient of Thermal Expansion', category: 'PCB & Assembly', definition: 'Rate of material dimensional expansion per °C; Z-axis CTE mismatch drives plated-through-hole barrel cracking and BGA solder fatigue during thermal cycling.', standards: ['IPC-4101', 'IPC-9701', 'JESD22-A104F.01'] },
    { term: 'EEE', expansion: 'Electrical, Electronic, and Electromechanical Parts', category: 'Space & Radiation', definition: 'NASA and aerospace umbrella term for active semiconductors, passives, relays, connectors, and magnetic components subject to spaceflight parts assurance.', standards: ['NASA-STD-8739.10', 'NASA NEPP', 'MIL-PRF-38535'] },
    { term: 'COTS', expansion: 'Commercial Off-The-Shelf', category: 'Qualification & Supply Chain', definition: 'Standard commercial components used in defense or space designs, often requiring upscreening, lot testing, or radiation characterization.', standards: ['NASA-STD-8739.10', 'NASA NEPP', 'AEC-Q100'] },
    { term: 'MRB', expansion: 'Material Review Board', category: 'Qualification & Supply Chain', definition: 'Formal quality/engineering board authorized to disposition nonconforming hardware (Use-As-Is, Repair, Rework, Scrap).', standards: ['NASA-HDBK-8739.18', 'IPC-7711/7721'] },
    { term: 'CoC', expansion: 'Certificate of Conformance / Compliance', category: 'Qualification & Supply Chain', definition: 'Formal manufacturer attestation certifying that delivered lots meet all applicable drawing, revision, and specification requirements.', standards: ['MIL-PRF-38535', 'SMD_Forms'] },
    { term: 'NGS', expansion: 'Non-Government Standard (Adoption Notice)', category: 'DLA & Mil-Spec', definition: 'Industry standard (e.g., IPC, SAE, ASTM, ANSI) formally adopted by the Department of Defense for military procurement.', standards: ['IPC-6012', 'J-STD-001', 'ANSI/ESD S20.20-2021'] },
    { term: 'PPAP', expansion: 'Production Part Approval Process', category: 'Automotive Quality', definition: 'AIAG/automotive validation package proving a supplier’s production process consistently meets engineering design and specification requirements.', standards: ['AIAG Core Tools', 'IATF 16949:2016'] },
    { term: 'PFMEA', expansion: 'Process Failure Mode and Effects Analysis', category: 'Automotive Quality', definition: 'Structured risk analysis identifying potential manufacturing process failure modes, causes, and controls prior to volume production.', standards: ['AIAG Core Tools', 'IATF 16949:2016'] },
    { term: 'DFAT', expansion: 'Direct Field Acoustic Testing', category: 'Space & Radiation', definition: 'Spacecraft acoustic qualification test using surrounding loudspeaker arrays rather than a reverberant chamber.', standards: ['NASA-HDBK-7010', 'NASA-STD-7001'] },
    { term: 'NDE', expansion: 'Nondestructive Evaluation', category: 'Space & Radiation', definition: 'Inspection methods (radiography, ultrasonic, dye penetrant, eddy current) verifying fracture-critical spaceflight structures without damaging hardware.', standards: ['NASA-STD-5009', 'NASA-STD-5019'] },
    { term: 'ASIL', expansion: 'Automotive Safety Integrity Level (QM / A–D)', category: 'Automotive Quality', definition: 'ISO 26262 risk classification (ASIL D most stringent) driving hardware fault metrics (SPFM, LFM, PMHF), FMEDA, and verification independence.', standards: ['ISO 26262:2018', 'ISO 21448:2022'] },
    { term: 'SOTIF', expansion: 'Safety of the Intended Functionality', category: 'Automotive Quality', definition: 'ISO 21448 discipline mitigating hazards caused by sensor/perception limitations or foreseeable misuse in ADAS/autonomous systems even when hardware works fault-free.', standards: ['ISO 21448:2022', 'ISO 26262:2018'] },
    { term: 'TARA', expansion: 'Threat Analysis and Risk Assessment', category: 'Automotive Quality', definition: 'Structured cybersecurity risk analysis required by ISO/SAE 21434 to identify attack paths, feasibility, impact, and security controls for vehicle ECUs.', standards: ['ISO/SAE 21434:2021', 'RTCA DO-326A / DO-356A'] },
    { term: 'PAT', expansion: 'Part Average Testing (AEC-Q001)', category: 'Automotive Quality', definition: 'Statistical outlier screening (static & dynamic limits) used to remove abnormal parts that pass datasheet specs yet carry elevated early-life failure risk.', standards: ['AEC-Q001 / Q002 / Q003', 'AEC-Q004', 'AEC-Q100'] },
    { term: 'DAL', expansion: 'Design / Development Assurance Level (A–E)', category: 'Avionics & Safety', definition: 'Airborne certification rigor level (DAL A catastrophic to DAL E no safety effect) assigned via ARP4754B/ARP4761A and implemented by DO-254 (hardware) and DO-178C (software).', standards: ['SAE ARP4754B', 'SAE ARP4761A', 'RTCA DO-254', 'RTCA DO-178C'] },
    { term: 'E3 / HIRF', expansion: 'Electromagnetic Environmental Effects / High-Intensity Radiated Fields', category: 'Avionics & Safety', definition: 'Platform-level electromagnetic compatibility discipline covering lightning, radar/RF illumination (HIRF), EMP, HERO, and electrical bonding.', standards: ['MIL-STD-464D', 'MIL-STD-461G', 'RTCA DO-160G'] },
    { term: 'FAIR', expansion: 'First Article Inspection Report (AS9102)', category: 'Qualification & Supply Chain', definition: 'Formal aerospace verification package (Forms 1–3) proving production parts and tooling conform 100% to drawing dimensions, materials, and special processes.', standards: ['SAE AS9102C', 'SAE AS9100D'] },
    { term: 'LFCP', expansion: 'Lead-Free Control Plan', category: 'Qualification & Supply Chain', definition: 'Program plan required by GEIA-STD-0005-1 documenting how aerospace/defense hardware mitigates Pb-free solder joint reliability and pure-tin whisker risks.', standards: ['SAE GEIA-STD-0005-1B', 'SAE GEIA-STD-0005-2'] },
    { term: 'ECMP', expansion: 'Electronic Components Management Plan', category: 'Qualification & Supply Chain', definition: 'Structured parts-management plan (GEIA-STD-0002-1 / IEC TS 62239-1) governing COTS/PEM component selection, uprating, derating, and obsolescence in avionics and defense.', standards: ['SAE GEIA-STD-0002-1', 'RTCA DO-254', 'NASA EEE-INST-002'] },
    { term: 'DMSMS', expansion: 'Diminishing Manufacturing Sources and Material Shortages', category: 'Qualification & Supply Chain', definition: 'Loss or impending loss of manufacturers or suppliers of critical parts/materials, tracked via GIDEP notices and ECMP obsolescence plans.', standards: ['GIDEP', 'SAE GEIA-STD-0002-1', 'SAE AS5553'] },
    { term: 'MTBF', expansion: 'Mean Time Between Failures', category: 'Reliability & Testing', definition: 'Predicted or observed average operating hours between repairable failures, historically estimated using MIL-HDBK-217F parts-count or parts-stress models.', standards: ['MIL-HDBK-217F', 'MIL-STD-882E'] },
    { term: 'ECSS / ESCC', expansion: 'European Cooperation for Space Standardization / European Space Components Coordination', category: 'Space & Radiation', definition: 'European Space Agency (ESA) standards system (ECSS) and qualified flight-component specification library (ESCC / ESCIES), paralleling NASA standards and DLA SMDs.', standards: ['ECSS-Q-ST-60C Rev.4', 'ECSS-Q-ST-60-13C Rev.2', 'ESA ESCC Specifications (ESCIES)'] },
    { term: 'QCI', expansion: 'Quality Conformance Inspection', category: 'Reliability & Testing', definition: 'Periodic and lot-by-lot destructive/non-destructive sampling (Groups A–E) verifying that ongoing production continues to meet qualification baselines.', standards: ['MIL-PRF-38535', 'MIL-PRF-19500', 'MIL-STD-883'] },
    { term: 'LAT', expansion: 'Lot Acceptance Testing', category: 'Qualification & Supply Chain', definition: 'Targeted electrical, environmental, or radiation testing performed on samples from a specific production lot prior to flight release.', standards: ['NASA-STD-8739.10', 'MIL-PRF-38535'] },
    { term: 'WLA', expansion: 'Wafer Lot Acceptance', category: 'Reliability & Testing', definition: 'Mandatory wafer-level destructive evaluation (SEM metallization, oxide integrity, bondability) required for JANS and QML-V spaceflight parts.', standards: ['MIL-PRF-19500', 'MIL-PRF-38535', 'MIL-STD-883'] },
    { term: 'RLAT', expansion: 'Radiation Lot Acceptance Testing', category: 'Space & Radiation', definition: 'Lot-specific Total Ionizing Dose (TID) or neutron irradiation testing performed on samples from the exact flight wafer lot.', standards: ['MIL-STD-883', 'MIL-PRF-38535', 'NASA-STD-8739.10'] },
    { term: 'RDM', expansion: 'Radiation Design Margin', category: 'Space & Radiation', definition: 'Ratio of a part’s tested radiation tolerance (RHA or RLAT) to the mission’s predicted environment (typically ≥2× required for NASA Level 1).', standards: ['NASA-STD-8739.10', 'NASA NEPP'] },
    { term: 'PDA', expansion: 'Percent Defective Allowable', category: 'Reliability & Testing', definition: 'Maximum percentage of failures permitted during 100% burn-in screening before the entire inspection lot must be rejected or rescreened.', standards: ['MIL-STD-883', 'MIL-PRF-19500', 'MIL-PRF-38535'] },
    { term: 'HTRB', expansion: 'High Temperature Reverse Bias', category: 'Reliability & Testing', definition: '100% or sample screening stress applying reverse voltage at elevated temperature (e.g., +150 °C) to expose ionic contamination and surface inversion.', standards: ['MIL-STD-750', 'MIL-PRF-19500', 'AEC-Q101'] },
    { term: 'HTGB', expansion: 'High Temperature Gate Bias', category: 'Reliability & Testing', definition: 'High-temperature gate-oxide stress test for MOSFETs and IGBTs screening mobile-ion drift and threshold-voltage instability.', standards: ['MIL-STD-750', 'JESD22-A108G', 'AEC-Q101'] },
    { term: 'RGA / IGA', expansion: 'Residual Gas Analysis / Internal Gas Analysis', category: 'Reliability & Testing', definition: 'Mass-spectrometry analysis of sealed cavity atmosphere (MIL-STD-883 TM 1018) verifying moisture ≤5,000 ppmv and absence of corrosive/leak gases.', standards: ['MIL-STD-883', 'MIL-PRF-38534', 'MIL-PRF-38535'] },
    { term: 'SAM', expansion: 'Scanning Acoustic Microscopy', category: 'Reliability & Testing', definition: 'High-frequency ultrasonic imaging used to detect internal die-attach voids, mold-compound delamination, and MLCC flex/internal cracks.', standards: ['MIL-PRF-123', 'J-STD-020F', 'JESD22-A113J'] },
    { term: 'XRF', expansion: 'X-Ray Fluorescence', category: 'Qualification & Supply Chain', definition: 'Non-destructive elemental composition test used in counterfeit screening and RoHS/SnPb verification (e.g., checking ≥3% Pb in terminations).', standards: ['SAE AS6171', 'SAE AS5553'] },
    { term: 'FTIR', expansion: 'Fourier-Transform Infrared Spectroscopy', category: 'Qualification & Supply Chain', definition: 'Analytical spectroscopy comparing polymer/marking chemical signatures to detect remarked or blacktopped counterfeit components.', standards: ['SAE AS6171', 'SAE AS5553'] },
    { term: 'SEM', expansion: 'Scanning Electron Microscopy', category: 'Reliability & Testing', definition: 'High-magnification electron imaging used in WLA and DPA to inspect step coverage, electromigration, whisker growth, and bond-pad intermetallics.', standards: ['MIL-STD-883', 'MIL-STD-750', 'MIL-STD-1580'] },
    { term: 'FIB', expansion: 'Focused Ion Beam', category: 'Reliability & Testing', definition: 'Precision nanoscale cross-sectioning and circuit-edit tool used in failure analysis and counterfeit die verification.', standards: ['MIL-STD-1580', 'SAE AS6171'] },
    { term: 'NRB', expansion: 'Nonconformance Review Board', category: 'Qualification & Supply Chain', definition: 'Engineering and quality board reviewing part screening failures, lot anomalies, or GIDEP alerts before flight disposition.', standards: ['NASA-STD-8739.10', 'SAE AS9100D'] },
    { term: 'NSPAR', expansion: 'Nonstandard Part Approval Request', category: 'Qualification & Supply Chain', definition: 'Formal engineering justification package required when a design selects a part not on the program’s Preferred Parts List (PPL).', standards: ['NASA-STD-8739.10', 'MIL-STD-1547'] },
    { term: 'PPL', expansion: 'Preferred Parts List', category: 'Qualification & Supply Chain', definition: 'Program-approved baseline catalog of pre-vetted military, space, and radiation-qualified components.', standards: ['NASA-STD-8739.10', 'MIL-STD-1547'] },
    { term: 'SCD', expansion: 'Source Control Drawing', category: 'DLA & Mil-Spec', definition: 'Contractor-controlled engineering drawing defining procurement, screening, and qualification requirements when no QPL/SMD covers the part.', standards: ['MIL-STD-31000', 'NASA-STD-8739.10'] },
    { term: 'PIN', expansion: 'Part or Identifying Number', category: 'DLA & Mil-Spec', definition: 'Standardized DoD/DLA alphanumeric identifier encoding spec, style, case, electrical value, tolerance, termination, and failure-rate/product level.', standards: ['MIL-PRF-55342', 'MIL-PRF-38535', 'MIL-PRF-19500'] },
    { term: 'DPPM', expansion: 'Defective Parts Per Million', category: 'Reliability & Testing', definition: 'Quality metric measuring nonconforming units per million shipped; automotive/hi-rel programs often target single-digit DPPM.', standards: ['IATF 16949:2016', 'AEC-Q001 / Q002 / Q003'] },
    { term: 'FIT', expansion: 'Failures In Time (per 10⁹ device-hours)', category: 'Reliability & Testing', definition: 'Standard semiconductor failure-rate unit equal to 1 failure per 1,000,000,000 operating hours (1,000 FIT = 10⁻⁶ / hr).', standards: ['JESD85', 'ISO 26262:2018'] },
    { term: 'MTTF', expansion: 'Mean Time To Failure', category: 'Reliability & Testing', definition: 'Expected average operating lifetime before first failure for non-repairable components such as ICs, capacitors, and resistors.', standards: ['MIL-HDBK-217F', 'JESD85'] },
    { term: 'SEU', expansion: 'Single Event Upset', category: 'Space & Radiation', definition: 'Non-destructive bit-flip or state change in memory/flip-flops caused by a single ionizing particle strike.', standards: ['NASA NEPP', 'MIL-STD-883'] },
    { term: 'SEL', expansion: 'Single Event Latchup', category: 'Space & Radiation', definition: 'Radiation-induced parasitic PNPN thyristor latchup in CMOS ICs causing sustained high current and potential thermal destruction unless power-cycled.', standards: ['NASA NEPP', 'JESD57', 'MIL-PRF-38535'] },
    { term: 'SEB', expansion: 'Single Event Burnout', category: 'Space & Radiation', definition: 'Destructive radiation-induced localized avalanche/thermal runaway in power MOSFETs, IGBTs, or BJTs under high drain-source bias.', standards: ['MIL-STD-750', 'NASA NEPP'] },
    { term: 'SEGR', expansion: 'Single Event Gate Rupture', category: 'Space & Radiation', definition: 'Permanent gate-oxide dielectric breakdown in power MOSFETs triggered by a heavy-ion strike under gate/drain electric field.', standards: ['MIL-STD-750', 'NASA NEPP'] },
    { term: 'SET', expansion: 'Single Event Transient', category: 'Space & Radiation', definition: 'Temporary voltage/current glitch in analog, linear, or clock ICs caused by a single particle strike that can propagate downstream.', standards: ['NASA NEPP', 'ECSS-Q-ST-60-13C Rev.2'] },
    { term: 'SEFI', expansion: 'Single Event Functional Interrupt', category: 'Space & Radiation', definition: 'Soft error upsetting a device’s control state machine (e.g., FPGA config, PLL, SDRAM controller), requiring reset or reconfiguration.', standards: ['NASA NEPP', 'JESD89B'] },
    { term: 'LET', expansion: 'Linear Energy Transfer', category: 'Space & Radiation', definition: 'Energy deposited per unit path length by an ionizing particle in silicon (MeV·cm²/mg), used to characterize SEE thresholds and cross-sections.', standards: ['MIL-STD-750', 'ASTM F1192'] },
    { term: 'NIEL / DD', expansion: 'Non-Ionizing Energy Loss / Displacement Damage', category: 'Space & Radiation', definition: 'Crystal-lattice atomic displacement caused by protons/neutrons, degrading minority-carrier lifetime in optocouplers, solar cells, and BJTs.', standards: ['MIL-STD-883', 'MIL-STD-750', 'NASA NEPP'] },
    { term: 'BME', expansion: 'Base Metal Electrode (MLCC)', category: 'Reliability & Testing', definition: 'Ceramic capacitor construction using Nickel internal electrodes and Copper terminations; enables high capacitance but requires strict thin-dielectric screening.', standards: ['MIL-PRF-32535', 'AEC-Q200'] },
    { term: 'PME', expansion: 'Precious Metal Electrode (MLCC)', category: 'Reliability & Testing', definition: 'Heritage aerospace MLCC construction using Palladium-Silver internal electrodes; proven long-term reliability under MIL-PRF-123 and MIL-PRF-55681.', standards: ['MIL-PRF-123', 'MIL-PRF-55681'] },
    { term: 'LVH', expansion: 'Low-Voltage Humidity Test', category: 'Reliability & Testing', definition: '85 °C / 85% RH test biased at 1.3 VDC used in MIL-PRF-123 and MIL-PRF-32535 to expose micro-cracks and electrode voids in MLCCs.', standards: ['MIL-PRF-123', 'MIL-PRF-32535'] },
    { term: 'ESR', expansion: 'Equivalent Series Resistance', category: 'Reliability & Testing', definition: 'Effective internal resistive loss of a capacitor at a given frequency, governing ripple-current self-heating and decoupling impedance.', standards: ['MIL-PRF-55365', 'MIL-PRF-32700', 'MIL-PRF-49470'] },
    { term: 'ESL', expansion: 'Equivalent Series Inductance', category: 'Reliability & Testing', definition: 'Parasitic package and termination inductance limiting a capacitor’s self-resonant frequency and high-frequency transient response.', standards: ['MIL-PRF-32535', 'MIL-PRF-49470'] },
    { term: 'VCR', expansion: 'Voltage Coefficient of Resistance', category: 'Reliability & Testing', definition: 'Reversible change in resistance as a function of applied voltage (ppm/V), significant in high-value thick-film resistors.', standards: ['MIL-PRF-55342', 'MIL-STD-202'] },
    { term: 'TCR', expansion: 'Temperature Coefficient of Resistance', category: 'Reliability & Testing', definition: 'Resistance drift per °C (ppm/°C) over operating temperature; thin-film MIL-PRF-55342 parts achieve ±25 to ±50 ppm/°C.', standards: ['MIL-PRF-55342', 'MIL-PRF-83401'] },
    { term: 'DWV', expansion: 'Dielectric Withstanding Voltage (Hi-Pot)', category: 'Reliability & Testing', definition: 'High-voltage overpotential test (e.g., 2.5× Vr) verifying insulation integrity without arc-over or breakdown.', standards: ['MIL-STD-202', 'MIL-DTL-38999', 'MIL-PRF-123'] },
    { term: 'IR', expansion: 'Insulation Resistance', category: 'Reliability & Testing', definition: 'DC resistance measured across a dielectric or between isolated contacts/windings at +25 °C and +125 °C to catch leakage or contamination.', standards: ['MIL-STD-202', 'MIL-PRF-32535', 'MIL-DTL-38999'] },
    { term: 'HASL', expansion: 'Hot Air Solder Leveling', category: 'PCB & Assembly', definition: 'PCB surface finish coating pads with molten SnPb (or Pb-free) solder leveled by hot air knives; rugged but less flat than ENIG for fine pitch.', standards: ['IPC-6012', 'IPC-A-600', 'J-STD-003'] },
    { term: 'OSP', expansion: 'Organic Solderability Preservative', category: 'PCB & Assembly', definition: 'Thin organic tarnish-barrier finish over bare copper; low-cost and flat but has limited shelf life and degrades after multiple reflow cycles.', standards: ['IPC-6012', 'J-STD-003'] },
    { term: 'IMC', expansion: 'Intermetallic Compound', category: 'PCB & Assembly', definition: 'Metallurgical alloy layer (e.g., Cu₆Sn₅, Ni₃Sn₄, AuSn₄) formed at solder/pad interfaces; excessive thickness or Au embrittlement (>3 wt%) causes brittle joints.', standards: ['J-STD-001', 'NASA-STD-8739.6', 'IPC-A-610'] },
    { term: 'TML', expansion: 'Total Mass Loss (ASTM E595)', category: 'Space & Radiation', definition: 'Percentage of total specimen mass lost during 24-hr vacuum bakeout at +125 °C; standard spaceflight limit is TML ≤ 1.00%.', standards: ['ASTM E595', 'NASA SP-R-0022A', 'ECSS-Q-ST-70-02C'] },
    { term: 'CVCM', expansion: 'Collected Volatile Condensable Material', category: 'Space & Radiation', definition: 'Percentage of outgassed mass condensing on a +25 °C collector plate during ASTM E595 testing; standard spaceflight limit is CVCM ≤ 0.10%.', standards: ['ASTM E595', 'NASA SP-R-0022A', 'ECSS-Q-ST-70-02C'] },
    { term: 'WVR', expansion: 'Water Vapor Regained', category: 'Space & Radiation', definition: 'Mass of atmospheric moisture reabsorbed by a sample after ASTM E595 vacuum exposure, subtracted from TML when computing RML.', standards: ['ASTM E595', 'ECSS-Q-ST-70-02C'] },
    { term: 'FOD', expansion: 'Foreign Object Debris / Damage', category: 'Qualification & Supply Chain', definition: 'Unwanted loose particles, solder balls, wire clippings, or contamination capable of causing mechanical jamming or electrical shorts.', standards: ['NASA-STD-8739.6', 'SAE AS9100D'] },
    { term: 'SLDC', expansion: 'Special Lot Destructive / Diagnostic Control', category: 'Reliability & Testing', definition: 'MIL-STD-981 Space Class S requirement enforcing lot-by-lot destructive cross-sectioning and workmanship verification on flight magnetics.', standards: ['MIL-STD-981'] },
    { term: 'PRAM', expansion: 'Parameter Read-and-Record Analysis / Monitoring', category: 'Reliability & Testing', definition: 'Serialized pre- and post-stress measurement tracking parametric drift (Δ limits) across burn-in or life testing to catch incipient wear-out.', standards: ['MIL-PRF-38535', 'MIL-PRF-32700', 'MIL-STD-883'] },
    { term: 'EFT', expansion: 'Electrical Fast Transient / Burst', category: 'Avionics & Safety', definition: 'High-frequency repetitive switching-noise burst immunity test simulating inductive load switching and relay chatter.', standards: ['IEC 61000-4-4', 'RTCA DO-160G'] },
    { term: 'MM', expansion: 'Machine Model (ESD)', category: 'ESD & Protection', definition: 'Legacy 200 pF / 0 Ω ESD test model simulating discharge from conductive equipment; largely superseded by CDM (JS-002) for modern IC qualification.', standards: ['ESDA Standards & Technical Reports', 'JS-002-2025'] },
    { term: 'TLP', expansion: 'Transmission Line Pulsing', category: 'ESD & Protection', definition: 'High-current rectangular-pulse characterization method measuring snapback, holding voltage, and on-resistance of ESD protection clamps.', standards: ['ANSI/ESD STM5.5.1', 'JS-001'] },
    { term: 'FMEDA', expansion: 'Failure Modes, Effects, and Diagnostic Analysis', category: 'Automotive Quality', definition: 'Quantitative hardware safety analysis computing SPFM, LFM, and PMHF metrics for ISO 26262 ASIL and DO-254 certification.', standards: ['ISO 26262:2018', 'SAE ARP4761A'] },
    { term: 'RMA', expansion: 'Return Material Authorization', category: 'Qualification & Supply Chain', definition: 'Formal supplier return and failure-analysis workflow initiated when incoming, screening, or field hardware exhibits nonconformance.', standards: ['SAE AS9100D', 'SAE AS5553'] }
  ];

  var FAILURE_TEST_MATCHER = [
    {
      id: 'thermal-cycling',
      category: 'Thermal & Moisture',
      mechanism: 'Thermal Cycling & Solder-Joint Fatigue',
      symptoms: 'Cracked BGA/QFN solder joints, PTH barrel fatigue, CTE mismatch delamination under repeated temperature swings.',
      environments: 'Avionics bays, under-hood automotive, orbital day/night temperature cycles',
      keywords: 'thermal shock temperature cycling cte solder fatigue bga crack blr',
      standards: [
        { number: 'JESD22-A104F.01', role: 'Component temperature cycling test method' },
        { number: 'IPC-9701', role: 'Board-level surface-mount solder attachment reliability' },
        { number: 'AEC-Q007', role: 'Automotive board-level reliability (BLR) temperature cycling' },
        { number: 'MIL-STD-883', role: 'Military microcircuit thermal shock & cycling methods' },
        { number: 'AEC-Q100', role: 'Automotive IC temperature cycling qualification' }
      ]
    },
    {
      id: 'humidity-hast',
      category: 'Thermal & Moisture',
      mechanism: 'Biased Humidity, Corrosion & HAST',
      symptoms: 'Bond-pad corrosion, Cu-wire intermetallic degradation, dendritic growth, or leakage drift under heat + humidity + electrical bias.',
      environments: 'Humid terrestrial, maritime, non-hermetic plastic packages',
      keywords: 'hast humidity corrosion dendrite moisture bias autoclave copper wire',
      standards: [
        { number: 'JESD22-A110E.01', role: 'Highly accelerated temperature & humidity stress test (HAST)' },
        { number: 'AEC-Q006', role: 'Copper wire-bond corrosion & HAST stress requirements' },
        { number: 'NASA-STD-6012', role: 'Corrosion protection for spaceflight hardware' },
        { number: 'AEC-Q100', role: 'Automotive biased humidity qualification' }
      ]
    },
    {
      id: 'moisture-msl',
      category: 'Thermal & Moisture',
      mechanism: 'Moisture Sensitivity, Popcorning & Reflow Preconditioning',
      symptoms: 'Package cracking, internal delamination during reflow soldering, expired floor life after opening dry-pack bags.',
      environments: 'SMT assembly lines, lead-free 260°C reflow profiles, storage & baking',
      keywords: 'msl msd moisture popcorn reflow bake dry pack preconditioning',
      standards: [
        { number: 'J-STD-020F', role: 'MSL classification for non-hermetic SMDs' },
        { number: 'J-STD-033D', role: 'Handling, floor life, dry-pack & bake controls' },
        { number: 'JESD22-A113J', role: 'SMD preconditioning prior to reliability testing' },
        { number: 'IPC-1602', role: 'Bare printed board moisture & storage handling' }
      ]
    },
    {
      id: 'esd-protection',
      category: 'Electrical & ESD',
      mechanism: 'Electrostatic Discharge (CDM / HBM & Facility Control)',
      symptoms: 'Latent gate-oxide rupture, pin leakage, or dead-on-arrival CMOS devices during automated handling or bench assembly.',
      environments: 'SMT pick-and-place, test fixtures, assembly benches, packaging',
      keywords: 'esd cdm hbm static discharge grounding wrist strap ionization',
      standards: [
        { number: 'JS-002-2025', role: 'Device-level Charged Device Model (CDM) test' },
        { number: 'ANSI/ESD S20.20-2021', role: 'Facility ESD control program requirements' },
        { number: 'MIL-STD-1686C', role: 'Military ESD control program standard' },
        { number: 'NASA-HDBK-8739.21', role: 'NASA ESD control workmanship manual' },
        { number: 'ESDA Standards & Technical Reports', role: 'HBM, CDM & system-level ESD catalog' }
      ]
    },
    {
      id: 'emi-power-transients',
      category: 'Electrical & ESD',
      mechanism: 'EMI / EMC, Lightning, HIRF & Power-Bus Transients',
      symptoms: 'Conducted/radiated emissions failures, RF upset, lightning surge damage, vehicle load-dump/cranking resets, or 28 V / 115 V bus dropout.',
      environments: 'Military aircraft, ground vehicles, avionics racks, automotive 12 V / 24 V ECUs',
      keywords: 'emi emc ce102 re102 rs103 cs114 lightning hirf emp load dump cranking 28v 115v surge transient',
      standards: [
        { number: 'MIL-STD-461G', role: 'Equipment-level conducted & radiated EMI emissions/susceptibility' },
        { number: 'MIL-STD-464D', role: 'Platform-level E3, lightning, EMP & HIRF requirements' },
        { number: 'MIL-STD-704F', role: 'Aircraft 28 VDC / 270 VDC / 115 VAC electric power limits' },
        { number: 'MIL-STD-1275F', role: 'Military ground-vehicle 28 VDC cranking, surge & spike limits' },
        { number: 'RTCA DO-160G', role: 'Airborne EMI, HIRF, lightning & power-input qualification' },
        { number: 'ISO 16750', role: 'Automotive ECU electrical loads (load dump, jump start, cranking)' },
        { number: 'ISO 7637', role: 'Automotive fast conducted transient pulse immunity' }
      ]
    },
    {
      id: 'htol-burnin',
      category: 'Electrical & ESD',
      mechanism: 'High-Temperature Operating Life (HTOL) & Infant-Mortality Burn-In',
      symptoms: 'Early-life failures, gate-oxide breakdown, electromigration, or parametric drift under sustained bias and heat.',
      environments: 'Mission-critical continuous operation, high-junction-temperature ICs',
      keywords: 'htol tbol burn-in operating life wearout electromigration infant mortality mtbf pat',
      standards: [
        { number: 'JESD22-A108G', role: 'Temperature, bias & operating life test method' },
        { number: 'MIL-PRF-38535', role: 'QML Class Q & Class V burn-in and life test requirements' },
        { number: 'MIL-STD-883', role: 'Military steady-state life and burn-in screening' },
        { number: 'AEC-Q001 / Q002 / Q003', role: 'Part Average Testing (PAT) & statistical outlier removal' },
        { number: 'MIL-HDBK-217F', role: 'Parts-stress reliability & MTBF prediction guidance' }
      ]
    },
    {
      id: 'spacecraft-charging',
      category: 'Space & Radiation',
      mechanism: 'Spacecraft Charging, High-Voltage Corona & Paschen Breakdown',
      symptoms: 'Arcing in partial vacuum, surface/internal dielectric discharge in GEO/LEO plasma, grounding loop noise.',
      environments: 'LEO/GEO plasma, launch depressurization, high-voltage power supplies',
      keywords: 'paschen corona arcing charging plasma grounding bonding high voltage',
      standards: [
        { number: 'NASA-HDBK-4007', role: 'High-voltage Paschen and corona design handbook' },
        { number: 'NASA-HDBK-4002', role: 'Mitigating in-space charging effects' },
        { number: 'NASA-STD-4005', role: 'LEO spacecraft charging design standard' },
        { number: 'NASA-STD-4003', role: 'Electrical bonding for launch vehicles & spacecraft' }
      ]
    },
    {
      id: 'radiation-eee',
      category: 'Space & Radiation',
      mechanism: 'Space Radiation (TID, ELDRS, SEE) & Flight EEE Parts Assurance',
      symptoms: 'Threshold voltage drift, single-event upset/latchup, bipolar low-dose-rate degradation, derating violations, or COTS upscreening.',
      environments: 'Orbital, deep-space, nuclear, high-altitude avionics',
      keywords: 'radiation tid eldrs see seu sel rha spaceflight eee parts screening derating cots ecss escc',
      standards: [
        { number: 'MIL-PRF-38535', role: 'QML Class V & RHA microcircuit qualification' },
        { number: 'NASA EEE-INST-002', role: 'GSFC Level 1–3 EEE screening, qualification & derating' },
        { number: 'NASA-STD-8739.10', role: 'NASA EEE parts assurance standard' },
        { number: 'ECSS-Q-ST-60C Rev.4', role: 'European/ESA spaceflight EEE component assurance' },
        { number: 'ECSS-Q-ST-60-13C Rev.2', role: 'European/ESA commercial (COTS) EEE parts for space' },
        { number: 'ESA ESCC Specifications (ESCIES)', role: 'ESA qualified space parts & QPL/QML catalog' }
      ]
    },
    {
      id: 'outgassing-materials',
      category: 'Space & Radiation',
      mechanism: 'Outgassing, Flammability & Atomic Oxygen Erosion',
      symptoms: 'Optical contamination from volatile condensable materials (CVCM), crew-cabin flammability risk, polymer erosion in LEO.',
      environments: 'Vacuum, crewed spacecraft cabins, LEO external surfaces',
      keywords: 'outgassing cvcm tml flammability atomic oxygen polymers materials',
      standards: [
        { number: 'NASA-STD-6001', role: 'Flammability, offgassing & compatibility test procedures' },
        { number: 'NASA-HDBK-6024', role: 'Spacecraft polymers atomic oxygen durability' },
        { number: 'NASA-STD-6016', role: 'Materials & processes requirements for spacecraft' }
      ]
    },
    {
      id: 'vibroacoustic-loads',
      category: 'Mechanical & Structural',
      mechanism: 'Launch Vibration, Acoustic Noise, Shock & Environmental Tailoring',
      symptoms: 'Resonant fatigue, heavy component lead fracture, fastener loosening, salt-fog/sand ingress, or acoustic excitation.',
      environments: 'Rocket launch, military/civil aircraft, tactical ground vehicles, random vibration & pyroshock',
      keywords: 'vibration acoustic random sine shock dfat payload structural loads altitude salt fog 810 do-160',
      standards: [
        { number: 'MIL-STD-810H', role: 'DoD shock, vibration, altitude, thermal & climatic tailoring' },
        { number: 'RTCA DO-160G', role: 'Airborne equipment vibration, shock, altitude & environmental tests' },
        { number: 'NASA-STD-7001', role: 'Payload vibroacoustic test criteria' },
        { number: 'NASA-STD-7002', role: 'Payload test requirements' },
        { number: 'NASA-HDBK-7010', role: 'Direct Field Acoustic Testing (DFAT)' },
        { number: 'ISO 16750', role: 'Automotive ECU mechanical vibration, shock & climatic testing' }
      ]
    },
    {
      id: 'fracture-nde',
      category: 'Mechanical & Structural',
      mechanism: 'Fracture Control, NDE & Threaded Fastener Integrity',
      symptoms: 'Crack propagation in pressure vessels or primary structures, bolt preload loss, undetected subsurface material flaws.',
      environments: 'Crewed spaceflight structures, pressure systems, safety-critical mounts',
      keywords: 'fracture crack nde inspection fasteners bolts torque safety factor',
      standards: [
        { number: 'NASA-STD-5019', role: 'Fracture control requirements for spaceflight hardware' },
        { number: 'NASA-STD-5009', role: 'NDE requirements for fracture-critical metallic components' },
        { number: 'NASA-STD-5020', role: 'Threaded fastening systems in spaceflight hardware' },
        { number: 'NASA-STD-5001', role: 'Structural design and test factors of safety' }
      ]
    },
    {
      id: 'tin-whiskers-leadfree',
      category: 'Materials & Processes',
      mechanism: 'Tin Whiskers & Mixed Lead-Free / SnPb Solder Reliability',
      symptoms: 'Spontaneous pure-tin metallic whiskers causing intermittent or hard shorts, brittle mixed-alloy SAC/SnPb joints, voiding.',
      environments: 'Long-life aerospace, defense, spaceflight, and high-reliability electronics',
      keywords: 'tin whisker pure tin lead-free pb-free sac snpb lfcp hot solder dip mitigation',
      standards: [
        { number: 'SAE GEIA-STD-0005-2', role: 'Tin-whisker mitigation control levels & strategies' },
        { number: 'SAE GEIA-STD-0005-1B', role: 'Lead-Free Control Plan (LFCP) for aerospace & defense' },
        { number: 'J-STD-001', role: 'Soldered electronic assembly alloy & process requirements' },
        { number: 'NASA NEPP', role: 'Tin-whisker & Pb-free reliability research publications' }
      ]
    },
    {
      id: 'counterfeit-supply-chain',
      category: 'Qualification & Supply Chain',
      mechanism: 'Suspect / Counterfeit EEE Parts & Supply-Chain Authenticity',
      symptoms: 'Remarked/blacktopped packages, mismatched die/date codes, non-franchised broker risk, missing OCM traceability, or DMSMS alerts.',
      environments: 'Defense, aerospace, spaceflight, and legacy sustainment procurement',
      keywords: 'counterfeit suspect broker remarking blacktop x-ray decap dfars traceability dmsms gidep',
      standards: [
        { number: 'SAE AS5553', role: 'OEM counterfeit electronic parts avoidance & disposition' },
        { number: 'SAE AS6081', role: 'Independent distributor counterfeit avoidance & verification' },
        { number: 'SAE AS6496', role: 'Authorized/franchised distributor chain-of-custody controls' },
        { number: 'SAE AS6171B', role: 'Lab test methods (EVI, X-ray, XRF, decap, SEM) for suspect parts' },
        { number: 'SAE AS6174B', role: 'Counterfeit avoidance for non-electronic/mechanical materiel' },
        { number: 'GIDEP', role: 'Official suspect-counterfeit & component failure alert exchange' }
      ]
    },
    {
      id: 'safety-certification',
      category: 'Avionics & Safety',
      mechanism: 'System Safety, Airborne Certification (DAL) & Automotive Functional Safety (ASIL)',
      symptoms: 'Certification evidence for FPGAs/ASICs/firmware, FHA/FMEA/FTA hazard mitigation, ADAS perception limits (SOTIF), or ECU cybersecurity.',
      environments: 'Civil/military aircraft, unmanned systems, ADAS & safety-critical automotive ECUs',
      keywords: 'safety certification do-254 do-178 arp4754 arp4761 dal asil sotif tara cybersecurity 26262 882',
      standards: [
        { number: 'SAE ARP4754B', role: 'Aircraft/system development assurance & DAL allocation' },
        { number: 'SAE ARP4761A', role: 'Airborne safety assessment (FHA, PSSA, SSA, FTA, FMEA, CCA)' },
        { number: 'RTCA DO-254', role: 'Airborne electronic hardware (FPGA/ASIC/PLD) assurance' },
        { number: 'RTCA DO-178C', role: 'Airborne software certification assurance (with DO-330 tools)' },
        { number: 'MIL-STD-882E', role: 'DoD system safety hazard analysis & risk classification' },
        { number: 'ISO 26262:2018', role: 'Automotive functional safety (ASIL A–D, SPFM/LFM/PMHF)' },
        { number: 'ISO 21448:2022', role: 'Automotive SOTIF (perception & intended functionality safety)' },
        { number: 'ISO/SAE 21434:2021', role: 'Automotive cybersecurity engineering & TARA' }
      ]
    },
    {
      id: 'additive-mfg',
      category: 'Materials & Processes',
      mechanism: 'Additive Manufacturing (3D-Printed Flight Metal / Polymer Parts)',
      symptoms: 'Porosity, anisotropic strength, powder contamination, lack of lot traceability in LPBF/AM hardware.',
      environments: 'Spaceflight brackets, propulsion components, custom thermal structures',
      keywords: 'additive manufacturing 3d printing lpbf powder metal fatigue qualification',
      standards: [
        { number: 'NASA-STD-6030', role: 'Additive manufacturing requirements for spaceflight systems' },
        { number: 'NASA-STD-6033', role: 'Additive manufacturing equipment & facility control' },
        { number: 'NASA-HDBK-5026', role: 'Strength, fatigue & fracture guidance for AM hardware' }
      ]
    },
    {
      id: 'pcb-fab-finishes',
      category: 'Workmanship & Assembly',
      mechanism: 'Bare PCB Fabrication, Black Pad, Microvias & High-Frequency Loss',
      symptoms: 'ENIG black pad brittle joints, HDI microvia separation, delamination, impedance drift, laminate CAF.',
      environments: 'Rigid, flex/rigid-flex, HDI, RF/microwave boards',
      keywords: 'pcb bare board enig enepig black pad microvia hdi laminate flex rf ecss',
      standards: [
        { number: 'IPC-6012', role: 'Rigid PCB qualification and performance' },
        { number: 'IPC-A-600', role: 'Bare printed board visual acceptability' },
        { number: 'IPC-4552', role: 'ENIG surface finish specification' },
        { number: 'IPC-4556', role: 'ENEPIG surface finish specification' },
        { number: 'MIL-PRF-31032', role: 'Military QML printed board performance spec' },
        { number: 'ECSS-Q-ST-70-60C Rev.1', role: 'European spaceflight PCB qualification & procurement' }
      ]
    },
    {
      id: 'assembly-workmanship',
      category: 'Workmanship & Assembly',
      mechanism: 'Soldered Assembly, Conformal Coating, Harnesses & Rework',
      symptoms: 'Insufficient solder fillet, BGA/QFN voiding, conformal coat bubbling/dewetting, wire crimp pull failure, field rework.',
      environments: 'Class 2/3 production lines, flight electronics assembly, harness shops',
      keywords: 'solder assembly inspection conformal coating harness crimp rework repair ecss fair',
      standards: [
        { number: 'J-STD-001', role: 'Soldered electrical & electronic assembly process requirements' },
        { number: 'IPC-A-610', role: 'Visual acceptability of electronic assemblies' },
        { number: 'IPC/WHMA-A-620', role: 'Cable & wire harness workmanship and acceptance' },
        { number: 'IPC-CC-830', role: 'Conformal coating qualification' },
        { number: 'IPC-7711/7721', role: 'Controlled rework, modification & repair procedures' },
        { number: 'NASA-STD-8739.1', role: 'NASA polymeric application / conformal coating' },
        { number: 'ECSS-Q-ST-70-61C', role: 'European spaceflight high-reliability SMT & THT assembly' }
      ]
    },
    {
      id: 'automotive-qual',
      category: 'Materials & Processes',
      mechanism: 'Automotive Component Qualification & Aerospace/Auto Quality Systems',
      symptoms: 'Zero-defect supplier audits, FAIR/PPAP production approval, stress-test qualification across ICs, optoelectronics, MEMS, MCMs, and passives.',
      environments: 'Automotive cabin, powertrain, EV/ADAS systems, aerospace production lines',
      keywords: 'automotive aerospace aec q100 q101 q102 q103 q104 q200 q006 q007 iatf 16949 as9100 as9102 as9145 ppap fair apqp fmea quality',
      standards: [
        { number: 'AEC-Q100', role: 'Automotive IC stress-test qualification (Rev J1)' },
        { number: 'AEC-Q101', role: 'Automotive discrete semiconductor qualification' },
        { number: 'AEC-Q102', role: 'Automotive optoelectronics & OE-MCM qualification' },
        { number: 'AEC-Q103', role: 'Automotive MEMS pressure & microphone sensor qualification' },
        { number: 'AEC-Q104', role: 'Automotive multichip module (MCM) qualification' },
        { number: 'AEC-Q200', role: 'Automotive passive component qualification' },
        { number: 'IATF 16949:2016', role: 'Automotive quality management system standard' },
        { number: 'SAE AS9100D', role: 'Aerospace QMS (paired with AS9102C FAIR & AS9145 APQP/PPAP)' }
      ]
    }
  ];

  var DLA_DOCUMENT_AUTHORITY = [
    {
      type: 'PRF',
      codeLabel: 'MIL-PRF',
      name: 'Performance Specification',
      tier: 'Tier 1 · Governing Military Specs & Standards',
      authority: 'Highest preference for new military designs (per DoD acquisition reform)',
      whenToUse: 'Defines required performance, verification, and QML/QPL qualification without dictating internal manufacturing recipes (e.g., MIL-PRF-38535, MIL-PRF-31032, MIL-PRF-19500).'
    },
    {
      type: 'STD',
      codeLabel: 'MIL-STD',
      name: 'Military Standard',
      tier: 'Tier 1 · Governing Military Specs & Standards',
      authority: 'Mandatory when invoked by contract or governing specification',
      whenToUse: 'Establishes uniform engineering test methods, design criteria, and processes across programs (e.g., MIL-STD-883 microcircuit test methods, MIL-STD-750).'
    },
    {
      type: 'DTL',
      codeLabel: 'MIL-DTL',
      name: 'Detail Specification',
      tier: 'Tier 1 · Governing Military Specs & Standards',
      authority: 'Binding design & interchangeability control',
      whenToUse: 'Specifies exact materials, dimensions, and construction where strict physical or electrical interchangeability is required (e.g., circular connectors, cables).'
    },
    {
      type: 'MIL',
      codeLabel: 'MIL-x',
      name: 'Legacy Military Specification',
      tier: 'Tier 1 · Governing Military Specs & Standards',
      authority: 'Legacy specs (many transitioned to MIL-PRF or MIL-DTL)',
      whenToUse: 'Older single-letter military specifications (MIL-M, MIL-C, MIL-R) still referenced on legacy sustainment drawings; check DLA page for superseding PRF/DTL.'
    },
    {
      type: 'FSP',
      codeLabel: 'FED-SPEC',
      name: 'Federal Specification',
      tier: 'Tier 1 · Governing Military Specs & Standards',
      authority: 'Civilian & defense cross-agency federal spec',
      whenToUse: 'Used for common commercial-style hardware, materials, and supplies shared across multiple U.S. federal agencies.'
    },
    {
      type: 'FST',
      codeLabel: 'FED-STD',
      name: 'Federal Standard',
      tier: 'Tier 1 · Governing Military Specs & Standards',
      authority: 'Cross-agency federal engineering standard',
      whenToUse: 'Standardized federal test methods, tolerances, or engineering practices used across government agencies.'
    },
    {
      type: 'SMD',
      codeLabel: '5962-xxxxx',
      name: 'Standard Microcircuit Drawing',
      tier: 'Tier 2 · Qualified Part & Engineering Drawings',
      authority: 'Preferred multi-source DLA part drawing for microcircuits (FSC 5962)',
      whenToUse: 'Primary procurement drawing for QML Class Q/V/Y/T/N microcircuits and radiation-hardened ICs. Preferred over VIDs and custom SCDs.'
    },
    {
      type: 'Drawing',
      codeLabel: 'DSCCdwg',
      name: 'DLA Weapons Support Drawing',
      tier: 'Tier 2 · Qualified Part & Engineering Drawings',
      authority: 'DLA-controlled part drawing for non-SMD electronic parts',
      whenToUse: 'Used for qualified resistors, capacitors, EMI filters, relays, and connectors when no full MIL spec sheet exists.'
    },
    {
      type: 'MS',
      codeLabel: 'MS',
      name: 'Military Sheet Form Standard',
      tier: 'Tier 2 · Qualified Part & Engineering Drawings',
      authority: 'Standardized hardware/component mechanical & part-number sheet',
      whenToUse: 'Defines standardized mechanical hardware, terminals, connectors, and mounting parts with direct MS part numbers.'
    },
    {
      type: 'AN',
      codeLabel: 'AN',
      name: 'Air Force / Navy Aeronautical Standard',
      tier: 'Tier 2 · Qualified Part & Engineering Drawings',
      authority: 'Legacy aerospace standard hardware drawings',
      whenToUse: 'Classic aeronautical fittings, fasteners, and electrical hardware still widely maintained on aircraft and defense sustainment BOMs.'
    },
    {
      type: 'AA',
      codeLabel: 'A-A (CID)',
      name: 'Commercial Item Description',
      tier: 'Tier 3 · Commercial, Industry & Vendor-Controlled',
      authority: 'Preferred over MIL specs for commercial-grade items',
      whenToUse: 'Concise procurement description for commercial off-the-shelf items where military-unique screening is not needed.'
    },
    {
      type: 'NGS',
      codeLabel: 'NGS',
      name: 'Non-Government Standard Adoption Notice',
      tier: 'Tier 3 · Commercial, Industry & Vendor-Controlled',
      authority: 'DoD endorsement of industry standards (IPC, SAE, ASTM, ANSI)',
      whenToUse: 'Confirms formal DoD adoption of a commercial industry standard (and any DoD tailoring notes) for defense contracts.'
    },
    {
      type: 'VID',
      codeLabel: 'VID',
      name: 'Vendor Item Drawing',
      tier: 'Tier 3 · Commercial, Industry & Vendor-Controlled',
      authority: 'Single-vendor configuration control (lower assurance than SMD)',
      whenToUse: 'Captures a specific commercial vendor’s part configuration when no QML/SMD exists; verify supplier change-notification and lot screening.'
    },
    {
      type: 'HB',
      codeLabel: 'MIL-HDBK',
      name: 'Military Handbook',
      tier: 'Tier 4 · Guidance, Forms & Technical Studies',
      authority: 'Guidance only — never cite as a binding requirement',
      whenToUse: 'Engineering best practices, reliability prediction guidance, and background design data for reference only.'
    },
    {
      type: 'SBP',
      codeLabel: 'SBP',
      name: 'SMD Boiler Plate & Certificate Forms',
      tier: 'Tier 4 · Guidance, Forms & Technical Studies',
      authority: 'Administrative templates for SMD preparation & CoCs',
      whenToUse: 'Standard boilerplate templates and Certificates of Compliance associated with Standard Microcircuit Drawings.'
    },
    {
      type: 'ZZZ',
      codeLabel: 'EP Study',
      name: 'EP Study / Miscellaneous Document',
      tier: 'Tier 4 · Guidance, Forms & Technical Studies',
      authority: 'Informational engineering studies & miscellaneous notices',
      whenToUse: 'DLA engineering practice studies, technical reports, and miscellaneous supporting documentation.'
    }
  ];

  var STANDARD_EQUIVALENCY_MATRIX = [
    {
      domain: 'Microcircuits (ICs)',
      note: 'Qualified IC screening, QML manufacturing & radiation assurance',
      dod: ['MIL-PRF-38535', 'MIL-STD-883'],
      nasa: ['NASA-STD-8739.10', 'NASA EEE-INST-002', 'NASA NPSL'],
      ecss: ['ECSS-Q-ST-60C Rev.4', 'ECSS-Q-ST-60-13C Rev.2', 'ESA ESCC Specifications (ESCIES)'],
      ipcJedec: ['JESD22-A108G', 'JESD22-A104F.01', 'JESD22-A110E.01'],
      autoAvionics: ['AEC-Q100', 'AEC-Q104', 'SAE GEIA-STD-0002-1']
    },
    {
      domain: 'Discrete Semiconductors',
      note: 'Diodes, MOSFETs, BJTs, IGBTs & optoelectronics',
      dod: ['MIL-PRF-19500', 'MIL-STD-750'],
      nasa: ['NASA EEE-INST-002', 'NASA-STD-8739.10'],
      ecss: ['ECSS-Q-ST-60C Rev.4', 'ESA ESCC Specifications (ESCIES)'],
      ipcJedec: ['JESD22-A108G', 'JESD22-A104F.01'],
      autoAvionics: ['AEC-Q101', 'AEC-Q102', 'AEC-Q006']
    },
    {
      domain: 'Bare Printed Circuit Boards',
      note: 'Rigid, flex/rigid-flex, HDI qualification & design rules',
      dod: ['MIL-PRF-31032', 'MIL-PRF-55110'],
      nasa: ['NASA-STD-8739.6', 'IPC-6012ES'],
      ecss: ['ECSS-Q-ST-70-60C Rev.1', 'ECSS-Q-ST-70-12C Rev.1'],
      ipcJedec: ['IPC-6012', 'IPC-6013', 'IPC-A-600', 'IPC-2221', 'IPC-4761'],
      autoAvionics: ['IPC-6012EA', 'IPC-6012ES', 'AEC-Q007']
    },
    {
      domain: 'Soldering & Electronic Assembly',
      note: 'SMT/THT soldering process, visual acceptance & conformal coating',
      dod: ['J-STD-001', 'IPC-A-610', 'IPC-CC-830'],
      nasa: ['NASA-STD-8739.6', 'NASA-STD-8739.1', 'J-STD-001ES'],
      ecss: ['ECSS-Q-ST-70-61C'],
      ipcJedec: ['J-STD-001', 'IPC-A-610', 'IPC-7711/7721', 'J-STD-020F'],
      autoAvionics: ['J-STD-001', 'IPC-A-610', 'AEC-Q007']
    },
    {
      domain: 'Cable & Wire Harnesses',
      note: 'Crimping, shielding, strain relief & flight harness workmanship',
      dod: ['IPC/WHMA-A-620'],
      nasa: ['NASA-STD-8739.4', 'NASA-STD-8739.5', 'IPC/WHMA-A-620ES'],
      ecss: ['ECSS-Q-ST-70-61C'],
      ipcJedec: ['IPC/WHMA-A-620', 'IPC/WHMA-A-620ES'],
      autoAvionics: ['IPC/WHMA-A-620']
    },
    {
      domain: 'Environmental (Shock, Vibration, Thermal)',
      note: 'Climatic, dynamic vibration, pyroshock, altitude & acoustic qualification',
      dod: ['MIL-STD-810H', 'MIL-STD-883'],
      nasa: ['NASA-STD-7001', 'NASA-STD-7002', 'NASA-HDBK-7010'],
      ecss: ['ECSS-Q-ST-60C Rev.4'],
      ipcJedec: ['JESD22-A104F.01', 'IPC-9701'],
      autoAvionics: ['RTCA DO-160G', 'ISO 16750']
    },
    {
      domain: 'EMI / EMC, Lightning & HIRF',
      note: 'Conducted/radiated emissions, RF immunity, lightning & platform E3',
      dod: ['MIL-STD-461G', 'MIL-STD-464D'],
      nasa: ['NASA-STD-4003', 'NASA-HDBK-4002', 'NASA-STD-4005'],
      ecss: ['ECSS-Q-ST-60C Rev.4'],
      ipcJedec: ['JESD22-A113J'],
      autoAvionics: ['RTCA DO-160G', 'ISO 7637']
    },
    {
      domain: 'Power-Bus Quality & Transients',
      note: '28 VDC / 115 VAC / 12 V / 24 V bus limits, cranking, spikes & load dump',
      dod: ['MIL-STD-704F', 'MIL-STD-1275F'],
      nasa: ['NASA-HDBK-4007'],
      ecss: ['ECSS-Q-ST-60C Rev.4'],
      ipcJedec: ['IPC-2152'],
      autoAvionics: ['RTCA DO-160G', 'ISO 16750', 'ISO 7637']
    },
    {
      domain: 'ESD Control & Device Sensitivity',
      note: 'Facility ESD programs and HBM / CDM component sensitivity tests',
      dod: ['MIL-STD-1686C', 'ANSI/ESD S20.20-2021'],
      nasa: ['NASA-HDBK-8739.21'],
      ecss: ['ECSS-Q-ST-60C Rev.4'],
      ipcJedec: ['JS-002-2025', 'ANSI/ESD S20.20-2021', 'ESDA Standards & Technical Reports'],
      autoAvionics: ['AEC-Q100', 'AEC-Q101', 'ANSI/ESD S20.20-2021']
    },
    {
      domain: 'Quality Management & Production Approval',
      note: 'Sector QMS, First Article Inspection (FAIR) & APQP / PPAP',
      dod: ['SAE AS9100D', 'SAE AS9102C'],
      nasa: ['NASA-HDBK-8739.18'],
      ecss: ['ECSS-Q-ST-60C Rev.4'],
      ipcJedec: ['IPC-1782'],
      autoAvionics: ['IATF 16949:2016', 'AIAG Core Tools', 'SAE AS9145', 'AEC-Q004']
    },
    {
      domain: 'System Safety, Airborne DAL & Functional Safety',
      note: 'Hazard analysis, FPGA/ASIC/software assurance, ASIL, SOTIF & cybersecurity',
      dod: ['MIL-STD-882E', 'MIL-HDBK-217F'],
      nasa: ['NASA-STD-8739.10'],
      ecss: ['ECSS-Q-ST-60-03C / ECSS-E-ST-20-40C'],
      ipcJedec: ['IPC-1782'],
      autoAvionics: ['SAE ARP4754B', 'SAE ARP4761A', 'RTCA DO-254', 'RTCA DO-178C', 'ISO 26262:2018', 'ISO 21448:2022', 'ISO/SAE 21434:2021']
    },
    {
      domain: 'Counterfeit Parts & Lead-Free / Tin Whiskers',
      note: 'Authentic procurement, suspect-part lab testing & pure-tin mitigation',
      dod: ['SAE AS5553', 'SAE AS6171B', 'GIDEP'],
      nasa: ['NASA NEPP', 'J-STD-001ES'],
      ecss: ['ECSS-Q-ST-60C Rev.4', 'ECSS-Q-ST-70-61C'],
      ipcJedec: ['IPC-4554', 'IPC-1752A', 'IPC-1782'],
      autoAvionics: ['SAE AS6081', 'SAE AS6496', 'SAE GEIA-STD-0005-1B', 'SAE GEIA-STD-0005-2']
    }
  ];

  var ENGINEERING_CHEAT_SHEETS = {
    assuranceTiers: [
      {
        tier: 'QML Class V',
        spec: 'MIL-PRF-38535',
        packageType: 'Hermetic ceramic / metal',
        screening: '100% wafer lot acceptance, PIND, X-ray, 240 hr burn-in, Group A/B/C/D, optional RHA',
        typicalUse: 'Class A / flagship spaceflight & crewed missions (highest heritage)'
      },
      {
        tier: 'QML Class Y',
        spec: 'MIL-PRF-38535',
        packageType: 'Non-hermetic ceramic (flip-chip / column grid)',
        screening: 'Space-level wafer/lot controls & burn-in tailored for high-pin-count non-hermetic ceramic packages',
        typicalUse: 'High-density spaceflight FPGAs, processors & ASICs'
      },
      {
        tier: 'QML Class Q',
        spec: 'MIL-PRF-38535',
        packageType: 'Hermetic ceramic / metal',
        screening: '100% MIL-STD-883 Class B screening, 160 hr burn-in, QML technology-flow verification',
        typicalUse: 'Military avionics, defense tactical systems & Class B/C space (with upscreening)'
      },
      {
        tier: 'QML Class T',
        spec: 'MIL-PRF-38535',
        packageType: 'Plastic (PEM) — radiation-tolerant',
        screening: 'QML plastic flow with lot-specific radiation & reliability monitoring for lower-cost space',
        typicalUse: 'LEO constellations, Class C/D space & NewSpace missions'
      },
      {
        tier: 'QML Class N / P',
        spec: 'MIL-PRF-38535',
        packageType: 'Plastic encapsulated (PEM)',
        screening: 'QML-controlled plastic encapsulation with military temperature/screening flows',
        typicalUse: 'Defense & ruggedized terrestrial/airborne hardware where hermetic isn’t required'
      },
      {
        tier: 'NASA EEE-INST-002 Level 1',
        spec: 'NASA EEE-INST-002',
        packageType: 'Hermetic (preferred)',
        screening: 'Lowest risk: QML-V / JANS equivalents, full DPA, lot-specific RHA, strict derating',
        typicalUse: 'High-value, long-life (>5 yr), non-repairable NASA flight missions'
      },
      {
        tier: 'NASA EEE-INST-002 Level 2',
        spec: 'NASA EEE-INST-002',
        packageType: 'Hermetic or qualified PEM',
        screening: 'Moderate risk: QML-Q / JANTXV equivalents + mission-tailored DPA & radiation evaluation',
        typicalUse: 'Medium-duration (2–5 yr) robotic spacecraft & Class B/C payloads'
      },
      {
        tier: 'NASA EEE-INST-002 Level 3',
        spec: 'NASA EEE-INST-002',
        packageType: 'MIL-grade or upscreened COTS / AEC-Q',
        screening: 'Higher risk acceptable: commercial/automotive baseline + lot screening, bake, radiation check',
        typicalUse: 'Short-duration CubeSats, tech demos & Class D missions (cf. ECSS-Q-ST-60-13C)'
      }
    ],
    rhaLevels: [
      { code: '-', dose: 'None specified', note: 'No lot TID radiation hardness assurance' },
      { code: 'M', dose: '3 krad(Si)', note: 'Low-Earth orbit / benign radiation environment' },
      { code: 'D', dose: '10 krad(Si)', note: 'Short LEO or shielded avionics' },
      { code: 'P', dose: '30 krad(Si)', note: 'Standard LEO / MEO missions' },
      { code: 'L', dose: '50 krad(Si)', note: 'Extended LEO / moderate GEO' },
      { code: 'R', dose: '100 krad(Si)', note: 'Common GEO & deep-space baseline' },
      { code: 'F', dose: '300 krad(Si)', note: 'High-dose GEO / MEO / tactical nuclear' },
      { code: 'G', dose: '500 krad(Si)', note: 'Severe Jovian / strategic radiation' },
      { code: 'H', dose: '1 Mrad(Si)', note: 'Extreme strategic & outer-planet environments' }
    ],
    ipcClasses: [
      {
        criterion: 'Target product & reliability',
        class1: 'General consumer electronics where cosmetic/long-term life is secondary',
        class2: 'Dedicated service (industrial, telecom, commercial servers) — long life desired, uninterrupted service not critical',
        class3: 'High-reliability / harsh environment (defense, avionics, medical life-support) — zero-downtime operation critical',
        space: 'Space & military avionics (IPC-6012ES / J-STD-001ES) — non-repairable flight hardware, extreme thermal/vacuum/vibration'
      },
      {
        criterion: 'Annular ring & breakout (IPC-6012)',
        class1: 'Up to 180° breakout allowed if conductor width maintained',
        class2: 'Up to 90° breakout allowed on external/internal lands',
        class3: 'Zero breakout permitted; min 50 µm (2 mil) external / 25 µm (1 mil) internal annular ring',
        space: 'Zero breakout + stricter microsection coupon verification per lot/panel & tighter dielectric spacing'
      },
      {
        criterion: 'PTH solder barrel fill (J-STD-001 / A-610)',
        class1: 'Wetting present; minimal vertical fill required',
        class2: '≥ 50% vertical barrel fill (or 75% for certain thermal loads)',
        class3: '≥ 75% vertical barrel fill with 360° circumferential wetting on destination side',
        space: '≥ 75% fill (often 100% inspection on critical nets) + strict lead-protrusion and stress-relief rules'
      },
      {
        criterion: 'Surface-mount fillet & overhang',
        class1: 'Up to 50% side overhang permitted if wetted',
        class2: 'Up to 50% side overhang; minimum heel fillet',
        class3: 'Max 25% side overhang; full heel fillet & strict lead-to-pad alignment',
        space: 'Strict 25% max overhang + enhanced inspection for BTC/QFN voiding, stress relief & X-ray verification'
      },
      {
        criterion: 'Cleanliness & ionic contamination',
        class1: 'Visual cleanliness only; no-clean flux typically unwashed',
        class2: 'Process control / ROSE or IC testing only when specified by user',
        class3: 'Objective cleanliness validation required (IPC-TM-650 / J-STD-001 objective evidence)',
        space: 'Mandatory cleaning + ionic cleanliness & outgassing (TML ≤ 1.0%, CVCM ≤ 0.1% per NASA-STD-6001) controls'
      },
      {
        criterion: 'Pure tin & conformal coating',
        class1: 'Pure matte tin allowed; conformal coat rarely required',
        class2: 'Lead-free / pure tin standard; conformal coat optional',
        class3: 'Tin-whisker mitigation plan recommended (GEIA-STD-0005-2); conformal coat common (IPC-CC-830)',
        space: 'Pure tin prohibited (SnPb ≥ 3% Pb or hot-solder dip required); conformal coat & staking per NASA-STD-8739.1'
      },
      {
        criterion: 'Inspection & lot traceability',
        class1: 'Sample visual inspection',
        class2: 'AQL sampling + automated optical inspection (AOI)',
        class3: '100% visual / AOI + X-ray on bottom-terminated packages + documented lot traceability (IPC-1782)',
        space: '100% magnified inspection, mandatory witness coupons, DPA/cross-sections & full OCM lot traceability'
      }
    ],
    mslTable: [
      { level: 'MSL 1', floorLife: 'Unlimited', conditions: '≤ 30 °C / 85% RH', soak: '85 °C / 85% RH · 168 hrs', handling: 'Not moisture-sensitive; dry-pack bags and baking not required.' },
      { level: 'MSL 2', floorLife: '1 year', conditions: '≤ 30 °C / 60% RH', soak: '85 °C / 60% RH · 168 hrs', handling: 'Store in moisture-barrier bag (MBB) with desiccant & HIC; reseal after opening.' },
      { level: 'MSL 2a', floorLife: '4 weeks', conditions: '≤ 30 °C / 60% RH', soak: '60 °C / 60% RH · 120 hrs (30 °C/60% RH · 696 hrs)', handling: 'Track floor-life timer strictly; store in <5% RH dry cabinet or reseal with fresh desiccant.' },
      { level: 'MSL 3', floorLife: '168 hours (7 days)', conditions: '≤ 30 °C / 60% RH', soak: '60 °C / 60% RH · 40 hrs (30 °C/60% RH · 192 hrs)', handling: 'Most common QFN/BGA level; bake per J-STD-033D if 168 hr floor life or 10% HIC dot exceeded.' },
      { level: 'MSL 4', floorLife: '72 hours (3 days)', conditions: '≤ 30 °C / 60% RH', soak: '60 °C / 60% RH · 20 hrs (30 °C/60% RH · 96 hrs)', handling: 'Open immediately prior to SMT placement; keep feeders in <5% RH dry storage between runs.' },
      { level: 'MSL 5', floorLife: '48 hours (2 days)', conditions: '≤ 30 °C / 60% RH', soak: '60 °C / 60% RH · 12 hrs (30 °C/60% RH · 72 hrs)', handling: 'Tight floor-life control; bake before reflow if exposed >48 hrs (verify carrier tape temp rating).' },
      { level: 'MSL 5a', floorLife: '24 hours (1 day)', conditions: '≤ 30 °C / 60% RH', soak: '60 °C / 60% RH · 10 hrs (30 °C/60% RH · 48 hrs)', handling: 'Single-shift exposure window; mandatory dry cabinet or immediate bake before reflow.' },
      { level: 'MSL 6', floorLife: 'Time on label (TOL)', conditions: '≤ 30 °C / 60% RH', soak: 'Per component label', handling: 'Mandatory bake immediately before reflow every time; reflow within labeled hours after baking.' }
    ],
    mslVisual: {
      src: './assets/msl_floor_life_cycle.jpg',
      tag: 'J-STD-033D',
      title: 'MSL Floor-Life Lifecycle: Accumulation, Dry-Cabinet Pause & Bake-Out Reset',
      caption: 'Shows how out-of-bag exposure accumulates, pauses in ≤10% RH dry boxes/MBBs, resets via 5× dwell in ≤5% RH cabinets or 125 °C/40 °C bake-out, and prevents reflow popcorning.'
    },
    mslScenarios: [
      {
        title: 'Scenario 1: MSL 3 BGA Paused in ≤5% RH Dry Cabinet (5× Reset Rule)',
        level: 'MSL 3 (168 hr)',
        timeline: '60 hr Open → 320 hr in ≤5% RH Dry Cabinet → 40 hr Open → Reflow',
        outcome: 'PASS (Clock Reset to 168 hr)',
        detail: 'Per J-STD-033D §4.2, storing an exposed MSL 3 part in ≤5% RH for ≥5× the exposed time (60 × 5 = 300 hr; 320 hr actual) resets the floor-life clock back to 168 hr!'
      },
      {
        title: 'Scenario 2: MSL 4 QFN Re-Sealed in MBB With Fresh Desiccant + HIC',
        level: 'MSL 4 (72 hr)',
        timeline: '24 hr Open → Re-Sealed in MBB (10% HIC Blue) → 36 hr Open → Reflow',
        outcome: 'PASS (60 hr Used / 12 hr Remaining)',
        detail: 'Re-sealing in a Moisture Barrier Bag with fresh desiccant pauses the floor-life clock at 24 hr (provided HIC 10% dot stays blue). Remaining 48 hr covers the 36 hr second run.'
      },
      {
        title: 'Scenario 3: MSL 5a Exposed 30 hr in High-Humidity 70% RH (0.5× Derate)',
        level: 'MSL 5a (24 hr)',
        timeline: '30 hr Open at 30 °C / 70% RH (Effective 60 hr!) → Over-Exposed',
        outcome: 'BAKE REQUIRED (125 °C Tray or 40 °C Reel Bake)',
        detail: 'At 70% RH (+10% above 60% RH baseline), J-STD-033D cuts floor life in half (24 hr → 12 hr). Bake 24–48 hr at 125 °C (trays) or 192+ hr at 40 °C/≤5% RH (plastic tape & reel).'
      },
      {
        title: 'Scenario 4: MSL 3 PEM Exposed 48 hr in 20 °C / 40% RH Cool/Dry SMT Line',
        level: 'MSL 3 (168 hr)',
        timeline: '48 hr Open at 20 °C / 40% RH (0.5× Clock Rate = 24 hr Eq.) → Reflow',
        outcome: 'PASS (144 hr Remaining)',
        detail: 'Under J-STD-033D Table 7-1, cooler/drier factory conditions (≤20 °C / ≤40% RH) double effective floor life (0.5× accumulation rate), giving extra assembly margin.'
      }
    ],
    surfaceFinishes: [
      { finish: 'ENIG', spec: 'IPC-4552', flatness: 'Excellent (fine-pitch BGA/QFN)', wireBond: 'Al wire bondable (Au limited)', shelfLife: '12+ months', watchOut: 'Hyper-corrosion ("black pad") if Ni-P % or Au immersion thickness exceeds spec.' },
      { finish: 'ENEPIG', spec: 'IPC-4556', flatness: 'Excellent (fine-pitch BGA/QFN)', wireBond: 'Excellent (both Au & Al)', shelfLife: '12+ months', watchOut: 'Higher cost than ENIG; palladium layer eliminates black pad & supports wire bonding.' },
      { finish: 'SnPb HASL', spec: 'IPC-6012', flatness: 'Poor–Fair (meniscus height varies)', wireBond: 'No', shelfLife: '12+ months', watchOut: 'Not RoHS compliant; preferred on legacy SnPb aerospace/defense boards without ultra-fine pitch.' },
      { finish: 'Lead-Free HASL', spec: 'IPC-6012', flatness: 'Poor–Fair (thermal shock to laminate)', wireBond: 'No', shelfLife: '12+ months', watchOut: 'Higher process temperature stresses thin/HDI laminates; uneven pads on <0.5 mm pitch BGAs.' },
      { finish: 'Immersion Silver (ImAg)', spec: 'IPC-4553', flatness: 'Excellent (great for RF/high-speed)', wireBond: 'No', shelfLife: '6–12 months', watchOut: 'Sulfur tarnishing / creep corrosion in harsh environments; requires careful sulfur-free packaging.' },
      { finish: 'Immersion Tin (ImSn)', spec: 'IPC-4554', flatness: 'Excellent (press-fit compatible)', wireBond: 'No', shelfLife: '6 months', watchOut: 'Pure tin whisker growth risk (avoid for space/mil unless mitigated per GEIA-STD-0005-2).' },
      { finish: 'OSP (Organic Solderability)', spec: 'IPC-6012', flatness: 'Excellent (copper coplanar)', wireBond: 'No', shelfLife: '3–6 months', watchOut: 'Short shelf life & degrades after multiple reflow passes; hard to inspect & poor ICT probe contact.' },
      { finish: 'Electrolytic Hard / Soft Gold', spec: 'IPC-6012', flatness: 'Good', wireBond: 'Soft gold only', shelfLife: '12+ months', watchOut: 'Avoid thick gold (>1.3 µm) on solder joints due to brittle AuSn4 gold embrittlement; use hard gold on edge fingers.' }
    ],
    viaTypes: [
      { type: 'Type I', name: 'Tented Via', structure: 'Dry-film solder mask bridges over annular ring & hole (one or both sides).', whenToUse: 'Low-cost isolation on non-BGA areas; beware entrapped chemistry/outgassing in Class 3/Space.' },
      { type: 'Type II', name: 'Tented & Covered Via', structure: 'Tented via with secondary liquid photoimageable (LPI) cover coat.', whenToUse: 'Improved mechanical seal over Type I, but still leaves an air pocket inside the barrel.' },
      { type: 'Type III', name: 'Plugged Via', structure: 'Partially plugged with non-conductive ink/epoxy to stop solder wicking (one or both sides).', whenToUse: 'Standard BGA escape vias to prevent solder paste wicking through the board during reflow.' },
      { type: 'Type IV', name: 'Plugged & Covered Via', structure: 'Plugged via completely sealed under solder mask (LPI) on one or both sides.', whenToUse: 'Prevents solder-ball wicking & flux entrapment near fine-pitch pads without VIPPO cost.' },
      { type: 'Type V', name: 'Filled Via', structure: 'Barrel 100% filled with non-conductive or conductive resin epoxy (not plated over).', whenToUse: 'Eliminates air/chemistry voids inside via barrels for harsh thermal cycling or conformal coat.' },
      { type: 'Type VI', name: 'Filled & Covered Via', structure: 'Barrel 100% resin-filled and sealed under solder mask (LPI).', whenToUse: 'High-reliability Class 3 / Space escape vias near BGAs where zero flux/void entrapment is needed.' },
      { type: 'Type VII', name: 'Filled & Capped Via (VIPPO)', structure: '100% resin-filled, planarized, and copper-plated over flat (Via-in-Pad Plated Over).', whenToUse: 'Fine-pitch BGAs (≤0.65 mm), thermal pads on QFNs, and HDI boards needing flat solderable pads directly over vias.' }
    ],
    screeningFlow883: [
      { step: '1. Wafer Lot Acceptance', method: 'MIL-STD-883 Method 5007.8', classB: 'Not required', classS: '100% wafer lot acceptance (SEM, glassivation, thickness)' },
      { step: '2. Nondestructive Bond Pull', method: 'MIL-STD-883 Method 2023.8', classB: 'Not required', classS: '100% proof-load wire-bond screen (zero lifted/broken wires)' },
      { step: '3. Internal Visual (Pre-Cap)', method: 'MIL-STD-883 Method 2010.14', classB: '100% — Condition B (military)', classS: '100% — Condition A (stricter space criteria)' },
      { step: '4. Stabilization Bake', method: 'MIL-STD-883 Method 1008.2', classB: '100% — Cond C (150 °C, 24 hr min)', classS: '100% — Cond C (150 °C, 24 hr min)' },
      { step: '5. Temperature Cycling', method: 'MIL-STD-883 Method 1010.9', classB: '100% — Cond C (−65/+150 °C, 10 cycles min)', classS: '100% — Cond C (−65/+150 °C, 10 cycles min)' },
      { step: '6. Constant Acceleration', method: 'MIL-STD-883 Method 2001.4', classB: '100% — Cond E (30,000 g, Y1 min)', classS: '100% — Cond E (30,000 g, Y1 min)' },
      { step: '7. PIND (Loose Particles)', method: 'MIL-STD-883 Method 2020.9', classB: 'Not required (unless specified)', classS: '100% — Cond A (20 g @ 40–250 Hz + shock; max 5 runs)' },
      { step: '8. Serialization & Interim Elec.', method: 'MIL-STD-883 Method 5004.13', classB: 'Not serialized; pre-burn-in optional', classS: '100% serialized + pre-burn-in read-and-record electricals' },
      { step: '9. Burn-In (Active Stress)', method: 'MIL-STD-883 Method 1015.12', classB: '100% — 160 hr min @ 125 °C (PDA ≤ 5%)', classS: '100% — 240 hr min @ 125 °C + reverse bias / delta limits (PDA ≤ 3%)' },
      { step: '10. Final Electrical Test', method: 'MIL-STD-883 Method 5004.13', classB: '100% DC/AC/functional @ +25 °C, max & min', classS: '100% DC/AC/functional @ +25 °C, max & min + delta verification' },
      { step: '11. Seal (Fine & Gross Leak)', method: 'MIL-STD-883 Method 1014.19', classB: '100% hermeticity (Cond A/B fine + C gross)', classS: '100% hermeticity (Cond A/B fine + C gross)' },
      { step: '12. Radiographic (X-Ray)', method: 'MIL-STD-883 Method 2012.11', classB: 'Not required', classS: '100% multi-view X-ray inspection (voids, wire sweep, debris)' },
      { step: '13. External Visual', method: 'MIL-STD-883 Method 2009.16', classB: '100% external visual (1.5X–3X & 10X–20X)', classS: '100% external visual (1.5X–3X & 10X–20X)' }
    ],
    qciGroups883: [
      { group: 'Group A', scope: 'Electrical Conformance', frequency: 'Every inspection lot', keyTests: 'Static (DC), dynamic (AC), switching & functional electrical subgroups at +25 °C, Tmax, and Tmin.', methods: ['MIL-STD-883 Method 5005.17'] },
      { group: 'Group B', scope: 'Mechanical & Construction Integrity', frequency: 'Periodic (Class B) · Every lot (Class S)', keyTests: 'Physical dimensions (2016), resistance to solvents (2015), bond strength (2011), die shear (2019), solderability (2003), internal gas analysis (1018), steady-state life (Class S).', methods: ['MIL-STD-883 Method 2011.10', 'MIL-STD-883 Method 2019.11', 'MIL-STD-883 Method 1018.10'] },
      { group: 'Group C', scope: 'Die-Related Reliability (Operating Life)', frequency: 'Periodic (Class B) · Every wafer/lot (Class S)', keyTests: 'Steady-state operating life 1,000 hr @ 125 °C (1005) with end-point electricals and delta drift limits.', methods: ['MIL-STD-883 Method 1005.11'] },
      { group: 'Group D', scope: 'Package-Related Environmental & Mechanical', frequency: 'Periodic by package family', keyTests: 'Thermal shock (1011), temp cycling (1010), moisture resistance (1004), seal (1014), mechanical shock (2002), variable-freq vibration (2007), constant accel (2001), salt atmosphere (1009), lead integrity (2004), IGA (1018).', methods: ['MIL-STD-883 Method 1010.9', 'MIL-STD-883 Method 2002.5', 'MIL-STD-883 Method 2004.7'] },
      { group: 'Group E', scope: 'Radiation Hardness Assurance (RHA)', frequency: 'Every wafer lot when RHA specified', keyTests: 'Total ionizing dose (1019 Cond A/D ELDRS), neutron irradiation (1017), dose-rate upset/latchup (1020/1021/1023).', methods: ['MIL-STD-883 Method 1019.9', 'MIL-STD-883 Method 1017.3'] }
    ],
    screeningTiers19500: [
      { level: 'JAN', spec: 'MIL-PRF-19500', screen100: 'No 100% burn-in or pre-cap visual; Group A/B/C QPL sampling only', burnIn: 'None (100% screen)', pda: 'N/A', typicalUse: 'General military ground/support equipment (non-flight-critical)' },
      { level: 'JANTX', spec: 'MIL-PRF-19500', screen100: '100% temp cycle (750 TM 1051), constant accel (2006), HTRB/power burn-in, seal (1071), final electrical', burnIn: '96–160 hr (TM 1038 / 1039 / 1042)', pda: '≤ 10%', typicalUse: 'Tactical defense, military avionics & ruggedized systems' },
      { level: 'JANTXV', spec: 'MIL-PRF-19500', screen100: 'All JANTX 100% screening + 100% pre-cap internal visual inspection (TM 2072 / 2073 / 2074)', burnIn: '96–160 hr (TM 1038 / 1039 / 1042)', pda: '≤ 10%', typicalUse: 'High-reliability military avionics & NASA EEE-INST-002 Level 2' },
      { level: 'JANS', spec: 'MIL-PRF-19500', screen100: 'Wafer lot acceptance (App. D), 100% pre-cap visual, 100% serialization, 100% PIND (TM 2052), 100% X-ray (TM 2076), seal, optional RHA', burnIn: '240 hr min + read-and-record delta limits', pda: '≤ 5%', typicalUse: 'Spaceflight & crewed missions (NASA EEE-INST-002 Level 1)' }
    ],
    stressConditions883: {
      constantAccel2001: [
        { cond: 'A', level: '5,000 g', note: 'Large/heavy hybrid packages' },
        { cond: 'B', level: '10,000 g', note: 'Medium-large cavity / hybrid packages' },
        { cond: 'C', level: '15,000 g', note: 'Intermediate package stress' },
        { cond: 'D', level: '20,000 g', note: 'Common discrete & large ceramic IC limit' },
        { cond: 'E (Default)', level: '30,000 g', note: 'Standard MIL-STD-883 Class B & S default (Y1 axis, 1 min)' },
        { cond: 'F', level: '50,000 g', note: 'Small high-g qualification packages' },
        { cond: 'G', level: '75,000 g', note: 'High-stress mechanical characterization' },
        { cond: 'H', level: '100,000 g', note: 'Extreme centrifuge stress' },
        { cond: 'J', level: '125,000 g', note: 'Maximum defined MIL-STD-883 TM 2001.4 level' }
      ],
      mechShock2002: [
        { cond: 'A', peak: '500 g', duration: '1.0 ms', note: 'Light mechanical shock (half-sine, 5 pulses/axis)' },
        { cond: 'B (Default)', peak: '1,500 g', duration: '0.5 ms', note: 'Standard MIL-STD-883 default (Group D / QCI)' },
        { cond: 'C', peak: '3,000 g', duration: '0.3 ms', note: 'Elevated shock qualification' },
        { cond: 'D', peak: '5,000 g', duration: '0.3 ms', note: 'High-g ordnance / missile electronics' },
        { cond: 'E', peak: '10,000 g', duration: '0.2 ms', note: 'Severe pyroshock / artillery-launched hardware' },
        { cond: 'F', peak: '20,000 g', duration: '0.2 ms', note: 'Extreme shock characterization' },
        { cond: 'G', peak: '30,000 g', duration: '0.12 ms', note: 'Maximum defined TM 2002.5 shock pulse' }
      ],
      tempThermal1010: [
        { method: 'TM 1010.9 (Air)', cond: 'A', low: '−55 °C (+0/−10)', high: '+85 °C (+10/−0)', note: '≥10 cycles, ≥10 min dwell, ≤1 min transfer' },
        { method: 'TM 1010.9 (Air)', cond: 'B', low: '−55 °C (+0/−10)', high: '+125 °C (+15/−0)', note: 'Standard military operating temp range' },
        { method: 'TM 1010.9 (Air)', cond: 'C (Default)', low: '−65 °C (+0/−10)', high: '+150 °C (+15/−0)', note: 'Standard TM 5004 screening & Group D default' },
        { method: 'TM 1010.9 (Air)', cond: 'F', low: '−65 °C (+0/−10)', high: '+175 °C (+15/−0)', note: 'High-temperature qualification' },
        { method: 'TM 1010.9 (Air)', cond: 'D', low: '−65 °C (+0/−10)', high: '+200 °C (+15/−0)', note: 'Extreme high-temperature / ceramic stress' },
        { method: 'TM 1010.9 (Air)', cond: 'E', low: '−65 °C (+0/−10)', high: '+300 °C (+15/−0)', note: 'Ultra-high-temperature package testing' },
        { method: 'TM 1011.10 (Liquid)', cond: 'A', low: '0 °C (+2/−10)', high: '+100 °C (+10/−2)', note: '≥15 cycles, ≥2 min dwell, <10 s transfer' },
        { method: 'TM 1011.10 (Liquid)', cond: 'B', low: '−55 °C (+0/−10)', high: '+125 °C (+10/−0)', note: 'Liquid-to-liquid military thermal shock' },
        { method: 'TM 1011.10 (Liquid)', cond: 'C', low: '−65 °C (+0/−10)', high: '+150 °C (+10/−0)', note: 'Standard Group D liquid thermal shock (15 cycles)' }
      ],
      seal1014: [
        { cond: 'A1 / A2', kind: 'Fine Leak (He)', medium: 'Helium mass spectrometer', note: 'Fixed (A1) or flexible (A2) pressurization/bombing; leak rate limit scaled by internal cavity volume' },
        { cond: 'A4 / A5', kind: 'Fine / Combined (He)', medium: 'Helium (unbombed / dry gross)', note: 'A4 for packages backfilled with He during seal; A5 adds dry gross-leak check' },
        { cond: 'B1 / B2 / B3', kind: 'Fine & Gross (Kr-85)', medium: 'Krypton-85 radioisotope', note: 'Radioactive tracer gas fine leak (B1), dry gross (B2), and wet gross (B3)' },
        { cond: 'C1 / C3', kind: 'Gross Leak (PFC)', medium: 'Perfluorocarbon fluid', note: 'C1 bubble immersion in heated indicator bath (125 °C); C3 vapor detection (≥10⁻⁵ atm·cm³/s)' },
        { cond: 'D', kind: 'Gross Leak (Dye)', medium: 'Penetrant dye', note: 'Destructive visual dye-penetrant inspection for transparent/glass-bodied packages' },
        { cond: 'E', kind: 'Gross / Optical', medium: 'Weight gain / optical interferometry', note: 'Package lid deflection (optical) or fluorocarbon weight gain for large/special cavities' }
      ],
      esdClasses: [
        { hbmClass: 'Class 0', hbmRange: '< 250 V', cdmClass: 'Class C0a', cdmRange: '< 125 V', guidance: 'Extreme ESD sensitivity — ionized workstation, strict <100 V EOS/ESD control' },
        { hbmClass: 'Class 1A', hbmRange: '250 V to < 500 V', cdmClass: 'Class C0b', cdmRange: '125 V to < 250 V', guidance: 'Very sensitive — enhanced ANSI/ESD S20.20 / MIL-STD-1686C controls' },
        { hbmClass: 'Class 1B', hbmRange: '500 V to < 1,000 V', cdmClass: 'Class C1', cdmRange: '250 V to < 500 V', guidance: 'Sensitive — standard EPA grounding, conductive trays & humidity control' },
        { hbmClass: 'Class 1C', hbmRange: '1,000 V to < 2,000 V', cdmClass: 'Class C2a', cdmRange: '500 V to < 750 V', guidance: 'Moderate sensitivity — common threshold for high-speed & automotive ICs' },
        { hbmClass: 'Class 2', hbmRange: '2,000 V to < 4,000 V', cdmClass: 'Class C2b', cdmRange: '750 V to < 1,000 V', guidance: 'Standard ESD-protected ICs (2 kV HBM / 750 V CDM baseline)' },
        { hbmClass: 'Class 3A', hbmRange: '4,000 V to < 8,000 V', cdmClass: 'Class C3', cdmRange: '≥ 1,000 V', guidance: 'Robust on-chip ESD protection' },
        { hbmClass: 'Class 3B', hbmRange: '≥ 8,000 V', cdmClass: '—', cdmRange: '—', guidance: 'Highest HBM withstand class (MIL-STD-883 TM 3015.9 / JS-001)' }
      ]
    },
    guide32535: {
      levels: [
        { level: 'M (Standard Reliability)', target: 'Military / Defense Ground & Avionics', screening: 'Group A 100% voltage conditioning, DWV, Cap, DF, +25 °C/+125 °C IR + inspection-lot visual, solderability/wire bond (no 100% thermal shock, ultrasonic/SAM, or DPA)', qci: 'Periodic Group B & periodic Group C retention' },
        { level: 'T (High Reliability / Space)', target: 'Space, Missile & Critical Flight Hardware', screening: 'In-process 100% pre-term internal exam & post-term visual + Group A 100% thermal shock, 100% ultrasonic (≥0805), 100% voltage conditioning, DWV/Cap/DF/IR/PDA + prod-lot DPA & solderability', qci: 'Production-lot-sample Group B + periodic Group C' }
      ],
      pedigreeColumns: [
        { key: 'm', label: 'Level M (Std)' },
        { key: 't', label: 'Level T (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'In-Process Nondestructive Internal Exam (Pre-Term)', method: 'Method 4.6.1', detail: '100% ultrasonic / internal delamination check prior to termination', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 2, step: 'In-Process Visual Exam (Post-Termination)', method: 'Method 4.6.2', detail: '100% post-termination visual inspection before Group A', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Thermal Shock (Group A)', method: 'Method 4.6.3', detail: '5 cycles −55 °C to +125 °C prior to voltage conditioning', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Nondestructive Internal Exam (≥ 0805)', method: 'Method 4.6.1', detail: '100% SAM / ultrasonic screening on case sizes ≥ 0805', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Voltage Conditioning (Burn-In)', method: 'Method 4.6.3', detail: '100% elevated DC bias at +125 °C (required for BOTH M & T levels)', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'DWV, Cap, DF, +25 °C & +125 °C IR + PDA', method: 'Methods 4.6.4–4.6.7', detail: 'DWV (2.5× Vr), Cap, DF, +25 °C IR, +125 °C Hot IR & PDA check', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Visual & Mechanical Inspection', method: 'Method 4.6.2', detail: 'Workmanship, dimensions & termination finish', m: { status: 'sample', label: '◐ Insp. Lot' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { seq: 8, step: 'Destructive Physical Analysis (DPA)', method: 'Method 4.6.8', detail: 'Group A cross-section per EIA-469 / MIL-PRF-32535', m: { status: 'none', label: '—' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { seq: 9, step: 'Solderability / Wire-Bond Strength', method: 'Methods 4.6.11 / 4.6.12', detail: 'Solderability (solder finishes) / wire-bond pull (Au finish)', m: { status: 'sample', label: '◐ Insp. Lot' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { seq: 10, step: 'Group B & Group C QCI', method: 'Methods 4.6.3–4.6.17', detail: 'Grp B: TS, Life, THB, VTL/TC, UVBD · Grp C: Flex, Shear, Solder Heat', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Prod/Periodic' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval (Groups I–IV)', method: 'MIL-PRF-32535', detail: 'Representative case sizes/voltages/dielectrics (full electrical, environmental, life & DPA)', m: { status: 'req', label: '☑ Qual' }, t: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Screen', step: 'Thermal Shock & Nondestructive Internal (≥0805)', method: 'Methods 4.6.3 / 4.6.1', detail: '5 cycles −55/+125 °C + ultrasonic/SAM internal exam (≥0805)', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Screen', step: 'Voltage Conditioning (Burn-In)', method: 'Method 4.6.3', detail: '100% elevated DC voltage conditioning at +125 °C', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Screen', step: 'DWV, Cap, DF, +25 °C IR & +125 °C Hot IR + PDA', method: 'Methods 4.6.4–4.6.7', detail: '100% post-conditioning electricals & PDA verification', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Sample', step: 'Visual & Mechanical Inspection', method: 'Method 4.6.2', detail: 'External workmanship, dimensions & marking', m: { status: 'sample', label: '◐ Insp. Lot' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { group: 'Group A · Sample', step: 'Destructive Physical Analysis (DPA)', method: 'Method 4.6.8', detail: 'Cross-section margins, active layers & internal defects', m: { status: 'none', label: '—' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { group: 'Group A · Sample', step: 'Solderability (SnPb) & Wire Bond (Au)', method: 'Methods 4.6.11 / 4.6.12', detail: 'Solderability for solder-plated/dipped; bond strength for Au', m: { status: 'sample', label: '◐ Insp. Lot' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { group: 'Group B · Sub 1', step: 'Thermal Shock', method: 'Method 4.6.3', detail: 'Temperature cycling stress on lot sample', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { group: 'Group B · Sub 2', step: 'Life Test (+125 °C)', method: 'Method 4.6.16', detail: 'Steady-state accelerated life test at +125 °C', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { group: 'Group B · Sub 3', step: 'Temperature Humidity Bias (Load Humidity)', method: 'Method 4.6.15', detail: 'Biased humidity / moisture resistance check', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { group: 'Group B · Sub 4', step: 'Voltage-Temperature Limits / Temp Characteristic', method: 'Method 4.6.14', detail: 'Capacitance stability across −55 °C to +125 °C (with/without bias)', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { group: 'Group B · Sub 5', step: 'Dielectric Breakdown Voltage (UVBD)', method: 'Method 4.6.17', detail: 'Ultimate voltage breakdown margin verification', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Prod. Lot' } },
        { group: 'Group C · Sub 1', step: 'Board Flex', method: 'Method 4.6.9', detail: 'PCB bend test verifying flex-crack resistance', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: 'Shear Stress', method: 'Method 4.6.10', detail: 'Mounted component shear adhesion strength', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 3', step: 'Resistance to Soldering Heat', method: 'Method 4.6.13', detail: 'Reflow / solder immersion thermal stress', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } }
      ]
    },
    guide55342: {
      levels: [
        { level: 'C (Non-ER)', target: 'Standard Military (No Failure Rate)', screening: 'Group A (100% DC resistance & visual/mechanical)', qci: 'Group B & periodic Group C' },
        { level: 'M / P / R / S (ER)', target: 'Established Reliability (1.0% → 0.001%/1k hr)', screening: 'Group A 100% thermal shock, DC resistance, visual; ER failure-rate life-test maintenance', qci: 'Group B & periodic Group C' },
        { level: 'T (Space Level)', target: 'Space & Critical Flight (Zero Deletions)', screening: '100% thermal shock + 100% power conditioning + 100% DC resistance + 100% final visual; no test deletion/reduction', qci: 'Mandatory lot-by-lot Group B + periodic Group C' }
      ],
      pedigreeColumns: [
        { key: 'c', label: 'Level C (Non-ER)' },
        { key: 'er', label: 'M / P / R / S (ER)' },
        { key: 't', label: 'Level T (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Substrate & Termination Finish Control', method: 'MIL-PRF-55342', detail: 'High-purity alumina; wraparound Sn/Pb or Au (pure Sn prohibited)', c: { status: 'req', label: '☑ Lot' }, er: { status: 'req', label: '☑ Lot' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 2, step: 'Pre-Cap / Element Visual Inspection', method: 'MIL-PRF-55342', detail: 'Microscopic film/trim kerf & termination inspection', c: { status: 'sample', label: '◐ Sample' }, er: { status: 'sample', label: '◐ Sample' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Thermal Shock', method: 'MIL-STD-202 TM 107', detail: '5 cycles −65 °C to +150 °C', c: { status: 'none', label: '—' }, er: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Power Conditioning / STOL', method: 'MIL-PRF-55342', detail: 'Short-time overload / elevated power burn-in', c: { status: 'none', label: '—' }, er: { status: 'sample', label: '◐ Sample' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'DC Resistance Verification', method: 'MIL-STD-202 TM 303', detail: '100% resistance tolerance check', c: { status: 'req', label: '☑ 100%' }, er: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Final External Visual & Mechanical', method: 'MIL-PRF-55342', detail: 'Marking, dimensions, and termination integrity', c: { status: 'sample', label: '◐ Sample' }, er: { status: 'sample', label: '◐ Sample' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Group B Lot Acceptance', method: 'MIL-PRF-55342', detail: 'Solderability, soldering heat, TCR, terminal strength, moisture', c: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { seq: 8, step: 'Group C Life & Failure-Rate Maintenance', method: 'MIL-PRF-55342', detail: '2,000-hr / 10,000-hr rated power life (+70 °C) & high-temp exposure', c: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ ER Life' }, t: { status: 'sample', label: '◐ Periodic' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval', method: 'MIL-PRF-55342', detail: 'Full resistance/case-size qualification (no deletions for T)', c: { status: 'req', label: '☑ Qual' }, er: { status: 'req', label: '☑ Qual' }, t: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Sub 1', step: 'DC Resistance & Visual/Mechanical', method: 'TM 303 / §4.8.1', detail: '100% DCR tolerance; visual/mechanical (100% on T)', c: { status: 'req', label: '☑ 100% DCR' }, er: { status: 'req', label: '☑ 100% DCR' }, t: { status: 'req', label: '☑ 100% All' } },
        { group: 'Group A · Sub 2', step: 'Thermal Shock & Power Conditioning (STOL)', method: 'TM 107 / §4.8.3', detail: '5 cycles −65/+150 °C + 100% power conditioning for T', c: { status: 'none', label: '—' }, er: { status: 'req', label: '☑ 100% TS' }, t: { status: 'req', label: '☑ 100% TS+PC' } },
        { group: 'Group B · Sub 1', step: 'Resistance to Soldering Heat', method: 'MIL-STD-202 TM 210', detail: 'Solder immersion / reflow ΔR stability check', c: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Solderability', method: 'MIL-STD-202 TM 208', detail: 'Termination wetting after steam aging', c: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 3', step: 'Temp Coefficient of Resistance (TCR)', method: 'MIL-STD-202 TM 304', detail: 'Hot (+125 °C) & cold (−55 °C) ppm/°C characteristic', c: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 4', step: 'Terminal Strength / Board Shear', method: 'MIL-PRF-55342', detail: 'Mounted termination adhesion / shear force', c: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 5', step: 'Low-Temp Operation & Moisture Resistance', method: 'TM 106 / §4.8.6', detail: '−65 °C operation & humidity chamber ΔR check', c: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Thermal Shock & High-Temp Exposure', method: 'TM 107 / +150 °C', detail: 'Extended thermal cycling & +150 °C soak ΔR', c: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: 'Rated Power Life (2,000 / 10,000 hr)', method: 'MIL-STD-202 TM 108', detail: '+70 °C rated power life (10k hr for ER failure-rate M/P/R/S)', c: { status: 'sample', label: '◐ 2k hr' }, er: { status: 'sample', label: '◐ 10k hr ER' }, t: { status: 'sample', label: '◐ 2k hr' } }
      ]
    },
    guide55365: {
      levels: [
        { level: 'Z / Non-ER', target: 'Standard Military (CWR06–CWR29)', screening: 'Group A 100% DCL, Capacitance, DF, ESR & visual; optional surge current', qci: 'Periodic Group B & C' },
        { level: 'B / C / D (Weibull ER)', target: 'Established Reliability (0.1% / 0.01% / 0.001%/1k hr)', screening: '100% Weibull voltage-aging grading + Group A electricals & visual; Surge Option A/B/C selectable', qci: 'Group B & periodic Group C' },
        { level: 'M / P / R / S (Exponential ER)', target: 'Legacy Exponential Failure Rate', screening: 'Group A 100% + ER life-test failure-rate maintenance', qci: 'Group B & periodic Group C' },
        { level: 'T (Space Level)', target: 'Space & High-Rel Flight Hardware', screening: '100% Weibull voltage aging + MANDATORY Surge Option C + 100% Radiographic (X-ray) + DPA + 100% DCL/Cap/DF/ESR', qci: 'Lot-by-lot Group B + periodic Group C' }
      ],
      pedigreeColumns: [
        { key: 'z', label: 'Z (Non-ER)' },
        { key: 'weibull', label: 'B / C / D (Weibull)' },
        { key: 'er', label: 'M / P / R / S (ER)' },
        { key: 't', label: 'Level T (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Weibull Grading / Voltage Aging', method: 'MIL-PRF-55365', detail: '40+ hrs at ~1.3× Vr, +85 °C to establish Weibull failure rate', z: { status: 'none', label: '—' }, weibull: { status: 'req', label: '☑ 100%' }, er: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 2, step: 'Surge Current Screening', method: 'Opt A / B / C', detail: '10 charge/discharge cycles (Opt C: −55 °C & +85 °C mandatory for T)', z: { status: 'opt', label: '★ Opt A/B/C' }, weibull: { status: 'opt', label: '★ Opt A/B/C' }, er: { status: 'opt', label: '★ Opt A/B/C' }, t: { status: 'req', label: '☑ 100% (Opt C)' } },
        { seq: 3, step: 'DCL, Capacitance, DF & ESR', method: 'Group A', detail: '100% electrical parameter verification (+25 °C)', z: { status: 'req', label: '☑ 100%' }, weibull: { status: 'req', label: '☑ 100%' }, er: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-202 TM 209', detail: 'Internal anode, weld, and leadframe/molding inspection', z: { status: 'none', label: '—' }, weibull: { status: 'none', label: '—' }, er: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Visual & Mechanical Inspection', method: 'Group A', detail: 'External workmanship, polarity marking & dimensions', z: { status: 'req', label: '☑ 100%' }, weibull: { status: 'req', label: '☑ 100%' }, er: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Destructive Physical Analysis (DPA)', method: 'Group B', detail: 'Cross-section & internal construction verification', z: { status: 'none', label: '—' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { seq: 7, step: 'Group B Environmental & Solderability', method: 'MIL-PRF-55365', detail: 'Thermal shock, surge voltage, moisture, solderability', z: { status: 'sample', label: '◐ Periodic' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { seq: 8, step: 'Group C Life & Temp Stability', method: 'MIL-PRF-55365', detail: '2,000-hr life (+85 °C / +125 °C derated) & −55 °C/+125 °C stability', z: { status: 'sample', label: '◐ Periodic' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ ER Life' }, t: { status: 'sample', label: '◐ Periodic' } }
      ],
      surgeOptions: [
        { code: 'Blank / None', temp: 'N/A', cycles: 'None', guidance: 'Not recommended for low-impedance power rails or flight hardware' },
        { code: 'Option A', temp: '+25 °C', cycles: '10 cycles (1.1× Vr)', guidance: 'Room-temperature surge screen (NASA Level 2 minimum)' },
        { code: 'Option B', temp: '−55 °C & +85 °C', cycles: '10 cycles each temp', guidance: 'Dual-temperature thermal/surge screen (acceptable for NASA Level 1)' },
        { code: 'Option C', temp: '−55 °C & +85 °C', cycles: '10 cycles each temp (mandatory for T)', guidance: 'Mandatory for Space Level T; highest protection against MnO₂ inrush ignition failures' }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval', method: 'MIL-PRF-55365', detail: 'Full CV/case-size qual (electricals, shock/vib, moisture, 2,000-hr life, DPA)', z: { status: 'req', label: '☑ Qual' }, weibull: { status: 'req', label: '☑ Qual' }, er: { status: 'req', label: '☑ Qual' }, t: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Sub 1', step: 'Weibull Aging & Surge Current', method: '§4.6 / Opt A, B, C', detail: 'Weibull grading (B/C/D/T) + Surge Opt C mandatory for T', z: { status: 'opt', label: '★ Surge Opt' }, weibull: { status: 'req', label: '☑ 100% Weib' }, er: { status: 'opt', label: '★ Surge Opt' }, t: { status: 'req', label: '☑ 100% + Opt C' } },
        { group: 'Group A · Sub 2', step: 'DCL, Cap, DF, ESR & Visual', method: 'MIL-PRF-55365', detail: '100% +25 °C electricals & external visual/polarity', z: { status: 'req', label: '☑ 100%' }, weibull: { status: 'req', label: '☑ 100%' }, er: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Sub 3', step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-202 TM 209', detail: '100% internal anode/weld/case X-ray', z: { status: 'none', label: '—' }, weibull: { status: 'none', label: '—' }, er: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group B · Sub 1', step: 'Thermal Shock', method: 'MIL-STD-202 TM 107', detail: '−55 °C to +125 °C temperature cycling', z: { status: 'sample', label: '◐ Periodic' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Surge Voltage', method: 'MIL-PRF-55365', detail: '1,000 cycles at 1.3× derated voltage (+85 °C)', z: { status: 'sample', label: '◐ Periodic' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 3', step: 'Moisture Resistance', method: 'MIL-STD-202 TM 106', detail: '10-day humidity cycling + DCL/Cap/DF', z: { status: 'sample', label: '◐ Periodic' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 4', step: 'Solderability & Resistance to Soldering Heat', method: 'TM 208 / TM 210', detail: 'Termination wetting & reflow thermal shock', z: { status: 'sample', label: '◐ Periodic' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 5', step: 'Destructive Physical Analysis (DPA)', method: 'MIL-PRF-55365', detail: 'Internal cross-section & construction verification', z: { status: 'none', label: '—' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Stability at Low & High Temps', method: 'MIL-PRF-55365', detail: 'DCL/Cap/DF at −55 °C, +85 °C & +125 °C', z: { status: 'sample', label: '◐ Periodic' }, weibull: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: '2,000-hr / 10,000-hr Life Test', method: 'MIL-STD-202 TM 108', detail: '+85 °C rated / +125 °C derated (use ≥0.3 Ω/V series R in app)', z: { status: 'sample', label: '◐ 2k hr' }, weibull: { status: 'sample', label: '◐ 2k hr' }, er: { status: 'sample', label: '◐ 10k hr ER' }, t: { status: 'sample', label: '◐ 2k hr' } }
      ]
    },
    guide19500: {
      levels: [
        { level: 'JAN', target: 'Military Standard (Encapsulated)', screening: 'Group A & periodic Group B/C only (no 100% burn-in)', qci: 'Group B (Subgroups 2 & 3) + Group C' },
        { level: 'JANTX', target: 'Military Extra Reliability', screening: '100% screening per MIL-STD-750 (temp cycle, HTRB, power burn-in, PDA, seal)', qci: 'Group B (Subgroups 2 & 3) + Group C' },
        { level: 'JANTXV', target: 'Military + 100% Pre-Cap Visual', screening: 'All JANTX screens + 100% internal pre-cap visual inspection (TM 2072/2073/2074)', qci: 'Group B (Subgroups 2 & 3) + Group C; RHA options available' },
        { level: 'JANS', target: 'Space Level (Highest Assurance)', screening: 'Wafer Lot Acceptance (App D/E) + 100% pre-cap, PIND, X-ray, HTRB, burn-in, tighter PDA', qci: 'Lot-by-lot Group B (Subgroups 3 & 4) + Group C + RHA/SEE options' },
        { level: 'JANHC / JANKC', target: 'Uncapsulated Die (Military / Space)', screening: 'Die-level visual, SEM/bond-pull & sample-packaged screening (K = Space)', qci: 'Wafer lot acceptance & sample-packaged Group B/C' }
      ],
      pedigreeColumns: [
        { key: 'jan', label: 'JAN' },
        { key: 'jantx', label: 'JANTX' },
        { key: 'jantxv', label: 'JANTXV' },
        { key: 'jans', label: 'JANS (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Wafer Lot Acceptance (WLA)', method: 'App. D / E', detail: 'SEM metallization, oxide/step coverage, wafer reliability & bondability', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'none', label: '—' }, jans: { status: 'req', label: '☑ Every Wafer' } },
        { seq: 2, step: 'Internal Pre-Cap Visual', method: 'TM 2072/2073/2074', detail: 'Microscopic die, wire-bond & cavity inspection prior to lid seal', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'req', label: '☑ 100%' }, jans: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Temperature Cycling', method: 'TM 1051', detail: 'Thermal shock / air-to-air cycling (−65 °C to +150 °C/+175 °C)', jan: { status: 'none', label: '—' }, jantx: { status: 'req', label: '☑ 100%' }, jantxv: { status: 'req', label: '☑ 100%' }, jans: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Constant Acceleration / Shock', method: 'TM 2006', detail: 'Centrifuge (20,000 g typical) or mechanical shock for cavity parts', jan: { status: 'none', label: '—' }, jantx: { status: 'req', label: '☑ 100%' }, jantxv: { status: 'req', label: '☑ 100%' }, jans: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'PIND (Particle Impact Noise)', method: 'TM 2052', detail: 'Acoustic detection of loose conductive particles in cavity packages', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'none', label: '—' }, jans: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'HTRB & Power Burn-In + PDA', method: 'TM 1038/1039/1040', detail: 'High-temp reverse bias + power burn-in with delta & PDA limits (tighter on JANS)', jan: { status: 'none', label: '—' }, jantx: { status: 'req', label: '☑ 100%' }, jantxv: { status: 'req', label: '☑ 100%' }, jans: { status: 'req', label: '☑ 100% (Tight PDA)' } },
        { seq: 7, step: 'Hermetic Seal (Fine & Gross Leak)', method: 'TM 1071', detail: 'Helium fine leak & fluorocarbon gross leak for cavity packages', jan: { status: 'sample', label: '◐ Sample' }, jantx: { status: 'req', label: '☑ 100%' }, jantxv: { status: 'req', label: '☑ 100%' }, jans: { status: 'req', label: '☑ 100%' } },
        { seq: 8, step: 'Radiographic Inspection (X-Ray)', method: 'TM 2076', detail: '2-axis X-ray for die attach voids, wire sweep & internal clearance', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'none', label: '—' }, jans: { status: 'req', label: '☑ 100%' } },
        { seq: 9, step: 'Final Electricals & External Visual', method: 'Group A / TM 2071', detail: '100% Group A electricals & external workmanship', jan: { status: 'req', label: '☑ 100%' }, jantx: { status: 'req', label: '☑ 100%' }, jantxv: { status: 'req', label: '☑ 100%' }, jans: { status: 'req', label: '☑ 100%' } },
        { seq: 10, step: 'RHA / SEE (TID, Neutron, Heavy Ion)', method: 'Group D / TM 1080', detail: 'Radiation Hardness Assurance (M/D/P/L/R/F/G/H) & SEE when specified', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'opt', label: '★ If RHA' }, jans: { status: 'opt', label: '★ If RHA/SEE' } }
      ],
      qciMatrix: [
        { group: 'Group A · Sub 1', step: 'Visual & Mechanical Examination', method: 'MIL-STD-750 TM 2071', detail: 'External workmanship, marking & package inspection', jan: { status: 'sample', label: '◐ Sample' }, jantx: { status: 'req', label: '☑ 100%' }, jantxv: { status: 'req', label: '☑ 100%' }, jans: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Sub 2–7', step: 'DC, AC/Switching, High/Low Temp & SOA', method: 'MIL-STD-750 §4.4.1', detail: 'Static, dynamic, −55/+150 °C & Safe Operating Area electricals', jan: { status: 'req', label: '☑ 100%' }, jantx: { status: 'req', label: '☑ 100%' }, jantxv: { status: 'req', label: '☑ 100%' }, jans: { status: 'req', label: '☑ 100%' } },
        { group: 'Group B · Sub 1/2', step: 'Dimensions, Solderability & Solvents', method: 'TM 2066 / 2026 / 1022', detail: 'Lead finish solderability, physical outline & marking permanence', jan: { status: 'sample', label: '◐ Every Lot' }, jantx: { status: 'sample', label: '◐ Every Lot' }, jantxv: { status: 'sample', label: '◐ Every Lot' }, jans: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 3', step: 'Thermal Shock / Temp Cycling, Surge & Seal', method: 'TM 1051 / 1056 / 1071', detail: 'Temperature cycling, surge current & hermeticity verification', jan: { status: 'sample', label: '◐ Every Lot' }, jantx: { status: 'sample', label: '◐ Every Lot' }, jantxv: { status: 'sample', label: '◐ Every Lot' }, jans: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 4/5', step: 'Intermittent / Steady-State Life & Thermal Res.', method: 'TM 1037 / 1026 / 3101', detail: 'Operating life & thermal resistance (mandatory lot-by-lot on JANS)', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'none', label: '—' }, jans: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 6', step: 'Internal Visual, Bond Strength & Die Shear', method: 'TM 2075 / 2037 / 2017', detail: 'Destructive wire-bond pull, die shear & internal DPA', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'none', label: '—' }, jans: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1/2', step: 'Thermal Shock, Moisture, Shock, Vib & Accel', method: 'TM 1021/2016/2056/2006', detail: 'Periodic mechanical & environmental stress battery', jan: { status: 'sample', label: '◐ 6-Mo' }, jantx: { status: 'sample', label: '◐ 6-Mo' }, jantxv: { status: 'sample', label: '◐ 6-Mo' }, jans: { status: 'sample', label: '◐ 6-Mo' } },
        { group: 'Group C · Sub 3/4', step: 'Salt Atmosphere & Terminal Strength', method: 'TM 1041 / 2036', detail: 'Corrosion resistance & lead fatigue/tension', jan: { status: 'sample', label: '◐ 6-Mo' }, jantx: { status: 'sample', label: '◐ 6-Mo' }, jantxv: { status: 'sample', label: '◐ 6-Mo' }, jans: { status: 'sample', label: '◐ 6-Mo' } },
        { group: 'Group C · Sub 6', step: '1,000-hr Steady-State Life / HTRB', method: 'TM 1026 / 1038', detail: '1,000-hr life test with post-stress delta parameter limits', jan: { status: 'sample', label: '◐ 6-Mo' }, jantx: { status: 'sample', label: '◐ 6-Mo' }, jantxv: { status: 'sample', label: '◐ 6-Mo' }, jans: { status: 'sample', label: '◐ 6-Mo' } },
        { group: 'Group D (RHA)', step: 'Total Ionizing Dose (TID) & Neutron Fluence', method: 'TM 1019 / TM 1017', detail: 'TID M(3k)→H(1M rad(Si)) & neutron fluence per wafer/lot', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'opt', label: '★ If RHA' }, jans: { status: 'opt', label: '★ If RHA' } },
        { group: 'Group E · Sub 1/2', step: 'Qual Thermal Shock, Mechanical & 1,000-hr Life', method: 'App. E Table E-IX', detail: 'Initial qualification & major design/process change verification', jan: { status: 'req', label: '☑ Qual' }, jantx: { status: 'req', label: '☑ Qual' }, jantxv: { status: 'req', label: '☑ Qual' }, jans: { status: 'req', label: '☑ Qual' } },
        { group: 'Group E · SEE', step: 'Single Event Effects (Heavy Ion / Proton)', method: 'MIL-STD-750 TM 1080', detail: 'SEB / SEGR / SEL characterization when specified', jan: { status: 'none', label: '—' }, jantx: { status: 'none', label: '—' }, jantxv: { status: 'none', label: '—' }, jans: { status: 'opt', label: '★ If SEE' } }
      ]
    },
    guide38534: {
      levels: [
        { level: 'Class H (Military)', target: 'Military / Aerospace & Defense Hybrids / MCMs', screening: 'Element eval (Class H), 100% pre-cap visual, temp cycle, constant accel, burn-in (160 hr), seal, final electricals', qci: 'Group A (in-line/lot), Group B (in-line/lot), Group C (1st lot / changes), Group D (via element eval)' },
        { level: 'Class K (Space)', target: 'Spacecraft, Launch & Critical Flight Hybrids / MCMs', screening: 'Stringent Element Eval (240-hr die burn-in, SEM, WLA), 100% non-destr bond pull, pre-cap, PIND, 2× burn-in (160+160 or 320 hr), X-ray, PDA ≤2%', qci: 'Group A (lot), Group B (end-of-line), Group C (1st lot / changes), Group D + RHA options' }
      ],
      pedigreeColumns: [
        { key: 'h', label: 'Class H (Mil)' },
        { key: 'k', label: 'Class K (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Element Evaluation (Die, Passives, Substrates)', method: 'MIL-PRF-38534 App. C', detail: 'Wire-bond/die-shear sample, SEM & 240-hr +125 °C burn-in on Class K active die', h: { status: 'sample', label: '◐ Cond H' }, k: { status: 'req', label: '☑ Cond K' } },
        { seq: 2, step: 'Nondestructive Wire-Bond Pull', method: 'MIL-STD-883 TM 2023', detail: '100% bond pull on all internal wire bonds before pre-cap', h: { status: 'opt', label: '★ Sample/Opt' }, k: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Internal Visual (Pre-Cap)', method: 'MIL-STD-883 TM 2017', detail: '100% microscopic hybrid die, passive, substrate & wire inspection', h: { status: 'req', label: '☑ 100%' }, k: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Temperature Cycling', method: 'MIL-STD-883 TM 1010', detail: '10 cycles −65 °C to +150 °C (Cond C)', h: { status: 'req', label: '☑ 100%' }, k: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Constant Acceleration', method: 'MIL-STD-883 TM 2001', detail: 'Centrifuge stress (typically 3,000–5,000 g Y1 for large hybrids)', h: { status: 'req', label: '☑ 100%' }, k: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'PIND (Particle Impact Noise)', method: 'MIL-STD-883 TM 2020', detail: 'Acoustic detection of loose conductive particles in sealed cavity', h: { status: 'opt', label: '★ If Spec' }, k: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Pre-Burn-In Electricals & Burn-In + PDA', method: 'TM 1015', detail: 'Class H: 160 hr @ +125 °C (PDA ≤10%); Class K: 320 hr (2×160 hr, PDA ≤2%)', h: { status: 'req', label: '☑ 160 hr' }, k: { status: 'req', label: '☑ 320 hr' } },
        { seq: 8, step: 'Hermetic Seal (Fine & Gross Leak)', method: 'MIL-STD-883 TM 1014', detail: 'Helium fine leak & fluorocarbon/optical gross leak', h: { status: 'req', label: '☑ 100%' }, k: { status: 'req', label: '☑ 100%' } },
        { seq: 9, step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-883 TM 2012', detail: '2-axis X-ray for die attach voids, wire sweep & conductive particles', h: { status: 'none', label: '—' }, k: { status: 'req', label: '☑ 100%' } },
        { seq: 10, step: 'Final Electricals & External Visual', method: 'Group A / TM 2009', detail: '100% static/dynamic electricals (+25/−55/+125 °C) & external visual', h: { status: 'req', label: '☑ 100%' }, k: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Group A · Sub 1–4', step: 'Electricals (+25 °C, Max & Min Temp)', method: 'MIL-PRF-38534', detail: 'Static, functional & switching parameters across rated temp range', h: { status: 'req', label: '☑ 100% / In-Line' }, k: { status: 'req', label: '☑ 100% / Lot' } },
        { group: 'Group B · Sub 1', step: 'Physical Dimensions', method: 'MIL-STD-883 TM 2016', detail: 'Package outline & lead/pin dimensional conformance', h: { status: 'sample', label: '◐ Sample' }, k: { status: 'sample', label: '◐ Sample' } },
        { group: 'Group B · Sub 2', step: 'Resistance to Solvents & Solderability', method: 'TM 2015 / TM 2003', detail: 'Marking permanence & lead/pad solderability', h: { status: 'sample', label: '◐ Sample' }, k: { status: 'sample', label: '◐ Sample' } },
        { group: 'Group B · Sub 3', step: 'Wire-Bond Strength & Die Shear', method: 'TM 2011 / TM 2019', detail: 'Destructive wire-bond pull & die/substrate shear (or in-line monitor)', h: { status: 'sample', label: '◐ In-Line' }, k: { status: 'sample', label: '◐ End-of-Line' } },
        { group: 'Group B · Sub 4', step: 'Internal Water-Vapor Content (RGA)', method: 'MIL-STD-883 TM 1018', detail: 'Residual Gas Analysis (<5,000 ppmv H₂O) on hermetic cavities', h: { status: 'sample', label: '◐ Periodic' }, k: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Thermal Shock, Temp Cycle & Moisture', method: 'TM 1011 / 1010 / 1004', detail: 'Environmental stress on 1st lot & major process changes', h: { status: 'sample', label: '◐ Qual/Chg' }, k: { status: 'sample', label: '◐ Qual/Chg' } },
        { group: 'Group C · Sub 2', step: 'Mechanical Shock, Vibration & Accel', method: 'TM 2002 / 2007 / 2001', detail: 'Mechanical integrity verification on 1st lot & major changes', h: { status: 'sample', label: '◐ Qual/Chg' }, k: { status: 'sample', label: '◐ Qual/Chg' } },
        { group: 'Group C · Sub 3', step: '1,000-hr Steady-State Life (+125 °C)', method: 'MIL-STD-883 TM 1005', detail: '1,000-hr operating life with post-stress electrical deltas', h: { status: 'sample', label: '◐ Qual/Chg' }, k: { status: 'sample', label: '◐ Qual/Chg' } },
        { group: 'Group D (Elem)', step: 'Package / Element Evaluation & RHA', method: 'App. C / TM 1019', detail: 'Satisfied via incoming element eval + RHA TID/SEE when ordered', h: { status: 'sample', label: '◐ Elem Eval' }, k: { status: 'req', label: '☑ Elem + RHA' } }
      ]
    },
    guide55310: {
      levels: [
        { level: 'Class B (Military)', target: 'Standard Military & Avionics Clock Oscillators', screening: 'Group A 100% screening (temp cycle, constant accel, burn-in 160 hr, seal, electricals)', qci: 'Group B (lot/periodic) & Group C (periodic)' },
        { level: 'Class S (Space)', target: 'Spacecraft, Launch & Precision Timing (Flight)', screening: 'Swept synthetic quartz, 100% non-destr bond pull, pre-cap visual, PIND, 240-hr burn-in + aging, X-ray, PDA', qci: 'Group B (every lot) & Group C (periodic) + RHA/Outgassing' }
      ],
      pedigreeColumns: [
        { key: 'b', label: 'Class B (Mil)' },
        { key: 's', label: 'Class S (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Swept Quartz & Element Evaluation', method: 'MIL-PRF-55310', detail: 'Swept synthetic quartz (radiation-tolerant) & MIL-PRF-38534 element eval', b: { status: 'opt', label: '★ Std Quartz' }, s: { status: 'req', label: '☑ Swept Qtz' } },
        { seq: 2, step: 'Nondestructive Wire-Bond Pull', method: 'MIL-STD-883 TM 2023', detail: '100% non-destructive bond pull on hybrid/oscillator wires', b: { status: 'none', label: '—' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Pre-Crystal & Pre-Cap Visual Inspection', method: 'TM 2017 / §4.8', detail: 'Internal inspection before & after crystal mount/Au adjust', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Temperature Cycling / Thermal Shock', method: 'TM 1010 / TM 107', detail: '10 cycles −55/+125 °C (or −65/+150 °C)', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Constant Acceleration / Random Vibration', method: 'TM 2001 / TM 214', detail: 'Centrifuge (5,000 g) and/or 3-axis random vibration', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'PIND (Particle Impact Noise)', method: 'MIL-STD-883 TM 2020', detail: 'Acoustic loose-particle detection in hermetic oscillator can', b: { status: 'none', label: '—' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Burn-In & Frequency Aging + PDA', method: 'TM 1015 / §4.8', detail: 'Class B: 160 hr; Class S: 240 hr min + 30-day projected aging & PDA', b: { status: 'req', label: '☑ 160 hr' }, s: { status: 'req', label: '☑ 240 hr + Age' } },
        { seq: 8, step: 'Hermetic Seal (Fine & Gross Leak)', method: 'MIL-STD-883 TM 1014', detail: 'Helium fine leak (≤5×10⁻⁸ atm·cc/s) & gross leak', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 9, step: 'Radiographic Inspection (X-Ray)', method: 'TM 2012 / TM 209', detail: '2-axis X-ray for crystal mount, leads & internal clearance', b: { status: 'none', label: '—' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 10, step: 'Final Electricals (Freq, Stability, Phase Noise)', method: 'Group A', detail: 'Freq accuracy, temp stability, duty cycle, rise/fall, supply current', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL / Design Qualification', method: 'MIL-PRF-55310', detail: 'Full electrical, aging, shock/vib, moisture, solderability & life', b: { status: 'req', label: '☑ Qual' }, s: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Sub 1', step: 'Electricals Across Operating Temp Range', method: 'MIL-PRF-55310', detail: 'Freq vs. temp, output waveform, start-up, power & phase noise', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } },
        { group: 'Group B · Sub 1', step: 'Physical Dimensions & External Visual', method: 'TM 2016 / TM 2009', detail: 'Package outline, pin finish & marking', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Solderability & Resistance to Solvents', method: 'TM 2003 / TM 2015', detail: 'Lead solder wetting & laser/ink marking permanence', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 3', step: 'Bond Pull, Die Shear & DPA', method: 'TM 2011 / TM 2019', detail: 'Destructive bond strength, die/crystal shear & cross-section', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 4', step: 'Internal Water-Vapor Content (RGA)', method: 'MIL-STD-883 TM 1018', detail: 'Residual Gas Analysis (<5,000 ppmv H₂O)', b: { status: 'none', label: '—' }, s: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Shock, Vibration, Moisture & Salt Atm.', method: 'TM 2002/2007/1004/1009', detail: 'Periodic mechanical & environmental stress battery', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: '1,000-hr Life & Long-Term Aging', method: 'MIL-STD-883 TM 1005', detail: '1,000-hr operating life + frequency aging drift check', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Periodic' } }
      ]
    },
    guide83513: {
      levels: [
        { level: 'Standard Military (Cad/Ni)', target: 'Tactical, Avionics & Ground Micro-D Interconnects', screening: 'Group A 100% visual, DWV, IR, contact resistance & mating/unmating', qci: 'Group B (sample) & Group C (periodic QPL retention)' },
        { level: 'Space-Grade (Class M / Mod 429)', target: 'Spacecraft, Payload & Vacuum Micro-D (Low Outgassing)', screening: 'Non-cadmium finish (Ni/Au/SS), ASTM E595 outgassing (TML ≤1%, CVCM ≤0.1%), 100% Group A + thermal vacuum/bakeout', qci: 'Lot-by-lot Group B + NASA EEE-INST-002 screening & DPA' }
      ],
      pedigreeColumns: [
        { key: 'std', label: 'Std Mil' },
        { key: 'space', label: 'Space (Mod 429)' }
      ],
      matrix: [
        { seq: 1, step: 'Shell Finish & Non-Magnetic / Cd Ban', method: 'MIL-DTL-83513', detail: 'Electroless Ni (M), Au, or Passivated SS (Cadmium prohibited in space)', std: { status: 'req', label: '☑ QPL' }, space: { status: 'req', label: '☑ No Cd/Sn' } },
        { seq: 2, step: 'Outgassing & Thermal Vacuum Bakeout', method: 'ASTM E595 / SP-R-0022A', detail: 'TML ≤1.0%, CVCM ≤0.1% (special fluoroelastomer / fluorosilicone seals)', std: { status: 'sample', label: '◐ Material' }, space: { status: 'req', label: '☑ 100% Bake' } },
        { seq: 3, step: 'Visual & Mechanical Examination', method: 'Group A', detail: '100% contact alignment, insert retention, marking & hardware', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Dielectric Withstanding Voltage (DWV)', method: 'MIL-STD-202 TM 301', detail: '600 VAC RMS sea-level / 150 VAC @ 70,000 ft between contacts & shell', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Insulation Resistance (IR)', method: 'MIL-STD-202 TM 302', detail: '≥5,000 MΩ at 500 VDC (ambient)', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Contact Resistance (Low-Level / Rated)', method: 'MIL-DTL-83513', detail: 'Twist-pin contact resistance (≤8 mΩ typ.) & crimp/solder integrity', std: { status: 'sample', label: '◐ Sample' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Mating & Unmating Force', method: 'MIL-DTL-83513', detail: 'Engagement/separation force within pin-count limits', std: { status: 'sample', label: '◐ Sample' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 8, step: 'Cryogenic / Thermal Shock (Space Opt)', method: 'MIL-STD-202 TM 107', detail: '−55 °C to +125 °C (or −65/+150 °C) thermal cycling', std: { status: 'sample', label: '◐ Grp C' }, space: { status: 'sample', label: '◐ Lot Sample' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Qualification', method: 'MIL-DTL-83513', detail: 'Full mechanical, environmental, durability (500 cycles), salt spray & fluid immersion', std: { status: 'req', label: '☑ Qual' }, space: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Sub 1', step: 'Visual, DWV, IR & Contact Resistance', method: 'MIL-DTL-83513', detail: '100% visual, DWV, IR; contact resistance & mating force', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { group: 'Group B · Sub 1', step: 'Mating/Unmating, Contact Retention & Dimensions', method: 'MIL-DTL-83513', detail: 'Pin/socket retention force (5 lb min) & dimensional check', std: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Solderability & Wire-Crimp Tensile', method: 'TM 208 / SAE-AS7928', detail: 'Pre-wired pigtail crimp pull & solder-cup wetting', std: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Thermal Shock & Humidity', method: 'TM 107 / TM 103', detail: '5 cycles −55/+125 °C & 10-day moisture resistance', std: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: 'Shock, Vibration & Durability (500 Cycles)', method: 'TM 213 / TM 204', detail: '50 g shock, 20 g sine/random vib & 500 mating cycles', std: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 3', step: 'Salt Spray & Fluid Immersion', method: 'TM 101 / MIL-STD-1344', detail: '48-hr salt spray corrosion & aerospace fluid resistance', std: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } }
      ]
    },
    guide27: {
      levels: [
        { level: 'M (Standard Military)', target: 'Ground & Avionics Transformers/Inductors (Grade 4/5/6)', screening: 'Group A (100% electricals, DWV, IR, visual) + Group B/C', qci: 'Group B & periodic Group C (60-mo qual retention)' },
        { level: 'C / T (High-Rel / Space)', target: 'Missile, Space & Critical Flight Magnetics', screening: '100% thermal shock, 100% burn-in / voltage stress, corona (if >100 V/mil), seal (Grade 4), X-ray/DPA', qci: 'Lot-by-lot Group B + periodic Group C' }
      ],
      pedigreeColumns: [
        { key: 'm', label: 'Level M (Std)' },
        { key: 't', label: 'Level C / T (Hi-Rel)' }
      ],
      matrix: [
        { seq: 1, step: 'Grade & Class Material Verification', method: 'MIL-PRF-27 / MW-1000', detail: 'Grade 4 (Hermetic), 5 (Encapsulated), 6 (Open); Class Q–V (up to +170 °C)', m: { status: 'req', label: '☑ Lot' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 2, step: 'Thermal Shock Screening', method: 'MIL-STD-202 TM 107', detail: 'Temperature cycling across rated class range (e.g., −55 °C to +130 °C)', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Seal / Immersion (Grade 4 Hermetic)', method: 'MIL-STD-202 TM 112/104', detail: 'Hermetic seal / hot-water immersion bubble test', m: { status: 'sample', label: '◐ Sample' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'DWV, Induced Voltage & Insulation Resistance', method: 'TM 301 / TM 302', detail: 'Dielectric withstanding voltage, 2× induced voltage & IR', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Inductance, Turns Ratio, DCR & Polarity', method: 'MIL-PRF-27', detail: '100% winding electrical parameter & phase/polarity verification', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Corona Discharge (If >100 V/mil)', method: 'MIL-PRF-27', detail: 'Partial discharge test on high-voltage windings', m: { status: 'opt', label: '★ If HV' }, t: { status: 'req', label: '☑ If HV' } },
        { seq: 7, step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-202 TM 209', detail: 'Internal winding, lead dress & potting void inspection', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 8, step: 'Visual & Mechanical Examination', method: 'Group A', detail: 'Dimensions, marking, terminal finish & workmanship', m: { status: 'sample', label: '◐ Sample' }, t: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Qualification (Table VI)', method: 'MIL-PRF-27 §4.4', detail: 'Full electrical, thermal shock, moisture, shock/vib, overload, life (60-mo retention)', m: { status: 'req', label: '☑ Qual' }, t: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Sub 1', step: 'DWV, Induced Voltage, IR & Winding Electricals', method: 'TM 301 / TM 302', detail: '100% L, DCR, turns ratio, polarity, DWV & IR', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Sub 2', step: 'Visual, Mechanical & Seal (Grade 4)', method: 'MIL-PRF-27', detail: 'Workmanship, dimensions & hermetic seal', m: { status: 'sample', label: '◐ Sample' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group B · Sub 1', step: 'Thermal Shock', method: 'MIL-STD-202 TM 107', detail: '5+ cycles across rated operating temp range', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Temperature Rise & Overload', method: 'MIL-PRF-27', detail: 'Rated load temp rise & short-time overload verification', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 3', step: 'Solderability & Terminal Strength', method: 'TM 208 / TM 211', detail: 'Lead/terminal pull, bend & solder wetting', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Moisture Resistance & Immersion', method: 'TM 106 / TM 104', detail: '10-day humidity cycling + post-stress IR/DWV', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: 'Mechanical Shock & High-Freq Vibration', method: 'TM 213 / TM 204', detail: 'Cond D vibration (20 g, 10–2,000 Hz) & shock', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 3', step: 'Life Expectancy (10,000-hr Rated Temp)', method: 'MIL-PRF-27', detail: 'Continuous energized life test at max operating temp', m: { status: 'sample', label: '◐ 60-Mo' }, t: { status: 'sample', label: '◐ Periodic' } }
      ]
    },
    guide981: {
      levels: [
        { level: 'Class B (Aerospace / Ground)', target: 'Non-Critical Flight & Mission-Essential Ground Magnetics', screening: 'Group A 100% screening (thermal shock, electricals, DWV, IR, visual); Type R/RMA flux', qci: 'Group A (every lot) + Group B (periodic / as specified)' },
        { level: 'Class S (Space Flight)', target: 'Custom Spaceborne Transformers, Inductors & Chokes', screening: 'Full trace/SLDC, low-outgassing materials, Type R flux, 100% pre-encap visual, thermal shock, burn-in, X-ray, electricals', qci: 'Mandatory Group A (100%) + Group B Lot Qualification (every lot)' }
      ],
      pedigreeColumns: [
        { key: 'b', label: 'Class B (Mil)' },
        { key: 's', label: 'Class S (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Materials, Outgassing & Traceability (SLDC)', method: 'MIL-STD-981 / ASTM E595', detail: 'Low-outgassing encapsulants, MIL-STD-975 internal parts, Type R flux (S)', b: { status: 'req', label: '☑ Approved' }, s: { status: 'req', label: '☑ SLDC + Outgas' } },
        { seq: 2, step: 'In-Process / Pre-Encapsulation Visual', method: 'MIL-STD-981', detail: '100% winding, lead-dress, solder joint & core-gap inspection before potting', b: { status: 'sample', label: '◐ Sample' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Thermal Shock / Temperature Cycling', method: 'MIL-STD-202 TM 107', detail: '25 cycles (Class S) −55 °C to +125 °C/+130 °C to precipitate potting cracks', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100% (25 cyc)' } },
        { seq: 4, step: 'Burn-In / Power Conditioning', method: 'MIL-STD-981', detail: '168-hr (Class S) energized/thermal burn-in at rated temp & current', b: { status: 'none', label: '—' }, s: { status: 'req', label: '☑ 100% (168 hr)' } },
        { seq: 5, step: 'Seal / Immersion (Hermetic or Encapsulated)', method: 'TM 112 / TM 104', detail: 'Gross/fine leak or thermal-shock immersion check', b: { status: 'sample', label: '◐ Sample' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-981 App. B', detail: '2-axis X-ray for potting voids, wire-to-core clearance & solder', b: { status: 'none', label: '—' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Group A Electricals (L, Q, DCR, DWV, IR)', method: 'MIL-STD-981', detail: '100% inductance, leakage L, DCR, turns ratio, DWV, IR & saturation', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } },
        { seq: 8, step: 'External Visual & Mechanical', method: 'MIL-STD-981', detail: 'Dimensions, weight, finish & permanent serialization', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Group A · Sub 1', step: 'Visual & Mechanical Examination', method: 'MIL-STD-981', detail: '100% external workmanship, dimensions & serialization', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Sub 2', step: 'Electricals (L, DCR, Turns Ratio, Q, DWV, IR)', method: 'MIL-STD-981', detail: '100% screening electricals pre/post thermal shock & burn-in', b: { status: 'req', label: '☑ 100%' }, s: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Sub 3', step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-981 App. B', detail: '100% 2-axis X-ray (Class S)', b: { status: 'none', label: '—' }, s: { status: 'req', label: '☑ 100%' } },
        { group: 'Group B · Sub 1', step: 'Thermal Shock & Moisture Resistance', method: 'TM 107 / TM 106', detail: 'Lot sample environmental cycling & 10-day humidity', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Mechanical Shock & Random/Sine Vibration', method: 'TM 213 / TM 204 / 214', detail: 'Launch-profile vibration & shock structural verification', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 3', step: 'Solderability & Terminal Strength', method: 'TM 208 / TM 211', detail: 'Lead pull/twist & solder wetting verification', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 4', step: 'Temperature Rise, Overload & Life (1,000 hr)', method: 'MIL-STD-981', detail: 'Self-heating ΔT, overload & 1,000-hr life test on lot sample', b: { status: 'sample', label: '◐ Periodic' }, s: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 5', step: 'Destructive Physical Analysis (DPA)', method: 'MIL-STD-981', detail: 'Cross-section of coil, insulation, potting & solder joints', b: { status: 'none', label: '—' }, s: { status: 'sample', label: '◐ Every Lot' } }
      ]
    },
    guide32700: {
      levels: [
        { level: 'M (Standard Reliability)', target: 'Military / Defense High-Rel Polymer Tantalum', screening: 'Group A 100% voltage aging/conditioning, DCL, Cap, DF, ESR & visual', qci: 'Periodic Group B & Group C retention' },
        { level: 'T (Space / High-Rel)', target: 'Space & Critical Flight Polymer Tantalum', screening: '100% voltage aging + Surge Current Option C (−55/+85 °C) + 100% X-ray + 100% DCL/Cap/DF/ESR + PRAM', qci: 'Mandatory lot-by-lot Group B (incl. DPA) + periodic Group C' }
      ],
      pedigreeColumns: [
        { key: 'm', label: 'Level M (Std)' },
        { key: 't', label: 'Level T (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Polymer Cathode & Termination Control', method: 'MIL-PRF-32700', detail: 'Conductive polymer cathode (benign failure mode); Sn/Pb or Au finish', m: { status: 'req', label: '☑ Lot' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 2, step: 'Voltage Aging / Conditioning', method: 'MIL-PRF-32700', detail: '100% elevated-voltage/temp aging (typically 40–100 hr)', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Surge Current Screening', method: 'Opt A / B / C', detail: '10 charge/discharge cycles (Opt C: −55 °C & +85 °C for Space T)', m: { status: 'opt', label: '★ Opt A/B/C' }, t: { status: 'req', label: '☑ 100% (Opt C)' } },
        { seq: 4, step: 'DCL, Capacitance, DF & ESR', method: 'Group A', detail: '100% +25 °C electrical verification (ultra-low ESR)', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-202 TM 209', detail: 'Internal anode, leadframe weld & molding inspection', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Visual & Mechanical Inspection', method: 'Group A', detail: 'Workmanship, polarity marking & dimensions', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Polymer Reliability Assessment (PRAM)', method: 'MIL-PRF-32700', detail: 'Accelerated life / reliability assessment for polymer failure-rate', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Lot/Periodic' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval', method: 'MIL-PRF-32700', detail: 'Full CV/case-size qual (DCL/Cap/DF/ESR, surge, moisture, 2,000-hr life, DPA)', m: { status: 'req', label: '☑ Qual' }, t: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Sub 1', step: 'Voltage Aging & Surge Current', method: 'MIL-PRF-32700', detail: '100% voltage conditioning + Surge Opt A/B/C (Opt C for T)', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100% + Opt C' } },
        { group: 'Group A · Sub 2', step: 'DCL, Cap, DF, ESR & Visual', method: 'MIL-PRF-32700', detail: '100% +25 °C electricals & visual/polarity', m: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group A · Sub 3', step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-202 TM 209', detail: '100% internal X-ray (Space Level T)', m: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { group: 'Group B · Sub 1', step: 'Thermal Shock & Surge Voltage', method: 'TM 107 / MIL-PRF-32700', detail: '−55/+125 °C thermal shock & surge voltage', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Biased Humidity / Moisture Resistance', method: 'TM 103 / TM 106', detail: '85 °C / 85% RH biased humidity & moisture check (polymer critical)', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 3', step: 'Solderability & Resistance to Soldering Heat', method: 'TM 208 / TM 210', detail: 'Reflow thermal stress (3× 260 °C) & wetting', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 4', step: 'Destructive Physical Analysis (DPA)', method: 'MIL-PRF-32700', detail: 'Cross-section & internal construction verification', m: { status: 'none', label: '—' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Stability at Low & High Temps', method: 'MIL-PRF-32700', detail: 'DCL/Cap/DF/ESR at −55 °C, +85 °C & +105/+125 °C', m: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: '2,000-hr Life & PRAM Retention', method: 'MIL-STD-202 TM 108', detail: '2,000-hr rated/derated life & PRAM failure-rate maintenance', m: { status: 'sample', label: '◐ 2k hr' }, t: { status: 'sample', label: '◐ 2k hr + PRAM' } }
      ]
    },
    guide38535: {
      levels: [
        { level: 'QML-Q (Class Q)', target: 'Military / Defense Monolithic Microcircuits', screening: 'TM 5004 Class B flow: 100% pre-cap, temp cycle, constant accel, burn-in (160 hr), seal, PDA ≤5%', qci: 'TM 5005 Group A (every lot), Group B (lot), Group C/D (periodic), Group E (qual/RHA)' },
        { level: 'QML-V (Class V)', target: 'Spaceflight & Critical Launch Monolithic ICs', screening: 'WLA + 100% non-destr bond pull, pre-cap, PIND, 240-hr burn-in, X-ray, PDA ≤3% (≤2% deltas)', qci: 'Lot-by-lot Group B + periodic Group C/D + Group E (RHA/SEE)' },
        { level: 'QML-Y (Ceramic Non-Hermetic)', target: 'Space High-Pin-Count Ceramic CGA / Flip-Chip', screening: 'Class V flow tailored for non-hermetic ceramic packages (no cavity PIND/seal; adds CSAM/moisture/outgassing)', qci: 'QML-V equivalent Groups A–E tailored for non-hermetic packages' },
        { level: 'Class N (Plastic QML)', target: 'Military / Aerospace Plastic Encapsulated Microcircuits', screening: 'PEM flow: CSAM/C-SAM, temp cycle, HAST/THB, burn-in, no cavity seal/PIND', qci: 'PEM Group A/B/C/D + MSL J-STD-020' }
      ],
      pedigreeColumns: [
        { key: 'q', label: 'QML-Q' },
        { key: 'v', label: 'QML-V (Space)' },
        { key: 'y', label: 'QML-Y (Non-Herm)' },
        { key: 'n', label: 'Class N (PEM)' }
      ],
      matrix: [
        { seq: 1, step: 'Wafer Lot Acceptance (WLA) / SEM', method: 'TM 5007 / TM 2018', detail: 'SEM metallization, oxide integrity & wafer-level reliability', q: { status: 'none', label: '—' }, v: { status: 'req', label: '☑ Every Wafer' }, y: { status: 'req', label: '☑ Every Wafer' }, n: { status: 'sample', label: '◐ QML Plan' } },
        { seq: 2, step: 'Nondestructive Wire-Bond Pull', method: 'TM 2023', detail: '100% bond pull (wire-bonded); bump/underfill shear for flip-chip', q: { status: 'none', label: '—' }, v: { status: 'req', label: '☑ 100%' }, y: { status: 'opt', label: '★ If Wire' }, n: { status: 'none', label: '—' } },
        { seq: 3, step: 'Internal Visual (Pre-Cap)', method: 'TM 2010 (Cond A/B)', detail: 'Cond B for QML-Q; tighter Cond A for QML-V / QML-Y', q: { status: 'req', label: '☑ Cond B' }, v: { status: 'req', label: '☑ Cond A' }, y: { status: 'req', label: '☑ Cond A' }, n: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Temperature Cycling', method: 'TM 1010 (Cond C)', detail: '10+ cycles −65 °C to +150 °C', q: { status: 'req', label: '☑ 100%' }, v: { status: 'req', label: '☑ 100%' }, y: { status: 'req', label: '☑ 100%' }, n: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Constant Acceleration', method: 'TM 2001 (Cond E)', detail: '30,000 g Y1 centrifuge (derated for large packages)', q: { status: 'req', label: '☑ 100%' }, v: { status: 'req', label: '☑ 100%' }, y: { status: 'opt', label: '★ Tailored' }, n: { status: 'none', label: '—' } },
        { seq: 6, step: 'PIND (Particle Impact Noise)', method: 'TM 2020', detail: 'Acoustic loose-particle detection (cavity packages only)', q: { status: 'none', label: '—' }, v: { status: 'req', label: '☑ 100%' }, y: { status: 'none', label: '— (Non-Cav)' }, n: { status: 'none', label: '— (PEM)' } },
        { seq: 7, step: 'Burn-In & PDA', method: 'TM 1015', detail: 'QML-Q: 160 hr @ +125 °C (PDA ≤5%); QML-V/Y: 240 hr (PDA ≤3%)', q: { status: 'req', label: '☑ 160 hr' }, v: { status: 'req', label: '☑ 240 hr' }, y: { status: 'req', label: '☑ 240 hr' }, n: { status: 'req', label: '☑ 160+ hr' } },
        { seq: 8, step: 'Hermetic Seal or Acoustic Microscopy (CSAM)', method: 'TM 1014 / TM 2030', detail: 'Fine/gross leak for cavity Q/V; CSAM delamination check for Y/N', q: { status: 'req', label: '☑ Seal' }, v: { status: 'req', label: '☑ Seal' }, y: { status: 'req', label: '☑ CSAM' }, n: { status: 'req', label: '☑ CSAM' } },
        { seq: 9, step: 'Radiographic Inspection (X-Ray)', method: 'TM 2012', detail: '2-axis X-ray for die attach, wire sweep & lid seal', q: { status: 'none', label: '—' }, v: { status: 'req', label: '☑ 100%' }, y: { status: 'req', label: '☑ 100%' }, n: { status: 'opt', label: '★ Sample' } },
        { seq: 10, step: 'Final Electricals & External Visual', method: 'Group A / TM 2009', detail: '100% static/dynamic/functional electricals (+25/−55/+125 °C)', q: { status: 'req', label: '☑ 100%' }, v: { status: 'req', label: '☑ 100%' }, y: { status: 'req', label: '☑ 100%' }, n: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Group A · Sub 1–11', step: 'DC, AC, Functional & Temp Electricals', method: 'TM 5005', detail: 'Static, dynamic & switching across −55/+25/+125 °C', q: { status: 'req', label: '☑ 100%/Lot' }, v: { status: 'req', label: '☑ 100%/Lot' }, y: { status: 'req', label: '☑ 100%/Lot' }, n: { status: 'req', label: '☑ 100%/Lot' } },
        { group: 'Group B · Sub 1–6', step: 'Dimensions, Solvents, Solderability, Bond/Shear', method: 'TM 5005', detail: 'Mechanical/assembly lot checks (every lot for V/Y)', q: { status: 'sample', label: '◐ Periodic' }, v: { status: 'sample', label: '◐ Every Lot' }, y: { status: 'sample', label: '◐ Every Lot' }, n: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group B · RGA', step: 'Internal Water-Vapor Content (RGA)', method: 'TM 1018', detail: '<5,000 ppmv H₂O in sealed hermetic cavities', q: { status: 'sample', label: '◐ Periodic' }, v: { status: 'sample', label: '◐ Every Lot' }, y: { status: 'none', label: '—' }, n: { status: 'none', label: '—' } },
        { group: 'Group C · Sub 1', step: '1,000-hr Steady-State Life (+125 °C)', method: 'TM 1005', detail: 'Periodic reliability retention life test with deltas', q: { status: 'sample', label: '◐ Periodic' }, v: { status: 'sample', label: '◐ Periodic' }, y: { status: 'sample', label: '◐ Periodic' }, n: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group D · Sub 1–5', step: 'Package / Thermal Shock, Moisture, Vib & Salt', method: 'TM 5005', detail: 'Hermeticity, mechanical shock, vibration, moisture, HAST (N)', q: { status: 'sample', label: '◐ Periodic' }, v: { status: 'sample', label: '◐ Periodic' }, y: { status: 'sample', label: '◐ HAST/Outgas' }, n: { status: 'sample', label: '◐ HAST/MSL' } },
        { group: 'Group E · RHA/SEE', step: 'TID, ELDRS & Single Event Effects', method: 'TM 1019 / TM 1080', detail: 'TID (M/D/P/L/R/F/G/H), ELDRS (bipolar) & SEE when specified', q: { status: 'opt', label: '★ If RHA' }, v: { status: 'opt', label: '★ If RHA/SEE' }, y: { status: 'opt', label: '★ If RHA/SEE' }, n: { status: 'opt', label: '★ If RHA' } }
      ]
    },
    guide123: {
      levels: [
        { level: 'MIL-PRF-55681 (M/P/R/S)', target: 'Military / Defense PME MLCCs (CDR01–CDR35)', screening: '100% voltage conditioning (100 hr @ 2× Vr), DWV, Cap, DF, +25 °C IR + ER life-rate maintenance', qci: 'Group A (lot), Group B (periodic) & Group C (10k-hr ER life)' },
        { level: 'MIL-PRF-123 Level A', target: 'Space & Missile PME MLCCs (CKS51–CKS57)', screening: 'In-process visual + DPA, 100% thermal shock (20 cycles), 100% voltage conditioning (168 hr), +125 °C Hot IR, PDA', qci: 'Lot-by-lot Group B + periodic Group C (2,000-hr life)' },
        { level: 'MIL-PRF-123 Level T', target: 'Highest-Assurance Space PME MLCCs (No Ni Electrodes)', screening: 'All Level A screens PLUS 100% ultrasonic/SAM internal inspection (delaminations/voids)', qci: 'Lot-by-lot Group B + periodic Group C (no deletions)' }
      ],
      pedigreeColumns: [
        { key: 'cdr', label: '55681 (M/P/R/S)' },
        { key: 'a', label: '123 Level A' },
        { key: 't', label: '123 Level T (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'PME Electrode Control (No Ni Allowed)', method: 'MIL-PRF-123 / 55681', detail: 'Precious Metal Electrode (Pd/Ag) only; nickel internal electrodes prohibited', cdr: { status: 'req', label: '☑ PME' }, a: { status: 'req', label: '☑ PME' }, t: { status: 'req', label: '☑ PME' } },
        { seq: 2, step: 'In-Process Visual & DPA', method: 'MIL-PRF-123 §4.6', detail: '100% pre-termination visual & in-process DPA sample', cdr: { status: 'none', label: '—' }, a: { status: 'req', label: '☑ 100% Vis' }, t: { status: 'req', label: '☑ 100% Vis' } },
        { seq: 3, step: 'Thermal Shock (Group A)', method: 'MIL-STD-202 TM 107', detail: '20 cycles −55 °C to +125 °C (MIL-PRF-123) prior to voltage conditioning', cdr: { status: 'none', label: '—' }, a: { status: 'req', label: '☑ 20 cyc' }, t: { status: 'req', label: '☑ 20 cyc' } },
        { seq: 4, step: 'Voltage Conditioning (Burn-In)', method: '§4.6.3 / §4.6.4', detail: '55681: 100 hr @ 2× Vr; 123: 168 hr (up to 264 hr) @ 2× Vr, +125 °C', cdr: { status: 'req', label: '☑ 100 hr' }, a: { status: 'req', label: '☑ 168 hr' }, t: { status: 'req', label: '☑ 168 hr' } },
        { seq: 5, step: 'DWV, Cap, DF & +25 °C IR', method: 'TM 301 / 302 / 305', detail: 'DWV (2.5× Vr), Cap, DF & room-temp IR', cdr: { status: 'req', label: '☑ 100%' }, a: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Hot IR (+125 °C) & PDA', method: 'TM 302', detail: '100% +125 °C IR + strict PDA (≤1%–3% on 123)', cdr: { status: 'sample', label: '◐ Sample' }, a: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Ultrasonic / SAM Internal Exam', method: 'MIL-PRF-123 Level T', detail: '100% nondestructive ultrasonic delamination screening', cdr: { status: 'none', label: '—' }, a: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 8, step: 'Final Visual & Mechanical', method: 'Group A', detail: 'Workmanship, dimensions & SnPb/Au finish (pure Sn prohibited)', cdr: { status: 'sample', label: '◐ Sample' }, a: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval', method: 'MIL-PRF-123 / 55681', detail: 'Full dielectric/case-size qualification (123 requires 2,000-hr life & LVH)', cdr: { status: 'req', label: '☑ Qual' }, a: { status: 'req', label: '☑ Qual' }, t: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Screen', step: 'Thermal Shock, Voltage Cond., Electricals & Ultrasonic', method: 'MIL-PRF-123 / 55681', detail: '100% Group A screening per pedigree', cdr: { status: 'req', label: '☑ 100%' }, a: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100% + US' } },
        { group: 'Group A · Sample', step: 'DPA & Solderability', method: 'EIA-469 / TM 208', detail: 'Destructive Physical Analysis & termination solderability', cdr: { status: 'sample', label: '◐ Sample' }, a: { status: 'sample', label: '◐ Every Lot' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 1', step: 'Low-Voltage Humidity (LVH)', method: 'MIL-PRF-123 §4.6.15', detail: '85 °C / 85% RH biased at 1.3 VDC (screens micro-cracks)', cdr: { status: 'none', label: '—' }, a: { status: 'sample', label: '◐ Every Lot' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Life Test (+125 °C) & VTL/TC', method: 'TM 108 / §4.6', detail: '1,000/2,000-hr life & temperature characteristic', cdr: { status: 'sample', label: '◐ Periodic' }, a: { status: 'sample', label: '◐ Every Lot' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Resistance to Soldering Heat, Terminal Strength & Life', method: 'TM 210 / TM 211 / TM 108', detail: 'Periodic mechanical, reflow & 2,000/10,000-hr ER life maintenance', cdr: { status: 'sample', label: '◐ 10k hr ER' }, a: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } }
      ]
    },
    guide39016: {
      levels: [
        { level: 'MIL-PRF-83536 (Std)', target: 'High-Rel Aerospace & Defense Relays (2–25 A)', screening: 'Group A 100% coil/contact resistance, operate/release, DWV, IR, seal, run-in', qci: 'Group B (lot/periodic) & Group C (periodic)' },
        { level: 'MIL-PRF-39016 (ER L/M/P/R)', target: 'Established Reliability Sensitive Relays (Low-Level → 2 A)', screening: '100% miss-testing / low-level contact resistance, run-in (5,000+ cycles), seal, electricals', qci: 'Group B (lot) & Group C (ER failure-rate life maintenance)' },
        { level: 'Space / High-Rel (PIND + X-Ray)', target: 'Spacecraft & Launch Pyrotechnic / Bus Relays', screening: 'All ER/83536 screens PLUS 100% PIND, 100% 2-axis X-ray, random vibe & tighter seal/DPA', qci: 'Lot-by-lot Group B + periodic Group C + DPA' }
      ],
      pedigreeColumns: [
        { key: 'std', label: '83536 (Std)' },
        { key: 'er', label: '39016 (ER L–R)' },
        { key: 'space', label: 'Space (PIND/X-Ray)' }
      ],
      matrix: [
        { seq: 1, step: 'Pre-Cap Internal Visual & Cleanliness', method: 'MIL-PRF-39016 / 83536', detail: '100% internal contact, armature, coil & weld inspection before seal', std: { status: 'req', label: '☑ 100%' }, er: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 2, step: 'Run-In / Mechanical Conditioning', method: 'MIL-PRF-39016', detail: '5,000–10,000 cycle contact run-in at rated/low-level load', std: { status: 'req', label: '☑ Run-In' }, er: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Miss-Testing (Low-Level Contact Resistance)', method: 'MIL-PRF-39016', detail: 'Monitors contact resistance on every cycle to catch contamination', std: { status: 'opt', label: '★ If Low-Lvl' }, er: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Thermal Shock / High-Low Temp Operation', method: 'MIL-STD-202 TM 107', detail: 'Operate/release & contact resistance at −65 °C and +125 °C', std: { status: 'sample', label: '◐ Sample' }, er: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'PIND (Particle Impact Noise)', method: 'MIL-STD-202 TM 2052', detail: 'Acoustic loose-particle detection in hermetically sealed relay can', std: { status: 'opt', label: '★ If Spec' }, er: { status: 'opt', label: '★ If Spec' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Hermetic Seal (Fine & Gross Leak)', method: 'MIL-STD-202 TM 112', detail: 'Helium fine leak & gross leak bubble test', std: { status: 'req', label: '☑ 100%' }, er: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-202 TM 209', detail: '2-axis X-ray for contact gap, weld & internal debris', std: { status: 'none', label: '—' }, er: { status: 'none', label: '—' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 8, step: 'Final Electricals (DWV, IR, Timing, Coil R)', method: 'Group A', detail: '100% pickup/dropout voltage, bounce, operate/release time, DWV, IR', std: { status: 'req', label: '☑ 100%' }, er: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval', method: 'MIL-PRF-39016 / 83536', detail: 'Full electrical, shock, vibration, overload, 100k-cycle life & seal', std: { status: 'req', label: '☑ Qual' }, er: { status: 'req', label: '☑ Qual' }, space: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Sub 1', step: 'Electricals, Miss-Test, Seal & Visual', method: 'MIL-PRF-39016 / 83536', detail: '100% Group A screening electricals & hermeticity', std: { status: 'req', label: '☑ 100%' }, er: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100% + PIND' } },
        { group: 'Group B · Sub 1', step: 'Solderability & Terminal Strength', method: 'TM 208 / TM 211', detail: 'Pin/hook/header pull & solder wetting', std: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Vibration, Shock & Overload', method: 'TM 204 / TM 213', detail: 'Contact chatter (<10 µs) under vibration & mechanical shock', std: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 3', step: 'Destructive Physical Analysis (DPA)', method: 'MIL-STD-1580', detail: 'Cross-section of welds, glass-to-metal seals & contacts', std: { status: 'none', label: '—' }, er: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Moisture, Salt Spray & Thermal Shock', method: 'TM 106 / TM 101 / TM 107', detail: 'Periodic environmental & corrosion resistance', std: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: 'Mechanical & Electrical Life (100k Cycles / ER)', method: 'MIL-PRF-39016 / 83536', detail: 'Rated-load & low-level life test for ER failure-rate maintenance', std: { status: 'sample', label: '◐ Periodic' }, er: { status: 'sample', label: '◐ ER Life' }, space: { status: 'sample', label: '◐ Periodic' } }
      ]
    },
    guide38999: {
      levels: [
        { level: 'Class W (Cd/Al)', target: 'Military Ground / Airborne Corrosion-Resistant', screening: 'Olive-drab Cadmium over Ni on Al; 500-hr salt spray; prohibited in space/vacuum', qci: 'Group A (100% IR/DWV/visual) + Group B/C periodic' },
        { level: 'Class F / Z (Ni / Zn-Ni)', target: 'Avionics, Ground & Non-Cd / RoHS-Friendly Defense', screening: 'Electroless Ni (F: 48-hr salt) or Black Zn-Ni (Z: 500-hr salt); EMI shell-to-shell grounding', qci: 'Group A + Group B/C periodic' },
        { level: 'Class K / N / G (Space / SS)', target: 'Spacecraft, Launch & Thermal-Vacuum Connectors', screening: 'Passivated SS (K/N) or Space Al Ni (G), non-Cd/non-Sn, ASTM E595 low-outgassing seals + bakeout', qci: 'Lot Group A + Group B + thermal-vac outgassing cert' }
      ],
      pedigreeColumns: [
        { key: 'w', label: 'Class W (Cd)' },
        { key: 'fz', label: 'Class F/Z (Ni/Zn-Ni)' },
        { key: 'space', label: 'Class K/N/G (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Shell & Contact Plating Verification', method: 'MIL-DTL-38999 / XRF', detail: 'Verify non-Cd, non-pure-Sn finish (50 µin Au over Ni on contacts per AS39029)', w: { status: 'req', label: '☑ Cd (No Vac)' }, fz: { status: 'req', label: '☑ Ni / Zn-Ni' }, space: { status: 'req', label: '☑ Ni / SS / Au' } },
        { seq: 2, step: 'Outgassing & Thermal-Vac Bakeout', method: 'ASTM E595 / NASA SP-R-0022A', detail: 'Fluorosilicone grommet/insert bakeout to TML ≤1.0%, CVCM ≤0.1%', w: { status: 'none', label: '—' }, fz: { status: 'opt', label: '★ If Vac' }, space: { status: 'req', label: '☑ 100% Bakeout' } },
        { seq: 3, step: 'Contact Engagement & Separation Force', method: 'SAE AS39029 / EIA-364-37', detail: 'Probe test verifying socket retention & wipe integrity', w: { status: 'sample', label: '◐ Sample' }, fz: { status: 'sample', label: '◐ Sample' }, space: { status: 'req', label: '☑ 100% / Lot' } },
        { seq: 4, step: 'Insulation Resistance (IR)', method: 'EIA-364-21 / TM 302', detail: '5,000 MΩ min @ +25 °C (500 VDC) between contacts & shell', w: { status: 'req', label: '☑ 100%' }, fz: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Dielectric Withstanding Voltage (DWV)', method: 'EIA-364-20 / TM 301', detail: 'Sea-level & 70,000-ft altitude hi-pot per Service Rating (M/I/II)', w: { status: 'req', label: '☑ 100%' }, fz: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Shell-to-Shell EMI Conductivity', method: 'MIL-DTL-38999 §4.5.25', detail: 'Verify ≤1.0–2.5 mV drop across mated EMI grounding fingers', w: { status: 'sample', label: '◐ Sample' }, fz: { status: 'req', label: '☑ Low mV' }, space: { status: 'req', label: '☑ Lot' } },
        { seq: 7, step: 'Hermetic Seal (Class Y / N / H)', method: 'MIL-STD-202 TM 112', detail: 'Glass-to-metal hermetic receptacle leak ≤1×10⁻⁷ atm·cc/s He', w: { status: 'none', label: '—' }, fz: { status: 'none', label: '—' }, space: { status: 'opt', label: '★ If Hermetic' } },
        { seq: 8, step: 'Final Visual, Scoop-Proof & Marking', method: 'Group A', detail: 'Pin alignment, polarization keys, insert clocking & FOD inspection', w: { status: 'req', label: '☑ 100%' }, fz: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Qualification', method: 'MIL-DTL-38999', detail: 'Full mechanical, environmental, vibration & 500-cycle mating durability', w: { status: 'req', label: '☑ Qual' }, fz: { status: 'req', label: '☑ Qual' }, space: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Screen', step: 'IR, DWV, Visual & Pin Alignment', method: 'MIL-DTL-38999 §4.5', detail: '100% production dielectric & workmanship verification', w: { status: 'req', label: '☑ 100%' }, fz: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { group: 'Group B · Sub 1', step: 'Contact & Insert Axial Retention', method: 'EIA-364-29 / §4.5', detail: 'Axial push/pull retention without insert displacement', w: { status: 'sample', label: '◐ Periodic' }, fz: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Fluid Immersion & Ozone Resistance', method: 'EIA-364-10', detail: 'Fuel, hydraulic fluid & solvent compatibility of grommets', w: { status: 'sample', label: '◐ Periodic' }, fz: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 1', step: 'Sine/Random Vibration & Mechanical Shock', method: 'EIA-364-28 / -27', detail: '44–60 g random vibration & 300 g shock with <1 µs discontinuity', w: { status: 'sample', label: '◐ Periodic' }, fz: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: 'Thermal Shock (−65/+200 °C) & Salt Spray', method: 'EIA-364-32 / -26', detail: '500-hr salt (W/Z) vs 48-hr (F) & high-temp endurance', w: { status: 'sample', label: '◐ 500h Salt' }, fz: { status: 'sample', label: '◐ 48/500h' }, space: { status: 'sample', label: '◐ Outgas + TS' } }
      ]
    },
    guide49470: {
      levels: [
        { level: 'Level B (Standard)', target: 'Military & Defense SMPS Output/Input Filtering', screening: '100% thermal shock, voltage conditioning (100 hr @ 2× Vr), DWV, Cap/DF/IR', qci: 'Group A + periodic Group B/C' },
        { level: 'Level T (Space)', target: 'Spacecraft Power Supplies & High-Ripple SMPS Buses', screening: 'All Level B screens PLUS 100% ultrasonic (CSAM) delamination check, +125 °C IR & tighter PDA', qci: 'Lot Group A + Group B (LVH/DPA/Life) + Group C' }
      ],
      pedigreeColumns: [
        { key: 'b', label: 'Level B (Mil)' },
        { key: 't', label: 'Level T (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Lead-Frame Weld & Visual Inspection', method: 'MIL-PRF-49470', detail: 'Inspect stacked MLCC chips, J/L/N lead-frame solder/weld joints & encapsulant', b: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 2, step: 'Thermal Shock', method: 'MIL-STD-202 TM 107', detail: '5–10 cycles −55 °C to +125 °C before voltage conditioning', b: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Voltage Conditioning (Burn-In)', method: 'MIL-PRF-49470 §4.6.4', detail: '100 hr @ +125 °C at 2× Vr (or 1.2–1.5× for >500 V) with PDA limit', b: { status: 'req', label: '☑ 100 hr' }, t: { status: 'req', label: '☑ 100 hr (Tight PDA)' } },
        { seq: 4, step: 'DWV, Cap, DF & +25 °C IR', method: 'TM 301 / 302 / 305', detail: 'DWV (2.5× Vr), Capacitance, Dissipation Factor & room-temp IR', b: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Hot IR (+125 °C)', method: 'MIL-STD-202 TM 302', detail: 'Elevated-temperature insulation resistance screening', b: { status: 'sample', label: '◐ Sample' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Ultrasonic / CSAM Internal Exam', method: 'MIL-PRF-49470 Level T', detail: '100% nondestructive acoustic scan for internal ceramic delaminations/voids', b: { status: 'none', label: '—' }, t: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Ripple Current / ESR Verification', method: 'MIL-PRF-49470', detail: 'Low-ESR / high-ripple verification per DSCC 87106 / 49470 dash number', b: { status: 'sample', label: '◐ Sample' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { seq: 8, step: 'Final Visual & SnPb Lead Finish', method: 'Group A', detail: 'Dimensions, marking & SnPb (≥3% Pb) lead finish (pure Sn prohibited)', b: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval', method: 'MIL-PRF-49470', detail: 'Full dielectric, lead-frame & 2,000-hr life qualification', b: { status: 'req', label: '☑ Qual' }, t: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Screen', step: 'Thermal Shock, Burn-In, Electricals & Ultrasonic', method: 'MIL-PRF-49470', detail: '100% Group A screening + lot DPA & solderability', b: { status: 'req', label: '☑ 100%' }, t: { status: 'req', label: '☑ 100% + CSAM' } },
        { group: 'Group B · Sub 1', step: 'Low-Voltage Humidity (LVH)', method: '85 °C / 85% RH / 1.3 V', detail: 'Screens micro-cracks & lead-frame moisture ingress', b: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Steady-State Life (+125 °C)', method: 'MIL-STD-202 TM 108', detail: '1,000-hr life test at rated/2× voltage', b: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Solder Heat, Terminal Strength & Shock/Vib', method: 'TM 210 / 211 / 204', detail: 'Mechanical shock, vibration & lead-frame integrity', b: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: '2,000-hr Extended Life & VTL', method: 'MIL-PRF-49470', detail: 'Long-term dielectric wear-out & voltage-temp limit check', b: { status: 'sample', label: '◐ Periodic' }, t: { status: 'sample', label: '◐ Periodic' } }
      ]
    },
    guide39006: {
      levels: [
        { level: 'CLR79 / CLR81 (Std ER M–R)', target: 'Military & Defense High-CV Bulk Storage', screening: 'Silver-cased (CLR79) or all-Ta (CLR81) wet slug; thermal shock, aging, seal & X-ray', qci: 'Group A + Group B + ER Group C life' },
        { level: 'CLR90 / CLR91 (High-Rel / Space)', target: 'Spacecraft & High-Vibration / High-Ripple Buses', screening: 'All-tantalum welded hermetic case (no silver migration), 100% surge, seal & 2-axis X-ray', qci: 'Lot Group A/B + DPA + 2,000/10,000-hr ER life' }
      ],
      pedigreeColumns: [
        { key: 'std', label: 'CLR79/81 (ER)' },
        { key: 'space', label: 'CLR90/91 (Space)' }
      ],
      matrix: [
        { seq: 1, step: 'Case & Glass-to-Ta Hermetic Seal Assembly', method: 'MIL-PRF-39006', detail: 'All-tantalum welded case (CLR90/91) eliminates silver-ion dendrite risk', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ All-Ta Case' } },
        { seq: 2, step: 'Thermal Shock', method: 'MIL-STD-202 TM 107', detail: '5 cycles −55 °C to +125 °C before aging', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Voltage Aging / Conditioning', method: 'MIL-PRF-39006', detail: '48–100 hr @ +85 °C / +125 °C rated voltage to heal dielectric flaws', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ Extended' } },
        { seq: 4, step: 'High-Temperature Surge Current', method: 'MIL-PRF-39006', detail: 'Low-impedance charge/discharge cycles (zero reverse voltage allowed)', std: { status: 'sample', label: '◐ Sample' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 5, step: 'Hermetic Seal (Fine & Gross Leak)', method: 'MIL-STD-202 TM 112', detail: 'Helium fine leak & gross bubble test (critical for liquid H₂SO₄ electrolyte)', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'Cap, DF & DCL (+25 °C & +125 °C)', method: 'TM 305 / §4.6', detail: '100% room & elevated-temperature DC leakage verification', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-202 TM 209', detail: '2-axis X-ray verifying anode slug centering, weld & electrolyte meniscus', std: { status: 'sample', label: '◐ Sample' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 8, step: 'Final Visual & SnPb Lead Finish', method: 'Group A', detail: 'Sleeving, polarity marking & SnPb lead finish (no pure Sn)', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval', method: 'MIL-PRF-39006', detail: 'Reverse voltage, ripple current, 50g/80g vibe & 10,000-hr life', std: { status: 'req', label: '☑ Qual' }, space: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Screen', step: '100% Electricals, Seal & Visual', method: 'MIL-PRF-39006', detail: 'Cap, DF, DCL & hermetic seal', std: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100% + X-Ray' } },
        { group: 'Group B · Sub 1', step: 'DPA, Solderability & Terminal Strength', method: 'MIL-STD-1580 / TM 208', detail: 'Cross-section of Ta weld & glass seal + lead pull', std: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Ripple Current & Reverse Voltage Check', method: 'MIL-PRF-39006', detail: 'Verifies AC ripple capability & zero electrolyte leakage', std: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'High-G Vibration, Shock & Salt Spray', method: 'TM 204 / 213 / 101', detail: 'Mechanical ruggedness without internal anode shorting', std: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: '2,000-hr / 10,000-hr ER Life', method: 'MIL-PRF-39006', detail: 'Failure-rate maintenance (M/P/R) at +85 °C / +125 °C', std: { status: 'sample', label: '◐ ER Life' }, space: { status: 'sample', label: '◐ ER Life' } }
      ]
    },
    guide83401: {
      levels: [
        { level: 'Char. K / M (Std)', target: 'Military Thick-Film DIP / SIP Resistor Networks', screening: 'Group A 100% DC resistance & visual; periodic thermal shock & life', qci: 'Group A + periodic Group B/C' },
        { level: 'Char. C / H (Precision)', target: 'Precision Thin-Film Ratio & TCR-Tracking Networks', screening: 'Tight ±25/±50 ppm/°C TCR, ±0.1% ratio matching, 100% thermal shock & power conditioning', qci: 'Group A + Group B + 1,000-hr Group C' },
        { level: 'Space / Screened (T-Equiv)', target: 'Spaceflight Hermetic Flatpack / DIP Networks', screening: '100% pre-cap visual, thermal shock, 100-hr burn-in, hermetic seal (TM 112), X-ray & lot DPA', qci: 'Lot Group A/B + DPA + 1,000-hr Group C' }
      ],
      pedigreeColumns: [
        { key: 'std', label: 'Char K/M' },
        { key: 'prec', label: 'Char C/H' },
        { key: 'space', label: 'Space (Screened)' }
      ],
      matrix: [
        { seq: 1, step: 'Pre-Cap / Pre-Coat Substrate & Film Visual', method: 'MIL-PRF-83401', detail: 'Inspect laser trim kerfs, wire/ribbon bonds & film uniformity', std: { status: 'sample', label: '◐ Sample' }, prec: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 2, step: 'Thermal Shock', method: 'MIL-STD-202 TM 107', detail: '5–10 cycles −65 °C to +150 °C', std: { status: 'sample', label: '◐ Sample' }, prec: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 3, step: 'Short-Time Overload (STOL)', method: 'MIL-PRF-83401 §4.7.6', detail: '2.5× rated power for 5 sec to screen hot spots & trim micro-cracks', std: { status: 'sample', label: '◐ Sample' }, prec: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 4, step: 'Power Conditioning (Burn-In)', method: 'MIL-PRF-83401', detail: '100 hr @ +70 °C / +125 °C with ΔR drift & PDA check', std: { status: 'none', label: '—' }, prec: { status: 'opt', label: '★ If Spec' }, space: { status: 'req', label: '☑ 100 hr' } },
        { seq: 5, step: 'Hermetic Seal (Flatpack / Ceramic DIP)', method: 'MIL-STD-202 TM 112', detail: 'Fine & gross leak for hermetic thin-film packages', std: { status: 'none', label: '—' }, prec: { status: 'opt', label: '★ If Hermetic' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 6, step: 'DC Resistance, Ratio Tolerance & TCR', method: 'TM 303 / 304', detail: '100% resistance & ratio verification; TCR tracking check', std: { status: 'req', label: '☑ 100%' }, prec: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 7, step: 'Radiographic Inspection (X-Ray)', method: 'MIL-STD-202 TM 209', detail: 'Verify internal bonds, die/substrate attach & absence of solder balls', std: { status: 'none', label: '—' }, prec: { status: 'none', label: '—' }, space: { status: 'req', label: '☑ 100%' } },
        { seq: 8, step: 'Final Visual & SnPb Lead Finish', method: 'Group A', detail: 'Marking, lead coplanarity & SnPb (≥3% Pb) or Au finish', std: { status: 'req', label: '☑ 100%' }, prec: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100%' } }
      ],
      qciMatrix: [
        { group: 'Qualification', step: 'Initial QPL Approval', method: 'MIL-PRF-83401', detail: 'Full electrical, TCR, moisture & 2,000-hr life qualification', std: { status: 'req', label: '☑ Qual' }, prec: { status: 'req', label: '☑ Qual' }, space: { status: 'req', label: '☑ Qual' } },
        { group: 'Group A · Screen', step: '100% DC Resistance & Visual', method: 'MIL-PRF-83401', detail: 'Resistance, ratio match & workmanship', std: { status: 'req', label: '☑ 100%' }, prec: { status: 'req', label: '☑ 100%' }, space: { status: 'req', label: '☑ 100% + Seal' } },
        { group: 'Group B · Sub 1', step: 'Solderability, Solvents & Terminal Strength', method: 'TM 208 / 215 / 211', detail: 'Lead integrity & solder wetting verification', std: { status: 'sample', label: '◐ Periodic' }, prec: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group B · Sub 2', step: 'Destructive Physical Analysis (DPA)', method: 'MIL-STD-1580', detail: 'Internal bond pull, film/trim inspection & cross-section', std: { status: 'none', label: '—' }, prec: { status: 'opt', label: '★ Opt' }, space: { status: 'sample', label: '◐ Every Lot' } },
        { group: 'Group C · Sub 1', step: 'Moisture Resistance, Shock & Vibration', method: 'TM 106 / 213 / 204', detail: 'Environmental stability of thin/thick film network', std: { status: 'sample', label: '◐ Periodic' }, prec: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } },
        { group: 'Group C · Sub 2', step: '1,000-hr Life & TCR Tracking', method: 'MIL-STD-202 TM 108', detail: 'Long-term ΔR & ratio stability under rated power', std: { status: 'sample', label: '◐ Periodic' }, prec: { status: 'sample', label: '◐ Periodic' }, space: { status: 'sample', label: '◐ Periodic' } }
      ]
    },
    outgassingThresholds: [
      { metric: 'Standard Spaceflight (ASTM E595 / NASA SP-R-0022A)', tml: '≤ 1.00%', cvcm: '≤ 0.10%', testCond: '24 hr @ +125 °C in vacuum (≤5×10⁻⁵ Torr); collector @ +25 °C', note: 'Baseline requirement for general spacecraft polymers, adhesives, staking, conformal coatings, and connector inserts.' },
      { metric: 'Optical / Cryogenic / Sensor Zones (NASA / ECSS)', tml: '≤ 0.10% (RML)', cvcm: '≤ 0.01%', testCond: 'ASTM E595 / ECSS-Q-ST-70-02C + QCM bakeout verification', note: 'Strict molecular-contamination limit near star trackers, IR detectors, solar arrays, and thermal-control mirrors.' },
      { metric: 'Thermal-Vacuum Bakeout Conditioning', tml: 'Verify Δmass', cvcm: 'Verify QCM', testCond: '24–72 hr @ +85 °C to +125 °C (≤10⁻⁵ Torr) below max component Tg/rating', note: 'Used to drive off volatile plasticizers/solvents in cables, connectors (38999/83513), and potted magnetics prior to integration.' }
    ],
    prohibitedMaterials: [
      { material: 'Pure Tin (Sn > 97%, Matte/Bright Sn100)', risk: 'Spontaneous tin-whisker growth causing inter-pin/pad electrical shorts in vacuum/zero-g', rule: 'Prohibited on leads, terminations & shields; require SnPb (≥3% Pb), Ni/Pd/Au, or hot-solder dip (GEIA-STD-0005-2).' },
      { material: 'Cadmium (Cd) Plating (e.g., D38999 Class W)', risk: 'Sublimates in vacuum (<10⁻⁴ Torr), deposits conductive films on optics/boards, and is toxic/REACH-restricted', rule: 'Prohibited in spaceflight/vacuum; use Electroless Ni (F/G), Passivated SS (K/N), or Zn-Ni (Z) for ground.' },
      { material: 'Zinc (Zn) Plating / Brass Hardware', risk: 'Grows conductive zinc whiskers in electronics bays and sublimates under vacuum/heat', rule: 'Prohibited in space electronics enclosures; replace with passivated 300-series SS or Ni-plated hardware.' },
      { material: 'Mercury (Hg) & Amalgam-Forming Alloys', risk: 'Liquid-metal embrittlement of Al/Au/Cu structures and extreme toxicity', rule: 'Strictly prohibited in all flight & ground support test hardware.' },
      { material: 'PVC, Uncured / Volatile Silicones & Halogens', risk: 'High outgassing (CVCM > 0.10%), HCl corrosion in damp air, and silicone-creep contact fouling', rule: 'Use PTFE/ETFE/Kapton wire insulation and space-grade low-outgassing CV-series silicones (ASTM E595 passed).' },
      { material: 'Beryllium / BeO Ceramic Dust', risk: 'Severe inhalation toxicity (berylliosis) if abraded, cut, or fractured', rule: 'Permitted only in sealed RF/power packages with explicit hazard labeling; never machine or grind.' }
    ]
  };

  var EEE_INST_002_OVERLAY = {
    prf32535: { level1: 'Use Level T; verify DPA & ultrasonic (≥0805); pure Sn prohibited; 50–60% V derating', level2: 'Level M or T; add lot DPA & thermal shock if M used', level3: 'Level M acceptable; standard derating' },
    prf55342: { level1: 'Use Level T (zero test deletions); SnPb or Au termination (no pure Sn); ≤50% power derating', level2: 'Level R/S/T; verify lot-by-lot Group B if non-T', level3: 'Level M/P/R/S acceptable' },
    prf55365: { level1: 'Use Level T with mandatory Surge Option C; ≥0.3 Ω/V (min 1 Ω) series R; ≤50% V derating', level2: 'Weibull B/C/D + Surge Option A/B/C; ≥0.1 Ω/V series R', level3: 'Standard CWR with surge option recommended' },
    prf19500: { level1: 'Use JANS (or JANTXV upscreened with WLA/PIND/X-ray/RLAT); verify RHA for radiation', level2: 'Use JANTXV or JANS; JANTX requires pre-cap/upscreening', level3: 'JANTX/JANTXV acceptable' },
    prf38534: { level1: 'Use Class K; full Appendix C element eval, 100% PIND, X-ray, RGA & RLAT for radiation', level2: 'Class H or Class K; verify PIND & RGA on Class H', level3: 'Class H acceptable' },
    prf55310: { level1: 'Use Class S with swept synthetic quartz, PIND, X-ray, 240-hr burn-in & RGA', level2: 'Class B or Class S; add PIND & X-ray for Class B', level3: 'Class B acceptable' },
    dtl83513: { level1: 'Non-Cd/non-Sn finish (Ni/Au/SS), ASTM E595 outgassing (TML ≤1%, CVCM ≤0.1%), 100% bakeout', level2: 'Low-outgassing seals & non-Cd finish required for vacuum', level3: 'Standard QPL finish acceptable if non-vacuum' },
    prf27: { level1: 'Prefer MIL-STD-981 Class S; if MIL-PRF-27 used, add 100% thermal shock, X-ray, DPA & outgassing', level2: 'Level C/T with thermal shock & seal verification', level3: 'Level M acceptable' },
    std981: { level1: 'Use Class S; mandatory SLDC, Type R flux, 25-cyc thermal shock, 168-hr burn-in, X-ray & DPA', level2: 'Class B or Class S; add X-ray & Group B for Class B', level3: 'Class B acceptable' },
    prf32700: { level1: 'Use Level T with Surge Option C, X-ray, biased humidity & PRAM; ≤50–80% V derating per spec', level2: 'Level M or T with surge screening & biased humidity check', level3: 'Level M acceptable' },
    prf38535: { level1: 'Use QML-V / QML-Y; verify WLA, PIND, X-ray, 240-hr burn-in & TID/ELDRS/SEE RHA', level2: 'QML-Q or QML-V; QML-Q requires PIND/X-ray upscreening', level3: 'QML-Q / Class N (with PEM eval) acceptable' },
    prf123: { level1: 'Use MIL-PRF-123 Level T (or Level A + ultrasonic); no Ni electrodes; ≤50–60% V derating', level2: 'MIL-PRF-123 Level A or MIL-PRF-55681 S-level + DPA', level3: 'MIL-PRF-55681 M/P/R/S acceptable' },
    prf39016: { level1: 'Add 100% PIND, 2-axis X-ray, miss-testing & lot DPA; prohibit pure Sn & Cd', level2: 'ER L/M/P/R + PIND recommended for critical switching', level3: 'Standard 83536 / 39016 acceptable' },
    dtl38999: { level1: 'Prohibit Cd (Class W); use Class K/N (SS) or G/F (Ni) + ASTM E595 low-outgassing bakeout', level2: 'Non-Cd finish (F/G/K/N) & low-outgassing seals for vacuum', level3: 'Class W (Cd) permitted only for non-vacuum ground/airborne' },
    prf49470: { level1: 'Use Level T (100% ultrasonic/CSAM, +125 °C IR, lot DPA); ≤50% V derating; no pure Sn', level2: 'Level B + lot DPA & ultrasonic check', level3: 'Level B acceptable' },
    prf39006: { level1: 'Use all-Ta CLR90/91; 100% X-ray, surge & seal; ≤50–60% V derating; zero reverse voltage', level2: 'CLR81/90/91 with lot DPA & X-ray', level3: 'CLR79/81 acceptable for non-critical ripple' },
    prf83401: { level1: 'Use hermetic thin-film + 100% pre-cap, thermal shock, 100-hr burn-in, seal, X-ray & lot DPA', level2: 'Char C/H precision with thermal shock & lot DPA', level3: 'Char K/M acceptable' }
  };

  var DERATING_RULES = [
    { id: 'mlcc', label: 'Ceramic MLCC (32535 / 123 / 55681)', vFactor: { l1: 0.50, l2: 0.60, l3: 0.70, ecss: 0.50 }, pFactor: { l1: 1.0, l2: 1.0, l3: 1.0, ecss: 1.0 }, maxTempOffset: 15, note: 'Voltage derated to 50% (L1/ECSS) or 60% (L2) of rated WVDC; keep ripple + DC bias within limit.' },
    { id: 'tant_mno2', label: 'Tantalum Solid MnO₂ (55365 / 39003)', vFactor: { l1: 0.50, l2: 0.50, l3: 0.65, ecss: 0.50 }, pFactor: { l1: 1.0, l2: 1.0, l3: 1.0, ecss: 1.0 }, maxTempOffset: 20, seriesOhmPerV: { l1: 0.3, l2: 0.1, l3: 0.1, ecss: 0.3 }, note: 'Mandatory Surge Option C (L1) and series resistance ≥0.3 Ω/V (min 1 Ω) for L1 / ECSS; ≥0.1 Ω/V for L2.' },
    { id: 'tant_poly', label: 'Tantalum Polymer (MIL-PRF-32700)', vFactor: { l1: 0.65, l2: 0.75, l3: 0.80, ecss: 0.65 }, pFactor: { l1: 1.0, l2: 1.0, l3: 1.0, ecss: 1.0 }, maxTempOffset: 20, note: 'Benign failure mode allows higher voltage ratio (65–80% Vr) than MnO₂; verify 85°C/85% RH humidity margin.' },
    { id: 'resistor', label: 'Film / Chip Resistor (55342 / 55182)', vFactor: { l1: 0.80, l2: 0.80, l3: 0.85, ecss: 0.75 }, pFactor: { l1: 0.50, l2: 0.60, l3: 0.75, ecss: 0.50 }, maxTempOffset: 25, note: 'Power derated to 50% (L1/ECSS) or 60% (L2) of rated +70 °C power; also check max element working voltage.' },
    { id: 'discrete', label: 'Discrete Semi — BJT / MOSFET / Diode (19500)', vFactor: { l1: 0.75, l2: 0.80, l3: 0.85, ecss: 0.75 }, pFactor: { l1: 0.50, l2: 0.60, l3: 0.75, ecss: 0.50 }, maxTempOffset: 40, note: 'Vds/Vce/Vrrm ≤75% (L1/ECSS); Power/Current ≤50–75%; keep Tj ≤110 °C (L1) or 40 °C below Tj(max).' },
    { id: 'magnetics', label: 'Magnetics — Transformer / Inductor (27 / 981)', vFactor: { l1: 0.70, l2: 0.80, l3: 0.85, ecss: 0.70 }, pFactor: { l1: 0.70, l2: 0.80, l3: 0.85, ecss: 0.70 }, maxTempOffset: 25, note: 'Dielectric/insulation working voltage ≤70% (L1); hotspot temp ≥25 °C below insulation class rating.' }
  ];

  var TUTORIAL_PLAYBOOKS = [
    {
      id: 'test-methods',
      title: 'Understanding Test Methods',
      badge: '883 · 750 · 202 · 810H · 461G · DO-160G',
      eyebrow: 'TUTORIAL 01 · TEST METHODS & STRESS CONDITIONS',
      headline: 'How to read, select, and cite MIL-STD-883, 750, 202, 810H, 461G & RTCA DO-160G',
      intro: 'Component-level test standards (883, 750, 202) qualify and screen individual parts before board assembly, whereas system-level standards (810H, 461G, DO-160G) qualify the finished box/LRU in its operational environment. Per MIL-STD-883 §4.6 and MIL-STD-750 §1.3, drawings generally cite the base method number (e.g. TM 2001) without the revision suffix (.4) so contracts track the latest active method.',
      principles: [
        { label: 'Component vs. System', detail: 'Use MIL-STD-883 for monolithic/hybrid microcircuits, MIL-STD-750 for discretes (diodes, BJTs, MOSFETs), MIL-STD-202 for passive & electromechanical parts, and 810H / 461G / DO-160G for boxes and LRUs.' },
        { label: '100% Screening vs. QCI Sampling', detail: 'Screening tests (PIND, burn-in, seal, temp cycle) are non-destructive and run on 100% of flight parts; QCI Groups B/C/D/E (HTOL, DPA, bond pull, shock) are destructive sample tests per wafer/inspection lot.' },
        { label: 'Base Method Citation Rule', detail: 'Cite base numbers (e.g. MIL-STD-883 TM 1014) in drawings/SOWs unless a specific historical revision letter/suffix is contractually locked.' }
      ],
      keyNumbers: [
        { value: '160–240 hr @ 125 °C', label: 'Class B/S Burn-In (TM 1015)' },
        { value: '1,000 hr @ 125 °C', label: 'Steady-State HTOL (TM 1005)' },
        { value: '30,000 g (Y1)', label: 'Constant Accel (TM 2001)' },
        { value: '≤ 5 × 10⁻⁸ atm·cc/s', label: 'He Fine Leak Limit (TM 1014)' }
      ],
      families: [
        {
          title: 'Cavity Integrity: PIND vs. X-Ray vs. Hermeticity',
          methods: [
            { label: '883 TM 2020 (PIND)', std: 'MIL-STD-883', q: '2020' },
            { label: '883 TM 2012 (X-Ray)', std: 'MIL-STD-883', q: '2012' },
            { label: '883 TM 1014 (Seal)', std: 'MIL-STD-883', q: '1014' },
            { label: '750 TM 1071 (Seal)', std: 'MIL-STD-750', q: '1071' }
          ],
          stress: 'Ultrasonic/acoustic particle detection (PIND), radiographic imaging (X-Ray), and Helium fine + Fluorocarbon gross leak testing.',
          catches: 'Loose conductive solder/gold balls inside hermetic cavities, wire-bond sweep, die-attach voids, and cracked glass-to-metal seals.',
          whenToUse: 'Mandatory 100% screening for Space / Class S / JANS / Class K cavity packages; X-ray is also used on non-cavity molded parts for wire-sweep & voiding.'
        },
        {
          title: 'Thermal Life: Burn-In vs. Steady-State Life (HTOL)',
          methods: [
            { label: '883 TM 1015 (Burn-In)', std: 'MIL-STD-883', q: '1015' },
            { label: '883 TM 1005 (Life)', std: 'MIL-STD-883', q: '1005' },
            { label: '750 TM 1038 (Burn-In)', std: 'MIL-STD-750', q: '1038' },
            { label: '750 TM 1026 (Life)', std: 'MIL-STD-750', q: '1026' }
          ],
          stress: 'Biased operation at elevated ambient/junction temperature (typically +125 °C): 160–240 hr for Burn-In vs. 1,000 hr for Steady-State Life.',
          catches: 'Gate-oxide defects, mobile-ion contamination, metallization electromigration, and infant-mortality failures.',
          whenToUse: 'Burn-in is 100% screening (with PDA ≤ 3–5% lot rejection); 1,000-hr HTOL is a destructive Group C/D QCI sample test.'
        },
        {
          title: 'Thermal Stress: Temperature Cycling vs. Thermal Shock',
          methods: [
            { label: '883 TM 1010 (Temp Cycle)', std: 'MIL-STD-883', q: '1010' },
            { label: '883 TM 1011 (Thermal Shock)', std: 'MIL-STD-883', q: '1011' },
            { label: '750 TM 1051 (Temp Cycle)', std: 'MIL-STD-750', q: '1051' },
            { label: '202 TM 107 (Thermal Shock)', std: 'MIL-STD-202', q: '107' }
          ],
          stress: 'Air-to-air chamber cycling (-65 °C to +150 °C, TM 1010) vs. rapid liquid-to-liquid immersion transfer (TM 1011).',
          catches: 'CTE mismatch fatigue in die attach, wire bonds, ceramic substrates, and solder fillets; TM 1011 stresses brittle glass/ceramic seals.',
          whenToUse: 'TM 1010 is standard 100% screening (10–20 cycles) and Group B/C QCI (100+ cycles); use TM 1011 carefully on glass-to-metal seals.'
        },
        {
          title: 'Mechanical: Constant Acceleration, Shock & Vibration',
          methods: [
            { label: '883 TM 2001 (Const Accel)', std: 'MIL-STD-883', q: '2001' },
            { label: '883 TM 2002 (Mech Shock)', std: 'MIL-STD-883', q: '2002' },
            { label: '883 TM 2007 (Vib Var Freq)', std: 'MIL-STD-883', q: '2007' },
            { label: '750 TM 2006 (Const Accel)', std: 'MIL-STD-750', q: '2006' }
          ],
          stress: 'Centrifuge Y1 orientation at 30,000 g (TM 2001), 1,500–3,000 g half-sine shock pulses (TM 2002), and 20–2,000 Hz swept sine vibration.',
          catches: 'Weak die-attach bonds, lifted wire bonds, cracked substrates, and package/lead structural resonances.',
          whenToUse: 'TM 2001 (Y1) is 100% screening for cavity microcircuits; TM 2002 & TM 2007 are typically Group D package qualification tests.'
        },
        {
          title: 'ESD Classification: HBM vs. CDM',
          methods: [
            { label: '883 TM 3015 (HBM)', std: 'MIL-STD-883', q: '3015' },
            { label: '750 TM 1020 (HBM)', std: 'MIL-STD-750', q: '1020' }
          ],
          stress: 'Human Body Model (100 pF through 1.5 kΩ, TM 3015 / JS-001) vs. Charged Device Model (self-capacitance discharge, JS-002).',
          catches: 'Input/output ESD clamp breakdown, gate-oxide punch-through, and metallic trace melting from fast sub-nanosecond CDM spikes.',
          whenToUse: 'Characterization / Group E qualification to assign ESD sensitivity class (Class 0–3B) and drive factory ESD handling controls.'
        },
        {
          title: 'System-Level: 810H Environmental, 461G EMC & DO-160G',
          methods: [
            { label: '810H TM 514.8 (Vibration)', std: 'MIL-STD-810H', q: '514.8' },
            { label: '810H TM 516.8 (Shock)', std: 'MIL-STD-810H', q: '516.8' },
            { label: '461G RE102 (Rad Emissions)', std: 'MIL-STD-461G', q: 'RE102' },
            { label: 'DO-160G Sec 22 (Lightning)', std: 'RTCA DO-160G', q: 'Section 22' }
          ],
          stress: 'Tailored LRU/box life-cycle environmental profiles (810H), conducted/radiated EMI/EMC limits (461G), and airborne lightning/HIRF/power (DO-160G).',
          catches: 'Chassis resonance, thermal management failures, cable-coupled EMI susceptibility, and avionics lightning transient upsets.',
          whenToUse: 'Always tailor MIL-STD-810H to the platform Life Cycle Environmental Profile (LCEP)—never call out "test to 810H" without specifying methods & tailoring.'
        }
      ],
      decisionRows: [
        { scenario: 'Verify no loose conductive particles in a Class S hybrid or IC', cite: 'MIL-STD-883 TM 2020 (Condition A or B)', phase: '100% Screening', pitfall: 'Only valid for cavity packages—do not call out PIND on plastic encapsulated microcircuits (PEMs).', std: 'MIL-STD-883', q: '2020' },
        { scenario: 'Verify hermeticity of a discrete diode/transistor or IC package', cite: 'MIL-STD-883 TM 1014 / MIL-STD-750 TM 1071', phase: '100% Screening', pitfall: 'Fine leak (He) alone misses gross leakers; always pair Fine + Gross leak.', std: 'MIL-STD-883', q: '1014' },
        { scenario: 'Screen out infant-mortality semiconductor failures on flight parts', cite: 'MIL-STD-883 TM 1015 / MIL-STD-750 TM 1038', phase: '100% Screening', pitfall: 'Requires electrical read-and-record (pre/post burn-in) + PDA limit check (≤3–5%).', std: 'MIL-STD-883', q: '1015' },
        { scenario: 'Qualify a passive resistor/capacitor for solderability & moisture', cite: 'MIL-STD-202 TM 208 (Solderability) & TM 103/106', phase: 'QCI / Group A–C', pitfall: 'Citing 883/750 on passives instead of MIL-STD-202.', std: 'MIL-STD-202', q: '208' },
        { scenario: 'Qualify an avionics LRU for indirect lightning & HIRF', cite: 'RTCA DO-160G Sec 22 (Lightning) & Sec 20 (RF/HIRF)', phase: 'Box Qualification', pitfall: 'MIL-STD-461G covers military EMI/EMC; commercial/civil avionics require DO-160G.', std: 'RTCA DO-160G', q: 'Section 22' },
        { scenario: 'Qualify a military chassis for random launch/platform vibration', cite: 'MIL-STD-810H TM 514.8 + MIL-STD-461G (if EMC)', phase: 'Box Qualification', pitfall: 'Using generic Annex C curves instead of tailored platform PSD & duration.', std: 'MIL-STD-810H', q: '514.8' }
      ],
      pitfalls: [
        'Citing MIL-STD-883 for discrete semiconductors (always use MIL-STD-750) or for passive capacitors/resistors/relays (use MIL-STD-202).',
        'Calling out liquid-to-liquid Thermal Shock (TM 1011) as 100% screening on glass-sealed or large ceramic packages where air-to-air Temp Cycling (TM 1010) is intended.',
        'Omitting PDA (Percent Defective Allowed) and pre/post-burn-in delta-drift limits when specifying TM 1015 burn-in—without delta limits, drifting marginal parts still pass.',
        'Writing "per MIL-STD-810H" in an SOW without specifying the exact Method numbers, Procedure, and tailored environmental levels.'
      ]
    },
    {
      id: 'prf55342-deep-dive',
      title: 'MIL-PRF-55342 Chip Resistors',
      badge: 'MIL-PRF-55342J · Slash /01–/12 · Thin/Thick Film · Level T · R_crit · WCCA',
      eyebrow: 'TUTORIAL 02 · MIL-PRF-55342 CHIP RESISTORS DEEP DIVE',
      headline: 'Film physics, D55342/07 & Table III PIN anatomy, Table II metallurgy, R_crit dual derating, Space Level T screening & EOL WCCA',
      intro: 'MIL-PRF-55342J governs non-established reliability (C), established reliability (M/P/R/S/U/V), and space-level (T) fixed film chip resistors across 12 QPL slash sheets (/01–/12, RM0402–RM2512). Engineering compliant flight circuits demands checking BOTH wattage and Critical Resistance (R_crit) voltage limits, avoiding Char K thick-film substitutions, banning pure Sn or direct-soldered Au terminations, and separating ER Level S from true Space Level T.',
      principles: [
        { label: 'Thin-Film (E/H) vs. Thick-Film (K/L/M) & Characteristic K Trap', detail: 'Characteristics E (±25 ppm/°C) and H (±50 ppm/°C) use sputtered thin-film (TaN or passivated NiCr, ~200–500 Å) with <1 ppm/V VCR and -35 to -40 dB 1/f noise. Characteristics K (±100 ppm/°C), L (±200), and M (±300) permit screen-printed 850 °C fired RuO₂ thick film (1 Ω–22 MΩ, higher pulse mass, higher VCR/noise). Under Char K, vendors may legally supply thick-film unless thin-film is explicitly ordered (prefer E/H).' },
        { label: 'D55342/07 Prefix Rule & Table III 4-Char Decade Value Coding', detail: 'MIL-PRF-55342/7 (RM1206) is a metric-coordinated drawing that strictly requires the D55342 prefix (e.g., D55342E07B9B09R), whereas all other slash sheets (/01–/06, /08–/12) use M55342. Value + tolerance share one 4-character Table III code: ±0.1% uses A/B/C, ±0.25% R/U/V, ±0.5% W/Y/Z, ±1% D/E/F, ±2% G/H/T, ±5% J/K/L, ±10% M/N/P across Ω / kΩ / MΩ multipliers.' },
        { label: 'Table II Termination Metallurgy & Pure-Sn Ban', detail: 'Finish B (SnPb ≥3% Pb wraparound over Ni barrier) is the flight SMT standard. Pure matte tin (legacy W/T solder finishes) is barred on spaceflight due to tin whiskers. Wraparound hybrid terminations C (Ag), U (PtAu/PtAg), and G (Au/Ni) are for conductive epoxy ONLY—if soldered with SnPb without two-pot dynamic degolding, >3–4 wt% dissolved gold forms brittle AuSn₄ plates. Finish W is planar top-only gold for wire-bonding.' },
        { label: 'Dual Power + Voltage Derating & Critical Resistance (R_crit)', detail: 'Power rates flat to +70 °C and derates linearly to 0 W at +150 °C; NASA EEE-INST-002 Level 1 caps power at ≤50% of the derated curve and voltage at ≤80% of V_max. Above Critical Resistance R_crit = V_max² / P_70 (e.g., 25 kΩ on RM0603), parts become voltage-limited long before hitting thermal wattage—a 1 MΩ RM0603 hits its 40 V Level 1 cap while dissipating only 1.6 mW!' },
        { label: 'Product Assurance Levels: Non-ER C vs. ER (M–S) vs. U/V vs. Space T', detail: 'Level C skips thermal shock. ER levels M/P/R/S qualify failure rates (1%→0.001%/1k hr) via periodic inspection-lot Group B/C. Levels U/V add production-lot Group B but STILL omit 100-hr burn-in and 100% precap/final visual. Space Level T mandates zero deletions: 100% precap/final visual, 100% thermal shock (−65/+150 °C), 100% 100-hr power conditioning (PDA ≤2%), and production-lot Group B.' },
        { label: '>90% Pad Thermal Conduction & Ceramic-to-PCB CTE Fatigue', detail: 'In vacuum space hardware, convection vanishes and >90% of chip heat exits through the solder fillets into PCB pads (T_film = T_pad + P × θ_JB, typically 280 °C/W on RM0603). Conversely, 99.6% Al₂O₃ (~7 ppm/°C CTE) expands much less than FR-4 (~16 ppm/°C): large RM2010/RM2208/RM2512 chips suffer cyclic solder fillet fatigue unless mounted on matched polyimide/ceramic substrates or parallel arrays of smaller chips.' },
        { label: 'Biased Moisture Electrochemistry (TM 106 / DLA 04009)', detail: 'Low DC power (~10% rated power at high humidity) drives electrochemical anodic corrosion far faster than zero-bias humidity or full-power self-heated testing! Self-passivating TaN thin films survive biased humidity cleanly, whereas unpassivated NiCr elements corrode open if overcoat pinholes exist.' },
        { label: 'Short-Pulse Trim Hotspots, ESD Drift & RF Impedance Roll-Off', detail: 'Per MIL-PRF-55342 §6.7, standard film chips are NOT surge-rated beyond one-time STOL (6.25×P_70 for 5 s)—high dV/dt pulses concentrate joule heating inside narrow laser trim kerfs. Above ~1–2 GHz, low-value chips (<100 Ω) behave inductively due to package inductance L_s (0.25–1.8 nH) while >1 kΩ chips roll off capacitively across C_p (0.025–0.25 pF).' }
      ],
      keyNumbers: [
        { value: '≤ 50% P_derated', label: 'EEE-INST-002 Level 1 Power' },
        { value: '≤ 80% V_max', label: 'Level 1 Voltage Ceiling' },
        { value: '100 hr · PDA ≤ 2%', label: 'Level T Power Conditioning' },
        { value: '< 3–4 wt% Au', label: 'AuSn₄ Embrittlement Threshold' }
      ],
      visualGallery: [
        {
          src: './assets/res55342_anatomy_film.svg',
          tag: 'Layer Anatomy',
          title: 'MIL-PRF-55342 Film Physics (TaN/NiCr vs. RuO₂) & Table II Terminations',
          caption: 'Cross-section showing 99.6% Al₂O₃ substrate, laser kerf passivation, Ni barrier, SnPb Code B wraparound vs. hybrid C/G/U/W codes.'
        },
        {
          src: './assets/res55342_pin_decoder.svg',
          tag: 'PIN & Pedigree',
          title: 'MIL-PRF-55342 PIN Breakdown, D55342/07 Rule & Table III Decade Matrix',
          caption: 'Segment-by-segment decoding highlighting the mandatory D55342 prefix for /07 RM1206 and Level T vs. U/V/S distinctions.'
        },
        {
          src: './assets/res55342_derating_rcrit.svg',
          tag: 'R_crit & Derating',
          title: 'Dual Power + Voltage Derating (+70→150 °C) & Critical Resistance Knee',
          caption: 'Graphical proof why high-ohm parts above R_crit = V_max² / P_70 hit voltage limits long before thermal dissipation limits.'
        },
        {
          src: './assets/res55342_pf_screening_defects.svg',
          tag: 'Screening & DPA',
          title: 'Space Level T Clean Screening vs. Trim Kerf, NiCr ECM & CTE Cracks',
          caption: 'DPA visual pass/fail comparison contrasting clean rounded L-trim fillets against moisture corrosion, AuSn₄, and FR-4 shear cracks.'
        }
      ],
      passFailTitle: '1a-ii. Visual & Qualification Pass / Fail Criteria — Film, Metallurgy, R_crit & Level T Gates',
      passFailPlates: [
        {
          category: 'Film & Finish',
          clause: 'MIL-PRF-55342J §1.2.4 & §3.3',
          fabOrigin: 'Element Composition & Wraparound Metallurgy',
          src: './assets/res55342_anatomy_film.svg',
          title: 'Pass / Fail: Solderable SnPb Code B vs. Pure-Sn / Un-Degolded Hybrid Finishes',
          passCriteria: 'TaN/passivated NiCr (E/H) with continuous electroplated Ni barrier, wraparound ≥3% Pb SnPb finish (Code B), or Code C/G/U/W matched strictly to epoxy/wire-bond hybrid flow.',
          failCriteria: 'Soldering Code C/U (non-solderable epoxy) or Code G (>1.25 µm Au/Ni without 2-pot dynamic degold), or accepting matte pure-Sn finishes risking whisker shorts.'
        },
        {
          category: 'PIN & Pedigree',
          clause: 'DLA Spec /07 & §4.6 Space Level T',
          fabOrigin: 'Procurement Drawing, Table III & Screening Tier',
          src: './assets/res55342_pin_decoder.svg',
          title: 'Pass / Fail: Correct D55342/07 Prefix & Space Level T Mandate',
          passCriteria: 'Use D55342 strictly on /07 RM1206 and M55342 on /01–/06 & /08–/12; specify Product Level T (100% thermal shock + 100-hr burn-in + prod-lot Group B) for Level 1 spaceflight.',
          failCriteria: 'Assuming ER Level S (0.001%/1k hr) or Level V satisfies Space Level T, ordering M55342...07 instead of D55342...07, or assuming Char K guarantees thin film.'
        },
        {
          category: 'Dual Derating',
          clause: 'EEE-INST-002 & R_crit = V_max² / P_70',
          fabOrigin: 'Power Dissipation, Working Voltage & Pad Conduction',
          src: './assets/res55342_derating_rcrit.svg',
          title: 'Pass / Fail: Operating Inside Both Power & Voltage Envelopes',
          passCriteria: 'P_applied ≤ 50% P_derated(T_pad), V_applied ≤ 80% V_max, and T_film = T_pad + P·θ_JB ≤ 110 °C; split HV strings above V_max across ≥2 series chips.',
          failCriteria: 'Approving a 1 MΩ RM0603 @ 45 V because dissipation is only 2 mW (<50 mW limit) while violating 80% V_max (40 V), or trusting still-air convective ratings in vacuum.'
        },
        {
          category: 'DPA & Defects',
          clause: 'TM 106 / TM 107 / TM 108',
          fabOrigin: 'Laser Trim Quality, Biased Moisture & FR-4 CTE',
          src: './assets/res55342_pf_screening_defects.svg',
          title: 'Pass / Fail: Clean Rounded Kerf vs. Moisture ECM & CTE Fillet Fatigue',
          passCriteria: 'Clean glass passivation, smooth L-trim kerfs passing 100-hr burn-in ΔR <0.1% (PDA ≤2%), TaN moisture stability (DLA 04009), and RM0402–1206 footprints on FR-4.',
          failCriteria: 'Micro-cracked sharp laser kerfs failing post-STOL/burn-in, anodic NiCr corrosion under biased humidity, or uncompliant RM2010/RM2512 cracks on −55/+125 °C FR-4 boards.'
        }
      ],
      families: [
        {
          title: 'Construction & Film Physics (TaN / NiCr Thin-Film vs. RuO₂ Thick-Film)',
          methods: [
            { label: 'Open Resistor Matrix Tool', action: 'resmatrix' },
            { label: 'Decode M55342H06B10E0T', action: 'decode', value: 'M55342H06B10E0T' }
          ],
          stress: '99.6% Al₂O₃ substrate supporting either 200–500 Å sputtered TaN/NiCr thin film or 15 µm 850 °C fired RuO₂ cermet thick film beneath glass/polymer passivation and laser trim kerf.',
          catches: 'Char K vendor substitution (RuO₂ thick film meets K ±100 ppm/°C despite higher 1/f noise and negative VCR), unpassivated NiCr corrosion, and sharp trim-kerf micro-cracks.',
          whenToUse: 'Mandate E (±25 ppm) or H (±50 ppm) for precision dividers, op-amps & low noise (TaN preferred for humid/non-hermetic); use K/M or pulse resistors for high-ohm (>1 MΩ) or transient surges.'
        },
        {
          title: 'Table II Termination Metallurgy, Gold Embrittlement & Hybrid Finishes (B/C/G/U/W)',
          methods: [
            { label: '202 TM 208 (Solderability)', action: 'method', std: 'MIL-STD-202', q: '208' },
            { label: '202 TM 210 (Solder Heat)', action: 'method', std: 'MIL-STD-202', q: '210' }
          ],
          stress: 'Inner adhesion layer + electroplated Ni leach-barrier topped by Code B (SnPb ≥3% Pb), Code C/U/G (conductive epoxy wraparound Ag, PtAu, or Au/Ni), or Code W (top-only planar Au wire-bond).',
          catches: 'AuSn₄ intermetallic fillet brittleness (>3–4 wt% dissolved Au) when soldering G terminations, non-wetting C/U epoxy parts placed on solder paste, and tin-whisker shorts on banned pure Sn.',
          whenToUse: 'Use B exclusively for SnPb SMT reflow; C/G/U only for silver/gold conductive-epoxy hybrids; W for chip-and-wire hybrids; specify U for zero-Sn/non-Ni hybrid assemblies (or MIL-PRF-55342 non-mag BOM review).'
        },
        {
          title: 'Electrical Performance: TCR, VCR, EOL WCCA & GHz RF Impedance',
          methods: [
            { label: '202 TM 304 (TCR)', action: 'method', std: 'MIL-STD-202', q: '304' },
            { label: 'Open Resistor Matrix Tool', action: 'resmatrix' }
          ],
          stress: 'Worst-Case Circuit Analysis (WCCA) stacks initial tolerance + TCR×ΔT + reflow shock + 2,000/10,000-hr life + VCR; RF parasitics (0.25–1.8 nH series L_s & 0.025–0.25 pF shunt C_p) bend |Z| above 1 GHz.',
          catches: 'Gain/offset drift across −55/+125 °C exceeding 12–16 bit ADC LSB budgets (consider VPG Bulk Metal® Z-Foil ±0.2 ppm/°C), negative thick-film VCR distortion, and inductive/capacitive GHz roll-off.',
          whenToUse: 'Quantify total EOL tolerance stackup via WCCA Mode 3 below—split HV dividers when VCR matters and keep <100 Ω RF terminations in RM0402/RM0505 cases.'
        },
        {
          title: 'Reliability: Biased Moisture (TM 106 / DLA 04009), Sulfur & FR-4 CTE Fatigue',
          methods: [
            { label: '202 TM 106 (Moisture)', action: 'method', std: 'MIL-STD-202', q: '106' },
            { label: '202 TM 107 (Thermal Shock)', action: 'method', std: 'MIL-STD-202', q: '107' }
          ],
          stress: '10% rated power biased moisture (TM 106 / DLA 04009 reveals anodic NiCr opens missed at zero power), atmospheric sulfur Ag₂S creep, and −55/+125 °C shear strain between 7 ppm Al₂O₃ and 16 ppm FR-4.',
          catches: 'Galvanic NiCr etching under conformal/flux moisture, thick-film inner Ag migration in sulfur environments, and catastrophic end-cap fillet cracking on large RM2010/RM2208/RM2512 bodies.',
          whenToUse: 'Keep FR-4 boards ≤RM1206 where possible (parallel smaller chips for power instead of one 2512!) or use lower-CTE polyimide/ceramic carriers when 2010/2512 is mandatory.'
        },
        {
          title: 'Screening & QCI Hierarchy: Level C vs. ER (M/P/R/S) vs. U/V vs. Space Level T',
          methods: [
            { label: '55342 Screening Guide', action: 'guide', value: 'prf55342' },
            { label: '202 TM 108 (Life / STOL)', action: 'method', std: 'MIL-STD-202', q: '108' }
          ],
          stress: '100% thermal shock (−65/+150 °C) + 100-hr +70 °C rated power conditioning (1.5× rated power intermittent on some SCDs / rated CWV per MIL-PRF-55342 §4.8.3) + strict ΔR & PDA ≤2% + production-lot Group B.',
          catches: 'Latent laser-trim hotspots, overcoat cracks, and unscreened ER inspection lots (S/U/V omit 100-hr burn-in and 100% visual).',
          whenToUse: 'Remember: Level S (0.001%/1k hr) and Level V are NOT Space Level T! Always order Level T (with zero deletions) for EEE-INST-002 Level 1 flight hardware.'
        },
        {
          title: 'Dual Power + Voltage Derating, R_crit Knee & Short-Pulse Overload SOA',
          methods: [
            { label: 'Open Derating Calculator', action: 'derating', value: 'resistor' },
            { label: 'Open Resistor Matrix Tool', action: 'resmatrix' }
          ],
          stress: 'EEE-INST-002 Level 1 caps power ≤50% of +70→+150 °C derated wattage AND ≤80% V_max, while T_film = T_pad + P·θ_JB limits junction film hotspots; pulses concentrate energy inside the trim kerf.',
          catches: 'High-ohm >R_crit over-voltage breakdown at negligible milliwatts, vacuum pad overheating on narrow traces, and thin-film kerf vaporization on unrated µs/ms switching transients.',
          whenToUse: 'Use the interactive Mode 1 & Mode 4 calculators below on every high-voltage bleeder (>30 V), shunt, or snubber/clamp resistor.'
        }
      ],
      comparisonTitle: '1b. All 12 MIL-PRF-55342 QPL Slash Sheets (/01–/12) Master Comparison Matrix',
      comparisonCols: ['Style & Slash Sheet', 'Body Size & P_70 / V_max', 'Critical R_crit & θ_JB', 'Thin vs. Thick Ohmic Span', 'Space Application & CTE Notes'],
      comparisonMatrix: [
        { category: 'Small Chip (/11–/12)', param: 'M55342/11 · RM0402', spec27: '0.042 × 0.022 in · 50 mW · 30 V max', classB: 'R_crit = 18.0 kΩ · θ_JB ≈ 420 °C/W · 0.25 nH', classS: 'Thin: 10 Ω–100 kΩ · Thick: 10 Ω–1 MΩ', severity: 'Low CTE / RF Top', severityTone: 'process', delta: '24 V Level 1 cap; tiny fillets demand tight 0402 tombstone reflow symmetry and <12 mW vacuum budget.' },
        { category: 'Small Chip (/01–/02)', param: 'M55342/01 · RM0502', spec27: '0.050 × 0.025 in · 50 mW · 40 V max', classB: 'R_crit = 32.0 kΩ · θ_JB ≈ 380 °C/W · 0.30 nH', classS: 'Thin: 10 Ω–150 kΩ · Thick: 10 Ω–2.2 MΩ', severity: 'Legacy Micro', severityTone: 'design', delta: 'Legacy hybrid/compact case; verify QPL lead times vs. modern /11 RM0402 or /12 RM0603 stocks.' },
        { category: 'Small Chip (/01–/02)', param: 'M55342/02 · RM0505', spec27: '0.055 × 0.050 in · 125 mW · 40 V max', classB: 'R_crit = 12.8 kΩ · θ_JB ≈ 240 °C/W · 0.35 nH', classS: 'Thin: 10 Ω–300 kΩ · Thick: 10 Ω–5.1 MΩ', severity: 'Square RF/Hybrid', severityTone: 'process', delta: 'Square footprint ideal for RF 50 Ω terminations and hybrid epoxy wire-bonding (Code W); higher power than 0502.' },
        { category: 'Small Chip (/11–/12)', param: 'M55342/12 · RM0603', spec27: '0.064 × 0.032 in · 100 mW · 50 V max', classB: 'R_crit = 25.0 kΩ · θ_JB ≈ 280 °C/W · 0.38 nH', classS: 'Thin: 10 Ω–470 kΩ · Thick: 1 Ω–10 MΩ', severity: 'Flight Workhorse', severityTone: 'process', delta: 'Top space thin-film workhorse! Watch 40 V Level 1 ceiling above 25 kΩ (1 MΩ hits V_max at just 1.6 mW).' },
        { category: 'Mid Chip (/03, /06, /10)', param: 'M55342/06 · RM0705', spec27: '0.080 × 0.050 in · 150 mW · 50 V max', classB: 'R_crit = 16.7 kΩ · θ_JB ≈ 200 °C/W · 0.45 nH', classS: 'Thin: 10 Ω–1.0 MΩ · Thick: 1 Ω–15 MΩ', severity: '0805 Footprint', severityTone: 'process', delta: 'Popular military 0805 equivalent (75 mW L1 cap @ +70 °C); check V_max = 50 V (40 V derated) before using on 48 V rails.' },
        { category: 'Mid Chip (/03, /06, /10)', param: 'M55342/03 · RM1005', spec27: '0.105 × 0.050 in · 200 mW · 75 V max', classB: 'R_crit = 28.1 kΩ · θ_JB ≈ 165 °C/W · 0.55 nH', classS: 'Thin: 10 Ω–1.5 MΩ · Thick: 1 Ω–22 MΩ', severity: 'Higher Voltage', severityTone: 'design', delta: 'Extended 100 mil length bumps V_max to 75 V (60 V L1 cap) while retaining narrow 50 mil width.' },
        { category: 'Mid Chip (/03, /06, /10)', param: 'M55342/10 · RM1010', spec27: '0.105 × 0.100 in · 500 mW · 75 V max', classB: 'R_crit = 11.25 kΩ · θ_JB ≈ 95 °C/W · 0.65 nH', classS: 'Thin: 10 Ω–2.2 MΩ · Thick: 1 Ω–22 MΩ', severity: 'Power Dense', severityTone: 'test', delta: 'Wide 100 mil square pads double power rating (250 mW L1) with lower θ_JB; moderate CTE stress on FR-4.' },
        { category: 'Workhorse (/07 D-Prefix)', param: 'D55342/07 · RM1206', spec27: '0.126 × 0.063 in · 250 mW · 100 V max', classB: 'R_crit = 40.0 kΩ · θ_JB ≈ 135 °C/W · 0.72 nH', classS: 'Thin: 10 Ω–2.2 MΩ · Thick: 1 Ω–22 MΩ', severity: 'D55342 Prefix!', severityTone: 'blocker', delta: 'ONLY slash sheet using D55342 prefix (metric RM1206)! Low CTE risk on FR-4 + 80 V L1 cap makes it ideal for 28–50 V buses.' },
        { category: 'HV / Long (/04–/05)', param: 'M55342/04 · RM1505', spec27: '0.155 × 0.050 in · 150 mW · 125 V max', classB: 'R_crit = 104.2 kΩ · θ_JB ≈ 145 °C/W · 0.85 nH', classS: 'Thin: 10 Ω–3.3 MΩ · Thick: 1 Ω–22 MΩ', severity: 'HV Creepage', severityTone: 'design', delta: '125 V rating (100 V L1) optimizes voltage creepage per mm² on compact HV telemetry dividers.' },
        { category: 'Large Power (/08–/09)', param: 'M55342/08 · RM2010', spec27: '0.209 × 0.098 in · 800 mW · 150 V max', classB: 'R_crit = 28.1 kΩ · θ_JB ≈ 55 °C/W · 1.40 nH', classS: 'Thin: 10 Ω–4.7 MΩ · Thick: 1 Ω–22 MΩ', severity: 'FR-4 CTE Alert', severityTone: 'blocker', delta: 'High CTE mismatch on −55/+125 °C FR-4 boards; verify thermal-cycle fillet life or parallel two RM1206s.' },
        { category: 'HV / Long (/04–/05)', param: 'M55342/05 · RM2208', spec27: '0.230 × 0.075 in · 225 mW · 150 V max', classB: 'R_crit = 100.0 kΩ · θ_JB ≈ 90 °C/W · 1.25 nH', classS: 'Thin: 10 Ω–5.1 MΩ · Thick: 1 Ω–22 MΩ', severity: 'FR-4 CTE Alert', severityTone: 'blocker', delta: 'Long HV bleeder package; inspect board warp and thermal cycling cracks closely on organic FR-4 PCBs.' },
        { category: 'Large Power (/08–/09)', param: 'M55342/09 · RM2512', spec27: '0.259 × 0.124 in · 1,000 mW · 200 V max', classB: 'R_crit = 40.0 kΩ · θ_JB ≈ 35 °C/W · 1.80 nH', classS: 'Thin: 10 Ω–10 MΩ · Thick: 1 Ω–22 MΩ', severity: 'Max CTE / Power', severityTone: 'blocker', delta: 'Needs generous copper pours + solder-joint fatigue qual on FR-4; prefer 2×–4× RM1206 networks for cyclic orbital loads.' }
      ],
      inspectionTitle: '1c. Screening, QCI & DPA Inspection Gate Comparison (ER Levels vs. Space Level T)',
      inspectionCols: ['Gate & Test Method', 'Physical Defect / Stress', 'ER Levels M/P/R/S (Inspection Lot)', 'Space Level T (Prod Lot · Zero Deletions)', 'Engineering & DPA Rationale'],
      inspectionMatrix: [
        { phase: 'In-Process / Element', feature: 'Pre-Cap Element Visual & Laser Trim', physicalDelta: 'Overcoat pinholes, irregular kerfs & peeling barrier adhesion', insp27: 'Sample / in-process check; deletions permitted on C/ER', insp981: '100% element & visual inspection with zero test deletions permitted', why: 'Catches sharp micro-cracked laser trim tips before overcoat seals in future hotspot burnouts.' },
        { phase: 'Group A · Sub 2', feature: 'Thermal Shock (TM 107 · 5× −65/+150 °C)', physicalDelta: 'Al₂O₃ vs. film/glass interface micro-delamination & cold drift', insp27: '100% on ER M/P/R/S (deleted on Level C)', insp981: 'Mandatory 100% per production lot (zero deletions, tight ΔR ±0.1%)', why: 'Exposes unstable trim kerfs and weak wraparound termination adhesion prior to burn-in.' },
        { phase: 'Group A · Sub 2', feature: '100-hr Power Conditioning & PDA', physicalDelta: 'Infant mortality film defects, hot-spot drift & current crowding', insp27: 'OMITTED on C, M, P, R, S, U, and V! Only STOL sample on Group B', insp981: 'Mandatory 100% 100-hr +70 °C power conditioning (PDA ≤2% + 100% final visual)', why: 'THIS is the single biggest differentiator separating Level S/V from true NASA Level 1 Space Level T!' },
        { phase: 'Group B · Every Lot', feature: 'Solderability (TM 208) & Solder Heat (TM 210)', physicalDelta: 'Nickel barrier breach, silver leaching, non-wetting SnPb or oxidized pads', insp27: 'Periodic inspection-lot sampling across M/P/R/S', insp981: 'Mandatory production-lot sampling on EVERY flight lot delivered (same for U/V/T)', why: 'Verifies continuous Ni barrier integrity and unoxidized SnPb finish on the exact flight reel.' },
        { phase: 'Group B · Every Lot', feature: 'TCR (TM 304) & Biased Moisture (TM 106 / 04009)', physicalDelta: 'NiCr galvanic corrosion in 85 °C/85% RH low bias + out-of-spec ppm/°C', insp27: 'Periodic Group B lot verification', insp981: 'Production-lot Group B TCR + biased moisture checks (critical for TaN vs NiCr)', why: '10% P biased moisture attacks unpassivated NiCr orders of magnitude faster than dry thermal testing.' },
        { phase: 'Group B · Sub 4', feature: 'Terminal Strength & Board Flex (3.21)', physicalDelta: 'Ceramic body cracking or wraparound end-cap peeling under PCB bow', insp27: 'Periodic sample qualification', insp981: 'Production-lot mounted board-flex & terminal shear verification', why: 'Proves termination adhesion survives depaneling strain and vibration.' },
        { phase: 'Group C & Trace', feature: 'Rated Power Life (TM 108 · 2k/10k hr)', physicalDelta: 'Long-term oxidation, resistor drift & high-temp exposure at +150 °C', insp27: '10,000-hr ER failure-rate maintenance on periodic sample', insp981: '2,000-hr Group C qualification + unbroken wafer-lot/overcoat traceability & outgassing checks', why: 'Validates long-duration EOL WCCA drift bounds (≤0.5% thin film / ≤2% thick film).' }
      ],
      caseStudiesTitle: '1e. Real-World Aerospace MIL-PRF-55342 Design & Failure Case Studies',
      caseStudyFromLabel: 'Defect / Trap Found: ',
      caseStudyToLabel: 'Corrected Engineering Solution: ',
      caseStudiesCols: ['Step / Parameter', 'Initial Non-Compliant Selection', 'Corrected MIL-PRF-55342J Action', 'Hardware & Program Impact'],
      caseStudies: [
        {
          tabLabel: 'Case 1: 1 MΩ RM0603 HV V_max Trap',
          title: 'Case 1: 1.0 MΩ RM0603 Sense Bleeder Fails NASA L1 V_max @ Just 2.0 mW',
          visual: { src: './assets/res55342_derating_rcrit.svg', title: '1 MΩ RM0603 Crosses Critical Resistance Knee (25 kΩ) Into Voltage-Limited Zone', caption: 'Even at 4% of derated thermal wattage, 45 V violates the 40 V (80% V_max) EEE-INST-002 cap.' },
          baselineSummary: 'Engineer selected M55342H12B1F00T (RM0603, 1.0 MΩ, 100 mW / 50 V max) across a +45 V solar array monitor, checking only wattage (45² / 1 MΩ = 2.03 mW ≪ 50 mW L1 cap) and missing R_crit = 25 kΩ.',
          targetSummary: 'Audit flagged 45 V > 40 V (80% of 50 V V_max). Split into two series 499 kΩ RM0603s (22.5 V each, 56% V_max margin) or upgraded to one D55342H07B1F00T (RM1206, V_max = 100 V → 80 V L1 cap).',
          impacts: [
            { value: '25 kΩ R_crit', label: 'RM0603 Regime Knee' },
            { value: '2.0 mW', label: 'Deceptively Tiny Power' },
            { value: '45 V > 40 V', label: 'Violated L1 V_max Cap' },
            { value: 'D55342/07', label: '100 V Fix (Zero Risk)' }
          ],
          changes: [
            { tag: 'Voltage Limit', subsystem: 'HV Array Monitor', from27: '1× RM0603 1.0 MΩ @ 45 V (2.0 mW OK, V_max violated).', to981: '2× 499 kΩ RM0603 in series OR 1× D55342/07 (80 V L1 cap).', impact: 'Cleared EEE-INST-002 Level 1 PSDA audit with >40% V margin.' }
          ]
        },
        {
          tabLabel: 'Case 2: Level S vs. T & Char K Trap',
          title: 'Case 2: QPL Broker Supplied Thick-Film RuO₂ on "M55342K06B10E0S" ADC Divider',
          visual: { src: './assets/res55342_pin_decoder.svg', title: 'Characteristic K Allows Thick Film While Level S Skips 100-hr Power Conditioning', caption: 'Both Char K material substitution and Level S vs. Level T screening gap broke ADC gain budget and failed PDR.' },
          baselineSummary: 'A 16-bit SAR ADC feedback divider called out M55342K06B10E0S thinking K was thin-film and Level S (0.001%/1k hr) meant Space Grade. Supplier delivered high-VCR/noisy RuO₂ thick film with no 100-hr burn-in or lot Group B.',
          targetSummary: 'Updated BOM to M55342E06B10B0T (Thin-Film TaN Char E ±25 ppm/°C, ±0.1%, Space Level T) forcing mandatory 100-hr power conditioning, PDA ≤2%, <1 ppm/V VCR, and thin-film 1/f noise (-40 dB).',
          impacts: [
            { value: '±30→±25 ppm', label: 'Cut VCR & Thermal Drift' },
            { value: '-15→-40 dB', label: '1/f Current Noise Drop' },
            { value: '0→100 hr', label: 'Added Space Burn-In' },
            { value: 'PDA ≤ 2%', label: 'Caught Trim Outliers' }
          ],
          changes: [
            { tag: 'Pedigree', subsystem: 'ADC Precision Divider', from27: 'Ordered Char K (±100) + ER Level S for Level 1 spaceflight.', to981: 'Ordered Thin-Film Char E (±25) + true Space Level T.', impact: 'Met 16-bit EOL WCCA error budget & NASA EEE-INST-002 Level 1.' }
          ]
        },
        {
          tabLabel: 'Case 3: D55342/07 & Term G AuSn₄',
          title: 'Case 3: Rejected PO Prefix ("M55342...07") & Brittle AuSn₄ on Reflowed Code G Chips',
          visual: { src: './assets/res55342_anatomy_film.svg', title: 'Hybrid Termination Code G Dissolved >4 wt% Gold Into SnPb Fillets', caption: 'Direct SnPb reflow on gold-plated G terminations forms brittle AuSn₄ planes.' },
          baselineSummary: 'Buyer substituted "M55342H07G100ET" (rejected by QPL ERP for wrong M vs. D prefix on /07) and later procured hybrid spare reels with Code G (gold over Ni) for an SMT SnPb reflow line, causing cracked heel fillets after vibe.',
          targetSummary: 'Enforced automated PIN builder validation: /07 metric RM1206 corrected to D55342H07B100ET (Termination B wraparound SnPb over Ni barrier), eliminating gold embrittlement and PO bounce delays.',
          impacts: [
            { value: 'D55342/07', label: 'Only Slash Using Prefix D' },
            { value: '> 4 wt% Au', label: 'Code G Reflow Embrittled' },
            { value: 'Code B SnPb', label: 'Proper SMT Wraparound' },
            { value: '20 Grms', label: 'Random Vibe Pass' }
          ],
          changes: [
            { tag: 'Metallurgy', subsystem: 'RM1206 Ordering & Finish', from27: 'Used M55342/07 prefix & soldered Code G Au chips.', to981: 'Fixed prefix to D55342/07 & mandated Termination Code B.', impact: 'Zero fillet embrittlement fractures or procurement ERP rejects.' }
          ]
        },
        {
          tabLabel: 'Case 4: Biased NiCr Corrosion & RM2512 CTE',
          title: 'Case 4: Biased Humidity Open on Unpassivated NiCr & RM2512 Fillet Cracks on FR-4',
          visual: { src: './assets/res55342_pf_screening_defects.svg', title: '10% Power Moisture Dissolution & 2512 Al₂O₃-to-FR-4 Shear Fatigue', caption: 'Two classic field mechanisms prevented by TaN thin film and smaller parallel RM1206 chips.' },
          baselineSummary: 'Avionics ground/flight controller suffered open 100 kΩ bias resistors during humid ground checkout (non-hermetic conformal-coated FR-4, 10% biased power) plus solder cracks under 1 W RM2512 current shunts after 400 thermal cycles.',
          targetSummary: 'Switched precision resistors to self-passivated TaN thin film (qualified to DLA 04009 biased moisture) and replaced single RM2512 shunts with 4× parallel RM1206 (D55342/07) parts distributing heat and halving CTE strain length.',
          impacts: [
            { value: 'TaN Thin Film', label: 'Self-Passivating vs ECM' },
            { value: '6.6→3.2 mm', label: '51% Shorter CTE Length' },
            { value: '0.25× Stress', label: 'Parallel 4× RM1206 Network' },
            { value: '2,000 Cyc', label: '−55/+125 °C Life Pass' }
          ],
          changes: [
            { tag: 'Reliability', subsystem: 'Element & Power Shunt', from27: 'Unpassivated NiCr + single rigid RM2512 on FR-4.', to981: 'TaN (DLA 04009 wet-qualified) + 4× parallel RM1206.', impact: 'Survived humid ground testing and 2,000 thermal cycles cleanly.' }
          ]
        }
      ],
      hasRes55342Calc: true,
      decisionRows: [
        { scenario: 'Spaceflight precision 10.0 kΩ network (low TCR, low noise & Level 1)', cite: 'M55342H06B10E0T or M55342E06B10B0T (Thin-Film TaN, SnPb B, Space Level T)', phase: 'Spaceflight L1', pitfall: 'Do not substitute Char K thick-film or ER Level S/U/V without 100-hr burn-in.', action: 'decode', value: 'M55342H06B10E0T' },
        { scenario: 'Order an RM1206 (/07) QPL chip resistor cleanly without ERP rejection', cite: 'D55342E07B9B09R / D55342H07B10E0T (Mandatory D55342 prefix ONLY on /07!)', phase: 'BOM / PO Gen', pitfall: 'Writing M55342...07 triggers QPL cross-ref failures because /07 is metric-coordinated.', action: 'decode', value: 'D55342E07B9B09R' },
        { scenario: 'High-voltage (>40 V) divider using RM0603/0805 (>R_crit)', cite: 'Series 2× string or D55342/07 RM1206 (100 V max) + Thin-Film E/H', phase: 'Design / Derating', pitfall: '1 MΩ RM0603 (50 V max) violates 80% V_max (40 V) at just 1.6 mW dissipation!', action: 'derating', value: 'resistor' },
        { scenario: 'Ultra-precision <0.05% / ±0.2 ppm/°C Space Reference (beyond 55342)', cite: 'VPG Bulk Metal® Z-Foil 303133–303138 or FRSM (MIL-PRF-32663)', phase: 'Precision Analog', pitfall: 'MIL-PRF-55342 Char E stops at ±25 ppm/°C and ±0.1% purchase tolerance.', action: 'resmatrix' },
        { scenario: 'Hybrid / MCM substrate using conductive silver epoxy or gold wire bond', cite: 'Termination C/U (Epoxy) or W (Planar Au wire-bond) — G only if Au epoxy', phase: 'Hybrid Assembly', pitfall: 'Never reflow Code G with SnPb solder without 2-pot dynamic degold (AuSn₄ cracks).', action: 'guide', value: 'prf55342' },
        { scenario: 'Audit differences between ER Levels M/P/R/S, U/V, and Space Level T', cite: 'MIL-PRF-55342J Group A/B/C Screening Matrix (zero deletions on Level T)', phase: 'Parts Control', pitfall: 'Level U/V adds Prod-Lot Group B yet STILL skips Level T 100-hr power conditioning.', action: 'guide', value: 'prf55342' },
        { scenario: 'Non-hermetic humid avionics / ground box under low DC bias (10% P)', cite: 'Specify self-passivated TaN thin film or DLA 04009 power-moisture tested lots', phase: 'Rel / Humid Box', pitfall: 'Unpassivated NiCr corrodes open under 10% power biased humidity (TM 106).', action: 'method', std: 'MIL-STD-202', q: '106' }
      ],
      pitfalls: [
        'Assuming Established Reliability Level S (0.001%/1k hr) or Product Level V satisfies Space Level T—Level T alone mandates 100% 100-hr power conditioning, PDA ≤2%, 100% precap/final visual, and zero test deletions.',
        'Ordering "M55342...07" for RM1206: MIL-PRF-55342/7 is the ONLY slash sheet that strictly requires the D55342 prefix (M55342 applies to /01–/06 and /08–/12).',
        'Ignoring R_crit = V_max² / P_70 on high-resistance small chips (e.g., 100 kΩ–10 MΩ RM0603), where V_max (50 V → 40 V L1 cap) limits operation long before rated wattage.',
        'Specifying Characteristic K (±100 ppm/°C) on low-noise/precision dividers and unintentionally receiving RuO₂ thick-film parts with high 1/f noise and negative VCR.',
        'Soldering Code G (Au/Ni) or Code C/U (hybrid epoxy) terminations directly onto SnPb boards—Code G forms brittle AuSn₄ unless dynamically degolded twice, and C/U leach/fail wetting.',
        'Permitting matte pure-Sn finishes (older W/T solder finishes) instead of SnPb (≥3% Pb) Code B on spaceflight assemblies, introducing tin-whisker shorting risks.',
        'Relying on still-air convective wattage tables in vacuum spaceflight (>90% of chip heat exits through PCB solder pads; T_film = T_pad + P·θ_JB).',
        'Mounting rigid large Al₂O₃ RM2010/RM2208/RM2512 bodies on high-CTE FR-4 boards across −55/+125 °C cycles without checking fillet fatigue (parallel smaller RM1206s instead!).',
        'Overlooking biased moisture dissolution on unpassivated NiCr thin film or short-pulse trim-kerf overheating above MIL-PRF-55342 §6.7 STOL limits.'
      ]
    },
    {
      id: 'tantalum-capacitors',
      title: 'Tantalum Capacitors (MnO₂ & Polymer)',
      badge: '55365 · 39003 · 32700 · Surge · Derating',
      eyebrow: 'TUTORIAL 03 · TANTALUM CAPACITORS (MnO₂ & POLYMER)',
      headline: 'MnO₂ vs. conductive polymer construction, surge ignition, series resistance & spaceflight screening (55365 / 39003 / 32700)',
      intro: 'Tantalum capacitors provide high volumetric capacitance (CV) with zero Class II DC-bias roll-off and zero piezoelectric noise, but their failure physics differ sharply between solid MnO₂ (MIL-PRF-55365 CWR / MIL-PRF-39003 CSR) and conductive polymer (MIL-PRF-32700). Understanding oxygen-driven thermal runaway vs. benign polymer self-healing is critical for power-rail reliability.',
      principles: [
        { label: 'MnO₂ Ignition vs. Polymer Benign Failure', detail: 'MnO₂ cathodes release oxygen at dielectric fault sites, which can fuel exothermic tantalum ignition on low-impedance rails. Conductive polymer (PEDOT) cathodes contain no free oxygen—local faults carbonize into high-resistance open circuits without ignition.' },
        { label: '50% Voltage + 0.3 Ω/V Series Impedance', detail: 'NASA EEE-INST-002 Level 1 limits MnO₂ tantalum to ≤50% rated voltage (V_r), mandates Surge Option C (-55 °C & +85 °C), and requires ≥0.3 Ω/V (min 1 Ω) series impedance. Polymer (MIL-PRF-32700) permits 65–80% V_r depending on mission level.' },
        { label: 'Weibull Grading vs. Surge Option C', detail: 'MIL-PRF-55365 separates Weibull grading (B/C/D) and ER level (M/P/R/S) from Surge Current Option (A = none, B = +25 °C, C = -55 °C & +85 °C). Always explicitly call out Option C and Level T for spaceflight.' },
        { label: 'Hermetic Wet-Slug CLR79 vs. CLR90 All-Ta Case', detail: 'Legacy CLR79 wet-slug tantalum uses a silver-plated case that can grow silver dendrites under reverse ripple or seal degradation; CLR90/91 uses an all-tantalum hermetic case to eliminate silver migration in spaceflight.' },
        { label: 'Polymer Moisture & PRAM Screening (32700)', detail: 'Conductive PEDOT polymer is hygroscopic—moisture swells the cathode and spikes ESR/DCL during reflow. MIL-PRF-32700 Level T adds 85 °C/85% RH biased humidity, PRAM, and strict J-STD-020/033 MSL dry-pack control.' },
        { label: 'DPA & X-Ray Void / Leadframe Inspection', detail: 'Space Level T requires 100% X-ray (checking Ta anode centering, wire-weld integrity, and cathode-epoxy coverage) plus destructive DPA for Ta₂O₅ breakdown and delamination.' }
      ],
      visualGallery: [
        {
          src: './assets/ta03_anatomy_surge.jpg',
          tag: 'Construction & Surge',
          title: 'Solid MnO₂ (55365) vs. Polymer (32700) vs. Wet-Slug (CLR79/90)',
          caption: 'Compares sintered Ta anode/Ta₂O₅ layers, MnO₂ oxygen-release ignition vs. PEDOT self-healing, and CLR90 all-Ta case.'
        },
        {
          src: './assets/ta03_pf_defects.jpg',
          tag: 'DPA Pass / Fail',
          title: 'Tantalum DPA: Compliant 50% Derated MnO₂ vs. Runaway Crater & Silver Migration',
          caption: 'Illustrates clean Ta anode & surge-screened cathode vs. exothermic MnO₂ crater and CLR79 silver dendrite.'
        }
      ],
      passFailTitle: '1a-ii. Tantalum Capacitor DPA & Screening Pass / Fail Atlas',
      passFailPlates: [
        {
          category: 'MnO₂ Surge & Derating',
          clause: 'MIL-PRF-55365 / EEE-INST-002',
          fabOrigin: 'Ta₂O₅ Breakdown + Low-Z Bus',
          src: './assets/ta03_pf_defects.jpg',
          title: 'MnO₂ Surge Option C & 0.3 Ω/V Impedance vs. Thermal Runaway Crater',
          passCriteria: 'Level T + Surge Option C (-55/+85 °C), ≤50% V_r (L1), ≥0.3 Ω/V series Z, clean sintered Ta pellet.',
          failCriteria: 'Un-derated or Surge Option A/B part on low-Z rail causing scintillation crater and exothermic MnO₂ ignition.'
        },
        {
          category: 'Wet-Slug & Polymer',
          clause: 'MIL-PRF-39006 / 32700',
          fabOrigin: 'Silver Case / Moisture Ingress',
          src: './assets/ta03_anatomy_surge.jpg',
          title: 'CLR90 All-Ta Case & Dry-Packed 32700 Polymer vs. Silver Migration / Delam',
          passCriteria: 'CLR90/91 all-tantalum hermetic case (zero Ag) or MSL-baked 32700 Level T polymer with stable ESR/DCL.',
          failCriteria: 'CLR79 silver-case migration short, reverse-voltage polarization, or unbaked polymer reflow delamination.'
        }
      ],
      comparisonTitle: '1b. Solid MnO₂ (55365) vs. Polymer (32700) vs. Wet-Slug (39006) Comparison',
      comparisonCols: ['Parameter', 'Solid MnO₂ (55365 CWR)', 'Conductive Polymer (32700)', 'Wet-Slug (39006 CLR90)', 'Spaceflight Engineering Impact'],
      comparisonMatrix: [
        { category: 'Derating & Surge', param: 'EEE-INST-002 L1 Voltage', spec27: '≤ 50% V_r', classB: '≤ 65% V_r (Level T)', classS: '≤ 50%–60% V_r (0 V reverse)', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'MnO₂ requires ≥2× voltage margin to avoid scintillation.' },
        { category: 'Derating & Surge', param: 'Min Series Impedance', spec27: '≥ 0.3 Ω/V (min 1 Ω, L1)', classB: 'No series R required (benign)', classS: 'Low-ripple / fuse-protected', severity: 'Design Change', severityTone: 'design', delta: 'Polymer eliminates the 0.3 Ω/V resistor penalty on power rails.' },
        { category: 'Derating & Surge', param: 'Surge Option Requirement', spec27: 'Option C (-55/+85 °C, 10 cyc)', classB: 'Option C mandatory (Level T)', classS: 'Per 39006 pulse/surge', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Option A/B misses cold (-55 °C) surge failures.' },
        { category: 'Failure Physics', param: 'Fault Failure Mode', spec27: 'Exothermic O₂ ignition risk', classB: 'Carbonizes to benign open', classS: 'Hermetic electrolyte leak risk', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Polymer self-heals without fire on high-current buses.' },
        { category: 'Electrical / Env', param: 'Typical ESR & Ripple', spec27: 'Moderate ESR (100–500 mΩ)', classB: 'Ultra-low ESR (15–80 mΩ)', classS: 'Higher ESR; huge CV/V', severity: 'Material / Process', severityTone: 'process', delta: 'Polymer cuts I²R self-heating by 3–10×.' },
        { category: 'Electrical / Env', param: 'Moisture / MSL Sensitivity', spec27: 'Molded MSL 1–2', classB: 'Hygroscopic PEDOT (MSL 3!)', classS: 'Hermetic glass-to-Ta seal', severity: 'Test Addition', severityTone: 'test', delta: 'Polymer requires strict J-STD-033 bakeout before reflow.' }
      ],
      inspectionTitle: '1d. Tantalum Screening & Lot-Acceptance Gates (55365 / 32700 / 39006)',
      inspectionCols: ['Screening Gate', 'Target Defect', 'Physics / Mechanism', 'ER / Class B Gate', 'Space Level T Gate'],
      inspectionMatrix: [
        { phase: '1. Surge Current (Option C)', feature: 'Ta₂O₅ Micro-Fissures', physicalDelta: 'High di/dt spikes ignite weak dielectric sites.', insp27: 'Option B (+25 °C) or A (none).', insp981: '100% 10-cycle Option C at -55 °C & +85 °C.', why: 'Eliminates infant-mortality surge ignition.' },
        { phase: '2. Weibull Burn-In', feature: 'DCL & Infant Mortality', physicalDelta: 'Accelerated V/T stress weeds out high-leakage lots.', insp27: 'Weibull B/C (0.1%–0.01%/1k hr).', insp981: 'Level T Weibull + PDA check + DCL/ESR limits.', why: 'Certifies decreasing failure rate (β < 1).' },
        { phase: '3. 100% X-Ray & DPA', feature: 'Anode Shift & Weld Void', physicalDelta: 'Off-center Ta slug or weak leadframe weld.', insp27: 'Sample visual only.', insp981: '100% 2-axis X-ray + lot DPA cross-section.', why: 'Catches mechanical defects before conformal coat.' },
        { phase: '4. 85 °C/85% RH & MSL', feature: 'Polymer Cathode Swelling', physicalDelta: 'Moisture ingress swells PEDOT, spiking ESR.', insp27: 'Standard moisture resistance.', insp981: 'Biased 85/85 humidity + MBB dry-pack MSL 3.', why: 'Prevents reflow delamination on 32700 polymer.' }
      ],
      caseStudiesTitle: '1e. Real-World Tantalum Failure & Derating Case Studies',
      caseStudiesCols: ['Discipline', 'Gate / Spec', 'Original Design', 'Failure / Audit Finding', 'Corrective Action'],
      caseStudies: [
        {
          tabLabel: 'Ex 1: MnO₂ Low-Z Bus Ignition',
          title: 'Scenario 1: CWR11 MnO₂ Capacitor Ignites on 28 V Bus With Zero Series Impedance',
          visual: { src: './assets/ta03_pf_defects.jpg', title: 'MnO₂ Exothermic Scintillation Crater', caption: 'Inrush charging current (>40 A peak) ignited a CWR11 Surge Option B part on a low-Z 28 V bus.' },
          baselineSummary: '28 V DC-DC input rail · CWR11 50 V MnO₂ (56% V_r) · Surge Option B · Bus impedance <0.05 Ω.',
          targetSummary: 'Turn-on inrush caused dielectric scintillation; MnO₂ liberated oxygen and burned the PCB.',
          impacts: [
            { value: '56% V_r', label: 'Exceeded 50% L1 Limit' },
            { value: '<0.05 Ω', label: 'Violated ≥0.3 Ω/V (8.4 Ω)' },
            { value: 'Option B', label: 'Missed -55 °C Surge C' },
            { value: 'SWITCH TO 32700', label: 'Or Add Soft-Start + Opt C' }
          ],
          changes: [
            { tag: 'Design', subsystem: 'Power Rail Protection', from27: 'Direct MnO₂ across 28 V bus.', to981: 'Use MIL-PRF-32700 polymer + soft-start or ≥8.4 Ω limiting.', impact: 'Eliminates oxygen-driven ignition hazard.' }
          ]
        },
        {
          tabLabel: 'Ex 2: Unbaked Polymer Reflow',
          title: 'Scenario 2: MIL-PRF-32700 Polymer — ESR Jumps 6× After Reflow Without MSL Bake',
          visual: { src: './assets/ta03_anatomy_surge.jpg', title: 'PEDOT Polymer Moisture Swelling', caption: '10 days floor exposure caused steam delamination between PEDOT and carbon layers.' },
          baselineSummary: 'MIL-PRF-32700 Case D polymer · Left open on SMT feeder 240 hr (>168 hr MSL 3) before 230 °C reflow.',
          targetSummary: 'Post-reflow ESR jumped from 35 mΩ to 220 mΩ and DCL tripped 3× spec limit.',
          impacts: [
            { value: '240 hr Open', label: 'Exceeded 168 hr MSL 3' },
            { value: '6× ESR Spike', label: 'PEDOT Layer Delamination' },
            { value: '3× DCL Drift', label: 'Reflow Steam Damage' },
            { value: 'BAKE PER 033D', label: 'Dry-Cabinet + Pre-Reflow Bake' }
          ],
          changes: [
            { tag: 'Process', subsystem: 'J-STD-033D MSL Control', from27: 'Treated polymer like MSL 1 MnO₂.', to981: 'Enforce ≤5% RH dry storage & bake before reflow.', impact: 'Preserves 35 mΩ ESR and low DCL.' }
          ]
        },
        {
          tabLabel: 'Ex 3: CLR79 Silver Migration',
          title: 'Scenario 3: Legacy CLR79 Wet-Slug Silver Case Dendrite Short vs. CLR90 All-Ta',
          visual: { src: './assets/ta03_pf_defects.jpg', title: 'CLR79 Silver Migration vs. CLR90 All-Tantalum', caption: 'AC ripple drove silver ion migration from CLR79 case to the sintered Ta anode.' },
          baselineSummary: 'CLR79 wet-slug tantalum on noisy 15 V auxiliary rail with 1.2 V_pp AC ripple.',
          targetSummary: '1,000-hr life test exhibited sudden short; DPA revealed silver dendrites from the Ag-plated case.',
          impacts: [
            { value: 'CLR79 Ag Case', label: 'Silver Migration Hazard' },
            { value: '1.2 V_pp Ripple', label: 'Drove Ion Transport' },
            { value: 'Short Circuit', label: 'Failed 1,000-hr Life' },
            { value: 'USE CLR90/91', label: 'All-Tantalum Hermetic Case' }
          ],
          changes: [
            { tag: 'Part Select', subsystem: 'MIL-PRF-39006 Upgrade', from27: 'CLR79 silver-lined case.', to981: 'Specify CLR90/91 all-tantalum case.', impact: '100% immune to silver migration.' }
          ]
        }
      ],
      keyNumbers: [
        { value: '≤ 50% V_r', label: 'MnO₂ Level 1 Voltage Limit' },
        { value: '≥ 0.3 Ω/V (min 1 Ω)', label: 'MnO₂ Level 1 Series Impedance' },
        { value: '65–80% V_r', label: 'Polymer (32700) Voltage Ratio' },
        { value: '10 cyc (-55/+85 °C)', label: 'Mandatory Surge Option C' }
      ],
      families: [
        {
          title: 'Construction: Sintered Ta Anode, Ta₂O₅ Dielectric & MnO₂ vs. PEDOT',
          methods: [
            { label: '55365 Screening Guide', action: 'guide', value: 'prf55365' },
            { label: '32700 Screening Guide', action: 'guide', value: 'prf32700' }
          ],
          stress: 'Porous sintered tantalum pellet anodized to form a thin Ta₂O₅ dielectric, impregnated with either pyrolytic MnO₂ or conductive PEDOT polymer, plus carbon/silver-epoxy cathode layers.',
          catches: 'MnO₂ pyrolysis can leave micro-fissures in Ta₂O₅; polymer impregnation is gentler and lowers ESR by 3–10×.',
          whenToUse: 'Use MIL-PRF-55365 (MnO₂) for proven hermetic/molded legacy space designs with current limiting; use MIL-PRF-32700 (polymer) for low-ESR, low-ignition-risk bulk decoupling.'
        },
        {
          title: 'Surge Current Ignition, Scintillation & Series Impedance (0.3 Ω/V)',
          methods: [
            { label: 'Derating Calculator (MnO₂)', action: 'derating', value: 'tant_mno2' }
          ],
          stress: 'High di/dt turn-on charging spikes on low-impedance DC-DC converter outputs or hot-swap buses.',
          catches: 'Localized Ta₂O₅ breakdown (scintillation) that heats MnO₂ above ~400 °C, liberating oxygen and causing catastrophic short/fire.',
          whenToUse: 'Enforce ≥0.3 Ω/V (min 1 Ω) for EEE-INST-002 Level 1 MnO₂ rails (or ≥0.1 Ω/V for Level 2), or switch to MIL-PRF-32700 polymer / soft-start current limiting.'
        },
        {
          title: 'Polymer Tantalum (MIL-PRF-32700): PRAM, Humidity & Higher V_r',
          methods: [
            { label: 'Open 32700 Screening Guide', action: 'guide', value: 'prf32700' },
            { label: 'Derating Calculator (Polymer)', action: 'derating', value: 'tant_poly' }
          ],
          stress: '85 °C/85% RH biased humidity (PEDOT polymer can swell/delaminate with moisture ingress) and Parameter Reliability Assessment Method (PRAM) screening.',
          catches: 'Moisture-induced ESR rise, capacitance drop, and DC leakage (DCL) drift in molded polymer packages.',
          whenToUse: 'Use MIL-PRF-32700 Level T (with Surge Option C, X-ray & biased humidity) when low ESR and benign failure are needed; bake per MSL rules before reflow.'
        },
        {
          title: 'Weibull Grading (B/C/D) vs. ER (M/P/R/S) vs. Space Level T',
          methods: [
            { label: 'Open 55365 Screening Guide', action: 'guide', value: 'prf55365' }
          ],
          stress: 'Accelerated voltage/temperature Weibull burn-in to eliminate early-life infant mortality (decreasing failure rate β < 1).',
          catches: 'Marginal Ta₂O₅ sites and high-DCL outliers before lot acceptance.',
          whenToUse: 'Space Level T requires 100% Surge Option C, X-ray, Weibull grading, and strict DCL/ESR/DF limits—never substitute commercial or non-surge ER parts.'
        },
        {
          title: 'Termination Finish (C/H/K/Z), Reflow & Reverse-Bias Limits',
          methods: [
            { label: '202 TM 208 (Solderability)', action: 'method', std: 'MIL-STD-202', q: '208' },
            { label: '202 TM 210 (Solder Heat)', action: 'method', std: 'MIL-STD-202', q: '210' }
          ],
          stress: 'Reflow thermomechanical stress (resin-to-leadframe CTE mismatch) and accidental reverse-voltage polarization.',
          catches: 'DCL spikes after reflow and rapid breakdown under reverse bias (>5–10% V_r).',
          whenToUse: 'Specify SnPb terminations (e.g., C or H per slash sheet, avoiding pure Sn) and never allow reverse bias on polarized tantalum.'
        },
        {
          title: 'Electrical Performance: ESR, Ripple Current & Thermal Runaway',
          methods: [
            { label: '202 TM 108 (Life Test)', action: 'method', std: 'MIL-STD-202', q: '108' },
            { label: '202 TM 106 (Moisture)', action: 'method', std: 'MIL-STD-202', q: '106' }
          ],
          stress: 'RMS ripple current I²R self-heating (governed by ESR) and high-temperature DCL exponential increase.',
          catches: 'Internal hotspot thermal runaway above +85 °C/+125 °C.',
          whenToUse: 'Derate ripple current and voltage together above +85 °C; polymer offers much lower ESR and lower I²R heating than MnO₂.'
        }
      ],
      decisionRows: [
        { scenario: 'Spaceflight Level 1 bulk decoupling on a 12 V / 28 V MnO₂ rail', cite: 'MIL-PRF-55365 Level T, Surge Option C, V_r ≥ 2× V_applied, ≥0.3 Ω/V', phase: 'Spaceflight L1', pitfall: 'Omitting Surge Option C or placing MnO₂ directly across a low-ESR battery/bus without series impedance.', action: 'derating', value: 'tant_mno2' },
        { scenario: 'Low-ESR DC-DC converter output filter with benign failure mode', cite: 'MIL-PRF-32700 Level T (Polymer Tantalum, Surge Option C)', phase: 'Spaceflight L1', pitfall: 'Exceeding 65% V_r (L1) or skipping MSL dry-pack bake before reflow.', action: 'guide', value: 'prf32700' },
        { scenario: 'High-rel military MnO₂ CWR design (non-space)', cite: 'MIL-PRF-55365 ER Level R/S + Surge Option B or C', phase: 'High-Rel / Mil', pitfall: 'Assuming ER Level S automatically includes Surge Option C (-55/+85 °C).', action: 'guide', value: 'prf55365' },
        { scenario: 'Hermetic wet-slug / axial tantalum for extreme temperature/high CV', cite: 'MIL-PRF-39006 (CLR) / MIL-PRF-39003 (CSR)', phase: 'Specialty / Axial', pitfall: 'Verify seal integrity and shock/vibration mounting for axial/wet-slug bodies.', action: 'method', std: 'MIL-STD-202', q: '108' }
      ],
      pitfalls: [
        'Deploying MnO₂ tantalum (MIL-PRF-55365 / 39003) on a low-impedance bus without ≥0.3 Ω/V (L1) series impedance or Surge Option C.',
        'Assuming MIL-PRF-55365 ER Level S includes Surge Option C—Surge Options (A/B/C) are specified independently in the PIN.',
        'Ignoring polymer tantalum (MIL-PRF-32700) moisture sensitivity (MSL) and biased 85 °C/85% RH humidity limits.',
        'Exposing polarized tantalum capacitors to reverse bias or un-derated ripple current above +85 °C.'
      ]
    },
    {
      id: 'ceramic-mlcc',
      title: 'Ceramic Capacitors (BME & PME MLCC)',
      badge: '32535 · 123 · 55681 · Class I/II · Flex',
      eyebrow: 'TUTORIAL 04 · CERAMIC MLCCs (BME & PME)',
      headline: 'BME vs. PME electrodes, Class I (NP0/BP) vs. Class II (X7R/BX/BR), DC-bias roll-off, flex cracking & ultrasonic screening',
      intro: 'Multi-layer ceramic capacitors (MLCCs) span from ultra-stable Class I (BP/CG/NP0) dielectrics to high-CV Class II (BX/BR/X7R) parts. High-reliability designs must account for Precious Metal Electrode (PME: MIL-PRF-123 / 55681) vs. Base Metal Electrode (BME: MIL-PRF-32535) physics, DC-bias capacitance loss, PCB flex cracking, and ultrasonic/CSAM delamination screening.',
      principles: [
        { label: 'PME (123 / 55681) vs. BME (32535)', detail: 'PME uses AgPd/Pt inner electrodes with thicker BaTiO₃ layers (long space heritage). BME (MIL-PRF-32535) uses thin Ni inner electrodes co-fired in a reducing atmosphere for much higher CV/case size—requiring tight oxygen-vacancy re-oxidation control, Level T voltage conditioning, and ultrasonic/CSAM.' },
        { label: 'Class I (BP/NP0) vs. Class II (BX/X7R)', detail: 'Class I (BP/CG/NP0) has zero DC-bias capacitance drop, zero aging, and ±30 ppm/°C stability. Class II ferroelectric (BX/BR/X7R) can lose 30–70% of its nominal capacitance under rated DC bias, ages ~1–2.5% per decade-hour, and exhibits piezoelectric microphonics.' },
        { label: 'Flex Cracking & Ultrasonic Screening', detail: 'Rigid BaTiO₃ bodies crack diagonally from termination edges under PCB flex/depaneling—often creating low-resistance internal shorts. MIL-PRF-123 Level T and MIL-PRF-32535 Level T mandate 100% ultrasonic (CSAM) inspection and DPA.' },
        { label: 'Low-Voltage Humidity (1.5 V @ 85 °C/85% RH)', detail: 'Micro-cracks and surface contamination often pass 2× WVDC hi-pot tests (which burn off moisture) but fail under 1.5 V DC at 85 °C/85% RH via electrochemical migration shorts.' },
        { label: 'MIL-PRF-49470 Stacked SMPS (J/L/N Leads)', detail: 'Large high-CV ceramic stacks (>1812/2220) crack from FR-4/polyimide CTE mismatch; MIL-PRF-49470 adds compliant SnPb J/L/N metal lead-frames to isolate the ceramic body from PCB flex.' },
        { label: '0805 Threshold & Layout Orientation', detail: 'MIL-PRF-32535 Level T applies 100% C-SAM starting at 0805 and larger. Always orient MLCCs parallel to board-flex edges and keep ≥1206 away from depaneling tabs and mounting screws.' }
      ],
      visualGallery: [
        {
          src: './assets/mlcc04_flex_crack_csam.jpg',
          tag: 'Flex & C-SAM',
          title: 'MLCC 45° Flex Cracks, Delamination (C-SAM) & BME vs. PME',
          caption: 'Illustrates termination flex cracking, thermal-shock cracks, internal air-gap delaminations, and Ni BME vs. AgPd PME.'
        },
        {
          src: './assets/mlcc04_dc_bias_curve.jpg',
          tag: 'DC Bias & Specs',
          title: 'Class I (C0G/BP) vs. Class II (X7R/BR) DC-Bias Roll-Off & Spec Map',
          caption: 'Shows flat C0G stability vs. 30–70% X7R capacitance drop under DC bias across 55681, 123, 32535, and 49470.'
        }
      ],
      passFailTitle: '1a-ii. Ceramic MLCC DPA & Ultrasonic (C-SAM) Pass / Fail Atlas',
      passFailPlates: [
        {
          category: 'Flex & C-SAM',
          clause: 'MIL-PRF-32535 / 123 Level T',
          fabOrigin: 'Board Flex / Kiln Binder Burnout',
          src: './assets/mlcc04_flex_crack_csam.jpg',
          title: 'Void-Free C-SAM & Intact Termination vs. 45° Flex Crack & Delamination',
          passCriteria: '100% C-SAM clean (zero internal delamination >10% or knit-line voids), uniform Ni/SnPb barrier, zero micro-cracks.',
          failCriteria: '45° shear crack from termination corner, internal delamination air-gap, or thermal-shock crack.'
        },
        {
          category: 'DC Bias & Dielectric',
          clause: 'EEE-INST-002 / 55681 / 32535',
          fabOrigin: 'Ferroelectric Domain Saturation',
          src: './assets/mlcc04_dc_bias_curve.jpg',
          title: 'Class I (BP/C0G) & Derated Class II vs. Un-Derated X7R Capacitance Collapse',
          passCriteria: '≤50% WVDC (DC + peak ripple) with effective C verified on vendor DC-bias curve at max operating T.',
          failCriteria: 'Using Class II X7R/BR in timing/PLL loops or losing >60% C on DC-DC converter output rails.'
        }
      ],
      comparisonTitle: '1b. MIL-PRF-55681 (CDR) vs. MIL-PRF-123 (PME) vs. MIL-PRF-32535 (BME) vs. 49470',
      comparisonCols: ['Parameter', 'MIL-PRF-55681 (CDR)', 'MIL-PRF-123 (PME)', 'MIL-PRF-32535 (BME)', 'Spaceflight Impact'],
      comparisonMatrix: [
        { category: 'Electrode', param: 'Inner Electrode Material', spec27: 'PME (AgPd / Pt)', classB: 'PME (AgPd / Pt)', classS: 'BME (Nickel) + Re-ox anneal', severity: 'Material / Process', severityTone: 'process', delta: 'BME enables 3–10× higher CV in small cases.' },
        { category: 'Screening', param: '100% Ultrasonic (C-SAM)', spec27: 'NOT included (unless SCD)', classB: '100% C-SAM (Level T)', classS: '100% C-SAM ≥0805 (Level T)', severity: 'Critical Blocker', severityTone: 'blocker', delta: '55681 CDR cannot substitute for 123/32535 Level T without CSAM.' },
        { category: 'Screening', param: 'Voltage Conditioning', spec27: '100% (2× V_r @ 125 °C)', classB: '100% (2× V_r, tighter PDA)', classS: '100% Level T / M + LVH', severity: 'Test Addition', severityTone: 'test', delta: 'Eliminates oxygen-vacancy IR failures in BME.' },
        { category: 'Screening', param: 'Low-Voltage Humidity (LVH)', spec27: 'Not in standard 55681', classB: '1.5 V @ 85 °C/85% RH', classS: '1.5 V @ 85 °C/85% RH (Level T)', severity: 'Test Addition', severityTone: 'test', delta: 'Catches low-voltage moisture shorts missed by hi-pot.' },
        { category: 'Dielectric', param: 'DC Bias & Aging (Class II)', spec27: 'BX/BR: moderate loss', classB: 'BX/BP: proven stability', classS: 'X7R/BR: 30–70% DC loss', severity: 'Design Change', severityTone: 'design', delta: 'Always size decoupling using effective C at bias.' },
        { category: 'Mechanical', param: 'Large Stack / Flex Mitigation', spec27: 'Rigid chip only', classB: 'Rigid chip (max 2220)', classS: 'Use MIL-PRF-49470 J/L/N lead', severity: 'Design Change', severityTone: 'design', delta: '49470 lead-frame absorbs PCB CTE/flex stress.' }
      ],
      inspectionTitle: '1d. MLCC Manufacturing, Screening & PBA Assembly Gates',
      inspectionCols: ['Phase', 'Defect Caught', 'Mechanism', '55681 / Level M', '123 / 32535 Level T'],
      inspectionMatrix: [
        { phase: '1. Co-Fire & Re-Oxidation', feature: 'Delamination & O₂ Vacancies', physicalDelta: 'Binder burnout gas or under-reoxidized Ni BME.', insp27: 'Sample DPA only.', insp981: '100% C-SAM + Voltage Conditioning + IR.', why: 'Prevents time-dependent dielectric breakdown.' },
        { phase: '2. Termination & Plating', feature: 'Ni Barrier & SnPb Finish', physicalDelta: 'Porous Ag/Cu termination leaches into SnPb solder.', insp27: 'TM 208/210 solderability.', insp981: 'SnPb (≥3% Pb) + DPA barrier thickness check.', why: 'Avoids pure-Sn whiskers and tombstoning.' },
        { phase: '3. Group B/C Life & LVH', feature: '1.5 V Moisture Shorts', physicalDelta: 'Moisture bridges micro-fissures at low bias.', insp27: 'Standard TM 106.', insp981: '1.5 V @ 85/85 LVH + 1,000-hr Life Test.', why: 'Catches latent non-hermetic leakage.' },
        { phase: '4. PBA Reflow & Depanel', feature: '45° Flex & Thermal Cracks', physicalDelta: 'Board bending near screws/tabs fractures BaTiO₃.', insp27: 'Visual/AOI.', insp981: 'Keep-out zones + ≤3 °C/s ramp + parallel layout.', why: 'Flex cracks become hard power-rail shorts.' }
      ],
      caseStudiesTitle: '1e. Real-World MLCC Failure & Derating Case Studies',
      caseStudiesCols: ['Discipline', 'Gate / Spec', 'Initial Design', 'Failure / Audit Finding', 'Resolution'],
      caseStudies: [
        {
          tabLabel: 'Ex 1: 1812 Flex Crack Short',
          title: 'Scenario 1: 1812 X7R MLCC Placed Perpendicular Near Mounting Screw Shorts After Vibe',
          visual: { src: './assets/mlcc04_flex_crack_csam.jpg', title: '45° Termination Flex Crack', caption: 'Cross-section revealed a classic 45° diagonal crack bridging opposite Ni electrodes.' },
          baselineSummary: '1812 MIL-PRF-32535 10 µF 50 V on 12 V bus · Placed 3 mm from chassis standoff perpendicular to flex axis.',
          targetSummary: 'Board passed room-temp ICT, then shorted (0.4 Ω) after 14 Grms vibe; DPA confirmed 45° flex crack.',
          impacts: [
            { value: '45° Crack', label: 'Classic Flex-Crack Signature' },
            { value: '0.4 Ω Short', label: 'Bridged Internal Electrodes' },
            { value: '1812 Body', label: 'High Flex Moment Near Screw' },
            { value: 'ROTATE / 49470', label: 'Or Parallel 0805/1206 Array' }
          ],
          changes: [
            { tag: 'Layout', subsystem: 'PCB Flex Mitigation', from27: '1812 perpendicular near standoff.', to981: 'Move ≥10 mm away, orient parallel, or use 49470 leaded stack.', impact: 'Eliminates flex-crack shorts.' }
          ]
        },
        {
          tabLabel: 'Ex 2: X7R DC-Bias Instability',
          title: 'Scenario 2: LDO Oscillates Because 10 µF 16 V BME X7R Drops to 3.1 µF at 8 V',
          visual: { src: './assets/mlcc04_dc_bias_curve.jpg', title: '69% Capacitance Loss Under 50% WVDC Bias', caption: 'Even at 50% derating (8 V on 16 V cap), thin-layer BME X7R lost 69% of nominal C.' },
          baselineSummary: 'LDO requiring ≥4.7 µF effective output C · Designer selected 10 µF 16 V 0805 BME X7R at 8 V.',
          targetSummary: 'LDO oscillated at -40 °C; effective C at 8 V + -40 °C was only 2.8 µF (-72%).',
          impacts: [
            { value: '-69% @ 8 V', label: 'DC-Bias Capacitance Roll-Off' },
            { value: '2.8 µF Eff', label: 'Below 4.7 µF LDO Floor' },
            { value: 'LDO Ringing', label: 'Phase Margin Collapsed' },
            { value: 'UPSIZE / C0G', label: 'Use 2× 22 µF 25 V or Polymer' }
          ],
          changes: [
            { tag: 'Design', subsystem: 'Effective Capacitance Audit', from27: 'Used nominal 10 µF datasheet value.', to981: 'Derate effective C using DC-bias + temp curve.', impact: 'Restores 60° LDO phase margin.' }
          ]
        },
        {
          tabLabel: 'Ex 3: 55681 Missing C-SAM',
          title: 'Scenario 3: CDR34 (55681) Fails Thermal Shock With Internal Delamination',
          visual: { src: './assets/mlcc04_flex_crack_csam.jpg', title: 'C-SAM Exposing Internal Delamination', caption: 'Upscreening C-SAM caught 8% lot delamination that 55681 Group A missed.' },
          baselineSummary: 'CDR34BX104AKUS (MIL-PRF-55681 ER Level S) procured for Level 1 spaceflight without C-SAM.',
          targetSummary: 'DPA & retro-active C-SAM showed internal air-gap delamination in 4 of 50 parts.',
          impacts: [
            { value: '8% Delam', label: 'Missed by 55681 Electrical' },
            { value: 'No C-SAM', label: '55681 Omits 100% Ultrasonic' },
            { value: 'High Risk', label: 'Thermal-Shock Blowout' },
            { value: 'USE 123 / 32535', label: 'Mandatory Level T C-SAM' }
          ],
          changes: [
            { tag: 'Procurement', subsystem: 'Spec Upgrade', from27: 'MIL-PRF-55681 CDR34.', to981: 'MIL-PRF-123 or 32535 Level T (100% C-SAM).', impact: 'Screens out 100% of delaminated chips.' }
          ]
        }
      ],
      keyNumbers: [
        { value: '≤ 50% WVDC', label: 'Level 1 DC + Peak Ripple Limit' },
        { value: '30–70% ΔC', label: 'Class II X7R DC-Bias Loss' },
        { value: '100% CSAM', label: 'Level T Ultrasonic Screening' },
        { value: '1.5 V @ 85 °C/85% RH', label: 'Low-Voltage Humidity (LVH)' }
      ],
      families: [
        {
          title: 'PME (MIL-PRF-123 / 55681) vs. BME (MIL-PRF-32535) Electrode Physics',
          methods: [
            { label: '32535 Screening Guide', action: 'guide', value: 'prf32535' },
            { label: '123 / 55681 Screening Guide', action: 'guide', value: 'prf123' }
          ],
          stress: 'Co-firing of BaTiO₃ dielectric with noble AgPd/Pt (PME) in air vs. Nickel (BME) in low-pO₂ reducing atmosphere followed by re-oxidation annealing.',
          catches: 'Oxygen-vacancy migration (insulation resistance degradation under DC bias + temperature) in poorly re-oxidized BME lots.',
          whenToUse: 'Use MIL-PRF-123 Level T (PME) where maximum space heritage and thicker dielectrics are required; use MIL-PRF-32535 Level T (BME) when high CV in compact footprints is needed with full Level T screening.'
        },
        {
          title: 'Class I (BP/NP0) vs. Class II (BX/BR/X7R): DC Bias, Aging & Microphonics',
          methods: [
            { label: 'Decode CDR01BP101BKZM', action: 'decode', value: 'CDR01BP101BKZM' }
          ],
          stress: 'High electric field (V/µm) aligning ferroelectric BaTiO₃ domains (DC bias), logarithmic domain relaxation (aging), and inverse piezoelectric vibration.',
          catches: '50%+ capacitance loss on DC rails (starving regulators of loop stability), timing drift in RC oscillators, and acoustic/electrical noise on sensitive analog lines.',
          whenToUse: 'Always use Class I (BP/CG/NP0) for timing, RF tuning, ADC/DAC filtering, and precision feedback; reserve Class II (BX/BR/X7R) for decoupling—and check the DC-bias curve!'
        },
        {
          title: 'Voltage Conditioning, Life & Low-Voltage Humidity (LVH 85°C/85% RH)',
          methods: [
            { label: '202 TM 106 (Moisture)', action: 'method', std: 'MIL-STD-202', q: '106' },
            { label: '202 TM 108 (Life Test)', action: 'method', std: 'MIL-STD-202', q: '108' }
          ],
          stress: '100% high-temp Voltage Conditioning (2× V_r @ +125 °C) and Low-Voltage Humidity (1.5 V DC @ 85 °C/85% RH) to expose micro-voids and moisture paths.',
          catches: 'Low-voltage insulation resistance (IR) failures that high-voltage hi-pot tests miss (moisture shorts only appear under low DC bias in humid air).',
          whenToUse: 'Verify LVH testing is included in Group B/C QCI for unencapsulated/non-hermetic assemblies.'
        },
        {
          title: 'Mechanical Flex Cracking, Termination Finish (M/U/W) & Tombstoning',
          methods: [
            { label: '202 TM 208 (Solderability)', action: 'method', std: 'MIL-STD-202', q: '208' },
            { label: '202 TM 210 (Solder Heat)', action: 'method', std: 'MIL-STD-202', q: '210' }
          ],
          stress: 'Board bending near connectors/mounting holes, rapid reflow thermal gradients, and uneven pad wetting.',
          catches: '45° shear cracks from termination corners through internal electrodes—often latent until thermal cycling turns them into hard power-rail shorts.',
          whenToUse: 'Orient MLCCs parallel to board-flex axes, keep large cases (1812/2220) away from board edges/screws, and specify SnPb terminations (never pure Sn).'
        },
        {
          title: 'Ultrasonic / CSAM Inspection, DPA & Delamination Screening',
          methods: [
            { label: 'Open 123 Screening Guide', action: 'guide', value: 'prf123' },
            { label: 'Open 32535 Screening Guide', action: 'guide', value: 'prf32535' }
          ],
          stress: '100% Scanning Acoustic Microscopy (CSAM) to detect internal air-gap delaminations, knit-line voids, and ceramic micro-cracks.',
          catches: 'Internal delaminations that pass initial electrical test but fail catastrophically under thermal shock or vibration.',
          whenToUse: 'Mandatory for MIL-PRF-123 Level T and MIL-PRF-32535 Level T; note that MIL-PRF-55681 (CDR) does NOT include 100% ultrasonic unless upscreened.'
        },
        {
          title: 'Spaceflight Derating, Ripple Heating & High-Frequency SRF',
          methods: [
            { label: 'Open Derating Calculator (MLCC)', action: 'derating', value: 'mlcc' }
          ],
          stress: 'EEE-INST-002 Level 1 limits MLCCs to ≤50% of rated WVDC (≤60% Level 2) including DC + peak AC ripple; ESL/ESR sets Self-Resonant Frequency (SRF).',
          catches: 'Dielectric breakdown under transient spikes and excessive AC ripple self-heating.',
          whenToUse: 'Derate to 50% WVDC for Level 1, verify capacitance *at* operating DC bias + temperature, and parallel smaller cases (0603/0805) for higher-frequency decoupling.'
        }
      ],
      decisionRows: [
        { scenario: 'Spaceflight Level 1 decoupling with maximum PME heritage', cite: 'MIL-PRF-123 Level T (100% Ultrasonic, LVH, 50% WVDC derating)', phase: 'Spaceflight L1', pitfall: 'Using MIL-PRF-55681 CDR without 100% ultrasonic & lot DPA.', action: 'guide', value: 'prf123' },
        { scenario: 'High-capacitance spaceflight MLCC where PME case is too large', cite: 'MIL-PRF-32535 Level T (BME, 100% Voltage Conditioning + Ultrasonic)', phase: 'Spaceflight L1', pitfall: 'Assuming BME X7R/BR retains full nominal C at 50% WVDC—always check DC-bias curve.', action: 'guide', value: 'prf32535' },
        { scenario: 'Precision RC filter, RF resonant tank, or ADC/DAC reference', cite: 'Class I (BP / CG / NP0), e.g., CDR01BP101BKZM', phase: 'Analog / RF', pitfall: 'Using Class II BX/X7R in timing or precision analog paths (causes drift & microphonics).', action: 'decode', value: 'CDR01BP101BKZM' },
        { scenario: 'Verify DC + ripple voltage margin on a 50 V MLCC for Level 1', cite: 'Max 25 V (50% WVDC) via Derating Calculator', phase: 'Design / Derating', pitfall: 'Forgetting to add peak AC ripple or turn-on overshoot to steady-state DC voltage.', action: 'derating', value: 'mlcc' },
        { scenario: 'Standard military SnPb assembly (non-space)', cite: 'MIL-PRF-55681 ER Level R/S (PME) or MIL-PRF-32535 Level M (BME)', phase: 'High-Rel / Mil', pitfall: 'Verify termination code is SnPb (not pure Sn) and follow board-flex layout rules.', action: 'guide', value: 'prf123' }
      ],
      pitfalls: [
        'Using Class II (BX/BR/X7R) MLCCs in precision timing, filter, or feedback networks without accounting for 30–70% DC-bias capacitance loss and aging.',
        'Substituting MIL-PRF-55681 (CDR) for MIL-PRF-123 Level T or MIL-PRF-32535 Level T on Class 1 space missions without 100% ultrasonic (CSAM) and DPA.',
        'Placing large MLCCs (1812/2220) perpendicular to board-flex lines near connectors or mounting screws, causing diagonal flex-crack shorts.',
        'Assuming MIL-PRF-32535 Level M skips Voltage Conditioning—Level M still runs 100% Voltage Conditioning, while Level T adds stricter limits, ultrasonic, and Group B/C.'
      ]
    },
    {
      id: 'prf38535-38534',
      title: 'MIL-PRF-38535 & 38534 (QML ICs & Hybrids)',
      badge: 'QML-Q/V/Y · Class H/K · WLA · App C',
      eyebrow: 'TUTORIAL 05 · MIL-PRF-38535 (QML ICs) & MIL-PRF-38534 (HYBRIDS)',
      headline: 'QML-Q vs. QML-V vs. QML-Y vs. Class N and Hybrid Class H vs. Class K screening, WLA & Element Evaluation',
      intro: 'MIL-PRF-38535 governs monolithic microcircuits on Standard Microcircuit Drawings (SMDs), while MIL-PRF-38534 governs multi-chip modules and hybrid microcircuits. Understanding the exact deltas between QML-Q (Class B), QML-V (Class S), QML-Y (non-hermetic ceramic space), Class N (PEM), and Hybrid Class H vs. K prevents costly mission-assurance gaps.',
      principles: [
        { label: 'QML-Q vs. QML-V vs. QML-Y vs. Class N', detail: 'QML-Q is standard military hermetic (Class B: no WLA, no PIND, 160-hr burn-in, PDA ≤ 5%). QML-V is spaceflight hermetic (Class S: WLA, 100% PIND, 2-axis X-ray, 240-hr burn-in, PDA ≤ 3%). QML-Y covers non-hermetic/flip-chip ceramic space ICs (e.g. CCGAs/FPGAs). Class N covers qualified plastic-encapsulated microcircuits (PEMs).' },
        { label: 'Hybrid Class H vs. Class K (38534)', detail: 'Class K mandates 100% Appendix C Element Evaluation (die & passive lot screening before assembly), 100% PIND, 100% X-ray, 320-hr cumulative burn-in (160 hr + 160 hr with Δ-drift), and RGA (TM 1018 ≤ 5,000 ppm H₂O). Class H omits full Class K element eval, PIND, and 320-hr burn-in.' },
        { label: 'RHA Is Independent of QML-V', detail: 'Ordering a QML-V ("V") SMD part does NOT certify radiation hardness. Radiation Hardness Assurance (M/D/P/L/R/F/G/H) is a separate designator in the SMD PIN (e.g., 5962R0421501VXC).' },
        { label: 'Wafer Lot Acceptance (WLA — TM 5007)', detail: 'Mandatory for QML-V (and Class K die), WLA tests a wafer sample via SEM step-coverage (TM 2018), gate-oxide breakdown, glassivation integrity, and bond-pull/metallization thickness before dicing.' },
        { label: 'PIND (TM 2020) & 2-Axis X-Ray (TM 2012)', detail: 'Loose conductive solder balls, lid-seal weld splatter, or gold bond-wire clippings float freely in zero-G and short adjacent pins. QML-V & Class K enforce 100% PIND and 2-axis X-ray.' },
        { label: 'RGA Internal Moisture (TM 1018 ≤ 5,000 ppm)', detail: 'Outgassing from conductive Ag-epoxy inside sealed hybrid cavities releases H₂O and NH₃. Class K requires Residual Gas Analysis (TM 1018) on every lot to prevent bond-pad corrosion.' }
      ],
      visualGallery: [
        {
          src: './assets/qml05_v_vs_q_flow.jpg',
          tag: 'QML-V vs QML-Q',
          title: 'MIL-PRF-38535 QML-Q / 38534 Class H vs. QML-V / Class K Screening Flow',
          caption: 'Highlights the extra spaceflight gates: WLA SEM, 100% PIND, 2-axis X-ray, 240/320-hr burn-in, PDA ≤3%, and RGA.'
        },
        {
          src: './assets/qml05_hybrid_pf.jpg',
          tag: 'Cavity Pass / Fail',
          title: 'Hermetic Hybrid & IC Cavity Inspection: Class K/V Pass vs. PIND / RGA Fail',
          caption: 'Shows clean cavity & intact Au bonds vs. loose PIND particle, lid-seal leak, and Ag-epoxy bleed.'
        }
      ],
      passFailTitle: '1a-ii. QML Microcircuit & Hybrid Inspection Pass / Fail Atlas',
      passFailPlates: [
        {
          category: 'Cavity & PIND',
          clause: 'MIL-STD-883 TM 2020 / 2012',
          fabOrigin: 'Lid Seal Splatter / Wire Clip',
          src: './assets/qml05_hybrid_pf.jpg',
          title: 'Clean Cavity & Hermetic Seal vs. Loose PIND Particle & Epoxy Bleed',
          passCriteria: 'Zero PIND detections (TM 2020), clean 2-axis X-ray, fine/gross leak pass (TM 1014), RGA ≤5,000 ppm H₂O.',
          failCriteria: 'Loose conductive particle inside cavity, hermeticity leak, or conductive epoxy bleeding onto adjacent traces.'
        },
        {
          category: 'Screening Flow',
          clause: 'MIL-PRF-38535 / 38534 App C',
          fabOrigin: 'WLA / Burn-In / RHA Lot',
          src: './assets/qml05_v_vs_q_flow.jpg',
          title: 'Full QML-V / Class K Space Flow vs. Un-Screened QML-Q / Class H',
          passCriteria: 'WLA (TM 5007), 240/320-hr burn-in with PDA ≤3%, serialization, Δ-parameter drift check, and RHA code.',
          failCriteria: 'Using QML-Q (no PIND/WLA, 5% PDA) or omitting RHA designator on spaceflight flight hardware.'
        }
      ],
      comparisonTitle: '1b. MIL-PRF-38535 (QML-Q / V / Y / N) & MIL-PRF-38534 (Class H vs. K) Deltas',
      comparisonCols: ['Requirement', 'QML-Q / Class H (Mil)', 'QML-Y / Class N (Non-Hermetic)', 'QML-V / Class K (Space)', 'Mission Assurance Impact'],
      comparisonMatrix: [
        { category: 'Wafer / Element', param: 'WLA & App C Element Eval', spec27: 'Not required (Q) / Partial (H)', classB: 'QML-Y full / Class N PEM eval', classS: '100% WLA (TM 5007) & App C', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Catches metallization thinning & die defects pre-assembly.' },
        { category: 'Cavity / X-Ray', param: '100% PIND & 2-Axis X-Ray', spec27: 'Omitted in Q & H', classB: 'N/A (solid encapsulate)', classS: '100% PIND (TM 2020) + 2-Axis X-Ray', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Prevents zero-G loose-particle shorts.' },
        { category: 'Burn-In & PDA', param: 'Burn-In Hours & PDA Limit', spec27: '160 hr · PDA ≤ 5%', classB: 'QML-Y: 240 hr · Class N: 160 hr', classS: '240 hr (V) / 320 hr (K) · PDA ≤ 3%', severity: 'Test Addition', severityTone: 'test', delta: 'Tighter PDA weeds out marginal wafer lots.' },
        { category: 'Serialization', param: 'Part Serialization & Δ-Drift', spec27: 'Non-serialized (Q)', classB: 'QML-Y serialized', classS: '100% serialized + pre/post Δ-drift', severity: 'Test Addition', severityTone: 'test', delta: 'Tracks individual die drift across burn-in.' },
        { category: 'Atmosphere', param: 'RGA Moisture Limit (TM 1018)', spec27: 'Optional / Group B', classB: 'bHAST + CSAM (Class N PEM)', classS: '≤ 5,000 ppm H₂O mandatory', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Prevents internal Al-pad corrosion inside sealed lids.' },
        { category: 'Radiation', param: 'RHA Verification (TM 1019)', spec27: 'Independent PIN code', classB: 'Independent PIN code', classS: 'Must specify RHA (e.g., R=100k)', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'QML-V alone does NOT guarantee TID/SEE hardness.' }
      ],
      inspectionTitle: '1d. QML IC & Hybrid Lot-Acceptance Gates (WLA → Pre-Cap → Burn-In → QCI)',
      inspectionCols: ['Gate', 'Defect Caught', 'Mechanism', 'QML-Q / Class H', 'QML-V / Class K (Space)'],
      inspectionMatrix: [
        { phase: '1. WLA & Element Eval', feature: 'Step Coverage & Die Bonds', physicalDelta: 'Thin metal or weak pad metallurgy.', insp27: 'Omitted / partial.', insp981: 'TM 5007 SEM + TM 2011/2019 lot eval.', why: 'Qualifies wafer & passive lots before sealing.' },
        { phase: '2. Pre-Cap Visual (TM 2010)', feature: 'Wire Clearance, Bleed & Cracks', physicalDelta: 'Ag-epoxy bleed, sagging loops, passivation scratches.', insp27: 'Cond B visual.', insp981: '100% Cond A (Space) visual.', why: 'Last optical check before lid seal.' },
        { phase: '3. PIND & X-Ray', feature: 'Loose Particles & Die Voids', physicalDelta: 'Lid weld splatter or solder balls.', insp27: 'Omitted.', insp981: '100% PIND (TM 2020) + 2-axis X-ray (TM 2012).', why: 'Zero loose particles in microgravity.' },
        { phase: '4. Burn-In & RGA', feature: 'PDA >3% & Cavity Moisture', physicalDelta: 'Infant mortality & epoxy outgassing.', insp27: '160 hr, PDA ≤5%.', insp981: '240/320 hr, PDA ≤3% + TM 1018 RGA.', why: 'Certifies long-life space reliability.' }
      ],
      caseStudiesTitle: '1e. Real-World QML-Q/V & Hybrid Class H/K Assurance Scenarios',
      caseStudiesCols: ['Discipline', 'Gate / Spec', 'Initial Assumption', 'Audit / DPA Finding', 'Disposition'],
      caseStudies: [
        {
          tabLabel: 'Ex 1: QML-V Without RHA Code',
          title: 'Scenario 1: QML-V SMD Procured With "-" Instead of "R" Fails 30 krad TID',
          visual: { src: './assets/qml05_v_vs_q_flow.jpg', title: 'RHA Designator Independence in SMD PINs', caption: '5962-xxxxVXC guarantees Class S screening, NOT radiation hardness—only 5962RxxxxVXC includes RHA.' },
          baselineSummary: 'BOM called out 5962-8957201VXC assuming "V" included 100 krad(Si) radiation hardness.',
          targetSummary: 'Lot failed 30 krad(Si) ELDRS ground test because foundry lot had no RHA qualification.',
          impacts: [
            { value: 'No RHA Letter', label: 'Dash "-" = Un-Tested Rad' },
            { value: '30 krad Fail', label: 'ELDRS Gain Collapse' },
            { value: 'Costly Re-Buy', label: 'Required "R" PIN Lot' },
            { value: 'AUDIT PIN', label: 'Verify 5th Char RHA Code' }
          ],
          changes: [
            { tag: 'Procurement', subsystem: 'SMD PIN Verification', from27: '5962-8957201VXC.', to981: '5962R8957201VXC (100 krad RHA).', impact: 'Guarantees wafer-lot RHA compliance.' }
          ]
        },
        {
          tabLabel: 'Ex 2: Hybrid Class H PIND Fail',
          title: 'Scenario 2: Upscreened Class H DC-DC Hybrid Fails 100% PIND With Weld Splatter',
          visual: { src: './assets/qml05_hybrid_pf.jpg', title: 'Loose Seam-Weld Particle Inside Hybrid Cavity', caption: 'X-ray & PIND upscreening caught a 150 µm Kovar weld sphere inside a Class H converter.' },
          baselineSummary: '38534 Class H hybrid DC-DC converter upscreened for Level 2 flight via TM 2020 PIND.',
          targetSummary: '4 of 15 units failed PIND; decapsulation confirmed loose seam-weld splatter balls.',
          impacts: [
            { value: '27% PIND Fail', label: '4 of 15 Units Rejected' },
            { value: '150 µm Sphere', label: 'Conductive Lid Splatter' },
            { value: 'Zero-G Short', label: 'Bridges Input/Output Pins' },
            { value: 'BUY CLASS K', label: 'Mandatory 100% PIND + X-Ray' }
          ],
          changes: [
            { tag: 'Screening', subsystem: 'MIL-PRF-38534 Class K', from27: 'Class H (no factory PIND).', to981: 'Procure Class K or enforce 100% PIND + 2-axis X-ray.', impact: 'Eliminates loose-particle shorts.' }
          ]
        },
        {
          tabLabel: 'Ex 3: Hybrid RGA >5,000 ppm H₂O',
          title: 'Scenario 3: Sealed Hybrid Fails TM 1018 RGA at 14,200 ppm H₂O Due to Under-Cured Epoxy',
          visual: { src: './assets/qml05_hybrid_pf.jpg', title: 'Internal Moisture & Al Bond-Pad Corrosion', caption: 'Under-baked Ag-epoxy outgassed moisture after seam welding, exceeding the 5,000 ppm limit.' },
          baselineSummary: 'Custom hybrid module · Group B TM 1018 RGA sample after 160-hr burn-in.',
          targetSummary: 'RGA measured 14,200 ppm H₂O (nearly 3× the 5,000 ppm limit) + 800 ppm NH₃.',
          impacts: [
            { value: '14,200 ppm', label: '2.8× Above 5,000 ppm Limit' },
            { value: 'Al Corrosion', label: 'Bond-Pad Attack Risk' },
            { value: 'Under-Cured', label: 'Skipped Pre-Seal Vac Bake' },
            { value: 'REJECT LOT', label: 'Enforce Pre-Seal Vac Bake' }
          ],
          changes: [
            { tag: 'Process', subsystem: 'Pre-Seal Vacuum Bake', from27: 'Short air bake before lid seal.', to981: 'Extended vacuum bake + mandatory TM 1018 RGA.', impact: 'Keeps cavity H₂O <1,000 ppm.' }
          ]
        }
      ],
      keyNumbers: [
        { value: '240 hr · PDA ≤ 3%', label: 'QML-V Burn-In & Lot Reject Limit' },
        { value: '320 hr (160+160)', label: '38534 Class K Hybrid Burn-In' },
        { value: '≤ 5,000 ppm H₂O', label: 'RGA Internal Moisture Limit (TM 1018)' },
        { value: '30,000 g (Y1)', label: 'Constant Acceleration (TM 2001)' }
      ],
      families: [
        {
          title: 'QML-V / QML-Y Screening Flow & Wafer Lot Acceptance (WLA)',
          methods: [
            { label: '38535 Screening Guide', action: 'guide', value: 'prf38535' },
            { label: 'Decode 5962R0421501VXC', action: 'decode', value: '5962R0421501VXC' }
          ],
          stress: 'Wafer Lot Acceptance (TM 5007: SEM step-coverage, oxide integrity, bondability), 100% Internal Visual (TM 2010 Cond A), 10–20 cyc Temp Cycle (-65/+150 °C), 30,000 g Constant Accel, PIND (TM 2020), Serialization, 240-hr Burn-In @ 125 °C & X-Ray (TM 2012).',
          catches: 'Metallization step-coverage thinning, loose conductive cavity debris, lifted wire bonds, and infant-mortality gate-oxide shorts.',
          whenToUse: 'Mandatory for EEE-INST-002 Level 1 monolithic ICs; QML-Q parts require formal upscreening (PIND, X-ray, burn-in, DPA, RGA) plus radiation lot testing.'
        },
        {
          title: 'MIL-PRF-38534 Element Evaluation (Appendix C) & Class K Hybrids',
          methods: [
            { label: '38534 Screening Guide', action: 'guide', value: 'prf38534' },
            { label: '883 TM 2010 (Internal Vis)', action: 'method', std: 'MIL-STD-883', q: '2010' }
          ],
          stress: 'Die-level wire-bond pull (TM 2011), die shear (TM 2019), passive chip screening, 100% Pre-Cap Visual, PIND, 2-axis X-ray, and 320-hr cumulative burn-in.',
          catches: 'Weak chip-and-wire interconnects, epoxied die-attach voids (>50% voiding), and trapped epoxy outgassing inside large hybrid cavities.',
          whenToUse: 'Use Class K for all Level 1 spaceflight hybrids/DC-DC converters; verify RGA (TM 1018 ≤ 5,000 ppm H₂O) on every sealed hybrid lot.'
        },
        {
          title: 'Class N (PEMs) & Non-Hermetic QML-Y Trade-Offs',
          methods: [
            { label: '883 TM 1018 (RGA)', action: 'method', std: 'MIL-STD-883', q: '1018' },
            { label: 'MSL Cheat Sheet', action: 'cheatsheet', value: 'msl' }
          ],
          stress: 'J-STD-020 MSL moisture ingress, bHAST (130 °C/85% RH biased or 85 °C/85% RH 1,000 hr), CSAM delamination, and thermal-cycle solder fatigue on ceramic CCGAs (QML-Y).',
          catches: 'Popcorning, halide-driven Al bond-pad corrosion, Au-Al Kirkendall voiding ("purple plague"), and solder-column shear.',
          whenToUse: 'Class N PEMs require CSAM, bHAST, and strict MSL dry-pack control per EEE-INST-002; QML-Y provides space-grade ceramic flip-chip pedigree without a hermetic lid.'
        },
        {
          title: 'Group A–E QCI: HTOL, Package Integrity & RHA Verification',
          methods: [
            { label: '883 TM 1005 (Life)', action: 'method', std: 'MIL-STD-883', q: '1005' },
            { label: '883 TM 1019 (TID)', action: 'method', std: 'MIL-STD-883', q: '1019' }
          ],
          stress: 'Group A (electrical -55/+25/+125 °C), Group B (bond strength, solderability), Group C (1,000-hr HTOL TM 1005), Group D (shock, vibration, salt fog), and Group E (TID/RHA lot acceptance).',
          catches: 'Long-term wear-out mechanisms, package lead-finish flaking, and wafer-lot-to-lot TID/ELDRS drift.',
          whenToUse: 'Review Group C/D/E QCI currency and Certificate of Conformance (CoC) for every flight procurement.'
        }
      ],
      decisionRows: [
        { scenario: 'Spaceflight Level 1 monolithic IC with 100 krad(Si) RHA', cite: 'MIL-PRF-38535 QML-V with RHA "R" (e.g., 5962R...VXC)', phase: 'Spaceflight L1', pitfall: 'Omitting the RHA letter ("-") delivers an un-tested radiation lot.', action: 'decode', value: '5962R0421501VXC' },
        { scenario: 'Spaceflight hybrid DC-DC converter or multi-chip module', cite: 'MIL-PRF-38534 Class K (App C Element Eval + 320-hr burn-in + RGA)', phase: 'Spaceflight L1', pitfall: 'Ordering Class H without PIND/X-ray/320-hr burn-in upscreening.', action: 'guide', value: 'prf38534' },
        { scenario: 'High-density space FPGA/ASIC in non-hermetic ceramic CCGA', cite: 'MIL-PRF-38535 QML-Y', phase: 'Spaceflight L1', pitfall: 'Confusing QML-Y (space non-hermetic ceramic) with Class N (PEM).', action: 'guide', value: 'prf38535' },
        { scenario: 'Military / avionics hermetic IC (non-space)', cite: 'MIL-PRF-38535 QML-Q (Class B equivalent)', phase: 'High-Rel / Mil', pitfall: 'Assuming QML-Q includes PIND or Wafer Lot Acceptance.', action: 'guide', value: 'prf38535' }
      ],
      pitfalls: [
        'Assuming QML-V ("V") includes radiation hardness—RHA is an independent code (M/D/P/L/R/F/G/H) in the SMD PIN.',
        'Ordering MIL-PRF-38534 Class H hybrids for a Class 1 space mission without Element Evaluation, 100% PIND, X-ray, and RGA (≤5,000 ppm H₂O).',
        'Allowing Class N PEMs into spaceflight hardware without CSAM, bHAST, MSL control, and EEE-INST-002 PEM evaluation.',
        'Skipping Group D/E QCI verification or accepting unserialized QML-Q parts as QML-V equivalents.'
      ]
    },
    {
      id: 'prf19500-discretes',
      title: 'MIL-PRF-19500 Discretes (JAN–JANS)',
      badge: 'JAN · JANTX · JANTXV · JANS · 750 · App D/E',
      eyebrow: 'TUTORIAL 06 · MIL-PRF-19500 DISCRETE SEMICONDUCTORS',
      headline: 'JAN, JANTX, JANTXV, JANS & JANHC/JANKC screening, MIL-STD-750 flows, HTRB & RHA suffixes',
      intro: 'MIL-PRF-19500 governs discrete diodes, Zeners, BJTs, JFETs, and power MOSFETs using MIL-STD-750 test methods. Selecting the right quality tier (JAN, JANTX, JANTXV, JANS) and die tier (JANHC/JANKC) determines whether you receive sample-only lots or serialized space-qualified hardware with wafer acceptance.',
      principles: [
        { label: 'JAN → JANTX → JANTXV → JANS', detail: 'JAN = Group A/B/C sample only (zero 100% screening). JANTX = 100% Temp Cycle, 160-hr Burn-In, Seal. JANTXV = adds 100% Pre-Cap Internal Visual (TM 2072/2073). JANS = Spaceflight: serialization, Wafer Lot Acceptance (App D/E), SEM, 100% PIND, X-ray, HTRB + 240-hr Burn-In, PDA ≤ 2%.' },
        { label: 'MIL-STD-750 (Never 883)', detail: 'Discrete semiconductors use MIL-STD-750 test methods (TM 1038 Burn-In, TM 1051 Temp Cycle, TM 1071 Seal, TM 2052 PIND, TM 1019 Radiation), whereas MIL-STD-883 is for microcircuits.' },
        { label: 'RHA Discretes & SEB/SEGR', detail: 'Radiation-hardened discretes insert the RHA letter after JANS/JANTXV (e.g., JANSR2N7470 = JANS + 100 krad(Si)), and space power MOSFETs also require heavy-ion SEB/SEGR SOA derating.' }
      ],
      keyNumbers: [
        { value: '≤ 75% Vds/Vrrm', label: 'Level 1 Voltage Derating' },
        { value: '≤ 50% Power · Tj ≤ 110 °C', label: 'Level 1 Thermal/Power Limit' },
        { value: '240 hr · PDA ≤ 2%', label: 'JANS Burn-In & Reject Limit' },
        { value: '100% PIND + X-Ray', label: 'JANS Cavity Screening' }
      ],
      families: [
        {
          title: 'Screening Tier Escalation: JAN vs. JANTX vs. JANTXV vs. JANS',
          methods: [
            { label: '19500 Screening Guide', action: 'guide', value: 'prf19500' },
            { label: 'Decode JANTXV2N2222A', action: 'decode', value: 'JANTXV2N2222A' }
          ],
          stress: '100% Pre-Cap Visual (JANTXV/JANS), PIND (TM 2052) & 2-axis X-Ray (TM 2076) on JANS cavities, High-Temp Reverse Bias (HTRB) + Power Burn-In (160–240 hr), and 100% Δ-parameter drift limits.',
          catches: 'Die cracks, lifted wire bonds, loose conductive cavity solder balls, and surface-channel inversion leakage under reverse bias (HTRB).',
          whenToUse: 'Use JANS (or JANSR for radiation) for EEE-INST-002 Level 1; JANTXV is the standard military baseline (requires PIND/X-ray/SEM/burn-in upscreening for Level 1).'
        },
        {
          title: 'Die-Level Procurement: JANHC vs. JANKC for Hybrids',
          methods: [
            { label: '750 TM 2072 (Die Visual)', action: 'method', std: 'MIL-STD-750', q: '2072' },
            { label: '750 TM 1038 (Burn-In)', action: 'method', std: 'MIL-STD-750', q: '1038' }
          ],
          stress: 'Wafer lot SEM metallization step-coverage, wire-bondability/die-shear qualification, and 100% die visual inspection (JANKC adds space-level WLA & Element Eval).',
          catches: 'Probe-mark damage, glassivation cracks, metallization corrosion, and bond-pad lift on bare die.',
          whenToUse: 'Specify JANKC (not JANHC) for Class K spaceflight hybrids under MIL-PRF-38534.'
        },
        {
          title: 'Discrete Derating: Tj ≤ 110 °C, 75% Voltage & 50% Power',
          methods: [
            { label: 'Derating Calculator (Discrete)', action: 'derating', value: 'discrete' }
          ],
          stress: 'Junction temperature Tj = Tc + P_diss × Rθjc, blocking voltage (Vds/Vce/Vrrm), and Safe Operating Area (SOA) during switching/inrush.',
          catches: 'Thermal runaway, BJT secondary breakdown, and avalanche/gate-oxide breakdown in power MOSFETs.',
          whenToUse: 'EEE-INST-002 Level 1 caps Vds/Vce/Vrrm at ≤75%, power/current at ≤50%, and Tj at ≤110 °C (or ≥40 °C below Tj(max)).'
        },
        {
          title: 'Radiation in Discretes: TID, Displacement Damage & SEB/SEGR',
          methods: [
            { label: 'Decode JANSR2N7470', action: 'decode', value: 'JANSR2N7470' },
            { label: '750 TM 1019 (Radiation)', action: 'method', std: 'MIL-STD-750', q: '1019' }
          ],
          stress: 'Vth shift & Rds(on) rise (TID), BJT hFE gain collapse from proton/neutron Displacement Damage (DD), and heavy-ion Single-Event Burnout / Gate Rupture (SEB/SEGR).',
          catches: 'MOSFET failing to turn off (depletion-mode shift under TID) and catastrophic drain-source burnout from heavy ions.',
          whenToUse: 'Always check SEB/SEGR SOA curves on space power MOSFETs—even JANSR parts require voltage derating in heavy-ion environments.'
        },
        {
          title: 'Axial Diode Construction: Metallurgical Bond (-1) & Glass Seals',
          methods: [
            { label: 'Decode JANS1N4148-1', action: 'decode', value: 'JANS1N4148-1' },
            { label: '750 TM 1071 (Seal)', action: 'method', std: 'MIL-STD-750', q: '1071' }
          ],
          stress: 'Thermal cycling (-65/+175 °C) and lead-bend stress on DO-35/DO-204 glass-body axial diodes.',
          catches: 'Open-circuit C-bend spring contacts in non-"-1" diodes and cracked glass-to-metal seals.',
          whenToUse: 'Always specify the "-1" suffix (e.g. JANS1N4148-1) for true metallurgical bonding rather than mechanical pressure-contact diodes.'
        }
      ],
      decisionRows: [
        { scenario: 'Spaceflight Level 1 diode or transistor (non-rad or rad)', cite: 'JANS (e.g. JANS1N4148-1) or JANSR (e.g. JANSR2N7470)', phase: 'Spaceflight L1', pitfall: 'Using JANTXV without PIND, X-ray, SEM, and serialized burn-in upscreening.', action: 'decode', value: 'JANS1N4148-1' },
        { scenario: 'Standard military / avionics discrete (100% screened + pre-cap)', cite: 'JANTXV (e.g. JANTXV2N2222A)', phase: 'High-Rel / Mil', pitfall: 'Ordering JAN (sample-only) or JANTX (no pre-cap visual) when JANTXV is required.', action: 'decode', value: 'JANTXV2N2222A' },
        { scenario: 'Bare discrete die for Class K space hybrid', cite: 'JANKC (MIL-PRF-19500 Appendix H)', phase: 'Space Hybrid', pitfall: 'Ordering JANHC (Class H equivalent) for a Class K build.', action: 'guide', value: 'prf19500' },
        { scenario: 'Verify Level 1 voltage, power & Tj margin on a 100 V MOSFET', cite: 'Max 75 V Vds, 50% Power, Tj ≤ 110 °C', phase: 'Design / Derating', pitfall: 'Ignoring SEB/SEGR heavy-ion derating on high-voltage space MOSFETs.', action: 'derating', value: 'discrete' }
      ],
      pitfalls: [
        'Confusing JAN (no 100% screening) with JANTX/JANTXV/JANS on flight BOMs.',
        'Citing MIL-STD-883 test methods instead of MIL-STD-750 for discrete semiconductors.',
        'Omitting the "-1" metallurgical-bond suffix on axial diodes (risking pressure-contact opens under vibration/thermal cycling).',
        'Assuming a JANSR MOSFET can run at 75% Vds under heavy ions without checking its SEB/SEGR Safe Operating Area.'
      ]
    },
    {
      id: 'radiation-rha',
      title: 'Radiation Effects & RHA (TID, ELDRS & SEE)',
      badge: 'TM 1019 · ELDRS · DD · SEU/SEL/SEB',
      hasRadiationCalc: true,
      eyebrow: 'TUTORIAL 07 · RADIATION EFFECTS & RHA',
      headline: 'Understanding TID, ELDRS, Displacement Damage (DD), Single-Event Effects (SEE) & RHA codes',
      intro: 'Space and nuclear electronics face cumulative ionization (TID), low-dose-rate enhancement (ELDRS), lattice damage (DD), and transient/destructive single-ion strikes (SEE). Reading RHA codes accurately and matching test methods to technology physics is essential for mission survival.',
      principles: [
        { label: 'TID & ELDRS (TM 1019)', detail: 'Total Ionizing Dose (krad(Si)) traps oxide charge (shifting Vth and increasing leakage). Bipolar/BiCMOS linear ICs (op-amps, comparators, regulators) often suffer Enhanced Low Dose Rate Sensitivity (ELDRS)—degrading 3–10× worse at space dose rates (≤10 mrad(Si)/s) than at standard lab Co-60 rates (50–300 rad(Si)/s).' },
        { label: 'Displacement Damage (DD / NIEL)', detail: 'Protons and neutrons knock silicon atoms out of lattice sites, creating recombination centers that cut minority-carrier lifetime—severely degrading optocoupler CTR, solar cells, LEDs, and BJT hFE gain.' },
        { label: 'Single-Event Effects (SEE)', detail: 'Heavy ions/protons cause soft upsets (SEU, SET, SEFI) or destructive latchup/burnout/gate rupture (SEL, SEB, SEGR). SMD RHA codes (M/D/P/L/R/F/G/H) certify TID ONLY—SEE requires separate heavy-ion/proton test data!' }
      ],
      keyNumbers: [
        { value: '≤ 10 mrad(Si)/s', label: 'ELDRS Low-Dose-Rate (TM 1019)' },
        { value: 'R = 100 krad(Si)', label: 'Standard Space RHA Level' },
        { value: 'RDM ≥ 2×', label: 'Typical Radiation Design Margin' },
        { value: 'LET ≥ 37–75', label: 'MeV·cm²/mg SEL Immunity Target' }
      ],
      families: [
        {
          title: 'SMD / JANS RHA Designators (M, D, P, L, R, F, G, H)',
          methods: [
            { label: 'QML / RHA Cheat Sheet', action: 'cheatsheet', value: 'assurance' },
            { label: 'Decode 5962R0421501VXC', action: 'decode', value: '5962R0421501VXC' }
          ],
          stress: 'M (3 krad), D (10 krad), P (30 krad), L (50 krad), R (100 krad), F (300 krad), G (500 krad), H (1,000 krad) Co-60 irradiation.',
          catches: 'Uncharacterized wafer-lot-to-lot TID drift in commercial or non-RHA military parts.',
          whenToUse: 'Match RHA level to mission dose × Radiation Design Margin (RDM, typically 2×); verify RLAT (Radiation Lot Acceptance Testing) currency.'
        },
        {
          title: 'ELDRS in Bipolar & BiCMOS Linear ICs (TM 1019 Condition D)',
          methods: [
            { label: '883 TM 1019 (TID/ELDRS)', action: 'method', std: 'MIL-STD-883', q: '1019' },
            { label: '750 TM 1019 (Discrete TID)', action: 'method', std: 'MIL-STD-750', q: '1019' }
          ],
          stress: 'Low-dose-rate (≤10 mrad(Si)/s) vs. high-dose-rate (50–300 rad(Si)/s) Co-60 irradiation, plus worst-case biased & unbiased legs.',
          catches: 'Input bias current explosion, offset voltage drift, and functional collapse in bipolar op-amps/regulators at orbital dose rates.',
          whenToUse: 'Never accept high-dose-rate-only TID data for bipolar linear ICs unless the part is proven ELDRS-free or tested per TM 1019 Condition D.'
        },
        {
          title: 'Destructive SEE: SEL, SEB & SEGR',
          methods: [
            { label: 'Failure-Test Matcher', action: 'matcher', value: 'radiation' }
          ],
          stress: 'High-LET heavy-ion strikes in CMOS parasitic PNPN thyristors (SEL) or power MOSFET drift/gate regions (SEB/SEGR).',
          catches: 'Catastrophic latchup over-current (melting metal/bond wires), drain-source burnout, or gate-oxide rupture.',
          whenToUse: 'Verify SEL-immune LET threshold (≥37–75 MeV·cm²/mg at max Tj) or add latchup-protection current-limiting switches; derate power MOSFET Vds per SEB/SEGR SOA.'
        },
        {
          title: 'Non-Destructive SEE: SEU, SET & Optocoupler DD',
          methods: [
            { label: 'Decode JANSR2N7470', action: 'decode', value: 'JANSR2N7470' }
          ],
          stress: 'Single-Event Upsets (memory/FF bit flips), Single-Event Transients (analog/comparator glitches), and proton fluence displacement damage.',
          catches: 'Corrupted state machines/registers, spurious power-supply resets, and optocoupler CTR collapse.',
          whenToUse: 'Mitigate SEU/SET with TMR/EDAC/RC filtering and select high-CTR-margin or rad-hard optocouplers/isolators.'
        }
      ],
      decisionRows: [
        { scenario: 'Bipolar op-amp / comparator / voltage reference for orbital mission', cite: 'Verify TM 1019 Low-Dose-Rate (≤10 mrad/s) ELDRS data or ELDRS-free RHA', phase: 'Parts Selection', pitfall: 'Relying on 100 rad/s high-rate Co-60 data for bipolar linear ICs.', action: 'method', std: 'MIL-STD-883', q: '1019' },
        { scenario: 'CMOS FPGA / SRAM / Processor in LEO or GEO', cite: 'Verify BOTH RHA TID code AND Heavy-Ion SEL/SEU data', phase: 'Parts Selection', pitfall: 'Assuming an SMD "R" code guarantees SEL/SEU immunity.', action: 'cheatsheet', value: 'assurance' },
        { scenario: 'Power MOSFET in primary bus or DC-DC converter', cite: 'JANSR + Heavy-Ion SEB/SEGR SOA derating', phase: 'Design / Parts', pitfall: 'Running at 75% Vds without checking SEB/SEGR onset voltage.', action: 'decode', value: 'JANSR2N7470' },
        { scenario: 'Optocoupler / linear isolator in proton-rich orbit', cite: 'Proton Displacement Damage (DD) CTR degradation margin', phase: 'Parts Selection', pitfall: 'Testing only Co-60 TID (photons cause minimal DD compared to protons).', action: 'matcher', value: 'radiation' }
      ],
      pitfalls: [
        'Assuming SMD RHA codes (M/D/P/L/R/F/G/H) certify SEE (SEL/SEU/SEB/SEGR)—they only certify TID.',
        'Using high-dose-rate Co-60 TID results to qualify bipolar linear ICs susceptible to ELDRS.',
        'Overlooking Displacement Damage (DD) in optocouplers, phototransistors, and bipolar power transistors in proton-rich orbits.',
        'Testing SEL only at +25 °C—SEL threshold drops significantly at elevated temperature (+125 °C).'
      ]
    },
    {
      id: 'magnetics-981-27',
      title: 'Space & Military Magnetics (981 vs. 27 Level T)',
      badge: 'MIL-STD-981 · MIL-PRF-27 Level T · App. B X-Ray · Outgassing',
      eyebrow: 'TUTORIAL 08 · SPACE & MILITARY MAGNETICS DEEP DIVE',
      headline: 'MIL-STD-981 Class B/S vs. MIL-PRF-27 Level T: Exact X-Ray, Outgassing, Wire & Screening Deltas',
      intro: 'Unlike standard Level M catalog parts, MIL-PRF-27 Product Level T ALREADY mandates 100% Appendix B X-ray, 25-cycle thermal shock (with continuity monitoring), 96-hr burn-in, and 100% Group A electricals. Yet a MIL-PRF-27 Level T device STILL fails MIL-STD-981 Class S: 27 Level T lacks mandatory ASTM E595 outgassing, permits <AWG 40 wire, RMA flux, and internal splices, uses no-load burn-in, and applies more lenient structural X-ray criteria that pass voids/FOD rejected under 981.',
      principles: [
        { label: 'What MIL-PRF-27 Level T Already Has (vs. Level M)', detail: 'MIL-PRF-27 Level T includes 100% Group A electricals, 25-cycle thermal shock (TM 107 with continuity monitoring on last cycles), 96-hr high-temp burn-in, 100% Appendix B X-ray, and serialization. The gap to 981 Class S is NOT "zero screening"—it is stricter space materials, design rules, energized burn-in, and tighter X-ray/DPA reject criteria.' },
        { label: 'Why Parts Pass 27 Level T X-Ray Yet Fail 981 Class S', detail: 'MIL-PRF-27 Level T Appendix B X-ray focuses on gross structural defects (broken leads, missing welds, severe core misalignment). MIL-STD-981 Class S (App. B/C + MIL-STD-1580 3-axis) enforces zero conductive FOD, strict HV void limits (<0.5–1.5 mm / <50% spacing), ≤25% solder-joint voiding, and ≥0.25 mm wire-to-core clearance.' },
        { label: 'Design-In Mandatory Changes (Cannot Screen-Only)', detail: 'MIL-STD-981 Class S mandates ≥AWG 40 wire (vs. finer wire allowed in 27-T), zero internal splices, Type R non-activated flux only (vs. RMA), ASTM E595 (TML ≤ 1.0%, CVCM ≤ 0.10%) bobbins/tapes/potting, and compliant ferrite core buffer coatings.' },
        { label: 'Vacuum Paschen, Energized Burn-In & SLDC/DPA', detail: '981 Class S upgrades 27-T’s 96-hr (often unpowered) burn-in to 168-hr energized burn-in with Δ-limits, requires vacuum-conduction thermal modeling (≥25 °C margin), barometric/Paschen DWV + corona PD (<5 pC), and lot-by-lot SLDC + metallographic DPA cross-sectioning.' }
      ],
      keyNumbers: [
        { value: '981: 0-FOD · 27-T: Gross', label: 'Appendix B X-Ray Strictness Delta' },
        { value: '981: 168h Load · 27-T: 96h', label: 'Burn-In (Both Have 25-Cyc Shock)' },
        { value: 'TML ≤ 1% · CVCM ≤ 0.1%', label: 'ASTM E595 (981 Only, Not in 27-T)' },
        { value: 'AWG 40 Min · Type R Flux', label: '981 Class S Build vs 27-T' }
      ],
      families: [
        {
          title: 'MIL-STD-981 Class B vs. Class S & SLDC Control',
          methods: [
            { label: 'MIL-STD-981 Screening Guide', action: 'guide', value: 'std981' },
            { label: 'MIL-PRF-27 Screening Guide', action: 'guide', value: 'prf27' }
          ],
          stress: '25-cycle thermal shock (-55/+125 °C), 168-hr energized burn-in, 100% 2-axis X-ray, and Group A/B destructive lot qualification (SLDC).',
          catches: 'Cracked ferrite cores, potting delamination, solder-joint voids, and marginal winding turns.',
          whenToUse: 'Use Class S for mission-critical/non-redundant spacecraft buses; Class B is only for lower-criticality/redundant space circuits.'
        },
        {
          title: 'Wire Gauge, Internal Splices, Flux & Pure-Sn Rules',
          methods: [
            { label: '202 TM 208 (Solderability)', action: 'method', std: 'MIL-STD-202', q: '208' }
          ],
          stress: 'Thermal-cycle fatigue on ultra-fine copper, corrosive ionic flux entrapment under potting, and tin-whisker growth.',
          catches: 'Open fine-wire windings (<AWG 40), corroded joints from RMA/RA flux, and pure-Sn whisker shorts.',
          whenToUse: 'Enforce ≥AWG 40 heavy-build polyimide (Class S), zero internal splices, Type R flux only, and ≥3% Pb SnPb.'
        },
        {
          title: 'ASTM E595 Outgassing & Compliant Core Buffering',
          methods: [
            { label: '202 TM 107 (Thermal Shock)', action: 'method', std: 'MIL-STD-202', q: '107' }
          ],
          stress: 'High-vacuum outgassing condensation on optics/radiators and CTE mismatch between rigid epoxy and brittle MnZn/NiZn ferrite.',
          catches: 'TML/CVCM contamination, fractured ferrite toroids/E-cores after 25 thermal shock cycles, and inductance shifts.',
          whenToUse: 'Use NASA/ASTM E595 qualified epoxies (e.g., Stycast 2850FT / Uralane 5750) plus silicone/parylene core buffer coat.'
        },
        {
          title: 'DWV, Barometric Altitude (Paschen) & Corona PD',
          methods: [
            { label: '202 TM 301 (DWV)', action: 'method', std: 'MIL-STD-202', q: '301' },
            { label: '202 TM 105 (Barometric)', action: 'method', std: 'MIL-STD-202', q: '105' }
          ],
          stress: 'Inter-winding and winding-to-core electric fields across insulation, creepage paths, and occluded micro-voids at low pressure.',
          catches: 'Pinholes in enamel, insufficient margin-tape creepage, and partial-discharge (corona) erosion in vacuum.',
          whenToUse: 'Verify 2× V_pk + 1000 V DWV (derated ≤70% in flight), triple-insulated or Kapton/Nomex barriers, and corona PD <5 pC.'
        },
        {
          title: '100% 2-Axis X-Ray (App. B) & Pre-Cap Visual',
          methods: [
            { label: 'Pre-Cap Visual Module', action: 'guide', value: 'std981' }
          ],
          stress: 'Orthogonal 0° and 90° radiographic imaging plus 100% pre-encapsulation inspection at 10×–30× magnification.',
          catches: 'Voids bridging conductors, pinched lead-outs, solder balls/splatter, shifted cores, and metallic FOD.',
          whenToUse: 'Mandatory 100% on every MIL-STD-981 Class S flight unit before and after potting.'
        },
        {
          title: 'Thermal Vacuum Conduction & Launch Vibration',
          methods: [
            { label: 'Derating Calculator (Magnetics)', action: 'derating', value: 'magnetics' },
            { label: '202 TM 204 (Vibration)', action: 'method', std: 'MIL-STD-202', q: '204' }
          ],
          stress: 'Zero air convection in vacuum (all heat leaves via footprint/baseplate) plus 20–2,000 Hz launch random vibration.',
          catches: 'Thermal runaway above insulation class, core saturation drop at +125 °C, and sheared SMD/header leads.',
          whenToUse: 'Model conduction-only hotspot (≥25 °C margin below insulation rating) and add structural epoxy staking.'
        }
      ],
      visualGallery: [
        {
          src: './assets/mag981_flyback_cutaway.jpg',
          tag: 'Cutaway',
          title: 'Flyback Cutaway: MIL-PRF-27 (RM8) vs. MIL-STD-981 Class S (RM10)',
          caption: 'Shows core buffer coat, 2 mm Kapton margin tape, heavy-build copper, PTFE strain-relief loops, and void-free VPI.'
        },
        {
          src: './assets/mag981_lead_strain_relief.jpg',
          tag: 'Pre-Cap',
          title: 'Lead-Out Strain Relief & Terminal Wrap (Reject vs. Class S Accept)',
          caption: 'S-curve service loop, PTFE sleeving setback, ≥270° mechanical wrap, and smooth SnPb fillet vs. taut wire & splice.'
        },
        {
          src: './assets/mag981_core_buffer_coat.jpg',
          tag: 'CTE Buffer',
          title: 'Ferrite Core Buffer Coating vs. Thermal-Shock Cracking (-55/+125 °C)',
          caption: 'Compliant RTV/Uralane buffer absorbs epoxy cure/cold-soak CTE stress that cracks unbuffered MIL-PRF-27 cores.'
        },
        {
          src: './assets/mag981_xray_defects.jpg',
          tag: 'X-Ray App. B',
          title: '2-Axis Radiographic (X-Ray) Inspection Criteria (0° & 90°)',
          caption: 'Visualizes potting voids bridging windings, wire-to-core clearance violations, solder-ball FOD, and core fractures.'
        },
        {
          src: './assets/mag981_toroid_construction.jpg',
          tag: 'Toroid',
          title: 'Toroidal Buck Inductor: Open MIL-PRF-27 vs. Potted MIL-STD-981 Class S',
          caption: 'Molded DAP cup/header, Parylene/RTV core cushion, ≥30° start-finish angular gap, and anchored SnPb pins.'
        },
        {
          src: './assets/mag981_hv_creepage_barriers.jpg',
          tag: 'HV / Corona',
          title: '1,500 Vpk HV Pulse Transformer Creepage, Barriers & VPI Dielectric',
          caption: 'Slotted PTFE/DAP bobbin, 3-layer Kapton barriers, ≥3 mm margin tape, and void-free VPI against Paschen discharge.'
        }
      ],
      xrayVisual: {
        src: './assets/mag981_xray_defects.jpg',
        title: 'MIL-STD-981 Appendix B 2-Axis (0° / 90°) X-Ray Rejection Reference',
        caption: 'Every Class S flight unit undergoes 100% orthogonal 0° and 90° radiography to catch internal voids, core cracks, pinched leads, and FOD.'
      },
      inspectionVisuals: [
        {
          src: './assets/mag981_lead_strain_relief.jpg',
          title: 'Pre-Cap Visual Gate: Lead-Out Strain Relief & ≥270° Terminal Wrap',
          caption: 'Verified at 10×–30× before potting; zero internal splices, Type R flux, and smooth concave Sn63Pb37 fillets.'
        },
        {
          src: './assets/mag981_core_buffer_coat.jpg',
          title: 'Core Buffer Coat vs. 25-Cycle Thermal Shock Fracture',
          caption: 'Compliant silicone/Uralane buffer coat prevents CTE-induced ferrite leg cracks during -55 °C to +125 °C cycling.'
        }
      ],
      comparisonMatrix: [
        {
          category: 'Quality & Traceability',
          param: 'Scope & Acquisition Model',
          spec27: 'QPL / catalog performance spec (Grades 4/5/6, Classes Q–V, Levels M/C/T).',
          classB: 'Custom build-to-print space magnetics (standard space / redundant).',
          classS: 'Custom build-to-print mission-critical spaceflight magnetics (non-redundant).',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Catalog MIL-PRF-27 parts lack custom Source Control Drawing (SCD) & lot-by-lot flight traceability.'
        },
        {
          category: 'Design & Wire',
          param: 'Minimum Magnet Wire Gauge',
          spec27: 'Permits AWG 44–50+ fine wire if electrical/thermal ratings pass.',
          classB: 'Typically AWG 44 minimum (NEMA MW 1000 heavy-build insulation).',
          classS: 'AWG 40 minimum (0.079 mm) standard; finer wire requires formal MRB/customer waiver.',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Fine AWG 42–46 windings in compact MIL-PRF-27 parts must be upsized to ≥AWG 40, often forcing a larger core/bobbin.'
        },
        {
          category: 'Design & Wire',
          param: 'Wire Insulation Build & Splices',
          spec27: 'Single or heavy build allowed; internal splices permitted if insulated.',
          classB: 'Heavy-build polyimide/polyester-imide; internal splices restricted.',
          classS: 'Heavy-build (or triple) polyimide (MW 16/20); ZERO internal winding splices permitted.',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Any internal tap/repair splice in a MIL-PRF-27 winding is an automatic Class S rejection.'
        },
        {
          category: 'Design & Wire',
          param: 'Lead Strain Relief & Termination',
          spec27: 'Direct magnet-wire wrap to header pin or flying leads allowed.',
          classB: 'Controlled lead dress, stress-relief loop, and terminal wrap.',
          classS: 'Mandatory mechanical stress-relief loops, sleeving, and ≥270°–360° terminal wrap before solder.',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Prevents thermal-shock wire breakage at the rigid epoxy/header interface during 25-cycle cycling.'
        },
        {
          category: 'Materials & Outgassing',
          param: 'Outgassing (ASTM E595 / SP-R-0022A)',
          spec27: 'NOT required. Standard epoxies, tapes, and varnishes often fail vacuum outgassing.',
          classB: 'Recommended / project-tailored ASTM E595 compliance.',
          classS: '100% Mandatory: TML ≤ 1.0% and CVCM ≤ 0.10% for ALL bobbins, tapes, varnishes, adhesives, and potting.',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Forces full Bill-of-Materials substitution (e.g., DAP/G10/Ryton bobbins, Kapton tape, Stycast 2850FT / Uralane 5750).'
        },
        {
          category: 'Materials & Outgassing',
          param: 'Solder Alloy & Flux Chemistry',
          spec27: 'RMA/RA fluxes permitted if cleaned; SnPb (pure Sn banned).',
          classB: 'Type R or RMA rosin flux (with strict ionic cleanliness verification).',
          classS: 'Type R (non-activated pure rosin) flux ONLY; Sn63/Sn62 Pb-bearing solder; zero pure-Sn (<3% Pb); Au-removal on leads.',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Activated RMA/RA fluxes can wick into multi-layer windings and corrode copper over 10–15 yr missions.'
        },
        {
          category: 'Materials & Outgassing',
          param: 'Core Stress Buffering (CTE)',
          spec27: 'Direct epoxy encapsulation of ferrite cores is common.',
          classB: 'Controlled potting cure schedule to limit core stress.',
          classS: 'Mandatory compliant buffer coat (e.g., RTV silicone / Uralane / Parylene) on ferrite cores before rigid potting.',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Rigid epoxy shrinks during cure & -55 °C cold soak, cracking unbuffered ferrite cores or shifting AL/inductance >10%.'
        },
        {
          category: 'Electrical & DWV',
          param: 'Dielectric Withstanding Voltage (DWV)',
          spec27: '100% sea-level DWV (2× V_work + 1000 V or spec table) for 1–5 s (prod) / 60 s (qual).',
          classB: '100% Group A DWV (60 s qual / 5–60 s screen) + IR ≥ 1,000 MΩ.',
          classS: '100% DWV (sea level + barometric/altitude if >250 V) + IR ≥ 10,000 MΩ (often 500 VDC) + EEE-INST-002 ≤70% flight derating.',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Requires wider bobbin creepage/clearance margins, Kapton inter-winding tape, and vacuum/altitude DWV verification.'
        },
        {
          category: 'Electrical & DWV',
          param: 'Corona / Partial Discharge (PD)',
          spec27: 'Required only when winding gradient exceeds >100 V/mil or specified.',
          classB: 'Required for high-voltage windings (>300 Vpk).',
          classS: 'Mandatory PD/corona inception & extinction (>1.5× V_work, <5 pC) for HV/vacuum designs + VPI void-free potting.',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Eliminates Paschen-minimum (~327 V) glow discharge inside trapped micro-voids during ascent/vacuum.'
        },
        {
          category: 'Electrical & DWV',
          param: 'Thermal Class & Vacuum Hotspot',
          spec27: 'Classes Q (85 °C) to V (170 °C) rated in still air (convection assumed).',
          classB: 'Rated in vacuum/conduction; ≥15–20 °C margin below insulation class.',
          classS: 'Vacuum conduction thermal model mandatory; hotspot (T_base + ΔT_cu + ΔT_core) ≥25 °C below insulation rating.',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Without air convection, ΔT rises 1.5–2.2×—often forcing heavier copper or thermal-via/baseplate heat sinking.'
        },
        {
          category: 'Screening & X-Ray',
          param: 'Pre-Encapsulation Visual Inspection',
          spec27: 'In-process quality checks per vendor QMS; not 100% source-inspected.',
          classB: 'Sample / lot pre-encapsulation visual.',
          classS: '100% Pre-Encapsulation Visual (10×–30×) for winding lay, lead dress, solder wetting, tape overlap & FOD before potting.',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Requires formal hold-point before potting; defects cannot be reworked once encapsulated.'
        },
        {
          category: 'Screening & X-Ray',
          param: 'Thermal Shock (MIL-STD-202 TM 107)',
          spec27: '100% 25 cycles (-55 °C to max class temp) with continuity monitoring on last cycles (Level T).',
          classB: '10–25 cycles (tailored) on 100% or sample.',
          classS: '100% 25 cycles (-55 °C to +125 °C / rated max) + strict pre/post ΔL, ΔDCR, DWV & IR drift limits.',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Both 27 Level T and 981 Class S run 25 cycles; 981 adds compliant core buffering & tighter post-shock Δ-limits.'
        },
        {
          category: 'Screening & X-Ray',
          param: 'Burn-In Duration & Bias',
          spec27: '100% 96-hr high-temp burn-in at max rated operating temp (typically unpowered / no-load in Level T).',
          classB: 'Optional / 48–96 hr when specified.',
          classS: '100% 168-hr energized/powered burn-in at rated load & max temp with pre/post ΔL, ΔDCR, IR & PDA limits.',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Upgrades 27-T’s 96-hr thermal soak to 168-hr powered burn-in to stress turn-to-turn insulation and joints under load.'
        },
        {
          category: 'Screening & X-Ray',
          param: 'Radiographic Inspection (X-Ray)',
          spec27: '100% mandatory per MIL-PRF-27 Appendix B (3 views 90° apart or 360° RTX; structural/gross defect focus).',
          classB: 'Sample or tailored multi-axis X-ray.',
          classS: '100% 2-to-3 Axis X-Ray per MIL-STD-981 App. B/C & MIL-STD-1580 (zero FOD, strict HV void & clearance limits).',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Parts that PASS 27-T App. B X-ray (e.g., minor potting voids, tiny solder balls, tight clearances) FAIL 981 Class S.'
        },
        {
          category: 'Quality & Traceability',
          param: 'Serialization, SLDC & DPA Cross-Section',
          spec27: '100% serialized (Level T) + Group A/B periodic lot testing; no mandatory SLDC or DPA cross-section.',
          classB: 'Lot traceability + Group A/B sample testing.',
          classS: '100% serialization + Single Lot Date Code (SLDC) raw materials + mandatory Group B & metallographic DPA cross-section.',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: '981 Class S adds SLDC material lock and destructive DPA cross-sectioning on sacrificial units per lot.'
        },
        {
          category: 'Quality & Traceability',
          param: 'Mechanical Shock & Random Vibration',
          spec27: 'Qualification sample only (MIL-STD-202 TM 204/213).',
          classB: 'Group B sample verification.',
          classS: 'Lot-by-lot Group B mechanical shock + random vibration (20–2,000 Hz) + terminal strength (TM 211) on sacrificial units.',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Validates structural potting, header pin retention, and lead-exit fatigue against launch loads.'
        }
      ],
      xrayCriteria: [
        {
          defect: 'Encapsulation / Potting Voids',
          reveals: 'Dark low-density pockets between windings, around header pins, or along case walls.',
          levelT: 'App. B checks gross fill integrity; small isolated non-bridging voids away from terminals often PASS if DWV passes.',
          criterion: 'REJECT any void bridging >50% of conductor-to-conductor or winding-to-core spacing, or any void >1.5 mm (>0.5 mm in HV).',
          mitigation: 'Use Vacuum-Pressure Impregnation (VPI <1–5 Torr), pre-warm resin/assembly, and degas epoxy before pouring.'
        },
        {
          defect: 'Wire-to-Core / Wire-to-Case Clearance',
          reveals: 'Magnet wire or bare lead-out crowding the ferrite core or conductive case.',
          levelT: 'App. B verifies general winding placement & no direct short; tight clearances that pass sea-level DWV often PASS.',
          criterion: 'REJECT if insulation clearance is <0.25 mm (or violates SCD creepage/clearance) on any orthogonal view.',
          mitigation: 'Add Kapton/Nomex collar barriers, bobbin end-cheeks, and PTFE/polyimide sleeving on all flying leads.'
        },
        {
          defect: 'Pinched, Kinked, or Sharp-Bent Leads',
          reveals: 'Sharp <1× wire-diameter bends, flattened copper, or wire pinched between core halves/case lid.',
          levelT: 'Rejects severed, broken, or severely kinked leads; minor tight bends without visible strand nicking may PASS.',
          criterion: 'REJECT any pinched conductor, flattened strand, or bend radius <2× wire diameter.',
          mitigation: 'Enforce 100% pre-cap visual check of lead routing slots and generous strain-relief loops.'
        },
        {
          defect: 'Internal Solder Joint Voids & Splatter',
          reveals: 'Bright metallic spheres (solder balls) trapped in potting or hollow/starved fillets at header pins.',
          levelT: 'Checks solder/weld anchorage; isolated microscopic solder splatter immobilized in epoxy or 30–40% fillet voids may PASS.',
          criterion: 'REJECT any loose solder ball/splatter anywhere in assembly (zero tolerance), or solder joint voiding >25% of fillet area.',
          mitigation: 'Use controlled solder volume, Type R rosin flux, ultrasonic/solvent wash, and 100% pre-cap inspection.'
        },
        {
          defect: 'Cracked or Shifted Ferrite / Powder Core',
          reveals: 'Dark fracture lines across E-core legs/toroid rings, chipped gap faces, or skewed core halves.',
          levelT: 'Rejects gross broken/displaced cores; tiny cosmetic corner chips outside the magnetic path may PASS if L/Q meet spec.',
          criterion: 'REJECT ANY visible core crack, missing core chip >0.5 mm, or misaligned core gap.',
          mitigation: 'Apply compliant silicone/Uralane buffer coat before rigid potting; control epoxy cure exotherm.'
        },
        {
          defect: 'Foreign Object Debris (FOD)',
          reveals: 'High-density metallic slivers, clipped wire ends, or stray tool/clip fragments.',
          levelT: 'Rejects gross FOD bridging conductors; tiny immobilized non-bridging particles in Grade 5 potting may be overlooked.',
          criterion: 'ZERO TOLERANCE — reject any conductive FOD regardless of size, location, or potting immobilization (zero-g risk).',
          mitigation: 'Cleanroom/laminar-flow winding bench, ionized air blow-off, and pre-cap 30× microscope sign-off.'
        },
        {
          defect: 'Internal Winding Splices',
          reveals: 'Thickened solder/crimp bulges buried inside winding layers.',
          levelT: 'Permits properly insulated internal splices if mechanically sound and passing DWV/shock.',
          criterion: 'REJECT any unauthorized internal splice (zero internal splices permitted in Class S).',
          mitigation: 'Continuous single-strand magnet wire from start pin to finish pin; scrap/rewind if wire breaks.'
        },
        {
          defect: 'Header Pin & Lead-Exit Integrity',
          reveals: 'Insufficient wire wrap, bent internal terminal posts, or cracked glass-to-metal seals.',
          levelT: 'Verifies lead anchorage and intact hermetic header; <270° wrap may pass if solder fillet is intact.',
          criterion: 'REJECT <270° mechanical wrap, non-wetted solder joint, or cracked hermetic feedthrough glass.',
          mitigation: 'Use fixture-guided pin wrapping and thermal-controlled soldering irons.'
        }
      ],
      inspectionMatrix: [
        {
          phase: 'Incoming & Materials',
          feature: 'Magnetic Core Lot & AL Control',
          physicalDelta: '981 requires Single Lot Date Code (SLDC) cores with documented AL/permeability and zero chips.',
          insp27: 'Standard vendor IQC sample check; mixed core date codes allowed.',
          insp981: '100% visual core crack/chip inspection + SLDC certificate + witness sample AL test.',
          why: 'Prevents inductance drift and latent ferrite micro-fractures under 25-cycle thermal shock.'
        },
        {
          phase: 'Incoming & Materials',
          feature: 'Magnet Wire & Enamel Continuity',
          physicalDelta: 'Class S enforces ≥AWG 40 heavy-build polyimide (MW 16-C); 27 allows <AWG 40 single-build.',
          insp27: 'Vendor CoC only.',
          insp981: 'Incoming spool verification: wire gauge micrometer, heavy-build film check, high-voltage pinhole continuity.',
          why: 'Eliminates turn-to-turn enamel pinholes and fine-wire thermal-fatigue opens.'
        },
        {
          phase: 'Incoming & Materials',
          feature: 'Bobbin, Tape, Sleeving & Epoxy Outgassing',
          physicalDelta: '100% NASA/ASTM E595 (TML ≤ 1.0%, CVCM ≤ 0.10%) certified polymers; zero PVC/standard acrylic.',
          insp27: 'No outgassing cert required.',
          insp981: 'Lot-traceable ASTM E595 test reports + shelf-life & mix-ratio verification for every polymer.',
          why: 'Prevents vacuum outgassing condensation on optics, solar cells, and thermal radiators.'
        },
        {
          phase: 'Physical Winding & Lead-Out',
          feature: 'Winding Lay, Margin Tape & Zero Splices',
          physicalDelta: '981 mandates continuous single-strand windings (zero internal splices) and controlled margin-tape overlap.',
          insp27: 'In-process operator check; insulated internal splices permitted.',
          insp981: 'In-process microscope check confirming zero splices, uniform layer tension, and ≥2 mm margin creepage.',
          why: 'Eliminates buried splice bulk, turn-to-core edge shorts, and winding abrasion.'
        },
        {
          phase: 'Physical Winding & Lead-Out',
          feature: 'Lead-Out Strain Relief & Terminal Wrap',
          physicalDelta: '981 requires PTFE/polyimide sleeving, service/strain-relief loops, and ≥270°–360° terminal wrap.',
          insp27: 'Direct wire-to-pin wrap or flying leads without mandatory service loop.',
          insp981: '100% visual inspection of stress-relief loop geometry, sleeving setback, and wrap turns before solder.',
          why: 'Prevents copper wire shear at the rigid epoxy/pin boundary during -55/+125 °C cycling.'
        },
        {
          phase: 'Physical Winding & Lead-Out',
          feature: 'Flux Chemistry, SnPb & Gold Removal',
          physicalDelta: 'Type R non-activated rosin flux ONLY; Sn63/Sn62 solder; mandatory Au-removal on gold pins.',
          insp27: 'RMA/RA flux allowed if washed; Au-removal not always enforced.',
          insp981: 'Process audit of Type R flux, ionic cleanliness check, and 100% pre-tinning Au-removal verification.',
          why: 'Prevents corrosive flux entrapment inside windings and brittle AuSn4 intermetallic joints.'
        },
        {
          phase: 'Pre-Cap & Encapsulation',
          feature: 'Mandatory Pre-Encapsulation (Pre-Cap) Visual',
          physicalDelta: 'Formal build hold-point before potting/sealing; all internal geometry permanently visible.',
          insp27: 'No customer/source pre-cap hold-point; internal defects hidden once potted.',
          insp981: '100% 10×–30× Pre-Cap Visual inspection (often source-witnessed) with serialized sign-off.',
          why: 'Catches FOD, nicked wire, cold solder joints, and misaligned barriers before irreversible potting.'
        },
        {
          phase: 'Pre-Cap & Encapsulation',
          feature: 'Core Buffer Coating & VPI Potting',
          physicalDelta: 'Compliant RTV/Uralane buffer coat on ferrite cores + Vacuum-Pressure Impregnation (VPI).',
          insp27: 'Direct rigid epoxy pour or atmospheric dip varnish.',
          insp981: 'Witness check of buffer thickness/cure + VPI vacuum log (<5 Torr) + hardness/cure coupon.',
          why: 'Prevents CTE core cracking and eliminates trapped air voids that cause corona in vacuum.'
        },
        {
          phase: 'Pre-Cap & Encapsulation',
          feature: 'Hermetic Seal (Grade 4) vs. Potted (Grade 5)',
          physicalDelta: 'Grade 4 uses welded/soldered metal can + glass-to-metal feedthroughs; Grade 5 uses E595 epoxy.',
          insp27: 'MIL-STD-202 TM 112 gross/fine leak on Grade 4 sample or 100% per level.',
          insp981: '100% Fine & Gross Leak (TM 112) on Grade 4 + internal 981 cleanliness/pre-cap before lid weld.',
          why: 'Ensures zero trapped moisture/corrosive gas or solder splatter inside hermetic metal cans.'
        },
        {
          phase: 'Post-Screen & DPA',
          feature: '2-Axis / 3-Axis Radiographic (X-Ray) Inspection',
          physicalDelta: 'Both 27-T and 981 require 100% X-ray, but 981 enforces zero-FOD, <0.25 mm clearance, and strict void limits.',
          insp27: '100% MIL-PRF-27 App. B (3 views 90° or 360° RTX); structural integrity focus (more lenient on tiny voids/splices).',
          insp981: '100% MIL-STD-981 App. B/C (2–3 axes per MIL-STD-1580), zero FOD, zero splices, ≤25% solder voiding.',
          why: 'Parts passing 27-T App. B X-ray frequently fail 981 Class S rejection criteria for voids, clearance, or FOD.'
        },
        {
          phase: 'Post-Screen & DPA',
          feature: 'Serialization, Marking & External Visual',
          physicalDelta: 'Unique unit serial numbers + solvent-resistant (IPA/perfluoro) marking.',
          insp27: '100% serialized (Level T) with Group A external visual.',
          insp981: '100% serialized + 10× external visual + marking permanence test + SLDC raw-material link.',
          why: 'Maintains full serialized Δ-data and SLDC raw-material traceability across burn-in and flight.'
        },
        {
          phase: 'Post-Screen & DPA',
          feature: 'Destructive Physical Analysis (DPA) & Group B',
          physicalDelta: 'Sacrificial units cross-sectioned and stressed to destruction on every build lot.',
          insp27: 'Periodic 60-month QPL retention; no lot-by-lot DPA.',
          insp981: 'Mandatory lot Group B (1,000-hr life, vibe, shock, moisture) + metallographic DPA cross-section.',
          why: 'Proves internal void-free potting, solder fillet integrity, and wire-to-core spacing on the lot.'
        }
      ],
      caseStudies: [
        {
          tabLabel: 'Ex 1: 28V→5V 15W Flyback (RM8→RM10)',
          title: 'Example 1: Converting a MIL-PRF-27 Level T 28V→5V 15W Flyback Transformer to MIL-STD-981 Class S',
          visual: {
            src: './assets/mag981_flyback_cutaway.jpg',
            title: 'Physical Cutaway: RM8 MIL-PRF-27 Level T vs. RM10 MIL-STD-981 Class S Redesign',
            caption: 'Highlights the physical core growth (+18% volume), RTV buffer coat, 2 mm Kapton margin tape, and PTFE strain-relief loops.'
          },
          baselineSummary: 'MIL-PRF-27 Grade 5, Class R (105 °C), Level T · 100 kHz, 15 W · RM8 MnZn Ferrite · AWG 42 Aux / AWG 32 Pri · Standard Epoxy & RMA Flux · Has 25-Cycle Shock, 96-hr No-Load Burn-In & App. B X-Ray.',
          targetSummary: 'MIL-STD-981 Class S · Custom SCD + SLDC · RM10 MnZn Ferrite (+18% footprint) · ≥AWG 40 Heavy Polyimide · Type R Flux + Sn63Pb37 · RTV Core Buffer + Stycast 2850FT · 25-Cycle Shock, 168-hr Burn-In, 100% 2-Axis X-Ray.',
          impacts: [
            { value: '+18% Vol / +25% Mass', label: 'Core & Creepage Growth (RM8 → RM10)' },
            { value: '6× – 12× Unit Cost', label: 'Plus $15k–$35k NRE & Qual Lot' },
            { value: '16 – 24 Weeks', label: 'Typical Lead Time (vs 4–8 wk 27)' },
            { value: '4 – 6 Attrition Units', label: 'Sacrificial Group B / DPA / E595' }
          ],
          changes: [
            {
              tag: 'Physical',
              subsystem: 'Aux & Feedback Wire Gauge',
              from27: 'AWG 42 single-build polyurethane-nylon (Sodereze) magnet wire.',
              to981: 'Upsized to AWG 40 heavy-build polyimide (MW 16-C, 240 °C rated).',
              impact: 'Meets MIL-STD-981 Class S AWG 40 minimum; prevents thermal-shock open circuits and boosts insulation margin.'
            },
            {
              tag: 'Materials',
              subsystem: 'Bobbin, Tape & Potting (Outgassing)',
              from27: 'Standard phenolic bobbin, acrylic-adhesive polyester tape, commercial unfilled epoxy.',
              to981: 'Glass-filled DAP/Ryton bobbin, Kapton tape (E595-qualified), Stycast 2850FT + Cat 24LV (TML <0.4%, CVCM <0.02%).',
              impact: 'Passes ASTM E595 outgassing; eliminates condensable contamination on spacecraft optics and thermal radiators.'
            },
            {
              tag: 'Physical',
              subsystem: 'Ferrite Core Buffering & Size',
              from27: 'Bare RM8 core glued with cyanoacrylate and potted directly in rigid epoxy.',
              to981: 'RM10 core (+18% volume for AWG 40 + margin tape) coated with compliant RTV silicone buffer prior to VPI.',
              impact: 'Absorbs CTE mismatch across 25 thermal shock cycles (-55/+125 °C) so ferrite does not crack or shift inductance.'
            },
            {
              tag: 'Materials',
              subsystem: 'Solder & Flux Process',
              from27: 'RMA activated rosin flux; dip-tinning directly over factory wire-wrap.',
              to981: 'Type R non-activated pure rosin flux only; Sn63Pb37 solder; mandatory Au-removal on any gold-plated header pins.',
              impact: 'Eliminates corrosive ionic residues inside windings and prevents brittle AuSn4 intermetallic embrittlement.'
            },
            {
              tag: 'Inspection',
              subsystem: 'Pre-Encapsulation (Pre-Cap) Visual',
              from27: 'Standard in-process operator check; no formal hold-point.',
              to981: '100% 10×–30× Pre-Cap Visual inspection (zero splices, ≥270° wrap, strain-relief loops, zero FOD) before potting.',
              impact: 'Catches internal winding/solder defects before irreversible epoxy encapsulation.'
            },
            {
              tag: 'Testing',
              subsystem: 'DWV, Creepage & Corona',
              from27: '1,000 Vrms DWV for 1 s; no margin tape; standard dip varnish.',
              to981: '2 mm bobbin margin tape + 2 layers Kapton barrier; 1,500 Vrms DWV (60 s) + 750 Vpk Corona PD (<5 pC) + VPI.',
              impact: 'Eliminates micro-voids and ensures corona-free operation through ascent pressure and high-vacuum.'
            },
            {
              tag: 'Physical',
              subsystem: 'Vacuum Thermal Redesign',
              from27: '105 °C Class R; relies on still-air convection (ΔT ≈ 22 °C at 70 °C ambient).',
              to981: 'Conduction-only thermal model; RM10 copper-filled footprint + thermal pad; hotspot ≤ 115 °C (≥25 °C margin).',
              impact: 'Prevents thermal runaway in vacuum where convection drops to zero.'
            },
            {
              tag: 'Testing',
              subsystem: 'Thermal Shock Screening',
              from27: '100% 25 cycles (-55 °C to +105 °C) with continuity monitoring (Level T).',
              to981: '100% 25 cycles (-55 °C to +125 °C) with compliant core buffer + strict pre/post ΔL (≤2%) & DWV re-test.',
              impact: '27-T already runs 25 cycles, but 981 adds core buffering and tight Δ-drift limits.'
            },
            {
              tag: 'Testing',
              subsystem: 'Burn-In Duration & Bias',
              from27: '100% 96-hr high-temp burn-in at +105 °C (no-load thermal soak in Level T).',
              to981: '100% 168-hr energized burn-in at +125 °C / rated ripple current with Group A pre/post Δ-parameter limits.',
              impact: 'Upgrades 27-T’s 96-hr soak to 168-hr powered burn-in under full electrical stress.'
            },
            {
              tag: 'Inspection',
              subsystem: 'Radiographic (X-Ray) Criteria Delta',
              from27: '100% App. B X-ray (passes minor non-bridging voids, tiny solder splatter, or <0.25 mm spacing).',
              to981: '100% 2–3 axis X-ray (App. B/C + MIL-STD-1580): ZERO FOD/solder balls, ≥0.25 mm clearance, strict void limits.',
              impact: 'Units that pass 27-T App. B structural X-ray often reject under 981 Class S FOD/void rules.'
            },
            {
              tag: 'Inspection',
              subsystem: 'Lot Qual (SLDC / Group B / DPA)',
              from27: 'Catalog lot code; no destructive lot testing.',
              to981: 'SLDC material traceability + 4–6 sacrificial units for Group B (1,000-hr life, vibe, shock, moisture) + DPA cross-section.',
              impact: 'Provides full EEE-INST-002 Level 1 objective quality evidence for PDR/CDR/MRB sign-off.'
            }
          ]
        },
        {
          tabLabel: 'Ex 2: 100 µH / 4A Toroid Buck Inductor',
          title: 'Example 2: Converting a MIL-PRF-27 Level T 100 µH / 4 A Toroidal Buck Inductor to MIL-STD-981 Class S',
          visual: {
            src: './assets/mag981_toroid_construction.jpg',
            title: 'Physical Construction: Open Flying-Lead Toroid (27-T) vs. Molded DAP Cup MIL-STD-981 Class S',
            caption: 'Highlights the 30° start-to-finish angular gap, Parylene/RTV core cushion, VPI potting, and anchored SnPb header pins.'
          },
          baselineSummary: 'MIL-PRF-27 Grade 5/6 Open/Conformal MPP Toroid, Level T · AWG 20 Magnet Wire · Flying Leads · Unbuffered Core · Has 25-Cycle Shock, 96-hr Burn-In & App. B X-Ray.',
          targetSummary: 'MIL-STD-981 Class S · Molded DAP Cup + Header (or Potted SMD Base) · Parylene/RTV Core Cushion · 30° Start-Finish Gap · Type R Flux · VPI Stycast 2850FT · 25-Cycle Shock, 168-hr Burn-In, 2-Axis X-Ray.',
          impacts: [
            { value: '+22% Mass / +15% Foot', label: 'Added Molded DAP Cup & Header' },
            { value: '5× – 9× Unit Cost', label: 'Custom Tooling + 2-Axis X-Ray' },
            { value: '14 – 20 Weeks', label: 'SLDC MPP Core + Group B Lot' },
            { value: '4 Attrition Units', label: 'Vibe / Shock / Life / DPA' }
          ],
          changes: [
            {
              tag: 'Physical',
              subsystem: 'Open Flying-Lead vs. Molded Header',
              from27: 'Conformal-coated open toroid with bare self-leads exiting directly to PCB holes.',
              to981: 'Encapsulated inside a glass-filled DAP/Ryton cup with rigidly anchored Sn63Pb37 solder terminals and internal strain-relief.',
              impact: 'Prevents lead-exit copper fatigue under 20–2,000 Hz launch random vibration.'
            },
            {
              tag: 'Physical',
              subsystem: 'Start-to-Finish Winding Separation',
              from27: 'Winding turns touch or overlap at the 360° closure point; thin polyester tape wrap.',
              to981: 'Mandatory ≥30° angular gap (or Kapton barrier) between start and finish turns + uniform single-layer bank lay.',
              impact: 'Eliminates turn-to-turn high-dV/dt breakdown across the full inductor voltage at the closure gap.'
            },
            {
              tag: 'Materials',
              subsystem: 'Toroid Core Cushioning & Epoxy',
              from27: 'Standard polyurethane conformal coat or rigid unfilled epoxy.',
              to981: 'Parylene C or silicone buffer wrap + ASTM E595 VPI Stycast 2850FT potting (TML ≤ 1%, CVCM ≤ 0.1%).',
              impact: 'Prevents sharp toroid edges from cutting enamel and stops epoxy shrinkage from shifting MPP permeability.'
            },
            {
              tag: 'Physical',
              subsystem: 'Vacuum Conduction ΔT & Core Loss',
              from27: 'Rated for 4 A DC + 1 A ripple in free-air convection (ΔT ≈ 28 °C).',
              to981: 'Conduction-only baseplate thermal path; verified hotspot ≤ 125 °C (≥30 °C below 155 °C/240 °C wire) at 85 °C PCB.',
              impact: 'Prevents thermal runaway in vacuum where free-air cooling disappears.'
            },
            {
              tag: 'Materials',
              subsystem: 'Flux & Terminal Soldering',
              from27: 'RMA flux dip-tinning on heavy AWG 20 leads.',
              to981: 'Type R non-activated rosin flux + Sn63Pb37 solder + 100% ionic cleanliness / pre-cap inspection.',
              impact: 'Eliminates flux-acid residue trapped under the toroid cup.'
            },
            {
              tag: 'Inspection',
              subsystem: 'Pre-Cap Visual (360° Toroid)',
              from27: 'None (operator self-check).',
              to981: '100% 10×–30× Pre-Cap inspection verifying start/finish angular gap, zero enamel nicks on inner ID, and ≥270° pin wrap.',
              impact: 'Inner-diameter (ID) enamel scrapes during shuttle winding are caught before potting.'
            },
            {
              tag: 'Testing',
              subsystem: 'DC Bias Saturation & Inductance Δ',
              from27: 'Nominal L at 0 A DC, 25 °C.',
              to981: '100% L at 0 A and rated DC bias (4 A) across -55 °C to +125 °C, plus post-shock ΔL ≤ ±2%.',
              impact: 'Guarantees buck regulator loop stability and zero core saturation at hot flight extremes.'
            },
            {
              tag: 'Testing',
              subsystem: '25-Cycle Shock & 96h→168h Burn-In',
              from27: '25 cycles + 96-hr unpowered soak (Level T).',
              to981: '100% 25 cycles (-55/+125 °C) + 100% 168-hr energized burn-in at 4 A DC + AC ripple with ΔL/ΔDCR limits.',
              impact: 'Energized 168-hr burn-in stresses enamel hotspots and terminal joints under actual DC+AC load.'
            },
            {
              tag: 'Inspection',
              subsystem: 'X-Ray Criteria Through High-Density Core',
              from27: '100% App. B X-ray (structural check; minor voids or tiny solder particles may pass).',
              to981: '100% 0°/90° X-ray tuned for dense MPP core with zero-FOD, zero-splice, and strict center-window void limits.',
              impact: 'Catches trapped window voids and FOD that 27-T App. B structural screening does not reject.'
            },
            {
              tag: 'Testing',
              subsystem: 'Group B Random Vibe & Mechanical Shock',
              from27: 'Periodic QPL sample only.',
              to981: 'Lot-by-lot Group B launch random vibe + mechanical shock + terminal pull (TM 211) on sacrificial units.',
              impact: 'Validates heavy toroid potting retention and header pin strength for launch loads.'
            }
          ]
        },
        {
          tabLabel: 'Ex 3: 1,500 Vpk HV Gate-Drive / Pulse Xfmr',
          title: 'Example 3: Converting a MIL-PRF-27 Level T 1,500 Vpk HV Pulse Transformer to MIL-STD-981 Class S',
          visual: {
            src: './assets/mag981_hv_creepage_barriers.jpg',
            title: 'HV Cross-Section: Slotted PTFE/DAP Bobbin, 3-Layer Kapton Barriers & VPI',
            caption: 'Highlights ≥3 mm creepage margin, multi-layer inter-winding insulation, and void-free VPI preventing Paschen corona.'
          },
          baselineSummary: 'MIL-PRF-27 Grade 4 Hermetic / Grade 5 Epoxy, Level T · 1,500 Vpk · Sea-Level DWV Only · Has 25-Cycle Shock, 96-hr Burn-In & App. B X-Ray (lenient void/FOD limits).',
          targetSummary: 'MIL-STD-981 Class S · Custom Slotted PTFE/DAP Bobbin · Triple-Insulated / Kapton Margin Barriers · Barometric Paschen DWV (TM 105) · Corona PD <5 pC · VPI + 100% 2-Axis X-Ray HV Void Screen.',
          impacts: [
            { value: '+35% Creepage Vol', label: 'Expanded HV Margin & Barriers' },
            { value: '8× – 15× Unit Cost', label: 'HV PD / Barometric + VPI + X-Ray' },
            { value: '18 – 26 Weeks', label: 'HV Qual + Group B + E595' },
            { value: '5 – 6 Attrition Units', label: 'HV Life / Barometric / DPA' }
          ],
          changes: [
            {
              tag: 'Physical',
              subsystem: 'Inter-Winding Creepage & Barriers',
              from27: 'Single layer polyester tape; 0.5 mm bobbin margin; standard enamel magnet wire.',
              to981: '3-layer Kapton/Nomex inter-winding barriers + ≥3 mm creepage margin tape + slotted HV bobbin + triple-insulated/heavy polyimide.',
              impact: 'Prevents surface tracking and turn-to-turn breakdown under 1,500 Vpk + 3,000 Vrms DWV.'
            },
            {
              tag: 'Materials',
              subsystem: 'Void-Free VPI Dielectric & Outgassing',
              from27: 'Atmospheric epoxy pour or mineral-oil/varnish fill.',
              to981: 'Multi-stage Vacuum-Pressure Impregnation (VPI <1 Torr) using ASTM E595 low-viscosity epoxy (TML ≤ 1%, CVCM ≤ 0.1%).',
              impact: 'Eliminates air pockets where Paschen minimum (~327 V) triggers destructive partial discharge.'
            },
            {
              tag: 'Physical',
              subsystem: 'Hermetic Seal (Grade 4) vs. Potted',
              from27: 'Metal can with standard glass-to-metal feedthroughs; sample leak check.',
              to981: 'If Grade 4: 100% Fine & Gross Helium Leak (TM 112) + dry N2/He backfill + internal HV creepage spacers; else Grade 5 VPI.',
              impact: 'Prevents moisture ingress or slow leak into Paschen-critical pressure range (1–50 Torr).'
            },
            {
              tag: 'Inspection',
              subsystem: 'HV Pre-Cap Visual & Pin Clearance',
              from27: 'Standard factory inspection.',
              to981: '100% 30× Pre-Cap inspection of HV barrier tape overlap, zero sharp solder points (corona needles), and ≥1.5 mm pin-to-case clearance.',
              impact: 'Sharp solder spikes concentrate electric field and initiate corona at <50% of rated voltage.'
            },
            {
              tag: 'Testing',
              subsystem: 'Barometric / Altitude DWV (TM 105)',
              from27: 'Sea-level 760 Torr DWV only.',
              to981: 'MIL-STD-202 TM 105 Barometric DWV across ascent pressure sweep (760 → 1 Torr) + high-vacuum dwell.',
              impact: 'Verifies no flashover or glow discharge during launch depressurization through the Paschen minimum.'
            },
            {
              tag: 'Testing',
              subsystem: 'Partial Discharge (Corona) Extinction',
              from27: 'Omitted or tested only if gradient >100 V/mil.',
              to981: '100% Partial Discharge Inception & Extinction test: PD <5 pC at 1.5× peak working voltage (2,250 Vpk).',
              impact: 'Catches microscopic voids that slowly erode enamel insulation over years of high-frequency switching.'
            },
            {
              tag: 'Testing',
              subsystem: 'Inter-Winding Capacitance & CMRR',
              from27: 'Basic turns ratio & DCR.',
              to981: '100% C_ww (inter-winding capacitance), leakage inductance, and high-dV/dt pulse-shape verification.',
              impact: 'Ensures added Kapton barriers do not degrade gate-drive rise time or common-mode transient immunity.'
            },
            {
              tag: 'Testing',
              subsystem: '25-Cycle Shock + 96h→168h HV Burn-In',
              from27: '25 cycles + 96-hr unpowered soak (Level T).',
              to981: '100% 25 cycles (-55/+125 °C) + 168-hr energized HV burn-in followed by repeat DWV, IR (≥10 GΩ), and PD.',
              impact: 'Verifies thermal cycling did not delaminate HV epoxy-to-bobbin interfaces under HV bias.'
            },
            {
              tag: 'Inspection',
              subsystem: 'X-Ray HV Void & Clearance Criterion',
              from27: '100% App. B X-ray (non-bridging <1.5 mm voids or minor clearance variations may pass).',
              to981: '100% 0°/90° X-ray with strict HV zone rejection: zero voids >0.5 mm between primary and secondary + zero FOD.',
              impact: 'Eliminates Paschen-discharge micro-voids between HV primary and LV secondary that 27-T allows.'
            },
            {
              tag: 'Inspection',
              subsystem: 'HV DPA Cross-Section & Group B',
              from27: 'No lot DPA.',
              to981: 'Metallographic DPA cross-sectioning directly through the HV inter-winding barrier + Group B moisture/life.',
              impact: 'Proves barrier thickness, VPI penetration, and zero micro-voids at the lot level.'
            }
          ]
        }
      ],
      caseStudy: {
        title: 'Case Study: Converting a MIL-PRF-27 Level T 28V→5V 15W Flyback Transformer to MIL-STD-981 Class S',
        baselineSummary: 'MIL-PRF-27 Grade 5, Class R (105 °C), Level T · 100 kHz, 15 W · RM8 MnZn Ferrite · AWG 42 Aux / AWG 32 Pri · Standard Epoxy & RMA Flux · Has 25-Cycle Shock, 96-hr Burn-In & App. B X-Ray.',
        targetSummary: 'MIL-STD-981 Class S · Custom SCD + SLDC · RM10 MnZn Ferrite (+18% footprint) · ≥AWG 40 Heavy Polyimide · Type R Flux + Sn63Pb37 · RTV Core Buffer + Stycast 2850FT · 25-Cycle Shock, 168-hr Burn-In, 100% 2-Axis X-Ray.',
        impacts: [
          { value: '+18% Vol / +25% Mass', label: 'Core & Creepage Growth (RM8 → RM10)' },
          { value: '6× – 12× Unit Cost', label: 'Plus $15k–$35k NRE & Qual Lot' },
          { value: '16 – 24 Weeks', label: 'Typical Lead Time (vs 4–8 wk COTS/27)' },
          { value: '4 – 6 Attrition Units', label: 'Sacrificial Group B / DPA / E595' }
        ],
        changes: [
          {
            tag: 'Physical',
            subsystem: 'Aux & Feedback Wire Gauge',
            from27: 'AWG 42 single-build polyurethane-nylon (Sodereze) magnet wire.',
            to981: 'Upsized to AWG 40 heavy-build polyimide (MW 16-C, 240 °C rated).',
            impact: 'Meets MIL-STD-981 Class S AWG 40 minimum; prevents thermal-shock open circuits and boosts insulation margin.'
          },
          {
            tag: 'Materials',
            subsystem: 'Bobbin, Tape & Potting (Outgassing)',
            from27: 'Standard phenolic bobbin, acrylic-adhesive polyester tape, commercial unfilled epoxy.',
            to981: 'Glass-filled DAP/Ryton bobbin, Kapton tape (silicone/acrylic E595-qualified), Stycast 2850FT + Cat 24LV (TML <0.4%, CVCM <0.02%).',
            impact: 'Passes ASTM E595 outgassing; eliminates condensable contamination on spacecraft optics and thermal radiators.'
          },
          {
            tag: 'Physical',
            subsystem: 'Ferrite Core Buffering',
            from27: 'Bare RM8 core glued with cyanoacrylate and potted directly in rigid epoxy.',
            to981: 'RM10 core coated with compliant RTV silicone buffer (CV-2500 / DC 93-500) prior to VPI epoxy encapsulation.',
            impact: 'Absorbs CTE mismatch across 25 thermal shock cycles (-55/+125 °C) so ferrite does not crack or shift inductance.'
          },
          {
            tag: 'Materials',
            subsystem: 'Solder & Flux Process',
            from27: 'RMA activated rosin flux; dip-tinning directly over factory wire-wrap.',
            to981: 'Type R non-activated pure rosin flux only; Sn63Pb37 solder; mandatory Au-removal on any gold-plated header pins.',
            impact: 'Eliminates corrosive ionic residues inside windings and prevents brittle AuSn4 intermetallic embrittlement.'
          },
          {
            tag: 'Testing',
            subsystem: 'DWV, Creepage & Corona',
            from27: '1,000 Vrms DWV for 1 s; no margin tape; standard dip varnish.',
            to981: '2 mm bobbin margin tape + 2 layers Kapton inter-winding barrier; 1,500 Vrms DWV (60 s) + 750 Vpk Corona PD (<5 pC) + VPI.',
            impact: 'Eliminates micro-voids and ensures corona-free operation through ascent pressure and high-vacuum.'
          },
          {
            tag: 'Physical',
            subsystem: 'Vacuum Thermal Redesign',
            from27: '105 °C Class R; relies on still-air convection (ΔT ≈ 22 °C at 70 °C ambient).',
            to981: 'Conduction-only thermal model; RM10 copper-filled footprint + thermal pad; hotspot ≤ 115 °C (≥25 °C below 155–240 °C insulation).',
            impact: 'Prevents thermal runaway in vacuum where convection drops to zero.'
          },
          {
            tag: 'Testing',
            subsystem: 'Thermal Shock Screening',
            from27: '5 cycles (-55 °C to +105 °C) on qual sample only.',
            to981: '100% 25 cycles (-55 °C to +125 °C) per MIL-STD-202 TM 107 with pre/post ΔL (≤2%) and DWV re-test.',
            impact: 'Exposes early core micro-fractures, potting cracks, and weak terminal solder joints.'
          },
          {
            tag: 'Testing',
            subsystem: 'Energized Burn-In',
            from27: 'None (0 hr).',
            to981: '100% 168-hr energized burn-in at +125 °C / rated ripple current with Group A pre/post Δ-parameter limits.',
            impact: 'Eliminates infant-mortality winding shorts and stabilizes core permeability before flight delivery.'
          },
          {
            tag: 'Inspection',
            subsystem: 'Radiographic (X-Ray) Inspection',
            from27: 'None.',
            to981: '100% 2-axis orthogonal X-ray (0° and 90°) per MIL-STD-981 Appendix B with film/digital archive per serial number.',
            impact: 'Verifies zero voids bridging windings, ≥0.25 mm wire-to-core clearance, and zero solder balls/FOD.'
          },
          {
            tag: 'Inspection',
            subsystem: 'Lot Qual (SLDC / Group B / DPA)',
            from27: 'Catalog lot code; no destructive lot testing.',
            to981: 'SLDC material traceability + 4–6 sacrificial units for Group B (1,000-hr life, vibe, shock, moisture, TM 211) + cross-section DPA.',
            impact: 'Provides full EEE-INST-002 Level 1 objective quality evidence for PDR/CDR/MRB sign-off.'
          }
        ]
      },
      decisionRows: [
        { scenario: 'Custom flyback/forward transformer for Level 1 spacecraft', cite: 'MIL-STD-981 Class S (with SLDC, E595, 25-cyc, 168h BI, X-ray)', phase: 'Spaceflight L1', pitfall: 'Procuring MIL-PRF-27 catalog parts without wire/outgassing redesign & screening.', action: 'guide', value: 'std981' },
        { scenario: 'Military ground/airborne inductor (non-space)', cite: 'MIL-PRF-27 Grade 4/5, Level C or T', phase: 'High-Rel / Mil', pitfall: 'Verify encapsulation grade (4/5 = encapsulated, 6 = open) matches humidity/altitude.', action: 'guide', value: 'prf27' },
        { scenario: 'Evaluate converting a MIL-PRF-27 part to Class S', cite: 'Audit AWG ≥40, E595, Type R flux, Core Buffer, DWV/PD, X-ray', phase: 'PMP / Upscreen', pitfall: 'Assuming "screen-only" upscreening works when internal materials fail E595 or 25-cyc shock.', action: 'guide', value: 'std981' },
        { scenario: 'Verify potting/bobbin/tape vacuum outgassing', cite: 'ASTM E595 (TML ≤ 1.0%, CVCM ≤ 0.10%)', phase: 'Materials / PMP', pitfall: 'Overlooking tape adhesives, marking inks, or wire-tie lacing cord inside the case.', action: 'guide', value: 'std981' },
        { scenario: 'Check hotspot & working-voltage derating on magnetics', cite: '≤70% V, ≥25 °C below insulation class', phase: 'Design / Derating', pitfall: 'Forgetting to add copper I²R + core loss rise in vacuum (no convection).', action: 'derating', value: 'magnetics' },
        { scenario: 'High-voltage (>250 V) transformer corona / Paschen check', cite: 'MIL-STD-202 TM 105 (Barometric) + PD < 5 pC', phase: 'HV / Power Qual', pitfall: 'Testing only at sea level; Paschen minimum (~327 V) occurs during ascent/partial vacuum.', action: 'method', std: 'MIL-STD-202', q: '105' }
      ],
      pitfalls: [
        'Assuming a MIL-PRF-27 Level T device is "drop-in" for MIL-STD-981 Class S just because it already has 25-cycle shock, 96-hr burn-in, and Appendix B X-ray (it still fails E595, wire gauge, flux, and 981 X-ray void/FOD rules).',
        'Allowing activated RA or RMA fluxes in multi-layer windings where flux residue cannot be flushed and corrodes copper over multi-year missions.',
        'Neglecting ASTM E595 outgassing (TML ≤ 1.0%, CVCM ≤ 0.10%) on internal tapes, bobbins, marking inks, or potting compounds.',
        'Potting ferrite cores in rigid filled epoxy without a compliant silicone/Uralane buffer coat—cracking cores during the 25-cycle -55/+125 °C thermal shock.',
        'Testing high-voltage transformers only at sea level without checking partial-discharge/corona inception (<5 pC) and barometric/Paschen margin.',
        'Using still-air MIL-PRF-27 temperature-rise ratings in a vacuum enclosure where zero convection increases hotspot ΔT by 1.5–2.2×.',
        'Skipping 2-axis (0° and 90°) X-ray—single-axis X-ray can hide wire-to-core shorts or potting voids behind the bobbin/core shadow.',
        'Forgetting to budget 4–6 sacrificial attrition units for MIL-STD-981 Class S Group B destructive testing and DPA cross-sectioning.'
      ]
    },
    {
      id: 'connectors-relays',
      title: 'Connectors & Relays (38999, 83513 & 39016)',
      badge: 'D38999 · 83513 · 39016 · 83536 · Plating',
      eyebrow: 'TUTORIAL 09 · CONNECTORS & ELECTROMECHANICAL RELAYS',
      headline: 'Shell plating (Cd vs. Ni vs. Mod 429 Au), outgassing, relay miss-testing & PIND/X-Ray upscreening',
      intro: 'Interconnects and relays are mechanical-electrical interfaces where plating chemistry, outgassing, contact contamination, and vibration micro-interruptions dominate reliability. A single wrong plating code (e.g., Cadmium "W" in a vacuum chamber) can contaminate optics or violate environmental/space rules.',
      principles: [
        { label: 'Shell Plating & Cadmium / Outgassing', detail: 'MIL-DTL-38999 Finish "W" (Olive Drab Cadmium) sublimates in vacuum and is banned in spaceflight and RoHS; use "F"/"M" (Electroless Nickel) or space-grade Gold (Mod 429 on MIL-DTL-83513 Micro-D) with ASTM E595 non-outgassing insulators.' },
        { label: 'Relays: Std 83536 vs. ER 39016 vs. Space', detail: 'MIL-PRF-39016 adds Established Reliability failure-rate levels (L/M/P/R) and miss-testing over standard MIL-PRF-83536. Spaceflight Level 1 relays additionally require 100% PIND, 2-axis X-ray, and lot DPA.' },
        { label: 'Dry-Circuit Contacts & Coil Suppression', detail: 'Low-level ("dry circuit") switching (<10 mA) requires gold-plated contacts to prevent oxide film open circuits; relay coils need flyback suppression that does not slow drop-out enough to weld contacts.' }
      ],
      keyNumbers: [
        { value: 'Finish F/M/Au (No W)', label: 'Space Shell Plating (No Cd)' },
        { value: 'Mod 429', label: '83513 Space-Grade Micro-D' },
        { value: '100% PIND + 2-Axis X-Ray', label: 'Level 1 Relay Screening' },
        { value: '≤ 50% Contact Current', label: 'Level 1 Relay Derating' }
      ],
      families: [
        {
          title: 'MIL-DTL-38999 & MIL-DTL-83513 Plating, Mod 429 & Outgassing',
          methods: [
            { label: 'Decode D38999/26WD35PN', action: 'decode', value: 'D38999/26WD35PN' },
            { label: '83513 Screening Guide', action: 'guide', value: 'dtl83513' }
          ],
          stress: 'Vacuum outgassing (ASTM E595: TML ≤ 1%, CVCM ≤ 0.1%), 500-hr salt fog corrosion, and 500-cycle mating/unmating contact wear.',
          catches: 'Cadmium sublimation/whiskers, fluorosilicone grommet outgassing, and cracked solder-cup/crimp retention.',
          whenToUse: 'Never use Finish "W" (Cadmium) on spaceflight; specify Mod 429 (Space-Grade) on MIL-DTL-83513 Micro-D connectors.'
        },
        {
          title: 'Relays: MIL-PRF-39016 / 83536 Miss-Test, PIND & X-Ray',
          methods: [
            { label: '39016 / 83536 Guide', action: 'guide', value: 'prf39016' },
            { label: '202 TM 204 (Vibration)', action: 'method', std: 'MIL-STD-202', q: '204' }
          ],
          stress: 'Contact miss-test (monitoring contact resistance over thousands of low-level cycles), 100% PIND (loose weld splatter), 2-axis X-ray, and sine/random vibration.',
          catches: 'Particulate jamming of armatures, organic contact film contamination, and coil-wire clearance defects.',
          whenToUse: 'Require 100% PIND, 2-axis X-ray, miss-testing, and lot DPA for all spaceflight relays.'
        },
        {
          title: 'Contact Physics: Dry-Circuit (<10 mA) vs. Capacitive/Inductive Loads',
          methods: [
            { label: '202 TM 307 (Contact Res)', action: 'method', std: 'MIL-STD-202', q: '307' }
          ],
          stress: 'Contact arcing on inductive/capacitive loads vs. high contact resistance on dry-circuit low-level signals.',
          catches: 'Contact welding (slow coil drop-out from a simple diode across the coil) and oxide-film open circuits.',
          whenToUse: 'Use gold contacts for <10 mA signals; use Zener + diode coil suppression to preserve fast armature drop-out.'
        },
        {
          title: 'Hermetic Seal, Residual Magnetism & Connector Strain Relief',
          methods: [
            { label: '202 TM 112 (Seal)', action: 'method', std: 'MIL-STD-202', q: '112' }
          ],
          stress: 'Differential pressure across hermetic bulkheads and harness bending moments on PCB-mounted Micro-Ds.',
          catches: 'Glass-to-metal pin seal cracks and lifted Micro-D solder tails.',
          whenToUse: 'Specify non-magnetic (CuBe/brass) shells near magnetometers and add rigid backshell/jackscrew strain relief.'
        }
      ],
      decisionRows: [
        { scenario: 'Spaceflight Micro-D interconnect (low outgassing, non-magnetic option)', cite: 'MIL-DTL-83513 with Mod 429 (Space-Grade)', phase: 'Spaceflight L1', pitfall: 'Ordering standard Cd-plated shell or non-E595-screened insulator.', action: 'guide', value: 'dtl83513' },
        { scenario: 'Decode & check circular connector plating/keying', cite: 'D38999/... (avoid Finish W for space)', phase: 'Design / BOM', pitfall: 'Using Finish W (Olive Drab Cadmium) in vacuum/space.', action: 'decode', value: 'D38999/26WD35PN' },
        { scenario: 'Spaceflight Level 1 electromechanical relay', cite: 'MIL-PRF-39016 ER (L/M/P/R) + 100% PIND, X-Ray & DPA', phase: 'Spaceflight L1', pitfall: 'Using standard MIL-PRF-83536 without PIND/X-ray/miss-test.', action: 'guide', value: 'prf39016' }
      ],
      pitfalls: [
        'Specifying D38999 Finish "W" (Cadmium) on spacecraft where Cd sublimates and contaminates optics/electronics.',
        'Using pure-tin or cadmium-plated connector hardware instead of Nickel or Gold finishes.',
        'Deploying MIL-PRF-83536/39016 relays in space without 100% PIND and 2-axis X-ray.',
        'Using a single flyback diode across a relay coil on high-current loads (slows drop-out and causes contact welding).'
      ]
    },
    {
      id: 'tin-whiskers-au',
      title: 'Tin Whiskers & Gold Embrittlement',
      badge: 'GEIA-STD-0005-2 · SnPb · HSD · AuSn₄',
      eyebrow: 'TUTORIAL 10 · METALLURGY & SOLDER RELIABILITY',
      headline: 'Pure-tin whisker mitigation, AuSn₄ gold embrittlement, hot-solder-dip (HSD) & conformal coating rules',
      intro: 'Two metallurgical failure modes cause recurring spaceflight and avionics failures: spontaneous tin whiskers growing from pure (>97%) tin finishes, and brittle AuSn₄ intermetallics formed when gold-plated leads/pads are soldered directly with SnPb without gold removal.',
      principles: [
        { label: 'Tin Whiskers (GEIA-STD-0005-2)', detail: 'Compressive stress from Cu₆Sn₅ intermetallic formation in electroplated pure matte/bright Sn drives single-crystal conductive filaments (up to several mm long) that bridge fine-pitch pins. Alloying with ≥3% Pb (SnPb) suppresses whisker growth.' },
        { label: 'Gold Embrittlement (>3–4 wt% Au)', detail: 'Gold dissolves rapidly into molten SnPb solder. Above ~3–4 wt% Au, brittle plate-like AuSn₄ intermetallics precipitate along the solder joint, causing fracture under shock/vibration/thermal cycling.' },
        { label: 'Mitigation Hierarchy', detail: '1) Order SnPb finishes (e.g., M55342 Code B). 2) If only pure Sn or Au is available, perform Hot-Solder-Dip (HSD) per GEIA-STD-0005-2 / J-STD-001ES (double-dip for Au removal). 3) Apply qualified conformal coating as secondary containment.' }
      ],
      keyNumbers: [
        { value: '≥ 3 wt% Pb', label: 'Min Lead to Suppress Whiskers' },
        { value: '< 3–4 wt% Au', label: 'Max Au in SnPb Joint (AuSn₄)' },
        { value: '> 1.3 µm (50 µin) Au', label: 'Requires Double-Dip Gold Removal' },
        { value: '≥ 245 °C Sn63/Pb37', label: 'Typical HSD Pot Temp (Controlled)' }
      ],
      families: [
        {
          title: 'Pure-Tin Identification & Alloying (SnPb vs. RoHS Matte Sn)',
          methods: [
            { label: 'PCB Finishes Cheat Sheet', action: 'cheatsheet', value: 'finishes' },
            { label: 'Failure-Test Matcher', action: 'matcher', value: 'tin whiskers' }
          ],
          stress: 'Long-term isothermal storage, compressive Cu₆Sn₅ intermetallic growth, and temperature cycling.',
          catches: 'Conductive whisker shorts (capable of carrying 10–50 mA or initiating metal-vapor arcs in vacuum).',
          whenToUse: 'Prohibit pure Sn (>97% Sn) on Level 1/2 spaceflight; require ≥3% Pb alloy or verified HSD re-tinning.'
        },
        {
          title: 'Gold Removal & Hot-Solder-Dip (HSD) Process Controls',
          methods: [
            { label: 'IPC / Space Cheat Sheet', action: 'cheatsheet', value: 'ipc' }
          ],
          stress: 'Solder-pot thermal shock during re-tinning and AuSn₄ intermetallic precipitation during reflow.',
          catches: 'Cracked ceramic capacitors/resistors from improper HSD preheat and residual Au > 3 wt% in joints.',
          whenToUse: 'Use controlled preheat (e.g., 125–150 °C) and two-pot gold-stripping dip for Au > 1.3 µm; verify with XRF/microsection.'
        },
        {
          title: 'Conformal Coating Limits & Metal-Vapor Arcing',
          methods: [
            { label: 'Failure-Test Matcher', action: 'matcher', value: 'tin whiskers' }
          ],
          stress: 'Whisker buckling/penetration through thin coatings and high-voltage vacuum plasma arcs.',
          catches: 'Whiskers growing out of un-coated lead shoulders or puncturing thin (<25 µm) acrylic coatings.',
          whenToUse: 'Treat conformal coating (IPC-CC-830 / NASA-STD-8739.1) strictly as secondary mitigation, never as a substitute for SnPb/HSD.'
        },
        {
          title: 'XRF Verification & Receiving Inspection',
          methods: [
            { label: 'Counterfeit / XRF Tutorial', action: 'matcher', value: 'counterfeit' }
          ],
          stress: 'Vendor finish substitutions (RoHS pure-Sn reels shipped under legacy mil/COTS part numbers).',
          catches: 'Unalloyed pure-Sn finishes before parts reach the SMT line.',
          whenToUse: 'Spot-check incoming COTS/broker lots with handheld XRF to confirm ≥3% Pb.'
        }
      ],
      decisionRows: [
        { scenario: 'BOM part only available with 100% matte Sn (RoHS) termination', cite: 'Hot-Solder-Dip (HSD) with Sn63/Pb37 + GEIA-STD-0005-2 mitigation', phase: 'Manufacturing', pitfall: 'Relying on conformal coating alone over bare pure-Sn leads on high-voltage/fine-pitch.', action: 'cheatsheet', value: 'finishes' },
        { scenario: 'Gold-plated connector cup or hybrid lead being soldered with SnPb', cite: 'Double-dip pre-tin (wick & re-tin) to keep Au < 3 wt%', phase: 'Assembly', pitfall: 'Soldering thick Au (>1.3 µm) directly with SnPb without pre-tinning.', action: 'cheatsheet', value: 'ipc' },
        { scenario: 'Verify incoming COTS/mil part does not have pure-Sn finish', cite: 'XRF alloy check (confirm ≥ 3% Pb)', phase: 'Receiving / QA', pitfall: 'Trusting distributor packaging labels without XRF verification.', action: 'matcher', value: 'tin whiskers' }
      ],
      pitfalls: [
        'Assuming conformal coating stops tin whiskers—whiskers can puncture thin acrylic/urethane coatings.',
        'Soldering thick gold-plated leads (>1.3 µm) directly with SnPb without gold removal/pre-tinning.',
        'Performing un-preheated Hot-Solder-Dip on ceramic chip capacitors/resistors, inducing thermal-shock cracks.',
        'Using SnPb solder paste on a pure-Sn BGA ball without verifying full SnPb mixing (incomplete mixing leaves pure-Sn zones).'
      ]
    },
    {
      id: 'bom-sow-audit',
      title: 'Auditing a BOM & SOW for Parts Control',
      badge: 'BOM Auditor · RFP Scanner · EEE-INST-002 · CoC',
      eyebrow: 'TUTORIAL 11 · PARTS CONTROL BOARD (PCB) AUDIT PLAYBOOK',
      headline: 'End-to-end workflow: auditing SOWs/drawings, BOMs, DLA statuses & derating for PDR/CDR',
      intro: 'Parts, Materials, and Processes (PMP) engineers audit both the customer SOW/drawing notes (for obsolete/superseded specs) and the electrical BOM (for screening-tier gaps, pure-tin finishes, and derating violations). This playbook combines the tools built into DLA MilSpec Finder into a repeatable 4-step workflow.',
      principles: [
        { label: 'Step 1: Scan Drawing Notes & SOW', detail: 'Paste SOW/drawing text into the RFP Standards Scanner to catch superseded/canceled specs (e.g., MIL-M-38510 → MIL-PRF-38535, MIL-STD-454 → MIL-HDBK-454) and resolve official ASSIST/NASA/IPC links.' },
        { label: 'Step 2: Audit BOM Part Numbers', detail: 'Paste BOM PINs into the BOM Pedigree Auditor to flag COTS/Level 2/3 parts (e.g., JANTXV, M55342 R-level, D38999 Cd finish "W") against Spaceflight Level 1 baselines.' },
        { label: 'Step 3: Check DLA Authority & Derating', detail: 'Verify DLA document status (Active vs. Inactive for New Design vs. Canceled) in the DLA Authority Guide, then run critical passives/discretes through the Derating Calculator.' }
      ],
      keyNumbers: [
        { value: '16 DLA Doc Types', label: 'Procurement Precedence Tiers' },
        { value: 'Level 1 / 2 / 3', label: 'EEE-INST-002 Baseline Tiers' },
        { value: '0% COTS Unscreened', label: 'Level 1 Flight Baseline' },
        { value: 'CSV / Markdown', label: 'Exportable PDR/CDR Evidence' }
      ],
      families: [
        {
          title: 'Step 1: SOW & Drawing-Notes Standards Audit',
          methods: [
            { label: 'Open RFP Standards Scanner', action: 'rfp', value: '' },
            { label: 'DLA Authority Guide', action: 'authority', value: '' }
          ],
          stress: 'Outdated revision letters, rescinded specs (e.g., MIL-M-38510, MIL-STD-454), and non-contractual MIL-HDBK citations.',
          catches: 'Contractual ambiguity and quoting against obsolete or conflicting drawing notes.',
          whenToUse: 'Run on every incoming RFP, SOW, and assembly drawing before quoting or PDR.'
        },
        {
          title: 'Step 2: BOM Pedigree & EEE-INST-002 Gap Analysis',
          methods: [
            { label: 'Open BOM Pedigree Auditor', action: 'bom', value: '' },
            { label: 'Open Derating Calculator', action: 'derating', value: 'tant_mno2' }
          ],
          stress: 'Screening-level mismatches (JANTXV vs. JANS, QML-Q vs. QML-V), missing Surge Option C, and Cadmium/pure-Sn finishes.',
          catches: 'Late-stage Parts Control Board rejections and unexpected upscreening/DPA costs.',
          whenToUse: 'Run at schematic freeze, PDR, and CDR; export CSV/Markdown tables directly into your PMP review package.'
        },
        {
          title: 'Step 3: Derating, Radiation & GIDEP Traceability Check',
          methods: [
            { label: 'Open Derating Calculator', action: 'derating', value: 'mlcc' },
            { label: 'QML / RHA Cheat Sheet', action: 'cheatsheet', value: 'assurance' }
          ],
          stress: 'Voltage/power/temperature margins across worst-case mission extremes and TID/ELDRS/SEE compliance.',
          catches: 'Over-stressed MLCCs/tantalum/MOSFETs and missing RHA lot acceptance.',
          whenToUse: 'Document every derating exception with a formal Parts Stress Analysis (PSA) waiver.'
        },
        {
          title: 'Step 4: Certificate of Conformance (CoC) & QCI Data Package',
          methods: [
            { label: 'Screening & QCI Guides', action: 'guide', value: 'prf38535' }
          ],
          stress: 'Lot-date-code homogeneity, Group A/B/C/D/E QCI summary, PIND/X-ray/burn-in serialization, and RGA/DPA reports.',
          catches: 'Mixed date codes, missing DPA/RGA data, and brokered lots lacking OCM traceability.',
          whenToUse: 'Verify CoC + QCI data package completeness at receiving inspection before releasing to kitting.'
        }
      ],
      decisionRows: [
        { scenario: 'Audit a multi-line BOM for spaceflight screening gaps', cite: 'BOM / Parts List Pedigree Auditor → Export CSV/MD', phase: 'PDR / CDR', pitfall: 'Ignoring flagged JANTXV / D38999 Cd-finish / M55342 R-level parts.', action: 'bom', value: '' },
        { scenario: 'Extract & verify all standard callouts in an RFP/SOW', cite: 'RFP & Drawing-Notes Standards Scanner', phase: 'Proposal / Kickoff', pitfall: 'Leaving rescinded or superseded specs unchallenged in SOW.', action: 'rfp', value: '' },
        { scenario: 'Understand MIL-PRF vs. SMD vs. MIL-HDBK authority', cite: 'DLA Document Authority & Precedence Guide', phase: 'Contract Review', pitfall: 'Treating a MIL-HDBK (guidance only) as a binding specification.', action: 'authority', value: '' }
      ],
      pitfalls: [
        'Treating MIL-HDBK documents as binding contractual requirements without explicit tailoring.',
        'Submitting a BOM for Spaceflight Level 1 without checking EEE-INST-002 upscreening/DPA requirements on Level 2/3 parts.',
        'Forgetting to check DLA status ("Inactive for New Design" vs. "Active") before locking in new designs.',
        'Accepting a generic vendor CoC without verifying lot-date-code traceability and QCI Group B/C/D/E currency.'
      ]
    },
    {
      id: 'reading-mil-pins',
      title: 'Reading Military Part Numbers (PINs)',
      badge: '5962 · JAN · M55342 · CDR · D38999',
      eyebrow: 'TUTORIAL 12 · MILITARY PART NUMBER ANATOMY',
      headline: 'Segment-by-segment guide to decoding 5962 SMDs, JAN discretes, M55342, CDR & D38999 PINs',
      intro: 'Every character in a military Part or Identifying Number (PIN) encodes a contractual requirement: radiation level, screening tier, termination metallurgy, tolerance, TCR, or shell plating. A single-character typo in a BOM can silently downgrade a spaceflight part or introduce a prohibited finish.',
      principles: [
        { label: 'DLA SMD (5962R0421501VXC)', detail: '5962 = SMD prefix; R = RHA TID (100 krad); 04215 = drawing number; 01 = device type; V = QML-V class (vs. Q); X = package; C = lead finish (SnPb/gold).' },
        { label: 'M55342 Resistor (M55342K06B10E0R)', detail: 'M55342 = spec; K = TCR (±100 ppm/°C); 06 = case (RM0705); B = SnPb termination; 10E0 = 10.0 Ω (E/K/M multiplier); R = ER failure rate (0.01%/1k hr, vs. T = Space).' },
        { label: 'D38999 Connector (D38999/26WD35PN)', detail: 'D38999/ = Series III; 26 = straight plug; W = Olive Drab Cd (avoid for space!); D = shell size 15; 35 = insert arrangement; P = pins; N = normal keying.' }
      ],
      keyNumbers: [
        { value: '5962-[RHA][Dwg][Dev][Class]', label: 'SMD PIN Structure' },
        { value: 'E=Ω · K=kΩ · M=MΩ', label: 'M55342 Ohmic Multipliers' },
        { value: 'pF (3-digit EIA)', label: 'CDR / M39003 Capacitance Unit' },
        { value: '-1 Suffix', label: '19500 Metallurgical Bond' }
      ],
      families: [
        {
          title: 'Active ICs & Discretes: 5962 SMD & MIL-PRF-19500',
          methods: [
            { label: 'Decode 5962R0421501VXC', action: 'decode', value: '5962R0421501VXC' },
            { label: 'Decode JANS1N4148-1', action: 'decode', value: 'JANS1N4148-1' }
          ],
          stress: 'RHA code position (5962[RHA] vs. JAN[S][R]), QML-Q vs. QML-V class letter, and JAN/JANTX/JANTXV/JANS prefix.',
          catches: 'Missing RHA codes, accidental QML-Q or JANTXV downgrades, and missing "-1" metallurgical bond suffixes.',
          whenToUse: 'Always decode every active PIN in the Part Decoder before releasing a new schematic symbol.'
        },
        {
          title: 'Passives: M55342 Resistors & CDR / M39003 Capacitors',
          methods: [
            { label: 'Decode M55342K06B10E0R', action: 'decode', value: 'M55342K06B10E0R' },
            { label: 'Decode CDR01BP101BKZM', action: 'decode', value: 'CDR01BP101BKZM' },
            { label: 'Decode M39003/01-6007', action: 'decode', value: 'M39003/01-6007' }
          ],
          stress: 'Termination finish codes (B vs. W/T), ohmic/capacitance multipliers (E/K/M, pF), dielectric codes (BP vs. BX), and ER failure-rate/Level T.',
          catches: 'Wrong resistance decade, pure-Sn terminations, Class II BX instead of Class I BP, and missing Level T.',
          whenToUse: 'Verify multiplier letters, dielectric codes, and finish codes whenever transcribing vendor quotes to BOMs.'
        },
        {
          title: 'Connectors: MIL-DTL-38999 Circular PIN Anatomy',
          methods: [
            { label: 'Decode D38999/26WD35PN', action: 'decode', value: 'D38999/26WD35PN' }
          ],
          stress: 'Shell style (20/24/26), plating finish (W=Cd vs. F/M=Ni), shell size (A–J), insert arrangement, contact gender (P/S), and polarization (N/A–E).',
          catches: 'Cadmium plating on spaceflight hardware and mismatched plug/receptacle keying.',
          whenToUse: 'Decode both mating halves together to verify matching shell size, insert, gender, and keying.'
        },
        {
          title: 'Legacy M38510 vs. Modern 5962 SMD & Slash-Sheet Specs',
          methods: [
            { label: 'Decode M38510/10101BCA', action: 'decode', value: 'M38510/10101BCA' }
          ],
          stress: 'M38510/xxxxx[B/S][Pkg][Finish] legacy JAN IC PINs vs. modern 5962 SMD PINs.',
          catches: 'Ordering obsolete M38510 numbers when superseded by an active 5962 SMD.',
          whenToUse: 'Check DLA catalog status via the Part Decoder to see if an active 5962 SMD supersedes the legacy M38510.'
        }
      ],
      decisionRows: [
        { scenario: 'Decode any SMD, JAN, M55342, CDR, M39003, or D38999 PIN', cite: 'Part & Standard Anatomy Decoder', phase: 'Design / BOM', pitfall: 'Manually guessing multiplier or termination letters.', action: 'decode', value: '5962R0421501VXC' },
        { scenario: 'Decode a MIL-PRF-55681 CDR ceramic capacitor', cite: 'CDR01BP101BKZM (100 pF, 100 V, ±10%, R-level)', phase: 'Design / BOM', pitfall: 'Confusing BP (Class I) with BX (Class II).', action: 'decode', value: 'CDR01BP101BKZM' },
        { scenario: 'Verify M39003/01 axial tantalum dash number', cite: 'M39003/01-xxxx via Part Decoder', phase: 'Design / BOM', pitfall: 'M39003 dash numbers do not encode value directly—must look up slash sheet.', action: 'decode', value: 'M39003/01-6007' }
      ],
      pitfalls: [
        'Confusing "E" (ohms × 10⁰) with "K" (kΩ) or "M" (MΩ) in M55342 resistor PINs.',
        'Omitting the "-1" metallurgical bond suffix on MIL-PRF-19500 axial diodes (e.g. JANS1N4148-1).',
        'Assuming "M" at the end of a CDR PIN is 20% tolerance when it is actually the R/M failure-rate code.',
        'Using Finish "W" in D38999 connector PINs for vacuum/space hardware.'
      ]
    },
    {
      id: 'oscillators-55310',
      title: 'Crystal Oscillators & Timing (55310)',
      badge: 'MIL-PRF-55310 · Class B/S · Swept Quartz · RGA',
      eyebrow: 'TUTORIAL 13 · CRYSTAL OSCILLATORS & FREQUENCY CONTROL',
      headline: 'Class B vs. Class S oscillators, swept quartz radiation hardness, PIND, aging & vibration sensitivity',
      intro: 'MIL-PRF-55310 crystal oscillators combine an AT/SC-cut quartz resonator with active hybrid/IC circuitry inside a hermetic package. Frequency stability in space and military systems hinges on quartz purity (swept vs. unswept), cavity cleanliness (PIND/RGA), aging burn-in, and mechanical mounting.',
      principles: [
        { label: 'Swept vs. Unswept Quartz', detail: 'Natural/unswept synthetic quartz contains Al³⁺/alkali impurities that migrate under ionizing radiation, causing large permanent frequency drift (tens of ppm). Spaceflight Class S oscillators require electro-diffused swept quartz blanks.' },
        { label: 'Class B vs. Class S (55310)', detail: 'Class S mandates 100% Element Evaluation, swept quartz, 100% PIND (TM 2020), 2-axis X-ray, extended aging/burn-in (240+ hr with Δf/f drift limits), and Group B/C RGA (≤5,000 ppm H₂O).' },
        { label: 'Shock, Vibration & Phase Noise', detail: 'Launch random vibration can fracture cantilevered quartz blanks or degrade phase noise via g-sensitivity (typically 1–2 ppb/g); verify TM 2002/2007/514.8 margins.' },
        { label: 'Active Oscillator IC Radiation Hardness', detail: 'Swept quartz only protects the resonator blank—the internal CMOS/bipolar sustaining & divider IC inside the 55310 package still requires TID and Single-Event Latchup (SEL) verification.' },
        { label: 'Cold Start-Up (-55 °C) & Activity Dips', detail: 'High quartz motional resistance (ESR) at -55 °C or coupled spurious modes ("activity dips") can prevent oscillation start-up if negative-resistance margin is <5×.' },
        { label: 'Hermeticity, RGA & Mass Loading', detail: 'Even a 10⁻⁷ atm·cc/s fine leak or conductive-epoxy outgassing deposits micrograms of moisture/organics onto the quartz electrode—causing sudden frequency jumps.' }
      ],
      visualGallery: [
        {
          src: './assets/xo13_quartz_anatomy.jpg',
          tag: 'Oscillator Cutaway',
          title: 'MIL-PRF-55310 Seam-Welded Oscillator: Swept Quartz, Mounts & ASIC',
          caption: 'Illustrates AT-cut swept quartz blank, conductive epoxy/clip mounts, oscillator IC, N₂ backfill, and drift paths.'
        },
        {
          src: './assets/xo13_pf_defects.jpg',
          tag: 'DPA Pass / Fail',
          title: 'Oscillator DPA: Compliant Class S vs. Quartz Micro-Crack & PIND Splatter',
          caption: 'Compares clean swept quartz & mounts against fractured quartz blank, epoxy bleed, and seam-weld PIND spheres.'
        }
      ],
      passFailTitle: '1a-ii. MIL-PRF-55310 Crystal Oscillator DPA Pass / Fail Atlas',
      passFailPlates: [
        {
          category: 'Quartz & PIND',
          clause: 'MIL-PRF-55310 Class S',
          fabOrigin: 'Blank Mount / Seam Weld',
          src: './assets/xo13_pf_defects.jpg',
          title: 'Swept Quartz & Clean Mounts vs. Blank Micro-Crack & Seam-Weld PIND',
          passCriteria: 'Swept synthetic quartz, clean Ag-epoxy/clip mounts, zero PIND particles (TM 2020), and RGA ≤5,000 ppm H₂O.',
          failCriteria: 'Quartz blank micro-crack, epoxy bleed onto active electrode area, or loose seam-weld PIND particle.'
        },
        {
          category: 'Aging & Rad',
          clause: 'MIL-PRF-55310 / TM 1019',
          fabOrigin: 'Quartz Impurity / Active IC',
          src: './assets/xo13_quartz_anatomy.jpg',
          title: '240+ hr Aging Stabilization & Swept Quartz vs. Unswept TID Drift',
          passCriteria: '240+ hr burn-in meeting Δf/f aging slope, ≥5× cold (-55 °C) start-up margin, and RHA-verified internal IC.',
          failCriteria: 'Unswept quartz drifting >10 ppm under TID, cold start-up stall, or activity-dip mode jump.'
        }
      ],
      comparisonTitle: '1b. MIL-PRF-55310 Class B vs. Class S (Space) Requirements',
      comparisonCols: ['Requirement', 'MIL-PRF-55310 Class B', 'Inspection / Method', 'MIL-PRF-55310 Class S (Space)', 'Engineering Impact'],
      comparisonMatrix: [
        { category: 'Quartz Blank', param: 'Quartz Crystal Material', spec27: 'Unswept or swept synthetic', classB: 'Lot traceability', classS: 'Mandatory Electro-Diffused Swept Quartz', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Eliminates Al³⁺/alkali migration frequency drift under TID.' },
        { category: 'Screening', param: 'Element Evaluation & PIND', spec27: 'Standard screening; PIND optional', classB: '2-axis X-ray optional', classS: '100% Element Eval + 100% PIND + 2-Axis X-Ray', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Loose particles damp quartz oscillation or short IC.' },
        { category: 'Aging / Burn-In', param: 'Burn-In & Aging Stabilization', spec27: '160 hr burn-in (typical)', classB: 'Pre/post Δf/f check', classS: '240+ hr burn-in with strict Δf/f aging slope', severity: 'Test Addition', severityTone: 'test', delta: 'Stabilizes mount stress and outgassing drift.' },
        { category: 'Atmosphere', param: 'Hermeticity & RGA (TM 1018)', spec27: 'Fine/gross leak (TM 1014)', classB: 'RGA optional', classS: 'TM 1014 + Group B/C RGA ≤ 5,000 ppm H₂O', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Prevents quartz mass-loading frequency jumps.' },
        { category: 'Mechanical', param: 'Shock, Vibe & g-Sensitivity', spec27: 'TM 2002 / 2007', classB: 'Standard 1–2 ppb/g', classS: 'Verify launch random vibe phase-noise & mounts', severity: 'Design Change', severityTone: 'design', delta: 'Prevents PLL unlock during launch.' }
      ],
      inspectionTitle: '1d. Crystal Oscillator Screening & DPA Gates',
      inspectionCols: ['Stage', 'Feature / Defect', 'Mechanism', 'Class B', 'Class S (Space)'],
      inspectionMatrix: [
        { phase: '1. Quartz Blank & Mount', feature: 'Swept Blank & Epoxy Cure', physicalDelta: 'Unswept impurities drift in TID; epoxy bleed damps Q.', insp27: 'Standard crystal lot.', insp981: 'Swept quartz cert + App C pre-cap visual.', why: 'Preserves ppm stability over 15-yr orbit.' },
        { phase: '2. Seam Weld & Seal', feature: 'Weld Splatter & Leak', physicalDelta: 'Weld spheres trigger PIND; leaks shift frequency.', insp27: 'TM 1014 leak only.', insp981: '100% PIND + 2-axis X-ray + TM 1018 RGA.', why: 'Zero cavity debris or moisture.' },
        { phase: '3. Aging & Temp Sweep', feature: 'Activity Dips & Cold Start', physicalDelta: 'Spurious mode coupling at -55 °C.', insp27: '160 hr burn-in.', insp981: '240+ hr burn-in + tight ΔT/Δf sweep.', why: 'Guarantees PLL lock at all temperatures.' }
      ],
      caseStudiesTitle: '1e. Real-World Crystal Oscillator Failure & Screening Scenarios',
      caseStudiesCols: ['Discipline', 'Gate / Spec', 'Baseline', 'Finding', 'Corrective Action'],
      caseStudies: [
        {
          tabLabel: 'Ex 1: Unswept Quartz TID Drift',
          title: 'Scenario 1: Class B Oscillator With Unswept Quartz Drifts +45 ppm at 25 krad(Si)',
          visual: { src: './assets/xo13_quartz_anatomy.jpg', title: 'Radiation-Induced Impurity Migration in Unswept Quartz', caption: 'Al³⁺ hole trapping shifted resonant frequency +45 ppm, breaking S-band transponder lock.' },
          baselineSummary: 'MIL-PRF-55310 Class B 24 MHz XO (unswept quartz) used in LEO payload.',
          targetSummary: 'At 25 krad(Si), frequency shifted +45 ppm (exceeding ±20 ppm PLL capture range).',
          impacts: [
            { value: '+45 ppm Shift', label: 'At 25 krad(Si) TID' },
            { value: 'Unswept Blank', label: 'Al³⁺ Impurity Migration' },
            { value: 'PLL Unlock', label: 'Lost RF Link' },
            { value: 'SPEC CLASS S', label: 'Mandatory Swept Quartz' }
          ],
          changes: [
            { tag: 'Procurement', subsystem: '55310 Class S Upgrade', from27: 'Class B unswept quartz.', to981: 'Class S swept synthetic quartz + RHA IC.', impact: 'Holds <2 ppm TID drift.' }
          ]
        },
        {
          tabLabel: 'Ex 2: Seam-Weld PIND Failure',
          title: 'Scenario 2: 5×7 mm Ceramic XO Fails PIND With 90 µm Seam-Weld Sphere',
          visual: { src: './assets/xo13_pf_defects.jpg', title: 'Loose Seam-Weld Particle Inside 5×7 mm Cavity', caption: 'Micro-particle bounced onto the quartz blank during PIND, damping oscillation.' },
          baselineSummary: '5×7 mm seam-welded XO lot undergoing incoming 100% PIND.',
          targetSummary: '3 units failed PIND; X-ray/decap revealed 90 µm AuSn/Kovar weld splatter.',
          impacts: [
            { value: '90 µm Sphere', label: 'Seam-Weld Splatter' },
            { value: 'Damped Q', label: 'Intermittent Dropout' },
            { value: '100% PIND', label: 'Caught Pre-Board Mount' },
            { value: 'CLASS S / PIND', label: 'Never Skip PIND on XOs' }
          ],
          changes: [
            { tag: 'Screening', subsystem: 'TM 2020 PIND Gate', from27: 'Sample visual only.', to981: '100% PIND + 2-axis X-ray.', impact: 'Prevents intermittent orbital clock dropouts.' }
          ]
        },
        {
          tabLabel: 'Ex 3: Cold (-55 °C) Activity Dip',
          title: 'Scenario 3: Oscillator Fails to Start at -55 °C Due to Quartz Activity Dip',
          visual: { src: './assets/xo13_pf_defects.jpg', title: 'Ag-Epoxy Bleed & Spurious Mode Coupling', caption: 'Excess conductive epoxy damped Q at -55 °C, dropping negative-resistance margin below 1×.' },
          baselineSummary: '40 MHz XO passed +25 °C and +125 °C electrical tests.',
          targetSummary: 'Failed to start at -55 °C thermal-vac soak due to activity dip & epoxy bleed.',
          impacts: [
            { value: '-55 °C Stall', label: 'Zero Clock Output' },
            { value: 'Epoxy Bleed', label: 'Damped Blank Q' },
            { value: '<1× Margin', label: 'Required ≥5× Margin' },
            { value: 'SWEEP TEMP', label: 'Full -55/+125 °C Step Sweep' }
          ],
          changes: [
            { tag: 'Testing', subsystem: 'Cold Start-Up Verification', from27: 'Tested only at 3 endpoints.', to981: 'Fine-step (-55 to +125 °C) sweep + DPA mount check.', impact: 'Eliminates cold-start stalls.' }
          ]
        }
      ],
      keyNumbers: [
        { value: 'Swept Quartz', label: 'Mandatory for Radiation Stability' },
        { value: '240+ hr Burn-In', label: 'Class S Aging Stabilization' },
        { value: '≤ 5,000 ppm H₂O', label: 'RGA Internal Moisture Limit' },
        { value: '1–2 ppb/g', label: 'Typical Quartz g-Sensitivity' }
      ],
      families: [
        {
          title: 'MIL-PRF-55310 Class B vs. Class S Screening & Aging',
          methods: [
            { label: '55310 Screening Guide', action: 'guide', value: 'prf55310' },
            { label: '883 TM 2020 (PIND)', action: 'method', std: 'MIL-STD-883', q: '2020' }
          ],
          stress: '100% Element Eval, PIND, 2-axis X-ray, burn-in aging (240+ hr), and Group A/B/C frequency vs. temperature (-55/+125 °C) stability.',
          catches: 'Loose conductive particles damping quartz oscillation, slow seal leaks shifting frequency, and early aging drift.',
          whenToUse: 'Always specify Class S with swept quartz for spaceflight timing/reference clocks.'
        },
        {
          title: 'RGA, Hermeticity & Quartz Mounting',
          methods: [
            { label: '883 TM 1018 (RGA)', action: 'method', std: 'MIL-STD-883', q: '1018' },
            { label: '883 TM 1014 (Seal)', action: 'method', std: 'MIL-STD-883', q: '1014' }
          ],
          stress: 'Residual gas moisture inside hermetic cans (TM 1018) and fine/gross leak (TM 1014).',
          catches: 'Moisture condensation on quartz surfaces (mass loading/frequency jump) and broken crystal mounts.',
          whenToUse: 'Verify RGA ≤5,000 ppm H₂O and fine/gross leak on every flight lot.'
        },
        {
          title: 'AT-Cut vs. SC-Cut Resonators & Start-Up Margin',
          methods: [
            { label: '55310 Screening Guide', action: 'guide', value: 'prf55310' }
          ],
          stress: 'Cold start-up (-55 °C) negative-resistance margin, thermal transient hysteresis, and activity dips.',
          catches: 'Oscillator failing to start at cold extremes or jumping modes due to coupled spurious resonances.',
          whenToUse: 'Use SC-cut for OCXOs/ultra-low phase noise; verify ≥5× negative-resistance start-up margin.'
        },
        {
          title: 'Radiation & Mechanical Vibration Phase Noise',
          methods: [
            { label: '883 TM 2007 (Vibration)', action: 'method', std: 'MIL-STD-883', q: '2007' },
            { label: '883 TM 1019 (TID)', action: 'method', std: 'MIL-STD-883', q: '1019' }
          ],
          stress: 'TID frequency shift on active oscillator IC + quartz, and random-vibration sideband phase-noise degradation.',
          catches: 'Clock unlocking in PLLs during launch vibration or orbital dose accumulation.',
          whenToUse: 'Verify both swept quartz AND TID/SEE data for the internal active oscillator IC.'
        }
      ],
      decisionRows: [
        { scenario: 'Spaceflight Level 1 reference clock / TCXO / OCXO', cite: 'MIL-PRF-55310 Class S with swept quartz, PIND, X-ray & RGA', phase: 'Spaceflight L1', pitfall: 'Using Class B or unswept quartz in a radiation orbit.', action: 'guide', value: 'prf55310' },
        { scenario: 'Verify internal moisture & seal on oscillator lot', cite: 'MIL-STD-883 TM 1018 (RGA) + TM 1014 (Seal)', phase: 'QCI / DPA', pitfall: 'Skipping RGA on hybrid-style oscillator cans.', action: 'method', std: 'MIL-STD-883', q: '1018' }
      ],
      pitfalls: [
        'Using unswept quartz oscillators in space radiation environments (causes severe TID frequency shift).',
        'Omitting 100% PIND on cavity crystal oscillators.',
        'Ignoring start-up time and load-capacitance matching under cold (-55 °C) conditions.',
        'Assuming swept quartz protects the internal active CMOS/bipolar divider IC from TID/SEL.'
      ]
    },
    {
      id: 'counterfeit-as5553',
      title: 'Counterfeit Parts Avoidance (AS5553 / AS6171)',
      badge: 'AS5553 · AS6171 · GIDEP · XRF · Blacktop',
      eyebrow: 'TUTORIAL 14 · COUNTERFEIT EEE PARTS DETECTION & AVOIDANCE',
      headline: 'Spotting remarked/blacktopped parts, broker risks, AS6171 inspection methods & GIDEP reporting',
      intro: 'Obsolete mil-spec parts and long lead times drive programs toward independent brokers—where remarked, blacktopped, salvaged, or cloned parts enter the supply chain. SAE AS5553 (management) and AS6171 (test methods) define the aerospace defense-in-depth framework.',
      principles: [
        { label: 'Traceability First (AS5553 / AS6081 / DFARS 252.246-7007)', detail: 'Procuring directly from the Original Component Manufacturer (OCM), DLA QML/QPL sources, or franchised/authorized distributors with unbroken OCM Certificate of Conformance (CoC) traceability eliminates >99% of counterfeit exposure. Independent broker buys trigger elevated AS6171 risk levels and formal MRB/customer authorization.' },
        { label: 'External Visual & Blacktopping Indicators (AS6171/2)', detail: 'Counterfeiters harvest used/rejected devices, grind/sand off original laser marks, spray or transfer-mold opaque black epoxy ("blacktopping"), and re-etch forged date/lot codes. Microscopy at 20–40× exposes directional sanding grooves, filled shallow Pin-1 dimples, uneven glossy sheen, and hot-dipped lead bridges.' },
        { label: 'Heated Solvent Swabbing & Scrape Hardness (AS6171/3)', detail: 'Cold acetone wipes remove cheap ink over-stamps, whereas modern cured blacktop epoxy requires heated acetone/Dynasolve swabbing plus micro-scrape probing under stereo optics to lift thin resin coats and uncover sanded mold surfaces underneath.' },
        { label: 'XRF Alloy Verification & 2-Axis X-Ray Consistency (AS6171/4 & /5)', detail: 'Non-destructive X-Ray Fluorescence (XRF) measures lead plating chemistry—catching pure 100% matte Sn or SAC305 on parts marked as QML SnPb (≥3% Pb) or unmasking nickel-repaired pins. Real-time 2-axis X-ray flags mixed die sizes, shifted paddles, swept wires, or empty dummy packages inside a "single lot."' },
        { label: 'C-SAM Acoustics & Acid Decapsulation Die Audit (AS6171/6 & /7)', detail: 'C-SAM detects mold-compound delamination and reflow-stressed salvaged dies, while acid decapsulation (or ceramic delid) verifies silicon truth: die copyright year, OCM logo, mask revision, pad metallization, and gold vs. substituted copper wire must match a known-good OCM golden sample.' },
        { label: 'Curve-Trace, 3-Temp Screening & Zero-Return Quarantine (GIDEP)', detail: 'Because counterfeiters remark commercial 0–70 °C silicon into QML-V RHA packages, pin-to-pin I–V curve-trace and full −55/+25/+125 °C ATE screening are essential. Crucially, NEVER return confirmed/suspect counterfeits to a broker for refund—Federal law/AS5553 requires locked quarantine and GIDEP / ERAI reporting.' }
      ],
      keyNumbers: [
        { value: 'AS5553 + AS6171', label: 'Avoidance & Test Standards' },
        { value: 'XRF ≥ 3% Pb', label: 'Confirm Authentic SnPb Finish' },
        { value: 'GIDEP / ERAI', label: 'Mandatory Suspect Reporting' },
        { value: '0 Returns to Broker', label: 'Quarantine Confirmed Fakes' }
      ],
      visualGallery: [
        {
          src: './assets/as5553_pf_blacktop_visual.svg',
          tag: 'Visual & Blacktop',
          title: 'Authentic Laser-Etched Mold Compound vs. Blacktopped & Remarked Package (AS6171/2 & /3)',
          caption: 'Microscopic comparison showing uniform silica-filled mold finish & crisp Pin-1 dimple vs. smeared laser code, blacktop film edge, and filled Pin-1 cavity.'
        },
        {
          src: './assets/as5553_pf_xrf_xray.svg',
          tag: 'XRF & X-Ray Lot',
          title: 'Authentic Sn63Pb37 + Uniform Die Lot vs. Pure-Sn Remarked / Mixed-Die Reel (AS6171/4 & /5)',
          caption: 'XRF spectra confirming 37% Pb vs. disguised 100% pure Sn, paired with 2-axis X-ray screening catching mixed dies and empty dummy packages.'
        },
        {
          src: './assets/as5553_pf_decap_die.svg',
          tag: 'Acid Decap Die',
          title: 'Verified OCM Silicon Die Copyright vs. Commercial Die / Sanded Mask Counterfeit (AS6171/7)',
          caption: 'Die microscope check matching authentic OCM mask copyright & pad ring against unrelated commercial clones stripped of radiation-hardened lineage.'
        }
      ],
      passFailTitle: '1a-ii. Visual & Laboratory Pass / Fail Criteria — AS6171 Authentication Gates',
      passFailPlates: [
        {
          category: 'Visual & Solvent',
          clause: 'SAE AS6171/2 & AS6171/3',
          fabOrigin: 'External Microscopy & Heated Solvent Probe',
          src: './assets/as5553_pf_blacktop_visual.svg',
          title: 'Pass / Fail: Authentic OCM Mold Marking vs. Blacktopped Counterfeit',
          passCriteria: 'Uniform silica texture, crisp full-depth Pin-1 eject dimple, coplanar unbridged leads, and zero ink transfer or resin softening under acetone/Dynasolve.',
          failCriteria: 'Directional sanding marks around mold perimeter, shallow filled Pin-1 dimple, matte paint peeling on scrape test, or mismatched date/lot font kerf.'
        },
        {
          category: 'XRF & 2-Axis X-Ray',
          clause: 'SAE AS6171/4 & AS6171/5',
          fabOrigin: 'Elemental Lead Finish & Internal Geometry Check',
          src: './assets/as5553_pf_xrf_xray.svg',
          title: 'Pass / Fail: XRF SnPb Confirmation & Uniform Lot X-Ray Signature',
          passCriteria: 'XRF confirms 3–40 wt% Pb across tested pins matching SMD/QPL spec; 2-axis X-ray shows 100% identical die size, leadframe paddle, and intact bond loops.',
          failCriteria: '0% Pb (pure Sn or SAC) on a "SnPb" mil-spec part, heavy Ni contamination from re-tinning, mixed die footprints across sample reel, or empty dummy cavity.'
        },
        {
          category: 'Die Verification',
          clause: 'SAE AS6171/7 (Delid / Decap)',
          fabOrigin: 'Acid Decapsulation & Optical Mask Comparison',
          src: './assets/as5553_pf_decap_die.svg',
          title: 'Pass / Fail: OCM Die Copyright & Topology vs. Commercial Remarked Clone',
          passCriteria: 'Decapped die reveals crisp OCM logo, matching part family, copyright year consistent with lot date code, golden-die pad topology, and intact Au/Al wires.',
          failCriteria: 'Unrelated vendor die/copyright, abraded or acid-etched die corner markings, Cu bond wire in a mil-spec SMD part, or older die year-code than package DC.'
        }
      ],
      families: [
        {
          title: 'Trusted Supply-Chain Auditing (AS5553 / AS6081 / DFARS)',
          methods: [
            { label: 'Failure-Test Matcher (Counterfeit)', action: 'matcher', value: 'counterfeit' },
            { label: 'DLA Authority & QML Rules', action: 'authority' }
          ],
          stress: 'Verifies unbroken Certificate of Conformance (CoC), QML/QPL qualification status, and OCM warranty authorization before purchase order release.',
          catches: 'Forged broker paperwork, manipulated Excel lot-code certificates, and "rebuilt" gray-market reels stitched from dead e-waste stocks.',
          whenToUse: 'Mandatory procurement gate for every line item; isolate any non-franchised broker buy behind formal Engineering Approval & AS6171 Level 3/4 test plans.'
        },
        {
          title: 'External Visual, Solvent Permanency & Scrape (AS6171/2 & /3)',
          methods: [
            { label: '883 TM 2009 (External Visual)', action: 'method', std: 'MIL-STD-883', q: '2009' },
            { label: 'Failure-Test Matcher (Counterfeit)', action: 'matcher', value: 'counterfeit' }
          ],
          stress: '20–40× optical stereo inspection, heated solvent (acetone / Dynasolve 180) rub tests, and micro-hardness scraping across top and underside mold surfaces.',
          catches: 'Sanded faces, over-sprayed epoxy blacktopping, ghosted earlier markings, reflow solder bumps left on pulled leads, and fake Pin-1 ejector marks.',
          whenToUse: '100% baseline screening gate (Level 1/2/3/4) on all suspect or non-authorized lots prior to destructive sampling.'
        },
        {
          title: 'XRF Elemental Plating & Real-Time X-Ray Consistency (AS6171/4 & /5)',
          methods: [
            { label: '883 TM 2012 (X-Ray)', action: 'method', std: 'MIL-STD-883', q: '2012' },
            { label: 'BOM Risk Auditor', action: 'bom' }
          ],
          stress: 'Non-destructive XRF measures Sn/Pb/Bi/Cu/Ag finish thickness and alloy ratio; 2-axis X-ray compares internal leadframe geometry, paddle holes, and die silhouettes.',
          catches: 'Pb-free pure Sn commercial dies hot-tinned or remarked as MIL-PRF SnPb, heterogeneous salvaged reels mixing 3–4 sub-lots, and missing/cracked silicon.',
          whenToUse: 'Mandatory on 100% of suspect lots (X-ray sample or 100% depending on AS6171 Risk Level) to expose internal mismatches non-destructively.'
        },
        {
          title: 'C-SAM Acoustic Delamination & Acid Decap Die Audit (AS6171/6 & /7)',
          methods: [
            { label: '883 TM 2030 (Ultrasonic C-SAM)', action: 'method', std: 'MIL-STD-883', q: '2030' },
            { label: '883 TM 2010 (Internal Visual)', action: 'method', std: 'MIL-STD-883', q: '2010' }
          ],
          stress: 'Ultrasonic reflection scan checks mold-to-paddle integrity; fuming nitric/sulfuric acid etching exposes bare silicon die surface and copyright strings.',
          catches: 'Salvaged desoldered parts weakened by second reflow popcorning, commercial copper bond wires masquerading as gold, and completely wrong/cloned die masks.',
          whenToUse: 'Destructive AS6171 sample testing (Level 2–4) on non-franchised active ICs and obsolete MIL-STD microcircuits.'
        },
        {
          title: 'Curve-Trace Signature & Full 3-Temp (−55/+25/+125 °C) Electrical Screening',
          methods: [
            { label: '883 TM 5004 (Screening)', action: 'method', std: 'MIL-STD-883', q: '5004' },
            { label: '883 TM 1015 (Burn-In)', action: 'method', std: 'MIL-STD-883', q: '1015' }
          ],
          stress: 'Compares pin-by-pin clamping curves and ESD diode signatures against a known-good golden unit, followed by tri-temp DC/AC ATE limits over the full military envelope.',
          catches: 'Up-marked authentic commercial grade parts (e.g., 0–70 °C LM324 remarked as −55/+125 °C 5962-series), failed speed grades, and hidden ESD-damaged broker stock.',
          whenToUse: 'Critical when decap proves the OCM family is authentic, because counterfeiters frequently remark temperature/RHA grades within the same die family!'
        },
        {
          title: 'Quarantine Disposition, GIDEP / ERAI Alerting & Zero Return Policy',
          methods: [
            { label: 'Failure-Test Matcher (Counterfeit)', action: 'matcher', value: 'counterfeit' },
            { label: '883/750 Screening Cheat Sheet', action: 'cheatsheet', value: 'screening' }
          ],
          stress: 'Locked bonded cage quarantine, legal evidence chain-of-custody documentation, GIDEP Suspect/Counterfeit notification (within 60 days per DFARS), and ERAI reporting.',
          catches: 'Eliminates "boomerang" broker recirculation where rejected lots are quietly refunded and resold to another aerospace contractor.',
          whenToUse: 'Immediately upon confirming any counterfeit physical, chemical, or die indicator—never ship suspect hardware back to the broker.'
        }
      ],
      comparisonTitle: '1b. SAE AS6171 Inspection Methods & Counterfeit Detection Capability Matrix',
      comparisonCols: ['AS6171 Method & Tool', 'Destructive?', 'Sample & Scope', 'Primary Counterfeit Defects Caught', 'Engineering Blind Spot & Pairing'],
      comparisonMatrix: [
        { category: 'Visual & Dimensions', param: 'AS6171/2 (Ext. Visual)', spec27: 'Non-destructive · 20–40× optical', classB: '100% of lot recommended', classS: 'Sanding marks, bent/re-tinned leads, inconsistent fonts & MSL', severity: 'Baseline Screen', severityTone: 'design', delta: 'Top counterfeiters use laser smoothing & clean transfer molds—visual alone misses >50% of sophisticated clones.' },
        { category: 'Solvent & Scrape', param: 'AS6171/3 (Heated Solvent)', spec27: 'Semi/Non-destructive on sample', classB: 'Per AS6171 sample plan', classS: 'Blacktop paint, forged epoxy coats & ink transfers', severity: 'Blacktop Catch', severityTone: 'process', delta: 'Always heat solvent/Dynasolve carefully; cold IPA alone fails to dissolve cured epoxy blacktop layers.' },
        { category: 'Alloy Finish', param: 'AS6171/4 (XRF Spectroscopy)', spec27: 'Non-destructive · <30 s / part', classB: 'Sample or 100% suspect pins', classS: 'Pure 100% Sn / SAC disguised as MIL SnPb (≥3% Pb), Cu/Ni base shifts', severity: 'Finish Verification', severityTone: 'test', delta: 'Cannot tell whether inside silicon die is commercial or QML-V RHA—pair with X-Ray and Decap!' },
        { category: 'Internal Structure', param: 'AS6171/5 (2-Axis X-Ray)', spec27: 'Non-destructive · Image library', classB: 'Sample to 100% of tray/reel', classS: 'Mixed dies in reel, empty cavities, crushed/swept bond wires', severity: 'Lot Homogeneity', severityTone: 'test', delta: 'Exposes mixed salvaged lots fast, but identical-size commercial dies still look indistinguishable on X-ray.' },
        { category: 'Acoustic Scan', param: 'AS6171/6 (C-SAM)', spec27: 'Non-destructive · Water bath', classB: 'Sample lots · Dry bake post-scan', classS: 'Salvaged reflow delamination, double-mold interfaces & paddle voids', severity: 'Salvage / PEM', severityTone: 'process', delta: 'Parts submerged in C-SAM deionized water tank MUST be baked per J-STD-033 afterward if still usable.' },
        { category: 'Die Verification', param: 'AS6171/7 (Delid / Decap)', spec27: 'DESTRUCTIVE (Acid / Plasma)', classB: 'Per risk level (min 2–5 pcs)', classS: 'Wrong vendor die, erased die copyright, Cu wire, forged RHA claim', severity: 'Silicon Proof', severityTone: 'blocker', delta: 'Does NOT verify −55/+125 °C parametric margin or speed bin—authentic family die can still be remarked grade!' },
        { category: 'Electrical Auth', param: 'AS6171/9 & /10 (Curve / 3-Temp)', spec27: 'Non-destructive (if socketed)', classB: 'Sample curve-trace + 100% 3-temp', classS: 'Up-marked 0–70 °C commercial grades, ESD walk-wounded, cloned I/O', severity: 'Flight Gate', severityTone: 'blocker', delta: 'Only 3-temp testing proves a commercial industrial silicon die was not remarked as −55/+125 °C MIL grade.' }
      ],
      inspectionTitle: '1c. Defense-in-Depth Counterfeit Avoidance & Receiving Gates',
      inspectionCols: ['Supply Phase & Gate', 'Counterfeit Threat Mode', 'Commercial / Low-Rigor Check', 'Aerospace AS5553 / AS6171 Flight Control', 'Engineering & Legal Rationale'],
      inspectionMatrix: [
        { phase: 'Approved Source', feature: 'OCM / Franchised Lookup', physicalDelta: 'Independent brokers sell commingled returns, factory scrap & remarked clones', insp27: 'Buy lowest quote from stock search portal', insp981: 'Require OCM direct, DLA QML/QPL, or ECIA/TRUSTED authorized distributor with complete CoC trail', why: 'Prevention costs 0 test budget and stops clones before entering receiving.' },
        { phase: 'Document Audit', feature: 'Lot/Date Code & CoC Match', physicalDelta: 'Forged PDFs list impossible date codes (e.g., Week 54) or wrong wafer-fab packaging', insp27: 'File broker packing slip in PO folder', insp981: 'Cross-check DC/Lot format, country of origin, and DLA SMD slash-sheet revision with OCM portal', why: 'Catches cloned/doctored CoCs before destructive AS6171 lab hours are spent.' },
        { phase: 'NDE Inspection', feature: 'Visual + Solvent + XRF + X-Ray', physicalDelta: 'Blacktopped e-waste reels contain mixed years, pure-Sn finishes, and swept wires', insp27: 'Count quantity on shipping bag label', insp981: 'AS6171 Level 3/4 lab screen: 40× visual, heated acetone, XRF alloy (% Pb), and 2-axis X-ray check', why: 'Non-destructively convicts blacktopped, re-tinned, or mixed salvaged lots.' },
        { phase: 'Destructive & Elec', feature: 'Decap + Curve Trace + 3-Temp', physicalDelta: 'Authentic commercial die inside remarked MIL-PRF package fails cold −55 °C / TID', insp27: 'Room-temp continuity check on bench', insp981: 'Acid decap vs. golden OCM mask photo + I–V curve trace + −55/+25/+125 °C ATE screening', why: 'Defeats both wrong-die counterfeits AND up-marked commercial temp grades.' },
        { phase: 'MRB Quarantine', feature: 'Lockup & GIDEP Reporting', physicalDelta: 'Returning bad parts for refund allows the broker to resell the lot to another contractor', insp27: 'Issue RMA for credit/replacement', insp981: 'Lock in bonded MRB evidence safe; notify Contracting Officer + file GIDEP & ERAI alert within 60 days', why: 'Required by DFARS 252.246-7007 / AS5553 to protect the entire defense supply base.' }
      ],
      caseStudiesTitle: '1e. Real-World AS5553 / AS6171 Counterfeit Interception Case Studies',
      caseStudyFromLabel: 'Suspicious Lot & Indicator: ',
      caseStudyToLabel: 'Laboratory Authentication & Disposition: ',
      caseStudiesCols: ['Step / Test Gate', 'Broker Lot Evidence Found', 'AS6171 Verification Method', 'Disposition & Program Impact'],
      caseStudies: [
        {
          tabLabel: 'Case 1: Blacktopped QML Op-Amp',
          title: 'Case 1: Blacktopped & Pure-Sn Remarked "5962R9957001VXC" Space Op-Amp',
          visual: { src: './assets/as5553_pf_blacktop_visual.svg', title: 'Shallow Filled Pin-1 Dimple & Heated-Acetone Ink/Coat Stripping', caption: 'Microscopy uncovered matte blacktop resin over grinding grooves, while XRF registered 0% Pb.' },
          baselineSummary: 'Broker offered 25 scarce RHA space op-amps ("5962R9957001VXC") with a scanned PDF CoC claiming QML-V origin. Visual look at 40× showed slight Pin-1 dimple shallow fill and bright uniform lead lustre.',
          targetSummary: 'Heated Dynasolve/acetone stripped forged epoxy coat revealing sanded markings; XRF confirmed 100% pure Sn (0% Pb vs. mandated ≥3% Pb), and acid decap revealed an un-marked commercial die with copper wire!',
          impacts: [
            { value: '0% Pb XRF', label: 'Pure-Sn Lead Fraud' },
            { value: 'Blacktop Coat', label: 'Stripped via Solvent' },
            { value: 'Cu Wire / Clone', label: 'Non-RHA Commercial Die' },
            { value: 'GIDEP Filed', label: 'Lot Quarantined Forever' }
          ],
          changes: [
            { tag: 'Lab Auth', subsystem: 'Broker Receiving Gate', from27: 'Accepted scanned broker CoC for scarce 5962R op-amp.', to981: 'Ran AS6171/2–/4 & /7: stripped blacktop, proved 0% Pb & Cu wire.', impact: 'Stopped fake non-RHA commercial silicon from flying on a GEO payload.' }
          ]
        },
        {
          tabLabel: 'Case 2: Mixed-Die Salvaged EEPROM',
          title: 'Case 2: Salvaged E-Waste "Single-Lot" Space EEPROM Exposed by XRF & X-Ray',
          visual: { src: './assets/as5553_pf_xrf_xray.svg', title: '2-Axis X-Ray Exposing Mixed Die Silhouettes & Re-Tinned Leads', caption: 'Laser codes matched across all 40 chips, yet X-ray showed 4 totally different die sizes inside.' },
          baselineSummary: 'Independent broker tape-and-reel of obsolete rad-tolerant EEPROMs showed pristine laser markings sharing one identical date code (`DC:2412`), passing initial cursory 10× visual inspection.',
          targetSummary: 'AS6171/5 2-axis X-ray on 10 samples exposed 4 incompatible internal die footprints, 2 snapped internal bond wires, and 1 empty leadframe cavity; AS6171/4 XRF found varying SnPb/SAC ratios pin-to-pin.',
          impacts: [
            { value: '4 Die Sizes', label: 'Hidden in 1 Date Code' },
            { value: '2 Snapped', label: 'Internal Wire Pulls' },
            { value: '1 Dummy', label: 'Empty Cavity Found' },
            { value: '100% Caught', label: 'Non-Destructive X-Ray' }
          ],
          changes: [
            { tag: 'X-Ray', subsystem: 'Obsolete Reel Screen', from27: 'Cursory visual inspection matched uniform DC:2412 markings.', to981: '2-axis X-ray + XRF revealed harvested multi-lot e-waste reel.', impact: 'Zero flight boards soldered with damaged salvaged parts.' }
          ]
        },
        {
          tabLabel: 'Case 3: Up-Marked Commercial Silicon',
          title: 'Case 3: Authentic OCM Die Up-Marked from Industrial Grade to −55/+125 °C MIL Spec',
          visual: { src: './assets/as5553_pf_decap_die.svg', title: 'Matched OCM Silicon Mask Required Tri-Temp Screening to Expose Remark', caption: 'Even genuine OCM die copyright cannot expose a commercial temperature-bin remarked as military −55/+125 °C.' },
          baselineSummary: 'Broker-supplied CAN transceiver passed Visual, Blacktop Solvent, XRF (SnPb confirmed), X-ray uniformity, and even Decapsulation showing the genuine OCM copyright logo!',
          targetSummary: 'Full AS6171/10 tri-temp electrical test (−55/+25/+125 °C) failed cold-start threshold and rise-time limits on 35% of parts at −55 °C—exposing remarked commercial 0–70 °C silicon harvested before final grade laser mark.',
          impacts: [
            { value: 'OCM Die OK', label: 'Passed Visual & Decap' },
            { value: '35% FAIL', label: 'At −55 °C Cold Test' },
            { value: 'Up-Marked Bin', label: '0–70 °C Remarked MIL' },
            { value: 'Saved AIT', label: 'Caught Prior to Thermal Vac' }
          ],
          changes: [
            { tag: 'Tri-Temp ATE', subsystem: 'Silicon Grade Verification', from27: 'Stopped auth after decap confirmed genuine OCM logo.', to981: 'Mandated curve-trace + −55/+25/+125 °C full parametric ATE.', impact: 'Prevented cold-soak bus dropout failures during spacecraft thermal-vac.' }
          ]
        }
      ],
      decisionRows: [
        { scenario: 'Verify authenticity of an obsolete broker-sourced IC', cite: 'SAE AS6171 (Visual + Solvent + XRF + X-Ray + Decap + 3-Temp Electrical)', phase: 'Receiving / QA', pitfall: 'Accepting a broker "CoC" without physical/electrical authentication.', action: 'matcher', value: 'counterfeit' },
        { scenario: 'Verify internal die homogeneity & bond wires across a broker reel', cite: 'SAE AS6171/5 & MIL-STD-883 TM 2012 (2-Axis X-Ray)', phase: 'Receiving Lab', pitfall: 'Relying on external visual alone—laser remarking hides mixed e-waste dies.', action: 'method', std: 'MIL-STD-883', q: '2012' },
        { scenario: 'Audit BOM for high-risk obsolete/single-source parts before broker buying', cite: 'SAE AS5553 Traceability Hierarchy & Franchised Stock Audit', phase: 'BOM Review', pitfall: 'Waiting until SMT kitting to discover a part went EOL without OCM LTB stock.', action: 'bom' },
        { scenario: 'Verify silicon die copyright & copper vs. gold wire substitution', cite: 'SAE AS6171/7 Decap & MIL-STD-883 TM 2010 Internal Visual', phase: 'Destructive QA', pitfall: 'Stopping testing after decap matches OCM logo without 3-temp ATE verification.', action: 'method', std: 'MIL-STD-883', q: '2010' },
        { scenario: 'Suspect counterfeit part discovered in receiving or lab test', cite: 'Locked Quarantine + Mandatory GIDEP & ERAI Reporting (AS5553)', phase: 'Quality / Legal', pitfall: 'Returning suspect parts to the broker for refund (re-enters supply chain).', action: 'authority' }
      ],
      pitfalls: [
        'Returning confirmed or suspect counterfeit parts to a broker for a refund instead of quarantining them and filing a GIDEP / ERAI alert.',
        'Relying solely on external visual inspection or cold IPA swabs—modern blacktopping and smooth laser remarking require heated solvent, XRF, X-ray, and decap.',
        'Assuming a genuine OCM die found in AS6171/7 decapsulation proves military/space qualification—counterfeiters routinely up-mark 0–70 °C or non-RHA silicon of the same family.',
        'Skipping −55/+25/+125 °C electrical screening and I–V curve-tracing on non-franchised active components.',
        'Accepting broker-generated PDF "Certificates of Conformance" or unverified trace claims without contacting the OCM or DLA QML.',
        'Forgetting to check XRF elemental finish: disguised pure 100% tin or Pb-free SAC pins on QML-specified SnPb parts expose assemblies to tin whiskers and mixed-alloy joints.',
        'Installing C-SAM wet-screened broker parts onto flight boards without post-immersion J-STD-033 baking.'
      ]
    },
    {
      id: 'pcb-finishes-vias',
      title: 'PCB Finishes & Via Types (31032 / 6012 / 4761)',
      badge: 'MIL-PRF-31032 · IPC-6012 · ENIG · Black Pad · 4761',
      eyebrow: 'TUTORIAL 15 · PCB FABRICATION, FINISHES & VIA STRUCTURES',
      headline: 'ENIG Black Pad vs. ENEPIG vs. SnPb HASL, IPC-4761 Via Types I–VII & CAF resistance',
      intro: 'Bare printed circuit boards fail from plating defects (ENIG "Black Pad"), improper via plugging/capping (outgassing or solder-wicking), and Conductive Anodic Filament (CAF) growth. MIL-PRF-31032, IPC-6012 (Class 3 + Space Addendum), and IPC-4761 govern these critical board-level choices.',
      principles: [
        { label: 'ENIG "Black Pad" vs. ENEPIG vs. HASL', detail: 'ENIG (Electroless Nickel Immersion Gold) can suffer hyper-corrosion of the Ni-P layer during the immersion gold bath ("Black Pad"), causing brittle open BGA joints. ENEPIG adds a Palladium barrier (0.05–0.15 µm); SnPb HASL eliminates Ni/Au embrittlement altogether.' },
        { label: 'IPC-4761 Via Types I–VII', detail: 'Tented vias (Type I/II) can trap chemistry; Type VII (filled & copper-capped) enables reliable via-in-pad under BGAs/QFNs without solder voiding or wicking.' },
        { label: 'CAF (Conductive Anodic Filament)', detail: 'Under DC bias + humidity, copper ions migrate along glass-fiber/resin micro-voids between adjacent holes/planes, causing sudden internal shorts. Specify CAF-resistant laminates and proper hole-to-hole spacing.' }
      ],
      keyNumbers: [
        { value: '3–6 µm Ni / 0.05–0.1 µm Au', label: 'IPC-4552 ENIG Thickness' },
        { value: 'IPC-4761 Type VII', label: 'Mandatory Via-in-Pad Structure' },
        { value: '≥ 25 µm Cu Barrel', label: 'IPC-6012 Class 3 Plating' },
        { value: '6× Reflow Thermal Stress', label: 'Coupon Microsection Qual' }
      ],
      families: [
        {
          title: 'PCB Surface Finishes: SnPb HASL vs. ENIG vs. ENEPIG',
          methods: [
            { label: 'Finishes & Vias Cheat Sheet', action: 'cheatsheet', value: 'finishes' },
            { label: 'Failure-Test Matcher (Black Pad)', action: 'matcher', value: 'black pad' }
          ],
          stress: 'Immersion gold bath corrosion (Ni-P spike corrosion), multiple reflows, and wire-bond/BGA joint shear.',
          catches: 'Brittle Ni₃Sn₄ / P-rich black-pad fractures and AuSn₄ gold embrittlement if Au > 0.12 µm.',
          whenToUse: 'Use SnPb HASL where planarity permits; use ENEPIG (IPC-4556) or tightly controlled ENIG (IPC-4552 w/ coupons) for fine-pitch BGA/wire-bond.'
        },
        {
          title: 'IPC-4761 Via Types & Microsection Acceptance (IPC-6012ES)',
          methods: [
            { label: 'IPC Class 1/2/3 & Space Sheet', action: 'cheatsheet', value: 'ipc' }
          ],
          stress: 'Z-axis CTE expansion during 6× reflow, copper plating wrap/dimple, and trapped flux/chemistry.',
          catches: 'Knee cracks, barrel voids, and BGA solder-ball voids over unplugged via-in-pad.',
          whenToUse: 'Call out IPC-4761 Type VII (Filled & Capped) explicitly for via-in-pad; specify IPC-6012 Class 3 + Space Addendum (ES) or MIL-PRF-31032.'
        },
        {
          title: 'CAF Resistance, Laminates (Polyimide / FR-4) & Tg',
          methods: [
            { label: 'IPC Class 1/2/3 & Space Sheet', action: 'cheatsheet', value: 'ipc' }
          ],
          stress: 'High-voltage DC bias + 85 °C/85% RH humidity driving electrochemical Cu migration along glass-bundle interfaces.',
          catches: 'Sudden internal layer-to-layer or hole-to-hole dendritic shorts.',
          whenToUse: 'Specify CAF-qualified high-Tg polyimide/epoxy laminates and maintain ≥0.5–1.0 mm wall-to-wall spacing on high-voltage nets.'
        },
        {
          title: 'Cleanliness, Etchback & Group A/B Coupon Testing',
          methods: [
            { label: 'Finishes & Vias Cheat Sheet', action: 'cheatsheet', value: 'finishes' }
          ],
          stress: '6× solder-float / reflow thermal stress on test coupons (MIL-PRF-31032 / IPC-6012).',
          catches: 'Inner-layer separation (ICD), resin smear, and insufficient copper wrap thickness.',
          whenToUse: 'Require Group A/B microsection coupon reports with every flight PCB lot.'
        }
      ],
      decisionRows: [
        { scenario: 'Fine-pitch BGA with via-in-pad on a Class 3 / Space PCB', cite: 'IPC-4761 Type VII (Filled & Capped) + IPC-6012ES / MIL-PRF-31032', phase: 'PCB Fab Notes', pitfall: 'Using tented or open vias under BGA pads (causes solder wicking & trapped flux).', action: 'cheatsheet', value: 'finishes' },
        { scenario: 'Avoid ENIG Black Pad on high-rel BGA assembly', cite: 'ENEPIG (IPC-4556) or SnPb HASL (or IPC-4552 ENIG w/ Ni-corrosion check)', phase: 'PCB Fab Notes', pitfall: 'Ordering generic ENIG without IPC-4552 thickness & coupon controls.', action: 'matcher', value: 'black pad' }
      ],
      pitfalls: [
        'Leaving via-in-pad untented/unfilled or merely tented (IPC-4761 Type I/II) instead of Type VII filled & capped.',
        'Ordering ENIG without specifying IPC-4552 plating limits and Black Pad microsection checks.',
        'Violating CAF hole-to-hole/plane-to-hole spacing on high-voltage or high-density backplanes.',
        'Omitting 6× thermal-stress microsection coupon requirements from PCB fabrication notes.'
      ]
    },
    {
      id: 'msl-reflow-soldering',
      title: 'MSL (J-STD-020) & Space Soldering (J-STD-001)',
      badge: 'J-STD-020 · J-STD-033 · J-STD-001ES · Popcorning',
      eyebrow: 'TUTORIAL 16 · MOISTURE SENSITIVITY & REFLOW ASSEMBLY',
      headline: 'MSL 1–6 floor life, popcorning physics, dry-pack baking & J-STD-001 Space Addendum controls',
      intro: 'Plastic-encapsulated parts and polymer/organic packages absorb ambient moisture. During reflow (215–260 °C), trapped water flashes to steam—causing internal delamination ("popcorning") and bond-wire lift. J-STD-020 (classification), J-STD-033 (handling/baking), and J-STD-001 (soldering) prevent these latent assembly defects.',
      principles: [
        { label: 'MSL 1–6 Floor Life (IPC/JEDEC J-STD-020)', detail: 'Rated at ≤30 °C / 60% RH: MSL 1 = Unlimited; MSL 2 = 1 year; MSL 2A = 4 weeks; MSL 3 = 168 hr; MSL 4 = 72 hr; MSL 5 = 48 hr; MSL 5A = 24 hr; MSL 6 = Mandatory Bake-Before-Use. Higher peak classification temperature T_c (245–260 °C Pb-free vs. 220–235 °C SnPb) sharply raises steam-pressure delamination risk.' },
        { label: 'Popcorning & C-SAM Delamination Physics', detail: 'Ambient moisture diffuses into epoxy mold compound and BT/ABF BGA substrates, condensing along the die paddle and die-attach adhesive. Above 215 °C during reflow, trapped water flashes into steam (~1,000× volume expansion), buckling the leadframe paddle, cracking mold compound, and lifting gold wire-bond balls—seen on C-SAM as red phase-inverted reflections.' },
        { label: 'Dry-Cabinet Storage vs. 125 °C Bake Trade-Off (J-STD-033)', detail: 'Expired floor life requires baking (e.g., 125 °C for 24–48 hr, 90 °C/<5% RH, or 40 °C/<5% RH dry cabinet), or clock pausing inside <5% RH / ≤10% RH dry cabinets per J-STD-033 Table 7-1. However, repeated 125 °C air-oven bakes oxidize leads, cure/degrade standard plastic carrier reels (>60 °C warpage!), and grow brittle Cu-Sn intermetallics that ruin wettability.' },
        { label: 'J-STD-001ES Space Alloy & Mixed-Metallurgy Guardrails', detail: 'Space Addendum (ES) forbids pure tin (<3% Pb) terminations to stop tin whiskers. Never blindly mix SAC305 Pb-free BGA balls (217 °C liquidus) onto a Sn63Pb37 reflow profile (215–225 °C peak)—backward assembly can create uncollapsed cold "head-in-pillow" joints unless balls are reballed or thermally verified per GEIA-STD-0006.' },
        { label: 'Gold Embrittlement & Dynamic Degolding (J-STD-001ES)', detail: 'Dissolving ≥3–4 wt% gold into Sn63Pb37 solder precipitates embrittling AuSn₄ intermetallic needles throughout the fillet, failing −55/+125 °C orbital thermal cycling. Parts with >1.25–2.5 µm Au finish (flatpacks, RF connectors, hermetic leads) require two-step dynamic solder-pot gold removal before board placement.' },
        { label: 'Ionic Cleanliness, SIR & BGA/QFN X-Ray Acceptance', detail: 'Spaceflight bars unverified "no-clean" flux assumptions: J-STD-001ES demands qualified cleaning, Ion Chromatography + ROSE validation, and ≥10⁸ Ω Surface Insulation Resistance (SIR) per IPC-TM-650 2.6.3.7, plus 100% BGA/QFN X-ray inspection (<25–30% voiding in solder balls and thermal pads).' }
      ],
      keyNumbers: [
        { value: '168 hr (MSL 3)', label: 'Floor Life @ ≤30 °C / 60% RH' },
        { value: '< 5% RH', label: 'Dry-Cabinet Storage Target' },
        { value: '215–225 °C (SnPb)', label: 'Reflow Peak vs 245–260 °C Pb-Free' },
        { value: '≥ 10⁸ Ω (SIR)', label: 'Cleanliness / Flux Residue Check' }
      ],
      visualGallery: [
        {
          src: './assets/msl_floor_life_cycle.jpg',
          tag: 'Floor Life Workflow',
          title: 'J-STD-020 / J-STD-033 Moisture Barrier Bag (MBB), HIC & Dry-Cabinet Loop',
          caption: 'Opening MBB starts the floor-life timer; monitor HIC spots (10% pink = bake) and pause/reset timers inside <5% RH dry cabinets.'
        },
        {
          src: './assets/msl_pf_popcorning_csam.svg',
          tag: 'Popcorning CSAM',
          title: 'Properly Dried PEM Package vs. Reflow Steam Pressure Delamination & Ball Lift',
          caption: 'Cross-section contrasting intact silicon die/paddle against steam-void buckling, bottom-cracking, and lifted wire bonds at >215 °C.'
        },
        {
          src: './assets/msl_pf_reflow_profiles.svg',
          tag: 'Reflow & Space Rules',
          title: 'Sn63Pb37 Flight Reflow Profile (215–225 °C) vs. SAC305 Mixed-Alloy & Over-Bake Traps',
          caption: 'Temperature-time profiles with ramp ≤3 °C/s, TAL 45–75 s, and J-STD-001ES cleanliness, reballing, and <25–30% X-ray void limits.'
        },
        {
          src: './assets/jstd001_pf_bga_conformal.jpg',
          tag: 'BGA X-Ray & Conformal',
          title: 'J-STD-001ES BGA Collapse, Thermal-Pad Voiding & Conformal Coat Coverage',
          caption: 'Acceptable symmetrical BGA solder fillets and <25% X-ray voiding vs. head-in-pillow defects, bridged balls, and dewetting under coating.'
        }
      ],
      passFailTitle: '1a-ii. Visual Pass / Fail Criteria — MSL Handling, Popcorning, Reflow & BGA X-Ray',
      passFailPlates: [
        {
          category: 'Dry-Pack & HIC',
          clause: 'J-STD-033D §3–§4',
          fabOrigin: 'Receiving & Stockroom Dry-Cabinet Control',
          src: './assets/msl_floor_life_cycle.jpg',
          title: 'Pass / Fail: Moisture Barrier Bag (MBB) Seal, HIC Card & Floor-Life Tracking',
          passCriteria: 'Intact vacuum-sealed MBB with blue (<5% / <10%) Humidity Indicator Card (HIC) spots upon opening; cumulative floor-life log within MSL limit or stored <5% RH.',
          failCriteria: 'Punctured/re-taped MBB, pink 10% HIC indicator spot upon receipt, or unlogged ambient factory exposure exceeding 24–168 hr before reflow.'
        },
        {
          category: 'Package Integrity',
          clause: 'J-STD-020 / MIL-STD-883 TM 2030',
          fabOrigin: 'C-SAM Acoustic & Molded PEM Cross-Section',
          src: './assets/msl_pf_popcorning_csam.svg',
          title: 'Pass / Fail: Intact Die/Paddle vs. Reflow Steam Delamination ("Popcorning")',
          passCriteria: 'Tight C-SAM acoustic coupling across die attach and paddle interface after 3× reflow simulation; zero mold-to-lead delamination or wire lift.',
          failCriteria: 'Bright phase-inverted red C-SAM echoes around die paddle/lead fingers, package bulge, bottom-side craze cracks, or lifted ball bonds post-reflow.'
        },
        {
          category: 'Reflow Profile',
          clause: 'J-STD-001ES / GEIA-STD-0006',
          fabOrigin: 'Oven Profiling, Alloy Purity & Flux Cleanliness',
          src: './assets/msl_pf_reflow_profiles.svg',
          title: 'Pass / Fail: Sn63Pb37 Flight Profile vs. Mixed SAC305 & Over-Bake Failure',
          passCriteria: 'Verified K-type thermocouple board profile (≤3 °C/s ramp, 215–225 °C SnPb peak, 45–75 s TAL), ≥3% Pb solder terminations, washed SIR ≥10⁸ Ω.',
          failCriteria: 'Unreballed SAC305 BGA run at 215 °C SnPb profile (cold joints), running ≥250 °C peak on SnPb-rated PEMs, or excessive 125 °C air-baked non-wetting leads.'
        },
        {
          category: 'BGA / QFN X-Ray',
          clause: 'IPC-A-610 / J-STD-001ES',
          fabOrigin: 'Post-Reflow Radiographic & Conformal Inspection',
          src: './assets/jstd001_pf_bga_conformal.jpg',
          title: 'Pass / Fail: BGA Sphere Collapse, Void Area & Conformal Coat Integrity',
          passCriteria: 'Uniform spherical-oval BGA X-ray shadow, centered aligned balls, void area <25% in single ball (<30% QFN thermal pad), uniform pin-hole-free coat.',
          failCriteria: 'Uncollapsed "snowman" / head-in-pillow BGA joints, solder voids >25–30% at corner/thermal balls, flux residues beneath BGA, or uncoated sharp lead tips.'
        }
      ],
      families: [
        {
          title: 'MSL 1–6 Classification & Floor-Life Timers (J-STD-020 / J-STD-033)',
          methods: [
            { label: 'MSL Floor Life Cheat Sheet', action: 'cheatsheet', value: 'msl' },
            { label: 'Failure-Test Matcher (Popcorning)', action: 'matcher', value: 'popcorning' }
          ],
          stress: 'Moisture saturation at 85 °C/85% RH or 30 °C/60% RH followed by 3× reflow thermal shock at classification temperature (T_c = 220–260 °C).',
          catches: 'Delamination along die attach, Cu leadframe paddle, and top-of-die passivation in QFPs, QFNs, BGAs, and optical couplings.',
          whenToUse: 'Every plastic IC, discrete PEM, laminate BGA, or moisture-sensitive inductor/oscillator delivered for SMT assembly.'
        },
        {
          title: 'Dry-Cabinet Recovery vs. 125 °C Air-Oven Baking (J-STD-033)',
          methods: [
            { label: 'MSL Floor Life Cheat Sheet', action: 'cheatsheet', value: 'msl' },
            { label: 'BOM Risk Auditor', action: 'bom' }
          ],
          stress: 'Long high-temperature oxidation (125 °C air oven consumes solderability life budget via IMC growth and Cu₂O/SnO₂ formation) vs. benign ambient-temperature dehydration (<5% RH dry cabinet or N₂ purge).',
          catches: 'Dewetted/non-wetting SMT fillets caused by baking sensitive Matte-Sn, NiPdAu, or thin-SnPb parts repeatedly at 125 °C without solderability margin.',
          whenToUse: 'Use J-STD-033 Tables 4-1 to 4-3 and the built-in interactive MSL Calculator below; prefer <5% RH cabinets or 40 °C low-temp carriers before 125 °C air ovens.'
        },
        {
          title: 'J-STD-001ES Sn63Pb37 Reflow & Mixed SAC305 Reballing (GEIA-STD-0006)',
          methods: [
            { label: 'IPC / Space Cheat Sheet', action: 'cheatsheet', value: 'ipc' },
            { label: '883 TM 2003 (Solderability)', action: 'method', std: 'MIL-STD-883', q: '2003' }
          ],
          stress: 'Liquidus gap between Sn63Pb37 paste (183 °C) and Pb-free SAC305 BGA spheres (217 °C) plus high-peak backward-compatible reflow thermal shock on PCB laminate z-axis expansion.',
          catches: 'Head-in-Pillow (HiP) open-after-thermal-cycle BGA corners, tin-whisker-prone pure Sn leads, and plated-through-hole barrel cracks on thick space PCBs.',
          whenToUse: 'Whenever COTS/industrial Pb-free QFNs, BGAs, or chip components are adapted onto SnPb spaceflight PCA assemblies.'
        },
        {
          title: 'Gold Embrittlement Removal (Dynamic Pre-Tinning / Degolding)',
          methods: [
            { label: 'IPC / Space Cheat Sheet', action: 'cheatsheet', value: 'ipc' },
            { label: '883/750 Screening Cheat Sheet', action: 'cheatsheet', value: 'screening' }
          ],
          stress: 'Gold dissolves rapidly into molten tin-lead solder during wave or reflow; once dissolved Au concentration in the joint exceeds ~3–4 wt%, brittle AuSn₄ plates precipitate during cooldown.',
          catches: 'Catastrophic brittle fillet fracture along ceramic flatpack gullwings or leadless chip carrier castellations during vibration and thermal cycling.',
          whenToUse: 'Mandatory on all gold-plated leads (>1.25 µm / 50 µin Au) and thick ENIG/ENEPIG PCB pads—note thin Flash ENIG (<0.12 µm Au) does NOT require degolding.'
        },
        {
          title: 'Post-Reflow Cleaning, Ion Chromatography (IC) & SIR (J-STD-001ES)',
          methods: [
            { label: 'IPC / Space Cheat Sheet', action: 'cheatsheet', value: 'ipc' },
            { label: 'Standards Equivalency Matrix', action: 'equivalency' }
          ],
          stress: '85 °C / 85% RH / bias Surface Insulation Resistance (SIR) testing detects hygroscopic halide activators and organic acids trapped beneath low-standoff QFNs, LGAs, and 0402 arrays.',
          catches: 'Electrochemical migration (ECM), conductive anodic filaments (CAF), tin/silver dendrites, and conformal coating delamination/blistering in humid ground testing.',
          whenToUse: 'Every spaceflight PCA line qualification and objective evidence check per J-STD-001 §8 and J-STD-001ES §8.'
        },
        {
          title: 'BGA / QFN X-Ray Voiding & C-SAM Destructive Moisture Screening',
          methods: [
            { label: '883 TM 2012 (X-Ray)', action: 'method', std: 'MIL-STD-883', q: '2012' },
            { label: '883 TM 2030 (Ultrasonic C-SAM)', action: 'method', std: 'MIL-STD-883', q: '2030' }
          ],
          stress: '2D oblique/microfocus X-ray measures solder collapse, bridging, and via-wicking voids; 15–50 MHz C-SAM ultrasound resolves internal resin-to-die delamination invisible from outside.',
          catches: 'Overheating QFN thermal pads (>25–30% voiding), non-wetting BGA perimeter pads, and invisible popcorning delaminations.',
          whenToUse: '100% X-ray on bottom-terminated packages (BGA/QFN/LGA) post-reflow and C-SAM sampling during PEM upscreening or MRB teardowns.'
        }
      ],
      comparisonTitle: '1b. Moisture Sensitivity, Baking & Space Soldering Control Matrix',
      comparisonCols: ['Standard / Level', 'Scope / Rating', 'Limits & Physical Mechanism', 'Flight / J-STD-001ES Requirement', 'Engineering Trap & Mitigation'],
      comparisonMatrix: [
        { category: 'MSL 1–2A', param: 'Unconstrained / Long Floor', spec27: 'MSL 1 (Unlim), 2 (1 yr), 2A (4 wk @ ≤30 °C/60% RH)', classB: 'Low moisture diffusivity (small mold body or hermetic)', classS: 'Hermetic ceramic (MIL-PRF-38535 Class Q/V) = inherent MSL 1', severity: 'Low Risk', severityTone: 'process', delta: 'Hermetic MIL-PRF packages are impervious to internal popcorning, but still control pre-reflow storage cleanliness.' },
        { category: 'MSL 3–4', param: 'Standard Large PEM / BGA', spec27: 'MSL 3 (168 hr), MSL 4 (72 hr @ ≤30 °C/60% RH)', classB: 'Larger die paddle traps vapor; crack risk >215 °C peak', classS: 'Strict MBB + HIC inspection; pause timer in <5% RH cabinet', severity: 'Medium-High', severityTone: 'design', delta: 'High-bay labs above 60% RH cut 168 hr floor life roughly in half! Log both temp and RH at rack level.' },
        { category: 'MSL 5–6', param: 'Critical / Thick BT BGAs', spec27: 'MSL 5 (48 hr), 5A (24 hr), MSL 6 (Bake Before Use)', classB: 'Thin/thick organic interposers absorb moisture rapidly', classS: 'Bake right before SMT placement; never rely on vendor bag time alone', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'MSL 6 parts ALWAYS require baking per label duration even straight out of an unopened vendor MBB.' },
        { category: 'Dry vs. Bake', param: 'J-STD-033B/D Recovery', spec27: '125 °C (4–48 hr) vs. 90 °C (9–72 hr) vs. 40 °C (days)', classB: '125 °C grows Cu-Sn / Ni-Sn IMCs and oxidizes finishes', classS: 'Limit cumulative 125 °C air-bake time (≤96 hr) or bake in N₂', severity: 'Solderability Risk', severityTone: 'design', delta: 'Never put standard polystyrene/PET carrier reels into a 125 °C oven—carriers melt/warp above ~60 °C!' },
        { category: 'SnPb vs. SAC305', param: 'J-STD-001ES Alloy Rule', spec27: 'Sn63Pb37 (183 °C) vs. SAC305 Pb-free (217 °C)', classB: 'Pure Sn grows whiskers; unmelted SAC balls cause cold joints', classS: 'Mandate ≥3% Pb finishes; hot solder dip or reball per GEIA-STD-0006', severity: 'Mission Blocker', severityTone: 'blocker', delta: 'Reflowing a Pb-free SAC305 BGA at 215 °C fails to wet the ball above 217 °C—reball or process-qualify!' },
        { category: 'Gold Limits', param: 'J-STD-001ES §4.5 Degold', spec27: 'Au plating >1.25–2.5 µm dissolved in SnPb fillet', classB: '≥3–4 wt% Au forms brittle AuSn₄ platelet planes', classS: 'Mandatory two-pot dynamic degold prior to flight assembly', severity: 'Brittle Fracture', severityTone: 'blocker', delta: 'Wait before degolding PCB ENIG pads: flash Au (<0.12 µm) already stays well below 0.5 wt% Au in solder joints.' },
        { category: 'Clean & X-Ray', param: 'SIR & Thermal Pad Voids', spec27: 'J-STD-001ES §8 & IPC-A-610 Class 3', classB: 'Halide residues migrate under bias; voids overheat die', classS: 'SIR ≥10⁸ Ω + IC/ROSE wash verify + <25–30% BGA/QFN voids', severity: 'Inspection Gate', severityTone: 'test', delta: 'Spot-cleaning with alcohol brushes pushes dissolved flux under QFNs where it cannot evaporate—wash whole assembly!' }
      ],
      inspectionTitle: '1c. PCBA Assembly & Moisture Verification Gates',
      inspectionCols: ['Assembly Phase & Gate', 'Physical Risk / Defect', 'Commercial / Class 2 Practice', 'Space Flight (J-STD-001ES / J-STD-033)', 'Engineering Rationale'],
      inspectionMatrix: [
        { phase: 'Incoming MBB', feature: 'Vacuum Bag & HIC Audit', physicalDelta: 'Pinholes in barrier bags let ambient 50–70% RH saturate components in transit', insp27: 'Accept unopened bag on visual check only', insp981: 'Verify vacuum seal + inspect HIC upon opening (if ≥10% pink or bag unsealed, bake + reseal)', why: 'Caught compromised stock before floor-life clock starts.' },
        { phase: 'Floor-Life Tracking', feature: 'Stop-Clock & Dry Cabinet', physicalDelta: 'SMT feeder setup + idle weekends silently exhaust MSL 3/4 budgets', insp27: 'Write open date in marker on bin', insp981: 'Barcode traveler tracking open minutes; pause timer inside <5% RH (<5 min recovery) N₂/desiccant cabinet', why: 'Extends effective floor life indefinitely when idle under <5% RH (per J-STD-033).' },
        { phase: 'Pre-Tinning & BGA', feature: 'Degold & Reball Check', physicalDelta: 'Pure Sn whiskers, >3 wt% AuSn₄ brittleness, or unmelted SAC305 BGA spheres', insp27: 'Place factory COTS matte-Sn & SAC305 as supplied', insp981: 'Hot-solder dip Matte-Sn & thick-Au leads (≥3% Pb SnPb); reball SAC305 BGAs or verify backward-compat profile', why: 'Prevents catastrophic thermal-cycle fractures and tin-whisker shorts in flight.' },
        { phase: 'Reflow Profiling', feature: 'Ramp, Peak & Voiding', physicalDelta: 'Ramp >3 °C/s thermal-shocks MLCCs; peak <215 °C chills large BGAs; >240 °C cooks PEMs', insp27: 'Standard 245 °C universal Pb-free oven zone recipe', insp981: 'Board-specific K-type TC profile: ramp 1–3 °C/s, SnPb peak 215–225 °C, TAL 45–75 s, 100% BGA/QFN X-ray (<25% voids)', why: 'Balances full SnPb wetting against MLCC cracking and PEM vapor pressure.' },
        { phase: 'Post-Wash Clean', feature: 'ROSE, IC & SIR Evidence', physicalDelta: 'Ionic flux under low-standoff QFNs triggers dendritic shorting in pre-launch testing', insp27: 'No-clean flux left unwashed', insp981: '100% aqueous/semi-aqueous wash + Ion Chromatography + quarterly SIR witness coupon (≥10⁸ Ω)', why: 'Guarantees zero ionic bridging before conformal coating seals residues permanently.' }
      ],
      caseStudiesTitle: '1e. Real-World MSL, Reflow & Gold Embrittlement Case Studies',
      caseStudyFromLabel: 'Defect & Root Cause: ',
      caseStudyToLabel: 'Corrective Action & Fix: ',
      caseStudiesCols: ['Step / Parameter', 'Failing Assembly Condition', 'Corrected J-STD-033 / 001ES Control', 'Program & Yield Impact'],
      caseStudies: [
        {
          tabLabel: 'Case 1: Popcorning BGA',
          title: 'Case 1: Plastic PBGA-256 Ball-Lift Popcorning From Expired MSL 3 Bag',
          visual: { src: './assets/msl_pf_popcorning_csam.svg', title: 'Reflow Steam-Pocket Delamination & Ball Lift Under Die Paddle', caption: 'C-SAM exposed bright red phase-inverted voids beneath the PBGA substrate after expired parts hit 225 °C.' },
          baselineSummary: 'MSL 3 PBGA-256 tray sat on the SMT kitting cart for 11 days (~264 hr vs. 168 hr limit) before second-side reflow. Post-reflow boundary scan showed intermittent opens on 3 of 10 flight boards.',
          targetSummary: 'Implemented J-STD-033 barcode floor-life tracking, moved idle feeders into <5% RH dry cabinets, and baked affected stock at 125 °C for 24 hr (validated via C-SAM on 5 witness units).',
          impacts: [
            { value: '264 hr > 168', label: 'Expired MSL 3 Clock' },
            { value: '30% Flight', label: 'Board Boundary Failures' },
            { value: '24 hr @ 125 °C', label: 'J-STD-033 Bake Recovery' },
            { value: '0% Post-Fix', label: 'Delamination Escapes' }
          ],
          changes: [
            { tag: 'Moisture', subsystem: 'Floor-Life & Storage', from27: 'Unlogged 11-day open bench exposure prior to 2nd reflow.', to981: 'Dry cabinet (<5% RH) staging + mandatory 24 hr 125 °C bake.', impact: 'Restored 100% continuity and zero C-SAM delamination.' }
          ]
        },
        {
          tabLabel: 'Case 2: SAC305 / SnPb Cold BGA',
          title: 'Case 2: Uncollapsed SAC305 Pb-Free BGA Balls Run at 215 °C SnPb Profile',
          visual: { src: './assets/msl_pf_reflow_profiles.svg', title: 'Sn63Pb37 (183 °C) vs. SAC305 (217 °C) Melting Point Gap', caption: 'Running 217 °C SAC305 balls through a 215 °C SnPb reflow peak fails to fully melt the upper sphere.' },
          baselineSummary: 'A COTS automotive DDR4 memory (SAC305 balls, 217 °C liquidus) was placed directly onto Sn63Pb37 paste using a 216 °C flight oven profile. Boards passed room ATE, then opened completely during −55/+105 °C thermal shock.',
          targetSummary: 'Qualified GEIA-STD-0006 third-party Sn63Pb37 laser/stencil reballing followed by 100% X-ray void/collapse verification and cross-sectioning of witness coupons.',
          impacts: [
            { value: '217 °C SAC', label: 'Unmelted Ball Liquidus' },
            { value: '216 °C Oven', label: 'SnPb Profile Mismatch' },
            { value: '100% SnPb', label: 'GEIA-STD-0006 Reball' },
            { value: '1,000 Cyc', label: 'Thermal Shock Pass' }
          ],
          changes: [
            { tag: 'Metallurgy', subsystem: 'BGA Ball Alloy', from27: 'Placed SAC305 balls directly on SnPb paste at 216 °C peak.', to981: 'Reballed BGA to Sn63Pb37 (183 °C liquidus) + X-ray verify.', impact: 'Achieved uniform SnPb metallurgy and passed full flight qualification.' }
          ]
        },
        {
          tabLabel: 'Case 3: Gold Embrittlement',
          title: 'Case 3: AuSn₄ Embrittlement Fracture on Un-Degolded Ceramic Flatpack Leads',
          visual: { src: './assets/jstd001_pf_bga_conformal.jpg', title: 'Dynamic Pre-Tinning Requirement vs. Fragile Intermetallic Fillets', caption: 'Thick >2.5 µm gold finish dissolved into SnPb fillets creates brittle planes unless dynamically degolded.' },
          baselineSummary: 'Spaceflight QFP-64 ceramic flatpack (2.8 µm soft Au over Ni) was hand-soldered directly without pre-tinning. Micro-section showed shiny gray planar cracks snapping along the gullwing heel after random vibration.',
          targetSummary: 'Enforced J-STD-001ES §4.5 two-pot dynamic solder-pot gold removal (Sn63Pb37 @ 245 °C, scrupulously maintaining pot Au <0.3 wt%) prior to lead forming and flight soldering.',
          impacts: [
            { value: '2.8 µm Au', label: 'Excess Gold Finish' },
            { value: '> 4 wt% Au', label: 'Brittle AuSn₄ Threshold' },
            { value: '2-Pot Dip', label: 'Dynamic Degold Process' },
            { value: '< 1% Au', label: 'Clean Ductile Fillet' }
          ],
          changes: [
            { tag: 'Plating', subsystem: 'Flatpack Lead Prep', from27: 'Soldered thick-Au leads directly without gold removal.', to981: 'Two-step dynamic solder-pot degolding + coupon micro-section.', impact: 'Eliminated brittle heel fractures under 20 Grms space launch vibe.' }
          ]
        }
      ],
      hasMslCalc: true,
      decisionRows: [
        { scenario: 'MSL 3 IC bag opened 10 days ago in a 50% RH lab', cite: 'Floor life (168 hr) expired — use Interactive Calculator below per J-STD-033', phase: 'PCBA Assembly', pitfall: 'Reflowing expired MSL parts causes latent internal C-SAM delamination.', action: 'cheatsheet', value: 'msl' },
        { scenario: 'Verify spaceflight soldering, degolding & SIR cleanliness requirements', cite: 'J-STD-001 + Space Addendum (J-STD-001ES) & IPC-A-610', phase: 'PCBA Assembly', pitfall: 'Using commercial Class 2 or unverified no-clean flux without SIR data.', action: 'cheatsheet', value: 'ipc' },
        { scenario: 'Incorporate Pb-free COTS BGA/QFN into a Sn63Pb37 space build', cite: 'GEIA-STD-0006 Hot Solder Dip / Reballing & GEIA-STD-0005-2', phase: 'Parts / M&P', pitfall: 'Running SAC305 BGA spheres through a 215 °C SnPb peak (cold joints).', action: 'bom' },
        { scenario: 'Qualify internal PEM die/paddle bond integrity after reflow', cite: 'MIL-STD-883 TM 2030 (Ultrasonic C-SAM) & J-STD-020', phase: 'PEM Upscreen', pitfall: 'Assuming external plastic looks fine when internal paddle delaminated.', action: 'method', std: 'MIL-STD-883', q: '2030' },
        { scenario: 'Inspect solder voiding beneath placed BGA & QFN thermal pads', cite: 'MIL-STD-883 TM 2012 (X-Ray) & IPC-A-610 (<25–30% limit)', phase: 'Post-Reflow', pitfall: 'Placing open thermal vias beneath QFNs that wick solder into >40% voids.', action: 'method', std: 'MIL-STD-883', q: '2012' }
      ],
      pitfalls: [
        'Reflowing MSL 3–5A parts after out-of-bag floor life expired (or with a ≥10% pink HIC card) without baking per J-STD-033.',
        'Repeatedly baking parts at 125 °C in air ovens—excess thermal exposure grows brittle IMCs and ruins wettability (prefer <5% RH dry cabinets or N₂ purge).',
        'Loading standard non-high-temp plastic tape-and-reels or PET trays into a 125 °C bake oven, warping/melting carriers above 40–60 °C.',
        'Mixing unreballed SAC305 (217 °C liquidus) BGAs into a Sn63Pb37 (215–225 °C peak) reflow profile, leaving weak uncollapsed cold joints.',
        'Soldering thick gold plating (>1.25–2.5 µm Au) on flatpacks or RF pins directly without J-STD-001ES two-pot dynamic degolding.',
        'Trusting "no-clean" flux blindly on spaceflight boards without complete washing, Ion Chromatography, and ≥10⁸ Ω SIR qualification.',
        'Exceeding ≤3 °C/s reflow ramp rates on large ceramic MLCCs/inductors, cracking brittle barium-titanate terminations before solder melts.'
      ]
    },
    {
      id: 'emi-hirf-lightning',
      title: 'EMI/EMC, HIRF & Lightning (461G vs. DO-160G)',
      badge: 'MIL-STD-461G · RTCA DO-160G · CE/CS/RE/RS · Sec 20/22',
      eyebrow: 'TUTORIAL 17 · SYSTEM-LEVEL EMI, EMC, HIRF & LIGHTNING',
      headline: 'Translating MIL-STD-461G (CE/CS/RE/RS) vs. RTCA DO-160G (Sections 20–25): LISNs, HIRF & indirect lightning',
      intro: 'Military boxes/LRUs use MIL-STD-461G, while civil/commercial avionics use RTCA DO-160G Sections 15–25. Both verify that your unit neither emits excessive conducted/radiated noise nor upsets/damages under RF fields, cable-coupled transients, ESD, or indirect lightning.',
      principles: [
        { label: 'MIL-STD-461G Nomenclature', detail: 'CE = Conducted Emissions (101/102), CS = Conducted Susceptibility (101/114/115/116/118), RE = Radiated Emissions (101/102), RS = Radiated Susceptibility (101/103/105).' },
        { label: 'DO-160G Sections 20, 21 & 22', detail: 'Sec 21 ≈ CE/RE (Emissions); Sec 20 ≈ CS114 + RS103 (RF Susceptibility / HIRF); Sec 22 = Indirect Lightning induced transients (pin injection & cable bundle waveforms).' },
        { label: 'Test Setup Governs Results', detail: 'Copper ground-plane bonding (≤2.5 mΩ), 50 µH LISNs (461G) vs. 5 µH LISNs (DO-160G), 360° shielded backshells, and common-mode choke placement decide pass/fail.' }
      ],
      keyNumbers: [
        { value: '50 µH vs 5 µH LISN', label: '461G vs DO-160G Line Impedance' },
        { value: '10 kHz–200 MHz', label: 'CS114 Bulk Cable Injection' },
        { value: '≤ 2.5 mΩ Bond', label: 'Chassis-to-Ground-Plane Strap' },
        { value: '360° Backshell', label: 'Shield Termination Rule (No Pigtails)' }
      ],
      families: [
        {
          title: 'Conducted & Radiated Emissions/Susceptibility (461G)',
          methods: [
            { label: '461G RE102 (Rad Emissions)', action: 'method', std: 'MIL-STD-461G', q: 'RE102' },
            { label: '461G CS114 (Bulk Cable Inj)', action: 'method', std: 'MIL-STD-461G', q: 'CS114' },
            { label: '461G CE102 (Power Leads)', action: 'method', std: 'MIL-STD-461G', q: 'CE102' }
          ],
          stress: 'Power-lead switching noise (10 kHz–10 MHz CE102), 10 kHz–200 MHz bulk cable RF injection (CS114), and 10 kHz–18 GHz radiated fields (RE102/RS103).',
          catches: 'Unfiltered DC-DC switching harmonics, noisy clock edges radiating from unshielded cables, and common-mode analog upsets.',
          whenToUse: 'Apply 461G for DoD/space/military LRUs; tailor limits to platform (Navy, Air Force, Army, Space).'
        },
        {
          title: 'Avionics HIRF & Indirect Lightning (RTCA DO-160G)',
          methods: [
            { label: 'DO-160G Sec 20 (HIRF/RF)', action: 'method', std: 'RTCA DO-160G', q: 'Section 20' },
            { label: 'DO-160G Sec 22 (Lightning)', action: 'method', std: 'RTCA DO-160G', q: 'Section 22' },
            { label: 'Equivalency Matrix', action: 'equivalency', value: '' }
          ],
          stress: 'High-Intensity Radiated Fields (HIRF, Sec 20) and multiple-stroke/multiple-burst lightning waveforms (Sec 22: Pin Injection & Cable Bundle).',
          catches: 'Undersized TVS clamps, PCB trace arcing, and FPGA/processor resets during lightning transients.',
          whenToUse: 'Mandatory for FAA/EASA civil avionics; specify exact equipment Category (e.g., Cat A3J3L3).'
        },
        {
          title: 'Damped Sinusoid & Bulk Transient Immunity (CS115 / CS116)',
          methods: [
            { label: '461G CS115 (Impulse)', action: 'method', std: 'MIL-STD-461G', q: 'CS115' },
            { label: '461G CS116 (Damped Sine)', action: 'method', std: 'MIL-STD-461G', q: 'CS116' }
          ],
          stress: 'Fast 5 A / 2 ns rise-time cable impulses (CS115) and 10 kHz–100 MHz damped sinusoidal transients (CS116).',
          catches: 'Latching/resetting digital interfaces and TVS clamping overshoot due to trace inductance.',
          whenToUse: 'Place TVS diodes and common-mode chokes right at the connector bulkhead.'
        },
        {
          title: 'Grounding, LISNs & 360° Shield Termination',
          methods: [
            { label: 'Equivalency Matrix', action: 'equivalency', value: '' }
          ],
          stress: 'High-frequency return-path inductance and common-mode input filter resonance with the LISN.',
          catches: 'Pigtail shield antennas leaking MHz–GHz noise and input-filter instability on 50 µH vs. 5 µH LISNs.',
          whenToUse: 'Always terminate cable shields 360° to conductive EMI backshells and verify Middlebrook filter damping.'
        }
      ],
      decisionRows: [
        { scenario: 'Military LRU power-line & RF cable immunity', cite: 'MIL-STD-461G CE102, CS114, RE102, RS103', phase: 'Box Qual', pitfall: 'Testing without flight-representative harness shielding & 360° backshells.', action: 'method', std: 'MIL-STD-461G', q: 'CS114' },
        { scenario: 'Commercial/civil avionics lightning & HIRF', cite: 'RTCA DO-160G Section 20 (RF) & Section 22 (Lightning)', phase: 'Box Qual', pitfall: 'Omitting pin-injection vs. cable-bundle TVS energy margin.', action: 'method', std: 'RTCA DO-160G', q: 'Section 22' }
      ],
      pitfalls: [
        'Confusing MIL-STD-461G (50 µH LISN) with DO-160G (5 µH LISN) input filter damping.',
        'Using pigtail shield drains instead of 360° EMI backshell terminations (ruins RE102/CS114/Sec 22).',
        'Forgetting to test both Pin Injection (damage) and Cable Bundle (upset) in DO-160G Sec 22.',
        'Placing TVS protection far from the connector bulkhead, letting transient energy couple onto adjacent PCB traces.'
      ]
    },
    {
      id: 'dpa-1580',
      title: 'Destructive Physical Analysis (MIL-STD-1580)',
      badge: 'MIL-STD-1580 · S-311-M-70 · Cross-Section · Bond Pull',
      eyebrow: 'TUTORIAL 18 · DESTRUCTIVE PHYSICAL ANALYSIS (DPA)',
      headline: 'When lot DPA is required, what each step inspects, and how to disposition DPA findings',
      intro: 'Electrical testing and 100% screening cannot see internal workmanship defects such as thin MLCC margins, die-attach voids, weak wire bonds, or contaminated cavity gas. Destructive Physical Analysis (MIL-STD-1580 / NASA S-311-M-70) sacrifices a small lot sample to verify internal construction.',
      principles: [
        { label: 'When DPA Is Mandatory', detail: 'NASA EEE-INST-002 requires lot DPA for Level 1/2 parts (or when upscreening) unless covered by an approved QML-V/JANS/Level T QCI exemption.' },
        { label: 'Strict DPA Sequence', detail: '1) External Visual & Hermetic Seal. 2) RGA (TM 1018) & PIND (TM 2020) BEFORE opening! 3) CSAM / X-Ray. 4) Decapsulation / Delid. 5) Internal Visual & SEM. 6) Bond Pull / Die Shear. 7) Cross-Sectioning (MLCCs, tantalum, discretes).' },
        { label: 'Lot Dispositioning', detail: 'A single major DPA defect (e.g., <50% die-attach wetting, lifted bond, internal MLCC delamination) rejects the lot for flight unless engineering root-cause & 100% non-destructive screening prove containment.' }
      ],
      keyNumbers: [
        { value: 'RGA Before Delid', label: 'Preserves Cavity Gas Sample' },
        { value: '≤ 5,000 ppm H₂O', label: 'Hermetic RGA Moisture Limit' },
        { value: '≥ 2.5–3.0 gf', label: 'Typical 1-mil Au Bond Pull' },
        { value: '0 Delaminations', label: 'MLCC / PEM CSAM & Section' }
      ],
      families: [
        {
          title: 'Active & Hybrid DPA: RGA, Internal Visual, Bond Pull & Die Shear',
          methods: [
            { label: '883 TM 2011 (Bond Strength)', action: 'method', std: 'MIL-STD-883', q: '2011' },
            { label: '883 TM 2019 (Die Shear)', action: 'method', std: 'MIL-STD-883', q: '2019' },
            { label: '883 TM 1018 (RGA)', action: 'method', std: 'MIL-STD-883', q: '1018' }
          ],
          stress: 'Mass-spectrometry gas analysis (RGA), mechanical lid removal, wire-bond pull to destruction (TM 2011), and die shear (TM 2019).',
          catches: 'Au-Al Kirkendall voiding ("purple plague"), >50% die-attach voids, bond-pad corrosion, and >5,000 ppm H₂O inside sealed packages.',
          whenToUse: 'Always review DPA reports before releasing upscreened or Level 1/2 lots from stock.'
        },
        {
          title: 'Passive DPA: MLCC, Tantalum & Resistor Cross-Sectioning',
          methods: [
            { label: '123 Screening Guide', action: 'guide', value: 'prf123' },
            { label: '32535 Screening Guide', action: 'guide', value: 'prf32535' }
          ],
          stress: 'Epoxy potting, progressive grinding/polishing, and optical/SEM cross-sectioning across orthogonal planes.',
          catches: 'MLCC dielectric voids, thin end/side margins, delamination, and termination barrier gaps.',
          whenToUse: 'Mandatory when upscreening MIL-PRF-55681 CDRs or Level 2 MLCCs.'
        },
        {
          title: 'PEM DPA: CSAM + Acid Decapsulation',
          methods: [
            { label: '883 TM 2010 (Internal Vis)', action: 'method', std: 'MIL-STD-883', q: '2010' }
          ],
          stress: 'Scanning Acoustic Microscopy (CSAM) for mold-to-leadframe delamination followed by fuming nitric/sulfuric acid decapsulation.',
          catches: 'Popcorning delaminations, wire sweep, and counterfeit/remarked dies.',
          whenToUse: 'Required for all Class N / COTS PEMs evaluated under EEE-INST-002.'
        },
        {
          title: 'Lot Homogeneity & Defect Dispositioning',
          methods: [
            { label: 'BOM Pedigree Auditor', action: 'bom', value: '' }
          ],
          stress: 'Date-code/wafer-lot traceability verification and statistical sample sizing per MIL-STD-1580.',
          catches: 'Mixed date codes hidden in a single reel where DPA only tested one sub-lot.',
          whenToUse: 'Verify the DPA sample matches the exact date/lot code on the flight reel.'
        }
      ],
      decisionRows: [
        { scenario: 'Upscreening a QML-Q IC or JANTXV discrete for Spaceflight Level 1', cite: 'Lot DPA per MIL-STD-1580 + PIND/X-Ray/Burn-In', phase: 'Parts Qual', pitfall: 'Skipping DPA because the vendor shipped a standard CoC.', action: 'method', std: 'MIL-STD-883', q: '2011' },
        { scenario: 'Verify internal construction of a Class 1 MLCC lot', cite: 'MIL-STD-1580 MLCC DPA (Cross-section + CSAM)', phase: 'Receiving / QA', pitfall: 'Accepting un-sectioned 55681 lots without delamination checks.', action: 'guide', value: 'prf123' }
      ],
      pitfalls: [
        'Performing decapsulation BEFORE RGA or hermetic seal testing (destroys the cavity gas sample!).',
        'Allowing mixed date/lot codes in a single flight lot—DPA only validates the single homogeneous lot sampled.',
        'Accepting DPA reports without verifying sample size against MIL-STD-1580 tables.',
        'Ignoring minor bond-pull failure modes (e.g., heel break vs. bond lift) when dispositioning marginal lots.'
      ]
    },
    {
      id: 'esd-hbm-cdm',
      title: 'ESD Physics & Controls (HBM, CDM & S20.20)',
      badge: 'TM 3015 · JS-001 · JS-002 · IEC 61000-4-2 · TLP · S20.20',
      eyebrow: 'TUTORIAL 19 · ELECTROSTATIC DISCHARGE (ESD) ENGINEERING',
      headline: 'How HBM, FICDM, IEC 61000-4-2 & TLP tests differ physically — waveforms, calibration checks, vendor qualification & ANSI/ESD S20.20 controls',
      intro: 'HBM (100 pF / 1.5 kΩ), Charged Device Model (FICDM <1 ns), and system-level IEC 61000-4-2 (150 pF / 330 Ω powered gun) inject vastly different current peaks, rise times, and energies through different silicon paths. Understanding their waveform verification tolerances, 3-unit/level vendor qualification rules, TLP latch-up design windows, and ANSI/ESD S20.20 EPA controls prevents both false qualification confidence and latent oxide damage.',
      principles: [
        { label: 'HBM Circuit & Waveform Verification (TM 3015.9 / JS-001)', detail: 'Models an unpowered pin receiving a 100 pF discharge through 1,500 Ω. Testers verify both a 0 Ω short (2 kV → 1.20–1.48 A peak, t_r 2–10 ns, decay t_d 130–170 ns) and a 500 Ω load resistor (0.88–1.20 A, t_r 5–25 ns) while bounding socket parasitic capacitance ≤10 pF.' },
        { label: 'FICDM Dead-Bug Physics & Coin Calibration (JS-002)', detail: 'Charges an unpowered package dead-bug on a field plate and discharges each pin via a pogo probe into a 1 Ω current-sensing disc resistor. Calibration uses standard 6.8 pF (4.5 A ±15% @ 500 V, t_r <250 ps) and 55 pF (18 A ±15%, t_r <350 ps) coins on a ≥4 GHz oscilloscope at ≤30% RH to avoid moisture charge bleed.' },
        { label: 'System-Level IEC 61000-4-2 vs. Component HBM', detail: 'Models a charged operator holding a metal tool touching an external connector while the PCB/box is POWERED ON: 150 pF through 330 Ω delivers 30 A in 0.8 ns at 8 kV (plus 16 A @ 30 ns, 8 A @ 60 ns verified into a 2 Ω Pellegrini target)—5.6× higher current/kV and ~24× the energy of 2 kV HBM.' },
        { label: 'Vendor Qualification Flow & Pin-Group Reduction', detail: 'Vendors stress fresh, separate 3-unit sample groups per voltage step (zero cumulative reuse, zero failures permitted) against 25 °C & 125 °C pre/post ATE specs. JS-001 replaces legacy TM 3015 N² pin-pair stress with split I/O-group matrices plus supply-to-supply ±1 zaps, cutting 624-pin FPGA zap counts >10× without masking weak paths.' },
        { label: 'TLP & VF-TLP Clamp Design Window (ANSI/ESD STM5.5.1)', detail: 'Transmission Line Pulsing injects 100 ns square pulses (VF-TLP: 1–5 ns) to map I_t2 thermal burnout and ensure the ESD clamp stays strictly inside the design window: Holding voltage V_h > 1.1×V_DD (prevents powered latch-up) while trigger V_t1 and peak V_clamp stay safely below core gate-oxide breakdown V_ox,BD.' },
        { label: 'Latent "Walking Wounded" Oxide Percolation & TDDB', detail: 'Sub-lethal CDM spikes form nanoscale SiO₂ conductive filaments without causing immediate ATE failure at 25 °C. Under orbital power bias and elevated junction temperature, Time-Dependent Dielectric Breakdown (TDDB) grows the filament into abrupt mission failure.' },
        { label: 'ANSI/ESD S20.20 Grounding & Dissipative Path', detail: 'Bonds personnel and benches identically at ground through controlled dissipation: wrist straps (0.75–35 MΩ with 1 MΩ safety resistor), footwear/flooring (<10⁹ Ω), and worksurfaces (10⁶–10⁹ Ω R_p-p / R_g) so packages bleed gently rather than arcing 20 A into <1 Ω bare metal.' },
        { label: 'Insulators, Balanced Ionization (<±35 V) & S541 Bags', detail: 'Unavoidable insulators (Kapton tape, optical covers, carrier reels) hold 2–10 kV fields that induce CDM voltage onto nearby floating pins unless separated ≥12 in or neutralized by TR53-verified ionizers (<±35 V offset balance); off-bench transit demands <50 nJ ANSI/ESD S541 metallized shield bags.' }
      ],
      keyNumbers: [
        { value: '100 pF / 1.5 kΩ', label: 'HBM Model (TM 3015 · 2–10 ns)' },
        { value: '< 1 ns · 10–30 A', label: 'FICDM Spike (JS-002 · ≥4 GHz Scope)' },
        { value: '150 pF / 330 Ω', label: 'IEC 61000-4-2 System (30 A @ 8 kV)' },
        { value: '3 Units / Level', label: 'Vendor Qual · 0 Failures (1 MΩ EPA)' }
      ],
      visualGallery: [
        {
          src: './assets/esd_pf_hbm_cdm_waveforms.svg',
          tag: 'Pulse Waveforms',
          title: 'HBM (150 ns · 1.3 A @ 2 kV) vs. Ultra-Fast CDM (<1 ns · 10–30 A Spike)',
          caption: 'Equivalent circuits and current waveforms showing why a 2,000 V HBM-rated IC can blow its core gate oxide during a 250 V CDM event.'
        },
        {
          src: './assets/esd_pf_qual_tlp_window.svg',
          tag: 'Qual & TLP Window',
          title: 'Vendor Qualification Flow (3 Units / Level) & TLP 100 ns ESD Design Window',
          caption: 'Step-by-step vendor calibration, 25/125 °C ATE, fresh 3-unit/level stress & TLP bounds (1.1×V_DD < V_h < V_t1 < V_clamp < V_ox,BD).'
        },
        {
          src: './assets/esd_pf_gate_oxide_damage.svg',
          tag: 'Die Oxide SEM',
          title: 'Intact Clamped MOS Gate Oxide vs. CDM Dielectric Rupture ("Walking Wounded")',
          caption: 'Cross-section of uniform ~2 nm SiO₂ vs. conductive percolation filament formed when <400 ps CDM current bypasses I/O clamps.'
        },
        {
          src: './assets/esd_pf_epa_workstation.svg',
          tag: 'S20.20 Bench Audit',
          title: 'Compliant S20.20 EPA Bench (<±35 V Ionizer) vs. Insulator / Pink-Poly Hazards',
          caption: 'Required 1 MΩ ground bus, 10⁶–10⁹ Ω dissipative mat, and metallized Faraday bag vs. Kapton tribocharging and pink-poly violations.'
        }
      ],
      passFailTitle: '1a-ii. Visual Pass / Fail Criteria — Waveforms, Vendor Qual, TLP Window & EPA Controls',
      passFailPlates: [
        {
          category: 'Waveform Physics',
          clause: 'TM 3015 / JS-001 vs. JS-002',
          fabOrigin: 'Silicon Clamp & CDM Discharge Model',
          src: './assets/esd_pf_hbm_cdm_waveforms.svg',
          title: 'Pass / Fail: Matching Plant Controls to HBM vs. CDM Physics',
          passCriteria: 'Explicitly verify HBM (JS-001 / TM 3015) and FICDM (JS-002) separately; enforce ≥4 GHz scope, ≤30% RH cal, and Class 0 EPA controls whenever CDM < 250 V.',
          failCriteria: 'Treating a "2 kV HBM Class 2" rating as blanket safety while exposing ungrounded packages to <1 ns, 10–30 A CDM metal-nozzle or feeder-tape discharges.'
        },
        {
          category: 'Qual & TLP Window',
          clause: 'JS-001 / JS-002 / STM5.5.1',
          fabOrigin: 'Vendor Lot Qual & Clamp Latch-Up Window',
          src: './assets/esd_pf_qual_tlp_window.svg',
          title: 'Pass / Fail: Fresh 3-Unit / Level Qual & TLP Design Window',
          passCriteria: 'Fresh 3-unit/level testing with 0 ATE failures at 25/125 °C; TLP holding voltage V_h > 1.1×V_DD (zero latch-up) and V_clamp < V_ox,BD through target I_t2.',
          failCriteria: 'Cumulative step-stressing reused ICs, testing FICDM on a 1 GHz scope or >30% RH, or allowing V_h ≤ 1.1×V_DD (post-ESD power-rail latch-up).'
        },
        {
          category: 'Gate Oxide FA',
          clause: 'MIL-STD-883 TM 5004 / SEM Stripback',
          fabOrigin: 'CMOS Gate SiO₂ & Curve-Trace Signature',
          src: './assets/esd_pf_gate_oxide_damage.svg',
          title: 'Pass / Fail: Intact Gate Oxide vs. Latent "Walking Wounded" Rupture',
          passCriteria: 'Uniform sub-nA I–V curve-trace leakage, intact ESD clamp turn-on knee, and zero pinhole craters after HF/BOE oxide stripback during failure analysis.',
          failCriteria: 'Resistive/resistive-knee I–V curve trace leakage (nA–µA shift), OBIRCH hot-spot emission on core logic, or dielectric rupture crater beneath polysilicon gate.'
        },
        {
          category: 'EPA Audit',
          clause: 'ANSI/ESD S20.20 / ESD TR53',
          fabOrigin: 'Workstation, Ionizer & Packaging',
          src: './assets/esd_pf_epa_workstation.svg',
          title: 'Pass / Fail: S20.20 Workstation & Faraday Shield Packaging',
          passCriteria: 'Daily-logged wrist strap (<35 MΩ loop), 10⁶–10⁹ Ω dissipative mat via 1 MΩ ground bus, overhead ionizer (<±35 V offset), and sealed metallized shield bags.',
          failCriteria: 'Kapton tape, plastic trays, or binder sleeves within 12 in of open ICs; bare ungrounded tweezers; or relying on non-shielding pink-poly bags alone.'
        }
      ],
      families: [
        {
          title: 'HBM Waveform Calibration & Classification (TM 3015.9 · TM 1020 · JS-001)',
          methods: [
            { label: '883 TM 3015 (HBM)', action: 'method', std: 'MIL-STD-883', q: '3015' },
            { label: '750 TM 1020 (HBM)', action: 'method', std: 'MIL-STD-750', q: '1020' },
            { label: '883/750 Screening Cheat Sheet', action: 'cheatsheet', value: 'screening' }
          ],
          stress: 'Unpowered pin-pair discharge from 100 pF through 1,500 Ω: short-wire cal requires 1.20–1.48 A @ 2 kV, t_r 2–10 ns, decay t_d 130–170 ns; 500 Ω load verifies 0.88–1.20 A and high-impedance turn-on stability with socket C_s ≤10 pF.',
          catches: 'Undersized I/O clamp diodes, ggNMOS snapback current crowding, and human-touch junction burnout (JS-001 Classes 0A–3B vs. TM 3015 Class 1–3).',
          whenToUse: 'Mandatory QML SMD classification gate—subdivide Class 1 whenever parts are <250 V Class 0A/0B, and add JS-002 because TM 3015 tests only HBM.'
        },
        {
          title: 'FICDM Dead-Bug Physics & Coin Calibration (ANSI/ESDA/JEDEC JS-002)',
          methods: [
            { label: 'Failure-Test Matcher (ESD)', action: 'matcher', value: 'ESD' },
            { label: '883/750 Screening Cheat Sheet', action: 'cheatsheet', value: 'screening' }
          ],
          stress: 'Dead-bug IC charges over a field plate and discharges each pin into a 1 Ω disc target (<400 ps rise, 10–30 A peak); shifts must verify 6.8 pF (4.5 A @ 500 V) & 55 pF (18 A @ 500 V) coins using a ≥4 GHz scope in ≤30% RH air.',
          catches: 'Core gate-oxide punch-through in <90 nm FPGAs/ADCs, mixed power-domain SiO₂ cracks, and large-package C_pkg self-capacitance spikes missed by HBM.',
          whenToUse: 'Always audit alongside HBM before SMT line setup—large ceramic/BGA packages (>20 pF) pull 2–4× more CDM current than small QFNs at the same voltage.'
        },
        {
          title: 'System-Level IEC 61000-4-2 / ISO 10605 & Powered Interface Protection',
          methods: [
            { label: 'Failure-Test Matcher (ESD)', action: 'matcher', value: 'ESD' },
            { label: 'BOM Risk Auditor', action: 'bom' }
          ],
          stress: 'POWERED-ON ESD gun (150 pF / 330 Ω, ISO 10605 also adds 330 pF / 2 kΩ) calibrated into a 2 Ω Pellegrini shunt: 8 kV contact injects 30 A in 0.8 ns plus 16 A @ 30 ns & 8 A @ 60 ns (4,800 µJ = 24× energy of 2 kV HBM!).',
          catches: 'Connector pin melt, transceiver power-rail latch-up, and board-level functional upsets when flight harnesses or ground umbilicals experience human/tool contact arcs.',
          whenToUse: 'Never trust an IC "4 kV HBM" datasheet rating for exposed I/O connectors—pair external TVS diodes (low R_dyn, low V_clamp) + 10–47 Ω isolation resistors.'
        },
        {
          title: 'Vendor Qualification Protocol, TLP Design Window & QML Change Control',
          methods: [
            { label: '883 TM 5004 (Screening)', action: 'method', std: 'MIL-STD-883', q: '5004' },
            { label: '883/750 Screening Cheat Sheet', action: 'cheatsheet', value: 'screening' }
          ],
          stress: 'Destructive 3-units-per-level stress with 0 allowed failures across room (25 °C) and hot (125 °C) ATE; TLP (100 ns) & VF-TLP (1–5 ns) sweeps verify 1.1×V_DD < V_h < V_t1 < V_clamp < V_ox,BD and thermal failure current I_t2.',
          catches: 'Cumulative step-stress oxide fatigue, CDM turn-on overshoot above gate breakdown V_ox,BD, and powered clamp latch-up (V_h ≤ V_DD); triggers re-qual on die shrinks/fab transfers.',
          whenToUse: 'Qualifying new SMD slash sheets, AEC-Q100-002/-011 COTS upscreens, or auditing supplier Product Change Notifications (PCNs).'
        },
        {
          title: 'ANSI/ESD S20.20 EPA Grounding & Dissipative Surfaces',
          methods: [
            { label: 'Failure-Test Matcher (ESD)', action: 'matcher', value: 'ESD' },
            { label: 'Standards Equivalency Matrix', action: 'equivalency' }
          ],
          stress: 'Limits voltage differential across personnel, benches, tools, and assemblies using controlled leakage resistance (10⁶–10⁹ Ω dissipative surfaces) rather than dead-short metals (<1 Ω) that provoke high-di/dt CDM sparks.',
          catches: 'Human charging >100 V during walking/seating, intermittent wrist-strap coil breaks, and rapid CDM arc-over from hard conductive metal surfaces onto charged parts.',
          whenToUse: 'Required across every bench, cleanroom kitting station, probe card fixture, and spacecraft harness integration bay under TR53 compliance audits.'
        },
        {
          title: 'Air Ionization & Process-Required Insulator Controls (STM3.1 / TR53)',
          methods: [
            { label: 'Failure-Test Matcher (ESD)', action: 'matcher', value: 'ESD' },
            { label: 'BOM Risk Auditor', action: 'bom' }
          ],
          stress: 'Balanced bipolar steady-state DC or AC ionizers flood insulators with positive/negative air ions, neutralizing 2–10 kV charges on Kapton tape, sapphire lids, quartz windows, and SMT carrier tape backings down to <±35 V offset (<10 s decay).',
          catches: 'Induction charging of nearby floating IC leadframes caused by unshielded static electric fields (>100 V/cm) from non-groundable insulators.',
          whenToUse: 'Mandatory whenever process-essential insulators sit within 12 inches of Class 0/1 parts, conformal mask/demask benches, or high-speed SMT feeders.'
        },
        {
          title: 'ESD-Safe Packaging, Shunts & Spacecraft Harness Mating (S541)',
          methods: [
            { label: '883/750 Screening Cheat Sheet', action: 'cheatsheet', value: 'screening' },
            { label: 'BOM Risk Auditor', action: 'bom' }
          ],
          stress: 'ANSI/ESD S541 requires both low-charging interior liners (<10¹¹ Ω) and a continuous buried/surface metal Faraday layer (shielding test <50 nJ per STM11.31) plus conductive connector caps/shunts.',
          catches: 'External static discharge penetrating anti-static pink-poly bags during air freight, depot storage, and Cable-Discharge Events (CDE) on long satellite harnesses.',
          whenToUse: 'Every off-EPA transport, cleanroom pass-through, incoming inspection lot kitting, and flight box umbilical connector cap procedure.'
        },
        {
          title: 'ESD Failure Analysis: Curve Trace, OBIRCH & SEM Oxide Stripback',
          methods: [
            { label: '883 TM 5004 (Screening)', action: 'method', std: 'MIL-STD-883', q: '5004' },
            { label: '883 TM 2010 (Internal Visual)', action: 'method', std: 'MIL-STD-883', q: '2010' }
          ],
          stress: 'Distinguishes true ESD micro-craters/filaments (~1–3 µm localized damage at clamp or thin gate) from gross EOS electrical overstress (melted bond wires, cratered aluminum traces, charred mold compound).',
          catches: 'Subtle nA–µA leakage shifts after conformal tape pull, probe-card bounce, or dry-nitrogen blow-off.',
          whenToUse: 'MRB root-cause teardowns whenever ATE, burn-in delta limits, or box-level integration suffer unexplained I_DDQ or pin-leakage escapes.'
        }
      ],
      comparisonTitle: '1b. ESD Models, Standards & Verification Requirements Comparison Matrix',
      comparisonCols: ['Standard / Model', 'Test Setup & Power State', 'Waveform / Verification Spec', 'Sample Size & Compliance Gate', 'Key Difference & Engineering Trap'],
      comparisonMatrix: [
        { category: 'Component HBM', param: 'MIL-STD-883 TM 3015.9', spec27: 'Unpowered · 100 pF / 1,500 Ω socket relay matrix', classB: 'Short: 1.20–1.48 A @ 2 kV, t_r 2–10 ns, t_d 130–170 ns; 500 Ω load cal', classS: '3 fresh units/level · 0 failures (Classes 1/2/3 + <250 V Class 0 note)', severity: 'QML Baseline', severityTone: 'design', delta: 'Omits CDM entirely; full N² pin-pair counts explode on high-pin FPGAs unless tailored to JS-001.' },
        { category: 'Component HBM', param: 'ANSI/ESDA/JEDEC JS-001', spec27: 'Unpowered · 100 pF / 1,500 Ω split non-supply/pin groups', classB: 'Same HBM waveform + tighter socket cap ≤10 pF & 500 Ω load check', classS: '3 fresh units/level · ±1 zap/pair · 25/125 °C ATE (Classes 0A–3B)', severity: 'Modern HBM Spec', severityTone: 'design', delta: 'Pin-group reduction cuts 624-pin FPGA zap count >10×; splits sub-250 V parts cleanly into Class 0A & 0B.' },
        { category: 'Component CDM', param: 'ANSI/ESDA/JEDEC JS-002', spec27: 'Unpowered dead-bug on field plate → 1 Ω pogo disc', classB: '6.8/55 pF coins: 4.5 A / 18 A @ 500 V, t_r <250–350 ps (≥4 GHz scope, ≤30% RH)', classS: '3 fresh units/level · ±3 zaps/pin · pre/post ATE (C0a <125 V to C3 ≥1 kV)', severity: 'Primary Threat', severityTone: 'blocker', delta: 'Fast <1 ns current scales with C_pkg^0.67 and bypasses HBM clamps; >30% RH or 1 GHz scope causes false passes!' },
        { category: 'System ESD', param: 'IEC 61000-4-2 / ISO 10605', spec27: 'POWERED ON · Hand-held gun (150 pF / 330 Ω) into 2 Ω target', classB: '8 kV contact = 30 A peak in 0.8 ns + 16 A @ 30 ns + 8 A @ 60 ns (4.8 mJ)', classS: '10+ pos/neg zaps per point · Criterion A–D functional/reset pass', severity: 'System Threat', severityTone: 'blocker', delta: '24× higher energy than 2 kV HBM & tests live latch-up! Always add external TVS on external harness interfaces.' },
        { category: 'Characterization', param: 'ANSI/ESD STM5.5.1 (TLP / VF-TLP)', spec27: 'Wafer/package TDR pulse (100 ns TLP · 1–5 ns VF-TLP)', classB: 'Rectangular pulse staircase mapping I–V snapback (V_t1, V_h, R_on, I_t2)', classS: 'Verify 1.1×V_DD < V_h < V_t1 < V_clamp < V_ox,BD before tape-out', severity: 'Design Gate', severityTone: 'process', delta: 'Only test that reveals clamp holding voltage V_h latch-up risk and picosecond CDM overshoot margins.' },
        { category: 'Discrete HBM', param: 'MIL-STD-750 TM 1020', spec27: 'Unpowered discrete MOSFETs, JFETs, Schottky/RF diodes', classB: '100 pF / 1,500 Ω (gates have tiny C_iss & zero internal Zeners)', classS: '3–5 units · Class 0/1A common (<100–250 V on SiC/GaAs/RF gates)', severity: 'Discrete Check', severityTone: 'test', delta: 'Unprotected rad-hard MOSFETs routinely blow below 200 V — demand shorted-lead conductive shunts until solder.' },
        { category: 'Retired Model', param: 'Machine Model (MM / JEP172)', spec27: 'Legacy unpowered 200 pF / 0 Ω (~0.5 µH) damped ring', classB: 'Sinusoidal 15–20 ns oscillation (~3.5 A @ 200 V) — fixture dependent', classS: 'Retired by JEDEC/ESDA (JEP172): replaced completely by HBM + FICDM', severity: 'Retired Spec', severityTone: 'test', delta: 'Do not mandate new MM testing in modern SCDs — MM failures track poor reproducibility vs. JS-002 CDM.' },
        { category: 'EPA Program', param: 'ANSI/ESD S20.20-2021 / TR53', spec27: 'Factory / Lab / Flight AI&T ESD Protected Area controls', classB: 'Wrist 0.75–35 MΩ · Mat R_g 10⁶–10⁹ Ω · Ionizer <±35 V (decay <10 s)', classS: 'Audit log compliance tailored to <100 V (standard) or <±35 V (Class 0)', severity: 'Factory Gate', severityTone: 'process', delta: 'Hard grounded <1 Ω metal mats/nozzles cause CDM arcs! Insulators within 12 in demand balanced ionization.' },
        { category: 'Packaging', param: 'ANSI/ESD S541 (STM11.31)', spec27: 'Off-bench transit, kitting bags & conductive storage trays', classB: 'Metallized Faraday shield energy <50 nJ · Interior R_s 10⁴–10¹¹ Ω', classS: 'Lot bag integrity & surface resistivity audit (<10⁵ Ω conductive trays)', severity: 'Logistics Gate', severityTone: 'test', delta: 'Pink anti-static poly offers ZERO Faraday shielding — prohibit pink bags for ESDS transport outside trays.' }
      ],
      inspectionTitle: '1c. Waveform Calibration, Vendor Qual & Factory EPA Auditing Gates',
      inspectionCols: ['Program Phase & Target', 'Physical Stress / Blind Spot', 'Baseline / Legacy Approach', 'JS-001/002 · S20.20 Flight Gate', 'Verification & Failure Rationale'],
      inspectionMatrix: [
        { phase: 'Waveform Calibration', feature: 'HBM 0/500 Ω & CDM 6.8/55 pF Coins', physicalDelta: 'Worn relay contacts, fixture parasitic >10 pF, 1 GHz scopes, or >30% RH hide lethal peak di/dt', insp27: 'Annual vendor calibration sticker check only', insp981: 'Verify JS-001 0/500 Ω waveforms + JS-002 6.8/55 pF coins on ≥4 GHz scope at ≤30% RH prior to qual', why: 'A 1 GHz scope or 45% RH chamber can turn an actual 500 V CDM failure into a false Class C2a pass.' },
        { phase: 'Vendor Qualification', feature: '3 Units/Level, ATE & Change Control', physicalDelta: 'Reusing 3 parts across voltages causes hidden oxide wear-down; missing TLP skips latch-up checks', insp27: 'Single step-stress pass on legacy TM 3015 HBM only', insp981: 'Require fresh 3 units/level for both JS-001 + JS-002, 25/125 °C ATE, TLP window proof & PCN re-qual', why: 'Catches Class C0/C1 CDM blind spots and powered SCR latch-up (V_h ≤ 1.1×V_DD) before CDR.' },
        { phase: 'Part Selection', feature: 'BOM HBM + CDM + IEC Audit', physicalDelta: 'Vendor datasheets showcase 2 kV HBM while burying 250 V CDM or lacking IEC TVS protection', insp27: 'Accept 2 kV HBM SMD without checking JS-002 or I/O ports', insp981: 'Flag HBM <250 V or CDM <250 V for Class 0 EPA; enforce external TVS + series R for IEC 61000-4-2 ports', why: 'Prevents assuming HBM compliance equates to SMT CDM immunity or umbilical gun survival.' },
        { phase: 'SMT Assembly', feature: 'Tape-Peel & Pick-and-Place', physicalDelta: 'Polycarbonate carrier tape peels generate 2–6 kV right before metallic nozzle pickup', insp27: 'Conductive pocket tape + bare metal nozzles (<1 Ω)', insp981: 'Feeder-peel ionizer (<±35 V) + static-dissipative PEEK/ceramic tips (10⁶–10⁸ Ω)', why: 'Eliminates instant 10–30 A CDM discharge from charged QFN/BGA package into vacuum chuck.' },
        { phase: 'Conformal Mask', feature: 'Kapton Tape Stripping', physicalDelta: 'Peeling polyimide tape from warm boards induces 4–10 kV across nearby IC leads', insp27: 'Standard Kapton tape peeled manually without ionization', insp981: 'ESD-safe low-static polyimide tape peeled slowly under overhead/nozzle ionization (<±35 V)', why: 'Tape-peel CDM is the #1 root cause of late-stage box-level conformal coat yield fallout.' },
        { phase: 'Cleanroom & Vacuum', feature: 'N₂ Blow-Off & Humidity Drops', physicalDelta: 'Un-ionized dry N₂ guns and <25% RH cleanrooms spike tribocharging 10×', insp27: 'Unmonitored dry N₂ compressed blow-off', insp981: 'Ionizing N₂ guns verified ≤±20 V offset; maintain ≥30–40% RH or continuous overhead ionization', why: 'Non-ionizing gas jets turn insulated thermal pads and ceramic lids into high-voltage capacitors.' },
        { phase: 'Integration / I&T', feature: 'Harness & Umbilical Mating', physicalDelta: 'Long shielded flight cables store >500 pF (CDE) exceeding HBM energy', insp27: 'Visual inspection before connector mating', insp981: 'Bleed cable shields & pins via 1 MΩ shunt tool prior to mate; retain conductive ESD caps until flight mate', why: 'Prevents Cable Discharge Events and live-bus resets from blowing unbuffered LVDS/FPGA pins.' }
      ],
      caseStudiesTitle: '1e. Real-World ESD Waveform, Vendor Qualification & Factory Failure Case Studies',
      caseStudyFromLabel: 'Root Cause & Exposure: ',
      caseStudyToLabel: 'Corrected Control & Containment: ',
      caseStudiesCols: ['Step / Parameter', 'Failing / Blind-Spot Condition', 'Corrected Verification & Control', 'Program & Qualification Impact'],
      caseStudies: [
        {
          tabLabel: 'Case 1: QML-V 65 nm CCGA-624 FPGA',
          title: 'Case 1: 65 nm CCGA-624 Space FPGA Passes 2 kV HBM Yet Fails 500 V FICDM Due to 28 pF Package',
          visual: { src: './assets/esd_pf_hbm_cdm_waveforms.svg', title: 'Large Ceramic CCGA Package Self-Capacitance Drives 16+ A CDM Spike', caption: 'At 28 pF package capacitance, 500 V FICDM discharges >11–16 A in <300 ps despite passing 2,000 V HBM (1.33 A).' },
          baselineSummary: '624-pin Rad-Hard FPGA (28 pF ceramic CCGA) passed 3/3 at 2,000 V HBM under legacy TM 3015 (requiring >110,000 worst-case pin-pair zaps) and was cleared for standard SMT assembly, where tungsten pick-and-place nozzles (<1 Ω) caused 4% core PLL I_DDQ latent burn-in failures.',
          targetSummary: 'Ran JS-001 (8,796 pin-group zaps: 3/3 pass @ 2 kV Class 2) + JS-002 FICDM (passed 250 V 3/3 Class C0b, failed core PLL @ 500 V due to ~11–16 A sub-ns edge); deployed feeder-peel ionizers (<±25 V), dissipative 10⁷ Ω nozzles, and carbon trays.',
          impacts: [
            { value: '12.8× Less', label: 'JS-001 vs TM 3015 Zaps' },
            { value: '2 kV / 250 V', label: 'Class 2 HBM / Class C0b CDM' },
            { value: '4% → 0%', label: 'Post-Burn-In PLL Fallouts' },
            { value: '10⁷ Ω Tip', label: 'Eliminated Metal CDM Arc' }
          ],
          changes: [
            { tag: 'Qual + SMT', subsystem: 'JS-002 FICDM & Nozzles', from27: 'Relied solely on TM 3015 HBM 2 kV + bare <1 Ω pick nozzle.', to981: 'Added JS-002 Class C0b qual + peel ionizer & 10⁷ Ω dissipative tip.', impact: 'Stopped latent "walking wounded" core gate-oxide ruptures before spacecraft TVAC.' }
          ]
        },
        {
          tabLabel: 'Case 2: BiCMOS Op-Amp TLP Latch-Up',
          title: 'Case 2: QML-Q 15 V BiCMOS Op-Amp Passes 1 kV CDM (4.2 pF) Yet Latches Up After SCR Redesign',
          visual: { src: './assets/esd_pf_qual_tlp_window.svg', title: 'TLP Holding Voltage V_h Violating 1.1×V_DD Latch-Up Floor', caption: 'An overly aggressive SCR clamp snapped back to V_h = 12 V below the 15 V rail, staying latched ON until fuse blowout.' },
          baselineSummary: 'Compact CDFP-16 precision op-amp (4.2 pF body) survived 1,000 V FICDM (Class C3) effortlessly, but HBM stalled at 250 V (Class 1A). Vendor tried replacing the small input diode with a deep-snapback SCR clamp having holding voltage V_h = 12.0 V on a 15 V supply rail.',
          targetSummary: '100 ns TLP testing immediately caught V_h = 12.0 V < 1.1×V_DD (16.5 V) rail latch-up; vendor re-tuned stacked diode-triggered SCR to V_h = 17.5 V and V_t1 = 21.0 V (<28 V V_ox,BD), passing fresh 3-unit/level qual @ 2,000 V HBM zero-latch-up.',
          impacts: [
            { value: '4.2 pF C_pkg', label: 'Natural 1 kV CDM Immunity' },
            { value: '12 V < 16.5 V', label: 'Caught TLP V_h Latch-Up' },
            { value: '17.5 V V_h', label: 'Safe Re-Tuned SCR Window' },
            { value: '0/3 Fails', label: 'Fresh 3-Unit 2 kV Qual' }
          ],
          changes: [
            { tag: 'TLP Window', subsystem: 'Input SCR Protection', from27: 'SCR V_h (12 V) fell inside powered 15 V rail operation.', to981: 'Verified TLP 100 ns window: 16.5 V < V_h 17.5 V < V_ox,BD 28 V.', impact: 'Qualified 2 kV HBM Class 2 without powered supply latch-up risk.' }
          ]
        },
        {
          tabLabel: 'Case 3: 4 kV HBM vs. 8 kV IEC Gun',
          title: 'Case 3: 4 kV HBM SpaceWire / RS-422 Transceiver Blown by 8 kV IEC 61000-4-2 Contact Strike',
          visual: { src: './assets/esd_pf_gate_oxide_damage.svg', title: 'Powered IEC 61000-4-2 Gun (30 A · 4.8 mJ) Overwhelming On-Chip Clamp', caption: 'Engineers confused 4 kV HBM datasheet compliance with 8 kV external connector immunity.' },
          baselineSummary: 'SpaceWire RS-422 transceiver qualified to 4,000 V HBM (Class 3A, ~2.67 A) and 1,000 V CDM (Class C3) connected directly to external umbilical pins without external protection. An 8 kV IEC 61000-4-2 contact pulse (150 pF/330 Ω, 30 A peak, 4.8 mJ, powered on) vaporized I/O metal traces.',
          targetSummary: 'Added low-dynamic-resistance (<0.3 Ω) space TVS array at the connector bulkhead plus 10 Ω pulse-limiting series resistors isolating the IC clamp, keeping residual current into the transceiver <2 A during 8 kV contact strikes.',
          impacts: [
            { value: '30 A vs 2.7 A', label: 'IEC 8 kV vs HBM 4 kV' },
            { value: '4.8 mJ', label: 'IEC Stored Energy (24×)' },
            { value: '0.3 Ω TVS + 10 Ω', label: 'Bulkhead Diversion Clamp' },
            { value: 'Class A Pass', label: 'Zero Data Bit Errors' }
          ],
          changes: [
            { tag: 'System ESD', subsystem: 'Umbilical I/O Bulkhead', from27: 'Assumed 4 kV on-chip HBM survived external IEC strikes.', to981: 'Bulkhead low-R_dyn TVS + 10 Ω series resistor before IC pins.', impact: 'Diverted 28 A into chassis ground and protected live transceivers.' }
          ]
        },
        {
          tabLabel: 'Case 4: Class 0A MMIC & Harness CDE',
          title: 'Case 4: 90 V HBM GaAs MMIC Ruptured by Conformal Kapton Demask & Pink-Poly Transit',
          visual: { src: './assets/esd_pf_epa_workstation.svg', title: '6.2 kV Kapton Tape Peel & Non-Shielding Pink Poly Violations', caption: 'Standard S20.20 <100 V bench without balanced ionization failed to protect a Class 0A RF MMIC.' },
          baselineSummary: 'Ku-band GaAs LNA (HBM Class 0A: 90 V, CDM Class C0b: 150 V, un-clamped FET gate) shipped in pink anti-static poly bags and had standard Kapton masking tape ripped off adjacent headers dry on an un-ionized bench (+6.2 kV field spike).',
          targetSummary: 'Enforced Class 0 (<±35 V TR53 balanced ionizers) with low-static ESD-safe polyimide tape, S541 metallized Faraday shield bags (<50 nJ), and 1 MΩ harness bleed-to-chassis prior to umbilical mate.',
          impacts: [
            { value: '90 V HBM', label: 'Class 0A RF MMIC Gate' },
            { value: '6.2 kV → 15 V', label: 'Ionized Peel Field Drop' },
            { value: '< 50 nJ S541', label: 'Replaced Pink Poly Bags' },
            { value: '100% Yield', label: 'Zero RF Gain Loss' }
          ],
          changes: [
            { tag: 'Class 0 EPA', subsystem: 'Masking & Transit', from27: 'Standard Kapton peel + pink poly + <100 V bench.', to981: 'TR53 <±20 V ionizers, S541 shield bags & 1 MΩ cable bleed.', impact: 'Eliminated RF gate-recess micro-arcing through delivery.' }
          ]
        }
      ],
      hasEsdSim: true,
      decisionRows: [
        { scenario: 'Verify HBM ESD classification & SMD delta code on a military/space IC', cite: 'MIL-STD-883 TM 3015.9 + ANSI/ESDA/JEDEC JS-001 (3 fresh units/level; subdivide Class 0)', phase: 'Device Qual', pitfall: 'Citing TM 3015 alone ignores CDM & Class 0A/0B subdivisions below 250 V.', action: 'method', std: 'MIL-STD-883', q: '3015' },
        { scenario: 'Verify automated SMT handler & large-package CDM survivability', cite: 'ANSI/ESDA/JEDEC JS-002 (FICDM 6.8/55 pF coins, ≥4 GHz scope, ≤30% RH)', phase: 'Mfg / SMT Qual', pitfall: 'Testing on a 1 GHz scope or >30% RH chamber hides lethal <400 ps CDM peaks.', action: 'matcher', value: 'ESD' },
        { scenario: 'Verify system-level umbilical / external connector ESD immunity', cite: 'IEC 61000-4-2 / ISO 10605 (150 pF / 330 Ω powered) + external bulkhead TVS', phase: 'Board Design', pitfall: 'Assuming a 2–4 kV HBM IC rating survives a 30 A @ 8 kV live IEC gun strike.', action: 'bom' },
        { scenario: 'Audit vendor ESD qual report, TLP latch-up window, or die-shrink PCN', cite: 'JS-001 / JS-002 Fresh 3-Unit Ladder + ANSI/ESD STM5.5.1 TLP (V_h > 1.1×V_DD)', phase: 'Vendor / PCN Audit', pitfall: 'Accepting reused step-stress parts or SCR clamps whose V_h drops below rail V_DD.', action: 'method', std: 'MIL-STD-883', q: '5004' },
        { scenario: 'Check discrete RF MOSFET, GaAs FET, or Schottky diode ESD rating', cite: 'MIL-STD-750 TM 1020 (Unprotected gates require conductive lead shunts)', phase: 'Component Eng', pitfall: 'Shipping bare-gate power/RF discretes without shorted-lead ESD shunts.', action: 'method', std: 'MIL-STD-750', q: '1020' },
        { scenario: 'Audit factory/lab EPA wrist straps, mats, ionizers & shielding bags', cite: 'ANSI/ESD S20.20-2021 + TR53 (<±35 V ionizer balance) + S541 (<50 nJ bags)', phase: 'Factory Audit', pitfall: 'Leaving Kapton tape within 12 in un-ionized or using non-shielding pink poly.', action: 'cheatsheet', value: 'screening' },
        { scenario: 'Flag Class 0 (<250 V HBM or CDM) flight BOM parts for special controls', cite: 'Program Parts List Class 0 / C0 Tailoring (<±35 V S20.20)', phase: 'PDR / CDR', pitfall: 'Sending Class 0 parts down generic 2 kV assembly lines without peel ionizers.', action: 'bom' }
      ],
      pitfalls: [
        'Confusing component-level 2–4 kV HBM (100 pF / 1.5 kΩ unpowered, ~1.3–2.7 A) with system-level IEC 61000-4-2 (150 pF / 330 Ω powered, 30 A @ 8 kV, 24× energy)—exposed connectors need external TVS + series isolation.',
        'Ignoring JS-002 FICDM ratings on fine-geometry or large ceramic CCGA/BGA packages—a 28 pF package passing 2 kV HBM still pulls >11–16 A in <300 ps at 500 V CDM.',
        'Accepting FICDM verification tested with a <4 GHz oscilloscope or >30% chamber humidity—low scope bandwidth masks peak CDM amps and high RH bleeds package charge to false passes.',
        'Accepting vendor ESD qualification from cumulative step-stressing the same 3 reused ICs instead of fresh 3-unit/level lots, or skipping re-qual after die shrinks and fab transfers.',
        'Omitting TLP (STM5.5.1) holding-voltage checks (V_h > 1.1×V_DD), allowing snapback SCR clamps to trigger powered latch-up after an ESD or noise transient.',
        'Allowing un-ionized insulators (Kapton tape, plastic trays, optical covers, binder sleeves) within 12 inches of exposed ESDS pins on an assembly bench.',
        'Relying on pink anti-static poly bags instead of ANSI/ESD S541 metallized Faraday shielding bags (<50 nJ) for transport or storage.',
        'Using bare metal tweezers or tungsten-carbide pick nozzles (<1 Ω) instead of static-dissipative tips (10⁶–10⁹ Ω) that safely limit CDM discharge di/dt.',
        'Mating long spacecraft harnesses directly to flight connectors without draining stored Cable Discharge Event (CDE) charge through a 1 MΩ shunt.'
      ]
    },
    {
      id: 'cross-ecosystem',
      title: 'Cross-Ecosystem Translation (DoD ↔ NASA ↔ ECSS ↔ Auto)',
      badge: 'DLA · NASA · ESA/ECSS · IPC · AEC-Q',
      eyebrow: 'TUTORIAL 20 · CROSS-ECOSYSTEM STANDARD EQUIVALENCY',
      headline: 'Translating DoD/DLA, NASA, ESA/ECSS, IPC/JEDEC & Automotive AEC-Q standards without losing requirements',
      intro: 'International and NewSpace programs routinely mix US DoD/DLA specs, NASA standards, ESA ECSS requirements, IPC workmanship, and AEC-Q automotive parts. Knowing where standards align—and where critical gaps exist—prevents compliance surprises.',
      principles: [
        { label: 'DLA ↔ ESA ESCC', detail: 'MIL-PRF-38535 QML-V roughly maps to ESCC 9000 / ECSS-Q-ST-60C, and J-STD-001ES maps to ECSS-Q-ST-70-08C (soldering) & -38C (high-rel). Always verify specific lot screening & DPA rules.' },
        { label: 'Automotive AEC-Q in Space (NewSpace)', detail: 'AEC-Q100 (ICs), Q101 (discretes), and Q200 (passives) ensure high-volume automotive robustness (-40/+125 °C), but include ZERO radiation (TID/SEE), ZERO PIND/RGA, and often use pure-Sn finishes!' },
        { label: 'ECSS vs. EEE-INST-002 Derating', detail: 'ESA ECSS-Q-ST-30-11C and NASA EEE-INST-002 have very similar derating ratios (e.g. 50% MLCC voltage, 50% resistor power), though specific temp offsets and tantalum rules differ slightly.' }
      ],
      keyNumbers: [
        { value: '12 Domains Mapped', label: 'DoD ↔ NASA ↔ ECSS ↔ IPC ↔ Auto' },
        { value: '0 Radiation in AEC-Q', label: 'TID/ELDRS/SEL Must Be Added' },
        { value: 'ECSS-Q-ST-30-11C', label: 'ESA Derating Counterpart' },
        { value: 'J-STD-001ES / 6012ES', label: 'Mandatory IPC Space Addenda' }
      ],
      families: [
        {
          title: '12-Domain Cross-Ecosystem Equivalency Mapping',
          methods: [
            { label: 'Open Equivalency Matrix', action: 'equivalency', value: '' },
            { label: 'Open BOM Pedigree Auditor', action: 'bom', value: '' }
          ],
          stress: 'Contractual translation between DoD/DLA, NASA, ESA/ECSS, IPC/JEDEC, and RTCA/ISO automotive.',
          catches: 'Assuming "AEC-Q100 Grade 1" or "IPC Class 3" equals spaceflight without radiation, tin-whisker, and DPA upscreening.',
          whenToUse: 'Use the Equivalency Matrix whenever mapping international partner SOWs or evaluating COTS/AEC-Q parts for LEO/NewSpace.'
        },
        {
          title: 'Automotive AEC-Q100/Q200 & NewSpace Upscreening Deltas',
          methods: [
            { label: 'Open Derating Calculator', action: 'derating', value: 'mlcc' },
            { label: 'QML / RHA Cheat Sheet', action: 'cheatsheet', value: 'assurance' }
          ],
          stress: 'Pure-Sn terminations, PEM moisture/bHAST, TID/ELDRS/SEL radiation, and lot-to-lot traceability gaps.',
          catches: 'Flying unscreened commercial/automotive parts with tin whiskers or destructive latchup (SEL) in LEO.',
          whenToUse: 'When flying AEC-Q parts on Level 2/3 missions, apply GEIA-STD-0005-2 HSD, CSAM, and EEE-INST-002 radiation/DPA checks.'
        },
        {
          title: 'NASA ↔ ESA ECSS Workmanship & Outgassing Alignment',
          methods: [
            { label: 'IPC / Space Cheat Sheet', action: 'cheatsheet', value: 'ipc' }
          ],
          stress: 'Workmanship (NASA-STD-8739 / J-STD-001ES vs. ECSS-Q-ST-70-08C/-38C) and outgassing (ASTM E595 vs. ECSS-Q-ST-70-02C).',
          catches: 'Subtle differences in solder-fillet inspection, conformal coating, and thermal-vacuum bakeout.',
          whenToUse: 'Establish a joint PMP Crosswalk Table at program kickoff for US/European joint hardware.'
        },
        {
          title: 'Functional Safety vs. Mission Assurance (ISO 26262 / DO-178C / 254)',
          methods: [
            { label: 'Open Equivalency Matrix', action: 'equivalency', value: '' }
          ],
          stress: 'Hardware/software design-assurance tiers (ASIL A–D in ISO 26262 vs. DAL A–E in DO-178C/DO-254).',
          catches: 'Confusing random hardware reliability (FIT/MIL-HDBK-217/FIDES) with systematic design assurance (DAL/ASIL).',
          whenToUse: 'Map safety-critical avionics/automotive requirements cleanly to hardware FMEDA and EEE screening.'
        }
      ],
      decisionRows: [
        { scenario: 'Translate a DoD/DLA spec to its ESA/ECSS or NASA counterpart', cite: 'Cross-Ecosystem Standard Equivalency Matrix', phase: 'Proposal / SOW', pitfall: 'Assuming 1:1 equivalence without checking radiation & pure-Sn deltas.', action: 'equivalency', value: '' },
        { scenario: 'Evaluate an AEC-Q100 automotive IC for a LEO CubeSat/NewSpace mission', cite: 'Upscreen per EEE-INST-002 Level 2/3 (HSD pure Sn, CSAM, bHAST, TID/SEL)', phase: 'NewSpace PMP', pitfall: 'Flying AEC-Q100 with pure-Sn leads and zero SEL/TID data.', action: 'bom', value: '' }
      ],
      pitfalls: [
        'Treating AEC-Q100/Q200 automotive qualification as space-qualified (lacks radiation, pure-Sn mitigation, PIND, and RGA).',
        'Assuming IPC-A-610 Class 3 alone satisfies spaceflight without the J-STD-001ES / IPC-6012ES Space Addenda.',
        'Mixing ECSS and NASA derating rules without documenting which baseline governs the project.',
        'Assuming ISO 26262 ASIL-D electronics are automatically radiation-tolerant.'
      ]
    },
    {
      id: 'dpa-thinning-metallization',
      title: 'DPA Thinning Metallization & J-Calc',
      badge: 'MIL-PRF-38535 · MIL-STD-883 TM 2018 · MIL-STD-1580 · MIL-PRF-19500',
      eyebrow: 'TUTORIAL 21 · MICROCIRCUIT & SEMICONDUCTOR DPA METALLIZATION',
      headline: 'DPA Thinning Metallization (TM 2018 / MIL-PRF-38535): FIB/SEM Cross-Sectioning, Current Density J & MRB Rationale',
      intro: 'When semiconductor/microcircuit Destructive Physical Analysis (DPA per MIL-STD-1580 / MIL-STD-883 TM 2018 / MIL-PRF-38535) reveals die metallization step coverage below 30%–50% over an oxide or contact step, the lot is technically a visual reject. However, for legacy QML-Q/V microcircuits or MIL-PRF-19500 discretes in low-current circuits, a Current Density (J = I / (W · t_min)) and Black\'s Equation Electromigration (MTF) analysis against MIL-PRF-38535 / EEE-INST-002 limits can justify a Use-As-Is MRB disposition—provided there is no physical crack or <10% constriction.',
      hasDpaMetalCalc: true,
      comparisonTitle: '1b. Microcircuit Metallization Alloys & Current-Approximation Methods (MIL-PRF-38535 / MIL-STD-883)',
      comparisonCols: ['Alloy / Method', 'EM Limit / Bound Formula', 'Microcircuit Construction Note', 'MIL-PRF-38535 Class V / MRB Rule', 'Engineering Impact'],
      inspectionTitle: '1d. Microcircuit DPA Cross-Section & FIB/SEM Measurement Flow (MIL-STD-883 TM 2018 / MIL-STD-1580)',
      inspectionCols: ['DPA Stage', 'Physical Measurement Requirement', 'Optical / TM 2010 Baseline', 'FIB / SEM (TM 2018 / 1580) Requirement', 'Artifact Avoided / Why It Matters'],
      caseStudiesTitle: '1e. Microcircuit & Semiconductor MRB Scenarios: Use-As-Is vs. Reject Rationale',
      caseStudyFromLabel: 'DPA Finding (Die Geometry): ',
      caseStudyToLabel: 'Current Density & MRB Analysis: ',
      caseStudiesCols: ['MRB Evaluation Step', 'Observed / Visual Gate (TM 2018)', 'Quantitative Calculation (J & Black MTF)', 'Engineering Disposition Rationale'],
      principles: [
        { label: 'What Thinning Metallization Is (PVD Shadowing)', detail: 'During sputter/evaporation PVD deposition over steep SiO2 oxide or via walls, geometric shadowing starves the vertical sidewall of arriving metal atoms. This forms a localized thinned neck (t_min << t_nom) where cross-sectional area drops and current density J spikes.' },
        { label: 'Die Metallization Alloys & Barrier Shunts', detail: 'Pure Al and Al-1%Si have lower spaceflight electromigration limits (~2×10⁵ A/cm², E_a ≈ 0.55–0.60 eV). Adding 0.5% Cu (Al-Cu) raises J_max to ~5×10⁵ A/cm² (E_a ≈ 0.80 eV). Refractory TiW/TiN barrier underlayers act as redundant current shunts if Al voids initiate.' },
        { label: 'FIB/SEM Cross-Section & Tilt Correction', detail: 'Modern DPA uses decapsulation, selective glassivation strip (or direct Pt-strap FIB), Ga+ Focused Ion Beam milling perpendicular to the trace, and 52° tilt-corrected SEM imaging: t_true = t_apparent / sin(θ). Mechanical polish risks smearing soft Al over steps.' },
        { label: 'Current Density & Black\'s MTF MRB Gate', detail: 'MIL-PRF-38535 (QML-V/Q) bounds microcircuit current density J = I / (W · t_min) against alloy EM limits (typically 2×10⁵ A/cm² for Pure Al/Al-Si, 5×10⁵ A/cm² for Al-Cu). Use-As-Is requires zero physical cracks, ≥10–20% step coverage, J_avg well below MIL-PRF-38535 J_max, and Black\'s MTF ≥ 2×–5× mission life.' }
      ],
      keyNumbers: [
        { value: '≥50% (Class V) · ≥30% (B)', label: 'MIL-STD-883 TM 2018 Step Cov' },
        { value: '2×10⁵ – 5×10⁵ A/cm²', label: 'MIL-PRF-38535 J_max (Al-Si/Cu)' },
        { value: 't_true = t_app / sin(θ)', label: '52° SEM/FIB Tilt Correction' },
        { value: 'MTF ∝ J⁻ⁿ · exp(E_a / kT)', label: 'Black\'s Electromigration Law' }
      ],
      families: [
        {
          title: 'Metallurgy: Pure Al, Al-Si, Al-Cu & TiW/TiN Barrier Shunts',
          methods: [
            { label: '883 TM 2018 (SEM Inspection)', action: 'method', std: 'MIL-STD-883', q: '2018' }
          ],
          stress: 'Momentum transfer from high-density electron wind ("electromigration") pushing metal atoms along grain boundaries at elevated T_j.',
          catches: 'Hillocks, Kirkendall/EM voids, and open-circuit step failures in Pure Al / Al-1%Si under high DC current.',
          whenToUse: 'Identify exact die metallization alloy before setting J_max (2×10⁵ A/cm² for Al/Al-Si vs. 5×10⁵ A/cm² for Al-Cu).'
        },
        {
          title: 'DPA Prep: Decap, Glassivation Strip, Pt Cap & FIB/SEM',
          methods: [
            { label: 'Pre-Cap Visual Module', action: 'guide', value: 'qmlv' }
          ],
          stress: 'Chemical glassivation removal (HF/plasma) without etching Al, followed by Pt strap protection and Ga+ FIB cross-sectioning.',
          catches: 'Artifact smearing from mechanical lap/polish and un-corrected 52° SEM foreshortening errors.',
          whenToUse: 'Always use FIB (not mechanical polish) for <1 µm traces and apply t_true = t_app / sin(52°) = t_app / 0.788.'
        },
        {
          title: 'TM 2018 vs. MIL-STD-1580 Step Coverage Rejection Criteria',
          methods: [
            { label: '883 TM 2018 (SEM)', action: 'method', std: 'MIL-STD-883', q: '2018' }
          ],
          stress: '30% general minimum step coverage vs. 50% at contact windows / Class V space screening, plus zero-crack / zero-void rules.',
          catches: 'Micro-cracks, mouse-bites, and severe necking (<10% coverage) that fracture under thermal cycling.',
          whenToUse: 'Never waive physical cracks or <10% coverage via J calculations—those are structural open-circuit hazards.'
        },
        {
          title: 'How to Approximate Trace Current I When Layout Is Proprietary',
          methods: [
            { label: 'Derating Calculator', action: 'derating', value: 'ic' }
          ],
          stress: 'Bounding worst-case I through the thinned trace using datasheet I_CC/N_rails, I_OH/I_OL pin limits, V_cc/R_pullup, or bond-wire sharing.',
          catches: 'Underestimating I on shared power/ground buses or high-fanout output stages.',
          whenToUse: 'Document conservative upper-bound I_max in the MRB package when foundry GDSII layout is unavailable.'
        },
        {
          title: 'DC vs. Pulsed Current Density (J_avg vs. J_RMS Joule Heating)',
          methods: [
            { label: '883 TM 1015 (Burn-In)', action: 'method', std: 'MIL-STD-883', q: '1015' }
          ],
          stress: 'Average current I_avg = I_pk · D drives unidirectional EM atom transport, while RMS current I_RMS = I_pk · √D drives I²R self-heating.',
          catches: 'Thermal runaway in narrow thinned necks during high-peak, low-duty-cycle switching pulses.',
          whenToUse: 'Verify BOTH J_avg ≤ J_max (EM) AND J_RMS ≤ 1.5× J_max (thermal) for pulsed drivers.'
        },
        {
          title: 'Black\'s Equation MTF & MRB Use-As-Is Rationale Package',
          methods: [
            { label: 'BOM Auditor / Dossier', action: 'bom', value: '' }
          ],
          stress: 'MTF = A · J⁻ⁿ · exp(E_a / (k_B · T_j)) scaling between nominal thickness t_nom and thinned neck t_min.',
          catches: 'Hidden 10×–25× lifetime collapse (since MTF scales as (t_min / t_nom)²) at +125 °C junction temps.',
          whenToUse: 'Require MTF_thinned ≥ 2×–5× mission life + ≥2× J_max margin to formally close MRB as Use-As-Is.'
        },
        {
          title: 'What Is a "Step"? Why Steps Are Measured Instead of Flats',
          methods: [
            { label: '883 TM 2018 (SEM Step)', action: 'method', std: 'MIL-STD-883', q: '2018' }
          ],
          stress: 'A "step" is any vertical/sloped oxide or ILD edge where metal climbs or drops (Contact Window M1→Si, Inter-Layer Via M2→M1, Crossover M2 over M1/Poly, or Field Oxide LOCOS).',
          catches: 'Line-of-sight PVD sputtering shadows sidewalls (50–70% thinner than flats). Because current flows in series, the thinned sidewall dictates peak J and EM voiding—flat regions never fail first.',
          whenToUse: 'Always section the steepest step on the highest-current net; TM 2018 requires ≥50% on Contact/Via (Class V) and ≥30% on Crossovers/Field Oxide.'
        }
      ],
      visualGallery: [
        {
          src: './assets/dpa_metal_step_coverage.jpg',
          tag: 'Step Coverage',
          title: 'Microcircuit Oxide Step Coverage: ≥50% Accept vs. <30% Thinning Reject',
          caption: 'Illustrates PVD shadowing over steep SiO2 steps, neck constriction (t_min), current crowding J = I/(W·t_min), and EM voiding.'
        },
        {
          src: './assets/dpa_fib_cross_section.jpg',
          tag: 'FIB / SEM Prep',
          title: 'DPA Cross-Section Workflow: Decap → Pt Cap → Ga+ FIB → 52° Tilt SEM',
          caption: 'Shows glassivation removal, protective Platinum strap, FIB trench mill, and tilt correction t_true = t_apparent / sin(θ).'
        },
        {
          src: './assets/dpa_step_types_anatomy.jpg',
          tag: 'Step Anatomy',
          title: 'What Is a "Step"? The 4 Die Topography Types & PVD Shadowing Physics',
          caption: 'Compares Contact Windows (M1→Si), Inter-Layer Vias (M2→M1), Metal/Poly Crossovers, and Field Oxide (LOCOS) steps—showing why line-of-sight sputter shadowing makes steps the weakest series link.'
        },
        {
          src: './assets/dpa_artifacts_vs_defects.jpg',
          tag: 'Artifacts vs. Defects',
          title: 'DPA Prep Artifacts (False Rejects) vs. True Metallization Defects',
          caption: 'Distinguishes FIB curtaining, glassivation wet over-etch, and 52°/oblique-cut measurement errors from genuine re-entrant oxide micro-cracks and EM voids.'
        }
      ],
      comparisonMatrix: [
        {
          category: 'What Is a Step?',
          param: '1. Contact Window (M1 → Si / Poly)',
          spec27: 'Metal 1 drops through SiO₂/BPSG to silicon or polysilicon',
          classB: '≥ 30%–50% sidewall coverage',
          classS: '≥ 50% (MIL-STD-883 TM 2018 Class V)',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Steepest aspect ratio on die; thins at upper rim and bottom corner.'
        },
        {
          category: 'What Is a Step?',
          param: '2. Inter-Layer Via (M2 → M1)',
          spec27: 'Upper metal drops through ILD to land on lower metal',
          classB: '≥ 30%–50% sidewall coverage',
          classS: '≥ 50% (MIL-STD-883 TM 2018 Class V)',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Not a separate plug unless W-filled; PVD Al vias neck at upper lip.'
        },
        {
          category: 'What Is a Step?',
          param: '3. Metal / Poly Crossover Step',
          spec27: 'Upper trace climbs over insulated lower M1 or Poly line',
          classB: '≥ 30% general topography',
          classS: '≥ 30% (TM 2018 general step) + verify J_avg',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Re-entrant oxide overhang on unplanarized ILD creates micro-cracks.'
        },
        {
          category: 'What Is a Step?',
          param: '4. Field Oxide (LOCOS / Mesa) Step',
          spec27: 'Trace transitions from thin gate oxide onto thick field oxide',
          classB: '≥ 30% general topography',
          classS: '≥ 30% (TM 2018 general step)',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Bird\'s-beak slope is gentler, but mesa/trench edges still shadow PVD.'
        },
        {
          category: 'What Is a Step?',
          param: 'Why Measure Steps vs. Flat Metal?',
          spec27: 'PVD sputter flux is directional (line-of-sight cosine law)',
          classB: 'Flats receive 100% flux (t_nom)',
          classS: 'Sidewalls receive 20–50% flux; series weakest link fails first',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Flat metal carries normal J; only the thinned step neck voids or fuses.'
        },
        {
          category: 'Artifacts vs. Defects',
          param: 'FIB Curtaining / Ion-Beam Redeposition',
          spec27: 'Vertical striations below hard Pt cap or oxide edge',
          classB: 'Mimics necking or dark voids in raw SEM',
          classS: 'Re-mill with low-kV final polish before rejecting lot',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Prep artifact—not a true wafer metallization defect.'
        },
        {
          category: 'Artifacts vs. Defects',
          param: 'Glassivation Wet Over-Etch',
          spec27: 'HF / plasma passivation strip attacks exposed Al sidewall',
          classB: 'Creates rounded chemical undercut at trace edge',
          classS: 'Use direct Pt-strap FIB without wet strip to verify',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Over-etched Al appears <30% even on compliant lots.'
        },
        {
          category: 'Artifacts vs. Defects',
          param: 'Tilt / Oblique-Cut Angle Error',
          spec27: 'Omitting sin(52°) = 0.788 or milling off-90° to trace',
          classB: 'Distorts t_min and apparent width W by >20%',
          classS: 'Verify stage tilt & cut angle φ = 90° in plan-view SEM',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'False geometric thinning disappears once corrected.'
        },
        {
          category: 'Artifacts vs. Defects',
          param: 'True Re-Entrant Overhang / Micro-Crack',
          spec27: 'Unplanarized ILD overhang shadows PVD into hard gap',
          classB: 'Sharp grain-boundary fissure or void at upper rim',
          classS: 'Automatic REJECT — cannot be waived by low J',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Thermal cycling (-55/+125 °C) propagates cracks to open.'
        },
        {
          category: 'Metallurgy Limits',
          param: 'Pure Al (Legacy Bipolar / Linear)',
          spec27: 'J_max = 2.0×10⁵ A/cm² · E_a = 0.55 eV · n = 2.0',
          classB: 'No Cu/TiW shunt; sensitive to hillocks',
          classS: 'Use-As-Is only if J_avg ≤ 1.0×10⁵ A/cm² & T_j ≤ 110 °C',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Lowest EM activation energy; 30% thinning cuts MTF by >11×.'
        },
        {
          category: 'Metallurgy Limits',
          param: 'Al-1%Si (Standard CMOS / Bipolar)',
          spec27: 'J_max = 2.0×10⁵ A/cm² · E_a = 0.60 eV · n = 2.0',
          classB: 'Si prevents spiking; grain-boundary EM',
          classS: 'Standard rad-hard IC baseline; verify contact-window coverage',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Most common DPA thinning finding on legacy 1–3 µm rad-hard ICs.'
        },
        {
          category: 'Metallurgy Limits',
          param: 'Al-0.5%Cu + TiW/TiN Barrier',
          spec27: 'J_max = 5.0×10⁵ A/cm² · E_a = 0.85 eV · n = 2.0',
          classB: 'TiW/TiN acts as redundant current shunt',
          classS: 'Supports Use-As-Is even with local Al necking if barrier intact',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Refractory barrier prevents catastrophic open circuit if Al voids.'
        },
        {
          category: 'Metallurgy Limits',
          param: 'Damascene Cu / TaN Barrier',
          spec27: 'J_max = 1.0×10⁶ A/cm² · E_a = 0.95 eV · n = 1.8',
          classB: 'Sub-0.25 µm; watch CMP dishing',
          classS: 'Verify TaN barrier continuity in dual-damascene vias',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'High EM limit, but via-bottom barrier voids cause rapid opens.'
        },
        {
          category: 'Current Approximation',
          param: 'Method A: Signal / Bias Trace Bound',
          spec27: 'I_max from datasheet input/bias spec',
          classB: 'Typically 10 µA – 500 µA',
          classS: 'I_avg / (W · t_min) usually < 2×10⁴ A/cm² (>10× margin)',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Strongest and cleanest Use-As-Is MRB justification.'
        },
        {
          category: 'Current Approximation',
          param: 'Method B: Output Pin / I_OH / I_OL Bound',
          spec27: 'I_max = max(I_OH, I_OL) / N_fingers',
          classB: 'Typically 4 mA – 50 mA per driver',
          classS: 'Check if thinned region is on final driver finger vs. pre-driver',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'High-current drivers frequently exceed J_max when thinned <35%.'
        },
        {
          category: 'Current Approximation',
          param: 'Method C: Power Bus (I_CC / N_rails) Bound',
          spec27: 'I_max = I_CC_max / N_parallel_segments',
          classB: 'Conservative if assuming single-trace carry',
          classS: 'Confirm with vendor whether multiple metal layers share I_CC',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Multi-layer M1/M2/M3 buses often cut per-trace J by 2×–4×.'
        }
      ],
      inspectionMatrix: [
        {
          phase: '1. Decapsulation & Glassivation',
          feature: 'Die Exposure & Passivation Strip',
          physicalDelta: 'Top-side Si3N4/SiO2 glassivation must be opened cleanly without attacking Al/Cu.',
          insp27: 'Standard optical inspection (TM 2010) cannot resolve sidewall thickness.',
          insp981: 'Selective plasma/wet etch (or direct FIB) preserving true metal profile.',
          why: 'Over-etching Al during glassivation strip creates false thinning artifacts.'
        },
        {
          phase: '2. Pt Strap & FIB Milling',
          feature: 'Protective Platinum Cap & Ga+ FIB Cut',
          physicalDelta: 'Mechanical cross-sectioning smears ductile Al over oxide steps; FIB is mandatory for fine lines.',
          insp27: 'Optical cross-section only valid on >5 µm power traces.',
          insp981: 'Deposit 1 µm Pt strap over target step, then mill perpendicular FIB trench.',
          why: 'Protects top metal edge from ion-beam rounding so t_nom and t_min are crisp.'
        },
        {
          phase: '3. SEM Tilt Correction',
          feature: '52° Stage Tilt & Geometric Calibration',
          physicalDelta: 'Viewing a vertical FIB face at 52° foreshortens vertical thickness by sin(52°) = 0.788.',
          insp27: 'Uncorrected apparent thickness under-reports t_nom and t_min by ~21%.',
          insp981: 'Apply t_true = t_apparent / sin(θ) (or use built-in SEM tilt-correction cursor).',
          why: 'Ensures accurate A_min = W · t_min for current density J calculations.'
        },
        {
          phase: '4. Step Coverage Calculation',
          feature: 'TM 2018 / MIL-STD-1580 Ratio Check',
          physicalDelta: 'Step Coverage % = (t_min / t_nom) × 100 across steepest oxide/contact step.',
          insp27: 'TM 2018: ≥30% general metal, ≥50% at contact windows / Class V.',
          insp981: 'Measure ≥3 worst-case steps per die across 3 DPA sample dice.',
          why: 'Triggers formal MRB disposition whenever measured coverage falls below spec.'
        },
        {
          phase: '5. Trace Width & Barrier Audit',
          feature: 'Width W Measurement & Barrier Continuity',
          physicalDelta: 'Measure trace width W at the thinned step and verify TiW/TiN underlayer integrity.',
          insp27: 'Width often assumed from nominal design rule.',
          insp981: 'High-mag SEM/EDS verifies W_actual and intact TiW/TiN refractory shunt.',
          why: 'A continuous TiW/TiN barrier prevents open circuits if localized Al voids form.'
        },
        {
          phase: '6. Black\'s EM & MRB Sign-Off',
          feature: 'Current Density J & MTF Engineering Package',
          physicalDelta: 'Compute J_avg, J_RMS, and MTF_thinned at max mission T_j.',
          insp27: 'Visual fail = automatic lot scrap without MRB waiver.',
          insp981: 'Formal MRB package: Use-As-Is if zero cracks, J ≤ J_max, MTF ≥ 2× mission.',
          why: 'Provides objective aerospace PMP justification to save critical flight lots.'
        }
      ],
      caseStudies: [
        {
          tabLabel: 'Ex 1: Bias Trace (22% Cov → USE-AS-IS)',
          title: 'Scenario 1: Low-Current Analog Bias Trace — 22% Step Coverage (USE-AS-IS JUSTIFIED)',
          visual: {
            src: './assets/dpa_metal_step_coverage.jpg',
            title: '22% Step Coverage on 4 µm Al-1%Si Bias Line (150 µA DC)',
            caption: 'Fails TM 2018 50% visual threshold, but J_avg = 1.70×10⁴ A/cm² is 11.7× below the 2×10⁵ A/cm² EM limit.'
          },
          baselineSummary: 'Rad-Hard Op-Amp · Al-1%Si · t_nom = 1.0 µm, t_min = 0.22 µm (22% coverage), W = 4.0 µm · Zero cracks · Max T_j = 110 °C, 15-yr mission.',
          targetSummary: 'Worst-Case Bias Current I = 150 µA DC · A_min = 8.8×10⁻⁹ cm² · J = 1.70×10⁴ A/cm² (8.5% of J_max) · Black\'s MTF > 100,000 yr → USE-AS-IS.',
          impacts: [
            { value: '22% Step Coverage', label: 'Fails TM 2018 50% Visual Gate' },
            { value: '1.70×10⁴ A/cm²', label: 'Calculated J (vs 2×10⁵ Limit)' },
            { value: '11.7× J Margin', label: 'Well Below EM Threshold' },
            { value: 'USE-AS-IS', label: 'Recommended MRB Disposition' }
          ],
          changes: [
            { tag: 'Inspection', subsystem: 'FIB/SEM Step Measurement', from27: 'Visual check flags 22% coverage (<50% Class V limit).', to981: '52° tilt-corrected FIB/SEM confirms t_min = 0.22 µm, W = 4.0 µm, zero cracks/voids.', impact: 'Confirms continuous Al-1%Si grain structure with no physical discontinuity.' },
            { tag: 'Testing', subsystem: 'Cross-Section Area A_min', from27: 'Nominal A_nom = 4.0 µm × 1.0 µm = 4.0×10⁻⁸ cm².', to981: 'Thinned A_min = (4.0×10⁻⁴ cm) × (0.22×10⁻⁴ cm) = 8.8×10⁻⁹ cm².', impact: 'Quantifies exact 4.55× area constriction at the oxide step.' },
            { tag: 'Testing', subsystem: 'Current Approximation & J', from27: 'No current density calculation in standard TM 2018 report.', to981: 'Internal bias mirror bounded at I_max = 150 µA → J = 1.5×10⁻⁴ / 8.8×10⁻⁹ = 1.70×10⁴ A/cm².', impact: 'J is only 8.5% of the 2.0×10⁵ A/cm² Al-1%Si spaceflight EM limit.' },
            { tag: 'Materials', subsystem: 'Black\'s Equation MTF', from27: 'Nominal MTF reduced by (1.0/0.22)² = 20.7×.', to981: 'Even after 20.7× reduction, MTF at 110 °C exceeds 100,000 years (≫ 15-yr mission).', impact: 'Supports formal MRB Use-As-Is sign-off with >10× current-density margin.' }
          ]
        },
        {
          tabLabel: 'Ex 2: Output Driver (28% Cov → REJECT)',
          title: 'Scenario 2: High-Current Output Driver — 28% Step Coverage (REJECT LOT)',
          visual: {
            src: './assets/dpa_metal_step_coverage.jpg',
            title: '28% Step Coverage on 2 µm Pure-Al Driver (50 mA DC)',
            caption: 'Current crowding reaches J = 8.93×10⁶ A/cm² (44.6× above 2×10⁵ A/cm² limit), causing rapid EM voiding.'
          },
          baselineSummary: 'Bus Transceiver · Pure Al (no Cu/TiW) · t_nom = 1.0 µm, t_min = 0.28 µm (28% coverage), W = 2.0 µm · Max T_j = 125 °C.',
          targetSummary: 'Worst-Case Output I_OL = 50 mA DC · A_min = 5.6×10⁻⁹ cm² · J = 8.93×10⁶ A/cm² (4,464% of J_max) · Black\'s MTF < 1 yr → REJECT.',
          impacts: [
            { value: '28% Step Coverage', label: 'Fails TM 2018 Visual Gate' },
            { value: '8.93×10⁶ A/cm²', label: '44.6× Over 2×10⁵ Limit!' },
            { value: '< 1 Year MTF', label: 'Fails 15-Yr Space Mission' },
            { value: 'REJECT LOT', label: 'Mandatory MRB Scrap / Re-Procure' }
          ],
          changes: [
            { tag: 'Inspection', subsystem: 'FIB/SEM Step Measurement', from27: '28% step coverage on 2.0 µm output finger.', to981: 'A_min = (2.0×10⁻⁴ cm) × (0.28×10⁻⁴ cm) = 5.6×10⁻⁹ cm².', impact: 'Narrow 2 µm trace leaves minimal cross-sectional area.' },
            { tag: 'Testing', subsystem: 'Current Approximation & J', from27: 'Rated I_OL = 50 mA DC.', to981: 'J = 0.050 A / 5.6×10⁻⁹ cm² = 8.93×10⁶ A/cm².', impact: 'Exceeds Pure Al spaceflight EM ceiling (2×10⁵ A/cm²) by 44.6×.' },
            { tag: 'Materials', subsystem: 'Black\'s MTF & Joule Heating', from27: 'Pure Al E_a = 0.55 eV (no Cu grain-boundary pinning).', to981: 'Black\'s MTF collapses to <1 year at 125 °C plus local I²R self-heating.', impact: 'High risk of open-circuit flight failure; MRB must REJECT lot.' }
          ]
        },
        {
          tabLabel: 'Ex 3: Pulsed + TiW Shunt (35% → CONDITIONAL)',
          title: 'Scenario 3: Pulsed Gate Driver + TiW Barrier — 35% Coverage (CONDITIONAL USE-AS-IS)',
          visual: {
            src: './assets/dpa_fib_cross_section.jpg',
            title: '35% Coverage on 6 µm Al-Cu + TiW Shunt (80 mA pk @ 10% Duty)',
            caption: 'Duty-cycle averaging keeps J_avg = 3.17×10⁵ A/cm² (< 5×10⁵ limit), but J_RMS = 1.00×10⁶ A/cm² requires thermal check.'
          },
          baselineSummary: 'Gate Driver IC · Al-0.5%Cu + TiW Barrier · t_nom = 1.2 µm, t_min = 0.42 µm (35% coverage), W = 6.0 µm · T_j = 115 °C.',
          targetSummary: 'Pulsed I_pk = 80 mA @ 10% Duty (I_avg = 8 mA, I_RMS = 25.3 mA) · J_avg = 3.17×10⁵ A/cm² (63.5% of J_max) · J_RMS = 1.00×10⁶ A/cm² → CONDITIONAL.',
          impacts: [
            { value: '35% Step Coverage', label: 'Fails Class V 50% (Passes 30% B)' },
            { value: '3.17×10⁵ A/cm²', label: 'J_avg (63.5% of 5×10⁵ Limit)' },
            { value: '1.00×10⁶ A/cm²', label: 'J_RMS Joule Heating Check' },
            { value: 'CONDITIONAL', label: 'Verify TiW Shunt & Pulse Width' }
          ],
          changes: [
            { tag: 'Testing', subsystem: 'DC vs. Pulsed Duty Averaging', from27: 'Naive DC peak calculation (80 mA) gives J = 3.17×10⁶ A/cm² (FAIL).', to981: 'I_avg = 80 mA × 0.10 = 8 mA → J_avg = 3.17×10⁵ A/cm² (< 5×10⁵ Al-Cu limit).', impact: 'Unidirectional EM depends on time-averaged current I_avg.' },
            { tag: 'Testing', subsystem: 'J_RMS Joule Self-Heating Check', from27: 'Ignoring RMS current underestimates peak pulse heating.', to981: 'I_RMS = 80 mA × √0.10 = 25.3 mA → J_RMS = 1.00×10⁶ A/cm² (2× J_max).', impact: 'Verify pulse width < thermal time constant (~1 µs) so neck does not overheat.' },
            { tag: 'Materials', subsystem: 'TiW Barrier Shunt Verification', from27: 'Standard SEM image.', to981: 'High-mag FIB/SEM confirms continuous TiW barrier under Al-Cu neck.', impact: 'Provides redundant shunt path; supports Conditional Use-As-Is.' }
          ]
        },
        {
          tabLabel: 'Ex 4: Micro-Crack / <10% Cov (REJECT)',
          title: 'Scenario 4: Structural Micro-Crack / <10% Coverage (AUTOMATIC REJECT)',
          visual: {
            src: './assets/dpa_fib_cross_section.jpg',
            title: 'Structural Crack & <10% Constriction Over Steep Contact Window',
            caption: 'Even at 50 µA bias current, a physical crack or <10% coverage fractures during thermal cycling—cannot be waived.'
          },
          baselineSummary: 'CMOS Logic · Al-0.5%Cu · t_nom = 1.0 µm, t_min = 0.08 µm (8% coverage) + visible micro-crack at step corner · I = 50 µA.',
          targetSummary: 'Although J = 1.25×10⁴ A/cm² is tiny, structural crack + <10% coverage = AUTOMATIC REJECT (thermal-cycle open hazard).',
          impacts: [
            { value: '8% + Micro-Crack', label: 'Severe Structural Discontinuity' },
            { value: '1.25×10⁴ A/cm²', label: 'Low J CANNOT Waive Cracks' },
            { value: 'Thermal Open Risk', label: '-55/+125 °C Fatigue Fracture' },
            { value: 'REJECT LOT', label: 'Zero-Waiver Structural Defect' }
          ],
          changes: [
            { tag: 'Physical', subsystem: 'Physical Crack Discontinuity', from27: 'Crack visible in FIB cross-section at oxide step base.', to981: 'Current density J calculation is INVALID across a cracked/delaminated grain boundary.', impact: 'CTE cycling propagates the crack into a hard open circuit.' },
            { tag: 'Inspection', subsystem: '<10% Coverage Uncertainty', from27: '8% coverage (80 nm remaining Al).', to981: 'Below 10%, SEM edge-resolution uncertainty (±20 nm) makes A_min unquantifiable.', impact: 'Lot must be rejected regardless of low circuit current.' }
          ]
        }
      ],
      decisionRows: [
        { scenario: 'DPA SEM shows <30%/50% step coverage on low-current bias line', cite: 'MIL-PRF-38535 + MIL-STD-883 TM 2018 + Current Density J', phase: 'DPA / MRB', pitfall: 'Waiving without checking for physical cracks or bounding I_max.', action: 'method', std: 'MIL-STD-883', q: '2018' },
        { scenario: 'High-current output driver or power bus shows <50% thinning', cite: 'MIL-PRF-38535 J_max (2×10⁵–5×10⁵ A/cm²) vs J = I/(W·t_min)', phase: 'DPA / MRB', pitfall: 'Using I_avg without checking J_RMS Joule heating on pulsed drivers.', action: 'method', std: 'MIL-STD-883', q: '2018' },
        { scenario: 'Verify MIL-PRF-38535 QML-V vs. QML-Q microcircuit screening rules', cite: 'MIL-PRF-38535 Screening Guide', phase: 'Microcircuits', pitfall: 'Missing SEM TM 2018 wafer-lot acceptance on QML-Q parts.', action: 'guide', value: 'qmlv' },
        { scenario: 'Prepare DPA cross-section on <2 µm CMOS metallization', cite: 'Pt Strap + Ga+ FIB Mill + 52° SEM Tilt Correction', phase: 'DPA Lab', pitfall: 'Using mechanical polish (smears Al) or forgetting sin(52°) tilt factor.', action: 'method', std: 'MIL-STD-883', q: '2018' }
      ],
      pitfalls: [
        'Using nominal thickness t_nom instead of minimum thinned neck thickness t_min in J = I / (W · t_min).',
        'Forgetting SEM stage tilt correction (t_true = t_apparent / sin 52°)—underestimating thickness by ~21%.',
        'Attempting to waive a physical crack, void, or <10% constriction using a low current density calculation.',
        'Applying Al-Cu EM limits (5×10⁵ A/cm²) to legacy Pure Al or Al-1%Si dice (limited to 2×10⁵ A/cm²).',
        'Checking only J_avg on low-duty-cycle pulsed drivers while ignoring J_RMS Joule self-heating.',
        'Using mechanical cross-section polishing on soft Al traces, which smears metal across the step and hides thinning.'
      ]
    },
    {
      id: 'ipc6012-class3-lot-acceptance',
      hasIpc6012Calc: true,
      tabLabel: 'IPC-6012 Class 3 & 3/A',
      eyebrow: 'PCB FABRICATION · COUPONS · IST · SPACE ADDENDUM',
      title: 'IPC-6012 Class 3 & Space Addendum (3/A): Coupons, IST, Microsections & Lot Acceptance',
      subtitle: 'Complete production-panel vs. lot-sample acceptance criteria, microsection pass/fail limits, Interconnect Stress Testing (IST), PCB fab defect root causes, and IPC-6012ES Space Addendum deltas.',
      summary: 'High-reliability Class 3 and Space Addendum (3/A) printed boards are qualified per lot and per panel using sacrificial IPC-2221/2222 test coupons and destructive board DPA—catching plating voids, inner-layer separation (ICD), resin smear, thin wrap copper, and microvia target-pad cracks before flight assembly.',
      passFailTitle: '1a-ii. Precap-Style Visual Pass / Fail Inspection Atlas (Coupons, Microsections & ENIG)',
      comparisonTitle: '1b. IPC-6012 Class 3 vs. Space Addendum (3/A) Lot Acceptance & Microsection Criteria',
      comparisonCols: ['Requirement / Parameter', 'IPC-6012 Class 3 Baseline', 'Class 3 Verification / Note', 'Space Addendum (IPC-6012ES 3/A)', 'Engineering Delta & Reject Impact'],
      inspectionTitle: '1d. PCB Fabrication Process Map: Where Lot-Acceptance Defects Originate & How Coupons Catch Them',
      inspectionCols: ['Fab Stage', 'Feature / Defect Origin', 'Process Failure Mechanism', 'Class 3 Coupon / Inspection Gate', 'Space 3/A Extra Gate & Reject Rule'],
      caseStudiesTitle: '1e. Real-World Lot Acceptance & DPA Reject Case Studies (IPC-6012 Class 3 & 3/A)',
      caseStudiesCols: ['Discipline', 'Sub-Process / Gate', 'Nominal / Assumed State', 'Lot-Acceptance Finding (Coupon / IST / DPA)', 'Engineering Rationale & Lot Disposition'],
      keyNumbers: [
        { value: '25 µm / 20 µm', label: 'Min PTH Cu Plating (Avg / Min) Class 3 · 3/A: Zero Voids' },
        { value: '100% Per-Panel', label: 'Coupon A/B Microsection (As-Rec + Thermal Stress) for 3/A' },
        { value: '10% ΔR Fail', label: 'IST (TM 2.6.26) & Thermal Shock Resistance Threshold' },
        { value: '≥ 50 µm / 0', label: 'Space 3/A Internal Annular Ring & Zero Barrel Cracks/Voids' }
      ],
      principles: [
        'Class 3 vs. Space Addendum (IPC-6012E / IPC-6012ES 3/A): Class 3 governs high-reliability avionics/defense PCBs where downtime is unacceptable; Space Addendum 3/A adds zero-void PTH plating, ≥50 µm (2 mil) internal annular ring, mandatory 100% per-panel Coupon A/B microsectioning, and sacrificial board DPA.',
        'Per-Panel vs. Sample-Based Lot Acceptance (Tables 4-1 / 4-2, C=0): Under Class 3, Coupon A/B microsections may be sampled per lot (C=0 AQL) if SPC is approved, whereas Space 3/A requires Coupon A/B on EVERY production panel (both corners). Electrical continuity/isolation is 100% per-board; solderability, peel strength, and cleanliness are per-lot C=0.',
        'Why Coupons Sit on Panel Corners: Copper plating thickness drops at panel edges/corners (high current-density thief/throwing-power effects) and lamination registration skew is worst at corners—so Coupon A/B/D on opposite corners bound the worst-case flight board.',
        'As-Received vs. Thermal Stress (288 °C Solder Float / 6× Reflow): As-received microsections measure plating thickness and drill quality; thermally stressed coupons (TM 2.6.8, 288 °C × 10 s or 6× lead-free/SnPb reflow) force Z-axis CTE expansion (60 ppm/°C resin vs. 17 ppm/°C Cu) to expose latent barrel cracks, knee cracks, and ICD.',
        'IST (IPC-TM-650 2.6.26) Physics: Unlike a 10 s solder float, IST cycles DC Joule heating through Coupon D daisy-chains (25 °C ↔ 150 °C for 500+ cycles after 3×/6× reflow preconditioning), catching weak electroless-to-foil ICD bonds and stacked microvia interface fatigue via >10% ΔR rise.',
        'Sacrificial Board DPA (3/A): Space Addendum 3/A often requires sacrificing 1 populated/bare production board per lot (in addition to rail coupons) to microsection actual flight-grid BGAs, blind/buried vias, and stacked microvias where coupon geometry cannot replicate local copper density.'
      ],
      families: [
        {
          title: 'Coupon A/B: PTH & Microvia Microsection (TM 2.1.1 / 2.6.8)',
          methods: [
            { label: 'IPC-TM-650 2.1.1', action: 'method', std: 'IPC', q: '6012' }
          ],
          stress: 'As-received + 288 °C 10 s solder float (or 6× reflow) thermal stress cross-section of plated through-holes, blind/buried vias, and microvias.',
          catches: 'Thin Cu (<25 µm avg / 20 µm min), barrel/corner cracks, plating voids, resin smear/ICD, wicking (>80 µm Class 3 / >50 µm 3/A), and etchback out-of-spec.',
          whenToUse: 'Per-lot (C=0) for Class 3; mandatory 100% per-panel (2 opposite corners) for Space Addendum 3/A.'
        },
        {
          title: 'Coupon D: Interconnect Stress Testing — IST (TM 2.6.26)',
          methods: [
            { label: 'IPC-TM-650 2.6.26', action: 'method', std: 'IPC', q: '6012' }
          ],
          stress: '3× or 6× reflow preconditioning followed by 500+ DC Joule-heating thermal cycles (25 °C ↔ 150 °C) monitoring sense-net & power-net resistance.',
          catches: 'Latent Inner-Layer Separation (ICD), microvia target-pad interface cracking, and PTH knee fatigue missed by static 288 °C float.',
          whenToUse: 'Per-lot C=0 (typically 2–6 coupons/lot) for high-layer-count (≥10L), HDI microvia, or Space 3/A lots.'
        },
        {
          title: 'Sacrificial Board DPA (Flight-Board Destructive Audit)',
          methods: [
            { label: 'IPC-6012ES (Space)', action: 'method', std: 'IPC', q: '6012' }
          ],
          stress: 'Sectioning actual flight-pattern BGA fanout vias, stacked microvias, and dense power planes on 1 sacrificial board from the lot.',
          catches: 'Local plating starvation in dense BGA arrays, resin-starved prepreg voids, and wrap-copper delamination not seen on edge coupons.',
          whenToUse: 'Required by Space Addendum 3/A and high-reliability NASA/DoD SCDs on every production lot.'
        },
        {
          title: '100% Electrical Test & Cleanliness (ROSE / Ion Chromatography)',
          methods: [
            { label: 'IPC-TM-650 2.3.25', action: 'method', std: 'IPC', q: '6012' }
          ],
          stress: '100% flying-probe or bed-of-nails netlist continuity/isolation (≥100 MΩ) + ionic contamination audit (ROSE ≤1.56 µg/cm² NaCl eq. or IC).',
          catches: 'Etch shorts/opens, inner-layer copper slivers, and corrosive plating/HASL/etchant residues that drive CAF growth.',
          whenToUse: '100% per-board for electrical test; per-lot sample (min 1–2 boards) for ROSE / IC cleanliness.'
        },
        {
          title: 'Coupon S & P: Solderability, Peel Strength & 5× Rework Sim',
          methods: [
            { label: 'J-STD-003 (Solderability)', action: 'method', std: 'IPC', q: '003' }
          ],
          stress: 'Steam-aged (8 hr) dip-and-look / wetting balance on Coupon S, 90° copper peel test (≥0.70 N/mm), and 5× hand-solder rework simulation (3/A).',
          catches: 'ENIG Black Pad (hyper-corroded Ni), oxidized OSP/HASL, weak oxide/prepreg peel bond, and pad lifting during flight rework.',
          whenToUse: 'Per-lot C=0 sample testing prior to releasing flight boards to SMT/PBA assembly.'
        },
        {
          title: 'Coupon E / H & Space Outgassing (MIR, DWV & ASTM E595)',
          methods: [
            { label: 'ASTM E595 (Outgassing)', action: 'method', std: 'NASA', q: 'E595' }
          ],
          stress: 'Moisture & Insulation Resistance (MIR), Dielectric Withstanding Voltage (DWV), and vacuum outgassing (TML ≤1.0%, CVCM ≤0.10%).',
          catches: 'Conductive Anodic Filament (CAF) susceptibility, solder-mask dielectric breakdown, and uncured resin/mask outgassing in space.',
          whenToUse: 'Lot/material qualification and Space Addendum 3/A lot acceptance.'
        }
      ],
      visualGallery: [
        {
          src: './assets/ipc6012_panel_coupons.jpg',
          tag: 'Panel & Coupons',
          title: 'Production Panel Layout: Corner Coupon A/B/D/S/Z/W Placement',
          caption: 'Shows why IPC-2221/2222 coupons sit on opposite panel corners—capturing worst-case Cu plating throwing power and lamination registration.'
        },
        {
          src: './assets/ipc6012_microsection_defects.jpg',
          tag: 'Microsection',
          title: 'PTH & Stacked Microvia Microsection: Class 3 vs. Space 3/A Pass/Fail',
          caption: 'Illustrates ≥25/20 µm PTH Cu, ≥50 µm 3/A internal annular ring, ICD separation, plating voids, knee cracks, wicking, and microvia pad cracks.'
        },
        {
          src: './assets/ipc6012_ist_thermal_cycle.jpg',
          tag: 'IST (TM 2.6.26)',
          title: 'Interconnect Stress Testing (IST): 25↔150 °C Cycling & 10% ΔR Limit',
          caption: 'Compares DC Joule-heating thermal cycles on Coupon D, showing healthy >500-cycle pass vs. early <200-cycle latent ICD failure.'
        }
      ],
      passFailPlates: [
        {
          category: 'PTH Plating',
          clause: 'IPC-6012 §3.6.2 / 3/A',
          fabOrigin: 'Step 5: Acid Cu Electroplating',
          src: './assets/ipc6012_pf_pth_plating.jpg',
          title: 'PTH Copper Barrel Thickness & Plating Voids (Coupon A/B)',
          passCriteria: '≥ 25 µm (1.0 mil) avg and ≥ 20 µm (0.8 mil) min barrel Cu across 3 measurements/wall; ZERO voids in Space 3/A.',
          failCriteria: 'Any wall < 20 µm min, knee constriction (16 µm), or any plating void in 3/A (Class 3 allows max 1 minor void ≤ 5% wall, never at foil interface).'
        },
        {
          category: 'ICD & Desmear',
          clause: 'IPC-6012 §3.6.2.11 / 3/A',
          fabOrigin: 'Step 4: KMnO₄ / Plasma Desmear',
          src: './assets/ipc6012_pf_icd_smear.jpg',
          title: 'Inner-Layer Separation (ICD) & Resin Smear vs. 3-Point Foil Bond',
          passCriteria: 'Clean 3-point Cu-to-Cu foil bond with positive etchback (5–50 µm 3/A) and zero dark epoxy smear or hairline gap.',
          failCriteria: 'Any resin smear or hairline ICD separation at inner-layer foil interface (even if it only appears after 288 °C float or IST).'
        },
        {
          category: 'Annular Ring',
          clause: 'IPC-6012 §3.6.2.1 / 3/A',
          fabOrigin: 'Step 2 & 3: Lamination Skew + CNC Drill',
          src: './assets/ipc6012_pf_annular_ring.jpg',
          title: 'Internal & External Annular Ring Concentricity vs. Pad Breakout',
          passCriteria: 'Internal annular ring ≥ 25 µm (1.0 mil) Class 3 or ≥ 50 µm (2.0 mil) Space 3/A; external supported pad ≥ 50 µm.',
          failCriteria: 'Drill tangency, pad breakout, or internal ring < 50 µm on Space 3/A (corner coupons catch worst press skew).'
        },
        {
          category: 'HDI & Microvia',
          clause: 'IPC-6012 §3.6.2.15 / 3/A',
          fabOrigin: 'Step 3 & 6: Laser Drill + Cu Via Fill',
          src: './assets/ipc6012_pf_microvia_wrap.jpg',
          title: 'Stacked Microvia Target-Pad Integrity & Via-in-Pad Wrap Copper',
          passCriteria: 'Void-free Cu fill, intact target-pad bond after 6× reflow (1000× SEM), and ≥ 15–20 µm continuous wrap Cu (3/A).',
          failCriteria: 'Hairline target-pad crack, central keyhole void, or wrap-copper seam/separation (causes BGA pad lift).'
        },
        {
          category: 'Thermal Stress',
          clause: 'IPC-TM-650 2.6.8 / 3/A',
          fabOrigin: 'Step 2 & 3: Press Cure + Drill',
          src: './assets/ipc6012_pf_wicking_delam.jpg',
          title: 'Wicking & Post-288 °C Thermal-Stress Laminate Delamination',
          passCriteria: 'Wicking ≤ 80 µm (Class 3) or ≤ 50 µm (Space 3/A), zero laminate blisters, and zero measling after 288 °C float.',
          failCriteria: 'Cu wicking > 80 µm (Class 3) / > 50 µm (3/A) along fractured glass fibers, or any post-stress resin delamination.'
        },
        {
          category: 'Final Finish',
          clause: 'J-STD-003 / IPC-4552',
          fabOrigin: 'Step 7: ENIG Immersion Au Bath',
          src: './assets/ipc6012_pf_enig_blackpad.jpg',
          title: 'ENIG Ni-P / Au Interface (Normal Wetting vs. Black Pad Corrosion)',
          passCriteria: 'Uniform 3–6 µm Ni-P + 0.05–0.12 µm Au with ≥ 95% solder wetting on steam-aged Coupon S (and 5× rework pass).',
          failCriteria: 'Hyper-corroded Ni-P grain-boundary spikes ("Black Pad") or < 95% dewetting on Coupon S.'
        }
      ],
      comparisonMatrix: [
        {
          category: 'Lot Sampling (Panel vs. Lot)',
          param: 'Coupon A/B Microsection Frequency',
          spec27: 'Per-lot C=0 sample (min 1–2 panels/lot with SPC)',
          classB: 'As-received + 288 °C thermal stress on sample panels',
          classS: '100% EVERY production panel (2 opposite corners)',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Space 3/A prohibits sampling for PTH microsections; every panel is sectioned.'
        },
        {
          category: 'Lot Sampling (Panel vs. Lot)',
          param: 'Sacrificial Flight Board DPA',
          spec27: 'Not required (coupons suffice unless specified)',
          classB: 'Optional on complex HDI / BGA designs',
          classS: 'Mandatory 1 sacrificial board/lot (3/A DPA)',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Verifies actual BGA fanout & stacked microvias inside the active circuit area.'
        },
        {
          category: 'Lot Sampling (Panel vs. Lot)',
          param: 'Electrical Continuity & Isolation',
          spec27: '100% of boards (netlist verified)',
          classB: '100% per-board flying probe / fixture (≥100 MΩ)',
          classS: '100% per-board + Coupon E/H MIR & DWV lot audit',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Zero unverified boards may ship under either Class 3 or 3/A.'
        },
        {
          category: 'Lot Sampling (Panel vs. Lot)',
          param: 'Solderability, Cleanliness & Peel',
          spec27: 'Per-lot C=0 sample (Table 4-1 / 4-2)',
          classB: 'Coupon S (J-STD-003) + ROSE (≤1.56 µg/cm²) + Peel',
          classS: 'Per-lot C=0 + Ion Chromatography + 5× Rework Sim',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: '3/A adds 5× hand-rework thermal simulation and tighter ionic limits.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'PTH Copper Barrel Thickness',
          spec27: '≥ 25 µm (1.0 mil) avg · ≥ 20 µm (0.8 mil) min',
          classB: '25 µm avg / 20 µm min (single-point low = reject)',
          classS: '≥ 25 µm avg / 20 µm min; NO localized thin-wall <20 µm',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Measured at 3 points per barrel wall on both sides of the hole.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'PTH Barrel & Knee Plating Voids',
          spec27: 'Class 3: max 1 void/panel ≤5% of wall, ≤3 holes',
          classB: 'Strictly zero voids at inner-layer foil interfaces',
          classS: 'ZERO voids permitted anywhere in PTH/via (3/A)',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Any single plating void in a Space 3/A microsection rejects the panel/lot.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'Internal Annular Ring (After Drill)',
          spec27: '≥ 25 µm (1.0 mil) min internal annular ring',
          classB: '90° drill breakout allowed? NO (0 breakout)',
          classS: '≥ 50 µm (2.0 mil) min internal annular ring (3/A)',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Space 3/A doubles internal annular ring requirement to 2.0 mil.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'External Annular Ring (Supported)',
          spec27: '≥ 50 µm (2.0 mil) min external annular ring',
          classB: 'No breakout; 20% pad reduction for etch/pits',
          classS: '≥ 50 µm (2.0 mil) + zero solder-mask encroachment',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'External pads must preserve full solder fillet land.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'Wicking (Cu Migration into Glass)',
          spec27: '≤ 80 µm (3.1 mil) max wicking (Class 3)',
          classB: 'Must not violate min conductor spacing',
          classS: '≤ 50 µm (2.0 mil) max wicking (Space 3/A)',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Excessive wicking indicates aggressive drill/desmear fracturing glass bundles.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'Etchback / Resin Recession',
          spec27: 'Positive etchback: 5–80 µm (Class 3)',
          classB: 'Resin recession max 80 µm after thermal stress',
          classS: 'Positive etchback 5–50 µm; 3-point foil contact',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Negative etchback / resin smear blocks 3-point foil-to-barrel grip.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'Barrel / Knee / Foil Cracks & ICD',
          spec27: 'Zero cracks in Cu barrel, knee, foil, or target pad',
          classB: 'Zero ICD (inner-layer separation) after 288 °C float',
          classS: 'Zero cracks/ICD after 6× reflow + 100×–500× SEM check',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Any barrel, corner, or ICD crack is an automatic non-waivable lot reject.'
        },
        {
          category: 'IST & Thermal Stress',
          param: 'IST Preconditioning (Reflow Sim)',
          spec27: '3× or 6× reflow @ 230–260 °C prior to cycling',
          classB: '3× SnPb (230 °C) or 6× Pb-free (245–260 °C)',
          classS: '6× worst-case assembly + rework thermal profile',
          severity: 'Test Addition',
          severityTone: 'test',
          delta: 'Preconditioning mimics full SMT + rework before IST cycling begins.'
        },
        {
          category: 'IST & Thermal Stress',
          param: 'IST Resistance Shift Limit (% ΔR)',
          spec27: 'Fail at > 10% ΔR increase (IPC-TM-650 2.6.26)',
          classB: '500 cycles @ 150 °C (standard Class 3 target)',
          classS: '500–1000 cycles @ 150 °C with < 5–10% ΔR + post-IST section',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Post-IST microsection confirms no micro-cracking even if ΔR < 10%.'
        },
        {
          category: 'Space Addendum 3/A Deltas',
          param: 'Wrap Copper (Cap / Via-in-Pad)',
          spec27: 'Class 3: ≥ 12 µm wrap Cu (continuous)',
          classB: 'Button-plate or full-panel wrap permitted',
          classS: '3/A: ≥ 15–20 µm wrap Cu; zero seam/separation',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Weak wrap-Cu seam lifts BGA pads during reflow.'
        },
        {
          category: 'Space Addendum 3/A Deltas',
          param: 'Outgassing & Dielectric Integrity',
          spec27: 'Class 3: UL 94V-0 / IPC-4101 laminate spec',
          classB: 'Standard solder mask & resin cure',
          classS: 'ASTM E595 (TML ≤1.0%, CVCM ≤0.10%) + zero measling',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Space 3/A rejects any white-spot measling or outgassing nonconformance.'
        },
        {
          category: 'Space Addendum 3/A Deltas',
          param: 'Stacked Microvia Qualification',
          spec27: 'Max 2–3 stacked levels; stagger preferred',
          classB: 'IST or 6× reflow + microsection of fill/interface',
          classS: '3/A: ≥1000× SEM check of Cu-fill-to-target-pad interface',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Target-pad "weak interface" separation is the #1 HDI flight risk.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'Negative Etchback',
          spec27: 'Class 3: ≤ 13 µm (0.5 mil) max negative etchback',
          classB: 'Must not leave resin smear on inner foil',
          classS: 'Space 3/A: 0 µm negative etchback (prohibited)',
          severity: 'Critical Blocker',
          severityTone: 'blocker',
          delta: 'Space 3/A mandates neutral-to-positive etchback for 3-point Cu grip.'
        },
        {
          category: 'Space Addendum 3/A Deltas',
          param: 'Min Dielectric & 2-Ply Prepreg',
          spec27: 'Class 3: per IPC-4101 / design drawing',
          classB: 'Single-ply allowed if hi-pot passes',
          classS: '3/A: ≥ 2 plies glass & ≥ 87.5 µm (3.5 mil) dielectric',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Prevents single-pinhole dielectric shorts between power/GND planes.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'Conductor Width / Etch Reduction',
          spec27: 'Class 3: ≤ 20% max reduction from nominal',
          classB: 'Trapezoid etch factor checked at outer/inner layers',
          classS: '3/A: ≤ 20% + controlled impedance Coupon Z (±10%)',
          severity: 'Design Change',
          severityTone: 'design',
          delta: 'Over-etching compromises current-carrying capacity and impedance.'
        },
        {
          category: 'Microsection Pass/Fail',
          param: 'Nail-Heading & Plating Nodules',
          spec27: 'Nail-heading ≤ 50% of inner foil thickness',
          classB: 'Nodules must not reduce hole diameter below min',
          classS: '3/A: Minimal nail-heading; zero sharp nodules/burrs',
          severity: 'Material / Process',
          severityTone: 'process',
          delta: 'Severe nail-heading signals dull drill bits and high hole-wall stress.'
        }
      ],
      inspectionMatrix: [
        {
          phase: '1. Inner-Layer Print, Etch & AOI',
          feature: 'Trace Width, Spacing & Annular Pad Size',
          physicalDelta: 'Over-etching narrows fine lines/pads; under-etching leaves copper slivers.',
          insp27: '100% AOI of every inner layer before lamination.',
          insp981: 'AOI + Coupon microsection width/etch-factor audit.',
          why: 'Undersized inner pads shrink internal annular ring below 25 µm (Class 3) or 50 µm (3/A).'
        },
        {
          phase: '2. Oxide / Bondfilm & Lamination',
          feature: 'Resin Flow, Press Cure & Layer Registration',
          physicalDelta: 'Insufficient oxide or trapped moisture causes delamination; press skew shifts pads.',
          insp27: 'Visual/X-ray registration check + Tg/ΔTg DSC.',
          insp981: 'Thermal stress 288 °C float + 3/A zero-delamination & registration ≤50 µm ring.',
          why: 'Registration skew on panel corners drives internal annular ring breakout.'
        },
        {
          phase: '3. CNC Mechanical & Laser Drilling',
          feature: 'Hole Wall Roughness, Nail-Heading & Drill Wander',
          physicalDelta: 'Worn bits smear epoxy resin over inner Cu foils and fracture glass bundles.',
          insp27: 'Bit-hit limits + Coupon A/B hole-wall roughness check.',
          insp981: 'Zero nail-heading, wicking ≤50 µm, laser microvia target-pad intact.',
          why: 'Resin smear and glass fracture directly cause ICD and wicking rejects.'
        },
        {
          phase: '4. Desmear & Etchback (KMnO₄ / Plasma)',
          feature: '3-Point Foil Contact & Positive Etchback',
          physicalDelta: 'Under-desmear leaves insulating resin smear; over-desmear creates >80 µm recession.',
          insp27: 'Microsection verifies 5–80 µm etchback & clean Cu foils.',
          insp981: 'IST (TM 2.6.26) + 1000× SEM check for zero ICD separation.',
          why: 'Incomplete desmear is the #1 root cause of latent ICD failure during IST or reflow.'
        },
        {
          phase: '5. Electroless & Acid Cu Electroplating',
          feature: 'Throwing Power, Barrel Thickness & Void-Free Wall',
          physicalDelta: 'Low throwing power or trapped air bubbles leave thin knees (<20 µm) or barrel voids.',
          insp27: 'Class 3: ≥25 µm avg / 20 µm min; max 1 minor void.',
          insp981: '3/A: 100% per-panel corner coupons; ZERO plating voids allowed.',
          why: 'Corner coupons catch plating starvation before thin barrels crack in thermal cycling.'
        },
        {
          phase: '6. Via Fill, Planarization & Wrap Cu',
          feature: 'Void-Free Cu Fill & Cap-to-Barrel Wrap',
          physicalDelta: 'Dimples, keyholes in Cu-filled microvias, or contaminated wrap-Cu interface.',
          insp27: 'Wrap Cu ≥12 µm; voiding/dimple within IPC-6012 Table 3-4.',
          insp981: '3/A: ≥15–20 µm wrap Cu + sacrificial board microvia DPA.',
          why: 'Keyhole voids expand during reflow and pop BGA via-in-pad caps.'
        },
        {
          phase: '7. Solder Mask & Final Finish (ENIG/HASL)',
          feature: 'Ni-P Corrosion (Black Pad), Au Thickness & Mask Cure',
          physicalDelta: 'Hyper-active immersion Au corrodes Ni grain boundaries; under-cured mask outgasses.',
          insp27: 'Coupon S solderability (J-STD-003) + XRF Au/Ni thickness.',
          insp981: '3/A: Coupon S + 5× rework sim + ASTM E595 outgassing.',
          why: 'ENIG Black Pad causes brittle BGA solder joints that pass electrical test but snap in vibe.'
        },
        {
          phase: '8. Final Rout, Cleanliness & Netlist Test',
          feature: 'Ionic Cleanliness, Edge Cu Clearance & 100% Netlist',
          physicalDelta: 'Residual plating/etch salts or exposed edge Cu trigger dendritic/CAF shorts.',
          insp27: '100% electrical test + ROSE ≤1.56 µg/cm² NaCl eq.',
          insp981: '100% electrical test + IC ion audit + DWV/MIR on Coupon E/H.',
          why: 'Final gate ensuring zero latent shorts, opens, or ionic CAF hazards.'
        }
      ],
      caseStudies: [
        {
          tabLabel: 'Ex 1: Latent ICD Caught by IST',
          title: 'Scenario 1: 16-Layer Polyimide Flight Board — Latent ICD Passed 288 °C Float, Failed IST',
          visual: {
            src: './assets/ipc6012_ist_thermal_cycle.jpg',
            title: 'IST Cycle-to-Failure Curve Exposing Inner-Layer Separation (ICD)',
            caption: 'Coupon A passed a single 288 °C 10 s solder float, but Coupon D failed IST at 142 cycles (>10% ΔR) due to incomplete plasma desmear.'
          },
          baselineSummary: '16-layer polyimide avionics board · Class 3 + IST lot acceptance · As-received & 288 °C float Coupon A passed visual microsection.',
          targetSummary: 'Coupon D (IST TM 2.6.26, 6× reflow + 150 °C cycling) crossed +10% ΔR at Cycle 142; post-IST section revealed 0.8 µm ICD gap on Layer 7.',
          impacts: [
            { value: 'Passed Float', label: '288 °C 10 s Missed Defect' },
            { value: '142 Cycles', label: 'IST Failed (<500 Cycle Target)' },
            { value: '+14.8% ΔR', label: 'Exceeded 10% Limit' },
            { value: 'REJECT LOT', label: 'Plasma Desmear Root Cause' }
          ],
          changes: [
            { tag: 'Fab Root Cause', subsystem: 'Step 4: Plasma / KMnO₄ Desmear', from27: 'Residual 0.2 µm epoxy smear on Layer 7 power foil.', to981: 'Electroless Cu plated over smear rather than pure foil.', impact: 'Mechanical contact held during 10 s float but separated under cyclic Z-axis strain.' },
            { tag: 'Testing', subsystem: 'Coupon D IST (TM 2.6.26)', from27: 'Baseline resistance R₀ = 0.42 Ω.', to981: 'After 6× reflow + 142 cycles, ΔR surged +14.8% (>10% fail).', impact: 'Confirmed intermittent open circuit at temperature.' },
            { tag: 'Disposition', subsystem: 'Lot Acceptance Action', from27: 'Cannot waive intermittent inner-layer separation.', to981: 'Quarantine & scrap lot; re-qualify plasma desmear etch rate.', impact: 'Prevented catastrophic thermal-cycle open in flight.' }
          ]
        },
        {
          tabLabel: 'Ex 2: Corner-Panel Plating Void (3/A)',
          title: 'Scenario 2: Space Addendum 3/A — Corner Coupon A Reveals 17 µm Thin Knee & Barrel Void',
          visual: {
            src: './assets/ipc6012_microsection_defects.jpg',
            title: 'Space 3/A Per-Panel Microsection Reject (Void + <20 µm Cu)',
            caption: 'Center-panel boards appeared nominal, but Corner Coupon A showed 17 µm knee Cu and a 28 µm plating void—automatic 3/A reject.'
          },
          baselineSummary: '12-layer Rigid-Flex Space Processor · Space Addendum 3/A · 100% per-panel Coupon A/B required on opposite corners.',
          targetSummary: 'Panel #4 Corner A2 measured 17 µm min Cu at upper knee (<20 µm) + 1 barrel void (0 allowed in 3/A) → Panel #4 & suspect tank lot rejected.',
          impacts: [
            { value: '17 µm Min Cu', label: 'Below 20 µm Class 3/A Floor' },
            { value: '1 Barrel Void', label: 'Zero Voids Allowed (3/A)' },
            { value: '100% Panel', label: 'Caught by Corner Coupon A2' },
            { value: 'REJECT PANEL', label: 'Tank Throwing Power Audit' }
          ],
          changes: [
            { tag: 'Fab Root Cause', subsystem: 'Step 5: Acid Cu Electroplating', from27: 'High aspect-ratio (10:1) via at panel corner starved of Cu²⁺ flow.', to981: 'Brightener/leveler imbalance + air bubble trapped on corner rail.', impact: 'Created 17 µm knee constriction and a 28 µm barrel void.' },
            { tag: 'Testing', subsystem: 'Space 3/A Panel Sampling', from27: 'Class 3 sampling might have skipped Panel #4.', to981: '3/A 100% per-panel Coupon A/B caught the outlier panel immediately.', impact: 'Demonstrates why 3/A mandates every panel corner.' }
          ]
        },
        {
          tabLabel: 'Ex 3: Stacked Microvia Target-Pad Crack',
          title: 'Scenario 3: 3-High Stacked HDI Microvia — Target-Pad Crack After 6× Reflow',
          visual: {
            src: './assets/ipc6012_microsection_defects.jpg',
            title: 'Stacked Microvia Weak-Interface Separation Under 6× Reflow',
            caption: 'Laser-drilled 3-high stacked microvia separated cleanly at the Cu-fill-to-capture-pad interface after 6× 260 °C reflow preconditioning.'
          },
          baselineSummary: 'HDI 1–2–3 stacked microvia BGA fanout · 6× reflow preconditioning + sacrificial board DPA at 1000× magnification.',
          targetSummary: 'As-received microsection looked void-free, but post-6× reflow 1000× SEM revealed hairline separation across 60% of the L2→L3 target pad.',
          impacts: [
            { value: 'As-Rec: Pass', label: 'Hidden Until Thermal Stress' },
            { value: '6× Reflow', label: 'Exposed Weak Interface' },
            { value: '60% Crack', label: 'L2→L3 Target Pad Separation' },
            { value: 'REJECT LOT', label: 'Switch to Staggered Vias' }
          ],
          changes: [
            { tag: 'Fab Root Cause', subsystem: 'Step 3 & 6: Laser Drill + Via Fill', from27: 'Thin organic smear left on L3 target pad before Cu-fill plating.', to981: '6× reflow Z-axis expansion pulled the stacked Cu column off L3 pad.', impact: 'Classic "weak microvia interface" failure mode.' },
            { tag: 'Design / DPA', subsystem: 'Sacrificial Board DPA', from27: 'Edge coupon microvias had lower local resin thickness.', to981: 'Sacrificial BGA-field sectioning caught the worst-case stress.', impact: 'Lot rejected; design updated to staggered microvias for flight.' }
          ]
        },
        {
          tabLabel: 'Ex 4: ENIG Black Pad on Coupon S',
          title: 'Scenario 4: ENIG Final Finish — Hyper-Corroded Ni ("Black Pad") & Dewetting on Coupon S',
          visual: {
            src: './assets/ipc6012_panel_coupons.jpg',
            title: 'Coupon S Solderability & SEM/FIB Ni-P Spike Audit',
            caption: 'Coupon S failed <95% wetting under J-STD-003; FIB/SEM confirmed deep Ni-P grain-boundary corrosion spikes under immersion Au.'
          },
          baselineSummary: '8-layer ENIG flight board · Lot-sample Coupon S (8-hr steam age + dip-and-look per J-STD-003) + XRF Au/Ni thickness.',
          targetSummary: 'Coupon S showed 72% dewetting (<95% req); SEM revealed 0.8 µm mud-cracked Black Pad spikes into Electroless Ni → Strip/re-plate or scrap.',
          impacts: [
            { value: '72% Wetting', label: 'Fails J-STD-003 ≥95% Gate' },
            { value: '0.8 µm Spikes', label: 'Hyper-Corroded Ni-P' },
            { value: 'Brittle BGA', label: 'Snaps Under Vibe/Shock' },
            { value: 'REJECT FINISH', label: 'Audit Immersion Au Bath' }
          ],
          changes: [
            { tag: 'Fab Root Cause', subsystem: 'Step 7: ENIG Immersion Au Bath', from27: 'Excessive immersion Au dwell/phosphorus drift (Au > 0.15 µm).', to981: 'Galvanic corrosion dissolved Ni grain boundaries beneath the Au.', impact: 'Gold floats into SnPb solder leaving oxidized Ni3P—zero bond strength.' },
            { tag: 'Testing', subsystem: 'Coupon S Lot Gate', from27: '100% electrical test passed (bare board continuity unaffected).', to981: 'Per-lot Coupon S solderability caught the finish defect pre-SMT.', impact: 'Saved flight BGA assemblies from latent brittle fracture.' }
          ]
        },
        {
          tabLabel: 'Ex 5: Corner Annular Ring (3/A)',
          title: 'Scenario 5: Space 3/A — Corner-Panel Registration Skew Drops Internal Ring to 18 µm',
          visual: {
            src: './assets/ipc6012_pf_annular_ring.jpg',
            title: 'Internal Annular Ring: 18 µm Corner Skew vs. 50 µm Space 3/A Floor',
            caption: 'Board passed Class 3 25 µm? No—18 µm fails both Class 3 (25 µm) and Space 3/A (50 µm) due to press lamination skew.'
          },
          baselineSummary: '14-layer Space Payload PCB · Space Addendum 3/A · Min internal annular ring ≥ 50 µm (2.0 mil) required on all panel corners.',
          targetSummary: 'Corner Coupon B2 measured 18 µm internal annular ring on Layer 11 (press skew 65 µm) → Panel & affected press book rejected.',
          impacts: [
            { value: '18 µm Ring', label: 'Fails 50 µm 3/A (& 25 µm Cl 3)' },
            { value: '65 µm Skew', label: 'Corner Press Registration Shift' },
            { value: 'Zero Breakout', label: 'Required for Space Flight' },
            { value: 'REJECT PANEL', label: 'Re-Pin Lamination Tooling' }
          ],
          changes: [
            { tag: 'Fab Root Cause', subsystem: 'Step 2 & 3: Lamination + Drill', from27: 'Inner-layer core shrinkage not compensated in artwork scaling.', to981: 'Combined with CNC drill wander, ring dropped to 18 µm on corner B2.', impact: 'High risk of foil-to-barrel break during thermal shock.' },
            { tag: 'Disposition', subsystem: '3/A Per-Panel Coupon Gate', from27: 'X-ray drill-target check missed inner-layer skew.', to981: '100% per-panel Coupon A/B microsection isolated the skewed panels.', impact: 'Only confirmed ≥50 µm panels released to flight.' }
          ]
        },
        {
          tabLabel: 'Ex 6: Via-in-Pad Wrap Cu Seam',
          title: 'Scenario 6: Via-in-Pad Cap Separation During Space 3/A 5× Rework Simulation',
          visual: {
            src: './assets/ipc6012_pf_microvia_wrap.jpg',
            title: 'Wrap Copper Seam & Cap-Pad Lift Under 5× Rework Sim',
            caption: 'Insufficient wrap copper (8 µm vs. 15–20 µm 3/A) and organic planarization residue caused BGA cap separation during 5× rework.'
          },
          baselineSummary: '10-layer BGA Via-in-Pad (VIPPO) board · Space Addendum 3/A · Requires ≥15–20 µm wrap Cu + 5× hand-rework simulation.',
          targetSummary: 'Post-5× rework microsection revealed 8 µm wrap Cu and a 40 µm separation seam at the via-fill/cap interface → Lot rejected.',
          impacts: [
            { value: '8 µm Wrap Cu', label: 'Below 15–20 µm 3/A Limit' },
            { value: '5× Rework', label: 'Exposed Weak Cap Seam' },
            { value: '40 µm Lift', label: 'Via-in-Pad Cap Separation' },
            { value: 'REJECT LOT', label: 'Fix Planarization & Wrap Bath' }
          ],
          changes: [
            { tag: 'Fab Root Cause', subsystem: 'Step 6: Planarization & Cap Plate', from27: 'Mechanical scrub smeared epoxy over via-fill perimeter.', to981: 'Cap copper plated over contaminated ring with only 8 µm wrap.', impact: 'Cap pad lifted off the Cu-filled barrel during rework heat.' },
            { tag: 'Testing', subsystem: '3/A 5× Rework Simulation', from27: 'As-received visual looked flat and solderable.', to981: '5× rework thermal sim + microsection caught the latent cap lift.', impact: 'Prevented lifted BGA pads during flight assembly rework.' }
          ]
        }
      ],
      decisionRows: [
        { scenario: 'Qualifying a Class 3 vs. Space Addendum (3/A) PCB lot', cite: 'IPC-6012E / IPC-6012ES (3/A) Tables 4-1 & 4-2', phase: 'Lot Release', pitfall: 'Applying Class 3 lot-sampling to a 3/A build that mandates 100% per-panel Coupon A/B.', action: 'method', std: 'IPC', q: '6012' },
        { scenario: 'Evaluating high-layer-count or stacked-microvia HDI boards', cite: 'IST (IPC-TM-650 2.6.26) + 6× Reflow + Sacrificial DPA', phase: 'Reliability', pitfall: 'Relying solely on a 10 s 288 °C solder float, which misses latent ICD & microvia cracks.', action: 'method', std: 'IPC', q: '6012' },
        { scenario: 'Reviewing microsection for PTH Cu, voids, wicking & annular ring', cite: 'IPC-6012 Class 3 (25/20 µm, 25 µm ring) vs 3/A (0 voids, 50 µm ring)', phase: 'Microsection', pitfall: 'Measuring only one wall or accepting a single minor barrel void on a Space 3/A lot.', action: 'method', std: 'IPC', q: '6012' },
        { scenario: 'Checking ENIG / HASL solderability & rework durability', cite: 'J-STD-003 Coupon S + 5× Rework Sim (3/A)', phase: 'Final Finish', pitfall: 'Skipping steam-aged Coupon S test and discovering Black Pad after BGA reflow.', action: 'method', std: 'IPC', q: '003' },
        { scenario: 'Auditing ionic cleanliness & space outgassing compliance', cite: 'ROSE / IC (TM 2.3.25) + ASTM E595 (TML ≤1%, CVCM ≤0.1%)', phase: 'Cleanliness', pitfall: 'Assuming standard UL94V-0 solder mask passes NASA vacuum outgassing.', action: 'method', std: 'NASA', q: 'E595' }
      ],
      pitfalls: [
        'Using Class 3 lot-sampling for Coupon A/B on a Space Addendum 3/A procurement—3/A requires 100% per-panel microsectioning on opposite corners.',
        'Relying only on 288 °C 10 s solder float on ≥10-layer or HDI boards without IST (TM 2.6.26), missing latent ICD and stacked-microvia fatigue.',
        'Allowing "minor" plating voids or <50 µm internal annular ring on a Space 3/A lot—3/A mandates zero voids and ≥50 µm (2.0 mil) internal ring.',
        'Placing test coupons only in the center rail instead of opposite panel corners where plating throwing power and press registration are worst.',
        'Evaluating microsections only in the as-received condition without thermal stress (288 °C float or 6× reflow) to expose hidden cracks.',
        'Skipping sacrificial flight-board DPA on dense BGA/microvia boards where edge coupons fail to match internal copper density.',
        'Overlooking ENIG Black Pad by relying on visual shininess instead of Coupon S wetting balance and SEM/FIB Ni-P grain-boundary inspection.',
        'Forgetting ASTM E595 vacuum outgassing verification for Space 3/A solder masks and laminates.'
      ]
    },
    {
      id: 'jstd001-ipc610-space',
      tabLabel: 'J-STD-001ES & 610 Cl 3',
      eyebrow: 'PBA ASSEMBLY · SOLDER JOINTS · SPACE ADDENDUM',
      title: 'J-STD-001ES (Space Addendum) & IPC-A-610 Class 3: Solder Joint & Assembly Inspection',
      subtitle: 'Complete aerospace solder joint acceptance, PTH vertical fill, gull-wing/J-lead fillets, gold embrittlement (AuSn₄) mitigation, BGA X-ray voiding, and conformal coating criteria.',
      summary: 'Flight-hardware Printed Board Assemblies (PBAs) built to J-STD-001 Class 3 and Space Addendum (J-STD-001ES / NASA-STD-8739.6) enforce strict wetting, fillet geometry, degolding (<3 wt% Au), ionic cleanliness, and X-ray voiding rules to survive launch vibration and thousands of thermal cycles.',
      keyNumbers: [
        { value: '75% / 100%', label: 'Min PTH Solder Vertical Fill (Class 3) · 360° Wetting' },
        { value: '< 3 wt% Au', label: 'Gold Embrittlement Threshold (Mandatory HSD Degold)' },
        { value: '≤ 25% Area', label: 'Max BGA / Bottom-Terminated X-Ray Voiding (Space)' },
        { value: '≤ 1.56 µg/cm²', label: 'ROSE Ionic Cleanliness Limit (Plus IC Under 001ES)' }
      ],
      principles: [
        'J-STD-001 (Process) vs. IPC-A-610 (Acceptability) vs. J-STD-001ES (Space Addendum): J-STD-001 governs materials, solder alloys (Sn63Pb37 / Sn62Pb36Ag2 for space), flux, and process controls; IPC-A-610 provides visual inspection criteria; J-STD-001ES adds space-specific degolding, 25% BGA voiding, and strict staking/coating controls.',
        'Gold Embrittlement (AuSn₄): Soldering SnPb directly onto >1.25 µm Au plating dissolves gold into brittle AuSn₄ intermetallic needles (>3–4 wt% Au), causing catastrophic solder-joint fracture under vibration. Space hardware mandates Hot Solder Dip (HSD) degolding.',
        'PTH Vertical Fill (≥75% Class 3): Through-hole pins must exhibit ≥75% vertical solder fill with 360° wetting on the destination-side pad and 270°–360° on the primary side—thermal-relief spokes on heavy ground planes are the #1 cause of <75% cold fill.',
        'Gull-Wing & Flatpack Stress Relief: Heel fillet height must reach at least lead thickness (T) with a visible concave meniscus; lead forming per NASA-STD-8739.6 requires ≥1–2 lead-thickness bend radius and zero shoulder nicks.',
        'BGA X-Ray & Head-in-Pillow (HiP): X-ray inspection must verify ≤25% voiding in any single BGA ball (and ≤15% in critical thermal/power pads), full ball collapse, and zero Head-in-Pillow (HiP) non-coalesced interfaces.',
        'Conformal Coating & Staking (IPC-CC-830 / NASA-STD-8739.1): Coating must be continuous, free of bubbles bridging adjacent conductors, and verified under UV light; heavy components (>5 g or tall axial/radial) require outgassing-compliant staking.'
      ],
      families: [
        {
          title: 'PTH Vertical Fill & Thermal Relief Audit',
          methods: [{ label: 'J-STD-001ES §7', action: 'method', std: 'IPC', q: '001' }],
          stress: 'Wave or hand soldering into thick multilayer ground planes.',
          catches: 'Insufficient vertical fill (<75%), blowholes/pinholes from trapped moisture, and cold/disturbed solder.',
          whenToUse: '100% visual (both sides) + X-ray on hidden/connector PTH barrels.'
        },
        {
          title: 'SMT Gull-Wing, Chip & Castellated LCC Joints',
          methods: [{ label: 'IPC-A-610 §8.3', action: 'method', std: 'IPC', q: '610' }],
          stress: 'Reflow / hand-soldered CDFP flatpacks, CQFP, 0402–2512 chips, and CLCCs.',
          catches: 'Starved heel fillets, >25% side overhang, tombstoning, and solder bridging.',
          whenToUse: '100% AOI + Class 3 microscopic inspection (10×–40×).'
        },
        {
          title: 'Gold Removal (Hot Solder Dip Degolding)',
          methods: [{ label: 'J-STD-001ES §4.5', action: 'method', std: 'IPC', q: '001' }],
          stress: '2× SnPb hot-solder-dip (or solder-pot wicking) to strip thick Au from Kovar/ceramic leads.',
          catches: 'Brittle AuSn₄ platelet embrittlement (>3 wt% Au) on CDFP, CLCC, and Micro-D leads.',
          whenToUse: 'Mandatory whenever Au finish exceeds ~1.25 µm (50 µin) on structural solder joints.'
        },
        {
          title: 'BGA / QFN / BTC X-Ray Void & HiP Screening',
          methods: [{ label: 'IPC-7095 / 610', action: 'method', std: 'IPC', q: '610' }],
          stress: '2D oblique-angle & 3D CT X-ray of hidden solder balls and bottom thermal pads.',
          catches: '>25% ball voiding, Head-in-Pillow (HiP), solder balling, and bridged center ground pads.',
          whenToUse: '100% X-ray on all Space BGAs, CCGAs, QFNs, and power MOSFETs.'
        },
        {
          title: 'Ionic Cleanliness & Flux Residue Audit (ROSE / IC)',
          methods: [{ label: 'J-STD-001ES §8', action: 'method', std: 'IPC', q: '001' }],
          stress: 'No-clean flux is generally prohibited or strictly qualified in Space; aqueous/solvent clean + ROSE/IC.',
          catches: 'White flux residue, dendritic growth precursors, and corrosive halide ions under low-standoff parts.',
          whenToUse: 'Per-lot / per-batch cleanliness verification before conformal coating.'
        },
        {
          title: 'Conformal Coating & Component Staking',
          methods: [{ label: 'IPC-CC-830 / 8739.1', action: 'method', std: 'NASA', q: 'E595' }],
          stress: 'Acrylic/Urethane/Parylene/Silicone coating cure + launch vibe/thermal-cycle stress.',
          catches: 'Bubbles bridging leads, dewetting over contamination, coating inside connector pins, and missing staking.',
          whenToUse: '100% UV + white-light inspection after coating cure.'
        }
      ],
      visualGallery: [
        {
          src: './assets/jstd001_pf_pth_fill.jpg',
          tag: 'PTH Fill',
          title: 'PTH Vertical Solder Fill (≥75% Pass vs. Blowhole / Starved Fail)',
          caption: 'Compares compliant 100% vertical SnPb fill against insufficient <75% fill and outgassing blowholes.'
        },
        {
          src: './assets/jstd001_pf_gullwing_fillet.jpg',
          tag: 'Gull-Wing',
          title: 'Gull-Wing Flatpack Heel Fillet & Lead Overhang',
          caption: 'Illustrates concave heel fillet ≥ lead thickness vs. starved heel, >25% side overhang, and cracked solder.'
        },
        {
          src: './assets/jstd001_pf_gold_embrittlement.jpg',
          tag: 'AuSn₄ Embrittlement',
          title: 'Degolded SnPb vs. Gold Embrittlement (AuSn₄ Needles)',
          caption: 'Shows smooth SnPb eutectic microstructure after HSD degolding vs. brittle AuSn₄ platelets.'
        },
        {
          src: './assets/jstd001_pf_bga_conformal.jpg',
          tag: 'BGA & Coating',
          title: 'BGA X-Ray Voiding (≤25%), Head-in-Pillow & Conformal Coating',
          caption: 'Compares void-free collapsed BGA balls & clean coating against >25% voids, HiP, and coating bubbles.'
        }
      ],
      passFailTitle: '1a-ii. J-STD-001ES & IPC-A-610 Class 3 Visual Pass / Fail Atlas',
      passFailPlates: [
        {
          category: 'PTH Joints',
          clause: 'J-STD-001ES §7.2',
          fabOrigin: 'Wave / Hand Solder + Bakeout',
          src: './assets/jstd001_pf_pth_fill.jpg',
          title: 'PTH Vertical Solder Fill & Barrel Outgassing',
          passCriteria: '≥75% vertical barrel fill, 360° wetting on destination pad, smooth concave fillet, and zero pinholes.',
          failCriteria: '<75% vertical fill, exposed Cu barrel wall >25%, cold solder, or blowhole voids.'
        },
        {
          category: 'Gull-Wing SMT',
          clause: 'IPC-A-610 §8.3.5',
          fabOrigin: 'Lead Form + Reflow Profile',
          src: './assets/jstd001_pf_gullwing_fillet.jpg',
          title: 'Gull-Wing Heel Fillet, Side Overhang & Strain Relief',
          passCriteria: 'Heel fillet ≥ lead thickness (T), side overhang ≤25% of lead width, and clean stress-relief bend.',
          failCriteria: 'Starved heel fillet, >25% side overhang, lifted toe, or cracked meniscus.'
        },
        {
          category: 'Metallurgy',
          clause: 'J-STD-001ES §4.5',
          fabOrigin: '2× Hot Solder Dip (HSD)',
          src: './assets/jstd001_pf_gold_embrittlement.jpg',
          title: 'Gold Embrittlement (AuSn₄) vs. Degolded SnPb',
          passCriteria: 'Pre-tinned / HSD-degolded leads keeping Au <3 wt% with uniform ductile SnPb grain structure.',
          failCriteria: 'Un-degolded thick Au (>1.25 µm) forming needle-like AuSn₄ intermetallics and brittle fracture.'
        },
        {
          category: 'BGA & Coating',
          clause: 'J-STD-001ES §8 / §10',
          fabOrigin: 'Reflow + X-Ray + UV Coat',
          src: './assets/jstd001_pf_bga_conformal.jpg',
          title: 'BGA X-Ray Voids, Head-in-Pillow & Conformal Coating',
          passCriteria: '≤25% BGA void area, full ball collapse, zero HiP, and bubble-free cured conformal coat.',
          failCriteria: '>25% BGA void, uncoalesced Head-in-Pillow (HiP), solder bridges, or bubbles bridging adjacent leads.'
        }
      ],
      comparisonTitle: '1b. IPC-A-610 / J-STD-001 Class 3 vs. Space Addendum (J-STD-001ES)',
      comparisonCols: ['Requirement', 'Class 3 Baseline', 'Inspection Method', 'Space Addendum (001ES)', 'Engineering Impact'],
      comparisonMatrix: [
        { category: 'Solder Alloy', param: 'Permitted Solder Alloy', spec27: 'SnPb or Pb-free (SAC305)', classB: 'Tin-whisker mitigation req', classS: 'Sn63Pb37 / Sn62Pb36Ag2 (≥3% Pb)', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Pure Sn / Pb-free prohibited in space without whisker qualification.' },
        { category: 'Degolding', param: 'Gold Embrittlement Control', spec27: 'Remove Au >2.5 µm (or per eng)', classB: 'XRF check on incoming leads', classS: 'Mandatory HSD degold if Au >1.25 µm (<3 wt%)', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Prevents brittle AuSn₄ joint failure under launch vibe.' },
        { category: 'PTH Fill', param: 'PTH Vertical Fill', spec27: '≥ 75% vertical fill', classB: '360° dest / 270° prim wetting', classS: '≥ 75% (100% preferred on thermal/vibe pins)', severity: 'Test Addition', severityTone: 'test', delta: 'Requires pre-bake if PCB moisture causes blowholes.' },
        { category: 'BGA X-Ray', param: 'BGA Ball Voiding Limit', spec27: '≤ 30% area (IPC-A-610)', classB: '2D oblique X-ray', classS: '≤ 25% area (001ES) & zero HiP', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Tighter space void ceiling + 100% X-ray.' },
        { category: 'Flux / Clean', param: 'No-Clean Flux & Cleanliness', spec27: 'No-clean allowed if qualified', classB: 'ROSE ≤ 1.56 µg/cm² NaCl eq.', classS: 'Clean required + ROSE & Ion Chromatography', severity: 'Material / Process', severityTone: 'process', delta: 'No-clean residues degrade conformal coat adhesion in vacuum.' },
        { category: 'Lead Form', param: 'Flatpack / Axial Lead Forming', spec27: 'IPC-A-610 §6 / §8 bend radius', classB: 'No nicks >10% lead thickness', classS: 'NASA-STD-8739.6 stress-relief loops', severity: 'Design Change', severityTone: 'design', delta: 'Zero body-seal stress allowed on hermetic glass/ceramic seals.' }
      ],
      inspectionTitle: '1d. PBA Assembly Inspection Gates (Pre-Tinning → Reflow → X-Ray → Coat)',
      inspectionCols: ['Assembly Stage', 'Feature / Defect', 'Failure Mechanism', 'Class 3 Inspection', 'Space 001ES Gate'],
      inspectionMatrix: [
        { phase: '1. Incoming & HSD Degold', feature: 'Lead Finish & Au Thickness', physicalDelta: 'Thick Au (>1.25 µm) dissolves into SnPb forming brittle AuSn₄.', insp27: 'XRF Au check.', insp981: '2× SnPb HSD + microsection/witness verification.', why: 'Eliminates gold embrittlement before placement.' },
        { phase: '2. Lead Forming & Bakeout', feature: 'Glass-Seal Strain & PCB Moisture', physicalDelta: 'Bending near glass seal cracks hermeticity; wet PCB outgasses.', insp27: '10× visual check.', insp981: 'Formed lead radius ≥1–2T + 125 °C bakeout.', why: 'Prevents cracked hermetic seals and PTH blowholes.' },
        { phase: '3. Paste Print & Reflow', feature: 'Coplanarity, Bridging & HiP', physicalDelta: 'Warped BGA/substrate prevents paste coalescence (HiP).', insp27: 'SPI + 100% AOI.', insp981: '100% 2D/oblique X-ray (≤25% voids, 0 HiP).', why: 'Head-in-Pillow passes electrical test but opens in thermal cycling.' },
        { phase: '4. Cleaning & ROSE / IC', feature: 'Flux Residue & Ionic Salts', physicalDelta: 'Trapped ions under QFN/BGA drive dendritic shorts.', insp27: 'Visual + ROSE.', insp981: 'Solvent/aqueous wash + ROSE + Ion Chromatography.', why: 'Ensures conformal coat adhesion and zero CAF.' },
        { phase: '5. Conformal Coat & Staking', feature: 'Coverage, Bubbles & Mass Staking', physicalDelta: 'Unstaked >5 g parts fatigue leads during launch vibe.', insp27: 'UV light check.', insp981: 'ASTM E595 outgassing-verified coat/staking + UV check.', why: 'Prevents corona/arcing and vibration fatigue.' }
      ],
      caseStudiesTitle: '1e. Real-World PBA Assembly & Solder Joint Reject Scenarios',
      caseStudiesCols: ['Discipline', 'Process Gate', 'Assumed / Baseline', 'Inspection Finding', 'Disposition & Root Cause'],
      caseStudies: [
        {
          tabLabel: 'Ex 1: CDFP Gold Embrittlement',
          title: 'Scenario 1: CDFP-24 Ceramic Flatpack — Brittle AuSn₄ Fracture After Vibration',
          visual: { src: './assets/jstd001_pf_gold_embrittlement.jpg', title: 'AuSn₄ Needles From Un-Degolded 2.5 µm Au Leads', caption: 'SEM cross-section revealed dense AuSn₄ intermetallic needles along the Kovar lead interface.' },
          baselineSummary: 'CDFP-24 QML-V ASIC arrived with 2.5 µm Au plating and was soldered directly with Sn63Pb37 without HSD degolding.',
          targetSummary: '3 leads fractured during 20 Grms random vibe; SEM confirmed 6.4 wt% Au and brittle AuSn₄ cleavage.',
          impacts: [
            { value: '2.5 µm Au', label: 'Exceeded 1.25 µm Limit' },
            { value: '6.4 wt% Au', label: 'Above 3 wt% Embrittlement Floor' },
            { value: 'AuSn₄ Crack', label: 'Brittle Vibe Fracture' },
            { value: 'REWORK / HSD', label: 'Mandatory 2× SnPb Dip' }
          ],
          changes: [
            { tag: 'Process', subsystem: 'J-STD-001ES §4.5 Degolding', from27: 'Soldered directly to 2.5 µm Au finish.', to981: 'Implement 2× SnPb HSD pot dip prior to lead forming.', impact: 'Reduces Au in joint to <1 wt% ductile SnPb.' }
          ]
        },
        {
          tabLabel: 'Ex 2: BGA Head-in-Pillow (HiP)',
          title: 'Scenario 2: 256-Pin BGA — Head-in-Pillow Passes Continuity, Fails Thermal Cycle',
          visual: { src: './assets/jstd001_pf_bga_conformal.jpg', title: 'Oblique X-Ray Exposing Non-Coalesced Head-in-Pillow', caption: 'Top-down X-ray looked normal, but 45° oblique X-ray showed peanut-shaped HiP balls.' },
          baselineSummary: '1.0 mm pitch BGA passed in-circuit electrical continuity and top-down X-ray voiding (<12%).',
          targetSummary: '45° oblique X-ray revealed 4 corner balls with Head-in-Pillow separation due to package warpage at 215 °C.',
          impacts: [
            { value: 'Top X-Ray OK', label: 'Hidden From 90° View' },
            { value: '45° Oblique', label: 'Exposed Peanut-Shaped HiP' },
            { value: 'Corner Balls', label: 'Package Warpage Origin' },
            { value: 'REJECT / REFLOW', label: 'Adjust Soak & Ramp' }
          ],
          changes: [
            { tag: 'Inspection', subsystem: 'Oblique X-Ray Gate', from27: 'Top-down X-ray only.', to981: 'Mandatory 45° oblique corner-ball X-ray.', impact: 'Catches latent HiP before conformal coating.' }
          ]
        },
        {
          tabLabel: 'Ex 3: PTH Blowhole & <75% Fill',
          title: 'Scenario 3: Heavy Ground-Plane Connector — <75% Fill & Outgassing Blowhole',
          visual: { src: './assets/jstd001_pf_pth_fill.jpg', title: 'PTH Cold Fill & Moisture Blowhole', caption: 'Unbaked 16-layer PCB outgassed moisture into molten SnPb, leaving 50% fill and a blowhole.' },
          baselineSummary: '35-pin MIL-DTL-38999 PCB connector soldered into internal 2 oz ground planes without pre-bake.',
          targetSummary: 'X-ray & cross-section showed 52% vertical fill (<75% req) and blowhole voids.',
          impacts: [
            { value: '52% Fill', label: 'Fails 75% Class 3 Limit' },
            { value: 'Blowhole', label: 'Trapped PCB Moisture' },
            { value: '2 oz GND', label: 'Insufficient Pre-Heat' },
            { value: 'BAKE + REWORK', label: '125 °C Bakeout + Pre-Heat' }
          ],
          changes: [
            { tag: 'Process', subsystem: 'Pre-Bake & Thermal Profile', from27: 'No pre-bake; insufficient board preheat.', to981: '4-hr 125 °C bakeout + controlled preheat.', impact: 'Achieves 100% void-free vertical PTH fill.' }
          ]
        },
        {
          tabLabel: 'Ex 4: Gull-Wing Heel & Overhang',
          title: 'Scenario 4: Fine-Pitch CQFP — Starved Heel Fillet & 35% Side Overhang',
          visual: { src: './assets/jstd001_pf_gullwing_fillet.jpg', title: 'Starved Heel & >25% Lead Overhang', caption: 'Misaligned placement shifted gull-wing leads 35% off pad and starved the heel meniscus.' },
          baselineSummary: '0.8 mm pitch CQFP-44 placed with 0.28 mm lateral offset.',
          targetSummary: 'Side overhang measured 35% (>25% Class 3 limit) and heel fillet fell below lead thickness.',
          impacts: [
            { value: '35% Overhang', label: 'Exceeds 25% Class 3 Cap' },
            { value: 'Starved Heel', label: 'Below Lead Thickness T' },
            { value: 'Fatigue Risk', label: 'Heel Carries CTE Shear' },
            { value: 'REWORK / ALIGN', label: 'Re-Seat & Reflow' }
          ],
          changes: [
            { tag: 'Inspection', subsystem: 'IPC-A-610 §8.3.5', from27: 'Toe wetted, heel starved.', to981: 'Re-align ≤25% overhang & verify concave heel ≥ T.', impact: 'Restores full thermal-cycle fatigue life.' }
          ]
        }
      ],
      decisionRows: [
        { scenario: 'Soldering gold-plated CDFP / CLCC / Micro-D leads with SnPb', cite: 'J-STD-001ES §4.5 (2× Hot Solder Dip Degolding)', phase: 'Pre-Assembly', pitfall: 'Skipping HSD on >1.25 µm Au leads, causing brittle AuSn₄ fracture.', action: 'method', std: 'IPC', q: '001' },
        { scenario: 'Inspecting BGA / QFN solder joints for voids & Head-in-Pillow', cite: 'J-STD-001ES (≤25% Void) + 45° Oblique X-Ray', phase: 'Post-Reflow', pitfall: 'Using only top-down 90° X-ray, which cannot see HiP separation.', action: 'method', std: 'IPC', q: '610' },
        { scenario: 'Verifying PTH vertical fill on thick multilayer ground planes', cite: 'J-STD-001ES §7.2 (≥75% Fill) + 125 °C Bakeout', phase: 'PTH Solder', pitfall: 'Skipping pre-bake, causing outgassing blowholes.', action: 'method', std: 'IPC', q: '001' },
        { scenario: 'Inspecting gull-wing flatpack heel fillets & lead forming', cite: 'IPC-A-610 §8.3.5 + NASA-STD-8739.6', phase: 'SMT Inspect', pitfall: 'Focusing on toe wetting while missing starved heel fillets.', action: 'method', std: 'IPC', q: '610' },
        { scenario: 'Qualifying conformal coating & staking for space vacuum', cite: 'IPC-CC-830 + ASTM E595 (TML ≤1%, CVCM ≤0.1%)', phase: 'Coating', pitfall: 'Using non-outgassing-screened RTV or leaving bubbles bridging leads.', action: 'method', std: 'NASA', q: 'E595' }
      ],
      pitfalls: [
        'Soldering SnPb directly to >1.25 µm gold plating without 2× Hot Solder Dip degolding (AuSn₄ embrittlement).',
        'Relying solely on top-down 90° X-ray for BGAs, missing Head-in-Pillow (HiP) defects visible only at 45° oblique angles.',
        'Allowing no-clean flux on spaceflight PBAs without explicit qualification and ionic cleanliness (ROSE/IC) verification.',
        'Ignoring starved gull-wing heel fillets because the toe looks shiny—the heel carries >80% of CTE shear stress.',
        'Skipping 125 °C PCB pre-bake before PTH soldering, causing moisture outgassing blowholes.',
        'Forgetting to stake components >5 g or tall axial/radial parts before launch vibration.',
        'Using pure Sn or Pb-free SAC305 on spaceflight boards without tin-whisker mitigation.'
      ]
    },
    {
      id: 'wirebond-dieattach-883',
      hasWirebondCalc: true,
      tabLabel: 'Wire-Bond & Die-Attach',
      eyebrow: 'MIL-STD-883 TM 2010 · TM 2011 · TM 2019 · INTERMETALLICS',
      title: 'Wire-Bonding, Die-Attach & Intermetallics (MIL-STD-883 TM 2010 / 2011 / 2019)',
      subtitle: 'Complete microcircuit & hybrid internal visual, destructive bond-pull (TM 2011), die-shear (TM 2019), Au/Al Kirkendall voiding ("Purple Plague"), and X-ray die-attach voiding criteria.',
      summary: 'Internal microcircuit & hybrid reliability hinges on wire-bond geometry (TM 2010), destructive bond-pull strength & break-mode codes (TM 2011), Au-Al intermetallic aging, and void-free die attach (TM 2019 / TM 2012).',
      keyNumbers: [
        { value: '2×–5× Dia', label: 'Au Ball-Bond Squash Diameter (TM 2010 Accept Window)' },
        { value: '2.5 / 3.0 gf', label: 'Min 1.0 mil Au Bond-Pull Force (Post-Seal / Pre-Seal)' },
        { value: 'Code 4 / 5', label: 'Bond Lift or Pad Crater = Automatic Reject (Any Force)' },
        { value: '≥75% / <15%', label: 'Die-Attach Perimeter Fillet & Max Single X-Ray Void' }
      ],
      principles: [
        'MIL-STD-883 TM 2010 (Internal Visual) vs. TM 2011 (Bond Pull) vs. TM 2019 (Die Shear): TM 2010 governs non-destructive pre-cap geometry; TM 2011 & TM 2019 are destructive lot-acceptance / DPA tests verifying bond & die-attach integrity.',
        'Failure-Mode Codes Matter More Than Raw Pull Force (TM 2011): Even if a 1.0 mil Au wire pulls 8 gf (>2.5 gf limit), a Code 4 (Ball/Wedge Lift) or Code 5 (Pad Cratering) break is an automatic process reject.',
        'Au-Al Intermetallics & Kirkendall Voiding ("Purple Plague"): Gold wire bonded to aluminum die pads forms Au-Al intermetallics (Au₅Al₂, AuAl₂). Excessive bake/burn-in (>150–175 °C) drives asymmetric Kirkendall diffusion voids that lift the ball bond.',
        'Ball-Bond Squash & Wedge Heel Integrity: Au ball bonds must be 2×–5× wire diameter with ≥50%–75% area on the pad; Al ultrasonic wedge bonds must be 1.2×–3.0× wire width with zero heel cracks >25%.',
        'Loop Height & Die-Edge Clearance: Wire loops must maintain ≥2× wire diameter clearance over unpassivated die edges and adjacent metallization to prevent sag shorts under acceleration/shock.',
        'Die-Attach Fillet & X-Ray Voiding (TM 2010 / 2012 / 2019): Conductive epoxy or Au-Si eutectic must wet ≥75% of the die perimeter; X-ray voids must remain <15% single / <25% total (never >50% under a corner or power transistor).'
      ],
      families: [
        {
          title: 'Au Thermosonic Ball-Bonding (TM 2010)',
          methods: [{ label: '883 TM 2010 (Pre-Cap)', action: 'method', std: 'MIL-STD-883', q: '2010' }],
          stress: 'Ultrasonic + thermal (150 °C) ball-stitch bonding on Al bond pads.',
          catches: 'Off-pad balls, over-squashed (>5×) or under-squashed (<2×) balls, and crescent stitch tears.',
          whenToUse: '100% pre-cap visual (TM 2010) + DPA decapsulation.'
        },
        {
          title: 'Al-1%Si Ultrasonic Wedge-Bonding',
          methods: [{ label: '883 TM 2010', action: 'method', std: 'MIL-STD-883', q: '2010' }],
          stress: 'Room-temperature ultrasonic wedge bonding (common on power & rad-hard dice).',
          catches: 'Torn/cracked wedge heels, tool-mark over-deformation, and rebonds on top of old bonds.',
          whenToUse: 'Avoids Au-Al Kirkendall voiding at >150 °C when bonded Al-to-Al.'
        },
        {
          title: 'Destructive Bond-Pull Testing (TM 2011)',
          methods: [{ label: '883 TM 2011 (Bond Pull)', action: 'method', std: 'MIL-STD-883', q: '2011' }],
          stress: 'Hook placed at mid-span pulling upward until wire or bond fails.',
          catches: 'Weak Au-Al interfaces (Code 4 lift), pad cratering (Code 5), and neck fatigue.',
          whenToUse: 'Pre-seal SPC + post-seal Group B/D & DPA.'
        },
        {
          title: 'Au-Al "Purple Plague" & Kirkendall Audit',
          methods: [{ label: '883 TM 1008 (Stabilize)', action: 'method', std: 'MIL-STD-883', q: '1008' }],
          stress: 'High-temp stabilization bake (150 °C) + burn-in accelerating Au-Al diffusion.',
          catches: 'Purple AuAl₂ phase + Kirkendall voiding at ball perimeter causing high contact resistance or opens.',
          whenToUse: 'Cross-section / FIB of post-burn-in DPA dice.'
        },
        {
          title: 'Die-Attach Shear Testing (TM 2019)',
          methods: [{ label: '883 TM 2019 (Die Shear)', action: 'method', std: 'MIL-STD-883', q: '2019' }],
          stress: 'Lateral chisel shear force applied to die edge until separation.',
          catches: 'Uncured Ag-epoxy, oxidized Au-Si eutectic preforms, and excessive adhesive bleed.',
          whenToUse: 'Pre-seal lot qualification & destructive DPA.'
        },
        {
          title: 'Die-Attach X-Ray Voiding & Fillet (TM 2012)',
          methods: [{ label: '883 TM 2012 (X-Ray)', action: 'method', std: 'MIL-STD-883', q: '2012' }],
          stress: 'High-mag X-ray of die-to-header/substrate attach beneath power & logic dice.',
          catches: 'Large corner voids causing thermal runaway, die cracks, and conductive epoxy bleed.',
          whenToUse: '100% X-ray on Class S / JANS power packages + DPA.'
        }
      ],
      visualGallery: [
        {
          src: './assets/wb883_pf_ball_wedge.jpg',
          tag: 'Ball & Wedge',
          title: 'Au Ball Squash (2×–5× Dia) & Al Wedge Heel Integrity',
          caption: 'Compares centered 2×–5× ball & clean wedge heel against off-pad ball and cracked heel.'
        },
        {
          src: './assets/wb883_pf_purple_plague.jpg',
          tag: 'Purple Plague',
          title: 'Au-Al Intermetallic (AuAl₂) & Kirkendall Voiding',
          caption: 'Shows thin uniform Au-Al IMC vs. thick Purple Plague with Kirkendall voids causing bond lift.'
        },
        {
          src: './assets/wb883_pf_loop_clearance.jpg',
          tag: 'Loop & Clearance',
          title: 'Wire Loop Profile & ≥2× Dia Die-Edge Clearance',
          caption: 'Compares uniform loop arch against sagging wire touching die edge and crossing wires.'
        },
        {
          src: './assets/wb883_pf_die_attach_voids.jpg',
          tag: 'Die Attach',
          title: 'Die-Attach Perimeter Fillet & X-Ray Voiding (TM 2012/2019)',
          caption: 'Shows ≥75% perimeter fillet & <15% voids vs. >50% corner void & vertical die crack.'
        }
      ],
      passFailTitle: '1a-ii. MIL-STD-883 Wire-Bond & Die-Attach Pass / Fail Atlas',
      passFailPlates: [
        {
          category: 'Bond Geometry',
          clause: 'MIL-STD-883 TM 2010',
          fabOrigin: 'Thermosonic / Ultrasonic Bonder',
          src: './assets/wb883_pf_ball_wedge.jpg',
          title: 'Au Ball-Bond Squash & Al Wedge Heel Criteria',
          passCriteria: 'Au ball 2×–5× wire dia centered on pad (≥75% on pad); Al wedge 1.2×–3.0× width with clean heel.',
          failCriteria: 'Ball <50% on pad, over-squashed >5× dia, or wedge heel tear/crack >25% of wire thickness.'
        },
        {
          category: 'Intermetallics',
          clause: 'MIL-STD-883 TM 2011 / DPA',
          fabOrigin: 'Contaminated Pad / Over-Temp Bake',
          src: './assets/wb883_pf_purple_plague.jpg',
          title: 'Au-Al Kirkendall Voiding ("Purple Plague") vs. Clean IMC',
          passCriteria: 'Thin uniform Au-Al IMC (<1 µm) with zero Kirkendall voids and Mid-Span/Neck break (Code 1/2).',
          failCriteria: 'Thick purple AuAl₂ layer, row of Kirkendall voids, or Code 4 Ball Lift during TM 2011 pull.'
        },
        {
          category: 'Loop & Routing',
          clause: 'MIL-STD-883 TM 2010 §3.2',
          fabOrigin: 'Bonder Loop Profile / Swept Wire',
          src: './assets/wb883_pf_loop_clearance.jpg',
          title: 'Wire Loop Clearance & Crossing Prevention',
          passCriteria: 'Uniform arch height with ≥2× wire diameter clearance to die edge, unpassivated Si, and adjacent wires.',
          failCriteria: 'Sagging loop <2× dia from die edge, crossing wires, or swept wires from molding/PIND.'
        },
        {
          category: 'Die Attach',
          clause: 'MIL-STD-883 TM 2012 / 2019',
          fabOrigin: 'Epoxy Dispense / Eutectic Scrub',
          src: './assets/wb883_pf_die_attach_voids.jpg',
          title: 'Die-Attach X-Ray Voids & Perimeter Fillet',
          passCriteria: '≥75% perimeter fillet, zero die cracks, <15% single X-ray void, and passes TM 2019 shear.',
          failCriteria: '>50% corner void (thermal hotspot), <50% fillet, Ag-epoxy bleed onto pads, or die crack.'
        }
      ],
      comparisonTitle: '1b. MIL-STD-883 Wire-Bond & Die-Attach Limits (Class B/Q vs. Class S/V)',
      comparisonCols: ['Parameter', 'Class B / QML-Q', 'Inspection / Method', 'Class S / QML-V (Space)', 'Failure Mode Prevented'],
      comparisonMatrix: [
        { category: 'TM 2011 Pull', param: '1.0 mil Au Min Pull Force', spec27: '≥ 3.0 gf (Pre) / ≥ 2.5 gf (Post)', classB: 'Sample per lot (C=0)', classS: '≥ 3.0 / 2.5 gf + 100% NDT if needed', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Verifies mechanical wire & bond strength.' },
        { category: 'TM 2011 Pull', param: '1.0 mil Al-1%Si Min Pull', spec27: '≥ 2.5 gf (Pre) / ≥ 2.0 gf (Post)', classB: 'Code 1/2/3 break allowed', classS: 'Zero Code 4 (Lift) or Code 5 (Crater)', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Bond lift indicates contaminated pad or bad bond energy.' },
        { category: 'TM 2010 Visual', param: 'Au Ball Squash Diameter', spec27: '2.0× to 5.0× wire diameter', classB: '≥ 50% ball on pad', classS: '2.0×–5.0× & ≥ 75% ball on pad', severity: 'Design Change', severityTone: 'design', delta: 'Over-squash >5× craters SiO₂ beneath pad.' },
        { category: 'TM 2010 Visual', param: 'Die-Edge & Wire Clearance', spec27: '≥ 2× wire dia (unpassivated)', classB: 'No touching/crossing wires', classS: '≥ 2× wire dia everywhere + 30×/60× check', severity: 'Critical Blocker', severityTone: 'blocker', delta: 'Prevents sag shorts under launch shock & PIND.' },
        { category: 'TM 2012 X-Ray', param: 'Die-Attach X-Ray Voids', spec27: 'Single void < 15%–25% area', classB: 'No corner void > 50%', classS: '100% X-ray; single <15% / total <25%', severity: 'Test Addition', severityTone: 'test', delta: 'Prevents thermal runaway on power/driver dice.' },
        { category: 'TM 2019 Shear', param: 'Die-Shear Minimum Force', spec27: '1.0× curve (e.g. ≥ 2.5 kgf >4 mm²)', classB: '≥ 1.25× (or 2× if separation mode)', classS: '1.0×/1.25× + zero brittle Si fracture', severity: 'Material / Process', severityTone: 'process', delta: 'Detects uncured epoxy or oxidized eutectic preform.' }
      ],
      inspectionTitle: '1d. Microcircuit Assembly Gates (Die Attach → Wire Bond → Pre-Cap → Post-Seal DPA)',
      inspectionCols: ['Build Stage', 'Feature / Defect', 'Mechanism', 'Pre-Cap Gate (TM 2010)', 'Post-Seal / DPA Gate'],
      inspectionMatrix: [
        { phase: '1. Die Attach & Cure', feature: 'Fillet, Voiding & Bleed', physicalDelta: 'Insufficient adhesive or trapped air creates thermal voids.', insp27: 'TM 2010 ≥75% perimeter fillet.', insp981: 'TM 2012 X-ray (<15% void) + TM 2019 die shear.', why: 'Prevents die cracking and thermal runaway.' },
        { phase: '2. Wire Bonding', feature: 'Ball Squash, Heel & Placement', physicalDelta: 'Excess ultrasonic power craters SiO₂; low power causes lifts.', insp27: 'TM 2010 2×–5× ball, clean heel.', insp981: 'TM 2011 bond pull (zero Code 4/5).', why: 'Catches weak bonds before lid seal.' },
        { phase: '3. Burn-In & Temp Cycle', feature: 'Au-Al Kirkendall Aging', physicalDelta: '150 °C aging grows brittle AuAl₂ & Kirkendall voids.', insp27: 'TM 1008 stabilization bake.', insp981: 'Post-burn-in DPA bond pull + FIB IMC check.', why: 'Exposes contaminated-pad Purple Plague.' },
        { phase: '4. Lid Seal & PIND', feature: 'Wire Sag & Loose Particles', physicalDelta: 'Low loops short to die edge; loose Au/solder triggers PIND.', insp27: 'TM 2010 ≥2× dia clearance.', insp981: 'TM 2020 PIND + TM 2012 2-axis X-ray.', why: 'Zero loose particles or sagging wires in space.' }
      ],
      caseStudiesTitle: '1e. Real-World Wire-Bond & Die-Attach DPA Scenarios',
      caseStudiesCols: ['Discipline', 'Test Gate', 'Initial / Pre-Seal', 'DPA / Post-Seal Finding', 'Engineering Disposition'],
      caseStudies: [
        {
          tabLabel: 'Ex 1: Code 4 Lift (Purple Plague)',
          title: 'Scenario 1: 1.0 mil Au Ball-Bond — 4.2 gf Pull Passes Force, Fails Code 4 Lift',
          visual: { src: './assets/wb883_pf_purple_plague.jpg', title: 'AuAl₂ Purple Plague & Kirkendall Voiding', caption: 'Post-burn-in DPA revealed 3 of 20 wires lifted at the ball-to-pad interface (Code 4).' },
          baselineSummary: 'QML-V Rad-Hard Op-Amp · 1.0 mil Au wire · Post-seal TM 2011 limit ≥ 2.5 gf.',
          targetSummary: 'Pull forces averaged 4.2 gf (>2.5 gf), but 3 bonds failed as Code 4 Ball Lift with purple AuAl₂ Kirkendall voids → REJECT LOT.',
          impacts: [
            { value: '4.2 gf Pull', label: 'Above 2.5 gf Force Limit' },
            { value: 'Code 4 Lift', label: 'Automatic Process Reject!' },
            { value: 'AuAl₂ Voids', label: 'Pad Fluorine Contamination' },
            { value: 'REJECT LOT', label: 'Latent Burn-In Open Risk' }
          ],
          changes: [
            { tag: 'Testing', subsystem: 'TM 2011 Failure-Mode Audit', from27: 'Force alone looked compliant (4.2 gf > 2.5 gf).', to981: 'Code 4 lift + purple AuAl₂ confirmed fluorine pad contamination.', impact: 'Lot rejected; prevented thermal-cycle bond opens in flight.' }
          ]
        },
        {
          tabLabel: 'Ex 2: Cracked Al Wedge Heel',
          title: 'Scenario 2: 1.25 mil Al-1%Si Wedge — Heel Crack & Low 1.8 gf Pull',
          visual: { src: './assets/wb883_pf_ball_wedge.jpg', title: 'Over-Deformed Wedge Heel Tear', caption: 'Steep wire exit angle and worn ultrasonic wedge tool tore 40% of the heel.' },
          baselineSummary: 'Power Hybrid · 1.25 mil Al-1%Si wedge bond · Post-seal TM 2011 limit ≥ 2.5 gf.',
          targetSummary: 'DPA pulled 1.8 gf (<2.5 gf) at Code 3 Wedge Heel Break; SEM showed 40% heel crack → REJECT.',
          impacts: [
            { value: '1.8 gf Pull', label: 'Below 2.5 gf Limit' },
            { value: '40% Heel Tear', label: 'Fails TM 2010 <25% Rule' },
            { value: 'Code 3 Break', label: 'Worn Wedge / Steep Loop' },
            { value: 'REJECT LOT', label: 'Replace Tool & Re-Qual' }
          ],
          changes: [
            { tag: 'Process', subsystem: 'Ultrasonic Wedge Setup', from27: 'Steep 60° exit angle fatigued heel.', to981: 'Lower loop angle + replace wedge tool.', impact: 'Restores >5 gf mid-span Code 2 breaks.' }
          ]
        },
        {
          tabLabel: 'Ex 3: Sagging Loop Short Risk',
          title: 'Scenario 3: Sagging Au Loop <1× Dia From Unpassivated Die Edge',
          visual: { src: './assets/wb883_pf_loop_clearance.jpg', title: 'Sagging Loop Violating 2× Dia Edge Clearance', caption: 'Low loop height brought Au wire within 12 µm of the exposed silicon scribe line.' },
          baselineSummary: '1.0 mil (25 µm) Au wire · TM 2010 requires ≥ 2× wire dia (50 µm) clearance.',
          targetSummary: 'Optical/SEM DPA measured 12 µm clearance over die edge (0.5× dia) → High short risk under 1500 G shock.',
          impacts: [
            { value: '12 µm Gap', label: 'Below 50 µm (2× Dia) Limit' },
            { value: 'Die-Edge Risk', label: 'Shorts to Substrate' },
            { value: 'TM 2010 Fail', label: 'Non-Compliant Loop' },
            { value: 'REJECT / RESCREEN', label: 'Audit Bonder Kink' }
          ],
          changes: [
            { tag: 'Inspection', subsystem: 'TM 2010 Loop Profile', from27: 'Electrical test passed at room temp.', to981: 'Side-angle DPA caught 12 µm sag over die edge.', impact: 'Prevented shock-induced edge short.' }
          ]
        },
        {
          tabLabel: 'Ex 4: 55% Corner Die-Attach Void',
          title: 'Scenario 4: Power MOSFET — 55% Corner Void Under Die Causes Thermal Failure',
          visual: { src: './assets/wb883_pf_die_attach_voids.jpg', title: 'X-Ray Exposing 55% Corner Die-Attach Void', caption: 'TM 2012 X-ray showed large corner void under drain pad causing 40 °C hot spot.' },
          baselineSummary: 'TO-254 Hermetic Power MOSFET · TM 2012 X-ray limit <15% single void.',
          targetSummary: 'X-ray measured 55% corner void under active cell area + vertical micro-crack → REJECT LOT.',
          impacts: [
            { value: '55% Void', label: 'Exceeds 15% Limit' },
            { value: '+40 °C ΔT_j', label: 'Severe Thermal Hotspot' },
            { value: 'Die Crack', label: 'Unsupported Corner Stress' },
            { value: 'REJECT LOT', label: 'Fix Eutectic Scrub' }
          ],
          changes: [
            { tag: 'Testing', subsystem: 'TM 2012 X-Ray & TM 2019 Shear', from27: 'Perimeter fillet looked 80% complete.', to981: 'X-ray exposed hidden 55% internal corner void.', impact: 'Lot rejected prior to flight integration.' }
          ]
        }
      ],
      decisionRows: [
        { scenario: 'Evaluating wire-bond pull test with acceptable force but lifted bond', cite: 'MIL-STD-883 TM 2011 (Code 4 Lift / Code 5 Crater = Reject)', phase: 'Bond Pull', pitfall: 'Accepting Code 4 ball lifts because the pull force exceeded 2.5 gf.', action: 'method', std: 'MIL-STD-883', q: '2011' },
        { scenario: 'Checking Au ball-bond squash & wedge heel cracks at pre-cap/DPA', cite: 'MIL-STD-883 TM 2010 (2×–5× Dia, <25% Heel Tear)', phase: 'Pre-Cap', pitfall: 'Allowing off-pad balls (<50% on pad) or >5× over-squashed craters.', action: 'method', std: 'MIL-STD-883', q: '2010' },
        { scenario: 'Inspecting die-attach voids beneath power & logic dice', cite: 'MIL-STD-883 TM 2012 X-Ray + TM 2019 Die Shear', phase: 'Die Attach', pitfall: 'Relying only on perimeter fillet inspection when large internal voids exist.', action: 'method', std: 'MIL-STD-883', q: '2019' },
        { scenario: 'Investigating Au-Al "Purple Plague" after burn-in', cite: 'MIL-STD-883 TM 1008 + TM 2011 + FIB/SEM IMC Check', phase: 'DPA / FA', pitfall: 'Confusing thin benign Au-Al IMC with Kirkendall voiding.', action: 'method', std: 'MIL-STD-883', q: '1008' }
      ],
      pitfalls: [
        'Accepting a TM 2011 bond pull solely on force (gf) while ignoring Code 4 (Ball/Wedge Lift) or Code 5 (Pad Crater) failure modes.',
        'Confusing post-seal/DPA pull limits (e.g., 2.5 gf for 1.0 mil Au) with higher pre-seal limits (3.0 gf).',
        'Overlooking Au-Al Kirkendall voiding ("Purple Plague") by checking only as-bonded dice before 150 °C stabilization/burn-in.',
        'Using excessive ultrasonic power on Au ball bonds (>5× dia), which craters the SiO₂ dielectric beneath the bond pad.',
        'Relying only on perimeter die-attach fillet inspection without TM 2012 X-ray to catch >15% internal or corner voids.',
        'Allowing sagging wire loops (<2× wire diameter) over unpassivated die edges.',
        'Rebonding directly over an old lifted bond site without stripping or rejecting the die.'
      ]
    },
    {
      id: 'thermal-resistance-ic',
      title: 'Microcircuit Thermal Resistances (θ_JA, θ_JC, θ_JB, Ψ_JT & Ψ_JB)',
      badge: 'JEDEC JESD51 · TI SPRA953 / SLVA462 · Ψ_JT / Ψ_JB · MIL-STD-883 TM 1012',
      eyebrow: 'TUTORIAL 25 · MICROCIRCUIT THERMAL RESISTANCES (θ VS. Ψ)',
      headline: 'Using θ_JA, θ_JC, θ_JB, Ψ_JT & Ψ_JB for Realistic Junction Temperature Deductions',
      intro: 'Microcircuit heat transfer on a real PCB is 3D and parallel: 70–90% of power typically conducts downward through leads or an exposed PowerPAD/QFN pad into internal copper planes, while only 10–30% escapes upward through plastic mold compound. True thermal resistance (θ) requires 100% of power P to flow along a single 1D path—whereas thermal characterization parameters (Ψ_JT, Ψ_JB, per TI SPRA953 / SLVA462 / SLUA844 and JEDEC JESD51-2A/51-12) normalize ΔT to total package power under realistic multi-path heat flow. Consequently, θ_JA is strictly a relative package-to-package figure of merit measured on an isolated single-IC JEDEC coupon in still air—never an accurate predictor of actual T_J on dense multi-heat-source avionics boards or in vacuum spaceflight hardware.',
      principles: [
        { label: 'θ_JA Is Only a Comparative Benchmark', detail: 'JESD51-7 θ_JA is measured in a 1 ft³ still-air chamber on an isolated 1-IC coupon. Use it only to rank two packages on identical test boards—never to predict actual T_J on dense multi-heat-source PCBs or in vacuum.' },
        { label: '1D Thermal Resistance (θ) vs. 3D Characterization Parameter (Ψ)', detail: 'Per TI SPRA953 / SLVA462, 70–90% of heat exits downward into PCB copper. Ψ_JT and Ψ_JB normalize ΔT to total package power P under realistic parallel flow, whereas multiplying θ_JC(top) by total P without a top heatsink wildly overpredicts T_J.' },
        { label: 'Vacuum Spaceflight & Dual-Path (2-R) Conduction', detail: 'In vacuum, air convection vanishes (θ_JA & Ψ_JT are invalid): budget T_J via θ_JC(bot) + solder voids + thermal vias + TIM + chassis. If a top heatsink or thermal strap is added, solve the 2-R parallel network (θ_JC(top)+R_hs) || (θ_JB+R_pcb).' }
      ],
      keyNumbers: [
        { value: 'θ_JA', label: 'Comparative Benchmark Only (JESD51-7 Coupon — Not Actual T_J)' },
        { value: '0.2–3 °C/W', label: 'Typical Ψ_JT (Realistic Top-Case Metric for T_J = T_T + P·Ψ_JT)' },
        { value: 'Ψ_JB', label: 'Realistic Board-Temp Metric (<1 mm from Lead, T_J = T_B + P·Ψ_JB)' },
        { value: '70–90%', label: 'Heat Exiting Downward Into PCB Copper Planes on Exposed-Pad ICs' }
      ],
      visualGallery: [
        {
          src: './assets/therm_ic_heat_paths.jpg',
          tag: '3D Heat Flow',
          title: '3D Microcircuit Heat Flow Paths & Thermal Node Definitions',
          caption: 'Parallel conduction into PCB copper planes (70–90%) vs. top mold-compound convection (10–30%), distinguishing 1D θ metrics from 3D Ψ metrics.'
        },
        {
          src: './assets/therm_theta_vs_psi_pitfalls.jpg',
          tag: 'θ vs. Ψ Pitfalls',
          title: 'Why θ_JA Fails on Real Boards & θ_JC(top) vs. Ψ_JT Blunder',
          caption: 'JESD51-7 still-air coupon vs. dense/vacuum PCBs, and why T_J = T_C + P·θ_JC(top) wildly overpredicts T_J without a top heatsink.'
        }
      ],
      passFailTitle: '1a-ii. Visual Pass / Fail Criteria — Thermal Analysis, Lab Setup & PCB Pad Design',
      passFailPlates: [
        {
          category: 'Formula & Model',
          clause: 'TI SPRA953 / JESD51-12',
          fabOrigin: 'Thermal Analysis & Model Selection',
          src: './assets/therm_theta_vs_psi_pitfalls.jpg',
          title: 'Pass / Fail: Formula Selection (Ψ_JT vs. Naïve θ_JC(top) & θ_JA)',
          passCriteria: 'Use T_J = T_T + P·Ψ_JT or T_B + P·Ψ_JB on air-cooled boards, θ_JC(bot) + R_stackup in vacuum, and 2-R parallel model with top heatsink.',
          failCriteria: 'Multiplying total P by θ_JC(top) without a top heatsink (+20–60 °C false alarm) or trusting still-air θ_JA in a dense chassis or vacuum.'
        },
        {
          category: 'Lab & PCB',
          clause: 'JESD51-2A / IPC-4761 VII',
          fabOrigin: 'Bench Thermocouple / IR & Via Array',
          src: './assets/therm_pf_measurement_errors.jpg',
          title: 'Pass / Fail: Lab Thermocouple / IR Setup & PCB Thermal Via Array',
          passCriteria: '36–40 AWG thermocouple centered on package top (or matte black emissivity paint for IR) + capped/filled thermal vias with <15% solder void.',
          failCriteria: 'Thick 24 AWG wire heat-sinking the top, bare shiny metal lid for IR (emissivity error), or open un-tented vias wicking solder into voids.'
        }
      ],
      families: [
        {
          title: 'θ_JA — Junction-to-Ambient (JESD51-2A / JESD51-7)',
          methods: [{ label: '883 TM 1012 (Thermal Char)', action: 'method', std: 'MIL-STD-883', q: '1012' }],
          stress: 'Measured in a 1 ft³ still-air chamber on an isolated 1-IC JEDEC 1s0p or 2s2p test coupon (T_J(est) = T_A + P × θ_JA).',
          catches: 'Only relative package-to-package thermal differences on identical JEDEC coupons—unreliable on real boards with neighboring heat sources, different copper pours, airflow, or vacuum.',
          whenToUse: 'Early trade-study ranking between two packages on the same JEDEC board; NEVER for final flight T_J verification.'
        },
        {
          title: 'Ψ_JT — Junction-to-Top Characterization Parameter (TI SPRA953)',
          methods: [{ label: '883 TM 1012 (Thermal Char)', action: 'method', std: 'MIL-STD-883', q: '1012' }],
          stress: 'Defined as (T_J − T_T) / P_total in natural parallel-path flow (typical 0.2–3.0 °C/W), insensitive to PCB copper layout.',
          catches: 'Accurate die junction temperature T_J = T_T + P × Ψ_JT within ±2–5 °C when T_T is measured at package top center with 36–40 AWG TC or calibrated IR.',
          whenToUse: 'Powered prototype bench testing in air without a top heatsink (eliminates the +20–60 °C θ_JC(top) overprediction blunder).'
        },
        {
          title: 'Ψ_JB — Junction-to-Board Characterization Parameter (JESD51-12)',
          methods: [{ label: 'Derating Calculator (NASA L1)', action: 'derating', value: 'discrete' }],
          stress: 'Normalizes (T_J − T_B) to total power P with T_B measured on the PCB trace/pad <1 mm from the center lead or thermal pad.',
          catches: 'Captures neighboring-component board preheating and actual PCB copper spreading effectiveness via T_J = T_B + P × Ψ_JB.',
          whenToUse: 'Board-level thermal surveys, dense multi-IC PCBs, or when package top access is blocked.'
        },
        {
          title: 'θ_JC(top) — Junction-to-Case Top Coldplate (JESD51-14 / TM 1012)',
          methods: [{ label: '883 TM 1012 (Thermal Char)', action: 'method', std: 'MIL-STD-883', q: '1012' }],
          stress: 'True 1D resistance measured by clamping the package top to a liquid-cooled coldplate while insulating the bottom so ~100% of heat exits upward.',
          catches: 'Die-attach and mold-compound/lid conduction resistance when a dedicated top heatsink or coldplate strap forces heat upward.',
          whenToUse: 'ONLY as the top branch in a 2-R parallel model when a top heatsink/strap is physically attached—never multiply by total P in still air.'
        },
        {
          title: 'θ_JC(bot) — Junction-to-Case Bottom Exposed Pad (PowerPAD / QFN)',
          methods: [
            { label: '883 TM 2012 (X-Ray Voids)', action: 'method', std: 'MIL-STD-883', q: '2012' },
            { label: 'Derating Calculator', action: 'derating', value: 'discrete' }
          ],
          stress: 'True 1D resistance (typically 1–4 °C/W) from silicon die through die attach and copper leadframe flag to the bottom exposed thermal pad.',
          catches: 'Die-attach voiding, solder-joint voids (<15% target), and thermal-via stackup bottlenecks in high-power buck/LDO regulators.',
          whenToUse: 'Spaceflight vacuum conduction stackups (T_J = T_sink + P × (θ_JC(bot) + R_solder + R_vias + R_TIM + R_pcb)).'
        },
        {
          title: 'θ_JB — Junction-to-Board Ring Coldplate (JESD51-8 2-R Model)',
          methods: [{ label: '883 TM 1015 (Burn-In)', action: 'method', std: 'MIL-STD-883', q: '1015' }],
          stress: 'True 1D resistance measured with a liquid-cooled ring coldplate clamping the PCB edges while insulating the package top.',
          catches: 'Internal leadframe, wire/bump, and package-to-board thermal impedance along the PCB conduction path.',
          whenToUse: 'Lower branch of a 2-Resistor (2-R) compact thermal model alongside θ_JC(top) whenever both a top heatsink and PCB conduction coexist.'
        }
      ],
      comparisonTitle: '1b. Microcircuit Thermal Metrics Comparison Matrix (θ vs. Ψ)',
      comparisonCols: ['Metric & Category', 'JEDEC / MIL Test Fixture & Path', '1D θ vs. 3D Ψ Physics', 'Realistic for Actual T_J?', 'Best Real-World Use & Equation'],
      comparisonMatrix: [
        { category: 'System Benchmark', param: 'θ_JA', spec27: 'JESD51-2A / 51-7 still-air 1s0p or 2s2p coupon', classB: 'System-dependent total R (air + PCB)', classS: 'NO — Relative ranking only', severity: 'Benchmark Only', severityTone: 'blocker', delta: 'Compare Package A vs. B on identical JEDEC board; never trust for flight T_J.' },
        { category: '3D Characterization Ψ', param: 'Ψ_JT', spec27: 'JESD51-2A natural parallel air + PCB flow', classB: '3D Characterization Ψ (top ΔT / P_total)', classS: 'YES — Best bench estimator', severity: 'Best Bench Metric', severityTone: 'process', delta: 'Measure top center T_T → T_J = T_T + P × Ψ_JT (valid without top heatsink).' },
        { category: '3D Characterization Ψ', param: 'Ψ_JB', spec27: 'JESD51-12 natural flow; T_B <1 mm from lead', classB: '3D Characterization Ψ (board ΔT / P_total)', classS: 'YES — Great for PCB surveys', severity: 'Best PCB Survey', severityTone: 'process', delta: 'Measure PCB trace/pad T_B → T_J = T_B + P × Ψ_JB.' },
        { category: '1D True Resistance θ', param: 'θ_JC(top)', spec27: 'JESD51-14 / TM 1012 top coldplate, bottom insulated', classB: 'True 1D θ (100% top heat flow)', classS: 'ONLY with top heatsink', severity: 'Top Heatsink Only', severityTone: 'design', delta: 'Top branch of 2-R model: R_top = θ_JC(top) + R_TIM + R_heatsink.' },
        { category: '1D True Resistance θ', param: 'θ_JC(bot)', spec27: 'Bottom coldplate on exposed pad, top insulated', classB: 'True 1D θ (100% bottom heat flow)', classS: 'YES — Vacuum / PowerPAD', severity: 'Vacuum / PowerPAD', severityTone: 'test', delta: 'Conduction stackup: T_J = T_sink + P × (θ_JC(bot) + R_solder + R_vias + R_TIM).' },
        { category: '1D True Resistance θ', param: 'θ_JB', spec27: 'JESD51-8 ring coldplate clamping PCB edge', classB: 'True 1D θ (100% board heat flow)', classS: 'YES — 2-R board branch', severity: '2-R Board Branch', severityTone: 'design', delta: 'Board branch of 2-R model: R_bot = θ_JB + R_board_to_sink.' }
      ],
      inspectionTitle: '1d. Practical Deductions & Real-World Approximation Rules',
      inspectionCols: ['Deduction Scenario', 'Engineering Context', 'What to Check / Measure', 'Approximation / Rule', 'Why It Works & Pitfalls'],
      inspectionMatrix: [
        { phase: 'Sanity Check', feature: 'Datasheet Sanity Check', physicalDelta: 'Verify vendor datasheet numbers before trusting them', insp27: 'Check Ψ_JT ≪ θ_JC(top) & Ψ_JB ≈ θ_JB', insp981: 'For exposed-pad plastic ICs, Ψ_JT is typically 5–20× smaller than θ_JC(top)', why: 'If a datasheet lists Ψ_JT ≥ θ_JC(top), the vendor likely mislabeled θ_JC(top) or used wrong boundary conditions.' },
        { phase: 'Lab Bench', feature: 'Powered Prototype Bench T_J', physicalDelta: 'Estimate T_J on a powered prototype PCB in air', insp27: 'Measure T_T at package center (36–40 AWG TC or IR)', insp981: 'T_J = T_T + P × Ψ_JT', why: 'Accounts for 70–90% heat exiting the bottom naturally; eliminates the +30 °C θ_JC(top) overprediction blunder.' },
        { phase: 'PCB Survey', feature: 'Board-Edge Thermal Survey', physicalDelta: 'Estimate T_J when top surface is inaccessible', insp27: 'Measure T_B <1 mm from center lead / thermal pad', insp981: 'T_J = T_B + P × Ψ_JB', why: 'Direct copper measurement captures neighbor preheating and actual board copper effectiveness.' },
        { phase: 'Space / Vacuum', feature: 'Vacuum Spaceflight Conduction', physicalDelta: 'No air convection; heat must conduct to chassis rails', insp27: 'Ignore θ_JA & Ψ_JT; build conduction stackup', insp981: 'T_J = T_sink + P × (θ_JC(bot) + R_solder + R_vias + R_TIM + R_pcb)', why: 'In vacuum θ_JA → ∞ for convection; only radiation and solid conduction through vias/copper/TIM remain.' },
        { phase: 'Top Heatsink', feature: 'Top Heatsink / Strap 2-R Network', physicalDelta: 'Heatsink / strap added to top of plastic or CCGA IC', insp27: 'Do NOT use Ψ_JT (boundary condition changed!)', insp981: 'R_eff = (θ_JC(top) + R_hs) || (θ_JB + R_pcb)', why: 'Attaching a heatsink pulls much more heat upward, invalidating still-air Ψ_JT; solve the 2-R parallel network.' },
        { phase: 'Legacy QML', feature: 'Legacy QML SMD (θ_JC Only)', physicalDelta: 'Old MIL-STD-883 SMD only lists θ_JC & θ_JA (no Ψ_JT)', insp27: 'Use θ_JC for die-to-case/bottom-pad conduction', insp981: 'Verify TM 1012 fixture orientation (bottom vs. top lid)', why: 'Ceramic hermetic packages spread heat better than plastic; bond to chassis or conservatively budget 100% through θ_JC.' }
      ],
      caseStudiesTitle: '1e. Real-World Worked Deduction Case Studies',
      caseStudyFromLabel: 'Problem & Trap: ',
      caseStudyToLabel: 'Correct Engineering Deduction: ',
      caseStudiesCols: ['Step / Parameter', 'Naïve / Wrong Approach', 'Corrected TI / JEDEC Approach', 'Engineering Impact'],
      caseStudies: [
        {
          tabLabel: 'Case 1: Dense Board θ_JA Trap',
          title: 'Case 1: 2.2 W PowerPAD Buck Converter — Why θ_JA = 38 °C/W Lies on a Dense PCB',
          visual: { src: './assets/therm_theta_vs_psi_pitfalls.jpg', title: 'Dense Multi-Heat-Source PCB vs. Isolated JEDEC Coupon', caption: 'Adjacent DC-DC stages preheat the ground plane to 88 °C even though ambient air is 55 °C.' },
          baselineSummary: 'HTSSOP-16 PowerPAD (θ_JA = 38 °C/W, Ψ_JB = 18.5 °C/W, P = 2.2 W, T_A = 55 °C). Naïve θ_JA predicts T_J = 55 + 2.2×38 = 138.6 °C.',
          targetSummary: 'Measured T_B (<1 mm from thermal pad) = 88 °C due to nearby FPGA & inductor → T_J = 88 + 2.2×18.5 = 128.7 °C (or worse if copper pour is small!).',
          impacts: [
            { value: '55 °C T_A', label: 'Chamber Air Temp' },
            { value: '88 °C T_B', label: 'Preheated Local PCB' },
            { value: '128.7 °C', label: 'Actual T_J via Ψ_JB' },
            { value: 'FAIL L1', label: 'Exceeds 110 °C NASA Limit' }
          ],
          changes: [
            { tag: 'Inspection', subsystem: 'θ_JA Coupon Assumption', from27: 'Assumed isolated 2s2p board at T_A = 55 °C.', to981: 'Measured actual T_B = 88 °C and applied Ψ_JB = 18.5 °C/W.', impact: 'Caught NASA EEE-INST-002 Level 1 (110 °C) violation before CDR.' }
          ]
        },
        {
          tabLabel: 'Case 2: θ_JC(top) vs Ψ_JT Blunder',
          title: 'Case 2: QFN-24 Regulator Bench Test — θ_JC(top) = 28 °C/W vs. Ψ_JT = 0.4 °C/W',
          visual: { src: './assets/therm_pf_measurement_errors.jpg', title: '38 AWG Thermocouple Top-Case Measurement', caption: 'Using Ψ_JT = 0.4 °C/W instead of θ_JC(top) = 28 °C/W avoids a 49.7 °C false alarm.' },
          baselineSummary: 'QFN-24 (P = 1.8 W, measured top-center T_T = 84 °C). Engineer mistakenly uses T_J = 84 + 1.8×28 = 134.4 °C and triggers an unnecessary board respin.',
          targetSummary: 'Applying TI SPRA953: T_J = T_T + P × Ψ_JT = 84 + 1.8 × 0.4 = 84.7 °C! Passes NASA Level 1 (≤110 °C) with +25.3 °C margin.',
          impacts: [
            { value: '84 °C T_T', label: 'Measured Top Center' },
            { value: '134.4 °C', label: 'Wrong θ_JC(top) Result' },
            { value: '84.7 °C', label: 'True T_J via Ψ_JT' },
            { value: '+49.7 °C', label: 'Overprediction Avoided' }
          ],
          changes: [
            { tag: 'Testing', subsystem: 'Bench T_J Estimation', from27: 'Used 1D θ_JC(top) = 28 °C/W without a heatsink.', to981: 'Used 3D Ψ_JT = 0.4 °C/W per TI SPRA953.', impact: 'Saved an unnecessary heatsink and PCB redesign.' }
          ]
        },
        {
          tabLabel: 'Case 3: Vacuum Space Conduction',
          title: 'Case 3: Vacuum-Cooled FPGA — Thermal Via Array & Solder Void Stackup',
          visual: { src: './assets/therm_ic_heat_paths.jpg', title: 'Conduction Stackup Without Air Convection', caption: 'Every °C/W across θ_JC(bot), solder voids, thermal vias, and TIM directly raises T_J.' },
          baselineSummary: '3.0 W IC in vacuum (T_sink = 65 °C, θ_JC(bot) = 1.8 °C/W). Open un-tented vias wicked solder into 45% void + only 4 vias → R_stack = 7.4 °C/W → T_J = 87.2 °C.',
          targetSummary: 'Switched to 16× capped/filled 0.3 mm vias (<10% void) + 3 W/m·K TIM → R_stack drops to 3.4 °C/W → T_J = 75.2 °C (+12 °C cooler).',
          impacts: [
            { value: '0 Air', label: 'Vacuum (θ_JA Invalid)' },
            { value: '4 → 16 Vias', label: 'Capped & Copper-Filled' },
            { value: '45% → 10%', label: 'Solder Void Reduction' },
            { value: '-12.0 °C', label: 'Junction Temp Drop' }
          ],
          changes: [
            { tag: 'Physical', subsystem: 'Exposed Pad & Via Array', from27: '4 open vias caused 45% solder voiding.', to981: '16 IPC-4761 Type VII capped vias cut R_stack by 4.0 °C/W.', impact: 'Restored comfortable spaceflight derating margin.' }
          ]
        },
        {
          tabLabel: 'Case 4: Top Strap + Board 2-R Network',
          title: 'Case 4: Spaceflight CCGA-256 FPGA — Why a Top Thermal Strap Invalidates Ψ_JT',
          baselineSummary: 'CCGA-256 (P = 6.5 W, T_sink = 60 °C, θ_JC(top) = 1.2 °C/W, θ_JB = 5.4 °C/W). Board-only path (R_pcb = 6.0 °C/W) gives R_bot = 11.4 °C/W → T_J = 134.1 °C (FAIL).',
          targetSummary: 'Adding Cu thermal strap (R_strap = 3.0 °C/W → R_top = 4.2 °C/W) forms parallel 2-R network: R_eff = (4.2 || 11.4) = 3.07 °C/W → T_J = 80.0 °C (73% exits top!).',
          impacts: [
            { value: '134.1 °C', label: 'Board-Only T_J (FAIL)' },
            { value: '3.07 °C/W', label: '2-R Parallel R_eff' },
            { value: '73% Top', label: 'Heat Diverted to Strap' },
            { value: '80.0 °C', label: 'Final T_J (PASS L1)' }
          ],
          changes: [
            { tag: 'Materials', subsystem: 'Top Strap + PCB Split', from27: 'Tried to apply still-air Ψ_JT = 0.3 °C/W with strap.', to981: 'Solved parallel (θ_JC(top)+R_strap) || (θ_JB+R_pcb).', impact: 'Accurately verified 80.0 °C T_J under 6.5 W flight load.' }
          ]
        }
      ],
      hasThermalCalc: true,
      decisionRows: [
        { scenario: 'Estimating T_J from a lab thermocouple or IR camera on an un-heatsunk IC', cite: 'TI SPRA953 / JEDEC JESD51-2A (T_J = T_T + P × Ψ_JT)', phase: 'Bench Verification', pitfall: 'Never substitute θ_JC(top) for Ψ_JT when no top heatsink is attached.', action: 'method', std: 'MIL-STD-883', q: '1012' },
        { scenario: 'Estimating T_J from PCB temperature measured <1 mm from the lead/pad', cite: 'JEDEC JESD51-12 (T_J = T_B + P × Ψ_JB)', phase: 'Board Thermal Survey', pitfall: 'Measure T_B at the center pin/pad edge, not 2 cm away across FR-4.', action: 'method', std: 'MIL-STD-883', q: '1012' },
        { scenario: 'Modeling conduction-cooled spaceflight PCB in vacuum (no convection)', cite: 'θ_JC(bot) + R_solder + R_vias + R_TIM + R_pcb (Ignore θ_JA)', phase: 'Space / Vacuum CDR', pitfall: 'Using datasheet θ_JA in vacuum completely misrepresents heat transfer.', action: 'method', std: 'MIL-STD-883', q: '2012' },
        { scenario: 'Solving parallel heat flow when a top heatsink or thermal strap is used', cite: 'JEDEC JESD51-8 & 51-14 (2-Resistor Compact Model)', phase: 'Mechanical / Thermal', pitfall: 'Using still-air Ψ_JT after clamping a heatsink onto the package top.', action: 'method', std: 'MIL-STD-883', q: '1012' },
        { scenario: 'Checking NASA EEE-INST-002 junction temperature derating limits', cite: 'NASA EEE-INST-002 (Level 1: ≤110 °C or T_max−40 °C)', phase: 'Parts Stress Derating', pitfall: 'Designing to commercial 125–150 °C T_J(max) instead of flight derated T_J.', action: 'derating', value: 'discrete' }
      ],
      pitfalls: [
        'Using θ_JA from a datasheet to calculate actual T_J on a multi-component PCB or in vacuum—θ_JA is strictly a relative JEDEC coupon comparison.',
        'Multiplying total power P by θ_JC(top) on an un-heatsunk IC (T_C + P·θ_JC(top)), which routinely overpredicts T_J by 20–60 °C.',
        'Using Ψ_JT after attaching a top heatsink or coldplate strap—the altered boundary condition invalidates still-air Ψ_JT; use the 2-Resistor parallel model instead.',
        'Measuring T_T with thick 24 AWG thermocouple wire (wicking heat away and reading artificially low) instead of 36–40 AWG wire.',
        'Pointing an IR camera at an uncalibrated shiny metallic lid or bare copper pad without matte black emissivity tape/paint (emissivity error of 20+ °C).',
        'Placing open un-tented vias in an exposed thermal pad without IPC-4761 Type VII fill/cap, wicking solder out and creating >30% thermal voids.',
        'Connecting an exposed thermal pad to internal ground planes with thin spoked thermal-relief pads instead of solid copper connections.',
        'Forgetting that adjacent high-power neighbors preheat the shared PCB ground plane, raising local T_B far above ambient T_A.'
      ]
    }
  ];

  var DLA_PACKAGE_MODELS = [
    // 1. Chip Resistors (MIL-PRF-55342 / MIL-PRF-32159)
    { id: 'rm0402', code: '0402 (RM0502)', name: '0402 Chip Resistor', family: 'Chip Resistors', shape: 'chip', L: 1.02, W: 0.51, H: 0.38, footprintL: 1.02, footprintW: 0.51, pins: 2, pitch: null, termLen: 0.25, finish: 'SnPb (B/G/U) or Au (C/W)', specs: ['MIL-PRF-55342', 'MIL-PRF-32159'], bodyColor: '#2b3440', notes: '50 mW rated (+70 °C); 0.5 mm body width leaves minimal solder fillet margin — watch Tombstoning during reflow.' },
    { id: 'rm0603', code: '0603 (RM0705/0603)', name: '0603 Chip Resistor', family: 'Chip Resistors', shape: 'chip', L: 1.60, W: 0.81, H: 0.46, footprintL: 1.60, footprintW: 0.81, pins: 2, pitch: null, termLen: 0.35, finish: 'SnPb (≥3% Pb) or Au', specs: ['MIL-PRF-55342', 'MIL-PRF-32159'], bodyColor: '#2b3440', notes: '100–150 mW rated; most common spaceflight precision thin-film chip resistor size.' },
    { id: 'rm0805', code: '0805 (RM0805)', name: '0805 Chip Resistor', family: 'Chip Resistors', shape: 'chip', L: 2.03, W: 1.27, H: 0.56, footprintL: 2.03, footprintW: 1.27, pins: 2, pitch: null, termLen: 0.40, finish: 'SnPb (≥3% Pb) or Au', specs: ['MIL-PRF-55342'], bodyColor: '#2b3440', notes: '200 mW rated; balanced thermal-cycling fatigue resistance and compact footprint.' },
    { id: 'rm1206', code: '1206 (RM1206)', name: '1206 Chip Resistor', family: 'Chip Resistors', shape: 'chip', L: 3.20, W: 1.60, H: 0.56, footprintL: 3.20, footprintW: 1.60, pins: 2, pitch: null, termLen: 0.48, finish: 'SnPb (≥3% Pb) or Au', specs: ['MIL-PRF-55342'], bodyColor: '#2b3440', notes: '250–330 mW rated; higher working voltage (100 V) and lower VCR than 0402/0603.' },
    { id: 'rm2010', code: '2010 (RM2010)', name: '2010 Chip Resistor', family: 'Chip Resistors', shape: 'chip', L: 5.08, W: 2.54, H: 0.64, footprintL: 5.08, footprintW: 2.54, pins: 2, pitch: null, termLen: 0.60, finish: 'SnPb (≥3% Pb) or Au', specs: ['MIL-PRF-55342'], bodyColor: '#2b3440', notes: '800 mW–1 W rated; check PCB CTE mismatch over wide −55/+125 °C thermal cycles.' },
    { id: 'rm2512', code: '2512 (RM2512)', name: '2512 Power Chip Resistor', family: 'Chip Resistors', shape: 'chip', L: 6.35, W: 3.20, H: 0.64, footprintL: 6.35, footprintW: 3.20, pins: 2, pitch: null, termLen: 0.70, finish: 'SnPb (≥3% Pb) or Au', specs: ['MIL-PRF-55342'], bodyColor: '#2b3440', notes: '1 W–2 W rated; large ceramic body requires generous copper pours and thermal-cycle fatigue check.' },

    // 2. Ceramic MLCCs (MIL-PRF-32535 / 123 / 55681 / 49470)
    { id: 'mlcc0805', code: '0805 / CDR01', name: '0805 Ceramic MLCC', family: 'Ceramic MLCCs', shape: 'chip', L: 2.03, W: 1.27, H: 1.25, footprintL: 2.03, footprintW: 1.27, pins: 2, pitch: null, termLen: 0.45, finish: 'SnPb (≥3% Pb) over Ni/Cu', specs: ['MIL-PRF-32535', 'MIL-PRF-55681', 'MIL-PRF-123'], bodyColor: '#b7895c', notes: 'Threshold size for 100% ultrasonic CSAM screening under MIL-PRF-32535 Level T; watch X7R DC bias.' },
    { id: 'mlcc1206', code: '1206 / CDR32', name: '1206 Ceramic MLCC', family: 'Ceramic MLCCs', shape: 'chip', L: 3.20, W: 1.60, H: 1.60, footprintL: 3.20, footprintW: 1.60, pins: 2, pitch: null, termLen: 0.55, finish: 'SnPb (≥3% Pb)', specs: ['MIL-PRF-32535', 'MIL-PRF-55681', 'MIL-PRF-123'], bodyColor: '#b7895c', notes: 'Workhorse aerospace MLCC size; orient perpendicular to PCB edge/breakout tabs to minimize flex cracking.' },
    { id: 'mlcc1210', code: '1210 / CDR33', name: '1210 Ceramic MLCC', family: 'Ceramic MLCCs', shape: 'chip', L: 3.20, W: 2.50, H: 1.80, footprintL: 3.20, footprintW: 2.50, pins: 2, pitch: null, termLen: 0.55, finish: 'SnPb (≥3% Pb)', specs: ['MIL-PRF-32535', 'MIL-PRF-55681', 'MIL-PRF-123'], bodyColor: '#b7895c', notes: 'Higher volumetric CV than 1206; requires controlled preheat/cool-down ramp (≤2–3 °C/s) to prevent thermal shock cracks.' },
    { id: 'mlcc1812', code: '1812 / CDR34', name: '1812 Ceramic MLCC', family: 'Ceramic MLCCs', shape: 'chip', L: 4.50, W: 3.20, H: 2.50, footprintL: 4.50, footprintW: 3.20, pins: 2, pitch: null, termLen: 0.65, finish: 'SnPb (≥3% Pb)', specs: ['MIL-PRF-32535', 'MIL-PRF-55681', 'MIL-PRF-123'], bodyColor: '#b7895c', notes: 'High-capacitance / high-voltage MLCC; ~28× the footprint area of 0402 — high flex-crack risk on flexing PCBs.' },
    { id: 'mlcc2220', code: '2220 / CDR35', name: '2220 Ceramic MLCC', family: 'Ceramic MLCCs', shape: 'chip', L: 5.70, W: 5.00, H: 2.50, footprintL: 5.70, footprintW: 5.00, pins: 2, pitch: null, termLen: 0.70, finish: 'SnPb (≥3% Pb)', specs: ['MIL-PRF-32535', 'MIL-PRF-123'], bodyColor: '#b7895c', notes: 'Largest standard surface-mount MLCC; flex/CTE stress often motivates leaded MIL-PRF-49470 stacks instead.' },
    { id: 'smps49470', code: '49470 Case 1 (2-Chip)', name: 'MIL-PRF-49470 Stacked SMPS', family: 'Ceramic MLCCs', shape: 'smps_stacked', L: 11.40, W: 10.20, H: 6.50, footprintL: 11.40, footprintW: 10.20, pins: 2, pitch: null, finish: 'SnPb J/L/N Lead-Frame', specs: ['MIL-PRF-49470', 'MIL-PRF-32535'], bodyColor: '#c79663', notes: 'Compliant J/L/N metal lead-frame decouples stacked ceramic chips from PCB CTE/flex stress; 100% CSAM on Level T.' },

    // 3. Tantalum Capacitors (MIL-PRF-55365 / 32700 / 39006)
    { id: 'cwr_a', code: 'CWR11 Case A (3216)', name: 'CWR Case A Tantalum', family: 'Tantalum', shape: 'chip', L: 3.20, W: 1.60, H: 1.60, footprintL: 3.20, footprintW: 1.60, pins: 2, pitch: null, termLen: 0.80, polarized: true, finish: 'SnPb (C/K) or Au (B)', specs: ['MIL-PRF-55365', 'MIL-PRF-32700'], bodyColor: '#242933', notes: 'Smallest CWR11 molded tantalum; beveled/banded end marks Anode (+). Verify Surge Option C + ≥0.3 Ω/V for MnO₂.' },
    { id: 'cwr_b', code: 'CWR11 Case B (3528)', name: 'CWR Case B Tantalum', family: 'Tantalum', shape: 'chip', L: 3.50, W: 2.80, H: 1.90, footprintL: 3.50, footprintW: 2.80, pins: 2, pitch: null, termLen: 0.80, polarized: true, finish: 'SnPb or Au', specs: ['MIL-PRF-55365', 'MIL-PRF-32700'], bodyColor: '#242933', notes: 'Wider 2.8 mm body than Case A; standard mid-CV molded MnO₂ / Polymer tantalum.' },
    { id: 'cwr_c', code: 'CWR11 Case C (6032)', name: 'CWR Case C Tantalum', family: 'Tantalum', shape: 'chip', L: 6.00, W: 3.20, H: 2.50, footprintL: 6.00, footprintW: 3.20, pins: 2, pitch: null, termLen: 1.30, polarized: true, finish: 'SnPb or Au', specs: ['MIL-PRF-55365', 'MIL-PRF-32700'], bodyColor: '#242933', notes: 'Bulk decoupling molded tantalum; requires 50% voltage derating (MnO₂) or 65% (Polymer Level T).' },
    { id: 'cwr_d', code: 'CWR11 Case D (7343)', name: 'CWR Case D Tantalum', family: 'Tantalum', shape: 'chip', L: 7.30, W: 4.30, H: 2.80, footprintL: 7.30, footprintW: 4.30, pins: 2, pitch: null, termLen: 1.30, polarized: true, finish: 'SnPb or Au', specs: ['MIL-PRF-55365', 'MIL-PRF-32700'], bodyColor: '#242933', notes: 'High-CV 7343 molded tantalum; inspect solder fillets & check low-ESR inrush surge current.' },
    { id: 'cwr_h', code: 'CWR09/19 Case H (7238)', name: 'CWR Case H Conformal/Molded', family: 'Tantalum', shape: 'chip', L: 7.24, W: 3.81, H: 2.79, footprintL: 7.24, footprintW: 3.81, pins: 2, pitch: null, termLen: 1.27, polarized: true, finish: 'SnPb (C/K) or Au (B)', specs: ['MIL-PRF-55365'], bodyColor: '#363b45', notes: 'CWR09/19/29 family uses underside wrap-under terminations for high-density military/space boards.' },
    { id: 'clr90_t1', code: 'CLR79/90 Case T1', name: 'Wet Slug Tantalum (T1)', family: 'Tantalum', shape: 'cylinder_axial', L: 11.51, W: 4.78, H: 4.78, footprintL: 24.00, footprintW: 4.78, pins: 2, pitch: null, polarized: true, finish: 'SnPb Axial Leads (All-Ta Case)', specs: ['MIL-PRF-39006'], bodyColor: '#8d99a6', notes: 'Hermetic glass-to-Ta cylinder; CLR90/91 all-tantalum case avoids silver migration. Zero reverse voltage allowed.' },

    // 4. QML ICs & Hybrids (MIL-PRF-38535 / 38534 / MIL-STD-1835)
    { id: 'cdfp14', code: 'CDFP-14 (F-2)', name: '14-Lead Ceramic Flatpack', family: 'ICs & Hybrids', shape: 'flatpack', L: 9.91, W: 6.60, H: 2.29, footprintL: 9.91, footprintW: 19.30, pins: 14, pitch: 1.27, finish: 'Au or SnPb Hot-Solder-Dip Leads', specs: ['MIL-PRF-38535', 'MIL-STD-883'], bodyColor: '#dcd6c8', lidColor: '#d4af37', notes: 'Classic spaceflight hermetic flatpack (0.050" / 1.27 mm pitch); leads arrive flat and are formed/trimmed per NASA-STD-8739.6.' },
    { id: 'cdfp24', code: 'CDFP-24 (F-11)', name: '24-Lead Ceramic Flatpack', family: 'ICs & Hybrids', shape: 'flatpack', L: 15.75, W: 9.65, H: 2.54, footprintL: 15.75, footprintW: 22.86, pins: 24, pitch: 1.27, finish: 'Au or SnPb HSD Leads', specs: ['MIL-PRF-38535', 'MIL-PRF-38534'], bodyColor: '#dcd6c8', lidColor: '#d4af37', notes: '24-lead 0.050" pitch hermetic flatpack for ASICs, gate arrays, and small hybrid circuits; inspect AuSn₄ embrittlement.' },
    { id: 'cdip16', code: 'CDIP-16 (D-2)', name: '16-Lead Ceramic DIP', family: 'ICs & Hybrids', shape: 'dip', L: 19.81, W: 7.62, H: 4.06, footprintL: 19.81, footprintW: 7.62, pins: 16, pitch: 2.54, finish: 'SnPb or Au Through-Hole Pins', specs: ['MIL-PRF-38535', 'MIL-STD-883'], bodyColor: '#302c2a', lidColor: '#b8963e', notes: '300-mil row spacing, 0.100" (2.54 mm) pitch hermetic CerDIP / side-brazed DIP; requires plated through-holes.' },
    { id: 'clcc20', code: 'CLCC-20 (C-2)', name: '20-Terminal Ceramic LCC', family: 'ICs & Hybrids', shape: 'lcc', L: 8.89, W: 8.89, H: 2.03, footprintL: 8.89, footprintW: 8.89, pins: 20, pitch: 1.27, finish: 'Au over Ni Castellations (HSD for SnPb)', specs: ['MIL-PRF-38535', 'MIL-STD-883'], bodyColor: '#dcd6c8', lidColor: '#d4af37', notes: 'Leadless 4-sided 1.27 mm castellations; must hot-solder-dip Au pads before SnPb soldering & check CTE vs FR-4.' },
    { id: 'cqfp44', code: 'CQFP-44', name: '44-Lead Ceramic QFP', family: 'ICs & Hybrids', shape: 'qfp', L: 14.00, W: 14.00, H: 3.00, footprintL: 20.00, footprintW: 20.00, pins: 44, pitch: 0.80, finish: 'Au or SnPb Formed Gull-Wing', specs: ['MIL-PRF-38535', 'MIL-PRF-38534'], bodyColor: '#dcd6c8', lidColor: '#d4af37', notes: 'Compliant 4-sided gull-wing leads relieve ceramic-to-PCB CTE mismatch compared to leadless CLCCs.' },
    { id: 'cpga68', code: 'CPGA-68', name: '68-Pin Ceramic PGA', family: 'ICs & Hybrids', shape: 'bga', L: 28.00, W: 28.00, H: 3.20, footprintL: 28.00, footprintW: 28.00, pins: 68, pitch: 2.54, finish: 'Au Pins (SnPb Solderable)', specs: ['MIL-PRF-38535', 'MIL-STD-883'], bodyColor: '#dcd6c8', lidColor: '#d4af37', notes: '2.54 mm perimeter pin grid array; inspect cavity-down/up thermal path and PIND/X-ray.' },
    { id: 'ccga256', code: 'CCGA-256 (QML-Y)', name: '256-Col Ceramic CGA / BGA', family: 'ICs & Hybrids', shape: 'bga', L: 21.00, W: 21.00, H: 3.10, footprintL: 21.00, footprintW: 21.00, pins: 256, pitch: 1.00, finish: 'Pb90Sn10 Columns / Cu-Wrapped', specs: ['MIL-PRF-38535', 'MIL-STD-883'], bodyColor: '#2d3138', lidColor: '#c0c7d1', notes: 'Non-hermetic/hermetic QML-Y FPGA/processor array; tall Pb-rich solder columns absorb thermal-cycle shear.' },

    // 5. Discrete Semiconductors (MIL-PRF-19500 / MIL-STD-750)
    { id: 'do213aa', code: 'DO-213AA (MELF)', name: 'DO-213AA Glass Diode', family: 'Discretes', shape: 'cylinder_axial', L: 3.50, W: 1.60, H: 1.60, footprintL: 3.50, footprintW: 1.60, pins: 2, pitch: null, polarized: true, finish: 'SnPb End Caps', specs: ['MIL-PRF-19500', 'MIL-STD-750'], bodyColor: '#b9483b', notes: 'Cylindrical hermetic glass diode (e.g., JANS1N4148UR-1); cathode band on one end; tends to roll without V-pads.' },
    { id: 'ub_lcc3', code: 'UB / LCC-3', name: 'UB 3-Pad Ceramic (SOT-23)', family: 'Discretes', shape: 'lcc', L: 3.05, W: 2.41, H: 1.14, footprintL: 3.05, footprintW: 2.41, pins: 3, pitch: 1.90, finish: 'Au or SnPb Castellations', specs: ['MIL-PRF-19500', 'MIL-STD-750'], bodyColor: '#dcd6c8', lidColor: '#d4af37', notes: 'Hermetic ceramic surface-mount equivalent of SOT-23 for JANS small-signal transistors and dual diodes.' },
    { id: 'smd05', code: 'SMD-0.5 (Power)', name: 'SMD-0.5 Ceramic Power', family: 'Discretes', shape: 'lcc', L: 10.16, W: 7.62, H: 3.05, footprintL: 10.16, footprintW: 7.62, pins: 3, pitch: 2.54, finish: 'Au / SnPb Bottom Pads', specs: ['MIL-PRF-19500', 'MIL-STD-750'], bodyColor: '#dcd6c8', lidColor: '#d4af37', notes: 'Hermetic surface-mount power MOSFET/rectifier package; requires 100% X-ray void check on large drain pad.' },
    { id: 'to257', code: 'TO-257AA (Isolated)', name: 'TO-257AA Hermetic Tab', family: 'Discretes', shape: 'power_tab', L: 10.54, W: 10.16, H: 4.83, footprintL: 16.50, footprintW: 10.16, pins: 3, pitch: 2.54, finish: 'Au / SnPb Glass-Sealed Pins', specs: ['MIL-PRF-19500', 'MIL-STD-750'], bodyColor: '#b9c2cc', notes: 'Hermetic metal-can equivalent of TO-220 with BeO/AlN isolated tab and 3 glass-to-metal feedthrough pins.' },
    { id: 'to254', code: 'TO-254AA (Space Power)', name: 'TO-254AA Hermetic Power', family: 'Discretes', shape: 'power_tab', L: 13.59, W: 13.59, H: 6.35, footprintL: 20.50, footprintW: 13.59, pins: 3, pitch: 3.81, finish: 'Au / SnPb Heavy Pins', specs: ['MIL-PRF-19500', 'MIL-STD-750'], bodyColor: '#b9c2cc', notes: 'High-current hermetic space MOSFET/Schottky flange package; mandatory PIND & 2-axis X-ray for JANS.' },
    { id: 'to3', code: 'TO-3 (TO-204AA)', name: 'TO-3 Hermetic Diamond Can', family: 'Discretes', shape: 'power_tab', L: 38.90, W: 25.40, H: 8.50, footprintL: 38.90, footprintW: 25.40, pins: 2, pitch: 10.92, finish: 'Ni / Au / SnPb', specs: ['MIL-PRF-19500', 'MIL-STD-750'], bodyColor: '#aeb8c4', notes: 'High-power steel/copper hermetic diamond flange with 2 heavy pins (case = collector/drain).' },

    // 6. Oscillators, Relays & Connectors (55310 / 39016 / 83513 / 38999)
    { id: 'xo55310', code: '5×7 mm Ceramic XO', name: 'MIL-PRF-55310 5×7 Oscillator', family: 'Connectors & Relays', shape: 'lcc', L: 7.00, W: 5.00, H: 1.80, footprintL: 7.00, footprintW: 5.00, pins: 4, pitch: 5.08, finish: 'Au over Ni Pads (HSD for SnPb)', specs: ['MIL-PRF-55310', 'MIL-STD-883'], bodyColor: '#dcd6c8', lidColor: '#d4af37', notes: '4-pad hermetic seam-welded crystal oscillator; Class S uses swept synthetic quartz, PIND, X-ray & 240-hr burn-in.' },
    { id: 'to5_relay', code: 'TO-5 Hermetic Relay', name: 'MIL-PRF-39016 TO-5 Relay', family: 'Connectors & Relays', shape: 'can_radial', L: 9.40, W: 9.40, H: 6.90, footprintL: 9.40, footprintW: 9.40, pins: 8, pitch: 2.54, finish: 'Au or SnPb Radial Pins', specs: ['MIL-PRF-39016', 'MIL-PRF-83536'], bodyColor: '#9aa5b1', notes: 'Miniature hermetic electromechanical relay; space use adds 100% PIND, 2-axis X-ray & low-level miss-testing.' },
    { id: 'mdm15', code: 'M83513 (15-Pin Micro-D)', name: 'MIL-DTL-83513 15-Pin Micro-D', family: 'Connectors & Relays', shape: 'connector_d', L: 22.61, W: 7.87, H: 12.20, footprintL: 22.61, footprintW: 7.87, pins: 15, pitch: 1.27, finish: 'Electroless Ni / Au (Mod 429 Space)', specs: ['MIL-DTL-83513', 'MIL-DTL-24308'], bodyColor: '#8d99a6', notes: '1.27 mm (0.050") pitch Twist-Pin Micro-D shell; space Mod 429 requires non-Cd finish & ASTM E595 outgassing bakeout.' },
    { id: 'd38999_15', code: 'D38999 Shell 15', name: 'MIL-DTL-38999 Size 15 Circular', family: 'Connectors & Relays', shape: 'connector_circ', L: 31.50, W: 31.00, H: 31.00, footprintL: 31.50, footprintW: 31.00, pins: 35, pitch: null, finish: 'Ni (F/G), SS (K/N), or Cd (W — No Space)', specs: ['MIL-DTL-38999'], bodyColor: '#6d7885', notes: 'Tri-start threaded scoop-proof circular connector; Shell 15 (Ø31 mm) towers over board-level SMDs. Prohibit Cd Finish W in space.' }
  ];

  var DLA_PACKAGE_PRESETS = [
    { id: 'user_hero', label: '0402 vs 1812 vs CDFP-14', ids: ['rm0402', 'mlcc1812', 'cdfp14'] },
    { id: 'resistors', label: 'Chip Resistors (0402 → 2512)', ids: ['rm0402', 'rm0603', 'rm1206', 'rm2512'] },
    { id: 'tantalum', label: 'Tantalum (A → D + Wet Slug)', ids: ['cwr_a', 'cwr_b', 'cwr_d', 'clr90_t1'] },
    { id: 'ics', label: 'ICs (LCC-20 vs CDFP-14 vs CQFP-44 vs CCGA-256)', ids: ['clcc20', 'cdfp14', 'cqfp44', 'ccga256'] },
    { id: 'discretes', label: 'Discretes (MELF vs UB vs SMD-0.5 vs TO-254)', ids: ['do213aa', 'ub_lcc3', 'smd05', 'to254'] },
    { id: 'conn_relays', label: 'Relays & Connectors (XO vs TO-5 vs Micro-D vs 38999)', ids: ['xo55310', 'to5_relay', 'mdm15', 'd38999_15'] }
  ];

  var SPEC_COMPARISON_PROFILES = [
    /* --- 1. Ceramic Capacitors (MLCC) --- */
    {
      id: 'MIL-PRF-55681',
      ecosystem: 'DoD / DLA',
      domain: 'Ceramic Capacitors (MLCC)',
      title: 'Capacitors, Chip, Multiple Layer, Fixed, Unencapsulated, Ceramic Dielectric, Established Reliability (CDR)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 4,
      qualificationModel: 'QPL / Established Reliability (ER) per MIL-STD-790; Weibull FR levels B/C/D (0.1%–0.001%/1000h) or exponential M/P/R/S.',
      screeningFlow: '100% Thermal Shock (5 cycles -55/+125°C) + Voltage Conditioning (100h @ 125°C, 2×RV) + DWV + IR (25°C & 125°C) + Cap/DF + Visual.',
      lifeTestAndFailureRate: 'MIL-STD-690 2,000h @ 125°C, 2×RV for Weibull FR grading; Group B/C periodic QCI.',
      radiationAndELDRS: 'Passive ceramic dielectric (BP/BX/BR); inherently TID-immune (>1 Mrad).',
      terminationAndFinish: 'Solder-dipped SnPb (min 3% Pb) or Au/Ni/AgPd; pure matte Sn (>97% Sn) prohibited.',
      dpaAndOutgassing: 'MIL-STD-1580 DPA not mandatory in base 55681 unless invoked by NASA EEE-INST-002 (Level 1/2) or SOW; no molded resin.',
      technologyLimits: 'PME (Precious Metal Electrode) BP/BG/BX/BR dielectrics; thicker dielectric layers than commercial BME.',
      deratingBaseline: 'EEE-INST-002 Level 1: 50% VR (110°C max); Level 2: 60% VR; Hi-Rel Ground: 60–70% VR.',
      keyGapsAndRisks: 'Base 55681 lacks mandatory 100% C-SAM ultrasonic inspection & DPA required by MIL-PRF-123 for spaceflight.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-202 TM 301', 'MIL-STD-202 TM 302', 'MIL-STD-690', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-123', relation: 'higher-rigor' },
        { id: 'MIL-PRF-32535', relation: 'sibling-bme' },
        { id: 'ESCC 3009', relation: 'eu-counterpart' },
        { id: 'AEC-Q200', relation: 'commercial-counterpart' }
      ],
      appNotes: ['SLYT639', 'SLYT675', 'AVX Rad-Tol Caps', 'Vishay SG2090']
    },
    {
      id: 'MIL-PRF-123',
      ecosystem: 'DoD / DLA (Space)',
      domain: 'Ceramic Capacitors (MLCC)',
      title: 'Capacitors, Fixed, Ceramic Dielectric, (Temperature Stable and General Purpose), High Reliability (CKS)',
      governingBody: 'DLA Land and Maritime / NASA GSFC',
      rigorRank: 5,
      qualificationModel: 'QPL Space-Grade Lot-by-Lot Qualification (no generic Weibull substitution without full Group A/B/C/PDA).',
      screeningFlow: '100% C-SAM / Ultrasonic Scan (delamination/voids) + Thermal Shock (20 cycles) + Voltage Conditioning (168–264h @ 125°C, 2×RV) + PDA ≤5% + 100% Visual/X-Ray.',
      lifeTestAndFailureRate: 'Group B 1,000h–2,000h @ 125°C, 2×RV + Group C 4,000h life test + Humidity Steady-State 85°C/85%RH.',
      radiationAndELDRS: 'Passive PME ceramic (BP/BX); TID-immune for spaceflight.',
      terminationAndFinish: 'SnPb solder-plated or hot-solder dipped (≥3% Pb) or Au; zero pure Sn allowed.',
      dpaAndOutgassing: 'Mandatory MIL-STD-1580 Destructive Physical Analysis (DPA) per lot (cross-section, internal void/crack/electrode alignment).',
      technologyLimits: 'Strictly PME (Pd/Ag or Pt) thick-layer construction; BME prohibited.',
      deratingBaseline: 'EEE-INST-002 Level 1: 50% VR, 110°C max (derate ripple current & flex stress).',
      keyGapsAndRisks: 'Gold-standard space MLCC spec, but lower volumetric CV than MIL-PRF-32535 BME; large cases (>1812) still require board-flex relief.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-202 TM 301', 'MIL-STD-202 TM 302', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-55681', relation: 'lower-rigor' },
        { id: 'MIL-PRF-32535', relation: 'sibling-bme' },
        { id: 'ESCC 3009', relation: 'eu-counterpart' },
        { id: 'AEC-Q200', relation: 'commercial-counterpart' }
      ],
      appNotes: ['AVX Rad-Tol Caps', 'AVX Ta vs MLCC', 'SLYT639', 'Vishay SG2090']
    },
    {
      id: 'MIL-PRF-32535',
      ecosystem: 'DoD / DLA (Space / Tactical)',
      domain: 'Ceramic Capacitors (MLCC)',
      title: 'Capacitors, Chip, Multiple Layer, Fixed, Ceramic Dielectric, High Reliability, Base Metal Electrode (BME)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL High-Reliability BME (Level M = Military/Tactical, Level T = Space/Satellite) per MIL-STD-790.',
      screeningFlow: 'Level T: 100% Ultrasonic/C-SAM + Thermal Shock + Voltage Conditioning (168h @ 125°C, 2×RV) + High-Temp IR + PDA ≤3% + Lot DPA.',
      lifeTestAndFailureRate: '2,000h @ 125°C (1.5×–2×RV) + 85°C/85%RH Biased Humidity (1,000h) + Board Flexure & Temp Cycling.',
      radiationAndELDRS: 'Passive BME ceramic (BP/X7R/BX); TID-immune, though thin-layer Ni-electrode insulation resistance needs 85/85 verification.',
      terminationAndFinish: 'SnPb (≥3% Pb), Flex-Termination (polymer-Ag), or Au; matte Sn prohibited for Level T.',
      dpaAndOutgassing: 'Mandatory MIL-STD-1580 DPA for Level T; checks BME Ni-electrode continuity, margin, and crack/delamination limits.',
      technologyLimits: 'Permits Base Metal Electrode (Ni) thin-layer high-CV MLCCs (0402–2220); significant DC-bias capacitance loss on X7R.',
      deratingBaseline: 'EEE-INST-002 BME rules: 50% VR max (or ≤4 V/µm field limit) + verify effective capacitance under DC bias.',
      keyGapsAndRisks: 'High-CV BME MLCCs can lose 40–75% capacitance at 50% VR and are more sensitive to PCB flex cracking than thick-layer PME.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-202 TM 302', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-123', relation: 'sibling-pme' },
        { id: 'MIL-PRF-55681', relation: 'sibling-pme' },
        { id: 'AEC-Q200', relation: 'commercial-counterpart' }
      ],
      appNotes: ['SLYT639', 'SLYT675', 'SLTA055', 'AVX Ta vs MLCC']
    },
    {
      id: 'AEC-Q200',
      ecosystem: 'Automotive',
      domain: 'Ceramic Capacitors (MLCC)',
      title: 'Stress Test Qualification for Passive Components (MLCCs, Resistors, Inductors, Tantalum)',
      governingBody: 'Automotive Electronics Council (AEC)',
      rigorRank: 2,
      qualificationModel: 'Family/Part Qualification Stress Testing (no ongoing DLA QPL lot-by-lot Group A/B/C QCI or government source inspection).',
      screeningFlow: 'No mandatory 100% burn-in/voltage conditioning or 100% C-SAM in AEC-Q200 base spec (electrical test + sample AOI only).',
      lifeTestAndFailureRate: 'Qualification sample: 1,000h High-Temp Exposure + Biased Humidity (85°C/85%RH, 1,000h) + Temp Cycle (1,000 cycles).',
      radiationAndELDRS: 'Not specified or tested.',
      terminationAndFinish: '100% Matte Sn over Ni barrier is standard (whisker tested per AEC-Q200-005, but still pure Sn!).',
      dpaAndOutgassing: 'No lot-by-lot MIL-STD-1580 DPA and no ASTM E595 outgassing requirement.',
      technologyLimits: 'Commercial BME X7R/X8R/C0G; thin dielectric layers optimized for volumetric efficiency.',
      deratingBaseline: 'Qualified to 100% rated voltage up to 125°C/150°C (Grade 1/0), but aerospace requires ≥50% VR derating + DC-bias check.',
      keyGapsAndRisks: 'CRITICAL GAPS FOR SPACE/MIL: Pure matte Sn finish (tin whiskers), no 100% burn-in/C-SAM, no lot DPA, and no ongoing QCI.',
      testMethods: ['AEC-Q200-002', 'AEC-Q200-005', 'MIL-STD-202 TM 107'],
      equivalents: [
        { id: 'MIL-PRF-32535', relation: 'higher-rigor' },
        { id: 'MIL-PRF-55681', relation: 'higher-rigor' },
        { id: 'MIL-PRF-123', relation: 'higher-rigor' }
      ],
      appNotes: ['SLYT675', 'SBOA344', 'AVX Ta vs MLCC']
    },
    {
      id: 'ESCC 3009',
      ecosystem: 'ESA / ECSS',
      domain: 'Ceramic Capacitors (MLCC)',
      title: 'Generic Specification: Capacitors, Fixed, Chips, Ceramic Dielectric, Type I and Type II (Space)',
      governingBody: 'European Space Components Coordination (ESCC / ESA)',
      rigorRank: 5,
      qualificationModel: 'ESCC QPL / Lot Acceptance Testing (Chart F3/F4) under ECSS-Q-ST-60C space component control.',
      screeningFlow: '100% Thermal Shock + Voltage Conditioning (168h @ max temp, 2×RV) + PDA ≤5% + 100% Visual/Ultrasonic (per detail spec).',
      lifeTestAndFailureRate: 'Lot Acceptance (LAT) / Periodic Testing: 2,000h Endurance + 85°C/85%RH Damp Heat + Rapid Temp Change.',
      radiationAndELDRS: 'Passive ceramic dielectric; TID-immune.',
      terminationAndFinish: 'SnPb (Sn60/Pb40 or Sn63/Pb37) or AgPdPt; pure Sn strictly prohibited by ECSS-Q-ST-70-08.',
      dpaAndOutgassing: 'Mandatory DPA per ESCC 21000 / ECSS-Q-ST-70-02 on every flight lot.',
      technologyLimits: 'Type I (C0G/NP0) and Type II (X7R/2C1/2R1) PME; BME only under specific ESCC-qualified families.',
      deratingBaseline: 'ECSS-Q-ST-30-11C: 50%–60% VR derating, ≥15°C thermal margin.',
      keyGapsAndRisks: 'Closest European space equivalent to MIL-PRF-123 / MIL-PRF-55681; verify detail spec for ultrasonic scan & flex-term.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-123', relation: 'equivalent' },
        { id: 'MIL-PRF-55681', relation: 'equivalent' },
        { id: 'ECSS-Q-ST-60C', relation: 'governing-umbrella' }
      ],
      appNotes: ['AVX Rad-Tol Caps', 'SLYT639']
    },

    /* --- 2. Tantalum Capacitors --- */
    {
      id: 'MIL-PRF-55365',
      ecosystem: 'DoD / DLA',
      domain: 'Tantalum Capacitors',
      title: 'Capacitors, Fixed, Electrolytic (Tantalum), Chip, Nonestablished Reliability, Established Reliability, and High Reliability (CWR)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 4,
      qualificationModel: 'QPL Established Reliability (Weibull B/C/D, Exponential M/P/R/S) + Space Level T (CWR09/11/19/29).',
      screeningFlow: '100% Weibull Burn-In (40–168h @ 85°C, 1.32–1.5×RV) + Surge Current (Option B/C: 10 cycles -55/+85°C) + DCL/Cap/DF/ESR.',
      lifeTestAndFailureRate: 'MIL-STD-690 2,000h–10,000h @ 85°C + Group B/C QCI; Weibull grading removes infant mortality.',
      radiationAndELDRS: 'Solid MnO2 tantalum is TID-immune; high-surge/short-circuit protection still required in radiation latchup rails.',
      terminationAndFinish: 'SnPb (C/H/K finishes) or Au (B); pure matte Sn prohibited for Level T / Space.',
      dpaAndOutgassing: 'Level T invokes MIL-STD-1580 DPA + X-ray; molded epoxy passes ASTM E595 (verify vendor cert).',
      technologyLimits: 'Solid MnO2 dielectric; fails short-circuit with ignition risk if subjected to un-limited high dI/dt surge.',
      deratingBaseline: 'EEE-INST-002 Level 1: 50% VR + mandatory ≥0.15 Ω/V (or ≥1 Ω/V) series impedance to prevent surge ignition.',
      keyGapsAndRisks: 'MnO2 has higher ESR than polymer (MIL-PRF-32700) and requires strict surge-current Option C screening & series resistance.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-690', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-32700', relation: 'sibling-polymer' },
        { id: 'MIL-PRF-39003', relation: 'sibling-axial' },
        { id: 'MIL-PRF-39006', relation: 'higher-rigor' }
      ],
      appNotes: ['Vishay 40256', 'Vishay 40135', 'AVX Tantalum Reliability', 'AVX Ta vs MLCC']
    },
    {
      id: 'MIL-PRF-32700',
      ecosystem: 'DoD / DLA',
      domain: 'Tantalum Capacitors',
      title: 'Capacitors, Fixed, Electrolytic (Tantalum), Polymer Cathode, Surface Mount, High Reliability',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 4,
      qualificationModel: 'QPL High-Reliability Polymer Tantalum (replacing MnO2 in low-ESR SMPS output rails).',
      screeningFlow: '100% Burn-In / Aging + Surge Current Screening + DCL/Cap/DF/ESR (ultra-low ESR) + X-ray/Visual.',
      lifeTestAndFailureRate: '2,000h Endurance @ 85°C/105°C/125°C + Biased Humidity (85°C/85%RH); conductive polymer self-heals without ignition.',
      radiationAndELDRS: 'Polymer tantalum is TID-immune; verify vacuum/thermal-vac DCL stability for un-hermetic molded cases.',
      terminationAndFinish: 'SnPb (≥3% Pb) or Ni/Pd/Au; Sn-free options for space.',
      dpaAndOutgassing: 'MIL-STD-1580 DPA recommended for Level 1 space; check ASTM E595 outgassing of molded polymer package.',
      technologyLimits: 'Conductive polymer cathode (mΩ ESR, no MnO2 thermal runaway/ignition); higher DCL than MnO2 and moisture-sensitive (MSL 3).',
      deratingBaseline: 'EEE-INST-002 / Vendor: 50%–80% VR depending on rated voltage (typically 50% VR for ≤10V, 50–67% for >10V in space).',
      keyGapsAndRisks: 'Higher DC leakage current & MSL 3 sensitivity vs. MnO2; avoid in high-temp (>105–125°C) continuous vacuum without vendor data.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-55365', relation: 'sibling-mno2' },
        { id: 'MIL-PRF-39006', relation: 'sibling-wet' }
      ],
      appNotes: ['AVX Ta vs MLCC', 'Vishay 40256', 'SLYT639']
    },
    {
      id: 'MIL-PRF-39003',
      ecosystem: 'DoD / DLA',
      domain: 'Tantalum Capacitors',
      title: 'Capacitors, Fixed, Electrolytic (Tantalum), Solid Electrolyte, Established Reliability (CSR)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 4,
      qualificationModel: 'QPL Established Reliability Axial Hermetic Metal-Can (CSR13, CSR21, CSR23, CSR33).',
      screeningFlow: '100% Weibull Grading / Burn-In + Surge Current + Hermetic Seal + DCL/Cap/DF.',
      lifeTestAndFailureRate: 'MIL-STD-690 2,000h–10,000h @ 85°C (B/C/D Weibull & M/P/R/S exponential).',
      radiationAndELDRS: 'Solid MnO2 in hermetic metal can; TID-immune and zero outgassing.',
      terminationAndFinish: 'SnPb solder-coated axial leads (insulated or bare sleeve).',
      dpaAndOutgassing: 'Hermetic glass-to-metal seal; zero outgassing if bare sleeve or PTFE-sleeved.',
      technologyLimits: 'Larger axial footprint than CWR chips, but hermetic & immune to humidity/PCB flex.',
      deratingBaseline: 'EEE-INST-002 Level 1: 50% VR + series impedance ≥0.15 Ω/V.',
      keyGapsAndRisks: 'Legacy axial form factor; verify external sleeve material (Mylar vs PTFE) for space outgassing.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-202 TM 112', 'MIL-STD-690'],
      equivalents: [
        { id: 'MIL-PRF-55365', relation: 'sibling-smd' },
        { id: 'MIL-PRF-39006', relation: 'higher-rigor' }
      ],
      appNotes: ['Vishay SG2090', 'AVX Tantalum Reliability']
    },
    {
      id: 'MIL-PRF-39006',
      ecosystem: 'DoD / DLA',
      domain: 'Tantalum Capacitors',
      title: 'Capacitors, Fixed, Electrolytic (Nonsolid Electrolyte), Tantalum, Established Reliability (CLR / Wet Ta)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Established Reliability Hermetic Wet Tantalum (CLR79, CLR81, CLR90/T1–T4); gold-standard bulk energy storage.',
      screeningFlow: '100% Burn-In + Thermal Shock + Hermetic Seal (Fine/Gross Leak) + X-Ray + Cap/DF/DCL/ESR.',
      lifeTestAndFailureRate: 'MIL-STD-690 2,000h–10,000h @ 85°C/125°C; highest CV energy density & zero ignition failure mode.',
      radiationAndELDRS: 'Hermetic Ta-can wet electrolyte; proven >1 Mrad TID tolerance.',
      terminationAndFinish: 'SnPb solder-dipped axial leads; hermetic tantalum/silver-lined case.',
      dpaAndOutgassing: 'Hermetic welded seal; zero outgassing (remove/avoid PVC/Mylar sleeves in vacuum).',
      technologyLimits: 'Polarized (0V reverse bias allowed unless bipolar); higher low-temp ESR at -55°C than polymer/MLCC.',
      deratingBaseline: 'EEE-INST-002 Level 1: 60% VR (no series resistor needed for surge), 110°C max.',
      keyGapsAndRisks: 'Significantly heavier & larger than CWR/MLCC, but unmatched volumetric energy & reliability for space power buses.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 112', 'MIL-STD-202 TM 204', 'MIL-STD-690'],
      equivalents: [
        { id: 'MIL-PRF-39003', relation: 'lower-rigor' },
        { id: 'MIL-PRF-55365', relation: 'sibling-smd' }
      ],
      appNotes: ['AVX Rad-Tol Caps', 'Vishay SG2090']
    },

    /* --- 3. Active ICs & Hybrids --- */
    {
      id: 'MIL-PRF-38535 (QML-V)',
      ecosystem: 'DoD / DLA (Space)',
      domain: 'Active ICs & Microcircuits',
      title: 'Integrated Circuits (Microcircuits) Manufacturing, General Specification for — Class Level V (Space)',
      governingBody: 'DLA Land and Maritime (QML / SMD)',
      rigorRank: 5,
      qualificationModel: 'QML-V (Space-Level) Wafer-Lot & Assembly Line Certification with SMD (5962-xxxxx) control.',
      screeningFlow: 'MIL-STD-883 TM 5004 Class S: 100% Wafer-Lot Acceptance (TM 5007 SEM) + Non-Destruct Bond Pull + Internal Visual (TM 2010 Cond A) + Temp Cycle + Constant Accel + PIND (TM 2020) + 240h Burn-In (PDA ≤3%) + 2-Axis X-Ray + Fine/Gross Leak.',
      lifeTestAndFailureRate: 'TM 5005 Groups A/B/C/D/E: 1,000h @ 125°C HTOL + RHA Wafer-by-Wafer TID/ELDRS (TM 1019).',
      radiationAndELDRS: 'Full RHA designators P/L/R/F/G/H (30–1,000 krad(Si)) + ELDRS low-dose-rate (0.01 rad/s) testing on bipolar/BiCMOS.',
      terminationAndFinish: 'Au or SnPb (≥3% Pb) on hermetic ceramic (CDIP/CDFP/CLCC/CQFP/CCGA); pure Sn prohibited.',
      dpaAndOutgassing: 'Hermetic cavity package (zero outgassing); TM 1018 Internal Water Vapor ≤5,000 ppmv; MIL-STD-1580 DPA.',
      technologyLimits: 'Strictly hermetic ceramic/metal packages; plastic PEMs excluded (see -SEP for plastic LEO).',
      deratingBaseline: 'EEE-INST-002 Level 1: TJ ≤105°C–110°C, 75–80% supply/output derating, RDM ≥2×.',
      keyGapsAndRisks: 'Highest pedigree, longest lead time & cost; verify SMD RHA letter & ELDRS lot data.',
      testMethods: ['MIL-STD-883 TM 5004', 'MIL-STD-883 TM 5005', 'MIL-STD-883 TM 1019', 'MIL-STD-883 TM 2020', 'MIL-STD-883 TM 1014'],
      equivalents: [
        { id: 'MIL-PRF-38535 (QML-Q)', relation: 'lower-rigor' },
        { id: 'MIL-PRF-38534 (Class K)', relation: 'sibling-hybrid' },
        { id: 'ECSS-Q-ST-60C', relation: 'eu-counterpart' },
        { id: 'AEC-Q100', relation: 'commercial-counterpart' }
      ],
      appNotes: ['SLYT532J', 'SGZT006', 'Renesas AN9867', 'Renesas AN1785', 'Frontgrade AN-MEM-004']
    },
    {
      id: 'MIL-PRF-38535 (QML-Q)',
      ecosystem: 'DoD / DLA (Military)',
      domain: 'Active ICs & Microcircuits',
      title: 'Integrated Circuits (Microcircuits) Manufacturing, General Specification for — Class Level Q (Military)',
      governingBody: 'DLA Land and Maritime (QML / SMD)',
      rigorRank: 4,
      qualificationModel: 'QML-Q (Hi-Rel Military / Airborne / Ground) with SMD (5962-xxxxx) control.',
      screeningFlow: 'MIL-STD-883 TM 5004 Class B: Internal Visual (TM 2010 Cond B) + Stabilization Bake + Temp Cycle + Constant Accel + 160h Burn-In (PDA ≤5%) + Fine/Gross Leak. (No PIND, no 2-axis X-Ray, no SEM).',
      lifeTestAndFailureRate: 'TM 5005 Groups A/B/C/D: 1,000h @ 125°C HTOL periodic qualification.',
      radiationAndELDRS: 'Optional RHA unless specified on SMD; typically non-RHA for airborne/ground.',
      terminationAndFinish: 'SnPb (≥3% Pb) or Au on hermetic ceramic/metal packages; pure Sn prohibited.',
      dpaAndOutgassing: 'Hermetic package; TM 1018 RGA ≤5,000 ppmv; DPA optional per SOW.',
      technologyLimits: 'Hermetic ceramic packages (-55°C to +125°C).',
      deratingBaseline: 'Hi-Rel Military: TJ ≤115°C–125°C; not compliant for NASA EEE-INST-002 Level 1 spaceflight without upscreening.',
      keyGapsAndRisks: 'Lacks 100% PIND (loose conductive particles), 2-axis X-Ray, 240h burn-in, and mandatory RHA/ELDRS required for QML-V.',
      testMethods: ['MIL-STD-883 TM 5004', 'MIL-STD-883 TM 5005', 'MIL-STD-883 TM 1014', 'MIL-STD-883 TM 1010'],
      equivalents: [
        { id: 'MIL-PRF-38535 (QML-V)', relation: 'higher-rigor' },
        { id: 'MIL-PRF-38534 (Class K)', relation: 'sibling-hybrid' },
        { id: 'AEC-Q100', relation: 'commercial-counterpart' }
      ],
      appNotes: ['SLYT532J', 'Renesas AN9867', 'SPRABY3']
    },
    {
      id: 'MIL-PRF-38534 (Class K)',
      ecosystem: 'DoD / DLA (Space Hybrids)',
      domain: 'Active ICs & Microcircuits',
      title: 'Hybrid Microcircuits, General Specification for — Class K (Spaceflight DC-DC Converters & Modules)',
      governingBody: 'DLA Land and Maritime (QML / SMD)',
      rigorRank: 5,
      qualificationModel: 'QML-K Hybrid & Multichip Module (MCM) Space Qualification (used for rad-hard DC-DC converters & POLs).',
      screeningFlow: 'Element Evaluation (die/passive) + 100% Non-Destruct Bond Pull + Pre-Cap Visual + Temp Cycle + Constant Accel + PIND + 320h Burn-In (PDA ≤2%) + 2-Axis X-Ray + Fine/Gross Leak.',
      lifeTestAndFailureRate: '1,000h Life Test + Element Lot Qualification + RHA (TID/SEE) on active elements.',
      radiationAndELDRS: 'RHA levels P–H + SEE (SEB/SEGR/SET) characterization for hybrid power modules.',
      terminationAndFinish: 'Au or SnPb leads/pins on hermetic metal/ceramic package; zero pure Sn.',
      dpaAndOutgassing: 'Hermetic metal/ceramic package; TM 1018 RGA + Element DPA + MIL-STD-1580.',
      technologyLimits: 'Multi-element hybrid assembly (ICs, MOSFETs, magnetics, MLCCs inside one hermetic case).',
      deratingBaseline: 'Internal elements derated per EEE-INST-002 / MIL-PRF-38534 Appendix; external baseplate/case ≤85°C–105°C.',
      keyGapsAndRisks: 'Longer burn-in (320h) & element evaluation than monolithic QML-V; Class H (military) omits PIND & X-Ray.',
      testMethods: ['MIL-STD-883 TM 5004', 'MIL-STD-883 TM 2020', 'MIL-STD-883 TM 1014', 'MIL-STD-883 TM 1018'],
      equivalents: [
        { id: 'MIL-PRF-38535 (QML-V)', relation: 'sibling-monolithic' },
        { id: 'ECSS-Q-ST-60C', relation: 'eu-counterpart' }
      ],
      appNotes: ['ST AN5666', 'IR AN-999', 'ADI AN-0971']
    },
    {
      id: 'ECSS-Q-ST-60C',
      ecosystem: 'ESA / ECSS',
      domain: 'Active ICs & Microcircuits',
      title: 'Space Product Assurance — Electrical, Electronic and Electromechanical (EEE) Components',
      governingBody: 'European Cooperation for Space Standardization (ECSS)',
      rigorRank: 5,
      qualificationModel: 'ESA/ECSS 3-Class System (Class 1 = High-Rel/QML-V/ESCC, Class 2 = Medium, Class 3 = COTS/PEM upscreening).',
      screeningFlow: 'Class 1 aligns with ESCC/QML-V (100% burn-in, PIND, X-ray, hermeticity, LAT); Class 3 defines formal COTS/PEM evaluation.',
      lifeTestAndFailureRate: 'ESCC Lot Acceptance Testing (LAT1/LAT2/LAT3) + Periodic 2,000h endurance.',
      radiationAndELDRS: 'ECSS-E-ST-10-12C & ESCC 22900 TID/ELDRS/SEE (proton + heavy ion) verification.',
      terminationAndFinish: 'Pure tin (>97% Sn) strictly prohibited; SnPb or Au/NiPdAu required.',
      dpaAndOutgassing: 'ECSS-Q-ST-70-02 outgassing (TML ≤1.0%, CVCM ≤0.1%, RML ≤1.0%) + mandatory lot DPA.',
      technologyLimits: 'Covers both hermetic ESCC/QML and controlled Class 3 PEMs for LEO.',
      deratingBaseline: 'ECSS-Q-ST-30-11C Component Derating (parallels NASA EEE-INST-002).',
      keyGapsAndRisks: 'Umbrella assurance standard rather than a single part spec; maps closely to NASA EEE-INST-002.',
      testMethods: ['ESCC 22900', 'ECSS-Q-ST-70-02', 'MIL-STD-883 TM 1019'],
      equivalents: [
        { id: 'MIL-PRF-38535 (QML-V)', relation: 'equivalent' },
        { id: 'MIL-PRF-38534 (Class K)', relation: 'equivalent' },
        { id: 'AEC-Q100', relation: 'commercial-counterpart' }
      ],
      appNotes: ['ST AN5666', 'ST AN2984', 'SLYT532J']
    },
    {
      id: 'AEC-Q100',
      ecosystem: 'Automotive',
      domain: 'Active ICs & Microcircuits',
      title: 'Failure Mechanism Based Stress Test Qualification for Integrated Circuits',
      governingBody: 'Automotive Electronics Council (AEC)',
      rigorRank: 2,
      qualificationModel: 'Generic Stress-Test Qualification (Grades 0–3, -40°C to +150°C); no QML lot-by-lot QCI or DPA.',
      screeningFlow: 'Zero 100% burn-in, zero PIND, zero X-Ray, zero hermeticity (plastic PEM); PAT/SYL statistical screening only.',
      lifeTestAndFailureRate: 'Qualification sample: 1,000h HTOL @ 125°C (3 lots × 77 pcs) + HAST/THB + Temp Cycle.',
      radiationAndELDRS: 'None (unless specifically characterized as -SEP / Space EP by vendor).',
      terminationAndFinish: 'Matte Sn (100% Sn) or NiPdAu on plastic QFN/SOIC/BGA; matte Sn poses tin-whisker risk.',
      dpaAndOutgassing: 'No lot DPA; plastic mold compound not screened for ASTM E595 outgassing.',
      technologyLimits: 'Plastic-encapsulated microcircuits (PEMs); moisture-sensitive (MSL 1–3).',
      deratingBaseline: 'Automotive datasheet max (125°C–150°C TJ); requires NASA EEE-INST-002 / SBOA344 upscreening for LEO.',
      keyGapsAndRisks: 'CRITICAL GAPS FOR SPACE: Plastic PEM moisture/outgassing, matte Sn tin whiskers, no RHA/ELDRS/SEL, and no 100% burn-in.',
      testMethods: ['JESD22-A108', 'JESD22-A110', 'JESD22-A114', 'J-STD-020'],
      equivalents: [
        { id: 'MIL-PRF-38535 (QML-V)', relation: 'higher-rigor' },
        { id: 'MIL-PRF-38535 (QML-Q)', relation: 'higher-rigor' },
        { id: 'ECSS-Q-ST-60C', relation: 'higher-rigor' }
      ],
      appNotes: ['SBOA344', 'SPRABY3', 'ST AN5612']
    },

    /* --- 4. Discretes & Power --- */
    {
      id: 'MIL-PRF-19500 (JANS)',
      ecosystem: 'DoD / DLA (Space)',
      domain: 'Discretes & Power',
      title: 'Semiconductor Devices, General Specification for — JANS (Space-Level Discretes)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Space-Level Discrete Qualification (diodes, BJTs, power MOSFETs, rad-hard GaN) with wafer-lot traceability.',
      screeningFlow: 'MIL-STD-750: 100% Wafer-Lot SEM + Pre-Cap Visual + Temp Cycle + Constant Accel + PIND + 240h HTRB/Burn-In (PDA ≤2%) + 2-Axis X-Ray + Fine/Gross Leak.',
      lifeTestAndFailureRate: 'Groups B/C/D/E: 1,000h–2,000h HTRB/Operating Life + Surge/Avalanche + RHA per wafer.',
      radiationAndELDRS: 'Wafer-by-wafer TID (TM 1019 Cond A) + ELDRS (TM 1019 Cond D) + SEE (SEB/SEGR SOA curves for power MOSFETs).',
      terminationAndFinish: 'SnPb (≥3% Pb) or Au; pure matte Sn prohibited.',
      dpaAndOutgassing: 'Hermetic metal/ceramic packages (TO-254, TO-257, SMD-0.2e, SMD-0.5e, UB, MELF); mandatory MIL-STD-1580 DPA.',
      technologyLimits: 'Hermetic discrete packages; CTE mismatch on large SMD-0.5 requires strain relief or SMD-0.5e.',
      deratingBaseline: 'EEE-INST-002 Level 1: 75% VDS/VCE, 75% ID, TJ ≤105°C–110°C, and SEB/SEGR VDS derating.',
      keyGapsAndRisks: 'Highest discrete reliability; note that even JANS MOSFETs require SEB/SEGR derating in heavy-ion environments.',
      testMethods: ['MIL-STD-750 TM 1019', 'MIL-STD-750 TM 1038', 'MIL-STD-750 TM 2052', 'MIL-STD-750 TM 1071', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-19500 (JANTXV)', relation: 'lower-rigor' },
        { id: 'AEC-Q101', relation: 'commercial-counterpart' }
      ],
      appNotes: ['IR AN-999', 'Infineon AN010144', 'Infineon AN224438', 'Infineon SMD-0.5e', 'Infineon Si vs GaN HiRel']
    },
    {
      id: 'MIL-PRF-19500 (JANTXV)',
      ecosystem: 'DoD / DLA (Military)',
      domain: 'Discretes & Power',
      title: 'Semiconductor Devices, General Specification for — JANTXV (Tactical / Airborne Discretes)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 4,
      qualificationModel: 'QPL Tactical / Airborne Discrete Qualification (adds 100% Pre-Cap Visual over JANTX).',
      screeningFlow: 'MIL-STD-750: 100% Pre-Cap Visual + Temp Cycle + Constant Accel + 160h HTRB/Burn-In (PDA ≤5%) + Fine/Gross Leak. (No PIND, no 2-axis X-Ray, no SEM).',
      lifeTestAndFailureRate: 'Groups B/C: 1,000h HTRB/Operating Life periodic qualification.',
      radiationAndELDRS: 'None unless RHA-designated slash sheet.',
      terminationAndFinish: 'SnPb (≥3% Pb) or Au; pure matte Sn prohibited.',
      dpaAndOutgassing: 'Hermetic metal/ceramic/glass packages; DPA not mandatory unless invoked by SOW.',
      technologyLimits: 'Hermetic discrete packages (-65°C/+175°C TJ).',
      deratingBaseline: 'Hi-Rel Military: 80% VDS, 80% ID, TJ ≤125°C; requires upscreening for NASA EEE-INST-002 Level 1.',
      keyGapsAndRisks: 'Omits PIND, X-Ray, 240h burn-in, and wafer-level RHA/SEM compared to JANS.',
      testMethods: ['MIL-STD-750 TM 1038', 'MIL-STD-750 TM 1071', 'MIL-STD-750 TM 1051'],
      equivalents: [
        { id: 'MIL-PRF-19500 (JANS)', relation: 'higher-rigor' },
        { id: 'AEC-Q101', relation: 'commercial-counterpart' }
      ],
      appNotes: ['Infineon SOA', 'Infineon Gate Drive', 'ST DM00241971']
    },
    {
      id: 'AEC-Q101',
      ecosystem: 'Automotive',
      domain: 'Discretes & Power',
      title: 'Failure Mechanism Based Stress Test Qualification for Discrete Semiconductors',
      governingBody: 'Automotive Electronics Council (AEC)',
      rigorRank: 2,
      qualificationModel: 'Automotive Stress-Test Qualification (plastic DPAK, SO8FL, SOT-23); no QPL lot-by-lot screening.',
      screeningFlow: 'No 100% HTRB burn-in, no PIND, no X-Ray, no hermeticity.',
      lifeTestAndFailureRate: 'Qualification sample: 1,000h HTRB/HTGB + H3TRB (85°C/85%RH biased) + Power Temp Cycle (IOL).',
      radiationAndELDRS: 'None.',
      terminationAndFinish: '100% Matte Sn standard (tin-whisker risk without hot-solder dip).',
      dpaAndOutgassing: 'No lot DPA; plastic epoxy not screened for ASTM E595 outgassing.',
      technologyLimits: 'Plastic-packaged power MOSFETs/diodes; susceptible to moisture & H3TRB corrosion if unsealed.',
      deratingBaseline: 'Automotive 150°C–175°C TJmax; requires derating + whisker mitigation for military/space.',
      keyGapsAndRisks: 'CRITICAL GAPS FOR SPACE/MIL: Plastic package, matte Sn whiskers, no 100% HTRB burn-in, and no RHA/SEB/SEGR.',
      testMethods: ['JESD22-A108', 'JESD22-A101', 'AEC-Q101'],
      equivalents: [
        { id: 'MIL-PRF-19500 (JANS)', relation: 'higher-rigor' },
        { id: 'MIL-PRF-19500 (JANTXV)', relation: 'higher-rigor' }
      ],
      appNotes: ['Infineon SOA', 'onsemi AND90004', 'ST DM00241971', 'SBOA344']
    },

    /* --- 5. PCBs & Assembly --- */
    {
      id: 'MIL-PRF-31032',
      ecosystem: 'DoD / DLA',
      domain: 'PCB Fabrication & Assembly',
      title: 'Printed Circuit Board / Printed Wiring Board, General Specification for',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QML-31032 Certified PCB Manufacturer Program (SPC + Technical Review Board + Lot Conformance).',
      screeningFlow: '100% Electrical Continuity/Isolation + Thermal Stress (288°C solder float) + Microsectioning per lot/panel.',
      lifeTestAndFailureRate: 'Interconnect Stress Testing (IST) / Thermal Shock (-65/+125°C) + Moisture & Insulation Resistance.',
      radiationAndELDRS: 'N/A (base laminate/copper); supports high-Tg polyimide & PTFE RF laminates.',
      terminationAndFinish: 'SnPb HASL, ENIG, ENEPIG, or hard Au; pure Sn finishes prohibited.',
      dpaAndOutgassing: 'Mandatory coupon microsectioning per panel; NASA/space boards add 300-cycle thermal shock & ASTM E595.',
      technologyLimits: 'Covers rigid, flex, rigid-flex, and high-frequency RF boards under QML oversight.',
      deratingBaseline: 'IPC-2152 / IPC-2221B trace current & spacing + space vacuum thermal derating.',
      keyGapsAndRisks: 'QML certification ensures continuous SPC audit, whereas IPC-6012ES alone relies on buyer-supplier lot inspection.',
      testMethods: ['IPC-TM-650', 'MIL-STD-202 TM 107'],
      equivalents: [
        { id: 'IPC-6012ES (Class 3/A)', relation: 'equivalent' },
        { id: 'J-STD-001ES', relation: 'companion-assembly' }
      ],
      appNotes: ['SNVA183C', 'SPRAAR7', 'SZZA009']
    },
    {
      id: 'IPC-6012ES (Class 3/A)',
      ecosystem: 'IPC / Space',
      domain: 'PCB Fabrication & Assembly',
      title: 'Space and Military Avionics Applications Addendum to IPC-6012 (Qualification & Performance for Rigid Printed Boards)',
      governingBody: 'IPC',
      rigorRank: 5,
      qualificationModel: 'Lot-by-Lot Coupon & Microsection Acceptance (Class 3 + Space Addendum ES).',
      screeningFlow: '100% Netlist Electrical Test + Thermal Stress + Group A/B Microsections (copper wrap ≥25 µm, no etchback cracks, tighter annular ring).',
      lifeTestAndFailureRate: 'Thermal Shock / IST cycling + Outgassing & Cleanliness (ROSE / Ion Chromatography).',
      radiationAndELDRS: 'N/A (PCB laminate).',
      terminationAndFinish: 'SnPb, ENIG (strict Au thickness & Ni-P corrosion/black-pad limits), ENEPIG; pure Sn prohibited.',
      dpaAndOutgassing: 'Mandatory A/B microsectioning + ASTM E595 outgassing compliance for space laminates/solder mask.',
      technologyLimits: 'Requires thicker plated-through-hole copper (25 µm min avg) and stricter dielectric spacing/resin-recession than Class 3.',
      deratingBaseline: 'IPC-2152 vacuum derating + IPC-2221B high-voltage clearance.',
      keyGapsAndRisks: 'Must be invoked ON TOP of IPC-6012 Class 3; standard Class 3 alone permits thinner PTH copper & looser microvia rules.',
      testMethods: ['IPC-TM-650', 'ASTM E595'],
      equivalents: [
        { id: 'MIL-PRF-31032', relation: 'equivalent' },
        { id: 'J-STD-001ES', relation: 'companion-assembly' }
      ],
      appNotes: ['SNVA183C', 'SPRAAR7', 'SLYP173']
    },
    {
      id: 'J-STD-001ES',
      ecosystem: 'IPC / Space',
      domain: 'PCB Fabrication & Assembly',
      title: 'Space and Military Avionics Applications Addendum to J-STD-001 (Requirements for Soldered Electrical and Electronic Assemblies)',
      governingBody: 'IPC',
      rigorRank: 5,
      qualificationModel: 'Process & Workmanship Certification (Assembly + Cleanliness + Tin-Whisker Control).',
      screeningFlow: '100% Post-Solder Visual + X-Ray (BGA/QFN voiding ≤25%) + Ionic Cleanliness (IC / ROSE) + Gold Removal (≥95% Au stripped on leads).',
      lifeTestAndFailureRate: 'Process qualification for reflow/wave/hand soldering & conformal coating.',
      radiationAndELDRS: 'N/A (assembly process).',
      terminationAndFinish: 'SnPb (Sn63/Pb37) baseline; Pb-free SAC305 restricted; pure Sn prohibited; mandatory Au tinning to prevent gold embrittlement.',
      dpaAndOutgassing: 'Conformal coat & staking adhesives must meet ASTM E595 (TML ≤1.0%, CVCM ≤0.1%).',
      technologyLimits: 'Prohibits Pb-free / pure-Sn unless covered by formal GEIA-STD-0005-1B mitigation plan.',
      deratingBaseline: 'Governs assembly workmanship, lead-forming stress relief, and BGA/QFN solder-joint reliability.',
      keyGapsAndRisks: 'Standard J-STD-001 Class 3 does NOT mandate gold-removal or space outgassing/whisker controls — J-STD-001ES is required.',
      testMethods: ['J-STD-002', 'J-STD-020', 'GEIA-STD-0005-1B', 'ASTM E595'],
      equivalents: [
        { id: 'IPC-6012ES (Class 3/A)', relation: 'companion-fab' },
        { id: 'MIL-PRF-31032', relation: 'companion-fab' }
      ],
      appNotes: ['SBOA344', 'Vishay 40135', 'Infineon SMD-0.5e']
    },

    /* --- 6. System Environmental & EMI/EMC --- */
    {
      id: 'MIL-STD-810H',
      ecosystem: 'DoD / DLA',
      domain: 'Environmental & EMI/EMC',
      title: 'Environmental Engineering Considerations and Laboratory Tests (w/ Change 1)',
      governingBody: 'U.S. Department of Defense (DoD)',
      rigorRank: 5,
      qualificationModel: 'Tailored Platform-Specific Environmental Qualification (29 test methods, 500.6–528.1).',
      screeningFlow: 'Tailored to Life-Cycle Environmental Profile (LCEP): Low Pressure, High/Low Temp, Temp Shock, Solar, Rain, Humidity, Fungus, Salt Fog, Sand/Dust, Vibration, Pyroshock.',
      lifeTestAndFailureRate: 'Method 514.8 Random Vibration (composite wheeled/tracked/aircraft/missile PSDs) + Method 516.8 Shock + Method 520.5 Combined Temp/Hum/Vib.',
      radiationAndELDRS: 'Method 505.7 covers Solar Radiation (actinic/thermal), not ionizing space radiation.',
      terminationAndFinish: 'Method 509.7 Salt Fog tests corrosion resistance of finishes (Cd, Ni, chromate, stainless).',
      dpaAndOutgassing: 'No vacuum outgassing method (use ASTM E595 / NASA-STD-6016 for space).',
      technologyLimits: 'Ground, naval, and airborne military platforms (not launch/orbital thermal-vac; use MIL-STD-1540 / SMC-S-016 for space).',
      deratingBaseline: 'Requires tailoring to actual platform PSD/temperature rather than blind "default" severity.',
      keyGapsAndRisks: 'Tailoring-driven standard — citing "MIL-STD-810H" without specifying exact Methods, Procedures, and Figures is ambiguous.',
      testMethods: ['MIL-STD-810H TM 514.8', 'MIL-STD-810H TM 516.8', 'MIL-STD-810H TM 503.7', 'MIL-STD-810H TM 507.6'],
      equivalents: [
        { id: 'RTCA DO-160G', relation: 'avionics-counterpart' },
        { id: 'ISO 16750', relation: 'commercial-counterpart' }
      ],
      appNotes: ['Glenair MIL-Aero Guide', 'TE D38999 White Paper']
    },
    {
      id: 'MIL-STD-461G',
      ecosystem: 'DoD / DLA',
      domain: 'Environmental & EMI/EMC',
      title: 'Requirements for the Control of Electromagnetic Interference Characteristics of Subsystems and Equipment',
      governingBody: 'U.S. Department of Defense (DoD)',
      rigorRank: 5,
      qualificationModel: 'Military Subsystem/Equipment EMI/EMC Qualification (19 CE, CS, RE, RS requirements).',
      screeningFlow: 'Conducted Emissions (CE101/CE102), Conducted Susceptibility (CS101/CS114/CS115/CS116/CS118 ESD), Radiated Emissions (RE101/RE102), Radiated Susceptibility (RS101/RS103 up to 200 V/m).',
      lifeTestAndFailureRate: 'Qualification test on representative flight/production hardware with 50 µH LISNs.',
      radiationAndELDRS: 'Covers EMP damped-sinusoid (CS116) & bulk-cable injection (CS114), not ionizing space radiation.',
      terminationAndFinish: 'Requires 360° EMI backshell shield termination (MIL-DTL-38999 Class F/W/K) and conductive chassis bonding.',
      dpaAndOutgassing: 'N/A (EMI/EMC).',
      technologyLimits: 'Uses 50 µH LISN (vs. 5 µH in DO-160G/CISPR 25) and stricter low-frequency RE102 limits on Navy/Air Force platforms.',
      deratingBaseline: '6 dB–20 dB safety margin for flight-critical systems.',
      keyGapsAndRisks: 'Passing FCC/CISPR commercial EMC does NOT guarantee passing MIL-STD-461G RE102 (10 kHz–18 GHz) or RS103 (up to 200 V/m).',
      testMethods: ['MIL-STD-461G CE102', 'MIL-STD-461G RE102', 'MIL-STD-461G CS114', 'MIL-STD-461G RS103'],
      equivalents: [
        { id: 'RTCA DO-160G', relation: 'avionics-counterpart' },
        { id: 'ISO 16750', relation: 'commercial-counterpart' }
      ],
      appNotes: ['ADI AN-0971', 'ADI AN-1109', 'ADI MT-095', 'SZZA009', 'NXP AN2321']
    },
    {
      id: 'RTCA DO-160G',
      ecosystem: 'Avionics',
      domain: 'Environmental & EMI/EMC',
      title: 'Environmental Conditions and Test Procedures for Airborne Equipment',
      governingBody: 'RTCA / EUROCAE (ED-14G)',
      rigorRank: 5,
      qualificationModel: 'Civil & Dual-Use Airborne Avionics Qualification (Sections 4–26, FAA/EASA TSO & DAL A–E).',
      screeningFlow: 'Temp/Altitude (Sec 4), Temp Variation (Sec 5), Humidity (Sec 6), Shock/Crash Safety (Sec 7), Vibration (Sec 8), Power Input (Sec 16), Voltage Spike (Sec 17), RF Susceptibility/HIRF (Sec 20), RF Emissions (Sec 21), Lightning (Sec 22), ESD (Sec 25).',
      lifeTestAndFailureRate: 'Category-lettered severity levels per aircraft zone (pressurized, unpressurized, engine, rotorcraft).',
      radiationAndELDRS: 'Atmospheric neutron SEE (Single Event Effects) addressed separately via IEC 62396 / DO-254.',
      terminationAndFinish: 'Section 14 Salt Fog & Section 12 Sand/Dust test connector/enclosure finishes.',
      dpaAndOutgassing: 'Section 26 Fire/Flammability; outgassing generally not required for atmospheric avionics.',
      technologyLimits: 'Uses 5 µH LISN (Sec 16/21) and specific HIRF (Sec 20) & Indirect Lightning (Sec 22) waveforms.',
      deratingBaseline: 'Requires design margin for Sec 16 abnormal 28 VDC / 115 VAC 400 Hz power & Sec 22 lightning pins/bundles.',
      keyGapsAndRisks: 'DO-160G Sec 21/20 limits & 5 µH LISN differ from MIL-STD-461G (50 µH LISN); dual-use LRUs often require delta-testing.',
      testMethods: ['DO-160G Sec 16', 'DO-160G Sec 20', 'DO-160G Sec 21', 'DO-160G Sec 22'],
      equivalents: [
        { id: 'MIL-STD-810H', relation: 'military-counterpart' },
        { id: 'MIL-STD-461G', relation: 'military-counterpart' },
        { id: 'ISO 16750', relation: 'commercial-counterpart' }
      ],
      appNotes: ['Vishay 88490', 'ADI MT-095', 'SPRAAR7']
    },
    {
      id: 'ISO 16750',
      ecosystem: 'Automotive',
      domain: 'Environmental & EMI/EMC',
      title: 'Road Vehicles — Environmental Conditions and Testing for Electrical and Electronic Equipment',
      governingBody: 'International Organization for Standardization (ISO)',
      rigorRank: 3,
      qualificationModel: 'Automotive ECU System Qualification (Parts 1–5: Electrical, Mechanical, Climatic, Chemical Loads).',
      screeningFlow: '12V/24V Load Dump & Jump-Start (Part 2), Random Vibration & Mechanical Shock (Part 3), Temp Cycling & Salt Spray (Part 4), Chemical Resistance (Part 5).',
      lifeTestAndFailureRate: 'Qualification testing on ECU assemblies; paired with ISO 7637-2 / ISO 11452 for transient & EMC.',
      radiationAndELDRS: 'None.',
      terminationAndFinish: 'IP6K9K / Salt mist / chemical fluid resistance.',
      dpaAndOutgassing: 'No space outgassing or MIL-STD-1580 DPA.',
      technologyLimits: '12V/24V/48V automotive electrical bus (vs. 28 VDC MIL-STD-704F/1275F or 115 VAC 400 Hz avionics).',
      deratingBaseline: 'Automotive OEM 15-year mission profile.',
      keyGapsAndRisks: 'Lacks high-altitude/vacuum (DO-160G Sec 4), HIRF 200 V/m (461G RS103), and MIL-STD-810H pyroshock/gunfire.',
      testMethods: ['ISO 16750-2', 'ISO 16750-3', 'ISO 7637-2', 'ISO 10605'],
      equivalents: [
        { id: 'MIL-STD-810H', relation: 'higher-rigor' },
        { id: 'RTCA DO-160G', relation: 'higher-rigor' },
        { id: 'MIL-STD-461G', relation: 'higher-rigor' }
      ],
      appNotes: ['Vishay 88490', 'SLYT492', 'ST AN5612']
    },

    /* --- 7. Resistors & Networks --- */
    {
      id: 'MIL-PRF-55342',
      ecosystem: 'DoD / DLA (Space / ER)',
      domain: 'Resistors & Networks',
      title: 'Resistors, Fixed, Film, Chip, Established Reliability, Nonestablished Reliability, Space Level T',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Established Reliability (M/P/R/S/U/V) + Space Level T (100% lot screening, zero deletion, MIL-STD-790).',
      screeningFlow: 'Level T: 100% Thermal Shock (5 cycles -65/+150°C) + Short-Time Overload (2.5×RCWV) + Power Conditioning (100h @ 70°C) + DC Resistance + 100% Visual (20–30×) + PDA ≤2%.',
      lifeTestAndFailureRate: 'Group B/C: 2,000h–10,000h @ 70°C rated power + Moisture Resistance + Low-Temp Operation.',
      radiationAndELDRS: 'Thin-film/bulk-metal foil & thick-film passives; inherently TID-immune (>1 Mrad).',
      terminationAndFinish: 'Finish B (SnPb over Ni), Finish U (SnPb solder-coated), Finish W (Au over Ni for epoxy/wirebond); pure matte Sn prohibited.',
      dpaAndOutgassing: 'Level T invokes MIL-STD-1580 DPA (cross-section termination adherence & film integrity); zero organic body outgassing.',
      technologyLimits: 'Thin-film (TaN/NiCr: ±25/±50 ppm/°C, low noise) vs. Thick-film (RuO2: higher VCR/pulse); watch TaN moisture sensitivity if unpassivated.',
      deratingBaseline: 'EEE-INST-002 Level 1: 50%–60% rated power, ≤80% max working voltage (RCWV), 110°C max.',
      keyGapsAndRisks: 'Finish B (solderable) vs. Finish W (gold — causes gold embrittlement if soldered directly without SnPb pre-tinning!).',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-202 TM 303', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-55182', relation: 'sibling-hermetic' },
        { id: 'AEC-Q200', relation: 'commercial-counterpart' }
      ],
      appNotes: ['Vishay 53048', 'Vishay 50512', 'Vishay SG2090']
    },
    {
      id: 'MIL-PRF-55182',
      ecosystem: 'DoD / DLA (Space / ER)',
      domain: 'Resistors & Networks',
      title: 'Resistors, Fixed, Film, Nonestablished Reliability, Established Reliability, and Space Level (RNC / RNR / RNN)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Established Reliability Axial Hermetic / Molded Precision Film (RNR = hermetic glass-to-metal, RNC = conformal/molded).',
      screeningFlow: '100% Thermal Shock + Power Conditioning / Burn-In (100h) + Hermetic Seal (RNR) + DC Resistance + Visual.',
      lifeTestAndFailureRate: 'MIL-STD-690 2,000h–10,000h @ 70°C/125°C (M/P/R/S failure rate levels).',
      radiationAndELDRS: 'Metal-film passive; TID-immune (>1 Mrad).',
      terminationAndFinish: 'SnPb solder-coated axial leads (or weldable Ni/Au for RNR); zero pure Sn.',
      dpaAndOutgassing: 'RNR hermetic metal/glass seal = zero outgassing; RNC molded epoxy requires ASTM E595 check.',
      technologyLimits: 'Precision axial film (±25 to ±100 ppm/°C, 0.1%–1%); superior pulse & moisture immunity vs. unsealed chip resistors.',
      deratingBaseline: 'EEE-INST-002 Level 1: 50%–60% power, ≤80% max voltage.',
      keyGapsAndRisks: 'RNC (non-hermetic conformal) vs. RNR (true hermetic); RNR preferred for long-duration spaceflight.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-202 TM 112', 'MIL-STD-690'],
      equivalents: [
        { id: 'MIL-PRF-55342', relation: 'sibling-smd' },
        { id: 'AEC-Q200', relation: 'commercial-counterpart' }
      ],
      appNotes: ['Vishay 50060', 'Vishay SG2090']
    },

    /* --- 8. Magnetics & High-Voltage SMPS --- */
    {
      id: 'MIL-STD-981',
      ecosystem: 'DoD / NASA (Space)',
      domain: 'Magnetics & Power',
      title: 'Design, Manufacturing and Quality Standards for Custom Electromagnetic Devices for Space Applications',
      governingBody: 'NASA / Aerospace Corp / Space Systems Command',
      rigorRank: 5,
      qualificationModel: 'Custom Spaceflight Magnetics Qualification (Class S = Mission Critical, Class B = Standard Space) with SLDC (Single Lot Date Code).',
      screeningFlow: 'Class S: 100% Pre-Encapsulation Visual + Thermal Shock (25 cycles -55/+125°C) + Burn-In (168h) + 2-Axis X-Ray (App. B) + DWV/Corona/IR + Inductance/DCR/Turns Ratio.',
      lifeTestAndFailureRate: 'Group A/B Lot Qualification (SLDC): 1,000h Life Test + Vibration + Mechanical Shock + Moisture Resistance + DPA Cross-Section.',
      radiationAndELDRS: 'Passive copper windings & ferrite/powdered-iron/tape cores; TID-immune (verify polymer bobbin/varnish radiation stability).',
      terminationAndFinish: 'SnPb tinned leads/terminals (≥3% Pb) or Au; pure Sn prohibited; mandatory gold-removal on leads; Type R flux only.',
      dpaAndOutgassing: '100% ASTM E595 (TML ≤ 1.0%, CVCM ≤ 0.10%) for all bobbins, potting epoxies, tapes, and varnishes + mandatory DPA/cross-section.',
      technologyLimits: 'Min AWG 40 wire (Class S) / AWG 44 (Class B), zero internal splices, compliant ferrite buffer coat, and void-free VPI potting.',
      deratingBaseline: 'EEE-INST-002 / MIL-STD-981: Class S max hot-spot temp derated ≥25°C below insulation class in vacuum (no convection); ≤70% DWV margin.',
      keyGapsAndRisks: 'Custom build-to-print standard; MIL-PRF-27 catalog magnetics fail Class S due to <AWG 40 wire, non-E595 potting, RMA flux, 5-cycle shock, no burn-in, and no 2-axis X-ray.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 301', 'MIL-STD-202 TM 302', 'ASTM E595'],
      equivalents: [
        { id: 'MIL-PRF-27', relation: 'lower-rigor' }
      ],
      appNotes: ['TDK Ferrites AN', 'TDK Ferrite Processing', 'Vishay SG2090']
    },
    {
      id: 'MIL-PRF-27',
      ecosystem: 'DoD / DLA (Military)',
      domain: 'Magnetics & Power',
      title: 'Transformers and Inductors (Audio, Power, and High-Power Pulse), General Specification for',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 4,
      qualificationModel: 'QPL Military Magnetics Qualification (Grades 4/5/6, Classes R/S/T/U/V; Level M / C / T).',
      screeningFlow: '100% DWV + IR + DCR + Turns Ratio + Inductance; Level T adds 100% 25-cycle Thermal Shock (TM 107), 96h Burn-In, and 100% App. B X-Ray.',
      lifeTestAndFailureRate: 'Group B/C periodic life test (1,000h–2,000h) + Vibration + Moisture.',
      radiationAndELDRS: 'Not specified (passive magnetics).',
      terminationAndFinish: 'SnPb solder-dipped terminals; pure Sn prohibited.',
      dpaAndOutgassing: 'Grade 4 hermetic metal-cased; Grade 5 encapsulated epoxy requires ASTM E595 verification for space.',
      technologyLimits: 'Standardized QPL military transformers/inductors (-55°C to +130°C/+170°C depending on Class).',
      deratingBaseline: 'Hi-Rel Military: 70–80% rated current/voltage; requires upscreening (25-cyc shock, X-ray, E595) for MIL-STD-981 Class S.',
      keyGapsAndRisks: 'Even MIL-PRF-27 Level T (which already has 100% App. B X-ray, 25-cycle shock, and 96h burn-in) fails MIL-STD-981 Class S due to lack of ASTM E595 outgassing, <AWG 40 wire, RMA flux, internal splices, no-load burn-in, and more lenient X-ray void/FOD criteria.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 301', 'MIL-STD-202 TM 112'],
      equivalents: [
        { id: 'MIL-STD-981', relation: 'higher-rigor' }
      ],
      appNotes: ['TDK Ferrites AN', 'TDK Ferrite Processing']
    },
    {
      id: 'MIL-PRF-49470',
      ecosystem: 'DoD / DLA (Space / SMPS)',
      domain: 'Ceramic Capacitors (MLCC)',
      title: 'Capacitors, Fixed, Ceramic Dielectric, Switch Mode Power Supply (SMPS), Stacked, High Reliability',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Stacked SMPS Ceramic Capacitors (Level B = Standard Hi-Rel, Level T = Space; PS01/PS02 leaded/leadless).',
      screeningFlow: 'Level T: 100% C-SAM / Ultrasonic + Thermal Shock + Voltage Conditioning (168h @ 125°C) + DWV/IR + ESR/Ripple + PDA ≤3%.',
      lifeTestAndFailureRate: '2,000h @ 125°C Life Test + Humidity + Lead-Frame Thermal Fatigue.',
      radiationAndELDRS: 'Passive ceramic (BR/BX/BQ); TID-immune.',
      terminationAndFinish: 'SnPb J-lead/L-lead/DIP leadframe (relieves PCB CTE flex stress); pure Sn prohibited.',
      dpaAndOutgassing: 'Mandatory MIL-STD-1580 DPA for Level T; checks stack solder/braze integrity.',
      technologyLimits: 'Stacked PME ceramic chips on compliant metal leadframes for high ripple current (10–40 Arms) & low ESL.',
      deratingBaseline: 'EEE-INST-002 Level 1: 50% VR + ripple-current self-heating ≤10–15°C rise.',
      keyGapsAndRisks: 'Leadless/un-leaded large MLCCs crack under thermal cycling; 49470 compliant leads solve CTE cracking in SMPS outputs.',
      testMethods: ['MIL-STD-202 TM 107', 'MIL-STD-202 TM 108', 'MIL-STD-202 TM 302', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-123', relation: 'sibling-pme' },
        { id: 'MIL-PRF-32535', relation: 'sibling-bme' }
      ],
      appNotes: ['SLTA055', 'SLYT639', 'Vishay SG2090']
    },

    /* --- 9. Connectors & Oscillators --- */
    {
      id: 'MIL-DTL-38999',
      ecosystem: 'DoD / DLA (Mil-Aero)',
      domain: 'Connectors & Oscillators',
      title: 'Connectors, Electrical, Circular, Miniature, High Density, Quick Disconnect (Series I, II, III, IV)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Circular Harsh-Environment Connector (Series III Tri-Start threaded + AS39029 crimp contacts).',
      screeningFlow: 'Group A/B/C QCI: 100% Visual/Dimensional + DWV/IR + Hermetic Leak (Class H/Y/N) + Salt Spray (500–1000h) + EMI Shielding.',
      lifeTestAndFailureRate: '500 mating cycles + Sine/Random Vibration (60g Series III) + High-Impact Shock + Thermal Shock (-65/+200°C Class K/F).',
      radiationAndELDRS: 'Silicone/fluorosilicone grommets & glass/epoxy inserts; verify NASA/ESA outgassing & TID on elastomers.',
      terminationAndFinish: 'Class W (Olive-Drab Cd — PROHIBITED IN SPACE), Class F/G (Electroless Ni — Space OK), Class K/S/N (Stainless Steel), Class Z (Zn-Ni).',
      dpaAndOutgassing: 'Space use requires non-Cd finish (G/F/K/N), outgassing bakeout (ASTM E595), and hermeticity where pressurized.',
      technologyLimits: 'Series III scoop-proof shells (09–25), up to 128 contacts (#22D to #8 Twinax/Quadrax); 40–65 dB EMI shielding to 10 GHz.',
      deratingBaseline: 'Service Rating M/I/II DWV derating at altitude (Paschen curve) + contact current bundle derating (AS50881).',
      keyGapsAndRisks: 'CRITICAL SPACE TRAP: Finish W (Cadmium) sublimates in vacuum & violates REACH/NASA; always specify Finish G/F/K or space mod.',
      testMethods: ['EIA-364', 'MIL-STD-202 TM 301', 'ASTM E595'],
      equivalents: [
        { id: 'MIL-DTL-83513', relation: 'sibling-microd' }
      ],
      appNotes: ['Glenair MIL-Aero Guide', 'TE D38999 White Paper']
    },
    {
      id: 'MIL-DTL-83513',
      ecosystem: 'DoD / DLA (Space / Avionics)',
      domain: 'Connectors & Oscillators',
      title: 'Connectors, Electrical, Rectangular, Microminiature, Polarized Shell (Micro-D, 0.050" Pitch)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Microminiature Rectangular Twist-Pin Connector (9–100 contacts; Space Mod 429 / NASA-approved).',
      screeningFlow: '100% DWV + IR + Contact Resistance + Visual; Space Mod 429 adds 100% thermal vacuum bakeout & lot traceability.',
      lifeTestAndFailureRate: '500 mating cycles + Sinusoidal Vibration (20g) + Shock (50g) + Salt Spray.',
      radiationAndELDRS: 'Diallyl phthalate / LCP / PPS insulator; TID-resistant for spaceflight.',
      terminationAndFinish: 'Finish C (Cd — NO SPACE), Finish N (Electroless Ni — Space Mod 429), Finish P (Passivated SS); Au-plated Twist-Pin contacts.',
      dpaAndOutgassing: 'Space Mod 429 mandates non-Cd shell, SnPb wire-termination (if pre-wired), and ASTM E595 outgassing compliance.',
      technologyLimits: '1.27 mm (0.050") pitch, 3 A max per #26/#24 contact; high vibration immunity via Twist-Pin spring contact.',
      deratingBaseline: 'Max 1.5–2.0 A continuous per contact in vacuum bundle; verify jackscrew torque & strain relief.',
      keyGapsAndRisks: 'Standard MIL-DTL-83513 allows Cd plating & un-baked potting; spaceflight requires Mod 429 (NASA GSFC S-311-P-627).',
      testMethods: ['EIA-364', 'ASTM E595'],
      equivalents: [
        { id: 'MIL-DTL-38999', relation: 'sibling-circular' }
      ],
      appNotes: ['Glenair MIL-Aero Guide']
    },
    {
      id: 'MIL-PRF-55310',
      ecosystem: 'DoD / DLA (Space / Military)',
      domain: 'Connectors & Oscillators',
      title: 'Oscillators, Crystal Controlled, General Specification for (Class B Military / Class S Space)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL / QML Hermetic Hybrid Crystal Oscillator (Class B = Tactical, Class S = Spaceflight).',
      screeningFlow: 'Class S: Swept Synthetic Quartz (radiation-hardened) + 100% Pre-Cap Visual + Non-Destruct Bond Pull + PIND + 240h Burn-In (PDA ≤2%) + 2-Axis X-Ray + Fine/Gross Leak + 30-day Aging.',
      lifeTestAndFailureRate: 'Group B/C: 1,000h–2,000h Aging & Life Test + Random Vibration + Shock.',
      radiationAndELDRS: 'Class S uses swept quartz to prevent frequency shift under TID; active IC die screened per MIL-PRF-38535 RHA.',
      terminationAndFinish: 'Au or SnPb (≥3% Pb) on hermetic ceramic LCC/FP or DIP; zero pure Sn.',
      dpaAndOutgassing: 'Hermetic seam-welded cavity; TM 1018 RGA + MIL-STD-1580 DPA.',
      technologyLimits: 'Hermetic quartz oscillator (CMOS/LVDS/PECL/Sine); watch phase noise & G-sensitivity under launch vibration.',
      deratingBaseline: 'EEE-INST-002 Level 1: TJ ≤105°C, 80% supply/load derating.',
      keyGapsAndRisks: 'Class B uses un-swept quartz (drifts under radiation) and omits PIND, X-Ray, and 240h burn-in required by Class S.',
      testMethods: ['MIL-STD-883 TM 5004', 'MIL-STD-883 TM 2020', 'MIL-STD-883 TM 1014', 'MIL-STD-883 TM 1019'],
      equivalents: [
        { id: 'MIL-PRF-38534 (Class K)', relation: 'sibling-hybrid' },
        { id: 'MIL-PRF-38535 (QML-V)', relation: 'sibling-ic' }
      ],
      appNotes: ['SNAA391', 'Microchip DOC1740']
    },

    /* --- 10. Relays & Switching --- */
    {
      id: 'MIL-PRF-39016',
      ecosystem: 'DoD / DLA (Space / Military)',
      domain: 'Connectors & Oscillators',
      title: 'Relays, Electromagnetic, Established Reliability, General Specification for (TO-5 / Half-Size Crystal Can)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Established Reliability Hermetic Electromechanical Relay (FR levels M/P/R/S/L; ≤10 A low-level to 2 A).',
      screeningFlow: '100% Run-In (10,000–100,000 cycles) + PIND (TM 2020) + 2-Axis X-Ray + Hermetic Seal (Fine/Gross Leak) + Low-Level Miss Testing + Contact Resistance + Coil/Operate/Release.',
      lifeTestAndFailureRate: 'MIL-STD-690 / Group B/C: 100,000-cycle Life Test + Random Vibration (30g) + Shock (75g–100g).',
      radiationAndELDRS: 'Electromechanical coil & gold-plated contacts; inherently TID/SEE-immune (verify coil driver electronics).',
      terminationAndFinish: 'Au or SnPb (≥3% Pb) radial pins on welded hermetic metal can; zero pure Sn.',
      dpaAndOutgassing: 'Hermetic welded metal can (zero outgassing); mandatory MIL-STD-1580 DPA for spaceflight.',
      technologyLimits: 'Miniature TO-5 / crystal-can relays; watch contact chatter under pyroshock & low-level dry-circuit (<10 mA) miss-testing.',
      deratingBaseline: 'EEE-INST-002 Level 1: 50%–75% contact current derating (inductive/capacitive loads derated harder); suppress coil back-EMF.',
      keyGapsAndRisks: 'Standard ER relays omit space-level 100% PIND, 2-axis X-ray, and 100% low-level miss-testing unless specified by slash sheet / SOW.',
      testMethods: ['MIL-STD-202 TM 204', 'MIL-STD-202 TM 213', 'MIL-STD-202 TM 112', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-83536', relation: 'sibling-high-current' },
        { id: 'MIL-PRF-19500 (JANS)', relation: 'solid-state-alt' }
      ],
      appNotes: ['Glenair MIL-Aero Guide']
    },
    {
      id: 'MIL-PRF-83536',
      ecosystem: 'DoD / DLA (Mil-Aero)',
      domain: 'Connectors & Oscillators',
      title: 'Relays, Electromagnetic, Established Reliability, General Specification for (25 A to 50 A Power Relays)',
      governingBody: 'DLA Land and Maritime',
      rigorRank: 5,
      qualificationModel: 'QPL Established Reliability High-Current Hermetic Relay (25 A–50 A, 28 VDC / 115 VAC 400 Hz).',
      screeningFlow: '100% Run-In + Hermetic Seal (Fine/Gross Leak) + DWV/IR + Contact Drop + Operate/Release + PIND/X-Ray (for spaceflight tailoring).',
      lifeTestAndFailureRate: '50,000–100,000 cycles at rated resistive/inductive/motor load + Vibration + High-G Shock + Rupture Test.',
      radiationAndELDRS: 'Electromechanical contacts/coil; TID/SEE-immune.',
      terminationAndFinish: 'SnPb solder-dipped pins or Ag/Au-plated heavy power terminals; hermetic steel/brass can.',
      dpaAndOutgassing: 'Hermetic metal can; remove/verify any external insulating boot for ASTM E595 outgassing.',
      technologyLimits: 'High-power main bus switching; 28 VDC arc quenching is far harder at high altitude/vacuum unless hermetically sealed.',
      deratingBaseline: 'EEE-INST-002 / Avionics: 50%–70% rated load; never hot-switch capacitive bus loads without precharge.',
      keyGapsAndRisks: 'Adding PIND & 2-axis X-Ray per MIL-STD-1580 is essential before flying 83536 relays on spacecraft power buses.',
      testMethods: ['MIL-STD-202 TM 204', 'MIL-STD-202 TM 213', 'MIL-STD-202 TM 112', 'MIL-STD-1580'],
      equivalents: [
        { id: 'MIL-PRF-39016', relation: 'sibling-low-current' }
      ],
      appNotes: ['Vishay 50060']
    },

    /* --- 11. Space PMP & Launch Qualification --- */
    {
      id: 'NASA EEE-INST-002',
      ecosystem: 'NASA',
      domain: 'Space PMP & Qualification',
      title: 'Instructions for EEE Parts Selection, Screening, Qualification, and Derating',
      governingBody: 'NASA Goddard Space Flight Center (GSFC)',
      rigorRank: 5,
      qualificationModel: '3-Tier Spaceflight Assurance Framework (Level 1 = Highest/Zero-Deletion, Level 2 = Moderate Risk, Level 3 = High Risk/COTS).',
      screeningFlow: 'Defines mandatory screening addenda (100% Burn-In, PIND, X-Ray, C-SAM, Hermeticity) and upscreening flows for PEMs across 16+ part families.',
      lifeTestAndFailureRate: 'Requires QML/QPL qualification or full PEM Qualification Testing (HTOL, HAST, Temp Cycle, DPA).',
      radiationAndELDRS: 'Mandates TID, ELDRS (TM 1019 Cond. D), and SEE (SEL/SEU/SET/SEB/SEGR) verification with RDM ≥2×.',
      terminationAndFinish: 'Strictly prohibits pure matte Sn (>97% Sn) and Cadmium/Zinc finishes; mandates SnPb or Au-removal.',
      dpaAndOutgassing: 'Mandatory MIL-STD-1580 DPA for Level 1/2 lots + ASTM E595 outgassing (TML ≤1.0%, CVCM ≤0.1%).',
      technologyLimits: 'Covers ICs, hybrids, discretes, MLCCs (PME & BME), tantalum (MnO2/wet), resistors, magnetics, relays, crystals, connectors.',
      deratingBaseline: 'Authoritative NASA derating tables (e.g., MLCC 50% VR, Tantalum 50% VR + 0.15 Ω/V, ICs TJ ≤105–110°C).',
      keyGapsAndRisks: 'Umbrella selection/derating instruction; must be paired with individual MIL-PRF/SMD/GSFC specs for procurement.',
      testMethods: ['MIL-STD-883 TM 5004', 'MIL-STD-883 TM 1019', 'MIL-STD-1580', 'ASTM E595'],
      equivalents: [
        { id: 'ECSS-Q-ST-60C', relation: 'eu-counterpart' },
        { id: 'MIL-STD-1547', relation: 'sibling-dod-space' },
        { id: 'MIL-PRF-38535 (QML-V)', relation: 'governed-ic' }
      ],
      appNotes: ['SLYT532J', 'SGZT006', 'SBOA344', 'IR AN-999']
    },
    {
      id: 'MIL-STD-1547',
      ecosystem: 'DoD / Space Force',
      domain: 'Space PMP & Qualification',
      title: 'Electronic Parts, Materials, and Processes for Space and Launch Vehicles',
      governingBody: 'U.S. Space Force / Aerospace Corp (SMC)',
      rigorRank: 5,
      qualificationModel: 'Strict Zero-Defect Space & Launch PMP Control (QML-V, JANS, MIL-PRF-123, MIL-STD-981, Level T passives).',
      screeningFlow: 'Mandates 100% Class S / JANS / Level T screening with zero unapproved waivers; full wafer-lot traceability.',
      lifeTestAndFailureRate: 'Requires established-reliability / space-grade life testing + SLDC (Single Lot Date Code) control.',
      radiationAndELDRS: 'Full RHA (TID/ELDRS/SEE) per mission orbit + mandatory latchup-free or current-limited protection.',
      terminationAndFinish: 'Prohibits pure tin, cadmium, zinc, mercury, and silicone contamination; requires SnPb / non-whisker finishes.',
      dpaAndOutgassing: 'Mandatory MIL-STD-1580 DPA on every flight lot + ASTM E595 outgassing + TM 1018 RGA.',
      technologyLimits: 'Historically excludes PEMs/COTS for Class A NSS payloads (or requires formal SMC-S-016 / TOR upscreening).',
      deratingBaseline: 'Strict MIL-STD-1547 / TOR derating (even tighter than EEE-INST-002 Level 2 on TJ and voltage stress).',
      keyGapsAndRisks: 'Stricter on PEM exclusion and wafer-lot homogeneity than NASA EEE-INST-002 Level 2/3 or NewSpace COTS.',
      testMethods: ['MIL-STD-883 TM 5004', 'MIL-STD-750 TM 1019', 'MIL-STD-1580', 'ASTM E595'],
      equivalents: [
        { id: 'NASA EEE-INST-002', relation: 'nasa-counterpart' },
        { id: 'ECSS-Q-ST-60C', relation: 'eu-counterpart' },
        { id: 'MIL-STD-1540 / SMC-S-016', relation: 'companion-env' }
      ],
      appNotes: ['SLYT532J', 'IR AN-999', 'ST AN5666']
    },
    {
      id: 'MIL-STD-1540 / SMC-S-016',
      ecosystem: 'DoD / Space Force',
      domain: 'Environmental & EMI/EMC',
      title: 'Test Requirements for Launch, Upper-Stage, and Space Vehicles',
      governingBody: 'U.S. Space Force / Aerospace Corp (SMC)',
      rigorRank: 5,
      qualificationModel: 'Spacecraft & Launch Vehicle Environmental Qualification, Protoflight, and Acceptance Test Standard.',
      screeningFlow: 'Unit/Box Acceptance: Random Vibration (launch PSD), Acoustic, Pyroshock, Thermal Vacuum (TVAC, 4–8 cycles), EMI/EMC.',
      lifeTestAndFailureRate: 'Qualification (+6 dB vib, +10°C TVAC margin) vs. Protoflight (+3 dB vib, +5°C margin) vs. Acceptance.',
      radiationAndELDRS: 'Covers spaceflight thermal-vacuum & launch dynamics; ionizing radiation addressed via MIL-STD-1547 / EEE-INST-002.',
      terminationAndFinish: 'TVAC & Acoustic/Pyroshock validate solder joints, conformal coat, and connector retention.',
      dpaAndOutgassing: 'Requires thermal-vacuum bakeout & witness-plate QCM outgassing verification.',
      technologyLimits: 'Spacecraft/launch vehicle box & subsystem level (replaces MIL-STD-810H for orbital/launch environments).',
      deratingBaseline: 'Requires ≥10°C thermal margin in TVAC survival/operational cycles.',
      keyGapsAndRisks: 'MIL-STD-810H does NOT cover orbital Thermal Vacuum (TVAC) or launch acoustic/pyroshock — SMC-S-016 / NASA GEVS is required.',
      testMethods: ['SMC-S-016 TVAC', 'MIL-STD-810H TM 514.8', 'MIL-STD-461G'],
      equivalents: [
        { id: 'MIL-STD-810H', relation: 'terrestrial-counterpart' },
        { id: 'MIL-STD-1547', relation: 'companion-pmp' }
      ],
      appNotes: ['Glenair MIL-Aero Guide', 'ST AN2984']
    },

    /* --- 12. Counterfeit, Safety & ESD --- */
    {
      id: 'SAE AS5553',
      ecosystem: 'Aerospace & Counterfeit',
      domain: 'Counterfeit, Safety & ESD',
      title: 'Counterfeit Electrical, Electronic, and Electromechanical (EEE) Parts; Avoidance, Detection, Mitigation, and Disposition',
      governingBody: 'SAE International',
      rigorRank: 5,
      qualificationModel: 'Organizational Counterfeit Control Plan (OCM/AD priority, DFARS 252.246-7007 compliance, GIDEP reporting).',
      screeningFlow: 'Mandates risk-based incoming inspection & test escalation (invoking SAE AS6171B when non-franchised/broker sources are used).',
      lifeTestAndFailureRate: 'Requires supplier traceability back to OCM/OEM, lot-code verification, and quarantine/scrap of suspect parts.',
      radiationAndELDRS: 'Prevents remarked commercial/used dies from entering RHA/QML flight builds.',
      terminationAndFinish: 'Requires XRF / solderability / finish verification to catch re-tinned or remark-blacktopped leads.',
      dpaAndOutgassing: 'Invokes decapsulation, X-Ray, and C-SAM via AS6171B for high-risk suspect lots.',
      technologyLimits: 'Process & supply-chain governance standard (applies to all EEE commodities).',
      deratingBaseline: 'Eliminates unverified/salvaged parts that invalidate derating & MTBF assumptions.',
      keyGapsAndRisks: 'AS5553 is the management/flow-down standard; AS6171B provides the actual physical/electrical test methods.',
      testMethods: ['SAE AS6171B', 'MIL-STD-1580', 'GIDEP'],
      equivalents: [
        { id: 'SAE AS6171B', relation: 'companion-test' },
        { id: 'NASA EEE-INST-002', relation: 'companion-pmp' }
      ],
      appNotes: ['SBOA344', 'IR AN-999']
    },
    {
      id: 'SAE AS6171B',
      ecosystem: 'Aerospace & Counterfeit',
      domain: 'Counterfeit, Safety & ESD',
      title: 'Test Methods Standard; General Requirements, Suspect/Counterfeit, Electrical, Electronic, and Electromechanical Parts',
      governingBody: 'SAE International',
      rigorRank: 5,
      qualificationModel: 'Risk-Based Test & Authentication Standard (defines Minimum Test Levels by Supply-Chain Risk Level).',
      screeningFlow: 'External Visual (AS6171/2), XRF Lead Finish (/3), X-Ray (/5), C-SAM (/6), Delid/Decap (/4), Electrical (/7), SEM/FTIR (/8).',
      lifeTestAndFailureRate: 'Targets detection of remarked, blacktopped, salvaged, cloned, or re-tinned counterfeit lots.',
      radiationAndELDRS: 'Die-marking & wafer-fab verification via decapsulation prevents fake RHA claims.',
      terminationAndFinish: 'XRF alloy check catches pure-Sn re-tinning disguised as SnPb or altered lead finishes.',
      dpaAndOutgassing: 'Overlaps with MIL-STD-1580 DPA (X-ray, C-SAM, decap, bond-pull) for authentication.',
      technologyLimits: 'Requires golden sample / OCM datasheet baseline for accurate die & electrical comparison.',
      deratingBaseline: 'Authentication gate before lot acceptance or upscreening.',
      keyGapsAndRisks: 'Visual/acetone-swab alone misses sophisticated clones; AS6171B requires X-Ray + XRF + decap + electrical for high-risk brokers.',
      testMethods: ['SAE AS6171/2', 'SAE AS6171/3', 'SAE AS6171/4', 'SAE AS6171/5'],
      equivalents: [
        { id: 'SAE AS5553', relation: 'governing-umbrella' },
        { id: 'MIL-STD-1580', relation: 'companion-dpa' }
      ],
      appNotes: ['ST AN5666', 'IR AN-999']
    },
    {
      id: 'RTCA DO-254',
      ecosystem: 'Avionics',
      domain: 'Counterfeit, Safety & ESD',
      title: 'Design Assurance Guidance for Airborne Electronic Hardware (DAL A–E)',
      governingBody: 'RTCA / EUROCAE (ED-80)',
      rigorRank: 5,
      qualificationModel: 'Airborne Hardware Design Assurance Lifecycle (FPGAs, ASICs, PLDs, COTS boards; DAL A Catastrophic → DAL E No Effect).',
      screeningFlow: 'Requirements capture, conceptual/detailed design, verification (simulation, formal, hardware-in-loop), elemental analysis, CM/QA.',
      lifeTestAndFailureRate: 'Paired with SAE ARP4754B / ARP4761A FMEA/FTA quantitative failure-rate budgets (10⁻⁹/fh for DAL A).',
      radiationAndELDRS: 'Atmospheric neutron SEU/SEL analysis required per IEC 62396 for high-altitude avionics FPGAs/SRAMs.',
      terminationAndFinish: 'Hardware environmental/finish compliance delegated to RTCA DO-160G & IPC-6012/J-STD-001.',
      dpaAndOutgassing: 'Delegates component physical quality to PMP / ECMP (IEC 62239).',
      technologyLimits: 'Focuses on deterministic complex electronics (COTS IP cores & errata management are major certification hurdles).',
      deratingBaseline: 'Requires formal component derating & thermal stress analysis in Hardware Verification artifacts.',
      keyGapsAndRisks: 'DO-254 governs *design assurance* (not part-level burn-in/DPA); must be paired with DO-160G & IEC 62239.',
      testMethods: ['RTCA DO-160G', 'SAE ARP4761A', 'IEC 62396'],
      equivalents: [
        { id: 'ISO 26262:2018', relation: 'automotive-counterpart' },
        { id: 'RTCA DO-160G', relation: 'companion-env' }
      ],
      appNotes: ['Microchip AC459', 'Microchip AN6498']
    },
    {
      id: 'ISO 26262:2018',
      ecosystem: 'Automotive',
      domain: 'Counterfeit, Safety & ESD',
      title: 'Road Vehicles — Functional Safety (ASIL A–D, Hardware Architectural Metrics SPFM/LFM/PMHF)',
      governingBody: 'International Organization for Standardization (ISO)',
      rigorRank: 4,
      qualificationModel: 'Automotive Functional Safety Lifecycle (ASIL A–D; Part 5 Hardware Design & Part 11 Semiconductors).',
      screeningFlow: 'FMEA / FMEDA, Single-Point Fault Metric (SPFM ≥99% ASIL D), Latent-Fault Metric (LFM ≥90%), PMHF (<10 FIT ASIL D).',
      lifeTestAndFailureRate: 'Uses IEC TR 62380 / SN 29500 / FIT mission-profile calculations (HTOL + Arrhenius) for random hardware failures.',
      radiationAndELDRS: 'Part 11 addresses terrestrial alpha-particle & cosmic-ray soft-error rates (SER FIT), not space TID/ELDRS.',
      terminationAndFinish: 'Delegates passive/IC physical qualification to AEC-Q100/Q101/Q200 (matte Sn allowed).',
      dpaAndOutgassing: 'No space DPA or ASTM E595 outgassing.',
      technologyLimits: 'Designed for automotive 15-year road-vehicle lifecycle; relies on redundancy/diagnostics (ECC, lockstep) for ASIL D.',
      deratingBaseline: 'Automotive OEM thermal/voltage derating + FIT mission-profile budgeting.',
      keyGapsAndRisks: 'ASIL D (10⁻⁸/h) is 10× less stringent than Avionics DAL A (10⁻⁹/fh) and does NOT cover space radiation or pure-Sn whiskers.',
      testMethods: ['SPRABY3 FIT', 'AEC-Q100', 'IEC 61508'],
      equivalents: [
        { id: 'RTCA DO-254', relation: 'avionics-counterpart' },
        { id: 'AEC-Q100', relation: 'companion-ic' }
      ],
      appNotes: ['SPRABY3', 'SBFA011', 'SNAA391']
    },
    {
      id: 'ANSI/ESD S20.20-2021',
      ecosystem: 'ESD & Workmanship',
      domain: 'Counterfeit, Safety & ESD',
      title: 'For the Development of an Electrostatic Discharge Control Program for Protection of Electrical and Electronic Parts, Assemblies and Equipment',
      governingBody: 'EOS/ESD Association, Inc. (ESDA)',
      rigorRank: 4,
      qualificationModel: 'Facility & Process ESD Control Certification (Administrative + Technical Requirements: Grounding, EPA, Ionization, Packaging).',
      screeningFlow: 'Daily wrist-strap/footwear verification, periodic surface resistance (<1×10⁹ Ω), charge-decay (<2 s) & offset voltage (±35 V) audits.',
      lifeTestAndFailureRate: 'Continuous process compliance audits to protect HBM (<100 V) & CDM (<250 V) sensitive devices.',
      radiationAndELDRS: 'N/A (manufacturing/handling ESD control).',
      terminationAndFinish: 'Requires dissipative/shielding packaging & grounded tools during PCB assembly and DPA handling.',
      dpaAndOutgassing: 'Verify ESD bag/tray outgassing & non-sloughing cleanliness for space cleanrooms.',
      technologyLimits: 'Protects *unpowered* components during handling/assembly (HBM/CDM) — does NOT cover *powered* system IEC 61000-4-2.',
      deratingBaseline: 'Mandatory EPA controls whenever handling Class 0 (<250 V HBM / <125 V CDM) RF/GaN/CMOS parts.',
      keyGapsAndRisks: 'ANSI/ESD S20.20 covers factory handling (HBM/CDM); system-level connector ESD requires IEC 61000-4-2 / DO-160G Sec 25 TVS design.',
      testMethods: ['JS-001 (HBM)', 'JS-002 (CDM)', 'MIL-STD-883 TM 3015', 'IEC 61000-4-2'],
      equivalents: [
        { id: 'J-STD-001ES', relation: 'companion-assembly' }
      ],
      appNotes: ['SSZB130', 'SLYT492', 'SLVAFR3', 'ST AN5612', 'NXP AN10897']
    }
  ];

  var SPEC_COMPARISON_PRESETS = [
    { id: 'mlcc_er_space', label: 'MIL-PRF-55681 vs MIL-PRF-123 (ER vs Space PME MLCC)', a: 'MIL-PRF-55681', b: 'MIL-PRF-123' },
    { id: 'mlcc_pme_bme', label: 'MIL-PRF-123 vs MIL-PRF-32535 (PME vs Space BME MLCC)', a: 'MIL-PRF-123', b: 'MIL-PRF-32535' },
    { id: 'ic_qmlv_auto', label: 'MIL-PRF-38535 (QML-V) vs AEC-Q100 (Space vs Auto IC)', a: 'MIL-PRF-38535 (QML-V)', b: 'AEC-Q100' },
    { id: 'disc_jans_txv', label: 'MIL-PRF-19500 (JANS) vs JANTXV (Space vs Tactical)', a: 'MIL-PRF-19500 (JANS)', b: 'MIL-PRF-19500 (JANTXV)' },
    { id: 'tant_mno2_poly', label: 'MIL-PRF-55365 vs MIL-PRF-32700 (MnO₂ vs Polymer Ta)', a: 'MIL-PRF-55365', b: 'MIL-PRF-32700' },
    { id: 'res_chip_herm', label: 'MIL-PRF-55342 vs MIL-PRF-55182 (Chip vs Hermetic Film)', a: 'MIL-PRF-55342', b: 'MIL-PRF-55182' },
    { id: 'mag_981_27', label: 'MIL-STD-981 vs MIL-PRF-27 (Space vs Mil Magnetics)', a: 'MIL-STD-981', b: 'MIL-PRF-27' },
    { id: 'conn_38999_83513', label: 'MIL-DTL-38999 vs MIL-DTL-83513 (Circular vs Micro-D)', a: 'MIL-DTL-38999', b: 'MIL-DTL-83513' },
    { id: 'relay_39016_83536', label: 'MIL-PRF-39016 vs MIL-PRF-83536 (TO-5 vs 25A Relay)', a: 'MIL-PRF-39016', b: 'MIL-PRF-83536' },
    { id: 'space_nasa_ecss', label: 'NASA EEE-INST-002 vs ECSS-Q-ST-60C (NASA vs ESA)', a: 'NASA EEE-INST-002', b: 'ECSS-Q-ST-60C' },
    { id: 'env_1540_810', label: 'MIL-STD-1540 / SMC-S-016 vs MIL-STD-810H (Space vs Ground)', a: 'MIL-STD-1540 / SMC-S-016', b: 'MIL-STD-810H' },
    { id: 'safety_254_26262', label: 'RTCA DO-254 vs ISO 26262:2018 (DAL vs ASIL)', a: 'RTCA DO-254', b: 'ISO 26262:2018' },
    { id: 'emc_461_160', label: 'MIL-STD-461G vs RTCA DO-160G (DoD EMI vs Avionics)', a: 'MIL-STD-461G', b: 'RTCA DO-160G' }
  ];

  var data = {
    IPC_STAGES: IPC_STAGES,
    RELATED_STANDARDS: RELATED_STANDARDS,
    SEARCH_SYNONYMS: SEARCH_SYNONYMS,
    INDUSTRY_CATEGORIES: INDUSTRY_CATEGORIES,
    STATIC_INDUSTRY_REFERENCES: STATIC_INDUSTRY_REFERENCES,
    JEDEC_QUICK_REFERENCES: JEDEC_QUICK_REFERENCES,
    ENGINEERING_GLOSSARY: ENGINEERING_GLOSSARY,
    FAILURE_TEST_MATCHER: FAILURE_TEST_MATCHER,
    DLA_DOCUMENT_AUTHORITY: DLA_DOCUMENT_AUTHORITY,
    STANDARD_EQUIVALENCY_MATRIX: STANDARD_EQUIVALENCY_MATRIX,
    ENGINEERING_CHEAT_SHEETS: ENGINEERING_CHEAT_SHEETS,
    EEE_INST_002_OVERLAY: EEE_INST_002_OVERLAY,
    DERATING_RULES: DERATING_RULES,
    TUTORIAL_PLAYBOOKS: TUTORIAL_PLAYBOOKS,
    DLA_PACKAGE_MODELS: DLA_PACKAGE_MODELS,
    DLA_PACKAGE_PRESETS: DLA_PACKAGE_PRESETS,
    SPEC_COMPARISON_PROFILES: SPEC_COMPARISON_PROFILES,
    SPEC_COMPARISON_PRESETS: SPEC_COMPARISON_PRESETS
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = data;
  } else {
    root.MilSpecFinderData = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
