"use client";
import { Printer, RefreshCw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import DocPicker from "@/components/DocPicker";
import NeedDoc from "@/components/NeedDoc";
import { Badge, ErrorNote, Notice, PageHeader, SkeletonRows, Spinner, Toggle, useToast } from "@/components/ui";
import { api, type Notes } from "@/lib/api";
import { useRouter } from "next/navigation";

function NotesView() {
  const { selected } = useApp();
  const toast = useToast();
  const router = useRouter();
  const [notes, setNotes] = useState<Notes | null>(null);
  const [loading, setLoading] = useState(true);
  const [gen, setGen] = useState(false);
  const [useAi, setUseAi] = useState(false);
  const [aiOn, setAiOn] = useState(false);
  const [err, setErr] = useState("");
  const id = selected!.id;

  useEffect(() => { api.settings().then((s) => setAiOn(s.llm.active)).catch(() => {}); }, []);
  useEffect(() => { setLoading(true); setNotes(null); api.notes(id).then((r) => { setNotes(r.notes); setErr(""); }).catch((e) => setErr(e.message)).finally(() => setLoading(false)); }, [id]);
  const generate = useCallback(async () => {
    setGen(true); setErr("");
    try { const r = await api.genNotes(id, useAi); setNotes(r.notes); toast("Study notes ready"); } catch (e) { setErr((e as Error).message); } finally { setGen(false); }
  }, [id, useAi, toast]);

  return (
    <div>
      <PageHeader title="Study Notes" subtitle="Structured revision notes. Every point links back to a passage in your document." actions={<DocPicker />} />
      {err && <div className="mb-5"><ErrorNote message={err} /></div>}
      {loading ? <SkeletonRows n={3} h={100} /> : !notes ? (
        <div className="mx-auto max-w-lg py-14 text-center animate-rise">
          <div className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Sparkles size={26} /></div>
          <h2 className="text-xl font-semibold">Generate notes for “{selected!.title}”</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-ink-2">Bookie ranks the sentences that carry the document’s key concepts and organises them by section, with a glossary of terms the document defines.</p>
          {aiOn && <div className="mx-auto mt-5 max-w-xs text-left"><Toggle checked={useAi} onChange={setUseAi} label="Write with AI" hint="Rephrased notes, checked against the source." /></div>}
          <button className="btn btn-primary btn-lg mt-7" onClick={generate} disabled={gen}>{gen ? <><Spinner size={18} />Generating…</> : "Generate notes"}</button>
        </div>
      ) : (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_260px]">
          <article className="space-y-10">
            <Notice>{notes.notice}</Notice>
            {notes.summary.length > 0 && (
              <section><h2 className="mb-3 text-xl font-semibold">Summary</h2><div className="rounded-2xl bg-brand-soft/60 p-6"><ul className="space-y-3 text-[15.5px] leading-relaxed">{notes.summary.map((b, i) => <li key={i} className="flex gap-3"><span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /><span>{b.text}{b.page && <span className="ml-1.5 text-xs text-ink-3">p.{b.page}</span>}</span></li>)}</ul></div></section>
            )}
            {notes.sections.map((s, i) => (
              <section key={i} className="scroll-mt-24" id={`sec-${i}`}>
                <div className="mb-3 flex items-baseline gap-3"><h2 className="text-xl font-semibold">{s.heading}</h2>{s.page && <span className="text-xs text-ink-3">page {s.page}</span>}</div>
                <ul className="space-y-3 text-[15.5px] leading-relaxed">{s.bullets.map((b, k) => <li key={k} className="flex gap-3"><span className="mt-[10px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /><span>{b.text}</span></li>)}</ul>
                {s.key_terms.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{s.key_terms.map((t) => <Badge key={t} tone="brand">{t}</Badge>)}</div>}
              </section>))}
            {notes.glossary.length > 0 && (
              <section><h2 className="mb-3 text-xl font-semibold">Glossary</h2><dl className="divide-y divide-line border-y border-line">{notes.glossary.map((g) => <div key={g.term} className="grid gap-1 py-3.5 sm:grid-cols-[200px_1fr] sm:gap-6"><dt className="font-semibold capitalize">{g.term}</dt><dd className="text-[14.5px] leading-relaxed text-ink-2">{g.definition}</dd></div>)}</dl></section>)}
          </article>
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <div className="flex flex-col gap-2"><button className="btn btn-ghost" onClick={generate} disabled={gen}>{gen ? <Spinner size={16} /> : <RefreshCw size={16} />}Regenerate</button><button className="btn btn-ghost" onClick={() => window.print()}><Printer size={16} />Print / save PDF</button><button className="btn btn-primary" onClick={() => router.push("/flashcards")}>Make flashcards</button></div>
            {aiOn && <Toggle checked={useAi} onChange={setUseAi} label="Use AI on regenerate" />}
            <nav><h3 className="eyebrow mb-2">SECTIONS</h3><ul className="space-y-1.5 text-[13.5px]">{notes.sections.map((s, i) => <li key={i}><a href={`#sec-${i}`} className="block truncate text-ink-2 hover:text-brand">{s.heading}</a></li>)}</ul></nav>
          </aside>
        </div>
      )}
    </div>
  );
}
export default function NotesPage() { return <NeedDoc what="study notes"><NotesView /></NeedDoc>; }
