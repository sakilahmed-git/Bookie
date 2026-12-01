"use client";
import { FileUp, Hourglass } from "lucide-react";
import { useApp } from "./AppContext";
import { Empty, SkeletonRows } from "./ui";

/** Wraps pages that need at least one processed document. */
export default function NeedDoc({ children, what = "this feature" }: { children: React.ReactNode; what?: string }) {
  const { loaded, readyDocs, docs, openUpload } = useApp();
  if (!loaded) return <SkeletonRows n={3} h={90} />;
  if (readyDocs.length === 0) {
    const processing = docs.some((d) => d.status === "processing");
    return processing
      ? <Empty icon={<Hourglass size={26} />} title="Preparing your document…" body="Extracting text and analysing key concepts. This usually takes a few seconds." />
      : <Empty icon={<FileUp size={26} />} title="Add a document to get started" body={`Upload a PDF, DOCX, TXT or Markdown file. Bookie builds ${what} from your own material.`}
          action={<button className="btn btn-primary btn-lg" onClick={openUpload}><FileUp size={18} />Upload a document</button>} />;
  }
  return <>{children}</>;
}
