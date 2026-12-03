import type { Metadata } from "next";
import Link from "next/link";
import { address } from "@solana/kit";
import { rpcFor, type Cluster } from "@/core/solana";
import { Attribution, Pending, Stat } from "@/ui";
import { dateTime, short, solscan } from "@/lib/format";
import "@/components/flows.css";
import "@/app/case/case.css";

export const revalidate = 60;
export const metadata: Metadata = {
  title: "Burial register",
  description: "Every burial done through Morgue, read straight from the Solana chain, with an explorer link for each one.",
};

interface Burial {
  sig: string;
  t: number | null;
  wallet: string | null;
  accounts: number;
  returned: number | null;
  memo: string | null;
  ok: boolean;
}

async function readRegister(cluster: Cluster, reg: string): Promise<{ burials: Burial[]; error: string | null }> {
  try {
    const rpc = rpcFor(cluster);
    const sigs: any[] = (await rpc.getSignaturesForAddress(address(reg), { limit: 40 }).send()) as any;
    const burials = await Promise.all(
      sigs.map(async (s): Promise<Burial> => {
        const tx: any = await rpc.getTransaction(s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }).send().catch(() => null);
        const keys: any[] = tx?.transaction?.message?.accountKeys ?? [];
        const ixs: any[] = tx?.transaction?.message?.instructions ?? [];
        const closes = ixs.filter((i) => i.parsed?.type === "closeAccount").length;
        const memo = ixs.find((i) => i.program === "spl-memo")?.parsed ?? null;
        const pre = tx?.meta?.preBalances?.[0];
        const post = tx?.meta?.postBalances?.[0];
        return {
          sig: s.signature,
          t: s.blockTime ? Number(s.blockTime) : null,
          wallet: keys[0]?.pubkey ?? null,
          accounts: closes,
          returned: pre != null && post != null ? (Number(post) - Number(pre) + Number(tx.meta.fee)) / 1e9 : null,
          memo: typeof memo === "string" ? memo : null,
          ok: !s.err,
        };
      }),
    );
    return { burials, error: null };
  } catch {
    return { burials: [], error: "The Solana RPC did not answer just now. This page reloads every minute; nothing is lost." };
  }
}

export default async function RegisterPage() {
  const cluster: Cluster = process.env.SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet";
  const reg = process.env.MORGUE_REGISTER_ADDRESS || "";
  const { burials, error } = reg ? await readRegister(cluster, reg) : { burials: [], error: "No register address is configured on this deployment." };
  const ok = burials.filter((b) => b.ok && b.memo?.startsWith("morgue bury v1"));
  const tokens = ok.reduce((a, b) => a + b.accounts, 0);
  const wallets = new Set(ok.map((b) => b.wallet)).size;
  const sol = ok.reduce((a, b) => a + (b.returned ?? 0), 0);
  return (
    <div className="fx-page">
      <header className="fx-head">
        <h1>Burial register</h1>
        <p className="fx-lede">
          Every burial lists Morgue&rsquo;s register address as a read-only key, so this page is read straight from the chain: no database, nothing to take on trust.
        </p>
        <p className="muted small" style={{ marginTop: 12 }}>
          Network: <b>{cluster === "devnet" ? "devnet (test burials, no real value)" : "mainnet"}</b>. Register address{" "}
          {reg ? (
            <a className="mono" href={solscan("account", reg, cluster)} target="_blank" rel="noopener" style={{ textDecoration: "underline" }}>
              {short(reg, 6)}
              <span className="sr"> on Solscan (opens in a new tab)</span>
            </a>
          ) : (
            "not set"
          )}
          . Mainnet burial opens after the security review.
        </p>
      </header>

      <div className="stat-row" style={{ margin: "8px 0 28px" }}>
        <Stat value={tokens} label={tokens === 1 ? "account closed" : "accounts closed"} />
        <Stat value={wallets} label={wallets === 1 ? "wallet" : "wallets"} />
        <Stat value={`${sol.toFixed(5)} SOL`} label="returned to those wallets" />
      </div>

      {error && <Pending what="The register could not be read">{error}</Pending>}
      {!error && burials.length === 0 && (
        <div className="fx-empty">
          <h2>No burials yet</h2>
          <p>Nothing has been closed through Morgue on this network. Open the wallet check, switch to devnet and use the demo wallet to make the first.</p>
          <Link className="btn" href="/wallet">Open the wallet check</Link>
        </div>
      )}

      {burials.length > 0 && (
        <>
          <div className="tablewrap fx-desktop" tabIndex={0}>
            <table className="table fx-reg">
              <caption className="sr">Burials listed under the register address</caption>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Wallet</th>
                  <th scope="col" className="r">Accounts closed</th>
                  <th scope="col" className="r">SOL returned</th>
                  <th scope="col">Memo</th>
                  <th scope="col">Transaction</th>
                </tr>
              </thead>
              <tbody>
                {burials.map((b) => (
                  <tr key={b.sig}>
                    <th scope="row" style={{ fontWeight: 500, color: "var(--ink)", fontSize: "inherit" }}>{dateTime(b.t)}</th>
                    <td className="mono">{short(b.wallet, 5)}</td>
                    <td className="r num">{b.accounts}</td>
                    <td className="r num">{b.returned == null ? "—" : b.returned.toFixed(5)}</td>
                    <td className="small muted">{b.memo ?? "—"}</td>
                    <td>
                      <a className="mono fx-txlink" href={solscan("tx", b.sig, cluster)} target="_blank" rel="noopener">
                        {short(b.sig, 6)}
                        <span className="sr"> on Solscan (opens in a new tab)</span>
                      </a>
                      {!b.ok ? " (failed)" : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="fx-cards fx-mobile">
            {burials.map((b) => (
              <li key={b.sig}>
                <div className="fx-card" style={{ ["--cause" as any]: "var(--c-F)" }}>
                  <span className="fx-card-top">
                    <b>{dateTime(b.t)}</b>
                    <span className="fx-sub">{b.accounts} closed</span>
                  </span>
                  <span className="fx-card-grid">
                    <span>
                      <span className="fx-k">Wallet</span>
                      <span className="mono">{short(b.wallet, 5)}</span>
                    </span>
                    <span>
                      <span className="fx-k">SOL returned</span>
                      {b.returned == null ? "—" : b.returned.toFixed(5)}
                    </span>
                  </span>
                  <a className="mono fx-txlink" href={solscan("tx", b.sig, cluster)} target="_blank" rel="noopener">
                    {short(b.sig, 8)}
                    <span className="sr"> on Solscan (opens in a new tab)</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="note">The latest 40 transactions that list the register address. SOL returned is the fee payer&rsquo;s balance change plus the network fee. {cluster === "devnet" ? "These are devnet burials, made with test tokens." : ""}</p>
      <Attribution>Token labels in the wallet check come from Coingecko.</Attribution>
    </div>
  );
}
