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
        ['IPC-2615', 'Printed board dimensions and tolerances', 'Use to communicate board dimensions, tolerances, and drawing conventions.']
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
        ['IPC-6013', 'Flexible and rigid-flex printed board qualification', 'Use to define performance requirements for flexible and rigid-flex boards.'],
        ['IPC-6018', 'High-frequency printed board qualification', 'Use when qualifying printed boards intended for high-frequency applications.'],
        ['IPC-4552', 'Electroless nickel / immersion gold (ENIG)', 'Use to specify requirements for the ENIG surface finish.'],
        ['IPC-4553', 'Immersion silver surface finish', 'Use to specify requirements for immersion-silver-finished printed boards.'],
        ['IPC-4556', 'Electroless nickel / electroless palladium / immersion gold', 'Use to specify requirements for the ENEPIG surface finish.'],
        ['IPC-4562', 'Metal foils for printed wiring applications', 'Use to specify copper and other metal foils used in printed wiring boards.'],
        ['IPC-CC-830', 'Electrical insulating compounds for printed wiring assemblies', 'Use to qualify conformal coating materials and their performance.']
      ]
    },
    {
      id: 'assembly',
      step: '03',
      title: 'Assembly & soldering',
      intro: 'Set process requirements for soldered electronic assemblies.',
      standards: [
        ['J-STD-001', 'Requirements for soldered electrical and electronic assemblies', 'Use to set soldering process and acceptance requirements for electronic assemblies.'],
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
        ['IPC-1602', 'Printed board handling and storage', 'Use to manage handling, packaging, storage, and moisture-related risks for bare boards.']
      ]
    }
  ];

  var RELATED_STANDARDS = {
    'IPC-2221': ['IPC-2222', 'IPC-2223', 'IPC-2226', 'IPC-7351'],
    'IPC-2222': ['IPC-2221', 'IPC-6012'],
    'IPC-2223': ['IPC-2221', 'IPC-6013'],
    'IPC-2226': ['IPC-2221', 'IPC-6012'],
    'IPC-6011': ['IPC-6012', 'IPC-6013', 'IPC-6018', 'MIL-PRF-31032'],
    'IPC-6012': ['IPC-6011', 'IPC-A-600', 'IPC-2222', 'MIL-PRF-31032', 'MIL-PRF-55110'],
    'IPC-6013': ['IPC-6011', 'IPC-A-600', 'IPC-2223', 'MIL-PRF-31032'],
    'IPC-6018': ['IPC-6011', 'IPC-A-600'],
    'IPC-CC-830': ['NASA-STD-8739.1', 'IPC-A-610'],
    'IPC-A-600': ['IPC-6011', 'IPC-6012', 'IPC-6013', 'IPC-6018'],
    'J-STD-001': ['IPC-A-610', 'J-STD-004', 'J-STD-005', 'J-STD-006', 'NASA-STD-8739.6'],
    'IPC-A-610': ['J-STD-001', 'IPC-7711/7721', 'NASA-STD-8739.1', 'NASA-STD-8739.6'],
    'IPC/WHMA-A-620': ['NASA-STD-8739.4', 'NASA-STD-8739.5', 'NASA-STD-8739.6'],
    'IPC-7711/7721': ['IPC-A-610', 'J-STD-001'],
    'J-STD-020': ['J-STD-033', 'JESD22-A113J'],
    'J-STD-033': ['J-STD-020', 'JESD22-A113J'],
    'J-STD-020F': ['J-STD-033D', 'JESD22-A113J'],
    'J-STD-033D': ['J-STD-020F', 'JESD22-A113J'],
    'MIL-PRF-38535': ['MIL-STD-883', 'NASA-STD-8739.10', 'AEC-Q100', 'JESD22-A108G'],
    'MIL-STD-883': ['MIL-PRF-38535', 'MIL-PRF-19500', 'JESD22-A104F.01', 'NASA-STD-8739.10'],
    'MIL-PRF-19500': ['MIL-STD-750', 'AEC-Q101', 'NASA-STD-8739.10'],
    'MIL-STD-750': ['MIL-PRF-19500', 'MIL-STD-883'],
    'MIL-PRF-31032': ['IPC-6012', 'IPC-6013', 'IPC-A-600', 'MIL-PRF-55110'],
    'MIL-PRF-55110': ['MIL-PRF-31032', 'IPC-6012', 'IPC-A-600'],
    'ANSI/ESD S20.20-2021': ['JS-002-2025', 'NASA-HDBK-8739.21', 'ESDA Standards & Technical Reports'],
    'JS-002-2025': ['ANSI/ESD S20.20-2021', 'NASA-HDBK-8739.21', 'JESD22-A113J'],
    'NASA-HDBK-8739.21': ['ANSI/ESD S20.20-2021', 'JS-002-2025'],
    'NASA-STD-8739.10': ['MIL-PRF-38535', 'MIL-STD-883', 'NASA NEPP', 'AEC-Q100'],
    'NASA-STD-8739.1': ['IPC-A-610', 'IPC-CC-830', 'NASA-STD-8739.6'],
    'NASA-STD-8739.4': ['IPC/WHMA-A-620', 'NASA-STD-8739.6'],
    'NASA-STD-8739.5': ['IPC/WHMA-A-620', 'NASA-STD-8739.6'],
    'NASA-STD-8739.6': ['NASA-STD-8739.1', 'NASA-STD-8739.4', 'NASA-STD-8739.5', 'J-STD-001'],
    'NASA NEPP': ['NASA-STD-8739.10', 'MIL-PRF-38535', 'MIL-STD-883'],
    'AEC-Q100': ['AEC-Q101', 'AEC-Q200', 'MIL-PRF-38535', 'JESD22-A104F.01', 'JESD22-A110E.01'],
    'AEC-Q101': ['AEC-Q100', 'AEC-Q200', 'MIL-PRF-19500'],
    'AEC-Q200': ['AEC-Q100', 'AEC-Q101'],
    'JESD22-A104F.01': ['JESD22-A110E.01', 'JESD22-A113J', 'MIL-STD-883', 'AEC-Q100'],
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
    emc: ['electromagnetic', 'emi'],
    emi: ['electromagnetic', 'filter'],
    conformal: ['insulating compounds', 'polymeric', 'ipc-cc-830'],
    rework: ['repair', 'ipc-7711'],
    harness: ['cable', 'wiring', 'crimping']
  };

  var INDUSTRY_CATEGORIES = ['NASA Standards', 'NASA & space', 'Automotive', 'ESD & workmanship'];

  var STATIC_INDUSTRY_REFERENCES = [
    {
      number: 'NASA NEPP',
      title: 'Electronic Parts and Packaging Program',
      summary: 'NASA technical publications and guidance on EEE-part reliability, testing, failure mechanisms, and supply-chain quality.',
      publisher: 'NASA',
      kind: 'Technical reference program',
      category: 'NASA & space',
      revision: 'Publication collection · Check NEPP for current material',
      keywords: 'EEE electronic components reliability parts packaging radiation failure analysis',
      url: 'https://nepp.nasa.gov/'
    },
    {
      number: 'AEC-Q100',
      title: 'Failure Mechanism Based Stress Test Qualification for Integrated Circuits',
      summary: 'Automotive IC qualification reference organized around stress tests and failure mechanisms.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification reference',
      category: 'Automotive',
      revision: 'Consult AEC for the current revision and document access',
      keywords: 'automotive semiconductor integrated circuit IC qualification stress testing',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q101',
      title: 'Stress Test Qualification for Discrete Semiconductors',
      summary: 'Automotive qualification reference for discrete semiconductor components.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification reference',
      category: 'Automotive',
      revision: 'Consult AEC for the current revision and document access',
      keywords: 'automotive semiconductor discrete components qualification stress testing',
      url: 'https://www.aecouncil.com/AECDocuments.html'
    },
    {
      number: 'AEC-Q200',
      title: 'Stress Test Qualification for Passive Components',
      summary: 'Automotive qualification reference for passive electronic components.',
      publisher: 'Automotive Electronics Council (AEC)',
      kind: 'Component qualification reference',
      category: 'Automotive',
      revision: 'Consult AEC for the current revision and document access',
      keywords: 'automotive passive capacitor resistor inductor qualification stress testing',
      url: 'https://www.aecouncil.com/AECDocuments.html'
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
    { term: 'NDE', expansion: 'Nondestructive Evaluation', category: 'Space & Radiation', definition: 'Inspection methods (radiography, ultrasonic, dye penetrant, eddy current) verifying fracture-critical spaceflight structures without damaging hardware.', standards: ['NASA-STD-5009', 'NASA-STD-5019'] }
  ];

  var FAILURE_TEST_MATCHER = [
    {
      id: 'thermal-cycling',
      category: 'Thermal & Moisture',
      mechanism: 'Thermal Cycling & Solder-Joint Fatigue',
      symptoms: 'Cracked BGA/QFN solder joints, PTH barrel fatigue, CTE mismatch delamination under repeated temperature swings.',
      environments: 'Avionics bays, under-hood automotive, orbital day/night temperature cycles',
      keywords: 'thermal shock temperature cycling cte solder fatigue bga crack',
      standards: [
        { number: 'JESD22-A104F.01', role: 'Component temperature cycling test method' },
        { number: 'IPC-9701', role: 'Board-level surface-mount solder attachment reliability' },
        { number: 'MIL-STD-883', role: 'Military microcircuit thermal shock & cycling methods' },
        { number: 'AEC-Q100', role: 'Automotive IC temperature cycling qualification' }
      ]
    },
    {
      id: 'humidity-hast',
      category: 'Thermal & Moisture',
      mechanism: 'Biased Humidity, Corrosion & HAST',
      symptoms: 'Bond-pad corrosion, dendritic growth, leakage drift, or ionic contamination under heat + humidity + electrical bias.',
      environments: 'Humid terrestrial, maritime, non-hermetic plastic packages',
      keywords: 'hast humidity corrosion dendrite moisture bias autoclave',
      standards: [
        { number: 'JESD22-A110E.01', role: 'Highly accelerated temperature & humidity stress test (HAST)' },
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
        { number: 'NASA-HDBK-8739.21', role: 'NASA ESD control workmanship manual' },
        { number: 'ESDA Standards & Technical Reports', role: 'HBM, CDM & system-level ESD catalog' }
      ]
    },
    {
      id: 'htol-burnin',
      category: 'Electrical & ESD',
      mechanism: 'High-Temperature Operating Life (HTOL) & Infant-Mortality Burn-In',
      symptoms: 'Early-life failures, gate-oxide breakdown, electromigration, or parametric drift under sustained bias and heat.',
      environments: 'Mission-critical continuous operation, high-junction-temperature ICs',
      keywords: 'htol tbol burn-in operating life wearout electromigration infant mortality',
      standards: [
        { number: 'JESD22-A108G', role: 'Temperature, bias & operating life test method' },
        { number: 'MIL-PRF-38535', role: 'QML Class Q & Class V burn-in and life test requirements' },
        { number: 'MIL-STD-883', role: 'Military steady-state life and burn-in screening' },
        { number: 'AEC-Q100', role: 'Automotive HTOL qualification' }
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
      mechanism: 'Space Radiation (TID, ELDRS, SEE) & EEE Parts Assurance',
      symptoms: 'Threshold voltage drift, single-event upset/latchup, bipolar low-dose-rate degradation, counterfeit or unscreened flight parts.',
      environments: 'Orbital, deep-space, nuclear, high-altitude avionics',
      keywords: 'radiation tid eldrs see seu sel rha spaceflight eee parts screening',
      standards: [
        { number: 'MIL-PRF-38535', role: 'QML Class V & RHA microcircuit qualification' },
        { number: 'NASA-STD-8739.10', role: 'NASA EEE parts assurance standard' },
        { number: 'NASA NEPP', role: 'Radiation, failure mechanism & EEE reliability publications' },
        { number: 'MIL-STD-883', role: 'Radiation & microcircuit test methods' }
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
      mechanism: 'Launch Vibration, Acoustic Noise & Structural Loads',
      symptoms: 'Resonant fatigue, heavy component lead fracture, fastener loosening, acoustic excitation of large panels.',
      environments: 'Rocket launch, airborne platforms, random vibration & pyroshock',
      keywords: 'vibration acoustic random sine shock dfat payload structural loads',
      standards: [
        { number: 'NASA-STD-7001', role: 'Payload vibroacoustic test criteria' },
        { number: 'NASA-STD-7002', role: 'Payload test requirements' },
        { number: 'NASA-HDBK-7010', role: 'Direct Field Acoustic Testing (DFAT)' },
        { number: 'NASA-STD-5002', role: 'Load analyses of spacecraft and payloads' }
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
      keywords: 'pcb bare board enig enepig black pad microvia hdi laminate flex rf',
      standards: [
        { number: 'IPC-6012', role: 'Rigid PCB qualification and performance' },
        { number: 'IPC-A-600', role: 'Bare printed board visual acceptability' },
        { number: 'IPC-4552', role: 'ENIG surface finish specification' },
        { number: 'IPC-4556', role: 'ENEPIG surface finish specification' },
        { number: 'MIL-PRF-31032', role: 'Military QML printed board performance spec' }
      ]
    },
    {
      id: 'assembly-workmanship',
      category: 'Workmanship & Assembly',
      mechanism: 'Soldered Assembly, Conformal Coating, Harnesses & Rework',
      symptoms: 'Insufficient solder fillet, BGA/QFN voiding, conformal coat bubbling/dewetting, wire crimp pull failure, field rework.',
      environments: 'Class 2/3 production lines, flight electronics assembly, harness shops',
      keywords: 'solder assembly inspection conformal coating harness crimp rework repair',
      standards: [
        { number: 'J-STD-001', role: 'Soldered electrical & electronic assembly process requirements' },
        { number: 'IPC-A-610', role: 'Visual acceptability of electronic assemblies' },
        { number: 'IPC/WHMA-A-620', role: 'Cable & wire harness workmanship and acceptance' },
        { number: 'IPC-CC-830', role: 'Conformal coating qualification' },
        { number: 'IPC-7711/7721', role: 'Controlled rework, modification & repair procedures' },
        { number: 'NASA-STD-8739.1', role: 'NASA polymeric application / conformal coating' }
      ]
    },
    {
      id: 'automotive-qual',
      category: 'Materials & Processes',
      mechanism: 'Automotive Component Qualification & Quality Systems',
      symptoms: 'Zero-defect supplier audits, production approval (PPAP), stress-test qualification across ICs, discretes, and passives.',
      environments: 'Automotive cabin, powertrain, EV battery/inverter systems',
      keywords: 'automotive aec q100 q101 q200 iatf 16949 ppap apqp fmea quality',
      standards: [
        { number: 'AEC-Q100', role: 'Automotive integrated circuit stress-test qualification' },
        { number: 'AEC-Q101', role: 'Automotive discrete semiconductor qualification' },
        { number: 'AEC-Q200', role: 'Automotive passive component qualification' },
        { number: 'IATF 16949:2016', role: 'Automotive quality management system standard' },
        { number: 'AIAG Core Tools', role: 'APQP, PPAP, FMEA, MSA, SPC & CQI manuals' }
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

  var data = {
    IPC_STAGES: IPC_STAGES,
    RELATED_STANDARDS: RELATED_STANDARDS,
    SEARCH_SYNONYMS: SEARCH_SYNONYMS,
    INDUSTRY_CATEGORIES: INDUSTRY_CATEGORIES,
    STATIC_INDUSTRY_REFERENCES: STATIC_INDUSTRY_REFERENCES,
    JEDEC_QUICK_REFERENCES: JEDEC_QUICK_REFERENCES,
    ENGINEERING_GLOSSARY: ENGINEERING_GLOSSARY,
    FAILURE_TEST_MATCHER: FAILURE_TEST_MATCHER,
    DLA_DOCUMENT_AUTHORITY: DLA_DOCUMENT_AUTHORITY
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = data;
  } else {
    root.MilSpecFinderData = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
