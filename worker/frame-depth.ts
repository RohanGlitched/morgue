/**
 * Does the pool listing thin with pool age? For one day per month, count the pools the megafilter lists for that creation day on each DEX,
 * with no holder filter (up to 10 pages of 20). Writes data/public/v1/frame-depth.json. Read-only Coingecko calls (about 60).
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, makeClient } from "./lib";
const S = 1796327627, DAY = 86400;
const DAYS = ["2026-06-15", "2026-07-15", "2026-08-15", "2026-09-15", "2026-10-15", "2026-11-10"];
async function main() {
  const cg = makeClient("frame-depth");
  const out: any[] = [];
  for (const day of DAYS) {
    const d = Date.parse(day + "T00:00:00Z") / 1000;
    for (const dex of ["pumpswap", "meteora-damm-v2"]) {
      let n = 0, pages = 0;
      for (let page = 1; page <= 10; page++) {
        const q = new URLSearchParams({ networks: "solana", dexes: dex, sort: "pool_created_at_desc", pool_created_hour_min: String(Math.floor((S - (d + DAY)) / 3600)), pool_created_hour_max: String(Math.ceil((S - d) / 3600)), page: String(page) });
        const r = await cg.get(`/onchain/pools/megafilter?${q}`);
        const data: any[] = r.body?.data ?? [];
        pages = page;
        n += data.filter((p) => { const c = Math.floor(Date.parse(p.attributes.pool_created_at) / 1000); return c >= d && c < d + DAY; }).length;
        if (data.length < 20) break;
      }
      out.push({ day, dex, poolsListed: n, pagesRead: pages, hitPageCap: pages === 10 });
    }
  }
  await cg.flushLedger();
  writeFileSync(path.join(ROOT, "data/public/v1/frame-depth.json"), JSON.stringify({ label: "Pools listed by the megafilter for one creation day per month, no holder filter", snapshotAt: S, rows: out }, null, 1));
  console.log(JSON.stringify(out));
}
main().catch((e) => { console.error(e); process.exit(1); });
