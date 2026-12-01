# Testing — what was run, and what was not

## Automated (run in the build environment: Ubuntu, Python 3.12, Node 22)
| Check | Result |
|---|---|
| `pytest -q` (backend) | **40 passed** |
| `npm run lint` (`tsc --noEmit`) | clean |
| `npm run build` (Next.js 15 production build) | success, 11 routes |
| Clean-room: unzip → `npm ci` → typecheck → build → `pytest` | passed (verified from the final ZIP) |

### What the backend tests cover
- **Documents:** PDF (4 pages, page numbers preserved), DOCX (headings preserved), MD; duplicate detection; bad/fake/empty/oversize/unsupported files; organise (rename/tag/folder/favourite), library search, delete (also removes the stored file); original-file download headers; a 60-section long document is chunked and searchable.
- **Study generation:** notes bullets are verbatim document sentences; flashcards + SM-2 intervals (1 d → 3 d, "Again" resets and counts a lapse); quizzes have 4 unique options, hidden answer key, server-side scoring, wrong-size answer lists rejected.
- **Tutor:** grounded answer for an in-document question; "not found" with no evidence for an off-topic question; a one-keyword question is *not* blended with the previous question (regression test for a bug found during testing); pronoun follow-ups still resolve.
- **Exam Mode / Knowledge Map:** fresh documents have zero readiness; mastery rises with real card reviews and falls after lapses or wrong quiz answers; **wrong answers never increase readiness** (regression test for a bug found during testing); drills only target requested concepts; plan has Final-review and Exam-day entries, schedules each non-strong concept once, and is validated for bad/past dates and unknown documents; noise words are filtered out of the concept list.
- **Progress/Settings:** dashboard and progress computed from real activity; API key never returned; invalid base URL rejected; provider failure falls back to offline mode with a visible warning.
- **AI paths with a fake provider** (`test_llm_paths.py`): notes / cards / quiz / tutor parsing, citation extraction, `INSUFFICIENT_EVIDENCE` refusal, and removal of fabricated items by the grounding check (a fabricated "quantum computers will replace…" bullet and an invented "Hinton 1986" card are dropped).

### Manual live run (production servers, HTTP)
Both servers started; all 9 pages returned 200; CORS allowed `http://localhost:3000` and sent no CORS header for another origin; upload → process → notes → cards → review → quiz → submit → tutor → progress all worked. A 2.0M-character document was truncated at the 1.5M limit, ingested in ~8 s; notes, cards and tutor each answered in under 1 s.

## NOT verified (be upfront in a demo)
- **No real browser test.** A headless browser could not be installed in the build sandbox, so the UI was verified by type-check, production build, server-side page rendering and API behaviour — **not by clicking through it or visually inspecting it**. Expect to spot some visual polish issues on first run; please run through every page once before demoing.
- **No real LLM provider** was called (no key available); only a fake OpenAI-compatible responder. Real-model output quality, latency and JSON compliance are untested.
- **Not run on Windows.** The PowerShell scripts are straightforward but untested; the manual commands in the README are the fallback.
- **Docker images were not built** in the sandbox (no Docker).
- **SQuAD evaluation not run** (dataset not downloadable here) — no retrieval benchmark numbers exist.
- **No OCR**, no load/concurrency testing, no accessibility audit beyond semantic markup, labels and keyboard support in the flashcard player.
