# DLA Mil-Spec, EEE Parts Engineering & Cross-Probe Suite

An offline-first static web application and installable PWA combining **9,000+ indexed electronics, aerospace, and semiconductor standards** with integrated **EEE Parts Engineering Workbenches**, a shared **Active Project BOM Handoff**, interactive **3D Microscopy / Wire-Bond / X-Ray Labs**, and an air-gapped **ECAD Cross-Probe Studio (BOM ↔ Schematic PDF ↔ PBA)**.

---

## Quick Start

- **Directly from disk:** Open [`DLA MilSpec Finder.html`](./DLA%20MilSpec%20Finder.html) in any modern browser (keep `DLA MilSpec Finder_files/`, `assets/`, and `ecad-cross-probe/` in the same directory).
- **Local HTTP server / GitHub Pages:** Serve the repository root (e.g. `npm run serve`). [`index.html`](./index.html) redirects to the finder while preserving `#hash` state, and [`sw.js`](./sw.js) + [`manifest.json`](./manifest.json) provide full offline PWA caching across every page, bundle, and plate.

---

## Core Platform & Navigation

- **Command Palette (`Ctrl+K` / `Cmd+K`):** On Finder, jump instantly to any of 9,000+ standards, 426 MIL-STD test methods, 103 hardware acronyms, playbooks, tabs, themes, standalone Labs, and calculators. On standalone pages, [`site-shell.js`](./DLA%20MilSpec%20Finder_files/site-shell.js) provides a lightweight `Ctrl+K` app & workbench switcher.
- **Unified Site Shell, Theme Sync & Accessibility ([`site-shell.js`](./DLA%20MilSpec%20Finder_files/site-shell.js) / [`site-shell.css`](./DLA%20MilSpec%20Finder_files/site-shell.css)):** Every HTML page shares a `Skip to main content` link, universal keyboard modal focus trapping & focus restoration, a unified **Labs & Apps ▾** dropdown switcher with arrow-key navigation and active-page badge, automatic Service Worker registration with a non-blocking **App updated — Reload** toast over HTTP/HTTPS, and cross-tab `dla-milspec-theme-v1` theme synchronization (including light/dark mode in **ECAD Cross-Probe Studio** and shared [`lab-3d-common.js`](./DLA%20MilSpec%20Finder_files/lab-3d-common.js) across all 4 3D Labs).
- **Tiered Offline PWA Architecture ([`sw.js`](./sw.js) / [`scripts/sync-sw.mjs`](./scripts/sync-sw.mjs)):** First-visit install precaches only the lean Finder shell (`CORE_ASSETS`, ~3 MB), while standalone apps/ECAD/lazy workbench bundles (`OPTIONAL_APP_ASSETS`) and microscopy plates (`IMAGE_ASSETS`) cache on demand or via the **Download full offline pack** button.
- **Smart Cross-Catalog Search All & Exports:** Search DLA (7,445 records), JEDEC (1,518 records), NASA All Standards (86 records), IPC lifecycle standards, DoD/SAE/RTCA/ECSS/Automotive references, and TI/Infineon/AVX/Vishay/Microchip/ADI app notes—with idle index pre-warming, acronym expansion (`CDM`, `MSD`, `ELDRS`, `ENIG`, `BGA`, `FAIR`), and fuzzy fallback. Export **CSV**, **Copy Markdown**, or **Vector PDF** anywhere.
- **Global Workspace Backup (`Export all` / `Import all`):** Backs up and restores Quick links, Saved links, Favorites, Theme preference, Active Project BOM, PDN board rails, PDF Vault adjudications, Obsolescence/GIDEP notes, CE Quiz scores/XP, 3D Pre-Cap mastery, and all workbench drafts (`precap`, `fa`, `bomval`, `mlcc`, `psda`, `radiation`, `upscreening`, and calculator snapshots).

---

## Integrated Engineering Modules & Workbenches

### Tools & Audit (`#tab=tools`)
- **Shared Pure-JS PIN Decoder ([`pin-decoder.js`](./DLA%20MilSpec%20Finder_files/pin-decoder.js)):** Segment-by-segment decoding for `5962R...` RHA & 2-char SMDs, `MIL-PRF-19500` discretes, `MIL-PRF-55342` resistors, `MIL-PRF-32535` BME MLCCs, `CWR` tantalum, `M123` / `M39003` / `M39014` capacitors, `D38999` connectors, `M83513` Micro-D, `M38510` JAN ICs, and standards—shared across Finder tools and ECAD Studio.
- **Active Project BOM Handoff (`dla-milspec-active-bom-v1`):** Send any working BOM in 1 click across **BOM Pedigree Auditor**, **BOM Validator**, **Cap BOM Consolidator**, **Batch PSDA**, **Radiation Tracker**, and **ECAD Cross-Probe Studio**.
- **BOM / Parts List Pedigree Auditor:** Audits Spaceflight (`EEE-INST-002` L1) vs. Hi-Rel Military pedigrees, flags **Single-Source QPL** parts ([`qpl-supply-risk.js`](./DLA%20MilSpec%20Finder_files/qpl-supply-risk.js)), and lets engineers attach persistent **GIDEP / PCN / LTB / Obsolete** risk notes per part number.
- **Single-Part Derating + Batch PSDA Matrix:** Live `EEE-INST-002` / `MIL-STD-1547` / `ECSS-Q-ST-30-11C` PASS/MARGINAL/FAIL evaluation for a single part or a pasted/CSV multi-part BOM (`RefDes, PIN, Commodity, RatedV/P, AppliedV/P, TempC`), exporting complete **CSV**, **Markdown**, and **Vector PDF** PSDA matrices via [`pdf-report.js`](./DLA%20MilSpec%20Finder_files/pdf-report.js).
- **Radiation Hardness (`TID / ELDRS / SEE / DD`) Margin Tracker ([`radiation-tracker.js`](./DLA%20MilSpec%20Finder_files/radiation-tracker.js)):** Orbit preset selector (`LEO ISS` → `GEO 15-Yr` → `Deep Space`), mission TID × RDF margin calculation from RHA PIN codes, **MIL-STD-883 TM 1019 Cond. D** bipolar/BiCMOS ELDRS screening flags, heavy-ion LET threshold validation, proton displacement damage checks, and PDF/CSV/MD export.
- **MSL Dry-Pack, Floor-Life & Bake Calculator (`J-STD-020` / `J-STD-033`):** Ambient floor-life derating, popcorning risk, and reel bake scheduler ([`msl-bake-calc.js`](./DLA%20MilSpec%20Finder_files/msl-bake-calc.js)).
- **12-Section PDR / CDR Review Dossier Exporter ([`review-dossier.js`](./DLA%20MilSpec%20Finder_files/review-dossier.js)):** Aggregates Cap Trade Study, PDN WCA & Monte Carlo, Resistor 55342 Trade, BOM Pedigree, Derating Worksheet, BOM Validator, Pre-Cap Lot Disposition, FA / 8D MRB Summary, DPA Metal Step-Coverage, Thermal ($T_J$), MSL Bake Schedule, and **Lessons Learned** into a single Markdown or multi-page Vector PDF package.
- **RFP & Drawing-Notes Standards Scanner + Local PDF Vault Linker:** Zero-upload extraction of cited specs/test methods/PINs from SOWs and in-memory matching of licensed local PDFs with persisted adjudication decisions.

### Specialized Design & Inspection Workbenches (Lazy-Loaded JS + CSS)
- **MLCC Master Designer (`#tab=mlcc`):** `0402`–`2220` physics workbench, `|Z|`/`ESR` & DC-bias curves, 3-axis cutaway, Prokopowicz-Vaskas survival, and MIL-STD-690 failure-rate lot simulator ([`mlcc-designer.js`](./DLA%20MilSpec%20Finder_files/mlcc-designer.js)).
- **Cap Datasheet & PDN Decoupling Studio (`#tab=capmatrix`):** Multi-vendor QPL overlay (**KEMET**, **KYOCERA AVX**, **Vishay**, **Presidio**) across `32535`, `123`, `55681`, `S311P829`, `55365`, and `32700`, PDN impedance/Monte Carlo WCA, and Cap BOM Consolidator.
- **MIL-PRF-55342 & VPG Foil Resistors (`#tab=resmatrix`):** Multi-vendor QPL (`Vishay`, `SOTA`, `IRC`, `MSI`, `VPG Z-Foil`), self-heating & Critical Resistance ($R_{\text{crit}}$) analyzer, divider noise/TCR, Monte Carlo WCA, and reverse PIN decoder.
- **BOM Validator & Config Verificator (`#tab=bomval`):** Decodes MLCC/Tantalum/Resistor PINs, catches out-of-range/tolerance/TCR errors with 1-click Auto-Fix, detects 13 board-level traps (duplicate RefDes, commodity mismatch, near-value proliferation, **Single-Source QPL risk**, and **GIDEP/PCN/LTB alerts**), and exports consolidated CSV & Vector PDF reports.
- **Pre-Cap Internal Visual Inspection (`#tab=precap`):** 12-stage chronological lot checklist across 6 MIL-STD profiles and **120 criteria** with 120 offline 3-panel optical microscopy `.jpg` plates and wirebond fundamentals.
- **Failure Analysis (FA) & 8D MRB Investigation Lab (`#tab=fa`):** 14 FA scenarios, sequence guardrails (non-destructive before decap), interactive **Curve Tracer I–V**, **C-SAM Phase Inversion**, and **RGA TM 1018** simulators, plus 8D MRB Vector PDF dossier export.

### Reference & Guides (`#tab=guides`)
- **426 MIL-STD Test Methods** (`883`, `750`, `202`, `810H`, `461G`, `DO-160G`), **12-Domain Equivalency Matrix**, **42-Spec Comparator & Relationship Graph**, **6 Engineering Cheat Sheets**, **103-Term Acronym Glossary**, and **35-Model 3D Package Visualizer**.
- **17-Spec MIL-PRF Screening & QCI Matrices + Upscreening & Qualification Delta Flow Builder ([`upscreening-builder.js`](./DLA%20MilSpec%20Finder_files/upscreening-builder.js)):** Interactive baseline (`COTS` / `AEC-Q` / `QML-Q`) → target (`NASA Level 1` / `Level 2` / `DoD Class S/V`) planner generating sequential 883/750/202 gates, PEM/CSAM adaptations, MIL-STD-1580 DPA & TM 1018 RGA sample counts, total procurement order quantities, and exportable SCD/SOW appendices (Markdown, CSV, Vector PDF).
- **25 Interactive Tutorial Playbooks:** Embedded calculators for DPA Thinning Metallization & Black's MTF, IPC-6012 Class 3/A Lot Acceptance, TM 2011 Bond-Pull & TM 2019 Die-Shear, Microcircuit Thermal Resistance ($T_J$ / $\Psi_{JT}$), MSL Floor Life, and Radiation TID/ELDRS Margin Tracking.

### Standalone Labs & Apps (`Labs & Apps ▾`)
- **[Lessons Learned & Presentations Knowledge Base](./lessons-learned.html):** Modular client-side engine (`lessons-sync.js`, `lessons-extractors.js`, `lessons-export.js`, `lessons-ui-modals.js`, `lessons-ui-batch.js`, `lessons-learned.js`) with memoized search, deduplication, Copilot batch curation, Shared Folder sync, and optional **Team Site Baseline Server** ([`scripts/lessons-server.mjs`](./scripts/lessons-server.mjs), [`scripts/start_server.bat`](./scripts/start_server.bat)) providing CSRF-protected cumulative saves, rolling snapshots with **1-click rollback**, and live SSE auto-updates.
- **[ECAD Cross-Probe Studio](./ecad-cross-probe/index.html)** (`ecad-studio/` React + TypeScript + Vite bundle): Offline BOM ↔ Schematic Vector PDF ↔ PBA Assembly Drawing tri-pane cross-probing, synced light/dark themes, `J`/`K` (or `↑`/`↓`) BOM row stepping, multi-tab Excel sheet picker, 3-way DNP verifier, ECO BOM comparison diff, named project sessions, Active BOM handoff, PIN decode deep-links, and **Related Lessons ↗** links.
- **[Live 3D Pre-Cap Microscope Lab](./precap-3d-sim.html):** Interactive 3D inspection across 4 commodities, 22 defects, 10×–200× zoom, oblique tilt, and lot disposition scoring.
- **[Live 3D Wire-Bond Pull & Ball-Shear Mechanics Lab](./wirebond-3d-lab.html):** Dynamic equilibrium FBD vector solver, MIL-STD-883 TM 2011 apex hook, loop/step height, and TM 2023 NDPT / Ball-Shear testing.
- **[Live 3D Real-Time X-Ray & CT Laminography Lab](./xray-3d-lab.html):** 7 commodities, 35 failure modes, Beer-Lambert attenuation, BGA voiding, and oblique tilt inspection.
- **[Live 3D C-SAM Acoustic Microscopy & Dye-Penetrant Lab](./csam-3d-lab.html):** 7 commodities, 35 modes, A-scan 180° phase inversion, C/T/B-scans, 365 nm UV dye penetrant confirmation, J-STD-020F / J-STD-035 & MIL-STD-883 TM 2030 criteria.
- **[CE Quiz Arena](./ce-quiz.html):** 120-question Component Engineering mastery arena across 12 domains with 50/50 & Hint lifelines, teaching cards, and high-score leaderboard.

---

## Project Structure

```text
├── index.html                           # Root entry redirect preserving ?search & #hash state
├── package.json                         # Unified npm scripts (test, test:quiet, build, sw, index, verify)
├── DLA MilSpec Finder.html              # Primary offline application page
├── lessons-learned.html / ce-quiz.html / precap-3d-sim.html / wirebond-3d-lab.html / xray-3d-lab.html / csam-3d-lab.html
├── manifest.json & sw.js                # PWA manifest & tiered offline Service Worker
├── docs/CODE_MAP.md                     # Auto-generated compact codebase index (npm run index:gen)
├── DLA MilSpec Finder_files/            # Pure-JS modular engines, UI controllers, CSS & microscopy plates
│   ├── site-shell.js / site-shell.css   # Shared skip links, focus trap, Apps switcher, Ctrl+K, SW reg & update toast
│   ├── lab-3d-common.js                 # Shared 3D Lab theme/storage sync & SFX toggle helpers
│   ├── finder.css / finder-workbenches.css # Lean eager shell CSS + lazy-loaded workbench CSS
│   ├── lessons-sync.js / lessons-extractors.js / lessons-export.js / lessons-ui-modals.js / lessons-ui-batch.js / lessons-learned.js
│   ├── pin-decoder.js                   # Shared pure-JS MIL/SMD PIN decoder
│   ├── engineering-tools.js             # Scanner, BOM Pedigree Auditor, Derating, Batch PSDA & PDF exporter
│   ├── radiation-tracker.js             # TID / ELDRS (TM 1019) / SEE / DD Margin Tracker
│   ├── upscreening-builder.js           # 17-spec Upscreening & SCD/SOW Delta Flow Builder
│   ├── qpl-supply-risk.js               # Multi-vendor QPL supplier & GIDEP/PCN/LTB persistence engine
│   ├── bom-validator.js / cap-*.js / res-*.js / mlcc-designer.js / precap-*.js / fa-*.js / review-dossier.js
│   └── *-calc.js & *-3d-*.js            # Calculators (DPA Metal, IPC-6012, Thermal, MSL, Wirebond) & 3D Labs
├── ecad-studio/                         # React + Vite source for ECAD Cross-Probe Studio
├── ecad-cross-probe/                    # Built offline bundle (index.html + assets/ecad-studio.js)
├── scripts/
│   ├── sync-sw.mjs                      # Deterministic tiered Service Worker generator & verifier
│   ├── gen-index.mjs                    # Deterministic docs/CODE_MAP.md generator & verifier
│   ├── lessons-server.mjs / start_server.bat # Local team baseline server (SSE live sync + backup rollback)
│   └── refresh-catalogs.mjs             # Catalog JSON snapshot export/compile, NASA fetch, & diff-stats
├── tests/                               # Split unit suites & 10 headless Chrome E2E verification files
└── .github/workflows/
    ├── ci.yml                           # SW/index/zero-innerHTML checks, unit, E2E & ECAD freshness check
    ├── pages.yml                        # GitHub Pages staging & tiered sw.js asset verification deploy
    └── catalog-refresh.yml              # Scheduled monthly NASA refresh & PR creation with diff stats
```

---

## Development, Catalogs & Verification

Requires **Node.js 18+** (Google Chrome/Chromium required for E2E suites):

```bash
# Run all unit tests + ECAD TypeScript/Vitest checks
npm test

# Run all 8 headless Chrome E2E suites
npm run test:e2e

# Rebuild ECAD Studio production bundle & re-sync sw.js
npm run build

# Verify sw.js matches all on-disk assets
npm run sw:check

# Full pre-merge verification gate (SW check + Unit + ECAD + 8× Chrome E2E)
npm run verify

# Start the optional Lessons Learned Team Baseline server (live SSE + rolling backups)
node scripts/lessons-server.mjs

# Refresh NASA catalog & inspect snapshot counts / diff stats
npm run catalog:fetch-nasa && npm run sw:sync
node scripts/refresh-catalogs.mjs --diff-stats <beforeDir> <afterDir>
```
