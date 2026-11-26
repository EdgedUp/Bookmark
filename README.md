# DLA Mil-Spec & Standards Finder

An offline-first, zero-dependency static web application for searching electronics, aerospace, military, and semiconductor standards across **DLA Weapons Support**, **IPC / J-STD**, **JEDEC**, **NASA All Standards**, and selected industry references—alongside personal quick links and saved standard bookmarks.

## Usage

- **Directly from disk**: Open [`DLA MilSpec Finder.html`](./DLA%20MilSpec%20Finder.html) in any modern browser (keep the companion `DLA MilSpec Finder_files/` folder in the same directory).
- **Via a local server or GitHub Pages**: Serve the repository root; [`index.html`](./index.html) redirects automatically while preserving `#hash` filters.

## Features

- **Cross-catalog Search All**: Multi-term relevance ranking with match highlighting across DLA (7,445 entries), JEDEC (1,518 entries), NASA All Standards (86 entries), curated IPC lifecycle standards, industry references, and your saved links.
- **Cross-catalog Favorites & Recently Opened**: Star documents in DLA, JEDEC, NASA/Industry, IPC, or Search All, and revisit your last 8 opened references from the Recent strip.
- **One-click Copy Citation**: Copy formatted document numbers, revisions, titles, and URLs directly from any card or table row.
- **Personal Library & Workspace Backups**:
  - **Quick links** sidebar with drag-and-drop and keyboard reordering (up to 20 sites).
  - **My saved links** with collections, tags, notes, and IPC card linking.
  - **Undo toast** for accidental deletions of quick links, saved links, or recent history.
  - **Full workspace backup** (`Export all` / `Import all`) bundling Quick links, Saved links, Favorites, and Theme preference into one JSON file for OneDrive or device sync.
- **Local Catalog Snapshots**: Export or import refreshed **DLA**, **JEDEC**, or **NASA** JSON snapshots stored locally in **IndexedDB** (with automatic migration from legacy `localStorage` overrides).
- **Shareable URL Hash State**: Active tab, lifecycle stage, search query, and filters sync to `location.hash` (e.g., `#tab=search&q=IPC-A-610`).
- **Dark Mode & Print Stylesheet**: Follows system preference by default with a topbar Light/Dark toggle, plus clean print formatting.

## Keyboard Shortcuts

- `/` — Focus the search box for the active tab (or switch to Search All from the IPC tab).
- `Escape` — Clear the active search box.
- `←` / `→` / `Home` / `End` — Navigate primary tabs and IPC lifecycle tabs.

## Project Structure

```text
├── index.html                               # Entry redirect preserving #hash state
├── DLA MilSpec Finder.html                  # Main application page
├── DLA MilSpec Finder_files/
│   ├── finder.css                           # Consolidated light/dark/print stylesheet
│   ├── finder.js                            # UI state, lazy tab rendering, and event orchestration
│   ├── catalog-utils.js                     # Pure validation, search scoring, diffing, and CSV helpers
│   ├── storage.js                           # IndexedDB catalog store, download, and clipboard helpers
│   ├── reference-data.js                    # Curated IPC stages, industry links, and JEDEC quick refs
│   ├── catalog-data.js                      # Compact DLA Weapons Support snapshot (7,445 records)
│   ├── jedec-catalog-data.js                # JEDEC catalog snapshot (1,518 records, 46 families)
│   └── nasa-catalog-data.js                 # NASA All Standards snapshot (86 records)
└── tests/
    └── catalog-utils.test.js                # Node built-in test suite (zero dependencies)
```

## Running Tests

Requires Node.js 18+ (no `npm install` needed):

```bash
node --test tests/catalog-utils.test.js
```
