"""Lexical retrieval over document chunks (TF-IDF + cosine, light stemming).

Why not embeddings? For a per-user library of lecture notes/textbooks, lexical retrieval is
fast, explainable, offline, dependency-light and good when questions reuse the document's
vocabulary. Its known weakness is paraphrase ("car" vs "automobile"). The `Retriever`
interface is isolated here so a sentence-transformer backend can be dropped in later.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from nlp.chunker import split_sentences

_TOKEN = re.compile(r"[a-z][a-z0-9]+")
_STOP = set(ENGLISH_STOP_WORDS) | {"explain", "describe", "tell", "mean", "means", "define", "does", "document"}


def stem(word: str) -> str:
    for suf in ("ization", "isation", "ations", "ation", "ingly", "ments", "ment", "ities", "ity",
                "ness", "ing", "ies", "ied", "ers", "er", "ed", "es", "ly", "s"):
        if word.endswith(suf) and len(word) - len(suf) >= 3:
            if suf in {"ies", "ied"}:
                return word[: -len(suf)] + "y"
            return word[: -len(suf)]
    return word


def analyzer(text: str) -> list[str]:
    toks = [stem(t) for t in _TOKEN.findall(text.lower()) if t not in _STOP]
    bigrams = [f"{a}_{b}" for a, b in zip(toks, toks[1:])]
    return toks + bigrams


def content_terms(text: str) -> set[str]:
    return {stem(t) for t in _TOKEN.findall(text.lower()) if t not in _STOP and len(t) > 2}


_DEF_CUE = re.compile(r"\b(is|are|refers to|means|occurs when|defined as|computes|measures)\b")


def sentence_score(sentence: str, q_terms: set[str]) -> tuple[float, float]:
    """(ranking score, query-term coverage). Prefers sentences that *lead* with the query term."""
    coverage = len(q_terms & content_terms(sentence)) / len(q_terms)
    lead_words = sentence.split()[:6]
    lead = 0.25 if q_terms & content_terms(" ".join(lead_words)) else 0.0
    defn = 0.15 if lead and _DEF_CUE.search(" ".join(sentence.split()[:10]).lower()) else 0.0
    return coverage + lead + defn + 0.001 * min(len(sentence), 200) / 200, coverage


@dataclass
class Hit:
    chunk_id: int
    doc_id: int
    idx: int
    page: int | None
    heading: str
    text: str
    score: float
    overlap: float
    best_sentence: str
    best_coverage: float = 0.0
    sentences: list | None = None  # [(score, coverage, sentence, position)]

    def to_dict(self) -> dict[str, Any]:
        return {
            "chunk_id": self.chunk_id, "doc_id": self.doc_id, "idx": self.idx, "page": self.page,
            "heading": self.heading, "text": self.text, "score": round(self.score, 4),
            "overlap": round(self.overlap, 3), "best_sentence": self.best_sentence,
            "best_coverage": round(self.best_coverage, 3),
        }


class ChunkIndex:
    def __init__(self, chunks: list[dict[str, Any]]) -> None:
        self.chunks = chunks
        self.vectorizer = TfidfVectorizer(analyzer=analyzer, sublinear_tf=True)
        # heading text is indexed with the chunk so section titles are searchable
        docs = [f"{c.get('heading') or ''} {c['text']}" for c in chunks]
        try:
            self.matrix = self.vectorizer.fit_transform(docs)
        except ValueError:
            self.matrix = None

    def search(self, query: str, k: int = 5, min_score: float = 0.06) -> list[Hit]:
        if self.matrix is None or not self.chunks:
            return []
        q_terms = content_terms(query)
        if not q_terms:
            return []
        qv = self.vectorizer.transform([query])
        sims = cosine_similarity(qv, self.matrix).ravel()
        order = sims.argsort()[::-1][: max(k * 3, k)]
        hits: list[Hit] = []
        for i in order:
            score = float(sims[i])
            if score < min_score:
                continue
            c = self.chunks[int(i)]
            ct = content_terms(c["text"] + " " + (c.get("heading") or ""))
            overlap = len(q_terms & ct) / len(q_terms)
            if overlap == 0:
                continue
            ranked = []
            for pos, sent in enumerate(split_sentences(c["text"]) or [c["text"]]):
                sc, cov = sentence_score(sent, q_terms)
                ranked.append((sc, cov, sent, pos))
            top = max(ranked, key=lambda r: r[0])
            hits.append(Hit(c["id"], c["doc_id"], c["idx"], c.get("page"), c.get("heading") or "",
                            c["text"], score * (0.6 + 0.4 * overlap), overlap, top[2], top[1], ranked))
        hits.sort(key=lambda h: -h.score)
        return hits[:k]
