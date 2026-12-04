/**
 * Re-tests the 60 near-miss controls (gold set C) under the strict death definition (reserve under $1,000 and no day with $100 or more
 * of volume in the last 7 days). Frozen list: gold/setC-nearmiss.json. Reads the main-test result from gold/setC-nearmiss-result.json.
 * Writes gold/setC-strict-result.json. Mostly cache hits.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { num } from "../src/core/cg";
import { strictDeath } from "../src/core/rules/features";
import { wilson } from "../src/core/stats";
import { examineToken, type PoolRef } from "./examine-lib";
import { ROOT, iso, makeClient, nowSec, pool } from "./lib";

const J = (f: string) => JSON.parse(readFileSync(path.join(ROOT, f), "utf8"));
async function main() {
  const { controls } = J("gold/setC-nearmiss.json");
  const main = J("gold/setC-nearmiss-result.json");
  const flagged = new Set<string>(main.controls.filter((r: any) => r.flaggedDead).map((r: any) => r.mint));
  const S = nowSec();
  const cg = makeClient("goldc-strict");
  const DAY = 86400;
  const solR = await cg.get(`/coins/solana/market_chart?vs_currency=usd&days=240&interval=daily`, { maxAgeSec: DAY });
  const solDaily: Record<number, number> = {};
  for (const [t, p] of solR.body?.prices ?? []) solDaily[Math.floor(t / 1000 / DAY)] = p;
  const rows: any[] = [];
  await pool(controls as any[], 3, async (c) => {
    const v = (await cg.get(`/onchain/networks/solana/tokens/multi/${c.mint}?include_inactive_source=true&include=top_pools`, { maxAgeSec: 24 * 3600 })).body?.data?.[0]?.attributes;
    const tt = (await cg.get(`/onchain/networks/solana/tokens/${c.mint}/top_traders?traders=max&include_address_label=true`, { maxAgeSec: 24 * 3600 })).body;
    const ref: PoolRef = { pool: c.pool, mint: c.mint, quote: c.quote, dex: c.dex, createdAt: c.createdAt, name: c.name };
    const { evidence } = await examineToken(cg, S, solDaily, ref, v, tt, { full: true, maxAgeSec: 24 * 3600 });
    const sd = strictDeath(evidence);
    rows.push({ mint: c.mint, name: c.name, collapsedByMainTest: flagged.has(c.mint), strictDead: sd.met, reserveUsd: num(v?.total_reserve_in_usd), maxDailyVolume7d: sd.maxDailyVolume7d });
  });
  const f36 = rows.filter((r) => r.collapsedByMainTest);
  const strictOf36 = f36.filter((r) => r.strictDead);
  const out = {
    label: "Near-miss controls re-tested under the strict death definition",
    ranAt: iso(S),
    definition: "reserve under $1,000 and no UTC day with $100 or more of volume in the last 7 days",
    n: rows.length,
    collapsedByMainTest: f36.length,
    stillFlaggedStrict: strictOf36.length,
    stillFlaggedStrictRate: wilson(strictOf36.length, rows.length),
    strictFlaggedOfAll: rows.filter((r) => r.strictDead).length,
    note: "The controls have reserve of $1,000 to under $5,000 by construction, so the reserve arm of the strict test fails them at the freeze date; any that pass it have since fallen under $1,000 or the reserve was re-read lower.",
    rows,
    calls: cg.calls,
  };
  writeFileSync(path.join(ROOT, "gold/setC-strict-result.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ n: out.n, collapsedByMainTest: out.collapsedByMainTest, stillFlaggedStrict: out.stillFlaggedStrict, all: out.strictFlaggedOfAll, calls: out.calls }));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
