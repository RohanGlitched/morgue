import type { Metadata } from "next";
import Link from "next/link";
import { Graveyard } from "@/components/Graveyard";

export const metadata: Metadata = {
  title: "Your graveyard",
  description: "Paste a Solana wallet to see which of its tokens are dead, how each died, and bury them to get the rent back. No fee.",
};

export default async function GraveyardPage({ params, searchParams }: { params: Promise<{ address?: string[] }>; searchParams: Promise<{ cluster?: string }> }) {
  const { address } = await params;
  const sp = await searchParams;
  const a = address?.[0] ?? null;
  const cluster = sp.cluster === "devnet" ? "devnet" : "mainnet-beta";
  return (
    <>
      <section className="wrap" style={{ padding: "48px var(--gutter) 20px" }}>
        <h1 style={{ fontSize: "var(--s5)" }}>Your graveyard</h1>
        <p className="muted" style={{ marginTop: 12, fontSize: "var(--s1)", maxWidth: "52ch" }}>
          Every dead token in a wallet, how it died, and the SOL of rent its account still holds. Bury a token to burn it and close the account: the rent comes back to you.
        </p>
      </section>
      <section className="wrap">
        <Graveyard initial={a} defaultCluster={cluster} />
      </section>
      <section className="section">
        <div className="wrap cols">
          <div className="c-7">
            <h2>How burial works</h2>
            <ol style={{ marginTop: 12, paddingLeft: 20 }}>
              <li>Nothing is selected for you. Tick each token you want gone; tokens still trading cannot be ticked.</li>
              <li>Morgue builds the transactions on the server from what the chain says now, simulates them, and lists every instruction in plain words.</li>
              <li>Each account gets two instructions: burn the whole balance, then close the account with the rent sent to you. Never an approval or a delegate.</li>
              <li>Your wallet signs. Morgue never sees a key and takes no fee; the network fee is about 0.000005 SOL per batch of 8.</li>
            </ol>
          </div>
          <div className="c-5">
            <h2 style={{ fontSize: "var(--s2)" }}>Where the rent comes from</h2>
            <p style={{ marginTop: 12 }}>
              Every token account locks a rent deposit: 0.00204 SOL for accounts opened before 3 September 2026, and about 0.0015 SOL after the rent cut. Morgue reads each account's
              actual balance and never assumes it.
            </p>
            <Link href="/docs/limits">What Morgue cannot see</Link>
          </div>
        </div>
      </section>
    </>
  );
}
