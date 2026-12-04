/**
 * Daily refresh (runs on the worker VM at 02:00 UTC, or by hand). Admits new deaths and enforces the 72-hour hold.
 *  1. re-read the vitals of every cohort token (tokens/multi, 30 per call, about 110 calls)
 *  2. tokens now under $5,000 of reserve that were alive or never screened: top traders (cached when already fetched), the
 *     v1.1 notability screen, and a full examination when notable (examineToken, the same code as the cohort run)
 *  3. cases still inside the 72-hour hold at their last examination are re-examined with fresh reads once the hold has passed
 *  4. classify, publish, measure rent for new mints, write docs data and health.json
 * The cohort definition does not move: pools born 16 May to 15 Nov 2026. Only the outcome of tokens still alive then is refreshed.
 * Stops admitting after 13 Dec 2026 (the report freezes). Usage: tsx worker/refresh.ts [--dry=1] [--cap=2500]
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { num } from "../src/core/cg";
import { isRoundTrip, T } from "../src/core/rules/features";
import { getJSON, putJSON } from "../src/core/storage";
import type { IndexEntry } from "../src/core/types";
import { examineToken, type PoolRef } from "./examine-lib";
import { ROOT, iso, makeClient, nowSec, pool, storage, traders } from "./lib";

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")));
const DAY = 86400;
const STOP_AFTER = Date.parse("2026-12-13T23:59:59Z") / 1000;

async function main() {
  const t0 = nowSec();
  const dry = args.dry != null;
  if (t0 > STOP_AFTER && !args.force) {
    console.log("Past 13 Dec 2026: the report is frozen, no refresh.");
    return;
  }
  const roster = await getJSON<{ snapshotAt: number; tokens: PoolRef[] }>(storage, "private/work/roster-full.json");
  const manifest = await getJSON<{ snapshotAt: number; run: string; stages: Record<string, string> }>(storage, "private/work/manifest-full.json");
  if (!roster || !manifest) throw new Error("no roster or manifest: run the cohort first");
  const byMint = new Map(roster.tokens.map((p) => [p.mint, p]));
  const cg = makeClient("refresh-" + new Date().toISOString().slice(0, 13));
  cg.callCap = Number(args.cap ?? 2500);
  const S = t0;

  const solR = await cg.get(`/coins/solana/market_chart?vs_currency=usd&days=240&interval=daily`, { maxAgeSec: DAY });
  const solDaily: Record<number, number> = {};
  for (const [t, p] of solR.body?.prices ?? []) solDaily[Math.floor(t / 1000 / DAY)] = p;

  // 1. vitals
  const mints = [...byMint.keys()];
  const vitals = new Map<string, any>();
  const batches: string[][] = [];
  for (let i = 0; i < mints.length; i += 30) batches.push(mints.slice(i, i + 30));
  await pool(batches, 3, async (b) => {
    const r = await cg.get(`/onchain/networks/solana/tokens/multi/${b.join(",")}?include_inactive_source=true&include=top_pools`, { maxAgeSec: 3 * 3600 });
    for (const t of r.body?.data ?? []) vitals.set(t.attributes.address, t.attributes);
  });
  console.log(`vitals ${vitals.size}/${mints.length}, calls ${cg.calls}`);

  // 2. new deaths
  const underReserve = mints.filter((m) => {
    const v = vitals.get(m);
    return v && (num(v.total_reserve_in_usd) ?? 0) < T.deadQuietReserveUsd * 5;
  });
  const idx = await getJSON<{ cases: IndexEntry[] }>(storage, "public/v1/index.json");
  const pending = new Set((idx?.cases ?? []).filter((c) => c.pending).map((c) => c.mint));
  // a token is screened (top traders) once; later days only look at tokens never screened, alive-stage ones and pending cases
  const screened = new Set<string>((await getJSON<{ mints: string[] }>(storage, "private/work/refresh-screened.json"))?.mints ?? []);
  const todo = underReserve.filter((m) => {
    const st = manifest.stages[m];
    // an admitted case whose reserve is back above the death threshold is re-read: it may have revived
    if (st === "examined") return pending.has(m) || (num(vitals.get(m)?.total_reserve_in_usd) ?? 0) >= T.deadQuietReserveUsd;
    return !screened.has(m) || st === "alive";
  });
  console.log(`${underReserve.length} under $${T.deadQuietReserveUsd}, ${todo.length} to screen or re-examine (${pending.size} pending)`);
  const revivedNow: Record<string, { at: string; reserveUsd: number | null }> = {};
  let admittedNew = 0;
  let reexamined = 0;
  if (!dry) {
    await pool(todo, 3, async (m) => {
      const p = byMint.get(m)!;
      const wasPending = pending.has(m);
      screened.add(m);
      const tt = await cg.get(`/onchain/networks/solana/tokens/${m}/top_traders?traders=max&include_address_label=true`, wasPending ? { maxAgeSec: 3600 } : {});
      const l = traders(tt.body);
      const organic = (l ?? []).filter((t) => !isRoundTrip(t)).reduce((a, t) => a + t.buyUsd, 0);
      if (organic < T.notableMoneyInUsd && !wasPending) return;
      const { stage, evidence } = await examineToken(cg, S, solDaily, p, vitals.get(m), tt.body, { maxAgeSec: wasPending ? 3600 : undefined });
      if (stage === "alive") {
        if (manifest.stages[m] === "examined") {
          // revived: flip back to alive, out of the cohort (classify lists it in revived.json)
          manifest.stages[m] = "alive";
          revivedNow[m] = { at: iso(nowSec()), reserveUsd: num(vitals.get(m)?.total_reserve_in_usd) ?? null };
        }
        return;
      }
      await putJSON(storage, `private/evidence/${m}.json`, { ...evidence, solDaily, _stage: stage });
      manifest.stages[m] = stage;
      if (wasPending) reexamined++;
      else if (stage === "examined") admittedNew++;
    });
  }
  if (!dry && Object.keys(revivedNow).length) await putJSON(storage, "private/work/revived.json", { ...((await getJSON<any>(storage, "private/work/revived.json")) ?? {}), ...revivedNow }, true);
  if (!dry) await putJSON(storage, "private/work/refresh-screened.json", { mints: [...screened] }, true);
  console.log(`new deaths examined ${admittedNew}, re-examined after hold ${reexamined}, calls ${cg.calls}`);

  await cg.flushLedger();
  const k = (await cg.get("/key", { noCache: true })).body;
  await putJSON(storage, "private/work/key-last.json", { at: iso(nowSec()), used: k?.current_total_monthly_calls, remaining: k?.current_remaining_monthly_calls, monthlyCredit: k?.monthly_call_credit });
  if (dry) return;
  await putJSON(storage, "private/work/manifest-full.json", { ...manifest, refreshedAt: iso(t0) });

  // 4. rebuild the published dataset (child processes so each script starts clean)
  const run = (script: string) => {
    const r = spawnSync(process.execPath, [path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs"), script], { cwd: ROOT, stdio: "inherit", env: process.env });
    if (r.status !== 0) throw new Error(`${script} failed`);
  };
  await cg.flushLedger();
  run("worker/classify.ts");
  run("worker/removal-reserve.ts"); // reads only mints not yet read (public Solana RPC)
  run("worker/classify.ts");
  run("worker/publish.ts");
  run("worker/rent.ts");
  run("worker/publish.ts");
  run("worker/docs-data.ts");
  const h = (await getJSON<any>(storage, "public/v1/health.json")) ?? {};
  await putJSON(storage, "public/v1/health.json", { ...h, lastRefresh: { at: t0, atIso: iso(t0), newDeaths: admittedNew, reexaminedAfterHold: reexamined, calls: cg.calls, cacheHits: cg.cacheHits }, updatedAt: nowSec() }, true);
  console.log("refresh done", { admittedNew, reexamined, calls: cg.calls });
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
