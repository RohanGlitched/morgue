/**
 * Computes the report (SPEC §6.1) from the derived case files and writes data/public/v1/report.json.
 * Every figure on the report page comes from this file. No network calls.
 */
import { RULES_VERSION, type Origin, type VerdictCode } from "../src/core/causes";
import { CODES, csmf, family, median, q, ratio, isRoundTrip, type Report } from "../src/core/report";
import { getJSON, putJSON } from "../src/core/storage";
import type { CaseFile } from "../src/core/types";
import { storage } from "./lib";

const SEP3 = Date.parse("2026-09-03T00:00:00Z") / 1000;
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
  const early = withT.map((c) => c.wallets.filter((w) => w.realized > 0 && w.tags.some((t) => t.startsWith("Average buy under"))).reduce((a, w) => a + w.realized, 0));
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

  // left behind: holders at death and an estimate of rent locked in their token accounts
  const withH = cases.filter((c) => c.holders.atDeath != null);
  let rentLamports = 0;
  for (const c of withH) {
    const per = c.bornAt < SEP3 ? 2_039_280 : c.mint.endsWith("pump") ? 1_513_840 : 1_488_440;
    rentLamports += (c.holders.atDeath ?? 0) * per;
  }

  const dustN = cases.filter((c) => c.lastTradeAt != null && c.lastBreathAt != null && c.lastTradeAt - c.lastBreathAt > 14 * 86400).length;

  const report: Report = {
    version: "0.1-preliminary",
    preliminary: true,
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
      backPer100NoRoundTrip: ratio(withT.map((c) => c.wallets.filter((w) => !isRoundTrip(w)).reduce((a, w) => a + w.sellUsd, 0) * 100), withT.map((c) => c.wallets.filter((w) => !isRoundTrip(w)).reduce((a, w) => a + w.buyUsd, 0)), 2000, 4),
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
    leftBehind: { holdersAtDeath: withH.reduce((a, c) => a + (c.holders.atDeath ?? 0), 0), casesWithHolders: withH.length, rentSolEstimate: rentLamports / 1e9 },
    dust: { lastTradeAfterBreath14d: dustN, n: cases.length },
  };
  await putJSON(storage, "public/v1/report.json", report, true);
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
