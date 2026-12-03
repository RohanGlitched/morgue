import { NextResponse } from "next/server";
import { CAUSES, CAUSE_ORDER, CONDITIONS, MECHANISMS, ORIGINS, RULES_VERSION } from "@/core/causes";
import { API_HEADERS } from "@/lib/apiHeaders";
import { getReport } from "@/server/data";

/** GET /api/v1/causes: the cause codes with plain definitions and, when the report exists, each cause's share with its 95% interval. */
export async function GET() {
  const r = await getReport();
  return NextResponse.json(
    {
      rules: RULES_VERSION,
      n: r?.n ?? null,
      causes: CAUSE_ORDER.map((k) => ({ code: k, name: CAUSES[k].name, short: CAUSES[k].short, plain: CAUSES[k].plain, share: r?.csmf?.[k] ?? null })),
      mechanisms: MECHANISMS,
      conditions: CONDITIONS,
      origins: ORIGINS,
    },
    { headers: API_HEADERS },
  );
}
