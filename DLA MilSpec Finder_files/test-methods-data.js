(function (root) {
  'use strict';

  var DLA_DOCS_BASE = 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/';
  var DLA_LIST_BASE = 'https://weaponssupportapps.dla.mil/Programs/MilSpec/ListDocs.aspx?BasicDoc=';

  var MIL_TEST_METHOD_STANDARDS = [
    {
      id: 'MIL-STD-883',
      title: 'Test Method Standard — Microcircuits',
      revision: 'Rev L (Parts 1–5)',
      dlaPageUrl: DLA_LIST_BASE + 'MIL-STD-883',
      mainPdfUrl: DLA_DOCS_BASE + 'MIL-STD-883/std883.pdf',
      parts: [
        {
          id: 'Part 1',
          range: '1000–1999',
          label: 'Part 1: Environmental (1000–1999)',
          pdfFile: 'std883-1.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-883/std883-1.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 2',
          range: '2000–2999',
          label: 'Part 2: Mechanical (2000–2999)',
          pdfFile: 'std883-2.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-883/std883-2.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 3',
          range: '3000–3999',
          label: 'Part 3: Electrical — Digital (3000–3999)',
          pdfFile: 'std883-3.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-883/std883-3.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 4',
          range: '4000–4999',
          label: 'Part 4: Electrical — Linear (4000–4999)',
          pdfFile: 'std883-4.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-883/std883-4.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 5',
          range: '5000–5999',
          label: 'Part 5: Test Procedures (5000–5999)',
          pdfFile: 'std883-5.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-883/std883-5.pdf',
          isDirectPdf: true
        }
      ]
    },
    {
      id: 'MIL-STD-750',
      title: 'Test Methods for Semiconductor Devices',
      revision: 'Rev F (Parts 1–5)',
      dlaPageUrl: DLA_LIST_BASE + 'MIL-STD-750',
      mainPdfUrl: DLA_DOCS_BASE + 'MIL-STD-750/std750.pdf',
      parts: [
        {
          id: 'Part 1',
          range: '1000–1999',
          label: 'Part 1: Environmental (1000–1999)',
          pdfFile: 'std750-1.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750-1.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 2',
          range: '2000–2999',
          label: 'Part 2: Mechanical (2000–2999)',
          pdfFile: 'std750-2.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750-2.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 3',
          range: '3000–3999',
          label: 'Part 3: Transistor Electrical (3000–3999)',
          pdfFile: 'std750-3.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750-3.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 4',
          range: '4000–4999',
          label: 'Part 4: Diode Electrical (4000–4999)',
          pdfFile: 'std750-4.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750-4.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 5',
          range: '5000–5999',
          label: 'Part 5: Space Applications (5000–5999)',
          pdfFile: 'std750-5.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750-5.pdf',
          isDirectPdf: true
        }
      ]
    },
    {
      id: 'MIL-STD-202',
      title: 'Test Method Standard — Electronic and Electrical Component Parts',
      revision: 'Rev H / J (Individual Method Parts)',
      dlaPageUrl: DLA_LIST_BASE + 'MIL-STD-202',
      mainPdfUrl: DLA_LIST_BASE + 'MIL-STD-202',
      parts: [
        {
          id: '100 Series',
          range: '101–112',
          label: '100 Series: Environmental (101–112)',
          pdfFile: 'DLA MIL-STD-202',
          url: DLA_LIST_BASE + 'MIL-STD-202',
          isDirectPdf: false
        },
        {
          id: '200 Series',
          range: '201–217',
          label: '200 Series: Physical Characteristics (201–217)',
          pdfFile: 'DLA MIL-STD-202',
          url: DLA_LIST_BASE + 'MIL-STD-202',
          isDirectPdf: false
        },
        {
          id: '300 Series',
          range: '301–312',
          label: '300 Series: Electrical Characteristics (301–312)',
          pdfFile: 'DLA MIL-STD-202',
          url: DLA_LIST_BASE + 'MIL-STD-202',
          isDirectPdf: false
        }
      ]
    }
  ];

  // Compact rows: [standardId, partId, methodNumber, title, subGroup?, note?]
  var RAW_METHODS = [
    // ==================== MIL-STD-883 PART 1 (1000-1999: Environmental) ====================
    ['MIL-STD-883', 'Part 1', '1001', 'Barometric pressure, reduced (altitude operation)'],
    ['MIL-STD-883', 'Part 1', '1002', 'Immersion'],
    ['MIL-STD-883', 'Part 1', '1003', 'Insulation resistance'],
    ['MIL-STD-883', 'Part 1', '1004.7', 'Moisture resistance'],
    ['MIL-STD-883', 'Part 1', '1005.11', 'Steady state life'],
    ['MIL-STD-883', 'Part 1', '1006', 'Intermittent life'],
    ['MIL-STD-883', 'Part 1', '1007.1', 'Agree life'],
    ['MIL-STD-883', 'Part 1', '1008.2', 'Stabilization bake'],
    ['MIL-STD-883', 'Part 1', '1009.8', 'Salt atmosphere (corrosion)'],
    ['MIL-STD-883', 'Part 1', '1010.9', 'Temperature cycling'],
    ['MIL-STD-883', 'Part 1', '1011.10', 'Thermal shock'],
    ['MIL-STD-883', 'Part 1', '1012.1', 'Thermal characteristics'],
    ['MIL-STD-883', 'Part 1', '1013', 'Dew point'],
    ['MIL-STD-883', 'Part 1', '1014.19', 'Seal (fine & gross leak hermeticity)'],
    ['MIL-STD-883', 'Part 1', '1015.12', 'Burn-in test'],
    ['MIL-STD-883', 'Part 1', '1016.2', 'Life/reliability characterization tests'],
    ['MIL-STD-883', 'Part 1', '1017.3', 'Neutron irradiation'],
    ['MIL-STD-883', 'Part 1', '1018.10', 'Internal gas analysis (RGA / IGA)'],
    ['MIL-STD-883', 'Part 1', '1019.9', 'Ionizing radiation (total dose) test procedure'],
    ['MIL-STD-883', 'Part 1', '1020.1', 'Dose rate induced latchup test procedure'],
    ['MIL-STD-883', 'Part 1', '1021.3', 'Dose rate upset testing of digital microcircuits'],
    ['MIL-STD-883', 'Part 1', '1022', 'MOSFET threshold voltage'],
    ['MIL-STD-883', 'Part 1', '1023.3', 'Dose rate response of linear microcircuits'],
    ['MIL-STD-883', 'Part 1', '1030.2', 'Preseal burn-in'],
    ['MIL-STD-883', 'Part 1', '1031', 'Thin film corrosion test'],
    ['MIL-STD-883', 'Part 1', '1032.1', 'Package induced soft error test procedure (due to alpha particles)'],
    ['MIL-STD-883', 'Part 1', '1033', 'Endurance life test'],
    ['MIL-STD-883', 'Part 1', '1034.2', 'Die penetrant test (for plastic devices)'],

    // ==================== MIL-STD-883 PART 2 (2000-2999: Mechanical) ====================
    ['MIL-STD-883', 'Part 2', '2001.4', 'Constant acceleration'],
    ['MIL-STD-883', 'Part 2', '2002.5', 'Mechanical shock'],
    ['MIL-STD-883', 'Part 2', '2003.14', 'Solderability'],
    ['MIL-STD-883', 'Part 2', '2004.7', 'Lead integrity'],
    ['MIL-STD-883', 'Part 2', '2005.2', 'Vibration fatigue'],
    ['MIL-STD-883', 'Part 2', '2006.1', 'Vibration noise'],
    ['MIL-STD-883', 'Part 2', '2007.3', 'Vibration, variable frequency'],
    ['MIL-STD-883', 'Part 2', '2008.1', 'Visual and mechanical'],
    ['MIL-STD-883', 'Part 2', '2009.16', 'External visual'],
    ['MIL-STD-883', 'Part 2', '2010.14', 'Internal visual (monolithic)'],
    ['MIL-STD-883', 'Part 2', '2011.10', 'Bond strength (destructive bond pull test)'],
    ['MIL-STD-883', 'Part 2', '2012.11', 'Radiography'],
    ['MIL-STD-883', 'Part 2', '2013.1', 'Internal visual inspection for DPA'],
    ['MIL-STD-883', 'Part 2', '2014', 'Internal visual and mechanical'],
    ['MIL-STD-883', 'Part 2', '2015.14', 'Resistance to solvents'],
    ['MIL-STD-883', 'Part 2', '2016', 'Physical dimensions'],
    ['MIL-STD-883', 'Part 2', '2017.14', 'Internal visual (hybrid)'],
    ['MIL-STD-883', 'Part 2', '2018.6', 'Scanning electron microscope (SEM) inspection of metallization'],
    ['MIL-STD-883', 'Part 2', '2019.11', 'Die shear strength'],
    ['MIL-STD-883', 'Part 2', '2020.9', 'Particle impact noise detection (PIND) test'],
    ['MIL-STD-883', 'Part 2', '2021.3', 'Glassivation layer integrity'],
    ['MIL-STD-883', 'Part 2', '2022.3', 'Wetting balance solderability'],
    ['MIL-STD-883', 'Part 2', '2023.8', 'Nondestructive bond pull'],
    ['MIL-STD-883', 'Part 2', '2024.2', 'Lid torque for glass-frit-sealed packages'],
    ['MIL-STD-883', 'Part 2', '2025.4', 'Adhesion of lead finish'],
    ['MIL-STD-883', 'Part 2', '2026', 'Random vibration'],
    ['MIL-STD-883', 'Part 2', '2027.2', 'Substrate attach strength'],
    ['MIL-STD-883', 'Part 2', '2028.4', 'Pin grid package destructive lead pull test'],
    ['MIL-STD-883', 'Part 2', '2029.1', 'Ceramic chip carrier bond strength'],
    ['MIL-STD-883', 'Part 2', '2030.2', 'Ultrasonic inspection of die attach (CSAM)'],
    ['MIL-STD-883', 'Part 2', '2031.1', 'Flip chip pull-off test'],
    ['MIL-STD-883', 'Part 2', '2032.3', 'Visual inspection of passive elements'],
    ['MIL-STD-883', 'Part 2', '2035', 'Ultrasonic inspection of TAB bonds'],
    ['MIL-STD-883', 'Part 2', '2036.1', 'Resistance to soldering heat'],
    ['MIL-STD-883', 'Part 2', '2037.2', 'X-Ray Fluorescence (XRF) scan for Tin (Sn)-Lead (Pb) content analysis'],
    ['MIL-STD-883', 'Part 2', '2038', 'Solder column package destructive lead pull test'],

    // ==================== MIL-STD-883 PART 3 (3000-3999: Digital Electrical) ====================
    ['MIL-STD-883', 'Part 3', '3001.1', 'Drive source, dynamic'],
    ['MIL-STD-883', 'Part 3', '3002.1', 'Load conditions'],
    ['MIL-STD-883', 'Part 3', '3003.1', 'Delay measurements'],
    ['MIL-STD-883', 'Part 3', '3004.1', 'Transition time measurements'],
    ['MIL-STD-883', 'Part 3', '3005.1', 'Power supply current'],
    ['MIL-STD-883', 'Part 3', '3006.1', 'High level output voltage'],
    ['MIL-STD-883', 'Part 3', '3007.1', 'Low level output voltage'],
    ['MIL-STD-883', 'Part 3', '3008.1', 'Breakdown voltage, input or output'],
    ['MIL-STD-883', 'Part 3', '3009.1', 'Input current, low level'],
    ['MIL-STD-883', 'Part 3', '3010.1', 'Input current, high level'],
    ['MIL-STD-883', 'Part 3', '3011.1', 'Output short circuit current'],
    ['MIL-STD-883', 'Part 3', '3012.1', 'Terminal capacitance'],
    ['MIL-STD-883', 'Part 3', '3013.2', 'Noise margin measurements for digital microelectronic devices'],
    ['MIL-STD-883', 'Part 3', '3014', 'Functional testing'],
    ['MIL-STD-883', 'Part 3', '3015.9', 'Electrostatic discharge sensitivity (ESD) classification'],
    ['MIL-STD-883', 'Part 3', '3016.1', 'Activation time verification'],
    ['MIL-STD-883', 'Part 3', '3017', 'Microelectronics package digital signal transmission'],
    ['MIL-STD-883', 'Part 3', '3018', 'Crosstalk measurements for digital microelectronic device packages'],
    ['MIL-STD-883', 'Part 3', '3019.2', 'Ground and power supply impedance measurements for digital microelectronic device packages'],
    ['MIL-STD-883', 'Part 3', '3020', 'High impedance (off-state) low-level output leakage current'],
    ['MIL-STD-883', 'Part 3', '3021', 'High impedance (off-state) high-level output leakage current'],
    ['MIL-STD-883', 'Part 3', '3022', 'Input clamp voltage'],
    ['MIL-STD-883', 'Part 3', '3023.2', 'Static latch-up measurements for digital CMOS microelectronic devices'],
    ['MIL-STD-883', 'Part 3', '3024', 'Simultaneous switching noise measurements for digital microelectronic devices'],

    // ==================== MIL-STD-883 PART 4 (4000-4999: Linear Electrical) ====================
    ['MIL-STD-883', 'Part 4', '4001.1', 'Input offset voltage and current and bias current'],
    ['MIL-STD-883', 'Part 4', '4002.1', 'Phase margin and slew rate measurements'],
    ['MIL-STD-883', 'Part 4', '4003.2', 'Common mode input voltage range, common mode rejection ratio (CMRR), and supply voltage rejection ratio (SVRR)'],
    ['MIL-STD-883', 'Part 4', '4004.2', 'Open loop performance'],
    ['MIL-STD-883', 'Part 4', '4005.1', 'Output performance'],
    ['MIL-STD-883', 'Part 4', '4006.2', 'Power gain and noise figure'],
    ['MIL-STD-883', 'Part 4', '4007', 'Automatic gain control range'],

    // ==================== MIL-STD-883 PART 5 (5000-5999: Test Procedures) ====================
    ['MIL-STD-883', 'Part 5', '5001', 'Parameter mean value control'],
    ['MIL-STD-883', 'Part 5', '5002.1', 'Parameter distribution control'],
    ['MIL-STD-883', 'Part 5', '5003', 'Failure analysis procedures for microcircuits'],
    ['MIL-STD-883', 'Part 5', '5004.13', 'Screening procedures'],
    ['MIL-STD-883', 'Part 5', '5005.17', 'Qualification and quality conformance procedures'],
    ['MIL-STD-883', 'Part 5', '5006', 'Limit testing'],
    ['MIL-STD-883', 'Part 5', '5007.8', 'Wafer lot acceptance'],
    ['MIL-STD-883', 'Part 5', '5008.9', 'Test procedures for hybrid and multichip microcircuits'],
    ['MIL-STD-883', 'Part 5', '5009.1', 'Destructive physical analysis (DPA)'],
    ['MIL-STD-883', 'Part 5', '5010.4', 'Test procedures for custom monolithic microcircuits'],
    ['MIL-STD-883', 'Part 5', '5011.7', 'Evaluation and acceptance procedures for polymeric adhesives'],
    ['MIL-STD-883', 'Part 5', '5012.1', 'Fault coverage measurement for digital microcircuits'],
    ['MIL-STD-883', 'Part 5', '5013.1', 'Wafer fabrication control and wafer acceptance procedures for processed GaAs wafers'],

    // ==================== MIL-STD-750 PART 1 (1000-1999: Environmental) ====================
    ['MIL-STD-750', 'Part 1', '1001.3', 'Barometric pressure (reduced)'],
    ['MIL-STD-750', 'Part 1', '1011.1', 'Immersion'],
    ['MIL-STD-750', 'Part 1', '1015.1', 'Steady-state primary photocurrent irradiation procedure (electron beam)'],
    ['MIL-STD-750', 'Part 1', '1016', 'Insulation resistance'],
    ['MIL-STD-750', 'Part 1', '1017.1', 'Neutron irradiation'],
    ['MIL-STD-750', 'Part 1', '1018.4', 'Internal gas analysis (IGA / RGA)'],
    ['MIL-STD-750', 'Part 1', '1019.5', 'Steady-state total dose irradiation procedure'],
    ['MIL-STD-750', 'Part 1', '1020.4', 'Electrostatic discharge sensitivity (ESD) classification'],
    ['MIL-STD-750', 'Part 1', '1021.3', 'Moisture resistance'],
    ['MIL-STD-750', 'Part 1', '1022.6', 'Resistance to solvents'],
    ['MIL-STD-750', 'Part 1', '1026.5', 'Steady-state operation life'],
    ['MIL-STD-750', 'Part 1', '1027.3', 'Steady-state operation life (sample plan)'],
    ['MIL-STD-750', 'Part 1', '1031.5', 'High-temperature life (nonoperating)'],
    ['MIL-STD-750', 'Part 1', '1032.2', 'High-temperature (nonoperating) life (sample plan)'],
    ['MIL-STD-750', 'Part 1', '1033', 'Reverse voltage leakage stability'],
    ['MIL-STD-750', 'Part 1', '1036.3', 'Intermittent operation life'],
    ['MIL-STD-750', 'Part 1', '1037.3', 'Intermittent operation life (sample plan)'],
    ['MIL-STD-750', 'Part 1', '1038.5', 'Burn-in (for diodes, rectifiers, and zeners)'],
    ['MIL-STD-750', 'Part 1', '1039.4', 'Burn-in (for transistors)'],
    ['MIL-STD-750', 'Part 1', '1040', 'Burn-in (for thyristors (controlled rectifiers))'],
    ['MIL-STD-750', 'Part 1', '1041.4', 'Salt atmosphere (corrosion)'],
    ['MIL-STD-750', 'Part 1', '1042.4', 'Burn-in and life test for power MOSFETs or insulated gate bipolar transistors (IGBT)'],
    ['MIL-STD-750', 'Part 1', '1046.3', 'Salt spray (corrosion)'],
    ['MIL-STD-750', 'Part 1', '1048.1', 'Blocking life'],
    ['MIL-STD-750', 'Part 1', '1049', 'Blocking life (sample plan)'],
    ['MIL-STD-750', 'Part 1', '1051.8', 'Temperature cycling (air to air)'],
    ['MIL-STD-750', 'Part 1', '1054.1', 'Potted environment stress test'],
    ['MIL-STD-750', 'Part 1', '1055.1', 'Monitored mission temperature cycle'],
    ['MIL-STD-750', 'Part 1', '1056.8', 'Thermal shock (liquid to liquid)'],
    ['MIL-STD-750', 'Part 1', '1057.1', 'Resistance to glass cracking'],
    ['MIL-STD-750', 'Part 1', '1061.1', 'Temperature measurement, case and stud'],
    ['MIL-STD-750', 'Part 1', '1066.1', 'Dew point'],
    ['MIL-STD-750', 'Part 1', '1071.11', 'Hermetic seal'],
    ['MIL-STD-750', 'Part 1', '1080.1', 'Single-event burnout (SEB) and single-event gate rupture (SEGR)'],
    ['MIL-STD-750', 'Part 1', '1081', 'Dielectric withstanding voltage'],

    // ==================== MIL-STD-750 PART 2 (2000-2999: Mechanical) ====================
    ['MIL-STD-750', 'Part 2', '2005.2', 'Axial lead tensile test'],
    ['MIL-STD-750', 'Part 2', '2006', 'Constant acceleration'],
    ['MIL-STD-750', 'Part 2', '2016.2', 'Shock'],
    ['MIL-STD-750', 'Part 2', '2017.3', 'Die attach integrity'],
    ['MIL-STD-750', 'Part 2', '2026.11', 'Solderability'],
    ['MIL-STD-750', 'Part 2', '2031.4', 'Resistance to soldering heat'],
    ['MIL-STD-750', 'Part 2', '2036.5', 'Terminal strength'],
    ['MIL-STD-750', 'Part 2', '2037.1', 'Bond strength (destructive bond pull test)'],
    ['MIL-STD-750', 'Part 2', '2038', 'Surface mount end cap bond integrity'],
    ['MIL-STD-750', 'Part 2', '2046.2', 'Vibration fatigue'],
    ['MIL-STD-750', 'Part 2', '2051.1', 'Vibration noise'],
    ['MIL-STD-750', 'Part 2', '2052.5', 'Particle impact noise detection (PIND) test'],
    ['MIL-STD-750', 'Part 2', '2056', 'Vibration, variable frequency'],
    ['MIL-STD-750', 'Part 2', '2057.2', 'Vibration, variable frequency (monitored)'],
    ['MIL-STD-750', 'Part 2', '2066', 'Physical dimensions'],
    ['MIL-STD-750', 'Part 2', '2068', 'External visual for nontransparent glass-encased, double plug, noncavity axial leaded diodes'],
    ['MIL-STD-750', 'Part 2', '2069.2', 'Pre-cap visual, power MOSFETs'],
    ['MIL-STD-750', 'Part 2', '2070.2', 'Pre-cap visual microwave discrete and multichip transistors'],
    ['MIL-STD-750', 'Part 2', '2071.7', 'Visual and mechanical examination'],
    ['MIL-STD-750', 'Part 2', '2072.7', 'Internal visual transistor (pre-cap) inspection'],
    ['MIL-STD-750', 'Part 2', '2073.2', 'Visual inspection for die (semiconductor diode)'],
    ['MIL-STD-750', 'Part 2', '2074.6', 'Internal visual inspection (discrete semiconductor diodes)'],
    ['MIL-STD-750', 'Part 2', '2075.1', 'Decap internal visual design verification'],
    ['MIL-STD-750', 'Part 2', '2076.4', 'Radiography'],
    ['MIL-STD-750', 'Part 2', '2077.4', 'Scanning electron microscope (SEM) inspection of metallization'],
    ['MIL-STD-750', 'Part 2', '2078', 'Internal visual for wire bonded diodes/rectifiers'],
    ['MIL-STD-750', 'Part 2', '2081', 'Forward instability, shock (FIST)'],
    ['MIL-STD-750', 'Part 2', '2082', 'Backward instability, vibration (BIST)'],
    ['MIL-STD-750', 'Part 2', '2100', 'X-ray fluorescence (XRF) scan locations for discrete semiconductor Tin-Lead content analysis'],
    ['MIL-STD-750', 'Part 2', '2101.3', 'Destructive physical analysis (DPA) for diodes'],
    ['MIL-STD-750', 'Part 2', '2102.1', 'Destructive physical analysis (DPA) for wire bonded devices'],
    ['MIL-STD-750', 'Part 2', '2103', 'Design verification for surface mount devices'],

    // ==================== MIL-STD-750 PART 3 (3000-3999: Transistor Electrical) ====================
    // 3001-3092: Bipolar Transistors
    ['MIL-STD-750', 'Part 3', '3001.1', 'Breakdown voltage, collector to base', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3005.1', 'Burnout by pulsing', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3011.2', 'Breakdown voltage, collector to emitter', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3015', 'Drift', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3020', 'Floating potential', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3026.1', 'Breakdown voltage, emitter to base', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3030', 'Collector to emitter voltage', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3036.2', 'Collector to base cutoff current', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3041.2', 'Collector to emitter cutoff current', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3051', 'Safe operating area (continuous dc)', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3052', 'Safe operating area (pulsed)', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3053', 'Safe operating area (switching)', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3061.1', 'Emitter to base cutoff current', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3066.1', 'Base to emitter voltage (saturated or nonsaturated)', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3071', 'Saturation voltage and resistance', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3076.1', 'Forward-current transfer ratio', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3086.1', 'Static input resistance', 'Bipolar Transistors'],
    ['MIL-STD-750', 'Part 3', '3092.1', 'Static transconductance', 'Bipolar Transistors'],
    // 3100-3181: Circuit-Performance & Thermal Resistance
    ['MIL-STD-750', 'Part 3', '3100', 'Junction temperature measurement at burn-in and life test', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3101.7', 'Thermal impedance testing of diodes', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3103', 'Thermal impedance measurements for insulated gate bipolar transistors (IGBT)', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3104', 'Thermal resistance measurements of GaAs MOSFETs (constant current forward-biased gate voltage method)', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3105.1', 'Measurement method for thermal resistance of a bridge rectifier assembly', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3126', 'Thermal resistance (collector cutoff current method)', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3131.7', 'Steady state thermal impedance and transient thermal impedance testing of transistors (delta base-emitter voltage method)', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3132', 'DC forward voltage drop, emitter base, continuous method', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3136', 'Thermal resistance (forward voltage drop, collector to base, diode method)', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3141', 'Thermal response time', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3146.1', 'Thermal time constant', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3151', 'Thermal resistance, general', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3161.1', 'Thermal impedance measurements for vertical power MOSFETs (delta source-drain voltage method)', 'Circuit-Performance & Thermal'],
    ['MIL-STD-750', 'Part 3', '3181', 'Thermal resistance for thyristors', 'Circuit-Performance & Thermal'],
    // 3201-3266: Low Frequency Tests
    ['MIL-STD-750', 'Part 3', '3201.1', 'Small-signal, short-circuit input impedance', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3206.1', 'Small-signal, short-circuit forward-current transfer ratio', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3211', 'Small-signal, open-circuit reverse-voltage transfer ratio', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3216', 'Small-signal, open-circuit output admittance', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3221.1', 'Small-signal, short-circuit input admittance', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3231', 'Small-signal, short-circuit output admittance', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3236', 'Open-circuit output capacitance', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3240.1', 'Input capacitance (output open-circuited or short-circuited)', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3241', 'Direct interterminal capacitance', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3246.1', 'Noise figure', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3251.1', 'Pulse response', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3255', 'Large-signal power gain', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3256', 'Small-signal power gain', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3261.1', 'Extrapolated unity-gain frequency', 'Low Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3266', 'Real part of small-signal, short-circuit input impedance', 'Low Frequency Tests'],
    // 3301-3320: High Frequency Tests
    ['MIL-STD-750', 'Part 3', '3301', 'Small-signal, short-circuit, forward-current transfer ratio cutoff frequency', 'High Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3306.4', 'Small-signal, short-circuit forward-current transfer ratio', 'High Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3311', 'Maximum frequency of oscillation', 'High Frequency Tests'],
    ['MIL-STD-750', 'Part 3', '3320', 'Radio frequency (RF) power output, RF power gain, and collector efficiency', 'High Frequency Tests'],
    // 3401-3490: MOS Field-Effect Transistors (MOSFET)
    ['MIL-STD-750', 'Part 3', '3401.1', 'Breakdown voltage, gate-to-source', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3402.1', 'MOSFET gate equivalent series resistance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3403.1', 'Gate-to-source voltage or current', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3404', 'MOSFET threshold voltage', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3405.2', 'Drain-to-source on-state voltage', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3407.1', 'Breakdown voltage, drain-to-source', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3411.1', 'Gate reverse current', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3413.1', 'Drain current', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3415.1', 'Drain reverse current', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3421.1', 'Static drain-to-source on-state resistance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3423', 'Small-signal, drain-to-source on-state resistance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3431', 'Small-signal, common-source, short-circuit, input capacitance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3433', 'Small-signal, common-source, short-circuit, reverse transfer capacitance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3453', 'Small-signal, common-source, short-circuit, output admittance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3455', 'Small-signal, common-source, short-circuit, forward transadmittance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3457', 'Small-signal, common-source, short-circuit, reverse transfer admittance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3459', 'Pulse response Field-Effect Transistor (FET)', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3461', 'Small-signal, common-source, short-circuit, input admittance', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3469', 'Repetitive unclamped inductive switching (UIS)', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3470.2', 'Single pulse unclamped inductive switching (UIS)', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3471.3', 'Gate charge', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3472.2', 'Switching time test', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3473.1', 'Reverse recovery time (trr) and recovered charge (Qrr) for power MOSFET (drain-to-source) and power rectifiers with trr ≤ 100 ns', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3474.1', 'Safe operating area (SOA) for power MOSFETs or insulated gate bipolar transistors', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3475.2', 'Forward transconductance (pulsed dc method) of power MOSFETs or insulated gate bipolar transistors', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3476', 'Test procedure for measuring dv/dt during reverse recovery of power MOSFET transistors', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3477.1', 'Measurement of insulated gate bipolar transistor total switching losses and switching times', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3478', 'Power transistor electrical dose rate', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3479', 'Short-circuit withstand time', 'MOSFETs'],
    ['MIL-STD-750', 'Part 3', '3490', 'Clamped inductive switching safe operating area for MOS gated power transistors', 'MOSFETs'],
    // 3501-3575: Gallium Arsenide (GaAs) Transistors
    ['MIL-STD-750', 'Part 3', '3501', 'Breakdown voltage, drain-to-source', 'GaAs Transistors'],
    ['MIL-STD-750', 'Part 3', '3505', 'Maximum available gain of a GaAs Field Effect Transistor (FET)', 'GaAs Transistors'],
    ['MIL-STD-750', 'Part 3', '3510', '1 dB compression point of a GaAs Field Effect Transistor (FET)', 'GaAs Transistors'],
    ['MIL-STD-750', 'Part 3', '3570', 'GaAs field effect transistor (FET) forward gain (Mag S21)', 'GaAs Transistors'],
    ['MIL-STD-750', 'Part 3', '3575', 'Forward transconductance', 'GaAs Transistors'],

    // ==================== MIL-STD-750 PART 4 (4000-4999: Diode Electrical) ====================
    // 4000-4081: Diodes
    ['MIL-STD-750', 'Part 4', '4000', 'Condition for measurement of diode static parameters', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4001.1', 'Capacitance', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4011.4', 'Forward voltage', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4016.4', 'Reverse current leakage', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4021.2', 'Breakdown voltage (diodes)', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4022', 'Breakdown voltage (voltage regulators and voltage-reference diodes)', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4023.2', 'Scope display', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4026.4', 'Forward recovery voltage and time', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4031.5', 'Reverse recovery characteristics', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4036.1', 'Quality factor (Q) for voltage variable capacitance diodes', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4041.2', 'Rectification efficiency', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4046.1', 'Reverse current, average', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4051.3', 'Small-signal reverse breakdown impedance', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4056.2', 'Small-signal forward impedance', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4061.1', 'Stored charge', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4064.1', 'Inductive avalanche energy test for diodes', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4065', 'Peak reverse power test', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4066.5', 'Surge current and impulse clamp voltage', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4071.1', 'Temperature coefficient of breakdown voltage', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4076.1', 'Saturation current', 'Diodes'],
    ['MIL-STD-750', 'Part 4', '4081.4', 'Thermal resistance of diodes (forward voltage, switching method)', 'Diodes'],
    // 4101-4151: Microwave Diodes
    ['MIL-STD-750', 'Part 4', '4101.3', 'Conversion loss', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4102', 'Microwave diode capacitance', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4106', 'Detector power efficiency', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4111.1', 'Figure of merit (current sensitivity)', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4116.1', 'Intermediate frequency (IF) impedance', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4121.2', 'Output noise ratio', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4126.2', 'Overall noise figure and noise figure of the IF amplifier', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4131.1', 'Video resistance', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4136.1', 'Standing wave ratio (SWR)', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4141.1', 'Burnout by repetitive pulsing', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4146.1', 'Burnout by single pulse', 'Microwave Diodes'],
    ['MIL-STD-750', 'Part 4', '4151', 'Rectified microwave diode current', 'Microwave Diodes'],
    // 4201-4231: Thyristors (Controlled Rectifiers)
    ['MIL-STD-750', 'Part 4', '4201.2', 'Holding current', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4206.1', 'Forward blocking current', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4211.1', 'Reverse blocking current', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4216', 'Pulse response', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4219', 'Reverse gate current', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4221.1', 'Gate-trigger voltage', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4223', 'Gate-controlled turn-on time', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4224', 'Circuit-commutated turn-off time', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4225', 'Gate-controlled turn-off time', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4226.1', 'Forward on voltage', 'Thyristors'],
    ['MIL-STD-750', 'Part 4', '4231.2', 'Exponential rate of voltage rise', 'Thyristors'],
    // 4301-4331: Tunnel Diodes
    ['MIL-STD-750', 'Part 4', '4301', 'Junction capacitance', 'Tunnel Diodes'],
    ['MIL-STD-750', 'Part 4', '4306.1', 'Static characteristics of tunnel diodes', 'Tunnel Diodes'],
    ['MIL-STD-750', 'Part 4', '4316', 'Series inductance', 'Tunnel Diodes'],
    ['MIL-STD-750', 'Part 4', '4321', 'Negative resistance', 'Tunnel Diodes'],
    ['MIL-STD-750', 'Part 4', '4326', 'Series resistance', 'Tunnel Diodes'],
    ['MIL-STD-750', 'Part 4', '4331', 'Switching time', 'Tunnel Diodes'],

    // ==================== MIL-STD-750 PART 5 (5000-5999: Space Applications) ====================
    ['MIL-STD-750', 'Part 5', '5001.2', 'Wafer lot acceptance testing', '', 'Transferred to MIL-PRF-19500, Appendix D'],
    ['MIL-STD-750', 'Part 5', '5002', 'Capacitance voltage measurements to determine oxide quality'],
    ['MIL-STD-750', 'Part 5', '5010.1', 'Clean room and workstation airborne particle classification and measurement'],

    // ==================== MIL-STD-202 (100/200/300 Series: Electronic Component Parts) ====================
    // 100 Series: Environmental Tests
    ['MIL-STD-202', '100 Series', '101', 'Salt atmosphere (corrosion) (formerly salt spray)'],
    ['MIL-STD-202', '100 Series', '102', 'Temperature cycling (superseded by Method 107)', '', 'Cancelled — use MIL-STD-202-107'],
    ['MIL-STD-202', '100 Series', '103', 'Humidity (steady state)'],
    ['MIL-STD-202', '100 Series', '104', 'Immersion'],
    ['MIL-STD-202', '100 Series', '105', 'Barometric pressure (reduced)'],
    ['MIL-STD-202', '100 Series', '106', 'Moisture resistance'],
    ['MIL-STD-202', '100 Series', '107', 'Thermal shock'],
    ['MIL-STD-202', '100 Series', '108', 'Life (at elevated ambient temperature)'],
    ['MIL-STD-202', '100 Series', '109', 'Explosion'],
    ['MIL-STD-202', '100 Series', '110', 'Sand and dust'],
    ['MIL-STD-202', '100 Series', '111', 'Flammability (external flame)'],
    ['MIL-STD-202', '100 Series', '112', 'Seal'],
    // 200 Series: Physical Characteristics Tests
    ['MIL-STD-202', '200 Series', '201', 'Vibration'],
    ['MIL-STD-202', '200 Series', '202', 'Shock (specimens ≤ 4 lb) (superseded by Method 213)', '', 'Cancelled — use MIL-STD-202-213'],
    ['MIL-STD-202', '200 Series', '203', 'Random drop'],
    ['MIL-STD-202', '200 Series', '204', 'Vibration, high frequency'],
    ['MIL-STD-202', '200 Series', '205', 'Medium impact shock (superseded by Method 213)', '', 'Cancelled — use MIL-STD-202-213'],
    ['MIL-STD-202', '200 Series', '206', 'Life (rotational)'],
    ['MIL-STD-202', '200 Series', '207', 'High-impact shock'],
    ['MIL-STD-202', '200 Series', '208', 'Solderability'],
    ['MIL-STD-202', '200 Series', '209', 'Radiographic inspection'],
    ['MIL-STD-202', '200 Series', '210', 'Resistance to soldering heat'],
    ['MIL-STD-202', '200 Series', '211', 'Terminal strength'],
    ['MIL-STD-202', '200 Series', '212', 'Acceleration'],
    ['MIL-STD-202', '200 Series', '213', 'Shock (specified pulse)'],
    ['MIL-STD-202', '200 Series', '214', 'Random vibration'],
    ['MIL-STD-202', '200 Series', '215', 'Resistance to solvents'],
    ['MIL-STD-202', '200 Series', '216', 'Resistance to solder wave heat (superseded by Method 210)', '', 'Cancelled — use MIL-STD-202-210'],
    ['MIL-STD-202', '200 Series', '217', 'Particle impact noise detection (PIND)'],
    // 300 Series: Electrical Characteristics Tests
    ['MIL-STD-202', '300 Series', '301', 'Dielectric withstanding voltage (DWV)'],
    ['MIL-STD-202', '300 Series', '302', 'Insulation resistance'],
    ['MIL-STD-202', '300 Series', '303', 'DC resistance'],
    ['MIL-STD-202', '300 Series', '304', 'Resistance-temperature characteristic'],
    ['MIL-STD-202', '300 Series', '305', 'Capacitance'],
    ['MIL-STD-202', '300 Series', '306', 'Quality factor (Q)'],
    ['MIL-STD-202', '300 Series', '307', 'Contact resistance'],
    ['MIL-STD-202', '300 Series', '308', 'Current-noise test for fixed resistors'],
    ['MIL-STD-202', '300 Series', '309', 'Voltage coefficient of resistance determination procedure'],
    ['MIL-STD-202', '300 Series', '310', 'Contact-chatter monitoring'],
    ['MIL-STD-202', '300 Series', '311', 'Life, low level switching'],
    ['MIL-STD-202', '300 Series', '312', 'Intermediate current switching']
  ];

  // Build lookup map of parts by standard + partId
  var partLookup = {};
  MIL_TEST_METHOD_STANDARDS.forEach(function (std) {
    partLookup[std.id] = {};
    std.parts.forEach(function (part) {
      partLookup[std.id][part.id] = part;
    });
  });

  var MIL_TEST_METHODS = RAW_METHODS.map(function (row) {
    var stdId = row[0];
    var partId = row[1];
    var method = row[2];
    var title = row[3];
    var subGroup = row[4] || '';
    var note = row[5] || '';
    var partInfo = (partLookup[stdId] && partLookup[stdId][partId]) || {};
    var baseMethod = String(method).split('.')[0];
    return {
      standard: stdId,
      part: partId,
      partLabel: partInfo.label || partId,
      subGroup: subGroup,
      method: method,
      baseMethod: baseMethod,
      title: title,
      pdfFile: partInfo.pdfFile || '',
      url: partInfo.url || '',
      isDirectPdf: Boolean(partInfo.isDirectPdf),
      note: note,
      citation: stdId === 'MIL-STD-202'
        ? 'MIL-STD-202-' + baseMethod
        : stdId + ' Method ' + method
    };
  });

  var payload = {
    STANDARDS: MIL_TEST_METHOD_STANDARDS,
    METHODS: MIL_TEST_METHODS
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = payload;
  } else {
    root.MilSpecTestMethods = payload;
  }
})(typeof window !== 'undefined' ? window : globalThis);
