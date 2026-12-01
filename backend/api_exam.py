"""Exam Mode & Knowledge Map: per-concept mastery, readiness, adaptive plan, weak-spot drills."""
from __future__ import annotations

import random
from datetime import date
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

import db
from api import _chunks, _concepts, _quiz_public, _ready_doc
from nlp import study
from services import mastery

router = APIRouter(prefix="/api")


@router.get("/documents/{doc_id}/mastery")
def document_mastery(doc_id: int) -> dict[str, Any]:
    _ready_doc(doc_id)
    return mastery.concept_mastery(doc_id)


class DrillBody(BaseModel):
    terms: list[str] = Field(default_factory=list, max_length=12)
    count: int = Field(default=8, ge=3, le=15)


@router.post("/documents/{doc_id}/drill")
def drill(doc_id: int, body: DrillBody) -> dict[str, Any]:
    """Quiz built only from the given concepts; with no terms it targets the weakest ones."""
    d = _ready_doc(doc_id)
    terms = [t.strip() for t in body.terms if t.strip()]
    if not terms:
        ranked = sorted((c for c in mastery.concept_mastery(doc_id)["concepts"] if c["status"] != "strong"),
                        key=lambda c: -(c["importance"] * (1 - (c["mastery"] or 0.0))))
        terms = [c["term"] for c in ranked[:5]]
    if not terms:
        raise HTTPException(422, "Every concept in this document is already strong. Nothing to drill.")
    try:
        questions, method, _ = study.build_quiz(_chunks(doc_id), _concepts(d), "intermediate", body.count,
                                                seed=random.randint(0, 10**6), focus=terms)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    qid = db.execute("INSERT INTO quizzes(doc_id, difficulty, questions, method, created_at) VALUES(?,?,?,?,?)",
                     (doc_id, "intermediate", db.dumps(questions), method, db.now()))
    return {**_quiz_public(db.row("SELECT * FROM quizzes WHERE id=?", (qid,))), "focus": terms,
            "notice": f"Drill on {len(terms)} concept{'s' if len(terms) != 1 else ''}: questions are built from your document's sentences about them."}


# ------------------------------------------------------------------ exams
class ExamBody(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    exam_date: str
    doc_ids: list[int] = Field(min_length=1, max_length=12)


def _exam_or_404(exam_id: int) -> dict[str, Any]:
    e = db.row("SELECT * FROM exams WHERE id=?", (exam_id,))
    if not e:
        raise HTTPException(404, "Exam not found.")
    return e


def _public(e: dict[str, Any]) -> dict[str, Any]:
    return {"id": e["id"], "title": e["title"], "exam_date": e["exam_date"], "doc_ids": db.loads(e["doc_ids"], []), "created_at": e["created_at"]}


@router.post("/exams", status_code=201)
def create_exam(body: ExamBody, tz_offset: int = Query(0, ge=-840, le=840)) -> dict[str, Any]:
    try:
        day = date.fromisoformat(body.exam_date)
    except ValueError as exc:
        raise HTTPException(422, "Use the date format YYYY-MM-DD.") from exc
    if day < mastery.local_today(tz_offset):
        raise HTTPException(422, "The exam date is in the past.")
    for i in body.doc_ids:
        _ready_doc(i)
    eid = db.execute("INSERT INTO exams(title, exam_date, doc_ids, created_at) VALUES(?,?,?,?)",
                     (body.title.strip(), day.isoformat(), db.dumps(list(dict.fromkeys(body.doc_ids))), db.now()))
    return _public(_exam_or_404(eid))


@router.get("/exams")
def list_exams(tz_offset: int = Query(0, ge=-840, le=840)) -> dict[str, Any]:
    today = mastery.local_today(tz_offset)
    return {"exams": [{**_public(e), "days_left": (date.fromisoformat(e["exam_date"]) - today).days}
                      for e in db.rows("SELECT * FROM exams ORDER BY exam_date")]}


@router.get("/exams/{exam_id}")
def get_exam(exam_id: int, tz_offset: int = Query(0, ge=-840, le=840)) -> dict[str, Any]:
    e = _exam_or_404(exam_id)
    doc_ids = [i for i in db.loads(e["doc_ids"], []) if db.row("SELECT 1 FROM documents WHERE id=? AND status='ready'", (i,))]
    if not doc_ids:
        raise HTTPException(409, "The documents for this exam were deleted.")
    concepts: list[dict[str, Any]] = []
    per_doc = []
    for i in doc_ids:
        m = mastery.concept_mastery(i)
        concepts += m["concepts"]
        per_doc.append({"id": i, "title": m["title"], "readiness": m["readiness"], "coverage": m["coverage"]})
    summary = mastery.summarise(concepts)
    now = db.now()
    due = {r["doc_id"]: r["n"] for r in db.rows(
        f"SELECT doc_id, COUNT(*) AS n FROM flashcards WHERE due_at<=? AND doc_id IN ({','.join('?' * len(doc_ids))}) GROUP BY doc_id",
        [now, *doc_ids])}
    today = mastery.local_today(tz_offset)
    plan = mastery.build_plan(date.fromisoformat(e["exam_date"]), today, concepts, due)
    day_idx = today.toordinal()
    db.execute("INSERT INTO readiness_log(exam_id, day, value) VALUES(?,?,?) ON CONFLICT(exam_id, day) DO UPDATE SET value=excluded.value",
               (exam_id, day_idx, summary["readiness"]))
    trend = [{"offset_days": day_idx - r["day"], "value": round(r["value"])} for r in
             db.rows("SELECT day, value FROM readiness_log WHERE exam_id=? ORDER BY day", (exam_id,))]
    weakest = sorted((c for c in concepts if c["status"] != "strong"), key=lambda c: -(c["importance"] * (1 - (c["mastery"] or 0.0))))[:8]
    return {**_public(e), **summary, "documents": per_doc, "plan": plan, "trend": trend, "weakest": weakest,
            "concept_total": len(concepts)}


@router.delete("/exams/{exam_id}")
def delete_exam(exam_id: int) -> dict[str, bool]:
    _exam_or_404(exam_id)
    db.execute("DELETE FROM exams WHERE id=?", (exam_id,))
    return {"deleted": True}
