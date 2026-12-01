"use client";
import { ArrowRight, BookOpen, Flame, Layers, MessageCircleQuestion, Plus, Target } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { AreaChart } from "@/components/charts";
import DocThumb from "@/components/DocThumb";
import { ErrorNote, PageHeader, SkeletonRows } from "@/components/ui";
import { api, type Dashboard } from "@/lib/api";
import { dayLabel, fmtCompact, greeting, timeAgo } from "@/lib/format";

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="px-1 py-1 sm:px-6 sm:first:pl-0">
      <div className="eyebrow">{label}</div>
      <div className="mt-1.5 text-[32px] font-semibold leading-none tracking-tight">{value}</div>
      {hint && <div className="mt-1.5 text-[13px] text-ink-3">{hint}</div>}
    </div>
  );
}

export default function DashboardPage() {
  const { openUpload, loaded, docs, setSelectedId } = useApp();
  const [d, setD] = useState<Dashboard | null>(null);
  const [err, setErr] = useState("");
  const load = () => api.dashboard().then((r) => { setD(r); setErr(""); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [docs.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <ErrorNote message={err} onRetry={load} />;
  if (!d || !loaded) return <div className="space-y-6"><div className="skeleton h-12 w-72" /><SkeletonRows n={2} h={140} /></div>;
  const s = d.stats;

  if (s.documents === 0 && d.recent.length === 0) {
    return (
      <div className="animate-rise">
        <PageHeader title={`${greeting()}.`} subtitle="Let’s turn your first document into something you can actually remember." />
        <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div>
            <h2 className="max-w-lg text-[40px] font-semibold leading-[1.08] tracking-tight">Study from your own material — and nothing else.</h2>
            <p className="mt-4 max-w-lg text-[16px] leading-relaxed text-ink-2">Upload lecture notes, a paper or a chapter. Bookie extracts the key ideas, writes revision notes, makes flashcards and quizzes, and answers questions with passages from your document.</p>
            <div className="mt-7 flex flex-wrap gap-3"><button className="btn btn-primary btn-lg" onClick={openUpload}><Plus size={18} />Add your first document</button></div>
          </div>
          <ol className="space-y-5 border-l border-line pl-7">
            {[["Upload", "PDF, DOCX, TXT or Markdown. Long documents are split and indexed."], ["Generate", "Notes, flashcards and quizzes drawn from the actual text."], ["Ask & review", "Cited answers, spaced repetition and progress you can trust."]].map(([t, b], i) => (
              <li key={t} className="relative"><span className="absolute -left-[39px] top-0 grid h-6 w-6 place-items-center rounded-full bg-brand text-xs font-bold text-white">{i + 1}</span><div className="font-semibold">{t}</div><div className="text-[14px] text-ink-2">{b}</div></li>))}
          </ol>
        </div>
      </div>
    );
  }

  const series = d.activity.map((a) => ({ label: dayLabel(a.offset_days), value: a.reviews + a.quiz_questions + a.tutor }));
  const week = series.slice(-7).reduce((a, x) => a + x.value, 0);
  const top = d.due_documents[0];
  return (
    <div>
      <PageHeader title={`${greeting()}.`} subtitle={s.cards_due > 0 ? `${s.cards_due} flashcard${s.cards_due === 1 ? "" : "s"} ready for review.` : "You’re all caught up on reviews."}
        actions={<><button className="btn btn-ghost" onClick={openUpload}><Plus size={17} />Add document</button><Link href="/study" className="btn btn-primary">Start studying<ArrowRight size={17} /></Link></>} />

      <section className="grid grid-cols-2 gap-y-6 border-y border-line py-6 sm:grid-cols-4 sm:divide-x sm:divide-line animate-rise">
        <Stat label="Documents" value={s.documents} hint={`${fmtCompact(s.words)} words indexed`} />
        <Stat label="Cards due" value={s.cards_due} hint={`${s.cards_total} cards total`} />
        <Stat label="Avg. quiz score" value={s.quiz_average === null ? "—" : `${s.quiz_average}%`} hint={s.quiz_average === null ? "No quizzes yet" : "last 20 quizzes"} />
        <Stat label="Day streak" value={<span className="inline-flex items-center gap-1.5">{s.streak}<Flame size={22} className={s.streak ? "text-[#E8710A]" : "text-ink-3"} /></span>} hint={`${s.minutes_week} min timed study this week`} />
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1.7fr_1fr]">
        <section>
          <div className="mb-3 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Activity</h2><span className="text-[13px] text-ink-3">{week} actions this week</span></div>
          <AreaChart data={series} unit="actions" />
          <p className="mt-2 text-xs text-ink-3">Counts card reviews, quiz questions answered and tutor questions asked.</p>
        </section>
        <section>
          <h2 className="mb-3 text-lg font-semibold">Up next</h2>
          <ul className="divide-y divide-line border-y border-line">
            {top ? <li><Link href="/flashcards" onClick={() => setSelectedId(top.id)} className="group flex items-center gap-3.5 py-3.5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-soft text-brand"><Layers size={18} /></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Review {top.due} card{top.due === 1 ? "" : "s"}</span><span className="block truncate text-[13px] text-ink-3">{top.title}</span></span><ArrowRight size={16} className="text-ink-3 transition group-hover:translate-x-0.5" /></Link></li> : null}
            <li><Link href="/quiz" className="group flex items-center gap-3.5 py-3.5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-soft text-brand"><Target size={18} /></span><span className="flex-1"><span className="block text-sm font-semibold">Take a quiz</span><span className="block text-[13px] text-ink-3">Beginner to advanced</span></span><ArrowRight size={16} className="text-ink-3 transition group-hover:translate-x-0.5" /></Link></li>
            <li><Link href="/tutor" className="group flex items-center gap-3.5 py-3.5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-soft text-brand"><MessageCircleQuestion size={18} /></span><span className="flex-1"><span className="block text-sm font-semibold">Ask the tutor</span><span className="block text-[13px] text-ink-3">Cited answers from your documents</span></span><ArrowRight size={16} className="text-ink-3 transition group-hover:translate-x-0.5" /></Link></li>
            <li><Link href="/notes" className="group flex items-center gap-3.5 py-3.5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-soft text-brand"><BookOpen size={18} /></span><span className="flex-1"><span className="block text-sm font-semibold">Read study notes</span><span className="block text-[13px] text-ink-3">Structured revision summaries</span></span><ArrowRight size={16} className="text-ink-3 transition group-hover:translate-x-0.5" /></Link></li>
          </ul>
        </section>
      </div>

      <section className="mt-12">
        <div className="mb-4 flex items-baseline justify-between"><h2 className="text-lg font-semibold">Recent documents</h2><Link href="/library" className="text-sm font-semibold text-brand hover:underline">View library</Link></div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {d.recent.slice(0, 3).map((doc) => (
            <Link key={doc.id} href={`/library/${doc.id}`} onClick={() => setSelectedId(doc.id)} className="group block">
              <DocThumb doc={doc} className="h-[168px] transition group-hover:-translate-y-0.5 group-hover:shadow-pop" />
              <div className="mt-2.5 flex items-baseline justify-between gap-3 px-0.5"><span className="truncate text-sm font-semibold">{doc.title}</span><span className="shrink-0 text-xs text-ink-3">{timeAgo(doc.last_opened ?? doc.created_at)}</span></div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
