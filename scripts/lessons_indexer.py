#!/usr/bin/env python3
"""
Lessons Learned & Presentations Indexer
Zero-backend, standard-library-first crawler that indexes .pptx, .pdf, and .docx
presentations into browser-loadable (`data/lessons_catalog.js`) and AI-friendly
(`data/lessons_catalog_ai.json`) catalogs keyed cleanly by SHA-256 `file_hash`.

Usage:
  python scripts/lessons_indexer.py
  python scripts/lessons_indexer.py --source "Z:\\Engineering\\Presentations" --unc-base "\\\\fileserver\\Engineering\\Presentations"
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile

# ---------------------------------------------------------------------------
# Default Configuration (edit these defaults OR create scripts/lessons_config.json)
# ---------------------------------------------------------------------------
REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SOURCE_DIR = r"\\fileserver\Engineering\Presentations"
DEFAULT_BASE_UNC_PATH = r"\\fileserver\Engineering\Presentations"
DEFAULT_OUTPUT_DIR = str(REPO_ROOT / "data")
DEFAULT_CONTRIBUTIONS_DIR = ""  # Empty defaults to <SOURCE_DIR>/_contributions
DEFAULT_CONFIG_PATH = str(Path(__file__).resolve().parent / "lessons_config.json")

SUPPORTED_EXTENSIONS = {".pptx", ".pdf", ".docx"}
IGNORED_DIR_NAMES = {
    "_contributions",
    "_processed",
    "_archive",
    ".git",
    "node_modules",
    "__pycache__",
}

METADATA_FIELDS = (
    "title",
    "category",
    "program_or_system",
    "topic_or_component",
    "root_cause",
    "key_takeaway",
    "ai_summary",
    "tags",
    "contributor",
    "status",
)


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with file_path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def clean_title_from_filename(filename: str) -> str:
    stem = Path(filename).stem
    cleaned = re.sub(r"[_\-.]+", " ", stem)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned or filename


def build_unc_path(base_unc: str, relative_path: str) -> str:
    base = (base_unc or "").strip().rstrip("\\/")
    rel_win = relative_path.replace("/", "\\").lstrip("\\")
    if not base:
        return rel_win
    return f"{base}\\{rel_win}"


def iso_mtime(file_path: Path) -> str:
    ts = file_path.stat().st_mtime
    return datetime.datetime.fromtimestamp(ts, tz=datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def normalize_tags(raw_tags) -> list[str]:
    if isinstance(raw_tags, list):
        items = [str(t).strip() for t in raw_tags]
    elif isinstance(raw_tags, str):
        items = [t.strip() for t in raw_tags.split(",")]
    else:
        items = []
    seen = set()
    out = []
    for t in items:
        if not t:
            continue
        key = t.lower()
        if key not in seen:
            seen.add(key)
            out.append(t)
    return out


# ---------------------------------------------------------------------------
# Pure-Stdlib Text Extraction (.pptx & .docx) + Graceful PDF Support
# ---------------------------------------------------------------------------

def _collect_xml_paragraphs(xml_bytes: bytes, tag_suffix: str) -> str:
    root = ET.fromstring(xml_bytes)
    lines = []
    for elem in root.iter():
        if elem.tag.endswith(f"}}{tag_suffix}") or elem.tag == tag_suffix:
            chunks = []
            for child in elem.iter():
                if (child.tag.endswith("}t") or child.tag == "t") and child.text:
                    chunks.append(child.text)
            text = re.sub(r"\s+", " ", "".join(chunks)).strip()
            if text:
                lines.append(text)
    return "\n".join(lines)


def extract_pptx_text(file_path: Path) -> list[dict]:
    pages = []
    with zipfile.ZipFile(file_path, "r") as zf:
        slide_names = []
        notes_map = {}
        for name in zf.namelist():
            m_slide = re.fullmatch(r"ppt/slides/slide(\d+)\.xml", name)
            if m_slide:
                slide_names.append((int(m_slide.group(1)), name))
            m_note = re.fullmatch(r"ppt/notesSlides/notesSlide(\d+)\.xml", name)
            if m_note:
                notes_map[int(m_note.group(1))] = name

        slide_names.sort(key=lambda item: item[0])
        for num, slide_name in slide_names:
            try:
                slide_text = _collect_xml_paragraphs(zf.read(slide_name), "p")
            except Exception as exc:
                slide_text = f"[Warning: slide XML parse error: {exc}]"

            notes_text = ""
            if num in notes_map:
                try:
                    raw_notes = _collect_xml_paragraphs(zf.read(notes_map[num]), "p")
                    # Strip isolated slide number placeholders if present
                    note_lines = [ln for ln in raw_notes.splitlines() if ln.strip() and ln.strip() != str(num)]
                    if note_lines:
                        notes_text = "\n[Speaker Notes] " + " ".join(note_lines)
                except Exception:
                    notes_text = ""

            combined = (slide_text + notes_text).strip()
            pages.append({
                "slide_or_page": num,
                "text": combined or "(Empty slide)",
            })
    return pages


def extract_docx_text(file_path: Path) -> list[dict]:
    with zipfile.ZipFile(file_path, "r") as zf:
        if "word/document.xml" not in zf.namelist():
            return [{"slide_or_page": 1, "text": "(No word/document.xml stream found)"}]
        root = ET.fromstring(zf.read("word/document.xml"))

    pages_lines: list[list[str]] = [[]]
    for elem in root.iter():
        local = elem.tag.split("}", 1)[-1]
        if local == "p":
            para_chunks = []
            for sub in elem.iter():
                sub_local = sub.tag.split("}", 1)[-1]
                if sub_local == "t" and sub.text:
                    para_chunks.append(sub.text)
                elif sub_local == "br":
                    br_type = ""
                    for attr_k, attr_v in sub.attrib.items():
                        if attr_k.endswith("type") or attr_k == "type":
                            br_type = attr_v
                    if br_type == "page":
                        text_before = re.sub(r"\s+", " ", "".join(para_chunks)).strip()
                        if text_before:
                            pages_lines[-1].append(text_before)
                            para_chunks = []
                        pages_lines.append([])
                elif sub_local == "lastRenderedPageBreak":
                    text_before = re.sub(r"\s+", " ", "".join(para_chunks)).strip()
                    if text_before:
                        pages_lines[-1].append(text_before)
                        para_chunks = []
                    if pages_lines[-1]:
                        pages_lines.append([])
            para_text = re.sub(r"\s+", " ", "".join(para_chunks)).strip()
            if para_text:
                pages_lines[-1].append(para_text)

    results = []
    for idx, line_list in enumerate(pages_lines, start=1):
        joined = "\n".join(line_list).strip()
        if joined or idx == 1:
            results.append({
                "slide_or_page": idx,
                "text": joined or "(Empty document)",
            })
    return results


def extract_pdf_text(file_path: Path) -> list[dict]:
    # 1. pypdf
    try:
        import pypdf  # type: ignore
        reader = pypdf.PdfReader(str(file_path))
        pages = []
        for idx, page in enumerate(reader.pages, start=1):
            txt = re.sub(r"\s+", " ", (page.extract_text() or "")).strip()
            pages.append({"slide_or_page": idx, "text": txt or "(No embedded text on page)"})
        return pages or [{"slide_or_page": 1, "text": "(Empty PDF)"}]
    except ImportError:
        pass
    except Exception as exc:
        print(f"Warning: pypdf failed on {file_path.name}: {exc}", file=sys.stderr)

    # 2. PyPDF2 fallback
    try:
        import PyPDF2  # type: ignore
        reader = PyPDF2.PdfReader(str(file_path))
        pages = []
        for idx, page in enumerate(reader.pages, start=1):
            txt = re.sub(r"\s+", " ", (page.extract_text() or "")).strip()
            pages.append({"slide_or_page": idx, "text": txt or "(No embedded text on page)"})
        return pages or [{"slide_or_page": 1, "text": "(Empty PDF)"}]
    except ImportError:
        pass
    except Exception as exc:
        print(f"Warning: PyPDF2 failed on {file_path.name}: {exc}", file=sys.stderr)

    # 3. PyMuPDF (fitz) fallback
    try:
        import fitz  # type: ignore
        doc = fitz.open(str(file_path))
        pages = []
        for idx, page in enumerate(doc, start=1):
            txt = re.sub(r"\s+", " ", (page.get_text("text") or "")).strip()
            pages.append({"slide_or_page": idx, "text": txt or "(No embedded text on page)"})
        return pages or [{"slide_or_page": 1, "text": "(Empty PDF)"}]
    except ImportError:
        pass
    except Exception as exc:
        print(f"Warning: PyMuPDF (fitz) failed on {file_path.name}: {exc}", file=sys.stderr)

    print(
        f"Warning: Optional PDF parser ('pypdf', 'PyPDF2', or 'fitz') not installed; "
        f"indexed {file_path.name} with metadata-only placeholder.",
        file=sys.stderr,
    )
    return [{
        "slide_or_page": 1,
        "text": (
            f"[PDF text extraction unavailable: install pypdf or PyMuPDF (`pip install pypdf`) "
            f"to extract text from {file_path.name}]"
        ),
    }]


def extract_document_text(file_path: Path, ext: str) -> list[dict]:
    ext_lower = ext.lower()
    if ext_lower == "pptx":
        return extract_pptx_text(file_path)
    if ext_lower == "docx":
        return extract_docx_text(file_path)
    if ext_lower == "pdf":
        return extract_pdf_text(file_path)
    return []


# ---------------------------------------------------------------------------
# Catalog Load / Contribution Merge / Output Writers
# ---------------------------------------------------------------------------

def load_existing_catalog(output_dir: Path) -> dict:
    ai_json = output_dir / "lessons_catalog_ai.json"
    if ai_json.exists():
        try:
            data = json.loads(ai_json.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("records"), dict):
                return data
        except Exception as exc:
            print(f"Warning: could not parse {ai_json}: {exc}", file=sys.stderr)

    js_path = output_dir / "lessons_catalog.js"
    if js_path.exists():
        try:
            raw = js_path.read_text(encoding="utf-8").strip()
            m = re.match(r"^\s*(?:window\.LESSONS_CATALOG\s*=\s*)(\{[\s\S]*\})\s*;?\s*$", raw)
            if m:
                data = json.loads(m.group(1))
                if isinstance(data, dict) and isinstance(data.get("records"), dict):
                    return data
        except Exception as exc:
            print(f"Warning: could not parse {js_path}: {exc}", file=sys.stderr)

    return {"schema_version": "1.0", "records": {}}


def sanitize_metadata_patch(patch: dict) -> dict:
    cleaned = {}
    for field in METADATA_FIELDS:
        if field not in patch:
            continue
        val = patch[field]
        if field == "tags":
            cleaned["tags"] = normalize_tags(val)
        elif field == "status":
            s = str(val or "").strip().lower()
            if s in ("verified", "needs_metadata"):
                cleaned["status"] = s
        else:
            cleaned[field] = str(val or "").strip()
    return cleaned


def _extract_contribution_items(payload) -> list[tuple[str, dict]]:
    items = []
    if isinstance(payload, list):
        for entry in payload:
            items.extend(_extract_contribution_items(entry))
    elif isinstance(payload, dict):
        if isinstance(payload.get("records"), dict):
            for fhash, rec in payload["records"].items():
                if isinstance(rec, dict):
                    h = str(rec.get("file_hash") or fhash).strip().lower()
                    if h:
                        items.append((h, rec))
        elif isinstance(payload.get("file_hash"), str) and payload["file_hash"].strip():
            items.append((payload["file_hash"].strip().lower(), payload))
    return items


def merge_contributions(contributions_dir: Path, existing_records: dict) -> tuple[dict, int, int]:
    """Reads all *.json in _contributions/, merges into metadata_by_hash, and archives them."""
    merged_patches: dict[str, dict] = {}
    if not contributions_dir.exists() or not contributions_dir.is_dir():
        return merged_patches, 0, 0

    pending = sorted(
        [p for p in contributions_dir.iterdir() if p.is_file() and p.suffix.lower() == ".json"],
        key=lambda p: (p.stat().st_mtime, p.name),
    )
    if not pending:
        return merged_patches, 0, 0

    processed_dir = contributions_dir / "_processed"
    processed_dir.mkdir(parents=True, exist_ok=True)
    applied_records = 0
    archived_files = 0

    for contrib_file in pending:
        try:
            raw_data = json.loads(contrib_file.read_text(encoding="utf-8-sig"))
        except Exception as exc:
            print(f"Warning: skipping malformed contribution {contrib_file.name}: {exc}", file=sys.stderr)
            continue

        pairs = _extract_contribution_items(raw_data)
        if not pairs:
            print(f"Warning: no valid file_hash entries in {contrib_file.name}; skipping.", file=sys.stderr)
            continue

        for fhash, raw_rec in pairs:
            patch = sanitize_metadata_patch(raw_rec)
            # Default a user-submitted edit to "verified" unless explicitly tagged needs_metadata
            if "status" not in patch and any(
                patch.get(k) for k in ("title", "category", "key_takeaway", "root_cause", "ai_summary")
            ):
                patch["status"] = "verified"

            target = dict(existing_records.get(fhash) or {})
            target.update(merged_patches.get(fhash) or {})
            target.update(patch)
            merged_patches[fhash] = target
            applied_records += 1

        dest = processed_dir / contrib_file.name
        if dest.exists():
            stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            dest = processed_dir / f"{contrib_file.stem}_{stamp}{contrib_file.suffix}"
        shutil.move(str(contrib_file), str(dest))
        archived_files += 1

    return merged_patches, applied_records, archived_files


def crawl_presentation_files(source_dir: Path) -> list[Path]:
    discovered: list[Path] = []
    if not source_dir.exists():
        return discovered

    for root, dirs, files in os.walk(source_dir):
        dirs[:] = sorted(
            d for d in dirs if not d.startswith(".") and d not in IGNORED_DIR_NAMES
        )
        for fname in sorted(files):
            if fname.startswith(".") or fname.startswith("~$"):
                continue
            fpath = Path(root) / fname
            if fpath.suffix.lower() in SUPPORTED_EXTENSIONS:
                discovered.append(fpath)
    return discovered


def write_text_atomic(target_path: Path, text: str) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target_path.name}.", dir=str(target_path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
        os.replace(tmp_name, target_path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def has_meaningful_metadata(rec: dict) -> bool:
    return any(
        [
            bool(rec.get("category")),
            bool(rec.get("program_or_system")),
            bool(rec.get("topic_or_component")),
            bool(rec.get("root_cause")),
            bool(rec.get("key_takeaway")),
            bool(rec.get("ai_summary")),
            bool(rec.get("tags")),
        ]
    )


def run_indexer(
    source_dir: Path,
    base_unc_path: str,
    output_dir: Path,
    contributions_dir: Path,
    force_extract: bool = False,
    keep_missing: bool = False,
) -> dict:
    if not source_dir.exists() or not source_dir.is_dir():
        raise FileNotFoundError(f"Source directory does not exist: {source_dir}")

    existing_catalog = load_existing_catalog(output_dir)
    existing_records: dict = dict(existing_catalog.get("records") or {})

    contrib_patches, contrib_count, archived_count = merge_contributions(
        contributions_dir, existing_records
    )

    files = crawl_presentation_files(source_dir)
    next_records: dict[str, dict] = {}
    new_files_count = 0
    reused_count = 0
    extracted_count = 0

    for fpath in files:
        file_hash = compute_sha256(fpath)
        rel_path = fpath.relative_to(source_dir).as_posix()
        file_type = fpath.suffix.lower().lstrip(".")
        mod_iso = iso_mtime(fpath)
        unc = build_unc_path(base_unc_path, rel_path)

        prev = existing_records.get(file_hash) or {}
        patch = contrib_patches.get(file_hash) or {}
        merged_meta = {**prev, **patch}

        if not force_extract and isinstance(prev.get("extracted_text"), list) and prev.get("extracted_text"):
            extracted = prev["extracted_text"]
            reused_count += 1
        else:
            try:
                extracted = extract_document_text(fpath, file_type)
                extracted_count += 1
            except Exception as exc:
                print(f"Warning: failed extracting text from {fpath.name}: {exc}", file=sys.stderr)
                extracted = [{"slide_or_page": 1, "text": f"[Text extraction error: {exc}]"}]

        if file_hash not in existing_records and file_hash not in contrib_patches:
            new_files_count += 1

        explicit_status = str(merged_meta.get("status") or "").strip().lower()
        if explicit_status == "verified":
            status = "verified"
        elif explicit_status == "needs_metadata":
            status = "needs_metadata"
        else:
            status = "verified" if has_meaningful_metadata(merged_meta) else "needs_metadata"

        record = {
            "file_hash": file_hash,
            "filename": fpath.name,
            "relative_path": rel_path,
            "unc_path": unc,
            "file_type": file_type,
            "modified_date": mod_iso,
            "extracted_text": extracted,
            "title": str(merged_meta.get("title") or "").strip() or clean_title_from_filename(fpath.name),
            "category": str(merged_meta.get("category") or "").strip(),
            "program_or_system": str(merged_meta.get("program_or_system") or "").strip(),
            "topic_or_component": str(merged_meta.get("topic_or_component") or "").strip(),
            "root_cause": str(merged_meta.get("root_cause") or "").strip(),
            "key_takeaway": str(merged_meta.get("key_takeaway") or "").strip(),
            "ai_summary": str(merged_meta.get("ai_summary") or "").strip(),
            "tags": normalize_tags(merged_meta.get("tags")),
            "contributor": str(merged_meta.get("contributor") or "").strip(),
            "status": status,
        }
        next_records[file_hash] = record

    if keep_missing:
        for old_hash, old_rec in existing_records.items():
            if old_hash not in next_records:
                merged = dict(old_rec)
                if old_hash in contrib_patches:
                    merged.update(contrib_patches[old_hash])
                next_records[old_hash] = merged

    verified_count = sum(1 for r in next_records.values() if r.get("status") == "verified")
    needs_count = sum(1 for r in next_records.values() if r.get("status") != "verified")

    catalog_payload = {
        "schema_version": "1.0",
        "generated_at": utc_now_iso(),
        "base_unc_path": base_unc_path,
        "stats": {
            "total": len(next_records),
            "verified": verified_count,
            "needs_metadata": needs_count,
            "new_files_detected": new_files_count,
            "contributions_merged": contrib_count,
        },
        "records": next_records,
    }

    ai_json_text = json.dumps(catalog_payload, indent=2, ensure_ascii=False) + "\n"
    safe_js_json = (
        json.dumps(catalog_payload, indent=2, ensure_ascii=False)
        .replace("</", "<\\/")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )
    js_text = f"window.LESSONS_CATALOG = {safe_js_json};\n"

    write_text_atomic(output_dir / "lessons_catalog_ai.json", ai_json_text)
    write_text_atomic(output_dir / "lessons_catalog.js", js_text)

    return {
        "total": len(next_records),
        "verified": verified_count,
        "needs_metadata": needs_count,
        "new_files": new_files_count,
        "extracted": extracted_count,
        "reused": reused_count,
        "contributions_merged": contrib_count,
        "contributions_archived": archived_count,
        "output_json": str(output_dir / "lessons_catalog_ai.json"),
        "output_js": str(output_dir / "lessons_catalog.js"),
    }


def load_config_file(config_path: Path) -> dict:
    if config_path.exists() and config_path.is_file():
        try:
            data = json.loads(config_path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception as exc:
            print(f"Warning: could not parse config {config_path}: {exc}", file=sys.stderr)
    return {}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Index .pptx, .pdf, and .docx presentations into zero-backend JS & AI JSON catalogs."
    )
    parser.add_argument("--config", default=DEFAULT_CONFIG_PATH, help="Optional JSON config path")
    parser.add_argument("--source", help="Directory containing .pptx/.pdf/.docx files (UNC or local path)")
    parser.add_argument("--unc-base", help="Base Windows UNC path prepended to relative paths")
    parser.add_argument("--output-dir", help="Output folder for lessons_catalog.js and lessons_catalog_ai.json")
    parser.add_argument("--contributions-dir", help="Folder scanned for pending *_*.json metadata contributions")
    parser.add_argument("--force-extract", action="store_true", help="Re-extract document text even for known hashes")
    parser.add_argument("--keep-missing", action="store_true", help="Keep records missing from current directory scan")
    args = parser.parse_args(argv)

    cfg = load_config_file(Path(args.config)) if args.config else {}
    source_str = args.source or cfg.get("source_dir") or DEFAULT_SOURCE_DIR
    unc_base = args.unc_base or cfg.get("base_unc_path") or DEFAULT_BASE_UNC_PATH
    out_str = args.output_dir or cfg.get("output_dir") or DEFAULT_OUTPUT_DIR
    contrib_str = args.contributions_dir or cfg.get("contributions_dir") or DEFAULT_CONTRIBUTIONS_DIR

    source_dir = Path(source_str)
    output_dir = Path(out_str)
    contributions_dir = Path(contrib_str) if contrib_str else (source_dir / "_contributions")

    summary = run_indexer(
        source_dir=source_dir,
        base_unc_path=unc_base,
        output_dir=output_dir,
        contributions_dir=contributions_dir,
        force_extract=args.force_extract,
        keep_missing=args.keep_missing,
    )
    print(
        f"Indexed {summary['total']} file(s) "
        f"[verified={summary['verified']}, needs_metadata={summary['needs_metadata']}, "
        f"new={summary['new_files']}, contributions_merged={summary['contributions_merged']}]."
    )
    print(f"Wrote {summary['output_js']}")
    print(f"Wrote {summary['output_json']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
