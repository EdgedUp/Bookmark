# Lessons Learned & Presentations Indexer Guide

An offline, zero-backend **Lessons Learned & Presentations** knowledge base (`lessons-learned.html`) backed by `data/lessons_catalog.js` and `data/lessons_catalog_ai.json`. Works over `file://`, Windows mapped/UNC shares, corporate intranets, and GitHub Pages with zero third-party CDNs.

---

## 1. Configuring the Target Folder & UNC Path

Edit the top of `scripts/run_indexer.bat` (or create an optional `scripts/lessons_config.json`):

### Option A — Edit `scripts/run_indexer.bat` (Recommended for Windows)
```bat
set "SOURCE_DIR=\\fileserver\Engineering\Presentations"
set "BASE_UNC_PATH=\\fileserver\Engineering\Presentations"
```

### Option B — Optional `scripts/lessons_config.json`
```json
{
  "source_dir": "\\\\fileserver\\Engineering\\Presentations",
  "base_unc_path": "\\\\fileserver\\Engineering\\Presentations",
  "output_dir": "./data",
  "contributions_dir": "\\\\fileserver\\Engineering\\Presentations\\_contributions"
}
```

### Option C — In-Browser Settings (`Settings / UNC`)
Inside `lessons-learned.html`, click **Settings / UNC** to customize the Base UNC Path stored locally in the browser (applied immediately when scanning folders or copying UNC paths).

---

## 2. Running the Indexer (`.pptx`, `.docx`, `.pdf`)

- **Windows Double-Click:** Run [`scripts/run_indexer.bat`](./scripts/run_indexer.bat)
- **CLI (Windows / Linux / macOS):**
  ```bash
  python3 scripts/lessons_indexer.py \
    --source "/path/to/Presentations" \
    --unc-base "\\\\fileserver\\Engineering\\Presentations"
  ```

### What the Python Indexer Does
1. Crawls `--source` recursively for `.pptx`, `.docx`, and `.pdf` (ignoring `~$*` Office temp locks and `_contributions/_processed` folders).
2. Computes the SHA-256 `file_hash` of every file so **moving or renaming a presentation never orphans its metadata**.
3. Extracts full slide/page text using **Python standard library only** (`zipfile` + `xml.etree.ElementTree`) for `.pptx` and `.docx` (plus optional `pypdf` / `PyPDF2` / `fitz` for `.pdf`, falling back cleanly if uninstalled).
4. Reads and merges any pending JSON edits in `<SOURCE_DIR>/_contributions/*.json`, then moves processed contribution files to `_contributions/_processed/`.
5. Preserves verified metadata on unchanged hashes and marks new files `status: "needs_metadata"`.
6. Outputs two synchronized catalog files:
   - `data/lessons_catalog.js` (`window.LESSONS_CATALOG = ...` for zero-server `file://` loading)
   - `data/lessons_catalog_ai.json` (cleanly formatted JSON ready for LLM batch summarization)

---

## 3. Pre-Upload Copilot Intake & Manual Scanning

### Fast Recommended Workflow (Stage First → Prompt Copilot → Upload Verified)
If your work Windows Copilot cannot search network shares or OneDrive folders directly without files attached in the prompt:
1. Click **⬆ Upload Files (Copilot)** in the top bar (or toolbar) and select/drop your `.pptx`, `.pdf`, or `.docx` files. Files are hashed and text-extracted locally in **staging** — nothing is added to the catalog yet.
2. In **Step 2**, pick how you want to feed Windows Copilot:
   - **Attach These Files Directly in Copilot (Recommended):** Copies a compact prompt tailored for the files you attach directly in Windows Copilot (best in batches of 3–5).
   - **Single Text Packet (.txt):** Downloads **one tiny `.txt` file** containing smart-prioritized slide/page text (`Download Text Packet (.txt)`) so you can attach a single `.txt` file for 10–20 presentations at once instead of uploading dozens of binaries.
   - **Paste Extracted Text Inline:** Embeds prioritized slide/page text right inside the copied prompt.
3. Paste Copilot's reply (**JSONL, JSON, Markdown tables, CSV, or partial replies**) into **Step 3** to tag the staged files, then click **Upload to Catalog** when ready.

### Folder Rescan & Multi-User Editing

1. Open `lessons-learned.html` directly from disk or HTTP.
2. Click **Scan Folder for New Files** in the top bar and pick a presentation subfolder (e.g. `F:\Presentations`), **or** click **Browse Drive / Share** to scan a drive root (`F:\`, `Z:\`) or network share directly (or drag and drop folders/files onto the page).
   > **1-Click Rescan Across Sessions:** Folders selected with **Scan Folder for New Files** are remembered automatically in browser IndexedDB. On your next visit or refresh, a **Rescan "<Folder>"** button appears in the top bar so you can re-confirm permission in 1 click without navigating folder trees again (use **Settings / UNC → Forget Saved Folder** to clear it).
   > **Note (`"Can't open this folder because it contains system files"`):** Chrome/Edge's File System Access picker blocks selecting an entire drive root like `F:\` or top-level system directories for direct write access. Clicking **Browse Drive / Share** (or the inline Compatibility Mode button) bypasses this browser block cleanly while still computing SHA-256 hashes and flagging new files.
   > **In-Browser `.pptx` / `.docx` / `.pdf` Extraction:** Scanning or dropping `.pptx`, `.docx`, and digital `.pdf` files automatically unpacks slide text, speaker notes, Word pages, and PDF text streams in-browser, making new files immediately searchable and previewable before running Python. If your Base Path is still the sample `\\fileserver\...`, an inline banner prompts you to set your real folder path.
3. Any newly discovered `.pptx` / `.pdf` / `.docx` files appear immediately in the **Needs Metadata** banner/queue.
4. Click **Edit / Add Metadata** on a single card **or** click **Copilot AI Export / Import** for bulk enrichment with **Windows / Microsoft 365 Copilot**:
   - **Single card:** Click **Copy Prompt for AI**, run it in Copilot, paste JSON back in, and click **Save Metadata**.
   - **Windows Copilot Bulk Workflow:**
     1. Open **Copilot AI Export / Import** — the modal includes built-in step-by-step instructions for prompting Copilot.
     2. Enter your **OneDrive / SharePoint or Windows Folder Location** and choose **OneDrive / SharePoint Filename Lookup**, **Direct File Attachment Prompt**, **Single Text Packet (.txt)**, or **Self-Contained Prompt**.
     3. Export unverified files in chunks of **5–15** with **Copy Copilot Prompt**, **Download Prompt (.txt)**, or **Download Unverified List (.csv)**.
     4. Paste Copilot's reply (accepts **JSON, JSONL, Markdown tables, CSV/TSV, or truncated/partial JSON**) — records match cleanly by Short ID (`L001`), filename, path, or stem even without 64-char hashes.
     - Saving writes `ai_batch_<timestamp>.json` into `_contributions/` when directory write access was granted, or downloads it as a fallback.
5. Use the toolbar **Sort** dropdown (`Needs Metadata First`, `Newest`, `Title A–Z`, `Category`, `Verified First`) and **Export CSV** / **Export Markdown** to build Excel or Design Review briefing handouts from your active filter set.
6. On the next run of `scripts/run_indexer.bat`, all team contributions in `_contributions/` are automatically merged and archived without overwrite conflicts.

### Zero-Setup Team Baseline (`scripts/start_server.bat` / `npm run serve`)

For a true zero-setup catalog where **every team member and Incognito session** automatically loads the exact same list without needing to manually select folders first:

1. Start the built-in site server (zero npm dependencies — uses Node.js standard library):
   - **Windows Double-Click:** [`scripts/start_server.bat`](./scripts/start_server.bat)
   - **CLI:** `npm run serve` (or `node scripts/lessons-server.mjs --port 8080`)
2. Open the printed URL (e.g. `http://localhost:8080/lessons-learned.html` or `http://<your-PC-IP>:8080/lessons-learned.html`).
3. **Zero Manual Folder Selection for Visitors:** Any visitor or Incognito browser immediately sees every lesson stored in [`data/lessons_catalog.js`](./data/lessons_catalog.js) and [`data/lessons_catalog_ai.json`](./data/lessons_catalog_ai.json). `DLA MilSpec Finder.html` Unified Search and Failure Analysis Workbench also search that shared baseline automatically.
4. **Cumulative Multi-Folder Baselining:** Anyone can click **+ Link & Baseline Folder…** (or edit, batch-tag, delete, or restore cards) at any time — changes automatically save back into `data/lessons_catalog.js` and `data/lessons_catalog_ai.json` on disk, drop the 3 initial demo samples once real files exist, track linked folders (`linked_folders`), and keep same-named files from distinct folders separate.
5. **Static / `file://` Exports:** Even without the Node server, clicking **Save to data/…** writes updated `lessons_catalog.js` & `lessons_catalog_ai.json` directly into your chosen `data/` folder (or downloads `lessons_catalog.js`).

### Shared Windows / OneDrive Folder Sync (Team-Wide Consistent List)

To ensure everyone (including **Incognito** windows and fresh browsers) sees the exact same Lessons Learned catalog instead of per-browser local drafts:

1. Click **Connect Shared Folder…** in the Shared Folder bar above the queue (or **Upload & Sync ▾ → Connect / Sync Shared Folder**) and pick your team's shared Windows network share (`\\server\share\Presentations`, `F:\Presentations`) or synced **OneDrive / SharePoint** folder.
2. **Authoritative Shared Mode:** Connecting enters **Shared Folder Mode**, reading `<SharedFolder>/lessons_catalog.json` + pending `_contributions/*.json` + on-disk presentations directly—excluding unrelated local browser drafts and demo sample cards. `DLA MilSpec Finder.html` Unified Search and Failure Analysis Workbench read this same active shared catalog.
3. **Concurrent Edits, Deletes & Restores (`Read / Write`):** Single-card edits, AI batch imports, bulk updates, deletions, and restores merge chronologically by `updated_at` / `deleted_at` (with delete tombstones in `deleted_tombstones` and `_contributions/delete_*.json` / `restore_*.json`) and automatically write back to `<SharedFolder>/lessons_catalog.json` without overwriting teammates' edits or different OneDrive timestamps (`lastModified`).
4. **Read-Only & Compatibility Mode:** If a share is read-only or opened from `file://`, click **Compatibility Mode…** (`<SharedFolder>` picker). Browsers with read-only access still load the shared list cleanly and download `_contributions/*.json` or updated `lessons_catalog.json` via **Save lessons_catalog.json** / **Backup & Recovery… → Export Shared lessons_catalog.json**.
5. **Cleaning Legacy Browser Duplicates:** If a browser accumulated multi-depth duplicate paths from older scans, use **Settings / UNC → 🧹 Deduplicate Now** to collapse unambiguous matching suffixes without merging distinct subfolders that share a filename (such as `2024/Summary.pptx` vs `2025/Summary.pptx`).

---

## 3B. Opening & Previewing Files

Every card (plus the Metadata Editor header and Preview modal toolbar) provides **Open File** and **Preview**:

1. **Scanned / Dropped Session Files (Works over both HTTP and `file://`):** After clicking **Scan Folder for New Files**, **Browse Drive / Share**, or dragging/dropping folders onto the page, clicking **Open File** (or **Open PDF ↗**) launches the actual file directly via a temporary in-memory `blob:` handle. For `.pdf` files, **Preview** embeds the live PDF directly in an interactive viewer above extracted page text.
2. **Opened Locally (`file://`):** When opening `lessons-learned.html` from disk or a Windows share, **Open File** renders a direct `file://` link to the UNC or mapped drive path (configurable under **Settings / UNC**).
3. **HTTP / Hosted Web Shares:** When hosted on an intranet/GitHub Pages server without having scanned the folder yet, browsers block `file://` navigation from `http(s)://`. Clicking **Open File** automatically copies the UNC/drive path and shows a `Win+R` → `Ctrl+V` → `Enter` bar alongside a 1-click **Browse Drive / Share to Open Directly** button; URLs starting with `http://` or `https://` open directly in a new tab.
4. **Slide / Page Text Preview:** Clicking **Preview** (or any presentation title) opens the full multi-slide/page extracted text reader with active search term highlighting—even when you don't have network share access handy.

---

## 3C. Interactive Topic Explorer, View Modes & Deleting Lessons

- **Visual Topic Explorer:** Above the filters, color-coded category cards show counts, verified progress bars, and top topics (`Failure Analysis`, `Reliability`, `Design`, `Manufacturing`, `Test`, `Process`, plus `Uncategorized`). Switch between **Popular Tags**, **Components & Topics**, and **Programs & Systems** pills, or click category/tag badges directly on any card; removable active filter chips let you mix and clear filters without hunting through dropdowns.
- **View Layouts:** Switch between **⊞ Cards**, **🗂 By Category** (collapsible topic sections), **🚀 By Program** (collapsible program shelves), and **☰ Compact** rows using the toolbar toggle.
- **Deleting & Restoring Lessons:** Click **Delete** on any card (or inside **Preview** / **Edit Metadata**) to open an *"Are you sure you want to delete this file?"* confirmation dialog. Confirming removes the entry from your browser catalog without touching the original `.pptx`/`.pdf`/`.docx` file on disk or the network share. Deleted entries from the shipped catalog can be restored anytime under **Settings / UNC → Restore Deleted (N)** (or by rescanning/re-uploading the file).

---

## 4. Schema Reference (`records[file_hash]`)

| Field | Source | Description |
| --- | --- | --- |
| `file_hash` | Auto (SHA-256) | Stable primary key surviving file moves/renames |
| `filename`, `relative_path`, `unc_path` | Auto | File name, repo-relative path, and copyable Windows UNC path |
| `file_type`, `modified_date` | Auto | `pptx` \| `pdf` \| `docx` and ISO 8601 timestamp |
| `extracted_text` | Auto | Array of `{ slide_or_page, text }` objects |
| `title`, `category`, `program_or_system`, `topic_or_component` | User / AI | Core catalog filters |
| `root_cause`, `key_takeaway`, `ai_summary`, `tags`, `contributor` | User / AI | Searchable engineering lessons & keywords |
| `status` | User / Auto | `"verified"` or `"needs_metadata"` |
