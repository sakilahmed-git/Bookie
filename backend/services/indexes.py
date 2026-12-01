"""Cached retrieval indexes (per document or whole library)."""
from __future__ import annotations

import threading
from typing import Any

import db
from nlp.retrieval import ChunkIndex

_lock = threading.Lock()
_cache: dict[tuple, ChunkIndex] = {}


def _signature(doc_id: int | None) -> tuple:
    if doc_id is None:
        sig = db.rows("SELECT id, chunk_count, updated_at FROM documents WHERE status='ready' ORDER BY id")
        return ("all", tuple((r["id"], r["chunk_count"], r["updated_at"]) for r in sig))
    r = db.row("SELECT id, chunk_count, updated_at FROM documents WHERE id=? AND status='ready'", (doc_id,))
    return ("doc", doc_id, r["chunk_count"], r["updated_at"]) if r else ("doc", doc_id, 0, 0)


def get_index(doc_id: int | None) -> ChunkIndex:
    sig = _signature(doc_id)
    with _lock:
        if sig in _cache:
            return _cache[sig]
    if doc_id is None:
        chunks = db.rows(
            "SELECT c.id, c.doc_id, c.idx, c.page, c.heading, c.text FROM chunks c "
            "JOIN documents d ON d.id=c.doc_id WHERE d.status='ready' ORDER BY c.doc_id, c.idx")
    else:
        chunks = db.rows("SELECT id, doc_id, idx, page, heading, text FROM chunks WHERE doc_id=? ORDER BY idx", (doc_id,))
    index = ChunkIndex(chunks)
    with _lock:
        for k in [k for k in _cache if k[0] == sig[0] and (sig[0] == "all" or k[1] == sig[1])]:
            _cache.pop(k, None)
        if len(_cache) > 24:
            _cache.pop(next(iter(_cache)))
        _cache[sig] = index
    return index


def invalidate() -> None:
    with _lock:
        _cache.clear()


def doc_titles() -> dict[int, str]:
    return {r["id"]: r["title"] for r in db.rows("SELECT id, title FROM documents")}
