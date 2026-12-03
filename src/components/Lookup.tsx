"use client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import "./flows.css";

export interface LookupChip {
  label: string;
  q: string;
}

/** One field: paste a token mint, a wallet address, a case number or a ticker. Works without JS via GET /lookup. */
export function Lookup({ chips = [], autoFocus = false, size = "lg" }: { chips?: LookupChip[]; autoFocus?: boolean; size?: "lg" | "md" }) {
  const router = useRouter();
  const id = useId();
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  function go(q: string) {
    const s = q.trim();
    if (!s) {
      setErr("Paste a token address, a wallet address, a case number such as 26-0260, or a ticker.");
      return;
    }
    setErr(null);
    setBusy(true);
    router.push(`/lookup?q=${encodeURIComponent(s)}`);
    setTimeout(() => setBusy(false), 4000);
  }
  return (
    <form
      className={`fx-lookup fx-${size}`}
      action="/lookup"
      method="get"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(v);
      }}
      noValidate
    >
      <label className="fx-label" htmlFor={id}>
        Look up a token or a wallet
      </label>
      <div className="fx-field">
        <input
          id={id}
          name="q"
          type="text"
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder="Paste a token mint, wallet address or case number"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          autoFocus={autoFocus}
          aria-invalid={!!err}
          aria-describedby={`${id}-help`}
        />
        <button type="submit" className="btn" disabled={busy}>
          {busy ? "Looking…" : "Look up"}
        </button>
      </div>
      <p id={`${id}-help`} className={err ? "fx-err" : "fx-help"} role={err ? "alert" : undefined}>
        {err ?? "A token goes to its case file. A wallet goes to its graveyard check. Read only: nothing is signed."}
      </p>
      {chips.length > 0 && (
        <ul className="chips" aria-label="Examples">
          {chips.map((c) => (
            <li key={c.q}>
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setV(c.q);
                  go(c.q);
                }}
              >
                {c.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
