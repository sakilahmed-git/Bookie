"""Study-material generation: notes, flashcards, MCQ quizzes.

Two honest modes:
  * extractive (default, offline): every item is built from sentences that exist in the document.
  * llm (optional): an LLM drafts items from document chunks; each item is then checked for lexical
    grounding against its source chunk and dropped if unsupported.
The returned `method` always says which mode produced the output.
"""
from __future__ import annotations

import math
import random
import re
from typing import Any

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from nlp import llm
from nlp.chunker import split_sentences
from nlp.retrieval import content_terms

DEFINITION = re.compile(
    r"^(?P<term>[A-Za-z][\w\-’' ]{2,60}?)\s+"
    r"(?:is|are|refers to|means|is defined as|are defined as|can be defined as|is known as|is called)\s+"
    r"(?:(?:a|an|the|any)\s+)?(?P<definition>.{20,300})$"
)
_BAD_TERM_WORDS = {"when", "that", "which", "where", "while", "if", "because", "since", "although", "who", "whom", "whose",
                   "occurs", "can", "may", "will", "would", "should", "must", "does", "do", "also", "often", "then", "there",
                   "here", "this", "these", "those", "it", "they", "we", "you", "i", "how", "what", "why", "has", "have", "had"}


def definition_term(sentence: str) -> tuple[str, str] | None:
    """Return (term, definition) when the sentence reads like 'X is/are/refers to … Y'."""
    m = DEFINITION.match(sentence.rstrip(". "))
    if not m:
        return None
    term = re.sub(r"^(?:a|an|the)\s+", "", _clean(m.group("term")), flags=re.I)
    words = term.lower().split()
    if not 1 <= len(words) <= 4 or any(w in _BAD_TERM_WORDS for w in words) or len(term) < 3:
        return None
    return term, _clean(m.group("definition"))
LEVEL_COUNTS = {"beginner": 8, "intermediate": 10, "advanced": 12}


def _grounding(claim: str, source: str) -> float:
    """Lexical support of an AI-written claim by its source text, in [0, 1].

    Overlap alone is gameable (a fabricated sentence can reuse topical words), so the score is capped at 0.3 when
    the claim brings in many words the source never uses, or a number the source does not contain.
    This is a cheap safety net, not proof of factual correctness.
    """
    ct, st = content_terms(claim), content_terms(source)
    if not ct:
        return 0.0
    ratio = len(ct & st) / len(ct)
    novel = len(ct - st)
    if novel > max(1, round(0.25 * len(ct))):
        ratio = min(ratio, 0.3)
    src_numbers = set(re.findall(r"\d[\d.,]*", source))
    if any(n not in src_numbers for n in re.findall(r"\d[\d.,]*", claim)):
        ratio = min(ratio, 0.3)
    return ratio


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _sentences(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out = []
    for c in chunks:
        for s in split_sentences(c["text"]):
            s = _clean(re.sub(r"^([-*•]|\d+[.)])\s+", "", s))
            if 40 <= len(s) <= 320 and sum(ch.isalpha() for ch in s) > 0.6 * len(s):
                out.append({"text": s, "chunk": c["idx"], "page": c.get("page"), "heading": c.get("heading") or ""})
    return out


def quality_terms(concepts: list[dict[str, Any]], n_chunks: int) -> list[dict[str, Any]]:
    """Concepts good enough to blank out or use as distractors: defined by the document or repeated,
    and not so ubiquitous (present in >50% of chunks) that they carry no information."""
    def ok(c: dict[str, Any]) -> bool:
        if n_chunks >= 6 and len(c.get("chunks", [])) / n_chunks > 0.5:
            return False
        return bool(c.get("defined")) or c.get("frequency", 0) >= 2
    good = [c for c in concepts if ok(c)]
    return good if len(good) >= 6 else concepts


def _term_in(sentence: str, term: str) -> re.Match | None:
    return re.search(rf"(?<!\w){re.escape(term)}s?(?!\w)", sentence, re.I)


# ----------------------------------------------------------------------------- notes
def _score_sentences(sents: list[dict[str, Any]], concept_keys: dict[str, float]) -> list[float]:
    scores = []
    for s in sents:
        toks = content_terms(s["text"])
        sc = sum(w for k, w in concept_keys.items() if k in toks or k in s["text"].lower())
        length_pen = 1.0 if 60 <= len(s["text"]) <= 220 else 0.7
        scores.append(sc * length_pen / math.sqrt(max(len(toks), 1)))
    return scores


def _groups(chunks: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    groups: list[list[dict[str, Any]]] = []
    for c in chunks:
        h = c.get("heading") or ""
        if groups and (groups[-1][0].get("heading") or "") == h and sum(len(x["text"]) for x in groups[-1]) < 6000:
            groups[-1].append(c)
        elif groups and not h and not (groups[-1][0].get("heading") or "") and len(groups[-1]) < 6:
            groups[-1].append(c)
        else:
            groups.append([c])
    # merge tiny neighbouring groups so notes are not fragmented
    merged: list[list[dict[str, Any]]] = []
    for g in groups:
        if merged and sum(len(x["text"]) for x in g) < 400 and sum(len(x["text"]) for x in merged[-1]) < 3500:
            merged[-1].extend(g)
        else:
            merged.append(g)
    return merged


def build_notes(title: str, chunks: list[dict[str, Any]], concepts: list[dict[str, Any]],
                use_llm: bool = False) -> dict[str, Any]:
    if not chunks:
        raise ValueError("Document has no content.")
    groups = _groups(chunks)
    if use_llm and llm.is_active():
        try:
            return _notes_llm(title, groups, concepts)
        except llm.LLMError as exc:
            note = f"AI generation failed ({exc}); used extractive notes instead."
        else:
            note = ""
    else:
        note = ""
    weights = {c["key"]: c["score"] for c in concepts[:40]}
    sections = []
    max_sections = 24
    step = max(1, math.ceil(len(groups) / max_sections))
    for gi in range(0, len(groups), step):
        merged = [c for g in groups[gi:gi + step] for c in g]
        sents = _sentences(merged)
        if not sents:
            continue
        scores = _score_sentences(sents, weights)
        n_pick = max(3, min(8, len(sents) // 4 + 2))
        top = sorted(sorted(range(len(sents)), key=lambda i: -scores[i])[:n_pick])
        bullets = [{"text": sents[i]["text"], "chunk": sents[i]["chunk"], "page": sents[i]["page"]} for i in top]
        sec_terms = []
        low = " ".join(c["text"] for c in merged).lower()
        for c in concepts[:40]:
            if c["key"] in low or c["term"].lower() in low:
                sec_terms.append(c["term"])
            if len(sec_terms) >= 5:
                break
        heading = merged[0].get("heading") or (f"Part {len(sections) + 1}: " + ", ".join(sec_terms[:3]) if sec_terms else f"Part {len(sections) + 1}")
        sections.append({"heading": heading, "page": merged[0].get("page"), "bullets": bullets, "key_terms": sec_terms})

    # definitions → glossary
    glossary, seen = [], set()
    for s in _sentences(chunks):
        d = definition_term(s["text"])
        if d and d[0].lower() not in seen:
            seen.add(d[0].lower())
            glossary.append({"term": d[0], "definition": s["text"], "chunk": s["chunk"], "page": s["page"]})
        if len(glossary) >= 20:
            break

    all_sents = _sentences(chunks)
    summary: list[dict[str, Any]] = []
    if all_sents:
        sc = _score_sentences(all_sents, weights)
        # spread summary picks across the document
        idxs = sorted(range(len(all_sents)), key=lambda i: -sc[i])[:12]
        picked, used_chunks = [], set()
        for i in idxs:
            if all_sents[i]["chunk"] in used_chunks and len(picked) >= 2:
                continue
            used_chunks.add(all_sents[i]["chunk"])
            picked.append(i)
            if len(picked) == 4:
                break
        summary = [{"text": all_sents[i]["text"], "chunk": all_sents[i]["chunk"], "page": all_sents[i]["page"]} for i in sorted(picked)]
    return {
        "title": title, "summary": summary, "sections": sections, "glossary": glossary,
        "key_terms": [c["term"] for c in concepts[:12]], "method": "extractive",
        "notice": note or "Extractive notes: every bullet is a sentence taken from your document, ranked by concept weight.",
    }


def _notes_llm(title: str, groups: list[list[dict[str, Any]]], concepts: list[dict[str, Any]]) -> dict[str, Any]:
    sections, truncated = [], False
    limit = 14
    if len(groups) > limit:
        step = math.ceil(len(groups) / limit)
        groups = [[c for g in groups[i:i + step] for c in g] for i in range(0, len(groups), step)][:limit]
        truncated = True
    system = ("You write accurate revision notes ONLY from the provided source text. Never add outside facts. "
              'Return JSON: {"heading": str, "bullets": [str], "key_terms": [str]} with 3-7 concise bullets.')
    for g in groups:
        text = "\n\n".join(c["text"] for c in g)[:7000]
        data = llm.chat_json(system, f"Source heading: {g[0].get('heading') or 'n/a'}\n\nSOURCE:\n{text}")
        bullets = [b for b in data.get("bullets", []) if isinstance(b, str) and _grounding(b, text) >= 0.5][:8]
        if not bullets:
            continue
        sections.append({
            "heading": str(data.get("heading") or g[0].get("heading") or f"Part {len(sections) + 1}")[:120],
            "page": g[0].get("page"),
            "bullets": [{"text": b, "chunk": g[0]["idx"], "page": g[0].get("page")} for b in bullets],
            "key_terms": [t for t in data.get("key_terms", []) if isinstance(t, str)][:6],
        })
    if not sections:
        raise llm.LLMError("No grounded notes were produced.")
    return {"title": title, "summary": [], "sections": sections, "glossary": [],
            "key_terms": [c["term"] for c in concepts[:12]], "method": "llm",
            "notice": "AI-written notes. Each bullet was checked for lexical overlap with its source section"
                      + ("; very long documents are condensed into sections." if truncated else ".")}


# ------------------------------------------------------------------------ flashcards
def build_flashcards(chunks: list[dict[str, Any]], concepts: list[dict[str, Any]], limit: int = 30,
                     use_llm: bool = False) -> tuple[list[dict[str, Any]], str, str]:
    """Returns (cards, method, notice)."""
    if use_llm and llm.is_active():
        try:
            cards = _cards_llm(chunks, limit)
            if cards:
                return cards, "llm", "AI-written flashcards, each checked against its source passage."
        except llm.LLMError as exc:
            fallback = f"AI generation failed ({exc}); used extractive cards."
            c, m, n = build_flashcards(chunks, concepts, limit, use_llm=False)
            return c, m, fallback
    sents = _sentences(chunks)
    concepts = quality_terms(concepts, len(chunks))
    cards: list[dict[str, Any]] = []
    used: set[str] = set()
    for s in sents:  # definition-style cards first
        d = definition_term(s["text"])
        if d:
            term = d[0]
            if term.lower() in used:
                continue
            used.add(term.lower())
            cards.append({"front": f"Define: {term}", "back": s["text"], "term": term, "chunk_idx": s["chunk"], "page": s["page"]})
    for c in concepts:  # cloze-style cards for the remaining concepts
        if len(cards) >= limit:
            break
        term = c["term"]
        if term.lower() in used:
            continue
        cand = [s for s in sents if _term_in(s["text"], term)]
        if not cand:
            continue
        s = min(cand, key=lambda x: abs(len(x["text"]) - 130))
        used.add(term.lower())
        blank = _term_in(s["text"], term)
        prompt = s["text"][:blank.start()] + "_____" + s["text"][blank.end():]
        cards.append({"front": f"Fill in the blank:\n{prompt}", "back": f"{term}\n\n{s['text']}", "term": term,
                      "chunk_idx": s["chunk"], "page": s["page"]})
    return cards[:limit], "extractive", "Extractive flashcards built from definitions and key sentences in your document."


def _cards_llm(chunks: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    cards: list[dict[str, Any]] = []
    step = max(1, math.ceil(len(chunks) / 12))
    per = max(2, min(5, math.ceil(limit / min(12, math.ceil(len(chunks) / step)))))
    system = ('Create study flashcards ONLY from the source text; never add outside facts. Return JSON: '
              '{"cards":[{"front": question or prompt, "back": concise answer, "term": key term}]}')
    for i in range(0, len(chunks), step):
        group = chunks[i:i + step]
        text = "\n\n".join(c["text"] for c in group)[:6000]
        data = llm.chat_json(system, f"Create {per} flashcards.\n\nSOURCE:\n{text}")
        for it in data.get("cards", []):
            if not isinstance(it, dict) or not all(isinstance(it.get(k), str) and it[k].strip() for k in ("front", "back")):
                continue
            if _grounding(it["back"], text) < 0.55:
                continue
            cards.append({"front": it["front"].strip(), "back": it["back"].strip(), "term": str(it.get("term") or "")[:80],
                          "chunk_idx": group[0]["idx"], "page": group[0].get("page")})
        if len(cards) >= limit:
            break
    return cards[:limit]


# ---------------------------------------------------------------------------- quizzes
def _distractors(target: str, pool: list[str], difficulty: str, rng: random.Random, n: int = 3) -> list[str]:
    others = [t for t in pool if t.lower() != target.lower()]
    if len(others) <= n:
        return others
    try:
        vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)).fit([target, *others])
        sims = cosine_similarity(vec.transform([target]), vec.transform(others)).ravel()
    except ValueError:
        sims = [0.0] * len(others)
    # same word-count terms look more plausible
    wc = len(target.split())
    scored = sorted(zip(others, sims), key=lambda x: -(x[1] + (0.15 if len(x[0].split()) == wc else 0)))
    if difficulty == "advanced":
        pick = [t for t, _ in scored[: n + 2]]
    elif difficulty == "intermediate":
        pick = [t for t, _ in scored[: max(n + 4, len(scored) // 2)]]
    else:
        pick = [t for t, _ in scored[len(scored) // 3:]] or [t for t, _ in scored]
    rng.shuffle(pick)
    return pick[:n]


def build_quiz(chunks: list[dict[str, Any]], concepts: list[dict[str, Any]], difficulty: str,
               n_questions: int | None = None, use_llm: bool = False, seed: int | None = None,
               focus: list[str] | None = None) -> tuple[list[dict[str, Any]], str, str]:
    """`focus` restricts question targets to the given concept terms (weak-spot drills); distractors still
    come from the whole document so the options stay plausible."""
    if difficulty not in LEVEL_COUNTS:
        raise ValueError("Difficulty must be beginner, intermediate or advanced.")
    n = n_questions or LEVEL_COUNTS[difficulty]
    if use_llm and llm.is_active() and not focus:
        try:
            qs = _quiz_llm(chunks, difficulty, n)
            if len(qs) >= max(3, n // 2):
                return qs, "llm", "AI-written questions, each answer checked against its source passage."
        except llm.LLMError as exc:
            qs, m, _ = build_quiz(chunks, concepts, difficulty, n, use_llm=False, seed=seed)
            return qs, m, f"AI generation failed ({exc}); used extractive questions."
    rng = random.Random(seed)
    focus_set = {f.lower() for f in focus} if focus else None
    all_concepts = concepts
    concepts = quality_terms(concepts, len(chunks))
    terms = [c["term"] for c in concepts]
    targets = [c for c in all_concepts if c["term"].lower() in focus_set] if focus_set else concepts
    sents = _sentences(chunks)
    if len(terms) < 4 or not sents:
        raise ValueError("Not enough distinct concepts in this document to build a quiz. Try a longer document.")
    lo, hi = {"beginner": (60, 170), "intermediate": (80, 240), "advanced": (110, 320)}[difficulty]
    questions: list[dict[str, Any]] = []
    used_sents: set[str] = set()
    # definition questions: "Which term is defined as…?"
    defs = []
    for s in sents:
        d = definition_term(s["text"])
        if d:
            defs.append((s, d[0]))
    def_pool = [t for _, t in defs] + terms
    for s, term in defs:
        if focus_set and term.lower() not in focus_set:
            continue
        if len(questions) >= n // 2:
            break
        opts = [term, *_distractors(term, def_pool, difficulty, rng)]
        if len(set(o.lower() for o in opts)) < 4:
            continue
        rng.shuffle(opts)
        questions.append({"question": f"Which term does the document define as: “{definition_term(s['text'])[1]}”?", "options": opts,
                          "answer": term, "explanation": s["text"], "chunk": s["chunk"], "page": s["page"], "term": term})
        used_sents.add(s["text"])
    for c in targets:  # cloze questions
        if len(questions) >= n:
            break
        term = c["term"]
        cand = [s for s in sents if lo <= len(s["text"]) <= hi and s["text"] not in used_sents and _term_in(s["text"], term)]
        if not cand:
            continue
        s = cand[0] if difficulty != "advanced" else cand[-1]
        mt = _term_in(s["text"], term)
        shown = mt.group(0)
        blank_sentence = s["text"][:mt.start()] + "_____" + s["text"][mt.end():]
        opts = [shown, *_distractors(term, terms, difficulty, rng)]
        if len({o.lower() for o in opts}) < 4:
            continue
        rng.shuffle(opts)
        used_sents.add(s["text"])
        questions.append({"question": f"Complete the statement from the document: {blank_sentence}", "options": opts,
                          "answer": shown, "explanation": s["text"], "chunk": s["chunk"], "page": s["page"], "term": term})
    if not questions:
        raise ValueError("Could not build questions for these concepts from the document text.")
    rng.shuffle(questions)
    return questions[:n], "extractive", "Questions are cloze/definition items built from document sentences; distractors are other concepts from the same document."


def _quiz_llm(chunks: list[dict[str, Any]], difficulty: str, n: int) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    step = max(1, math.ceil(len(chunks) / 10))
    batches = [chunks[i:i + step] for i in range(0, len(chunks), step)][:10]
    per = max(2, math.ceil(n * 1.4 / len(batches)))
    system = (f"Write {difficulty}-level multiple-choice questions ONLY from the source text; never use outside knowledge. "
              'Return JSON: {"questions":[{"question":str,"options":[4 strings],"answer_index":0-3,"explanation":str}]}. '
              "Exactly one option must be correct and distractors must be plausible.")
    for b in batches:
        text = "\n\n".join(c["text"] for c in b)[:6000]
        data = llm.chat_json(system, f"Write {per} questions.\n\nSOURCE:\n{text}")
        for q in data.get("questions", []):
            try:
                opts = [str(o).strip() for o in q["options"]]
                ai = int(q["answer_index"])
                if len(opts) != 4 or len(set(opts)) != 4 or not 0 <= ai < 4:
                    continue
                if _grounding(opts[ai] + " " + q["explanation"], text) < 0.45:
                    continue
                out.append({"question": str(q["question"]).strip(), "options": opts, "answer": opts[ai],
                            "explanation": str(q["explanation"]).strip(), "chunk": b[0]["idx"], "page": b[0].get("page"),
                            "term": ""})
            except (KeyError, TypeError, ValueError):
                continue
    random.shuffle(out)
    return out[:n]


def find_definitions(chunks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out, seen = [], set()
    for s in _sentences(chunks):
        d = definition_term(s["text"])
        if d and d[0].lower() not in seen:
            seen.add(d[0].lower())
            out.append({"term": d[0], "chunk": s["chunk"]})
    return out
