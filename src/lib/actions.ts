import { CAUSES } from "@/core/causes";
import { withhold } from "@/core/display";
import { BASE58, buildBurialResilient, ineligible, scanTokenAccounts, type Cluster, type TokenAccount } from "@/core/solana";
import { getIndex } from "@/server/data";
import { filterBurnable, GuardError } from "@/server/guard";

/** Solana Actions spec 2.4 headers. The chain id tells the client which cluster the transaction is for. */
export const GENESIS: Record<Cluster, string> = {
  devnet: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  "mainnet-beta": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};
export const actionCluster = (): Cluster => (process.env.SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet");
export const actionHeaders = () => ({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": GENESIS[actionCluster()],
});
export const siteOf = (req: Request) => process.env.MORGUE_SITE_URL || new URL(req.url).origin;
export const MAX_ACTION_ACCOUNTS = 8;

/**
 * Build ONE unsigned burial transaction (up to 8 accounts) for an account on the configured cluster. Nothing is signed here.
 * On mainnet-beta only tokens with a Morgue case file are eligible; on devnet any eligible account is (test tokens).
 */
export async function buildActionBurial(owner: string, opts: { only?: string; order?: "rent-desc" | "rent-asc" } = {}) {
  const only = opts.only || undefined;
  if (!BASE58.test(owner)) throw new Error("The request needs a valid Solana account.");
  const cluster = actionCluster();
  const live = await scanTokenAccounts(owner, cluster);
  const idx = await getIndex();
  const reg = new Map(idx.cases.map((c) => [c.mint, c]));
  const cand = live.filter((a) => (cluster === "devnet" || reg.has(a.mint)) && (!only || a.mint === only));
  const inelig = cand.map((a) => [a, ineligible(a, owner)] as const).filter(([, r]) => r).map(([a, r]) => ({ account: a.pubkey, reason: `${a.mint.slice(0, 4)}…: ${r!.replace(/^Skipped: /, "").toLowerCase()}` }));
  let pick: TokenAccount[] = live.filter((a) => !ineligible(a, owner) && (cluster === "devnet" || reg.has(a.mint)) && (!only || a.mint === only));
  if (!pick.length) throw new Error(inelig.length ? "Nothing could be buried: " + inelig.map((x) => x.reason).join("; ") : only ? "This wallet holds no account of that token that can be buried." : cluster === "devnet" ? "This devnet wallet has no token account that can be buried." : "This wallet holds no token with a Morgue case file that can be buried.");
  // same guards as the site: value, 24-hour volume, confirmed dead. Refuse the lot rather than silently dropping accounts.
  const g = await filterBurnable(cluster, pick, (m) => reg.get(m));
  if (!g.allowed.length) throw new GuardError("Not buried: " + g.refused.map((x) => x.reason).join("; "), 409);
  const skipped = [...inelig, ...g.refused];
  pick = g.allowed;
  // most reclaimable rent first unless asked otherwise, so the 8 that fit are the 8 worth the most
  pick = [...pick].sort((x, y) => (opts.order === "rent-asc" ? x.lamports - y.lamports : y.lamports - x.lamports)).slice(0, MAX_ACTION_ACCOUNTS);
  const labels: Record<string, string> = {};
  for (const a of pick) if (reg.has(a.mint)) labels[a.mint] = withhold(reg.get(a.mint)!.symbol);
  const built = await buildBurialResilient({ owner, cluster, accounts: pick, labels, register: process.env.MORGUE_REGISTER_ADDRESS || null, memoCases: pick.map((a) => reg.get(a.mint)?.caseNo ?? "unlisted") });
  const failed = built.simulation.find((x) => !x.ok);
  if (failed) throw new Error(failed.kind === "fee" ? failed.err! : "The burial did not pass the network's test run: " + failed.err + ". Nothing was signed.");
  if (!built.transactions.length) throw new Error("Nothing could be buried: " + (built.skipped ?? []).map((k) => `${k.label} ${k.reason.toLowerCase()}`).join("; "));
  const skippedAll = [...skipped, ...(built.skipped ?? []).map((k) => ({ account: k.account, reason: `${k.label}: ${k.reason.toLowerCase()}` }))];
  const pickDone = pick.filter((a) => !(built.skipped ?? []).some((k) => k.account === a.pubkey));
  return { built, pick: pickDone, cluster, reg, skipped: skippedAll };
}
export { CAUSES };
