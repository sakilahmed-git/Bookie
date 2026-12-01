"use client";
import { BarChart3, BookOpen, CalendarCheck, Network, BrainCircuit, GraduationCap, Layers, LayoutDashboard, Library, Menu, MessageCircleQuestion, Plus, Search, Settings, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { cx } from "@/lib/format";
import { AppProvider, useApp } from "./AppContext";
import UploadDialog from "./UploadDialog";
import { Spinner, ToastProvider } from "./ui";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/library", label: "My Library", icon: Library },
  { href: "/exam", label: "Exam Mode", icon: CalendarCheck },
  { href: "/map", label: "Knowledge Map", icon: Network },
  { href: "/notes", label: "Study Notes", icon: BookOpen },
  { href: "/flashcards", label: "Flashcards", icon: Layers },
  { href: "/quiz", label: "Quiz Studio", icon: BrainCircuit },
  { href: "/tutor", label: "AI Tutor", icon: MessageCircleQuestion },
  { href: "/study", label: "Study Mode", icon: GraduationCap },
  { href: "/progress", label: "Progress", icon: BarChart3 },
];
const TITLES: Record<string, string> = Object.fromEntries([...NAV.map((n) => [n.href, n.label]), ["/settings", "Settings"]]);

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-2" aria-label="Bookie home">
      <span className="grid h-9 w-9 place-items-center rounded-[11px] bg-brand shadow-[0_2px_8px_rgba(31,79,224,.35)]">
        <svg width="20" height="20" viewBox="0 0 64 64" fill="#fff"><path d="M16 12h22a10 10 0 0 1 0 20H16zM16 32h26a10 10 0 0 1 0 20H16z" /></svg>
      </span>
      <span className="text-[22px] font-semibold tracking-[-0.04em]">bookie<span className="text-brand">.</span></span>
    </Link>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { dueCount, openUpload, online } = useApp();
  const [ai, setAi] = useState<string>("");
  useEffect(() => { api.health().then((h) => setAi(h.ai)).catch(() => setAi("")); }, [path]);
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  return (
    <div className="flex h-full flex-col px-4 pb-4 pt-5">
      <Logo />
      <button onClick={() => { openUpload(); onNavigate?.(); }} className="btn btn-primary mt-6 w-full"><Plus size={18} />Add document</button>
      <nav className="mt-6 flex-1 space-y-0.5" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} onClick={onNavigate} aria-current={active(href) ? "page" : undefined}
            className={cx("group flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition", active(href) ? "bg-brand-soft text-brand-deep" : "text-ink-2 hover:bg-[#F3F5FA] hover:text-ink")}>
            <Icon size={18} strokeWidth={active(href) ? 2.3 : 1.9} className={active(href) ? "text-brand" : "text-ink-3 group-hover:text-ink-2"} />
            <span className="flex-1">{label}</span>
            {href === "/flashcards" && dueCount > 0 && <span className="rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-white">{dueCount > 99 ? "99+" : dueCount}</span>}
          </Link>
        ))}
      </nav>
      <div className="space-y-2 border-t border-line pt-4">
        <Link href="/settings" onClick={onNavigate} className={cx("flex h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-medium transition", path === "/settings" ? "bg-brand-soft text-brand-deep" : "text-ink-2 hover:bg-[#F3F5FA]")}>
          <Settings size={18} className="text-ink-3" /><span className="flex-1">Settings</span>
        </Link>
        <Link href="/settings" onClick={onNavigate} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-ink-2 hover:bg-[#F3F5FA]">
          <span className={cx("h-2 w-2 rounded-full", !online ? "bg-bad" : ai === "llm" ? "bg-ok" : "bg-[#E0A93B]")} />
          {!online ? "Server offline" : ai === "llm" ? "AI assistance on" : "Offline NLP mode"}
        </Link>
      </div>
    </div>
  );
}

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Awaited<ReturnType<typeof api.searchAll>>["results"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); input.current?.focus(); } };
    const c = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("keydown", k); document.addEventListener("mousedown", c);
    return () => { window.removeEventListener("keydown", k); document.removeEventListener("mousedown", c); };
  }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return; }
    setBusy(true);
    const t = setTimeout(() => { api.searchAll(q.trim()).then((r) => setRes(r.results)).catch(() => setRes([])).finally(() => setBusy(false)); }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div ref={box} className="relative w-full max-w-md">
      <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
      <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Search all documents…" aria-label="Search all documents"
        className="field !h-10 !rounded-full !bg-[#F4F6FB] !pl-10 !pr-14 !border-transparent focus:!bg-white focus:!border-brand" />
      <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-line bg-white px-1.5 py-0.5 text-[11px] text-ink-3 sm:block">Ctrl K</kbd>
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-12 z-50 max-h-[420px] overflow-auto rounded-2xl border border-line bg-white p-2 shadow-pop scroll-thin animate-rise">
          {busy && !res && <div className="flex items-center gap-2 px-3 py-4 text-sm text-ink-2"><Spinner size={16} />Searching…</div>}
          {res && res.length === 0 && <div className="px-3 py-4 text-sm text-ink-2">No passages match “{q}”.</div>}
          {res?.map((r) => (
            <button key={`${r.doc_id}-${r.idx}`} onClick={() => { setOpen(false); router.push(`/library/${r.doc_id}?chunk=${r.idx}&q=${encodeURIComponent(q.trim())}`); }} className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-canvas">
              <div className="flex items-center gap-2 text-xs text-ink-3"><span className="truncate font-semibold text-ink-2">{r.doc_title}</span>{r.page && <span>· p. {r.page}</span>}{r.heading && <span className="truncate">· {r.heading}</span>}</div>
              <div className="mt-0.5 line-clamp-2 text-[13.5px] text-ink">{r.best_sentence}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  const { online, loaded, refresh } = useApp();
  useEffect(() => setDrawer(false), [path]);
  const title = TITLES[path] ?? (path.startsWith("/library") ? "My Library" : "");
  return (
    <div className="min-h-screen bg-white">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[256px] border-r border-line bg-white lg:block"><Sidebar /></aside>
      {drawer && <div className="fixed inset-0 z-50 lg:hidden"><div className="absolute inset-0 bg-ink/30 backdrop-blur-[2px]" onClick={() => setDrawer(false)} /><aside className="absolute inset-y-0 left-0 w-[280px] bg-white shadow-pop animate-rise"><Sidebar onNavigate={() => setDrawer(false)} /></aside></div>}
      <div className="lg:pl-[256px]">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-white/85 px-4 backdrop-blur-xl sm:px-8">
          <button className="btn btn-quiet !px-2 lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu">{drawer ? <X size={20} /> : <Menu size={20} />}</button>
          <div className="hidden text-sm font-semibold text-ink-2 md:block md:w-40">{title}</div>
          <div className="flex flex-1 justify-center"><GlobalSearch /></div>
          <Link href="/settings" className="btn btn-quiet btn-sm hidden sm:inline-flex" aria-label="AI settings"><Sparkles size={16} className="text-brand" />AI</Link>
        </header>
        {loaded && !online && (
          <div className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#F4CBD5] bg-bad-soft px-4 py-3 text-sm text-bad sm:mx-8" role="alert">
            <span>Can’t reach the Bookie server at <code className="font-mono text-[13px]">{process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}</code>. Start the backend and retry.</span>
            <button className="font-semibold underline" onClick={refresh}>Retry</button>
          </div>
        )}
        <main className="mx-auto min-h-[calc(100vh-64px-72px)] max-w-[1180px] px-4 py-8 sm:px-8 sm:py-10">{children}</main>
        <footer className="border-t border-line px-4 py-5 text-[13px] text-ink-3 sm:px-8">
          <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-2">
            <span>bookie<span className="text-brand">.</span> · learn from your own documents</span>
            <span>Answers come only from what you upload · <Link href="/settings" className="underline-offset-2 hover:underline">Privacy & AI settings</Link></span>
          </div>
        </footer>
      </div>
      <UploadDialog />
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  return <ToastProvider><AppProvider><Frame>{children}</Frame></AppProvider></ToastProvider>;
}
