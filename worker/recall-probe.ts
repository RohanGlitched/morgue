/**
 * Cohort recall probe: for documented dead in-window tokens that are absent from the admitted cohort, find the screen that removed each.
 * Reads the roster, manifest, funnel and evidence from the store (no Coingecko calls unless --live=1, which reads tokens/multi once).
 */
import { extract, isNotable, T } from "../src/core/rules/features";
import { getJSON } from "../src/core/storage";
import { writeFileSync } from "node:fs";
import { num } from "../src/core/cg";
import { ROOT, iso, makeClient, nowSec, storage } from "./lib";
import path from "node:path";

const MINTS: Record<string, string> = { Manlets: "HM3Waj53kGVzW6eW3AzSH9gAPCzMy6t9qew6F6nDizjw", LLAMA: "8f5m7Y8po64WviteV1LKnN43M8Z8gUvDnNWRkDK1aSXo", PERCY: "2pA25N1kJdFMo5YApiykmsHWydXRnbb62cTXsr1NiZ5f", ONLYFANS: "7oE8o8kS6iyn5GyGhaBoi2HNz9M9m6n7VEdUWaxpump" };
async function main() {
  const cg = makeClient("recall-probe");
  const r = await cg.get(`/onchain/networks/solana/tokens/multi/${Object.values(MINTS).join(",")}?include_inactive_source=true`, { noCache: true });
  const live = new Map<string, any>((r.body?.data ?? []).map((t: any) => [t.attributes.address, t.attributes]));
  const out: any[] = [];
  const holdersInfo: Record<string, any> = {};
  const roster = await getJSON<any>(storage, "private/work/roster-full.json");
  const manifest = await getJSON<any>(storage, "private/work/manifest-full.json");
  console.log("roster", roster?.tokens?.length, "manifest stages", Object.keys(manifest?.stages ?? {}).length);
  for (const [name, m] of Object.entries(MINTS)) {
    if (!m) continue;
    const inRoster = roster?.tokens?.find((p: any) => p.mint === m) ?? null;
    const stage = manifest?.stages?.[m] ?? null;
    const ev = await getJSON<any>(storage, `private/evidence/${m}.json`);
    let f: any = null;
    if (ev) { try { f = extract(ev); } catch {} }
    const a = live.get(m);
    const info = (await cg.get(`/onchain/networks/solana/tokens/${m}/info`, { noCache: true })).body?.data?.attributes;
    const hc = (await cg.get(`/onchain/networks/solana/tokens/${m}/holders_chart?days=30`, { noCache: true })).body;
    const series: number[] = (hc?.data?.attributes?.token_holders_list ?? []).map((x: any) => Number(x[1] ?? x)).filter((x: number) => Number.isFinite(x));
    holdersInfo[name] = { now: num(info?.holders?.count) ?? null, seriesMax: series.length ? Math.max(...series) : null };
    out.push({ name, mint: m, inEnumeratedRoster: !!inRoster, holdersNow: holdersInfo[name].now, holdersMax30d: holdersInfo[name].seriesMax, reserveNowUsd: num(a?.total_reserve_in_usd) ?? null, volume24hUsd: num(a?.volume_usd?.h24) ?? null });
    console.log(name, m, { inRoster: !!inRoster, poolCreatedAt: inRoster?.poolCreatedAt ?? inRoster?.created ?? null, stage, hasEvidence: !!ev, evStage: ev?._stage, dead: f?.dead, notable: f ? isNotable(f) : null, peakHolders: f?.peakHolders, moneyIn: f?.moneyIn, excluded: f?.excluded, reserve: f?.reserveNow });
  }
  await cg.flushLedger();
  writeFileSync(path.join(ROOT, 'data/public/v1/recall-probe.json'), JSON.stringify({ at: iso(nowSec()), tokens: out }, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
