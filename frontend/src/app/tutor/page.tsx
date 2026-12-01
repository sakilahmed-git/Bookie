"use client";
import { ArrowUp, BookMarked, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppContext";
import DocPicker from "@/components/DocPicker";
import NeedDoc from "@/components/NeedDoc";
import { Badge, PageHeader, RichText, Segmented, Spinner, useToast } from "@/components/ui";
import { api, type Evidence, type Level, type TutorMsg } from "@/lib/api";
import { cx } from "@/lib/format";

const CONF: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = { high: { label: "Strong match", tone: "ok" }, medium: { label: "Partial match", tone: "warn" }, low: { label: "Weak match", tone: "bad" }, none: { label: "Not found", tone: "neutral" } };

function Tutor() {
  const { selected } = useApp();
  const toast = useToast();
  const [scope, setScope] = useState<"doc" | "all">("doc");
  const [level, setLevel] = useState<Level>("intermediate");
  const [msgs, setMsgs] = useState<TutorMsg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<{ ev: Evidence[]; ref?: number } | null>(null);
  const [suggest, setSuggest] = useState<string[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const docId = scope === "doc" ? selected!.id : null;

  useEffect(() => {
    setLoading(true); setActive(null);
    api.tutorHistory(docId).then((r) => { setMsgs(r.messages); const last = [...r.messages].reverse().find((m) => m.evidence?.length); if (last?.evidence) setActive({ ev: last.evidence }); }).catch(() => setMsgs([])).finally(() => setLoading(false));
  }, [docId]);
  useEffect(() => { api.doc(selected!.id).then((d) => setSuggest(d.concepts.filter((c) => c.defined).slice(0, 3).map((c) => `What is ${c.term}?`).concat(d.concepts.slice(0, 1).map((c) => `Explain ${c.term}`)).slice(0, 4))).catch(() => setSuggest([])); }, [selected]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, busy]);

  const send = useCallback(async (text?: string) => {
    const q = (text ?? input).trim();
    if (q.length < 3 || busy) return;
    setInput(""); setBusy(true);
    setMsgs((m) => [...m, { role: "user", content: q }]);
    try {
      const r = await api.ask(q, docId, level);
      setMsgs((m) => [...m, { role: "assistant", content: r.answer, evidence: r.evidence, confidence: r.confidence, mode: r.mode, cited: r.cited, warning: r.warning, model: r.model }]);
      if (r.evidence?.length) setActive({ ev: r.evidence });
    } catch (e) { toast((e as Error).message, "error"); setMsgs((m) => m.slice(0, -1)); setInput(q); } finally { setBusy(false); }
  }, [input, busy, docId, level, toast]);

  const clear = async () => { await api.clearTutor(docId); setMsgs([]); setActive(null); toast("Conversation cleared", "info"); };

  return (
    <div>
      <PageHeader title="AI Tutor" subtitle="Answers come only from passages found in your documents, with the sources shown." actions={<>{scope === "doc" && <DocPicker />}</>} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented size="sm" value={scope} onChange={setScope} options={[{ value: "doc", label: "This document" }, { value: "all", label: "Whole library" }]} />
        <Segmented size="sm" value={level} onChange={setLevel} options={[{ value: "beginner", label: "Simple" }, { value: "intermediate", label: "Standard" }, { value: "advanced", label: "Detailed" }]} />
        {msgs.length > 0 && <button className="btn btn-quiet btn-sm ml-auto" onClick={clear}><Trash2 size={14} />Clear</button>}
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-h-[520px] flex-col">
          <div className="flex-1 space-y-6 pb-6">
            {loading ? <div className="skeleton h-24" /> : msgs.length === 0 ? (
              <div className="py-10 animate-rise"><h2 className="text-2xl font-semibold">Ask anything about {scope === "doc" ? <span className="text-brand">{selected!.title}</span> : "your library"}.</h2>
                <p className="mt-2 max-w-lg text-[15px] text-ink-2">If the answer isn’t in your material, Bookie will say so rather than guess.</p>
                <div className="mt-6 flex flex-wrap gap-2">{suggest.map((s) => <button key={s} onClick={() => send(s)} className="rounded-full border border-line px-4 py-2 text-sm font-medium text-ink-2 transition hover:border-brand hover:bg-brand-soft hover:text-brand">{s}</button>)}</div></div>
            ) : msgs.map((m, i) => m.role === "user" ? (
              <div key={i} className="flex justify-end animate-rise"><div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-3 text-[15px] text-white">{m.content}</div></div>
            ) : (
              <div key={i} className="animate-rise"><div className="rounded-2xl rounded-bl-md border border-line bg-white px-5 py-4 text-[15.5px] leading-relaxed shadow-card">
                <RichText text={m.content} onCite={(n) => m.evidence && setActive({ ev: m.evidence, ref: n })} />
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                  {m.confidence && <Badge tone={CONF[m.confidence]?.tone}>{CONF[m.confidence]?.label}</Badge>}
                  <Badge>{m.mode === "llm" ? `AI · ${m.model ?? ""}` : m.mode === "extractive" ? "Passages from your document" : "No answer"}</Badge>
                  {m.evidence && m.evidence.length > 0 && <button className="ml-auto text-[13px] font-semibold text-brand hover:underline" onClick={() => setActive({ ev: m.evidence! })}>View {m.evidence.length} sources</button>}
                </div>
                {m.warning && <p className="mt-2 text-xs text-warn">{m.warning}</p>}
              </div></div>))}
            {busy && <div className="flex items-center gap-2 text-sm text-ink-2"><Spinner size={16} className="text-brand" />Searching your document…</div>}
            <div ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="sticky bottom-4 flex items-end gap-2 rounded-2xl border border-line-strong bg-white p-2 shadow-pop focus-within:border-brand focus-within:shadow-ring">
            <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} rows={1} maxLength={1000} placeholder="Ask a question about your document…" aria-label="Your question"
              className="max-h-32 min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] outline-none" />
            <button type="submit" disabled={busy || input.trim().length < 3} className="btn btn-primary !h-10 !w-10 !rounded-xl !p-0" aria-label="Send"><ArrowUp size={18} /></button>
          </form>
        </div>
        <aside className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:self-start lg:overflow-auto scroll-thin">
          <h3 className="eyebrow mb-3 flex items-center gap-1.5"><BookMarked size={13} />SOURCES</h3>
          {!active ? <p className="text-[13.5px] leading-relaxed text-ink-3">Passages used for an answer appear here, with page numbers and match strength.</p> : (
            <ul className="space-y-3">{active.ev.map((e) => (
              <li key={e.ref} className={cx("rounded-2xl border p-4 transition", active.ref === e.ref ? "border-brand bg-brand-soft/50 shadow-ring" : "border-line")}>
                <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-3"><span className="grid h-5 min-w-5 place-items-center rounded-md bg-brand-soft px-1 font-bold text-brand">{e.ref}</span><span className="truncate font-semibold text-ink-2">{e.doc_title}</span>{e.page && <span>p. {e.page}</span>}<span className="ml-auto">{Math.round(e.score * 100)}%</span></div>
                {e.heading && <div className="mb-1 text-[13px] font-semibold">{e.heading}</div>}
                <p className="line-clamp-6 text-[13.5px] leading-relaxed text-ink-2">{e.text}</p>
                <Link href={`/library/${e.doc_id}?chunk=${e.idx}`} className="mt-2 inline-block text-xs font-semibold text-brand hover:underline">Open in document</Link></li>))}</ul>)}
        </aside>
      </div>
    </div>
  );
}
export default function TutorPage() { return <NeedDoc what="a document-grounded tutor"><Tutor /></NeedDoc>; }
