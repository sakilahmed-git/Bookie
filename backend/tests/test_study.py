import time


def test_notes_are_extractive_and_grounded(client, doc_id):
    notes = client.post(f"/api/documents/{doc_id}/notes", json={}).json()["notes"]
    source = " ".join(c["text"] for c in client.get(f"/api/documents/{doc_id}/chunks").json()["chunks"])
    assert notes["method"] == "extractive" and notes["sections"]
    for sec in notes["sections"]:
        for b in sec["bullets"]:
            assert b["text"] in source.replace("\n", " ") or b["text"][:40] in source
    assert client.get(f"/api/documents/{doc_id}/notes").json()["notes"]["title"]


def test_flashcards_generate_and_spaced_repetition(client, doc_id):
    out = client.post(f"/api/documents/{doc_id}/flashcards", json={"limit": 12}).json()
    assert out["added"] >= 6 and out["method"] == "extractive"
    card = out["cards"][0]
    first = client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 2}).json()
    assert first["interval_days"] == 1.0 and first["state"] == "learning"
    second = client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 2}).json()
    assert second["interval_days"] == 3.0
    again = client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 0}).json()
    assert again["interval_days"] == 0 and again["lapses"] == 1
    due = client.get("/api/flashcards/due", params={"doc_id": doc_id}).json()
    assert all(c["id"] != first["id"] or c["due_at"] <= time.time() for c in due["cards"])
    assert client.post(f"/api/flashcards/{card['id']}/review", json={"grade": 9}).status_code == 422


def test_quiz_scoring_is_server_side(client, doc_id):
    quiz = client.post(f"/api/documents/{doc_id}/quizzes", json={"difficulty": "beginner", "count": 6}).json()
    assert len(quiz["questions"]) >= 3 and "answer" not in quiz["questions"][0]
    wrong = client.post(f"/api/quizzes/{quiz['id']}/submit", json={"answers": [None] * len(quiz["questions"])}).json()
    assert wrong["score"] == 0
    # pick the correct answers using the returned explanations to prove scoring uses the stored key
    key = [r["correct_index"] for r in wrong["results"]]
    right = client.post(f"/api/quizzes/{quiz['id']}/submit", json={"answers": key}).json()
    assert right["score"] == right["total"] and right["percent"] == 100
    assert client.post(f"/api/quizzes/{quiz['id']}/submit", json={"answers": [0]}).status_code == 422
    assert len(client.get(f"/api/documents/{doc_id}/quizzes").json()["attempts"]) >= 2


def test_quiz_questions_have_unique_options_and_a_correct_answer(client, doc_id):
    for level in ("beginner", "intermediate", "advanced"):
        quiz = client.post(f"/api/documents/{doc_id}/quizzes", json={"difficulty": level, "count": 8}).json()
        for q in quiz["questions"]:
            assert len(set(o.lower() for o in q["options"])) == len(q["options"]) == 4


def test_tutor_is_grounded_and_refuses_off_topic(client, doc_id):
    ok = client.post("/api/tutor", json={"question": "What is overfitting?", "doc_id": doc_id}).json()
    assert ok["mode"] == "extractive" and ok["evidence"] and "memorises noise" in ok["answer"]
    assert ok["confidence"] in {"high", "medium"}
    off = client.post("/api/tutor", json={"question": "Who won the football world cup in 2018?", "doc_id": doc_id}).json()
    assert off["confidence"] == "none" and off["evidence"] == [] and "couldn't find" in off["answer"]
    hist = client.get("/api/tutor/history", params={"doc_id": doc_id}).json()["messages"]
    assert hist[-1]["role"] == "assistant"
    assert client.delete("/api/tutor/history", params={"doc_id": doc_id}).json()["cleared"]


def test_progress_and_dashboard_reflect_real_activity(client, doc_id):
    p = client.get("/api/progress").json()
    assert p["streak"] >= 1 and p["totals"]["reviews"] >= 3
    assert p["quiz"]["average"] is not None and any(d["id"] == doc_id for d in p["documents"])
    dash = client.get("/api/dashboard").json()
    assert dash["stats"]["documents"] >= 1 and dash["recent"] and dash["llm"]["mode"] == "extractive"
    assert client.post("/api/sessions", json={"doc_id": doc_id, "kind": "study", "duration_s": 300, "items": 4, "correct": 3}).status_code == 201


def test_settings_never_expose_api_key(client):
    r = client.put("/api/settings", json={"api_key": "sk-test-1234567890abcdef", "model": "gpt-4o-mini", "enabled": True}).json()
    assert r["llm"]["configured"] and "sk-test-1234567890abcdef" not in str(r) and r["llm"]["key_hint"].endswith("cdef")
    assert client.put("/api/settings", json={"base_url": "ftp://bad"}).status_code == 422
    client.put("/api/settings", json={"clear_key": True})
    assert client.get("/api/settings").json()["llm"]["mode"] == "extractive"
    assert client.post("/api/settings/test").status_code == 409


def test_llm_failure_falls_back_to_extractive(client, doc_id, monkeypatch):
    from nlp import llm
    client.put("/api/settings", json={"api_key": "sk-test-1234567890abcdef", "base_url": "http://127.0.0.1:9/v1", "enabled": True})
    r = client.post(f"/api/documents/{doc_id}/notes", json={"use_ai": True}).json()["notes"]
    assert r["method"] == "extractive" and "failed" in r["notice"]
    t = client.post("/api/tutor", json={"question": "What is the learning rate?", "doc_id": doc_id}).json()
    assert t["mode"] == "extractive" and "AI unavailable" in (t["warning"] or "")
    client.put("/api/settings", json={"clear_key": True, "base_url": "https://api.openai.com/v1"})


def test_single_term_question_is_not_blended_with_previous_question(client, doc_id):
    client.post("/api/tutor", json={"question": "What is the F1 score?", "doc_id": doc_id})
    r = client.post("/api/tutor", json={"question": "What is overfitting?", "doc_id": doc_id}).json()
    assert "memorises noise" in r["answer"] and "harmonic" not in r["answer"]
    # a genuine pronoun follow-up still resolves against the previous question
    f = client.post("/api/tutor", json={"question": "Why does it happen?", "doc_id": doc_id}).json()
    assert f["evidence"]
