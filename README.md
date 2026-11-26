# DLA Mil-Spec & Standards Finder

An offline-first, zero-dependency static web application (and installable PWA) for searching electronics, aerospace, military, and semiconductor standards across **DLA Weapons Support**, **IPC / J-STD**, **JEDEC**, **NASA All Standards**, and selected industry references—alongside personal quick links and saved standard bookmarks.

## Usage

- **Directly from disk**: Open [`DLA MilSpec Finder.html`](./DLA%20MilSpec%20Finder.html) in any modern browser (keep the companion `DLA MilSpec Finder_files/` folder in the same directory).
- **Via a local server or GitHub Pages**: Serve the repository root; [`index.html`](./index.html) redirects automatically while preserving `#hash` filters, and [`sw.js`](./sw.js) + [`manifest.json`](./manifest.json) enable offline PWA installation.

## Features

- **Command Palette (`Ctrl+K` / `Cmd+K`)**: Jump immediately to any of 9,000+ standards, hardware/mil-spec glossary acronyms, quick links, tabs, or actions with keyboard navigation.
- **Smart Cross-Catalog Search All**: Multi-term relevance ranking, `<mark>` match highlighting, domain acronym/synonym expansion (`CDM`, `MSD`, `ENIG`, `BGA`, `PCB`, `EEE`, `ASIL`, `DAL`, `LFCP`, `FAIR`, etc.), and automatic fuzzy typo fallback across DLA (7,445 entries), JEDEC (1,518 entries), NASA All Standards (86 entries), curated IPC lifecycle standards, 50+ DoD/ASSIST, SAE Aerospace/Counterfeit, RTCA Avionics, NASA GSFC & ESA/ECSS Space, Automotive (AEC-Q/ISO), and ESD references, plus your saved links.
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
  - **Part & Standard Anatomy Decoder**: Color-coded segment breakdown for DLA SMD PINs (`5962R0421501VXC`), JAN microcircuits (`M38510/10101BCA`), Mil-Specs, IPC/J-STD, JEDEC, and NASA numbers with one-click jump to the governing document.
  - **RFP & Drawing-Notes Standards Scanner (ITAR/CUI-safe)**: Drag-and-drop or paste raw drawing notes, SOWs, or BOMs to extract every standard callout (DLA/MIL, IPC/J-STD, JEDEC, NASA/EEE-INST-002, ECSS, SAE AS/ARP/GEIA, RTCA DO, AEC-Q, ISO 26262/21434/21448/16750/7637, ESD) locally in-browser, resolve official links, flag outdated revisions or rescinded/superseded citations, and export Audit CSV or Markdown reports.
  - **Local Licensed-PDF Vault Linker**: Link a local or OneDrive-synced folder of licensed PDFs strictly in browser memory (zero uploads) to light up one-click **Local PDF ↗** buttons across every tab.
- **Reference & Guides Tab** (`#tab=guides`):
  - **MIL-STD-883, MIL-STD-750 & MIL-STD-202 Test Methods Directory**: Complete 355-method searchable index covering all 5 parts of **MIL-STD-883** (108 methods → `std883-1.pdf`..`std883-5.pdf`), all 5 parts of **MIL-STD-750** (206 methods → `std750-1.pdf`..`std750-5.pdf`), and **MIL-STD-202** (41 methods → DLA MIL-STD-202 index), searchable by base or revisioned method number (e.g. `2001` / `2001.4`, `2004.7`) across the guide, **Search All**, `Ctrl+K`, and the **RFP Standards Scanner**, with CSV/Markdown export.
  - **Cross-Ecosystem Standard Equivalency Matrix**: Filterable 12-domain translation table comparing **DoD / DLA ↔ NASA ↔ ESA / ECSS ↔ IPC / JEDEC ↔ Automotive / Avionics** with clickable standard links.
  - **Engineering Quick-Reference Cheat Sheets**: Tabbed reference tables for **QML / NASA EEE-INST-002 & RHA Levels**, **IPC Class 1 / 2 / 3 & Space Addenda**, **MSL Floor Life (`J-STD-020` / `J-STD-033`)**, and **PCB Surface Finishes & `IPC-4761` Via Types I–VII**.
  - **Failure-Mechanism & Test-Environment Matcher**: Filter 18 stress/failure scenarios by symptom, stress, or domain (thermal cycling, popcorning/MSL, black pad, tin whiskers, counterfeit parts, EMI/lightning/load dump, ELDRS/radiation, ESD, system/functional safety, launch vibration, additive manufacturing) to jump straight to governing standards.
  - **DLA Document Authority & Precedence Guide**: Compares all 16 DLA document types across 4 procurement tiers (`MIL-PRF`, `MIL-STD`, `MIL-DTL`, `SMD`, `VID`, `A-A`, `MIL-HDBK`, etc.) with live catalog counts and 1-click pre-filtered jumps into the DLA tab.
  - **Hardware & Mil-Spec Acronym Dictionary**: Searchable 50-term glossary (also indexed directly inside `Ctrl+K`) linking every acronym to its governing standards.
- **Dark Mode, URL Hash State & Print Stylesheet**: Follows system preference with a header toggle, syncs filters to `location.hash`, and formats cleanly for print.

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
│   ├── test-methods-data.js                 # Complete MIL-STD-883, MIL-STD-750 & MIL-STD-202 methods
│   ├── catalog-data.js                      # Compact DLA snapshot (7,445 records, ~1.07 MB)
│   ├── jedec-catalog-data.js                # Compact JEDEC snapshot (1,518 records, ~179 KB)
│   ├── nasa-catalog-data.js                 # NASA All Standards snapshot (86 records)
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
