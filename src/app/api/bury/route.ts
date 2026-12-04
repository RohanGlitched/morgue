import { NextResponse } from "next/server";
import { BASE58, buildBurial, ineligible, RpcUnavailable, scanTokenAccounts, sendSigned, type Cluster } from "@/core/solana";
import { getIndex } from "@/server/data";
import { LIVE_VOLUME_USD, VALUE_GUARD_USD, vitalsFor } from "@/server/price";
import { checkRelay, limited, receiptFor } from "@/server/relay";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
  if (limited(req, "bury-build", 12)) return NextResponse.json({ error: "Too many requests from this connection. Try again in a minute." }, { status: 429, headers: { "Retry-After": "60" } });
  const live = await scanTokenAccounts(owner, cluster).catch(() => null);
  if (!live) return NextResponse.json({ error: "The Solana RPC did not answer in time. Try again in a minute." }, { status: 503, headers: { "Retry-After": "30" } });
  const pick = live.filter((a) => wanted.includes(a.pubkey));
  if (pick.length !== wanted.length) return NextResponse.json({ error: "Some selected accounts no longer exist or are not owned by this wallet. Scan again." }, { status: 409 });
  const bad = pick.map((a) => [a.pubkey, ineligible(a, owner)] as const).filter(([, r]) => r);
  if (bad.length) return NextResponse.json({ error: `Not eligible: ${bad.map(([k, r]) => `${k.slice(0, 4)}â€¦ ${r}`).join("; ")}` }, { status: 400 });
  const idx = await getIndex();
  const reg = new Map(idx.cases.map((c) => [c.mint, c]));
  if (cluster === "mainnet-beta") {
    // Server-side guards, whatever the browser says. Fail closed when Coingecko cannot be reached.
    const { vitals, ok } = await vitalsFor(pick.map((a) => a.mint));
    if (!ok) return NextResponse.json({ error: "Coingecko did not answer, so Morgue cannot check what these tokens are worth. Nothing was prepared; try again in a minute." }, { status: 503 });
    const allow = new Set<string>(Array.isArray(body.allowValuable) ? body.allowValuable.map(String) : []);
    const refuse: string[] = [];
    for (const a of pick) {
      const v = vitals.get(a.mint);
      const c = reg.get(a.mint);
      const value = (v?.priceUsd ?? 0) * a.uiAmount;
      const label = c?.symbol ?? a.mint.slice(0, 4) + "…";
      if (!c && !(v && (v.reserveUsd ?? 0) < 1000 && (v.volume24h ?? 0) < 100)) refuse.push(`${label}: no Morgue case file and not confirmed dead by Coingecko`);
      else if ((v?.volume24h ?? 0) >= LIVE_VOLUME_USD) refuse.push(`${label}: traded $${Math.round(v!.volume24h!).toLocaleString("en-US")} in the last 24 hours, so it is not dead`);
      else if (value >= VALUE_GUARD_USD && !allow.has(a.pubkey)) refuse.push(`${label}: worth about $${value.toFixed(2)} now (limit $${VALUE_GUARD_USD}); sell it or allow it explicitly`);
    }
    if (refuse.length) return NextResponse.json({ error: "Not buried: " + refuse.join("; ") }, { status: 409 });
  }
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
    return NextResponse.json({ ...built, receipts: built.transactions.map((t) => receiptFor(t)) });
  } catch (e) {
    return NextResponse.json({ error: "Could not build the burial transactions: " + String(e).slice(0, 160) }, { status: 500 });
  }
}

/**
 * PUT {signed, receipt}: send a wallet-signed transaction and wait for confirmation.
 * Relays only a transaction that decodes as a pure burial (burn, close with rent to the signer, memo, compute budget)
 * AND carries the receipt Morgue issued for those exact message bytes. Anything else is refused.
 */
export async function PUT(req: Request) {
  if (limited(req, "bury-relay", 20)) return NextResponse.json({ ok: false, error: "Too many requests from this connection. Try again in a minute." }, { status: 429, headers: { "Retry-After": "60" } });
  const body = await req.json().catch(() => ({}));
  if (typeof body.signed !== "string" || body.signed.length > 3000) return NextResponse.json({ ok: false, error: "Missing signed transaction." }, { status: 400 });
  const check = checkRelay(body.signed, body.receipt);
  if (!check.ok) return NextResponse.json({ ok: false, error: check.error }, { status: 400 });
  try {
    return NextResponse.json(await sendSigned(allowedCluster(), body.signed));
  } catch (e) {
    const s = e instanceof RpcUnavailable ? e.message : String(e);
    const msg = /insufficient|0x1\b/.test(s) ? "The wallet does not have enough SOL to pay the network fee." : "The network rejected the transaction: " + s.slice(0, 160);
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
