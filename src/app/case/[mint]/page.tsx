import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CAUSES, CONDITIONS, MECHANISMS, ORIGINS } from "@/core/causes";
import { CollapseChart } from "@/components/CollapseChart";
import { CopyCitation } from "@/components/Copy";
import { CauseBadge, ProbabilityBar, Attribution } from "@/ui";
import { buildCitation, causeSentence, SITE_URL } from "@/lib/citation";
import { causeColor } from "@/lib/cause";
import { withhold } from "@/core/display";
import { getCase, getIndex, getJson } from "@/server/data";
import { SupplyPath, ChainCheckBanner } from "@/components/SupplyPath";
import { age, date, dateTime, duration, int, pct, price, short, solscan, usd } from "@/lib/format";
import "@/components/flows.css";
import "../case.css";

export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  const idx = await getIndex();
  return idx.cases.map((c) => ({ mint: c.mint }));
}

export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const c = await getCase(mint);
  if (!c) return { title: "Case not found" };
  const sym = withhold(c.symbol);
  const title = `Case ${c.caseNo}: $${sym}`;
  const description = `$${sym} died ${dateTime(c.diedAt)}. ${causeSentence(c)}.`;
  return { title, description, alternates: { canonical: `/case/${mint}` }, openGraph: { title, description, type: "article", url: `/case/${mint}` }, twitter: { card: "summary_large_image", title, description } };
}

const DEFAULT_ENDPOINTS = [
  "/onchain/networks/solana/tokens/multi/{mints}",
  "/onchain/networks/solana/tokens/{mint}/info",
  "/onchain/networks/solana/pools/{pool}/ohlcv/day",
  "/onchain/networks/solana/pools/{pool}/ohlcv/minute",
  "/onchain/tokens/{mint}/top_traders (beta)",
  "/onchain/networks/solana/pools/{pool}/liquidity_events",
  "/onchain/networks/solana/tokens/{mint}/holders_chart (beta)",
];

export default async function CasePage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const c = await getCase(mint);
  const rv: any = await getJson<any>("revived.json");
  const hit = rv?.list?.find((x: any) => x.mint === mint);
  if (hit || !c) {
    if (!hit) notFound();
    return (
      <div className="wrap" style={{ paddingTop: 40, paddingBottom: 60 }}>
        <span className="eyebrow">Case {hit.caseNo}</span>
        <h1 style={{ marginTop: 8 }}>${hit.symbol}: recovered</h1>
        <p className="lead" style={{ maxWidth: "60ch" }}>Recovered: left the cohort{hit.revivedAt ? ` on ${date(Date.parse(hit.revivedAt) / 1000)}` : ""}, pool back above $5,000{hit.reserveUsd ? ` (about $${Math.round(hit.reserveUsd).toLocaleString("en-US")})` : ""}. It no longer counts as collapsed and carries no verdict. The case number stays reserved.</p>
        <p><Link className="u" href="/validation#recall">See the recovered tokens</Link> · <Link className="u" href="/cases">Browse the cases</Link></p>
      </div>
    );
  }
  const supply = await getJson<any>(`supply/${mint}.json`);
  const x = c as any;
  const sym = withhold(c.symbol);
  const name = withhold(c.name);
  const v = c.verdict;
  const determined = !c.pending && v.status !== "undetermined" && v.top;
  const p = determined ? v.posterior[v.top!] ?? 0 : null;
  const rules: string = x.rules ?? "1.0";
  const endpoints: string[] = Array.isArray(x.endpoints) && x.endpoints.length ? x.endpoints : DEFAULT_ENDPOINTS;
  const removals = c.removals.events.filter((e) => e.kind === "remove");
  const marks = [
    ...(c.peakAt ? [{ t: c.peakAt, label: "Peak", kind: "peak" as const }] : []),
    { t: c.collapseAt ?? c.diedAt, label: "Collapse", kind: "collapse" as const },
    ...(c.graduatedAt ? [{ t: c.graduatedAt, label: "Graduated", kind: "grad" as const }] : []),
    ...removals.map((e) => ({ t: e.t, label: "Removal", kind: "removal" as const })),
  ];
  const isPattern = determined && (v.top === "S" || v.top === "F");
  const slowDeath = c.t90Min == null || v.top === "F";
  const top = c.wallets.filter((w) => w.realized > 0).slice(0, 5);
  const noBuy = (w: (typeof c.wallets)[number]) => (w as any).noBuyRecorded ?? (w.buyCount === 0 || w.tags.includes("No purchase recorded"));
  const noBuyProfit = c.wallets.filter((w) => w.realized > 0 && noBuy(w)).reduce((a, w) => a + w.realized, 0);
  const posts = Object.entries(v.posterior).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).map(([k, pv]) => ({ code: k as keyof typeof CAUSES, p: pv ?? 0 }));
  const cite = buildCitation(c);
  const issue = `https://github.com/RohanGlitched/morgue/issues/new?title=${encodeURIComponent(`Dispute: case ${c.caseNo}`)}&body=${encodeURIComponent(`Case: ${SITE_URL}/case/${c.mint}\nWhat is wrong:\nEvidence (transaction links welcome):\n`)}`;
  const evTx = [...removals.map((e) => ({ label: `Liquidity removal, ${usd(e.usd)}`, tx: e.tx, t: e.t })), ...(Array.isArray(x.evidence) ? x.evidence.filter((e: any) => e.tx).map((e: any) => ({ label: e.label, tx: e.tx, t: e.t })) : [])];
  const jsonLd = { "@context": "https://schema.org", "@type": "Dataset", name: `Case ${c.caseNo}: $${sym}`, description: causeSentence(c), url: `${SITE_URL}/case/${c.mint}`, creator: { "@type": "Organization", name: "Morgue" }, isBasedOn: "https://www.coingecko.com/en/api" };

  return (
    <div className="fx-page case">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav aria-label="Breadcrumb" className="small faint case-crumb">
        <Link href="/cases">All cases</Link> <span aria-hidden="true">/</span> Case {c.caseNo}
      </nav>

      <header className="case-head">
        <div>
          <p className="case-no">Case {c.caseNo}</p>
          <h1>${sym}</h1>
          <p className="muted case-sub">
            {name !== sym ? `${name.replace(/[.?!]+$/, "")}. ` : ""}
            {ORIGINS[c.origin].name}, pool {c.poolName} on {c.dex === "pumpswap" ? "PumpSwap" : "Meteora DAMM v2"}.
          </p>
        </div>
        <div className="case-actions">
          <a className="btn" href="#cite">Copy citation</a>
          <a className="btn alt" href={`/case/${c.mint}/opengraph-image`} target="_blank" rel="noopener">Share card<span className="sr"> (image, opens in a new tab)</span></a>
          <a className="btn alt" href={solscan("token", c.mint)} target="_blank" rel="noopener">Solscan<span className="sr"> (opens in a new tab)</span></a>
        </div>
      </header>

      <section className="rec" aria-labelledby="cause-h" style={{ ["--cause" as any]: causeColor(determined ? v.top! : "U") }}>
        <div className="rec-main">
          <h2 id="cause-h" className="rec-title">Most likely cause</h2>
          <ChainCheckBanner s={supply} />
          {c.pending ? (
            <>
              <p className="rec-cause">Held for examination</p>
              <p className="muted">Bodies are held 72 hours before a cause is recorded, so the data has time to settle.</p>
            </>
          ) : determined ? (
            <>
              <p className="rec-cause"><CauseBadge code={v.top!} long /></p>
              {isPattern ? <p className="muted"><b>A pattern, not a score:</b> it describes how the fall looked, not a measured cause.</p> : <p className="rec-p"><b>{pct(p, 0)}</b> {v.status === "possible" ? "possible: one of several, not enough to call it probable" : "rule score, uncalibrated: not a measured chance of being right"}</p>}
              <p className="muted">{CAUSES[v.top!].plain}</p>
            </>
          ) : (
            <>
              <p className="rec-cause"><CauseBadge code="U" long /></p>
              <p className="muted"><b>Undetermined:</b> no cause&rsquo;s defining test was met.</p>
              <p className="muted">{v.reason} Morgue shows these cases and counts them, and never forces a guess.</p>
            </>
          )}
          <div className="rec-mech">
            <span className="fx-k">Mechanism</span>
            <b>{MECHANISMS[c.mechanism].name}</b> <span className="muted">{!determined && c.mechanism === "drained" ? "The pool lost its liquidity and the price froze. This does not say who removed it or why." : MECHANISMS[c.mechanism].plain}</span>
          </div>
          {c.conditions.length > 0 && (
            <div className="rec-mech">
              <span className="fx-k">Contributing conditions</span>
              <ul>
                {c.conditions.map((k) => (
                  <li key={k}>{CONDITIONS[k]}</li>
                ))}
              </ul>
            </div>
          )}
          {determined && posts.length > 1 && (
            <details className="fx-details">
              <summary>How the rule score splits across causes</summary>
              <ProbabilityBar rows={posts} />
            </details>
          )}
          <p className="note">Morgue reports mechanisms from onchain data. It does not report intent, and none of this is a finding of wrongdoing.</p>
        </div>

        <dl className="rec-sheet">
          <div>
            <dt>Born</dt>
            <dd>{dateTime(c.bornAt)}</dd>
          </div>
          <div>
            <dt>Peak</dt>
            <dd>{c.peakAt ? dateTime(c.peakAt) : "—"}{c.peakClose ? <small> at {price(c.peakClose)}</small> : null}</dd>
          </div>
          <div>
            <dt>{slowDeath ? "Declared dead (day)" : "Collapse minute"}</dt>
            <dd>{slowDeath ? date(c.collapseAt ?? c.diedAt) : dateTime(c.collapseAt ?? c.diedAt)}{c.t90Min != null ? <small> fell 90% in {duration(c.t90Min)}</small> : <small> no 90% fall within a day</small>}</dd>
          </div>
          <div>
            <dt>Last breath</dt>
            <dd>{date(c.lastBreathAt)}<small> last day with real trading</small></dd>
          </div>
          <div>
            <dt>Last recorded trade</dt>
            <dd>{dateTime(c.lastTradeAt)}<small> may be a bot: dust trades continue after a token is dead</small></dd>
          </div>
          <div>
            <dt>Age at death</dt>
            <dd>{age(c.ageAtDeathHours)}</dd>
          </div>
          <div>
            <dt>Holders at peak, at death</dt>
            <dd>{int(c.holders.peak)}, {int(c.holders.atDeath)}</dd>
          </div>
        </dl>
      </section>

      <section className="case-sec" aria-labelledby="chart-h">
        <h2 id="chart-h">{slowDeath ? "The price line, with the day it was declared dead" : "The price line, with the collapse marked"}</h2>
        <p className="muted case-lead">Time of death basis: {c.diedBasis.toLowerCase()}.</p>
        {c.chart.minute && c.chart.minute.length > 2 ? (
          <>
            <CollapseChart id="cm" series={c.chart.minute} marks={marks} title={slowDeath ? "Around the peak, one-minute closes" : "The collapse window, one-minute closes"} />
            <div style={{ height: 24 }} />
          </>
        ) : null}
        <CollapseChart id="cd" series={c.chart.day} marks={marks} title={`Lifetime, daily closes of pool ${short(c.pool)}`} />
        <Attribution>Coingecko pool candles, retrieved {date(c.retrievedAt)}.</Attribution>
      </section>

      <section className="case-sec" aria-labelledby="profit-h">
        <h2 id="profit-h">Profit taken</h2>
        <p className="muted case-lead">
          The 50 most profitable wallets, as Coingecko ranks them, put in {usd(c.money.in)} and realized {usd(c.money.profit)} of profit; losers lost {usd(c.money.loss)}. Totals are lower bounds.
          {noBuyProfit > 0 && c.money.profit > 0 ? ` Wallets with no purchase recorded by Coingecko took ${usd(noBuyProfit)} (${pct(noBuyProfit / c.money.profit, 0)}).` : ""}
        </p>
        {top.length === 0 ? (
          <div className="fx-empty">
            <h3>No wallet ended in profit</h3>
            <p>Among the top traders Coingecko returned for this token, none realized a gain. That is itself a finding: the money here was lost, not taken.</p>
          </div>
        ) : (
          <div className="tablewrap" tabIndex={0}>
            <table className="table fx-wallets">
              <caption className="sr">Top wallets by realized profit</caption>
              <thead>
                <tr>
                  <th scope="col">Wallet</th>
                  <th scope="col" className="r">Realized profit</th>
                  <th scope="col" className="r">Bought</th>
                  <th scope="col" className="r">Sold</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {top.map((w) => (
                  <tr key={w.address}>
                    <th scope="row">
                      <a className="mono" href={solscan("account", w.address)} target="_blank" rel="noopener">{short(w.address, 5)}<span className="sr"> on Solscan (opens in a new tab)</span></a>
                    </th>
                    <td className="r num" data-l="Realized profit">{usd(w.realized)}</td>
                    <td className="r num" data-l="Bought">{usd(w.buyUsd)} <small className="faint">in {w.buyCount}</small></td>
                    <td className="r num" data-l="Sold">{usd(w.sellUsd)} <small className="faint">in {w.sellCount}</small></td>
                    <td className="fx-notes">
                      {noBuy(w) && <span className="flag">No purchase recorded by Coingecko</span>}
                      {(w as any).roundTrip && <span className="flag plain">Round-trip wallet, left out of the totals</span>}
                      {w.tags.filter((t) => t !== "No purchase recorded").map((t) => <span className="flag plain" key={t}>{t}</span>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {c.wallets.length > top.length && (
          <details className="fx-details">
            <summary>All {c.wallets.length} top traders</summary>
            <div className="tablewrap" tabIndex={0}>
              <table className="table">
                <thead>
                  <tr><th scope="col">Wallet</th><th scope="col" className="r">Realized</th><th scope="col" className="r">Bought</th><th scope="col" className="r">Sold</th></tr>
                </thead>
                <tbody>
                  {c.wallets.map((w) => (
                    <tr key={w.address}>
                      <th scope="row"><a className="mono" href={solscan("account", w.address)} target="_blank" rel="noopener">{short(w.address, 5)}</a></th>
                      <td className="r num">{usd(w.realized)}</td>
                      <td className="r num">{usd(w.buyUsd)}</td>
                      <td className="r num">{usd(w.sellUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
        <p className="note">
          A wallet with &ldquo;no purchase recorded by Coingecko&rdquo; sold tokens it never bought in the data Coingecko holds. It may have received them by transfer, or the purchase may predate or sit outside the record. It says nothing about who owns the wallet.
        </p>
      </section>

      <section className="case-sec" aria-labelledby="ev-h">
        <h2 id="ev-h">Evidence</h2>
        <p className="muted case-lead">Twelve checks, each read from Coingecko data. A filled mark means the condition was met, an empty one that it was not, a dash that the data to test it was missing.</p>
        <ul className="ev">
          {c.indicators.map((i) => (
            <li key={i.id}>
              <span className={`ev-mark ${i.met ? "met" : i.met == null ? "na" : "no"}`} aria-hidden="true">{i.met ? "✓" : i.met == null ? "–" : ""}</span>
              <span className="ev-body">
                <span className="sr">{i.met ? "Met: " : i.met == null ? "Not computable: " : "Not met: "}</span>
                {i.label}
                <small>{i.value}. Source: {i.source}</small>
              </span>
            </li>
          ))}
        </ul>
        {evTx.length > 0 && (
          <>
            <h3 className="case-h3">Transactions</h3>
            <ul className="ev-tx">
              {evTx.slice(0, 40).map((e, n) => (
                <li key={e.tx + n}>
                  <span>{e.label}{e.t ? `, ${dateTime(e.t)}` : ""}</span>
                  <a className="mono" href={solscan("tx", e.tx)} target="_blank" rel="noopener">{short(e.tx, 6)}<span className="sr"> on Solscan (opens in a new tab)</span></a>
                </li>
              ))}
            </ul>
          </>
        )}
        {c.missing.length > 0 && <p className="note">Data not available for this case: {c.missing.join(", ")}.</p>}
        <div className="ev-prov">
          <div>
            <h3 className="case-h3">Rules version</h3>
            <p>v{rules}. <Link href="/method">How the rules work</Link>.</p>
            <p className="faint small">Record hash <span className="mono">sha256:{c.hash.slice(0, 16)}…</span></p>
          </div>
          <div>
            <h3 className="case-h3">Coingecko endpoints used</h3>
            <ul className="mono small">
              {endpoints.map((e) => <li key={e}>{e}</li>)}
            </ul>
          </div>
        </div>
        <Attribution>Retrieved {dateTime(c.retrievedAt)}. On-chain data provided by GeckoTerminal.</Attribution>
      </section>

      <SupplyPath s={supply} symbol={withhold(c.symbol)} />

      <section className="case-sec" id="cite" aria-labelledby="cite-h">
        <h2 id="cite-h">Cite this record</h2>
        <p className="muted case-lead">Pick a format and copy it. The citation names the rules version, the record hash and today&rsquo;s date.</p>
        <CopyCitation citation={cite} />
      </section>

      <section className="case-sec dispute" aria-labelledby="disp-h">
        <h2 id="disp-h">Dispute this record</h2>
        <p className="muted case-lead">
          If you control one of these wallets, or you think a fact here is wrong, tell us. You do not need an account.
        </p>
        <ol className="dispute-steps">
          <li>Open a public issue with the button below. It starts with this case number filled in.</li>
          <li>Say which fact is wrong and, if you can, link the transaction that shows it. To show a wallet is yours, say so; a signed message from the wallet will be asked for before any change.</li>
          <li>We read every dispute. A wrong fact is fixed and noted in the changelog; a record that is right but unwelcome stays, with your dispute attached.</li>
        </ol>
        <a className="btn alt" href={issue} target="_blank" rel="noopener">Dispute this record<span className="sr"> (opens GitHub in a new tab)</span></a>
        <p className="note">These are onchain facts reported by Coingecko&rsquo;s API. They are not findings of wrongdoing.</p>
      </section>

      <section className="case-sec" aria-labelledby="own-h">
        <h2 id="own-h">Holding ${sym}?</h2>
        <p className="muted case-lead">Burn it and close the account to get the rent back. Morgue takes no fee.</p>
        <Link className="btn" href="/wallet">Check your wallet</Link>
      </section>
    </div>
  );
}
