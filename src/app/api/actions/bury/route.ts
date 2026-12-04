import { NextResponse } from "next/server";
import { BASE58 } from "@/core/solana";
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
      title: devnet ? "Bury practice tokens (devnet demo)" : "Bury my dead tokens",
      description: devnet
        ? "A devnet demonstration: it burns the balance of up to 8 practice token accounts in the connected devnet wallet, closes them, and returns the account rent to you. Nothing here touches mainnet and none of it has value. Your wallet lists every instruction before you sign; Morgue takes no fee. Burning cannot be undone."
        : "Burns the balance and closes the token accounts, up to 8 per transaction, that Morgue has a case file for, and returns the account rent to you. If you hold more than 8, the ones with the most rent come first (change it, or paste one mint, with the options below); pick exactly which ones on the site. Your wallet lists every instruction before you sign; Morgue takes no fee. Burning cannot be undone.",
      label: "Bury",
      links: {
        actions: [
          {
            type: "transaction",
            label: devnet ? "Bury up to 8 practice tokens" : "Bury up to 8 dead tokens",
            href: `${base}/api/actions/bury?order={order}&mint={mint}`,
            parameters: [
              {
                name: "order",
                label: "Which accounts first, if you hold more than 8",
                required: false,
                type: "select",
                options: [
                  { label: "Most rent back first", value: "rent-desc", selected: true },
                  { label: "Least rent back first", value: "rent-asc" },
                ],
              },
              { name: "mint", label: "Only this token (paste its mint), or leave empty", required: false, type: "text" },
            ],
          },
          { type: "external-link", label: "Choose which tokens on the site", href: `${base}/wallet` },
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
    const u = new URL(req.url);
    const order = u.searchParams.get("order") === "rent-asc" ? "rent-asc" : "rent-desc";
    const mint = (u.searchParams.get("mint") || "").trim();
    if (mint && !BASE58.test(mint)) return NextResponse.json({ message: "That is not a token mint address." }, { status: 400, headers: actionHeaders() });
    const { built, pick, cluster, skipped } = await buildActionBurial(account, { only: mint || undefined, order });
    return NextResponse.json(
      { type: "transaction", transaction: built.transactions[0], message: `Burns and closes ${pick.length} ${cluster === "devnet" ? "practice " : ""}account${pick.length === 1 ? "" : "s"} on ${cluster} and returns ${(built.lamportsReturned / 1e9).toFixed(6)} SOL of rent to you.${skipped.length ? ` ${skipped.length} account${skipped.length === 1 ? " was" : "s were"} left out by the safety checks.` : ""} Burning cannot be undone.` },
      { headers: actionHeaders() },
    );
  } catch (e) {
    return NextResponse.json({ message: (e as Error).message }, { status: (e as any).status === 503 ? 503 : 422, headers: actionHeaders() });
  }
}
