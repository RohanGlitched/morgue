/**
 * Gold set from cited public cases. For each case in gold/public-cases.json:
 *  1. find the token's earliest PumpSwap / Meteora DAMM v2 pool (SOL, USDC or USDT quote) with Coingecko
 *  2. decide ELIGIBILITY by rules that do not involve the classifier: pool created 16 May to 15 Nov 2026, primary pool on a tracked DEX,
 *     dead at token level (the cohort's death test), and a public cause that maps to one of our codes
 *  3. examine eligible tokens exactly as the cohort is examined and store the evidence under private/evidence-gold/
 * No classifier output is produced or read here. Usage: tsx worker/gold-public.ts
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { num } from "../src/core/cg";
import { extract } from "../src/core/rules/features";
import { getJSON, putJSON } from "../src/core/storage";
import { examineToken, type PoolRef } from "./examine-lib";
import { QUOTES, ROOT, iso, makeClient, mintOf, nowSec, storage } from "./lib";

const DAY = 86400;
const FROM = Date.parse("2026-05-16T00:00:00Z") / 1000;
const TO = Date.parse("2026-11-16T00:00:00Z") / 1000;

async function main() {
  const cases: any[] = JSON.parse(await fs.readFile(path.join(ROOT, "gold", process.env.GOLD_IN ?? "public-cases.json"), "utf8"));
  const run = await getJSON<{ snapshotAt: number }>(storage, "private/work/run-full.json");
  const S = run?.snapshotAt ?? nowSec();
  const cg = makeClient("gold-" + new Date().toISOString().slice(0, 16));
  const solR = await cg.get(`/coins/solana/market_chart?vs_currency=usd&days=240&interval=daily`, { maxAgeSec: 2 * DAY });
  const solDaily: Record<number, number> = {};
  for (const [t, p] of solR.body?.prices ?? []) solDaily[Math.floor(t / 1000 / DAY)] = p;
  const out: any[] = [];
  for (const c of cases) {
    const rec: any = { mint: c.mint, symbol: c.symbol, public_code: c.public_code, eligible: false, reason: "" };
    try {
      const pools = (await cg.get(`/onchain/networks/solana/tokens/${c.mint}/pools?page=1`, { maxAgeSec: 6 * 3600 })).body?.data ?? [];
      const mine = pools
        .map((p: any) => ({ pool: p.attributes.address, mint: c.mint, quote: mintOf(p.relationships?.quote_token?.data?.id), dex: mintOf(p.relationships?.dex?.data?.id).replace(/^solana_/, ""), createdAt: Math.floor(Date.parse(p.attributes.pool_created_at) / 1000), name: p.attributes.name, base: mintOf(p.relationships?.base_token?.data?.id), dexId: p.relationships?.dex?.data?.id }))
        .filter((p: any) => p.base === c.mint);
      rec.poolsSeen = mine.map((p: any) => ({ pool: p.pool, dex: p.dexId, createdAt: p.createdAt }));
      const tracked = mine.filter((p: any) => /pumpswap|meteora-damm-v2/.test(p.dexId ?? "") && QUOTES.has(p.quote));
      if (!tracked.length) {
        rec.reason = "No pool on PumpSwap or Meteora DAMM v2 with a SOL, USDC or USDT quote (outside the cohort's venues)";
        out.push(rec);
        continue;
      }
      tracked.sort((a: any, b: any) => a.createdAt - b.createdAt);
      const p0 = tracked[0];
      rec.pool = p0.pool;
      rec.poolCreatedAt = p0.createdAt;
      if (p0.createdAt < FROM || p0.createdAt >= TO) {
        rec.reason = `Primary pool created ${iso(p0.createdAt).slice(0, 10)}, outside 16 May to 15 Nov 2026`;
        out.push(rec);
        continue;
      }
      const v = (await cg.get(`/onchain/networks/solana/tokens/multi/${c.mint}?include_inactive_source=true&include=top_pools`, { maxAgeSec: 3600 })).body?.data?.[0]?.attributes;
      if (!v) {
        rec.reason = "Token not returned by tokens/multi";
        out.push(rec);
        continue;
      }
      const tt = (await cg.get(`/onchain/networks/solana/tokens/${c.mint}/top_traders?traders=max&include_address_label=true`, { maxAgeSec: 6 * 3600 })).body;
      const ref: PoolRef = { pool: p0.pool, mint: c.mint, quote: p0.quote, dex: /damm/.test(p0.dexId) ? "meteora-damm-v2" : "pumpswap", createdAt: p0.createdAt, name: p0.name };
      const { stage, evidence } = await examineToken(cg, S, solDaily, ref, v, tt, { full: true, maxAgeSec: 6 * 3600 });
      const f = extract(evidence);
      rec.reserveNowUsd = num(v.total_reserve_in_usd);
      rec.dead = f.dead;
      rec.deadReason = f.deadReason;
      if (!f.dead) {
        rec.reason = `Not dead under the cohort's death test: ${f.deadReason}`;
        out.push(rec);
        continue;
      }
      if (!c.public_code) {
        rec.reason = "The public source states no mechanism that maps to one of our causes";
        out.push(rec);
        continue;
      }
      await putJSON(storage, `private/${process.env.GOLD_EVID ?? "evidence-gold"}/${c.mint}.json`, { ...evidence, solDaily, _stage: stage });
      rec.eligible = true;
      rec.reason = "Eligible";
    } catch (e) {
      rec.reason = "Lookup failed: " + String(e).slice(0, 160);
    }
    out.push(rec);
  }
  await fs.writeFile(path.join(ROOT, "gold", process.env.GOLD_OUT ?? "public-eligibility.json"), JSON.stringify({ at: new Date().toISOString(), snapshotAt: S, calls: cg.calls, results: out }, null, 1));
  for (const r of out) console.log(r.eligible ? "ELIGIBLE " : "excluded ", r.symbol, r.public_code ?? "-", "|", r.reason);
  console.log("calls", cg.calls);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
