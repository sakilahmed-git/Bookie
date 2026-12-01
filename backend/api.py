"""All HTTP routes for Bookie."""
from __future__ import annotations

import math
import random
import re
from typing import Any, Literal

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

import config
import db
from nlp import llm, study, tutor
from nlp.document_loader import ExtractionError, extract_document_text
from services import indexes, ingest, srs

router = APIRouter(prefix="/api")
Level = Literal["beginner", "intermediate", "advanced"]


# --------------------------------------------------------------------- helpers
def _doc_or_404(doc_id: int) -> dict[str, Any]:
    d = db.row("SELECT * FROM documents WHERE id=?", (doc_id,))
    if not d:
        raise HTTPException(404, "Document not found.")
    return d


def _ready_doc(doc_id: int) -> dict[str, Any]:
    d = _doc_or_404(doc_id)
    if d["status"] == "processing":
        raise HTTPException(409, "This document is still being processed.")
    if d["status"] != "ready":
        raise HTTPException(409, d.get("error") or "This document could not be processed.")
    return d


def _public_doc(d: dict[str, Any], detail: bool = False) -> dict[str, Any]:
    analysis = db.loads(d.get("analysis"), {}) or {}
    out = {
        "id": d["id"], "title": d["title"], "filename": d["filename"], "ext": d["ext"].lstrip("."),
        "size_bytes": d["size_bytes"], "pages": d["pages"], "words": d["words"], "chunk_count": d["chunk_count"],
        "status": d["status"], "error": d["error"], "folder": d["folder"], "tags": db.loads(d["tags"], []),
        "favorite": bool(d["favorite"]), "truncated": bool(d["truncated"]), "created_at": d["created_at"],
        "updated_at": d["updated_at"], "last_opened": d["last_opened"],
        "reading_minutes": analysis.get("reading_minutes"), "preview": d.get("preview"),
        "top_concepts": [c["term"] for c in analysis.get("concepts", [])[:6]],
    }
    if detail:
        out.update({"concepts": analysis.get("concepts", [])[:40], "entities": analysis.get("entities", []),
                    "headings": analysis.get("headings", []), "nlp": analysis.get("nlp")})
    return out


def _chunks(doc_id: int) -> list[dict[str, Any]]:
    return db.rows("SELECT id, doc_id, idx, page, heading, text FROM chunks WHERE doc_id=? ORDER BY idx", (doc_id,))


def _concepts(d: dict[str, Any]) -> list[dict[str, Any]]:
    return (db.loads(d.get("analysis"), {}) or {}).get("concepts", [])


# -------------------------------------------------------------------- documents
@router.post("/documents", status_code=201)
async def upload_document(background: BackgroundTasks, file: UploadFile = File(...)) -> dict[str, Any]:
    filename = (file.filename or "document").replace("\\", "/").split("/")[-1]
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in config.ALLOWED_EXTENSIONS:
        raise HTTPException(415, "Unsupported format. Upload a PDF, DOCX, TXT or Markdown file.")
    content = await file.read(config.MAX_UPLOAD_BYTES + 1)
    await file.close()
    if not content:
        raise HTTPException(400, "The file is empty.")
    if len(content) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"File exceeds the {config.MAX_UPLOAD_BYTES // (1024 * 1024)} MB upload limit.")
    import hashlib
    sha = hashlib.sha256(content).hexdigest()
    dup = db.row("SELECT * FROM documents WHERE sha256=? AND status!='failed'", (sha,))
    if dup:
        return {**_public_doc(dup), "duplicate": True}
    doc_id, _ = ingest.create_placeholder(filename, content)
    background.add_task(ingest.process, doc_id, filename, content)
    return {**_public_doc(_doc_or_404(doc_id)), "duplicate": False}


@router.get("/documents")
def list_documents(q: str = "", folder: str | None = None, tag: str | None = None, ext: str | None = None,
                   favorite: bool = False, sort: Literal["recent", "title", "size", "opened"] = "recent") -> dict[str, Any]:
    sql = ("SELECT documents.*, (SELECT substr(text, 1, 260) FROM chunks c WHERE c.doc_id=documents.id "
           "ORDER BY c.idx LIMIT 1) AS preview FROM documents WHERE 1=1")
    params: list[Any] = []
    if q.strip():
        sql += " AND (title LIKE ? OR filename LIKE ? OR tags LIKE ?)"
        params += [f"%{q.strip()}%"] * 3
    if folder is not None:
        sql += " AND folder=?"
        params.append(folder)
    if ext:
        sql += " AND ext=?"
        params.append("." + ext.lstrip("."))
    if favorite:
        sql += " AND favorite=1"
    sql += {"recent": " ORDER BY created_at DESC", "title": " ORDER BY title COLLATE NOCASE", "size": " ORDER BY size_bytes DESC",
            "opened": " ORDER BY COALESCE(last_opened, 0) DESC"}[sort]
    docs = [_public_doc(d) for d in db.rows(sql, params)]
    if tag:
        docs = [d for d in docs if tag in d["tags"]]
    all_docs = db.rows("SELECT folder, tags FROM documents")
    folders = sorted({d["folder"] for d in all_docs if d["folder"]})
    tags = sorted({t for d in all_docs for t in db.loads(d["tags"], [])})
    return {"documents": docs, "folders": folders, "tags": tags, "total": len(docs)}


@router.get("/documents/{doc_id}")
def get_document(doc_id: int) -> dict[str, Any]:
    d = _doc_or_404(doc_id)
    db.execute("UPDATE documents SET last_opened=? WHERE id=?", (db.now(), doc_id))
    first = db.row("SELECT substr(text, 1, 260) AS t FROM chunks WHERE doc_id=? ORDER BY idx LIMIT 1", (doc_id,))
    d["preview"] = first["t"] if first else None
    return _public_doc(d, detail=True)


class DocPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    folder: str | None = Field(default=None, max_length=60)
    tags: list[str] | None = None
    favorite: bool | None = None


@router.patch("/documents/{doc_id}")
def patch_document(doc_id: int, body: DocPatch) -> dict[str, Any]:
    d = _doc_or_404(doc_id)
    fields = {}
    if body.title is not None:
        fields["title"] = body.title.strip()
    if body.folder is not None:
        fields["folder"] = body.folder.strip()
    if body.tags is not None:
        fields["tags"] = db.dumps(list(dict.fromkeys(t.strip()[:30] for t in body.tags if t.strip()))[:12])
    if body.favorite is not None:
        fields["favorite"] = int(body.favorite)
    if fields:
        sets = ", ".join(f"{k}=?" for k in fields)
        db.execute(f"UPDATE documents SET {sets} WHERE id=?", [*fields.values(), doc_id])
    return _public_doc(_doc_or_404(doc_id))


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: int) -> dict[str, bool]:
    d = _doc_or_404(doc_id)
    db.execute("DELETE FROM documents WHERE id=?", (doc_id,))
    if d.get("stored_name"):
        (config.UPLOAD_DIR / d["stored_name"]).unlink(missing_ok=True)
    indexes.invalidate()
    return {"deleted": True}


@router.get("/documents/{doc_id}/chunks")
def document_chunks(doc_id: int, offset: int = Query(0, ge=0), limit: int = Query(40, ge=1, le=100)) -> dict[str, Any]:
    _ready_doc(doc_id)
    total = db.row("SELECT COUNT(*) AS n FROM chunks WHERE doc_id=?", (doc_id,))["n"]
    items = db.rows("SELECT idx, page, heading, text FROM chunks WHERE doc_id=? AND idx>=? ORDER BY idx LIMIT ?",
                    (doc_id, offset, limit))
    return {"chunks": items, "total": total, "offset": offset}


@router.get("/documents/{doc_id}/file")
def document_file(doc_id: int, download: bool = False) -> FileResponse:
    d = _doc_or_404(doc_id)
    path = config.UPLOAD_DIR / (d["stored_name"] or "")
    if not d["stored_name"] or not path.is_file() or path.resolve().parent != config.UPLOAD_DIR:
        raise HTTPException(404, "Original file is not available.")
    media = {".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
             ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}[d["ext"]]
    disposition = "attachment" if download or d["ext"] == ".docx" else "inline"
    safe = re.sub(r'[^\w.\- ]', "_", d["filename"])
    return FileResponse(path, media_type=media, headers={"Content-Disposition": f'{disposition}; filename="{safe}"'})


@router.get("/documents/{doc_id}/search")
def search_document(doc_id: int, q: str = Query(min_length=2, max_length=200)) -> dict[str, Any]:
    _ready_doc(doc_id)
    hits = indexes.get_index(doc_id).search(q, k=8)
    return {"query": q, "results": [h.to_dict() for h in hits]}


@router.get("/search")
def search_library(q: str = Query(min_length=2, max_length=200)) -> dict[str, Any]:
    titles = indexes.doc_titles()
    hits = indexes.get_index(None).search(q, k=12)
    return {"query": q, "results": [{**h.to_dict(), "doc_title": titles.get(h.doc_id, "")} for h in hits]}


# ------------------------------------------------------------------------ notes
class GenerateBody(BaseModel):
    use_ai: bool = False
    limit: int = Field(default=30, ge=4, le=80)
    replace: bool = True


@router.get("/documents/{doc_id}/notes")
def get_notes(doc_id: int) -> dict[str, Any]:
    _doc_or_404(doc_id)
    r = db.row("SELECT * FROM notes WHERE doc_id=? ORDER BY id DESC LIMIT 1", (doc_id,))
    if not r:
        return {"notes": None}
    return {"notes": db.loads(r["content"]), "created_at": r["created_at"]}


@router.post("/documents/{doc_id}/notes")
def generate_notes(doc_id: int, body: GenerateBody) -> dict[str, Any]:
    d = _ready_doc(doc_id)
    try:
        notes = study.build_notes(d["title"], _chunks(doc_id), _concepts(d), use_llm=body.use_ai)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    db.execute("DELETE FROM notes WHERE doc_id=?", (doc_id,))
    db.execute("INSERT INTO notes(doc_id, content, method, created_at) VALUES(?,?,?,?)",
               (doc_id, db.dumps(notes), notes["method"], db.now()))
    return {"notes": notes}


# -------------------------------------------------------------------- flashcards
def _card(r: dict[str, Any]) -> dict[str, Any]:
    state = "new" if r["reps"] == 0 and r["last_reviewed"] is None else "mature" if r["interval_days"] >= 21 else "learning"
    return {"id": r["id"], "doc_id": r["doc_id"], "front": r["front"], "back": r["back"], "term": r["term"], "page": r["page"],
            "chunk_idx": r["chunk_idx"], "method": r["method"], "reps": r["reps"], "lapses": r["lapses"],
            "interval_days": r["interval_days"], "due_at": r["due_at"], "state": state}


@router.get("/documents/{doc_id}/flashcards")
def list_flashcards(doc_id: int) -> dict[str, Any]:
    _doc_or_404(doc_id)
    cards = [_card(r) for r in db.rows("SELECT * FROM flashcards WHERE doc_id=? ORDER BY id", (doc_id,))]
    now = db.now()
    return {"cards": cards, "due": sum(1 for c in cards if c["due_at"] <= now),
            "counts": {s: sum(1 for c in cards if c["state"] == s) for s in ("new", "learning", "mature")}}


@router.post("/documents/{doc_id}/flashcards")
def generate_flashcards(doc_id: int, body: GenerateBody) -> dict[str, Any]:
    d = _ready_doc(doc_id)
    cards, method, notice = study.build_flashcards(_chunks(doc_id), _concepts(d), limit=body.limit, use_llm=body.use_ai)
    if not cards:
        raise HTTPException(422, "No flashcards could be built from this document.")
    if body.replace:
        db.execute("DELETE FROM flashcards WHERE doc_id=?", (doc_id,))
    existing = {r["front"].lower() for r in db.rows("SELECT front FROM flashcards WHERE doc_id=?", (doc_id,))}
    ts, added = db.now(), 0
    with db.connect() as c:
        for k in cards:
            if k["front"].lower() in existing:
                continue
            c.execute("INSERT INTO flashcards(doc_id, front, back, term, chunk_idx, page, method, due_at, created_at) "
                      "VALUES(?,?,?,?,?,?,?,?,?)",
                      (doc_id, k["front"], k["back"], k.get("term"), k.get("chunk_idx"), k.get("page"), method, ts, ts))
            added += 1
    return {"added": added, "method": method, "notice": notice, **list_flashcards(doc_id)}


@router.get("/flashcards/due")
def due_cards(doc_id: int | None = None, limit: int = Query(20, ge=1, le=100), include_all: bool = False) -> dict[str, Any]:
    now = db.now()
    sql, params = "SELECT f.*, d.title AS doc_title FROM flashcards f JOIN documents d ON d.id=f.doc_id WHERE 1=1", []
    if doc_id is not None:
        sql += " AND f.doc_id=?"
        params.append(doc_id)
    if not include_all:
        sql += " AND f.due_at<=?"
        params.append(now)
    sql += " ORDER BY f.due_at LIMIT ?"
    params.append(limit)
    cards = [{**_card(r), "doc_title": r["doc_title"]} for r in db.rows(sql, params)]
    cnt_sql, cnt_p = "SELECT COUNT(*) AS n FROM flashcards WHERE due_at<=?", [now]
    if doc_id is not None:
        cnt_sql += " AND doc_id=?"
        cnt_p.append(doc_id)
    return {"cards": cards, "due_total": db.row(cnt_sql, cnt_p)["n"]}


class ReviewBody(BaseModel):
    grade: int = Field(ge=0, le=3)


@router.post("/flashcards/{card_id}/review")
def review_card(card_id: int, body: ReviewBody) -> dict[str, Any]:
    card = db.row("SELECT * FROM flashcards WHERE id=?", (card_id,))
    if not card:
        raise HTTPException(404, "Card not found.")
    now = db.now()
    upd = srs.schedule(card, body.grade, now)
    db.execute("UPDATE flashcards SET ease=?, interval_days=?, reps=?, lapses=?, due_at=?, last_reviewed=? WHERE id=?",
               (upd["ease"], upd["interval_days"], upd["reps"], upd["lapses"], upd["due_at"], upd["last_reviewed"], card_id))
    db.execute("INSERT INTO reviews(card_id, doc_id, grade, created_at) VALUES(?,?,?,?)", (card_id, card["doc_id"], body.grade, now))
    return _card(db.row("SELECT * FROM flashcards WHERE id=?", (card_id,)))


@router.delete("/flashcards/{card_id}")
def delete_card(card_id: int) -> dict[str, bool]:
    db.execute("DELETE FROM flashcards WHERE id=?", (card_id,))
    return {"deleted": True}


# ------------------------------------------------------------------------- quiz
class QuizBody(BaseModel):
    difficulty: Level = "intermediate"
    count: int = Field(default=10, ge=3, le=25)
    use_ai: bool = False


def _quiz_public(q: dict[str, Any]) -> dict[str, Any]:
    qs = db.loads(q["questions"], [])
    return {"id": q["id"], "doc_id": q["doc_id"], "difficulty": q["difficulty"], "method": q["method"],
            "created_at": q["created_at"],
            "questions": [{"id": i, "question": x["question"], "options": x["options"], "page": x.get("page")} for i, x in enumerate(qs)]}


@router.post("/documents/{doc_id}/quizzes")
def create_quiz(doc_id: int, body: QuizBody) -> dict[str, Any]:
    d = _ready_doc(doc_id)
    try:
        questions, method, notice = study.build_quiz(_chunks(doc_id), _concepts(d), body.difficulty, body.count,
                                                     use_llm=body.use_ai, seed=random.randint(0, 10**6))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    qid = db.execute("INSERT INTO quizzes(doc_id, difficulty, questions, method, created_at) VALUES(?,?,?,?,?)",
                     (doc_id, body.difficulty, db.dumps(questions), method, db.now()))
    return {**_quiz_public(db.row("SELECT * FROM quizzes WHERE id=?", (qid,))), "notice": notice}


@router.get("/documents/{doc_id}/quizzes")
def quiz_history(doc_id: int) -> dict[str, Any]:
    _doc_or_404(doc_id)
    attempts = db.rows("SELECT id, quiz_id, difficulty, score, total, created_at FROM quiz_attempts WHERE doc_id=? "
                       "ORDER BY id DESC LIMIT 30", (doc_id,))
    return {"attempts": attempts}


class SubmitBody(BaseModel):
    answers: list[int | None]
    duration_s: int = Field(default=0, ge=0, le=86400)


@router.post("/quizzes/{quiz_id}/submit")
def submit_quiz(quiz_id: int, body: SubmitBody) -> dict[str, Any]:
    q = db.row("SELECT * FROM quizzes WHERE id=?", (quiz_id,))
    if not q:
        raise HTTPException(404, "Quiz not found.")
    questions = db.loads(q["questions"], [])
    if len(body.answers) != len(questions):
        raise HTTPException(422, "Answer every question (or leave it skipped) before submitting.")
    results, score = [], 0
    for i, (qq, ans) in enumerate(zip(questions, body.answers)):
        correct_idx = qq["options"].index(qq["answer"])
        ok = ans == correct_idx
        score += int(ok)
        results.append({"id": i, "chosen": ans, "correct_index": correct_idx, "correct": ok,
                        "explanation": qq["explanation"], "page": qq.get("page"), "term": qq.get("term", "")})
    ts = db.now()
    db.execute("INSERT INTO quiz_attempts(quiz_id, doc_id, difficulty, score, total, results, created_at) VALUES(?,?,?,?,?,?,?)",
               (quiz_id, q["doc_id"], q["difficulty"], score, len(questions), db.dumps(results), ts))
    db.execute("INSERT INTO study_sessions(doc_id, kind, duration_s, items, correct, created_at) VALUES(?,?,?,?,?,?)",
               (q["doc_id"], "quiz", body.duration_s, len(questions), score, ts))
    return {"score": score, "total": len(questions), "percent": round(100 * score / len(questions)), "results": results}


# ------------------------------------------------------------------------ tutor
class TutorBody(BaseModel):
    question: str = Field(min_length=3, max_length=1000)
    doc_id: int | None = None
    level: Level = "intermediate"


@router.post("/tutor")
def ask_tutor(body: TutorBody) -> dict[str, Any]:
    if body.doc_id is not None:
        _ready_doc(body.doc_id)
    elif not db.row("SELECT 1 FROM documents WHERE status='ready' LIMIT 1"):
        raise HTTPException(409, "Upload a document first; the tutor only answers from your library.")
    hist = db.rows("SELECT role, content FROM tutor_messages WHERE doc_id IS ? ORDER BY id DESC LIMIT 8", (body.doc_id,))[::-1]
    try:
        res = tutor.answer(body.question, body.doc_id, body.level, hist)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    ts = db.now()
    db.execute("INSERT INTO tutor_messages(doc_id, role, content, created_at) VALUES(?,?,?,?)", (body.doc_id, "user", body.question, ts))
    db.execute("INSERT INTO tutor_messages(doc_id, role, content, evidence, meta, created_at) VALUES(?,?,?,?,?,?)",
               (body.doc_id, "assistant", res["answer"], db.dumps(res["evidence"]),
                db.dumps({k: res.get(k) for k in ("confidence", "mode", "cited", "warning", "model")}), ts + 0.001))
    db.execute("INSERT INTO study_sessions(doc_id, kind, duration_s, items, correct, created_at) VALUES(?,?,?,?,?,?)",
               (body.doc_id, "tutor", 0, 1, 0, ts))
    return res


@router.get("/tutor/history")
def tutor_history(doc_id: int | None = None) -> dict[str, Any]:
    msgs = db.rows("SELECT role, content, evidence, meta, created_at FROM tutor_messages WHERE doc_id IS ? ORDER BY id DESC LIMIT 40",
                   (doc_id,))[::-1]
    return {"messages": [{"role": m["role"], "content": m["content"], "evidence": db.loads(m["evidence"], []),
                          **(db.loads(m["meta"], {}) or {}), "created_at": m["created_at"]} for m in msgs]}


@router.delete("/tutor/history")
def clear_tutor_history(doc_id: int | None = None) -> dict[str, bool]:
    db.execute("DELETE FROM tutor_messages WHERE doc_id IS ?", (doc_id,))
    return {"cleared": True}


# --------------------------------------------------------------------- sessions
class SessionBody(BaseModel):
    doc_id: int | None = None
    kind: Literal["study", "notes", "flashcards", "quiz", "tutor"] = "study"
    duration_s: int = Field(default=0, ge=0, le=86400)
    items: int = Field(default=0, ge=0, le=1000)
    correct: int = Field(default=0, ge=0, le=1000)


@router.post("/sessions", status_code=201)
def log_session(body: SessionBody) -> dict[str, bool]:
    if body.doc_id is not None:
        _doc_or_404(body.doc_id)
    db.execute("INSERT INTO study_sessions(doc_id, kind, duration_s, items, correct, created_at) VALUES(?,?,?,?,?,?)",
               (body.doc_id, body.kind, body.duration_s, body.items, body.correct, db.now()))
    return {"logged": True}


# --------------------------------------------------------------------- progress
def _day(ts: float, off: int) -> int:
    return int(math.floor((ts + off * 60) / 86400))


def _activity(off: int, days: int) -> tuple[list[dict[str, Any]], int, int]:
    now = db.now()
    today = _day(now, off)
    since = (today - days + 1) * 86400 - off * 60
    buckets: dict[int, dict[str, float]] = {today - i: {"reviews": 0, "quiz_questions": 0, "minutes": 0.0, "tutor": 0, "sessions": 0}
                                           for i in range(days)}
    for r in db.rows("SELECT created_at FROM reviews WHERE created_at>=?", (since,)):
        buckets[_day(r["created_at"], off)]["reviews"] += 1
    for r in db.rows("SELECT kind, duration_s, items, created_at FROM study_sessions WHERE created_at>=?", (since,)):
        b = buckets[_day(r["created_at"], off)]
        b["sessions"] += 1
        b["minutes"] += r["duration_s"] / 60
        if r["kind"] == "quiz":
            b["quiz_questions"] += r["items"]
        elif r["kind"] == "tutor":
            b["tutor"] += 1
    series = [{"date_index": k, "offset_days": today - k, **{kk: round(vv, 1) for kk, vv in v.items()}}
              for k, v in sorted(buckets.items())]
    # streak (full history lookback 365d)
    all_days = {_day(r["t"], off) for r in db.rows(
        "SELECT created_at AS t FROM reviews UNION SELECT created_at FROM study_sessions UNION SELECT created_at FROM quiz_attempts")}
    streak, cur = 0, today if today in all_days else today - 1
    while cur in all_days:
        streak += 1
        cur -= 1
    best, run, prev = 0, 0, None
    for d in sorted(all_days):
        run = run + 1 if prev is not None and d == prev + 1 else 1
        best, prev = max(best, run), d
    return series, streak, best


@router.get("/progress")
def progress(tz_offset: int = Query(0, ge=-840, le=840), days: int = Query(30, ge=7, le=120)) -> dict[str, Any]:
    series, streak, best = _activity(tz_offset, days)
    attempts = db.rows("SELECT a.id, a.doc_id, d.title, a.difficulty, a.score, a.total, a.created_at FROM quiz_attempts a "
                       "LEFT JOIN documents d ON d.id=a.doc_id ORDER BY a.id DESC LIMIT 60")
    avg = round(100 * sum(a["score"] for a in attempts) / max(1, sum(a["total"] for a in attempts))) if attempts else None
    by_diff = {}
    for lv in ("beginner", "intermediate", "advanced"):
        sub = [a for a in attempts if a["difficulty"] == lv]
        by_diff[lv] = {"attempts": len(sub), "percent": round(100 * sum(a["score"] for a in sub) / max(1, sum(a["total"] for a in sub))) if sub else None}
    weak: dict[str, int] = {}
    for r in db.rows("SELECT results FROM quiz_attempts ORDER BY id DESC LIMIT 25"):
        for x in db.loads(r["results"], []):
            if not x["correct"] and x.get("term"):
                weak[x["term"]] = weak.get(x["term"], 0) + 1
    docs = []
    for d in db.rows("SELECT id, title FROM documents WHERE status='ready' ORDER BY id DESC"):
        cards = db.rows("SELECT reps, interval_days, last_reviewed FROM flashcards WHERE doc_id=?", (d["id"],))
        qa = [a for a in attempts if a["doc_id"] == d["id"]]
        mature = sum(1 for c in cards if c["interval_days"] >= 21)
        learning = sum(1 for c in cards if c["last_reviewed"] and c["interval_days"] < 21)
        q_pct = round(100 * sum(a["score"] for a in qa) / max(1, sum(a["total"] for a in qa))) if qa else None
        mastery = None
        if cards or qa:
            parts = []
            if cards:
                parts.append((mature + 0.5 * learning) / len(cards) * 100)
            if qa:
                parts.append(q_pct or 0)
            mastery = round(sum(parts) / len(parts))
        docs.append({"id": d["id"], "title": d["title"], "cards": len(cards), "mature": mature, "learning": learning,
                     "new": len(cards) - mature - learning, "quiz_percent": q_pct, "quiz_attempts": len(qa), "mastery": mastery})
    totals = db.row("SELECT COUNT(*) AS n, COALESCE(SUM(duration_s),0) AS secs FROM study_sessions")
    return {
        "activity": series, "streak": streak, "best_streak": best,
        "totals": {"reviews": db.row("SELECT COUNT(*) AS n FROM reviews")["n"], "quizzes": len(attempts) if len(attempts) < 60 else db.row("SELECT COUNT(*) AS n FROM quiz_attempts")["n"],
                   "sessions": totals["n"], "minutes": round(totals["secs"] / 60)},
        "quiz": {"average": avg, "by_difficulty": by_diff,
                 "trend": [{"percent": round(100 * a["score"] / a["total"]), "created_at": a["created_at"], "title": a["title"]} for a in attempts[:20][::-1]]},
        "weak_concepts": [{"term": k, "misses": v} for k, v in sorted(weak.items(), key=lambda x: -x[1])[:8]],
        "documents": docs,
    }


@router.get("/dashboard")
def dashboard(tz_offset: int = Query(0, ge=-840, le=840)) -> dict[str, Any]:
    now = db.now()
    series, streak, _ = _activity(tz_offset, 14)
    docs = db.rows("SELECT documents.*, (SELECT substr(text, 1, 260) FROM chunks c WHERE c.doc_id=documents.id "
                   "ORDER BY c.idx LIMIT 1) AS preview FROM documents ORDER BY COALESCE(last_opened, created_at) DESC LIMIT 6")
    counts = db.row("SELECT COUNT(*) AS docs, COALESCE(SUM(words),0) AS words FROM documents WHERE status='ready'")
    cards = db.row("SELECT COUNT(*) AS total, SUM(CASE WHEN due_at<=? THEN 1 ELSE 0 END) AS due FROM flashcards", (now,))
    attempts = db.rows("SELECT score, total FROM quiz_attempts ORDER BY id DESC LIMIT 20")
    week = db.row("SELECT COALESCE(SUM(duration_s),0) AS s FROM study_sessions WHERE created_at>=?", (now - 7 * 86400,))["s"]
    due_docs = db.rows("SELECT d.id, d.title, COUNT(*) AS due FROM flashcards f JOIN documents d ON d.id=f.doc_id "
                       "WHERE f.due_at<=? GROUP BY d.id ORDER BY due DESC LIMIT 3", (now,))
    return {
        "stats": {"documents": counts["docs"], "words": counts["words"], "cards_total": cards["total"] or 0, "cards_due": cards["due"] or 0,
                  "quiz_average": round(100 * sum(a["score"] for a in attempts) / max(1, sum(a["total"] for a in attempts))) if attempts else None,
                  "streak": streak, "minutes_week": round(week / 60)},
        "activity": series, "recent": [_public_doc(d) for d in docs], "due_documents": due_docs,
        "llm": llm.public_status(),
    }


# --------------------------------------------------------------------- settings
class SettingsBody(BaseModel):
    base_url: str | None = Field(default=None, max_length=300)
    model: str | None = Field(default=None, max_length=120)
    api_key: str | None = Field(default=None, max_length=300)
    enabled: bool | None = None
    clear_key: bool = False


@router.get("/settings")
def get_settings() -> dict[str, Any]:
    return {"llm": llm.public_status(), "limits": {"max_upload_mb": config.MAX_UPLOAD_BYTES // (1024 * 1024),
            "max_chars": config.MAX_EXTRACTED_CHARS, "max_pdf_pages": config.MAX_PDF_PAGES,
            "formats": sorted(e.lstrip(".") for e in config.ALLOWED_EXTENSIONS)}, "nlp": ingest.get_engine().status}


@router.put("/settings")
def put_settings(body: SettingsBody) -> dict[str, Any]:
    try:
        llm.save_settings(body.base_url, body.model, body.api_key, body.enabled, body.clear_key)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return get_settings()


@router.post("/settings/test")
def test_settings() -> dict[str, Any]:
    if not llm.get_settings()["api_key"]:
        raise HTTPException(409, "Add an API key first.")
    try:
        return llm.test_connection()
    except llm.LLMError as exc:
        raise HTTPException(502, str(exc)) from exc


# ------------------------------------------------------------- legacy utilities
class TextRequest(BaseModel):
    text: str = Field(min_length=20, max_length=50_000)


@router.post("/v1/analyze")
def analyze_text(request: TextRequest) -> dict[str, Any]:
    try:
        return ingest.get_engine().analyze(request.text)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post("/v1/documents/extract")
async def extract_only(file: UploadFile = File(...)) -> dict[str, Any]:
    content = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(content) > config.MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File too large.")
    try:
        text = extract_document_text(file.filename or "document", content)
    except ExtractionError as exc:
        raise HTTPException(415, str(exc)) from exc
    return {"filename": file.filename, "text": text[:50_000], "characters": len(text), "truncated": len(text) > 50_000}
