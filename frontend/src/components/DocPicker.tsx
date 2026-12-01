"use client";
import { ChevronDown, FileText, Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/lib/format";
import { useApp } from "./AppContext";

export default function DocPicker({ className }: { className?: string }) {
  const { readyDocs, selected, setSelectedId } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  if (!selected) return null;
  return (
    <div ref={ref} className={cx("relative", className)}>
      <button onClick={() => setOpen(!open)} className="btn btn-ghost max-w-[320px]" aria-haspopup="listbox" aria-expanded={open}>
        <FileText size={16} className="shrink-0 text-brand" /><span className="truncate">{selected.title}</span><ChevronDown size={16} className="shrink-0 text-ink-3" />
      </button>
      {open && (
        <ul role="listbox" className="absolute left-0 z-40 mt-2 max-h-72 w-[320px] overflow-auto rounded-xl border border-line bg-white p-1.5 shadow-pop scroll-thin animate-rise">
          {readyDocs.map((d) => (
            <li key={d.id}><button role="option" aria-selected={d.id === selected.id} onClick={() => { setSelectedId(d.id); setOpen(false); }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-canvas">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{d.title}</span><span className="text-xs text-ink-3">{d.ext.toUpperCase()} · {d.words.toLocaleString()} words</span></span>
              {d.id === selected.id && <Check size={16} className="text-brand" />}
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
