"use client";
import { ArrowLeft, BookOpen, Download, ExternalLink, FileText, Layers, MessageCircleQuestion, Search, Sparkles, Target } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Badge, ErrorNote, Segmented, SkeletonRows, Spinner } from "@/components/ui";
import { api, type Chunk, type DocDetail } from "@/lib/api";
import { cx, fmtBytes, fmtNum } from "@/lib/format";

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return <>{text.split(re).map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>))}</>;
}

function Reader() {
  const { id } = useParams<{ id: string }>();
  const docId = Number(id);
  const sp = useSearchParams();
  const { setSelectedId } = useApp();
  const [doc, setDoc] = useState<DocDetail | null>(null);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [tab, setTab] = useState<"text" | "original">("text");
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [hits, setHits] = useState<number[]>([]);
  const [hitPos, setHitPos] = useState(0);
  const target = sp.get("chunk");
  const scrolled = useRef(false);

  useEffect(() => {
    setSelectedId(docId);
    api.doc(docId).then(setDoc).catch((e) => setErr(e.message));
    api.chunks(docId, 0, 40).then((r) => { setChunks(r.chunks); setTotal(r.total); }).catch((e) => setErr(e.message));
  }, [docId, setSelectedId]);

  const loadMore = useCallback(async (upTo?: number) => {
    setLoadingMore(true);
    try {
      let cur = chunks;
      while (cur.length < total && (upTo === undefined || cur.length <= upTo)) {
        const r = await api.chunks(docId, cur.length, 40);
        cur = [...cur, ...r.chunks];
        setChunks(cur);
        if (upTo === undefined) break;
      }
    } finally { setLoadingMore(false); }
  }, [chunks, total, docId]);

  // deep link from global search
  useEffect(() => {
    if (!target || scrolled.current || !chunks.length) return;
    const idx = Number(target);
    if (idx >= chunks.length && chunks.length < total) { loadMore(idx); return; }
    const el = document.getElementById(`chunk-${idx}`);
    if (el) { scrolled.current = true; el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  }, [target, chunks, total, loadMore]);

  // in-document search
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(() => api.searchDoc(docId, q.trim()).then((r) => { setHits(r.results.map((x) => x.idx)); setHitPos(0); }).catch(() => setHits([])), 250);
    return () => clearTimeout(t);
  }, [q, docId]);
  const jump = async (pos: number) => {
    if (!hits.length) return;
    const p = (pos + hits.length) % hits.length; setHitPos(p);
    if (hits[p] >= chunks.length) await loadMore(hits[p]);
    setTimeout(() => document.getElementById(`chunk-${hits[p]}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  };
  const terms = useMemo(() => q.trim().split(/\s+/).filter((t) => t.length >= 3), [q]);
  const hitSet = useMemo(() => new Set(hits), [hits]);

  if (err) return <div className="space-y-4"><Link href="/library" className="btn btn-quiet btn-sm"><ArrowLeft size={16} />Library</Link><ErrorNote message={err} /></div>;
  if (!doc) return <SkeletonRows n={4} h={110} />;

  let lastHeading = "", lastPage: number | null = null;
  return (
    <div>
      <Link href="/library" className="btn btn-quiet btn-sm mb-4 -ml-2"><ArrowLeft size={16} />My Library</Link>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4 animate-rise">
        <div className="min-w-0"><h1 className="text-[30px] font-semibold leading-tight">{doc.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-ink-2"><Badge tone="brand">{doc.ext.toUpperCase()}</Badge><span>{fmtNum(doc.words)} words</span>{doc.pages && <span>{doc.pages} pages</span>}<span>~{doc.reading_minutes} min read</span><span>{fmtBytes(doc.size_bytes)}</span></div></div>
        <div className="flex flex-wrap gap-2"><Link href="/notes" className="btn btn-ghost btn-sm"><BookOpen size={15} />Notes</Link><Link href="/flashcards" className="btn btn-ghost btn-sm"><Layers size={15} />Flashcards</Link><Link href="/quiz" className="btn btn-ghost btn-sm"><Target size={15} />Quiz</Link><Link href="/tutor" className="btn btn-primary btn-sm"><MessageCircleQuestion size={15} />Ask tutor</Link></div>
      </div>
      {doc.truncated && <div className="mb-5 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">This document is very long, so only the first part was indexed.</div>}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <Segmented value={tab} onChange={setTab} options={[{ value: "text", label: "Reading view" }, { value: "original", label: "Original file" }]} />
            {tab === "text" && (
              <div className="flex items-center gap-2"><div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" /><input className="field !h-9 !w-56 !pl-9 !text-[13px]" placeholder="Find in document" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find in document" /></div>
                {q.trim().length >= 2 && <><span className="text-xs text-ink-3">{hits.length ? `${hitPos + 1}/${hits.length}` : "No match"}</span><button className="btn btn-ghost btn-sm" onClick={() => jump(hitPos - 1)} disabled={!hits.length}>Prev</button><button className="btn btn-ghost btn-sm" onClick={() => jump(hitPos + 1)} disabled={!hits.length}>Next</button></>}</div>
            )}
          </div>
          {tab === "original" ? (
            doc.ext === "pdf" ? <iframe title="Original PDF" src={api.fileUrl(doc.id)} className="h-[78vh] w-full rounded-2xl border border-line" />
              : <div className="paper grid place-items-center rounded-2xl p-12 text-center"><FileText size={30} className="mb-3 text-ink-3" /><p className="mb-4 max-w-sm text-sm text-ink-2">{doc.ext.toUpperCase()} files can’t be previewed in the browser. The reading view shows the extracted text Bookie actually uses.</p><a className="btn btn-ghost" href={api.fileUrl(doc.id, true)}><Download size={16} />Download original</a></div>
          ) : (
            <article className="paper rounded-2xl px-6 py-8 sm:px-12 sm:py-12">
              {chunks.map((c) => {
                const showH = c.heading && c.heading !== lastHeading; lastHeading = c.heading || lastHeading;
                const showP = c.page && c.page !== lastPage; lastPage = c.page ?? lastPage;
                return (
                  <section key={c.idx} id={`chunk-${c.idx}`} className={cx("scroll-mt-24 rounded-lg transition", (hitSet.has(c.idx) || String(c.idx) === target) && "bg-[#F6F9FF] -mx-3 px-3")}>
                    {showP && <div className="my-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-ink-3"><span className="h-px flex-1 bg-line" />Page {c.page}<span className="h-px flex-1 bg-line" /></div>}
                    {showH && <h2 className="mb-3 mt-8 text-[22px] font-semibold first:mt-0">{c.heading}</h2>}
                    <div className="space-y-3 text-[16px] leading-[1.75] text-[#1c2a4a]">
                      {c.text.split("\n").map((l, i) => /^\s*[-•*]\s+/.test(l) ? <div key={i} className="flex gap-3"><span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /><span><Highlight text={l.replace(/^\s*[-•*]\s+/, "")} terms={terms} /></span></div> : <p key={i}><Highlight text={l} terms={terms} /></p>)}
                    </div>
                  </section>
                );
              })}
              {chunks.length < total && <div className="mt-8 flex justify-center"><button className="btn btn-ghost" onClick={() => loadMore()} disabled={loadingMore}>{loadingMore ? <Spinner size={16} /> : `Load more (${total - chunks.length} sections left)`}</button></div>}
            </article>
          )}
        </div>

        <aside className="space-y-8 lg:sticky lg:top-24 lg:self-start">
          <section><h3 className="eyebrow mb-3 flex items-center gap-1.5"><Sparkles size={13} />KEY CONCEPTS</h3>
            <div className="flex flex-wrap gap-2">{doc.concepts.slice(0, 16).map((c) => <button key={c.key} onClick={() => setQ(c.term)} title={`${c.frequency}× in text${c.defined ? " · defined in document" : ""}`} className={cx("rounded-full px-3 py-1 text-[13px] font-medium transition hover:bg-brand hover:text-white", c.defined ? "bg-brand-soft text-brand-deep" : "bg-[#F1F4FA] text-ink-2")}>{c.term}</button>)}</div>
            <p className="mt-2 text-xs text-ink-3">Click a concept to find it in the text. Highlighted ones are explicitly defined in your document.</p></section>
          {doc.headings.length > 0 && <section><h3 className="eyebrow mb-3">OUTLINE</h3><ul className="space-y-1.5 text-[13.5px]">{doc.headings.slice(0, 14).map((h) => <li key={h} className="truncate text-ink-2">{h}</li>)}</ul></section>}
          {doc.entities.length > 0 && <section><h3 className="eyebrow mb-3">NAMED ENTITIES</h3><ul className="space-y-1.5 text-[13.5px]">{doc.entities.slice(0, 8).map((e) => <li key={e.text + e.label} className="flex justify-between gap-2"><span className="truncate">{e.text}</span><span className="shrink-0 text-xs text-ink-3">{e.description ?? e.label}</span></li>)}</ul></section>}
          <section className="text-xs leading-relaxed text-ink-3"><h3 className="eyebrow mb-2">PROCESSING</h3>{doc.chunk_count} passages indexed. {doc.nlp?.trained_model_loaded ? `Concepts found with spaCy (${doc.nlp.model}) and TF-IDF scoring.` : "spaCy model not installed — using TF-IDF only."}<div className="mt-3"><a className="btn btn-ghost btn-sm" href={api.fileUrl(doc.id, true)}><Download size={14} />Original</a> <a className="btn btn-quiet btn-sm" href={api.fileUrl(doc.id)} target="_blank" rel="noreferrer"><ExternalLink size={14} />Open</a></div></section>
        </aside>
      </div>
    </div>
  );
}

export default function Page() { return <Suspense fallback={<SkeletonRows n={4} h={110} />}><Reader /></Suspense>; }
