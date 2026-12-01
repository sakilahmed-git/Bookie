"use client";
import { Check, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Card, type Quiz, type QuizResult } from "@/lib/api";
import { cx, dueIn } from "@/lib/format";
import { ProgressBar, Spinner, useToast } from "./ui";

const GRADES = [
  { g: 0, label: "Again", key: "1", cls: "text-bad hover:bg-bad-soft border-[#F4CBD5]" },
  { g: 1, label: "Hard", key: "2", cls: "text-warn hover:bg-warn-soft border-[#F3DDB3]" },
  { g: 2, label: "Good", key: "3", cls: "text-brand hover:bg-brand-soft border-brand-mid" },
  { g: 3, label: "Easy", key: "4", cls: "text-ok hover:bg-ok-soft border-[#BFE5D5]" },
];

/** Spaced-repetition review: flip, grade, server reschedules each card (SM-2). */
export function FlashcardPlayer({ cards, onDone, onReviewed }: { cards: Card[]; onDone: (s: { reviewed: number; good: number; seconds: number }) => void; onReviewed?: () => void }) {
  const toast = useToast();
  const [queue, setQueue] = useState(cards);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState({ reviewed: 0, good: 0 });
  const [last, setLast] = useState<string>("");
  const start = useRef(Date.now());
  const card = queue[0];

  const grade = useCallback(async (g: number) => {
    if (!card || busy) return;
    setBusy(true);
    try {
      const upd = await api.review(card.id, g);
      setLast(g === 0 ? "See again in ~10 min" : `Next review in ${dueIn(upd.due_at)}`);
      const next = g === 0 ? [...queue.slice(1), { ...card, ...upd }] : queue.slice(1);
      const s = { reviewed: stats.reviewed + 1, good: stats.good + (g >= 2 ? 1 : 0) };
      setStats(s); setFlipped(false); onReviewed?.();
      if (next.length === 0) onDone({ ...s, seconds: Math.round((Date.now() - start.current) / 1000) });
      else setQueue(next);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  }, [card, busy, queue, stats, onDone, onReviewed, toast]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if (e.code === "Space") { e.preventDefault(); setFlipped((f) => !f); }
      else if (flipped && ["1", "2", "3", "4"].includes(e.key)) grade(Number(e.key) - 1);
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [flipped, grade]);

  if (!card) return null;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between text-[13px] text-ink-2"><span>{stats.reviewed} reviewed · {queue.length} left</span><span>{card.doc_title ?? ""}</span></div>
      <ProgressBar value={(stats.reviewed / Math.max(1, stats.reviewed + queue.length)) * 100} className="mb-6" />
      <div className="flip h-[340px] sm:h-[360px]" onClick={() => setFlipped(!flipped)}>
        <div className={cx("flip-inner h-full w-full", flipped && "is-flipped")}>
          <div className="flip-face paper grid cursor-pointer place-items-center rounded-3xl p-8 text-center">
            <div><div className="eyebrow mb-4">{card.state === "new" ? "NEW CARD" : "QUESTION"}</div><p className="whitespace-pre-line text-[22px] font-medium leading-snug">{card.front}</p></div>
            <div className="absolute bottom-5 text-xs text-ink-3">Click or press Space to reveal</div>
          </div>
          <div className="flip-face flip-back paper grid cursor-pointer place-items-center overflow-auto rounded-3xl bg-gradient-to-b from-white to-[#F6F9FF] p-8 text-center">
            <div><div className="eyebrow mb-4">ANSWER</div><p className="whitespace-pre-line text-[18px] leading-relaxed">{card.back}</p>{card.page && <div className="mt-4 text-xs text-ink-3">Source: page {card.page}</div>}</div>
          </div>
        </div>
      </div>
      <div className="mt-6 h-[74px]">
        {flipped ? (
          <div className="grid grid-cols-4 gap-2.5 animate-rise">{GRADES.map((g) => <button key={g.g} disabled={busy} onClick={() => grade(g.g)} className={cx("rounded-xl border bg-white py-3 text-sm font-semibold transition", g.cls)}>{g.label}<span className="mt-0.5 block text-[11px] font-normal opacity-60">press {g.key}</span></button>)}</div>
        ) : <div className="text-center"><button className="btn btn-primary btn-lg" onClick={() => setFlipped(true)}>Show answer</button>{last && <div className="mt-2 text-xs text-ink-3">{last}</div>}</div>}
      </div>
    </div>
  );
}

export function SessionSummary({ title, lines, actions }: { title: string; lines: { label: string; value: string }[]; actions: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-10 text-center animate-rise">
      <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full bg-ok-soft text-ok"><Check size={32} strokeWidth={2.5} /></div>
      <h2 className="text-2xl font-semibold">{title}</h2>
      <dl className="mx-auto mt-6 grid grid-cols-3 divide-x divide-line border-y border-line py-4">{lines.map((l) => <div key={l.label}><dt className="text-xs text-ink-3">{l.label}</dt><dd className="mt-1 text-xl font-semibold">{l.value}</dd></div>)}</dl>
      <div className="mt-7 flex flex-wrap justify-center gap-2.5">{actions}</div>
    </div>
  );
}

/** One question at a time; scoring happens on the server so the answer key never reaches the browser early. */
export function QuizRunner({ quiz, onResult }: { quiz: Quiz; onResult: (r: QuizResult, answers: (number | null)[]) => void }) {
  const toast = useToast();
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => quiz.questions.map(() => null));
  const [busy, setBusy] = useState(false);
  const start = useRef(Date.now());
  const q = quiz.questions[i];
  const answered = answers.filter((a) => a !== null).length;
  const submit = async () => {
    setBusy(true);
    try { onResult(await api.submitQuiz(quiz.id, answers, Math.round((Date.now() - start.current) / 1000)), answers); }
    catch (e) { toast((e as Error).message, "error"); setBusy(false); }
  };
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-2 flex items-center justify-between text-[13px] text-ink-2"><span className="font-semibold">Question {i + 1} of {quiz.questions.length}</span><span className="capitalize">{quiz.difficulty}</span></div>
      <ProgressBar value={((i + 1) / quiz.questions.length) * 100} className="mb-8" />
      <h2 className="text-[21px] font-semibold leading-snug">{q.question}</h2>
      <div className="mt-6 space-y-2.5" role="radiogroup" aria-label="Answer options">
        {q.options.map((o, oi) => (
          <button key={oi} role="radio" aria-checked={answers[i] === oi} onClick={() => setAnswers((a) => a.map((v, k) => (k === i ? oi : v)))}
            className={cx("flex w-full items-center gap-3.5 rounded-2xl border px-5 py-4 text-left text-[15.5px] transition", answers[i] === oi ? "border-brand bg-brand-soft shadow-ring" : "border-line bg-white hover:border-line-strong hover:bg-canvas")}>
            <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold", answers[i] === oi ? "bg-brand text-white" : "bg-[#F1F4FA] text-ink-2")}>{String.fromCharCode(65 + oi)}</span>{o}
          </button>))}
      </div>
      <div className="mt-8 flex items-center justify-between">
        <button className="btn btn-ghost" disabled={i === 0} onClick={() => setI(i - 1)}>Back</button>
        <div className="flex gap-1.5">{quiz.questions.map((_, k) => <button key={k} aria-label={`Go to question ${k + 1}`} onClick={() => setI(k)} className={cx("h-2 w-2 rounded-full", k === i ? "bg-brand" : answers[k] !== null ? "bg-brand-mid" : "bg-[#DDE3EF]")} />)}</div>
        {i < quiz.questions.length - 1 ? <button className="btn btn-primary" onClick={() => setI(i + 1)}>Next<ChevronRight size={16} /></button>
          : <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? <Spinner size={16} /> : `Submit (${answered}/${quiz.questions.length})`}</button>}
      </div>
      {i === quiz.questions.length - 1 && answered < quiz.questions.length && <p className="mt-3 text-right text-xs text-warn">{quiz.questions.length - answered} unanswered question(s) will count as incorrect.</p>}
    </div>
  );
}

export function QuizReview({ quiz, result, answers }: { quiz: Quiz; result: QuizResult; answers: (number | null)[] }) {
  return (
    <ol className="space-y-6">
      {quiz.questions.map((q, i) => { const r = result.results[i]; return (
        <li key={i} className="border-b border-line pb-6 last:border-0">
          <div className="flex items-start gap-3"><span className={cx("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-white", r.correct ? "bg-ok" : "bg-bad")}>{r.correct ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />}</span><p className="font-semibold leading-snug">{q.question}</p></div>
          <ul className="ml-9 mt-3 space-y-1.5 text-[14.5px]">{q.options.map((o, oi) => <li key={oi} className={cx("rounded-lg px-3 py-1.5", oi === r.correct_index ? "bg-ok-soft font-medium text-ok" : oi === answers[i] ? "bg-bad-soft text-bad line-through decoration-1" : "text-ink-2")}>{o}{oi === answers[i] && oi !== r.correct_index && " (your answer)"}</li>)}{answers[i] === null && <li className="px-3 text-xs text-ink-3">Skipped</li>}</ul>
          <p className="ml-9 mt-3 rounded-xl bg-canvas px-4 py-3 text-[13.5px] leading-relaxed text-ink-2"><span className="font-semibold text-ink">From your document{r.page ? ` (p. ${r.page})` : ""}: </span>{r.explanation}</p>
        </li>); })}
    </ol>
  );
}
