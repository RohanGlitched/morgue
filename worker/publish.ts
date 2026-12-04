/**
 * Computes the report (SPEC §6.1) from the derived case files and writes data/public/v1/report.json.
 * Every figure on the report page comes from this file. No network calls.
 */
import { RULES_VERSION, type Origin, type VerdictCode } from "../src/core/causes";
import { CODES, csmf, family, median, q, ratio, isRoundTrip, type Report } from "../src/core/report";
import { rng, wilson, quantile } from "../src/core/stats";
import { CAUSES } from "../src/core/causes";
import { getJSON, putJSON } from "../src/core/storage";
import type { CaseFile } from "../src/core/types";
import { storage } from "./lib";
import { v12Block } from "./v12-stats";

const WEEK = 7 * 86400;

async function main() {
  const idx = await getJSON<{ cases: { mint: string }[]; snapshotAt: number }>(storage, "public/v1/index.json");
  if (!idx) throw new Error("run worker/classify.ts first");
  const funnel = (await getJSON<any>(storage, "public/v1/funnel.json")) ?? {};
  const all: CaseFile[] = [];
  for (const r of idx.cases) {
    const c = await getJSON<CaseFile>(storage, `public/v1/cases/${r.mint}.json`);
    if (c) all.push(c);
  }
  const isFull = (await getJSON<any>(storage, "private/work/manifest-full.json")) != null;
  const cases = all.filter((c) => !c.pending);
  const status = { probable: 0, possible: 0, undetermined: 0 };
  for (const c of cases) status[c.verdict.status]++;

  const origins: Origin[] = ["pumpfun", "pumpswap-manual", "damm-launchpad", "damm-other"];
  const byOrigin = origins
    .map((o) => {
      const cs = cases.filter((c) => c.origin === o);
      return { origin: o, n: cs.length, csmf: csmf(cs, 2000, 11 + o.length) };
    })
    .filter((x) => x.n > 0);

  const mechanisms: Record<string, number> = {};
  for (const c of cases) mechanisms[c.mechanism] = (mechanisms[c.mechanism] ?? 0) + 1;

  // profits (all among the 50 largest traders; lower bounds)
  const withT = cases.filter((c) => c.money.traders > 0);
  const zb = withT.map((c) => c.wallets.filter((w) => w.realized > 0 && w.buyCount === 0).reduce((a, w) => a + w.realized, 0));
  const early = withT.map((c) => c.wallets.filter((w) => w.realized > 0 && !w.roundTrip && w.tags.some((t) => t.startsWith("Average buy under"))).reduce((a, w) => a + w.realized, 0));
  const dev = withT.map((c) => c.wallets.filter((w) => w.realized > 0 && c.developer.address && w.address === c.developer.address).reduce((a, w) => a + w.realized, 0));
  const prof = withT.map((c) => c.money.profit);
  const rtIn = withT.map((c) => c.wallets.filter(isRoundTrip).reduce((a, w) => a + w.buyUsd, 0));
  const topTakes = withT.map((c) => Math.max(0, ...c.wallets.map((w) => w.realized)));
  const topShares = withT.filter((c) => c.money.profit > 0).map((c) => Math.max(...c.wallets.map((w) => w.realized)) / c.money.profit);

  // speed
  const pf = cases.filter((c) => c.origin === "pumpfun");
  const mag = pf.filter((c) => c.graduatedAt != null && c.collapseAt != null && c.t90Min != null && c.t90Min <= 1440).map((c) => (c.collapseAt! - c.graduatedAt!) / 60).filter((m) => m >= 0);
  const ageBy: Report["speed"]["ageMedianHoursByCause"] = {};
  for (const k of CODES) {
    const xs = cases.filter((c) => c.verdict.code === k).map((c) => c.ageAtDeathHours);
    if (xs.length) ageBy[k] = { median: Math.round((median(xs) ?? 0) * 10) / 10, n: xs.length };
  }
  const buckets: [string, number, number][] = [
    ["Under 1 hour", 0, 1],
    ["1 to 24 hours", 1, 24],
    ["1 to 7 days", 24, 168],
    ["1 to 4 weeks", 168, 672],
    ["Over 4 weeks", 672, Infinity],
  ];
  const ageBuckets = buckets.map(([label, a, b]) => ({ label, n: cases.filter((c) => c.ageAtDeathHours >= a && c.ageAtDeathHours < b).length }));

  // hour of day (UTC) of death
  const hours = new Array(24).fill(0);
  // Only deaths timed to the minute: a death read from daily candles lands on 00:00 UTC by construction.
  for (const c of cases) if (c.diedBasis.startsWith("First minute")) hours[new Date(c.diedAt * 1000).getUTCHours()]++;

  // weekly deaths with SOL close
  const sol = (await getJSON<any>(storage, "private/work/sol.json")) as Record<string, number> | null;
  const first = Math.min(...cases.map((c) => c.diedAt));
  const w0 = Math.floor(first / WEEK) * WEEK;
  const weekly: Report["weekly"] = [];
  for (let w = w0; w <= idx.snapshotAt; w += WEEK) {
    const cs = cases.filter((c) => c.diedAt >= w && c.diedAt < w + WEEK);
    const byFamily: Record<string, number> = {};
    for (const c of cs) byFamily[family(c.verdict.code)] = (byFamily[family(c.verdict.code)] ?? 0) + 1;
    const d = Math.floor((w + WEEK - 1) / 86400);
    weekly.push({ week: w, deaths: cs.length, byFamily, sol: sol?.[String(d)] ?? null });
  }

  // repeat developer addresses (within this register)
  const devDeaths = new Map<string, number>();
  for (const c of cases) if (c.developer.address) devDeaths.set(c.developer.address, (devDeaths.get(c.developer.address) ?? 0) + 1);
  const rep = [...devDeaths.entries()].filter(([, n]) => n >= 3);

  // left behind: holders at death, and rent measured from the accounts that still exist (worker/rent.ts)
  const withH = cases.filter((c) => c.holders.atDeath != null);
  const rentFile = await getJSON<any>(storage, "public/v1/rent.json");
  const keepMints = new Set(cases.map((c) => c.mint));
  const rentRows = Object.entries<any>(rentFile?.perMint ?? {}).filter(([m]) => keepMints.has(m)).map(([, v]) => v);
  const rent = rentFile
    ? {
        method: rentFile.method as string,
        measuredAt: rentFile.measuredAt as string,
        mintsMeasured: rentRows.length,
        accountsOpen: rentRows.reduce((a, v) => a + v.accounts, 0),
        emptyAccountsOpen: rentRows.reduce((a, v) => a + v.empty, 0),
        lamports: rentRows.reduce((a, v) => a + v.lamports, 0),
        sol: rentRows.reduce((a, v) => a + v.lamports, 0) / 1e9,
        accountsToken2022: rentRows.reduce((a, v) => a + v.t22, 0),
        accountsSpl: rentRows.reduce((a, v) => a + v.spl, 0),
        medianLamportsPerAccount: median(rentRows.filter((v) => v.accounts > 0).map((v) => v.lamports / v.accounts)),
      }
    : null;

  const perAcct = rentRows.filter((v) => v.accounts > 0).map((v) => v.lamports / v.accounts / 1e9).sort((a, b) => a - b);
  const rentPerAccountSol = perAcct.length ? { median: quantile(perAcct, 0.5), p10: quantile(perAcct, 0.1), p90: quantile(perAcct, 0.9), note: "SOL per open token account, measured from actual lamports per token (not assumed)" } : null;
  const dustN = cases.filter((c) => c.lastTradeAt != null && c.lastBreathAt != null && c.lastTradeAt - c.lastBreathAt > 14 * 86400).length;


  // ---------- v1.1 findings blocks (every share carries n and a Wilson or bootstrap 95% interval) ----------
  const W = (k: number, n: number) => ({ ...wilson(k, n), k });
  const byCode: Record<string, number> = {};
  for (const c of cases) byCode[c.verdict.code] = (byCode[c.verdict.code] ?? 0) + 1;
  const originSplit = origins
    .map((o) => {
      const cs = cases.filter((c) => c.origin === o);
      const codes: Record<string, number> = {};
      for (const c of cs) codes[c.verdict.code] = (codes[c.verdict.code] ?? 0) + 1;
      return { origin: o, n: cs.length, withdrawn: W(cs.filter((c) => c.verdict.code === "W1" || c.verdict.code === "W2").length, cs.length), removalEventRecorded: W(cs.filter((c) => c.removals.count > 0).length, cs.length), byCode: codes };
    })
    .filter((x) => x.n > 0);
  const zeroBuy = {
    casesWithTraders: withT.length,
    majorityZeroBuy: W(withT.filter((c) => c.shares.zeroBuy != null && c.shares.zeroBuy >= 0.5).length, withT.length),
    preHeldVerdict: W(byCode.P ?? 0, cases.length),
    profitShare: ratio(zb, prof, 2000, 4),
    medianTopTake: Math.round(median(topTakes) ?? 0),
  };
  const allBuckets: [string, number, number][] = [...buckets];
  const bucketsFor = (cs: CaseFile[]) => allBuckets.map(([label, a, b]) => ({ label, n: cs.filter((c) => c.ageAtDeathHours >= a && c.ageAtDeathHours < b).length }));
  const ttdBy: NonNullable<Report["timeToDeath"]>["byCause"] = {};
  for (const k of CODES) {
    const cs = cases.filter((c) => c.verdict.code === k);
    if (!cs.length) continue;
    const hrs = cs.map((c) => c.ageAtDeathHours);
    ttdBy[k] = { n: cs.length, medianHours: median(hrs), q1: q(hrs, 0.25), q3: q(hrs, 0.75), buckets: bucketsFor(cs) };
  }
  const timeToDeath = { overall: bucketsFor(cases), medianHours: median(cases.map((c) => c.ageAtDeathHours)), byCause: ttdBy, afterGraduationMin: { median: median(mag), q1: q(mag, 0.25), q3: q(mag, 0.75), within10: mag.filter((m) => m <= 10).length, within60: mag.filter((m) => m <= 60).length, n: mag.length } };

  // population-level excess mortality in SOL drawdown weeks (descriptive; deaths are of notable tokens only, so counts follow launches too)
  const DD = -0.1;
  const dayIdx = (t: number) => Math.floor(t / 86400);
  const dd0 = dayIdx(new Date("2026-05-16T00:00:00Z").getTime() / 1000);
  const ddEnd = dayIdx(idx.snapshotAt) - 3; // leave out the last 3 days (72 h hold)
  const deathsPerDay = new Map<number, number>();
  const birthsPerDay = new Map<number, number>();
  for (const c of cases) {
    deathsPerDay.set(dayIdx(c.diedAt), (deathsPerDay.get(dayIdx(c.diedAt)) ?? 0) + 1);
    birthsPerDay.set(dayIdx(c.bornAt), (birthsPerDay.get(dayIdx(c.bornAt)) ?? 0) + 1);
  }
  const sumDays = (m: Map<number, number>, a: number, b: number) => {
    let s2 = 0;
    for (let d = a; d < b; d++) s2 += m.get(d) ?? 0;
    return s2;
  };
  const solAt = (d: number) => (sol ? sol[String(d)] ?? sol[String(d - 1)] ?? null : null);
  const exWeeks: any[] = [];
  for (let d = dd0 + 28; d + 7 <= ddEnd; d += 7) {
    const obs = sumDays(deathsPerDay, d, d + 7);
    const exp = (sumDays(deathsPerDay, d - 28, d) / 28) * 7;
    const births = sumDays(birthsPerDay, d, d + 7);
    const a = solAt(d - 1), b = solAt(d + 6);
    const ret = a && b ? b / a - 1 : null;
    exWeeks.push({ week: d * 86400, deaths: obs, expected: Math.round(exp * 10) / 10, births, solReturn: ret, drawdown: ret != null && ret <= DD });
  }
  const pooled = (ws: any[], seed: number) => {
    if (!ws.length) return null;
    const val = ws.reduce((a, w) => a + w.deaths, 0) / Math.max(1e-9, ws.reduce((a, w) => a + w.expected, 0));
    const r = rng(seed);
    const bs: number[] = [];
    for (let i = 0; i < 2000; i++) {
      let o = 0, e = 0;
      for (let j = 0; j < ws.length; j++) {
        const w = ws[Math.floor(r() * ws.length)];
        o += w.deaths;
        e += w.expected;
      }
      bs.push(e > 0 ? o / e : 0);
    }
    bs.sort((x, y) => x - y);
    return { ratio: val, lo: quantile(bs, 0.025), hi: quantile(bs, 0.975), weeks: ws.length };
  };
  const ddWeeks = exWeeks.filter((w) => w.drawdown);
  const otherWeeks = exWeeks.filter((w) => !w.drawdown && w.solReturn != null);
  const excess = {
    definition: `Deaths in a calendar week against the mean of the 28 days before it, in weeks when SOL fell ${Math.abs(DD) * 100}% or more over the week, against all other weeks. The threshold was fixed before the full cohort was read. Counts are deaths of notable tokens, which also depend on how many were launched.`,
    drawdownThreshold: DD,
    weeks: exWeeks,
    drawdown: pooled(ddWeeks, 31),
    other: pooled(otherWeeks, 32),
    deathsPerBirth: { drawdown: ddWeeks.reduce((a, w) => a + w.deaths, 0) / Math.max(1, ddWeeks.reduce((a, w) => a + w.births, 0)), other: otherWeeks.reduce((a, w) => a + w.deaths, 0) / Math.max(1, otherWeeks.reduce((a, w) => a + w.births, 0)) },
    caveat: ddWeeks.length < 4 ? `Only ${ddWeeks.length} drawdown weeks in the window: treat the interval as the main message.` : "Observational: a drawdown week can also be a week of fewer launches or of one large event.",
  };
  const rtWallets = cases.reduce((a, c) => a + c.wallets.filter((w) => w.roundTrip).length, 0);
  const rtMoney = cases.reduce((a, c) => a + c.wallets.filter((w) => w.roundTrip).reduce((b, w) => b + w.buyUsd, 0), 0);
  const allIn = withT.reduce((a, c) => a + c.money.in, 0) + rtMoney;
  const roundTrip = { walletsExcluded: rtWallets, moneyInExcluded: rtMoney, shareOfAllMoneyIn: allIn ? rtMoney / allIn : 0, casesOverHalf: withT.filter((c) => c.wallets.filter((w) => w.roundTrip).reduce((a, w) => a + w.buyUsd, 0) > 0.5 * (c.money.in + c.wallets.filter((w) => w.roundTrip).reduce((a, w) => a + w.buyUsd, 0))).length };

  const report: Report = {
    version: isFull ? "1.2" : "1.2-preliminary",
    preliminary: !isFull,
    rules: RULES_VERSION,
    generatedAt: Math.floor(Date.now() / 1000),
    snapshotAt: idx.snapshotAt,
    cohort: { born: ["2026-05-16", "2026-11-15"], sampledDays: (funnel.days ?? []).length, dexes: ["PumpSwap", "Meteora DAMM v2"], holderPrefilter: funnel.holderMin ?? 300 },
    funnel,
    n: { admitted: all.length, pending: all.length - cases.length, analysed: cases.length },
    status,
    csmf: csmf(cases),
    byOrigin,
    mechanisms,
    profits: {
      moneyIn: withT.reduce((a, c) => a + c.money.in, 0),
      moneyOut: withT.reduce((a, c) => a + c.money.out, 0),
      profit: withT.reduce((a, c) => a + c.money.profit, 0),
      loss: withT.reduce((a, c) => a + c.money.loss, 0),
      backPer100: ratio(withT.map((c) => c.money.out * 100), withT.map((c) => c.money.in), 2000, 3),
      roundTripIn: rtIn.reduce((a, b) => a + b, 0),
      roundTripCases: withT.filter((c, i) => rtIn[i] > 0.5 * c.money.in).length,
      scope: "Among each token's 50 most profitable wallets (round-trip wallets removed). Selected as winners by construction: losing wallets are not in this sample, so money out above money in is expected and is not a payout rate for holders.",
      zeroBuyShare: ratio(zb, prof, 2000, 4),
      earlyShare: ratio(early, prof, 2000, 5),
      developerShare: ratio(dev, prof, 2000, 6),
      medianTopTake: Math.round(median(topTakes) ?? 0),
      medianTopShare: median(topShares) ?? 0,
    },
    speed: {
      pumpfunN: pf.length,
      minutesAfterGraduation: { median: median(mag), q1: q(mag, 0.25), q3: q(mag, 0.75), within10: mag.filter((m) => m <= 10).length, within60: mag.filter((m) => m <= 60).length, n: mag.length },
      ageMedianHoursByCause: ageBy,
      ageBuckets,
    },
    hours,
    weekly,
    repeatDevelopers: { addresses: rep.length, deaths: rep.reduce((a, [, n]) => a + n, 0), maxDeaths: Math.max(0, ...devDeaths.values()), shared3: cases.filter((c) => c.conditions.includes("X5")).length },
    leftBehind: { holdersAtDeath: withH.reduce((a, c) => a + (c.holders.atDeath ?? 0), 0), casesWithHolders: withH.length, rentSol: rent?.sol ?? null, rentSolEstimate: withH.reduce((a, c) => a + (c.holders.atDeath ?? 0), 0) * 2_039_280 / 1e9, rent, rentPerAccountSol, rentPairing: rent ? `${rent.accountsOpen.toLocaleString("en-US")} token accounts are open today for these mints (${rent.emptyAccountsOpen.toLocaleString("en-US")} empty); together they hold ${rent.sol.toFixed(0)} SOL of rent. This is not the number of holders at death.` : null },
    dust: { lastTradeAfterBreath14d: dustN, n: cases.length },
    counts: { n: cases.length, byCode, byStatus: status },
    originSplit,
    zeroBuy,
    timeToDeath,
    excess,
    roundTrip,
    v12: v12Block(cases, hours, idx.snapshotAt),
    removalSummary: (() => {
      const any = cases.filter((c) => c.removals.count > 0);
      const read = any.filter((c) => c.removals.shareBefore != null);
      const emptied = cases.filter((c) => c.mechanism === "drained");
      const labelled = cases.filter((c) => c.verdict.code === "W1" || c.verdict.code === "W2");
      const byLabel: Record<string, number> = {};
      for (const c of emptied) byLabel[c.verdict.code] = (byLabel[c.verdict.code] ?? 0) + 1;
      const months = [...new Set(cases.map((c) => new Date(c.bornAt * 1000).toISOString().slice(0, 7)))].sort();
      const sh = read.map((c) => c.removals.shareBefore as number).sort((a, b) => a - b);
      return {
        label: "Liquidity removals: three different counts, one table (rules v1.2 as amended Dec 4)",
        n: cases.length,
        labelledLiquidityRemoved: W(labelled.length, cases.length),
        anyRecordedRemoval: W(any.length, cases.length),
        poolsEmptiedByWithdrawals: { ...W(emptied.length, cases.length), byLabel, note: "The pool is empty today and a removal was the largest event. This is the mechanism label, measured against today's pool; the share actually taken at the time of the removal is below." },
        shareAtRemoval: {
          note: "Share of the pool's quote reserve taken by the largest removal group, measured against the reserve just before it, read from the removal transactions on a public Solana RPC. Earlier versions divided by today's empty pool and overstated it.",
          read: read.length,
          notReadable: any.length - read.length,
          halfOrMore: W(read.filter((c) => (c.removals.shareBefore as number) >= 0.5).length, read.length),
          median: sh.length ? sh[Math.floor(sh.length / 2)] : null,
          q25: sh.length ? sh[Math.floor(sh.length * 0.25)] : null,
          q75: sh.length ? sh[Math.floor(sh.length * 0.75)] : null,
        },
        pullAndSell: {
          definition: "The removing wallet sold $500 or more into the pool within 60 seconds of removing liquidity (pulled part of the pool and sold the withdrawn tokens). Read from the trades window around the collapse; null where the window does not cover the 60 seconds.",
          covered: any.filter((c) => c.removals.soldWithin60s != null).length,
          met: any.filter((c) => c.removals.soldWithin60s === true).length,
        },
        byBirthMonth: months.map((m) => {
          const cs = cases.filter((c) => new Date(c.bornAt * 1000).toISOString().slice(0, 7) === m);
          const a = cs.filter((c) => c.removals.count > 0);
          return { month: m, n: cs.length, anyRecordedRemoval: a.length, shareRead: a.filter((c) => c.removals.shareBefore != null).length, halfOrMoreAtRemoval: a.filter((c) => (c.removals.shareBefore ?? 0) >= 0.5).length, labelledLiquidityRemoved: cs.filter((c) => c.verdict.code === "W1" || c.verdict.code === "W2").length, emptiedByWithdrawals: cs.filter((c) => c.mechanism === "drained").length };
        }),
      };
    })(),
  };
  await putJSON(storage, "public/v1/report.json", report, true);

  // ---------- call ledger summary and health ----------
  const led = (await storage.get("private/ledger.jsonl")) ?? "";
  const byEndpoint: Record<string, { calls: number; ok: number }> = {};
  const norm = (u: string) =>
    u
      .split("?")[0]
      .replace(/\/tokens\/multi\/[^/]+/, "/tokens/multi/{mints}")
      .replace(/\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}/, "/tokens/{mint}")
      .replace(/\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}/, "/pools/{pool}")
      .replace(/\/wallets\/[1-9A-HJ-NP-Za-km-z]{32,44}/, "/wallets/{address}");
  let total = 0, since = "";
  for (const line of led.split(String.fromCharCode(10))) {
    if (!line) continue;
    try {
      const r = JSON.parse(line);
      total++;
      since ||= r.t;
      const k = norm(r.path);
      const e = (byEndpoint[k] ??= { calls: 0, ok: 0 });
      e.calls++;
      if (r.status === 200) e.ok++;
    } catch {
      /* skip */
    }
  }
  const monthly = (await getJSON<any>(storage, "private/work/key-last.json")) ?? null;
  await putJSON(storage, "public/v1/calls.json", { since, total, ceilingForMonth: 100000, byEndpoint, note: "Every Coingecko call the worker made, logged at request time (retries included). The site's own live lookups are not in this count." }, true);
  const prevHealth = (await getJSON<any>(storage, "public/v1/health.json")) ?? {};
  await putJSON(storage, "public/v1/health.json", { ...prevHealth, updatedAt: Math.floor(Date.now() / 1000), snapshotAt: idx.snapshotAt, rules: RULES_VERSION, cases: all.length, coingecko: { morgueCalls: total, morgueCeiling: 100000, account: monthly } }, true);
  const f = (i: { value: number; lo: number; hi: number }) => `${(i.value * 100).toFixed(1)}% (${(i.lo * 100).toFixed(1)}–${(i.hi * 100).toFixed(1)})`;
  console.log(`n analysed ${cases.length} (pending ${all.length - cases.length})`, status);
  for (const k of CODES) console.log(k, f(report.csmf[k as VerdictCode]));
  for (const o of byOrigin) console.log(o.origin, o.n, CODES.map((k) => `${k} ${(o.csmf[k].value * 100).toFixed(0)}%`).join(" "));
  console.log("back per 100", report.profits.backPer100, "zero-buy", f(report.profits.zeroBuyShare), "early", f(report.profits.earlyShare), "dev", f(report.profits.developerShare));
  console.log("speed", report.speed.minutesAfterGraduation, "mechanisms", mechanisms);
  console.log("repeat devs", report.repeatDevelopers, "left behind", report.leftBehind, "dust", report.dust);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
