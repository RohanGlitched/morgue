import type { Metadata } from "next";
import Link from "next/link";
import { Attribution } from "@/ui";
import { CopyButton } from "@/components/Copy";
import { getIndex, getCase } from "@/server/data";
import { SITE_URL } from "@/lib/citation";
import "@/components/flows.css";
import "@/app/case/case.css";

export const revalidate = 3600;
export const metadata: Metadata = {
  title: "API",
  description: "Read Morgue's case records as JSON: endpoint, fields, examples, errors, rate limits and the attribution Coingecko's terms require.",
};

const FIELDS: [string, string, string][] = [
  ["caseNo, mint, symbol, name", "string", "Case number, the token's mint address (the identifier), ticker and name. Slurs in tickers and names are withheld to their first letter."],
  ["bornAt, diedAt, lastBreathAt, lastTradeAt", "unix seconds", "Pool creation, time of death, the last day with real trading, and the last recorded trade of any size (may be a bot)."],
  ["mechanism", "string", "sudden, rapid, slow or drained. How the price fell, not why."],
  ["verdict", "object", "code, status (probable, possible, undetermined), top cause, the posterior probability of each cause, and a plain reason."],
  ["conditions", "string[]", "Contributing conditions X1 to X8, such as a live mint authority."],
  ["money", "object", "Money in, money out, profit and loss among the 50 most profitable wallets, as Coingecko ranks them. Lower bounds."],
  ["wallets / topWallets", "object[]", "Top wallets with realized profit, buys, sells and tags such as No purchase recorded."],
  ["removals", "object", "Liquidity removals with transaction signatures."],
  ["indicators", "object[]", "The twelve checks behind the verdict, each met, not met or not computable, with its value and source endpoint."],
  ["rules, hash, retrievedAt", "string / number", "Rules version, the record's SHA-256 hash and when Coingecko was read."],
  ["attribution", "string", "Always present. Keep it with the data."],
];

export default async function ApiDocs() {
  const idx = await getIndex();
  const sample = idx.cases[0];
  const full = sample ? await getCase(sample.mint) : null;
  const trimmed = full
    ? (() => {
        const { chart, wallets, indicators, ...rest } = full as any;
        return { ...rest, indicators: (indicators ?? []).slice(0, 2), topWallets: (wallets ?? []).slice(0, 1), attribution: "Data provided by Coingecko (https://www.coingecko.com/en/api)" };
      })()
    : null;
  const json = trimmed ? JSON.stringify(trimmed, null, 2) : "{}";
  const mint = sample?.mint ?? "<mint>";
  const curl = `curl ${SITE_URL}/api/v1/death/${mint}`;
  const js = `const r = await fetch("${SITE_URL}/api/v1/death/${mint}");
if (r.status === 404) console.log("No record for this mint");
const record = await r.json();
console.log(record.verdict.top, record.verdict.posterior);`;
  return (
    <div className="fx-page">
      <header className="fx-head">
        <h1>API</h1>
        <p className="fx-lede">Every case file is available as JSON. No key, no sign-up. This page lists what exists today, with real responses.</p>
      </header>

      <div className="layout-toc">
        <nav className="toc" aria-label="On this page">
          <h2>On this page</h2>
          <a href="#base">Base URL</a>
          <a href="#death">Endpoints</a>
          <a href="#fields">Fields</a>
          <a href="#example">Example</a>
          <a href="#errors">Errors</a>
          <a href="#limits">Rate limits</a>
          <a href="#attribution">Attribution</a>
        </nav>
        <div>
          <section className="rsec" id="base" aria-labelledby="base-h">
            <h2 id="base-h">Base URL</h2>
            <p className="lead">All responses are JSON over HTTPS. Reads only.</p>
            <pre className="code" tabIndex={0}>{SITE_URL}/api/v1</pre>
          </section>

          <section className="rsec" id="death" aria-labelledby="death-h">
            <h2 id="death-h">Endpoints</h2>
            <div className="tablewrap" tabIndex={0}>
              <table className="table">
                <caption className="sr">Public endpoints</caption>
                <thead><tr><th scope="col">Request</th><th scope="col">Returns</th></tr></thead>
                <tbody>
                  <tr><th scope="row" className="mono" style={{ fontWeight: 500 }}>GET /api/v1/death/&#123;mint&#125;</th><td>One case file: cause with probabilities, mechanism, conditions, profit taken, liquidity removals, evidence checks.</td></tr>
                  <tr><th scope="row" className="mono" style={{ fontWeight: 500 }}>GET /api/v1/cases</th><td>The index, paged. Filters: code, origin, status, q (ticker, name, case number or start of a mint). sort=died, -died, money, -money. limit up to 200, cursor from nextCursor.</td></tr>
                  <tr><th scope="row" className="mono" style={{ fontWeight: 500 }}>GET /api/v1/causes</th><td>The causes with plain definitions and population shares with 95% intervals.</td></tr>
                  <tr><th scope="row" className="mono" style={{ fontWeight: 500 }}>GET /api/v1/stats</th><td>Cohort funnel and report statistics.</td></tr>
                  <tr><th scope="row" className="mono" style={{ fontWeight: 500 }}>GET /api/v1/wallet/&#123;address&#125;</th><td>Read-only graveyard of a mainnet wallet: tokens with a case file, each with its cause and the exact rent lamports in its account.</td></tr>
                  <tr><th scope="row" className="mono" style={{ fontWeight: 500 }}>GET /api/v1/health</th><td>Data age, snapshot time, rules version, case counts.</td></tr>
                  <tr><th scope="row" className="mono" style={{ fontWeight: 500 }}>/api/actions/bury</th><td>Solana Action (Blink) that builds an unsigned devnet burial for the signing account. Not part of the data API.</td></tr>
                </tbody>
              </table>
            </div>
            <p className="lead" style={{ marginTop: 18 }}>
              Find mints on the <Link href="/cases">cases index</Link>. A first request:
            </p>
            <pre className="code" tabIndex={0}>{curl}</pre>
            <div style={{ marginTop: 12 }}>
              <CopyButton text={curl} label="Copy the curl command" />
            </div>
          </section>

          <section className="rsec" id="fields" aria-labelledby="fields-h">
            <h2 id="fields-h">Fields</h2>
            <div className="tablewrap" tabIndex={0}>
              <table className="table">
                <caption className="sr">Response fields</caption>
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Type</th>
                    <th scope="col">Meaning</th>
                  </tr>
                </thead>
                <tbody>
                  {FIELDS.map(([a, b, c]) => (
                    <tr key={a}>
                      <th scope="row" className="mono" style={{ fontWeight: 500 }}>{a}</th>
                      <td>{b}</td>
                      <td>{c}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">The price series (chart) is left out of the API response to keep it small; it is on the case page.</p>
          </section>

          <section className="rsec" id="example" aria-labelledby="ex-h">
            <h2 id="ex-h">Example</h2>
            <h3 className="case-h3">In JavaScript</h3>
            <pre className="code" tabIndex={0}>{js}</pre>
            <h3 className="case-h3">A real response{sample ? `, case ${sample.caseNo}` : ""}</h3>
            <p className="muted small">Trimmed to two indicators and one wallet for reading.</p>
            <pre className="code" tabIndex={0} style={{ maxHeight: 460 }}>{json}</pre>
          </section>

          <section className="rsec" id="errors" aria-labelledby="err-h">
            <h2 id="err-h">Errors</h2>
            <div className="tablewrap" tabIndex={0}>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Status</th>
                    <th scope="col">Meaning</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><th scope="row">200</th><td>A record, as above.</td></tr>
                  <tr><th scope="row">400</th><td>The path is not a Solana address.</td></tr>
                  <tr><th scope="row">404</th><td>No record for this mint. It may be alive, below the notability bar, or outside the cohort. A missing record does not mean a token is safe.</td></tr>
                </tbody>
              </table>
            </div>
            <p className="note">Errors are JSON with an <span className="mono">error</span> field in plain words.</p>
          </section>

          <section className="rsec" id="limits" aria-labelledby="lim-h">
            <h2 id="lim-h">Rate limits</h2>
            <p className="prose">
              There is no key and no enforced limit: this is fair use. Responses are cached at the edge, so repeat requests are cheap. Please keep to under 60 requests a minute; if you need a bulk copy of the register, open an issue and we will publish a file instead of making you page through it.
            </p>
          </section>

          <section className="rsec" id="attribution" aria-labelledby="att-h">
            <h2 id="att-h">Attribution</h2>
            <p className="prose">
              Morgue&rsquo;s facts come from the Coingecko API. If you show them, say so near the data: <b>Data provided by Coingecko</b>, linked to coingecko.com/en/api, and for on-chain data <b>On-chain data provided by GeckoTerminal</b>. The response carries an <span className="mono">attribution</span> field with the text. Everything here is an onchain fact reported by Coingecko, not a finding of wrongdoing, and records name wallets by address only.
            </p>
            <Attribution />
          </section>

        </div>
      </div>
    </div>
  );
}
