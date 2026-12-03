import { NextResponse } from "next/server";
import { API_HEADERS } from "@/lib/apiHeaders";
import { getIndex } from "@/server/data";

/** GET /api/v1/cases?code=&origin=&status=&q=&sort=died|-died|money|-money&limit=&cursor= (index rows, no case bodies) */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const idx = await getIndex();
  const code = u.searchParams.get("code");
  const origin = u.searchParams.get("origin");
  const status = u.searchParams.get("status");
  const q = (u.searchParams.get("q") || "").toLowerCase().trim();
  const sort = u.searchParams.get("sort") || "-died";
  const limit = Math.min(200, Math.max(1, Number(u.searchParams.get("limit")) || 50));
  const offset = Math.max(0, Number(u.searchParams.get("cursor")) || 0);
  let rows = idx.cases.filter((c) => (!code || c.code === code) && (!origin || c.origin === origin) && (!status || c.status === status) && (!q || c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q) || c.mint.toLowerCase().startsWith(q) || c.caseNo === q));
  const key: Record<string, (c: (typeof rows)[number]) => number> = { died: (c) => c.diedAt, money: (c) => c.moneyIn, profit: (c) => c.profit };
  const desc = sort.startsWith("-");
  const f = key[sort.replace(/^-/, "")] ?? key.died;
  rows = [...rows].sort((a, b) => (desc ? f(b) - f(a) : f(a) - f(b)));
  const page = rows.slice(offset, offset + limit);
  return NextResponse.json(
    { rules: idx.rules, snapshotAt: idx.snapshotAt, total: rows.length, limit, nextCursor: offset + limit < rows.length ? String(offset + limit) : null, cases: page },
    { headers: API_HEADERS },
  );
}
