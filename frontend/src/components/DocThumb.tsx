"use client";
import { FileText } from "lucide-react";
import { cx } from "@/lib/format";
import type { Doc } from "@/lib/api";

const EXT_TONE: Record<string, string> = { pdf: "text-[#C2410C] bg-[#FFF1E6]", docx: "text-[#1D4ED8] bg-[#E9F0FF]", txt: "text-ink-2 bg-[#EEF1F7]", md: "text-[#0E7A57] bg-[#E8F6F0]" };

/** A miniature “sheet of paper” preview using the document’s real first paragraph. */
export default function DocThumb({ doc, className }: { doc: Doc; className?: string }) {
  return (
    <div className={cx("paper relative overflow-hidden rounded-xl p-4", className)} aria-hidden>
      <div className="mb-2 flex items-center justify-between">
        <span className={cx("rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide", EXT_TONE[doc.ext] ?? EXT_TONE.txt)}>{doc.ext}</span>
        {doc.pages && <span className="text-[10px] text-ink-3">{doc.pages} p.</span>}
      </div>
      <div className="line-clamp-2 text-[12.5px] font-semibold leading-snug">{doc.title}</div>
      <div className="mt-2 space-y-1.5">
        {doc.status === "ready" && doc.preview
          ? <p className="line-clamp-4 text-[10.5px] leading-[1.55] text-ink-3">{doc.preview}</p>
          : [88, 100, 72, 94].map((w, i) => <div key={i} className="h-1.5 rounded-full bg-[#EEF1F7]" style={{ width: `${w}%` }} />)}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white to-transparent" />
      {doc.status !== "ready" && <FileText className="absolute bottom-3 right-3 text-ink-3" size={16} />}
    </div>
  );
}
