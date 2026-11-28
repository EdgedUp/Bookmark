# DLA Mil-Spec & Standards Finder

An offline-first, zero-dependency static web application (and installable PWA) for searching electronics, aerospace, military, and semiconductor standards across **DLA Weapons Support**, **IPC / J-STD**, **JEDEC**, **NASA All Standards**, and selected industry references—alongside personal quick links and saved standard bookmarks.

## Usage

- **Directly from disk**: Open [`DLA MilSpec Finder.html`](./DLA%20MilSpec%20Finder.html) in any modern browser (keep the companion `DLA MilSpec Finder_files/` folder in the same directory).
- **Via a local server or GitHub Pages**: Serve the repository root; [`index.html`](./index.html) redirects automatically while preserving `#hash` filters, and [`sw.js`](./sw.js) + [`manifest.json`](./manifest.json) enable offline PWA installation.

## Features

- **Command Palette (`Ctrl+K` / `Cmd+K`)**: Jump immediately to any of 9,000+ standards, hardware/mil-spec glossary acronyms, quick links, tabs, or actions with keyboard navigation.
- **Smart Cross-Catalog Search All**: Multi-term relevance ranking, `<mark>` match highlighting, domain acronym/synonym expansion (`CDM`, `MSD`, `ENIG`, `BGA`, `PCB`, `EEE`, `ASIL`, `DAL`, `LFCP`, `FAIR`, etc.), and automatic fuzzy typo fallback across DLA (7,445 entries), JEDEC (1,518 entries), NASA All Standards (86 entries), curated IPC lifecycle standards, 120+ DoD/ASSIST, SAE Aerospace/Counterfeit, RTCA Avionics, NASA GSFC & ESA/ECSS Space, Automotive (AEC-Q/ISO), ESD, **Texas Instruments App Notes**, **Vendor Application Notes**, and **Space & Hi-Rel App Notes** (Infineon IR HiRel, KYOCERA AVX, STMicroelectronics, Microchip RTG4/RT PolarFire, Vishay, Renesas/Intersil, Frontgrade/Cobham, Glenair, TE Connectivity, ADI, onsemi, NXP, and TDK), plus your saved links.
- **Cross-Ecosystem Related Standards**: Companion-standard chips link across DLA, DoD/ASSIST, NASA, ESA/ECSS, SAE Aerospace, RTCA Avionics, IPC, JEDEC, Automotive (AEC-Q/ISO), and ESD catalogs.
- **JEDEC Status & Date Filters**: Filter JEDEC records by family and status (`Active / current`, `Reaffirmed`, `Superseded`, `Rescinded`, `Other`) and sort by document number or publication date.
- **Cross-Catalog Favorites & Recently Opened**: Star documents across every catalog and revisit your last 8 opened references from the Recent strip.
- **Export Anywhere**: One-click **Copy Citation** on every card/row plus **Export CSV** and **Copy Markdown** table actions on Search All, JEDEC, NASA & Industry, DLA, and My Saved Links.
- **Collapsible Sidebar, Personal Library & OneDrive File Sync**:
  - Toggle the left **Quick links** sidebar (compact A–Z sorted single-line bookmarks) to reclaim horizontal space for wide tables.
  - Non-blocking **Undo toast** for accidental deletions of quick links, saved links, or recent history.
  - **Full workspace backup** (`Export all` / `Import all`) bundling Quick links, Saved links, Favorites, and Theme preference into one JSON file—plus direct **File System Access API** sync in Chromium/Edge browsers.
- **Local Catalog Snapshots**: Export or import refreshed **DLA**, **JEDEC**, or **NASA** JSON snapshots stored locally in **IndexedDB** (with automatic migration from legacy `localStorage` overrides).
- **Tools & Audit Tab** (`#tab=tools`):
  - **Part & Standard Anatomy Decoder**: Color-coded segment breakdown for DLA SMD PINs (`5962R0421501VXC`), `MIL-PRF-19500` discretes (`JANTXV2N2222A`, `JANS1N4148-1`, `JANSR2N7470`), `MIL-PRF-55342` chip resistors (`M55342K06B10E0R` with exact ohmic decoding), `MIL-PRF-55681` CDR ceramic capacitors (`CDR01BP101BKZM` with pF/nF/µF calculation), `MIL-PRF-39003`/`39014` capacitors, `MIL-DTL-38999` circular connectors (`D38999/26WD35PN`), JAN `M38510`, Mil-Specs, IPC/J-STD, JEDEC, and NASA identifiers with one-click jump to the governing record and **Open Screening & QCI Guide →** deep-links.
  - **BOM / Parts List Pedigree Auditor**: Paste a multi-line BOM or parts list (or load a sample spaceflight BOM) and pick an **Audit Baseline** — Spaceflight (`EEE-INST-002` Level 1: `JANS` / `QML-V` / Level `T`, no Cd) or Hi-Rel Military (ground/airborne: `JANTX`/`JANTXV`, `QML-Q`, ER levels `M`–`S`, Cd as a REACH/DFARS review item). Filter to Flagged / Review / Ready rows and export Audit CSV or Markdown reports.
  - **Spaceflight Derating Calculator**: Interactive `EEE-INST-002` / `MIL-STD-1547` / `ECSS-Q-ST-30-11C` calculator across Level 1 / 2 / 3 for BME & PME MLCCs, MnO₂ & polymer tantalum (with `0.15 Ω/V` series resistance check), chip resistors, silicon discretes, and microcircuits. Enter optional **applied** voltage / power / worst-case temperature for a live **PASS / MARGINAL / FAIL** check (MARGINAL = above 90% of the derated limit, or under 10 °C thermal headroom), and copy the result as a Markdown derating worksheet.
  - **RFP & Drawing-Notes Standards Scanner (ITAR/CUI-safe)**: Drag-and-drop or paste raw drawing notes, SOWs, or BOMs to extract every standard callout, test method (`883`/`750`/`202`/`810H`/`461G`/`DO-160G`), and military PIN locally in-browser, resolve official links, flag outdated revisions or rescinded/superseded citations, and export Audit CSV or Markdown reports.
  - **Local Licensed-PDF Vault Linker**: Link a local or OneDrive-synced folder of licensed PDFs strictly in browser memory (zero uploads) to light up one-click **Local PDF ↗** buttons across every tab.
- **Reference & Guides Tab** (`#tab=guides`):
  - **Component & System-Level Test Methods Directory**: Complete 426-method searchable index covering **MIL-STD-883** (108 methods → `std883-1..5.pdf`), **MIL-STD-750** (206 methods → `std750part1..5.pdf`), **MIL-STD-202** (41 methods), **MIL-STD-810H w/Change 1** (29 methods), **MIL-STD-461G** (19 EMI/EMC requirements with frequency bands), and **RTCA DO-160G** (Sections 4–26), with inline stress-condition summaries, CSV/Markdown export, and integration across **Search All**, `Ctrl+K`, and the **RFP Standards Scanner**.
  - **Cross-Ecosystem Standard Equivalency Matrix**: Filterable 12-domain translation table comparing **DoD / DLA ↔ NASA ↔ ESA / ECSS ↔ IPC / JEDEC ↔ Automotive / Avionics** with clickable standard links.
  - **Side-by-Side Spec Comparator & Cross-Ecosystem Relationship Map** (`#tab=guides&guide=comparator`): Exhaustive **22-sublevel** technical comparison across **42 flagship specs** (MLCCs, Tantalum, Resistors, Magnetics, Active ICs/Hybrids, Discretes, Connectors/Relays/Oscillators, PCBs/Assembly, EEE/Derating, Counterfeit/Quality, Environmental/EMI, Functional Safety/ESD) with **5-Pillar Rigor Scorecards & SVG Radar Chart**, dynamic **Upscreening & Gap-Closure Action Plans**, pillar filter tabs + sublevel keyword filter, and a **1-hop / 2-hop interactive SVG Relationship Graph** linking counterparts, governing test methods, and vendor application notes with Markdown/CSV export.
  - **Engineering Quick-Reference Cheat Sheets**: Tabbed reference tables for **QML / NASA EEE-INST-002 & RHA Levels**, **883 / 750 / 19500 Screening & Stress Conditions** (`TM 5004` Class B vs. S, `TM 5005` Groups A–E, `JAN`–`JANS` tiers, `TM 2001`/`2002`/`1010`/`1011`/`1014`/`3015` & `JS-002` tables), **IPC Class 1 / 2 / 3 & Space Addenda**, **MSL Floor Life (`J-STD-020` / `J-STD-033`)**, **PCB Surface Finishes & `IPC-4761` Via Types I–VII**, and **Outgassing & Prohibited Materials** (`ASTM E595` `TML`/`CVCM` limits + pure Sn/Cd/Zn/Hg/silicone restrictions).
  - **MIL-PRF Screening & QCI Guides** (`#tab=guides&guide=screening`): Dedicated sub-tab with an **Interactive Screening Flow Comparison Diagram** (compare any two assurance tiers gate-by-gate, filter to divergences, inspect requirements, and jump to referenced Test Methods) plus visual sequential pedigree & per-inspection QCI/Qualification matrices for 17 specs (**`MIL-PRF-32535`**, **`MIL-PRF-55342`**, **`MIL-PRF-83401`**, **`MIL-PRF-55365`**, **`MIL-PRF-32700`**, **`MIL-PRF-39006`**, **`MIL-PRF-19500`**, **`MIL-PRF-38534`**, **`MIL-PRF-38535`**, **`MIL-PRF-55310`**, **`MIL-DTL-38999`**, **`MIL-DTL-83513`**, **`MIL-PRF-27`**, **`MIL-STD-981`**, **`MIL-PRF-49470`**, **`MIL-PRF-123` / `55681`**, and **`MIL-PRF-39016` / `83536`**)—with NASA `EEE-INST-002` Level 1/2/3 overlay, side-by-side commodity comparison, and exportable Pedigree Checklists (CSV / Markdown).
  - **Failure-Mechanism & Test-Environment Matcher**: Filter 18 stress/failure scenarios by symptom, stress, or domain (thermal cycling, popcorning/MSL, black pad, tin whiskers, counterfeit parts, EMI/lightning/load dump, ELDRS/radiation, ESD, system/functional safety, launch vibration, additive manufacturing) to jump straight to governing standards.
  - **DLA Document Authority & Precedence Guide**: Compares all 16 DLA document types across 4 procurement tiers (`MIL-PRF`, `MIL-STD`, `MIL-DTL`, `SMD`, `VID`, `A-A`, `MIL-HDBK`, etc.) with live catalog counts and 1-click pre-filtered jumps into the DLA tab.
  - **Hardware & Mil-Spec Acronym Dictionary**: Searchable 103-term glossary (also indexed directly inside `Ctrl+K`) linking every acronym to its governing standards.
  - **Tutorials & Engineering Playbooks** (`#tab=guides&guide=tutorials`): 20 step-by-step engineering playbooks (**Understanding Test Methods**, **`MIL-PRF-55342` Chip Resistors**, **Tantalum Capacitors (`MnO₂` & Polymer)**, **Ceramic Capacitors (`BME` & `PME` MLCCs)**, **`MIL-PRF-38535` & `38534` (QML ICs & Hybrids)**, **`MIL-PRF-19500` Discretes (`JAN`–`JANS`)**, **Radiation Effects & RHA (`TID`/`ELDRS`/`SEE`)**, **Space & Military Magnetics (`981` vs. `27`)**, **Connectors & Relays (`38999`/`83513`/`39016`)**, **Tin Whiskers & Gold Embrittlement**, **Auditing a BOM & SOW for Parts Control**, **Reading Military Part Numbers**, **Crystal Oscillators (`55310`)**, **Counterfeit Parts Avoidance (`AS5553`/`AS6171`)**, **PCB Finishes & Vias (`31032`/`6012`/`4761`)**, **MSL & Space Soldering (`J-STD-020`/`001ES`)**, **EMI/EMC, HIRF & Lightning (`461G`/`DO-160G`)**, **Destructive Physical Analysis (`1580`)**, **ESD Physics (`HBM`/`CDM`/`S20.20`)**, and **Cross-Ecosystem Translation (`DoD`↔`NASA`↔`ECSS`↔`AEC-Q`)**) with clickable tool/method jumps, decision tables, and common pitfalls. The playbook filter searches full playbook content (topics, benchmarks, decision rows, pitfalls) with multi-word matching.
  - **3D Package & Chip Size Visualizer** (`#tab=guides&guide=packages`): True-to-scale interactive 3D Canvas visualizer comparing up to 4 of **35 DLA/MIL packages** side-by-side (`0402`–`2512` chip resistors, `0805`–`2220` & `49470` SMPS MLCCs, `CWR` Case `A`–`D`/`H` & `CLR79/90` wet tantalum, `CDFP-14/24`, `CDIP-16`, `CLCC-20`, `CQFP-44`, `CPGA-68`, `CCGA-256`, `MELF`, `UB/LCC-3`, `SMD-0.5`, `TO-257`/`TO-254`/`TO-3`, `5×7 XO`, `TO-5` relay, `M83513` Micro-D, and `D38999` Shell 15) with drag-to-orbit, zoom, camera presets, `True 1:1 Scale` vs. `Equalized Fit`, dimension callouts, footprint area multipliers, and mounting/reliability notes.
- **MLCC Master Designer & Physics Studio** (`#tab=mlcc`): Zero-dependency, physics-based MLCC design workbench covering `0402`–`2220` cases, `C0G`/`X7R`/`X5R`/`Y5V` dielectrics, grain microstructure & grains/layer rules across Commercial / Automotive (`AEC-Q200`) / Military (`MIL-PRF`) / Space (`S-Level`) grades, interactive 3-axis 3D cutaway & X-section stress monitor, `|Z|`/`ESR` & DC-bias curves, clickable Comparative Product Matrix, Prokopowicz-Vaskas saved-design survival simulation, NASA NEPP chip scaling, `MIL-STD-690` failure-rate & sample-size calculator, and bathtub burn-in lot simulator.
- **Merged MIL-Spec Capacitor Datasheet & Disparity Explorer** (`#tab=capmatrix`): Unified **KEMET (YAGEO)**, **KYOCERA AVX**, and **Vishay** QPL overlay matrix (`Case Size × Voltage × Capacitance`) across **`MIL-PRF-32535`** (BME MLCC), **`MIL-PRF-55681`** (PME CDR), and **`MIL-PRF-55365`** (Solid MnO₂ Tantalum `CWR29`/`CWR11`)—with interactive cell-click MIL-Spec PIN generation, vendor QPL cross-referencing, spec/vendor/dielectric/voltage-band filtering, log-scale CV density disparity chart (`20×–26×` BME vs. PME leap), and educational trade-off comparison.
- **Pre-Cap Internal Visual Inspection** (`#tab=precap`): 12-stage chronological semiconductor/hybrid pre-seal inspection workbench covering **6 MIL-STD profiles** (`MIL-STD-883 TM 2010` Cond A & B, `TM 2017.14` Class K & H, `MIL-STD-750` TM 2069.2/2070.2/2072.7/2073.2/2074.6, and `MIL-STD-883 TM 2032.3`) and **120 singular criteria** (`PC-01`–`PC-120`, including `MIL-PRF-38534` epoxies/staking/bleedout/spacing and Appendix C Element Acquisition Documents). Includes a 1-click Commodity Filter bar, Wire-Ø Threshold Calculator (`0.70–10.00 mil`), expandable Standalone MIL-STD Rulebook, live Lot Disposition KPI strip, Markdown/CSV exports, expandable quantitative SVG schematics, and **120 unique 3-panel (`ACCEPTABLE` / `MARGINAL` / `FAILURE`) offline optical microscopy `.jpg` plates** with a click-to-zoom lightbox.
- **6 Color Themes, Sticky Navigation & Print Stylesheet**: Choose from **Aerospace Slate (Light)**, **Engineering Paper (Light)**, **Midnight Telemetry (Dark)**, **Orbital Blueprint (Dark)**, **Avionics Console (Dark)**, or **High-Contrast Lab (Dark)** via the header selector or `Ctrl+K`, with a sticky topbar, back-to-top button, tutorial quick-filter, URL hash state, and print stylesheet.

## Keyboard Shortcuts

- `Ctrl+K` / `Cmd+K` — Open or close the Quick Jump Command Palette.
- `/` — Focus the search box for the active tab (or switch to Search All from the IPC tab).
- `Escape` — Close the Command Palette or clear the active search box.
- `←` / `→` / `Home` / `End` — Navigate primary tabs and IPC lifecycle tabs.

## Project Structure

```text
├── index.html                               # Entry redirect preserving #hash state
├── DLA MilSpec Finder.html                  # Main application page
├── manifest.json                            # Web App Manifest (PWA)
├── sw.js                                    # Offline Service Worker (HTTP/HTTPS only)
├── DLA MilSpec Finder_files/
│   ├── finder.css                           # Consolidated light/dark/print stylesheet
│   ├── finder.js                            # UI state, lazy tab rendering, Command Palette
│   ├── catalog-utils.js                     # Pure validation, search, fuzzy, diff & export helpers
│   ├── engineering-tools.js                 # Standards Scanner, Part-Number Decoder, PDF Vault indexer
│   ├── storage.js                           # IndexedDB store, File System Sync, PDF Vault, clipboard
│   ├── reference-data.js                    # Curated IPC stages, synonyms, cross-refs, quick refs
│   ├── test-methods-data.js                 # Complete 883, 750, 202, 810H, 461G & DO-160G test methods
│   ├── catalog-data.js                      # Compact DLA snapshot (7,445 records, ~1.07 MB)
│   ├── jedec-catalog-data.js                # Compact JEDEC snapshot (1,518 records, ~179 KB)
│   ├── nasa-catalog-data.js                 # NASA All Standards snapshot (86 records)
│   ├── mlcc-designer.js                     # MLCC Master Designer & Physics Studio
│   ├── cap-datasheet.js                     # Merged 32535/55681/55365 Multi-Vendor Capacitor Datasheet
│   ├── precap-inspector.js                  # Pre-Cap Internal Visual Inspection (120 criteria)
│   ├── precap-images/                       # 120 unique 3-panel optical microscopy .jpg plates
│   └── icon.svg                             # App icon for PWA manifest
├── scripts/
│   └── refresh-catalogs.mjs                 # Snapshot compiler & NASA refresh script
├── tests/
│   ├── catalog-utils.test.js                # Catalog & utility unit tests
│   ├── engineering-tools.test.js            # Scanner, Decoder & PDF Vault unit tests
│   └── e2e.test.js                          # Headless Chrome E2E browser tests
└── .github/workflows/
    ├── ci.yml                               # Automated unit + E2E tests on push/PR
    └── pages.yml                            # Static deployment to GitHub Pages
```

## Refreshing Catalogs

```bash
# Export built-in catalogs to JSON snapshots
node scripts/refresh-catalogs.mjs --export-json ./snapshots

# Compile a validated DLA, JEDEC, or NASA snapshot JSON into its compact JS file
node scripts/refresh-catalogs.mjs --compile ./snapshots/dla-snapshot.json

# Fetch the latest NASA All Standards index directly
node scripts/refresh-catalogs.mjs --fetch-nasa
```

## Running Tests

Requires Node.js 18+ (no `npm install` needed; E2E test automatically uses Chrome/Chromium if installed):

```bash
node --test tests/catalog-utils.test.js tests/engineering-tools.test.js
node --test tests/e2e.test.js
```
