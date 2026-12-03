import { NextResponse } from "next/server";
import { BASE58 } from "@/core/solana";
import { funderBalance, provisionDemoWallet } from "@/server/demo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const seen = new Map<string, number[]>();
const PER_HOUR = 4;

/** POST {owner}: fund a throwaway devnet wallet with three test token accounts. Devnet only. */
export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const now = Date.now();
  const hits = (seen.get(ip) ?? []).filter((t) => now - t < 3600_000);
  if (hits.length >= PER_HOUR) return NextResponse.json({ error: "That is four demo wallets in the last hour from this connection. Use one of them, or come back later." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const owner = String(body.owner || "");
  if (!BASE58.test(owner)) return NextResponse.json({ error: "That is not a Solana address." }, { status: 400 });
  try {
    const r = await provisionDemoWallet(owner);
    seen.set(ip, [...hits, now]);
    return NextResponse.json({ ok: true, cluster: "devnet", owner, ...r });
  } catch (e: any) {
    const m = String(e?.message || e);
    return NextResponse.json({ error: /fund is empty/.test(m) ? m : "The devnet demo could not be set up just now. Try again in a minute." }, { status: 502 });
  }
}

export async function GET() {
  try {
    return NextResponse.json({ available: (await funderBalance()) > 40_000_000, cluster: "devnet" });
  } catch {
    return NextResponse.json({ available: false, cluster: "devnet" });
  }
}
