export const API = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...init, headers: init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json", ...init?.headers } : init?.headers });
  } catch {
    throw new ApiError("Can't reach the Bookie server. Is the backend running?", 0);
  }
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
      else if (Array.isArray(body.detail)) detail = body.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join("; ") || detail;
    } catch { /* keep default */ }
    throw new ApiError(detail, res.status);
  }
  return res.json() as Promise<T>;
}

const j = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
export const tz = () => -new Date().getTimezoneOffset();

// ---------- types
export type Doc = {
  id: number; title: string; filename: string; ext: string; size_bytes: number; pages: number | null; words: number;
  chunk_count: number; status: "processing" | "ready" | "failed"; error: string | null; folder: string; tags: string[];
  favorite: boolean; truncated: boolean; created_at: number; updated_at: number; last_opened: number | null;
  reading_minutes: number | null; top_concepts: string[]; preview?: string | null;
};
export type Concept = { term: string; key: string; score: number; frequency: number; defined?: boolean };
export type Entity = { text: string; label: string; count: number; description: string | null };
export type DocDetail = Doc & { concepts: Concept[]; entities: Entity[]; headings: string[]; nlp?: { model: string; trained_model_loaded: boolean; chunks_analysed: number; chunks_total: number } };
export type Chunk = { idx: number; page: number | null; heading: string; text: string };
export type Bullet = { text: string; chunk: number; page: number | null };
export type Notes = {
  title: string; method: "extractive" | "llm"; notice: string; key_terms: string[];
  summary: Bullet[]; glossary: { term: string; definition: string; chunk: number; page: number | null }[];
  sections: { heading: string; page: number | null; bullets: Bullet[]; key_terms: string[] }[];
};
export type Card = { id: number; doc_id: number; front: string; back: string; term: string | null; page: number | null; method: string; reps: number; lapses: number; interval_days: number; due_at: number; state: "new" | "learning" | "mature"; doc_title?: string };
export type Quiz = { id: number; doc_id: number; difficulty: Level; method: string; notice?: string; questions: { id: number; question: string; options: string[]; page: number | null }[] };
export type QuizResult = { score: number; total: number; percent: number; results: { id: number; chosen: number | null; correct_index: number; correct: boolean; explanation: string; page: number | null; term: string }[] };
export type Level = "beginner" | "intermediate" | "advanced";
export type Evidence = { ref: number; doc_id: number; doc_title: string; idx: number; page: number | null; heading: string; text: string; best_sentence: string; score: number };
export type TutorMsg = { role: "user" | "assistant"; content: string; evidence?: Evidence[]; confidence?: string; mode?: string; cited?: number[]; warning?: string | null; model?: string | null };
export type LlmStatus = { configured: boolean; enabled: boolean; active: boolean; mode: "llm" | "extractive"; base_url: string; model: string; key_hint: string; key_source: string };
export type Activity = { offset_days: number; reviews: number; quiz_questions: number; minutes: number; tutor: number; sessions: number };
export type Progress = {
  activity: Activity[]; streak: number; best_streak: number;
  totals: { reviews: number; quizzes: number; sessions: number; minutes: number };
  quiz: { average: number | null; by_difficulty: Record<Level, { attempts: number; percent: number | null }>; trend: { percent: number; created_at: number; title: string | null }[] };
  weak_concepts: { term: string; misses: number }[];
  documents: { id: number; title: string; cards: number; mature: number; learning: number; new: number; quiz_percent: number | null; quiz_attempts: number; mastery: number | null }[];
};
export type Dashboard = {
  stats: { documents: number; words: number; cards_total: number; cards_due: number; quiz_average: number | null; streak: number; minutes_week: number };
  activity: Activity[]; recent: Doc[]; due_documents: { id: number; title: string; due: number }[]; llm: LlmStatus;
};
export type SettingsResp = { llm: LlmStatus; limits: { max_upload_mb: number; max_chars: number; max_pdf_pages: number; formats: string[] }; nlp: { model: string; trained_model_loaded: boolean } };

export type ConceptStatus = "unseen" | "weak" | "learning" | "strong";
export type ConceptM = { term: string; key: string; doc_id: number; doc_title: string; importance: number; defined: boolean; mastery: number | null; status: ConceptStatus; cards: number; card_score: number | null; quiz_correct: number; quiz_total: number; chunks: number[] };
export type MasteryMap = { doc_id: number; title: string; concepts: ConceptM[]; edges: { a: number; b: number; weight: number }[]; readiness: number; coverage: number; counts: Record<ConceptStatus, number> };
export type PlanConcept = { term: string; doc_id: number; doc_title: string; status: ConceptStatus; mastery: number | null };
export type PlanTask = { kind: "review" | "learn" | "drill" | "light"; text: string; due?: number | null; due_by_doc?: Record<string, number>; concepts?: PlanConcept[] };
export type PlanDay = { offset: number; date: string; title: string; tasks: PlanTask[] };
export type Exam = { id: number; title: string; exam_date: string; doc_ids: number[]; created_at: number; days_left?: number };
export type ExamDetail = Exam & {
  readiness: number; coverage: number; counts: Record<ConceptStatus, number>; concept_total: number;
  documents: { id: number; title: string; readiness: number; coverage: number }[];
  plan: { days_left: number; days: PlanDay[] }; trend: { offset_days: number; value: number }[]; weakest: ConceptM[];
};
export type DrillQuiz = Quiz & { focus: string[] };

// ---------- endpoints
export const api = {
  health: () => request<{ status: string; nlp: { trained_model_loaded: boolean }; ai: string }>("/health"),
  dashboard: () => request<Dashboard>(`/api/dashboard?tz_offset=${tz()}`),
  progress: () => request<Progress>(`/api/progress?tz_offset=${tz()}&days=30`),
  docs: (p: Record<string, string> = {}) => request<{ documents: Doc[]; folders: string[]; tags: string[]; total: number }>(`/api/documents?${new URLSearchParams(p)}`),
  doc: (id: number) => request<DocDetail>(`/api/documents/${id}`),
  upload: (file: File) => { const f = new FormData(); f.append("file", file); return request<Doc & { duplicate: boolean }>("/api/documents", { method: "POST", body: f }); },
  patchDoc: (id: number, body: Partial<Pick<Doc, "title" | "folder" | "tags" | "favorite">>) => request<Doc>(`/api/documents/${id}`, j("PATCH", body)),
  deleteDoc: (id: number) => request<{ deleted: boolean }>(`/api/documents/${id}`, j("DELETE")),
  chunks: (id: number, offset = 0, limit = 40) => request<{ chunks: Chunk[]; total: number }>(`/api/documents/${id}/chunks?offset=${offset}&limit=${limit}`),
  searchDoc: (id: number, q: string) => request<{ results: (Chunk & { score: number; best_sentence: string })[] }>(`/api/documents/${id}/search?q=${encodeURIComponent(q)}`),
  searchAll: (q: string) => request<{ results: (Chunk & { doc_id: number; doc_title: string; best_sentence: string; score: number })[] }>(`/api/search?q=${encodeURIComponent(q)}`),
  fileUrl: (id: number, download = false) => `${API}/api/documents/${id}/file${download ? "?download=true" : ""}`,
  notes: (id: number) => request<{ notes: Notes | null }>(`/api/documents/${id}/notes`),
  genNotes: (id: number, use_ai: boolean) => request<{ notes: Notes }>(`/api/documents/${id}/notes`, j("POST", { use_ai })),
  cards: (id: number) => request<{ cards: Card[]; due: number; counts: Record<string, number> }>(`/api/documents/${id}/flashcards`),
  genCards: (id: number, use_ai: boolean, limit = 30) => request<{ added: number; method: string; notice: string; cards: Card[]; due: number; counts: Record<string, number> }>(`/api/documents/${id}/flashcards`, j("POST", { use_ai, limit, replace: true })),
  dueCards: (docId: number | null, limit = 20, all = false) => request<{ cards: Card[]; due_total: number }>(`/api/flashcards/due?limit=${limit}${docId ? `&doc_id=${docId}` : ""}${all ? "&include_all=true" : ""}`),
  review: (id: number, grade: number) => request<Card>(`/api/flashcards/${id}/review`, j("POST", { grade })),
  deleteCard: (id: number) => request<{ deleted: boolean }>(`/api/flashcards/${id}`, j("DELETE")),
  genQuiz: (id: number, difficulty: Level, count: number, use_ai: boolean) => request<Quiz>(`/api/documents/${id}/quizzes`, j("POST", { difficulty, count, use_ai })),
  quizHistory: (id: number) => request<{ attempts: { id: number; difficulty: Level; score: number; total: number; created_at: number }[] }>(`/api/documents/${id}/quizzes`),
  submitQuiz: (id: number, answers: (number | null)[], duration_s: number) => request<QuizResult>(`/api/quizzes/${id}/submit`, j("POST", { answers, duration_s })),
  ask: (question: string, doc_id: number | null, level: Level) => request<TutorMsg & { answer: string }>("/api/tutor", j("POST", { question, doc_id, level })),
  tutorHistory: (doc_id: number | null) => request<{ messages: TutorMsg[] }>(`/api/tutor/history${doc_id ? `?doc_id=${doc_id}` : ""}`),
  clearTutor: (doc_id: number | null) => request<{ cleared: boolean }>(`/api/tutor/history${doc_id ? `?doc_id=${doc_id}` : ""}`, j("DELETE")),
  logSession: (body: { doc_id: number | null; kind: string; duration_s: number; items: number; correct: number }) => request<{ logged: boolean }>("/api/sessions", j("POST", body)),
  settings: () => request<SettingsResp>("/api/settings"),
  saveSettings: (body: { base_url?: string; model?: string; api_key?: string; enabled?: boolean; clear_key?: boolean }) => request<SettingsResp>("/api/settings", j("PUT", body)),
  mastery: (id: number) => request<MasteryMap>(`/api/documents/${id}/mastery`),
  drill: (id: number, terms: string[], count = 8) => request<DrillQuiz>(`/api/documents/${id}/drill`, j("POST", { terms, count })),
  exams: () => request<{ exams: Exam[] }>(`/api/exams?tz_offset=${tz()}`),
  createExam: (body: { title: string; exam_date: string; doc_ids: number[] }) => request<Exam>(`/api/exams?tz_offset=${tz()}`, j("POST", body)),
  exam: (id: number) => request<ExamDetail>(`/api/exams/${id}?tz_offset=${tz()}`),
  deleteExam: (id: number) => request<{ deleted: boolean }>(`/api/exams/${id}`, j("DELETE")),
  testLlm: () => request<{ ok: boolean; reply: string }>("/api/settings/test", j("POST")),
};
