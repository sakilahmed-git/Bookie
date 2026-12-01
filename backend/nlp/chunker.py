"""Structure-aware chunking for long documents.

Chunks keep heading + page metadata so every retrieved passage can be cited.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from nlp.document_loader import Page

TARGET = 900
MAXIMUM = 1500

_SENT_SPLIT = re.compile(r"(?<=[.!?])[\"')\]]?\s+(?=[A-Z0-9\"'(\[])")


@dataclass
class Chunk:
    idx: int
    page: int | None
    heading: str
    text: str


def split_sentences(text: str) -> list[str]:
    out: list[str] = []
    for para in re.split(r"\n+", text):
        para = para.strip()
        if not para:
            continue
        out.extend(s.strip() for s in _SENT_SPLIT.split(para) if s.strip())
    return out


def _normalise(text: str) -> str:
    text = text.replace("\r", "")
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)  # de-hyphenate line breaks
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


_SMALL = {"a", "an", "the", "and", "or", "of", "in", "on", "to", "for", "with", "vs", "by", "at", "from", "as"}


def _looks_title_case(line: str) -> bool:
    """Short, unpunctuated line whose content words are capitalised (typical PDF heading)."""
    words = line.split()
    if not 1 <= len(words) <= 9 or len(line) > 70 or line[-1] in ".,;:!?" or not line[0].isupper():
        return False
    content = [w for w in words if w.lower() not in _SMALL]
    return bool(content) and all(w[0].isupper() or w[0].isdigit() for w in content) and sum(c.isalpha() for c in line) > 3


def _paragraphs(text: str) -> list[str]:
    """Split into logical paragraphs; join hard-wrapped lines (PDF style)."""
    blocks = re.split(r"\n\s*\n", text)
    out: list[str] = []
    for b in blocks:
        lines = [ln.strip() for ln in b.split("\n") if ln.strip()]
        if not lines:
            continue
        buf: list[str] = []
        for li, ln in enumerate(lines):
            # a short Title Case line that starts a multi-line block, or sits between wrapped lines
            titleish = len(lines) > 1 and (li == 0 or not buf) and _looks_title_case(ln) \
                and any(not _looks_title_case(rest) for rest in lines[li + 1:])
            if titleish:
                if buf:
                    out.append(" ".join(buf))
                    buf = []
                out.append("## " + ln)
                continue
            if _is_heading(ln) or re.match(r"^([-*•]|\d+[.)])\s+", ln):
                if buf:
                    out.append(" ".join(buf))
                    buf = []
                out.append(ln)
            else:
                buf.append(ln)
        if buf:
            out.append(" ".join(buf))
    return out


def _is_heading(line: str) -> bool:
    if re.match(r"^#{1,6}\s+\S", line):
        return True
    if len(line) > 90 or line.endswith((".", ",", ";", ":")) and len(line.split()) > 6:
        return False
    if re.match(r"^(chapter|section|unit|module|lesson)\s+[\dIVX]+", line, re.I):
        return True
    if re.match(r"^\d+(\.\d+){0,3}\s+[A-Z][^.!?]{2,80}$", line):
        return True
    letters = [c for c in line if c.isalpha()]
    if 3 <= len(line) <= 70 and letters and all(c.isupper() for c in letters) and len(line.split()) <= 9:
        return True
    return False


def _heading_text(line: str) -> str:
    return re.sub(r"^#{1,6}\s+", "", line).strip()


def chunk_pages(pages: list[Page]) -> list[Chunk]:
    chunks: list[Chunk] = []
    heading = ""
    buf: list[str] = []
    buf_page: int | None = None
    buf_len = 0

    def flush() -> None:
        nonlocal buf, buf_len, buf_page
        text = "\n".join(buf).strip()
        if len(text) >= 20:
            chunks.append(Chunk(len(chunks), buf_page, heading, text))
        buf, buf_len, buf_page = [], 0, None

    for page in pages:
        for para in _paragraphs(_normalise(page.text)):
            if _is_heading(para):
                flush()
                heading = _heading_text(para)
                continue
            pieces = [para]
            if len(para) > MAXIMUM:
                pieces, cur = [], ""
                for s in split_sentences(para):
                    if cur and len(cur) + len(s) > TARGET:
                        pieces.append(cur)
                        cur = s
                    else:
                        cur = f"{cur} {s}".strip()
                if cur:
                    pieces.append(cur)
            for piece in pieces:
                if buf and buf_len + len(piece) > TARGET:
                    flush()
                if not buf:
                    buf_page = page.number
                buf.append(piece)
                buf_len += len(piece)
    flush()
    return chunks
