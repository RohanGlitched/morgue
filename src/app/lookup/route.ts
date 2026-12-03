import { NextResponse } from "next/server";
import { BASE58, rpcFor } from "@/core/solana";
import { address } from "@solana/kit";
import { getIndex } from "@/server/data";

export const dynamic = "force-dynamic";
const TOKEN_PROGRAMS = new Set(["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]);

/**
 * GET /lookup?q=...  Resolves a pasted mint, wallet address, case number or ticker and redirects.
 * Works without JavaScript (the Lookup form posts here).
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const q = (u.searchParams.get("q") || "").trim();
  const to = (p: string) => NextResponse.redirect(new URL(p, u.origin), 303);
  if (!q) return to("/?lookup=empty");
  const idx = await getIndex();
  const byMint = idx.cases.find((c) => c.mint === q);
  if (byMint) return to(`/case/${q}`);
  const byNo = idx.cases.find((c) => c.caseNo === q.replace(/^case\s*/i, ""));
  if (byNo) return to(`/case/${byNo.mint}`);
  if (!BASE58.test(q)) return to(`/cases?q=${encodeURIComponent(q.replace(/^\$/, ""))}`);
  // an address: a token mint outside the cohort, or a wallet
  try {
    const r: any = await rpcFor("mainnet-beta").getAccountInfo(address(q), { encoding: "base64" }).send();
    const owner = r.value?.owner;
    if (owner && TOKEN_PROGRAMS.has(String(owner)) && r.value.data) return to(`/case/${q}`); // renders the friendly "not in our cohort" page
  } catch {
    /* RPC unavailable: treat as a wallet, the wallet page reports its own errors */
  }
  return to(`/wallet/${q}`);
}
