/**
 * Writes the documentation data the site reads:
 *   data/public/v1/method.json          rules, thresholds, indicator table, priors, gates, endpoint register, pre-registration
 *   data/public/v1/reconciliation.json  Morgue's population against live trackers that start on 1 Dec, with a neutral test of the
 *                                       "the puller is the developer address" figure on Morgue's own cases
 * No network calls. Run after worker/classify.ts and worker/publish.ts.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { CAUSES, CAUSE_ORDER, CONDITIONS, MECHANISMS, ORIGINS, RULES_VERSION } from "../src/core/causes";
import { CAUSE_KEYS, INDICATORS, PRIOR } from "../src/core/rules/classify";
import { T } from "../src/core/rules/features";
import { wilson } from "../src/core/stats";
import { getJSON, putJSON } from "../src/core/storage";
import type { CaseFile } from "../src/core/types";
import { ROOT, storage } from "./lib";

const W = (k: number, n: number) => ({ ...wilson(k, n), k });

async function main() {
  const idx = await getJSON<{ cases: { mint: string; pending: boolean }[]; snapshotAt: number }>(storage, "public/v1/index.json");
  if (!idx) throw new Error("run classify first");
  const cases: CaseFile[] = [];
  for (const r of idx.cases) {
    const c = await getJSON<CaseFile>(storage, `public/v1/cases/${r.mint}.json`);
    if (c && !c.pending) cases.push(c);
  }
  const calls = await getJSON<any>(storage, "public/v1/calls.json");
  const prereg = await getJSON<any>(storage, "public/v1/preregistration.json");
  const endpoints = [
    { path: "/onchain/pools/megafilter", params: "networks=solana, dexes, sort=pool_created_at_desc, pool_created_hour_min/max, holder_count_min=300, page", field: "pool address, creation time, base and quote token", plan: "Analyst", use: "enumerate every PumpSwap and Meteora DAMM v2 pool by creation day" },
    { path: "/onchain/networks/solana/tokens/multi/{mints}", params: "include_inactive_source=true, include=top_pools (30 mints per call)", field: "total_reserve_in_usd, last_trade_timestamp, launchpad_details", plan: "Paid", use: "token-level death screen" },
    { path: "/onchain/networks/solana/tokens/{mint}/top_traders", params: "traders=max, include_address_label=true", field: "realized_pnl_usd, total_buy/sell_usd, total_buy_count, average_buy_price_usd", plan: "Analyst (beta)", use: "money in and out, profit shares, wallets with no purchase recorded" },
    { path: "/onchain/networks/solana/pools/{pool}/ohlcv/day", params: "limit=1000, include_empty_intervals=false, before_timestamp", field: "close, volume per day", plan: "Paid", use: "peak, daily collapse, last day with real volume" },
    { path: "/onchain/networks/solana/pools/{pool}/ohlcv/minute", params: "aggregate=1, limit=1000, before_timestamp", field: "close per minute", plan: "Paid", use: "time of collapse to the minute" },
    { path: "/onchain/networks/solana/tokens/{mint}/info", params: "", field: "developer_address, developer_holding_percentage, mint/freeze authority, holders, launchpad_details", plan: "Paid", use: "developer address, authorities, graduation record" },
    { path: "/onchain/networks/solana/tokens/{mint}/holders_chart", params: "days=max", field: "holders over time", plan: "Analyst (beta)", use: "holders at peak and at death" },
    { path: "/onchain/networks/solana/pools/{pool}/liquidity_events", params: "per_page=50, cursor", field: "kind, tx_from_address, quote/base amounts, volume_in_usd", plan: "Analyst", use: "who removed liquidity and how much" },
    { path: "/onchain/networks/solana/pools/{pool}", params: "include_composition=true", field: "quote_token_balance", plan: "Paid", use: "pool balance after the last removal (removal share)" },
    { path: "/onchain/networks/solana/tokens/{mint}/trades/range", params: "from, to, trade_volume_in_usd_greater_than=500, per_page=100, cursor", field: "tx_from_address, kind, volume_in_usd, tx_hash", plan: "Analyst", use: "sellers during the collapse window" },
    { path: "/coins/solana/market_chart", params: "vs_currency=usd, days=240, interval=daily", field: "prices", plan: "Paid", use: "SOL drawdown condition and weekly SOL series" },
    { path: "/onchain/wallets/{address}/pnl", params: "networks=solana", field: "per-token realized pnl", plan: "Analyst", use: "your graveyard: what a wallet put in and took out (live site only)" },
    { path: "/key", params: "", field: "monthly call counter", plan: "Paid", use: "budget guard every 500 calls" },
  ].map((e) => ({ ...e, calls: Object.entries<any>(calls?.byEndpoint ?? {}).filter(([k]) => k.startsWith(e.path.replace(/\{[^}]+\}/g, "{").split("{")[0]) && (e.path.includes("{") ? k.replace(/\{[^}]+\}/g, "{") === e.path.replace(/\{[^}]+\}/g, "{") : k === e.path)).reduce((a, [, v]) => a + v.calls, 0) }));
  await putJSON(
    storage,
    "public/v1/method.json",
    {
      rules: RULES_VERSION,
      thresholds: T,
      causes: CAUSE_ORDER.map((k) => ({ code: k, name: CAUSES[k].name, plain: CAUSES[k].plain })),
      mechanisms: MECHANISMS,
      conditions: CONDITIONS,
      origins: ORIGINS,
      priors: PRIOR,
      indicators: INDICATORS.map((d) => ({ id: d.id, label: d.label, source: d.source, p: d.p })),
      gates: { P: "sudden or rapid only", E: "sudden or rapid only", S: "sudden or rapid only, and 20 or more wallets sold $500 or more (v1.2); otherwise undetermined", F: "slow only", W1: "v1.2: half or more of the pool's remaining liquidity removed in 48 h, the removal at or before the collapse, a remover who is a net withdrawer, and a removal of at least $1,000 and 10% of peak liquidity", W2: "same as W1, remover is another wallet", D: "any" },
      v12: {
        label: "Rules v1.2, revised after external review, Dec 4. v1.1 stays published as the preregistered result (data/public/v1/rules-v1.1/).",
        changes: "docs/RULES-V1.2.md",
        deathTest: "Dead means: the pool reserve is under $5,000 and no day in the last 14 had real trading volume (or, in the stricter arm, reserve under $1,000 and under $1,000 traded in 14 days). It does not mean the pool is empty: most dead tokens still hold $1,500 to $4,600 in the pool.",
        holderFloor: "The megafilter prefilter is holder_count_min=300, so the effective floor on tokens is about 300 holders at the time of the screen; the 100-holder rule is a second check on the holder chart.",
        stampedeRule: "Stampede (no single seller) is a pattern: 20 or more wallets sold $500 or more in the collapse window. The share of the largest seller is reported but is not part of the rule.",
        fadedRule: "Faded (slow, no single shock) is a pattern: no 90% fall within 24 hours of the peak. It is the absence of a fast fall.",
        confidence: "The 'probable' label and its figure are an uncalibrated rule score from a hand-set table, not a probability.",
        exclusions: "data/public/v1/exclusions.json: old tokens re-pooled inside the window (holder history starts 30 or more days before the pool) and cases whose recorded peak is after the time of death.",
      },
      verdictThresholds: { probable: 0.6, possible: 0.4 },
      causeKeys: CAUSE_KEYS,
      changesFromV10: "docs/RULES-V1.1.md",
      changesFromV11: "docs/RULES-V1.2.md",
      preregistration: prereg ? { memo: prereg.memo, manifestSha256: prereg.manifestSha256, signature: prereg.signature, cluster: prereg.cluster, signer: prereg.signer, explorer: prereg.explorer, sentAt: prereg.sentAt, files: prereg.files } : null,
      endpoints,
      attribution: { coingecko: "Data provided by Coingecko (https://www.coingecko.com/en/api)", geckoterminal: "On-chain data provided by GeckoTerminal (https://www.geckoterminal.com)" },
    },
    true,
  );

  // ---------- reconciliation ----------
  const withRem = cases.filter((c) => c.removals.count > 0 && c.removals.role);
  const roleN = (r: string) => withRem.filter((c) => c.removals.role === r).length;
  const devRem = withRem.filter((c) => c.removals.role === "developer");
  const devShared = devRem.filter((c) => c.developer.sharedCount >= T.sharedDevMin);
  const drained = cases.filter((c) => c.mechanism === "drained");
  const drainedDev = drained.filter((c) => c.removals.role === "developer");
  const byOrigin = (Object.keys(ORIGINS) as (keyof typeof ORIGINS)[]).map((o) => {
    const cs = cases.filter((c) => c.origin === o);
    return { origin: o, n: cs.length, removalEventRecorded: W(cs.filter((c) => c.removals.count > 0).length, cs.length), drained: W(cs.filter((c) => c.mechanism === "drained").length, cs.length) };
  });
  const devAddrCounts = new Map<string, number>();
  for (const c of cases) if (c.developer.address) devAddrCounts.set(c.developer.address, (devAddrCounts.get(c.developer.address) ?? 0) + 1);
  const rec = {
    rules: RULES_VERSION,
    checkedAt: new Date().toISOString(),
    claim: { source: "PoolScope live page /pullers (poolscope-eosin.vercel.app/pullers), read on 4 Dec 2026 at 08:40 UTC (the count grows every few minutes; an earlier read the same morning gave 1,907 of 1,912, a judge saw 1,945 of 1,950 at 08:15 UTC)", text: "99.7% of pullers are the token's developer (1,953 of 1,958 with both known; 2,661 pools pulled by their provider since 1 Dec 2026)", note: "Quoted as published; Morgue has not audited their data." },
    populations: [
      { tracker: "Live trackers that start on 1 Dec 2026 (PoolScope, halflife)", unit: "new pool or token followed forward from its first minute", filter: "for PoolScope: at least $12,500 of real quote-side liquidity", period: "1 Dec 2026 onward", sees: "pools that drain; attribution of the remover from liquidity_events" },
      { tracker: "Morgue", unit: "token that died and had real money in", filter: `PumpSwap and Meteora DAMM v2 pools, token-level death test, at least $${T.notableMoneyInUsd.toLocaleString("en-US")} bought by non-round-trip wallets among the 50 most profitable wallets, at least ${T.notableHoldersPeak} holders at peak`, period: "pools created 16 May to 15 Nov 2026", sees: "cause of death, including deaths with no liquidity event at all" },
    ],
    morgue: {
      n: cases.length,
      casesWithRemovalEvent: W(withRem.length, cases.length),
      removerRole: { developer: W(roleN("developer"), withRem.length), firstProvider: W(roleN("first-provider"), withRem.length), other: W(roleN("other"), withRem.length), n: withRem.length },
      drainedPools: { n: drained.length, removerIsDeveloperAddress: W(drainedDev.length, drained.length) },
      removerIsDeveloperButAddressShared: W(devShared.length, devRem.length),
      byOrigin,
      developerAddressesOnThreeOrMoreDeaths: [...devAddrCounts.values()].filter((n) => n >= 3).length,
      largestDeathsPerDeveloperAddress: Math.max(0, ...devAddrCounts.values()),
    },
    reading: [] as string[],
  };
  const dShare = rec.morgue.removerRole.developer;
  rec.reading.push(
    `Among Morgue's ${withRem.length} deaths with at least one recorded liquidity removal, the removing wallet is Coingecko's developer address in ${(dShare.value * 100).toFixed(1)}% (95% ${(dShare.lo * 100).toFixed(1)} to ${(dShare.hi * 100).toFixed(1)}), the pool's first provider in ${(rec.morgue.removerRole.firstProvider.value * 100).toFixed(1)}% and another wallet in ${(rec.morgue.removerRole.other.value * 100).toFixed(1)}%.`,
    `Of the removals made by the developer address, ${devShared.length} of ${devRem.length} (${devRem.length ? ((devShared.length / devRem.length) * 100).toFixed(1) : "0"}%) come from an address that Coingecko lists as developer on ${T.sharedDevMin} or more Morgue tokens, which is how an address can match "the developer" across unrelated tokens.`,
    "The two populations differ on purpose: a tracker that follows well-funded new pools forward sees pools that drain; Morgue starts from tokens that died and had real money in, and finds that most pump.fun graduates have no liquidity event to attribute (their liquidity is locked at migration), so their deaths are sales, not withdrawals.",
    "The figures are not in conflict until they are compared on one population; Morgue's origin split shows where removals happen at all.",
  );
  await putJSON(storage, "public/v1/reconciliation.json", rec, true);
  console.log("method.json and reconciliation.json written");
  console.log(rec.reading.join("\n"));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
