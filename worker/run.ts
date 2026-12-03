/**
 * Morgue ingestion pipeline (stages A–E of SPEC §2.3). Fetches with the shared Coingecko client
 * (≤ 100 rpm, cached, ledgered) and writes one evidence bundle per examined token to
 * data/private/evidence/{mint}.json (private: contains Coingecko response data).
 *
 * Usage: tsx worker/run.ts [--every=7] [--from=2026-05-16] [--to=2026-11-15] [--pages=5] [--holders=300]
 * Re-runs are cheap: every response is cached by request, so only new requests cost calls.
 */
import { num } from "../src/core/cg";
import { isRoundTrip, T } from "../src/core/rules/features";
import { examineToken } from "./examine-lib";
import { getJSON, putJSON } from "../src/core/storage";
import type { Evidence } from "../src/core/types";
import { MAJORS, QUOTES, candles, iso, isoMin, liqEvents, makeClient, mintOf, nowSec, pool, storage, traders, windowTrades } from "./lib";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const EVERY = Number(args.every ?? 1);
const RUN = args.run ?? "full";
const FROM = Date.parse((args.from ?? "2026-05-16") + "T00:00:00Z") / 1000;
const TO = Date.parse((args.to ?? "2026-11-15") + "T00:00:00Z") / 1000;
const PAGES = Number(args.pages ?? 10);
const HOLDERS = Number(args.holders ?? 300);
const DEXES = ["pumpswap", "meteora-damm-v2"] as const;
const DAY = 86400;

interface PoolRow {
  pool: string;
  mint: string;
  quote: string;
  dex: (typeof DEXES)[number];
  createdAt: number;
  name: string;
  slice: string;
}

async function main() {
  // Snapshot time S is fixed on the first run so cached megafilter URLs (relative hours) stay identical.
  // Full cohort (phase 2) has its own snapshot; the preliminary Dec 2 snapshot stays in run.json.
  const runKey = RUN === "prelim" ? "private/work/run.json" : `private/work/run-${RUN}.json`;
  let run = await getJSON<{ snapshotAt: number; startedAt: string }>(storage, runKey);
  if (!run) {
    run = { snapshotAt: nowSec(), startedAt: new Date().toISOString() };
    await putJSON(storage, runKey, run);
  }
  const S = run.snapshotAt;
  // Time-sensitive reads (vitals, top traders, day candles) older than one hour before the snapshot are refetched.
  const fresh = () => nowSec() - (S - 3600);
  const manifest: Record<string, string> = {};
  let lastKeyCheck = 0;
  const keyGuard = async () => {
    if (cg.calls - lastKeyCheck < 500) return;
    lastKeyCheck = cg.calls;
    const k = (await cg.get("/key", { noCache: true })).body;
    const rem = Number(k?.current_remaining_monthly_calls ?? 0);
    console.log(`  [key] account used ${k?.current_total_monthly_calls}, remaining ${rem}; morgue calls this run ${cg.calls}`);
    await putJSON(storage, "private/work/key-last.json", { at: new Date().toISOString(), used: k?.current_total_monthly_calls, remaining: rem, monthlyCredit: k?.monthly_call_credit });
    if (rem && rem < 100000) {
      console.log("  [key] remaining under 20% of the month: stopping");
      process.exit(3);
    }
  };
  const cg = makeClient(`${RUN}-` + new Date().toISOString().slice(0, 16));
  console.log(`Snapshot S = ${iso(S)}; sampling every ${EVERY} days, ${iso(FROM).slice(0, 10)} to ${iso(TO).slice(0, 10)}`);

  const key0 = await cg.get("/key", { noCache: true });
  console.log("key before:", JSON.stringify(key0.body).slice(0, 200));

  // ---------- A. enumerate ----------
  const days: number[] = [];
  for (let d = FROM; d <= TO; d += EVERY * DAY) days.push(d);
  const pools = new Map<string, PoolRow>();
  const notAdmitted: Record<string, number> = { "quote not SOL/USDC/USDT": 0, "base is SOL, a stablecoin, an LST or a major": 0 };
  let enumerated = 0;
  const sliceCounts: Record<string, number> = {};
  await pool(
    days.flatMap((d) => DEXES.map((dex) => ({ d, dex }))),
    4,
    async ({ d, dex }) => {
      const hMin = Math.floor((S - (d + DAY)) / 3600);
      const hMax = Math.ceil((S - d) / 3600);
      const slice = iso(d).slice(0, 10);
      for (let page = 1; page <= PAGES; page++) {
        const q = new URLSearchParams({
          networks: "solana",
          dexes: dex,
          sort: "pool_created_at_desc",
          pool_created_hour_min: String(hMin),
          pool_created_hour_max: String(hMax),
          holder_count_min: String(HOLDERS),
          page: String(page),
        });
        const r = await cg.get(`/onchain/pools/megafilter?${q}`);
        const data: any[] = r.body?.data ?? [];
        for (const p of data) {
          const a = p.attributes;
          const created = Math.floor(Date.parse(a.pool_created_at) / 1000);
          if (created < d || created >= d + DAY) continue;
          enumerated++;
          sliceCounts[`${slice} ${dex}`] = (sliceCounts[`${slice} ${dex}`] ?? 0) + 1;
          const base = mintOf(p.relationships?.base_token?.data?.id);
          const quote = mintOf(p.relationships?.quote_token?.data?.id);
          if (!QUOTES.has(quote)) {
            notAdmitted["quote not SOL/USDC/USDT"]++;
            continue;
          }
          if (MAJORS.has(base)) {
            notAdmitted["base is SOL, a stablecoin, an LST or a major"]++;
            continue;
          }
          pools.set(a.address, { pool: a.address, mint: base, quote, dex, createdAt: created, name: a.name, slice });
        }
        if (data.length < 20) break;
      }
    },
  );
  // one primary pool per mint: the earliest created enumerated pool
  const byMint = new Map<string, PoolRow>();
  for (const p of pools.values()) {
    const cur = byMint.get(p.mint);
    if (!cur || p.createdAt < cur.createdAt) byMint.set(p.mint, p);
  }
  console.log(`A. ${enumerated} pools in ${days.length} days x 2 DEXes, ${pools.size} admitted pools, ${byMint.size} tokens. calls=${cg.calls}`);

  // the roster is what the daily refresh walks: one primary pool per cohort token
  await putJSON(storage, `private/work/roster-${RUN}.json`, { snapshotAt: S, tokens: [...byMint.values()] });
  if (args.roster) {
    console.log(`roster written: ${byMint.size} tokens`);
    return;
  }

  // ---------- B. token vitals ----------
  const mints = [...byMint.keys()];
  const vitals = new Map<string, any>();
  const batches: string[][] = [];
  for (let i = 0; i < mints.length; i += 30) batches.push(mints.slice(i, i + 30));
  await pool(batches, 4, async (b) => {
    const r = await cg.get(`/onchain/networks/solana/tokens/multi/${b.join(",")}?include_inactive_source=true&include=top_pools`, { maxAgeSec: fresh() });
    await keyGuard();
    for (const t of r.body?.data ?? []) vitals.set(t.attributes.address, t.attributes);
  });
  const candidates = mints.filter((m) => {
    const v = vitals.get(m);
    if (!v) return false;
    const res = num(v.total_reserve_in_usd);
    return res == null || res < T.deadQuietReserveUsd;
  });
  console.log(`B. vitals for ${vitals.size}; ${candidates.length} with reserve < $${T.deadQuietReserveUsd}. calls=${cg.calls}`);

  // ---------- C. notability by money in (top 50 traders) ----------
  const tt = new Map<string, any>();
  let emptyTT = 0;
  await pool(candidates, 4, async (m) => {
    const r = await cg.get(`/onchain/networks/solana/tokens/${m}/top_traders?traders=max&include_address_label=true`, { maxAgeSec: fresh() });
    await keyGuard();
    tt.set(m, r.body);
    const l = traders(r.body);
    if (!l || !l.length) emptyTT++;
  });
  // v1.1 notability counts only wallets that are not round-trip volume, so tokens that pass on round-trip money alone are not examined
  const moneyAll = candidates.filter((m) => {
    const l = traders(tt.get(m));
    return l && l.reduce((a, t) => a + t.buyUsd, 0) >= T.notableMoneyInUsd;
  });
  const notableMoney = moneyAll.filter((m) => traders(tt.get(m))!.filter((t) => !isRoundTrip(t)).reduce((a, t) => a + t.buyUsd, 0) >= T.notableMoneyInUsd);
  console.log(`C. top traders for ${candidates.length} (${emptyTT} empty); ${notableMoney.length} with money in >= $${T.notableMoneyInUsd}. calls=${cg.calls}`);

  // SOL daily closes for the SOL-drawdown condition
  const solR = await cg.get(`/coins/solana/market_chart?vs_currency=usd&days=240&interval=daily`, { maxAgeSec: 2 * DAY });
  const solDaily: Record<number, number> = {};
  for (const [t, p] of solR.body?.prices ?? []) solDaily[Math.floor(t / 1000 / DAY)] = p;

  // ---------- D + E. day candles, death test, full examination ----------
  let examined = 0,
    alive = 0;
  const funnel = { enumerated, admittedPools: pools.size, tokens: byMint.size, vitals: vitals.size, reserveUnder5k: candidates.length, topTradersEmpty: emptyTT, moneyIn25kAllWallets: moneyAll.length, moneyIn25k: notableMoney.length, deadConfirmed: 0, examined: 0 };
  await pool(notableMoney, 4, async (m) => {
    await keyGuard();
    const { stage, evidence } = await examineToken(cg, S, solDaily, byMint.get(m)!, vitals.get(m), tt.get(m), { maxAgeSec: fresh() });
    if (stage === "alive") {
      alive++;
      manifest[m] = "alive";
      return;
    }
    funnel.deadConfirmed++;
    await putJSON(storage, `private/evidence/${m}.json`, { ...evidence, solDaily, _stage: stage });
    manifest[m] = stage;
    if (stage === "examined") {
      examined++;
      funnel.examined++;
      if (examined % 25 === 0) console.log(`  examined ${examined} (alive ${alive}) calls=${cg.calls}`);
    }
  });

  const key1 = await cg.get("/key", { noCache: true });
  await putJSON(storage, `private/work/manifest-${RUN}.json`, { snapshotAt: S, run: RUN, stages: manifest });
  await putJSON(storage, "private/work/funnel.json", { ...funnel, alive, sliceCounts, notAdmitted, days: days.map((d) => iso(d).slice(0, 10)), snapshotAt: S, holderMin: HOLDERS, pages: PAGES }, true);
  console.log(`E. dead ${funnel.deadConfirmed}, examined (notable) ${examined}, alive ${alive}`);
  console.log(`Calls this run: ${cg.calls} (cache hits ${cg.cacheHits}).`);
  console.log("key after:", JSON.stringify(key1.body).slice(0, 200));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
