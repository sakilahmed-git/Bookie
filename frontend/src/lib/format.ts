export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
export const fmtNum = (n: number) => new Intl.NumberFormat("en").format(n);
export const fmtCompact = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
export function timeAgo(ts: number | null | undefined): string {
  if (!ts) return "—";
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(ts * 1000).toLocaleDateString("en", { month: "short", day: "numeric" });
}
export const dayLabel = (offsetDays: number) => {
  const d = new Date(); d.setDate(d.getDate() - offsetDays);
  return d.toLocaleDateString("en", { month: "short", day: "numeric" });
};
export const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");
export const dueIn = (ts: number) => {
  const d = ts - Date.now() / 1000;
  if (d <= 0) return "now";
  if (d < 3600) return `${Math.ceil(d / 60)} min`;
  if (d < 86400) return `${Math.round(d / 3600)} h`;
  return `${Math.round(d / 86400)} d`;
};
