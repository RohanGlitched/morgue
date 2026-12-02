import { withhold } from "@/core/display";
import { NextResponse } from "next/server";
import { CAUSES } from "@/core/causes";
import { num } from "@/core/cg";
import { BASE58, ineligible, scanTokenAccounts, STABLES, WSOL, type Cluster } from "@/core/solana";
import { cgGet } from "@/server/cg";
import { getIndex } from "@/server/data";

export const dynamic = "force-dynamic";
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
  const cluster: Cluster = u.searchParams.get("cluster") === "devnet" ? "devnet" : "mainnet-beta";
  if (!BASE58.test(owner)) return NextResponse.json({ error: "That is not a Solana address." }, { status: 400 });
  let accounts;
  try {
    accounts = await scanTokenAccounts(owner, cluster);
  } catch (e) {
    return NextResponse.json({ error: "The Solana RPC did not answer in time. Try again in a minute." }, { status: 502 });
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
  const vitals = new Map<string, any>();
  let coingecko = "ok";
  if (cluster === "mainnet-beta") {
    const unknown = [...new Set(accounts.map((a) => a.mint).filter((m) => !reg.has(m)))];
    for (let i = 0; i < unknown.length; i += 30) {
      const r = await cgGet(`/onchain/networks/solana/tokens/multi/${unknown.slice(i, i + 30).join(",")}?include_inactive_source=true`);
      if (!r) coingecko = "unavailable";
      for (const t of r?.body?.data ?? []) vitals.set(t.attributes.address, t.attributes);
    }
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
      const res = num(v.total_reserve_in_usd) ?? 0;
      const vol = num(v.volume_usd?.h24) ?? 0;
      const last = v.last_trade_timestamp ? Number(v.last_trade_timestamp) : null;
      status = res < 1000 && vol < 100 && (last == null || now - last > 7 * 86400 || vol === 0) ? "provisional" : "alive";
    }
    const priceUsd = v ? num(v.price_usd) : null;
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
      valueUsd: priceUsd != null ? priceUsd * a.uiAmount : c ? 0 : null,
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
