/** Replays the enumeration slice (run.ts stage A) that should have contained each missing token's pool. Read-only, at most 10 calls per token. */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, makeClient } from "./lib";
const S = 1796327627, DAY = 86400, FROM = Date.parse("2026-05-16T00:00:00Z") / 1000;
const T = [
  { name: "Manlets", pool: "HLERTWAJmWsVXpXjjHezWodi7iVvUGBivJ6JVrdacE3f", dex: "pumpswap", created: 1781377941 },
  { name: "ONLYFANS", pool: "FQQ3q3nvLMz1VDCM2xPW4KBHsQCqbYSJWeNtnggaya5F", dex: "pumpswap", created: 1781531897 },
  { name: "LLAMA", pool: "CpFRn3Wn8Ta8CztNLYkf52FV5vZKNBBykFpCvMZU9WUa", dex: "meteora-damm-v2", created: 1790922197 },
  { name: "PERCY", pool: "8JdjbgoZbym8DZdo2Cg2ZrM2eHCR8Nz38sGCHZUnkCs3", dex: "meteora-damm-v2", created: 1791082215 },
];
async function main() {
  const cg = makeClient("recall-enum");
  const out: any[] = [];
  for (const t of T) {
    const d = FROM + Math.floor((t.created - FROM) / DAY) * DAY;
    let seen = 0, found: number | null = null, lastFull = 0, holderMin: any = null;
    for (const holders of [300, 0]) {
      seen = 0; found = null;
      for (let page = 1; page <= 10; page++) {
        const q = new URLSearchParams({ networks: "solana", dexes: t.dex, sort: "pool_created_at_desc", pool_created_hour_min: String(Math.floor((S - (d + DAY)) / 3600)), pool_created_hour_max: String(Math.ceil((S - d) / 3600)), page: String(page) });
        if (holders) q.set("holder_count_min", String(holders));
        const r = await cg.get(`/onchain/pools/megafilter?${q}`);
        const data: any[] = r.body?.data ?? [];
        const inDay = data.filter((p) => { const c = Math.floor(Date.parse(p.attributes.pool_created_at) / 1000); return c >= d && c < d + DAY; });
        seen += inDay.length;
        if (data.some((p) => p.attributes.address === t.pool)) { found = page; holderMin = holders; break; }
        if (data.length < 20) break;
        lastFull = page;
      }
      out.push({ name: t.name, dex: t.dex, holderCountMin: holders, poolFoundOnPage: found, poolsSeenInSlice: seen, pagesFetchedAllFull: lastFull });
      if (found) break;
    }
  }
  await cg.flushLedger();
  console.log(JSON.stringify(out, null, 1));
  writeFileSync(path.join(ROOT, "data/public/v1/recall-enum.json"), JSON.stringify(out, null, 1));
}
main().catch((e) => { console.error(e); process.exit(1); });
