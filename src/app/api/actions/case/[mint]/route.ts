import { NextResponse } from "next/server";
import { CAUSES } from "@/core/causes";
import { withhold } from "@/core/display";
import { actionCluster, actionHeaders, buildActionBurial, siteOf } from "@/lib/actions";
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
  const devnet = actionCluster() === "devnet";
  const day = new Date(c.diedAt * 1000).toISOString().slice(0, 10);
  const cause = c.verdict.status === "undetermined" ? "Cause undetermined" : `${c.verdict.status === "probable" ? "Most likely" : "Possible"} cause: ${CAUSES[c.verdict.code].short}${["S", "F"].includes(c.verdict.code) ? " (pattern)" : c.verdict.top ? ` (rule score ${(c.verdict.posterior[c.verdict.top] ?? 0).toFixed(2)}, uncalibrated)` : ""}`;
  return NextResponse.json(
    {
      type: "action",
      icon: `${base}${c.ogImage}`,
      title: `Death certificate: ${withhold(c.symbol)}`,
      description: devnet
        ? `Died ${day}. ${cause}. Data provided by Coingecko. This card is the case file. The button below is a DEVNET DEMONSTRATION: it buries practice tokens in a connected devnet wallet, not this token, and nothing here touches mainnet. To close the real ${withhold(c.symbol)} account in your own wallet, open the case file.`
        : `Died ${day}. ${cause}. Data provided by Coingecko. Burning cannot be undone; the rent from the closed account comes back to you.`,
      label: devnet ? "Devnet demo" : "Bury mine",
      links: {
        actions: [
          { type: "transaction", label: devnet ? "Devnet demo: bury practice tokens" : "Bury mine", href: `${base}/api/actions/case/${mint}` },
          { type: "external-link", label: "View case file", href: `${base}/case/${mint}` },
          { type: "external-link", label: "Check my wallet for this token", href: `${base}/wallet` },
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
    // On devnet this is a labelled demonstration of practice tokens (a devnet wallet cannot hold a real case token).
    // On mainnet it buries the signer's account of exactly this mint.
    const demo = actionCluster() === "devnet";
    const { built, pick, cluster } = await buildActionBurial(account, { only: demo ? undefined : mint });
    return NextResponse.json(
      { type: "transaction", transaction: built.transactions[0], message: demo ? `Devnet demonstration: burns and closes ${pick.length} practice account${pick.length === 1 ? "" : "s"} and returns ${(built.lamportsReturned / 1e9).toFixed(6)} SOL of devnet rent to you. It does not touch ${mint.slice(0, 4)}… or anything on mainnet.` : `Burns and closes ${pick.length} account on ${cluster} and returns ${(built.lamportsReturned / 1e9).toFixed(6)} SOL of rent to you. Burning cannot be undone.` },
      { headers: actionHeaders() },
    );
  } catch (e) {
    return NextResponse.json({ message: (e as Error).message }, { status: (e as any).status === 503 ? 503 : 422, headers: actionHeaders() });
  }
}
