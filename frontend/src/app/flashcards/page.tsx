"use client";
import { Layers, Play, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import DocPicker from "@/components/DocPicker";
import NeedDoc from "@/components/NeedDoc";
import { FlashcardPlayer, SessionSummary } from "@/components/study";
import { Badge, ErrorNote, Notice, PageHeader, Segmented, SkeletonRows, Spinner, Toggle, useToast } from "@/components/ui";
import { api, type Card } from "@/lib/api";
import { dueIn } from "@/lib/format";

function Cards() {
  const { selected, refreshDue } = useApp();
  const toast = useToast();
  const id = selected!.id;
  const [cards, setCards] = useState<Card[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [due, setDue] = useState(0);
  const [tab, setTab] = useState<"review" | "browse">("review");
  const [queue, setQueue] = useState<Card[] | null>(null);
  const [done, setDone] = useState<{ reviewed: number; good: number; seconds: number } | null>(null);
  const [gen, setGen] = useState(false); const [useAi, setUseAi] = useState(false); const [aiOn, setAiOn] = useState(false);
  const [notice, setNotice] = useState(""); const [err, setErr] = useState("");

  const load = useCallback(() => api.cards(id).then((r) => { setCards(r.cards); setCounts(r.counts); setDue(r.due); setErr(""); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { setCards(null); setQueue(null); setDone(null); load(); }, [load]);
  useEffect(() => { api.settings().then((s) => setAiOn(s.llm.active)).catch(() => {}); }, []);

  const generate = async () => {
    setGen(true); setErr("");
    try { const r = await api.genCards(id, useAi); setCards(r.cards); setCounts(r.counts); setDue(r.due); setNotice(r.notice); toast(`${r.added} flashcards created`); refreshDue(); } catch (e) { setErr((e as Error).message); } finally { setGen(false); }
  };
  const startReview = async (all = false) => {
    try { const r = await api.dueCards(id, 30, all); if (!r.cards.length) { toast("Nothing due right now — nice work!", "info"); return; } setDone(null); setQueue(r.cards); } catch (e) { toast((e as Error).message, "error"); }
  };
  const finish = (s: { reviewed: number; good: number; seconds: number }) => {
    setQueue(null); setDone(s); load(); refreshDue();
    api.logSession({ doc_id: id, kind: "flashcards", duration_s: s.seconds, items: s.reviewed, correct: s.good }).catch(() => {});
  };

  if (queue) return <div><PageHeader title="Review" subtitle={selected!.title} actions={<button className="btn btn-ghost" onClick={() => { setQueue(null); load(); refreshDue(); }}>End session</button>} /><FlashcardPlayer cards={queue} onDone={finish} onReviewed={refreshDue} /></div>;
  if (done) return <SessionSummary title="Session complete" lines={[{ label: "Reviewed", value: String(done.reviewed) }, { label: "Recalled", value: `${Math.round((done.good / Math.max(1, done.reviewed)) * 100)}%` }, { label: "Time", value: `${Math.max(1, Math.round(done.seconds / 60))} min` }]}
    actions={<><button className="btn btn-primary" onClick={() => setDone(null)}>Back to deck</button><Link href="/quiz" className="btn btn-ghost">Take a quiz</Link></>} />;

  return (
    <div>
      <PageHeader title="Flashcards" subtitle="Spaced repetition schedules each card based on how well you recall it." actions={<DocPicker />} />
      {err && <div className="mb-5"><ErrorNote message={err} /></div>}
      {cards === null ? <SkeletonRows n={3} /> : cards.length === 0 ? (
        <div className="mx-auto max-w-lg py-14 text-center animate-rise">
          <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Layers size={26} /></div>
          <h2 className="text-xl font-semibold">No flashcards yet</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-ink-2">Bookie turns the terms your document defines — and its key sentences — into question-and-answer cards.</p>
          {aiOn && <div className="mx-auto mt-5 max-w-xs text-left"><Toggle checked={useAi} onChange={setUseAi} label="Write with AI" hint="Cards are checked against the source." /></div>}
          <button className="btn btn-primary btn-lg mt-7" onClick={generate} disabled={gen}>{gen ? <><Spinner size={18} />Generating…</> : <><Sparkles size={18} />Generate flashcards</>}</button>
        </div>
      ) : (
        <>
          {notice && <div className="mb-6"><Notice>{notice}</Notice></div>}
          <div className="grid gap-6 border-y border-line py-6 sm:grid-cols-[1fr_auto] sm:items-center">
            <div className="grid grid-cols-4 gap-4">{[["Due now", due], ["New", counts.new ?? 0], ["Learning", counts.learning ?? 0], ["Mastered", counts.mature ?? 0]].map(([l, v]) => <div key={l as string}><div className="eyebrow">{l}</div><div className="mt-1 text-[30px] font-semibold leading-none">{v}</div></div>)}</div>
            <div className="flex gap-2.5"><button className="btn btn-primary btn-lg" onClick={() => startReview(false)} disabled={due === 0}><Play size={17} />Review {due > 0 ? `${Math.min(due, 30)} due` : ""}</button><button className="btn btn-ghost btn-lg" onClick={() => startReview(true)}>Practice all</button></div>
          </div>
          <div className="my-6 flex flex-wrap items-center justify-between gap-3"><Segmented value={tab} onChange={setTab} options={[{ value: "review", label: "Overview" }, { value: "browse", label: `All cards (${cards.length})` }]} />
            <div className="flex items-center gap-4">{aiOn && <Toggle checked={useAi} onChange={setUseAi} label="Use AI" />}<button className="btn btn-ghost btn-sm" onClick={generate} disabled={gen}>{gen ? <Spinner size={14} /> : <Sparkles size={14} />}Regenerate deck</button></div></div>
          {tab === "review" ? (
            <p className="text-[15px] leading-relaxed text-ink-2">Rate each card <b>Again</b>, <b>Hard</b>, <b>Good</b> or <b>Easy</b>. Cards you struggle with return within minutes; cards you know move out to days and weeks. Regenerating replaces this deck and resets its schedule.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">{cards.map((c) => (
              <li key={c.id} className="group flex items-start gap-4 py-4"><div className="min-w-0 flex-1"><div className="whitespace-pre-line text-[15px] font-semibold">{c.front}</div><div className="mt-1 line-clamp-2 whitespace-pre-line text-[14px] text-ink-2">{c.back}</div></div>
                <div className="flex shrink-0 items-center gap-2"><Badge tone={c.state === "mature" ? "ok" : c.state === "learning" ? "brand" : "neutral"}>{c.state}</Badge><span className="hidden text-xs text-ink-3 sm:inline">due {dueIn(c.due_at)}</span>
                  <button className="btn btn-quiet btn-sm !px-2 opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label="Delete card" onClick={async () => { await api.deleteCard(c.id); load(); refreshDue(); }}><Trash2 size={15} /></button></div></li>))}</ul>
          )}
        </>
      )}
    </div>
  );
}
export default function FlashcardsPage() { return <NeedDoc what="flashcards"><Cards /></NeedDoc>; }
