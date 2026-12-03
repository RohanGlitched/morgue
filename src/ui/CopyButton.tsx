"use client";
import { useState } from "react";
export function CopyButton({ text, label = "Copy citation", className = "btn alt" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={className} onClick={async () => {
      try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); } catch {} t.remove(); }
      setDone(true); setTimeout(() => setDone(false), 1800);
    }}>
      {done ? "Copied" : label}<span className="sr" role="status">{done ? "Copied to clipboard" : ""}</span>
    </button>
  );
}
