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

## 3. Manual In-Browser Scanning & Multi-User Editing

1. Open `lessons-learned.html` directly from disk or HTTP.
2. Click **Scan Folder for New Files** in the top bar and pick a presentation subfolder (e.g. `F:\Presentations`), **or** click **Browse Drive / Share** to scan a drive root (`F:\`, `Z:\`) or network share directly (or drag and drop folders/files onto the page).
   > **1-Click Rescan Across Sessions:** Folders selected with **Scan Folder for New Files** are remembered automatically in browser IndexedDB. On your next visit or refresh, a **Rescan "<Folder>"** button appears in the top bar so you can re-confirm permission in 1 click without navigating folder trees again (use **Settings / UNC → Forget Saved Folder** to clear it).
   > **Note (`"Can't open this folder because it contains system files"`):** Chrome/Edge's File System Access picker blocks selecting an entire drive root like `F:\` or top-level system directories for direct write access. Clicking **Browse Drive / Share** (or the inline Compatibility Mode button) bypasses this browser block cleanly while still computing SHA-256 hashes and flagging new files.
   > **In-Browser `.pptx` / `.docx` Extraction:** Scanning or dropping `.pptx` and `.docx` files automatically unpacks slide text, speaker notes, and Word pages in-browser (`DecompressionStream` + XML parser), making new files immediately searchable and previewable before running Python. If your Base Path is still the sample `\\fileserver\...`, an inline banner prompts you to set your real folder path.
3. Any newly discovered `.pptx` / `.pdf` / `.docx` files appear immediately in the **Needs Metadata** banner/queue.
4. Click **Edit / Add Metadata** on a single card **or** click **Copilot AI Export / Import** for bulk enrichment with **Windows / Microsoft 365 Copilot**:
   - **Single card:** Click **Copy Prompt for AI**, run it in Copilot, paste JSON back in, and click **Save Metadata**.
   - **Windows Copilot Bulk Workflow:**
     1. Open **Copilot AI Export / Import** — the modal includes built-in step-by-step instructions for prompting Copilot.
     2. Enter your **OneDrive / SharePoint or Windows Folder Location** and choose **OneDrive / SharePoint Filename Lookup** (for Copilot to open files in your folder) or **Self-Contained Prompt** (embeds slide/page/PDF text extracted locally).
     3. Export unverified files in chunks of **5–15** with **Copy Copilot Prompt**, **Download Prompt (.txt)**, or **Download Unverified List (.csv)**.
     4. Paste Copilot's reply (accepts **JSON, JSONL, Markdown tables, CSV/TSV, or truncated/partial JSON**) — records match cleanly by Short ID (`L001`), filename, path, or stem even without 64-char hashes.
     - Saving writes `ai_batch_<timestamp>.json` into `_contributions/` when directory write access was granted, or downloads it as a fallback.
5. Use the toolbar **Sort** dropdown (`Needs Metadata First`, `Newest`, `Title A–Z`, `Category`, `Verified First`) and **Export CSV** / **Export Markdown** to build Excel or Design Review briefing handouts from your active filter set.
6. On the next run of `scripts/run_indexer.bat`, all team contributions in `_contributions/` are automatically merged and archived without overwrite conflicts.

---

## 3B. Opening & Previewing Files

Every card (plus the Metadata Editor header and Preview modal toolbar) provides **Open File** and **Preview**:

1. **Scanned / Dropped Session Files (Works over both HTTP and `file://`):** After clicking **Scan Folder for New Files**, **Browse Drive / Share**, or dragging/dropping folders onto the page, clicking **Open File** (or **Open PDF ↗**) launches the actual file directly via a temporary in-memory `blob:` handle. For `.pdf` files, **Preview** embeds the live PDF directly in an interactive viewer above extracted page text.
2. **Opened Locally (`file://`):** When opening `lessons-learned.html` from disk or a Windows share, **Open File** renders a direct `file://` link to the UNC or mapped drive path (configurable under **Settings / UNC**).
3. **HTTP / Hosted Web Shares:** When hosted on an intranet/GitHub Pages server without having scanned the folder yet, browsers block `file://` navigation from `http(s)://`. Clicking **Open File** automatically copies the UNC/drive path and shows a `Win+R` → `Ctrl+V` → `Enter` bar alongside a 1-click **Browse Drive / Share to Open Directly** button; URLs starting with `http://` or `https://` open directly in a new tab.
4. **Slide / Page Text Preview:** Clicking **Preview** (or any presentation title) opens the full multi-slide/page extracted text reader with active search term highlighting—even when you don't have network share access handy.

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
