"use client";
import { Flame } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Ring, StackBar, StackedBars, TrendLine } from "@/components/charts";
import { Empty, ErrorNote, PageHeader, SkeletonRows } from "@/components/ui";
import { api, type Progress } from "@/lib/api";
import { dayLabel } from "@/lib/format";
import { BarChart3 } from "lucide-react";

export default function ProgressPage() {
  const [p, setP] = useState<Progress | null>(null); const [err, setErr] = useState("");
  const load = () => api.progress().then(setP).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (err) return <ErrorNote message={err} onRetry={load} />;
  if (!p) return <SkeletonRows n={3} h={130} />;
  const empty = p.totals.reviews + p.totals.quizzes + p.totals.sessions === 0;
  return (
    <div>
      <PageHeader title="Progress" subtitle="Everything here is calculated from your real activity." />
      {empty ? <Empty icon={<BarChart3 size={26} />} title="No activity yet" body="Review flashcards, take a quiz or ask the tutor a question and your progress will show up here." action={<Link href="/study" className="btn btn-primary">Start a study session</Link>} /> : (<>
        <section className="grid grid-cols-2 gap-y-6 border-y border-line py-6 sm:grid-cols-4 sm:divide-x sm:divide-line">
          {[["Current streak", <span key="s" className="inline-flex items-center gap-1.5">{p.streak}<Flame size={22} className={p.streak ? "text-[#E8710A]" : "text-ink-3"} /></span>, `best ${p.best_streak} day${p.best_streak === 1 ? "" : "s"}`], ["Cards reviewed", p.totals.reviews, "all time"], ["Quizzes taken", p.totals.quizzes, p.quiz.average === null ? "" : `${p.quiz.average}% average`], ["Timed study", `${p.totals.minutes} min`, `${p.totals.sessions} sessions`]].map(([l, v, h], i) => (
            <div key={i} className="px-1 sm:px-6 sm:first:pl-0"><div className="eyebrow">{(l as string).toUpperCase()}</div><div className="mt-1.5 text-[30px] font-semibold leading-none">{v}</div><div className="mt-1.5 text-[13px] text-ink-3">{h}</div></div>))}
        </section>
        <div className="mt-10 grid gap-12 lg:grid-cols-2">
          <section><h2 className="mb-4 text-lg font-semibold">Last 30 days</h2><StackedBars a="card reviews" b="quiz questions" data={p.activity.map((x) => ({ label: dayLabel(x.offset_days), a: x.reviews, b: x.quiz_questions }))} /></section>
          <section><h2 className="mb-1 text-lg font-semibold">Quiz scores</h2><TrendLine values={p.quiz.trend.map((t) => t.percent)} height={150} />
            <div className="mt-4 grid grid-cols-3 gap-4">{(["beginner", "intermediate", "advanced"] as const).map((lv) => <div key={lv} className="text-center"><Ring value={p.quiz.by_difficulty[lv].percent} size={76} stroke={7} /><div className="mt-1.5 text-xs capitalize text-ink-2">{lv}</div><div className="text-[11px] text-ink-3">{p.quiz.by_difficulty[lv].attempts} attempts</div></div>)}</div></section>
        </div>
        <section className="mt-12"><h2 className="mb-4 text-lg font-semibold">Mastery by document</h2>
          <ul className="divide-y divide-line border-y border-line">{p.documents.map((d) => (
            <li key={d.id} className="grid items-center gap-3 py-4 sm:grid-cols-[1.4fr_2fr_auto]"><Link href={`/library/${d.id}`} className="truncate font-semibold hover:text-brand">{d.title}</Link>
              <div>{d.cards > 0 ? <><StackBar parts={[{ value: d.mature, className: "bg-ok", label: "mastered" }, { value: d.learning, className: "bg-brand", label: "learning" }, { value: d.new, className: "bg-[#C9D8FF]", label: "new" }]} /><div className="mt-1.5 text-xs text-ink-3">{d.mature} mastered · {d.learning} learning · {d.new} new</div></> : <span className="text-xs text-ink-3">No flashcards yet</span>}</div>
              <div className="w-24 text-right text-sm"><span className="text-xl font-semibold">{d.mastery === null ? "—" : `${d.mastery}%`}</span><div className="text-xs text-ink-3">{d.quiz_percent === null ? "no quiz" : `quiz ${d.quiz_percent}%`}</div></div></li>))}</ul></section>
        {p.weak_concepts.length > 0 && <section className="mt-12"><h2 className="mb-1 text-lg font-semibold">Concepts to revisit</h2><p className="mb-4 text-sm text-ink-2">Terms you missed most in recent quizzes.</p><div className="flex flex-wrap gap-2">{p.weak_concepts.map((w) => <span key={w.term} className="rounded-full bg-bad-soft px-3.5 py-1.5 text-sm font-medium text-bad">{w.term} <span className="opacity-60">×{w.misses}</span></span>)}</div></section>}
      </>)}
    </div>
  );
}
