import { NextResponse } from "next/server";
import { API_HEADERS } from "@/lib/apiHeaders";
import { getFunnel, getReport } from "@/server/data";

/** GET /api/v1/stats: the headline figures of the report (every one with n and a 95% interval) and the admission funnel. */
export async function GET() {
  const r: any = await getReport();
  if (!r) return NextResponse.json({ error: "Report not published yet." }, { status: 503 });
  const { weekly, hours, ...rest } = r;
  return NextResponse.json({ ...rest, funnel: (await getFunnel()) ?? r.funnel }, { headers: API_HEADERS });
}
