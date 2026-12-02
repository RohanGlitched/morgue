import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Pricing", description: "The public record is free. Wallets, tax tools and launchpads pay for death records through an API." };

const TIERS = [
  { name: "Public record", price: "Free", who: "Anyone", items: ["The report, drawers, case files and certificates", "Your graveyard and burials, no fee", "Embeds with attribution", "API: 100 lookups a day"] },
  { name: "Pathologist", price: "$49 a month", who: "Newsletters, researchers, small tools", items: ["25,000 lookups a month", "Bulk: 100 mints per call", "Evidence JSON per case", "CSV export"] },
  { name: "Registrar", price: "$399 a month", who: "Launchpads and analytics teams", items: ["300,000 lookups a month", "Daily feed of new deaths, pushed to you", "Your own cohort: your launchpad against its peers", "A quarterly private cut"] },
  { name: "Records licence", price: "From $1,500 a month", who: "Wallets and tax tools", items: ["Death date and evidence packet per token", "Signed evidence packets", "Integration support and an SLA"] },
];

export default function Pricing() {
  return (
    <>
      <section className="wrap" style={{ padding: "48px var(--gutter) 24px" }}>
        <h1 style={{ fontSize: "var(--s5)" }}>Pricing</h1>
        <p className="muted" style={{ marginTop: 12, fontSize: "var(--s1)", maxWidth: "56ch" }}>
          The public record stays free. Teams that need death records inside their own product pay for volume, feeds and evidence. Early access, invoiced by hand.
        </p>
      </section>
      <section className="wrap" style={{ paddingBottom: 48 }}>
        <div className="cols">
          {TIERS.map((t) => (
            <article key={t.name} className="sheet c-6" style={{ display: "grid", alignContent: "start", gap: 8 }}>
              <h2 style={{ fontSize: "var(--s2)" }}>{t.name}</h2>
              <p className="typed" style={{ fontSize: "var(--s1)", margin: 0 }}>
                {t.price}
              </p>
              <p className="small muted" style={{ margin: 0 }}>
                For {t.who.toLowerCase()}
              </p>
              <ul style={{ paddingLeft: 20, margin: "6px 0 0" }}>
                {t.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
      <section className="section">
        <div className="wrap cols">
          <div className="c-7">
            <h2>Who pays, and why</h2>
            <ul style={{ marginTop: 12, paddingLeft: 20 }}>
              <li><b>Wallets</b> label dead holdings with a cause and a date and offer one-tap burial: fewer "where did my money go" tickets.</li>
              <li><b>Tax tools</b> need a defensible date of death and transaction evidence per token for worthless-asset treatment. Evidence, not tax advice.</li>
              <li><b>Launchpads</b> use their cohort's cause mix as a quality measure against peers, and spot repeat developer addresses.</li>
              <li><b>Media and research</b> cite figures with intervals, embed charts and buy custom cuts.</li>
              <li><b>Risk tools</b> back-test their pre-death checks on a labelled, validated set of dead tokens.</li>
            </ul>
          </div>
          <div className="c-5">
            <h2 style={{ fontSize: "var(--s2)" }}>Questions</h2>
            <h3 style={{ marginTop: 16 }}>Is this legal advice or an accusation?</h3>
            <p>No. Morgue reports mechanisms from onchain data, never intent, and lists a correction route on every case.</p>
            <h3>Where does the data come from?</h3>
            <p>
              Coingecko's onchain API and the Solana chain. See the <Link href="/docs/sources">evidence sources</Link>.{" "}
              <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
                Data provided by Coingecko
              </a>
              .
            </p>
            <h3>Does burial cost anything?</h3>
            <p>Only the network fee. Morgue takes no fee.</p>
          </div>
        </div>
      </section>
    </>
  );
}
