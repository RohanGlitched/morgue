import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CAUSES, CONDITIONS, MECHANISMS, ORIGINS } from "@/core/causes";
import { PriceChart } from "@/components/PriceChart";
import { causeVarOf, DataNote, verdictLine } from "@/components/CaseBits";
import { getCase, getIndex } from "@/server/data";
import { age, date, dateTime, duration, int, pct, price, short, solscan, usd } from "@/lib/format";
import "../case.css";
import "@/components/drawers.css";
import "@/components/charts.css";

export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  const idx = await getIndex();
  return idx.cases.slice(0, 200).map((c) => ({ mint: c.mint }));
}

export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const c = await getCase(mint);
  if (!c) return { title: "Case not found" };
  return {
    title: `Case ${c.caseNo}: $${c.symbol}`,
    description: `$${c.symbol} died ${dateTime(c.diedAt)}. ${MECHANISMS[c.mechanism].name}. ${verdictLine(c)}`,
  };
}

export default async function CasePage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const c = await getCase(mint);
  if (!c) notFound();
  const cause = CAUSES[c.verdict.code];
  const retrieved = date(c.retrievedAt);
  const removals = c.removals.events.filter((e) => e.kind === "remove");
  const marks = [
    ...(c.peakAt ? [{ t: c.peakAt, label: "Peak close", kind: "peak" as const }] : []),
    { t: c.diedAt, label: "Time of death", kind: "death" as const },
    ...(c.graduatedAt ? [{ t: c.graduatedAt, label: "Graduated", kind: "grad" as const }] : []),
    ...removals.map((e) => ({ t: e.t, label: "Removal", kind: "remove" as const })),
  ];
  const top3 = c.wallets.filter((w) => w.realized > 0).slice(0, 3);
  return (
    <div className="wrap">
      <nav aria-label="Breadcrumb" className="small" style={{ marginTop: 24 }}>
        <Link href="/drawers">Drawers</Link> <span aria-hidden="true">/</span> Case {c.caseNo}
      </nav>
      <div className="folder">
        <div className="folder-tab">Case {c.caseNo}</div>
        <div className="folder-body">
          <section className="csheet" aria-labelledby="s1">
            <p className="sheet-no">Sheet 1 of 7, summary</p>
            <div className="summary">
              <span className="toetag" style={{ maxWidth: 300 }}>
                <span className="t-k">${c.symbol}</span>
                <span className="t-l">Case</span>
                <span className="t-v">{c.caseNo}</span>
                <span className="t-l">Born</span>
                <span className="t-v">{dateTime(c.bornAt)}</span>
                <span className="t-l">Died</span>
                <span className="t-v">{dateTime(c.diedAt)}</span>
                <span className="t-l">Age at death</span>
                <span className="t-v">{age(c.ageAtDeathHours)}</span>
              </span>
              <div style={{ minWidth: 0 }}>
                <h1 id="s1">{c.name}</h1>
                <p className="muted" style={{ marginTop: 8 }}>
                  {ORIGINS[c.origin].name}. Pool {c.poolName} on {c.dex === "pumpswap" ? "PumpSwap" : "Meteora DAMM v2"}.
                </p>
                <div className="verdict" style={{ ["--cause" as any]: causeVarOf(c.verdict.code) }}>
                  <p className="small muted">Part I (a), immediate cause</p>
                  <p className="v-line">{MECHANISMS[c.mechanism].name}</p>
                  <p className="small muted" style={{ marginTop: 10 }}>
                    Part I (b), due to
                  </p>
                  <p className="v-line">{verdictLine(c)}</p>
                  <p className="small" style={{ marginTop: 8 }}>
                    {c.verdict.status === "undetermined" ? c.verdict.reason : cause.plain}
                  </p>
                  <p className="small muted" style={{ marginTop: 8 }}>
                    Manner of death: not determined. Morgue reports mechanisms, not intent.
                  </p>
                </div>
                <div className="formgrid">
                  <div>
                    <span className="fl">Money in, 50 most profitable wallets</span>
                    <span className="fv">{usd(c.money.in)}</span>
                  </div>
                  <div>
                    <span className="fl">Realized profit taken</span>
                    <span className="fv">{usd(c.money.profit)}</span>
                  </div>
                  <div>
                    <span className="fl">Realized losses</span>
                    <span className="fv">{usd(c.money.loss)}</span>
                  </div>
                  <div>
                    <span className="fl">Time to fall 90%</span>
                    <span className="fv">{c.t90Min != null ? duration(c.t90Min) : "No 90% fall"}</span>
                  </div>
                  <div>
                    <span className="fl">Peak holders</span>
                    <span className="fv">{int(c.holders.peak)}</span>
                  </div>
                  <div>
                    <span className="fl">Holders at death</span>
                    <span className="fv">{int(c.holders.atDeath)}</span>
                  </div>
                  <div>
                    <span className="fl">Last real trading day</span>
                    <span className="fv">{date(c.lastBreathAt)}</span>
                  </div>
                  <div>
                    <span className="fl">Last recorded trade (may be a bot)</span>
                    <span className="fv">{date(c.lastTradeAt)}</span>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
                  <Link className="btn" href={`/certificate/${c.mint}`}>
                    View certificate
                  </Link>
                  <a className="btn ghost" href={solscan("token", c.mint)} target="_blank" rel="noopener">
                    Token on Solscan
                  </a>
                </div>
              </div>
            </div>
          </section>

          <section className="csheet" aria-labelledby="s2">
            <p className="sheet-no">Sheet 2 of 7</p>
            <h2 id="s2">Vital signs</h2>
            <PriceChart series={c.chart.day} marks={marks} title={`Lifetime, daily closes of the primary pool ${short(c.pool)}`} />
            {c.chart.minute && c.chart.minute.length > 2 && (
              <div style={{ marginTop: 28 }}>
                <PriceChart series={c.chart.minute} marks={marks} title="The collapse window, one-minute closes" height={200} />
              </div>
            )}
            <p className="small muted" style={{ marginTop: 12 }}>
              Time of death basis: {c.diedBasis}. Peak close {price(c.peakClose)}.
            </p>
            <DataNote retrieved={retrieved} />
          </section>

          <section className="csheet" aria-labelledby="s3">
            <p className="sheet-no">Sheet 3 of 7</p>
            <h2 id="s3">Findings</h2>
            <p className="muted">Twelve indicators, each checked against Coingecko data. A filled box is met, an empty box is not met, a dashed box could not be computed.</p>
            <ul className="checklist">
              {c.indicators.map((i) => (
                <li key={i.id}>
                  <span className={`checkbox${i.met ? " met" : i.met == null ? " na" : ""}`} aria-label={i.met ? "Met" : i.met == null ? "Not computable" : "Not met"}>
                    {i.met ? "X" : i.met == null ? "?" : ""}
                  </span>
                  <span>
                    {i.label}
                    <br />
                    <span className="src">Source: {i.source}</span>
                  </span>
                  <span className="val">{i.value}</span>
                </li>
              ))}
            </ul>
            <h3 style={{ marginTop: 24 }}>Probabilities by cause</h3>
            <div className="hbars" style={{ marginTop: 12 }}>
              {Object.entries(c.verdict.posterior)
                .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                .map(([k, v]) => (
                  <div key={k} style={{ display: "contents" }}>
                    <span className="lab">
                      <b>{k}</b>
                      {CAUSES[k as keyof typeof CAUSES].short}
                    </span>
                    <span className="track">
                      <span className="bar" style={{ width: `${(v ?? 0) * 100}%`, background: causeVarOf(k) }} />
                    </span>
                    <span className="val">{(v ?? 0).toFixed(2)}</span>
                  </div>
                ))}
            </div>
            {c.conditions.length > 0 && (
              <>
                <h3 style={{ marginTop: 24 }}>Part II, other significant conditions</h3>
                <ul>
                  {c.conditions.map((x) => (
                    <li key={x}>
                      {x}: {CONDITIONS[x]}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {c.missing.length > 0 && <p className="small muted">Data not available for this case: {c.missing.join(", ")}.</p>}
          </section>

          <section className="csheet" aria-labelledby="s4">
            <p className="sheet-no">Sheet 4 of 7</p>
            <h2 id="s4">Who profited</h2>
            <p>
              The 50 most profitable wallets put in {usd(c.money.in)}. Wallets that ended in profit took {usd(c.money.profit)}; wallets that ended in loss lost {usd(c.money.loss)}. Totals are
              lower bounds.
            </p>
            {top3.length === 0 && <p className="muted">No wallet among the top traders ended in profit.</p>}
            {top3.map((w, i) => (
              <div className="wallet-row" key={w.address}>
                <div className="typed">#{i + 1}</div>
                <div>
                  <span className="fl small muted">Wallet</span>
                  <br />
                  <a className="typed" href={solscan("account", w.address)} target="_blank" rel="noopener">
                    {short(w.address, 5)}
                  </a>
                </div>
                <div>
                  <span className="small muted">Realized</span>
                  <br />
                  <span className="typed">{usd(w.realized)}</span>
                </div>
                <div>
                  <span className="small muted">Bought</span>
                  <br />
                  <span className="typed">
                    {usd(w.buyUsd)} in {w.buyCount}
                  </span>
                </div>
                <div>
                  <span className="small muted">Sold</span>
                  <br />
                  <span className="typed">
                    {usd(w.sellUsd)} in {w.sellCount}
                  </span>
                </div>
                {w.tags.length > 0 && (
                  <div className="tags">
                    {w.tags.map((t) => (
                      <span className="tagpill" key={t}>
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <details style={{ marginTop: 18 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, minHeight: 44, display: "flex", alignItems: "center" }}>All {c.wallets.length} top traders</summary>
              <div className="scroll-x">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Wallet</th>
                      <th className="r">Realized</th>
                      <th className="r">Bought</th>
                      <th className="r">Buys</th>
                      <th className="r">Sold</th>
                      <th className="r">Sells</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.wallets.map((w) => (
                      <tr key={w.address}>
                        <td>
                          <a href={solscan("account", w.address)} target="_blank" rel="noopener" className="typed">
                            {short(w.address)}
                          </a>
                        </td>
                        <td className="r">{usd(w.realized)}</td>
                        <td className="r">{usd(w.buyUsd)}</td>
                        <td className="r">{w.buyCount}</td>
                        <td className="r">{usd(w.sellUsd)}</td>
                        <td className="r">{w.sellCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <DataNote retrieved={retrieved} />
          </section>

          <section className="csheet" aria-labelledby="s5">
            <p className="sheet-no">Sheet 5 of 7</p>
            <h2 id="s5">Liquidity record</h2>
            {c.missing.some((m) => m.startsWith("liquidity events")) ? (
              <p className="muted">Coingecko does not track liquidity events for this pool.</p>
            ) : c.removals.events.length === 0 ? (
              <p>
                No liquidity was added or removed after the pool opened. {c.origin === "pumpfun" ? "pump.fun locks the migration liquidity, so nobody could pull it; the token was sold into." : ""}
              </p>
            ) : (
              <>
                <p>
                  {c.removals.count} removals totalling {usd(c.removals.usd)}.{" "}
                  {c.removals.share != null ? `The 48 hours ending at the largest removal took ${pct(c.removals.share)} of what was left in the pool.` : "A removal share could not be computed because trading continued afterwards."}{" "}
                  {c.removals.role ? `The largest removal came from ${c.removals.role === "developer" ? "the developer address" : c.removals.role === "first-provider" ? "the pool's first liquidity provider" : "another wallet"}.` : ""}
                </p>
                <div className="scroll-x">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Kind</th>
                        <th>Wallet</th>
                        <th className="r">Value</th>
                        <th>Transaction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.removals.events.slice(0, 30).map((e) => (
                        <tr key={e.tx + e.kind}>
                          <td>{dateTime(e.t)}</td>
                          <td>{e.kind === "add" ? "Added" : "Removed"}</td>
                          <td className="typed">
                            {short(e.from)}
                            {e.from === c.developer.address ? " (developer address)" : ""}
                          </td>
                          <td className="r">{usd(e.usd)}</td>
                          <td>
                            <a href={solscan("tx", e.tx)} target="_blank" rel="noopener" className="typed">
                              {short(e.tx, 6)}
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <DataNote retrieved={retrieved} />
          </section>

          <section className="csheet" aria-labelledby="s6">
            <p className="sheet-no">Sheet 6 of 7</p>
            <h2 id="s6">Certificate and burial</h2>
            <p>
              The certificate records the findings above under rules v1.0. Its hash covers the mint, mechanism, cause probabilities, conditions, times and evidence transactions.
            </p>
            <p className="hashline">sha256:{c.hash}</p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
              <Link className="btn" href={`/certificate/${c.mint}`}>
                View certificate
              </Link>
              <Link className="btn ghost" href="/graveyard">
                Bury your copy
              </Link>
            </div>
            <p className="small muted" style={{ marginTop: 10 }}>
              Holding ${c.symbol}? Open your graveyard to burn it and close the account; the rent comes back to you and Morgue takes no fee.
            </p>
          </section>

          <section className="csheet" aria-labelledby="s7">
            <p className="sheet-no">Sheet 7 of 7</p>
            <h2 id="s7">Provenance and corrections</h2>
            <ul className="small">
              <li>Token vitals and launchpad record: Coingecko tokens/multi and token info.</li>
              <li>Candles: pool OHLCV, day and minute, primary pool {short(c.pool)}.</li>
              <li>Profit: top traders (beta), up to 50 wallets.</li>
              <li>Liquidity: pool liquidity events and pool composition.</li>
              <li>Holders: holders chart (beta), weekly points.</li>
              <li>Retrieved {dateTime(c.retrievedAt)}. Rules v1.0.</li>
            </ul>
            <p className="notice">
              These are onchain facts reported by Coingecko's API. They are not findings of wrongdoing. If you control one of these addresses and think the record is wrong,{" "}
              <Link href="/docs/corrections">file a correction</Link>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
