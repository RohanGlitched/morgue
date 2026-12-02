import { CAUSES } from "@/core/causes";
import type { CaseFile } from "@/core/types";

export const causeVarOf = (code: string) => (code === "U" ? "var(--c-U)" : `var(--c-${code === "W1" || code === "W2" ? "W" : code})`);

export function verdictLine(c: Pick<CaseFile, "verdict" | "pending">) {
  if (c.pending) return "Held for examination. Bodies are held 72 hours before a cause is recorded.";
  const v = c.verdict;
  if (v.status === "undetermined") return "Undetermined.";
  if (v.status === "possible") return `Possible causes: ${v.possible.map((k) => `${CAUSES[k].short} (${(v.posterior[k] ?? 0).toFixed(2)})`).join(" or ")}.`;
  return `Probable cause: ${CAUSES[v.code].name} (${(v.posterior[v.top!] ?? 0).toFixed(2)}).`;
}

export function DataNote({ retrieved }: { retrieved: string }) {
  return (
    <p className="attribution" style={{ marginTop: 10 }}>
      Coingecko onchain endpoints, retrieved {retrieved}.{" "}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
        Data provided by Coingecko
      </a>
      .{" "}
      <a href="https://www.geckoterminal.com" target="_blank" rel="noopener">
        On-chain data provided by GeckoTerminal
      </a>
      .
    </p>
  );
}
