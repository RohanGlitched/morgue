import type { Metadata } from "next";
import Link from "next/link";
import { address } from "@solana/kit";
import { rpcFor, type Cluster } from "@/core/solana";
import { dateTime, short, solscan } from "@/lib/format";

export const revalidate = 60;
export const metadata: Metadata = { title: "Burial register", description: "Every burial done through Morgue, read straight from the Solana chain." };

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
    const sigs: any[] = (await rpc.getSignaturesForAddress(address(reg), { limit: 25 }).send()) as any;
    const burials: Burial[] = [];
    for (const s of sigs) {
      const tx: any = await rpc.getTransaction(s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }).send();
      const keys: any[] = tx?.transaction?.message?.accountKeys ?? [];
      const ixs: any[] = tx?.transaction?.message?.instructions ?? [];
      const closes = ixs.filter((i) => i.parsed?.type === "closeAccount").length;
      const memo = ixs.find((i) => i.program === "spl-memo")?.parsed ?? null;
      const pre = tx?.meta?.preBalances?.[0],
        post = tx?.meta?.postBalances?.[0];
      burials.push({
        sig: s.signature,
        t: s.blockTime ? Number(s.blockTime) : null,
        wallet: keys[0]?.pubkey ?? null,
        accounts: closes,
        returned: pre != null && post != null ? (Number(post) - Number(pre) + Number(tx.meta.fee)) / 1e9 : null,
        memo: typeof memo === "string" ? memo : null,
        ok: !s.err,
      });
    }
    return { burials, error: null };
  } catch (e) {
    return { burials: [], error: "The Solana RPC did not answer. The register will reload in a minute." };
  }
}

export default async function RegisterPage() {
  const cluster: Cluster = process.env.SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet";
  const reg = process.env.MORGUE_REGISTER_ADDRESS || "";
  const { burials, error } = reg ? await readRegister(cluster, reg) : { burials: [], error: "No register address is configured." };
  const ok = burials.filter((b) => b.ok && b.memo?.startsWith("morgue bury v1"));
  const tokens = ok.reduce((a, b) => a + b.accounts, 0);
  const wallets = new Set(ok.map((b) => b.wallet)).size;
  const sol = ok.reduce((a, b) => a + (b.returned ?? 0), 0);
  return (
    <>
      <section className="wrap" style={{ padding: "48px var(--gutter) 24px" }}>
        <h1 style={{ fontSize: "var(--s5)" }}>Burial register</h1>
        <p className="muted" style={{ marginTop: 12, fontSize: "var(--s1)", maxWidth: "54ch" }}>
          Every burial lists Morgue's register address as a read-only key, so this page is read straight from the chain: no database, nothing to take on trust.
        </p>
        <p className="small">
          Network: <b>{cluster === "devnet" ? "devnet (test burials)" : "mainnet"}</b>. Register address{" "}
          {reg ? (
            <a className="typed" href={solscan("account", reg, cluster)} target="_blank" rel="noopener">
              {short(reg, 6)}
            </a>
          ) : (
            "not set"
          )}
          .
        </p>
      </section>
      <section className="wrap" style={{ paddingBottom: 64 }}>
        <div className="sheet" style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: "var(--s2)" }}>
            {tokens} {tokens === 1 ? "token" : "tokens"} buried by {wallets} {wallets === 1 ? "wallet" : "wallets"}, {sol.toFixed(5)} SOL returned
          </h2>
          <p className="small muted" style={{ margin: "8px 0 0" }}>
            The latest 25 transactions that list the register address. SOL returned is the fee payer's balance change plus the network fee.
          </p>
        </div>
        {error && <p className="sheet">{error}</p>}
        {!error && burials.length === 0 && (
          <p className="sheet">
            No burials yet. <Link href="/graveyard?cluster=devnet">Open a graveyard on devnet</Link> to make the first.
          </p>
        )}
        {burials.length > 0 && (
          <div className="scroll-x">
            <table className="table sheet" style={{ padding: 0 }}>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Wallet</th>
                  <th className="r">Accounts closed</th>
                  <th className="r">SOL returned</th>
                  <th>Memo</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {burials.map((b) => (
                  <tr key={b.sig}>
                    <td>{dateTime(b.t)}</td>
                    <td className="typed">{short(b.wallet)}</td>
                    <td className="r">{b.accounts}</td>
                    <td className="r">{b.returned == null ? "—" : b.returned.toFixed(5)}</td>
                    <td className="small">{b.memo ?? "—"}</td>
                    <td>
                      <a className="typed" href={solscan("tx", b.sig, cluster)} target="_blank" rel="noopener">
                        {short(b.sig, 6)}
                      </a>
                      {!b.ok ? " (failed)" : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
