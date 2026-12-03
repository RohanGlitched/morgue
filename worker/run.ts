/**
 * Morgue ingestion pipeline (stages A–E of SPEC §2.3). Fetches with the shared Coingecko client
 * (≤ 100 rpm, cached, ledgered) and writes one evidence bundle per examined token to
 * data/private/evidence/{mint}.json (private: contains Coingecko response data).
 *
 * Usage: tsx worker/run.ts [--every=7] [--from=2026-05-16] [--to=2026-11-15] [--pages=5] [--holders=300]
 * Re-runs are cheap: every response is cached by request, so only new requests cost calls.
 */
import { num } from "../src/core/cg";
import { extract, T } from "../src/core/rules/features";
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
  const notableMoney = candidates.filter((m) => {
    const l = traders(tt.get(m));
    return l && l.reduce((a, t) => a + t.buyUsd, 0) >= T.notableMoneyInUsd;
  });
  console.log(`C. top traders for ${candidates.length} (${emptyTT} empty); ${notableMoney.length} with money in >= $${T.notableMoneyInUsd}. calls=${cg.calls}`);

  // SOL daily closes for the SOL-drawdown condition
  const solR = await cg.get(`/coins/solana/market_chart?vs_currency=usd&days=240&interval=daily`, { maxAgeSec: 2 * DAY });
  const solDaily: Record<number, number> = {};
  for (const [t, p] of solR.body?.prices ?? []) solDaily[Math.floor(t / 1000 / DAY)] = p;

  // ---------- D + E. day candles, death test, full examination ----------
  let examined = 0,
    alive = 0;
  const funnel = { enumerated, admittedPools: pools.size, tokens: byMint.size, vitals: vitals.size, reserveUnder5k: candidates.length, topTradersEmpty: emptyTT, moneyIn25k: notableMoney.length, deadConfirmed: 0, examined: 0 };
  await pool(notableMoney, 4, async (m) => {
    const p = byMint.get(m)!;
    const v = vitals.get(m);
    const P = `/onchain/networks/solana/pools/${p.pool}`;
    await keyGuard();
    let day = candles((await cg.get(`${P}/ohlcv/day?limit=1000&include_empty_intervals=false`, { maxAgeSec: fresh() })).body);
    if (day.length && day[0][0] > p.createdAt + 2 * DAY && p.createdAt < S - 170 * DAY) {
      const older = candles((await cg.get(`${P}/ohlcv/day?limit=1000&include_empty_intervals=false&before_timestamp=${day[0][0]}`, { maxAgeSec: fresh() })).body);
      const seen = new Set(day.map((c) => c[0]));
      day = [...older.filter((c) => !seen.has(c[0])), ...day].sort((a, b) => a[0] - b[0]);
    }
    const lp = v.launchpad_details;
    const base: Evidence = {
      mint: m,
      symbol: v.symbol,
      name: v.name,
      decimals: v.decimals ?? null,
      imageUrl: v.image_url && v.image_url !== "missing.png" ? v.image_url : null,
      isNsfw: null,
      pool: p.pool,
      poolName: p.name,
      dex: p.dex,
      quoteMint: p.quote,
      poolCreatedAt: p.createdAt,
      snapshotAt: S,
      reserveNowUsd: num(v.total_reserve_in_usd),
      lastTradeAt: v.last_trade_timestamp ? Number(v.last_trade_timestamp) : null,
      launchpad: lp ? { completed: !!lp.completed, completedAt: lp.completed_at ? Math.floor(Date.parse(lp.completed_at) / 1000) : null, migratedPool: lp.migrated_destination_pool_address ?? null } : null,
      day,
      minute: null,
      info: null,
      holders: null,
      traders: traders(tt.get(m)),
      liq: null,
      quoteBalanceNow: null,
      windowTrades: null,
      solDaily: {},
      developerTokenCount: 0,
    };
    const f0 = extract(base);
    if (!f0.dead) {
      alive++;
      manifest[m] = "alive";
      return;
    }
    funnel.deadConfirmed++;
    // info + holders chart
    const info = (await cg.get(`/onchain/networks/solana/tokens/${m}/info`)).body?.data?.attributes;
    if (info) {
      base.info = {
        developer: info.developer_address ?? null,
        developerPct: num(info.developer_holding_percentage),
        mintAuthority: info.mint_authority ?? null,
        freezeAuthority: info.freeze_authority ?? null,
        holdersNow: info.holders?.count ?? null,
        gtScore: num(info.gt_score),
      };
      base.isNsfw = info.is_nsfw ?? null;
      if (!base.launchpad && info.launchpad_details) {
        const l = info.launchpad_details;
        base.launchpad = { completed: !!l.completed, completedAt: l.completed_at ? Math.floor(Date.parse(l.completed_at) / 1000) : null, migratedPool: l.migrated_destination_pool_address ?? null };
      }
    }
    const hc = (await cg.get(`/onchain/networks/solana/tokens/${m}/holders_chart?days=max`)).body?.data?.attributes?.token_holders_list;
    base.holders = Array.isArray(hc) ? hc.map((h: any[]) => [Math.floor(Date.parse(h[0]) / 1000), Number(h[1])] as [number, number]) : null;
    const peakH = base.holders?.length ? Math.max(...base.holders.map((h) => h[1])) : 0;
    if (peakH < T.notableHoldersPeak) {
      // not notable: keep a small stub so the funnel is reproducible, skip the expensive calls
      await putJSON(storage, `private/evidence/${m}.json`, { ...base, solDaily, _stage: "not-notable-holders" });
      manifest[m] = "not-notable-holders";
      return;
    }
    // minute candles over the 2 days starting at the peak-close day (up to 3 pages, newest first)
    const pk = day.length ? day.reduce((a, b) => (b[4] > a[4] ? b : a)) : null;
    if (pk) {
      const wStart = pk[0];
      let before = Math.min(wStart + 2 * DAY, S);
      const mins: typeof day = [];
      for (let pg = 0; pg < 3; pg++) {
        const r = candles((await cg.get(`${P}/ohlcv/minute?aggregate=1&limit=1000&include_empty_intervals=false&before_timestamp=${before}`)).body);
        if (!r.length) break;
        mins.push(...r);
        if (r[0][0] <= wStart || r.length < 1000) break;
        before = r[0][0];
      }
      const seen = new Set<number>();
      base.minute = mins.filter((c) => c[0] >= wStart - 3600 && !seen.has(c[0]) && seen.add(c[0])).sort((a, b) => a[0] - b[0]);
    }
    // liquidity events (cursor pages of 50, up to 4)
    let cursor: string | null = null;
    const evs: any[] = [];
    let tracked = true;
    let truncated = false;
    for (let pg = 0; pg < 4; pg++) {
      const r: any = await cg.get(`${P}/liquidity_events?per_page=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      if (r.body?._http_error) {
        tracked = false;
        break;
      }
      evs.push(...(r.body?.data ?? []));
      cursor = r.body?.meta?.next_cursor ?? null;
      if (!cursor) break;
      if (pg === 3) truncated = true;
    }
    base.liq = { tracked, events: liqEvents(evs), truncated };
    if (base.liq.events.some((e) => e.kind === "remove")) {
      const comp = (await cg.get(`${P}?include_composition=true`)).body?.data?.attributes;
      base.quoteBalanceNow = comp ? num(comp.quote_token_balance) : null;
    }
    // collapse-window trades for fast deaths
    const f1 = extract({ ...base, solDaily });
    if (f1.collapseAt && f1.peakAt && f1.t90Min != null && f1.t90Min <= T.rapidMin) {
      const from = f1.peakAt - 10 * 60;
      const to = f1.collapseAt + 10 * 60;
      const all: any[] = [];
      let cur: string | null = null;
      let trunc = false;
      for (let pg = 0; pg < 3; pg++) {
        const q = new URLSearchParams({ from: isoMin(from), to: isoMin(to), trade_volume_in_usd_greater_than: String(T.windowSellMinUsd), per_page: "100" });
        if (cur) q.set("cursor", cur);
        const r: any = await cg.get(`/onchain/networks/solana/tokens/${m}/trades/range?${q}`);
        if (r.body?._http_error) break;
        all.push(...(r.body?.data ?? []));
        cur = r.body?.meta?.next_cursor ?? null;
        if (!cur) break;
        if (pg === 2) trunc = true;
      }
      base.windowTrades = { from, to, trades: windowTrades(all), truncated: trunc };
    }
    await putJSON(storage, `private/evidence/${m}.json`, { ...base, solDaily, _stage: "examined" });
    manifest[m] = "examined";
    examined++;
    funnel.examined++;
    if (examined % 25 === 0) console.log(`  examined ${examined} (alive ${alive}) calls=${cg.calls}`);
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
