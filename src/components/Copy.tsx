"use client";
import { useState } from "react";
import type { Citation } from "@/lib/citation";
import "./flows.css";

const FORMATS = [
  ["text", "Text"],
  ["markdown", "Markdown"],
  ["bibtex", "BibTeX"],
] as const;

export function CopyCitation({ citation }: { citation: Citation }) {
  const [fmt, setFmt] = useState<(typeof FORMATS)[number][0]>("text");
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(citation[fmt]);
      setState("ok");
    } catch {
      setState("fail");
    }
    setTimeout(() => setState("idle"), 2500);
  }
  return (
    <div className="fx-cite">
      <div className="seg" role="group" aria-label="Citation format">
        {FORMATS.map(([k, l]) => (
          <button key={k} type="button" aria-pressed={fmt === k} onClick={() => setFmt(k)}>
            {l}
          </button>
        ))}
      </div>
      <pre className="fx-pre" tabIndex={0}>{citation[fmt]}</pre>
      <button type="button" className="btn" onClick={copy}>
        Copy citation
      </button>
      <span role="status" className="fx-help" style={{ marginLeft: 12 }}>
        {state === "ok" ? "Copied." : state === "fail" ? "Your browser blocked copying. Select the text above and copy it." : ""}
      </span>
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="btn ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 2000);
        } catch {}
      }}
    >
      {ok ? "Copied" : label}
    </button>
  );
}
