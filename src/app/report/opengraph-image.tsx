import { indexFacts, ogCard, OG_SIZE } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Morgue report: causes of death on Solana";
export const revalidate = 3600;

export default async function Og() {
  const f = await indexFacts();
  const top = [...f.codes.entries()].sort((a, b) => b[1] - a[1])[0];
  const names: Record<string, string> = { F: "slow fall", S: "fast fall, many sellers", W1: "liquidity removed", W2: "liquidity removed", E: "early buyers sold", P: "pre-held supply sold", D: "developer selling", U: "undetermined" };
  return ogCard({
    kicker: `Report, rules v${f.rules}`,
    title: "What kills a Solana token",
    sub: `Cause-specific mortality across ${f.n} dead tokens, with 95% intervals.${top ? ` The most common cause: ${names[top[0]] ?? top[0]}.` : ""}`,
  });
}
