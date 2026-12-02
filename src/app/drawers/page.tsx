import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DrawerWall } from "@/components/DrawerWall";
import { getFunnel, getIndex } from "@/server/data";
import { dateTime, int } from "@/lib/format";

export const revalidate = 3600;
export const metadata: Metadata = { title: "The drawers", description: "Every notable dead Solana token on record, one drawer each. Open a drawer to read its case." };

export default async function DrawersPage() {
  const [idx, funnel] = await Promise.all([getIndex(), getFunnel()]);
  const pending = idx.cases.filter((c) => c.pending).length;
  return (
    <>
      <section className="wrap" style={{ padding: "48px var(--gutter) 24px" }}>
        <h1 style={{ fontSize: "var(--s5)" }}>The drawers</h1>
        <p className="muted" style={{ marginTop: 12, fontSize: "var(--s1)", maxWidth: "48ch" }}>
          Every notable dead token on record, one drawer each. The tab on each card is its cause; stripes mean "possible", grey hatching means undetermined.
        </p>
        <p className="small muted">
          Snapshot {dateTime(idx.snapshotAt)}. {pending > 0 ? `${pending} bodies are held for examination (died less than 72 hours before the snapshot). ` : ""}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
            Data provided by Coingecko
          </a>
          .
        </p>
      </section>
      <section className="wrap" style={{ paddingBottom: 64 }}>
        {idx.cases.length ? (
          <Suspense>
            <DrawerWall items={idx.cases} controls defaultArrange="date" syncUrl />
          </Suspense>
        ) : (
          <p className="sheet">No drawers are occupied yet.</p>
        )}
      </section>
      <section className="section">
        <div className="wrap cols">
          <div className="c-7">
            <h2>Not admitted</h2>
            <p style={{ marginTop: 12 }}>
              Of {int(funnel?.enumerated)} pools listed in the sampled creation days, {int(idx.cases.length)} tokens are in the drawers. The rest were alive, below notability, staged,
              or outside the DEXes whose liquidity events Coingecko tracks. The full count is on the <Link href="/#na-h">report</Link>.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
