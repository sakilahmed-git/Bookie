"use client";
import { AlertCircle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { cx } from "@/lib/format";

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cx("animate-spin", className)} aria-label="Loading" />;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 animate-rise">
      <div className="min-w-0">
        <h1 className="text-[30px] font-semibold leading-tight tracking-tight sm:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-[15px] text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center animate-rise">
      <div className="mb-5 grid h-14 w-14 place-items-center rounded-2xl bg-brand-soft text-brand">{icon}</div>
      <h2 className="text-xl font-semibold">{title}</h2>
      {body && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-[#F4CBD5] bg-bad-soft px-4 py-3 text-sm text-bad">
      <AlertCircle size={18} className="mt-0.5 shrink-0" />
      <div className="flex-1">{message}</div>
      {onRetry && <button onClick={onRetry} className="font-semibold underline underline-offset-2">Retry</button>}
    </div>
  );
}

export function Notice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "warn" | "ok" }) {
  const t = { info: "bg-brand-soft text-brand-deep", warn: "bg-warn-soft text-warn", ok: "bg-ok-soft text-ok" }[tone];
  return <div className={cx("flex items-start gap-2.5 rounded-xl px-4 py-3 text-[13.5px] leading-relaxed", t)}><Info size={16} className="mt-0.5 shrink-0" /><div>{children}</div></div>;
}

export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "brand" | "ok" | "warn" | "bad" }) {
  const t = { neutral: "bg-[#F1F4FA] text-ink-2", brand: "bg-brand-soft text-brand", ok: "bg-ok-soft text-ok", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad" }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-[3px] text-xs font-semibold", t)}>{children}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, size = "md" }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; size?: "sm" | "md" }) {
  return (
    <div role="tablist" className="inline-flex rounded-xl bg-[#F1F4FA] p-1">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={cx("rounded-[9px] font-semibold transition", size === "sm" ? "px-3 py-1 text-[13px]" : "px-4 py-1.5 text-sm",
            value === o.value ? "bg-white text-ink shadow-[0_1px_3px_rgba(11,27,63,.12)]" : "text-ink-2 hover:text-ink")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition", checked ? "bg-brand" : "bg-[#D3DAE8]")}>
        <span className={cx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
      </button>
      <span><span className="block text-sm font-semibold">{label}</span>{hint && <span className="block text-[13px] text-ink-2">{hint}</span>}</span>
    </label>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-[#E9EDF5]", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-ink/30 backdrop-blur-[3px]" onClick={onClose} />
      <div className={cx("relative max-h-[90vh] w-full overflow-auto rounded-2xl bg-white p-6 shadow-pop animate-rise", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="btn btn-quiet btn-sm !px-2" aria-label="Close"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- toasts
type ToastItem = { id: number; kind: "ok" | "error" | "info"; text: string };
const ToastCtx = createContext<(text: string, kind?: ToastItem["kind"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, kind: ToastItem["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[90] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto flex items-start gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-pop animate-rise">
            {t.kind === "ok" ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#6EE7B7]" /> : t.kind === "error" ? <AlertCircle size={18} className="mt-0.5 shrink-0 text-[#FDA4AF]" /> : <Info size={18} className="mt-0.5 shrink-0 text-[#93C5FD]" />}
            <span className="flex-1">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function SkeletonRows({ n = 3, h = 64 }: { n?: number; h?: number }) {
  return <div className="space-y-3">{Array.from({ length: n }).map((_, i) => <div key={i} className="skeleton" style={{ height: h }} />)}</div>;
}

/** Renders **bold**, "- " bullets and [n] citation chips from tutor/LLM text. */
export function RichText({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  const inline = (s: string, key: string) => {
    const parts = s.split(/(\*\*[^*]+\*\*|\[\d+\])/g).filter(Boolean);
    return parts.map((p, i) => {
      if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={`${key}${i}`} className="font-semibold">{p.slice(2, -2)}</strong>;
      const m = p.match(/^\[(\d+)\]$/);
      if (m) return <button key={`${key}${i}`} onClick={() => onCite?.(Number(m[1]))} className="mx-0.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded-md bg-brand-soft px-1 align-[2px] text-[11px] font-bold text-brand hover:bg-brand hover:text-white">{m[1]}</button>;
      return <span key={`${key}${i}`}>{p}</span>;
    });
  };
  const lines = text.split("\n").filter((l) => l.trim());
  const bullets = lines.every((l) => /^\s*[-•*]\s+/.test(l));
  if (bullets) return <ul className="space-y-2.5">{lines.map((l, i) => <li key={i} className="flex gap-2.5"><span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /><span>{inline(l.replace(/^\s*[-•*]\s+/, ""), `b${i}`)}</span></li>)}</ul>;
  return <div className="space-y-2.5">{lines.map((l, i) => /^\s*[-•*]\s+/.test(l)
    ? <div key={i} className="flex gap-2.5"><span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" /><span>{inline(l.replace(/^\s*[-•*]\s+/, ""), `l${i}`)}</span></div>
    : <p key={i}>{inline(l, `p${i}`)}</p>)}</div>;
}
