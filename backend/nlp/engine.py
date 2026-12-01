from __future__ import annotations

import math
import os
import re
from collections import Counter, defaultdict
from typing import Any

import spacy
from sklearn.feature_extraction.text import TfidfVectorizer


class BookieNLPEngine:
    """Runs transparent linguistic analysis over user-provided text."""

    def __init__(self, model_name: str | None = None, prefer_model: bool = True) -> None:
        self.model_name = model_name or os.getenv("SPACY_MODEL", "en_core_web_sm")
        self.model_loaded = False
        self.warnings: list[str] = []

        if prefer_model:
            try:
                self.nlp = spacy.load(self.model_name)
                self.model_loaded = True
            except OSError:
                self.nlp = spacy.blank("en")
                self.warnings.append(
                    f"spaCy model '{self.model_name}' is not installed. "
                    "Tokenisation and sentence segmentation are available; "
                    "POS tagging and NER require the trained model."
                )
        else:
            self.nlp = spacy.blank("en")

        # Long-document mode: drop the (slow) dependency parser and use the rule-based
        # sentencizer. Tagger + NER stay on; they are what concept extraction needs.
        if "parser" in self.nlp.pipe_names:
            self.nlp.disable_pipes("parser")
        if "senter" in self.nlp.pipe_names:
            self.nlp.disable_pipes("senter")
        if "sentencizer" not in self.nlp.pipe_names:
            self.nlp.add_pipe("sentencizer", first=True)
        self.nlp.max_length = 2_000_000

    @property
    def status(self) -> dict[str, Any]:
        return {
            "model": self.model_name if self.model_loaded else "spacy.blank(en)",
            "trained_model_loaded": self.model_loaded,
            "available_pipelines": list(self.nlp.pipe_names),
        }

    def _extract_keywords(self, sentences: list[str]) -> tuple[list[dict[str, Any]], list[str]]:
        if not sentences:
            return [], []

        vectorizer = TfidfVectorizer(
            stop_words="english",
            ngram_range=(1, 2),
            max_features=100,
            token_pattern=r"(?u)\b[a-zA-Z][a-zA-Z]+\b",
        )

        try:
            matrix = vectorizer.fit_transform(sentences)
        except ValueError:
            return [], ["There was not enough lexical content to calculate TF-IDF keywords."]

        terms = vectorizer.get_feature_names_out()
        # Aggregate each term's TF-IDF weight across sentences. This is a
        # within-document salience measure, not a corpus-wide IDF statistic.
        scores = matrix.max(axis=0).toarray().ravel()
        ranked = sorted(
            (
                {"word": str(term), "score": round(float(score), 4)}
                for term, score in zip(terms, scores)
            ),
            key=lambda item: (-item["score"], item["word"]),
        )
        warnings: list[str] = []
        if len(sentences) == 1:
            warnings.append(
                "This input contains one sentence. TF-IDF scores are based on a "
                "single-sentence document and should be treated as term salience, "
                "not a comparison against a wider corpus."
            )
        return ranked[:15], warnings

    def analyze(self, text: str) -> dict[str, Any]:
        cleaned_input = text.strip()
        if len(cleaned_input) < 20:
            raise ValueError("Please provide at least 20 characters of text.")

        doc = self.nlp(cleaned_input)
        sentences = [sentence.text.strip() for sentence in doc.sents if sentence.text.strip()]

        tokens = [
            {
                "text": token.text,
                "lemma": token.lemma_ or token.text.lower(),
                "pos": token.pos_ or "UNKNOWN",
                "tag": token.tag_ or "UNKNOWN",
                "is_stop": bool(token.is_stop),
                "is_punctuation": bool(token.is_punct),
                "is_alpha": bool(token.is_alpha),
            }
            for token in doc
            if not token.is_space
        ]

        entities = [
            {
                "text": entity.text,
                "label": entity.label_,
                "description": spacy.explain(entity.label_),
                "start_char": entity.start_char,
                "end_char": entity.end_char,
            }
            for entity in doc.ents
        ]

        keywords, keyword_warnings = self._extract_keywords(sentences)
        warnings = [*self.warnings, *keyword_warnings]

        return {
            "statistics": {
                "characters": len(cleaned_input),
                "words": sum(token.is_alpha for token in doc),
                "sentences": len(sentences),
                "entities": len(entities),
                "tokens": len(tokens),
            },
            "model": {
                "name": self.model_name if self.model_loaded else "spacy.blank(en)",
                "loaded": self.model_loaded,
            },
            "sentences": sentences,
            "tokens": tokens,
            "entities": entities,
            "keywords": keywords,
            "warnings": warnings,
        }


    # ------------------------------------------------------------------ concepts
    _GENERIC = {
        "thing", "way", "example", "case", "lot", "number", "part", "type", "kind", "use", "time",
        "fact", "form", "result", "section", "chapter", "figure", "table", "page", "unit", "point",
        "work", "order", "area", "set", "term", "end", "name", "line", "side", "level", "idea",
    }

    def extract_concepts(self, chunk_texts: list[str], top_k: int = 40) -> dict[str, Any]:
        """POS-pattern candidate phrases ranked by a chunk-level TF-IDF style score.

        Candidates are maximal runs of ADJ/NOUN/PROPN that end in a NOUN/PROPN (max 4 words),
        found with spaCy's tagger. Score = (1+log tf) * log(1+N/df) * length bonus, so terms
        that are frequent in the document but concentrated in few chunks rank highest.
        Without the trained model it falls back to TF-IDF unigrams/bigrams.
        """
        n_chunks = max(1, len(chunk_texts))
        tf: Counter[str] = Counter()
        df: defaultdict[str, set[int]] = defaultdict(set)
        surface: dict[str, Counter[str]] = defaultdict(Counter)
        entities: Counter[tuple[str, str]] = Counter()
        words = 0

        if self.model_loaded:
            for ci, doc in enumerate(self.nlp.pipe(chunk_texts, batch_size=32)):
                words += sum(t.is_alpha for t in doc)
                run: list[Any] = []
                for tok in [*doc, None]:
                    if tok is not None and tok.pos_ in {"ADJ", "NOUN", "PROPN"} and tok.is_alpha and not tok.is_stop:
                        run.append(tok)
                        continue
                    while run and run[-1].pos_ == "ADJ":
                        run.pop()
                    while run and run[0].pos_ == "ADJ" and len(run) > 2:
                        run.pop(0)
                    if run:
                        run = run[-3:]
                        key = " ".join(t.lemma_.lower() for t in run)
                        if len(key) >= 3 and key not in self._GENERIC and not (len(run) == 1 and run[0].pos_ == "ADJ"):
                            tf[key] += 1
                            df[key].add(ci)
                            surface[key][" ".join(t.text for t in run)] += 1
                    run = []
                for ent in doc.ents:
                    if ent.label_ not in {"CARDINAL", "ORDINAL", "PERCENT", "QUANTITY", "MONEY"} and len(ent.text) > 2:
                        entities[(ent.text.strip(), ent.label_)] += 1
        else:
            vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), max_features=500,
                                  token_pattern=r"(?u)\b[a-zA-Z][a-zA-Z]{2,}\b")
            try:
                m = vec.fit_transform(chunk_texts)
            except ValueError:
                return {"concepts": [], "entities": [], "words": 0}
            for j, term in enumerate(vec.get_feature_names_out()):
                col = m[:, j]
                tf[term] = int(round(col.sum() * 3)) or 1
                df[term] = set(col.nonzero()[0].tolist())
                surface[term][term] += 1
            words = sum(len(t.split()) for t in chunk_texts)

        scored = []
        for key, count in tf.items():
            d = len(df[key])
            words_in = len(key.split())
            if (len(chunk_texts) > 8 and count < 2) or (count < 2 and words_in >= 3):
                continue
            bonus = 1 + (0.35 * (words_in - 1) if count >= 2 else 0)
            score = (1 + math.log(count)) * math.log(1 + n_chunks / d) * bonus
            scored.append((score, key, count, d))
        scored.sort(reverse=True)
        concepts = []
        chosen: list[str] = []
        for score, key, count, d in scored:
            # drop terms fully contained in an already chosen longer/higher term
            if any(key != c and (f" {key} " in f" {c} ") and tf[c] >= count * 0.6 for c in chosen):
                continue
            display = surface[key].most_common(1)[0][0] if surface[key] else key
            concepts.append({"term": display, "key": key, "score": round(score, 3),
                             "frequency": count, "chunks": sorted(df[key])[:50]})
            chosen.append(key)
            if len(concepts) >= top_k:
                break
        ents = [{"text": t, "label": lab, "count": c, "description": spacy.explain(lab)}
                for (t, lab), c in entities.most_common(25)]
        return {"concepts": concepts, "entities": ents, "words": words}
