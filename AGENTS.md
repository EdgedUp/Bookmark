# AGENTS.md

## Testing & Verification Workflow

- **Do NOT run the full E2E test suite (`npm run test:e2e` or `npm run verify`) after minor or intermediate edits.**
- Rely on fast checks during incremental edits (e.g., `npm run sw:check`, `npm run index:check`, `npm run test:quiet`, `npm run test:unit:quiet`, `npm run test:ecad`, or targeted runs like `node --test --test-reporter=dot <file>`).
- Run targeted or full E2E tests **only** after completing a logical feature/fix milestone or when explicitly requested.
- Prefer quiet reporters (`test:quiet`, `test:unit:quiet`, `test:e2e:quiet`) to avoid multi-KB TAP passing logs.
- Before committing/pushing, after the **final** edit (including tests), run `npm run index:gen && npm run sw:check && npm run assets:check && npm run index:check` (stage rebuilt viewer assets with `git add -A pcb-3d-viewer`).
- Snapshot/API pushes cannot delete files, so superseded hashed chunks orphan on `main` even when the local final gate passes. `.github/workflows/prune-pcb3d-assets.yml` auto-prunes them on push to `main` (touching `pcb-3d-viewer/**`/`sw.js`): `node scripts/check-pcb3d-assets.mjs --prune` deletes only chunks unreachable from `pcb-3d-viewer/index.html` through live bundles (never counting `sw.js` as a reachability root), refuses if a live asset is missing, then resyncs `sw.js` and commits deletions with `[skip prune]`. Expect a bot prune commit after snapshot pushes; pull it before the next push. Never use `git add pcb-3d-viewer/assets/*` (adds without deletions) — always `git add -A pcb-3d-viewer`.

## Token-Efficiency Rules

- Jump via `rg <symbol> docs/CODE_MAP.md` before scanning large files; always read narrow `StartLine`/`EndLine` slices instead of full monoliths.
- Skip `ecad-cross-probe/assets/*`, `sw.js`, and `DLA MilSpec Finder_files/*-data.js` (also excluded in `.rgignore`) unless directly editing data or `scripts/sync-sw.mjs`.
- Run `npm run index:gen` after adding/moving modules or major symbols, and `npm run sw:sync` after modifying HTML/CSS/JS/ECAD assets.

## Hard Guardrails (Never Violate)

- **Zero `innerHTML =`**, **zero `eval`**, **zero external CDNs**, and **100% `file://` compatibility** (use `el(...)` / `textContent` / `replaceChildren()`).
- Keep `DLA MilSpec Finder.html` `<head>` `script[src]` count **`<= 15`** (asserted by `tests/e2e.test.js`; keep `site-shell.js` at end of `<body>`).
- Never mutate git-tracked `data/` files during tests; keep `window.LESSONS_SITE_API` HTTP-only (stripped when `sw.js` caches `lessons_catalog.js`).
- After editing `ecad-studio/src/`, run `npm run build:ecad` and `npm run sw:sync`.
- When changing `ExportGateway` / redacted exports, audit every serialized field at every call site (including derived/orphan/unmapped fields) and fail closed on opaque/binary payloads.

## Feature → File → Targeted Test Map

| Area | Primary Files | Fast Check / Targeted E2E |
|---|---|---|
| Finder Core & Shell | `DLA MilSpec Finder.html`, `finder.js`, `finder.css`, `finder-search-ui.js`, `finder-saved-ui.js`, `storage.js` | `tests/catalog-utils.test.js` / `tests/e2e.test.js`, `tests/e2e-workflows.test.js` |
| Finder Tools & Guides | `finder-tools-ui.js`, `finder-guides-ui.js`, `engineering-tools.js`, `pin-decoder.js`, `pdf-report.js`, `review-dossier.js` | `tests/engineering-tools.test.js` / `tests/e2e.test.js` |
| Lazy Workbenches | `finder-workbenches.css`, `precap-fundamentals.css`, `cap-*.js`, `res-*.js`, `bom-validator.js`, `precap-inspector.js`, `fa-*.js`, `mlcc-designer.js` | `tests/workbenches-passives.test.js`, `tests/workbenches-labs-calcs.test.js` |
| Shared Site Shell | `site-shell.js`, `site-shell.css` (SW reg, update toast, skip link, focus trap, Apps menu, standalone `Ctrl+K`) | `tests/catalog-utils.test.js` / `tests/e2e-workflows.test.js` |
| Lessons Learned (UI/Engine) | `lessons-learned.html`, `lessons-learned.css`, `lessons-sync.js`, `lessons-extractors.js`, `lessons-export.js`, `lessons-ui-modals.js`, `lessons-ui-batch.js`, `lessons-learned.js` | `tests/lessons-learned.test.js` / `tests/lessons-e2e.test.js`, `tests/lessons-e2e-sync.test.js` |
| Lessons Team Server | `scripts/lessons-server.mjs`, `scripts/start_server.bat`, `scripts/lessons_indexer.py` | `tests/lessons-learned.test.js` / `tests/lessons-e2e-sync.test.js` |
| ECAD Cross-Probe Studio | `ecad-studio/src/**` → `npm run build:ecad` → `ecad-cross-probe/` | `npm run test:ecad` / `tests/ecad-e2e.test.js` |
| 3D IPC-2581 PCB Viewer | `pcb-3d-studio/src/**` → `npm run build:pcb3d` → `pcb-3d-viewer/` | `npm run test:pcb3d` / `tests/pcb-3d-e2e.test.js` |
| 3D Labs Shared Shell | `lab-3d-common.js` (theme/storage sync + SFX toggle for all 4 3D labs) | `tests/workbenches-labs-calcs.test.js` |
| 3D Pre-Cap / Wire / X-Ray / C-SAM | `{precap,wirebond,xray,csam}-3d-*.{html,js,css}` | `tests/{precap,wirebond,xray,csam}-3d-e2e.test.js` |
| CE Quiz Arena | `ce-quiz.html`, `ce-quiz-engine.js`, `ce-quiz.css`, `ce-quiz-data.js` | `tests/ce-quiz-e2e.test.js` |
| PWA / CI / Pages / Index | `scripts/sync-sw.mjs`, `sw.js`, `scripts/gen-index.mjs`, `docs/CODE_MAP.md`, `.github/workflows/*.yml` | `npm run sw:check && npm run index:check` |

## Shared Storage Keys

`dla-milspec-theme-v1` (7-theme sync across Finder, Lessons, 3D Labs, Quiz, ECAD) · `dla-milspec-active-bom-v1` (Active Project BOM handoff) · `dla_lessons_*` (overlay, vault, tombstones, shared folder, pinned, dossier snapshot).
