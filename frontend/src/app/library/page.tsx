"use client";
import { Folder, Grid2x2, List, MoreHorizontal, Plus, Search, Star, Tag, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppContext";
import DocThumb from "@/components/DocThumb";
import { Badge, Empty, ErrorNote, Modal, PageHeader, SkeletonRows, Spinner, useToast } from "@/components/ui";
import { api, type Doc } from "@/lib/api";
import { cx, fmtBytes, fmtNum, timeAgo } from "@/lib/format";

export default function LibraryPage() {
  const { openUpload, refresh, docs: ctxDocs, setSelectedId, loaded } = useApp();
  const toast = useToast();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [q, setQ] = useState(""); const [folder, setFolder] = useState<string | null>(null); const [tag, setTag] = useState<string | null>(null);
  const [ext, setExt] = useState(""); const [fav, setFav] = useState(false); const [sort, setSort] = useState("recent");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [busy, setBusy] = useState(true); const [err, setErr] = useState("");
  const [edit, setEdit] = useState<Doc | null>(null);
  const [confirmDel, setConfirmDel] = useState<Doc | null>(null);

  const load = useCallback(() => {
    const p: Record<string, string> = { sort };
    if (q.trim()) p.q = q.trim(); if (folder !== null) p.folder = folder; if (tag) p.tag = tag; if (ext) p.ext = ext; if (fav) p.favorite = "true";
    return api.docs(p).then((r) => { setDocs(r.documents); setFolders(r.folders); setTags(r.tags); setErr(""); }).catch((e) => setErr(e.message)).finally(() => setBusy(false));
  }, [q, folder, tag, ext, fav, sort]);
  useEffect(() => { const t = setTimeout(load, q ? 200 : 0); return () => clearTimeout(t); }, [load, q, ctxDocs]);

  const toggleFav = async (d: Doc) => { await api.patchDoc(d.id, { favorite: !d.favorite }); load(); };
  const del = async (d: Doc) => { try { await api.deleteDoc(d.id); toast(`Deleted “${d.title}”`); setConfirmDel(null); load(); refresh(); } catch (e) { toast((e as Error).message, "error"); } };
  const filtered = q || folder !== null || tag || ext || fav;
  const total = useMemo(() => ctxDocs.length, [ctxDocs]);

  return (
    <div>
      <PageHeader title="My Library" subtitle="Everything you’ve uploaded, searchable and organised." actions={<button className="btn btn-primary" onClick={openUpload}><Plus size={17} />Add document</button>} />
      {err && <ErrorNote message={err} onRetry={load} />}
      {(total > 0 || filtered) && (
        <div className="mb-6 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" /><input className="field !pl-10" placeholder="Filter by title, file name or tag…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter documents" /></div>
            <select className="field !w-auto" value={ext} onChange={(e) => setExt(e.target.value)} aria-label="File type"><option value="">All types</option><option value="pdf">PDF</option><option value="docx">DOCX</option><option value="txt">TXT</option><option value="md">Markdown</option></select>
            <select className="field !w-auto" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="recent">Newest</option><option value="opened">Recently opened</option><option value="title">Title A–Z</option><option value="size">Largest</option></select>
            <button className={cx("btn btn-sm", fav ? "btn-primary" : "btn-ghost")} onClick={() => setFav(!fav)} aria-pressed={fav}><Star size={15} />Favourites</button>
            <div className="inline-flex rounded-xl bg-[#F1F4FA] p-1"><button aria-label="Grid view" onClick={() => setView("grid")} className={cx("rounded-lg p-1.5", view === "grid" && "bg-white shadow-sm")}><Grid2x2 size={16} /></button><button aria-label="List view" onClick={() => setView("list")} className={cx("rounded-lg p-1.5", view === "list" && "bg-white shadow-sm")}><List size={16} /></button></div>
          </div>
          {(folders.length > 0 || tags.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {folders.length > 0 && <><Folder size={15} className="text-ink-3" /><button onClick={() => setFolder(null)} className={cx("rounded-full px-3 py-1 font-medium", folder === null ? "bg-ink text-white" : "bg-[#F1F4FA] text-ink-2 hover:bg-[#E7ECF6]")}>All</button>{folders.map((f) => <button key={f} onClick={() => setFolder(f)} className={cx("rounded-full px-3 py-1 font-medium", folder === f ? "bg-ink text-white" : "bg-[#F1F4FA] text-ink-2 hover:bg-[#E7ECF6]")}>{f}</button>)}</>}
              {tags.length > 0 && <><Tag size={15} className="ml-2 text-ink-3" />{tags.map((t) => <button key={t} onClick={() => setTag(tag === t ? null : t)} className={cx("rounded-full px-3 py-1 font-medium", tag === t ? "bg-brand text-white" : "bg-brand-soft text-brand hover:bg-brand-mid")}>#{t}</button>)}</>}
            </div>
          )}
        </div>
      )}
      {!loaded || busy ? <SkeletonRows n={3} h={110} /> : docs.length === 0 ? (
        filtered ? <Empty icon={<Search size={26} />} title="No documents match" body="Try a different search or clear the filters." action={<button className="btn btn-ghost" onClick={() => { setQ(""); setFolder(null); setTag(null); setExt(""); setFav(false); }}>Clear filters</button>} />
          : <Empty icon={<Plus size={26} />} title="Your library is empty" body="Add a PDF, DOCX, TXT or Markdown file to start building notes, flashcards and quizzes." action={<button className="btn btn-primary btn-lg" onClick={openUpload}><Plus size={18} />Add document</button>} />
      ) : view === "grid" ? (
        <div className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {docs.map((d) => (
            <div key={d.id} className="group relative animate-rise">
              <Link href={d.status === "ready" ? `/library/${d.id}` : "#"} onClick={() => d.status === "ready" && setSelectedId(d.id)} className="block"><DocThumb doc={d} className="h-[184px] transition group-hover:-translate-y-0.5 group-hover:shadow-pop" /></Link>
              <div className="absolute right-3 top-3 flex gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100"><button onClick={() => toggleFav(d)} aria-label="Toggle favourite" className="grid h-8 w-8 place-items-center rounded-lg bg-white/95 shadow"><Star size={15} className={d.favorite ? "fill-[#F5B301] text-[#F5B301]" : "text-ink-2"} /></button><button onClick={() => setEdit(d)} aria-label="Edit details" className="grid h-8 w-8 place-items-center rounded-lg bg-white/95 shadow"><MoreHorizontal size={16} /></button></div>
              {d.favorite && <Star size={14} className="absolute left-3 top-3 fill-[#F5B301] text-[#F5B301] group-hover:hidden" />}
              <div className="mt-3 px-0.5"><div className="flex items-center gap-2"><span className="truncate text-[15px] font-semibold">{d.title}</span>{d.status === "processing" && <Spinner size={14} className="text-brand" />}{d.status === "failed" && <Badge tone="bad">Failed</Badge>}</div>
                <div className="mt-0.5 text-[13px] text-ink-3">{d.status === "failed" ? d.error : `${fmtNum(d.words)} words${d.pages ? ` · ${d.pages} pages` : ""} · ${timeAgo(d.created_at)}`}</div>
                {(d.folder || d.tags.length > 0) && <div className="mt-2 flex flex-wrap gap-1.5">{d.folder && <Badge><Folder size={11} />{d.folder}</Badge>}{d.tags.slice(0, 3).map((t) => <Badge key={t} tone="brand">#{t}</Badge>)}</div>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {docs.map((d) => (
            <li key={d.id} className="group flex items-center gap-4 py-3.5">
              <button onClick={() => toggleFav(d)} aria-label="Toggle favourite"><Star size={16} className={d.favorite ? "fill-[#F5B301] text-[#F5B301]" : "text-ink-3"} /></button>
              <Link href={d.status === "ready" ? `/library/${d.id}` : "#"} onClick={() => d.status === "ready" && setSelectedId(d.id)} className="min-w-0 flex-1"><div className="truncate text-[15px] font-semibold">{d.title}</div><div className="truncate text-[13px] text-ink-3">{d.status === "failed" ? d.error : d.top_concepts.slice(0, 4).join(" · ") || d.filename}</div></Link>
              <Badge>{d.ext.toUpperCase()}</Badge><span className="hidden w-24 text-right text-[13px] text-ink-3 sm:block">{fmtBytes(d.size_bytes)}</span><span className="hidden w-24 text-right text-[13px] text-ink-3 md:block">{timeAgo(d.created_at)}</span>
              <button className="btn btn-quiet btn-sm !px-2" onClick={() => setEdit(d)} aria-label="Edit details"><MoreHorizontal size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <EditDialog doc={edit} onClose={() => setEdit(null)} onSaved={() => { load(); refresh(); }} onDelete={(d) => { setEdit(null); setConfirmDel(d); }} />
      <Modal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete document?">
        <p className="text-[15px] text-ink-2">“{confirmDel?.title}” and its notes, flashcards, quizzes and tutor history will be permanently removed.</p>
        <div className="mt-5 flex justify-end gap-2"><button className="btn btn-ghost" onClick={() => setConfirmDel(null)}>Cancel</button><button className="btn btn-danger" onClick={() => confirmDel && del(confirmDel)}><Trash2 size={16} />Delete</button></div>
      </Modal>
    </div>
  );
}

function EditDialog({ doc, onClose, onSaved, onDelete }: { doc: Doc | null; onClose: () => void; onSaved: () => void; onDelete: (d: Doc) => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(""); const [folder, setFolder] = useState(""); const [tags, setTags] = useState(""); const [saving, setSaving] = useState(false);
  useEffect(() => { if (doc) { setTitle(doc.title); setFolder(doc.folder); setTags(doc.tags.join(", ")); } }, [doc]);
  if (!doc) return null;
  const save = async () => {
    setSaving(true);
    try { await api.patchDoc(doc.id, { title, folder, tags: tags.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean) }); toast("Saved"); onSaved(); onClose(); }
    catch (e) { toast((e as Error).message, "error"); } finally { setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Document details">
      <div className="space-y-4">
        <label className="block"><span className="mb-1.5 block text-sm font-semibold">Title</span><input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold">Folder</span><input className="field" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="e.g. Semester 3" maxLength={60} /></label>
        <label className="block"><span className="mb-1.5 block text-sm font-semibold">Tags</span><input className="field" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="comma, separated" /></label>
      </div>
      <div className="mt-6 flex items-center justify-between"><button className="btn btn-danger btn-sm" onClick={() => onDelete(doc)}><Trash2 size={15} />Delete</button>
        <div className="flex gap-2"><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={saving || !title.trim()} onClick={save}>{saving ? <Spinner size={16} /> : "Save"}</button></div></div>
    </Modal>
  );
}
