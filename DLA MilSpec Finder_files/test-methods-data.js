(function (root) {
  'use strict';

  var DLA_DOCS_BASE = 'https://weaponssupportapps.dla.mil/Downloads/MilSpec/Docs/';
  var DLA_LIST_BASE = 'https://weaponssupportapps.dla.mil/Programs/MilSpec/ListDocs.aspx?BasicDoc=';
  var ASSIST_810H_URL = 'https://quicksearch.dla.mil/qsDocDetails.aspx?ident_number=35978';
  var ASSIST_461G_URL = 'https://quicksearch.dla.mil/qsdocdetails.aspx?ident_number=35789';
  var RTCA_DO160G_URL = 'https://www.rtca.org/do-160/';

  var MIL_TEST_METHOD_STANDARDS = [
    {
      id: 'MIL-STD-883',
      title: 'Test Method Standard — Microcircuits',
      revision: 'Rev L (Parts 1–5)',
      sourceLinkLabel: 'DLA MIL-STD-883 page',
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
      sourceLinkLabel: 'DLA MIL-STD-750 page',
      dlaPageUrl: DLA_LIST_BASE + 'MIL-STD-750',
      mainPdfUrl: DLA_DOCS_BASE + 'MIL-STD-750/std750.pdf',
      parts: [
        {
          id: 'Part 1',
          range: '1000–1999',
          label: 'Part 1: Environmental (1000–1999)',
          pdfFile: 'std750part1.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750part1.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 2',
          range: '2000–2999',
          label: 'Part 2: Mechanical (2000–2999)',
          pdfFile: 'std750part2.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750part2.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 3',
          range: '3000–3999',
          label: 'Part 3: Transistor Electrical (3000–3999)',
          pdfFile: 'std750part3.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750part3.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 4',
          range: '4000–4999',
          label: 'Part 4: Diode Electrical (4000–4999)',
          pdfFile: 'std750part4.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750part4.pdf',
          isDirectPdf: true
        },
        {
          id: 'Part 5',
          range: '5000–5999',
          label: 'Part 5: Space Applications (5000–5999)',
          pdfFile: 'std750part5.pdf',
          url: DLA_DOCS_BASE + 'MIL-STD-750/std750part5.pdf',
          isDirectPdf: true
        }
      ]
    },
    {
      id: 'MIL-STD-202',
      title: 'Test Method Standard — Electronic and Electrical Component Parts',
      revision: 'Rev H / J (Individual Method Parts)',
      sourceLinkLabel: 'DLA MIL-STD-202 page',
      dlaPageUrl: DLA_LIST_BASE + 'MIL-STD-202',
      mainPdfUrl: DLA_LIST_BASE + 'MIL-STD-202',
      parts: [
        {
          id: '100 Series',
          range: '101–112',
          label: '100 Series: Environmental (101–112)',
          pdfFile: 'DLA MIL-STD-202',
          actionLabel: 'DLA 202 list ↗',
          url: DLA_LIST_BASE + 'MIL-STD-202',
          isDirectPdf: false
        },
        {
          id: '200 Series',
          range: '201–217',
          label: '200 Series: Physical Characteristics (201–217)',
          pdfFile: 'DLA MIL-STD-202',
          actionLabel: 'DLA 202 list ↗',
          url: DLA_LIST_BASE + 'MIL-STD-202',
          isDirectPdf: false
        },
        {
          id: '300 Series',
          range: '301–312',
          label: '300 Series: Electrical Characteristics (301–312)',
          pdfFile: 'DLA MIL-STD-202',
          actionLabel: 'DLA 202 list ↗',
          url: DLA_LIST_BASE + 'MIL-STD-202',
          isDirectPdf: false
        }
      ]
    },
    {
      id: 'MIL-STD-810H',
      title: 'Environmental Engineering Considerations and Laboratory Tests',
      revision: 'Rev H w/Change 1 (29 Methods)',
      sourceLinkLabel: 'ASSIST MIL-STD-810H record',
      dlaPageUrl: ASSIST_810H_URL,
      mainPdfUrl: ASSIST_810H_URL,
      parts: [
        {
          id: 'Climatic & Atmospheric',
          range: '500–512, 518, 521, 524',
          label: 'Climatic & Atmospheric (500–512, 518, 521, 524)',
          pdfFile: 'ASSIST MIL-STD-810H',
          actionLabel: 'ASSIST 810H ↗',
          url: ASSIST_810H_URL,
          isDirectPdf: false
        },
        {
          id: 'Dynamic & Mechanical',
          range: '513–517, 519, 522, 525–528',
          label: 'Dynamic & Mechanical (513–517, 519, 522, 525–528)',
          pdfFile: 'ASSIST MIL-STD-810H',
          actionLabel: 'ASSIST 810H ↗',
          url: ASSIST_810H_URL,
          isDirectPdf: false
        },
        {
          id: 'Combined Environments',
          range: '520, 523',
          label: 'Combined Environments (520, 523)',
          pdfFile: 'ASSIST MIL-STD-810H',
          actionLabel: 'ASSIST 810H ↗',
          url: ASSIST_810H_URL,
          isDirectPdf: false
        }
      ]
    },
    {
      id: 'MIL-STD-461G',
      title: 'Requirements for the Control of Electromagnetic Interference Characteristics of Subsystems and Equipment',
      revision: 'Rev G (19 Requirements)',
      sourceLinkLabel: 'ASSIST MIL-STD-461G record',
      dlaPageUrl: ASSIST_461G_URL,
      mainPdfUrl: ASSIST_461G_URL,
      parts: [
        {
          id: 'Conducted Emissions',
          range: 'CE101–CE106',
          label: 'Conducted Emissions (CE101–CE106)',
          pdfFile: 'ASSIST MIL-STD-461G',
          actionLabel: 'ASSIST 461G ↗',
          url: ASSIST_461G_URL,
          isDirectPdf: false
        },
        {
          id: 'Conducted Susceptibility',
          range: 'CS101–CS118',
          label: 'Conducted Susceptibility (CS101–CS118)',
          pdfFile: 'ASSIST MIL-STD-461G',
          actionLabel: 'ASSIST 461G ↗',
          url: ASSIST_461G_URL,
          isDirectPdf: false
        },
        {
          id: 'Radiated Emissions',
          range: 'RE101–RE103',
          label: 'Radiated Emissions (RE101–RE103)',
          pdfFile: 'ASSIST MIL-STD-461G',
          actionLabel: 'ASSIST 461G ↗',
          url: ASSIST_461G_URL,
          isDirectPdf: false
        },
        {
          id: 'Radiated Susceptibility',
          range: 'RS101–RS105',
          label: 'Radiated Susceptibility (RS101–RS105)',
          pdfFile: 'ASSIST MIL-STD-461G',
          actionLabel: 'ASSIST 461G ↗',
          url: ASSIST_461G_URL,
          isDirectPdf: false
        }
      ]
    },
    {
      id: 'RTCA DO-160G',
      title: 'Environmental Conditions and Test Procedures for Airborne Equipment (EUROCAE ED-14G)',
      revision: 'Rev G w/Change 1 (Sections 4–26)',
      sourceLinkLabel: 'RTCA DO-160G page',
      dlaPageUrl: RTCA_DO160G_URL,
      mainPdfUrl: RTCA_DO160G_URL,
      parts: [
        {
          id: 'Climatic & Fluid',
          range: 'Sections 4–6, 10–14, 24',
          label: 'Climatic & Fluid (Sections 4–6, 10–14, 24)',
          pdfFile: 'RTCA DO-160G',
          actionLabel: 'RTCA DO-160G ↗',
          url: RTCA_DO160G_URL,
          isDirectPdf: false
        },
        {
          id: 'Mechanical',
          range: 'Sections 7–8',
          label: 'Mechanical (Sections 7–8)',
          pdfFile: 'RTCA DO-160G',
          actionLabel: 'RTCA DO-160G ↗',
          url: RTCA_DO160G_URL,
          isDirectPdf: false
        },
        {
          id: 'Electrical Power & EMC',
          range: 'Sections 15–21, 25',
          label: 'Electrical Power & EMC (Sections 15–21, 25)',
          pdfFile: 'RTCA DO-160G',
          actionLabel: 'RTCA DO-160G ↗',
          url: RTCA_DO160G_URL,
          isDirectPdf: false
        },
        {
          id: 'Lightning & Hazard',
          range: 'Sections 9, 22–23, 26',
          label: 'Lightning & Hazard (Sections 9, 22–23, 26)',
          pdfFile: 'RTCA DO-160G',
          actionLabel: 'RTCA DO-160G ↗',
          url: RTCA_DO160G_URL,
          isDirectPdf: false
        }
      ]
    }
  ];

  // Compact rows: [standardId, partId, methodNumber, title, subGroup?, note?, conditions?]
  var RAW_METHODS = [
    // ==================== MIL-STD-883 PART 1 (1000-1999: Environmental) ====================
    ['MIL-STD-883', 'Part 1', '1001', 'Barometric pressure, reduced (altitude operation)'],
    ['MIL-STD-883', 'Part 1', '1002', 'Immersion'],
    ['MIL-STD-883', 'Part 1', '1003', 'Insulation resistance'],
    ['MIL-STD-883', 'Part 1', '1004.7', 'Moisture resistance', '', '', '10 cycles (24 hr/cycle), 25 °C to 65 °C, 80–98% RH w/sub-cycles'],
    ['MIL-STD-883', 'Part 1', '1005.11', 'Steady state life', '', '', '1,000 hr min @ 125 °C (or accelerated per time-temp regression)'],
    ['MIL-STD-883', 'Part 1', '1006', 'Intermittent life'],
    ['MIL-STD-883', 'Part 1', '1007.1', 'Agree life'],
    ['MIL-STD-883', 'Part 1', '1008.2', 'Stabilization bake', '', '', 'Cond C: 150 °C, 24 hr min (A: 75 °C · B: 125 °C · D: 200 °C · E: 250 °C · F: 300 °C)'],
    ['MIL-STD-883', 'Part 1', '1009.8', 'Salt atmosphere (corrosion)', '', '', 'Cond A: 24 hr · B: 48 hr · C: 96 hr · D: 240 hr (5% NaCl @ 35 °C)'],
    ['MIL-STD-883', 'Part 1', '1010.9', 'Temperature cycling', '', '', 'Air-to-air ≥10 cycles · Cond C default: −65/+150 °C (A: −55/+85 · B: −55/+125 · D: −65/+200 · F: −65/+175)'],
    ['MIL-STD-883', 'Part 1', '1011.10', 'Thermal shock', '', '', 'Liquid-to-liquid ≥15 cycles · Cond A: 0/+100 °C · B: −55/+125 °C · C: −65/+150 °C (<10 s transfer)'],
    ['MIL-STD-883', 'Part 1', '1012.1', 'Thermal characteristics'],
    ['MIL-STD-883', 'Part 1', '1013', 'Dew point'],
    ['MIL-STD-883', 'Part 1', '1014.19', 'Seal (fine & gross leak hermeticity)', '', '', 'Cond A1/A2/A4/A5: He fine leak · B: Kr-85 · C1/C3: perfluorocarbon gross · D: dye · E: optical/weight'],
    ['MIL-STD-883', 'Part 1', '1015.12', 'Burn-in test', '', '', 'Class B/Q: 160 hr @ 125 °C · Class S/V: 240 hr @ 125 °C (Cond A–F bias)'],
    ['MIL-STD-883', 'Part 1', '1016.2', 'Life/reliability characterization tests'],
    ['MIL-STD-883', 'Part 1', '1017.3', 'Neutron irradiation'],
    ['MIL-STD-883', 'Part 1', '1018.10', 'Internal gas analysis (RGA / IGA)', '', '', 'Max 5,000 ppmv H₂O inside hermetic cavity (mass spectrometry)'],
    ['MIL-STD-883', 'Part 1', '1019.9', 'Ionizing radiation (total dose) test procedure', '', '', 'Co-60 TID: Cond A (50–300 rad(Si)/s) · Cond D ELDRS (≤10 mrad(Si)/s)'],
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
    ['MIL-STD-883', 'Part 2', '2001.4', 'Constant acceleration', '', '', '1 min/axis (Y1 screen) · Cond E default: 30,000 g (A: 5k · B: 10k · C: 15k · D: 20k · F: 50k · G: 75k · H: 100k · J: 125k g)'],
    ['MIL-STD-883', 'Part 2', '2002.5', 'Mechanical shock', '', '', '5 pulses/axis half-sine · Cond B default: 1,500 g/0.5 ms (A: 500 g/1.0 ms · C: 3k g/0.3 ms · E: 10k g/0.2 ms · G: 30k g/0.12 ms)'],
    ['MIL-STD-883', 'Part 2', '2003.14', 'Solderability', '', '', '8 hr steam age + 245 °C SnPb dip (≥95% continuous solder coverage)'],
    ['MIL-STD-883', 'Part 2', '2004.7', 'Lead integrity', '', '', 'Cond A: Tension · B1/B2: Bending fatigue · C: Torque · D: Cohesiveness (pad/lead)'],
    ['MIL-STD-883', 'Part 2', '2005.2', 'Vibration fatigue'],
    ['MIL-STD-883', 'Part 2', '2006.1', 'Vibration noise'],
    ['MIL-STD-883', 'Part 2', '2007.3', 'Vibration, variable frequency', '', '', '20–2,000 Hz sweep · Cond A: 20 g · Cond B: 50 g · Cond C: 70 g peak'],
    ['MIL-STD-883', 'Part 2', '2008.1', 'Visual and mechanical'],
    ['MIL-STD-883', 'Part 2', '2009.16', 'External visual', '', '', '100% screening at 1.5X–3X and 10X–20X magnification'],
    ['MIL-STD-883', 'Part 2', '2010.14', 'Internal visual (monolithic)', '', '', 'Cond A: Class S/V (space) · Cond B: Class B/Q (military) pre-cap inspection'],
    ['MIL-STD-883', 'Part 2', '2011.10', 'Bond strength (destructive bond pull test)', '', '', 'Cond C/D: Wire pull (Au/Al) · Cond F/G/H: Flip-chip / beam lead / TAB'],
    ['MIL-STD-883', 'Part 2', '2012.11', 'Radiography', '', '', '100% Class S/V X-ray screening (die attach voids, wire sweep, loose particles)'],
    ['MIL-STD-883', 'Part 2', '2013.1', 'Internal visual inspection for DPA'],
    ['MIL-STD-883', 'Part 2', '2014', 'Internal visual and mechanical'],
    ['MIL-STD-883', 'Part 2', '2015.14', 'Resistance to solvents'],
    ['MIL-STD-883', 'Part 2', '2016', 'Physical dimensions'],
    ['MIL-STD-883', 'Part 2', '2017.14', 'Internal visual (hybrid)', '', '', 'Class H & Class K pre-cap hybrid/MCM visual inspection'],
    ['MIL-STD-883', 'Part 2', '2018.6', 'Scanning electron microscope (SEM) inspection of metallization'],
    ['MIL-STD-883', 'Part 2', '2019.11', 'Die shear strength', '', '', 'Destructive shear vs. die area (Group B / DPA verification)'],
    ['MIL-STD-883', 'Part 2', '2020.9', 'Particle impact noise detection (PIND) test', '', '', 'Cond A: 20 g peak @ 40–250 Hz + co-test shock pulses (100% Class S/V)'],
    ['MIL-STD-883', 'Part 2', '2021.3', 'Glassivation layer integrity'],
    ['MIL-STD-883', 'Part 2', '2022.3', 'Wetting balance solderability'],
    ['MIL-STD-883', 'Part 2', '2023.8', 'Nondestructive bond pull', '', '', '100% Class S/V wire-bond proof load (no lifted/broken wires)'],
    ['MIL-STD-883', 'Part 2', '2024.2', 'Lid torque for glass-frit-sealed packages'],
    ['MIL-STD-883', 'Part 2', '2025.4', 'Adhesion of lead finish'],
    ['MIL-STD-883', 'Part 2', '2026', 'Random vibration', '', '', '20–2,000 Hz, 15 min/axis · Cond I-A (5.35 Grms) to I-K (53.79 Grms)'],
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
    ['MIL-STD-883', 'Part 3', '3015.9', 'Electrostatic discharge sensitivity (ESD) classification', '', '', 'HBM (100 pF / 1.5 kΩ): Class 0 (<250 V) · 1A (250–499 V) · 1B (500–999 V) · 1C (1–1.99 kV) · 2 (2–3.99 kV) · 3A (4–7.99 kV) · 3B (≥8 kV)'],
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
    ['MIL-STD-883', 'Part 5', '5004.13', 'Screening procedures', '', '', '100% screening flow: Class B (QML-Q/M) vs. Class S (QML-V spaceflight)'],
    ['MIL-STD-883', 'Part 5', '5005.17', 'Qualification and quality conformance procedures', '', '', 'Groups A (electrical), B (mech/const), C (die life), D (package env/mech), E (RHA)'],
    ['MIL-STD-883', 'Part 5', '5006', 'Limit testing'],
    ['MIL-STD-883', 'Part 5', '5007.8', 'Wafer lot acceptance', '', '', 'Required for Class S/V: wafer thickness, SEM, glassivation, bondability'],
    ['MIL-STD-883', 'Part 5', '5008.9', 'Test procedures for hybrid and multichip microcircuits'],
    ['MIL-STD-883', 'Part 5', '5009.1', 'Destructive physical analysis (DPA)', '', '', 'Lot teardown: X-ray, IGA, hermeticity, decap, internal visual, bond pull, die shear, SEM'],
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
    ['MIL-STD-750', 'Part 1', '1019.5', 'Steady-state total dose irradiation procedure', '', '', 'Co-60 TID: Cond A (50–300 rad(Si)/s) · Cond D ELDRS (≤10 mrad(Si)/s)'],
    ['MIL-STD-750', 'Part 1', '1020.4', 'Electrostatic discharge sensitivity (ESD) classification', '', '', 'Discrete HBM ESD sensitivity classification (Class 0–3B)'],
    ['MIL-STD-750', 'Part 1', '1021.3', 'Moisture resistance'],
    ['MIL-STD-750', 'Part 1', '1022.6', 'Resistance to solvents'],
    ['MIL-STD-750', 'Part 1', '1026.5', 'Steady-state operation life', '', '', '1,000 hr min qualification life test (MIL-PRF-19500 Group C)'],
    ['MIL-STD-750', 'Part 1', '1027.3', 'Steady-state operation life (sample plan)'],
    ['MIL-STD-750', 'Part 1', '1031.5', 'High-temperature life (nonoperating)'],
    ['MIL-STD-750', 'Part 1', '1032.2', 'High-temperature (nonoperating) life (sample plan)'],
    ['MIL-STD-750', 'Part 1', '1033', 'Reverse voltage leakage stability'],
    ['MIL-STD-750', 'Part 1', '1036.3', 'Intermittent operation life'],
    ['MIL-STD-750', 'Part 1', '1037.3', 'Intermittent operation life (sample plan)'],
    ['MIL-STD-750', 'Part 1', '1038.5', 'Burn-in (for diodes, rectifiers, and zeners)', '', '', 'Cond A (HTRB) / Cond B (power): 96–160 hr JANTX/V · 240 hr JANS'],
    ['MIL-STD-750', 'Part 1', '1039.4', 'Burn-in (for transistors)', '', '', 'Cond A (HTRB) / Cond B (operating): 160 hr JANTX/V · 240 hr JANS'],
    ['MIL-STD-750', 'Part 1', '1040', 'Burn-in (for thyristors (controlled rectifiers))'],
    ['MIL-STD-750', 'Part 1', '1041.4', 'Salt atmosphere (corrosion)'],
    ['MIL-STD-750', 'Part 1', '1042.4', 'Burn-in and life test for power MOSFETs or insulated gate bipolar transistors (IGBT)', '', '', 'Cond A (HTRB) / Cond B (HTGB): JANTX/V 160 hr · JANS 240 hr · Life 1,000 hr'],
    ['MIL-STD-750', 'Part 1', '1046.3', 'Salt spray (corrosion)'],
    ['MIL-STD-750', 'Part 1', '1048.1', 'Blocking life'],
    ['MIL-STD-750', 'Part 1', '1049', 'Blocking life (sample plan)'],
    ['MIL-STD-750', 'Part 1', '1051.8', 'Temperature cycling (air to air)', '', '', 'Cond C default: −65 °C to +150 °C (≥20 cycles JANTX/V/S · 100 cycles QCI)'],
    ['MIL-STD-750', 'Part 1', '1054.1', 'Potted environment stress test'],
    ['MIL-STD-750', 'Part 1', '1055.1', 'Monitored mission temperature cycle'],
    ['MIL-STD-750', 'Part 1', '1056.8', 'Thermal shock (liquid to liquid)', '', '', 'Cond A: 0/+100 °C · Cond B: −55/+125 °C · Cond C: −65/+150 °C'],
    ['MIL-STD-750', 'Part 1', '1057.1', 'Resistance to glass cracking'],
    ['MIL-STD-750', 'Part 1', '1061.1', 'Temperature measurement, case and stud'],
    ['MIL-STD-750', 'Part 1', '1066.1', 'Dew point'],
    ['MIL-STD-750', 'Part 1', '1071.11', 'Hermetic seal', '', '', 'Cond H/G: He/Kr-85 fine leak · Cond C/D/E: gross leak bubble/dye'],
    ['MIL-STD-750', 'Part 1', '1080.1', 'Single-event burnout (SEB) and single-event gate rupture (SEGR)', '', '', 'Heavy-ion SEE safe-operating-area test for space power MOSFETs'],
    ['MIL-STD-750', 'Part 1', '1081', 'Dielectric withstanding voltage'],

    // ==================== MIL-STD-750 PART 2 (2000-2999: Mechanical) ====================
    ['MIL-STD-750', 'Part 2', '2005.2', 'Axial lead tensile test'],
    ['MIL-STD-750', 'Part 2', '2006', 'Constant acceleration', '', '', '20,000 g (typical) Y1 orientation, 1 min (100% JANTX/V/S cavity discretes)'],
    ['MIL-STD-750', 'Part 2', '2016.2', 'Shock', '', '', '1,500 g peak, 0.5 ms half-sine, 5 pulses/axis (typical)'],
    ['MIL-STD-750', 'Part 2', '2017.3', 'Die attach integrity'],
    ['MIL-STD-750', 'Part 2', '2026.11', 'Solderability'],
    ['MIL-STD-750', 'Part 2', '2031.4', 'Resistance to soldering heat'],
    ['MIL-STD-750', 'Part 2', '2036.5', 'Terminal strength'],
    ['MIL-STD-750', 'Part 2', '2037.1', 'Bond strength (destructive bond pull test)'],
    ['MIL-STD-750', 'Part 2', '2038', 'Surface mount end cap bond integrity'],
    ['MIL-STD-750', 'Part 2', '2046.2', 'Vibration fatigue'],
    ['MIL-STD-750', 'Part 2', '2051.1', 'Vibration noise'],
    ['MIL-STD-750', 'Part 2', '2052.5', 'Particle impact noise detection (PIND) test', '', '', 'Cond A: 20 g peak @ 40–250 Hz + shock pulses (100% JANS cavity packages)'],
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
    ['MIL-STD-202', '300 Series', '312', 'Intermediate current switching'],

    // ==================== MIL-STD-810H w/Change 1 (29 Environmental Test Methods) ====================
    ['MIL-STD-810H', 'Climatic & Atmospheric', '500.6', 'Low Pressure (Altitude)', '', '', 'Proc I: Storage/Air Transport · II: Operation · III: Rapid Decompression · IV: Explosive Decompression'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '501.7', 'High Temperature', '', '', 'Proc I: Storage (induced) · II: Operation · III: Tactical-Standby to Operational'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '502.7', 'Low Temperature', '', '', 'Proc I: Storage · II: Operation · III: Manipulation'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '503.7', 'Temperature Shock', '', '', 'Proc I-A (1-way) · I-B (1 cycle) · I-C (multi-cycle) · I-D (shocks to/from controlled ambient)'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '504.3', 'Contamination by Fluids', '', '', 'Jet fuel, hydraulic fluid, de-icing fluid, lubricants, cleaning solvents'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '505.7', 'Solar Radiation (Sunshine)', '', '', 'Proc I: Cycling (thermal heating, up to 1,120 W/m²) · Proc II: Steady State (actinic degradation)'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '506.6', 'Rain', '', '', 'Proc I: Rain and Blowing Rain · II: Exaggerated · III: Drip'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '507.6', 'Humidity', '', '', 'Proc I: Induced/Natural Cycles (B1/B2/B3) · Proc II: Aggravated (10×24 hr, 30–60 °C, 95% RH)'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '508.8', 'Fungus', '', '', '28-day incubation @ 30 °C, ≥95% RH with mixed fungal spore groups'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '509.8', 'Salt Fog / Corrosive Environments', '', '', 'Updated in Change 1 · 5% NaCl fog @ 35 °C (typical 48 hr wet / 48 hr dry cycles)'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '510.7', 'Sand and Dust', '', '', 'Proc I: Blowing Dust (<150 µm, 1.5–8.9 m/s) · Proc II: Blowing Sand (150–850 µm, 18–29 m/s)'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '511.7', 'Explosive Atmosphere', '', '', 'Proc I: Operation in Explosive Atmosphere (n-hexane/air) · Proc II: Explosion Containment'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '512.6', 'Immersion', '', '', 'Proc I: Immersion (1 m min depth) · Proc II: Fording'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '513.8', 'Acceleration', '', '', 'Proc I: Structural · II: Operational · III: Crash Hazard Acceleration'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '514.8', 'Vibration', '', '', 'Proc I: General (Cat 4–24: truck, aircraft, jet, helo, minimum integrity) · II: Loose Cargo · III: Large Assembly · IV: Assembled Aircraft Store'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '515.8', 'Acoustic Noise', '', '', 'Proc I: Uniform Intensity (Diffuse Field) · II: Grazing Incidence · III: Cavity Resonance'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '516.8', 'Shock', '', '', 'Proc I: Functional · II: Transportation · III: Fragility · IV: Transit Drop · V: Crash Hazard · VI: Bench Handling · VII: Pendulum · VIII: Catapult/Arrested Landing'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '517.3', 'Pyroshock', '', '', 'Proc I–V: Near-field (>10 kHz), Mid-field (3–10 kHz), Far-field (<10 kHz) SRS testing'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '518.2', 'Acidic Atmosphere', '', '', 'pH 4.18 acidic spray cycles (2 hr spray + 22 hr storage) for industrial/coastal corrosion'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '519.8', 'Gunfire Shock', '', '', 'Proc I: Measured TWR · II: Spectral Design · III: Repetitive SRS pulses'],
    ['MIL-STD-810H', 'Combined Environments', '520.5', 'Combined Environments (Temperature, Humidity, Vibration, and Altitude)', '', '', 'Proc I–III: Simultaneous climatic + altitude + vibration aircraft/flight profiles'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '521.4', 'Icing/Freezing Rain', '', '', 'Glaze ice accumulation (6 mm, 13 mm, 37 mm, 75 mm thicknesses)'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '522.2', 'Ballistic Shock', '', '', 'Proc I–VI: High-energy armor/hull impact & lightweight/medium-weight shock machines'],
    ['MIL-STD-810H', 'Combined Environments', '523.4', 'Vibro-Acoustic/Temperature', '', '', 'External aircraft stores captive-carry combined acoustic, vibration & thermal profiles'],
    ['MIL-STD-810H', 'Climatic & Atmospheric', '524.1', 'Freeze / Thaw', '', '', 'Proc I: Diurnal Cycling · II: Fogging · III: Rapid Temperature Change'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '525.2', 'Time Waveform Replication', '', '', 'Updated in Change 1 · Proc I: Measured Time History · II: Synthetic Time History'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '526.2', 'Rail Impact', '', '', 'Updated in Change 1 · Railcar humping/coupling longitudinal impact loads'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '527.2', 'Multi-Exciter Test', '', '', 'Updated in Change 1 · Proc I–V: Multi-axis / MDOF synchronized shaker testing'],
    ['MIL-STD-810H', 'Dynamic & Mechanical', '528.1', 'Mechanical Vibrations of Shipboard Equipment (Type I - Environmental and Type II - Internally Excited)', '', '', '4–33 Hz / 50 Hz shipboard vibration (incorporates MIL-STD-167-1A)'],

    // ==================== MIL-STD-461G (19 EMI / EMC Requirements) ====================
    ['MIL-STD-461G', 'Conducted Emissions', 'CE101', 'Conducted emissions, audio frequency currents, power leads', '', '', '30 Hz to 10 kHz · Power leads (navy, army aircraft, submarine, space)'],
    ['MIL-STD-461G', 'Conducted Emissions', 'CE102', 'Conducted emissions, radio frequency potential, power leads', '', '', '10 kHz to 10 MHz · Measured via 50 µH LISN on all primary power leads'],
    ['MIL-STD-461G', 'Conducted Emissions', 'CE106', 'Conducted emissions, antenna port', '', '', '10 kHz to 40 GHz · Transmitter/receiver/amplifier antenna terminals'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS101', 'Conducted susceptibility, power leads', '', '', '30 Hz to 150 kHz · Audio/ripple voltage injection on AC/DC power leads'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS103', 'Conducted susceptibility, antenna port, intermodulation', '', '', '15 kHz to 10 GHz · Receiver front-end intermodulation immunity'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS104', 'Conducted susceptibility, antenna port, rejection of undesired signals', '', '', '30 Hz to 20 GHz · Out-of-band spurious signal rejection'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS105', 'Conducted susceptibility, antenna port, cross modulation', '', '', '30 Hz to 20 GHz · Receiver cross-modulation immunity'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS109', 'Conducted susceptibility, structure current', '', '', '60 Hz to 100 kHz · Hull/structure ground-return current (navy/submarine)'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS114', 'Conducted susceptibility, bulk cable injection', '', '', '10 kHz to 200 MHz (to 400 MHz Navy) · Curves 1–5 BCI RF current injection'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS115', 'Conducted susceptibility, bulk cable injection, impulse excitation', '', '', '5 A square pulse (≤2 ns rise, 30 ns width) @ 30 Hz rep rate, 1 min/bundle'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS116', 'Conducted susceptibility, damped sinusoidal transients, cables and power leads', '', '', '10 kHz to 100 MHz · Damped sine pulses (Q = 15 ±5) up to 10 A peak'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS117', 'Conducted susceptibility, lightning induced transients, cables and power leads', '', '', 'Added in Rev G · Multiple stroke & multiple burst lightning waveforms (WF 1–5)'],
    ['MIL-STD-461G', 'Conducted Susceptibility', 'CS118', 'Personnel borne electrostatic discharge (ESD)', '', '', 'Added in Rev G · 150 pF / 330 Ω: ±2/±4/±8 kV contact · ±2/±4/±8/±15 kV air'],
    ['MIL-STD-461G', 'Radiated Emissions', 'RE101', 'Radiated emissions, magnetic field', '', '', '30 Hz to 100 kHz · 7 cm loop sensor (navy, army aircraft, space)'],
    ['MIL-STD-461G', 'Radiated Emissions', 'RE102', 'Radiated emissions, electric field', '', '', '10 kHz to 18 GHz · 1 m test distance (rod, biconical, horn antennas)'],
    ['MIL-STD-461G', 'Radiated Emissions', 'RE103', 'Radiated emissions, antenna spurious and harmonic outputs', '', '', '10 kHz to 40 GHz · Alternate to CE106 for systems with integral antennas'],
    ['MIL-STD-461G', 'Radiated Susceptibility', 'RS101', 'Radiated susceptibility, magnetic field', '', '', '30 Hz to 100 kHz · 5 cm radiating loop (navy, army aircraft, submarine)'],
    ['MIL-STD-461G', 'Radiated Susceptibility', 'RS103', 'Radiated susceptibility, electric field', '', '', '2 MHz to 40 GHz · 10–200 V/m E-field illumination (platform-dependent)'],
    ['MIL-STD-461G', 'Radiated Susceptibility', 'RS105', 'Radiated susceptibility, transient electromagnetic field', '', '', 'HEMP/EMP double-exponential pulse: 50 kV/m peak, 1.8–2.8 ns rise, 23 ns FWHM'],

    // ==================== RTCA DO-160G / EUROCAE ED-14G (23 Test Sections: 4–26) ====================
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 4', 'Temperature and Altitude', '', '', 'Cat A1–F3: Ground survival/operating temp, altitude (up to 70,000 ft), decompression, overpressure'],
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 5', 'Temperature Variation', '', '', 'Cat A (≥10 °C/min) · Cat B (≥5 °C/min) · Cat C (≥2 °C/min) · Cat S1/S2 thermal shock'],
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 6', 'Humidity', '', '', 'Cat A: Standard (48 hr) · Cat B: Severe (240 hr) · Cat C: External (240 hr, 95% RH)'],
    ['RTCA DO-160G', 'Mechanical', 'Section 7', 'Operational Shocks and Crash Safety', '', '', 'Cat A/B/C/D/E: 6 g / 11 ms operational · 20 g / 11 ms crash safety impulse & sustained'],
    ['RTCA DO-160G', 'Mechanical', 'Section 8', 'Vibration', '', '', 'Cat S (standard sine/random), Cat R (robust), Cat U/U2 (unknown/helo), Cat H/Z (high-level)'],
    ['RTCA DO-160G', 'Lightning & Hazard', 'Section 9', 'Explosion Proofness', '', '', 'Cat E/H: Operation in flammable fuel-vapor atmosphere without ignition'],
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 10', 'Waterproofness', '', '', 'Cat Y (condensing), Cat W (drip), Cat R (spray), Cat S (continuous stream)'],
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 11', 'Fluids Susceptibility', '', '', 'Cat F (spray) & Cat S (immersion): aviation fuels, hydraulic fluids, de-icers, solvents'],
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 12', 'Sand and Dust', '', '', 'Cat D (blowing dust) & Cat S (blowing sand and dust)'],
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 13', 'Fungus Resistance', '', '', 'Cat F: 28-day fungal spore growth resistance'],
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 14', 'Salt Fog', '', '', 'Cat S (48 hr exposure + 48 hr dry) · Cat T (severe alternating cycles)'],
    ['RTCA DO-160G', 'Electrical Power & EMC', 'Section 15', 'Magnetic Effect', '', '', 'Cat Z/A/B/C/D: Compass deflection distance (<0.3 m to >3 m for 1° deflection)'],
    ['RTCA DO-160G', 'Electrical Power & EMC', 'Section 16', 'Power Input', '', '', '28 VDC (Cat A/B/Z) & 115 VAC 400 Hz/VF: normal/abnormal voltage, ripple, 200 ms dropout, surges'],
    ['RTCA DO-160G', 'Electrical Power & EMC', 'Section 17', 'Voltage Spike', '', '', 'Cat A (±600 V, 10 µs) · Cat B (±2× line voltage or ±200 V) power-line spikes'],
    ['RTCA DO-160G', 'Electrical Power & EMC', 'Section 18', 'Audio Frequency Conducted Susceptibility – Power Inputs', '', '', '10 Hz to 150 kHz AC/DC power-bus audio ripple immunity (Cat R/K/B/Z)'],
    ['RTCA DO-160G', 'Electrical Power & EMC', 'Section 19', 'Induced Signal Susceptibility', '', '', 'Cat A/B/C/Z: AC power/magnetic/electric-field & spike coupling onto interconnect cables'],
    ['RTCA DO-160G', 'Electrical Power & EMC', 'Section 20', 'Radio Frequency Susceptibility (Radiated and Conducted)', '', '', 'HIRF: BCI 10 kHz–400 MHz (Cat R–W/Y) · Radiated 100 MHz–18 GHz (up to 7,200 V/m peak)'],
    ['RTCA DO-160G', 'Electrical Power & EMC', 'Section 21', 'Emission of Radio Frequency Energy', '', '', 'Cat B/L/M/H/P/Q: Conducted 150 kHz–152 MHz · Radiated 100 MHz–6 GHz'],
    ['RTCA DO-160G', 'Lightning & Hazard', 'Section 22', 'Lightning Induced Transient Susceptibility', '', '', 'Pin injection (WF 3/4/5A) & cable bundle single/multi-stroke/burst (Levels 1–5)'],
    ['RTCA DO-160G', 'Lightning & Hazard', 'Section 23', 'Lightning Direct Effects', '', '', 'High-voltage/high-current attachment (Zones 1A–3) for externally mounted avionics'],
    ['RTCA DO-160G', 'Climatic & Fluid', 'Section 24', 'Icing', '', '', 'Cat A (hoarfrost/condensation), Cat B (moving parts), Cat C (6–13 mm glaze ice)'],
    ['RTCA DO-160G', 'Electrical Power & EMC', 'Section 25', 'Electrostatic Discharge (ESD)', '', '', 'Cat A: ±15 kV air discharge (330 Ω / 150 pF) to accessible points'],
    ['RTCA DO-160G', 'Lightning & Hazard', 'Section 26', 'Fire, Flammability', '', '', 'Cat A (fireproof 15 min), Cat B (fire resistant 5 min), Cat C (flammability/60 s burn)']
  ];

  // Build lookup map of parts by standard + partId
  var partLookup = {};
  MIL_TEST_METHOD_STANDARDS.forEach(function (std) {
    partLookup[std.id] = {};
    std.parts.forEach(function (part) {
      partLookup[std.id][part.id] = part;
    });
  });

  function formatTestMethodCitation(stdId, method, baseMethod) {
    if (stdId === 'MIL-STD-202') return 'MIL-STD-202-' + baseMethod;
    if (stdId === 'MIL-STD-461G' || stdId === 'RTCA DO-160G') return stdId + ' ' + method;
    return stdId + ' Method ' + method;
  }

  var MIL_TEST_METHODS = RAW_METHODS.map(function (row) {
    var stdId = row[0];
    var partId = row[1];
    var method = row[2];
    var title = row[3];
    var subGroup = row[4] || '';
    var note = row[5] || '';
    var conditions = row[6] || '';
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
      conditions: conditions,
      pdfFile: partInfo.pdfFile || '',
      actionLabel: partInfo.isDirectPdf ? ((partInfo.pdfFile || 'PDF') + ' ↗') : (partInfo.actionLabel || (partInfo.pdfFile + ' ↗')),
      url: partInfo.url || '',
      isDirectPdf: Boolean(partInfo.isDirectPdf),
      note: note,
      citation: formatTestMethodCitation(stdId, method, baseMethod)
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
