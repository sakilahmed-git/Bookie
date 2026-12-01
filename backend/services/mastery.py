"""Per-concept mastery, exam readiness and an adaptive day-by-day study plan.

Everything is derived from what the learner actually did inside Bookie:
  * flashcard reviews  -> interval / lapses of cards whose `term` matches the concept
  * quiz answers       -> correct/incorrect per concept (most recent weighted higher)
It is an *estimate of recall inside this app*, not a validated test of exam performance.
"""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta, timezone
from typing import Any

import db
from nlp.study import quality_terms

WEAK, LEARNING = 0.40, 0.75


def _card_score(card: dict[str, Any]) -> float | None:
    if card["reps"] == 0 and card["last_reviewed"] is None:
        return None
    base = math.log1p(max(card["interval_days"], 0)) / math.log1p(21)  # 0 d -> 0, 1 d -> .22, 7 d -> .67, 21 d+ -> 1
    return max(0.05, min(1.0, base) - 0.1 * min(card["lapses"], 3))


def _status(m: float | None) -> str:
    return "unseen" if m is None else "weak" if m < WEAK else "learning" if m < LEARNING else "strong"


def meaningful_concepts(concepts: list[dict[str, Any]], n_chunks: int) -> list[dict[str, Any]]:
    """Concepts worth tracking: anything the document defines, multi-word phrases seen twice, and undefined
    single words only when they recur (3+) without being spread across most of the document ("model", "step")."""
    def ok(c: dict[str, Any]) -> bool:
        if c.get("defined"):
            return True
        if len(c["term"].split()) == 1:
            return c.get("frequency", 0) >= 3 and len(c.get("chunks", [])) / max(n_chunks, 1) <= 0.5
        return c.get("frequency", 0) >= 2
    good = [c for c in concepts if ok(c)]
    return good if len(good) >= 6 else quality_terms(concepts, n_chunks)


def concept_mastery(doc_id: int) -> dict[str, Any]:
    doc = db.row("SELECT id, title, analysis, chunk_count FROM documents WHERE id=? AND status='ready'", (doc_id,))
    if not doc:
        raise LookupError("Document not found or not ready.")
    # only meaningful concepts: defined by the document or repeated, and not ubiquitous words like "model"
    concepts = meaningful_concepts((db.loads(doc["analysis"], {}) or {}).get("concepts", [])[:40], doc["chunk_count"])
    cards: dict[str, list[float]] = {}
    for c in db.rows("SELECT term, reps, interval_days, lapses, last_reviewed FROM flashcards WHERE doc_id=?", (doc_id,)):
        sc = _card_score(c)
        if sc is not None and c["term"]:
            cards.setdefault(c["term"].lower().strip(), []).append(sc)
    quiz: dict[str, list[bool]] = {}
    for a in db.rows("SELECT results FROM quiz_attempts WHERE doc_id=? ORDER BY id ASC LIMIT 60", (doc_id,)):
        for r in db.loads(a["results"], []):
            if r.get("term"):
                quiz.setdefault(r["term"].lower().strip(), []).append(bool(r["correct"]))

    top = max((c["score"] for c in concepts), default=1.0) or 1.0
    out: list[dict[str, Any]] = []
    for c in concepts:
        key = c["term"].lower().strip()
        c_scores = cards.get(key, [])
        q = quiz.get(key, [])
        card_m = sum(c_scores) / len(c_scores) if c_scores else None
        quiz_m = None
        if q:  # newest answers count most; +1 in the denominator means one lucky answer is only 0.5 and a wrong
            w = [0.7 ** (len(q) - 1 - i) for i in range(len(q))]  # answer is 0, so mistakes can never raise mastery
            quiz_m = sum(wi * int(ok) for wi, ok in zip(w, q)) / (sum(w) + 1.0)
        parts = [x for x in (card_m, quiz_m) if x is not None]
        m = sum(parts) / len(parts) if parts else None
        out.append({
            "term": c["term"], "key": c["key"], "doc_id": doc_id, "doc_title": doc["title"],
            "importance": round(max(0.15, c["score"] / top), 3), "defined": bool(c.get("defined")),
            "mastery": None if m is None else round(m, 3), "status": _status(m),
            "cards": len(c_scores), "card_score": None if card_m is None else round(card_m, 3),
            "quiz_correct": sum(q), "quiz_total": len(q), "chunks": c.get("chunks", [])[:20],
        })
    # co-occurrence edges: concepts that appear in the same passages
    edges: list[dict[str, Any]] = []
    sets = [set(c["chunks"]) for c in out]
    cand = []
    for i in range(len(out)):
        for j in range(i + 1, len(out)):
            if sets[i] and sets[j]:
                w = len(sets[i] & sets[j]) / len(sets[i] | sets[j])
                if w >= 0.2:
                    cand.append((w, i, j))
    deg: dict[int, int] = {}
    for w, i, j in sorted(cand, reverse=True):
        if deg.get(i, 0) < 3 and deg.get(j, 0) < 3 and len(edges) < 90:
            edges.append({"a": i, "b": j, "weight": round(w, 3)})
            deg[i], deg[j] = deg.get(i, 0) + 1, deg.get(j, 0) + 1
    return {"doc_id": doc_id, "title": doc["title"], "concepts": out, "edges": edges, **summarise(out)}


def summarise(concepts: list[dict[str, Any]]) -> dict[str, Any]:
    total_w = sum(c["importance"] for c in concepts) or 1.0
    readiness = sum(c["importance"] * (c["mastery"] or 0.0) for c in concepts) / total_w
    seen = sum(1 for c in concepts if c["mastery"] is not None)
    counts = {s: sum(1 for c in concepts if c["status"] == s) for s in ("unseen", "weak", "learning", "strong")}
    return {"readiness": round(100 * readiness), "coverage": round(100 * seen / len(concepts)) if concepts else 0, "counts": counts}


def local_today(tz_offset: int) -> date:
    return (datetime.now(timezone.utc) + timedelta(minutes=tz_offset)).date()


def build_plan(exam_day: date, today: date, concepts: list[dict[str, Any]], due_by_doc: dict[int, int]) -> dict[str, Any]:
    """Adaptive plan: recomputed from current mastery, so mastered concepts drop out of future days."""
    days_left = (exam_day - today).days
    queue = sorted((c for c in concepts if c["status"] != "strong"),
                   key=lambda c: -(c["importance"] * (1 - (c["mastery"] or 0.0))))
    study_days = max(1, days_left - 1) if days_left >= 2 else 1
    per_day = max(1, min(6, math.ceil(len(queue) / study_days))) if queue else 0

    def brief(c: dict[str, Any]) -> dict[str, Any]:
        return {k: c[k] for k in ("term", "doc_id", "doc_title", "status", "mastery")}

    days: list[dict[str, Any]] = []
    for d in range(0, max(days_left, 0) + 1):
        day = today + timedelta(days=d)
        entry: dict[str, Any] = {"offset": d, "date": day.isoformat(), "tasks": []}
        if d == days_left:
            entry["title"] = "Exam day"
            entry["tasks"].append({"kind": "light", "text": "Light review only. Skim your notes and rest."})
        elif d == days_left - 1 and days_left >= 2:
            weakest = [brief(c) for c in queue[:per_day * 2]]
            entry["title"] = "Final review"
            entry["tasks"].append({"kind": "review", "text": "Clear every due flashcard", "due": sum(due_by_doc.values()) if d == 0 else None})
            if weakest:
                entry["tasks"].append({"kind": "drill", "text": "Drill your weakest concepts", "concepts": weakest})
        else:
            chunk = queue[d * per_day:(d + 1) * per_day] if days_left >= 2 else queue[:8]
            entry["title"] = "Learn and test" if chunk else "Maintain"
            if d == 0:
                entry["tasks"].append({"kind": "review", "text": "Review due flashcards", "due": sum(due_by_doc.values()), "due_by_doc": due_by_doc})
            if chunk:
                entry["tasks"].append({"kind": "learn", "text": "Read up on these concepts", "concepts": [brief(c) for c in chunk]})
                entry["tasks"].append({"kind": "drill", "text": "Then test yourself on them", "concepts": [brief(c) for c in chunk]})
            elif d > 0:
                entry["tasks"].append({"kind": "review", "text": "Review due flashcards", "due": None})
        days.append(entry)
    return {"days_left": days_left, "days": days, "focus_queue": [brief(c) for c in queue[:12]]}
