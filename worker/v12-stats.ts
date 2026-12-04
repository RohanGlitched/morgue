/**
 * Rules v1.2 report block (revised after external review, Dec 4). Pure: takes the analysed case files and returns the `v12` object that
 * worker/publish.ts writes into report.json. No network calls.
 *  - the headline: the SPEED split (fast = a 90% fall within 24 h of the peak) with a sensitivity strip at 12/24/36/48 h
 *  - cause shares among fast deaths only; S and F are reported as patterns, not causes
 *  - cause shares by birth month (right-censoring), and for tokens at least 28 days old at the snapshot
 *  - rule uncertainty (hand-set table perturbed) and a cluster bootstrap by week of death, next to the case-level interval
 *  - hour-of-day chi-square
 */
import { CAUSE_ORDER, type VerdictCode } from "../src/core/causes";
import { csmf } from "../src/core/report";
import { CAUSE_KEYS, INDICATORS, PRIOR, allowed } from "../src/core/rules/classify";
import { rng, wilson, quantile } from "../src/core/stats";
import type { CaseFile } from "../src/core/types";

const W = (k: number, n: number) => ({ ...wilson(k, n), k });
const CODES = CAUSE_ORDER as VerdictCode[];
const DAY = 86400;

const isFast = (c: CaseFile, hours: number) => c.mechanism === "drained" || (c.t90Min != null && c.t90Min <= hours * 60);

/** hard share of each verdict code */
function shares(cs: CaseFile[]) {
  const n = cs.length;
  const out: Record<string, number> = {};
  for (const k of CODES) out[k] = n ? cs.filter((c) => c.verdict.code === k).length / n : 0;
  return out;
}

function chiSquareP(x: number, df: number) {
  // Wilson-Hilferty normal approximation for the upper tail
  const z = (Math.pow(x / df, 1 / 3) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df));
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? p : 1 - p;
}

/** perturb the hand-set priors and indicator table by log-odds noise and recompute every case's verdict from its published indicators */
function ruleUncertainty(cases: CaseFile[], draws: number, sd: number) {
  const r = rng(20261205);
  const gauss = () => {
    const u = Math.max(1e-12, r());
    const v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const logit = (p: number) => Math.log(p / (1 - p));
  const inv = (x: number) => 1 / (1 + Math.exp(-x));
  const perCode: Record<string, number[]> = {};
  for (const k of CODES) perCode[k] = [];
  for (let d = 0; d < draws; d++) {
    const prior: Record<string, number> = {};
    for (const k of CAUSE_KEYS) prior[k] = inv(logit(PRIOR[k]) + sd * gauss());
    const tab = INDICATORS.map((ind) => {
      const p: Record<string, number> = {};
      for (const k of CAUSE_KEYS) p[k] = Math.min(0.995, Math.max(0.005, inv(logit(ind.p[k]) + sd * gauss())));
      return { id: ind.id, p };
    });
    const counts: Record<string, number> = {};
    for (const c of cases) {
      const met = new Map(c.indicators.map((i) => [i.id, i.met]));
      const wOk = c.verdict.code === "W1" || c.verdict.code === "W2" || c.verdict.top === "W1" || c.verdict.top === "W2" ? true : false;
      let best: string | null = null;
      let bestLp = -Infinity;
      let z = 0;
      const lps: Record<string, number> = {};
      for (const k of CAUSE_KEYS) {
        if (!allowed(k, c.mechanism as any)) continue;
        if ((k === "W1" || k === "W2") && !wOk) continue; // the v1.2 W gate is a fixed rule, only the table is perturbed
        let lp = Math.log(prior[k]);
        for (const t of tab) {
          const m = met.get(t.id);
          if (m == null) continue;
          lp += Math.log(m ? t.p[k] : 1 - t.p[k]);
        }
        lps[k] = lp;
        if (lp > bestLp) {
          bestLp = lp;
          best = k;
        }
      }
      let code: string = "U";
      if (best) {
        for (const k of Object.keys(lps)) z += Math.exp(lps[k] - bestLp);
        const post = 1 / z;
        if (best === "S" && met.get("i9") === false) code = "U";
        else code = post >= 0.4 ? best : "U";
      }
      counts[code] = (counts[code] ?? 0) + 1;
    }
    for (const k of CODES) perCode[k].push((counts[k] ?? 0) / cases.length);
  }
  const out: Record<string, { lo: number; hi: number; median: number }> = {};
  for (const k of CODES) {
    const xs = perCode[k].sort((a, b) => a - b);
    out[k] = { lo: quantile(xs, 0.025), hi: quantile(xs, 0.975), median: quantile(xs, 0.5) };
  }
  return out;
}

function clusterBootstrap(cases: CaseFile[], by: (c: CaseFile) => number, B: number) {
  const groups = new Map<number, CaseFile[]>();
  for (const c of cases) (groups.get(by(c)) ?? groups.set(by(c), []).get(by(c))!).push(c);
  const keys = [...groups.keys()];
  const r = rng(77);
  const res: Record<string, number[]> = {};
  for (const k of CODES) res[k] = [];
  for (let b = 0; b < B; b++) {
    const counts: Record<string, number> = {};
    let n = 0;
    for (let i = 0; i < keys.length; i++) {
      for (const c of groups.get(keys[Math.floor(r() * keys.length)])!) {
        counts[c.verdict.code] = (counts[c.verdict.code] ?? 0) + 1;
        n++;
      }
    }
    for (const k of CODES) res[k].push((counts[k] ?? 0) / n);
  }
  const out: Record<string, { value: number; lo: number; hi: number }> = {};
  const s = shares(cases);
  for (const k of CODES) {
    const xs = res[k].sort((a, b) => a - b);
    out[k] = { value: s[k], lo: quantile(xs, 0.025), hi: quantile(xs, 0.975) };
  }
  return { clusters: keys.length, byCode: out };
}

export function v12Block(cases: CaseFile[], hours: number[], snapshotAt: number) {
  const n = cases.length;
  const cuts = [12, 24, 36, 48];
  const speed = {
    definition: "Fast: the price fell 90% within the stated hours of its peak (a drained pool counts as fast). Slow: no such fall. Cases timed from daily candles only can resolve no finer than a day, so the cut is coarse for them.",
    cutHours: 24,
    fast: W(cases.filter((c) => isFast(c, 24)).length, n),
    slow: W(cases.filter((c) => !isFast(c, 24)).length, n),
    dailyResolvedOnly: cases.filter((c) => c.diedBasis && !c.diedBasis.startsWith("First minute") && c.mechanism !== "drained").length,
    sensitivity: cuts.map((h) => ({ hours: h, fast: W(cases.filter((c) => isFast(c, h)).length, n), slow: W(cases.filter((c) => !isFast(c, h)).length, n) })),
  };
  const fast = cases.filter((c) => isFast(c, 24));
  const slow = cases.filter((c) => !isFast(c, 24));
  const fastCauses = {
    n: fast.length,
    note: "Cause shares among fast deaths only. 'S' is the pattern 'stampede (no single seller)': 20 or more wallets sold $500 or more. Fast deaths with no identified mechanism are undetermined (U).",
    csmf: csmf(fast, 2000, 31),
    byCode: Object.fromEntries(CODES.map((k) => [k, W(fast.filter((c) => c.verdict.code === k).length, fast.length)])),
  };
  const slowSummary = { n: slow.length, note: "Slow deaths carry the pattern 'faded (slow, no single shock)'. It is the absence of a fast fall, not an identified cause.", byCode: Object.fromEntries(CODES.map((k) => [k, slow.filter((c) => c.verdict.code === k).length])) };

  const month = (c: CaseFile) => new Date(c.bornAt * 1000).toISOString().slice(0, 7);
  const months = [...new Set(cases.map(month))].sort();
  const byBirthMonth = months.map((m) => {
    const cs = cases.filter((c) => month(c) === m);
    const oldDays = (snapshotAt - Math.max(...cs.map((c) => c.bornAt))) / DAY;
    return {
      month: m,
      n: cs.length,
      fast: W(cs.filter((c) => isFast(c, 24)).length, cs.length),
      byCode: Object.fromEntries(CODES.map((k) => [k, W(cs.filter((c) => c.verdict.code === k).length, cs.length)])),
      youngestAgeDays: Math.round(oldDays),
    };
  });
  const old28 = cases.filter((c) => snapshotAt - c.bornAt >= 28 * DAY);
  const censoring = {
    note: "A slow death needs 14 quiet days to be confirmed and tokens must reach the holder and money screens, so tokens born close to the snapshot are under-counted among slow deaths, and the early-window frame is thinner. Compare months, not the pooled share.",
    byBirthMonth,
    atLeast28DaysOld: { n: old28.length, csmf: csmf(old28, 2000, 41), fast: W(old28.filter((c) => isFast(c, 24)).length, old28.length) },
  };

  const hrs = hours;
  const hn = hrs.reduce((a, b) => a + b, 0);
  const exp = hn / 24;
  const chi2 = hrs.reduce((a, o) => a + ((o - exp) * (o - exp)) / Math.max(exp, 1e-9), 0);
  const w1623 = hrs.slice(16, 24).reduce((a, b) => a + b, 0);
  const hoursTest = { n: hn, chi2, df: 23, p: chiSquareP(chi2, 23), share16to23Utc: hn ? w1623 / hn : null, note: "Deaths timed to the minute. The hour pattern is not uniform; it follows when launches and sell-offs happen, not a cause." };

  const uncertainty = {
    caseLevel: "The interval shown beside each share in csmf is a bootstrap over tokens: sampling uncertainty only.",
    ruleUncertainty: { method: "Every prior and indicator probability of the hand-set table is perturbed by log-odds noise (sd 0.5) and every case is re-scored from its published indicators; 300 draws. The W gate and the S gate stay fixed.", draws: 300, sd: 0.5, byCode: ruleUncertainty(cases, 300, 0.5) },
    clusterByWeek: { method: "Bootstrap that resamples whole calendar weeks of death, so deaths that cluster in a week are not treated as independent.", ...clusterBootstrap(cases, (c) => Math.floor(c.diedAt / (7 * DAY)), 2000) },
    scoreNote: "The 'probable 0.98' figure is an uncalibrated rule score from a hand-set naive-Bayes table with correlated indicators. It is not a frequency. The five public cases scored so far (none probable-and-right) show it should not be read as one.",
  };
  const sub = cases.filter((c) => c.strictDeath?.met);
  const sf = sub.filter((c) => isFast(c, 24));
  const strictDeath = {
    definition: "Strict death (sensitivity): reserve under $1,000 AND no UTC day with $100 or more of volume in the last 7 days. $1,000 and $100 are the main test's own strict-arm reserve and its volume floor; 7 days is half the main test's 14, enough to call a quiet week stopped.",
    meetsStrict: W(sub.length, n),
    n: sub.length,
    speed: { fast: W(sf.length, sub.length), slow: W(sub.length - sf.length, sub.length), sensitivity: cuts.map((h) => ({ hours: h, fast: W(sub.filter((c) => isFast(c, h)).length, sub.length) })) },
    fastCauses: { n: sf.length, byCode: Object.fromEntries(CODES.map((k) => [k, W(sf.filter((c) => c.verdict.code === k).length, sf.length)])), csmf: csmf(sf, 2000, 51) },
    allCauses: Object.fromEntries(CODES.map((k) => [k, W(sub.filter((c) => c.verdict.code === k).length, sub.length)])),
    mainFast: speed.fast,
  };
  const deathDefinition = {
    word: "collapsed",
    sentence: "Collapsed: the pool holds under $5,000 and the token has traded under 0.5% of its own peak day (at least $100) for 14 days. A collapsed token can still trade small amounts.",
    short: "Collapsed means reserve under $5k and trading under 0.5% of its own peak for 14 days; it does not mean the token stopped trading.",
    notice: "Near-miss test (set C): of 60 tokens with $1k to $5k in the pool that still trade above $500 a day, the collapse test calls 36 collapsed. It measures collapse relative to the token's own peak, not cessation.",
  };
  return { label: "Rules v1.2, revised after external review, Dec 4", n, deathDefinition, strictDeath, speed, fastCauses, slowSummary, censoring, hoursTest, uncertainty };
}
