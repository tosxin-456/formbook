"use client";

import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import type { Scope } from "@/lib/platform/best";

export function ScopePicker({ scopes, scope, spot }: { scopes: Pick<Scope, "id" | "label" | "group">[]; scope: string; spot: string }) {
  const router = useRouter(), [busy, start] = useTransition();
  return (
    <label className="block text-sm font-semibold">Players in
      <span className="mt-1.5 flex items-center gap-3">
        <select className="field w-full text-base sm:w-auto sm:min-w-96" value={scope} onChange={(e) => { const id = e.target.value; start(() => router.push(`/players/best?in=${encodeURIComponent(id)}&position=${spot}`, { scroll: false })); }}>
          {[...new Set(scopes.map((s) => s.group))].map((g) => <optgroup key={g} label={g}>{scopes.filter((s) => s.group === g).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</optgroup>)}
        </select>
        {busy && <LoaderCircle size={20} className="shrink-0 animate-spin" aria-label="Loading" />}
      </span>
    </label>
  );
}
