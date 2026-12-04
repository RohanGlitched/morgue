/**
 * Rules v1, step 2: probabilistic cause assignment (verbal-autopsy style, InterVA-like naive Bayes).
 * P(cause | indicators) ∝ prior(cause) × Π P(indicator | cause), using only indicators that could be computed.
 * The table below is hand-set from the Dec 2 spikes (v1) and is published verbatim in the manual.
 * v2 will re-estimate it on the training half of the gold set (Laplace smoothing).
 */
import type { CauseCode } from "../causes";
import type { Features, Indicator, Verdict } from "../types";
import { T } from "./features";

export const CAUSE_KEYS: CauseCode[] = ["W1", "W2", "P", "D", "E", "S", "F"];

export const PRIOR: Record<CauseCode, number> = { W1: 0.18, W2: 0.05, P: 0.2, D: 0.07, E: 0.12, S: 0.18, F: 0.2 };

export interface IndicatorDef {
  id: string;
  label: string;
  source: string;
  /** P(indicator met | cause) */
  p: Record<CauseCode, number>;
}

export const INDICATORS: IndicatorDef[] = [
  { id: "i1", label: "Half or more of the pool's remaining liquidity removed in one 48-hour window", source: "liquidity_events + pool composition", p: { W1: 0.95, W2: 0.95, P: 0.1, D: 0.1, E: 0.08, S: 0.05, F: 0.05 } },
  { id: "i2", label: "Largest removal sent by the developer address or the first liquidity provider", source: "liquidity_events + token info", p: { W1: 0.92, W2: 0.08, P: 0.4, D: 0.5, E: 0.4, S: 0.3, F: 0.3 } },
  { id: "i3", label: "Wallets with no recorded purchase took half or more of realized profit", source: "top_traders", p: { W1: 0.25, W2: 0.25, P: 0.92, D: 0.25, E: 0.15, S: 0.1, F: 0.1 } },
  { id: "i4", label: "Developer address took a quarter or more of profit or of collapse-window sells", source: "top_traders + trades + token info", p: { W1: 0.3, W2: 0.1, P: 0.15, D: 0.92, E: 0.1, S: 0.05, F: 0.05 } },
  { id: "i5", label: "Wallets that bought under a tenth of the peak price took 60% or more of profit", source: "top_traders + day candles", p: { W1: 0.25, W2: 0.25, P: 0.35, D: 0.4, E: 0.92, S: 0.15, F: 0.1 } },
  { id: "i6", label: "Price fell 90% within 10 minutes", source: "minute candles", p: { W1: 0.5, W2: 0.5, P: 0.75, D: 0.45, E: 0.5, S: 0.45, F: 0.03 } },
  { id: "i7", label: "Price fell 90% within 24 hours", source: "minute + day candles", p: { W1: 0.75, W2: 0.75, P: 0.97, D: 0.75, E: 0.9, S: 0.97, F: 0.05 } },
  { id: "i8", label: "One wallet made 25% or more of collapse-window sells", source: "trades (range, sells ≥ $500)", p: { W1: 0.35, W2: 0.35, P: 0.55, D: 0.6, E: 0.55, S: 0.08, F: 0.3 } },
  { id: "i9", label: "20 or more wallets sold $500 or more in the collapse window", source: "trades (range, sells ≥ $500)", p: { W1: 0.25, W2: 0.25, P: 0.35, D: 0.3, E: 0.35, S: 0.92, F: 0.1 } },
  { id: "i10", label: "Price frozen after the largest removal (no real volume afterwards)", source: "liquidity_events + day candles", p: { W1: 0.92, W2: 0.92, P: 0.1, D: 0.1, E: 0.1, S: 0.1, F: 0.1 } },
  { id: "i11", label: "Collapse within 60 minutes of graduating from the launchpad", source: "token info (launchpad_details) + minute candles", p: { W1: 0.3, W2: 0.2, P: 0.65, D: 0.4, E: 0.4, S: 0.3, F: 0.03 } },
  { id: "i12", label: "One wallet took more than 15% of realized profit", source: "top_traders", p: { W1: 0.55, W2: 0.55, P: 0.8, D: 0.85, E: 0.75, S: 0.1, F: 0.1 } },
  { id: "i13", label: "The removing wallet sold $500 or more into the pool within 60 seconds of removing liquidity (pulled the liquidity and sold the withdrawn tokens)", source: "liquidity_events + trades (range)", p: { W1: 0.6, W2: 0.6, P: 0.15, D: 0.5, E: 0.15, S: 0.1, F: 0.05 } },
];

/** Which indicator must be computable for a cause to be called. */
const DEFINING: Record<CauseCode, string[]> = { W1: ["i1"], W2: ["i1"], P: ["i3"], D: ["i4"], E: ["i5"], S: ["i9"], F: ["i7", "i3"] };

const pct = (x: number | null) => (x == null ? "not available" : `${Math.round(x * 100)}%`);
const mins = (x: number | null) => (x == null ? "no 90% fall found" : x < 120 ? `${Math.round(x)} min` : x < 2880 ? `${(x / 60).toFixed(1)} h` : `${(x / 1440).toFixed(1)} days`);

export function indicators(f: Features, version: RulesVersion = "1.2"): Indicator[] {
  const hasTraders = f.traderCount > 0;
  const hasRem = f.removals > 0;
  const liqKnown = !f.missing.some((m) => m.startsWith("liquidity events"));
  const minuteKnown = !f.missing.includes("minute candles") || f.t90Min != null;
  const win = f.windowSellers != null;
  const v: Record<string, { met: boolean | null; value: string }> = {
    i1:
      version === "1.1"
        ? { met: liqKnown ? (f.removalShare != null ? f.removalShare >= T.removalShareMin : false) : null, value: !liqKnown ? "liquidity events not tracked" : !hasRem ? "no removals recorded" : f.removalShare == null ? "share not computable (trading continued after the removal)" : `removal share ${pct(f.removalShare)}` }
        : { met: !liqKnown ? null : !hasRem ? false : f.removalShareBefore == null ? null : f.removalShareBefore >= T.removalShareMin, value: !liqKnown ? "liquidity events not tracked" : !hasRem ? "no removals recorded" : f.removalShareBefore == null ? "share of the pool not read from the removal transaction" : `${pct(f.removalShareBefore)} of the pool's quote reserve just before the removal` },
    i2: { met: hasRem ? f.removerRole === "developer" || f.removerRole === "first-provider" : null, value: hasRem ? `remover: ${f.removerRole === "developer" ? "developer address" : f.removerRole === "first-provider" ? "first liquidity provider" : "another wallet"}` : "no removals" },
    i3: { met: hasTraders ? (f.zeroBuyShare ?? 0) >= T.zeroBuyShareMin : null, value: hasTraders ? `${pct(f.zeroBuyShare)} of profit, ${f.zeroBuyCount} wallets` : "top traders empty" },
    i4: { met: hasTraders ? Math.max(f.devShare ?? 0, f.devWindowSellShare ?? 0) >= T.devShareMin : null, value: hasTraders ? `${pct(f.devShare)} of profit, ${pct(f.devWindowSellShare)} of window sells` : "top traders empty" },
    i5: { met: hasTraders ? (f.earlyShare ?? 0) >= T.earlyShareMin : null, value: hasTraders ? `${pct(f.earlyShare)} of profit` : "top traders empty" },
    i6: { met: minuteKnown ? f.t90Min != null && f.t90Min <= T.suddenMin : null, value: `time to −90%: ${mins(f.t90Min)}` },
    i7: { met: minuteKnown || f.t90Min != null ? f.t90Min != null && f.t90Min <= T.rapidMin : null, value: `time to −90%: ${mins(f.t90Min)}` },
    i8: { met: win ? (f.topWindowSellerShare ?? 0) >= T.topWindowSellerFlag : null, value: win ? `largest seller ${pct(f.topWindowSellerShare)} of $${Math.round(f.windowSellUsd ?? 0).toLocaleString("en-US")}` : "no collapse window" },
    i9: { met: win ? (f.windowSellers ?? 0) >= T.stampedeSellersMin : null, value: win ? `${f.windowSellers} wallets sold $500 or more` : "no collapse window" },
    i10: { met: hasRem ? f.priceFrozenAfterRemoval === true : null, value: hasRem ? (f.priceFrozenAfterRemoval ? "no real volume after the removal" : "trading continued after the removal") : "no removals" },
    i11: { met: f.minutesAfterGraduation != null ? f.minutesAfterGraduation >= 0 && f.minutesAfterGraduation <= T.graduationNearMin : null, value: f.minutesAfterGraduation != null ? `${mins(f.minutesAfterGraduation)} after graduation` : "no graduation record" },
    i13: { met: hasRem && version !== "1.1" ? f.removerSoldWithin60s : null, value: !hasRem ? "no removals" : f.removerSoldWithin60s == null ? "trades window does not cover the 60 seconds after the removal" : f.removerSoldWithin60s ? "the remover sold into the pool within 60 seconds" : "no sale by the remover within 60 seconds" },
    i12: { met: hasTraders && f.topProfitShare != null ? f.topProfitShare > T.fadedTopShareMax : null, value: hasTraders ? `top wallet ${pct(f.topProfitShare)} of profit` : "top traders empty" },
  };
  return INDICATORS.map((d) => ({ id: d.id, label: d.label, met: v[d.id].met, value: v[d.id].value, source: d.source }));
}

/**
 * v1.1 gates (SPEC 3.2 always required these; v1.0 only wrote them into the indicator table):
 * P, E and S need a fall of 90% within a day (sudden or rapid); F needs a slow decline.
 */
export function allowed(c: CauseCode, mechanism: Features["mechanism"]): boolean {
  const fast = mechanism === "sudden" || mechanism === "rapid";
  if (c === "P" || c === "E" || c === "S") return fast;
  if (c === "F") return mechanism === "slow";
  return true;
}

export type RulesVersion = "1.1" | "1.2";

export interface Table {
  prior: Record<CauseCode, number>;
  p: Record<string, Record<CauseCode, number>>;
}
export const DEFAULT_TABLE: Table = { prior: PRIOR, p: Object.fromEntries(INDICATORS.map((d) => [d.id, d.p])) };

function posteriors(mechanism: Features["mechanism"], ind: Indicator[], banned: Set<CauseCode>, table: Table = DEFAULT_TABLE) {
  const logp: Record<CauseCode, number> = {} as any;
  for (const c of CAUSE_KEYS) {
    if (!allowed(c, mechanism) || banned.has(c)) {
      logp[c] = -Infinity;
      continue;
    }
    let lp = Math.log(table.prior[c]);
    for (const d of INDICATORS) {
      const m = ind.find((x) => x.id === d.id)!.met;
      if (m == null) continue;
      const pp = table.p[d.id][c];
      lp += Math.log(m ? pp : 1 - pp);
    }
    logp[c] = lp;
  }
  const mx = Math.max(...CAUSE_KEYS.map((c) => logp[c]));
  const z = CAUSE_KEYS.reduce((a, c) => a + (logp[c] === -Infinity ? 0 : Math.exp(logp[c] - mx)), 0);
  const post: Record<CauseCode, number> = {} as any;
  for (const c of CAUSE_KEYS) post[c] = logp[c] === -Infinity ? 0 : Math.exp(logp[c] - mx) / z;
  return post;
}

/**
 * v1.2 (revised after external review, Dec 4): W1 and W2 need the half-removed indicator, a removal at or before the collapse, a remover who
 * is a net withdrawer, and a removal of at least $1,000 and 10% of peak liquidity; otherwise W is struck and the next cause stands.
 * S needs the 20-sellers indicator; otherwise the verdict is undetermined (a fast fall with no identified mechanism).
 */
export function wGate(f: Features, ind: Indicator[]): boolean {
  // i1 (v1.2 as amended) is met only when the removal took half or more of the pool's reserve just before it. When no 90% fall was found
  // (removalAtOrBeforeCollapse is null) the removal itself is the event: it passes on size alone.
  return ind.find((x) => x.id === "i1")!.met === true && f.removalAtOrBeforeCollapse !== false && f.removerNetWithdrawer === true && f.removalSizeOk === true;
}

/**
 * v1.2 amendment (Dec 4, after R2 review): a cause can only be assigned when its defining indicator is MET, not merely computable.
 * Causes whose defining evidence is unmet are struck BEFORE the posterior is computed, so the hard verdict and the soft shares are one estimand.
 * W1/W2: the four-part W gate. P: i3. D: i4. E: i5. S: i9. F: slow fall (gate) with i7 and i3 both known and unmet.
 * If every cause is struck the verdict is U ("no defining evidence met").
 */
export function evidenceMet(c: CauseCode, wPass: boolean, ind: Indicator[]): boolean {
  const m = (id: string) => ind.find((x) => x.id === id)!.met;
  if (c === "W1" || c === "W2") return wPass;
  if (c === "P") return m("i3") === true;
  if (c === "D") return m("i4") === true;
  if (c === "E") return m("i5") === true;
  if (c === "S") return m("i9") === true;
  return m("i7") === false && m("i3") === false;
}

/** The v1.2 decision from published indicators alone: the real classifier, also used for the rule-sensitivity simulation (perturbed table). */
export function decideV12(ind: Indicator[], mechanism: Features["mechanism"], wPass: boolean, x5: boolean, table: Table = DEFAULT_TABLE): Verdict {
  const banned = new Set<CauseCode>();
  for (const c of CAUSE_KEYS) if (!evidenceMet(c, wPass, ind)) banned.add(c);
  const free = posteriors(mechanism, ind, new Set(), table);
  const freeRanked = [...CAUSE_KEYS].sort((a, b) => free[b] - free[a]);
  const allBanned = CAUSE_KEYS.every((c) => !allowed(c, mechanism) || banned.has(c));
  const post = allBanned ? free : posteriors(mechanism, ind, banned, table);
  const ranked = [...CAUSE_KEYS].sort((a, b) => post[b] - post[a]);
  const top = ranked[0];
  const rounded: Partial<Record<CauseCode, number>> = {};
  for (const c of CAUSE_KEYS) if (post[c] >= 0.005) rounded[c] = Math.round(post[c] * 1000) / 1000;
  if (allBanned) {
    const pullSell = ind.find((x) => x.id === "i13")?.met === true && ind.find((x) => x.id === "i1")?.met === false;
    return { code: "U", status: "undetermined", top: freeRanked[0], posterior: rounded, possible: [], reason: pullSell ? "Part of the pool was pulled and the withdrawn tokens were sold into it within 60 seconds (a pull-and-sell), but the pull took under half of the pool, so no liquidity cause is assigned." : "No cause has its defining evidence met (a fast or slow fall was found, but no mechanism indicator is met).", indicators: ind };
  }
  const missingDefining = DEFINING[top].filter((id) => ind.find((x) => x.id === id)!.met == null);
  if (missingDefining.length) {
    const what = missingDefining.map((id) => ind.find((x) => x.id === id)!.value).join("; ");
    return { code: "U", status: "undetermined", top, posterior: rounded, possible: [], reason: `Data needed for a call is missing (${what}).`, indicators: ind };
  }
  let status: Verdict["status"] = post[top] >= 0.6 ? "probable" : post[top] >= 0.4 ? "possible" : "undetermined";
  let reason = status === "probable" ? `Rule score ${post[top].toFixed(2)} (hand-set rules, not a calibrated probability).` : status === "possible" ? `No cause reaches 0.60; the two most likely are listed.` : `No cause reaches 0.40.`;
  if (top === "D" && status === "probable" && x5) {
    status = "possible";
    reason = "Developer address is shared with 3 or more tokens, so developer attribution is downgraded to possible.";
  }
  return { code: status === "undetermined" ? "U" : top, status, top, posterior: rounded, possible: status === "possible" ? ranked.filter((c) => post[c] > 0).slice(0, 2) : [], reason, indicators: ind };
}

export function classify(f: Features, version: RulesVersion = "1.2", table: Table = DEFAULT_TABLE): Verdict {
  const ind = indicators(f, version);
  if (version === "1.2") return decideV12(ind, f.mechanism, wGate(f, ind), f.conditions.includes("X5"), table);
  // v1.1 as preregistered: no gate beyond the allowed() mechanism gates, defining indicator only needs to be computable
  const post = posteriors(f.mechanism, ind, new Set(), table);
  const ranked = [...CAUSE_KEYS].sort((a, b) => post[b] - post[a]);
  const top = ranked[0];
  const rounded: Partial<Record<CauseCode, number>> = {};
  for (const c of CAUSE_KEYS) if (post[c] >= 0.005) rounded[c] = Math.round(post[c] * 1000) / 1000;
  const missingDefining = DEFINING[top].filter((id) => ind.find((x) => x.id === id)!.met == null);
  if (missingDefining.length) {
    const what = missingDefining.map((id) => ind.find((x) => x.id === id)!.value).join("; ");
    return { code: "U", status: "undetermined", top, posterior: rounded, possible: [], reason: `Data needed for a call is missing (${what}).`, indicators: ind };
  }
  let status: Verdict["status"] = post[top] >= 0.6 ? "probable" : post[top] >= 0.4 ? "possible" : "undetermined";
  let reason = status === "probable" ? `Rule score ${post[top].toFixed(2)} (hand-set rules, not a calibrated probability).` : status === "possible" ? `No cause reaches 0.60; the two most likely are listed.` : `No cause reaches 0.40.`;
  if (top === "D" && status === "probable" && f.conditions.includes("X5")) {
    status = "possible";
    reason = "Developer address is shared with 3 or more tokens, so developer attribution is downgraded to possible.";
  }
  return { code: status === "undetermined" ? "U" : top, status, top, posterior: rounded, possible: status === "possible" ? ranked.slice(0, 2) : [], reason, indicators: ind };
}
