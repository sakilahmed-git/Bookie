<div align="center">

# bookie<span>.</span>

**Learn from your own documents.** Upload a PDF, DOCX, TXT or Markdown file and get structured study notes, flashcards with spaced repetition, quizzes, and a tutor that answers *only* from what you uploaded — with the source passages shown.

Next.js 15 · React 19 · FastAPI · SQLite · spaCy · scikit-learn

</div>

## Why not just ask ChatGPT?

A chatbot can explain a topic. It cannot tell you **what you personally have forgotten**, and it won't plan your revision. Bookie's core is a measurement loop on your own documents:

1. **Knowledge Map** — every key concept in a document as a node, coloured by *your* mastery (not practised / weak / learning / strong). Mastery comes from your flashcard intervals and lapses plus your quiz answers per concept; wrong answers never raise it.
2. **Exam Mode** — set an exam date and the documents to study. You get a countdown, a readiness score, and a day-by-day plan (learn → drill → final review) that is **recalculated every time you open it**: mastered concepts drop out, weak ones move earlier.
3. **Weak-spot drills** — quizzes built only from the concepts you are weakest at; your answers update the map and tomorrow's plan.
4. Tutor answers stay grounded in your documents with cited passages, and refuse when the answer isn't there.

Readiness is an *estimate of recall inside Bookie* from your own activity. It is not a validated predictor of your exam mark.

## What it does

| Area | What actually happens |
|---|---|
| **Exam Mode** | Exam date + chosen documents → countdown, readiness %, today's tasks, upcoming days, weakest concepts, readiness-over-time chart. |
| **Knowledge Map** | Interactive concept graph coloured by mastery; click a concept to see its evidence and drill it. |
| **Dashboard** | Real stats from your data: documents, cards due, quiz average, streak, 14-day activity chart, recent documents. |
| **My Library** | Upload (drag & drop, multi-file), live processing status, search, filter by type / folder / tag / favourite, rename, delete, reading view with page markers, find-in-document, original-file preview (PDF). |
| **Study Notes** | Sections follow the document's headings; bullets are sentences ranked by concept weight; glossary built from terms the document *defines*. Optional AI rewrite. |
| **Flashcards** | Definition cards ("Define: X") and cloze cards; SM-2 style scheduler (Again / Hard / Good / Easy); keyboard shortcuts; browse & delete cards. |
| **Quiz Studio** | MCQs at 3 difficulty levels (harder = more similar distractors), 5–20 questions, **server-side scoring**, explanations quoting the source with page numbers, history and trend. |
| **AI Tutor** | Retrieves passages first, answers from them, shows sources with page + match strength, says "not found" instead of guessing. Per-document or whole-library scope. History persists. |
| **Study Mode** | One guided session: read notes → recall due flashcards → 5-question quiz; logs time and results. |
| **Progress** | Streaks, 30-day activity, quiz trend & per-difficulty scores, mastery per document, concepts you keep missing. |
| **Settings** | Optional OpenAI-compatible provider (key stored server-side, never sent back to the browser), test button, clear status, system limits. |

**Two honest modes.** *Offline (default)* needs no API key: every note bullet, card and question is built from sentences that really exist in your document, and the tutor returns the best-matching passages verbatim. *AI mode* (optional) lets an LLM rewrite notes/cards/questions and phrase tutor answers; each generated item is checked for overlap with its source and dropped if unsupported. The UI always says which mode produced something.

## Windows PowerShell — setup and run

Prerequisites: **Python 3.12**, **Node.js 20+**, Git. (Python 3.13 may lack some wheels; 3.12 is what was tested.)

```powershell
cd Bookie-main

# one-time setup (creates venv, installs deps, downloads the spaCy model, copies .env files)
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\setup.ps1

# run (opens two windows + the browser)
.\scripts\start.ps1
```

Or manually, in two terminals:

```powershell
# Terminal 1 — API on :8000
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt
python -m spacy download en_core_web_sm
python -m uvicorn main:app --reload --port 8000

# Terminal 2 — web app on :3000
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open **http://localhost:3000**. Try the files in `samples/` first (`python samples/make_samples.py` regenerates them).

### Environment variables

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_API_URL` | `frontend/.env.local` (build time) | `http://localhost:8000` | URL of the API |
| `BOOKIE_CORS_ORIGINS` | backend | `http://localhost:3000,http://127.0.0.1:3000` | Allowed browser origins (comma-separated) |
| `BOOKIE_LLM_API_KEY` | backend (optional) | *(empty = offline mode)* | OpenAI-compatible API key |
| `BOOKIE_LLM_BASE_URL` | backend (optional) | `https://api.openai.com/v1` | Provider endpoint (Groq, OpenRouter, Ollama… also work) |
| `BOOKIE_LLM_MODEL` | backend (optional) | `gpt-4o-mini` | Model name |
| `BOOKIE_DATA_DIR` | backend | `backend/data` | SQLite DB + uploaded files |
| `BOOKIE_MAX_UPLOAD_MB` / `BOOKIE_MAX_CHARS` / `BOOKIE_MAX_PDF_PAGES` | backend | 25 / 1,500,000 / 800 | Limits |

The AI key can also be entered in **Settings** inside the app. **No API key is required to use Bookie.**

## Tests and build

```powershell
cd backend ; .\.venv\Scripts\Activate.ps1 ; pytest -q          # 40 tests
cd ..\frontend ; npm run lint ; npm run build                  # TypeScript + production build
```

See [docs/TESTING.md](docs/TESTING.md) for exactly what was run and what was *not* verified.

## Docs

- [Architecture](docs/ARCHITECTURE.md) — data flow, schema, API
- [NLP, embeddings and datasets](docs/NLP_AND_DATASETS.md) — what is used, what is not, and whether you need a dataset (you don't)
- [Deployment](docs/DEPLOYMENT.md) — Docker, hosting, security notes
- [Testing](docs/TESTING.md)

## Limitations (read before demoing)

- **Single-user, no login.** Put it behind an authenticating reverse proxy before exposing it publicly.
- **No OCR:** scanned/image-only PDFs are rejected with a clear message.
- **Lexical retrieval** (TF-IDF): strong when questions reuse the document's wording, weaker on pure paraphrase/synonyms.
- Offline quizzes/cards are template-based (cloze + definitions) and need documents with clear terminology; very short or narrative documents give fewer items.
- Text longer than 1.5M characters is truncated (flagged in the UI).
- Generated study material is not fact-checked beyond overlap with the source. Verify against the cited passage.
