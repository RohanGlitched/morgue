/**
 * Rules v1 over every examined evidence bundle -> public derived dataset:
 *   data/public/v1/index.json         one row per admitted death (drawer wall, report)
 *   data/public/v1/cases/{mint}.json  case file + certificate fields
 *   data/public/v1/funnel.json        cohort funnel and "not admitted" counts
 * No network calls.
 */
import { RULES_VERSION } from "../src/core/causes";
import { certificateHash } from "../src/core/certificate";
import { classify, wGate } from "../src/core/rules/classify";
import { extract, isNotable, strictDeath, T } from "../src/core/rules/features";
import { getJSON, putJSON } from "../src/core/storage";
import type { CaseFile, Evidence, IndexEntry, Trader, WalletRow } from "../src/core/types";
import { storage } from "./lib";
import { withhold } from "../src/core/display";
import { caseCitation } from "../src/core/cite";
import { isRoundTrip } from "../src/core/rules/features";
import type { EvidenceItem } from "../src/core/types";
import { promises as fsp } from "node:fs";
import path from "node:path";
import { ROOT } from "./lib";

function down<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs;
  const step = xs.length / n;
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(xs[Math.floor(i * step)]);
  out.push(xs[xs.length - 1]);
  return out;
}

function tagsFor(t: Trader, dev: string | null, peakDayClose: number | null, windowSellers: Set<string>): string[] {
  const tags: string[] = [];
  if (dev && t.address === dev) tags.push("Listed by Coingecko as this token's developer address");
  if (t.buyCount === 0) tags.push("No purchase recorded");
  else if (t.avgBuy != null && peakDayClose != null && t.avgBuy <= T.earlyBuyFraction * peakDayClose) tags.push("Average buy under a tenth of the peak price");
  if (windowSellers.has(t.address)) tags.push("Sold in the collapse window");
  if (t.label) tags.push(`Coingecko label: ${t.label}`);
  return tags;
}

async function main() {
  const manifest = await getJSON<{ stages: Record<string, string> }>(storage, "private/work/manifest-full.json");
  let files = await storage.list("private/evidence");
  if (manifest) files = files.filter((f) => manifest.stages[path.basename(f, ".json")] != null);
  // start from a clean case directory so that mints no longer admitted do not linger
  await fsp.rm(path.join(ROOT, "data", "public", "v1", "cases"), { recursive: true, force: true });
  const all: Evidence[] = [];
  for (const f of files) {
    const e = await getJSON<Evidence & { _stage: string }>(storage, f);
    if (e) all.push(e);
  }
  const removalReserve = (await getJSON<Record<string, any>>(storage, "public/v1/removal-reserve.json")) ?? {};
  const funnel = (await getJSON<any>(storage, "private/work/funnel.json")) ?? {};
  await putJSON(storage, "private/work/sol.json", all.find((e) => Object.keys(e.solDaily ?? {}).length)?.solDaily ?? {});
  const devCount = new Map<string, number>();
  for (const e of all) {
    const d = (e as any).info?.developer;
    if (d) devCount.set(d, (devCount.get(d) ?? 0) + 1);
  }
  const notAdmitted: Record<string, number> = { ...(funnel.notAdmitted ?? {}) };
  const bump = (k: string) => (notAdmitted[k] = (notAdmitted[k] ?? 0) + 1);
  const excludedV12: { mint: string; symbol: string; reason: string; poolCreatedAt: number }[] = [];
  const v11 = new Map<string, ReturnType<typeof classify>>();
  const reg = (await getJSON<any>(storage, "public/v1/caseno.json")) ?? { next: 1, byMint: {}, redirects: {} };
  let regChanged = false;
  const revived: { mint: string; symbol: string; caseNo: string; revivedAt: string | null; reserveUsd: number | null }[] = [];
  const revMeta = (await getJSON<Record<string, { at: string; reserveUsd: number | null }>>(storage, "private/work/revived.json")) ?? {};
  const rows: { e: Evidence; f: ReturnType<typeof extract>; v: ReturnType<typeof classify> }[] = [];
  for (const e of all) {
    if (manifest?.stages[e.mint] === "alive" && reg.byMint[e.mint]) {
      // admitted once, recovered since: out of the cohort, listed, number kept for a later death
      revived.push({ mint: e.mint, symbol: e.symbol, caseNo: reg.byMint[e.mint], revivedAt: revMeta[e.mint]?.at ?? null, reserveUsd: revMeta[e.mint]?.reserveUsd ?? null });
      bump("Revived after admission (recovered above the death test; listed in revived.json)");
      continue;
    }
    if ((e as any)._stage !== "examined") {
      bump("Holders never reached 100 (holders chart)");
      continue;
    }
    {
      const rv = removalReserve[e.mint];
      e.removalVault = rv ? { share: rv.share ?? null, preQuote: rv.preQuote ?? null, removedQuote: rv.removedQuote ?? null, error: rv.error } : null;
    }
    e.developerTokenCount = e.info?.developer ? devCount.get(e.info.developer) ?? 0 : 0;
    const f = extract(e);
    if (!f.dead) {
      bump("Not dead at token level after full examination");
      continue;
    }
    if (!isNotable(f)) {
      bump("Below notability (money in or holders)");
      continue;
    }
    if (f.excluded) {
      bump(f.excluded);
      continue;
    }
    if (f.repooled) {
      bump("Old token re-pooled inside the window (holder history starts 30 or more days before the pool)");
      excludedV12.push({ mint: e.mint, symbol: e.symbol, reason: "repooled", poolCreatedAt: e.poolCreatedAt });
      continue;
    }
    if (f.peakAfterDeath) {
      bump("Peak recorded after the time of death");
      excludedV12.push({ mint: e.mint, symbol: e.symbol, reason: "peak-after-death", poolCreatedAt: e.poolCreatedAt });
      continue;
    }
    rows.push({ e, f, v: classify(f) });
    v11.set(e.mint, classify(f, "1.1"));
  }
  rows.sort((a, b) => a.f.timeOfDeathAt - b.f.timeOfDeathAt || a.e.mint.localeCompare(b.e.mint));
  const index: IndexEntry[] = [];
  // case numbers are frozen at first admission (public/v1/caseno.json): stored, never recomputed, never reused
  for (const { e, f, v } of rows) {
    if (!reg.byMint[e.mint]) {
      reg.byMint[e.mint] = `26-${String(reg.next++).padStart(4, "0")}`;
      reg.firstAdmitted = { ...(reg.firstAdmitted ?? {}), [e.mint]: new Date().toISOString().slice(0, 10) };
      regChanged = true;
    }
    const caseNo: string = reg.byMint[e.mint];
    const dev = e.info?.developer ?? null;
    const peakDayClose = e.day.length ? Math.max(...e.day.map((d) => d[4])) : null;
    const ws = new Set((e.windowTrades?.trades ?? []).filter((t) => t.kind === "sell" && t.usd >= T.windowSellMinUsd).map((t) => t.from));
    const tr = [...(e.traders ?? [])].sort((a, b) => b.realized - a.realized);
    const wallets: WalletRow[] = tr.map((t) => ({
      address: t.address,
      solscan: `https://solscan.io/account/${t.address}`,
      explorer: t.explorer,
      noBuyRecorded: t.buyCount === 0,
      roundTrip: isRoundTrip(t),
      label: t.label,
      realized: Math.round(t.realized),
      buyUsd: Math.round(t.buyUsd),
      sellUsd: Math.round(t.sellUsd),
      buyCount: t.buyCount,
      sellCount: t.sellCount,
      avgBuy: t.avgBuy,
      tags: [...tagsFor(t, dev, peakDayClose, ws), ...(isRoundTrip(t) ? ["Round-trip wallet (volume, excluded from the totals)"] : [])],
    }));
    const evidence: EvidenceItem[] = [];
    for (const x of (e.liq?.events ?? []).filter((y) => y.kind === "remove").sort((a, b) => b.usd - a.usd).slice(0, 8))
      evidence.push({ label: "Liquidity removed", tx: x.tx, wallet: x.from, t: x.t, usd: Math.round(x.usd), note: "Removal recorded by Coingecko liquidity_events" });
    const bigSells = (e.windowTrades?.trades ?? []).filter((x) => x.kind === "sell").sort((a, b) => b.usd - a.usd).slice(0, 8);
    for (const x of bigSells) evidence.push({ label: "Large sell in the collapse window", tx: x.tx, wallet: x.from, t: x.t, usd: Math.round(x.usd), note: "Sell of $500 or more, Coingecko trades/range" });
    const endpoints = [
      "/onchain/networks/solana/tokens/multi/{mints}",
      "/onchain/networks/solana/tokens/{mint}/top_traders",
      "/onchain/networks/solana/pools/{pool}/ohlcv/day",
      "/onchain/networks/solana/tokens/{mint}/info",
      "/onchain/networks/solana/tokens/{mint}/holders_chart",
      ...(e.minute ? ["/onchain/networks/solana/pools/{pool}/ohlcv/minute"] : []),
      ...(e.liq?.tracked ? ["/onchain/networks/solana/pools/{pool}/liquidity_events"] : []),
      ...(e.quoteBalanceNow != null ? ["/onchain/networks/solana/pools/{pool}?include_composition=true"] : []),
      ...(e.windowTrades ? ["/onchain/networks/solana/tokens/{mint}/trades/range"] : []),
      "/coins/solana/market_chart",
    ];
    const minute = e.minute && f.peakAt ? e.minute.filter((c) => c[0] >= f.peakAt! - 3 * 3600 && c[0] <= (f.collapseAt ?? f.peakAt!) + 6 * 3600) : null;
    const cert = {
      mint: e.mint,
      rules: RULES_VERSION,
      mechanism: f.mechanism,
      posterior: v.posterior,
      code: v.code,
      status: v.status,
      conditions: f.conditions,
      bornAt: e.poolCreatedAt,
      diedAt: f.timeOfDeathAt,
      evidence: (e.liq?.events ?? []).filter((x) => x.kind === "remove").map((x) => x.tx).slice(0, 20),
      snapshot: e.snapshotAt,
    };
    const hash = certificateHash(cert);
    const sym = withhold(e.symbol);
    const c: CaseFile = {
      rules: RULES_VERSION,
      endpoints,
      evidence,
      lastTradeTx: null,
      citation: caseCitation({ caseNo, mint: e.mint, symbol: sym, diedAt: f.timeOfDeathAt, code: v.code, status: v.status, hash, retrievedAt: e.snapshotAt }),
      ogImage: `/case/${e.mint}/opengraph-image`,
      caseNo,
      mint: e.mint,
      symbol: withhold(e.symbol),
      name: withhold(e.name),
      imageUrl: e.isNsfw === false ? e.imageUrl : null,
      pool: e.pool,
      poolName: withhold(e.poolName),
      dex: e.dex,
      origin: f.origin,
      bornAt: e.poolCreatedAt,
      diedAt: f.timeOfDeathAt,
      diedBasis: f.timeOfDeathBasis,
      lastBreathAt: f.lastBreathAt,
      lastTradeAt: e.lastTradeAt,
      ageAtDeathHours: f.ageAtDeathHours,
      graduatedAt: e.launchpad?.completedAt ?? null,
      mechanism: f.mechanism,
      t90Min: f.t90Min,
      verdict: { code: v.code, status: v.status, top: v.top, posterior: v.posterior, possible: v.possible, reason: v.reason },
      indicators: v.indicators,
      conditions: f.conditions,
      money: { in: Math.round(f.moneyIn), out: Math.round(f.moneyOut), profit: Math.round(f.profitTaken), loss: Math.round(f.lossTaken), traders: f.traderCount },
      shares: { zeroBuy: f.zeroBuyShare, early: f.earlyShare, developer: f.devShare },
      wallets,
      removals: { count: f.removals, usd: Math.round(f.removedUsd), share: f.removalShare, shareBefore: f.removalShareBefore, soldWithin60s: f.removerSoldWithin60s, role: f.removerRole, events: (e.liq?.events ?? []).slice(0, 60) },
      window: e.windowTrades ? { from: e.windowTrades.from, to: e.windowTrades.to, sellers: f.windowSellers, topShare: f.topWindowSellerShare, sellUsd: f.windowSellUsd } : null,
      holders: { peak: f.holdersPeak, atDeath: f.holdersAtDeath, now: e.info?.holdersNow ?? null, series: e.holders ?? [] },
      developer: { address: dev, pctNow: e.info?.developerPct ?? null, sharedCount: e.developerTokenCount },
      chart: {
        day: e.day.map((d) => [d[0], d[4], Math.round(d[5])] as [number, number, number]),
        minute: minute ? down(minute, 360).map((d) => [d[0], d[4], Math.round(d[5])] as [number, number, number]) : null,
      },
      peakAt: f.peakAt,
      collapseAt: f.collapseAt,
      peakClose: f.peakClose,
      sol7d: f.sol7d,
      strictDeath: strictDeath(e),
      wGatePass: wGate(f, v.indicators),
      pending: f.pending,
      missing: f.missing,
      retrievedAt: e.snapshotAt,
      hash,
    };
    await putJSON(storage, `public/v1/cases/${e.mint}.json`, c);
    const top = wallets[0];
    index.push({
      caseNo,
      mint: e.mint,
      symbol: withhold(e.symbol),
      name: withhold(e.name),
      origin: f.origin,
      dex: e.dex,
      bornAt: e.poolCreatedAt,
      diedAt: f.timeOfDeathAt,
      ageAtDeathHours: Math.round(f.ageAtDeathHours * 10) / 10,
      mechanism: f.mechanism,
      code: v.code,
      status: v.status,
      p: v.top ? v.posterior[v.top] ?? null : null,
      pBand: v.top ? ((p) => (p >= 0.8 ? "0.8-1" : p >= 0.6 ? "0.6-0.8" : p >= 0.4 ? "0.4-0.6" : "under 0.4"))(v.posterior[v.top] ?? 0) : null,
      rules: RULES_VERSION,
      moneyIn: Math.round(f.moneyIn),
      profit: Math.round(f.profitTaken),
      topWallet: top && top.realized > 0 ? top.address : null,
      topRealized: top && top.realized > 0 ? top.realized : null,
      pending: f.pending,
      posterior: v.posterior,
    });
  }
  index.sort((a, b) => a.caseNo.localeCompare(b.caseNo));
  if (regChanged) await putJSON(storage, "public/v1/caseno.json", reg, true);
  await putJSON(storage, "public/v1/revived.json", { label: "Admitted tokens that have recovered above the death test and left the cohort. Their case numbers stay reserved.", n: revived.length, list: revived }, true);
  await putJSON(storage, "public/v1/index.json", { rules: RULES_VERSION, snapshotAt: all.length ? Math.max(...all.map((e) => e.snapshotAt)) : null, generatedAt: Math.floor(Date.now() / 1000), cases: index });
  {
    // v1.1 vs v1.2 on the same admitted cohort (v1.1 itself stays published under data/public/v1/rules-v1.1/)
    const cnt = (xs: string[]) => xs.reduce((a: Record<string, number>, k) => ((a[k] = (a[k] ?? 0) + 1), a), {});
    const trans: Record<string, number> = {};
    for (const r of rows) {
      const a = v11.get(r.e.mint)!.code;
      const b = r.v.code;
      if (a !== b) trans[`${a} -> ${b}`] = (trans[`${a} -> ${b}`] ?? 0) + 1;
    }
    const byRepool = excludedV12.filter((x) => x.reason === "repooled").length;
    await putJSON(
      storage,
      "public/v1/rules-diff.json",
      { label: "Rules v1.2 (revised after external review, Dec 4) against v1.1 on the same admitted cohort", n: rows.length, v11: cnt(rows.map((r) => v11.get(r.e.mint)!.code)), v12: cnt(rows.map((r) => r.v.code)), changed: rows.filter((r) => v11.get(r.e.mint)!.code !== r.v.code).length, transitions: Object.entries(trans).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ change: k, n })), exclusions: { repooledOldTokens: byRepool, peakAfterDeath: excludedV12.length - byRepool, list: excludedV12 } },
      true,
    );
    await putJSON(storage, "public/v1/exclusions.json", { label: "Cases removed in v1.2 (cohort hygiene)", rules: RULES_VERSION, list: excludedV12 }, true);
  }
  const publicFunnel = { ...funnel, notAdmitted, admitted: index.length };
  delete (publicFunnel as any).sliceCounts;
  await putJSON(storage, "public/v1/funnel.json", publicFunnel, true);
  const tally: Record<string, number> = {};
  for (const r of index) tally[`${r.code}/${r.status}`] = (tally[`${r.code}/${r.status}`] ?? 0) + 1;
  console.log(`Admitted ${index.length} deaths.`, tally);
  console.log("Not admitted:", notAdmitted);
  for (const r of index.slice(0, 400)) {
    const c = rows.find((x) => x.e.mint === r.mint)!;
    console.log(
      [r.caseNo, r.symbol.slice(0, 10).padEnd(10), r.origin.padEnd(15), c.f.mechanism.padEnd(7), (c.f.t90Min == null ? "-" : Math.round(c.f.t90Min)).toString().padStart(6), r.code.padEnd(2), r.status.padEnd(12), JSON.stringify(r.posterior), `$${r.moneyIn}`, c.f.missing.join("|")].join(" "),
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
