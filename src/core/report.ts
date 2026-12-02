/**
 * Report statistics (SPEC §6.1) computed from the derived dataset only. Pure functions.
 * Cause fractions = sum of individual posteriors (undetermined cases count to U), 95% intervals from a
 * seeded bootstrap over tokens (2,000 resamples).
 */
import type { CauseCode, Origin, VerdictCode } from "./causes";
import type { CaseFile } from "./types";

export interface Interval {
  value: number;
  lo: number;
  hi: number;
}

export interface Report {
  version: string;
  preliminary: boolean;
  rules: string;
  generatedAt: number;
  snapshotAt: number;
  cohort: { born: [string, string]; sampledDays: number; dexes: string[]; holderPrefilter: number };
  funnel: Record<string, any>;
  n: { admitted: number; pending: number; analysed: number };
  status: { probable: number; possible: number; undetermined: number };
  csmf: Record<VerdictCode, Interval>;
  byOrigin: { origin: Origin; n: number; csmf: Record<VerdictCode, Interval> }[];
  mechanisms: Record<string, number>;
  profits: {
    moneyIn: number;
    moneyOut: number;
    profit: number;
    loss: number;
    backPer100: Interval;
    zeroBuyShare: Interval;
    earlyShare: Interval;
    developerShare: Interval;
    medianTopTake: number;
    medianTopShare: number;
    /** Money in from round-trip wallets: 20+ buys and 20+ sells, buy and sell totals within 3%. Typical of volume bots. */
    roundTripIn: number;
    roundTripCases: number;
    backPer100NoRoundTrip: Interval;
  };
  speed: {
    pumpfunN: number;
    minutesAfterGraduation: { median: number | null; q1: number | null; q3: number | null; within10: number; within60: number; n: number };
    ageMedianHoursByCause: Partial<Record<VerdictCode, { median: number; n: number }>>;
    ageBuckets: { label: string; n: number }[];
  };
  hours: number[];
  weekly: { week: number; deaths: number; byFamily: Record<string, number>; sol: number | null }[];
  repeatDevelopers: { addresses: number; deaths: number; maxDeaths: number; shared3: number };
  leftBehind: { holdersAtDeath: number; casesWithHolders: number; rentSolEstimate: number };
  dust: { lastTradeAfterBreath14d: number; n: number };
}

export const CODES: VerdictCode[] = ["W1", "W2", "P", "D", "E", "S", "F", "U"];
const CAUSES: CauseCode[] = ["W1", "W2", "P", "D", "E", "S", "F"];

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

function quantile(sorted: number[], q: number) {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i),
    hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** contribution vector of one case to the cause fractions */
export function contribution(c: Pick<CaseFile, "verdict">): Record<VerdictCode, number> {
  const out = Object.fromEntries(CODES.map((k) => [k, 0])) as Record<VerdictCode, number>;
  if (c.verdict.status === "undetermined") {
    out.U = 1;
    return out;
  }
  let s = 0;
  for (const k of CAUSES) s += c.verdict.posterior[k] ?? 0;
  for (const k of CAUSES) out[k] = s > 0 ? (c.verdict.posterior[k] ?? 0) / s : 0;
  return out;
}

export function csmf(cases: Pick<CaseFile, "verdict">[], B = 2000, seed = 20261202): Record<VerdictCode, Interval> {
  const vecs = cases.map(contribution);
  const n = vecs.length;
  const point = Object.fromEntries(CODES.map((k) => [k, n ? vecs.reduce((a, v) => a + v[k], 0) / n : 0])) as Record<VerdictCode, number>;
  const r = rng(seed);
  const boots: Record<VerdictCode, number[]> = Object.fromEntries(CODES.map((k) => [k, [] as number[]])) as any;
  for (let b = 0; b < B && n; b++) {
    const acc = Object.fromEntries(CODES.map((k) => [k, 0])) as Record<VerdictCode, number>;
    for (let i = 0; i < n; i++) {
      const v = vecs[Math.floor(r() * n)];
      for (const k of CODES) acc[k] += v[k];
    }
    for (const k of CODES) boots[k].push(acc[k] / n);
  }
  const out = {} as Record<VerdictCode, Interval>;
  for (const k of CODES) {
    const s = boots[k].sort((a, b) => a - b);
    out[k] = { value: point[k], lo: n ? quantile(s, 0.025) : 0, hi: n ? quantile(s, 0.975) : 0 };
  }
  return out;
}

/** ratio of sums with a bootstrap interval over cases */
export function ratio(num: number[], den: number[], B = 2000, seed = 7): Interval {
  const n = num.length;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const value = sum(den) > 0 ? sum(num) / sum(den) : 0;
  const r = rng(seed);
  const s: number[] = [];
  for (let b = 0; b < B && n; b++) {
    let a = 0,
      d = 0;
    for (let i = 0; i < n; i++) {
      const j = Math.floor(r() * n);
      a += num[j];
      d += den[j];
    }
    s.push(d > 0 ? a / d : 0);
  }
  s.sort((x, y) => x - y);
  return { value, lo: n ? quantile(s, 0.025) : 0, hi: n ? quantile(s, 0.975) : 0 };
}

export function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? quantile(s, 0.5) : null;
}
export function q(xs: number[], p: number) {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? quantile(s, p) : null;
}

export function family(code: VerdictCode) {
  return code === "W1" || code === "W2" ? "W" : code;
}

/** A wallet that bought and sold nearly equal amounts many times: volume, not investment. */
export function isRoundTrip(w: { buyCount: number; sellCount: number; buyUsd: number; sellUsd: number }) {
  return w.buyCount >= 20 && w.sellCount >= 20 && Math.abs(w.buyUsd - w.sellUsd) <= 0.03 * Math.max(w.buyUsd, w.sellUsd);
}
