/**
 * How much of the pool did the largest removal take? Measured against the pool's quote reserve JUST BEFORE the removal, read from the removal
 * transaction itself (pre and post token balances of the pool's quote vault on a public Solana RPC, read-only).
 * v1.1 and the first v1.2 divided by today's (empty) pool, which overstated the share (GUZZLEGOAT: the pool lost 36%, not 96%).
 * For each admitted case with a recorded removal: take the removals within the removal window of the largest one, read each transaction, find the
 * quote-mint token account whose balance fell, and compute (sum of the falls) / (balance before the earliest transaction of the group).
 * Output: public/v1/removal-reserve.json {mint: {tx, t, quote, preQuote, removedQuote, share, txs[], error?}}. Re-runs only read mints not yet read.
 * Usage: tsx worker/removal-reserve.ts [--all=1]
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { T } from "../src/core/rules/features";
import { getJSON, putJSON } from "../src/core/storage";
import { ROOT, storage } from "./lib";

const RPCS = [process.env.SOLANA_RPC_URL, "https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"].filter((u): u is string => !!u);
const QUOTES = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function tx(sig: string): Promise<any | null> {
  for (let a = 0; a < 6; a++) {
    for (const url of RPCS) {
      try {
        const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(30_000), body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }] }) });
        if (r.status === 429) { await sleep(1500 * (a + 1)); continue; }
        const j: any = await r.json();
        if (j.error && /rate|limit|429/i.test(JSON.stringify(j.error))) { await sleep(1500 * (a + 1)); continue; }
        if (j.result) return j.result;
        if (j.result === null) continue; // try the next endpoint: pruned history
      } catch {}
    }
    await sleep(800);
  }
  return null;
}

/** the quote-mint token account that lost the most in this transaction (the pool vault) */
function vaultFall(t: any): { pre: number; post: number; mint: string; fall: number } | null {
  const pre: any[] = t.meta?.preTokenBalances ?? [];
  const post: any[] = t.meta?.postTokenBalances ?? [];
  let best: { pre: number; post: number; mint: string; fall: number } | null = null;
  for (const p of pre) {
    if (!QUOTES.has(p.mint)) continue;
    const q = post.find((x) => x.accountIndex === p.accountIndex);
    const a = Number(p.uiTokenAmount?.uiAmount ?? 0);
    const b = Number(q?.uiTokenAmount?.uiAmount ?? 0);
    if (a - b > (best?.fall ?? 0)) best = { pre: a, post: b, mint: p.mint, fall: a - b };
  }
  return best;
}

async function main() {
  const idx = JSON.parse(readFileSync(path.join(ROOT, "data/public/v1/index.json"), "utf8")).cases as { mint: string }[];
  const have = (await getJSON<Record<string, any>>(storage, "public/v1/removal-reserve.json")) ?? {};
  const all = process.argv.includes("--all=1");
  const out: Record<string, any> = { ...have };
  let n = 0;
  for (const c of idx) {
    if (!all && have[c.mint] && !have[c.mint].error) continue;
    const cp = path.join(ROOT, "data/public/v1/cases", `${c.mint}.json`);
    if (!existsSync(cp)) continue;
    const rems = (JSON.parse(readFileSync(cp, "utf8")).evidence as any[]).filter((e) => e.label === "Liquidity removed").sort((a, b) => b.usd - a.usd);
    if (!rems.length) continue;
    const big = rems[0];
    const group = rems.filter((x) => big.t - x.t >= 0 && big.t - x.t <= T.removalWindowSec).sort((a, b) => a.t - b.t);
    const reads: any[] = [];
    for (const g of group) {
      const t = await tx(g.tx);
      const v = t ? vaultFall(t) : null;
      reads.push({ tx: g.tx, t: g.t, ...(v ? { pre: v.pre, post: v.post, fall: v.fall, mint: v.mint } : { error: t ? "no quote vault fall found" : "transaction not readable" }) });
    }
    const ok = reads.filter((r) => r.fall != null);
    if (!ok.length || ok.length < group.length) out[c.mint] = { tx: big.tx, t: big.t, txs: reads, error: ok.length ? "part of the removal group not readable" : reads[0]?.error ?? "not readable" };
    else {
      const removed = ok.reduce((a, r) => a + r.fall, 0);
      out[c.mint] = { tx: big.tx, t: big.t, quote: ok[0].mint, preQuote: ok[0].pre, removedQuote: removed, share: ok[0].pre > 0 ? Math.min(1, removed / ok[0].pre) : null, txs: reads };
    }
    n++;
    if (n % 20 === 0) {
      console.log("read", n);
      await putJSON(storage, "public/v1/removal-reserve.json", out, true);
    }
    await sleep(250);
  }
  await putJSON(storage, "public/v1/removal-reserve.json", out, true);
  const vals = Object.values(out) as any[];
  console.log({ cases: vals.length, ok: vals.filter((v) => v.share != null).length, errors: vals.filter((v) => v.error).length, half: vals.filter((v) => (v.share ?? 0) >= 0.5).length });
}
main().catch((e) => { console.error(e); process.exit(1); });
