import { NextResponse } from "next/server";
import { CAUSES } from "@/core/causes";
import { withhold } from "@/core/display";
import { actionHeaders, buildActionBurial, siteOf } from "@/lib/actions";
import { getCase } from "@/server/data";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new Response(null, { headers: actionHeaders() });
}

/** Action card for one death certificate: "Bury mine" builds the burial for the signer's account of this mint. */
export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const c = await getCase(mint);
  if (!c) return NextResponse.json({ message: "No Morgue record for this mint." }, { status: 404, headers: actionHeaders() });
  const base = siteOf(req);
  const day = new Date(c.diedAt * 1000).toISOString().slice(0, 10);
  const cause = c.verdict.status === "undetermined" ? "Cause undetermined" : `${c.verdict.status === "probable" ? "Probable" : "Possible"} cause: ${CAUSES[c.verdict.code].short}${c.verdict.top ? ` (${(c.verdict.posterior[c.verdict.top] ?? 0).toFixed(2)})` : ""}`;
  return NextResponse.json(
    {
      type: "action",
      icon: `${base}${c.ogImage}`,
      title: `Death certificate: ${withhold(c.symbol)}`,
      description: `Died ${day}. ${cause}. Data provided by Coingecko. Burning cannot be undone; the rent from the closed account comes back to you.`,
      label: "Bury mine",
      links: {
        actions: [
          { type: "transaction", label: "Bury mine", href: `${base}/api/actions/case/${mint}` },
          { type: "external-link", label: "View case file", href: `${base}/case/${mint}` },
        ],
      },
    },
    { headers: actionHeaders() },
  );
}

export async function POST(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  let account = "";
  try {
    account = String((await req.json()).account || "");
  } catch {
    return NextResponse.json({ message: "The request needs a Solana account." }, { status: 400, headers: actionHeaders() });
  }
  try {
    const { built, pick, cluster } = await buildActionBurial(account, mint);
    return NextResponse.json(
      { type: "transaction", transaction: built.transactions[0], message: `Burns and closes ${pick.length} account on ${cluster} and returns ${(built.lamportsReturned / 1e9).toFixed(6)} SOL of rent to you. Burning cannot be undone.` },
      { headers: actionHeaders() },
    );
  } catch (e) {
    return NextResponse.json({ message: (e as Error).message }, { status: 422, headers: actionHeaders() });
  }
}
