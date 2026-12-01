"use client";
import { ArrowRight, BookOpen, Brain, Check, Layers } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { useApp } from "@/components/AppContext";
import DocPicker from "@/components/DocPicker";
import NeedDoc from "@/components/NeedDoc";
import { FlashcardPlayer, QuizRunner, SessionSummary } from "@/components/study";
import { Badge, ErrorNote, PageHeader, ProgressBar, Spinner } from "@/components/ui";
import { api, type Card, type Notes, type Quiz, type QuizResult } from "@/lib/api";
import { cx } from "@/lib/format";

type Phase = "idle" | "preparing" | "read" | "recall" | "check" | "done";
const STEPS = [{ k: "read", label: "Read", icon: BookOpen }, { k: "recall", label: "Recall", icon: Layers }, { k: "check", label: "Check", icon: Brain }] as const;

function Study() {
  const { selected, refreshDue } = useApp();
  const id = selected!.id;
  const [phase, setPhase] = useState<Phase>("idle");
  const [notes, setNotes] = useState<Notes | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [sec, setSec] = useState(0);
  const [recall, setRecall] = useState({ reviewed: 0, good: 0 });
  const [res, setRes] = useState<{ r: QuizResult; a: (number | null)[] } | null>(null);
  const [err, setErr] = useState("");
  const t0 = useRef(0);
  const [seconds, setSeconds] = useState(0);

  const begin = async () => {
    setPhase("preparing"); setErr(""); setRes(null); setSec(0);
    try {
      let n = (await api.notes(id)).notes;
      if (!n) n = (await api.genNotes(id, false)).notes;
      let c = (await api.dueCards(id, 8, false)).cards;
      if (!c.length) { const all = await api.cards(id); if (!all.cards.length) await api.genCards(id, false); c = (await api.dueCards(id, 8, true)).cards; }
      const q = await api.genQuiz(id, "intermediate", 5, false).catch(() => null);
      setNotes(n); setCards(c); setQuiz(q); t0.current = Date.now(); setPhase("read");
    } catch (e) { setErr((e as Error).message); setPhase("idle"); }
  };
  const next = (p: Phase) => setPhase(p);
  const finish = (r: { r: QuizResult; a: (number | null)[] } | null) => {
    setRes(r); const secs = Math.round((Date.now() - t0.current) / 1000); setSeconds(secs); setPhase("done");
    api.logSession({ doc_id: id, kind: "study", duration_s: secs, items: recall.reviewed + (r?.r.total ?? 0), correct: recall.good + (r?.r.score ?? 0) }).catch(() => {}); refreshDue();
  };
  const idx = STEPS.findIndex((s) => s.k === phase);

  if (phase === "idle" || phase === "preparing") return (
    <div><PageHeader title="Study Mode" subtitle="One guided session: read, recall, then check yourself." actions={<DocPicker />} />
      {err && <div className="mb-5"><ErrorNote message={err} /></div>}
      <div className="mx-auto max-w-xl py-8 text-center animate-rise">
        <div className="mb-8 flex justify-center gap-6">{STEPS.map((s, i) => <div key={s.k} className="flex items-center gap-6"><div className="text-center"><div className="mx-auto mb-2 grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><s.icon size={24} /></div><div className="text-sm font-semibold">{s.label}</div><div className="text-xs text-ink-3">{["Study notes", "Flashcards", "5-question quiz"][i]}</div></div>{i < 2 && <ArrowRight size={18} className="text-ink-3" />}</div>)}</div>
        <p className="mx-auto mb-7 max-w-md text-[15px] text-ink-2">About 10 minutes with “{selected!.title}”. Your flashcard schedule and quiz results are saved to Progress.</p>
        <button className="btn btn-primary btn-lg" onClick={begin} disabled={phase === "preparing"}>{phase === "preparing" ? <><Spinner size={18} />Preparing your session…</> : "Start session"}</button>
      </div></div>);

  if (phase === "done") return <SessionSummary title="Session complete" lines={[{ label: "Time", value: `${Math.max(1, Math.round(seconds / 60))} min` }, { label: "Cards recalled", value: `${recall.good}/${recall.reviewed}` }, { label: "Quiz", value: res ? `${res.r.score}/${res.r.total}` : "—" }]}
    actions={<><button className="btn btn-primary" onClick={begin}>Study again</button><Link href="/progress" className="btn btn-ghost">See progress</Link></>} />;

  return (
    <div>
      <div className="mx-auto mb-8 flex max-w-2xl items-center justify-center gap-3">{STEPS.map((s, i) => <div key={s.k} className="flex items-center gap-3"><span className={cx("flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold", i === idx ? "bg-brand text-white" : i < idx ? "bg-ok-soft text-ok" : "bg-[#F1F4FA] text-ink-3")}>{i < idx ? <Check size={15} /> : <s.icon size={15} />}{s.label}</span>{i < 2 && <span className="h-px w-8 bg-line-strong" />}</div>)}</div>
      {phase === "read" && notes && (
        <div className="mx-auto max-w-2xl animate-rise">
          <div className="mb-2 flex justify-between text-[13px] text-ink-2"><span>Section {sec + 1} of {notes.sections.length}</span>{notes.sections[sec].page && <span>page {notes.sections[sec].page}</span>}</div>
          <ProgressBar value={((sec + 1) / notes.sections.length) * 100} className="mb-8" />
          <h2 className="text-[26px] font-semibold">{notes.sections[sec].heading}</h2>
          <ul className="mt-5 space-y-4 text-[16.5px] leading-relaxed">{notes.sections[sec].bullets.map((b, i) => <li key={i} className="flex gap-3"><span className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />{b.text}</li>)}</ul>
          {notes.sections[sec].key_terms.length > 0 && <div className="mt-5 flex flex-wrap gap-1.5">{notes.sections[sec].key_terms.map((t) => <Badge key={t} tone="brand">{t}</Badge>)}</div>}
          <div className="mt-10 flex justify-between"><button className="btn btn-ghost" disabled={sec === 0} onClick={() => setSec(sec - 1)}>Back</button>
            {sec < notes.sections.length - 1 ? <button className="btn btn-primary" onClick={() => setSec(sec + 1)}>Next section<ArrowRight size={16} /></button> : <button className="btn btn-primary" onClick={() => next(cards.length ? "recall" : quiz ? "check" : "done")}>Continue to recall<ArrowRight size={16} /></button>}</div>
        </div>)}
      {phase === "recall" && <FlashcardPlayer cards={cards} onReviewed={refreshDue} onDone={(s) => { setRecall({ reviewed: s.reviewed, good: s.good }); if (quiz) next("check"); else finish(null); }} />}
      {phase === "check" && quiz && (res ? null : <QuizRunner quiz={quiz} onResult={(r, a) => finish({ r, a })} />)}
      {phase === "check" && !quiz && <div className="text-center"><p className="mb-4 text-ink-2">This document doesn’t have enough distinct concepts for a quiz.</p><button className="btn btn-primary" onClick={() => finish(null)}>Finish</button></div>}
    </div>
  );
}
export default function StudyPage() { return <NeedDoc what="a guided study session"><Study /></NeedDoc>; }
