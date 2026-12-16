#!/usr/bin/env python3
"""
Lessons Learned & Presentations Indexer
Zero-backend, standard-library-first crawler that indexes .pptx, .pdf, and .docx
presentations into browser-loadable (`data/lessons_catalog.js`) and AI-friendly
(`data/lessons_catalog_ai.json`) catalogs keyed cleanly by deterministic `file_hash` IDs.

Usage:
  python scripts/lessons_indexer.py
  python scripts/lessons_indexer.py --source "Z:\\Engineering\\Presentations" --unc-base "\\\\fileserver\\Engineering\\Presentations"
"""

from __future__ import annotations

import argparse
import base64
import datetime
import json
import os
from pathlib import Path
import posixpath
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
    "_unmatched",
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
    "severity",
    "lifecycle_phase",
    "affected_specs",
    "incident_date",
    "review_check",
    "thumbnail_data",
    "source_folder",
    "updated_at",
)

_FNV_SEEDS = (0x811C9DC5, 0x9E3779B9, 0x85EBCA6B, 0xC2B2AE35)
_FNV_PRIMES = (0x01000193, 0x010001B5, 0x010001CB, 0x010001F1)


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fnv128_hex(text: str) -> str:
    raw = text.encode("utf-8")
    out = []
    for lane in range(4):
        h = _FNV_SEEDS[lane]
        prime = _FNV_PRIMES[lane]
        for idx, b in enumerate(raw):
            h ^= b ^ ((lane * 31 + idx) & 0xFF)
            h = (h * prime) & 0xFFFFFFFF
        h ^= h >> 16
        h = (h * 0x85EBCA6B) & 0xFFFFFFFF
        h ^= h >> 13
        out.append(f"{h:08x}")
    return "".join(out)


def compute_file_id(rel_path: str) -> str:
    norm_rel = (rel_path or "").replace("\\", "/").lstrip("/").strip().lower()
    return fnv128_hex(f"ll-id-v2|{norm_rel}")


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


def norm_rel_key(rel_path: str) -> str:
    cleaned = str(rel_path or "").strip().replace("\\", "/")
    cleaned = re.sub(r"^(?:\./)+", "", cleaned).lstrip("/")
    cleaned = re.sub(r"/+", "/", cleaned)
    return cleaned.lower()


def norm_filename_key(name: str) -> str:
    base = Path(str(name or "").replace("\\", "/")).name
    return re.sub(r"\s+", " ", base).strip().lower()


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


def normalize_severity(raw_val) -> str:
    s = str(raw_val or "").strip().lower()
    if s in ("critical", "flight-safety", "flight safety", "flight-safety / critical", "high", "cat-1"):
        return "critical"
    if s in ("major", "medium", "moderate"):
        return "major"
    if s in ("advisory", "minor", "info", "low"):
        return "advisory"
    return ""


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


def _resolve_zip_rel_target(base_dir: str, target: str) -> str:
    tgt = str(target or "").strip().replace("\\", "/")
    if not tgt:
        return ""
    if tgt.startswith("/"):
        return tgt.lstrip("/")
    joined = posixpath.normpath(f"{base_dir}/{tgt}") if base_dir else posixpath.normpath(tgt)
    return joined.lstrip("/")


def _parse_rels_xml(xml_bytes: bytes, base_dir: str) -> list[dict]:
    rels = []
    try:
        root = ET.fromstring(xml_bytes)
    except Exception:
        return rels
    for elem in root.iter():
        local = elem.tag.split("}", 1)[-1]
        if local == "Relationship":
            rid = elem.attrib.get("Id") or ""
            rtype = elem.attrib.get("Type") or ""
            target = elem.attrib.get("Target") or ""
            if rid and target:
                rels.append({
                    "id": rid,
                    "type": rtype,
                    "target": _resolve_zip_rel_target(base_dir, target),
                })
    return rels


def extract_pptx_text(file_path: Path) -> list[dict]:
    pages = []
    with zipfile.ZipFile(file_path, "r") as zf:
        all_names = zf.namelist()
        name_set = set(all_names)
        lower_lookup = {n.lower(): n for n in all_names}

        def resolve_existing(path_candidate: str) -> str | None:
            if not path_candidate:
                return None
            if path_candidate in name_set:
                return path_candidate
            return lower_lookup.get(path_candidate.lower())

        slide_entries_by_num = []
        for name in all_names:
            m_slide = re.fullmatch(r"ppt/slides/slide(\d+)\.xml", name)
            if m_slide:
                slide_entries_by_num.append((int(m_slide.group(1)), name))
        slide_entries_by_num.sort(key=lambda item: item[0])

        ordered_slide_paths: list[str] = []
        seen_slides: set[str] = set()

        pres_xml_name = resolve_existing("ppt/presentation.xml")
        pres_rels_name = resolve_existing("ppt/_rels/presentation.xml.rels")
        if pres_xml_name and pres_rels_name:
            try:
                pres_rels = _parse_rels_xml(zf.read(pres_rels_name), "ppt")
                id_to_slide = {
                    r["id"]: r["target"]
                    for r in pres_rels
                    if r["type"].endswith("/slide") or "slides/" in r["target"].lower()
                }
                pres_root = ET.fromstring(zf.read(pres_xml_name))
                for elem in pres_root.iter():
                    local = elem.tag.split("}", 1)[-1]
                    if local == "sldId":
                        rid = ""
                        for ak, av in elem.attrib.items():
                            if ak.endswith("}id") or ak == "r:id":
                                rid = av
                                break
                        if rid and rid in id_to_slide:
                            resolved = resolve_existing(id_to_slide[rid])
                            if resolved and resolved not in seen_slides:
                                ordered_slide_paths.append(resolved)
                                seen_slides.add(resolved)
            except Exception:
                pass

        for _num, sname in slide_entries_by_num:
            if sname not in seen_slides:
                ordered_slide_paths.append(sname)
                seen_slides.add(sname)

        notes_by_num = {}
        for name in all_names:
            m_note = re.fullmatch(r"ppt/notesSlides/notesSlide(\d+)\.xml", name)
            if m_note:
                notes_by_num[int(m_note.group(1))] = name

        for seq_num, slide_name in enumerate(ordered_slide_paths, start=1):
            try:
                slide_text = _collect_xml_paragraphs(zf.read(slide_name), "p")
            except Exception as exc:
                slide_text = f"[Warning: slide XML parse error: {exc}]"

            slide_base = posixpath.basename(slide_name)
            slide_rels_name = resolve_existing(f"ppt/slides/_rels/{slide_base}.rels")
            note_path = None
            if slide_rels_name:
                try:
                    s_rels = _parse_rels_xml(zf.read(slide_rels_name), "ppt/slides")
                    for r in s_rels:
                        if r["type"].endswith("/notesSlide"):
                            note_path = resolve_existing(r["target"])
                            if note_path:
                                break
                except Exception:
                    note_path = None
            else:
                m_orig = re.fullmatch(r"ppt/slides/slide(\d+)\.xml", slide_name)
                if m_orig:
                    note_path = notes_by_num.get(int(m_orig.group(1)))

            notes_text = ""
            if note_path:
                try:
                    raw_notes = _collect_xml_paragraphs(zf.read(note_path), "p")
                    m_orig_num = re.fullmatch(r"ppt/slides/slide(\d+)\.xml", slide_name)
                    orig_num_str = m_orig_num.group(1) if m_orig_num else ""
                    note_lines = [
                        ln for ln in raw_notes.splitlines()
                        if ln.strip() and ln.strip() != str(seq_num) and ln.strip() != orig_num_str
                    ]
                    if note_lines:
                        notes_text = "\n[Speaker Notes] " + " ".join(note_lines)
                except Exception:
                    notes_text = ""

            combined = (slide_text + notes_text).strip()
            pages.append({
                "slide_or_page": seq_num,
                "text": combined or "(Empty slide)",
            })
    return pages


def extract_office_thumbnail(file_path: Path, ext: str, max_bytes: int = 35000) -> str:
    ext_lower = (ext or "").lower()
    if ext_lower not in ("pptx", "docx"):
        return ""
    try:
        with zipfile.ZipFile(file_path, "r") as zf:
            candidates = (
                ("docProps/thumbnail.jpeg", "image/jpeg"),
                ("docProps/thumbnail.jpg", "image/jpeg"),
                ("docProps/thumbnail.png", "image/png"),
            )
            lower_map = {n.lower(): n for n in zf.namelist()}
            for path_key, mime in candidates:
                actual = lower_map.get(path_key.lower())
                if not actual:
                    continue
                raw = zf.read(actual)
                if 0 < len(raw) <= max_bytes:
                    b64 = base64.b64encode(raw).decode("ascii")
                    return f"data:{mime};base64,{b64}"
    except Exception:
        return ""
    return ""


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


def load_shared_folder_catalog(source_dir: Path) -> dict:
    shared_json = source_dir / "lessons_catalog.json"
    if shared_json.exists() and shared_json.is_file():
        try:
            data = json.loads(shared_json.read_text(encoding="utf-8-sig"))
            if isinstance(data, dict):
                return data
        except Exception as exc:
            print(f"Warning: could not parse {shared_json}: {exc}", file=sys.stderr)
    return {}


def _normalize_tombstone_map(raw_tombstones) -> dict[str, dict]:
    out: dict[str, dict] = {}
    items: list[tuple[str, object]] = []
    if isinstance(raw_tombstones, dict):
        items = [(str(k or "").strip().lower(), v) for k, v in raw_tombstones.items()]
    elif isinstance(raw_tombstones, list):
        items = [("", v) for v in raw_tombstones]
    else:
        return out

    for fallback_key, raw_item in items:
        if isinstance(raw_item, dict):
            rel = str(raw_item.get("relative_path") or "").strip()
            fn = str(raw_item.get("filename") or "").strip()
            title = str(raw_item.get("title") or "").strip()
            deleted_at = str(raw_item.get("deleted_at") or raw_item.get("submitted_at") or "").strip()
            fhash = str(raw_item.get("file_hash") or fallback_key or "").strip().lower()
        else:
            if not raw_item or not fallback_key:
                continue
            rel = ""
            fn = ""
            title = ""
            deleted_at = ""
            fhash = fallback_key

        if not fhash and rel:
            fhash = compute_file_id(rel)
        if not fhash:
            continue

        prev = out.get(fhash)
        if prev and str(prev.get("deleted_at") or "") > deleted_at:
            continue
        out[fhash] = {
            "file_hash": fhash,
            "relative_path": rel,
            "filename": fn,
            "title": title,
            "deleted_at": deleted_at,
        }
    return out


def sanitize_metadata_patch(patch: dict) -> dict:
    cleaned = {}
    for field in METADATA_FIELDS:
        if field not in patch:
            continue
        val = patch[field]
        if field in ("tags", "affected_specs"):
            cleaned[field] = normalize_tags(val)
        elif field == "severity":
            sev = normalize_severity(val)
            if sev or str(val or "").strip() == "":
                cleaned["severity"] = sev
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
                    if h or rec.get("relative_path") or rec.get("filename"):
                        items.append((h, rec))
        elif (
            (isinstance(payload.get("file_hash"), str) and payload["file_hash"].strip())
            or payload.get("relative_path")
            or payload.get("filename")
        ):
            h = str(payload.get("file_hash") or "").strip().lower()
            items.append((h, payload))
    return items


def _extract_delete_targets(payload: dict) -> list[dict]:
    targets = []
    raw_list = payload.get("deleted")
    if isinstance(raw_list, list):
        candidates = raw_list
    elif (
        (isinstance(payload.get("file_hash"), str) and payload["file_hash"].strip())
        or payload.get("relative_path")
        or payload.get("filename")
    ):
        candidates = [payload]
    else:
        candidates = []

    for item in candidates:
        if not isinstance(item, dict):
            continue
        h = str(item.get("file_hash") or "").strip().lower()
        rel = str(item.get("relative_path") or "").strip()
        fn = str(item.get("filename") or "").strip()
        if h or rel or fn:
            targets.append(item)
    return targets


def _load_contribution_queue(contributions_dir: Path) -> tuple[list[dict], list[dict]]:
    if not contributions_dir.exists() or not contributions_dir.is_dir():
        return [], []

    pending = sorted(
        [p for p in contributions_dir.iterdir() if p.is_file() and p.suffix.lower() == ".json"],
        key=lambda p: (p.stat().st_mtime, p.name),
    )
    file_states: list[dict] = []
    entries: list[dict] = []

    for contrib_file in pending:
        try:
            raw_data = json.loads(contrib_file.read_text(encoding="utf-8-sig"))
        except Exception as exc:
            print(f"Warning: skipping malformed contribution {contrib_file.name}: {exc}", file=sys.stderr)
            continue

        raw_action = str(raw_data.get("action") or "").strip().lower() if isinstance(raw_data, dict) else ""
        if isinstance(raw_data, dict) and raw_action == "delete":
            del_targets = _extract_delete_targets(raw_data)
            if not del_targets:
                print(f"Warning: no valid delete targets in {contrib_file.name}; moving to _unmatched.", file=sys.stderr)
                file_states.append({"path": contrib_file, "matched": False})
                continue

            fstate = {"path": contrib_file, "matched": False}
            file_states.append(fstate)
            for item in del_targets:
                ts = str(
                    item.get("deleted_at")
                    or raw_data.get("deleted_at")
                    or raw_data.get("submitted_at")
                    or utc_now_iso()
                ).strip()
                entries.append({
                    "action": "delete",
                    "file_state": fstate,
                    "file_hash": str(item.get("file_hash") or "").strip().lower(),
                    "relative_path": str(item.get("relative_path") or "").strip(),
                    "filename": str(item.get("filename") or "").strip(),
                    "title": str(item.get("title") or "").strip(),
                    "deleted_at": ts,
                    "timestamp": ts,
                    "patch": {},
                })
            continue

        pairs = _extract_contribution_items(raw_data)
        if not pairs:
            print(f"Warning: no valid lesson entries in {contrib_file.name}; moving to _unmatched.", file=sys.stderr)
            file_states.append({"path": contrib_file, "matched": False})
            continue

        entry_action = "restore" if raw_action == "restore" else "upsert"
        fstate = {"path": contrib_file, "matched": False}
        file_states.append(fstate)
        for fhash, raw_rec in pairs:
            patch = sanitize_metadata_patch(raw_rec)
            if "status" not in patch and any(
                patch.get(k) for k in ("title", "category", "key_takeaway", "root_cause", "ai_summary", "review_check")
            ):
                patch["status"] = "verified"
            ts = str(
                raw_rec.get("updated_at")
                or (raw_data.get("submitted_at") if isinstance(raw_data, dict) else "")
                or ""
            ).strip()
            if ts and "updated_at" not in patch:
                patch["updated_at"] = ts
            entries.append({
                "action": entry_action,
                "file_state": fstate,
                "file_hash": str(fhash or "").strip().lower(),
                "relative_path": str(raw_rec.get("relative_path") or "").strip(),
                "filename": str(raw_rec.get("filename") or "").strip(),
                "timestamp": ts,
                "patch": patch,
            })

    return entries, file_states


def _archive_contribution_file(contrib_file: Path, dest_dir: Path) -> None:
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / contrib_file.name
    if dest.exists():
        stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        dest = dest_dir / f"{contrib_file.stem}_{stamp}{contrib_file.suffix}"
    shutil.move(str(contrib_file), str(dest))


def _text_signature(extracted_text) -> str:
    if not isinstance(extracted_text, list):
        return ""
    parts = []
    for item in extracted_text:
        if isinstance(item, dict):
            t = re.sub(r"\s+", " ", str(item.get("text") or "")).strip()
            if t and not t.startswith("[PDF text extraction unavailable") and not t.startswith("[Text extraction error"):
                parts.append(t)
    joined = "\n".join(parts).strip().lower()
    if len(joined) < 12 or joined in ("(empty slide)", "(empty document)", "(empty pdf)"):
        return ""
    return joined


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
            bool(rec.get("severity")),
            bool(rec.get("lifecycle_phase")),
            bool(rec.get("affected_specs")),
            bool(rec.get("review_check")),
        ]
    )


def _find_active_tombstone(
    file_hash: str,
    path_id: str,
    rel_key: str,
    active_tombstones: dict[str, dict],
) -> tuple[str | None, dict | None]:
    if not active_tombstones:
        return None, None
    for candidate_hash in (file_hash, path_id):
        if candidate_hash and candidate_hash in active_tombstones:
            return candidate_hash, active_tombstones[candidate_hash]
    for tkey, tomb in active_tombstones.items():
        thash = str(tomb.get("file_hash") or "").strip().lower()
        if thash and (thash == file_hash or thash == path_id):
            return tkey, tomb
        trel = norm_rel_key(tomb.get("relative_path") or "")
        if rel_key and trel and trel == rel_key:
            return tkey, tomb
    return None, None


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
    existing_linked_folders = existing_catalog.get("linked_folders") if isinstance(existing_catalog.get("linked_folders"), list) else []
    shared_catalog = load_shared_folder_catalog(source_dir)

    shared_records = shared_catalog.get("records") if isinstance(shared_catalog.get("records"), dict) else {}
    if shared_records:
        existing_rel_index: dict[str, str] = {}
        for eh, erec in existing_records.items():
            if isinstance(erec, dict):
                erk = norm_rel_key(erec.get("relative_path") or "")
                if erk and erk not in existing_rel_index:
                    existing_rel_index[erk] = eh
        for sh, srec in shared_records.items():
            if not isinstance(srec, dict):
                continue
            clean_sh = str(srec.get("file_hash") or sh or "").strip().lower()
            if not clean_sh:
                continue
            s_rel_key = norm_rel_key(srec.get("relative_path") or "")
            target_eh = ""
            if clean_sh in existing_records:
                target_eh = clean_sh
            elif s_rel_key and s_rel_key in existing_rel_index:
                target_eh = existing_rel_index[s_rel_key]
            if target_eh and isinstance(existing_records.get(target_eh), dict):
                erec = dict(existing_records[target_eh])
                spatch = sanitize_metadata_patch(srec)
                s_upd = str(srec.get("updated_at") or "").strip()
                e_upd = str(erec.get("updated_at") or "").strip()
                if s_upd >= e_upd:
                    for fk, fv in spatch.items():
                        if fv not in ("", None, []):
                            erec[fk] = fv
                    if s_upd:
                        erec["updated_at"] = s_upd
                else:
                    for fk, fv in spatch.items():
                        if fv not in ("", None, []) and not erec.get(fk):
                            erec[fk] = fv
                if not erec.get("extracted_text") and isinstance(srec.get("extracted_text"), list) and srec.get("extracted_text"):
                    erec["extracted_text"] = srec["extracted_text"]
                existing_records[target_eh] = erec
            else:
                new_rec = dict(srec)
                new_rec["file_hash"] = clean_sh
                existing_records[clean_sh] = new_rec
                if s_rel_key and s_rel_key not in existing_rel_index:
                    existing_rel_index[s_rel_key] = clean_sh

    active_tombstones = _normalize_tombstone_map(existing_catalog.get("deleted_tombstones"))
    for tk, tomb in _normalize_tombstone_map(shared_catalog.get("deleted_tombstones")).items():
        prev_tomb = active_tombstones.get(tk)
        if not prev_tomb or str(tomb.get("deleted_at") or "") >= str(prev_tomb.get("deleted_at") or ""):
            active_tombstones[tk] = tomb

    contrib_entries, contrib_files = _load_contribution_queue(contributions_dir)

    for _idx, cent in sorted(enumerate(contrib_entries), key=lambda pair: (pair[1].get("timestamp") or "", pair[0])):
        c_act = cent.get("action")
        c_hash = cent["file_hash"]
        c_rel = norm_rel_key(cent["relative_path"])
        c_ts = str(cent.get("timestamp") or "").strip()
        if c_act == "delete":
            tkey = c_hash or (compute_file_id(c_rel) if c_rel else fnv128_hex(f"ll-del|{cent.get('filename', '')}"))
            prev_t = active_tombstones.get(tkey)
            if not prev_t or not prev_t.get("deleted_at") or not c_ts or c_ts >= prev_t["deleted_at"]:
                active_tombstones[tkey] = {
                    "file_hash": tkey,
                    "relative_path": str(cent.get("relative_path") or "").strip(),
                    "filename": str(cent.get("filename") or "").strip(),
                    "title": str(cent.get("title") or "").strip(),
                    "deleted_at": c_ts or utc_now_iso(),
                }
            cent["file_state"]["matched"] = True
        else:
            for tk in list(active_tombstones.keys()):
                tomb = active_tombstones[tk]
                th = str(tomb.get("file_hash") or "").strip().lower()
                tr = norm_rel_key(tomb.get("relative_path") or "")
                matches_tomb = (c_hash and (c_hash == tk or c_hash == th)) or (c_rel and tr and c_rel == tr)
                if not matches_tomb:
                    continue
                t_del = str(tomb.get("deleted_at") or "").strip()
                if c_act == "restore" and (not c_ts or not t_del or c_ts >= t_del):
                    del active_tombstones[tk]
                    cent["file_state"]["matched"] = True
                elif c_act == "upsert" and c_ts and t_del and c_ts > t_del:
                    del active_tombstones[tk]

    files = crawl_presentation_files(source_dir)
    crawl_fn_counts: dict[str, int] = {}
    for fp in files:
        fnk = norm_filename_key(fp.name)
        crawl_fn_counts[fnk] = crawl_fn_counts.get(fnk, 0) + 1

    existing_by_rel: dict[str, str] = {}
    existing_fn_buckets: dict[str, list[str]] = {}
    existing_text_buckets: dict[str, list[str]] = {}
    for eh, erec in existing_records.items():
        if not isinstance(erec, dict):
            continue
        rk = norm_rel_key(erec.get("relative_path") or "")
        if rk and rk not in existing_by_rel:
            existing_by_rel[rk] = eh
        fnk = norm_filename_key(erec.get("filename") or "")
        if fnk:
            existing_fn_buckets.setdefault(fnk, []).append(eh)
        tsig = _text_signature(erec.get("extracted_text"))
        if tsig:
            existing_text_buckets.setdefault(tsig, []).append(eh)

    claimed_existing: set[str] = set()
    next_records: dict[str, dict] = {}
    new_files_count = 0
    reused_count = 0
    extracted_count = 0
    contrib_applied_count = 0

    for fpath in files:
        rel_path = fpath.relative_to(source_dir).as_posix()
        rel_key = norm_rel_key(rel_path)
        fn_key = norm_filename_key(fpath.name)
        file_type = fpath.suffix.lower().lstrip(".")
        mod_iso = iso_mtime(fpath)
        unc = build_unc_path(base_unc_path, rel_path)
        path_id = compute_file_id(rel_path)

        matched_existing_hash = ""
        pre_extracted = None

        if path_id in existing_records and path_id not in claimed_existing:
            matched_existing_hash = path_id
        elif rel_key in existing_by_rel and existing_by_rel[rel_key] not in claimed_existing:
            matched_existing_hash = existing_by_rel[rel_key]
        elif crawl_fn_counts.get(fn_key, 0) == 1:
            fn_cands = [h for h in existing_fn_buckets.get(fn_key, []) if h not in claimed_existing]
            if len(fn_cands) == 1:
                matched_existing_hash = fn_cands[0]

        if not matched_existing_hash:
            try:
                pre_extracted = extract_document_text(fpath, file_type)
                extracted_count += 1
            except Exception as exc:
                print(f"Warning: failed extracting text from {fpath.name}: {exc}", file=sys.stderr)
                pre_extracted = [{"slide_or_page": 1, "text": f"[Text extraction error: {exc}]"}]
            tsig = _text_signature(pre_extracted)
            if tsig:
                t_cands = [h for h in existing_text_buckets.get(tsig, []) if h not in claimed_existing]
                if len(t_cands) == 1:
                    matched_existing_hash = t_cands[0]

        if matched_existing_hash:
            claimed_existing.add(matched_existing_hash)
            file_hash = matched_existing_hash
        else:
            file_hash = path_id

        prev = existing_records.get(matched_existing_hash) or {}

        patch_acc: dict = {}
        matched_any_contrib = False
        matched_restore = False
        latest_contrib_ts = ""
        for cent in contrib_entries:
            if cent.get("action") == "delete":
                continue
            c_hash = cent["file_hash"]
            c_rel = norm_rel_key(cent["relative_path"])
            c_fn = norm_filename_key(cent["filename"])
            is_match = False
            if c_hash and c_hash in (file_hash, path_id):
                is_match = True
            elif c_rel and c_rel == rel_key:
                is_match = True
            elif c_fn and c_fn == fn_key and crawl_fn_counts.get(fn_key, 0) == 1:
                is_match = True

            if is_match:
                patch_acc.update(cent["patch"])
                cent["file_state"]["matched"] = True
                matched_any_contrib = True
                contrib_applied_count += 1
                if cent.get("action") == "restore":
                    matched_restore = True
                c_ts = str(cent.get("timestamp") or "").strip()
                if c_ts and c_ts > latest_contrib_ts:
                    latest_contrib_ts = c_ts

        tomb_key, tomb = _find_active_tombstone(file_hash, path_id, rel_key, active_tombstones)
        if tomb is not None:
            latest_update_ts = max(latest_contrib_ts, str(prev.get("updated_at") or "").strip())
            tomb_del_ts = str(tomb.get("deleted_at") or "").strip()
            can_restore = matched_restore and (not latest_contrib_ts or not tomb_del_ts or latest_contrib_ts >= tomb_del_ts)
            if can_restore or (latest_update_ts and tomb_del_ts and latest_update_ts > tomb_del_ts):
                if tomb_key in active_tombstones:
                    del active_tombstones[tomb_key]
            else:
                continue

        merged_meta = {**prev, **patch_acc}

        if not force_extract and isinstance(prev.get("extracted_text"), list) and prev.get("extracted_text"):
            extracted = prev["extracted_text"]
            reused_count += 1
        elif pre_extracted is not None:
            extracted = pre_extracted
        else:
            try:
                extracted = extract_document_text(fpath, file_type)
                extracted_count += 1
            except Exception as exc:
                print(f"Warning: failed extracting text from {fpath.name}: {exc}", file=sys.stderr)
                extracted = [{"slide_or_page": 1, "text": f"[Text extraction error: {exc}]"}]

        if not matched_existing_hash and not matched_any_contrib:
            new_files_count += 1

        explicit_status = str(merged_meta.get("status") or "").strip().lower()
        if explicit_status == "verified":
            status = "verified"
        elif explicit_status == "needs_metadata":
            status = "needs_metadata"
        else:
            status = "verified" if has_meaningful_metadata(merged_meta) else "needs_metadata"

        thumb_data = str(merged_meta.get("thumbnail_data") or "").strip()
        if not thumb_data and file_type in ("pptx", "docx"):
            thumb_data = extract_office_thumbnail(fpath, file_type)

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
        if normalize_severity(merged_meta.get("severity")):
            record["severity"] = normalize_severity(merged_meta.get("severity"))
        if str(merged_meta.get("lifecycle_phase") or "").strip():
            record["lifecycle_phase"] = str(merged_meta.get("lifecycle_phase") or "").strip()
        if normalize_tags(merged_meta.get("affected_specs")):
            record["affected_specs"] = normalize_tags(merged_meta.get("affected_specs"))
        if str(merged_meta.get("incident_date") or "").strip():
            record["incident_date"] = str(merged_meta.get("incident_date") or "").strip()
        if str(merged_meta.get("review_check") or "").strip():
            record["review_check"] = str(merged_meta.get("review_check") or "").strip()
        if str(merged_meta.get("updated_at") or "").strip():
            record["updated_at"] = str(merged_meta.get("updated_at") or "").strip()
        if thumb_data:
            record["thumbnail_data"] = thumb_data
        sf_val = str(merged_meta.get("source_folder") or source_dir.name or "").strip()
        if sf_val:
            record["source_folder"] = sf_val

        next_records[file_hash] = record

    if keep_missing:
        for old_hash, old_rec in existing_records.items():
            if old_hash not in next_records:
                merged = dict(old_rec)
                old_rel = norm_rel_key(old_rec.get("relative_path") or "")
                old_matched_restore = False
                old_latest_ts = ""
                for cent in contrib_entries:
                    if cent.get("action") == "delete":
                        continue
                    c_hash = cent["file_hash"]
                    c_rel = norm_rel_key(cent["relative_path"])
                    if (c_hash and c_hash == old_hash) or (c_rel and old_rel and c_rel == old_rel):
                        merged.update(cent["patch"])
                        cent["file_state"]["matched"] = True
                        contrib_applied_count += 1
                        if cent.get("action") == "restore":
                            old_matched_restore = True
                        c_ts = str(cent.get("timestamp") or "").strip()
                        if c_ts and c_ts > old_latest_ts:
                            old_latest_ts = c_ts

                tomb_key, tomb = _find_active_tombstone(old_hash, old_hash, old_rel, active_tombstones)
                if tomb is not None:
                    latest_update_ts = max(old_latest_ts, str(old_rec.get("updated_at") or "").strip())
                    tomb_del_ts = str(tomb.get("deleted_at") or "").strip()
                    can_restore = old_matched_restore and (not old_latest_ts or not tomb_del_ts or old_latest_ts >= tomb_del_ts)
                    if can_restore or (latest_update_ts and tomb_del_ts and latest_update_ts > tomb_del_ts):
                        if tomb_key in active_tombstones:
                            del active_tombstones[tomb_key]
                    else:
                        continue

                next_records[old_hash] = merged

    archived_processed = 0
    archived_unmatched = 0
    for fstate in contrib_files:
        cpath = fstate["path"]
        if not cpath.exists():
            continue
        if fstate["matched"]:
            _archive_contribution_file(cpath, contributions_dir / "_processed")
            archived_processed += 1
        else:
            print(
                f"Warning: contribution {cpath.name} did not match any indexed file; moved to _contributions/_unmatched/",
                file=sys.stderr,
            )
            _archive_contribution_file(cpath, contributions_dir / "_unmatched")
            archived_unmatched += 1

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
            "contributions_merged": contrib_applied_count,
        },
        "deleted_tombstones": active_tombstones,
        "linked_folders": existing_linked_folders,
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
        "contributions_merged": contrib_applied_count,
        "contributions_archived": archived_processed,
        "contributions_unmatched": archived_unmatched,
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
