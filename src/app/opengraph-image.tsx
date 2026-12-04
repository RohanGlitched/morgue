import { indexFacts, ogCard, OG_SIZE } from "@/lib/og";
import { usd } from "@/lib/format";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Morgue: how dead Solana tokens died";
export const revalidate = 3600;

export default async function Og() {
  const f = await indexFacts();
  const fade = (f.codes.get("F") ?? 0) + (f.codes.get("S") ?? 0);
  return ogCard({
    kicker: "The Solana coroner's office",
    title: "How dead Solana tokens died",
    sub: "A cause of death, a probability and the wallets that took the profit, for every notable token that stopped trading.",
    stats: [
      { v: String(f.n), l: "case files" },
      { v: f.n ? `${Math.round((fade / f.n) * 100)}%` : "—", l: "faded or stampeded" },
      { v: usd(f.profit), l: "realized by top wallets" },
    ],
  });
}
