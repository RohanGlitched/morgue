import Link from "next/link";
import { CAUSES, ORIGINS, RULES_VERSION, type VerdictCode } from "@/core/causes";
import { CODES } from "@/core/report";
import { CsmfBars, HourColumns, Legend, Lexis, SolLine, StackRow, WeeklyColumns } from "@/components/Charts";
import { DrawerWall } from "@/components/DrawerWall";
import { WalletForm } from "@/components/WalletForm";
import { getIndex, getReport } from "@/server/data";
import { date, dateTime, int, pct, usd } from "@/lib/format";
import "./home.css";

export const revalidate = 3600;

const ORDER: VerdictCode[] = CODES;
const p1 = (x: number) => `${(x * 100).toFixed(1)}%`;
const iv = (i: { value: number; lo: number; hi: number }) => `${p1(i.value)} (95% interval ${p1(i.lo)} to ${p1(i.hi)})`;

function Attribution() {
  return (
    <p className="attribution" style={{ marginTop: 12 }}>
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
        Data provided by Coingecko
      </a>
      . <a href="https://www.geckoterminal.com" target="_blank" rel="noopener">On-chain data provided by GeckoTerminal</a>.
    </p>
  );
}

function Finding({ n, title, sentence, how, children }: { n: number; title: string; sentence: React.ReactNode; how: React.ReactNode; children: React.ReactNode }) {
  return (
    <article className="finding" id={`finding-${n}`}>
      <div className="finding-text">
        <p className="finding-no">Finding {n}</p>
        <h3>{title}</h3>
        <p className="finding-sentence">{sentence}</p>
        <details className="how">
          <summary>How this was measured</summary>
          <div>{how}</div>
        </details>
      </div>
      <figure className="figure finding-fig">
        {children}
        <figcaption>
          Figure {n}. {title}. <Link href={`#finding-${n}`}>Cite this figure</Link>
        </figcaption>
      </figure>
    </article>
  );
}

export default async function Home() {
  const [idx, r] = await Promise.all([getIndex(), getReport()]);
  const cases = idx.cases;
  const wall = [...cases].sort((a, b) => b.moneyIn - a.moneyIn).slice(0, 36);
  const analysed = r?.n.analysed ?? 0;
  const lexFrom = Date.parse("2026-05-16T00:00:00Z") / 1000;
  const lexTo = idx.snapshotAt ?? Math.floor(Date.now() / 1000);
  const topCause = r ? (ORDER.filter((k) => k !== "U").sort((a, b) => r.csmf[b].value - r.csmf[a].value)[0] as VerdictCode) : null;
  const pf = r?.byOrigin.find((o) => o.origin === "pumpfun");
  const others = r?.byOrigin.filter((o) => o.origin !== "pumpfun") ?? [];
  const hourN = (r?.hours ?? []).reduce((a, b) => a + b, 0);
  const wOthers = others.reduce((a, o) => a + o.n * (o.csmf.W1.value + o.csmf.W2.value), 0) / Math.max(1, others.reduce((a, o) => a + o.n, 0));
  const funnel = r?.funnel ?? {};
  const notAdmitted = Object.entries((funnel.notAdmitted ?? {}) as Record<string, number>).filter(([, v]) => v > 0);

  return (
    <>
      <section className="wrap title-block">
        <div className="title-main">
          <h1>Causes of Death on Solana</h1>
          <p className="title-sub">
            {r ? (
              <>
                Q4 2026, preliminary: <span className="num">{int(analysed)}</span> notable dead tokens examined so far, each with a recorded mechanism, a probable cause or an honest
                "undetermined", and the wallets that realized the profit.
              </>
            ) : (
              <>The first examinations are being written up. The register below fills as cases are closed.</>
            )}
          </p>
        </div>
        <dl className="title-form" aria-label="Report details">
          <div>
            <dt>Report</dt>
            <dd className="typed">{r ? `v${r.version}` : "not yet issued"}</dd>
          </div>
          <div>
            <dt>Cohort</dt>
            <dd className="typed">Born 16 May to 15 Nov 2026 on PumpSwap and Meteora DAMM v2</dd>
          </div>
          <div>
            <dt>Sample so far</dt>
            <dd className="typed">{r ? `${r.cohort.sampledDays} creation days, one every 7 days` : "—"}</dd>
          </div>
          <div>
            <dt>Snapshot</dt>
            <dd className="typed">{dateTime(idx.snapshotAt)}</dd>
          </div>
          <div>
            <dt>Rules</dt>
            <dd className="typed">v{RULES_VERSION}, published in the manual</dd>
          </div>
        </dl>
      </section>

      <section className="wrap wall-block" aria-labelledby="wall-h">
        <div className="wall-head">
          <h2 id="wall-h">The drawers</h2>
          <p className="muted">
            The {wall.length} deaths with the most money put in. Open a drawer to read the case. <Link href="/drawers">Open all {int(cases.length)} drawers</Link>
          </p>
        </div>
        {wall.length ? <DrawerWall items={wall} /> : <p className="sheet">No cases are on record yet. Run the worker to examine the first cohort.</p>}
        <div className="wallet-strip sheet">
          <div>
            <h2 style={{ fontSize: "var(--s2)" }}>Your own graveyard</h2>
            <p className="muted" style={{ margin: "6px 0 0" }}>
              Paste a wallet to see which of its tokens are dead, how each died, and how much SOL of rent is locked in their accounts. Bury them to get it back. Morgue takes no
              fee.
            </p>
          </div>
          <WalletForm id="home-wallet" />
        </div>
      </section>

      {r && (
        <section className="section" aria-labelledby="findings-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="findings-h">Findings</h2>
              <p>
                Preliminary: computed from {int(analysed)} deaths in a partial cohort (one creation day in seven). Intervals are 95% bootstrap intervals over tokens. Every figure is
                regenerated from the dataset by one script, and the full cohort replaces these numbers before report v1.0.
              </p>
            </div>

            <Finding
              n={1}
              title="What notable Solana tokens died of"
              sentence={
                topCause ? (
                  <>
                    The leading underlying cause is {CAUSES[topCause].short.toLowerCase()}, at {iv(r.csmf[topCause])}. {p1(r.csmf.U.value)} of deaths remain undetermined, and we
                    show them rather than force a call.
                  </>
                ) : null
              }
              how={
                <p>
                  Each death gets a probability for every cause from twelve published indicators (rules v{r.rules}). A cause fraction is the sum of those probabilities over all
                  deaths, with undetermined cases counted as U. This follows the WHO verbal-autopsy practice of reporting population fractions, which are more reliable than any
                  single call. Held cases (died less than 72 hours before the snapshot) are left out: {r.n.pending}.
                </p>
              }
            >
              <div className="fig">
                <p className="fig-title">Share of deaths by underlying cause, n = {analysed}</p>
                <CsmfBars csmf={r.csmf} order={ORDER} />
                <Attribution />
              </div>
            </Finding>

            <Finding
              n={2}
              title="How the cause depends on where a token was born"
              sentence={
                pf ? (
                  <>
                    Among pump.fun graduates (n = {pf.n}), withdrawn liquidity accounts for {p1(pf.csmf.W1.value + pf.csmf.W2.value)} of deaths; in the other origins combined it
                    is {p1(wOthers)}.
                    {pf.csmf.W1.value + pf.csmf.W2.value < 0.05 && wOthers > pf.csmf.W1.value + pf.csmf.W2.value
                      ? " That fits how graduation works: the liquidity deposited at migration is locked, so these tokens die by being sold into, not drained."
                      : ""}
                  </>
                ) : (
                  "No pump.fun graduates in the sample yet."
                )
              }
              how={
                <p>
                  Origin comes from Coingecko's token info: a token whose launchpad record says it completed and migrated into this PumpSwap pool is a pump.fun graduate; other
                  PumpSwap pools are manual; Meteora DAMM v2 pools are split by whether a launchpad record exists. Small groups have wide intervals; hover a segment to see its
                  interval.
                </p>
              }
            >
              <div className="fig">
                <p className="fig-title">Cause mix by origin</p>
                <Legend codes={ORDER} />
                {r.byOrigin.map((o) => (
                  <StackRow key={o.origin} label={ORIGINS[o.origin].name} n={o.n} csmf={o.csmf} order={ORDER} />
                ))}
                <Attribution />
              </div>
            </Finding>

            <Finding
              n={3}
              title="Who took the money out"
              sentence={
                <>
                  For every $100 the 50 most profitable wallets put into these tokens, ${r.profits.backPer100.value.toFixed(0)} came back out (interval ${r.profits.backPer100.lo.toFixed(0)}{" "}
                  to ${r.profits.backPer100.hi.toFixed(0)}). {p1(r.profits.roundTripIn / Math.max(1, r.profits.moneyIn))} of that money in came from round-trip wallets, which
                  bought and sold nearly equal amounts 20 or more times; leave them out and ${r.profits.backPer100NoRoundTrip.value.toFixed(0)} came back per $100 (interval $
                  {r.profits.backPer100NoRoundTrip.lo.toFixed(0)} to ${r.profits.backPer100NoRoundTrip.hi.toFixed(0)}). Wallets with no purchase recorded took{" "}
                  {p1(r.profits.zeroBuyShare.value)} of all realized profit.
                </>
              }
              how={
                <p>
                  From Coingecko's top traders for each token (up to 50 wallets, realized profit and loss, buy and sell totals). Coingecko ranks this list by realized profit, so it
                  shows the winning side of each token: it is not what a typical buyer got back, and losers outside the list are not counted. "No purchase recorded" means Coingecko shows sells but no buys for the wallet; it may have received tokens by transfer or bought on the bonding curve
                  before graduation. It is not a finding of wrongdoing. A round-trip wallet has 20 or more buys and 20 or more sells whose totals are within 3% of each other: volume,
                  not investment. In {r.profits.roundTripCases} deaths such wallets supplied over half of the money in; rules v1.1 will take them out of the notability test.
                </p>
              }
            >
              <div className="stat-grid">
                <div>
                  <p className="k">Put in by the 50 most profitable wallets</p>
                  <p className="v">{usd(r.profits.moneyIn, { compact: true })}</p>
                  <p className="n">across {analysed} deaths</p>
                </div>
                <div>
                  <p className="k">Realized profit taken</p>
                  <p className="v">{usd(r.profits.profit, { compact: true })}</p>
                  <p className="n">losses {usd(r.profits.loss, { compact: true })}</p>
                </div>
                <div>
                  <p className="k">Median take of the top wallet</p>
                  <p className="v">{usd(r.profits.medianTopTake)}</p>
                  <p className="n">{pct(r.profits.medianTopShare)} of the profit in a typical death</p>
                </div>
              </div>
              <div className="fig" style={{ borderTop: 0 }}>
                <p className="fig-title">Share of realized profit taken by</p>
                <div className="hbars">
                  {(
                    [
                      ["Wallets with no recorded purchase", r.profits.zeroBuyShare],
                      ["Wallets that bought under a tenth of the peak", r.profits.earlyShare],
                      ["The developer address listed by Coingecko", r.profits.developerShare],
                    ] as const
                  ).map(([l, v]) => (
                    <div key={l} style={{ display: "contents" }}>
                      <span className="lab">{l}</span>
                      <span className="track" title={`${l}: ${iv(v)}`}>
                        <span className="bar" style={{ width: `${v.value * 100}%`, background: "var(--ink-2)" }} />
                        <span className="ci" style={{ left: `${v.lo * 100}%`, width: `${(v.hi - v.lo) * 100}%` }} />
                      </span>
                      <span className="val">
                        {p1(v.value)} <small>({p1(v.lo)}–{p1(v.hi)})</small>
                      </span>
                    </div>
                  ))}
                </div>
                <Attribution />
              </div>
            </Finding>

            <Finding
              n={4}
              title="How fast they die"
              sentence={
                r.speed.minutesAfterGraduation.n ? (
                  <>
                    Of {r.speed.minutesAfterGraduation.n} pump.fun graduates that fell 90% within a day, the median fall came {r.speed.minutesAfterGraduation.median?.toFixed(0)}{" "}
                    minutes after graduating; {r.speed.minutesAfterGraduation.within10} fell within 10 minutes and {r.speed.minutesAfterGraduation.within60} within the hour.
                  </>
                ) : (
                  "Not enough fast pump.fun deaths in the sample yet."
                )
              }
              how={
                <p>
                  Time of death is the first minute whose close is at or under 10% of the peak close and after which no close exceeds 30% of the peak (closes, not wicks: thin pools
                  print absurd wicks). For drained pools it is the largest liquidity removal. Graduation time is Coingecko's launchpad completion time. Age at death is measured from
                  pool creation.
                </p>
              }
            >
              <div className="fig">
                <p className="fig-title">Age at death, n = {analysed}</p>
                <div className="hbars">
                  {r.speed.ageBuckets.map((b) => (
                    <div key={b.label} style={{ display: "contents" }}>
                      <span className="lab">{b.label}</span>
                      <span className="track">
                        <span className="bar" style={{ width: `${(b.n / Math.max(1, ...r.speed.ageBuckets.map((x) => x.n))) * 100}%`, background: "var(--ink-2)" }} />
                      </span>
                      <span className="val">
                        {b.n} <small>({pct(b.n / Math.max(1, analysed))})</small>
                      </span>
                    </div>
                  ))}
                </div>
                <Attribution />
              </div>
            </Finding>

            <Finding
              n={5}
              title="When they die, by hour"
              sentence={
                <>
                  Of {hourN} deaths timed to the minute, the busiest hour is {String(r.hours.indexOf(Math.max(...r.hours))).padStart(2, "0")}:00 UTC with {Math.max(...r.hours)},
                  against {(hourN / 24).toFixed(1)} if deaths were spread evenly. With this sample size, read it as a pattern to test, not a result.
                </>
              }
              how={<p>Hour of the recorded time of death, UTC, for deaths timed from one-minute candles (falls within a day). Slower deaths are timed from daily candles, which always read 00:00, so they are left out. The dashed line is the uniform baseline.</p>}
            >
              <div className="fig">
                <p className="fig-title">Deaths by hour of death, UTC, n = {hourN}</p>
                <HourColumns hours={r.hours} />
                <Attribution />
              </div>
            </Finding>

            <Finding
              n={6}
              title="Deaths by week, and the price of SOL"
              sentence={
                <>
                  Weekly deaths in this sample, next to SOL's weekly close. An excess-mortality estimate against a 28-day baseline needs every creation day, so it waits for the full
                  cohort.
                </>
              }
              how={<p>Weeks start on Thursday (Unix epoch weeks). SOL closes from Coingecko's market chart for Solana. The two series sit on separate axes on purpose.</p>}
            >
              <div className="fig">
                <p className="fig-title">Deaths per week by cause family</p>
                <WeeklyColumns weekly={r.weekly} order={["W", "P", "D", "E", "S", "F", "U"]} />
                <p className="fig-title" style={{ marginTop: 22 }}>
                  SOL weekly close, USD
                </p>
                <SolLine weekly={r.weekly} />
                <Attribution />
              </div>
            </Finding>

            <Finding
              n={7}
              title="Developer addresses that recur"
              sentence={
                <>
                  {r.repeatDevelopers.addresses} developer addresses are listed on 3 or more deaths in this register, covering {r.repeatDevelopers.deaths} deaths; the most on one
                  address is {r.repeatDevelopers.maxDeaths}. Because Coingecko sometimes lists one address on unrelated tokens, a shared address never decides a cause on its own.
                </>
              }
              how={<p>Counted on the developer_address field of Coingecko's token info across all deaths on record. Addresses are not named on the report.</p>}
            >
              <div className="stat-grid">
                <div>
                  <p className="k">Addresses on 3 or more deaths</p>
                  <p className="v">{r.repeatDevelopers.addresses}</p>
                </div>
                <div>
                  <p className="k">Deaths they cover</p>
                  <p className="v">{r.repeatDevelopers.deaths}</p>
                </div>
                <div>
                  <p className="k">Most deaths on one address</p>
                  <p className="v">{r.repeatDevelopers.maxDeaths}</p>
                </div>
              </div>
            </Finding>

            <Finding
              n={8}
              title="What is left behind"
              sentence={
                <>
                  At death, {int(r.leftBehind.holdersAtDeath)} holder accounts were still open across {r.leftBehind.casesWithHolders} tokens, locking an estimated{" "}
                  {r.leftBehind.rentSolEstimate.toFixed(1)} SOL of rent. Closing an account returns it to its owner.
                </>
              }
              how={
                <p>
                  Holders at death from Coingecko's holders chart (weekly points, the first point after death). Rent per account: 2,039,280 lamports for accounts opened before 3
                  Sep 2026, then 1,513,840 (Token-2022) or 1,488,440 (SPL token) after the rent cut. An estimate: some holders closed their accounts since.
                </p>
              }
            >
              <div className="fig rent-fig">
                <p className="v-big num">{r.leftBehind.rentSolEstimate.toFixed(1)} SOL</p>
                <p className="muted" style={{ margin: 0 }}>
                  of rent locked in {int(r.leftBehind.holdersAtDeath)} dead-token accounts
                </p>
                <Link className="btn" href="/graveyard" style={{ marginTop: 16 }}>
                  Check your wallet
                </Link>
              </div>
            </Finding>

            <aside className="methods-note sheet">
              <h3>Methods note: last trade is not time of death</h3>
              <p>
                {r.dust.lastTradeAfterBreath14d} of {r.dust.n} dead tokens show a recorded trade more than 14 days after their last real day of trading. Dust bots keep touching dead
                pools, so Morgue dates a death from the collapse, and shows the last recorded trade separately, labelled as possibly a bot.
              </p>
            </aside>
          </div>
        </section>
      )}

      {cases.length > 0 && (
        <section className="section" aria-labelledby="lexis-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="lexis-h">Lifelines</h2>
              <p>
                Calendar time runs left to right, age runs upward, both on the same scale, so every life climbs at 45 degrees from its birth and ends in a square in its cause
                colour. Vertical clusters are days of mass death; the dense floor is tokens dying in their first hours.
              </p>
            </div>
            <figure className="figure fig">
              <Legend codes={ORDER} />
              <Lexis cases={cases} from={lexFrom} to={lexTo} />
              <figcaption>
                Figure 9. Lexis diagram of {cases.length} deaths on record, {date(lexFrom)} to {date(lexTo)}. Focus or hover a line to read its case.
              </figcaption>
            </figure>
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="exam-h">
        <div className="wrap">
          <div className="section-head">
            <h2 id="exam-h">How we examine a token</h2>
            <p>Five steps, the same for every body. All thresholds are published and versioned.</p>
          </div>
          <ol className="steps">
            <li>
              <h3>Admission</h3>
              <p>Pools born on PumpSwap or Meteora DAMM v2 are listed day by day from Coingecko's megafilter. A token is admitted if the 50 most profitable wallets put in $25,000 or more and it once had 100 holders.</p>
            </li>
            <li>
              <h3>Death test</h3>
              <p>Dead means under $1,000 of liquidity across all pools and under $1,000 traded in 14 days, or no real day of trading in 14 days with under $5,000 left.</p>
            </li>
            <li>
              <h3>Vital signs</h3>
              <p>Day and minute candles find the peak and the collapse; liquidity events show who removed what; the holders chart shows who was left.</p>
            </li>
            <li>
              <h3>Findings</h3>
              <p>Twelve indicators feed a published probability table. A cause is "probable" at 0.60, "possible" from 0.40, otherwise undetermined.</p>
            </li>
            <li>
              <h3>Certificate</h3>
              <p>Mechanism, cause with probability, contributing conditions and the evidence transactions are written to a certificate and hashed.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className="section" aria-labelledby="val-h">
        <div className="wrap cols">
          <div className="c-7">
            <h2 id="val-h">Validation</h2>
            <p style={{ marginTop: 12 }}>
              Before the full report, two people label 120 cases from evidence packets without seeing Morgue's verdict: 100 drawn at random by cause and up to 20 public cases. Rules,
              codebook and the seeded split are committed first. We tune on 60 cases, score the other 60 once, and publish that run first, misses first.
            </p>
            <p className="muted">Status today: the labelling kit is ready; no held-out score exists yet, so none is shown.</p>
            <Link className="btn ghost" href="/docs/validation">
              Read the validation plan
            </Link>
          </div>
          <div className="c-5">
            <h2 id="na-h" style={{ fontSize: "var(--s2)" }}>
              Not admitted
            </h2>
            <table className="table" style={{ marginTop: 12 }} aria-labelledby="na-h">
              <tbody>
                <tr>
                  <td>Pools listed in the sampled days</td>
                  <td className="r">{int(funnel.enumerated)}</td>
                </tr>
                <tr>
                  <td>Tokens after one primary pool per token</td>
                  <td className="r">{int(funnel.tokens)}</td>
                </tr>
                <tr>
                  <td>With under $5,000 of liquidity left</td>
                  <td className="r">{int(funnel.reserveUnder5k)}</td>
                </tr>
                <tr>
                  <td>With $25,000 or more put in by top traders</td>
                  <td className="r">{int(funnel.moneyIn25k)}</td>
                </tr>
                {notAdmitted.map(([k, v]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td className="r">{int(v)}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <b>Admitted to the register</b>
                  </td>
                  <td className="r">
                    <b>{int(cases.length)}</b>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="limits-h">
        <div className="wrap cols">
          <div className="c-7">
            <h2 id="limits-h">Limits</h2>
            <ul className="limits">
              <li>Only the 50 most profitable wallets per token are visible, so profit totals are lower bounds.</li>
              <li>Money in counts round-trip wallets (volume bots), which inflate it; the drawer ranking by money in is affected the same way until rules v1.1.</li>
              <li>Coingecko's top traders and holders endpoints are in beta and lag fresh deaths by days; deaths younger than 72 hours are held.</li>
              <li>Initial pool deposits are not liquidity events, so withdrawal is measured as a share of what was left, only when the price froze afterwards.</li>
              <li>Developer addresses are sometimes shared across unrelated tokens; a shared address downgrades a developer call to "possible".</li>
              <li>Pools on other DEXes (Raydium LaunchLab, CPMM, DLMM) are not tracked for liquidity events and are not in the cohort.</li>
              <li>This preliminary sample covers one creation day in seven. Copycat names (X6) are not checked yet.</li>
            </ul>
            <Link href="/docs/limits">What the coroner cannot see, in full</Link>
          </div>
          <div className="c-5">
            <h2 style={{ fontSize: "var(--s2)" }}>Cite this report</h2>
            <p className="cite typed" style={{ marginTop: 12 }}>
              Morgue (2026). Causes of Death on Solana, Q4 2026, preliminary v{r?.version ?? "0"}. Rules v{RULES_VERSION}, snapshot {date(idx.snapshotAt)}. Data provided by Coingecko.
            </p>
            <p className="muted small">Embeds for the cause chart, certificates and lifelines arrive with report v1.0.</p>
            <h2 style={{ fontSize: "var(--s2)", marginTop: 28 }}>Burial register</h2>
            <p className="muted" style={{ marginTop: 8 }}>
              Every burial lists Morgue's register address as a read-only key, so the register is read straight from the chain. Burials run on devnet until mainnet is switched on.
            </p>
            <Link href="/register">Open the burial register</Link>
          </div>
        </div>
      </section>
    </>
  );
}
