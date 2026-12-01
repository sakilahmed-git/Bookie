"""Document ingestion pipeline: extract → clean → chunk → NLP analysis → persist."""
from __future__ import annotations

import hashlib
import logging
import re
import uuid
from pathlib import Path
from typing import Any

import config
import db
from nlp.chunker import chunk_pages
from nlp.document_loader import ExtractionError, extract_pages
from nlp.engine import BookieNLPEngine
from nlp.study import find_definitions
from services import indexes

log = logging.getLogger("bookie.ingest")
_engine: BookieNLPEngine | None = None


def get_engine() -> BookieNLPEngine:
    global _engine
    if _engine is None:
        _engine = BookieNLPEngine()
    return _engine


def safe_title(filename: str) -> str:
    stem = Path(filename).stem.replace("_", " ").replace("-", " ")
    return re.sub(r"\s+", " ", stem).strip()[:120] or "Untitled"


def create_placeholder(filename: str, content: bytes) -> tuple[int, str]:
    ext = Path(filename).suffix.lower()
    stored = f"{uuid.uuid4().hex}{ext}"
    (config.UPLOAD_DIR / stored).write_bytes(content)
    sha = hashlib.sha256(content).hexdigest()
    ts = db.now()
    doc_id = db.execute(
        "INSERT INTO documents(title, filename, ext, stored_name, size_bytes, sha256, status, created_at, updated_at) "
        "VALUES(?,?,?,?,?,?, 'processing', ?, ?)",
        (safe_title(filename), Path(filename).name[:200], ext, stored, len(content), sha, ts, ts))
    return doc_id, stored


def process(doc_id: int, filename: str, content: bytes) -> None:
    """Run in a background task. Updates the document row with status ready/failed."""
    try:
        pages = extract_pages(filename, content)
        total = sum(len(p.text) for p in pages)
        truncated = total > config.MAX_EXTRACTED_CHARS
        if truncated:
            kept, budget = [], config.MAX_EXTRACTED_CHARS
            for p in pages:
                if budget <= 0:
                    break
                kept.append(type(p)(p.number, p.text[:budget]))
                budget -= len(p.text)
            pages = kept
        chunks = chunk_pages(pages)
        if not chunks:
            raise ExtractionError("No readable text could be extracted.")
        texts = [c.text for c in chunks]
        # spaCy on a bounded sample of chunks for very long documents
        sample, acc = [], 0
        for t in texts:
            if acc > config.NLP_SAMPLE_CHARS:
                break
            sample.append(t)
            acc += len(t)
        extracted = get_engine().extract_concepts(sample)
        extracted["concepts"] = _merge_definitions(extracted["concepts"], chunks)
        words = sum(len(re.findall(r"[A-Za-z0-9’']+", t)) for t in texts)
        analysis: dict[str, Any] = {
            "concepts": extracted["concepts"], "entities": extracted["entities"],
            "nlp": {**get_engine().status, "chunks_analysed": len(sample), "chunks_total": len(texts)},
            "reading_minutes": max(1, round(words / 220)),
            "headings": [h for h in dict.fromkeys(c.heading for c in chunks if c.heading)][:60],
        }
        with db.connect() as conn:
            conn.execute("DELETE FROM chunks WHERE doc_id=?", (doc_id,))
            conn.executemany(
                "INSERT INTO chunks(doc_id, idx, page, heading, text) VALUES(?,?,?,?,?)",
                [(doc_id, c.idx, c.page, c.heading, c.text) for c in chunks])
            page_nums = [p.number for p in pages if p.number]
            conn.execute(
                "UPDATE documents SET status='ready', error=NULL, pages=?, words=?, chunk_count=?, truncated=?, "
                "analysis=?, updated_at=? WHERE id=?",
                (max(page_nums) if page_nums else None, words, len(chunks), int(truncated), db.dumps(analysis), db.now(), doc_id))
        indexes.invalidate()
    except ExtractionError as exc:
        db.execute("UPDATE documents SET status='failed', error=?, updated_at=? WHERE id=?", (str(exc), db.now(), doc_id))
    except Exception:  # pragma: no cover - defensive
        log.exception("Ingest failed for %s", doc_id)
        db.execute("UPDATE documents SET status='failed', error=?, updated_at=? WHERE id=?",
                   ("Unexpected error while processing this file.", db.now(), doc_id))


def _merge_definitions(concepts: list[dict[str, Any]], chunks: list) -> list[dict[str, Any]]:
    """Terms the document explicitly defines ('X is …') are strong concepts: boost or add them."""
    defs = find_definitions([{"idx": c.idx, "text": c.text, "page": c.page, "heading": c.heading} for c in chunks])
    top = max((c["score"] for c in concepts), default=1.0)
    by_key = {c["term"].lower(): c for c in concepts} | {c["key"]: c for c in concepts}
    for d in defs[:40]:
        low = d["term"].lower()
        if low in by_key:
            by_key[low]["score"] = round(by_key[low]["score"] * 1.6 + 0.5, 3)
            by_key[low]["defined"] = True
        else:
            c = {"term": d["term"], "key": low, "score": round(top * 0.75, 3), "frequency": 1, "chunks": [d["chunk"]], "defined": True}
            concepts.append(c)
            by_key[low] = c
    concepts = sorted({id(c): c for c in concepts}.values(), key=lambda c: -c["score"])
    return concepts[:40]
