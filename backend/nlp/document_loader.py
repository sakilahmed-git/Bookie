"""Document extraction: TXT, MD, PDF (page-aware), DOCX (headings + tables).

Everything is parsed in memory from bytes. Returns a list of Page objects so that
downstream chunks can cite page numbers.
"""
from __future__ import annotations

import re
import zipfile
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

import config


class ExtractionError(ValueError):
    """Raised with a user-friendly message when a file cannot be read."""


@dataclass
class Page:
    number: int | None
    text: str


def _decode(content: bytes) -> str:
    for enc in ("utf-8-sig", "utf-16"):
        try:
            return content.decode(enc)
        except UnicodeDecodeError:
            continue
    try:
        return content.decode("cp1252")
    except UnicodeDecodeError as exc:
        raise ExtractionError("Could not decode the text file. Save it as UTF-8 and retry.") from exc


def _clean_pdf_pages(pages: list[str]) -> list[str]:
    """Remove running headers/footers (lines repeated on many pages) and page numbers."""
    if len(pages) >= 4:
        counts: dict[str, int] = {}
        for p in pages:
            seen = {re.sub(r"\d+", "#", ln.strip()) for ln in p.splitlines() if ln.strip()}
            for s in seen:
                counts[s] = counts.get(s, 0) + 1
        threshold = max(3, int(len(pages) * 0.5))
        repeated = {s for s, n in counts.items() if n >= threshold and len(s) < 90}
    else:
        repeated = set()
    out = []
    for p in pages:
        kept = []
        for ln in p.splitlines():
            key = re.sub(r"\d+", "#", ln.strip())
            if key in repeated or re.fullmatch(r"(page\s*)?\d{1,4}(\s*(of|/)\s*\d{1,4})?", ln.strip(), re.I):
                continue
            kept.append(ln)
        out.append("\n".join(kept))
    return out


def _extract_pdf(content: bytes) -> list[Page]:
    from pypdf import PdfReader

    if not content.lstrip()[:5].startswith(b"%PDF"):
        raise ExtractionError("This file is not a valid PDF.")
    try:
        reader = PdfReader(BytesIO(content))
        if reader.is_encrypted:
            try:
                if not reader.decrypt(""):
                    raise ExtractionError("This PDF is password-protected.")
            except ExtractionError:
                raise
            except Exception as exc:
                raise ExtractionError("This PDF is password-protected.") from exc
        total = len(reader.pages)
        if total > config.MAX_PDF_PAGES:
            raise ExtractionError(f"PDF has {total} pages; the limit is {config.MAX_PDF_PAGES}.")
        raw = []
        for page in reader.pages:
            try:
                raw.append(page.extract_text() or "")
            except Exception:
                raw.append("")
    except ExtractionError:
        raise
    except Exception as exc:
        raise ExtractionError("The PDF could not be read. It may be damaged.") from exc
    cleaned = _clean_pdf_pages(raw)
    pages = [Page(i + 1, t.strip()) for i, t in enumerate(cleaned) if t.strip()]
    if sum(len(p.text) for p in pages) < 40:
        raise ExtractionError(
            "No selectable text found. This looks like a scanned PDF; OCR is not supported yet."
        )
    return pages


def _extract_docx(content: bytes) -> list[Page]:
    from docx import Document

    try:
        with zipfile.ZipFile(BytesIO(content)) as z:
            if sum(i.file_size for i in z.infolist()) > config.MAX_DOCX_UNCOMPRESSED:
                raise ExtractionError("DOCX expands to an unsafe size and was rejected.")
            if "word/document.xml" not in z.namelist():
                raise ExtractionError("This is not a valid DOCX file.")
    except zipfile.BadZipFile as exc:
        raise ExtractionError("This is not a valid DOCX file.") from exc
    try:
        doc = Document(BytesIO(content))
    except Exception as exc:
        raise ExtractionError("The DOCX file could not be read.") from exc

    from docx.table import Table
    from docx.text.paragraph import Paragraph

    lines: list[str] = []
    for child in doc.element.body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            p = Paragraph(child, doc)
            text = p.text.strip()
            if not text:
                continue
            style = (p.style.name or "") if p.style is not None else ""
            m = re.match(r"Heading (\d)", style)
            if style == "Title":
                lines.append(f"# {text}")
            elif m:
                lines.append(f"{'#' * min(int(m.group(1)), 4)} {text}")
            elif style.startswith("List"):
                lines.append(f"- {text}")
            else:
                lines.append(text)
        elif tag == "tbl":
            table = Table(child, doc)
            for r in table.rows:
                cells = []
                for c in r.cells:
                    t = c.text.strip().replace("\n", " ")
                    if t and (not cells or cells[-1] != t):
                        cells.append(t)
                if cells:
                    lines.append(" | ".join(cells))
    text = "\n\n".join(lines).strip()
    if len(text) < 20:
        raise ExtractionError("The DOCX contains too little extractable text.")
    return [Page(None, text)]


def extract_pages(filename: str, content: bytes) -> list[Page]:
    ext = Path(filename).suffix.lower()
    if ext not in config.ALLOWED_EXTENSIONS:
        raise ExtractionError("Unsupported format. Upload a PDF, DOCX, TXT or Markdown file.")
    if ext in {".txt", ".md"}:
        text = _decode(content).replace("\x00", "").strip()
        if len(text) < 20:
            raise ExtractionError("The file contains too little text.")
        return [Page(None, text)]
    if ext == ".pdf":
        return _extract_pdf(content)
    return _extract_docx(content)


def extract_document_text(filename: str, content: bytes) -> str:
    """Backwards-compatible helper returning the full text."""
    return "\n\n".join(p.text for p in extract_pages(filename, content)).strip()
