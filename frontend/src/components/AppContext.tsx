"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, type Doc } from "@/lib/api";

type Ctx = {
  docs: Doc[]; loaded: boolean; online: boolean; refresh: () => Promise<void>;
  selectedId: number | null; setSelectedId: (id: number | null) => void; selected: Doc | null;
  readyDocs: Doc[]; dueCount: number; refreshDue: () => void;
  uploadOpen: boolean; openUpload: () => void; closeUpload: () => void;
};
const C = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(C); if (!c) throw new Error("AppProvider missing"); return c; };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [online, setOnline] = useState(true);
  const [selectedId, setSel] = useState<number | null>(null);
  const [dueCount, setDue] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshDue = useCallback(() => { api.dueCards(null, 1).then((r) => setDue(r.due_total)).catch(() => {}); }, []);
  const refresh = useCallback(async () => {
    try {
      const r = await api.docs({ sort: "recent" });
      setDocs(r.documents); setOnline(true);
    } catch { setOnline(false); }
    setLoaded(true);
  }, []);

  useEffect(() => { refresh(); refreshDue(); try { const v = localStorage.getItem("bookie.selected"); if (v) setSel(Number(v)); } catch { /* ignore */ } }, [refresh, refreshDue]);
  // poll while any document is still processing
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (docs.some((d) => d.status === "processing")) timer.current = setTimeout(refresh, 1500);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [docs, refresh]);

  const setSelectedId = useCallback((id: number | null) => { setSel(id); try { id ? localStorage.setItem("bookie.selected", String(id)) : localStorage.removeItem("bookie.selected"); } catch { /* ignore */ } }, []);
  const readyDocs = useMemo(() => docs.filter((d) => d.status === "ready"), [docs]);
  const selected = useMemo(() => readyDocs.find((d) => d.id === selectedId) ?? readyDocs[0] ?? null, [readyDocs, selectedId]);

  const value: Ctx = { docs, loaded, online, refresh, selectedId: selected?.id ?? null, setSelectedId, selected, readyDocs, dueCount, refreshDue,
    uploadOpen, openUpload: () => setUploadOpen(true), closeUpload: () => setUploadOpen(false) };
  return <C.Provider value={value}>{children}</C.Provider>;
}
