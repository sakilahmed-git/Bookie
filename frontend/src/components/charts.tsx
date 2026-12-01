"use client";
import { useState } from "react";
import { cx } from "@/lib/format";

type Pt = { label: string; value: number };

/** Smooth area chart with hover read-out. */
export function AreaChart({ data, unit = "", height = 190 }: { data: Pt[]; unit?: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, padX = 6, padT = 14, padB = 22;
  const max = Math.max(4, ...data.map((d) => d.value));
  const x = (i: number) => padX + (i * (W - padX * 2)) / Math.max(1, data.length - 1);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const pts = data.map((d, i) => [x(i), y(d.value)] as const);
  const path = pts.reduce((acc, [px, py], i) => {
    if (i === 0) return `M${px},${py}`;
    const [qx, qy] = pts[i - 1]; const cx1 = qx + (px - qx) / 2;
    return `${acc} C${cx1},${qy} ${cx1},${py} ${px},${py}`;
  }, "");
  const area = `${path} L${x(data.length - 1)},${H - padB} L${x(0)},${H - padB} Z`;
  const total = data.reduce((a, d) => a + d.value, 0);
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const rel = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.min(data.length - 1, Math.max(0, Math.round(((rel - padX) / (W - padX * 2)) * (data.length - 1)))));
  };
  const h = hover !== null ? data[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none" style={{ height }} onPointerMove={move} onPointerLeave={() => setHover(null)} role="img"
        aria-label={`Activity chart, ${total} ${unit || "events"} in total`}>
        <defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1F4FE0" stopOpacity=".22" /><stop offset="1" stopColor="#1F4FE0" stopOpacity="0" /></linearGradient></defs>
        {[0, 0.5, 1].map((t) => <line key={t} x1={padX} x2={W - padX} y1={padT + (H - padT - padB) * t} y2={padT + (H - padT - padB) * t} stroke="#E6EAF2" strokeDasharray={t === 1 ? "" : "3 5"} />)}
        {total > 0 && <><path d={area} fill="url(#ag)" /><path d={path} fill="none" stroke="#1F4FE0" strokeWidth="2.5" strokeLinecap="round" /></>}
        {total === 0 && <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="13" fill="#7783A0">No activity in this period yet</text>}
        {hover !== null && <><line x1={pts[hover][0]} x2={pts[hover][0]} y1={padT} y2={H - padB} stroke="#C9D8FF" /><circle cx={pts[hover][0]} cy={pts[hover][1]} r="5" fill="#fff" stroke="#1F4FE0" strokeWidth="2.5" /></>}
        {[0, Math.floor((data.length - 1) / 2), data.length - 1].map((i) => data[i] && <text key={i} x={x(i)} y={H - 4} fontSize="11" fill="#7783A0" textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}>{data[i].label}</text>)}
      </svg>
      {h && hover !== null && (
        <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-white shadow-pop" style={{ left: `${(pts[hover][0] / W) * 100}%` }}>
          <div className="text-[11px] opacity-70">{h.label}</div>{h.value} {unit}
        </div>
      )}
    </div>
  );
}

/** Stacked bar chart for two series. */
export function StackedBars({ data, a, b, height = 170 }: { data: { label: string; a: number; b: number }[]; a: string; b: string; height?: number }) {
  const max = Math.max(4, ...data.map((d) => d.a + d.b));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div>
      <div className="relative flex items-end gap-[3px]" style={{ height }} onPointerLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <div key={i} className="group relative flex h-full flex-1 flex-col justify-end" onPointerEnter={() => setHover(i)}>
            <div className="w-full rounded-t-[4px] bg-[#9DB6F6] transition-all" style={{ height: `${(d.b / max) * 100}%` }} />
            <div className={cx("w-full bg-brand transition-all", d.b === 0 && "rounded-t-[4px]")} style={{ height: `${(d.a / max) * 100}%` }} />
            {d.a + d.b === 0 && <div className="h-[3px] w-full rounded-full bg-[#E9EDF5]" />}
            {hover === i && <div className="pointer-events-none absolute -top-12 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-pop"><div className="text-[11px] opacity-70">{d.label}</div>{d.a} {a} · {d.b} {b}</div>}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-ink-3"><span>{data[0]?.label}</span><span>{data[data.length - 1]?.label}</span></div>
      <div className="mt-3 flex gap-4 text-xs text-ink-2"><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-brand" />{a}</span><span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#9DB6F6]" />{b}</span></div>
    </div>
  );
}

export function Ring({ value, size = 96, stroke = 9, label, sub }: { value: number | null; size?: number; stroke?: number; label?: string; sub?: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = value ?? 0;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E9EDF5" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1F4FE0" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: "stroke-dashoffset .8s cubic-bezier(.2,.7,.2,1)" }} /></svg>
      <div className="absolute text-center leading-tight"><div className="text-xl font-semibold">{value === null ? "—" : `${value}%`}</div>{label && <div className="text-[11px] text-ink-3">{label}</div>}{sub && <div className="text-[11px] text-ink-3">{sub}</div>}</div>
    </div>
  );
}

export function TrendLine({ values, height = 120 }: { values: number[]; height?: number }) {
  const W = 400, H = height;
  if (values.length < 2) return <div className="grid place-items-center text-sm text-ink-3" style={{ height }}>Complete two quizzes to see a trend</div>;
  const x = (i: number) => 8 + (i * (W - 16)) / (values.length - 1), y = (v: number) => 10 + (H - 24) * (1 - v / 100);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} role="img" aria-label={`Quiz score trend, latest ${values[values.length - 1]} percent`}>
      {[0, 50, 100].map((t) => <g key={t}><line x1="8" x2={W - 8} y1={y(t)} y2={y(t)} stroke="#E6EAF2" strokeDasharray="3 5" /><text x={W - 8} y={y(t) - 4} fontSize="10" textAnchor="end" fill="#7783A0">{t}%</text></g>)}
      <path d={d} fill="none" stroke="#1F4FE0" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="#fff" stroke="#1F4FE0" strokeWidth="2" />)}
    </svg>
  );
}

export function StackBar({ parts }: { parts: { value: number; className: string; label: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#E9EDF5]" role="img" aria-label={parts.map((p) => `${p.value} ${p.label}`).join(", ")}>{total > 0 && parts.map((p) => <div key={p.label} className={p.className} style={{ width: `${(p.value / total) * 100}%` }} />)}</div>;
}
