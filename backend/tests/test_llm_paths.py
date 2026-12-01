"""Exercises every AI-assisted code path with a fake OpenAI-compatible provider (no network, no key needed).
This verifies Bookie's parsing, grounding checks and fallbacks - NOT the quality of any real model."""
import json

import pytest


class FakeResp:
    def __init__(self, content, status=200):
        self._c, self.status_code = content, status

    def json(self):
        return {"choices": [{"message": {"content": self._c}}]}

    def raise_for_status(self):
        pass


@pytest.fixture()
def ai(client, doc_id, monkeypatch):
    calls = []

    def fake_post(url, headers=None, json=None, timeout=None):  # noqa: A002
        sysmsg, user = json["messages"][0]["content"], json["messages"][-1]["content"]
        calls.append(sysmsg[:40])
        if "revision notes" in sysmsg:
            return FakeResp(__import__("json").dumps({"heading": "Training", "key_terms": ["training set"], "bullets": [
                "A training set is the collection of examples used to fit the parameters of a model.",
                "Quantum computers will replace all neural networks by 2030 according to experts."]}))  # 2nd is NOT in source
        if "flashcards" in sysmsg:
            return FakeResp(__import__("json").dumps({"cards": [
                {"front": "What is a validation set used for?", "back": "A validation set is held back to tune hyperparameters and compare models.", "term": "validation set"},
                {"front": "Who invented backpropagation?", "back": "Geoffrey Hinton single-handedly invented it in 1986 in Toronto.", "term": "x"}]}))
        if "multiple-choice" in sysmsg:
            return FakeResp(__import__("json").dumps({"questions": [
                {"question": "What does the learning rate control?", "options": ["Step size", "Dataset size", "Layer count", "Label noise"], "answer_index": 0,
                 "explanation": "The learning rate controls the size of each step."},
                {"question": "Capital of France?", "options": ["Paris", "Rome", "Oslo", "Bern"], "answer_index": 0, "explanation": "Paris is the capital of France."}]}))
        if "INSUFFICIENT_EVIDENCE" in sysmsg:
            if "weather" in user.lower():
                return FakeResp("INSUFFICIENT_EVIDENCE")
            return FakeResp("Overfitting is when a model memorises noise in training data [1]. Regularisation reduces it [1].")
        return FakeResp("ready")

    from nlp import llm
    monkeypatch.setattr(llm.httpx, "post", fake_post)
    client.put("/api/settings", json={"api_key": "sk-fake-1234567890abcd", "base_url": "https://fake.test/v1", "enabled": True})
    yield calls
    client.put("/api/settings", json={"clear_key": True, "base_url": "https://api.openai.com/v1"})


def test_connection_test_endpoint(client, ai):
    assert client.post("/api/settings/test").json()["ok"] is True


def test_ai_notes_drop_ungrounded_bullets(client, doc_id, ai):
    notes = client.post(f"/api/documents/{doc_id}/notes", json={"use_ai": True}).json()["notes"]
    assert notes["method"] == "llm"
    texts = [b["text"] for s in notes["sections"] for b in s["bullets"]]
    assert any("training set" in t for t in texts) and not any("Quantum" in t for t in texts)


def test_ai_flashcards_drop_ungrounded_cards(client, doc_id, ai):
    out = client.post(f"/api/documents/{doc_id}/flashcards", json={"use_ai": True, "limit": 10}).json()
    assert out["method"] == "llm"
    assert all("Hinton" not in c["back"] for c in out["cards"]) and any("validation set" in c["back"] for c in out["cards"])


def test_ai_quiz_drops_ungrounded_questions_and_falls_back_when_too_few(client, doc_id, ai):
    r = client.post(f"/api/documents/{doc_id}/quizzes", json={"difficulty": "beginner", "count": 6, "use_ai": True}).json()
    # only 1 grounded AI question survives (< minimum) -> honest extractive fallback
    assert r["method"] == "extractive" and len(r["questions"]) >= 3


def test_ai_tutor_cites_and_can_refuse(client, doc_id, ai):
    ok = client.post("/api/tutor", json={"question": "Explain overfitting", "doc_id": doc_id}).json()
    assert ok["mode"] == "llm" and ok["cited"] == [1] and ok["evidence"]
    no = client.post("/api/tutor", json={"question": "What is the overfitting weather forecast?", "doc_id": doc_id}).json()
    assert "couldn't find" in no["answer"] and no["confidence"] == "low"
