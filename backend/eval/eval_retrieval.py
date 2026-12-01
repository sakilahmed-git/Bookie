"""Measure Bookie's retrieval + abstention on a SQuAD-format file. Nothing here is trained.

Usage (from backend/):
    python -m eval.eval_retrieval path/to/dev-v2.0.json --articles 20

For every article, its paragraphs become chunks. Answerable questions count as a HIT when one of the
top-k retrieved chunks contains a gold answer string. Unanswerable questions (SQuAD 2.0) measure ABSTENTION:
the fraction for which Bookie returns no passage at all (what the tutor does instead of guessing).
SQuAD questions were written while looking at the passage, so lexical overlap is unusually high: treat the
numbers as an upper-bound sanity check for your own documents, not as a benchmark claim.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from nlp.retrieval import ChunkIndex  # noqa: E402


def evaluate(data: dict[str, Any], articles: int = 20, k: int = 3) -> dict[str, Any]:
    hit = ans_total = abstain = unans_total = 0
    for art in data["data"][:articles]:
        chunks = [{"id": i, "doc_id": 1, "idx": i, "page": None, "heading": art.get("title", ""), "text": p["context"]}
                  for i, p in enumerate(art["paragraphs"])]
        index = ChunkIndex(chunks)
        for i, para in enumerate(art["paragraphs"]):
            for qa in para["qas"]:
                hits = index.search(qa["question"], k=k)
                if qa.get("is_impossible"):
                    unans_total += 1
                    abstain += int(not hits)
                else:
                    golds = [a["text"].lower() for a in qa["answers"]]
                    ans_total += 1
                    hit += int(any(g in h.text.lower() for h in hits for g in golds))
    return {"articles": min(articles, len(data["data"])), "k": k,
            "answerable": ans_total, "hit_at_k": round(hit / ans_total, 3) if ans_total else None,
            "unanswerable": unans_total, "abstention_rate": round(abstain / unans_total, 3) if unans_total else None}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("squad_json")
    ap.add_argument("--articles", type=int, default=20)
    ap.add_argument("--k", type=int, default=3)
    a = ap.parse_args()
    print(json.dumps(evaluate(json.loads(Path(a.squad_json).read_text(encoding="utf-8")), a.articles, a.k), indent=2))
