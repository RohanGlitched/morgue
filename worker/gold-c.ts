/**
 * "Near-miss controls (assembled Dec 5)": alive controls, to measure false positives of the death test.
 *  freeze: pick 60 controls from the cohort roster by a rule that does not involve the classifier (seeded sha256 order of tokens that
 *          are clearly alive from the vitals: reserve >= $50k, 24h volume >= $5k, primary pool at least 21 days old at the snapshot),
 *          write gold/setC-nearmiss.json and hash it together with gold/setC-note.md into docs/setC-manifest.json.
 *  run:    examine each control exactly as the cohort is examined (day candles, death test) and write gold/setC-nearmiss-result.json.
 *          A near-miss control that the death test calls dead is a false positive.
 * Usage: tsx worker/gold-c.ts freeze | run
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { num } from "../src/core/cg";
import { wilson } from "../src/core/stats";
import { getJSON } from "../src/core/storage";
import { examineToken, type PoolRef } from "./examine-lib";
import { ROOT, iso, makeClient, nowSec, pool, storage } from "./lib";

const DAY = 86400;
const SEED = "morgue-near-miss-controls-v1";
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const P = (f: string) => path.join(ROOT, f);
const lf = (f: string) => readFileSync(P(f), "utf8").replace(/\r\n/g, "\n");

async function freeze() {
  const roster = await getJSON<{ snapshotAt: number; tokens: PoolRef[] }>(storage, "private/work/roster-full.json");
  if (!roster) throw new Error("no roster");
  const S = roster.snapshotAt;
  const cg = makeClient("goldb-freeze");
  const old = roster.tokens.filter((t) => Date.now() / 1000 - t.createdAt >= 21 * DAY);
  const vit = new Map<string, any>();
  const batches: string[][] = [];
  const ms = old.map((t) => t.mint);
  for (let i = 0; i < ms.length; i += 30) batches.push(ms.slice(i, i + 30));
  await pool(batches, 3, async (b) => {
    const r = await cg.get(`/onchain/networks/solana/tokens/multi/${b.join(",")}?include_inactive_source=true`, { maxAgeSec: 6 * 3600 });
    for (const t of r.body?.data ?? []) vit.set(t.attributes.address, t.attributes);
  });
  const alive = old.filter((t) => {
    const v = vit.get(t.mint);
    const r = num(v?.total_reserve_in_usd) ?? 0;
    return v && r >= 1000 && r < 5000 && (num(v.volume_usd?.h24) ?? 0) >= 500;
  });
  alive.sort((a, b) => (sha(SEED + a.mint) < sha(SEED + b.mint) ? -1 : 1));
  const controls = alive.slice(0, 60).map((t) => ({ mint: t.mint, pool: t.pool, dex: t.dex, quote: t.quote, createdAt: t.createdAt, name: t.name, reserveUsd: num(vit.get(t.mint).total_reserve_in_usd), volume24hUsd: num(vit.get(t.mint).volume_usd?.h24) }));
  writeFileSync(P("gold/setC-nearmiss.json"), JSON.stringify({ label: "Near-miss controls (assembled Dec 5, after external review): tokens under the death screen but still trading", seed: SEED, rule: "tokens with a primary pool at least 21 days old, reserve from $1,000 to under $5,000 and 24h volume of at least $500 in vitals read on the freeze date, in sha256(seed+mint) order, first 60", snapshotAt: S, eligibleControls: alive.length, controls }, null, 1));
  const files = ["gold/setC-note.md", "gold/setC-nearmiss.json", "worker/gold-c.ts"].map((f) => ({ path: f, sha256: sha(lf(f)) }));
  const manifest = { label: "Near-miss controls (assembled Dec 5)", frozenAt: new Date().toISOString(), rules: "1.1", files };
  const text = JSON.stringify(manifest, null, 1) + "\n";
  writeFileSync(P("docs/setC-manifest.json"), text);
  console.log("controls", controls.length, "of", alive.length, "eligible; manifest sha256", sha(text));
}

async function run() {
  if (!existsSync(P("docs/setC-manifest.json"))) throw new Error("freeze first");
  const man = JSON.parse(readFileSync(P("docs/setC-manifest.json"), "utf8"));
  for (const f of man.files) if (sha(lf(f.path)) !== f.sha256) throw new Error(`${f.path} changed since it was frozen`);
  const { controls, snapshotAt } = JSON.parse(readFileSync(P("gold/setC-nearmiss.json"), "utf8"));
  const S = nowSec();
  const cg = makeClient("goldb-run");
  const solR = await cg.get(`/coins/solana/market_chart?vs_currency=usd&days=240&interval=daily`, { maxAgeSec: DAY });
  const solDaily: Record<number, number> = {};
  for (const [t, p] of solR.body?.prices ?? []) solDaily[Math.floor(t / 1000 / DAY)] = p;
  const rows: any[] = [];
  await pool(controls as any[], 3, async (c) => {
    const v = (await cg.get(`/onchain/networks/solana/tokens/multi/${c.mint}?include_inactive_source=true&include=top_pools`, { maxAgeSec: 3600 })).body?.data?.[0]?.attributes;
    const tt = (await cg.get(`/onchain/networks/solana/tokens/${c.mint}/top_traders?traders=max&include_address_label=true`, { maxAgeSec: 6 * 3600 })).body;
    const ref: PoolRef = { pool: c.pool, mint: c.mint, quote: c.quote, dex: c.dex, createdAt: c.createdAt, name: c.name };
    const { stage } = await examineToken(cg, S, solDaily, ref, v, tt, { maxAgeSec: 3600 });
    rows.push({ mint: c.mint, name: c.name, stage, flaggedDead: stage !== "alive", reserveNowUsd: num(v?.total_reserve_in_usd) });
  });
  const fp = rows.filter((r) => r.flaggedDead);
  const out = { label: man.label, ranAt: iso(S), frozenSnapshotAt: snapshotAt, n: rows.length, falsePositives: fp.length, falsePositiveRate: wilson(fp.length, rows.length), falsePositivesListedFirst: fp, controls: rows, calls: cg.calls, note: "Near-miss controls sit just inside the death screen (reserve under $5,000) but still trade. They test the death test where it can fail. They say nothing about cause classification." };
  writeFileSync(P("gold/setC-nearmiss-result.json"), JSON.stringify(out, null, 1));
  console.log(`controls ${rows.length}, flagged dead ${fp.length}`, out.falsePositiveRate);
}
(process.argv[2] === "run" ? run() : freeze()).catch((e) => {
  console.error(e);
  process.exit(1);
});
