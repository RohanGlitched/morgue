"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export const isAddress = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s.trim());

export function WalletForm({ initial = "", label = "Check your wallet", button = "Open graveyard", id = "wallet" }: { initial?: string; label?: string; button?: string; id?: string }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const a = v.trim();
        if (!isAddress(a)) {
          setErr("That is not a Solana address. Paste a wallet address of 32 to 44 letters and numbers.");
          return;
        }
        setErr(null);
        router.push(`/graveyard/${a}`);
      }}
      noValidate
    >
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <div className="field">
        <input
          id={id}
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder="Paste a Solana wallet address"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!!err}
          aria-describedby={err ? `${id}-err` : `${id}-hint`}
        />
        <button className="btn" type="submit">
          {button}
        </button>
      </div>
      {err ? (
        <p id={`${id}-err`} role="alert" className="small" style={{ color: "var(--warn)", margin: "8px 0 0" }}>
          {err}
        </p>
      ) : (
        <p id={`${id}-hint`} className="small muted" style={{ margin: "8px 0 0" }}>
          Read only. We look up the token accounts the address holds; nothing is signed.
        </p>
      )}
    </form>
  );
}
