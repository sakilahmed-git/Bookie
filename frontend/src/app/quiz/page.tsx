"use client";
import { RotateCcw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Ring, TrendLine } from "@/components/charts";
import DocPicker from "@/components/DocPicker";
import NeedDoc from "@/components/NeedDoc";
import { QuizReview, QuizRunner } from "@/components/study";
import { ErrorNote, Notice, PageHeader, Segmented, Spinner, Toggle } from "@/components/ui";
import { api, type Level, type Quiz, type QuizResult } from "@/lib/api";
import { timeAgo } from "@/lib/format";

function Studio() {
  const { selected } = useApp();
  const id = selected!.id;
  const [level, setLevel] = useState<Level>("intermediate");
  const [count, setCount] = useState(10);
  const [useAi, setUseAi] = useState(false); const [aiOn, setAiOn] = useState(false);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [result, setResult] = useState<{ r: QuizResult; a: (number | null)[] } | null>(null);
  const [gen, setGen] = useState(false); const [err, setErr] = useState("");
  const [hist, setHist] = useState<{ id: number; difficulty: Level; score: number; total: number; created_at: number }[]>([]);
  const loadHist = useCallback(() => api.quizHistory(id).then((r) => setHist(r.attempts)).catch(() => {}), [id]);
  useEffect(() => { setQuiz(null); setResult(null); setErr(""); loadHist(); }, [id, loadHist]);
  useEffect(() => { api.settings().then((s) => setAiOn(s.llm.active)).catch(() => {}); }, []);

  const start = async () => {
    setGen(true); setErr(""); setResult(null);
    try { setQuiz(await api.genQuiz(id, level, count, useAi)); } catch (e) { setErr((e as Error).message); } finally { setGen(false); }
  };

  if (quiz && !result) return <div><PageHeader title="Quiz" subtitle={selected!.title} actions={<button className="btn btn-ghost" onClick={() => setQuiz(null)}>Quit</button>} />{quiz.notice && <div className="mx-auto mb-6 max-w-2xl"><Notice>{quiz.notice}</Notice></div>}<QuizRunner quiz={quiz} onResult={(r, a) => { setResult({ r, a }); loadHist(); }} /></div>;
  if (quiz && result) {
    const { r, a } = result;
    return (
      <div className="mx-auto max-w-2xl animate-rise">
        <div className="flex flex-col items-center py-6 text-center"><Ring value={r.percent} size={140} stroke={11} label={`${r.score}/${r.total}`} />
          <h2 className="mt-5 text-2xl font-semibold">{r.percent >= 80 ? "Excellent work" : r.percent >= 50 ? "Good progress" : "Keep practising"}</h2>
          <p className="mt-1 text-[15px] text-ink-2">{r.total - r.score > 0 ? "Review the explanations below — each one quotes your document." : "Perfect score."}</p>
          <div className="mt-6 flex gap-2.5"><button className="btn btn-primary" onClick={start} disabled={gen}>{gen ? <Spinner size={16} /> : <RotateCcw size={16} />}New quiz</button><button className="btn btn-ghost" onClick={() => { setQuiz(null); setResult(null); }}>Change settings</button></div></div>
        <h3 className="mb-4 mt-8 text-lg font-semibold">Review</h3><QuizReview quiz={quiz} result={r} answers={a} />
      </div>
    );
  }
  return (
    <div>
      <PageHeader title="Quiz Studio" subtitle="Multiple-choice questions built from your document, scored and tracked." actions={<DocPicker />} />
      {err && <div className="mb-5"><ErrorNote message={err} /></div>}
      <div className="grid gap-12 lg:grid-cols-[1fr_1fr]">
        <section className="space-y-7">
          <div><div className="eyebrow mb-2.5">DIFFICULTY</div><Segmented value={level} onChange={setLevel} options={[{ value: "beginner", label: "Beginner" }, { value: "intermediate", label: "Intermediate" }, { value: "advanced", label: "Advanced" }]} />
            <p className="mt-2.5 text-[13.5px] text-ink-2">{{ beginner: "Shorter statements with clearly different answer choices.", intermediate: "Mixed statements and definitions with similar-looking options.", advanced: "Longer statements; distractors are the closest-sounding concepts." }[level]}</p></div>
          <div><div className="eyebrow mb-2.5">QUESTIONS</div><div className="flex gap-2">{[5, 10, 15, 20].map((n) => <button key={n} onClick={() => setCount(n)} className={`btn btn-sm ${count === n ? "btn-primary" : "btn-ghost"}`}>{n}</button>)}</div></div>
          {aiOn && <Toggle checked={useAi} onChange={setUseAi} label="Write with AI" hint="Answers are verified against the source text." />}
          <button className="btn btn-primary btn-lg" onClick={start} disabled={gen}>{gen ? <><Spinner size={18} />Building quiz…</> : <><Sparkles size={18} />Start quiz</>}</button>
          <p className="text-xs leading-relaxed text-ink-3">Without AI, questions are cloze and definition items taken from your document. Count may be lower if the document has few distinct concepts.</p>
        </section>
        <section>
          <h2 className="mb-1 text-lg font-semibold">Your results for this document</h2>
          {hist.length === 0 ? <p className="mt-3 text-[15px] text-ink-2">No attempts yet. Your scores will appear here.</p> : (<>
            <TrendLine values={hist.slice(0, 12).reverse().map((h) => Math.round((100 * h.score) / h.total))} />
            <ul className="mt-3 divide-y divide-line border-y border-line">{hist.slice(0, 6).map((h) => <li key={h.id} className="flex items-center justify-between py-3 text-sm"><span className="capitalize text-ink-2">{h.difficulty}</span><span className="font-semibold">{h.score}/{h.total} · {Math.round((100 * h.score) / h.total)}%</span><span className="text-ink-3">{timeAgo(h.created_at)}</span></li>)}</ul></>)}
        </section>
      </div>
    </div>
  );
}
export default function QuizPage() { return <NeedDoc what="quizzes"><Studio /></NeedDoc>; }
