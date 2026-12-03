import { NextResponse } from "next/server";
import { actionCluster, actionHeaders, buildActionBurial, siteOf } from "@/lib/actions";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new Response(null, { headers: actionHeaders() });
}

/** Action card: "Bury my dead tokens". The transaction burns and closes up to 8 accounts, returns the rent to the signer, takes no fee. */
export async function GET(req: Request) {
  const base = siteOf(req);
  const devnet = actionCluster() === "devnet";
  return NextResponse.json(
    {
      type: "action",
      icon: `${base}/opengraph-image`,
      title: "Bury my dead tokens",
      description: `Burns the balance and closes the empty token accounts that Morgue has a case file for, and returns the account rent to you. Up to 8 accounts per transaction, every instruction is listed in the confirm screen of the site, Morgue takes no fee. Burning cannot be undone.${devnet ? " Runs on Solana devnet while the build is reviewed: nothing here touches mainnet." : ""}`,
      label: "Bury",
      links: {
        actions: [
          { type: "transaction", label: "Bury up to 8 dead tokens", href: `${base}/api/actions/bury` },
          { type: "external-link", label: "Choose which tokens in the graveyard", href: `${base}/graveyard` },
        ],
      },
    },
    { headers: actionHeaders() },
  );
}

export async function POST(req: Request) {
  let account = "";
  try {
    account = String((await req.json()).account || "");
  } catch {
    return NextResponse.json({ message: "The request needs a Solana account." }, { status: 400, headers: actionHeaders() });
  }
  try {
    const { built, pick, cluster } = await buildActionBurial(account);
    return NextResponse.json(
      { type: "transaction", transaction: built.transactions[0], message: `Burns and closes ${pick.length} account${pick.length === 1 ? "" : "s"} on ${cluster} and returns ${(built.lamportsReturned / 1e9).toFixed(6)} SOL of rent to you. Burning cannot be undone.` },
      { headers: actionHeaders() },
    );
  } catch (e) {
    return NextResponse.json({ message: (e as Error).message }, { status: 422, headers: actionHeaders() });
  }
}
