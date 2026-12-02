import { NextResponse } from "next/server";
import { getCase } from "@/server/data";

export async function GET(_req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return NextResponse.json({ error: "Not a Solana address." }, { status: 400 });
  const c = await getCase(mint);
  if (!c) return NextResponse.json({ error: "No record for this mint. It may be alive, below notability, or outside the cohort." }, { status: 404 });
  const { chart, wallets, indicators, ...rest } = c;
  return NextResponse.json(
    { ...rest, indicators, topWallets: wallets.slice(0, 3), attribution: "Data provided by Coingecko (https://www.coingecko.com/en/api)" },
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}
