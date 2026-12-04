import type { Metadata } from "next";
import { WalletCheck } from "@/components/WalletCheck";
import { CopyButton } from "@/components/Copy";
import { SITE_URL } from "@/lib/citation";
import "@/components/flows.css";

export const metadata: Metadata = {
  title: "Wallet check",
  description: "Paste or connect a Solana wallet to see which of its tokens are dead, how each died, and the SOL of rent you can get back by closing the accounts. Devnet burial today; mainnet is read only.",
};

export default async function WalletPage({ params, searchParams }: { params: Promise<{ address?: string[] }>; searchParams: Promise<{ cluster?: string }> }) {
  const { address } = await params;
  const sp = await searchParams;
  const a = address?.[0] ?? null;
  const cluster = sp.cluster === "devnet" ? "devnet" : "mainnet-beta";
  return (
    <div className="fx-page">
      <header className="fx-head">
        <h1>Wallet check</h1>
        <p className="fx-lede">
          Every token account in a wallet holds a rent deposit, even when the token is dead: 0.001488 SOL is the minimum on Solana today, and accounts opened before the rent change hold 0.00204 SOL. You get back whatever each account actually holds. See which of yours are dead, how each died, and close the ones you pick to take the SOL back. Nothing is selected for you.
        </p>
      </header>
      <WalletCheck initial={a} defaultCluster={cluster} />
      <section className="fx-band" aria-labelledby="blink-h">
        <h2 id="blink-h">Bury my dead tokens, from a link</h2>
        <p className="muted case-lead">
          The same flow is a Solana Action, so it can be shared as a link or posted as a Blink. It builds one transaction for up to eight of your accounts that Morgue has a case file for, and your wallet signs it. It runs on devnet today.
        </p>
        <div className="fx-actions">
          <a className="btn alt" href={`https://dial.to/?action=${encodeURIComponent(`solana-action:${SITE_URL}/api/actions/bury`)}&cluster=devnet`} target="_blank" rel="noopener">Open the Blink<span className="sr"> (opens dial.to in a new tab)</span></a>
          <CopyButton text={`solana-action:${SITE_URL}/api/actions/bury`} label="Copy the Action URL" />
        </div>
        <p className="muted small" style={{ marginTop: 12 }}>
          Use with any Blink-compatible wallet or client: paste <span className="mono">{`solana-action:${SITE_URL}/api/actions/bury`}</span> into it, or open the plain Action URL{" "}
          <a className="mono" href={`${SITE_URL}/api/actions/bury`} style={{ textDecoration: "underline" }}>{`${SITE_URL}/api/actions/bury`}</a> to read the card as JSON. If dial.to is unavailable, the wallet check above does the same burial with a full decoded confirm screen.
        </p>
      </section>
      <section className="fx-band" aria-labelledby="how-h">
        <h2 id="how-h">How closing works</h2>
        <ol className="dispute-steps">
          <li>Scan a wallet. Morgue reads its token accounts from Solana and matches each token against the register and Coingecko.</li>
          <li>Tick the accounts you want gone. Tokens still trading cannot be ticked, and anything worth $5 or more asks you to allow it first.</li>
          <li>Morgue builds the transactions from what the chain says right now, test-runs them, and lists every instruction in plain words. Each account gets two: burn the balance, then close the account with the rent sent to you. Never an approval or a delegate.</li>
          <li>Your wallet signs. Morgue never holds a key and charges no fee; the network fee is about 0.000005 SOL per batch of eight.</li>
        </ol>
        <p className="note">Burials run on Solana devnet with practice tokens. Your mainnet wallet is only read, never signed.</p>
      </section>
    </div>
  );
}
