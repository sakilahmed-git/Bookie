"use client";
import { Crosshair } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Ring } from "@/components/charts";
import DocPicker from "@/components/DocPicker";
import NeedDoc from "@/components/NeedDoc";
import { QuizReview, QuizRunner } from "@/components/study";
import { Badge, ErrorNote, Notice, PageHeader, SkeletonRows, Spinner, useToast } from "@/components/ui";
import { api, type ConceptM, type DrillQuiz, type MasteryMap, type QuizResult } from "@/lib/api";
import { ORDER, pct, STATUS } from "@/lib/mastery";

const W = 900, H = 540;

/** Small deterministic force layout: repulsion + edge springs + gravity. */
function layout(n: number, edges: { a: number; b: number; weight: number }[]) {
  const p = Array.from({ length: n }, (_, i) => ({ x: W / 2 + Math.cos((i / n) * 6.283) * 260, y: H / 2 + Math.sin((i / n) * 6.283) * 190, vx: 0, vy: 0 }));
  for (let it = 0; it < 320; it++) {
    const t = 1 - it / 320;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let dx = p[i].x - p[j].x, dy = p[i].y - p[j].y; const d2 = dx * dx + dy * dy + 0.5, f = (5200 / d2) * t + 0.02;
      const d = Math.sqrt(d2); dx /= d; dy /= d;
      p[i].vx += dx * f; p[i].vy += dy * f; p[j].vx -= dx * f; p[j].vy -= dy * f;
    }
    for (const e of edges) {
      const a = p[e.a], b = p[e.b]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) + 0.01, f = (d - 120) * 0.012 * (0.5 + e.weight);
      a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
    }
    for (const q of p) { q.vx += (W / 2 - q.x) * 0.006; q.vy += (H / 2 - q.y) * 0.009; q.x += q.vx * 0.85; q.y += q.vy * 0.85; q.vx *= 0.6; q.vy *= 0.6;
      q.x = Math.min(W - 70, Math.max(70, q.x)); q.y = Math.min(H - 44, Math.max(34, q.y)); }
  }
  return p;
}

function MapView() {
  const { selected } = useApp();
  const toast = useToast();
  const id = selected!.id;
  const [m, setM] = useState<MasteryMap | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [quiz, setQuiz] = useState<DrillQuiz | null>(null);
  const [result, setResult] = useState<{ r: QuizResult; a: (number | null)[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.mastery(id).then((r) => { setM(r); setErr(""); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { setM(null); setSel(null); setQuiz(null); setResult(null); load(); }, [load]);
  const pos = useMemo(() => (m ? layout(m.concepts.length, m.edges) : []), [m]);
  const neighbours = useMemo(() => {
    const s = new Map<number, Set<number>>();
    m?.edges.forEach((e) => { (s.get(e.a) ?? s.set(e.a, new Set()).get(e.a)!).add(e.b); (s.get(e.b) ?? s.set(e.b, new Set()).get(e.b)!).add(e.a); });
    return s;
  }, [m]);

  const drill = async (terms: string[]) => {
    setBusy(true);
    try { setQuiz(await api.drill(id, terms, 8)); setResult(null); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  if (quiz && !result) return <div><PageHeader title="Weak-spot drill" subtitle={`Focus: ${quiz.focus.join(", ")}`} actions={<button className="btn btn-ghost" onClick={() => setQuiz(null)}>Back to map</button>} />{quiz.notice && <div className="mx-auto mb-6 max-w-2xl"><Notice>{quiz.notice}</Notice></div>}<QuizRunner quiz={quiz} onResult={(r, a) => { setResult({ r, a }); load(); }} /></div>;
  if (quiz && result) return (
    <div className="mx-auto max-w-2xl animate-rise"><div className="flex flex-col items-center py-6 text-center"><Ring value={result.r.percent} size={130} stroke={11} label={`${result.r.score}/${result.r.total}`} />
      <h2 className="mt-5 text-2xl font-semibold">Your map has been updated</h2><p className="mt-1 text-[15px] text-ink-2">Concepts you answered correctly move toward green; mistakes turn red.</p>
      <button className="btn btn-primary mt-6" onClick={() => { setQuiz(null); setResult(null); }}>See the updated map</button></div>
      <QuizReview quiz={quiz} result={result.r} answers={result.a} /></div>);

  const c: ConceptM | null = m && sel !== null ? m.concepts[sel] : null;
  const weakest = m ? [...m.concepts].filter((x) => x.status !== "strong").sort((a, b) => b.importance * (1 - (b.mastery ?? 0)) - a.importance * (1 - (a.mastery ?? 0))) : [];
  return (
    <div>
      <PageHeader title="Knowledge Map" subtitle="Every key concept in your document, coloured by what you actually remember. Lines connect ideas that appear together." actions={<DocPicker />} />
      {err && <ErrorNote message={err} onRetry={load} />}
      {!m ? <SkeletonRows n={2} h={200} /> : m.concepts.length === 0 ? <p className="text-ink-2">No concepts were found in this document.</p> : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ink-2">
              {ORDER.map((s) => <span key={s} className="flex items-center gap-2"><i className="h-3 w-3 rounded-full" style={{ background: STATUS[s].fill }} />{STATUS[s].label} <b className="text-ink">{m.counts[s]}</b></span>)}
            </div>
            <div className="paper overflow-hidden rounded-2xl">
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Concept map coloured by mastery">
                {m.edges.map((e, i) => { const a = pos[e.a], b = pos[e.b]; const on = hover === e.a || hover === e.b || sel === e.a || sel === e.b;
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={on ? "#1F4FE0" : "#D3DAE8"} strokeWidth={on ? 2 : 1 + e.weight * 2} opacity={on ? 0.9 : 0.8} />; })}
                {m.concepts.map((k, i) => { const r = 9 + k.importance * 15, dim = (hover !== null && hover !== i && !neighbours.get(hover)?.has(i)); const st = STATUS[k.status];
                  return (
                    <g key={k.key + i} transform={`translate(${pos[i].x},${pos[i].y})`} opacity={dim ? 0.35 : 1} className="cursor-pointer" style={{ transition: "opacity .15s" }}
                      onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onClick={() => setSel(sel === i ? null : i)} tabIndex={0} role="button" aria-label={`${k.term}: ${st.label}`}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSel(sel === i ? null : i)}>
                      {sel === i && <circle r={r + 7} fill="none" stroke="#1F4FE0" strokeWidth="2.5" />}
                      <circle r={r} fill={st.fill} stroke={st.stroke} strokeWidth="1.5" />
                      <text y={r + 15} textAnchor="middle" fontSize="13" fontWeight="600" fill="#0B1B3F" stroke="#fff" strokeWidth="4" paintOrder="stroke" style={{ pointerEvents: "none" }}>{k.term.length > 22 ? k.term.slice(0, 21) + "…" : k.term}</text>
                    </g>); })}
              </svg>
            </div>
            <p className="mt-2 text-xs text-ink-3">Bigger circle = more important in the document. Colours come from your flashcard reviews and quiz answers, so they change as you study.</p>
          </div>
          <aside className="lg:sticky lg:top-24 lg:self-start space-y-6">
            <div className="flex items-center gap-4"><Ring value={m.readiness} size={92} stroke={9} /><div><div className="text-sm font-semibold">Mastery of this document</div><div className="text-[13px] text-ink-2">{m.coverage}% of concepts practised</div></div></div>
            {c ? (
              <div className="animate-rise border-t border-line pt-5">
                <div className="flex items-start justify-between gap-2"><h2 className="text-xl font-semibold capitalize leading-tight">{c.term}</h2><Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge></div>
                <p className="mt-1 text-[13.5px] text-ink-2">{STATUS[c.status].hint}</p>
                <dl className="mt-4 divide-y divide-line border-y border-line text-sm">
                  <div className="flex justify-between py-2.5"><dt className="text-ink-2">Mastery</dt><dd className="font-semibold">{pct(c.mastery)}</dd></div>
                  <div className="flex justify-between py-2.5"><dt className="text-ink-2">Flashcards</dt><dd className="font-semibold">{c.cards ? `${c.cards} reviewed` : "none reviewed"}</dd></div>
                  <div className="flex justify-between py-2.5"><dt className="text-ink-2">Quiz answers</dt><dd className="font-semibold">{c.quiz_total ? `${c.quiz_correct}/${c.quiz_total} correct` : "none yet"}</dd></div>
                </dl>
                <div className="mt-4 flex flex-col gap-2"><button className="btn btn-primary" disabled={busy} onClick={() => drill([c.term])}>{busy ? <Spinner size={16} /> : <Crosshair size={16} />}Drill this concept</button>
                  <Link className="btn btn-ghost" href={`/library/${c.doc_id}?q=${encodeURIComponent(c.term)}`}>Find it in the document</Link></div>
              </div>
            ) : (
              <div className="border-t border-line pt-5"><h3 className="eyebrow mb-2">WHERE TO START</h3>
                {weakest.length === 0 ? <p className="text-sm text-ink-2">Every concept is strong. Well done.</p> : (<>
                  <ol className="space-y-2 text-[14px]">{weakest.slice(0, 5).map((w, i) => <li key={w.key} className="flex items-center gap-2.5"><span className="grid h-5 w-5 place-items-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">{i + 1}</span><button className="truncate text-left font-medium hover:text-brand" onClick={() => setSel(m.concepts.indexOf(w))}>{w.term}</button><i className="ml-auto h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STATUS[w.status].fill }} /></li>)}</ol>
                  <button className="btn btn-primary mt-4 w-full" disabled={busy} onClick={() => drill([])}>{busy ? <Spinner size={16} /> : <Crosshair size={16} />}Drill my weakest 5</button></>)}
                <p className="mt-3 text-xs text-ink-3">Click any circle for details.</p></div>)}
          </aside>
        </div>)}
    </div>
  );
}
export default function MapPage() { return <NeedDoc what="a knowledge map"><MapView /></NeedDoc>; }
