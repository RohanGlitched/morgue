import { withhold } from "@/core/display";
import { NextResponse } from "next/server";
import { CAUSES } from "@/core/causes";
import { num } from "@/core/cg";
import { BASE58, ineligible, RpcUnavailable, scanTokenAccounts, STABLES, WSOL, type Cluster } from "@/core/solana";
import { cgGet } from "@/server/cg";
import { vitalsFor } from "@/server/price";
import { limited } from "@/server/relay";
import { getIndex } from "@/server/data";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const CAP = 300;

export interface ScanRow {
  account: string;
  program: "spl" | "token-2022";
  mint: string;
  symbol: string | null;
  name: string | null;
  amount: number;
  amountRaw: string;
  decimals: number;
  lamports: number;
  valueUsd: number | null;
  /** priced: Coingecko has a price. no-market: Coingecko has no price (a dead token, treated as worth $0). unavailable: Coingecko did not answer. */
  valueSource: "priced" | "no-market" | "unavailable" | "devnet";
  reserveUsd: number | null;
  volume24h: number | null;
  status: "dead" | "provisional" | "alive" | "unknown" | "test";
  caseNo: string | null;
  code: string | null;
  causeShort: string | null;
  diedAt: number | null;
  putIn: number | null;
  tookOut: number | null;
  ineligible: string | null;
  withheld: boolean;
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const owner = (u.searchParams.get("address") || "").trim();
  const cl = u.searchParams.get("cluster");
  if (cl && cl !== "devnet" && cl !== "mainnet-beta") return NextResponse.json({ error: "cluster must be mainnet-beta or devnet." }, { status: 400 });
  const cluster: Cluster = cl === "devnet" ? "devnet" : "mainnet-beta";
  if (!BASE58.test(owner)) return NextResponse.json({ error: "That is not a Solana address." }, { status: 400 });
  if (limited(req, "scan", 20)) return NextResponse.json({ error: "Too many scans from this connection. Try again in a minute." }, { status: 429, headers: { "Retry-After": "60" } });
  let accounts;
  try {
    accounts = await scanTokenAccounts(owner, cluster);
  } catch (e) {
    const kind = e instanceof RpcUnavailable ? e.kind : "unavailable";
    const error =
      kind === "rate-limited"
        ? "The free public Solana RPC is rate-limiting requests right now. Morgue already retried on two endpoints. Try again in a minute."
        : kind === "timeout"
          ? "The Solana RPC did not answer within 40 seconds. A wallet with thousands of token accounts can take this long; try again, it is cached once read."
          : "No Solana RPC could be reached. Try again in a minute.";
    return NextResponse.json({ error, kind }, { status: 503, headers: { "Retry-After": "30" } });
  }
  const total = accounts.length;
  const excluded = { nft: 0, wsol: 0, stable: 0 };
  accounts = accounts.filter((a) => {
    if (a.decimals === 0 && a.amountRaw === "1") return excluded.nft++, false;
    if (a.mint === WSOL) return excluded.wsol++, false;
    if (STABLES.has(a.mint)) return excluded.stable++, false;
    return true;
  });
  const capped = accounts.length > CAP;
  accounts = accounts.slice(0, CAP);

  const idx = await getIndex();
  const reg = new Map(idx.cases.map((c) => [c.mint, c]));
  let coingecko = "ok";
  let vitals = new Map<string, import("@/server/price").Vital>();
  if (cluster === "mainnet-beta") {
    // price every mint with a balance, case tokens included, so the $5 value guard sees real values
    const r = await vitalsFor(accounts.filter((a) => BigInt(a.amountRaw) > 0n || !reg.has(a.mint)).map((a) => a.mint));
    vitals = r.vitals;
    if (!r.ok) coingecko = "unavailable";
  }
  const pnl = new Map<string, any>();
  if (cluster === "mainnet-beta") {
    const r = await cgGet(`/onchain/wallets/${owner}/pnl?networks=solana&per_page=100`);
    for (const t of r?.body?.data?.attributes?.token_stats ?? []) pnl.set(t.address, t);
  }
  const now = Date.now() / 1000;
  const rows: ScanRow[] = accounts.map((a) => {
    const c = reg.get(a.mint);
    const v = vitals.get(a.mint);
    const p = pnl.get(a.mint);
    let status: ScanRow["status"] = "unknown";
    if (cluster === "devnet") status = "test";
    else if (c) status = "dead";
    else if (v) {
      const res = v.reserveUsd ?? 0;
      const vol = v.volume24h ?? 0;
      const last = v.lastTrade;
      status = res < 1000 && vol < 100 && (last == null || now - last > 7 * 86400 || vol === 0) ? "provisional" : "alive";
    }
    const priceUsd = v ? v.priceUsd : null;
    return {
      account: a.pubkey,
      program: a.program,
      mint: a.mint,
      symbol: c?.symbol ?? (v?.symbol ?? p?.symbol ? withhold(String(v?.symbol ?? p?.symbol)) : null),
      name: c?.name ?? (v?.name ?? p?.name ? withhold(String(v?.name ?? p?.name)) : null),
      amount: a.uiAmount,
      amountRaw: a.amountRaw,
      decimals: a.decimals,
      lamports: a.lamports,
      // case tokens are dead by definition, but a case token can still carry a price: use it, so the guard sees it
      valueUsd: cluster === "devnet" ? null : priceUsd != null ? priceUsd * a.uiAmount : coingecko === "unavailable" ? null : c ? 0 : null,
      valueSource: cluster === "devnet" ? "devnet" : priceUsd != null ? "priced" : coingecko === "unavailable" ? "unavailable" : "no-market",
      reserveUsd: v?.reserveUsd ?? null,
      volume24h: v?.volume24h ?? null,
      status,
      caseNo: c?.caseNo ?? null,
      code: c?.code ?? null,
      causeShort: c ? (c.pending ? "Held for examination" : CAUSES[c.code].short) : null,
      diedAt: c?.diedAt ?? null,
      putIn: p ? num(p.total_buy_usd) : null,
      tookOut: p ? num(p.total_sell_usd) : null,
      ineligible: ineligible(a, owner),
      withheld: !!a.withheld,
    };
  });
  // the wallet that realized the most from tokens in this graveyard (from the register's case files)
  const deadMints = rows.filter((r) => r.status === "dead").map((r) => r.mint);
  const topBy = new Map<string, { usd: number; tokens: number }>();
  for (const m of deadMints) {
    const c = reg.get(m)!;
    if (c.topWallet && c.topRealized) {
      const cur = topBy.get(c.topWallet) ?? { usd: 0, tokens: 0 };
      cur.usd += c.topRealized;
      cur.tokens += 1;
      topBy.set(c.topWallet, cur);
    }
  }
  const top = [...topBy.entries()].sort((a, b) => b[1].usd - a[1].usd)[0] ?? null;
  return NextResponse.json({
    owner,
    cluster,
    scannedAt: Math.floor(now),
    totalAccounts: total,
    excluded,
    capped,
    cap: CAP,
    coingecko,
    rows,
    topProfiteer: top ? { address: top[0], usd: Math.round(top[1].usd), tokens: top[1].tokens } : null,
    burialsEnabled: cluster === (process.env.SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet"),
  });
}
