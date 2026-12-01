"use client";
import { CheckCircle2, FileText, UploadCloud, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { cx, fmtBytes } from "@/lib/format";
import { useApp } from "./AppContext";
import { Modal, Spinner, useToast } from "./ui";

type Item = { key: string; name: string; size: number; state: "uploading" | "processing" | "ready" | "failed"; error?: string; id?: number; dup?: boolean };
const ACCEPT = ".pdf,.docx,.txt,.md";
const MAX_MB = 25;

export default function UploadDialog() {
  const { uploadOpen, closeUpload, refresh, docs, setSelectedId, refreshDue } = useApp();
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // reflect processing results coming from the polled document list
  useEffect(() => {
    setItems((cur) => cur.map((it) => {
      if (!it.id || it.state !== "processing") return it;
      const d = docs.find((x) => x.id === it.id);
      if (!d) return it;
      if (d.status === "ready") return { ...it, state: "ready" };
      if (d.status === "failed") return { ...it, state: "failed", error: d.error ?? "Could not process this file." };
      return it;
    }));
  }, [docs]);

  const add = useCallback(async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      const key = `${file.name}-${file.size}-${Math.random()}`;
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!["pdf", "docx", "txt", "md"].includes(ext)) { setItems((s) => [...s, { key, name: file.name, size: file.size, state: "failed", error: "Unsupported type. Use PDF, DOCX, TXT or MD." }]); continue; }
      if (file.size > MAX_MB * 1048576) { setItems((s) => [...s, { key, name: file.name, size: file.size, state: "failed", error: `Larger than ${MAX_MB} MB.` }]); continue; }
      setItems((s) => [...s, { key, name: file.name, size: file.size, state: "uploading" }]);
      try {
        const doc = await api.upload(file);
        setItems((s) => s.map((i) => i.key === key ? { ...i, id: doc.id, dup: doc.duplicate, state: doc.duplicate || doc.status === "ready" ? "ready" : "processing" } : i));
        if (doc.duplicate) toast(`“${doc.title}” is already in your library.`, "info");
        setSelectedId(doc.id);
        await refresh(); refreshDue();
      } catch (e) {
        setItems((s) => s.map((i) => i.key === key ? { ...i, state: "failed", error: e instanceof ApiError ? e.message : "Upload failed." } : i));
      }
    }
  }, [refresh, refreshDue, setSelectedId, toast]);

  return (
    <Modal open={uploadOpen} onClose={() => { closeUpload(); setItems([]); }} title="Add documents" wide>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={cx("grid cursor-pointer place-items-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition", drag ? "border-brand bg-brand-soft" : "border-line-strong hover:border-brand/60 hover:bg-canvas")}
        onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}>
        <UploadCloud size={32} className="mb-3 text-brand" />
        <div className="text-[15px] font-semibold">Drop files here or browse</div>
        <div className="mt-1 text-[13px] text-ink-2">PDF, DOCX, TXT or Markdown · up to {MAX_MB} MB each</div>
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
      </div>
      {items.length > 0 && (
        <ul className="mt-4 space-y-2">
          {items.map((it) => (
            <li key={it.key} className="flex items-center gap-3 rounded-xl border border-line px-3.5 py-2.5">
              <FileText size={18} className="shrink-0 text-ink-3" />
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{it.name}</div>
                <div className={cx("text-xs", it.state === "failed" ? "text-bad" : "text-ink-3")}>
                  {it.state === "uploading" ? "Uploading…" : it.state === "processing" ? "Extracting text & analysing concepts…" : it.state === "ready" ? (it.dup ? "Already in library" : "Ready") : it.error} · {fmtBytes(it.size)}</div></div>
              {it.state === "ready" ? <CheckCircle2 size={20} className="text-ok" /> : it.state === "failed" ? <XCircle size={20} className="text-bad" /> : <Spinner className="text-brand" />}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs leading-relaxed text-ink-3">Files are stored on your Bookie server. Scanned (image-only) PDFs aren’t supported yet because there is no OCR step.</p>
      {items.length > 0 && items.every((i) => i.state === "ready" || i.state === "failed") && (
        <div className="mt-4 flex justify-end"><button className="btn btn-primary" onClick={() => { closeUpload(); setItems([]); }}>Done</button></div>
      )}
    </Modal>
  );
}
