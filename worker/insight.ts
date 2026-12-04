/**
 * Headline candidates that join the case files with the chain agent's supply-path reads. Local files only, no network.
 *   data/public/v1/insight.json
 *  1. launch-slot or transfer share of realised profit in covered dead tokens (from supply/index.json, with n and coverage)
 *  2. pre-held supply (launch-slot bundle share of supply at creation) among tokens that truly stopped (strict death) versus the rest
 * Usage: tsx worker/insight.ts
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { wilson } from "../src/core/stats";

const ROOT = path.resolve(__dirname, "..");
const J = (p: string) => JSON.parse(readFileSync(path.join(ROOT, p), "utf8"));
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

function lchoose(n: number, k: number) {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}
/** two-sided Fisher exact test for [[a,b],[c,d]] */
function fisher(a: number, b: number, c: number, d: number) {
  const r1 = a + b, r2 = c + d, c1 = a + c, n = r1 + r2;
  const p = (x: number) => Math.exp(lchoose(r1, x) + lchoose(r2, c1 - x) - lchoose(n, c1));
  const obs = p(a);
  let tot = 0;
  for (let x = Math.max(0, c1 - r2); x <= Math.min(r1, c1); x++) {
    const px = p(x);
    if (px <= obs * (1 + 1e-9)) tot += px;
  }
  return Math.min(1, tot);
}

const sup = J("data/public/v1/supply/index.json");
const idx = J("data/public/v1/index.json");
const cohort = (idx.cases ?? idx).length;
// the headline figure comes from the chain agent's FROZEN aggregate, never from the live index (which changes with every run)
const agg = J("data/public/v1/supply/aggregate-frozen.json");
const ls = agg;

const rows: { mint: string; strict: boolean | null; bundle: number | null }[] = [];
for (const f of readdirSync(path.join(ROOT, "data/public/v1/supply"))) {
  if (f === "index.json" || !f.endsWith(".json")) continue;
  const s = J(`data/public/v1/supply/${f}`);
  const cp = `data/public/v1/cases/${s.mint}.json`;
  if (!existsSync(path.join(ROOT, cp))) continue;
  const c = J(cp);
  rows.push({ mint: s.mint, strict: c.strictDeath ? !!c.strictDeath.met : null, bundle: s.summary?.bundleShareCreation ?? null });
}

function group(th: number) {
  const g = (flag: boolean) => {
    const r = rows.filter((x) => x.strict === flag && x.bundle != null);
    const k = r.filter((x) => (x.bundle as number) >= th).length;
    const w = wilson(k, r.length);
    return { n: r.length, k, rate: r.length ? k / r.length : null, lo: w.lo, hi: w.hi };
  };
  const stopped = g(true), rest = g(false);
  const p = stopped.n && rest.n ? fisher(stopped.k, stopped.n - stopped.k, rest.k, rest.n - rest.k) : null;
  return { threshold: th, stopped, collapsedButTrading: rest, fisherTwoSidedP: p };
}

const frozenPath = path.join(ROOT, "data/public/v1/insight.json");
if (existsSync(frozenPath) && JSON.parse(readFileSync(frozenPath, "utf8")).frozen && !process.argv.includes("--refreeze")) {
  console.log("insight.json is frozen (versionId " + JSON.parse(readFileSync(frozenPath, "utf8")).versionId + "); pass --refreeze to replace it with a new version.");
  process.exit(0);
}
const out = {
  frozen: true,
  versionId: `insight-v1-${agg.version}`,
  aggregateVersion: agg.version,
  aggregateFrozenAt: agg.frozenAt,
  label: "Headline candidates from the supply-path reads (joined with the case files)",
  generatedAt: new Date().toISOString(),
  cohort,
  coverage: { tokensRead: agg.n, ...agg.coverageOfCohort },
  chainCheck: agg.chainCheck,
  bundledLaunch: agg.bundledLaunch,
  developerMismatchRate: agg.developerMismatchRate,
  launchSlotOrTransferProfit: {
    n: ls?.n,
    shareOfTop50Profit: ls?.shareOfTop50Profit,
    ci95: ls?.ci95Bootstrap,
    shareOfCoveredTopWalletsProfit: ls?.shareOfCoveredTopWalletsProfit,
    ci95Covered: ls?.ci95BootstrapCoveredWallets,
    definition: ls?.definition,
    sentence: ls
      ? `Across ${ls.n} dead tokens read on chain (${(100 * (agg.coverageOfCohort?.share ?? 0)).toFixed(1)}% of the ${cohort}-token cohort, holding ${(100 * (agg.coverageOfCohort?.top50ProfitShareCovered ?? 0)).toFixed(1)}% of all top-50 profit), wallets that got supply in the launch slot or by transfer took at least ${(100 * ls.shareOfTop50Profit).toFixed(1)}% of the top-50 realised profit (95% interval ${(100 * ls.ci95Bootstrap.lo).toFixed(1)} to ${(100 * ls.ci95Bootstrap.hi).toFixed(1)}%), and ${(100 * ls.shareOfCoveredTopWalletsProfit).toFixed(1)}% of the profit of the top wallets that were read (${(100 * ls.ci95BootstrapCoveredWallets.lo).toFixed(1)} to ${(100 * ls.ci95BootstrapCoveredWallets.hi).toFixed(1)}%). The first figure is a lower bound: only the top 6 to 10 wallets per case are read. Coverage is partial and was not chosen at random.`
      : null,
  },
  preHeldSupplyByStrictDeath: {
    definition: "Pre-held supply: the share of supply held at creation by launch-slot bundle wallets (supply path, bundleShareCreation) is at least the threshold. 'Stopped' = strict death (pool under $1,000 and no day with $100 of volume in the last 7 days); the comparison group is every other covered token (collapsed but still trading).",
    byThreshold: [group(0.2), group(0.5)],
    result: (() => {
      const g = group(0.5);
      return `Not supported on the tokens read so far: launch-slot bundles held at least half of supply at creation in ${g.stopped.k} of ${g.stopped.n} tokens that truly stopped (${pct(g.stopped.rate ?? 0)}, 95% ${pct(g.stopped.lo ?? 0)} to ${pct(g.stopped.hi ?? 0)}) against ${g.collapsedButTrading.k} of ${g.collapsedButTrading.n} collapsed-but-trading tokens (${pct(g.collapsedButTrading.rate ?? 0)}); Fisher exact p = ${(g.fisherTwoSidedP ?? 1).toFixed(2)}. Do not headline it.`;
    })(),
    caveat: "Covered tokens are those the supply read reached (largest profit first), not a random sample; the stopped group is small. This is a candidate finding, reported with its interval and the exact test, not a validated one.",
  },
};
writeFileSync(path.join(ROOT, "data/public/v1/insight.json"), JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify(out.preHeldSupplyByStrictDeath.byThreshold, null, 1));
console.log(out.launchSlotOrTransferProfit.sentence);
