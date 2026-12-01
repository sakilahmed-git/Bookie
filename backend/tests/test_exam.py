from datetime import date, timedelta

from tests.conftest import SAMPLES


def _doc(client):
    r = client.post("/api/documents", files={"file": ("ml.md", (SAMPLES / "intro_to_machine_learning.md").read_bytes())})
    return r.json()["id"]


def _concept(m, term):
    return next(c for c in m["concepts"] if c["term"].lower() == term)


def test_fresh_document_has_no_mastery_and_zero_readiness(client, doc_id):
    client.post(f"/api/documents/{doc_id}/flashcards", json={"limit": 20})  # replace deck: all cards unreviewed
    m = client.get(f"/api/documents/{doc_id}/mastery").json()
    assert m["concepts"] and all(c["status"] == "unseen" for c in m["concepts"])
    assert m["readiness"] == 0 and m["coverage"] == 0 and m["edges"]


def test_mastery_is_driven_by_real_reviews_and_quiz_answers(client, doc_id):
    cards = client.post(f"/api/documents/{doc_id}/flashcards", json={"limit": 30}).json()["cards"]
    card = next(c for c in cards if c["term"])
    for _ in range(3):  # three good reviews push the interval out
        client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 3})
    m = client.get(f"/api/documents/{doc_id}/mastery").json()
    got = _concept(m, card["term"].lower())
    assert got["mastery"] is not None and got["mastery"] > 0.6 and got["cards"] >= 1
    assert m["readiness"] > 0 and m["coverage"] > 0

    # a lapse on a different card lowers its mastery
    other = next(c for c in cards if c["term"] and c["term"] != card["term"])
    client.post(f"/api/flashcards/{other['id']}/review", json={"grade": 0})
    m2 = client.get(f"/api/documents/{doc_id}/mastery").json()
    assert _concept(m2, other["term"].lower())["status"] == "weak"


def test_wrong_quiz_answers_mark_concepts_weak(client, doc_id):
    quiz = client.post(f"/api/documents/{doc_id}/quizzes", json={"difficulty": "beginner", "count": 6}).json()
    res = client.post(f"/api/quizzes/{quiz['id']}/submit", json={"answers": [None] * len(quiz["questions"])}).json()
    terms = {r["term"].lower() for r in res["results"] if r["term"]}
    m = client.get(f"/api/documents/{doc_id}/mastery").json()
    hit = [c for c in m["concepts"] if c["term"].lower() in terms]
    assert hit and all(c["quiz_total"] >= 1 and c["quiz_correct"] == 0 for c in hit)


def test_drill_only_targets_requested_concepts(client, doc_id):
    d = client.post(f"/api/documents/{doc_id}/drill", json={"terms": ["training set", "validation set"], "count": 6}).json()
    assert d["questions"] and set(d["focus"]) == {"training set", "validation set"}
    stored = __import__("db").row("SELECT questions FROM quizzes WHERE id=?", (d["id"],))
    terms = {q["term"].lower() for q in __import__("db").loads(stored["questions"])}
    assert terms <= {"training set", "validation set"}
    auto = client.post(f"/api/documents/{doc_id}/drill", json={}).json()  # no terms -> weakest concepts
    assert auto["focus"]


def test_exam_plan_is_adaptive_and_tracks_readiness(client, doc_id):
    assert client.post("/api/exams", json={"title": "x", "exam_date": "2020-01-01", "doc_ids": [doc_id]}).status_code == 422
    assert client.post("/api/exams", json={"title": "x", "exam_date": "soon", "doc_ids": [doc_id]}).status_code == 422
    assert client.post("/api/exams", json={"title": "x", "exam_date": (date.today() + timedelta(days=5)).isoformat(), "doc_ids": [9999]}).status_code == 404
    when = (date.today() + timedelta(days=6)).isoformat()
    e = client.post("/api/exams", json={"title": "ML midterm", "exam_date": when, "doc_ids": [doc_id]}).json()
    got = client.get(f"/api/exams/{e['id']}").json()
    plan = got["plan"]
    assert plan["days_left"] in (5, 6, 7) and len(plan["days"]) == plan["days_left"] + 1
    assert plan["days"][-1]["title"] == "Exam day" and plan["days"][-2]["title"] == "Final review"
    today_kinds = [t["kind"] for t in plan["days"][0]["tasks"]]
    assert "learn" in today_kinds and "drill" in today_kinds
    # concepts scheduled for learning are never already strong
    planned = [c for d in plan["days"] for t in d["tasks"] if t["kind"] == "learn" for c in t["concepts"]]
    assert planned and all(c["status"] != "strong" for c in planned)
    assert len({c["term"] for c in planned}) == len(planned)  # each concept scheduled once
    assert got["trend"] and got["trend"][-1]["value"] == got["readiness"]
    assert client.get("/api/exams").json()["exams"][0]["title"] == "ML midterm"
    assert client.delete(f"/api/exams/{e['id']}").json()["deleted"]
    assert client.get(f"/api/exams/{e['id']}").status_code == 404


def test_exam_today_is_all_in_when_exam_is_tomorrow(client, doc_id):
    e = client.post("/api/exams", json={"title": "tomorrow", "exam_date": (date.today() + timedelta(days=1)).isoformat(), "doc_ids": [doc_id]}).json()
    plan = client.get(f"/api/exams/{e['id']}").json()["plan"]
    assert plan["days_left"] in (0, 1, 2) and plan["days"][0]["tasks"]


def test_drill_with_unknown_concept_is_a_clear_422(client, doc_id):
    r = client.post(f"/api/documents/{doc_id}/drill", json={"terms": ["quantum chromodynamics"]})
    assert r.status_code == 422 and "concepts" in r.json()["detail"]


def test_wrong_answers_never_increase_readiness(client, doc_id):
    client.post(f"/api/documents/{doc_id}/flashcards", json={"limit": 30})
    before = client.get(f"/api/documents/{doc_id}/mastery").json()["readiness"]
    quiz = client.post(f"/api/documents/{doc_id}/quizzes", json={"difficulty": "beginner", "count": 8}).json()
    client.post(f"/api/quizzes/{quiz['id']}/submit", json={"answers": [None] * len(quiz["questions"])})
    after = client.get(f"/api/documents/{doc_id}/mastery").json()["readiness"]
    assert after <= before


def test_failed_card_is_weak_not_credited(client, doc_id):
    cards = client.post(f"/api/documents/{doc_id}/flashcards", json={"limit": 30}).json()["cards"]
    card = next(c for c in cards if c["term"])
    client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 0})
    m = client.get(f"/api/documents/{doc_id}/mastery").json()
    c = next(x for x in m["concepts"] if x["term"].lower() == card["term"].lower())
    assert c["status"] == "weak" and c["mastery"] < 0.1


def test_concepts_are_meaningful_not_noise(client, doc_id):
    terms = {c["term"].lower() for c in client.get(f"/api/documents/{doc_id}/mastery").json()["concepts"]}
    assert {"training set", "validation set"} <= terms and not ({"position", "fraction"} & terms)
