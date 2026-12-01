# NLP, embeddings and datasets

## What each technique is used for
| Technique | Where | Why |
|---|---|---|
| spaCy `en_core_web_sm` (pretrained: tokenizer, POS tagger, NER) | `nlp/engine.py` | Find noun-phrase concepts ("gradient descent") and named entities. The dependency parser is disabled and a rule-based sentencizer used instead — much faster on long documents. |
| TF-IDF-style scoring over **chunks** | `engine.extract_concepts` | Rank candidate phrases: frequent in the document but concentrated in few chunks. (The original project computed TF-IDF over single sentences; chunk-level IDF is a more meaningful signal.) |
| Definition-pattern matching ("X is/are/refers to …") | `nlp/study.py` | Highest-quality source of flashcards, glossary entries and quiz answers. Clause-like "terms" are rejected. |
| TF-IDF + cosine over chunks, light stemming, unigram+bigram | `nlp/retrieval.py` | Retrieve passages for the tutor and search. Sentence-level re-ranking prefers sentences that *lead* with the query term. |
| Char n-gram similarity | `study._distractors` | Pick quiz distractors: far-apart for beginner, near-identical for advanced. |

## Do you need embeddings or a transformer?
**Not by default, and none were added.** The evidence for that, honestly:
- Questions about a user's own notes mostly reuse the document's vocabulary, where TF-IDF works well. In an anecdotal check on the 4-section sample (not a benchmark), 5/5 on-topic questions retrieved the right sentence and an off-topic question was refused.
- Transformers add hundreds of MB (PyTorch) and slow installs on Windows, for a gain you can't see until retrieval fails.
- **Known weakness:** synonyms/paraphrase ("car" vs "automobile"). If, on *your* documents, the tutor often answers "not found" for questions you can see are answered, that's the signal to add embeddings.

The retrieval module is isolated (`ChunkIndex.search`), so a `sentence-transformers` backend (e.g. `all-MiniLM-L6-v2`, ~90 MB) can replace it without touching the rest of the app.

## Do you need a dataset?
**No.** Bookie trains nothing. Everything runs on the user's uploaded documents plus spaCy's *pretrained* model (trained by Explosion on OntoNotes and other corpora — you are only downloading it). There are no training results to report and none are claimed.

A dataset would only matter if you want to **measure** quality or **upgrade** the system:

| Goal | Dataset | Licence (verify on the dataset page before use) |
|---|---|---|
| Measure retrieval + "refuse when unanswerable" | **SQuAD 2.0** dev set | CC BY-SA 4.0 |
| Train a neural question/distractor generator (not implemented) | SciQ (science MCQs with support text) | CC BY-NC 3.0 — non-commercial |
| (same) reading-comprehension MCQs | RACE | Research / non-commercial use |

### Optional: evaluate Bookie on SQuAD 2.0 (real numbers, ~2 minutes)
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
mkdir eval\data -Force | Out-Null
Invoke-WebRequest https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v2.0.json -OutFile eval\data\dev-v2.0.json
python -m eval.eval_retrieval eval\data\dev-v2.0.json --articles 20 --k 3
```
It prints `hit_at_k` (answerable questions whose answer text appears in a top-k chunk) and `abstention_rate` (unanswerable questions for which Bookie returns nothing). SQuAD questions were written while reading the passage, so expect optimistic numbers; use them as a sanity check, and report them as measured, not as a benchmark. **These numbers have not been generated in this delivery** — the SQuAD file could not be downloaded in the build sandbox; the script itself is unit-tested on a small SQuAD-format sample.
