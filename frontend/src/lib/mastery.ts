import type { ConceptStatus } from "./api";

export const STATUS: Record<ConceptStatus, { label: string; fill: string; stroke: string; tone: "neutral" | "bad" | "warn" | "ok"; hint: string }> = {
  unseen: { label: "Not practised", fill: "#E4E9F3", stroke: "#B3BFD6", tone: "neutral", hint: "You haven't answered anything about this yet" },
  weak: { label: "Weak", fill: "#D9435F", stroke: "#BF3150", tone: "bad", hint: "Recent mistakes or lapses" },
  learning: { label: "Learning", fill: "#EDB024", stroke: "#C98F0E", tone: "warn", hint: "Getting there, needs more repetition" },
  strong: { label: "Strong", fill: "#14956B", stroke: "#0E7A57", tone: "ok", hint: "Recalled reliably" },
};
export const ORDER: ConceptStatus[] = ["weak", "unseen", "learning", "strong"];
export const pct = (m: number | null) => (m === null ? "—" : `${Math.round(m * 100)}%`);
