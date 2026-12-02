/**
 * Validation kit (SPEC §3.6). Builds the blind gold set:
 *   - seeded stratified draw of cases from the register by predicted cause (about 15 per cause incl. U)
 *   - a seeded half/half train/test split (50/50 at the default n=100), written to gold/split.json BEFORE any labelling
 *   - one evidence packet per case in data/public/v1/gold/{id}.json with raw facts only
 *
 * Independence (PLAYBOOK R1): this file reads the evidence bundles directly and imports NOTHING from
 * src/core/rules or the case files' verdict fields, so a packet cannot carry the classifier's answer.
 * The key linking packet ids to case numbers and verdicts is gold/key.json (open it only when scoring).
 * Usage: tsx worker/gold.ts [--n=100] [--seed=20261202]
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { getJSON, putJSON } from "../src/core/storage";
import { ROOT, storage } from "./lib";
import { withhold } from "../src/core/display";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const N = Number(args.n ?? 100);
const SEED = Number(args.seed ?? 20261202);

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function main() {
  const idx = await getJSON<{ cases: { caseNo: string; mint: string; code: string; status: string; pending: boolean }[] }>(storage, "public/v1/index.json");
  if (!idx) throw new Error("run worker/classify.ts first");
  const r = rng(SEED);
  const pool = idx.cases.filter((c) => !c.pending);
  const byCode = new Map<string, typeof pool>();
  for (const c of pool) {
    const k = c.code === "W2" ? "W1" : c.code; // W1 and W2 are drawn together
    if (!byCode.has(k)) byCode.set(k, []);
    byCode.get(k)!.push(c);
  }
  const strata = [...byCode.keys()].sort();
  const per = Math.ceil(N / strata.length);
  const shuffle = <T,>(xs: T[]) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  let drawn: typeof pool = [];
  for (const k of strata) drawn.push(...shuffle(byCode.get(k)!).slice(0, per));
  if (drawn.length < N) drawn.push(...shuffle(pool.filter((c) => !drawn.includes(c))).slice(0, N - drawn.length));
  drawn = shuffle(drawn).slice(0, N);
  const ids = drawn.map((_, i) => `G${String(i + 1).padStart(3, "0")}`);
  const half = Math.floor(drawn.length / 2);
  const split = { seed: SEED, createdAt: new Date().toISOString(), rules: "1.0", n: drawn.length, train: ids.slice(0, half), test: ids.slice(half), publicCasesToAdd: "up to 20, resolved by hand (see codebook)" };

  await fs.mkdir(path.join(ROOT, "gold"), { recursive: true });
  await fs.writeFile(path.join(ROOT, "gold", "split.json"), JSON.stringify(split, null, 1));
  await fs.writeFile(path.join(ROOT, "gold", "key.json"), JSON.stringify(drawn.map((c, i) => ({ id: ids[i], caseNo: c.caseNo, mint: c.mint, predicted: c.code, status: c.status })), null, 1));

  const list: { id: string; symbol: string }[] = [];
  for (const [i, c] of drawn.entries()) {
    const e = await getJSON<any>(storage, `private/evidence/${c.mint}.json`);
    if (!e) continue;
    const packet = {
      id: ids[i],
      token: { symbol: withhold(e.symbol), name: withhold(e.name), mint: e.mint, solscan: `https://solscan.io/token/${e.mint}` },
      pool: { address: e.pool, dex: e.dex, createdAt: e.poolCreatedAt, solscan: `https://solscan.io/account/${e.pool}` },
      launchpad: e.launchpad,
      developerAddress: e.info?.developer ?? null,
      developerHoldingPctNow: e.info?.developerPct ?? null,
      reserveNowUsd: e.reserveNowUsd,
      dayCloses: (e.day ?? []).map((d: number[]) => [d[0], d[4], Math.round(d[5])]),
      minuteCloses: (e.minute ?? []).map((d: number[]) => [d[0], d[4], Math.round(d[5])]),
      liquidityEvents: e.liq ? { tracked: e.liq.tracked, events: e.liq.events } : null,
      poolQuoteBalanceNow: e.quoteBalanceNow,
      topTraders: (e.traders ?? []).map((t: any) => ({ address: t.address, realizedUsd: Math.round(t.realized), boughtUsd: Math.round(t.buyUsd), soldUsd: Math.round(t.sellUsd), buys: t.buyCount, sells: t.sellCount, avgBuy: t.avgBuy })),
      windowSells: e.windowTrades ? { from: e.windowTrades.from, to: e.windowTrades.to, trades: e.windowTrades.trades.filter((t: any) => t.kind === "sell") } : null,
      holders: e.holders,
      retrievedAt: e.snapshotAt,
    };
    await putJSON(storage, `public/v1/gold/${ids[i]}.json`, packet);
    list.push({ id: ids[i], symbol: withhold(e.symbol) });
  }
  await putJSON(storage, "public/v1/gold/index.json", { seed: SEED, n: list.length, packets: list.map((x) => x.id) });
  console.log(`gold: ${list.length} packets, strata ${strata.join(",")} (${per} each), train ${split.train.length} / test ${split.test.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
