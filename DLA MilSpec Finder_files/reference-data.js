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

  var data = {
    IPC_STAGES: IPC_STAGES,
    RELATED_STANDARDS: RELATED_STANDARDS,
    SEARCH_SYNONYMS: SEARCH_SYNONYMS,
    INDUSTRY_CATEGORIES: INDUSTRY_CATEGORIES,
    STATIC_INDUSTRY_REFERENCES: STATIC_INDUSTRY_REFERENCES,
    JEDEC_QUICK_REFERENCES: JEDEC_QUICK_REFERENCES
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = data;
  } else {
    root.MilSpecFinderData = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
