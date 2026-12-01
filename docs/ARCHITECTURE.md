# Architecture

```
Browser (Next.js 15, client components, Tailwind, SVG charts)
   │  fetch JSON / multipart            NEXT_PUBLIC_API_URL
   ▼
FastAPI  (api.py routes · main.py app/CORS/headers)
   ├─ services/ingest.py   extract → clean → chunk → NLP analysis → persist   (runs as a background task)
   ├─ services/indexes.py  cached TF-IDF indexes per document / whole library
   ├─ services/mastery.py  per-concept mastery, readiness, adaptive study plan
   ├─ services/srs.py      SM-2 style scheduler
   ├─ nlp/document_loader  PDF (per page, header/footer removal) · DOCX (headings, lists, tables) · TXT/MD
   ├─ nlp/chunker          heading/page-aware chunks (~900 chars)
   ├─ nlp/engine           spaCy tagger+NER → POS-pattern concept phrases → TF-IDF-style ranking
   ├─ nlp/retrieval        TF-IDF (stemmed unigrams+bigrams) + cosine, sentence-level re-ranking
   ├─ nlp/study            notes · flashcards · MCQs (extractive, optional LLM with grounding check)
   ├─ nlp/tutor            retrieve → answer from passages → cite → abstain if nothing relevant
   └─ nlp/llm              optional OpenAI-compatible client (settings in DB, env fallback)
   ▼
SQLite (backend/data/bookie.db, WAL)  +  backend/data/uploads/<uuid>.<ext>
```

## Processing a document
1. `POST /api/documents` validates extension, size and duplicates (SHA-256), stores the file under a random name, returns immediately with `status: processing`.
2. A background task extracts text, splits into chunks (keeping heading + page), runs spaCy over a bounded sample (600k chars) to find key phrases/entities, merges terms the document explicitly defines ("X is …"), and stores everything.
3. The UI polls the library until the document is `ready` or `failed` (with a human-readable reason).

## Tables
`documents`, `chunks`, `notes`, `flashcards` (SM-2 state), `quizzes`, `quiz_attempts`, `reviews`, `study_sessions`, `tutor_messages`, `settings`.

## API (all under `/api`; interactive docs at `/docs`)
| Area | Endpoints |
|---|---|
| Documents | `POST/GET /documents`, `GET/PATCH/DELETE /documents/{id}`, `/documents/{id}/chunks`, `/file`, `/search`, `GET /search` |
| Notes | `GET/POST /documents/{id}/notes` |
| Flashcards | `GET/POST /documents/{id}/flashcards`, `GET /flashcards/due`, `POST /flashcards/{id}/review`, `DELETE /flashcards/{id}` |
| Quizzes | `POST/GET /documents/{id}/quizzes`, `POST /quizzes/{id}/submit` |
| Tutor | `POST /tutor`, `GET/DELETE /tutor/history` |
| Mastery & exams | `GET /documents/{id}/mastery`, `POST /documents/{id}/drill`, `POST/GET /exams`, `GET/DELETE /exams/{id}` |
| Progress | `POST /sessions`, `GET /progress`, `GET /dashboard` |
| Settings | `GET/PUT /settings`, `POST /settings/test` |
| Utilities | `POST /v1/analyze`, `POST /v1/documents/extract` (kept from the original project) |

## Security measures
Extension allow-list + magic-byte/zip validation, upload size cap, DOCX decompressed-size cap (zip-bomb guard), PDF page cap, random stored file names (no path traversal), `nosniff` + `Content-Disposition` on file downloads, CORS restricted to configured origins, API key never returned (masked hint only), prompt-injection-aware tutor prompt (document text is data), SQL via parameters only.
**Not included:** authentication, rate limiting, encryption at rest.
