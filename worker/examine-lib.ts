/**
 * Examination of ONE token (stages D and E of SPEC 2.3), shared by the gold-set examiner, the daily refresh and the
 * repair pass. Same calls and same evidence shape as worker/run.ts, with the v1.1 peak rule (a peak must sit on a closed
 * day with real volume) deciding which day's minute candles to fetch.
 */
import { num, type Coingecko } from "../src/core/cg";
import { extract, T } from "../src/core/rules/features";
import type { Candle, Evidence } from "../src/core/types";
import { candles, isoMin, liqEvents, traders, windowTrades } from "./lib";

const DAY = 86400;

export interface PoolRef {
  pool: string;
  mint: string;
  quote: string;
  dex: "pumpswap" | "meteora-damm-v2";
  createdAt: number;
  name: string;
}

export interface ExamineOpts {
  /** refetch time-sensitive reads older than this many seconds (undefined = cache forever) */
  maxAgeSec?: number;
  /** skip the "not notable by holders" shortcut (gold cases are examined in full) */
  full?: boolean;
}

/** v1.1 peak day: highest close among closed days with real volume. */
export function peakDayV11(day: Candle[], S: number): Candle | null {
  const open = Math.floor(S / DAY) * DAY;
  const closed = day.filter((d) => d[0] < open);
  const maxVol = day.length ? Math.max(...day.map((d) => d[5])) : 0;
  const thr = Math.max(T.breathFloorUsd, T.breathPeakFraction * maxVol);
  const real = closed.filter((d) => d[5] >= thr);
  const pool = real.length ? real : closed.length ? closed : day;
  return pool.length ? pool.reduce((a, b) => (b[4] > a[4] ? b : a)) : null;
}

export async function fetchMinuteWindow(cg: Coingecko, pool: string, wStart: number, S: number): Promise<Candle[]> {
  const P = `/onchain/networks/solana/pools/${pool}`;
  let before = Math.min(wStart + 2 * DAY, S);
  const mins: Candle[] = [];
  for (let pg = 0; pg < 3; pg++) {
    const r = candles((await cg.get(`${P}/ohlcv/minute?aggregate=1&limit=1000&include_empty_intervals=false&before_timestamp=${before}`)).body);
    if (!r.length) break;
    mins.push(...r);
    if (r[0][0] <= wStart || r.length < 1000) break;
    before = r[0][0];
  }
  const seen = new Set<number>();
  return mins.filter((c) => c[0] >= wStart - 3600 && !seen.has(c[0]) && seen.add(c[0])).sort((a, b) => a[0] - b[0]);
}

export async function examineToken(
  cg: Coingecko,
  S: number,
  solDaily: Record<number, number>,
  p: PoolRef,
  v: any,
  ttBody: any,
  o: ExamineOpts = {},
): Promise<{ stage: "alive" | "not-notable-holders" | "examined"; evidence: Evidence }> {
  const m = p.mint;
  const P = `/onchain/networks/solana/pools/${p.pool}`;
  const age = o.maxAgeSec != null ? { maxAgeSec: o.maxAgeSec } : {};
  let day = candles((await cg.get(`${P}/ohlcv/day?limit=1000&include_empty_intervals=false`, age)).body);
  if (day.length && day[0][0] > p.createdAt + 2 * DAY && p.createdAt < S - 170 * DAY) {
    const older = candles((await cg.get(`${P}/ohlcv/day?limit=1000&include_empty_intervals=false&before_timestamp=${day[0][0]}`, age)).body);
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
    traders: traders(ttBody),
    liq: null,
    quoteBalanceNow: null,
    windowTrades: null,
    solDaily,
    developerTokenCount: 0,
  };
  if (!extract(base).dead && !o.full) return { stage: "alive", evidence: base };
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
  if (peakH < T.notableHoldersPeak && !o.full) return { stage: "not-notable-holders", evidence: base };
  const pk = peakDayV11(day, S);
  if (pk) base.minute = await fetchMinuteWindow(cg, p.pool, pk[0], S);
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
  const f1 = extract(base);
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
  return { stage: "examined", evidence: base };
}
