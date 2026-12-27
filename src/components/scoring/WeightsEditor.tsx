"use client";

import { Save, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MODELS, STAT, type Model, type Weights } from "@/lib/platform/scoring/metrics";

export function WeightsEditor({ start, original, needsToken }: { start: Weights; original: Weights; needsToken: boolean }) {
  const router = useRouter(), [w, setW] = useState(start), [m, setM] = useState<Model>("CB"), [note, setNote] = useState(""), [token, setToken] = useState(""), [state, setState] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  const sum = (id: Model) => w[id].reduce((s, p) => s + (p.weight || 0), 0), off = MODELS.filter((x) => Math.abs(sum(x.id) - 100) > 0.01), changed = JSON.stringify(w) !== JSON.stringify(start);
  const save = async () => {
    setBusy(true); setState(null);
    try {
      const res = await fetch("/api/players/weights", { method: "POST", headers: { "content-type": "application/json", ...(token ? { "x-admin-token": token } : {}) }, body: JSON.stringify({ weights: w, note }) }), d = await res.json() as { id?: number; error?: string };
      if (!res.ok) setState({ ok: false, text: d.error ?? "The weights weren't saved." }); else { setState({ ok: true, text: `Saved as version ${d.id}. Every ranking uses it from now on.` }); setNote(""); router.refresh(); }
    } catch { setState({ ok: false, text: "Couldn't reach the server. Check that the app is still running." }); }
    setBusy(false);
  };
  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Position">{MODELS.map((x) => <button key={x.id} type="button" aria-pressed={x.id === m} className={`btn ${x.id === m ? "btn-solid" : ""}`} onClick={() => setM(x.id)}>{x.plural}</button>)}</div>
      <ul className="panel mt-4 divide-y divide-panel-border px-5">{w[m].map((p, i) => (
        <li key={p.name} className="flex flex-wrap items-center gap-x-5 gap-y-2 py-4">
          <label htmlFor={`w-${m}-${i}`} className="min-w-0 flex-1 basis-56"><span className="block font-semibold">{p.name}</span><span className="block text-xs text-foreground-muted">{p.stats.map(([id, s]) => `${STAT.get(id)!.name}${p.stats.length > 1 ? ` ${Math.round(100 * s)}%` : ""}`).join(", ")}</span></label>
          <span className="hidden h-2.5 w-40 rounded-full bg-background sm:block" aria-hidden="true"><span className="block h-full rounded-full bg-secondary" style={{ width: `${Math.min(100, p.weight * 2)}%` }} /></span>
          <input id={`w-${m}-${i}`} type="number" inputMode="numeric" min={0} max={100} className="field w-24 text-right text-base" value={Number.isNaN(p.weight) ? "" : p.weight} onChange={(e) => setW({ ...w, [m]: w[m].map((x, j) => (j === i ? { ...x, weight: Math.min(100, Math.max(0, e.target.valueAsNumber)) } : x)) })} />
        </li>))}
        <li className="flex items-center justify-between py-4 font-semibold"><span>Total, which must be 100</span><span className={Math.abs(sum(m) - 100) > 0.01 ? "text-danger" : ""}>{sum(m)}</span></li>
      </ul>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="block w-full max-w-sm text-sm font-semibold">What did you change?<input className="field mt-1.5 w-full text-base" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {needsToken && <label className="block text-sm font-semibold">Admin token<input type="password" autoComplete="off" className="field mt-1.5 text-base" value={token} onChange={(e) => setToken(e.target.value)} /></label>}
        <button type="button" className="btn btn-solid" disabled={busy || off.length > 0 || !changed} onClick={save}><Save size={16} aria-hidden="true" />{busy ? "Saving…" : "Save as a new version"}</button>
        <button type="button" className="btn" onClick={() => setW({ ...w, [m]: original[m] })}><Undo2 size={16} aria-hidden="true" />Starting weights for {MODELS.find((x) => x.id === m)!.plural.toLowerCase()}</button>
      </div>
      {off.length > 0 && <p className="mt-3 text-sm text-warning">{off.map((x) => x.plural).join(", ")} must add up to 100 before you can save.</p>}
      {state && <p role={state.ok ? "status" : "alert"} className={`mt-3 text-sm ${state.ok ? "" : "text-danger"}`}>{state.text}</p>}
    </div>
  );
}
