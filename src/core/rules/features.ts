/**
 * Rules v1, step 1: turn one token's evidence into features. Pure function, no I/O.
 * Every threshold here is published in the coroner's manual (docs/causes) and versioned with RULES_VERSION.
 */
import type { ConditionCode, Mechanism, Origin } from "../causes";
import type { Candle, Evidence, Features, Trader } from "../types";

export const T = {
  deadReserveUsd: 1000,
  deadRecentVolumeUsd: 1000,
  deadQuietReserveUsd: 5000,
  quietDays: 14,
  breathFloorUsd: 100,
  breathPeakFraction: 0.005,
  collapseFraction: 0.1,
  recoveryCeiling: 0.3,
  suddenMin: 10,
  rapidMin: 1440,
  removalWindowSec: 48 * 3600,
  removalShareMin: 0.5,
  zeroBuyShareMin: 0.5,
  devShareMin: 0.25,
  earlyShareMin: 0.6,
  earlyBuyFraction: 0.1,
  windowSellMinUsd: 500,
  stampedeSellersMin: 20,
  stampedeTopShareMax: 0.15,
  fadedTopShareMax: 0.15,
  topWindowSellerFlag: 0.25,
  graduationNearMin: 60,
  graduationImmediateMin: 10,
  solDrop: -0.15,
  devHoldingFlag: 20,
  sharedDevMin: 3,
  washRatio: 10,
  holdMinHours: 72,
  notableMoneyInUsd: 25000,
  notableHoldersPeak: 100,
  /** v1.1: a round-trip wallet has this many buys and sells with buy and sell totals within roundTripTolerance */
  roundTripMinTrades: 20,
  roundTripTolerance: 0.03,
  /** v1.2 (revised after external review, Dec 4) */
  removalMinUsd: 1000,
  removalMinPeakLiqShare: 0.1,
  repoolDays: 30,
} as const;

const DAY = 86400;

/**
 * Strict death (v1.2 sensitivity). The cohort's main "died" is a COLLAPSE: reserve under $5,000 and trading under 0.5% of the token's own
 * peak (floor $100) for 14 days. A collapsed token can still trade small amounts. The strict definition is absolute: reserve under $1,000
 * (the main test's strict arm) AND no UTC day with $100 or more of volume in the last 7 days ($100 is the main test's volume floor; 7 days
 * is half of its 14, so that one quiet week is enough to call it stopped without waiting a fortnight).
 */
export const STRICT = { reserveUsd: 1000, dailyVolumeUsd: 100, days: 7 } as const;
export function strictDeath(e: Evidence) {
  const from = e.snapshotAt - STRICT.days * 86400;
  const vols = (e.day ?? []).filter((d) => d[0] >= from - 86400 + 1).map((d) => d[5]);
  const maxDailyVolume7d = vols.length ? Math.max(...vols) : 0;
  const reserveUsd = e.reserveNowUsd ?? null;
  return { met: reserveUsd != null && reserveUsd < STRICT.reserveUsd && maxDailyVolume7d < STRICT.dailyVolumeUsd, reserveUsd, maxDailyVolume7d };
}

export function origin(e: Evidence): Origin {
  if (e.dex === "pumpswap") {
    if (e.launchpad?.completed && (e.launchpad.migratedPool === e.pool || e.mint.endsWith("pump"))) return "pumpfun";
    return "pumpswap-manual";
  }
  return e.launchpad?.completed ? "damm-launchpad" : "damm-other";
}

/** v1.1: a wallet that bought and sold nearly equal amounts many times is volume, not investment. */
export function isRoundTrip(w: { buyCount: number; sellCount: number; buyUsd: number; sellUsd: number }) {
  return (
    w.buyCount >= T.roundTripMinTrades &&
    w.sellCount >= T.roundTripMinTrades &&
    Math.abs(w.buyUsd - w.sellUsd) <= T.roundTripTolerance * Math.max(w.buyUsd, w.sellUsd)
  );
}

function sum(xs: number[]) {
  return xs.reduce((a, b) => a + b, 0);
}

/** Close-based collapse: first candle at or under 10% of the peak close after which no close exceeds 30% of it. */
export function findCollapse(c: Candle[], eligiblePeak?: (x: Candle) => boolean): { peakIdx: number; idx: number } | null {
  if (!c.length) return null;
  let peakIdx = -1;
  for (let i = 0; i < c.length; i++) {
    if (eligiblePeak && !eligiblePeak(c[i])) continue;
    if (peakIdx < 0 || c[i][4] > c[peakIdx][4]) peakIdx = i;
  }
  if (peakIdx < 0) return null;
  const pk = c[peakIdx][4];
  if (!(pk > 0)) return null;
  // suffix max of closes
  const sufMax = new Array<number>(c.length + 1).fill(0);
  for (let i = c.length - 1; i >= 0; i--) sufMax[i] = Math.max(sufMax[i + 1], c[i][4]);
  for (let j = peakIdx; j < c.length; j++) {
    if (c[j][4] <= T.collapseFraction * pk && sufMax[j] <= T.recoveryCeiling * pk) return { peakIdx, idx: j };
  }
  return null;
}

export function extract(e: Evidence): Features {
  const missing: string[] = [];
  const day = [...e.day].sort((a, b) => a[0] - b[0]);
  const peakDayVolume = day.length ? Math.max(...day.map((d) => d[5])) : 0;
  const volumeThreshold = Math.max(T.breathFloorUsd, T.breathPeakFraction * peakDayVolume);
  const breathing = day.filter((d) => d[5] >= volumeThreshold);
  const lastBreathAt = breathing.length ? breathing[breathing.length - 1][0] : day.length ? day[0][0] : null;
  const recent14Volume = sum(day.filter((d) => d[0] >= e.snapshotAt - T.quietDays * DAY).map((d) => d[5]));
  const reserve = e.reserveNowUsd;

  let dead = false;
  let deadReason = "";
  if (reserve != null && reserve < T.deadReserveUsd && recent14Volume < T.deadRecentVolumeUsd) {
    dead = true;
    deadReason = `Reserve $${reserve.toFixed(0)} across all pools and $${recent14Volume.toFixed(0)} traded in the last 14 days`;
  } else if (lastBreathAt != null && e.snapshotAt - lastBreathAt > T.quietDays * DAY && (reserve ?? 0) < T.deadQuietReserveUsd) {
    dead = true;
    deadReason = `No day with $${volumeThreshold.toFixed(0)} or more of volume in the last 14 days, reserve $${(reserve ?? 0).toFixed(0)}`;
  } else {
    deadReason = "Still trading or still holding liquidity";
  }

  // ---- collapse: minute closes first, day closes as fallback ----
  // v1.1 daily-candle rules: the snapshot's own UTC day is still open, so its close is not a close; and a peak must sit on a
  // day with real volume (a single dust trade can print a 1000x close in a thin pool).
  const openDayStart = Math.floor(e.snapshotAt / DAY) * DAY;
  const closedDay = day.filter((d) => d[0] < openDayStart);
  const realDay = closedDay.filter((d) => d[5] >= volumeThreshold);
  const peakPool = realDay.length ? realDay : closedDay.length ? closedDay : day;
  const peakDay = peakPool.length ? peakPool.reduce((a, b) => (b[4] > a[4] ? b : a)) : null;
  let peakClose: number | null = peakDay ? peakDay[4] : null;
  let peakAt: number | null = peakDay ? peakDay[0] : null;
  let collapseAt: number | null = null;
  let t90Min: number | null = null;
  const minute = e.minute ? [...e.minute].sort((a, b) => a[0] - b[0]) : null;
  let collapseByMinute = false;
  if (!minute || !minute.length) missing.push("minute candles");
  if (minute && minute.length) {
    const r = findCollapse(minute);
    const mPeak = minute.reduce((a, b) => (b[4] > a[4] ? b : a));
    // the minute window must not be contradicted by later day closes recovering past 30%
    const laterDays = day.filter((d) => d[0] > minute[minute.length - 1][0]);
    const recovered = laterDays.some((d) => d[4] > T.recoveryCeiling * mPeak[4]);
    if (mPeak[4] >= (peakClose ?? 0)) {
      peakClose = mPeak[4];
      peakAt = mPeak[0];
    }
    if (r && !recovered) {
      peakClose = minute[r.peakIdx][4];
      peakAt = minute[r.peakIdx][0];
      collapseAt = minute[r.idx][0];
      collapseByMinute = true;
      t90Min = (collapseAt - peakAt) / 60;
    }
  }
  if (collapseAt == null && closedDay.length) {
    const r = findCollapse(closedDay, (x) => x[5] >= volumeThreshold || !realDay.length);
    if (r) {
      const pk = Math.max(peakClose ?? 0, closedDay[r.peakIdx][4]);
      const j = closedDay.findIndex((d, i) => i >= r.peakIdx && d[4] <= T.collapseFraction * pk);
      if (j >= 0 && closedDay.slice(j).every((d) => d[4] <= T.recoveryCeiling * pk)) {
        collapseAt = closedDay[j][0];
        const from = peakAt ?? closedDay[r.peakIdx][0];
        const gapMin = (collapseAt - from) / 60;
        // close-to-close on daily candles: one day apart is a fall within 24 hours (rapid); anything the minute window
        // could not see is longer than the window, so it is slow.
        t90Min = gapMin <= T.rapidMin ? Math.max(gapMin, 1) : Math.max(gapMin, T.rapidMin + 1);
      }
    }
  }
  let mechanism: Mechanism = t90Min != null && t90Min <= T.suddenMin ? "sudden" : t90Min != null && t90Min <= T.rapidMin ? "rapid" : "slow";

  // ---- liquidity removals ----
  let removals = 0,
    removedUsd = 0;
  let removalShare: number | null = null;
  let removerRole: Features["removerRole"] = null;
  let remover: string | null = null;
  let largestRemovalAt: number | null = null;
  let priceFrozenAfterRemoval: boolean | null = null;
  let removalAtOrBeforeCollapse: boolean | null = null;
  let removalShareBefore: number | null = null;
  let removerSoldWithin60s: boolean | null = null;
  let removerNetWithdrawer: boolean | null = null;
  let removalSizeOk: boolean | null = null;
  let peakLiquidityUsd: number | null = null;
  const dev = e.info?.developer ?? null;
  if (!e.liq) missing.push("liquidity events");
  else if (!e.liq.tracked) missing.push("liquidity events (DEX not tracked)");
  if (e.liq?.tracked) {
    const rems = e.liq.events.filter((x) => x.kind === "remove");
    const adds = e.liq.events.filter((x) => x.kind === "add");
    removals = rems.length;
    removedUsd = sum(rems.map((x) => x.usd));
    if (rems.length) {
      const big = rems.reduce((a, b) => (b.usd > a.usd ? b : a));
      largestRemovalAt = big.t;
      const win = rems.filter((x) => big.t - x.t >= 0 && big.t - x.t <= T.removalWindowSec);
      const qWin = sum(win.map((x) => x.quoteAmount));
      const after = day.filter((d) => d[0] > big.t && d[5] >= volumeThreshold);
      priceFrozenAfterRemoval = after.length === 0;
      if (e.quoteBalanceNow != null && priceFrozenAfterRemoval && qWin + e.quoteBalanceNow > 0) {
        removalShare = qWin / (qWin + e.quoteBalanceNow);
      }
      if (e.quoteBalanceNow == null) missing.push("pool composition");
      remover = big.from;
      removalShareBefore = e.removalVault?.share ?? null;
      const wt = e.windowTrades;
      if (wt && wt.from <= big.t && wt.to >= big.t + 60) {
        removerSoldWithin60s = sum(wt.trades.filter((x) => x.kind === "sell" && x.from === big.from && x.t >= big.t && x.t <= big.t + 60).map((x) => x.usd)) >= T.windowSellMinUsd;
      }
      // v1.2 evidence for the W gates
      removalAtOrBeforeCollapse = collapseAt == null ? null : big.t <= collapseAt + 10 * 60;
      const byRemover = e.liq.events.filter((x) => x.from === big.from);
      removerNetWithdrawer = sum(byRemover.filter((x) => x.kind === "remove").map((x) => x.usd)) > sum(byRemover.filter((x) => x.kind === "add").map((x) => x.usd));
      let run = 0;
      let peakLiq = 0;
      for (const x of [...e.liq.events].sort((a, b) => a.t - b.t)) {
        run += x.kind === "add" ? x.usd : -x.usd;
        if (run > peakLiq) peakLiq = run;
      }
      peakLiquidityUsd = peakLiq > 0 ? peakLiq : null;
      const winUsd = sum(win.map((x) => x.usd));
      removalSizeOk = winUsd >= T.removalMinUsd && (peakLiq > 0 ? winUsd >= T.removalMinPeakLiqShare * peakLiq : true);
      const firstAdd = adds.length ? adds.reduce((a, b) => (b.t < a.t ? b : a)) : null;
      removerRole = remover === dev ? "developer" : firstAdd && remover === firstAdd.from ? "first-provider" : "other";
      if (
        removalShare != null &&
        removalShare >= T.removalShareMin &&
        priceFrozenAfterRemoval &&
        (collapseAt == null || collapseAt >= big.t - 10 * 60)
      ) {
        mechanism = "drained";
      }
    }
  }

  // ---- profits ----
  const allTr: Trader[] = e.traders ?? [];
  if (!e.traders || !e.traders.length) missing.push("top traders");
  // v1.1: round-trip wallets are removed from every money and profit figure and from the notability test
  const rtWallets = allTr.filter(isRoundTrip);
  const roundTripIn = sum(rtWallets.map((t) => t.buyUsd));
  const tr: Trader[] = allTr.filter((t) => !isRoundTrip(t));
  const moneyIn = sum(tr.map((t) => t.buyUsd));
  const moneyOut = sum(tr.map((t) => t.sellUsd));
  const pos = tr.filter((t) => t.realized > 0);
  const profitTaken = sum(pos.map((t) => t.realized));
  const lossTaken = -sum(tr.filter((t) => t.realized < 0).map((t) => t.realized));
  const share = (xs: Trader[]) => (profitTaken > 0 ? sum(xs.map((t) => t.realized)) / profitTaken : 0);
  const zb = pos.filter((t) => t.buyCount === 0);
  const peakForEarly = peakClose;
  const early = pos.filter((t) => t.buyCount > 0 && t.avgBuy != null && peakForEarly != null && t.avgBuy <= T.earlyBuyFraction * peakForEarly);
  const hasProfit = tr.length > 0 && profitTaken > 0;
  const zeroBuyShare = hasProfit ? share(zb) : tr.length ? 0 : null;
  const earlyShare = hasProfit ? share(early) : tr.length ? 0 : null;
  const devShare = hasProfit ? (dev ? share(pos.filter((t) => t.address === dev)) : 0) : tr.length ? 0 : null;
  const topProfitShare = hasProfit ? Math.max(...pos.map((t) => t.realized)) / profitTaken : tr.length ? 0 : null;

  // ---- collapse-window sells ----
  let windowSellers: number | null = null;
  let topWindowSellerShare: number | null = null;
  let windowSellUsd: number | null = null;
  let devWindowSellShare: number | null = null;
  if (e.windowTrades) {
    const sells = e.windowTrades.trades.filter((x) => x.kind === "sell" && x.usd >= T.windowSellMinUsd);
    const by = new Map<string, number>();
    for (const s of sells) by.set(s.from, (by.get(s.from) ?? 0) + s.usd);
    windowSellUsd = sum([...by.values()]);
    windowSellers = by.size;
    topWindowSellerShare = windowSellUsd > 0 ? Math.max(...by.values()) / windowSellUsd : 0;
    devWindowSellShare = windowSellUsd > 0 && dev ? (by.get(dev) ?? 0) / windowSellUsd : 0;
  } else if (mechanism === "sudden" || mechanism === "rapid") missing.push("collapse-window trades");

  // ---- time of death ----
  let timeOfDeathAt: number;
  let timeOfDeathBasis: string;
  if (mechanism === "drained" && largestRemovalAt != null) {
    timeOfDeathAt = largestRemovalAt;
    timeOfDeathBasis = "Largest liquidity removal";
  } else if (collapseAt != null && collapseByMinute) {
    timeOfDeathAt = collapseAt;
    timeOfDeathBasis = "First minute close at 10% of peak, never recovered";
  } else if (collapseAt != null) {
    // a daily candle is stamped at 00:00 UTC but closes at the end of the day
    timeOfDeathAt = collapseAt + DAY - 60;
    timeOfDeathBasis = "First daily close at 10% of peak, never recovered (end of that UTC day)";
  } else {
    timeOfDeathAt = (lastBreathAt ?? e.poolCreatedAt) + DAY - 60;
    timeOfDeathBasis = "Last day with real volume, end of that UTC day (last breath)";
  }
  // never before birth, never after the snapshot
  timeOfDeathAt = Math.min(Math.max(timeOfDeathAt, e.poolCreatedAt), e.snapshotAt);

  const gradAt = e.launchpad?.completedAt ?? null;
  const minutesAfterGraduation = gradAt != null && collapseAt != null ? (collapseAt - gradAt) / 60 : null;

  // ---- SOL 7 days before death ----
  let sol7d: number | null = null;
  const d0 = Math.floor(timeOfDeathAt / DAY);
  const a = e.solDaily[d0 - 7];
  const b = e.solDaily[d0];
  if (a && b) sol7d = b / a - 1;

  // ---- holders ----
  const hs = e.holders ?? [];
  if (!e.holders || !e.holders.length) missing.push("holders chart");
  const holdersPeak = hs.length ? Math.max(...hs.map((h) => h[1])) : null;
  const afterDeath = hs.filter((h) => h[0] >= timeOfDeathAt);
  const holdersAtDeath = afterDeath.length ? afterDeath[0][1] : hs.length ? hs[hs.length - 1][1] : null;

  // ---- contributing conditions ----
  const conditions: ConditionCode[] = [];
  if (sol7d != null && sol7d <= T.solDrop) conditions.push("X1");
  if (e.info?.mintAuthority === "yes") conditions.push("X2");
  if (e.info?.freezeAuthority === "yes") conditions.push("X3");
  if ((e.info?.developerPct ?? 0) >= T.devHoldingFlag) conditions.push("X4");
  if (dev && e.developerTokenCount >= T.sharedDevMin) conditions.push("X5");
  if (moneyIn > 0 && peakDayVolume >= T.washRatio * moneyIn) conditions.push("X7");
  if (minutesAfterGraduation != null && minutesAfterGraduation >= 0 && minutesAfterGraduation <= T.graduationImmediateMin) conditions.push("X8");

  // ---- exclusions ----
  let excluded: string | null = null;
  if (tr.length > 0 && tr.length < 3) excluded = "Fewer than 3 traders";
  if (e.liq?.tracked) {
    const evs = e.liq.events;
    const senders = new Set(evs.map((x) => x.from));
    const span = evs.length ? Math.max(...evs.map((x) => x.t)) - Math.min(...evs.map((x) => x.t)) : Infinity;
    if (
      evs.some((x) => x.kind === "add") &&
      evs.some((x) => x.kind === "remove") &&
      senders.size === 1 &&
      span <= T.removalWindowSec &&
      moneyIn > 0 &&
      profitTaken < 0.01 * moneyIn
    )
      excluded = "Staged pool: one wallet added and removed all liquidity within 48 hours, almost no profit taken";
  }

  const pending = e.snapshotAt - timeOfDeathAt < T.holdMinHours * 3600;

  return {
    dead,
    deadReason,
    peakDayVolume,
    volumeThreshold,
    lastBreathAt,
    recent14Volume,
    peakClose,
    peakAt,
    collapseAt,
    t90Min,
    mechanism,
    timeOfDeathAt,
    timeOfDeathBasis,
    moneyIn,
    moneyOut,
    profitTaken,
    lossTaken,
    traderCount: tr.length,
    roundTripWallets: rtWallets.length,
    roundTripIn,
    zeroBuyShare,
    zeroBuyCount: zb.length,
    earlyShare,
    devShare,
    topProfitShare,
    devWindowSellShare,
    windowSellers,
    topWindowSellerShare,
    windowSellUsd,
    removals,
    removedUsd,
    removalShare,
    removerRole,
    remover,
    largestRemovalAt,
    priceFrozenAfterRemoval,
    removalAtOrBeforeCollapse,
    removalShareBefore,
    removerSoldWithin60s,
    removerNetWithdrawer,
    removalSizeOk,
    peakLiquidityUsd,
    repooled: (() => {
      const h0 = e.holders && e.holders.length ? Math.min(...e.holders.map((h) => h[0])) : null;
      return h0 != null && e.poolCreatedAt - h0 >= T.repoolDays * DAY;
    })(),
    peakAfterDeath: peakAt != null && peakAt > timeOfDeathAt,
    minutesAfterGraduation,
    sol7d,
    holdersPeak,
    holdersAtDeath,
    ageAtDeathHours: Math.max(0, (timeOfDeathAt - e.poolCreatedAt) / 3600),
    origin: origin(e),
    conditions,
    excluded,
    pending,
    missing,
  };
}

export function isNotable(f: Pick<Features, "moneyIn" | "holdersPeak">) {
  return f.moneyIn >= T.notableMoneyInUsd && (f.holdersPeak ?? 0) >= T.notableHoldersPeak;
}
