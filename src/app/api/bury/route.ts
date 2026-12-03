import { NextResponse } from "next/server";
import { getCompiledTransactionMessageDecoder, getTransactionDecoder } from "@solana/kit";
import { getAddMemoInstruction } from "@solana-program/memo";
import { BASE58, buildBurial, ineligible, scanTokenAccounts, sendSigned, type Cluster } from "@/core/solana";
import { getIndex } from "@/server/data";

export const dynamic = "force-dynamic";

const allowedCluster = (): Cluster => (process.env.SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet");

/** POST {owner, accounts: string[]} -> unsigned, simulated burial transactions for the configured cluster. */
export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send JSON with owner and accounts." }, { status: 400 });
  }
  const cluster = allowedCluster();
  if (body.cluster && body.cluster !== cluster) return NextResponse.json({ error: `Burials run on ${cluster} only for now.` }, { status: 400 });
  const owner = String(body.owner || "");
  const wanted: string[] = Array.isArray(body.accounts) ? body.accounts.map(String) : [];
  if (!BASE58.test(owner)) return NextResponse.json({ error: "That is not a Solana address." }, { status: 400 });
  if (!wanted.length || wanted.length > 64) return NextResponse.json({ error: "Pick between 1 and 64 accounts to bury." }, { status: 400 });
  // re-read the accounts from chain: never trust balances sent by the browser
  const live = await scanTokenAccounts(owner, cluster).catch(() => null);
  if (!live) return NextResponse.json({ error: "The Solana RPC did not answer in time. Try again in a minute." }, { status: 502 });
  const pick = live.filter((a) => wanted.includes(a.pubkey));
  if (pick.length !== wanted.length) return NextResponse.json({ error: "Some selected accounts no longer exist or are not owned by this wallet. Scan again." }, { status: 409 });
  const bad = pick.map((a) => [a.pubkey, ineligible(a, owner)] as const).filter(([, r]) => r);
  if (bad.length) return NextResponse.json({ error: `Not eligible: ${bad.map(([k, r]) => `${k.slice(0, 4)}… ${r}`).join("; ")}` }, { status: 400 });
  const idx = await getIndex();
  const reg = new Map(idx.cases.map((c) => [c.mint, c]));
  const labels: Record<string, string> = body.labels && typeof body.labels === "object" ? body.labels : {};
  for (const a of pick) if (reg.has(a.mint)) labels[a.mint] = reg.get(a.mint)!.symbol;
  try {
    const built = await buildBurial({
      owner,
      cluster,
      accounts: pick,
      labels,
      register: process.env.MORGUE_REGISTER_ADDRESS || null,
      memoCases: pick.map((a) => reg.get(a.mint)?.caseNo ?? "unlisted"),
    });
    return NextResponse.json(built);
  } catch (e) {
    return NextResponse.json({ error: "Could not build the burial transactions: " + String(e).slice(0, 160) }, { status: 500 });
  }
}

/** PUT {signed: base64} -> send a wallet-signed transaction and wait for confirmation. */
export async function PUT(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (typeof body.signed !== "string" || body.signed.length > 3000) return NextResponse.json({ error: "Missing signed transaction." }, { status: 400 });
  // relay only burial transactions built by Morgue: they always carry the memo program and a "morgue bury" memo
  try {
    const tx = getTransactionDecoder().decode(Buffer.from(body.signed, "base64"));
    const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as any;
    const keys = msg.staticAccounts.map(String);
    const memoIdx = keys.indexOf(String(getAddMemoInstruction({ memo: "x" }).programAddress));
    const memo = msg.instructions.find((i: any) => i.programAddressIndex === memoIdx);
    if (memoIdx < 0 || !memo?.data || !Buffer.from(memo.data).toString("utf8").startsWith("morgue bury v1")) throw new Error("not a burial");
  } catch {
    return NextResponse.json({ ok: false, error: "This is not a Morgue burial transaction." }, { status: 400 });
  }
  try {
    return NextResponse.json(await sendSigned(allowedCluster(), body.signed));
  } catch (e) {
    const s = String(e);
    const msg = /insufficient|0x1\b/.test(s) ? "The wallet does not have enough SOL to pay the network fee." : "The network rejected the transaction: " + s.slice(0, 160);
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
