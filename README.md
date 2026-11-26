# DLA Mil-Spec & Standards Finder

An offline-first, zero-dependency static web application (and installable PWA) for searching electronics, aerospace, military, and semiconductor standards across **DLA Weapons Support**, **IPC / J-STD**, **JEDEC**, **NASA All Standards**, and selected industry references—alongside personal quick links and saved standard bookmarks.

## Usage

- **Directly from disk**: Open [`DLA MilSpec Finder.html`](./DLA%20MilSpec%20Finder.html) in any modern browser (keep the companion `DLA MilSpec Finder_files/` folder in the same directory).
- **Via a local server or GitHub Pages**: Serve the repository root; [`index.html`](./index.html) redirects automatically while preserving `#hash` filters, and [`sw.js`](./sw.js) + [`manifest.json`](./manifest.json) enable offline PWA installation.

## Features

- **Command Palette (`Ctrl+K` / `Cmd+K`)**: Jump immediately to any of 9,000+ standards, quick links, tabs, or actions with keyboard navigation.
- **Smart Cross-Catalog Search All**: Multi-term relevance ranking, `<mark>` match highlighting, domain acronym/synonym expansion (`CDM`, `MSD`, `ENIG`, `BGA`, `PCB`, `EEE`, etc.), and automatic fuzzy typo fallback across DLA (7,445 entries), JEDEC (1,518 entries), NASA All Standards (86 entries), curated IPC lifecycle standards, industry references, and your saved links.
- **Cross-Ecosystem Related Standards**: Companion-standard chips link across DLA, NASA, IPC, JEDEC, Automotive (AEC-Q), and ESD catalogs.
- **JEDEC Status & Date Filters**: Filter JEDEC records by family and status (`Active / current`, `Reaffirmed`, `Superseded`, `Rescinded`, `Other`) and sort by document number or publication date.
- **Cross-Catalog Favorites & Recently Opened**: Star documents across every catalog and revisit your last 8 opened references from the Recent strip.
- **Export Anywhere**: One-click **Copy Citation** on every card/row plus **Export CSV** and **Copy Markdown** table actions on Search All, JEDEC, NASA & Industry, DLA, and My Saved Links.
- **Collapsible Sidebar, Personal Library & OneDrive File Sync**:
  - Toggle the left **Quick links** sidebar to reclaim horizontal space for wide tables.
  - Non-blocking **Undo toast** for accidental deletions of quick links, saved links, or recent history.
  - **Full workspace backup** (`Export all` / `Import all`) bundling Quick links, Saved links, Favorites, and Theme preference into one JSON file—plus direct **File System Access API** sync in Chromium/Edge browsers.
- **Local Catalog Snapshots**: Export or import refreshed **DLA**, **JEDEC**, or **NASA** JSON snapshots stored locally in **IndexedDB** (with automatic migration from legacy `localStorage` overrides).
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
│   ├── storage.js                           # IndexedDB store, File System Sync, clipboard/download
│   ├── reference-data.js                    # Curated IPC stages, synonyms, cross-refs, quick refs
│   ├── catalog-data.js                      # Compact DLA snapshot (7,445 records, ~1.07 MB)
│   ├── jedec-catalog-data.js                # Compact JEDEC snapshot (1,518 records, ~179 KB)
│   ├── nasa-catalog-data.js                 # NASA All Standards snapshot (86 records)
│   └── icon.svg                             # App icon for PWA manifest
├── scripts/
│   └── refresh-catalogs.mjs                 # Snapshot compiler & NASA refresh script
├── tests/
│   ├── catalog-utils.test.js                # Unit tests (Node built-in test runner)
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
node --test tests/catalog-utils.test.js
node --test tests/e2e.test.js
```
