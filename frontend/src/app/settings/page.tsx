"use client";
import { CheckCircle2, Cpu, KeyRound, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { ErrorNote, Notice, PageHeader, SkeletonRows, Spinner, Toggle, useToast } from "@/components/ui";
import { api, type SettingsResp } from "@/lib/api";
import { fmtNum } from "@/lib/format";

export default function SettingsPage() {
  const toast = useToast();
  const [s, setS] = useState<SettingsResp | null>(null); const [err, setErr] = useState("");
  const [base, setBase] = useState(""); const [model, setModel] = useState(""); const [key, setKey] = useState(""); const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false); const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const apply = (r: SettingsResp) => { setS(r); setBase(r.llm.base_url); setModel(r.llm.model); setEnabled(r.llm.enabled); };
  useEffect(() => { api.settings().then(apply).catch((e) => setErr(e.message)); }, []);
  if (err) return <ErrorNote message={err} />;
  if (!s) return <SkeletonRows n={3} h={120} />;
  const save = async (extra: { clear_key?: boolean } = {}) => {
    setSaving(true); setTestMsg(null);
    try { apply(await api.saveSettings({ base_url: base, model, api_key: key || undefined, enabled, ...extra })); setKey(""); toast(extra.clear_key ? "API key removed" : "Settings saved"); } catch (e) { toast((e as Error).message, "error"); } finally { setSaving(false); }
  };
  const test = async () => { setTesting(true); setTestMsg(null); try { await api.testLlm(); setTestMsg({ ok: true, text: "Connected — the provider responded." }); } catch (e) { setTestMsg({ ok: false, text: (e as Error).message }); } finally { setTesting(false); } };
  const L = s.llm;
  return (
    <div>
      <PageHeader title="Settings" subtitle="Bookie works fully offline. Add an AI provider only if you want rewritten notes and fluent tutor answers." />
      <div className="max-w-2xl space-y-12">
        <section>
          <div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><Cpu size={20} /></span><div><h2 className="text-lg font-semibold">AI assistance</h2><p className="text-[13.5px] text-ink-2">Status: <b className={L.active ? "text-ok" : "text-warn"}>{L.active ? `On — ${L.model}` : L.configured ? "Configured but turned off" : "Off — offline NLP mode"}</b></p></div></div>
          <div className="space-y-5">
            <label className="block"><span className="mb-1.5 block text-sm font-semibold">API base URL</span><input className="field" value={base} onChange={(e) => setBase(e.target.value)} placeholder="https://api.openai.com/v1" /><span className="mt-1 block text-xs text-ink-3">Any OpenAI-compatible endpoint (OpenAI, Groq, OpenRouter, Together, Ollama at http://localhost:11434/v1…).</span></label>
            <label className="block"><span className="mb-1.5 block text-sm font-semibold">Model</span><input className="field" value={model} onChange={(e) => setModel(e.target.value)} placeholder="gpt-4o-mini" /></label>
            <label className="block"><span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold"><KeyRound size={14} />API key</span><input className="field font-mono" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={L.configured ? `Saved (${L.key_hint}) — enter a new key to replace` : "sk-…"} />
              {L.key_source === "environment" && <span className="mt-1 block text-xs text-ink-3">Currently using the key from the server environment (BOOKIE_LLM_API_KEY).</span>}</label>
            <Toggle checked={enabled} onChange={setEnabled} label="Use AI when available" hint="Turn off to force offline, extractive mode without deleting your key." />
            <div className="flex flex-wrap items-center gap-2.5"><button className="btn btn-primary" onClick={() => save()} disabled={saving}>{saving ? <Spinner size={16} /> : "Save settings"}</button>
              <button className="btn btn-ghost" onClick={test} disabled={testing || !L.configured}>{testing ? <Spinner size={16} /> : <CheckCircle2 size={16} />}Test connection</button>
              {L.configured && L.key_source === "settings" && <button className="btn btn-danger" onClick={() => save({ clear_key: true })}>Remove key</button>}</div>
            {testMsg && <Notice tone={testMsg.ok ? "ok" : "warn"}>{testMsg.text}</Notice>}
          </div>
        </section>
        <section><div className="mb-3 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><ShieldCheck size={20} /></span><h2 className="text-lg font-semibold">Privacy & data</h2></div>
          <ul className="space-y-2 text-[14.5px] leading-relaxed text-ink-2"><li>Your documents and progress are stored in a local database on the Bookie server. Nothing is sent anywhere in offline mode.</li><li>With AI on, only the passages needed for a request (a few paragraphs) are sent to your chosen provider — never your whole library.</li><li>The API key is stored on the server, never returned to the browser, and only a masked hint is shown here. For shared deployments, prefer the <code className="font-mono text-[13px]">BOOKIE_LLM_API_KEY</code> environment variable.</li><li>AI output is checked against the source for overlap, but can still be wrong — compare it with the cited passages.</li></ul></section>
        <section><h2 className="mb-3 text-lg font-semibold">System</h2>
          <dl className="divide-y divide-line border-y border-line text-sm">{[["Language model (spaCy)", s.nlp.trained_model_loaded ? `${s.nlp.model} loaded` : "Not installed — TF-IDF fallback"], ["Max upload size", `${s.limits.max_upload_mb} MB`], ["Max indexed text", `${fmtNum(s.limits.max_chars)} characters`], ["Max PDF pages", String(s.limits.max_pdf_pages)], ["Formats", s.limits.formats.join(", ").toUpperCase()]].map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-3"><dt className="text-ink-2">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl></section>
      </div>
    </div>
  );
}
