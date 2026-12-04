import type { Metadata } from "next";
import Link from "next/link";
import { readVerifiedRegister, type VerifiedBurial } from "@/core/register";
import type { Cluster } from "@/core/solana";
import { Attribution, Pending, Stat } from "@/ui";
import { dateTime, short, solscan } from "@/lib/format";
import "@/components/flows.css";
import "@/app/case/case.css";

export const revalidate = 60;
export const metadata: Metadata = {
  title: "Burial register",
  description: "Every burial done through Morgue, read straight from the Solana chain, with an explorer link for each one.",
};

type Burial = VerifiedBurial & { ok: true };

async function readRegister(cluster: Cluster, reg: string): Promise<{ burials: Burial[]; totals: { burials: number; accounts: number; wallets: number; sol: number }; rejected: number; unchecked: number; error: string | null }> {
  try {
    const r = await readVerifiedRegister(cluster, reg);
    return { burials: r.burials.map((b) => ({ ...b, ok: true as const })), totals: r.totals, rejected: r.rejected, unchecked: r.unchecked, error: null };
  } catch {
    return { burials: [], totals: { burials: 0, accounts: 0, wallets: 0, sol: 0 }, rejected: 0, unchecked: 0, error: "The Solana RPC did not answer just now. This page reloads every minute; nothing is lost." };
  }
}

export default async function RegisterPage() {
  const cluster: Cluster = process.env.SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet";
  const reg = process.env.MORGUE_REGISTER_ADDRESS || "";
  const { burials, totals, rejected, unchecked, error } = reg ? await readRegister(cluster, reg) : { burials: [], totals: { burials: 0, accounts: 0, wallets: 0, sol: 0 }, rejected: 0, unchecked: 0, error: "No register address is configured on this deployment." };
  const ok = burials;
  const tokens = totals.accounts;
  const wallets = totals.wallets;
  const sol = totals.sol;
  const atLeast = unchecked > 0 ? "at least " : "";
  return (
    <div className="fx-page">
      <header className="fx-head">
        <h1>Burial register</h1>
        <p className="fx-lede">
          Every burial lists Morgue&rsquo;s register address as a read-only key. This page reads those transactions from the chain and checks each one before it is listed: finalized, no error, only burn and close instructions, every rent payment going to the wallet that signed. Anyone can copy the key into a transaction, so a lookalike is dropped, not trusted.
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
          . Burials run on Solana devnet with practice tokens. Your mainnet wallet is only read, never signed.
        </p>
      </header>

      <div className="stat-row" style={{ margin: "8px 0 28px" }}>
        <Stat value={tokens} label={`${atLeast}${tokens === 1 ? "account closed" : "accounts closed"}`} />
        <Stat value={wallets} label={`${atLeast}${wallets === 1 ? "wallet" : "wallets"}`} />
        <Stat value={`${sol.toFixed(5)} SOL`} label={`${atLeast}returned to those wallets`} />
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
      <p className="note">The latest 40 of {totals.burials} verified burials (every one checked on chain once and remembered, so these totals do not fall) among the finalized transactions that list the register address{rejected ? `; ${rejected} lookalike or failed ${rejected === 1 ? "transaction was" : "transactions were"} left out` : ""}{unchecked ? `; ${unchecked} could not be fetched just now and are retried on the next load` : ""}. SOL returned is what the closed accounts held, read from the chain. {cluster === "devnet" ? "These are devnet burials, made with test tokens." : ""}</p>
      <Attribution>Token labels in the wallet check come from Coingecko.</Attribution>
    </div>
  );
}
