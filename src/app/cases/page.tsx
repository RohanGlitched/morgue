import type { Metadata } from "next";
import { getIndex } from "@/server/data";
import { CasesExplorer } from "@/components/CasesExplorer";
import { Lookup } from "@/components/Lookup";
import { withhold } from "@/core/display";
import "@/components/flows.css";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "All cases",
  description: "Every dead Solana token in the Morgue register: cause of death, origin, date and profit taken. Search, filter and open any case file.",
};

export default async function CasesPage() {
  const idx = await getIndex();
  const sorted = [...idx.cases].sort((a, b) => b.profit - a.profit);
  const initial = sorted.slice(0, 50).map(({ posterior: _p, ...c }) => ({ ...c, symbol: withhold(c.symbol), name: withhold(c.name) }));
  const counts: Record<string, number> = {};
  for (const c of idx.cases) { const k = c.status === "undetermined" || c.pending ? "U" : c.code; counts[k] = (counts[k] ?? 0) + 1; }
  const months = [...new Set(idx.cases.map((c) => new Date(c.diedAt * 1000).toISOString().slice(0, 7)))].sort().reverse();
  return (
    <div className="fx-page">
      <header className="fx-head">
        <h1>All cases</h1>
        <p className="fx-lede">
          Every dead token in the register. Filter by how it died, where it was launched, when, and how much the 50 most profitable wallets took. Open a row for the full case file.
        </p>
      </header>
      <CasesExplorer initial={initial as any} facets={{ counts, months, total: idx.cases.length }} rules={idx.rules} snapshotAt={idx.snapshotAt} />
      <section className="fx-band" aria-labelledby="cases-lookup">
        <h2 id="cases-lookup">Know the address?</h2>
        <Lookup size="md" chips={[]} />
      </section>
    </div>
  );
}
