window.LESSONS_CATALOG = {
  "schema_version": "1.0",
  "generated_at": "2026-12-08T14:50:00Z",
  "base_unc_path": "\\\\fileserver\\Engineering\\Presentations",
  "stats": {
    "total": 3,
    "verified": 2,
    "needs_metadata": 1,
    "new_files_detected": 1,
    "contributions_merged": 0
  },
  "records": {
    "a14e8d9c0b724f31e25a9c6d48f13a72b90c5e61d34f8290a7c1e5b249f03d11": {
      "file_hash": "a14e8d9c0b724f31e25a9c6d48f13a72b90c5e61d34f8290a7c1e5b249f03d11",
      "filename": "MLCC_Flex_Cracking_Depaneling_RevC.pptx",
      "relative_path": "Failure_Analysis/MLCC_Flex_Cracking_Depaneling_RevC.pptx",
      "unc_path": "\\\\fileserver\\Engineering\\Presentations\\Failure_Analysis\\MLCC_Flex_Cracking_Depaneling_RevC.pptx",
      "file_type": "pptx",
      "modified_date": "2026-10-14T16:22:00Z",
      "extracted_text": [
        {
          "slide_or_page": 1,
          "text": "MLCC Flex Cracking During PWB Depaneling — Flight Deck Avionics PCU\nCase 2026-FA-019 | Root Cause Investigation & Containment"
        },
        {
          "slide_or_page": 2,
          "text": "Observation: Intermittent 28V rail short discovered after thermal cycling (MIL-STD-883 TM 1010).\nC-SAM acoustic microscopy and DPA microsectioning of C114 (1210 X7R 100V) revealed classic 45-degree diagonal flex cracks propagating from the termination fillets."
        },
        {
          "slide_or_page": 3,
          "text": "Root Cause: Hand snap-break V-scoring placed >3,100 microstrain bending load within 2.5 mm of C114.\nRigid SnPb solder joints transmitted tensile stress directly into brittle BME ceramic body."
        },
        {
          "slide_or_page": 4,
          "text": "Corrective Action: Mandate rotary pizza-wheel or milling router depaneling (<500 microstrain verified by strain gauge); enforce 5 mm MLCC keep-out from board edges; specify flexible polymer-termination MIL-PRF-32535 parts in parallel orientation to break line."
        }
      ],
      "title": "MLCC Flex Cracking During Depaneling on Avionics Flight Deck",
      "category": "Failure Analysis",
      "program_or_system": "Orion Power Control Unit",
      "topic_or_component": "X7R 1210 BME MLCC (MIL-PRF-32535)",
      "root_cause": "Manual V-score depaneling exceeded 3,000 microstrain within 2.5 mm of 1210 rigid-termination MLCC, initiating 45-degree flex cracks under thermal cycling.",
      "key_takeaway": "Rotate MLCCs parallel to board break lines, enforce a 5 mm depanel keep-out, and mandate router depaneling (<500 microstrain) plus soft-termination options.",
      "ai_summary": "Investigation of intermittent 28V bus shorts traced to flex cracks on 1210 X7R MLCCs caused by manual V-score snap depaneling. C-SAM and DPA confirmed diagonal electrode-bridging fractures. Prevented via router depaneling limits, strain-gauge verification, component orientation rules, and keep-out zones.",
      "tags": [
        "mlcc",
        "flex-crack",
        "depaneling",
        "csam",
        "dpa"
      ],
      "contributor": "J. Alvarez (EEE Parts)",
      "status": "verified"
    },
    "b82f910d33e7614c890ab45ef120987cd31a45f90e8172b6c4a9120e38d74a22": {
      "file_hash": "b82f910d33e7614c890ab45ef120987cd31a45f90e8172b6c4a9120e38d74a22",
      "filename": "TM1019_ELDRS_Bipolar_Screening_Guide.pdf",
      "relative_path": "Reliability/TM1019_ELDRS_Bipolar_Screening_Guide.pdf",
      "unc_path": "\\\\fileserver\\Engineering\\Presentations\\Reliability\\TM1019_ELDRS_Bipolar_Screening_Guide.pdf",
      "file_type": "pdf",
      "modified_date": "2026-11-02T19:05:00Z",
      "extracted_text": [
        {
          "slide_or_page": 1,
          "text": "Enhanced Low Dose Rate Sensitivity (ELDRS) Screening for Spaceflight Bipolar Linear ICs\nMIL-STD-883 Method 1019 Condition D Compliance Brief"
        },
        {
          "slide_or_page": 2,
          "text": "Why High Dose Rate (HDR) Fails: Standard 50–300 rad(Si)/s Co-60 testing significantly under-predicts gain degradation and input offset voltage drift in PNP/lateral-bipolar op-amps, comparators, and voltage regulators operating at space dose rates (<= 10 mrad(Si)/s)."
        },
        {
          "slide_or_page": 3,
          "text": "PCB Checklist Action: Require wafer-lot RLAT with <= 10 mrad(Si)/s LDR data or documented ELDRS-free characterization per TM 1019.9 Condition D (1.5x overtest for uncharacterized lots if approved by Radiation Board)."
        }
      ],
      "title": "MIL-STD-883 TM 1019 Cond. D ELDRS Screening on Bipolar Regulators",
      "category": "Reliability",
      "program_or_system": "LEO Sun-Sync Payload",
      "topic_or_component": "Bipolar Linear Op-Amps & Voltage Regulators (5962R)",
      "root_cause": "Relying solely on High Dose Rate (50 rad/s) TID test reports masked 3x worse low-dose-rate (10 mrad/s) input bias current shift on bipolar linear parts.",
      "key_takeaway": "Never accept HDR-only TID data for bipolar/BiCMOS linear ICs; mandate MIL-STD-883 TM 1019 Cond. D LDR screening or ELDRS-free wafer lot pedigree.",
      "ai_summary": "Technical brief explaining Enhanced Low Dose Rate Sensitivity (ELDRS) physics in lateral-PNP bipolar circuits and why HDR Co-60 screening fails to bound space degradation. Details mandatory Parts Control Board verification criteria per MIL-STD-883 TM 1019 Condition D.",
      "tags": [
        "eldrs",
        "tid",
        "tm-1019",
        "bipolar",
        "rha"
      ],
      "contributor": "M. Patel (Radiation Effects)",
      "status": "verified"
    },
    "c79d401e6a238b551f0972ca84de61b3920f48ab156cde7890123456789abc33": {
      "file_hash": "c79d401e6a238b551f0972ca84de61b3920f48ab156cde7890123456789abc33",
      "filename": "PIND_Loose_Particle_Screening_Note_RevB.docx",
      "relative_path": "Test_Methods/PIND_Loose_Particle_Screening_Note_RevB.docx",
      "unc_path": "\\\\fileserver\\Engineering\\Presentations\\Test_Methods\\PIND_Loose_Particle_Screening_Note_RevB.docx",
      "file_type": "docx",
      "modified_date": "2026-12-06T09:15:00Z",
      "extracted_text": [
        {
          "slide_or_page": 1,
          "text": "Flight Lot Anomaly Note — Hermetic Hybrid Cavity PIND Failures\nDuring MIL-STD-883 TM 2020 Condition A acoustic Particle Impact Noise Detection (PIND) screening, 4 of 38 hybrid DC-DC converter packages exhibited repetitive broadband impact spikes."
        },
        {
          "slide_or_page": 2,
          "text": "Delid & SEM-EDS confirmed trapped loose solder balls (Sn63Pb37, 45 um diameter) plus conductive gold-tin lid-seal spatter migrating onto exposed bond pads. Recommended 5-pass PIND re-screen with co-test real-time radiography and seam-seal fixture ultrasonic cleaning."
        }
      ],
      "title": "PIND Loose Particle Screening Note RevB",
      "category": "",
      "program_or_system": "",
      "topic_or_component": "",
      "root_cause": "",
      "key_takeaway": "",
      "ai_summary": "",
      "tags": [],
      "contributor": "",
      "status": "needs_metadata"
    }
  }
};
