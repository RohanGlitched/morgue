import { NextResponse } from "next/server";
import { getIndex, getJson } from "@/server/data";

/** GET /api/v1/health: when the data was last updated, the rules version, counts and the Coingecko call counter. Short cache so it shows freshness. */
export async function GET() {
  const idx = await getIndex();
  const h = await getJson<Record<string, any>>("health.json");
  const now = Math.floor(Date.now() / 1000);
  const updatedAt = h?.updatedAt ?? idx.generatedAt ?? null;
  return NextResponse.json(
    {
      ok: idx.cases.length > 0,
      rules: idx.rules,
      updatedAt,
      ageHours: updatedAt ? Math.round(((now - updatedAt) / 3600) * 10) / 10 : null,
      snapshotAt: idx.snapshotAt,
      cases: idx.cases.length,
      pending: idx.cases.filter((c) => c.pending).length,
      lastRefresh: h?.lastRefresh ?? null,
      refreshUntil: "2026-12-13",
      coingecko: h?.coingecko ?? null,
      attribution: "Data provided by Coingecko (https://www.coingecko.com/en/api)",
    },
    { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=120", "access-control-allow-origin": "*" } },
  );
}
