import { NextResponse } from "next/server";
import { CAUSES } from "@/core/causes";
import { BASE58, scanTokenAccounts, STABLES, WSOL } from "@/core/solana";
import { withhold } from "@/core/display";
import { API_HEADERS } from "@/lib/apiHeaders";
import { getIndex } from "@/server/data";

/**
 * GET /api/v1/wallet/{address}: read-only graveyard. Lists the wallet's SPL and Token-2022 token accounts (mainnet RPC read)
 * that match a Morgue case file, with the account's exact lamports. No Coingecko call, nothing signed.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!BASE58.test(address)) return NextResponse.json({ error: "That is not a Solana address." }, { status: 400 });
  let accounts;
  try {
    accounts = await scanTokenAccounts(address, "mainnet-beta");
  } catch {
    return NextResponse.json({ error: "The Solana RPC did not answer in time. Try again in a minute." }, { status: 502 });
  }
  const idx = await getIndex();
  const reg = new Map(idx.cases.map((c) => [c.mint, c]));
  const real = accounts.filter((a) => !(a.decimals === 0 && a.amountRaw === "1") && a.mint !== WSOL && !STABLES.has(a.mint));
  const dead = real
    .filter((a) => reg.has(a.mint))
    .map((a) => {
      const c = reg.get(a.mint)!;
      return {
        account: a.pubkey,
        program: a.program,
        mint: a.mint,
        symbol: withhold(c.symbol),
        caseNo: c.caseNo,
        code: c.code,
        cause: c.status === "undetermined" ? "Undetermined" : CAUSES[c.code].short,
        status: c.status,
        diedAt: c.diedAt,
        balance: a.uiAmount,
        lamports: a.lamports,
        caseUrl: `/case/${c.mint}`,
      };
    });
  return NextResponse.json(
    {
      address,
      cluster: "mainnet-beta",
      accountsScanned: accounts.length,
      tokenAccounts: real.length,
      dead,
      deadCount: dead.length,
      rentLamportsInDead: dead.reduce((s, d) => s + d.lamports, 0),
      note: "Only tokens with a Morgue case file are listed. Rent is each account's actual lamports. Burial is built by /api/bury and signed in your own wallet.",
    },
    { headers: API_HEADERS },
  );
}
