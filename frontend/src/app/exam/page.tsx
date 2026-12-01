"use client";
import { CalendarCheck, Crosshair, Layers, BookOpen, Plus, Trash2, Moon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppContext";
import { AreaChart, Ring } from "@/components/charts";
import NeedDoc from "@/components/NeedDoc";
import { QuizReview, QuizRunner } from "@/components/study";
import { Badge, Empty, ErrorNote, Notice, PageHeader, SkeletonRows, Spinner, useToast } from "@/components/ui";
import { api, type DrillQuiz, type Exam, type ExamDetail, type PlanConcept, type PlanDay, type QuizResult } from "@/lib/api";
import { cx, dayLabel } from "@/lib/format";
import { ORDER, pct, STATUS } from "@/lib/mastery";

const fmtDate = (iso: string, long = false) => new Date(iso + "T00:00:00").toLocaleDateString("en", long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" });
const localISO = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function CreateForm({ onCreated }: { onCreated: (e: Exam) => void }) {
  const { readyDocs, selected } = useApp();
  const toast = useToast();
  const [title, setTitle] = useState(""); const [date, setDate] = useState("");
  const [ids, setIds] = useState<number[]>(selected ? [selected.id] : []);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { onCreated(await api.createExam({ title: title.trim(), exam_date: date, doc_ids: ids })); toast("Exam plan created"); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };
  return (
    <div className="mx-auto grid max-w-4xl gap-12 py-4 lg:grid-cols-[1.1fr_1fr] lg:items-start animate-rise">
      <div>
        <h2 className="text-[34px] font-semibold leading-[1.1] tracking-tight">Know exactly what to study today.</h2>
        <p className="mt-4 max-w-md text-[15.5px] leading-relaxed text-ink-2">A chatbot can explain a topic. It can’t tell you what you’ve forgotten. Bookie tracks what you recall, concept by concept, and plans every day until your exam, then re-plans as you improve.</p>
      </div>
      <div className="space-y-5">
        <label className="block"><span className="mb-1.5 block text-sm font-semibold">Exam name</span><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Machine Learning midterm" maxLength={120} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold">Exam date</span><input className="field" type="date" min={localISO()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <div><span className="mb-2 block text-sm font-semibold">Material to study</span>
          <ul className="max-h-48 space-y-1.5 overflow-auto scroll-thin">{readyDocs.map((d) => (
            <li key={d.id}><label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3.5 py-2.5 text-sm hover:bg-canvas"><input type="checkbox" className="h-4 w-4 accent-[#1F4FE0]" checked={ids.includes(d.id)} onChange={(e) => setIds(e.target.checked ? [...ids, d.id] : ids.filter((x) => x !== d.id))} /><span className="truncate font-medium">{d.title}</span></label></li>))}</ul></div>
        <button className="btn btn-primary btn-lg w-full" disabled={busy || !title.trim() || !date || ids.length === 0} onClick={submit}>{busy ? <Spinner size={18} /> : <><CalendarCheck size={18} />Build my plan</>}</button>
      </div>
    </div>
  );
}

function Concepts({ list }: { list: PlanConcept[] }) {
  return <div className="mt-2.5 flex flex-wrap gap-2">{list.map((c) => (
    <Link key={c.term + c.doc_id} href={`/library/${c.doc_id}?q=${encodeURIComponent(c.term)}`} title="Find it in the document"
      className="flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[13.5px] font-medium shadow-[0_0_0_1px_#E6EAF2] hover:shadow-[0_0_0_1px_#1F4FE0]"><i className="h-2.5 w-2.5 rounded-full" style={{ background: STATUS[c.status].fill }} />{c.term}</Link>))}</div>;
}

function Detail({ examId, onDeleted }: { examId: number; onDeleted: () => void }) {
  const router = useRouter();
  const { setSelectedId, refreshDue } = useApp();
  const toast = useToast();
  const [e, setE] = useState<ExamDetail | null>(null); const [err, setErr] = useState("");
  const [quiz, setQuiz] = useState<DrillQuiz | null>(null); const [result, setResult] = useState<{ r: QuizResult; a: (number | null)[] } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const load = useCallback(() => api.exam(examId).then((r) => { setE(r); setErr(""); }).catch((x) => setErr(x.message)), [examId]);
  useEffect(() => { setE(null); setQuiz(null); setResult(null); load(); }, [load]);

  const drillDocs = (concepts: PlanConcept[]) => { const g = new Map<number, PlanConcept[]>(); concepts.forEach((c) => g.set(c.doc_id, [...(g.get(c.doc_id) ?? []), c])); return [...g.entries()]; };
  const startDrill = async (docId: number, terms: string[]) => { setBusy(docId); try { setQuiz(await api.drill(docId, terms, 8)); setResult(null); } catch (x) { toast((x as Error).message, "error"); } finally { setBusy(null); } };

  if (err) return <ErrorNote message={err} onRetry={load} />;
  if (!e) return <SkeletonRows n={3} h={110} />;
  if (quiz && !result) return <div><PageHeader title="Drill" subtitle={`Focus: ${quiz.focus.join(", ")}`} actions={<button className="btn btn-ghost" onClick={() => setQuiz(null)}>Back to plan</button>} /><QuizRunner quiz={quiz} onResult={(r, a) => setResult({ r, a })} /></div>;
  if (quiz && result) return <div className="mx-auto max-w-2xl animate-rise"><div className="flex flex-col items-center py-6 text-center"><Ring value={result.r.percent} size={130} stroke={11} label={`${result.r.score}/${result.r.total}`} /><h2 className="mt-5 text-2xl font-semibold">Plan updated</h2><p className="mt-1 text-[15px] text-ink-2">Your readiness and tomorrow’s plan now reflect these answers.</p><button className="btn btn-primary mt-6" onClick={() => { setQuiz(null); setResult(null); load(); }}>Back to plan</button></div><QuizReview quiz={quiz} result={result.r} answers={result.a} /></div>;

  const left = e.plan.days_left, today: PlanDay | undefined = e.plan.days[0], later = e.plan.days.slice(1);
  const trend = e.trend.map((t) => ({ label: dayLabel(t.offset_days), value: t.value }));
  return (
    <div className="animate-rise">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><div className="eyebrow">{fmtDate(e.exam_date, true).toUpperCase()}</div><h2 className="text-[30px] font-semibold leading-tight">{e.title}</h2><div className="mt-1 text-sm text-ink-2">{e.documents.map((d) => d.title).join(" · ")}</div></div>
        <button className="btn btn-quiet btn-sm" onClick={async () => { await api.deleteExam(e.id); toast("Exam removed", "info"); onDeleted(); }}><Trash2 size={15} />Remove</button></div>

      <section className="grid items-center gap-8 border-y border-line py-7 sm:grid-cols-[auto_auto_1fr]">
        <div><div className="text-[64px] font-semibold leading-none tracking-tight text-brand">{Math.max(left, 0)}</div><div className="mt-1 text-sm text-ink-2">{left < 0 ? "exam date has passed" : left === 0 ? "days left — it’s today" : left === 1 ? "day to go" : "days to go"}</div></div>
        <div className="flex items-center gap-4"><Ring value={e.readiness} size={104} stroke={10} label="ready" /><div className="text-[13px] leading-relaxed text-ink-2">{e.coverage}% of concepts<br />practised so far</div></div>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-2 sm:justify-self-end">{ORDER.map((s) => <li key={s} className="flex items-center gap-2.5 text-sm"><i className="h-3 w-3 rounded-full" style={{ background: STATUS[s].fill }} /><span className="w-24 text-ink-2">{STATUS[s].label}</span><b className="text-base">{e.counts[s]}</b></li>)}</ul>
      </section>
      {left < 0 && <div className="mt-6"><Notice tone="warn">This exam date has passed. Remove it and create a new exam to get a fresh plan.</Notice></div>}

      {left >= 0 && today && (
        <section className="mt-10"><h3 className="mb-1 text-xl font-semibold">Today · {fmtDate(today.date)}</h3><p className="mb-4 text-sm text-ink-2">{today.title}</p>
          <ul className="space-y-3">{today.tasks.map((t, i) => (
            <li key={i} className="flex flex-wrap items-start gap-4 rounded-2xl bg-brand-soft/60 p-5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-white">{t.kind === "review" ? <Layers size={18} /> : t.kind === "learn" ? <BookOpen size={18} /> : t.kind === "drill" ? <Crosshair size={18} /> : <Moon size={18} />}</span>
              <div className="min-w-0 flex-1"><div className="font-semibold">{t.text}{t.kind === "review" && t.due !== null && t.due !== undefined && <span className="ml-2 font-normal text-ink-2">· {t.due} due</span>}</div>
                {t.concepts && <Concepts list={t.concepts} />}</div>
              {t.kind === "review" && <button className="btn btn-primary btn-sm" onClick={() => { const first = Object.entries(t.due_by_doc ?? {}).sort((a, b) => b[1] - a[1])[0]; setSelectedId(first ? Number(first[0]) : e.documents[0].id); refreshDue(); router.push("/flashcards"); }}>Open flashcards</button>}
              {t.kind === "drill" && t.concepts && <div className="flex flex-col gap-2">{drillDocs(t.concepts).map(([docId, cs]) => <button key={docId} className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => startDrill(docId, cs.map((c) => c.term))}>{busy === docId ? <Spinner size={14} /> : <Crosshair size={14} />}Start drill{e.documents.length > 1 ? ` · ${cs[0].doc_title.slice(0, 18)}` : ""}</button>)}</div>}
            </li>))}</ul></section>)}

      <div className="mt-12 grid gap-12 lg:grid-cols-2">
        <section><h3 className="mb-1 text-xl font-semibold">Readiness over time</h3>{trend.length >= 2 ? <AreaChart data={trend} unit="%" /> : <p className="mt-2 text-[14.5px] text-ink-2">Come back tomorrow and your curve starts here. It moves only when you review cards or answer quiz questions.</p>}</section>
        <section><h3 className="mb-3 text-xl font-semibold">Weakest concepts</h3>
          {e.weakest.length === 0 ? <p className="text-sm text-ink-2">Everything is strong.</p> : <ul className="space-y-3">{e.weakest.slice(0, 6).map((w) => <li key={w.key + w.doc_id}><div className="flex items-center justify-between text-sm"><span className="font-medium capitalize">{w.term}</span><span className="text-ink-3">{pct(w.mastery)}</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#E9EDF5]"><div className="h-full rounded-full" style={{ width: `${Math.max(4, (w.mastery ?? 0) * 100)}%`, background: STATUS[w.status].fill }} /></div></li>)}</ul>}
          <Link href="/map" className="mt-4 inline-block text-sm font-semibold text-brand hover:underline">Open the Knowledge Map</Link></section>
      </div>

      {later.length > 0 && left >= 0 && (
        <section className="mt-12"><h3 className="mb-3 text-xl font-semibold">The days ahead</h3>
          <ul className="divide-y divide-line border-y border-line">{later.map((d) => { const learn = d.tasks.find((t) => t.kind === "learn")?.concepts ?? []; const drill = d.tasks.find((t) => t.kind === "drill")?.concepts ?? [];
            return <li key={d.date} className="grid gap-1 py-3.5 sm:grid-cols-[130px_130px_1fr] sm:gap-4"><span className="text-sm font-semibold">{fmtDate(d.date)}</span><span><Badge tone={d.title === "Exam day" ? "brand" : "neutral"}>{d.title}</Badge></span>
              <span className="text-[14px] text-ink-2">{learn.length ? `Learn: ${learn.map((c) => c.term).join(", ")}` : drill.length ? `Drill: ${drill.slice(0, 5).map((c) => c.term).join(", ")}` : d.tasks[0]?.text}</span></li>; })}</ul>
          <p className="mt-2 text-xs text-ink-3">This plan is recalculated every time you open it, so concepts you master drop out and weak ones move earlier.</p></section>)}
    </div>
  );
}

function ExamMode() {
  const [exams, setExams] = useState<Exam[] | null>(null); const [sel, setSel] = useState<number | null>(null); const [creating, setCreating] = useState(false); const [err, setErr] = useState("");
  const load = useCallback((pick?: number) => api.exams().then((r) => { setExams(r.exams); setSel(pick ?? ((p) => (p && r.exams.some((x) => x.id === p) ? p : r.exams[0]?.id ?? null))(sel)); setErr(""); }).catch((x) => setErr(x.message)), [sel]);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const current = useMemo(() => exams?.find((x) => x.id === sel) ?? null, [exams, sel]);

  return (
    <div>
      <PageHeader title="Exam Mode" subtitle="Your knowledge, measured per concept, and a plan that adapts as you improve."
        actions={exams && exams.length > 0 && !creating ? <>{exams.length > 1 && <select className="field !w-auto" value={sel ?? ""} onChange={(x) => setSel(Number(x.target.value))} aria-label="Choose exam">{exams.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>}<button className="btn btn-ghost" onClick={() => setCreating(true)}><Plus size={16} />New exam</button></> : undefined} />
      {err && <ErrorNote message={err} onRetry={() => load()} />}
      {exams === null ? <SkeletonRows n={3} h={100} /> : creating || exams.length === 0 ? <CreateForm onCreated={(x) => { setCreating(false); load(x.id); }} /> : current ? <Detail key={current.id} examId={current.id} onDeleted={() => { setSel(null); load(); }} /> : <Empty icon={<CalendarCheck size={26} />} title="Pick an exam" />}
      {creating && exams && exams.length > 0 && <div className="mt-6 text-center"><button className={cx("btn btn-quiet")} onClick={() => setCreating(false)}>Cancel</button></div>}
    </div>
  );
}
export default function ExamPage() { return <NeedDoc what="an exam plan"><ExamMode /></NeedDoc>; }
