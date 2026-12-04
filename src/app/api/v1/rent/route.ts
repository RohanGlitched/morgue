import { NextResponse } from "next/server";
import { rentMinimums } from "@/core/solana";

export const revalidate = 3600;

/** Rent-exempt minimums for a token account, read from getMinimumBalanceForRentExemption on each cluster. */
export async function GET() {
  try {
    const [devnet, mainnet] = await Promise.all([rentMinimums("devnet"), rentMinimums("mainnet-beta")]);
    return NextResponse.json(
      {
        measuredAt: new Date().toISOString(),
        method: "getMinimumBalanceForRentExemption(165) for an SPL token account, (170) for the smallest Token-2022 account",
        devnet: { splLamports: devnet.spl, token2022Lamports: devnet.token2022 },
        mainnetBeta: { splLamports: mainnet.spl, token2022Lamports: mainnet.token2022 },
        note: "Accounts opened before the minimum was lowered hold more (typically 2,039,280 SPL, 2,074,080 Token-2022). Morgue shows each account's own lamports.",
      },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400", "Access-Control-Allow-Origin": "*" } },
    );
  } catch {
    return NextResponse.json({ error: "The Solana RPC did not answer. Try again in a minute." }, { status: 503 });
  }
}
